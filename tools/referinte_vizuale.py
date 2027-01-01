#!/usr/bin/env python3
"""Referințe vizuale: robotul de poze învață din clipurile de relaxare care au mers bine cum arată imaginea.

Gemini se uită la un fragment din fiecare link YouTube (YouTube îl redă direct pentru Gemini: clipul NU se
descarcă) și scrie, în cifre, cum arată imaginea: paleta (culori + cât la sută), lumina, contrastul,
saturația, căldura, claritatea, ce se mișcă (apă, petale, licurici, ceață, fluturi) și cuvintele pentru
generatorul de poze. Totul intră în fabrica/referinte-vizuale.json, pe teme. Apoi:

  - Ochiul (tools/ochi.py) primește o poză-model făcută din paleta referinței și mută culorile și lumina
    pozelor noastre spre ea (`potriveste`), fără să copieze nimic din clip;
  - fabrica (tools/fabrica.py, alege_referinta) alege singură referința potrivită temei, mută blând culorile
    pozelor spre ea și dă linkul Urechii comparative (tools/urechea_comparativa.py) pe eșantionul de 2 minute.

  python3 tools/referinte_vizuale.py https://youtu.be/ID1 https://youtu.be/ID2    # învață (adaugă în bibliotecă)
  python3 tools/referinte_vizuale.py --tema "cascadă cu petale"                   # ce referință se potrivește
  python3 tools/referinte_vizuale.py --tema "grădină zen" --model model.png       # poza-model pentru Ochi
  python3 tools/referinte_vizuale.py --test                                       # fără internet
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
BIBLIOTECA = RADACINA / "fabrica" / "referinte-vizuale.json"
EFECTE = ("apa_curge", "petale", "frunze", "licurici", "ceata", "fluturi", "raze", "ploaie", "zapada", "stele",
          "aurora", "pasari", "sclipiri", "apa_luminoasa", "lumini_calde")      # ultimele 5: efecte_cer.py (Pinterest)
CALITATI = ("8k", "4k", "1080p", "720p")
CAMERE = ("fix", "panoramare lentă", "dronă", "montaj de cadre", "apropiere lentă", "spirală lentă", "orbită lentă")
PIN = re.compile(r"^https://www\.pinterest\.com/pin/\d+/?$")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

PROMPT = """You are a photography and colour-grading expert. Look closely at this relaxing-music video excerpt
(the IMAGE only). Describe how the picture looks, in numbers, so another channel can make ORIGINAL images
with the same quality and mood (do not copy its content). Answer ONLY with JSON, exactly these keys:
{
 "tema_ro": short Romanian theme (e.g. "cascadă în pădure la apus"),
 "cuvinte_cheie": 4-8 lowercase Romanian AND English keywords for the scene (e.g. ["cascadă","waterfall","pădure","forest"]),
 "paleta": 4-6 main colours as [{"hex":"#RRGGBB","procent":number}], biggest first (percent of the frame),
 "luminozitate": 0-100 average brightness,
 "contrast": 0-100,
 "saturatie": 0-100,
 "caldura": -100 (very cold blue) .. 100 (very warm golden),
 "claritate": 0-100 how sharp and detailed (100 = crisp 4K/8K nature photography),
 "calitate": "8k" | "4k" | "1080p" | "720p" (what it looks like),
 "lumina": one Romanian phrase (e.g. "soare blând de dimineață, raze prin copaci"),
 "efecte": list from ["apa_curge","petale","frunze","licurici","ceata","fluturi","raze","ploaie","zapada","stele"] for what MOVES in the picture,
 "camera": "fix" | "panoramare lentă" | "dronă" | "montaj de cadre",
 "prompt_en": an English prompt (max 45 words) for an image generator to make a NEW picture with this look,
 "de_ce_arata_bine": 2-4 short Romanian reasons
}"""


def _num(v, lo, hi, implicit):
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return implicit


def _text(v, n):
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def curata(r, link=""):
    """Răspunsul lui Gemini → doar câmpuri cunoscute, cu valori în limite (nu ne bazăm orbește pe el)."""
    if not isinstance(r, dict):
        raise ValueError("răspunsul nu e un obiect JSON")
    pal = []
    for p in (r.get("paleta") or [])[:6]:
        if isinstance(p, dict) and HEX.match(str(p.get("hex", ""))):
            pal.append({"hex": p["hex"].lower(), "procent": round(_num(p.get("procent"), 0, 100, 10), 1)})
    if len(pal) < 2:
        raise ValueError("paleta lipsește")
    total = sum(p["procent"] for p in pal) or 1
    for p in pal:
        p["procent"] = round(100 * p["procent"] / total, 1)
    def lista(v):
        return v if isinstance(v, list) else []
    cuv = [_text(c, 30).lower() for c in lista(r.get("cuvinte_cheie")) if _text(c, 30)][:10]
    return {
        "link": (f"https://youtu.be/{id_youtube(link)}" if id_youtube(link) else link if PIN.match(link or "") else ""),
        "tema_ro": _text(r.get("tema_ro"), 80),
        "cuvinte_cheie": cuv,
        "paleta": pal,
        "luminozitate": round(_num(r.get("luminozitate"), 0, 100, 50)),
        "contrast": round(_num(r.get("contrast"), 0, 100, 50)),
        "saturatie": round(_num(r.get("saturatie"), 0, 100, 50)),
        "caldura": round(_num(r.get("caldura"), -100, 100, 0)),
        "claritate": round(_num(r.get("claritate"), 0, 100, 70)),
        "calitate": r.get("calitate") if r.get("calitate") in CALITATI else "1080p",
        "lumina": _text(r.get("lumina"), 120),
        "efecte": [e for e in lista(r.get("efecte")) if e in EFECTE][:4],
        "camera": r.get("camera") if r.get("camera") in CAMERE else "fix",
        "prompt_en": _text(r.get("prompt_en"), 400),
        "de_ce_arata_bine": [_text(x, 140) for x in lista(r.get("de_ce_arata_bine"))][:4],
    }


def id_youtube(link):
    m = re.search(r"(?:v=|youtu\.be/|shorts/|live/|embed/)([A-Za-z0-9_-]{11})", link or "")
    return m.group(1) if m else None


def analizeaza(link, client=None):
    """Un link → cum arată imaginea (Gemini vede 2 minute de la minutul 1, câte un cadru la 5 secunde)."""
    sys.path.insert(0, str(AICI))
    import fabrica
    from google.genai import types
    client = client or fabrica.gemini()
    vid = id_youtube(link)
    parte = types.Part(file_data=types.FileData(file_uri=f"https://www.youtube.com/watch?v={vid}"),
                       video_metadata=types.VideoMetadata(start_offset="60s", end_offset="180s", fps=0.2))
    return curata(fabrica.cere_json(client, PROMPT, parts=[parte], incercari=2), link)


def incarca(f=BIBLIOTECA):
    try:
        d = json.loads(Path(f).read_text())
        return d if isinstance(d, dict) and isinstance(d.get("referinte"), list) else {"referinte": []}
    except FileNotFoundError:
        return {"referinte": []}
    except ValueError as e:
        print(f"{f} stricat ({e}); încep o bibliotecă nouă", file=sys.stderr)
        return {"referinte": []}


def invata(linkuri, out=BIBLIOTECA, analizor=analizeaza, pauza=4):
    bib = incarca(out)
    deja = {id_youtube(r.get("link")) for r in bib["referinte"]}
    noi, greseli = 0, []
    for link in linkuri:
        vid = id_youtube(link)
        if not vid:
            greseli.append(f"{link}: nu e un link YouTube")
            continue
        if vid in deja:
            continue
        try:
            bib["referinte"].append(analizor(link))
            deja.add(vid)
            noi += 1
        except Exception as e:                 # live, privat, cotă plină: mergem mai departe cu celelalte
            greseli.append(f"{vid}: {str(e)[:160]}")
        time.sleep(pauza)
    bib["actualizat"] = time.strftime("%Y-%m-%d")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(bib, ensure_ascii=False, indent=1) + "\n")
    return noi, greseli


# cuvinte care apar în aproape orice titlu de relaxare: nu spun nimic despre ce se vede, deci nu aleg referința
CUVINTE_GOALE = {"relaxing", "relaxare", "relaxant", "relaxantă", "relax", "music", "muzică", "muzica", "nature", "natura",
                 "natură", "peisaj", "sleep", "somn", "piano", "pian", "hours", "ore", "peaceful", "calm", "liniștit",
                 "linistit", "the", "and", "with", "for", "cu", "în", "din", "pentru", "4k", "meditation", "meditație"}


# cuvinte de peisaj foarte des întâlnite: un câmp de lavandă nu e un câmp de floarea-soarelui, deci valorează doar o
# jumătate; ce face tema anume (lavandă, bambus, handpan, cascadă, licurici) valorează un punct întreg
CUVINTE_LARGI = {"câmp", "camp", "field", "pădure", "padure", "forest", "lac", "lake", "apă", "apa", "water", "munte",
                 "munti", "munți", "mountain", "mountains", "râu", "rau", "river", "verde", "green", "noapte", "night",
                 "cer", "sky", "flori", "flowers", "garden", "grădină", "gradina", "vară", "summer", "dimineață",
                 "asian", "asiatic", "asiatică", "mistic", "mystical", "misty", "traditional", "tradițional"}


def _greutate(c):
    return 0.5 if c in CUVINTE_LARGI else 1.0


def potrivire(tema, bib=None, minim=0.0, cu_scor=False):
    """Referința cea mai apropiată de o temă (cuvinte comune, fără cele goale ca „relaxing”); None dacă nu se
    potrivește nimic. `minim`: scorul de la care o socotim potrivită (fabrica cere cel puțin un cuvânt întreg comun).
    Cu `cu_scor` întoarce (referința, scorul)."""
    bib = bib if bib is not None else incarca()
    cuv = set(re.findall(r"[a-zăâîșțţş]{3,}", (tema or "").lower())) - CUVINTE_GOALE
    best, scor_best = None, 0
    for r in bib["referinte"]:
        al = set(re.findall(r"[a-zăâîșțţş]{3,}", " ".join(r.get("cuvinte_cheie", []) + [r.get("tema_ro", "")]).lower()))
        al -= CUVINTE_GOALE
        # rude de cuvânt (cascadă/cascade, munți/munte): doar la cuvinte lungi, ca „for” să nu fie rudă cu „forest”
        scor = sum(_greutate(c) for c in cuv & al) + 0.5 * sum(
            _greutate(c) for c in cuv for a in al if c != a and min(len(c), len(a)) >= 5
            and (c.startswith(a[:5]) or a.startswith(c[:5])))
        if scor > scor_best:
            best, scor_best = r, scor
    if best is not None and scor_best < minim:
        best = None
    return (best, scor_best) if cu_scor else best


def poza_model(ref, iesire=None, lat=480, inalt=270):
    """O poză-model din paleta referinței (benzi de culoare în proporțiile ei, cu lumina și contrastul ei),
    pentru ochi.potriveste: are aceeași medie și aceeași împrăștiere a culorilor, fără nimic din clip."""
    import numpy as np
    from PIL import Image, ImageFilter
    a = np.zeros((inalt, lat, 3), np.float32)
    x = 0
    for i, p in enumerate(ref["paleta"]):
        w = lat - x if i == len(ref["paleta"]) - 1 else int(round(lat * p["procent"] / 100))
        a[:, x:x + w] = [int(p["hex"][k:k + 2], 16) for k in (1, 3, 5)]
        x += w
    # lumina și contrastul cerute (luminozitate 0-100 → media; contrast → cât se depărtează de medie)
    m = a.mean()
    a = (a - m) * (0.6 + ref["contrast"] / 100) + ref["luminozitate"] * 2.55
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
    if iesire:
        im.save(iesire)
    return im


def text_ro(r):
    pal = " ".join(p["hex"] for p in r["paleta"])
    return (f"{r['tema_ro']} ({r['calitate']}, claritate {r['claritate']}/100)\n"
            f"  paleta {pal} · lumină {r['luminozitate']} · contrast {r['contrast']} · saturație {r['saturatie']}"
            f" · căldură {r['caldura']:+d}\n  lumina: {r['lumina']}\n  se mișcă: {', '.join(r['efecte']) or 'nimic'}"
            f" · cameră: {r['camera']}\n  prompt: {r['prompt_en']}")


def test():
    import tempfile
    sys.path.insert(0, str(AICI))
    from ochi import _ycc_stat, potriveste
    from PIL import Image
    fals = {"tema_ro": "cascadă în pădure", "cuvinte_cheie": ["cascadă", "waterfall", "pădure", "forest"],
            "paleta": [{"hex": "#2E5A3A", "procent": 50}, {"hex": "#DDEEFF", "procent": 20}, {"hex": "#7A6A50", "procent": 30},
                       {"hex": "rosu", "procent": 5}],
            "luminozitate": 140, "contrast": 60, "saturatie": 55, "caldura": 20, "claritate": 90, "calitate": "4k",
            "lumina": "soare blând", "efecte": ["apa_curge", "dinozauri"], "camera": "fix", "prompt_en": "lush waterfall",
            "de_ce_arata_bine": ["verde viu"]}
    r = curata(fals, "https://youtu.be/AAAAAAAAAAA")
    assert len(r["paleta"]) == 3 and abs(sum(p["procent"] for p in r["paleta"]) - 100) < 0.5, r["paleta"]
    assert r["luminozitate"] == 100 and r["efecte"] == ["apa_curge"] and r["calitate"] == "4k"
    try:
        curata({"paleta": []})
        raise AssertionError("trebuia să refuze fără paletă")
    except ValueError:
        pass
    assert id_youtube("https://www.youtube.com/live/3X1hCL6GcIk?is=x") == "3X1hCL6GcIk"
    assert id_youtube("https://youtu.be/ztnf3sT1FSk?is=k") == "ztnf3sT1FSk"
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "bib.json"
        noi, gr = invata(["https://youtu.be/AAAAAAAAAAA", "https://youtu.be/BBBBBBBBBBB", "nu e link",
                          "https://youtu.be/AAAAAAAAAAA"], out,
                         analizor=lambda l: curata(dict(fals, tema_ro="licurici noaptea", cuvinte_cheie=["noapte", "licurici"])
                                                   if "BBB" in l else fals, l), pauza=0)
        assert noi == 2 and len(gr) == 1, (noi, gr)
        bib = incarca(out)
        assert potrivire("O cascadă mare în pădure", bib)["tema_ro"] == "cascadă în pădure"
        assert potrivire("grădină de noapte cu licurici", bib)["tema_ro"] == "licurici noaptea"
        assert potrivire("deșert", bib) is None
        assert potrivire("Relaxing Piano Music for Sleep", bib) is None          # doar cuvinte goale: nicio referință
        assert potrivire("cascadă", bib, minim=1) is not None and potrivire("cascadele", bib, minim=1) is None
        assert potrivire("pădure de mesteceni, birch forest", bib, minim=1.5) is None    # doar cuvinte largi: prea puțin
        # Ochiul mută o poză gri spre paleta referinței (verde, cald)
        model = poza_model(bib["referinte"][0])
        gri = Image.new("RGB", (320, 180), (128, 128, 128))
        m0, _ = _ycc_stat(gri)
        m1, _ = _ycc_stat(potriveste(gri, model, 0.8))
        mm, _ = _ycc_stat(model)
        assert abs(m1[1] - mm[1]) < abs(m0[1] - mm[1]) and abs(m1[2] - mm[2]) <= abs(m0[2] - mm[2]) + 0.5, (m0, m1, mm)
        (Path(d) / "stricat.json").write_text("{nu")
        assert incarca(Path(d) / "stricat.json") == {"referinte": []}
    print("referinte_vizuale: test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("linkuri", nargs="*")
    ap.add_argument("--tema", help="găsește referința potrivită unei teme")
    ap.add_argument("--model", metavar="POZA", help="cu --tema: scrie poza-model pentru ochi.py --referinta")
    ap.add_argument("--lista", action="store_true", help="arată toate referințele")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if a.lista:
        for r in incarca()["referinte"]:
            print(text_ro(r), "\n")
        return
    if a.tema:
        r = potrivire(a.tema)
        if not r:
            sys.exit("nicio referință nu se potrivește temei")
        print(text_ro(r))
        if a.model:
            poza_model(r, a.model)
            print(f"poza-model: {a.model} (folosește: python3 tools/ochi.py poza.jpg --referinta {a.model} --repara out.jpg)")
        return
    if not a.linkuri:
        ap.error("dă linkuri YouTube, --tema sau --lista")
    noi, gr = invata(a.linkuri)
    print(f"{noi} referințe noi în {BIBLIOTECA.relative_to(RADACINA)}")
    for g in gr:
        print("  !", g)


if __name__ == "__main__":
    main()
