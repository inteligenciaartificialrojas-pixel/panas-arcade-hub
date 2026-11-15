"""Novedades del 2026-11-15 en el Mac: el nombre del Wi-Fi llega al celular; un celular que se bloquea («sleep»)
conserva su jugador aunque pasen más de 45 s (y uno que no avisó lo pierde, como antes); Tertulia con una persona
sin celular (se agrega desde «Quiénes juegan», se puede votar por ella y el celular anota su voto). 🏠 cierra.
Tarda ~1,5 min (espera a que pasen los 45 s de siempre)."""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

PIN = os.environ["HUB_PIN"]
API = "http://127.0.0.1:19871"
fails = 0


def check(name, ok, extra=""):
    global fails
    print(("OK   " if ok else "FAIL ") + name + (f"  [{extra}]" if extra and not ok else ""), flush=True)
    fails += 0 if ok else 1


def post(path, body):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=20))


def pad(cid, slot):
    w = WS(MAC_IP, 19870, f"role=pad&cid={cid}&slot={slot}&pin={PIN}")
    return w, w.recv_until(lambda m: m.get("t") == "welcome", 8) or {}


def ui(p, pred, timeout=10):
    m = p.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)
    return (m or {}).get("data")


def btn(p, bid, espera=1.0):
    time.sleep(espera)
    p.send({"t": "custom", "data": {"kind": "button", "id": bid}})


def tiene(d, bid):
    return any(b.get("id") == bid for b in (d or {}).get("buttons", []))


# ---------- Conexión: puesto guardado al bloquear ----------
dorm, w = pad("pad_dormilon", 9)
check("welcome trae el nombre del Wi-Fi del Mac", isinstance(w.get("ssid"), str) and len(w.get("ssid")) > 0, w.get("ssid"))
check("el primer celular queda como J9", w.get("slot") == 9, w)
sinav, w2 = pad("pad_sinaviso", 10)
check("el segundo como J10", w2.get("slot") == 10, w2)
dorm.send({"t": "sleep"})
time.sleep(0.5)
dorm.s.close()
sinav.s.close()
print("… esperando 50 s (más que los 45 s que se guarda un puesto sin aviso)", flush=True)
time.sleep(50)
intruso, w3 = pad("pad_intruso", 9)
check("un celular nuevo NO se queda con el J9 del que se bloqueó", w3.get("slot") != 9 and w3.get("taken") == 9, w3)
otro, w4 = pad("pad_otro", 10)
check("el J10 (que se fue sin avisar) sí se libera a los 45 s", w4.get("slot") == 10, w4)
vuelve, w5 = pad("pad_dormilon", 9)
check("el que se bloqueó vuelve y recupera su J9", w5.get("slot") == 9, w5)
for p in (intruso, otro, vuelve):
    p.s.close()

# ---------- Tertulia con una persona sin celular ----------
oso = WS.mando(MAC_IP, 19870, 1, "pad_inv1", PIN)
print("abrir tertulia:", post("/api/launch", {"id": "tertulia"}), flush=True)
menu = ui(oso, lambda d: tiene(d, "gente"), 15)
check("Tertulia: el menú trae «Quiénes juegan»", bool(menu), menu)
btn(oso, "gente")
g = ui(oso, lambda d: tiene(d, "inv-agregar"), 8)
check("«Quiénes juegan» ofrece agregar persona sin celular", bool(g), g)
btn(oso, "inv-agregar")
t = ui(oso, lambda d: d.get("ui") == "text", 8)
check("agregar abre el teclado del celular", bool(t), t)
oso.send({"t": "custom", "data": {"kind": "text", "text": "Abuela Prueba"}})
g2 = ui(oso, lambda d: "Abuela Prueba" in d.get("sub", ""), 8)
check("la persona sin celular aparece en la lista", bool(g2), g2)
btn(oso, "volver")
btn(oso, "j:quien")
op = ui(oso, lambda d: tiene(d, "empezar"), 8)
check("«¿Quién de nosotros?» se puede empezar con un solo celular", bool(op) and "⚠️" not in op.get("sub", ""), op)
btn(oso, "empezar")
vot = ui(oso, lambda d: any(b["id"].startswith("voto:1") and int(b["id"][5:]) > 100 for b in d.get("buttons", [])), 10)
inv = next((int(b["id"][5:]) for b in (vot or {}).get("buttons", []) if b["id"].startswith("voto:") and int(b["id"][5:]) > 100), 0)
check("se puede votar por la persona sin celular", bool(inv), vot)
btn(oso, f"voto:{inv}", 0.5)
por = ui(oso, lambda d: tiene(d, "por"), 8)
check("después de votar, el celular ofrece anotar el voto de ella", bool(por), por)
btn(oso, "por", 0.5)
btn(oso, f"por:{inv}", 0.8)
vi = ui(oso, lambda d: tiene(d, "vi:1"), 8)
check("el celular muestra los candidatos para el voto de ella", bool(vi) and "Abuela Prueba" in vi.get("title", ""), vi)
btn(oso, "vi:1", 0.5)
res = ui(oso, lambda d: tiene(d, "siguiente"), 12)
check("votaron los dos: sale el resultado enseguida", bool(res), res)
time.sleep(1)
oso.send({"t": "act", "act": "select", "down": True}); oso.send({"t": "act", "act": "select", "down": False})
btn(oso, "terminar", 1.5)
btn(oso, "menu", 1.5)
# limpiar: la persona de prueba no se queda guardada en el Brave del Mac
btn(oso, "gente", 1.5)
btn(oso, "inv-quitar", 1.0)
btn(oso, f"inv-q:{inv}", 1.0)
limpio = ui(oso, lambda d: tiene(d, "inv-agregar") and "Abuela Prueba" not in d.get("sub", ""), 8)
check("quitar a la persona de prueba", bool(limpio), limpio)

oso.send({"t": "home"})
check("🏠 vuelve al menú", bool(oso.recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
oso.s.close()
print("\nFALLAS:", fails)
sys.exit(1 if fails else 0)
