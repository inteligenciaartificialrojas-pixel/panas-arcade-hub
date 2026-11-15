"""Juegos nativos de la Fase 4 en el Mac con 2 celulares: Motos de luz (Armagetron), Frozen Bubble
y Hedgewars se abren desde el hub, el celular cambia de diseño, los botones llegan y 🏠 los cierra."""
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


def mac(cmd):
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{MAC_IP}",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL).stdout.strip()


def shot(name):
    mac("xfce4-screenshooter -f -s /tmp/cm_n.png")
    subprocess.run(["scp", "-q", "-i", KEY, f"a3n@{MAC_IP}:/tmp/cm_n.png",
                    os.path.join(os.environ.get("CAPTURAS", os.path.dirname(os.path.abspath(__file__))), name)])


def tap(p, act, hold=0.08):
    p.send({"t": "act", "act": act, "down": True})
    time.sleep(hold)
    p.send({"t": "act", "act": act, "down": False})
    time.sleep(0.4)


def dpad(p, lx, ly, hold=0.15):
    p.send({"t": "stick", "lx": lx, "ly": ly, "rx": 0, "ry": 0})
    time.sleep(hold)
    p.send({"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0})
    time.sleep(0.4)


def windows(pattern):
    return int(mac(f"wmctrl -lx | grep -i -c -E '{pattern}'") or 0)


def launch(app, profile):
    print(f"abrir {app}:", post("/api/launch", {"id": app}))
    m = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == app, 15)
    check(f"{app}: el celular cambia al perfil {profile}", bool(m) and m.get("profile") == profile and m.get("active"), m)


def home(app, pattern):
    pads[0].send({"t": "home"})
    check(f"{app}: 🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
    time.sleep(2.5)
    check(f"{app}: no queda ninguna ventana del juego", windows(pattern) == 0)


# Tienen que ser el Oso (J1: maneja el menú de Armagetron) y la Ardilla (J2)
pads = [WS.mando(MAC_IP, 19870, s, f"pad_nat{s}", PIN) for s in (1, 2)]

# 1. Motos de luz: dos celulares = pantalla partida en dos (Oso arriba, Ardilla abajo)
LADDER = "~/.armagetronad/var/ladderlog.txt"
ladder0 = int(mac(f"wc -l < {LADDER} 2>/dev/null") or 0)
launch("armagetron", "armagetron")
time.sleep(9)  # carga; la primera tecla antes de tiempo se pierde en «Press any key»
vp = mac("grep -E '^[[:space:]]*VIEWPORT_(CONF|TO_PLAYER_[12])[[:space:]]' ~/.armagetronad/var/user.cfg | tr -s ' '")
check("Motos: vista partida en dos para Oso y Ardilla", all(s in vp for s in ("VIEWPORT_CONF 1", "VIEWPORT_TO_PLAYER_1 0", "VIEWPORT_TO_PLAYER_2 1")), vp)
check("Motos: ventana del juego abierta", windows("armagetron") == 1)
tap(pads[0], "start")            # Juego
dpad(pads[0], 0, 1)              # ▼ Juego local
tap(pads[0], "start")
time.sleep(3)
for _ in range(3):
    tap(pads[0], "turnL")
    tap(pads[1], "turnR")
shot("mac_armagetron.png")
time.sleep(4)
log = mac(f"tail -n +{ladder0 + 1} {LADDER}")
check("Motos: empezó una ronda con Oso y Ardilla en equipos distintos",
      "NEW_ROUND" in log and "ROUND_SCORE_TEAM" in log and " oso" in log and " ardilla" in log, log[-300:])
check("Motos: el juego sigue abierto tras girar", windows("armagetron") == 1)
home("Motos", "armagetron")

# 2. Frozen Bubble: con 2 celulares la partida de 2 empieza directa, sin límite de tiempo
launch("frozenbubble", "frozenbubble")
time.sleep(5)
cmd = mac("pgrep -af '[f]rozen-bubble --fullscreen'")
check("Frozen Bubble: partida de 2 directa y sin reloj", "--direct" in cmd and "--no-time-limit" in cmd, cmd)
check("Frozen Bubble: ventana reconocida (clase propia)", windows("frozen-bubble") == 1)
dpad(pads[0], -1, 0, hold=0.4)
dpad(pads[1], 1, 0, hold=0.4)
tap(pads[0], "fire")
tap(pads[1], "fire")
time.sleep(1.5)
shot("mac_frozenbubble.png")
home("Frozen Bubble", "frozen-bubble")

# 3. Hedgewars: menú a pantalla completa; el touchpad del celular mueve el ratón
launch("hedgewars", "hedgewars")
time.sleep(7)
check("Hedgewars: ventana abierta", windows("hedgewars") >= 1)
before = mac("xdotool getmouselocation --shell | head -2 | tr '\\n' ' '")
pads[0].send({"t": "aim", "dx": 40, "dy": 25})
time.sleep(0.6)
after = mac("xdotool getmouselocation --shell | head -2 | tr '\\n' ' '")
check("Hedgewars: el touchpad mueve el ratón", before != after, f"{before} -> {after}")
shot("mac_hedgewars.png")
home("Hedgewars", "hedgewars|hwengine")

for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
