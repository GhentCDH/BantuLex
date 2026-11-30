"""Publish a redacted copy of bantulex.db for the public site.

Usage: python publish_db.py SOURCE OUTPUT RULES

Copies SOURCE with SQLite's online backup API (safe while the admin writes),
runs the rules in RULES on the copy, checks that every redacted column and
table is empty, runs VACUUM so no redacted value survives in free pages, and
only then replaces OUTPUT. SOURCE is opened read-only and never changed.

Standard library only, so it runs in a plain python image (see the justfile).
"""

import os
import re
import sqlite3
import sys

IDENT = r'(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|\w+)'
UPDATE = re.compile(
    rf"UPDATE\s+(?P<table>{IDENT})\s+SET\s+(?P<set>.+?)(?:\s+WHERE\s+(?P<where>.+))?",
    re.IGNORECASE | re.DOTALL,
)
DELETE = re.compile(
    rf"DELETE\s+FROM\s+(?P<table>{IDENT})(?:\s+WHERE\s+(?P<where>.+))?",
    re.IGNORECASE | re.DOTALL,
)
SET_NULL = re.compile(rf"(?P<column>{IDENT})\s*=\s*NULL", re.IGNORECASE)


class RuleError(Exception):
    pass


def strip_comments(sql: str) -> str:
    """Remove -- and /* */ comments, leaving quoted text alone."""
    out, i, n = [], 0, len(sql)
    while i < n:
        c = sql[i]
        if c in "'\"`":
            end = sql.find(c, i + 1)
            while end != -1 and sql[end + 1 : end + 2] == c:  # doubled quote
                end = sql.find(c, end + 2)
            end = n if end == -1 else end + 1
            out.append(sql[i:end])
            i = end
        elif sql.startswith("--", i):
            end = sql.find("\n", i)
            i = n if end == -1 else end
        elif sql.startswith("/*", i):
            end = sql.find("*/", i + 2)
            i = n if end == -1 else end + 2
            out.append(" ")
        else:
            out.append(c)
            i += 1
    return "".join(out)


def split_statements(sql: str) -> list[str]:
    statements, current = [], ""
    for line in sql.splitlines(keepends=True):
        current += line
        if sqlite3.complete_statement(current):
            statements.append(current.strip())
            current = ""
    if current.strip():
        raise RuleError(f"rule without a closing semicolon: {current.strip()}")
    return statements


def parse_rules(text: str) -> list[dict]:
    """Each rule with the query that counts what it should have removed."""
    rules = []
    for statement in split_statements(strip_comments(text)):
        body = statement.rstrip(";").strip()
        if m := UPDATE.fullmatch(body):
            columns = []
            for assignment in m["set"].split(","):
                a = SET_NULL.fullmatch(assignment.strip())
                if not a:
                    raise RuleError(
                        f"an UPDATE rule may only set columns to NULL: {body}"
                    )
                columns.append(a["column"])
            left = " OR ".join(f"{c} IS NOT NULL" for c in columns)
            check = f"SELECT count(*) FROM {m['table']} WHERE ({left})"
            if m["where"]:
                check += f" AND ({m['where']})"
            what = f"{m['table']}.{', '.join(columns)} not NULL"
        elif m := DELETE.fullmatch(body):
            check = f"SELECT count(*) FROM {m['table']}"
            if m["where"]:
                check += f" WHERE ({m['where']})"
            what = f"rows left in {m['table']}"
        else:
            raise RuleError(
                "a rule must be 'UPDATE <table> SET <column> = NULL ... [WHERE ...]' "
                f"or 'DELETE FROM <table> [WHERE ...]': {body}"
            )
        rules.append({"sql": statement, "check": check, "what": what})
    return rules


def publish(source: str, output: str, rules_path: str) -> None:
    if not os.path.isfile(source):
        raise RuleError(f"{source} does not exist")
    if os.path.exists(output) and os.path.samefile(source, output):
        raise RuleError("the output must not be the source database")
    with open(rules_path, encoding="utf-8") as f:
        rules = parse_rules(f.read())

    tmp = os.path.join(
        os.path.dirname(os.path.abspath(output)), f".{os.path.basename(output)}.tmp"
    )
    if os.path.exists(tmp):
        os.remove(tmp)
    try:
        src = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
        dst = sqlite3.connect(tmp, isolation_level=None)
        src.backup(dst)
        src.close()

        dst.execute("PRAGMA journal_mode = DELETE")
        dst.execute("PRAGMA foreign_keys = OFF")
        dst.execute("BEGIN")
        for rule in rules:
            changed = dst.execute(rule["sql"]).rowcount
            print(f"rule: {' '.join(rule['sql'].split())}  ({changed} rows)")
        dst.execute("COMMIT")

        failures = []
        for rule in rules:
            (count,) = dst.execute(rule["check"]).fetchone()
            if count:
                failures.append(f"{count} {rule['what']}  [{rule['check']}]")
        if failures:
            raise RuleError("check failed:\n  " + "\n  ".join(failures))

        dst.execute("VACUUM")
        (ok,) = dst.execute("PRAGMA quick_check").fetchone()
        if ok != "ok":
            raise RuleError(f"quick_check: {ok}")
        dst.close()
        os.chmod(tmp, 0o644)
        os.replace(tmp, output)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise
    print(
        f"published {output} ({os.path.getsize(output)} bytes, {len(rules)} rules, checked, vacuumed)"
    )


def main() -> None:
    if len(sys.argv) != 4:
        sys.exit(__doc__.split("\n\n")[1])
    try:
        publish(*sys.argv[1:])
    except (RuleError, sqlite3.Error) as e:
        sys.exit(f"publish-db: {e}")


if __name__ == "__main__":
    main()
