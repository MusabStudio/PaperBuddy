#!/usr/bin/env python3
"""PaperBuddy media service — stores chat images, zero dependencies."""
import os, json, uuid, hmac, base64, mimetypes, pathlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(os.environ.get("PB_MEDIA_ROOT", "/srv/paperbuddy"))
TOKEN = os.environ.get("PB_MEDIA_TOKEN", "")
PORT = int(os.environ.get("PB_MEDIA_PORT", "8790"))
MAX = 12 * 1024 * 1024
ALLOWED = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
           "webp": "image/webp", "pdf": "application/pdf",
           "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
           "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
           "xls": "application/vnd.ms-excel",
           "csv": "text/csv",
           "txt": "text/plain",
           "md": "text/markdown",
           "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
           "ppt": "application/vnd.ms-powerpoint"}
DIRS = {"jpg": "images", "jpeg": "images", "png": "images", "webp": "images",
        "pdf": "pdf", "docx": "docs", "xlsx": "docs", "xls": "docs",
        "csv": "docs", "txt": "docs", "md": "docs", "pptx": "docs", "ppt": "docs"}

ROOT.mkdir(parents=True, exist_ok=True)
for sub in set(DIRS.values()):
    (ROOT / sub).mkdir(parents=True, exist_ok=True)


class H(BaseHTTPRequestHandler):
    server_version = "PaperBuddyMedia/1.0"

    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self._json(200, {"ok": True})
        if self.path.startswith("/i/"):
            name = self.path[3:].split("?")[0]
            if not name or "/" in name or ".." in name:
                return self._json(400, {"error": "bad id"})
            ext = name.rsplit(".", 1)[-1].lower()
            sub = DIRS.get(ext)
            candidates = []
            if sub:
                candidates.append(ROOT / sub / name)
            candidates.append(ROOT / name)
            f = next((p for p in candidates if p.exists()), None)
            if not f:
                return self._json(404, {"error": "not found"})
            ctype = ALLOWED.get(ext, "application/octet-stream")
            data = f.read_bytes()
            self.send_response(200)
            self.send_header("content-type", ctype)
            self.send_header("cache-control", "public, max-age=31536000, immutable")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        return self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/upload":
            return self._json(404, {"error": "not found"})
        if not TOKEN or not hmac.compare_digest(self.headers.get("x-token", ""), TOKEN):
            return self._json(401, {"error": "unauthorized"})
        try:
            n = int(self.headers.get("content-length", "0"))
        except ValueError:
            return self._json(400, {"error": "bad length"})
        if n <= 0 or n > MAX:
            return self._json(413, {"error": "file too large"})
        ext = (self.headers.get("x-ext", "") or "").lower().lstrip(".")
        if ext not in ALLOWED:
            return self._json(415, {"error": "unsupported type"})
        raw = self.rfile.read(n)
        if len(raw) != n:
            return self._json(400, {"error": "incomplete"})
        name = f"{uuid.uuid4().hex}.{ext}"
        target = ROOT / DIRS[ext]
        target.mkdir(parents=True, exist_ok=True)
        (target / name).write_bytes(raw)
        return self._json(200, {"id": name, "url": "/i/" + name, "bytes": n,
                                "type": ALLOWED[ext]})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
