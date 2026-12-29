#!/usr/bin/env python3
"""
creier_auditiv.py - robotul care ascultă o piesă „ca un creier” și o repară în buclă închisă.

Ideea vine din schema „ureche → creier → răspuns” (închisă în buclă): ce se poate face cu sunetul, fără
senzori pe cap. Patru pași, ca în schemă:
  1. SIMTE       urechea internă împarte sunetul în 24 de benzi critice (scara Bark), ca melcul urechii;
  2. ANALIZEAZĂ  „cortexul auditiv”: tărie și dinamică (LUFS, LRA), echilibrul pe benzi (grave, mijloc,
                 zona în care urechea e cea mai sensibilă 2–5 kHz, strălucire), asprime (disonanță după
                 Plomp și Levelt), tonalitate și cât de clar e tonul, tempo, cât se repetă, stereo, distorsiune,
                 și o stare estimată (energie, liniștitor sau tensionat) pentru stilul cerut;
  3. RĂSPUNDE    ce e de schimbat în compoziție (sfaturi) și ce se poate repara direct pe sunet (egalizare,
                 tărie, stereo, limitator);
  4. BUCLA       aplică reparația, ascultă din nou și o păstrează doar dacă scorul a crescut (până la 3 ture).

E o estimare pe sunet, nu o măsurare pe creier: nu citește gânduri și nu înlocuiește urechea lui Igor.

  python3 tools/creier_auditiv.py piesa.mp3 [--stil calm|somn|terapeutic|short] [--raport r.md] [--json r.json]
  python3 tools/creier_auditiv.py piesa.mp3 --repara piesa_reparata.mp3      # cu bucla închisă
  python3 tools/creier_auditiv.py --test                                        # probă fără fișiere
"""
import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

SR = 32000                          # până la 16 kHz: ajunge pentru strălucire, e de 2× mai rapid decât 44,1 kHz
N_FFT, HOP = 4096, 2048
BARK = [20, 100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400,
        5300, 6400, 7700, 9500, 12000, 15500]
ZONE = {"grave": (20, 250), "mijloc": (250, 2000), "prezenta": (2000, 5000), "stralucire": (5000, 15500)}
NOTE = ["Do", "Do#", "Re", "Mib", "Mi", "Fa", "Fa#", "Sol", "Lab", "La", "Sib", "Si"]
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])   # Krumhansl-Kessler
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

# ținte pe stil (se schimbă aici, fără alt cod). Zonele sunt în dB față de energia totală.
STILURI = {
    "calm":       {"lufs": (-21, -15), "lra_max": 14, "prezenta_max": -11, "stralucire": (-60, -20), "grave": (-16, -2),
                   "asprime_max": 0.35, "energie_max": 0.6, "tempo": (50, 110), "repetitie_max": 0.6},
    "somn":       {"lufs": (-25, -18), "lra_max": 12, "prezenta_max": -14, "stralucire": (-66, -28), "grave": (-14, -1),
                   "asprime_max": 0.38, "energie_max": 0.35, "tempo": (40, 72), "repetitie_max": 0.75},
    "terapeutic": {"lufs": (-24, -16), "lra_max": 12, "prezenta_max": -13, "stralucire": (-66, -18), "grave": (-14, -1),
                   "asprime_max": 0.4, "energie_max": 0.5, "tempo": (0, 999), "repetitie_max": 0.85},
    "short":      {"lufs": (-17, -13), "lra_max": 10, "prezenta_max": -8, "stralucire": (-52, -12), "grave": (-16, -2),
                   "asprime_max": 0.45, "energie_max": 1.0, "tempo": (60, 150), "repetitie_max": 0.6},
}


# ---------------------------------------------------------------- 1. SIMTE

def _f(cale):
    """Calea pentru ffmpeg: absolută, cu „file:”, ca un nume care începe cu „-” sau „pipe:” să nu fie luat drept opțiune."""
    return "file:" + str(Path(cale).resolve())


def durata(cale):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", _f(cale)],
                       capture_output=True, text=True, timeout=60)
    try:
        return float(r.stdout.strip())
    except ValueError:
        raise ValueError(f"nu pot citi durata lui {Path(cale).name}: {r.stderr.strip()[:200]}")


def _decodeaza(cale, start=None, secunde=None):
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    if start is not None:
        cmd += ["-ss", f"{start:.2f}"]
    cmd += ["-i", _f(cale)]
    if secunde:
        cmd += ["-t", str(secunde)]
    cmd += ["-f", "f32le", "-ac", "2", "-ar", str(SR), "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True, timeout=900).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2)


def citeste(cale, secunde=20, cate=12):
    """Sunetul piesei. O piesă lungă (o oră, trei ore) se ascultă pe 12 bucăți de 20 s răspândite peste tot,
    citite direct din fișier, ca să nu umple memoria. Întoarce (sunetul, durata în secunde)."""
    d = durata(cale)
    if d <= secunde * cate * 1.2:
        x = _decodeaza(cale)
    else:
        x = np.concatenate([_decodeaza(cale, p, secunde) for p in np.linspace(0, d - secunde - 1, cate)])
    if len(x) < SR * 3:
        raise ValueError("piesa e prea scurtă sau nu se poate citi (sub 3 secunde de sunet)")
    return x, d


def spectru(m):
    fer = np.hanning(N_FFT).astype(np.float32)
    cadre = np.lib.stride_tricks.sliding_window_view(m, N_FFT)[::HOP]
    S = []
    for i in range(0, len(cadre), 800):
        S.append(np.abs(np.fft.rfft(cadre[i:i + 800] * fer, axis=1)).astype(np.float32))
    return np.concatenate(S), np.fft.rfftfreq(N_FFT, 1 / SR)


def benzi_bark(P, f):
    """Energia pe cele 24 de benzi critice (ca melcul urechii)."""
    return np.stack([P[:, (f >= a) & (f < b)].sum(1) for a, b in zip(BARK[:-1], BARK[1:])], 1)


# ---------------------------------------------------------------- 2. ANALIZEAZĂ

def tarie(cale):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", _f(cale), "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, timeout=900).stderr
    def ultim(tip):
        v = re.findall(tip, r)
        return float(v[-1]) if v and v[-1] not in ("-inf", "inf") else None
    return {"lufs": ultim(r"I:\s+(-?[\d.]+|-inf) LUFS"), "lra": ultim(r"LRA:\s+(-?[\d.]+) LU"),
            "varf": ultim(r"Peak:\s+(-?[\d.]+|-inf) dBFS")}


def asprime(S, f, n_cadre=300):
    """Disonanța (Plomp-Levelt, formula lui Sethares) între vârfurile spectrului: 0 = curat, 1 = foarte aspru.
    Se normează la energia vârfurilor, deci nu depinde de cât de tare e piesa."""
    idx = np.linspace(0, len(S) - 1, min(n_cadre, len(S))).astype(int)
    rez = []
    for i in idx:
        s = S[i]
        if s.max() <= 1e-6:
            continue
        v = np.nonzero((s[1:-1] > s[:-2]) & (s[1:-1] >= s[2:]) & (s[1:-1] > s.max() * 0.05) & (f[1:-1] > 60))[0] + 1
        if len(v) < 2:
            rez.append(0.0)
            continue
        v = v[np.argsort(s[v])[-14:]]
        fv, av = f[v], s[v] / s[v].max()
        d = 0.0
        for a in range(len(v)):
            for b in range(a + 1, len(v)):
                fmin, df = min(fv[a], fv[b]), abs(fv[a] - fv[b])
                sc = 0.24 / (0.021 * fmin + 19)
                d += av[a] * av[b] * (np.exp(-3.5 * sc * df) - np.exp(-5.75 * sc * df))
        rez.append(d / max(1e-6, (av ** 2).sum()))
    return float(np.clip(np.median(rez) / 0.25, 0, 1)) if rez else 0.0


def chroma(S, f):
    ok = (f > 55) & (f < 4200)
    clasa = np.round(12 * np.log2(f[ok] / 261.63)).astype(int) % 12
    C = np.zeros((len(S), 12), np.float32)
    P = S[:, ok] ** 2
    for k in range(12):
        C[:, k] = P[:, clasa == k].sum(1)
    return C


def tonalitate(C):
    prof = C.sum(0)
    if prof.sum() <= 0:
        return "necunoscută", 0.0, "?"
    prof = prof / prof.sum()
    best = (-2.0, 0, "major")
    for t in range(12):
        for mod, ref in (("major", MAJOR), ("minor", MINOR)):
            r = np.corrcoef(prof, np.roll(ref, t))[0, 1]
            if r > best[0]:
                best = (r, t, mod)
    return f"{NOTE[best[1]]} {best[2]}", round(float(best[0]), 2), best[2]


def tempo(S):
    """Tempo din ritmul „atacurilor” (fluxul spectral), 40–180 bătăi pe minut; 0 când nu există un puls clar."""
    L = np.log1p(S[:, :600])
    flux = np.maximum(0, np.diff(L, axis=0)).sum(1)
    flux = flux - flux.mean()
    if len(flux) < 64 or flux.std() == 0:
        return 0.0, 0.0
    ac = np.correlate(flux, flux, "full")[len(flux) - 1:]
    ac /= ac[0]
    fps = SR / HOP
    lag = np.arange(len(ac))
    bpm = 60 * fps / np.maximum(lag, 1)
    ok = (bpm >= 40) & (bpm <= 180)
    if not ok.any():
        return 0.0, 0.0
    j = int(lag[ok][np.argmax(ac[ok])])
    claritate = float(ac[j])
    # optimile din arpegii dau un „puls” dublu: dacă și bătaia de două ori mai lentă e aproape la fel de clară, aia e tempo-ul
    while 60 * fps / j > 110 and 2 * j < len(ac) and ac[2 * j] > 0.7 * claritate:
        j *= 2
    return (round(float(60 * fps / j), 1) if claritate > 0.2 else 0.0), round(claritate, 2)


def repetitie(C, bloc_s=3.0):
    """Cât din piesă e aproape identic cu altă bucată (YouTube penalizează „conținutul repetitiv”)."""
    n = max(1, int(bloc_s * SR / HOP))
    B = np.array([C[i:i + n].mean(0) for i in range(0, len(C) - n + 1, n)])
    if len(B) < 6:
        return 0.0
    B = B / (np.linalg.norm(B, axis=1, keepdims=True) + 1e-9)
    M = B @ B.T
    np.fill_diagonal(M, 0)
    for k in (-1, 1):                                    # vecinii lipiți nu se pun: o notă ținută nu e „repetiție”
        M -= np.diag(np.diag(M, k), k)
    return round(float((M.max(1) > 0.995).mean()), 2)


def analizeaza(cale, stil="calm"):
    tinta = STILURI[stil]
    x, durata_s = citeste(cale)
    clip = int((np.abs(x) >= 0.999).sum())
    m = x.mean(1).astype(np.float32)
    S, f = spectru(m)
    P = S ** 2
    tot = P.sum() + 1e-12
    zone = {z: round(float(10 * np.log10(P[:, (f >= a) & (f < b)].sum() / tot + 1e-12)), 1) for z, (a, b) in ZONE.items()}
    bark = benzi_bark(P, f).sum(0)
    centroid = float((P.sum(0) * f).sum() / tot)
    C = chroma(S, f)
    ton, claritate_ton, mod = tonalitate(C)
    bpm, puls = tempo(S)
    k = SR // 10
    rms = np.sqrt((m[: len(m) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-12)
    atac = float(np.mean(np.diff(20 * np.log10(rms)) > 3))      # cât de des apar lovituri bruște
    mid, side = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    latime = float(10 * np.log10((side ** 2).sum() / ((mid ** 2).sum() + 1e-12) + 1e-12))
    corel = float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]) if x[:, 0].std() > 0 and x[:, 1].std() > 0 else 1.0
    t = tarie(cale)
    asp = asprime(S, f)
    rep = repetitie(C)
    # starea estimată: energie din tempo, tărie, strălucire și lovituri; liniștitor = major/clar + puțin aspru
    energie = float(np.clip(0.3 * min(1, (bpm or 60) / 140) + 0.25 * np.clip(((t["lufs"] or -30) + 30) / 20, 0, 1)
                            + 0.25 * np.clip((centroid - 800) / 2500, 0, 1) + 0.2 * min(1, atac * 8), 0, 1))
    linistitor = float(np.clip(0.5 + (0.15 if mod == "major" else -0.05) - 0.6 * asp - 0.3 * max(0, energie - 0.4), 0, 1))
    return {"fisier": Path(cale).name, "stil": stil, "durata_s": round(durata_s), "lufs": t["lufs"], "lra": t["lra"],
            "varf_db": t["varf"], "esantioane_taiate": clip, "zone_db": zone,
            "bark_db": [round(float(10 * np.log10(b / tot + 1e-12)), 1) for b in bark],
            "centroid_hz": round(centroid), "asprime": round(asp, 2), "tonalitate": ton, "claritate_ton": claritate_ton,
            "tempo_bpm": bpm, "puls": puls, "repetitie": rep, "stereo_corelatie": round(corel, 2),
            "stereo_latime_db": round(latime, 1), "energie": round(energie, 2), "linistitor": round(linistitor, 2),
            "tinta": tinta}


# ---------------------------------------------------------------- 3. RĂSPUNDE

def judeca(a):
    """Problemele (cu greutate), sfaturile de compoziție și filtrele care repară direct sunetul."""
    t, z = a["tinta"], a["zone_db"]
    pb, sf, filtre = [], [], []

    def p(greutate, text):
        pb.append({"greutate": greutate, "text": text})
    lufs = a["lufs"] if a["lufs"] is not None else -99
    lo, hi = t["lufs"]
    tinta_lufs = (lo + hi) / 2
    if not lo <= lufs <= hi:
        p(2, f"tăria e {lufs:.1f} LUFS; pentru „{a['stil']}” e bine între {lo} și {hi}")
    if (a["varf_db"] or -99) > -1.0 or a["esantioane_taiate"] > 50:
        p(3, f"vârful ajunge la {a['varf_db']} dBFS ({a['esantioane_taiate']} eșantioane tăiate): poate hârâi pe telefon")
    if z["prezenta"] > t["prezenta_max"]:
        p(2, f"zona 2–5 kHz, unde urechea e cea mai sensibilă, e prea plină ({z['prezenta']} dB): sună ascuțit și obosește")
        filtre.append(f"equalizer=f=3200:t=q:w=1.1:g={max(-6, t['prezenta_max'] - z['prezenta'] - 1):.1f}")
        sf.append("mută melodia o octavă mai jos sau dă-o unui instrument mai moale (pian moale, harpă, violoncel)")
    smin, smax = t["stralucire"]
    if z["stralucire"] < smin:
        p(1, f"sună înfundat: peste 5 kHz e foarte puțin ({z['stralucire']} dB)")
        filtre.append(f"highshelf=f=6000:g={min(5, smin - z['stralucire']):.1f}")
        sf.append("adaugă ceva cu sclipire, încet: clopoței, harpă sus, un pad cu aer")
    elif z["stralucire"] > smax:
        p(2, f"prea strălucitor peste 5 kHz ({z['stralucire']} dB): șuieră")
        filtre.append(f"highshelf=f=6500:g={max(-6, smax - z['stralucire']):.1f}")
    gmin, gmax = t["grave"]
    if z["grave"] < gmin:
        p(1, f"subțire: grave puține ({z['grave']} dB)")
        filtre.append(f"bass=f=110:g={min(5, gmin - z['grave']):.1f}")
        sf.append("pune o notă de bas lungă la fiecare acord (violoncel, contrabas sau pian jos)")
    elif z["grave"] > gmax:
        p(1, f"bubuie: gravele acoperă restul ({z['grave']} dB)")
        filtre.append(f"bass=f=90:g={max(-6, gmax - z['grave']):.1f}")
    if a["asprime"] > t["asprime_max"]:
        p(2, f"asprime {a['asprime']:.2f} (bine sub {t['asprime_max']}): note care se freacă (secunde mici, acorduri dense)")
        sf.append("evită notele vecine cântate împreună; acorduri mai rare, cu terțe și cvinte")
    if a["energie"] > t["energie_max"]:
        p(2, f"prea multă energie pentru „{a['stil']}” ({a['energie']:.2f}, bine sub {t['energie_max']})")
        sf.append("tempo mai lent, lovituri mai moi, mai puține note pe secundă")
    tlo, thi = t["tempo"]
    if a["tempo_bpm"] and not tlo <= a["tempo_bpm"] <= thi:
        p(1, f"tempo {a['tempo_bpm']:.0f} bătăi pe minut (bine {tlo}–{thi})")
    if a["repetitie"] > t["repetitie_max"]:
        p(2, f"se repetă mult: {a['repetitie'] * 100:.0f}% din bucăți au o geamănă aproape identică (YouTube poate vedea „conținut repetitiv”)")
        sf.append("variază tema la fiecare repetare: altă octavă, alt instrument, un acord schimbat")
    if (a["lra"] or 0) > t["lra_max"]:
        p(1, f"diferențe mari între încet și tare (LRA {a['lra']} LU): pe telefon bucățile încete se pierd")
        filtre.append("acompressor=threshold=-24dB:ratio=2:attack=40:release=400")
    if a["stereo_corelatie"] > 0.97:
        p(1, "aproape mono: sunetul stă într-un punct")
        filtre.append("extrastereo=m=1.4")
    elif a["stereo_corelatie"] < 0.1:
        p(2, f"stereo prea larg sau în opoziție (corelație {a['stereo_corelatie']}): în căști „fuge” din cap, pe telefon dispare")
        filtre.append("extrastereo=m=0.6")
    if a["claritate_ton"] < 0.5 and a["stil"] != "terapeutic":
        sf.append("tonul nu e clar: întoarce-te mai des la nota de bază și la acordul ei")
    filtre.append(f"loudnorm=I={tinta_lufs:.0f}:TP=-1.5:LRA={t['lra_max']}")
    filtre.append("alimiter=limit=0.89:level=false")
    scor = max(0, 100 - sum(x["greutate"] * 8 for x in pb))
    return {"scor": scor, "probleme": pb, "sfaturi": list(dict.fromkeys(sf)), "filtre": filtre}


# ---------------------------------------------------------------- 4. BUCLA ÎNCHISĂ

def aplica(intrare, iesire, filtre):
    calitate = ["-b:a", "192k"] if Path(iesire).suffix.lower() == ".mp3" else []
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", _f(intrare), "-af", ",".join(filtre),
                    "-ar", "44100", *calitate, _f(iesire)], check=True, timeout=1800)


def bucla(cale, iesire, stil="calm", ture=3):
    """Repară, ascultă din nou și păstrează varianta doar dacă scorul crește. Întoarce istoria turelor."""
    a = analizeaza(cale, stil)
    j = judeca(a)
    istorie = [{"tura": 0, "scor": j["scor"], "analiza": a, "judecata": j}]
    cea_mai_buna, scor_bun = Path(cale), j["scor"]
    with tempfile.TemporaryDirectory() as tmp:
        curent = Path(cale)
        for k in range(1, ture + 1):
            if not j["probleme"]:
                break
            nou = Path(tmp) / f"tura{k}{Path(iesire).suffix or '.mp3'}"
            aplica(curent, nou, j["filtre"])
            a2 = analizeaza(nou, stil)
            j2 = judeca(a2)
            istorie.append({"tura": k, "scor": j2["scor"], "filtre": j["filtre"], "analiza": a2, "judecata": j2})
            if j2["scor"] <= scor_bun:
                break                                   # n-a sunat mai bine: ne oprim și păstrăm varianta de dinainte
            cea_mai_buna, scor_bun, curent, j = nou, j2["scor"], nou, j2
        if cea_mai_buna != Path(cale):
            Path(iesire).write_bytes(cea_mai_buna.read_bytes())
    return istorie, cea_mai_buna != Path(cale)


# ---------------------------------------------------------------- raport

NUME_FILTRE = {"equalizer": "zona 3 kHz mai moale", "highshelf": "strălucire", "bass": "grave", "acompressor": "compresor blând",
               "extrastereo": "lățime stereo", "loudnorm": "tărie", "alimiter": "limitator"}

def raport(istorie, reparat=None):
    a, j = istorie[0]["analiza"], istorie[0]["judecata"]
    z = a["zone_db"]
    L = [f"# 👂🧠 Creierul auditiv: {a['fisier']}", "",
         f"**Scor: {j['scor']}/100** pentru stilul „{a['stil']}” · {a['durata_s']} s · "
         + ("✅ sună bine" if not j["probleme"] else f"{len(j['probleme'])} lucruri de îmbunătățit"), "",
         "## 1. Simte (urechea internă, 24 de benzi)",
         f"- Grave {z['grave']} dB · mijloc {z['mijloc']} dB · zona sensibilă 2–5 kHz {z['prezenta']} dB · strălucire {z['stralucire']} dB",
         f"- Centrul sunetului la {a['centroid_hz']} Hz (sub 1500 = cald, peste 3000 = luminos)", "",
         "## 2. Analizează (cortexul auditiv)",
         f"- Tărie {a['lufs']} LUFS · dinamică (LRA) {a['lra']} LU · vârf {a['varf_db']} dBFS",
         f"- Tonalitate {a['tonalitate']} (claritate {a['claritate_ton']}) · tempo "
         + (f"{a['tempo_bpm']:.0f} bătăi pe minut" if a["tempo_bpm"] else "fără puls clar (ambient)"),
         f"- Asprime {a['asprime']} · repetiție {a['repetitie'] * 100:.0f}% · stereo: corelație {a['stereo_corelatie']}, lățime {a['stereo_latime_db']} dB",
         f"- Starea estimată: energie {a['energie']} · liniștitor {a['linistitor']} (0 = deloc, 1 = foarte)", "",
         "## 3. Răspunde"]
    L += [f"- ⚠️ {x['text']}" for x in j["probleme"]] or ["- Nimic de reparat pentru stilul ales."]
    if j["sfaturi"]:
        L += ["", "**De schimbat în compoziție:**"] + [f"- {s}" for s in j["sfaturi"]]
    if len(istorie) > 1:
        L += ["", "## 4. Bucla închisă (repară → ascultă din nou)"]
        for h in istorie[1:]:
            L.append(f"- Tura {h['tura']}: " + ", ".join(NUME_FILTRE.get(x.split("=")[0], x.split("=")[0]) for x in h.get("filtre", [])) + f" → scor {h['scor']}/100 · rămase: "
                     + ("nimic" if not h["judecata"]["probleme"] else "; ".join(x["text"] for x in h["judecata"]["probleme"][:3])))
        L.append(f"- {'✅ Am păstrat varianta reparată: ' + Path(reparat).name if reparat else 'Varianta reparată n-a sunat mai bine; am păstrat originalul.'}")
    L += ["", "_Estimare pe sunet (fără senzori pe cap): ce trebuie auzit cu urechea rămâne decizia ta._"]
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------- probă fără fișiere

def ton_test(cale, frecvente, secunde=30, zgomot=0.0):
    t = np.arange(int(secunde * SR)) / SR
    y = sum(np.sin(2 * np.pi * fr * t + k) for k, fr in enumerate(frecvente)) / len(frecvente)
    y = y * (0.6 + 0.4 * np.sin(2 * np.pi * 0.25 * t)) + zgomot * np.random.default_rng(1).standard_normal(len(t))
    st = np.stack([y, np.roll(y, 64)], 1).astype(np.float32) * 0.25
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", str(cale)],
                   input=st.tobytes(), check=True)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Creierul auditiv: ascultă, judecă și repară o piesă")
    ap.add_argument("piesa", nargs="*")
    ap.add_argument("--stil", choices=sorted(STILURI), default="calm")
    ap.add_argument("--repara", default="", help="fișierul reparat (bucla închisă); doar pentru o singură piesă")
    ap.add_argument("--raport", default="")
    ap.add_argument("--json", default="")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args(argv)
    if a.test:
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            ton_test(d / "cvinta.wav", [220, 330, 440])
            ton_test(d / "secunda.wav", [440, 466.2, 493.9, 523.3], zgomot=0.02)
            c, sec = analizeaza(d / "cvinta.wav"), analizeaza(d / "secunda.wav")
            assert c["asprime"] < 0.2 < sec["asprime"], (c["asprime"], sec["asprime"])
            assert c["tonalitate"].startswith("La"), c["tonalitate"]
            assert any("asprime" in x["text"] for x in judeca(sec)["probleme"])
            ist, ok = bucla(d / "secunda.wav", d / "rep.mp3")
            assert len(ist) >= 2 and all("analiza" in h for h in ist)
            assert ok == (d / "rep.mp3").exists() and ist[-1]["scor"] >= 0
            assert raport(ist, d / "rep.mp3" if ok else None).startswith("# 👂🧠")
            print(f"creier auditiv: cvintă asprime {c['asprime']}, secunde {sec['asprime']}, "
                  f"buclă {ist[0]['scor']} → {max(h['scor'] for h in ist)} · OK")
        return 0
    if not a.piesa:
        ap.error("dă cel puțin o piesă")
    if a.repara and len(a.piesa) != 1:
        ap.error("--repara merge cu o singură piesă")
    if a.repara and Path(a.repara).resolve() == Path(a.piesa[0]).resolve():
        ap.error("--repara trebuie să fie alt fișier decât piesa (originalul nu se suprascrie)")
    texte, toate = [], []
    for p in a.piesa:
        if a.repara:
            try:
                ist, ok = bucla(p, a.repara, a.stil)
            except (ValueError, subprocess.CalledProcessError) as e:
                print(f"{Path(p).name}: nu pot asculta piesa ({str(e)[:200]})", file=sys.stderr)
                return 1
        else:
            try:
                an = analizeaza(p, a.stil)
            except (ValueError, subprocess.CalledProcessError) as e:
                print(f"{Path(p).name}: nu pot asculta piesa ({str(e)[:200]})", file=sys.stderr)
                return 1
            ist, ok = [{"tura": 0, "scor": 0, "analiza": an, "judecata": judeca(an)}], False
            ist[0]["scor"] = ist[0]["judecata"]["scor"]
        texte.append(raport(ist, a.repara if ok else None))
        toate.append(ist)
        pastrat = max(h["scor"] for h in ist)
        print(f"{Path(p).name}: scor {ist[0]['scor']}/100" + (f" → {pastrat}/100 după reparare, salvat în {a.repara}" if ok else
              (" · nimic reparat (n-a sunat mai bine), fișierul reparat nu s-a scris" if a.repara else "")), file=sys.stderr)
    text = "\n---\n\n".join(texte)
    if a.raport:
        Path(a.raport).write_text(text, encoding="utf-8")
    else:
        print(text)
    if a.json:
        Path(a.json).write_text(json.dumps(toate, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
