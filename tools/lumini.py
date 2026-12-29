#!/usr/bin/env python3
"""Agentul Iluminator: pune pe poze reale efectele de lumină din pozele-model de pe Pinterest
(raze de soare, stea de lumină, scurgere de lumină, curcubeu de prismă, ceață, bokeh, oglindă de apă,
miniatură, efect de vis, dublă expunere, mișcare, zoom, aberație cromatică, glitch, grilă laser).

Lucrează local, gratuit, fără AI (doar Pillow + numpy): forma pozei și autorul rămân aceleași,
se adaugă doar lumina. Merge pe orice rezoluție (1080p, 4K, 8K); straturile de strălucire se calculează
la un sfert din mărime, ca să meargă repede și pe GitHub Actions.

  python3 tools/lumini.py poza.jpg --efect raze --out raze.jpg
  python3 tools/lumini.py poza.jpg --efect ceata,raze,aurie --out dimineata.jpg   # mai multe, în ordine
  python3 tools/lumini.py poza.jpg --reteta dimineata_in_padure --out dimineata.jpg
  python3 tools/lumini.py poza.jpg --auto --out auto.jpg      # robotul se uită la poză și alege singur
  python3 tools/lumini.py poza.jpg --analiza                  # ce vede robotul (JSON) + ce recomandă
  python3 tools/lumini.py poza.jpg --foaie --out foaie.jpg    # foaie cu toate efectele, alături
  python3 tools/lumini.py poza.jpg --efect /godrays           # merg și codurile de pe Pinterest
  python3 tools/lumini.py --lista
  python3 tools/lumini.py --test                              # verificare rapidă, fără internet

Atenție la YouTube: „oglinda”, „dubla”, „glitch”, „laser” schimbă ce se vede; în descriere scrie
„efecte de lumină adăugate digital”, iar la încărcare bifează „conținut modificat” = Da.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

# ---------------------------------------------------------------- unelte de bază


def deschide(cale):
    """Poza în RGB, întoarsă corect după EXIF și trecută în sRGB dacă are profil de culoare."""
    im = Image.open(cale, formats=["JPEG", "PNG", "WEBP", "TIFF", "BMP", "MPO"])
    if im.width * im.height > 120_000_000:   # „bombă” de pixeli: nici n-o decodăm (8K are ~33 milioane)
        raise ValueError(f"poza e prea mare ({im.width}x{im.height})")
    im = ImageOps.exif_transpose(im)
    icc = im.info.get("icc_profile")
    if icc:
        try:
            import io
            from PIL import ImageCms
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            im = ImageCms.profileToProfile(im.convert("RGB"), src, ImageCms.createProfile("sRGB"), outputMode="RGB")
        except Exception as e:  # profil stricat: continuăm fără conversie, dar spunem
            print(f"[lumini] profilul de culoare nu s-a putut citi ({e}); folosesc culorile așa cum sunt",
                  file=sys.stderr)
    im = im.convert("RGB")
    if max(im.size) > 7680:   # peste 8K nu ajută la nimic și poate umple memoria pe GitHub Actions
        im.thumbnail((7680, 7680), Image.LANCZOS)
    return im


def arr(im):
    return np.asarray(im, dtype=np.uint8)


def img(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")


def sfert(im, f=4):
    """Copie mică (pentru strălucire și raze): calcule de 16 ori mai puține."""
    return im.resize((max(8, im.width // f), max(8, im.height // f)), Image.BILINEAR)


def mare(im, marime):
    return im.resize(marime, Image.BICUBIC)


def screen(baza, strat, opac=1.0):
    """Amestec „screen” (ca în Photoshop): doar luminează, nu înnegrește. Lucrează în întregi."""
    a = arr(baza).astype(np.uint16)
    b = (arr(strat).astype(np.float32) * opac).astype(np.uint16)
    return img(a + b - (a * b) // 255)


def amesteca(a, b, masca):
    """a unde masca=0, b unde masca=255 (masca: imagine L)."""
    return Image.composite(b, a, masca)


def luminanta(a):
    a = a.astype(np.uint16)
    return ((a[..., 0] * 54 + a[..., 1] * 183 + a[..., 2] * 19) >> 8).astype(np.uint8)


def zoom_in_jurul(im, cx, cy, s):
    """Mărește imaginea de s ori în jurul punctului (cx, cy) — pasul de bază pentru raze și zoom."""
    return im.transform(im.size, Image.AFFINE, (1 / s, 0, cx - cx / s, 0, 1 / s, cy - cy / s), Image.BILINEAR)


def blur_radial(im, cx, cy, pasi=28, lungime=0.45):
    """Neclaritate radială (raze care pleacă din (cx, cy)): media copiilor tot mai mărite."""
    acc = np.zeros((im.height, im.width, 3), np.float32)
    for i in range(pasi):
        acc += np.asarray(zoom_in_jurul(im, cx, cy, 1 + lungime * i / pasi), np.float32)
    return img(acc / pasi)


def gauss(marime, cx, cy, raza):
    """Pată rotundă de lumină (0..1) cu centrul în (cx, cy), raza în pixeli."""
    w, h = marime
    y, x = np.ogrid[:h, :w]
    return np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * raza ** 2)).astype(np.float32)


def strat_culoare(masca01, culoare):
    return img(masca01[..., None] * np.array(culoare, np.float32))


def sursa_lumina(im):
    """Unde e soarele/lumina cea mai puternică (x, y între 0 și 1) și cât de tare e (0..255)."""
    m = sfert(im, 8).convert("L").filter(ImageFilter.GaussianBlur(3))
    a = np.asarray(m, np.float32)
    h = a.shape[0]
    sus = a[: max(1, int(h * 0.75))]          # soarele e de obicei în partea de sus
    y, x = np.unravel_index(np.argmax(sus), sus.shape)
    return x / a.shape[1], y / a.shape[0], float(sus.max())


def _punct(im, o):
    """Centrul luminii: din opțiuni (--x/--y) sau găsit automat; dacă poza nu are o lumină clară,
    lumina vine din colțul de sus-dreapta (cum e în pozele-model)."""
    if o.get("x") is not None and o.get("y") is not None:
        return o["x"], o["y"]
    x, y, p = sursa_lumina(im)
    return (x, y) if p >= 200 else (0.78, 0.06)


# ---------------------------------------------------------------- efectele


def ef_raze(im, o):
    """/godrays /volumetriclight: raze de soare prin copaci, ceață sau ferestre."""
    p = o.get("putere", 1.0)
    mic = sfert(im)
    w, h = mic.size
    px, py = _punct(im, o)
    py = min(py, 0.35)                     # razele cad de sus (soarele e deasupra coroanelor)
    l = np.asarray(mic.convert("L"), np.float32)
    # razele pleacă din golurile mici și luminoase (printre frunze, ferestre), nu din tot cerul alb:
    # lumina minus media ei din jur arată doar petele mici mai luminoase decât vecinii
    fond = np.asarray(mic.convert("L").filter(ImageFilter.GaussianBlur(max(2, w / 40))), np.float32)
    masca = np.clip((l - fond - 8) / 50, 0, 1) * (l > np.percentile(l, 75))
    masca[int(h * 0.65):] = 0                  # doar partea de sus dă raze
    sursa = strat_culoare(masca, (255, 238, 205))
    raze = blur_radial(sursa, px * w, py * h, pasi=40, lungime=1.8)
    a = np.asarray(raze, np.float32)
    a = np.clip(a * (230 / max(1.0, np.percentile(a, 99.5))), 0, 255)   # razele să se vadă la orice poză
    raze = img(a).filter(ImageFilter.GaussianBlur(1.5))
    return screen(im, mare(raze, im.size), 0.7 * p)


def ef_stea(im, o):
    """/lightburst: stea de lumină cu raze subțiri și „fantome” de obiectiv."""
    p = o.get("putere", 1.0)
    mic = sfert(im)
    w, h = mic.size
    px, py = _punct(im, o)
    cx, cy = px * w, py * h
    d = math.hypot(w, h)
    strat = Image.new("RGB", mic.size)
    dr = ImageDraw.Draw(strat)
    n = 12
    for i in range(n):
        ung = 2 * math.pi * i / n + 0.2
        lung = d * (0.35 if i % 2 else 0.6)
        dr.line([(cx, cy), (cx + math.cos(ung) * lung, cy + math.sin(ung) * lung)],
                fill=(255, 240, 210), width=max(1, w // 400))
    strat = strat.filter(ImageFilter.GaussianBlur(1.2))
    a = np.asarray(strat, np.float32) * 0.6
    a += gauss(mic.size, cx, cy, d * 0.05)[..., None] * np.array([255, 250, 235])
    a += gauss(mic.size, cx, cy, d * 0.16)[..., None] * np.array([255, 190, 110]) * 0.55
    # fantome: cercuri colorate pe linia care trece prin centrul pozei
    for k, (t, culoare) in enumerate([(0.55, (120, 200, 255)), (0.8, (160, 255, 170)), (1.25, (255, 150, 220))]):
        gx, gy = cx + (w / 2 - cx) * 2 * t, cy + (h / 2 - cy) * 2 * t
        a += gauss(mic.size, gx, gy, d * (0.015 + 0.012 * k))[..., None] * np.array(culoare) * 0.35
    return screen(im, mare(img(a), im.size), p)


def ef_scurgere(im, o):
    """/lightleak: scurgere caldă de lumină pe margine, ca la filmul vechi."""
    p = o.get("putere", 1.0)
    mic = sfert(im)
    w, h = mic.size
    parte = o.get("parte", "stanga")
    x0 = 0 if parte == "stanga" else w
    a = np.zeros((h, w, 3), np.float32)
    for cy, raza, culoare in [(0.25, 0.30, (255, 90, 20)), (0.6, 0.38, (255, 165, 40)), (0.9, 0.25, (255, 60, 90))]:
        a += gauss(mic.size, x0, cy * h, raza * h)[..., None] * np.array(culoare)
    return screen(im, mare(img(a), im.size), 0.55 * p)


def _spectru(t):
    """t 0..1 → culoarea curcubeului (r, g, b)."""
    t = np.clip(t, 0, 1)
    r = np.clip(1.5 - np.abs(t * 4 - 1), 0, 1)
    g = np.clip(1.5 - np.abs(t * 4 - 2), 0, 1)
    b = np.clip(1.5 - np.abs(t * 4 - 3), 0, 1)
    return np.stack([r, g, b], -1) * 255


def ef_curcubeu(im, o):
    """/prismflare /rainbowrefraction: bandă de curcubeu ca lumina trecută printr-o prismă."""
    p = o.get("putere", 1.0)
    mic = sfert(im)
    w, h = mic.size
    y, x = np.mgrid[:h, :w].astype(np.float32)
    # banda pleacă din colțul de sus-dreapta spre mijlocul din stânga
    u = (x / w * 0.6 + y / h * 0.8)
    centru, latime = o.get("banda", 0.55), 0.18
    t = (u - (centru - latime / 2)) / latime
    alfa = np.where((t > 0) & (t < 1), np.sin(np.clip(t, 0, 1) * np.pi), 0).astype(np.float32)
    strat = _spectru(t) * alfa[..., None]
    strat = np.asarray(img(strat).filter(ImageFilter.GaussianBlur(w / 80)), np.float32)
    return screen(im, mare(img(strat), im.size), 0.35 * p)


def ef_aberatie(im, o):
    """/chromaticshift: margini roșu/albastru dedublate, ca la un obiectiv ieftin (efect de stil)."""
    p = o.get("putere", 1.0)
    r, g, b = im.split()
    cx, cy = im.width / 2, im.height / 2
    s = 1 + 0.006 * p
    r = zoom_in_jurul(r, cx, cy, s)
    b = zoom_in_jurul(b, cx, cy, 1 / s)
    return Image.merge("RGB", (r, g, b))


def ef_glitch(im, o):
    """/glitch: fâșii mutate, canale de culoare decalate și linii de televizor vechi."""
    p = o.get("putere", 1.0)
    rng = np.random.default_rng(o.get("samanta", 7))
    a = arr(im).copy()
    h, w = a.shape[:2]
    for _ in range(int(14 * p)):
        y0 = rng.integers(0, h - 2)
        hh = int(rng.integers(h // 120 + 1, h // 25 + 2))
        dx = int(rng.integers(-max(1, w // 20), max(1, w // 20)))
        a[y0:y0 + hh] = np.roll(a[y0:y0 + hh], dx, axis=1)
    dx = max(2, int(w * 0.006 * p))
    a[..., 0] = np.roll(a[..., 0], dx, axis=1)
    a[..., 2] = np.roll(a[..., 2], -dx, axis=1)
    a[:: max(2, h // 360)] = (a[:: max(2, h // 360)].astype(np.uint16) * 3 // 4).astype(np.uint8)
    return img(a)


def ef_oglinda(im, o):
    """/waterreflection /puddleframe /reflection: partea de jos devine apă care oglindește cerul."""
    p = o.get("putere", 1.0)
    w, h = im.size
    oriz = int(h * o.get("orizont", 0.62))
    jos = h - oriz
    sus = im.crop((0, max(0, oriz - jos), w, oriz)).transpose(Image.FLIP_TOP_BOTTOM)
    sus = sus.resize((w, jos))
    a = arr(sus).copy()
    # valuri mici: fiecare rând se mută puțin, mai tare cu cât e mai aproape de privitor
    for yy in range(jos):
        amp = 1 + yy / jos * w * 0.004 * p
        a[yy] = np.roll(a[yy], int(math.sin(yy * 0.35) * amp), axis=0)
    refl = img(a).filter(ImageFilter.GaussianBlur(max(1, w / 1200)))
    refl = img(np.asarray(refl, np.float32) * np.array([0.72, 0.80, 0.90]))   # apa e mai închisă și rece
    rez = im.copy()
    rez.paste(refl, (0, oriz))
    # linie moale de mal
    masca = Image.new("L", (w, h), 0)
    ImageDraw.Draw(masca).rectangle([0, oriz - max(2, h // 300), w, oriz + max(2, h // 300)], fill=255)
    masca = masca.filter(ImageFilter.GaussianBlur(max(2, h // 300)))
    return amesteca(rez, im.filter(ImageFilter.GaussianBlur(3)), masca)


def ef_dubla(im, o):
    """/doubleexposure: a doua poză apare în zonele întunecate ale primei (dublă expunere)."""
    p = o.get("putere", 1.0)
    a_doua = o.get("a_doua")
    if a_doua is None:
        a_doua = im.transpose(Image.FLIP_LEFT_RIGHT).filter(ImageFilter.GaussianBlur(im.width / 300))
    elif not isinstance(a_doua, Image.Image):
        a_doua = deschide(a_doua)
    a_doua = ImageOps.fit(a_doua, im.size, Image.BICUBIC)
    masca = Image.fromarray(255 - luminanta(arr(im))).point(lambda v: int(v * 0.85 * p))
    return amesteca(im, screen(im, a_doua), masca)


def _zgomot_moale(marime, celule, rng):
    w, h = marime
    mic = (rng.random((max(2, int(h / w * celule)), celule)) * 255).astype(np.uint8)
    return np.asarray(Image.fromarray(mic, "L").resize(marime, Image.BICUBIC), np.float32) / 255


def ef_ceata(im, o):
    """Ceață de dimineață (/smoke, „misty”): mai deasă jos, în fâșii moi, culorile se îndulcesc."""
    p = o.get("putere", 1.0)
    rng = np.random.default_rng(o.get("samanta", 3))
    mic = sfert(im)
    w, h = mic.size
    z = 0.45 + 0.35 * _zgomot_moale(mic.size, 5, rng) + 0.2 * _zgomot_moale(mic.size, 12, rng)
    vert = np.linspace(0.25, 1.0, h, dtype=np.float32)[:, None] ** 1.4
    dens = np.clip(z * vert, 0, 1) * 0.6 * p
    dens = mare(Image.fromarray((dens * 255).astype(np.uint8), "L"), im.size)
    alb = Image.new("RGB", im.size, (226, 232, 238))
    return amesteca(im, alb, dens)


def ef_bokeh(im, o):
    """Bokeh: cercuri moi de lumină din punctele luminoase (seară, lumini de oraș, soare prin frunze)."""
    p = o.get("putere", 1.0)
    rng = np.random.default_rng(o.get("samanta", 5))
    mic = sfert(im)
    w, h = mic.size
    l = np.asarray(mic.convert("L"), np.float32)
    prag = np.percentile(l, 93)
    ys, xs = np.nonzero(l >= prag)
    strat = Image.new("RGB", mic.size)
    dr = ImageDraw.Draw(strat)
    if len(xs):
        alese = rng.choice(len(xs), size=min(int(45 * p) + 1, len(xs)), replace=False)
        src = np.asarray(mic)
        for i in alese:
            x, y = int(xs[i]), int(ys[i])
            r = rng.uniform(w / 90, w / 30)
            c = tuple(int(v * 0.7) for v in src[y, x])
            dr.ellipse([x - r, y - r, x + r, y + r], fill=c, outline=tuple(min(255, int(v * 1.3)) for v in c))
    strat = strat.filter(ImageFilter.GaussianBlur(w / 500 + 0.8))
    return screen(im, mare(strat, im.size), 0.7 * p)


def ef_miniatura(im, o):
    """/miniatureworld (tilt-shift): doar o fâșie e clară, sus și jos e neclar, culori de jucărie."""
    p = o.get("putere", 1.0)
    w, h = im.size
    focus = o.get("focus", 0.62)
    neclar = mare(sfert(im, 2).filter(ImageFilter.GaussianBlur(max(2, w / 350 * p))), im.size)
    y = np.linspace(0, 1, h, dtype=np.float32)
    m = np.clip((np.abs(y - focus) - 0.08) / 0.22, 0, 1)
    masca = Image.fromarray(np.repeat((m * 255).astype(np.uint8)[:, None], w, 1), "L")
    rez = amesteca(im, neclar, masca)
    a = np.asarray(rez, np.float32)
    gri = a.mean(-1, keepdims=True)
    a = gri + (a - gri) * (1 + 0.35 * p)
    a = (a - 128) * (1 + 0.08 * p) + 128
    return img(a)


def ef_vis(im, o):
    """/dreamcore, efect Orton: strălucire moale peste toată poza, culori pastelate, ca într-un vis."""
    p = o.get("putere", 1.0)
    moale = mare(sfert(im).filter(ImageFilter.GaussianBlur(im.width / 250)), im.size)
    rez = screen(im, moale, 0.55 * p)
    a = np.asarray(rez, np.float32)
    a = a * (1 - 0.06 * p) + np.array([255, 225, 235]) * 0.06 * p      # negrele ridicate, ușor roz
    return img(a)


def ef_miscare(im, o):
    """/motionblur /speedtrail: dâre orizontale de viteză, mijlocul rămâne clar."""
    p = o.get("putere", 1.0)
    jum = sfert(im, 2)
    acc = np.zeros((jum.height, jum.width, 3), np.float32)
    n, dist = 24, jum.width * 0.06 * p
    for i in range(n):
        acc += np.asarray(jum.transform(jum.size, Image.AFFINE, (1, 0, dist * (i / n - 0.5), 0, 1, 0)), np.float32)
    neclar = mare(img(acc / n), im.size)
    w, h = im.size
    m = gauss((max(2, w // 4), max(2, h // 4)), w / 8, h / 8, max(1, min(w, h) / 16))
    masca = mare(Image.fromarray(((1 - m / m.max()) * 255).astype(np.uint8), "L"), im.size)
    return amesteca(im, neclar, masca)


def ef_zoom(im, o):
    """/subjectrush /zoomtransition: totul fuge spre centru, ca la un zoom rapid."""
    p = o.get("putere", 1.0)
    jum = sfert(im, 2)
    neclar = mare(blur_radial(jum, jum.width / 2, jum.height / 2, pasi=24, lungime=0.12 * p), im.size)
    w, h = im.size
    m = gauss((max(2, w // 4), max(2, h // 4)), w / 8, h / 8, max(1, min(w, h) / 14))
    masca = mare(Image.fromarray(((1 - m / m.max()) * 255).astype(np.uint8), "L"), im.size)
    return amesteca(im, neclar, masca)


def ef_aurie(im, o):
    """Ora de aur: lumini calde portocalii, umbre ușor violete, strălucire caldă dinspre soare."""
    p = o.get("putere", 1.0)
    a = np.asarray(im, np.float32)
    l = a.mean(-1, keepdims=True) / 255
    cald = np.array([1.10, 1.0, 0.80])
    rece = np.array([0.98, 0.95, 1.06])
    a = a * (1 + (l * (cald - 1) + (1 - l) * (rece - 1)) * p)
    rez = img(a)
    mic = sfert(rez)
    px, py = _punct(im, o)
    d = math.hypot(*mic.size)
    g = gauss(mic.size, px * mic.width, py * mic.height, d * 0.35)
    return screen(rez, mare(strat_culoare(g, (255, 150, 60)), im.size), 0.45 * p)


def ef_laser(im, o):
    """/lasergrid: linii laser albastre care se încrucișează, cu strălucire."""
    p = o.get("putere", 1.0)
    rng = np.random.default_rng(o.get("samanta", 11))
    w, h = im.size
    strat = Image.new("RGB", im.size)
    dr = ImageDraw.Draw(strat)
    for _ in range(int(6 * p) + 1):
        x0, x1 = rng.uniform(-0.3, 1.3, 2) * w
        dr.line([(x0, 0), (x1, h)], fill=(90, 170, 255), width=max(2, w // 700))
    for _ in range(int(3 * p) + 1):
        y0, y1 = rng.uniform(0, 1, 2) * h
        dr.line([(0, y0), (w, y1)], fill=(90, 170, 255), width=max(2, w // 700))
    halou = mare(sfert(strat).filter(ImageFilter.GaussianBlur(w / 400)), im.size)
    halou = img(np.asarray(halou, np.float32) * 2.2)
    return screen(screen(im, halou, 0.9), strat, 0.9)


# nume: (descriere, funcție, coduri Pinterest care duc aici, potrivit pentru video relaxante?)
EFECTE = {
    "raze": ("Raze de soare prin copaci/ceață/ferestre", ef_raze, ["/godrays", "/volumetriclight"], True),
    "stea": ("Stea de lumină la soare, cu fantome de obiectiv", ef_stea, ["/lightburst", "/lensflare"], True),
    "scurgere": ("Scurgere caldă de lumină pe margine (film vechi)", ef_scurgere, ["/lightleak"], True),
    "curcubeu": ("Bandă de curcubeu ca prin prismă", ef_curcubeu, ["/prismflare", "/rainbowrefraction"], True),
    "ceata": ("Ceață de dimineață, mai deasă jos (nu în fabrică: acolo pozele rămân clare)", ef_ceata, ["/smoke", "/misty", "/fog"], True),
    "bokeh": ("Cercuri moi de lumină (bokeh)", ef_bokeh, ["/bokeh", "/shallowdof"], True),
    "vis": ("Strălucire moale de vis (Orton), pastel", ef_vis, ["/dreamcore", "/orton"], True),
    "aurie": ("Ora de aur: lumină caldă de apus", ef_aurie, ["/goldenhour", "/warmtone"], True),
    "oglinda": ("Jos devine apă care oglindește (efect artistic)", ef_oglinda,
                ["/waterreflection", "/puddleframe", "/reflection", "/symmetrymirror"], True),
    "miniatura": ("Tilt-shift: lumea arată ca o machetă", ef_miniatura, ["/miniatureworld", "/tiltshift"], False),
    "dubla": ("Dublă expunere cu o a doua poză", ef_dubla, ["/doubleexposure"], False),
    "miscare": ("Dâre de viteză orizontale", ef_miscare, ["/motionblur", "/speedtrail", "/whippan"], False),
    "zoom": ("Zoom rapid spre centru", ef_zoom, ["/subjectrush", "/zoomtransition", "/trackingrush"], False),
    "aberatie": ("Aberație cromatică (margini roșu/albastru)", ef_aberatie, ["/chromaticshift"], False),
    "glitch": ("Glitch digital (fâșii, linii TV)", ef_glitch, ["/glitch"], False),
    "laser": ("Grilă de lasere albastre", ef_laser, ["/lasergrid"], False),
}

# rețete gata făcute (efecte aplicate în ordine, fiecare cu puterea lui)
RETETE = {
    "dimineata_in_padure": [("ceata", 0.45), ("raze", 1.0), ("aurie", 0.35)],
    "apus_cinematic": [("aurie", 1.0), ("stea", 0.8), ("scurgere", 0.5)],
    "lac_de_vis": [("vis", 0.7), ("bokeh", 0.4)],
    "noapte_magica": [("bokeh", 1.0), ("vis", 0.5)],
    "munte_cu_soare": [("raze", 0.8), ("stea", 0.6)],
    "prisma_pe_cascada": [("curcubeu", 0.8), ("vis", 0.4)],
    "lac_oglinda": [("oglinda", 1.0), ("vis", 0.4)],
}

COD_LA_EFECT = {cod: nume for nume, (_, _, coduri, _) in EFECTE.items() for cod in coduri}


FABRICA_INTERZISE = {"ceata", "oglinda"}   # Igor vrea poze clare și adevărate în video lungi


def verifica_pentru_fabrica(ce):
    """Oprește devreme (înainte de descărcări) o valoare greșită la fabrica --lumina."""
    if ce == "auto":
        return
    pasi = [n for n, _ in RETETE[ce]] if ce in RETETE else [nume_efect(e) for e in ce.split(",") if e.strip()]
    rele = [n for n in pasi if not EFECTE[n][3] or n in FABRICA_INTERZISE]
    if rele:
        sys.exit(f"--lumina: {', '.join(rele)} nu se potrivește în video relaxante (fără ceață și efecte "
                 f"care schimbă ce se vede). Potrivite: "
                 + ", ".join(k for k, v in EFECTE.items() if v[3] and k not in FABRICA_INTERZISE))


def nume_efect(x):
    x = x.strip().lower()
    if x.startswith("/"):
        if x not in COD_LA_EFECT:
            sys.exit(f"Codul {x} nu are încă efect local. Coduri: {', '.join(sorted(COD_LA_EFECT))}")
        return COD_LA_EFECT[x]
    if x not in EFECTE:
        sys.exit(f"Efect necunoscut: {x}. Efecte: {', '.join(EFECTE)}")
    return x


def aplica(im, pasi, **opt):
    """pasi: listă de (nume_efect, putere). Întoarce poza nouă, la aceeași mărime."""
    for nume, putere in pasi:
        im = EFECTE[nume_efect(nume)][1](im, {**opt, "putere": putere})
    return im


# ---------------------------------------------------------------- robotul se uită la poză


def analizeaza(im):
    """Ce vede robotul: lumină, contrast, culori, claritate, unde e soarele, apă, verdeață."""
    mic = sfert(im, max(1, im.width // 640))
    a = np.asarray(mic, np.float32)
    l = luminanta(np.asarray(mic)).astype(np.float32)
    hsv = np.asarray(mic.convert("HSV"), np.float32)
    h_, s_ = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255
    lap = np.abs(4 * l[1:-1, 1:-1] - l[:-2, 1:-1] - l[2:, 1:-1] - l[1:-1, :-2] - l[1:-1, 2:])
    x, y, putere = sursa_lumina(im)
    hh = a.shape[0]
    jos = slice(int(hh * 0.7), hh)
    verde = float(((h_ > 70) & (h_ < 170) & (s_ > 0.25)).mean())
    apa_jos = float(((h_[jos] > 170) & (h_[jos] < 250) & (s_[jos] > 0.2)).mean())
    cald = float((a[..., 0] - a[..., 2]).mean())
    sus_l = l[: int(hh * 0.75)]
    pata = float((sus_l >= sus_l.max() - 8).mean())   # cât din cer e la fel de luminos ca vârful
    soare = putere >= 235 and pata < 0.03               # soare = pată mică, nu cer alb întreg
    return {
        "marime": f"{im.width}x{im.height}",
        "luminozitate": round(float(l.mean()), 1),
        "contrast": round(float(l.std()), 1),
        "saturatie": round(float(s_.mean()), 3),
        "claritate": round(float(lap.var()), 1),
        "lumina": {"x": round(x, 2), "y": round(y, 2), "putere": round(putere, 1)},
        "verdeata": round(verde, 3),
        "apa_jos": round(apa_jos, 3),
        "caldura": round(cald, 1),
        "soare": soare,
    }


def recomanda(an):
    """Reguli simple, ca un fotograf: ce efect se potrivește pozei și ce probleme are."""
    note, pasi = [], []
    w = int(an["marime"].split("x")[0])
    if w < 3840:
        note.append(f"Poza are {w}px lățime: sub 4K (3840). Pentru video 4K caută una mai mare.")
    if an["claritate"] < 40:
        note.append("Poza pare neclară (claritate mică): uit-te la ea mărită; dacă e mișcată, respinge-o pentru 4K.")
    if an["luminozitate"] < 8 or an["luminozitate"] > 250:
        note.append("Poza e aproape toată neagră sau albă: n-are ce lumină să primească; respinge-o.")
    elif an["luminozitate"] < 55:
        pasi = [("bokeh", 0.8)]
        note.append("Poză de noapte: cercuri moi de lumină (bokeh).")
    elif an["luminozitate"] < 110 and an["contrast"] > 35 and an["lumina"]["putere"] >= 210:
        pasi = [("raze", 1.0), ("aurie", 0.35)]   # fără ceață: Igor vrea poze clare, cu aer limpede
        note.append("Loc umbrit cu goluri de lumină (pădure, ferestre): raze de soare + puțin auriu.")
    elif an["caldura"] > 25:
        pasi = [("aurie", 0.7), ("stea", 0.7) if an["soare"] else ("scurgere", 0.4)]
        note.append("Poză caldă (apus/răsărit): întăresc ora de aur.")
    elif an["soare"] and an["lumina"]["y"] < 0.5:
        pasi = RETETE["munte_cu_soare"]
        note.append("Soarele se vede sus: raze + stea de lumină.")
    elif an["apa_jos"] > 0.3:
        pasi = []
        note.append("Apă în partea de jos: o las așa; oglinda nu e nevoie, apa e deja acolo.")
    else:
        pasi = []
        note.append("Zi senină fără soare în cadru: o las neatinsă, ca să nu stric o poză clară.")
    if an["saturatie"] < 0.22:
        note.append("Culori palide: rulează întâi Coloristul: tools/coloreaza.py --stil vii.")
    return pasi, note


# ---------------------------------------------------------------- foaie de comparație și test


def foaie(im, efecte=None, latime=640, **opt):
    efecte = efecte or list(EFECTE)
    mic = im.resize((latime, int(im.height * latime / im.width)), Image.BICUBIC)
    bucati = [("original", mic)] + [(e, aplica(mic, [(e, 1.0)], **opt)) for e in efecte]
    col = 4
    rand = math.ceil(len(bucati) / col)
    f = Image.new("RGB", (latime * col, mic.height * rand))
    dr = ImageDraw.Draw(f)
    try:
        from PIL import ImageFont
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 26)
    except OSError:
        font = None
    for i, (nume, b) in enumerate(bucati):
        x, y = (i % col) * latime, (i // col) * mic.height
        f.paste(b, (x, y))
        cod = EFECTE[nume][2][0] if nume in EFECTE else ""
        text = f"{nume} {cod}".strip()
        dr.rectangle([x + 8, y + mic.height - 44, x + 20 + 15 * len(text), y + mic.height - 8], fill=(0, 0, 0))
        dr.text((x + 14, y + mic.height - 40), text, fill=(255, 255, 255), font=font)
    return f


def test():
    """Poză făcută din cod (cer, soare, munte, apă, copaci), toate efectele, verificări de bază."""
    w, h = 960, 540
    y = np.linspace(0, 1, h)[:, None, None]
    a = np.broadcast_to((1 - y) * np.array([90, 150, 230]) + y * np.array([20, 60, 40]), (h, w, 3)).copy()
    a[int(h * 0.62):] = np.array([30, 90, 140])
    a += gauss((w, h), w * 0.7, h * 0.15, 30)[..., None] * 255
    rng = np.random.default_rng(0)
    a += rng.normal(0, 6, a.shape)
    poza = img(a)
    gresite = []
    for nume in EFECTE:
        r = aplica(poza, [(nume, 1.0)])
        if r.size != poza.size or r.mode != "RGB":
            gresite.append(f"{nume}: mărime/mod greșit")
        elif np.abs(arr(r).astype(int) - arr(poza)).mean() < 0.5:
            gresite.append(f"{nume}: nu schimbă nimic")
    for nume in RETETE:
        aplica(poza, RETETE[nume])
    an = analizeaza(poza)
    pasi, note = recomanda(an)
    if not note or any(n not in EFECTE for n, _ in pasi):
        gresite.append(f"recomandare greșită: {pasi}")
    if an["lumina"]["putere"] < 200 or abs(an["lumina"]["x"] - 0.7) > 0.1:
        gresite.append(f"analiza nu găsește soarele: {an['lumina']}")
    for cod in COD_LA_EFECT:
        nume_efect(cod)
    if gresite:
        sys.exit("TEST PICAT:\n" + "\n".join(gresite))
    print(f"TEST OK: {len(EFECTE)} efecte, {len(RETETE)} rețete, {len(COD_LA_EFECT)} coduri; soarele găsit la "
          f"x={an['lumina']['x']}, y={an['lumina']['y']}")


def aplica_fisier(intrare, iesire, ce, **opt):
    """Pentru fabrica: ce = nume de efect, „a,b”, rețetă sau „auto”. Întoarce pașii folosiți."""
    im = deschide(intrare)
    if ce == "auto":
        pasi, _ = recomanda(analizeaza(im))
    elif ce in RETETE:
        pasi = RETETE[ce]
    else:
        pasi = [(nume_efect(e), opt.get("putere", 1.0)) for e in ce.split(",") if e.strip()]
    if not pasi:   # nimic de adăugat: poza rămâne exact cum e
        if Path(intrare).resolve() != Path(iesire).resolve():
            im.save(iesire, quality=94, subsampling=0)
        return pasi
    rez = aplica(im, pasi, **{k: v for k, v in opt.items() if k != "putere"})
    rez.save(iesire, quality=94, subsampling=0)
    return pasi


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare", nargs="?")
    ap.add_argument("--efect", help="unul sau mai multe, cu virgulă (ex. ceata,raze sau /godrays)")
    ap.add_argument("--reteta", choices=list(RETETE))
    ap.add_argument("--auto", action="store_true", help="robotul analizează poza și alege efectele")
    ap.add_argument("--analiza", action="store_true", help="doar arată ce vede robotul")
    ap.add_argument("--foaie", action="store_true", help="foaie cu toate efectele")
    ap.add_argument("--putere", type=float, default=1.0, help="0.2 = discret … 1 = normal … 1.5 = tare")
    ap.add_argument("--x", type=float, help="poziția luminii 0..1 (altfel se caută singură)")
    ap.add_argument("--y", type=float)
    ap.add_argument("--orizont", type=float, default=0.62, help="pentru oglinda: unde începe apa (0..1)")
    ap.add_argument("--a-doua", dest="a_doua", help="a doua poză pentru dubla")
    ap.add_argument("--lista", action="store_true")
    ap.add_argument("--test", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args()
    if a.test:
        return test()
    if a.lista or not a.intrare:
        print("EFECTE (★ = potrivit pentru video relaxante):")
        for k, (d, _, coduri, relax) in EFECTE.items():
            print(f"  {'★' if relax else ' '} {k:10} {d}  [{' '.join(coduri)}]")
        print("RETETE:")
        for k, v in RETETE.items():
            print(f"    {k:20} " + " + ".join(f"{n}({p})" for n, p in v))
        return
    if Path(a.intrare).suffix.lower() in (".mp4", ".mov", ".webm", ".mkv"):
        sys.exit("Iluminatorul lucrează pe poze. Pentru clipuri folosește tools/coloreaza.py.")
    im = deschide(a.intrare)
    opt = {"x": a.x, "y": a.y, "orizont": a.orizont, "a_doua": a.a_doua}
    if a.analiza:
        an = analizeaza(im)
        pasi, note = recomanda(an)
        print(json.dumps({"analiza": an, "recomand": pasi, "note": note}, ensure_ascii=False, indent=1))
        return
    out = a.out or str(Path(a.intrare).with_name(Path(a.intrare).stem + "_lumini.jpg"))
    if a.foaie:
        foaie(im, **opt).save(out, quality=88)
        print(out)
        return
    if a.auto:
        pasi, note = recomanda(analizeaza(im))
        for n in note:
            print("•", n)
    elif a.reteta:
        pasi = RETETE[a.reteta]
    elif a.efect:
        pasi = [(nume_efect(e), a.putere) for e in a.efect.split(",") if e.strip()]
    else:
        sys.exit("Alege --efect, --reteta, --auto, --analiza sau --foaie (vezi --lista).")
    if not pasi:
        print("Nimic de adăugat: poza rămâne neatinsă.")
        return
    aplica(im, pasi, **opt).save(out, quality=94, subsampling=0)
    print(out, "←", " + ".join(f"{n}({p})" for n, p in pasi))


if __name__ == "__main__":
    main()
