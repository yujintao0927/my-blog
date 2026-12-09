"""Non-destructive HTTPS checks for the static night street and direct API proxy."""
import json
import sys
import urllib.error
import urllib.request


def smoke(origin):
    if origin != "https://139.224.75.93":
        raise ValueError("Unexpected production origin")
    for path in ("/", "/style.css", "/shot.js", "/api/v1/site", "/api/v1/contents"):
        with urllib.request.urlopen(origin + path, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError("Unexpected response for " + path)
            if path.startswith("/api/") and "data" not in json.load(response):
                raise RuntimeError("Missing API envelope for " + path)
            if path == "/" and b'id="street"' not in response.read():
                raise RuntimeError("Root is not the reviewed night street")
    for path in ("/admin/login", "/blog", "/articles"):
        try:
            urllib.request.urlopen(origin + path, timeout=30)
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
        else:
            raise RuntimeError("Retired page unexpectedly available: " + path)
    try:
        urllib.request.urlopen(origin + "/api/v1/admin/session", timeout=30)
    except urllib.error.HTTPError as error:
        if error.code != 401:
            raise
    else:
        raise RuntimeError("Anonymous admin session unexpectedly accepted")
    print("HTTPS night street, retired pages, direct API chain and anonymous admin rejection verified")


if __name__ == "__main__":
    smoke(sys.argv[1])
