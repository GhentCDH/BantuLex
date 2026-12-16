import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from openpyxl import Workbook
from sqlmodel import create_engine

from importer import cli
from importer.parsing import chunked


class ImportNamesTest(TestCase):
    def test_project_majority_and_place_boundaries(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        cli.create_all(engine)
        with engine.begin() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys = ON")
            conn.exec_driver_sql("INSERT INTO project(name) VALUES ('TEST Project'), ('Test  Project')")
            conn.exec_driver_sql("INSERT INTO fieldwork(project_id) VALUES (2)")

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            book = Workbook()
            sheet = book.active
            sheet.append(["Term", "Project", "Place", "Country"])
            sheet.append(["one", "TEST Project", "Ntoum", "Gabon"])
            sheet.append(["two", " Test  Project ", "NToum", "Gabon"])
            sheet.append(["three", "Test\u00a0Project", "Ntoum", "Congo"])
            sheet.append(["four", "Test Project Gent", "Ntoum", "Gabon"])
            path = root / "input.xlsx"
            book.save(path)
            with patch.multiple(
                cli, engine=engine, DATA_ROOT=root, EXCEL=path,
                import_blr=lambda report: None, reconstruction_ids=lambda: set(),
                chunked=lambda rows, size: chunked(rows, 2), EXPECTED_COLUMNS=[],
            ):
                cli.main()
            report = json.loads((root / "import_validation.json").read_text())
            self.assertEqual([x["entity"] for x in report["case_variant"]], ["Place"])

        with engine.connect() as conn:
            query = conn.exec_driver_sql
            self.assertEqual(query("SELECT name FROM project ORDER BY id").scalars().all(),
                             ["Test Project", "Test Project Gent"])
            self.assertEqual(query("SELECT project_id FROM fieldwork WHERE id=1").scalar(), 1)
            self.assertEqual(query("SELECT count(*) FROM place").scalar(), 3)
            self.assertEqual(query("SELECT count(*) FROM reflex").scalar(), 4)
            self.assertEqual(query("PRAGMA foreign_key_check").all(), [])
