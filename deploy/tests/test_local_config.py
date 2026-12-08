"""Exercise the PowerShell preparer against synthetic credentials in a temporary project."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SHELL = shutil.which("pwsh") or shutil.which("powershell")


@unittest.skipUnless(SHELL, "PowerShell is required for the local preparer contract")
class LocalConfiguration(unittest.TestCase):
    def test_malformed_password_is_refused_without_echoing_it_or_creating_private_config(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "backend/scripts").mkdir(parents=True)
            (root / "backend/server").mkdir()
            script = root / "backend/scripts/init-local-config.ps1"
            shutil.copyfile(ROOT / "backend/scripts/init-local-config.ps1", script)
            shutil.copyfile(ROOT / "backend/server/local.properties.example", root / "backend/server/local.properties.example")
            source = root / "services.toml"
            sensitive = "malformed-synthetic-sensitive-value"
            source.write_text('host="localhost"\nport=3306\nusername="test_user"\npassword="' + sensitive + '\\q"\n')
            result = subprocess.run([SHELL, "-NoProfile", "-File", str(script), "-ImportPersonalMySql", "-ServicesFile", str(source)],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn(sensitive, result.stdout + result.stderr)
            self.assertFalse((root / "backend/.local/development/backend.properties").exists())

    def test_import_is_once_only_and_escapes_properties_without_echoing_secret(self):
        for prefix in ("", "[mysql]\n"):
            with self.subTest(prefix=prefix), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                (root / "backend/scripts").mkdir(parents=True)
                (root / "backend/server").mkdir()
                script = root / "backend/scripts/init-local-config.ps1"
                shutil.copyfile(ROOT / "backend/scripts/init-local-config.ps1", script)
                shutil.copyfile(ROOT / "backend/server/local.properties.example", root / "backend/server/local.properties.example")
                source = root / "services.toml"
                original = prefix + 'host="localhost"\nport=3306\nusername="test_user"\npassword=\' x\\y:=!secret\'\n'
                source.write_text(original)
                command = [SHELL, "-NoProfile", "-File", str(script), "-ImportPersonalMySql", "-ServicesFile", str(source)]
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertNotIn("secret", result.stdout + result.stderr)
                config = root / "backend/.local/development/backend.properties"
                content = config.read_text()
                self.assertIn(r"spring.datasource.password=\u0020x\u005cy\u003a\u003d\u0021secret", content)
                self.assertEqual(source.read_text(), original)
                source.write_text('password="changed"')
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(config.read_text(), content)
