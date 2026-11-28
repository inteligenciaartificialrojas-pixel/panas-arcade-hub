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
```powershell
# 1. Subir archivos modificados al MacBook (usa 192.168.0.183 en casa o 100.69.185.95 por Tailscale)
scp -i C:\Users\USER\.ssh\macbook_zorin_ed25519 server.py index.html mando.html shooter4p.html a3n@192.168.0.183:/home/a3n/.local/share/centro-multimedia/

# 2. Limpiar saltos de línea CRLF y reiniciar el servicio en el Mac
ssh -i C:\Users\USER\.ssh\macbook_zorin_ed25519 a3n@192.168.0.183 "cd ~/.local/share/centro-multimedia && sed -i 's/\r$//' *.py *.html && systemctl --user restart centro-multimedia.service"
```

### Si ejecutas Claude Code directamente dentro del MacBook Air:
```bash
cd ~/.local/share/centro-multimedia
# Después de editar cualquier archivo:
systemctl --user restart centro-multimedia.service
```
