"""Tertulia en familia en el Mac: 3 celulares simulados. Uno se pone nombre; ¿Quién de nosotros? (votos y resultado);
Baúl de los recuerdos (el narrador ve su tarjeta, los demás reaccionan, «Ya conté»); Descríbalo sin decirlo (la
palabra solo le llega a quien describe, «¡Adivinaron!» y «¡Yo adiviné!»). 🏠 cierra el juego."""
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


def btn(pad, bid, espera=1.0):
    time.sleep(espera)
    pad.send({"t": "custom", "data": {"kind": "button", "id": bid}})


def tiene(d, bid):
    return any(b.get("id") == bid for b in (d or {}).get("buttons", []))


SLOTS = (1, 2, 3)
# Cada celular necesita SU puesto (la prueba vota «por la Ardilla», espera el turno del Oso…). El servidor guarda
# 45 s el puesto de los celulares de la prueba anterior: WS.mando() espera a que se libere.
pads = {s: WS.mando(MAC_IP, 19870, s, f"pad_tert{s}", PIN) for s in SLOTS}

print("abrir tertulia:", post("/api/launch", {"id": "tertulia"}))
menu = ui(pads[1], lambda d: tiene(d, "j:quien"), 15)
check("Tertulia: el celular recibe el menú con los 5 juegos", bool(menu) and sum(1 for b in menu["buttons"] if b["id"].startswith("j:")) == 5, menu)

# Nombre propio
btn(pads[2], "nombre")
nom = ui(pads[2], lambda d: d.get("ui") == "text", 8)
check("Tertulia: «Mi nombre» abre el teclado", bool(nom), nom)
pads[2].send({"t": "custom", "data": {"kind": "text", "text": "Abuela Rosa"}})
m2 = ui(pads[2], lambda d: tiene(d, "nombre") and "Abuela Rosa" in json.dumps(d, ensure_ascii=False), 8)
check("Tertulia: la Ardilla ahora se llama «Abuela Rosa»", bool(m2), m2)

# ¿Quién de nosotros…?
btn(pads[1], "j:quien")
op = ui(pads[1], lambda d: tiene(d, "empezar"), 8)
check("Tertulia: opciones de «¿Quién de nosotros?»", bool(op), op)
btn(pads[1], "empezar")
vot = ui(pads[3], lambda d: tiene(d, "voto:2"), 10)
check("Tertulia: llega la pregunta con los votos (con el nombre propio)", bool(vot) and "Abuela Rosa" in json.dumps(vot, ensure_ascii=False), vot)
for s in SLOTS:
    btn(pads[s], "voto:2", 0.3)
res = ui(pads[1], lambda d: tiene(d, "siguiente") and "Abuela Rosa" in d.get("title", ""), 12)
check("Tertulia: resultado — la más votada cuenta por qué", bool(res), res)
time.sleep(1)
shot("mac_tertulia_quien.png")
pads[1].send({"t": "act", "act": "select", "down": True}); pads[1].send({"t": "act", "act": "select", "down": False})
pau = ui(pads[1], lambda d: tiene(d, "terminar"), 8)
btn(pads[1], "terminar")
fin = ui(pads[1], lambda d: tiene(d, "menu"), 8)
check("Tertulia: pausa → terminar → resumen con «Otro juego»", bool(pau) and bool(fin), fin)
btn(pads[1], "menu")

# Baúl de los recuerdos
time.sleep(1)
btn(pads[1], "j:baul")
btn(pads[1], "empezar", 1.2)
narr, oyentes = None, []
fin_t = time.time() + 12
while time.time() < fin_t and not narr:
    for s in SLOTS:
        d = ui(pads[s], lambda d: d.get("ui") == "tarjeta", 1)
        if d and tiene(d, "listo") and tiene(d, "otra-pregunta"):
            narr = s
check("Tertulia: el baúl elige un narrador y le muestra su pregunta", bool(narr))
if narr:
    oye = [s for s in SLOTS if s != narr][0]
    btn(pads[oye], "r:corazon", 0.5)
    btn(pads[oye], "mas-cuente", 0.5)
    seg = ui(pads[narr], lambda d: "Te preguntan" in d.get("sub", ""), 8)
    check("Tertulia: «¡Cuente más!» le llega al narrador como pregunta de seguimiento", bool(seg), seg)
    time.sleep(1)
    shot("mac_tertulia_baul.png")
    btn(pads[narr], "listo")
    ru = ui(pads[oye], lambda d: d.get("ui") == "message" and d.get("emoji") == "🎡", 8)
    check("Tertulia: «Ya conté» → otra vuelta de la ruleta", bool(ru), ru)
pads[1].send({"t": "act", "act": "select", "down": True}); pads[1].send({"t": "act", "act": "select", "down": False})
btn(pads[1], "terminar", 1.5)
btn(pads[1], "menu", 1.5)

# Descríbalo sin decirlo
time.sleep(1)
btn(pads[1], "j:describa")
btn(pads[1], "empezar", 1.2)
tur = ui(pads[1], lambda d: tiene(d, "empezar-turno"), 10)
check("Tertulia: «Descríbalo» empieza con el turno del Oso", bool(tur), tur)
btn(pads[1], "empezar-turno")
carta = ui(pads[1], lambda d: d.get("ui") == "tarjeta" and len(d.get("lines", [])) == 3, 8)
otro = ui(pads[2], lambda d: tiene(d, "yo"), 8)
check("Tertulia: la palabra secreta solo le llega a quien describe", bool(carta) and bool(otro) and carta["text"].lower() not in json.dumps(otro, ensure_ascii=False).lower(), (carta, otro))
btn(pads[1], "ok", 1.2)
btn(pads[3], "yo", 0.5)
yo = pads[3].recv_until(lambda m: m.get("t") == "game", 6)
time.sleep(1)
shot("mac_tertulia_describa.png")
check("Tertulia: «¡Yo adiviné!» funciona después de «¡Adivinaron!»", bool(yo), yo)

pads[1].send({"t": "act", "act": "select", "down": True}); pads[1].send({"t": "act", "act": "select", "down": False})
btn(pads[1], "terminar", 1.5)
btn(pads[1], "menu", 1.5)
# El nombre de prueba no se queda guardado en el Mac: la Ardilla vuelve a llamarse Ardilla
btn(pads[2], "nombre", 1.5)
btn(pads[2], "nombre-borrar", 1.2)
limpio = ui(pads[2], lambda d: tiene(d, "nombre") and "Abuela Rosa" not in json.dumps(d, ensure_ascii=False), 8)
check("Tertulia: «Usar el animal» borra el nombre de prueba", bool(limpio), limpio)

pads[1].send({"t": "home"})
check("Tertulia: 🏠 vuelve al menú", bool(pads[1].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads.values():
    p.s.close()
print("\nFALLAS:", fails)
sys.exit(1 if fails else 0)
