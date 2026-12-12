"""Tekee kuvituksista EGA-tyyliset pikseliversiot retrotilaa varten.

Ajo: python tools/ega.py assets/tullintori.svg assets/rantakatu-talvi.svg ...
Jokaisesta SVG:stä syntyy <nimi>-ega.png: 320x192 pikseliä, EGA:n 16 väriä ja järjestetty
4x4-ruudutus (Bayer), kuten 1980-luvun peleissä. Sivu suurentaa kuvan terävin pikselein.
Vaatii Playwrightin ja Chromiumin (SVG:n piirtämiseen) sekä Pillowin.
"""
import os
import sys

from PIL import Image, ImageEnhance
from playwright.sync_api import sync_playwright

EGA = [(0, 0, 0), (0, 0, 170), (0, 170, 0), (0, 170, 170), (170, 0, 0), (170, 0, 170), (170, 85, 0), (170, 170, 170),
       (85, 85, 85), (85, 85, 255), (85, 255, 85), (85, 255, 255), (255, 85, 85), (255, 85, 255), (255, 255, 85), (255, 255, 255)]
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
W, H = 320, 192
STRENGTH = 56  # ruudutuksen voimakkuus: suurempi = enemmän välisävyjä ruudutuksella
# Taiteellinen vapaus: värikylläisyyttä ja kontrastia vahvistetaan ennen muunnosta, muuten
# hämärän pastellisävyt osuisivat EGA:n harmaisiin ja taivas muuttuisi harmaaksi.
SATURATION, CONTRAST = 2.1, 1.15


def nearest(rgb):
    return min(EGA, key=lambda c: (c[0] - rgb[0]) ** 2 * 3 + (c[1] - rgb[1]) ** 2 * 4 + (c[2] - rgb[2]) ** 2 * 2)


def egaize(img: Image.Image) -> Image.Image:
    img = img.convert("RGB").resize((W, H), Image.LANCZOS)
    img = ImageEnhance.Contrast(ImageEnhance.Color(img).enhance(SATURATION)).enhance(CONTRAST)
    px = img.load()
    out = Image.new("RGB", (W, H))
    po = out.load()
    cache = {}
    for y in range(H):
        for x in range(W):
            t = (BAYER[y % 4][x % 4] / 16 - 0.5) * STRENGTH
            r, g, b = px[x, y]
            key = (min(255, max(0, int(r + t))) // 4, min(255, max(0, int(g + t))) // 4, min(255, max(0, int(b + t))) // 4)
            if key not in cache:
                cache[key] = nearest((key[0] * 4, key[1] * 4, key[2] * 4))
            po[x, y] = cache[key]
    return out


def main(paths):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium"))
        pg = b.new_page(viewport={"width": 600, "height": 360})
        for path in paths:
            svg = open(path).read().replace("<svg ", '<svg width="600" height="360" ', 1)
            pg.set_content(f'<html><body style="margin:0">{svg}</body></html>')
            tmp = path[:-4] + "-ega-src.png"
            pg.screenshot(path=tmp)
            egaize(Image.open(tmp)).save(path[:-4] + "-ega.png", optimize=True)
            os.remove(tmp)
        b.close()


if __name__ == "__main__":
    main(sys.argv[1:])
