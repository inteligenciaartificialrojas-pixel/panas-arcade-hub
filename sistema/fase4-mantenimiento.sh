#!/bin/bash
# Fase 4 (estabilidad): A6 Stremio duplicado, A7 servicios que no se usan, A8 ventiladores antes,
# Brave en las actualizaciones automáticas y puerto HTTPS del mando (juegos de inclinar el celular).
# Se ejecuta en una ventana en la pantalla del Mac (pide la contraseña una vez).
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/fase4-mantenimiento.sh
# Registro: /home/a3n/.local/share/centro-multimedia/sistema/fase4-mantenimiento.log

LOG="$HOME/.local/share/centro-multimedia/sistema/fase4-mantenimiento.log"
exec > >(tee -a "$LOG") 2>&1

echo "=== Centro Multimedia: mantenimiento Fase 4 ($(date '+%F %T')) ==="
echo "Escribe la contrasena de a3n y pulsa Enter (no se ven los caracteres)."
echo
sudo -v || { echo "ERROR: sin permiso de administrador."; sleep 30; exit 1; }

echo "--- [1/5] Stremio duplicado (flatpak) ---"
if flatpak list --app 2>/dev/null | grep -q com.stremio.Service; then
    sudo flatpak uninstall -y --noninteractive com.stremio.Service
    sudo flatpak uninstall -y --noninteractive --unused
else
    echo "ya no estaba"
fi
df -h / | tail -1

echo
echo "--- [2/5] Servicios que no se usan (modem, impresoras en red, informes de fallos) ---"
for s in ModemManager.service cups-browsed.service kerneloops.service; do
    if systemctl list-unit-files "$s" >/dev/null 2>&1; then
        sudo systemctl disable --now "$s" 2>&1 | tail -1
        echo "$s: $(systemctl is-enabled "$s" 2>/dev/null)"
    fi
done

echo
echo "--- [3/5] Ventiladores: empiezan a subir antes (55 C en vez de 63 C) ---"
sudo cp -n /etc/mbpfan.conf /etc/mbpfan.conf.bak-fase4
sudo sed -i -E 's/^low_temp = [0-9]+/low_temp = 55/; s/^high_temp = [0-9]+/high_temp = 62/; s/^max_temp = [0-9]+/max_temp = 80/' /etc/mbpfan.conf
sudo systemctl restart mbpfan
grep -E "^(low|high|max)_temp" /etc/mbpfan.conf

echo
echo "--- [4/5] Brave dentro de las actualizaciones automaticas ---"
printf '%s\n' '// Centro Multimedia: Brave se actualiza solo (el hub lo reinicia en reposo)' \
  'Unattended-Upgrade::Origins-Pattern:: "site=brave-browser-apt-release.s3.brave.com";' \
  | sudo tee /etc/apt/apt.conf.d/52centro-multimedia-brave >/dev/null
sudo unattended-upgrade --dry-run -v 2>&1 | grep -iE "brave|Fuentes permitidas|Allowed origins" | head -4

echo
echo "--- [5/5] Firewall: puerto seguro del mando (19443) desde redes privadas ---"
for NET in 192.168.0.0/16 10.0.0.0/8 172.16.0.0/12; do
    sudo ufw allow from "$NET" to any port 19443 proto tcp comment 'Mando seguro (inclinar el celular)'
done
sudo ufw status | grep 19443

echo
echo "LISTO: mantenimiento Fase 4 terminado ($(date '+%T')). Esta ventana se cierra en 2 minutos."
sleep 120
