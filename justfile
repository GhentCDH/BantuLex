set dotenv-load

# Pihka-site: gebouwde site, server (bv. user@gcdhdockqas1) en de map die de systeem-Caddy daar serveert
PIHKA_URL     := "http://localhost:9161"
DIST          := "dist/bantulex"
DEPLOY_HOST   := env("BANTULEX_DEPLOY_HOST", "")
DEPLOY_PUBLIC := env("BANTULEX_DEPLOY_PUBLIC", "/data/bantulex_tst/public")
# Map met de database van de admin en map met de gepubliceerde kopie op de server
DEPLOY_DATA      := env("BANTULEX_DEPLOY_DATA", "/data/bantulex_tst/data")
DEPLOY_PUBLISHED := env("BANTULEX_DEPLOY_PUBLISHED", "/data/bantulex_tst/published")

# Gepubliceerde kopie voor de site (publish-db): bron en doelmap, ook gelezen door de caddy-service
PUBLISH_DB    := env("BANTULEX_DB", "data/bantulex.db")
PUBLISHED     := env("BANTULEX_PUBLISHED", "published")
PUBLISH_IMAGE := "python:3.13-alpine"

# Crouton URL
ADMIN_URL := "http://localhost:4444/admin/"

# ── Docker lifecycle ─────────────────────────────────────────────────────────

# Het admin-profiel staat bewust niet in `up`/`rebuild`: de admin heeft data/bantulex.db nodig.
rebuild:
    docker compose --profile admin down -t 1
    docker compose up -d --build

up:
    docker compose up -d

down:
    docker compose --profile admin down

# ── Modelgeneratie ───────────────────────────────────────────────────────────

generate-diagram:
    docker compose run -w /app/utils/documenter --rm utils uv run document

# ── Import ───────────────────────────────────────────────────────────────────

# Optioneel een ander bestand in data/: just import "BantuLex_20261008.xlsx"
import file="bantulex.xlsx":
    docker compose run -e EXCEL_FILE="{{file}}" -w /app/utils/importer --rm utils uv run importer

# Gecontroleerde import in een nieuwe map. Zie docs/reviewed-import.md.
import-reviewed file review="geonames/changes.json":
    #!/bin/sh
    set -eu
    output=$(mktemp -d data/import-reviewed.XXXXXX)
    echo "Output: $output"
    docker compose run --rm -w /app/utils/importer \
        -e DATA_ROOT="/$output" -e DB_PATH="/$output/bantulex.db" \
        -e EXCEL_FILE="/data/{{file}}" -e BLR_FILE=/data/BLR_export.xlsx \
        -e IMPORT_REVIEW="/data/{{review}}" utils uv run importer

# Bestaande data/bantulex.db bijwerken naar model.py zonder herimport (behoudt admin-bewerkingen)
migrate-db:
    docker compose run --rm --no-deps -w /app/utils/importer utils uv run migrate-db

# ── Export (één script per "ding") ───────────────────────────────────────────

# Volledig EvoLex Excel-export
export-evolex:
    docker compose run  -w /app/utils/exporter --rm utils  uv run export-evolex
    

# Werklijst van importfouten voor de admin: data/to_fix.html (na een import)
export-tofix:
    docker compose run  -w /app/utils/exporter --rm utils  uv run export-tofix

# Alle exports in één keer
export-all: export-evolex export-tofix

# ── Publicatie (Pihka) ───────────────────────────────────────────────────────
# vendor/pihka is een git submodule van GhentCDH/Pihka en wordt nooit lokaal aangepast.
# site/ is de eigen BantuLex-UI; van Pihka gebruikt die alleen core/ (engine) en de kaartextensie.

# De site leest niet data/bantulex.db maar een gepubliceerde kopie (publish-db), zonder wat utils/publish/redact.sql
# weghaalt; de browser bouwt reflex_search zelf.

# Kopie van data/bantulex.db via de backup-API (veilig terwijl de admin schrijft), met de regels uit
# utils/publish/redact.sql, gecontroleerd en met VACUUM. Andere bron of doelmap: BANTULEX_DB, BANTULEX_PUBLISHED.

# Publiceert data/bantulex.db zonder wat utils/publish/redact.sql weghaalt naar published/bantulex.db
publish-db:
    #!/usr/bin/env bash
    set -euo pipefail
    test -f "{{PUBLISH_DB}}" || { echo "{{PUBLISH_DB}} bestaat niet (just import)"; exit 1; }
    mkdir -p "{{PUBLISHED}}"
    src="$(cd "$(dirname "{{PUBLISH_DB}}")" && pwd)"
    out="$(cd "{{PUBLISHED}}" && pwd)"
    docker run --rm --user "$(id -u):$(id -g)" \
        -v "$src:/src:ro" -v "$out:/out" -v "{{justfile_directory()}}/utils/publish:/publish:ro" \
        {{PUBLISH_IMAGE}} python /publish/publish_db.py "/src/$(basename "{{PUBLISH_DB}}")" /out/bantulex.db /publish/redact.sql

# Hetzelfde als publish-db, maar op de server (BANTULEX_DEPLOY_HOST) met Docker daar: de database van de admin
# in BANTULEX_DEPLOY_DATA naar BANTULEX_DEPLOY_PUBLISHED/bantulex.db.

# Publiceert de database van de admin op de server (zie docs/deployment.md)
publish-db-server:
    #!/usr/bin/env bash
    set -euo pipefail
    test -n "{{DEPLOY_HOST}}" || { echo "Zet BANTULEX_DEPLOY_HOST, bv. user@gcdhdockqas1"; exit 1; }
    # Script en regels gaan via stdin mee, zodat er niets van de repository op de server hoeft te staan.
    COPYFILE_DISABLE=1 tar -c -C utils/publish publish_db.py redact.sql | ssh "{{DEPLOY_HOST}}" \
        "docker run --rm -i -v {{DEPLOY_DATA}}:/src:ro -v {{DEPLOY_PUBLISHED}}:/out {{PUBLISH_IMAGE}} \
        sh -c 'mkdir /tmp/publish && tar -x -C /tmp/publish && python /tmp/publish/publish_db.py /src/bantulex.db /out/bantulex.db /tmp/publish/redact.sql'"

# Een bewerking in de admin staat pas op de site na de volgende `just publish-db`.

# Lokale Caddy op {{PIHKA_URL}} na publish-db: de site (live gemount, herlaad na wijzigingen) en de admin op /admin/
pihka-up: publish-db
    docker compose up -d caddy

# Voegt site/ en de gebruikte delen van Pihka samen tot één statische map
build-site:
    rm -rf {{DIST}}
    mkdir -p {{DIST}}/extensions
    cp -r site/. {{DIST}}/
    # Oude voorbereide databases in site/database horen niet in de site: Caddy serveert de gepubliceerde kopie.
    rm -rf {{DIST}}/database
    cp -r vendor/pihka/pihka/core {{DIST}}/core
    cp -r vendor/pihka/pihka/extensions/point_map {{DIST}}/extensions/point_map

# Bouwt de site, kopieert ze naar de server en publiceert daar de database (zie docs/deployment.md)
deploy: build-site && publish-db-server
    @test -n "{{DEPLOY_HOST}}" || (echo "Zet BANTULEX_DEPLOY_HOST, bv. user@gcdhdockqas1" && exit 1)
    # Gedeelde map: groep via setgid van de server, groepsschrijfbaar, geen maptijden (andermans mappen).
    rsync -rlptvO --chmod=D2775,F664 --delete --delay-updates {{DIST}}/ "{{DEPLOY_HOST}}:{{DEPLOY_PUBLIC}}/"

# Haalt de vastgezette Pihka-versie op (na clone of checkout)
pihka-init:
    git submodule update --init vendor/pihka

# Zet vendor/pihka op de nieuwste Pihka main; commit daarna de nieuwe submodule-pointer
pihka-update:
    git submodule update --init --remote vendor/pihka
    git -C vendor/pihka log --oneline -1

# ── Data Management (Crouton admin, zie admin/README.md) ─────────────────────

# Productie-image bouwen en starten op :4444 (vereist data/bantulex.db, schrijfbaar voor uid 1000)
admin:
    docker compose --profile admin up -d --build admin

# Dev-server met hot reload (UI :5555/admin/, API :4444/api); stop eerst `admin` (zelfde poort 4444)
admin-dev:
    cd admin && docker compose --profile dev up dev

# Typecheck, build en unit/integratietests in de dev-container
admin-test:
    cd admin && docker compose run --rm dev sh -c "pnpm typecheck && pnpm build && pnpm test"

# Start eerst Chrome met --remote-debugging-port=9222, zie admin/README.md
# Browsertests: Playwright in de container stuurt de Chrome op de host aan via CDP
admin-e2e:
    cd admin && docker compose --profile dev run --rm --service-ports e2e

# ── Database ─────────────────────────────────────────────────────────────────

# Verwijdert data/bantulex.db na een kopie naar backups/ (de admin werkt op hetzelfde bestand)
reset-db:
    mkdir -p backups
    if [ -f data/bantulex.db ]; then cp data/bantulex.db "backups/bantulex_$(date +%Y%m%d_%H%M%S).db"; fi
    rm -f data/bantulex.db data/bantulex.db-journal

reinit: rebuild reset-db import

# ── Back-ups (offen/docker-volume-backup, schema's in backup-schedules/) ─────

# Back-upservice starten: 7 dagelijkse, 4 wekelijkse, 3 maandelijkse en 1 jaarlijkse back-up in backups/
backup-up:
    mkdir -p backups
    docker compose --profile backup up -d backup

# Eenmalige back-up naar backups/bantulex-manual-*.tar.gz (stopt de admin enkele seconden)
backup:
    mkdir -p backups
    docker compose --profile backup run --rm --entrypoint backup backup

# Zet een back-up terug, bv. just restore backups/bantulex-daily-2026-10-21T03-00-00.tar.gz
# De huidige database gaat eerst naar backups/; de admin wordt gestopt en weer gestart.
restore archive:
    tar -xzOf "{{archive}}" /backup/data/bantulex.db > data/bantulex.db.restore
    docker compose --profile admin stop admin
    if [ -f data/bantulex.db ]; then mv data/bantulex.db "backups/bantulex_$(date +%Y%m%d_%H%M%S).db"; fi
    mv data/bantulex.db.restore data/bantulex.db
    rm -f data/bantulex.db-journal
    docker compose --profile admin start admin

# ── Dev helpers ──────────────────────────────────────────────────────────────

open-admin:
    open "{{ADMIN_URL}}"


# Vertaal gewijzigde teksten van de publieke site.
translate-site:
    node scripts/translate-site.mjs

test-site:
    node --test tests/site/*.test.mjs
