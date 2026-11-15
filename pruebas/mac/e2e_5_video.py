"""Prueba H2 en el Mac: reproducir un video descargado en mpv, ver el perfil del celular y cerrarlo con ATRÁS."""
import json
import os
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

PIN = os.environ["HUB_PIN"]

KEY = r"C:\Users\USER\.ssh\macbook_zorin_ed25519"
API = "http://127.0.0.1:19871"


def post(path, body):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=15))


def mac(cmd):
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=60).stdout.strip()


vids = json.load(urllib.request.urlopen(API + "/api/videos", timeout=10))["videos"]
print("videos:", [v["title"] for v in vids])
pad = WS(MAC_IP, 19870, f"role=pad&cid=pad_video1&slot=4&pin={PIN}")
pad.recv_until(lambda m: m.get("t") == "welcome")
print("play:", post("/api/play_video", {"id": vids[0]["id"]}))
app = pad.recv_until(lambda m: m.get("t") == "app" and m.get("app") not in ("hub", None), timeout=12)
print("celular ve:", app and (app.get("app"), app.get("profile")))
time.sleep(3)
print("ventanas:", mac("wmctrl -lx | awk '{print $3}' | tr '\\n' ' '"))
mac("xfce4-screenshooter -f -s /tmp/cm_video.png")
subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_video.png",
                os.path.join(os.environ.get("CAPTURAS", os.path.dirname(__file__)), "mac_video.png")])
pad.send({"t": "act", "act": "select", "down": True})
time.sleep(0.15)
pad.send({"t": "act", "act": "select", "down": False})
back = pad.recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", timeout=8)
print("ATRÁS cierra el video y vuelve al hub:", bool(back))
left = mac("pgrep -x mpv || echo no")
print("¿queda mpv?:", left)
pad.s.close()
ok = bool(app) and app.get("profile") == "media" and bool(back) and left == "no"
print("\nTODO OK" if ok else "\nFALLÓ")
sys.exit(0 if ok else 1)
