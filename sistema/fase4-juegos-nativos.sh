#!/usr/bin/env bash
# Fase 4 (C3, C4, C6): instala Hedgewars, Armagetron Advanced y Frozen Bubble desde los repositorios de Ubuntu.
# Se abre en una ventana en la pantalla del Mac para que a3n escriba su contraseña una sola vez.
# Ubicación en el Mac: /home/a3n/.local/share/centro-multimedia/sistema/fase4-juegos-nativos.sh
set -u
LOG="$HOME/.local/share/centro-multimedia/sistema/fase4-juegos-nativos.log"
exec > >(tee -a "$LOG") 2>&1
echo "== $(date '+%F %T') · Juegos nativos para el Centro Multimedia =="
echo
echo "Se van a instalar: Hedgewars (estrategia por turnos), Armagetron Advanced (motos de luz)"
echo "y Frozen Bubble (burbujas para 2). Ocupan unos 250 MB."
echo
echo "Escribe la contraseña de a3n (no se ve mientras escribes) y pulsa Enter:"
if ! sudo -v; then
    echo "No se pudo usar sudo. No se instaló nada."
    read -r -p "Pulsa Enter para cerrar" _
    exit 1
fi
# Si la actualización automática está trabajando, se espera (hasta 1 h) en vez de fallar
sudo apt-get -o DPkg::Lock::Timeout=3600 update -q
sudo apt-get -o DPkg::Lock::Timeout=3600 install -y -q --no-install-recommends hedgewars armagetronad frozen-bubble
echo
echo "Instalados:"
dpkg -l hedgewars armagetronad frozen-bubble 2>/dev/null | awk '/^ii/ {print "  " $2 " " $3}'
echo
echo "Listo. Ya puedes cerrar esta ventana."
read -r -t 600 -p "Pulsa Enter para cerrar" _
