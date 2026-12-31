#!/usr/bin/env python3
"""Urechea „ca omul”: ascultă o piesă cum o aude un om (nu doar „are note? are liniște?”), îi dă o notă
și spune ce trebuie schimbat. Apoi, în buclă închisă, repară ce se poate repara și ascultă din nou.

Ideea vine din schemele „ascultă → analizează → răspunde → măsoară iar” (closed loop) trimise de Igor.
Fără EEG și fără aparate: totul se măsoară pe sunet, cu modele simple ale urechii (psihoacustică):

  - salturi:     tăria pe termen scurt (ferestre de 3 s, ca EBU R128) nu are voie să sară brusc; un salt
                 mare trezește omul din somn sau îl sperie.
  - pocnituri:   lovituri scurte (10 ms) mult peste ce e în jur (clic, tobă prea tare, notă „înfiptă”).
  - stralucire:  câtă energie e peste 4 kHz față de tot sunetul; prea mult = sunet ascuțit, obositor.
  - asprime:     disonanța senzorială (Plomp–Levelt / Sethares): perechi de tonuri prea apropiate „se freacă”.
  - monotonie:   cât de puțin se schimbă armonia (croma) în timp; prea puțin = plictisitor, „pe loc”.
  - repetitie:   bucăți de 8 s care se repetă aproape identic de prea multe ori.
  - natura:      (dacă dai și sunetul de natură) valurile/ploaia nu au voie să acopere melodia în banda
                 în care auzim cel mai bine (1–4 kHz).

Fiecare problemă vine cu o reparare: „egalizare” (îndulcește înaltele), „comprimare” (netezește salturile
și pocniturile), „natura_mai_incet”, sau „compune_din_nou” (asprime, monotonie, repetiție: doar compozitorul
le poate repara, cu alt seed).

  python3 tools/urechea_om.py piesa.wav                          # nota + problemele + sfaturile (JSON)
  python3 tools/urechea_om.py piesa.wav --stil somn --natura valuri.wav
  python3 tools/urechea_om.py piesa.wav --repara bun.wav          # buclă: repară și ascultă din nou (max 3)
  python3 tools/urechea_om.py --test

Părerea lui Igor reglează urechea: 👍/👎 pe o mostră (pagina muzica/pareri.html → issue „Părere muzică: …”)
se scrie în muzica/pareri-urechea/NR.json, iar limitele de mai jos se mută puțin după ea (cel mult 10% pe părere):
o piesă care nu-i place, dar a trecut, strânge limita de care era cea mai aproape; o piesă care îi place, dar a
picat, lărgește limitele la care a picat.

  python3 tools/urechea_om.py --parere muzica/pareri/robot_1.mp3 --imi-place nu --stil calm
  python3 tools/urechea_om.py --arata-reglaje
"""
import argparse
import copy
import datetime
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 22050
# limitele pe stil (somn = cel mai sensibil: orice salt îl trezește pe om). Reglate pe piesele robotului
# muzician din 26 dec 2026: acolo salturile sunt 2–7 dB, înaltele −20…−72 dB, asprimea 0,017–0,034 (un ciorchine de semitonuri dă ~0,14).
LIMITE_OM = {
    "calm":       {"salt_db": 8.0, "pocnituri_pe_min": 2.0, "stralucire_db": -22.0, "asprime": 0.07,
                   "monotonie": 0.015, "repetitie": 0.45, "natura_db": 4.0, "nota_min": 70,
                   "stereo_min": 0.1, "lufs": (-21.0, -15.0), "tempo": (50, 110)},
    "somn":       {"salt_db": 6.0, "pocnituri_pe_min": 0.5, "stralucire_db": -28.0, "asprime": 0.07,
                   "monotonie": 0.010, "repetitie": 0.55, "natura_db": 5.0, "nota_min": 70,
                   "stereo_min": 0.1, "lufs": (-25.0, -18.0), "tempo": (40, 72)},
    "terapeutic": {"salt_db": 7.0, "pocnituri_pe_min": 1.0, "stralucire_db": -18.0, "asprime": 0.07,
                   "monotonie": 0.006, "repetitie": 0.65, "natura_db": 3.0, "nota_min": 70,
                   "stereo_min": 0.1, "lufs": (-24.0, -16.0), "tempo": (0, 999)},
    # noapte (cer înstelat): ca terapeutic, dar clopoțeii sus sunt doriți (strălucire mai largă)
    "noapte":     {"salt_db": 7.0, "pocnituri_pe_min": 1.5, "stralucire_db": -16.0, "asprime": 0.07,
                   "monotonie": 0.006, "repetitie": 0.65, "natura_db": 3.0, "nota_min": 70,
                   "stereo_min": 0.1, "lufs": (-24.0, -16.0), "tempo": (0, 999)},
}
# cât scade nota fiecare problemă (dintr-o sută)
PENALIZARE = {"salturi": 15, "pocnituri": 15, "stralucire": 10, "asprime": 20, "monotonie": 10, "repetitie": 10,
              "natura": 15, "stereo": 10, "tarie": 5}
REPARARE = {"salturi": "comprimare", "pocnituri": "comprimare", "stralucire": "egalizare",
            "asprime": "compune_din_nou", "monotonie": "compune_din_nou", "repetitie": "compune_din_nou",
            "natura": "natura_mai_incet", "stereo": "ingusteaza_stereo", "tarie": "tarie_potrivita"}
DE_MIXAJ = ("egalizare", "comprimare", "ingusteaza_stereo", "tarie_potrivita")   # se repară fără compozitor
NOTE = ["Do", "Do#", "Re", "Mib", "Mi", "Fa", "Fa#", "Sol", "Lab", "La", "Sib", "Si"]
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])   # Krumhansl–Kessler
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
LUNG_S = 600                          # peste 10 minute (clipuri de 1–3 ore): 12 bucăți de 20 s, răspândite peste tot

# reglarea după părerile lui Igor: în ce parte e „bine” și cât de mult se poate muta limita
LIMITE_BAZA = copy.deepcopy(LIMITE_OM)
DOSAR_PARERI = Path(__file__).resolve().parent.parent / "muzica" / "pareri-urechea"   # câte un NR.json pe părere
MASURA_LIMITA = {"salturi": "salt_db", "pocnituri": "pocnituri_pe_min", "stralucire": "stralucire_db",
                 "asprime": "asprime", "monotonie": "monotonie", "repetitie": "repetitie", "stereo": "stereo_min"}
SUB = {"salt_db", "pocnituri_pe_min", "stralucire_db", "asprime", "repetitie"}   # bine = sub limită (monotonie, stereo: peste)
SCARA = {"salt_db": 8.0, "pocnituri_pe_min": 2.0, "stralucire_db": 10.0, "asprime": 0.07, "monotonie": 0.015,
         "repetitie": 0.5, "stereo_min": 0.3}
MUTARE_MAX = 0.35                    # cât se poate muta o limită față de cea de bază, din scară
PAS_MAX = 0.10                       # cât o mută o singură părere, din scară
PODEA = {"salt_db": 3.0, "pocnituri_pe_min": 0.25, "stralucire_db": -40.0, "asprime": 0.03,   # sub atât n-are sens
         "repetitie": 0.15, "monotonie": 0.05, "stereo_min": 0.5}                            # (monotonie, stereo: peste)


def _pica(cheie, val, lim):
    return val > lim if cheie in SUB else val < lim


NUME_LIMITE = {"salt_db": "salturi de tărie (dB)", "pocnituri_pe_min": "lovituri pe minut",
               "stralucire_db": "înalte (dB)", "asprime": "asprime", "monotonie": "schimbarea armoniei",
               "repetitie": "repetiție", "stereo_min": "stereo (corelație minimă)"}


def _ideal_jos(k, baza):
    """Cât de jos (sau, pentru monotonie și stereo, cât de sus) are voie să ajungă o limită: cel mult 35% din scară
    față de cea de bază și niciodată sub ce e fizic cu sens (0 pocnituri nu e o limită)."""
    d = MUTARE_MAX * SCARA[k]
    return (max(baza[k] - d, PODEA[k]) if k in SUB else min(baza[k] + d, PODEA[k]))


def regleaza(pareri, baza=None):
    """Limitele după părerile lui Igor, luate pe rând (aceleași păreri dau mereu aceleași limite).
    👎 la o piesă care trecea: limita de care era cea mai aproape se strânge spre ea, dacă o poate prinde.
    👍 la o piesă care pica: limitele la care pica se lărgesc spre ea.
    O părere mută o limită cu cel mult 10% din scară (un clic greșit nu schimbă fabrica dintr-odată), iar nicio
    limită nu pleacă mai mult de 35% din scară față de cea de bază sau dincolo de ce are sens (PODEA)."""
    B0 = baza or LIMITE_BAZA
    lim = copy.deepcopy(B0)
    for p in pareri:
        stil, m = p.get("stil"), p.get("masuratori", {})
        if stil not in lim or not isinstance(m, dict):
            continue
        L, B = lim[stil], B0[stil]
        try:
            vals = {MASURA_LIMITA[k]: float(v) for k, v in m.items() if k in MASURA_LIMITA and v is not None}
        except (TypeError, ValueError):
            continue
        pica = [k for k, v in vals.items() if _pica(k, v, L[k])]

        def muta(k, tinta):
            pas = PAS_MAX * SCARA[k]
            nou = min(L[k] + pas, max(L[k] - pas, tinta))
            d = MUTARE_MAX * SCARA[k]
            nou = min(B[k] + d, max(B[k] - d, nou))
            nou = max(nou, PODEA[k]) if k in SUB else min(nou, PODEA[k])
            L[k] = round(nou, 4)

        if not p.get("imi_place") and not pica and vals:
            # doar măsurile pe care limita le poate prinde fără să treacă de marginea permisă
            prinde = {k: v for k, v in vals.items()
                      if (v - 0.02 * SCARA[k] >= _ideal_jos(k, B) if k in SUB else v + 0.02 * SCARA[k] <= _ideal_jos(k, B))}
            if prinde:
                marja = {k: ((L[k] - v) if k in SUB else (v - L[k])) / SCARA[k] for k, v in prinde.items()}
                k = min(marja, key=marja.get)
                muta(k, prinde[k] - 0.02 * SCARA[k] if k in SUB else prinde[k] + 0.02 * SCARA[k])
        elif p.get("imi_place") and pica:
            for k in pica:
                muta(k, vals[k] + 0.02 * SCARA[k] if k in SUB else vals[k] - 0.02 * SCARA[k])
    return lim


def citeste_pareri(dosar=None):
    """Toate părerile, câte un fișier pe părere (NR.json, NR = numărul issue-ului), în ordinea numerelor:
    două clicuri apropiate nu se calcă pe același fișier."""
    d = Path(dosar or DOSAR_PARERI)
    if not d.is_dir():
        return []
    rez = []
    for f in sorted(d.glob("*.json"), key=lambda f: (int(f.stem) if f.stem.isdigit() else 10 ** 12, f.name)):
        try:
            x = json.loads(f.read_text())
        except ValueError as e:                    # un fișier stricat se sare, dar se spune
            print(f"{f.name} nu se poate citi ({e}); îl sar", file=sys.stderr)
            continue
        if isinstance(x, dict):
            rez.append(x)
    return rez


LIMITE_OM.update(regleaza(citeste_pareri()))


def ce_s_a_schimbat(lim=None):
    """Rânduri pe înțeles: ce limită s-a mutat față de cea de bază."""
    lim = lim or LIMITE_OM
    nume = NUME_LIMITE
    r = []
    for stil in LIMITE_BAZA:
        for k in SCARA:
            if lim[stil][k] != LIMITE_BAZA[stil][k]:
                r.append(f"{stil}: {nume[k]} {LIMITE_BAZA[stil][k]:g} → {lim[stil][k]:g}")
    return r


DOSAR_MOSTRE = Path(__file__).resolve().parent.parent / "muzica" / "pareri"


def parere_din_titlu(titlu, dosar=None):
    """Titlul issue-ului de la pagina muzica/pareri.html: „Părere muzică: 👍 somn_1.mp3” (sau 👎).
    Fișierul trebuie să fie în lista mostrelor; stilul vine din listă, nu din titlu.
    Întoarce (calea, îmi place?, stilul) sau ridică ValueError cu motivul."""
    m = re.match(r"^\s*Părere muzică\s*:\s*(👍|👎)\s*([a-z0-9_]{1,60}\.mp3)\s*$", titlu or "")
    if not m:
        raise ValueError("titlul trebuie să fie „Părere muzică: 👍 nume.mp3” sau „Părere muzică: 👎 nume.mp3”")
    dosar = Path(dosar or DOSAR_MOSTRE)
    lista = json.loads((dosar / "lista.json").read_text())
    mostra = next((x for x in lista if x.get("fisier") == m.group(2)), None)
    if not mostra or not (dosar / m.group(2)).is_file():
        raise ValueError(f"mostra {m.group(2)} nu e în muzica/pareri/lista.json")
    return dosar / m.group(2), m.group(1) == "👍", mostra.get("stil", "calm")


def adauga_parere(cale, imi_place, stil="calm", dosar=None, nume=None):
    """Măsoară mostra, scrie părerea în muzica/pareri-urechea/NUME.json și întoarce limitele noi + ce s-a mutat."""
    if stil not in LIMITE_BAZA:
        raise ValueError(f"stil necunoscut: {stil}")
    nume = str(nume or datetime.datetime.now().strftime("%Y%m%d%H%M%S"))
    if not re.fullmatch(r"[0-9]{1,14}", nume):
        raise ValueError("numele părerii trebuie să fie un număr (al issue-ului)")
    d = Path(dosar or DOSAR_PARERI)
    inainte = regleaza(citeste_pareri(d))
    LIMITE_OM.update(copy.deepcopy(inainte))
    v = asculta(cale, stil)
    parere = {"fisier": Path(cale).name, "stil": stil, "imi_place": bool(imi_place), "nota_atunci": v["nota"],
              "masuratori": {k: v["masuratori"][k] for k in MASURA_LIMITA if k in v["masuratori"]},
              "data": datetime.date.today().isoformat()}
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{nume}.json").write_text(json.dumps(parere, ensure_ascii=False, indent=1) + "\n")
    pareri = citeste_pareri(d)
    lim = regleaza(pareri)
    LIMITE_OM.update(lim)
    mutate = [k for k in SCARA if lim[stil][k] != inainte[stil][k]]
    if mutate:
        acum = "Părerea a mutat: " + ", ".join(f"{NUME_LIMITE[k]} {inainte[stil][k]:g} → {lim[stil][k]:g}" for k in mutate) + "."
    elif imi_place and v["ok"]:
        acum = "Părerea se potrivea deja cu urechea: piesa trecea." + (
            " Ce găsise (" + "; ".join(p["text"] for p in v["probleme"]) + ") repară singură." if v["probleme"] else "")
    elif not imi_place and v["probleme"]:
        acum = ("Urechea găsise deja ce nu e bine și repară singură: " + "; ".join(p["text"] for p in v["probleme"]) +
                ". Nicio limită nu s-a mutat.")
    elif not imi_place:
        acum = ("Toate măsurile piesei sunt deja aproape de ideal, deci nicio limită nu o poate prinde fără să strice "
                "alte piese. Poate nu-ți place melodia sau instrumentele: asta se schimbă în compozitor, nu în ureche.")
    else:
        acum = "Limitele erau deja la marginea permisă; nu le mai lărgesc."
    return {"verdict_urechii": v, "limite": lim, "schimbari": ce_s_a_schimbat(lim), "pareri": len(pareri),
            "acum": acum}


def _f(cale):
    """Calea pentru ffmpeg: absolută, cu „file:”, ca un nume care începe cu „-” să nu fie luat drept opțiune."""
    return "file:" + str(Path(cale).resolve())


def durata(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", _f(cale)],
                       capture_output=True, text=True, timeout=60)
    try:
        return float(r.stdout.strip())
    except ValueError:
        raise ValueError(f"nu pot citi durata lui {Path(cale).name}: {r.stderr.strip()[:200]}")


def _decodeaza(cale, sr, canale, start=None, secunde=None):
    cmd = ["ffmpeg", "-v", "error", "-nostdin"] + (["-ss", f"{start:.2f}"] if start is not None else [])
    cmd += ["-i", _f(cale)] + (["-t", str(secunde)] if secunde else [])
    raw = subprocess.run(cmd + ["-f", "f32le", "-ac", str(canale), "-ar", str(sr), "-"],
                         capture_output=True, check=True, timeout=900).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, canale)


def citeste(cale, sr=SR, secunde=None, stereo=False):
    """Sunetul (mono sau stereo). Un clip lung (peste 10 minute, de pildă 3 ore) se ascultă pe 12 bucăți de 20 s
    răspândite peste tot, citite direct din fișier, ca să nu umple memoria."""
    if not shutil.which("ffmpeg"):
        raise RuntimeError("lipsește ffmpeg")
    canale = 2 if stereo else 1
    if secunde is None:
        d = durata(cale)
        if d > LUNG_S:
            x = np.concatenate([_decodeaza(cale, sr, canale, p, 20) for p in np.linspace(0, d - 21, 12)])
            return x if stereo else x[:, 0]
    x = _decodeaza(cale, sr, canale, secunde=secunde)
    return x if stereo else x[:, 0]


def tarie(cale):
    """O singură trecere ebur128: tăria pe termen scurt (LUFS, ferestre de 3 s, la 0,1 s) și tăria integrată."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-nostdin", "-i", _f(cale), "-af", "ebur128",
                        "-f", "null", "-"], capture_output=True, text=True, timeout=1800).stderr
    scurta = np.array([float(v) for v in re.findall(r"\bS:\s*(-?[\d.]+)", r)])
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", r)
    return scurta, (float(i[-1]) if i else None)


def tarie_scurta(cale):
    return tarie(cale)[0]


def salturi(s):
    """Cel mai mare salt de tărie în ~3 s, fără intrare/final (unde creșterea și stingerea sunt voite)."""
    s = s[(s > -70)]
    if len(s) < 80:
        return 0.0
    s = s[50:-80]                                   # fără primele 5 s și ultimele 8 s
    if len(s) < 31:
        return 0.0
    return float(np.max(np.abs(s[30:] - s[:-30])))


def pocnituri(x):
    """Câte lovituri scurte pe minut sar cu peste 10 dB peste ce e în jur: vârful pe ferestre de 10 ms
    față de mediana vârfurilor din ultimele/următoarele 2 s (un clic, o tobă prea tare, o notă „înfiptă”)."""
    w = int(0.01 * SR)
    n = len(x) // w
    if n < 400:
        return 0.0
    v = 20 * np.log10(np.abs(x[:n * w]).reshape(n, w).max(axis=1) + 1e-7)
    k = 200
    pad = np.pad(v, k, mode="edge")
    med = np.median(np.lib.stride_tricks.sliding_window_view(pad, 2 * k + 1)[::5], axis=1)
    med = np.repeat(med, 5)[:n]
    varf = (v - med > 10) & (v > v.max() - 30)
    varf[1:] &= ~varf[:-1]                          # o lovitură numără o dată
    return float(varf.sum() / (len(x) / SR / 60))


def spectre(x, n=4096, hop=2048):
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    fr = np.lib.stride_tricks.sliding_window_view(x, n)[::hop]
    fer = np.hanning(n).astype(np.float32)
    out = []
    for i in range(0, len(fr), 800):
        out.append(np.abs(np.fft.rfft(fr[i:i + 800] * fer, axis=1)).astype(np.float32))
    return np.concatenate(out), np.fft.rfftfreq(n, 1 / SR)


def stralucire(X, f):
    """Energia peste 4 kHz față de toată energia, în dB (doar unde chiar sună ceva)."""
    p = X ** 2
    sus = p[:, f >= 4000].sum(1)
    tot = p.sum(1)
    activ = tot > np.percentile(tot, 30)
    if not activ.any():
        return -60.0
    return float(10 * np.log10(sus[activ].sum() / (tot[activ].sum() + 1e-12) + 1e-12))


def asprime(X, f, varfuri=12):
    """Disonanța senzorială medie (Sethares 1993), pe cele mai tari vârfuri din fiecare cadru, normalizată
    la tăria perechilor: 0 = curat, 0,25 = cel mai aspru (toate perechile la distanța care „freacă”). Doar 60–5000 Hz (acolo se aude „frecarea”)."""
    banda = (f >= 60) & (f <= 5000)
    fb, Xb = f[banda], X[:, banda]
    tot = Xb.sum(1)
    activ = np.nonzero(tot > np.percentile(tot, 30))[0]
    if len(activ) == 0:
        return 0.0
    rez = []
    for i in activ[:: max(1, len(activ) // 300)]:
        s = Xb[i]
        loc = np.nonzero((s[1:-1] > s[:-2]) & (s[1:-1] >= s[2:]))[0] + 1
        if len(loc) < 2:
            continue
        loc = loc[np.argsort(s[loc])[-varfuri:]]
        fr, a = fb[loc], s[loc] / s[loc].max()
        d, w = 0.0, 0.0
        for j in range(len(fr)):
            for k in range(j + 1, len(fr)):
                lo, hi = min(fr[j], fr[k]), max(fr[j], fr[k])
                sc = 0.24 / (0.0207 * lo + 18.96)
                dif = hi - lo
                d += a[j] * a[k] * (np.exp(-3.51 * sc * dif) - np.exp(-5.75 * sc * dif))
                w += a[j] * a[k]
        rez.append(d / max(1e-9, w))
    return float(np.mean(rez)) if rez else 0.0


def croma(X, f, pe_sec):
    """Croma (energia pe cele 12 note), medie pe ferestre de 2 s, normalizată."""
    ok = (f >= 55) & (f <= 2000)
    nota = (np.round(12 * np.log2(f[ok] / 440)) % 12).astype(int)
    C = np.stack([X[:, ok][:, nota == k].sum(1) for k in range(12)], 1)
    w = max(1, int(round(2 * pe_sec)))
    m = len(C) // w
    if m < 2:
        return None
    C = C[:m * w].reshape(m, w, 12).mean(1)
    return C / (np.linalg.norm(C, axis=1, keepdims=True) + 1e-9)


def monotonie(C):
    """Cât de mult se schimbă armonia de la o fereastră la alta (mic = pe loc, plictisitor)."""
    if C is None or len(C) < 4:
        return 1.0
    return float(np.mean(1 - np.sum(C[1:] * C[:-1], axis=1)))


def repetitie(C, bloc=4):
    """Partea din bucățile de 8 s care au o copie aproape identică (corelație > 0,995) mai devreme în piesă."""
    if C is None or len(C) < bloc * 4:
        return 0.0
    m = len(C) // bloc
    B = C[:m * bloc].reshape(m, -1)
    B = (B - B.mean(1, keepdims=True))
    B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-9
    S = B @ B.T
    rep = [bool((S[i, :max(0, i - 1)] > 0.995).any()) for i in range(m)]
    return float(np.mean(rep))


def tonalitate(C):
    """Tonalitatea (Krumhansl–Kessler pe croma) și cât de clară e (corelația, 0–1). Croma de aici pornește
    de la La (440 Hz); profilele pornesc de la Do, de aceea se rotește cu 3."""
    if C is None:
        return "necunoscută", 0.0
    prof = np.roll(C, -3, axis=1).sum(0)
    if prof.sum() <= 0:
        return "necunoscută", 0.0
    prof = prof / prof.sum()
    best = (-2.0, 0, "major")
    for t in range(12):
        for mod, ref in (("major", MAJOR), ("minor", MINOR)):
            r = np.corrcoef(prof, np.roll(ref, t))[0, 1]
            if r > best[0]:
                best = (r, t, mod)
    return f"{NOTE[best[1]]} {best[2]}", round(float(best[0]), 2)


def tempo(x):
    """Tempo din ritmul atacurilor (fluxul spectral), 40–180 BPM; 0 când nu e un puls clar. Optimile din arpegii
    dau un puls dublu: dacă și bătaia de două ori mai lentă e aproape la fel de clară, aia e tempo-ul."""
    X, _ = spectre(x[: SR * 240], n=1024, hop=512)      # 43 de cadre pe secundă; 4 minute ajung
    pe_sec = SR / 512
    L = np.log1p(X[:, :200])
    flux = np.maximum(0, np.diff(L, axis=0)).sum(1)
    flux = flux - flux.mean()
    if len(flux) < 64 or flux.std() == 0:
        return 0.0
    ac = np.correlate(flux, flux, "full")[len(flux) - 1:]
    ac /= ac[0]
    lag = np.arange(len(ac))
    bpm = 60 * pe_sec / np.maximum(lag, 1)
    ok = (bpm >= 40) & (bpm <= 180) & (lag > 0)
    if not ok.any():
        return 0.0
    j = int(lag[ok][np.argmax(ac[ok])])
    claritate = float(ac[j])
    while 60 * pe_sec / j > 110 and 2 * j < len(ac) and ac[2 * j] > 0.7 * claritate:
        j *= 2
    return round(float(60 * pe_sec / j), 1) if claritate > 0.2 else 0.0


def stereo(xs):
    """Corelația stânga–dreapta: 1 = mono, sub 0,1 = prea larg sau în opoziție (în căști „fuge” din cap)."""
    if xs.ndim != 2 or xs.shape[1] < 2 or xs[:, 0].std() == 0 or xs[:, 1].std() == 0:
        return 1.0
    return float(np.corrcoef(xs[:, 0], xs[:, 1])[0, 1])


def tarie_integrata(cale):
    """Tăria pe toată piesa (LUFS integrat, EBU R128)."""
    return tarie(cale)[1]


def natura_peste(muzica, natura):
    """Cu câți dB e muzica peste natură în banda 1–4 kHz (mediana pe cadre). Mic sau negativ = natura acoperă."""
    return _peste(citeste(muzica), citeste(natura))


def natura_in_mixaj(muzica, mixaj, secunde=600):
    """Ca natura_peste, dar pentru mixajul gata făcut (muzică + natură, adunate fără normalizare, cum face
    make_video.add_ambient): natura = mixaj − muzică. Muzica se ascultă singură, deci păsările și picăturile
    nu se numără ca „pocnituri” ale melodiei. Primele `secunde` ajung (ciclul se repetă)."""
    xm, xx = citeste(muzica, secunde=secunde), citeste(mixaj, secunde=secunde)
    n = min(len(xm), len(xx))
    return _peste(xm[:n], xx[:n] - xm[:n])


def _peste(xm, xn):
    n = min(len(xm), len(xn))
    Xm, f = spectre(xm[:n])
    Xn, _ = spectre(xn[:n])
    b = (f >= 1000) & (f < 4000)
    em, en = (Xm[:, b] ** 2).sum(1), (Xn[:, b] ** 2).sum(1)
    if em.sum() < 1e-4 * (Xm ** 2).sum():          # muzica aproape nu are nimic în 1–4 kHz (ex. un ton grav de test)
        return float("nan")
    activ = em > np.percentile(em, 30)
    if not activ.any():
        return 0.0
    return float(np.median(10 * np.log10((em[activ] + 1e-12) / (en[activ] + 1e-12))))


def asculta(cale, stil="calm", natura=None, sari=()):
    """Ascultă ca omul. Întoarce nota (0–100), măsurătorile, problemele și repararea pentru fiecare."""
    lim = LIMITE_OM.get(stil, LIMITE_OM["calm"])
    xs = citeste(cale, stereo=True)
    x = np.ascontiguousarray(xs.mean(axis=1))
    X, f = spectre(x)
    pe_sec = SR / 2048
    C = croma(X, f, pe_sec)
    ton, claritate_ton = tonalitate(C)
    scurta, lufs = tarie(cale)
    m = {"salturi": round(salturi(scurta), 1), "pocnituri": round(pocnituri(x), 2),
         "stralucire": round(stralucire(X, f), 1), "asprime": round(asprime(X, f), 3),
         "monotonie": round(monotonie(C), 4), "repetitie": round(repetitie(C), 2),
         "stereo": round(stereo(xs), 2), "lufs": round(lufs, 1) if lufs is not None else None,
         "tonalitate": ton, "claritate_ton": claritate_ton, "tempo_bpm": tempo(x)}
    if natura:
        m["natura"] = round(natura_peste(cale, natura), 1)
    probleme = []

    def adauga(cheie, text):
        probleme.append({"problema": cheie, "text": text, "reparare": REPARARE[cheie]})

    if m["salturi"] > lim["salt_db"]:
        adauga("salturi", f"tăria sare brusc cu {m['salturi']} dB în 3 s (bine: sub {lim['salt_db']})")
    if m["pocnituri"] > lim["pocnituri_pe_min"]:
        adauga("pocnituri", f"{m['pocnituri']} lovituri bruște pe minut (bine: sub {lim['pocnituri_pe_min']})")
    if m["stralucire"] > lim["stralucire_db"]:
        adauga("stralucire", f"prea ascuțit: înaltele sunt la {m['stralucire']} dB față de tot sunetul "
                             f"(bine: sub {lim['stralucire_db']})")
    if m["asprime"] > lim["asprime"]:
        adauga("asprime", f"note care se freacă (asprime {m['asprime']}, bine: sub {lim['asprime']})")
    if m["monotonie"] < lim["monotonie"]:
        adauga("monotonie", f"armonia stă pe loc (schimbare {m['monotonie']}, bine: peste {lim['monotonie']})")
    if m["repetitie"] > lim["repetitie"]:
        adauga("repetitie", f"{round(m['repetitie'] * 100)}% din piesă se repetă identic "
                            f"(bine: sub {round(lim['repetitie'] * 100)}%)")
    if m["stereo"] < lim["stereo_min"]:
        adauga("stereo", f"stereo prea larg (corelație {m['stereo']}, bine: peste {lim['stereo_min']}): în căști "
                         "sunetul „fuge” din cap, pe telefon (mono) se pierde")
    lo, hi = lim["lufs"]
    if "tarie" not in sari and m["lufs"] is not None and not lo <= m["lufs"] <= hi:
        adauga("tarie", f"tăria e {m['lufs']} LUFS; pentru „{stil}” e bine între {lo:g} și {hi:g}")
    if natura and m["natura"] < lim["natura_db"]:
        adauga("natura", f"natura acoperă melodia: muzica e doar cu {m['natura']} dB peste ea în 1–4 kHz "
                         f"(bine: cel puțin {lim['natura_db']})")
    nota = max(0, 100 - sum(PENALIZARE[p["problema"]] for p in probleme))
    sfaturi = []                          # tempoul și tonul doar sfătuiesc: măsurarea lor pe sunet nu e sigură
    tlo, thi = lim["tempo"]
    if m["tempo_bpm"] and not tlo <= m["tempo_bpm"] <= thi:
        sfaturi.append(f"tempo {m['tempo_bpm']:g} BPM; pentru „{stil}” e mai bine între {tlo} și {thi}")
    if m["claritate_ton"] < 0.5 and stil != "terapeutic":
        sfaturi.append("tonul nu e clar: întoarce-te mai des la nota de bază și la acordul ei")
    return {"fisier": Path(cale).name, "stil": stil, "nota": nota, "ok": nota >= lim["nota_min"] and
            not any(p["reparare"] == "compune_din_nou" for p in probleme),
            "masuratori": m, "probleme": probleme, "sfaturi": sfaturi}


def repara(cale, out, probleme, putere=1, stil="calm"):
    """Aplică reparările de mixaj (nu poate schimba notele). putere 1..3: cu fiecare trecere, mai hotărât."""
    fl = []
    tipuri = {p["reparare"] for p in probleme}
    if "egalizare" in tipuri:
        fl += [f"highshelf=f=4000:g=-{3 + 3 * putere}", f"lowpass=f={max(6000, 10000 - 1500 * putere)}"]
    if "ingusteaza_stereo" in tipuri:
        fl += [f"extrastereo=m={max(0.3, 0.7 - 0.15 * putere):.2f}"]
    if "comprimare" in tipuri:
        fl += [f"acompressor=threshold=-{20 + 2 * putere}dB:ratio={2 + putere}:attack=15:release=400:knee=6",
               "alimiter=limit=0.85:attack=5:release=200"]
    if "tarie_potrivita" in tipuri:
        lo, hi = LIMITE_OM.get(stil, LIMITE_OM["calm"])["lufs"]
        fl += [f"loudnorm=I={(lo + hi) / 2:g}:TP=-1.5:LRA=11", "alimiter=limit=0.89:level=false"]
    if not fl:
        shutil.copyfile(cale, out)
        return False
    cal = ["-b:a", "192k"] if Path(out).suffix.lower() in (".mp3", ".m4a", ".aac", ".ogg") else []
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", _f(cale), "-af", ",".join(fl), "-ar", "48000", *cal,
                    str(Path(out).resolve())], check=True)   # formatul îl dă extensia lui out
    return True


def asculta_si_repara(cale, out, stil="calm", natura=None, incercari=3, natura_out=None, sari=()):
    """Bucla închisă: ascultă → repară → ascultă din nou, de cel mult `incercari` ori.
    Fiecare trecere pornește de la original, tot mai hotărât (putere 1, 2, 3), ca sunetul să nu treacă
    prin compresor peste compresor. Se păstrează varianta cu nota cea mai mare (originalul, dacă nicio
    reparare n-a ajutat); bucla se oprește când nu mai e nimic de reparat din mixaj.
    Natura (dacă e dată) se dă mai încet cu 3 dB la fiecare trecere, în natura_out.
    `out` se scrie în formatul dat de extensia lui. Întoarce verdictul final + istoria notelor."""
    cale, out = Path(cale), Path(out)
    nat = Path(natura) if natura else None
    tmp = out.with_name(out.stem + ".tmp" + out.suffix)
    tmp_nat = Path(natura_out).with_name(Path(natura_out).stem + ".tmp" + Path(natura_out).suffix) if natura_out else None
    v = asculta(cale, stil, nat, sari)
    istorie, cel_mai_bun, sursa_buna = [v["nota"]], v, None
    vazute = {}                            # tipurile de reparat din toate trecerile: o trecere nu strică ce a reparat alta
    try:
        for i in range(1, incercari + 1):
            for p in v["probleme"]:
                if p["reparare"] in DE_MIXAJ:
                    vazute.setdefault(p["problema"], p)
            de_mixaj = list(vazute.values()) if any(p["reparare"] in DE_MIXAJ for p in v["probleme"]) else []
            nat_slab = any(p["reparare"] == "natura_mai_incet" for p in v["probleme"])
            if not de_mixaj and not (nat_slab and nat is not None and natura_out):
                break
            sursa = cale
            if de_mixaj:
                repara(cale, tmp, de_mixaj, putere=i, stil=stil)
                sursa = tmp
            if nat_slab and nat is not None and natura_out:
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(nat), "-af", "volume=-3dB",
                                str(tmp_nat.resolve())], check=True)
                shutil.move(tmp_nat, natura_out)
                nat = Path(natura_out)
            v = asculta(sursa, stil, nat, sari)
            istorie.append(v["nota"])
            if v["nota"] > cel_mai_bun["nota"] or (nat_slab and v["nota"] >= cel_mai_bun["nota"]):
                cel_mai_bun = v
                if sursa == tmp:
                    sursa_buna = out.with_name(out.stem + ".bun" + out.suffix)
                    shutil.move(tmp, sursa_buna)
        if sursa_buna:
            shutil.move(sursa_buna, out)
        elif cale.resolve() != out.resolve():
            if cale.suffix.lower() == out.suffix.lower():
                shutil.copyfile(cale, out)
            else:
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(cale), str(out.resolve())], check=True)
    finally:
        for f in (tmp, tmp_nat, out.with_name(out.stem + ".bun" + out.suffix)):
            if f is not None and f.exists():
                f.unlink()
    cel_mai_bun["istorie_note"] = istorie
    cel_mai_bun["reparata"] = sursa_buna is not None
    return cel_mai_bun


def _scrie(cale, x, sr=44100):
    y = (np.clip(x, -1, 1) * 32767).astype(np.int16)        # x: (n,) mono sau (n, 2) stereo
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(sr), "-ac", str(y.ndim), "-i", "-",
                    str(cale)], input=y.tobytes(), check=True)


def test():
    import tempfile
    LIMITE_OM.update(copy.deepcopy(LIMITE_BAZA))          # testele pe limitele de bază, nu pe părerile salvate
    sr = 44100
    t = np.arange(int(sr * 70)) / sr
    rng = np.random.default_rng(1)
    acorduri = [(523.3, 659.3, 784.0), (440.0, 523.3, 659.3), (349.2, 440.0, 523.3), (392.0, 493.9, 587.3)]
    lin = np.zeros_like(t)
    for i, ac in enumerate(acorduri * 5):                  # acorduri consonante, 3,5 s fiecare, legate
        a, b = int(i * 3.5 * sr), int((i + 1) * 3.5 * sr)
        if a >= len(t):
            break
        b = min(b, len(t))
        env = np.hanning(b - a) ** 0.3
        for fr in ac:
            lin[a:b] += 0.11 * np.sin(2 * np.pi * fr * t[a:b] * (1 + 0.002 * i)) * env
    aspru = lin.copy()
    aspru += sum(0.08 * np.sin(2 * np.pi * fr * t) for fr in (440, 466.2, 493.9, 523.3))  # semitonuri: se freacă
    salt = lin.copy()
    salt[int(30 * sr):int(40 * sr)] *= 5                                       # tare brusc, la mijloc
    clic = lin.copy()
    for s in rng.uniform(8, 60, 12):
        k = int(s * sr)
        clic[k:k + 200] += 0.9 * np.hanning(200)
    stralucitor = lin + 0.025 * rng.standard_normal(len(t))                     # sâsâit peste tot
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        for nume, x in [("lin", lin), ("aspru", aspru), ("salt", salt), ("clic", clic), ("ascutit", stralucitor)]:
            _scrie(d / f"{nume}.wav", x)
        v = {n: asculta(d / f"{n}.wav") for n in ("lin", "aspru", "salt", "clic", "ascutit")}
        prob = {n: {p["problema"] for p in r["probleme"]} for n, r in v.items()}
        assert not prob["lin"] - {"repetitie", "monotonie"}, ("piesa lină", v["lin"])
        assert "asprime" in prob["aspru"] and v["aspru"]["masuratori"]["asprime"] > v["lin"]["masuratori"]["asprime"] * 2, v["aspru"]
        assert "salturi" in prob["salt"], v["salt"]
        assert "pocnituri" in prob["clic"], v["clic"]
        assert "stralucire" in prob["ascutit"], v["ascutit"]
        r = asculta_si_repara(d / "ascutit.wav", d / "ascutit_rep.wav")
        assert r["istorie_note"][-1] > r["istorie_note"][0], r
        r = asculta_si_repara(d / "salt.wav", d / "salt_rep.wav")
        assert r["masuratori"]["salturi"] < v["salt"]["masuratori"]["salturi"], r
        # natura care acoperă melodia, apoi dată mai încet în buclă
        _scrie(d / "nat.wav", 0.5 * rng.standard_normal(len(t)))
        linh = lin + 0.05 * np.sin(2 * np.pi * 1568 * t)          # cu armonice în 1–4 kHz, ca un pian adevărat
        _scrie(d / "linh.wav", linh)
        assert np.isnan(natura_peste(d / "lin.wav", d / "nat.wav")), "fără nimic în 1–4 kHz nu e ce compara"
        r = asculta_si_repara(d / "linh.wav", d / "linh_rep.wav", natura=d / "nat.wav", natura_out=d / "nat_rep.wav")
        assert r["masuratori"]["natura"] > asculta(d / "linh.wav", natura=d / "nat.wav")["masuratori"]["natura"], r
        r = asculta_si_repara(d / "lin.wav", d / "lin_copie.mp3")          # nimic de reparat: copia, ca mp3
        tip = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0",
                              str(d / "lin_copie.mp3")], capture_output=True, text=True).stdout.strip()
        assert tip == "mp3" and not r["reparata"], (tip, r)
        assert not list(d.glob("*.tmp.*")) and not list(d.glob("*.bun.*")), "fișiere temporare rămase"
        # natura din mixajul gata făcut (muzică + natură): aceeași măsură ca din fișierele separate
        nat = 0.05 * rng.standard_normal(len(t))
        pasari = np.zeros_like(t)                       # ciripituri scurte și tari: în mixaj ar fi „pocnituri”
        for s0 in rng.uniform(5, 65, 20):
            k = int(s0 * sr)
            pasari[k:k + 900] += 0.6 * np.sin(2 * np.pi * 3500 * t[:900]) * np.hanning(900)
        _scrie(d / "nat2.wav", nat + pasari)
        _scrie(d / "mix.wav", linh + nat + pasari)
        separat, din_mix = natura_peste(d / "linh.wav", d / "nat2.wav"), natura_in_mixaj(d / "linh.wav", d / "mix.wav")
        assert abs(separat - din_mix) < 1.0, (separat, din_mix)
        _scrie(d / "lin_slab.wav", 0.3 * lin)
        _scrie(d / "mix_slab.wav", 0.3 * lin + pasari)          # ascultat ca muzică, mixajul ar avea „pocnituri”
        assert pocnituri(citeste(d / "mix_slab.wav")) > pocnituri(citeste(d / "lin_slab.wav")) + 2
        # părerile reglează limitele: 👎 la o piesă care trecea o strânge, 👍 la una care pica o lărgește
        m_lin = {k: v["lin"]["masuratori"][k] for k in MASURA_LIMITA}
        m_ascutit = {k: v["ascutit"]["masuratori"][k] for k in MASURA_LIMITA}
        trece = dict(m_lin, repetitie=0.1, monotonie=0.05, salturi=6.5)    # trece, dar salturile sunt aproape de limită
        L = regleaza([{"stil": "calm", "imi_place": False, "masuratori": trece}])
        assert ce_s_a_schimbat(L), "un 👎 la o piesă care trecea trebuie să mute o limită"
        mutate = [k for k in SCARA if L["calm"][k] != LIMITE_BAZA["calm"][k]]
        assert all((L["calm"][k] < LIMITE_BAZA["calm"][k]) == (k in SUB) for k in mutate), L["calm"]   # strânse
        L = regleaza([{"stil": "calm", "imi_place": True, "masuratori": dict(m_ascutit, repetitie=0.1, monotonie=0.05)}])
        assert L["calm"]["stralucire_db"] > LIMITE_BAZA["calm"]["stralucire_db"], L["calm"]
        L = regleaza([{"stil": "somn", "imi_place": True, "masuratori": dict(trece, salturi=40.0)}] * 5)
        assert L["somn"]["salt_db"] <= LIMITE_BAZA["somn"]["salt_db"] + MUTARE_MAX * SCARA["salt_db"] + 1e-9
        assert regleaza([{"stil": "necunoscut", "imi_place": False, "masuratori": trece}]) == LIMITE_BAZA
        r = adauga_parere(d / "lin.wav", False, "calm", dosar=d / "pareri", nume=7)
        assert r["pareri"] == 1 and json.loads((d / "pareri" / "7.json").read_text())["imi_place"] is False, r
        assert r["acum"], r
        # 👎 la o piesă „somn” fără nicio pocnitură nu are voie să facă limita 0 sau negativă
        ideal = {"salturi": 0.5, "pocnituri": 0.0, "stralucire": -70.0, "asprime": 0.015, "monotonie": 0.2,
                 "repetitie": 0.0, "stereo": 0.7}
        L = regleaza([{"stil": "somn", "imi_place": False, "masuratori": ideal}] * 20)
        assert all((L["somn"][k] >= PODEA[k]) if k in SUB else (L["somn"][k] <= PODEA[k]) for k in SCARA), L["somn"]
        assert L["somn"]["pocnituri_pe_min"] > 0, L["somn"]
        # un singur clic mută o limită cu cel mult 10% din scară
        L = regleaza([{"stil": "calm", "imi_place": False, "masuratori": dict(ideal, salturi=2.3, stralucire=-21.5)}])
        assert all(abs(L["calm"][k] - LIMITE_BAZA["calm"][k]) <= PAS_MAX * SCARA[k] + 1e-9 for k in SCARA), L["calm"]
        # părerile se citesc din câte un fișier, în ordinea numerelor; un fișier stricat se sare
        (d / "pareri" / "12.json").write_text("{stricat")
        (d / "pareri" / "3.json").write_text(json.dumps({"fisier": "x.mp3", "stil": "calm", "imi_place": True,
                                                          "masuratori": {}}))
        assert [x["fisier"] for x in citeste_pareri(d / "pareri")] == ["x.mp3", "lin.wav"]
        # stereo prea larg (stânga și dreapta fără legătură) → îngustat; prea încet → tăria potrivită stilului
        alt = np.roll(lin, int(1.75 * sr)) * 0.9 + 0.02 * rng.standard_normal(len(t))
        _scrie(d / "larg.wav", np.stack([lin, alt], axis=1))
        vl = asculta(d / "larg.wav")
        assert "stereo" in {p["problema"] for p in vl["probleme"]}, vl
        r = asculta_si_repara(d / "larg.wav", d / "larg_rep.wav")
        assert r["masuratori"]["stereo"] > vl["masuratori"]["stereo"] and r["reparata"], r
        assert subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=channels", "-of", "csv=p=0",
                               str(d / "larg_rep.wav")], capture_output=True, text=True).stdout.strip() == "2"
        _scrie(d / "incet.wav", lin * 0.25)
        vi = asculta(d / "incet.wav", "calm")
        assert "tarie" in {p["problema"] for p in vi["probleme"]}, vi
        r = asculta_si_repara(d / "incet.wav", d / "incet_rep.wav", "calm")
        lo, hi = LIMITE_OM["calm"]["lufs"]
        assert lo - 1 <= r["masuratori"]["lufs"] <= hi + 1, r
        # tonalitate și tempo: un arpegiu în Do major, în optimi la 70 BPM → Do major, tempo ~70 (nu 140)
        arp = np.zeros_like(t)
        pas = 60 / 70 / 2
        for i in range(int(len(t) / sr / pas)):
            fr = (261.6, 329.6, 392.0, 523.3)[i % 4]
            k, n = int(i * pas * sr), int(0.4 * sr)
            seg = t[:min(n, len(t) - k)]
            arp[k:k + len(seg)] += 0.3 * np.sin(2 * np.pi * fr * seg) * np.exp(-seg * 6)
        _scrie(d / "arp.wav", arp)
        ma = asculta(d / "arp.wav")["masuratori"]
        assert ma["tonalitate"] == "Do major", ma
        assert 60 <= ma["tempo_bpm"] <= 80, ma
        # un clip lung (peste 10 minute) se citește pe 12 bucăți de 20 s
        _scrie(d / "lung.wav", np.tile(lin, 10)[: sr * 660])
        assert len(citeste(d / "lung.wav")) == 12 * 20 * SR, len(citeste(d / "lung.wav"))
        (d / "lista.json").write_text(json.dumps([{"fisier": "lin.mp3", "stil": "somn"}]))
        shutil.copyfile(d / "lin.wav", d / "lin.mp3")
        assert parere_din_titlu("Părere muzică: 👎 lin.mp3", d) == (d / "lin.mp3", False, "somn")
        for rau in ("Părere muzică: 👍 ../x.mp3", "Părere muzică: 👍 alta.mp3", "Părere: 👍 lin.mp3", "Părere muzică: lin.mp3"):
            try:
                parere_din_titlu(rau, d)
                raise AssertionError(f"trebuia refuzat: {rau}")
            except ValueError:
                pass
        LIMITE_OM.update(copy.deepcopy(LIMITE_BAZA))
    print("TEST OK: stereo prea larg îngustat, tăria potrivită stilului, tonalitate și tempo, clipuri lungi pe bucăți; asprime, salturi, pocnituri, stralucire găsite; bucla le repară; natura dată mai încet; "
          "natura măsurată din mixaj (păsările nu sunt pocnituri); părerile 👍/👎 reglează limitele")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("piese", nargs="*")
    ap.add_argument("--stil", choices=sorted(LIMITE_OM), default="calm")
    ap.add_argument("--natura", help="sunetul de natură care va sta sub muzică (verifică dacă acoperă melodia)")
    ap.add_argument("--repara", help="buclă: repară mixajul și ascultă din nou; scrie aici piesa reparată")
    ap.add_argument("--parere", help="mostra la care Igor a dat 👍/👎 (cu --imi-place da|nu)")
    ap.add_argument("--imi-place", choices=["da", "nu"])
    ap.add_argument("--din-issue", metavar="TITLU", help="titlul issue-ului „Părere muzică: 👍/👎 nume.mp3”")
    ap.add_argument("--nr", help="numărul issue-ului: părerea se scrie în muzica/pareri-urechea/NR.json")
    ap.add_argument("--raport-out", help="scrie aici, pe înțeles, ce s-a reglat (pentru issue)")
    ap.add_argument("--arata-reglaje", action="store_true", help="ce limite s-au mutat după păreri")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if a.arata_reglaje:
        print("\n".join(ce_s_a_schimbat()) or "Limitele sunt cele de bază (nicio părere care să le mute).")
        return 0
    if a.din_issue is not None:
        try:
            cale, place, stil = parere_din_titlu(a.din_issue)
        except ValueError as e:
            print(f"Nu am înțeles părerea: {e}")
            if a.raport_out:
                Path(a.raport_out).write_text(f"Nu am înțeles părerea: {e}\n")
            return 1
        a.parere, a.imi_place, a.stil = str(cale), "da" if place else "nu", stil
    if a.parere:
        if not a.imi_place:
            ap.error("--parere cere și --imi-place da|nu")
        try:
            r = adauga_parere(a.parere, a.imi_place == "da", a.stil, nume=a.nr)
        except ValueError as e:
            print(f"Nu am putut salva părerea: {e}")
            if a.raport_out:
                Path(a.raport_out).write_text(f"Nu am putut salva părerea: {e}\n")
            return 1
        v = r["verdict_urechii"]
        text = [f"{'👍' if a.imi_place == 'da' else '👎'} **{Path(a.parere).name}** (stil {a.stil}): urechea îi dăduse "
                f"nota {v['nota']}" + (": " + "; ".join(p["text"] for p in v["probleme"]) if v["probleme"] else
                                       ", fără probleme."), "",
                r["acum"], "", f"Păreri salvate până acum: {r['pareri']}.", "",
                "Toate limitele mutate până acum față de cele de bază:" if r["schimbari"] else
                "Limitele sunt încă cele de bază."] + [f"- {x}" for x in r["schimbari"]]
        print("\n".join(text))
        if a.raport_out:
            Path(a.raport_out).write_text("\n".join(text) + "\n")
        return 0
    if not a.piese:
        ap.error("dă cel puțin o piesă")
    if a.repara and len(a.piese) != 1:
        ap.error("--repara merge cu o singură piesă")
    rez = []
    for p in a.piese:
        if a.repara:
            r = asculta_si_repara(p, a.repara, a.stil, a.natura,
                                  natura_out=str(Path(a.repara).with_name("natura_" + Path(a.repara).name)) if a.natura else None)
        else:
            r = asculta(p, a.stil, a.natura)
        rez.append(r)
        print(json.dumps(r, ensure_ascii=False))
    return 0 if all(r["ok"] for r in rez) else 1


if __name__ == "__main__":
    sys.exit(main())
