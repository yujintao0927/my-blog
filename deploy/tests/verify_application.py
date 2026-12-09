"""Real Linux amd64 application images + production Compose, entirely disposable.

Run on an isolated Linux runner as root after loading/building the two image tags:
  python3 deploy/tests/verify_application.py FRONTEND_IMAGE BACKEND_IMAGE
No registry login, server connection or ACME request. Never uses a local .env.
"""
import http.client
import argparse
import importlib.util
import json
import os
from pathlib import Path
import secrets
import shutil
import ssl
import subprocess
import sys
import tempfile
import time
import uuid
from night_street_contract import verify_night_street

DEPLOY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEPLOY / "scripts"))
from migrate_secrets import migrate
spec = importlib.util.spec_from_file_location("validation", DEPLOY / "scripts/validate-production.py")
validation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validation)


def run(*command, check=True, env=None):
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, env=env)
    if check and result.returncode:
        # Deliberately omit captured output: application errors may contain request credentials.
        raise AssertionError("Command failed: " + " ".join(command[:3]))
    return result


def verify(frontend, backend, rollback_deploy=None, rollback_frontend=None, rollback_backend=None):
    assert sys.platform == "linux" and os.geteuid() == 0, "Use a disposable Linux runner as root"
    for image in (frontend, backend):
        assert run("docker", "image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", image).stdout.strip() == "linux/amd64"
    assert run("docker", "image", "inspect", "--format", "{{.Config.User}}", backend).stdout.strip() == "10001:10001"
    assert run("docker", "image", "inspect", "--format", "{{.Config.User}}", frontend).stdout.strip() == "nginx"
    run("docker", "run", "--rm", "--network", "none", "--entrypoint", "sh", frontend, "-ec",
        "test ! -e /app && ! command -v node && test ! -e /usr/share/nginx/html/README.md && test ! -e /usr/share/nginx/html/tests")
    with tempfile.TemporaryDirectory(prefix="my-blog-compose-") as temporary:
        root = Path(temporary)
        directory, shared, state = root / "deploy", root / "shared", root / "state"
        shutil.copytree(DEPLOY, directory, ignore=shutil.ignore_patterns("state", "__pycache__"))
        shared.mkdir(mode=0o700)
        state.mkdir()
        for name in ("runtime", "backups"):
            path = state / name
            path.mkdir(mode=0o700)
            os.chown(path, 10001, 10001)
        for name in ("mysql", "acme", "letsencrypt/live/127.0.0.1"):
            (state / name).mkdir(parents=True)
        certificate = state / "letsencrypt/live/127.0.0.1"
        run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1",
            "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", str(certificate / "privkey.pem"), "-out", str(certificate / "fullchain.pem"))
        project = "my-blog-acceptance-" + uuid.uuid4().hex[:10]
        compose_file = directory / "compose.yml"
        compose_file.write_text(compose_file.read_text().replace("name: my-blog", "name: " + project)
                                .replace('"80:80"', '"127.0.0.1::80"').replace('"443:443"', '"127.0.0.1::443"'))
        (directory / "mysql/my.cnf").chmod(0o644)
        settings = {"PUBLIC_IP": "127.0.0.1", "SITE_ORIGIN": "https://127.0.0.1", "BLOG_STATE_DIR": str(state),
                    "BLOG_SECRETS_DIR": str(shared / "secrets"), "DB_NAME": "my_blog", "DB_USER": "blog"}
        envfile = shared / "deploy.env"
        envfile.write_text("".join(f"{key}={value}\n" for key, value in settings.items()))
        migrate(shared, initialize=True)
        release = root / "release.env"
        release.write_text(f"FRONTEND_IMAGE={frontend}\nBACKEND_IMAGE={backend}\n")
        compose = validation.compose_command(directory, envfile, release)
        validation.check_environment(settings, os.environ)
        model = json.loads(run(*compose, "config", "--format", "json").stdout)
        validation.validate_model(model, settings)
        validation.validate_secret_files(settings)
        try:
            access = [*compose, "run", "--rm", "--no-deps", "-T", "--entrypoint", "bash", "backend", "-ec",
                      "test -r /run/secrets/spring.datasource.password && test ! -w /run/secrets/spring.datasource.password && test ! -e /run/secrets/mysql_root_password"]
            run(*access)
            app_secret = shared / "secrets/mysql_app_password"
            app_secret.chmod(0o400)
            assert run(*access, check=False).returncode != 0, "Unreadable source must fail real non-root access"
            app_secret.chmod(0o440)
            print("PASS real UID/GID 10001 read-only application secret; root secret absent; unreadable source rejected", flush=True)
            run(*compose, "up", "-d", "--wait", "--wait-timeout", "180", "mysql")
            administrator_password = secrets.token_hex(24)
            admin_env = dict(os.environ, BLOG_ADMIN_USERNAME="acceptance", BLOG_ADMIN_PASSWORD=administrator_password)
            admin = [*compose, "run", "--rm", "--no-deps", "-T", "-e", "BLOG_ADMIN_USERNAME", "-e", "BLOG_ADMIN_PASSWORD", "backend",
                     "--blog.admin-command=init", "--blog.jobs.enabled=false", "--blog.content.scheduler-enabled=false"]
            run(*admin, env=admin_env)
            assert run(*admin, check=False, env=admin_env).returncode != 0, "Second init must refuse an existing admin"
            print("PASS schema migration and one-shot administrator init exit; repeated init refused", flush=True)
            run(*compose, "up", "-d", "--wait", "--wait-timeout", "240")
            port = int(run(*compose, "port", "nginx", "443").stdout.strip().rsplit(":", 1)[1])
            context = ssl.create_default_context(cafile=str(certificate / "fullchain.pem"))
            cookie, csrf = "", ""

            def request(method, path, body=None, status=200, authenticated=False, headers=None):
                options = {"Origin": settings["SITE_ORIGIN"]}
                if isinstance(body, dict):
                    body = json.dumps(body).encode()
                    options["Content-Type"] = "application/json"
                if authenticated:
                    options.update({"Cookie": cookie, "X-CSRF-Token": csrf})
                options.update(headers or {})
                connection = http.client.HTTPSConnection("127.0.0.1", port, context=context, timeout=30)
                try:
                    connection.request(method, path, body=body, headers=options)
                    response = connection.getresponse()
                    data = response.read()
                    assert response.status == status, f"{method} {path}: expected {status}, got {response.status}"
                    return data, response
                finally:
                    connection.close()

            verify_night_street(request)
            for headers in ({"Origin": "https://evil.test"}, {"Origin": ""}, {"Sec-Fetch-Site": "cross-site"}):
                request("POST", "/api/v1/admin/session", {"username": "acceptance", "password": administrator_password},
                        headers=headers, status=403)
            raw, response = request("POST", "/api/v1/admin/session", {"username": "acceptance", "password": administrator_password})
            set_cookie = response.getheader("Set-Cookie")
            assert all(part in set_cookie for part in ("Secure", "HttpOnly", "SameSite=Strict", "Max-Age=604800"))
            cookie = set_cookie.split(";", 1)[0]
            csrf = json.loads(raw)["data"]["csrfToken"]
            request("GET", "/api/v1/admin/session", status=401)
            request("POST", "/api/v1/admin/contents", {"type": "note"}, status=403, authenticated=True, headers={"X-CSRF-Token": "invalid"})
            request("POST", "/api/v1/admin/contents", {"type": "note"}, status=403, authenticated=True, headers={"Origin": "https://evil.test"})
            boundary = "acceptance-boundary"
            pdf = b"%PDF-1.4\nacceptance persistence\n%%EOF"
            multipart = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="acceptance.pdf"\r\nContent-Type: application/pdf\r\n\r\n'.encode()
                         + pdf + f"\r\n--{boundary}--\r\n".encode())
            raw, _ = request("POST", "/api/v1/admin/media", multipart, status=201, authenticated=True,
                             headers={"Content-Type": "multipart/form-data; boundary=" + boundary})
            media = json.loads(raw)["data"]["id"]
            media_path = f"/api/v1/media/{media}/file"
            request("GET", media_path, status=403)
            assert request("GET", media_path, authenticated=True)[0] == pdf
            raw, _ = request("POST", "/api/v1/admin/contents", {"type": "note", "workingCopy": {"bodyMarkdown": "initial"}}, status=201, authenticated=True)
            content = json.loads(raw)["data"]
            admin_path = "/api/v1/admin/contents/" + content["id"]
            raw, _ = request("PATCH", admin_path, {"workingCopy": {"bodyMarkdown": "edited in real Compose"}}, authenticated=True,
                             headers={"If-Match": '"' + content["revision"] + '"'})
            revision = json.loads(raw)["data"]["revision"]
            request("POST", admin_path + "/publish", {"revision": revision}, authenticated=True,
                    headers={"If-Match": '"' + revision + '"', "Idempotency-Key": uuid.uuid4().hex})
            body_path = "/api/v1/contents/" + content["id"] + "/body"
            assert json.loads(request("GET", body_path)[0])["data"]["bodyMarkdown"] == "edited in real Compose"
            print("PASS HTTPS Nginx → Java → MySQL login, Secure Cookie, Origin/CSRF, edit/publish and private attachment bytes without a Next runtime", flush=True)
            for container in run(*compose, "ps", "-q").stdout.split():
                assert run("docker", "inspect", "--format", "{{.State.OOMKilled}}", container).stdout.strip() == "false"
            run(*compose, "restart", "mysql", "backend", "frontend")
            run(*compose, "up", "-d", "--wait", "--wait-timeout", "240")
            deadline = time.monotonic() + 60
            while True:
                try:
                    assert json.loads(request("GET", body_path)[0])["data"]["bodyMarkdown"] == "edited in real Compose"
                    break
                except (AssertionError, OSError, http.client.HTTPException):
                    if time.monotonic() >= deadline:
                        raise
                    time.sleep(1)
            request("GET", "/api/v1/admin/session", authenticated=True)
            assert request("GET", media_path, authenticated=True)[0] == pdf
            request("GET", media_path, status=403)
            print("PASS restart persistence of published content, administrator session and attachment bytes/authorization", flush=True)
            if rollback_deploy:
                previous = root / "previous/deploy"
                shutil.copytree(rollback_deploy, previous)
                previous_compose = previous / "compose.yml"
                previous_compose.write_text(previous_compose.read_text().replace("name: my-blog", "name: " + project)
                    .replace('"80:80"', '"127.0.0.1::80"').replace('"443:443"', '"127.0.0.1::443"'))
                previous_release = previous.parent / "release.env"
                previous_release.write_text(f"FRONTEND_IMAGE={rollback_frontend}\nBACKEND_IMAGE={rollback_backend}\n")
                rollback = validation.compose_command(previous, envfile, previous_release)
                # Only this disposable project changes; all business data stays in its own temp state.
                run(*compose, "stop", "nginx", "frontend", "backend")
                run(*rollback, "up", "-d", "--wait", "--wait-timeout", "240")
                port = int(run(*rollback, "port", "nginx", "443").stdout.strip().rsplit(":", 1)[1])
                legacy_home, _ = request("GET", "/")
                assert b'id="street"' not in legacy_home
                request("GET", "/admin/login")
                request("GET", "/api/v1/admin/session", authenticated=True)
                assert json.loads(request("GET", body_path)[0])["data"]["bodyMarkdown"] == "edited in real Compose"
                assert request("GET", media_path, authenticated=True)[0] == pdf
                request("GET", media_path, status=403)
                print("PASS previous verified release rollback: legacy page, session, content and private attachment bytes retained", flush=True)
                run(*rollback, "stop", "nginx", "frontend", "backend")
                run(*compose, "up", "-d", "--wait", "--wait-timeout", "240")
                port = int(run(*compose, "port", "nginx", "443").stdout.strip().rsplit(":", 1)[1])
                verify_night_street(request)
                request("GET", "/api/v1/admin/session", authenticated=True)
                assert json.loads(request("GET", body_path)[0])["data"]["bodyMarkdown"] == "edited in real Compose"
                assert request("GET", media_path, authenticated=True)[0] == pdf
                print("PASS candidate re-applied after rollback without deleting database, sessions or files", flush=True)
        finally:
            # Remove only this random Compose project; no external workspace service is touched.
            run(*compose, "down", "--volumes", "--remove-orphans", check=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frontend")
    parser.add_argument("backend")
    parser.add_argument("--rollback-deploy", type=Path)
    parser.add_argument("--rollback-frontend")
    parser.add_argument("--rollback-backend")
    args = parser.parse_args()
    if any((args.rollback_deploy, args.rollback_frontend, args.rollback_backend)) and not all((args.rollback_deploy, args.rollback_frontend, args.rollback_backend)):
        parser.error("All three rollback arguments are required together")
    verify(args.frontend, args.backend, args.rollback_deploy, args.rollback_frontend, args.rollback_backend)
