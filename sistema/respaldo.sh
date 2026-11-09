#!/usr/bin/env bash
# Respaldo de la configuración del Centro Multimedia en el Mac (J5). No necesita contraseña.
# Crea /tmp/cm-respaldo-<fecha>.tar.gz e imprime su ruta en la última línea.
# NO incluye secretos: PIN de los mandos, llave HTTPS, llaveros, ~/.ssh ni el perfil de Brave (contraseñas y cookies).
# Uso directo en el Mac:  bash ~/.local/share/centro-multimedia/sistema/respaldo.sh
# Desde Windows:          python herramientas/respaldo_mac.py   (lo trae a Documentos\Centro-Multimedia-Respaldos)
set -u
STAMP=$(date +%Y%m%d-%H%M)
OUT=/tmp/cm-respaldo-$STAMP.tar.gz
INFO=$(mktemp -d)
H=home/a3n

# Inventario (lo que no son archivos)
{
    echo "Respaldo del Centro Multimedia · $(date '+%F %T') · $(hostname)"
    echo "Kernel: $(uname -r)"
    echo "Zorin: $(lsb_release -ds 2>/dev/null)"
    echo "Brave: $(brave-browser --version 2>/dev/null)"
} > "$INFO/LEEME.txt"
apt-mark showmanual > "$INFO/paquetes-manuales.txt" 2>/dev/null
flatpak list --app --columns=application,version > "$INFO/flatpaks.txt" 2>/dev/null
crontab -l > "$INFO/crontab.txt" 2>/dev/null
systemctl --user list-unit-files --state=enabled --no-legend > "$INFO/servicios-usuario.txt" 2>/dev/null
xfconf-query -c xfce4-power-manager -lv > "$INFO/xfce-energia.txt" 2>/dev/null
xfconf-query -c xfce4-screensaver -lv > "$INFO/xfce-protector.txt" 2>/dev/null

PATHS=(
    # Centro Multimedia (código, scripts de sistema, recursos)
    "$H/.local/share/centro-multimedia"
    "$H/.config/systemd/user/centro-multimedia.service"
    "$H/.config/autostart"
    "$H/.config/centro-multimedia/enlaces.json"
    "$H/.config/centro-multimedia/mpv-input.conf"
    # Juegos
    "$H/.local/opt/spearmint/run_openarena_4p.sh"
    "$H/.local/opt/spearmint/baseoa/autoexec.cfg"
    "$H/.local/opt/spearmint/settings/baseoa/config.cfg"
    "$H/.local/opt/bombsquad/run_bombsquad.sh"
    "$H/.config/supertuxkart/config-0.10/config.xml"
    "$H/.config/supertuxkart/config-0.10/input.xml"
    "$H/.config/supertuxkart/config-0.10/players.xml"
    "$H/.hedgewars/settings.ini"
    "$H/.hedgewars/Teams"
    "$H/.armagetronad/var/user.cfg"
    "$H/.frozen-bubble/rc"
    # Escritorio, dock, iconos, gestos, video
    "$H/.config/xfce4"
    "$H/.config/touchegg/touchegg.conf"
    "$H/.local/share/icons/hicolor/scalable/apps"
    "$H/Escritorio"
    "$H/.local/bin/bajar-video"
    "$H/.config/yt-dlp/config"
    "$H/.config/mpv"
    "$H/Vídeos/TV_Abierta_Colombia.m3u"
    "$H/Vídeos/TV_Abierta_Espanol.m3u"
    # Sistema (solo lo que se puede leer sin contraseña)
    etc/lightdm/lightdm.conf.d/50-autologin-a3n.conf
    etc/sysctl.d/99-zram-macbook.conf
    etc/default/zramswap
    etc/NetworkManager/conf.d/default-wifi-powersave-on.conf
    etc/tlp.d/99-macbook-wifi.conf
    etc/udev/rules.d/60-centro-multimedia-uinput.rules
    etc/modules-load.d/centro-multimedia-uinput.conf
    etc/ssh/sshd_config.d/10-centro-multimedia.conf
    etc/apt/apt.conf.d/52centro-multimedia-brave
    etc/default/grub
    etc/mbpfan.conf
    etc/environment
)
EXISTING=()
for p in "${PATHS[@]}"; do [ -e "/$p" ] && EXISTING+=("$p"); done

tar czf "$OUT" \
    --exclude='*/__pycache__' --exclude='*.bak-*' --exclude='*.log' \
    --exclude="$H/.config/centro-multimedia/pin" --exclude="$H/.config/centro-multimedia/tls" \
    -C / "${EXISTING[@]}" \
    -C "$INFO" . 2>/dev/null
rm -rf "$INFO"
echo "$OUT"
