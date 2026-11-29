#!/usr/bin/env python3
"""
Inicia la Sala Online (online_server.py) en este PC y levanta un túnel público HTTPS
gratis con Cloudflare (cloudflared.exe) para jugar con panas desde cualquier lugar.
"""
import re
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

import online_server

BASE_DIR = Path(__file__).resolve().parent
TUNNEL_FILE = BASE_DIR / "tunnel_url.txt"
CLOUDFLARED = BASE_DIR / "cloudflared.exe"
PORT = online_server.PORT


def run_tunnel():
    if not CLOUDFLARED.exists():
        print("[!] No se encontró cloudflared.exe; corriendo solo en red local.")
        return
    cmd = [str(CLOUDFLARED), "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PORT}"]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    url_re = re.compile(r"(https://[a-zA-Z0-9\-]+\.trycloudflare\.com)")
    for line in proc.stdout:
        m = url_re.search(line)
        if m:
            pub_url = m.group(1)
            TUNNEL_FILE.write_text(pub_url, encoding="utf-8")
            print("\n" + "=" * 66)
            print("  LINK PÚBLICO PARA TUS PANAS (DESDE CUALQUIER LUGAR):")
            print(f"  >>>  {pub_url}/online.html  <<<")
            print("=" * 66 + "\n")
            try:
                subprocess.run(["clip"], input=pub_url + "/online.html", text=True, check=False)
                print("  [i] ¡Link copiado al portapapeles (Ctrl+V)!")
            except Exception:
                pass


if __name__ == "__main__":
    try:
        TUNNEL_FILE.unlink()
    except OSError:
        pass

    threading.Thread(target=run_tunnel, daemon=True).start()

    def open_browser():
        time.sleep(1.5)
        webbrowser.open(f"http://127.0.0.1:{PORT}/online.html")

    if "--no-browser" not in sys.argv:
        threading.Thread(target=open_browser, daemon=True).start()

    online_server.serve("0.0.0.0", PORT)
