#!/usr/bin/env python3
"""Servidor mínimo de la Sala Online (online.html) para Windows, Render o Docker.

Solo entrega online.html y panas_net.js (y /api/status con el enlace público): la sala
se sincroniza entre los jugadores por MQTT público (panas_net.js), así que no necesita
el server.py completo del Mac. A propósito NO sirve el resto de la carpeta: con el túnel
público cualquiera en internet podría pedir archivos.
"""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "19871"))
TUNNEL_FILE = BASE_DIR / "tunnel_url.txt"
FILES = {
    "/online.html": ("online.html", "text/html; charset=utf-8"),
    "/panas_net.js": ("panas_net.js", "application/javascript; charset=utf-8"),
}


def public_url() -> str:
    url = os.environ.get("PUBLIC_URL", "").strip()
    if not url and TUNNEL_FILE.exists():
        try:
            url = TUNNEL_FILE.read_text(encoding="utf-8").strip()
        except OSError:
            url = ""
    return url.rstrip("/") if url.startswith("http") else ""


class OnlineHandler(BaseHTTPRequestHandler):
    def _send(self, code: int, body: bytes, ctype: str, extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html", "/online", "/online/"):
            query = self.path[len(path):]
            return self._send(302, b"", "text/plain", {"Location": "/online.html" + query})
        if path == "/api/status":
            body = json.dumps({"public_url": public_url()}).encode()
            return self._send(200, body, "application/json")
        if path in FILES:
            name, ctype = FILES[path]
            return self._send(200, (BASE_DIR / name).read_bytes(), ctype)
        return self._send(404, b"No encontrado", "text/plain; charset=utf-8")

    do_HEAD = do_GET

    def log_message(self, fmt, *args):  # silencioso
        pass


def serve(host: str = "0.0.0.0", port: int = PORT):
    httpd = ThreadingHTTPServer((host, port), OnlineHandler)
    httpd.daemon_threads = True
    print(f"[Sala Online] http://127.0.0.1:{port}/online.html")
    httpd.serve_forever()


if __name__ == "__main__":
    serve()
