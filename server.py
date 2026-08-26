#!/usr/bin/env python3
"""Local server and SQLite API for Classroom Jeopardy Studio."""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse


PROJECT_DIR = Path(__file__).resolve().parent
SITE_DIR = PROJECT_DIR / "site"
DATA_DIR = Path(os.environ.get("JEOPARDY_DATA_DIR", PROJECT_DIR / "data"))
DATABASE_PATH = DATA_DIR / "jeopardy.db"
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8787"))


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS games (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            subtitle TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            game_json TEXT NOT NULL
        )
        """
    )
    return connection


def validate_game(value: object) -> dict:
    if not isinstance(value, dict):
        raise ValueError("The game must be a JSON object.")

    game = dict(value)
    if not isinstance(game.get("id"), str) or not game["id"].strip():
        raise ValueError("The game needs an id.")
    if not isinstance(game.get("title"), str) or not game["title"].strip():
        raise ValueError("The game needs a title.")

    categories = game.get("categories")
    if not isinstance(categories, list) or len(categories) != 5:
        raise ValueError("The game must have five categories.")
    for category in categories:
        if not isinstance(category, dict) or not isinstance(category.get("name"), str) or not category["name"].strip():
            raise ValueError("Each category needs a name.")
        clues = category.get("clues")
        if not isinstance(clues, list) or len(clues) != 5:
            raise ValueError("Each category needs five clues.")
        for clue in clues:
            if not isinstance(clue, dict):
                raise ValueError("Each clue must be an object.")
            if not isinstance(clue.get("clue"), str) or not clue["clue"].strip():
                raise ValueError("Each clue needs clue text.")
            if not isinstance(clue.get("response"), str) or not clue["response"].strip():
                raise ValueError("Each clue needs a response.")

    game["subtitle"] = game.get("subtitle") if isinstance(game.get("subtitle"), str) else ""
    game["createdAt"] = game.get("createdAt") or utc_now()
    game["updatedAt"] = utc_now()
    return game


def list_games() -> list[dict]:
    with closing(connect()) as connection:
        rows = connection.execute(
            "SELECT game_json FROM games ORDER BY updated_at DESC"
        ).fetchall()
    return [json.loads(row["game_json"]) for row in rows]


def save_game(value: object) -> dict:
    game = validate_game(value)
    encoded = json.dumps(game, ensure_ascii=False, separators=(",", ":"))
    with closing(connect()) as connection:
        connection.execute(
            """
            INSERT INTO games (id, title, subtitle, created_at, updated_at, game_json)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                subtitle = excluded.subtitle,
                created_at = excluded.created_at,
                updated_at = excluded.updated_at,
                game_json = excluded.game_json
            """,
            (
                game["id"],
                game["title"],
                game["subtitle"],
                game["createdAt"],
                game["updatedAt"],
                encoded,
            ),
        )
        connection.commit()
    return game


def delete_game(game_id: str) -> bool:
    with closing(connect()) as connection:
        cursor = connection.execute("DELETE FROM games WHERE id = ?", (game_id,))
        connection.commit()
    return cursor.rowcount > 0


class JeopardyHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        super().end_headers()

    def send_json(self, value: object, status: HTTPStatus = HTTPStatus.OK) -> None:
        payload = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self.send_json({"ok": True, "database": str(DATABASE_PATH), "games": len(list_games())})
            return
        if parsed.path == "/api/games":
            action = parse_qs(parsed.query).get("action", ["list"])[0]
            if action != "list":
                self.send_json({"ok": False, "error": "Unknown action."}, HTTPStatus.BAD_REQUEST)
                return
            self.send_json({"ok": True, "games": list_games()})
            return
        super().do_GET()

    def do_POST(self) -> None:
        if urlparse(self.path).path != "/api/games":
            self.send_json({"ok": False, "error": "Not found."}, HTTPStatus.NOT_FOUND)
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length > 2_000_000:
                raise ValueError("The request is too large.")
            body = json.loads(self.rfile.read(content_length) or b"{}")
            action = body.get("action")
            if action == "save" and "game" in body:
                game = save_game(body["game"])
                self.send_json({"ok": True, "id": game["id"], "updatedAt": game["updatedAt"]})
                return
            if action == "delete" and body.get("id"):
                game_id = str(body["id"])
                self.send_json({"ok": True, "id": game_id, "deleted": delete_game(game_id)})
                return
            raise ValueError("Expected a save or delete action.")
        except (json.JSONDecodeError, ValueError) as error:
            self.send_json({"ok": False, "error": str(error)}, HTTPStatus.BAD_REQUEST)
        except Exception as error:
            self.log_error("API failure: %s", error)
            self.send_json({"ok": False, "error": "The local database request failed."}, HTTPStatus.INTERNAL_SERVER_ERROR)


def main() -> None:
    with closing(connect()):
        pass
    server = ThreadingHTTPServer((HOST, PORT), JeopardyHandler)
    print(f"Classroom Jeopardy Studio: http://{HOST}:{PORT}", flush=True)
    print(f"SQLite database: {DATABASE_PATH}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
