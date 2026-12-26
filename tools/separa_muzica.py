#!/usr/bin/env python3
"""Separatorul: desface o melodie pe instrumente (voce, tobe, bas, restul) cu Demucs.

Demucs e open source (MIT, Meta Research), gratuit, merge pe procesor (mai încet) sau pe placă video.
Modelul (htdemucs, ~80 MB) se descarcă singur la prima rulare. Pe GitHub Actions o piesă de 3 minute
durează câteva minute.

  pip install demucs                                     # o singură dată
  python3 tools/separa_muzica.py piesa.mp3 --dir instrumente/
  python3 tools/separa_muzica.py piesa.mp3 --dir x --doua    # doar „voce” și „fără voce” (karaoke)
  python3 tools/separa_muzica.py piesa.mp3 --dir x --test    # fără Demucs: filtre ffmpeg, doar ca lanțul să poată fi încercat

Scrie în --dir câte un MP3 pe instrument: voce.mp3, tobe.mp3, bas.mp3, restul.mp3 (sau voce.mp3 + fara_voce.mp3).
Folosește-l doar pe muzică pe care ai voie s-o prelucrezi (a ta, compusă de robot sau cu licență liberă).
"""
import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

NUME = {"vocals": "voce", "drums": "tobe", "bass": "bas", "other": "restul", "no_vocals": "fara_voce"}


def separa_demucs(sursa, dest, doua=False, model="htdemucs"):
    with tempfile.TemporaryDirectory() as tmp:
        cmd = [sys.executable, "-m", "demucs", "-n", model, "--mp3", "--mp3-bitrate", "256", "-o", tmp, str(sursa)]
        if doua:
            cmd += ["--two-stems", "vocals"]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise SystemExit("Demucs a dat eroare (e instalat? pip install demucs):\n" + (r.stderr or r.stdout)[-800:])
        gasite = list(Path(tmp).rglob("*.mp3"))
        if not gasite:
            raise SystemExit("Demucs nu a scris nicio pistă.")
        for f in gasite:
            shutil.move(str(f), dest / f"{NUME.get(f.stem, f.stem)}.mp3")


def separa_test(sursa, dest, doua=False):
    """Fără Demucs: benzi de frecvență cu ffmpeg (NU e separare adevărată, doar pentru teste)."""
    filtre = {"voce": "bandpass=f=1500:w=1800", "fara_voce": "pan=stereo|c0=c0-c1|c1=c1-c0"} if doua else \
        {"bas": "lowpass=f=200", "tobe": "highpass=f=5000", "voce": "bandpass=f=1500:w=1800", "restul": "highpass=f=200,lowpass=f=5000"}
    for nume, af in filtre.items():
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(sursa), "-af", af, "-b:a", "192k",
                        str(dest / f"{nume}.mp3")], check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sursa")
    ap.add_argument("--dir", default="instrumente")
    ap.add_argument("--doua", action="store_true", help="doar voce + fără voce (karaoke)")
    ap.add_argument("--model", default="htdemucs", help="htdemucs (implicit), htdemucs_ft (mai bun, mai lent), htdemucs_6s")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    sursa, dest = Path(a.sursa), Path(a.dir)
    if not sursa.exists():
        raise SystemExit(f"Nu găsesc {sursa}")
    dest.mkdir(parents=True, exist_ok=True)
    (separa_test if a.test else separa_demucs)(sursa, dest, a.doua, **({} if a.test else {"model": a.model}))
    piste = sorted(dest.glob("*.mp3"))
    print("Piste:", ", ".join(p.name for p in piste))


if __name__ == "__main__":
    main()
