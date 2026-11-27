"""Verify a SQLite SQL dump against a live database and write a receipt.

Usage:
    python scripts/verify_db_dump.py --live peak.db --dump backups/pre-014.sql
"""

import argparse
import hashlib
import json
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path


def _table_counts(conn: sqlite3.Connection) -> dict[str, int]:
    tables = [
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    return {name: conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0] for name in tables}


def verify_dump(live_path: Path, dump_path: Path) -> int:
    if not live_path.is_file():
        print(f"Live database not found: {live_path}", file=sys.stderr)
        return 1
    if not dump_path.is_file():
        print(f"Dump file not found: {dump_path}", file=sys.stderr)
        return 1

    dump_bytes = dump_path.read_bytes()
    dump_sql = dump_bytes.decode("utf-8")

    with tempfile.TemporaryDirectory() as tmpdir:
        restored_path = Path(tmpdir) / "restored.db"
        restored = sqlite3.connect(str(restored_path))
        try:
            restored.executescript(dump_sql)
            integrity = restored.execute("PRAGMA integrity_check").fetchone()[0]
            if integrity != "ok":
                print(f"PRAGMA integrity_check failed: {integrity}", file=sys.stderr)
                return 1
            dump_counts = _table_counts(restored)
        finally:
            restored.close()

    live = sqlite3.connect(str(live_path))
    try:
        live_counts = _table_counts(live)
    finally:
        live.close()

    mismatches: list[str] = []
    for table in sorted(set(live_counts) | set(dump_counts)):
        live_c = live_counts.get(table)
        dump_c = dump_counts.get(table)
        if live_c != dump_c:
            mismatches.append(f"{table}: live={live_c} dump={dump_c}")

    if mismatches:
        print("Dump verification failed — row count mismatch:", file=sys.stderr)
        for line in mismatches:
            print(f"  {line}", file=sys.stderr)
        return 1

    receipt = Path(f"{dump_path}.verified.json")
    receipt.write_text(
        json.dumps(
            {
                "path": str(dump_path),
                "sha256": hashlib.sha256(dump_bytes).hexdigest(),
                "counts": live_counts,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Verified dump {dump_path} ({len(live_counts)} tables) -> {receipt}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify a SQLite dump against a live DB.")
    parser.add_argument("--live", required=True, type=Path, help="Path to live SQLite DB")
    parser.add_argument("--dump", required=True, type=Path, help="Path to SQL dump file")
    args = parser.parse_args()
    return verify_dump(args.live, args.dump)


if __name__ == "__main__":
    raise SystemExit(main())
