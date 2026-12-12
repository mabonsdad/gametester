#!/usr/bin/env python3
"""Card Game Test Bench - local / self-hosted web server.

Serves the front end from ./static and the JSON API (backend/app.py).
Standard library only; the optional `anthropic` package enables Claude API seats.

    python3 server.py                 # http://localhost:8000
    python3 server.py --port 8080 --host 0.0.0.0

Online rooms (/api/rooms/*) are served by a small Node.js service
(backend/rooms/dev.mjs); when `node` is installed this server starts it on
port+1 and passes those requests through. Without Node, rooms are off.

For AWS (S3 + Lambda) see deploy/aws/SETUP.md. The front end also works from
any plain static host without this server (browser storage, offline AI only).
"""
import argparse
import atexit
import mimetypes
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlparse

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from backend import app, storage  # noqa: E402

STATIC = ROOT / "static"
ROOMS_URL = None  # the local Node rooms service, when running


class Handler(SimpleHTTPRequestHandler):
    server_version = "CardGameTestBench/" + app.VERSION

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def log_message(self, fmt, *args):
        if "/api/ai/jobs/" in (self.path or "") and " 200 " in (fmt % args):
            return  # polling noise
        super().log_message(fmt, *args)

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")  # avoid stale JS in development
        super().end_headers()

    def rooms_proxy(self, method):
        """Pass /api/rooms/* to the Node rooms service."""
        if not ROOMS_URL:
            body = b'{"error": "Online rooms need Node.js installed on this server"}'
            self.send_response(503)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        length = int(self.headers.get("Content-Length") or 0)
        data = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() in ("content-type", "x-seat-secret")}
        req = urllib.request.Request(ROOMS_URL + self.path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                status, body, ctype = r.status, r.read(), r.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as e:
            status, body, ctype = e.code, e.read(), e.headers.get("Content-Type", "application/json")
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def dispatch(self, method):
        url = urlparse(self.path)
        if url.path.startswith("/api/rooms"):
            return self.rooms_proxy(method)
        if not (url.path.startswith("/api/") or url.path.startswith("/media/")):
            if method == "GET":
                return super().do_GET()
            if method == "HEAD":
                return super().do_HEAD()
            return self.send_error(405)
        length = int(self.headers.get("Content-Length") or 0)
        if length > app.MAX_BODY:
            return self.send_error(413)
        jar = SimpleCookie(self.headers.get("Cookie") or "")
        req = app.Request(
            method=method,
            path=url.path,
            query=dict(parse_qsl(url.query)),
            headers={k.lower(): v for k, v in self.headers.items()},
            cookies={k: m.value for k, m in jar.items()},
            body=self.rfile.read(length) if length else b"",
        )
        res = app.handle(req)
        self.send_response(res.status)
        for k, v in res.headers.items():
            self.send_header(k, v)
        for c in res.cookies:
            self.send_header("Set-Cookie", c)
        self.send_header("Content-Length", str(len(res.body)))
        self.end_headers()
        if method != "HEAD":
            self.wfile.write(res.body)

    def do_GET(self):
        self.dispatch("GET")

    def do_HEAD(self):
        self.dispatch("HEAD")

    def do_POST(self):
        self.dispatch("POST")

    def do_PUT(self):
        self.dispatch("PUT")

    def do_DELETE(self):
        self.dispatch("DELETE")


def start_rooms(port):
    """Start the Node rooms service (backend/rooms/dev.mjs) if Node is installed."""
    global ROOMS_URL
    node = shutil.which("node")
    if not node:
        print("Online rooms are off (Node.js is not installed).")
        return
    proc = subprocess.Popen([node, str(ROOT / "backend" / "rooms" / "dev.mjs"), str(port)], env=os.environ.copy())
    atexit.register(proc.terminate)
    ROOMS_URL = f"http://127.0.0.1:{port}"


def main():
    ap = argparse.ArgumentParser(description="Card Game Test Bench server")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    start_rooms(args.port + 1)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Card Game Test Bench on http://{args.host}:{args.port}  (data: {storage.store.describe()})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
