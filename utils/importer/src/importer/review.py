"""Reviewed Excel cell changes, scoped to one exact workbook."""

import hashlib
import json
from pathlib import Path

from .columns import SOURCE_GROUPS
from .parsing import clean_value, normalize_key

NAME_FIELDS = {"Variety (English)", "variety (French)", "Variety (Bantu)"}
AUTHOR_FIELDS = {group[0] for group in SOURCE_GROUPS}
LIMITS = {"Latitude": 90, "Longitude": 180}


def load_changes(path: Path, workbook: Path) -> dict[int, list[dict]]:
    review = json.loads(path.read_text(encoding="utf-8"))
    with workbook.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    if digest != review["sha256"]:
        raise ValueError("Review does not match the Excel workbook")
    changes = {}
    for item in review["changes"]:
        changes.setdefault(item["row"], []).append(item)
    return changes


def apply_changes(row: dict, changes: list[dict]) -> str | None:
    notes = []
    for item in changes:
        field, old, new = item["field"], item["before"], item["after"]
        reason = item["reason"].strip()
        if field not in row or not reason or clean_value(row[field]) != old:
            raise ValueError(f"Stale review at row {item['row']}, {field}")
        if field in LIMITS:
            valid = abs(float(new)) <= LIMITS[field]
            notes.append(reason)
        elif field == "Country":
            valid = old is None and bool(clean_value(new))
        elif field in NAME_FIELDS:
            valid = normalize_key((old,)) == normalize_key((new,))
        elif field in AUTHOR_FIELDS:
            valid = new == " ".join(old.split())
        else:
            valid = False
        if not valid:
            raise ValueError(f"Unsupported change at row {item['row']}, {field}")
        row[field] = new
    return " ".join(dict.fromkeys(notes)) or None
