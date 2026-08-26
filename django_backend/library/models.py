import uuid
from django.conf import settings
from django.db import models
from django.db.models import Q


class Game(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="games")
    title = models.CharField(max_length=200)
    subtitle = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField()
    updated_at = models.DateTimeField()
    game_data = models.JSONField()
    is_public = models.BooleanField(default=False)
    is_listed = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["owner", "-updated_at"], name="game_owner_updated_idx"),
            models.Index(fields=["-updated_at"], name="game_public_updated_idx", condition=Q(is_public=True)),
        ]

    def __str__(self):
        return self.title
