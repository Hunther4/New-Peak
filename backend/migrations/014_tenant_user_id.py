"""014 — Destructive data-ownership migration (DO-04..DO-10).

Rebuilds every user-scoped table with ``user_id INTEGER NOT NULL REFERENCES
users(id) ON DELETE CASCADE``, discards all pre-existing user-scoped rows
(D-8, without inventing a legacy user), adds per-user uniqueness constraints,
creates the ``user_skill_states`` and ``user_cognitive_skill_states`` side
tables, and enforces the verified-dump gate (``PEAK_PRE_014_DUMP``).
"""

import hashlib
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import text

logger = logging.getLogger(__name__)

DUMP_ENV_VAR = "PEAK_PRE_014_DUMP"
MAX_RECEIPT_AGE = timedelta(hours=24)

#: Tables that are shared catalogs, identity/auth, or system metadata — never
#: user-scoped (no ``user_id`` column added, rows never discarded).
NON_USER_SCOPED_TABLES = frozenset(
    {
        "schema_migrations",
        # Identity & credentials
        "users",
        "user_devices",
        "auth_challenges",
        "auth_sessions",
        "user_provider_keys",
        "user_settings",
        # System settings & shared catalogs
        "appsetting",
        "aimodel",
        "paes_curriculum_versions",
        "paes_subjects",
        "paes_competencies",
        "paes_ejes_tematicos",
        "paes_topics",
        "paes_subtopics",
        "paes_subtopic_prerequisites",
        "paes_questions",
        "skill",
        "cognitiveskill",
        # Side tables created by this migration
        "user_skill_states",
        "user_cognitive_skill_states",
    }
)

#: Per-user uniqueness constraints required on rebuilt tables.
TABLE_UNIQUE_CONSTRAINTS = {
    "userprofile": [("user_id",)],
    "paes_learning_states": [("user_id", "subtopic_id")],
    "paes_assessment_states": [("user_id", "subject_id")],
    "paes_weekly_routines": [("user_id",)],
    "errorpattern": [("user_id", "skill_id", "error_type")],
}


def _discover_user_scoped_tables(conn) -> list[str]:
    rows = conn.execute(
        text(
            "SELECT name FROM sqlite_master "
            "WHERE type='table' AND name NOT LIKE 'sqlite_%' "
            "ORDER BY name"
        )
    ).fetchall()
    return [row[0] for row in rows if row[0] not in NON_USER_SCOPED_TABLES]


def _toposort_parents_first(conn, tables: list[str]) -> list[str]:
    """Order ``tables`` so every referenced parent appears before its children."""
    table_set = set(tables)
    deps: dict[str, set[str]] = {t: set() for t in tables}
    for t in tables:
        for row in conn.execute(text(f'PRAGMA foreign_key_list("{t}")')).fetchall():
            ref = row[2]
            if ref in table_set and ref != t:
                deps[t].add(ref)

    ordered: list[str] = []
    visited: set[str] = set()

    def visit(node: str) -> None:
        if node in visited:
            return
        visited.add(node)
        for parent in sorted(deps[node]):
            visit(parent)
        ordered.append(node)

    for t in sorted(tables):
        visit(t)
    return ordered


def _table_exists(conn, table: str) -> bool:
    return bool(
        conn.execute(
            text("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=:t"),
            {"t": table},
        ).scalar()
    )


def _has_user_fk_not_null(conn, table: str) -> bool:
    cols = {row[1]: row for row in conn.execute(text(f'PRAGMA table_info("{table}")')).fetchall()}
    if "user_id" not in cols or cols["user_id"][3] != 1:
        return False
    refs = {row[2] for row in conn.execute(text(f'PRAGMA foreign_key_list("{table}")')).fetchall()}
    return "users" in refs


def _has_unique_columns(conn, table: str, expected_cols: tuple[str, ...]) -> bool:
    for idx in conn.execute(text(f'PRAGMA index_list("{table}")')).fetchall():
        if idx[2]:  # unique == 1
            idx_cols = tuple(
                row[2] for row in conn.execute(text(f'PRAGMA index_info("{idx[1]}")')).fetchall()
            )
            if idx_cols == expected_cols:
                return True
    return False


def _is_already_post_014(conn, user_tables: list[str]) -> bool:
    if not _table_exists(conn, "user_skill_states") or not _table_exists(
        conn, "user_cognitive_skill_states"
    ):
        return False
    if not user_tables:
        return False
    for table in user_tables:
        if not _has_user_fk_not_null(conn, table):
            return False
    for table, constraints in TABLE_UNIQUE_CONSTRAINTS.items():
        if table in user_tables:
            for cols in constraints:
                if not _has_unique_columns(conn, table, cols):
                    return False
    return True


def _verify_dump_gate(conn) -> None:
    """Abort with RuntimeError before touching any table if the dump gate fails."""
    dump_env = os.environ.get(DUMP_ENV_VAR, "").strip()
    if not dump_env:
        raise RuntimeError(
            f"migration 014: {DUMP_ENV_VAR} is not set — create and verify a pre-014 "
            "dump with scripts/verify_db_dump.py before running this migration"
        )

    dump_path = Path(dump_env)
    if not dump_path.is_file():
        raise RuntimeError(
            f"migration 014: {DUMP_ENV_VAR}={dump_path} does not exist"
        )

    receipt_path = Path(f"{dump_path}.verified.json")
    if not receipt_path.is_file():
        raise RuntimeError(
            f"migration 014: verification receipt {receipt_path} is missing — "
            "run scripts/verify_db_dump.py first"
        )

    try:
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise RuntimeError(
            f"migration 014: could not parse receipt {receipt_path}: {exc}"
        ) from exc

    actual_sha = hashlib.sha256(dump_path.read_bytes()).hexdigest()
    if receipt.get("sha256") != actual_sha:
        raise RuntimeError(
            f"migration 014: receipt SHA-256 mismatch for {dump_path} "
            f"(expected {receipt.get('sha256')}, got {actual_sha})"
        )

    ts_raw = receipt.get("timestamp")
    try:
        ts = datetime.fromisoformat(ts_raw)
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
    except Exception as exc:
        raise RuntimeError(
            f"migration 014: invalid receipt timestamp {ts_raw!r}"
        ) from exc

    if datetime.now(timezone.utc) - ts > MAX_RECEIPT_AGE:
        raise RuntimeError(
            f"migration 014: receipt {receipt_path} is stale ({ts_raw}); re-verify the dump"
        )

    counts = receipt.get("counts")
    if not isinstance(counts, dict):
        raise RuntimeError(f"migration 014: receipt {receipt_path} is missing 'counts'")

    for table, expected_count in counts.items():
        if not _table_exists(conn, table):
            raise RuntimeError(
                f"migration 014: receipt references missing table {table!r}"
            )
        actual_count = conn.execute(text(f'SELECT COUNT(*) FROM "{table}"')).scalar()
        if actual_count != expected_count:
            raise RuntimeError(
                f"migration 014: row count changed since dump for {table!r} "
                f"(receipt={expected_count}, live={actual_count})"
            )


def _rebuild_user_scoped_table(conn, table: str) -> None:
    cols_info = conn.execute(text(f'PRAGMA table_info("{table}")')).fetchall()
    fk_rows = conn.execute(text(f'PRAGMA foreign_key_list("{table}")')).fetchall()
    fk_map = {row[3]: (row[2], row[4], row[6]) for row in fk_rows}

    saved_indexes = conn.execute(
        text(
            "SELECT name, sql FROM sqlite_master "
            "WHERE type='index' AND tbl_name=:t AND sql IS NOT NULL"
        ),
        {"t": table},
    ).fetchall()

    pk_cols = [c[1] for c in sorted((c for c in cols_info if c[5] > 0), key=lambda c: c[5])]
    single_pk = len(pk_cols) == 1

    col_defs: list[str] = []
    seen_cols: set[str] = set()

    for _, name, col_type, notnull, dflt_value, pk in cols_info:
        seen_cols.add(name)
        if name == "user_id":
            col_defs.append("user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE")
            continue

        parts = [f'"{name}" {col_type or "TEXT"}']
        if single_pk and pk:
            parts.append("PRIMARY KEY")
        elif notnull:
            parts.append("NOT NULL")
        if dflt_value is not None:
            parts.append(f"DEFAULT {dflt_value}")
        if name in fk_map:
            ref_table, ref_to, on_delete = fk_map[name]
            ref_clause = f'REFERENCES "{ref_table}"("{ref_to}")'
            if on_delete and on_delete.upper() != "NO ACTION":
                ref_clause += f" ON DELETE {on_delete}"
            parts.append(ref_clause)
        col_defs.append(" ".join(parts))

    if "user_id" not in seen_cols:
        col_defs.append("user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE")

    if table == "userprofile" and "fsrs_weights" not in seen_cols:
        col_defs.append("fsrs_weights JSON")

    if len(pk_cols) > 1:
        pk_list = ", ".join(f'"{c}"' for c in pk_cols)
        col_defs.append(f"PRIMARY KEY ({pk_list})")

    for uq_cols in TABLE_UNIQUE_CONSTRAINTS.get(table, []):
        uq_list = ", ".join(f'"{c}"' for c in uq_cols)
        col_defs.append(f"UNIQUE ({uq_list})")

    ddl = f'CREATE TABLE "{table}_new" (\n    ' + ",\n    ".join(col_defs) + "\n)"
    conn.execute(text(ddl))
    conn.execute(text(f'DROP TABLE "{table}"'))
    conn.execute(text(f'ALTER TABLE "{table}_new" RENAME TO "{table}"'))

    for idx_name, idx_sql in saved_indexes:
        if table == "errorpattern" and "uq_errorpattern_skill_type" in idx_name:
            continue
        conn.execute(text(idx_sql))

    conn.execute(text(f'CREATE INDEX IF NOT EXISTS "ix_{table}_user_id" ON "{table}" (user_id)'))


def _create_side_tables(conn) -> None:
    conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS user_skill_states (
                id             INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                skill_id       INTEGER NOT NULL REFERENCES skill(id) ON DELETE CASCADE,
                current_level  FLOAT NOT NULL DEFAULT 1.0,
                practice_level VARCHAR,
                updated_at     DATETIME NOT NULL,
                UNIQUE (user_id, skill_id)
            )
            """
        )
    )
    conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_user_skill_states_user_id "
            "ON user_skill_states (user_id)"
        )
    )
    conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_user_skill_states_skill_id "
            "ON user_skill_states (skill_id)"
        )
    )

    conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS user_cognitive_skill_states (
                id                 INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                cognitive_skill_id INTEGER NOT NULL REFERENCES cognitiveskill(id) ON DELETE CASCADE,
                nivel_n_actual     INTEGER NOT NULL DEFAULT 1,
                updated_at         DATETIME NOT NULL,
                UNIQUE (user_id, cognitive_skill_id)
            )
            """
        )
    )
    conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_user_cognitive_skill_states_user_id "
            "ON user_cognitive_skill_states (user_id)"
        )
    )
    conn.execute(
        text(
            "CREATE INDEX IF NOT EXISTS ix_user_cognitive_skill_states_cognitive_skill_id "
            "ON user_cognitive_skill_states (cognitive_skill_id)"
        )
    )


def up(conn):
    """Apply destructive data-ownership migration 014. Idempotent; no down()."""
    if not _table_exists(conn, "users"):
        raise RuntimeError(
            "migration 014: the `users` table does not exist — migration 013 must run first"
        )

    user_tables = _discover_user_scoped_tables(conn)
    already_done = _is_already_post_014(conn, user_tables)
    has_user_rows = any(
        conn.execute(text(f'SELECT EXISTS(SELECT 1 FROM "{t}")')).scalar()
        for t in user_tables
    )

    if os.environ.get(DUMP_ENV_VAR) is not None or (not already_done and has_user_rows):
        _verify_dump_gate(conn)

    if already_done:
        logger.info("Migration 014 already applied — skipping")
        return

    parents_first = _toposort_parents_first(conn, user_tables)
    children_first = list(reversed(parents_first))

    # D-8 discard: delete all pre-existing user-scoped rows, children first.
    for table in children_first:
        conn.execute(text(f'DELETE FROM "{table}"'))

    # Rebuild tables parents-first so FKs always resolve without disabling PRAGMA foreign_keys.
    for table in parents_first:
        _rebuild_user_scoped_table(conn, table)

    _create_side_tables(conn)
    logger.info("Migration 014 applied successfully (%d user-scoped tables)", len(parents_first))


MIGRATION = {
    "version": 14,
    "name": "tenant_user_id",
    "up": up,
}
