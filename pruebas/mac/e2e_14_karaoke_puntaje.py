"""Karaoke familiar con puntaje en el Mac con 2 celulares simulados: buscar una canción, dúo, micrófonos,
letra en los celulares, voz simulada (uno canta firme y el otro calla), pausa, terminar, resultado y 🏠."""
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ws_min import WS  # noqa: E402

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
    return subprocess.run(["ssh", "-i", KEY, "-o", "BatchMode=yes", "a3n@192.168.0.183",
                           "export DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority; " + cmd],
                          capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL).stdout.strip()


def shot(name):
    mac("xfce4-screenshooter -f -s /tmp/cm_k.png")
    subprocess.run(["scp", "-q", "-i", KEY, "a3n@192.168.0.183:/tmp/cm_k.png",
                    os.path.join(os.environ.get("CAPTURAS", os.path.dirname(os.path.abspath(__file__))), name)])


def ui(pad, pred, timeout=12):
    m = pad.recv_until(lambda m: m.get("t") == "game" and pred(m.get("data") or {}), timeout=timeout)
    return (m or {}).get("data")


def button(pad, bid):
    pad.send({"t": "custom", "data": {"kind": "button", "id": bid}})


def act(pad, a):
    pad.send({"t": "act", "act": a, "down": True})
    time.sleep(0.08)
    pad.send({"t": "act", "act": a, "down": False})


pads = [WS("192.168.0.183", 19870, f"role=pad&cid=pad_kar{s}&slot={s}&pin={PIN}") for s in (1, 2)]
for p in pads:
    p.recv_until(lambda m: m.get("t") == "welcome")
print("abrir:", post("/api/launch", {"id": "karaoke"}))
app = pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "karaoke", 15)
check("el celular pasa al karaoke (perfil custom)", bool(app) and app.get("profile") == "custom", app)
menu = ui(pads[0], lambda d: d.get("ui") == "pad" and any(b.get("act") == "jump" for b in d.get("buttons", [])), 15)
check("menú: cruceta con 🎤 Cantar, 🔎 Buscar y 🎼 Género", bool(menu), menu)
time.sleep(1.5)

# Canción libre: el Oso busca «La camisa negra»
act(pads[0], "jump")
t = ui(pads[0], lambda d: d.get("ui") == "text", 8)
check("🔎 Buscar: el celular pide escribir la canción", bool(t), t)
pads[0].send({"t": "custom", "data": {"kind": "text", "text": "La camisa negra Juanes"}})
res = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(str(b.get("id")).startswith("r") for b in d.get("buttons", [])), 20)
check("resultados de la búsqueda en el celular", bool(res), res)
labels = [b.get("label", "") for b in (res or {}).get("buttons", [])]
check("el primer resultado es La Camisa Negra de Juanes", bool(labels) and "camisa negra" in labels[0].lower() and "juanes" in labels[0].lower(), labels)
button(pads[0], "r0")

# Dúo: la Ardilla se une
modo = ui(pads[0], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "duo" for b in d.get("buttons", [])), 10)
check("modo: cantar solo o en dúo", bool(modo), modo)
button(pads[0], "duo")
yo = ui(pads[1], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "yo" for b in d.get("buttons", [])), 10)
check("la Ardilla puede unirse al dúo (🙋 ¡Yo canto!)", bool(yo), yo)
button(pads[1], "yo")
mics = [ui(p, lambda d: d.get("ui") == "mic", 10) for p in pads]
check("los dos cantantes reciben «Activar micrófono»", all(mics), mics)
for p in pads:
    p.send({"t": "custom", "data": {"kind": "mic", "ok": True}})

# Cantando: letra en los celulares; el Oso canta firme (Sol 196 Hz) y la Ardilla calla
sing = ui(pads[0], lambda d: d.get("ui") == "sing" and d.get("role") == "singer", 30)
check("empieza la canción: letra en el celular del Oso (cantante)", bool(sing), sing)
stop = threading.Event()


def voces():
    # El Oso canta todo el tiempo una nota firme; la Ardilla canta bajito la mitad del tiempo y a otras notas
    import random
    rnd = random.Random(5)
    while not stop.is_set():
        pads[0].send({"t": "custom", "data": {"kind": "voz", "f0": 196.0, "cl": 0.92, "db": -18}})
        if rnd.random() < 0.45:
            pads[1].send({"t": "custom", "data": {"kind": "voz", "f0": round(220 * 2 ** (rnd.randrange(12) / 12), 1), "cl": 0.8, "db": -24}})
        else:
            pads[1].send({"t": "custom", "data": {"kind": "voz", "f0": 0, "cl": 0, "db": -62}})
        time.sleep(0.08)


th = threading.Thread(target=voces, daemon=True)
th.start()
linea = ui(pads[0], lambda d: d.get("ui") == "sing" and d.get("line"), 25)
check("la primera línea de la letra llega al celular", bool(linea) and len(linea.get("line", "")) > 3, linea)
t0 = time.time()
shot_done = False
scored = None
lineas = set()
while time.time() - t0 < 60 and len(lineas) < 4:   # el puntaje final necesita al menos 3 líneas calificadas
    d = ui(pads[0], lambda d: d.get("ui") == "sing", 5) or {}
    if d.get("line") and not shot_done:
        time.sleep(0.8)
        shot("mac_karaoke_canta.png")
        shot_done = True
    if d.get("score") is not None and d.get("fb"):
        scored = d
        lineas.add(d.get("line"))
check("el Oso recibe puntaje y mensaje por línea", bool(scored), scored)
print("   último en el celular del Oso:", scored and {k: scored.get(k) for k in ("line", "fb", "score")})
cpu = mac("top -b -n 2 -d 2 | awk '/^top -/{n++} n==2 && /brave|Xorg/ {s[$12]+=$9} END {for (k in s) printf \"%s=%.0f%% \", k, s[k]}'")
print("CPU (2 s, % de un núcleo):", cpu)
stop.set()

# Pausa: botones en los celulares; terminar -> resultado
act(pads[1], "select")
pausa = ui(pads[1], lambda d: d.get("ui") == "buttons" and any(b.get("id") == "terminar" for b in d.get("buttons", [])), 8)
check("PAUSA: los celulares muestran Seguir / Voz original / Terminar", bool(pausa), pausa)
button(pads[0], "voz")
voz = ui(pads[0], lambda d: d.get("ui") == "buttons" and any("Baja" in b.get("label", "") for b in d.get("buttons", [])), 6)
check("🔊 Voz original pasa de Media a Baja", bool(voz), voz)
button(pads[0], "voz"); button(pads[0], "voz"); button(pads[0], "voz")  # vuelve a Media
button(pads[0], "terminar")
r1 = ui(pads[0], lambda d: d.get("ui") == "message" and "puntos" in d.get("text", ""), 8)
r2 = ui(pads[1], lambda d: d.get("ui") == "message" and ("puntos" in d.get("text", "") or "Gracias" in d.get("text", "")), 8)
check("resultado: el Oso con puntos", bool(r1), r1)
pts1 = int(r1["text"].split()[0]) if r1 else -1
pts2 = int(r2["text"].split()[0]) if r2 and r2["text"].split()[0].isdigit() else 0
check("quien cantó siempre saca más que quien cantó a ratos", pts1 > pts2, f"{pts1} vs {pts2}")
print(f"   Oso {pts1} · Ardilla {pts2}")
time.sleep(1.5)
shot("mac_karaoke_resultado.png")
act(pads[0], "start")
back = ui(pads[0], lambda d: d.get("ui") == "pad", 8)
check("START vuelve a la lista de canciones", bool(back), back)
pads[0].send({"t": "home"})
check("🏠 vuelve al menú", bool(pads[0].recv_until(lambda m: m.get("t") == "app" and m.get("app") == "hub", 10)))
for p in pads:
    p.s.close()
print("\nTODO OK" if not fails else f"\n{fails} FALLOS")
sys.exit(1 if fails else 0)
