#!/usr/bin/env python3
"""Urechea: agentul care ascultă o piesă și o respinge dacă nu sună bine.

Verifică (pe sunet, deci merge pentru orice piesă: compozitor, Lyria, ACE-Step sau încărcată):
  - note rare:   cea mai lungă distanță între două note noi și câte note noi pe secundă (măcar 1,8).
                 Note rare = piesa sună „întinsă” (ce a auzit Igor la compozitorul vechi).
  - taceri:      bucăți de liniște de peste 2 s.
  - tarie:       LUFS integrat (ținta −18 pentru muzica calmă, −21 pentru modul „Somn”: --somn).
  - varf:        vârful maxim (sub −1 dBFS, altfel distorsionează pe telefon).
  - stereo:      corelația stânga/dreapta (sub 0 = sunetul „fuge” din centru; peste 0,97 = practic mono).
  - durata:      măcar 60 s.

  python3 tools/urechea.py piesa.wav [alta.wav ...]       # tipărește verdictul (JSON) pentru fiecare
  python3 tools/urechea.py --somn piesa.wav               # cu limitele modului „Somn” (mai încet, mai rar)
  python3 tools/urechea.py --terapeutic piesa.wav         # ambient: note rare, dar fără liniște
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 22050
# limitele folosite de fabrică înainte de egalizare: tăria și vârful se egalizează oricum după control
LIMITE_FABRICA = {"lufs_min": -60, "lufs_max": 0, "varf_max": 3, "stereo_min": -0.1, "stereo_max": 1.01}
# muzica de somn: mai încet și mai rar (dar tot fără goluri), vârf mai jos
LIMITE_SOMN = {"pauza_note_max": 2.0, "note_pe_secunda_min": 1.2, "lufs_min": -25.0, "lufs_max": -18.0, "varf_max": -2.0}
# muzica terapeutică (ambient): notele sunt rare prin natura ei, dar fundalul nu are voie să tacă
LIMITE_TERAPEUTIC = {"pauza_note_max": 15.0, "note_pe_secunda_min": 0.2, "lufs_min": -24.0, "lufs_max": -16.0, "varf_max": -1.5}
# muzica zen (flaut de bambus, erhu, guzheng): note lungi care respiră, ca la canalele mari de gen; partitura nu are
# goluri peste 1,5 s, dar ciupiturile moi de guzheng de sub flaut nu se aud mereu ca „note noi”, de aici limita mai largă
LIMITE_ZEN = {"pauza_note_max": 3.5, "note_pe_secunda_min": 1.0, "lufs_min": -23.0, "lufs_max": -16.0, "varf_max": -1.5}
# handpan (învățat de la Malte Marten, Yatao): bătăi care respiră, cu mici opriri la capăt de frază; cu violoncel sau
# nai deasupra notele sunt mai lungi
LIMITE_HANDPAN = {"pauza_note_max": 4.0, "note_pe_secunda_min": 0.8, "lufs_min": -23.0, "lufs_max": -15.0, "varf_max": -1.5}
# noapte (cer înstelat): notele de deasupra au atac lent (estompate) și Urechea le aude rar ca „note noi”;
# fundalul și praful de clopoței nu tac niciodată (liniștea o verifică tacere_max)
LIMITE_NOAPTE = {"pauza_note_max": 25.0, "note_pe_secunda_min": 0.1, "lufs_min": -24.0, "lufs_max": -16.0, "varf_max": -1.5}
LIMITE = {"pauza_note_max": 1.6, "note_pe_secunda_min": 1.8, "tacere_max": 2.0, "lufs_min": -24.0, "lufs_max": -13.0, "varf_max": -0.8,
          "stereo_min": 0.0, "stereo_max": 0.97, "durata_min": 60.0}


def citeste(cale):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(cale), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2)


def atacuri(m):
    """Momentele în care începe o notă nouă, în secunde. Energia se împarte pe semitonuri (36…99), așa că
    se aude și o notă legată (vioară, flaut) care schimbă doar înălțimea, nu numai loviturile de pian."""
    n, hop = 4096, 512
    if len(m) < n * 2:
        return np.array([])
    f = np.fft.rfftfreq(n, 1 / SR)
    semiton = np.round(69 + 12 * np.log2(np.maximum(f, 1) / 440)).astype(int)
    benzi = [np.nonzero(semiton == k)[0] for k in range(36, 100)]
    fer = np.hanning(n).astype(np.float32)
    toate = np.lib.stride_tricks.sliding_window_view(m.astype(np.float32), n)[::hop]
    parti = []
    for i in range(0, len(toate), 1500):                # pe bucăți: memorie mică și la piese de o oră
        X = np.abs(np.fft.rfft(toate[i:i + 1500] * fer, axis=1)).astype(np.float32)
        parti.append(np.stack([X[:, b].sum(1) for b in benzi], 1))
    B = np.concatenate(parti)
    L = 20 * np.log10(B + 1e-6)
    L = np.maximum(L, L.max() - 60)                     # sub −60 dB nu mai contează
    flux = np.maximum(0, np.diff(L, axis=0)).sum(1)
    flux = np.convolve(flux, np.ones(3) / 3, mode="same")
    w = int(1.5 * SR / hop)
    prag = np.array([np.median(flux[max(0, i - w):i + w]) for i in range(len(flux))]) * 1.5
    vf = [i for i in range(1, len(flux) - 1) if flux[i] > prag[i] and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1]]
    return (np.array(vf) + 1) * hop / SR


def tarie(cale):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(cale), "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", r)
    p = re.findall(r"Peak:\s+(-?[\d.]+|-inf) dBFS", r)
    return (float(i[-1]) if i else -99.0), (float(p[-1]) if p and p[-1] != "-inf" else -99.0)


def asculta(cale, limite=None):
    lim = {**LIMITE, **(limite or {})}
    x = citeste(cale)
    m = x.mean(1)
    durata = len(m) / SR
    # pauzele dintre note, fără primele/ultimele 5 s (intrarea și stingerea sunt voit liniștite)
    at = atacuri(m)
    at_in = np.concatenate([[5.0], at[(at > 5) & (at < durata - 8)], [max(5.0, durata - 8)]])
    pauza = float(np.max(np.diff(at_in))) if len(at_in) > 1 else durata
    # liniștea: ferestre de 0,5 s sub −45 dBFS, cea mai lungă serie
    w = int(0.5 * SR)
    rms = np.sqrt(np.mean(m[: len(m) // w * w].reshape(-1, w) ** 2, axis=1) + 1e-12)
    linistit = 20 * np.log10(rms) < -45
    seria, cea_mai_lunga = 0, 0
    for v in linistit[10:-16]:            # fără intrare și final
        seria = seria + 1 if v else 0
        cea_mai_lunga = max(cea_mai_lunga, seria)
    tacere = cea_mai_lunga * 0.5
    corel = float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]) if np.std(x[:, 0]) > 0 and np.std(x[:, 1]) > 0 else 1.0
    lufs, varf = tarie(cale)
    probleme = []
    if durata < lim["durata_min"]:
        probleme.append(f"prea scurtă ({durata:.0f} s)")
    if pauza > lim["pauza_note_max"]:
        probleme.append(f"note rare: o pauză de {pauza:.1f} s între note (limita {lim['pauza_note_max']} s)")
    dens = len(at_in) / max(1.0, durata - 13)
    if dens < lim["note_pe_secunda_min"]:
        probleme.append(f"prea puține note: {dens:.2f} pe secundă (bine: cel puțin {lim['note_pe_secunda_min']})")
    if tacere > lim["tacere_max"]:
        probleme.append(f"liniște de {tacere:.1f} s")
    if not lim["lufs_min"] <= lufs <= lim["lufs_max"]:
        probleme.append(f"tărie {lufs:.1f} LUFS (bine: {lim['lufs_min']} … {lim['lufs_max']})")
    if varf > lim["varf_max"]:
        probleme.append(f"vârf {varf:.1f} dBFS (poate distorsiona)")
    if not lim["stereo_min"] <= corel <= lim["stereo_max"]:
        probleme.append(f"stereo ciudat (corelație {corel:.2f})")
    return {"fisier": Path(cale).name, "ok": not probleme, "probleme": probleme, "durata": round(durata),
            "pauza_note_max": round(pauza, 2), "note_pe_secunda": round(dens, 2),
            "tacere_max": tacere, "lufs": lufs, "varf_db": varf, "stereo": round(corel, 2)}


if __name__ == "__main__":
    alese = (LIMITE_SOMN if "--somn" in sys.argv[1:] else LIMITE_TERAPEUTIC if "--terapeutic" in sys.argv[1:]
             else LIMITE_ZEN if "--zen" in sys.argv[1:] else LIMITE_HANDPAN if "--handpan" in sys.argv[1:]
             else LIMITE_NOAPTE if "--noapte" in sys.argv[1:] else None)
    rez = [asculta(f, alese) for f in sys.argv[1:] if f not in ("--somn", "--terapeutic", "--zen", "--handpan", "--noapte")]
    for r in rez:
        print(json.dumps(r, ensure_ascii=False))
    sys.exit(0 if all(r["ok"] for r in rez) else 1)
