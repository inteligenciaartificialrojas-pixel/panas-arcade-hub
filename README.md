# Centro Multimedia

Consola de **cine, TV, música y juegos en familia** para un MacBook Air 11" con Zorin OS (XFCE).
La pantalla del Mac (o la TV conectada) muestra el hub, y **los celulares de la casa son los mandos**:
se emparejan escaneando un QR y controlan menús, películas y juegos de hasta 4 jugadores
(hasta **12** en los juegos de familia que no dividen la pantalla).

## Cómo funciona

```
 Celulares (mando.html)  ──WebSocket /ws──►  server.py  ──XTest / uinput──►  juego o app en pantalla
        ▲  PIN de 4 dígitos                      │
        └──────── QR en el hub ◄── index.html ◄──┘  (Brave en modo app, pantalla completa)
```

- **`server.py`** es el corazón: servidor HTTP (`:19870`) y HTTPS (`:19443`) con solo la biblioteca estándar de Python.
  - Recibe a los mandos por WebSocket (`role=pad`, con PIN) y detecta qué ventana está activa (`wmctrl`).
  - Según la app en pantalla, traduce el celular a **teclas/ratón X11** (XTest), a **mandos Xbox virtuales**
    (`uinput` + `python3-evdev`) o a mensajes para los **juegos propios** (perfiles en `APP_PROFILE`).
  - Abre y cierra apps (una a la vez), vuelve al hub con el botón Inicio, controla el volumen (`pactl`),
    escribe texto (`xdotool`), genera voz sin internet (Piper) y prepara canciones de karaoke (letras de LRCLIB).
  - Un *guardián* vigila Brave: lo recarga o reinicia si se cuelga o pasa de ~800 MB.
- **`index.html`** — el hub: catálogo por secciones, sala de jugadores, QR de emparejamiento y diagnóstico del Mac.
- **`mando.html`** — el control en el celular: cruceta, joystick, botones, touchpad, teclado y las pantallas
  que pida cada juego (cartón de bingo, respuestas, micrófono, inclinación…).
  - **Botones a la medida** (⚙️ → ✏️): cada celular puede mover, agrandar (pellizcar o − ＋) u ocultar los botones
    de cada pantalla; se guarda en ese celular y se vuelve a lo original con «↺ Original».
  - **Juegos de disparos**, tres tipos de control (botón 🎮 en el mando o ⚙️): *Clásico* (mover + deslizar para mirar),
    *Fácil* (un solo joystick: arriba avanza, a los lados gira la cabeza; el otro pulgar dispara) e *Inclinar*
    (se mira girando el celular como un volante; requiere el modo seguro https).
  - **Ayudas de accesibilidad**: disparar con un toque (sin mantener el dedo), «🔒 Avanzar solo», velocidad de giro,
    zona muerta del joystick para manos que tiemblan y botones hasta tamaño «Gigante».

### Jugadores

Cada celular toma un puesto con su animal y color: **Oso 🐻** (azul), **Ardilla 🐿️** (rojo),
**Ratón 🐭** (verde) y **Burro 🫏** (amarillo). Los juegos de 1 jugador usan al Oso.

En los juegos de familia que no dividen la pantalla (Bingo, Preguntas, Karaoke, Tertulia, Lanza y gana y
Sopa de letras) se suman hasta 8 celulares más: **Gato 🐱**, **Perro 🐶**, **Conejo 🐰**, **Rana 🐸**,
**Pingüino 🐧**, **Vaca 🐮**, **León 🦁** y **Pulpo 🐙** (12 en total; la lista está en `assets/jugadores.js`).
En los demás juegos esos puestos ven un aviso y no controlan nada.

### Narradores regionales

Los comentarios de **Lanza y gana** (tejo, bolos, dardos), el binguero del **Bingo** y la **Sopa de letras** hablan
en criollo de 9 regiones: **Paisa ☕, Costeño 🌴, Rolo 🏙️, Boyaco 🥔, Pastuso 🌋, Valluno 💃, Santandereano 🐜,
Llanero 🐎 y del Pacífico 🥁** («¡Ala, sumercé!», «¡Erda, mi llave!», «¡Ananay, qué mecha tan bonita!»…).
En el menú del juego, **«Narra»** (tecla N) elige una región o **«Todas»**: el comentarista cambia en cada turno o balota
y su nombre sale en pantalla. La elección se guarda en el Mac y vale para todos los juegos.

No existe voz colombiana para Piper, así que cada región se arma con una de las dos voces latinas, su ritmo y
«cantadito», un tono propio y el texto escrito como se pronuncia allá (el costeño se come la «s»: «¡Eso pino etán
clavao!»). Las preguntas del Concurso y las palabras de la Sopa se leen con la voz neutra para que se entiendan bien.
Los bancos de frases están en cada juego (`DICHOS_REGION`, `BINGO_REGION`, `SOPA_REGION`); las voces, en
`VOCES_REGION` de `server.py`; la lista de regiones, en `assets/regiones.js`.

## Qué incluye

| Sección | Contenido |
|---|---|
| **Juegos propios** (HTML, sin internet) | Bingo familiar, Concurso de preguntas, ¡Esquiva!, Lanza y gana, Karaoke familiar, Tertulia en familia, Batalla de sopa de letras, Fiesta 4J, Carreras 4J, Arena de Bombas, Cyber Arena 4J (shooter en pantalla dividida) |
| **Juegos nativos** | SuperTuxKart, BombSquad, OpenArena 4J, Motos de luz (Armagetron), Frozen Bubble, Hedgewars |
| **Juegos web** | Gun Mayhem 1 y 2, Tank Trouble, MiniBattles, Fuego y Agua, Basket Random, Krunker, Deadshot, Shell Shockers, Smash Karts, HaxBall, TETR.IO, Ajedrez (Lichess), Poki, CrazyGames, y juegos con cada celular (Gaming Couch, PadConsole, Gartic Phone, Skribbl, Colonist) |
| **Cine y TV** | Stremio, YouTube, Pluto TV, ViX, IPTVnator, videos descargados (mpv) |
| **Música** | Spotify, YouTube Music |
| **Herramientas** | Conectar Wi-Fi, Cerrar Centro Multimedia, LocalSend, VS Code, Terminal IA, Mis carpetas, Estado del Mac |

## Estructura

```
server.py            Servidor del hub y de los mandos
session-start.sh     Arranque al iniciar sesión: reinicia el servicio y abre el hub en Brave
abrir.sh             Ícono «Centro Multimedia»: arranca el servidor si se cerró y abre (o trae al frente) el hub
index.html           Hub (pantalla principal)
mando.html           Mando (celular)
*.html               Juegos propios (bingo, preguntas, karaoke, fiesta, shooter4p…)
assets/              Fuentes, íconos, portadas, catálogo de canciones, voz y música de fondo
vendor/qrcode/       Librería qrcode incluida (para el QR de emparejamiento)
sistema/             Scripts de instalación por fases, mantenimiento, arreglos y respaldo
instalacion/         Servicio systemd, lanzadores (.desktop) e ícono para instalar en otra máquina
```

Fuera del repositorio (no se suben a git):

| Ruta | Qué es |
|---|---|
| `~/.config/centro-multimedia/pin` | PIN de los mandos (se crea solo) |
| `~/.config/centro-multimedia/tls/` | Certificado propio para HTTPS (lo necesita el sensor de inclinación del celular) |
| `~/.config/centro-multimedia/enlaces.json` | Último chequeo de los enlaces web del catálogo |
| `~/.config/systemd/user/centro-multimedia.service` | Servicio que mantiene vivo `server.py` |
| `~/.config/autostart/centro-multimedia.desktop` | Ejecuta `session-start.sh` al entrar al escritorio |
| `~/.local/opt/piper/` | Voz neuronal Piper (`es_MX-ald-medium` y `es_MX-claude-high`) |
| `~/.cache/centro-multimedia/` | Caché de voz y karaoke |

## Instalar en otra máquina

Probado en **Zorin OS 18 Lite** (Ubuntu 24.04, XFCE, sesión X11). Otras distribuciones basadas en Ubuntu
deberían servir; en sesión **Wayland** no funcionan las teclas simuladas ni la detección de ventanas.

### 1. Paquetes del sistema

```bash
sudo apt update
sudo apt install -y git python3 python3-evdev wmctrl xdotool pulseaudio-utils mpv curl
```

**Brave** (el hub y los juegos web se abren en él), desde su repositorio oficial:

```bash
curl -fsSL https://dl.brave.com/install.sh | sh
```

### 2. Descargar el proyecto

La carpeta **debe** quedar en `~/.local/share/centro-multimedia` (el servicio y los scripts la buscan ahí):

```bash
git clone https://github.com/inteligenciaartificialrojas-pixel/centro-multimedia.git ~/.local/share/centro-multimedia
cd ~/.local/share/centro-multimedia
```

El repositorio es privado: inicia sesión antes con `gh auth login` (paquete `gh`) o usa una llave SSH.

### 3. Servicio, arranque automático e ícono

```bash
cd ~/.local/share/centro-multimedia/instalacion

# Servidor como servicio de usuario (se reinicia solo si falla)
mkdir -p ~/.config/systemd/user
cp centro-multimedia.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now centro-multimedia.service

# Ícono y acceso en el menú de aplicaciones
install -Dm644 centro-multimedia.svg ~/.local/share/icons/hicolor/scalable/apps/centro-multimedia.svg
sed "s#@HOME@#$HOME#" centro-multimedia.desktop > ~/.local/share/applications/centro-multimedia.desktop
chmod +x ../abrir.sh ../session-start.sh

# Abrir el hub al iniciar sesión
mkdir -p ~/.config/autostart
sed "s#@HOME@#$HOME#" centro-multimedia-inicio.desktop > ~/.config/autostart/centro-multimedia.desktop
```

Comprobar: `curl -s http://127.0.0.1:19870/api/status` debe responder, y el PIN de los mandos queda en
`~/.config/centro-multimedia/pin` (se crea solo, igual que el certificado HTTPS).

### 4. Firewall (si `ufw` está activo)

Los celulares entran por la red de la casa a los puertos **19870** (hub y mandos) y **19443** (mando seguro,
necesario para los juegos de inclinar el celular):

```bash
for NET in 192.168.0.0/16 10.0.0.0/8 172.16.0.0/12; do
  sudo ufw allow from "$NET" to any port 19870 proto tcp comment 'Hub y mandos (con PIN)'
  sudo ufw allow from "$NET" to any port 19443 proto tcp comment 'Mando seguro'
done
```

### 5. Mandos virtuales tipo Xbox (SuperTuxKart, BombSquad)

`bash sistema/fase3-mandos-stk.sh` instala SuperTuxKart y `python3-evdev`, y da acceso a `/dev/uinput`
al usuario sentado frente a la máquina. Luego: `systemctl --user restart centro-multimedia.service`.
Después de abrir y cerrar SuperTuxKart una vez, `python3 sistema/configurar-stk.py` deja los controles listos.

### 6. Opcionales

Cada uno se puede saltar: el hub funciona igual y solo esa opción del catálogo no abrirá.

| Qué | Cómo |
|---|---|
| Juegos nativos (Hedgewars, Motos de luz, Frozen Bubble) | `bash sistema/fase4-juegos-nativos.sh`; abre y cierra cada juego una vez y luego `python3 sistema/juegos-nativos/configurar.py` |
| Voz sin internet (bingo, preguntas, tertulia…) | [Piper](https://github.com/rhasspy/piper/releases) en `~/.local/opt/piper/` y las voces `es_MX-ald-medium.onnx` y `es_MX-claude-high.onnx` (+ sus `.json`) de [piper-voices](https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_MX) en `~/.local/opt/piper/voces/`; los narradores regionales usan además `ffmpeg` (con rubberband) para el tono |
| OpenArena 4J | Spearmint + OpenArena con el lanzador `~/.local/opt/spearmint/run_openarena_4p.sh` |
| BombSquad | En `~/.local/opt/bombsquad/` con el lanzador `run_bombsquad.sh` |
| IPTVnator | AppImage en `~/.local/opt/iptvnator/iptvnator` |
| Stremio | `stremio-service` (el hub abre web.stremio.com) |
| LocalSend, VS Code, Geany | Desde sus páginas oficiales o el centro de software |
| Videos descargados | Archivos en `~/Vídeos`; el comando `bajar-video` usa `yt-dlp` en `~/.local/bin` |
| Brave sin avisos ni ventanas molestas | Con Brave cerrado: `python3 sistema/brave-sin-avisos.py` y `python3 sistema/brave-listas.py` |
| Entrar directo al hub al encender | Cambiar `autologin-user` en `sistema/50-autologin-a3n.conf` por tu usuario y ejecutar `sh sistema/activar-autologin.sh` (reinicia la máquina) |

> **Cuidado:** `sistema/mantenimiento-fase1.sh` y `sistema/fase4-mantenimiento.sh` son específicos de este
> MacBook Air: **reinician el firewall**, dejan SSH **solo con llave** y tocan los ventiladores (`mbpfan`).
> No los ejecutes en otra máquina sin leerlos antes.

## Uso diario

1. Encender el Mac: el hub se abre solo.
2. En cada celular (mismo Wi-Fi), escanear el QR del hub y escribir el PIN.
3. Elegir sección y juego con los celulares. El botón **Inicio** del mando vuelve al hub.

## Mantenimiento

```bash
# Estado y registros del servidor
systemctl --user status centro-multimedia.service
journalctl --user -u centro-multimedia.service -f

# Aplicar cambios de server.py (los juegos abiertos no se cierran: KillMode=process)
systemctl --user restart centro-multimedia.service

# Modo depuración
HUB_DEBUG=1 python3 server.py

# Respaldo de configuración (sin secretos) -> /tmp/cm-respaldo-<fecha>.tar.gz
bash sistema/respaldo.sh
```

Los cambios de los archivos `.html` se ven al recargar la página (F5); no hace falta reiniciar el servicio.

### Endpoints útiles

| Ruta | Para qué |
|---|---|
| `GET /api/status` | ¿Está vivo el servidor? |
| `GET /api/health` | Temperatura, Wi-Fi, memoria de Brave, enlaces caídos |
| `GET /api/qr` | QR de emparejamiento |
| `POST /api/launch` | Abrir una app del catálogo |
| `POST /api/check_links` | Volver a revisar los enlaces web |
| `GET /api/wifi` · `POST /api/wifi` | Redes Wi-Fi a la vista y conectarse a una (solo desde la pantalla del hub; usa `nmcli`) |
| `POST /api/quit` | Cerrar el Centro Multimedia: cierra hub y juegos y detiene el servicio (se reabre con `abrir.sh`) |

## Dependencias

- Zorin OS 18 / Ubuntu 24.04 con sesión **X11** (XFCE)
- `python3` (solo biblioteca estándar) y opcional `python3-evdev` para los mandos virtuales
- `brave-browser`, `wmctrl`, `xdotool`, `pactl` (PulseAudio/PipeWire), `mpv`
- Opcionales según el juego: SuperTuxKart, BombSquad, Spearmint/OpenArena, Armagetron, Frozen Bubble, Hedgewars, Stremio, IPTVnator, Piper

## Seguridad

- El hub y los endpoints que controlan el Mac solo aceptan conexiones locales; los mandos necesitan el PIN.
- Tras 8 PIN fallidos en un minuto, esa IP queda bloqueada un rato.
- El PIN, la llave HTTPS y los perfiles del navegador **nunca** se guardan en el repositorio.
