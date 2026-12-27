#!/usr/bin/env python3
"""reteta_stil.py - Analistul de stil: învață „rețeta” din 2-3 clipuri YouTube care au mers bine.

Gemini se uită la fiecare link (YouTube îl redă direct pentru Gemini: clipul NU se descarcă) și scrie
regulile: cât durează hook-ul, cât de des se schimbă cadrul, cum apare textul, unde lovește sunetul,
culorile. Regulile se unesc într-o singură rețetă (fabrica/reteta-stil.json + o variantă de citit, .md),
iar Dispecerul și fabrica le folosesc la fiecare clip, doar ca stil: nu se copiază nimic din clipuri.

  python3 tools/reteta_stil.py https://youtube.com/shorts/ID1 https://youtu.be/ID2
  python3 tools/reteta_stil.py --test            # fără internet: probe cu răspunsuri false
"""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
RETETA = RADACINA / "fabrica" / "reteta-stil.json"
MAX_LINKURI = 3

ANIMATII = ("apare", "sare", "aluneca", "cuvant")       # cum intră textul pe ecran
POZITII = ("sus", "mijloc", "jos")
MARIMI = ("mic", "mediu", "mare")
STILURI_CULOARE = ("vii", "neon", "cyber", "uv", "termic", "infrarosu", "polarizare", "fuziune")
INTERZIS = re.compile(r"\b(christmas|xmas|santa|halloween|easter|cr[aă]ciun|pa[sș]te|revelion)\b", re.I)

PROMPT = """Ești analist de montaj video. Uită-te la clipul acesta (imagine ȘI sunet) și scrie REGULILE de stil
după care e făcut, ca un alt clip, cu altă temă și alte imagini, să poată folosi același ritm.
Nu copia textul, muzica, personajele sau imaginile lui: doar regulile.

Răspunde DOAR cu JSON, exact cu aceste chei:
{
 "hook_secunde": cât durează deschiderea care te ține să te uiți (număr, secunde),
 "hook_cum": în română, o propoziție: cum prinde atenția în primele secunde,
 "hook_exemplu_en": un hook NOU în engleză, în același stil (maxim 8 cuvinte, fără nume proprii),
 "taietura_secunde": cât stă în medie un cadru până la următorul (număr, secunde),
 "zoom": cât de mult se mișcă imaginea (0 = fix, 0.03 = lent, 0.08 = vizibil, 0.15 = rapid),
 "treceri_secunde": cât durează o trecere între cadre (0 = tăietură bruscă),
 "text_animatie": unul din "apare" | "sare" | "aluneca" | "cuvant" (cuvânt cu cuvânt),
 "text_pozitie": "sus" | "mijloc" | "jos",
 "text_marime": "mic" | "mediu" | "mare",
 "cuvinte_pe_ecran": câte cuvinte apar odată (număr),
 "sunet_pe_taietura": true dacă tăieturile cad pe bătaia muzicii sau au un sunet scurt,
 "natura_db": cât de tare e fundalul de natură față de muzică (dB, de la -24 la -6; -12 dacă nu e),
 "culori": unul din "vii" | "neon" | "cyber" | "uv" | "termic" | "infrarosu" | "polarizare" | "fuziune" | "",
 "lumini": cât de multe efecte de lumină (0 = deloc, 1 = multe),
 "structura": 3-6 etape scurte în română, în ordinea din clip (ex. "hook cu întrebare", "3 cadre rapide"),
 "observatii": 3-6 lucruri în română care fac clipul să meargă bine
}"""


def id_youtube(link):
    """Din orice link YouTube (watch, youtu.be, shorts) scoate ID-ul de 11 caractere; altfel None."""
    m = re.fullmatch(r"https?://(?:(?:www|m)\.)?(?:youtube\.com/(?:watch\?(?:[^#\s]*&)?v=|shorts/|live/)|youtu\.be/)"
                     r"([A-Za-z0-9_-]{11})(?:[?&#][^\s]*)?", link.strip())
    return m.group(1) if m else None


def linkuri_din(text):
    """Linkurile YouTube dintr-un text (cererea lui Igor), fără dubluri, în forma curată."""
    vazute, rez = set(), []
    for brut in re.findall(r"https?://[^\s\"'<>]+", text or ""):
        i = id_youtube(brut.rstrip(".,;)"))
        if i and i not in vazute:
            vazute.add(i)
            rez.append(f"https://www.youtube.com/watch?v={i}")
    return rez[:MAX_LINKURI]


def _num(v, lo, hi, implicit):
    try:
        x = float(v)
    except (TypeError, ValueError, OverflowError):
        return implicit
    if x != x or x in (float("inf"), float("-inf")):
        return implicit
    return round(max(lo, min(hi, x)), 3)


def _text(v, n):
    t = re.sub(r"(?i)\b(?:https?://|www\.)\S*", " ", str(v or ""))     # fără linkuri din textul unui clip străin
    t = re.sub(r"[<>@`\r\n\x00\[\]|]", " ", t).strip()
    t = " ".join(t.split())
    return "" if INTERZIS.search(t) else t[:n]


def curata(r):
    """Păstrează doar cheile știute, cu valori în limite (ce vine de la Gemini nu e de încredere)."""
    r = r if isinstance(r, dict) else {}
    alege = lambda v, opt, impl: v if v in opt else impl
    hook = _text(r.get("hook_exemplu_en"), 60)
    return {
        "hook_secunde": _num(r.get("hook_secunde"), 0.5, 6, 2),
        "hook_cum": _text(r.get("hook_cum"), 160),
        "hook_exemplu_en": " ".join(hook.split()[:8]),
        "taietura_secunde": _num(r.get("taietura_secunde"), 1, 15, 6),
        "zoom": _num(r.get("zoom"), 0, 0.15, 0.04),
        "treceri_secunde": _num(r.get("treceri_secunde"), 0, 2.5, 1),
        "text_animatie": alege(r.get("text_animatie"), ANIMATII, "cuvant"),
        "text_pozitie": alege(r.get("text_pozitie"), POZITII, "mijloc"),
        "text_marime": alege(r.get("text_marime"), MARIMI, "mare"),
        "cuvinte_pe_ecran": int(_num(r.get("cuvinte_pe_ecran"), 1, 12, 4)),
        "sunet_pe_taietura": r.get("sunet_pe_taietura") is True or str(r.get("sunet_pe_taietura")).lower() == "true",
        "natura_db": _num(r.get("natura_db"), -24, -6, -12),
        "culori": alege(r.get("culori"), STILURI_CULOARE, ""),
        "lumini": _num(r.get("lumini"), 0, 1.5, 0),
        "structura": [t for t in (_text(x, 80) for x in (r.get("structura") or [])[:6] if isinstance(x, str)) if t],
        "observatii": [t for t in (_text(x, 160) for x in (r.get("observatii") or [])[:6] if isinstance(x, str)) if t],
    }


def uneste(analize):
    """Mai multe analize → o rețetă: numerele se mediază, alegerile merg după majoritate, listele se adună."""
    if not analize:
        raise ValueError("nicio analiză")
    rez = {}
    for k, v in analize[0].items():
        valori = [a[k] for a in analize]
        if isinstance(v, bool):
            rez[k] = sum(valori) * 2 >= len(valori)
        elif isinstance(v, (int, float)):
            m = sum(valori) / len(valori)
            rez[k] = int(round(m)) if isinstance(v, int) else round(m, 3)
        elif isinstance(v, list):
            vazute, lista = set(), []
            for x in (x for lst in valori for x in lst):
                if x.lower() not in vazute:
                    vazute.add(x.lower())
                    lista.append(x)
            rez[k] = lista[:8]
        else:
            nevide = [x for x in valori if x]
            rez[k] = max(set(nevide), key=nevide.count) if nevide else ""
    return rez


def analizeaza(link, client=None):
    """Un clip → regulile lui (Gemini primește linkul YouTube; nu descărcăm nimic)."""
    sys.path.insert(0, str(AICI))
    import fabrica
    from google.genai import types
    client = client or fabrica.gemini()
    parte = types.Part(file_data=types.FileData(file_uri=link))
    return curata(fabrica.cere_json(client, PROMPT, parts=[parte], incercari=2))


def _md(t):
    """Textul vine dintr-un clip străin (prin Gemini): în fișierul public nu are voie să devină link sau formatare."""
    return re.sub(r"([\\`*_{}\[\]()#+!|>~])", r"\\\1", str(t))


def citibil(reteta):
    """Varianta pentru om (Igor o poate citi și schimba din GitHub)."""
    r = {k: (_md(v) if isinstance(v, str) else [_md(x) for x in v] if isinstance(v, list) else v)
         for k, v in reteta["reguli"].items()}
    rand = ["# Rețeta de stil", "",
            f"Învățată pe {reteta['data']} din {len(reteta['surse'])} clipuri (analizate de Gemini, nedescărcate).",
            "Fabrica și Dispecerul o folosesc la fiecare clip, doar ca ritm și stil.", "",
            "| Regula | Valoarea |", "|---|---|",
            f"| Hook | {r['hook_secunde']} s: {r['hook_cum'] or '-'} |",
            f"| Exemplu de hook nou | {r['hook_exemplu_en'] or '-'} |",
            f"| Un cadru stă | {r['taietura_secunde']} s |",
            f"| Mișcarea imaginii (zoom) | {r['zoom']} |",
            f"| Trecerile | {r['treceri_secunde']} s |",
            f"| Textul | {r['text_animatie']}, {r['text_pozitie']}, {r['text_marime']}, {r['cuvinte_pe_ecran']} cuvinte odată |",
            f"| Sunet pe tăietură | {'da' if r['sunet_pe_taietura'] else 'nu'} |",
            f"| Natura față de muzică | {r['natura_db']} dB |",
            f"| Culori | {r['culori'] or 'cele ale pozelor'} |",
            f"| Lumini | {r['lumini']} |", ""]
    if r["structura"]:
        rand += ["## Structura", ""] + [f"{i}. {s}" for i, s in enumerate(r["structura"], 1)] + [""]
    if r["observatii"]:
        rand += ["## De ce merg clipurile", ""] + [f"- {s}" for s in r["observatii"]] + [""]
    rand += ["## Sursele", ""] + [f"- {s}" for s in reteta["surse"]] + [""]
    if reteta.get("nereusite"):
        rand += ["## Nu s-au putut analiza", ""] + [f"- {s}" for s in reteta["nereusite"]] + [""]
    return "\n".join(rand)


def invata(linkuri, out=RETETA, analizor=analizeaza):
    """Analizează fiecare link (o greșeală la unul nu le strică pe celelalte) și scrie rețeta."""
    linkuri = [l for l in (linkuri_din(" ".join(linkuri))) if l][:MAX_LINKURI]
    if not linkuri:
        raise SystemExit("Dă-mi 1-3 linkuri YouTube (watch, youtu.be sau shorts).")
    analize, nereusite = [], []
    for l in linkuri:
        try:
            analize.append(analizor(l))
            print(f"✔ {l}", flush=True)
        except Exception as e:
            mesaj = str(e)
            for k, v in os.environ.items():
                if v and len(v) >= 8 and re.search(r"KEY|TOKEN|SECRET", k):
                    mesaj = mesaj.replace(v, "***")
            nereusite.append(f"{l} ({type(e).__name__}: {_text(mesaj, 120)})")
            print(f"✖ {l}: {mesaj[:200]}", flush=True)
    if not analize:
        raise RuntimeError("niciun clip nu s-a putut analiza: " + "; ".join(nereusite))
    reteta = {"data": time.strftime("%Y-%m-%d"), "surse": [l for l in linkuri if not any(n.startswith(l) for n in nereusite)],
              "nereusite": nereusite, "reguli": uneste(analize)}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(reteta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    out.with_suffix(".md").write_text(citibil(reteta), encoding="utf-8")
    return reteta


def incarca(f=RETETA):
    """Rețeta salvată (curățată din nou, în caz că cineva a editat-o de mână) sau None."""
    try:
        r = json.loads(Path(f).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as e:
        print(f"⚠️ rețeta de stil {f} nu se poate citi ({type(e).__name__}): merg fără ea", file=sys.stderr)
        return None
    return {**r, "reguli": curata(r.get("reguli")), "surse": [s for s in (r.get("surse") if isinstance(r.get("surse"), list) else []) if isinstance(s, str)]} \
        if isinstance(r, dict) else None


def test():
    import tempfile
    assert id_youtube("https://youtube.com/shorts/VZfvzFEtpu4?is=WU2i") == "VZfvzFEtpu4"
    assert id_youtube("https://youtu.be/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert id_youtube("https://www.youtube.com/watch?feature=x&v=dQw4w9WgXcQ&t=3") == "dQw4w9WgXcQ"
    assert id_youtube("https://evil.com/watch?v=dQw4w9WgXcQ") is None
    assert id_youtube("https://youtube.com.evil.com/shorts/dQw4w9WgXcQ") is None
    assert linkuri_din("vezi https://youtu.be/dQw4w9WgXcQ, https://youtube.com/shorts/dQw4w9WgXcQ și "
                       "https://youtu.be/aaaaaaaaaaa https://youtu.be/bbbbbbbbbbb https://youtu.be/ccccccccccc") == \
        ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=aaaaaaaaaaa",
         "https://www.youtube.com/watch?v=bbbbbbbbbbb"]
    rau = curata({"hook_secunde": "inf", "zoom": 9, "text_animatie": "explodeaza", "culori": "rosu",
                  "hook_exemplu_en": "<script>Merry Christmas</script> one two three four five six seven",
                  "structura": ["a", 5, "b"] * 5, "natura_db": "nan", "cuvinte_pe_ecran": -3, "extra": "x"})
    assert rau["hook_secunde"] == 2 and rau["zoom"] == 0.15 and rau["text_animatie"] == "cuvant"
    assert rau["culori"] == "" and rau["hook_exemplu_en"] == "" and rau["natura_db"] == -12
    assert rau["cuvinte_pe_ecran"] == 1 and "extra" not in rau and len(rau["structura"]) <= 6
    assert _text("[Click aici](https://phish.ro) | www.rau.ro", 80) == "Click aici (", _text("[Click aici](https://phish.ro) | www.rau.ro", 80)
    assert _md("a*b_[c]") == "a\\*b\\_\\[c\\]"
    assert all(isinstance(s, str) for s in rau["structura"])
    a = curata({"hook_secunde": 1, "taietura_secunde": 2, "zoom": 0.1, "text_animatie": "sare", "culori": "vii",
                "sunet_pe_taietura": True, "structura": ["hook cu întrebare"], "observatii": ["ritm rapid"]})
    b = curata({"hook_secunde": 3, "taietura_secunde": 4, "zoom": 0.02, "text_animatie": "sare", "culori": "neon",
                "sunet_pe_taietura": False, "structura": ["Hook cu întrebare", "final cu buclă"]})
    u = uneste([a, b])
    assert u["hook_secunde"] == 2 and u["taietura_secunde"] == 3 and u["text_animatie"] == "sare"
    assert u["sunet_pe_taietura"] is True and u["structura"] == ["hook cu întrebare", "final cu buclă"]
    raspunsuri = {"https://www.youtube.com/watch?v=aaaaaaaaaaa": a, "https://www.youtube.com/watch?v=bbbbbbbbbbb": b}

    def fals(link):
        if link not in raspunsuri:
            raise RuntimeError("clip privat")
        return raspunsuri[link]
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "reteta-stil.json"
        r = invata(["https://youtu.be/aaaaaaaaaaa", "https://youtu.be/ccccccccccc", "https://youtu.be/bbbbbbbbbbb"],
                   out, analizor=fals)
        assert len(r["surse"]) == 2 and len(r["nereusite"]) == 1, r
        assert incarca(out)["reguli"]["taietura_secunde"] == 3
        md = out.with_suffix(".md").read_text()
        assert "Rețeta de stil" in md and "ccccccccccc" in md and "hook cu întrebare" in md
        try:
            invata(["https://youtu.be/ccccccccccc"], out, analizor=fals)
            raise AssertionError("trebuia să cadă")
        except RuntimeError:
            pass
    print("reteta_stil: toate probele au trecut")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("linkuri", nargs="*", help="1-3 linkuri YouTube")
    ap.add_argument("--out", default=str(RETETA))
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    r = invata(a.linkuri, a.out)
    print(json.dumps(r["reguli"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
