#!/usr/bin/env python3
"""
miniatura.py - miniatura YouTube a clipului: cea mai frumoasă poză din clip, culori vii și textul pe ea.

Alege singur poza: cea mai colorată, clară și bine luminată (fără cele întunecate sau „spălate").
Pe ea scrie tema mare, apoi „3 HOURS" și „4K" pe etichete colorate, ca omul să vadă din prima ce primește.

  python3 tools/miniatura.py --poze DOSAR --tema "Alpine Wildflowers" --durata "3 HOURS" --calitate 4K --out miniatura.jpg
  (Shorts: --vertical dă 1080x1920)
"""
import argparse
import json
import os
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

FONTURI = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
           "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]
VIDEO = (".mp4", ".mov", ".webm")


def font(marime):
    for f in FONTURI:
        if Path(f).exists():
            return ImageFont.truetype(f, marime)
    return ImageFont.load_default(marime)


def deschide(f):
    f = Path(f)
    if f.suffix.lower() in VIDEO:                     # clip video: un cadru de la secunda 4
        cadru = f.with_suffix(".miniatura.jpg")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "4", "-i", str(f), "-frames:v", "1", "-q:v", "2", str(cadru)],
                       check=True)
        f = cadru
    im = ImageOps.exif_transpose(Image.open(f))
    return im.convert("RGB")


def scor(im):
    """Cât de frumoasă e poza pentru o miniatură: culori vii + claritate + lumină potrivită."""
    m = im.copy()
    m.thumbnail((480, 480))
    a = np.asarray(m, dtype=np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    rg, yb = r - g, (r + g) // 2 - b
    culoare = np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2)
    gri = np.asarray(m.convert("L"), dtype=np.int16)
    lap = (gri[1:-1, 1:-1] * 4 - gri[:-2, 1:-1] - gri[2:, 1:-1] - gri[1:-1, :-2] - gri[1:-1, 2:])
    claritate = min(lap.var() ** 0.5, 40)
    lumina = gri.mean()
    lumina_pen = abs(lumina - 125) / 125            # 0 = perfect, 1 = prea întunecat / prea alb
    contrast = min(gri.std(), 70)
    return culoare * 1.0 + claritate * 0.8 + contrast * 0.4 - lumina_pen * 60


def cea_mai_frumoasa(fisiere):
    best, best_s = None, -1e9
    for f in fisiere:
        try:
            im = deschide(f)
        except Exception:
            continue
        s = scor(im)
        if s > best_s:
            best, best_s = (f, im), s
    return best


def eticheta(d, x, y, text, f, fundal, culoare=(255, 255, 255)):
    l, t, r, b = d.textbbox((0, 0), text, font=f)
    pad_x, pad_y = int(f.size * 0.45), int(f.size * 0.22)
    w, h = r - l + 2 * pad_x, b - t + 2 * pad_y
    d.rounded_rectangle([x + 6, y + 8, x + w + 6, y + h + 8], radius=h // 4, fill=(0, 0, 0, 120))   # umbră
    d.rounded_rectangle([x, y, x + w, y + h], radius=h // 4, fill=fundal)
    d.text((x + pad_x - l, y + pad_y - t), text, font=f, fill=culoare)
    return w, h


def text_umbrit(d, xy, text, f, culoare=(255, 255, 255), contur=None):
    contur = contur or max(3, f.size // 14)
    d.text(xy, text, font=f, fill=culoare, stroke_width=contur, stroke_fill=(10, 20, 35))


def rupe(d, text, f, lat_max):
    """Tema pe cel mult 2 rânduri, cât mai egale."""
    cuv = text.split()
    if d.textlength(text, font=f) <= lat_max or len(cuv) < 2:
        return [text]
    best = min(range(1, len(cuv)), key=lambda i: abs(d.textlength(" ".join(cuv[:i]), font=f) - d.textlength(" ".join(cuv[i:]), font=f)))
    return [" ".join(cuv[:best]), " ".join(cuv[best:])]


def fa_miniatura(im, tema, durata, calitate, vertical=False, cutii=None, ochi=False):
    """cutii: listă în care se pun zonele cu scris [x0, y0, x1, y1] (fracțiuni), ca Ochiul să nu le atingă.
    ochi: Ochiul repară poza (culori, lumină, claritate) ÎNAINTE de scris, deci textul rămâne curat."""
    W, H = (1080, 1920) if vertical else (1280, 720)
    im = ImageOps.fit(im, (W, H), Image.LANCZOS, centering=(0.5, 0.45))
    if ochi:
        import ochi as _ochi
        an = _ochi.analizeaza(im)                 # fără vibranță: culorile le întărește oricum miniatura (Color 1.38)
        pasi = [p for p in an["repara"] if p != "vibranta"]
        if pasi:
            nou, _ = _ochi.imbunatateste(im, an, 0.5, pasi)
            if _ochi.analizeaza(nou)["nota"] >= an["nota"]:
                im = nou
    # culori vii: saturație, contrast și puțină claritate (atrage privirea în lista YouTube)
    im = ImageEnhance.Color(im).enhance(1.38)
    im = ImageEnhance.Contrast(im).enhance(1.12)
    im = ImageEnhance.Brightness(im).enhance(1.04)
    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=3))
    # o umbră ușoară jos, ca textul să se citească pe orice poză
    umbra = Image.new("L", (W, H), 0)
    du = ImageDraw.Draw(umbra)
    for i in range(H // 2):
        du.line([(0, H - i), (W, H - i)], fill=int(170 * (1 - i / (H / 2)) ** 1.6))
    im = Image.composite(Image.new("RGB", (W, H), (5, 12, 25)), im, umbra)

    strat = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(strat)
    m = int(W * 0.045)
    # etichete sus: durata (galben-portocaliu) și calitatea (roșu, ca la YouTube)
    f_et = font(int(H * (0.05 if vertical else 0.085)))
    w, h = eticheta(d, m, m, durata.upper(), f_et, (255, 176, 0, 255), (20, 20, 20))
    if calitate:
        eticheta(d, m + w + int(m * 0.6), m, calitate.upper(), f_et, (230, 30, 45, 255))
    # tema mare jos
    f_t = font(int(H * (0.065 if vertical else 0.115)))
    randuri = rupe(d, tema.upper(), f_t, W - 2 * m)
    while max(d.textlength(r, font=f_t) for r in randuri) > W - 2 * m and f_t.size > 30:
        f_t = font(f_t.size - 4)
        randuri = rupe(d, tema.upper(), f_t, W - 2 * m)
    lh = int(f_t.size * 1.12)
    jos = H - m - int(H * (0.05 if vertical else 0.09))
    y = jos - lh * len(randuri)
    for r in randuri:
        text_umbrit(d, (m, y), r, f_t)
        y += lh
    f_s = font(int(H * (0.03 if vertical else 0.052)))
    text_umbrit(d, (m, jos + int(lh * 0.1)), "Relaxing Piano  •  Sleep  •  Calm", f_s, (255, 225, 120))
    if cutii is not None:
        bbox = strat.getchannel("A").point(lambda v: 255 if v > 40 else 0)
        marg = int(W * 0.01)
        for zona in ((0, 0, W, int(H * 0.4)), (0, int(H * 0.4), W, H)):   # etichetele sus, tema și rândul mic jos
            b = bbox.crop(zona).getbbox()
            if b:
                x0, y0 = max(0, zona[0] + b[0] - marg), max(0, zona[1] + b[1] - marg)
                x1, y1 = min(W, zona[0] + b[2] + marg), min(H, zona[1] + b[3] + marg)
                cutii.append([round(x0 / W, 4), round(y0 / H, 4), round(x1 / W, 4), round(y1 / H, 4)])
    return Image.alpha_composite(im.convert("RGBA"), strat).convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--poze", required=True, help="dosarul cu pozele / clipurile din video")
    ap.add_argument("--tema", required=True)
    ap.add_argument("--durata", default="3 HOURS")
    ap.add_argument("--calitate", default="4K")
    ap.add_argument("--vertical", action="store_true")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ochi", action="store_true", default=os.environ.get("MINIATURA_OCHI") == "1",
                    help="Ochiul repară poza înainte de scris (sau MINIATURA_OCHI=1 în mediu)")
    a = ap.parse_args()
    fis = sorted(f for f in Path(a.poze).iterdir() if f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") + VIDEO
                 and ".mic." not in f.name and ".cadru." not in f.name and ".miniatura." not in f.name)
    ales = cea_mai_frumoasa(fis)
    if not ales:
        raise SystemExit("nicio poză bună pentru miniatură")
    cutii = []
    fa_miniatura(ales[1], a.tema, a.durata, a.calitate, a.vertical, cutii, a.ochi).save(a.out, quality=92)
    # lângă miniatură: unde e scrisul (ochi.py --miniatura îl citește și nu atinge titlul)
    Path(a.out + ".text.json").write_text(json.dumps({"cutii": cutii}))
    print(f"miniatura din {ales[0].name} -> {a.out}")


if __name__ == "__main__":
    main()
