#!/usr/bin/env python3
"""Ochiul robotului foto: se uită la o poză ca un fotograf și o îmbunătățește.

Învățat din capturile trimise de Igor pe 29 dec 2026 („Human vision vs machine vision”: lumină → pixeli →
numere → trăsături → înțeles; colajele cu culori neon pe negru adânc). Măsoară, fără AI, doar Pillow + numpy:

  - paleta: culorile principale, cât la sută din poză, ce armonie fac (analoage, complementare, triadă…)
  - gama dinamică: negre adânci și albe curate sau poză „plată”; ce se arde (alb/negru fără detalii)
  - culoarea: saturație, culori stinse, dominantă (poza trage spre albastru, galben, verde, magenta)
  - detaliile: microcontrast (textura fină), zgomot, claritatea fiecărei zone (hartă 6×6)
  - focusul: unde e zona cea mai clară și dacă fundalul e mai moale (adâncime de câmp)
  - adâncimea: plan apropiat / depărtat (claritate, contrast și culoare de sus în jos)
  - privirea: unde cade ochiul întâi (hartă de atenție) și dacă lumina duce ochiul spre subiect

Apoi repară singur, cu măsură (`imbunatateste`): dominanta de culoare, negrele și albele, culorile stinse
(vibranță, nu saturație peste tot), textura (claritate), adâncimea (planul apropiat puțin mai viu) și duce
lumina spre locul unde cade privirea. Cu o poză-model (`potriveste`) copiază culorile și lumina ei.

  python3 tools/ochi.py poza.jpg                       # nota și ce vede (pe românește)
  python3 tools/ochi.py poza.jpg --json                # tot, pentru alți roboți
  python3 tools/ochi.py poza.jpg --repara mai_buna.jpg [--putere 0.7]
  python3 tools/ochi.py poza.jpg --referinta model.jpg --repara la_fel.jpg
  python3 tools/ochi.py model.jpg --prompt             # cuvinte pentru generatorul AI, luate din poza-model
  python3 tools/ochi.py poza.jpg --foaie foaie.jpg     # înainte / după, cu hărțile de focus și privire
  python3 tools/ochi.py --test
"""
import argparse
import colorsys
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lumini import deschide  # noqa: E402  (EXIF, profil de culoare → sRGB, refuză pozele uriașe în pixeli)

LAT = 640          # analiza se face pe o copie de 640 px: aceleași concluzii, de zeci de ori mai repede

# ---------------------------------------------------------------- unelte


def _mic(im, lat=LAT):
    if im.width <= lat:
        return im
    return im.resize((lat, max(8, round(im.height * lat / im.width))), Image.BILINEAR)


def _lum(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def _blur(a2d, r):
    """Blur gaussian pe o hartă 2D (float), prin Pillow (rapid)."""
    m = float(a2d.max()) or 1.0
    im = Image.fromarray(np.clip(a2d / m * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im, np.float32) / 255 * m


def _nume_culoare(h, s, v):
    """Numele unei culori, în engleză (pentru prompt) și română."""
    if v < 0.16:
        return "deep black", "negru adânc"
    if s < 0.12:
        return ("bright white", "alb") if v > 0.85 else ("soft grey", "gri")
    g = h * 360
    for lim, en, ro in [(15, "red", "roșu"), (40, "orange", "portocaliu"), (52, "golden", "auriu"),
                        (68, "yellow", "galben"), (150, "green", "verde"), (178, "turquoise", "turcoaz"),
                        (200, "cyan", "cyan"), (235, "blue", "albastru"), (270, "indigo", "indigo"),
                        (300, "violet", "violet"), (335, "magenta", "magenta"), (361, "red", "roșu")]:
        if g < lim:
            if v < 0.4:
                return f"dark {en}", f"{ro} închis"
            return (f"neon {en}", f"{ro} neon") if s > 0.75 and v > 0.75 else (en, ro)
    return "red", "roșu"


def paleta(a, k=5, pasi=8):
    """Culorile principale (k-means simplu pe 4.000 de pixeli), de la cea mai întinsă la cea mai mică."""
    px = a.reshape(-1, 3).astype(np.float32)
    rng = np.random.default_rng(7)
    px = px[rng.choice(len(px), min(4000, len(px)), replace=False)]
    c = px[np.linspace(0, len(px) - 1, k).astype(int)].copy()
    ordine = np.argsort(_lum(px))
    c = px[ordine[np.linspace(0, len(px) - 1, k).astype(int)]].copy()   # pornim de la întunecat la luminos
    for _ in range(pasi):
        d = ((px[:, None, :] - c[None]) ** 2).sum(-1)
        et = d.argmin(1)
        for j in range(k):
            if (et == j).any():
                c[j] = px[et == j].mean(0)
    cnt = np.bincount(et, minlength=k) / len(px)
    rez = []
    for j in np.argsort(-cnt):
        r, g, b = (c[j] / 255).tolist()
        h, s, v = colorsys.rgb_to_hsv(r, g, b)
        en, ro = _nume_culoare(h, s, v)
        rez.append({"hex": "#%02x%02x%02x" % tuple(int(x) for x in c[j]), "procent": round(float(cnt[j]) * 100, 1),
                    "en": en, "ro": ro, "h": round(h * 360), "s": round(s, 2), "v": round(v, 2)})
    return rez


def armonie(pal):
    """Ce relație au culorile vii din paletă (cercul culorilor)."""
    vii = [p for p in pal if p["s"] > 0.25 and p["v"] > 0.25 and p["procent"] > 4]
    if len(vii) <= 1:
        return "monocromă" if vii else "neutră"
    hs = sorted(p["h"] for p in vii)
    dif = [min(abs(a - b), 360 - abs(a - b)) for i, a in enumerate(hs) for b in hs[i + 1:]]
    mx = max(dif)
    if mx <= 45:
        return "analoagă"
    if len(vii) >= 3 and all(80 <= d <= 160 or d <= 30 for d in dif) and mx >= 100:
        return "triadă"
    if 150 <= mx:
        return "complementară"
    return "contrast moderat"


def harta_atentie(l):
    """Unde cade privirea (Hou & Zhang, „spectral residual”): ce iese din tiparul pozei atrage ochiul."""
    m = _mic(Image.fromarray(np.clip(l, 0, 255).astype(np.uint8), "L"), 96)
    f = np.fft.fft2(np.asarray(m, np.float32))
    log_a = np.log1p(np.abs(f))
    rez = log_a - _blur(log_a, 1.5)
    s = np.abs(np.fft.ifft2(np.exp(rez + 1j * np.angle(f)))) ** 2
    s = _blur(s.astype(np.float32), 3)
    b = max(2, s.shape[0] // 25)                       # marginile dau ecouri false la FFT
    s[:b], s[-b:], s[:, :b], s[:, -b:] = 0, 0, 0, 0
    s = s / (s.max() or 1)
    return np.asarray(Image.fromarray((s * 255).astype(np.uint8), "L").resize(l.shape[::-1], Image.BILINEAR),
                      np.float32) / 255


def semne_in_colturi(im):
    """Logo, scris sau „watermark” într-un colț (ex. generatorul gratuit pune „pollinations.ai” jos-dreapta):
    o bandă îngustă cu detalii foarte fine, chiar sub o zonă netedă."""
    a = np.asarray(_mic(im, 960), np.float32)
    l = _lum(a)
    h, w = l.shape
    fin = np.abs(l - _blur(l, 1.5))
    gasite = []
    for nume, ys, ysus in [("jos", slice(int(h * .93), int(h * .99)), slice(int(h * .80), int(h * .92))),
                           ("sus", slice(int(h * .01), int(h * .07)), slice(int(h * .08), int(h * .20)))]:
        for parte, xs in [("dreapta", slice(int(w * .70), int(w * .99))), ("stânga", slice(int(w * .01), int(w * .30)))]:
            box, sus = float(fin[ys, xs].mean()), float(fin[ysus, xs].mean())
            if box > 5 and box > 2 * (sus + 0.3):
                gasite.append(f"{nume}-{parte}")
    return gasite


def benzi_margini(im):
    """Benzi plate pe margine (generatorul lasă uneori o fâșie albă sau neagră sus/jos/în lateral):
    rânduri aproape uniforme, urmate brusc de poza adevărată. Întoarce {latura: fracțiune} (ex. {"sus": 0.05})."""
    l = _lum(np.asarray(_mic(im, 640), np.float32))
    gasite = {}
    for latura, linii in (("sus", l), ("jos", l[::-1]), ("stânga", l.T), ("dreapta", l.T[::-1])):
        n = 0
        while n < len(linii) * 0.15 and linii[n].std() < 2.6 and abs(linii[n].mean() - linii[0].mean()) < 4:
            n += 1
        if n >= max(2, len(linii) * 0.01) and n < len(linii) * 0.15:
            urm = linii[n:n + 3]
            if abs(urm.mean() - linii[:n].mean()) > 20:   # salt brusc: după fâșie începe poza
                gasite[latura] = round((n + 1) / len(linii), 3)
    return gasite


def taie_benzi(im, benzi):
    """Taie benzile și păstrează proporția (taie la fel din cealaltă direcție, centrat), apoi revine la mărime."""
    w, h = im.size
    sus, jos = round(h * benzi.get("sus", 0)), round(h * benzi.get("jos", 0))
    st, dr = round(w * benzi.get("stânga", 0)), round(w * benzi.get("dreapta", 0))
    x0, y0, x1, y1 = st, sus, w - dr, h - jos
    cw, ch = x1 - x0, y1 - y0
    if cw / ch > w / h:                        # prea lată acum: tăiem din lateral
        nw = round(ch * w / h)
        x0 += (cw - nw) // 2
        x1 = x0 + nw
    else:
        nh = round(cw * h / w)
        y0 += (ch - nh) // 2
        y1 = y0 + nh
    return im.crop((x0, y0, x1, y1)).resize((w, h), Image.LANCZOS)


def taie_colt(im, colturi, cat=0.07):
    """Taie colțul cu semnul, păstrând proporția (16:9 rămâne 16:9), apoi revine la mărimea inițială."""
    w, h = im.size
    dx, dy = round(w * cat), round(h * cat)
    x0 = dx if any(c.endswith("stânga") for c in colturi) and not any(c.endswith("dreapta") for c in colturi) else 0
    y0 = dy if any(c.startswith("sus") for c in colturi) and not any(c.startswith("jos") for c in colturi) else 0
    return im.crop((x0, y0, x0 + w - dx, y0 + h - dy)).resize((w, h), Image.LANCZOS)


def zone_text(im, coloane=32, randuri=18):
    """Unde e scris pe poză (titlul și etichetele unei miniaturi): celule cu multe muchii tari și fine
    și cu litere pline (aproape albe, galbene sau roșii vii, ori foarte închise), unite în dreptunghiuri.
    Întoarce o listă de cutii [x0, y0, x1, y1] în fracțiuni din poză (0–1). Poze fără scris → []."""
    a = np.asarray(_mic(im, 640).convert("RGB"), np.float32)
    l = _lum(a)
    h, w = l.shape
    if h < randuri * 4 or w < coloane * 4:
        return []
    gx = np.abs(np.diff(l, axis=1))[:-1, :]
    gy = np.abs(np.diff(l, axis=0))[:, :-1]
    tari = (gx + gy) > 90                        # marginea dintre literă și fundal
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / (mx + 1e-3)
    plin = (l > 200) | (l < 25) | ((sat > 0.5) & (mx > 140))
    celule = np.zeros((randuri, coloane), bool)
    ch, cw = (h - 1) / randuri, (w - 1) / coloane
    for i in range(randuri):
        for j in range(coloane):
            ys, xs = slice(int(i * ch), int((i + 1) * ch)), slice(int(j * cw), int((j + 1) * cw))
            celule[i, j] = tari[ys, xs].mean() > 0.07 and plin[ys, xs].mean() > 0.12
    # o celulă singură e de obicei o frunză sau o stea; scrisul vine în rânduri de cel puțin 3 celule
    rand_ok = np.zeros_like(celule)
    for i in range(randuri):
        j = 0
        while j < coloane:
            if celule[i, j]:
                k = j
                while k + 1 < coloane and (celule[i, k + 1] or (k + 2 < coloane and celule[i, k + 2])):
                    k += 1
                if k - j + 1 >= 3:
                    rand_ok[i, j:k + 1] = True
                j = k + 1
            else:
                j += 1
    cutii, vazut = [], np.zeros_like(rand_ok)
    for i in range(randuri):                     # componente legate (vecini pe 8 direcții)
        for j in range(coloane):
            if rand_ok[i, j] and not vazut[i, j]:
                stiva, puncte = [(i, j)], []
                vazut[i, j] = True
                while stiva:
                    y, x = stiva.pop()
                    puncte.append((y, x))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            yy, xx = y + dy, x + dx
                            if 0 <= yy < randuri and 0 <= xx < coloane and rand_ok[yy, xx] and not vazut[yy, xx]:
                                vazut[yy, xx] = True
                                stiva.append((yy, xx))
                ys_, xs_ = [p[0] for p in puncte], [p[1] for p in puncte]
                cutii.append([max(0, min(xs_) - 0.5) / coloane, max(0, min(ys_) - 0.5) / randuri,
                              min(coloane, max(xs_) + 1.5) / coloane, min(randuri, max(ys_) + 1.5) / randuri])
    # o cutie uriașă e textură (iarbă, valuri, flori), nu titlu: o lăsăm pe dinafară
    cutii = [c for c in cutii if (c[2] - c[0]) * (c[3] - c[1]) <= 0.3]
    unite = True                                 # rândurile unui titlu (una sub alta) devin o singură cutie
    while unite:
        unite = False
        for a_ in range(len(cutii)):
            for b_ in range(a_ + 1, len(cutii)):
                A, B = cutii[a_], cutii[b_]
                if (min(A[2], B[2]) - max(A[0], B[0]) > -1 / coloane and
                        min(A[3], B[3]) - max(A[1], B[1]) > -1.5 / randuri):
                    cutii[a_] = [min(A[0], B[0]), min(A[1], B[1]), max(A[2], B[2]), max(A[3], B[3])]
                    del cutii[b_]
                    unite = True
                    break
            if unite:
                break
    cutii = [c for c in cutii if (c[2] - c[0]) * (c[3] - c[1]) <= 0.45]
    return [[round(v, 3) for v in c] for c in cutii]


def _colt_cu_scris(colt, cutii):
    """Colțul (ex. „jos-dreapta”, zona din semne_in_colturi) e atins de o cutie cu scris?"""
    y0, y1 = (0.80, 1.0) if colt.startswith("jos") else (0.0, 0.20)
    x0, x1 = (0.70, 1.0) if colt.endswith("dreapta") else (0.0, 0.30)
    return any(c[0] < x1 and c[2] > x0 and c[1] < y1 and c[3] > y0 for c in cutii)


def cutii_valide(cutii):
    """Din date de pe disc (neîncredere): doar cutii cu 4 numere finite, aduse în 0–1, cu x1 > x0 și y1 > y0."""
    import math
    bune = []
    for c in cutii if isinstance(cutii, list) else []:
        try:
            v = [float(x) for x in c]
        except (TypeError, ValueError):
            continue
        if len(v) != 4 or not all(math.isfinite(x) for x in v):
            continue
        x0, y0, x1, y1 = (min(1.0, max(0.0, x)) for x in v)
        if x1 - x0 > 0.005 and y1 - y0 > 0.005:
            bune.append([x0, y0, x1, y1])
    return bune


def acopera(im, cutii):
    """Umple cutiile cu scris cu poza de lângă ele, în oglindă (din partea cu cel mai mult loc), ca Ochiul
    să judece culorile, detaliile și lumina pozei, nu ale literelor și nici ale unei pete încețoșate."""
    if not cutii:
        return im
    w, h = im.size
    a = np.asarray(im.convert("RGB")).copy()
    for x0, y0, x1, y1 in sorted(cutii, key=lambda c: (c[2] - c[0]) * (c[3] - c[1])):
        X0, Y0, X1, Y1 = int(x0 * w), int(y0 * h), int(np.ceil(x1 * w)), int(np.ceil(y1 * h))
        bw, bh = X1 - X0, Y1 - Y0
        if bw <= 0 or bh <= 0:
            continue
        loc = {"dreapta": w - X1, "stânga": X0, "jos": h - Y1, "sus": Y0}
        parte = max(loc, key=lambda k: loc[k] / (bw if k in ("dreapta", "stânga") else bh))
        if loc[parte] < 2:
            continue
        ax = 1 if parte in ("dreapta", "stânga") else 0
        n = bw if ax else bh
        if parte == "dreapta":
            sursa = a[Y0:Y1, X1:X1 + bw]
        elif parte == "stânga":
            sursa = a[Y0:Y1, max(0, X0 - bw):X0]
        elif parte == "jos":
            sursa = a[Y1:Y1 + bh, X0:X1]
        else:
            sursa = a[max(0, Y0 - bh):Y0, X0:X1]
        inv = np.flip(sursa, ax)               # oglinda: pixelul de lângă cutie ajunge lipit de marginea ei
        dale = [inv if i % 2 == 0 else sursa for i in range(int(np.ceil(n / sursa.shape[ax])))]
        if parte in ("stânga", "sus"):         # dalele pornesc de la marginea dinspre sursă
            bloc = np.concatenate(dale, ax).take(range(n), ax)
        else:
            bloc = np.concatenate(dale[::-1], ax)
            bloc = bloc.take(range(bloc.shape[ax] - n, bloc.shape[ax]), ax)
        a[Y0:Y1, X0:X1] = bloc
    return Image.fromarray(a)


def pune_inapoi(nou, vechi, cutii):
    """După reparație, scrisul rămâne exact ca înainte (vigneta sau lumina nu-l întunecă), cu margini moi."""
    if not cutii:
        return nou
    w, h = nou.size
    vechi = vechi.convert("RGB").resize((w, h)) if vechi.size != (w, h) else vechi.convert("RGB")
    masca = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(masca)
    for x0, y0, x1, y1 in cutii:
        d.rectangle((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)), fill=255)
    masca = masca.filter(ImageFilter.GaussianBlur(max(2, w // 200)))
    return Image.composite(vechi, nou, masca)


def _claritate_zone(l, n=6):
    h, w = l.shape
    lap = np.abs(4 * l[1:-1, 1:-1] - l[:-2, 1:-1] - l[2:, 1:-1] - l[1:-1, :-2] - l[1:-1, 2:])
    z = np.zeros((n, n), np.float32)
    for i in range(n):
        for j in range(n):
            z[i, j] = lap[i * (h - 2) // n:(i + 1) * (h - 2) // n, j * (w - 2) // n:(j + 1) * (w - 2) // n].var()
    return z


# ---------------------------------------------------------------- analiza


def analizeaza(im, fara=None):
    """Tot ce vede Ochiul, plus nota (0–100), problemele și ce repară.
    Logo-ul dintr-un colț se scade din notă, dar focusul și adâncimea se măsoară fără el.
    fara: cutii cu scris de lăsat deoparte (miniaturi), [[x0, y0, x1, y1], …] în fracțiuni, sau "auto"."""
    im = im.convert("RGB")
    if fara == "auto":
        fara = zone_text(im)
    if fara:
        im = acopera(im, fara)
    marime_reala = im.size
    if min(im.size) < 32:                      # poze minuscule: mărite, ca hărțile să aibă ce măsura
        k = 32 / min(im.size)
        im = im.resize((max(32, round(im.width * k)), max(32, round(im.height * k))))
    benzi = benzi_margini(im)
    if benzi:                                  # fâșia plată nu se socotește în culori, focus, adâncime
        im = taie_benzi(im, benzi)
    # la miniaturi: logo-ul se caută pe poza întreagă (nu pe bucata tăiată), în colțurile fără scris
    semne = [c for c in semne_in_colturi(im) if not (fara and _colt_cu_scris(c, fara))]
    m = _mic(taie_colt(im, semne) if semne else im)
    a = np.asarray(m, np.float32)
    l = _lum(a)
    hsv = np.asarray(m.convert("HSV"), np.float32) / 255
    s, v = hsv[..., 1], hsv[..., 2]
    h = l.shape[0]

    p1, p50, p99 = np.percentile(l, [1, 50, 99])
    negru_ars, alb_ars = float((l <= 3).mean()), float((l >= 252).mean())
    gama = float(p99 - p1)

    # dominanta: media canalelor pe pixelii aproape gri (ce ar trebui să fie neutru)
    # cei mai puțin colorați 20% din pixeli (nori, piatră, zăpadă, umbre) ar trebui să fie neutri;
    # dacă și ei sunt colorați tare (cer albastru întreg, pădure deasă), nu judecăm dominanta
    vizibili = (v > 0.2) & (v < 0.97)
    dom_rb = dom_g = 0.0
    if vizibili.mean() > 0.2:
        prag = np.percentile(s[vizibili], 20)
        gri = vizibili & (s <= prag)
        if prag < 0.3 and gri.any():
            med = a[gri].mean(0)
            dom_rb, dom_g = float(med[0] - med[2]), float(med[1] - (med[0] + med[2]) / 2)
    # saturația adevărată: fără dominantă (o poză doar „îngălbenită” nu are culori vii)
    corectat = a - np.array([dom_rb / 2 - dom_g / 3, dom_g * 2 / 3, -dom_rb / 2 - dom_g / 3], np.float32)
    mx, mn = corectat.max(-1), corectat.min(-1)
    s = np.clip((mx - mn) / (np.abs(mx) + 1e-3), 0, 1)

    fin = np.abs(l - _blur(l, 2))
    micro = float(fin.mean())
    plat = fin < np.percentile(fin, 30)
    zgomot = float(np.median(np.abs(l - _blur(l, 1))[plat])) if plat.any() else 0.0

    zone = _claritate_zone(l)
    zi, zj = np.unravel_index(zone.argmax(), zone.shape)
    raport_focus = float(zone.max() / (np.median(zone) + 1e-6))

    treimi = [slice(0, h // 3), slice(h // 3, 2 * h // 3), slice(2 * h // 3, h)]
    contr = [float(l[t].std()) for t in treimi]
    sat = [float(s[t].mean()) for t in treimi]
    clar = [float(zone[:2].mean()), float(zone[2:4].mean()), float(zone[4:].mean())]
    # adâncime: departele (sus) mai moale, mai puțin contrastat; planul apropiat (jos) mai clar și mai viu,
    # sau un subiect clar pe fundal moale (adâncime de câmp)
    adanc = 0.0
    adanc += np.clip((contr[2] - contr[0]) / 30, 0, 1) * 30
    adanc += np.clip((sat[2] - sat[0]) / 0.2, 0, 1) * 15
    adanc += np.clip((clar[2] / (clar[0] + 1e-6) - 1) / 2, 0, 1) * 25
    adanc += np.clip((raport_focus - 2) / 6, 0, 1) * 30
    adanc = float(round(adanc))

    sal = harta_atentie(l)
    yi, xi = np.unravel_index(sal.argmax(), sal.shape)
    px_, py_ = xi / l.shape[1], yi / h
    treime = min(abs(px_ - x) + abs(py_ - y) for x in (1 / 3, 2 / 3, 0.5) for y in (1 / 3, 2 / 3, 0.5))
    # lumina duce ochiul: zona privirii e mai luminoasă decât restul pozei?
    masca = sal >= np.percentile(sal, 95)
    lumina_ochi = float((l[masca].mean() - l.mean()) / 255) if masca.any() else 0.0

    pal = paleta(a)
    rez = {
        "semne": semne,
        "benzi": benzi,
        "marime": f"{marime_reala[0]}x{marime_reala[1]}",
        "paleta": pal, "armonie": armonie(pal),
        "gama": {"negru": round(float(p1), 1), "mijloc": round(float(p50), 1), "alb": round(float(p99), 1),
                 "intindere": round(gama, 1), "negru_ars": round(negru_ars, 3), "alb_ars": round(alb_ars, 3)},
        "culoare": {"saturatie": round(float(s.mean()), 3), "stinse": round(float((s < 0.15).mean()), 3),
                    "dominanta_rosu_albastru": round(dom_rb, 1), "dominanta_verde": round(dom_g, 1)},
        "detalii": {"microcontrast": round(micro, 2), "zgomot": round(zgomot, 2)},
        "focus": {"zona": [int(zj), int(zi)], "raport": round(raport_focus, 1),
                  "adancime_camp": bool(raport_focus >= 5)},
        "adancime": adanc,
        "privire": {"x": round(float(px_), 2), "y": round(float(py_), 2), "pe_treimi": bool(treime < 0.12),
                    "lumina_duce_ochiul": round(lumina_ochi, 3)},
    }
    if fara:
        rez["text"] = fara
    rez["probleme"], rez["repara"], rez["nota"] = _verdict(rez)
    return rez


def _verdict(r):
    pr, rep, nota = [], [], 100.0
    if r.get("benzi"):
        pr.append(f"fâșie plată pe margine ({', '.join(r['benzi'])})")
        rep.append("taie_benzi")
        nota -= min(30, 300 * sum(r["benzi"].values()))     # cât e de mare fâșia
    if r.get("semne"):
        pr.append(f"pare un logo sau un scris în colț ({', '.join(r['semne'])})")
        rep.append("taie_colt")
        nota -= 40
    g, c, d = r["gama"], r["culoare"], r["detalii"]
    if g["intindere"] < 150:
        pr.append("poza e plată: negrele nu sunt negre și albele nu sunt albe")
        rep.append("niveluri")
        nota -= min(25, (150 - g["intindere"]) / 3)
    if g["alb_ars"] > 0.04:
        pr.append(f"{g['alb_ars']:.0%} din poză e alb ars (fără detalii)")
        nota -= min(15, g["alb_ars"] * 150)
    if g["negru_ars"] > 0.10:
        pr.append(f"{g['negru_ars']:.0%} din poză e negru fără detalii")
        nota -= min(10, g["negru_ars"] * 50)
    if abs(c["dominanta_rosu_albastru"]) > 20 or abs(c["dominanta_verde"]) > 14:
        spre = ("cald (galben/portocaliu)" if c["dominanta_rosu_albastru"] > 20 else
                "rece (albastru)" if c["dominanta_rosu_albastru"] < -20 else
                "verde" if c["dominanta_verde"] > 0 else "magenta")
        pr.append(f"culorile trag spre {spre}")
        rep.append("dominanta")
        nota -= 8
    if c["saturatie"] < 0.22 or c["stinse"] > 0.45:
        pr.append("culori stinse")
        rep.append("vibranta")
        nota -= min(20, (0.3 - c["saturatie"]) * 80 + 5)
    if d["microcontrast"] < 2.2:
        pr.append("puține detalii fine (textură moale)")
        rep.append("claritate")
        nota -= min(20, (2.2 - d["microcontrast"]) * 10)
    if d["zgomot"] > 4.5:
        pr.append("zgomot (granulație) în zonele netede")
        nota -= min(10, (d["zgomot"] - 4.5) * 3)
    if r["adancime"] < 25:
        pr.append("pare plată, fără prim-plan și depărtare")
        rep.append("adancime")
        nota -= 8
    if r["privire"]["lumina_duce_ochiul"] < -0.03:
        pr.append("lumina nu duce ochiul spre locul care atrage privirea")
        rep.append("lumina_spre_privire")
        nota -= 5
    return pr, rep, int(max(0, round(nota)))


# ---------------------------------------------------------------- repararea


def imbunatateste(im, an=None, putere=0.7, pasi=None):
    """Repară ce a găsit analiza, cu măsură (putere 0–1.5). Întoarce poza nouă și pașii făcuți.
    Dacă analiza a găsit scris (an["text"]), scrisul rămâne neatins."""
    im = im.convert("RGB")
    an = an or analizeaza(im)
    if an.get("text"):                         # miniatură: nu tăiem (ar muta scrisul) și scrisul rămâne neatins
        fara_taieri = [p for p in (pasi if pasi is not None else an["repara"]) if p not in ("taie_colt", "taie_benzi")]
        if not fara_taieri:
            return im, []
        nou, facut = imbunatateste(im, {**an, "text": None}, putere, fara_taieri)
        return (pune_inapoi(nou, im, an["text"]) if facut else nou), facut
    pasi = list(an["repara"]) if pasi is None else list(pasi)
    if putere <= 0 or not pasi:
        return im, []
    if not (set(pasi) - {"taie_colt", "taie_benzi"}) and not an.get("semne") and not an.get("benzi"):
        return im, []
    facut = []
    if "taie_benzi" in pasi and an.get("benzi"):
        im = taie_benzi(im, an["benzi"])
        facut.append("taie_benzi")
    if "taie_colt" in pasi and an.get("semne"):
        im = taie_colt(im, an["semne"])
        facut.append("taie_colt")
    a = np.asarray(im, np.float32)
    if "dominanta" in pasi:
        c = an["culoare"]
        k = np.array([-c["dominanta_rosu_albastru"] / 2, -c["dominanta_verde"], c["dominanta_rosu_albastru"] / 2],
                     np.float32)
        k[0] += c["dominanta_verde"] / 2
        k[2] += c["dominanta_verde"] / 2
        a += k * 0.6 * putere
        facut.append("dominanta")
    if "niveluri" in pasi:
        g = an["gama"]
        jos = g["negru"] * min(1.0, putere) * 0.9
        sus = 255 - (255 - g["alb"]) * min(1.0, putere) * 0.9
        a = (a - jos) * (255 / max(60.0, sus - jos))
        facut.append("niveluri")
    if "vibranta" in pasi:
        l = _lum(a)[..., None]
        mx, mn = a.max(-1, keepdims=True), a.min(-1, keepdims=True)
        sat = (mx - mn) / (mx + 1e-3)
        f = 1 + 0.45 * putere * (1 - np.clip(sat, 0, 1))        # culorile stinse cresc mai mult
        a = l + (a - l) * f
        facut.append("vibranta")
    a = np.clip(a, 0, 255).astype(np.uint8)
    out = Image.fromarray(a, "RGB")
    if "claritate" in pasi:
        r = max(2, round(im.width / 640 * 1.5))
        out = out.filter(ImageFilter.UnsharpMask(radius=r * 8, percent=int(35 * putere), threshold=2))  # claritate
        out = out.filter(ImageFilter.UnsharpMask(radius=r, percent=int(60 * putere), threshold=3))      # detalii
        facut.append("claritate")
    if "adancime" in pasi or "lumina_spre_privire" in pasi:
        w, h = out.size
        mw, mh = max(16, w // 8), max(16, h // 8)
        yy, xx = np.mgrid[0:mh, 0:mw].astype(np.float32)
        strat = np.zeros((mh, mw), np.float32)
        if "adancime" in pasi:       # planul apropiat (jos) puțin mai luminos și mai viu
            strat += np.clip((yy / mh - 0.55) / 0.45, 0, 1) * 0.06
            facut.append("adancime")
        if "lumina_spre_privire" in pasi:
            px, py = an["privire"]["x"], an["privire"]["y"]
            d = np.sqrt(((xx / mw - px) * w / h) ** 2 + (yy / mh - py) ** 2)
            strat += np.exp(-(d / 0.35) ** 2) * 0.10 - 0.03     # lumină blândă spre privire, margini ușor mai jos
            facut.append("lumina_spre_privire")
        m = Image.fromarray(np.clip((strat * putere + 0.5) * 255, 0, 255).astype(np.uint8), "L").resize(
            (w, h), Image.BILINEAR)
        k = np.asarray(m, np.float32)[..., None] / 255 - 0.5
        b = np.asarray(out, np.float32)
        out = Image.fromarray(np.clip(b * (1 + k * 2), 0, 255).astype(np.uint8), "RGB")
    return out, facut


def repara_sigur(im, an=None, putere=0.5):
    """Repară, dar păstrează reparația doar dacă nota nu scade (altfel rămâne doar tăierea logo-ului, dacă era).
    Întoarce (poza, pașii făcuți, nota de după)."""
    im = im.convert("RGB")
    an = an or analizeaza(im)
    nou, facut = imbunatateste(im, an, putere)
    if not facut:
        return im, [], an["nota"]
    nota = analizeaza(nou, an.get("text"))["nota"]
    if nota < an["nota"]:
        taieri = [p for p in facut if p in ("taie_benzi", "taie_colt")]
        if taieri:                             # tăierile rămân oricum; restul reparației nu
            nou, facut = imbunatateste(im, an, putere, pasi=taieri)
            return nou, facut, analizeaza(nou)["nota"]
        return im, [], an["nota"]
    return nou, facut, nota


def _ycc_stat(im):
    a = np.asarray(_mic(im, 320).convert("YCbCr"), np.float32).reshape(-1, 3)
    return a.mean(0), a.std(0) + 1e-3


def potriveste(im, ref, putere=0.6):
    """Culorile și lumina pozei-model (metoda Reinhard, pe luminozitate + două axe de culoare, YCbCr),
    amestecate cu `putere`. Forma și detaliile pozei rămân ale ei; se mută doar tonurile."""
    m_ref, s_ref = _ycc_stat(ref)
    m_im, s_im = _ycc_stat(im)
    ycc = np.asarray(im.convert("YCbCr"), np.float32)
    raport = np.clip(s_ref / s_im, 0.5, 2.0)                           # fără salturi extreme de contrast
    nou = (ycc - m_im) * raport + m_ref
    nou[..., 0] = ycc[..., 0] + (nou[..., 0] - ycc[..., 0]) * 0.7      # luminozitatea se mută mai puțin
    ycc = ycc + (nou - ycc) * float(np.clip(putere, 0, 1))
    return Image.fromarray(np.clip(ycc, 0, 255).astype(np.uint8), "YCbCr").convert("RGB")


def cuvinte_prompt(an):
    """Ce are poza-model, în cuvinte pentru generatorul AI (engleză)."""
    vii = [p["en"] for p in an["paleta"] if p["procent"] > 6][:4]
    c, g = an["culoare"], an["gama"]
    w = [f"color palette of {', '.join(dict.fromkeys(vii))}"] if vii else []
    if g["negru"] < 25 and g["alb"] > 220:
        w.append("deep blacks and bright clean highlights, high dynamic range")
    elif g["mijloc"] > 150:
        w.append("bright airy high-key light")
    elif g["mijloc"] < 70:
        w.append("dark low-key mood with glowing highlights")
    if c["saturatie"] > 0.45:
        w.append("rich saturated colors")
    elif c["saturatie"] < 0.2:
        w.append("soft muted colors")
    if c["dominanta_rosu_albastru"] > 14:
        w.append("warm golden color temperature")
    elif c["dominanta_rosu_albastru"] < -14:
        w.append("cool blue color temperature")
    h = {"analoagă": "harmonious analogous colors", "complementară": "complementary color contrast",
         "triadă": "vibrant triadic colors"}.get(an["armonie"])
    if h:
        w.append(h)
    if an["focus"]["adancime_camp"]:
        w.append("sharp subject with soft background bokeh, shallow depth of field")
    if an["detalii"]["microcontrast"] > 6:
        w.append("intricate fine detail")
    if an["adancime"] >= 50:
        w.append("strong sense of depth, clear foreground and distant background")
    return ", ".join(w)


# ---------------------------------------------------------------- foaie și text


def text_ro(an):
    p = ", ".join(f"{x['ro']} {x['procent']:.0f}%" for x in an["paleta"])
    rand = [f"Nota Ochiului: {an['nota']}/100 · {an['marime']}",
            f"Paleta: {p} (armonie {an['armonie']})",
            f"Gamă: negru {an['gama']['negru']:.0f}, alb {an['gama']['alb']:.0f} · saturație "
            f"{an['culoare']['saturatie']:.2f} · detalii fine {an['detalii']['microcontrast']:.1f}",
            f"Focus: zona {an['focus']['zona']} (de {an['focus']['raport']}× mai clară decât restul)"
            + (", fundal moale" if an["focus"]["adancime_camp"] else ""),
            f"Adâncime: {an['adancime']:.0f}/100 · privirea cade la x={an['privire']['x']}, y={an['privire']['y']}"
            + (" (pe treimi)" if an["privire"]["pe_treimi"] else "")]
    rand += [f"  ! {x}" for x in an["probleme"]] or ["  Nimic de reparat."]
    return "\n".join(rand)


def foaie(im, iesire, ref=None, putere=0.7, latime=640):
    an = analizeaza(im)
    dupa = potriveste(im, ref) if ref is not None else im
    dupa, facut = imbunatateste(dupa, analizeaza(dupa), putere)
    an2 = analizeaza(dupa)
    hh = round(latime * im.height / im.width)
    f = Image.new("RGB", (latime * 2, hh * 2 + 30), (14, 14, 14))
    f.paste(im.resize((latime, hh)), (0, 0))
    f.paste(dupa.resize((latime, hh)), (latime, 0))
    l = _lum(np.asarray(_mic(im), np.float32))
    sal = (harta_atentie(l) * 255).astype(np.uint8)
    f.paste(Image.fromarray(sal, "L").resize((latime, hh)).convert("RGB"), (0, hh))
    z = _claritate_zone(l)
    z = (z / (z.max() or 1) * 255).astype(np.uint8)
    f.paste(Image.fromarray(z, "L").resize((latime, hh), Image.NEAREST).convert("RGB"), (latime, hh))
    d = ImageDraw.Draw(f)
    try:
        from PIL import ImageFont
        font = ImageFont.truetype("DejaVuSans.ttf", 13)
    except OSError:
        font = None
    for x, y, t in [(6, 6, f"înainte {an['nota']}/100"), (latime + 6, 6, f"după {an2['nota']}/100: {', '.join(facut)}"),
                    (6, hh + 6, "unde cade privirea"), (latime + 6, hh + 6, "harta focusului (alb = clar)")]:
        if font is None:   # fără font cu diacritice: scriem fără ele
            t = t.translate(str.maketrans("ăâîșțĂÂÎȘȚ", "aaistAAIST"))
        d.rectangle([x - 4, y - 3, x + 8 + d.textlength(t, font=font), y + 15], fill=(0, 0, 0))
        d.text((x, y), t, fill=(255, 255, 255), font=font)
    pal = an["paleta"]
    x = 0
    for p in pal:
        w = round(latime * 2 * p["procent"] / 100)
        d.rectangle([x, hh * 2, x + w, hh * 2 + 30], fill=p["hex"])
        x += w
    f.save(iesire, quality=90)
    return iesire, an, an2


# ---------------------------------------------------------------- test


def test():
    rng = np.random.default_rng(3)
    w, h = 480, 270
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # poză „bună”: cer albastru, munte, prim-plan verde texturat și clar, soare cald în treime
    a = np.zeros((h, w, 3), np.float32)
    a[..., 0], a[..., 1], a[..., 2] = 70 + yy * 0.2, 120 + yy * 0.1, 220 - yy * 0.3
    munte = yy > (150 - 60 * np.exp(-((xx - 300) / 90) ** 2))
    a[munte] = [90, 110, 130]
    jos = yy > 200
    a[jos] = np.stack([40 + rng.normal(0, 30, jos.sum()), 150 + rng.normal(0, 40, jos.sum()),
                       50 + rng.normal(0, 25, jos.sum())], -1)
    a += 160 * np.exp(-(((xx - w / 3) ** 2 + (yy - h / 3) ** 2) / 300))[..., None] * np.array([1, 0.85, 0.5])
    buna = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    # poză „rea”: aceeași, ștearsă, gri și moale, cu dominantă galbenă
    b = np.asarray(buna.filter(ImageFilter.GaussianBlur(2)), np.float32)
    b = 128 + (b - 128) * 0.35
    b = _lum(b)[..., None] * 0.85 + b * 0.15 + np.array([22, 14, -20])
    rea = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8))
    ab, ar = analizeaza(buna), analizeaza(rea)
    assert ab["nota"] > ar["nota"] + 20, (ab["nota"], ar["nota"], ar["probleme"])
    for k in ("niveluri", "vibranta", "claritate", "dominanta"):
        assert k in ar["repara"], (k, ar["repara"])
    rep, facut = imbunatateste(rea, ar, 0.9)
    an2 = analizeaza(rep)
    assert an2["nota"] > ar["nota"] + 10 and rep.size == rea.size, (ar["nota"], an2["nota"], an2["probleme"])
    assert an2["gama"]["intindere"] > ar["gama"]["intindere"] + 40
    assert imbunatateste(buna, ab, 0)[1] == []
    # un scris în colțul de jos-dreapta (ca „pollinations.ai”) e găsit și tăiat
    from PIL import ImageDraw as _D
    cu_semn = buna.filter(ImageFilter.GaussianBlur(1)).copy()
    dr = _D.Draw(cu_semn)
    for i in range(12):
        dr.text((w - 150 + i * 11, h - 14), "W", fill=(255, 255, 255))
    ac = analizeaza(cu_semn)
    assert ac["semne"] and "taie_colt" in ac["repara"], ac["semne"]
    taiat, f2 = imbunatateste(cu_semn, ac, 0.5, pasi=["taie_colt"])
    assert f2 == ["taie_colt"] and taiat.size == cu_semn.size and not analizeaza(taiat)["semne"]
    assert not ab["semne"], ab["semne"]
    # --json merge (fără tipuri numpy), poze minuscule și cu transparență nu pică
    json.dumps(ab)
    analizeaza(Image.new("RGB", (1, 1), (90, 120, 200)))
    rgba = buna.convert("RGBA")
    assert imbunatateste(rgba, analizeaza(rgba), 0.5)[0].mode == "RGB"
    # o fâșie albă pe margine (ca la generatorul gratuit) e găsită și tăiată, proporția rămâne
    a_b = np.asarray(buna).copy()
    a_b[-14:] = 235
    cu_banda = Image.fromarray(a_b)
    an_b = analizeaza(cu_banda)
    assert "jos" in an_b["benzi"] and "taie_benzi" in an_b["repara"], an_b["benzi"]
    fara, f3 = imbunatateste(cu_banda, an_b, 0.5, pasi=["taie_benzi"])
    assert f3 == ["taie_benzi"] and fara.size == cu_banda.size and not benzi_margini(fara)
    assert not ab["benzi"], ab["benzi"]
    # fără alarme false: zăpadă netedă jos sub copaci întunecați nu e o fâșie lăsată de generator
    a_z = np.asarray(buna).astype(np.float32).copy()
    a_z[-16:] = 240 + rng.normal(0, 5, a_z[-16:].shape)          # zăpada reală are textură
    assert "jos" not in benzi_margini(Image.fromarray(np.clip(a_z, 0, 255).astype(np.uint8))), "zăpada nu e fâșie"
    # repararea sigură nu lasă niciodată nota să scadă
    for poza in (buna, rea, cu_semn):
        a0 = analizeaza(poza)
        _, _, n1 = repara_sigur(poza, a0)
        assert n1 >= a0["nota"] or a0["semne"], (a0["nota"], n1)
    # paleta și numele culorilor
    nume = [p["ro"] for p in ab["paleta"]]
    assert any("albastru" in n or "indigo" in n or "cyan" in n for n in nume), nume
    # poza-model: o poză neon pe negru mută poza spre negru adânc și culori reci
    neon = np.zeros((h, w, 3), np.float32)
    neon[..., 2] = 60 * np.exp(-((xx - 240) ** 2 + (yy - 135) ** 2) / 8000) + 10
    neon[(np.abs(xx - yy * 1.7) < 6)] = [0, 255, 230]
    neon[(np.abs(xx + yy * 1.7 - 480) < 6)] = [255, 120, 0]
    model = Image.fromarray(np.clip(neon, 0, 255).astype(np.uint8))
    pot = potriveste(buna, model, 0.8)
    assert np.asarray(pot, np.float32).mean() < np.asarray(buna, np.float32).mean() - 20
    cuv = cuvinte_prompt(analizeaza(model))
    assert "deep blacks" in cuv or "low-key" in cuv, cuv
    # privirea cade lângă soare, iar foaia se face
    assert abs(ab["privire"]["x"] - 1 / 3) < 0.2 and abs(ab["privire"]["y"] - 1 / 3) < 0.25, ab["privire"]
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        foaie(rea, Path(d) / "f.jpg", ref=model)
        assert (Path(d) / "f.jpg").stat().st_size > 5000
    # mare: 4K se analizează repede (pe copia mică)
    import time
    t = time.monotonic()
    analizeaza(buna.resize((3840, 2160)))
    assert time.monotonic() - t < 3, "analiza 4K trebuie să fie sub 3 s"
    # miniatură: scris mare alb pe poză → găsit; după reparație, scrisul rămâne exact; poza fără scris → []
    sys.path.insert(0, str(Path(__file__).parent))
    import miniatura
    cutii = []
    mini = miniatura.fa_miniatura(rea, "Golden Vineyards", "3 HOURS", "4K", cutii=cutii)
    assert len(cutii) == 2 and all(0 <= v <= 1 for c in cutii for v in c), cutii
    gasite = zone_text(mini)
    assert gasite, "zone_text trebuie să găsească titlul miniaturii"
    assert zone_text(buna) == [], "poza fără scris nu are zone de text"
    an_m = analizeaza(mini, cutii)
    assert an_m["text"] == cutii
    # etichetele stau în colț: nu e „logo”, iar nota pozei de sub scris nu scade față de miniatura întreagă
    mini_buna = miniatura.fa_miniatura(buna, "Golden Vineyards", "3 HOURS", "4K")
    an_b, an_b0 = analizeaza(mini_buna, cutii), analizeaza(mini_buna)
    assert not an_b["semne"] and an_b["nota"] >= an_b0["nota"] - 5, (an_b["nota"], an_b0["nota"], an_b["probleme"])
    assert cutii_valide([[0.9, 0.9, 0.1, 0.1], ["nan", 0, 1, 1], [0, 0], [1e5, -3, 0.5, 0.5], "x"]) == []
    assert cutii_valide([[0.1, 0.2, 0.5, 0.6], [-1, 0, 2, 0.5]]) == [[0.1, 0.2, 0.5, 0.6], [0.0, 0.0, 1.0, 0.5]]

    dupa_m, facut_m = imbunatateste(mini, an_m, 1.2)
    a_m, b_m = np.asarray(mini, np.float32), np.asarray(dupa_m, np.float32)
    x0, y0, x1, y1 = cutii[1]
    w_, h_ = mini.size
    ys, xs = slice(int(y0 * h_) + 6, int(y1 * h_) - 6), slice(int(x0 * w_) + 6, int(x1 * w_) - 6)
    assert facut_m and np.abs(a_m[ys, xs] - b_m[ys, xs]).mean() < 1.0, "scrisul trebuie să rămână neatins"
    assert np.abs(a_m - b_m).mean() > 1.0, "restul pozei trebuie reparat"
    assert not {"taie_colt", "taie_benzi"} & set(facut_m), "la miniaturi nu se taie (ar muta scrisul)"
    print(f"TEST OK: poza bună {ab['nota']}/100, poza ștearsă {ar['nota']} → reparată {an2['nota']} "
          f"({', '.join(facut)}); poză-model neon → „{cuv[:60]}…”")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("poza", nargs="?")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--repara", metavar="IESIRE")
    ap.add_argument("--referinta", metavar="MODEL", help="poza-model: culorile și lumina ei")
    ap.add_argument("--putere", type=float, default=0.7)
    ap.add_argument("--prompt", action="store_true", help="cuvinte pentru generatorul AI, din această poză")
    ap.add_argument("--foaie", metavar="IESIRE")
    ap.add_argument("--miniatura", action="store_true",
                    help="poza are scris (miniatură): Ochiul judecă doar poza de sub text și nu atinge scrisul la reparat")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.poza:
        ap.error("spune poza (vezi --help)")
    im = deschide(a.poza)
    ref = deschide(a.referinta) if a.referinta else None
    if a.foaie:
        _, an, an2 = foaie(im, a.foaie, ref, a.putere)
        print(f"{a.foaie}: {an['nota']} → {an2['nota']}/100")
        return
    fara = None
    if a.miniatura:                            # miniatura.py lasă lângă poză unde a scris (mai sigur decât ghicitul)
        lang = Path(str(a.poza) + ".text.json")
        try:
            fara = cutii_valide(json.loads(lang.read_text())["cutii"]) or "auto" if lang.exists() else "auto"
        except (ValueError, KeyError, TypeError) as e:
            print(f"{lang.name} stricat ({e}); caut scrisul singur", file=sys.stderr)
            fara = "auto"
    an = analizeaza(im, fara)
    if a.prompt:
        print(cuvinte_prompt(an))
        return
    if a.repara:
        nou = potriveste(im, ref) if ref is not None else im
        an_n = analizeaza(nou, an.get("text")) if fara else analizeaza(nou)
        nou, facut = imbunatateste(nou, an_n, a.putere)
        nou.save(a.repara, quality=93, subsampling=0)
        print(f"{a.repara}: {an['nota']} → {analizeaza(nou, an.get('text'))['nota']}/100 ({', '.join(facut) or 'nimic de reparat'})"
              + (f" · scrisul lăsat neatins: {len(an['text'])} zone" if an.get("text") else ""))
        return
    print(json.dumps(an, ensure_ascii=False, indent=1) if a.json else text_ro(an))


if __name__ == "__main__":
    main()
