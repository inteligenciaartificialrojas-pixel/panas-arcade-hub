"""Prueba del canal juego <-> celular: un «juego» (por el túnel, como 127.0.0.1) y un mando (por la red con PIN)."""
import base64, json, os, socket, struct, sys, time

PIN = os.environ["HUB_PIN"]
fails = 0


def check(name, cond, extra=""):
    global fails
    print(("OK   " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))
    fails += 0 if cond else 1


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)


game = WS("127.0.0.1", 19871, "role=game&app=bingo")
check("juego conectado (hello)", game.recv_until(lambda m: m.get("t") == "hello") is not None)
pad = WS(MAC_IP, 19870, f"role=pad&cid=pad_canal1&slot=1&pin={PIN}")
w = pad.recv_until(lambda m: m.get("t") == "welcome")
slot = w["slot"] if w else None
check("el juego ve entrar al celular (join)", game.recv_until(lambda m: m.get("t") == "join" and m.get("slot") == slot) is not None)
game.send({"t": "to_pad", "slot": slot, "data": {"ui": "quiz", "question": "¿2+2?", "options": ["3", "4"], "buzz": 30}})
g = pad.recv_until(lambda m: m.get("t") == "game")
check("el celular recibe la interfaz del juego", g and g["data"].get("ui") == "quiz" and g["data"].get("options") == ["3", "4"], g)
pad.send({"t": "custom", "data": {"kind": "answer", "choice": 1}})
c = game.recv_until(lambda m: m.get("t") == "custom")
check("el juego recibe la respuesta con el slot", c and c.get("slot") == slot and c["data"] == {"kind": "answer", "choice": 1}, c)
pad.send({"t": "act", "act": "start", "down": True})
a = game.recv_until(lambda m: m.get("t") == "act")
check("START llega al juego como act", a and a.get("act") == "start", a)
game.send({"t": "to_pad", "slot": 0, "data": {"ui": "message", "text": "Hola a todos"}})
g2 = pad.recv_until(lambda m: m.get("t") == "game")
check("mensaje a todos (slot 0)", g2 and g2["data"].get("text") == "Hola a todos", g2)
pad.s.close()
check("el juego ve salir al celular (leave)", game.recv_until(lambda m: m.get("t") == "leave") is not None)
game.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
