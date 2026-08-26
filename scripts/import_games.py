#!/usr/bin/env python3
"""Import a Google Apps Script export or other compatible game-library JSON."""

from __future__ import annotations

import argparse
import json
import sys
from contextlib import closing
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from server import connect, save_game  # noqa: E402


def source_bytes(source: str) -> bytes:
    if source.startswith(("https://", "http://")):
        parts = urlsplit(source)
        query = dict(parse_qsl(parts.query))
        query.setdefault("action", "list")
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
        with urlopen(url, timeout=30) as response:
            return response.read()
    return Path(source).read_bytes()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="A JSON file or Google Apps Script /exec URL")
    args = parser.parse_args()

    payload = json.loads(source_bytes(args.source))
    games = payload.get("games") if isinstance(payload, dict) else payload
    if not isinstance(games, list):
        raise SystemExit("The source must contain a games array.")

    with closing(connect()):
        pass
    for game in games:
        original_updated_at = game.get("updatedAt")
        saved = save_game(game)
        if original_updated_at:
            saved["updatedAt"] = original_updated_at
            encoded = json.dumps(saved, ensure_ascii=False, separators=(",", ":"))
            with closing(connect()) as connection:
                connection.execute(
                    "UPDATE games SET updated_at = ?, game_json = ? WHERE id = ?",
                    (original_updated_at, encoded, saved["id"]),
                )
                connection.commit()

    print(f"Imported {len(games)} games.")


if __name__ == "__main__":
    main()
