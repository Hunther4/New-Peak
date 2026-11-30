#!/usr/bin/env python3
"""Validate PAES question integrity per exam/topic.

Read-only. Flags corrupt text, bad option structure, missing images and
cross-topic contamination so a human does not have to review 1300+ rows by hand.

Usage:
  python backend/scripts/validate_paes_questions.py
  python backend/scripts/validate_paes_questions.py --exam paes-2024-m1 --verbose
  python backend/scripts/validate_paes_questions.py --json > report.json
  python backend/scripts/validate_paes_questions.py --selftest
"""
import argparse
import json
import os
import re
import sqlite3
import sys

PUA_RE = re.compile(r"[\ue000-\uf8ff]")
EXPECTED_KEYS = ["A", "B", "C", "D", "E"]
SCIENCE_RE = re.compile(
    r"fotos[ií]ntesis|\bADN\b|\bc[eé]lula\b|\b[aá]tomo\b|\bmol[eé]cula\b|"
    r"\bprote[ií]na\b|\bgen(es|oma)?\b|energ[ií]a cin[eé]tica|"
    r"\bpH\b|\bmitosis\b|\bmeiosis\b|\borganelo\b",
    re.IGNORECASE,
)
CODE_ORDER = [
    "bad_json",
    "no_options",
    "pua_stem",
    "pua_option",
    "empty_option",
    "option_count",
    "key_order",
    "duplicate_keys",
    "identical_options",
    "no_correct",
    "image_missing",
    "foreign_topic",
]


def option_key(opt):
    return str(opt.get("key") or opt.get("id") or "")


def option_text(opt):
    return str(opt.get("content") or opt.get("text") or "")


def exam_of(qid):
    return qid.split("-q")[0] if "-q" in qid else qid


def check_question(row):
    """Return a list of {code, detail} issues for one question dict."""
    stem = row.get("stem") or ""
    raw = row.get("options_json") or "[]"
    try:
        options = json.loads(raw)
    except Exception:
        return [{"code": "bad_json", "detail": "options_json is not valid JSON"}]
    if not isinstance(options, list) or not options:
        return [{"code": "no_options", "detail": "options_json is empty"}]

    issues = []
    if PUA_RE.search(stem):
        issues.append({"code": "pua_stem", "detail": "stem contains Private Use Area glyphs"})

    texts = []
    for opt in options:
        key = option_key(opt)
        text = option_text(opt)
        texts.append(re.sub(r"\s+", " ", text).strip().lower())
        if PUA_RE.search(text):
            issues.append({"code": "pua_option", "detail": "option %s contains PUA glyphs" % key})
        if not text.strip():
            issues.append({"code": "empty_option", "detail": "option %s is empty" % key})

    keys = [option_key(o) for o in options]
    if len(options) not in (4, 5):
        issues.append({"code": "option_count", "detail": "%d options" % len(options)})
    if all(k in EXPECTED_KEYS for k in keys):
        ordered = [k for k in EXPECTED_KEYS if k in keys]
        if keys != ordered:
            issues.append({"code": "key_order", "detail": "order %s" % keys})
    if len(set(keys)) != len(keys):
        issues.append({"code": "duplicate_keys", "detail": "keys %s" % keys})
    if len(texts) > 1 and len(set(texts)) == 1:
        issues.append({"code": "identical_options", "detail": "all options share the same text"})
    if not any(o.get("is_correct") for o in options):
        issues.append({"code": "no_correct", "detail": "no option marked is_correct"})

    image_abs = row.get("image_abs")
    if row.get("image_url"):
        if not image_abs or not os.path.exists(image_abs):
            issues.append({"code": "image_missing", "detail": "file not found: %s" % row["image_url"]})
    elif row.get("provenance_type") == "OFFICIAL_DEMRE":
        issues.append({"code": "image_missing", "detail": "OFFICIAL_DEMRE without image_url"})

    if (row.get("subject_code") or "") in ("M1", "M2"):
        joined = " ".join([stem] + texts)
        if SCIENCE_RE.search(joined):
            issues.append({"code": "foreign_topic", "detail": "math question mentions science terms"})

    return issues


def load_rows(conn, exam=None):
    query = """
    select q.id, q.stem, q.options_json, q.image_url, q.provenance_type,
           sub.code as subject_code
    from paes_questions q
    left join paes_subtopics s on s.id = q.subtopic_id
    left join paes_topics t on t.id = s.topic_id
    left join paes_ejes_tematicos e on e.id = t.eje_id
    left join paes_subjects sub on sub.id = e.subject_id
    """
    params = []
    if exam:
        query += " where q.id like ?"
        params.append(exam + "-q%")
    query += " order by q.id"
    conn.row_factory = sqlite3.Row
    for r in conn.execute(query, params):
        row = dict(r)
        row["image_abs"] = resolve_image(row.get("image_url"))
        yield row


def resolve_image(image_url):
    if not image_url:
        return None
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(backend_dir, image_url.lstrip("/").replace("/", os.sep))


def summarize(rows):
    exams = {}
    for row in rows:
        issues = check_question(row)
        if not issues:
            continue
        exam = exam_of(row["id"])
        bucket = exams.setdefault(
            exam,
            {"exam": exam, "subject": row.get("subject_code") or "?", "total": 0, "flagged": 0, "codes": {}, "questions": []},
        )
        bucket["flagged"] += 1
        bucket["questions"].append({"id": row["id"], "issues": issues})
        for issue in issues:
            bucket["codes"][issue["code"]] = bucket["codes"].get(issue["code"], 0) + 1
    for row in rows:
        exam = exam_of(row["id"])
        if exam in exams:
            exams[exam]["total"] += 1
    return list(exams.values())


def print_report(buckets, verbose=False):
    print("exam                           subject   flagged/total  " + "  ".join(c for c in CODE_ORDER if any(c in b["codes"] for b in buckets)))
    for b in sorted(buckets, key=lambda x: x["exam"]):
        codes = "  ".join("%s=%d" % (c, b["codes"][c]) for c in CODE_ORDER if c in b["codes"])
        print("%-30s %-9s %4d/%-6d %s" % (b["exam"], b["subject"], b["flagged"], b["total"], codes))
        if verbose:
            for q in b["questions"]:
                print("    %s: %s" % (q["id"], ", ".join(i["code"] for i in q["issues"])))


def selftest():
    base = {
        "id": "paes-2025-m2-q14",
        "stem": "Pregunta limpia",
        "provenance_type": "OFFICIAL_DEMRE",
        "subject_code": "M2",
        "image_url": "/uploads/x.png",
        "image_abs": __file__,
    }
    clean = dict(base, options_json=json.dumps([
        {"key": "A", "text": "1", "is_correct": False},
        {"key": "B", "text": "2", "is_correct": True},
        {"key": "C", "text": "3", "is_correct": False},
        {"key": "D", "text": "4", "is_correct": False},
    ]))
    assert check_question(clean) == [], check_question(clean)

    pua = dict(clean, options_json=json.dumps([
        {"key": "A", "text": "\uf028x", "is_correct": True},
        {"key": "B", "text": "2"},
        {"key": "C", "text": "3"},
        {"key": "D", "text": "4"},
    ]))
    assert "pua_option" in [i["code"] for i in check_question(pua)]

    scrambled = dict(clean, options_json=json.dumps([
        {"key": "A", "text": "1", "is_correct": True},
        {"key": "C", "text": "3"},
        {"key": "D", "text": "4"},
        {"key": "B", "text": "2"},
    ]))
    assert "key_order" in [i["code"] for i in check_question(scrambled)]

    science = dict(clean, stem="La fotosíntesis de la célula")
    assert "foreign_topic" in [i["code"] for i in check_question(science)]
    print("selftest ok")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "peak.db"))
    parser.add_argument("--exam", help="filter by exam prefix, e.g. paes-2024-m1")
    parser.add_argument("--json", action="store_true", help="emit JSON instead of a table")
    parser.add_argument("--verbose", action="store_true", help="list every flagged question id")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()

    if args.selftest:
        selftest()
        return 0

    if not os.path.exists(args.db):
        print("database not found: %s" % args.db, file=sys.stderr)
        return 2

    conn = sqlite3.connect(args.db)
    rows = list(load_rows(conn, args.exam))
    buckets = summarize(rows)

    if args.json:
        print(json.dumps({"flagged_exams": buckets, "total_questions": len(rows)}, ensure_ascii=False, indent=2))
    else:
        print_report(buckets, args.verbose)
        flagged = sum(b["flagged"] for b in buckets)
        print("\n%d/%d questions flagged across %d exams" % (flagged, len(rows), len(buckets)))

    return 1 if buckets else 0


if __name__ == "__main__":
    sys.exit(main())
