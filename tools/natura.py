#!/usr/bin/env python3
"""Sunetele naturii pentru fabrică: valuri, lac, pârâu, ploaie, furtună departe, păsări, vânt, greieri, foc, cascadă,
fântână de bambus (apa care curge dintr-o țeavă de bambus într-un bazin de piatră, ca în grădinile zen).

Sunt înregistrări reale de pe Freesound, toate CC0 (domeniu public: libere și pentru clipuri monetizate), listate
în muzica/natura/CREDITE.md. Fiecare e tăiată la ~2,5 minute curate și se repetă fără cusătură (crossfade lung),
cât e nevoie. Dacă un fișier lipsește, cade pe sunetul sintetic vechi din make_video.

Ce a învățat de la canalele mari de muzică terapeutică (analiză Gemini, 26 dec 2026):
  - natura e un „pat” continuu sub muzică, fără schimbări bruște (nimic care să trezească omul);
  - valurile pot sta destul de sus (3–8 dB sub muzică), păsările și vântul mult mai jos (12–15 dB);
  - sunetul se potrivește cu ce se vede: valuri la plajă, pârâu în pădure, ploaie la cabană, greieri noaptea.

  python3 tools/natura.py --lista
  python3 tools/natura.py valuri 600 valuri.wav          # 10 minute de valuri, fără cusături
  python3 tools/natura.py --alege "misty forest stream at dawn"
"""
import argparse
import re
import subprocess
import tempfile
import sys
from pathlib import Path

import numpy as np

SR = 48000
DOSAR = Path(__file__).resolve().parent.parent / "muzica" / "natura"

# tema: (cu câți dB sub muzică, ce se aude, în engleză pentru descriere)
SUNETE = {
    "valuri": (7, "gentle ocean waves"),
    "lac": (9, "soft water lapping on a lake shore"),
    "parau": (10, "a forest stream"),
    "ploaie": (9, "gentle rain"),
    "furtuna": (10, "soft rain with distant thunder"),
    "pasari": (14, "birdsong in the forest"),
    "vant": (14, "a light breeze"),
    "greieri": (14, "night crickets"),
    "foc": (11, "a crackling fireplace"),
    "cascada": (10, "a distant waterfall"),
    "fantana_bambus": (10, "a bamboo water fountain trickling into a stone basin"),
}
# ce se aude pentru fiecare temă (cuvinte din tema clipului, în engleză sau română); primul găsit câștigă
CUVINTE = [
    ("furtuna", r"thunder|storm|furtun|tunet"),
    ("ploaie", r"rain|ploai|drizzle|burni"),
    ("cascada", r"waterfall|cascad"),
    ("valuri", r"ocean|sea\b|beach|wave|coast|shore|island|tropical|lagoon|bay\b|ocean|mare\b|plaj|valur|insul"),
    ("lac", r"lake|pond|lac\b|lacul|iaz"),
    # fântâna de bambus doar când chiar se vede una (sau o grădină zen); o fântână de marmură sau din piață nu e ea
    ("fantana_bambus", r"tsukubai|shishi.?odoshi|bamboo (water )?fountain|fountain.{0,40}bamboo|bamboo.{0,40}fountain|"
                       r"bambus.{0,40}f[aâ]nt[aâ]n|f[aâ]nt[aâ]n.{0,40}bambus|zen garden|gr[aă]din[aă] zen|"
                       r"\bzen\b.{0,40}(fountain|f[aâ]nt[aâ]n)|(fountain|f[aâ]nt[aâ]n).{0,40}\bzen\b"),
    ("parau", r"stream|river|brook|creek|pârâu|parau|râu|rau\b|izvor"),
    ("foc", r"\bfire\b|fireplace|campfire|bonfire|cabin|hearth|cozy|candle|foc\b|șemineu|semineu|caban"),
    ("greieri", r"night|moon|\bstars?\b|starry|noapte|lună|luna\b|stele"),
    ("pasari", r"forest|garden|meadow|flower|spring|morning|dawn|bird|pădure|padure|grădin|gradin|pajiște|flori|păsări|pasari|dimineaț"),
    ("vant", r"mountain|desert|snow|winter|autumn|valley|munte|zăpad|zapad|iarn|toamn|vale"),
]
# un al doilea strat, foarte încet, care face scena mai vie (ex. păsări peste pârâu), cu câți dB sub primul strat
STRAT_DOI = {"parau": ("pasari", 8), "lac": ("pasari", 10), "cascada": ("pasari", 10)}


def alege(text):
    """Sunetul potrivit temei (ex. „misty forest stream” -> parau). None dacă nu se potrivește nimic."""
    t = (text or "").lower()
    for nume, regex in CUVINTE:
        if re.search(regex, t):
            return nume
    return None


def fisier(nume):
    f = DOSAR / f"{nume}.mp3"
    return f if f.exists() else None


def citeste(cale):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(cale), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def unitate(x, crossfade=6.0):
    """O bucată care se poate repeta fără cusătură: finalul e topit în început (trecere egală ca putere)."""
    cf = int(min(crossfade, len(x) / SR / 3) * SR)
    t = np.linspace(0, np.pi / 2, cf, dtype=np.float32)[:, None]
    u = x[:len(x) - cf].copy()
    u[:cf] = x[:cf] * np.sin(t) + x[len(x) - cf:] * np.cos(t)
    return u


def bucla(x, secunde, crossfade=6.0):
    """Repetă x până la `secunde`, fără să se audă unde începe din nou (în memorie; pentru durate scurte)."""
    n = int(secunde * SR)
    if len(x) >= n:
        return x[:n].copy()
    u = unitate(x, crossfade)
    return np.tile(u, (n // len(u) + 1, 1))[:n]


def scrie(x, out):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "pcm_s16le", str(out)], input=x.astype(np.float32).tobytes(), check=True)


def strat(nume, secunde, out):
    """Scrie în `out` (WAV) sunetul `nume` pe `secunde`, cu stratul al doilea dacă tema are unul.
    Întoarce False dacă lipsește fișierul (atunci fabrica folosește sunetul sintetic)."""
    f = fisier(nume)
    if not f:
        return False
    # în memorie stă doar câte o bucată de ~2 minute; repetarea până la ore o face ffmpeg (puțină memorie)
    straturi = [unitate(citeste(f))]
    if nume in STRAT_DOI and fisier(STRAT_DOI[nume][0]):
        al_doilea, db = STRAT_DOI[nume]
        z = unitate(citeste(fisier(al_doilea)))
        r1 = np.sqrt(np.mean(straturi[0] ** 2)) + 1e-9
        r2 = np.sqrt(np.mean(z ** 2)) + 1e-9
        straturi.append(z * (r1 / r2) * 10 ** (-db / 20))
    varf = sum(float(np.abs(s).max()) for s in straturi)      # vârful sumei nu poate trece de suma vârfurilor
    with tempfile.TemporaryDirectory() as d:
        intrari = []
        for i, s in enumerate(straturi):
            scrie(s * (0.5 / max(1e-6, varf)), Path(d) / f"s{i}.wav")
            intrari += ["-stream_loop", "-1", "-i", str(Path(d) / f"s{i}.wav")]
        mix = ["-filter_complex", f"amix=inputs={len(straturi)}:normalize=0"] if len(straturi) > 1 else []
        subprocess.run(["ffmpeg", "-y", "-v", "error", *intrari, *mix, "-t", f"{secunde:.3f}",
                        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(out)], check=True)
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("nume", nargs="?", choices=list(SUNETE))
    ap.add_argument("secunde", nargs="?", type=float, default=120)
    ap.add_argument("out", nargs="?", default="natura.wav")
    ap.add_argument("--lista", action="store_true")
    ap.add_argument("--alege", help="tema clipului: spune ce sunet i se potrivește")
    a = ap.parse_args()
    if a.lista:
        for k, (db, ce) in SUNETE.items():
            print(f"{k:8} {db:>3} dB sub muzică  {ce}  {'✓' if fisier(k) else 'lipsește'}")
    elif a.alege is not None:
        print(alege(a.alege))
    elif a.nume:
        if not 1 <= a.secunde <= 6 * 3600:
            ap.error("secunde: între 1 și 21600")
        sys.exit(0 if strat(a.nume, a.secunde, a.out) else "lipsește fișierul pentru " + a.nume)
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
