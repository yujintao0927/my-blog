import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / "scripts" / "prepare_images.py"


class ImagePreparation(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("prepare_images", SOURCE)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.model = {"services": {name: {"image": image} for name, image in {
            "nginx": "nginx:1.28.0-alpine", "mysql": "mysql:8.4.8",
            "frontend": "ghcr.io/yujintao0927/my-blog/frontend@sha256:" + "a" * 64,
            "backend": "ghcr.io/yujintao0927/my-blog/backend@sha256:" + "b" * 64,
        }.items()}}

    def test_only_application_images_are_pulled_after_cache_checks(self):
        with patch.object(self.module.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "linux/amd64\n", "")) as run:
            self.module.prepare_images(self.model)
        pulls = [call.args[0] for call in run.call_args_list if call.args[0][1] == "pull"]
        self.assertEqual(pulls, [["docker", "pull", self.model["services"][role]["image"]] for role in ("frontend", "backend")])
        self.assertEqual(len(run.call_args_list), 4)
        self.assertTrue(all(call.args[0][1:3] == ["image", "inspect"] for call in run.call_args_list[:2]))

    def test_missing_mysql_aborts_before_any_network_pull(self):
        with patch.object(self.module.subprocess, "run", side_effect=[
            subprocess.CompletedProcess([], 0, "linux/amd64\n", ""),
            subprocess.CompletedProcess([], 1, "", "not found"),
        ]) as run:
            with self.assertRaisesRegex(RuntimeError, "mysql:8.4.8"):
                self.module.prepare_images(self.model)
        self.assertEqual(len(run.call_args_list), 2)

    def test_wrong_architecture_is_rejected_before_download(self):
        with patch.object(self.module.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "linux/arm64\n", "")) as run:
            with self.assertRaisesRegex(RuntimeError, "linux/amd64"):
                self.module.prepare_images(self.model)
        self.assertEqual(run.call_count, 1)


if __name__ == "__main__":
    unittest.main()
