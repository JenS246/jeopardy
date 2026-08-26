from django.contrib import admin
from .models import Game


@admin.register(Game)
class GameAdmin(admin.ModelAdmin):
    list_display = ("title", "owner", "is_public", "updated_at")
    list_filter = ("is_public", "owner")
    search_fields = ("title", "subtitle", "owner__username")
    readonly_fields = ("created_at", "updated_at", "published_at")
