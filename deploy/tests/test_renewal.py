"""Exercise renewal through a release symlink without running Certbot or Nginx."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


@unittest.skipIf(os.name == "nt", "Requires Linux symlink and shell semantics; also run on the target host")
class CertificateRenewal(unittest.TestCase):
    def test_symlinked_release_loads_its_own_env_before_nginx_test_and_reload(self):
        docker = shutil.which("docker")
        self.assertIsNotNone(docker)
        source = Path(__file__).resolve().parents[1] / "scripts/renew-certificate.sh"
        with tempfile.TemporaryDirectory(prefix="blog-renew-regression-") as temporary:
            root = Path(temporary)
            deploy = root / "releases/reviewed/deploy"
            deploy.mkdir(parents=True)
            (root / "shared").mkdir()
            (root / "shared/deploy.env").write_text("SHARED_MARKER=shared\n")
            (deploy.parent / "release.env").write_text("RELEASE_MARKER=reviewed-release\n")
            (root / "deploy").symlink_to(deploy, target_is_directory=True)
            (deploy / "compose.bootstrap.yml").write_text(
                "services:\n  certbot:\n    image: example.invalid/certbot\n"
                "    environment:\n      MARKER: ${SHARED_MARKER:?}\n")
            (deploy / "compose.yml").write_text(
                "services:\n  nginx:\n    image: example.invalid/nginx\n"
                "    environment:\n      MARKER: ${RELEASE_MARKER:?}\n")
            # Redirect only the installation prefix; keep the production shell and path logic.
            script = deploy / "renew-certificate.sh"
            script.write_text(source.read_text().replace("/opt/my-blog", root.as_posix()))
            binary = root / "bin"
            binary.mkdir()
            wrapper = binary / "docker"
            wrapper.write_text(
                "#!/usr/bin/env python3\n"
                "import json,os,subprocess,sys\n"
                "args=sys.argv[1:]\n"
                "action=next(i for i,arg in enumerate(args) if arg in ('run','exec'))\n"
                "# Real Compose parses env paths and interpolation; only side effects are replaced.\n"
                "result=subprocess.call([os.environ['REAL_DOCKER']]+args[:action]+['config','--quiet'])\n"
                "if result: sys.exit(result)\n"
                "with open(os.environ['RENEW_EVENTS'],'a') as stream: stream.write(json.dumps(args[action:])+'\\n')\n")
            wrapper.chmod(0o755)
            events = root / "events.jsonl"
            environment = dict(os.environ, REAL_DOCKER=docker, RENEW_EVENTS=str(events),
                               PATH=str(binary) + os.pathsep + os.environ["PATH"])
            result = subprocess.run(["bash", str(script)], env=environment,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual([json.loads(line) for line in events.read_text().splitlines()], [
                ["run", "--rm", "--no-deps", "certbot", "renew", "--quiet"],
                ["exec", "-T", "nginx", "nginx", "-t"],
                ["exec", "-T", "nginx", "nginx", "-s", "reload"],
            ])


if __name__ == "__main__":
    unittest.main()
