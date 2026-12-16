"""Fill missing coordinates from reviewed GeoNames country dumps, offline."""

import argparse
import csv
import sqlite3
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile


def enrich(db: sqlite3.Connection, reviewed: Path) -> int:
    """Only add a reviewed, unique settlement to an unambiguous empty location."""
    by_country = defaultdict(list)
    with reviewed.open(encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            code = row["code"]
            if len(code) != 2 or not code.isascii() or not code.isalpha():
                raise ValueError(f"Invalid country code {code!r}")
            by_country[code].append(row)

    added = 0
    for code, rows in by_country.items():
        names = {r["place"].strip().casefold() for r in rows} - {""}
        matches = defaultdict(list)
        with ZipFile(reviewed.parent / f"{code}.zip") as archive:
            info = archive.getinfo(f"{code}.txt")
            date = "%04d-%02d-%02d" % info.date_time[:3]
            for line in archive.open(info):
                gid, name, ascii_name, aliases, lat, lon, kind, feature, iso, *_ = (
                    line.decode("utf-8").split("\t")
                )
                if iso != code or kind not in ("P", "A"):
                    continue
                labels = (name, ascii_name, *aliases.split(","))
                for label in names.intersection(v.casefold() for v in labels):
                    matches[label].append((gid, name, lat, lon, feature))

        for row in rows:
            hits = matches[row["place"].strip().casefold()]
            if len(hits) != 1:
                continue
            gid, name, lat, lon, feature = hits[0]
            if gid != row["geoname_id"] or feature not in {
                "PPL", "PPLC", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5"
            }:
                continue
            if not (-90 <= float(lat) <= 90 and -180 <= float(lon) <= 180):
                raise ValueError(f"Invalid coordinates for {gid}")
            ids = db.execute(
                """SELECT l.id FROM location l
                   JOIN place p ON p.id=l.place_id
                   JOIN country c ON c.id=l.country_id
                   LEFT JOIN region r ON r.id=l.region_id
                   WHERE p.name=:place AND c.name=:country
                     AND p.region_id IS l.region_id
                     AND (l.region_id IS NULL OR r.country_id=c.id)
                     AND r.name IS NULLIF(:region,'')""", row
            ).fetchall()
            if len(ids) != 1:
                continue
            location_id = ids[0][0]
            source = f"GeoNames https://www.geonames.org/{gid}/ (CC BY 4.0)"
            note = (
                f"No coordinates supplied. Estimated settlement position for {name}, "
                f"{code} from the {date} GeoNames dump. Reviewed place and country "
                "match. Exact fieldwork site unknown."
            )
            added += db.execute(
                """INSERT INTO coordinate
                   (location_id, latitude, longitude, description, coordinate_source, enrichment_note)
                   SELECT ?, ?, ?, 'default', ?, ?
                   WHERE NOT EXISTS (SELECT 1 FROM coordinate WHERE location_id=?)""",
                (location_id, float(lat), float(lon), source, note, location_id),
            ).rowcount
    return added


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("reviewed", type=Path)
    args = parser.parse_args()
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=rw", uri=True) as db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        count = enrich(db, args.reviewed)
    print(f"Added {count} settlement estimates.")


if __name__ == "__main__":
    main()
