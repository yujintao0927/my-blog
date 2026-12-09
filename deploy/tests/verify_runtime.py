"""Explicit local-container checks. Never connects to the deployment IP.

Run: python deploy/tests/verify_runtime.py
Uses temporary directories, a unique Docker network/volume and self-signed test TLS.
Requires the three versioned images referenced below; no application sources needed.
"""
import http.client
import gzip
import json
from pathlib import Path
import ssl
import subprocess
import tempfile
import time
import unittest
import uuid

DEPLOY = Path(__file__).resolve().parents[1]
NGINX = "nginx:1.28.0-alpine"
CERTBOT = "certbot/certbot:v5.4.0"
MYSQL = "mysql:8.4.8"


def docker(*args, check=True):
    result = subprocess.run(["docker", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    if check and result.returncode:
        raise AssertionError(result.stderr or result.stdout)
    return result


def bind(path, target, readonly=False):
    return f"type=bind,source={Path(path).resolve().as_posix()},target={target}" + (",readonly" if readonly else "")


def wait_for(check, seconds=90):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            if check():
                return
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(1)
    raise AssertionError("Readiness timed out")


class RuntimeChecks(unittest.TestCase):
    def setUp(self):
        self.prefix = "my-blog-deploy-check-" + uuid.uuid4().hex[:10]
        self.containers = []
        self.volumes = []
        self.networks = []
        self.temp = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp.name)
        self.addCleanup(self.cleanup)

    def cleanup(self):
        for name in reversed(self.containers):
            docker("rm", "-f", name, check=False)
        for name in self.volumes:
            docker("volume", "rm", name, check=False)
        for name in self.networks:
            docker("network", "rm", name, check=False)
        self.temp.cleanup()

    def start(self, suffix, *args):
        name = self.prefix + suffix
        self.containers.append(name)
        docker("run", "-d", "--name", name, *args)
        return name

    def port(self, name, port):
        value = docker("port", name, str(port)).stdout.strip().splitlines()[0]
        return int(value.rsplit(":", 1)[1])

    def test_bootstrap_and_tls_proxy(self):
        network = self.prefix + "-network"
        docker("network", "create", network)
        self.networks.append(network)
        # Older Engines allow --ip only with an explicitly configured subnet.
        # Reuse Docker's allocated pool, rather than hardcoding a host-wide subnet.
        allocated = json.loads(docker("network", "inspect", network).stdout)[0]["IPAM"]["Config"][0]["Subnet"]
        docker("network", "rm", network)
        docker("network", "create", "--subnet", allocated, network)
        acme = self.directory / "acme" / ".well-known" / "acme-challenge"
        acme.mkdir(parents=True)
        (acme / "probe").write_text("local-acme-probe", encoding="utf-8")
        bootstrap = self.start("-bootstrap", "-p", "127.0.0.1::80", "--mount",
                               bind(DEPLOY / "nginx/bootstrap.conf", "/etc/nginx/conf.d/default.conf", True),
                               "--mount", bind(self.directory / "acme", "/var/www/acme", True), NGINX)
        port = self.port(bootstrap, 80)

        def request(port, path, secure=False, headers=None):
            if secure:
                context = ssl.create_default_context(cafile=str(self.directory / "fullchain.pem"))
                connection = http.client.HTTPSConnection("127.0.0.1", port, context=context, timeout=5)
            else:
                connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            try:
                connection.request("GET", path, headers=headers or {})
                response = connection.getresponse()
                return response.status, dict(response.getheaders()), response.read().decode()
            finally:
                connection.close()

        wait_for(lambda: request(port, "/")[0] == 503)
        self.assertEqual(request(port, "/.well-known/acme-challenge/probe")[2], "local-acme-probe")
        self.assertEqual(request(port, "/admin/login")[0], 503)

        # Generate LOCAL test material, no ACME request and no public IP connection.
        certificate_code = """
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
import datetime, ipaddress
from pathlib import Path
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'local deployment test')])
now = datetime.datetime.now(datetime.timezone.utc)
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
 .public_key(key.public_key()).serial_number(x509.random_serial_number())
 .not_valid_before(now - datetime.timedelta(minutes=1))
 .not_valid_after(now + datetime.timedelta(hours=1))
 .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]), critical=False)
 .sign(key, hashes.SHA256()))
Path('/test/fullchain.pem').write_bytes(cert.public_bytes(serialization.Encoding.PEM))
Path('/test/privkey.pem').write_bytes(key.private_bytes(serialization.Encoding.PEM,
 serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
"""
        docker("run", "--rm", "--network", "none", "--mount", bind(self.directory, "/test"),
               "--entrypoint", "python", CERTBOT, "-c", certificate_code)
        fixture = self.directory / "upstream.conf"
        payload = b'{"data":{"message":"compressed API acceptance"}}'
        compressed = gzip.compress(payload)
        # The parent contains TLS material and stays private. Bind only public fake response data.
        compressed_directory = self.directory / "compressed"
        compressed_directory.mkdir(mode=0o755)
        compressed_directory.chmod(0o755)
        compressed_file = compressed_directory / "api.json.gz"
        compressed_file.write_bytes(compressed)
        compressed_file.chmod(0o644)
        fixture.write_text('server { listen 3000; listen 8080; '
                           'location = /api/v1/compressed { alias /fixtures/api.json.gz; '
                           'default_type application/json; add_header Content-Encoding gzip; } '
                           'location / { return 200 '
                           '\"$http_x_real_ip|$http_x_forwarded_for|$http_host|'
                           '$http_x_forwarded_proto|$request_uri\"; } }', encoding="utf-8")
        upstream = self.start("-upstream", "--network", network, "--network-alias", "frontend", "--network-alias", "backend",
                             "--mount", bind(fixture, "/etc/nginx/conf.d/default.conf", True),
                             "--mount", bind(compressed_directory, "/fixtures", True), NGINX)
        nginx = self.start("-tls", "--network", network, "-p", "127.0.0.1::80", "-p", "127.0.0.1::443",
                           "-e", "PUBLIC_IP=139.224.75.93", "-e", "NGINX_ENVSUBST_FILTER=^PUBLIC_IP$",
                           "--mount", bind(DEPLOY / "nginx/site.conf.template", "/etc/nginx/templates/default.conf.template", True),
                           "--mount", bind(self.directory / "fullchain.pem", "/etc/letsencrypt/live/139.224.75.93/fullchain.pem", True),
                           "--mount", bind(self.directory / "privkey.pem", "/etc/letsencrypt/live/139.224.75.93/privkey.pem", True),
                           "--mount", bind(self.directory / "acme", "/var/www/acme", True), NGINX)
        http_port, https_port = self.port(nginx, 80), self.port(nginx, 443)
        wait_for(lambda: request(https_port, "/healthz", True)[0] == 200)
        docker("exec", nginx, "nginx", "-t")
        status, headers, _ = request(http_port, "/articles?q=test")
        self.assertEqual(status, 308)
        self.assertEqual(headers["Location"], "https://139.224.75.93/articles?q=test")
        self.assertEqual(request(http_port, "/.well-known/acme-challenge/probe")[2], "local-acme-probe")
        status, _, body = request(https_port, "/api/v1/test?q=ok", True,
                                  {"X-Real-IP": "203.0.113.99", "X-Forwarded-For": "203.0.113.99", "Host": "evil.invalid"})
        self.assertEqual(status, 200)
        self.assertNotIn("203.0.113.99", body)
        self.assertTrue(body.endswith("|139.224.75.93|https|/api/v1/test?q=ok"), body)
        for method, headers, status, expected in (("GET", {"Accept-Encoding": "gzip"}, 200, compressed),
                ("HEAD", {"Accept-Encoding": "gzip"}, 200, b""),
                ("GET", {"Range": "bytes=0-15"}, 206, compressed[:16])):
            connection = http.client.HTTPSConnection("127.0.0.1", https_port,
                context=ssl.create_default_context(cafile=str(self.directory / "fullchain.pem")), timeout=5)
            try:
                connection.request(method, "/api/v1/compressed", headers=headers)
                response = connection.getresponse()
                self.assertEqual(response.status, status)
                body = response.read()
                self.assertEqual(body, expected)
                self.assertEqual(response.getheader("Content-Encoding"), "gzip")
                self.assertIn("no-store", response.getheader("Cache-Control"))
                if method == "GET" and status == 200:
                    self.assertEqual(gzip.decompress(body), payload)
                if method == "HEAD":
                    self.assertEqual(int(response.getheader("Content-Length")), len(compressed))
            finally:
                connection.close()
        for origin, fetch_site in ((None, None), ("https://evil.test", None), ("https://139.224.75.93", "cross-site")):
            connection = http.client.HTTPSConnection("127.0.0.1", https_port,
                context=ssl.create_default_context(cafile=str(self.directory / "fullchain.pem")), timeout=5)
            try:
                headers = {}
                if origin:
                    headers["Origin"] = origin
                if fetch_site:
                    headers["Sec-Fetch-Site"] = fetch_site
                connection.request("POST", "/api/v1/admin/session", b"{}", headers)
                response = connection.getresponse()
                self.assertEqual(response.status, 403)
                self.assertEqual(json.loads(response.read())["error"]["code"], "CSRF_FAILED")
            finally:
                connection.close()
        # Replacement container must remain reachable after DNS cache expiry.
        old_ip = json.loads(docker("inspect", upstream).stdout)[0]["NetworkSettings"]["Networks"][network]["IPAddress"]
        docker("rm", "-f", upstream)
        # Occupy the old address so the replacement MUST get a different address.
        self.start("-address-holder", "--network", network, "--ip", old_ip, NGINX)
        replacement = self.start("-upstream-new", "--network", network, "--network-alias", "frontend", "--network-alias", "backend",
                                 "--mount", bind(fixture, "/etc/nginx/conf.d/default.conf", True), NGINX)
        new_ip = json.loads(docker("inspect", replacement).stdout)[0]["NetworkSettings"]["Networks"][network]["IPAddress"]
        self.assertNotEqual(old_ip, new_ip)
        time.sleep(11)
        wait_for(lambda: request(https_port, "/after-replacement", True)[0] == 200, seconds=30)

    def test_mysql_initializes_with_448_mib(self):
        volume = self.prefix + "-mysql-data"
        docker("volume", "create", volume)
        self.volumes.append(volume)
        name = self.start("-mysql", "--memory", "448m", "--memory-swap", "448m",
                          "-e", "MYSQL_DATABASE=my_blog", "-e", "MYSQL_USER=blog",
                          "-e", "MYSQL_PASSWORD=local-check-only", "-e", "MYSQL_ROOT_PASSWORD=local-root-check-only",
                          "--mount", f"type=volume,source={volume},target=/var/lib/mysql",
                          "--mount", bind(DEPLOY / "mysql/my.cnf", "/checks/my.cnf", True),
                          # Windows bind mounts can appear world-writable; MySQL ignores them.
                          # Copy the same config into the container with Linux mode 0644.
                          "--entrypoint", "/bin/bash", MYSQL, "-ec",
                          "cp /checks/my.cnf /etc/mysql/conf.d/my-blog.cnf; "
                          "chmod 644 /etc/mysql/conf.d/my-blog.cnf; "
                          "exec /usr/local/bin/docker-entrypoint.sh mysqld")

        def ready():
            state = json.loads(docker("inspect", name).stdout)[0]["State"]
            if not state["Running"]:
                raise AssertionError("MySQL exited: " + json.dumps(state) + "\n" + docker("logs", name).stderr)
            return docker("exec", "-e", "MYSQL_PWD=local-check-only", name,
                          "mysql", "--protocol=TCP", "-h", "127.0.0.1", "-u", "blog", "my_blog", "-Nse", "SELECT 1", check=False).returncode == 0

        wait_for(ready, seconds=120)
        value = docker("exec", "-e", "MYSQL_PWD=local-check-only", name, "mysql", "-u", "blog", "my_blog", "-Nse",
                       "SELECT @@innodb_buffer_pool_size, @@max_connections, @@log_bin").stdout.strip()
        self.assertEqual(value, "134217728\t20\t0")
        state = json.loads(docker("inspect", name).stdout)[0]["State"]
        self.assertFalse(state["OOMKilled"])
        self.assertTrue(state["Running"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
