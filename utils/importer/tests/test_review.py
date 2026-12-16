import json
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from zipfile import ZipFile

from importer.geocode import enrich
from importer.review import apply_changes, load_changes


class ReviewTest(TestCase):
    def test_refuse_changed_workbook(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "changes.json"
            path.write_text(json.dumps({"sha256": "wrong", "changes": []}))
            with self.assertRaises(ValueError):
                load_changes(path, path)

    def test_limit_cell_changes(self):
        row = {"Latitude": -3, "Latitude OR source": -3, "Country": "A", "Term": "a"}
        change = dict(row=2, field="Latitude", before="-3", after="3", reason="Sign")
        self.assertEqual(apply_changes(row, [change]), "Sign")
        self.assertEqual(row["Latitude OR source"], -3)
        for field, before, after in [
            ("Latitude", "-3", "3"), ("Latitude", "3", "91"),
            ("Country", "A", "B"), ("Term", "a", "A"), ("Latitude OR source", "-3", "3")
        ]:
            with self.assertRaises(ValueError):
                apply_changes(row, [dict(change, field=field, before=before, after=after)])

    def test_only_unique_reviewed_matches_without_coordinates(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE country(id, name);
            CREATE TABLE region(id, name, country_id);
            CREATE TABLE place(id, name, region_id);
            CREATE TABLE location(id, country_id, region_id, place_id);
            CREATE TABLE coordinate(location_id, latitude, longitude, description,
                                    coordinate_source, enrichment_note);
            INSERT INTO country VALUES(1,'Example');
            INSERT INTO place VALUES(1,'One',NULL),(2,'Two',NULL),(3,'Three',NULL);
            INSERT INTO location VALUES(1,1,NULL,1),(2,1,NULL,2),(3,1,NULL,3);
            INSERT INTO coordinate(location_id,latitude) VALUES(3,10);
        """)
        with TemporaryDirectory() as tmp:
            review = Path(tmp) / "reviewed.csv"
            review.write_text("country,region,place,code,geoname_id\n"
                              "Example,,One,XX,1\nExample,,Two,XX,2\nExample,,Three,XX,3\n")
            with ZipFile(review.with_name("XX.zip"), "w") as archive:
                archive.writestr("XX.txt", "".join(
                    f"{i}\t{name}\t{name}\t\t3\t4\tP\tPPL\tXX\t\n"
                    for i, name in enumerate(["One", "Two", "Three", "Two"], 1)
                ))
            self.assertEqual(enrich(db, review), 1)
            self.assertEqual(enrich(db, review), 0)
            rows = db.execute("SELECT location_id, latitude FROM coordinate ORDER BY 1").fetchall()
            self.assertEqual(rows, [(1, 3.0), (3, 10)])
            note = db.execute("SELECT enrichment_note FROM coordinate WHERE location_id=1").fetchone()[0]
            self.assertIn("Exact fieldwork site unknown", note)
