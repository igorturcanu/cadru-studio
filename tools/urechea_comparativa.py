#!/usr/bin/env python3
"""Urechea comparativă: Gemini ascultă muzica noastră lângă un clip de referință care a mers bine.

Gemini primește 2 minute din muzica noastră (mp3 trimis direct) și 2 minute din clipul de referință
(YouTube îl redă direct pentru Gemini: clipul NU se descarcă) și dă două note de la 1 la 10:
  - nota: cât de bună e muzica noastră ca muzică de relaxare (curată, caldă, fără greșeli, „ca de om”);
  - asemanare: cât de aproape e de stilul referinței (instrumente, tempo, spațiu, stare).
Plus ce e bine, ce lipsește și sfaturi pentru compozitor (tools/compune_muzica.py).

Fabrica o folosește pe eșantionul de 2 minute al clipului (vezi fabrica.verifica_esantion); se poate rula și de mână:

  python3 tools/urechea_comparativa.py piesa.mp3 https://youtu.be/ID           # cu referință
  python3 tools/urechea_comparativa.py piesa.mp3 --stil zen                     # fără referință: doar nota
  python3 tools/urechea_comparativa.py --test                                   # fără internet

Are nevoie de GEMINI_API_KEY (gratuit). O cerere pe eșantion (cel mult două încercări); la cota plină (429) se oprește
imediat, ca să nu piardă minute și să nu umple cota gratuită.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

AICI = Path(__file__).resolve().parent
PRAG_BUN = 8                    # ținta lui Igor: 8/10 la Urechea Gemini

PROMPT = """You are a strict professional music producer who makes relaxing music for big YouTube channels.
{ce_asculti}
Judge only the SOUND. Answer ONLY with JSON, exactly these keys:
{{
 "nota": 1-10 how good OUR music is as relaxing {stil} music (clean, warm, natural, human-sounding, no mistakes;
         8 = as good as a successful channel; be honest, do not be generous),
 "asemanare": {asemanare_cheie},
 "ce_e_bine": 1-3 short Romanian phrases about what already sounds good in OUR music,
 "ce_lipseste": 1-4 short Romanian phrases about what is missing or wrong in OUR music (most important first),
 "sfaturi": 1-4 concrete Romanian tips for an algorithmic composer (instruments, tempo, note length, reverb,
            melody shape, dynamics, mix) that would raise the score
}}"""

CU_REFERINTA = ("You get TWO audio sources. FIRST: an excerpt of OUR music (mp3). SECOND: a reference video from a "
                "successful relaxing-music channel (listen to its music only, ignore the picture).")
FARA_REFERINTA = "You get ONE audio source: an excerpt of OUR music (mp3)."


def _num(v, implicit=None):
    try:
        return max(1, min(10, round(float(v))))
    except (TypeError, ValueError):
        return implicit


def _lista(v, n=4):
    if not isinstance(v, list):
        return []
    # textul ajunge în raport.md (note de Release, comentarii): fără linkuri Markdown, @mențiuni sau HTML
    curat = (re.sub(r"[\[\]()<>@`*_#|]", "", re.sub(r"\s+", " ", str(x))).strip()[:160] for x in v)
    return [x for x in curat if x][:n]


def curata(r, cu_referinta=True):
    """Răspunsul lui Gemini → doar câmpuri cunoscute, note între 1 și 10 (nu ne bazăm orbește pe el)."""
    if isinstance(r, list) and r and isinstance(r[0], dict):   # uneori Gemini pune obiectul într-o listă
        r = r[0]
    if not isinstance(r, dict):
        raise ValueError("răspunsul nu e un obiect JSON")
    nota = _num(r.get("nota"))
    if nota is None:
        raise ValueError("lipsește nota")
    return {"nota": nota, "asemanare": _num(r.get("asemanare")) if cu_referinta else None,
            "ce_e_bine": _lista(r.get("ce_e_bine"), 3), "ce_lipseste": _lista(r.get("ce_lipseste")),
            "sfaturi": _lista(r.get("sfaturi")), "bun": nota >= PRAG_BUN}


def mp3_scurt(cale, secunde=120, start=0.0):
    """Un mp3 mic (128k, cel mult 2 minute) din orice fișier audio sau video, pentru trimis direct lui Gemini."""
    fd, nume = tempfile.mkstemp(suffix=".mp3")
    os.close(fd)
    out = Path(nume)
    try:
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.2f}", "-t", str(secunde), "-i", str(cale), "-vn",
                        "-ac", "2", "-ar", "44100", "-b:a", "128k", str(out)], check=True)
    except BaseException:
        out.unlink(missing_ok=True)
        raise
    return out


def compara(cale, link=None, stil="calm", client=None, start=0.0, secunde=120, cerere=None):
    """Ascultă `cale` (audio sau video) lângă referința `link` (YouTube) și întoarce notele + sfaturile.
    `cerere(prompt, parts)` se poate înlocui în teste; implicit e fabrica.cere_json (cu modele de rezervă)."""
    sys.path.insert(0, str(AICI))
    import fabrica
    from referinte_vizuale import id_youtube
    vid = id_youtube(link) if link else None
    prompt = PROMPT.format(ce_asculti=CU_REFERINTA if vid else FARA_REFERINTA, stil=stil,
                           asemanare_cheie=("1-10 how close OUR music is to the REFERENCE style (instruments, tempo, "
                                            "space, mood)") if vid else "null")
    mp3 = mp3_scurt(cale, secunde, start)
    try:
        if cerere is None:
            from google.genai import types
            client = client or fabrica.gemini()
            parts = [types.Part.from_bytes(data=mp3.read_bytes(), mime_type="audio/mp3")]
            if vid:
                parts.append(types.Part(file_data=types.FileData(file_uri=f"https://www.youtube.com/watch?v={vid}"),
                                        video_metadata=types.VideoMetadata(start_offset="60s", end_offset="180s", fps=0.1)))
            r = fabrica.cere_json(client, prompt, parts=parts, incercari=2, opreste_la_cota=True)
        else:
            r = cerere(prompt, [mp3.read_bytes(), vid])
    finally:
        mp3.unlink(missing_ok=True)
    rez = curata(r, cu_referinta=bool(vid))
    rez["referinta"] = f"https://youtu.be/{vid}" if vid else None
    return rez


def text_ro(r):
    rand = [f"nota {r['nota']}/10" + (f" · asemănare cu referința {r['asemanare']}/10" if r.get("asemanare") else "")
            + (" ✓" if r["bun"] else f" (ținta: {PRAG_BUN})")]
    rand += [f"  + {x}" for x in r["ce_e_bine"]] + [f"  − {x}" for x in r["ce_lipseste"]]
    rand += [f"  → {x}" for x in r["sfaturi"]]
    return "\n".join(rand)


def test():
    r = curata({"nota": "8.4", "asemanare": 12, "ce_e_bine": ["cald"], "ce_lipseste": "nu e listă", "sfaturi": ["a"] * 9})
    assert r["nota"] == 8 and r["asemanare"] == 10 and r["bun"] and r["ce_lipseste"] == [] and len(r["sfaturi"]) == 4
    assert curata([{"nota": 9}])["nota"] == 9
    assert curata({"nota": 6, "sfaturi": ["vezi [aici](http://x) @cineva <b>"]})["sfaturi"] == ["vezi aicihttp://x cineva b"]
    r = curata({"nota": 5, "asemanare": 7}, cu_referinta=False)
    assert r["asemanare"] is None and not r["bun"]
    try:
        curata({"asemanare": 5})
        raise AssertionError("trebuia să refuze fără notă")
    except ValueError:
        pass
    with tempfile.TemporaryDirectory() as d:
        wav = Path(d) / "ton.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=330:duration=5", str(wav)],
                       check=True)
        vazut = {}

        def fals(prompt, parts):
            vazut.update(prompt=prompt, marime=len(parts[0]), vid=parts[1])
            return {"nota": 7, "asemanare": 6, "ce_lipseste": ["prea mecanic"], "sfaturi": ["note mai lungi"]}
        r = compara(wav, "https://youtu.be/601WMXSjItM", stil="zen", cerere=fals)
        assert vazut["vid"] == "601WMXSjItM" and vazut["marime"] > 1000 and "TWO audio" in vazut["prompt"], vazut
        assert r["nota"] == 7 and r["asemanare"] == 6 and r["referinta"].endswith("601WMXSjItM") and not r["bun"]
        r = compara(wav, None, cerere=fals)
        assert r["asemanare"] is None and "ONE audio" in vazut["prompt"]
    print("urechea_comparativa: test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("fisier", nargs="?")
    ap.add_argument("referinta", nargs="?", help="link YouTube al clipului de referință")
    ap.add_argument("--stil", default="calm")
    ap.add_argument("--start", type=float, default=0.0, help="de unde începe eșantionul (secunde)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.fisier:
        ap.error("dă un fișier audio sau video")
    r = compara(a.fisier, a.referinta, a.stil, start=a.start)
    print(json.dumps(r, ensure_ascii=False, indent=1) if a.json else text_ro(r))


if __name__ == "__main__":
    main()
