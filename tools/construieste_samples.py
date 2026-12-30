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
  pentru modul „Somn” (muzică foarte lină):
  pian_pasla/  VSCO, pianul vertical „Upright Nr1” cântat foarte încet (pp), cu sunetul înalt îndulcit:
               culoare de „felt piano” (pian cu pâslă), caldă și fără atac tăios
  viola/       VSCO, secție de viole, susținut cu vibrato (mai caldă decât vioara)
  clarinet/    VSCO, clarinet, note lungi, cântat încet
  marimba/     VSCO, marimbă, cu sunetul înalt îndulcit (lovituri moi de lemn)
  clopotei/    VSCO, glockenspiel îndulcit (sclipiri rare, ca o cutie muzicală)
  pad_cald/    sintetizat aici (nu din arhivă): un fundal cald și moale, ca o pătură de sunet
  chitara/     rămâne cea din tonejs-instruments (VSCO nu are chitară)
  pentru modul „Zen” (muzică asiatică liniștită, ca la canalele cu flaut de bambus și guzheng), cu --asia:
  guzheng/     guzheng (citeră chinezească) adevărat, ciupit: înregistrarea CC0 de pe Freesound (Pufermufin),
               tăiată pe note în XSXB-Band-Samples (sparklecatta-lang, CC0)
  xiao/        flaut vertical „xiao”, cald și cu suflu, cu vibrato (XSXB-Band-Samples, din VCSL, CC0)
  erhu/        erhu („vioara chinezească” cu 2 corzi), arcuș lung (sfzinstruments/aliexpress-erhu, CC0)
  flaut_bambus/ flaut de bambus (ca un dizi), stereo (NeoSoundFonts/SP-Bamboo-Flute, Simone Piervergili, CC0)
  pentru modurile „Handpan” și „Spa” (învățate din clipurile cu handpan, didgeridoo, nai și boluri), cu --lume:
  handpan/     handpan, 14 note (Do3…La5, fără Si: gama de Re minor celtic), GAMEDRIX974, Freesound, CC0
  nai/         nai (flaut de pan), 11 note Sol4…Do6, timohanes, Freesound, CC0
  didgeridoo/  o notă joasă ținută (dronă), gazbooth, Freesound, CC0
  bol/         bol tibetan care cântă, lung, hollandm, Freesound, CC0
  clopotei_vant/ clopoței de vânt, lovituri singure, Anthousai, Freesound, CC0
  Notele scurte (erhu, flautul de bambus au ~2,5 s) sunt lungite cu o buclă fără cusătură pe partea stabilă a notei.

Înălțimea fiecărei note e verificată prin măsurare (nu doar din nume): dacă o bibliotecă numerotează
octavele altfel, nota e mutată la octava corectă.

  python3 tools/construieste_samples.py --salamander sal.zip --vsco vsco.zip --pad
  python3 tools/construieste_samples.py --vsco vsco.zip --doar viola,clarinet     # doar unele instrumente
  python3 tools/construieste_samples.py --asia            # guzheng, xiao, erhu, flaut de bambus (descarcă singur ~160 MB)
  python3 tools/construieste_samples.py --lume            # handpan, nai, didgeridoo, bol, clopoței de vânt (~8 MB)
"""
import argparse
import json
import re
import subprocess
import tarfile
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
    "pian_pasla": ("Keys/Upright Nr1/", r"UR1_(?P<n>[A-G]#?\d)_(?P<s>pp|mf)_RR1", ["pp", "mf"], 11),
    "viola": ("Strings/Viola Section/susvib/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)", ["v1", "v2", "v3"], 7),
    "clarinet": ("Woodwinds/Clarinet/susLong/", r"_(?P<n>[A-G]#?\d)_(?P<s>v\d)_rr1", ["v1", "v2"], 7),
    "marimba": ("Percussion/Marimba/", r"_(?P<n>[A-G]#?\d)_(?P<s>loud)_01", ["loud"], 5),
    "clopotei": ("Percussion/Glock/", r"glock_(?P<s>medium)_(?P<n>[A-G]#?\d)", ["medium"], 5),
}
# sunetul înalt îndulcit (filtre ffmpeg): pianul „cu pâslă”, marimba și clopoțeii nu trebuie să înțepe în somn
# glockenspielul sună peste ce poate măsura autocorelația (peste 2 kHz): octava e verificată o dată, cu spectrul
OCTAVA_FIXA = {"clopotei": 12}
FILTRE = {"pian_pasla": "lowpass=f=3600,lowpass=f=6000", "marimba": "lowpass=f=2600", "clopotei": "lowpass=f=6500"}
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


def stereo_sigur(x):
    """Unele înregistrări au canalele în contratimp (corelație sub 0): pe un telefon mono nota aproape dispare.
    Întoarcem canalul drept dacă e inversat și strângem lărgimea până la o corelație de cel puțin 0,5."""
    st, dr = x[:, 0], x[:, 1]
    c = float(np.corrcoef(st, dr)[0, 1]) if st.std() > 0 and dr.std() > 0 else 1.0
    if c < -0.3:
        x = x.copy()
        x[:, 1] *= -1
        c = -c
    k = 1.0
    while c < 0.5 and k > 0.2:
        k -= 0.15
        m, d = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2 * k
        y = np.stack([m + d, m - d], 1)
        c = float(np.corrcoef(y[:, 0], y[:, 1])[0, 1])
    return y.astype(np.float32) if k < 1.0 else x


def scrie(x, dest, secunde, filtru=None):
    x = stereo_sigur(x[: int(secunde * SR)].copy())
    # tăiem tăcerea de la început (atacul pornește imediat) și închidem cu un fade natural
    vf = np.abs(x).max(1)
    prag = vf.max() * 0.02
    st = max(0, int(np.argmax(vf > prag)) - 48)
    x = x[st:]
    f = min(len(x), int(1.2 * SR))
    x[len(x) - f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None] ** 2
    x *= 0.891 / max(1e-6, float(np.abs(x).max()))   # vârf la −1 dBFS
    dest.parent.mkdir(parents=True, exist_ok=True)
    if filtru:                                # după filtru normalizăm din nou, ca vârful să rămână −1 dBFS
        y = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", filtru,
                            "-f", "f32le", "-"], input=x.tobytes(), capture_output=True, check=True).stdout
        x = np.frombuffer(y, np.float32).reshape(-1, 2).copy()
        x *= 0.891 / max(1e-6, float(np.abs(x).max()))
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
        mutare = OCTAVA_FIXA.get(instr, voturi.most_common(1)[0][0] if voturi else 0)
        d = DEST / instr
        for f in d.glob("*.mp3"):
            f.unlink()
        for midi, x in sunete.items():
            scrie(x, d / f"{midi + mutare}.mp3", secunde, FILTRE.get(instr))
        note = sorted(m + mutare for m in sunete)
        print(instr, len(note), "note", f"(octava mutată cu {mutare:+d})" if mutare else "", note)


def pad_cald():
    """Fundalul cald al modului „Somn”, sintetizat: voci ușor dezacordate (în centru, cu puțină lărgime), armonice
    moi care scad repede, o respirație foarte lentă a volumului și filtru de sunet înalt. Note din 3 în 3 semitonuri."""
    d = DEST / "pad_cald"
    d.mkdir(parents=True, exist_ok=True)
    for f in d.glob("*.mp3"):
        f.unlink()
    t = np.arange(int(12 * SR)) / SR
    for midi in range(36, 88, 3):
        f0 = 440 * 2 ** ((midi - 69) / 12)
        def voce(centi, faza):
            f, s = f0 * 2 ** (centi / 1200), np.zeros_like(t)
            for k in range(1, 9):
                if k * f < 5000:
                    s += np.sin(2 * np.pi * k * f * t + k * faza) / k ** 1.8
            return s
        mijloc = voce(0, 0) + 0.6 * (voce(-7, 1) + voce(7, 2))      # partea comună: sunetul stă în centru
        st, dr = voce(-4, 3), voce(4, 4)                              # puțină lărgime pe fiecare parte
        canale = [(mijloc + 0.35 * st) * (1 + 0.08 * np.sin(2 * np.pi * 0.11 * t)),
                  (mijloc + 0.35 * dr) * (1 + 0.08 * np.sin(2 * np.pi * 0.13 * t))]
        x = np.stack(canale, 1).astype(np.float32)
        a = int(0.4 * SR)
        x[:a] *= np.linspace(0, 1, a, dtype=np.float32)[:, None]
        scrie(x, d / f"{midi}.mp3", 12, "lowpass=f=1400,lowpass=f=2400")
    print("pad_cald", len(list(d.glob("*.mp3"))), "note")


# ----------------------------------------------------------------------------------------------
# Instrumentele asiatice (modul „Zen”): toate CC0, de pe GitHub (codeload, ca VSCO și Salamander)
# ----------------------------------------------------------------------------------------------
ASIA = {
    "xsxb": "https://codeload.github.com/sparklecatta-lang/XSXB-Band-Samples/tar.gz/refs/heads/main",
    "erhu": "https://codeload.github.com/sfzinstruments/aliexpress-erhu/tar.gz/refs/heads/main",
    "bambus": "https://codeload.github.com/NeoSoundFonts/SP-Bamboo-Flute/tar.gz/refs/heads/main",
}
NOTE_NUME_DIEZ = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
MAX_ARHIVA = 400 * 1024 * 1024


def descarca_arhiva(url, dosar):
    """Descarcă o arhivă tar.gz și o despachetează în `dosar`, doar fișiere obișnuite, fără căi care ies afară."""
    arh = Path(dosar) / "arhiva.tgz"
    subprocess.run(["curl", "-sSfL", "--max-filesize", str(MAX_ARHIVA), "--max-time", "900", "-o", str(arh), url],
                   check=True)
    with tarfile.open(arh) as t:
        membri = [m for m in t.getmembers() if m.isfile() and m.size < MAX_FISIER]
        t.extractall(dosar, members=membri, filter="data")
    arh.unlink()
    radacini = [d for d in Path(dosar).iterdir() if d.is_dir()]
    return radacini[0] if len(radacini) == 1 else Path(dosar)


def acordeaza(x, centi):
    """Corectează o notă cântată puțin fals: `centi` = cât trebuie urcată (ca „tune” din fișierele sfz)."""
    if not centi:
        return x
    r = 2 ** (centi / 1200)
    idx = np.arange(0, len(x) - 1, r)
    return np.stack([np.interp(idx, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1).astype(np.float32)


def lungeste(x, secunde, start=None, sfarsit=None):
    """Lungește o notă susținută scurtă repetând partea ei stabilă (între `start` și `sfarsit`, în eșantioane) cu
    treceri lente, de putere egală, ca să nu se audă cusătura. Coada naturală a notei rămâne la final."""
    n = int(secunde * SR)
    if len(x) >= n:
        return x
    start = int(start if start is not None else min(len(x) * 0.35, 0.6 * SR))
    sfarsit = int(sfarsit if sfarsit is not None else len(x) - 0.35 * SR)
    seg = x[start:sfarsit]
    if len(seg) < 0.3 * SR:                   # prea puțin de repetat: nota rămâne cum e
        return x
    cf = int(min(0.25 * SR, len(seg) / 3))
    sus = np.sqrt(np.linspace(0, 1, cf, dtype=np.float32))[:, None]
    jos = np.sqrt(np.linspace(1, 0, cf, dtype=np.float32))[:, None]
    y = x[:sfarsit].copy()
    while len(y) < n:
        y[-cf:] = y[-cf:] * jos + seg[:cf] * sus
        y = np.concatenate([y, seg[cf:]])
    coada = x[sfarsit:]
    m = min(cf, len(coada))
    if m:
        y[-m:] = y[-m:] * jos[-m:] + coada[:m] * sus[-m:]
        y = np.concatenate([y, coada[m:]])
    return y.astype(np.float32)


def acord_masurat(x, midi):
    """Pentru notele lungi (erhu, flaut, xiao): cu câți cenți trebuie mutată nota ca să fie exact `midi`.
    Caută vârful din spectru doar lângă frecvența așteptată (±80 de cenți), pe 1 s din partea stabilă: așa nu poate
    confunda nota cu o armonică sau cu octava de jos (cum pățește autocorelația). 0 dacă nu e un vârf clar."""
    m = x.mean(1)
    seg = m[int(0.4 * SR): int(1.4 * SR)]
    if len(seg) < SR // 2:
        return 0.0
    n = 1 << 18
    spec = np.abs(np.fft.rfft((seg - seg.mean()) * np.hanning(len(seg)), n))
    f_ast = 440 * 2 ** ((midi - 69) / 12)
    lo, hi = int(f_ast * 2 ** (-80 / 1200) * n / SR), int(f_ast * 2 ** (80 / 1200) * n / SR) + 1
    k = lo + int(np.argmax(spec[lo:hi]))
    if spec[k] < 4 * np.median(spec[lo:hi]) or k in (lo, hi - 1):
        return 0.0
    a, b, c = np.log(spec[k - 1:k + 2] + 1e-12)
    k = k + 0.5 * (a - c) / (a - 2 * b + c)                 # vârful exact, între două benzi
    return float(-1200 * np.log2(k * SR / n / f_ast))


def salveaza_instrument(nume, sunete, secunde, filtru=None, verifica=False, acordeaza_masurat=False):
    """sunete: {midi: stereo}. Cu verifica, octava se verifică prin măsurare (vot); aici nota vine din fișierele
    bibliotecii (sfz/json), verificate o dată cu spectrul. Notele se scriu în muzica/samples/<nume>/.
    Cu acordeaza_masurat, fiecare notă e adusă exact pe înălțimea ei (unele note ale instrumentelor ieftine sunt false)."""
    if not sunete:
        print(nume, ": nicio notă găsită, rămân cele vechi")
        return
    if acordeaza_masurat:
        sunete = {m: acordeaza(x, acord_masurat(x, m)) for m, x in sunete.items()}
    voturi = Counter()
    if verifica:
        for midi, x in sunete.items():
            d = octava_corecta(midi, frecventa(x))
            if d is not None:
                voturi[d] += 1
    mutare = voturi.most_common(1)[0][0] if voturi else 0
    d = DEST / nume
    d.mkdir(parents=True, exist_ok=True)
    for f in d.glob("*.mp3"):
        f.unlink()
    for midi, x in sunete.items():
        scrie(x, d / f"{midi + mutare}.mp3", secunde, filtru)
    print(nume, len(sunete), "note", f"(octava mutată cu {mutare:+d})" if mutare else "", sorted(m + mutare for m in sunete))


def din_xsxb(rad, instr, articulatie):
    """Guzheng / xiao din XSXB-Band-Samples: nota MIDI, corecția de acord și fișierul vin din instrument.json."""
    date = json.loads((rad / "instrument.json").read_text())
    alese = {}
    for i in date.get("instruments", []):
        if i.get("id") != instr:
            continue
        for s in i.get("samples", []):
            if s.get("articulation") != articulatie or s.get("roundRobin", 1) != 1:
                continue
            f = (rad / s["file"]).resolve()
            if rad.resolve() not in f.parents or not f.is_file():
                continue
            # la guzheng există uneori două forțe (v1, v2): păstrăm v1 (ciupit moale)
            if int(s["midi"]) in alese and "-v1-" not in f.name:
                continue
            alese[int(s["midi"])] = (f, float(s.get("tuneCents") or 0))
    return {m: acordeaza(citeste(f), c) for m, (f, c) in sorted(alese.items())}


def din_erhu(rad):
    sunete = {}
    for f in sorted((rad / "Samples" / "sus").glob("erhu_*_sus_rr1.wav")):
        m = re.match(r"erhu_([a-g]b?)(\d)_sus", f.name)
        if not m:
            continue
        litera, bemol = m.group(1)[0].upper(), len(m.group(1)) == 2      # „eb” = mi bemol = re diez
        nota_nume = NOTE_NUME_DIEZ[(NOTE[litera] - (1 if bemol else 0)) % 12]
        # numerotarea lor: d5 = MIDI 50 (cu o octavă sub cea științifică); octava reală se verifică oricum prin măsurare
        midi = midi_din_nume(nota_nume + m.group(2)) - 12
        sunete[midi] = lungeste(citeste(f), 9)
    return sunete


def din_bambus(rad):
    """Flautul de bambus: fiecare notă are microfonul stâng și drept în fișiere separate (…L.wav, …R.wav);
    le punem împreună în stereo și lungim nota pe bucla scrisă în fișierul sfz (ca să sune cât trebuie)."""
    sfz = next(rad.glob("Bamboo Flute.sfz"), None)
    bucle = {}
    if sfz:
        for reg in sfz.read_text(errors="ignore").split("<region>")[1:]:
            m = re.search(r"BambooFlute (\d+)L\.wav", reg)
            ls, le = re.search(r"loop_start=(\d+)", reg), re.search(r"loop_end=(\d+)", reg)
            if m and ls and le:
                bucle[int(m.group(1))] = (int(ls.group(1)) * SR / 44100, int(le.group(1)) * SR / 44100)
    sunete = {}
    for st in sorted((rad / "samples").glob("BambooFlute *L.wav")):
        midi = int(re.search(r"(\d+)L", st.name).group(1))
        dr = st.with_name(st.name.replace("L.wav", "R.wav"))
        a = citeste(st)
        b = citeste(dr) if dr.is_file() else a
        n = min(len(a), len(b))
        x = np.stack([a[:n, 0], b[:n, 0]], 1).astype(np.float32)
        ls, le = bucle.get(midi, (None, None))
        if ls is None or le - ls < 0.6 * SR or le > n:    # bucla din sfz e prea scurtă (s-ar auzi ca un bâzâit)
            ls = le = None
        sunete[midi] = lungeste(x, 9, ls, le)
    return sunete


def asia(tmp):
    rad = {}
    for k, url in ASIA.items():
        d = Path(tmp) / k
        d.mkdir()
        rad[k] = descarca_arhiva(url, d)
    salveaza_instrument("guzheng", din_xsxb(rad["xsxb"], "guzheng", "pluck"), 7)
    salveaza_instrument("xiao", din_xsxb(rad["xsxb"], "xiao", "vibrato"), 8, "lowpass=f=7000", acordeaza_masurat=True)
    salveaza_instrument("erhu", din_erhu(rad["erhu"]), 9, acordeaza_masurat=True)
    salveaza_instrument("flaut_bambus", din_bambus(rad["bambus"]), 9, "lowpass=f=9000", acordeaza_masurat=True)


# Freesound (previzualizările „hq”, mp3 de 128 kb/s): (id, utilizator, nota MIDI măsurată). Toate CC0, verificate
# pe Freesound; nota se reacordează exact după spectru. Lista e fixă (nu se descarcă altceva decât ce e aici).
LUME = {
    "handpan": ("2214720", [(587412, 48), (587404, 50), (587413, 52), (587414, 53), (587415, 55), (587411, 57),
                            (587417, 60), (587407, 62), (587410, 64), (587408, 65), (587409, 67), (587416, 69),
                            (587405, 72), (587406, 81)]),
    "nai": ("413842", [(64936, 67), (64926, 69), (64928, 71), (64930, 72), (64932, 74), (64934, 76), (64935, 77),
                       (64937, 79), (64927, 81), (64929, 83), (64931, 84)]),
    "didgeridoo": ("11361212", [(576576, 35)]),
    "bol": ("5309408", [(573805, 73)]),
    "clopotei_vant": ("5923045", [(398496, 71), (398492, 75), (398493, 87), (398494, 89)]),
}
# cât se păstrează din fiecare notă (secunde), filtrul și dacă se reacordează după spectru
LUME_CUM = {"handpan": (8, None, True), "nai": (9, "lowpass=f=9000", True), "didgeridoo": (40, "lowpass=f=3200,highpass=f=40", False),
            "bol": (30, None, True), "clopotei_vant": (4, None, False)}


def lume(tmp):
    """Instrumentele învățate din clipurile cu handpan, didgeridoo, nai, boluri și clopoței (toate CC0, Freesound)."""
    for nume, (user, note) in LUME.items():
        sunete = {}
        for sid, midi in note:
            f = Path(tmp) / f"{nume}_{sid}.mp3"
            url = f"https://cdn.freesound.org/previews/{sid // 1000}/{sid}_{user}-hq.mp3"
            subprocess.run(["curl", "-sSfL", "--proto", "=https", "--proto-redir", "=https", "--max-filesize", str(20 * 1024 * 1024), "--max-time", "120", "-o", str(f),
                            url], check=True)
            sunete[midi] = citeste(f)
        secunde, filtru, acord = LUME_CUM[nume]
        if nume == "nai":
            sunete = {m: lungeste(x, 9) for m, x in sunete.items()}
        salveaza_instrument(nume, sunete, secunde, filtru, acordeaza_masurat=acord)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--salamander", help="arhiva zip SalamanderGrandPiano (sfzinstruments)")
    ap.add_argument("--vsco", help="arhiva zip VSCO-2-CE")
    ap.add_argument("--pad", action="store_true", help="sintetizează fundalul cald pad_cald (nu are nevoie de arhivă)")
    ap.add_argument("--asia", action="store_true", help="instrumentele modului Zen: guzheng, xiao, erhu, flaut de bambus (CC0)")
    ap.add_argument("--lume", action="store_true", help="handpan, nai, didgeridoo, bol tibetan, clopoței de vânt (CC0, Freesound)")
    ap.add_argument("--doar", default="", help="doar aceste instrumente VSCO, despărțite prin virgulă (ex. viola,clarinet)")
    a = ap.parse_args()
    if a.doar:
        necunoscute = [k for k in a.doar.split(",") if k not in VSCO]
        if necunoscute:
            ap.error(f"instrumente necunoscute în --doar: {', '.join(necunoscute)} (sunt: {', '.join(VSCO)})")
        for k in [k for k in VSCO if k not in a.doar.split(",")]:
            del VSCO[k]
    if a.pad:
        pad_cald()
    with tempfile.TemporaryDirectory() as tmp:
        if a.salamander:
            pian(a.salamander, tmp)
        if a.vsco:
            vsco(a.vsco, tmp)
        if a.asia:
            asia(tmp)
        if a.lume:
            lume(tmp)


if __name__ == "__main__":
    main()
