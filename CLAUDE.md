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
  - Juegos propios de la Fase 4 (`bingo.html`, `preguntas.html`, `esquiva.html`, `lanza.html`, `karaoke.html`, `bombas.html`, `carreras.html`, `fiesta.html`) `sopa.html` (sección 11) y `tertulia.html` (sección 12), con su protocolo `docs/protocolo-juegos.md` (ver sección 8). Lo del 2026-11-15 (Captura la bandera, 20 minijuegos, conexión, Tertulia sin celular) está en la sección 15. `trio.html` (Trío Elemental, plataformas para 3) está en la sección 16. `impostor.html` (¿Quién es el impostor?) está en la sección 18.
  - `docs/ideas-tertulia-y-mas.md`: menú de ideas pendiente de elegir (juegos de tertulia, rompecabezas de 1000 piezas, 8 jugadores).
  - `pruebas/` (ejecutor `pruebas/correr.py`), `herramientas/` (carátulas, respaldo del Mac), `assets/` (carátulas, fuente, íconos del mando, video para mantener encendido el celular).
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
   - Configuración de 36 teclas sin colisión para los 4 jugadores: `/home/a3n/.local/opt/spearmint/baseoa/autoexec.cfg` (copia maestra; el lanzador la copia en cada arranque a `settings/baseoa/autoexec.cfg`, que es la que de verdad lee Spearmint) y `/home/a3n/.local/opt/spearmint/settings/baseoa/config.cfg`.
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
- **Sala de jugadores** (`ITEMS[].lobby` = máximo de jugadores) para los juegos locales con el mando del hub: abre `/api/lobby` (open/close), muestra los asientos de los 4 animales (🐻 Oso, 🐿️ Ardilla, 🐭 Ratón, 🫏 Burro), cualquier botón del celular = «¡Listo!», START = empezar ya, PAUSA = cancelar; cuando todos los conectados están listos hay cuenta regresiva 3-2-1 y se lanza el juego.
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
- Pantalla de título manejada desde los celulares: jugadores conectados (🐻🐿️🐭🫏), modo (Todos contra todos / 2 contra 2 / Familia contra bots) y bots en puestos libres con la cruceta; 🔥 o START empieza (cuenta 3-2-1). Menú de pausa (PAUSA): Continuar / Reiniciar / Cambiar modo. Pantalla final con marcador (bajas, muertes, MVP), START = revancha.
- Render: cada vista se dibuja en un búfer `Uint32Array` de ~340×190 y se escala sin suavizado; texturas procedurales 64×64, niebla, rejilla neón, cielo, sprites de jugador con oclusión por zbuffer, partículas reutilizadas, rayo del railgun. Contador de fps con la tecla F del Mac. Medido: 60 fps estables con 4 vistas en el Mac.
- Los puestos sin jugador muestran un minimapa y «J3 libre · escanea el QR del hub».

---

## 8. Fase 4 (2026-11-08) — estabilidad, juegos para mayores y extras

Selección del usuario: todo lo que quedaba del menú **menos Familia (I1-I5) y Viajes (K1-K2)**. Prioridad declarada: **estabilidad, confianza y poder jugar siempre**; además, juegos para adultos mayores (fáciles de entender, poca exigencia motriz: tocar, deslizar, inclinar el celular, karaoke, bingo, preguntas). Pendientes de decisión: H1 (TV en vivo en el hub: toca el IPTV, que el usuario pidió no tocar) y H5 (Spotify Connect: requiere Premium).

### Estabilidad (A, J, F6-F8)
- **Guardián** (`class Guardian` en `server.py`, revisa cada 10 s): el hub manda un latido con `/api/status?hub=1`. Si la ventana del hub no existe la reabre (`launch_hub`), si está en pantalla pero sin latido 40 s la recarga (F5) y a los 150 s reinicia Brave. En reposo reinicia Brave si su memoria real (PSS) pasa de 800 MB o si Brave se actualizó. Eventos en `/api/health`.
- **Batería**: aviso en el hub (franja) y en los celulares (`{"t":"notice"}`) al 20 % y al 10 %; xfce apaga el Mac al 6 % (`critical-power-action 4`).
- Las apps se abren con `spawn_detached` (`systemd-run --user --scope`): no quedan como procesos del servicio.
- El margen de lanzamiento (`LAUNCH_GRACE`) termina en cuanto la ventana del juego sale al frente: al cerrar un juego, los celulares vuelven al menú al instante.
- **El hub se recarga solo al desplegar** (`rev` en `/api/status` = fecha de `index.html`); los cambios de `index.html` no necesitan tocar el Mac.
- Mando: aviso «Reconectando…», latido cada 4 s (conexión muerta a los 10 s), retraso en ms, pantalla del celular siempre encendida (Wake Lock con HTTPS o video invisible `assets/nosleep.*`), avisos `notice`.
- Mantenimiento (`sistema/fase4-mantenimiento.sh`, 🔑): Stremio flatpak duplicado quitado; ModemManager, cups-browsed y kerneloops desactivados; `mbpfan` 55/62/80 °C (respaldo `/etc/mbpfan.conf.bak-fase4`); actualizaciones automáticas también para Brave (`/etc/apt/apt.conf.d/52centro-multimedia-brave`); ufw abre 19443/tcp desde redes privadas. 31 accesos del Escritorio marcados como confiables. `bajar-video` usa `~/.local/bin/yt-dlp` con Node como motor JS (`~/.config/yt-dlp/config`).
- Brave: listas extra «Newsletter popup blocker» y «Annoying distractions blocker» (`sistema/brave-listas.py`, con Brave cerrado; respaldo `Local State.bak-*`). El bloqueo de anuncios sigue en **Estándar** a propósito: el modo agresivo rompe juegos web que detectan bloqueadores y su clave interna (`cosmeticFilteringV2`) no está documentada; un valor mal escrito tumba Brave al arrancar.

### Juegos propios y canal juego ↔ celular
- Especificación: `docs/protocolo-juegos.md`. El juego se conecta a `ws://…/ws?role=game&app=<id>` (solo local) y le pone al celular una interfaz: `message`, `quiz`, `bingo`, `tilt` (inclinar), `swipe` (deslizar para lanzar), `buttons` (hasta 6) o `pad` (cruceta/joystick + hasta 3 botones). El celular responde `{t:"custom",data}`; `stick` y `act` también llegan al juego. Perfil `custom` (el servidor no envía teclas). START/PAUSA visibles en el celular.
- **HTTPS en el puerto 19443** (certificado autofirmado en `~/.config/centro-multimedia/tls/`, se rehace si cambia la IP): necesario para leer la inclinación del celular. El mando ofrece «Activar movimiento» y pasa a https conservando su jugador.
- Ids permitidos: `CUSTOM_GAMES` en `server.py` (bingo, preguntas, esquiva, lanza, karaoke, bombas, carreras, fiesta). Cada juego tiene su lógica pura entre `// <logica>` y `// </logica>` y sus pruebas en `pruebas/<id>.test.mjs`.
- **🌻 Para jugar sin prisa** (fila del hub, con sala de jugadores y «Cómo se juega»):
  - `bingo.html` — Bingo familiar: el cartón está en el celular y **cada uno marca a mano** (desde el 2026-11-09 no hay «Ayuda»), binguero con voz de Piper, música de fondo, ritmo tranquilo de 12 s, pausa, BINGO falso sin castigo (ver sección 10).
  - `preguntas.html` — Concurso de preguntas en español: 423 preguntas, 3 niveles y «Colombia de antes» (ver sección 10).
  - `esquiva.html` — ¡Esquiva!: paseo en globo inclinando el celular (o cruceta); recoge estrellas y frutas, esquiva nubes; nadie queda eliminado. Modos Paseo y Aventura.
  - `lanza.html` — Lanza y gana: deslizar el dedo para lanzar (tejo con polas, cancha que se mueve y dichos; ver sección 10).
  - `karaoke.html` — **Karaoke familiar con puntaje** (reemplazó al de videos de YouTube el 2026-11-09; ver sección 9).
  - Ajedrez (Lichess, perfil `media`: touchpad = ratón).
- En «🎮 Los 4 en la misma pantalla» (para niños y familia, sin internet, con sala de jugadores):
  - `fiesta.html` — Fiesta 4J: 8 minijuegos originales (tambor, búho dormilón, lluvia de frutas, globos, campanitas, contar animales, carrera de patitas, pintar el piso); se sortean 5 por fiesta (~4 min). Puntos por participar, nadie queda eliminado. `?mini=globos,tambor` y `?semilla=N` para probar.
  - `carreras.html` — Carreras 4J: vista desde arriba, 4 pistas (parque, playa, nieve, ciudad de noche), 3 vueltas, modo Fácil (el carrito va hacia donde apunta la cruceta) o Clásico, 🚀 turbo con cargas, ayuda al último, bots opcionales al 80 %.
  - `bombas.html` — Arena de Bombas: laberinto 15×11, mecha 2,5 s, explosión en cruz, poderes (bomba, alcance, patines, escudo), 3 ❤️ por ronda, mareo en vez de muerte, fantasmita sin corazones, al mejor de 3, bots fáciles.
  - Los tres usan `ui:"pad"` en el celular. Cuando el juego cambia la interfaz, el mando suelta lo que estaba apretado (`customUiKey` en `mando.html`; antes un dedo encima dejaba el botón pegado).
- `?demo=3` en cualquiera de los juegos nuevos simula jugadores para verlos sin celulares.
- Otros cambios del catálogo: se agregó **Gun Mayhem** (el 1; Oso dispara con `[` y bomba con `]`, el resto igual que el 2), se quitaron AirConsole y Rocketcrab.

### Hub (E8-E18, J4, B16)
- Filas nuevas: «⏯️ Seguir jugando» (últimos 6, `localStorage hub_recent`) y «🌻 Para jugar sin prisa»; marca «Nuevo» 30 días (`isNew`).
- Cabecera: Wi-Fi (nmcli) y temperatura; reloj corto.
- **Enlaces caídos (B16)**: el servidor revisa cada semana los juegos web (`enlaces.json`); las tarjetas caídas llevan «⚠️ No disponible».
- **Estado del Mac (J4)**: Viajes → 🩺 Estado del Mac (`/api/health`): temperatura, ventilador, Wi-Fi, memoria de Brave, salud de batería, disco, mandos virtuales, HTTPS, servicios con fallas, enlaces, eventos del guardián; OK = revisar enlaces ya.
- Arranque animado con sonido (solo al abrir Brave, no en recargas); **modo atracción** a los 4 min sin uso (carrusel de juegos + reloj grande + QR); música ambiente generada con WebAudio (tarjeta 🎶 Música del menú; se calla con un juego al frente o tras 10 min sin uso); **temas de temporada** (Navidad, Halloween, Amor y amistad, Día de la madre, fiestas patrias, cumpleaños en `BIRTHDAYS` de `index.html`; probar con `?tema=navidad`); «Cómo se juega» con dibujo del celular en la sala (`ITEMS[].how`). Con el hub detrás de un juego se pausan sus animaciones.

### Mando (E13, F6-F10)
- Barra: tiempo de juego («SuperTuxKart · 12 min», `since` del servidor), ⚙️ ajustes de cada celular (tamaño de botones, modo zurdo, sensibilidad de la mira, vibración), instalable como app (`assets/mando-manifest.json`, `assets/icons/mando-*.png`).
- ⬇️ **Bajar video** (menú y ⌨️ del control remoto): el celular manda el enlace, el Mac lo baja con `bajar-video` a `~/Vídeos/Viajes` (720p, una descarga a la vez) y avisa «✅ Video listo».

### Cine y TV (H2-H4)
- **Videos descargados** = galería en el hub (`/api/videos`, miniaturas con ffmpeg en `~/.cache/centro-multimedia/miniaturas`, `/api/play_video`): se ven en **mpv** a pantalla completa; en el celular ATRÁS (Esc) cierra el video y OK pausa (`~/.config/centro-multimedia/mpv-input.conf`).

### Pruebas, respaldo y despliegue (J5, J6)
- `python pruebas/correr.py` → pruebas del servidor (`pruebas/servidor_unit.py`, mapas/ventanas/jugadores) + juegos (`node --test pruebas/*.test.mjs`). Con `--mac` corre además `pruebas/mac/e2e_*.py` contra el Mac (abre su túnel SSH y lee el PIN del Mac; **abre y cierra juegos en la pantalla**). Antes de cada una espera a que se cierren las conexiones de la anterior (`sin_mandos()`, campo `online` de `/api/status`). Ojo: el servidor **guarda 45 s el puesto** de un celular que se desconecta (por si vuelve; campo `slots`), así que un celular simulado nuevo que pide J1 enseguida entra como J3. La prueba que necesita un jugador concreto (Armagetron: solo el J1 maneja el menú) usa `WS.mando()` de `pruebas/mac/ws_min.py`, que espera a que se libere. Si quedó abierto un túnel viejo en el puerto 19871, ciérralo antes (el de `correr.py` falla con `ExitOnForwardFailure`).
- `python herramientas/respaldo_mac.py` → respaldo de la configuración del Mac (sin secretos) en `Documentos\Centro-Multimedia-Respaldos` (se guardan 10). El script remoto es `sistema/respaldo.sh`.
- `deploy.ps1` ya incluye los juegos propios en su lista por defecto.

### Cyber Arena 4J (G5, G7 y ajustes, hechos por la sesión «Cyber Arena 4J»)
- Mapas: Arena, Templo de neón, Fábrica, Laberinto de cristal, Jardín flotante y «Al azar» (se eligen en la pantalla de inicio), cada uno con su aspecto y su música.
- Armas equilibradas (escopeta de cerca, railgun de lejos, rifle intermedio), sonido propio por arma, recoger objetos, fanfarria; música baja que se apaga en pausa. Vibración del celular al recibir daño, caer, eliminar y ganar.
- Cámara suave (el giro del dedo se reparte en varios cuadros, 40 % menos sensible) y **apuntado automático** activado de serie (gira hacia el rival visible más cercano, marcado con esquinas amarillas; izquierda/derecha giran). Bots que rodean paredes.
- Dibuja menos cuadros cuando nadie juega (inicio, pausa, marcador, arena vacía): el Mac estaba a 75-77 °C y bajaba su velocidad. 60 fps con 4 vistas y bots.

### Juegos nativos (C3, C4, C6; instalados el 2026-11-09)
- `sistema/fase4-juegos-nativos.sh` (🔑) instaló Hedgewars 1.0.2, Armagetron Advanced 0.2.9.1 y Frozen Bubble 2.212 (universe de Ubuntu). Armagetron y Frozen Bubble usan SDL 1.2 por `sdl12-compat`: la pantalla completa se escala sin cambiar la resolución del Mac.
- `sistema/juegos-nativos/configurar.py` (sin contraseña, con los juegos cerrados; respalda cada archivo como `*.bak-AAAAMMDD-HHMM`; se puede repetir):
  - Armagetron (`~/.armagetronad/var/user.cfg`, Latin-1): español, jugadores Oso/Ardilla/Raton/Burro con sus colores, **todos contra todos** (`SP_TEAM_MAX_PLAYERS 1`) y una tecla por jugador (borra todas las de los jugadores 1-4, incluida Enter = chat): J1 ← → ↓, J2 `a d s`, J3 `j l k`, J4 `v m b` (girar izq., der., frenar). Las globales `f`/`n` (pantalla completa), `p` (pausa) y Tab quedan libres.
  - Frozen Bubble (`~/.frozen-bubble/rc`): el Oso juega a la izquierda con las flechas (↑ lanza, ↓ centra; también mueven el menú) y la Ardilla a la derecha con `x v` (apuntar), `c` lanza, `d` centra.
  - Hedgewars (`~/.hedgewars/settings.ini` y `Teams/`): español, pantalla completa 1366×768, colores 0-3 = los 4 animales, sin el aviso de bienvenida; equipos **Osos, Ardillas, Ratones y Burros** (8 erizos con nombre, sombrero, bandera de Colombia y voces en español). Los equipos de prueba del primer arranque quedaron en `Teams.bak-*`.
- `sistema/juegos-nativos/lanzar.sh <juego> <jugadores>`: el servidor le pasa los celulares conectados (`SLOT_ARG_APPS`, `connected_slots()`, p.ej. `1,3`).
  - Armagetron: escribe `VIEWPORT_CONF` (1 = una vista, 2 = partida arriba/abajo, 3 = tres, 4 = cuatro) y `VIEWPORT_TO_PLAYER_n` antes de abrir el juego, así cada celular maneja su moto aunque falte un jugador intermedio.
  - Frozen Bubble: con 2 celulares abre la partida de 2 directa (`--direct`); con 1 sale el menú. Siempre `--fullscreen --no-time-limit` (sin reloj para disparar) y `SDL_VIDEO_X11_WMCLASS=frozen-bubble` (si no, la ventana se llama `perl` y el hub no la reconoce).
- Copias en el Mac: `~/.local/share/centro-multimedia/sistema/juegos-nativos/` (también en el respaldo).
- Servidor: perfiles `armagetron` (◀ ▶ y ↺ ↻ = **un pulso por toque**, mantener no da vueltas; ▼ frena; START = Enter del menú), `frozenbubble` (solo J1 y J2) y `hedgewars` (por turnos: todos los celulares manejan al equipo de turno; cruceta = caminar/apuntar, DISPARAR = espacio mantenido, SALTAR = Enter, VOLTERETA = Retroceso, CAMBIAR = Tab, **ARMAS = clic derecho**, touchpad = ratón y toque = clic, PAUSA = `p`). START/PAUSA ahora usan `start`/`select` del mapa del juego si lo tiene (si no, Enter/Esc).
- Ventanas: `armagetronad.real`, `frozen-bubble` (con la clase propia), `hedgewars` (menú Qt) y `hwengine` (la partida). 🏠 cierra las dos de Hedgewars.
- Mando: diseños `moto` (cruceta + ↺ IZQUIERDA / ↻ DERECHA grandes + FRENAR), `bubble` (cruceta + 🔵 LANZAR + ◎ CENTRAR) y `hogs` (cruceta + touchpad + DISPARAR, SALTAR, ARMAS, VOLTERETA, CAMBIAR).
- Hub: **Motos de luz** y **Hedgewars** en «Los 4 en la misma pantalla» (Motos con sala de 4); **Frozen Bubble** en «🌻 Para jugar sin prisa» (sala de 2, sin límite de tiempo). Carátulas: arte del título de Armagetron (`/usr/share/games/armagetronad/textures/title.jpg`) y capturas reales de Frozen Bubble y Hedgewars.
- Cómo se juega:
  - Motos de luz: en el menú del juego el Oso usa la cruceta y START: «Juego» → «Juego local». La primera tecla en los primeros segundos se pierde en «Press any key». Hay una moto de la computadora (Word, Excel, Outlook…).
  - Hedgewars: «Juego local» (dibujo del erizo con teclado) → «Multijugador» (dos erizos peleando) → tocar el erizo de cada equipo para agregarlo (el primero toma el azul, el segundo el rojo…) → Empezar. Todo con el touchpad del celular.
- Medido en el Mac: Armagetron ~250 fps con 2 vistas; Hedgewars ~20 % de un núcleo; Frozen Bubble liviano.
- Pruebas: `pruebas/servidor_unit.py` (18 casos nuevos) y `pruebas/mac/e2e_13_nativos.py` (abre los 3 con 2 celulares, comprueba vistas, ronda con Oso y Ardilla en `ladderlog.txt`, partida directa de Frozen Bubble, touchpad en Hedgewars y que 🏠 los cierre).

---

## 9. Karaoke familiar con puntaje (2026-11-09)

Pedido del usuario: karaoke para jugar en familia, con puntaje, un celular como micrófono y la letra en la pantalla y en el celular. Decisiones: música de **YouTube bajada y guardada** (Spotify no sirve: no da letra ni análisis y exige Premium), la voz **solo para calificar** (no suena en el Mac), **letra grande para adultos mayores**, por turnos con ranking, dúo, canción libre, y **reemplazar** el Karaoke anterior.

### Cómo funciona
- **Letra sincronizada:** LRCLIB (`https://lrclib.net/api`, gratis, sin llave; `User-Agent: CentroMultimedia/1.0`). `lrclib_find()` prueba `/get` exacto y luego `/search`; `lrclib_pick()` exige que calce el título (≥ 60 % de sus palabras) y el artista. `parse_lrc()` → `[{t, text}]` (línea vacía = pausa).
- **Audio:** `yt_candidates()` busca con `yt-dlp` («artista título audio», y si no calza, sin «audio»); `pick_audio()` elige la versión con **la misma duración que la letra** (±4 s; las de canal «- Topic» son la grabación del disco) y descarta karaoke/en vivo/cover/remix/8d. `yt_download_audio()` baja solo el audio (`ba[ext=m4a]`, ~3,5 MB).
- **Guardado:** `~/.cache/centro-multimedia/karaoke/<clave>.json` (letra, duración, video elegido, diferencia de duración) + `<id_youtube>.m4a`. Clave = `karaoke_key(artista, título)` = `claveKaraoke()` del JS. La primera vez tarda ~13 s (letra 2 s, búsqueda 2 s, descarga ~9 s); después es instantánea y **funciona sin internet** (la lista marca «✓ lista»).
- **API (solo desde el Mac):** `GET /api/karaoke/song?artist=&title=` (lista o preparándose: `letra` → `buscando` → `bajando` → `listo`/`error` con `sin_letra`/`sin_audio`/`red`), `/api/karaoke/search?q=` (hasta 6 canciones con letra sincronizada), `/api/karaoke/cached`, `/api/karaoke/audio?key=` (con `Range`). Desde la red da 403.
- **Celular (`mando.html`, interfaces nuevas del protocolo):** `mic` (botón «🎤 Activar micrófono»; pasa al modo seguro https:19443 como el movimiento), `sing` (línea actual grande + la siguiente, mensaje y puntaje), `text` (abre el teclado del celular → `{kind:"text"}`). El micrófono hace **detección de tono YIN** en el propio celular (`detectarTono`, bloque `// <tono>`) y manda `{kind:"voz", f0, cl, db}` cada 80 ms: **el audio no sale del celular**. Se apaga al salir del karaoke.
- **Pantalla (`karaoke.html`):** menú de géneros + canciones (las 202 de antes) con «🎤 Le toca cantar a…» (`sugerirTurno`: quien menos ha cantado) y **🏆 Ranking de la noche** (`localStorage karaoke_noche`, mejor puntaje por animal; se reinicia tras 8 h sin cantar). Quien toca 🎤 Cantar en su celular canta esa canción: **solo o en dúo** (los demás ven «🙋 ¡Yo canto!»). 🔎 Buscar = canción libre desde el teclado del celular. ▶ START = canción sorpresa. Mientras se elige el modo y se activan los micrófonos, el Mac ya prepara la canción. Si no hay letra sincronizada: plan B «📺 video de karaoke de YouTube (sin puntaje)» con el regreso 🏠 de antes (`RETURN_TO`).
- **Análisis de cada canción (2026-11-09, segunda versión):** al prepararla, `analizarCancion()` baja el audio guardado, lo pasa a 16 kHz (`OfflineAudioContext`) y lo analiza en ~3 s (FFT propia de 2048, saltos de 32 ms): **centro = |medio| − |lado|** (la voz suele ir al centro de la mezcla). De ahí salen: dónde canta el original (`actividadVocal`, el umbral se elige solo comparando las líneas de la letra con las pausas; `separacion` mide qué tan bien separa, < 0,15 = no se usa), la **melodía** (suma de armónicos 110-830 Hz, mediana de 5 cuadros), las **notas** de la pista (doradas = el 10 % más largo, ≥ 0,6 s) y el **desfase automático de la letra** (`desfaseLetra`: mediana de inicio real de la voz − inicio de línea en ≥ 6 entradas claras; ±1,5 s). Con «La camisa negra»: separación 0,62, desfase 0, 432 notas.
- **Letra a tiempo:** `vistaLetra()` muestra cada línea **0,45 s antes** de cantarla; en las entradas tras una pausa la línea aparece **3,5 s antes** con «● ● ●»; en las partes instrumentales «♪ La letra sigue en N s» con la próxima línea debajo. El tiempo es el que **se oye** (`tiempoOido()` resta la latencia de salida de audio). Cada palabra se pinta cuando **la voz original de verdad la canta** (`tiemposPalabras`: reparte las sílabas sobre los cuadros con voz; sin análisis, ritmo por sílabas). ⏸ PAUSA: seguir, **voz original Alta/Media/Baja/Sin voz** (quita el centro de la mezcla estéreo y deja los bajos; en mono no se puede y lo avisa), «la letra va tarde/adelantada» (±0,5 s, se recuerda por canción) y terminar.
- **Pista de notas estilo concurso** (canvas sobre las tarjetas): barras de la melodía del original (moradas; doradas las largas; se iluminan cuando alguien las canta bien), raya del «ahora» y una bolita del color de cada cantante con su voz. Las octavas se doblan (hombres, mujeres y niños en la misma pista).
- **Puntaje con la melodía real** (`puntuarLineaMelodia`, cada línea al terminar de cantarla el original): **Ritmo 35 %** (cantar cuando canta el original), **Afinación 50 %** (distancia a la nota del original **sin importar la octava**: ≤ 0,6 semitonos = 1, ≤ 1,5 = 0,6, ≤ 2,5 = 0,25; con piso de la croma) y **Firmeza 15 %** (sostener la nota **correcta**). Sin melodía clara usa el método de la croma (`puntuarLinea`). Final: curva `^0,8` + **bonos** (rachas de líneas ≥ 70: +1 por línea desde la 3ª, máx. 6; **notas doradas** cantadas bien: +2 cada una, máx. 10; tope 100). Mensajes por línea: «✨ ¡Nota dorada!», «🔥 ¡Racha de N!», «¡Perfecto! 🌟»… En la demo con la canción real: seguir la melodía ≈ 88, una sola nota ≈ 54, notas al azar a ratos ≈ 50. Sin voz o sin micrófono = «Sin puntaje».
- Demostración: `karaoke.html?demo=2&cancion=Juanes|La camisa negra` (el Oso sigue la melodía, la Ardilla canta a ratos) muestra arriba los datos del análisis.
- Rendimiento: la letra y la pista se pintan a ~25 cuadros/s y solo lo que cambia; el escenario animado se apaga mientras se canta. Brave ~46-62 % de un núcleo con 2 cantantes. El catálogo (ahora 266 canciones en 10 géneros) está en `assets/canciones.js` (lo comparten el Karaoke y la música de fondo).

### Canciones obligatorias (2026-11-14, rama `karaoke-obligatorias`)
Pedido del usuario: «agregar como obligatorios, descargados y probados» Vicky, Juan Gabriel, «El camino de la vida» (Trío América), «No estás aquí» (Los Diablitos) y música parecida, y canciones de Fonseca, Manuel Medrano, Andrés Cepeda y Bad Bunny.
- **Dos géneros nuevos al principio** con `obligatorio: true`: **💔 Despecho** (`popular`, 32) y **🔥 Hits de hoy** (`actual`, 32: 7 Fonseca, 7 Medrano, 6 Cepeda, 12 Bad Bunny). Todas comprobadas en LRCLIB antes de entrar; sin repetir canciones de otros géneros. La fila de géneros se corre sola para que siempre se vea el elegido.
- **Qué no existe:** Vicky grabó «Y nunca comprendí» y «Triste corazón»; «Yo no soy esa» es de **Mari Trini** y «Así fue» de **Juan Gabriel** (también está la de Isabel Pantoja); no hay un «Nunca comprendí» de Juan Gabriel. «Triste corazón» de Vicky **no tiene letra sincronizada en LRCLIB**: queda en la lista con el plan B del video de YouTube.
- **Bajadas y probadas en el Mac el 2026-11-14: 63 de 64** (todas menos «Triste corazón») + «Querida» y «Hasta que te conocí» de Juan Gabriel (rancheras). Prueba de cada una: ≥ 8 líneas de letra, el `.m4a` dura lo mismo que la letra (±6 s, con `ffprobe`), `/api/karaoke/song` del servicio la da por `listo` y `/api/karaoke/audio` entrega el audio con `Range`. Se bajaron **una a la vez** con `nice` y esperando si había < 600 MB libres (la primera vez el Mac se quedó sin memoria), con un script aparte (`~/tmp/karaoke-obl/obl.py` en el Mac, fuera del repo) que usa las funciones del `server.py` desplegado y guarda en la misma caché.
- **IPv6 roto en la casa (2026-11-14):** `curl -6 https://www.youtube.com` no responde; por IPv4 tarda 0,4 s. Por eso `yt-dlp` tardaba 2 min 42 s en buscar y el servidor lo cortaba a los 60 s (error `fallo`), y LRCLIB tardaba ~12 s por consulta. `server.py` ahora llama a `yt-dlp` con `--force-ipv4` (`YTDLP_NET`). LRCLIB sigue lento mientras no se arregle el IPv6 del Mac/router (funciona, pero la primera preparación de una canción nueva tarda más).
- **Letras de otra grabación:** a veces LRCLIB da la letra de una versión que no está en YouTube (p. ej. «Así fue» de 393 s contra 345 s del disco). `pick_audio` acepta hasta 15 s de diferencia, así que el servidor puede guardar una canción con la letra corrida. Para las obligatorias se revisó y se rehízo con la otra letra de LRCLIB (330 s, diferencia 3 s).
- **Precarga automática** (`karaoke_obligatorias()` lee los géneros obligatorios de `assets/canciones.js`; `_karaoke_obligatorias_loop` baja las que falten 2 min después de arrancar, una por una, y reintenta cada 30 min hasta 4 veces). `sistema/karaoke-obligatorias.py` las baja y prueba a mano a través del servicio.

### Hasta 12 jugadores (2026-11-14)
- `karaoke.html` carga `/assets/jugadores.js` (12 puestos; tabla de respaldo igual en el bloque de lógica para las pruebas) y acepta celulares J1-J12 (`slotValido`).
- **Turnos:** «🎤 Le toca cantar a…» con «Después: …» (los 3 siguientes y «+N»), según `colaTurnos` (primero quien menos ha cantado esta noche y hace más tiempo).
- **La sala:** las caritas de todos los conectados (hasta 12) con un numerito de cuántas ha cantado cada uno; la que sigue, resaltada. «N/12».
- **Marcador de la noche:** podio (🥇🥈🥉) y del 4.º al 12.º en dos columnas compactas (`marcadorMenu`); con más de 4 se esconde la ayuda para que quepa todo.
- **🎉 Cantemos en grupo** (si hay 3 o más conectados): quien eligió la canción abre el grupo, los demás tocan «🙋 ¡Yo canto!» y él toca «🎉 ¡Listos!» (o arranca solo al llenarse). **Máximo 6 voces a la vez** (`MAX_VOCES`: cada celular manda su voz 12 veces por segundo y el Mac es de 4 GB); los demás aplauden. Tarjetas angostas al cantar y resultado ordenado de mayor a menor con **👑 ¡La mejor voz!** (`ordenResultado`, solo si hay un mejor claro). Solo y dúo siguen igual.
- Demostración: `karaoke.html?demo=12` (12 conectados; con 3 o más la canción se canta en grupo de 6).

### Pruebas
- `pruebas/karaoke.test.mjs` (36): géneros obligatorios y formato que lee el servidor, 12 jugadores (igual que `assets/jugadores.js`), `colaTurnos` con 12, `listaNombres`, `armarCantantes` (máx. 6), `marcadorMenu`, `ordenResultado`; catálogo, clave, letra, croma, voz, puntaje y calibración, ranking, turnos, el detector de tono del celular, y el análisis con una canción sintética (voz al centro, música a los lados): actividad, melodía, notas, desfase de 0,6 s, ritmo de las palabras, vista de la letra, puntaje con melodía, doradas y bonos.
- `pruebas/servidor_unit.py`: `karaoke_key`, `parse_lrc`, `pick_audio`, `lrclib_pick`, claves raras rechazadas, perfil `custom`, `karaoke_obligatorias()` (los dos géneros, tildes, sin repetidas) y `yt-dlp` por IPv4.
- `pruebas/mac/e2e_14_karaoke_puntaje.py`: 2 celulares simulados buscan «La camisa negra», dúo, micrófonos, letra en el celular, voz simulada, pausa, voz original, terminar, resultado (quien cantó todo saca más) y 🏠. `e2e_6_karaoke.py` sigue probando el regreso 🏠 desde YouTube.
- Sin probar con celulares reales: el permiso del micrófono en el modo seguro (certificado propio) y la afinación con voces de verdad. El canto en grupo (3-6 voces) y la sala de 12 se probaron con capturas locales (Edge sin pantalla) y la demo, no con 12 celulares ni en el Mac.

---

## 10. Voz natural, música de fondo y mejoras de Bingo, Preguntas y Tejo (2026-11-09)

Pedido del usuario: karaoke con letra a tiempo y mejor puntaje (sección 9), **Bingo** sin marcar solo, con voz de binguero y música; **Preguntas** con niveles, costumbres y objetos de la Colombia de antes y música; **Tejo** con dificultad («se va poniendo borracho»), blanco que se mueve y dichos bien colombianos. Decisiones: instalar **Piper** (voz natural sin internet) y música de **YouTube dentro del juego** (Spotify no se puede mezclar ni bajar la voz sin Premium y una app de desarrollador).

### Voz: Piper (`assets/voz.js`)
- Instalado el 2026-11-09 sin contraseña en `~/.local/opt/piper/` (`piper_linux_x86_64.tar.gz` de github.com/rhasspy/piper, 25 MB) con la voz **`voces/es_MX-ald-medium.onnx`** (huggingface.co/rhasspy/piper-voices, 60 MB; hombre, mexicano neutro). Una frase de 3 s tarda ~1 s; luego queda guardada.
- Servidor: `tts_file(texto, rapidez)` → WAV en `~/.cache/centro-multimedia/voz/<sha1>.wav` (una frase a la vez, `TTS_LOCK`). `GET /api/tts?t=…&r=1.1` (solo desde el Mac; 503 si Piper no está) y `POST /api/tts/precargar {textos, r}` (hasta 200, en segundo plano).
- Juegos: `CMVoz.decir(texto, {rapidez})` (encola; promesa al terminar), `CMVoz.precargar(lista)`, `CMVoz.callar()`, `CMVoz.ctx()` (AudioContext compartido), `CMVoz.alHablar` (lo usa la música para bajarse). Si Piper falla usa `speechSynthesis` (espeak, robótica).

### Música de fondo (`assets/musica-fondo.js` + `assets/canciones.js`)
- Usa las **202 canciones del catálogo del Karaoke** (`assets/canciones.js`): `CMMusica.poner(género)` prepara con `/api/karaoke/song` (dos a la vez, hasta 8 listas; primero las ya guardadas) y las suena al azar con un `<audio>` por WebAudio. La primera canción de un género nuevo tarda ~15 s; luego **sin internet** (y quedan «✓ lista» en el Karaoke).
- `CMMusica.GENEROS` (el primero es «Sin música»), `poner(id)`, `apagar()`, `siguiente()`, `volumen(0-1)` (0,4 por defecto), `bajar(on)` (al 22 % mientras habla `CMVoz`, automático), `estado()` y `alCambiar`.
- Cargar en este orden antes del script del juego: `/assets/canciones.js`, `/assets/voz.js`, `/assets/musica-fondo.js`.

### Bingo (`bingo.html`)
- **Nadie le marca a nadie:** se quitó la «Ayuda» (marcaba sola, avisaba y paraba las balotas). Cada balota manda el cartón con las marcas que tocó ese jugador y una vibración corta. ¡BINGO! gana solo si una línea (o el cartón lleno) **está marcada por el jugador** y todos esos números salieron; marcas equivocadas fuera de la línea no estorban; un BINGO falso responde con cariño («Todavía no, revisa tu cartón» o «marcaste un número que no ha salido», sin decir cuál).
- **Binguero:** frases fijas por número con la letra («¡Con la be… el doce! ¡La docena! ¡Doce!») y 15 apodos de familia (15 «la niña bonita», 22 «los dos patitos», 33 «la edad de Cristo», 50 «medio siglo», 20 «veinte años no es nada»…). Antes de cada balota, redoble de tómbola y una entrada que cambia («¡Ojo pues!», «¡Pilas con esta!», «¡Uy! ¡Al Oso le falta una!», tensión en la balota 20/32/44). Se precargan los 75 textos (`rapidez 1.1`). Si la voz va atrasada se saltan las frases de adorno: nunca retrasa las balotas.
- **Música:** botón `musica` del celular (reemplaza a `ayuda`; tecla M en el Mac): «Música: No», Boleros, Vallenatos…; suena desde la elección hasta que alguien gana. En la barra «🎵 Título — Artista».
- Botones del celular: `modo_linea`, `modo_lleno`, `vel_tranquila`, `vel_normal`, `musica`, `empezar`; al final `otra`, `opciones`. `?demo=3`: los simulados marcan solos (a veces se les pasa uno). 41 pruebas.

### Preguntas (`preguntas.html`)
- **Niveles:** cada pregunta tiene nivel 1-3; opción `nivel` (Fácil, Medio, Difícil, **Mezclado** = sube por tercios, por defecto; anuncia «¡Suben de nivel!»). Si no hay suficientes del nivel, completa con el más cercano.
- **«📻 Colombia de antes»** (id `antes`, segundo tema): 162 preguntas de escuela, casa y cocina, tienda de barrio y oficios, objetos, radio/TV/historietas, productos y propagandas, transporte, juegos, diciembre y agüeros, noviazgo y dichos (75 fáciles, 59 medias, 28 difíciles). Total 423 (186/162/75). Revisada una muestra de 28 por Claude el 2026-11-09 sin errores.
- **Voz** (`voz`, por defecto Sí): lee la pregunta y las opciones **por color** («Rojo: …, Azul: …», porque la pantalla y el celular muestran colores, no letras), calla al cerrar la ronda y luego lee la respuesta y el dato. **Música** (`musica`, por defecto No); en la pausa del celular «Otra canción» y «Quitar la música».
- Botones: menú `empezar`, `temas`, `nivel`, `cantidad`, `voz`, `musica`; temas `cat:<id>` (`cat:antes`), `mas`, `volver`; niveles `nivel:facil|medio|dificil|mezclado`; música `musica:no|<género>`, `musica-mas`; pausa `seguir`, `terminar`, `musica-otra`. Teclas del Mac: N nivel, M música. `?demo=N`. 43 pruebas.

### Tejo y Lanza y gana (`lanza.html`)
- Puntaje real del tejo: mecha 3, embocinada 6, moñona 9, mano 1 (medido donde está la cancha cuando cae el tejo). **4 rondas.**
- **Polas** (opción `polas`, tecla B; por defecto Sí; «No (sobrio)» para los niños): una por ronda para todos y una «de premio» por embocinada/moñona/chuza/diana. Con más polas: desvío creciente de puntería y fuerza (parte sigue el bamboleo visible de la vista: «lance cuando la vista esté derecha»), hipo desde 2 («¡hip! 🫧»), menos ayuda del bocín y visión doble; tope en 6. En sobrio todo es 0 y ningún dicho habla de trago.
- **Cancha que se mueve** (opción `mueve`, tecla M): la cancha se desliza en rieles, más rápido cada ronda (0,3 m cada 10 s → 0,8 m cada 7 s); hay que lanzar a donde va a estar. En dardos también se mueve la diana.
- **Dichos** con la voz de Piper (147 precargados) y burbuja grande: lejos «¡Uy, acabó con el nido de la perra!», «¡Ese tejo llegó hasta Girardot!»; cerca «¡Uy, por un pelito!»; mecha «¡MECHAAA!»; embocinada «¡Embocinada, papá!»; moñona «¡MOÑONA! ¡Qué berraquera!»; turnos «¡Le toca a la Ardilla, hágale pues!»; polas «¡Otra polita!»… Sonidos: golpe en la greda, explosión de la mecha, «¡uyyy!» del público, aplausos, hipo, destapar polas.
- Botones: `g:tejo`, `g:bolos`, `g:dardos`, `start`, `polas`, `mueve`, `menu`, `again`, `resume`. `?demo=N&juego=dardos`. 69 pruebas.

#### Lanza y gana: 12 jugadores, dificultad (viento y curva) y música (2026-11-14, rama `tejo-dificultad`)
- **Hasta 12 jugadores por turnos** con `/assets/jugadores.js` (mismos nombres, avatares y colores que Bingo y Tertulia; tabla de respaldo en la lógica y una prueba que compara las dos). Marcador de la derecha: normal hasta 4, mediano 5-6 (`#scores.mid`), filas delgadas 7-12 (`#scores.many`). Menos rondas con más gente (`rondasPara`: tejo y dardos 4 → 3 con 5-8 → 2 con 9-12; bolos 5 → 3 → 2): tejo con 12 ≈ 8 min. La voz precarga los dichos con nombre de J5-J12 cuando entran (`listaDichos(…, slots)`).
- **Dificultad** (opción `nivel`, tecla D, por defecto Normal; `?nivel=experto` para probar):
  - 🌤️ **Fácil**: sin viento ni efecto (como antes; para mayores y niños).
  - 💨 **Normal**: viento que cambia **en cada turno** (Calma, Brisa 10 km/h, Viento 20 km/h) y deslizar en curva da efecto.
  - 🌪️ **Experto**: cambia **en cada tiro** (Brisa a Ventarrón 35 km/h) y la ayuda de puntería es la mitad.
- **Viento predecible** (`VIENTO`): por punto de fuerza corre el tejo 20 cm de lado y 15 cm a favor/en contra; el dardo 0,12 radios de lado (en contra lo baja); la bola recibe un empujón de lado en toda la pista. Determinista: `vientoDe(nivel, semillaPartida, ronda, turno, tiro)`. Se ve en el letrero `#viento` (flecha que gira, nombre, km/h, «hacia la derecha», «en contra»…), una manga de viento roja y blanca a la derecha de la escena, rayitas de aire y un soplido de fondo; el celular de quien lanza lo dice en el aviso y en la ayuda. El consejo tras el tiro: «El viento lo corrió a la derecha: apunte más a la izquierda o haga curva».
- **Efecto / curva**: `mando.html` manda `curva` con el `throw` (cuánto giró el dedo, radianes; misma cuenta que `curvaDeTrazo` de `lanza.html`, una prueba lo comprueba; sin `curva` no hay efecto). `leerEfecto`: zona muerta 17° (un trazo normal del pulgar no da efecto), tope 60°. Tejo y dardo vuelan en «comba» (abren al otro lado y se cierran: `desvioVuelo`) y terminan corridos hasta 55 cm / 0,32 radios; la bola de bolos sale hacia un lado y engancha hacia el otro. Sirve para ganarle al viento. El mouse del Mac también hace curva.
- **Narradores**: dichos nuevos `viento`, `ventarron` («¡Ojo con ese ventarrón!»), `calma`, `seLoLlevo` («¡Se lo llevó el viento!») y `curva` («¡Con efecto, como el Pibe Valderrama!»), en general y en las 9 regiones.
- **Música de fondo** (`assets/musica-fondo.js`, opción `musica`, tecla C; por defecto Cumbias): suena desde que se elige el juego hasta volver al menú; también se cambia en la pausa («Otra canción») y en el podio.
- Celular en «listo» (máx. 6 botones): `start`, `nivel`, `polas`, `mas` (⚙️ Más opciones: `mueve`, `narra`, `musica`, `volver`), `menu`. Pausa: `resume`, `menu`, `musica`, `musica-otra`. Podio: además `musica`.
- Pruebas: 96 en `pruebas/lanza.test.mjs` (viento, curva, 12 jugadores, dichos). Verificado con Playwright en Windows (`?demo=12&nivel=experto`, `?demo=6&juego=bolos`, `?demo=3&juego=dardos&nivel=experto`, `?demo=2&nivel=facil`): sin errores de consola.

---

## 11. Batalla de sopa de letras (2026-11-09)

Pedido del usuario: «un nuevo juego de Batalla de Sopa de Letras, nos encantan». `sopa.html` (id `sopa`, perfil `custom`), en la fila «🌻 Para jugar sin prisa» con sala de 4. Carátula = captura del modo demo (`assets/covers/sopa.jpg`).

- **Cómo se juega:** la sopa sale **en cada celular** (interfaz nueva `sopa` en `mando.html`): se pone el dedo en la primera letra y se desliza hasta la última; el dedo se ajusta solo a la recta más cercana (8 direcciones) y perdona pasarse una letra por cada punta. La palabra es de quien la marque primero (los demás reciben «¡Uy! Ya la encontró el Oso»). En la pantalla se ve **el dedo de cada jugador en vivo** (línea de su color) y su avatar salta mientras busca. Funciona con el mando girado (celular en vertical).
- **Puntos:** 10 por letra; la **palabra dorada ⭐** (una por tablero, de 5 letras o más) vale el doble. Cada animal tiene su sonido al encontrar; la voz de Piper dice la palabra (con tilde: las palabras se escriben bien y `formaSopa()` las pasa a MAYÚSCULAS sin tildes, con Ñ).
- **Opciones** (en el celular: Empezar, Tema, Nivel, Modo, Más opciones; en el Mac con clic o teclas ←→ tema, N nivel, B modo, T tableros, R reloj, M música, V voz):
  - 12 temas + «Al azar» (cada tablero de un tema distinto): frutas, comida colombiana, animales, ciudades y pueblos, música y bailes, la casa de los abuelos, juegos de antes, diciembre, naturaleza, oficios, sentimientos bonitos, colores (~40 palabras cada uno). No repite palabras en la misma partida y deja de últimas las de partidas recientes (`localStorage sopa_recientes`).
  - Nivel: Fácil 9×9, 7 palabras, solo → y ↓; Medio 11×11, 9 palabras, + diagonales ↘ ↗ (por defecto); Difícil 12×12, 11 palabras, las 8 direcciones (también al revés).
  - Modo: **Batalla** o **Todos juntos** (en equipo, con tiempo total y «récord de la familia» por nivel y cantidad de tableros, `localStorage sopa_records`).
  - 1, 3 o 5 tableros; reloj por tablero: sin reloj (por defecto), 3 o 5 min; **ayuditas** (tras 45 s sin hallazgos brilla la primera letra de una palabra que no sea la dorada, luego la 2.ª y la 3.ª cada 25 s); voz; música de fondo.
- **Armado:** palabras compatibles (ninguna dentro de otra, ni al revés: OSO/PEREZOSO, RISA/SONRISA), de la más larga a la más corta, prefiriendo cruzarse y nunca encimadas en la misma línea; relleno con la frecuencia de letras del español (todas las letras de las palabras salen también de relleno, ninguna las delata) y sin groserías formadas por casualidad (`GROSERIAS`). ~0,3 ms por tablero.
- **Pausa:** tapa la sopa (nadie hace trampa); desde ahí «Ver las que faltan» (cierra el tablero y las muestra en gris) o «Terminar».
- Pruebas: `pruebas/sopa.test.mjs` (28), `servidor_unit.py` (1) y `pruebas/mac/e2e_15_sopa.py` (resuelve la sopa como una persona: palabra del Oso, la Ardilla llega tarde, letras sueltas, arrastre, pausa, rendirse, 🏠). `?demo=4&tema=frutas&nivel=dificil&empezar=1&semilla=N` arranca solo con jugadores simulados.
- **Desplegado y probado en el Mac el 2026-11-09:** `e2e_15_sopa.py` pasa completo (12/12). Falta probarlo con celulares de verdad.

---

## 12. Tertulia en familia (2026-11-09)

Pedido del usuario: juegos para la tertulia con los papás — hablar, contar historias, decir lo que se siente al ver o escuchar algo. Se eligieron los ⭐ del menú `docs/ideas-tertulia-y-mas.md`. Un solo archivo `tertulia.html` (id `tertulia`, perfil `custom`) con un menú de 5 juegos, en «🌻 Para jugar sin prisa» **sin sala de jugadores** (el menú del juego ya muestra quién está conectado). Carátula = resultado de «¿Quién de nosotros?» en el modo demo.

- **Principios:** la conversación es el juego (la pantalla pone la pregunta y la voz de Piper la lee), no hay respuestas malas ni eliminados, los mayores son los expertos. **«Mi nombre»** en el celular: la pantalla y la voz llaman a cada uno por su nombre (`localStorage tertulia_nombres`, máx. 16 letras).
- **🧳 Baúl de los recuerdos** (con o sin celulares): ruleta (el que menos ha contado, sin repetir al anterior) → pregunta de uno de 11 temas × 12 (infancia, escuela, amor, trabajo, fiestas, comida, viajes, travesuras, música, familia, sueños y consejos; se elige «De todo» o un tema). El narrador ve su pregunta en grande y tiene «Ya conté», «Otra pregunta» y «Que cuente otro»; los demás reaccionan (❤️ 😂 😮 👏, flotan en la pantalla) y «¡Cuente más!» saca una pregunta de seguimiento (una cada 6 s). Historias sin límite, 8 o 12.
- **🎵 La canción de mi vida** (con o sin celulares): usa las canciones del catálogo del Karaoke ya bajadas (`/api/karaoke/cached`, primero esas; las demás se preparan con `/api/karaoke/song` dos a la vez, y se empiezan a preparar apenas se elige el juego). Suena desde 4 s antes de la primera línea cantada; 4 opciones (las otras del mismo género), 25 s; luego «¿Dónde estaba usted cuando sonaba?» (8 preguntas que rotan) con ❤️ «Me trae recuerdos» y «Yo cuento algo». Al final, la que más recuerdos trajo. Sin canciones listas queda en «Preparando…».
- **💭 ¿Qué le hace sentir?** (1 celular o más): un recuerdo (50 frases con emoji: «La lluvia sonando en un techo de zinc»…) o una canción, alternados. Cada uno escribe o **dicta** (micrófono del teclado del celular) o toca una emoción; salen todas juntas sin nombre y la voz las lee; luego, si hay 2 respuestas o más, se adivina el autor de cada una (el autor ve «🤫 ¡Es la tuya!») y el autor cuenta por qué.
- **🗳️ ¿Quién de nosotros…?** (2 celulares o más): 70 preguntas («¿… bailaba mejor de joven?»); voto secreto (se puede cambiar y votar por uno mismo), barras con el resultado y «¡cuéntenos por qué!». Al final, el más nombrado.
- **🤐 Descríbalo sin decirlo** (1 celular o más): 144 tarjetas en 7 grupos (comida, casa de antes, oficios, lugares, animales, fiestas y juegos, cosas de todos los días) con 3 palabras prohibidas. La palabra **solo le llega a quien describe**; «¡Adivinaron!» (+1 al que describe) y quien adivinó toca «¡Yo adiviné!» antes de 8 s (+1); «¡Dijo una prohibida!» salta la tarjeta. 60 o 90 s por turno, 1-3 turnos por persona.
- **Celular** (interfaces nuevas, ver `docs/protocolo-juegos.md`): `tarjeta` (texto grande + líneas + hasta 6 botones al lado) y `text` con `buttons` (respuestas rápidas) y `sent`.
- Las canciones del juego suenan en un `<audio>` propio que se baja cuando habla la voz (además de la música de fondo, que solo se ofrece en Baúl, Quién y Descríbalo).
- Pruebas: `pruebas/tertulia.test.mjs` (29), `servidor_unit.py` (1) y `pruebas/mac/e2e_16_tertulia.py` (nombre propio, votos, baúl con «¡Cuente más!», tarjeta secreta y «¡Yo adiviné!», 🏠). Demo: `tertulia.html?demo=3&juego=quien&empezar=1`.
- **Desplegado y probado en el Mac el 2026-11-09:** `e2e_16_tertulia.py` pasa completo (15/15) y «La canción de mi vida» arrancó al instante con las canciones ya guardadas (4 vallenatos del mismo género). La prueba toma los puestos exactos con `WS.mando()` (con `WS()` a secas, los puestos guardados 45 s de la prueba anterior la descuadran) y al final borra el nombre de prueba («Usar el animal»): los nombres se guardan en el Brave del Mac.
- **Pendiente:** probarlo con la familia y celulares de verdad, y la idea de **grabar las historias del Baúl** (necesita grabar audio en el celular y subirlo al Mac).

---

## 13. 12 jugadores, narradores regionales y mando a la medida (2026-11-14)

- **12 jugadores en los juegos de familia** (ramas `familia-12j`): además de Oso, Ardilla, Ratón y Burro (J1-J4) entran **Gato, Perro, Conejo, Rana, Pingüino, Vaca, León y Pulpo** (J5-J12), lista común en `assets/jugadores.js` (`CMJugadores`, con artículo `art` para los dichos: «al Oso», «a la Ardilla»). El servidor da puestos 1-12 (`ALL_SLOTS`; se llenan J1-J4 primero, el 13.º queda fuera) pero J5-J12 **solo controlan en `FAMILY_GAMES`** (bingo, preguntas, lanza, karaoke, sopa, tertulia); en los demás juegos ven un aviso. Bingo y Tertulia se rehicieron para 12 y más dinámicos: Bingo con **figuras** (línea, cuadrito, esquinas, equis, cruz, marco, lleno o «Sorpresa» con ruleta; botón `modo`, tecla F), balota doble sorpresa, aviso «¡Estás a una!», rachas y reacciones (👏 😂 😱 🔥 🎉) desde el celular; botones del celular `modo`, `vel`, `musica`, `narra`, `empezar`; al ganar `otra`, `opciones`, `r0`, `r4`.
- **Narradores regionales** (rama `voces-regionales`): Paisa, Costeño, Rolo, Boyaco, Pastuso, Valluno, Santandereano, Llanero y del Pacífico comentan Lanza y gana, el Bingo y la Sopa. Lista y elección en `assets/regiones.js` (`CMRegion`, se guarda en el Brave del Mac: `localStorage cm_narrador`; «Todas» rota uno por turno o balota). Opción «Narra»/«Canta» (tecla **N**). La jerga está en cada juego (`DICHOS_REGION`, `BINGO_REGION`, `SOPA_REGION`); el acento lo pone el servidor (`VOCES_REGION` en `server.py`: voz `es_MX-ald-medium` o `es_MX-claude-high` —las dos están en `~/.local/opt/piper/voces/`—, ritmo, tono y reglas de pronunciación). `CMVoz.decir(t, {region})` y `/api/tts?…&v=<región>`. Las palabras de la Sopa y las preguntas se leen con la voz neutra.
  - Bingo: el binguero regional usa los puestos (`SAY_R.near/win/late/join(r, slots)` con artículo vía `fillX`). **Precarga**: `CMVoz.precargar` admite 200 frases por llamada; cada región son 11 fijas + 5 por jugador (71 con 12), pero 9 regiones × 12 jugadores serían ~640 frases de Piper, así que al abrir solo se preparan los dichos con nombre de los conectados (o J1-J4) y al empezar los de quienes tienen cartón, después de las 75 balotas (que van en orden y con su narrador). `tts_precargar` del servidor cuenta 200 frases útiles (las vacías no cuentan).
- **Mando con botones a la medida** (commit «Mando: botones a la medida…», ya en `main`): ⚙️ → ✏️ para mover, agrandar/achicar (pellizco o − ＋) u ocultar cada botón, guardado por pantalla en el celular («↺ Original»). En juegos de disparos, tres tipos de control (botón 🎮 o ⚙️): *Clásico*, *Fácil* (un joystick: arriba avanza, a los lados gira la cabeza; el otro pulgar dispara) e *Inclinar* (el celular como volante); disparo con un toque, «Avanzar solo», velocidad de giro, zona muerta y botones «Gigante». Servidor: giro analógico (`rx`) con ratón suave en Krunker/OpenArena J1 y pulsos proporcionales en OpenArena J2-J4.
- **Integración y despliegue (2026-11-14):** `familia-12j` y `voces-regionales` se unieron en `integracion` → `main` (fast-forward). Pruebas locales: `servidor_unit.py` + 397 de juegos, todo OK. En el Mac pasaron `e2e_7_bingo`, `e2e_9_preguntas_lanza`, `e2e_15_sopa` y `e2e_16_tertulia` (la 9 y la 15 fallaron una vez por tiempos con el Mac ocupado bajando canciones y pasaron al repetirlas). Fuera de casa las e2e corren con una copia que cambia `192.168.0.183` por `100.69.185.95` (Tailscale) y el túnel 19871 por esa IP.
- **Dos repositorios:** la **copia maestra es la de Windows** (`C:\Users\USER\Documents\Centro-Multimedia-MacBook`, rama `main`). La carpeta del Mac (`~/.local/share/centro-multimedia`) también es un repo git, con `origin` en GitHub y **otra historia** (sus commits no son los de Windows; tiene worktrees en `.claude/worktrees/`). `deploy.ps1` copia los archivos encima, así que allá salen como modificados: no hacer commits ni `push` desde el Mac sin decidir antes cómo unir las dos historias, y no borrar esas worktrees.

---

## 14. Auditoría de estabilidad, botones de Wi-Fi y de cerrar (2026-11-14)

Pedido del usuario: auditoría de **estabilidad, funcionalidad y fluidez**, un botón para **conectar Wi-Fi** y otro para **cerrar el Centro Multimedia**, y **no usar multiproceso** (ni subagentes ni tareas en paralelo: el Mac tiene 4 GB y 2 núcleos). Hecho en la rama `auditoria-estabilidad` (carpeta `C:\Users\USER\Documents\cm-auditoria`).

### Lo que se encontró en el Mac (registro del 2026-11-14)
- **09:29-09:35: el Mac se quedó sin memoria** («Under memory pressure» repetido) con OpenArena + una terminal con `claude agents` + descargas de yt-dlp; hubo que apagarlo. No hay protección (ni `earlyoom` ni `systemd-oomd`).
- **El guardián reabrió el menú 6 veces en 6 minutos** mientras el usuario intentaba usar el escritorio, y a las 09:11 **reinició Brave 3 s después de que el usuario volvió al menú** (solo contaba como «uso» el de los celulares, no el teclado del Mac).
- **Piper siguió generando voces 20-30 minutos después de cerrar los juegos** (un hilo por pedido de precarga, hasta 200 frases cada uno): Mac a 89-93 °C y ventilador a 6500 rpm con el menú «en reposo» y con batería.
- **El menú quieto gastaba ~47 % de un núcleo** (GPU de Brave 21 %, Xorg 13 %, página 10 %, xfwm4 4 %) solo por la deriva del fondo («aurora») a 60 cuadros por segundo. En modo atracción gasta ~3 %.
- El servidor daba ~120 vueltas por segundo en reposo (hilos de pulsos y giros): 1,4-2 % de un núcleo siempre.
- Varios `yt-dlp` a la vez (cada uno un Python de ~60 MB) cuando dos juegos pedían música.
- El QR y el certificado del modo seguro se quedaban con la dirección vieja si el Mac cambiaba de red (o el Wi-Fi conectaba después de arrancar: «Certificado HTTPS creado para 127.0.0.1»).

### Botón «Conectar Wi-Fi»
- En el menú: **📶 de la cabecera** (siempre visible; dice «Sin Wi-Fi» en rojo si no hay), **tecla W**, la tarjeta «Conectar Wi-Fi» (primera de Viajes) o el QR cuando no hay red.
- Panel con las redes a la vista (señal, candado, «Conectada»/«Guardada»): ▲ ▼ elegir, Enter conectar, R buscar otra vez, Esc volver. Las guardadas y las abiertas conectan directo; las nuevas piden la **clave con el teclado del Mac** (F2 la muestra). Clave equivocada → lo dice y la vuelve a pedir.
- Servidor: `GET /api/wifi[?rescan=1]` y `POST /api/wifi {"action":"connect","ssid","password"}` o `{"action":"radio","on"}`, **solo desde 127.0.0.1**, con `nmcli` (NetworkManager deja al usuario de la sesión cambiar de red sin `sudo`; comprobado desde el servicio con `nmcli general permissions`). Un intento fallido borra el perfil a medias; una clave nueva para una red guardada reemplaza la vieja. La clave no se escribe en el registro.
- Al cambiar de red, `/api/status` trae `ip`: el menú rehace el QR y el guardián rehace el certificado HTTPS (`refresh_tls`) sin reiniciar nada.

### Botón «Cerrar el Centro Multimedia»
- En el menú: **⏻ de la cabecera**, **tecla Q** o la tarjeta «Cerrar Centro Multimedia» (Viajes). Siempre pregunta, con «Seguir aquí» elegido de entrada.
- `POST /api/quit {"confirm":true}` (solo local) → `cerrar_centro()`: avisa a los celulares, cierra los juegos del catálogo y el menú (respeta Terminal, VS Code, archivos y otras ventanas del navegador), crea la marca `/run/user/1000/centro-multimedia-cerrado` y **detiene el servicio** (`systemctl --user stop`). El Mac queda como computador normal: sin guardián, sin mandos y sin trabajos de fondo.
- **Para volver:** ícono «Centro Multimedia» del escritorio o del dock, que ahora ejecuta `~/.local/share/centro-multimedia/abrir.sh` (copia maestra `sistema/abrir.sh`): quita la marca, arranca el servicio si estaba detenido, espera a que responda y abre el menú (o lo trae al frente si ya estaba). Al reiniciar el Mac todo arranca como siempre (`session-start.sh` también quita la marca).
- Mientras exista la marca, el guardián **no reabre el menú** aunque alguien reinicie el servicio (p. ej. un `deploy.ps1`); la quita el primer latido del menú.
- Los accesos `.desktop` del Mac se cambiaron a mano (respaldos `*.bak-20261114`); el del escritorio se volvió a marcar como confiable (`gio set … metadata::xfce-exe-checksum <sha256>`). `deploy.ps1` no copia `abrir.sh` ni `session-start.sh`: si cambian, copiarlos con `scp` a la carpeta principal del Mac.

### Arreglos de estabilidad y fluidez (`server.py`, `index.html`)
- **Voz:** una sola cola y un solo hilo de precarga (`TTS_COLA`, `_tts_obrero`); lo pendiente **se descarta al cerrarse el juego** (`tts_cancelar_precarga`), Piper y ffmpeg de precarga van con `nice -n 12`, y entre frases nuevas descansa lo mismo que tardó (6 s si el Mac pasa de 88 °C). Las frases urgentes no cambian.
- **yt-dlp:** uno solo a la vez, buscando o bajando (`YT_LOCK`), y la búsqueda también con `nice`.
- **Guardián:** el menú manda `idle` (segundos sin teclas ni ratón) en cada latido; Brave solo se reinicia en reposo de verdad (`hub_idle`). Aviso de **memoria al límite** con PSI (`/proc/pressure/memory`, «full avg10» ≥ 15 % dos revisiones seguidas): franja en el menú (`mem_low`) y aviso en los celulares. Solo avisa, no cierra nada.
- **Hilos de pulsos y giros** dormidos mientras nadie gira (`PULSE_EVT`, `TURN_EVT`).
- **WebSocket:** si un envío falla a medias se corta esa conexión (antes podía seguir con el marco roto); el celular reconecta solo. Las conexiones HTTP que no piden nada se cierran a los 30 s (`HubHandler.timeout`).
- **Menú:** la aurora del fondo va a 4 pasos por segundo (`steps(152)`, cada paso < 1 px); consulta el estado cada 8 s cuando está detrás de un juego (2,5 s al frente; al volver se actualiza al instante); no rehace los avatares en cada consulta; `fitHeader()` aprieta la cabecera por pasos (esconde el nombre, achica los jugadores) para que Wi-Fi y ⏻ nunca se salgan, incluso con 12 celulares.

### Pruebas
- `pruebas/servidor_unit.py`: 17 casos nuevos (cola de precarga, hilos dormidos, `hub_idle`, marca de cerrado y guardián, lectura de `nmcli`, errores de Wi-Fi). Total 141.
- El menú se probó en un navegador sin ventana con un servidor simulado (25 comprobaciones: teclas W y Q, clave corta/mala/buena, red guardada, cabecera con 1 y 12 celulares, sin red). El script quedó en el scratchpad de la sesión, no en el repo.
- En el Mac: ver «Medido en el Mac» abajo.

### Pendiente / recomendado (no aplicado)
- **Protección contra falta de memoria** (lo que colgó el Mac): instalar `systemd-oomd` o `earlyoom`. Pide contraseña (`sudo`) y conviene probarlo con el usuario delante; no se aplicó.
- No correr `claude agents` (varios agentes) ni dos sesiones de pruebas a la vez **en el Mac**: con Brave abierto quedan ~2 GB libres.
- Las pruebas `pruebas/mac/e2e_*` no se corrieron completas en esta sesión (otra sesión estaba probando en el Mac a la misma hora).
- La clave del Wi-Fi solo se puede escribir con el teclado del Mac (sin Wi-Fi los celulares no llegan al Mac).

### Medido en el Mac (2026-11-14, por Tailscale, red `CLARO_WIFI33`)
- **Menú quieto, vista normal:** antes GPU de Brave 21 % + página 9,7 % + Xorg 13 % + xfwm4 3,7 % + servidor 2,1 % (≈ 50 % de un núcleo); después 5,3 % + 6,9 % + 2,0 % + 0,5 % + 0,5 % (≈ 15 %).
- **Temperatura con el menú en reposo:** 88-93 °C (Piper generando voces de juegos ya cerrados) → 60-65 °C.
- **Wi-Fi:** `/api/wifi` lista 15 redes; una red inexistente da «no_encontrada» sin soltar la conexión actual; clave corta se rechaza; desde fuera del Mac `/api/wifi` y `/api/quit` dan 403. No se probó cambiar de red de verdad (se habría perdido el acceso remoto): falta hacerlo con el usuario delante.
- **Cerrar:** con las teclas Q → ▶ → Enter el servicio queda `inactive`, 0 ventanas del menú, 0 procesos de Brave, la marca creada y 2,8 GB de memoria disponible; 25 s después nadie lo reabrió. `abrir.sh` lo levanta en ~10 s y un segundo clic no abre otra ventana.
- La cabecera cabe con las letras reales del Mac (nombre, 6 pestañas, 4 jugadores, 📶, 🌡️, 🔊, 🔋, reloj y ⏻).
- Otra sesión corrió `e2e_14_karaoke_puntaje` contra este servidor a las 10:31-10:35 (su resultado lo tiene esa sesión). Ojo: dos sesiones probando a la vez en el Mac se pisaron (mis teclas cayeron en su ventana de Karaoke); se coordinó por mensaje entre sesiones.

---

## 15. Mirar arriba/abajo, Captura la bandera, 20 minijuegos, Celedón y AlcolirykoZ, conexión y Tertulia con pocos celulares (2026-11-15)

Pedido del usuario (seis cosas). Hecho en la rama `mejoras-1115` (carpeta `C:\Users\USER\Documents\cm-mejoras`), en serie y sin subagentes.

### 1. Shooters: todos miran arriba y abajo
- **OpenArena:** antes solo el Oso podía (con el ratón); J2-J4 giraban con teclas pero no tenían para mirar arriba/abajo. Ahora `QUAKE4_BINDS` tiene `lookU`/`lookD` (J1 ↑ ↓, J2 `1 2`, J3 `3 4`, J4 `5 6`) y `sistema/openarena/autoexec.cfg` los ata a `+lookup/+lookdown`, `+2lookup`… (comprobado que el `mint-cgame.qvm` de Spearmint los tiene; la velocidad es `cg_pitchspeed 140`). Deslizar el dedo arriba/abajo en la zona de apuntar pulsa la tecla un tiempo proporcional (`look_keys_for_aim`, `pulse_key_more`, `LOOK_KEY_DIV`).
- ⚠️ **Spearmint lee `~/.local/opt/spearmint/settings/baseoa/autoexec.cfg`** (la carpeta personal tiene prioridad sobre `baseoa/`), y esa copia era la del 6-nov: ni el «moverse de lado» de la Fase 1 (B13) ni lo de mirar arriba/abajo llegaban al juego. Desde el 2026-11-15 `run_openarena_4p.sh` copia `baseoa/autoexec.cfg` (la maestra) a `settings/baseoa/` en cada arranque (respaldos `*.bak-20261115`). Comprobado en el Mac con capturas: el J2 mira al techo y al piso con el dedo.
- **Cyber Arena:** con el apuntado automático la mira volvía sola al centro (`autoAimStep`); ya no. Rango `PITCH_MAX = 0.45`. Los disparos siguen siendo en el plano (la altura de la mira es visual).
- Los shooters de internet (Krunker, Deadshot, Shell Shockers) siguen siendo solo del J1 (con ratón).

### 2. Cyber Arena: Captura la bandera
- Modo `ctf` («🚩 Captura la bandera»): Azul (Oso + Ratón) contra Rojo (Ardilla + Burro). Cada mapa tiene `ctf: [[x, y], [x, y]]` (izquierda = Azul); `validateMaps` revisa que no toquen paredes y estén en su lado. Se aparece en la mitad propia.
- Reglas: tocar la bandera rival la toma; llevarla a la base propia **con la propia en casa** = 1 captura; al eliminar a quien la lleva queda tirada, su equipo la devuelve tocándola y sola vuelve a los 15 s; quien la lleva corre un poco más lento y pierde la protección. Gana quien llegue a **3** o, a los **10 min**, el que tenga más (o empate).
- Pantalla: banderas en 3D (sprite con asta y estrella), base que brilla en el piso, la bandera encima de quien la lleva, **flecha guía arriba de cada vista** («Ve por la bandera roja · 7 m», «¡Lleva la bandera a tu base!», «¡Atrapa a X: tiene tu bandera!»), borde amarillo para quien la lleva, letrero grande al tomar/devolver/capturar, marcador del centro con el estado de cada bandera y el tiempo, banderas en el minimapa de los puestos libres y columna «🚩 Capturas» en el final.
- Bots: el primero de cada equipo ataca y el segundo cuida la base (salvo que les roben la bandera o falte el compañero); persiguen al que se lleva la propia. Simulado con 4 bots en los 5 mapas: 3 capturas en 70-150 s, sin errores.

### 3. Fiesta 4J: 20 minijuegos (antes 8)
Nuevos: ⚡ **¡Rápido como el rayo!** (tocar con la estrella; a veces sale un señuelo), 🎈 **Infla sin reventar** (inflar y guardar a tiempo; tiembla cerca del límite), 🫓 **Arepas en la parrilla** (voltear cuando está doradita, dos lados), 🥥 **¿Dónde quedó la bolita?** (tres tapitas que se mezclan), 🎣 **Pesca milagrosa** (franja de color en el carril de cada uno; bota = 0, dorado = 3), 🎨 **¿De qué color es?** (4 colores, la interfaz no cambia entre cosas), 🕵️ **¿De quién es la sombra?** y 🔍 **¿Qué falta?** (preguntas con dibujos, motor común `juegoPreguntas`), 🧊 **Empujones en el hielo** (sacar a los demás y a 2 pingüinos de la pista), 🏐 **¡Que no caiga la pelota!** (cada uno la suya, en columnas), 🥄 **El huevo en la cuchara** (inclinar, con ráfagas de viento) y ⚽ **¡Gol! Penaltis** (deslizar; esquina = 3, centro = 2, el arquero persigue el balón).
- Cada uno: lógica pura en el bloque `<logica>`, jugador simulado (`crearBots`), fondo, dibujo, animación de la instrucción (`DEMOS`), sonidos sintetizados y efectos. `d.hud(m)` = texto del reloj para los que van por rondas; `d.uiInicial` = interfaz del celular al empezar si no es `d.interfaz`; los de inclinar tienen `uiIntro` para practicar.
- **Sorteo:** se recuerdan todos los ya jugados hasta que salgan los 20 (4 fiestas sin repetir) y luego vuelve a empezar la vuelta.
- Título: catálogo en dos filas de 10. Emojis con el mismo color en todos los sistemas (en Windows 🦋 sale rojo: se quitó del azul).
- Pruebas: 68 en `pruebas/fiesta.test.mjs` (14 nuevas: cada minijuego nuevo se juega completo con 1, 2 y 4 simulados en 25-48 s, más una de reglas por minijuego). Revisados uno por uno con capturas de `fiesta.html?demo=4&mini=<id>` en Edge sin pantalla.

### 4. Karaoke: Jorge Celedón y AlcolirykoZ
- Dos géneros nuevos, **obligatorios** (el Mac los baja solos 2 min después de arrancar el servicio, `_karaoke_obligatorias_loop`): 🪗 **Jorge Celedón** (16) y 🎤 **AlcolirykoZ (rap paisa)** (16). Todas comprobadas en LRCLIB con las funciones del servidor (`lrclib_find`), con letra sincronizada.
- Celedón sin letra sincronizada en LRCLIB (no se agregaron): «Qué bonito», «Bendita la hora», «Me gusta, me gusta», «Jamás», «Sólo para ti». «Sin ti» es en realidad «Me quedo sin ti» y «Así es el amor» es «El amor es así».
- **Falta bajarlas y probarlas en el Mac** (el servicio estaba cerrado ese día): se bajan solas la próxima vez que se abra el Centro Multimedia con internet, o a mano con `sistema/karaoke-obligatorias.py`.

### 5. Conexión de los celulares
- **Puesto guardado al bloquear:** al apagarse la pantalla o cambiar de app, el mando manda `{"t":"sleep"}` y cierra limpio; el servidor le guarda su jugador **15 min** (`SLEEP_HOLD`, campo `hold` de `CLIENTS`; sin «sleep» sigue siendo 45 s). Al volver, el mando se reconecta **al instante** (`visibilitychange`, `pageshow`, `online`), sin esperar al latido; reintentos a 0,3 s, 1 s, 1,5 s… máx. 3 s. El aviso «Reconectando…» sale a los 2,5 s.
- **Ayuda de red:** a los 12 s sin conexión el mando muestra «📡 No encuentro el Centro Multimedia: revisa que estés en el Wi-Fi «X» (el mismo del Mac) y sin datos móviles» con Reintentar/Recargar. El nombre del Wi-Fi llega en el `welcome` (`wifi_nombre()`) y se recuerda en el celular.
- **Menú:** debajo del QR sale «📶 <red>»; tocar el QR, la tecla **C** o la tarjeta «📱 Conectar celulares» (Viajes) abre **dos QR**: ① para entrar al Wi-Fi del Mac (formato `WIFI:T:WPA;S:…;P:…;;`, `/api/wifi_qr`, solo local; la clave se lee con `nmcli -s` solo en ese momento, no se guarda ni va a los celulares) y ② el del mando.
- **Pantalla siempre encendida:** ⚙️ del mando → «Siempre» pasa al modo seguro (https:19443) donde el navegador deja usar el Wake Lock; el celular lo recuerda y entra directo al modo seguro las próximas veces (`mando_seguro`; «Normal» lo quita). La primera vez el navegador pide confirmar el certificado propio. En el modo normal sigue el video invisible (ahora de 160×90 px: algunos navegadores ignoran los videos diminutos). Si alguien vuelve tras > 20 s fuera, el mando sugiere esta opción una vez.
- Sin probar con celulares reales: el bloqueo de pantalla en Android/iPhone y el QR del Wi-Fi (la clave depende del permiso de NetworkManager para el servicio).

### 6. Tertulia con pocos celulares
- **Personas sin celular** («👥 Quiénes juegan» en el menú del celular, o tecla **I** en el Mac): hasta 8, con nombre propio, emoji 👵👴… y color; se recuerdan (`localStorage tertulia_invitados`). Llevan números desde el 101 (`esInvitado`, `participantes(e)`; se registran en `JUGADORES` con `sincronizarInvitados`).
- **Baúl:** la ruleta también las elige; cuando cuenta alguien sin celular, cualquier celular tiene «Ya contó», «Otra pregunta» y «Que cuente otro». Se juega aunque no haya celulares (START).
- **La canción de mi vida:** «👵 Que cuente alguien sin celular» (le toca al que menos ha contado).
- **¿Qué le hace sentir?:** «👵 Por alguien sin celular»: el celular escribe (o dicta) lo que siente esa persona; al adivinar, ese celular no vota la respuesta que escribió.
- **¿Quién de nosotros…?:** basta **un celular** y 2 personas; se puede votar por las personas sin celular y, después de votar, el celular anota en secreto los votos de ellas («Votos sin celular»); hay 8 s más por cada una.
- **Descríbalo:** tienen su turno; la palabra secreta llega al celular que les ayuda («📱 Pásale este celular a…», el que menos ha ayudado) y el punto es de ellas.
- Arreglo de paso en `mando.html`: la interfaz `tvotos` (rejilla de hasta 14 botones) no existía en el mando: con 7 o más personas la votación salía en blanco. Documentada en `docs/protocolo-juegos.md`.
- Pruebas: 36 en `pruebas/tertulia.test.mjs` (7 nuevas de personas sin celular).

### Pruebas y despliegue
- Locales: `python pruebas/correr.py` → servidor (15 casos nuevos: puesto guardado, QR del Wi-Fi, mirar arriba/abajo de OpenArena) y 455 pruebas de juegos, todo OK.
- **Desplegado en el Mac el 2026-11-15** (por Tailscale: el Mac estaba en el punto de acceso del celular «Galaxy S24 FE 1125», red 10.71.202.x). `/api/qr` y el `welcome` dan el nombre del Wi-Fi, `/api/wifi_qr` arma el QR con la clave (el servicio sí puede leerla con `nmcli -s`) y desde la red da 403; la clave no sale en el registro.
- **Canciones:** se bajaron solas al arrancar; 4 fallaron una vez por la red del celular y se bajaron al repetir. `sistema/karaoke-obligatorias.py` (ahora también copiado en el Mac): **94 de 96 obligatorias listas y probadas** (falta «Triste corazón», sin letra sincronizada, como antes). «No te olvidaré» de Celedón traía la letra de la versión en vivo (326 s, «Los 3 Amigos») y el audio es de estudio (317 s): se cambió a mano la letra guardada por la de estudio de LRCLIB (id 10354656, 313 s, 65 líneas).
- **Capturas en el Mac:** los 12 minijuegos nuevos de Fiesta (`fiesta.html?demo=4&mini=<id>`) con los emojis Noto del Mac (se corrigió que los peces tapaban la ficha del jugador en la Pesca), «Conectar celulares» con los dos QR, Captura la bandera con bots (banderas, flecha guía, marcador) y OpenArena (J2 mirando arriba/abajo).
- **E2E en el Mac:** `CM_MAC=100.69.185.95 python pruebas/correr.py --mac` (las pruebas del Mac ahora leen la IP de `CM_MAC`; sin ella usan la de la casa). Las 17 pasan, incluida la nueva `e2e_17_conexion_invitados.py` (Wi-Fi en el `welcome`, el J9 que avisó «sleep» lo conserva tras 50 s y el que no avisó lo pierde, Tertulia con una persona sin celular). En la primera tanda fallaron 5 por las pruebas, no por el sistema: el servidor guarda 45 s los puestos de los celulares simulados de la prueba anterior y el siguiente entraba como otro jugador (ahora `correr.py` espera a que `/api/status` no tenga `slots`), y `e2e_1_seguridad` aún esperaba «full» en el 5.º celular (hay 12 puestos desde el 14-nov). Repetidas con el Mac libre: todas OK.
- Falta probar con celulares de verdad: el bloqueo de pantalla (Android/iPhone), el QR del Wi-Fi escaneado con la cámara y la opción «Pantalla siempre encendida» (certificado propio).

---

## 16. Trío Elemental: plataformas cooperativas para 3 (2026-11-16)

Pedido del usuario: «un juego tipo Fuego y Agua pero de 3 jugadores en local», con **el Oso, la Ardilla y el Ratón** y «una estética súper parecida a la de los juegos de referencia (no copias)». Se hizo **sin tocar el Mac** (la familia estaba jugando): rama `trio-elemental` (carpeta `C:\Users\USER\Documents\cm-mejoras`), probado solo en Windows.

- **Juego original** (`trio.html`, id `trio`, perfil `custom`), del mismo género que el de referencia pero con nombre, personajes, dibujos y niveles propios: templo de piedra con musgo, enredaderas, charcos que brillan, gemas y puertas con el símbolo de cada uno. Todo dibujado en Canvas (sin imágenes) y sonidos con WebAudio (música de templo suave, tecla M).
- **Personajes:** 🐻 **Oso de agua** (J1, azul, pisa el agua), 🐿️ **Ardilla de fuego** (J2, roja, pisa la lava) y 🐭 **Ratón de hoja** (J3, verde, pisa las zarzas). El barro morado no lo aguanta nadie. Tocar un charco ajeno = «¡Uy!» y vuelve a su inicio (sin perder el nivel).
- **10 niveles** de tres pisos (cada uno llega a su puerta por su piso): 1 Cada uno por su camino · 2 Las palancas · 3 ¡Párate en el botón! · 4 Del otro lado · 5 La caja pesada · 6 Pisos cambiados · 7 El ascensor · 8 Ascensor al revés · 9 Los tres juntos · 10 El gran reto. Los niveles 4, 6, 8 y 10 son **en espejo** (`espejar()`: la escalera queda a la derecha y las palancas se empujan hacia la izquierda) y en 6, 8 y 10 cambian los pisos de cada uno.
- **Mecanismos:** tablones de madera `=` (se atraviesan saltando desde abajo), palancas (se empujan caminando; se quedan puestas), botones (abren su reja solo mientras alguien o una caja está encima), rejas (no se cierran encima de nadie), cajas que se empujan y ascensor con botón. Cada enlace tiene su color (botón, palanca y reja del mismo color).
- **Estrellas por nivel:** ⭐ llegar los tres, ⭐ todas las gemas, ⭐ a tiempo (`objetivo`). Se guardan en el Brave del Mac (`localStorage trio_progreso`); el menú empieza en el primer nivel sin pasar.
- **Celulares** (`ui:"pad"`): cruceta ◀ ▶, **SALTAR** (`jump`, también ▲) y **🔁 CAMBIAR** (`weapon`). Cada celular maneja a su animalito; el Burro (J4) toma el que esté libre. **Con 1 o 2 celulares** CAMBIAR salta al personaje libre (se puede jugar hasta solo). Un celular sin personaje ve botones «tomar» con los libres, o «Los tres ya tienen dueño». En el menú: «¡A jugar!», nivel anterior/siguiente; pausa: Seguir, Empezar de nuevo, Otros niveles; al pasar: Siguiente nivel, Otra vez, Otros niveles. Solo J1-J4 (no está en `FAMILY_GAMES`).
- **Teclado del Mac:** Oso ← → ↑, Ardilla A D W, Ratón J L I; en el menú ← → o 1-9/0 eligen nivel; Enter jugar/seguir; Esc pausa; R empezar de nuevo (en pausa); M música.
- **Física:** salto de ~2,4 casillas con «tiempo de coyote» y salto guardado (más fácil para quien toca un poquito tarde o temprano), soltar antes = salto bajito, subpasos de 1/120 s. La lógica (motor, niveles, guiones de solución y estado del juego) está entre `// <logica>` y `// </logica>`; cada nivel trae su `solucion` (pasos `{pj, ir}`, `{pj, saltar}`, `{esperar}`) que usan las pruebas y la demo.
- **Demo:** `trio.html?demo=1&nivel=N` juega sola las soluciones, nivel tras nivel (en la demo la lógica avanza en pasos fijos de 1/60 s para repetirlas igual que en las pruebas).
- **Hub:** tarjeta en «👫 2 o 3 jugadores en la misma pantalla» con sala de 3 y «Cómo se juega»; carátula `assets/covers/trio.jpg` (captura de la demo del nivel 9). `server.py`: `CUSTOM_GAMES`, `APP_PROFILE` y `WINDOW_RULES` (`trio.html`). `deploy.ps1` ya lo incluye.
- **Pruebas:** `pruebas/trio.test.mjs` (31): los 10 niveles se pasan con su solución sin caídas, con todas las gemas y a tiempo; charcos de cada uno, barro, regreso al inicio, salto alto/bajito, coyote y salto guardado, tablones, escalón del charco, gemas de su dueño, botón y reja, caja, palancas (también las de espejo), ascensor, puertas y estrellas; celulares (quién maneja a quién, CAMBIAR, tomar, salir y volver, ▲ = saltar, cruceta vieja), menú, pausa, pausa sola sin jugadores, progreso, demo de los 10 niveles. `servidor_unit.py`: registro del juego.
- Revisado en Windows con Edge sin pantalla: menú, cuenta con el consejo, niveles 1, 5, 9 y 10, nivel superado y pausa; jugado con el teclado (la Ardilla cruza la lava, el Oso cae en ella y vuelve, el Ratón sube al tablón). Sin errores de consola.
- **Desplegado en el Mac el 2026-11-16** por Tailscale (`.\deploy.ps1 -Remoto -Files trio.html,index.html,server.py,assets`), a pedido del usuario: archivos iguales a `main` (SHA-256), `/trio.html` y la carátula responden 200 y el registro del servicio sin errores. No se abrió el juego en la pantalla del Mac (la familia la estaba usando).
- **Falta:** jugarlo en el Mac con celulares de verdad (sala de 3, CAMBIAR con 1-2 celulares, voz de Piper al empezar cada nivel) y medir los cuadros por segundo en la HD 6000.

---

## 17. Trío Elemental con 50 niveles y Fiesta 4J con 50 minijuegos (2026-11-16)

Pedido del usuario: «Quiero que Minijuegos sean 50 y Niveles del Trio elemental 50 (con innovaciones, poderes)». Rama `cincuenta` (carpeta `C:\Users\USER\Documents\cm-mejoras`), en serie y sin subagentes.

### Trío Elemental: 5 mundos de 10 niveles
- **Mundos** (`MUNDOS`, cada nivel trae `mundo` 0-4 y el fondo cambia de colores): 🏛️ Templo de piedra (1-10), 💎 Cueva de cristal (11-20), 🌳 Bosque encantado (21-30), 🌋 El volcán (31-40) y ☁️ Reino de las nubes (41-50).
- **Mecanismos nuevos en el motor:** resortes (saltar parado en uno = súper salto de ~5,7 casillas), botones con reloj (`tiempo`: la reja sigue abierta unos segundos), plataformas que van y vienen solas (`auto`), hielo `~` (cuesta frenar), abismo (hueco en el piso de abajo = vuelve al inicio), bloques que se caen `%` (0,55 s después de pisarlos; vuelven a los 5 s), cintas `<` `>`, viento (sube a quien entra; puede depender de un botón), portales (pares del mismo color) y altares (cada uno prende solo el de su elemento y queda prendido).
- **Poderes de cada uno:** la Ardilla quema la madera seca `m` (el fuego pasa a la de al lado), el Oso riega semillas y salen hojas (tablones que aparecen uno por uno) y el Ratón trepa enredaderas manteniendo SALTAR (sale arriba de un saltito).
- **Poderes que se recogen:** 🫧 burbuja (cruza cualquier charco 8 s), 🪶 pluma (doble salto 12 s) y ⚡ rayo (corre 45 % más rápido 10 s); vuelven a aparecer a los 6 s. Se ven en el personaje y en el marcador de arriba (con los segundos que le quedan); el celular avisa al tomarlo y al acabarse.
- **Niveles:** plantillas con parámetros (quién va en cada piso, espejo) en `niveles2.js` dentro del bloque de lógica: resortes, botones con reloj, abismo, hielo; quema, semillas, enredaderas, altares; puentes que se caen (con altares en el piso de otro), cintas con caja, viento, portales; burbujas, plumas, rayo y finales que mezclan todo. Los niveles 7-10 del primer mundo tienen ahora el ascensor en la columna 13 (sube por un hueco del techo; antes estorbaba al saltar por la escalera).
- **Guiones de solución:** pasos nuevos `trepar`, `portal`, `subir`, `esperarPlataforma`, `ir … aire` y `saltar … doble`; después de cada salto se acomodan en la orilla del tablón (así no dependen del impulso). `espejar()` también voltea hojas, portales, viento y los pasos de trepar/portal.
- **Menú:** pestañas de los 5 mundos con sus estrellas y los 10 niveles del mundo elegido; en el celular «Mundo anterior/siguiente» (⏪ ⏩), en el teclado ↑ ↓. Al terminar un mundo: «🏅 ¡Terminaron …!».
- **Pruebas:** `pruebas/trio.test.mjs` (50): los 50 niveles se pasan con su solución (sin caídas, todas las gemas, a tiempo), la demo los pasa seguidos y una prueba por mecanismo y poder.

### Fiesta 4J: de 20 a 50 minijuegos
- **Preguntas** (`juegoPreguntas`, ahora con límite propio, pregunta que cambia, voz y jugador simulado): Sumas con frutas, ¿Cuál es diferente?, ¿Qué sigue?, ¿Qué hora es? (reloj de manecillas), Completa el refrán (24 refranes; la voz lee el comienzo), ¿Dónde vive?, Lo contrario, ¿Qué es? De cerquita (el dibujo se va alejando), Banderas del mundo (la primera es Colombia), ¿Dónde hay más?, Adivinanzas (18; las lee la voz), Letras revueltas (con pista) y ¿Quién hace…? (sonidos de animales).
- **Rondas para elegir** (`juegoRondas`, botones): Piedra, papel o tijera (contra la mano del Mac), Dados de la suerte (menor/siete/mayor), ¿Verdad o mentira? (27 frases; el primero que acierta +1), El cofre del tesoro (suerte) y ¿Mayor o menor? (cartas).
- **Ritmo y puntería:** ¿De qué color está escrita? (tinta contra palabra), Para el reloj (el reloj se esconde; metas de 5, 10 y 7 s), Topos traviesos (6 flechas en el celular), Salta la cuerda, Vuelo del cóndor (aletear para quedarse en la franja), Tiro al blanco (10 tiros) e ¡Iguales!.
- **Moverse y lanzar:** Cosecha de café (cruceta, abejas que pican), Lluvia de cocos (esquivar cocos y atrapar mangos), Laberinto de estrellas (un laberinto por jugador, 💡 pista), ¡Encesta! (deslizar a un aro que se mueve) y Tumba latas.
- Cada minijuego nuevo trae su jugador simulado (`bot` en la definición; `crearBots` lo usa si existe), su dibujo, fondo, instrucción animada (`demoGen`) e `INFO`; los efectos van en el evento (`fx`: sonido, texto que flota, chispas) y los dibuja el caso genérico de `efectoMini`.
- El título muestra los 50 como dibujitos en dos filas. El sorteo sigue sin repetir hasta que salgan todos (10 fiestas).
- **Pruebas:** `pruebas/fiesta.test.mjs`: los 30 nuevos se juegan completos con 1, 2 y 4 simulados (25-48,5 s y alguien suma), reglas de preguntas, rondas, reloj, topos, cuerda, laberinto (siempre tiene salida), encesta y latas.
- Revisado en Windows con Edge sin pantalla: los 30 minijuegos nuevos (instrucción y juego con 4 simulados, sin errores de consola) y un nivel de cada mundo del Trío; `python pruebas/correr.py`: servidor y 514 pruebas de juegos OK.
- **Falta:** desplegarlo (el Mac estaba apagado o sin red cuando se terminó): `.\deploy.ps1 -Files trio.html,fiesta.html,index.html` (o con `-Remoto`); como no cambia `server.py`, no reinicia el servicio. Y jugarlo con celulares de verdad.

---

## 18. ¿Quién es el impostor?, Ricardo Montaner y rap de Medellín (2026-11-21)

Pedido del usuario: «Añade: 1. Juego del Impostor 2. Canciones Ricardo Montaner, Rap de Medellín». Rama `impostor-montaner` (carpeta `C:\Users\USER\Documents\cm-impostor`), en serie y sin subagentes.

### ¿Quién es el impostor? (`impostor.html`, id `impostor`)
- Juego de familia (`FAMILY_GAMES`: **hasta 12 celulares**) en la fila «📱 Cada uno juega en su celular», sin sala de jugadores (el menú del juego muestra quién juega). Carátula = las pistas en el modo demo.
- **Cómo se juega:** cada uno toca «👀 Ver mi palabra» en su celular (tarjeta grande; «Ya la vi» la esconde). Todos tienen la misma palabra menos el impostor. Por turnos (orden al azar) cada uno dice UNA palabra que tenga que ver —o la escribe y sale en la pantalla—; «Ya la dije» o START pasa al siguiente. Después se vota en secreto (no se puede votar por uno mismo; se puede cambiar; 2 min o cuando todos votaron); con más de 6 personas el voto usa la rejilla `tvotos`. Sale el más votado (empate = nadie sale y el impostor se salva) con redoble y carta «¿Era el impostor…?». Si atraparon al impostor, **todavía puede salvarse adivinando la palabra** entre 6 del mismo tema (25 s).
- **Modos:** 🤫 Clásico (el impostor no tiene palabra pero sabe el tema), 🙈 Clásico difícil (ni el tema) y 🎭 Palabra parecida (el impostor tiene otra palabra del mismo par —Arepa/Empanada— y no sabe que es el impostor).
- **Opciones:** tema (De todo o 11 temas), 1 o 2 impostores (2 solo desde 6 personas), vueltas de pistas (automático = 2 hasta 6 personas y 1 si son más; o 1-3), 5/3/8 rondas, voz, música de fondo. Teclas del Mac: Enter/Espacio = START, P pausa, ←→ tema, T modo, V voz, M música, I agregar persona sin celular.
- **Puntos por ronda:** impostor que nadie sacó +3; atrapado pero adivinó +2; cada civil +1 por impostor atrapado que no adivinó y +1 si votó por un impostor. Al final, clasificación con medallas.
- **Personas sin celular** (las mismas de la Tertulia: comparte `localStorage tertulia_invitados` y `tertulia_nombres`, la «Mi nombre» de cada celular): cada una tiene un celular ayudante por ronda (el que menos ha ayudado; si se desconecta, otro) que le muestra su palabra («📱 Pásale el celular a…»), anota su pista, su voto y su adivinanza. Se necesita al menos 1 celular y 3 personas.
- Palabras: 208 pares en 11 temas (comida, animales, casa, lugares, oficios, deportes y juegos, fiestas, música, transporte, naturaleza, cosas de antes), **sin ninguna palabra repetida entre temas** (`validarTemas`). No repite pares en la partida y no repite impostor en rondas seguidas.
- Quien entra a mitad de ronda mira y juega desde la siguiente; los turnos de los celulares que se van se saltan.
- Demo: `impostor.html?demo=6&empezar=1` (y `&modo=parecida`).
- Pruebas: `pruebas/impostor.test.mjs` (24: banco, papeles, ver la palabra en los 3 modos, ayudantes, pistas y saltos, votos, expulsados y empates, adivinar, puntos, 2 impostores, partida completa con personas sin celular, pausa, 12 celulares, voz sin la palabra antes de tiempo) y `servidor_unit.py` (registro).

### Karaoke: Ricardo Montaner y rap de Medellín (géneros obligatorios)
- **🎙️ Ricardo Montaner** (`montaner`, 20): Tan enamorados, Me va a extrañar, Bésame, Déjame llorar, La cima del cielo, Castillo azul, Será, A dónde va el amor, Vamos a dejarlo, Para llorar, El poder de tu amor, Quisiera, Resumiendo, Convénceme, Soy feliz, Cuando a mi lado estás, En el último lugar del mundo, La gloria de Dios, Te hubieras ido antes, Yo que te amé. Sin letra sincronizada en LRCLIB (no entraron): Destino, Llanto de luna, Si el amor se cae, Me haces falta.
- **🏙️ Rap de Medellín** (`rapmedallo`, 16; AlcolirykoZ sigue con su propio género): Crew Peligrosos (Aranjuez: Medayork, La danza de los güiros, Gimme da beat), Granuja (Partículas, Escasez, Mango biche, De pe a pa, Blue Satellite, El agujero), El Arkeologo (Buenos días Vietnam, El propio, Red Velvet; con Gambeta de AlcolirykoZ) y Mc Kno (El último samurái, Fotografía de niño, No pudo ser, Dual). Se contaron las groserías de cada letra y se dejaron por fuera el trap de Kris R y Pirlo y las más fuertes (Círculo vicioso, Quién pidió pollo, Duelo). Con el artista «El Arkeologo y Gambeta» LRCLIB no las encuentra: va solo «El Arkeologo».
- Todas comprobadas con `lrclib_find` del servidor desde Windows (≥ 29 líneas cada una). Son **obligatorias**: el Mac las baja solas 2 min después de arrancar el servicio (`_karaoke_obligatorias_loop`) o a mano con `sistema/karaoke-obligatorias.py`. El catálogo queda en 14 géneros.

### Arreglo de paso: música de fondo en páginas de 5
- Preguntas, Sopa y Tertulia tenían solo 2 páginas de música («musica1» con 5 y «musica2» con el resto): desde que hay 12 géneros la segunda pasaba de 6 botones y el celular solo muestra 6, así que Cumbias, Pop y En inglés no se podían elegir. Ahora las páginas son `musica1`, `musica2`, `musica3`… de 5 géneros (y el Impostor ya nace así). Prueba nueva en `preguntas.test.mjs` con 15 géneros.

### Pruebas y despliegue
- Locales: `python pruebas/correr.py` → servidor y 539 pruebas de juegos, todo OK. Revisado con Edge sin pantalla (servidor local de la carpeta): menú, ver la palabra, pistas con 6 y 12, votación, revelación (barras y carta lado a lado) y resultado.
- **Falta:** desplegar (el 2026-11-21 el Mac no respondía ni en la casa ni por Tailscale): `.\deploy.ps1` (cambia `server.py`: reinicia el servicio y a los 2 min empieza a bajar las 36 canciones nuevas, una por una). Después, jugarlo con celulares de verdad y revisar que Montaner y el rap de Medellín queden «✓ lista» en el Karaoke.

---

## 19. Versión completa recuperada, Sala Online aparte y sin juegos de 1 jugador (2026-11-29)

- **Lo de Antigravity** (commit `d358320`, 2026-11-28, «Panas Arcade Hub»): reemplazó `server.py`, `index.html`, `mando.html`, `shooter4p.html` y este `CLAUDE.md` por versiones recortadas para jugar por internet (se perdían Guardián, Karaoke, juegos propios, HTTPS 19443, etc.). **Nunca llegó al Mac.** Por pedido del usuario se recuperó la versión completa (la de `60fa59c`); la de Antigravity quedó entera en la rama `antigravity-panas-online`.
- **Sala Online (lo que se conservó de Antigravity):** `online.html` + `panas_net.js` (shooter, tanques, bombas e impostor entre casas; se sincroniza por MQTT público `broker.emqx.io`/`test.mosquitto.org`, no necesita el servidor del Mac). La sirve `online_server.py` (puerto 19871, o `PORT`), que **solo** entrega esos dos archivos y `/api/status` con el enlace público: nunca exponer por túnel el `server.py` del Mac (inyecta teclas en X11). `Iniciar_Servidor_Panas.bat` → `start_online.py` lo arranca en Windows con un túnel `cloudflared.exe` (no está en git) y copia el enlace `…trycloudflare.com/online.html`. `Dockerfile`/`render.yaml` también corren `online_server.py`. Se quitaron de `online.html` los botones «Modo 2-4J» y «Lobby» (iban a la versión recortada del shooter y del hub).
- **Quitados los juegos de 1 jugador** (pedido: «quita los juegos de uno solo»): Krunker, Deadshot, Shell Shockers, Smash Karts, HaxBall y TETR.IO (filas «Shooters online» y «Arcade online»). Fuera del hub, de `APPS`/`APP_PROFILES`/`WINDOW_RULES` del servidor, de los nombres del mando, sus carátulas y los accesos del Escritorio que hace `setup_entertainment.sh`. Se quedan los que admiten 1 pero se juegan entre varios (Ajedrez, Frozen Bubble, Preguntas, Fiesta…). Los perfiles `fps1p`/`arcade1p` siguen en el código, sin juegos.
- **Desplegado** el 2026-11-29 (también lo de la sección 18, que no había llegado al Mac); borrados en el Mac los accesos `~/Escritorio/3 - Juegos Multijugador/0[1-6]-*.desktop` y las 5 carátulas.
- **YouTube y Spotify en pantalla negra:** las actualizaciones automáticas corren ~20 min después de prender el Mac y actualizan Brave con el menú abierto (visto en vivo: 1.99.55 → 1.100.59 a las 17:24). El Brave viejo ya no abre bien ventanas nuevas: la de YouTube Music no salió y el menú se cerró solo. El guardián solo reiniciaba Brave tras una actualización con el menú en reposo (10 min sin uso). Ahora `/api/launch` mira `brave_desactualizado()` antes de abrir cualquier app de Brave y, si hace falta, reinicia Brave (vuelve el menú) y luego abre la app (~3 s más). Pruebas en `servidor_unit.py`. Sin actualización de por medio, YouTube (con video y sonido), Spotify y YouTube Music abrieron bien.

---

## 20. Batalla de pasatiempos, Mac caliente y conexión en el parque (2026-11-29)

Pedido del usuario: «A la Batalla de Sopas de letras súmale batalla de Sudoku, Crucigramas y muchos más juegos de ese tipo para jugar en familia»; revisar por qué el Mac llegó a 87 °C; otra forma de conectar los celulares cuando no hay internet estable (parque, calle).

### `pasatiempos.html` (id `pasatiempos`, perfil `custom`, juego de familia: hasta 12 celulares)
- Tarjeta en «🌻 Para jugar sin prisa», junto a la Sopa (sala de 12). Menú con 5 juegos propios + «Sopa de letras» (la abre con `/api/launch {"id":"sopa"}`, tecla S).
- **🔢 Sudoku**: 4×4, 6×6 o 9×9 (solución al azar y se quitan números mientras la solución siga siendo única; 9×9 en ~3 ms). Cada casilla es de quien ponga primero el número bueno (+10, +20 por fila/columna/cuadro completo); equivocarse: −5 y 3 s quieto (en «Todos juntos» no resta y son 1,5 s). Interfaz nueva `sudoku` en el mando (casilla + teclado de números).
- **✏️ Crucigrama**: 174 palabras colombianas con pista en 8 temas (`TEMAS_PALABRAS`), 6/8/10 palabras en máx. 11×11 o 13×13, numeración normal. Se toca una pista o una casilla y se escribe (`cruci` → `{kind:"pick"}` + `{kind:"text"}`); vale cualquier palabra que falte aunque no sea la elegida; las que quedan completas por los cruces se resuelven solas. **Las letras que faltan no viajan al celular.**
- **🟩 Palabra secreta** (estilo Wordle, en batalla): 4/5/6 letras, 7/6/6 intentos; en la pantalla solo los colores de cada uno, las letras en el celular (`text` con `lines`). Puntos por intentos sobrantes, +20 al primero. Se acaba cuando todos terminan o a los 4 min.
- **🛑 ¡Stop!**: letra al azar (sin repetir en la partida), 4/6/8 categorías de 16; se escribe una por una en el celular (⬅️ ➡️ para moverse). STOP solo con todo lleno; los demás tienen 10 s. Puntos: sola en su categoría 20, distinta 10, repetida 5, mal o vacía 0 (debe empezar por la letra). Sin votos para anular (pendiente si hace falta).
- **🔀 Letras revueltas**: 6/10/15 palabras del mismo banco; la pista a los 20 s (en fácil desde el principio), la primera letra a los 35 s, se destapa a los 60 s. El primero que la escribe gana 10 por letra (−20 si ya salió la primera letra).
- Opciones: nivel, modo (solo Sudoku y Crucigrama), largo de la partida, ayuditas (Sudoku y Crucigrama: tras 60/45 s sin aciertos se destapa una casilla), voz, música. Pausa con «Ver la respuesta» (cierra la ronda) y «Terminar».
- Mando: interfaces `sudoku` y `cruci`, y `text` con `lines` (documentado en `docs/protocolo-juegos.md`). `herramientas/prueba_mando.html?ui=sudoku|cruci|secreta|stop` muestra el mando con esas pantallas sin juego ni celular (servir la carpeta con `python -m http.server`).
- Demo: `pasatiempos.html?demo=5&juego=cruci&nivel=medio&empezar=1&semilla=3`. Pruebas: `pruebas/pasatiempos.test.mjs` (24: bancos, sudoku único en 3 niveles, crucigramas bien armados en 60 tableros, colores con letras repetidas, puntos del Stop, flujo de las revueltas, menú, pausa, 12 jugadores) y `servidor_unit.py`. Revisado con Edge sin pantalla (todas las vistas).

### Mac a 87 °C
- Causa: después del despliegue el Karaoke bajó las 36 canciones obligatorias seguidas (yt-dlp + Node a ~120 % de CPU) mientras cargaba la batería. Ventilador a 5500 rpm (mbpfan funciona). Media hora después: 63 °C a 3100 rpm.
- Ahora `esperar_mac_fresco()`: antes de cada canción de fondo, si la CPU pasa de 78 °C espera (máx. 15 min). Pruebas en `servidor_unit.py`.

### Conexión sin internet (parque)
- La tarjeta del Mac (BCM4360, driver `wl`) **no puede crear su propia red** (`iw list`: solo IBSS y managed; NetworkManager: AP = no). Hoy los celulares se unen al punto de acceso de un celular. Opciones dadas: A) adaptador Wi-Fi USB con modo AP (MT7612U / MT7921AU) + respuestas locales a las pruebas de conexión de Android/iPhone; B) guía para apagar los datos móviles; C) router de viaje. **El usuario decidió dejarlo como está por ahora.**

### Despliegue
- **Desplegado el 2026-11-29 a las 19:07** con `.\deploy.ps1` (el servicio respondió; `pasatiempos.html` da 200). Falta jugarlo con celulares de verdad.
