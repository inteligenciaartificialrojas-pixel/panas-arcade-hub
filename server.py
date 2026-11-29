#!/usr/bin/env python3
"""Centro Multimedia — servidor del hub y de los mandos (celulares) del MacBook Air.

- HTTP en el puerto 19870: hub (index.html, solo local), mando (mando.html), juego (shooter4p.html).
- WebSocket /ws: mandos (role=pad, requieren PIN) y juego Cyber Arena (role=game, solo local).
- Convierte la entrada de los celulares en teclas/ratón X11 (XTest) según el juego que está en pantalla.
"""
import base64
import ctypes
import hashlib
import io
import json
import logging
import os
import re
import secrets
import shutil
import signal
import socket
from collections import deque
import struct
import subprocess
import sys
import threading
import time
import unicodedata
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BASE_DIR = Path(__file__).resolve().parent
VENDOR_DIR = BASE_DIR / "vendor"
if VENDOR_DIR.exists():
    sys.path.insert(0, str(VENDOR_DIR))

HOME = Path.home()
PORT = 19870
CONFIG_DIR = HOME / ".config" / "centro-multimedia"

logging.basicConfig(
    level=logging.DEBUG if os.environ.get("HUB_DEBUG") else logging.INFO,
    format="%(levelname)s %(message)s",
    stream=sys.stdout,
)
LOG = logging.getLogger("hub")

# =====================================================================
# PIN de emparejamiento de los mandos (se guarda para no re-escanear tras reiniciar)
# =====================================================================
def load_or_create_pin() -> str:
    pin_file = CONFIG_DIR / "pin"
    try:
        pin = pin_file.read_text().strip()
        if len(pin) == 4 and pin.isdigit():
            return pin
    except OSError:
        pass
    pin = f"{secrets.randbelow(10000):04d}"
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        pin_file.write_text(pin + "\n")
        os.chmod(pin_file, 0o600)
    except OSError:
        LOG.warning("No se pudo guardar el PIN en %s", pin_file)
    return pin


PIN = load_or_create_pin()
AUTH_LOCK = threading.Lock()
AUTH_FAILS = {}  # ip -> [fallos, primer_fallo_ts]
AUTH_MAX_FAILS = 8
AUTH_WINDOW = 60.0


def auth_blocked_for(ip: str) -> float:
    with AUTH_LOCK:
        fails, first = AUTH_FAILS.get(ip, (0, 0.0))
        if fails >= AUTH_MAX_FAILS and time.time() - first < AUTH_WINDOW:
            return AUTH_WINDOW - (time.time() - first)
        return 0.0


def check_pin(ip: str, pin: str) -> bool:
    if ip == "127.0.0.1":
        return True
    if auth_blocked_for(ip):
        return False
    ok = secrets.compare_digest(str(pin or ""), PIN)
    with AUTH_LOCK:
        if ok:
            AUTH_FAILS.pop(ip, None)
        else:
            fails, first = AUTH_FAILS.get(ip, (0, time.time()))
            if time.time() - first >= AUTH_WINDOW:
                fails, first = 0, time.time()
            AUTH_FAILS[ip] = (fails + 1, first)
            LOG.warning("PIN incorrecto desde %s (%d intentos)", ip, fails + 1)
    return ok


# =====================================================================
# X11: teclas, ratón relativo, botones del ratón y "toque" de inactividad
# =====================================================================
X11_LOCK = threading.Lock()
X11_DISPLAY = None
X11_LIB = None
XTST_LIB = None
KEYCODE_CACHE = {}
MOUSE_REM = [0.0, 0.0]
LAST_IDLE_POKE = [0.0]
_X_ERROR_HANDLER = None  # referencia viva al callback de errores de X

ALLOWED_KEYS = {
    "Up", "Down", "Left", "Right",
    "w", "a", "s", "d",
    "i", "j", "k", "l",
    "t", "f", "g", "h",
    "space", "Return", "Escape", "Tab",
    "Shift_L", "Shift_R", "Control_L", "Control_R",
    "z", "x", "c", "v", "b", "n", "m",
    "q", "e", "r", "y", "u", "o", "p",
    "1", "2", "3", "4", "5", "6", "7", "8", "9", "0",
    "comma", "period", "slash", "semicolon", "apostrophe",
    "bracketleft", "bracketright", "minus", "equal",
    "Prior", "Next", "Delete", "End",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
    "KP_Up", "KP_Down", "KP_Left", "KP_Right", "KP_Begin",
    "KP_Insert", "KP_Delete", "KP_Enter", "KP_Add", "KP_Subtract", "KP_Multiply", "KP_Divide",
    "KP_0", "KP_1", "KP_2", "KP_3", "KP_4", "KP_5", "KP_6", "KP_7", "KP_8", "KP_9", "KP_Decimal",
}


def _load_x11_libs():
    x11 = ctypes.CDLL("libX11.so.6")
    xtst = ctypes.CDLL("libXtst.so.6")
    x11.XInitThreads.restype = ctypes.c_int
    x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
    x11.XOpenDisplay.restype = ctypes.c_void_p
    x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
    x11.XStringToKeysym.restype = ctypes.c_ulong
    x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
    x11.XKeysymToKeycode.restype = ctypes.c_ubyte
    x11.XFlush.argtypes = [ctypes.c_void_p]
    x11.XResetScreenSaver.argtypes = [ctypes.c_void_p]
    x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    x11.XDefaultRootWindow.restype = ctypes.c_ulong
    x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
    x11.XInternAtom.restype = ctypes.c_ulong
    x11.XGetWindowProperty.argtypes = [
        ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_long, ctypes.c_long, ctypes.c_int,
        ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int),
        ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong),
        ctypes.POINTER(ctypes.POINTER(ctypes.c_ubyte)),
    ]
    x11.XGetWindowProperty.restype = ctypes.c_int
    x11.XFree.argtypes = [ctypes.c_void_p]

    xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
    xtst.XTestFakeKeyEvent.restype = ctypes.c_int
    xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
    xtst.XTestFakeButtonEvent.restype = ctypes.c_int
    xtst.XTestFakeRelativeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
    xtst.XTestFakeRelativeMotionEvent.restype = ctypes.c_int

    # Un error de X (p.ej. ventana cerrada mientras se lee) no debe matar el servidor
    global _X_ERROR_HANDLER
    handler_type = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)
    _X_ERROR_HANDLER = handler_type(lambda _d, _e: 0)
    x11.XSetErrorHandler.argtypes = [handler_type]
    x11.XSetErrorHandler(_X_ERROR_HANDLER)
    return x11, xtst


try:
    os.environ.setdefault("DISPLAY", ":0")
    X11_LIB, XTST_LIB = _load_x11_libs()
    X11_LIB.XInitThreads()
except OSError:
    LOG.error("No se pudieron cargar libX11/libXtst: no habrá teclas virtuales")


def init_x11():
    """Abre la conexión X11 de inyección (se reintenta sola si el escritorio aún no existe)."""
    global X11_DISPLAY
    if X11_LIB is None:
        return
    disp = X11_LIB.XOpenDisplay(None)
    if not disp:
        return
    X11_DISPLAY = disp
    for k in ALLOWED_KEYS:
        ks = X11_LIB.XStringToKeysym(k.encode("ascii"))
        if ks:
            kc = X11_LIB.XKeysymToKeycode(disp, ks)
            if kc:
                KEYCODE_CACHE[k] = int(kc)
    LOG.info("Conectado a X11 (%d teclas disponibles)", len(KEYCODE_CACHE))


def raw_x11_key(key_name: str, is_down: bool):
    if key_name not in ALLOWED_KEYS:
        return
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        kc = KEYCODE_CACHE.get(key_name)
        if X11_DISPLAY and kc:
            XTST_LIB.XTestFakeKeyEvent(X11_DISPLAY, kc, 1 if is_down else 0, 0)
            X11_LIB.XFlush(X11_DISPLAY)
    LOG.debug("tecla %s %s", key_name, "abajo" if is_down else "arriba")


def raw_x11_mouse_btn(button: int, is_down: bool):
    if button not in (1, 2, 3, 4, 5):
        return
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        if X11_DISPLAY:
            XTST_LIB.XTestFakeButtonEvent(X11_DISPLAY, int(button), 1 if is_down else 0, 0)
            X11_LIB.XFlush(X11_DISPLAY)


def click_x11_mouse_btn(button: int):
    raw_x11_mouse_btn(button, True)
    raw_x11_mouse_btn(button, False)


def move_x11_mouse_rel(dx: float, dy: float):
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        if not X11_DISPLAY:
            return
        MOUSE_REM[0] += dx
        MOUSE_REM[1] += dy
        ix = int(MOUSE_REM[0])
        iy = int(MOUSE_REM[1])
        if ix != 0 or iy != 0:
            MOUSE_REM[0] -= ix
            MOUSE_REM[1] -= iy
            XTST_LIB.XTestFakeRelativeMotionEvent(X11_DISPLAY, ix, iy, 0)
            X11_LIB.XFlush(X11_DISPLAY)


def poke_idle():
    """Evita que la pantalla se apague o el Mac se suspenda mientras se juega solo con los celulares.
    Un movimiento de ratón de 1 px ida y vuelta cuenta como actividad para todos los temporizadores."""
    now = time.time()
    LAST_INPUT[0] = now
    if now - LAST_IDLE_POKE[0] < 20:
        return
    LAST_IDLE_POKE[0] = now
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        if X11_DISPLAY:
            X11_LIB.XResetScreenSaver(X11_DISPLAY)
            XTST_LIB.XTestFakeRelativeMotionEvent(X11_DISPLAY, 1, 0, 0)
            XTST_LIB.XTestFakeRelativeMotionEvent(X11_DISPLAY, -1, 0, 0)
            X11_LIB.XFlush(X11_DISPLAY)


LAST_INPUT = [0.0]  # último uso de un celular (para saber si el hub está en reposo)


# Pulsos cortos de tecla (giros de OpenArena J2-J4 al deslizar la mira) con un solo hilo
PULSE_LOCK = threading.Lock()
PULSES = {}  # tecla -> instante de soltar
PULSE_EVT = threading.Event()  # hay pulsos pendientes (sin pulsos el hilo duerme: 0 % de CPU en reposo)


def pulse_key(key: str, duration: float = 0.06):
    with PULSE_LOCK:
        already = key in PULSES
        PULSES[key] = time.time() + duration
        PULSE_EVT.set()
    if not already:
        raw_x11_key(key, True)


def pulse_key_more(key: str, secs: float, cap: float = 0.3):
    """Alarga el pulso de una tecla en `secs` (mirar arriba/abajo proporcional a lo que se deslizó el dedo)."""
    now = time.time()
    with PULSE_LOCK:
        already = key in PULSES
        end = max(PULSES.get(key, now), now) + max(0.02, secs)
        PULSES[key] = min(end, now + cap)
        PULSE_EVT.set()
    if not already:
        raw_x11_key(key, True)


LOOK_KEY_DIV = 1100.0  # unidades del dedo por segundo de tecla (≈ lo que mira el Oso con el ratón)


def look_keys_for_aim(binds, dx: float, dy: float):
    """Teclas de giro y de mirar arriba/abajo para quien mira con teclas (OpenArena J2-J4).
    Devuelve [(tecla, segundos o None = pulso corto de siempre)]."""
    out = []
    if not binds:
        return out
    if abs(dx) > 1.2 and binds.get("turnL"):
        out.append((binds["turnL"] if dx < 0 else binds["turnR"], None))
    if abs(dy) > 1.2 and binds.get("lookU"):
        out.append((binds["lookD"] if dy > 0 else binds["lookU"], abs(dy) / LOOK_KEY_DIV))
    return out


def _pulse_loop():
    while True:
        PULSE_EVT.wait()
        time.sleep(0.015)
        now = time.time()
        with PULSE_LOCK:
            expired = [k for k, t in PULSES.items() if t <= now]
            for k in expired:
                PULSES.pop(k, None)
            if not PULSES:
                PULSE_EVT.clear()
        if expired:
            held = keys_held_by_clients()
            for k in expired:
                if k not in held:
                    raw_x11_key(k, False)


# Girar la cabeza con el joystick o inclinando el celular (rx de -1 a 1), sin depender del pulso:
#  - Si el juego mira con el ratón (Krunker/Deadshot/Shell Shockers y OpenArena del Oso), se mueve el
#    ratón a velocidad constante: rx = 0.3 gira despacio, rx = 1 gira rápido.
#  - Si mira con teclas (OpenArena J2-J4), la tecla se pulsa a ratos (PWM): con rx = 0.4 está apretada
#    el 40 % del tiempo, así el giro también es suave y proporcional.
TURN_LOCK = threading.Lock()
TURN = {}             # cid -> {"rx": float, "phase": float}
TURN_PROFILES = ("fps1p", "openarena4p")
MOUSE_TURN_PX = 820   # píxeles por segundo con rx = 1
TURN_PWM_PERIOD = 0.12
TURN_EVT = threading.Event()  # alguien está girando (si nadie gira, el hilo de giros duerme)


def set_turn(cid: str, rx: float):
    rx = max(-1.0, min(1.0, float(rx)))
    with TURN_LOCK:
        if abs(rx) < 0.08:
            TURN.pop(cid, None)
        else:
            TURN.setdefault(cid, {"rx": 0.0, "phase": 0.0})["rx"] = rx
            TURN_EVT.set()


def mouse_look(profile: str, slot: int) -> bool:
    return slot == 1 and profile in ("fps1p", "openarena4p")


def _turn_loop():
    last = time.time()
    while True:
        if not TURN_EVT.is_set():
            TURN_EVT.wait()
            last = time.time()
        time.sleep(0.016)
        now = time.time()
        dt = min(0.05, now - last)
        last = now
        with TURN_LOCK:
            items = [(k, dict(v)) for k, v in TURN.items()]
            if not TURN:
                TURN_EVT.clear()
        for cid, tv in items:
            with STATE_LOCK:
                c = CLIENTS.get(cid)
                slot = c["slot"] if c else 0
            if not slot:
                set_turn(cid, 0.0)
                continue
            profile = get_effective_profile(cid)
            rx = tv["rx"]
            if profile == "cyberarena4p" or profile.startswith("gamepad"):
                continue  # esos reciben rx directamente
            if mouse_look(profile, slot):
                move_x11_mouse_rel(rx * MOUSE_TURN_PX * dt, 0)
                continue
            binds = get_binds_for_profile(profile, slot)
            key = binds.get("turnL" if rx < 0 else "turnR") if binds else None
            if not key:
                continue
            phase = (tv["phase"] + dt / TURN_PWM_PERIOD) % 1.0
            with TURN_LOCK:
                if cid in TURN:
                    TURN[cid]["phase"] = phase
            if phase < min(1.0, abs(rx) * 1.15):
                pulse_key(key, 0.035)


# =====================================================================
# Mandos virtuales tipo Xbox (uinput + python3-evdev): uno por jugador
# =====================================================================
try:
    from evdev import AbsInfo, UInput, ecodes as EC
except ImportError:  # sin python3-evdev: el hub funciona igual, solo sin mandos virtuales
    UInput = None

VPADS = {}            # slot -> UInput
VPAD_LOCK = threading.Lock()
VPAD_BUTTONS = {}     # slot -> botones pulsados (para soltarlos al salir)
AXIS_MAX = 32767


def init_vpads():
    """Crea 4 mandos Xbox 360 virtuales (los juegos los ven como mandos reales)."""
    if UInput is None:
        LOG.info("python3-evdev no está instalado: sin mandos virtuales")
        return
    stick = AbsInfo(value=0, min=-AXIS_MAX - 1, max=AXIS_MAX, fuzz=16, flat=128, resolution=0)
    trigger = AbsInfo(value=0, min=0, max=255, fuzz=0, flat=0, resolution=0)
    hat = AbsInfo(value=0, min=-1, max=1, fuzz=0, flat=0, resolution=0)
    caps = {
        EC.EV_KEY: [EC.BTN_SOUTH, EC.BTN_EAST, EC.BTN_NORTH, EC.BTN_WEST, EC.BTN_TL, EC.BTN_TR,
                    EC.BTN_SELECT, EC.BTN_START, EC.BTN_MODE, EC.BTN_THUMBL, EC.BTN_THUMBR],
        EC.EV_ABS: [(EC.ABS_X, stick), (EC.ABS_Y, stick), (EC.ABS_RX, stick), (EC.ABS_RY, stick),
                    (EC.ABS_Z, trigger), (EC.ABS_RZ, trigger), (EC.ABS_HAT0X, hat), (EC.ABS_HAT0Y, hat)],
    }
    for slot in (1, 2, 3, 4):
        try:
            VPADS[slot] = UInput(caps, name=f"Centro Multimedia Mando J{slot}", vendor=0x045E,
                                 product=0x028E, version=0x0110, bustype=EC.BUS_USB)
            VPAD_BUTTONS[slot] = set()
        except Exception as exc:  # sin permiso sobre /dev/uinput, módulo sin cargar…
            LOG.warning("No se pudo crear el mando virtual J%d: %s", slot, exc)
            break
    if VPADS:
        LOG.info("Mandos virtuales tipo Xbox listos: J%s", ", J".join(str(s) for s in sorted(VPADS)))


def vpad_axes(slot: int, lx: float, ly: float, rx: float = 0.0, ry: float = 0.0):
    pad = VPADS.get(slot)
    if not pad:
        return
    def ax(v):
        return int(max(-1.0, min(1.0, v)) * AXIS_MAX)
    with VPAD_LOCK:
        pad.write(EC.EV_ABS, EC.ABS_X, ax(lx))
        pad.write(EC.EV_ABS, EC.ABS_Y, ax(ly))
        pad.write(EC.EV_ABS, EC.ABS_RX, ax(rx))
        pad.write(EC.EV_ABS, EC.ABS_RY, ax(ry))
        # La cruceta también va al «hat» (los menús de muchos juegos la usan)
        pad.write(EC.EV_ABS, EC.ABS_HAT0X, -1 if lx < -0.5 else 1 if lx > 0.5 else 0)
        pad.write(EC.EV_ABS, EC.ABS_HAT0Y, -1 if ly < -0.5 else 1 if ly > 0.5 else 0)
        pad.syn()


def vpad_button(slot: int, code: int, down: bool):
    pad = VPADS.get(slot)
    if not pad:
        return
    with VPAD_LOCK:
        if code in (EC.ABS_Z, EC.ABS_RZ):  # gatillos analógicos usados como botón
            pad.write(EC.EV_ABS, code, 255 if down else 0)
        else:
            pad.write(EC.EV_KEY, code, 1 if down else 0)
        pad.syn()
        held = VPAD_BUTTONS.setdefault(slot, set())
        (held.add if down else held.discard)(code)


def vpad_release(slot: int):
    if slot not in VPADS:
        return
    for code in list(VPAD_BUTTONS.get(slot, ())):
        vpad_button(slot, code, False)
    vpad_axes(slot, 0, 0, 0, 0)


def gamepad_maps():
    """Botones del celular -> botones del mando Xbox, por juego."""
    if UInput is None:
        return {}
    # Numeración de mando Xbox (como el driver xpad): BTN_A=0x130, BTN_B=0x131, BTN_X=0x133, BTN_Y=0x134
    return {
        # BombSquad: A saltar, X golpe, B bomba, Y agarrar
        "gamepad_bs": {"jump": EC.BTN_A, "fire": EC.BTN_X, "weapon": EC.BTN_B,
                       "zoom": EC.BTN_Y, "start": EC.BTN_START, "select": EC.BTN_SELECT},
        # SuperTuxKart (perfil escrito por sistema/supertuxkart/configurar-stk.py):
        # ACELERAR=A (y elegir), FRENAR=B (y volver), OBJETO=X, NITRO=Y, DERRAPE=RB, RESCATE=LB, PAUSA=START
        "gamepad_stk": {"jump": EC.BTN_A, "crouch": EC.BTN_B, "fire": EC.BTN_X,
                        "weapon": EC.BTN_Y, "zoom": EC.BTN_TR, "reload": EC.BTN_TL,
                        "start": EC.BTN_START, "select": EC.BTN_START},
    }


# =====================================================================
# Mapas de controles por juego y por jugador
# =====================================================================
# OpenArena 4J: 36 teclas sin choques; deben coincidir con ~/.local/opt/spearmint/baseoa/autoexec.cfg
# lookU/lookD = mirar arriba/abajo (sistema/openarena/autoexec.cfg: +lookup/+2lookup…); el Oso también mira con el ratón
QUAKE4_BINDS = {
    1: {"up": "w", "down": "s", "left": "a", "right": "d", "turnL": "Left", "turnR": "Right", "lookU": "Up", "lookD": "Down", "fire": "e", "jump": "space", "weapon": "q", "crouch": "z", "zoom": "Shift_L", "reload": "q"},
    2: {"up": "i", "down": "k", "left": "j", "right": "l", "turnL": "u", "turnR": "o", "lookU": "1", "lookD": "2", "fire": "p", "jump": "m", "weapon": "n", "crouch": "comma", "zoom": "period", "reload": "n"},
    3: {"up": "t", "down": "g", "left": "f", "right": "h", "turnL": "r", "turnR": "y", "lookU": "3", "lookD": "4", "fire": "v", "jump": "b", "weapon": "c", "crouch": "x", "zoom": "Shift_R", "reload": "c"},
    4: {"up": "F1", "down": "F2", "left": "F3", "right": "F4", "turnL": "F5", "turnR": "F6", "lookU": "5", "lookD": "6", "fire": "F7", "jump": "F8", "weapon": "F9", "crouch": "F10", "zoom": "F11", "reload": "F9"},
}

# Gun Mayhem 2 (CrazyGames): controles de fábrica para 4 jugadores en un teclado (Bloq Num activado)
GUNMAYHEM_BINDS = {
    1: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "jump": "Up", "crouch": "Down", "fire": "z", "weapon": "x", "zoom": "x", "reload": "x"},
    2: {"up": "w", "down": "s", "left": "a", "right": "d", "jump": "w", "crouch": "s", "fire": "t", "weapon": "y", "zoom": "y", "reload": "y"},
    3: {"up": "KP_Divide", "down": "KP_8", "left": "KP_7", "right": "KP_9", "jump": "KP_Divide", "crouch": "KP_8", "fire": "KP_Multiply", "weapon": "KP_Subtract", "zoom": "KP_Subtract", "reload": "KP_Subtract"},
    4: {"up": "KP_5", "down": "KP_2", "left": "KP_1", "right": "KP_3", "jump": "KP_5", "crouch": "KP_2", "fire": "KP_0", "weapon": "KP_Decimal", "zoom": "KP_Decimal", "reload": "KP_Decimal"},
}

# Gun Mayhem 1 (CrazyGames): igual que el 2 salvo el Oso (flechas + [ dispara, ] bomba)
GUNMAYHEM1_BINDS = {**GUNMAYHEM_BINDS, 1: {**GUNMAYHEM_BINDS[1], "fire": "bracketleft", "weapon": "bracketright",
                                            "zoom": "bracketright", "reload": "bracketright"}}

# Tank Trouble: máximo 3 jugadores locales (J3 usa el ratón: desliza para apuntar, DISPARAR = clic)
TANKTROUBLE_BINDS = {
    1: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "m", "jump": "m", "weapon": "m"},
    2: {"up": "e", "down": "d", "left": "s", "right": "f", "fire": "q", "jump": "q", "weapon": "q"},
}

# Armagetron Advanced (motos de luz, hasta 4 en pantalla dividida): deben coincidir con
# sistema/juegos-nativos/configurar.py. Girar es un pulso corto: dejar el dedo no da vueltas sin parar.
ARMAGETRON_BINDS = {
    1: {"turnL": "Left", "turnR": "Right", "down": "Down", "crouch": "Down", "up": "Up"},  # flechas = menú
    2: {"turnL": "a", "turnR": "d", "down": "s", "crouch": "s"},
    3: {"turnL": "j", "turnR": "l", "down": "k", "crouch": "k"},
    4: {"turnL": "v", "turnR": "m", "down": "b", "crouch": "b"},
}

# Frozen Bubble (2 jugadores): el Oso a la izquierda con las flechas (también mueven el menú),
# la Ardilla a la derecha con x/v; LANZAR = ↑ / c, CENTRAR = ↓ / d
FROZENBUBBLE_BINDS = {
    1: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "Up", "jump": "Up", "crouch": "Down"},
    2: {"up": "c", "down": "d", "left": "x", "right": "v", "fire": "c", "jump": "c", "crouch": "d"},
}

# Hedgewars (por turnos): todos los celulares manejan al equipo que tiene el turno.
# Touchpad = ratón, toque = clic, ARMAS = clic derecho (menú de armas), PAUSA = p, CAMBIAR = Tab
HEDGEWARS_BINDS = {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "space",
                   "jump": "Return", "crouch": "BackSpace", "zoom": "Tab", "select": "p"}

# Juegos de un solo botón por jugador: cualquier botón del celular pulsa la tecla de su jugador
ONE_BUTTON_KEYS = {
    "minibattles": {1: "c", 2: "n", 3: "q", 4: "p"},
    "basketrandom": {1: "w", 2: "Up"},
}

# Juegos de navegador genéricos para 4 en un teclado (Fuego y Agua, catálogos Poki / CrazyGames)
STANDARD4_BINDS = {
    1: {"up": "w", "down": "s", "left": "a", "right": "d", "turnL": "a", "turnR": "d", "fire": "space", "jump": "w", "weapon": "q", "crouch": "s", "zoom": "e", "reload": "r"},
    2: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "turnL": "Left", "turnR": "Right", "fire": "m", "jump": "Up", "weapon": "period", "crouch": "Down", "zoom": "Shift_R", "reload": "slash"},
    3: {"up": "i", "down": "k", "left": "j", "right": "l", "turnL": "j", "turnR": "l", "fire": "u", "jump": "i", "weapon": "o", "crouch": "k", "zoom": "p", "reload": "y"},
    4: {"up": "t", "down": "g", "left": "f", "right": "h", "turnL": "f", "turnR": "h", "fire": "v", "jump": "t", "weapon": "b", "crouch": "g", "zoom": "n", "reload": "z"},
}

# Juegos online de 1 jugador (solo el J1 controla)
ARCADE1_BINDS = {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "space", "jump": "Up", "weapon": "c", "crouch": "Down", "zoom": "z", "reload": "x"}
FPS1_BINDS = {"up": "w", "down": "s", "left": "a", "right": "d", "jump": "space", "crouch": "Shift_L", "reload": "r"}  # disparar/mira = ratón, arma = rueda

# Hub y apps de cine/TV/música: todos los celulares sirven de control remoto
HUB_BINDS = {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "Return", "jump": "Return", "weapon": "Tab"}
MEDIA_BINDS = {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "space", "jump": "Return", "zoom": "f", "weapon": "m"}

# Qué perfil de controles usa cada app (por id del catálogo o detectada en la ventana activa)
APP_PROFILE = {
    "hub": "hub",
    "media": "media",
    "blocked": "blocked",
    "cyberarena4p": "cyberarena4p",
    "openarena4p": "openarena4p",
    "gunmayhem2": "gunmayhem2",
    "gunmayhem1": "gunmayhem1",
    "tanktrouble": "tanktrouble",
    "minibattles": "minibattles",
    "basketrandom": "basketrandom",
    "fireboy": "standard4p",
    "lichess": "media",              # ajedrez: touchpad = ratón, toque = clic
    # Cine, TV y música: control remoto
    "stremio": "media", "iptvnator": "media", "ytcinema": "media", "plutotv": "media",
    "vix": "media", "offline_videos": "media", "spotify": "media", "ytmusic": "media",
    # Herramientas y apps con su propio control: los celulares del hub no envían teclas
    "localsend": "blocked", "vscode": "blocked", "geany": "blocked", "terminal": "blocked", "files": "blocked",
    "bombsquad": "gamepad_bs",       # mandos virtuales (o la app «BombSquad Remote»)
    "supertuxkart": "gamepad_stk",   # mandos virtuales
    "armagetron": "armagetron",      # juegos nativos con teclas por jugador (Fase 4)
    "frozenbubble": "frozenbubble",
    "hedgewars": "hedgewars",
    "lobby": "lobby",               # sala de jugadores del hub: los botones marcan «listo»
    # Juegos propios: el celular muestra lo que el juego pide (cartón, respuestas, inclinar, lanzar…)
    "bingo": "custom", "preguntas": "custom", "esquiva": "custom", "lanza": "custom",
    "bombas": "custom", "carreras": "custom", "fiesta": "custom",
    "karaoke": "custom",             # karaoke con puntaje: micrófono y letra en el celular
    "sopa": "custom",                # batalla de sopa de letras: la sopa sale en cada celular
    "tertulia": "custom",            # tertulia en familia: juegos para conversar (preguntas, votos, tarjetas)
    "trio": "custom",                # Trío Elemental: plataformas para 3 (Oso agua, Ardilla fuego, Ratón hoja)
    "impostor": "custom",            # ¿Quién es el impostor?: palabra secreta, pistas y votos en el celular
    "pasatiempos": "custom",         # Batalla de pasatiempos: sudoku, crucigrama, palabra secreta, ¡Stop! y letras revueltas
}
# Juegos de familia sin pantalla dividida: admiten hasta 12 celulares (J5-J12 solo juegan aquí)
FAMILY_GAMES = {"bingo", "preguntas", "lanza", "karaoke", "sopa", "tertulia", "impostor", "pasatiempos"}
SCREEN_SLOTS = (1, 2, 3, 4)          # puestos de los juegos de pantalla y de los mandos de teclado/Xbox
ALL_SLOTS = tuple(range(1, 13))      # hasta 12 celulares en los juegos de familia
CUSTOM_GAMES = ["bingo", "preguntas", "esquiva", "lanza", "bombas", "carreras", "fiesta", "karaoke", "sopa", "tertulia", "trio", "impostor", "pasatiempos"]
TOOLS = {"localsend", "vscode", "geany", "terminal", "files"}  # no se cierran al abrir otro juego

# Reconocimiento de la ventana activa: texto buscado en "instancia clase título" (en minúsculas)
WINDOW_RULES = [
    ("spearmint", "openarena4p"), ("openarena", "openarena4p"),
    ("shooter4p", "cyberarena4p"), ("cyber arena", "cyberarena4p"),
    ("gun-mayhem-2", "gunmayhem2"), ("gun mayhem 2", "gunmayhem2"),
    ("gun-mayhem", "gunmayhem1"), ("gun mayhem", "gunmayhem1"),
    ("tanktrouble", "tanktrouble"), ("tank trouble", "tanktrouble"),
    ("fireboy", "fireboy"),
    ("minibattles", "minibattles"),
    ("basket-random", "basketrandom"), ("basket random", "basketrandom"),
    ("lichess", "lichess"),
    ("bombsquad", "bombsquad"), ("ballistica", "bombsquad"),
    ("supertuxkart", "supertuxkart"),
    ("armagetron", "armagetron"), ("frozen-bubble", "frozenbubble"),
    ("hedgewars", "hedgewars"), ("hwengine", "hedgewars"),
    # Juegos propios del hub (127.0.0.1__<archivo>.html): reciben a los celulares por WebSocket
    ("bingo.html", "bingo"), ("preguntas.html", "preguntas"), ("esquiva.html", "esquiva"),
    ("lanza.html", "lanza"), ("bombas.html", "bombas"), ("carreras.html", "carreras"),
    ("fiesta.html", "fiesta"), ("karaoke.html", "karaoke"), ("sopa.html", "sopa"),
    ("tertulia.html", "tertulia"), ("trio.html", "trio"), ("impostor.html", "impostor"), ("pasatiempos.html", "pasatiempos"),
    ("youtube", "media"), ("stremio", "media"), ("pluto", "media"), ("vix", "media"),
    ("spotify", "media"), ("iptvnator", "media"), ("mpv", "media"),
    ("127.0.0.1", "hub"),
]


# =====================================================================
# Estado compartido
# =====================================================================
STATE_LOCK = threading.Lock()
CLIENTS = {}          # cid -> {"slot", "ts", "ws", "stick_keys", "btn_keys", "mbtns", "mode_override", "ip"}
GAME_CLIENTS = set()  # WebSocket de shooter4p.html
GAME_APPS = {}        # WebSocket del juego -> app (para no mandarle J5-J12 a los juegos de 4)
GAME_FOCUSED = False
CURRENT_APP = "hub"   # último lanzado desde el hub (respaldo si no se puede leer la ventana activa)
ACTIVE = {"app": None, "wm": "", "ts": 0.0}  # detectado en la ventana activa
LAUNCH = {"app": None, "ts": 0.0}             # último lanzamiento desde el hub
LAUNCH_GRACE = 10.0                           # segundos que se tarda en abrir la ventana
LOBBY = {"active": False, "app": None, "ready": set(), "start": False, "cancel": False, "ts": 0.0}
LOBBY_TTL = 600.0                             # la sala se cierra sola a los 10 min
SPEARMINT_CACHE = {"ts": 0.0, "running": False}
STALE_SECONDS = 45
SLEEP_HOLD = 15 * 60   # un celular que avisó que se bloqueó (pantalla apagada) conserva su jugador 15 min


def keys_held_by_clients() -> set:
    with STATE_LOCK:
        held = set()
        for c in CLIENTS.values():
            held |= c["stick_keys"] | c["btn_keys"]
        return held


def is_spearmint_running() -> bool:
    now = time.time()
    if now - SPEARMINT_CACHE["ts"] < 1.5:
        return SPEARMINT_CACHE["running"]
    SPEARMINT_CACHE["ts"] = now
    try:
        res = subprocess.run(["pgrep", "-f", "spearmint_x86_64"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        SPEARMINT_CACHE["running"] = (res.returncode == 0)
    except Exception:
        SPEARMINT_CACHE["running"] = False
    return SPEARMINT_CACHE["running"]


# =====================================================================
# Detección de la ventana activa (conexión X11 propia, en su propio hilo)
# =====================================================================
class ActiveWindowWatcher(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="ventana-activa")
        self.disp = None
        self.atoms = {}

    def _connect(self):
        if X11_LIB is None:
            return False
        self.disp = X11_LIB.XOpenDisplay(None)
        if not self.disp:
            return False
        self.root = X11_LIB.XDefaultRootWindow(self.disp)
        for name in ("_NET_ACTIVE_WINDOW", "WM_CLASS", "_NET_WM_NAME", "WM_NAME", "_NET_WM_STATE",
                     "_NET_WM_STATE_FULLSCREEN"):
            self.atoms[name] = X11_LIB.XInternAtom(self.disp, name.encode(), 0)
        self.last_fs_try = 0.0
        return True

    def is_fullscreen(self, win) -> bool:
        """Lee _NET_WM_STATE de la ventana (lista de átomos) y busca _NET_WM_STATE_FULLSCREEN."""
        actual_type = ctypes.c_ulong()
        actual_format = ctypes.c_int()
        nitems = ctypes.c_ulong()
        after = ctypes.c_ulong()
        data = ctypes.POINTER(ctypes.c_ubyte)()
        status = X11_LIB.XGetWindowProperty(
            self.disp, win, self.atoms["_NET_WM_STATE"], 0, 64, 0, 0,
            ctypes.byref(actual_type), ctypes.byref(actual_format),
            ctypes.byref(nitems), ctypes.byref(after), ctypes.byref(data))
        if status != 0 or not data:
            return False
        try:
            atoms = ctypes.cast(data, ctypes.POINTER(ctypes.c_ulong))
            return any(atoms[i] == self.atoms["_NET_WM_STATE_FULLSCREEN"] for i in range(nitems.value))
        finally:
            X11_LIB.XFree(data)

    def _prop(self, win, atom_name, fmt32=False):
        actual_type = ctypes.c_ulong()
        actual_format = ctypes.c_int()
        nitems = ctypes.c_ulong()
        after = ctypes.c_ulong()
        data = ctypes.POINTER(ctypes.c_ubyte)()
        status = X11_LIB.XGetWindowProperty(
            self.disp, win, self.atoms[atom_name], 0, 1024, 0, 0,
            ctypes.byref(actual_type), ctypes.byref(actual_format),
            ctypes.byref(nitems), ctypes.byref(after), ctypes.byref(data))
        if status != 0 or not data:
            return None
        try:
            if fmt32:
                if actual_format.value != 32 or nitems.value < 1:
                    return None
                return ctypes.cast(data, ctypes.POINTER(ctypes.c_ulong))[0]
            raw = ctypes.string_at(data, nitems.value)
            return raw.replace(b"\x00", b" ").decode("utf-8", "replace").strip()
        finally:
            X11_LIB.XFree(data)

    def read_active(self):
        win = self._prop(self.root, "_NET_ACTIVE_WINDOW", fmt32=True)
        if not win:
            return None, None, ""
        wm_class = self._prop(win, "WM_CLASS") or ""
        title = self._prop(win, "_NET_WM_NAME") or self._prop(win, "WM_NAME") or ""
        return win, wm_class, title

    def run(self):
        global CURRENT_APP
        while True:
            try:
                if self.disp is None and not self._connect():
                    time.sleep(3)
                    continue
                win, wm_class, title = self.read_active()
                app = classify_window(wm_class, title)
                if app == "hub" and win and time.time() - self.last_fs_try > 5 and not self.is_fullscreen(win):
                    self.last_fs_try = time.time()
                    make_fullscreen(win)  # el hub siempre a pantalla completa, sin barra ni panel
                if not app:
                    with STATE_LOCK:
                        if ACTIVE["app"]:
                            ACTIVE["ts"] = time.time()
                else:
                    with STATE_LOCK:
                        changed = ACTIVE["app"] != app
                        ACTIVE.update(app=app, wm=f"{wm_class} | {title}", ts=time.time())
                        # La ventana del juego recién lanzado ya salió al frente: se acaba el margen de espera
                        # (si luego se cierra, el hub vuelve a mandar al instante y no 10 s después)
                        if (LAUNCH["app"] and app not in ("hub", "blocked")
                                and APP_PROFILE.get(app, app) == APP_PROFILE.get(LAUNCH["app"], LAUNCH["app"])):
                            LAUNCH.update(app=None, ts=0.0)
                    if changed:
                        LOG.info("Ventana activa: %s (%s)", app, title[:60])
                        release_all_clients()
                        notify_pads_app()
            except Exception:
                LOG.exception("Error leyendo la ventana activa")
                time.sleep(2)
            time.sleep(0.6)


def classify_window(wm_class: str, title: str):
    """Devuelve el id de app para la ventana activa, o None si hay que ignorarla (avisos sin clase).
    Primero se mira la clase (p.ej. "www.youtube.com", fija al abrir la ventana) y luego el título
    (sirve dentro de los catálogos Poki/CrazyGames, donde el título cambia con cada juego)."""
    if not wm_class:
        return None  # globos y avisos (p.ej. "No se puede actualizar Brave"): mantener lo anterior
    cls = wm_class.lower()
    is_browser = "brave" in cls or "chrom" in cls
    # El título solo cuenta en el navegador: una terminal titulada «…SuperTuxKart…» no es el juego
    for text in (cls, title.lower()) if is_browser else (cls,):
        for needle, app in WINDOW_RULES:
            if needle in text:
                return app
    if is_browser:
        return "browser"  # otro juego de navegador: controles genéricos para 4
    return "blocked"      # terminal, editor, archivos…: los celulares no envían teclas


# =====================================================================
# Ventanas: un juego a la vez, botón Inicio y pantalla completa (wmctrl)
# =====================================================================
WM_LOCK = threading.Lock()
APP_WINDOWS = {}      # id de app -> ventanas abiertas desde el hub
LAST_HOME = [0.0]


def _desktop_env() -> dict:
    env = os.environ.copy()
    env.setdefault("DISPLAY", ":0")
    return env


def spawn_detached(cmd):
    """Abre una app en su propio espacio de systemd (no dentro del servicio del hub):
    reiniciar el servidor nunca la toca y systemd no se queja de procesos sobrantes."""
    cmd = list(cmd)
    if shutil.which("systemd-run"):
        cmd = ["systemd-run", "--user", "--scope", "--quiet", "--collect", "--"] + cmd
    return subprocess.Popen(cmd, env=_desktop_env(), stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, start_new_session=True)


def wm(*args):
    try:
        subprocess.run(["wmctrl", *args], env=_desktop_env(), timeout=3,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        LOG.warning("wmctrl %s falló", " ".join(args))


def make_fullscreen(win: int):
    wm("-i", "-r", hex(win), "-b", "add,fullscreen")


def list_windows():
    """Ventanas normales del escritorio: [(id, pid, clase, título)] (sin panel ni fondo de escritorio)."""
    try:
        out = subprocess.run(["wmctrl", "-lpx"], env=_desktop_env(), capture_output=True,
                             text=True, timeout=3).stdout
    except Exception:
        return []
    wins = []
    for line in out.splitlines():
        parts = line.split(None, 5)
        if len(parts) < 5 or parts[1] == "-1":
            continue
        try:
            wins.append((int(parts[0], 16), int(parts[2]), parts[3], parts[5] if len(parts) > 5 else ""))
        except ValueError:
            continue
    return wins


def window_app(win: int, wm_class: str, title: str):
    with WM_LOCK:
        for app, ws in APP_WINDOWS.items():
            if win in ws:
                return app
    return classify_window(wm_class, title)


def live_windows_of(app_id: str) -> list:
    alive = {w for w, _, _, _ in list_windows()}
    with WM_LOCK:
        ws = APP_WINDOWS.get(app_id, set()) & alive
        APP_WINDOWS[app_id] = ws
        return sorted(ws)


def close_app_windows(keep=()) -> int:
    """Cierra con cortesía los juegos y apps del catálogo abiertos. Nunca el hub, las herramientas ni `keep`."""
    closed = []
    for win, _pid, wm_class, title in list_windows():
        app = window_app(win, wm_class, title)
        if app in (None, "hub", "blocked") or app in TOOLS or app in keep:
            continue
        wm("-i", "-c", hex(win))
        closed.append(app)
    if closed:
        LOG.info("Cerrando: %s", ", ".join(closed))
        for _ in range(20):  # esperar hasta 2 s a que desaparezcan
            time.sleep(0.1)
            if not any(window_app(w, c, t) in closed for w, _, c, t in list_windows()):
                break
    return len(closed)


def track_new_windows(app_id: str, before: set):
    """Tras lanzar una app, apunta sus ventanas nuevas, las pone a pantalla completa y las enfoca."""
    found_at = None
    deadline = time.time() + 25
    while time.time() < deadline and (found_at is None or time.time() - found_at < 5):
        time.sleep(0.5)
        for win, _pid, wm_class, title in list_windows():
            if win in before:
                continue
            app = classify_window(wm_class, title)
            if app == "hub" or (app == "blocked" and app_id not in TOOLS):
                continue  # p.ej. el aviso de OpenArena (zenity): no es la ventana del juego
            with WM_LOCK:
                if any(win in ws for ws in APP_WINDOWS.values()):
                    continue
                APP_WINDOWS.setdefault(app_id, set()).add(win)
            if app_id not in TOOLS:
                make_fullscreen(win)
            wm("-i", "-a", hex(win))
            found_at = found_at or time.time()
            LOG.info("Ventana de %s: %s (%s)", app_id, hex(win), title[:50])


def focus_hub():
    for win, _pid, wm_class, title in list_windows():
        if classify_window(wm_class, title) == "hub":
            wm("-i", "-a", hex(win))
            return True
    return False


RETURN_TO = {"app": None}  # «karaoke» mientras se canta una canción que se abrió desde el Karaoke


def home_target() -> str:
    """A dónde lleva el botón 🏠: al Karaoke si se está cantando una canción abierta desde él; si no, al hub."""
    if RETURN_TO["app"] == "karaoke" and current_app() != "karaoke" and live_windows_of("karaoke"):
        return "karaoke"
    return "hub"


def go_home():
    """Botón Inicio del celular: cierra el juego o app del catálogo y vuelve al hub (o al Karaoke)."""
    global CURRENT_APP
    now = time.time()
    if now - LAST_HOME[0] < 2:
        return
    LAST_HOME[0] = now
    release_all_clients()
    if home_target() == "karaoke":
        RETURN_TO["app"] = None
        for win in live_windows_of("ytcinema"):
            wm("-i", "-c", hex(win))
        karaoke = live_windows_of("karaoke")
        if karaoke:
            wm("-i", "-a", hex(karaoke[0]))
        CURRENT_APP = "karaoke"
        LOG.info("Inicio: de vuelta al Karaoke")
        notify_pads_app()
        return
    RETURN_TO["app"] = None
    close_app_windows()
    focus_hub()
    with STATE_LOCK:
        LAUNCH.update(app=None, ts=0.0)
        LOBBY["active"] = False
    CURRENT_APP = "hub"
    LOG.info("Inicio: de vuelta al hub")
    notify_pads_app()


# =====================================================================
# Guardián: el hub siempre disponible (se recupera solo)
# =====================================================================
HUB_CMD = ["brave-browser", "--autoplay-policy=no-user-gesture-required",
           "--app=http://127.0.0.1:19870", "--start-maximized"]
BRAVE_BIN = Path("/opt/brave.com/brave/brave")
HEALTH = {
    "started": time.time(), "hub_poll": 0.0, "hub_missing_since": None,
    "last_reload": 0.0, "last_restart": 0.0, "battery_level_warned": None,
    "hub_input_idle": 0.0,   # s sin teclas ni ratón en el menú (lo informa el hub en cada latido)
    "mem_hits": 0, "mem_low": 0.0,
    "events": deque(maxlen=40),
}
# «Cerrar el Centro Multimedia»: mientras exista esta marca el guardián no reabre el menú (el usuario
# está usando el Mac como computador). Vive en /run/user/<uid>: se borra sola al reiniciar o cerrar sesión,
# y la quitan sistema/abrir.sh (ícono del escritorio), session-start.sh y el primer latido del menú.
CERRADO_FLAG = Path(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{getattr(os, 'getuid', lambda: 0)()}") \
    / "centro-multimedia-cerrado"
MEM_PSI_WARN = 15.0         # % del tiempo con TODO parado esperando memoria (PSI «full avg10»)
BRAVE_RESTART_MB = 800      # memoria real (PSS); con solo el hub abierto, Brave usa ~450 MB
HUB_STALE_RELOAD = 40       # s sin noticias del hub (estando en pantalla) -> recargar
HUB_STALE_RESTART = 150     # s -> reiniciar Brave


def health_event(msg: str):
    LOG.info("Guardián: %s", msg)
    HEALTH["events"].append((time.strftime("%H:%M:%S"), msg))


def brave_processes():
    """[(pid, es_principal, pss_kb, inicio_epoch)] de Brave."""
    procs = []
    clk = os.sysconf("SC_CLK_TCK")
    try:
        boot = time.time() - float(Path("/proc/uptime").read_text().split()[0])
    except OSError:
        boot = 0.0
    for d in Path("/proc").iterdir():
        if not d.name.isdigit():
            continue
        try:
            # Chromium reescribe su línea de comandos con espacios en vez de \0: se separa por ambos
            cmd = (d / "cmdline").read_bytes().replace(b"\0", b" ").split()
            if not cmd or not cmd[0].endswith(b"/brave"):
                continue
            main = not any(a.startswith(b"--type=") for a in cmd)
            rss = 0  # memoria real (PSS): no cuenta varias veces lo compartido entre procesos
            for line in (d / "smaps_rollup").read_text().splitlines():
                if line.startswith("Pss:"):
                    rss = int(line.split()[1])
                    break
            start = boot + int((d / "stat").read_text().rsplit(")", 1)[1].split()[19]) / clk
            procs.append((int(d.name), main, rss, start))
        except (OSError, ValueError, IndexError):
            continue
    return procs


def brave_desactualizado(procs=None) -> bool:
    """Brave abierto con un ejecutable que se actualizó después (las actualizaciones automáticas corren
    ~20 min después de prender el Mac). Ese Brave viejo abre las ventanas nuevas en negro o se cierra
    con el menú: el 2026-11-29 YouTube y Spotify se quedaban en pantalla negra por esto."""
    procs = brave_processes() if procs is None else procs
    starts = [s for _, main, _, s in procs if main]
    if not starts:
        return False
    try:
        return BRAVE_BIN.stat().st_mtime > min(starts) + 60
    except OSError:
        return False


def launch_hub():
    spawn_detached(HUB_CMD)


def restart_hub_brave(reason: str):
    """Cierra Brave con cortesía y vuelve a abrir el hub (solo se usa con el hub en reposo o colgado)."""
    health_event(f"reiniciando Brave ({reason})")
    HEALTH["last_restart"] = time.time()
    mains = [p for p, main, _, _ in brave_processes() if main]
    for pid in mains:
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError:
            pass
    for _ in range(40):
        if not brave_processes():
            break
        time.sleep(0.25)
    for pid, *_ in brave_processes():
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass
    time.sleep(0.5)
    launch_hub()


def hub_idle(now: float) -> bool:
    """Hub en pantalla, sin sala abierta y sin que nadie lo use hace 10 minutos: ni celulares ni el
    teclado o el ratón del Mac (antes solo contaban los celulares y Brave se reiniciaba en la cara
    de quien estaba usando el menú con el teclado)."""
    return (current_app() == "hub" and now - LAST_INPUT[0] > 600
            and HEALTH["hub_input_idle"] > 600 and now - HEALTH["hub_poll"] < 30)


def modo_escritorio() -> bool:
    return CERRADO_FLAG.exists()


def salir_modo_escritorio():
    try:
        CERRADO_FLAG.unlink()
        health_event("el Centro Multimedia volvió a abrirse")
    except OSError:
        pass


def cerrar_centro():
    """Botón «Cerrar el Centro Multimedia» del menú: cierra los juegos y el menú, y detiene el servidor.
    El Mac queda como un computador normal (sin guardián, sin mandos, sin trabajos de fondo).
    Se vuelve a abrir con el ícono «Centro Multimedia» (sistema/abrir.sh) o al reiniciar el Mac."""
    health_event("cerrado desde el menú: el Mac queda como computador")
    HEALTH["cerrado_ts"] = time.time()  # el último latido del menú (aún abierto) no debe quitar la marca
    try:
        CERRADO_FLAG.write_text(time.strftime("%Y-%m-%d %H:%M:%S") + "\n")
    except OSError:
        LOG.warning("No se pudo crear %s", CERRADO_FLAG)
    tts_cancelar_precarga()
    release_all_clients()
    broadcast_to_pads({"t": "notice", "text": "👋 El Centro Multimedia se cerró en el Mac", "level": "warn"})
    with STATE_LOCK:
        LAUNCH.update(app=None, ts=0.0)
        LOBBY["active"] = False
    # Juegos y apps del catálogo y el propio menú. Se respetan las herramientas (Terminal, VS Code…)
    # y cualquier otra ventana del navegador que el usuario tenga abierta.
    for win, _pid, wm_class, title in list_windows():
        app = window_app(win, wm_class, title)
        if app in (None, "blocked", "browser") or app in TOOLS:
            continue
        wm("-i", "-c", hex(win))
    time.sleep(0.6)
    try:
        subprocess.Popen(["systemctl", "--user", "stop", "centro-multimedia.service"], start_new_session=True,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        LOG.warning("No se pudo detener el servicio: el servidor queda en espera (sin reabrir el menú)")


def read_mem_pressure():
    """PSI de memoria: % del tiempo (últimos 10 s) con todos los procesos parados esperando memoria.
    Es la medida directa de «el Mac se está ahogando» (el 14 de noviembre se colgó así). None si no hay PSI."""
    try:
        for line in Path("/proc/pressure/memory").read_text().splitlines():
            if line.startswith("full"):
                return float(line.split("avg10=")[1].split()[0])
    except (OSError, ValueError, IndexError):
        pass
    return None


class Guardian(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="guardian")

    def run(self):
        time.sleep(30)  # dar tiempo al escritorio y al hub a abrir
        while True:
            try:
                self.check()
            except Exception:
                LOG.exception("Error en el guardián")
            time.sleep(10)

    def check(self):
        now = time.time()
        refresh_tls()
        self.check_memory()
        wins = list_windows()
        hubs = [w for w, _, c, t in wins if classify_window(c, t) == "hub"]
        # 0. Cerrado a propósito («Cerrar el Centro Multimedia»): no se reabre ni se toca Brave
        if modo_escritorio():
            HEALTH["hub_missing_since"] = None
            self.check_battery()
            return
        # 1. El hub tiene que existir
        if not hubs:
            if HEALTH["hub_missing_since"] is None:
                HEALTH["hub_missing_since"] = now
            elif now - HEALTH["hub_missing_since"] > 20 and now - HEALTH["last_restart"] > 60:
                health_event("el hub no estaba abierto: se vuelve a abrir")
                HEALTH["last_restart"] = now
                launch_hub()
        else:
            HEALTH["hub_missing_since"] = None
        # 2. Si está en pantalla, tiene que estar respondiendo
        if hubs and current_app() == "hub":
            stale = now - HEALTH["hub_poll"]
            if stale > HUB_STALE_RESTART and now - HEALTH["last_restart"] > 300:
                restart_hub_brave(f"el hub no respondía hace {int(stale)} s")
            elif stale > HUB_STALE_RELOAD and now - HEALTH["last_reload"] > 60:
                health_event(f"el hub no respondía hace {int(stale)} s: se recarga")
                HEALTH["last_reload"] = now
                wm("-i", "-a", hex(hubs[0]))
                time.sleep(0.3)
                subprocess.run(["xdotool", "key", "--clearmodifiers", "F5"], env=_desktop_env(),
                               timeout=5, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        # 3. En reposo: liberar memoria y aplicar actualizaciones de Brave
        if hubs and hub_idle(now) and now - HEALTH["last_restart"] > 1800:
            procs = brave_processes()
            rss_mb = sum(r for _, _, r, _ in procs) // 1024
            if rss_mb > BRAVE_RESTART_MB:
                restart_hub_brave(f"usaba {rss_mb} MB")
            elif brave_desactualizado(procs):
                restart_hub_brave("Brave se actualizó")
        # 4. Batería baja: aviso en los celulares (el hub lo muestra con /api/status)
        self.check_battery()

    def check_memory(self):
        """Memoria al límite (dos revisiones seguidas): aviso en el menú y en los celulares antes de que
        el Mac se quede pegado. Solo avisa: no cierra nada por su cuenta."""
        psi = read_mem_pressure()
        if psi is None or psi < MEM_PSI_WARN:
            HEALTH["mem_hits"] = 0
            return
        HEALTH["mem_hits"] += 1
        if HEALTH["mem_hits"] < 2:
            return
        now = time.time()
        if now - HEALTH["mem_low"] > 120:
            health_event(f"memoria al límite (presión {psi:.0f} %): conviene cerrar lo que no se use")
            broadcast_to_pads({"t": "notice", "level": "warn",
                               "text": "🧠 El Mac está sin memoria: cierren el juego o las apps que no usen"})
        HEALTH["mem_low"] = now

    def check_battery(self):
        bat = Path("/sys/class/power_supply/BAT0")
        try:
            level = int((bat / "capacity").read_text())
            charging = (bat / "status").read_text().strip().lower() in ("charging", "full")
        except (OSError, ValueError):
            return
        if charging or level > 20:
            HEALTH["battery_level_warned"] = None
            return
        mark = 10 if level <= 10 else 20
        if HEALTH["battery_level_warned"] != mark:
            HEALTH["battery_level_warned"] = mark
            text = (f"🪫 Batería muy baja ({level} %): conecta el cargador ya" if mark == 10
                    else f"🔋 Batería baja ({level} %): conecta el cargador")
            health_event(text)
            broadcast_to_pads({"t": "notice", "text": text, "level": "warn"})


# =====================================================================
# Diagnóstico: temperatura, Wi-Fi, servicios y enlaces del catálogo
# =====================================================================
LINKS_FILE = CONFIG_DIR / "enlaces.json"
LINKS = {"checked": 0.0, "results": {}}
LINK_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36"


def read_temp_c():
    """Temperatura más alta de la CPU (°C) o None."""
    best = None
    for p in Path("/sys/class/thermal").glob("thermal_zone*/temp"):
        try:
            t = int(p.read_text()) / 1000
            best = t if best is None or t > best else best
        except (OSError, ValueError):
            continue
    return round(best) if best is not None else None


WIFI_CACHE = {"ts": 0.0, "value": None}


def read_wifi_quality():
    """Señal del Wi-Fi conectado 0-100 (nmcli, sin forzar búsqueda; se guarda 30 s) o None.
    El driver Broadcom `wl` no llena /proc/net/wireless."""
    now = time.time()
    if now - WIFI_CACHE["ts"] < 30:
        return WIFI_CACHE["value"]
    value = None
    try:
        out = subprocess.run(["nmcli", "-t", "-f", "IN-USE,SIGNAL", "dev", "wifi", "list", "--rescan", "no"],
                             capture_output=True, text=True, timeout=4).stdout
        for line in out.splitlines():
            if line.startswith("*:"):
                value = int(line.split(":")[1])
                break
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    WIFI_CACHE.update(ts=now, value=value)
    return value


# =====================================================================
# Wi-Fi desde el menú (botón «Conectar Wi-Fi»): ver redes y conectarse sin salir del Centro Multimedia.
# Todo con nmcli (NetworkManager deja al usuario de la sesión cambiar de red sin contraseña de sudo).
# Solo lo usa la pantalla del Mac (/api/wifi es local): la clave se escribe con el teclado del Mac.
# =====================================================================
WIFI_LOCK = threading.Lock()   # una orden de nmcli a la vez
WIFI_ERRORS = {
    "clave": "La clave no es correcta",
    "clave_corta": "La clave debe tener entre 8 y 63 letras o números",
    "no_encontrada": "Esa red ya no aparece: busca las redes otra vez",
    "tiempo": "La red no respondió a tiempo: acerca el Mac al router e intenta de nuevo",
    "ocupado": "Ya se está conectando a otra red: espera un momento",
    "apagado": "El Wi-Fi del Mac está apagado",
    "sin_nmcli": "Este Mac no tiene NetworkManager (nmcli)",
    "fallo": "No se pudo conectar a esa red",
}


def _nmcli(args, timeout=20):
    """(código, salida, error) de nmcli, en inglés (LC_ALL=C) para reconocer los errores."""
    try:
        r = subprocess.run(["nmcli", *args], capture_output=True, text=True, errors="replace", timeout=timeout,
                           env={**os.environ, "LC_ALL": "C"})
        return r.returncode, r.stdout, r.stderr
    except subprocess.TimeoutExpired:
        return 124, "", "timeout"
    except OSError as e:
        return 127, "", str(e)


def _nm_fields(line: str) -> list:
    """Campos de una línea de «nmcli -t»: separados por «:»; dentro de un campo vienen «\\:» y «\\\\»."""
    out, cur, esc = [], [], False
    for ch in line:
        if esc:
            cur.append(ch)
            esc = False
        elif ch == "\\":
            esc = True
        elif ch == ":":
            out.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    out.append("".join(cur))
    return out


def parse_wifi_list(text: str, saved=()) -> list:
    """Salida de «nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY dev wifi list» → redes sin repetir (un router
    con varias antenas sale varias veces: queda la señal más fuerte), la conectada primero."""
    nets = {}
    for line in text.splitlines():
        f = _nm_fields(line)
        if len(f) < 4 or not f[1].strip():
            continue  # redes ocultas (sin nombre)
        try:
            signal = max(0, min(100, int(f[2])))
        except ValueError:
            signal = 0
        sec = f[3].strip()
        n = nets.setdefault(f[1], {"ssid": f[1], "signal": 0, "secure": False, "active": False,
                                   "saved": f[1] in saved})
        n["signal"] = max(n["signal"], signal)
        n["secure"] = n["secure"] or bool(sec and sec != "--")
        n["active"] = n["active"] or f[0].strip() == "*"
    return sorted(nets.values(), key=lambda n: (not n["active"], -n["signal"], n["ssid"].lower()))[:30]


def wifi_saved() -> set:
    """Nombres de las redes Wi-Fi guardadas (casi siempre el perfil se llama igual que la red)."""
    code, out, _ = _nmcli(["-t", "-f", "NAME,TYPE", "connection", "show"], timeout=8)
    saved = set()
    for line in out.splitlines() if code == 0 else ():
        f = _nm_fields(line)
        if len(f) >= 2 and "wireless" in f[1]:
            saved.add(f[0])
    return saved


def wifi_status(rescan: bool = False) -> dict:
    """Estado del Wi-Fi y redes a la vista. rescan=True obliga a buscar de nuevo (tarda unos segundos)."""
    if not shutil.which("nmcli"):
        return {"error": "sin_nmcli", "msg": WIFI_ERRORS["sin_nmcli"], "radio": False, "networks": []}
    with WIFI_LOCK:
        code, out, _ = _nmcli(["-t", "-f", "WIFI", "radio"], timeout=6)
        radio = code == 0 and out.strip() == "enabled"
        nets = []
        if radio:
            code, out, err = _nmcli(["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi", "list",
                                     "--rescan", "yes" if rescan else "auto"], timeout=25)
            if code != 0 and rescan:  # «scanning not allowed» justo después de otra búsqueda: lo que haya
                code, out, err = _nmcli(["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "dev", "wifi", "list",
                                         "--rescan", "no"], timeout=10)
            nets = parse_wifi_list(out, wifi_saved()) if code == 0 else []
    current = next((n["ssid"] for n in nets if n["active"]), None)
    ip = get_lan_ip()
    return {"radio": radio, "current": current, "ip": None if ip.startswith("127.") else ip, "networks": nets}


WIFI_SHARE = {"ts": 0.0, "ssid": None}


def wifi_qr_text(ssid: str, psk: str, seguridad: str) -> str:
    """Texto del QR estándar para unirse a un Wi-Fi (las cámaras de Android e iPhone lo entienden)."""
    esc = lambda v: "".join("\\" + ch if ch in '\\;,:"' else ch for ch in v)
    if not seguridad or seguridad == "none":
        return f"WIFI:T:nopass;S:{esc(ssid)};;"
    tipo = "WEP" if "wep" in seguridad.lower() or seguridad == "ieee8021x" else "WPA"
    return f"WIFI:T:{tipo};S:{esc(ssid)};P:{esc(psk)};;"


def _wifi_activa():
    """Nombre del perfil de NetworkManager del Wi-Fi conectado (o None)."""
    if not shutil.which("nmcli"):
        return None
    code, out, _ = _nmcli(["-t", "-f", "NAME,TYPE", "connection", "show", "--active"], timeout=6)
    for line in out.splitlines() if code == 0 else ():
        f = _nm_fields(line)
        if len(f) >= 2 and "wireless" in f[1]:
            return f[0]
    return None


def _wifi_campo(perfil: str, prop: str, secreto: bool = False) -> str:
    args = (["-s"] if secreto else []) + ["-e", "no", "-g", prop, "connection", "show", "id", perfil]
    code, out, _ = _nmcli(args, timeout=6)
    return out.rstrip("\n") if code == 0 else ""


def wifi_nombre(force: bool = False):
    """Nombre (SSID) del Wi-Fi al que está conectado el Mac, para decírselo a los celulares. Se guarda 60 s."""
    now = time.time()
    if not force and now - WIFI_SHARE["ts"] < 60:
        return WIFI_SHARE["ssid"]
    perfil = _wifi_activa()
    ssid = (_wifi_campo(perfil, "802-11-wireless.ssid").strip() or perfil) if perfil else None
    WIFI_SHARE.update(ts=now, ssid=ssid)
    return ssid


def wifi_share() -> dict:
    """{"ssid", "qr"}: nombre del Wi-Fi y texto del QR para que un celular entre a la misma red (qr=None si la
    clave no se puede leer). Solo se arma cuando alguien abre «Conectar celulares» en la pantalla del Mac:
    la clave no se guarda, no va al registro y nunca se manda a los celulares."""
    perfil = _wifi_activa()
    if not perfil:
        return {"ssid": None, "qr": None}
    ssid = _wifi_campo(perfil, "802-11-wireless.ssid").strip() or perfil
    seg = _wifi_campo(perfil, "802-11-wireless-security.key-mgmt").strip()
    psk = _wifi_campo(perfil, "802-11-wireless-security.psk", secreto=True) if seg and seg != "none" else ""
    WIFI_SHARE.update(ts=time.time(), ssid=ssid)
    return {"ssid": ssid, "qr": wifi_qr_text(ssid, psk, seg) if (not seg or seg == "none" or psk) else None}


def wifi_error(code: int, text: str) -> str:
    """Tipo de error de «nmcli dev wifi connect» (texto en inglés)."""
    t = text.lower()
    if code == 124 or "timeout" in t or "timed out" in t:
        return "tiempo"
    if ("secrets were required" in t or "no secrets" in t or "invalid passphrase" in t or "wrong password" in t
            or "802-11-wireless-security" in t or ("password" in t and "invalid" in t)):
        return "clave"
    if "no network with ssid" in t or "could not be found" in t or "not found" in t:
        return "no_encontrada"
    return "fallo"


def wifi_connect(ssid: str, password: str = "") -> dict:
    """Conecta el Mac a una red. Sin clave usa la guardada (o entra directo si la red es abierta);
    si hace falta clave devuelve error «clave» y el menú la pide. Nunca se escribe la clave en el registro."""
    ssid = str(ssid or "")
    password = str(password or "")
    if not ssid.strip() or len(ssid.encode("utf-8")) > 32 or "\0" in ssid or "\0" in password:
        return {"ok": False, "error": "no_encontrada", "msg": WIFI_ERRORS["no_encontrada"]}
    if password and not 8 <= len(password) <= 64:
        return {"ok": False, "error": "clave_corta", "msg": WIFI_ERRORS["clave_corta"]}
    if not WIFI_LOCK.acquire(timeout=2):
        return {"ok": False, "error": "ocupado", "msg": WIFI_ERRORS["ocupado"]}
    try:
        before = wifi_saved()
        if password and ssid in before:
            # Clave nueva para una red ya guardada (cambiaron la clave del router): fuera la vieja
            _nmcli(["connection", "delete", "id", ssid], timeout=10)
        args = ["--wait", "30", "dev", "wifi", "connect", ssid] + (["password", password] if password else [])
        LOG.info("Wi-Fi: conectando a «%s»%s", ssid, " (con clave nueva)" if password else "")
        code, out, err = _nmcli(args, timeout=45)
        if code == 0:
            WIFI_CACHE["ts"] = 0.0
            health_event(f"Wi-Fi conectado a «{ssid}»")
            return {"ok": True, "ssid": ssid}
        kind = wifi_error(code, err + " " + out)
        # Un intento fallido deja un perfil a medias con el nombre de la red: se borra para que el
        # próximo intento pida la clave otra vez (los perfiles que ya existían no se tocan)
        if ssid not in before or password:
            _nmcli(["connection", "delete", "id", ssid], timeout=10)
        LOG.warning("Wi-Fi: no se pudo conectar a «%s» (%s): %s", ssid, kind, (err or out).strip()[:160])
        return {"ok": False, "error": kind, "msg": WIFI_ERRORS[kind]}
    finally:
        WIFI_LOCK.release()


def wifi_radio(on: bool) -> dict:
    with WIFI_LOCK:
        code, _, err = _nmcli(["radio", "wifi", "on" if on else "off"], timeout=10)
    WIFI_CACHE["ts"] = 0.0
    return {"ok": code == 0, "msg": "" if code == 0 else err.strip()[:120]}


def app_url(app_id):
    for arg in APPS.get(app_id, []):
        if isinstance(arg, str) and arg.startswith("--app=https://"):
            return arg[len("--app="):]
    return None


def check_links():
    """Revisa los juegos y apps web del catálogo. Caído = 404/410 o sin conexión dos veces seguidas."""
    import urllib.error
    import urllib.request
    prev = LINKS.get("results", {})
    results = {}
    for app_id in APPS:
        url = app_url(app_id)
        if not url:
            continue
        code, err = None, None
        try:
            req = urllib.request.Request(url, headers={"User-Agent": LINK_UA, "Accept-Language": "es-CO,es"})
            with urllib.request.urlopen(req, timeout=15) as r:
                code = r.status
        except urllib.error.HTTPError as e:
            code = e.code
        except Exception as e:  # DNS, tiempo agotado, TLS…
            err = type(e).__name__
        fails = (prev.get(app_id, {}).get("fails", 0) + 1) if err else 0
        broken = code in (404, 410) or fails >= 2
        results[app_id] = {"code": code, "error": err, "fails": fails, "broken": broken}
        time.sleep(1)
    LINKS.update(checked=time.time(), results=results)
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        LINKS_FILE.write_text(json.dumps(LINKS))
    except OSError:
        pass
    broken = [a for a, r in results.items() if r["broken"]]
    health_event(f"enlaces revisados: {len(results)} ({len(broken)} caídos{': ' + ', '.join(broken) if broken else ''})")


def _links_loop():
    try:
        LINKS.update(json.loads(LINKS_FILE.read_text()))
    except (OSError, ValueError):
        pass
    time.sleep(300)  # no competir con el arranque
    while True:
        if time.time() - LINKS.get("checked", 0) > 7 * 86400:
            try:
                check_links()
            except Exception:
                LOG.exception("Error revisando enlaces")
        time.sleep(3600)


def broken_links():
    return sorted(a for a, r in LINKS.get("results", {}).items() if r.get("broken"))


def get_health():
    """Estado completo para la pantalla de diagnóstico del hub (/api/health, solo local)."""
    procs = brave_processes()
    def sysfs(path, cast=str):
        try:
            return cast(Path(path).read_text().strip())
        except (OSError, ValueError):
            return None
    disk = shutil.disk_usage("/")
    try:
        failed = subprocess.run(["systemctl", "--failed", "--no-legend", "--plain"], capture_output=True,
                                text=True, timeout=5).stdout.split("\n")
        failed += subprocess.run(["systemctl", "--user", "--failed", "--no-legend", "--plain"], capture_output=True,
                                 text=True, timeout=5).stdout.split("\n")
        failed = [l.split()[0] for l in failed if l.strip()]
    except Exception:
        failed = []
    energy = sysfs("/sys/class/power_supply/BAT0/energy_full", int) or sysfs("/sys/class/power_supply/BAT0/charge_full", int)
    design = (sysfs("/sys/class/power_supply/BAT0/energy_full_design", int)
              or sysfs("/sys/class/power_supply/BAT0/charge_full_design", int))
    return {
        "server_uptime_min": int((time.time() - HEALTH["started"]) / 60),
        "system_uptime_h": round(float((sysfs("/proc/uptime") or "0").split()[0]) / 3600, 1),
        "app": current_app(),
        "x11": X11_DISPLAY is not None,
        "vpads": len(VPADS),
        "https": (TLS_DIR / "cert.pem").exists(),
        "brave_mb": sum(r for _, _, r, _ in procs) // 1024,
        "temp_c": read_temp_c(),
        "fan_rpm": sysfs("/sys/devices/platform/applesmc.768/fan1_input", int),
        "wifi": read_wifi_quality(),
        "battery_health": round(100 * energy / design) if energy and design else None,
        "disk_free_gb": round(disk.free / 1e9, 1),
        "failed_units": failed,
        "links_checked": LINKS.get("checked", 0),
        "links_broken": broken_links(),
        "events": list(HEALTH["events"])[-12:],
        "ip": get_lan_ip(),
    }


# =====================================================================
# Volumen del Mac y texto del control remoto
# =====================================================================
VOLUME = {"level": None, "muted": False, "ts": 0.0}


def read_volume() -> dict:
    env = _desktop_env()
    try:
        out = subprocess.run(["pactl", "get-sink-volume", "@DEFAULT_SINK@"], env=env,
                             capture_output=True, text=True, timeout=3).stdout
        mute = subprocess.run(["pactl", "get-sink-mute", "@DEFAULT_SINK@"], env=env,
                              capture_output=True, text=True, timeout=3).stdout
        pcts = [int(p) for p in re.findall(r"(\d+)%", out)]
        VOLUME.update(level=max(pcts) if pcts else None,
                      muted=any(w in mute.lower() for w in ("yes", "sí", "si")), ts=time.time())
    except Exception:
        LOG.warning("No se pudo leer el volumen con pactl")
    return {"level": VOLUME["level"], "muted": VOLUME["muted"]}


def change_volume(direction: str) -> dict:
    cur = VOLUME["level"] if VOLUME["level"] is not None else read_volume()["level"] or 0
    if direction == "up":
        args = ["set-sink-volume", "@DEFAULT_SINK@", f"{min(100, cur + 5)}%"]
    elif direction == "down":
        args = ["set-sink-volume", "@DEFAULT_SINK@", f"{max(0, cur - 5)}%"]
    elif direction == "mute":
        args = ["set-sink-mute", "@DEFAULT_SINK@", "toggle"]
    else:
        return read_volume()
    try:
        subprocess.run(["pactl", *args], env=_desktop_env(), timeout=3,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        LOG.warning("No se pudo cambiar el volumen")
    return read_volume()


def type_text(text: str, mode: str = "type") -> bool:
    """Escribe texto solo si en pantalla hay una app de cine, TV o música.
    mode="search": pulsa «/» (abre la búsqueda en YouTube), escribe y pulsa Enter."""
    if profile_for_app(current_app()) != "media":
        return False
    clean = "".join(ch for ch in text if ch.isprintable())[:120]
    if not clean:
        return False

    def run():
        env = _desktop_env()
        steps = []
        if mode == "search":
            steps.append(["xdotool", "key", "--clearmodifiers", "slash"])
        steps.append(["xdotool", "type", "--delay", "25", "--", clean])
        if mode == "search":
            steps.append(["xdotool", "key", "--clearmodifiers", "Return"])
        for cmd in steps:
            try:
                subprocess.run(cmd, env=env, timeout=15, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception:
                return
            time.sleep(0.25)

    threading.Thread(target=run, daemon=True, name="texto").start()
    return True


def current_app() -> str:
    """Id de la app que está en pantalla: sala de jugadores, ventana activa (con margen tras lanzar) o respaldo."""
    now = time.time()
    with STATE_LOCK:
        if LOBBY["active"] and now - LOBBY["ts"] < LOBBY_TTL:
            return "lobby"
        active_app = ACTIVE["app"] if now - ACTIVE["ts"] < 5 else None
        launching = LAUNCH["app"] if now - LAUNCH["ts"] < LAUNCH_GRACE else None
    if active_app == "hub" and launching:
        return launching  # el juego recién lanzado aún no abre su ventana
    if active_app:
        return active_app
    # Respaldo si no se puede leer la ventana activa
    if is_spearmint_running():
        return "openarena4p"
    if GAME_CLIENTS and (GAME_FOCUSED or CURRENT_APP == "cyberarena4p"):
        # el último juego que se conectó por WebSocket (Cyber Arena o un juego propio)
        return CURRENT_APP if CURRENT_APP in CUSTOM_GAMES else "cyberarena4p"
    return CURRENT_APP


def profile_for_app(app: str) -> str:
    if app == "browser":
        return "standard4p"
    profile = APP_PROFILE.get(app, "standard4p")
    if profile.startswith("gamepad") and not VPADS:
        return "blocked"  # sin mandos virtuales: esos juegos no se controlan desde el hub
    return profile


def get_effective_profile(cid: str) -> str:
    override = CLIENTS.get(cid, {}).get("mode_override", "auto")
    if override and override != "auto":
        return override
    return profile_for_app(current_app())


def slot_is_active(profile: str, slot: int) -> bool:
    """¿Ese jugador controla algo en el juego actual? (el mando muestra un aviso si no)."""
    if slot not in SCREEN_SLOTS:
        # J5-J12: solo en el menú, la sala y los juegos de familia (no hay teclas ni mandos para ellos)
        if profile in ("hub", "lobby", "media"):
            return True
        return profile == "custom" and current_app() in FAMILY_GAMES
    if profile in ("hub", "media", "lobby", "cyberarena4p", "custom"):
        return True
    if profile.startswith("gamepad"):
        return slot in VPADS
    if profile == "tanktrouble" and slot == 3:
        return True
    return get_binds_for_profile(profile, slot) is not None


APP_SINCE = {"app": None, "ts": time.time()}


def app_since(app: str) -> int:
    """Segundos que lleva en pantalla la app actual (el mando muestra «Juego · 12 min»)."""
    if APP_SINCE["app"] != app:
        APP_SINCE.update(app=app, ts=time.time())
    return int(time.time() - APP_SINCE["ts"])


def pad_state(slot: int) -> dict:
    app = current_app()
    profile = profile_for_app(app)
    return {"app": app, "profile": profile, "active": slot_is_active(profile, slot), "since": app_since(app),
            "home_to": home_target() if RETURN_TO["app"] else "hub"}


def notify_pads_app():
    """Avisa a cada celular qué hay en pantalla para que el mando cambie de diseño."""
    app_since(current_app())  # empieza a contar aunque no haya celulares conectados
    with STATE_LOCK:
        targets = [(v["ws"], v["slot"]) for v in CLIENTS.values() if v.get("ws") is not None]
    for sock, slot in targets:
        ws_send_json(sock, {"t": "app", **pad_state(slot)})


def get_binds_for_profile(profile: str, slot: int):
    """Diccionario acción -> tecla para ese jugador, o None si ese jugador no controla nada."""
    if profile == "openarena4p":
        return QUAKE4_BINDS.get(slot)
    if profile == "gunmayhem2":
        return GUNMAYHEM_BINDS.get(slot)
    if profile == "gunmayhem1":
        return GUNMAYHEM1_BINDS.get(slot)
    if profile == "tanktrouble":
        return TANKTROUBLE_BINDS.get(slot)
    if profile == "armagetron":
        return ARMAGETRON_BINDS.get(slot)
    if profile == "frozenbubble":
        return FROZENBUBBLE_BINDS.get(slot)
    if profile == "hedgewars":
        return HEDGEWARS_BINDS
    if profile in ONE_BUTTON_KEYS:
        key = ONE_BUTTON_KEYS[profile].get(slot)
        return {a: key for a in ("up", "fire", "jump", "weapon", "zoom", "reload", "crouch")} if key else None
    if profile == "arcade1p":
        return ARCADE1_BINDS if slot == 1 else None
    if profile == "fps1p":
        return FPS1_BINDS if slot == 1 else None
    if profile == "hub":
        return HUB_BINDS
    if profile == "media":
        return MEDIA_BINDS
    if profile in ("blocked", "cyberarena4p", "lobby", "custom") or profile.startswith("gamepad"):
        return None
    return STANDARD4_BINDS.get(slot)


def sync_x11_keys_for_client(cid: str, new_stick_keys=None, new_btn_keys=None):
    with STATE_LOCK:
        c = CLIENTS.get(cid)
        if not c:
            return
        old_total = c["stick_keys"] | c["btn_keys"]
        if new_stick_keys is not None:
            c["stick_keys"] = set(new_stick_keys)
        if new_btn_keys is not None:
            c["btn_keys"] = set(new_btn_keys)
        new_total = c["stick_keys"] | c["btn_keys"]

        released = old_total - new_total
        pressed = new_total - old_total
        if not released and not pressed:
            return

        other_held = set()
        for k_cid, k_val in CLIENTS.items():
            if k_cid != cid:
                other_held |= (k_val["stick_keys"] | k_val["btn_keys"])

    for k in released:
        if k and k not in other_held:
            raw_x11_key(k, False)
    for k in pressed:
        if k:
            raw_x11_key(k, True)


def set_btn_key(cid: str, key: str, down: bool):
    with STATE_LOCK:
        c = CLIENTS.get(cid)
        cur_btns = set(c["btn_keys"]) if c else set()
    if down:
        cur_btns.add(key)
    else:
        cur_btns.discard(key)
    sync_x11_keys_for_client(cid, new_btn_keys=cur_btns)


def sync_mouse_btn_for_client(cid: str, btn: int, is_down: bool):
    with STATE_LOCK:
        c = CLIENTS.get(cid)
        if not c:
            return
        if is_down:
            c["mbtns"].add(btn)
        else:
            c["mbtns"].discard(btn)
        other_held = any(btn in v["mbtns"] for k, v in CLIENTS.items() if k != cid)
    if is_down or not other_held:
        raw_x11_mouse_btn(btn, is_down)


GAME_ACTS = ("fire", "zoom", "jump", "weapon", "crouch", "reload")


def release_client_inputs(cid: str):
    set_turn(cid, 0.0)
    with STATE_LOCK:
        c = CLIENTS.get(cid)
        if not c:
            return
        slot = c["slot"]
        mbtns = list(c["mbtns"])
        c["mbtns"].clear()
    sync_x11_keys_for_client(cid, set(), set())
    for b in mbtns:
        raw_x11_mouse_btn(b, False)
    if slot:
        vpad_release(slot)
        broadcast_to_games({"t": "stick", "slot": slot, "lx": 0.0, "ly": 0.0, "rx": 0.0, "ry": 0.0})
        for act in GAME_ACTS:
            broadcast_to_games({"t": "act", "slot": slot, "act": act, "down": False})


def release_all_clients():
    with STATE_LOCK:
        cids = list(CLIENTS.keys())
    for c in cids:
        release_client_inputs(c)


# =====================================================================
# WebSocket (RFC 6455) con un candado de envío por conexión
# =====================================================================
SEND_LOCKS_GUARD = threading.Lock()
SEND_LOCKS = {}


def _send_lock(sock) -> threading.Lock:
    with SEND_LOCKS_GUARD:
        lock = SEND_LOCKS.get(sock)
        if lock is None:
            lock = SEND_LOCKS[sock] = threading.Lock()
        return lock


def _forget_send_lock(sock):
    with SEND_LOCKS_GUARD:
        SEND_LOCKS.pop(sock, None)


def ws_encode_text(text: str) -> bytes:
    payload = text.encode("utf-8")
    n = len(payload)
    if n < 126:
        header = struct.pack("!BB", 0x81, n)
    elif n < 65536:
        header = struct.pack("!BBH", 0x81, 126, n)
    else:
        header = struct.pack("!BBQ", 0x81, 127, n)
    return header + payload


def ws_send(sock: socket.socket, frame: bytes) -> bool:
    with _send_lock(sock):
        try:
            sock.sendall(frame)
            return True
        except Exception:
            # Envío a medias (celular colgado o sin señal): lo que siga saldría con el marco roto.
            # Se corta la conexión; su hilo lector termina, suelta las teclas y el celular reconecta solo.
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
            return False


def ws_send_json(sock, obj: dict) -> bool:
    return ws_send(sock, ws_encode_text(json.dumps(obj, separators=(",", ":"))))


def broadcast_to_games(msg_dict: dict):
    if not GAME_CLIENTS:
        return
    frame = ws_encode_text(json.dumps(msg_dict, separators=(",", ":")))
    targets = list(GAME_CLIENTS)
    if msg_dict.get("slot") not in (None, 0) + SCREEN_SLOTS:
        # J5-J12 solo existen para los juegos de familia; los de pantalla dividida no los conocen
        targets = [s for s in targets if GAME_APPS.get(s) in FAMILY_GAMES]
    dead = [s for s in targets if not ws_send(s, frame)]
    if dead:
        with STATE_LOCK:
            for d in dead:
                GAME_CLIENTS.discard(d)
                GAME_APPS.pop(d, None)


def send_game_to_pads(slot, data):
    """Mensaje de un juego propio a un celular (slot 1-12) o a todos (0)."""
    if not isinstance(data, dict):
        return
    frame = ws_encode_text(json.dumps({"t": "game", "data": data}, separators=(",", ":")))
    with STATE_LOCK:
        socks = [v["ws"] for v in CLIENTS.values()
                 if v.get("ws") is not None and (slot in (0, None) or v["slot"] == slot)]
    for s in socks:
        ws_send(s, frame)


def broadcast_to_pads(msg_dict: dict):
    frame = ws_encode_text(json.dumps(msg_dict, separators=(",", ":")))
    with STATE_LOCK:
        socks = [v["ws"] for v in CLIENTS.values() if v.get("ws") is not None]
    for s in socks:
        ws_send(s, frame)


def recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            return b""
        buf.extend(chunk)
    return bytes(buf)


def ws_read_frame(sock: socket.socket):
    hdr = recv_exact(sock, 2)
    if len(hdr) < 2:
        return None, None
    b1, b2 = hdr[0], hdr[1]
    opcode = b1 & 0x0F
    masked = (b2 & 0x80) != 0
    length = b2 & 0x7F
    if length == 126:
        ext = recv_exact(sock, 2)
        if len(ext) < 2:
            return None, None
        length = struct.unpack("!H", ext)[0]
    elif length == 127:
        ext = recv_exact(sock, 8)
        if len(ext) < 8:
            return None, None
        length = struct.unpack("!Q", ext)[0]
    if length > 65536:
        return None, None
    mask_key = b""
    if masked:
        mask_key = recv_exact(sock, 4)
        if len(mask_key) < 4:
            return None, None
    data = bytearray(recv_exact(sock, length))
    if len(data) < length:
        return None, None
    if masked:
        for i in range(length):
            data[i] ^= mask_key[i & 3]
    return opcode, bytes(data)


# =====================================================================
# Asignación de jugadores (J1-J4) sin duplicados
# =====================================================================
def _slot_holders(now: float, exclude: str = None) -> dict:
    """slot -> cid de los mandos conectados o desconectados hace poco (STATE_LOCK tomado)."""
    holders = {}
    for k, v in CLIENTS.items():
        if k != exclude and (v["ws"] is not None or now - v["ts"] < STALE_SECONDS or now < v.get("hold", 0)):
            holders[v["slot"]] = k
    return holders


def claim_slot(cid: str, preferred: int = 0, ws_writer=None, ip: str = ""):
    """Devuelve (slot, ocupado). slot=0 si ya hay 12 mandos conectados (se llenan J1-J4 primero).
    `ocupado` es el slot pedido que no se pudo dar porque lo tiene otro celular."""
    now = time.time()
    with STATE_LOCK:
        stale = [k for k, v in CLIENTS.items()
                 if k != cid and v["ws"] is None and now - v["ts"] > STALE_SECONDS and now >= v.get("hold", 0)]
    for k in stale:
        release_client_inputs(k)
        with STATE_LOCK:
            CLIENTS.pop(k, None)

    taken = 0
    evict = None
    with STATE_LOCK:
        holders = _slot_holders(now, exclude=cid)
        if cid in CLIENTS:
            c = CLIENTS[cid]
            if preferred in ALL_SLOTS and preferred != c["slot"]:
                if preferred in holders:
                    taken = preferred
                else:
                    c["slot"] = preferred
            c["ts"] = now
            c["hold"] = 0  # volvió: ya no hace falta guardarle el puesto
            if ws_writer is not None:
                c["ws"] = ws_writer
            return c["slot"], taken

        if preferred in ALL_SLOTS and preferred not in holders:
            slot = preferred
        else:
            if preferred in ALL_SLOTS:
                taken = preferred
            slot = next((s for s in ALL_SLOTS if s not in holders), 0)
            if not slot:
                # Todos ocupados: reemplazar al mando desconectado más antiguo, si lo hay
                offline = sorted(
                    ((v["ts"], k) for k, v in CLIENTS.items() if k != cid and v["ws"] is None),
                )
                if not offline:
                    return 0, taken
                evict = offline[0][1]
                slot = CLIENTS[evict]["slot"]
        CLIENTS[cid] = {
            "slot": slot, "ts": now, "ws": ws_writer, "ip": ip,
            "stick_keys": set(), "btn_keys": set(), "mbtns": set(), "mode_override": "auto",
        }
    if evict:
        release_client_inputs(evict)
        with STATE_LOCK:
            CLIENTS.pop(evict, None)
    return slot, taken


# =====================================================================
# Entrada de los mandos -> juego
# =====================================================================
def handle_pad_packet(cid: str, slot: int, msg: dict):
    if slot not in ALL_SLOTS:
        return
    t = msg.get("t")
    poke_idle()
    profile = get_effective_profile(cid)
    if slot not in SCREEN_SLOTS and profile not in ("hub", "lobby", "media", "custom"):
        return  # J5-J12 no tienen teclas ni mando virtual en los juegos de pantalla
    binds = get_binds_for_profile(profile, slot)
    is_cyber_arena = (profile == "cyberarena4p" and len(GAME_CLIENTS) > 0)

    if t == "mode":
        with STATE_LOCK:
            if cid in CLIENTS:
                CLIENTS[cid]["mode_override"] = str(msg.get("mode", "auto"))
        release_client_inputs(cid)
        return

    if profile.startswith("gamepad"):
        # Juegos con mando: cada celular maneja su propio mando Xbox virtual
        if t == "stick":
            vpad_axes(slot, float(msg.get("lx", 0.0)), float(msg.get("ly", 0.0)), float(msg.get("rx", 0.0)), 0.0)
        elif t == "act":
            code = gamepad_maps().get(profile, {}).get(str(msg.get("act", "")))
            if code is not None:
                vpad_button(slot, code, bool(msg.get("down", False)))
        return

    if t == "stick":
        lx = float(msg.get("lx", 0.0))
        ly = float(msg.get("ly", 0.0))
        rx = float(msg.get("rx", 0.0))
        ry = float(msg.get("ry", 0.0))
        broadcast_to_games({"t": "stick", "slot": slot, "lx": lx, "ly": ly, "rx": rx, "ry": ry})
        if is_cyber_arena or not binds:
            sync_x11_keys_for_client(cid, new_stick_keys=set())
            return
        if profile == "armagetron":
            # Motos de luz: ◀ ▶ giran una sola vez por toque (pulso; mantener no da vueltas),
            # ▼ frena mientras se mantiene y ▲ sube en el menú (J1)
            hdir = -1 if lx < -0.5 else 1 if lx > 0.5 else 0
            with STATE_LOCK:
                c = CLIENTS.get(cid)
                prev = c.get("moto_dir", 0) if c else 0
                if c:
                    c["moto_dir"] = hdir
            if hdir and hdir != prev:
                turn = binds.get("turnL" if hdir < 0 else "turnR")
                if turn:
                    pulse_key(turn)
            held = {binds.get("down")} if ly > 0.5 else {binds.get("up")} if ly < -0.5 else set()
            held.discard(None)
            sync_x11_keys_for_client(cid, new_stick_keys=held)
            return
        th = 0.26
        new_stick = set()
        if profile in ONE_BUTTON_KEYS:
            if ly < -th:
                new_stick.add(binds.get("up"))
        else:
            if ly < -th:
                new_stick.add(binds.get("up"))
            elif ly > th:
                new_stick.add(binds.get("down"))
            if lx < -th:
                new_stick.add(binds.get("left"))
            elif lx > th:
                new_stick.add(binds.get("right"))
        new_stick.discard(None)
        sync_x11_keys_for_client(cid, new_stick_keys=new_stick)
        # Girar la cabeza (rx) es analógico: lo aplica el hilo de giros (ratón suave o tecla a pulsos)
        set_turn(cid, rx if (profile in TURN_PROFILES or (binds and binds.get("turnL"))) else 0.0)

    elif t == "aim":
        dx = float(msg.get("dx", 0.0))
        dy = float(msg.get("dy", 0.0))
        broadcast_to_games({"t": "aim", "slot": slot, "dx": dx, "dy": dy})
        if is_cyber_arena:
            return
        if (profile == "fps1p" and slot == 1) or (profile == "openarena4p" and slot == 1) \
                or (profile == "tanktrouble" and slot == 3) or profile in ("media", "hedgewars"):
            # media y Hedgewars: el touchpad del celular mueve el ratón
            move_x11_mouse_rel(dx, dy)
        elif profile == "openarena4p" and binds:
            # J2-J4 miran con teclas: a los lados gira, arriba/abajo mira arriba/abajo
            for key, secs in look_keys_for_aim(binds, dx, dy):
                if secs is None:
                    pulse_key(key)
                else:
                    pulse_key_more(key, secs)

    elif t == "act":
        # Acciones del mando: up, down, left, right, turnL, turnR, fire, zoom, jump, reload, weapon, crouch, start, select
        act = str(msg.get("act", ""))
        down = bool(msg.get("down", False))
        if profile == "lobby":
            # Sala de jugadores: START empieza, PAUSA cancela, cualquier otro botón = «¡listo!»
            if down:
                with STATE_LOCK:
                    if act == "start":
                        LOBBY["start"] = True
                    elif act == "select":
                        LOBBY["cancel"] = True
                    else:
                        LOBBY["ready"].add(slot)
                    ready = sorted(LOBBY["ready"])
                broadcast_to_pads({"t": "lobby", "ready": ready})
            return
        broadcast_to_games({"t": "act", "slot": slot, "act": act, "down": down})
        if is_cyber_arena and act != "select":
            return
        if profile in ("blocked", "custom"):
            return  # los juegos propios reciben los botones solo por WebSocket

        if act == "click":
            if profile in ("media", "hedgewars") and down:
                click_x11_mouse_btn(1)  # toque en el touchpad del celular
            return
        if act == "start":
            key = (binds or {}).get("start", "Return")
        elif act == "select":
            key = (binds or {}).get("select", "Escape")
        elif profile == "armagetron" and act in ("turnL", "turnR"):
            if down and binds and binds.get(act):
                pulse_key(binds[act])  # un toque = un giro de 90°
            return
        elif profile == "hedgewars" and act == "weapon":
            sync_mouse_btn_for_client(cid, 3, down)  # clic derecho: menú de armas
            return
        elif profile == "fps1p" and slot == 1 and act in ("fire", "zoom"):
            sync_mouse_btn_for_client(cid, 1 if act == "fire" else 3, down)
            return
        elif profile == "fps1p" and slot == 1 and act == "weapon":
            if down:
                click_x11_mouse_btn(5)  # rueda: siguiente arma
            return
        elif profile == "tanktrouble" and slot == 3 and act in ("fire", "jump", "weapon"):
            sync_mouse_btn_for_client(cid, 1, down)
            return
        else:
            key = binds.get(act, "") if binds else ""
        if key:
            set_btn_key(cid, key, down)

    elif t == "mbtn":
        btn = int(msg.get("btn", 1))
        down = bool(msg.get("down", False))
        act = "fire" if btn == 1 else "zoom"
        handle_pad_packet(cid, slot, {"t": "act", "act": act, "down": down})


# =====================================================================
# Red, QR y catálogo de apps
# =====================================================================
def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def build_qr_svg(url: str) -> str:
    try:
        import qrcode
        import qrcode.image.svg
        qr = qrcode.QRCode(box_size=8, border=2)
        qr.add_data(url)
        qr.make(fit=True)
        img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
        buf = io.BytesIO()
        img.save(buf)
        return buf.getvalue().decode("utf-8")
    except Exception:
        return ""


NATIVOS = HOME / ".local/share/centro-multimedia/sistema/juegos-nativos"
SLOT_ARG_APPS = {"armagetron", "frozenbubble"}  # reciben los jugadores conectados: «1,3»


def connected_slots() -> list:
    """Jugadores con celular conectado ahora mismo (1-4, en orden; para los juegos nativos)."""
    with STATE_LOCK:
        return sorted({v["slot"] for v in CLIENTS.values()
                       if v.get("ws") is not None and v.get("slot") in SCREEN_SLOTS})


APPS = {
    "cyberarena4p": ["brave-browser", "--autoplay-policy=no-user-gesture-required", "--app=http://127.0.0.1:19870/shooter4p.html"],
    "openarena4p": [str(HOME / ".local/opt/spearmint/run_openarena_4p.sh")],
    "gunmayhem2": ["brave-browser", "--app=https://www.crazygames.com/game/gun-mayhem-2"],
    "gunmayhem1": ["brave-browser", "--app=https://www.crazygames.com/game/gun-mayhem"],
    "tanktrouble": ["brave-browser", "--app=https://tanktrouble.com"],

    "bombsquad": [str(HOME / ".local/opt/bombsquad/run_bombsquad.sh")],
    "supertuxkart": ["supertuxkart"],
    # Juegos nativos de la Fase 4: el lanzador abre una vista por celular conectado (SLOT_ARG_APPS)
    "armagetron": [str(NATIVOS / "lanzar.sh"), "armagetron"],
    "frozenbubble": [str(NATIVOS / "lanzar.sh"), "frozenbubble"],
    "hedgewars": ["hedgewars"],
    # Juegos propios del hub (sin internet)
    **{g: ["brave-browser", "--autoplay-policy=no-user-gesture-required",
           f"--app=http://127.0.0.1:19870/{g}.html"] for g in CUSTOM_GAMES},
    "gamingcouch": ["brave-browser", "--app=https://gamingcouch.com"],
    "padconsole": ["brave-browser", "--app=https://padconsole.com"],

    "fireboy": ["brave-browser", "--app=https://www.crazygames.com/game/fireboy-and-watergirl-the-forest-temple"],
    "minibattles": ["brave-browser", "--app=https://poki.com/es/g/minibattles"],
    "basketrandom": ["brave-browser", "--app=https://www.crazygames.com/game/basket-random"],

    "stremio": ["sh", "-c", "(pgrep -f stremio-service >/dev/null || nohup stremio-service >/dev/null 2>&1 &); exec brave-browser --app=https://web.stremio.com"],
    "iptvnator": [str(HOME / ".local/opt/iptvnator/iptvnator"), "--no-sandbox"],
    "ytcinema": ["brave-browser", "--app=https://www.youtube.com"],
    "plutotv": ["brave-browser", "--app=https://pluto.tv"],
    "vix": ["brave-browser", "--app=https://vix.com"],
    "offline_videos": ["thunar", str(HOME / "Vídeos")],

    "spotify": ["brave-browser", "--app=https://open.spotify.com"],
    "ytmusic": ["brave-browser", "--app=https://music.youtube.com"],

    "colonist": ["brave-browser", "--app=https://colonist.io"],
    "lichess": ["brave-browser", "--app=https://lichess.org"],
    "garticphone": ["brave-browser", "--app=https://garticphone.com/es"],
    "skribbl": ["brave-browser", "--app=https://skribbl.io"],
    "crazygames": ["brave-browser", "--app=https://www.crazygames.com/t/2-player"],
    "poki": ["brave-browser", "--app=https://poki.com/es/2-jugadores"],

    "localsend": ["localsend_app"],
    "vscode": ["code"],
    "geany": ["geany"],
    "terminal": ["xfce4-terminal"],
    "files": ["thunar", str(HOME)],
}


def file_rev(name: str) -> int:
    """Fecha de modificación de un archivo publicado: el hub y los mandos se recargan solos al desplegar."""
    try:
        return int((BASE_DIR / name).stat().st_mtime)
    except OSError:
        return 0


# =====================================================================
# Videos descargados (galería del hub) y descargas pedidas desde el celular
# =====================================================================
VIDEO_DIR = HOME / "Vídeos"
THUMB_DIR = HOME / ".cache/centro-multimedia/miniaturas"
VIDEO_EXT = {".mp4", ".mkv", ".webm", ".mov", ".m4v", ".avi"}
PARTIAL_RE = re.compile(r"\.(part|ytdl|temp)(\.|$)|\.f\d+\.\w+$", re.I)  # descargas a medias de yt-dlp
THUMB_LOCK = threading.Lock()       # una miniatura a la vez (4 GB de RAM)
BAJAR_VIDEO = HOME / ".local/bin/bajar-video"
DOWNLOAD = {"active": False, "title": "", "pct": None, "started": 0.0, "last": None}
DOWNLOAD_LOCK = threading.Lock()
URL_RE = re.compile(r"^https?://[^\s\"'<>]{4,500}$")
MPV_INPUT = CONFIG_DIR / "mpv-input.conf"


def list_videos() -> list:
    out = []
    try:
        files = [f for f in VIDEO_DIR.rglob("*")
                 if f.is_file() and f.suffix.lower() in VIDEO_EXT and not PARTIAL_RE.search(f.name)]
    except OSError:
        files = []
    for f in files:
        try:
            st = f.stat()
        except OSError:
            continue
        vid = hashlib.sha1(str(f.relative_to(VIDEO_DIR)).encode("utf-8")).hexdigest()[:16]
        meta = {}
        try:
            meta = json.loads((THUMB_DIR / f"{vid}.json").read_text())
        except (OSError, ValueError):
            pass
        out.append({"id": vid, "title": f.stem, "folder": "" if f.parent == VIDEO_DIR else f.parent.name,
                    "mb": round(st.st_size / 1e6), "mtime": int(st.st_mtime), "dur": meta.get("dur"), "_path": f})
    out.sort(key=lambda v: -v["mtime"])
    return out


def find_video(vid: str):
    for v in list_videos():
        if v["id"] == vid:
            return v
    return None


def video_thumb(v: dict):
    """Miniatura JPEG 480 px (ffmpeg, se guarda en ~/.cache) y duración (ffprobe). None si falla."""
    jpg = THUMB_DIR / f"{v['id']}.jpg"
    if jpg.exists():
        return jpg
    with THUMB_LOCK:
        if jpg.exists():
            return jpg
        THUMB_DIR.mkdir(parents=True, exist_ok=True)
        dur = None
        try:
            out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                  str(v["_path"])], capture_output=True, text=True, timeout=15).stdout.strip()
            dur = int(float(out))
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        seek = max(1, min(30, (dur or 10) // 5))
        try:
            subprocess.run(["nice", "-n", "10", "ffmpeg", "-nostdin", "-loglevel", "error", "-ss", str(seek),
                            "-i", str(v["_path"]), "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "5", "-y", str(jpg)],
                           capture_output=True, timeout=40)
        except (OSError, subprocess.SubprocessError):
            pass
        try:
            (THUMB_DIR / f"{v['id']}.json").write_text(json.dumps({"dur": dur}))
        except OSError:
            pass
    return jpg if jpg.exists() else None


def mpv_command(path: Path) -> list:
    """mpv a pantalla completa; ATRÁS (Esc) cierra el video y OK (Enter) pausa."""
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        if not MPV_INPUT.exists():
            MPV_INPUT.write_text("ESC quit\nENTER cycle pause\nKP_ENTER cycle pause\n")
    except OSError:
        pass
    return ["mpv", "--fs", "--force-window=immediate", "--keep-open=no", "--osd-duration=2500",
            "--osd-font-size=44", f"--input-conf={MPV_INPUT}", f"--title={path.stem}", str(path)]


def start_download(url: str, sock=None) -> str:
    """Descarga un video con bajar-video (yt-dlp, 720p) a ~/Vídeos/Viajes y avisa a los celulares al terminar."""
    if not URL_RE.match(url):
        return "Eso no parece un enlace de video (debe empezar por https://)"
    if not BAJAR_VIDEO.exists():
        return "Falta el programa bajar-video en el Mac"
    with DOWNLOAD_LOCK:
        if DOWNLOAD["active"]:
            return "Ya se está bajando otro video; espera a que termine"
        DOWNLOAD.update(active=True, title="", pct=None, started=time.time())
    threading.Thread(target=_download_worker, args=(url,), daemon=True, name="descarga").start()
    return ""


def _download_worker(url: str):
    title, ok, err = "", False, ""
    try:
        proc = subprocess.Popen(["nice", "-n", "10", str(BAJAR_VIDEO), "--no-playlist", "--newline", url],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
                                env={**os.environ, "HOME": str(HOME)}, start_new_session=True)
        deadline = time.time() + 3 * 3600
        for line in proc.stdout:
            m = (re.search(r"Destination: .*/([^/]+?)(?:\.f\d+)?\.\w+$", line.strip())
                 or re.search(r"\[download\] .*/([^/]+?)\.\w+ has already been downloaded", line))
            if m:
                title = m.group(1)
                DOWNLOAD["title"] = title
            m = re.search(r"\[download\]\s+([\d.]+)%", line)
            if m:
                DOWNLOAD["pct"] = float(m.group(1))
            if "ERROR" in line:
                err = line.strip()[-160:]
            if time.time() > deadline:
                proc.kill()
                err = "tardó demasiado"
                break
        ok = proc.wait(timeout=60) == 0 and not err
    except Exception as e:  # noqa: BLE001 — cualquier fallo se le avisa a la familia
        err = type(e).__name__
    finally:
        with DOWNLOAD_LOCK:
            DOWNLOAD.update(active=False, pct=None, last={"ok": ok, "title": title, "error": err, "ts": time.time()})
    if ok:
        health_event(f"video descargado: {title}")
        broadcast_to_pads({"t": "notice", "text": f"✅ Video listo: {title[:60]}"})
    else:
        LOG.warning("Descarga fallida (%s): %s", url, err)
        broadcast_to_pads({"t": "notice", "text": "❌ No se pudo bajar ese video"})


# =====================================================================
# Karaoke con puntaje: letra sincronizada de LRCLIB + audio de YouTube guardado en el Mac
# (la primera vez se baja; después la canción funciona sin internet)
# =====================================================================
YTDLP = HOME / ".local/bin/yt-dlp"
# El IPv6 de la casa a veces no responde (2026-11-14: la búsqueda tardaba 2 min 42 s y se cortaba a los 60 s;
# por IPv4 tarda 2 s). YouTube funciona igual por IPv4.
YTDLP_NET = ["--force-ipv4"]
# Lo mismo para urllib (LRCLIB, búsqueda del karaoke): Python prueba las direcciones en orden y con el IPv6
# caído esperaba los 12 s del timeout antes de pasar a IPv4 (búsqueda de 24 s). IPv4 primero; IPv6 queda de respaldo.
_getaddrinfo_orig = socket.getaddrinfo


def _getaddrinfo_ipv4_primero(*args, **kwargs):
    return sorted(_getaddrinfo_orig(*args, **kwargs), key=lambda r: r[0] != socket.AF_INET)


socket.getaddrinfo = _getaddrinfo_ipv4_primero
KARAOKE_DIR = HOME / ".cache/centro-multimedia/karaoke"
LRCLIB_API = "https://lrclib.net/api"
LRCLIB_UA = "CentroMultimedia/1.0 (karaoke casero)"
KARAOKE_JOBS = {}                     # clave -> {"state", "msg", "error", "ts"}
KARAOKE_LOCK = threading.Lock()
KARAOKE_DL = threading.Semaphore(1)   # una canción bajando a la vez
# Un solo yt-dlp a la vez, sea buscando o bajando: cada uno es un Python de ~60 MB que ocupa un núcleo,
# y con dos juegos pidiendo música a la vez se juntaban varios (el Mac tiene 4 GB y 2 núcleos)
YT_LOCK = threading.Lock()
AUDIO_EXT = {".m4a": "audio/mp4", ".webm": "audio/webm", ".opus": "audio/ogg", ".mp3": "audio/mpeg"}
LRC_TAG = re.compile(r"\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]")
KEY_RE = re.compile(r"^[a-z0-9-]{1,90}$")
YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
# Versiones que no calzan con la letra de la grabación original
BAD_AUDIO = ("karaoke", "instrumental", "cover", "en vivo", "live", "remix", "8d", "slowed", "sped up",
             "acapella", "a capella", "tutorial", "reaccion", "reaction", "letra karaoke", "pista")


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or ""))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def karaoke_key(artist: str, title: str) -> str:
    return (re.sub(r"\s+", "-", _norm(f"{artist} {title}")) or "cancion")[:90]


def parse_lrc(text: str) -> list:
    """Letra LRC -> [{"t": segundos, "text": línea}] en orden (las líneas vacías marcan pausas)."""
    out = []
    for raw in (text or "").splitlines():
        tags, pos = [], 0
        while True:
            m = LRC_TAG.match(raw, pos)
            if not m:
                break
            tags.append(int(m.group(1)) * 60 + float(m.group(2).replace(":", ".")))
            pos = m.end()
        line = raw[pos:].strip()
        for t in tags:
            out.append({"t": round(t, 2), "text": line})
    out.sort(key=lambda x: x["t"])
    return out


def _words_found(have: str, want: str) -> float:
    """Qué parte de las palabras de `want` aparece en `have` (0-1)."""
    wh, ww = set(_norm(have).split()), set(_norm(want).split())
    return len(wh & ww) / max(1, len(ww))


def lrclib_get(path: str, params: dict):
    import urllib.error
    import urllib.request
    from urllib.parse import urlencode
    req = urllib.request.Request(f"{LRCLIB_API}/{path}?{urlencode(params)}", headers={"User-Agent": LRCLIB_UA})
    try:
        with urllib.request.urlopen(req, timeout=12) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def lrclib_pick(items, artist: str, title: str):
    """De los resultados de LRCLIB, la letra sincronizada que mejor calza con artista y título."""
    best, best_score = None, 0.0
    for it in items or []:
        if not it.get("syncedLyrics") or it.get("instrumental"):
            continue
        ts = _words_found(it.get("trackName", ""), title)
        if ts < 0.6:
            continue
        score = ts * 2 + _words_found(it.get("artistName", ""), artist)
        if score > best_score:
            best, best_score = it, score
    return best if best_score >= 1.6 else None


def lrclib_find(artist: str, title: str):
    try:
        exact = lrclib_get("get", {"artist_name": artist, "track_name": title})
        if exact and exact.get("syncedLyrics") and not exact.get("instrumental"):
            return exact
    except Exception as e:  # noqa: BLE001 — se intenta con la búsqueda
        LOG.info("LRCLIB get: %s", e)
    for params in ({"track_name": title, "artist_name": artist}, {"q": f"{artist} {title}"}):
        hit = lrclib_pick(lrclib_get("search", params), artist, title)
        if hit:
            return hit
    return None


def karaoke_search(q: str) -> list:
    """Canción libre: hasta 6 canciones con letra sincronizada para lo que escribió alguien en el celular."""
    seen, out = set(), []
    for it in lrclib_get("search", {"q": q}) or []:
        if not it.get("syncedLyrics") or it.get("instrumental"):
            continue
        k = _norm(it.get("artistName", "")) + "|" + _norm(it.get("trackName", ""))
        if k in seen:
            continue
        seen.add(k)
        out.append({"artist": it.get("artistName", ""), "title": it.get("trackName", ""),
                    "duration": it.get("duration")})
        if len(out) >= 6:
            break
    return out


def yt_candidates(query: str, n: int = 8) -> list:
    cmd = ["nice", "-n", "10", str(YTDLP), *YTDLP_NET, "--flat-playlist", "--no-warnings", "--print",
           "%(id)s\t%(duration)s\t%(channel)s\t%(title)s", f"ytsearch{n}:{query}"]
    with YT_LOCK:
        out = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=60,
                             env={**os.environ, "HOME": str(HOME)}).stdout
    res = []
    for line in out.splitlines():
        parts = line.split("\t")
        if len(parts) < 4 or not YT_ID_RE.match(parts[0]):
            continue
        try:
            dur = float(parts[1])
        except ValueError:
            continue
        res.append({"id": parts[0], "duration": dur, "channel": parts[2], "title": parts[3]})
    return res


def pick_audio(cands: list, duration: float):
    """La versión de YouTube que calza con la letra: misma duración (la letra se sincronizó con la
    grabación original) y nada de «karaoke», «en vivo», «cover»… Las «- Topic» son la grabación del disco."""
    best, best_cost = None, 1e9
    for c in cands:
        name = f" {_norm(c['title'])} "
        cost = abs(c["duration"] - duration)
        if any(f" {w} " in name for w in BAD_AUDIO):
            cost += 30
        if str(c.get("channel", "")).endswith(" - Topic"):
            cost -= 1.5
        elif " audio " in name:
            cost -= 0.5
        if cost < best_cost:
            best, best_cost = c, cost
    if best is None or best_cost > 15:
        return None
    return {**best, "diff": round(abs(best["duration"] - duration), 1)}


def yt_download_audio(vid: str) -> Path:
    if not YT_ID_RE.match(vid):
        raise ValueError("id")
    KARAOKE_DIR.mkdir(parents=True, exist_ok=True)
    cmd = ["nice", "-n", "10", str(YTDLP), *YTDLP_NET, "--no-playlist", "--no-warnings", "-f", "ba[ext=m4a]/ba",
           "-o", str(KARAOKE_DIR / "%(id)s.%(ext)s"), f"https://www.youtube.com/watch?v={vid}"]
    with YT_LOCK:
        subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=300,
                       env={**os.environ, "HOME": str(HOME)})
    for p in KARAOKE_DIR.glob(f"{vid}.*"):
        if p.suffix in AUDIO_EXT and not PARTIAL_RE.search(p.name):
            return p
    raise RuntimeError("no se bajó el audio")


def karaoke_cached(key: str):
    if not KEY_RE.match(key or ""):
        return None
    try:
        meta = json.loads((KARAOKE_DIR / f"{key}.json").read_text(encoding="utf-8"))
        if (KARAOKE_DIR / meta["audio"]).is_file():
            return meta
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def _karaoke_job(key: str, artist: str, title: str):
    def st(state, msg="", error=""):
        with KARAOKE_LOCK:
            KARAOKE_JOBS[key] = {"state": state, "msg": msg, "error": error, "ts": time.time()}
    try:
        st("letra", "Buscando la letra…")
        lr = lrclib_find(artist, title)
        lines = parse_lrc(lr["syncedLyrics"]) if lr else []
        if sum(1 for x in lines if x["text"]) < 4:
            return st("error", error="sin_letra")
        artist, title = lr.get("artistName") or artist, lr.get("trackName") or title
        duration = float(lr.get("duration") or 0) or lines[-1]["t"] + 5
        st("buscando", "Buscando la canción…")
        cands = yt_candidates(f"{artist} {title} audio")
        pick = pick_audio(cands, duration)
        if not pick or pick["diff"] > 4:
            pick = pick_audio(cands + yt_candidates(f"{artist} {title}"), duration) or pick
        if not pick:
            return st("error", error="sin_audio")
        st("bajando", "Bajando la canción…")
        with KARAOKE_DL:
            audio = yt_download_audio(pick["id"])
        meta = {"key": key, "artist": artist, "title": title, "duration": duration, "lines": lines,
                "video": pick["id"], "video_title": pick["title"], "diff": pick["diff"],
                "audio": audio.name, "ts": int(time.time())}
        tmp = KARAOKE_DIR / f"{key}.tmp"
        tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        tmp.replace(KARAOKE_DIR / f"{key}.json")
        LOG.info("Karaoke: lista «%s - %s» (%s, %.1f s de diferencia)", artist, title, pick["id"], pick["diff"])
        st("listo")
    except Exception as e:  # noqa: BLE001 — la pantalla ofrece el video de karaoke de YouTube
        LOG.warning("Karaoke: no se pudo preparar «%s - %s»: %s", artist, title, e)
        st("error", error="red" if isinstance(e, OSError) else "fallo")


def karaoke_song(artist: str, title: str) -> dict:
    """Canción lista (letra + audio) o preparándose en segundo plano; la pantalla pregunta cada segundo."""
    key = karaoke_key(artist, title)
    meta = karaoke_cached(key)
    if meta:
        return {"key": key, "state": "listo", "meta": meta}
    with KARAOKE_LOCK:
        job = KARAOKE_JOBS.get(key)
        running = job and job["state"] not in ("error", "listo") and time.time() - job["ts"] < 360
        fresh_error = job and job["state"] == "error" and time.time() - job["ts"] < 5
        if not running and not fresh_error:
            KARAOKE_JOBS[key] = {"state": "letra", "msg": "Buscando la letra…", "error": "", "ts": time.time()}
            threading.Thread(target=_karaoke_job, args=(key, artist, title), daemon=True, name="karaoke").start()
        job = dict(KARAOKE_JOBS[key])
    return {"key": key, **job}


# Canciones obligatorias: los géneros con «obligatorio: true» en assets/canciones.js se bajan solos
# (una vez, en segundo plano) para que siempre estén listas aunque no haya internet.
# sistema/karaoke-obligatorias.py las baja y las prueba a mano.
CANCIONES_JS = BASE_DIR / "assets/canciones.js"
SONG_RE = re.compile(r'^\s*\[\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]', re.M)


def karaoke_obligatorias() -> list:
    """[(artista, título)] de los géneros marcados como obligatorios en el catálogo."""
    try:
        js = CANCIONES_JS.read_text(encoding="utf-8")
    except OSError:
        return []
    out = []
    for gid in re.findall(r'\{\s*id:\s*"([a-z0-9_]+)"[^\n]*\bobligatorio:\s*true', js):
        m = re.search(rf'^\s*{gid}:\s*\[(.*?)^\s*\],', js, re.S | re.M)
        for title, artist in SONG_RE.findall(m.group(1) if m else ""):
            out.append((json.loads(f'"{artist}"'), json.loads(f'"{title}"')))
    return out


def karaoke_esperar(artist: str, title: str, limite: float = 420) -> dict:
    """Prepara una canción y espera a que quede lista (o falle)."""
    fin = time.time() + limite
    while True:
        r = karaoke_song(artist, title)
        if r.get("state") in ("listo", "error") or time.time() > fin:
            return r
        time.sleep(3)


TEMP_FRESCO = 78        # °C: el trabajo de fondo (bajar canciones) espera a que el Mac baje de aquí
TEMP_ESPERA_MAX = 900   # s: después de esto sigue igual (no se queda esperando para siempre)


def esperar_mac_fresco(dormir=time.sleep, leer=None):
    """Antes de bajar cada canción de fondo: si la CPU pasa de TEMP_FRESCO °C (yt-dlp + Node usan
    ~120 % de CPU), espera a que se enfríe. El 2026-11-29 el Mac llegó a 87 °C bajando 36 canciones
    seguidas mientras cargaba la batería. Devuelve los segundos que esperó."""
    leer = leer or read_temp_c
    esperado = 0
    while esperado < TEMP_ESPERA_MAX:
        t = leer()
        if t is None or t < TEMP_FRESCO:
            break
        if esperado == 0:
            LOG.info("Karaoke: el Mac está a %d °C, la descarga espera a que se enfríe", t)
        dormir(30)
        esperado += 30
    return esperado


def _karaoke_obligatorias_loop():
    time.sleep(120)  # que el hub arranque tranquilo
    for _ in range(4):
        faltan = [(a, t) for a, t in karaoke_obligatorias() if not karaoke_cached(karaoke_key(a, t))]
        if not faltan:
            return
        LOG.info("Karaoke: bajando %d canciones obligatorias", len(faltan))
        for a, t in faltan:
            esperar_mac_fresco()
            r = karaoke_esperar(a, t)
            if r.get("state") != "listo":
                LOG.warning("Karaoke: obligatoria sin preparar «%s - %s»: %s", a, t, r.get("error") or r.get("state"))
        time.sleep(1800)  # sin internet o YouTube caído: se reintenta más tarde


# =====================================================================
# Voz del Centro Multimedia: Piper (voz neuronal sin internet, ~/.local/opt/piper)
# El binguero, los dichos del tejo y las preguntas. Cada frase se genera una vez y queda guardada.
#
# Narradores regionales (?v=paisa, costeno…): no existe voz colombiana para Piper, así que cada región
# se arma con (1) una de las dos voces latinas, (2) su ritmo y su «cantadito» (length/noise_w),
# (3) un tono propio (rubberband, sin efecto ardilla) y (4) el texto escrito como se pronuncia
# allá: el costeño se come la «s» («está» → «etá», «los pinos» → «lo pino»), «pescado» → «pescao»,
# «usted» → «usté», «para» → «pa». La jerga la ponen los juegos; aquí solo va el acento.
# =====================================================================
PIPER = HOME / ".local/opt/piper/piper"
PIPER_VOCES = HOME / ".local/opt/piper/voces"
PIPER_VOZ = PIPER_VOCES / "es_MX-ald-medium.onnx"
VOZ_DIR = HOME / ".cache/centro-multimedia/voz"
TTS_LOCK = threading.Lock()
TTS_URGENTES = {"n": 0}          # frases que un juego necesita YA: la precarga les cede el paso
TTS_URG_LOCK = threading.Lock()
TTS_COLA = deque()               # precarga pendiente: (texto, rapidez, región)
TTS_COLA_LOCK = threading.Lock()
TTS_COLA_MAX = 400
TTS_OBRERO = {"vivo": False}     # un solo hilo de precarga para todos los juegos
TTS_NICE = ["nice", "-n", "12"]  # la precarga no le quita CPU al juego
TTS_TEMP_MAX = 88                # °C: por encima, la precarga descansa 6 s entre frases

# modelo · lento (× length_scale: >1 más pausado) · cantado (noise_w: más = más melódico)
# expresion (noise_scale) · tono (semitonos) · acento (reglas de pronunciación, ver acento_region)
# Si falta es_MX-claude-high se usa la voz de siempre (con el tono de la región igual).
VOCES_REGION = {
    "paisa":         {"modelo": "es_MX-ald-medium",  "lento": 0.94, "cantado": 1.15, "expresion": 0.75, "tono": 1.5,
                      "acento": ["pa"]},
    "costeno":       {"modelo": "es_MX-claude-high", "lento": 0.84, "cantado": 1.0,  "expresion": 0.75, "tono": 0.5,
                      "acento": ["pa", "s", "ao", "d"]},
    "rolo":          {"modelo": "es_MX-claude-high", "lento": 1.0,  "cantado": 0.6,  "expresion": 0.6,  "tono": -0.5,
                      "acento": []},
    "boyaco":        {"modelo": "es_MX-ald-medium",  "lento": 1.14, "cantado": 0.9,  "expresion": 0.6,  "tono": -2.0,
                      "acento": ["pa"]},
    "pastuso":       {"modelo": "es_MX-ald-medium",  "lento": 1.1,  "cantado": 1.25, "expresion": 0.7,  "tono": 2.5,
                      "acento": []},
    "valluno":       {"modelo": "es_MX-claude-high", "lento": 0.9,  "cantado": 1.1,  "expresion": 0.72, "tono": 1.0,
                      "acento": ["pa", "s_suave", "d"]},
    "santandereano": {"modelo": "es_MX-ald-medium",  "lento": 0.92, "cantado": 0.7,  "expresion": 0.8,  "tono": -1.0,
                      "acento": ["pa"], "volumen": 1.15},
    "llanero":       {"modelo": "es_MX-claude-high", "lento": 0.98, "cantado": 1.05, "expresion": 0.7,  "tono": -2.0,
                      "acento": ["pa", "ao", "d", "s_suave"]},
    "pacifico":      {"modelo": "es_MX-ald-medium",  "lento": 1.02, "cantado": 1.1,  "expresion": 0.72, "tono": -3.0,
                      "acento": ["pa", "s", "ao", "d"]},
}

_VOC = "aeiouáéíóúü"
_TILDE = {"a": "á", "e": "é", "i": "í", "o": "ó", "u": "ú"}
_NUMEROS_CON_S = {"dos", "tres", "seis", "dieciséis", "veintidós", "veintitrés", "veintiséis"}


def _palabra_acento(w: str, reglas) -> str:
    """Una palabra como suena en la región. Respeta la mayúscula inicial."""
    low = w.lower()
    if len(low) < 2:
        return w
    out = low
    if "d" in reglas and len(out) > 3 and re.search(r"[aeiu]d$", out) and not re.search(r"[áéíóú]", out):
        out = out[:-2] + _TILDE[out[-2]]                      # usted → usté · verdad → verdá · salud → salú
    if "ao" in reglas and len(out) > 4:
        out = re.sub(r"([^aeiou])ado(s?)$", r"\1ao\2", out)   # pescado → pescao · cansados → cansaos
    if low in _NUMEROS_CON_S:
        return w                                               # en el bingo los números se dicen completos
    if "s" in reglas:
        out = re.sub(r"s(?=[bcdfgjklmnpqrtvyz])", "", out)    # s al final de sílaba casi no suena: está → etá
        if len(out) > 2 and out.endswith("s") and out[-2] in _VOC:
            out = out[:-1]                                     # las mismas → la mima
    elif "s_suave" in reglas:
        out = re.sub(r"s(?=[ctpk])", "", out)                  # solo antes de c/t/p: está → etá, busca → buca
    if w[0].isupper():
        out = out[0].upper() + out[1:]
    return out


def acento_region(texto: str, region: str) -> str:
    """El texto escrito como se pronuncia en la región (solo para la voz; en pantalla va bien escrito)."""
    reglas = (VOCES_REGION.get(region) or {}).get("acento") or []
    texto = texto.replace("'", "").replace("’", "")             # «pa'» → «pa» (Piper no lee el apóstrofo)
    if not reglas:
        return texto
    if "pa" in reglas:
        texto = re.sub(r"\b([Pp])ara el\b", r"\1al", texto)        # para el → pa'l
        texto = re.sub(r"\b([Pp])ara\b", r"\1a", texto)            # para → pa
    return re.sub(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+", lambda m: _palabra_acento(m.group(0), reglas), texto)


def _voz_modelo(region: str):
    v = VOCES_REGION.get(region)
    if v:
        m = PIPER_VOCES / (v["modelo"] + ".onnx")
        if m.exists():
            return m
    return PIPER_VOZ


def tts_file(texto: str, rapidez: float = 1.0, urgente: bool = True, region: str = ""):
    """WAV con la frase dicha por Piper (o None si Piper no está). `rapidez` > 1 = más lento.
    `region`: narrador regional (VOCES_REGION); vacío = la voz de siempre."""
    if urgente:
        with TTS_URG_LOCK:
            TTS_URGENTES["n"] += 1
        try:
            return _tts_file(texto, rapidez, region)
        finally:
            with TTS_URG_LOCK:
                TTS_URGENTES["n"] -= 1
    return _tts_file(texto, rapidez, region, fondo=True)


def _tts_file(texto: str, rapidez: float = 1.0, region: str = "", fondo: bool = False):
    """`fondo`: frase de precarga. Piper y ffmpeg van con prioridad baja (nice) para no quitarle
    los 2 núcleos al juego que está en pantalla."""
    texto = re.sub(r"\s+", " ", str(texto or "")).strip()[:300]
    rapidez = max(0.6, min(1.8, float(rapidez or 1.0)))
    region = region if region in VOCES_REGION else ""
    modelo = _voz_modelo(region)
    if not texto or not PIPER.exists() or not modelo.exists():
        return None
    clave = f"{rapidez:.2f}|{texto}" if not region else f"{region}|{rapidez:.2f}|{texto}"
    out = VOZ_DIR / (hashlib.sha1(clave.encode("utf-8")).hexdigest()[:24] + ".wav")
    if out.is_file():
        return out
    with TTS_LOCK:  # Piper usa los 2 núcleos: una frase a la vez
        if out.is_file():
            return out
        VOZ_DIR.mkdir(parents=True, exist_ok=True)
        tmp = out.with_name(out.stem + ".tmp.wav")
        v = VOCES_REGION.get(region) or {}
        args = [str(PIPER), "--model", str(modelo), "--output_file", str(tmp),
                "--length_scale", f"{rapidez * v.get('lento', 1.0):.2f}", "--sentence_silence", "0.2"]
        if v:
            args += ["--noise_w", f"{v['cantado']:.2f}", "--noise_scale", f"{v['expresion']:.2f}"]
        if fondo:
            args = TTS_NICE + args
        try:
            subprocess.run(args, input=acento_region(texto, region).encode("utf-8"), capture_output=True, timeout=40)
        except (OSError, subprocess.TimeoutExpired) as e:
            LOG.warning("Piper falló: %s", e)
            return None
        if not (tmp.is_file() and tmp.stat().st_size > 2000):
            tmp.unlink(missing_ok=True)
            return None
        if v.get("tono") or v.get("volumen"):
            _tts_timbre(tmp, v, fondo)
        tmp.replace(out)
        return out


def _tts_timbre(wav, v: dict, fondo: bool = False):
    """Tono propio de la región (rubberband conserva los formantes: suena a otra persona, no a ardilla)."""
    filtros = []
    if v.get("tono"):
        filtros.append(f"rubberband=pitch={2 ** (v['tono'] / 12):.4f}:formant=preserved")
    if v.get("volumen"):
        filtros.append(f"volume={v['volumen']:.2f},alimiter=limit=0.95")
    tmp2 = wav.with_name(wav.stem + ".tono.wav")
    try:
        r = subprocess.run((TTS_NICE if fondo else []) +
                           ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(wav), "-af", ",".join(filtros),
                            "-ar", "22050", "-ac", "1", str(tmp2)], capture_output=True, timeout=30)
        if r.returncode == 0 and tmp2.is_file() and tmp2.stat().st_size > 2000:
            tmp2.replace(wav)
    except (OSError, subprocess.TimeoutExpired) as e:
        LOG.warning("ffmpeg (tono de la voz) falló: %s", e)
    tmp2.unlink(missing_ok=True)


def tts_precargar(textos: list, rapidez: float = 1.0, region: str = ""):
    """Genera en segundo plano frases que el juego va a usar (p. ej. las 75 balotas del bingo).
    Cada frase es un texto (con `region`) o {"t": texto, "v": región} si cada una va con su narrador."""
    lista = []
    for t in (textos or [])[:1000]:
        if isinstance(t, dict):
            t, v = t.get("t"), str(t.get("v") or "")
        else:
            v = region
        if str(t or "").strip():
            lista.append((str(t)[:300], v))
            if len(lista) >= 200:  # máximo 200 frases útiles por pedido (las vacías no cuentan)
                break
    # Una sola cola y un solo hilo para todos los pedidos (antes: un hilo por pedido, que seguían
    # generando voces 20 minutos después de cerrar el juego, con el Mac a 90 °C y el ventilador a tope)
    with TTS_COLA_LOCK:
        for t, v in lista:
            if len(TTS_COLA) >= TTS_COLA_MAX:
                break
            TTS_COLA.append((t, rapidez, v))
        if TTS_COLA and not TTS_OBRERO["vivo"]:
            TTS_OBRERO["vivo"] = True
            threading.Thread(target=_tts_obrero, daemon=True, name="voz").start()
    return len(lista)


def tts_cancelar_precarga():
    """El juego que pidió las frases se cerró: lo pendiente se descarta (lo ya generado queda guardado
    y la próxima vez que se abra el juego la precarga sigue donde iba)."""
    with TTS_COLA_LOCK:
        n = len(TTS_COLA)
        TTS_COLA.clear()
    if n:
        LOG.info("Voz: %d frases de precarga descartadas (el juego se cerró)", n)


def _tts_obrero():
    while True:
        with TTS_COLA_LOCK:
            if not TTS_COLA:
                TTS_OBRERO["vivo"] = False
                return
            t, rapidez, v = TTS_COLA.popleft()
        while TTS_URGENTES["n"] > 0:  # la balota que se está cantando va primero
            time.sleep(0.05)
        t0 = time.time()
        try:
            tts_file(t, rapidez, urgente=False, region=v)
        except Exception:
            LOG.exception("Error generando una frase de precarga")
        gasto = time.time() - t0
        if gasto > 0.2:
            # Recién generada (no estaba guardada): un respiro igual de largo para que el Mac no se
            # caliente ni le falten núcleos al juego; con el Mac ya muy caliente, pausa larga
            caliente = (read_temp_c() or 0) >= TTS_TEMP_MAX
            time.sleep(6.0 if caliente else min(3.0, gasto))


def karaoke_cached_keys() -> list:
    try:
        return sorted(p.stem for p in KARAOKE_DIR.glob("*.json"))
    except OSError:
        return []


def get_system_status():
    bat_pct = None
    charging = False
    bat_dir = Path("/sys/class/power_supply/BAT0")
    if bat_dir.exists():
        try:
            bat_pct = int((bat_dir / "capacity").read_text().strip())
            status_txt = (bat_dir / "status").read_text().strip().lower()
            charging = status_txt in ("charging", "full")
        except Exception:
            pass

    mem_avail_gb = None
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                kb = int(line.split()[1])
                mem_avail_gb = round(kb / (1024 * 1024), 1)
                break
    except Exception:
        pass

    now = time.time()
    if now - VOLUME["ts"] > 15:
        read_volume()
    app = current_app()
    with STATE_LOCK:
        active_slots = sorted({v["slot"] for v in CLIENTS.values() if v["ws"] is not None or (now - v["ts"] < STALE_SECONDS)})
        online_slots = sorted({v["slot"] for v in CLIENTS.values() if v["ws"] is not None})
        lobby = {
            "active": LOBBY["active"] and now - LOBBY["ts"] < LOBBY_TTL,
            "app": LOBBY["app"],
            "ready": sorted(LOBBY["ready"]),
            "start": LOBBY["start"],
            "cancel": LOBBY["cancel"],
        }

    return {
        "battery": bat_pct,
        "charging": charging,
        "ram_free_gb": mem_avail_gb,
        "controllers": len(active_slots),
        "slots": active_slots,
        "online": online_slots,
        "app": app,
        "lobby": lobby,
        "volume": {"level": VOLUME["level"], "muted": VOLUME["muted"]},
        "temp": read_temp_c(),
        "wifi": read_wifi_quality(),
        "ip": get_lan_ip(),                      # el menú rehace el QR si el Mac cambia de red
        "mem_low": now - HEALTH["mem_low"] < 30,  # memoria al límite: franja de aviso en el menú
        "broken": broken_links(),
        "rev": file_rev("index.html"),
    }


# Archivos que el servidor publica; todo lo demás (server.py, vendor/, sistema/…) da 404
PUBLIC_FILES = {"/index.html", "/mando.html", "/shooter4p.html"} | {f"/{g}.html" for g in CUSTOM_GAMES}
PUBLIC_PREFIXES = ("/assets/",)


class HubHandler(SimpleHTTPRequestHandler):
    # Una conexión que no pide nada (los navegadores de los celulares abren conexiones «por si acaso»)
    # ya no deja un hilo colgado para siempre. Los WebSocket ponen su propio límite (45 s) al conectarse.
    timeout = 30

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format, *args):
        pass

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    @property
    def is_local(self) -> bool:
        return self.client_address[0] == "127.0.0.1"

    def _send_json(self, obj, code=200):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_file(self, p: Path, ctype: str):
        """Archivo con soporte de Range (el audio del karaoke se puede adelantar y atrasar)."""
        try:
            size = p.stat().st_size
        except OSError:
            return self.send_error(404)
        start, end = 0, size - 1
        m = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range", "").strip())
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
            else:
                start = max(0, size - int(m.group(2)))
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        with p.open("rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(65536, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def _handle_websocket(self, parsed):
        global GAME_FOCUSED, CURRENT_APP
        ws_key = self.headers.get("Sec-WebSocket-Key", "").strip()
        if not ws_key:
            self.send_error(400, "Missing Sec-WebSocket-Key")
            return
        qs = parse_qs(parsed.query)
        role = qs.get("role", ["pad"])[0]
        ip = self.client_address[0]
        if role == "game" and not self.is_local:
            self.send_error(403)
            return

        accept = base64.b64encode(
            hashlib.sha1((ws_key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
        ).decode("ascii")
        self.close_connection = True
        sock = self.connection
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            sock.settimeout(45.0)
        except Exception:
            pass
        ws_send(sock, (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode("ascii"))

        try:
            if role == "game":
                game_app = qs.get("app", ["cyberarena4p"])[0]
                self._game_loop(sock, game_app if game_app in APP_PROFILE else "cyberarena4p")
            else:
                self._pad_loop(sock, qs, ip)
        finally:
            _forget_send_lock(sock)

    def _game_loop(self, sock, game_app="cyberarena4p"):
        global GAME_FOCUSED, CURRENT_APP
        with STATE_LOCK:
            GAME_CLIENTS.add(sock)
            GAME_APPS[sock] = game_app
            GAME_FOCUSED = True
            CURRENT_APP = game_app
            slots_now = sorted({v["slot"] for v in CLIENTS.values() if v["ws"] is not None
                                and (game_app in FAMILY_GAMES or v["slot"] in SCREEN_SLOTS)})
        LOG.info("Juego conectado: %s", game_app)
        notify_pads_app()
        try:
            ws_send_json(sock, {"t": "hello", "slots": slots_now})
            while True:
                opcode, data = ws_read_frame(sock)
                if opcode is None or opcode == 8:
                    break
                if opcode == 9:
                    ws_send(sock, struct.pack("!BB", 0x8A, len(data)) + data)
                    continue
                if opcode != 1:
                    continue
                try:
                    gmsg = json.loads(data.decode("utf-8"))
                except ValueError:
                    continue
                if gmsg.get("t") == "focus":
                    GAME_FOCUSED = bool(gmsg.get("focused", True))
                elif gmsg.get("t") == "to_pad":
                    # El juego le dice a un celular (o a todos con slot 0) qué mostrar: cartón, respuestas…
                    send_game_to_pads(gmsg.get("slot", 0), gmsg.get("data"))
                # "ping" del juego: no se responde (un "pong" sin slot confundía al juego con el J1)
        except Exception:
            pass
        finally:
            with STATE_LOCK:
                GAME_CLIENTS.discard(sock)
                GAME_APPS.pop(sock, None)
                if not GAME_CLIENTS:
                    GAME_FOCUSED = False
                sin_juegos = not GAME_CLIENTS
            if sin_juegos:
                tts_cancelar_precarga()  # nadie va a oír esas frases: el Mac descansa
            LOG.info("Juego desconectado: %s", game_app)

    def _pad_loop(self, sock, qs, ip):
        wait = auth_blocked_for(ip)
        if wait or not check_pin(ip, qs.get("pin", [""])[0]):
            ws_send_json(sock, {"t": "needpin", "wait": int(wait)})
            return

        cid = (qs.get("cid", [""])[0] or f"pad_{time.time()}")[:28]
        try:
            pref = int(qs.get("slot", ["0"])[0] or 0)
        except ValueError:
            pref = 0
        slot, taken = claim_slot(cid, pref, ws_writer=sock, ip=ip)
        if not slot:
            ws_send_json(sock, {"t": "full"})
            LOG.info("Mando rechazado (%s): ya hay 4 conectados", ip)
            return
        LOG.info("Mando %s (%s) conectado como J%d", cid, ip, slot)
        broadcast_to_games({"t": "join", "slot": slot})
        try:
            ws_send_json(sock, {"t": "welcome", "slot": slot, "taken": taken, "ssid": wifi_nombre(),
                                **pad_state(slot)})
            ws_send_json(sock, {"t": "vol", **read_volume()})
            while True:
                opcode, data = ws_read_frame(sock)
                if opcode is None or opcode == 8:
                    break
                if opcode == 9:
                    ws_send(sock, struct.pack("!BB", 0x8A, len(data)) + data)
                    continue
                if opcode != 1:
                    continue
                try:
                    msg = json.loads(data.decode("utf-8"))
                except ValueError:
                    continue
                if not isinstance(msg, dict):
                    continue
                with STATE_LOCK:
                    if cid in CLIENTS:
                        CLIENTS[cid]["ts"] = time.time()
                if msg.get("t") == "slot":
                    try:
                        want = int(msg.get("slot", slot))
                    except (TypeError, ValueError):
                        continue
                    if want not in ALL_SLOTS or want == slot:
                        continue
                    release_client_inputs(cid)
                    old_slot = slot
                    slot, taken = claim_slot(cid, want, ws_writer=sock, ip=ip)
                    if slot != old_slot:
                        broadcast_to_games({"t": "leave", "slot": old_slot})
                        broadcast_to_games({"t": "join", "slot": slot})
                        LOG.info("Mando %s cambió de J%d a J%d", cid, old_slot, slot)
                    ws_send_json(sock, {"t": "welcome", "slot": slot, "taken": taken, **pad_state(slot)})
                elif msg.get("t") == "ping":
                    ws_send_json(sock, {"t": "pong", "slot": slot, "ts": msg.get("ts"), **pad_state(slot)})
                elif msg.get("t") == "sleep":
                    # el celular se va a bloquear (o cambió de app): se le guarda su jugador un buen rato
                    release_client_inputs(cid)
                    with STATE_LOCK:
                        if cid in CLIENTS:
                            CLIENTS[cid]["hold"] = time.time() + SLEEP_HOLD
                    LOG.info("Mando %s (J%d) se bloqueó: se le guarda el puesto %d min", cid, slot, SLEEP_HOLD // 60)
                elif msg.get("t") == "home":
                    threading.Thread(target=go_home, daemon=True, name="inicio").start()
                elif msg.get("t") == "vol":
                    ws_send_json(sock, {"t": "vol", **change_volume(str(msg.get("dir", "")))})
                elif msg.get("t") == "text":
                    ok = type_text(str(msg.get("text", "")), str(msg.get("mode", "type")))
                    ws_send_json(sock, {"t": "text", "ok": ok})
                elif msg.get("t") == "download":
                    problem = start_download(str(msg.get("url", "")).strip())
                    ws_send_json(sock, {"t": "notice", "text": problem or "⬇️ Bajando el video… te aviso cuando esté listo"})
                elif msg.get("t") == "custom":
                    # Respuesta, marca de bingo, lanzamiento… para el juego propio en pantalla
                    data = msg.get("data")
                    if isinstance(data, dict) and len(data) <= 12:
                        poke_idle()
                        broadcast_to_games({"t": "custom", "slot": slot, "data": data})
                else:
                    try:
                        handle_pad_packet(cid, slot, msg)
                    except (TypeError, ValueError):
                        continue
        except Exception:
            pass
        finally:
            release_client_inputs(cid)
            with STATE_LOCK:
                if cid in CLIENTS and CLIENTS[cid].get("ws") is sock:
                    CLIENTS[cid]["ws"] = None
                    CLIENTS[cid]["ts"] = time.time()
            broadcast_to_games({"t": "leave", "slot": slot})
            LOG.info("Mando %s (J%d) desconectado", cid, slot)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/ws" and self.headers.get("Upgrade", "").lower() == "websocket":
            return self._handle_websocket(parsed)
        if path == "/api/status":
            if self.is_local and "hub=1" in parsed.query:
                HEALTH["hub_poll"] = time.time()  # latido del hub: el guardián sabe que responde
                try:
                    HEALTH["hub_input_idle"] = float(parse_qs(parsed.query).get("idle", ["0"])[0])
                except ValueError:
                    HEALTH["hub_input_idle"] = 0.0
                if time.time() - HEALTH.get("cerrado_ts", 0.0) > 20 and modo_escritorio():
                    salir_modo_escritorio()  # el menú está abierto otra vez: vuelve el guardián
            return self._send_json(get_system_status())
        if path == "/api/wifi":
            # Redes Wi-Fi a la vista (solo la pantalla del Mac). ?rescan=1 busca de nuevo.
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            return self._send_json(wifi_status("rescan=1" in parsed.query))
        if path == "/api/health":
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            return self._send_json(get_health())
        if path == "/api/videos":
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            vids = [{k: v for k, v in x.items() if k != "_path"} for x in list_videos()]
            with DOWNLOAD_LOCK:
                dl = {k: DOWNLOAD[k] for k in ("active", "title", "pct", "last")}
            return self._send_json({"videos": vids, "download": dl})
        if path == "/api/video_thumb":
            if not self.is_local:
                return self.send_error(403)
            v = find_video(parse_qs(parsed.query).get("id", [""])[0])
            jpg = video_thumb(v) if v else None
            if not jpg:
                return self.send_error(404)
            data = jpg.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "max-age=86400")
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/tts":
            # Voz de Piper para los juegos (solo desde el Mac): ?t=texto&r=rapidez&v=región (paisa, costeno…)
            if not self.is_local:
                return self.send_error(403)
            q = parse_qs(parsed.query)
            try:
                rap = float(q.get("r", ["1"])[0])
            except ValueError:
                rap = 1.0
            wav = tts_file(q.get("t", [""])[0], rap, region=q.get("v", [""])[0])
            if not wav:
                return self.send_error(503)
            return self._send_file(wav, "audio/wav")
        if path.startswith("/api/karaoke/"):
            # Karaoke con puntaje: solo la pantalla del Mac prepara y reproduce canciones
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            q = parse_qs(parsed.query)
            def arg(k):
                return q.get(k, [""])[0].strip()[:120]
            if path == "/api/karaoke/song":
                if not arg("title"):
                    return self._send_json({"error": "bad_request"}, 400)
                return self._send_json(karaoke_song(arg("artist"), arg("title")))
            if path == "/api/karaoke/search":
                try:
                    return self._send_json({"results": karaoke_search(arg("q"))})
                except Exception as e:  # noqa: BLE001 — sin internet o LRCLIB caído
                    LOG.warning("Karaoke: búsqueda fallida: %s", e)
                    return self._send_json({"error": "red", "results": []})
            if path == "/api/karaoke/cached":
                return self._send_json({"keys": karaoke_cached_keys()})
            if path == "/api/karaoke/audio":
                meta = karaoke_cached(arg("key"))
                if not meta:
                    return self.send_error(404)
                p = KARAOKE_DIR / meta["audio"]
                return self._send_file(p, AUDIO_EXT.get(p.suffix, "application/octet-stream"))
            return self.send_error(404)
        if path == "/api/qr":
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            ip = get_lan_ip()
            url = f"http://{ip}:{PORT}/mando?pin={PIN}"
            return self._send_json({"url": f"http://{ip}:{PORT}/mando", "ip": ip, "pin": PIN, "svg": build_qr_svg(url),
                                    "ssid": wifi_nombre()})
        if path == "/api/wifi_qr":
            # QR para que un celular entre al mismo Wi-Fi del Mac (lleva la clave: solo en la pantalla del Mac)
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            w = wifi_share()
            return self._send_json({"ssid": w.get("ssid"), "svg": build_qr_svg(w["qr"]) if w.get("qr") else None})
        if path in ("/mando", "/mando/"):
            path = "/mando.html"
        elif path in ("/", "/index.html"):
            path = "/index.html" if self.is_local else "/mando.html"
        if path not in PUBLIC_FILES and not path.startswith(PUBLIC_PREFIXES):
            return self.send_error(404)
        self.path = path + (("?" + parsed.query) if parsed.query else "")
        return super().do_GET()

    def do_HEAD(self):
        return self.send_error(405)

    def do_POST(self):
        global CURRENT_APP, GAME_FOCUSED
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 65536)
            body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        except (ValueError, UnicodeDecodeError):
            return self._send_json({"error": "bad_request"}, 400)
        if not isinstance(body, dict):
            return self._send_json({"error": "bad_request"}, 400)

        if self.path == "/api/key":
            ip = self.client_address[0]
            if not check_pin(ip, body.get("pin", "")):
                return self._send_json({"error": "needpin"}, 403)
            cid = str(body.get("client", "anon"))[:28]
            try:
                slot = int(body.get("slot", 0))
            except (TypeError, ValueError):
                slot = 0
            with STATE_LOCK:
                known = CLIENTS.get(cid)
                if known:
                    known["ts"] = time.time()
                    slot = known["slot"]
            if not known:
                slot, _ = claim_slot(cid, slot, ip=ip)
            if not slot:
                return self._send_json({"error": "full"}, 409)
            if body.get("t") in ("stick", "act", "aim", "mbtn"):
                handle_pad_packet(cid, slot, body)
            return self._send_json({"ok": True, "slot": slot})

        if self.path in ("/api/launch", "/api/open_url", "/api/play_video"):
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            keep = ()
            if self.path == "/api/play_video":
                v = find_video(str(body.get("id", "")))
                if not v:
                    return self._send_json({"error": "not_found"}, 404)
                app_id, cmd = "offline_videos", mpv_command(v["_path"])
                RETURN_TO["app"] = None
            elif self.path == "/api/open_url":
                # El Karaoke abre una búsqueda de YouTube (solo youtube.com) como app de video
                url = str(body.get("url", ""))
                if not url.startswith("https://www.youtube.com/") or any(c in url for c in " \"'<>"):
                    return self._send_json({"error": "bad_url"}, 400)
                app_id, cmd = "ytcinema", ["brave-browser", f"--app={url}"]
                for win in live_windows_of(app_id):  # una sola ventana de YouTube a la vez
                    wm("-i", "-c", hex(win))
                # Abierto desde el Karaoke: el Karaoke se queda detrás y 🏠 vuelve a la lista de canciones
                if live_windows_of("karaoke"):
                    keep = ("karaoke",)
                    RETURN_TO["app"] = "karaoke"
            else:
                app_id = body.get("id", "")
                cmd = APPS.get(app_id)
                if cmd and app_id in SLOT_ARG_APPS:
                    cmd = list(cmd) + [",".join(str(s) for s in connected_slots()) or "1"]
                RETURN_TO["app"] = None
            if not cmd:
                return self._send_json({"error": "not_found"}, 404)
            release_all_clients()
            with STATE_LOCK:
                LOBBY.update(active=False, start=False, cancel=False)
            # Un juego a la vez: si ya está abierto se trae al frente; si no, se cierra el anterior
            live = live_windows_of(app_id) if self.path == "/api/launch" else []
            if live:
                wm("-i", "-a", hex(live[0]))
                LOG.info("%s ya estaba abierto: al frente", app_id)
                notify_pads_app()
                return self._send_json({"ok": True, "focused": app_id})
            if app_id not in TOOLS:
                close_app_windows(keep)
            CURRENT_APP = app_id
            with STATE_LOCK:
                LAUNCH.update(app=app_id, ts=time.time())
            if app_id != "cyberarena4p":
                GAME_FOCUSED = False
            notify_pads_app()
            if any("brave-browser" in str(a) for a in cmd) and brave_desactualizado():
                # Brave se actualizó con el menú abierto: se reinicia antes de abrir la app (si no, negra)
                restart_hub_brave(f"Brave se actualizó: se reinicia antes de abrir {app_id}")
                time.sleep(2.5)  # que el menú arranque primero y la app quede al frente
            before = {w for w, _, _, _ in list_windows()}
            spawn_detached(cmd)
            threading.Thread(target=track_new_windows, args=(app_id, before), daemon=True).start()
            LOG.info("Abriendo %s", app_id)
            return self._send_json({"ok": True, "launched": app_id})

        if self.path == "/api/tts/precargar":
            # El juego avisa qué frases va a decir (p. ej. las 75 balotas): Piper las prepara de una vez
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            textos = body.get("textos") if isinstance(body.get("textos"), list) else []
            try:
                rap = float(body.get("r", 1.0))
            except (TypeError, ValueError):
                rap = 1.0
            return self._send_json({"ok": True, "n": tts_precargar(textos, rap, str(body.get("v") or ""))})

        if self.path == "/api/wifi":
            # Botón «Conectar Wi-Fi» del menú: {"action":"connect","ssid","password"} o {"action":"radio","on"}
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            if body.get("action") == "connect":
                return self._send_json(wifi_connect(body.get("ssid", ""), body.get("password", "")))
            if body.get("action") == "radio":
                return self._send_json(wifi_radio(bool(body.get("on", True))))
            return self._send_json({"error": "bad_action"}, 400)

        if self.path == "/api/quit":
            # Botón «Cerrar el Centro Multimedia» del menú: responde y luego cierra todo
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            if body.get("confirm") is not True:
                return self._send_json({"error": "confirm"}, 400)
            self._send_json({"ok": True})
            threading.Thread(target=cerrar_centro, daemon=True, name="cerrar").start()
            return

        if self.path == "/api/check_links":
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            threading.Thread(target=check_links, daemon=True, name="enlaces").start()
            return self._send_json({"ok": True})

        if self.path == "/api/lobby":
            # Sala de jugadores antes de un juego local (la abre y cierra el hub)
            if not self.is_local:
                return self._send_json({"error": "local_only"}, 403)
            action = body.get("action")
            with STATE_LOCK:
                if action == "open":
                    LOBBY.update(active=True, app=str(body.get("app", ""))[:32], ready=set(),
                                 start=False, cancel=False, ts=time.time())
                elif action == "close":
                    LOBBY.update(active=False, start=False, cancel=False)
                else:
                    return self._send_json({"error": "bad_action"}, 400)
            release_all_clients()
            notify_pads_app()
            return self._send_json({"ok": True})

        return self._send_json({"error": "unknown"}, 404)


HTTPS_PORT = 19443
TLS_DIR = CONFIG_DIR / "tls"


def ensure_tls_cert():
    """Certificado propio para https://IP:19443 (inclinar el celular necesita conexión segura).
    Se crea una vez y se rehace si cambia la IP del Mac. Cada celular acepta el aviso una sola vez."""
    ip = get_lan_ip()
    cert, key, ip_file = TLS_DIR / "cert.pem", TLS_DIR / "key.pem", TLS_DIR / "ip"
    try:
        if cert.exists() and key.exists() and ip_file.read_text().strip() == ip:
            return cert, key
    except OSError:
        pass
    try:
        TLS_DIR.mkdir(parents=True, exist_ok=True)
        san = f"subjectAltName=IP:{ip},IP:127.0.0.1,DNS:localhost,DNS:{socket.gethostname()}.local"
        res = subprocess.run(
            ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "3650",
             "-keyout", str(key), "-out", str(cert), "-subj", "/CN=Centro Multimedia", "-addext", san],
            capture_output=True, timeout=60)
        if res.returncode != 0:
            LOG.warning("No se pudo crear el certificado: %s", res.stderr.decode(errors="replace")[:200])
            return None
        os.chmod(key, 0o600)
        ip_file.write_text(ip + "\n")
        LOG.info("Certificado HTTPS creado para %s", ip)
        return cert, key
    except Exception:
        LOG.exception("Error creando el certificado HTTPS")
        return None


TLS = {"ctx": None, "ip": None}


def start_https():
    TLS["ip"] = get_lan_ip()
    paths = ensure_tls_cert()
    if not paths:
        return
    try:
        import ssl
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(str(paths[0]), str(paths[1]))
        httpsd = DaemonHTTPServer(("0.0.0.0", HTTPS_PORT), HubHandler)
        # El saludo TLS se hace en el hilo de cada conexión (un celular lento no frena a los demás)
        httpsd.socket = ctx.wrap_socket(httpsd.socket, server_side=True, do_handshake_on_connect=False)
        threading.Thread(target=httpsd.serve_forever, daemon=True, name="https").start()
        TLS["ctx"] = ctx
        LOG.info("Mando seguro (para inclinar el celular) en https://%s:%d/mando", get_lan_ip(), HTTPS_PORT)
    except Exception:
        LOG.exception("No se pudo abrir el puerto seguro %d", HTTPS_PORT)


def refresh_tls():
    """El Mac cambió de red (otra casa, o el Wi-Fi conectó después de arrancar): el certificado del modo
    seguro se rehace para la IP nueva sin reiniciar el servidor. Antes se quedaba hecho para 127.0.0.1."""
    ip = get_lan_ip()
    if ip == TLS["ip"] or ip.startswith("127."):
        return
    TLS["ip"] = ip
    if TLS["ctx"] is None:
        return start_https()
    paths = ensure_tls_cert()
    if paths:
        try:
            TLS["ctx"].load_cert_chain(str(paths[0]), str(paths[1]))
            health_event(f"el Mac cambió de red: ahora es {ip}")
        except Exception:
            LOG.exception("No se pudo recargar el certificado HTTPS")


class DaemonHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        # El navegador corta descargas al recargar o cerrar: no es un error del servidor
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, TimeoutError)):
            return
        if type(exc).__name__ in ("SSLError", "SSLEOFError", "SSLZeroReturnError"):
            return  # celular que aún no aceptó el certificado, o que cortó el saludo TLS
        super().handle_error(request, client_address)


if __name__ == "__main__":
    with X11_LOCK:
        init_x11()
    init_vpads()
    threading.Thread(target=_pulse_loop, daemon=True, name="pulsos").start()
    threading.Thread(target=_turn_loop, daemon=True, name="giros").start()
    ActiveWindowWatcher().start()
    Guardian().start()
    threading.Thread(target=_links_loop, daemon=True, name="enlaces").start()
    threading.Thread(target=_karaoke_obligatorias_loop, daemon=True, name="karaoke-obligatorias").start()
    server = DaemonHTTPServer(("0.0.0.0", PORT), HubHandler)
    start_https()
    LOG.info("Centro Multimedia escuchando en el puerto %d (PIN de mandos: %s)", PORT, PIN)
    server.serve_forever()
