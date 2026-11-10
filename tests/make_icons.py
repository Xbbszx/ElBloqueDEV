"""Genera los iconos PNG de la app (public/icons/) a partir del logo.

Requiere Pillow:  python -m pip install Pillow
Uso:              python tests/make_icons.py
"""
import pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parents[1] / "public" / "icons"
TOMATO, PAPER, INK = (242, 105, 78), (255, 251, 242), (30, 27, 22)
SS = 4  # sobremuestreo para bordes suaves


def icon(size):
    big = size * SS
    img = Image.new("RGB", (big, big), TOMATO)
    d = ImageDraw.Draw(img)
    # El logo (caja de 40x40) ocupa el 56 % central: margen seguro para iconos «maskable».
    s = big * 0.56 / 40
    ox, oy = big * 0.22, big * 0.24
    P = lambda x, y: (ox + x * s, oy + y * s)
    stroke = 2.4 * s

    def bubble(fill, grow):
        g = grow
        d.rounded_rectangle([P(2, 4)[0] - g, P(2, 4)[1] - g, P(38, 31)[0] + g, P(38, 31)[1] + g], radius=4 * s + g, fill=fill)
        d.polygon([(P(19, 31)[0] + g, P(19, 31)[1] - g), (P(10, 38)[0] - g * 0.6, P(10, 38)[1] + g), (P(10, 31)[0] - g, P(10, 31)[1] - g)], fill=fill)

    bubble(INK, stroke / 2)
    bubble(PAPER, -stroke / 2)
    for cx in (14, 26):
        x, y = P(cx, 14)
        r = 2.6 * s
        d.ellipse([x - r, y - r, x + r, y + r], fill=INK)
    # Sonrisa: arco de la circunferencia que pasa por (12,21), (20,24) y (28,21).
    cx, cy = P(20, 11.83)
    r = 12.17 * s
    d.arc([cx - r, cy - r, cx + r, cy + r], start=49, end=131, fill=INK, width=round(2.6 * s))
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
for size in (180, 192, 512):
    icon(size).save(OUT / f"icon-{size}.png", optimize=True)
    print("ok", f"icon-{size}.png")
