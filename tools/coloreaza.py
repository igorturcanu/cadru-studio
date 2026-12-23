#!/usr/bin/env python3
"""Agentul Colorist: dă pozelor și clipurilor reale stilurile de culoare din pozele-model
(spectru UV, termic, infraroșu, polarizare, fuziune, culori vii tropicale, neon, albastru „cyber”).

Lucrează doar cu ffmpeg, local, gratuit, fără AI: poza rămâne aceeași (aceleași forme, același autor),
se schimbă doar culorile, contrastul și strălucirea. Merge pe orice rezoluție (1080p, 4K, 8K).

  python3 tools/coloreaza.py poza.jpg --stil termic --out termic.jpg
  python3 tools/coloreaza.py poza.jpg --toate --out foaie.jpg      # foaie cu toate stilurile, alături
  python3 tools/coloreaza.py clip.mp4 --stil uv --out clip_uv.mp4   # merge și pe clipuri video

Atenție la YouTube: stilurile „uv”, „termic”, „infrarosu” sunt efecte artistice, nu imagini reale
din camere speciale; în titlu/descriere nu scrie că sunt filmări termice adevărate.
"""
import argparse
import subprocess
import sys
from pathlib import Path


def _harta(puncte):
    """Hartă de gradient pe luminozitate: listă de (prag 0..1, (r, g, b) 0..255) → filtru curves."""
    canale = []
    for k in range(3):
        canale.append(" ".join(f"{p:.3f}/{c[k] / 255:.3f}" for p, c in puncte))
    return (f"format=gray,format=rgb24,curves=r='{canale[0]}':g='{canale[1]}':b='{canale[2]}'")


def _stralucire(intensitate, sigma=18):
    """Strălucire (bloom): copie neclară pusă peste original în modul „screen”."""
    return (f"split[o][s];[s]gblur=sigma={sigma}[s2];"
            f"[o][s2]blend=all_mode=screen:all_opacity={intensitate}")


# nume: (descriere, filtru ffmpeg pe un singur flux video)
STILURI = {
    "vii": ("Culori vii tropicale (apă turcoaz, verde crud, cer adânc), ca pozele de pe Pinterest",
            "eq=contrast=1.12:saturation=1.55:gamma=1.1,"
            "colorbalance=rs=-0.06:bs=0.08:rh=0.05:gh=0.02:bh=-0.04,"
            "unsharp=5:5:0.6,vignette=PI/6"),
    "neon": ("Neon și pete de culoare (poza 4: AI Art + Typography): saturat, magenta/cyan/portocaliu, strălucire",
             "eq=contrast=1.22:saturation=2.0:gamma=1.05,"
             "colorbalance=rs=0.10:gs=-0.06:bs=0.16:rm=0.06:bm=0.06:rh=0.10:gh=0.03:bh=-0.08,"
             + _stralucire(0.25, 22) + ",eq=saturation=1.4:contrast=1.15,unsharp=5:5:0.8,vignette=PI/4.5"),
    "cyber": ("Albastru „cyber” strălucitor (poza 5: Uzman Editör): tot în albastru, negre adânci, lumini reci",
              "colorchannelmixer=rr=0.2:rg=0.15:rb=0.05:gr=0.15:gg=0.45:gb=0.3:br=0.25:bg=0.55:bb=0.9,"
              "eq=contrast=1.3:saturation=1.5:gamma=0.85,"
              + _stralucire(0.4, 20) + ",eq=contrast=1.1:gamma=0.9,vignette=PI/4"),
    "uv": ("Ultraviolet (poza cu cerbul, cadrul 2): violet și indigo, luminile aproape albe",
           _harta([(0, (8, 0, 30)), (0.35, (70, 20, 160)), (0.65, (150, 90, 255)), (1, (235, 220, 255))])
           + "," + _stralucire(0.3, 16)),
    "termic": ("Termic infraroșu (cadrul 4): negru → violet → roșu → portocaliu → galben, ca la camera termică",
               _harta([(0, (10, 0, 40)), (0.25, (90, 10, 150)), (0.5, (220, 30, 90)),
                       (0.72, (255, 120, 0)), (0.9, (255, 220, 40)), (1, (255, 255, 220))])),
    "infrarosu": ("Infraroșu apropiat (cadrul 3): alb-negru, frunzele și iarba albe ca zăpada, cerul întunecat",
                  "colorchannelmixer=rr=0.1:rg=1.3:rb=-0.4:gr=0.1:gg=1.3:gb=-0.4:br=0.1:bg=1.3:bb=-0.4,"
                  "format=gray,eq=contrast=1.35:gamma=1.05,format=rgb24," + _stralucire(0.25, 12)),
    "polarizare": ("Polarizare (cadrul 5): fără reflexii albe, cer albastru adânc, detalii clare, contrast mare",
                   "eq=contrast=1.25:saturation=1.3:gamma=1.08,"
                   "colorbalance=bs=0.06:bm=0.05:rh=-0.03:bh=0.03,"
                   "curves=master='0/0 0.25/0.18 0.75/0.82 1/0.97',unsharp=7:7:0.9"),
    "fuziune": ("Fuziune (cadrul 6): culori reale foarte vii + strălucire rece cyan, ca printr-un ecran",
                "eq=contrast=1.15:saturation=1.7,"
                "colorbalance=bs=0.12:gs=0.04:bh=0.06:rh=0.04,"
                + _stralucire(0.3, 24) + ",eq=saturation=1.3:contrast=1.12:gamma=1.08,unsharp=5:5:0.6,vignette=PI/5"),
}


# întâi întinde luminile și umbrele (pozele întunecate nu se mai „îneacă” în stil);
# la clipuri, cu netezire pe 24 de cadre, ca să nu pâlpâie
NORMAL = "normalize=strength=0.5:smoothing={n}"


def ruleaza(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit("ffmpeg a eșuat:\n" + r.stderr[-1500:])


def e_video(p):
    return Path(p).suffix.lower() in (".mp4", ".mov", ".webm", ".mkv")


def coloreaza(intrare, iesire, stil):
    """Aplică un stil pe o poză sau un clip. Păstrează rezoluția."""
    if stil not in STILURI:
        sys.exit(f"Stil necunoscut: {stil}. Stiluri: {', '.join(STILURI)}")
    vf = "format=rgb24," + NORMAL.format(n=24 if e_video(intrare) else 0) + "," + STILURI[stil][1]
    if e_video(intrare):
        ruleaza(["ffmpeg", "-y", "-v", "error", "-i", str(intrare), "-filter_complex", vf + ",format=yuv420p",
                 "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-c:a", "copy", str(iesire)])
    else:
        ruleaza(["ffmpeg", "-y", "-v", "error", "-i", str(intrare), "-filter_complex", vf,
                 "-frames:v", "1", "-q:v", "2", str(iesire)])
    return Path(iesire)


def foaie(intrare, iesire, stiluri=None, latime=640):
    """Foaie de comparație: originalul + fiecare stil, cu numele dedesubt."""
    stiluri = stiluri or list(STILURI)
    n = len(stiluri) + 1
    col = 3
    parti, filtre = [], []
    sursa = ["-ss", "4"] if e_video(intrare) else []
    font = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                             "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf") if Path(f).exists()), None)
    eticheta = lambda t: (f",drawtext=text='{t}':x=12:y=h-th-12:fontsize=30:fontcolor=white:box=1:"
                          f"boxcolor=black@0.55:boxborderw=8" + (f":fontfile={font}" if font else ""))
    filtre.append(f"[0:v]scale={latime}:-2,format=rgb24,{NORMAL.format(n=0)},split={n}" + "".join(f"[s{i}]" for i in range(n)))
    filtre.append(f"[s0]null{eticheta('original')}[p0]")
    for i, s in enumerate(stiluri, 1):
        filtre.append(f"[s{i}]{STILURI[s][1]}{eticheta(s)}[p{i}]")
    intrari = "".join(f"[p{i}]" for i in range(n))
    poz = []  # poziții pe grilă (toate bucățile au aceeași mărime)
    for i in range(n):
        c, r = i % col, i // col
        x = "+".join(["w0"] * c) or "0"
        y = "+".join(["h0"] * r) or "0"
        poz.append(f"{x}_{y}")
    filtre.append(f"{intrari}xstack=inputs={n}:layout={'|'.join(poz)}:fill=black[out]")
    ruleaza(["ffmpeg", "-y", "-v", "error", *sursa, "-i", str(intrare), "-filter_complex", ";".join(filtre),
             "-map", "[out]", "-frames:v", "1", "-q:v", "3", str(iesire)])
    return Path(iesire)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("intrare", nargs="?")
    ap.add_argument("--stil", choices=list(STILURI))
    ap.add_argument("--toate", action="store_true", help="foaie de comparație cu toate stilurile")
    ap.add_argument("--lista", action="store_true", help="arată stilurile")
    ap.add_argument("--out")
    a = ap.parse_args()
    if a.lista or not a.intrare:
        for k, (d, _) in STILURI.items():
            print(f"{k:11} {d}")
        return
    out = a.out or str(Path(a.intrare).with_name(Path(a.intrare).stem + f"_{a.stil or 'stiluri'}.jpg"))
    if a.toate:
        print(foaie(a.intrare, out))
    elif a.stil:
        print(coloreaza(a.intrare, out, a.stil))
    else:
        sys.exit("Alege --stil NUME sau --toate (vezi --lista).")


if __name__ == "__main__":
    main()
