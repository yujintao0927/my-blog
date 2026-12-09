import copy
import importlib.util
from pathlib import Path
import unittest
from test_compose import render, VALUES
import json
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
SETTINGS = {key: value for key, value in VALUES.items() if key not in {"FRONTEND_IMAGE", "BACKEND_IMAGE"}}

spec = importlib.util.spec_from_file_location("validate_production", Path(__file__).resolve().parents[1] / "scripts/validate-production.py")
validation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validation)


class ProductionValidation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        result = render()
        if result.returncode:
            raise AssertionError(result.stderr)
        cls.model = json.loads(result.stdout)

    def test_final_model_accepts_production_contract(self):
        validation.validate_model(self.model, SETTINGS)

    def test_rejects_unsafe_final_overrides(self):
        for service, key, value in [("backend", "SPRING_PROFILES_ACTIVE", "local"),
                ("backend", "BLOG_DB_URL", "jdbc:mysql://localhost:3306/my_blog_dev"),
                ("backend", "BLOG_COOKIE_SECURE", "false"), ("frontend", "NODE_ENV", "prod"),
                ("frontend", "SITE_ORIGIN", "https://evil.test"), ("backend", "SPRING_DATASOURCE_PASSWORD", "not-a-secret"),
                ("backend", "SPRING_DATASOURCE_URL", "jdbc:mysql://evil/db"), ("backend", "SPRING_CONFIG_IMPORT", "optional:file:/tmp/config")]:
            with self.subTest(service=service, key=key):
                model = copy.deepcopy(self.model)
                model["services"][service].setdefault("environment", {})[key] = value
                with self.assertRaises(ValueError):
                    validation.validate_model(model, SETTINGS)

    def test_refuses_shell_overrides_even_if_value_is_identical(self):
        for key in ["SITE_ORIGIN", "DB_NAME", "FRONTEND_IMAGE", "COMPOSE_FILE", "DB_PASSWORD"]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                validation.check_environment(VALUES, {key: VALUES.get(key, "unexpected")})

    def test_refuses_root_secret_in_backend_and_missing_secret(self):
        for secrets in [[], [{"source": "mysql_root_password", "target": "spring.datasource.password"}]]:
            model = copy.deepcopy(self.model)
            model["services"]["backend"]["secrets"] = secrets
            with self.assertRaises(ValueError):
                validation.validate_model(model, SETTINGS)
