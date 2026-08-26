from django.urls import path
from .views import GameLibraryView, HealthView, PublicGameDetailView, PublicGameListView

urlpatterns = [
    path("health", HealthView.as_view(), name="health"),
    path("games", GameLibraryView.as_view(), name="games"),
    path("public/games", PublicGameListView.as_view(), name="public-games"),
    path("public/games/<uuid:game_id>", PublicGameDetailView.as_view(), name="public-game"),
]
