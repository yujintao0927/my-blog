"""Fail closed on the final Compose model. Output contains no configuration values."""
import argparse
import ipaddress
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
from migrate_secrets import read_env


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_environment(settings, environment):
    protected = set(settings) | {"FRONTEND_IMAGE", "BACKEND_IMAGE", "DB_PASSWORD", "DB_ROOT_PASSWORD"}
    require(not any(key in environment for key in protected), "Shell variable conflicts with deployment files")
    require(not any(key.startswith(("COMPOSE_", "SPRING_", "BLOG_DB_")) for key in environment),
            "Shell overrides are forbidden for deployment")


def validate_model(model, settings):
    require(not ({"DB_PASSWORD", "DB_ROOT_PASSWORD", "FRONTEND_IMAGE", "BACKEND_IMAGE"} & settings.keys()),
            "Shared configuration must contain neither passwords nor release images")
    ipaddress.ip_address(settings["PUBLIC_IP"])
    origin = "https://" + settings["PUBLIC_IP"]
    require(settings["SITE_ORIGIN"] == origin, "HTTPS origin must match ingress IP")
    require(re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*", settings["DB_USER"]) and settings["DB_USER"].lower() != "root",
            "Dedicated DB_USER required")
    require(re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*", settings["DB_NAME"]) and
            settings["DB_NAME"] != "my_blog_dev" and not settings["DB_NAME"].startswith("my_blog_test_"), "Invalid production DB_NAME")
    state, secret_dir = PurePosixPath(settings["BLOG_STATE_DIR"]), PurePosixPath(settings["BLOG_SECRETS_DIR"])
    require(state.is_absolute() and secret_dir.is_absolute(), "Absolute state and secret paths required")
    require(state != PurePosixPath("/") and secret_dir != PurePosixPath("/") and state not in secret_dir.parents and secret_dir not in state.parents,
            "Separate state and secrets directories required")
    services = model["services"]
    require(set(services) == {"nginx", "frontend", "backend", "mysql"}, "Four production services required")
    backend, frontend, mysql = (services[name].get("environment", {}) for name in ("backend", "frontend", "mysql"))
    expected = {"SPRING_PROFILES_ACTIVE": "prod", "SERVER_ADDRESS": "0.0.0.0", "SERVER_PORT": "8080",
                "SERVER_FORWARD_HEADERS_STRATEGY": "native", "BLOG_PUBLIC_ORIGIN": origin,
                "BLOG_COOKIE_SECURE": "true", "BLOG_DATA_DIR": "/var/lib/my-blog/runtime",
                "BLOG_BACKUP_DIR": "/var/lib/my-blog/backups", "BLOG_DB_USERNAME": settings["DB_USER"],
                "BLOG_DB_URL": f"jdbc:mysql://mysql:3306/{settings['DB_NAME']}?useSSL=false&allowPublicKeyRetrieval=true&characterEncoding=UTF-8&connectionTimeZone=UTC"}
    require(all(backend.get(key) == value for key, value in expected.items()), "Backend production settings differ")
    require(not any(key.startswith(("SPRING_DATASOURCE_", "SPRING_CONFIG_", "SPRING_PROFILES_"))
                    and key not in {"SPRING_PROFILES_ACTIVE", "SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE", "SPRING_DATASOURCE_HIKARI_MINIMUM_IDLE"}
                    for key in backend), "Backend native configuration override is forbidden")
    require(not frontend and set(services["frontend"]["networks"]) == {"edge"},
            "Static frontend must have neither runtime configuration nor database access")
    require(set(services["nginx"]["networks"]) == {"edge", "application"},
            "Ingress must reach the API through the internal application network")
    require(mysql.get("MYSQL_DATABASE") == settings["DB_NAME"] and mysql.get("MYSQL_USER") == settings["DB_USER"]
            and mysql.get("MYSQL_PASSWORD_FILE") == "/run/secrets/mysql_app_password"
            and mysql.get("MYSQL_ROOT_PASSWORD_FILE") == "/run/secrets/mysql_root_password", "MySQL settings differ")
    for service in services.values():
        require(not any("PASSWORD" in key or key.startswith("NEXT_PUBLIC_API") for key in service.get("environment", {})
                        if not key.endswith("_FILE")), "Plaintext password or client API environment is forbidden")
        require(int(service.get("mem_limit", 0)) > 0, "Container memory limit required")
    require(services["backend"].get("secrets") == [{"source": "mysql_app_password", "target": "spring.datasource.password"}],
            "Backend must mount only its application password")
    require({entry["source"] for entry in services["mysql"].get("secrets", [])} == {"mysql_app_password", "mysql_root_password"},
            "MySQL secrets missing")
    for role in ("frontend", "nginx"):
        require(not services[role].get("secrets"), "Only database consumers may mount secrets")
    for name in ("mysql_app_password", "mysql_root_password"):
        require(model["secrets"][name].get("file") == str(secret_dir / name), "Secret source path differs")
    for target in ("runtime", "backups"):
        require(any(volume.get("source") == str(state / target) and volume.get("target") == "/var/lib/my-blog/" + target
                    for volume in services["backend"]["volumes"]), "Backend storage mount differs")
    require(services["nginx"]["environment"]["PUBLIC_IP"] == settings["PUBLIC_IP"], "Ingress identity differs")
    for role in ("frontend", "backend", "mysql"):
        require(not services[role].get("ports"), "Only ingress may expose ports")
    for network in ("application", "database"):
        require(model["networks"][network].get("internal") is True, "Internal networks required")


def validate_secret_files(settings):
    directory = Path(settings["BLOG_SECRETS_DIR"])
    require(not directory.is_symlink() and directory.is_dir(), "Secret directory missing or symlinked")
    for name, group, mode in [("mysql_app_password", 10001, 0o440), ("mysql_root_password", 0, 0o400)]:
        path = directory / name
        require(not path.is_symlink() and path.is_file() and path.stat().st_size > 0, "Secret file missing or unsafe")
        stat = path.stat()
        require(stat.st_uid == 0 and stat.st_gid == group and stat.st_mode & 0o777 == mode, "Secret ownership or permissions differ")
    stat = directory.stat()
    require(stat.st_uid == 0 and stat.st_mode & 0o777 == 0o700, "Secret directory must be root-only")


def compose_command(directory, shared, release):
    return ["docker", "compose", "--project-directory", str(directory), "--env-file", str(shared),
            "--env-file", str(release), "-f", str(directory / "compose.yml")]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shared", default="/opt/my-blog/shared/deploy.env", type=Path)
    parser.add_argument("--release", required=True, type=Path)
    parser.add_argument("--directory", default=Path(__file__).resolve().parents[1], type=Path)
    parser.add_argument("--check-secret-container", action="store_true")
    args = parser.parse_args()
    try:
        settings, images = read_env(args.shared), read_env(args.release)
        check_environment(settings, os.environ)
        require(set(images) == {"FRONTEND_IMAGE", "BACKEND_IMAGE"}, "Release must contain only image digests")
        for role in ("frontend", "backend"):
            require(re.fullmatch(r"ghcr\.io/yujintao0927/my-blog/" + role + r"@sha256:[a-f0-9]{64}", images[role.upper() + "_IMAGE"]),
                    "Release images must be digest-pinned")
        command = compose_command(args.directory, args.shared, args.release)
        rendered = subprocess.run([*command, "config", "--format", "json"],
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
        require(rendered.returncode == 0, "Compose rendering failed")
        validate_model(json.loads(rendered.stdout), settings)
        validate_secret_files(settings)
        if args.check_secret_container:
            # Real Linux bind-mount access, using the runtime image's UID/GID. No secret bytes leave the container.
            result = subprocess.run([*command, "run", "--rm", "--no-deps", "-T", "--user", "10001:10001", "--entrypoint", "bash", "backend", "-ec",
                "test -r /run/secrets/spring.datasource.password && test ! -w /run/secrets/spring.datasource.password && test ! -e /run/secrets/mysql_root_password"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
            require(result.returncode == 0, "Non-root secret access check failed")
    except (ValueError, KeyError, OSError, TypeError):
        raise SystemExit("Production validation failed; inspect configuration keys, shell overrides, mounts and secret permissions locally. Values redacted.")
    print("Production configuration verified (values redacted).")


if __name__ == "__main__":
    main()
