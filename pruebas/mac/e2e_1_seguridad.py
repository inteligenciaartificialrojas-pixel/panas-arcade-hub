"""Prueba de punta a punta contra el hub del Mac: seguridad HTTP, PIN y asignación de jugadores por WebSocket.
No envía teclas: solo conecta mandos simulados y los desconecta."""
import base64
import http.client
import json
import os
import socket
import struct
import sys
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

HOST, PORT = MAC_IP, 19870
PIN = os.environ["HUB_PIN"]
fails = 0


def check(name, cond, extra=""):
    global fails
    print(("OK   " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        fails += 1


def req(method, path, body=None):
    c = http.client.HTTPConnection(HOST, PORT, timeout=8)
    c.request(method, path, body=json.dumps(body) if body is not None else None,
              headers={"Content-Type": "application/json"} if body is not None else {})
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, data


class WS:
    def __init__(self, query):
        self.s = socket.create_connection((HOST, PORT), timeout=8)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /ws?{query} HTTP/1.1\r\nHost: {HOST}:{PORT}\r\nUpgrade: websocket\r\n"
                        f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            chunk = self.s.recv(1)
            if not chunk:
                break
            resp += chunk
        self.status = int(resp.split(b" ")[1]) if resp else 0

    def recv(self, skip=("vol", "app")):
        while True:
            m = self._recv()
            if m is None or m.get("t") not in skip:
                return m

    def _recv(self):
        try:
            hdr = self.s.recv(2)
            if len(hdr) < 2:
                return None
            n = hdr[1] & 0x7F
            if n == 126:
                n = struct.unpack("!H", self.s.recv(2))[0]
            data = b""
            while len(data) < n:
                data += self.s.recv(n - len(data))
            return json.loads(data)
        except (socket.timeout, ValueError):
            return None

    def send(self, obj):
        payload = json.dumps(obj).encode()
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.s.sendall(struct.pack("!BB", 0x81, 0x80 | len(payload)) + mask + masked)

    def close(self):
        try:
            self.s.sendall(struct.pack("!BB", 0x88, 0x80) + os.urandom(4))
        except OSError:
            pass
        self.s.close()


# --- HTTP: solo se publica lo necesario
for path in ("/server.py", "/sistema/session-start.sh", "/vendor/", "/CLAUDE.md", "/../server.py", "/session-start.sh"):
    st, _ = req("GET", path)
    check(f"GET {path} -> 404", st == 404, st)
st, data = req("GET", "/mando")
check("GET /mando -> 200 (mando)", st == 200 and b"<title>Mando" in data, st)
st, data = req("GET", "/")
check("GET / desde la red -> mando, no el hub", st == 200 and b"<title>Mando" in data, st)
st, _ = req("GET", "/api/qr")
check("GET /api/qr desde la red -> 403 (contiene el PIN)", st == 403, st)
st, data = req("GET", "/api/status")
check("GET /api/status -> 200", st == 200, st)
st, _ = req("HEAD", "/server.py")
check("HEAD /server.py -> no se sirve", st in (404, 405), st)
st, _ = req("POST", "/api/key", {"t": "act", "act": "fire", "down": True, "client": "x"})
check("POST /api/key sin PIN -> 403", st == 403, st)
st, _ = req("POST", "/api/launch", {"id": "terminal"})
check("POST /api/launch desde la red -> 403", st == 403, st)

# --- WebSocket del juego solo local
g = WS("role=game")
check("WS role=game desde la red -> rechazado", g.status != 101, g.status)
g.close()

# --- PIN
w = WS("role=pad&cid=test_sinpin&slot=1")
m = w.recv()
check("Mando sin PIN -> needpin", w.status == 101 and m and m.get("t") == "needpin", m)
w.close()

# --- Asignación de jugadores
pads = []
for i, want in enumerate((1, 1, 0, 0)):
    p = WS(f"role=pad&cid=test_pad{i}&slot={want}&pin={PIN}")
    pads.append((p, p.recv()))
slots = [m.get("slot") for _, m in pads]
# (si la prueba anterior dejó el J1 reservado 45 s, empiezan en el J2: lo que importa es que no se repitan)
check("4 mandos -> 4 jugadores distintos", len(set(slots)) == 4 and all(isinstance(s, int) and 1 <= s <= 12 for s in slots), slots)
check("2º mando pidió J1 ocupado -> taken=1", pads[1][1].get("taken") == 1, pads[1][1])
extra = WS(f"role=pad&cid=test_pad_extra&slot=0&pin={PIN}")
m = extra.recv()
# Desde el 2026-11-14 hay 12 puestos (J5-J12 para los juegos de familia): el 5º entra; el 13º sería «full»
# (eso lo prueba pruebas/servidor_unit.py sin tener que abrir 13 conexiones al Mac).
check("5º mando -> entra como otro jugador (hay 12 puestos)", m and m.get("t") == "welcome" and m.get("slot") not in slots, m)
extra.close()

p0, w0 = pads[0]
p1, w1 = pads[1]
p1.send({"t": "slot", "slot": w0["slot"]})
m = p1.recv()
check("Cambiar a un jugador ocupado -> se queda y avisa", m and m.get("slot") == w1["slot"] and m.get("taken") == w0["slot"], m)
p0.send({"t": "ping"})
m = p0.recv()
check("ping -> pong con slot", m and m.get("t") == "pong" and m.get("slot") == w0["slot"], m)
for p, _ in pads:
    p.close()

print(f"\n{'TODO OK' if not fails else str(fails) + ' FALLOS'}")
sys.exit(1 if fails else 0)
