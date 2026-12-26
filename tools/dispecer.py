#!/usr/bin/env python3
"""Dispecerul: un singur mesaj în română, iar agenții fabricii fac singuri tot lanțul (poze, culori, lumini,
muzică, sunet de natură, mixaj, verificare, Short, miniatură, trei formate).

Ideea vine din fluxurile n8n cu agenți (un declanșator de chat -> un agent-șef -> sub-agenți, fiecare cu
uneltele lui): aici declanșatorul e un issue „Fă: …” pe GitHub (merge și de pe telefon), agentul-șef e
Dispecerul, iar uneltele sunt programele noastre din tools/, toate gratuite.

  python3 tools/dispecer.py "Fă un Short cu o lagună tropicală, culori vii, pian și valuri" --out iesire
  python3 tools/dispecer.py "8 poze verticale cu aurora boreală, stil neon" --doar-plan
  python3 tools/dispecer.py --unelte                 # agenții și uneltele lor
  python3 tools/dispecer.py "…" --test --out x       # fără internet: poze de probă, Short mic
  python3 tools/dispecer.py --verifica               # testele Dispecerului

Planul îl face Gemini (dacă există GEMINI_API_KEY, gratuit) după catalogul de unelte de mai jos; orice unealtă
sau parametru necunoscut e scos, iar dacă Gemini nu răspunde, planul îl fac regulile locale (fără cheie).
Fiecare pas e o comandă separată, cu limită de timp; dacă un pas cade, raportul spune care și de ce.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
PY = sys.executable or "python3"
MEMORIE = RADACINA / "fabrica" / "dispecer-istoric.json"
INTERZIS = re.compile(r"\b(christmas|xmas|santa|halloween|easter|cr[aă]ciun|anul nou|pa[sș]te|revelion|"
                      r"mo[sș] cr[aă]ciun|brad de cr[aă]ciun|valentine)\b", re.I)

# Stilurile, rețetele și sunetele le citim din unelte, ca lista să fie mereu la zi.
sys.path.insert(0, str(AICI))
try:
    import coloreaza as _col
    STILURI_CULOARE = list(_col.STILURI)
except Exception as e:              # unealta lipsă nu trebuie să oprească Dispecerul, dar se vede în jurnal
    print("   (coloreaza.py nu s-a putut citi:", str(e)[:120], ")", file=sys.stderr)
    STILURI_CULOARE = []
try:
    import natura as _nat
    SUNETE_NATURA = list(_nat.SUNETE)
except Exception as e:
    print("   (natura.py nu s-a putut citi:", str(e)[:120], ")", file=sys.stderr)
    SUNETE_NATURA = []

# ----------------------------------------------------------------------------------------------------
# Agenții și uneltele lor (ca nodurile „Tool” legate de un „AI Agent” în n8n)
AGENTI = {
    "Fotograful": "aduce pozele: le generează gratuit (FLUX) sau le caută în surse libere (Pexels, Unsplash)",
    "Coloristul": "dă pozelor un stil de culoare (vii, neon, cyber, termic…) fără să schimbe forma lor",
    "Iluminatorul": "pune lumini pe poze (raze de soare, bokeh, oglindă de apă…), ales singur după poză",
    "Muzicianul": "compune piese noi de pian și instrumente reale, de fiecare dată altele",
    "Sunetistul": "alege sunetul de natură potrivit temei și îl pune încet sub muzică",
    "Urechea": "ascultă fiecare piesă nouă; dacă nu sună bine, Muzicianul compune alta (verificatorul muzicii)",
    "Editorul": "face Short-ul vertical, miniatura și cele trei formate (16:9, 9:16, 1:1)",
    "Fabrica": "clipul lung de 3 ore, cap-coadă (planul, pozele, muzica, controlul, livrarea)",
}

UNELTE = {
    "poze": {"agent": "Fotograful", "descriere": "generează N poze pe temă (gratuit), orizontale sau verticale",
             "param": {"tema": "text în engleză", "n": "1-16", "vertical": "true/false"}},
    "poze_reale": {"agent": "Fotograful", "descriere": "caută poze reale libere de drepturi (cere cheie Pexels/Unsplash)",
                   "param": {"tema": "text în engleză", "n": "1-16", "vertical": "true/false"}},
    "culori": {"agent": "Coloristul", "descriere": "aplică un stil de culoare pe toate pozele",
               "param": {"stil": "|".join(STILURI_CULOARE) or "vii"}},
    "lumini": {"agent": "Iluminatorul", "descriere": "efecte de lumină alese automat pentru fiecare poză",
               "param": {"putere": "0.2-1.5"}},
    "muzica": {"agent": "Muzicianul", "descriere": "compune o piesă nouă",
               "param": {"stil": "calm|somn|terapeutic", "secunde": "30-900", "frecventa": "432|528|… (doar terapeutic)"}},
    "natura": {"agent": "Sunetistul", "descriere": "sunet real de natură (CC0) potrivit temei",
               "param": {"sunet": "|".join(SUNETE_NATURA) or "auto"}},
    "mixaj": {"agent": "Sunetistul", "descriere": "pune natura cu ~12 dB sub muzică, cu intrare și ieșire line", "param": {}},
    "short": {"agent": "Editorul", "descriere": "Short vertical 58 s 2160x3840 din poze + muzică, cu butoanele canalului",
              "param": {"hook": "text scurt în engleză, | = rând nou"}},
    "miniatura": {"agent": "Editorul", "descriere": "miniatura cu cea mai frumoasă poză și textul pe ea",
                  "param": {"text": "tema în engleză, scurt"}},
    "trei_formate": {"agent": "Editorul", "descriere": "din Short: 16:9, 9:16 și 1:1 (Instagram)", "param": {}},
    "fabrica": {"agent": "Fabrica", "descriere": "clipul lung de 3 ore cap-coadă (durează 1-2 ore)",
                "param": {"tema": "text", "stil": "stil de culoare opțional", "muzica": "auto|calm|somn|terapeutic"}},
}
# Ordinea în care pot merge pașii (fiecare unealtă folosește ce au lăsat cele dinainte)
ORDINE = ["poze", "poze_reale", "culori", "lumini", "muzica", "natura", "mixaj",
          "short", "miniatura", "trei_formate", "fabrica"]


def fara_diacritice(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


# ----------------------------------------------------------------------------------------------------
# Planul fără cheie: reguli simple pe cuvinte
CUVINTE_NATURA = {"valuri": r"valur|ocean|mare\b|plaj|lagun|wave|beach|sea", "ploaie": r"ploa|rain",
                  "parau": r"par[aă]u|izvor|stream|creek|river|r[aâ]u\b", "cascada": r"cascad|waterfall",
                  "pasari": r"p[aă]s[aă]r|bird", "vant": r"v[aâ]nt|wind", "greieri": r"greier|cricket|noapte de var",
                  "foc": r"\bfoc\b|semineu|fire|campfire", "furtuna": r"furtun|tunet|storm|thunder", "lac": r"\blac|lake"}
TRADUCERI = {"lagun": "lagoon", "tropical": "tropical", "munt": "mountain", "lac": "lake", "padur": "forest",
             "cascad": "waterfall", "plaj": "beach", "valur": "waves", "mare": "sea", "ocean": "ocean", "apus": "sunset",
             "rasarit": "sunrise", "aurora": "northern lights", "zapad": "snow", "iarn": "winter", "toamn": "autumn",
             "primavar": "spring", "flori": "flowers", "lavand": "lavender", "desert": "desert", "dun": "dunes",
             "stel": "stars", "noapte": "night", "luna": "moon", "ploa": "rain", "parau": "stream", "rau": "river",
             "bambus": "bamboo", "insul": "island", "palmier": "palm trees", "gheata": "ice", "ghetar": "glacier",
             "pestera": "cave", "corali": "coral reef", "gradin": "garden", "zen": "zen", "cires": "cherry blossoms",
             "turcoaz": "turquoise", "auri": "golden", "verde": "green", "albastr": "blue", "ceai": "tea plantation",
             "fiord": "fjord", "foc": "campfire", "tabar": "camp", "semineu": "fireplace", "cabana": "cabin",
             "sticl": "glass bottles", "alearg": "running", "zbor": "flying", "oras": "city", "farul": "lighthouse", "faruri": "lighthouse", "vale": "valley", "deal": "hills", "nuferi": "water lilies", "orez": "rice terraces"}
CUVINTE_UMPLUTURA = r"\b(f[aă]|fa-mi|f[aă]-mi|vreau|te rog|un|o|cu|si|și|de|din|la|pe|in|în|pentru|mi|imi|îmi|" \
                    r"short(ul)?|shorts|video|clip(ul)?|poze?|imagini|vertical[eă]?|orizontal[eă]?|muzic[aă]|" \
                    r"pian|stil(ul)?|culori|lumini?|efecte|miniatur[aă]|trei|3|formate|sunet|natur[aă]|gata|" \
                    r"automat|tot|totul|calm[aă]?|somn|terapeutic[aă]?|hz|\d+)\b"


def tema_engleza(cerere):
    """Din „lagună tropicală la apus” face „tropical lagoon sunset” (aproximativ, pentru generatorul de poze)."""
    m = re.search(r"[\"„“”']([^\"„“”']{3,120})[\"„“”']", cerere)
    brut = (m.group(1) if m else cerere).lower()
    text = fara_diacritice(brut)
    if not re.search(r"[ăâîșşțţ]", brut) and re.fullmatch(r"[a-z0-9 ,.&'-]+", text) \
            and not re.search(r"\b(si|cu|de|la|fa|vreau|care|pe|din|ore|poze|muzica|printre|cineva|vreau)\b", text):
        return " ".join(text.split())[:120].lstrip("-")       # e deja în engleză
    cuvinte = []
    for cuv in re.findall(r"[a-z]+", text):
        for cheie, en in TRADUCERI.items():
            if cuv.startswith(cheie) and en not in cuvinte:
                cuvinte.append(en)
                break
    return " ".join(cuvinte[:8]) or "calm nature landscape"


def scurt(text, n):
    """Taie la un cuvânt întreg, nu în mijlocul lui."""
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0]


def planifica_reguli(cerere):
    t = fara_diacritice(cerere)
    tema = tema_engleza(cerere)
    pasi = []
    lung = bool(re.search(r"\b(3|trei) ore\b|video lung|clip lung|3h\b|3 hours", t))
    if lung:
        p = {"tema": tema}
        stil = next((s for s in STILURI_CULOARE if re.search(r"\b" + s + r"\b", t)), "")
        if stil:
            p["stil"] = stil
        p["muzica"] = "somn" if "somn" in t or "sleep" in t else "terapeutic" if "terapeutic" in t else "auto"
        return [{"unealta": "fabrica", "param": p}]
    vrea_short = bool(re.search(r"\bshorts?\b|reel|tiktok|58 ?s", t))
    doar_poze = not vrea_short and bool(re.search(r"\bpoz|imagin|miniatur|thumbnail", t)) and not re.search(r"muzic|melodi|piesa", t)
    doar_muzica = not vrea_short and bool(re.search(r"muzic|melodi|piesa", t)) and not re.search(r"\bpoz|imagin", t)
    m = re.search(r"(\d+)\s*(?:de\s+)?(poze|imagini)", t)
    n = max(1, min(int(m.group(1)), 16)) if m else (6 if vrea_short else 8)
    vertical = vrea_short or bool(re.search(r"vertical|9:16|telefon", t))
    if not doar_muzica:
        pasi.append({"unealta": "poze_reale" if re.search(r"\breal[ea]?\b|fotografii adevarate", t) else "poze",
                     "param": {"tema": tema, "n": n, "vertical": vertical}})
        stil = next((s for s in STILURI_CULOARE if re.search(r"\b" + s + r"\b", t)), "")
        if not stil and re.search(r"culori vii|vivid|saturat", t) and "vii" in STILURI_CULOARE:
            stil = "vii"
        if stil:
            pasi.append({"unealta": "culori", "param": {"stil": stil}})
        if re.search(r"lumin|raze|efecte|bokeh|stralucir", t):
            pasi.append({"unealta": "lumini", "param": {"putere": 1.0}})
    if not doar_poze:
        stil_m = "somn" if re.search(r"somn|sleep|adormi", t) else "terapeutic" if re.search(r"terapeut|\d{3} ?hz", t) else "calm"
        pm = {"stil": stil_m, "secunde": 70 if vrea_short else int(re.search(r"(\d+)\s*(?:de\s+)?min", t).group(1)) * 60
              if re.search(r"(\d+)\s*(?:de\s+)?min", t) else 180}
        f = re.search(r"(\d{3}) ?hz", t)
        if f and stil_m == "terapeutic":
            pm["frecventa"] = int(f.group(1))
        pasi.append({"unealta": "muzica", "param": pm})
        sunet = next((s for s, rx in CUVINTE_NATURA.items() if re.search(rx, t) and s in SUNETE_NATURA), "")
        if sunet or not re.search(r"fara natura|doar muzica|doar pian", t):
            pasi.append({"unealta": "natura", "param": {"sunet": sunet or "auto"}})
            pasi.append({"unealta": "mixaj", "param": {}})
    if vrea_short:
        pasi.append({"unealta": "short", "param": {"hook": "Need a calm moment?|Breathe with me"}})
    if not doar_muzica and (vrea_short or re.search(r"miniatur|thumbnail", t)):
        pasi.append({"unealta": "miniatura", "param": {"text": scurt(tema.title(), 40)}})
    if vrea_short and re.search(r"trei formate|3 formate|instagram|1:1|toate formatele", t):
        pasi.append({"unealta": "trei_formate", "param": {}})
    return pasi


# ----------------------------------------------------------------------------------------------------
# Planul cu Gemini (opțional) + curățarea oricărui plan
def catalog_text():
    rand = [f"- {n} ({u['agent']}): {u['descriere']}. Parametri: " +
            (", ".join(f"{k}={v}" for k, v in u["param"].items()) or "niciunul") for n, u in UNELTE.items()]
    return "\n".join(rand)


def planifica_gemini(cerere):
    """Întoarce (pasi, motiv). Fără cheie sau dacă Gemini nu răspunde: (None, motivul)."""
    if not os.environ.get("GEMINI_API_KEY"):
        return None, "fără GEMINI_API_KEY: plan din reguli locale"
    try:
        import fabrica                                  # are deja alegerea modelului și reîncercările
        reguli = (RADACINA / "agenti" / "dispecer.md").read_text(encoding="utf-8")
        prompt = (f"{reguli}\n\nUNELTE DISPONIBILE:\n{catalog_text()}\n\nCEREREA LUI IGOR: {cerere}\n\n"
                  'Răspunde DOAR cu JSON: {"pasi": [{"unealta": "...", "param": {...}}], "de_ce": "o propoziție"}')
        r = fabrica.cere_json(fabrica.gemini(), prompt, incercari=2)
        return (r.get("pasi") if isinstance(r, dict) else None), "plan Gemini: " + str(r.get("de_ce", ""))[:200]
    except Exception as e:
        return None, f"Gemini n-a dat plan ({ascunde(str(e))[:160]}): plan din reguli locale"


def _num(v, lo, hi, implicit):
    try:
        return max(lo, min(hi, int(float(v))))
    except (TypeError, ValueError, OverflowError):
        return implicit


def curata_plan(pasi, cerere=""):
    """Păstrează doar unelte și parametri cunoscuți, în ordinea bună, fără dubluri; adaugă pașii lipsă."""
    curat, vazut = [], set()
    for p in pasi or []:
        if not isinstance(p, dict) or p.get("unealta") not in UNELTE or p["unealta"] in vazut:
            continue
        u, par = p["unealta"], p.get("param") or {}
        par = {k: v for k, v in par.items() if k in UNELTE[u]["param"]} if isinstance(par, dict) else {}
        if u in ("poze", "poze_reale"):
            par["n"] = _num(par.get("n"), 1, 16, 8)
            par["vertical"] = str(par.get("vertical", "")).lower() in ("true", "1", "da", "yes")
            par["tema"] = str(par.get("tema") or tema_engleza(cerere))[:160]
        if u == "culori" and par.get("stil") not in STILURI_CULOARE:
            continue
        if u == "lumini":
            try:
                par["putere"] = max(0.2, min(1.5, float(par.get("putere", 1.0))))
                if par["putere"] != par["putere"]:            # NaN
                    par["putere"] = 1.0
            except (TypeError, ValueError, OverflowError):
                par["putere"] = 1.0
        if u == "muzica":
            par["stil"] = par.get("stil") if par.get("stil") in ("calm", "somn", "terapeutic") else "calm"
            par["secunde"] = _num(par.get("secunde"), 30, 900, 180)
            if par["stil"] != "terapeutic" or str(par.get("frecventa", "")) not in {str(f) for f in
                                                                                     (174, 285, 396, 417, 432, 528, 639, 741, 852, 963)}:
                par.pop("frecventa", None)
        if u == "natura" and par.get("sunet") not in SUNETE_NATURA:
            par["sunet"] = "auto"
        for k in ("hook", "text", "tema"):
            if k in par:
                par[k] = re.sub(r"[\r\n\x00]", " ", str(par[k]))[:160].lstrip("-– ")
                if INTERZIS.search(par[k]):                  # nici planul AI nu are voie la sărbători
                    par[k] = "calm nature landscape"
        vazut.add(u)
        curat.append({"unealta": u, "param": par})
    if "fabrica" in vazut:                               # clipul lung își face singur tot restul
        return [p for p in curat if p["unealta"] == "fabrica"]
    if "short" in vazut and "muzica" not in vazut:       # Short-ul are nevoie de muzică
        curat.append({"unealta": "muzica", "param": {"stil": "calm", "secunde": 70}})
        vazut.add("muzica")
    if "short" in vazut and not vazut & {"poze", "poze_reale"}:
        curat.append({"unealta": "poze", "param": {"tema": tema_engleza(cerere), "n": 6, "vertical": True}})
    if "short" in vazut:                                 # Short-ul e mereu vertical
        for p in curat:
            if p["unealta"] in ("poze", "poze_reale"):
                p["param"]["vertical"] = True
    if "mixaj" in vazut and "natura" not in vazut:
        curat = [p for p in curat if p["unealta"] != "mixaj"]
    if "natura" in vazut and "mixaj" not in vazut and "muzica" in vazut:
        curat.append({"unealta": "mixaj", "param": {}})
    if "trei_formate" in vazut and "short" not in vazut:
        curat = [p for p in curat if p["unealta"] != "trei_formate"]
    return sorted(curat, key=lambda p: ORDINE.index(p["unealta"]))


def planifica(cerere, fara_ai=False):
    if INTERZIS.search(cerere):
        raise SystemExit("Fără material de sărbători (regula lui Igor). Alege o temă de natură.")
    pasi, motiv = (None, "plan din reguli locale (--fara-ai)") if fara_ai else planifica_gemini(cerere)
    if pasi:
        curat = curata_plan(pasi, cerere)
        if curat:
            return curat, motiv
        motiv += " (planul Gemini nu avea unelte valide: plan din reguli locale)"
    return curata_plan(planifica_reguli(cerere), cerere), motiv


# ----------------------------------------------------------------------------------------------------
# Execuția: fiecare unealtă primește „ctx” (ce au lăsat cele dinainte) și scrie ce a produs
TERMEN = [None]          # ora (time.time) până la care trebuie să termine tot lanțul (--buget)


def ascunde(text):
    """Scoate valorile cheilor din mesajele de eroare, ca raportul public să nu le arate niciodată."""
    for k, v in os.environ.items():
        if v and len(v) >= 8 and re.search(r"KEY|TOKEN|SECRET|PASS", k):
            text = text.replace(v, "***")
    return text


def ruleaza(cmd, timp=1800, cwd=None):
    if TERMEN[0]:
        ramas = TERMEN[0] - time.time()
        if ramas < 20:
            raise RuntimeError("s-a terminat timpul lanțului (--buget)")
        timp = min(timp, ramas)
    print("   $", ascunde(" ".join(str(c) for c in cmd))[:300], flush=True)
    r = subprocess.run([str(c) for c in cmd], cwd=cwd, capture_output=True, text=True, timeout=timp)
    if r.returncode != 0:
        raise RuntimeError(ascunde(f"comanda a ieșit cu {r.returncode}: {(r.stderr or r.stdout).strip()[-400:]}"))
    return r.stdout


def poze_din(d):
    return sorted(p for p in Path(d).glob("*.jpg") if p.name not in ("foaie.jpg", "miniatura.jpg"))


def poze_de_proba(dest, n, vertical, tema):
    """Pentru --test: poze colorate fără internet (degradeuri cu un soare), ca lanțul să poată fi încercat."""
    from PIL import Image, ImageDraw
    w, h = (540, 960) if vertical else (960, 540)
    culori = [((14, 165, 233), (253, 230, 138)), ((34, 197, 94), (250, 204, 21)), ((139, 92, 246), (244, 114, 182)),
              ((6, 182, 212), (245, 158, 11)), ((30, 64, 175), (147, 197, 253)), ((21, 128, 61), (167, 243, 208))]
    Path(dest).mkdir(parents=True, exist_ok=True)
    for i in range(n):
        a, b = culori[i % len(culori)]
        im = Image.new("RGB", (w, h))
        dr = ImageDraw.Draw(im)
        for y in range(h):
            k = y / h
            dr.line([(0, y), (w, y)], fill=tuple(int(a[j] * (1 - k) + b[j] * k) for j in range(3)))
        r = w // 8
        dr.ellipse([w * 0.6, h * 0.2, w * 0.6 + r, h * 0.2 + r], fill=(255, 245, 200))
        im.save(Path(dest) / f"proba_{i + 1:02d}.jpg", quality=90)


def u_poze(p, ctx, a):
    d = ctx["work"] / "poze"
    shutil.rmtree(d, ignore_errors=True)               # la reîncercare pornim curat
    if a.test:
        poze_de_proba(d, p["n"], p["vertical"], p["tema"])
    else:
        cmd = [PY, AICI / "regizor_poze.py", f"--tema={p['tema']}", "--n", p["n"], "--genereaza", "--dir", d,
               "--calitate", "4k"]
        if p["vertical"]:
            cmd.append("--vertical")
        ruleaza(cmd, timp=2700)
    if not poze_din(d):
        raise RuntimeError("nicio poză nu a ieșit")
    ctx["poze"], ctx["vertical"], ctx["tema"] = d, p["vertical"], p["tema"]
    return f"{len(poze_din(d))} poze în {d.name}/"


def u_poze_reale(p, ctx, a):
    d = ctx["work"] / "poze"
    shutil.rmtree(d, ignore_errors=True)               # la reîncercare pornim curat
    if a.test:
        poze_de_proba(d, p["n"], p["vertical"], p["tema"])
    else:
        ruleaza([PY, AICI / "fotograf.py", f"--tema={p['tema']}", "--tip", "poze", "--n", p["n"], "--descarca", d,
                 "--orientare", "portrait" if p["vertical"] else "landscape"], timp=1200)
    if not poze_din(d):
        raise RuntimeError("nicio poză reală găsită în sursele libere (cu cheile Pexels/Unsplash sunt mai multe)")
    ctx["poze"], ctx["vertical"], ctx["tema"] = d, p["vertical"], p["tema"]
    return f"{len(poze_din(d))} poze reale"


def _pe_fiecare_poza(ctx, cmd_pentru):
    if "poze" not in ctx:
        raise RuntimeError("nu sunt poze de prelucrat (pasul de poze a căzut?)")
    bune = 0
    for f in poze_din(ctx["poze"]):
        tmp = f.with_name("tmp_" + f.name)
        ruleaza(cmd_pentru(f, tmp), timp=300)
        if tmp.exists() and tmp.stat().st_size > 1000:
            tmp.replace(f)
            bune += 1
    return bune


def u_culori(p, ctx, a):
    n = _pe_fiecare_poza(ctx, lambda f, o: [PY, AICI / "coloreaza.py", f, "--stil", p["stil"], "--out", o])
    return f"stilul „{p['stil']}” pe {n} poze"


def u_lumini(p, ctx, a):
    n = _pe_fiecare_poza(ctx, lambda f, o: [PY, AICI / "lumini.py", f, "--auto", "--putere", p["putere"], "--out", o])
    return f"lumini pe {n} poze (la celelalte robotul a hotărât că n-au nevoie)"


def u_muzica(p, ctx, a):
    """Muzicianul compune, Urechea ascultă; dacă Urechea are observații, se compune încă o piesă (alt seed)
    și se păstrează cea mai bună."""
    import urechea
    limite = {"somn": getattr(urechea, "LIMITE_SOMN", None),
              "terapeutic": getattr(urechea, "LIMITE_TERAPEUTIC", None)}.get(p["stil"])
    ctx["seed"] = ctx.get("seed", (7 if a.test else int(time.strftime("%j%H%M")))) + 101  # la reîncercare: alt seed
    cele_mai_bune = None
    for k in range(2):
        out = ctx["work"] / f"muzica_{k + 1}.wav"
        cmd = [PY, AICI / "compune_muzica.py", out, "--seed", ctx["seed"] + 7 * k,
               "--secunde", 30 if a.test else p["secunde"], "--stil", p["stil"]]
        if p.get("frecventa"):
            cmd += ["--frecventa", p["frecventa"]]
        info = ruleaza(cmd, timp=1800).strip().splitlines()
        try:
            d = json.loads(info[-1])
            descr = f"{d.get('tonalitate', '')}, {d.get('bpm', '')} BPM, {', '.join(d.get('instrumente', []))}"
        except (ValueError, IndexError):
            descr = "piesă nouă"
        aud = urechea.asculta(out, limite)
        if cele_mai_bune is None or len(aud["probleme"]) < len(cele_mai_bune[1]["probleme"]):
            cele_mai_bune = (out, aud, descr)
        if aud["ok"]:
            break
    out, aud, descr = cele_mai_bune
    ctx["audio"] = ctx["muzica"] = out
    ctx["urechea"] = json.dumps(aud, ensure_ascii=False)
    return descr + (" · Urechea: ✅ sună bine" if aud["ok"] else
                    " · Urechea: ⚠️ " + "; ".join(aud["probleme"][:2]) + " (cea mai bună din 2)")


def u_natura(p, ctx, a):
    sunet = p["sunet"]
    if sunet == "auto":
        ales = ruleaza([PY, AICI / "natura.py", f"--alege={ctx.get('tema') or a.cerere}"], timp=60).strip().split()
        sunet = next((s for s in ales if s in SUNETE_NATURA), SUNETE_NATURA[0] if SUNETE_NATURA else "")
    if not sunet:
        raise RuntimeError("nu am găsit sunete de natură")
    out = ctx["work"] / "natura.wav"
    ruleaza([PY, AICI / "natura.py", sunet, durata_sec(ctx.get("muzica")) or 70, out], timp=600)
    ctx["natura"] = out
    ctx.setdefault("audio", out)                         # cerere doar de natură: o livrăm și pe ea
    return f"sunet: {sunet}"


def durata_sec(f):
    if not f or not Path(f).exists():
        return 0
    try:
        return float(ruleaza(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], 60))
    except (RuntimeError, ValueError):
        return 0


def u_mixaj(p, ctx, a):
    if "muzica" not in ctx or "natura" not in ctx:
        raise RuntimeError("lipsește muzica sau natura")
    out, d = ctx["work"] / "mix.wav", durata_sec(ctx["muzica"])
    ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", ctx["muzica"], "-i", ctx["natura"], "-filter_complex",
             f"[1:a]volume=-12dB[n];[0:a][n]amix=inputs=2:duration=first:normalize=0,"
             f"afade=t=in:d=2,afade=t=out:st={max(0, d - 3):.2f}:d=3[m]", "-map", "[m]", "-ar", "48000", out], timp=600)
    ctx["audio"] = out
    return "natura cu 12 dB sub muzică"


def u_short(p, ctx, a):
    if "poze" not in ctx or "audio" not in ctx:
        raise RuntimeError("Short-ul are nevoie de poze și de muzică")
    out = ctx["iesire"] / "short.mp4"
    cmd = [PY, AICI / "make_short.py", "--images", ctx["poze"], "--audio", ctx["audio"], "--audio-start", 0,
           f"--hook={p.get('hook') or 'Need a calm moment?'}", "--work", ctx["work"] / "short", "--out", out]
    logo = RADACINA / "media" / "logo-canal.png"
    if logo.exists():
        cmd += ["--avatar", logo]
    if a.test:
        cmd += ["--size", "540x960", "--fps", "24", "--seconds", 12, "--cta-seconds", 3]
    ruleaza(cmd, timp=3600)
    ctx["short"] = out
    return f"short.mp4 ({durata_sec(out):.0f} s)"


def u_miniatura(p, ctx, a):
    if "poze" not in ctx:
        raise RuntimeError("miniatura are nevoie de poze")
    out = ctx["iesire"] / "miniatura.jpg"
    ruleaza([PY, AICI / "miniatura.py", "--poze", ctx["poze"], f"--tema={p.get('text') or ctx.get('tema', 'Relax')}",
             "--durata", "58 SEC" if "short" in ctx else "CALM", "--calitate", "4K", "--out", out], timp=300)
    return "miniatura.jpg"


def u_trei_formate(p, ctx, a):
    if "short" not in ctx:
        raise RuntimeError("nu există Short din care să fac formatele")
    ruleaza([PY, AICI / "trei_formate.py", ctx["short"], "--doar", "16:9", "1:1",
             "--inaltime", 540 if a.test else 1080], timp=1800)
    return "short_16x9.mp4 și short_1x1.mp4"


def u_fabrica(p, ctx, a):
    out = ctx["iesire"] / "fabrica"
    cmd = [PY, AICI / "fabrica.py", f"--tema={p.get('tema') or a.cerere}", "--out", out]
    if p.get("stil"):
        cmd += ["--stil", p["stil"]]
    if p.get("muzica") in ("calm", "somn", "terapeutic"):
        cmd += ["--muzica", p["muzica"]]
    if a.test:
        cmd += ["--test", "--hours", "0.01"]
    ruleaza(cmd, timp=6 * 3600)
    return "clipul lung e în fabrica/ (livrarea o face fabrica_livrare.py)"


# ----------------------------------------------------------------------------------------------------
# Verificatorii: câte unul după FIECARE etapă, ca o greșeală să nu treacă la pasul următor.
# Fiecare întoarce o listă de probleme (goală = bine). Dacă găsește ceva, Dispecerul reîncearcă o dată,
# apoi ocolește (altă sursă, sau păstrează pozele de dinainte), ca fabrica să nu se oprească.
def _medie_luminozitate(f):
    from PIL import Image, ImageStat
    with Image.open(f) as im:
        g = im.convert("L")
        g.thumbnail((256, 256))
        st = ImageStat.Stat(g)
        return st.mean[0], st.stddev[0], im.size


def v_poze(p, ctx, a):
    prob, poze = [], poze_din(ctx.get("poze", ctx["work"] / "poze"))
    n_cerut = p.get("n", 1)
    if len(poze) < max(1, (n_cerut + 1) // 2):
        prob.append(f"doar {len(poze)} din {n_cerut} poze")
    for f in poze:
        try:
            m, sd, (w, h) = _medie_luminozitate(f)
        except OSError as e:
            prob.append(f"{f.name}: nu se deschide ({e})")
            continue
        if m < 18 or m > 245:
            prob.append(f"{f.name}: prea {'întunecată' if m < 18 else 'albă'}")
        if sd < 6:
            prob.append(f"{f.name}: aproape o singură culoare (generator stricat?)")
        if p.get("vertical") and w > h:
            prob.append(f"{f.name}: e orizontală, trebuia verticală")
        if not a.test and min(w, h) < 1000:
            prob.append(f"{f.name}: prea mică ({w}x{h})")
    return prob


def v_prelucrare(p, ctx, a):
    """După Colorist și Iluminator: pozele trebuie să fie tot acolo, de aceeași mărime și nu stricate."""
    prob, inainte = [], ctx.get("copie_poze")
    for f in poze_din(ctx["poze"]):
        try:
            m, sd, marime = _medie_luminozitate(f)
        except OSError as e:
            prob.append(f"{f.name}: stricată ({e})")
            continue
        if m < 12 or m > 250 or sd < 4:
            prob.append(f"{f.name}: a ieșit {'neagră' if m < 12 else 'albă' if m > 250 else 'plată'}")
        if inainte and (inainte / f.name).exists():
            with __import__("PIL.Image").Image.open(inainte / f.name) as im0:
                if im0.size != marime:
                    prob.append(f"{f.name}: și-a schimbat mărimea")
    return prob


def _volum(f):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(f), "-af", "volumedetect", "-f", "null", "-"],
                         capture_output=True, text=True, timeout=600).stderr
    m = re.search(r"mean_volume: (-?[\d.]+) dB", out)
    return float(m.group(1)) if m else -99.0


def v_audio(cheie, minim):
    def v(p, ctx, a):
        f = ctx.get(cheie)
        if not f or not Path(f).exists():
            return [f"lipsește fișierul ({cheie})"]
        prob, d = [], durata_sec(f)
        if d < (10 if a.test else minim):
            prob.append(f"prea scurt: {d:.0f} s")
        vol = _volum(f)
        if vol < -45:
            prob.append(f"aproape liniște ({vol:.0f} dB)")
        if vol > -6:
            prob.append(f"prea tare ({vol:.0f} dB), poate distorsiona")
        return prob
    return v


def v_short(p, ctx, a):
    f = ctx.get("short")
    if not f or not Path(f).exists():
        return ["short.mp4 lipsește"]
    try:
        info = json.loads(ruleaza(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height",
                                   "-of", "json", f], 60))
    except (RuntimeError, ValueError) as e:
        return [f"nu se poate citi: {e}"]
    tipuri = {s.get("codec_type") for s in info.get("streams", [])}
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    prob = [] if "audio" in tipuri else ["nu are sunet"]
    if v.get("width", 1) >= v.get("height", 0):
        prob.append("nu e vertical")
    if not a.test and (v.get("width"), v.get("height")) != (2160, 3840):
        prob.append(f"nu e 4K vertical ({v.get('width')}x{v.get('height')})")
    d = durata_sec(f)
    if not (10 if a.test else 50) <= d <= 60:
        prob.append(f"durata {d:.0f} s (Short-ul trebuie 50-60 s)")
    negru = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(f), "-vf", "blackdetect=d=1.5:pix_th=0.08",
                            "-an", "-f", "null", "-"], capture_output=True, text=True, timeout=900).stderr
    if "black_start" in negru:
        prob.append("are ecran negru de peste 1,5 s")
    return prob


def v_miniatura(p, ctx, a):
    f = ctx["iesire"] / "miniatura.jpg"
    if not f.exists():
        return ["miniatura.jpg lipsește"]
    prob = [] if f.stat().st_size < 2_000_000 else ["peste 2 MB (YouTube nu o primește)"]
    m, sd, _ = _medie_luminozitate(f)
    if m < 25 or sd < 10:
        prob.append("prea întunecată sau ștearsă")
    return prob


def v_fisiere(*nume):
    def v(p, ctx, a):
        return [f"{n} lipsește" for n in nume if not (ctx["iesire"] / n).exists()]
    return v


VERIFICA = {"poze": v_poze, "poze_reale": v_poze, "culori": v_prelucrare, "lumini": v_prelucrare,
            "muzica": v_audio("muzica", 25), "natura": v_audio("natura", 25), "mixaj": v_audio("audio", 25),
            "short": v_short, "miniatura": v_miniatura, "trei_formate": v_fisiere("short_16x9.mp4", "short_1x1.mp4")}
# Ce face Dispecerul când verificatorul găsește o problemă și nici a doua încercare nu merge
OCOLIRI = {"poze": "poze_reale", "poze_reale": "poze"}


EXECUTA = {"poze": u_poze, "poze_reale": u_poze_reale, "culori": u_culori, "lumini": u_lumini, "muzica": u_muzica,
           "natura": u_natura, "mixaj": u_mixaj, "short": u_short, "miniatura": u_miniatura,
           "trei_formate": u_trei_formate, "fabrica": u_fabrica}
# Fără acești pași nu are rost să mergem mai departe
ESENTIALI = {"poze", "poze_reale", "muzica", "short", "fabrica"}


def executa(pasi, a, iesire):
    iesire.mkdir(parents=True, exist_ok=True)
    ctx = {"work": iesire / "lucru", "iesire": iesire}
    ctx["work"].mkdir(exist_ok=True)
    jurnal = []
    for i, p in enumerate(pasi, 1):
        u = p["unealta"]
        t0 = time.time()
        print(f"[{i}/{len(pasi)}] {UNELTE[u]['agent']} → {u} {json.dumps(p['param'], ensure_ascii=False)}", flush=True)
        rez, ok, verdict, incercari = "", False, "", []
        if u in ("culori", "lumini") and "poze" in ctx:      # copie de siguranță: dacă iese rău, revenim
            ctx["copie_poze"] = ctx["work"] / f"copie_{u}"
            shutil.rmtree(ctx["copie_poze"], ignore_errors=True)
            shutil.copytree(ctx["poze"], ctx["copie_poze"])
        for k, unealta in enumerate([u, u, OCOLIRI.get(u)]):  # încercarea 1, a doua încercare, ocolirea
            if not unealta:
                continue
            if k and ctx.get("copie_poze"):                  # a doua încercare pornește de la pozele bune
                shutil.rmtree(ctx["poze"], ignore_errors=True)
                shutil.copytree(ctx["copie_poze"], ctx["poze"])
            try:
                rez = EXECUTA[unealta](p["param"], ctx, a)
            except Exception as e:                           # orice greșeală a unei unelte: reîncercăm / ocolim
                incercari.append(f"{unealta}: a căzut ({type(e).__name__}: {ascunde(str(e))[:160]})")
                continue
            try:
                probleme = VERIFICA[unealta](p["param"], ctx, a) if unealta in VERIFICA else []
            except Exception as e:                           # verificatorul căzut = problemă găsită
                probleme = [f"verificatorul nu a putut verifica ({type(e).__name__}: {ascunde(str(e))[:120]})"]
            if not probleme:
                ok = True
                verdict = "✔ verificat" + (f" după {len(incercari)} reîncercări" if incercari else "")
                if unealta != u:
                    rez += f" (ocolire: {unealta})"
                break
            incercari.append(f"{unealta}: verificatorul a găsit: {'; '.join(probleme[:4])}")
            print("   ✋ verificatorul:", "; ".join(probleme[:4]), flush=True)
        if not ok and ctx.get("copie_poze") and u in ("culori", "lumini"):
            shutil.rmtree(ctx["poze"], ignore_errors=True)  # pozele bune de dinainte merg mai departe
            shutil.copytree(ctx["copie_poze"], ctx["poze"])
            rez, verdict = "nu a ieșit bine: am păstrat pozele de dinainte", "↩ revenit"
        elif not ok:
            rez = rez or "a căzut"
            verdict = "✖ " + " | ".join(incercari)[-400:]
        ctx.pop("copie_poze", None)
        jurnal.append({"pas": i, "agent": UNELTE[u]["agent"], "unealta": u, "ok": ok, "ocolit": verdict == "↩ revenit",
                       "rezultat": rez, "verificator": verdict, "secunde": round(time.time() - t0, 1)})
        print("   →", rez, "|", verdict, flush=True)
        if getattr(a, "la_fiecare_pas", None):
            a.la_fiecare_pas(jurnal, ctx)                    # raportul se scrie după fiecare etapă
        if not ok and u in ESENTIALI:
            print("   pas esențial căzut și după reîncercări: mă opresc aici", flush=True)
            break
    if "poze" in ctx and ctx["poze"].exists():                 # pozele finale, pentru Release
        dp = iesire / "poze"
        dp.mkdir(exist_ok=True)
        for f in poze_din(ctx["poze"]):
            shutil.copy2(f, dp / f.name)
    if "audio" in ctx:
        conv = iesire / "muzica.mp3"
        try:
            ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", ctx["audio"], "-b:a", "192k", conv], 600)
        except RuntimeError as e:
            jurnal.append({"pas": "mp3", "agent": "Sunetistul", "unealta": "mp3", "ok": False, "rezultat": str(e)[:200]})
    return jurnal, ctx


def raport(cerere, motiv, pasi, jurnal, ctx, iesire):
    ok = all(j["ok"] for j in jurnal) and len(jurnal) >= len(pasi)
    l = [f"## {'✅ Gata' if ok else '⚠️ Gata pe jumătate'}: {cerere}", "", f"**Planul:** {motiv}", "",
         "| # | Agent | Unealta | Rezultat | Verificatorul | Timp |", "|---|---|---|---|---|---|"]
    for j in jurnal:
        l.append(f"| {j['pas']} | {j['agent']} | {j['unealta']} | {'✅' if j['ok'] else '⚠️' if j.get('ocolit') else '❌'} {j['rezultat']} | "
                 f"{j.get('verificator', '')} | {j.get('secunde', '')} s |")
    sarite = [p["unealta"] for p in pasi[len([j for j in jurnal if isinstance(j["pas"], int)]):]]
    if sarite:
        l += ["", f"Pași nefăcuți (după un pas esențial căzut): {', '.join(sarite)}"]
    if ctx.get("urechea"):
        l += ["", "<details><summary>👂 Ce a auzit Urechea</summary>", "", "```", ctx["urechea"], "```", "</details>"]
    fis = sorted(str(f.relative_to(iesire)) for f in iesire.rglob("*") if f.is_file() and "lucru" not in f.parts)
    l += ["", "**Fișiere:** " + (", ".join(fis[:40]) or "niciunul"), "",
          "Pozele generate cu AI: la YouTube bifezi „conținut modificat sau sintetic” = Da. "
          "Muzica e compusă de robotul nostru, sunetele de natură sunt CC0 (muzica/natura/CREDITE.md)."]
    (iesire / "raport.md").write_text("\n".join(l) + "\n", encoding="utf-8")
    (iesire / "dispecer.json").write_text(json.dumps({"cerere": cerere, "plan": pasi, "motiv": motiv, "jurnal": jurnal,
                                                      "ok": ok}, ensure_ascii=False, indent=1), encoding="utf-8")
    return ok


def tine_minte(cerere, pasi, ok):
    """Memoria Dispecerului (ca nodul „Memory” din n8n): ultimele 50 de cereri, ca Kitty și Cadru să le vadă."""
    try:
        ist = json.loads(MEMORIE.read_text(encoding="utf-8")) if MEMORIE.exists() else []
    except ValueError as e:
        print("   memoria stricată, o iau de la capăt:", e, file=sys.stderr)
        ist = []
    ist.append({"data": time.strftime("%Y-%m-%d %H:%M"), "cerere": cerere[:300],
                "unelte": [p["unealta"] for p in pasi], "ok": ok})
    MEMORIE.write_text(json.dumps(ist[-50:], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ----------------------------------------------------------------------------------------------------
def verifica():
    """Testele Dispecerului (fără internet, fără chei)."""
    p = [s["unealta"] for s in curata_plan(planifica_reguli("Fă un Short cu o lagună tropicală, culori vii, pian și valuri"))]
    assert p[0] == "poze" and "short" in p and "muzica" in p and "natura" in p and "mixaj" in p, p
    assert p.index("culori") < p.index("short") and p.index("mixaj") < p.index("short"), p
    pl = curata_plan(planifica_reguli("8 poze verticale cu aurora boreală, stil neon"))
    assert [s["unealta"] for s in pl] == ["poze", "culori"], pl
    assert pl[0]["param"] == {"tema": "northern lights", "n": 8, "vertical": True}, pl[0]
    assert pl[1]["param"]["stil"] == "neon"
    pm = curata_plan(planifica_reguli("muzică terapeutică 528 Hz de 10 minute, doar pian"))
    assert [s["unealta"] for s in pm] == ["muzica"], pm
    assert pm[0]["param"] == {"stil": "terapeutic", "secunde": 600, "frecventa": 528}, pm[0]
    lung = curata_plan(planifica_reguli("video lung de 3 ore cu cascadă în junglă, muzică de somn"))
    assert lung == [{"unealta": "fabrica", "param": {"tema": "waterfall", "muzica": "somn"}}], lung
    # un plan stricat (ca de la un AI care greșește) se repară, nu se execută orbește
    rau = curata_plan([{"unealta": "rm -rf"}, {"unealta": "short", "param": {"hook": "x\ny", "evil": 1}},
                       {"unealta": "culori", "param": {"stil": "inexistent"}}, {"unealta": "short"},
                       {"unealta": "muzica", "param": {"secunde": "99999", "frecventa": 528}}], "lagună tropicală")
    assert [s["unealta"] for s in rau] == ["poze", "muzica", "short"], rau
    assert rau[0]["param"]["vertical"] is True and rau[1]["param"] == {"stil": "calm", "secunde": 900}, rau
    assert rau[2]["param"] == {"hook": "x y"}, rau[2]
    assert curata_plan([{"unealta": "mixaj"}, {"unealta": "trei_formate"}]) == []
    assert tema_engleza("„misty pine forest” te rog") == "misty pine forest"
    assert tema_engleza("Short în care cineva aleargă printre sticle") == "running glass bottles"
    assert tema_engleza("poze cu lac fără oameni") == "lake", tema_engleza("poze cu lac fără oameni")
    assert tema_engleza("misty forest in the morning") == "misty forest in the morning"
    assert curata_plan(planifica_reguli("20 de poze cu lac"))[0]["param"]["n"] == 16
    assert curata_plan(planifica_reguli("muzică de somn 10 de minute"))[0]["param"]["secunde"] == 600
    assert [x["unealta"] for x in curata_plan(planifica_reguli("miniatură pentru clipul cu cascadă"))] == \
        ["poze", "miniatura"]
    assert planifica_reguli("poze cu un drum lung prin munți")[0]["unealta"] != "fabrica"
    assert curata_plan([{"unealta": "muzica", "param": {"secunde": "1e999"}}])[0]["param"]["secunde"] == 180
    assert curata_plan([{"unealta": "short", "param": {"hook": "--out=/etc"}}], "lac")[-1]["param"]["hook"] == "out=/etc"
    assert curata_plan([{"unealta": "poze", "param": {"tema": "christmas tree"}}])[0]["param"]["tema"] == "calm nature landscape"
    try:
        planifica("Short cu brad de Crăciun", fara_ai=True)
        raise AssertionError("tema de sărbători trebuia oprită")
    except SystemExit:
        pass
    # verificatorii: o poză stricată de Colorist -> revenim la pozele bune; Fotograful căzut -> ocolire
    import tempfile
    from types import SimpleNamespace
    from PIL import Image
    vechi = dict(EXECUTA)
    def stricat_culori(p, ctx, a):
        for f in poze_din(ctx["poze"]):
            Image.new("RGB", Image.open(f).size).save(f)
        return "negru"
    def cade(p, ctx, a):
        raise RuntimeError("generator căzut")
    try:
        def valoare(p, ctx, a):
            raise ValueError("neprevăzut")
        EXECUTA.update({"culori": stricat_culori, "poze": cade, "lumini": valoare})
        with tempfile.TemporaryDirectory() as d:
            a = SimpleNamespace(test=True, cerere="lagună")
            j, ctx = executa([{"unealta": "poze", "param": {"tema": "lagoon", "n": 3, "vertical": True}},
                              {"unealta": "culori", "param": {"stil": STILURI_CULOARE[0] if STILURI_CULOARE else "x"}},
                              {"unealta": "lumini", "param": {"putere": 1.0}}],
                             a, Path(d))
            assert len(j) == 3 and j[2]["verificator"] == "↩ revenit" and not j[2]["ok"], j[2]
            assert j[0]["ok"] and "ocolire: poze_reale" in j[0]["rezultat"], j[0]
            assert "după 2 reîncercări" in j[0]["verificator"], j[0]
            assert j[1]["verificator"] == "↩ revenit", j[1]
            assert all(_medie_luminozitate(f)[0] > 30 for f in poze_din(ctx["poze"])), "pozele bune trebuiau păstrate"
    finally:
        EXECUTA.clear()
        EXECUTA.update(vechi)
    for u in UNELTE:
        assert u in EXECUTA and u in ORDINE and UNELTE[u]["agent"] in AGENTI, u
    print("Dispecerul: toate verificările au trecut.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cerere", nargs="?", default="")
    ap.add_argument("--out", default="iesire_dispecer")
    ap.add_argument("--doar-plan", action="store_true", help="arată planul, nu face nimic")
    ap.add_argument("--fara-ai", action="store_true", help="planul din reguli locale, chiar dacă există cheie Gemini")
    ap.add_argument("--unelte", action="store_true", help="agenții și uneltele lor")
    ap.add_argument("--test", action="store_true", help="fără internet: poze de probă, Short mic de 12 s")
    ap.add_argument("--fara-memorie", action="store_true", help="nu scrie în fabrica/dispecer-istoric.json")
    ap.add_argument("--verifica", action="store_true", help="testele Dispecerului")
    ap.add_argument("--plan", default="", help="execută exact planul salvat de --doar-plan (plan.json), fără alt plan")
    ap.add_argument("--buget", type=float, default=0, help="minute pentru tot lanțul (0 = fără limită)")
    a = ap.parse_args()
    if a.verifica:
        return verifica()
    if a.unelte:
        for ag, desc in AGENTI.items():
            print(f"{ag}: {desc}")
            for n, u in UNELTE.items():
                if u["agent"] == ag:
                    print(f"   • {n}: {u['descriere']}")
        return
    a.cerere = " ".join(a.cerere.split())[:500]
    if not a.cerere:
        ap.error("scrie ce vrei, de ex.: \"Fă un Short cu o lagună tropicală, pian și valuri\"")
    iesire = Path(a.out)
    iesire.mkdir(parents=True, exist_ok=True)
    try:
        if a.plan:                                       # planul făcut și verificat deja: îl executăm exact
            salvat = json.loads(Path(a.plan).read_text(encoding="utf-8"))
            pasi, motiv = curata_plan(salvat.get("pasi"), a.cerere), salvat.get("motiv", "plan salvat")
            if INTERZIS.search(a.cerere):
                raise SystemExit("Fără material de sărbători (regula lui Igor). Alege o temă de natură.")
        else:
            pasi, motiv = planifica(a.cerere, a.fara_ai)
    except SystemExit as e:
        (iesire / "raport.md").write_text(f"## ⚠️ Nu am pornit: {a.cerere}\n\n{e}\n", encoding="utf-8")
        raise
    print("Planul:", motiv)
    for i, p in enumerate(pasi, 1):
        print(f"  {i}. {UNELTE[p['unealta']]['agent']} → {p['unealta']} {json.dumps(p['param'], ensure_ascii=False)}")
    if a.doar_plan:
        (iesire / "plan.json").write_text(json.dumps({"cerere": a.cerere, "motiv": motiv, "pasi": pasi},
                                                     ensure_ascii=False, indent=1), encoding="utf-8")
        return
    if a.buget:
        TERMEN[0] = time.time() + a.buget * 60
    stare = {"jurnal": [], "ctx": {}}
    def la_fiecare_pas(jurnal, ctx):
        stare["jurnal"], stare["ctx"] = jurnal, ctx
        raport(a.cerere, motiv, pasi, jurnal, ctx, iesire)
    a.la_fiecare_pas = la_fiecare_pas
    ok = False
    try:
        jurnal, ctx = executa(pasi, a, iesire)
        stare["jurnal"], stare["ctx"] = jurnal, ctx
    finally:                                             # orice s-ar întâmpla, raportul există
        ok = raport(a.cerere, motiv, pasi, stare["jurnal"], stare["ctx"], iesire)
        if not a.fara_memorie and not a.test:
            tine_minte(a.cerere, pasi, ok)
    print(f"\n{'Gata' if ok else 'Gata pe jumătate'}: {iesire / 'raport.md'}")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
