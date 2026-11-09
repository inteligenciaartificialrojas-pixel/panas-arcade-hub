#!/bin/bash
# Arregla el arranque colgado en la pantalla de carga (plymouth 24.004.60-1ubuntu7.2 con el kernel 7.0).
# Síntoma: LightDM se queda en "plymouth quit", se agota el tiempo y el escritorio nunca abre.
# 1) Desactiva plymouth en el arranque (plymouth.enable=0 en GRUB) para que no vuelva a pasar.
# 2) Cierra el plymouthd colgado y reinicia LightDM para que entre ya al hub.
# Para deshacer: sudo cp /etc/default/grub.bak-20261108 /etc/default/grub && sudo update-grub
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/arreglar-arranque.sh

LOG="$HOME/.local/share/centro-multimedia/sistema/arreglar-arranque.log"
exec > >(tee -a "$LOG") 2>&1
echo "=== Arreglar arranque ($(date '+%F %T')) ==="
sudo -v || { echo "ERROR: sin permiso de administrador."; exit 1; }

sudo cp -n /etc/default/grub /etc/default/grub.bak-20261108
if ! grep -q "plymouth.enable=0" /etc/default/grub; then
    sudo sed -i -E 's/^(GRUB_CMDLINE_LINUX_DEFAULT="[^"]*)"/\1 plymouth.enable=0"/' /etc/default/grub
fi
grep '^GRUB_CMDLINE_LINUX_DEFAULT' /etc/default/grub
sudo update-grub 2>&1 | tail -3
grep -c "plymouth.enable=0" /boot/grub/grub.cfg | sed 's/^/Entradas de GRUB con plymouth desactivado: /'

sudo pkill -9 plymouthd
sudo systemctl restart lightdm
sleep 5
echo "LightDM: $(systemctl is-active lightdm)"
echo "LISTO: en unos segundos el Mac entra solo al Centro Multimedia."
