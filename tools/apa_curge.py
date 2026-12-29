#!/usr/bin/env python3
"""Apa care curge într-o poză nemișcată („cinemagraf”), gratuit, fără AI: cascada curge, valurile se mișcă,
stelele sclipesc, iar restul pozei stă pe loc. Rezultatul e o buclă video fără cusătură, gata de pus în montaj
(make_video / fabrica) sau ca Short.

Cum lucrează:
- găsește singur apa: zonele albastre/turcoaz luminoase și spuma albă de lângă ele, în partea de jos a pozei
  (sau tu dai zona cu --apa-sus, cât din înălțime e cer);
- apa „curge” în jos: o unduire fină (deplasare de câțiva pixeli după un câmp de zgomot care coboară) și sclipiri
  care coboară odată cu ea; două faze decalate fac bucla să nu aibă cusătură (ca la apa din jocuri);
- stelele (punctele mici și luminoase din cer) sclipesc fiecare în ritmul ei.

  python3 tools/apa_curge.py poza.jpg clip.mp4 --secunde 12
  python3 tools/apa_curge.py poza.jpg clip.mp4 --viteza 1.5 --masca masca.png     # vezi ce a ales ca apă
  python3 tools/apa_curge.py --test
"""
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np


def incarca(cale, latime_max=2160):
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(cale)).convert("RGB")
    if im.width > latime_max:
        im = im.resize((latime_max, round(im.height * latime_max / im.width)), Image.LANCZOS)
    w, h = im.width // 2 * 2, im.height // 2 * 2          # libx264 vrea dimensiuni pare
    return np.asarray(im.crop((0, 0, w, h)), dtype=np.uint8)


def estompeaza(m, r):
    """Margini moi pentru mască (box blur repetat, doar numpy)."""
    if r < 1:
        return m
    for _ in range(3):
        c = np.cumsum(np.pad(m, ((r + 1, r), (0, 0)), mode="edge"), axis=0)
        m = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
        c = np.cumsum(np.pad(m, ((0, 0), (r + 1, r)), mode="edge"), axis=1)
        m = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
    return m


def masca_apa(img, apa_sus=None):
    """0..1: unde e apă (albastru/turcoaz luminos sau spumă albă lângă albastru), doar sub linia cerului."""
    f = img.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    lum = (r + g + b) / 3
    albastru = (b > r + 25) & (b > 90) & (g > 0.3 * b)
    sat = f.max(axis=2) - f.min(axis=2)
    spuma = (lum > 150) & (sat < 55) & (b >= r - 15)               # apă albă/cenușie (cascadă, spumă), nu piele sau nisip
    h = img.shape[0]
    sus = int(h * (apa_sus if apa_sus is not None else 0.35))
    m = (albastru | spuma).astype(np.float32)
    m[:sus] = 0
    lat = max(2, img.shape[1] // 200)
    m = estompeaza(estompeaza(m, lat) > 0.35, lat).astype(np.float32)   # fără puncte izolate, margini moi
    return np.clip(m * 1.4, 0, 1)


def stele(img, apa_sus=None):
    """Punctele mici și luminoase din cer (stele), cu câte o fază de sclipire."""
    f = img.astype(np.float32).mean(axis=2)
    h = img.shape[0]
    sus = int(h * (apa_sus if apa_sus is not None else 0.35))
    cer = f[:sus]
    if cer.size == 0:
        return None, None
    fond = estompeaza(cer, max(2, img.shape[1] // 300))
    st = np.clip((cer - fond - 25) / 60, 0, 1)                  # mai luminos decât ce e în jur
    if st.max() == 0:
        return None, None
    bl = 6                                                         # o fază pe bloc de 6 px: o stea sclipește întreagă,
    mic = np.random.default_rng(3).uniform(0, 2 * np.pi, (st.shape[0] // bl + 1, st.shape[1] // bl + 1))
    faza = np.repeat(np.repeat(mic, bl, 0), bl, 1)[:st.shape[0], :st.shape[1]].astype(np.float32)  # dar fiecare în ritmul ei
    return st, faza


def zgomot(h, w, seed, scara=24):
    """Câmp neted 0..1 (nori de zgomot), făcut mic și mărit: ieftin și fără model vizibil. Se repetă pe verticală."""
    from PIL import Image
    mh, mw = max(4, h // scara), max(4, w // (scara * 3))     # mai lung pe verticală: dâre de apă, nu pete
    z = np.random.default_rng(seed).random((mh, mw)).astype(np.float32)
    z = np.vstack([z, z[:1]])                                      # capăt = început: se poate derula fără cusătură
    im = Image.fromarray((z * 255).astype(np.uint8)).resize((w, h + h // mh), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32)[:h] / 255.0


def pregateste(img, masca, viteza=1.0):
    """Ce nu se schimbă de la un cadru la altul: zona de lucru (doar rândurile cu apă) și câmpurile de zgomot."""
    rows = np.where(masca.max(axis=1) > 0.01)[0]
    if rows.size == 0:
        return None
    y0, y1 = int(rows[0]), int(rows[-1]) + 1
    h, w = y1 - y0, img.shape[1]
    return {"y0": y0, "y1": y1, "n1": zgomot(h, w, 1), "n2": zgomot(h, w, 2, 12),
            "ampl": max(1.5, img.shape[0] * 0.0018) * viteza}


def cadru(img, masca, st, faza, t, viteza=1.0, unduire=1.0, prep=None):
    """Cadrul la momentul t (0..1, bucla). Apa: unduire care „curge” în jos + sclipiri care coboară. Întoarce uint8."""
    out = img.copy()
    if prep is None:
        prep = pregateste(img, masca, viteza)
    if prep is not None:
        y0, y1 = prep["y0"], prep["y1"]
        zona = img[y0:y1].astype(np.float32)
        h, w = y1 - y0, img.shape[1]
        yy = np.arange(h)[:, None]
        xx = np.arange(w)[None, :]
        rez = np.zeros_like(zona)
        for k in (0.0, 0.5):                                       # două faze: bucla se închide fără salt
            p = (t + k) % 1.0
            g = 1 - abs(2 * p - 1)
            s = int(p * h)                                          # câmpul coboară cu toată zona într-o buclă
            n1 = np.roll(prep["n1"], s, axis=0)
            n2 = np.roll(prep["n2"], s, axis=0)
            dy = (n1 - 0.5) * 2 * prep["ampl"]                     # deplasare fină, cu zecimale (fără zimți)
            dx = np.rint((n2 - 0.5) * 2 * min(2.0, prep["ampl"] * 0.4) * unduire).astype(np.int32)
            fy = yy + dy
            y_0 = np.floor(fy).astype(np.int32)
            f = (fy - y_0)[..., None]
            sx = np.clip(xx + dx, 0, w - 1)
            a = zona[np.clip(y_0, 0, h - 1), sx]
            b = zona[np.clip(y_0 + 1, 0, h - 1), sx]
            strat = a * (1 - f) + b * f
            lum = 1 + 0.08 * (n1 - 0.5) * 2                         # sclipiri care curg odată cu apa
            rez += g * strat * lum[..., None]
        m = masca[y0:y1, :, None]
        out[y0:y1] = np.clip(zona * (1 - m) + rez * m, 0, 255).astype(np.uint8)
    if st is not None:                                             # stelele sclipesc
        sus = st.shape[0]
        factor = 1 + 0.45 * st * np.sin(2 * np.pi * t * 2 + faza)
        out[:sus] = np.clip(out[:sus].astype(np.float32) * factor[..., None], 0, 255).astype(np.uint8)
    return out


def cinemagraf(intrare, iesire, secunde=10.0, fps=25, viteza=1.0, unduire=1.0, apa_sus=None, masca_png=None,
               latime_max=2160, masca_in=None):
    """Scrie bucla video. Întoarce cât din poză s-a mișcat (procent) ca să știi dacă a găsit apa."""
    img = incarca(intrare, latime_max)
    if masca_in:                                                   # zona de apă pictată de mână (alb = apă)
        from PIL import Image
        mi = Image.open(masca_in).convert("L").resize((img.shape[1], img.shape[0]), Image.BILINEAR)
        m = estompeaza(np.asarray(mi, dtype=np.float32) / 255.0, max(2, img.shape[1] // 300)).astype(np.float32)
    else:
        m = masca_apa(img, apa_sus)
    st, faza = stele(img, apa_sus)
    if masca_png:
        from PIL import Image
        Image.fromarray((m * 255).astype(np.uint8)).save(masca_png)
    h, w, _ = img.shape
    n = max(2, int(round(secunde * fps)))
    prep = pregateste(img, m, viteza)
    if not shutil.which("ffmpeg"):
        raise RuntimeError("lipsește ffmpeg (instalează-l: sudo apt install ffmpeg)")
    p = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                          "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                          "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(Path(iesire).resolve())], stdin=subprocess.PIPE)
    try:
        for i in range(n):
            p.stdin.write(cadru(img, m, st, faza, i / n, viteza, unduire, prep).tobytes())
        p.stdin.close()
    except BrokenPipeError:
        pass                                                       # ffmpeg s-a oprit: spunem mai jos
    finally:
        if p.wait() != 0:
            raise RuntimeError("ffmpeg nu a putut scrie clipul")
    return round(float(m.mean()) * 100, 1)


def test():
    import tempfile
    from PIL import Image
    h, w = 320, 180
    img = np.zeros((h, w, 3), np.uint8)
    img[:120] = (10, 15, 50)                                       # cer de noapte
    img[30, 40] = img[60, 120] = (255, 255, 255)                   # două stele
    img[120:] = (40, 90, 200)                                      # mare albastră
    img[200:210] = (230, 235, 240)                                 # o dungă de spumă
    m = masca_apa(img)
    assert m[:110].max() == 0 and m[250:, 20:160].mean() > 0.9, "masca apei"
    st, _ = stele(img)
    assert st is not None and st[30, 40] > 0.5 and st[10, 10] == 0, "stelele"
    a, b = cadru(img, m, st, _, 0.0), cadru(img, m, st, _, 0.999)
    assert np.abs(a.astype(int) - b.astype(int)).mean() < 3, "bucla trebuie să se închidă"
    c = cadru(img, m, st, _, 0.4)
    assert np.abs(c[150:300].astype(int) - img[150:300]).mean() > 1, "apa trebuie să se miște"
    assert (c[90:108] == cadru(img, m, None, None, 0.7)[90:108]).all(), "cerul fără stele stă pe loc"
    with tempfile.TemporaryDirectory() as d:
        Image.fromarray(img).save(Path(d) / "p.png")
        proc = cinemagraf(Path(d) / "p.png", Path(d) / "c.mp4", secunde=2, fps=10)
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                    str(Path(d) / "c.mp4")], capture_output=True, text=True).stdout)
        assert 1.8 <= dur <= 2.2 and proc > 20, (dur, proc)
    print("TEST OK: masca apei, stele, bucla închisă, apa se mișcă, cerul stă, clipul se scrie")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare", nargs="?")
    ap.add_argument("iesire", nargs="?")
    ap.add_argument("--secunde", type=float, default=10, help="lungimea buclei (se repetă fără cusătură)")
    ap.add_argument("--fps", type=int, default=25)
    ap.add_argument("--viteza", type=float, default=1.0, help="cât de repede curge apa (0.5 lin, 2 repede)")
    ap.add_argument("--unduire", type=float, default=1.0, help="unduirea luminii pe apă (0 = fără)")
    ap.add_argument("--apa-sus", type=float, default=None, help="cât din înălțime e cer, fără apă (implicit 0.35)")
    ap.add_argument("--masca-in", help="masca ta (PNG: alb = apă), când nu găsește bine apa singur")
    ap.add_argument("--masca", help="salvează ce a ales ca apă (PNG alb-negru), ca să verifici")
    ap.add_argument("--latime-max", type=int, default=2160, help="2160 = 4K vertical; 1080 merge mai repede")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not (a.intrare and a.iesire):
        ap.error("dă poza și clipul de ieșire")
    if not 1 <= a.secunde <= 120 or not 0.1 <= a.viteza <= 5 or not 0 <= a.unduire <= 5:
        ap.error("secunde 1–120, viteza 0.1–5, unduire 0–5")
    if not 1 <= a.fps <= 60 or a.latime_max < 64 or (a.apa_sus is not None and not 0 <= a.apa_sus < 1):
        ap.error("fps 1–60, latime-max cel puțin 64, apa-sus între 0 și 1")
    proc = cinemagraf(a.intrare, a.iesire, a.secunde, a.fps, a.viteza, a.unduire, a.apa_sus, a.masca, a.latime_max, a.masca_in)
    print(f"Gata: {a.iesire} · se mișcă {proc}% din poză" + (" (n-am găsit apă: încearcă --apa-sus 0.2)" if proc < 2 else ""))


if __name__ == "__main__":
    sys.exit(main())
