"""Local server operation, explicitly run by its owner. Never changes MySQL accounts.

Supports the old initializer's unquoted random hex passwords only. Unusual values
require deliberate manual migration; do not guess dotenv interpolation semantics.
"""
import argparse
import os
from pathlib import Path
import re
import secrets
import tempfile


def read_env(path):
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, separator, value = line.partition("=")
        if not separator or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key) or key in values:
            raise ValueError("Invalid or duplicate configuration key")
        values[key] = value
    return values


def regular(path):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError("Refusing non-regular configuration files")


def migrate(shared, set_owner=True, initialize=False):
    shared = Path(shared)
    if shared.is_symlink() or not shared.is_dir():
        raise ValueError("Shared directory must be a real directory")
    source = shared / "deploy.env"
    backup = shared / "deploy.env.before-secrets"
    directory = shared / "secrets"
    if directory.is_symlink():
        raise ValueError("Refusing a symlink secrets directory")
    files = [directory / "mysql_app_password", directory / "mysql_root_password"]
    for path in [source, backup, *files]:
        regular(path)
    values = read_env(source)
    old = [values.get("DB_PASSWORD"), values.get("DB_ROOT_PASSWORD")]
    if any(old) and not all(old):
        raise ValueError("Both original passwords are required")
    if not any(old):
        if all(path.is_file() for path in files):
            passwords = [path.read_text() for path in files]
        elif initialize and not any(path.exists() for path in files) and not backup.exists():
            state = Path(values.get("BLOG_STATE_DIR", ""))
            database = state / "mysql"
            if (shared / "server-ready").exists() or not state.is_absolute() or database.is_symlink() or (
                    database.exists() and (not database.is_dir() or any(database.iterdir()))):
                raise ValueError("Server or database already initialized; refusing replacement passwords")
            passwords = [secrets.token_hex(32), secrets.token_hex(32)]
        else:
            raise ValueError("Existing secrets missing; refusing to generate replacement passwords")
    else:
        passwords = old
    if passwords[0] == passwords[1] or any(not re.fullmatch(r"[a-fA-F0-9]{32,128}", password) for password in passwords):
        raise ValueError("Expected two different original hex passwords; manual migration required")
    for path, password in zip(files, passwords):
        if path.exists() and path.read_text() != password:
            raise ValueError("Secret conflict; configuration was not changed")
    # Validate all conflicts before creating anything. Backup contains secrets and stays root-only.
    if any(old):
        if backup.exists() and backup.read_bytes() != source.read_bytes():
            raise ValueError("Existing backup differs; reconcile before migration")
        if not backup.exists():
            descriptor = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "wb") as stream:
                stream.write(source.read_bytes())
                stream.flush()
                os.fsync(stream.fileno())
    directory.mkdir(mode=0o700, exist_ok=True)
    if set_owner:
        os.chown(shared, 0, 0)
        os.chown(directory, 0, 0)
    os.chmod(shared, 0o700)
    os.chmod(directory, 0o700)
    if backup.exists():
        if set_owner:
            os.chown(backup, 0, 0)
        os.chmod(backup, 0o600)
    for index, (path, password) in enumerate(zip(files, passwords)):
        if not path.exists():
            descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o400)
            with os.fdopen(descriptor, "w") as stream:
                stream.write(password)
                stream.flush()
                os.fsync(stream.fileno())
        if set_owner:
            os.chown(path, 0, 10001 if index == 0 else 0)
        os.chmod(path, 0o440 if index == 0 else 0o400)
    additions = {"DB_NAME": "my_blog", "DB_USER": "blog", "BLOG_SECRETS_DIR": str(directory)}
    lines = [line for line in source.read_text().splitlines()
             if not line.startswith(("DB_PASSWORD=", "DB_ROOT_PASSWORD=", "FRONTEND_IMAGE=", "BACKEND_IMAGE="))]
    lines += [f"{key}={value}" for key, value in additions.items() if key not in values]
    descriptor, name = tempfile.mkstemp(prefix=".deploy-", dir=shared)
    try:
        with os.fdopen(descriptor, "w", newline="\n") as stream:
            stream.write("\n".join(lines) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(name, 0o600)
        os.replace(name, source)
    finally:
        if os.path.exists(name):
            os.unlink(name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shared", default="/opt/my-blog/shared")
    parser.add_argument("--initialize", action="store_true", help="Only for a new server, never to replace missing secrets")
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("Run as root on the server")
    try:
        migrate(args.shared, initialize=args.initialize)
    except (ValueError, OSError):
        raise SystemExit("Secret migration refused; inspect paths, conflicts and original format locally. No secrets printed.")
    print("Secret files ready; credentials preserved. MySQL accounts and data were not changed.")
