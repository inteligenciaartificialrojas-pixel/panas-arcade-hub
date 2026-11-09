#!/usr/bin/env bash
cd "$HOME/.local/opt/spearmint" || exit 1
mkdir -p "$HOME/.local/opt/spearmint/settings/baseoa"
# La config se crea una sola vez; autoexec.cfg se aplica en cada arranque con +exec
[ -f "$HOME/.local/opt/spearmint/settings/baseoa/config.cfg" ] || cp "$HOME/.local/opt/spearmint/baseoa/autoexec.cfg" "$HOME/.local/opt/spearmint/settings/baseoa/config.cfg"
export LD_LIBRARY_PATH="$HOME/.local/opt/spearmint/lib/x86_64:${LD_LIBRARY_PATH}"
exec ./spearmint_x86_64 +set fs_game baseoa +set sv_pure 0 +exec autoexec.cfg +map aggressor +wait 140 +exec autoexec.cfg +2dropin +3dropin +4dropin
