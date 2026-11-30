# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

BantuLex is a linguistic data management system for Bantu languages, built for the Ghent Centre for Digital Humanities. It imports Excel/CSV data into a SQLite database (`data/bantulex.db`) and provides a Crouton web admin app on that file. The exporters produce the data for the geographic/phonological map, which lives in a separate project.

## Common Commands

All task automation uses `just` (see `justfile`):

```bash
just up           # Start all containers (except the admin profile)
just down         # Stop all containers
just rebuild      # Rebuild and restart all containers (except the admin profile)
just reinit       # Full reset: rebuild + reset DB + import
just import       # Run data import (Excel/CSV → data/bantulex.db)
just export-all   # Run all exporters
just export-evolex  # Export to EvoLex Excel format
just export-tofix   # Worklist of import errors/warnings → data/to_fix.html (links to /admin)
just migrate-db   # Add new tables/columns from model.py to an existing data/bantulex.db
just reset-db     # Back up data/bantulex.db to backups/ and remove it
just admin        # Build + start the Crouton admin (compose profile "admin", :4444/admin/)
just admin-dev    # Admin with hot reload (admin/docker-compose.yml, dev profile)
just admin-test   # Admin typecheck, build and API tests in its dev container
just admin-e2e    # Admin browser tests: Playwright in the container drives the host Chrome over CDP
just publish-db   # Redacted copy of data/bantulex.db for the site → published/bantulex.db (rules: utils/publish/redact.sql)
just pihka-up     # publish-db, then Caddy on :9161, a copy of the server's system Caddy: the site, published/bantulex.db and the admin proxy
just backup-up    # Scheduled backups into backups/ (compose profile "backup"); just backup / just restore <archive>
just deploy       # Build the site, rsync it to BANTULEX_DEPLOY_HOST:/data/bantulex_tst/public, then publish-db-server
just publish-db-server  # Publish the server's database to /data/bantulex_tst/published (Docker on the server)
```

Python tools can also be run directly via Docker:

```bash
docker compose run --rm utils uv run importer
docker compose run --rm utils uv run export-evolex
```

The Python workspace uses `uv` — there is no formal test suite.

## Architecture

### Data Flow

```
Excel/CSV files
      ↓
  [Importer] — Python, openpyxl, SQLModel
      ↓
  data/bantulex.db — SQLite (DB_PATH in utils/utils.env) ←→ [Crouton Admin] (NestJS API /api + Vue UI /admin/, admin/)
      ↓
  [Exporters]
  ├─ EvoLex (Excel)
  └─ to-fix worklist (HTML)
        ↓
  data/
```

The admin's Prisma schema and resources are introspected from `data/bantulex.db`; when `model.py` changes, update them as described in `admin/README.md`.

### Services (Docker Compose)

| Service           | Port | Description                                           |
| ----------------- | ---- | ----------------------------------------------------- |
| `admin`           | 4444 | Crouton admin app; `admin` profile, edits `data/bantulex.db` (see `admin/README.md`) |
| `caddy`           | 9161 | Web server (`Caddyfile`): Pihka site on `/`, `published/bantulex.db` (not `data/`) on `/database/bantulex.db`, admin proxied on `/admin/` and `/api` |
| `backup`          | —    | offen/docker-volume-backup; `backup` profile, archives `data/bantulex.db` into `backups/` on the schedules in `backup-schedules/`, stopping the admin during the copy |
| `utils`           | —    | Python build context for import/export tools          |

### Python Workspace (`utils/`)

Managed as a `uv` workspace with four packages:

- **`importer/`** — reads Excel/CSV, validates, inserts into the SQLite database (`DB_PATH`). Entry point: `src/importer/cli.py`
- **`exporter/`** — two separate scripts (EvoLex, to-fix worklist)
- **`utilities/`** — shared code: SQLModel ORM definitions (`model.py`), DB connection, config
- **`documenter/`** — schema visualization tool

The canonical data model is in [utils/utilities/src/utilities/model.py](utils/utilities/src/utilities/model.py). Key tables: `Variety`, `Reflex`, `Reconstruction`, `Location`, `Fieldwork`, `Source`, `SourceEntries`.

## Configuration

- Python tools: `utils/utils.env` (`DB_PATH`, `DATA_ROOT`, optional `EXCEL_FILE`, optional `BLR_FILE`); `dev.env` is loaded by Docker Compose for `utils`.
- Admin: `HOST`, `PORT`, `DATABASE_PATH` (defaults in `admin/Dockerfile`); it has no login, so only expose it on localhost or behind an authenticating proxy.

On the server, the system Caddy serves the site from `/data/bantulex_tst/public` (`just deploy`), the published database from `/data/bantulex_tst/published` and proxies `/admin` and `/api` to the admin container, which is deployed separately from its own compose file (see `docs/deployment.md`). The `caddy` and `backup` services in `compose.yml` are for dev; the backup service can be added to the server's admin compose.
