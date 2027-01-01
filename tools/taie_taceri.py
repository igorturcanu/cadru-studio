#!/usr/bin/env python3
"""Taie pauzele lungi dintr-o înregistrare cu voce (audio sau video), lăsând respirații scurte, naturale.

Pentru vocea din Glas Studio, Planora Shorts sau orice clip în care vorbește cineva.
(Ideea vine din „Auto Cut Silence” al proiectului Luna; codul e scris de noi, cu ffmpeg.)

  python3 tools/taie_taceri.py voce.wav voce_curata.wav
  python3 tools/taie_taceri.py clip.mp4 clip_alert.mp4 --prag -38 --pauza 0.6 --pastreaza 0.25

--prag      sub câți dB e „liniște” (implicit −40)
--pauza     doar pauzele mai lungi de atât se scurtează (secunde, implicit 0,7)
--pastreaza cât rămâne din fiecare pauză scurtată (secunde, implicit 0,3: o respirație)
Nu se atinge muzica relaxantă: acolo pauzele sunt verificate de Urechea, nu tăiate.
"""
import argparse
import re
import subprocess
import sys


def durata(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(cale)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def are_video(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_type",
                        "-of", "csv=p=0", str(cale)], capture_output=True, text=True)
    return "video" in r.stdout


def pauze(cale, prag, minim):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(cale), "-af", f"silencedetect=n={prag}dB:d={minim}",
                        "-f", "null", "-"], capture_output=True, text=True)
    st = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", r.stderr)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    return list(zip(st, en + [None] * (len(st) - len(en))))


def bucati_pastrate(dur, lista, pastreaza):
    """Bucățile care rămân: tot, minus mijlocul fiecărei pauze lungi (rămân `pastreaza` secunde din ea)."""
    out, t = [], 0.0
    for a, b in lista:
        b = dur if b is None else b
        a = max(0.0, a)
        jum = pastreaza / 2
        if b - a <= pastreaza:
            continue
        out.append((t, a + jum))
        t = b - jum
    out.append((t, dur))
    return [(round(a, 3), round(b, 3)) for a, b in out if b - a > 0.02]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare")
    ap.add_argument("iesire")
    ap.add_argument("--prag", type=float, default=-40)
    ap.add_argument("--pauza", type=float, default=0.7)
    ap.add_argument("--pastreaza", type=float, default=0.3)
    a = ap.parse_args()
    if a.pauza <= 0 or a.pastreaza < 0:
        ap.error("--pauza trebuie să fie peste 0, iar --pastreaza cel puțin 0")
    if a.iesire.startswith("-"):
        a.iesire = "./" + a.iesire
    dur = durata(a.intrare)
    buc = bucati_pastrate(dur, pauze(a.intrare, a.prag, a.pauza), a.pastreaza)
    if len(buc) == 1 and buc[0] == (0.0, round(dur, 3)):
        print("Nicio pauză lungă: fișierul rămâne cum e.")
    expr = "+".join(f"between(t,{x},{y})" for x, y in buc)
    video = are_video(a.intrare)
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", a.intrare,
           "-af", f"aselect='{expr}',asetpts=N/SR/TB"]
    if video:
        cmd += ["-vf", f"select='{expr}',setpts=N/FRAME_RATE/TB"]
    cmd.append(a.iesire)
    subprocess.run(cmd, check=True)
    nou = durata(a.iesire)
    print(f"{a.intrare}: {dur:.1f} s -> {nou:.1f} s ({len(buc) - 1} pauze scurtate)")


if __name__ == "__main__":
    sys.exit(main())
