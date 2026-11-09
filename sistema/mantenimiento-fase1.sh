#!/bin/bash
# Mantenimiento Fase 1 (A1, A2, A4): actualizaciones de seguridad, Brave, firewall y SSH solo con llave.
# Se ejecuta en una ventana en la pantalla del Mac para que el usuario escriba su contraseña UNA vez.
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/mantenimiento-fase1.sh
# Registro: /home/a3n/.local/share/centro-multimedia/sistema/mantenimiento-fase1.log

LOG="$HOME/.local/share/centro-multimedia/sistema/mantenimiento-fase1.log"
exec > >(tee -a "$LOG") 2>&1

echo "=== Centro Multimedia: mantenimiento Fase 1 ($(date '+%F %T')) ==="
echo "Escribe la contrasena de a3n y pulsa Enter (no se ven los caracteres)."
echo
sudo -v || { echo "ERROR: no se pudo obtener permiso de administrador."; sleep 30; exit 1; }
# Mantener vivo el permiso de sudo mientras dura la actualizacion
( while true; do sudo -n true; sleep 50; done ) 2>/dev/null &
KEEPALIVE=$!
trap 'kill $KEEPALIVE 2>/dev/null' EXIT

# Lock::Timeout: si la actualizacion automatica de Ubuntu esta trabajando, esperar hasta 1 hora
APT=(sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get -y -o DPkg::Lock::Timeout=3600
     -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

echo
echo "--- [1/4] Actualizando el sistema (puede tardar 10-30 minutos) ---"
if pgrep -x unattended-upgr >/dev/null || pgrep -f /usr/bin/unattended-upgrade >/dev/null; then
    echo "La actualizacion automatica de Ubuntu esta trabajando; se espera a que termine..."
fi
sudo apt-get -o DPkg::Lock::Timeout=3600 update
"${APT[@]}" full-upgrade
echo "RESULTADO_FULL_UPGRADE=$?"
"${APT[@]}" install xdotool wmctrl
echo "RESULTADO_INSTALL=$?"

# "solo-paquetes": la segunda pasada no vuelve a tocar firewall ni SSH
if [ "$1" = "solo-paquetes" ]; then
    echo
    echo "Brave: $(dpkg-query -W -f='${Version}' brave-browser)"
    echo "Actualizaciones pendientes: $(apt list --upgradable 2>/dev/null | tail -n +2 | wc -l)"
    dkms status
    echo
    echo "LISTO: mantenimiento terminado ($(date '+%T')). Esta ventana se cierra en 2 minutos."
    sleep 120
    exit 0
fi

echo
echo "--- [2/4] Firewall (ufw) ---"
sudo ufw --force reset >/dev/null
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow in on tailscale0 comment 'Tailscale'
sudo ufw allow 41641/udp comment 'Tailscale conexion directa'
for NET in 192.168.0.0/16 10.0.0.0/8 172.16.0.0/12; do
    sudo ufw allow from "$NET" to any port 19870 proto tcp comment 'Hub y mandos (con PIN)'
    sudo ufw allow from "$NET" to any port 53317 comment 'LocalSend'
    sudo ufw allow from "$NET" to any port 43210 proto udp comment 'BombSquad'
    sudo ufw allow from "$NET" to any port 5353 proto udp comment 'mDNS'
done
sudo ufw allow from 192.168.0.0/24 to any port 22 proto tcp comment 'SSH desde la red de casa'
sudo ufw --force enable
sudo ufw status verbose

echo
echo "--- [3/4] SSH solo con llave (sin contrasena) ---"
printf '# Centro Multimedia: entrar por SSH solo con llave\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n' \
    | sudo tee /etc/ssh/sshd_config.d/10-centro-multimedia.conf >/dev/null
if sudo sshd -t; then
    sudo systemctl reload ssh 2>/dev/null || sudo systemctl restart ssh
    sudo sshd -T | grep -iE '^(passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication)'
else
    echo "ERROR: la configuracion de SSH no es valida; se deshace el cambio."
    sudo rm -f /etc/ssh/sshd_config.d/10-centro-multimedia.conf
fi

echo
echo "--- [4/4] Comprobaciones ---"
echo "Brave: $(dpkg-query -W -f='${Version}' brave-browser)"
echo "Actualizaciones pendientes: $(apt list --upgradable 2>/dev/null | tail -n +2 | wc -l)"
dkms status
sudo unattended-upgrade --dry-run 2>&1 | tail -5
echo
echo "LISTO: mantenimiento terminado ($(date '+%T')). Esta ventana se cierra en 2 minutos."
sleep 120
