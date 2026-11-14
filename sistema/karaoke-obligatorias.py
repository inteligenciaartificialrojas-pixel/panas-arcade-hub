#!/usr/bin/env python3
"""Baja y prueba las canciones obligatorias del Karaoke (géneros con «obligatorio: true» en assets/canciones.js).

Usa el servidor del Centro Multimedia que ya está corriendo (puerto 19870), así que la canción queda
en la misma caché que usa la pantalla. Para cada canción comprueba:
  - que tenga letra sincronizada (al menos 8 líneas),
  - que el audio exista, dure lo mismo que la letra (±5 s) y se pueda servir por /api/karaoke/audio.

Uso:  python3 sistema/karaoke-obligatorias.py          (sale con código 1 si alguna falla)
"""
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))
import logging  # noqa: E402
logging.disable(logging.CRITICAL)
import server  # noqa: E402  (solo se usan sus funciones; no arranca nada)

API = "http://127.0.0.1:19870/api/karaoke"


def get(path, **params):
    with urllib.request.urlopen(f"{API}/{path}?{urllib.parse.urlencode(params)}", timeout=30) as r:
        return json.load(r)


def preparar(artist, title, limite=480):
    fin = time.time() + limite
    while True:
        r = get("song", artist=artist, title=title)
        if r.get("state") in ("listo", "error") or time.time() > fin:
            return r
        time.sleep(3)


def duracion(p: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                         capture_output=True, text=True).stdout.strip()
    return float(out or 0)


def probar(r) -> str:
    """'' si la canción está bien; si no, qué le falta."""
    if r.get("state") != "listo":
        return f"no quedó lista ({r.get('error') or r.get('state')})"
    meta = r["meta"]
    lineas = sum(1 for x in meta["lines"] if x["text"])
    if lineas < 8:
        return f"letra muy corta ({lineas} líneas)"
    audio = server.KARAOKE_DIR / meta["audio"]
    dur = duracion(audio)
    if abs(dur - float(meta["duration"])) > 5:
        return f"el audio dura {dur:.0f} s y la letra {meta['duration']:.0f} s"
    req = urllib.request.Request(f"{API}/audio?key={r['key']}", headers={"Range": "bytes=0-1023"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        if resp.status not in (200, 206) or len(resp.read()) < 1024:
            return "el servidor no entrega el audio"
    return ""


def main():
    canciones = server.karaoke_obligatorias()
    if not canciones:
        sys.exit("No hay géneros obligatorios en assets/canciones.js")
    print(f"{len(canciones)} canciones obligatorias\n")
    fallas = []
    for i, (artist, title) in enumerate(canciones, 1):
        print(f"[{i:2}/{len(canciones)}] {artist} — {title} … ", end="", flush=True)
        try:
            r = preparar(artist, title)
            problema = probar(r)
        except Exception as e:  # noqa: BLE001
            problema = f"error: {e}"
        if problema:
            fallas.append((artist, title, problema))
            print("FALLA:", problema)
        else:
            m = r["meta"]
            print(f"OK ({sum(1 for x in m['lines'] if x['text'])} líneas, {m['duration']:.0f} s, "
                  f"desfase {m['diff']} s, youtu.be/{m['video']})")
    print(f"\n{len(canciones) - len(fallas)} de {len(canciones)} listas y probadas.")
    for a, t, p in fallas:
        print(f"  ✗ {a} — {t}: {p}")
    sys.exit(1 if fallas else 0)


if __name__ == "__main__":
    main()
