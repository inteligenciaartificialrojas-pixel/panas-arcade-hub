"""Preguntas y Lanza en el Mac: 2 celulares simulados juegan una pregunta y un turno de bolos; 🏠 cierra cada juego."""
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
                    "DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xfce4-screenshooter -f -s /tmp/cm_p.png"],
                   timeout=30, stdin=subprocess.DEVNULL)
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_p.png",
                    os.path.join(os.environ.get("CAPTURAS", os.path.dirname(os.path.abspath(__file__))), name)])


def ui(pad, pred, timeout=10):
    m = pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)
    return (m or {}).get("data")


def tap_button(pad, bid):
    time.sleep(1.2)  # los juegos ignoran toques en el primer instante de cada pantalla (evita dobles toques)
    pad.send({"t": "custom", "data": {"kind": "button", "id": bid}})


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_pl{s}&slot={s}&pin={PIN}") for s in (1, 2)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")

# ---------------- Concurso de preguntas ----------------
print("abrir preguntas:", post("/api/launch", {"id": "preguntas"}))
menu = ui(pads[0], lambda d: d.get("ui") == "buttons", 15)
check("Preguntas: el celular recibe el menú", bool(menu) and any(b.get("id") == "empezar" for b in menu.get("buttons", [])), menu)
tap_button(pads[0], "empezar")
q = ui(pads[1], lambda d: d.get("ui") == "quiz" and d.get("options"), 15)
check("Preguntas: llega la pregunta con 4 opciones al celular", bool(q) and len(q["options"]) == 4, q)
time.sleep(1)
shot("mac_preguntas.png")
for p in pads:
    p.send({"t": "custom", "data": {"kind": "answer", "choice": 0}})
res = ui(pads[0], lambda d: d.get("result") in ("correct", "wrong") or (d.get("patch") or {}).get("result"), 20)
check("Preguntas: el celular recibe si acertó", bool(res), res)
pads[0].send({"t": "home"})
check("Preguntas: 🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
time.sleep(2.5)

# ---------------- Lanza y gana (bolos) ----------------
print("abrir lanza:", post("/api/launch", {"id": "lanza"}))
menu = ui(pads[0], lambda d: d.get("ui") == "buttons", 15)
check("Lanza: el celular recibe el menú de juegos", bool(menu) and any(b.get("id") == "g:bolos" for b in menu.get("buttons", [])), menu)
tap_button(pads[1], "g:bolos")
inst = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "start" for b in d.get("buttons", [])), 10)
check("Lanza: instrucciones con «¡Empezar!»", bool(inst), inst)
tap_button(pads[0], "start")
# Se guarda la última pantalla de lanzar de cada celular: el que espera recibe «Turno de …» (turn:false)
# una sola vez (en bolos el mismo jugador lanza dos veces seguidas y su pantalla no cambia)
last_swipe = {}


def swipe_seen(i):
    def pred(d):
        if d.get("ui") == "swipe":
            last_swipe[i] = d
            return d.get("turn") is True
        return False
    return pred


turn = None
end = time.time() + 15
while time.time() < end and not turn:
    for i, p in enumerate(pads):
        d = ui(p, swipe_seen(i), 1)
        if d:
            turn = (i, d)
            break
check("Lanza: a un jugador le toca lanzar (swipe con turno)", bool(turn), turn)
if turn:
    i, d = turn
    if (1 - i) not in last_swipe:
        ui(pads[1 - i], swipe_seen(1 - i), 4)
    other = last_swipe.get(1 - i)
    check("Lanza: el otro celular espera su turno (swipe sin turno)", bool(other) and other.get("turn") is False, other)
    pads[i].send({"t": "custom", "data": {"kind": "throw", "dx": 0.02, "dy": -0.9, "speed": 1.6}})
    time.sleep(2.5)
    shot("mac_lanza.png")
pads[0].send({"t": "home"})
check("Lanza: 🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
