#!/usr/bin/env python3
"""
Inicia server.py localmente en el puerto 19870 y levanta automáticamente un túnel
público HTTPS gratis con Cloudflare (cloudflared.exe) para jugar con panas desde cualquier lugar.
"""
import os
import re
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
TUNNEL_FILE = BASE_DIR / "tunnel_url.txt"
CLOUDFLARED = BASE_DIR / "cloudflared.exe"


def run_tunnel():
    if not CLOUDFLARED.exists():
        print("[!] No se encontro cloudflared.exe; corriendo solo en red local.")
        return
    cmd = [str(CLOUDFLARED), "tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:19870"]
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
            print("  LINK PUBLICO PARA TUS PANAS (DESDE CUALQUIER LUGAR):")
            print(f"  >>>  {pub_url}  <<<")
            print("=" * 66 + "\n")
            try:
                subprocess.run(["clip"], input=pub_url, text=True, check=False)
                print("  [i] ¡Link copiado automaticamente a tu portapapeles (Ctrl+V)!")
            except Exception:
                pass


if __name__ == "__main__":
    if TUNNEL_FILE.exists():
        try:
            TUNNEL_FILE.unlink()
        except Exception:
            pass

    t = threading.Thread(target=run_tunnel, daemon=True)
    t.start()

    def open_browser():
        time.sleep(1.5)
        webbrowser.open("http://127.0.0.1:19870")

    if "--no-browser" not in sys.argv:
        threading.Thread(target=open_browser, daemon=True).start()

    import server
    server.init_x11()
    print(f"[Panas Arcade Hub] Servidor local activo en: http://127.0.0.1:{server.PORT}")
    httpd = server.DaemonHTTPServer(("0.0.0.0", server.PORT), server.HubHandler)
    httpd.serve_forever()
