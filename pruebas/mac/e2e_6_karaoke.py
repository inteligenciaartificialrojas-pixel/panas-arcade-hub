"""Prueba: Karaoke -> canción en YouTube -> 🏠 vuelve al Karaoke -> 🏠 vuelve al hub."""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

PIN = os.environ["HUB_PIN"]

KEY = r"C:\Users\USER\.ssh\macbook_zorin_ed25519"
API = "http://127.0.0.1:19871"


def post(path, body):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=20))
    except urllib.error.HTTPError as e:
        return {"http": e.code}


def shot(name):
    subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                    "DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xfce4-screenshooter -f -s /tmp/cm_k.png"], timeout=30)
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_k.png", os.path.join(os.environ.get("CAPTURAS", os.path.dirname(__file__)), name)])


def wait_app(pad, want, timeout=15):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        pad.send({"t": "ping", "ts": 1})
        m = pad.recv_until(lambda m: m.get("t") in ("app", "pong"), timeout=2)
        if m:
            last = (m.get("app"), m.get("home_to"))
            if m.get("app") == want:
                return last
    return last


pad = WS(MAC_IP, 19870, f"role=pad&cid=pad_karaoke1&slot=4&pin={PIN}")
pad.recv_until(lambda m: m.get("t") == "welcome")
print("abrir karaoke:", post("/api/launch", {"id": "karaoke"}))
r1 = wait_app(pad, "karaoke")
print("celular:", r1)
# Esperar la ventana del Karaoke (con el Mac ocupado Brave puede tardar): en la vida real la canción
# se pide desde esa ventana ya abierta
for _ in range(30):
    if subprocess.run(["ssh", "-i", os.path.join(os.path.expanduser("~"), ".ssh", "macbook_zorin_ed25519"), "-o", "BatchMode=yes",
                       f"a3n@{MAC_IP}", "DISPLAY=:0 wmctrl -lx | grep -c karaoke.html"],
                      capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout.strip() not in ("", "0"):
        break
    time.sleep(0.5)
time.sleep(2)
shot("mac_karaoke.png")
url = "https://www.youtube.com/results?search_query=" + urllib.parse.quote("karaoke Sabor a mí Eydie Gormé")
print("abrir canción:", post("/api/open_url", {"url": url}))
r2 = wait_app(pad, "media", 20)
print("celular durante la canción:", r2)
time.sleep(4)
shot("mac_youtube.png")
pad.send({"t": "home"})
r3 = wait_app(pad, "karaoke", 10)
print("tras 🏠:", r3)
time.sleep(2.5)
pad.send({"t": "home"})
r4 = wait_app(pad, "hub", 10)
print("tras otro 🏠:", r4)
pad.s.close()
ok = r1 and r1[0] == "karaoke" and r2 == ("media", "karaoke") and r3 and r3[0] == "karaoke" and r4 and r4[0] == "hub"
print("\nTODO OK" if ok else "\nFALLÓ")
sys.exit(0 if ok else 1)
