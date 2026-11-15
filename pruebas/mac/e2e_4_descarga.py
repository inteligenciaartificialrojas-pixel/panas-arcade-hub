"""Prueba H3: un celular pide bajar un video; el servidor avisa al empezar y al terminar; /api/videos lo lista."""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from ws_min import WS  # noqa: E402
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

PIN = os.environ["HUB_PIN"]
URL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"  # «Me at the zoo», 19 s

pad = WS(MAC_IP, 19870, f"role=pad&cid=pad_descarga1&slot=4&pin={PIN}")
w = pad.recv_until(lambda m: m.get("t") == "welcome")
print("welcome:", w and w.get("slot"), "since" in (w or {}), "home_to" in (w or {}))
pad.send({"t": "download", "url": "no es un enlace"})
print("enlace malo:", (pad.recv_until(lambda m: m.get("t") == "notice") or {}).get("text"))
pad.send({"t": "download", "url": URL})
print("al pedir:", (pad.recv_until(lambda m: m.get("t") == "notice") or {}).get("text"))
pad.send({"t": "download", "url": URL})
print("segunda a la vez:", (pad.recv_until(lambda m: m.get("t") == "notice") or {}).get("text"))
t0 = time.time()
done = None
while time.time() - t0 < 180 and not done:
    pad.send({"t": "ping", "ts": 1})
    done = pad.recv_until(lambda m: m.get("t") == "notice", timeout=5)
print(f"al terminar ({time.time() - t0:.0f} s):", done and done.get("text"))
pad.s.close()
d = json.load(urllib.request.urlopen("http://127.0.0.1:19871/api/videos", timeout=10))
print("videos:", [(v["title"], v["folder"], v["mb"]) for v in d["videos"]], "descarga:", d["download"])
if d["videos"]:
    v = d["videos"][0]
    r = urllib.request.urlopen(f"http://127.0.0.1:19871/api/video_thumb?id={v['id']}", timeout=60)
    print("miniatura:", r.status, r.headers.get("Content-Type"), len(r.read()), "bytes")
    d = json.load(urllib.request.urlopen("http://127.0.0.1:19871/api/videos", timeout=10))
    print("duración:", d["videos"][0]["dur"])
ok = bool(done) and "listo" in done.get("text", "") and bool(d["videos"])
print("\nTODO OK" if ok else "\nFALLÓ")
sys.exit(0 if ok else 1)
