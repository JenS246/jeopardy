from django.db import migrations, models


def list_existing_public_games(apps, schema_editor):
    Game = apps.get_model("library", "Game")
    Game.objects.filter(is_public=True).update(is_listed=True)


class Migration(migrations.Migration):
    dependencies = [("library", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="game",
            name="is_listed",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(list_existing_public_games, migrations.RunPython.noop),
    ]
