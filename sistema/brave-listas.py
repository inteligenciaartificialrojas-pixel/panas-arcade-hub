#!/usr/bin/env python3
"""Brave del Centro Multimedia (H4): activa listas de filtros extra para quitar ventanas molestas
(suscripciones a boletines, chats, avisos flotantes). El bloqueo de anuncios sigue en «Estándar»:
el modo agresivo puede romper los juegos web que detectan bloqueadores y su formato interno no está documentado.
Brave debe estar cerrado. Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/brave-listas.py
Para deshacer: copiar el respaldo «Local State.bak-…» sobre «Local State» con Brave cerrado."""
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

LISTS = {
    "690FF3B4-8B6B-4709-8505-FEC6643D7BD9": "Newsletter popup blocker",
    "67E792D4-AE03-4D1A-9EDE-80E01C81F9B8": "Annoying distractions blocker",
}

if subprocess.run(["pgrep", "-x", "brave"], capture_output=True).returncode == 0:
    sys.exit("Brave está abierto: ciérralo primero (se guardaría encima).")
state = Path.home() / ".config/BraveSoftware/Brave-Browser/Local State"
backup = state.with_name(f"Local State.bak-{time.strftime('%Y%m%d-%H%M%S')}")
shutil.copy2(state, backup)
data = json.loads(state.read_text(encoding="utf-8"))
filters = data.setdefault("brave", {}).setdefault("ad_block", {}).setdefault("regional_filters", {})
for uuid, title in LISTS.items():
    filters[uuid] = {"enabled": True}
    print(f"Activada: {title}")
state.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
print(f"Respaldo: {backup.name}")
