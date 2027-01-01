#!/usr/bin/env python3
"""Echilibrul și timpul unui clip: verificările pe care Ochiul (o singură poză) nu le poate face.

1. Tremur: cât „sare” imaginea de la un cadru la altul (zoom-ul lent și panoramarea lină nu se socotesc).
2. Orizont: dacă liniile orizontale (lac, mare, câmpie) sunt strâmbe, în grade.
3. Ritmul tăieturilor: unde se schimbă scena și dacă schimbările cad pe muzică (pe bătaie sau pe început
   de măsură), cât de regulat vin și cât ține o scenă față de tempo.
4. Lumina din final la clipurile de somn: în ultimele 20 de minute, fără lumină albastră puternică
   (cer albastru strălucitor, ecran rece). Sfat, nu regulă medicală: lumina caldă și slabă e mai blândă seara.

Fără biblioteci noi: ffmpeg + numpy. Clipurile lungi (3 ore) se citesc pe bucăți (6 ferestre de 30 s),
iar lumina finală din câte un cadru la 10 s.

  python3 tools/echilibru.py clip.mp4 [--somn] [--json]
  python3 tools/echilibru.py clip.mp4 --repara iesire.mp4     # îndreaptă orizontul, stabilizează, încălzește finalul
  python3 tools/echilibru.py --test
"""
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

LAT = 320                     # lățimea cadrelor analizate (destul pentru mișcare și linii)
FPS = 6
SR = 11025
FEREASTRA = 30                # secunde pe fereastră la clipurile lungi
FERESTRE = 6
FINAL_SOMN = 20 * 60          # ultimele 20 de minute
# praguri (calibrate pe clipurile fabricii: zoom lent 0.02–0.05 %/cadru nu e tremur)
PRAG_TREMUR = 0.25            # % din lățime, abatere medie a mișcării față de mișcarea lină
PRAG_ORIZONT = 1.0            # grade
ROTIRE_MAX = 4.0              # peste atât, --repara nu rotește singur (poate fi o pantă adevărată): decide omul
PRAG_PE_RITM = 0.18           # o tăietură e „pe muzică” dacă e la cel mult 18 % dintr-o bătaie de o bătaie
PRAG_ALBASTRU = 0.40          # B / (R+G+B) peste asta = lumină rece
PRAG_LUMINA = 0.42            # luminozitate medie (0–1) peste asta = cadru strălucitor


def _f(p):
    """Calea pentru ffmpeg: absolută, cu „file:” (un nume care începe cu „-” sau are „:” nu devine opțiune)."""
    return "file:" + str(Path(p).resolve())


def durata(p):
    r = subprocess.run(["ffprobe", "-v", "error", *INTRARE, "-show_entries", "format=duration", "-of", "csv=p=0", _f(p)],
                       capture_output=True, text=True, timeout=60)
    try:
        return float(r.stdout.strip())
    except ValueError:
        raise SystemExit(f"{p}: nu e un clip pe care ffprobe îl poate citi ({r.stderr.strip()[:160]})")


INTRARE = ["-protocol_whitelist", "file"]      # un clip străin (ex. listă HLS) nu poate trage alte fișiere sau adrese
_INALTIMI = {}


def _inaltime(p, lat):
    """Înălțimea cadrului micșorat la `lat`, așa cum îl dă ffmpeg (care ține cont de rotația din telefon)."""
    cheie = (str(p), lat)
    if cheie not in _INALTIMI:
        r = subprocess.run(["ffmpeg", "-v", "error", *INTRARE, "-i", _f(p), "-frames:v", "1",
                            "-vf", f"scale={lat}:-2:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                           capture_output=True, timeout=120)
        if not r.stdout:
            raise SystemExit(f"{p}: nu are imagine (pistă video) pe care ffmpeg s-o poată citi")
        _INALTIMI[cheie] = len(r.stdout) // lat
    return _INALTIMI[cheie]


def cadre(p, start, cat, fps=FPS, culoare=False, lat=LAT):
    """Cadrele dintre start și start+cat, micșorate la `lat` px (gri sau RGB), ca numpy (n, h, w[, 3])."""
    hh = _inaltime(p, lat)
    pix = "rgb24" if culoare else "gray"
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{cat:.3f}", *INTRARE, "-i", _f(p),
                        "-vf", f"fps={fps},scale={lat}:{hh}:flags=area", "-f", "rawvideo", "-pix_fmt", pix, "-"],
                       capture_output=True, timeout=600)
    k = 3 if culoare else 1
    n = len(r.stdout) // (lat * hh * k)
    a = np.frombuffer(r.stdout[:n * lat * hh * k], np.uint8)
    return a.reshape((n, hh, lat, 3) if culoare else (n, hh, lat)).astype(np.float32)


def sunet(p, start, cat):
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{cat:.3f}", *INTRARE, "-i", _f(p),
                        "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, timeout=600)
    return np.frombuffer(r.stdout[:len(r.stdout) // 4 * 4], np.float32)


# ------------------------------------------------------------------ tremur
def deplasare(a, b):
    """Cu cât s-a mutat b față de a (dx, dy în pixeli), prin corelație de fază (FFT)."""
    fer = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    A, B = np.fft.fft2((a - a.mean()) * fer), np.fft.fft2((b - b.mean()) * fer)
    R = A * np.conj(B)
    c = np.fft.ifft2(R / (np.abs(R) + 1e-6)).real
    y, x = np.unravel_index(np.argmax(c), c.shape)
    h, w = c.shape
    # rafinare sub-pixel (parabolă prin vecini)
    def sub(m, z, p):
        st, dr = m[(p - 1) % z], m[(p + 1) % z]
        d = st - 2 * m[p] + dr
        return p + (0.5 * (st - dr) / d if abs(d) > 1e-9 else 0)
    fx, fy = sub(c[y], w, x), sub(c[:, x], h, y)
    fx = fx - w if fx > w / 2 else fx
    fy = fy - h if fy > h / 2 else fy
    return -fx, -fy, float(c[y, x])                   # al treilea: cât de sigură e potrivirea (mic la tăieturi)


def tremur(fr, fps=FPS):
    """Tremurul = mișcarea care nu e lină: deplasările cadru-cu-cadru minus media lor pe ~1 s.
    Întoarce (tremur în % din lățime, mișcarea lină medie în % pe secundă)."""
    if len(fr) < 4:
        return 0.0, 0.0
    r = np.array([deplasare(fr[i], fr[i + 1]) for i in range(len(fr) - 1)])
    d, sigur = r[:, :2], r[:, 2]
    # la o tăietură două cadre diferite dau o „deplasare” la întâmplare: perechile nesigure se scot din calcul
    dif = np.array([np.abs(fr[i] - fr[i + 1]).mean() for i in range(len(fr) - 1)])
    rau = (sigur < 0.08) | (dif > max(12.0, 6 * np.median(dif)))
    if rau.all():
        return 0.0, 0.0
    for j in (0, 1):
        d[rau, j] = np.interp(np.flatnonzero(rau), np.flatnonzero(~rau), d[~rau, j])
    k = max(3, int(fps) | 1)
    lin = np.stack([np.convolve(np.pad(d[:, j], k // 2, mode="edge"), np.ones(k) / k, "valid") for j in (0, 1)], 1)
    abatere = np.hypot(*(d - lin).T)[~rau]
    abatere = np.sort(abatere)[:max(1, int(len(abatere) * 0.9))]   # media fără cele mai mari 10 % (scăpări rare)
    w = fr.shape[2]
    return float(np.mean(abatere) / w * 100), float(np.mean(np.hypot(*lin.T)) * fps / w * 100)


# ------------------------------------------------------------------ orizont
def unghi_orizont(g):
    """Unghiul celei mai lungi linii aproape orizontale dintr-un cadru gri, în grade (+ = urcă spre dreapta).
    Ca o transformată Hough mică: pentru fiecare unghi între −12° și +12°, punctele de muchie se proiectează
    pe perpendiculară; unghiul la care cele mai multe cad pe aceeași linie câștigă (merge și pe linii „în trepte”).
    None când nu e nicio linie orizontală lungă (pădure, prim-plan)."""
    gx = np.zeros_like(g)
    gy = np.zeros_like(g)
    gx[:, 1:-1] = g[:, 2:] - g[:, :-2]
    gy[1:-1, :] = g[2:, :] - g[:-2, :]
    mag = np.hypot(gx, gy)
    m = (mag > max(np.percentile(mag, 95), 20)) & (np.abs(gy) > 1.5 * np.abs(gx))
    m[:3], m[-3:], m[:, :3], m[:, -3:] = False, False, False, False
    ys, xs = np.nonzero(m)
    h, w = g.shape
    if len(xs) < w * 0.5:
        return None
    if len(xs) > 30000:
        sel = np.random.default_rng(0).choice(len(xs), 30000, replace=False)
        ys, xs = ys[sel], xs[sel]
    cel_mai_bun, ung_bun = 0, None
    for u in np.arange(-12, 12.01, 0.25):
        r = ys - xs * np.tan(np.radians(u))
        hist = np.bincount((r - r.min()).astype(int))
        v = int(np.convolve(hist, [1, 1, 1], "same").max())
        if v > cel_mai_bun:
            cel_mai_bun, ung_bun = v, u
    if cel_mai_bun < w * 0.8:                          # un orizont trece prin aproape tot cadrul
        return None
    # și desparte două zone diferite (cer / apă, cer / câmp), nu e doar o creangă sau o țeavă
    t = np.tan(np.radians(ung_bun))
    r = ys - xs * t
    hist = np.convolve(np.bincount((r - r.min()).astype(int)), [1, 1, 1], "same")
    r0 = r.min() + int(np.argmax(hist))
    xx = np.arange(w)
    linie = r0 + xx * t
    sus = [g[int(y) - k, x] for x, y in zip(xx, linie) for k in (4, 6, 8) if 0 <= int(y) - k < h]
    jos = [g[int(y) + k, x] for x, y in zip(xx, linie) for k in (4, 6, 8) if 0 <= int(y) + k < h]
    if not sus or not jos or abs(np.mean(sus) - np.mean(jos)) < 12:
        return None
    return float(-ung_bun)                             # în poză y crește în jos: „urcă spre dreapta” = pantă negativă


# ------------------------------------------------------------------ tăieturi și muzică
def taieturi(fr, fps=FPS, start=0.0):
    """Momentele în care se schimbă scena (tăietură sau trecere lină), în secunde.
    Măsoară cât de diferit e cadrul față de cel de acum ~1 s (histogramă + diferență de pixeli)."""
    if len(fr) < fps * 2:
        return []
    k = max(1, int(fps * 0.75))
    mici = fr[:, ::4, ::4]
    hist = np.stack([np.histogram(f, bins=32, range=(0, 256))[0] / f.size for f in mici])
    dif = np.zeros(len(fr))
    for i in range(k, len(fr)):
        dif[i] = 0.5 * np.abs(hist[i] - hist[i - k]).sum() + np.abs(mici[i] - mici[i - k]).mean() / 64
    gasite, ultima = [], -1e9
    baza = np.median(dif[k:]) if len(dif) > k else 0
    prag = max(0.22, baza * 4)
    i = k
    while i < len(dif):
        if dif[i] > prag:
            j = i
            while j + 1 < len(dif) and dif[j + 1] > prag:
                j += 1
            centru = (i + j) / 2 - k / 2                 # mijlocul trecerii
            t = start + centru / fps
            if t - ultima > 1.5:
                gasite.append(round(t, 2))
                ultima = t
            i = j + 1
        else:
            i += 1
    return gasite


def anvelopa(x, hop=256):
    """Unde pornesc notele (flux spectral), câte o valoare la `hop` eșantioane."""
    n = 1024
    if len(x) < n * 2:
        return np.zeros(1), SR / hop
    cadre_a = np.lib.stride_tricks.sliding_window_view(x, n)[::hop] * np.hanning(n)
    S = np.log1p(np.abs(np.fft.rfft(cadre_a, axis=1)) * 10)
    flux = np.maximum(0, np.diff(S, axis=0)).sum(1)
    flux = np.concatenate([[0], flux])
    flux -= np.convolve(flux, np.ones(16) / 16, "same")
    return np.maximum(flux, 0), SR / hop


def tempo_si_faza(env, rata):
    """Tempo (bătăi/min) și faza (secunda primei bătăi) din anvelopă. Arpegiile în optimi dau dublul tempoului:
    îl înjumătățim cât timp și jumătatea are o periodicitate puternică (ca la Urechea)."""
    if len(env) < rata * 6 or env.std() < 1e-6:
        return None, None, 0.0
    e = env - env.mean()
    ac = np.correlate(e, e, "full")[len(e) - 1:]
    ac /= ac[0] + 1e-9
    lo, hi = int(rata * 60 / 180), int(rata * 60 / 40)
    hi = min(hi, len(ac) // 2 - 1)
    if hi <= lo:
        return None, None, 0.0
    j = lo + int(np.argmax(ac[lo:hi]))
    claritate = float(ac[j])
    while 60 * rata / j > 110 and 2 * j < len(ac) and ac[2 * j] > 0.7 * ac[j]:
        j *= 2
    bpm = 60 * rata / j
    per = j
    scor = [env[f::per].sum() for f in range(per)]
    faza = int(np.argmax(scor)) / rata
    return round(bpm, 1), faza, claritate


def pe_ritm(t_taieturi, bpm, faza):
    """Pentru fiecare tăietură: la ce fracțiune dintr-o bătaie e de cea mai apropiată bătaie (0 = fix pe ea)."""
    if not bpm:
        return []
    b = 60 / bpm
    return [round(abs(((t - faza) / b + 0.5) % 1 - 0.5), 3) for t in t_taieturi]


def taieturi_pe_ritm(lungime, bpm, faza=0.0, scena=12.0, masura=4):
    """Unde să cadă tăieturile ca să fie pe muzică: la început de măsură, cât mai aproape de `scena` secunde.
    Pentru montaj (make_video/fabrica): întoarce momentele în secunde."""
    m = 60 / bpm * masura
    pas = max(1, round(scena / m)) * m
    t, rez = faza + pas, []
    while t < lungime - pas / 3:
        rez.append(round(t, 3))
        t += pas
    return rez


# ------------------------------------------------------------------ lumina din final (somn)
def lumina_finala(p, d, final=FINAL_SOMN, pas=10):
    """Ultimele `final` secunde: câte un cadru la `pas` s; albastru (B/(R+G+B)) și luminozitate (0–1)."""
    start = max(0.0, d - final)
    if d - start > 120:                       # clip lung (4K): câte un salt la fiecare moment, nu 20 de minute decodate
        pas = max(pas, 20)
        bucati = [cadre(p, t, 0.5, fps=2, culoare=True, lat=160)[:1] for t in np.arange(start, d - 1, pas)]
        fr = np.concatenate([b for b in bucati if len(b)]) if any(len(b) for b in bucati) else np.zeros((0,))
    else:
        fr = cadre(p, start, d - start, fps=1 / pas, culoare=True, lat=160)
    if not len(fr):
        return None
    s = fr.sum(-1) + 1e-3
    alb = (fr[..., 2] / s).mean((1, 2))
    lum = (0.2126 * fr[..., 0] + 0.7152 * fr[..., 1] + 0.0722 * fr[..., 2]).mean((1, 2)) / 255
    # zona cea mai albastră și luminoasă din cadru (un cer albastru strălucitor sus, de exemplu)
    mov = ((fr[..., 2] - fr[..., 0]) / 255 * (fr.mean(-1) / 255)).reshape(len(fr), -1)
    varf = np.percentile(mov, 95, axis=1)
    rele = [i for i in range(len(fr)) if (alb[i] > PRAG_ALBASTRU and lum[i] > PRAG_LUMINA * 0.6) or varf[i] > 0.28]
    return {"de_la": round(start, 1), "pana_la": round(d, 1), "cadre": len(fr), "albastru_mediu": round(float(alb.mean()), 3),
            "lumina_medie": round(float(lum.mean()), 3), "varf_albastru": round(float(varf.max()), 3),
            "cadre_reci": len(rele), "momente_reci": [round(start + i * pas) for i in rele[:8]],
            "ok": len(rele) <= max(1, len(fr) * 0.1)}


# ------------------------------------------------------------------ tot
def orizont(unghiuri):
    """Orizontul clipului din unghiurile cadrelor: doar unghiuri mici (peste 6° e o creangă, o țeavă, un acoperiș,
    nu un orizont strâmb) și doar dacă majoritatea cadrelor măsurate sunt de acord."""
    u = np.array([x for x in unghiuri if abs(x) <= 6])
    if len(u) < 3 or len(u) < 0.5 * len(unghiuri):
        return None
    med = float(np.median(u))
    return round(med, 2) if np.mean(np.abs(u - med) <= 0.75) >= 0.6 else None


def ferestre(d):
    if d <= FEREASTRA * FERESTRE * 1.2:
        return [(0.0, d)]
    return [(d * (i + 0.5) / FERESTRE - FEREASTRA / 2, FEREASTRA) for i in range(FERESTRE)]


def analizeaza(p, somn=None):
    d = durata(p)
    somn = somn if somn is not None else bool(__import__("re").search(r"sleep|somn|noapte|night", Path(p).name, 2))
    tr, lin, unghiuri, toate_t, rit, tempouri = [], [], [], [], [], []
    for st, cat in ferestre(d):
        fr = cadre(p, st, cat)
        if not len(fr):
            continue
        a, b = tremur(fr)
        tr.append(a)
        lin.append(b)
        unghiuri += [u for u in (unghi_orizont(f) for f in fr[::FPS * 2]) if u is not None]
        t = taieturi(fr, start=st)
        toate_t += t
        x = sunet(p, st, cat)
        if len(x) > SR * 6:
            env, rata = anvelopa(x)
            bpm, faza, clar = tempo_si_faza(env, rata)
            if bpm and clar > 0.15:
                tempouri.append(bpm)
                rit += pe_ritm([u - st for u in t], bpm, faza)
    rez = {"fisier": str(p), "durata": round(d, 1), "somn": somn,
           "tremur": round(max(tr), 3) if tr else None, "miscare_lina": round(float(np.mean(lin)), 3) if lin else None,
           "orizont": orizont(unghiuri),
           "taieturi": toate_t[:40], "tempo": round(float(np.median(tempouri)), 1) if tempouri else None}
    if len(toate_t) >= 2:
        interv = np.diff(toate_t)
        if len(ferestre(d)) > 1:
            interv = interv[interv < FEREASTRA]          # între ferestre nu e un interval adevărat
        rez["scena_medie"] = round(float(interv.mean()), 1) if len(interv) else None
        rez["regularitate"] = round(float(interv.std() / interv.mean()), 2) if len(interv) > 1 else None
    rez["pe_muzica"] = round(float(np.mean([r <= PRAG_PE_RITM for r in rit])), 2) if rit else None
    rez["lumina_finala"] = lumina_finala(p, d) if somn else None
    rez["probleme"], rez["sfaturi"] = verdict(rez)
    return rez


def verdict(r):
    pr, sf = [], []
    if r["tremur"] is not None and r["tremur"] > PRAG_TREMUR:
        pr.append(f"imaginea tremură ({r['tremur']:.2f} % din lățime pe cadru)")
        sf.append("stabilizează (deshake) sau folosește mișcare de cameră mai lentă")
    if r["orizont"] is not None and abs(r["orizont"]) > PRAG_ORIZONT:
        pr.append(f"orizontul e strâmb cu {abs(r['orizont']):.1f}° ({'urcă' if r['orizont'] > 0 else 'coboară'} spre dreapta)")
        sf.append(f"rotește cu {abs(r['orizont']):.1f}° {'în sensul acelor' if r['orizont'] > 0 else 'invers acelor'} "
                  "de ceasornic și taie puțin marginile (--repara o face singur)")
    if r["pe_muzica"] is not None and r["pe_muzica"] < 0.5 and len(r["taieturi"]) >= 3:
        pr.append(f"doar {r['pe_muzica'] * 100:.0f} % din schimbările de scenă cad pe bătaia muzicii")
        if r["tempo"]:
            sf.append(f"pune trecerile la început de măsură: la {r['tempo']:.0f} bpm o măsură are "
                      f"{240 / r['tempo']:.1f} s (taieturi_pe_ritm)")
    if r.get("regularitate") is not None and r["regularitate"] > 0.8:
        pr.append("scenele au lungimi foarte diferite (ritmul pare întâmplător)")
        sf.append("dă scenelor lungimi apropiate, de exemplu câte 2–4 măsuri (taieturi_pe_ritm)")
    if r.get("scena_medie") is not None and r["scena_medie"] < 4 and r["somn"]:
        pr.append(f"scenele se schimbă prea des pentru un clip de somn (la {r['scena_medie']:.1f} s)")
        sf.append("la somn: scene de cel puțin 10–20 s și treceri lungi, moi")
    lf = r.get("lumina_finala")
    if lf and not lf["ok"]:
        pr.append(f"în ultimele 20 de minute sunt {lf['cadre_reci']} cadre cu lumină albastră puternică")
        sf.append("încălzește finalul (colortemperature ~3000 K) și scade puțin lumina; "
                  "sau alege poze de seară/noapte caldă pentru ultimele scene")
    return pr, sf


def filtre_reparatie(r, d=None):
    """Lanțul ffmpeg care repară ce s-a găsit: rotire + tăiere pentru orizont, deshake pentru tremur,
    lumină caldă și puțin mai slabă în ultimele 20 de minute la somn (trecere lină de 60 s)."""
    f = []
    if r["tremur"] is not None and r["tremur"] > PRAG_TREMUR:
        f.append("deshake=rx=64:ry=64")                    # căutare mai largă (implicit 16 px, prea puțin la 4K)
    if r["orizont"] is not None and PRAG_ORIZONT < abs(r["orizont"]) <= ROTIRE_MAX:
        u = math.radians(r["orizont"])                        # la ffmpeg, unghiul pozitiv rotește în sensul acelor
        z = abs(math.sin(u)) * 16 / 9 + abs(math.cos(u))        # cât mărim ca să nu apară colțuri negre
        f.append(f"rotate={u:.5f}:fillcolor=black,scale=iw*{z:.4f}:ih*{z:.4f},crop=iw/{z:.4f}:ih/{z:.4f}")
    lf = r.get("lumina_finala")
    if lf and not lf["ok"]:
        t0, trepte = lf["de_la"], 10
        rampa = min(120.0, max(4.0, (lf["pana_la"] - t0) / 4))   # 2 minute de trecere (mai puțin la clipuri scurte)
        # colortemperature nu primește expresii de timp: 10 trepte mici (câte 12 s), apoi plin până la final
        for i in range(trepte):
            a, b = t0 + rampa * i / trepte, t0 + rampa * (i + 1) / trepte
            f.append(f"colortemperature=temperature=3000:mix={0.7 * (i + 1) / (trepte + 1):.3f}"
                     f":enable='between(t,{a:.2f},{b:.2f})'")
        f.append(f"colortemperature=temperature=3000:mix=0.7:enable='gte(t,{t0 + rampa:.2f})'")
        f.append(f"eq=brightness='-0.04*min(1,max(0,(t-{t0:.1f})/{rampa:.0f}))':eval=frame")
    return ",".join(f)


def text_ro(r):
    rand = [f"{Path(r['fisier']).name}: {r['durata'] / 60:.1f} min"]
    rand.append(f"  tremur: {r['tremur']:.2f} %/cadru (prag {PRAG_TREMUR}) · mișcare lină {r['miscare_lina']:.2f} %/s"
                if r["tremur"] is not None else "  tremur: nu s-a putut măsura")
    rand.append(f"  orizont: {r['orizont']:+.1f}°" if r["orizont"] is not None else "  orizont: fără linii orizontale clare")
    rand.append(f"  schimbări de scenă: {len(r['taieturi'])}"
                + (f", o scenă ~{r['scena_medie']} s" if r.get("scena_medie") else "")
                + (f", tempo {r['tempo']:.0f} bpm" if r["tempo"] else "")
                + (f", pe muzică {r['pe_muzica'] * 100:.0f} %" if r["pe_muzica"] is not None else ""))
    if r["lumina_finala"]:
        lf = r["lumina_finala"]
        rand.append(f"  lumina din ultimele 20 min: albastru {lf['albastru_mediu']}, lumină {lf['lumina_medie']}, "
                    f"cadre reci {lf['cadre_reci']}/{lf['cadre']} → {'bine' if lf['ok'] else 'prea rece'}")
    rand += [f"  ⚠ {p}" for p in r["probleme"]] + [f"  → {s}" for s in r["sfaturi"]]
    if not r["probleme"]:
        rand.append("  ✓ echilibrat")
    return "\n".join(rand)


# ------------------------------------------------------------------ test
def _scrie_clip(cale, cadre_rgb, fps, audio=None):
    h, w = cadre_rgb[0].shape[:2]
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps),
           "-i", "-"]
    if audio is not None:
        aud = Path(str(cale) + ".f32")
        aud.write_bytes(audio.astype(np.float32).tobytes())
        cmd += ["-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", str(aud)]
    cmd += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-shortest", _f(cale)]
    subprocess.run(cmd, input=np.stack(cadre_rgb).astype(np.uint8).tobytes(), check=True, timeout=300)


def test():
    import tempfile
    rng = np.random.default_rng(5)
    W, H, fps, sec = 480, 270, 12, 24
    # o „lume” mare: cer, munți cu linie de orizont, apă texturată; 4 scene cu alte culori
    yy, xx = np.mgrid[0:H * 2, 0:W * 2].astype(np.float32)
    def lume(nuanta, inclinare=0.0, sus=0):
        hz = H + sus + np.tan(np.radians(inclinare)) * (xx - W)      # fiecare scenă cu altă geometrie (tăieturi adevărate)
        a = np.zeros((H * 2, W * 2, 3), np.float32)
        cer = yy < hz
        a[cer] = np.array([90, 140, 230]) * nuanta
        a[~cer] = np.array([30, 80, 110]) * nuanta
        a += rng.normal(0, 18, a.shape) * (~cer)[..., None]
        a += 40 * np.sin(xx / 23)[..., None] * (yy < hz - 40)[..., None] * 0.3
        return np.clip(a, 0, 255)
    nuante = [np.array(v) for v in ([1, 1, 1], [1.3, .8, .6], [.7, 1.2, .8], [1.1, 1.1, .5])]
    beat = 60 / 75                                      # muzică la 75 bpm; o scenă = 2 măsuri (6.4 s)
    scena = 8 * beat

    def fa(tremura, inclinare, pe_bataie):
        lumi = [lume(n, inclinare, sus) for n, sus in zip(nuante, (0, -50, 40, -25))]
        fr = []
        decalaj = 0.0 if pe_bataie else 0.5 * beat
        for i in range(fps * sec):
            t = i / fps
            k = int(max(0, t - decalaj) // scena) % 4
            dx, dy = 20 + i, H / 2                       # panoramare lentă, 1 px pe cadru (nu e tremur)
            if tremura:
                dx, dy = dx + rng.normal(0, 3.5), dy + rng.normal(0, 3.5)
            fr.append(lumi[k][int(dy):int(dy) + H, int(dx):int(dx) + W])
        n = SR * sec
        aud = rng.normal(0, 0.002, n).astype(np.float32)
        for b in np.arange(0, sec, beat):                # o notă de pian (atac + coadă) pe fiecare bătaie
            i0 = int(b * SR)
            L = min(int(SR * 0.5), n - i0)
            aud[i0:i0 + L] += 0.4 * np.sin(2 * np.pi * 440 * np.arange(L) / SR) * np.exp(-np.arange(L) / (SR * 0.08))
        return fr, aud

    with tempfile.TemporaryDirectory() as d:
        bun = Path(d) / "bun.mp4"
        fr, aud = fa(False, 0.0, True)
        _scrie_clip(bun, fr, fps, aud)
        rb = analizeaza(bun, somn=False)
        rau = Path(d) / "rau.mp4"
        fr, aud = fa(True, 4.0, False)
        _scrie_clip(rau, fr, fps, aud)
        rr = analizeaza(rau, somn=False)
        assert rb["tremur"] < PRAG_TREMUR < rr["tremur"], (rb["tremur"], rr["tremur"])
        assert abs(rb["orizont"] or 0) < 0.6 and abs((rr["orizont"] or 0) + 4) < 1.2, (rb["orizont"], rr["orizont"])
        assert len(rb["taieturi"]) == 3 and all(abs(t - (i + 1) * scena) < 0.5 for i, t in enumerate(rb["taieturi"])), rb["taieturi"]
        assert rb["tempo"] and abs(rb["tempo"] - 75) < 3, rb["tempo"]
        assert rb["pe_muzica"] >= 0.66 and rr["pe_muzica"] <= 0.34, (rb["pe_muzica"], rr["pe_muzica"])
        assert not rb["probleme"] and len(rr["probleme"]) >= 3, (rb["probleme"], rr["probleme"])
        f = filtre_reparatie(rr)
        assert "deshake" in f and "rotate=" in f, f
        rep = Path(d) / "reparat.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", _f(rau), "-vf", f, "-c:a", "copy", _f(rep)],
                       check=True, timeout=300)
        r2 = analizeaza(rep, somn=False)
        assert abs(r2["orizont"] or 0) < 1.0, ("după rotire orizontul trebuie drept", r2["orizont"])
        # somn: final cu cer albastru strălucitor vs final cald și întunecat
        rece = [np.full((90, 160, 3), (110, 170, 255), np.uint8)] * 30
        cald = [np.full((90, 160, 3), (70, 40, 20), np.uint8)] * 30
        for nume, c, astept in (("rece_sleep.mp4", rece, False), ("cald_sleep.mp4", cald, True)):
            _scrie_clip(Path(d) / nume, c, 1)
            lf = lumina_finala(Path(d) / nume, durata(Path(d) / nume), pas=2)
            assert lf["ok"] is astept, (nume, lf)
        rs = analizeaza(Path(d) / "rece_sleep.mp4")      # „sleep” în nume → verificarea luminii pornește singură
        assert rs["somn"] and rs["lumina_finala"] and "colortemperature" in filtre_reparatie(rs)
        cald_rep = Path(d) / "rece_reparat.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", _f(Path(d) / "rece_sleep.mp4"), "-vf",
                        filtre_reparatie(rs), _f(cald_rep)], check=True, timeout=120)
        assert lumina_finala(cald_rep, durata(cald_rep), pas=2)["albastru_mediu"] < rs["lumina_finala"]["albastru_mediu"] - 0.03
    t = taieturi_pe_ritm(60, 75, 0.2, scena=12)
    assert t and all(abs(((x - 0.2) / (240 / 75)) % 1) < 1e-6 or abs(((x - 0.2) / (240 / 75)) % 1 - 1) < 1e-6 for x in t), t
    print(f"TEST OK: tremur {rb['tremur']:.2f} → {rr['tremur']:.2f} %, orizont {rr['orizont']:+.1f}° găsit și îndreptat "
          f"({r2['orizont']}), tăieturi la {rb['taieturi']} pe {rb['tempo']} bpm ({rb['pe_muzica'] * 100:.0f} % vs "
          f"{rr['pe_muzica'] * 100:.0f} %), finalul albastru prins și încălzit")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("clip", nargs="?")
    ap.add_argument("--somn", action="store_true", default=None, help="verifică lumina din ultimele 20 de minute")
    ap.add_argument("--fara-somn", dest="somn", action="store_false", help="nu verifica lumina finală (ex. „night” în nume)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--repara", metavar="IESIRE", help="scrie clipul reparat (re-encodare; la 3 ore 4K durează)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.clip:
        ap.error("dă un clip sau --test")
    if not Path(a.clip).is_file():
        raise SystemExit(f"{a.clip}: nu există")
    r = analizeaza(a.clip, a.somn)
    print(json.dumps(r, ensure_ascii=False, indent=1) if a.json else text_ro(r))
    if a.repara:
        if Path(a.repara).resolve() == Path(a.clip).resolve():
            raise SystemExit("--repara trebuie să fie alt fișier decât clipul")
        f = filtre_reparatie(r)
        if not f:
            print("nimic de reparat")
            return
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", _f(a.clip), "-vf", f, "-c:a", "copy",
                        "-c:v", "libx264", "-crf", "18", "-preset", "medium", _f(a.repara)], check=True)
        print(f"{a.repara}: reparat ({f.split('=')[0]}…)")


if __name__ == "__main__":
    main()
