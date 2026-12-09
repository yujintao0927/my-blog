"""Render real Compose models using disposable, non-secret environment values."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

DEPLOY = Path(__file__).resolve().parents[1]
VALUES = {
    "PUBLIC_IP": "139.224.75.93",
    "SITE_ORIGIN": "https://139.224.75.93",
    "BLOG_STATE_DIR": "/opt/my-blog/state",
    "FRONTEND_IMAGE": "example.invalid/blog/frontend:verification",
    "BACKEND_IMAGE": "example.invalid/blog/backend:verification",
    "DB_NAME": "my_blog",
    "DB_USER": "blog",
    "BLOG_SECRETS_DIR": "/opt/my-blog/shared/secrets",
}


def render(filename="compose.yml", missing=None):
    env = os.environ.copy()
    # Do not inherit real deployment values or read a local .env file.
    for key in (*VALUES, "NGINX_IMAGE", "MYSQL_IMAGE", "CERTBOT_IMAGE"):
        env.pop(key, None)
    env.update(VALUES)
    if missing:
        env.pop(missing)
    with tempfile.TemporaryDirectory() as directory:
        envfile = Path(directory) / "empty.env"
        envfile.write_text("", encoding="utf-8")
        return subprocess.run(
            ["docker", "compose", "--profile", "tools", "--env-file", str(envfile), "-f",
             str(DEPLOY / filename), "config", "--format", "json"],
            cwd=DEPLOY, env=env, capture_output=True, text=True,
        )


class ComposeContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        result = render()
        if result.returncode:
            raise AssertionError("Compose model failed to render: " + result.stderr)
        cls.model = json.loads(result.stdout)

    def test_only_ingress_publishes_ports(self):
        services = self.model["services"]
        self.assertEqual({p["target"] for p in services["nginx"]["ports"]}, {80, 443})
        for name in ("frontend", "backend", "mysql"):
            self.assertFalse(services[name].get("ports"), name)

    def test_bounded_memory_and_logs(self):
        services = self.model["services"]
        self.assertEqual(sum(int(s["mem_limit"]) for s in services.values()), 1216 * 1024**2)
        for service in services.values():
            self.assertEqual(service["restart"], "unless-stopped")
            self.assertEqual(service["logging"]["options"]["max-file"], "3")

    def test_https_identity_and_proxy_chain(self):
        services = self.model["services"]
        frontend = services["frontend"].get("environment", {})
        backend = services["backend"]["environment"]
        self.assertEqual(backend["BLOG_PUBLIC_ORIGIN"], "https://139.224.75.93")
        self.assertFalse(frontend)
        self.assertEqual(backend["BLOG_COOKIE_SECURE"], "true")
        self.assertEqual(backend["SERVER_ADDRESS"], "0.0.0.0")
        self.assertEqual(set(services["frontend"]["networks"]), {"edge"})
        self.assertEqual(set(services["nginx"]["networks"]), {"edge", "application"})
        self.assertEqual(backend["SPRING_PROFILES_ACTIVE"], "prod")
        self.assertNotIn("BLOG_DB_PASSWORD", backend)
        self.assertEqual(services["mysql"]["environment"]["MYSQL_PASSWORD_FILE"], "/run/secrets/mysql_app_password")
        self.assertEqual(len(services["backend"]["secrets"]), 1)
        self.assertEqual(services["backend"]["secrets"][0]["target"], "spring.datasource.password")
        # Compose config re-escapes dollars for round-trip serialization.
        filter_value = services["nginx"]["environment"]["NGINX_ENVSUBST_FILTER"]
        self.assertEqual(filter_value.replace("$$", "$"), "^PUBLIC_IP$")

    def test_database_and_application_networks_are_internal(self):
        for network in ("application", "database"):
            self.assertTrue(self.model["networks"][network]["internal"])
        self.assertNotIn("edge", self.model["services"]["mysql"]["networks"])
        self.assertNotIn("edge", self.model["services"]["backend"]["networks"])

    def test_missing_credentials_or_images_fail_closed(self):
        for missing in ("DB_NAME", "DB_USER", "BLOG_SECRETS_DIR", "FRONTEND_IMAGE", "BACKEND_IMAGE"):
            with self.subTest(missing=missing):
                self.assertNotEqual(render(missing=missing).returncode, 0)

    def test_bootstrap_needs_no_application_images_or_database(self):
        result = render("compose.bootstrap.yml", missing="BACKEND_IMAGE")
        self.assertEqual(result.returncode, 0, result.stderr)
        services = json.loads(result.stdout)["services"]
        self.assertEqual(set(services), {"nginx", "certbot"})
        self.assertEqual({p["target"] for p in services["nginx"]["ports"]}, {80})
        self.assertFalse(services["nginx"].get("depends_on"))
        self.assertEqual(services["certbot"]["profiles"], ["tools"])


if __name__ == "__main__":
    unittest.main()
