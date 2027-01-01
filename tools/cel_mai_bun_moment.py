#!/usr/bin/env python3
"""Găsește cel mai frumos moment dintr-un clip lung al tău (de ex. un clip de 3 ore) și, la cerere, face din el un Short.

Totul local, fără chei API (ideea „scorului local” vine din proiectul Luna; codul e al nostru):
la fiecare 2 secunde ia un cadru mic și îi dă note pentru claritate, culori vii, lumină potrivită și
mișcare blândă (nici imagine înghețată, nici agitație). Fereastra cu media cea mai bună câștigă.

  python3 tools/cel_mai_bun_moment.py clip.mp4                       # tipărește cele mai bune 3 ferestre de 58 s
  python3 tools/cel_mai_bun_moment.py clip.mp4 --short short.mp4      # și taie Short-ul vertical 1080x1920
  python3 tools/cel_mai_bun_moment.py clip.mp4 --secunde 30 --pas 3
"""
import argparse
import json
import subprocess

import numpy as np

W, H = 160, 90


def durata(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(cale)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def cadre(cale, pas):
    """Cadrele mici, câte unul la `pas` secunde, în loturi (un clip de 3 ore nu încape deodată în memorie)."""
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(cale), "-vf", f"fps=1/{pas},scale={W}:{H}",
                             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    marime = W * H * 3
    while True:
        bloc = proc.stdout.read(marime * 300)
        if len(bloc) < marime:
            break
        yield np.frombuffer(bloc[: len(bloc) // marime * marime], np.uint8).reshape(-1, H, W, 3)
    if proc.wait() != 0:
        raise RuntimeError(f"ffmpeg nu a putut citi {cale}")


def masuri(fr, prec=None):
    """Măsurile brute ale unui lot de cadre: claritate, culoare, lumină, mișcare (față de cadrul dinainte)."""
    f = fr.astype(np.float32) / 255
    gri = f.mean(3)
    lap = np.abs(4 * gri[:, 1:-1, 1:-1] - gri[:, :-2, 1:-1] - gri[:, 2:, 1:-1] - gri[:, 1:-1, :-2] - gri[:, 1:-1, 2:])
    rg, yb = f[..., 0] - f[..., 1], (f[..., 0] + f[..., 1]) / 2 - f[..., 2]
    culoare = np.sqrt(rg.std((1, 2)) ** 2 + yb.std((1, 2)) ** 2) + 0.3 * np.sqrt(rg.mean((1, 2)) ** 2 + yb.mean((1, 2)) ** 2)
    anterior = gri[:1] if prec is None else prec[None]
    misc = np.abs(np.diff(np.concatenate([anterior, gri]), axis=0)).mean((1, 2))
    return np.stack([lap.mean((1, 2)), culoare, gri.mean((1, 2)), misc], 1), gri[-1]


def note_cadre(loturi):
    rez, prec = [], None
    for fr in loturi:
        m, prec = masuri(fr, prec)
        rez.append(m)
    if not rez:
        raise RuntimeError("clipul nu are cadre video")
    m = np.concatenate(rez)
    claritate, culoare, luminozitate, misc = m.T
    lumina = 1 - np.abs(luminozitate - 0.5) * 2                     # nici prea întunecat, nici ars
    blanda = np.exp(-((misc - 0.02) / 0.03) ** 2)                  # mișcare mică, liniștită
    norm = lambda v: (v - v.min()) / (np.ptp(v) + 1e-9)
    scor = 0.3 * norm(claritate) + 0.3 * norm(culoare) + 0.2 * lumina + 0.2 * blanda
    scor[luminozitate < 0.06] = 0                                   # cadre negre
    return scor


def cele_mai_bune(scor, pas, secunde, n=3):
    k = max(1, int(round(secunde / pas)))
    if len(scor) <= k:
        return [(0.0, float(scor.mean()) if len(scor) else 0.0)]
    medii = np.convolve(scor, np.ones(k) / k, mode="valid")
    alese = []
    for i in np.argsort(medii)[::-1]:
        if all(abs(i - j) >= k for j, _ in alese):
            alese.append((int(i), float(medii[i])))
        if len(alese) == n:
            break
    return [(i * pas, s) for i, s in alese]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clip")
    ap.add_argument("--secunde", type=float, default=58)
    ap.add_argument("--pas", type=float, default=2)
    ap.add_argument("--short", help="taie cea mai bună fereastră ca Short vertical 1080x1920")
    a = ap.parse_args()
    if a.pas <= 0 or a.secunde <= 0:
        ap.error("--pas și --secunde trebuie să fie mai mari ca 0")
    if a.short and a.short.startswith("-"):
        a.short = "./" + a.short
    scor = note_cadre(cadre(a.clip, a.pas))
    top = cele_mai_bune(scor, a.pas, a.secunde)
    print(json.dumps([{"start": round(t, 1), "scor": round(s, 3)} for t, s in top], ensure_ascii=False))
    if a.short:
        start = min(top[0][0], max(0.0, durata(a.clip) - a.secunde))
        vf = ("split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:2[fond];"
              "[b]scale=1080:-2[fata];[fond][fata]overlay=(W-w)/2:(H-h)/2,format=yuv420p")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(start), "-t", str(a.secunde), "-i", a.clip,
                        "-filter_complex", vf, "-af", f"afade=t=in:d=1,afade=t=out:st={a.secunde - 2}:d=2",
                        "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-c:a", "aac", "-b:a", "192k", a.short],
                       check=True)
        print("Short:", a.short, f"(de la {start:.0f} s)")


if __name__ == "__main__":
    main()
