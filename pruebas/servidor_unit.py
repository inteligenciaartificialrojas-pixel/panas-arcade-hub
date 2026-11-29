"""Prueba local de server.py: mapas de teclas por juego/jugador, detección de ventanas y asignación de slots.
Se ejecuta en Windows con un HOME temporal y X11 simulado (registra las teclas en vez de pulsarlas).
Uso:  python pruebas/servidor_unit.py            (usa ../server.py)"""
import importlib.util
import os
import sys
import tempfile

tmp = tempfile.mkdtemp()
os.environ["USERPROFILE"] = tmp
os.environ["HOME"] = tmp
SERVER = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server.py")
spec = importlib.util.spec_from_file_location("server", SERVER)
srv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(srv)

EVENTS = []
srv.raw_x11_key = lambda k, d: EVENTS.append(("key", k, d))
srv.raw_x11_mouse_btn = lambda b, d: EVENTS.append(("btn", b, d))
srv.move_x11_mouse_rel = lambda dx, dy: EVENTS.append(("move", round(dx), round(dy)))
srv.poke_idle = lambda: None
srv.pulse_key = lambda k, duration=0.06: EVENTS.append(("pulse", k))

fails = 0


def check(name, cond):
    global fails
    print(("OK   " if cond else "FAIL ") + name)
    if not cond:
        fails += 1


def set_active(app):
    srv.ACTIVE.update(app=app, ts=srv.time.time())


def press(cid, slot, act):
    EVENTS.clear()
    srv.handle_pad_packet(cid, slot, {"t": "act", "act": act, "down": True})
    down = [e for e in EVENTS if e[2] is True or e[0] in ("pulse", "move")]
    srv.handle_pad_packet(cid, slot, {"t": "act", "act": act, "down": False})
    return down


def stick(cid, slot, lx=0.0, ly=0.0):
    EVENTS.clear()
    srv.handle_pad_packet(cid, slot, {"t": "stick", "lx": lx, "ly": ly, "rx": 0, "ry": 0})
    keys = [e[1] for e in EVENTS if e[0] == "key" and e[2]]
    srv.handle_pad_packet(cid, slot, {"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0})
    return keys


# --- Clientes simulados J1-J4
for s in (1, 2, 3, 4):
    slot, taken = srv.claim_slot(f"c{s}", s, ws_writer=object(), ip="192.168.0.50")
    check(f"claim J{s}", slot == s and taken == 0)

# --- F5: slot ocupado / lleno / cambio
slot, taken = srv.claim_slot("c2", 1, ws_writer=object())
check("J2 pide J1 ocupado -> sigue J2, taken=1", slot == 2 and taken == 1)
# J5-J12 (juegos de familia): el 5º mando entra como J5 y así hasta el 12º; el 13º ya no cabe
for s in range(5, 13):
    slot, taken = srv.claim_slot(f"c{s}", 0, ws_writer=object())
    check(f"{s}º mando conectado -> J{s}", slot == s and taken == 0)
slot, taken = srv.claim_slot("c13", 0, ws_writer=object())
check("13º mando conectado -> lleno (0)", slot == 0)
for s in range(5, 13):
    srv.CLIENTS.pop(f"c{s}", None)

# --- Detección de ventanas
cases = {
    ("127.0.0.1 Brave-browser", "Centro Multimedia — MacBook Air"): "hub",
    ("127.0.0.1__shooter4p.html Brave-browser", "Cyber Arena 4J"): "cyberarena4p",
    ("www.crazygames.com__game_gun-mayhem-2 Brave-browser", "Gun Mayhem 2"): "gunmayhem2",
    ("www.crazygames.com__t_2-player Brave-browser", "Gun Mayhem 2 🕹️ Play on CrazyGames"): "gunmayhem2",
    ("www.youtube.com Brave-browser", "Krunker funny moments - YouTube"): "media",
    ("poki.com__es_g_minibattles Brave-browser", "MiniBattles - Poki"): "minibattles",
    ("spearmint_x86_64 Spearmint", "OpenArena"): "openarena4p",
    ("xfce4-terminal Xfce4-terminal", "Terminal - a3n@MacBookAir"): "blocked",
    ("www.crazygames.com__t_2-player Brave-browser", "Some Other Game"): "browser",
    ("", "No se puede actualizar Brave"): None,
}
for (wm, title), want in cases.items():
    got = srv.classify_window(wm, title)
    check(f"ventana '{title[:34]}' -> {want}", got == want)

# --- Gun Mayhem 2 (J3 numérico /789, J4 5123)
set_active("gunmayhem2")
check("GM2 J3 arriba = KP_Divide", stick("c3", 3, ly=-1) == ["KP_Divide"])
check("GM2 J3 izquierda = KP_7", stick("c3", 3, lx=-1) == ["KP_7"])
check("GM2 J4 derecha = KP_3", stick("c4", 4, lx=1) == ["KP_3"])
check("GM2 J4 disparar = KP_0", press("c4", 4, "fire") == [("key", "KP_0", True)])
check("GM2 J1 disparar = z", press("c1", 1, "fire") == [("key", "z", True)])

# --- Tank Trouble (3 jugadores, J3 ratón)
set_active("tanktrouble")
check("TT J1 disparar = m", press("c1", 1, "fire") == [("key", "m", True)])
check("TT J2 izquierda = s", stick("c2", 2, lx=-1) == ["s"])
check("TT J3 disparar = clic", press("c3", 3, "fire") == [("btn", 1, True)])
EVENTS.clear(); srv.handle_pad_packet("c3", 3, {"t": "aim", "dx": 5, "dy": -3})
check("TT J3 apuntar = mover ratón", EVENTS == [("move", 5, -3)])
check("TT J4 no controla nada", press("c4", 4, "fire") == [] and stick("c4", 4, lx=1) == [])

# --- MiniBattles y Basket Random (1 botón)
set_active("minibattles")
check("MB J1 cualquier botón = c", press("c1", 1, "jump") == [("key", "c", True)])
check("MB J4 disparar = p", press("c4", 4, "fire") == [("key", "p", True)])
set_active("basketrandom")
check("BR J1 = w", press("c1", 1, "fire") == [("key", "w", True)])
check("BR J2 = Up", press("c2", 2, "fire") == [("key", "Up", True)])
check("BR J3 no controla", press("c3", 3, "fire") == [])

# --- OpenArena: J2 desliza la mira -> pulso de giro (sin hilos)
set_active("openarena4p")
EVENTS.clear(); srv.handle_pad_packet("c2", 2, {"t": "aim", "dx": -4, "dy": 0})
check("OA J2 mira izquierda = pulso 'u'", EVENTS == [("pulse", "u")])
check("OA J1 izquierda = a (strafe en el cfg)", stick("c1", 1, lx=-1) == ["a"])

# --- Juegos nativos de la Fase 4: Motos de luz (Armagetron), Frozen Bubble y Hedgewars
for (wm, title), want in {
    ("armagetronad.real armagetronad.real", "Armagetron Advanced"): "armagetron",
    ("frozen-bubble frozen-bubble", "Frozen-Bubble 2"): "frozenbubble",
    ("hedgewars hedgewars", "Hedgewars 1.0.2"): "hedgewars",
    ("hwengine hwengine", "Hedgewars"): "hedgewars",
    ("perl perl", "Frozen-Bubble 2"): "blocked",  # abierto fuera del hub, sin su clase propia
}.items():
    check(f"ventana {wm.split()[0]} -> {want}", srv.classify_window(wm, title) == want)
set_active("armagetron")
EVENTS.clear()
srv.handle_pad_packet("c2", 2, {"t": "stick", "lx": -1, "ly": 0, "rx": 0, "ry": 0})
srv.handle_pad_packet("c2", 2, {"t": "stick", "lx": -1, "ly": 0, "rx": 0, "ry": 0})  # sigue apretado
check("Motos J2 ◀ = un solo giro (pulso 'a')", [e for e in EVENTS if e[0] == "pulse"] == [("pulse", "a")])
srv.handle_pad_packet("c2", 2, {"t": "stick", "lx": 0, "ly": 0, "rx": 0, "ry": 0})
EVENTS.clear()
srv.handle_pad_packet("c4", 4, {"t": "act", "act": "turnR", "down": True})
srv.handle_pad_packet("c4", 4, {"t": "act", "act": "turnR", "down": False})
check("Motos J4 ↻ = pulso 'm'", EVENTS == [("pulse", "m")])
check("Motos J3 ▼ = frenar con k", stick("c3", 3, ly=1) == ["k"])
check("Motos J1 START = Return (menú)", press("c1", 1, "start") == [("key", "Return", True)])
set_active("frozenbubble")
check("FB J1 lanzar = Up", press("c1", 1, "fire") == [("key", "Up", True)])
check("FB J2 izquierda = x", stick("c2", 2, lx=-1) == ["x"])
check("FB J3 no juega", press("c3", 3, "fire") == [] and not srv.slot_is_active("frozenbubble", 3))
set_active("hedgewars")
check("HW J3 disparar = espacio", press("c3", 3, "fire") == [("key", "space", True)])
check("HW ARMAS = clic derecho", press("c2", 2, "weapon") == [("btn", 3, True)])
check("HW PAUSA = p", press("c1", 1, "select") == [("key", "p", True)])
EVENTS.clear()
srv.handle_pad_packet("c4", 4, {"t": "aim", "dx": 6, "dy": 2})
check("HW touchpad = mover ratón", EVENTS == [("move", 6, 2)])
check("HW toque = clic", press("c1", 1, "click") == [("btn", 1, True)])
check("Jugadores conectados para el lanzador = 1,2,3,4", srv.connected_slots() == [1, 2, 3, 4])

# --- Hub, media y bloqueado
set_active("hub")
check("Hub J3 derecha = Right", stick("c3", 3, lx=1) == ["Right"])
check("Hub disparar = Return", press("c2", 2, "fire") == [("key", "Return", True)])
set_active("media")
check("Media disparar = espacio (pausa)", press("c1", 1, "fire") == [("key", "space", True)])
set_active("blocked")
check("Terminal: ninguna tecla", press("c1", 1, "fire") == [] and press("c1", 1, "start") == [] and stick("c1", 1, lx=1) == [])

# --- Margen tras lanzar: el hub sigue activo pero ya se abrió un juego
srv.ACTIVE.update(app="hub", ts=srv.time.time())
srv.LAUNCH.update(app="gunmayhem2", ts=srv.time.time())
check("Recién lanzado GM2 -> perfil gunmayhem2", srv.get_effective_profile("c1") == "gunmayhem2")
srv.LAUNCH.update(app=None, ts=0)

# --- Slot inválido no rompe
try:
    srv.handle_pad_packet("c1", 5, {"t": "act", "act": "fire", "down": True})
    check("slot 5 ignorado sin error", True)
except Exception as e:  # noqa
    check(f"slot 5 ignorado sin error ({e})", False)

# --- Fase 2: sala de jugadores, jugadores activos, BombSquad, texto del control remoto
srv.LOBBY.update(active=True, app="gunmayhem2", ready=set(), start=False, cancel=False, ts=srv.time.time())
check("sala activa -> app 'lobby'", srv.current_app() == "lobby")
check("en la sala no salen teclas", press("c2", 2, "jump") == [])
check("botón en la sala = J2 listo", srv.LOBBY["ready"] == {2})
press("c1", 1, "start")
check("START en la sala = empezar", srv.LOBBY["start"] is True)
srv.LOBBY.update(active=False, ready=set(), start=False)
check("activo: fps1p J2 no", srv.slot_is_active("fps1p", 2) is False)
check("activo: Tank Trouble J3 sí (ratón)", srv.slot_is_active("tanktrouble", 3) is True)
check("activo: Tank Trouble J4 no", srv.slot_is_active("tanktrouble", 4) is False)
check("activo: hub J4 sí", srv.slot_is_active("hub", 4) is True)
check("ventana BombSquad -> bombsquad", srv.classify_window("bombsquad bombsquad", "BombSquad") == "bombsquad")
check("BombSquad no recibe teclas (perfil blocked)", srv.profile_for_app("bombsquad") == "blocked")
set_active("hub")
check("escribir texto con el hub en pantalla -> rechazado", srv.type_text("hola") is False)
set_active("media")
check("escribir texto en YouTube/Stremio -> aceptado", srv.type_text("lofi", "search") is True)
EVENTS.clear(); srv.handle_pad_packet("c1", 1, {"t": "aim", "dx": 6, "dy": 2})
check("media: touchpad mueve el ratón", EVENTS == [("move", 6, 2)])
EVENTS.clear(); srv.handle_pad_packet("c1", 1, {"t": "act", "act": "click", "down": True})
check("media: toque = clic", EVENTS == [("btn", 1, True), ("btn", 1, False)])
set_active("hub")
EVENTS.clear(); srv.handle_pad_packet("c1", 1, {"t": "act", "act": "click", "down": True})
check("hub: el toque no hace clic", EVENTS == [])

# --- Fase 3: mandos virtuales (simulados)
check("sin mandos virtuales, BombSquad queda bloqueado", srv.profile_for_app("bombsquad") == "blocked")
srv.VPADS.update({1: object(), 2: object()})
srv.gamepad_maps = lambda: {"gamepad_bs": {"jump": "A", "fire": "X"}, "gamepad_stk": {"jump": "A"}}
srv.vpad_axes = lambda slot, lx, ly, rx=0, ry=0: EVENTS.append(("axes", slot, lx, ly, rx))
srv.vpad_button = lambda slot, code, down: EVENTS.append(("pad", slot, code, down))
srv.vpad_release = lambda slot: None
check("con mandos virtuales, BombSquad -> gamepad_bs", srv.profile_for_app("bombsquad") == "gamepad_bs")
check("SuperTuxKart -> gamepad_stk", srv.profile_for_app("supertuxkart") == "gamepad_stk")
check("ventana SuperTuxKart reconocida", srv.classify_window("supertuxkart SuperTuxKart", "SuperTuxKart") == "supertuxkart")
check("terminal titulada «SuperTuxKart» sigue siendo terminal", srv.classify_window("xfce4-terminal Xfce4-terminal", "Fase 3: SuperTuxKart y mandos") == "blocked")
set_active("bombsquad")
EVENTS.clear(); srv.handle_pad_packet("c2", 2, {"t": "stick", "lx": 0.5, "ly": -1, "rx": 0, "ry": 0})
check("BombSquad: joystick J2 -> ejes del mando virtual J2 (sin teclas)", EVENTS == [("axes", 2, 0.5, -1.0, 0.0)])
EVENTS.clear(); srv.handle_pad_packet("c1", 1, {"t": "act", "act": "fire", "down": True})
check("BombSquad: 🔥 J1 -> botón X (golpe)", EVENTS == [("pad", 1, "X", True)])
check("activo: gamepad J2 sí, J3 no (sin mando virtual)", srv.slot_is_active("gamepad_bs", 2) and not srv.slot_is_active("gamepad_bs", 3))

# ---------- Fase 4 ----------
check("ventana Gun Mayhem 1 -> gunmayhem1", srv.classify_window("www.crazygames.com__game_gun-mayhem Brave-browser", "Gun Mayhem") == "gunmayhem1")
check("ventana Gun Mayhem 2 sigue siendo gunmayhem2", srv.classify_window("www.crazygames.com__game_gun-mayhem-2 Brave-browser", "Gun Mayhem 2") == "gunmayhem2")
check("Gun Mayhem 1: Oso dispara con [ y bomba con ]", srv.get_binds_for_profile("gunmayhem1", 1)["fire"] == "bracketleft"
      and srv.get_binds_for_profile("gunmayhem1", 1)["weapon"] == "bracketright")
check("Gun Mayhem 1: Ardilla igual que en el 2", srv.get_binds_for_profile("gunmayhem1", 2) == srv.GUNMAYHEM_BINDS[2])
check("Lichess -> control remoto (touchpad = ratón)", srv.classify_window("lichess.org Brave-browser", "lichess.org") == "lichess"
      and srv.profile_for_app("lichess") == "media")
check("AirConsole y Rocketcrab ya no están", "airconsole" not in srv.APPS and "rocketcrab" not in srv.APPS)
check("juegos propios publicados", all(f"/{g}.html" in srv.PUBLIC_FILES for g in srv.CUSTOM_GAMES))
check("ventanas de juegos propios", all(srv.classify_window(f"127.0.0.1__{g}.html Brave-browser", g) == g for g in srv.CUSTOM_GAMES))
check("perfil custom: el jugador participa y no se envían teclas",
      srv.slot_is_active("custom", 3) and srv.get_binds_for_profile("custom", 1) is None)
check("descargas a medias no salen en la galería",
      all(srv.PARTIAL_RE.search(n) for n in ("v.mp4.part", "v.f137.mp4", "v.temp.mp4", "v.mp4.ytdl"))
      and not any(srv.PARTIAL_RE.search(n) for n in ("Me at the zoo.mp4", "Concierto 2024.mkv")))
check("enlaces de descarga: https sí, texto o comillas no",
      bool(srv.URL_RE.match("https://www.youtube.com/watch?v=jNQXAC9IVRw"))
      and not srv.URL_RE.match("no es un enlace") and not srv.URL_RE.match("https://x.com/a'b"))
check("start_download rechaza lo que no es enlace", "enlace" in srv.start_download("hola"))
check("mpv: ATRÁS (Esc) cierra el video", any(a.startswith("--input-conf=") for a in srv.mpv_command(srv.Path("/tmp/v.mp4")))
      and srv.MPV_INPUT.read_text().startswith("ESC quit"))
check("versión del hub para recargarse solo", srv.file_rev("index.html") > 0 and srv.file_rev("no-existe.html") == 0)

# --- Karaoke con puntaje: letra LRC, versión de YouTube que calza y nombre del archivo guardado
check("karaoke_key = claveKaraoke() de karaoke.html",
      srv.karaoke_key("Carlos Vives", "La Gota Fría") == "carlos-vives-la-gota-fria"
      and srv.karaoke_key("Céline Dion", "My Heart Will Go On") == "celine-dion-my-heart-will-go-on"
      and srv.karaoke_key("", "¿?") == "cancion" and len(srv.karaoke_key("A" * 60, "B" * 60)) == 90)
lrc = srv.parse_lrc("[ar:Juanes]\n[00:12.50]Tengo la camisa negra\n[00:16.00][01:20.25]Coro dos veces\n[00:19.10]\nbasura sin tiempo\n[1:02:03]raro")
check("parse_lrc: tiempos, líneas repetidas, pausas y sin metadatos",
      [(x["t"], x["text"]) for x in lrc] == [(12.5, "Tengo la camisa negra"), (16.0, "Coro dos veces"), (19.1, ""),
                                            (62.03, "raro"), (80.25, "Coro dos veces")])
cands = [{"id": "aaaaaaaaaaa", "duration": 233, "channel": "Karaokes", "title": "La Camisa Negra (Versión Karaoke)"},
         {"id": "bbbbbbbbbbb", "duration": 248, "channel": "JuanesVEVO", "title": "Juanes - La Camisa Negra"},
         {"id": "ccccccccccc", "duration": 217, "channel": "Juanes - Topic", "title": "La Camisa Negra"},
         {"id": "ddddddddddd", "duration": 216, "channel": "Fan", "title": "La Camisa Negra (En Vivo)"}]
pick = srv.pick_audio(cands, 217.0)
check("pick_audio: la grabación del disco (misma duración, «- Topic»), no karaoke ni en vivo",
      pick and pick["id"] == "ccccccccccc" and pick["diff"] == 0)
check("pick_audio: nada parecido -> None", srv.pick_audio(cands[:2], 120.0) is None and srv.pick_audio([], 200) is None)
items = [{"trackName": "La Camisa Negra", "artistName": "Juanes", "syncedLyrics": "[00:01.00]x", "instrumental": False},
         {"trackName": "Camisa", "artistName": "Otro", "syncedLyrics": "[00:01.00]x"},
         {"trackName": "La Camisa Negra", "artistName": "Juanes", "syncedLyrics": None}]
check("lrclib_pick: título y artista calzan y tiene letra sincronizada",
      srv.lrclib_pick(items, "Juanes", "La camisa negra") is items[0]
      and srv.lrclib_pick(items[1:], "Juanes", "La camisa negra") is None)
check("karaoke_cached rechaza claves raras (sin salir de la carpeta)",
      srv.karaoke_cached("../../etc/passwd") is None and srv.karaoke_cached("") is None)
check("karaoke: perfil custom (micrófono y letra en el celular)", srv.profile_for_app("karaoke") == "custom")
check("sopa de letras: juego propio publicado, perfil custom y ventana reconocida",
      "sopa" in srv.CUSTOM_GAMES and srv.profile_for_app("sopa") == "custom"
      and srv.classify_window("127.0.0.1__sopa.html Brave-browser", "Sopa de letras") == "sopa")
_temps = iter([85, 82, 70])
check("Mac caliente: la descarga de fondo espera a que baje de 78 °C",
      srv.esperar_mac_fresco(dormir=lambda s: None, leer=lambda: next(_temps)) == 60)
check("Mac fresco o sin sensor: no espera",
      srv.esperar_mac_fresco(dormir=lambda s: None, leer=lambda: 60) == 0 and srv.esperar_mac_fresco(dormir=lambda s: None, leer=lambda: None) == 0)
check("Mac que no se enfría: deja de esperar a los 15 min",
      srv.esperar_mac_fresco(dormir=lambda s: None, leer=lambda: 90) == srv.TEMP_ESPERA_MAX)
check("pasatiempos: juego de familia (12 celulares), perfil custom, se abre y ventana reconocida",
      "pasatiempos" in srv.CUSTOM_GAMES and "pasatiempos" in srv.FAMILY_GAMES and srv.profile_for_app("pasatiempos") == "custom"
      and srv.APPS["pasatiempos"][-1].endswith("/pasatiempos.html")
      and srv.classify_window("127.0.0.1__pasatiempos.html Brave-browser", "Batalla de pasatiempos") == "pasatiempos")
check("impostor: juego de familia (12 celulares), perfil custom y ventana reconocida",
      "impostor" in srv.CUSTOM_GAMES and "impostor" in srv.FAMILY_GAMES and srv.profile_for_app("impostor") == "custom"
      and srv.classify_window("127.0.0.1__impostor.html Brave-browser", "¿Quién es el impostor?") == "impostor")
check("tertulia en familia: juego propio publicado, perfil custom y ventana reconocida",
      "tertulia" in srv.CUSTOM_GAMES and srv.profile_for_app("tertulia") == "custom"
      and srv.classify_window("127.0.0.1__tertulia.html Brave-browser", "Tertulia en familia") == "tertulia")
check("Trío Elemental: juego propio publicado, perfil custom, ventana reconocida y solo J1-J4",
      "trio" in srv.CUSTOM_GAMES and srv.profile_for_app("trio") == "custom" and "/trio.html" in srv.PUBLIC_FILES
      and srv.classify_window("127.0.0.1__trio.html Brave-browser", "Trío Elemental") == "trio"
      and "trio" not in srv.FAMILY_GAMES)

# --- Voz (Piper): sin texto o sin Piper instalado no hay archivo (el juego usa la voz del navegador)
check("tts: texto vacío -> None", srv.tts_file("   ") is None)
_piper = srv.PIPER
srv.PIPER = srv.Path("/no/existe/piper")
check("tts: sin Piper -> None", srv.tts_file("Hola") is None)
srv.PIPER = _piper
check("tts: precargar recorta la lista (máx. 200) y descarta vacías",
      srv.tts_precargar(["", "  ", *["x"] * 250]) == 200)

# --- Karaoke: canciones obligatorias (géneros con «obligatorio: true» en assets/canciones.js)
_obl = srv.karaoke_obligatorias()
check("karaoke_obligatorias: lee los seis géneros obligatorios (≥ 130 canciones)", len(_obl) >= 130)
check("karaoke_obligatorias: incluye a Jorge Celedón y AlcolirykoZ",
      ("Jorge Celedón", "Ay hombe") in _obl and ("AlcolirykoZ", "Aguanilé") in _obl)
check("karaoke_obligatorias: incluye a Ricardo Montaner y el rap de Medellín",
      ("Ricardo Montaner", "Déjame llorar") in _obl and ("Crew Peligrosos", "Medayork") in _obl
      and ("Mc Kno", "El último samurái") in _obl)
check("karaoke_obligatorias: (artista, título) con tildes intactas",
      ("Vicky", "Y nunca comprendí") in _obl and ("Andrés Cepeda", "Día tras día") in _obl
      and ("El Trío América", "El camino de la vida") in _obl)
check("karaoke_obligatorias: no trae géneros normales", ("Luis Miguel", "La barca") not in _obl)
check("karaoke_obligatorias: sin repetidas", len({srv.karaoke_key(a, t) for a, t in _obl}) == len(_obl))
check("yt-dlp del karaoke por IPv4 (el IPv6 de la casa no responde)", "--force-ipv4" in srv.YTDLP_NET)

# --- Auditoría de estabilidad (2026-11-14): una sola cola de precarga, que se descarta al cerrar el juego
srv.time.sleep(0.5)                      # la cola anterior se vacía sola (sin Piper cada frase es instantánea)
_generadas = []
_tts_real = srv.tts_file
srv.tts_file = lambda t, r=1.0, urgente=True, region="": (_generadas.append(t), srv.time.sleep(0.05))[0]
srv.tts_precargar([f"frase {i}" for i in range(40)])
srv.tts_precargar([f"otra {i}" for i in range(40)])
check("tts: dos pedidos de precarga comparten una cola y un solo hilo",
      sum(1 for t in srv.threading.enumerate() if t.name == "voz") == 1 and len(srv.TTS_COLA) > 40)
srv.tts_cancelar_precarga()
srv.time.sleep(0.3)
check("tts: al cerrarse el juego la precarga pendiente se descarta (el Mac descansa)",
      not srv.TTS_COLA and len(_generadas) < 20
      and not any(t.name == "voz" for t in srv.threading.enumerate()))
srv.tts_file = _tts_real

# --- Hilos de pulsos y giros: dormidos mientras nadie los necesita (antes daban 120 vueltas por segundo)
check("pulsos y giros: sin nada pendiente los hilos duermen", not srv.PULSE_EVT.is_set() and not srv.TURN_EVT.is_set())
srv.set_turn("c1", 0.8)
check("giros: al girar se despierta el hilo", srv.TURN_EVT.is_set() and "c1" in srv.TURN)
srv.set_turn("c1", 0.0)
check("giros: soltar quita el giro", "c1" not in srv.TURN)

# --- Guardián: no reinicia Brave si alguien usa el menú con el teclado del Mac
set_active("hub")
_now = srv.time.time()
srv.LAST_INPUT[0] = _now - 3600
srv.HEALTH.update(hub_poll=_now, hub_input_idle=5.0)
check("hub_idle: con teclas recientes en el menú NO está en reposo", srv.hub_idle(_now) is False)
srv.HEALTH.update(hub_poll=_now, hub_input_idle=1200.0)
check("hub_idle: 20 min sin teclas ni celulares = en reposo", srv.hub_idle(_now) is True)
srv.HEALTH.update(hub_poll=_now - 120, hub_input_idle=1200.0)
check("hub_idle: sin latido reciente del menú no se decide nada", srv.hub_idle(_now) is False)

# --- «Cerrar el Centro Multimedia»: con la marca puesta el guardián no reabre el menú
srv.CERRADO_FLAG = srv.Path(tmp) / "centro-multimedia-cerrado"
_abiertos = []
srv.launch_hub = lambda: _abiertos.append(1)
srv.list_windows = lambda: []
srv.refresh_tls = lambda: None
_g = srv.Guardian()
srv.HEALTH.update(hub_missing_since=_now - 60, last_restart=0.0)
srv.CERRADO_FLAG.write_text("x")
_g.check()
check("cerrado a propósito: el guardián NO reabre el menú", srv.modo_escritorio() and not _abiertos)
srv.salir_modo_escritorio()
srv.HEALTH.update(hub_missing_since=_now - 60, last_restart=0.0)
_g.check()
check("sin la marca, el guardián reabre el menú que falta", not srv.modo_escritorio() and _abiertos == [1])

# --- Wi-Fi: lectura de «nmcli -t» (los dos puntos del nombre vienen escapados) y tipos de error
check("nmcli: campos con «\\:» escapado", srv._nm_fields(r"*:Casa\: piso 2:78:WPA2") == ["*", "Casa: piso 2", "78", "WPA2"])
_lista = "\n".join([
    r" :CLARO_WIFI33:55:WPA2 WPA3",
    r"*:CLARO_WIFI33:90:WPA2 WPA3",      # el mismo router con dos antenas: una sola fila, la señal más fuerte
    r" :Vecino\: 5G:97:WPA2",
    r" :Parque gratis:40:",               # abierta
    r" ::30:WPA2",                        # oculta: se ignora
    r" :A3N:62:WPA2",
])
_redes = srv.parse_wifi_list(_lista, saved={"A3N", "CLARO_WIFI33"})
check("wifi: sin repetidos, sin ocultas, la conectada primero y el resto por señal",
      [n["ssid"] for n in _redes] == ["CLARO_WIFI33", "Vecino: 5G", "A3N", "Parque gratis"]
      and _redes[0]["active"] and _redes[0]["signal"] == 90)
check("wifi: marca las guardadas y las abiertas",
      _redes[2]["saved"] and not _redes[1]["saved"] and not _redes[3]["secure"] and _redes[1]["secure"])
check("wifi: tipos de error de nmcli",
      srv.wifi_error(4, "Error: Connection activation failed: (7) Secrets were required, but not provided.") == "clave"
      and srv.wifi_error(10, "Error: No network with SSID 'x' found.") == "no_encontrada"
      and srv.wifi_error(124, "timeout") == "tiempo"
      and srv.wifi_error(1, "Error: algo raro") == "fallo")
check("wifi: nombre vacío o clave corta se rechazan sin llamar a nmcli",
      srv.wifi_connect("", "")["error"] == "no_encontrada" and srv.wifi_connect("Casa", "1234")["error"] == "clave_corta"
      and srv.wifi_connect("x" * 40, "")["error"] == "no_encontrada")
check("wifi: sin NetworkManager avisa en vez de fallar", srv.wifi_status()["error"] == "sin_nmcli")
check("memoria: sin PSI (este PC) no hay aviso", srv.read_mem_pressure() is None)


# --- Conexión (2026-11-15): un celular que se bloquea conserva su jugador 15 min
srv.CLIENTS["dormilon"] = {"slot": 7, "ts": srv.time.time() - 600, "ws": None, "ip": "", "stick_keys": set(), "btn_keys": set(),
                           "mbtns": set(), "mode_override": "auto", "hold": srv.time.time() + 300}
_s, _t = srv.claim_slot("nuevo-cel", 7, ws_writer=object())
check("bloqueado hace 10 min con «sleep»: nadie le quita su jugador", _s != 7 and _t == 7)
_s, _t = srv.claim_slot("dormilon", 7, ws_writer=object())
check("al volver recupera su jugador y deja de estar guardado", _s == 7 and srv.CLIENTS["dormilon"]["hold"] == 0)
srv.CLIENTS["dormilon"].update(ws=None, ts=srv.time.time() - 600)
_s, _t = srv.claim_slot("otro-cel", 7, ws_writer=object())
check("sin «sleep» el puesto se libera a los 45 s, como antes", _s == 7)
for _k in ("dormilon", "nuevo-cel", "otro-cel"):
    srv.CLIENTS.pop(_k, None)
check("SLEEP_HOLD = 15 min", srv.SLEEP_HOLD == 900)

# --- QR para entrar al Wi-Fi del Mac (formato estándar con escapes)
check(r'wifi_qr_text: WPA con ; , : " y \ escapados',
      srv.wifi_qr_text('Casa;"Pérez"', r"cl:ave\x,", "wpa-psk") == r'WIFI:T:WPA;S:Casa\;\"Pérez\";P:cl\:ave\\x\,;;')
check("wifi_qr_text: red abierta sin clave", srv.wifi_qr_text("Parque", "", "") == "WIFI:T:nopass;S:Parque;;")
check("wifi_qr_text: WPA3 (sae) también como WPA", srv.wifi_qr_text("A3N", "12345678", "sae").startswith("WIFI:T:WPA;S:A3N;P:12345678"))
check("wifi_share: sin NetworkManager no inventa nada", srv.wifi_share() == {"ssid": None, "qr": None} and srv.wifi_nombre(force=True) is None)

# --- OpenArena: J2-J4 miran arriba/abajo con teclas (deslizar el dedo en la zona de apuntar)
_b2 = srv.QUAKE4_BINDS[2]
check("OpenArena: todos los jugadores tienen mirar arriba/abajo",
      all(srv.QUAKE4_BINDS[s].get("lookU") and srv.QUAKE4_BINDS[s].get("lookD") for s in (1, 2, 3, 4)))
_todas = [k for s in (1, 2, 3, 4) for k in srv.QUAKE4_BINDS[s].values()]
_mirar = [srv.QUAKE4_BINDS[s][a] for s in (1, 2, 3, 4) for a in ("lookU", "lookD")]
check("OpenArena: las teclas de mirar no chocan con ninguna otra", all(_todas.count(k) == 1 for k in _mirar))
_k = srv.look_keys_for_aim(_b2, 0, -40)
check("deslizar hacia arriba = mirar arriba (proporcional)", len(_k) == 1 and _k[0][0] == _b2["lookU"] and abs(_k[0][1] - 40 / srv.LOOK_KEY_DIV) < 1e-9)
_k = srv.look_keys_for_aim(_b2, 30, 20)
check("en diagonal gira y mira abajo a la vez", [k for k, _ in _k] == [_b2["turnR"], _b2["lookD"]])
check("un temblor del dedo no mueve la cámara", srv.look_keys_for_aim(_b2, 0.5, -0.8) == [])
_cfg = open(os.path.join(os.path.dirname(SERVER), "sistema", "openarena", "autoexec.cfg"), encoding="utf-8").read()
check("autoexec.cfg: +2lookup/+3lookup/+4lookup con las mismas teclas del servidor",
      'bind 1 "+2lookup"' in _cfg and 'bind 4 "+3lookdown"' in _cfg and 'bind 5 "+4lookup"' in _cfg and 'bind UPARROW "+lookup"' in _cfg)
EVENTS.clear()
set_active("openarena4p")
srv.handle_pad_packet("c3", 3, {"t": "aim", "dx": 0, "dy": 50})
check("OpenArena J3: deslizar hacia abajo pulsa su tecla de mirar abajo", ("key", "4", True) in EVENTS)

# --- Brave actualizado con el menú abierto (YouTube y Spotify salían en negro)
_bin = os.path.join(tmp, "brave")
open(_bin, "w").close()
_orig_bin, srv.BRAVE_BIN = srv.BRAVE_BIN, srv.Path(_bin)
_mt = os.path.getmtime(_bin)
check("Brave abierto después de instalarse: no está desactualizado",
      srv.brave_desactualizado([(1, True, 0, _mt + 5), (2, False, 0, _mt - 999)]) is False)
check("Brave abierto antes de la actualización: desactualizado",
      srv.brave_desactualizado([(1, True, 0, _mt - 600)]) is True)
check("sin Brave abierto no hay nada que reiniciar", srv.brave_desactualizado([]) is False)
srv.BRAVE_BIN = srv.Path(os.path.join(tmp, "no-existe"))
check("sin el ejecutable de Brave no reinicia", srv.brave_desactualizado([(1, True, 0, 0.0)]) is False)
srv.BRAVE_BIN = _orig_bin

print(f"\n{'TODO OK' if not fails else str(fails) + ' FALLOS'}")
sys.exit(1 if fails else 0)
