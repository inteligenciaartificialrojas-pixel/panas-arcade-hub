#!/usr/bin/env python3
"""Deja listos para los celulares los juegos nativos de la Fase 4 (sin contraseña: solo toca ~/).

- Armagetron Advanced: español, jugadores Oso/Ardilla/Raton/Burro con sus colores y una tecla
  por jugador (deben coincidir con ARMAGETRON_BINDS de server.py).
- Frozen Bubble: el Oso a la izquierda con las flechas, la Ardilla a la derecha con x/v/c/d
  (FROZENBUBBLE_BINDS de server.py).
- Hedgewars: español, pantalla completa, colores de los 4 animales y equipos Osos, Ardillas,
  Ratones y Burros listos para elegir.

Ejecutar con los tres juegos cerrados. Cada archivo cambiado queda respaldado como *.bak-AAAAMMDD-HHMM.
"""
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

HOME = Path.home()
STAMP = time.strftime("%Y%m%d-%H%M")

# (nombre, color, sombrero de Hedgewars, tumba, fuerte, erizos)
ANIMALES = [
    ("Oso", "#3b82f6", "Osos", "zoo_Beaver", "Grave", "Castle",
     ["Bruno", "Panda", "Polar", "Teddy", "Miel", "Peluche", "Abrazos", "Pardo"]),
    ("Ardilla", "#ef4444", "Ardillas", "zoo_Bunny", "Flower", "Flowerhog",
     ["Nuez", "Bellota", "Chispa", "Avellana", "Canela", "Saltarina", "Colita", "Pipa"]),
    ("Raton", "#22c55e", "Ratones", "mickey_ears", "Cherry", "Cake",
     ["Queso", "Bigotes", "Perez", "Migaja", "Chiquito", "Rabito", "Gruyere", "Tito"]),
    ("Burro", "#eab308", "Burros", "zoo_Deer", "Clover", "Snail",
     ["Platero", "Orejas", "Terco", "Rebuzno", "Paja", "Zanahoria", "Trote", "Pancho"]),
]

# Teclas SDL 1.2 de Armagetron: (girar izquierda, girar derecha, frenar) por jugador
# J1 flechas · J2 a/d/s · J3 j/l/k · J4 v/m/b (ninguna choca con las teclas globales f, n, p, Tab)
ARMAGETRON_KEYS = {1: (276, 275, 274), 2: (97, 100, 115), 3: (106, 108, 107), 4: (118, 109, 98)}


def backup(path: Path):
    if path.exists():
        shutil.copy2(path, path.with_name(path.name + ".bak-" + STAMP))


def running(names: set) -> bool:
    """¿Hay un proceso cuyo programa (o el script que ejecuta perl/sh) se llama así?
    Solo mira los dos primeros argumentos: un «bash -c '… hedgewars …'» no cuenta."""
    for proc in Path("/proc").iterdir():
        if not proc.name.isdigit():
            continue
        try:
            argv = (proc / "cmdline").read_bytes().split(b"\0")
        except OSError:
            continue
        if any(Path(a.decode(errors="ignore")).name in names for a in argv[:2] if a):
            return True
    return False


def set_cfg_line(text: str, key: str, value: str) -> str:
    """Armagetron: cambia «KEY valor» (con o sin sangría) o lo agrega al final."""
    pat = re.compile(rf"^(\s*){re.escape(key)}\s.*$", re.M)
    if pat.search(text):
        return pat.sub(lambda m: f"{m.group(1)}{key} {value}", text, count=1)
    return text.rstrip("\n") + f"\n{key} {value}\n"


def armagetron():
    cfg = HOME / ".armagetronad/var/user.cfg"
    if not cfg.exists():
        print("Armagetron: falta user.cfg (ábrelo una vez y ciérralo)")
        return
    backup(cfg)
    text = cfg.read_text(encoding="latin-1")
    # Fuera todas las teclas de los jugadores 1-4 (incluye Enter = chat y la cámara del teclado numérico)
    text = re.sub(r"^\s*KEYBOARD\s+\d+\s+PLAYER_BIND\s+\S+\s+[1-4]\s*\n", "", text, flags=re.M)
    text = set_cfg_line(text, "LANGUAGE_FIRST", "Spanish")
    text = set_cfg_line(text, "LANGUAGE_SECOND", "American English")
    for i, (name, color, *_rest) in enumerate(ANIMALES, start=1):
        text = set_cfg_line(text, f"PLAYER_{i}", name)
        r, g, b = (round(int(color[k:k + 2], 16) / 17) for k in (1, 3, 5))  # escala 0-15
        text = set_cfg_line(text, f"COLOR_R_{i}", str(r))
        text = set_cfg_line(text, f"COLOR_G_{i}", str(g))
        text = set_cfg_line(text, f"COLOR_B_{i}", str(b))
    text = set_cfg_line(text, "SP_TEAM_MAX_PLAYERS", "1")  # todos contra todos (no Oso y Ardilla en un equipo)
    text = set_cfg_line(text, "VIEWPORT_CONF", "5")  # el lanzador lo ajusta a los celulares conectados
    for i in range(1, 5):
        text = set_cfg_line(text, f"VIEWPORT_TO_PLAYER_{i}", str(i - 1))
    binds = ["# Centro Multimedia: una tecla por jugador para los celulares"]
    for p, (left, right, brake) in ARMAGETRON_KEYS.items():
        binds += [f"KEYBOARD\t{left}\tPLAYER_BIND\tCYCLE_TURN_LEFT\t{p}",
                  f"KEYBOARD\t{right}\tPLAYER_BIND\tCYCLE_TURN_RIGHT\t{p}",
                  f"KEYBOARD\t{brake}\tPLAYER_BIND\tCYCLE_BRAKE\t{p}"]
    text = text.rstrip("\n") + "\n" + "\n".join(binds) + "\n"
    cfg.write_text(text, encoding="latin-1")
    print("Armagetron: español, 4 jugadores con sus colores y teclas por jugador")


def frozen_bubble():
    rc = HOME / ".frozen-bubble/rc"
    if not rc.exists():
        print("Frozen Bubble: falta ~/.frozen-bubble/rc (ábrelo una vez y ciérralo)")
        return
    backup(rc)
    text = rc.read_text(encoding="utf-8")
    # p2 juega a la izquierda (el Oso, con las flechas que también mueven el menú); p1 a la derecha
    blocks = {
        "p1": "'fire' => 99,\n                    'right' => 118,\n                    'center' => 100,\n                    'left' => 120",
        "p2": "'fire' => 273,\n                    'center' => 274,\n                    'left' => 276,\n                    'right' => 275",
    }
    for who, body in blocks.items():
        text, n = re.subn(rf"('{who}' => \{{)[^}}]*(\}})", lambda m: f"{m.group(1)}\n                    {body}\n                  {m.group(2)}", text)
        if n != 1:
            print(f"Frozen Bubble: no encontré las teclas de {who}; no se cambió nada")
            return
    rc.write_text(text, encoding="utf-8")
    print("Frozen Bubble: Oso a la izquierda (flechas), Ardilla a la derecha (x v c d)")


def ini_set(lines: list, section: str, key: str, value: str) -> list:
    """Hedgewars (QSettings INI): cambia o agrega key=value dentro de [section]."""
    out, in_sec, done, seen = [], False, False, False
    for line in lines:
        s = line.strip()
        if s.startswith("[") and s.endswith("]"):
            if in_sec and not done:
                out.append(f"{key}={value}")
                done = True
            in_sec = s == f"[{section}]"
            seen = seen or in_sec
        elif in_sec and s.split("=", 1)[0] == key:
            line, done = f"{key}={value}", True
        out.append(line)
    if in_sec and not done:
        out.append(f"{key}={value}")
    elif not seen:
        out += ["", f"[{section}]", f"{key}={value}"]
    return out


def hedgewars():
    base = HOME / ".hedgewars"
    ini = base / "settings.ini"
    if not ini.exists():
        print("Hedgewars: falta settings.ini (ábrelo una vez y ciérralo)")
        return
    backup(ini)
    lines = ini.read_text(encoding="utf-8").splitlines()
    for sec, key, val in [("frontend", "fullscreen", "true"), ("frontend", "firstLaunch", "false"),
                          ("video", "fullscreen", "true"), ("video", "fullscreenResolution", "1366x768"),
                          ("misc", "locale", "es"), ("fps", "show", "false")]:
        lines = ini_set(lines, sec, key, val)
    for i, (_n, color, *_r) in enumerate(ANIMALES):
        lines = ini_set(lines, "colors", f"color{i}", color)
    ini.write_text("\n".join(lines) + "\n", encoding="utf-8")

    teams = base / "Teams"
    teams.mkdir(exist_ok=True)
    # Los equipos de prueba que crea el primer arranque se guardan aparte (los de la computadora se quedan)
    extra = [p for p in teams.glob("*.hwt") if p.name == "Team 1.hwt" or p.name.startswith("Guest")]
    if extra:
        old = base / f"Teams.bak-{STAMP}"
        old.mkdir(exist_ok=True)
        for p in extra:
            shutil.move(str(p), old / p.name)
    for _name, _color, team, hat, grave, fort, hogs in ANIMALES:
        parts = ["[Team]", f"Name={team}", "Difficulty=0", f"Grave={grave}", f"Fort={fort}",
                 "Voicepack=Default_es", "Flag=colombia", ""]
        for k, hog in enumerate(hogs):
            parts += [f"[Hedgehog{k}]", f"Name={hog}", f"Hat={hat}", ""]
        (teams / f"{team}.hwt").write_text("\n".join(parts), encoding="utf-8")
    print("Hedgewars: español, pantalla completa y equipos Osos, Ardillas, Ratones y Burros")


def main():
    busy = [n for n, names in (("Armagetron", {"armagetronad", "armagetronad.real"}),
                               ("Hedgewars", {"hedgewars", "hwengine"}),
                               ("Frozen Bubble", {"frozen-bubble"})) if running(names)]
    if busy:
        print("Cierra primero: " + ", ".join(busy))
        sys.exit(1)
    armagetron()
    frozen_bubble()
    hedgewars()


if __name__ == "__main__":
    main()
