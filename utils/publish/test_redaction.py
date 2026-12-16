import sqlite3
import unittest
from pathlib import Path

from publish_db import parse_rules


class RedactionTest(unittest.TestCase):
    def test_pending_references_in_reflex_notes(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE reflex(reconstruction_note TEXT, notes TEXT)")
        db.executemany("INSERT INTO reflex VALUES (?, ?)", [
            ("9999", "9999"),
            ("10000", " 10000 "),
            ("9999\n10001 (mixed)", "https://example.org/123456"),
            ("100000", "100000"),
        ])
        for rule in parse_rules(Path(__file__).with_name("redact.sql").read_text()):
            if rule["sql"].lower().startswith("update reflex "):
                db.execute(rule["sql"])
                self.assertEqual(db.execute(rule["check"]).fetchone()[0], 0)
        self.assertEqual(db.execute("SELECT * FROM reflex ORDER BY rowid").fetchall(), [
            ("9999", "9999"),
            (None, None),
            (None, "https://example.org/123456"),
            (None, None),
        ])
