"""Ejecuta las pruebas del Centro Multimedia.

    python pruebas/correr.py          pruebas locales: servidor (mapas, ventanas, jugadores) + juegos propios (node --test)
    python pruebas/correr.py --mac    además, pruebas de punta a punta contra el Mac (abre y cierra un túnel SSH)

OJO con --mac: abre y cierra juegos en la pantalla del Mac (un juego a la vez) y baja un video de prueba de 19 s.
Necesita la llave SSH de Windows y estar en la Wi-Fi de la casa. El PIN se lee del Mac y no se guarda en ningún archivo.
"""
import glob
import os
import subprocess
import sys
import tempfile
import time
MAC_IP = os.environ.get("CM_MAC", "192.168.0.183")  # fuera de casa: CM_MAC=100.69.185.95 (Tailscale)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = os.path.join(os.path.expanduser("~"), ".ssh", "macbook_zorin_ed25519")
MAC = f"a3n@{MAC_IP}"
SSH = ["ssh", "-i", KEY, "-o", "BatchMode=yes", "-o", "ConnectTimeout=8"]
ENV = {**os.environ, "PYTHONIOENCODING": "utf-8"}


def run(title, cmd, env=None):
    print(f"\n=== {title} ===", flush=True)
    return subprocess.run(cmd, cwd=ROOT, env=env or ENV).returncode == 0


def main():
    results = {}
    def sin_mandos(maximo=60):
        """Espera a que se cierren las conexiones de los celulares simulados de la prueba anterior y a que el
        servidor suelte sus puestos (se los guarda 45 s por si vuelven: campo «slots» de /api/status). Si no,
        el celular simulado de la prueba siguiente que pide el J1 entra como J2 o J3 y la prueba se confunde."""
        import json
        import urllib.request
        fin = time.time() + maximo
        while time.time() < fin:
            try:
                with urllib.request.urlopen(f"http://{MAC_IP}:19870/api/status", timeout=5) as r:
                    st = json.load(r)
                    if not st.get("online") and not st.get("slots"):
                        return
            except Exception:  # noqa: BLE001 — el Mac reiniciándose: se reintenta
                pass
            time.sleep(1)
        print("(aviso: siguen conectados celulares de la prueba anterior)")

    results["servidor"] = run("Servidor: mapas, ventanas y jugadores", [sys.executable, "pruebas/servidor_unit.py"])
    tests = sorted(glob.glob(os.path.join(ROOT, "pruebas", "*.test.mjs")))
    results["juegos"] = run(f"Juegos propios ({len(tests)} archivos)", ["node", "--test", *tests])

    if "--mac" in sys.argv:
        pin = subprocess.run([*SSH, MAC, "cat ~/.config/centro-multimedia/pin"], capture_output=True, text=True,
                             stdin=subprocess.DEVNULL).stdout.strip()
        if len(pin) != 4:
            print("No se pudo leer el PIN del Mac (¿está encendido y en la misma Wi-Fi?)")
            results["mac"] = False
        else:
            # Túnel: lo que solo responde desde el propio Mac (/api/launch, /api/videos…) llega por 127.0.0.1:19871
            tunnel = subprocess.Popen([*SSH, "-o", "ExitOnForwardFailure=yes", "-N", "-L", "19871:127.0.0.1:19870", MAC],
                                      stdin=subprocess.DEVNULL)
            time.sleep(2.5)
            env = {**ENV, "HUB_PIN": pin, "CAPTURAS": tempfile.mkdtemp(prefix="cm_capturas_")}
            try:
                for f in sorted(glob.glob(os.path.join(ROOT, "pruebas", "mac", "e2e_*.py"))):
                    sin_mandos()
                    results[os.path.basename(f)] = run(os.path.basename(f), [sys.executable, f], env)
                    time.sleep(2.5)  # el botón 🏠 tiene un margen de 2 s entre pulsaciones
            finally:
                tunnel.terminate()
            print(f"\nCapturas del Mac en: {env['CAPTURAS']}")

    print("\n=== Resumen ===")
    for name, ok in results.items():
        print(f"{'OK  ' if ok else 'FALLA'} {name}")
    sys.exit(0 if all(results.values()) else 1)


if __name__ == "__main__":
    main()
