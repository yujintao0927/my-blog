"""Process API compatibility only; this does not replace real Compose acceptance.

Run this file with the target's Python 3.6 as well as the regular unit suite.
External Docker commands are redirected to real Python child processes so the
interpreter itself checks subprocess keyword support, output decoding and exits.
"""
import contextlib
import importlib.util
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / filename)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


class TargetPythonProcessCompatibility(unittest.TestCase):
    def test_foundation_preflight_and_application_pull_use_supported_process_api(self):
        preparation = load("prepare_compat", "prepare_images.py")
        original_run = subprocess.run
        commands = []

        def child(command, **options):
            commands.append(command)
            return original_run([sys.executable, "-c", "print('linux/amd64')"], **options)

        model = {"services": {role: {"image": role + ":fixture"} for role in ("nginx", "mysql", "frontend", "backend")}}
        with patch.object(preparation.subprocess, "run", side_effect=child):
            preparation.prepare_images(model)
        self.assertEqual([command[1] for command in commands], ["image", "image", "pull", "pull"])

    def test_validator_renders_and_checks_secret_container_with_supported_process_api(self):
        validation = load("validation_compat", "validate-production.py")
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            shared, release = root / "shared.env", root / "release.env"
            shared.write_text("PUBLIC_IP=127.0.0.1\n")
            release.write_text("FRONTEND_IMAGE=ghcr.io/yujintao0927/my-blog/frontend@sha256:" + "a" * 64 +
                               "\nBACKEND_IMAGE=ghcr.io/yujintao0927/my-blog/backend@sha256:" + "b" * 64 + "\n")
            # Separate model/security tests and real Compose acceptance retain their full checks.
            # This fixture isolates the two real child-process invocations on the target Python.
            command = [sys.executable, "-c", "print('{}')"]
            with patch.object(sys, "argv", ["validate-production.py", "--shared", str(shared), "--release", str(release), "--check-secret-container"]), \
                    patch.object(validation, "compose_command", return_value=command), \
                    patch.object(validation, "check_environment"), \
                    patch.object(validation, "validate_model") as model_check, \
                    patch.object(validation, "validate_secret_files") as file_check, contextlib.redirect_stdout(io.StringIO()):
                validation.main()
            model_check.assert_called_once_with({}, {"PUBLIC_IP": "127.0.0.1"})
            file_check.assert_called_once_with({"PUBLIC_IP": "127.0.0.1"})


if __name__ == "__main__":
    unittest.main()
