#!/usr/bin/env bash
set -e

export DISPLAY=:0
export DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus"

HUB_DIR="$HOME/.local/share/centro-multimedia"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
APP_DIR="$HOME/.local/share/applications"
DESK_DIR="$HOME/Escritorio"
[ -d "$DESK_DIR" ] || DESK_DIR="$HOME/Desktop"

mkdir -p "$HUB_DIR" "$ICON_DIR" "$APP_DIR" "$HOME/.config/systemd/user"

echo "=== [1/6] Creating custom vivid SVG icons ==="
cat > "$ICON_DIR/centro-multimedia.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#9333ea"/></linearGradient></defs>
  <rect width="116" height="116" x="6" y="6" rx="28" fill="url(#g)"/>
  <rect width="84" height="54" x="22" y="28" rx="10" fill="none" stroke="#fff" stroke-width="7"/>
  <polygon points="56,44 56,66 76,55" fill="#fff"/>
  <rect width="44" height="7" x="42" y="92" rx="3.5" fill="#fff"/>
</svg>
EOF

cat > "$ICON_DIR/stremio-custom.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs>
  <rect width="116" height="116" x="6" y="6" rx="28" fill="url(#s)"/>
  <polygon points="64,22 106,64 64,106 22,64" fill="rgba(255,255,255,0.2)"/>
  <polygon points="53,44 53,84 86,64" fill="#fff"/>
</svg>
EOF

cat > "$ICON_DIR/spotify-custom.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <circle cx="64" cy="64" r="58" fill="#1db954"/>
  <path d="M36 50c22-6 42-4 58 6M40 67c18-5 34-3 48 5M44 83c14-4 27-2 38 4" fill="none" stroke="#090d10" stroke-width="8" stroke-linecap="round"/>
</svg>
EOF

cat > "$ICON_DIR/ytmusic-custom.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <circle cx="64" cy="64" r="58" fill="#ff0033"/>
  <circle cx="64" cy="64" r="34" fill="none" stroke="#fff" stroke-width="5"/>
  <polygon points="55,47 55,81 83,64" fill="#fff"/>
</svg>
EOF

cat > "$ICON_DIR/ytcinema-custom.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="116" height="84" x="6" y="22" rx="22" fill="#e11d48"/>
  <polygon points="52,44 52,84 86,64" fill="#fff"/>
</svg>
EOF

cat > "$ICON_DIR/arcade-sala.svg" << 'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#ef4444"/></linearGradient></defs>
  <rect width="116" height="116" x="6" y="6" rx="28" fill="url(#a)"/>
  <path d="M32 52h64c8 0 14 8 12 18l-4 20c-2 7-9 10-15 5l-11-11H50L39 95c-6 5-13 2-15-5l-4-20c-2-10 4-18 12-18z" fill="#fff"/>
  <path d="M46 61v14M39 68h14" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>
  <circle cx="82" cy="64" r="4" fill="#ef4444"/>
  <circle cx="91" cy="72" r="4" fill="#ef4444"/>
</svg>
EOF

gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true

echo "=== [2/6] Configuring Centro Multimedia background micro-server ==="
chmod +x "$HUB_DIR/server.py"
cat > "$HOME/.config/systemd/user/centro-multimedia.service" << EOF
[Unit]
Description=Centro Multimedia Local Hub Server
After=default.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 $HUB_DIR/server.py
Restart=always
RestartSec=2

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now centro-multimedia.service
systemctl --user restart centro-multimedia.service

echo "=== [3/6] Creating Entertainment App Launchers ==="
cat > "$APP_DIR/centro-multimedia.desktop" << EOF
[Desktop Entry]
Name=Centro Multimedia
Comment=Consola de Cine, TV, Música y Juegos Multijugador
Exec=brave-browser --app=http://127.0.0.1:19870 --start-maximized
Icon=$ICON_DIR/centro-multimedia.svg
Terminal=false
Type=Application
Categories=AudioVideo;Game;Video;
EOF

cat > "$APP_DIR/stremio-app.desktop" << EOF
[Desktop Entry]
Name=Stremio
Comment=Series, Películas y Catálogo en Streaming
Exec=sh -c '(pgrep -f stremio-service >/dev/null || nohup stremio-service >/dev/null 2>&1 &); exec brave-browser --app=https://web.stremio.com'
Icon=$ICON_DIR/stremio-custom.svg
Terminal=false
Type=Application
Categories=AudioVideo;Video;Player;TV;
EOF

cat > "$APP_DIR/spotify-web.desktop" << EOF
[Desktop Entry]
Name=Spotify
Comment=Música y Podcasts con soporte de teclas multimedia
Exec=brave-browser --app=https://open.spotify.com
Icon=$ICON_DIR/spotify-custom.svg
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
EOF

cat > "$APP_DIR/ytmusic-web.desktop" << EOF
[Desktop Entry]
Name=YouTube Music (Sin Anuncios)
Comment=Música continua sin publicidad
Exec=brave-browser --app=https://music.youtube.com
Icon=$ICON_DIR/ytmusic-custom.svg
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
EOF

cat > "$APP_DIR/ytcinema-web.desktop" << EOF
[Desktop Entry]
Name=YouTube Modo Cine
Comment=YouTube limpio sin anuncios publicitarios
Exec=brave-browser --app=https://www.youtube.com
Icon=$ICON_DIR/ytcinema-custom.svg
Terminal=false
Type=Application
Categories=AudioVideo;Video;TV;
EOF

cat > "$APP_DIR/plutotv-web.desktop" << 'EOF'
[Desktop Entry]
Name=Pluto TV Gratis
Comment=Más de 100 canales en vivo y películas gratis en español
Exec=brave-browser --app=https://pluto.tv
Icon=video-television
Terminal=false
Type=Application
Categories=AudioVideo;Video;TV;
EOF

cat > "$APP_DIR/vix-web.desktop" << 'EOF'
[Desktop Entry]
Name=ViX Gratis
Comment=Películas, series, novelas y deportes gratis en español
Exec=brave-browser --app=https://vix.com
Icon=multimedia-video-player
Terminal=false
Type=Application
Categories=AudioVideo;Video;TV;
EOF

chmod +x "$APP_DIR"/*.desktop
update-desktop-database "$APP_DIR" 2>/dev/null || true

echo "=== [4/6] Organizing Clean Themed Entertainment Folders on Desktop ==="
rm -f "$DESK_DIR/iptvnator.desktop" "$DESK_DIR/stremio-app.desktop"

DIR_TV="$DESK_DIR/1 - Cine y TV"
DIR_MUS="$DESK_DIR/2 - Musica"
DIR_GAM="$DESK_DIR/3 - Juegos Multijugador"
DIR_DEV="$DESK_DIR/4 - Viajes y Codigo"

mkdir -p "$DIR_TV" "$DIR_MUS" "$DIR_GAM" "$DIR_DEV"

# Main Hub shortcut right on Desktop
cp -f "$APP_DIR/centro-multimedia.desktop" "$DESK_DIR/"
chmod +x "$DESK_DIR/centro-multimedia.desktop"
gio set "$DESK_DIR/centro-multimedia.desktop" metadata::trusted true 2>/dev/null || true

# 1 - Cine y TV
cp -f "$APP_DIR/stremio-app.desktop" "$DIR_TV/"
cp -f "$APP_DIR/iptvnator.desktop" "$DIR_TV/"
cp -f "$APP_DIR/ytcinema-web.desktop" "$DIR_TV/"
cp -f "$APP_DIR/plutotv-web.desktop" "$DIR_TV/"
cp -f "$APP_DIR/vix-web.desktop" "$DIR_TV/"
ln -sfn "$HOME/Vídeos" "$DIR_TV/Videos Descargados (Avion)"
chmod +x "$DIR_TV"/*.desktop

# 2 - Musica
cp -f "$APP_DIR/spotify-web.desktop" "$DIR_MUS/"
cp -f "$APP_DIR/ytmusic-web.desktop" "$DIR_MUS/"
ln -sfn "$HOME/Música" "$DIR_MUS/Mi Carpeta de Musica"
chmod +x "$DIR_MUS"/*.desktop

# 3 - Juegos Multijugador (12 curated games)
make_game() {
  local fname="$1"
  local title="$2"
  local url="$3"
  cat > "$DIR_GAM/$fname.desktop" << GEOF
[Desktop Entry]
Name=$title
Exec=brave-browser --app=$url
Icon=$ICON_DIR/arcade-sala.svg
Terminal=false
Type=Application
Categories=Game;
GEOF
  chmod +x "$DIR_GAM/$fname.desktop"
}

make_game "01-Smash-Karts" "Smash Karts 3D (Carreras)" "https://smashkarts.io"
make_game "02-Krunker" "Krunker.io (FPS 60fps)" "https://krunker.io"
make_game "03-Deadshot" "Deadshot.io (Shooter)" "https://deadshot.io"
make_game "04-Shell-Shockers" "Shell Shockers (FPS Equipos)" "https://shellshock.io"
make_game "05-HaxBall" "HaxBall (Futbol con Amigos)" "https://www.haxball.com/play"
make_game "06-TETRIO" "TETR.IO (Tetris Versus)" "https://tetr.io"
make_game "07-Colonist" "Colonist.io (Catan Online)" "https://colonist.io"
make_game "08-Lichess" "Lichess (Ajedrez Online)" "https://lichess.org"
make_game "09-Gartic-Phone" "Gartic Phone (Fiesta Dibujos)" "https://garticphone.com/es"
make_game "10-Skribbl" "Skribbl.io (Adivina el Dibujo)" "https://skribbl.io"
make_game "11-CrazyGames" "CrazyGames (+500 Multijugador)" "https://www.crazygames.com/t/multiplayer"
make_game "12-Poki" "Poki (2 Jugadores y Arcade)" "https://poki.com/es/multijugador"

# 4 - Viajes y Codigo
[ -f /usr/share/applications/code.desktop ] && cp -f /usr/share/applications/code.desktop "$DIR_DEV/"
[ -f /usr/share/applications/geany.desktop ] && cp -f /usr/share/applications/geany.desktop "$DIR_DEV/"
[ -f /usr/share/applications/localsend_app.desktop ] && cp -f /usr/share/applications/localsend_app.desktop "$DIR_DEV/"
[ -f /usr/share/applications/xfce4-terminal.desktop ] && cp -f /usr/share/applications/xfce4-terminal.desktop "$DIR_DEV/"
chmod +x "$DIR_DEV"/*.desktop 2>/dev/null || true
ln -sfn "$HOME/Proyectos" "$DIR_DEV/Mis Proyectos Python"
ln -sfn "$HOME/Guia_Rapida_MacBook.md" "$DIR_DEV/Guia Rapida MacBook.md"

# Set custom folder icons
gio set "$DIR_TV" metadata::custom-icon-name "folder-videos" 2>/dev/null || true
gio set "$DIR_MUS" metadata::custom-icon-name "folder-music" 2>/dev/null || true
gio set "$DIR_GAM" metadata::custom-icon-name "folder-games" 2>/dev/null || true
gio set "$DIR_DEV" metadata::custom-icon-name "folder-development" 2>/dev/null || true

for f in "$DIR_TV"/*.desktop "$DIR_MUS"/*.desktop "$DIR_GAM"/*.desktop "$DIR_DEV"/*.desktop; do
  [ -f "$f" ] && gio set "$f" metadata::trusted true 2>/dev/null || true
done

echo "=== [5/6] Applying Zorin Dark Cinema Theme, Starry Wallpaper & Centered Dock ==="
xfconf-query -c xsettings -p /Net/ThemeName -s "ZorinBlue-Dark"
xfconf-query -c xsettings -p /Net/IconThemeName -s "ZorinBlue-Dark"
xfconf-query -c xfwm4 -p /general/theme -s "ZorinBlue-Dark"

WALL="/usr/share/backgrounds/Night-Desert-by-Daniel-Olah.jpg"
[ -f "$WALL" ] || WALL="/usr/share/backgrounds/Zorin-Dark.jpg"
for prop in $(xfconf-query -c xfce4-desktop -l | grep -E 'last-image$|image-path$'); do
  xfconf-query -c xfce4-desktop -p "$prop" -s "$WALL" 2>/dev/null || true
done
xfconf-query -c xfce4-desktop -p /desktop-icons/icon-size -s 72 2>/dev/null || true

# Center and enlarge bottom Dock
xfconf-query -c xfce4-panel -p /panels/panel-0/size -s 48
xfconf-query -c xfce4-panel -p /panels/panel-0/icon-size -s 32
xfconf-query -c xfce4-panel -p /plugins/plugin-2/expand -s true
xfconf-query -c xfce4-panel -p /plugins/plugin-4/expand -s true

xfce4-panel --quit 2>/dev/null || true
sleep 1

cat > "$HOME/.config/xfce4/panel/docklike-3.rc" << 'DEOF'
[user]
showPreviews=true
indicatorStyle=3
inactiveIndicatorStyle=4
indicatorColorFromTheme=true
keyComboActive=true
middleButtonBehavior=1
pinned=centro-multimedia;stremio-app;iptvnator;spotify-web;ytmusic-web;ytcinema-web;localsend_app;brave-browser;thunar;
DEOF

nohup xfce4-panel >/dev/null 2>&1 &
xfdesktop --reload >/dev/null 2>&1 || true

echo "=== [6/6] Launching Centro Multimedia on screen so the user sees it live! ==="
nohup brave-browser --app=http://127.0.0.1:19870 --start-maximized >/dev/null 2>&1 &
sleep 1
echo "ALL_ENTERTAINMENT_READY"

