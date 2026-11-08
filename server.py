#!/usr/bin/env python3
import base64
import ctypes
import fcntl
import hashlib
import io
import json
import os
import socket
import struct
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BASE_DIR = Path(__file__).resolve().parent
VENDOR_DIR = BASE_DIR / "vendor"
if VENDOR_DIR.exists():
    sys.path.insert(0, str(VENDOR_DIR))

HOME = Path.home()

# =====================================================================
# X11 Zero-Latency Key + Mouse Relative Motion + Mouse Button Injection
# =====================================================================
X11_LOCK = threading.Lock()
X11_DISPLAY = None
X11_LIB = None
XTST_LIB = None
KEYCODE_CACHE = {}
MOUSE_REM = [0.0, 0.0]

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
    " Prior", "Next", "Delete", "End",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
    "KP_Up", "KP_Down", "KP_Left", "KP_Right", "KP_Begin",
    "KP_Insert", "KP_Delete", "KP_Enter", "KP_Add", "KP_Subtract", "KP_Multiply", "KP_Divide",
    "KP_0", "KP_1", "KP_2", "KP_3", "KP_4", "KP_5", "KP_6", "KP_7", "KP_8", "KP_9", "KP_Decimal",
}


def init_x11():
    global X11_DISPLAY, X11_LIB, XTST_LIB
    try:
        os.environ.setdefault("DISPLAY", ":0")
        x11 = ctypes.CDLL("libX11.so.6")
        xtst = ctypes.CDLL("libXtst.so.6")
        x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
        x11.XOpenDisplay.restype = ctypes.c_void_p
        x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
        x11.XStringToKeysym.restype = ctypes.c_ulong
        x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        x11.XKeysymToKeycode.restype = ctypes.c_ubyte
        x11.XFlush.argtypes = [ctypes.c_void_p]

        xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
        xtst.XTestFakeKeyEvent.restype = ctypes.c_int
        xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
        xtst.XTestFakeButtonEvent.restype = ctypes.c_int
        xtst.XTestFakeRelativeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
        xtst.XTestFakeRelativeMotionEvent.restype = ctypes.c_int

        disp = x11.XOpenDisplay(None)
        if disp:
            X11_DISPLAY = disp
            X11_LIB = x11
            XTST_LIB = xtst
            for k in ALLOWED_KEYS:
                ks = x11.XStringToKeysym(k.strip().encode("ascii"))
                if ks:
                    kc = x11.XKeysymToKeycode(disp, ks)
                    if kc:
                        KEYCODE_CACHE[k.strip()] = int(kc)
    except Exception:
        pass


def raw_x11_key(key_name: str, is_down: bool):
    if key_name not in KEYCODE_CACHE and key_name not in ALLOWED_KEYS:
        return
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        kc = KEYCODE_CACHE.get(key_name)
        if X11_DISPLAY and kc:
            XTST_LIB.XTestFakeKeyEvent(X11_DISPLAY, kc, 1 if is_down else 0, 0)
            X11_LIB.XFlush(X11_DISPLAY)


def raw_x11_mouse_btn(button: int, is_down: bool):
    if button not in (1, 2, 3):
        return
    with X11_LOCK:
        if X11_DISPLAY is None:
            init_x11()
        if X11_DISPLAY:
            XTST_LIB.XTestFakeButtonEvent(X11_DISPLAY, int(button), 1 if is_down else 0, 0)
            X11_LIB.XFlush(X11_DISPLAY)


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


# =====================================================================
# Server-Side Per-Game & Per-Player Automatic Control Matrix
# =====================================================================
# 36 completely non-overlapping keys for OpenArena 4-Player Split-Screen
QUAKE4_BINDS = {
    1: {"up": "w", "down": "s", "left": "a", "right": "d", "turnL": "Left", "turnR": "Right", "fire": "e", "jump": "space", "weapon": "q", "crouch": "z", "zoom": "Shift_L", "reload": "q"},
    2: {"up": "i", "down": "k", "left": "j", "right": "l", "turnL": "u", "turnR": "o", "fire": "p", "jump": "m", "weapon": "n", "crouch": "comma", "zoom": "period", "reload": "n"},
    3: {"up": "t", "down": "g", "left": "f", "right": "h", "turnL": "r", "turnR": "y", "fire": "v", "jump": "b", "weapon": "c", "crouch": "x", "zoom": "Shift_R", "reload": "c"},
    4: {"up": "F1", "down": "F2", "left": "F3", "right": "F4", "turnL": "F5", "turnR": "F6", "fire": "F7", "jump": "F8", "weapon": "F9", "crouch": "F10", "zoom": "F11", "reload": "F9"},
}

# Gun Mayhem 2 exact 4-player factory keyboard controls
GUNMAYHEM_BINDS = {
    1: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "fire": "z", "jump": "Up", "weapon": "x", "crouch": "Down", "zoom": "x", "reload": "x"},
    2: {"up": "w", "down": "s", "left": "a", "right": "d", "fire": "t", "jump": "w", "weapon": "y", "crouch": "s", "zoom": "y", "reload": "y"},
    3: {"up": "KP_8", "down": "KP_5", "left": "KP_4", "right": "KP_6", "fire": "KP_Multiply", "jump": "KP_8", "weapon": "KP_Subtract", "crouch": "KP_5", "zoom": "KP_Subtract", "reload": "KP_Subtract"},
    4: {"up": "i", "down": "k", "left": "j", "right": "l", "fire": "KP_0", "jump": "i", "weapon": "KP_Decimal", "crouch": "k", "zoom": "KP_Decimal", "reload": "KP_Decimal"},
}

# Standard 4-player shared-screen browser games (Fireboy, Tank Trouble, MiniBattles, Poki)
STANDARD4_BINDS = {
    1: {"up": "w", "down": "s", "left": "a", "right": "d", "turnL": "a", "turnR": "d", "fire": "space", "jump": "w", "weapon": "q", "crouch": "s", "zoom": "e", "reload": "r"},
    2: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "turnL": "Left", "turnR": "Right", "fire": "m", "jump": "Up", "weapon": "Return", "crouch": "Down", "zoom": "Shift_R", "reload": "slash"},
    3: {"up": "i", "down": "k", "left": "j", "right": "l", "turnL": "j", "turnR": "l", "fire": "u", "jump": "i", "weapon": "o", "crouch": "k", "zoom": "p", "reload": "y"},
    4: {"up": "t", "down": "g", "left": "f", "right": "h", "turnL": "f", "turnR": "h", "fire": "v", "jump": "t", "weapon": "b", "crouch": "g", "zoom": "n", "reload": "z"},
}

# 1-Player Arcade / Kart / Sports games (Smash Karts, HaxBall, TETR.IO)
ARCADE1_BINDS = {
    1: {"up": "Up", "down": "Down", "left": "Left", "right": "Right", "turnL": "Left", "turnR": "Right", "fire": "space", "jump": "Up", "weapon": "x", "crouch": "Down", "zoom": "z", "reload": "c"},
    2: {"up": "w", "down": "s", "left": "a", "right": "d", "turnL": "a", "turnR": "d", "fire": "space", "jump": "w", "weapon": "e", "crouch": "s", "zoom": "q", "reload": "r"},
    3: {"up": "i", "down": "k", "left": "j", "right": "l", "turnL": "j", "turnR": "l", "fire": "u", "jump": "i", "weapon": "o", "crouch": "k", "zoom": "p", "reload": "y"},
    4: {"up": "t", "down": "g", "left": "f", "right": "h", "turnL": "f", "turnR": "h", "fire": "v", "jump": "t", "weapon": "b", "crouch": "g", "zoom": "n", "reload": "z"},
}


# =====================================================================
# State, WebSocket Framing, Active App Detection & Safe Key Reference Counting
# =====================================================================
STATE_LOCK = threading.Lock()
WS_SEND_LOCK = threading.Lock()
CLIENTS = {}          # cid -> {"slot": 1..4, "ts": float, "ws": sock, "stick_keys": set(), "btn_keys": set(), "mbtns": set(), "mode_override": "auto"}
GAME_CLIENTS = set()  # WebSocket connections from shooter4p.html
GAME_FOCUSED = False
CURRENT_APP = "cyberarena4p"
SPEARMINT_CACHE = {"ts": 0.0, "running": False}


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


def get_effective_profile(cid: str) -> str:
    override = CLIENTS.get(cid, {}).get("mode_override", "auto")
    if override and override != "auto":
        return override
    if is_spearmint_running():
        return "openarena4p"
    if len(GAME_CLIENTS) > 0 and (GAME_FOCUSED or CURRENT_APP == "cyberarena4p"):
        return "cyberarena4p"
    if CURRENT_APP == "gunmayhem2":
        return "gunmayhem2"
    if CURRENT_APP in ("krunker", "deadshot", "shellshockers"):
        return "fps1p"
    if CURRENT_APP in ("smashkarts", "haxball", "tetrio"):
        return "arcade1p"
    return "standard4p"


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


def release_client_inputs(cid: str):
    slot = None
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
        broadcast_to_games({"t": "stick", "slot": slot, "lx": 0.0, "ly": 0.0, "rx": 0.0, "ry": 0.0})
        broadcast_to_games({"t": "btn", "slot": slot, "btn": "fire", "down": False})
        broadcast_to_games({"t": "btn", "slot": slot, "btn": "zoom", "down": False})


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
    with WS_SEND_LOCK:
        try:
            sock.sendall(frame)
            return True
        except Exception:
            return False


def broadcast_to_games(msg_dict: dict):
    if not GAME_CLIENTS:
        return
    frame = ws_encode_text(json.dumps(msg_dict, separators=(",", ":")))
    dead = []
    for sock in list(GAME_CLIENTS):
        if not ws_send(sock, frame):
            dead.append(sock)
    if dead:
        with STATE_LOCK:
            for d in dead:
                GAME_CLIENTS.discard(d)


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


def claim_slot(cid: str, preferred: int = 0, ws_writer=None) -> int:
    now = time.time()
    with STATE_LOCK:
        stale = [k for k, v in CLIENTS.items() if k != cid and v["ws"] is None and now - v["ts"] > 45]
    for k in stale:
        release_client_inputs(k)
        with STATE_LOCK:
            CLIENTS.pop(k, None)

    with STATE_LOCK:
        if cid in CLIENTS:
            if preferred in (1, 2, 3, 4) and preferred != CLIENTS[cid]["slot"]:
                old_slot = CLIENTS[cid]["slot"]
                CLIENTS[cid]["slot"] = preferred
            CLIENTS[cid]["ts"] = now
            if ws_writer is not None:
                CLIENTS[cid]["ws"] = ws_writer
            slot = CLIENTS[cid]["slot"]
        else:
            used = {v["slot"] for v in CLIENTS.values() if v["ws"] is not None or now - v["ts"] < 45}
            if preferred in (1, 2, 3, 4) and preferred not in used:
                slot = preferred
            else:
                slot = next((s for s in (1, 2, 3, 4) if s not in used), (len(CLIENTS) % 4) + 1)
            CLIENTS[cid] = {
                "slot": slot,
                "ts": now,
                "ws": ws_writer,
                "stick_keys": set(),
                "btn_keys": set(),
                "mbtns": set(),
                "mode_override": "auto",
            }
    return slot


def get_binds_for_profile(profile: str, slot: int) -> dict:
    if profile == "openarena4p":
        return QUAKE4_BINDS[slot]
    if profile == "gunmayhem2":
        return GUNMAYHEM_BINDS[slot]
    if profile == "arcade1p":
        return ARCADE1_BINDS[slot]
    if profile == "fps1p":
        return QUAKE4_BINDS[1]
    return STANDARD4_BINDS[slot]


def handle_pad_packet(cid: str, slot: int, msg: dict):
    t = msg.get("t")
    profile = get_effective_profile(cid)
    binds = get_binds_for_profile(profile, slot)
    is_cyber_arena = (profile == "cyberarena4p" and len(GAME_CLIENTS) > 0)

    if t == "mode":
        with STATE_LOCK:
            if cid in CLIENTS:
                CLIENTS[cid]["mode_override"] = str(msg.get("mode", "auto"))
        release_client_inputs(cid)
        return

    if t == "stick":
        lx = float(msg.get("lx", 0.0))
        ly = float(msg.get("ly", 0.0))
        rx = float(msg.get("rx", 0.0))
        ry = float(msg.get("ry", 0.0))

        # 1. Always forward smooth analog stick to Cyber Arena 4J
        broadcast_to_games({"t": "stick", "slot": slot, "lx": lx, "ly": ly, "rx": rx, "ry": ry})

        # 2. If not exclusively inside Cyber Arena 4J, drive per-player X11 keys cleanly
        if not is_cyber_arena:
            th = 0.26
            new_stick = set()
            if ly < -th:
                new_stick.add(binds.get("up"))
            elif ly > th:
                new_stick.add(binds.get("down"))
            if lx < -th:
                new_stick.add(binds.get("left"))
            elif lx > th:
                new_stick.add(binds.get("right"))

            # Right stick horizontal turning for OpenArena 4J & Standard 4P
            if abs(rx) > 0.24:
                new_stick.add(binds.get("turnL") if rx < 0 else binds.get("turnR"))

            new_stick.discard(None)
            sync_x11_keys_for_client(cid, new_stick_keys=new_stick)

    elif t == "aim":
        dx = float(msg.get("dx", 0.0))
        dy = float(msg.get("dy", 0.0))
        broadcast_to_games({"t": "aim", "slot": slot, "dx": dx, "dy": dy})
        if not is_cyber_arena:
            if profile == "fps1p" or (profile == "openarena4p" and slot == 1):
                move_x11_mouse_rel(dx, dy)
            elif profile == "openarena4p" and abs(dx) > 1.2:
                tkey = binds.get("turnL") if dx < 0 else binds.get("turnR")
                if tkey:
                    raw_x11_key(tkey, True)
                    threading.Timer(0.055, raw_x11_key, args=(tkey, False)).start()

    elif t == "act":
        # Unified semantic action from mando.html:
        # up, down, left, right, turnL, turnR, fire, zoom, jump, reload, weapon, crouch, start, select
        act = str(msg.get("act", ""))
        down = bool(msg.get("down", False))

        # Forward to Cyber Arena 4J
        broadcast_to_games({"t": "act", "slot": slot, "act": act, "down": down})

        if is_cyber_arena and act != "select":
            return

        if act == "start":
            key = "Return"
        elif act == "select":
            key = "Escape"
        elif profile == "fps1p" and act in ("fire", "zoom"):
            sync_mouse_btn_for_client(cid, 1 if act == "fire" else 3, down)
            return
        else:
            key = binds.get(act, "")

        if key:
            with STATE_LOCK:
                c = CLIENTS.get(cid)
                cur_btns = set(c["btn_keys"]) if c else set()
            if down:
                cur_btns.add(key)
            else:
                cur_btns.discard(key)
            sync_x11_keys_for_client(cid, new_btn_keys=cur_btns)

    elif t == "mbtn":
        btn = int(msg.get("btn", 1))
        down = bool(msg.get("down", False))
        act = "fire" if btn == 1 else "zoom"
        broadcast_to_games({"t": "act", "slot": slot, "act": act, "down": down})
        if not is_cyber_arena:
            if profile == "fps1p":
                sync_mouse_btn_for_client(cid, btn, down)
            else:
                key = binds.get(act, "")
                if key:
                    with STATE_LOCK:
                        c = CLIENTS.get(cid)
                        cur_btns = set(c["btn_keys"]) if c else set()
                    if down:
                        cur_btns.add(key)
                    else:
                        cur_btns.discard(key)
                    sync_x11_keys_for_client(cid, new_btn_keys=cur_btns)

    elif t == "key":
        key = str(msg.get("key", ""))
        down = bool(msg.get("down", False))
        act = str(msg.get("act", ""))
        if act:
            broadcast_to_games({"t": "act", "slot": slot, "act": act, "down": down})
        if not is_cyber_arena or key == "Escape":
            with STATE_LOCK:
                c = CLIENTS.get(cid)
                cur_btns = set(c["btn_keys"]) if c else set()
            if down:
                cur_btns.add(key)
            else:
                cur_btns.discard(key)
            sync_x11_keys_for_client(cid, new_btn_keys=cur_btns)


# =====================================================================
# Network, QR & App Catalog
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


APPS = {
    "cyberarena4p": ["brave-browser", "--app=http://127.0.0.1:19870/shooter4p.html"],
    "openarena4p": [str(HOME / ".local/opt/spearmint/run_openarena_4p.sh")],
    "gunmayhem2": ["brave-browser", "--app=https://www.crazygames.com/game/gun-mayhem-2"],
    "tanktrouble": ["brave-browser", "--app=https://tanktrouble.com"],

    "bombsquad": [str(HOME / ".local/opt/bombsquad/run_bombsquad.sh")],
    "gamingcouch": ["brave-browser", "--app=https://gamingcouch.com"],
    "padconsole": ["brave-browser", "--app=https://padconsole.com"],
    "airconsole": ["brave-browser", "--app=https://www.airconsole.com"],
    "rocketcrab": ["brave-browser", "--app=https://rocketcrab.com"],

    "fireboy": ["brave-browser", "--app=https://poki.com/es/g/fireboy-and-water-girl-the-forest-temple"],
    "minibattles": ["brave-browser", "--app=https://poki.com/es/g/12-minibattles"],
    "basketrandom": ["brave-browser", "--app=https://www.crazygames.com/game/basket-random"],

    "stremio": ["sh", "-c", "(pgrep -f stremio-service >/dev/null || nohup stremio-service >/dev/null 2>&1 &); exec brave-browser --app=https://web.stremio.com"],
    "iptvnator": [str(HOME / ".local/opt/iptvnator/iptvnator"), "--no-sandbox"],
    "ytcinema": ["brave-browser", "--app=https://www.youtube.com"],
    "plutotv": ["brave-browser", "--app=https://pluto.tv"],
    "vix": ["brave-browser", "--app=https://vix.com"],
    "offline_videos": ["thunar", str(HOME / "Vídeos")],

    "spotify": ["brave-browser", "--app=https://open.spotify.com"],
    "ytmusic": ["brave-browser", "--app=https://music.youtube.com"],

    "krunker": ["brave-browser", "--app=https://krunker.io"],
    "deadshot": ["brave-browser", "--app=https://deadshot.io"],
    "shellshockers": ["brave-browser", "--app=https://shellshock.io"],

    "smashkarts": ["brave-browser", "--app=https://smashkarts.io"],
    "haxball": ["brave-browser", "--app=https://www.haxball.com/play"],
    "tetrio": ["brave-browser", "--app=https://tetr.io"],
    "colonist": ["brave-browser", "--app=https://colonist.io"],
    "lichess": ["brave-browser", "--app=https://lichess.org"],
    "garticphone": ["brave-browser", "--app=https://garticphone.com/es"],
    "skribbl": ["brave-browser", "--app=https://skribbl.io"],
    "crazygames": ["brave-browser", "--app=https://www.crazygames.com/t/multiplayer"],
    "poki": ["brave-browser", "--app=https://poki.com/es/dos-jugadores"],

    "localsend": ["localsend_app"],
    "vscode": ["code"],
    "geany": ["geany"],
    "terminal": ["xfce4-terminal"],
    "files": ["thunar", str(HOME)],
}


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
    with STATE_LOCK:
        active_slots = sorted({
            v["slot"] for v in CLIENTS.values()
            if v["ws"] is not None or (now - v["ts"] < 45)
        })
        active_pads = len(active_slots)

    return {
        "battery": bat_pct,
        "charging": charging,
        "ram_free_gb": mem_avail_gb,
        "controllers": active_pads,
        "slots": active_slots,
        "app": CURRENT_APP,
    }


class HubHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _send_json(self, obj, code=200):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(data)

    def _handle_websocket(self, parsed):
        global GAME_FOCUSED, CURRENT_APP
        ws_key = self.headers.get("Sec-WebSocket-Key", "").strip()
        if not ws_key:
            self.send_error(400, "Missing Sec-WebSocket-Key")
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

        resp = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        )
        ws_send(sock, resp.encode("ascii"))

        qs = parse_qs(parsed.query)
        role = (qs.get("role", ["pad"])[0])
        if role == "game":
            with STATE_LOCK:
                GAME_CLIENTS.add(sock)
                GAME_FOCUSED = True
                CURRENT_APP = "cyberarena4p"
                slots_now = sorted({v["slot"] for v in CLIENTS.values() if v["ws"] is not None})
            broadcast_to_pads({"t": "app", "app": "cyberarena4p"})
            try:
                ws_send(sock, ws_encode_text(json.dumps({"t": "hello", "slots": slots_now})))
                while True:
                    opcode, data = ws_read_frame(sock)
                    if opcode is None or opcode == 8:
                        break
                    if opcode == 9:
                        ws_send(sock, struct.pack("!BB", 0x8A, len(data)) + data)
                        continue
                    if opcode == 1:
                        gmsg = json.loads(data.decode("utf-8"))
                        if gmsg.get("t") == "focus":
                            GAME_FOCUSED = bool(gmsg.get("focused", True))
                        elif gmsg.get("t") == "ping":
                            ws_send(sock, ws_encode_text('{"t":"pong"}'))
            except Exception:
                pass
            finally:
                with STATE_LOCK:
                    GAME_CLIENTS.discard(sock)
                    if not GAME_CLIENTS:
                        GAME_FOCUSED = False
            return

        # Controller client
        cid = (qs.get("cid", ["pad_" + str(time.time())])[0])[:28]
        pref = int(qs.get("slot", ["0"])[0] or 0)
        slot = claim_slot(cid, pref, ws_writer=sock)
        broadcast_to_games({"t": "join", "slot": slot})
        try:
            ws_send(sock, ws_encode_text(json.dumps({
                "t": "welcome",
                "slot": slot,
                "app": get_effective_profile(cid),
            })))
            while True:
                opcode, data = ws_read_frame(sock)
                if opcode is None or opcode == 8:
                    break
                if opcode == 9:
                    ws_send(sock, struct.pack("!BB", 0x8A, len(data)) + data)
                    continue
                if opcode != 1:
                    continue
                msg = json.loads(data.decode("utf-8"))
                with STATE_LOCK:
                    if cid in CLIENTS:
                        CLIENTS[cid]["ts"] = time.time()
                if msg.get("t") == "slot":
                    new_slot = int(msg.get("slot", slot))
                    if new_slot in (1, 2, 3, 4):
                        release_client_inputs(cid)
                        slot = claim_slot(cid, new_slot, ws_writer=sock)
                        ws_send(sock, ws_encode_text(json.dumps({
                            "t": "welcome",
                            "slot": slot,
                            "app": get_effective_profile(cid),
                        })))
                        broadcast_to_games({"t": "join", "slot": slot})
                elif msg.get("t") == "ping":
                    ws_send(sock, ws_encode_text(json.dumps({
                        "t": "pong",
                        "slot": slot,
                        "app": get_effective_profile(cid),
                    })))
                else:
                    handle_pad_packet(cid, slot, msg)
        except Exception:
            pass
        finally:
            release_client_inputs(cid)
            with STATE_LOCK:
                if cid in CLIENTS and CLIENTS[cid].get("ws") is sock:
                    CLIENTS[cid]["ws"] = None
                    CLIENTS[cid]["ts"] = time.time()
            broadcast_to_games({"t": "leave", "slot": slot})

    def do_GET(self):
        parsed = urlparse(self.path)
        path_clean = parsed.path
        if path_clean == "/ws" and self.headers.get("Upgrade", "").lower() == "websocket":
            return self._handle_websocket(parsed)
        if path_clean in ("/mando", "/mando/"):
            self.path = "/mando.html"
            return super().do_GET()
        if path_clean == "/api/status":
            return self._send_json(get_system_status())
        if path_clean == "/api/qr":
            ip = get_lan_ip()
            url = f"http://{ip}:19870/mando"
            return self._send_json({"url": url, "ip": ip, "svg": build_qr_svg(url)})
        if self.client_address[0] != "127.0.0.1" and path_clean in ("/", "/index.html"):
            self.path = "/mando.html"
        return super().do_GET()

    def do_POST(self):
        global CURRENT_APP, GAME_FOCUSED
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")

        if self.path == "/api/key":
            cid = str(body.get("client", "anon"))[:28]
            slot = int(body.get("slot", 0)) or claim_slot(cid)
            with STATE_LOCK:
                if cid in CLIENTS:
                    CLIENTS[cid]["ts"] = time.time()
            handle_pad_packet(cid, slot, body)
            return self._send_json({"ok": True, "slot": slot})

        if self.path == "/api/launch":
            if self.client_address[0] != "127.0.0.1":
                return self._send_json({"error": "local_only"}, 403)
            app_id = body.get("id", "")
            cmd = APPS.get(app_id)
            if not cmd:
                return self._send_json({"error": "not_found"}, 404)

            with STATE_LOCK:
                all_cids = list(CLIENTS.keys())
            for c in all_cids:
                release_client_inputs(c)

            CURRENT_APP = app_id
            if app_id != "cyberarena4p":
                GAME_FOCUSED = False
            broadcast_to_pads({"t": "app", "app": app_id})

            env = os.environ.copy()
            env.setdefault("DISPLAY", ":0")
            subprocess.Popen(
                cmd,
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            return self._send_json({"ok": True, "launched": app_id})

        return self._send_json({"error": "unknown"}, 404)


class DaemonHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    init_x11()
    server = DaemonHTTPServer(("0.0.0.0", 19870), HubHandler)
    server.serve_forever()
