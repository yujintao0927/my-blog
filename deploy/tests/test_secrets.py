import importlib.util
from pathlib import Path
import os
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
spec = importlib.util.spec_from_file_location("migrate", SCRIPTS / "migrate_secrets.py")
migrate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migrate)


class SecretMigration(unittest.TestCase):
    def test_preserves_passwords_creates_backup_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as temporary:
            shared = Path(temporary)
            old = "PUBLIC_IP=139.224.75.93\nDB_PASSWORD=" + "a" * 64 + "\nDB_ROOT_PASSWORD=" + "b" * 64 + "\n"
            (shared / "deploy.env").write_text(old)
            migrate.migrate(shared, set_owner=False)
            self.assertEqual((shared / "deploy.env.before-secrets").read_text(), old)
            self.assertEqual((shared / "secrets/mysql_app_password").read_text(), "a" * 64)
            self.assertEqual((shared / "secrets/mysql_root_password").read_text(), "b" * 64)
            self.assertNotIn("DB_PASSWORD", (shared / "deploy.env").read_text())
            first = (shared / "deploy.env").read_bytes()
            migrate.migrate(shared, set_owner=False)
            self.assertEqual((shared / "deploy.env").read_bytes(), first)
            if os.name != "nt":
                self.assertEqual((shared / "secrets/mysql_app_password").stat().st_mode & 0o777, 0o440)
                self.assertEqual((shared / "secrets/mysql_root_password").stat().st_mode & 0o777, 0o400)
                backup = shared / "deploy.env.before-secrets"
                backup.chmod(0o644)
                migrate.migrate(shared, set_owner=False)
                self.assertEqual(backup.stat().st_mode & 0o777, 0o600)

    def test_conflict_or_unsupported_value_never_rewrites_configuration(self):
        for value in ["'quoted-value'", "same", "a" * 64]:
            with self.subTest(value=value), tempfile.TemporaryDirectory() as temporary:
                shared = Path(temporary)
                text = f"DB_PASSWORD={value}\nDB_ROOT_PASSWORD=same\n"
                (shared / "deploy.env").write_text(text)
                (shared / "secrets").mkdir()
                (shared / "secrets/mysql_app_password").write_text("different")
                with self.assertRaises(ValueError):
                    migrate.migrate(shared, set_owner=False)
                self.assertEqual((shared / "deploy.env").read_text(), text)

    def test_missing_source_never_generates_replacement_passwords(self):
        with tempfile.TemporaryDirectory() as temporary:
            shared = Path(temporary)
            (shared / "deploy.env").write_text("PUBLIC_IP=139.224.75.93\n")
            with self.assertRaises(ValueError):
                migrate.migrate(shared, set_owner=False)
            self.assertFalse((shared / "secrets/mysql_app_password").exists())

    def test_initialize_never_replaces_missing_passwords_after_server_or_database_initialization(self):
        for marker in ("server-ready", "mysql-data"):
            with self.subTest(marker=marker), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                shared, state = root / "shared", root / "state"
                shared.mkdir()
                (state / "mysql").mkdir(parents=True)
                (shared / "deploy.env").write_text("BLOG_STATE_DIR=" + state.as_posix() + "\n")
                if marker == "server-ready":
                    (shared / marker).touch()
                else:
                    (state / "mysql/ibdata1").touch()
                with self.assertRaises(ValueError):
                    migrate.migrate(shared, set_owner=False, initialize=True)
                self.assertFalse((shared / "secrets/mysql_app_password").exists())
