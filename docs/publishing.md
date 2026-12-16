# Publishing with Pihka

The public BantuLex website is a static site built on the
[Pihka](https://github.com/GhentCDH/Pihka) engine: static files and one SQLite
database, which the browser queries itself. There is no backend on the server,
only Caddy as a file server. The UI is BantuLex's own (`site/`); it does not use
Pihka's default UI. From Pihka it uses only the query engine (`core/engine`), the
vendored Preact and SQLite WASM (`core/vendor`) and the map extension
(`extensions/point_map`).

```
data/*.xlsx --just import--> data/bantulex.db <--edits-- admin (Crouton)
                                    |
                              just publish-db (copy, redaction rules, check, VACUUM)
                                    |
                                    v
                          published/bantulex.db --served as /database/bantulex.db--> browser (Pihka)

site/ + Pihka --just build-site--> dist/bantulex/ --just deploy--> public/ on the server
```

The site does not read the admin's database. The browser downloads the whole
database file, so anything in it is public, whatever the site shows. `just
publish-db` makes a copy without the internal data, and Caddy serves only that
copy at `/database/bantulex.db`. An edit in the admin is on the site after the
next publish. The database is not in `dist/`.

## Publish step

`just publish-db` runs `utils/publish/publish_db.py` in a `python:3.13-alpine`
container (standard library only; no host Python, Node or sqlite3). It:

1. copies `data/bantulex.db` with SQLite's online backup API (the same as the
   `sqlite3` `.backup` command), which is safe while the admin writes;
2. runs the rules in `utils/publish/redact.sql` on the copy, in one transaction
   with foreign keys off;
3. checks every rule: it fails when a column that a rule sets to NULL still
   has a value, or a table that a rule deletes from still has rows (within the
   rule's `WHERE` condition);
4. runs `VACUUM`, so no removed value survives in free pages, and
   `PRAGMA quick_check`;
5. replaces `published/bantulex.db` in one rename. When a step fails, the
   previous published file stays.

The source database is opened read-only. Set `BANTULEX_DB` to publish another
file and `BANTULEX_PUBLISHED` to write to another folder; the `caddy` service
reads the same variable, so it serves what `publish-db` wrote.

### Redaction rules

`utils/publish/redact.sql` holds the rules. Each rule is one of:

```sql
UPDATE <table> SET <column> = NULL [, <column> = NULL ...] [WHERE <condition>];
DELETE FROM <table> [WHERE <condition>];
```

Other statements are refused, because the check could not verify them. Set
columns to NULL rather than dropping them, so the site's queries keep working.

Active rules:

| Rule | Why |
| --- | --- |
| `UPDATE fieldwork SET data_entered_by = NULL` | Who entered the data is internal (#82). |
| `UPDATE reconstruction SET blr_index = NULL, word = NULL, … WHERE blr_index IS NULL OR blr_index >= 10000` | BLRs from 10000 up are not public yet (#80). The row stays, so its reflexes keep the link; the site shows them as "BLR pending". |
| Clear reflex reconstruction notes containing a number of at least five digits | Pending BLR indices also occur in unlinked and mixed references. |
| Clear reflex notes consisting only of a number of at least five digits | Suppress bare pending indices while retaining bibliographic links. |

### When it runs

By hand. In dev, `just pihka-up` runs `publish-db` before it starts Caddy; run
`just publish-db` again to put later admin edits on the site. On the server,
`just deploy` publishes after the site is copied, and `just publish-db-server`
publishes the server's database without a site deploy (see
[deployment](deployment.md#database)).

## Layout

| Path | Contents |
| --- | --- |
| `vendor/pihka/` | Git submodule of GhentCDH/Pihka, pinned to one commit. Never edit it here. |
| `site/` | The BantuLex site. It is the web root; `build-site` adds Pihka's `core/` and `extensions/point_map/` beside it. |
| `site/config.json` | Database URL, perspectives (`reflex_search` and `blr_reconstruction` are materialized with indexes), the engine plugin and the sound structure inventories. |
| `site/main.js` | Composition root: opens the database with the Pihka engine and mounts the UI. |
| `site/engine/filters.js` | Engine plugin with the BantuLex filter types (`values`, `contains`, `gloss`, `blr-structure`, `source`). All SQL lives here. |
| `site/ui/` | Preact UI: views (`search`, `blr`, `reflex`, `source`), components (meaning search, sound structure, column filter, results, map), URL state and translations (en, nl). |
| `dist/` | The built site. Gitignored. |

### Views

- `#/` (search): meaning search, sound structure and a filter on every result
  column, with the reflexes as a table or a map (coloured by BLR index,
  Guthrie zone or branch; each branch has a fixed colour, set in
  `categoryColors` in `site/config.json`; use colours of the `mapTheme`
  palette, as the clustered map groups pins by palette colour). All search state is in the URL, so every result can be shared.
  The palette has 7 colours: the 7 most frequent values in the result get
  one each, and the rest share a grey legend entry such as "other BLRs (8)"
  (Pihka's `categorize()`). Rows without a value have their own grey entry
  ("no BLR", "no zone", "no branch"). Both entries explain themselves in a
  tooltip.
- `#/blr/<index>`: one BLR index with its reconstruction, sound structure and
  reflexes. The BLR links in the results go here.
- `#/reflex/<id>`: one reflex with its variety, location, fieldwork, sources and
  reconstruction. Each source links to its source page.
- `#/source/<id>`: one source with what `source` stores (author and year,
  title, year uncertain), the number of reflexes it is the primary or a cited
  source of, and those reflexes as a table or map with CSV download (filter
  type `source` in `site/engine/filters.js`).

A reflex whose reconstruction has no BLR index in the published database (see
the redaction rules) shows "BLR pending": `reflex_search` gives it the
`blr_index` and `blr_label` `pending`, which the table, the column filter, the
map legend and the reflex page show as "BLR pending" without a link.
`blr_reconstruction` leaves such reconstructions out, so the BLR table, the BLR
pages and the sound structure never show them.

The meaning search matches whole words, case-insensitive for ASCII letters. On
the reflex level, English searches `reflex.meaning` and French searches
`reflex.translation`; on the BLR level it searches `reconstruction.english` or
`reconstruction.french`. The semantic mode is a placeholder for a later
embedding-based search.

"Download CSV" (on the search and BLR pages, in every view) saves all rows that
match the current filters as UTF-8 CSV with a BOM, so Excel keeps the
diacritics: the table columns, plus the coordinates for reflexes. It uses
Pihka's `toCsv` (`core/ui/runtime/csv.js`).

Pihka's own documentation explains the engine and the map extension: see
`vendor/pihka/ARCHITECTURE.md` and `vendor/pihka/pihka/extensions/point_map/README.md`.

### Feedback

The footer of every page has "Report a problem" and "Suggestion" links, the
reflex page a per-reflex suggestion link and the map views "Propose a BLR for
this result". They open the feedback issue form on GitHub (`feedback` in
`site/config.json`, `.github/ISSUE_TEMPLATE/01-feedback.yml`), prefilled
through its field ids with the current URL as `page`. There is no backend:
reporters need a GitHub account and the issue is public.

## First setup

```sh
git clone --recurse-submodules git@github.com:GhentCDH/BantuLex.git
# or, in an existing clone:
just pihka-init
```

The submodule URL is relative (`../Pihka.git`), so it uses the same protocol
(SSH or HTTPS) as your BantuLex clone.

## Steps

1. **`just import`** fills `data/bantulex.db`; after that, the admin edits it.
2. **`just pihka-up`** publishes the database (`just publish-db`) and starts
   the `caddy` service on http://localhost:9161. `site/`, the Pihka submodule
   and `published/` are mounted live: reload the browser after a change or a
   new `just publish-db`. With `just admin` running, the admin is on
   http://localhost:9161/admin/ too.
3. **`just deploy`** builds `dist/bantulex` (`site/` plus Pihka's `core/` and
   `extensions/point_map/`), copies it with rsync to the folder that the
   system Caddy serves and publishes the server's database there. Set
   `BANTULEX_DEPLOY_HOST=<user>@<host>` first. For data changes only, run
   `just publish-db-server`. See [deployment](deployment.md).

## Database loading

The browser downloads the whole database (about 9 MB with zstd) and opens it in
memory. The database has no `reflex_search` or `blr_reconstruction`
tables: they are perspectives with `"materialize": true`, and the Pihka engine
builds them with their indexes on every page load (about 0.6 s for 185,000
reflexes). The site does not use full-text search
(`"enrichment": {"fts": false}`), so no search indexes are built.

Do not run Pihka's `prepareSampleDatabase` on `data/bantulex.db`. It writes
these tables into the file, and the admin does not update them. If the file has
them anyway, `site/main.js` drops them from the in-memory copy (with a console
warning), and the engine builds them again from the current data.

## Caching

Caddy sends `Cache-Control: no-cache` for the database, HTML, JavaScript, CSS
and JSON. The browser keeps its copy and revalidates it with the `ETag` (from
the file's modification time and size) on every load: an unchanged database
costs one `304` response, a published one is downloaded again. There is no
version number to raise after a publish.

`publish-db` replaces the file in one rename, so a download gets either the
old or the new file, never a mix, and the admin's writes do not affect it.

## Web server

On the server, the system Caddy serves the site and proxies the admin. In dev,
the `caddy` service runs the `Caddyfile`, a copy of that server block with
local paths:

| Path | Dev (`Caddyfile`) | Server (system Caddy) |
| --- | --- | --- |
| `/admin/*`, `/api/*` | Reverse proxy to `admin:4444` | Reverse proxy to `127.0.0.1:8190` |
| `/core/*`, `/extensions/point_map/*` | `/srv/pihka` (the Pihka submodule) | `public/`, where `build-site` put them |
| `/database/bantulex.db` | `/srv/published/bantulex.db` (`published/`) | `/data/bantulex_tst/published/bantulex.db` |
| everything else | `/srv/site` (`site/`) | `/data/bantulex_tst/public` |

`/admin` redirects to `/admin/`. Static files and the database get the same
`no-cache` and compression rules as on the server. The server's
`security_headers`, `cache_static` and `ugent_only` snippets are not copied.
The admin has no login; in dev the port is published on localhost only. The
`caddy` service mounts only `published/`, not `data/`.

## Updating Pihka

```sh
just pihka-update          # moves vendor/pihka to the newest Pihka main
just pihka-up              # test
git add vendor/pihka
git commit -m "chore(vendor): update pihka"
```

If Pihka needs a change for BantuLex (a bug fix, a new plugin hook), make it in
the Pihka repository, then update the submodule. Do not commit changes inside
`vendor/pihka`.
