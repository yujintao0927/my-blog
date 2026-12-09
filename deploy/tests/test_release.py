import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
import io
import json

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


def module(name):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / (name + ".py"))
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


release_env = module("release_env")
smoke_module = module("smoke")
FRONTEND = "ghcr.io/yujintao0927/my-blog/frontend@sha256:" + "a" * 64
BACKEND = "ghcr.io/yujintao0927/my-blog/backend@sha256:" + "b" * 64


class ReleaseEnvironment(unittest.TestCase):
    def test_keeps_only_image_digests_without_modifying_shared_file(self):
        with tempfile.TemporaryDirectory() as directory:
            source, destination = Path(directory) / "shared.env", Path(directory) / "release.env"
            text = "DB_PASSWORD=test-only\nFRONTEND_IMAGE=old\nBACKEND_IMAGE=old\nSITE_ORIGIN=https://139.224.75.93\n"
            source.write_text(text)
            release_env.write_release_env(source, destination, FRONTEND, BACKEND)
            self.assertEqual(source.read_text(), text)
            output = destination.read_text()
            self.assertNotIn("DB_PASSWORD", output)
            self.assertNotIn("SITE_ORIGIN", output)
            self.assertEqual(output.count("FRONTEND_IMAGE="), 1)
            self.assertIn("FRONTEND_IMAGE=" + FRONTEND, output)
            self.assertIn("BACKEND_IMAGE=" + BACKEND, output)

    def test_rejects_tags_wrong_repositories_and_swapped_roles_before_writing(self):
        for frontend, backend in ((FRONTEND.replace("@sha256:" + "a" * 64, ":latest"), BACKEND),
                                  (FRONTEND.replace("my-blog", "other"), BACKEND), (BACKEND, FRONTEND)):
            with self.subTest(frontend=frontend), tempfile.TemporaryDirectory() as directory:
                destination = Path(directory) / "release.env"
                with self.assertRaises(ValueError):
                    release_env.write_release_env("missing.env", destination, frontend, backend)
                self.assertFalse(destination.exists())


class Response(io.BytesIO):
    status = 200


class SmokeChecks(unittest.TestCase):
    def test_checks_real_api_envelopes_and_unauthenticated_admin(self):
        paths = []

        def response(url, **kwargs):
            paths.append(url)
            if url.endswith(("/admin/login", "/blog", "/articles")):
                raise urllib.error.HTTPError(url, 404, "retired", {}, None)
            if url.endswith("/admin/session"):
                raise urllib.error.HTTPError(url, 401, "unauthenticated", {}, None)
            if url == "https://139.224.75.93/":
                return Response(b'<canvas id="street"></canvas>')
            return Response(json.dumps({"data": {}}).encode())

        with patch.object(smoke_module.urllib.request, "urlopen", side_effect=response):
            smoke_module.smoke("https://139.224.75.93")
        self.assertEqual(len(paths), 9)

    def test_rejects_missing_api_data(self):
        def response(url, **kwargs):
            return Response(b'<canvas id="street"></canvas>' if url.endswith("/") else b"{}")
        with patch.object(smoke_module.urllib.request, "urlopen", side_effect=response):
            with self.assertRaisesRegex(RuntimeError, "Missing API envelope"):
                smoke_module.smoke("https://139.224.75.93")

    def test_rejects_anonymous_admin_success(self):
        def response(url, **kwargs):
            if url.endswith(("/admin/login", "/blog", "/articles")):
                raise urllib.error.HTTPError(url, 404, "retired", {}, None)
            return Response(b'<canvas id="street"></canvas>' if url.endswith("/") else b'{"data":{}}')
        with patch.object(smoke_module.urllib.request, "urlopen", side_effect=response):
            with self.assertRaisesRegex(RuntimeError, "unexpectedly accepted"):
                smoke_module.smoke("https://139.224.75.93")


if __name__ == "__main__":
    unittest.main()
