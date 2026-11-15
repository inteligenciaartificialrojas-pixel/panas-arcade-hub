"""Prueba de punta a punta de la Fase 2 contra el Mac, con un mando simulado (J1):
navegar el hub, sala de jugadores, abrir el juego en pantalla completa, botón Inicio y volumen."""
import base64
import json
import os
import socket
import struct
import subprocess
import sys
import time
import urllib.request
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

HOST, PORT = MAC_IP, 19870
PIN = os.environ["HUB_PIN"]
KEY = r"C:\Users\USER\.ssh\macbook_zorin_ed25519"
fails = 0


def check(name, cond, extra=""):
    global fails
    print(("OK   " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        fails += 1


def status():
    return json.loads(urllib.request.urlopen(f"http://{HOST}:{PORT}/api/status", timeout=5).read())


def mac(cmd):
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", f"a3n@{HOST}",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=30).stdout


class Pad:
    def __init__(self, slot):
        self.s = socket.create_connection((HOST, PORT), timeout=10)
        k = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /ws?role=pad&cid=test_fase2_{slot}&slot={slot}&pin={PIN} HTTP/1.1\r\nHost: x\r\n"
                        f"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {k}\r\n"
                        "Sec-WebSocket-Version: 13\r\n\r\n").encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.s.recv(1)
        self.inbox = []

    def recv(self, timeout=3):
        self.s.settimeout(timeout)
        try:
            h = self.s.recv(2)
            n = h[1] & 0x7F
            if n == 126:
                n = struct.unpack("!H", self.s.recv(2))[0]
            d = b""
            while len(d) < n:
                d += self.s.recv(n - len(d))
            return json.loads(d)
        except (socket.timeout, IndexError, ValueError):
            return None

    def wait_for(self, pred, timeout=12):
        end = time.time() + timeout
        while time.time() < end:
            m = self.recv(max(0.2, end - time.time()))
            if m is not None:
                self.inbox.append(m)
                if pred(m):
                    return m
        return None

    def send(self, obj):
        p = json.dumps(obj).encode()
        m = os.urandom(4)
        self.s.sendall(struct.pack("!BB", 0x81, 0x80 | len(p)) + m + bytes(b ^ m[i % 4] for i, b in enumerate(p)))

    def tap(self, act):
        self.send({"t": "act", "act": act, "down": True})
        time.sleep(0.12)
        self.send({"t": "act", "act": act, "down": False})


p = Pad(1)
w = p.wait_for(lambda m: m.get("t") == "welcome")
check("bienvenida con app/perfil/activo", w and w.get("app") == "hub" and w.get("profile") == "hub" and w.get("active") is True, w)
v = p.wait_for(lambda m: m.get("t") == "vol")
check("volumen inicial recibido", v and isinstance(v.get("level"), int), v)

# Volumen
start_level = v["level"] if v else 50
# Si el Mac ya está al 100 % (o casi), primero se baja y luego se sube: así siempre vuelve al nivel inicial
primero, luego = ("down", "up") if start_level > 95 else ("up", "down")
p.send({"t": "vol", "dir": primero})
v2 = p.wait_for(lambda m: m.get("t") == "vol")
check(f"volumen {'-' if primero == 'down' else '+'}5", v2 and v2["level"] == (start_level - 5 if primero == "down" else start_level + 5), v2)
p.send({"t": "vol", "dir": luego})
v3 = p.wait_for(lambda m: m.get("t") == "vol")
check("volumen de vuelta al inicial", v3 and v3["level"] == start_level, v3)

# Pestaña «En casa» (tecla 2 del Mac): su primera tarjeta es siempre el Bingo, que tiene sala de jugadores.
# Luego el celular navega: derecha y vuelta a la izquierda (el Bingo queda enfocado)
# Antes: el hub al frente y despierto. Esc despierta el modo atracción (la primera tecla solo despierta)
# o cierra una sala que hubiera quedado abierta; «2» dos veces deja siempre el foco en la primera tarjeta.
mac("wmctrl -a 'MacBook Air'; sleep 0.6; xdotool key Escape; sleep 0.5; xdotool key 2; sleep 0.3; xdotool key 2")
time.sleep(0.8)
p.send({"t": "stick", "lx": 1, "ly": 0, "rx": 0, "ry": 0}); time.sleep(0.15)
p.send({"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0}); time.sleep(0.3)
p.send({"t": "stick", "lx": -1, "ly": 0, "rx": 0, "ry": 0}); time.sleep(0.15)
p.send({"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0}); time.sleep(0.4)

# 🔥 en el hub = Enter -> abre la sala de jugadores del Bingo
p.tap("fire")
a = p.wait_for(lambda m: m.get("t") == "app" and m.get("app") == "lobby", timeout=6)
check("🔥 abre la sala de jugadores (mando en modo sala)", a is not None, p.inbox[-3:])
st = status()
check("estado: sala activa para el bingo", st["lobby"]["active"] and st["lobby"]["app"] == "bingo", st["lobby"])

# Cualquier botón = listo -> cuenta regresiva -> se abre el juego
p.tap("jump")
r = p.wait_for(lambda m: m.get("t") == "lobby", timeout=4)
check("botón marca «listo»", r and r.get("ready") == [w["slot"]], r)
g = p.wait_for(lambda m: m.get("t") == "app" and m.get("app") == "bingo", timeout=15)
check("tras la cuenta regresiva se abre el Bingo", g is not None, [m for m in p.inbox if m.get("t") == "app"][-3:])
time.sleep(6)
wins = mac("wmctrl -lx | grep bingo.html | awk '{print $1}'").split()
check("ventana del Bingo abierta (una sola)", len(wins) == 1, wins)
if wins:
    state = mac(f"xprop -id {wins[0]} _NET_WM_STATE")
    check("Bingo en pantalla completa", "FULLSCREEN" in state, state.strip())
st = status()
check("estado: app bingo", st["app"] == "bingo", st["app"])

# Botón Inicio: cierra el juego y vuelve al hub
p.send({"t": "home"})
h = p.wait_for(lambda m: m.get("t") == "app" and m.get("app") == "hub", timeout=10)
check("Inicio -> el mando vuelve a modo hub", h is not None, [m for m in p.inbox if m.get("t") == "app"][-3:])
time.sleep(2)
wins = mac("wmctrl -lx | grep -c bingo.html").strip()
check("Bingo cerrado", wins == "0", wins)
mac("xdotool key 1")  # el hub vuelve a la pestaña Inicio
check("estado: app hub", status()["app"] == "hub")

p.s.close()
print(f"\n{'TODO OK' if not fails else str(fails) + ' FALLOS'}")
sys.exit(1 if fails else 0)
