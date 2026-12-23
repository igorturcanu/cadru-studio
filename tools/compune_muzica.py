#!/usr/bin/env python3
"""Compozitorul fabricii: piese instrumentale calme, de fiecare dată altele, din sample-urile din
muzica/samples (pian Salamander + instrumente tonejs, toate CC BY 3.0, vezi muzica/samples/CREDITE.md).

Fiecare piesă își alege, după `seed`: tonalitatea (12), modul (major, minor, doric, lidian, mixolidian),
tempoul, progresiile de acorduri, forma (A B A' C A), instrumentul melodiei, acompaniamentul și basul.
O temă de clip dă un set de piese diferite între ele (`plan_piese`), ca 45–60 de minute de muzică
să nu se repete în clipul de 3 ore.

  python3 tools/compune_muzica.py out.wav --seed 7 --secunde 360
  python3 tools/compune_muzica.py --plan "misty lake at dawn" --n 8 --secunde 360 --dir muzica/
"""
import argparse
import hashlib
import json
import random
import subprocess
from pathlib import Path

import numpy as np

SR = 44100
SAMPLES = Path(__file__).resolve().parent.parent / "muzica" / "samples"
MODURI = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "doric": [0, 2, 3, 5, 7, 9, 10],
          "lidian": [0, 2, 4, 6, 7, 9, 11], "mixolidian": [0, 2, 4, 5, 7, 9, 10]}
# trepte (0 = tonica) ale acordurilor; potrivite pentru orice mod diatonic
PROGRESII = [[0, 4, 5, 3], [5, 3, 0, 4], [3, 0, 4, 5], [0, 5, 3, 4], [0, 2, 3, 4], [5, 4, 3, 4], [3, 4, 2, 5],
             [0, 3, 0, 4], [0, 6, 5, 4], [5, 2, 3, 0], [0, 1, 3, 4], [3, 5, 4, 0]]
# (melodie, acompaniament, bas, pad): combinații care sună bine împreună la volum mic
PALETE = [("pian", "pian", None, None), ("pian", "pian", "violoncel", None), ("pian", "harpa", None, "vioara"),
          ("flaut", "pian", "contrabas", None), ("vioara", "pian", "violoncel", None), ("pian", "chitara", None, None),
          ("chitara", "harpa", "contrabas", None), ("pian", "pian", None, "corn"), ("harpa", "pian", "violoncel", None),
          ("violoncel", "pian", None, None), ("flaut", "harpa", None, "vioara"), ("pian", "harpa", "contrabas", "violoncel")]
STILURI_ACOMP = [[0, 2, 4, 2], [0, 4, 7, 4], [0, 2, 4, 7], [0, 4, 2, 4], [0, 7, 4, 7], [0, 4, 7, 9]]
_cache = {}


def instrument(nume):
    if nume not in _cache:
        d = {}
        for f in (SAMPLES / nume).glob("*.mp3"):
            if f.stem.isdigit():
                raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                                     capture_output=True, check=True).stdout
                d[int(f.stem)] = np.frombuffer(raw, np.float32).copy()
        if not d:
            raise FileNotFoundError(f"lipsesc sample-urile pentru {nume} în {SAMPLES}")
        _cache[nume] = d
    return _cache[nume]


def nota(nume, midi, lungime=None):
    """Sunetul notei (cel mai apropiat sample, transpus). `lungime` în secunde scurtează cu fade."""
    d = instrument(nume)
    k = min(d, key=lambda n: abs(n - midi))
    x, r = d[k], 2 ** ((midi - k) / 12)
    if abs(r - 1) > 1e-6:
        x = np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x).astype(np.float32)
    if lungime:
        n = min(len(x), int(lungime * SR))
        x = x[:n].copy()
        f = min(n, int(0.35 * SR))
        x[n - f:] *= np.linspace(1, 0, f, dtype=np.float32)
    return x


def parametri(seed):
    rnd = random.Random(seed)
    mod = rnd.choice(list(MODURI))
    return {"seed": seed, "tonica": rnd.randrange(53, 65), "mod": mod, "bpm": rnd.randrange(54, 78),
            "paleta": rnd.randrange(len(PALETE)), "acomp": rnd.randrange(len(STILURI_ACOMP)),
            "progA": rnd.randrange(len(PROGRESII)), "progB": rnd.randrange(len(PROGRESII)), "progC": rnd.randrange(len(PROGRESII))}


def compune(out, seed, secunde=360, **forta):
    """Scrie o piesă WAV de ~`secunde`. Întoarce dicționarul cu ce a ales (pentru raport și credite)."""
    p = {**parametri(seed), **forta}
    rnd = random.Random(seed * 7919 + 1)
    scara_mod = MODURI[p["mod"]]
    mel_i, acomp_i, bas_i, pad_i = PALETE[p["paleta"]]
    bataie = 60.0 / p["bpm"]
    masura = 4 * bataie
    masuri = max(16, int(round((secunde - 8) / masura)))
    total = masuri * masura + 8
    L = np.zeros((int(total * SR) + SR * 10, 2), np.float32)

    def pune(instr, midi, t, vel, pan=0.0, lung=None):
        t = max(0.0, t + rnd.uniform(-0.012, 0.012))
        a = nota(instr, midi, lung) * vel
        if vel < 0.3:   # notele moi sunt și mai „închise”
            a = np.convolve(a, np.ones(6) / 6, mode="same").astype(np.float32)
        i = int(t * SR)
        n = min(len(a), len(L) - i)
        if n > 0:
            L[i:i + n, 0] += a[:n] * (1 - pan) * 0.707
            L[i:i + n, 1] += a[:n] * (1 + pan) * 0.707

    def acord(trepta):
        return [p["tonica"] + scara_mod[(trepta + i) % 7] + 12 * ((trepta + i) // 7) for i in (0, 2, 4)]

    scara = [p["tonica"] + 12 * o + s for o in range(-2, 4) for s in scara_mod]
    # forma: intro, A, B, A', C (punte), A, final; fiecare parte are progresia ei
    intro, final = 4, 4
    corp = masuri - intro - final
    parti = ["A", "B", "A", "C", "A"]
    lung_parte = max(4, corp // len(parti))
    prog = {"A": PROGRESII[p["progA"]], "B": PROGRESII[p["progB"]], "C": PROGRESII[p["progC"]]}
    ritmuri = [[2, 2], [3, 1], [1, 1, 2], [4], [2, 1, 1], [1.5, 0.5, 2], [1, 3], [2, 1.5, 0.5]]
    motiv = [rnd.choice(ritmuri) for _ in range(4)]      # motivul ritmic al temei A, reluat (memorabil)
    reg_mel = (64, 84) if mel_i in ("pian", "flaut", "vioara") else (55, 76) if mel_i in ("chitara", "harpa") else (48, 67)
    mel = (reg_mel[0] + reg_mel[1]) // 2
    stil = STILURI_ACOMP[p["acomp"]]
    for b in range(masuri):
        t0 = b * masura
        if b >= masuri - 2:   # ritardando la final
            t0 += (b - (masuri - 2) + 1) * 0.3
        k = (b - intro) // lung_parte if intro <= b < masuri - final else -1
        parte = parti[min(k, len(parti) - 1)] if k >= 0 else "A"
        a = acord(prog[parte][b % 4])
        rad = a[0]
        while rad > 47:
            rad -= 12
        while rad < 36:
            rad += 12
        if b == masuri - 1:   # acordul final, arpegiat lent
            rad = p["tonica"]
            while rad > 47:
                rad -= 12
            for j, m in enumerate([rad, rad + 7, rad + 12, rad + scara_mod[2] + 12, rad + 19, rad + 24]):
                pune(acomp_i, m, t0 + j * 0.2, 0.42 - j * 0.03, pan=-0.3 + j * 0.12)
            if pad_i:
                pune(pad_i, a[0] + 12, t0, 0.16, pan=0.3, lung=6)
            continue
        # acompaniament: acord desfăcut
        tonuri = {0: rad, 2: rad + (a[1] - a[0]), 4: rad + (a[2] - a[0]), 7: rad + 12, 9: rad + (a[1] - a[0]) + 12}
        dens = 2 if parte == "C" else 1
        for j, st in enumerate(stil):
            for d in range(dens):
                pune(acomp_i, tonuri[st] + (12 if d else 0), t0 + j * bataie + d * bataie / 2,
                     (0.38 if j == 0 else 0.27) * rnd.uniform(0.9, 1.05) * (0.7 if d else 1), pan=-0.25)
        if bas_i and b >= 2:
            pune(bas_i, rad - 12 if rad - 12 >= 30 else rad, t0, 0.3, pan=0.0, lung=masura * 0.95)
        if pad_i and parte in ("B", "C") and b % 2 == 0:
            pune(pad_i, a[1] + 12, t0, 0.13, pan=0.35, lung=masura * 1.9)
        # melodia
        if b < intro or b >= masuri - final:
            if b >= masuri - final and b % 2 == 0:
                pune(mel_i, a[0] + 24, t0 + 2 * bataie, 0.28, pan=0.2)
            continue
        if (b - intro) % 4 == 3 and rnd.random() < 0.6:   # sfârșit de frază: notă lungă pe acord
            mel = min([c + 12 * o for c in a for o in (1, 2, 3) if reg_mel[0] <= c + 12 * o <= reg_mel[1]] or [mel],
                      key=lambda m: abs(m - mel))
            pune(mel_i, mel, t0, 0.48, pan=0.2, lung=masura * 1.1)
            continue
        rit = motiv[(b - intro) % 4] if parte == "A" else rnd.choice(ritmuri)
        tt = t0
        for j, du in enumerate(rit):
            if j == 0:
                cand = [c + 12 * o for c in a for o in (1, 2, 3)]
            else:
                cand = scara
            sus = reg_mel[1] + (3 if parte == "C" else 0)
            cand = [c for c in cand if reg_mel[0] <= c <= sus] or [s for s in scara if reg_mel[0] <= s <= reg_mel[1]]
            cand.sort(key=lambda m: abs(m - mel) + rnd.uniform(0, 3))
            mel = cand[0] if rnd.random() < 0.7 else cand[min(1, len(cand) - 1)]
            pune(mel_i, mel, tt, rnd.uniform(0.46, 0.58), pan=0.2, lung=du * bataie * 1.4 if mel_i in ("vioara", "violoncel", "flaut") else None)
            if parte == "B" and j == 0 and rnd.random() < 0.35:
                pune(mel_i, mel - 12, tt, 0.22, pan=0.1)
            tt += du * bataie
        if parte in ("B", "C") and (b - intro) % 4 == 0:   # arpegiu luminos la început de frază
            arp = "harpa" if acomp_i != "harpa" else "pian"
            for j, m in enumerate([a[0] + 24, a[1] + 24, a[2] + 24, a[0] + 36]):
                pune(arp, m, t0 + 2 * bataie + j * 0.16, 0.2, pan=0.45)

    x = L[: int(total * SR)]
    # reverb: răspuns la impuls sintetic (zgomot cu descreștere), convoluție FFT pe fiecare canal
    rlen = int(3.2 * SR)
    rr = np.random.default_rng(seed)
    env = np.exp(-np.arange(rlen) / (0.9 * SR)).astype(np.float32)
    canale = []
    nfft = 1 << int(np.ceil(np.log2(len(x) + rlen)))
    for c in range(2):
        ir = np.convolve(rr.standard_normal(rlen).astype(np.float32) * env, np.ones(24) / 24, mode="same")
        ir /= np.sqrt((ir ** 2).sum())
        ud = np.fft.irfft(np.fft.rfft(x[:, c], nfft) * np.fft.rfft(ir, nfft), nfft)[: len(x)]
        canale.append((0.72 * x[:, c] + 0.42 * ud).astype(np.float32))
    y = np.stack(canale, 1)
    y /= max(1e-6, float(np.abs(y).max())) / 0.8
    sunet = np.nonzero(np.abs(y).max(1) > 0.006)[0]       # tăiem coada liniștită (fără tăceri la final)
    if len(sunet):
        y = y[: min(len(y), int(sunet[-1]) + int(1.0 * SR))]
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-af", "lowpass=f=9500,afade=t=in:d=2,areverse,afade=t=in:d=4,areverse,loudnorm=I=-18:TP=-2:LRA=11",
                    "-ar", "48000", str(out)], input=y.tobytes(), check=True)
    note = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    return {**p, "fisier": Path(out).name, "secunde": round(len(y) / SR), "tonalitate": f"{note[p['tonica'] % 12]} {p['mod']}",
            "instrumente": [i for i in PALETE[p["paleta"]] if i]}


def plan_piese(tema, n):
    """n seed-uri pentru o temă, cu tonalități, moduri și palete diferite între piese vecine."""
    baza = int(hashlib.sha256(tema.encode()).hexdigest()[:8], 16)
    ales, s = [], baza
    while len(ales) < n:
        s += 1
        p = parametri(s)
        if ales:
            q = parametri(ales[-1])
            if p["tonica"] == q["tonica"] or p["paleta"] == q["paleta"] or p["mod"] == q["mod"]:
                continue
            vechi = [parametri(x) for x in ales]          # nicio combinație tonalitate + instrumente repetată
            if len(ales) < 12 and any((v["tonica"], v["paleta"]) == (p["tonica"], p["paleta"]) or
                                      (v["tonica"] % 12, v["mod"]) == (p["tonica"] % 12, p["mod"]) for v in vechi):
                continue
        ales.append(s)
    return ales


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", nargs="?")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--secunde", type=int, default=360)
    ap.add_argument("--plan", help="tema: compune --n piese diferite în --dir")
    ap.add_argument("--n", type=int, default=8)
    ap.add_argument("--dir", default=".")
    a = ap.parse_args()
    if a.plan:
        d = Path(a.dir)
        d.mkdir(parents=True, exist_ok=True)
        for i, s in enumerate(plan_piese(a.plan, a.n)):
            print(json.dumps(compune(d / f"piesa_{i:02d}.wav", s, a.secunde), ensure_ascii=False))
    else:
        print(json.dumps(compune(a.out or "piesa.wav", a.seed, a.secunde), ensure_ascii=False))


if __name__ == "__main__":
    main()
