#!/usr/bin/env python3
"""animator.py - Animatorul: clip cu text animat (cuvânt cu cuvânt, sare, alunecă) peste poze cu mișcare lentă.

Clipul e scris ca o pagină HTML (doar CSS, fără biblioteci din internet), iar HyperFrames (HeyGen, gratuit,
Apache-2.0) o filmează cadru cu cadru în Chrome și o face MP4. Muzica se pune la urmă cu ffmpeg.
Ritmul și felul textului vin din rețeta de stil (fabrica/reteta-stil.json), dacă există.

  python3 tools/animator.py --scene "Need a calm moment?|Close your eyes|Breathe with the waves" \
      --poze work/poze --audio work/mix.wav --secunde 58 --out animatie.mp4
  python3 tools/animator.py --test            # probă mică (are nevoie de HyperFrames instalat)

HyperFrames: cd tools/hyperframes && npm ci --ignore-scripts (versiuni fixate cu sume de control în package-lock.json).
Telemetria e oprită și procesul pornește fără chei în mediul lui (asta oprește scurgerile din greșeală; de un pachet
răuvoitor ne apără versiunile fixate și instalarea fără scripturi).
"""
import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
VERSIUNE_HF = "0.10.79"
ANIMATII = ("apare", "sare", "aluneca", "cuvant")
MEDIU_HF = {"HYPERFRAMES_NO_TELEMETRY": "1", "DO_NOT_TRACK": "1", "HYPERFRAMES_NO_UPDATE_CHECK": "1",
            "HYPERFRAMES_NO_AUTO_INSTALL": "1", "HYPERFRAMES_NO_OPTIONAL_INSTALL": "1",
            "HYPERFRAMES_NO_CAPTURE_DOTENV": "1", "HYPERFRAMES_NO_PREVIEW_DISCOVERY": "1"}


def reguli_implicite():
    return {"taietura_secunde": 5, "zoom": 0.05, "treceri_secunde": 0.8, "text_animatie": "cuvant",
            "text_pozitie": "mijloc", "text_marime": "mare", "cuvinte_pe_ecran": 4}


def reguli_din(reteta):
    r = reguli_implicite()
    if reteta:
        r.update({k: v for k, v in (reteta.get("reguli") or reteta).items() if k in r})
    r["taietura_secunde"] = max(1.5, min(15.0, float(r["taietura_secunde"])))
    r["zoom"] = max(0.0, min(0.15, float(r["zoom"])))
    r["treceri_secunde"] = max(0.0, min(2.0, float(r["treceri_secunde"])))
    r["cuvinte_pe_ecran"] = max(1, min(12, int(r["cuvinte_pe_ecran"])))
    if r["text_animatie"] not in ANIMATII:
        r["text_animatie"] = "cuvant"
    return r


def bucati(scene, n_cuvinte):
    """Fiecare scenă se împarte în bucăți de câte N cuvinte (câte apar odată pe ecran)."""
    rez = []
    for s, text in enumerate(scene):
        cuv = text.split()
        for i in range(0, len(cuv), n_cuvinte):
            rez.append((s, " ".join(cuv[i:i + n_cuvinte])))
    return rez


CSS_INTRARI = {
    "apare": "from{opacity:0;transform:translateY(.35em)}to{opacity:1;transform:none}",
    "sare": "0%{opacity:0;transform:scale(.3)}60%{opacity:1;transform:scale(1.12)}100%{opacity:1;transform:scale(1)}",
    "aluneca": "from{opacity:0;transform:translateX(-60%)}to{opacity:1;transform:none}",
    "cuvant": "from{opacity:0;transform:translateY(.5em) scale(.9)}to{opacity:1;transform:none}",
}


def compune(scene, poze, secunde, lat, inalt, fps, reguli):
    """Pagina HTML a clipului (compoziția HyperFrames). poze = nume de fișiere aflate lângă pagină."""
    r, s = reguli, lat / 1080
    marime = {"mic": 58, "mediu": 76, "mare": 96}.get(r["text_marime"], 96) * s
    top = {"sus": 0.16, "mijloc": 0.42, "jos": 0.68}.get(r["text_pozitie"], 0.42) * inalt
    e = []
    # Fundalul: pozele una după alta (se reiau dacă sunt puține), fiecare cu zoom lent și trecere lină
    if poze:
        t, k, i = r["taietura_secunde"], r["treceri_secunde"], 0
        while i * t < secunde:
            start, dur = i * t, min(t + max(k, 0.15), secunde - i * t)   # mereu puțină suprapunere
            src = html.escape(poze[i % len(poze)], quote=True)
            orig = ("center top", "center bottom", "left center", "right center")[i % 4]
            e.append(f'<img class="clip foto" src="{src}" data-start="{start:.3f}" data-duration="{dur:.3f}" '
                     f'data-track-index="0" style="transform-origin:{orig};animation:'
                     + (f'intra-foto {max(k, .15):.2f}s linear 0s both, ' if i else '')   # prima poză e de la început
                     + f'zoom {dur:.3f}s linear 0s both">')
            i += 1
    else:
        e.append(f'<div class="clip fundal" data-start="0" data-duration="{secunde}" data-track-index="0"></div>')
    e.append(f'<div class="clip umbra" data-start="0" data-duration="{secunde}" data-track-index="1"></div>')
    # Întârzierile animațiilor se socotesc de la începutul fiecărui element (așa le derulează HyperFrames).
    # Textul: bucățile se împart egal pe durata clipului (ultima secundă rămâne liberă)
    buc = bucati(scene, r["cuvinte_pe_ecran"])
    pas = (secunde - 0.6) / max(1, len(buc))
    for j, (_, text) in enumerate(buc):
        start = 0.3 + j * pas
        dur = pas - 0.05
        if r["text_animatie"] == "cuvant":
            interior = " ".join(f'<span class="c" style="animation:intra .45s ease-out {0.14 * n:.3f}s both">'
                                f'{html.escape(w)}</span>' for n, w in enumerate(text.split()))
            anim = f"iesi .3s ease-in {dur - 0.3:.3f}s forwards"
        else:
            interior = html.escape(text)
            anim = (f"intra .55s cubic-bezier(.2,.8,.2,1) 0s both, "
                    f"iesi .3s ease-in {dur - 0.3:.3f}s forwards")
        e.append(f'<div class="clip text" data-start="{start:.3f}" data-duration="{dur:.3f}" data-track-index="2" '
                 f'style="animation:{anim}">{interior}</div>')
    zoom = 1 + r["zoom"]
    css = f"""
html,body{{margin:0;background:#000}}
#stage{{position:relative;width:{lat}px;height:{inalt}px;overflow:hidden;background:#0b1020;
  font-family:"DejaVu Sans","Liberation Sans",Arial,sans-serif}}
.foto{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}
.fundal{{position:absolute;inset:0;background:linear-gradient(160deg,#0ea5e9,#7c3aed 55%,#f472b6);
  animation:culoare {secunde}s linear 0s both}}
.umbra{{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,0) 30%,
  rgba(0,0,0,0) 60%,rgba(0,0,0,.45))}}
.text{{position:absolute;left:7%;right:7%;top:{top:.0f}px;text-align:center;color:#fff;font-weight:800;
  font-size:{marime:.0f}px;line-height:1.15;text-shadow:0 {4 * s:.0f}px {18 * s:.0f}px rgba(0,0,0,.65)}}
.c{{display:inline-block}}
@keyframes intra{{{CSS_INTRARI[r['text_animatie']]}}}
@keyframes iesi{{to{{opacity:0;transform:translateY(-.25em)}}}}
@keyframes intra-foto{{from{{opacity:0}}to{{opacity:1}}}}
@keyframes zoom{{from{{scale:1}}to{{scale:{zoom:.3f}}}}}
@keyframes culoare{{from{{filter:hue-rotate(0deg)}}to{{filter:hue-rotate(90deg)}}}}
"""
    return (f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>\n'
            f'<div id="stage" data-composition-id="animatie" data-start="0" data-duration="{secunde}" '
            f'data-width="{lat}" data-height="{inalt}" data-fps="{fps}">\n' + "\n".join(e) + "\n</div></body></html>\n")


def hyperframes():
    """Comanda HyperFrames: HYPERFRAMES_BIN sau tools/hyperframes (instalat din package-lock.json fixat, cu
    `npm ci --ignore-scripts`). Nu descărcăm nimic din mers: dacă lipsește, pasul cade cu un mesaj clar."""
    if os.environ.get("HYPERFRAMES_BIN"):
        return [os.environ["HYPERFRAMES_BIN"]]
    local = AICI / "hyperframes" / "node_modules" / ".bin" / "hyperframes"
    if local.exists():
        return [str(local)]
    raise RuntimeError("HyperFrames nu e instalat: cd tools/hyperframes && npm ci --ignore-scripts")


def mediu_curat():
    """Fără chei și tokenuri: HyperFrames primește doar ce îi trebuie ca să ruleze."""
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "TMPDIR", "XDG_CACHE_HOME", "npm_config_cache",
                                      "HYPERFRAMES_BROWSER_PATH", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY",
                                      "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE") if os.environ.get(k)}
    env.update(MEDIU_HF)
    return env


def randeaza(scene, out, poze_dir=None, audio=None, secunde=58.0, marime="2160x3840", fps=30, reteta=None,
             calitate="looks", timp=3600):
    scene = [re.sub(r"\s+", " ", s).strip()[:160] for s in scene if s and s.strip()][:12]
    if not scene:
        raise ValueError("lipsește textul (scenele)")
    lat, inalt = (int(x) for x in marime.lower().split("x"))
    reguli = reguli_din(reteta)
    out = Path(out).resolve()
    with tempfile.TemporaryDirectory(prefix="animator_") as d:
        proiect = Path(d) / "clip"
        proiect.mkdir()
        nume = []
        if poze_dir and Path(poze_dir).is_dir():
            for i, f in enumerate(sorted(Path(poze_dir).glob("*.jpg"))[:40]):
                if f.name in ("foaie.jpg", "miniatura.jpg"):
                    continue
                n = f"poza_{i:02d}.jpg"            # nume sigure, în folderul proiectului
                shutil.copy2(f, proiect / n)
                nume.append(n)
        (proiect / "index.html").write_text(compune(scene, nume, secunde, lat, inalt, fps, reguli), encoding="utf-8")
        mut = Path(d) / "mut.mp4"
        r = subprocess.run(hyperframes() + ["render", str(proiect), "-o", str(mut), "--quality", calitate,
                                            "--fps", str(fps), "--refuse-outside-files", "--quiet"],
                           capture_output=True, text=True, timeout=timp, env=mediu_curat(), cwd=d)
        if r.returncode != 0 or not mut.exists():
            raise RuntimeError(f"HyperFrames a ieșit cu {r.returncode}: {(r.stderr or r.stdout).strip()[-500:]}")
        out.parent.mkdir(parents=True, exist_ok=True)
        if audio and Path(audio).exists():
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mut), "-i", str(audio), "-map", "0:v",
                            "-map", "1:a", "-c:v", "copy", "-af",
                            f"afade=t=in:d=0.3,afade=t=out:st={max(0, secunde - 2.5):.2f}:d=2.5",
                            "-c:a", "aac", "-b:a", "192k", "-t", f"{secunde:.3f}", str(out)], check=True, timeout=600)
        else:
            shutil.copy2(mut, out)
    return {"fisier": str(out), "scene": len(scene), "bucati_text": len(bucati(scene, reguli["cuvinte_pe_ecran"])),
            "poze": len(nume), "reguli": reguli}


def test():
    # 1. Compoziția: text scăpat de HTML, poze reluate, bucăți corecte
    r = reguli_din({"reguli": {"cuvinte_pe_ecran": 2, "taietura_secunde": 0.2, "text_animatie": "explodeaza"}})
    assert r["taietura_secunde"] == 1.5 and r["text_animatie"] == "cuvant"
    assert bucati(["a b c", "d"], 2) == [(0, "a b"), (0, "c"), (1, "d")]
    h = compune(["<script>alert(1)</script> hi", "Breathe"], ["poza_00.jpg"], 6, 540, 960, 24, r)
    assert "<script>alert" not in h and "&lt;script&gt;" in h
    assert h.count('class="clip foto"') == 4                   # 6 s / 1.5 s, aceeași poză reluată
    assert "http" not in h                                     # nimic din internet
    # 2. O randare mică, adevărată (dacă HyperFrames e instalat)
    import importlib.util  # noqa: F401
    with tempfile.TemporaryDirectory() as d:
        pz = Path(d) / "poze"
        pz.mkdir()
        sys.path.insert(0, str(AICI))
        from dispecer import poze_de_proba
        poze_de_proba(pz, 2, True, "test")
        aud = Path(d) / "a.wav"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=440:d=5", str(aud)], check=True)
        out = Path(d) / "animatie.mp4"
        info = randeaza(["Need a calm moment?", "Breathe with me"], out, pz, aud, secunde=4, marime="540x960", fps=24,
                        reteta={"reguli": {"text_animatie": "sare", "taietura_secunde": 2}}, calitate="draft", timp=600)
        p = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration",
                                       "-of", "json", str(out)], capture_output=True, text=True).stdout)
        v = next(s for s in p["streams"] if s["codec_type"] == "video")
        assert (v["width"], v["height"]) == (540, 960) and any(s["codec_type"] == "audio" for s in p["streams"])
        assert 3.5 <= float(p["format"]["duration"]) <= 4.6, p
        assert info["poze"] == 2 and info["bucati_text"] == 2
    print("animator: toate probele au trecut")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scene", help="textul, scenele despărțite cu |")
    ap.add_argument("--poze")
    ap.add_argument("--audio")
    ap.add_argument("--secunde", type=float, default=58)
    ap.add_argument("--marime", default="2160x3840")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--reteta", default=str(RADACINA / "fabrica" / "reteta-stil.json"))
    ap.add_argument("--calitate", default="looks", choices=["draft", "looks", "delivery"])
    ap.add_argument("--out")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.scene or not a.out:
        ap.error("--scene și --out sunt necesare")
    reteta = None
    if a.reteta and Path(a.reteta).exists():
        sys.path.insert(0, str(AICI))
        import reteta_stil
        reteta = reteta_stil.incarca(a.reteta)
        if reteta is None:
            print(f"⚠️ rețeta {a.reteta} nu se poate citi: folosesc stilul obișnuit", file=sys.stderr)
    info = randeaza(a.scene.split("|"), a.out, a.poze, a.audio, max(2.0, min(60.0, a.secunde)), a.marime, a.fps,
                    reteta, a.calitate)
    print(json.dumps(info, ensure_ascii=False))


if __name__ == "__main__":
    main()
