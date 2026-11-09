#!/usr/bin/env python3
"""Configura SuperTuxKart para el MacBook Air (Intel HD 6000) y los mandos virtuales del hub.
SuperTuxKart debe estar cerrado (reescribe sus archivos al salir).
Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/configurar-stk.py

Mando (celular -> mando Xbox virtual -> STK):
  ACELERAR = A (también «elegir» en menús) · FRENAR = B (también «volver») · OBJETO = X
  NITRO = Y · DERRAPE = RB · RESCATE = LB · PAUSA = START · dirección = joystick/cruceta
"""
import re
import shutil
import time
from pathlib import Path

CFG = Path.home() / ".config/supertuxkart/config-0.10"
stamp = time.strftime("%Y%m%d-%H%M%S")

# --- Gráficos: calidad baja y fluida (cada clave existe en config.xml de STK 1.4)
GRAPHICS = {
    "fullscreen": "true",
    "real_width": "1366", "real_height": "768",
    "max_fps": "60",
    "enable_dynamic_lights": "false",          # canal de render clásico: mucho más rápido en GPUs viejas
    "enable_high_definition_textures": "2",    # desactivadas (elegido por el usuario)
    "max_texture_size": "512",
    "enable_glow": "false", "enable_bloom": "false", "enable_dof": "false",
    "light_scatter": "false", "motionblur_enabled": "false", "mlaa": "false", "ssao": "false",
    "shadows_resolution": "0",
    "anisotropic": "0",
    "geometry_level": "2",                     # menos detalles en las pistas
    "particles-effecs": "1",                   # solo partículas importantes
}

config = CFG / "config.xml"
shutil.copy2(config, config.with_name(f"config.xml.bak-{stamp}"))
text = config.read_text(encoding="utf-8")
for key, value in GRAPHICS.items():
    text, n = re.subn(rf'(\s{re.escape(key)}=")[^"]*(")', rf"\g<1>{value}\g<2>", text)
    print(f"{'OK  ' if n else 'FALTA'} {key} = {value}")
config.write_text(text, encoding="utf-8")

# --- Mandos: perfil propio para «Xbox 360 Controller» (los 4 mandos virtuales del hub)
GAMEPAD = """<gamepad name ="Xbox 360 Controller" deadzone="4096" desensitize="0" auto-center="20" force-feedback="0" enabled="true" configName="">
     <action name="steerLeft" event="2" id="0" direction="0" range="0" />
    <action name="steerRight" event="2" id="0" direction="1" range="0" />
    <action name="accel" event="3" id="0" />
    <action name="brake" event="3" id="1" />
    <action name="nitro" event="3" id="3" />
    <action name="drift" event="3" id="5" />
    <action name="rescue" event="3" id="4" />
    <action name="fire" event="3" id="2" />
    <action name="lookBack" event="3" id="9" />
    <action name="pauserace" event="3" id="7" />
    <action name="menuUp" event="2" id="1" direction="0" range="0" />
    <action name="menuDown" event="2" id="1" direction="1" range="0" />
    <action name="menuLeft" event="2" id="0" direction="0" range="0" />
    <action name="menuRight" event="2" id="0" direction="1" range="0" />
    <action name="menuSelect" event="3" id="0" />
    <action name="menuCancel" event="3" id="1" />
</gamepad>"""

inp = CFG / "input.xml"
shutil.copy2(inp, inp.with_name(f"input.xml.bak-{stamp}"))
text = inp.read_text(encoding="utf-8")
text, n = re.subn(r'<gamepad name ="Xbox 360 Controller".*?</gamepad>', GAMEPAD, text, flags=re.S)
if not n:
    text = text.replace("</input>", GAMEPAD + "\n\n</input>")
inp.write_text(text, encoding="utf-8")
print("Mandos: perfil «Xbox 360 Controller» escrito")
