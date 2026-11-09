# Guía Completa del Proyecto (Handoff para Claude Code)

Este documento resume **todo lo configurado, instalado y programado** en el proyecto de transformación del **MacBook Air 11" (Early 2015, `MacBookAir7,1`, 4 GB RAM, 128 GB SSD)** a un **Centro de Entretenimiento Familiar + Estación de Viaje y Programación con Zorin OS 18.1 Lite (Ubuntu 24.04 XFCE)**.

---

## 1. Dónde están guardados todos los archivos

### En este PC con Windows (Copia maestra local):
- **Carpeta principal limpia:** `C:\Users\USER\Documents\Centro-Multimedia-MacBook\`
- **Carpeta original de trabajo (Antigravity scratch):** `C:\Users\USER\.gemini\antigravity\brain\1cb394a3-9eb5-4d1c-a6c1-f717bd846f89\scratch\hub\`
- **Llave SSH privada (acceso sin contraseña al Mac):** `C:\Users\USER\.ssh\macbook_zorin_ed25519`
- **Archivos incluidos en la carpeta:**
  - `server.py`: Servidor backend en Python puro (`ThreadingHTTPServer` + WebSocket RFC 6455 nativo en puerto `19870` + inyección X11 con `libX11.so.6` y `libXtst.so.6`).
  - `index.html`: Interfaz principal estilo Smart TV / Consola (6 pestañas, estado de batería/RAM/mandos conectados, generador QR).
  - `mando.html`: Control inalámbrico web para hasta 4 celulares simultáneos (`🔵 J1`, `🔴 J2`, `🟢 J3`, `🟡 J4`) con Cruceta multi-touch, Joystick 360° de origen flotante, botones de giro `↺/↻`, touchpad de mira 360° y auto-rotación horizontal CSS.
  - `shooter4p.html`: **Cyber Arena 4J** — Shooter 3D en primera persona a pantalla dividida (2×2) para 4 jugadores locales en HTML5 Canvas + WebAudio (funciona 100% offline).
  - `setup_entertainment.sh`: Script que configuró el tema oscuro `ZorinBlue-Dark`, el Dock inferior de XFCE (`docklike-3.rc`), iconos SVG personalizados y las carpetas del Escritorio.
  - `authorize_mac.ps1`: Script histórico que autorizó la llave SSH. El `sudo` sin contraseña que creaba (`/etc/sudoers.d/99-antigravity-setup`) **ya no existe**: hoy `sudo` en el Mac pide la contraseña de `a3n`, así que todo cambio en `/etc` lo tiene que confirmar el usuario (por ejemplo con `ssh -t ... "sudo ..."` en una terminal interactiva).
  - `sistema/`: Copia maestra de la configuración de arranque tipo consola (ver sección 1.1):
    - `50-autologin-a3n.conf` → `/etc/lightdm/lightdm.conf.d/50-autologin-a3n.conf`
    - `centro-multimedia.service` → `/home/a3n/.config/systemd/user/centro-multimedia.service`
    - `session-start.sh` → `/home/a3n/.local/share/centro-multimedia/session-start.sh`
    - `centro-multimedia-autostart.desktop` → `/home/a3n/.config/autostart/centro-multimedia.desktop`
    - `activar-autologin.sh` y `quitar-clave-llavero.py` → `/home/a3n/.local/share/centro-multimedia/sistema/` (scripts de un solo uso que abren una ventana en la pantalla del Mac para que el usuario escriba su contraseña; ver sección 1.1)

### En el MacBook Air (Zorin OS 18.1 Lite — Producción):
- **Usuario Linux:** `a3n`
- **IP en red local (Wi-Fi casa):** `192.168.0.183`
- **IP en Tailscale (acceso remoto):** `100.69.185.95`
- **Carpeta del Centro Multimedia en producción:** `/home/a3n/.local/share/centro-multimedia/`
  - Contiene `server.py`, `index.html`, `mando.html`, `shooter4p.html` y `/home/a3n/.local/share/centro-multimedia/vendor/` (librería `qrcode` para generar el SVG del QR sin internet).
- **Servicio systemd (auto-arranca al encender el Mac):**
  - Archivo: `/home/a3n/.config/systemd/user/centro-multimedia.service`
  - Reiniciar servicio: `systemctl --user restart centro-multimedia.service`
  - Ver logs en vivo: `journalctl --user -u centro-multimedia.service -f`
  - Tiene `Environment=DISPLAY=:0`, `Environment=XAUTHORITY=%h/.Xauthority` y `KillMode=process` (reiniciar el servicio **no** cierra los juegos/apps abiertos desde el hub). Respaldo de la versión anterior: `centro-multimedia.service.bak`.

### 1.1 Arranque tipo consola (añadido el 2026-11-08)
1. **Inicio de sesión automático:** LightDM entra solo como `a3n` en la sesión `zorin-os-lite` (`/etc/lightdm/lightdm.conf.d/50-autologin-a3n.conf`; para desactivarlo: `sudo rm` de ese archivo). Copia persistente en el Mac: `/home/a3n/.local/share/centro-multimedia/sistema/50-autologin-a3n.conf`.
2. **Al abrir el escritorio** XFCE ejecuta `~/.config/autostart/centro-multimedia.desktop` → `session-start.sh`, que importa `DISPLAY`/`XAUTHORITY`/`XDG_*` al gestor de systemd del usuario, reinicia el servicio (para que conecte con X11 ya con el escritorio listo), espera a que `/api/status` responda y abre el hub con `brave-browser --app=http://127.0.0.1:19870 --start-maximized`.
3. Sin sesión iniciada (pantalla de login) el servicio no corre: no hay `linger` y el gestor de systemd del usuario solo existe mientras haya una sesión abierta. Si aparece `Invalid MIT-MAGIC-COOKIE-1 key` en el log, el servidor intentó conectarse a X11 antes de que existiera el escritorio (se reintenta solo al llegar la primera tecla).
4. Memoria de intercambio real: ZRAM `2.8 GiB` (prioridad 100) **más** `/swapfile` de `3.9 GiB` (prioridad -1, solo se usa cuando la ZRAM se llena).
5. **Llavero GNOME sin contraseña:** con inicio automático el llavero `login` no se desbloquea solo, y Brave se quedaba con la ventana en blanco esperando el diálogo «Desbloquear el depósito de claves de inicio». Se le quitó la contraseña (decisión del usuario, 2026-11-08): `~/.local/share/keyrings/login.keyring` ahora se guarda sin cifrar (empieza con `[keyring]`). Respaldo cifrado con la contraseña anterior: `login.keyring.bak-20261108`. Si el diálogo vuelve a salir, ejecutar `quitar-clave-llavero.py` con `DISPLAY=:0` (contraseña antigua → nueva en blanco).
6. **Cómo pedirle la contraseña al usuario:** las pestañas de la Terminal de la app de Windows no le pasan lo que escribe el usuario a un `ssh -t` con `sudo`. Lo que funciona es abrir una ventana en la pantalla del Mac: `DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority setsid -f xfce4-terminal --disable-server --title "..." -x <script>`.
7. **Ver la pantalla del Mac desde Windows:** `DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xfce4-screenshooter -f -s /tmp/cm_shot.png` y copiarla con `scp` (PIL está instalado para reducirla).

---

## 2. Juegos y Aplicaciones Instaladas en el MacBook Air

1. **Cyber Arena 4J (Pantalla Dividida 3D):**
   - Servido en `http://127.0.0.1:19870/shooter4p.html` (`/home/a3n/.local/share/centro-multimedia/shooter4p.html`).
   - Se conecta por WebSocket a `ws://127.0.0.1:19870/ws?role=game` para recibir los 4 celulares en tiempo real.
2. **OpenArena 4J (Quake III Pantalla Dividida para 4 Jugadores):**
   - Motor **Spearmint 1.0.3** + paquetes de datos **OpenArena 0.8.8** instalados en `/home/a3n/.local/opt/spearmint/`.
   - Script lanzador 4 jugadores: `/home/a3n/.local/opt/spearmint/run_openarena_4p.sh` (carga el mapa sin lava `aggressor` y ejecuta `+2dropin +3dropin +4dropin`).
   - Configuración de 36 teclas sin colisión para los 4 jugadores: `/home/a3n/.local/opt/spearmint/baseoa/autoexec.cfg` y `/home/a3n/.local/opt/spearmint/settings/baseoa/config.cfg`.
3. **BombSquad 1.8.7 (Nativo hasta 8 jugadores):**
   - Instalado en `/home/a3n/.local/opt/bombsquad/` con `libSDL3.so.0` y `libpython3.14.so.1.0` empaquetados en `/home/a3n/.local/opt/bombsquad/lib/`.
   - Lanzador: `/home/a3n/.local/opt/bombsquad/run_bombsquad.sh`.
4. **Cine, TV y Música:**
   - **Stremio:** `stremio-service` nativo + Web UI en Brave (`--app=https://web.stremio.com`).
   - **IPTVnator v0.24.0:** `/home/a3n/.local/opt/iptvnator/iptvnator` (configurado con reproductor `MPV` y listas M3U legales de TDT abierta en `/home/a3n/Vídeos/`).
   - **Brave Browser (con AdBlock agresivo sin anuncios):** Usado en modo `--app=` para YouTube Modo Cine, YouTube Music, Spotify Web, Pluto TV, ViX, Gaming Couch, PadConsole, AirConsole, Gun Mayhem 2, Krunker.io, Deadshot.io, Shell Shockers, Smash Karts, etc.
   - **Descargador de videos para viajes (`bajar-video`):** `/home/a3n/.local/bin/bajar-video` (usa `yt-dlp` para bajar MP4 720p a `/home/a3n/Vídeos/Viajes/`).
5. **Escritorio y Dock:**
   - Carpetas organizadas en `/home/a3n/Escritorio/`:
     - `1 - Cine y TV`
     - `2 - Musica`
     - `3 - Juegos Multijugador`
     - `4 - Viajes y Codigo`
   - Configuración del Dock XFCE: `/home/a3n/.config/xfce4/panel/docklike-3.rc`.
   - Iconos SVG personalizados: `/home/a3n/.local/share/icons/hicolor/scalable/apps/`.

---

## 3. Optimizaciones de Hardware Aplicadas en el MacBook Air (Kernel 7.0.0-42-generic)

- **Wi-Fi Broadcom (`BCM4360`):** Driver `broadcom-sta-dkms` (`wl`) con ahorro de energía desactivado (`/etc/NetworkManager/conf.d/default-wifi-powersave-on.conf` con `wifi.powersave = 2` y `/etc/tlp.d/99-macbook-wifi.conf`) -> velocidad estable de ~240 Mbps.
- **Memoria RAM (4 GB) + ZRAM:** `zram-tools` activo con compresión `zstd` al `75%` (`2.8 GiB` swap en RAM, prioridad `100`, `vm.swappiness=100` en `/etc/sysctl.d/99-zram-macbook.conf`).
- **Cámara FaceTime HD (`14e4:1570`):** Firmware Apple + calibración de color en `/usr/lib/firmware/facetimehd/` y módulo DKMS `facetimehd` (`0.7.0.1`) compilado para kernel `7.0`.
- **Aceleración de Video Intel Broadwell (`HD 6000`):** `i965-va-driver` + `LIBVA_DRIVER_NAME=i965` en `/etc/environment` + `mpv` con `hwdec=auto-safe`.
- **Térmicas, Batería y Trackpad:** `mbpfan`, `tlp`, `thermald` y gestos multitáctiles de 3/4 dedos con `touchegg` (`/home/a3n/.config/touchegg/touchegg.conf`).
- **Herramientas Dev e IA en el Mac:** `git`, `uv`, `ruff`, `btop`, `code` (VS Code optimizado), `geany`, `localsend`, `tailscale`, Node 22 (`fnm`), `claude` (`~/.local/bin/claude`), `gemini` y `agy` (`~/.local/bin/agy`).

---

## 4. Comandos Rápidos para que Claude Code Edite y Despliegue

### Si ejecutas Claude Code desde Windows:
La carpeta es un repositorio **git** (rama `main`; `.gitattributes` fuerza finales LF, así que ya no hace falta `sed` para quitar CRLF).
```powershell
.\deploy.ps1                                # copia server.py, index.html, mando.html, shooter4p.html y assets/, reinicia y comprueba /api/status
.\deploy.ps1 -Files server.py,mando.html    # solo algunos archivos
.\deploy.ps1 -Remoto                        # por Tailscale (100.69.185.95) fuera de casa
```
`deploy.ps1` compila `server.py` antes de copiarlo y falla si el hub no responde. Reiniciar el servicio no cierra los juegos abiertos.

### Si ejecutas Claude Code directamente dentro del MacBook Air:
```bash
cd ~/.local/share/centro-multimedia
# Después de editar cualquier archivo:
systemctl --user restart centro-multimedia.service
```

---

## 5. Fase 1 de mejoras (2026-11-08) — lo que cambió y cómo funciona

Plan completo (auditoría + menú de opciones elegido por el usuario): `C:\Users\USER\.claude\plans\jiggly-herding-sunrise.md`. Se aprobó la selección ⭐; Fase 1 = A1-A5, B1-B8, B13-B15, F5, G1, J1-J3 (B15/IPTV: el usuario pidió **dejar IPTVnator como está**).

### Seguridad de los mandos (A5)
- **PIN de 4 dígitos** guardado en `/home/a3n/.config/centro-multimedia/pin` (permisos 600; se crea solo la primera vez). El QR lleva `http://IP:19870/mando?pin=XXXX`; el celular lo recuerda en `localStorage` (`mando_pin`). Sin PIN, el mando muestra una pantalla para escribirlo (el PIN aparece en el hub, botón 📱 Mandos). 8 intentos fallidos por IP en 60 s bloquean esa IP 60 s.
- `/api/qr` (contiene el PIN), `/api/launch` y el WebSocket `role=game` **solo desde 127.0.0.1**. `/api/key` exige PIN.
- El servidor solo publica `index.html` (solo local), `mando.html`, `shooter4p.html` y `assets/`. Todo lo demás (`server.py`, `vendor/`, `sistema/`) da 404. Se quitó el mensaje `t:"key"` (permitía escribir letras arbitrarias).

### Detección automática del juego (J2) y mapas de controles (B1-B7)
- Un hilo lee la ventana activa por X11 (`WM_CLASS` primero y luego el título) y elige el perfil: ver `WINDOW_RULES` y `APP_PROFILE` en `server.py`. Las ventanas sin clase (avisos/globos de Brave) se ignoran. Terminal, VS Code, archivos → perfil `blocked` (los celulares no envían teclas). Hub → flechas/Enter/Esc (los celulares navegan el menú; ARMA = Tab = siguiente sección). Cine/TV/música → `media` (flechas, espacio = pausa, `f` = pantalla completa, `m` = silencio).
- Tras lanzar algo desde el hub hay 10 s de gracia (`LAUNCH_GRACE`) en que se usa el perfil del juego aunque su ventana aún no aparezca.
- Mapas corregidos: Gun Mayhem 2 J3 = `KP_Divide/KP_7/KP_8/KP_9` + `*`/`-`, J4 = `KP_5/KP_1/KP_2/KP_3` + `0`/`.` (requiere Bloq Num activado, que Zorin deja activado). Tank Trouble = 3 jugadores (J3 con el ratón: deslizar = mover, disparar = clic). MiniBattles (reemplaza 12 MiniBattles) = un botón por jugador `c/n/q/p`. Basket Random = `w` / `Up`. Shooters online (Krunker/Deadshot/Shell Shockers) y arcade online = **solo el J1**; recargar `r`, agacharse `Shift_L`, arma = rueda del ratón.
- URLs corregidas: Fuego y Agua → CrazyGames; Poki → `/es/2-jugadores`; CrazyGames → `/t/2-player` (también en los accesos del Escritorio `11-CrazyGames.desktop` y `12-Poki.desktop`).

### Servidor (J1, F5)
- Candado de envío por conexión (un celular colgado ya no congela a los demás); hilo único para pulsos de giro (`pulse_key`) en vez de un hilo por movimiento; registro en `journalctl` (`HUB_DEBUG=1` en el servicio muestra cada tecla).
- Jugadores sin duplicados: si pides un J ocupado te quedas en el tuyo y el celular avisa; el 5º celular recibe «Ya hay 4 mandos»; al cambiar de J se envía `leave` del anterior. El servidor ya no responde `pong` al juego (creaba un J1 fantasma).
- `poke_idle()` reinicia el temporizador de inactividad de X cada 20 s mientras se juega con celulares (la pantalla no se apaga en Cyber Arena).
- `session-start.sh` abre el hub con `--autoplay-policy=no-user-gesture-required` (sonido sin tocar el Mac; solo surte efecto en el primer Brave que se abre).

### OpenArena (B13)
- Izquierda/derecha del stick ahora **se desplazan de lado** (`+moveleft/+moveright`, `+2moveleft`…); girar sigue en ↺/↻ y en la mira. El lanzador ya no duplica `autoexec.cfg` dentro de `config.cfg`. Respaldos `*.bak-20261108` junto a cada archivo; copia en el repo: `sistema/openarena/`.
- La config de Spearmint ya trae controles por mando (`2JOY_…`, `3JOY_…`): base para los mandos virtuales (C1, Fase 3).

### Mantenimiento y seguridad del Mac (A1-A4, autorizados por el usuario el 2026-11-08)
- **A3 (sin bloqueo):** `xfce4-screensaver` con `/lock/enabled`, `/saver/enabled`, `/saver/idle-activation/enabled` y `/lock/saver-activation/enabled` en `false`; `xfce4-power-manager/lock-screen-suspend-hibernate=false`. La tapa sigue suspendiendo, pero al despertar entra directo al hub. La pantalla aún se apaga por DPMS (20 min en corriente) si nadie usa teclado/ratón/mandos.
- **A1/A2 (actualizaciones):** `sistema/mantenimiento-fase1.sh` (`solo-paquetes` = segunda pasada solo con apt). Se actualizaron ~397 paquetes, Brave **1.99.55** (desapareció el aviso «No se puede actualizar Brave» de la esquina), `xdotool` y `wmctrl` instalados. Las actualizaciones automáticas de seguridad **sí funcionan** (`apt-daily-upgrade.timer`); antes no corrían porque el Mac casi no pasaba tiempo encendido. El script espera hasta 1 h (`DPkg::Lock::Timeout`) si la automática está trabajando. Registro: `~/.local/share/centro-multimedia/sistema/mantenimiento-fase1.log`.
- **A4 (firewall y SSH):** **ufw activo**: entra el hub 19870/tcp, LocalSend 53317, BombSquad 43210/udp y mDNS 5353/udp desde redes privadas (192.168/16, 10/8, 172.16/12); SSH 22/tcp solo desde `192.168.0.0/24` y todo por `tailscale0` (más 41641/udp). SSH **solo con llave** (`/etc/ssh/sshd_config.d/10-centro-multimedia.conf`). La huella del Mac por Tailscale ya está en `known_hosts` de Windows, así que `deploy.ps1 -Remoto` funciona.

### ⚠️ Arranque colgado por plymouth (arreglado el 2026-11-08)
- Tras actualizar **plymouth 24.004.60-1ubuntu7.1 → 7.2** (más libdrm/Mesa/Xorg), `plymouthd` se colgaba con el kernel 7.0: LightDM esperaba en `plymouth quit`, se agotaba el tiempo y se reiniciaba en bucle (sin escritorio).
- Arreglo: `sistema/arreglar-arranque.sh` añade **`plymouth.enable=0`** a `GRUB_CMDLINE_LINUX_DEFAULT` (respaldo `/etc/default/grub.bak-20261108`), `update-grub`, mata el `plymouthd` colgado y reinicia LightDM. Verificado con un reinicio en frío: arranque en 11,4 s, LightDM al instante, hub abierto. Ya no se ve el logo de Zorin al encender.
- Para deshacer: `sudo cp /etc/default/grub.bak-20261108 /etc/default/grub && sudo update-grub`.

### BombSquad (B14)
- Verificado: arranca, la primera vez descarga sus recursos (~1 min) y llega al menú en español (cuenta «no registrado», sirve para jugar en local). Se controla con la app «BombSquad Remote» de cada celular (puerto 43210/udp abierto en el firewall); el hub lo detecta como app nativa y no le envía teclas.

### Cómo pedirle la contraseña al usuario (actualizado)
- Con escritorio: ventana en la pantalla del Mac (`xfce4-terminal --disable-server -x <script>`, ver §1.1). Ojo: no usar `pkill -f` con un texto que aparezca en el propio comando SSH (se mata la sesión).
- Sin escritorio (p.ej. LightDM caído): el usuario abre **su propia ventana de PowerShell** y ejecuta `ssh -t -i C:\Users\USER\.ssh\macbook_zorin_ed25519 a3n@192.168.0.183 "bash <script>"`. La pestaña de Terminal de la app de Claude no le pasa lo que escribe a `sudo`.

### Pruebas
- Unitarias de mapas/ventanas/slots (44) y de punta a punta contra el Mac (20: 404 de archivos internos, PIN, `/api/qr` local, 4 mandos sin repetir, 5º «full», cambio a J ocupado). Los scripts de prueba están en el scratchpad de la sesión, no en el repo.

---

## 6. Fase 2 (2026-11-08) — hub estilo consola, mando adaptable y gestión de ventanas

Selección ⭐ del plan: D1 + E1-E7, E14, E16, F1-F4.

### Hub (`index.html`, estilo «consola moderna»)
- Portada grande del juego enfocado (título, chips de jugadores/internet, descripción) + filas horizontales de carátulas por grupo; la tarjeta enfocada crece con anillo de color; el fondo es la carátula desenfocada (se dibuja al 25 % y se escala: desenfoque barato para la HD 6000) más una «aurora» con los colores del juego (`@property --g1/--g2`).
- Sin `backdrop-filter`. Tipografía **Outfit** local (`assets/fonts/outfit-latin-wght.woff2`, licencia OFL en `assets/fonts/OFL.txt`); el texto usa Inter (instalada en el Mac). Tamaños en `rem` con `html { font-size: clamp(13px, 1.32vw, 24px) }` (18 px a 1366 px).
- Navegación: flechas/cruceta (el celular en modo hub), 🔥/Enter abre, ARMA/Tab = siguiente sección, teclas 1-6 = secciones, Esc vuelve a Inicio, M = silenciar los sonidos del menú (WebAudio, sin archivos).
- **QR siempre visible** abajo a la derecha con el PIN (`/api/qr`).
- **Sala de jugadores** (`ITEMS[].lobby` = máximo de jugadores) para los juegos locales con el mando del hub: abre `/api/lobby` (open/close), muestra los asientos J1-J4 (🐬🦊🐸🐥), cualquier botón del celular = «¡Listo!», START = empezar ya, PAUSA = cancelar; cuando todos los conectados están listos hay cuenta regresiva 3-2-1 y se lanza el juego.
- Carátulas en `assets/covers/<id>.jpg` (640×360). Las de la web se bajan con `python herramientas/bajar_caratulas.py` (og:image); las de Cyber Arena, OpenArena y BombSquad son capturas reales del Mac. Las apps sin imagen (HaxBall, Spotify, Rocketcrab, catálogo CrazyGames, herramientas) usan una carátula de diseño (degradado + emoji) generada por el propio hub.

### Servidor (`server.py`)
- `current_app()` (sala > ventana activa > margen de lanzamiento > respaldo) y `notify_pads_app()`: cada celular recibe `{"t":"app","app","profile","active"}` para cambiar de diseño (`active` = si su jugador participa: `slot_is_active`).
- **Un juego a la vez** (`/api/launch`): si la app ya tiene ventana se trae al frente; si no, `close_app_windows()` cierra con `wmctrl -c` los juegos/apps del catálogo abiertos (nunca el hub ni `TOOLS` = LocalSend, VS Code, Geany, Terminal, Archivos) y `track_new_windows()` apunta las ventanas nuevas de la app, las pone a **pantalla completa** y las enfoca.
- **Botón Inicio** (`{"t":"home"}`): `go_home()` cierra lo abierto y enfoca el hub. El hub se mantiene a pantalla completa (el detector lee `_NET_WM_STATE` y lo corrige si hace falta).
- **Volumen** (`{"t":"vol","dir":"up|down|mute"}` → `pactl`, ±5 %, máx. 100 %) y nivel en `/api/status`.
- **Control remoto** (perfil `media`: YouTube, Stremio, Pluto, ViX, Spotify, IPTVnator, mpv): cruceta = flechas, OK = Enter, ⏯ = espacio, ⛶ = `f`, 🔇 = `m`, ↩ = Esc, touchpad = ratón (`aim`) y toque = clic (`act:"click"`), **texto** `{"t":"text","text","mode"}` con `xdotool` (`search` = pulsa `/`, escribe y Enter; solo con una app de cine/TV/música en pantalla).
- BombSquad se reconoce (`bombsquad`) y queda en perfil `blocked` (se juega con la app «BombSquad Remote»).
- `DaemonHTTPServer.handle_error` ignora `BrokenPipe`/`ConnectionReset` (recargas del navegador).

### Mando (`mando.html`)
- Diseño según `layoutFor()`: `hub` (cruceta con OK + ABRIR/ATRÁS/SECCIÓN), `media` (cruceta + touchpad + ⏯ ↩ ⛶ 🔇 ⌨️), `lobby` (¡Estoy listo! / Empezar ya / Cancelar), `one` (botón gigante: MiniBattles, Basket Random), `platform` (Gun Mayhem 2), `tank` / `tankmouse` (Tank Trouble; el J3 usa touchpad), `arcade`, `shooter` (OpenArena, Cyber Arena, shooters online) e `inactive` (explica por qué ese jugador no participa).
- Barra superior: avatar y color del jugador (toca para cambiar de J), nombre del juego, START/PAUSA (solo en juegos), volumen −/nivel/＋ (tocar el nivel = silencio), 🏠 con confirmación, ⛶ pantalla completa (y bloqueo horizontal en Android).
- Entrada táctil unificada y multitáctil (`classify()` → act/turn/dpad/stick/touchpad/aim), con giro de 90° en vertical.

### Otros cambios en el Mac
- **OpenArena**: al arrancar sale un aviso de `zenity` («Default Pk3 files are corrupt or modified», solo importa en servidores oficiales) que quedaba abierto encima del hub; `run_openarena_4p.sh` lo busca por su texto y lo cierra con `wmctrl -c` (copia en `sistema/openarena/`).
- **Brave**: los sitios ya no pueden pedir permiso de notificaciones (el aviso le robaba el foco al control remoto): `sistema/brave-sin-avisos.py` pone `profile.default_content_setting_values.notifications = 2` con Brave cerrado (respaldo `Preferences.bak-*`).
- Verificar en pruebas: `pkill -f` con patrones como `"[s]pearmint_x86_64 +set"` falla (el `+` es cuantificador); usar `"spearmint_x86_64 [+]set"`.

---

## 7. Fase 3 (2026-11-08) — mandos virtuales, SuperTuxKart y Cyber Arena

Selección ⭐: C1 (mandos virtuales), C2 (SuperTuxKart), G2 (menú de Cyber Arena desde los celulares), G3 (gráficos de Cyber Arena; los hizo la sesión «Cyber Arena 4J»).

### Mandos virtuales tipo Xbox (C1)
- `sistema/fase3-mandos-stk.sh` (🔑): instala `supertuxkart` 1.4 y `python3-evdev`; regla `/etc/udev/rules.d/60-centro-multimedia-uinput.rules` con `TAG+="uaccess"` (solo el usuario con sesión activa, a3n, puede crear dispositivos en `/dev/uinput`; NO se añadió a3n al grupo `input`); `/etc/modules-load.d/centro-multimedia-uinput.conf` carga `uinput` al arrancar.
- `server.py` → `init_vpads()` crea 4 mandos «Centro Multimedia Mando J1…J4» con VID/PID de Xbox 360 (045e:028e, versión 0x0110), así SDL los reconoce como «Xbox 360 Controller» (`/dev/input/js0-3`). Sin evdev o sin permiso, el hub funciona igual y esos juegos quedan en perfil `blocked`.
- Perfiles `gamepad_*` (`APP_PROFILE`): cada celular maneja SU mando virtual (`vpad_axes`: joystick analógico → ABS_X/Y, cruceta también al hat; `vpad_button` según `gamepad_maps()`); al desconectarse se sueltan (`vpad_release`).
- Numeración de botones como el driver xpad: índices de joystick b0=A (BTN_A 0x130), b1=B, b2=X (0x133), b3=Y (0x134), b4=LB, b5=RB, b6=BACK, b7=START, b8=GUIDE, b9/b10=sticks.
- BombSquad (`gamepad_bs`): A saltar, X golpe, B bomba, Y agarrar. Ahora está en «Los 4 en la misma pantalla» con sala de jugadores; la app «BombSquad Remote» sigue sirviendo para llegar a 8.

### SuperTuxKart (C2)
- Lanzador `supertuxkart` (en `APPS`), ventana reconocida por clase `supertuxkart`, perfil `gamepad_stk`, carátula = captura del menú principal.
- `sistema/supertuxkart/configurar-stk.py` (con STK cerrado; respalda `config.xml`/`input.xml`): pantalla completa 1366×768, 60 fps, **luces dinámicas desactivadas** (render clásico, mucho más rápido en la HD 6000), sin glow/bloom/DOF/dispersión/MLAA/SSAO/sombras/anisotrópico, geometría nivel 2, partículas solo importantes. Perfil de mando «Xbox 360 Controller»: ACELERAR=A (y elegir en menús), FRENAR=B (y volver), OBJETO=X, NITRO=Y, DERRAPE=RB, RESCATE=LB, PAUSA=START, dirección = eje 0.
- Primer arranque ya hecho con el mando virtual: «conectarse a internet» = **No** (privacidad), usuario local `a3n`, tutorial = No.
- Para jugar de 2-4: menú «Multijugador en pantalla dividida» y cada jugador pulsa ACELERAR en su celular para unirse.

### Nota de pruebas
- Dos sesiones probando a la vez en el Mac se pisan: cada `/api/launch` cierra lo que esté abierto (un juego a la vez).
- `classify_window` solo usa el título en ventanas del navegador (una terminal titulada «…SuperTuxKart…» no es el juego).

### Cyber Arena 4J nuevo (G2 + G3, hecho por la sesión «Cyber Arena 4J»)
- Pantalla de título manejada desde los celulares: jugadores conectados (🐬🦊🐸🐥), modo (Todos contra todos / 2 contra 2 / Familia contra bots) y bots en puestos libres con la cruceta; 🔥 o START empieza (cuenta 3-2-1). Menú de pausa (PAUSA): Continuar / Reiniciar / Cambiar modo. Pantalla final con marcador (bajas, muertes, MVP), START = revancha.
- Render: cada vista se dibuja en un búfer `Uint32Array` de ~340×190 y se escala sin suavizado; texturas procedurales 64×64, niebla, rejilla neón, cielo, sprites de jugador con oclusión por zbuffer, partículas reutilizadas, rayo del railgun. Contador de fps con la tecla F del Mac. Medido: 60 fps estables con 4 vistas en el Mac.
- Los puestos sin jugador muestran un minimapa y «J3 libre · escanea el QR del hub».
