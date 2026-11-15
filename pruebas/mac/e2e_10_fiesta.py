"""Fiesta 4J en el Mac: 2 celulares empiezan, confirman la instrucción, juegan el primer minijuego y 🏠 cierra."""
import json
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


def shot(name):
    subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                    "DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xfce4-screenshooter -f -s /tmp/cm_f.png"],
                   timeout=30, stdin=subprocess.DEVNULL)
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_f.png",
                    os.path.join(os.environ.get("CAPTURAS", os.path.dirname(os.path.abspath(__file__))), name)])


def ui(pad, pred, timeout=10):
    m = pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)
    return (m or {}).get("data")


def has_button(d, bid):
    return any(b.get("id") == bid for b in d.get("buttons", []))


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_fi{s}&slot={s}&pin={PIN}") for s in (1, 4)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")
print("abrir:", post("/api/launch", {"id": "fiesta"}))
title = ui(pads[0], lambda d: d.get("ui") == "buttons" and has_button(d, "empezar"), 15)
check("título: «¡A jugar!» en el celular", bool(title), title)
time.sleep(1.2)
pads[1].send({"t": "custom", "data": {"kind": "button", "id": "empezar"}})
inst = ui(pads[0], lambda d: (d.get("ui") == "buttons" and has_button(d, "listo")) or (d.get("ui") == "tilt"), 12)
check("instrucción del primer minijuego (botón ¡Entendí! o práctica de inclinar)", bool(inst), inst)
time.sleep(1.2)
for p in pads:
    p.send({"t": "custom", "data": {"kind": "button", "id": "listo"}})
    p.send({"t": "act", "act": "fire", "down": True})
    p.send({"t": "act", "act": "fire", "down": False})
game_ui = None
end = time.time() + 15
while time.time() < end and not game_ui:
    d = ui(pads[0], lambda d: d.get("ui") in ("buttons", "pad", "tilt", "swipe", "quiz")
           and not has_button(d, "listo") and not has_button(d, "empezar"), 2)
    if d:
        game_ui = d
check("el celular cambia a la interfaz del minijuego", bool(game_ui), game_ui)
if game_ui:
    print("   minijuego en el celular:", game_ui.get("ui"), game_ui.get("title"))
    # Jugar un poco con lo que pida
    t0 = time.time()
    while time.time() - t0 < 6:
        for i, p in enumerate(pads):
            if game_ui["ui"] == "buttons" and game_ui.get("buttons"):
                p.send({"t": "custom", "data": {"kind": "button", "id": game_ui["buttons"][int(time.time() * 2) % len(game_ui["buttons"])]["id"]}})
            elif game_ui["ui"] == "swipe":
                p.send({"t": "custom", "data": {"kind": "throw", "dx": 0.05 * (i - 0.5), "dy": -0.8, "speed": 1.5}})
            elif game_ui["ui"] == "quiz":
                p.send({"t": "custom", "data": {"kind": "answer", "choice": i}})
            else:
                p.send({"t": "stick", "lx": 0.8 if int(time.time()) % 2 else -0.8, "ly": 0, "rx": 0, "ry": 0})
                p.send({"t": "act", "act": "fire", "down": True})
        time.sleep(0.4)
        if time.time() - t0 > 3 and time.time() - t0 < 3.5:
            shot("mac_fiesta.png")
    for p in pads:
        p.send({"t": "act", "act": "fire", "down": False})
pads[0].send({"t": "home"})
check("🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
