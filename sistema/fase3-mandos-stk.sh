#!/bin/bash
# Fase 3 (C1, C2): instala SuperTuxKart y python3-evdev, y deja que el servidor del hub cree
# 4 mandos virtuales tipo Xbox (/dev/uinput) para el usuario con sesión activa en el Mac.
# Se ejecuta en una ventana en la pantalla del Mac (pide la contraseña una vez).
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/fase3-mandos-stk.sh
# Registro: /home/a3n/.local/share/centro-multimedia/sistema/fase3-mandos-stk.log

LOG="$HOME/.local/share/centro-multimedia/sistema/fase3-mandos-stk.log"
exec > >(tee -a "$LOG") 2>&1

echo "=== Centro Multimedia: Fase 3 ($(date '+%F %T')) ==="
echo "Escribe la contrasena de a3n y pulsa Enter (no se ven los caracteres)."
echo
sudo -v || { echo "ERROR: sin permiso de administrador."; sleep 30; exit 1; }
( while true; do sudo -n true; sleep 50; done ) 2>/dev/null &
KEEPALIVE=$!
trap 'kill $KEEPALIVE 2>/dev/null' EXIT

APT=(sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get -y -o DPkg::Lock::Timeout=3600
     -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

echo "--- [1/3] Instalando SuperTuxKart y python3-evdev (SuperTuxKart pesa unos 700 MB) ---"
sudo apt-get -o DPkg::Lock::Timeout=3600 update
"${APT[@]}" install supertuxkart python3-evdev
echo "RESULTADO_INSTALL=$?"

echo
echo "--- [2/3] Mandos virtuales: acceso a /dev/uinput para el usuario de la sesion activa ---"
# TAG+="uaccess": systemd-logind da permiso solo al usuario sentado frente al Mac (a3n con inicio automatico).
printf '%s\n' '# Centro Multimedia: el servidor del hub crea 4 mandos virtuales tipo Xbox' \
  'KERNEL=="uinput", SUBSYSTEM=="misc", TAG+="uaccess", OPTIONS+="static_node=uinput"' \
  | sudo tee /etc/udev/rules.d/60-centro-multimedia-uinput.rules >/dev/null
echo uinput | sudo tee /etc/modules-load.d/centro-multimedia-uinput.conf >/dev/null
sudo modprobe uinput
sudo udevadm control --reload-rules
sudo udevadm trigger --action=add --subsystem-match=misc --sysname-match=uinput
sleep 1

echo
echo "--- [3/3] Comprobaciones ---"
ls -l /dev/uinput
getfacl -p /dev/uinput 2>/dev/null | grep -E "user:|group:"
dpkg-query -W -f='${Package} ${Version}\n' supertuxkart python3-evdev 2>/dev/null
python3 -c "import evdev; print('python3-evdev OK')"
echo
echo "LISTO: Fase 3 instalada ($(date '+%T')). Esta ventana se cierra en 2 minutos."
sleep 120
