# Classroom Jeopardy Studio

A browser-based classroom review game builder with editable categories, a searchable local game library, team scoring, and replayable game boards. The site and JSON API are served by one small Python process; saved games live in a local SQLite database.

## Run locally

Python 3.11 or newer is the only requirement.

```bash
cd /config/projects/jeopardy
python3 server.py
```

Open <http://127.0.0.1:8787>. The server binds to loopback by default, so the library is not exposed to other machines. Set `HOST`, `PORT`, or `JEOPARDY_DATA_DIR` to override the defaults.

To make the app available to trusted devices on the same local network, start it with `HOST=0.0.0.0` and use the host machine's LAN address. Do not expose this API directly to the public internet without adding authentication.

## Data

Games are stored in `data/jeopardy.db`. SQLite manages the database as a regular local file; no Google Sheet or hosted database is required. The database and its temporary WAL files are ignored by Git because they contain user-created data.

Back up the library by stopping the server and copying `data/jeopardy.db` to a safe location.

To import games from a prior Google Apps Script deployment or a compatible JSON export:

```bash
python3 scripts/import_games.py 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec'
python3 scripts/import_games.py path/to/export.json
```

Imports upsert by game ID, so they can be repeated without creating duplicates.

## API

- `GET /api/health` checks the server and database.
- `GET /api/games?action=list` lists games in most-recently-updated order.
- `POST /api/games` accepts the existing `{ "action": "save", "game": ... }` and `{ "action": "delete", "id": ... }` request shapes.

## Test

```bash
python3 -m unittest discover -s tests -v
```

The previous `GoogleAppsScript.gs` file remains only as migration reference; it is no longer used at runtime.
