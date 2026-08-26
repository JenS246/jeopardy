import uuid
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase
from .models import Game


def game_payload(game_id=None, title="Test Game", visibility="public"):
    return {
        "id": str(game_id or uuid.uuid4()),
        "title": title,
        "subtitle": "Authentication test",
        "categories": [
            {
                "name": f"Category {category}",
                "clues": [
                    {"clue": f"Clue {clue}", "response": f"Response {clue}", "notes": ""}
                    for clue in range(5)
                ],
            }
            for category in range(5)
        ],
        "visibility": visibility,
    }


@override_settings(SECURE_SSL_REDIRECT=False)
class GamePermissionTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.owner = User.objects.create_user("owner", password="A-strong-test-password-2026")
        self.other = User.objects.create_user("other", password="Another-strong-password-2026")

    def test_authentication_ownership_and_public_read(self):
        payload = game_payload()
        self.client.force_authenticate(self.owner)
        response = self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.assertEqual(200, response.status_code)
        self.assertTrue(response.data["isPublic"])
        self.assertEqual("public", response.data["visibility"])
        self.assertEqual(f"https://jens246.github.io/jeopardy/#/public/{payload['id']}/play", response.data["publicUrl"])

        self.client.force_authenticate(self.other)
        self.assertEqual([], self.client.get(reverse("games")).data["games"])
        denied = self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.assertEqual(400, denied.status_code)
        deleted = self.client.post(reverse("games"), {"action": "delete", "id": payload["id"]}, format="json")
        self.assertFalse(deleted.data["deleted"])

        self.client.force_authenticate(None)
        public = self.client.get(reverse("public-game", args=[payload["id"]]))
        self.assertEqual(200, public.status_code)
        self.assertEqual(payload["id"], public.data["games"][0]["id"])
        self.assertEqual(401, self.client.get(reverse("games")).status_code)

    def test_private_game_is_not_public(self):
        payload = game_payload(visibility="private")
        self.client.force_authenticate(self.owner)
        self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.client.force_authenticate(None)
        self.assertEqual(404, self.client.get(reverse("public-game", args=[payload["id"]])).status_code)

    def test_unlisted_game_has_direct_link_but_is_absent_from_public_list(self):
        payload = game_payload(visibility="unlisted")
        self.client.force_authenticate(self.owner)
        saved = self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.assertEqual(200, saved.status_code)
        self.assertEqual("unlisted", saved.data["visibility"])
        self.assertIsNotNone(saved.data["publicUrl"])

        self.client.force_authenticate(None)
        self.assertEqual([], self.client.get(reverse("public-games")).data["games"])
        direct = self.client.get(reverse("public-game", args=[payload["id"]]))
        self.assertEqual(200, direct.status_code)
        self.assertEqual("unlisted", direct.data["games"][0]["visibility"])

    def test_incomplete_private_drafts_autosave_but_cannot_be_published(self):
        payload = game_payload(title="", visibility="private")
        payload["categories"][0]["clues"][0]["clue"] = ""
        payload["categories"][0]["clues"][0]["response"] = ""
        self.client.force_authenticate(self.owner)
        saved = self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.assertEqual(200, saved.status_code)
        self.assertFalse(saved.data["isPublic"])

        payload["visibility"] = "unlisted"
        rejected = self.client.post(reverse("games"), {"action": "save", "game": payload}, format="json")
        self.assertEqual(400, rejected.status_code)
        self.assertIn("Complete the title", str(rejected.data))

    def test_account_registration_uses_argon2_and_can_log_in(self):
        self.client.force_authenticate(None)
        response = self.client.post("/api/auth/users/", {
            "username": "new_teacher",
            "password": "A-unique-classroom-password-2026",
            "re_password": "A-unique-classroom-password-2026",
        }, format="json")
        self.assertEqual(201, response.status_code)
        user = get_user_model().objects.get(username="new_teacher")
        self.assertTrue(user.password.startswith("argon2$"))
        login = self.client.post("/api/auth/jwt/create/", {
            "username": "new_teacher", "password": "A-unique-classroom-password-2026",
        }, format="json")
        self.assertEqual(200, login.status_code)
        self.assertIn("refresh", login.data)
