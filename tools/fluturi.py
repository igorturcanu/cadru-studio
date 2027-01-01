#!/usr/bin/env python3
"""Fluturi care zboară peste un clip (sau peste o poză), gratuit, fără AI.

Ca în clipurile mari de relaxare: poza stă pe loc (nimic nu tremură), doar câțiva fluturi trec lin prin cadru,
cu bătăi de aripi și planări, pe drumuri curbe, apoi ies din cadru și vin alții. Fluturii sunt desenați aici
(nu sunt luați de nicăieri): monarh portocaliu, albastru, alb și galben-lămâie.

  python3 tools/fluturi.py clip.mp4 clip_fluturi.mp4              # peste un clip (sunetul rămâne)
  python3 tools/fluturi.py poza.jpg clip.mp4 --secunde 20          # o poză care prinde viață
  python3 tools/fluturi.py clip.mp4 out.mp4 --nr 2 --marime 0.05   # mai puțini, mai mici
  python3 tools/fluturi.py --test

Reguli (Igor e sensibil la mișcare): fără zoom și fără tremur pe fundal; fluturii zboară încet (cel mult o șeptime din
lățime pe secundă) și cel mult 4 deodată.
"""
import argparse
import json
import math
import random
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# culorile aripilor: (aripa de sus, aripa de jos, marginea, petele)
SPECII = {
    "monarh": ((235, 120, 20), (245, 150, 40), (25, 18, 15), (250, 245, 235)),
    "albastru": ((40, 120, 235), (80, 170, 250), (15, 25, 60), (220, 240, 255)),
    "alb": ((248, 246, 238), (240, 238, 228), (120, 110, 100), (255, 255, 255)),
    "lamaie": ((250, 220, 60), (252, 235, 110), (120, 90, 20), (255, 250, 220)),
}
FAZE = 16                      # câte poziții de aripi desenăm o dată (apoi doar le alegem)


def neted(puncte, pasi=10):
    """Curbă închisă lină (Catmull-Rom) prin puncte: aripi rotunde, nu colțuroase."""
    out, n = [], len(puncte)
    for i in range(n):
        p0, p1, p2, p3 = (puncte[(i + k) % n] for k in (-1, 0, 1, 2))
        for k in range(pasi):
            t = k / pasi
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t
                                    + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in (0, 1)))
    return out


MODEL = {                      # modelul aripilor: banda de pe margine, nervurile (opacitate, grosime), vârf negru, pete
    "monarh": dict(banda=0.16, vene=(230, 2.2), varf=False, pete=True),
    "albastru": dict(banda=0.20, vene=(120, 1.0), varf=False, pete=True),
    "alb": dict(banda=0.0, vene=(70, 0.8), varf=True, pete=False),
    "lamaie": dict(banda=0.0, vene=(90, 0.8), varf=False, pete=False)}


def deseneaza_fluture(marime, specie, faza):
    """Un fluture la poziția `faza` (0..1) a bătăii de aripi, privit de sus, cu capul în sus. RGBA, pătrat.
    Aripile au culoarea mai închisă lângă corp, granulație fină de solzi, nervuri și modelul speciei (banda neagră
    cu pete albe la monarh și la cel albastru, vârful negru la cel alb)."""
    sus, jos, margine, pete = SPECII[specie]
    md = MODEL[specie]
    zg = np.random.default_rng(sorted(SPECII).index(specie))        # aceeași granulație la fiecare rulare
    S = 4
    L = int(marime * S)
    deschidere = 0.22 + 0.78 * abs(math.cos(math.pi * faza))
    cx, cy = L / 2, L / 2
    yy, xx = np.mgrid[0:L, 0:L].astype(np.float32)
    rgb = np.zeros((L, L, 3), np.float32)
    alpha = np.zeros((L, L), np.float32)
    ar_sus = [(0.025, -0.03), (0.10, -0.24), (0.27, -0.40), (0.47, -0.45), (0.48, -0.33), (0.41, -0.15), (0.24, -0.05), (0.08, 0.0)]
    ar_jos = [(0.03, 0.04), (0.17, 0.05), (0.29, 0.10), (0.31, 0.21), (0.22, 0.31), (0.11, 0.33), (0.04, 0.20)]
    for puncte, culoare, raza in ((ar_jos, jos, 0.33), (ar_sus, sus, 0.52)):
        for semn in (-1, 1):
            def p(x, y):
                return (cx + semn * x * deschidere * L, cy + y * L)
            poly = neted([p(x, y) for x, y in puncte])
            m = Image.new("L", (L, L), 0)
            ImageDraw.Draw(m).polygon(poly, fill=255)
            mk = np.asarray(m, np.float32) / 255
            # cât de departe de margine (0 pe margine, 1 înăuntru)
            ad = np.asarray(m.filter(ImageFilter.GaussianBlur(L * 0.035)), np.float32) / 255
            # distanța de la corp, în unități de aripă (nu depinde de deschidere)
            dx = (xx - cx) / max(1e-3, deschidere * L)
            dy = (yy - cy) / L
            r = np.sqrt(dx * dx + dy * dy) / raza
            c = np.array(culoare, np.float32)
            col = c * (0.55 + 0.45 * np.clip(r / 0.45, 0, 1))[..., None]          # mai închis lângă corp (solzi de păr)
            col = col * (1 + 0.12 * np.clip(1 - r, 0, 1))[..., None] * 0.97
            banda = np.clip((0.5 + md["banda"] * 2.2 - ad) / 0.06, 0, 1) if md["banda"] else np.zeros_like(ad)
            col = col * (1 - banda[..., None]) + np.array(margine, np.float32) * banda[..., None]
            if md["varf"] and raza > 0.4:                                          # vârful negru al fluturelui alb
                varf = (np.sqrt((dx * semn - 0.46) ** 2 + (dy + 0.42) ** 2) < 0.13).astype(np.float32)
                col = col * (1 - varf[..., None]) + np.array([55, 50, 48], np.float32) * varf[..., None]
            col = col * (1 + 0.05 * (zg.random((L, L)) - 0.5))[..., None]                     # solzii: granulație fină
            rgb = rgb * (1 - mk[..., None]) + col * mk[..., None]
            alpha = np.maximum(alpha, mk)
    im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")
    d = ImageDraw.Draw(im)
    for semn in (-1, 1):
        def p(x, y):
            return (cx + semn * x * deschidere * L, cy + y * L)
        vene = [((0.03, -0.02), (0.20, -0.26), (0.44, -0.43)), ((0.03, -0.02), (0.22, -0.18), (0.46, -0.30)),
                ((0.03, -0.02), (0.22, -0.10), (0.40, -0.16)), ((0.04, 0.0), (0.18, -0.03), (0.28, -0.06)),
                ((0.04, 0.04), (0.16, 0.12), (0.27, 0.20)), ((0.04, 0.05), (0.12, 0.18), (0.19, 0.29)),
                ((0.04, 0.05), (0.07, 0.18), (0.10, 0.31))]
        for v in vene:
            d.line([p(*q) for q in v], fill=tuple(int(x * 0.8) for x in margine) + (md['vene'][0],), width=max(1, int(L / 150 * md['vene'][1])), joint="curve")
        for x, y, rr in (() if not md['pete'] else ((0.45, -0.41, 0.011), (0.465, -0.36, 0.009), (0.45, -0.30, 0.008), (0.40, -0.44, 0.009),
                         (0.26, 0.27, 0.010), (0.29, 0.20, 0.009), (0.19, 0.31, 0.009), (0.30, 0.13, 0.008))):
            a, b = p(x, y)
            r_ = rr * L * max(0.45, deschidere)
            d.ellipse([a - r_, b - r_, a + r_, b + r_], fill=pete + (230,))
    corp = (40, 32, 28, 255)
    for k in range(7):                                                   # abdomenul pe segmente
        y0 = cy + (-0.02 + k * 0.03) * L
        w = 0.021 * L * (1 - k * 0.07)
        d.ellipse([cx - w, y0, cx + w, y0 + 0.04 * L], fill=tuple(int(v * (1 + 0.05 * (k % 2))) for v in corp[:3]) + (255,))
    d.ellipse([cx - 0.028 * L, cy - 0.15 * L, cx + 0.028 * L, cy + 0.01 * L], fill=(55, 45, 38, 255))       # toracele, păros
    d.ellipse([cx - 0.026 * L, cy - 0.205 * L, cx + 0.026 * L, cy - 0.145 * L], fill=corp)                  # capul
    for semn in (-1, 1):
        a = (cx + semn * 0.01 * L, cy - 0.2 * L)
        b = (cx + semn * 0.075 * L, cy - 0.35 * L)
        d.line([a, ((a[0] + b[0]) / 2 + semn * 0.01 * L, (a[1] + b[1]) / 2), b], fill=corp, width=max(1, L // 140), joint="curve")
        d.ellipse([b[0] - 0.007 * L, b[1] - 0.009 * L, b[0] + 0.007 * L, b[1] + 0.009 * L], fill=corp)
    im = im.filter(ImageFilter.GaussianBlur(S * 0.3))
    return im.resize((int(marime), int(marime)), Image.LANCZOS)


class Fluture:
    def __init__(self, rnd, W, H, marime, t0, durata, zona=(0.15, 0.85)):
        self.rnd = rnd
        self.specie = rnd.choice(list(SPECII))
        self.marime = marime * rnd.uniform(0.8, 1.15)
        self.t0, self.durata = t0, durata
        # intră pe o margine, iese pe alta; drumul e o curbă lină (sume de sinusuri cu faze întâmplătoare)
        stanga = rnd.random() < 0.5
        self.a = np.array([-0.08 if stanga else 1.08, rnd.uniform(*zona)])      # zona: între ce înălțimi zboară (0 sus, 1 jos)
        self.b = np.array([1.08 if stanga else -0.08, rnd.uniform(*zona)])
        self.unde = [(rnd.uniform(0.03, 0.08), rnd.uniform(0.6, 1.6), rnd.uniform(0, 6.3)) for _ in range(3)]
        self.bataie = rnd.uniform(3.2, 4.5)                 # bătăi de aripi pe secundă (lin, nu agitat)
        self.faza0 = rnd.uniform(0, 1)
        self.W, self.H = W, H
        self.popas = None

    def se_aseaza(self, x, y, rnd, stop=None):
        """Pe drum se așază 2-4 s pe floarea din (x, y) (fracțiuni din cadru), cu aripile care se deschid și se
        închid încet, apoi pleacă mai departe. Timpul de zbor se împarte după lungimea celor două bucăți de drum,
        ca fluturele să nu zboare mai repede decât ceilalți; doar se adaugă oprirea."""
        stop = rnd.uniform(2.0, 4.0) if stop is None else stop
        p = np.array([x, y - 0.012])
        d1, d2 = float(np.linalg.norm(p - self.a)), float(np.linalg.norm(self.b - p))
        sosire = self.durata * min(0.8, max(0.2, d1 / max(1e-6, d1 + d2)))
        self.popas = (p, sosire, stop, rnd.uniform(-12, 12))
        self.durata += stop

    @staticmethod
    def _franeaza(s, c=0.7):
        """De la 0 la 1: merge constant, apoi pe ultimii 30% încetinește până la oprire (viteza 0 la capăt)."""
        v = 2 / (1 + c)
        return v * s if s < c else v * c + v * (s - c) - v * (s - c) ** 2 / (2 * (1 - c))

    def _pe_drum(self, a, b, s, faza, aterizeaza):
        """Un punct pe drumul de la a la b (s de la 0 la 1). Spre floare frânează lin până la oprire, de pe floare
        pornește lin; undele se sting la capete, fără smucituri."""
        s_lin = self._franeaza(s) if aterizeaza else 1 - self._franeaza(1 - s)
        x, y = a + (b - a) * s_lin
        stinge = math.sin(math.pi * s) ** 2 * min(1.0, float(np.linalg.norm(b - a)) / 1.16)   # drum scurt: unde mici
        for amp, f, ph in self.unde:
            y += amp * math.sin(2 * math.pi * f * (s + faza) + ph) * 0.6 * stinge
            x += amp * 0.4 * math.sin(2 * math.pi * f * 0.7 * (s + faza) + ph * 1.3) * stinge
        return x * self.W, y * self.H

    def pe_floare(self, t):
        if self.popas is None:
            return False
        _, sosire, stop, _ = self.popas
        return sosire <= t - self.t0 <= sosire + stop

    def poz(self, t):
        if self.popas is not None:
            u = t - self.t0
            if not 0 <= u <= self.durata:
                return None
            p, sosire, stop, _ = self.popas
            if u < sosire:
                return self._pe_drum(self.a, p, u / sosire, 0.0, True)
            if u <= sosire + stop:
                return p[0] * self.W, p[1] * self.H
            rest = self.durata - sosire - stop
            return self._pe_drum(p, self.b, (u - sosire - stop) / max(1e-6, rest), 0.37, False)
        u = (t - self.t0) / self.durata
        if not 0 <= u <= 1:
            return None
        u_lin = u * u * (3 - 2 * u) * 0.35 + u * 0.65       # pornește și se oprește puțin mai încet
        x, y = self.a + (self.b - self.a) * u_lin
        for amp, f, ph in self.unde:
            y += amp * math.sin(2 * math.pi * f * u + ph) * 0.6
            x += amp * 0.4 * math.sin(2 * math.pi * f * 0.7 * u + ph * 1.3)
        return x * self.W, y * self.H

    def stare(self, t):
        """(x, y, unghi, faza aripilor) la timpul t, sau None dacă nu e în cadru."""
        p = self.poz(t)
        if p is None:
            return None
        if self.pe_floare(t):                              # stă pe floare: capul în sus, aripile respiră încet
            dt = t - self.t0 - self.popas[1]
            return p[0], p[1], self.popas[3], 0.42 * (0.5 - 0.5 * math.cos(2 * math.pi * 0.3 * dt))
        q = self.poz(min(self.t0 + self.durata, t + 0.08)) or p
        if self.popas is not None:                         # lângă floare viteza e mică: direcția pe o bucată mai lungă
            o = self.poz(max(self.t0, t - 0.15)) or p
            q = self.poz(min(self.t0 + self.durata, t + 0.3)) or q
            p_dir = o
        else:
            p_dir = p
        unghi = -math.degrees(math.atan2(q[0] - p_dir[0], -(q[1] - p_dir[1]) + 1e-9))   # capul spre unde zboară
        cicluri = (t - self.t0) * self.bataie
        planare = (math.sin(2 * math.pi * (t - self.t0) / 2.7 + self.faza0 * 6) > 0.55)   # din când în când planează
        faza = 0.0 if planare else (cicluri + self.faza0) % 1.0
        balans = 0.012 * self.H * math.sin(2 * math.pi * cicluri) * (0 if planare else 1)
        if self.popas is not None:                         # aproape de floare se întoarce treptat cu capul în sus
            _, sosire, stop, tinta = self.popas
            u = t - self.t0
            lang = min(abs(u - sosire), abs(u - sosire - stop))
            w = max(0.0, 1 - lang / 0.9)
            w = w * w * (3 - 2 * w)
            if w > 0:
                unghi += (((tinta - unghi + 180) % 360) - 180) * w
                balans *= 1 - w
                faza *= 1 - w                              # bătăile se liniștesc, ca pe floare
        return p[0], p[1] + balans, unghi, faza


def program(W, H, secunde, nr, marime, seed, zona=(0.15, 0.85)):
    """Cine zboară și când: cel mult `nr` fluturi deodată, intrări eșalonate, fiecare trece în 6-11 s."""
    rnd = random.Random(seed)
    fluturi, t = [], rnd.uniform(0.3, 1.5)
    viteza_max = 0.14 * W                                    # pixeli pe secundă: cel mult o șeptime de lățime pe secundă
    while t < secunde:
        activi = [f for f in fluturi if f.t0 <= t <= f.t0 + f.durata]
        if len(activi) < nr:
            durata = max(rnd.uniform(6, 11), 1.25 * W / viteza_max)
            fluturi.append(Fluture(rnd, W, H, marime * W, t, durata, zona))
            t += rnd.uniform(1.5, 4.0)
        else:
            t += 0.5
    return fluturi


def lipeste(cadru, sprite, x, y, tarie=1.0):
    """Pune sprite-ul RGBA cu centrul în (x, y) peste cadrul RGB (numpy), cu transparență (tarie 0..1 îl estompează)."""
    s = np.asarray(sprite, dtype=np.float32)
    h, w = s.shape[:2]
    x0, y0 = int(x - w / 2), int(y - h / 2)
    X0, Y0 = max(0, x0), max(0, y0)
    X1, Y1 = min(cadru.shape[1], x0 + w), min(cadru.shape[0], y0 + h)
    if X1 <= X0 or Y1 <= Y0:
        return
    bucata = s[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
    a = bucata[..., 3:4] / 255.0 * tarie
    zona = cadru[Y0:Y1, X0:X1].astype(np.float32)
    cadru[Y0:Y1, X0:X1] = (zona * (1 - a) + bucata[..., :3] * a).astype(np.uint8)


def info_video(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height,r_frame_rate:format=duration", "-of", "json", str(cale)],
                       capture_output=True, text=True, check=True)
    d = json.loads(r.stdout)
    s = d["streams"][0]
    num, den = (int(v) for v in s["r_frame_rate"].split("/"))
    return int(s["width"]), int(s["height"]), num / max(1, den), float(d["format"]["duration"])


def are_sunet(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0",
                        str(cale)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def adauga_fluturi(intrare, iesire, secunde=None, nr=3, marime=0.07, seed=1, fps=30, crf=18):
    intrare, iesire = Path(intrare), Path(iesire)
    e_poza = intrare.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
    if e_poza:
        im = Image.open(intrare).convert("RGB")
        W, H = im.width // 2 * 2, im.height // 2 * 2
        baza = np.asarray(im.crop((0, 0, W, H)))
        durata = float(secunde or 15)
        sursa = None
    else:
        W, H, fps, durata = info_video(intrare)
        durata = min(durata, secunde) if secunde else durata
        sursa = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(intrare), "-t", f"{durata:.3f}", "-f", "rawvideo",
                                  "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    fluturi = program(W, H, durata, max(1, min(4, nr)), marime, seed)
    sprite = {}                                             # (specie, mărime, fază) -> imagine desenată o dată
    sunet = [] if e_poza or not are_sunet(intrare) else ["-i", str(intrare), "-map", "0:v", "-map", "1:a", "-c:a", "copy"]
    harta = ["-map", "0:v"] if not sunet else []
    enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                            "-r", f"{fps:.5f}", "-i", "-", *sunet, *harta, "-c:v", "libx264", "-preset", "medium",
                            "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-shortest", str(iesire)],
                           stdin=subprocess.PIPE)
    n = int(round(durata * fps))
    marime_cadru = W * H * 3
    scrise = 0
    try:
        for i in range(n):
            if sursa:
                buf = sursa.stdout.read(marime_cadru)
                if len(buf) < marime_cadru:
                    break
                cadru = np.frombuffer(buf, np.uint8).reshape(H, W, 3).copy()
            else:
                cadru = baza.copy()
            t = i / fps
            for f in fluturi:
                st = f.stare(t)
                if st is None:
                    continue
                x, y, unghi, faza = st
                k = (f.specie, int(f.marime), int(faza * FAZE) % FAZE)
                if k not in sprite:
                    sprite[k] = deseneaza_fluture(f.marime, f.specie, k[2] / FAZE)
                lipeste(cadru, sprite[k].rotate(unghi, resample=Image.BICUBIC, expand=True), x, y)
            enc.stdin.write(cadru.tobytes())
            scrise += 1
    finally:
        enc.stdin.close()
        enc.wait()
        if sursa:
            sursa.stdout.close()
            sursa.wait()
    if enc.returncode != 0:
        raise RuntimeError("ffmpeg nu a putut scrie clipul cu fluturi")
    if sursa and sursa.returncode != 0 and scrise < n - 2:      # clipul de intrare s-a citit doar pe jumătate
        raise RuntimeError(f"ffmpeg s-a oprit la citirea clipului ({scrise} din {n} cadre)")
    return {"fisier": str(iesire), "fluturi": len(fluturi), "secunde": round(durata, 1), "marime": [W, H]}


def test():
    with tempfile.TemporaryDirectory() as d:
        poza = Path(d) / "poza.jpg"
        y, x = np.mgrid[0:640, 0:360]
        Image.fromarray(np.stack([60 + y // 8, 140 + x // 6, 90 + 0 * x], -1).astype(np.uint8)).save(poza)
        adauga_fluturi(poza, Path(d) / "f.mp4", secunde=8, nr=3, seed=2)
        W, H, fps, dur = info_video(Path(d) / "f.mp4")
        assert (W, H) == (360, 640) and abs(dur - 8) < 0.3, (W, H, dur)
        # mișcare doar acolo unde sunt fluturii: diferența medie dintre cadre e mică, dar nu zero
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(Path(d) / "f.mp4"), "-f", "rawvideo", "-pix_fmt", "gray",
                              "-"], capture_output=True, check=True).stdout
        v = np.frombuffer(raw, np.uint8).reshape(-1, 640, 360).astype(np.float32)
        dif = [float(np.abs(v[i + 1] - v[i]).mean()) for i in range(0, len(v) - 1, 6)]
        assert max(dif) > 0.05, "fluturii nu se mișcă"
        assert max(dif) < 6, "se mișcă prea mult din cadru"
        # peste un clip: sunetul rămâne
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", str(poza), "-f", "lavfi", "-i",
                        "sine=f=440:d=4", "-t", "4", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-shortest",
                        str(Path(d) / "c.mp4")], check=True)
        adauga_fluturi(Path(d) / "c.mp4", Path(d) / "c2.mp4", nr=2)
        assert are_sunet(Path(d) / "c2.mp4"), "sunetul s-a pierdut"
    print("fluturi: test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare", nargs="?")
    ap.add_argument("iesire", nargs="?")
    ap.add_argument("--secunde", type=float, help="cât din clip (sau cât să țină clipul făcut dintr-o poză)")
    ap.add_argument("--nr", type=int, default=3, help="câți fluturi deodată (1-4)")
    ap.add_argument("--marime", type=float, default=0.07, help="mărimea fluturelui, parte din lățimea cadrului")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.intrare or not a.iesire:
        ap.error("dă intrarea (clip sau poză) și ieșirea")
    if not 0.01 <= a.marime <= 0.12:
        ap.error("--marime: între 0.01 și 0.12")
    print(json.dumps(adauga_fluturi(a.intrare, a.iesire, a.secunde, a.nr, a.marime, a.seed), ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
