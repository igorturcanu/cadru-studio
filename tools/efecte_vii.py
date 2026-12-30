#!/usr/bin/env python3
"""Tablou viu: petale, frunze, licurici sau ceață care se mișcă lin peste un clip sau o poză, gratuit, fără AI.

Învățat din clipurile de relaxare pe care le-a trimis Igor (cascadă cu petale de cireș, poartă-lună cu frunze care
plutesc, grădină de noapte cu licurici, lac cu ceață): fundalul stă pe loc, doar câteva lucruri mici se mișcă încet.
Toate sunt desenate aici (nu sunt luate de nicăieri).

  python3 tools/efecte_vii.py clip.mp4 out.mp4 --efect petale
  python3 tools/efecte_vii.py poza.jpg out.mp4 --efect licurici,ceata --secunde 20
  python3 tools/efecte_vii.py --test

Efecte: petale (cireș, roz), frunze (verzi și aurii), licurici (lumini calde care clipesc, pentru noapte),
ceata (văl alb care trece încet prin partea de jos). Se pot pune mai multe, despărțite prin virgulă.
Reguli (Igor e sensibil la mișcare): fără zoom, fără tremur; totul cade sau plutește încet.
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
from fluturi import are_sunet, info_video, lipeste  # noqa: E402

EFECTE = ("petale", "frunze", "licurici", "ceata")
CULORI = {
    "petale": [(255, 196, 214), (252, 214, 226), (255, 182, 203), (250, 230, 236)],
    "frunze": [(96, 150, 60), (130, 170, 70), (200, 160, 50), (180, 110, 40)],
}
UNGHIURI = 24                  # câte rotiri desenăm o dată pentru fiecare formă


def forma(efect, marime, culoare):
    """O petală (lacrimă cu crestătură) sau o frunză (ovală cu nervură), RGBA, cu umbră moale pe margine."""
    s = max(6, int(marime))
    im = Image.new("RGBA", (s * 2, s * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = s
    if efect == "petale":
        pts = []
        for k in range(40):
            a = 2 * math.pi * k / 40
            r = s * 0.9 * (0.55 + 0.45 * math.cos(a / 2) ** 2)        # mai lată la vârf, îngustă la bază
            if abs(math.sin(a)) < 0.12 and math.cos(a) > 0:
                r *= 0.78                                              # crestătura petalei de cireș
            pts.append((c + r * math.cos(a) * 0.62, c + r * math.sin(a) * 0.95))
        d.polygon(pts, fill=culoare + (235,))
        d.ellipse((c - s * 0.15, c + s * 0.35, c + s * 0.15, c + s * 0.6), fill=tuple(min(255, v + 15) for v in culoare) + (160,))
    else:
        d.ellipse((c - s * 0.38, c - s * 0.9, c + s * 0.38, c + s * 0.9), fill=culoare + (240,))
        d.line((c, c - s * 0.85, c, c + s * 0.98), fill=tuple(int(v * 0.6) for v in culoare) + (220,), width=max(1, s // 10))
    return im.filter(ImageFilter.GaussianBlur(max(0.4, s / 28)))


def lumina(marime):
    """Un licurici: punct cald cu halou moale (se adună peste cadru, ca lumina)."""
    s = max(6, int(marime))
    y, x = np.mgrid[-s:s, -s:s].astype(np.float32)
    r = np.sqrt(x * x + y * y) / s
    a = np.clip(np.exp(-r * r * 9) + 0.9 * np.exp(-r * r * 60), 0, 1)
    return np.stack([a * 255, a * 230, a * 120], -1).astype(np.float32)


class Bucata:
    """Petală / frunză / licurici cu drumul lui: cade (sau plutește), se leagănă și se rotește lin."""

    def __init__(self, rnd, efect, W, H, t0, durata):
        self.efect, self.t0, self.durata = efect, t0, durata
        self.x0 = rnd.uniform(-0.05, 1.05) * W
        if efect == "licurici":
            self.y0 = rnd.uniform(0.35, 0.95) * H
            self.vx, self.vy = rnd.uniform(-0.012, 0.012) * W, rnd.uniform(-0.01, 0.004) * H
            self.marime = rnd.uniform(0.014, 0.024) * W
        else:
            self.y0 = -0.06 * H
            self.vy = rnd.uniform(0.045, 0.085) * H                  # cel mult ~12 s să treacă de sus până jos
            self.vx = rnd.uniform(0.005, 0.03) * W * rnd.choice((-1, 1))
            self.marime = rnd.uniform(0.02, 0.032 if efect == "petale" else 0.036) * W
            self.culoare = rnd.choice(CULORI[efect])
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
        unghi = self.rot * u + 25 * math.sin(2 * math.pi * self.f * u + self.faza)
        return x, y, unghi, 1.0


def program(efect, W, H, secunde, nr, seed):
    """Cine apare și când: aproximativ `nr` bucăți în cadru în fiecare moment, intrate pe rând."""
    rnd = random.Random(f"{seed}-{efect}")
    medie = 14.0 if efect == "licurici" else 1.14 / 0.065      # cât stă o bucată în cadru, în medie (secunde)
    pas = medie / max(1, nr)
    bucati, t = [], -medie                                     # unele sunt deja în cadru la început
    while t < secunde:
        b = Bucata(rnd, efect, W, H, t, medie)
        if efect != "licurici":
            b.durata = 1.14 * H / b.vy                         # până iese pe jos
        bucati.append(b)
        t += pas * rnd.uniform(0.5, 1.5)
    return bucati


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


def aplica(efecte, intrare, iesire, secunde=None, nr=10, seed=1, crf=18):
    efecte = [e.strip() for e in (efecte.split(",") if isinstance(efecte, str) else efecte) if e.strip()]
    rele = [e for e in efecte if e not in EFECTE]
    if not efecte or rele:
        raise ValueError(f"efect necunoscut: {rele or efecte}; alege din {', '.join(EFECTE)}")
    intrare, iesire = Path(intrare), Path(iesire)
    e_poza = intrare.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
    if e_poza:
        im = Image.open(intrare).convert("RGB")
        W, H = im.width // 2 * 2, im.height // 2 * 2
        baza, fps, durata, sursa = np.asarray(im.crop((0, 0, W, H))), 30.0, float(secunde or 15), None
    else:
        W, H, fps, durata = info_video(intrare)
        durata = min(durata, secunde) if secunde else durata
        sursa = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(intrare), "-t", f"{durata:.3f}", "-f", "rawvideo",
                                  "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    nr = max(1, min(30, nr))
    bucati = [b for e in efecte if e != "ceata" for b in program(e, W, H, durata, nr if e != "licurici" else nr + 4, seed)]
    ceata = textura_ceata(W, H, seed) if "ceata" in efecte else None
    sprite, glow = {}, {}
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
            else:
                cadru = baza.copy()
            t = i / fps
            if ceata is not None:                                       # vălul trece încet: o lățime în ~3 minute
                dx = int((t * W / 180.0) % (2 * W))
                a = np.take(ceata, np.arange(dx, dx + W) % (2 * W), axis=1)[..., None]
                cadru = (cadru * (1 - a) + 235 * a).astype(np.uint8)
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
                k = (b.efect, int(b.marime), b.culoare, int(unghi % 360 / (360 / UNGHIURI)))
                if k not in sprite:
                    sprite[k] = forma(b.efect, b.marime, b.culoare).rotate(k[3] * 360 / UNGHIURI, resample=Image.BICUBIC,
                                                                           expand=True)
                lipeste(cadru, sprite[k], x, y)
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
    return {"fisier": str(iesire), "efecte": efecte, "bucati": len(bucati), "secunde": round(durata, 1), "marime": [W, H]}


def efecte_din_text(text):
    """Ce efecte cere un text (românește sau englezește); [] dacă niciunul."""
    t = (text or "").lower()
    reguli = {"petale": ("petal", "cireș", "cires", "sakura", "cherry blossom"),
              "frunze": ("frunze care cad", "frunze care plutesc", "falling leaves", "floating leaves", "frunze plutind"),
              "licurici": ("licurici", "firefl"),
              "ceata": ("ceață", "ceata", "negur", "mist", "misty", "fog", "foggy")}
    return [e for e, cuv in reguli.items() if any(re.search(r"\b" + re.escape(c), t) and
                                                   (e != "ceata" or re.search(r"\b" + re.escape(c) + r"\b", t)) for c in cuv)]


def test():
    assert efecte_din_text("Cascadă cu petale de cireș și ceață") == ["petale", "ceata"]
    assert efecte_din_text("night garden with fireflies") == ["licurici"]
    assert efecte_din_text("lac liniștit") == [] and efecte_din_text("mystic mistic forest") == []
    with tempfile.TemporaryDirectory() as d:
        poza = Path(d) / "poza.jpg"
        y, x = np.mgrid[0:640, 0:360]
        Image.fromarray(np.stack([30 + y // 10, 50 + x // 8, 70 + 0 * x], -1).astype(np.uint8)).save(poza)
        for ef in ("petale", "frunze", "licurici,ceata"):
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
    ap.add_argument("--efect", default="petale", help="petale, frunze, licurici, ceata (sau mai multe cu virgulă)")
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
        print(json.dumps(aplica(a.efect, a.intrare, a.iesire, a.secunde, a.nr, a.seed), ensure_ascii=False))
    except ValueError as e:
        ap.error(str(e))


if __name__ == "__main__":
    sys.exit(main())
