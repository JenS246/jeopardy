import json
import sqlite3
from pathlib import Path
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils.dateparse import parse_datetime
from library.models import Game


class Command(BaseCommand):
    help = "Import games from the previous local SQLite database."
    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--source", default="data/jeopardy.db")
    def handle(self, *args, **options):
        User = get_user_model()
        try:
            owner = User.objects.get(username=options["username"])
        except User.DoesNotExist as error:
            raise CommandError("Create the owner first.") from error
        source = Path(options["source"])
        if not source.exists():
            raise CommandError(f"Legacy database not found: {source}")
        connection = sqlite3.connect(source)
        try:
            rows = connection.execute("SELECT game_json FROM games").fetchall()
        finally:
            connection.close()
        for (encoded,) in rows:
            payload = json.loads(encoded)
            Game.objects.update_or_create(id=payload["id"], defaults={
                "owner": owner, "title": payload["title"], "subtitle": payload.get("subtitle", ""),
                "created_at": parse_datetime(payload["createdAt"]), "updated_at": parse_datetime(payload["updatedAt"]),
                "game_data": {"categories": payload["categories"]}, "is_public": True,
                "published_at": parse_datetime(payload["updatedAt"]),
            })
        self.stdout.write(self.style.SUCCESS(f"Imported {len(rows)} games for {owner.username}."))
