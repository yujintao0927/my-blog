"""Write only immutable image references; shared config and secrets stay shared."""
import os
from pathlib import Path
import re
import sys


def write_release_env(source, destination, frontend, backend):
    for role, image in (("frontend", frontend), ("backend", backend)):
        if not re.fullmatch(r"ghcr\.io/yujintao0927/my-blog/" + role + r"@sha256:[a-f0-9]{64}", image):
            raise ValueError("Expected a digest-pinned " + role + " image")
    # Retain the source argument for compatibility with the deployment entrypoint.
    if not Path(source).is_file():
        raise ValueError("Shared deployment configuration is missing")
    output = Path(destination)
    if output.is_symlink():
        raise ValueError("Refusing to overwrite a symlink")
    descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
        os.chmod(output, 0o600)
        stream.write(f"FRONTEND_IMAGE={frontend}\nBACKEND_IMAGE={backend}\n")


if __name__ == "__main__":
    write_release_env(*sys.argv[1:])
