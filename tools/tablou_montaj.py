#!/usr/bin/env python3
"""Tablou montaj: din câteva poze face un clip „tablou viu” ca cele de pe Pinterest trimise de Igor (31 dec 2026),
gratuit, fără AI: fiecare poză primește aspectul „de vis”, efectele potrivite (alese de robot după ce vede în poză
și după temă), o mișcare lentă de cameră, scenele se leagă prin dizolvări, iar dedesubt merg muzica robotului
muzician (stilul ales din temă, ex. „Noapte” pentru cer înstelat) și sunetul de natură potrivit.

Ce am măsurat în clipuri și folosim aici:
  - scene de 2-5 s (montaj) sau o singură scenă lungă (tablou), legate prin dizolvări de ~0,5 s;
  - camera: fixă, apropiere lentă (~0,6-1%/s), spirală (apropiere + rotire ~0,25°/s) sau orbită (~1°/s);
  - format vertical 9:16 (Shorts, Pinterest, TikTok); culori foarte vii, strălucire pe lumini;
  - sunet: muzică ambientală + natură (valuri, păsări, apă) la nivel mai jos.

  python3 tools/tablou_montaj.py noapte.jpg cascada.jpg --tema "tropical beach at night, aurora" --out montaj.mp4
  python3 tools/tablou_montaj.py a.jpg b.jpg c.jpg --secunde-scena 4 --tranzitie zoom --format 4k-vertical
  python3 tools/tablou_montaj.py --test
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

AICI = Path(__file__).resolve().parent
sys.path.insert(0, str(AICI))
import efecte_vii  # noqa: E402
from efecte_cer import ce_efecte_vad  # noqa: E402

FORMATE = {"vertical": (1080, 1920), "4k-vertical": (2160, 3840), "orizontal": (1920, 1080), "4k": (3840, 2160),
           "mic": (540, 960)}
TRANZITII = {"dizolvare": "fade", "zoom": "zoomin", "fulger": "fadewhite", "negru": "fadeblack"}
CAMERE_PE_RAND = ("apropiere", "spirala", "orbita")


def pregateste_poza(cale, W, H, iesire):
    """Poza tăiată „cover” la formatul cerut (centrul rămâne), salvată ca JPG de calitate."""
    im = ImageOps.exif_transpose(Image.open(cale)).convert("RGB")
    ImageOps.fit(im, (W, H), Image.LANCZOS).save(iesire, quality=95)
    return iesire


def scena(poza, out, secunde, tema="", camera="apropiere", aspect=0.85, efecte_extra=(), seed=1, nr=10):
    """O scenă: efectele văzute în poză + cele cerute în temă, cameră lentă, aspect de vis."""
    from efecte_cer import PRAG_FLORI, apa_curgatoare, e_noapte, flori_vad, mic
    baza = np.asarray(Image.open(poza).convert("RGB"))
    din_tema = efecte_vii.efecte_din_text(tema)
    if not e_noapte(mic(baza, 256)):                            # stelele și aurora din temă doar pe pozele de noapte
        din_tema = [e for e in din_tema if e not in ("stele", "aurora", "licurici")]
    if flori_vad(baza)[0] < PRAG_FLORI / 3:                     # petalele și fluturii din temă doar unde sunt flori
        #                                                         (prag mai blând: tema le cere, ajung câteva flori),
        din_tema = [e for e in din_tema if e not in ("petale", "fluturi", "puf")]      # nu pe munți sau lacuri
    if "apa_curge" in din_tema and not apa_curgatoare(baza):     # cascada din temă doar pe pozele cu apă
        din_tema.remove("apa_curge")
    efecte = list(dict.fromkeys(ce_efecte_vad(baza) + din_tema + list(efecte_extra)))
    if not efecte:
        efecte = ["sclipiri"]
    r = efecte_vii.aplica(efecte, poza, out, secunde=secunde, nr=nr, seed=seed, camera=camera, aspect=aspect)
    return r


def leaga(clipuri, out, secunde_scena, tranzitie="dizolvare", t_tr=0.6, crf=18):
    """Leagă scenele cu tranziții xfade (fiecare scenă are secunde_scena + t_tr, ca să se suprapună)."""
    if len(clipuri) == 1:
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(clipuri[0]), "-c", "copy", str(out)], check=True)
        return
    tip = TRANZITII[tranzitie]
    intrari = sum((["-i", str(c)] for c in clipuri), [])
    filtre, prev = [], "[0:v]"
    for k in range(1, len(clipuri)):
        lab = f"[v{k}]" if k < len(clipuri) - 1 else "[vout]"
        offset = k * secunde_scena
        filtre.append(f"{prev}[{k}:v]xfade=transition={tip}:duration={t_tr}:offset={offset:.3f}{lab}")
        prev = lab
    subprocess.run(["ffmpeg", "-y", "-v", "error", *intrari, "-filter_complex", ";".join(filtre), "-map", "[vout]",
                    "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", str(out)], check=True)


def lufs(cale):
    import compune_muzica
    m = compune_muzica.masoara_lufs(cale)
    return float(m["input_i"]) if m else None


def sunet(tema, secunde, out, stil="auto", seed=7, fara_natura=False):
    """Muzica robotului (stilul ales din temă) + natura potrivită la câțiva dB sub ea. Întoarce ce a pus."""
    import compune_muzica
    import fabrica
    import natura
    stil = fabrica.stil_muzica(stil, tema)
    d = Path(out).parent
    piesa = d / "muzica_tablou.wav"
    info = compune_muzica.compune(piesa, seed, max(60, int(secunde) + 15), stil)
    nume = None if fara_natura else natura.alege(tema)
    intrari, filtre = ["-i", str(piesa)], f"[0:a]atrim=0:{secunde:.2f},afade=t=out:st={max(0, secunde - 2.5):.2f}:d=2.5[m]"
    if nume and natura.strat(nume, secunde + 1, d / "natura_tablou.wav"):
        lm, ln = lufs(piesa), lufs(d / "natura_tablou.wav")
        vol = (lm - natura.SUNETE[nume][0] - ln) if lm is not None and ln is not None else -12.0
        intrari += ["-i", str(d / "natura_tablou.wav")]
        filtre += (f";[1:a]atrim=0:{secunde:.2f},volume={vol:.1f}dB,afade=t=in:d=2,"
                   f"afade=t=out:st={max(0, secunde - 2.5):.2f}:d=2.5[n];[m][n]amix=inputs=2:normalize=0[a]")
    else:
        nume = None
        filtre += ";[m]anull[a]"
    subprocess.run(["ffmpeg", "-y", "-v", "error", *intrari, "-filter_complex", filtre, "-map", "[a]",
                    "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(out)], check=True)
    return {"stil": stil, "tonalitate": info.get("tonalitate"), "instrumente": info.get("instrumente"), "natura": nume}


def monteaza(poze, out, tema="", secunde_scena=6.0, tranzitie="dizolvare", format_="vertical", camera=None,
             aspect=0.85, muzica="auto", fara_muzica=False, seed=1, nr=10):
    if tranzitie not in TRANZITII:
        raise ValueError(f"tranziție necunoscută: {tranzitie} (sunt: {', '.join(TRANZITII)})")
    if format_ not in FORMATE:
        raise ValueError(f"format necunoscut: {format_} (sunt: {', '.join(FORMATE)})")
    if camera and camera not in efecte_vii.CAMERE:
        raise ValueError(f"cameră necunoscută: {camera}")
    if not poze:
        raise ValueError("dă cel puțin o poză")
    W, H = FORMATE[format_]
    t_tr = 0.6 if len(poze) > 1 else 0.0
    out = Path(out)
    raport = {"fisier": str(out), "scene": [], "format": [W, H]}
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        clipuri = []
        for i, p in enumerate(poze):
            jpg = pregateste_poza(p, W, H, d / f"p{i}.jpg")
            cam = camera or CAMERE_PE_RAND[i % len(CAMERE_PE_RAND)]
            r = scena(jpg, d / f"s{i}.mp4", secunde_scena + t_tr, tema, cam, aspect, seed=seed + i, nr=nr)
            clipuri.append(d / f"s{i}.mp4")
            raport["scene"].append({"poza": Path(p).name, "efecte": r["efecte"], "camera": cam})
        video = d / "video.mp4"
        leaga(clipuri, video, secunde_scena, tranzitie, t_tr)
        total = secunde_scena * len(poze) + t_tr
        if fara_muzica:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-c", "copy", str(out)], check=True)
        else:
            audio = d / "audio.wav"
            raport["sunet"] = sunet(tema, total, audio, muzica, seed=seed + 100)
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-i", str(audio), "-map", "0:v", "-map", "1:a",
                            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart",
                            str(out)], check=True)
    raport["secunde"] = round(total, 1)
    return raport


def test():
    os.environ["EFECTE_AI"] = "0"                                   # testele nu întreabă Gemini
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        y, x = np.mgrid[0:800, 0:450]
        noapte = np.stack([10 + y // 40, 20 + y // 30, 60 + y // 12], -1).clip(0, 255).astype(np.uint8)
        noapte[560:, :] = (20, 60, 140)                         # „apă” albastră jos
        noapte[600:640, 180:220] = (255, 170, 60)               # o fereastră caldă
        Image.fromarray(noapte).save(d / "a.jpg")
        zi = np.stack([120 + 0 * x, 170 + 0 * x, 235 + 0 * x], -1).astype(np.uint8)
        zi[450:] = (60, 130, 70)
        Image.fromarray(zi).save(d / "b.jpg")
        r = monteaza([d / "a.jpg", d / "b.jpg"], d / "m.mp4", tema="starry night beach", secunde_scena=3,
                     format_="mic", fara_muzica=True)
        W, H, fps, dur = efecte_vii.info_video(d / "m.mp4")
        assert (W, H) == (540, 960), (W, H)
        assert abs(dur - 6.6) < 0.4, dur
        assert "stele" in r["scene"][0]["efecte"], r
        assert "stele" not in r["scene"][1]["efecte"], "stelele din temă nu se pun pe poza de zi"
        munte = np.zeros((800, 450, 3), np.uint8)
        munte[:] = (150, 190, 235)
        munte[300:] = (95, 105, 110)
        Image.fromarray(munte).save(d / "munte.jpg")
        rm = monteaza([d / "munte.jpg"], d / "p.mp4", tema="cherry blossom petals over a waterfall", secunde_scena=2,
                      format_="mic", fara_muzica=True)
        assert not {"petale", "fluturi", "apa_curge"} & set(rm["scene"][0]["efecte"]), \
            f"petalele și cascada din temă nu se pun pe un munte fără flori și fără apă: {rm['scene'][0]['efecte']}"
        assert r["scene"][0]["camera"] == "apropiere" and r["scene"][1]["camera"] == "spirala"
        r = monteaza([d / "a.jpg"], d / "s.mp4", tema="starry night beach", secunde_scena=2, format_="mic", seed=3)
        assert r["sunet"]["stil"] == "noapte" and r["sunet"]["natura"] == "valuri", r["sunet"]
        assert efecte_vii.are_sunet(d / "s.mp4"), "lipsește sunetul"
        for gresit in ({"tranzitie": "x"}, {"format_": "x"}, {"camera": "x"}):
            try:
                monteaza([d / "a.jpg"], d / "z.mp4", **gresit)
                raise AssertionError(f"trebuia refuzat {gresit}")
            except ValueError:
                pass
    print("tablou_montaj: test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("poze", nargs="*")
    ap.add_argument("--out", default="tablou.mp4")
    ap.add_argument("--tema", default="", help="ce se vede (alege efectele, muzica și natura), ex. „starry beach, aurora”")
    ap.add_argument("--secunde-scena", type=float, default=6.0)
    ap.add_argument("--tranzitie", default="dizolvare", choices=list(TRANZITII))
    ap.add_argument("--format", default="vertical", choices=list(FORMATE))
    ap.add_argument("--camera", choices=efecte_vii.CAMERE, help="aceeași cameră la toate scenele (altfel pe rând)")
    ap.add_argument("--aspect", type=float, default=0.85, help="0..1: aspectul „de vis”")
    ap.add_argument("--muzica", default="auto", choices=["auto", "calm", "somn", "terapeutic", "zen", "handpan", "noapte"])
    ap.add_argument("--fara-muzica", action="store_true")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.poze:
        ap.error("dă cel puțin o poză")
    if not 0 <= a.aspect <= 1:
        ap.error("--aspect: între 0 și 1")
    if not 1 <= a.secunde_scena <= 600:
        ap.error("--secunde-scena: între 1 și 600")
    try:
        print(json.dumps(monteaza(a.poze, a.out, a.tema, a.secunde_scena, a.tranzitie, a.format, a.camera, a.aspect,
                                  a.muzica, a.fara_muzica, a.seed), ensure_ascii=False))
    except ValueError as e:
        ap.error(str(e))


if __name__ == "__main__":
    sys.exit(main())
