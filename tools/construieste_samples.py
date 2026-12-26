#!/usr/bin/env python3
"""Construiește notele din muzica/samples din bibliotecile gratuite originale.

Surse (se descarcă o singură dată, de pe GitHub):
  - Salamander Grand Piano V3, Alexander Holm, CC BY 3.0
    https://codeload.github.com/sfzinstruments/SalamanderGrandPiano/zip/refs/heads/master  (~750 MB, FLAC 48 kHz/24 biți)
  - VSCO 2 Community Edition, Versilian Studios / Sam Gossner, CC0
    https://codeload.github.com/sgossner/VSCO-2-CE/zip/refs/heads/master  (~2,3 GB, WAV)

Ce iese, în muzica/samples/<instrument>/<nota MIDI>.mp3 (stereo, 48 kHz, 128 kb/s):
  pian/        Salamander, stratul de forță 9 din 16 (mediu)  -> folosit și de generatorul din browser
  pian_moale/  Salamander, stratul 5  (note cântate încet: culoare mai caldă)
  pian_tare/   Salamander, stratul 13 (note accentuate: culoare mai luminoasă)
  vioara/      VSCO, vioară solo, arcuș cu vibrato (p)
  violoncel/   VSCO, secție de violoncele, susținut cu vibrato
  contrabas/   VSCO, contrabas solo, susținut cu vibrato
  harpa/       VSCO, harpă
  flaut/       VSCO, flaut, susținut cu vibrato
  corn/        VSCO, corn francez, susținut
  corzi/       VSCO, secție de viori, susținut (pad cald de orchestră)
  chitara/     rămâne cea din tonejs-instruments (VSCO nu are chitară)

Înălțimea fiecărei note e verificată prin măsurare (nu doar din nume): dacă o bibliotecă numerotează
octavele altfel, nota e mutată la octava corectă.

  python3 tools/construieste_samples.py --salamander sal.zip --vsco vsco.zip
"""
import argparse
import re
import subprocess
import tempfile
import zipfile
from collections import Counter
from pathlib import Path

import numpy as np

AICI = Path(__file__).resolve().parent
DEST = AICI.parent / "muzica" / "samples"
SR = 48000
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}

# instrument: (arhiva, dosar în arhivă, regex pe numele fișierului cu grupul "n" = nota, preferința de strat, secunde)
VSCO = {
    "vioara": ("Strings/Solo Violin/Arco Vib/", r"_(?P<n>[A-G]#?\d)_(?P<s>p|f)", ["p", "f"], 7),
    "violoncel": ("Strings/Cello Section/susvib/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)", ["v1", "v2", "v3"], 7),
    "contrabas": ("Strings/Solo Contrabass/SusVib/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)", ["v1", "v2", "v3"], 7),
    "harpa": ("Strings/Harp/", r"_(?P<n>[A-G]#?\d)_(?P<s>mf)", ["mf"], 7),
    "flaut": ("Woodwinds/Flute/susvib/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)_1", ["v1"], 7),
    "corn": ("Brass/F Horn/sus/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)", ["v1", "v2", "v3"], 7),
    "corzi": ("Strings/Violin Section/susVib/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)", ["v1", "v2"], 7),
}
PIAN = {"pian": 9, "pian_moale": 5, "pian_tare": 13}
MAX_FISIER = 200 * 1024 * 1024        # o notă nu are peste 200 MB: altfel arhiva e stricată sau capcană


def midi_din_nume(n):
    return (int(n[-1]) + 1) * 12 + NOTE[n[:-1]]


def citeste(cale):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(cale), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def frecventa(x):
    """Frecvența fundamentală (Hz) pe partea stabilă a notei, prin autocorelație."""
    m = x.mean(1)
    start = int(0.25 * SR)
    seg = m[start:start + int(0.5 * SR)]
    if len(seg) < SR // 4:
        seg = m[: int(0.5 * SR)]
    seg = (seg - seg.mean()) * np.hanning(len(seg))
    n = 1 << int(np.ceil(np.log2(2 * len(seg))))
    ac = np.fft.irfft(np.abs(np.fft.rfft(seg, n)) ** 2)[: len(seg)]
    lo, hi = int(SR / 2200), int(SR / 25)
    k = lo + int(np.argmax(ac[lo:hi]))
    return SR / k if ac[k] > 0 else 0.0


def octava_corecta(midi_nume, f0):
    """Cu câte octave diferă nota reală de nume (−1, 0, +1, +2); 0 dacă măsurarea nu e sigură."""
    if f0 <= 0:
        return None
    reala = 69 + 12 * np.log2(f0 / 440)
    best = min((-24, -12, 0, 12, 24), key=lambda d: abs(reala - (midi_nume + d)))
    # autocorelația poate prinde și o subarmonică (o cvintă sau o octavă mai jos): acceptăm doar potriviri strânse
    return best if abs(reala - (midi_nume + best)) < 0.6 else None


def scrie(x, dest, secunde):
    x = x[: int(secunde * SR)].copy()
    # tăiem tăcerea de la început (atacul pornește imediat) și închidem cu un fade natural
    vf = np.abs(x).max(1)
    prag = vf.max() * 0.02
    st = max(0, int(np.argmax(vf > prag)) - 48)
    x = x[st:]
    f = min(len(x), int(1.2 * SR))
    x[len(x) - f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None] ** 2
    x *= 0.891 / max(1e-6, float(np.abs(x).max()))   # vârf la −1 dBFS
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "128k", str(dest)], input=x.tobytes(), check=True)


def pian(arhiva, tmp):
    z = zipfile.ZipFile(arhiva)
    for nume_dosar, strat in PIAN.items():
        d = DEST / nume_dosar
        alese = [i for i in z.infolist() if (m := re.search(r"Samples/([A-G]#?\d)v(\d+)\.flac$", i.filename))
                 and int(m.group(2)) == strat and i.file_size < MAX_FISIER]
        if not alese:                         # arhivă greșită: notele vechi rămân
            print(nume_dosar, ": nicio notă în arhivă, rămân cele vechi")
            continue
        for f in d.glob("*.mp3"):
            f.unlink()
        for info in alese:
            m = re.search(r"Samples/([A-G]#?\d)v(\d+)\.flac$", info.filename)
            midi = midi_din_nume(m.group(1))
            src = Path(z.extract(info, tmp))
            secunde = 14 if midi < 60 else 11 if midi < 84 else 7
            scrie(citeste(src), d / f"{midi}.mp3", secunde)
            src.unlink()
        print(nume_dosar, len(list(d.glob("*.mp3"))), "note")


def vsco(arhiva, tmp):
    z = zipfile.ZipFile(arhiva)
    for instr, (dosar, regex, pref, secunde) in VSCO.items():
        alese = {}
        for info in z.infolist():
            if f"/{dosar}" not in info.filename or not info.filename.lower().endswith(".wav") or info.file_size > MAX_FISIER:
                continue
            m = re.search(regex, Path(info.filename).name)
            if not m:
                continue
            midi = midi_din_nume(m.group("n"))
            rang = pref.index(m.group("s")) if m.group("s") in pref else 99
            if midi not in alese or rang < alese[midi][0]:
                alese[midi] = (rang, info)
        # măsurăm înălțimea: o bibliotecă poate numerota octavele cu una mai jos sau mai sus
        sunete, voturi = {}, Counter()
        for midi, (_, info) in alese.items():
            src = Path(z.extract(info, tmp))
            x = citeste(src)
            src.unlink()
            sunete[midi] = x
            d = octava_corecta(midi, frecventa(x))
            if d is not None:
                voturi[d] += 1
        if not sunete:                        # arhivă greșită: notele vechi rămân
            print(instr, ": nicio notă în arhivă, rămân cele vechi")
            continue
        mutare = voturi.most_common(1)[0][0] if voturi else 0
        d = DEST / instr
        for f in d.glob("*.mp3"):
            f.unlink()
        for midi, x in sunete.items():
            scrie(x, d / f"{midi + mutare}.mp3", secunde)
        note = sorted(m + mutare for m in sunete)
        print(instr, len(note), "note", f"(octava mutată cu {mutare:+d})" if mutare else "", note)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--salamander", help="arhiva zip SalamanderGrandPiano (sfzinstruments)")
    ap.add_argument("--vsco", help="arhiva zip VSCO-2-CE")
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        if a.salamander:
            pian(a.salamander, tmp)
        if a.vsco:
            vsco(a.vsco, tmp)


if __name__ == "__main__":
    main()
