"""Batalla de sopa de letras en el Mac: 2 celulares simulados eligen nivel fácil, empiezan, ven la sopa, el Oso marca
una palabra (resolviendo la sopa como lo haría una persona), la Ardilla llega tarde a la misma y marca letras que no
son palabra, la pantalla recibe el arrastre del dedo, la pausa tapa la sopa y 🏠 cierra el juego."""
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
DIRS = [(0, 1), (1, 0), (1, 1), (-1, 1), (0, -1), (-1, 0), (-1, -1), (1, -1)]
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
    time.sleep(1.2)
    pad.send({"t": "custom", "data": {"kind": "button", "id": bid}})


def resolver(d, palabra):
    """Busca la palabra en la sopa del celular en las 8 direcciones: (inicio, fin) o None."""
    n, letras = d["n"], d["letras"]
    for r in range(n):
        for c in range(n):
            for dr, dc in DIRS:
                k = len(palabra)
                er, ec = r + dr * (k - 1), c + dc * (k - 1)
                if not (0 <= er < n and 0 <= ec < n):
                    continue
                if all(letras[(r + dr * i) * n + c + dc * i] == palabra[i] for i in range(k)):
                    return [r, c], [er, ec]
    return None


pads = [WS(MAC_IP, 19870, f"role=pad&cid=pad_sopa{s}&slot={s}&pin={PIN}") for s in (1, 2)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")

print("abrir sopa:", post("/api/launch", {"id": "sopa"}))
menu = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "empezar" for b in d.get("buttons", [])), 15)
check("Sopa: el celular recibe el menú con «¡Empezar!»", bool(menu), menu)
tap_button(pads[0], "nivel")
niv = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "nivel:facil" for b in d.get("buttons", [])), 8)
check("Sopa: página de niveles", bool(niv), niv)
tap_button(pads[0], "nivel:facil")
tap_button(pads[1], "empezar")
listos = ui(pads[1], lambda d: d.get("ui") == "message", 10)
check("Sopa: «¡Prepárense!» antes del tablero", bool(listos) and "Prepárense" in listos.get("text", ""), listos)
s1 = ui(pads[0], lambda d: d.get("ui") == "sopa", 12)
check("Sopa: llega la sopa de 9×9 (nivel fácil) al celular",
      bool(s1) and s1.get("n") == 9 and len(s1.get("letras", "")) == 81 and len(s1.get("palabras", [])) == 7, s1)
time.sleep(0.5)

if s1:
    palabra = s1["palabras"][0]
    sol = resolver(s1, palabra)
    check(f"Sopa: la palabra {palabra} está en la sopa", bool(sol))
    a, b = sol
    # el dedo del Oso va marcando (la pantalla lo dibuja) y suelta al final
    pads[0].send({"t": "custom", "data": {"kind": "drag", "a": a, "b": a}})
    time.sleep(0.4)
    pads[0].send({"t": "custom", "data": {"kind": "drag", "a": a, "b": b}})
    time.sleep(0.6)
    shot("mac_sopa_arrastre.png")
    pads[0].send({"t": "custom", "data": {"kind": "sel", "a": a, "b": b}})
    toast = pads[0].recv_until(lambda m: m.get("t") == "game" and palabra in str((m.get("data") or {}).get("toast", "")), 8)
    check("Sopa: el Oso recibe «+puntos ¡PALABRA!»", bool(toast), toast)
    upd = ui(pads[1], lambda d: d.get("ui") == "sopa" and (d.get("hallado") or [0])[0] == 1, 8)
    check("Sopa: la Ardilla ve la palabra tachada por el Oso (con su línea)",
          bool(upd) and [a[0], a[1], b[0], b[1], 1] in upd.get("lineas", []), upd)
    # la Ardilla llega tarde, marcándola al revés
    pads[1].send({"t": "custom", "data": {"kind": "sel", "a": b, "b": a}})
    tarde = pads[1].recv_until(lambda m: m.get("t") == "game" and "Ya la encontró" in str((m.get("data") or {}).get("toast", "")), 8)
    check("Sopa: la Ardilla llega tarde → «Ya la encontró el Oso»", bool(tarde), tarde)
    # dos letras que no son palabra de la lista
    no = None
    for r in range(9):
        pads[1].send({"t": "custom", "data": {"kind": "sel", "a": [r, 0], "b": [r, 1]}})
        no = pads[1].recv_until(lambda m: m.get("t") == "game" and "no está en la lista" in str((m.get("data") or {}).get("toast", "")), 3)
        if no:
            break
    check("Sopa: letras sueltas → «Esa no está en la lista»", bool(no), no)
    time.sleep(1)
    shot("mac_sopa.png")

# Pausa: la sopa se tapa y el celular muestra los botones de pausa
pads[0].send({"t": "act", "act": "select", "down": True})
pausa = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "rendirse" for b in d.get("buttons", [])), 8)
check("Sopa: PAUSA → botones Seguir / Ver las que faltan / Terminar", bool(pausa), pausa)
pads[0].send({"t": "act", "act": "select", "down": False})
tap_button(pads[0], "rendirse")
res = ui(pads[1], lambda d: d.get("ui") == "sopa" and d.get("bloqueo"), 8)
check("Sopa: «Ver las que faltan» cierra el tablero y muestra las que faltaron en gris",
      bool(res) and any(x[4] == 0 for x in res.get("lineas", [])), res)
time.sleep(1)
shot("mac_sopa_resumen.png")

pads[0].send({"t": "home"})
check("Sopa: 🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads:
    p.s.close()
print("\nFALLAS:", fails)
sys.exit(1 if fails else 0)
