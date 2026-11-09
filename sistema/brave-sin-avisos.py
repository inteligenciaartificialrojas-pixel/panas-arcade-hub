#!/usr/bin/env python3
"""Brave del Centro Multimedia: los sitios no pueden pedir permiso para notificaciones
(el aviso le roba el foco al juego o al control remoto). Brave debe estar cerrado.
Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/brave-sin-avisos.py"""
import json
import shutil
import time
from pathlib import Path

prefs = Path.home() / ".config/BraveSoftware/Brave-Browser/Default/Preferences"
backup = prefs.with_name(f"Preferences.bak-{time.strftime('%Y%m%d-%H%M%S')}")
shutil.copy2(prefs, backup)
data = json.loads(prefs.read_text(encoding="utf-8"))
values = data.setdefault("profile", {}).setdefault("default_content_setting_values", {})
values["notifications"] = 2  # 2 = bloquear sin preguntar
prefs.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
print(f"Notificaciones bloqueadas. Respaldo: {backup.name}")
