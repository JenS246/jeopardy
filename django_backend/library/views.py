from django.db import transaction
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import Game
from .serializers import game_payload, save_payload


class HealthView(APIView):
    permission_classes = [AllowAny]
    def get(self, request):
        return Response({"ok": True})


class GameLibraryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        games = Game.objects.filter(owner=request.user)
        return Response({"ok": True, "games": [game_payload(game) for game in games]})

    @transaction.atomic
    def post(self, request):
        action = request.data.get("action")
        if action == "save" and request.data.get("game"):
            game = save_payload(request.user, request.data["game"])
            saved = game_payload(game)
            return Response({"ok": True, "id": str(game.id), "updatedAt": saved["updatedAt"], "visibility": saved["visibility"], "isPublic": game.is_public, "publicUrl": saved["publicUrl"]})
        if action == "delete" and request.data.get("id"):
            deleted, _ = Game.objects.filter(id=request.data["id"], owner=request.user).delete()
            return Response({"ok": True, "id": request.data["id"], "deleted": deleted > 0})
        return Response({"ok": False, "error": "Expected a save or delete action."}, status=status.HTTP_400_BAD_REQUEST)


class PublicGameListView(APIView):
    permission_classes = [AllowAny]
    def get(self, request):
        games = Game.objects.filter(is_public=True, is_listed=True)
        return Response({"ok": True, "games": [game_payload(game) for game in games]})


class PublicGameDetailView(APIView):
    permission_classes = [AllowAny]
    def get(self, request, game_id):
        game = Game.objects.filter(id=game_id, is_public=True).first()
        if not game:
            return Response({"ok": False, "error": "Game not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"ok": True, "games": [game_payload(game)]})
