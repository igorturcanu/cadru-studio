#!/usr/bin/env python3
"""
ochiul.py - robotul care se uită la o poză „ca un ochi și un creier” și o îmbunătățește în buclă închisă.

Pașii sunt cei ai vederii (lumină → retină → semnale → trăsături → reprezentări → percepție):
  1. LUMINA      cât de luminoasă e poza, ce se pierde în negru sau în alb, cât de larg e tonul;
  2. RETINA      culorile ca la conuri (spațiul Lab, culori opuse): saturație, dominantă (prea galben, prea albastru,
                 verzui), câte culori și dacă se potrivesc (armonie);
  3. SEMNALE     contrastul de ansamblu și cel local (cât „iese” fiecare detaliu);
  4. TRĂSĂTURI   claritate pe o grilă 6×6 (harta de focus), zgomot, detalii fine;
  5. ADÂNCIME    indiciile de profunzime: subiect clar pe fundal moale, perspectiva aeriană (departe = mai deschis și
                 mai albastru), lumină diferită pe subiect față de fundal;
  6. PERCEPȚIE   unde se uită ochiul întâi (harta de atenție), dacă punctul acela stă pe liniile treimilor sau fuge
                 spre margine, și un scor.
Apoi RĂSPUNDE: ce e de reparat direct pe poză (nivele, balansul de alb, contrast, saturație, claritate, vignetă),
ce să schimbe generatorul de imagini (fraze de adăugat în prompt) și BUCLA: repară → se uită din nou → păstrează
doar dacă scorul a crescut.

E o estimare pe pixeli, nu un ochi omenesc: gustul și sensul pozei rămân decizia ta.

  python3 tools/ochiul.py poza.jpg [--stil natural|fantastic|miniatura] [--raport r.md] [--json r.json]
  python3 tools/ochiul.py poza.jpg --repara poza_buna.jpg
  python3 tools/ochiul.py --test
"""
import argparse
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

# ținte pe stil (se schimbă aici). L* e luminozitatea 0–100; croma = cât de colorat (0 = gri).
STILURI = {
    "natural":   {"lum": (28, 70), "croma": (12, 45), "supra_max": 0.05, "contrast_min": 14, "claritate_min": 5.0,
                  "dominanta_max": 8.0, "alb_max": 0.05, "negru_max": 0.12, "adancime_min": 0.15},
    "fantastic": {"lum": (25, 74), "croma": (18, 65), "supra_max": 0.15, "contrast_min": 15, "claritate_min": 4.0,
                  "dominanta_max": 12.0, "alb_max": 0.06, "negru_max": 0.15, "adancime_min": 0.15},
    "miniatura": {"lum": (30, 74), "croma": (16, 60), "supra_max": 0.10, "contrast_min": 18, "claritate_min": 6.0,
                  "dominanta_max": 9.0, "alb_max": 0.08, "negru_max": 0.12, "adancime_min": 0.15},
}
GRILA = 6
Image.MAX_IMAGE_PIXELS = 60_000_000      # o poză „bombă” (sute de milioane de pixeli) e refuzată, nu umple memoria
NUMELE_NUANTELOR = [(15, "roz"), (50, "roșu"), (80, "portocaliu"), (115, "galben"), (170, "verde"), (230, "turcoaz"),
                    (315, "albastru"), (340, "violet"), (360, "roz")]   # unghiurile nuanțelor în spațiul Lab


# ---------------------------------------------------------------- 1–2. LUMINA și RETINA

def incarca(sursa, latura=1024):
    im = sursa if isinstance(sursa, Image.Image) else Image.open(sursa)
    if not isinstance(sursa, Image.Image) and im.format == "JPEG":
        im.draft("RGB", (latura, latura))              # JPEG-ul se decodează direct mai mic
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        fond = Image.new("RGB", im.size, (128, 128, 128))   # transparentul se judecă pe gri, nu ca pixeli ascunși
        fond.paste(im.convert("RGBA"), mask=im.convert("RGBA").getchannel("A"))
        im = fond
    im = ImageOps.exif_transpose(im).convert("RGB")
    if min(im.size) < 24:
        raise ValueError(f"poza e prea mică pentru judecat ({im.width}×{im.height}, trebuie cel puțin 24 px)")
    if max(im.size) > latura:
        im = im.copy()
        im.thumbnail((latura, latura), Image.LANCZOS)
    return im


def lab(rgb):
    """sRGB (0–255) → CIE Lab (D65), ca să măsurăm culorile cum le simte ochiul."""
    c = rgb.astype(np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], np.float32)
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883], np.float32)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def nume_nuanta(h):
    for lim, n in NUMELE_NUANTELOR:
        if h < lim:
            return n
    return "roșu"


def _cutie(x, r, ax):
    n = x.shape[ax]
    c = np.cumsum(np.pad(x, [(r + 1, r) if i == ax else (0, 0) for i in range(x.ndim)], mode="edge"), axis=ax)
    return (np.take(c, np.arange(2 * r + 1, n + 2 * r + 1), axis=ax) - np.take(c, np.arange(0, n), axis=ax)) / (2 * r + 1)


def blur(x, r):
    """Neclaritate aproape gaussiană (trei treceri de medie pe cutie), doar cu numpy."""
    x = x.astype(np.float32)
    k = max(1, int(round(r * 0.8)))
    for _ in range(3):
        x = _cutie(_cutie(x, k, 0), k, 1)
    return x


# ---------------------------------------------------------------- 3–6. SEMNALE, TRĂSĂTURI, ADÂNCIME, PERCEPȚIE

def harta_focus(L):
    lap = np.abs(4 * L[1:-1, 1:-1] - L[:-2, 1:-1] - L[2:, 1:-1] - L[1:-1, :-2] - L[1:-1, 2:])
    h, w = lap.shape
    g = np.zeros((GRILA, GRILA), np.float32)
    for i in range(GRILA):
        for j in range(GRILA):
            g[i, j] = lap[i * h // GRILA:(i + 1) * h // GRILA, j * w // GRILA:(j + 1) * w // GRILA].mean()
    return g, lap


def zgomot(L, lap):
    """Zgomotul se vede în zonele netede: mediana Laplacianului acolo unde nu sunt muchii."""
    gx = np.abs(np.diff(blur(L, 2), axis=1))[:-1, :]
    gy = np.abs(np.diff(blur(L, 2), axis=0))[:, :-1]
    neted = (gx + gy) < np.percentile(gx + gy, 30)
    sub = lap[: neted.shape[0] - 1, : neted.shape[1] - 1][neted[1:, 1:]] if neted.any() else lap.ravel()
    return float(np.median(sub)) if sub.size else 0.0


def atentie(L, C):
    """Harta de atenție (simplă): unde e contrast local, culoare și lumină, ochiul ajunge primul."""
    local = np.abs(L - blur(L, 12)) + 0.5 * np.abs(L - blur(L, 40))
    s = local / (local.max() + 1e-6) + 0.6 * C / (C.max() + 1e-6) + 0.4 * (L / 100) ** 2
    h, w = s.shape
    yy, xx = np.mgrid[0:h, 0:w]
    s *= 1 - 0.35 * (((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) / 0.5)   # ochiul pornește puțin spre centru
    s = blur(s, max(h, w) / 40)
    puncte = []
    t = s.copy()
    for _ in range(3):                                           # primele trei opriri ale privirii
        y, x = np.unravel_index(np.argmax(t), t.shape)
        puncte.append((round(x / w, 2), round(y / h, 2)))
        r = max(h, w) // 7
        t[max(0, y - r):y + r, max(0, x - r):x + r] = 0
    return puncte


def vede(sursa, stil="natural"):
    """Toată analiza pe o poză (cale sau PIL). Întoarce un dicționar simplu (se poate salva ca JSON)."""
    im = incarca(sursa)
    a = np.asarray(im)
    Lab = lab(a)
    L, A, B = Lab[..., 0], Lab[..., 1], Lab[..., 2]
    C = np.hypot(A, B)
    H = (np.degrees(np.arctan2(B, A)) + 360) % 360
    h, w = L.shape
    # 1. lumina
    negru = float((L < 3).mean())
    alb = float(((a.max(-1) >= 254) & (L > 95)).mean())
    p1, p50, p99 = np.percentile(L, [1, 50, 99])
    # 2. retina: dominanta = media a/b pe zonele aproape gri (unde orice tentă se vede)
    mijloc = (L > 20) & (L < 92)
    da = db = 0.0
    if mijloc.mean() > 0.05:                 # cele mai puțin colorate 15% din tonurile medii ar trebui să fie gri
        neutru = mijloc & (C <= np.percentile(C[mijloc], 15))
        if C[neutru].mean() < 30:            # dacă nici ele nu-s aproape gri, scena e toată colorată: nu judecăm
            da, db = float(np.median(A[neutru])), float(np.median(B[neutru]))
    supra = float((C > 75).mean())
    colorat = C > 15
    nuante = []
    if colorat.mean() > 0.02:
        hist, _ = np.histogram(H[colorat], bins=24, range=(0, 360), weights=C[colorat])
        hist = hist / hist.sum()
        for k in np.argsort(hist)[::-1][:3]:
            if hist[k] > 0.08:
                if nume_nuanta(k * 15 + 7.5) not in [n for n, _, _ in nuante]:
                    nuante.append((nume_nuanta(k * 15 + 7.5), round(float(hist[k]), 2), k * 15 + 7.5))
    armonie = "aproape fără culoare"
    if len(nuante) == 1:
        armonie = "monocromă (o singură familie de culori)"
    elif len(nuante) >= 2:
        d = abs(nuante[0][2] - nuante[1][2]) % 360
        d = min(d, 360 - d)
        armonie = ("analogă (culori vecine, liniștită)" if d <= 60 else
                   "complementară (culori opuse, vie)" if d >= 140 else "în triadă sau contrast mediu")
    # 3. semnale
    contrast = float(L.std())
    contrast_local = float(np.abs(L - blur(L, 8)).mean())
    # 4. trăsături
    g, lap = harta_focus(L)
    claritate = float(np.sort(g.ravel())[-4:].mean())
    zg = zgomot(L, lap)
    iy, ix = np.unravel_index(np.argmax(g), g.shape)
    # 5. adâncime
    separare = float(g.max() / (np.median(g) + 1e-3))
    sus, jos = L[: h // 3], L[2 * h // 3:]
    aerian = float((jos.std() + 1e-3) / (sus.std() + 1e-3))
    albastru_departe = float(B[: h // 3].mean() - B[2 * h // 3:].mean())     # negativ = sus mai albastru
    puncte = atentie(L, C)
    px, py = puncte[0]
    r = max(h, w) // 10
    yy, xx = int(py * h), int(px * w)
    zona = np.zeros_like(L, bool)
    zona[max(0, yy - r):yy + r, max(0, xx - r):xx + r] = True
    lumina_subiect = float(L[zona].mean() - L[~zona].mean())
    adancime = float(np.clip(0.35 * np.clip((separare - 1.5) / 3, 0, 1) + 0.25 * np.clip((aerian - 1) / 1.5, 0, 1)
                             + 0.2 * np.clip(-albastru_departe / 10, 0, 1) + 0.2 * np.clip(abs(lumina_subiect) / 15, 0, 1), 0, 1))
    # 6. percepție
    treimi = min(np.hypot(px - tx, py - ty) for tx in (1 / 3, 2 / 3) for ty in (1 / 3, 2 / 3))
    margine = min(px, py, 1 - px, 1 - py)
    colturi = np.concatenate([L[: h // 6, : w // 6].ravel(), L[: h // 6, -w // 6:].ravel(),
                              L[-h // 6:, : w // 6].ravel(), L[-h // 6:, -w // 6:].ravel()]).mean()
    vigneta = float(L[h // 3: 2 * h // 3, w // 3: 2 * w // 3].mean() - colturi)
    return {"fisier": Path(sursa).name if not isinstance(sursa, Image.Image) else "poză", "stil": stil,
            "marime": f"{im.width}x{im.height}",
            "lumina": {"medie": round(float(L.mean()), 1), "mediana": round(float(p50), 1), "interval": round(float(p99 - p1), 1),
                       "pierdut_negru": round(negru, 3), "pierdut_alb": round(alb, 3), "p99": round(float(p99), 1)},
            "culoare": {"croma": round(float(C.mean()), 1), "suprasaturat": round(supra, 3),
                        "dominanta_a": round(da, 1), "dominanta_b": round(db, 1),
                        "nuante": [(n, p) for n, p, _ in nuante], "armonie": armonie},
            "contrast": round(contrast, 1), "contrast_local": round(contrast_local, 2),
            "focus": {"claritate": round(claritate, 2), "zgomot": round(zg, 2), "cel_mai_clar": (int(ix), int(iy)),
                      "harta": np.round(g, 1).tolist()},
            "adancime": {"scor": round(adancime, 2), "separare": round(separare, 2), "aerian": round(aerian, 2),
                         "albastru_departe": round(albastru_departe, 1), "lumina_subiect": round(lumina_subiect, 1)},
            "privire": {"puncte": puncte, "treimi": round(float(treimi), 2), "margine": round(float(margine), 2),
                        "vigneta": round(vigneta, 1)},
            "tinta": STILURI[stil]}


# ---------------------------------------------------------------- RĂSPUNDE

def judeca(v):
    t, lu, cu, fo, ad, pr = v["tinta"], v["lumina"], v["culoare"], v["focus"], v["adancime"], v["privire"]
    pb, rep, prompt, sf = [], {}, [], []

    def p(g, text):
        pb.append({"greutate": g, "text": text})
    lo, hi = t["lum"]
    if lu["medie"] < lo and lu["p99"] < 85:          # o noapte cu stele sau ferestre luminoase e voit întunecată
        p(2, f"prea întunecată (luminozitate {lu['medie']}, bine {lo}–{hi})")
        rep["luminozitate"] = min(1.35, (lo + 5) / max(lu["medie"], 5))
        prompt.append("well exposed, soft fill light in the shadows")
    elif lu["medie"] > hi:
        p(2, f"prea deschisă, spălată (luminozitate {lu['medie']}, bine {lo}–{hi})")
        rep["luminozitate"] = max(0.8, (hi - 3) / lu["medie"])
        prompt.append("balanced exposure, no blown highlights")
    if lu["pierdut_alb"] > t["alb_max"]:
        p(2, f"{lu['pierdut_alb'] * 100:.1f}% din poză e alb ars: acolo detaliile s-au pierdut")
        prompt.append("highlights with detail, high dynamic range")
    if lu["pierdut_negru"] > t["negru_max"]:
        p(1, f"{lu['pierdut_negru'] * 100:.1f}% e negru complet: umbrele n-au detalii")
        prompt.append("open shadows with visible detail")
    if lu["interval"] < 55 or v["contrast"] < t["contrast_min"]:
        p(2, f"plată, fără adâncime de ton (contrast {v['contrast']}, interval {lu['interval']})")
        rep["nivele"] = True
        rep["contrast"] = 1.12
        prompt.append("rich tonal range, deep blacks and luminous highlights")
    cmin, cmax = t["croma"]
    if cu["croma"] < cmin:
        p(1, f"culori stinse (croma {cu['croma']}, bine {cmin}–{cmax})")
        rep["saturatie"] = min(1.3, cmin / max(cu["croma"], 4) * 1.05)
        prompt.append("rich natural colors")
    elif cu["croma"] > cmax or cu["suprasaturat"] > t["supra_max"]:
        p(2, f"culori prea tari ({cu['suprasaturat'] * 100:.0f}% din poză e suprasaturată): arată artificial și obosește ochiul")
        rep["saturatie"] = 0.85
        prompt.append("natural believable colors, not oversaturated")
    dom = np.hypot(cu["dominanta_a"], cu["dominanta_b"])
    if dom > t["dominanta_max"]:
        tenta = ("galbenă-caldă" if cu["dominanta_b"] > abs(cu["dominanta_a"]) else
                 "albastră-rece" if -cu["dominanta_b"] > abs(cu["dominanta_a"]) else
                 "magenta" if cu["dominanta_a"] > 0 else "verzuie")
        p(1, f"are o tentă {tenta} pe zonele care ar trebui să fie gri sau albe (balansul de alb; lasă-o dacă e voită, ca la apus)")
        rep["alb"] = (cu["dominanta_a"], cu["dominanta_b"])
        prompt.append("accurate white balance, neutral whites")
    if fo["claritate"] < t["claritate_min"]:
        p(2, f"neclară, fără detalii fine (claritate {fo['claritate']})")
        if fo["zgomot"] < 2.5:
            rep["claritate"] = True
        prompt.append("tack sharp focus on the main subject, fine micro detail, crisp textures")
    if fo["zgomot"] > 4:
        p(1, f"zgomot sau granulație vizibilă (zgomot {fo['zgomot']})")
        rep.pop("claritate", None)
        prompt.append("clean image, no noise, no grain")
    if ad["scor"] < t["adancime_min"]:
        p(1, f"pare plată, fără profunzime (adâncime {ad['scor']}): subiectul nu se desprinde de fundal")
        prompt.append("strong sense of depth: sharp foreground subject, softly blurred background (shallow depth of field, "
                      "f/2.8), atmospheric perspective with lighter bluer distance, layered foreground midground background")
        sf.append("pune ceva aproape în față (o piatră, o ramură, flori) ca ochiul să simtă distanța")
    if pr["margine"] < 0.12:
        p(1, "ochiul pleacă spre marginea pozei: punctul cel mai puternic stă prea aproape de margine")
        rep["vigneta"] = True
        prompt.append("main subject placed on the rule of thirds, away from the edges, gentle vignette")
    elif pr["treimi"] > 0.22 and v["stil"] != "miniatura":
        sf.append("mută subiectul pe una din liniile treimilor (nu fix în centru, nici la margine)")
        prompt.append("rule of thirds composition")
    if pr["vigneta"] < -6:
        p(1, "colțurile sunt mai luminoase decât centrul: privirea nu stă pe subiect")
        rep["vigneta"] = True
    if v["stil"] == "miniatura" and ad["lumina_subiect"] < 0:
        p(1, "la miniatură subiectul trebuie să fie cea mai luminoasă parte (se vede mică, pe telefon)")
        prompt.append("the subject is the brightest, most contrasted element, rim light separating it from the background")
    scor = max(0, 100 - sum(x["greutate"] * 7 for x in pb))
    return {"scor": scor, "probleme": pb, "reparatii": rep, "adaos_prompt": list(dict.fromkeys(prompt)),
            "sfaturi": list(dict.fromkeys(sf))}


# ---------------------------------------------------------------- BUCLA ÎNCHISĂ

def aplica(im, rep):
    """Reparații blânde pe poza întreagă (nu inventează nimic, doar ton, culoare și claritate)."""
    im = im.convert("RGB")
    if "alb" in rep:                                   # scoate tenta: împinge a/b ale zonelor neutre spre 0
        da, db = rep["alb"]
        a = np.asarray(im, np.float32)
        corectie = np.array([-0.6 * da - 0.3 * db, 0.6 * da - 0.1 * db, 0.9 * db], np.float32) * 0.7
        im = Image.fromarray(np.clip(a + corectie, 0, 255).astype(np.uint8))
    if rep.get("nivele"):
        im = ImageOps.autocontrast(im, cutoff=(0.5, 0.5), preserve_tone=True)
    if "luminozitate" in rep:
        g = 1 / rep["luminozitate"] ** 1.2               # gamma: ridică/coboară tonurile medii, nu arde albul
        im = im.point(lambda x: int(255 * (x / 255) ** g + 0.5))
    if "contrast" in rep:
        k = rep["contrast"]
        lut = [int(np.clip(128 + (x - 128) * k - 0.0006 * (x - 128) ** 3 * (k - 1) * 3, 0, 255)) for x in range(256)]
        im = im.point(lut * 3)
    if "saturatie" in rep:
        from PIL import ImageEnhance
        im = ImageEnhance.Color(im).enhance(rep["saturatie"])
    if rep.get("claritate"):
        im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=70, threshold=3))
    if rep.get("vigneta"):
        w, h = im.size
        yy, xx = np.mgrid[0:h, 0:w]
        m = 1 - 0.22 * np.clip((((xx / w - 0.5) ** 2 + (yy / h - 0.5) ** 2) / 0.5) ** 1.2, 0, 1)
        im = Image.fromarray(np.clip(np.asarray(im, np.float32) * m[..., None], 0, 255).astype(np.uint8))
    return im


def bucla(sursa, stil="natural", ture=3):
    """Repară, se uită din nou și păstrează doar ce iese mai bine. Întoarce (poza bună PIL, istoria)."""
    original = sursa if isinstance(sursa, Image.Image) else ImageOps.exif_transpose(Image.open(sursa)).convert("RGB")
    v = vede(sursa, stil)
    j = judeca(v)
    istorie = [{"tura": 0, "scor": j["scor"], "vedere": v, "judecata": j}]
    bun, scor_bun, curent = original, j["scor"], original
    for k in range(1, ture + 1):
        if not j["reparatii"]:
            break
        nou = aplica(curent, j["reparatii"])
        v2 = vede(nou, stil)
        j2 = judeca(v2)
        istorie.append({"tura": k, "scor": j2["scor"], "reparatii": j["reparatii"], "vedere": v2, "judecata": j2})
        if j2["scor"] <= scor_bun:
            break
        bun, scor_bun, curent, j = nou, j2["scor"], nou, j2
    return bun, istorie


def imbunatateste(im, stil="natural"):
    """Pentru fabrică: poza (PIL) îmbunătățită doar dacă a ieșit mai bine, plus scorul înainte și după."""
    bun, ist = bucla(im, stil)
    return bun, ist[0]["scor"], max(h["scor"] for h in ist), ist[0]["judecata"]["adaos_prompt"]


# ---------------------------------------------------------------- raport

def raport(istorie, reparat=None):
    v, j = istorie[0]["vedere"], istorie[0]["judecata"]
    lu, cu, fo, ad, pr = v["lumina"], v["culoare"], v["focus"], v["adancime"], v["privire"]
    nuante = ", ".join(f"{n} {p * 100:.0f}%" for n, p in cu["nuante"]) or "—"
    L = [f"# 👁️🧠 Ochiul: {v['fisier']}", "",
         f"**Scor: {j['scor']}/100** pentru stilul „{v['stil']}” · {v['marime']} · "
         + ("✅ arată bine" if not j["probleme"] else f"{len(j['probleme'])} lucruri de îmbunătățit"), "",
         "## 1. Lumina",
         f"- Luminozitate {lu['medie']} (0 negru, 100 alb) · interval de ton {lu['interval']} · "
         f"pierdut în alb {lu['pierdut_alb'] * 100:.1f}% · în negru {lu['pierdut_negru'] * 100:.1f}%", "",
         "## 2. Retina (culorile)",
         f"- Croma medie {cu['croma']} · suprasaturat {cu['suprasaturat'] * 100:.1f}% · culori principale: {nuante}",
         f"- Armonie: {cu['armonie']} · tentă pe zonele neutre: a={cu['dominanta_a']}, b={cu['dominanta_b']} (aproape de 0 = alb curat)", "",
         "## 3–4. Semnale și trăsături (contrast, claritate, focus)",
         f"- Contrast {v['contrast']} · contrast local {v['contrast_local']} · claritate {fo['claritate']} · zgomot {fo['zgomot']}",
         f"- Cea mai clară zonă: coloana {fo['cel_mai_clar'][0] + 1}, rândul {fo['cel_mai_clar'][1] + 1} din grila 6×6", "",
         "## 5. Adâncime",
         f"- Scor de adâncime {ad['scor']} (0 plat, 1 foarte adânc) · subiect clar față de fundal ×{ad['separare']} · "
         f"perspectivă aeriană ×{ad['aerian']} · lumina pe subiect {ad['lumina_subiect']:+}", "",
         "## 6. Percepție (unde se uită ochiul)",
         "- Privirea: " + " → ".join(f"({x * 100:.0f}%, {y * 100:.0f}%)" for x, y in pr["puncte"])
         + f" · distanța de la treimi {pr['treimi']} · de la margine {pr['margine']} · vignetă {pr['vigneta']:+}", "",
         "## Răspuns"]
    L += [f"- ⚠️ {x['text']}" for x in j["probleme"]] or ["- Nimic de reparat pentru stilul ales."]
    if j["sfaturi"]:
        L += ["", "**De schimbat în cadru:**"] + [f"- {s}" for s in j["sfaturi"]]
    if j["adaos_prompt"]:
        L += ["", "**De adăugat în promptul generatorului (engleză):**", "", "`" + ", ".join(j["adaos_prompt"]) + "`"]
    if len(istorie) > 1:
        L += ["", "## Bucla închisă (repară → se uită din nou)"]
        for h in istorie[1:]:
            L.append(f"- Tura {h['tura']}: {', '.join(h['reparatii'])} → scor {h['scor']}/100")
        L.append(f"- {'✅ Am păstrat varianta reparată: ' + Path(reparat).name if reparat else 'Reparația n-a ieșit mai bine; am păstrat originalul.'}")
    L += ["", "_Estimare pe pixeli: sensul și gustul pozei rămân decizia ta._"]
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------- probă fără fișiere

def poza_test(tip):
    rng = np.random.default_rng(3)
    h, w = 360, 640
    yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    cer = np.stack([120 + 60 * yy, 160 + 40 * yy, 230 - 30 * yy], -1)
    a = cer.copy()
    a[yy > 0.6] = [60, 110, 50]
    pata = ((xx - 0.66) ** 2 + (yy - 0.62) ** 2) < 0.01
    a[pata] = [200, 70, 40]
    a[(yy > 0.72) & (xx < 0.35)] = [135, 135, 132]        # o piatră gri: aici se vede orice tentă
    a = a + rng.normal(0, 6, a.shape) * (xx > 0.5)[..., None]
    if tip == "spalata":
        a = 150 + (a - 128) * 0.3
    elif tip == "galbena":
        gri = a.mean(-1, keepdims=True)
        a = 0.3 * a + 0.7 * gri + np.array([30, 15, -30])      # o scenă cu multe tonuri neutre, toate îngălbenite
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def test():
    buna, spalata, galbena = (judeca(vede(poza_test(t))) for t in ("buna", "spalata", "galbena"))
    assert spalata["scor"] < buna["scor"], (spalata, buna)
    assert any("plată" in x["text"] or "spălată" in x["text"] for x in spalata["probleme"]), spalata
    assert any("tentă" in x["text"] for x in galbena["probleme"]), galbena
    rep, ist = bucla(poza_test("spalata"))
    assert max(h["scor"] for h in ist) >= ist[0]["scor"] and rep.size == (640, 360)
    assert raport(ist).startswith("# 👁️🧠 Ochiul")
    print(f"ochiul: bună {buna['scor']}, spălată {spalata['scor']} → {max(h['scor'] for h in ist)} după buclă, "
          f"galbenă {galbena['scor']} · OK")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="Ochiul: se uită la o poză, o judecă și o repară în buclă închisă")
    ap.add_argument("poze", nargs="*")
    ap.add_argument("--stil", choices=sorted(STILURI), default="natural")
    ap.add_argument("--repara", default="", help="poza reparată (doar pentru o singură poză)")
    ap.add_argument("--raport", default="")
    ap.add_argument("--json", default="")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args(argv)
    if a.test:
        return test()
    if not a.poze:
        ap.error("dă cel puțin o poză")
    if a.repara and len(a.poze) != 1:
        ap.error("--repara merge cu o singură poză")
    if a.repara and Path(a.repara).resolve() == Path(a.poze[0]).resolve():
        ap.error("--repara trebuie să fie alt fișier decât poza (originalul nu se suprascrie)")
    texte, toate = [], []
    for p in a.poze:
        if a.repara:
            try:
                bun, ist = bucla(p, a.stil)
            except (ValueError, OSError, Image.DecompressionBombError) as e:
                print(f"{Path(p).name}: nu pot citi poza ({str(e)[:200]})", file=sys.stderr)
                return 1
            ok = max(h["scor"] for h in ist) > ist[0]["scor"]
            if ok:
                bun.save(a.repara, quality=94)
        else:
            try:
                v = vede(p, a.stil)
            except (ValueError, OSError, Image.DecompressionBombError) as e:
                print(f"{Path(p).name}: nu pot citi poza ({str(e)[:200]})", file=sys.stderr)
                return 1
            ist, ok = [{"tura": 0, "vedere": v, "judecata": judeca(v)}], False
            ist[0]["scor"] = ist[0]["judecata"]["scor"]
        texte.append(raport(ist, a.repara if ok else None))
        toate.append(ist)
        print(f"{Path(p).name}: scor {ist[0]['scor']}/100" + (f" → {max(h['scor'] for h in ist)}/100 după reparare, salvat în {a.repara}" if ok else
              (" · nimic reparat (n-a ieșit mai bine), fișierul reparat nu s-a scris" if a.repara else "")), file=sys.stderr)
    text = "\n---\n\n".join(texte)
    if a.raport:
        Path(a.raport).write_text(text, encoding="utf-8")
    else:
        print(text)
    if a.json:
        Path(a.json).write_text(json.dumps(toate, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
