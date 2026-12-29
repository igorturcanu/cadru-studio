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
"""
import argparse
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
                   "monotonie": 0.015, "repetitie": 0.45, "natura_db": 4.0, "nota_min": 70},
    "somn":       {"salt_db": 6.0, "pocnituri_pe_min": 0.5, "stralucire_db": -28.0, "asprime": 0.07,
                   "monotonie": 0.010, "repetitie": 0.55, "natura_db": 5.0, "nota_min": 70},
    "terapeutic": {"salt_db": 7.0, "pocnituri_pe_min": 1.0, "stralucire_db": -18.0, "asprime": 0.07,
                   "monotonie": 0.006, "repetitie": 0.65, "natura_db": 3.0, "nota_min": 70},
}
# cât scade nota fiecare problemă (dintr-o sută)
PENALIZARE = {"salturi": 15, "pocnituri": 15, "stralucire": 10, "asprime": 20, "monotonie": 10, "repetitie": 10,
              "natura": 15}
REPARARE = {"salturi": "comprimare", "pocnituri": "comprimare", "stralucire": "egalizare",
            "asprime": "compune_din_nou", "monotonie": "compune_din_nou", "repetitie": "compune_din_nou",
            "natura": "natura_mai_incet"}


def citeste(cale, sr=SR):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("lipsește ffmpeg")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(cale), "-f", "f32le", "-ac", "1", "-ar", str(sr), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def tarie_scurta(cale):
    """Tăria pe termen scurt (LUFS, ferestre de 3 s, la 0,1 s), cum o arată ebur128."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(cale), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    return np.array([float(v) for v in re.findall(r"\bS:\s*(-?[\d.]+)", r)])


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


def natura_peste(muzica, natura):
    """Cu câți dB e muzica peste natură în banda 1–4 kHz (mediana pe cadre). Mic sau negativ = natura acoperă."""
    xm, xn = citeste(muzica), citeste(natura)
    n = min(len(xm), len(xn))
    Xm, f = spectre(xm[:n])
    Xn, _ = spectre(xn[:n])
    b = (f >= 1000) & (f < 4000)
    em, en = (Xm[:, b] ** 2).sum(1), (Xn[:, b] ** 2).sum(1)
    activ = em > np.percentile(em, 30)
    if not activ.any():
        return 0.0
    return float(np.median(10 * np.log10((em[activ] + 1e-12) / (en[activ] + 1e-12))))


def asculta(cale, stil="calm", natura=None):
    """Ascultă ca omul. Întoarce nota (0–100), măsurătorile, problemele și repararea pentru fiecare."""
    lim = LIMITE_OM.get(stil, LIMITE_OM["calm"])
    x = citeste(cale)
    X, f = spectre(x)
    pe_sec = SR / 2048
    C = croma(X, f, pe_sec)
    m = {"salturi": round(salturi(tarie_scurta(cale)), 1), "pocnituri": round(pocnituri(x), 2),
         "stralucire": round(stralucire(X, f), 1), "asprime": round(asprime(X, f), 3),
         "monotonie": round(monotonie(C), 4), "repetitie": round(repetitie(C), 2)}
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
    if natura and m["natura"] < lim["natura_db"]:
        adauga("natura", f"natura acoperă melodia: muzica e doar cu {m['natura']} dB peste ea în 1–4 kHz "
                         f"(bine: cel puțin {lim['natura_db']})")
    nota = max(0, 100 - sum(PENALIZARE[p["problema"]] for p in probleme))
    return {"fisier": Path(cale).name, "stil": stil, "nota": nota, "ok": nota >= lim["nota_min"] and
            not any(p["reparare"] == "compune_din_nou" for p in probleme),
            "masuratori": m, "probleme": probleme}


def repara(cale, out, probleme, putere=1):
    """Aplică reparările de mixaj (nu poate schimba notele). putere 1..3: cu fiecare trecere, mai hotărât."""
    fl = []
    tipuri = {p["reparare"] for p in probleme}
    if "egalizare" in tipuri:
        fl += [f"highshelf=f=4000:g=-{3 + 3 * putere}", f"lowpass=f={max(6000, 10000 - 1500 * putere)}"]
    if "comprimare" in tipuri:
        fl += [f"acompressor=threshold=-{20 + 2 * putere}dB:ratio={2 + putere}:attack=15:release=400:knee=6",
               "alimiter=limit=0.85:attack=5:release=200"]
    if not fl:
        shutil.copyfile(cale, out)
        return False
    cal = ["-b:a", "192k"] if Path(out).suffix.lower() in (".mp3", ".m4a", ".aac", ".ogg") else []
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(cale), "-af", ",".join(fl), "-ar", "48000", *cal,
                    str(Path(out).resolve())], check=True)   # formatul îl dă extensia lui out
    return True


def asculta_si_repara(cale, out, stil="calm", natura=None, incercari=3, natura_out=None):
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
    v = asculta(cale, stil, nat)
    istorie, cel_mai_bun, sursa_buna = [v["nota"]], v, None
    try:
        for i in range(1, incercari + 1):
            de_mixaj = [p for p in v["probleme"] if p["reparare"] in ("egalizare", "comprimare")]
            nat_slab = any(p["reparare"] == "natura_mai_incet" for p in v["probleme"])
            if not de_mixaj and not (nat_slab and nat is not None and natura_out):
                break
            sursa = cale
            if de_mixaj:
                repara(cale, tmp, de_mixaj, putere=i)
                sursa = tmp
            if nat_slab and nat is not None and natura_out:
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(nat), "-af", "volume=-3dB",
                                str(tmp_nat.resolve())], check=True)
                shutil.move(tmp_nat, natura_out)
                nat = Path(natura_out)
            v = asculta(sursa, stil, nat)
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
    y = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-",
                    str(cale)], input=y.tobytes(), check=True)


def test():
    import tempfile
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
            lin[a:b] += 0.08 * np.sin(2 * np.pi * fr * t[a:b] * (1 + 0.002 * i)) * env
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
        r = asculta_si_repara(d / "lin.wav", d / "lin_rep.wav", natura=d / "nat.wav", natura_out=d / "nat_rep.wav")
        assert r["masuratori"]["natura"] > asculta(d / "lin.wav", natura=d / "nat.wav")["masuratori"]["natura"], r
        r = asculta_si_repara(d / "lin.wav", d / "lin_copie.mp3")          # nimic de reparat: copia, ca mp3
        tip = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0",
                              str(d / "lin_copie.mp3")], capture_output=True, text=True).stdout.strip()
        assert tip == "mp3" and not r["reparata"], (tip, r)
        assert not list(d.glob("*.tmp.*")) and not list(d.glob("*.bun.*")), "fișiere temporare rămase"
    print("TEST OK: asprime, salturi, pocnituri, stralucire găsite; bucla le repară; natura dată mai încet")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("piese", nargs="*")
    ap.add_argument("--stil", choices=sorted(LIMITE_OM), default="calm")
    ap.add_argument("--natura", help="sunetul de natură care va sta sub muzică (verifică dacă acoperă melodia)")
    ap.add_argument("--repara", help="buclă: repară mixajul și ascultă din nou; scrie aici piesa reparată")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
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
