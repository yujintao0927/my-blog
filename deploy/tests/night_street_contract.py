"""Shared HTTP acceptance for the exact static files carried by the image."""
from html.parser import HTMLParser
from pathlib import Path
import re

UI = Path(__file__).resolve().parents[2] / "ui"


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        path = attributes.get("src") if tag == "script" else attributes.get("href") if tag == "link" else None
        if path:
            self.paths.add(path)


def verify_night_street(request):
    html, _ = request("GET", "/")
    assert html == (UI / "index.html").read_bytes(), "Root must serve the reviewed night street, not a legacy or fallback page"
    references = References()
    references.feed(html.decode("utf-8"))
    references.paths.update(re.findall(r'url\([\"\']?([^\)\"\']+)', (UI / "style.css").read_text(encoding="utf-8")))
    for orientation in ("landscape", "portrait"):
        references.paths.update({"assets/" + orientation + ".mp4", "assets/" + orientation + "-opening.webp",
                                 "assets/" + orientation + "-settled.webp"})
    mime_types = {".js": ("application/javascript", "text/javascript"), ".css": ("text/css",),
                  ".mp4": ("video/mp4",), ".webp": ("image/webp",)}
    for path in sorted(references.paths):
        assert not path.startswith(("/", ".", "http:" , "https:")) and ".." not in path
        expected = (UI / path).read_bytes()
        actual, response = request("GET", "/" + path)
        assert actual == expected, "Static asset bytes differ: " + path
        assert response.getheader("Content-Type", "").split(";")[0] in mime_types[Path(path).suffix], path
        assert response.getheader("X-Content-Type-Options") == "nosniff"
        assert "max-age=0" in response.getheader("Cache-Control", ""), "Stable asset URL must revalidate on rollback"
        if path.endswith(".mp4"):
            fragment, response = request("GET", "/" + path, headers={"Range": "bytes=0-31"}, status=206)
            assert fragment == expected[:32]
            assert response.getheader("Content-Range") == "bytes 0-31/" + str(len(expected))
            body, response = request("HEAD", "/" + path)
            assert not body and int(response.getheader("Content-Length")) == len(expected)
    for path in ("/admin", "/admin/login", "/articles", "/notes", "/projects", "/about", "/contents", "/series",
                 "/blog", "/README.md", "/tests/rooms.test.cjs", "/missing.js", "/.env"):
        request("GET", path, status=404)
    print("PASS root night street, %d byte-exact static assets, video Range/HEAD, retired pages and source-file exclusion" % len(references.paths), flush=True)
