"""¡Esquiva! en el Mac: 2 celulares eligen modo, se preparan, vuelan inclinando (stick) y se mide el uso de CPU."""
import json
import math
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
fails = 0


def check(name, ok, extra=""):
    global fails
    print(("OK   " if ok else "FAIL ") + name + (f"  [{extra}]" if extra and not ok else ""))
    fails += 0 if ok else 1


def post(path, body):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=20))


def mac(cmd, timeout=40):
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=timeout).stdout.strip()


def shot(name):
    mac("xfce4-screenshooter -f -s /tmp/cm_e.png")
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_e.png", os.path.join(os.environ.get("CAPTURAS", os.path.dirname(__file__)), name)])


def game_msg(pad, pred, timeout=8):
    return pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_esq{s}&slot={s}&pin={PIN}") for s in (1, 3)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")
print("abrir:", post("/api/launch", {"id": "esquiva"}))
menu = game_msg(pads[0], lambda d: d.get("ui") == "buttons", timeout=15)
check("el celular recibe los modos", bool(menu), menu)
time.sleep(1.5)  # el juego ignora toques en los primeros 0,7 s de cada pantalla (evita dobles toques)
pads[1].send({"t": "custom", "data": {"kind": "button", "id": "aventura"}})
prep = game_msg(pads[0], lambda d: d.get("ui") == "tilt", timeout=10)
check("pasa a prepararse (tilt con botón)", bool(prep) and bool(prep["data"].get("button")), prep)
for p in pads:
    p.send({"t": "act", "act": "fire", "down": True})
    p.send({"t": "act", "act": "fire", "down": False})
time.sleep(4.5)  # cuenta 3-2-1
t0 = time.time()
cpu_samples = []
while time.time() - t0 < 14:
    k = time.time() - t0
    for i, p in enumerate(pads):
        lx = round(math.sin(k * 1.3 + i * 2), 2)
        p.send({"t": "stick", "lx": lx, "ly": round(0.4 * math.cos(k + i), 2), "rx": 0, "ry": 0})
    time.sleep(0.05)
    if abs(k - 7) < 0.06:
        shot("mac_esquiva.png")
cpu = mac("top -b -n 2 -d 2 | awk '/^top -/{n++} n==2 && /brave|Xorg/ {s[$12]+=$9} END {for (k in s) printf \"%s=%.0f%% \", k, s[k]}'")
print("CPU (2 s, % de un núcleo):", cpu)
pads[0].send({"t": "home"})
h = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", timeout=10)
check("🏠 vuelve al menú", bool(h))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
