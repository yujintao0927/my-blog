"""Preflight offline foundation images, then pull only the GHCR applications.

Read Compose JSON from stdin; never print the model, which contains credentials.
"""
import json
import subprocess
import sys


def prepare_images(model):
    services = model["services"]
    for role in ("nginx", "mysql"):
        image = services[role]["image"]
        result = subprocess.run(
            ["docker", "image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", image],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True,
        )
        if result.returncode:
            raise RuntimeError("Load the required offline image before deployment: " + image)
        if result.stdout.strip() != "linux/amd64":
            raise RuntimeError("Expected a linux/amd64 foundation image: " + image)
    for role in ("frontend", "backend"):
        subprocess.run(["docker", "pull", services[role]["image"]], check=True)


if __name__ == "__main__":
    try:
        prepare_images(json.load(sys.stdin))
    except (KeyError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
