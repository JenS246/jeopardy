from django.utils import timezone
from rest_framework import serializers
from .models import Game


class ClueSerializer(serializers.Serializer):
    clue = serializers.CharField(max_length=2000, trim_whitespace=True, allow_blank=True)
    response = serializers.CharField(max_length=1000, trim_whitespace=True, allow_blank=True)
    notes = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    used = serializers.BooleanField(required=False, default=False)


class CategorySerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, trim_whitespace=True, allow_blank=True)
    clues = ClueSerializer(many=True)

    def validate_clues(self, value):
        if len(value) != 5:
            raise serializers.ValidationError("Each category needs exactly five clues.")
        return value


class GamePayloadSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    title = serializers.CharField(max_length=200, trim_whitespace=True, allow_blank=True)
    subtitle = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    createdAt = serializers.DateTimeField(required=False)
    updatedAt = serializers.DateTimeField(required=False)
    categories = CategorySerializer(many=True)
    visibility = serializers.ChoiceField(choices=["private", "unlisted", "public"], required=False)
    isPublic = serializers.BooleanField(required=False)

    def validate_categories(self, value):
        if len(value) != 5:
            raise serializers.ValidationError("A game needs exactly five categories.")
        return value

    def validate(self, data):
        visibility = data.get("visibility")
        if not visibility:
            visibility = "public" if data.get("isPublic", False) else "private"
        data["visibility"] = visibility
        if visibility != "private":
            complete = bool(data.get("title", "").strip()) and all(
                category["name"].strip() and all(clue["clue"].strip() and clue["response"].strip() for clue in category["clues"])
                for category in data.get("categories", [])
            )
            if not complete:
                raise serializers.ValidationError("Complete the title, categories, clues, and responses before publishing.")
        return data


def public_url(game):
    return f"https://jens246.github.io/jeopardy/#/public/{game.id}/play"


def game_payload(game):
    visibility = "public" if game.is_public and game.is_listed else "unlisted" if game.is_public else "private"
    payload = dict(game.game_data)
    payload.update({
        "id": str(game.id), "title": game.title, "subtitle": game.subtitle,
        "createdAt": game.created_at.isoformat().replace("+00:00", "Z"),
        "updatedAt": game.updated_at.isoformat().replace("+00:00", "Z"),
        "visibility": visibility, "isPublic": game.is_public,
        "publicUrl": public_url(game) if game.is_public else None,
    })
    return payload


def save_payload(owner, payload):
    serializer = GamePayloadSerializer(data=payload)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    game = Game.objects.filter(id=data["id"]).first()
    if game and game.owner_id != owner.id:
        raise serializers.ValidationError("That game belongs to another account.")
    if not game:
        game = Game(id=data["id"], owner=owner)
    now = timezone.now()
    game.title = data["title"]
    game.subtitle = data.get("subtitle", "")
    game.created_at = data.get("createdAt") or now
    game.updated_at = now
    visibility = data["visibility"]
    game.is_public = visibility != "private"
    game.is_listed = visibility == "public"
    game.published_at = now if game.is_public and not game.published_at else game.published_at
    if not game.is_public:
        game.published_at = None
    game.game_data = {"categories": data["categories"]}
    game.save()
    return game
