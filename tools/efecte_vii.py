#!/usr/bin/env python3
"""Tablou viu: petale, frunze, licurici sau ceață care se mișcă lin peste un clip sau o poză, gratuit, fără AI.

Învățat din clipurile de relaxare pe care le-a trimis Igor (cascadă cu petale de cireș, poartă-lună cu frunze care
plutesc, grădină de noapte cu licurici, lac cu ceață): fundalul stă pe loc, doar câteva lucruri mici se mișcă încet.
Toate sunt desenate aici (nu sunt luate de nicăieri).

  python3 tools/efecte_vii.py clip.mp4 out.mp4 --efect petale
  python3 tools/efecte_vii.py poza.jpg out.mp4 --efect licurici,ceata --secunde 20
  python3 tools/efecte_vii.py --test

Efecte: petale (petale adevărate, în culoarea florilor din poză; se întorc lin în aer, cele apropiate sunt mai mari
și puțin neclare), fluturi (printre flori, jos în cadru), frunze (verzi și aurii), licurici (lumini calde care clipesc,
pentru noapte), ceata (văl alb care trece încet prin partea de jos). Se pot pune mai multe, despărțite prin virgulă.
Cu --efect auto, petalele și fluturii apar doar pe pozele cu flori (1 ian 2027, Igor: „la munți petale nu sunt”).
puf = puf de păpădie care se ridică din iarbă și pleacă în bătaia vântului. Petalele se desprind mai ales de pe
flori, iar fluturii se așază din când în când 2-4 s pe o floare. Auto întreabă o dată pe poză Ochiul scenei
(tools/ochi_scena.py, Gemini gratuit) dacă vede cascadă, râu, flori, păpădii sau lumini aprinse; fără el alege prudent.
Efectele „cer viu” (tools/efecte_cer.py, din clipurile Pinterest de pe 31 dec): stele, aurora, pasari, raze, sclipiri,
apa_luminoasa, lumini_calde. --efect auto = robotul alege singur după ce vede în poză.

Camera (--camera), măsurată în aceleași clipuri: fix (implicit), apropiere (se apropie lin ~0,6%/s),
spirala (se apropie și se rotește încet, cel mult 3°), orbita (alunecă puțin într-o parte și se rotește ~1°, ca o
dronă care ocolește). Toate pornesc și se opresc lin, fără tremur; marginile nu se văd niciodată.
Reguli (Igor e sensibil la mișcare): fără tremur; totul cade sau plutește încet.
"""
import argparse
import json
import math
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fluturi  # noqa: E402
from fluturi import are_sunet, info_video, lipeste, neted  # noqa: E402
from efecte_cer import EFECTE_CER, PRAG_FLORI, CerViu, aspect_vis, ce_efecte_vad, flori_vad, puncte_flori  # noqa: E402

EFECTE_VECHI = ("petale", "frunze", "licurici", "ceata", "fluturi", "puf")
EFECTE = EFECTE_VECHI + EFECTE_CER
CAMERE = ("fix", "apropiere", "spirala", "orbita")
CULORI = {
    "petale": [(255, 196, 214), (252, 214, 226), (255, 182, 203), (250, 230, 236)],
    "frunze": [(96, 150, 60), (130, 170, 70), (200, 160, 50), (180, 110, 40)],
}
UNGHIURI = 24                  # câte rotiri desenăm o dată pentru fiecare formă
INTOARCERI = 10                # câte trepte are întoarcerea unei petale (de la plină la muchie)
MARIME_FLUTURE = 0.045         # cât de lat e un fluture față de cadru (de departe, printre flori)


def forma(efect, marime, culoare):
    """O petală (vezi petala) sau o frunză (ovală cu nervură), RGBA, cu umbră moale pe margine."""
    if efect == "petale":
        return petala(marime, culoare)
    s = max(6, int(marime))
    im = Image.new("RGBA", (s * 2, s * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = s
    d.ellipse((c - s * 0.38, c - s * 0.9, c + s * 0.38, c + s * 0.9), fill=culoare + (240,))
    d.line((c, c - s * 0.85, c, c + s * 0.98), fill=tuple(int(v * 0.6) for v in culoare) + (220,), width=max(1, s // 10))
    return im.filter(ImageFilter.GaussianBlur(max(0.4, s / 28)))


def petala(marime, culoare, spate=False, curb=1.0, crestata=True):
    """Petală de floare (RGBA, desenată de 4 ori mai mare și micșorată): bază îngustă și mai colorată, vârf lat și
    rotunjit (cu o crestătură mică la cireș), scobită (o parte mai luminoasă), marginea translucidă, nervuri fine
    din bază. `curb` o îndoaie puțin într-o parte, `spate` e fața de dedesubt (puțin mai ștearsă)."""
    S = 4
    L = max(12, int(marime * S))
    W = L
    cx = W / 2
    # conturul (jumătate dreaptă, y de la bază -0.5 la vârf +0.5), apoi oglindit
    dr = [(0.025, -0.49), (0.07, -0.40), (0.15, -0.24), (0.22, -0.04), (0.255, 0.16), (0.245, 0.32), (0.19, 0.44),
          (0.09, 0.495), (0.035, 0.485)]
    # ordonat: crestătura (sus) -> marginea dreaptă până la bază -> marginea stângă înapoi sus
    contur = [(0.0, 0.455 if crestata else 0.5)] + list(reversed(dr)) + [(0.0, -0.5)] + [(-x, y) for x, y in dr]
    poly = [(cx + x * W + 0.10 * W * (y) ** 2 * curb, L / 2 - y * L) for x, y in neted(contur, 8)]      # vârful sus în imagine
    m = Image.new("L", (W, L), 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(S * 0.6))
    mask = np.asarray(m, np.float32) / 255
    yy, xx = np.mgrid[0:L, 0:W].astype(np.float32)
    v = 1 - yy / L                                                   # 0 la bază, 1 la vârf
    bend = 0.10 * W * (v - 0.5) ** 2 * curb
    u = (xx - cx - bend) / (0.25 * W)                                # -1..1 de-a latul
    c = np.array(culoare, np.float32)
    alb = np.array([255, 252, 250], np.float32)
    baza = c * 0.78 + np.array([12, -6, 6], np.float32)
    varf = c + (alb - c) * 0.2
    k = np.clip(v, 0, 1)[..., None] ** 0.7
    col = baza * (1 - k) + varf * k
    # curbura: o parte puțin mai luminoasă (petala e scobită), mijlocul puțin mai închis pe lung
    col *= (1 + 0.16 * np.clip(u, -1, 1) - 0.05 * np.exp(-u * u * 6) * (1 - v))[..., None]
    # marginea: mai deschisă și mai transparentă (lumina trece prin ea)
    inside = np.asarray(m.filter(ImageFilter.GaussianBlur(S * 2.2)), np.float32) / 255
    rim = np.clip((0.75 - inside) / 0.5, 0, 1) * (mask > 0.05)
    col = col * (1 - 0.25 * rim[..., None]) + alb * 0.25 * rim[..., None]
    # nervuri fine care pornesc din bază și se desfac în evantai
    nerv = Image.new("L", (W, L), 0)
    dn = ImageDraw.Draw(nerv)
    for a in np.linspace(-0.9, 0.9, 7):
        pts = []
        for t in np.linspace(0, 1, 12):
            yb = L * (0.98 - 0.85 * t)
            xb = cx + a * 0.22 * W * math.sin(t * math.pi * 0.55) * (1 + 0.2 * t) + 0.10 * W * (0.5 - yb / L) ** 2 * curb
            pts.append((xb, yb))
        dn.line(pts, fill=255, width=max(1, S // 2))
    nerv = np.asarray(nerv.filter(ImageFilter.GaussianBlur(S * 0.5)), np.float32) / 255 * (1 - v) ** 0.5
    col = col * (1 - 0.16 * nerv[..., None])
    if spate:
        col = col * 0.9 + alb * 0.04
    alpha = mask * (0.93 - 0.35 * rim) * (0.88 + 0.12 * (1 - v))
    rgba = np.dstack([np.clip(col, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    return im.resize((max(3, int(marime)), max(3, int(marime))), Image.LANCZOS)


def culori_petale(culori_flori):
    """Culorile petalelor după florile din poză (mai deschise: petala e subțire și lumina trece prin ea) și una
    aproape albă; fără flori, cireșul roz de până acum."""
    if not culori_flori:
        return list(CULORI["petale"])
    out = []
    for c in culori_flori[:2]:
        c = np.array(c, np.float32)
        gri = c.mean()
        c = np.clip(gri + (c - gri) * 1.4, 0, 255)                   # puțin mai vie
        if c[0] > c[2] + 60 and c[1] > c[2] + 60:                      # galben-măsliniu: spre galben curat, să nu
            c = c + (np.array([255, 214, 70], np.float32) - c) * 0.4   # pară frunzulițe pe iarbă
        out.append(tuple(int(v) for v in c + (255 - c) * 0.1))
    return out + [(250, 242, 246)]


def sprite_petala(b, lat, spate, unghi):
    """Petala bucății `b`, îngustată cât e de întoarsă (`lat` 0..1; cel puțin o muchie subțire) și rotită."""
    p = petala(b.marime, b.culoare, spate=spate, curb=b.curb, crestata=b.crestata)
    p = p.resize((max(2, int(round(p.width * max(0.12, lat)))), p.height), Image.LANCZOS)
    if b.neclar:
        pad = int(b.neclar * 3) + 1
        q = Image.new("RGBA", (p.width + 2 * pad, p.height + 2 * pad), (0, 0, 0, 0))
        q.paste(p, (pad, pad))
        p = q.filter(ImageFilter.GaussianBlur(b.neclar))
    return p.rotate(unghi, resample=Image.BICUBIC, expand=True)


def lumina(marime):
    """Un licurici: punct cald cu halou moale (se adună peste cadru, ca lumina)."""
    s = max(6, int(marime))
    y, x = np.mgrid[-s:s, -s:s].astype(np.float32)
    r = np.sqrt(x * x + y * y) / s
    a = np.clip(np.exp(-r * r * 9) + 0.9 * np.exp(-r * r * 60), 0, 1)
    return np.stack([a * 255, a * 230, a * 120], -1).astype(np.float32)


class Bucata:
    """Petală / frunză / licurici cu drumul lui: cade (sau plutește), se leagănă și se rotește lin."""

    def __init__(self, rnd, efect, W, H, t0, durata, culori=None, de_pe=None):
        self.efect, self.t0, self.durata = efect, t0, durata
        self.x0 = rnd.uniform(-0.05, 1.05) * W
        self.intrare = 0.0                                          # secunde în care apare (se desprinde de pe floare)
        if efect == "puf":
            # puful de păpădie: se ridică încet din iarbă și pleacă în bătaia vântului (toate în aceeași parte)
            self.x0, self.y0 = (de_pe[0] * W, de_pe[1] * H) if de_pe else (rnd.uniform(-0.05, 1.0) * W,
                                                                             rnd.uniform(0.15, 0.8) * H)
            self.vx = rnd.uniform(0.025, 0.055) * W
            self.vy = -rnd.uniform(0.015, 0.04) * H
            aproape = rnd.random() ** 2.5
            self.marime = round((0.022 + 0.026 * aproape) * W / 3) * 3
            self.neclar = round(max(0.0, aproape - 0.55) * 4, 1)
            self.intrare = 1.5
        elif efect == "licurici":
            self.y0 = rnd.uniform(0.35, 0.95) * H
            self.vx, self.vy = rnd.uniform(-0.012, 0.012) * W, rnd.uniform(-0.01, 0.004) * H
            self.marime = rnd.uniform(0.014, 0.024) * W
        else:
            self.y0 = -0.06 * H
            self.vy = rnd.uniform(0.045, 0.085) * H                  # cel mult ~12 s să treacă de sus până jos
            self.vx = rnd.uniform(0.005, 0.03) * W * rnd.choice((-1, 1))
            self.marime = rnd.uniform(0.02, 0.036) * W
            self.culoare = rnd.choice(culori or CULORI[efect])
            if efect == "petale":
                # adâncime: cele mai multe petale sunt departe (mici, încete), câteva trec aproape de cameră (mari,
                # mai repede și puțin neclare, ca într-o fotografie cu fundal estompat)
                aproape = rnd.random() ** 2.2
                self.marime = round((0.018 + 0.022 * aproape) * W / 3) * 3        # în trepte: mai puține desene
                self.vy *= 0.75 + 0.5 * aproape
                self.neclar = round(max(0.0, aproape - 0.6) * 4, 1)          # 0 … 1,6 px
                self.intoarcere = rnd.uniform(0.12, 0.32)                     # întoarceri pe secundă (lin)
                self.faza_int = rnd.uniform(0, 2 * math.pi)
                self.curb = rnd.choice((-1, 1)) * rnd.uniform(0.4, 1.0)
                self.crestata = rnd.random() < 0.5
                if de_pe:                                           # se desprinde de pe o floare și cade de acolo
                    self.x0, self.y0 = de_pe[0] * W, de_pe[1] * H
                    self.vy *= 0.8
                    self.intrare = 0.8
        self.leagan = rnd.uniform(0.02, 0.05) * W
        self.f = rnd.uniform(0.15, 0.35)
        self.faza = rnd.uniform(0, 2 * math.pi)
        self.rot = rnd.uniform(-40, 40)

    def stare(self, t):
        u = t - self.t0
        if u < 0 or u > self.durata:
            return None
        x = self.x0 + self.vx * u + self.leagan * math.sin(2 * math.pi * self.f * u + self.faza)
        y = self.y0 + self.vy * u + (self.leagan * 0.3 * math.cos(2 * math.pi * self.f * 0.7 * u) if self.efect == "licurici" else 0)
        if self.efect == "licurici":
            clipire = 0.5 + 0.5 * math.sin(2 * math.pi * 0.35 * u + self.faza)
            intrare = min(1.0, u / 1.5, (self.durata - u) / 1.5)
            return x, y, 0.0, max(0.0, clipire ** 2 * intrare)
        if self.efect == "puf":                                     # plutește: se leagănă puțin, abia se rotește
            y += self.leagan * 0.25 * math.sin(2 * math.pi * self.f * 0.6 * u + self.faza)
            return x, y, 12 * math.sin(2 * math.pi * self.f * 0.5 * u + self.faza), min(1.0, u / self.intrare)
        unghi = self.rot * u + 25 * math.sin(2 * math.pi * self.f * u + self.faza)
        return x, y, unghi, min(1.0, u / self.intrare) if self.intrare else 1.0

    def latime(self, t):
        """Petala se întoarce încet în aer: 1 = o vedem întreagă, 0 = din muchie, negativ = fața de dedesubt."""
        return math.cos(2 * math.pi * self.intoarcere * (t - self.t0) + self.faza_int)


def program(efect, W, H, secunde, nr, seed, culori=None, flori=None):
    """Cine apare și când: aproximativ `nr` bucăți în cadru în fiecare moment, intrate pe rând. `flori`: locuri cu
    flori (fracțiuni x, y); de acolo se desprind cele mai multe petale și se ridică puful."""
    rnd = random.Random(f"{seed}-{efect}")
    medie = {"licurici": 14.0, "puf": 30.0}.get(efect, 1.14 / 0.065)   # cât stă o bucată în cadru, în medie (secunde)
    pas = medie / max(1, nr)
    bucati, t = [], -medie                                     # unele sunt deja în cadru la început
    while t < secunde:
        de_pe = None
        if flori and efect in ("petale", "puf") and rnd.random() < (0.6 if efect == "petale" else 0.8) and t >= 0:
            de_pe = rnd.choice(flori)
        b = Bucata(rnd, efect, W, H, t, medie, culori, de_pe)
        if efect == "puf":
            b.durata = min((1.08 * W - b.x0) / b.vx, (b.y0 + 0.08 * H) / -b.vy)   # până iese în dreapta sau sus
        elif efect != "licurici":
            b.durata = (1.14 * H - max(0.0, b.y0)) / b.vy         # până iese pe jos
        bucati.append(b)
        t += pas * rnd.uniform(0.5, 1.5)
    return bucati


def puf_papadie(marime):
    """Un fir de puf de păpădie (RGBA, desenat de 4 ori mai mare): sămânța mică maro, codița subțire și umbrela de
    fire albe, fine, care lasă lumina să treacă."""
    S = 4
    L = max(12, int(marime * S))
    im = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = L / 2, L * 0.36                                   # centrul umbrelei
    raza = L * 0.34
    for k in range(34):                                        # firele, în evantai larg, mai dese spre margini
        a = math.radians(-170 + 340 * (k + 0.5) / 34 + 6 * math.sin(k * 2.3))
        lung = raza * (0.78 + 0.22 * math.sin(k * 1.7) ** 2)
        x1, y1 = cx + lung * math.sin(a), cy - lung * math.cos(a) * 0.62
        d.line([(cx, cy), (x1, y1)], fill=(255, 255, 252, 210), width=max(1, S // 2))
        d.ellipse([x1 - S * 0.8, y1 - S * 0.8, x1 + S * 0.8, y1 + S * 0.8], fill=(255, 255, 255, 230))
    d.line([(cx, cy), (cx, L * 0.78)], fill=(225, 220, 205, 190), width=max(1, S // 2))      # codița
    d.ellipse([cx - L * 0.022, L * 0.78, cx + L * 0.022, L * 0.9], fill=(120, 92, 60, 230))     # sămânța
    halou = im.filter(ImageFilter.GaussianBlur(S * 2.5))         # strălucire moale în lumină
    im = Image.alpha_composite(Image.alpha_composite(halou, halou), im)
    return im.resize((max(3, int(marime)), max(3, int(marime))), Image.LANCZOS)


def textura_ceata(W, H, seed):
    """Văl de ceață de două ori mai lat decât cadrul (se plimbă încet spre dreapta), mai des jos, transparent sus."""
    rnd = np.random.default_rng(seed)
    w, h = max(8, W // 24), max(8, H // 24)
    zg = sum(np.asarray(Image.fromarray((rnd.random((h // k + 2, 2 * w // k + 2)) * 255).astype(np.uint8))
                        .resize((2 * w, h), Image.BICUBIC), np.float32) / 255 / k for k in (1, 2, 4))
    zg = np.asarray(Image.fromarray((np.clip(zg / zg.max(), 0, 1) * 255).astype(np.uint8))
                    .resize((2 * W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(W / 60)), np.float32) / 255
    jos = np.clip((np.arange(H, dtype=np.float32) / H - 0.35) / 0.65, 0, 1)[:, None] ** 1.3
    v = np.clip((zg - 0.2) * 1.8, 0, 1) * jos * 0.55
    return np.concatenate([v[:, :W], v[:, :W][:, ::-1]], axis=1)     # a doua jumătate e oglinda primei: bucla nu sare


def scala_fara_margini(W, H, unghi_grade):
    """Cât trebuie mărită imaginea ca, rotită cu `unghi_grade`, să acopere tot cadrul (fără colțuri negre)."""
    a = math.radians(abs(unghi_grade))
    c, s = math.cos(a), math.sin(a)
    return max((W * c + H * s) / W, (W * s + H * c) / H)


def lin(x):
    """0..1 -> 0..1, pornește și se oprește lin (fără smucitură)."""
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def miscare_camera(camera, t, durata, W, H):
    """(zoom, unghi în grade, deplasare x în fracțiuni din lățime) la momentul t. Viteze măsurate în clipuri:
    apropiere ~0,6%/s (cel mult +12%), rotire ~0,25-1°/s (cel mult 3°), orbita alunecă ~4% din lățime."""
    if camera == "fix":
        return 1.0, 0.0, 0.0
    p = lin(t / max(1e-3, durata))
    if camera == "apropiere":
        return 1.0 + min(0.12, 0.006 * durata) * p, 0.0, 0.0
    if camera == "spirala":
        unghi = min(3.0, 0.25 * durata) * p
        return max(1.0 + min(0.12, 0.006 * durata) * p, scala_fara_margini(W, H, unghi)), unghi, 0.0
    unghi = -min(2.0, 0.12 * durata) * p                        # orbita: alunecă spre stânga și se înclină puțin
    dx = 0.04 * p
    return scala_fara_margini(W, H, unghi) / (1 - 2 * dx) + 0.004, unghi, dx


def camera_pe_cadru(cadru, zoom, unghi, dx):
    """Aplică mișcarea camerei pe un cadru (PIL, bicubic: lin, fără zimți)."""
    if zoom == 1.0 and unghi == 0.0 and dx == 0.0:
        return cadru
    H, W = cadru.shape[:2]
    a = math.radians(unghi)
    c, s = math.cos(a) / zoom, math.sin(a) / zoom
    cx, cy = W / 2 + dx * W, H / 2
    # pentru fiecare pixel din ieșire, de unde îl luăm din imaginea de intrare (rotit în jurul centrului)
    coef = (c, s, cx - c * W / 2 - s * H / 2, -s, c, cy + s * W / 2 - c * H / 2)
    return np.asarray(Image.fromarray(cadru).transform((W, H), Image.AFFINE, coef, resample=Image.BICUBIC))


def pregateste(efecte, baza, W, H, durata, nr, seed):
    """Bucățile (petale, frunze, licurici, puf) și fluturii pentru efectele cerute. Cu poza (`baza`): petalele iau
    culoarea florilor și se desprind de pe ele, puful se ridică din iarbă, fluturii se așază din când în când pe o
    floare."""
    flori, culori = [], None
    if baza is not None and any(e in efecte for e in ("petale", "fluturi", "puf")):
        flori = puncte_flori(baza, seed=seed)
        if "petale" in efecte:                                     # fără flori văzute: cireșul roz de până acum
            culori = culori_petale(flori_vad(baza)[1])
    bucati = [b for e in efecte if e in EFECTE_VECHI and e not in ("ceata", "fluturi")
              for b in program(e, W, H, durata, nr if e != "licurici" else nr + 4, seed,
                               culori if e == "petale" else None, flori if e in ("petale", "puf") else None)]
    zbor = []
    if "fluturi" in efecte:                                        # fluturii zboară jos, printre flori, nu pe cer
        zbor = fluturi.program(W, H, durata, max(1, min(3, nr // 4)), MARIME_FLUTURE, seed, zona=(0.4, 0.88))
        rnd = random.Random(f"{seed}-popas")
        jos = [p for p in flori if 0.35 < p[1] < 0.95 and 0.06 < p[0] < 0.94]
        for f in zbor:
            if not jos or rnd.random() >= 0.6:                     # cei mai mulți se opresc pe o floare
                continue
            stop = rnd.uniform(2.0, 4.0) if durata >= 12 else rnd.uniform(1.5, 2.5)
            bune = []                                              # flori unde apucă să stea și să plece în scenă
            for x, y in rnd.sample(jos, min(40, len(jos))):
                d1 = math.hypot(x - f.a[0], y - f.a[1])
                d2 = math.hypot(f.b[0] - x, f.b[1] - y)
                sosire = f.durata * min(0.8, max(0.2, d1 / max(1e-6, d1 + d2)))
                if f.t0 + sosire + stop + 1.0 <= durata:
                    bune.append((x, y))
            if bune:
                f.se_aseaza(*rnd.choice(bune), rnd, stop=stop)
    return bucati, zbor


def aplica(efecte, intrare, iesire, secunde=None, nr=10, seed=1, crf=18, camera="fix", aspect=0.0):
    """aspect: 0..1, cât de tare se pune aspectul „de vis” (umbre ridicate, culori vii, strălucire) din efecte_cer."""
    efecte = [e.strip() for e in (efecte.split(",") if isinstance(efecte, str) else efecte) if e.strip()]
    aspect = min(1.0, max(0.0, float(aspect)))
    if camera not in CAMERE:
        raise ValueError(f"cameră necunoscută: {camera}; alege din {', '.join(CAMERE)}")
    auto = "auto" in efecte
    efecte = [e for e in efecte if e != "auto"]
    rele = [e for e in efecte if e not in EFECTE]
    if (not efecte and not auto) or rele:
        raise ValueError(f"efect necunoscut: {rele or efecte}; alege din {', '.join(EFECTE)} sau auto")
    intrare, iesire = Path(intrare), Path(iesire)
    e_poza = intrare.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
    if e_poza:
        im = Image.open(intrare).convert("RGB")
        W, H = im.width // 2 * 2, im.height // 2 * 2
        baza, fps, durata, sursa = np.asarray(im.crop((0, 0, W, H))), 30.0, float(secunde or 15), None
        vazute = ce_efecte_vad(baza) if auto else []              # robotul se uită la poza adevărată, înainte de aspect
        baza = aspect_vis(baza, aspect)
    else:
        W, H, fps, durata = info_video(intrare)
        durata = min(durata, secunde) if secunde else durata
        sursa = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(intrare), "-t", f"{durata:.3f}", "-f", "rawvideo",
                                  "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    nr = max(1, min(30, nr))
    if auto and e_poza:
        efecte = list(dict.fromkeys(efecte + vazute))
    bucati, zbor = pregateste(efecte, np.asarray(im.crop((0, 0, W, H))), W, H, durata, nr, seed) if e_poza else ([], [])
    cer = None                                                    # efectele „cer viu”: pregătite pe primul cadru
    ceata = textura_ceata(W, H, seed) if "ceata" in efecte else None
    sprite, glow, desen_fluture = {}, {}, {}
    sunet = [] if e_poza or not are_sunet(intrare) else ["-i", str(intrare), "-map", "0:v", "-map", "1:a", "-c:a", "copy"]
    harta = ["-map", "0:v"] if not sunet else []
    enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                            "-r", f"{fps:.5f}", "-i", "-", *sunet, *harta, "-c:v", "libx264", "-preset", "medium",
                            "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-shortest", str(iesire)],
                           stdin=subprocess.PIPE)
    n, marime_cadru, scrise = int(round(durata * fps)), W * H * 3, 0
    try:
        for i in range(n):
            if sursa:
                buf = sursa.stdout.read(marime_cadru)
                if len(buf) < marime_cadru:
                    break
                cadru = np.frombuffer(buf, np.uint8).reshape(H, W, 3).copy()
                if aspect > 0:
                    cadru = aspect_vis(cadru, aspect)
            else:
                cadru = baza.copy()
            t = i / fps
            if i == 0 and auto and not e_poza:
                noi = [e for e in ce_efecte_vad(cadru) if e not in efecte]
                efecte = list(dict.fromkeys(efecte + noi))
            if i == 0 and not e_poza:                                   # la clip: după primul cadru (florile din el)
                bucati, zbor = pregateste(efecte, cadru, W, H, durata, nr, seed)
            if i == 0 and any(e in EFECTE_CER for e in efecte):
                cer = CerViu(efecte, cadru, durata, nr, seed)
            if cer is not None:
                cadru = cer.deseneaza(cadru, t)
            if ceata is not None:                                       # vălul trece încet: o lățime în ~3 minute
                dx = int((t * W / 180.0) % (2 * W))
                a = np.take(ceata, np.arange(dx, dx + W) % (2 * W), axis=1)[..., None]
                cadru = (cadru * (1 - a) + 235 * a).astype(np.uint8)
            if len(sprite) > 3000:                                      # clipuri lungi: memoria nu crește la nesfârșit
                sprite.clear()
            for b in bucati:
                st = b.stare(t)
                if st is None:
                    continue
                x, y, unghi, tarie = st
                if b.efect == "licurici":
                    k = int(b.marime)
                    if k not in glow:
                        glow[k] = lumina(b.marime)
                    g = glow[k] * tarie
                    h, w = g.shape[:2]
                    x0, y0 = int(x - w / 2), int(y - h / 2)
                    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
                    if X1 > X0 and Y1 > Y0:
                        z = cadru[Y0:Y1, X0:X1].astype(np.float32) + g[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
                        cadru[Y0:Y1, X0:X1] = np.clip(z, 0, 255).astype(np.uint8)
                    continue
                treapta = int(unghi % 360 / (360 / UNGHIURI))
                if b.efect == "puf":
                    k = ("puf", int(b.marime), treapta, b.neclar)
                    if k not in sprite:
                        p = puf_papadie(b.marime)
                        if b.neclar:
                            p = p.filter(ImageFilter.GaussianBlur(b.neclar))
                        sprite[k] = p.rotate(treapta * 360 / UNGHIURI, resample=Image.BICUBIC, expand=True)
                    lipeste(cadru, sprite[k], x, y, tarie)
                    continue
                if b.efect == "petale":
                    lat = b.latime(t)
                    k = ("petale", int(b.marime), b.culoare, treapta, round(abs(lat) * INTOARCERI), lat < 0, b.curb > 0,
                         b.crestata, b.neclar)
                    if k not in sprite:
                        sprite[k] = sprite_petala(b, k[4] / INTOARCERI, k[5], treapta * 360 / UNGHIURI)
                else:
                    k = (b.efect, int(b.marime), b.culoare, treapta)
                    if k not in sprite:
                        sprite[k] = forma(b.efect, b.marime, b.culoare).rotate(treapta * 360 / UNGHIURI,
                                                                               resample=Image.BICUBIC, expand=True)
                lipeste(cadru, sprite[k], x, y, tarie)
            for f in zbor:
                st = f.stare(t)
                if st is None:
                    continue
                x, y, unghi, faza = st
                k = ("fluture", f.specie, int(f.marime), int(faza * fluturi.FAZE) % fluturi.FAZE, int(unghi) // 6)
                if k not in sprite:
                    if k[:4] not in desen_fluture:                          # desenul o dată, apoi doar rotit
                        desen_fluture[k[:4]] = fluturi.deseneaza_fluture(f.marime, f.specie, k[3] / fluturi.FAZE)
                    sprite[k] = desen_fluture[k[:4]].rotate(k[4] * 6, resample=Image.BICUBIC, expand=True)
                lipeste(cadru, sprite[k], x, y)
            cadru = camera_pe_cadru(cadru, *miscare_camera(camera, t, durata, W, H))
            enc.stdin.write(cadru.tobytes())
            scrise += 1
    finally:
        enc.stdin.close()
        enc.wait()
        if sursa:
            sursa.stdout.close()
            sursa.wait()
    if enc.returncode != 0:
        raise RuntimeError("ffmpeg nu a putut scrie clipul cu efecte")
    if sursa and sursa.returncode != 0 and scrise < n - 2:
        raise RuntimeError(f"ffmpeg s-a oprit la citirea clipului ({scrise} din {n} cadre)")
    return {"fisier": str(iesire), "efecte": efecte, "bucati": len(bucati), "secunde": round(durata, 1), "marime": [W, H],
            "camera": camera}


def efecte_din_text(text):
    """Ce efecte cere un text (românește sau englezește); [] dacă niciunul."""
    t = (text or "").lower()
    reguli = {"petale": ("petal", "cireș", "cires", "sakura", "cherry blossom"),
              "frunze": ("frunze care cad", "frunze care plutesc", "falling leaves", "floating leaves", "frunze plutind"),
              "licurici": ("licurici", "firefl"),
              "puf": ("păpădi", "papadi", "dandelion"),
              "ceata": ("ceață", "ceata", "negur", "mist", "misty", "fog", "foggy"),
              "stele": ("stele", "starry", "stars", "milky way", "calea lactee", "galax", "night sky", "cer înstelat"),
              "aurora": ("aurora", "northern lights", "aurora boreal", "lumini nordice"),
              "pasari": ("stol", "flock of birds", "flying birds", "păsări zbur", "pasari zbur", "birds flying"),
              "raze": ("god rays", "sun rays", "sunbeam", "raze de soare", "raze", "moonlight", "lumina lunii"),
              "sclipiri": ("sparkl", "glitter", "sclipi", "fairy", "magical", "magic", "basm"),
              "apa_luminoasa": ("biolumin", "glowing waves", "glowing water", "valuri luminoase", "apă luminoasă", "apa luminoasa"),
              "apa_curge": ("waterfall", "cascad", "river", "stream", "râu", "pârâu", "parau", "fountain", "fântân"),
              "lumini_calde": ("lantern", "felinar", "campfire", "foc de tabără", "cabin", "caban", "candle", "lumânăr")}
    return [e for e, cuv in reguli.items() if any(re.search(r"\b" + re.escape(c), t) and
                                                   (e != "ceata" or re.search(r"\b" + re.escape(c) + r"\b", t)) for c in cuv)]


def test():
    import os
    import ochi_scena
    os.environ["EFECTE_AI"] = "0"                                   # testele nu întreabă Gemini
    assert efecte_din_text("Cascadă cu petale de cireș și ceață") == ["petale", "ceata", "apa_curge"]
    assert efecte_din_text("dandelion meadow") == ["puf"]
    assert efecte_din_text("starry beach with aurora borealis") == ["stele", "aurora"]
    assert abs(scala_fara_margini(1080, 1920, 0) - 1) < 1e-9 and scala_fara_margini(1080, 1920, 3) > 1.08
    for cam in CAMERE:                                               # pornește și se oprește lin, fără salt
        z0, a0, _ = miscare_camera(cam, 0, 10, 1080, 1920)
        z1, a1, _ = miscare_camera(cam, 10, 10, 1080, 1920)
        zm, am, _ = miscare_camera(cam, 5.0, 10, 1080, 1920)
        zn, an, _ = miscare_camera(cam, 5.033, 10, 1080, 1920)
        assert abs(zn - zm) < 0.002 and abs(an - am) < 0.05, cam
        assert abs(a1) <= 3.0 and z1 <= 1.2 and z1 >= scala_fara_margini(1080, 1920, a1) - 1e-6, cam
    for (w, h) in ((108, 192), (192, 108), (150, 150)):
        cadru = np.full((h, w, 3), 200, np.uint8)
        for cam in CAMERE:
            for dur in (5, 15, 60, 600):
                for t in (0.0, dur * 0.5, dur):
                    c = camera_pe_cadru(cadru, *miscare_camera(cam, t, dur, w * 10, h * 10))
                    assert c.min() > 150, f"{cam} {w}x{h} t={t}/{dur}: margine neagră ({c.min()})"
    assert efecte_din_text("night garden with fireflies") == ["licurici"]
    # petala arată a petală: lungă (nu pată rotundă), plină la mijloc, translucidă pe margine, mai închisă la bază
    p = np.asarray(petala(120, (190, 150, 235)), np.float32)
    plin = p[..., 3] > 40
    ys, xs = np.nonzero(plin)
    assert (xs.max() - xs.min()) < 0.7 * (ys.max() - ys.min()), "petala e prea rotundă"
    assert p[..., 3].max() > 200 and 0 < np.median(p[..., 3][plin]) < 250
    sus, jos = p[ys.min() + 8, int(xs.mean()), :3].mean(), p[ys.max() - 8, int(xs.mean()), :3].mean()
    assert jos < sus, "baza petalei trebuie să fie mai colorată (mai închisă) decât vârful"
    mov = culori_petale([(160, 127, 185)])
    assert mov[0][2] > mov[0][1] + 20 and mov[0][0] > mov[0][1], f"florile mov dau petale liliachii: {mov}"
    assert culori_petale([]) == CULORI["petale"]
    # robotul pune petale și fluturi doar unde vede flori: pajiște verde cu flori mov mici, nu pe munte, lac sau toamnă
    from efecte_cer import ce_efecte_vad as vad, flori_vad as flori
    rnd = np.random.default_rng(4)
    pajiste = np.zeros((540, 960, 3), np.uint8)
    pajiste[:] = (110, 150, 70)
    pajiste[:180] = (150, 190, 235)
    for _ in range(260):
        x, y = int(rnd.integers(0, 950)), int(rnd.integers(230, 530))
        pajiste[y:y + 7, x:x + 7] = (165, 120, 215)
    munte = np.zeros((540, 960, 3), np.uint8)
    munte[:] = (150, 190, 235)
    munte[200:] = (95, 105, 110)
    munte[380:] = (40, 110, 160)
    toamna = np.zeros((540, 960, 3), np.uint8)
    toamna[:] = (210, 120, 30)
    toamna[:150] = (160, 200, 240)
    parte, culori = flori(pajiste)
    assert parte >= PRAG_FLORI and culori and culori[0][2] > culori[0][1], (parte, culori)
    assert {"petale", "fluturi"} <= set(vad(pajiste)), vad(pajiste)
    for nume, poza in (("munte", munte), ("toamna", toamna)):
        assert flori(poza)[0] < PRAG_FLORI and not {"petale", "fluturi"} & set(vad(poza)), (nume, vad(poza))
    assert "lumini_calde" not in vad(toamna), "ziua, frunzele de toamnă în soare nu pâlpâie"
    # cu Ochiul scenei (Gemini, aici simulat): cascada curge, puful de păpădie zboară, felinarul aprins pâlpâie
    vechi = ochi_scena.vede
    try:
        raspuns = dict.fromkeys(ochi_scena.CAMPURI, False)
        ochi_scena.vede = lambda b: dict(raspuns, cascada=True)
        assert "apa_curge" in vad(munte), vad(munte)
        ochi_scena.vede = lambda b: dict(raspuns, flori=True, papadii=True)
        assert {"petale", "fluturi", "puf"} <= set(vad(pajiste)), vad(pajiste)
        ochi_scena.vede = lambda b: dict(raspuns, lumini_aprinse=True)
        assert "lumini_calde" in vad(toamna), vad(toamna)
        ochi_scena.vede = lambda b: dict(raspuns)                  # Ochiul nu vede flori: nici petale
        assert not {"petale", "apa_curge", "lumini_calde"} & set(vad(pajiste)), vad(pajiste)
    finally:
        ochi_scena.vede = vechi
    # petalele se desprind de pe flori, fluturii se așază pe una, puful se ridică din iarbă
    bucati, zbor = pregateste(["petale", "fluturi", "puf"], pajiste, 960, 540, 30, 10, 2)
    pet = [b for b in bucati if b.efect == "petale" and b.t0 >= 0]
    assert sum(b.y0 > 0 for b in pet) >= len(pet) * 0.3, "petalele trebuie să pornească și de pe flori"
    pf = [b for b in bucati if b.efect == "puf"]
    assert pf and all(b.vy < 0 and b.vx > 0 for b in pf), "puful urcă și pleacă în bătaia vântului"
    asezati = [f for f in zbor if f.popas is not None]
    assert asezati, "cel puțin un fluture se așază pe o floare"
    f = asezati[0]
    t_stat = f.t0 + f.popas[1] + f.popas[2] / 2
    assert f.pe_floare(t_stat) and f.poz(t_stat) == f.poz(t_stat + 0.3), "pe floare stă pe loc"
    x, y = f.poz(t_stat)
    assert abs(x / 960 - f.popas[0][0]) < 0.01 and f.stare(t_stat)[3] <= 0.42
    im_puf = np.asarray(puf_papadie(90), np.float32)
    assert im_puf[..., 3].max() > 100 and (im_puf[..., 3] > 30).mean() < 0.5, "puful e fin, nu o pată"
    assert efecte_din_text("lac liniștit") == [] and efecte_din_text("mystic mistic forest") == []
    with tempfile.TemporaryDirectory() as d:
        poza = Path(d) / "poza.jpg"
        y, x = np.mgrid[0:640, 0:360]
        Image.fromarray(np.stack([30 + y // 10, 50 + x // 8, 70 + 0 * x], -1).astype(np.uint8)).save(poza)
        for ef in ("petale", "frunze", "licurici,ceata", "fluturi", "puf"):
            out = Path(d) / f"{ef.replace(',', '_')}.mp4"
            r = aplica(ef, poza, out, secunde=6, nr=8, seed=3)
            W, H, fps, dur = info_video(out)
            assert (W, H) == (360, 640) and abs(dur - 6) < 0.3, (ef, W, H, dur)
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                                 capture_output=True, check=True).stdout
            v = np.frombuffer(raw, np.uint8).reshape(-1, 640, 360).astype(np.float32)
            dif = [float(np.abs(v[i + 1] - v[i]).mean()) for i in range(0, len(v) - 1, 5)]
            assert max(dif) > 0.03, f"{ef}: nu se mișcă nimic"
            assert max(dif) < 5, f"{ef}: se mișcă prea mult din cadru ({max(dif):.2f})"
            assert r["efecte"] == ef.split(",")
        noapte = np.zeros((640, 360, 3), np.uint8)               # cer de noapte albastru, apă jos, o fereastră caldă
        noapte[:400] = np.stack([10 + y[:400] // 40, 20 + y[:400] // 30, 70 + y[:400] // 10], -1).clip(0, 255)
        noapte[460:] = (30, 80, 170)
        noapte[410:450, 100:160] = (255, 170, 60)
        Image.fromarray(noapte).save(Path(d) / "noapte.png")
        for ef, cam in (("stele,aurora", "fix"), ("pasari,raze,sclipiri", "apropiere"),
                        ("apa_luminoasa,lumini_calde,apa_curge", "spirala"), ("auto", "orbita")):
            out = Path(d) / f"cer_{cam}.mp4"
            r = aplica(ef, Path(d) / "noapte.png", out, secunde=4, nr=8, seed=2, camera=cam, aspect=0.8)
            W, H, fps, dur = info_video(out)
            assert (W, H) == (360, 640) and abs(dur - 4) < 0.3, (ef, W, H, dur)
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                                 capture_output=True, check=True).stdout
            v = np.frombuffer(raw, np.uint8).reshape(-1, 640, 360, 3).astype(np.float32)
            dif = [float(np.abs(v[i + 1] - v[i]).mean()) for i in range(0, len(v) - 1, 5)]
            assert max(dif) > 0.03, f"{ef}: nu se mișcă nimic"
            assert max(dif) < 8, f"{ef}: se mișcă prea mult ({max(dif):.2f})"
            colturi = v[-1][[0, 0, -1, -1], [0, -1, 0, -1]]
            assert colturi[:2].mean() > 5, f"{cam}: colț negru sus (camera a scos marginea la vedere)"
            if ef == "auto":
                assert "stele" in r["efecte"] and "lumini_calde" in r["efecte"], r["efecte"]
        try:
            aplica("stele", poza, Path(d) / "x.mp4", secunde=2, camera="tremur")
            raise AssertionError("trebuia să refuze o cameră necunoscută")
        except ValueError:
            pass
        try:
            aplica("zapada", poza, Path(d) / "x.mp4", secunde=2)
            raise AssertionError("trebuia să refuze un efect necunoscut")
        except ValueError:
            pass
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", str(poza), "-f", "lavfi", "-i",
                        "sine=f=440:d=3", "-t", "3", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-shortest",
                        str(Path(d) / "c.mp4")], check=True)
        aplica("petale", Path(d) / "c.mp4", Path(d) / "c2.mp4")
        assert are_sunet(Path(d) / "c2.mp4"), "sunetul s-a pierdut"
    print("efecte_vii: test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare", nargs="?")
    ap.add_argument("iesire", nargs="?")
    ap.add_argument("--efect", default="petale", help=f"{', '.join(EFECTE)} sau auto (mai multe cu virgulă)")
    ap.add_argument("--camera", default="fix", choices=CAMERE, help="fix, apropiere, spirala sau orbita")
    ap.add_argument("--aspect", type=float, default=0.0, help="0..1: aspectul „de vis” (culori vii, strălucire)")
    ap.add_argument("--secunde", type=float)
    ap.add_argument("--nr", type=int, default=10, help="câte bucăți deodată în cadru (1-30)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.intrare or not a.iesire:
        ap.error("dă intrarea (clip sau poză) și ieșirea")
    try:
        print(json.dumps(aplica(a.efect, a.intrare, a.iesire, a.secunde, a.nr, a.seed, camera=a.camera, aspect=a.aspect), ensure_ascii=False))
    except ValueError as e:
        ap.error(str(e))


if __name__ == "__main__":
    sys.exit(main())
