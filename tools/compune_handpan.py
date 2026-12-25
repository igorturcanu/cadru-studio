#!/usr/bin/env python3
"""Compune piese calme de handpan din note înregistrate pe un handpan real (muzica/samples/handpan, CC0).

Fiecare piesă își alege, după `seed`, melodia; tempoul vine din --bpm (cu --n, tempourile sunt 46, 48 … 56 bpm, pe rând) (pași mici, pauze, fraze care se încheie pe Re/La),
cu „ding”-ul grav la fiecare două măsuri și ecou de sală mare. Folosit din 25 dec 2026 în locul pianului,
după ce Igor a spus că pianul sintetic sună tare și în bucăți.

  python3 tools/compune_handpan.py piesa.wav --seed 7 --secunde 360 --bpm 50
  python3 tools/compune_handpan.py --n 10 --secunde 360 --dir music/ --seed 101
"""
import argparse
import json
import random
import subprocess
from pathlib import Path

import numpy as np

SR = 48000
SAMPLES = Path(__file__).resolve().parent.parent / "muzica" / "samples" / "handpan"
_note = {}


def note():
    if not _note:
        for f in SAMPLES.glob("*.mp3"):
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                                 capture_output=True, check=True).stdout
            x = np.frombuffer(raw, np.float32).copy()
            start = max(0, int(np.argmax(np.abs(x) > 0.05 * np.abs(x).max())) - 200)
            x = x[start:]
            _note[int(f.stem)] = x / max(1e-6, float(np.abs(x).max()))
        if not _note:
            raise FileNotFoundError(f"lipsesc notele de handpan în {SAMPLES}")
    return _note


def compune(out, secunde=360, seed=1, bpm=52):
    S = note()
    toate = sorted(S)
    rnd = random.Random(seed)
    bataie = 60.0 / bpm
    L = np.zeros((int((secunde + 12) * SR), 2), np.float32)

    def pune(m, t, v, pan):
        x = S[m] * v
        i = int(t * SR)
        n = min(len(x), len(L) - i)
        if n > 0:
            L[i:i + n, 0] += x[:n] * (1 - pan)
            L[i:i + n, 1] += x[:n] * (1 + pan)

    mel = [n for n in toate if 57 <= n <= 72]
    jos = [n for n in toate if n < 60]
    if len(mel) < 3 or len(jos) < 2:
        raise ValueError(f"prea puține note de handpan în {SAMPLES} (trebuie note între 50 și 72)")
    cur = rnd.choice(mel)
    ritmuri = [[1, 1, 2], [2, 2], [1.5, 0.5, 2], [1, 1, 1, 1], [3, 1], [2, 1, 1], [4]]
    t, masura = 2.0, 0
    while t < secunde - 6:
        if masura % 2 == 0:
            pune(toate[0], t, 0.55, 0.0)                       # ding-ul grav
        if masura % 4 == 2:
            pune(rnd.choice(jos[1:]), t + 2 * bataie, 0.35, -0.3)
        final_fraza = masura % 8 in (3, 7)
        tt = t
        for d in ([4] if final_fraza else rnd.choice(ritmuri)):
            i = min(len(mel) - 1, max(0, mel.index(cur) + rnd.choice([-2, -1, -1, 0, 1, 1, 2])))
            cur = mel[i]
            if final_fraza:
                cur = rnd.choice([n for n in mel if n % 12 in (2, 9)])  # se oprește pe Re sau La
            if rnd.random() < 0.88:
                pune(cur, tt + rnd.uniform(-0.015, 0.015), rnd.uniform(0.32, 0.45), rnd.uniform(-0.4, 0.4))
            tt += d * bataie
        t += 4 * bataie
        masura += 1
    # ecou de sală mare (răspuns la impuls sintetic, convoluție FFT)
    rlen = int(4 * SR)
    rr = np.random.default_rng(seed)
    env = np.exp(-np.arange(rlen) / (1.2 * SR)).astype(np.float32)
    nfft = 1 << int(np.ceil(np.log2(len(L) + rlen)))
    canale = []
    for c in range(2):
        ir = np.convolve(rr.standard_normal(rlen).astype(np.float32) * env, np.ones(32) / 32, "same")
        ir /= np.sqrt((ir ** 2).sum())
        ud = np.fft.irfft(np.fft.rfft(L[:, c], nfft) * np.fft.rfft(ir, nfft), nfft)[: len(L)]
        canale.append(0.7 * L[:, c] + 0.5 * ud)
    y = np.stack(canale, 1).astype(np.float32)
    y /= max(1e-6, float(np.abs(y).max())) / 0.8
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-t", str(secunde),
                    "-af", "lowpass=f=7000,afade=t=in:d=2,areverse,afade=t=in:d=5,areverse,loudnorm=I=-19:TP=-2",
                    "-ar", "48000", str(out)], input=y.tobytes(), check=True)
    return {"fisier": Path(out).name, "seed": seed, "bpm": bpm, "secunde": secunde, "instrument": "handpan"}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", nargs="?")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--secunde", type=int, default=360)
    ap.add_argument("--bpm", type=float, default=52)
    ap.add_argument("--n", type=int, default=0, help="câte piese diferite să compună în --dir")
    ap.add_argument("--dir", default=".")
    a = ap.parse_args()
    if a.n:
        d = Path(a.dir)
        d.mkdir(parents=True, exist_ok=True)
        for i in range(a.n):   # seed-uri și tempouri diferite, ca piesele să nu se repete
            print(json.dumps(compune(d / f"handpan_{i:02d}.wav", a.secunde, a.seed + i * 7, 46 + (i % 6) * 2)))
    else:
        print(json.dumps(compune(a.out or "handpan.wav", a.secunde, a.seed, a.bpm)))


if __name__ == "__main__":
    main()
