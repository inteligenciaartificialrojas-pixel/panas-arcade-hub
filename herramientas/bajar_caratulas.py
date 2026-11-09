"""Descarga la imagen oficial (og:image / twitter:image) de cada juego o app del catálogo y la guarda
como carátula 16:9 en assets/covers/<id>.jpg (640x360), para que el hub funcione sin internet.

Uso:  python herramientas/bajar_caratulas.py            (solo las que faltan)
      python herramientas/bajar_caratulas.py --todas    (vuelve a bajarlas todas)
Las apps nativas, los catálogos, Spotify, HaxBall y Lichess llevan carátulas propias (capturas o diseño en el hub).
"""
import html
import io
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "covers"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36"

PAGES = {
    "gunmayhem2": "https://www.crazygames.com/game/gun-mayhem-2",
    "gunmayhem1": "https://www.crazygames.com/game/gun-mayhem",
    "minibattles": "https://poki.com/es/g/minibattles",
    "tanktrouble": "https://tanktrouble.com",
    "fireboy": "https://www.crazygames.com/game/fireboy-and-watergirl-the-forest-temple",
    "basketrandom": "https://www.crazygames.com/game/basket-random",
    "gamingcouch": "https://gamingcouch.com",
    "padconsole": "https://padconsole.com",
    "garticphone": "https://garticphone.com/es",
    "skribbl": "https://skribbl.io",
    "colonist": "https://colonist.io",
    "krunker": "https://krunker.io",
    "deadshot": "https://deadshot.io",
    "shellshockers": "https://shellshock.io",
    "smashkarts": "https://www.crazygames.com/game/smash-karts",
    "tetrio": "https://tetr.io",
    "poki": "https://poki.com/es/2-jugadores",
    "stremio": "https://www.stremio.com",
    "ytcinema": "https://www.youtube.com",
    "plutotv": "https://pluto.tv/latam",
    "vix": "https://vix.com",
    "ytmusic": "https://music.youtube.com",
}

META_RE = re.compile(
    r'<meta[^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\'][^>]*>', re.I)
CONTENT_RE = re.compile(r'content=["\']([^"\']+)["\']', re.I)


def fetch(url: str, limit: int = 4_000_000) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es-CO,es;q=0.9"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read(limit)


def find_image(page_url: str):
    text = fetch(page_url).decode("utf-8", "replace")
    for tag in META_RE.findall(text):
        m = CONTENT_RE.search(tag)
        if m:
            return urllib.request.urljoin(page_url, html.unescape(m.group(1)))
    return None


def save_cover(data: bytes, dest: Path):
    img = Image.open(io.BytesIO(data)).convert("RGB")
    w, h = img.size
    target = 16 / 9
    if w / h > target:  # recortar a 16:9 por el centro
        nw = int(h * target)
        img = img.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / target)
        img = img.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    img = img.resize((640, 360), Image.LANCZOS)
    img.save(dest, "JPEG", quality=84, optimize=True, progressive=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    redo = "--todas" in sys.argv
    ok, failed = [], []
    for app_id, page in PAGES.items():
        dest = OUT / f"{app_id}.jpg"
        if dest.exists() and not redo:
            continue
        try:
            img_url = find_image(page)
            if not img_url:
                raise ValueError("sin og:image")
            save_cover(fetch(img_url), dest)
            ok.append(app_id)
            print(f"OK    {app_id:14} <- {img_url[:90]}")
        except Exception as e:  # noqa: BLE001
            failed.append(app_id)
            print(f"FALLA {app_id:14} {type(e).__name__}: {str(e)[:80]}")
    print(f"\n{len(ok)} carátulas nuevas, {len(failed)} sin imagen: {', '.join(failed) or '-'}")


if __name__ == "__main__":
    main()
