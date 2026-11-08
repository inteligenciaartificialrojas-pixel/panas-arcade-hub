#!/bin/sh
# Se ejecuta al iniciar el escritorio XFCE (autostart: ~/.config/autostart/centro-multimedia.desktop).
# 1. Pasa al servicio las variables reales de la sesión gráfica (pantalla, cookie X11, escritorio).
# 2. Reinicia el servidor para que conecte con X11 ya con el escritorio listo.
# 3. Espera a que responda y abre la interfaz del Centro Multimedia.

systemctl --user import-environment DISPLAY XAUTHORITY XDG_CURRENT_DESKTOP XDG_SESSION_TYPE XDG_SESSION_DESKTOP DESKTOP_SESSION
systemctl --user restart centro-multimedia.service

i=0
while [ "$i" -lt 40 ]; do
    curl -fs -o /dev/null http://127.0.0.1:19870/api/status && break
    sleep 0.5
    i=$((i + 1))
done

exec brave-browser --app=http://127.0.0.1:19870 --start-maximized
