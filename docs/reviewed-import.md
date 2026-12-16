# Full import with reviewed corrections

## Prepare local inputs

Keep the original workbook and BLR_export.xlsx in data/. Keep the review files and GeoNames country ZIPs in data/geonames/. Back up this directory separately because Git ignores it.

1. Review the workbook against an isolated baseline. Check the place, country, fieldwork source, variety and indices. Keep similar names separate when the evidence conflicts. Do not infer a site from a country centroid or split a compound place name.
2. Save changes.json with the workbook SHA-256 in `sha256` and an array named `changes`. Each object has a one-based Excel `row`, header `field`, trimmed `before` and `after` strings and a `reason`. Use null for an empty input. Review each new workbook separately. A changed hash requires a new review.
3. Restrict changes to confirmed default coordinates, missing countries, variety name casing or spacing, and author-year spacing. Check the entire variety key including detailed branch and indices. Check title and uncertainty before combining sources. Preserve original coordinates, fieldwork regions, term text and all reflex rows.
4. Save reviewed.csv with columns `country,region,place,code,geoname_id`. Use the exact BantuLex hierarchy, including a blank region when appropriate. Review the country code and GeoNames ID together. Keep the corresponding [GeoNames country extracts](https://download.geonames.org/export/dump/) alongside this file. Retain the snapshot and verify its checksums before reuse. GeoNames data is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use a header-only CSV to skip geocoding.

## Run and validate

Run `just import-reviewed <workbook.xlsx>` from the repository root. Supply the optional second argument to select another review JSON relative to data/. Each run creates a fresh data/import-reviewed.* folder. The original workbook and admin database remain in place. Discard incomplete outputs from failed runs.

Project names use collapsed whitespace and the most frequent spelling per case-insensitive key, with the first spelling winning ties. Places use country and region as well as spelling. Only reviewed missing points with a unique matching GeoNames settlement and no existing coordinate are eligible. The coordinate source gives the GeoNames ID and the enrichment note identifies a settlement estimate. Historical fieldwork regions stay separate from present-day administrative divisions.

Check the exit status, import_rows.json, applied_changes.json and validation reports. Compare the row map, reflex content, source links and original coordinates to the baseline. Verify every added coordinate and review changed warnings. Run SQLite `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. Run the importer tests with `docker compose run --rm -w /app/utils/importer utils uv run python -m unittest discover -s tests`.

## Deployment decision

Review the result against any edits in the admin database before replacement. IDs for merged records can change. Back up the current database and stop writers before any planned switch. Deploy the matching admin version together with the reviewed database. Existing databases kept in service need `just migrate-db` before using the new admin field. Keep the previous database and admin release available for rollback. Publishing remains a separate operation.
