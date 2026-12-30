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


def deseneaza_fluture(marime, specie, faza):
    """Un fluture la poziția `faza` (0..1) a bătăii de aripi, privit de sus, cu capul în sus. RGBA, pătrat."""
    sus, jos, margine, pete = SPECII[specie]
    S = 4                                                  # desenăm de 4 ori mai mare, apoi micșorăm (margini fine)
    L = int(marime * S)
    im = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    deschidere = 0.22 + 0.78 * abs(math.cos(math.pi * faza))   # aripile se strâng și se desfac
    cx, cy = L / 2, L / 2

    def inchis(c, k):                                      # culoarea, mai închisă spre corp
        return tuple(int(v * k) for v in c) + (255,)
    for semn in (-1, 1):
        def p(x, y):
            return (cx + semn * x * deschidere * L, cy + y * L)
        # aripa de sus: mare, triunghiulară, cu vârful sus-afară; cea de jos: mai mică și rotundă, cu o crestătură între ele
        aripa_sus = neted([p(0.025, -0.03), p(0.10, -0.24), p(0.27, -0.40), p(0.47, -0.45), p(0.48, -0.33),
                           p(0.41, -0.15), p(0.24, -0.05), p(0.08, 0.0)])
        aripa_jos = neted([p(0.03, 0.04), p(0.17, 0.05), p(0.29, 0.10), p(0.31, 0.21), p(0.22, 0.31), p(0.11, 0.33),
                           p(0.04, 0.20)])
        for aripa, culoare in ((aripa_jos, jos), (aripa_sus, sus)):
            d.polygon(aripa, fill=margine + (255,))
            mx = sum(x for x, _ in aripa) / len(aripa)
            my = sum(y for _, y in aripa) / len(aripa)
            for k, f in ((0.86, 0.78), (0.7, 0.92), (0.5, 1.0)):           # straturi: întuneric la bază, lumină în mijloc
                d.polygon([(mx + (x - mx) * k, my + (y - my) * k) for x, y in aripa], fill=inchis(culoare, f))
        for a, b in ((p(0.04, -0.02), p(0.38, -0.36)), (p(0.04, -0.02), p(0.36, -0.16)), (p(0.04, 0.04), p(0.24, 0.25))):
            d.line([a, b], fill=inchis(margine, 1.0)[:3] + (110,), width=max(1, L // 160))   # nervurile aripilor
        for x, y, r in ((0.44, -0.40, 0.014), (0.45, -0.32, 0.012), (0.24, 0.28, 0.012), (0.29, 0.19, 0.010)):
            a, b = p(x, y)
            rr = r * L * max(0.45, deschidere)
            d.ellipse([a - rr, b - rr, a + rr, b + rr], fill=pete + (235,))
    d.ellipse([cx - 0.022 * L, cy - 0.17 * L, cx + 0.022 * L, cy + 0.2 * L], fill=(35, 28, 24, 255))   # corpul
    d.ellipse([cx - 0.03 * L, cy - 0.22 * L, cx + 0.03 * L, cy - 0.15 * L], fill=(35, 28, 24, 255))    # capul
    for semn in (-1, 1):                                                              # antenele
        d.line([(cx, cy - 0.2 * L), (cx + semn * 0.08 * L, cy - 0.36 * L)], fill=(35, 28, 24, 255), width=max(1, L // 110))
    im = im.filter(ImageFilter.GaussianBlur(S * 0.35))
    return im.resize((int(marime), int(marime)), Image.LANCZOS)


class Fluture:
    def __init__(self, rnd, W, H, marime, t0, durata):
        self.rnd = rnd
        self.specie = rnd.choice(list(SPECII))
        self.marime = marime * rnd.uniform(0.8, 1.15)
        self.t0, self.durata = t0, durata
        # intră pe o margine, iese pe alta; drumul e o curbă lină (sume de sinusuri cu faze întâmplătoare)
        stanga = rnd.random() < 0.5
        self.a = np.array([-0.08 if stanga else 1.08, rnd.uniform(0.15, 0.85)])
        self.b = np.array([1.08 if stanga else -0.08, rnd.uniform(0.15, 0.85)])
        self.unde = [(rnd.uniform(0.03, 0.08), rnd.uniform(0.6, 1.6), rnd.uniform(0, 6.3)) for _ in range(3)]
        self.bataie = rnd.uniform(3.2, 4.5)                 # bătăi de aripi pe secundă (lin, nu agitat)
        self.faza0 = rnd.uniform(0, 1)
        self.W, self.H = W, H

    def poz(self, t):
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
        q = self.poz(min(self.t0 + self.durata, t + 0.08)) or p
        unghi = math.degrees(math.atan2(q[0] - p[0], -(q[1] - p[1]) + 1e-9))   # capul spre unde zboară
        cicluri = (t - self.t0) * self.bataie
        planare = (math.sin(2 * math.pi * (t - self.t0) / 2.7 + self.faza0 * 6) > 0.55)   # din când în când planează
        faza = 0.0 if planare else (cicluri + self.faza0) % 1.0
        balans = 0.012 * self.H * math.sin(2 * math.pi * cicluri) * (0 if planare else 1)
        return p[0], p[1] + balans, -unghi, faza


def program(W, H, secunde, nr, marime, seed):
    """Cine zboară și când: cel mult `nr` fluturi deodată, intrări eșalonate, fiecare trece în 6-11 s."""
    rnd = random.Random(seed)
    fluturi, t = [], rnd.uniform(0.3, 1.5)
    viteza_max = 0.14 * W                                    # pixeli pe secundă: cel mult o șeptime de lățime pe secundă
    while t < secunde:
        activi = [f for f in fluturi if f.t0 <= t <= f.t0 + f.durata]
        if len(activi) < nr:
            durata = max(rnd.uniform(6, 11), 1.25 * W / viteza_max)
            fluturi.append(Fluture(rnd, W, H, marime * W, t, durata))
            t += rnd.uniform(1.5, 4.0)
        else:
            t += 0.5
    return fluturi


def lipeste(cadru, sprite, x, y):
    """Pune sprite-ul RGBA cu centrul în (x, y) peste cadrul RGB (numpy), cu transparență."""
    s = np.asarray(sprite, dtype=np.float32)
    h, w = s.shape[:2]
    x0, y0 = int(x - w / 2), int(y - h / 2)
    X0, Y0 = max(0, x0), max(0, y0)
    X1, Y1 = min(cadru.shape[1], x0 + w), min(cadru.shape[0], y0 + h)
    if X1 <= X0 or Y1 <= Y0:
        return
    bucata = s[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
    a = bucata[..., 3:4] / 255.0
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
