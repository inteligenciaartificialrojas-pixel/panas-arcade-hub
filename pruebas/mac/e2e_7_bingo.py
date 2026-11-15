"""Bingo en el Mac: sala -> juego, 2 celulares reciben botones y cartón, marcan, START/PAUSA llegan y 🏠 cierra."""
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
                    "DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xfce4-screenshooter -f -s /tmp/cm_b.png"], timeout=30)
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_b.png", os.path.join(os.environ.get("CAPTURAS", os.path.dirname(__file__)), name)])


def game_msg(pad, pred, timeout=8):
    return pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_bingo{s}&slot={s}&pin={PIN}") for s in (1, 2)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")

# Sala de jugadores del hub (como al elegir Bingo en el menú) y luego el juego
post("/api/lobby", {"action": "open", "app": "bingo"})
lob = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "lobby", timeout=5)
check("la sala de jugadores llega al celular", bool(lob))
post("/api/lobby", {"action": "close"})
print("abrir:", post("/api/launch", {"id": "bingo"}))
a = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "bingo", timeout=15)
check("el celular pasa al diseño del bingo", bool(a) and a.get("profile") == "custom", a)
menu = game_msg(pads[0], lambda d: d.get("ui") == "buttons", timeout=12)
check("el celular recibe las opciones (botones)", bool(menu), menu)
time.sleep(1.5)
shot("mac_bingo_menu.png")
pads[1].send({"t": "custom", "data": {"kind": "button", "id": "vel_normal"}})
pads[0].send({"t": "custom", "data": {"kind": "button", "id": "empezar"}})
card = game_msg(pads[0], lambda d: d.get("ui") == "bingo" and len(d.get("card") or []) == 25, timeout=10)
check("Oso recibe su cartón de 25", bool(card), card)
card2 = game_msg(pads[1], lambda d: d.get("ui") == "bingo", timeout=10)
check("Ardilla recibe su cartón", bool(card2))
ball = game_msg(pads[0], lambda d: (d.get("ui") == "bingo" and d.get("last")) or (d.get("patch") or {}).get("last"), timeout=25)
check("sale la primera balota", bool(ball), ball)
time.sleep(1)
shot("mac_bingo_juego.png")
pads[0].send({"t": "act", "act": "select", "down": True})
pads[0].send({"t": "act", "act": "select", "down": False})
pause = game_msg(pads[1], lambda d: "ausa" in json.dumps(d, ensure_ascii=False), timeout=6)
check("PAUSA del celular pausa el juego", bool(pause), pause)
pads[0].send({"t": "act", "act": "select", "down": True})
pads[0].send({"t": "act", "act": "select", "down": False})
pads[1].send({"t": "custom", "data": {"kind": "bingo"}})
fake = game_msg(pads[1], lambda d: "odav" in json.dumps(d, ensure_ascii=False), timeout=6)
check("un ¡BINGO! falso se avisa con cariño", bool(fake), fake)
pads[0].send({"t": "home"})
h = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", timeout=10)
check("🏠 cierra el bingo y vuelve al menú", bool(h))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
