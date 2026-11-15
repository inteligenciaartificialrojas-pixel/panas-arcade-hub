"""Carreras 4J en el Mac: 2 celulares arrancan desde el menú, corren con la cruceta y el turbo, se mide CPU y 🏠 cierra."""
import json
import math
import os
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

PIN = os.environ["HUB_PIN"]
KEY = os.path.join(os.path.expanduser("~"), ".ssh", "macbook_zorin_ed25519")
API = "http://127.0.0.1:19871"
fails = 0


def check(name, ok, extra=""):
    global fails
    print(("OK   " if ok else "FAIL ") + name + (f"  [{extra}]" if extra and not ok else ""))
    fails += 0 if ok else 1


def post(path, body):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=20))


def mac(cmd):
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL).stdout.strip()


def shot(name):
    mac("xfce4-screenshooter -f -s /tmp/cm_c.png")
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_c.png",
                    os.path.join(os.environ.get("CAPTURAS", os.path.dirname(os.path.abspath(__file__))), name)])


def ui(pad, pred, timeout=10):
    m = pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)
    return (m or {}).get("data")


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_car{s}&slot={s}&pin={PIN}") for s in (1, 2)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")
print("abrir:", post("/api/launch", {"id": "carreras"}))
menu = ui(pads[0], lambda d: d.get("ui") == "pad" and any(b.get("act") == "fire" for b in d.get("buttons", [])), 15)
check("menú: mando con «¡A correr!»", bool(menu), menu)
time.sleep(1.5)
pads[0].send({"t": "act", "act": "fire", "down": True})
time.sleep(0.15)
pads[0].send({"t": "act", "act": "fire", "down": False})  # 🏁 empieza al soltar
race = ui(pads[1], lambda d: d.get("ui") == "pad" and any("TURBO" in (b.get("label") or "").upper() for b in d.get("buttons", [])), 12)
check("semáforo/carrera: el celular muestra el TURBO", bool(race), race)
time.sleep(4)  # semáforo
t0 = time.time()
while time.time() - t0 < 12:
    k = time.time() - t0
    for i, p in enumerate(pads):
        a = k * 0.6 + i
        p.send({"t": "stick", "lx": round(math.cos(a), 2), "ly": round(math.sin(a), 2), "rx": 0, "ry": 0})
    if abs(k - 5) < 0.06:
        pads[0].send({"t": "act", "act": "fire", "down": True})
        pads[0].send({"t": "act", "act": "fire", "down": False})
    if abs(k - 7) < 0.06:
        shot("mac_carreras.png")
    time.sleep(0.05)
cpu = mac("top -b -n 2 -d 2 | awk '/^top -/{n++} n==2 && /brave|Xorg/ {s[$12]+=$9} END {for (k in s) printf \"%s=%.0f%% \", k, s[k]}'")
print("CPU (2 s, % de un núcleo):", cpu)
for p in pads:
    p.send({"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0})
pads[0].send({"t": "home"})
check("🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
