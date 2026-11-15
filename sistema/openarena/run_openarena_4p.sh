#!/usr/bin/env bash
# OpenArena 4J (Spearmint) en pantalla dividida para 4 jugadores.
# Ubicación en el Mac: /home/a3n/.local/opt/spearmint/run_openarena_4p.sh
cd "$HOME/.local/opt/spearmint" || exit 1
mkdir -p "$HOME/.local/opt/spearmint/settings/baseoa"
# La config se crea una sola vez; autoexec.cfg se aplica en cada arranque con +exec
[ -f "$HOME/.local/opt/spearmint/settings/baseoa/config.cfg" ] || cp "$HOME/.local/opt/spearmint/baseoa/autoexec.cfg" "$HOME/.local/opt/spearmint/settings/baseoa/config.cfg"

# La advertencia "Default Pk3 files are corrupt or modified" (solo importa para servidores oficiales en línea)
# la muestra un zenity con "Aceptar" que no se puede pulsar desde los celulares: se cierra sola.
(
  for _ in $(seq 1 60); do
    for z in $(pgrep -x zenity); do
      if grep -qa Pk3 "/proc/$z/cmdline" 2>/dev/null; then
        W=$(wmctrl -lp | awk -v p="$z" '$3 == p {print $1; exit}')
        if [ -n "$W" ]; then sleep 0.3; wmctrl -ic "$W"; exit 0; fi
      fi
    done
    sleep 0.5
  done
) >/dev/null 2>&1 &

# Spearmint lee primero settings/baseoa/autoexec.cfg (la carpeta personal tiene prioridad sobre baseoa/):
# se copia en cada arranque para que siempre valgan las teclas de baseoa/autoexec.cfg (la copia maestra).
cp -f "$HOME/.local/opt/spearmint/baseoa/autoexec.cfg" "$HOME/.local/opt/spearmint/settings/baseoa/autoexec.cfg"

export LD_LIBRARY_PATH="$HOME/.local/opt/spearmint/lib/x86_64:${LD_LIBRARY_PATH}"
exec ./spearmint_x86_64 +set fs_game baseoa +set sv_pure 0 +exec autoexec.cfg +map aggressor +wait 140 +exec autoexec.cfg +2dropin +3dropin +4dropin
