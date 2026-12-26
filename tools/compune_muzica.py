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

  python3 tools/compune_muzica.py out.wav --seed 7 --secunde 360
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
    "stralucire_db": 1.5,                  # puțină strălucire peste 9 kHz
    "moduri": ["major", "major", "lidian", "mixolidian", "minor", "doric"],
    "palete_interzise": [],                # numere de palete pe care nu le vrei (vezi PALETE)
}

MODURI = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "doric": [0, 2, 3, 5, 7, 9, 10],
          "lidian": [0, 2, 4, 6, 7, 9, 11], "mixolidian": [0, 2, 4, 5, 7, 9, 10]}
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
# arpegii de 8 optimi: indici în vocea acompaniamentului [bas, cvintă, rădăcină+8, terță+8, cvintă+8, rădăcină+16]
ARPEGII = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 2, 3, 2, 1, 2], [0, 1, 2, 1, 3, 1, 2, 1], [0, 2, 3, 4, 3, 2, 3, 2],
           [0, 1, 3, 2, 4, 2, 3, 1], [0, 2, 4, 2, 5, 2, 4, 2]]
# ritmuri pe o măsură, în optimi (suma = 8); ultimul e pentru capăt de frază
RITMURI = [[2, 2, 2, 2], [2, 1, 1, 2, 2], [3, 1, 2, 2], [2, 2, 4], [1, 1, 2, 2, 2], [2, 2, 2, 1, 1],
           [4, 2, 2], [3, 1, 4], [2, 1, 1, 4], [1, 1, 1, 1, 2, 2]]
CADENTE = [[4, 4], [6, 2], [2, 6], [8]]
SUSTINUTE = {"vioara", "violoncel", "contrabas", "flaut", "corn", "corzi"}
NOTE_NUME = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
_cache = {}


def reguli():
    """Regulile din muzica/robot-muzician.json, verificate: o valoare greșită devine cea implicită (cu mesaj)."""
    r = dict(REGULI_IMPLICITE)
    if not REGULI_FISIER.exists():
        return r
    try:
        brut = json.loads(REGULI_FISIER.read_text())
    except (ValueError, OSError) as e:
        print(f"robot-muzician.json nu se poate citi ({e}); folosesc regulile implicite")
        return r
    if not isinstance(brut, dict):
        print("robot-muzician.json trebuie să fie un obiect {…}; folosesc regulile implicite")
        return r
    numere = {"bpm_min": (40, 140), "bpm_max": (40, 140), "pauza_max_sec": (0.3, 5), "lufs": (-30, -10),
              "varf_db": (-6, 0), "reverb": (0, 1), "stralucire_db": (0, 6)}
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
        r["bpm_min"], r["bpm_max"] = REGULI_IMPLICITE["bpm_min"], REGULI_IMPLICITE["bpm_max"]
    moduri = brut.get("moduri", r["moduri"])
    moduri = [m for m in moduri if isinstance(m, str) and m in MODURI] if isinstance(moduri, list) else []
    if not moduri:
        print(f"robot-muzician.json: „moduri” trebuie să fie o listă din {list(MODURI)}; folosesc cele implicite")
    r["moduri"] = moduri or list(REGULI_IMPLICITE["moduri"])
    interzise = brut.get("palete_interzise", [])
    r["palete_interzise"] = [i for i in interzise if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < len(PALETE)] \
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


def nota(nume, midi, lungime=None, atac=0.0):
    """Sunetul notei (cel mai apropiat sample, transpus), stereo. `lungime`: unde se ridică pedala."""
    d = instrument(nume)
    k = min(d, key=lambda n: abs(n - midi) + (0.1 if n < midi else 0))
    x, r = d[k], 2 ** ((midi - k) / 12)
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


# ----------------------------------------------------------------------------------------------
# Compunerea (partitura)
# ----------------------------------------------------------------------------------------------
def parametri(seed, r=None):
    r = r or reguli()
    rnd = random.Random(seed)
    palete = [i for i in range(len(PALETE)) if i not in r["palete_interzise"]] or list(range(len(PALETE)))
    return {"seed": seed, "tonica": rnd.randrange(53, 65), "mod": rnd.choice(r["moduri"]),
            "bpm": rnd.randrange(r["bpm_min"], r["bpm_max"] + 1), "paleta": rnd.choice(palete),
            "arpegiu": rnd.randrange(len(ARPEGII)), "progA": rnd.randrange(len(PROGRESII)),
            "progB": rnd.randrange(len(PROGRESII)), "progC": rnd.randrange(len(PROGRESII))}


class Compozitor:
    def __init__(self, p, rnd):
        self.p, self.rnd = p, rnd
        self.scara_mod = MODURI[p["mod"]]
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
        ritm = [rnd.choice(RITMURI) for _ in range(3)] + [rnd.choice(CADENTE)]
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
                out.append((b * 8 + o, du, nou, 1.0 if (b == 2 and j == 0) else 0.0))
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

    def scrie(self, t, instr, midi, vel, pan, lungime=None, atac=0.0):
        self.note.append((max(0.0, t), instr, int(midi), float(vel), float(pan), lungime, atac))

    def compune(self, secunde):
        p, rnd = self.p, self.rnd
        mel_i, acomp_i, bas_i, pad_i, c_i = PALETE[p["paleta"]]
        optime = 30.0 / p["bpm"]
        masura = 8 * optime
        reg = {"pian": (62, 84), "flaut": (65, 88), "vioara": (64, 86), "harpa": (57, 81), "chitara": (55, 76),
               "violoncel": (48, 69), "corn": (50, 70)}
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
            masura_acomp(t, prog["A"][b % 4], 2, 0.22, masura + 0.35)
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
            for b in range(masuri_parte):
                t0 = t + b * masura
                ultima = nr == len(parti) - 1 and b >= masuri_parte - 2
                pedala = masura * (1.15 if ultima else 1.0) + 0.35
                dens = 1 if cheie == "C" and b % 2 else 2
                masura_acomp(t0, grade[b], dens, v_acc * (0.85 if ultima else 1), pedala)
                if bas_i and cheie != "A" or (bas_i and parte == "A3"):
                    self.scrie(t0, bas_i, self.acord(grade[b])[0] - 24 if self.acord(grade[b])[0] - 24 >= 36
                               else self.acord(grade[b])[0] - 12, 0.3, 0.0, lungime=masura * 1.02, atac=0.12)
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
        for j, m in enumerate([ton, ton + 7, ton + 12, ton + 12 + self.scara_mod[2], ton + 19, ton + 24]):
            self.scrie(t + j * 0.22, "pian", m, 0.36 - j * 0.03, -0.3 + j * 0.12, lungime=7.0)
        if pad_i:
            self.scrie(t, pad_i, ton + 12 + self.scara_mod[2], 0.12, 0.3, lungime=5.5, atac=0.8)
        fraze_sec.append(round(t + 6, 2))
        return fraze_sec


def pauza_maxima(note):
    """Cea mai lungă distanță între două note consecutive (secunde): verificarea de „note rare”."""
    t = sorted(n[0] for n in note)
    return max((b - a for a, b in zip(t, t[1:])), default=0.0)


# ----------------------------------------------------------------------------------------------
# Sunetul: mix, sală, mastering
# ----------------------------------------------------------------------------------------------
def randeaza(note, total):
    L = np.zeros((int((total + 10) * SR), 2), np.float32)
    for t, instr, midi, vel, pan, lung, atac in note:
        if instr == "pian":
            nume, ref = strat_pian(vel)
            a = nota(nume, midi, lung, atac) * (vel / ref) * 0.5
        else:
            a = nota(instr, midi, lung, atac) * vel * (0.6 if instr in SUSTINUTE else 0.75)
        i = int(t * SR)
        n = min(len(a), len(L) - i)
        if n > 0:
            L[i:i + n, 0] += a[:n, 0] * (1 - pan * 0.6)
            L[i:i + n, 1] += a[:n, 1] * (1 + pan * 0.6)
    return L


def sala(x, seed, cat):
    """Reverb: răspuns la impuls sintetic, cu 18 ms pre-întârziere."""
    rlen = int(2.6 * SR)
    rr = np.random.default_rng(seed)
    env = np.exp(-np.arange(rlen) / (0.55 * SR)).astype(np.float32)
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
    filtre = (f"highpass=f=32,treble=g={r['stralucire_db']}:f=9000:t=s,lowpass=f=17500,"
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


def compune(out, seed, secunde=360, **forta):
    """Scrie o piesă WAV de ~`secunde`. Întoarce ce a ales (pentru raport, credite și tăiat bucăți)."""
    r = reguli()
    p = {**parametri(seed, r), **forta}
    rnd = random.Random(seed * 7919 + 1)
    c = Compozitor(p, rnd)
    fraze = c.compune(secunde)
    pmax = pauza_maxima(c.note)
    if pmax > r["pauza_max_sec"]:
        raise RuntimeError(f"partitura are o pauză de {pmax:.1f} s (limita e {r['pauza_max_sec']} s)")
    total = max(n[0] for n in c.note) + 8
    y = sala(randeaza(c.note, total), seed, r["reverb"])
    y /= max(1e-6, float(np.abs(y).max())) / 0.8
    sunet = np.nonzero(np.abs(y).max(1) > 0.004)[0]          # fără coadă tăcută la final
    if len(sunet):
        y = y[: min(len(y), int(sunet[-1]) + int(1.0 * SR))]
    master(y, out, r)
    pal = PALETE[p["paleta"]]
    instrumente = list(dict.fromkeys([i for i in pal if i] + (["harpa"] if any(n[1] == "harpa" for n in c.note) else [])))
    return {**p, "fisier": Path(out).name, "secunde": round(len(y) / SR),
            "tonalitate": f"{NOTE_NUME[p['tonica'] % 12]} {p['mod']}", "instrumente": instrumente,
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


def plan_piese(tema, n):
    """n seed-uri pentru o temă, cu tonalități, moduri și palete diferite între piese vecine
    (cât permit regulile: cu un singur mod sau o singură paletă, regula aceea nu se mai cere)."""
    baza = int(hashlib.sha256(tema.encode()).hexdigest()[:8], 16)
    r = reguli()
    mai_multe_moduri = len(set(r["moduri"])) > 1
    mai_multe_palete = len(PALETE) - len(set(r["palete_interzise"])) > 1
    ales, s, respinse = [], baza, 0
    while len(ales) < n:
        s += 1
        p = parametri(s, r)
        if ales and respinse < 400:                       # după 400 de încercări acceptăm ce iese, ca să nu se blocheze
            q = parametri(ales[-1], r)
            vechi = [parametri(x, r) for x in ales]       # nicio combinație tonalitate + instrumente repetată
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
