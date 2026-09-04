# Classroom Jeopardy Studio

A React classroom-game builder with a local Django/SQLite backend. Accounts own their games, owners can edit or delete only their own records, and a game can be private or published through a read-only play link.

## Architecture

- The Vite/React frontend builds to `site/` for GitHub Pages at `https://jens246.github.io/jeopardy/`.
- Django REST Framework serves the JSON API on port 8787.
- User and game data live only in `data/jeopardy.sqlite3` on this machine.
- Djoser and SimpleJWT provide account and session endpoints. Passwords use Django's Argon2 hasher.
- The browser keeps a rotating refresh token for up to 30 days. Sign-out blacklists it.
- django-axes locks a username/IP pair for an hour after five failed logins.
- Caddy must terminate HTTPS at `https://jeopardy.150-136-117-187.sslip.io` and proxy to port 8787.
- React Router uses hash URLs so browser Back/Forward and direct links work on static GitHub Pages without rewrite rules.
- The optional AI builder calls Gemini directly from the browser. New 25-clue boards use Gemini 3.5 Flash; focused editor revisions first use the faster Gemini 3.5 Flash-Lite and automatically retry with Flash if the quick model returns the board unchanged. The editor verifies and names the fields that actually changed before reporting success. The API key stays in that browser's local storage and never passes through this server.
- Games autosave to the signed-in account after a short idle delay. Incomplete games remain private drafts; publishing is enabled only when all 25 clues and responses are complete.
- Sharing has three owner-controlled levels: private games have no anonymous link, unlisted games work by direct link but stay out of the public library, and public games are listed and shareable. Existing published games migrate to public so their links keep working.
- The AI builder optionally accepts up to 10 PDF, DOCX, TXT, Markdown, CSV, or JSON source files. Text extraction happens in the browser with PDF.js and Mammoth, and users can review the exact extracted text before generating. Files are not uploaded to this server or stored with the game; the reviewed text is sent directly to Gemini only when generation starts.

The public frontend URL is not a secret. Private operations still require a valid bearer token, and ownership is checked again by the backend.

## Local development

Requires Python 3.11+, Node.js, and npm.

```bash
cd /config/projects/jeopardy
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
npm ci
.venv/bin/python django_backend/manage.py migrate
DJANGO_DEBUG=1 .venv/bin/python django_backend/manage.py runserver 127.0.0.1:8787
npm run dev
```

Open `http://127.0.0.1:5173/jeopardy/`. Vite proxies `/api` to Django while developing.

Create an initial account non-interactively:

```bash
.venv/bin/python django_backend/manage.py create_owner USERNAME --password 'A long unique password'
```

Users can also create an account from the sign-in screen. Passwords must be at least 12 characters and pass Django's standard password validation.

## Production service

The checked-in PM2 definition starts Gunicorn on `0.0.0.0:8787`:

```bash
pm2 startOrReload ecosystem.config.cjs
pm2 save
```

Port 8787 is intended for the host reverse proxy, not direct Internet exposure. The host Caddy configuration includes `ops/Caddyfile.host` and proxies to `webtop:8787` over the private Docker network. Caddy sets `X-Forwarded-Proto: https` by default.

`ops/backend-services.json` contains the registry record to merge into `/config/backend-services.json`.

## GitHub Pages

Build the deployable static site, then commit and push `site/`:

```bash
npm run build
git add site
git commit -m "Build GitHub Pages frontend"
git push origin main
```

The checked-in GitHub Actions workflow publishes `site/` after a push to `main`. Vite uses the `/jeopardy/` base path. Shared games use a hash URL such as `https://jens246.github.io/jeopardy/#/public/GAME_UUID/play`, so GitHub Pages does not need SPA rewrite rules. Older `?game=GAME_UUID` links are redirected in the browser for compatibility.

## Data and backup

The database and generated Django secret are ignored by Git. Back up SQLite safely while the service is running with:

```bash
.venv/bin/python django_backend/manage.py dbshell
```

Then run `.backup /safe/path/jeopardy-backup.sqlite3` at the SQLite prompt. Alternatively stop Gunicorn and copy `data/jeopardy.sqlite3`.

To import the older local database after creating its owner:

```bash
.venv/bin/python django_backend/manage.py import_legacy_games USERNAME --source data/jeopardy.db
```

## API

- `GET /api/health` — public health check.
- `POST /api/auth/users/` — create an account.
- `POST /api/auth/jwt/create/` — sign in.
- `POST /api/auth/jwt/refresh/` — rotate the remembered session.
- `POST /api/auth/jwt/blacklist/` — sign out.
- `GET /api/games` — list the signed-in user's games.
- `POST /api/games` — save or delete a game; ownership is enforced.
- `GET /api/public/games` — list games with `public` visibility without authentication.
- `GET /api/public/games/<uuid>` — load an `unlisted` or `public` game by direct link without authentication.

## Verification

```bash
npm run build
.venv/bin/python django_backend/manage.py check --deploy
.venv/bin/python django_backend/manage.py test library
```

Never commit `data/`, `.env` files, credentials, or generated secret keys.
