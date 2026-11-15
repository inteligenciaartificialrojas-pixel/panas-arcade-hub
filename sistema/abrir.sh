#!/bin/sh
# Abre el Centro Multimedia desde el ícono del escritorio o del menú de aplicaciones.
# En el Mac va en ~/.local/share/centro-multimedia/abrir.sh (junto a session-start.sh).
#  - Si se cerró con el botón «Cerrar el Centro Multimedia» (servidor detenido), lo arranca de nuevo.
#  - Si el menú ya está abierto, solo lo trae al frente (no abre una segunda ventana).

# Marca de «cerrado a propósito»: mientras exista, el guardián del servidor no reabre el menú
rm -f "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/centro-multimedia-cerrado"

systemctl --user import-environment DISPLAY XAUTHORITY XDG_CURRENT_DESKTOP XDG_SESSION_TYPE XDG_SESSION_DESKTOP DESKTOP_SESSION
systemctl --user is-active --quiet centro-multimedia.service || systemctl --user start centro-multimedia.service

i=0
while [ "$i" -lt 40 ]; do
    curl -fs -o /dev/null http://127.0.0.1:19870/api/status && break
    sleep 0.5
    i=$((i + 1))
done

# ¿Ya hay una ventana del menú? Su clase es «127.0.0.1.Brave-browser»
# (las de los juegos propios son «127.0.0.1__juego.html.Brave-browser»)
if command -v wmctrl >/dev/null 2>&1 && wmctrl -lx 2>/dev/null | grep -q ' 127\.0\.0\.1\.Brave-browser '; then
    wmctrl -x -a 127.0.0.1.Brave-browser
    exit 0
fi

exec brave-browser --autoplay-policy=no-user-gesture-required --app=http://127.0.0.1:19870 --start-maximized
