import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


def sample_game(game_id="game-1"):
    clues = [{"clue": f"Clue {number}", "response": f"Response {number}", "notes": ""} for number in range(5)]
    return {
        "id": game_id,
        "title": "Test Game",
        "subtitle": "Local storage",
        "createdAt": "2026-01-01T00:00:00.000Z",
        "updatedAt": "2026-01-01T00:00:00.000Z",
        "categories": [{"name": f"Category {number}", "clues": clues} for number in range(5)],
    }


class DatabaseTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.data_dir_patch = patch.object(server, "DATA_DIR", Path(self.temp_dir.name))
        self.database_patch = patch.object(server, "DATABASE_PATH", Path(self.temp_dir.name) / "test.db")
        self.data_dir_patch.start()
        self.database_patch.start()

    def tearDown(self):
        self.database_patch.stop()
        self.data_dir_patch.stop()
        self.temp_dir.cleanup()

    def test_save_list_update_and_delete(self):
        game = server.save_game(sample_game())
        self.assertEqual([game["id"]], [item["id"] for item in server.list_games()])

        game["title"] = "Updated Game"
        server.save_game(game)
        self.assertEqual("Updated Game", server.list_games()[0]["title"])

        self.assertTrue(server.delete_game(game["id"]))
        self.assertEqual([], server.list_games())

    def test_invalid_game_is_rejected(self):
        game = sample_game()
        game["categories"] = []
        with self.assertRaisesRegex(ValueError, "five categories"):
            server.save_game(game)


if __name__ == "__main__":
    unittest.main()
