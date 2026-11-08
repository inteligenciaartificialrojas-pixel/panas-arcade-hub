#!/bin/sh
# Activa el inicio de sesión automático de a3n (pide la contraseña una vez) y reinicia el Mac.
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/activar-autologin.sh
CONF="$HOME/.local/share/centro-multimedia/sistema/50-autologin-a3n.conf"

echo "=== Centro Multimedia: activar inicio de sesion automatico ==="
echo "Escribe la contrasena de a3n y pulsa Enter (no se ven los caracteres)."
echo
if sudo install -m 644 "$CONF" /etc/lightdm/lightdm.conf.d/50-autologin-a3n.conf; then
    echo
    echo "LISTO: inicio automatico activado. El Mac se reinicia en 5 segundos..."
    sleep 5
    sudo reboot
else
    echo
    echo "No se pudo activar. Esta ventana se cierra en 30 segundos."
    sleep 30
fi
