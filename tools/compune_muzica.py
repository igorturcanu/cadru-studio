#!/usr/bin/env python3
"""Robotul muzician al fabricii: piese instrumentale calme, cântate legat și natural, de fiecare dată altele.

Instrumentele sunt note reale înregistrate, din muzica/samples (vezi muzica/samples/CREDITE.md):
pian Salamander în 3 straturi de forță (moale, mediu, tare) și corzi, harpă, flaut, corn din VSCO 2.

Cum cântă (regulile pe care le-a „învățat”, toate reglabile în muzica/robot-muzician.json):
  - acompaniament curgător în optimi (arpegii), cu pedală: notele sună până la schimbarea acordului,
    așa că nu rămân goluri între note;
  - melodie în fraze de 4 măsuri, „întrebare” (se oprește pe dominantă) și „răspuns” (pe tonică),
    mai mult pași mici decât salturi, cu un vârf pe la mijlocul frazei;
  - tema A se ține minte și revine, cu mici variații (memorabilă, nu note la întâmplare);
  - acordurile se leagă (inversiuni apropiate), basul ține măsura întreagă;
  - dinamică pe frază (crește spre mijloc, scade la final), mici întârzieri omenești, ritenuto la final;
  - forma: intro scurt, A A' B A'' C B' A, final; texturile se schimbă între părți.
După compunere, robotul își verifică singur partitura: nicio pauză mai lungă decât `pauza_max_sec`.

Modul „Somn” (--stil somn), pentru muzică de adormit: tempo mai lent (50–56), totul cântat foarte încet
(pianul pe stratul moale sau pianul „cu pâslă”), fără accente și fără creșteri, melodie mai jos și cu note
mai lungi (acompaniamentul curge mai departe, deci fără goluri), un fundal cald continuu (pad), sunetul
înalt îndulcit, sală mai mare și volum mai mic (−21 LUFS). Instrumente în plus: pian cu pâslă, violă,
clarinet, marimbă moale, clopoței rari. Regulile lui sunt în robot-muzician.json, la „somn”.

Modul „Zen” (--stil zen), învățat din clipurile mari de muzică zen chinezească (flaut de bambus, erhu, guzheng):
gamă pentatonică (gong, zhi, yu, shang: cinci note, fără nicio disonanță), guzheng care curge în optimi peste
o notă de bas, glissando de guzheng la început de frază, melodie lentă de flaut de bambus, xiao sau erhu cu
alunecări între note (ca arcușul de erhu) și apogiaturi (ca degetele pe flaut), vibratoul cântat de om din înregistrări,
tremolo de guzheng în partea C, fundal cald continuu și sală mare. Instrumente: guzheng, xiao, erhu, flaut de
bambus (toate înregistrări reale CC0, vezi muzica/samples/CREDITE.md), plus pian, harpă, violoncel.

Modul „Handpan” (--stil handpan), învățat din clipurile lui Malte Marten și Yatao: ding-ul pe prima bătaie, figuri
în șaisprezecimi pe gama celtică, kurd sau amara, tempo care respiră, uneori nai, violoncel sau pad deasupra și o
dronă de didgeridoo. Modul „Terapeutic” are și palete de spa cu bol tibetan și clopoței de vânt (CC0, Freesound).
Modul „Noapte” (--stil noapte), învățat din clipurile Pinterest cu cer înstelat și aurora (31 dec 2026): pad eteric
continuu, dronă foarte joasă (~40-60 Hz) și armonica ei, clopoței cristalini rari împrăștiați larg (ca stelele),
fără ritm, lidian, sală uriașă; dedesubt merg valurile (tools/natura.py).

  python3 tools/compune_muzica.py out.wav --seed 7 --secunde 360
  python3 tools/compune_muzica.py somn.wav --seed 7 --secunde 360 --stil somn
  python3 tools/compune_muzica.py zen.wav --seed 7 --secunde 360 --stil zen
  python3 tools/compune_muzica.py hp.wav --seed 7 --secunde 360 --stil handpan
  python3 tools/compune_muzica.py noapte.wav --seed 7 --secunde 360 --stil noapte
  python3 tools/compune_muzica.py --plan "misty lake at dawn" --n 8 --secunde 360 --dir muzica/
"""
import argparse
import hashlib
import json
import math
import random
import re
import subprocess
from pathlib import Path

import numpy as np

SR = 48000
RADACINA = Path(__file__).resolve().parent.parent
SAMPLES = RADACINA / "muzica" / "samples"
REGULI_FISIER = RADACINA / "muzica" / "robot-muzician.json"

REGULI_IMPLICITE = {
    "bpm_min": 62, "bpm_max": 78,          # tempo calm, dar cu optimi curgătoare (~2,3 note pe secundă)
    "pauza_max_sec": 1.2,                  # cea mai lungă pauză permisă între două note
    "lufs": -18, "varf_db": -1.5,          # tăria piesei și vârful maxim
    "reverb": 0.30,                        # cât de „mare” e sala (0 = uscat, 1 = catedrală)
    "stralucire_db": 1.5,                  # puțină strălucire peste 9 kHz (negativ = mai întunecat)
    "taiere_sus_hz": 17500,                # peste frecvența asta sunetul e tăiat (mai jos = mai catifelat)
    "sala_sec": 0.55,                      # cât de lungă e coada sălii (constanta de stingere, secunde)
    "moduri": ["major", "major", "lidian", "mixolidian", "minor", "doric"],
    "palete_interzise": [],                # numere de palete pe care nu le vrei (vezi PALETE)
}
# modul „Somn”: ce se schimbă față de regulile de mai sus (și în robot-muzician.json, la cheia "somn")
REGULI_SOMN = {
    "bpm_min": 50, "bpm_max": 56,
    "pauza_max_sec": 1.5,
    "lufs": -21, "varf_db": -3,
    "reverb": 0.42,
    "stralucire_db": -1.5,
    "taiere_sus_hz": 7500,
    "moduri": ["major", "lidian", "major", "mixolidian", "doric"],
    "palete_interzise": [],                # numere din PALETE_SOMN
}
# modul „Terapeutic” (ambient, ca muzica de meditație și frecvențe): fundal care curge continuu, acorduri care se schimbă
# la 15–20 s, note rare și moi deasupra, clopoței, sală foarte mare; opțional acordaj 432 Hz sau ton de 528 Hz etc.
REGULI_TERAPEUTIC = {
    "bpm_min": 50, "bpm_max": 56,          # folosit doar pentru respirația frazelor
    "pauza_max_sec": 10,                   # notele sunt rare, dar fundalul nu se oprește niciodată (Urechea verifică liniștea)
    "lufs": -20, "varf_db": -2.5,
    "reverb": 0.55, "sala_sec": 1.4,       # sală foarte mare (coada ~6 s)
    "stralucire_db": 0, "taiere_sus_hz": 10000,
    "moduri": ["lidian", "major", "major", "mixolidian"],
    "palete_interzise": [],
}
# modul „Zen” (muzică chinezească liniștită): tempo lent, sală mare, fără strălucire tăioasă (flautul de bambus e luminos)
REGULI_ZEN = {
    "bpm_min": 56, "bpm_max": 66,
    "pauza_max_sec": 1.5,
    "lufs": -19, "varf_db": -2,
    "reverb": 0.58, "sala_sec": 1.5,        # sală caldă, ca un templu (urechea a cerut de două ori mai mult spațiu)
    "stralucire_db": 0, "taiere_sus_hz": 12000,
    "corp_cald_db": 2.0,                    # rezonanța caldă a cutiei instrumentului (~300 Hz); Urechea Gemini a cerut-o
    "ciupite_vii": True,                    # guzheng/harpă: culoare după cât de tare e ciupită coarda (vezi ciupita_vie)
    "moduri": ["gong", "zhi", "yu", "gong", "shang"],
    "palete_interzise": [],
}
# modul „Handpan” (învățat din clipurile cu handpan solo, handpan cu didgeridoo și nai): note care sună lung și
# se suprapun, figuri curgătoare în șaisprezecimi în jurul notei de jos („ding”), sală de piatră medie
REGULI_HANDPAN = {
    "bpm_min": 62, "bpm_max": 76,
    "pauza_max_sec": 1.2,
    "lufs": -18, "varf_db": -1.5,
    "reverb": 0.38, "sala_sec": 0.9,
    "stralucire_db": 0, "taiere_sus_hz": 14000,
    "moduri": ["celtic", "kurd", "celtic", "amara"],
    "palete_interzise": [],
}
# modul „Noapte” (cer înstelat, aurora, lună; învățat din clipurile Pinterest de pe 31 dec 2026): pad eteric care
# nu se oprește, dronă foarte joasă (~40-60 Hz) care dă „mărimea cerului”, clopoței cristalini rari, împrăștiați
# larg stânga-dreapta, fără ritm (rubato), lidian, sală uriașă (coada 5-6 s); valurile oceanului dedesubt (natura.py)
REGULI_NOAPTE = {
    "bpm_min": 48, "bpm_max": 54,
    "pauza_max_sec": 10,
    "lufs": -19, "varf_db": -2.0,
    "reverb": 0.7, "sala_sec": 2.0,
    "stralucire_db": 1.5, "taiere_sus_hz": 14000,
    "moduri": ["lidian", "lidian", "major", "mixolidian"],
    "palete_interzise": [],
}
STILURI = ("calm", "somn", "terapeutic", "zen", "handpan", "noapte")
FRECVENTE = (174, 285, 396, 417, 432, 528, 639, 741, 852, 963)   # cele din titlurile de muzică „cu frecvențe”

MODURI = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "doric": [0, 2, 3, 5, 7, 9, 10],
          "lidian": [0, 2, 4, 6, 7, 9, 11], "mixolidian": [0, 2, 4, 5, 7, 9, 10]}
# gamele pentatonice chinezești (cele cinci „moduri”): gong = luminos, zhi = deschis, yu = melancolic-blând, shang = arhaic
MODURI_PENTA = {"gong": [0, 2, 4, 7, 9], "shang": [0, 2, 5, 7, 10], "jue": [0, 3, 5, 8, 10], "zhi": [0, 2, 5, 7, 9],
                "yu": [0, 3, 5, 7, 10]}
# gamele handpan-ului (față de nota de jos, „ding”): celtic = Re minor fără treapta a 6-a, kurd = minor natural,
# amara = pentatonic minor (cele mai cântate la handpan; Malte Marten cântă des în Re celtic și Re kurd)
MODURI_HANDPAN = {"celtic": [0, 2, 3, 5, 7, 10], "kurd": [0, 2, 3, 5, 7, 8, 10], "amara": [0, 3, 5, 7, 10]}
# progresii de 4 acorduri (trepte, 0 = tonica); ultima măsură a părții se închide oricum pe dominantă
PROGRESII = [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 5, 4], [0, 2, 3, 4], [3, 4, 2, 5],
             [0, 3, 0, 4], [5, 4, 3, 4], [0, 4, 3, 3], [3, 0, 4, 5], [0, 5, 1, 4], [5, 3, 4, 0]]
# (melodie, acompaniament, bas, pad, instrumentul părții C)
PALETE = [("pian", "pian", None, None, "pian"),
          ("pian", "pian", "violoncel", None, "vioara"),
          ("pian", "pian", None, "corzi", "violoncel"),
          ("pian", "harpa", "violoncel", "corzi", "flaut"),
          ("flaut", "pian", "contrabas", None, "pian"),
          ("vioara", "pian", "violoncel", None, "pian"),
          ("pian", "pian", "contrabas", "corn", "vioara"),
          ("violoncel", "pian", None, "corzi", "pian"),
          ("pian", "chitara", None, "corzi", "flaut"),
          ("harpa", "pian", "violoncel", "corzi", "flaut"),
          ("pian", "pian", "violoncel", "corzi", "violoncel"),
          ("vioara", "harpa", "contrabas", "corzi", "pian")]
# paletele modului „Somn”: fundal cald mereu, instrumente moi, nimic strălucitor în față
PALETE_SOMN = [("pian_pasla", "pian_pasla", None, "pad_cald", "clopotei"),
               ("pian_pasla", "harpa", None, "pad_cald", "viola"),
               ("pian", "pian_pasla", "violoncel", "pad_cald", "clarinet"),
               ("clarinet", "pian_pasla", "violoncel", "pad_cald", "pian_pasla"),
               ("viola", "harpa", "contrabas", "pad_cald", "pian_pasla"),
               ("pian_pasla", "marimba", None, "corzi", "viola"),
               ("flaut", "pian_pasla", "violoncel", "pad_cald", "pian_pasla"),
               ("pian_pasla", "pian_pasla", "violoncel", "corzi", "clopotei"),
               ("harpa", "pian_pasla", None, "pad_cald", "clarinet"),
               ("violoncel", "pian_pasla", None, "pad_cald", "pian_pasla")]
# paletele modului „Terapeutic”: (notele rare de deasupra, clopoței sau harpă, corzile care cresc lin, -, -)
# al 4-lea loc, dacă e „bol”: un bol tibetan lovit încet pe tonică la începutul unui acord din două (stilul „spa”)
PALETE_TERAPEUTIC = [("pian_pasla", "clopotei", "corzi", None, None),
                     ("harpa", "clopotei", "viola", None, None),
                     ("pian", "clopotei", "corzi", None, None),
                     ("clopotei", "harpa", "corzi", None, None),
                     ("pian_pasla", "harpa", "viola", None, None),
                     ("flaut", "clopotei", "corzi", None, None),
                     ("pian_pasla", "clopotei", None, None, None),
                     ("pian_pasla", "clopotei_vant", "corzi", "bol", None),     # spa noaptea, lângă ocean
                     ("harpa", "clopotei_vant", None, "bol", None),
                     ("handpan", "clopotei", "corzi", None, None),
                     ("nai", "clopotei_vant", "corzi", "bol", None)]
# paletele modului „Zen”: (melodia, guzheng-ul sau ce curge dedesubt, basul, fundalul, instrumentul părții C)
# Fără fundal electronic în cele mai multe: urechea (Gemini) a spus că padul sintetic face muzica „New Age”, nu
# chinezească; continuitatea o dau corzile guzheng-ului care sună lung și sunetul apei de dedesubt.
PALETE_ZEN = [("flaut_bambus", "guzheng", None, None, "erhu"),
              ("erhu", "guzheng", None, None, "flaut_bambus"),
              ("xiao", "guzheng", None, None, "guzheng"),
              ("flaut_bambus", "pian_pasla", "violoncel", None, "guzheng"),
              ("xiao", "harpa", None, None, "erhu"),
              ("guzheng", "guzheng", None, None, "xiao"),
              ("erhu", "pian_pasla", "violoncel", "pad_cald", "xiao"),
              ("flaut_bambus", "guzheng", "violoncel", None, "xiao")]
# paletele modului „Handpan”: (melodia, handpan-ul care curge, nota ținută de dedesubt, fundalul, partea C)
PALETE_HANDPAN = [("handpan", "handpan", None, None, "handpan"),
                  ("handpan", "handpan", "didgeridoo", None, "handpan"),
                  ("nai", "handpan", None, None, "handpan"),
                  ("nai", "handpan", "didgeridoo", None, "nai"),
                  ("handpan", "handpan", None, "pad_cald", "nai"),
                  ("violoncel", "handpan", None, None, "handpan")]
# paletele modului „Noapte”: (notele rare de deasupra, clopoțeii cristalini, corzile care cresc lin, bol, -)
PALETE_NOAPTE = [("pian_pasla", "clopotei", "corzi", None, None),
                 ("harpa", "clopotei", "viola", None, None),
                 ("pian_pasla", "clopotei_vant", "corzi", None, None),
                 ("clopotei", "harpa", "corzi", None, None),
                 ("pian", "clopotei", None, None, None),
                 ("harpa", "clopotei_vant", "corzi", "bol", None)]
PALETE_STIL = {"calm": PALETE, "somn": PALETE_SOMN, "terapeutic": PALETE_TERAPEUTIC, "zen": PALETE_ZEN,
               "handpan": PALETE_HANDPAN, "noapte": PALETE_NOAPTE}
# arpegii de 8 optimi: indici în vocea acompaniamentului [bas, cvintă, rădăcină+8, terță+8, cvintă+8, rădăcină+16]
ARPEGII = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 2, 3, 2, 1, 2], [0, 1, 2, 1, 3, 1, 2, 1], [0, 2, 3, 4, 3, 2, 3, 2],
           [0, 1, 3, 2, 4, 2, 3, 1], [0, 2, 4, 2, 5, 2, 4, 2]]
# ritmuri pe o măsură, în optimi (suma = 8); ultimul e pentru capăt de frază
RITMURI = [[2, 2, 2, 2], [2, 1, 1, 2, 2], [3, 1, 2, 2], [2, 2, 4], [1, 1, 2, 2, 2], [2, 2, 2, 1, 1],
           [4, 2, 2], [3, 1, 4], [2, 1, 1, 4], [1, 1, 1, 1, 2, 2]]
CADENTE = [[4, 4], [6, 2], [2, 6], [8]]
RITMURI_SOMN = [[4, 4], [2, 2, 4], [4, 2, 2], [3, 1, 4], [2, 2, 2, 2], [6, 2], [4, 4]]
CADENTE_SOMN = [[8], [6, 2], [4, 4]]
ARPEGII_SOMN = [0, 3]                      # doar arpegiile line, fără aceeași notă repetată (se aude mai legat)
SUSTINUTE = {"vioara", "violoncel", "contrabas", "flaut", "corn", "corzi", "viola", "clarinet", "pad_cald",
             "erhu", "xiao", "flaut_bambus", "nai"}
# zen: progresii de note de bas (indici în gama pentatonică) și ritmurile melodiei, mai lente (note lungi care „respiră”)
PROGRESII_ZEN = [[0, 4, 3, 0], [0, 3, 4, 0], [4, 3, 0, 0], [0, 1, 3, 4], [3, 4, 0, 0], [0, 4, 1, 3], [0, 0, 3, 4],
                 [4, 0, 3, 1]]
RITMURI_ZEN = [[4, 2, 2], [6, 2], [2, 2, 4], [3, 1, 4], [4, 4], [2, 1, 1, 4], [4, 3, 1], [8]]
CADENTE_ZEN = [[8], [6, 2], [4, 4]]
# figurile handpan-ului pe o măsură de 16 șaisprezecimi: indici în notele gamei de deasupra ding-ului (0 = ding),
# None = pauză scurtă (mâna respiră). Accentele cad pe 1 și pe 9, ca la un om care „leagănă” figura.
FIGURI_HANDPAN = [[0, 3, 2, 4, None, 3, 5, 4, 1, 3, 2, 4, None, 5, 4, 3],
                  [0, 2, 4, 3, 5, None, 4, 2, 1, 4, 3, 5, 4, None, 3, 2],
                  [0, None, 3, 2, 4, 3, None, 5, 1, None, 4, 3, 5, 4, None, 2],
                  [0, 4, 3, None, 2, 5, 4, 3, 1, 5, None, 4, 3, 6, 4, None]]
PROGRESII_HANDPAN = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 4, 5, 0], [5, 3, 0, 4], [0, 5, 4, 3]]
# figurile guzheng-ului pe o măsură de 8 optimi: indici în notele gamei de deasupra basului
FIGURI_ZEN = [[0, 2, 4, 3, 5, 4, 2, 3], [0, 3, 2, 4, 3, 5, 4, 2], [0, 2, 3, 5, 4, 3, 2, 1], [0, 4, 2, 5, 3, 6, 4, 2]]
# instrumentele aduse de `construieste_samples.py --lume` (dacă lipsesc, modurile merg și fără ele)
_DOSAR_SAMPLES = Path(__file__).resolve().parent.parent / "muzica" / "samples"
INSTRUMENTE_LUME = ({d.name for d in _DOSAR_SAMPLES.iterdir() if d.is_dir()} if _DOSAR_SAMPLES.is_dir() else set()) \
    & {"handpan", "nai", "didgeridoo", "bol", "clopotei_vant"}
NOTE_NUME = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_cache = {}


def reguli(stil="calm"):
    """Regulile din muzica/robot-muzician.json, verificate: o valoare greșită devine cea implicită (cu mesaj).
    Cu stil="somn", peste ele vin regulile modului „Somn” (REGULI_SOMN și cheia "somn" din fișier)."""
    if stil not in STILURI:
        raise ValueError(f"stil necunoscut: {stil} (sunt: {', '.join(STILURI)})")
    baza = {**REGULI_IMPLICITE, **{"somn": REGULI_SOMN, "terapeutic": REGULI_TERAPEUTIC, "zen": REGULI_ZEN,
                                   "handpan": REGULI_HANDPAN, "noapte": REGULI_NOAPTE}.get(stil, {})}
    if not REGULI_FISIER.exists():
        return dict(baza)
    try:
        brut = json.loads(REGULI_FISIER.read_text())
    except (ValueError, OSError) as e:
        print(f"robot-muzician.json nu se poate citi ({e}); folosesc regulile implicite")
        return dict(baza)
    if not isinstance(brut, dict):
        print("robot-muzician.json trebuie să fie un obiect {…}; folosesc regulile implicite")
        return dict(baza)
    if stil != "calm":
        propriu = brut.get(stil, {})
        if not isinstance(propriu, dict):
            print(f"robot-muzician.json: „{stil}” trebuie să fie un obiect {{…}}; folosesc regulile implicite pentru {stil}")
            propriu = {}
        brut = propriu                        # în modurile somn/terapeutic contează doar cheia lor (restul e pentru calm)
    return _verifica(brut, baza, PALETE_STIL[stil],
                     MODURI_PENTA if stil == "zen" else MODURI_HANDPAN if stil == "handpan" else MODURI)


def _verifica(brut, baza, palete, moduri_ok=MODURI):
    r = dict(baza)
    numere = {"bpm_min": (40, 140), "bpm_max": (40, 140), "pauza_max_sec": (0.3, 12), "lufs": (-30, -10),
              "varf_db": (-6, 0), "reverb": (0, 1), "stralucire_db": (-6, 6), "taiere_sus_hz": (3000, 20000),
              "sala_sec": (0.2, 3)}
    for k, (lo, hi) in numere.items():
        if k in brut:
            try:
                if isinstance(brut[k], bool):
                    raise ValueError
                v = float(brut[k])
                if not lo <= v <= hi:
                    raise ValueError
                r[k] = int(v) if k.startswith("bpm") else v
            except (TypeError, ValueError):
                print(f"robot-muzician.json: „{k}” trebuie să fie un număr între {lo} și {hi}; folosesc {r[k]}")
    if r["bpm_min"] > r["bpm_max"]:
        print("robot-muzician.json: bpm_min e mai mare decât bpm_max; folosesc tempo-ul implicit")
        r["bpm_min"], r["bpm_max"] = baza["bpm_min"], baza["bpm_max"]
    moduri = brut.get("moduri", r["moduri"])
    moduri = [m for m in moduri if isinstance(m, str) and m in moduri_ok] if isinstance(moduri, list) else []
    if not moduri:
        print(f"robot-muzician.json: „moduri” trebuie să fie o listă din {list(moduri_ok)}; folosesc cele implicite")
    r["moduri"] = moduri or list(baza["moduri"])
    interzise = brut.get("palete_interzise", [])
    r["palete_interzise"] = [i for i in interzise if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < len(palete)] \
        if isinstance(interzise, list) else []
    return r


# ----------------------------------------------------------------------------------------------
# Instrumentele
# ----------------------------------------------------------------------------------------------
def instrument(nume):
    if nume not in _cache:
        d = {}
        for f in (SAMPLES / nume).glob("*.mp3"):
            if f.stem.isdigit():
                raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                                     capture_output=True, check=True).stdout
                d[int(f.stem)] = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
        if not d:
            raise FileNotFoundError(f"lipsesc sample-urile pentru {nume} în {SAMPLES}")
        _cache[nume] = d
    return _cache[nume]


def strat_pian(vel):
    """Pianul are 3 straturi înregistrate: o notă cântată încet are altă culoare, nu doar alt volum."""
    if vel < 0.3 and (SAMPLES / "pian_moale").is_dir():
        return "pian_moale", 0.25
    if vel > 0.55 and (SAMPLES / "pian_tare").is_dir():
        return "pian_tare", 0.7
    return "pian", 0.45


ACORDAJ = [1.0]          # tot sunetul transpus cu acest raport (ex. 432/440 pentru „acordaj la 432 Hz”)


def nota(nume, midi, lungime=None, atac=0.0):
    """Sunetul notei (cel mai apropiat sample, transpus), stereo. `lungime`: unde se ridică pedala."""
    d = instrument(nume)
    k = min(d, key=lambda n: abs(n - midi) + (0.1 if n < midi else 0))
    x, r = d[k], 2 ** ((midi - k) / 12) * ACORDAJ[0]
    if abs(r - 1) > 1e-6:
        idx = np.arange(0, len(x) - 1, r)
        x = np.stack([np.interp(idx, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1).astype(np.float32)
    if lungime:
        n = min(len(x), int(lungime * SR))
        x = x[:n].copy()
        f = min(n, int(0.28 * SR))           # pedala se ridică lin, fără clic
        x[n - f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None]
    if atac > 0:                             # corzile și suflătorii intră moale
        a = min(len(x), int(atac * SR))
        x = x.copy()
        x[:a] *= np.linspace(0, 1, a, dtype=np.float32)[:, None]
    return x


CIUPITE_VII = [False]    # pornit doar în modul zen (reguli „ciupite_vii”), ca celelalte stiluri să sune la fel ca înainte
CIUPITE = {"guzheng", "harpa"}


def ciupita_vie(nume, midi, vel, t, lungime=None, atac=0.0):
    """O coardă ciupită cântată de om (zen): Urechea Gemini a auzit guzheng-ul „sintetic și uniform în atac”.
    1) Fiecare atingere sună puțin altfel: alternăm între cele două sample-uri cele mai apropiate (ca două corzi
       diferite, „round robin”), alegerea depinzând de momentul notei (aceeași piesă iese la fel la același seed).
    2) Ciupită încet, coarda sună mai închis; ciupită tare, mai strălucitor (nu doar mai încet sau mai tare).
    3) Coarda e oprită de mână la momente puțin diferite (lungimea variază cu ±15%)."""
    d = instrument(nume)
    rr = np.random.default_rng(int(t * 1000) * 131 + int(midi))
    aproape = sorted(d, key=lambda n: abs(n - midi) + (0.1 if n < midi else 0))[:2]
    k = aproape[1] if len(aproape) > 1 and abs(aproape[1] - midi) <= 4 and rr.random() < 0.45 else aproape[0]
    x, r = d[k], 2 ** ((midi - k) / 12) * ACORDAJ[0]
    lung = lungime * rr.uniform(0.85, 1.15) if lungime else None
    if lung:
        x = x[:int(min(len(x), (lung + 0.3) * SR * r))]          # citim doar cât trebuie (mai repede)
    if abs(r - 1) > 1e-6:
        idx = np.arange(0, len(x) - 1, r)
        x = np.stack([np.interp(idx, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1).astype(np.float32)
    lum = float(np.clip(vel / 0.32, 0.25, 1.0))                  # 0.25 = foarte moale, 1 = ciupită tare
    lat = 9                                                       # medie pe 9 eșantioane ≈ filtru trece-jos blând (~3 kHz)
    c = np.cumsum(np.vstack([np.zeros((lat, 2), np.float32), x]), axis=0)
    inchis = ((c[lat:] - c[:-lat]) / lat).astype(np.float32)
    x = (lum * x + (1 - lum) * inchis).astype(np.float32)
    if lung:
        n = min(len(x), int(lung * SR))
        x = x[:n].copy()
        f = min(n, int(0.28 * SR))
        x[n - f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None]
    if atac > 0:
        a = min(len(x), int(atac * SR))
        x[:a] *= np.linspace(0, 1, a, dtype=np.float32)[:, None]
    return x


def nota_expresiva(nume, midi, lungime=None, atac=0.0, de_la=None, alunecare=0.18, vibrato=0.0):
    """Nota cu expresie, pentru erhu și flaute: pornește de la nota `de_la` și alunecă lin până la `midi` în
    `alunecare` secunde (cum trage cântărețul de erhu degetul pe coardă), apoi un vibrato de `vibrato` cenți care
    crește încet. Înălțimea se schimbă în timp, deci sample-ul e citit cu viteză variabilă (fără clicuri)."""
    d = instrument(nume)
    k = min(d, key=lambda n: abs(n - midi) + (0.1 if n < midi else 0))
    x = d[k]
    n_out = int((lungime or len(x) / SR) * SR)
    t = np.arange(n_out) / SR
    m = np.full(n_out, float(midi))
    if de_la is not None and de_la != midi and alunecare > 0:
        u = np.clip(t / alunecare, 0, 1)
        m = de_la + (midi - de_la) * (u * u * (3 - 2 * u))      # pornește și se oprește lin (smoothstep)
    if vibrato > 0:
        crestere = np.clip((t - 0.35) / 0.8, 0, 1)
        m = m + (vibrato / 100) * crestere * np.sin(2 * np.pi * 5.2 * t)
    viteza = 2 ** ((m - k) / 12) * ACORDAJ[0]
    idx = np.concatenate([[0.0], np.cumsum(viteza[:-1])])
    idx = idx[idx < len(x) - 1]
    y = np.stack([np.interp(idx, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1).astype(np.float32)
    if CIUPITE_VII[0] and len(y) > SR:           # zen: nota lungă „respiră”: crește puțin spre mijloc, apoi se lasă
        u = np.linspace(0, 1, len(y), dtype=np.float32)
        y *= (0.82 + 0.18 * np.clip(np.sin(np.pi * np.minimum(1, u * 1.4)), 0, 1) ** 1.5)[:, None]
    if lungime:
        f = min(len(y), int(0.45 * SR))          # suflătorii și arcușul se sting mai lent decât pedala pianului
        y[len(y) - f:] *= np.linspace(1, 0, f, dtype=np.float32)[:, None] ** 1.5
    if atac > 0:
        a = min(len(y), int(atac * SR))
        y[:a] *= np.linspace(0, 1, a, dtype=np.float32)[:, None]
    return y


# ----------------------------------------------------------------------------------------------
# Compunerea (partitura)
# ----------------------------------------------------------------------------------------------
def parametri(seed, r=None, stil="calm"):
    r = r or reguli(stil)
    rnd = random.Random(seed)
    toate = PALETE_STIL[stil]
    palete = [i for i in range(len(toate)) if i not in r["palete_interzise"]] or list(range(len(toate)))
    p = {"seed": seed, "stil": stil, "tonica": rnd.randrange(53, 65), "mod": rnd.choice(r["moduri"]),
         "bpm": rnd.randrange(r["bpm_min"], r["bpm_max"] + 1), "paleta": rnd.choice(palete),
         "arpegiu": rnd.randrange(len(ARPEGII)), "progA": rnd.randrange(len(PROGRESII)),
         "progB": rnd.randrange(len(PROGRESII)), "progC": rnd.randrange(len(PROGRESII))}
    if stil == "somn":
        p["arpegiu"] = ARPEGII_SOMN[p["arpegiu"] % len(ARPEGII_SOMN)]
    if stil == "handpan":                   # handpan-ul are notele lui (ding pe Re): doar ±2 semitonuri, să sune natural
        p["tonica"] = 50 + rnd.choice((-2, -1, 0, 0, 0, 1, 2))
    return p


class Compozitor:
    def __init__(self, p, rnd):
        self.p, self.rnd = p, rnd
        self.somn = p.get("stil") == "somn"
        self.palete = PALETE_STIL[p.get("stil", "calm")]
        self.tonuri = []                     # (start_s, sfarsit_s, frecventa_hz): tonul pur din modul terapeutic
        self.ritmuri, self.cadente = (RITMURI_SOMN, CADENTE_SOMN) if self.somn else (RITMURI, CADENTE)
        self.scara_mod = MODURI.get(p["mod"], MODURI["major"])   # zen folosește MODURI_PENTA (vezi penta())
        self.note = []                       # (timp_s, instrument, midi, vel, pan, lungime_s, atac_s)

    def treapta(self, t):
        """Nota MIDI a treptei t (poate fi negativă sau peste 7) față de tonică."""
        return self.p["tonica"] + self.scara_mod[t % 7] + 12 * (t // 7)

    def acord(self, grad):
        return [self.treapta(grad + i) for i in (0, 2, 4)]

    def scara(self, jos, sus):
        return [self.treapta(t) for t in range(-21, 28) if jos <= self.treapta(t) <= sus]

    def voce_acomp(self, grad, prec):
        """Vocile arpegiului: bas + acordul în inversiunea cea mai apropiată de cea dinainte (legato)."""
        a = self.acord(grad)
        bas = a[0]
        while bas > 50:
            bas -= 12
        while bas < 38:
            bas += 12
        variante = []
        for inv in range(3):
            v = sorted(a[inv:] + [x + 12 for x in a[:inv]])
            while v[0] < 52:
                v = [x + 12 for x in v]
            while v[0] > 60:
                v = [x - 12 for x in v]
            variante.append(v)
        sus = min(variante, key=lambda v: sum(abs(x - y) for x, y in zip(v, prec)) if prec else abs(v[0] - 55))
        return [bas, bas + 7 if (bas + 7) < sus[0] else bas + 12, sus[0], sus[1], sus[2], sus[0] + 12], sus

    def melodie_fraza(self, grade, reg, final_pe_tonica, mel):
        """O frază de 4 măsuri: (optime_start, durata_optimi, midi, accent).
        Urmează un contur: pornește de unde a rămas, urcă spre un vârf pe la mijloc, coboară spre capăt
        (tonica la „răspuns”, o notă din dominantă la „întrebare”). Pe timpii tari note din acord,
        pe cei slabi pași pe scară; nu repetă la nesfârșit aceeași notă și nu oscilează între două note."""
        rnd, out = self.rnd, []
        ritm = [rnd.choice(self.ritmuri) for _ in range(3)] + [rnd.choice(self.cadente)]
        mijloc = (reg[0] + reg[1]) / 2
        fin_baza = self.p["tonica"] if final_pe_tonica else self.acord(4)[rnd.choice((0, 1))]
        fin = min((fin_baza + 12 * k for k in range(-3, 4) if reg[0] <= fin_baza + 12 * k <= reg[1]),
                  key=lambda m: abs(m - (mel + mijloc) / 2), default=fin_baza)
        varf = min(reg[1], max(mel, fin) + rnd.randint(4, 9))
        x_varf = rnd.uniform(0.4, 0.65)
        faza = rnd.uniform(0, 6.28)

        def dorit(x):
            baza = mel + (varf - mel) * x / x_varf if x < x_varf else varf + (fin - varf) * (x - x_varf) / (1 - x_varf)
            return baza + 1.5 * math.sin(6.28 * 2.5 * x + faza)

        prec, prec2 = mel, None
        for b, rit in enumerate(ritm):
            a = self.acord(grade[b])
            o = 0
            for j, du in enumerate(rit):
                x = (b * 8 + o) / 32
                if b == 3 and j == len(rit) - 1:   # capătul: octava notei de final cea mai apropiată
                    nou = min((fin_baza + 12 * k for k in range(-3, 4) if reg[0] <= fin_baza + 12 * k <= reg[1]),
                              key=lambda m: abs(m - prec), default=fin)
                else:
                    if o % 4 == 0:               # timpi tari: note din acord
                        cand = [c + 12 * k for c in a for k in range(-3, 4) if reg[0] <= c + 12 * k <= reg[1]]
                    else:                        # timpi slabi: pași pe scară (cel mult o terță)
                        cand = [s for s in self.scara(*reg) if 0 < abs(s - prec) <= 4]
                    cand = cand or self.scara(*reg)
                    tinta = dorit(x)

                    def cost(m):
                        c = abs(m - tinta)
                        c += 2.5 if m == prec else 0                    # aceeași notă de două ori la rând
                        c += 2.0 if (prec2 is not None and m == prec2 and m != prec) else 0   # du-te-vino
                        c += 0.7 * max(0, abs(m - prec) - 5)            # salturi mari
                        return c + rnd.uniform(0, 1.2)
                    nou = min(cand, key=cost)
                accent = 1.0 if (b == 2 and j == 0 and not self.somn) else 0.0    # în somn: fără accente
                out.append((b * 8 + o, du, nou, accent))
                prec2, prec = prec, nou
                o += du
        return out, prec

    def variatie(self, fraza, tip):
        """Aceeași temă, puțin altfel: note de trecere, ornament, sau capăt schimbat."""
        rnd, out = self.rnd, []
        for i, (o, du, m, acc) in enumerate(fraza):
            urm = fraza[i + 1][2] if i + 1 < len(fraza) else m
            if tip >= 1 and du == 2 and o % 8 != 6 and rnd.random() < 0.35 and urm != m:
                trec = min(self.scara(min(m, urm), max(m, urm)) or [m], key=lambda x: abs(x - (m + urm) / 2))
                out += [(o, 1, m, acc), (o + 1, 1, trec, 0.0)]           # notă de trecere spre următoarea
            elif tip >= 2 and du >= 4 and rnd.random() < 0.4:
                sus = min([s for s in self.scara(m + 1, m + 4)] or [m])
                out += [(o, 1, sus, acc), (o + 1, du - 1, m, 0.0)]       # apogiatură: atinge nota de sus
            else:
                out.append((o, du, m, acc))
        return out

    def pad_somn(self, t0, grad, pad_i, lungime, vel_rel=1.0):
        """Fundalul cald din somn: acordul în registrul mijlociu, intrând și ieșind foarte lin."""
        a = self.acord(grad)
        voci = sorted(x - 12 if x > 64 else x for x in (a[0], a[1] + 12, a[2]))
        for k, m in enumerate(voci):
            self.scrie(t0, pad_i, m, 0.08 * vel_rel, -0.25 + 0.25 * k, lungime=lungime, atac=1.2)

    def scrie(self, t, instr, midi, vel, pan, lungime=None, atac=0.0, expresie=None):
        """expresie (doar zen): {"de_la": nota de la care alunecă, "alunecare": secunde, "vibrato": cenți}."""
        n = (max(0.0, t), instr, int(midi), float(vel), float(pan), lungime, atac)
        self.note.append(n + (expresie,) if expresie else n)

    def compune_terapeutic(self, secunde):
        """Muzică ambient: un fundal cald care nu se oprește (bas de dronă + acordul, reluate suprapus), acorduri care
        se schimbă la 15–20 s, corzi care cresc și scad lin, fraze rare de 3–5 note moi deasupra și clopoței rari."""
        p, rnd = self.p, self.rnd
        mel_i, sclipire_i, corzi_i = self.palete[p["paleta"]][:3]
        noapte = p.get("stil") == "noapte"
        if sclipire_i == "clopotei_vant" and "clopotei_vant" not in INSTRUMENTE_LUME:
            sclipire_i = "clopotei"
        bol_i = len(self.palete[p["paleta"]]) > 3 and self.palete[p["paleta"]][3] == "bol" and "bol" in INSTRUMENTE_LUME
        prog = PROGRESII[p["progA"]] + PROGRESII[p["progB"]]
        ton = self.p["tonica"]
        drona = ton - 12 if ton - 12 >= 40 else ton
        penta = [x for x in self.scara(64, 86) if (x - ton) % 12 in (0, 2, 4, 7, 9)] or self.scara(64, 86)
        t, k, fraze = 0.0, 0, []
        while t < secunde - 12:
            dur = rnd.uniform(15, 20)
            grad = prog[k % len(prog)]
            a = self.acord(grad)
            voci = sorted(x - 12 if x > 64 else x for x in (a[0], a[1] + 12, a[2]))
            for u in np.arange(0.0, dur, 8.0):          # fundalul: reluat la 8 s, cu intrare lentă, ca să curgă fără cusături
                for j, m in enumerate(voci):
                    self.scrie(t + u, "pad_cald", m, 0.09, -0.3 + 0.3 * j, lungime=11.5, atac=3.0)
                self.scrie(t + u, "pad_cald", drona, 0.1, 0.0, lungime=11.5, atac=3.0)
                if noapte:                              # „zid de sunet”: aceleași note și o octavă mai sus, larg
                    for j, m in enumerate((a[0] + 12, a[1] + 12, a[2] + 12, a[0] + 14)):
                        self.scrie(t + u + 0.7, "pad_cald", m, 0.05, -0.7 + 0.45 * j, lungime=11.5, atac=4.0)
            if corzi_i and (k % 2 == 1 or noapte):      # corzile cresc lin o dată la două acorduri (noaptea mereu)
                for j, m in enumerate((a[1] + 12, a[2] + 12)):
                    self.scrie(t + 1.0, corzi_i, m, 0.09, 0.4 - 0.8 * j, lungime=dur, atac=dur * 0.45)
            u = rnd.uniform(2.0, 4.0)                   # 1–2 fraze rare de note moi pe acord
            prec = min(penta, key=lambda x: abs(x - (a[0] + 12)))
            while u < dur - 3:
                for _ in range(rnd.randint(3, 5)):
                    cand = [x for x in penta if 0 < abs(x - prec) <= 5] or penta
                    prec = rnd.choice(cand)
                    if noapte:                          # noaptea: note estompate (atac lent), nu ciupite
                        self.scrie(t + u, mel_i, prec, rnd.uniform(0.11, 0.15), rnd.uniform(-0.5, 0.5),
                                   lungime=7.0, atac=0.9)
                        u += rnd.uniform(1.6, 2.8)
                        continue
                    self.scrie(t + u, mel_i, prec, rnd.uniform(0.2, 0.26), rnd.uniform(-0.3, 0.3),
                               lungime=6.0 if mel_i not in SUSTINUTE else 2.5, atac=0.0 if mel_i not in SUSTINUTE else 0.4)
                    u += rnd.uniform(0.9, 1.7)
                u += rnd.uniform(3.0, 6.0)
            if bol_i and k % 2 == 0:                    # bolul tibetan: o lovitură lungă pe tonică, la două acorduri
                self.scrie(t + rnd.uniform(0.5, 2.0), "bol", min((ton + 12 * o for o in range(-2, 4)), key=lambda x: abs(x - 73)),
                           0.13, rnd.choice((-0.25, 0.25)), lungime=14.0)
            if noapte and sclipire_i:                   # „stelele” muzicii: clopoței rari, sus, împrăștiați larg
                u = rnd.uniform(0.5, 2.5)
                sus = [x for x in self.scara(84, 100) if (x - ton) % 12 in (0, 2, 4, 6, 7, 9, 11)] or [ton + 24]
                while u < dur - 1:
                    self.scrie(t + u, sclipire_i, rnd.choice(sus), rnd.uniform(0.035, 0.06), rnd.uniform(-0.9, 0.9))
                    u += rnd.uniform(1.2, 3.5)
                u = rnd.uniform(0.0, 0.3)               # praful de stele: sclipiri foarte încete și dese, sus de tot
                praf = [x + 12 for x in sus if x + 12 <= 108] or sus
                while u < dur:
                    self.scrie(t + u, "clopotei", rnd.choice(praf), rnd.uniform(0.012, 0.025), rnd.uniform(-1, 1))
                    u += rnd.uniform(0.25, 0.7)
            elif sclipire_i and rnd.random() < 0.6:     # o sclipire de clopoței sau harpă, foarte încet
                m0 = min(x for x in self.acord(grad)) + 24
                for j, m in enumerate((m0, m0 + 7, m0 + 12)):
                    self.scrie(t + rnd.uniform(5, dur - 4) + j * 0.4, sclipire_i, m, 0.06, 0.5 - 0.5 * j)
            t += dur
            k += 1
            fraze.append(round(t, 2))
        # final: tonica lăsată să se stingă lung
        for j, m in enumerate((drona, ton, ton + 7, ton + 12)):
            self.scrie(t + j * 0.5, "pad_cald", m, 0.09, -0.3 + 0.2 * j, lungime=11.5, atac=2.0)
        self.scrie(t + 1.0, mel_i, ton + 12, 0.2, 0.1, lungime=8.0)
        fraze.append(round(t + 11, 2))
        if p.get("frecventa"):
            self.tonuri.append((0.0, t + 10, float(p["frecventa"])))
        if noapte:                                      # drona joasă, „cosmică” (în clip: ~45 Hz și armonica ~90 Hz)
            f = 440 * 2 ** ((ton - 69) / 12)
            while f > 62:
                f /= 2
            self.tonuri.append((0.0, t + 10, f, 0.08))
            self.tonuri.append((0.0, t + 10, f * 2, 0.018))
        return fraze

    # ------------------------------------------------------------------ modul Zen
    def penta(self, jos, sus):
        """Notele gamei pentatonice între jos și sus (MIDI)."""
        g = MODURI_PENTA[self.p["mod"]]
        return [m for m in range(jos, sus + 1) if (m - self.p["tonica"]) % 12 in g]

    def melodie_zen(self, reg, final_pe_tonica, prec, rnd):
        """O frază zen de 4 măsuri: note lungi, pași mici pe gama pentatonică, un vârf la mijloc, capăt pe tonică
        („răspuns”) sau pe a cincea treaptă („întrebare”). Întoarce [(optime, durată, midi, ornament)]."""
        note_reg = self.penta(*reg)
        ton = self.p["tonica"]
        g = MODURI_PENTA[self.p["mod"]]
        tinta_fin = ton if final_pe_tonica else ton + g[3]
        fin = min((m for m in note_reg if (m - tinta_fin) % 12 == 0), key=lambda m: abs(m - prec), default=note_reg[0])
        varf = min(reg[1], max(prec, fin) + rnd.randint(3, 7))
        ritm = [rnd.choice(RITMURI_ZEN) for _ in range(3)] + [rnd.choice(CADENTE_ZEN)]
        out, o_tot, p2 = [], 0, None
        total = 32
        for b, rit in enumerate(ritm):
            for j, du in enumerate(rit):
                x = o_tot / total
                if b == 3 and j == len(rit) - 1:
                    nou = fin
                else:
                    tinta = prec + (varf - prec) * x / 0.55 if x < 0.55 else varf + (fin - varf) * (x - 0.55) / 0.45
                    cand = [m for m in note_reg if 0 < abs(m - prec) <= 5] or note_reg

                    def cost(m):
                        return abs(m - tinta) + (1.8 if m == p2 else 0) + rnd.uniform(0, 1.5)
                    nou = min(cand, key=cost)
                orn = None
                if j == 0 and b in (1, 2) and du <= 4 and rnd.random() < 0.3:
                    orn = "respiratie"                 # cântărețul ia aer: aici melodia tace (guzheng-ul curge mai departe)
                elif du >= 3 and rnd.random() < 0.3:
                    orn = "alunecare"                  # erhu: alunecă din nota de dinainte
                elif du >= 2 and rnd.random() < 0.25:
                    orn = "apogiatura"                 # o atingere scurtă a notei de deasupra
                out.append((o_tot, du, nou, orn))
                p2, prec = prec, nou
                o_tot += du
        return out, prec

    def glissando(self, t, jos, n, urca=True, vel=0.16, instr="guzheng"):
        """Mâna care trece repede peste corzile guzheng-ului: n note din gamă, în ~0,7 s, tot mai încet."""
        note = self.penta(jos, jos + 30)[:n]
        if not urca:
            note = note[::-1]
        for i, m in enumerate(note):
            self.scrie(t + i * 0.065, instr, m, vel * (1 - 0.5 * i / max(1, n)), -0.4 + 0.8 * i / max(1, n), lungime=4.0)

    def rubato(self, t, masura, fraze_sec, cat=1.0):
        """Tempo-ul respiră ca la un om (puțin mai lent la capăt de frază, puțin mai grăbit la mijloc); se aplică pe
        timpul fiecărei note, cu o hartă continuă (nicio notă nu sare și nu se suprapune altfel)."""
        pasi = np.arange(0.0, t + masura, masura / 4)
        viteza = [1.0 + cat * (0.035 * math.sin(2 * math.pi * x / (8 * masura)) +
                               (0.07 if (x % (4 * masura)) > 3.25 * masura else 0.0)) for x in pasi]
        harta = np.concatenate([[0.0], np.cumsum(np.array(viteza[:-1]) * (masura / 4))])

        def warp(x):
            return float(np.interp(x, pasi, harta, right=harta[-1] + (x - pasi[-1]) * viteza[-1]))
        self.note = [(warp(n[0]),) + n[1:] for n in self.note]
        return [round(warp(x), 2) for x in fraze_sec], warp(t)

    def compune_zen(self, secunde):
        p, rnd = self.p, self.rnd
        mel_i, acomp_i, bas_i, pad_i, c_i = self.palete[p["paleta"]]
        optime = 30.0 / p["bpm"]
        masura = 8 * optime
        ton = p["tonica"]
        g = MODURI_PENTA[p["mod"]]
        reg = {"flaut_bambus": (69, 88), "xiao": (57, 79), "erhu": (62, 84), "guzheng": (62, 86), "pian": (62, 82),
               "pian_pasla": (62, 82), "harpa": (60, 84)}
        prog = {k: PROGRESII_ZEN[(p["progA"] + i) % len(PROGRESII_ZEN)] for i, k in enumerate("ABC")}
        figura = FIGURI_ZEN[p["arpegiu"] % len(FIGURI_ZEN)]
        forma = ["A", "A2", "B", "A3", "C", "B2", "A4"]
        intro = 2
        n_parti = max(2, round((secunde - (intro + 2) * masura) / (8 * masura)))
        parti = [forma[i % len(forma)] if i < len(forma) else ("A3" if i % 2 else "B2") for i in range(n_parti - 1)]
        parti.append("A4")
        fraze_sec, tema, t = [], {}, 0.0
        mel = {i: (lo + hi) // 2 for i, (lo, hi) in reg.items()}
        # vocea a doua: erhu sub flaut/xiao (dacă erhu e în paletă sau melodia e un flaut)
        contra_i = "erhu" if mel_i in ("flaut_bambus", "xiao") else None

        def bas_pentru(idx):
            b = ton + g[idx % 5] - 12
            while b > 50:
                b -= 12
            while b < 38:
                b += 12
            return b

        def masura_acomp(t0, idx, vel, instr=acomp_i, rar=False):
            b = bas_pentru(idx)
            sus = self.penta(b + 12, b + 40)
            self.scrie(t0, instr, b, (vel + 0.05) * rnd.uniform(0.9, 1.08), -0.25, lungime=masura * 1.6)
            pas = 2 if rar else 1
            for k in range(1, 8, pas):
                m = sus[min(len(sus) - 1, figura[k])]
                accent = 1.12 if k == 4 else 0.86 if k % 2 else 1.0        # timpii tari puțin mai apăsați, ca un om
                self.scrie(t0 + k * optime + rnd.uniform(-0.022, 0.022) + (0.012 if k % 2 else 0), instr, m,
                           vel * accent * rnd.uniform(0.78, 1.1), -0.3 + 0.12 * (figura[k] % 5), lungime=masura * 1.3)

        def fundal(t0, idx, lung):
            b = bas_pentru(idx)
            for j, m in enumerate((b + 12, b + 19 if (b + 19 - ton) % 12 in g else b + 24)):
                self.scrie(t0, pad_i, m, 0.07, -0.2 + 0.4 * j, lungime=lung, atac=1.5)

        # intro: glissando, apoi guzheng-ul singur (curge rar), fundalul intră încet
        self.glissando(t, bas_pentru(0) + 12, 10)
        t += 0.9
        for b in range(intro):
            masura_acomp(t, prog["A"][b % 4], 0.2, rar=b == 0)
            if pad_i:
                fundal(t, prog["A"][b % 4], masura * 1.05)
            t += masura

        for nr, parte in enumerate(parti):
            cheie = parte[0]
            grade = list(prog[cheie]) * 2
            ultima_parte = nr == len(parti) - 1
            if ultima_parte:
                grade[-1] = 0
            instr_mel = c_i if cheie == "C" else mel_i
            r_mel = reg.get(instr_mel, (62, 84))
            if cheie == "A" and "A" in tema and parte != "A":
                fr = tema["A"]                                   # tema revine (memorabilă), cu alte ornamente
                fr = [[(o, du, m, ("apogiatura" if rnd.random() < 0.2 and du >= 2 else orn)) for o, du, m, orn in f]
                      for f in fr]
            elif parte == "B2" and "B" in tema:
                fr = tema["B"]
            else:
                f1, mel[instr_mel] = self.melodie_zen(r_mel, False, mel[instr_mel], rnd)
                f2, mel[instr_mel] = self.melodie_zen(r_mel, True, mel[instr_mel], rnd)
                fr = [f1, f2]
                tema[cheie] = fr
            if ultima_parte:                                     # ultima notă a piesei: tonica
                o, du, m, orn = fr[1][-1]
                tn = min((ton + 12 * k for k in range(-3, 4)), key=lambda x: abs(x - m))
                fr = [fr[0], fr[1][:-1] + [(o, du, tn, orn)]]
            if cheie in ("B", "C") or nr % 3 == 0:               # glissando la început de parte
                self.glissando(t - 0.7, bas_pentru(grade[0]) + 12, rnd.randint(7, 11), vel=0.13)
            v_acc = {"A": 0.17, "B": 0.2, "C": 0.16}[cheie]
            for b in range(8):
                t0 = t + b * masura
                # guzheng-ul nu curge mereu în optimi (ar suna a arpegiu occidental): o măsură din două e rară
                rar = (b % 2 == 1) if cheie != "B" else (b % 4 == 3)
                masura_acomp(t0, grade[b], v_acc * (0.85 if ultima_parte and b >= 6 else 1),
                             instr="harpa" if (instr_mel == "guzheng" and acomp_i == "guzheng") else acomp_i, rar=rar)
                if pad_i and b % 2 == 0:
                    fundal(t0, grade[b], 2 * masura * 1.02)
                if bas_i and cheie != "A":
                    self.scrie(t0, bas_i, bas_pentru(grade[b]) - 12 if bas_pentru(grade[b]) - 12 >= 36 else bas_pentru(grade[b]),
                               0.2, 0.0, lungime=masura * 1.02, atac=0.3)
            # a doua voce, legată (Urechea Gemini a cerut-o de fiecare dată): sub flaut sau xiao, erhu-ul ține câte o
            # notă lungă pe măsură (din acordul basului), încet, alunecând din nota de dinainte; nu în prima A (tema se aude
            # întâi singură), ci în B, C și în revenirile A3/A4
            if (contra_i and cheie != "A" and instr_mel != contra_i) or (contra_i and parte in ("A3", "A4")
                                                                         and instr_mel != contra_i):
                prec_c = None
                for b in range(0, 8, 1 if cheie == "B" else 2):
                    baza_c = bas_pentru(grade[b]) + 24
                    tinte = [m for m in self.penta(57, 74) if (m - baza_c) % 12 in (0, 7) or m == baza_c] or [baza_c]
                    m_c = min(tinte, key=lambda m: abs(m - (prec_c or 64)) + rnd.uniform(0, 2))
                    lung_c = masura * (1 if cheie == "B" else 2) * 1.05
                    expr = {"de_la": prec_c, "alunecare": 0.4} if prec_c and 0 < abs(prec_c - m_c) <= 3 else None
                    self.scrie(t + b * masura + 0.05, contra_i, m_c, 0.2 * rnd.uniform(0.85, 1.1), -0.35,
                               lungime=lung_c, atac=0.6, expresie=expr)
                    prec_c = m_c
            # melodia, cu ornamentele zen
            v_mel = {"A": 0.42, "B": 0.46, "C": 0.44}[cheie]
            prec_m = None
            for fi, f in enumerate(fr):
                fraza = rnd.uniform(0.88, 1.1)          # fiecare frază are tăria ei, ca la un cântăreț (Urechea Gemini)
                for i_n, (o, du, m, orn) in enumerate(f):
                    if orn == "respiratie":
                        prec_m = None
                        continue
                    urm_resp = i_n + 1 < len(f) and f[i_n + 1][3] == "respiratie"
                    arc = math.sin(math.pi * (o + 1) / 33)
                    vel = v_mel * fraza * (0.8 + 0.28 * arc) + rnd.uniform(-0.055, 0.055)
                    t_n = t + (fi * 32 + o) * optime + rnd.uniform(-0.015, 0.01)
                    # nota se leagă de următoarea, dar înainte de o respirație sau la capăt de frază se lasă puțin aer
                    lung = du * optime * (0.85 if urm_resp or i_n == len(f) - 1 else 1.15)
                    if instr_mel in SUSTINUTE:
                        # sample-urile au deja vibrato cântat de om: nu mai adăugăm unul sintetic (urechea l-a auzit fals)
                        expr = None
                        if (orn == "alunecare" and instr_mel == "erhu" and prec_m is not None
                                and 0 < abs(prec_m - m) <= 3):
                            expr = {"de_la": prec_m, "alunecare": 0.32}
                        if orn == "apogiatura" or (orn == "alunecare" and instr_mel != "erhu"):
                            sus = [x for x in self.penta(m + 1, m + 5)] or [m + 2]
                            self.scrie(t_n - 0.1, instr_mel, sus[0], vel * 0.6, 0.15, lungime=0.16, atac=0.02)
                        self.scrie(t_n, instr_mel, m, vel * 0.9, 0.15, lungime=lung, atac=0.12, expresie=expr)
                    else:                                        # guzheng / pian / harpă ca melodie
                        # (fără „an yin” sintetic: urechea a auzit îndoirea făcută prin calcul ca un efect digital ieftin)
                        self.scrie(t_n, instr_mel, m, vel, 0.15, lungime=max(lung, masura) + 0.3)
                        if instr_mel == "guzheng" and du >= 4 and cheie == "C":   # tremolo (yao zhi) pe notele lungi
                            u = 0.12
                            while u < du * optime * 0.75:
                                self.scrie(t_n + u, "guzheng", m, vel * 0.42 * rnd.uniform(0.8, 1.12), 0.15, lungime=0.5)
                                u += 0.085 * rnd.uniform(0.92, 1.08)
                        elif orn in ("apogiatura", "alunecare"):
                            sus = self.penta(m + 1, m + 5) or [m + 2]
                            self.scrie(t_n - 0.08, instr_mel, sus[0], vel * 0.6, 0.15, lungime=0.4)
                    prec_m = m
                fraze_sec.append(round(t + (fi + 1) * 4 * masura, 2))
            t += 8 * masura

        fraze_sec, t = self.rubato(t, masura, fraze_sec, cat=1.35)   # Urechea Gemini a cerut tempo mai „de om”

        # final: guzheng-ul coboară încet, basul de tonică și un ultim acord lăsat să sune lung
        self.glissando(t, bas_pentru(0) + 12, 9, urca=False, vel=0.12)
        b = bas_pentru(0)
        for j, m in enumerate((b, b + 12, b + 12 + g[3], b + 24)):
            self.scrie(t + 0.8 + j * 0.3, "guzheng" if acomp_i == "guzheng" else acomp_i, m, 0.22 - 0.03 * j,
                       -0.3 + 0.2 * j, lungime=7.0)
        if pad_i:
            for j, m in enumerate((b + 12, b + 19)):
                self.scrie(t, pad_i, m, 0.07, -0.2 + 0.4 * j, lungime=7.5, atac=1.0)
        fraze_sec.append(round(t + 6, 2))
        return fraze_sec

    # ------------------------------------------------------------------ modul Handpan
    def gama_hp(self, jos, sus):
        g = MODURI_HANDPAN[self.p["mod"]]
        return [m for m in range(jos, sus + 1) if (m - self.p["tonica"]) % 12 in g]

    def compune_handpan(self, secunde):
        """Ca la Malte Marten / Yatao: ding-ul (nota de jos) pe 1, figuri în șaisprezecimi pe notele gamei, care se
        leagă între ele (notele handpan-ului sună lung), o melodie care iese din figura de sus (sau nai/violoncel
        deasupra), uneori un didgeridoo care ține tonica dedesubt și un bol la început de parte."""
        p, rnd = self.p, self.rnd
        mel_i, hp_i, drona_i, pad_i, c_i = self.palete[p["paleta"]]
        ton = p["tonica"]
        saisp = 15.0 / p["bpm"]
        masura = 16 * saisp
        sus_hp = self.gama_hp(ton + 1, ton + 26)                # notele „de pe tobă” deasupra ding-ului
        figura = FIGURI_HANDPAN[p["arpegiu"] % len(FIGURI_HANDPAN)]
        prog = {k: PROGRESII_HANDPAN[(p["progA"] + i) % len(PROGRESII_HANDPAN)] for i, k in enumerate("ABC")}
        forma = ["A", "A2", "B", "A3", "C", "B2", "A4"]
        n_parti = max(2, round((secunde - 4 * masura) / (8 * masura)))
        parti = [forma[i % len(forma)] if i < len(forma) else ("A3" if i % 2 else "B2") for i in range(n_parti - 1)]
        parti.append("A4")
        reg = {"nai": (67, 86), "violoncel": (50, 69), "handpan": (ton + 12, ton + 26)}
        fraze_sec, tema, t = [], {}, 0.0
        mel = {k: (a + b) // 2 for k, (a, b) in reg.items()}

        def masura_hp(t0, grad, vel, rar=False, accent_sus=1.0):
            baza = self.gama_hp(ton, ton + 30)
            dep = baza.index(min(baza, key=lambda m: abs(m - (ton + MODURI_HANDPAN[p["mod"]][grad % len(MODURI_HANDPAN[p["mod"]])]))))
            self.scrie(t0, hp_i, ton, vel * 1.15 * rnd.uniform(0.92, 1.05), 0.0, lungime=masura * 1.5)     # ding
            for k in range(1, 16):
                idx = figura[k]
                if idx is None or (rar and k % 2):
                    continue
                m = baza[min(len(baza) - 1, dep + idx)] if idx else ton
                acc = 1.15 if k in (8, 12) else 0.8 if k % 2 else 1.0
                pan = -0.35 if k % 2 else 0.35                        # mâna stângă / dreaptă
                self.scrie(t0 + k * saisp + rnd.uniform(-0.012, 0.012), hp_i, m, vel * acc * rnd.uniform(0.82, 1.08),
                           pan, lungime=masura)

        def drona(t0, lung):
            if drona_i:
                d = ton - 12
                while d > 40:
                    d -= 12
                self.scrie(t0, drona_i, d, 0.16, 0.0, lungime=lung, atac=2.5)

        # intro: ding-ul singur, apoi figura rară, apoi plină; bolul deschide piesa
        if "bol" in INSTRUMENTE_LUME:
            self.scrie(0.0, "bol", ton + 12, 0.1, 0.0, lungime=12.0)
        drona(0.0, 34.0)
        u_drona = 30.0
        for b in range(4):
            masura_hp(t, prog["A"][b % 4], 0.22, rar=b < 2)
            t += masura
        for nr, parte in enumerate(parti):
            cheie = parte[0]
            grade = list(prog[cheie]) * 2
            ultima = nr == len(parti) - 1
            if ultima:
                grade[-1] = 0
            instr_mel = c_i if cheie == "C" else mel_i
            v_hp = {"A": 0.2, "B": 0.23, "C": 0.19}[cheie]
            for b in range(8):
                t0 = t + b * masura
                val = 0.88 + 0.2 * math.sin(math.pi * ((b % 4) + 0.5) / 4)      # crește spre mijlocul frazei, apoi scade
                masura_hp(t0, grade[b], v_hp * val * (0.85 if ultima and b >= 6 else 1), rar=(cheie == "C" and b % 2 == 1))
                if pad_i and b % 2 == 0:
                    for j, m in enumerate((ton, ton + 7)):
                        self.scrie(t0, pad_i, m, 0.06, -0.2 + 0.4 * j, lungime=2 * masura * 1.02, atac=1.5)
                while drona_i and u_drona < t0 + masura:              # didgeridoo-ul se reia suprapus, fără cusături
                    drona(u_drona, 34.0)
                    u_drona += 30.0
            # melodia (nai, violoncel sau handpan-ul sus): fraze lente pe gama handpan-ului
            if instr_mel:
                r_mel = reg.get(instr_mel, (ton + 12, ton + 26))
                if cheie in tema and parte != cheie:
                    fr = tema[cheie]
                else:
                    fr = []
                    for fin in (False, True):
                        note_reg = self.gama_hp(*r_mel) or sus_hp
                        tinta_fin = ton if fin else ton + 7
                        capat = min((m for m in note_reg if (m - tinta_fin) % 12 == 0), key=lambda m: abs(m - mel[instr_mel]),
                                    default=note_reg[0])
                        ritm = [rnd.choice(RITMURI_ZEN) for _ in range(3)] + [rnd.choice(CADENTE_ZEN)]
                        f, o_tot, prec = [], 0, mel[instr_mel]
                        varf = min(r_mel[1], max(prec, capat) + rnd.randint(3, 7))
                        for bi, rit in enumerate(ritm):
                            for j, du in enumerate(rit):
                                x = o_tot / 32
                                if bi == 3 and j == len(rit) - 1:
                                    nou = capat
                                else:
                                    tinta = prec + (varf - prec) * x / 0.55 if x < 0.55 else varf + (capat - varf) * (x - 0.55) / 0.45
                                    cand = [m for m in note_reg if 0 < abs(m - prec) <= 5] or note_reg
                                    nou = min(cand, key=lambda m: abs(m - tinta) + rnd.uniform(0, 1.5))
                                f.append((o_tot, du, nou))
                                prec = nou
                                o_tot += du
                        mel[instr_mel] = prec
                        fr.append(f)
                    tema[cheie] = fr
                optime = 2 * saisp
                for fi, f in enumerate(fr):
                    for i_n, (o, du, m) in enumerate(f):
                        t_n = t + (fi * 32 + o) * optime + rnd.uniform(-0.015, 0.01)
                        arc = math.sin(math.pi * (o + 1) / 33)
                        vel = (0.4 if instr_mel != "handpan" else 0.3) * (0.85 + 0.2 * arc)
                        lung = du * optime * (0.85 if i_n == len(f) - 1 else 1.1)
                        if instr_mel == "handpan":
                            self.scrie(t_n, "handpan", m, vel, 0.1, lungime=max(lung, masura))
                        else:
                            self.scrie(t_n, instr_mel, m, vel * 0.9, 0.12, lungime=lung, atac=0.12)
                    fraze_sec.append(round(t + (fi + 1) * 4 * masura, 2))
            else:
                fraze_sec += [round(t + 4 * masura, 2), round(t + 8 * masura, 2)]
            if cheie in ("B", "C") and "bol" in INSTRUMENTE_LUME:
                self.scrie(t, "bol", ton + 12, 0.08, 0.0, lungime=10.0)
            t += 8 * masura
        fraze_sec, t = self.rubato(t, masura / 2, fraze_sec, cat=0.8)     # respirația omului care cântă
        # final: ding-ul și acordul de tonică lăsate să sune
        for j, m in enumerate((ton, ton + 7, ton + 12, ton + 15 if 3 in MODURI_HANDPAN[p["mod"]] else ton + 14)):
            self.scrie(t + j * 0.35, hp_i, m, 0.24 - 0.03 * j, -0.3 + 0.2 * j, lungime=7.0)
        drona(t, 8.0)
        fraze_sec.append(round(t + 6, 2))
        return fraze_sec

    def compune(self, secunde):
        p, rnd = self.p, self.rnd
        if p.get("stil") in ("terapeutic", "noapte"):
            return self.compune_terapeutic(secunde)
        if p.get("stil") == "zen":
            return self.compune_zen(secunde)
        if p.get("stil") == "handpan":
            return self.compune_handpan(secunde)
        mel_i, acomp_i, bas_i, pad_i, c_i = self.palete[p["paleta"]]
        somn = self.somn
        optime = 30.0 / p["bpm"]
        masura = 8 * optime
        reg = {"pian": (62, 84), "flaut": (65, 88), "vioara": (64, 86), "harpa": (57, 81), "chitara": (55, 76),
               "violoncel": (48, 69), "corn": (50, 70)}
        if somn:                             # în somn melodia stă mai jos: fără note înalte care „înțeapă”
            reg.update({"pian": (60, 79), "pian_pasla": (60, 79), "flaut": (62, 81), "vioara": (62, 81),
                        "harpa": (57, 79), "violoncel": (48, 67), "viola": (55, 74), "clarinet": (55, 76),
                        "marimba": (57, 79), "clopotei": (79, 91)})
        fraze_sec = []                       # unde se termină frazele (pentru tăiat bucăți de muzică)
        prog = {k: PROGRESII[p["prog" + k]] for k in "ABC"}
        forma = ["A", "A2", "B", "A3", "C", "B2", "A4"]
        masuri_parte = 8
        intro = 2
        n_parti = max(2, round((secunde - (intro + 3) * masura) / (masuri_parte * masura)))
        parti = [forma[i % len(forma)] if i < len(forma) else ("A3" if i % 2 else "B2") for i in range(n_parti - 1)]
        parti.append("A4")                   # piesa se încheie mereu cu tema
        tema = {}                            # tema A ținută minte: {0: fraza1, 1: fraza2}
        mel = {i: (lo + hi) // 2 for i, (lo, hi) in reg.items()}
        prec = None
        t = 0.0
        stil = ARPEGII[p["arpegiu"]]

        def masura_acomp(t0, grad, dens, vel_baza, pedala_pana, instr=acomp_i):
            nonlocal prec
            voce, prec = self.voce_acomp(grad, prec)
            self.scrie(t0, instr, voce[0], vel_baza + 0.07, -0.2, lungime=pedala_pana)
            pas = 1 if dens == 2 else 2
            for k in range(1, 8, pas):
                idx = stil[k]
                self.scrie(t0 + k * optime + rnd.uniform(-0.008, 0.008), instr, voce[idx],
                           vel_baza * rnd.uniform(0.9, 1.04) * (1.06 if k == 4 else 1), -0.25 + 0.1 * (idx % 3),
                           lungime=pedala_pana - k * optime)

        # intro: acompaniamentul singur, 2 măsuri
        for b in range(intro):
            masura_acomp(t, prog["A"][b % 4], 2, 0.15 if somn else 0.22, masura + 0.35)
            if somn and pad_i:
                self.pad_somn(t, prog["A"][b % 4], pad_i, masura * 1.02, 0.6 + 0.4 * b)
            t += masura

        for nr, parte in enumerate(parti):
            cheie = parte[0]
            grade = list(prog[cheie]) + list(prog[cheie][:2]) + [3, 4]   # 8 măsuri, închise pe dominantă
            if nr == len(parti) - 1:
                grade[-2:] = [4, 0]                                      # finalul se rezolvă pe tonică
            instr_mel = c_i if cheie == "C" else mel_i
            r_mel = reg.get(instr_mel, (62, 84))
            if cheie == "B":
                r_mel = (r_mel[0] + 3, r_mel[1] + 3)
            # melodia: tema A ținută minte, B și C compuse nou (B se reia ca B2)
            if parte == "A" or (cheie == "A" and not tema):
                f1, mel[instr_mel] = self.melodie_fraza(grade[:4], r_mel, False, mel[instr_mel])
                f2, mel[instr_mel] = self.melodie_fraza(grade[4:], r_mel, nr == len(parti) - 1, mel[instr_mel])
                tema.update({0: f1, 1: f2})
                fr = [f1, f2]
            elif cheie == "A":
                tip = {"A2": 1, "A3": 2, "A4": 1}[parte]
                fr = [self.variatie(tema[0], tip), self.variatie(tema[1], tip)]
                if nr == len(parti) - 1:      # ultima notă a piesei: tonica cea mai apropiată
                    o, du, m, acc = fr[1][-1]
                    ton = min((self.p["tonica"] + 12 * k for k in range(-3, 4)), key=lambda x: abs(x - m))
                    fr[1] = fr[1][:-1] + [(o, du, ton, acc)]
            elif parte == "B2" and "B" in tema:
                fr = [self.variatie(f, 1) for f in tema["B"]]
            else:
                f1, mel[instr_mel] = self.melodie_fraza(grade[:4], r_mel, False, mel[instr_mel])
                f2, mel[instr_mel] = self.melodie_fraza(grade[4:], r_mel, False, mel[instr_mel])
                fr = [f1, f2]
                tema[cheie] = fr
            # dinamica părții: A încet, B și C ceva mai plin
            v_mel = {"A": 0.46, "B": 0.52, "C": 0.5}[cheie]
            v_acc = {"A": 0.24, "B": 0.27, "C": 0.22}[cheie]
            if somn:                          # în somn: totul încet și egal, fără părți „mai pline”
                v_mel, v_acc = 0.25, 0.19
            for b in range(masuri_parte):
                t0 = t + b * masura
                ultima = nr == len(parti) - 1 and b >= masuri_parte - 2
                pedala = masura * (1.15 if ultima else 1.0) + 0.35
                dens = 1 if cheie == "C" and b % 2 and not somn else 2
                masura_acomp(t0, grade[b], dens, v_acc * (0.85 if ultima else 1), pedala)
                if bas_i and cheie != "A" or (bas_i and parte == "A3"):
                    self.scrie(t0, bas_i, self.acord(grade[b])[0] - 24 if self.acord(grade[b])[0] - 24 >= 36
                               else self.acord(grade[b])[0] - 12, 0.22 if somn else 0.3, 0.0, lungime=masura * 1.02,
                               atac=0.3 if somn else 0.12)
                if somn:                      # în somn fundalul cald sună tot timpul, ca o pătură
                    if pad_i and b % 2 == 0:
                        self.pad_somn(t0, grade[b], pad_i, 2 * masura * 0.99)
                    if cheie == "B" and b == 0 and "clopotei" not in (mel_i, c_i):   # o sclipire rară, foarte încet
                        a = self.acord(grade[b])
                        for j, m in enumerate((a[0] + 24, a[2] + 24)):
                            self.scrie(t0 + 4 * optime + j * 0.3, "clopotei", m, 0.07, 0.4 - 0.8 * j)
                    continue
                if pad_i and cheie in ("B", "C") and b % 2 == 0:
                    a = self.acord(grade[b])
                    for k, m in enumerate((a[1] + 12, a[2] + 12)):
                        self.scrie(t0, pad_i, m, 0.14, 0.35 - 0.7 * k, lungime=2 * masura * 0.98, atac=0.6)
                if cheie == "B" and b in (0, 4) and acomp_i != "harpa":     # o harpă luminoasă la început de frază
                    a = self.acord(grade[b])
                    for j, m in enumerate((a[0] + 24, a[1] + 24, a[2] + 24, a[0] + 36)):
                        self.scrie(t0 + 4 * optime + j * 0.14, "harpa", m, 0.18, 0.45)
            # melodia, cu dinamică pe frază (arc) și pedală până la schimbarea acordului
            for fi, f in enumerate(fr):
                for o, du, m, acc in f:
                    b = fi * 4 + o // 8
                    arc = math.sin(math.pi * (o + 1) / 33)
                    vel = v_mel * (0.88 + 0.16 * arc) + 0.05 * acc + rnd.uniform(-0.02, 0.02)
                    t_n = t + (fi * 32 + o) * optime + rnd.uniform(-0.01, 0.006)
                    if instr_mel in SUSTINUTE:
                        self.scrie(t_n, instr_mel, m, vel * 0.9, 0.15, lungime=du * optime * 1.08, atac=0.07)
                    else:
                        pana_la_acord = (b + 1) * masura - (fi * 32 + o) * optime
                        self.scrie(t_n, instr_mel, m, vel, 0.15, lungime=max(du * optime, pana_la_acord) + 0.3)
                fraze_sec.append(round(t + (fi + 1) * 4 * masura, 2))
            t += masuri_parte * masura

        # ritenuto: ultimele 2 măsuri încetinesc treptat (ca un pianist care încheie)
        t_rit, span = t - 2 * masura, 2 * masura
        def warp(x):
            return x if x <= t_rit else t_rit + (x - t_rit) * (1 + 0.18 * (x - t_rit) / span)
        self.note = [(warp(n[0]),) + n[1:] for n in self.note]
        fraze_sec[-1] = round(warp(fraze_sec[-1]), 2)
        t = warp(t)

        # finalul: acordul de tonică arpegiat lent, lăsat să sune
        ton = self.p["tonica"]
        while ton > 50:
            ton -= 12
        fin_i = ("pian_pasla" if "pian_pasla" in (mel_i, acomp_i) else "pian") if somn else "pian"
        for j, m in enumerate([ton, ton + 7, ton + 12, ton + 12 + self.scara_mod[2], ton + 19, ton + 24]):
            self.scrie(t + j * (0.32 if somn else 0.22), fin_i, m, (0.24 - j * 0.02) if somn else (0.36 - j * 0.03),
                       -0.3 + j * 0.12, lungime=8.0 if somn else 7.0)
        if pad_i:
            self.scrie(t, pad_i, ton + 12 + self.scara_mod[2], 0.12, 0.3, lungime=7.5 if somn else 5.5, atac=0.8)
        fraze_sec.append(round(t + 6, 2))
        return fraze_sec


def pauza_maxima(note):
    """Cea mai lungă distanță între două note consecutive (secunde): verificarea de „note rare”."""
    t = sorted(n[0] for n in note)
    return max((b - a for a, b in zip(t, t[1:])), default=0.0)


# ----------------------------------------------------------------------------------------------
# Sunetul: mix, sală, mastering
# ----------------------------------------------------------------------------------------------
NIVEL = {"clopotei": 0.6, "marimba": 0.85, "pad_cald": 0.9, "guzheng": 0.95, "flaut_bambus": 0.85, "erhu": 0.95,
         "xiao": 1.1, "handpan": 1.0, "nai": 0.85, "didgeridoo": 0.8, "bol": 0.7, "clopotei_vant": 0.45}   # cât de tare sună fiecare instrument nou în mix


def randeaza(note, total):
    L = np.zeros((int((total + 10) * SR), 2), np.float32)
    for t, instr, midi, vel, pan, lung, atac, *rest in note:
        expr = rest[0] if rest else None
        if instr == "pian":
            nume, ref = strat_pian(vel)
            a = nota(nume, midi, lung, atac) * (vel / ref) * 0.5
        elif expr or instr in ("erhu", "xiao", "flaut_bambus", "nai"):     # stingere lentă, cu sau fără alunecare
            a = nota_expresiva(instr, midi, lung, atac, **(expr or {})) * vel * 0.6 * NIVEL.get(instr, 1.0)
        elif CIUPITE_VII[0] and instr in CIUPITE:
            a = ciupita_vie(instr, midi, vel, t, lung, atac) * vel * 0.75 * NIVEL.get(instr, 1.0)
        else:
            a = nota(instr, midi, lung, atac) * vel * (0.6 if instr in SUSTINUTE else 0.75) * NIVEL.get(instr, 1.0)
        i = int(t * SR)
        n = min(len(a), len(L) - i)
        if n > 0:
            L[i:i + n, 0] += a[:n, 0] * (1 - pan * 0.6)
            L[i:i + n, 1] += a[:n, 1] * (1 + pan * 0.6)
    return L


def ton_pur(total, start, sfarsit, f, nivel=0.012):
    """Tonul pur al modului terapeutic (ex. 528 Hz): sinus foarte încet, cu o respirație lentă, intrând și ieșind lin."""
    n = int(total * SR)
    y = np.zeros((n, 2), np.float32)
    i0, i1 = int(start * SR), min(n, int(sfarsit * SR))
    t = np.arange(i1 - i0) / SR
    s = np.sin(2 * np.pi * f * t) * (1 + 0.25 * np.sin(2 * np.pi * 0.05 * t)) * nivel
    rampa = np.minimum(1, np.minimum(t / 8, (t[-1] - t) / 8)) if len(t) else t
    y[i0:i1] = (s * rampa).astype(np.float32)[:, None]
    return y


def sala(x, seed, cat, stingere=0.55):
    """Reverb: răspuns la impuls sintetic, cu 18 ms pre-întârziere. `stingere`: cât de lungă e coada (secunde)."""
    rlen = int(max(2.6, stingere * 5) * SR)
    rr = np.random.default_rng(seed)
    env = np.exp(-np.arange(rlen) / (stingere * SR)).astype(np.float32)
    pre = int(0.018 * SR)
    nfft = 1 << int(np.ceil(np.log2(len(x) + rlen + pre)))
    comun = rr.standard_normal(rlen).astype(np.float32)
    canale = []
    for c in range(2):   # 65% sală comună + 35% diferită pe fiecare parte: larg, dar fără să „fugă” sunetul din centru
        zg = 0.65 * comun + 0.35 * rr.standard_normal(rlen).astype(np.float32)
        ir = np.convolve(zg * env, np.ones(16) / 16, mode="same")
        ir = np.concatenate([np.zeros(pre, np.float32), ir])
        ir /= np.sqrt((ir ** 2).sum())
        ud = np.fft.irfft(np.fft.rfft(x[:, c], nfft) * np.fft.rfft(ir, nfft), nfft)[: len(x)]
        canale.append(((1 - cat * 0.4) * x[:, c] + cat * 1.1 * ud).astype(np.float32))
    return np.stack(canale, 1)


def masoara_lufs(cale):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(cale), "-af", "loudnorm=print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr, re.S)
    return json.loads(m.group(0)) if m else None


def master(y, out, r):
    """Mastering în două treceri: întâi măsurăm, apoi egalizăm liniar (volumul nu mai „respiră”)."""
    tmp = Path(str(out) + ".tmp.wav")
    cald = f"equalizer=f=300:t=q:w=0.9:g={r['corp_cald_db']:g}," if r.get("corp_cald_db") else ""
    filtre = (f"highpass=f=32,{cald}treble=g={r['stralucire_db']}:f=9000:t=s,lowpass=f={int(r['taiere_sus_hz'])},"
              "afade=t=in:d=2,areverse,afade=t=in:d=4,areverse")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-af", filtre, "-c:a", "pcm_f32le", str(tmp)], input=y.tobytes(), check=True)
    m = masoara_lufs(tmp)
    if m:
        ln = (f"loudnorm=I={r['lufs']}:TP={r['varf_db']}:LRA=11:linear=true:measured_I={m['input_i']}:"
              f"measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
              f"offset={m['target_offset']}")
    else:
        ln = f"loudnorm=I={r['lufs']}:TP={r['varf_db']}:LRA=11"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-af", ln, "-ar", "48000", "-c:a", "pcm_s16le", str(out)],
                   check=True)
    tmp.unlink(missing_ok=True)


def acordaj_pentru(p, frecventa):
    """Pentru „432 Hz”: tot sunetul acordat cu La = 432 Hz. Pentru alte frecvențe (ex. 528): tonica piesei devine
    exact acea frecvență (cu octava ei) și sub muzică sună un ton pur foarte încet. Întoarce (tonica, raport)."""
    if not frecventa:
        return p["tonica"], 1.0
    if int(frecventa) == 432:
        return p["tonica"], 432 / 440
    midi = 69 + 12 * math.log2(frecventa / 440)
    clasa = round(midi) % 12
    tonica = min((x for x in range(53, 65) if x % 12 == clasa), key=lambda x: abs(x - p["tonica"]))
    return tonica, frecventa / (440 * 2 ** ((round(midi) - 69) / 12))


def compune(out, seed, secunde=360, stil="calm", frecventa=None, **forta):
    """Scrie o piesă WAV de ~`secunde`. Întoarce ce a ales (pentru raport, credite și tăiat bucăți).
    stil: "calm" (implicit), "somn" (foarte lin, încet, pentru adormit), "terapeutic" (ambient, cu fundal continuu)
    sau "zen" (pentatonic, guzheng, flaut de bambus, xiao, erhu).
    frecventa: în modul terapeutic, 432 (acordaj La = 432 Hz) sau 528, 396… (tonica pe acea frecvență + ton pur)."""
    r = reguli(stil)
    p = {**parametri(seed, r, stil), **forta}
    if frecventa and stil != "terapeutic":
        raise ValueError("frecventa merge doar cu stil='terapeutic'")
    if frecventa and int(frecventa) not in FRECVENTE:
        raise ValueError(f"frecvență necunoscută: {frecventa} (sunt: {', '.join(map(str, FRECVENTE))})")
    p["tonica"], raport_acordaj = acordaj_pentru(p, frecventa)
    if frecventa and int(frecventa) != 432:
        p["frecventa"] = int(frecventa)
    p["acordaj"] = round(raport_acordaj, 5)
    rnd = random.Random(seed * 7919 + 1)
    c = Compozitor(p, rnd)
    fraze = c.compune(secunde)
    pmax = pauza_maxima(c.note)
    if pmax > r["pauza_max_sec"]:
        raise RuntimeError(f"partitura are o pauză de {pmax:.1f} s (limita e {r['pauza_max_sec']} s)")
    total = max(n[0] for n in c.note) + 12
    ACORDAJ[0] = raport_acordaj
    CIUPITE_VII[0] = bool(r.get("ciupite_vii"))
    try:
        uscat = randeaza(c.note, total)
    finally:
        ACORDAJ[0] = 1.0
        CIUPITE_VII[0] = False
    for a, b, f, *nivel in c.tonuri:
        uscat[: int((total + 10) * SR)] += ton_pur(total + 10, a, b, f, *nivel)[: len(uscat)]
    y = sala(uscat, seed, r["reverb"], r["sala_sec"])
    y /= max(1e-6, float(np.abs(y).max())) / 0.8
    sunet = np.nonzero(np.abs(y).max(1) > 0.004)[0]          # fără coadă tăcută la final
    if len(sunet):
        y = y[: min(len(y), int(sunet[-1]) + int(1.0 * SR))]
    master(y, out, r)
    folosite = {n[1] for n in c.note}
    pal = c.palete[p["paleta"]]
    instrumente = list(dict.fromkeys([i for i in pal if i] + [i for i in ("harpa", "clopotei", "pian", "pad_cald") if i in folosite]))
    return {**p, "fisier": Path(out).name, "secunde": round(len(y) / SR),
            "tonalitate": f"{NOTE_NUME[p['tonica'] % 12]} {p['mod']}" + (" (pentatonic)" if stil == "zen" else
                                                                       " (handpan)" if stil == "handpan" else ""),
            "instrumente": instrumente,
            "note": len(c.note), "note_pe_secunda": round(len(c.note) / max(1, total), 2),
            "pauza_max_sec": round(pmax, 2), "fraze_sec": fraze}


def bucata_pentru_clip(info, secunde):
    """Unde să tai o piesă ca să încapă în `secunde` și să se termine pe un final de frază, nu în mijlocul notei.
    Întoarce (start, sfarsit) în secunde. (Idee preluată din „music slice picker” al proiectului Luna.)"""
    fraze = [0.0] + list(info.get("fraze_sec", []))
    best = (0.0, min(secunde, info.get("secunde", secunde)))
    scor = 1e9
    for a in fraze:
        for b in fraze:
            if b <= a:
                continue
            d = abs((b - a) - secunde)
            if d < scor:
                scor, best = d, (a, b)
    return best


def plan_piese(tema, n, stil="calm"):
    """n seed-uri pentru o temă, cu tonalități, moduri și palete diferite între piese vecine
    (cât permit regulile: cu un singur mod sau o singură paletă, regula aceea nu se mai cere)."""
    baza = int(hashlib.sha256(tema.encode()).hexdigest()[:8], 16)
    r = reguli(stil)
    mai_multe_moduri = len(set(r["moduri"])) > 1
    mai_multe_palete = len(PALETE_STIL[stil]) - len(set(r["palete_interzise"])) > 1
    ales, s, respinse = [], baza, 0
    while len(ales) < n:
        s += 1
        p = parametri(s, r, stil)
        if ales and respinse < 400:                       # după 400 de încercări acceptăm ce iese, ca să nu se blocheze
            q = parametri(ales[-1], r, stil)
            vechi = [parametri(x, r, stil) for x in ales]       # nicio combinație tonalitate + instrumente repetată
            if (p["tonica"] == q["tonica"] or (mai_multe_palete and p["paleta"] == q["paleta"])
                    or (mai_multe_moduri and p["mod"] == q["mod"])
                    or (len(ales) < 12 and any((v["tonica"], v["paleta"]) == (p["tonica"], p["paleta"]) or
                                               (v["tonica"] % 12, v["mod"]) == (p["tonica"] % 12, p["mod"]) for v in vechi))):
                respinse += 1
                continue
        ales.append(s)
        respinse = 0
    return ales


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", nargs="?")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--secunde", type=int, default=360)
    ap.add_argument("--plan", help="tema: compune --n piese diferite în --dir")
    ap.add_argument("--n", type=int, default=8)
    ap.add_argument("--dir", default=".")
    ap.add_argument("--stil", choices=STILURI, default="calm",
                    help="calm (implicit), somn (foarte lin, pentru adormit), terapeutic (ambient, fundal continuu), "
                         "zen (guzheng, flaut de bambus, erhu, pentatonic), handpan sau noapte (pad eteric, dronă "
                         "joasă, clopoței ca stelele; pentru cer înstelat, aurora, lună)")
    ap.add_argument("--frecventa", type=int, choices=FRECVENTE, help="doar cu --stil terapeutic: 432 = acordaj, altele = ton")
    a = ap.parse_args()
    if a.plan:
        d = Path(a.dir)
        d.mkdir(parents=True, exist_ok=True)
        for i, s in enumerate(plan_piese(a.plan, a.n, a.stil)):
            print(json.dumps(compune(d / f"piesa_{i:02d}.wav", s, a.secunde, a.stil, a.frecventa), ensure_ascii=False))
    else:
        print(json.dumps(compune(a.out or "piesa.wav", a.seed, a.secunde, a.stil, a.frecventa), ensure_ascii=False))


if __name__ == "__main__":
    main()
