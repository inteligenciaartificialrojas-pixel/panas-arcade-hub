#!/bin/bash
# Abre un juego nativo según los celulares conectados. Lo usa server.py (APPS):
#   lanzar.sh armagetron 1,3   -> una vista por jugador conectado (aquí Oso y Ratón)
#   lanzar.sh frozenbubble 1,2 -> 2 o más celulares: partida de 2 directa; 1 celular: menú
JUEGO="$1"
IFS=, read -r -a SLOTS <<< "${2:-1}"

case "$JUEGO" in
  armagetron)
    CFG="$HOME/.armagetronad/var/user.cfg"
    if [ -f "$CFG" ]; then
      # Vistas: 1 = una sola, 2 = partida en dos (arriba/abajo), 3 = tres, 4 = cuatro
      n=${#SLOTS[@]}
      case $n in 1) conf=0 ;; 2) conf=1 ;; 3) conf=3 ;; *) conf=5 ;; esac
      # Jugadores en orden: primero los conectados y luego los demás (sin repetir)
      orden=()
      for s in "${SLOTS[@]}" 1 2 3 4; do
        [[ "$s" =~ ^[1-4]$ ]] || continue
        [[ " ${orden[*]} " == *" $s "* ]] || orden+=("$s")
      done
      sed -i -E "s/^([[:space:]]*VIEWPORT_CONF)[[:space:]].*/\1 $conf/" "$CFG"
      for i in 1 2 3 4; do
        p=$(( ${orden[$((i - 1))]} - 1 ))
        sed -i -E "s/^([[:space:]]*VIEWPORT_TO_PLAYER_$i)[[:space:]].*/\1 $p/" "$CFG"
      done
    fi
    exec armagetronad
    ;;
  frozenbubble)
    # Sin límite de tiempo para disparar (sin prisa); clase de ventana propia para que el hub la reconozca
    export SDL_VIDEO_X11_WMCLASS=frozen-bubble
    if [ ${#SLOTS[@]} -ge 2 ]; then
      exec frozen-bubble --fullscreen --no-time-limit --direct
    fi
    exec frozen-bubble --fullscreen --no-time-limit
    ;;
  *)
    echo "Juego desconocido: $JUEGO" >&2
    exit 2
    ;;
esac
