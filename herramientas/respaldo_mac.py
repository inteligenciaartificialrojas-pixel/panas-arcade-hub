"""Trae a Windows un respaldo de la configuración del Centro Multimedia del Mac (J5).

    python herramientas/respaldo_mac.py            (Wi-Fi de la casa)
    python herramientas/respaldo_mac.py --remoto   (por Tailscale)

Guarda Documentos\\Centro-Multimedia-Respaldos\\cm-respaldo-<fecha>.tar.gz y conserva los 10 más recientes.
No incluye secretos (PIN, llave HTTPS, llaveros, SSH, perfil de Brave): ver sistema/respaldo.sh.
Para restaurar un archivo: abrir el .tar.gz (7-Zip o `tar -xzf`) y copiarlo al Mac con scp.
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY = Path.home() / ".ssh" / "macbook_zorin_ed25519"
HOST = "100.69.185.95" if "--remoto" in sys.argv else "192.168.0.183"
MAC = f"a3n@{HOST}"
SSH = ["-i", str(KEY), "-o", "BatchMode=yes", "-o", "ConnectTimeout=8"]
DEST = Path.home() / "Documents" / "Centro-Multimedia-Respaldos"
KEEP = 10


def main():
    script = (ROOT / "sistema" / "respaldo.sh").read_text(encoding="utf-8").replace("\r\n", "\n")
    # En bytes: en modo texto Windows convertiría los saltos de línea a CRLF y bash fallaría
    r = subprocess.run(["ssh", *SSH, MAC, "bash -s"], input=script.encode("utf-8"), capture_output=True, timeout=300)
    out = r.stdout.decode("utf-8", "replace")
    remote = (out.strip().splitlines() or [""])[-1]
    if r.returncode != 0 or not remote.startswith("/tmp/cm-respaldo-"):
        sys.exit(f"No se pudo crear el respaldo en el Mac:\n{r.stderr.decode('utf-8', 'replace')[-800:]}")
    DEST.mkdir(parents=True, exist_ok=True)
    local = DEST / os.path.basename(remote)
    if subprocess.run(["scp", "-q", *SSH, f"{MAC}:{remote}", str(local)]).returncode != 0:
        sys.exit("No se pudo copiar el respaldo a Windows.")
    subprocess.run(["ssh", *SSH, MAC, f"rm -f {remote}"], capture_output=True)
    old = sorted(DEST.glob("cm-respaldo-*.tar.gz"))[:-KEEP]
    for f in old:
        f.unlink()
    print(f"Respaldo guardado: {local} ({local.stat().st_size // 1024} KB)")
    if old:
        print(f"Se borraron {len(old)} respaldos viejos (se guardan los {KEEP} más recientes).")


if __name__ == "__main__":
    main()
