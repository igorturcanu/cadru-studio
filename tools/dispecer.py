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
sys.path.insert(0, str(AICI))
import reteta_stil  # noqa: E402
import efecte_vii  # noqa: E402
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
    "Specialistul YouTube": "scrie titlul, descrierea (engleză + română) și etichetele, gata de urcat",
    "Separatorul": "desface o melodie pe instrumente: voce, tobe, bas și restul (Demucs, gratuit)",
    "Fabrica": "clipul lung de 3 ore, cap-coadă (planul, pozele, muzica, controlul, livrarea)",
    "Analistul de stil": "învață rețeta din 2-3 clipuri YouTube care au mers (ritm, text, sunet); Gemini le vede fără să le descarce",
    "Animatorul": "text animat cuvânt cu cuvânt peste poze cu mișcare lentă (HyperFrames, gratuit)",
    "Reparatorul": "primește greșeala găsită de verificator, o repară, apoi verificatorul se uită din nou (de până la 3 ori)",
}

UNELTE = {
    "reteta": {"agent": "Analistul de stil", "descriere": "învață regulile de stil din 1-3 linkuri YouTube care au mers bine "
                                                        "(hook, ritmul tăieturilor, textul, sunetul); fabrica le folosește apoi la fiecare clip",
               "param": {"linkuri": "listă de linkuri YouTube din cerere"}},
    "poze": {"agent": "Fotograful", "descriere": "generează N poze pe temă (gratuit), orizontale sau verticale; "
                                                 "personaje=true: oameni/personaje în mișcare (aleargă, sar), nu natură goală",
             "param": {"tema": "text în engleză", "n": "1-16", "vertical": "true/false", "personaje": "true/false"}},
    "poze_reale": {"agent": "Fotograful", "descriere": "caută poze reale libere de drepturi (cere cheie Pexels/Unsplash)",
                   "param": {"tema": "text în engleză", "n": "1-16", "vertical": "true/false"}},
    "culori": {"agent": "Coloristul", "descriere": "aplică un stil de culoare pe toate pozele",
               "param": {"stil": "|".join(STILURI_CULOARE) or "vii"}},
    "lumini": {"agent": "Iluminatorul", "descriere": "efecte de lumină alese automat pentru fiecare poză",
               "param": {"putere": "0.2-1.5"}},
    "muzica": {"agent": "Muzicianul", "descriere": "compune o piesă nouă",
               "param": {"stil": "calm|somn|terapeutic|zen|handpan|noapte", "secunde": "30-900", "frecventa": "432|528|… (doar terapeutic)"}},
    "natura": {"agent": "Sunetistul", "descriere": "sunet real de natură (CC0) potrivit temei",
               "param": {"sunet": "|".join(SUNETE_NATURA) or "auto"}},
    "mixaj": {"agent": "Sunetistul", "descriere": "pune natura cu ~12 dB sub muzică, cu intrare și ieșire line", "param": {}},
    "short": {"agent": "Editorul", "descriere": "Short vertical 58 s 2160x3840 din poze + muzică, cu butoanele canalului",
              "param": {"hook": "text scurt în engleză, | = rând nou",
                        "fluturi": "true dacă cererea vrea fluturi care zboară peste clip (tools/fluturi.py)",
                        "efecte": "tablou viu peste clip (tools/efecte_vii.py): listă din petale, frunze, licurici, puf (de păpădie), ceata, stele, aurora, pasari, raze, sclipiri, apa_luminoasa, apa_curge, lumini_calde; "
                                  "doar dacă cererea le pomenește"}},
    "miniatura": {"agent": "Editorul", "descriere": "miniatura cu cea mai frumoasă poză și textul pe ea",
                  "param": {"text": "tema în engleză, scurt"}},
    "trei_formate": {"agent": "Editorul", "descriere": "din Short: 16:9, 9:16 și 1:1 (Instagram)", "param": {}},
    "animatie": {"agent": "Animatorul", "descriere": "clip vertical cu text animat (cuvânt cu cuvânt) peste poze și muzică; "
                                                     "bun pentru Short explicativ sau cu mesaj",
                 "param": {"scenariu": "textul pe ecran în engleză, scene despărțite cu |", "secunde": "5-58"}},
    "texte": {"agent": "Specialistul YouTube", "descriere": "titlu, descriere EN+RO, etichete și comentariul fixat (texte.txt)",
              "param": {"tema": "tema în engleză"}},
    "separa": {"agent": "Separatorul", "descriere": "desface melodia (piesa compusă sau un link direct .mp3/.wav) pe instrumente",
               "param": {"link": "https://… (opțional; altfel piesa compusă acum)"}},
    "fabrica": {"agent": "Fabrica", "descriere": "clipul lung de 3 ore cap-coadă (durează 1-2 ore)",
                "param": {"tema": "text", "stil": "stil de culoare opțional", "muzica": "auto|calm|somn|terapeutic|zen"}},
}
# Ordinea în care pot merge pașii (fiecare unealtă folosește ce au lăsat cele dinainte)
ORDINE = ["reteta", "poze", "poze_reale", "culori", "lumini", "muzica", "separa", "natura", "mixaj",
          "short", "animatie", "miniatura", "trei_formate", "texte", "fabrica"]


def fara_diacritice(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


# ----------------------------------------------------------------------------------------------------
# Planul fără cheie: reguli simple pe cuvinte
CUVINTE_NATURA = {"valuri": r"valur|ocean|mare\b|plaj|lagun|wave|beach|sea", "ploaie": r"ploa|rain",
                  "parau": r"par[aă]u|izvor|stream|creek|river|r[aâ]u\b", "cascada": r"cascad|waterfall",
                  "pasari": r"p[aă]s[aă]r|bird", "vant": r"v[aâ]nt|wind", "greieri": r"greier|cricket|noapte de var",
                  "foc": r"\bfoc\b|semineu|fire|campfire", "furtuna": r"furtun|tunet|storm|thunder", "lac": r"\blac|lake",
                  "fantana_bambus": r"tsukubai|shishi.?odoshi|bamboo (water )?fountain|fountain.{0,40}bamboo|bamboo.{0,40}fountain|"
                                    r"bambus.{0,40}f[aâ]nt[aâ]n|f[aâ]nt[aâ]n.{0,40}bambus|zen garden|gr[aă]din[aă] zen|"
                                    r"\bzen\b.{0,40}(fountain|f[aâ]nt[aâ]n)|(fountain|f[aâ]nt[aâ]n).{0,40}\bzen\b"}
TRADUCERI = {"lagun": "lagoon", "tropical": "tropical", "munt": "mountain", "lac": "lake", "padur": "forest",
             "cascad": "waterfall", "plaj": "beach", "valur": "waves", "mare": "sea", "ocean": "ocean", "apus": "sunset",
             "rasarit": "sunrise", "aurora": "northern lights", "zapad": "snow", "iarn": "winter", "toamn": "autumn",
             "primavar": "spring", "flori": "flowers", "lavand": "lavender", "desert": "desert", "dun": "dunes",
             "stel": "stars", "noapte": "night", "luna": "moon", "ploa": "rain", "parau": "stream", "rau": "river",
             "bambus": "bamboo", "insul": "island", "palmier": "palm trees", "gheata": "ice", "ghetar": "glacier",
             "pestera": "cave", "corali": "coral reef", "gradin": "garden", "zen": "zen", "cires": "cherry blossoms",
             "turcoaz": "turquoise", "auri": "golden", "verde": "green", "albastr": "blue", "ceai": "tea plantation",
             "fiord": "fjord", "foc": "campfire", "tabar": "camp", "semineu": "fireplace", "cabana": "cabin",
             "fata": "girl", "fat": "girl", "femei": "woman", "barbat": "man", "baiat": "boy", "copil": "child",
             "personaj": "character", "uria": "giant", "dans": "dancing", "sar": "jumping", "pisic": "cat", "cain": "dog",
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
        import fabrica
        ales = fabrica.stil_din_text(t)          # aceeași regulă ca în fabrică; calm = fabrica alege singură din titlu
        p["muzica"] = "auto" if ales == "calm" else ales
        return [{"unealta": "fabrica", "param": p}]
    vrea_short = bool(re.search(r"\bshorts?\b|reel|tiktok|58 ?s", t))
    yt = reteta_stil.linkuri_din(cerere)
    invata = bool(re.search(r"inva[tț]|stilul|in stilul|ca (in )?(acestea|astea|clipurile)|reteta|inspira-te|analizeaz", t))
    if yt and invata:                                   # linkuri YouTube de învățat (nu de descărcat): doar cu cerere clară
        pasi.append({"unealta": "reteta", "param": {"linkuri": yt}})
        rest = re.sub(r"https?://\S+", " ", t)
        if not re.search(r"\bshorts?\b|reel|poz|muzic|clip nou|video nou|animat|f[aă] (un|o)\b", rest):
            return pasi                                  # doar „învață stilul din clipurile astea”
        t = rest
    link = re.search(r"https://[^\s\"'<>]+\.(?:mp3|wav|flac|ogg|m4a)\b", cerere)
    if re.search(r"separ|desfac|despart|stem|pe instrumente|fara voce|karaoke", t):
        return pasi + ([] if link else [{"unealta": "muzica", "param": {"stil": "calm", "secunde": 120}}]) + \
            [{"unealta": "separa", "param": {"link": link.group(0)} if link else {}}]
    personaje = bool(re.search(r"\b(persoan|om\b|oameni|fat[aă]|baiat|copil|femeie|barbat|personaj|dansato|alearg|"
                               r"sare\b|sarind|danseaz|person|man\b|woman|girl|boy|running|character)", t))
    animat = bool(re.search(ANIMATIE_RX, t))
    doar_poze = not vrea_short and not animat and bool(re.search(r"\bpoz|imagin|miniatur|thumbnail", t)) \
        and not re.search(r"muzic|melodi|piesa", t)
    vrea_short = vrea_short or animat
    doar_muzica = not vrea_short and bool(re.search(r"muzic|melodi|piesa", t)) and not re.search(r"\bpoz|imagin", t)
    m = re.search(r"(\d+)\s*(?:de\s+)?(poze|imagini)", t)
    n = max(1, min(int(m.group(1)), 16)) if m else (6 if vrea_short else 8)
    vertical = vrea_short or bool(re.search(r"vertical|9:16|telefon", t))
    if not doar_muzica:
        pasi.append({"unealta": "poze_reale" if re.search(r"\breal[ea]?\b|fotografii adevarate", t) and not personaje
                     else "poze", "param": {"tema": tema, "n": n, "vertical": vertical, "personaje": personaje}})
        stil = next((s for s in STILURI_CULOARE if re.search(r"\b" + s + r"\b", t)), "")
        if not stil and re.search(r"culori vii|vivid|saturat", t) and "vii" in STILURI_CULOARE:
            stil = "vii"
        if stil:
            pasi.append({"unealta": "culori", "param": {"stil": stil}})
        if re.search(r"lumin|raze|efecte|bokeh|stralucir", t):
            pasi.append({"unealta": "lumini", "param": {"putere": 1.0}})
    if not doar_poze:
        import fabrica
        stil_m = fabrica.stil_din_text(t)           # aceeași regulă ca în fabrică (zen, terapeutic, somn, calm)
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
    if animat:
        pasi.append({"unealta": "animatie", "param": {"scenariu": scenariu_implicit(tema), "secunde": 58}})
    elif vrea_short:
        pasi.append({"unealta": "short", "param": {"hook": "Need a calm moment?|Breathe with me",
                                                   "fluturi": bool(re.search(r"flutur|butterfl", t)),
                                                   "efecte": efecte_vii.efecte_din_text(t)}})
    if not doar_muzica and (vrea_short or animat or re.search(r"miniatur|thumbnail", t)):
        pasi.append({"unealta": "miniatura", "param": {"text": scurt(tema.title(), 40)}})
    if vrea_short and re.search(r"trei formate|3 formate|instagram|1:1|toate formatele", t):
        pasi.append({"unealta": "trei_formate", "param": {}})
    if vrea_short or animat or re.search(r"titlu|descriere|etichete|gata de urcat", t):
        pasi.append({"unealta": "texte", "param": {"tema": tema}})
    return pasi


ANIMATIE_RX = r"(?:short|clip|video)(?:ul)? animat|text(?:ul)? animat|text care apare|cuv[aâ]nt cu cuv[aâ]nt|kinetic|infografic|explicativ|\banima[tț]ie\b"


def scenariu_implicit(tema):
    t = scurt(tema.strip().title() or "Calm Nature", 40)
    return f"Need a calm moment?|{t}|Close your eyes and breathe|Let the music slow you down|Stay for the full version"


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
            par["personaje"] = str(par.get("personaje", "")).lower() in ("true", "1", "da", "yes")
            if u == "poze_reale":
                par.pop("personaje")
        if u == "short":
            if par.get("fluturi") is True or str(par.get("fluturi", "")).lower() in ("true", "1", "da", "yes"):
                par["fluturi"] = True
            else:
                par.pop("fluturi", None)
            ef = par.get("efecte")
            ef = ef.split(",") if isinstance(ef, str) else ef if isinstance(ef, list) else []
            ef = list(dict.fromkeys(e.strip() for e in ef if isinstance(e, str) and e.strip() in efecte_vii.EFECTE))
            if "fluturi" in ef:                          # fluturii au pasul lor (fluturi.py): o singură dată, nu dublați
                ef.remove("fluturi")
                par["fluturi"] = True
            ef = ef[:3]
            if ef:
                par["efecte"] = ef
            else:
                par.pop("efecte", None)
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
            par["stil"] = par.get("stil") if par.get("stil") in ("calm", "somn", "terapeutic", "zen", "handpan", "noapte") else "calm"
            par["secunde"] = _num(par.get("secunde"), 30, 900, 180)
            if par["stil"] != "terapeutic" or str(par.get("frecventa", "")) not in {str(f) for f in
                                                                                     (174, 285, 396, 417, 432, 528, 639, 741, 852, 963)}:
                par.pop("frecventa", None)
        if u == "separa":
            link = str(par.get("link") or "")
            par = {"link": link} if re.fullmatch(r"https://[^\s\"'<>]{5,400}", link) and (not cerere or link in cerere) else {}
        if u == "reteta":
            linkuri = par.get("linkuri") if isinstance(par.get("linkuri"), list) else [par.get("linkuri", "")]
            ale_cererii = set(reteta_stil.linkuri_din(cerere)) if cerere else None
            par = {"linkuri": [x for x in reteta_stil.linkuri_din(" ".join(str(x) for x in linkuri))
                               if ale_cererii is None or x in ale_cererii]}
            if not par["linkuri"] or (cerere and not re.search(
                    r"inva[tț]|stilul|ca (in )?(acestea|astea|clipurile)|reteta|inspira-te|analizeaz", fara_diacritice(cerere))):
                continue                                 # rețeta se schimbă doar când Igor cere clar să învețe
        if u == "animatie":
            scene = [re.sub(r"[<>@`\r\n\x00]", " ", x).strip()[:80] for x in str(par.get("scenariu") or "").split("|")]
            scene = [x.lstrip("-– ") for x in scene if x and not INTERZIS.search(x)][:8]
            par = {"scenariu": "|".join(scene) or scenariu_implicit(tema_engleza(cerere)),
                   "secunde": _num(par.get("secunde"), 5, 58, 58)}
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
    if "animatie" in vazut and "muzica" not in vazut:    # animația are nevoie de muzică și de textele ei
        curat.append({"unealta": "muzica", "param": {"stil": "calm", "secunde": 70}})
        vazut.add("muzica")
    if "animatie" in vazut and not vazut & {"poze", "poze_reale"}:
        curat.append({"unealta": "poze", "param": {"tema": tema_engleza(cerere), "n": 6, "vertical": True, "personaje": False}})
        vazut.add("poze")
    if "animatie" in vazut and "texte" not in vazut:
        curat.append({"unealta": "texte", "param": {"tema": tema_engleza(cerere)}})
        vazut.add("texte")
    if "short" in vazut and "muzica" not in vazut:       # Short-ul are nevoie de muzică
        curat.append({"unealta": "muzica", "param": {"stil": "calm", "secunde": 70}})
        vazut.add("muzica")
    if "short" in vazut and not vazut & {"poze", "poze_reale"}:
        curat.append({"unealta": "poze", "param": {"tema": tema_engleza(cerere), "n": 6, "vertical": True}})
    if "short" in vazut and "texte" not in vazut:        # un Short e gata de urcat doar cu textele lui
        curat.append({"unealta": "texte", "param": {"tema": tema_engleza(cerere)}})
        vazut.add("texte")
    if "separa" in vazut and not par_link(curat) and "muzica" not in vazut:
        curat.append({"unealta": "muzica", "param": {"stil": "calm", "secunde": 120}})
    if vazut & {"short", "animatie"}:                    # Short-ul și animația sunt mereu verticale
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


def par_link(pasi):
    return any(p["unealta"] == "separa" and p["param"].get("link") for p in pasi)


def planifica(cerere, fara_ai=False):
    if INTERZIS.search(cerere):
        raise SystemExit("Fără material de sărbători (regula lui Igor). Alege o temă de natură.")
    if re.search(r"inva[tț][aă] stil|lipe[sș]te aici", fara_diacritice(cerere)) and not reteta_stil.linkuri_din(cerere):
        raise SystemExit("Ca să învețe stilul, Analistul are nevoie de 1-3 linkuri YouTube în mesaj (watch, youtu.be sau shorts).")
    pasi, motiv = (None, "plan din reguli locale (--fara-ai)") if fara_ai else planifica_gemini(cerere)
    if pasi:
        curat = curata_plan(pasi, cerere)
        if curat:
            return curat, motiv
        motiv += " (planul Gemini nu avea unelte valide: plan din reguli locale)"
    return curata_plan(planifica_reguli(cerere), cerere), motiv


# ----------------------------------------------------------------------------------------------------
# Execuția: fiecare unealtă primește „ctx” (ce au lăsat cele dinainte) și scrie ce a produs
# Uneltele nu primesc niciodată tokenul GitHub (doar comentariul de progres îl folosește)
ENV_UNELTE = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN", "DISPECER_GH_TOKEN")}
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
    r = subprocess.run([str(c) for c in cmd], cwd=cwd, capture_output=True, text=True, timeout=timp, env=ENV_UNELTE)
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
        if p.get("personaje"):
            cmd.append("--personaje")
        ruleaza(cmd, timp=2700)
    if not poze_din(d):
        raise RuntimeError("nicio poză nu a ieșit")
    ctx["poze"], ctx["vertical"], ctx["tema"], ctx["personaje"] = d, p["vertical"], p["tema"], p.get("personaje")
    return f"{len(poze_din(d))} poze{' cu personaje în mișcare' if p.get('personaje') else ''} în {d.name}/"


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
              "terapeutic": getattr(urechea, "LIMITE_TERAPEUTIC", None),
              "zen": getattr(urechea, "LIMITE_ZEN", None),
              "handpan": getattr(urechea, "LIMITE_HANDPAN", None),
              "noapte": getattr(urechea, "LIMITE_NOAPTE", None)}.get(p["stil"])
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
            instr = [str(i) for i in d.get("instrumente", [])]
        except (ValueError, IndexError, AttributeError):
            descr, instr = "piesă nouă", []
        aud = urechea.asculta(out, limite)
        if cele_mai_bune is None or len(aud["probleme"]) < len(cele_mai_bune[1]["probleme"]):
            cele_mai_bune = (out, aud, descr, instr)
        if aud["ok"]:
            break
    out, aud, descr, instr = cele_mai_bune
    ctx["audio"] = ctx["muzica"] = out
    ctx["muzica_instrumente"] = instr          # pentru texte: ce se aude și creditele adevărate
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
    db = -12
    if ctx.get("reteta") and ctx.get("unelte", set()) & {"short", "animatie"}:   # rețeta doar la Short-uri, nu la muzica de somn
        db = ctx["reteta"]["reguli"].get("natura_db", -12)
        db = db if ritm_rapid(ctx) else min(db, -10)
    ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", ctx["muzica"], "-i", ctx["natura"], "-filter_complex",
             f"[1:a]volume={db}dB[n];[0:a][n]amix=inputs=2:duration=first:normalize=0,"
             f"afade=t=in:d=2,afade=t=out:st={max(0, d - 3):.2f}:d=3[m]", "-map", "[m]", "-ar", "48000", out], timp=600)
    ctx["audio"] = out
    return f"natura cu {abs(db):g} dB sub muzică"


def u_short(p, ctx, a):
    if "poze" not in ctx or "audio" not in ctx:
        raise RuntimeError("Short-ul are nevoie de poze și de muzică")
    out = ctx["iesire"] / "short.mp4"
    cmd = [PY, AICI / "make_short.py", "--images", ctx["poze"], "--audio", ctx["audio"], "--audio-start", 0,
           f"--hook={p.get('hook') or 'Need a calm moment?'}", "--work", ctx["work"] / "short", "--out", out]
    logo = RADACINA / "media" / "logo-canal.png"
    if logo.exists():
        cmd += ["--avatar", logo]
    r, nota = (ctx.get("reteta") or {}).get("reguli"), ""
    if r:                                                # rețeta de stil: cât se mișcă imaginea și cât țin trecerile
        z, f = r["zoom"], r["treceri_secunde"]
        if not ritm_rapid(ctx):                          # canalul e de relaxare: rețeta nu are voie să-l agite
            z, f = min(z, 0.06), max(f, 0.8)
        cmd += ["--zoom", z, "--fade", min(2.0, f)]
        nota = f" · rețeta de stil din {ctx['reteta'].get('data', '?')} (zoom {z}, treceri {min(2.0, f)} s)"
    if a.test:
        cmd += ["--size", "540x960", "--fps", "24", "--seconds", 12, "--cta-seconds", 3]
    ruleaza(cmd, timp=3600)
    if p.get("fluturi"):                                 # fluturi care zboară lin peste poze (fundalul nu se mișcă)
        cu_fluturi = ctx["work"] / "short_fluturi.mp4"
        ruleaza([PY, AICI / "fluturi.py", out, cu_fluturi, "--nr", 3, "--seed", ctx.get("seed", 1)], timp=1800)
        shutil.move(cu_fluturi, out)
        nota += " · cu fluturi"
    if p.get("efecte"):                                  # petale, frunze, licurici sau ceață care se mișcă lin
        cu_efecte = ctx["work"] / "short_efecte.mp4"
        ruleaza([PY, AICI / "efecte_vii.py", out, cu_efecte, "--efect", ",".join(p["efecte"]), "--nr", 10,
                 "--seed", ctx.get("seed", 1)], timp=3600)
        shutil.move(cu_efecte, out)
        nota += " · tablou viu: " + ", ".join(p["efecte"])
    ctx["short"], ctx["rezolutie"] = out, None if a.test else "4k"
    return f"short.mp4 ({durata_sec(out):.0f} s){nota}"


def u_reteta(p, ctx, a):
    """Analistul de stil: Gemini vede clipurile (nu le descărcăm) și scrie rețeta. În --test: o rețetă de probă."""
    out = (ctx["work"] / "reteta-stil.json") if a.test else reteta_stil.RETETA
    if a.test:
        proba = reteta_stil.curata({"hook_secunde": 2, "taietura_secunde": 3, "zoom": 0.06, "treceri_secunde": 0.5,
                                    "text_animatie": "sare", "text_pozitie": "sus", "cuvinte_pe_ecran": 3,
                                    "structura": ["hook cu întrebare", "cadre scurte", "final în buclă"]})
        reteta_stil.invata(p["linkuri"], out, analizor=lambda l: proba)
    else:
        ruleaza([PY, AICI / "reteta_stil.py", "--out", out, *p["linkuri"]], timp=900)
    ctx["reteta"] = reteta_stil.incarca(out)
    ctx["reteta_fisier"] = out
    if not ctx["reteta"]:
        raise RuntimeError("rețeta nu s-a scris")
    r = ctx["reteta"]["reguli"]
    return (f"rețeta din {len(ctx['reteta']['surse'])} clipuri: cadru {r['taietura_secunde']} s, text „{r['text_animatie']}” "
            f"{r['text_pozitie']}, hook {r['hook_secunde']} s")


def ritm_rapid(ctx):
    """Doar când Igor cere ritm alert, rețeta de stil poate trece de limitele unui canal de relaxare."""
    return bool(re.search(r"ritm (rapid|alert)|dinamic|energic|in stilul retetei|exact ca reteta", fara_diacritice(ctx.get("cerere", ""))))


def u_animatie(p, ctx, a):
    out = ctx["iesire"] / "animatie.mp4"
    marime = "2160x3840"
    if TERMEN[0] and TERMEN[0] - time.time() < 15 * 60:   # puțin timp: 1080p, Reparatorul o mărește la 4K (scrie în raport)
        marime = "1080x1920"
    cmd = [PY, AICI / "animator.py", f"--scene={p['scenariu']}", "--secunde", 6 if a.test else p["secunde"],
           "--out", out, "--reteta", ctx.get("reteta_fisier") or "-"]
    if ctx.get("poze") and not p.get("fara_poze"):
        cmd += ["--poze", ctx["poze"]]
    if ctx.get("audio"):
        cmd += ["--audio", ctx["audio"]]
    cmd += ["--marime", "540x960", "--fps", 24, "--calitate", "draft"] if a.test else ["--marime", marime]
    ruleaza(cmd, timp=3600)
    ctx["animatie"], ctx["animatie_verticala"] = out, True
    return f"animatie.mp4 ({durata_sec(out):.0f} s, {len(p['scenariu'].split('|'))} scene)" + \
        (" pe fundal colorat" if p.get("fara_poze") else "")


def u_miniatura(p, ctx, a):
    if "poze" not in ctx:
        raise RuntimeError("miniatura are nevoie de poze")
    out = ctx["iesire"] / "miniatura.jpg"
    ruleaza([PY, AICI / "miniatura.py", "--poze", ctx["poze"], f"--tema={p.get('text') or ctx.get('tema', 'Relax')}",
             "--durata", "58 SEC" if ("short" in ctx or ctx.get("animatie_verticala")) else "CALM", "--calitate", "4K", "--out", out], timp=300)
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
    if p.get("muzica") in ("calm", "somn", "terapeutic", "zen", "handpan", "noapte"):
        cmd += ["--muzica", p["muzica"]]
    if a.test:
        cmd += ["--test", "--hours", "0.01"]
    ruleaza(cmd, timp=6 * 3600)
    return "clipul lung e în fabrica/ (livrarea o face fabrica_livrare.py)"


# ----------------------------------------------------------------------------------------------------
# Verificatorii: câte unul după FIECARE etapă, ca o greșeală să nu treacă la pasul următor.
# Fiecare întoarce o listă de probleme (goală = bine). Dacă găsește ceva, problemele merg la Reparatorul
# etapei (mai jos), apoi verificatorul se uită din nou: de până la 3 ori, apoi ocolirea.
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


def v_reteta(p, ctx, a):
    r = ctx.get("reteta")
    if not r or not r.get("surse"):
        return ["rețeta lipsește sau niciun clip nu s-a putut analiza"]
    return [] if r["reguli"].get("structura") or r["reguli"].get("observatii") else ["rețeta nu spune nimic despre structură"]


def _cadru(f, t):
    from PIL import Image
    import io
    png = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", str(f), "-frames:v", "1",
                          "-vf", "scale=96:-1", "-f", "image2pipe", "-vcodec", "png", "-"],
                         capture_output=True, timeout=120).stdout
    return Image.open(io.BytesIO(png)).convert("L")


def v_animatie(p, ctx, a):
    f = ctx.get("animatie")
    if not f or not Path(f).exists():
        return ["animatie.mp4 lipsește"]
    try:
        info = json.loads(ruleaza(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height",
                                   "-of", "json", f], 60))
    except (RuntimeError, ValueError) as e:
        return [f"nu se poate citi: {e}"]
    st = info.get("streams", [])
    v = next((x for x in st if x.get("codec_type") == "video"), {})
    prob = []
    if ctx.get("audio") and not any(x.get("codec_type") == "audio" for x in st):
        prob.append("nu are sunet")
    if v.get("width", 1) >= v.get("height", 0):
        prob.append("nu e vertical")
    if not a.test and (v.get("width"), v.get("height")) != (2160, 3840):
        prob.append(f"nu e 4K vertical ({v.get('width')}x{v.get('height')})")
    d, tinta = durata_sec(f), 6 if a.test else p.get("secunde", 58)
    if abs(d - tinta) > 1.5:
        prob.append(f"durata {d:.0f} s în loc de {tinta} s")
    try:                                                 # se mișcă ceva? (text care apare, poze care se schimbă)
        from PIL import ImageChops, ImageStat
        dif = ImageStat.Stat(ImageChops.difference(_cadru(f, d * 0.2), _cadru(f, d * 0.7))).mean[0]
        if dif < 1.0:
            prob.append("pare o imagine fixă (nu se mișcă nimic)")
    except Exception as e:
        prob.append(f"nu am putut compara cadrele ({type(e).__name__})")
    negru = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(f), "-vf", "blackdetect=d=1.0:pix_th=0.08",
                            "-an", "-f", "null", "-"], capture_output=True, text=True, timeout=900).stderr
    if "black_start" in negru:
        prob.append("are ecran negru de peste 1 s")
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


INTERZIS_EN = re.compile(r"\b(christmas|xmas|santa|halloween|easter|new year|valentine|thanksgiving)\b", re.I)


def v_texte(p, ctx, a):
    f = ctx.get("texte")
    if not f or not Path(f).exists():
        return ["texte.txt lipsește"]
    t, prob = citeste_texte(f), []
    titlu, descr, etich = t.get("TITLU", ""), t.get("DESCRIERE", ""), t.get("ETICHETE", "")
    if not titlu:
        prob.append("titlu: lipsește")
    if len(titlu) > 100:
        prob.append(f"titlu: are {len(titlu)} caractere (maxim 100)")
    if not re.search(r"sleep music|relaxing music|relaxing piano", titlu, re.I):
        prob.append("titlu: lipsește „Sleep Music”, „Relaxing Music” sau „Relaxing Piano”")
    if ("short" in ctx or ctx.get("animatie_verticala")) and "#shorts" not in titlu.lower():
        prob.append("titlu: lipsește #shorts")
    if re.search(r"\b4k\b", titlu, re.I) and (a.test or ctx.get("rezolutie") != "4k"):
        prob.append("titlu: scrie 4K, dar fișierul nu e 4K")
    if INTERZIS_EN.search(titlu + descr + etich) or INTERZIS.search(titlu + descr + etich):
        prob.append("texte: au cuvinte de sărbători")
    if "RO:" not in descr:
        prob.append("descriere: lipsește partea în română")
    if ctx.get("poze") and "AI" not in descr:
        prob.append("descriere: lipsește nota despre imaginile făcute cu AI")
    if len(etich) > 480 or etich.count(",") < 5:
        prob.append(f"etichete: {etich.count(',') + 1} etichete, {len(etich)} caractere (bine: 6–30, sub 480)")
    return prob


def v_separa(p, ctx, a):
    d = ctx.get("instrumente")
    piste = sorted(Path(d).glob("*.mp3")) if d else []
    if len(piste) < 2:
        return [f"doar {len(piste)} piste separate"]
    return [f"{f.name}: goală" for f in piste if f.stat().st_size < 2000]


def ochiul_gemini(ctx, a):
    """Al doilea rând de verificatori: Gemini se uită la fiecare poză ca un om (gratuit, doar cu cheie)."""
    if a.test or not os.environ.get("GEMINI_API_KEY"):
        return []
    try:
        import fabrica
        from google.genai import types
        client = fabrica.gemini()
    except Exception as e:
        print("   ochiul Gemini indisponibil:", ascunde(str(e))[:120], flush=True)
        return []
    oameni = "" if ctx.get("personaje") else "people or faces are visible, "
    prob = []
    for f in poze_din(ctx["poze"]):
        mic = f.with_name("mic_" + f.name)
        try:
            ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-vf", "scale=768:-2", mic], 120)
            v = fabrica.cere_json(client, f"Photo for a video about: {ctx.get('tema')}. Answer ONLY JSON "
                                  '{"ok": true/false, "motiv": "scurt, în română"}. ok=false if: ' + oameni +
                                  "text/logo/watermark, holiday decorations, blurry, deformed hands or bodies, "
                                  "dark or washed-out, or it does not fit the theme.",
                                  [types.Part.from_bytes(data=mic.read_bytes(), mime_type="image/jpeg")], incercari=1)
            if isinstance(v, dict) and v.get("ok") is False:
                prob.append(f"{f.name}: întunecată sau greșită după ochiul Gemini ({str(v.get('motiv', ''))[:80]})")
        except Exception as e:                           # ochiul e un ajutor: dacă nu răspunde, nu oprim lanțul
            print("   ochiul Gemini:", ascunde(str(e))[:120], flush=True)
            break
        finally:
            mic.unlink(missing_ok=True)
    if len(prob) > len(poze_din(ctx["poze"])) / 2:     # respinge prea multe: doar avertisment, nu golim lanțul
        print("   ochiul Gemini a respins peste jumătate; le păstrez și notez în raport:", "; ".join(prob[:3]), flush=True)
        ctx.setdefault("avertismente", []).extend(prob)
        return []
    return prob


def v_poze_complet(p, ctx, a):
    prob = v_poze(p, ctx, a)
    return prob or ochiul_gemini(ctx, a)


VERIFICA = {"poze": v_poze_complet, "poze_reale": v_poze_complet, "culori": v_prelucrare, "lumini": v_prelucrare,
            "muzica": v_audio("muzica", 25), "natura": v_audio("natura", 25), "mixaj": v_audio("audio", 25),
            "short": v_short, "miniatura": v_miniatura, "trei_formate": v_fisiere("short_16x9.mp4", "short_1x1.mp4"),
            "texte": v_texte, "separa": v_separa, "reteta": v_reteta, "animatie": v_animatie}
# Ce face Dispecerul când verificatorul găsește o problemă și nici a doua încercare nu merge
OCOLIRI = {"poze": "poze_reale", "poze_reale": "poze"}


def u_texte(p, ctx, a):
    """Specialistul YouTube: titlu, descriere EN + RO, etichete, comentariu fixat (același format ca fabrica)."""
    tema = (p.get("tema") or ctx.get("tema") or "calm nature").strip()
    short = "short" in ctx or bool(ctx.get("animatie_verticala"))
    plan = None
    if os.environ.get("GEMINI_API_KEY") and not a.test:
        try:
            import fabrica
            reguli = (RADACINA / "agenti" / "optimizare-youtube.md").read_text(encoding="utf-8")
            plan = fabrica.cere_json(fabrica.gemini(), f"{reguli}\n\nClip: {'YouTube Short 58 s, vertical' if short else 'clip'}"
                                     f" about: {tema}. Heard: {', '.join(ctx.get('muzica_instrumente') or []) or 'calm piano music'}. Answer ONLY JSON "
                                     '{"titlu": "...", "descriere": "2-4 lines English", "descriere_ro": "2-3 rânduri", '
                                     '"etichete": ["..."]}', incercari=2)
        except Exception as e:
            print("   Gemini pentru texte:", ascunde(str(e))[:160], "→ folosesc șablonul", flush=True)
    nume = tema.strip().title()[:60]
    instr = ctx.get("muzica_instrumente") or []
    pian = not instr or bool({"pian", "pian_pasla"} & set(instr))
    asia = [n for i, n in (("flaut_bambus", "bamboo flute"), ("xiao", "xiao flute"), ("erhu", "erhu"),
                            ("guzheng", "guzheng")) if i in instr]
    if not isinstance(plan, dict) or not plan.get("titlu"):
        aude = (" and ".join([", ".join(asia[:-1]), asia[-1]] if len(asia) > 1 else asia) + " music") if asia else \
            ("calm piano music" if pian else "calm instrumental music")
        plan = {"titlu": f"{nume} 🌿 {'Relaxing Piano' if pian and not asia else 'Relaxing Music'}" + (" #shorts" if short else ""),
                "descriere": f"{nume} with {aude} and soft nature sounds.\nPerfect for sleep, study, "
                             "meditation and a calm moment.",
                "descriere_ro": f"Relaxează-te cu „{tema}” și muzică blândă" + (" de pian." if pian and not asia else "."),
                "etichete": (["relaxing music", "zen music", "chinese music"] + asia if asia else
                             ["relaxing music", "relaxing piano", "calm piano"]) +
                            ["sleep music", tema, f"{tema} relaxing", "nature relaxation", "meditation music",
                             "study music", "stress relief"]}
    curat = lambda x: re.sub(r"[<>@]", "", re.sub(r"(?m)^\s*[A-ZĂÂÎȘȚ ]{4,40}:\s*$", "", str(x))).strip()  # noqa: E731
    plan = {"titlu": curat(str(plan["titlu"]).splitlines()[0] if str(plan["titlu"]).strip() else nume)[:100],
            "descriere": curat(plan.get("descriere", ""))[:3000], "descriere_ro": curat(plan.get("descriere_ro", ""))[:1500],
            "etichete": [curat(e).replace(",", " ")[:60] for e in (plan.get("etichete") or [])
                         if isinstance(e, str) and curat(e)][:30]}
    texte = "\n".join([
        "TITLU:", plan["titlu"], "",
        "DESCRIERE:", str(plan.get("descriere", "")).strip(), "",
        "RO: " + str(plan.get("descriere_ro", "")).strip(), "",
        "👍 Like, subscribe to Sounds and Dreamscapes and turn on the bell 🔔",
        linie_muzica(instr),
        "🌊 Nature sounds: Freesound, CC0.",
        "🖼️ Images created with AI for Sounds and Dreamscapes." if ctx.get("poze") else "", "",
        "ETICHETE:", ", ".join(dict.fromkeys([str(e).strip() for e in plan.get("etichete", []) if str(e).strip()]
                                             + [CANAL] + (["shorts"] if short else []))), "",
        "COMENTARIU FIXAT:", "Where are you listening from today? 🌍 Subscribe for a new calm moment every day. ✨", ""])
    (ctx["iesire"] / "texte.txt").write_text(texte, encoding="utf-8")
    ctx["texte"] = ctx["iesire"] / "texte.txt"
    return "texte.txt (titlu, descriere EN+RO, etichete, comentariu)"


CANAL = "Sounds and Dreamscapes"


def linie_muzica(instr):
    """Creditele muzicii, adevărate pentru instrumentele din piesă (aceeași regulă ca în fabrică)."""
    vechi = "🎹 Music: original pieces composed by our own music robot (instruments: Salamander Grand Piano CC BY 3.0, VSCO 2 CC0)."
    if not instr:
        return vechi
    try:
        import fabrica
        salvat = dict(fabrica.MUZICA_SURSA)
        try:
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update({"sursa": "compozitor", "piese": [{"instrumente": list(instr)}]})
            return fabrica.linie_muzica()
        finally:
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update(salvat)
    except Exception as e:                      # fabrica lipsește sau s-a schimbat: creditul general, cu mesaj
        print("   creditele muzicii: folosesc linia generală:", ascunde(str(e))[:120], flush=True)
        return vechi


def citeste_texte(f):
    """Împarte texte.txt în secțiuni: {"TITLU": "...", "DESCRIERE": "...", "ETICHETE": "...", ...}."""
    sectiuni, cheie = {}, None
    for linie in Path(f).read_text(encoding="utf-8").splitlines():
        m = re.fullmatch(r"([A-ZĂÂÎȘȚ ]{4,40}):", linie.strip())
        if m:
            cheie = m.group(1)
            sectiuni[cheie] = []
        elif cheie:
            sectiuni[cheie].append(linie)
    return {k: "\n".join(v).strip() for k, v in sectiuni.items()}


def _adresa_publica(gazda):
    import ipaddress
    import socket
    try:
        for info in socket.getaddrinfo(gazda, 443):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except (OSError, ValueError):
        return False


def descarca_audio(url, dest, limita=200 * 1024 * 1024):
    """Descarcă doar un fișier audio de la o adresă publică https (fără redirecționări spre rețele interne)."""
    import urllib.parse
    import urllib.request

    class Paza(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, nou):
            u = urllib.parse.urlparse(nou)
            if u.scheme != "https" or not _adresa_publica(u.hostname or ""):
                raise RuntimeError("linkul trimite spre o adresă nepermisă")
            return super().redirect_request(req, fp, code, msg, headers, nou)
    u = urllib.parse.urlparse(url)
    if u.scheme != "https" or not _adresa_publica(u.hostname or ""):
        raise RuntimeError("descarc doar de la adrese publice https")
    deschide = urllib.request.build_opener(Paza).open
    scris = 0
    with deschide(urllib.request.Request(url, headers={"User-Agent": "cadru-dispecer"}),
                  timeout=max(30, min(600, (TERMEN[0] or time.time() + 600) - time.time()))) as r, open(dest, "wb") as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            scris += len(b)
            if scris > limita:
                raise RuntimeError(f"fișierul audio e mai mare de {limita // 1024 ** 2} MB")
            f.write(b)
    cap = Path(dest).read_bytes()[:12]
    if not (cap[:3] == b"ID3" or cap[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2") or cap[:4] in (b"RIFF", b"fLaC", b"OggS")
            or cap[4:8] == b"ftyp"):
        raise RuntimeError("linkul nu e un fișier audio (mp3, wav, flac, ogg, m4a)")
    return dest


def u_separa(p, ctx, a):
    """Separatorul: Demucs (gratuit, open source) desface melodia în voce, tobe, bas și restul."""
    sursa = ctx.get("muzica")
    if p.get("link"):
        sursa = descarca_audio(p["link"], ctx["work"] / "de_separat.audio")
    if not sursa or not Path(sursa).exists():
        raise RuntimeError("nu am ce melodie să separ (dă un link direct .mp3/.wav sau cere și o piesă)")
    dest = ctx["iesire"] / "instrumente"
    ruleaza([PY, AICI / "separa_muzica.py", sursa, "--dir", dest] + (["--test"] if a.test else []), timp=3600)
    ctx["instrumente"] = dest
    return "piste separate: " + ", ".join(sorted(f.stem for f in dest.glob("*.mp3")))


EXECUTA = {"poze": u_poze, "poze_reale": u_poze_reale, "culori": u_culori, "lumini": u_lumini, "muzica": u_muzica,
           "natura": u_natura, "mixaj": u_mixaj, "short": u_short, "miniatura": u_miniatura,
           "trei_formate": u_trei_formate, "fabrica": u_fabrica, "texte": u_texte, "separa": u_separa,
           "reteta": u_reteta, "animatie": u_animatie}
# Fără acești pași nu are rost să mergem mai departe
ESENTIALI = {"poze", "poze_reale", "muzica", "short", "animatie", "fabrica"}


# ----------------------------------------------------------------------------------------------------
# Reparatorii: câte unul pentru fiecare etapă. Primesc lista de probleme a verificatorului și o repară.
# Întorc (ce au făcut, "reverifica") când au reparat fișierul pe loc, sau (ce au schimbat, "reruleaza")
# când unealta trebuie pornită din nou (cu parametri schimbați). Apoi verificatorul se uită iar.
MAX_INCERCARI = 3


def _fisier_din(problema):
    m = re.match(r"([\w.-]+\.jpg):", problema)
    return m.group(1) if m else ""


def r_poze(prob, p, ctx, a):
    from PIL import Image, ImageFilter, ImageOps
    d, facut = ctx.get("poze", ctx["work"] / "poze"), []
    for pr in prob:
        nume = _fisier_din(pr)
        f = Path(d) / nume if nume else None
        if not f or not f.exists():
            continue
        if re.search(r"întunecată|albă|o singură culoare|nu se deschide", pr):
            f.unlink()
            facut.append(f"am scos {nume} (stricată)")
        elif "orizontală" in pr:
            with Image.open(f) as im:
                w, h = im.size
                nw = int(h * 9 / 16)
                im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h)).save(f, quality=92)
            facut.append(f"am tăiat {nume} vertical (9:16)")
        elif "prea mică" in pr:
            with Image.open(f) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                k = 2160 / min(im.size)
                im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
                im.filter(ImageFilter.UnsharpMask(2, 60, 2)).save(f, quality=92)
            facut.append(f"am mărit {nume} la 4K")
    ramase = len(poze_din(d))
    if ramase < max(1, (p.get("n", 1) + 1) // 2) or any(pr.startswith(("doar ", "a căzut")) for pr in prob):
        return (", ".join(facut) + "; " if facut else "") + "prea puține poze bune: le fac din nou", "reruleaza"
    return ", ".join(facut) or "nimic de reparat pe loc: le fac din nou", "reverifica" if facut else "reruleaza"


def r_prelucrare(prob, p, ctx, a):
    """Coloristul/Iluminatorul a stricat unele poze: doar acelea se întorc la varianta bună de dinainte."""
    copie, facut = ctx.get("copie_poze"), []
    if not copie:
        return "nu am copie de siguranță: refac pasul", "reruleaza"
    for pr in prob:
        nume = _fisier_din(pr)
        if nume and (copie / nume).exists():
            shutil.copy2(copie / nume, ctx["poze"] / nume)
            facut.append(nume)
    if not facut:                                        # problemă generală (unealta a căzut): de la capăt
        shutil.rmtree(ctx["poze"], ignore_errors=True)
        shutil.copytree(copie, ctx["poze"])
        if "putere" in p:
            p["putere"] = round(max(0.2, p["putere"] * 0.6), 2)
            return f"toate pozele înapoi, refac cu putere mai mică ({p['putere']})", "reruleaza"
        return "toate pozele înapoi, refac pasul", "reruleaza"
    return f"am pus înapoi varianta bună la {', '.join(facut)}", "reverifica"


def _normalizeaza(f, tinta=-18):
    tmp = Path(f).with_name("norm_" + Path(f).name)
    vol = _volum(f)                                      # foarte încet: întâi îl ridicăm, că loudnorm ignoră liniștea
    castig = f"volume={min(60, -24 - vol):.1f}dB," if vol < -40 else ""
    ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-af", f"{castig}loudnorm=I={tinta}:TP=-2:LRA=11",
             "-ar", "48000", tmp], 900)
    tmp.replace(f)


def r_audio(cheie):
    def r(prob, p, ctx, a):
        f, facut = ctx.get(cheie), []
        if not f or not Path(f).exists() or any("lipsește" in x or x.startswith("a căzut") for x in prob):
            return "fișierul lipsește: refac", "reruleaza"
        if any("prea scurt" in x for x in prob):
            if cheie == "muzica":
                return "piesa e prea scurtă: Muzicianul compune alta", "reruleaza"
            tinta = durata_sec(ctx.get("muzica")) or 70
            tmp = Path(f).with_name("lung_" + Path(f).name)
            ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-stream_loop", "-1", "-i", f, "-t", f"{tinta:.2f}", tmp], 600)
            tmp.replace(f)
            facut.append(f"am lungit sunetul la {tinta:.0f} s")
        if any(re.search(r"liniște|prea tare", x) for x in prob):
            _normalizeaza(f, -21 if cheie == "natura" else -18)
            facut.append("am adus tăria la nivelul bun (loudnorm)")
        return ", ".join(facut) or "refac", "reverifica" if facut else "reruleaza"
    return r


def r_short(prob, p, ctx, a):
    f, facut = ctx.get("short"), []
    if not f or not Path(f).exists() or any(x.startswith(("a căzut", "short.mp4 lipsește")) for x in prob):
        return "Short-ul lipsește: îl fac din nou", "reruleaza"
    if any("ecran negru" in x for x in prob):            # cea mai întunecată poză iese, apoi refacem
        poze = poze_din(ctx["poze"])
        if len(poze) > 2:
            cea = min(poze, key=lambda x: _medie_luminozitate(x)[0])
            cea.unlink()
            return f"am scos poza întunecată {cea.name}: refac Short-ul", "reruleaza"
        return "ecran negru: refac Short-ul", "reruleaza"
    tmp = Path(f).with_name("rep_" + Path(f).name)
    lat, inalt = (540, 960) if a.test else (2160, 3840)
    vf = f"scale={lat}:{inalt}:force_original_aspect_ratio=increase,crop={lat}:{inalt},setsar=1"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", f]
    if any("nu are sunet" in x for x in prob) and ctx.get("audio"):
        cmd += ["-i", ctx["audio"], "-map", "0:v", "-map", "1:a", "-shortest"]
        facut.append("am pus muzica pe Short")
    if any(re.search(r"nu e vertical|nu e 4K", x) for x in prob):
        cmd += ["-vf", vf]
        facut.append(f"am adus Short-ul la {lat}x{inalt}")
    if any(x.startswith("durata") for x in prob):
        d = durata_sec(f)
        if d > 60:
            cmd += ["-t", "58"]
            facut.append("l-am tăiat la 58 s")
        else:
            return "prea scurt: îl fac din nou", "reruleaza"
    if not facut:
        return "refac Short-ul", "reruleaza"
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", tmp]
    ruleaza(cmd, 1800)
    tmp.replace(f)
    return ", ".join(facut), "reverifica"


def r_miniatura(prob, p, ctx, a):
    from PIL import Image, ImageEnhance
    f, facut = ctx["iesire"] / "miniatura.jpg", []
    if not f.exists():
        return "miniatura lipsește: o fac din nou", "reruleaza"
    im = Image.open(f).convert("RGB")
    if any("întunecată" in x for x in prob):
        for _ in range(4):                               # luminează treptat până arată bine
            im = ImageEnhance.Contrast(ImageEnhance.Brightness(im).enhance(1.35)).enhance(1.15)
            from PIL import ImageStat
            if ImageStat.Stat(im.convert("L").resize((256, 144))).mean[0] >= 45:
                break
        facut.append("am luminat-o")
    calitate = 92
    im.save(f, quality=calitate)
    while f.stat().st_size >= 2_000_000 and calitate > 50:
        calitate -= 8
        im.save(f, quality=calitate, optimize=True)
    if calitate < 92:
        facut.append(f"am micșorat-o sub 2 MB (calitate {calitate})")
    return ", ".join(facut) or "refac miniatura", "reverifica" if facut else "reruleaza"


def r_texte(prob, p, ctx, a):
    """Repară textele pe loc, după regulile canalului (agenti/optimizare-youtube.md)."""
    f = ctx.get("texte")
    if not f or not Path(f).exists():
        return "texte.txt lipsește: le scriu din nou", "reruleaza"
    t, facut = citeste_texte(f), []
    titlu, descr = t.get("TITLU", ""), t.get("DESCRIERE", "")
    etich = [e.strip() for e in t.get("ETICHETE", "").split(",") if e.strip()]
    if any("sărbători" in x for x in prob):
        curat = lambda x: INTERZIS.sub("", INTERZIS_EN.sub("", x))  # noqa: E731
        titlu, descr, etich = curat(titlu), curat(descr), [curat(e) for e in etich if curat(e).strip()]
        facut.append("am scos cuvintele de sărbători")
    if any("4K" in x for x in prob):
        titlu = re.sub(r"\s*•?\s*\b4K\b", "", titlu, flags=re.I)
        facut.append("am scos „4K” din titlu")
    baza = re.sub(r"\s*#shorts\b", "", titlu, flags=re.I).strip() or (ctx.get("tema") or "Calm Nature").title()
    fraza = "" if re.search(r"sleep music|relaxing music|relaxing piano", baza, re.I) else " • Relaxing Piano"
    coada = fraza + (" #shorts" if ("short" in ctx or ctx.get("animatie_verticala")) else "")
    if fraza:
        facut.append("am pus „Relaxing Piano” în titlu")
    if ("short" in ctx or ctx.get("animatie_verticala")) and "#shorts" not in titlu.lower():
        facut.append("am pus #shorts")
    if len(baza) + len(coada) > 100:
        baza = scurt(baza, 100 - len(coada))
        facut.append("am scurtat titlul")
    titlu = baza + coada
    if any("română" in x for x in prob):
        descr += f"\n\nRO: Relaxează-te cu „{ctx.get('tema') or 'natura'}” și muzică de pian blândă."
        facut.append("am pus descrierea în română")
    if any("AI" in x for x in prob):
        descr += "\n🖼️ Images created with AI for Sounds and Dreamscapes."
        facut.append("am pus nota despre AI")
    if any(x.startswith("etichete") for x in prob):
        baza = ["relaxing music", "relaxing piano", "sleep music", "calm piano", "nature relaxation", CANAL]
        etich = list(dict.fromkeys(etich + baza))
        while len(", ".join(etich)) > 480:
            etich.pop(-2)
        facut.append(f"am adus etichetele la {len(etich)}")
    t["TITLU"], t["DESCRIERE"], t["ETICHETE"] = titlu.strip(), descr.strip(), ", ".join(etich)
    ordine = ["TITLU", "DESCRIERE", "ETICHETE"] + [k for k in t if k not in ("TITLU", "DESCRIERE", "ETICHETE")]
    Path(f).write_text("\n\n".join(f"{k}:\n{t[k]}" for k in ordine) + "\n", encoding="utf-8")
    return ", ".join(facut) or "le scriu din nou", "reverifica" if facut else "reruleaza"


def r_animatie(prob, p, ctx, a):
    """Reparatorul animației: pune muzica sau mărimea pe loc; altfel o face din nou, iar a doua oară fără poze."""
    f = Path(ctx["animatie"]) if ctx.get("animatie") else None
    if f and f.exists() and any("nu are sunet" in x for x in prob) and ctx.get("audio"):
        tmp = f.with_name("rep_" + f.name)
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-i", ctx["audio"], "-map", "0:v", "-map", "1:a",
                 "-c:v", "copy", "-c:a", "aac", "-shortest", tmp], 600)
        tmp.replace(f)
        return "am pus muzica peste animație", "reverifica"
    if f and f.exists() and any(re.search(r"nu e 4K|nu e vertical", x) for x in prob):
        lat, inalt = (540, 960) if a.test else (2160, 3840)
        tmp = f.with_name("rep_" + f.name)
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-vf",
                 f"scale={lat}:{inalt}:force_original_aspect_ratio=increase:flags=lanczos,crop={lat}:{inalt},setsar=1",
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", tmp], 1800)
        tmp.replace(f)
        return f"am mărit animația la {lat}x{inalt} (randată mai mic, ca să încapă în timp)", "reverifica"
    p["incercari_rep"] = p.get("incercari_rep", 0) + 1
    if p["incercari_rep"] >= 2 and not p.get("fara_poze"):
        p["fara_poze"] = True                            # a doua oară: pe fundal colorat (o poză stricată nu mai contează)
        return "o fac pe fundal colorat, fără poze", "reruleaza"
    return "fac animația din nou", "reruleaza"


def r_refa(prob, p, ctx, a):
    return "refac pasul", "reruleaza"


REPARA = {"poze": r_poze, "poze_reale": r_poze, "culori": r_prelucrare, "lumini": r_prelucrare,
          "muzica": r_audio("muzica"), "natura": r_audio("natura"), "mixaj": r_audio("audio"),
          "short": r_short, "miniatura": r_miniatura, "trei_formate": r_refa, "fabrica": r_refa,
          "texte": r_texte, "separa": r_refa, "reteta": r_refa, "animatie": r_animatie}


def _verifica_pas(unealta, p, ctx, a):
    try:
        return VERIFICA[unealta](p, ctx, a) if unealta in VERIFICA else []
    except Exception as e:                               # verificatorul căzut = problemă găsită
        return [f"verificatorul nu a putut verifica ({type(e).__name__}: {ascunde(str(e))[:120]})"]


def un_pas(u, param, ctx, a):
    """Unealta → verificatorul → (dacă găsește ceva) reparatorul → verificatorul din nou … de până la 3 ori;
    abia apoi ocolirea (altă unealtă), cu aceeași buclă. Întoarce (ok, rezultat, jurnalul reparațiilor)."""
    jurnal, rez = [], ""
    for unealta in [u] + ([OCOLIRI[u]] if u in OCOLIRI else []):
        p = json.loads(json.dumps(param))                 # reparatorul poate schimba parametrii doar pe copie
        trebuie_rulat = True
        for incercare in range(MAX_INCERCARI + 1):
            if trebuie_rulat:
                rez = ""
                if incercare and ctx.get("copie_poze"):  # o refacere pornește mereu de la pozele bune
                    shutil.rmtree(ctx["poze"], ignore_errors=True)
                    shutil.copytree(ctx["copie_poze"], ctx["poze"])
                try:
                    rez = EXECUTA[unealta](p, ctx, a)
                    probleme = _verifica_pas(unealta, p, ctx, a)
                except Exception as e:                   # orice greșeală a unei unelte merge la reparator
                    probleme = [f"a căzut ({type(e).__name__}: {ascunde(str(e))[:160]})"]
            else:
                probleme = _verifica_pas(unealta, p, ctx, a)
            if not probleme:
                if unealta != u:
                    rez += f" (ocolire: {unealta})"
                return True, rez, jurnal
            print(f"   ✋ verificatorul ({unealta}, încercarea {incercare + 1}):", "; ".join(probleme[:4]), flush=True)
            jurnal.append(f"✋ {'; '.join(probleme[:3])[:220]}")
            if incercare == MAX_INCERCARI:
                break
            try:
                ce, actiune = REPARA.get(unealta, r_refa)(probleme, p, ctx, a)
            except Exception as e:
                ce, actiune = f"reparatorul nu a putut ({type(e).__name__}: {ascunde(str(e))[:100]}): refac", "reruleaza"
            print(f"   🔧 reparatorul: {ce}", flush=True)
            jurnal.append(f"🔧 {ce[:200]}")
            trebuie_rulat = actiune == "reruleaza"
        if unealta == u and u in OCOLIRI:
            jurnal.append(f"↪ după {MAX_INCERCARI} reparări încerc ocolirea: {OCOLIRI[u]}")
    return False, rez, jurnal


def executa(pasi, a, iesire):
    iesire.mkdir(parents=True, exist_ok=True)
    ctx = {"work": iesire / "lucru", "iesire": iesire, "cerere": getattr(a, "cerere", ""),
           "unelte": {p["unealta"] for p in pasi}}
    ctx["work"].mkdir(exist_ok=True)
    if not a.test and reteta_stil.incarca():             # rețeta de stil învățată mai demult se folosește la fiecare clip
        ctx["reteta"], ctx["reteta_fisier"] = reteta_stil.incarca(), reteta_stil.RETETA
    jurnal = []
    for i, p in enumerate(pasi, 1):
        u = p["unealta"]
        t0 = time.time()
        print(f"[{i}/{len(pasi)}] {UNELTE[u]['agent']} → {u} {json.dumps(p['param'], ensure_ascii=False)}", flush=True)
        if u in ("culori", "lumini") and "poze" in ctx:      # copie de siguranță pentru reparator
            ctx["copie_poze"] = ctx["work"] / f"copie_{u}"
            shutil.rmtree(ctx["copie_poze"], ignore_errors=True)
            shutil.copytree(ctx["poze"], ctx["copie_poze"])
        ok, rez, reparatii = un_pas(u, p["param"], ctx, a)
        n_rep = sum(1 for r in reparatii if r.startswith("🔧"))
        if ok:
            verdict = "✔ verificat" + (f" după {n_rep} reparări" if n_rep else "")
        elif ctx.get("copie_poze") and u in ("culori", "lumini"):
            shutil.rmtree(ctx["poze"], ignore_errors=True)  # pozele bune de dinainte merg mai departe
            shutil.copytree(ctx["copie_poze"], ctx["poze"])
            rez, verdict = "nu a ieșit bine nici după reparări: am păstrat pozele de dinainte", "↩ revenit"
        else:
            rez, verdict = rez or "a căzut", f"✖ nereparat după {MAX_INCERCARI} încercări"
        ctx.pop("copie_poze", None)
        jurnal.append({"pas": i, "agent": UNELTE[u]["agent"], "unealta": u, "ok": ok, "ocolit": verdict == "↩ revenit",
                       "rezultat": rez, "verificator": verdict, "reparatii": reparatii,
                       "secunde": round(time.time() - t0, 1)})
        print("   →", rez, "|", verdict, flush=True)
        if getattr(a, "la_fiecare_pas", None):
            a.la_fiecare_pas(jurnal, ctx)                    # raportul se scrie după fiecare etapă
        if not ok and u in ESENTIALI:
            print("   pas esențial nereparat: mă opresc aici, nu predau ceva stricat", flush=True)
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
         "| # | Agent | Unealta | Rezultat | Verificatorul și Reparatorul | Timp |", "|---|---|---|---|---|---|"]
    for j in jurnal:
        l.append(f"| {j['pas']} | {j['agent']} | {j['unealta']} | {'✅' if j['ok'] else '⚠️' if j.get('ocolit') else '❌'} {j['rezultat']} | "
                 f"{j.get('verificator', '')} | {j.get('secunde', '')} s |")
    rep = [j for j in jurnal if j.get("reparatii")]
    if rep:
        l += ["", "<details><summary>🔧 Ce au găsit verificatorii și ce a reparat Reparatorul</summary>", ""]
        for j in rep:
            l.append(f"- **{j['pas']}. {j['unealta']}:** " + " → ".join(j["reparatii"]))
        l += ["", "</details>"]
    sarite = [p["unealta"] for p in pasi[len([j for j in jurnal if isinstance(j["pas"], int)]):]]
    if sarite:
        l += ["", f"Pași nefăcuți (după un pas esențial căzut): {', '.join(sarite)}"]
    if ctx.get("avertismente"):
        l += ["", "⚠️ Avertismente: " + "; ".join(ctx["avertismente"][:6])]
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


def progres_issue(cerere, pasi, jurnal, gata=False):
    """Comentariul din issue care arată, după fiecare etapă, unde a ajuns lanțul (se vede de pe telefon)."""
    tok, repo, cid = os.environ.get("DISPECER_GH_TOKEN"), os.environ.get("GITHUB_REPOSITORY"), os.environ.get("DISPECER_COMENTARIU")
    if not (tok and repo and cid and cid.isdigit()):
        return
    facute = {j["pas"]: j for j in jurnal if isinstance(j.get("pas"), int)}
    rand = []
    for i, p in enumerate(pasi, 1):
        j = facute.get(i)
        semn = ("✅" if j["ok"] else "⚠️" if j.get("ocolit") else "❌") if j else ("⏳" if i == len(facute) + 1 and not gata else "▫️")
        rep = sum(1 for r in (j or {}).get("reparatii", []) if r.startswith("🔧"))
        rand.append(f"{semn} {i}. {UNELTE[p['unealta']]['agent']} → {p['unealta']}"
                    + (f" · 🔧 {rep} reparări" if rep else "") + (f" · {j['rezultat'][:80]}" if j else ""))
    corp = (f"🤖 **Dispecerul lucrează:** {cerere}\n\n" if not gata else f"🤖 **Dispecerul a terminat:** {cerere}\n\n") \
        + "\n".join(rand)
    import urllib.request
    req = urllib.request.Request(f"https://api.github.com/repos/{repo}/issues/comments/{cid}", method="PATCH",
                                 data=json.dumps({"body": corp}).encode(),
                                 headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"})
    try:
        urllib.request.urlopen(req, timeout=20).read()
    except Exception as e:                               # progresul e doar informativ: nu oprește lanțul
        print("   progresul pe issue nu s-a putut scrie:", ascunde(str(e))[:120], flush=True)


def livreaza(iesire, tag, repo, vf=RADACINA / "videos.json"):
    """Pune Short-ul în videos.json cu starea „de_aprobat”: apare în Cadru Studio la „De aprobat”,
    cu butoanele ✅ Aprob (urcă pe YouTube) și ↻ Refă (Dispecerul îl face din nou cu ce scrii)."""
    iesire = Path(iesire)
    d = json.loads((iesire / "dispecer.json").read_text(encoding="utf-8"))
    clip = next((n for n in ("short.mp4", "animatie.mp4") if (iesire / n).exists()), None)
    if not clip:
        print("Nu e Short de livrat (doar poze/muzică): rămâne în Release.")
        return None
    t = citeste_texte(iesire / "texte.txt") if (iesire / "texte.txt").exists() else {}
    url = lambda n: f"https://github.com/{repo}/releases/download/{tag}/{n}"  # noqa: E731
    tema = next((p["param"].get("tema") for p in d["plan"] if p["param"].get("tema")), d["cerere"])
    try:
        lat = int(ruleaza(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width",
                           "-of", "csv=p=0", iesire / clip], 60).strip() or 0)
    except (RuntimeError, ValueError):
        lat = 0
    rez_short = "4k" if lat >= 2160 else "1080p" if lat >= 1080 else "sd"
    intrare = {"id": "disp-" + tag.removeprefix("dispecer-"), "title": t.get("TITLU") or d["cerere"][:90],
               "date": time.strftime("%Y-%m-%d"), "duration": round(durata_sec(iesire / clip)),
               "thumb": url("miniatura.jpg") if (iesire / "miniatura.jpg").exists() else None,
               "preview": url(clip), "download": url(clip), "short": True, "youtube": None,
               "resolution": rez_short, "stare": "de_aprobat",
               "seen": f"Short vertical {rez_short.upper()}{' cu text animat' if clip == 'animatie.mp4' else ''}: {tema}.", "heard": "Pian compus de robotul nostru + sunet de natură CC0.",
               "note": "Făcut de Dispecer. Raport: " + url("raport.md") + " · Texte: " + url("texte.txt"),
               "fabrica": {"tag": tag, "ok": bool(d.get("ok")), "raport": url("raport.md"), "texte": url("texte.txt"),
                           "miniatura": url("miniatura.jpg") if (iesire / "miniatura.jpg").exists() else None,
                           "tema": tema},
               "dispecer": {"cerere": d["cerere"]}}
    vids = json.loads(vf.read_text(encoding="utf-8")) if vf.exists() else []
    vids = [v for v in vids if v.get("id") != intrare["id"]] + [intrare]
    vf.write_text(json.dumps(vids, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return intrare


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
    assert pl[0]["param"] == {"tema": "northern lights", "n": 8, "vertical": True, "personaje": False}, pl[0]
    assert pl[1]["param"]["stil"] == "neon"
    nm = curata_plan(planifica_reguli("muzică de somn sub lună plină de 10 minute"))
    assert nm[0]["unealta"] == "muzica" and nm[0]["param"]["stil"] == "noapte", nm   # stilul Noapte (Pinterest)
    pm = curata_plan(planifica_reguli("muzică terapeutică 528 Hz de 10 minute, doar pian"))
    assert [s["unealta"] for s in pm] == ["muzica"], pm
    assert pm[0]["param"] == {"stil": "terapeutic", "secunde": 600, "frecventa": 528}, pm[0]
    # stilul zen (flaut de bambus, erhu, guzheng) + fântâna de bambus + fluturi peste Short
    zen = curata_plan(planifica_reguli("Fă un Short cu muzică zen chinezească, flaut de bambus, fântână și fluturi"))
    zm = {x["unealta"]: x["param"] for x in zen}
    assert zm["muzica"]["stil"] == "zen", zm
    assert zm["natura"]["sunet"] == "fantana_bambus", zm
    assert zm["short"]["fluturi"] is True, zm
    # handpan + tablou viu (petale, ceață) peste Short, învățat din clipurile de pe 30 dec
    hp = {x["unealta"]: x["param"] for x in curata_plan(planifica_reguli(
        "Fă un Short cu handpan și didgeridoo, cascadă cu petale de cireș și ceață"))}
    assert hp["muzica"]["stil"] == "handpan", hp
    assert hp["short"]["efecte"] == ["petale", "ceata", "apa_curge"], hp
    rau = curata_plan([{"unealta": "short", "param": {"efecte": "zapada, licurici,licurici"}}])
    assert next(x for x in rau if x["unealta"] == "short")["param"]["efecte"] == ["licurici"], rau
    dublu = curata_plan([{"unealta": "short", "param": {"efecte": ["fluturi", "petale"]}}])
    dp = next(x for x in dublu if x["unealta"] == "short")["param"]
    assert dp["fluturi"] is True and dp["efecte"] == ["petale"], f"fluturii o singură dată, nu dublați: {dp}"
    fara = {x["unealta"]: x["param"] for x in curata_plan(planifica_reguli("Short cu lac la apus"))}
    assert "efecte" not in fara["short"] and "fluturi" not in fara["short"] and fara["muzica"]["stil"] == "calm", fara
    z3 = curata_plan(planifica_reguli("video lung de 3 ore, grădină zen cu bambus"))
    assert z3[0]["param"]["muzica"] == "zen", z3
    cred = linie_muzica(["flaut_bambus", "erhu", "guzheng"])     # creditele urmează instrumentele din piesă
    assert "Piervergili" in cred and "sfzinstruments" in cred and "Salamander" not in cred, cred
    assert "Salamander" in linie_muzica([]), "fără informații: creditul general"
    lung = curata_plan(planifica_reguli("video lung de 3 ore cu cascadă în junglă, muzică de somn"))
    assert lung == [{"unealta": "fabrica", "param": {"tema": "waterfall", "muzica": "somn"}}], lung
    # un plan stricat (ca de la un AI care greșește) se repară, nu se execută orbește
    rau = curata_plan([{"unealta": "rm -rf"}, {"unealta": "short", "param": {"hook": "x\ny", "evil": 1}},
                       {"unealta": "culori", "param": {"stil": "inexistent"}}, {"unealta": "short"},
                       {"unealta": "muzica", "param": {"secunde": "99999", "frecventa": 528}}], "lagună tropicală")
    assert [s["unealta"] for s in rau] == ["poze", "muzica", "short", "texte"], rau
    assert rau[0]["param"]["vertical"] is True and rau[1]["param"] == {"stil": "calm", "secunde": 900}, rau
    assert rau[2]["param"] == {"hook": "x y"}, rau[2]
    assert curata_plan([{"unealta": "mixaj"}, {"unealta": "trei_formate"}]) == []
    assert tema_engleza("„misty pine forest” te rog") == "misty pine forest"
    ps = curata_plan(planifica_reguli("Short cu o fată care aleargă printre sticle, culori vii"))
    assert ps[0]["param"]["personaje"] is True and ps[-1]["unealta"] == "texte", ps
    sep = curata_plan(planifica_reguli("separă pe instrumente https://exemplu.ro/piesa.mp3"))
    assert sep == [{"unealta": "separa", "param": {"link": "https://exemplu.ro/piesa.mp3"}}], sep
    assert [x["unealta"] for x in curata_plan(planifica_reguli("compune o piesă și desfă-o pe instrumente"))] == \
        ["muzica", "separa"]
    assert curata_plan([{"unealta": "separa", "param": {"link": "file:///etc/passwd"}}])[-1]["param"] == {}
    assert tema_engleza("Short în care cineva aleargă printre sticle") == "running glass bottles"
    assert tema_engleza("poze cu lac fără oameni") == "lake", tema_engleza("poze cu lac fără oameni")
    assert tema_engleza("misty forest in the morning") == "misty forest in the morning"
    assert curata_plan(planifica_reguli("20 de poze cu lac"))[0]["param"]["n"] == 16
    assert curata_plan(planifica_reguli("muzică de somn 10 de minute"))[0]["param"]["secunde"] == 600
    assert [x["unealta"] for x in curata_plan(planifica_reguli("miniatură pentru clipul cu cascadă"))] == \
        ["poze", "miniatura"]
    assert planifica_reguli("poze cu un drum lung prin munți")[0]["unealta"] != "fabrica"
    assert curata_plan([{"unealta": "muzica", "param": {"secunde": "1e999"}}])[0]["param"]["secunde"] == 180
    sh = [x for x in curata_plan([{"unealta": "short", "param": {"hook": "--out=/etc"}}], "lac") if x["unealta"] == "short"]
    assert sh[0]["param"]["hook"] == "out=/etc", sh
    assert curata_plan([{"unealta": "poze", "param": {"tema": "christmas tree"}}])[0]["param"]["tema"] == "calm nature landscape"
    try:
        planifica("Învață stilul din aceste clipuri: (lipește aici 1-3 linkuri YouTube)", fara_ai=True)
        raise AssertionError("fără linkuri trebuia oprit")
    except SystemExit:
        pass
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
            assert "după 3 reparări" in j[0]["verificator"], j[0]
            assert j[1]["ok"] and any("varianta bună" in r for r in j[1]["reparatii"]), j[1]
            assert all(_medie_luminozitate(f)[0] > 30 for f in poze_din(ctx["poze"])), "pozele bune trebuiau păstrate"
    finally:
        EXECUTA.clear()
        EXECUTA.update(vechi)
    # Analistul de stil și Animatorul
    ci = "Învață stilul din https://youtube.com/shorts/VZfvzFEtpu4?is=x"
    rt = curata_plan(planifica_reguli(ci), ci)
    assert rt == [{"unealta": "reteta", "param": {"linkuri": ["https://www.youtube.com/watch?v=VZfvzFEtpu4"]}}], rt
    # un link YouTube fără „învață/stilul” nu schimbă rețeta; „animat” obișnuit nu pornește Animatorul
    cs = "Fă un Short cu cascadă https://youtu.be/dQw4w9WgXcQ"
    assert "reteta" not in [x["unealta"] for x in curata_plan(planifica_reguli(cs), cs)]
    assert curata_plan([{"unealta": "reteta", "param": {"linkuri": ["https://youtu.be/dQw4w9WgXcQ"]}}], cs) == []
    assert [x["unealta"] for x in curata_plan(planifica_reguli("poze cu un lac animat de vânt"))] == ["poze"]
    assert "short" in [x["unealta"] for x in curata_plan(planifica_reguli("Short cu pisici animate"))]
    # rețeta nu agită clipurile de relaxare: limite, cu excepția cererii de „ritm rapid”
    assert not ritm_rapid({"cerere": "Short cu lagună"}) and ritm_rapid({"cerere": "Short cu ritm rapid"})
    cer = "Short animat cu o lagună, învață din https://youtu.be/dQw4w9WgXcQ"
    an = [x["unealta"] for x in curata_plan(planifica_reguli(cer), cer)]
    assert an[0] == "reteta" and "animatie" in an and "short" not in an and an[-1] == "texte", an
    # linkuri inventate de un AI (care nu sunt în cerere) sau alte site-uri nu trec
    assert curata_plan([{"unealta": "reteta", "param": {"linkuri": ["https://youtu.be/aaaaaaaaaaa"]}}], "fă ceva") == []
    assert curata_plan([{"unealta": "reteta", "param": {"linkuri": "https://evil.com/watch?v=aaaaaaaaaaa"}}]) == []
    ap_ = curata_plan([{"unealta": "animatie", "param": {"scenariu": "<b>Hi</b>|Merry Christmas|" + "x" * 300, "secunde": 999}}], "lac")
    a0 = next(x for x in ap_ if x["unealta"] == "animatie")["param"]
    assert a0["secunde"] == 58 and "<" not in a0["scenariu"] and "Christmas" not in a0["scenariu"], a0
    assert len(a0["scenariu"].split("|")[-1]) <= 80
    assert {x["unealta"] for x in ap_} >= {"poze", "muzica", "texte"}, ap_
    assert all(x["param"]["vertical"] for x in ap_ if x["unealta"] == "poze")
    verifica_reparatorii()
    for u in UNELTE:
        assert u in EXECUTA and u in REPARA and u in ORDINE and UNELTE[u]["agent"] in AGENTI, u
    print("Dispecerul: toate verificările au trecut.")


def verifica_reparatorii():
    """Greșeli făcute înadins: fiecare reparator trebuie să le rezolve, iar verificatorul să le găsească apoi bune."""
    import tempfile
    from types import SimpleNamespace
    from PIL import Image
    import numpy as np
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        a = SimpleNamespace(test=True, cerere="lagună")
        ctx = {"work": d, "iesire": d, "poze": d / "poze"}
        poze_de_proba(ctx["poze"], 4, True, "x")
        Image.new("RGB", (540, 960)).save(ctx["poze"] / "proba_01.jpg")                     # neagră
        Image.open(ctx["poze"] / "proba_02.jpg").resize((960, 540)).save(ctx["poze"] / "proba_02.jpg")  # culcată
        p = {"tema": "x", "n": 4, "vertical": True}
        prob = v_poze(p, ctx, a)
        assert len(prob) == 3, prob
        ce, act = r_poze(prob, p, ctx, a)
        assert act == "reverifica" and not v_poze(p, ctx, a), (ce, v_poze(p, ctx, a))
        # Colorist care strică o poză: doar ea se întoarce la varianta bună
        ctx["copie_poze"] = d / "copie"
        shutil.copytree(ctx["poze"], ctx["copie_poze"])
        Image.new("RGB", (540, 960), (255, 255, 255)).save(ctx["poze"] / "proba_03.jpg")
        prob = v_prelucrare({}, ctx, a)
        assert prob and r_prelucrare(prob, {}, ctx, a)[1] == "reverifica" and not v_prelucrare({}, ctx, a)
        # muzică prea încetă -> loudnorm
        ctx["muzica"] = d / "m.wav"
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=440:d=30", "-af", "volume=-55dB",
                 ctx["muzica"]], 60)
        v = v_audio("muzica", 25)
        prob = v({}, ctx, a)
        assert any("liniște" in x for x in prob), prob
        assert r_audio("muzica")(prob, {}, ctx, a)[1] == "reverifica" and not v({}, ctx, a), v({}, ctx, a)
        # natură prea scurtă -> se lungește cât muzica
        ctx["natura"] = d / "n.wav"
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anoisesrc=d=5:a=0.1", ctx["natura"]], 60)
        vn = v_audio("natura", 25)
        r_audio("natura")(vn({}, ctx, a), {}, ctx, a)
        assert not vn({}, ctx, a) and durata_sec(ctx["natura"]) >= 29, vn({}, ctx, a)
        # Short fără sunet și culcat -> muzica pusă și adus vertical
        ctx["short"], ctx["audio"] = d / "short.mp4", ctx["muzica"]
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=960x540:d=12:r=24",
                 "-pix_fmt", "yuv420p", ctx["short"]], 120)
        prob = v_short({}, ctx, a)
        assert any("sunet" in x for x in prob) and any("vertical" in x for x in prob), prob
        assert r_short(prob, {}, ctx, a)[1] == "reverifica" and not v_short({}, ctx, a), v_short({}, ctx, a)
        # texte greșite -> reparate pe loc
        ctx["texte"] = d / "texte.txt"
        ctx["tema"] = "tropical lagoon"
        ctx["texte"].write_text("TITLU:\nChristmas Lagoon 4K " + "x" * 120 + "\n\nDESCRIERE:\nCalm.\n\nETICHETE:\na, b\n")
        prob = v_texte({}, ctx, a)
        assert len(prob) >= 6, prob
        assert r_texte(prob, {}, ctx, a)[1] == "reverifica" and not v_texte({}, ctx, a), v_texte({}, ctx, a)
        assert "#shorts" in citeste_texte(ctx["texte"])["TITLU"]
        # separatorul (fără Demucs, în modul test)
        ctx2 = {"work": d, "iesire": d, "muzica": ctx["muzica"]}
        u_separa({}, ctx2, a)
        assert not v_separa({}, ctx2, a) and len(list((d / "instrumente").glob("*.mp3"))) == 4
        # miniatură de peste 2 MB și întunecată -> luminată și micșorată
        grad = np.linspace(0, 28, 3840, dtype="float32")[None, :, None]
        zgomot = np.random.default_rng(1).random((2160, 3840, 3), dtype="float32") * 12
        Image.fromarray((grad + zgomot).astype("uint8")).save(d / "miniatura.jpg", quality=100)
        prob = v_miniatura({}, ctx, a)
        assert len(prob) == 2, prob
        assert r_miniatura(prob, {}, ctx, a)[1] == "reverifica" and not v_miniatura({}, ctx, a), v_miniatura({}, ctx, a)
        # animație fără sunet, culcată și fixă -> muzica pusă, adusă vertical; imaginea fixă se reface
        ctx["animatie"] = d / "animatie.mp4"
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=960x540:d=6:r=24",
                 "-pix_fmt", "yuv420p", ctx["animatie"]], 120)
        prob = v_animatie({}, ctx, a)
        assert any("sunet" in x for x in prob) and any("vertical" in x for x in prob), prob
        pa = {}
        while prob and r_animatie(prob, pa, ctx, a)[1] == "reverifica":
            prob = v_animatie(pa, ctx, a)
        assert not prob, prob
        ruleaza(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x3366aa:s=540x960:d=6:r=24",
                 "-i", ctx["muzica"], "-shortest", "-pix_fmt", "yuv420p", ctx["animatie"]], 120)
        prob = v_animatie({}, ctx, a)
        assert any("fixă" in x for x in prob), prob
        pa = {}
        assert r_animatie(prob, pa, ctx, a) == ("fac animația din nou", "reruleaza")
        assert r_animatie(prob, pa, ctx, a)[1] == "reruleaza" and pa["fara_poze"] is True
        # rețeta lipsă / fără surse
        assert v_reteta({}, {}, a) and not v_reteta({}, {"reteta": {"surse": ["x"], "reguli": {"structura": ["a"]}}}, a)
    # o unealtă care greșește de 2 ori și apoi merge: bucla verificator → reparator o duce la capăt
    vechi = EXECUTA["miniatura"]
    def capricioasa(p, ctx, a):
        capricioasa.n += 1
        if capricioasa.n < 3:
            raise RuntimeError("generator ocupat")
        im = Image.new("RGB", (1280, 720), (120, 160, 200))
        im.paste((250, 220, 90), (0, 0, 640, 360))
        im.save(ctx["iesire"] / "miniatura.jpg")
        return "miniatura.jpg"
    capricioasa.n = 0
    try:
        EXECUTA["miniatura"] = capricioasa
        with tempfile.TemporaryDirectory() as d:
            ok, rez, rep = un_pas("miniatura", {}, {"work": Path(d), "iesire": Path(d), "poze": Path(d)},
                                  SimpleNamespace(test=True, cerere="x"))
        assert ok and capricioasa.n == 3 and sum(r.startswith("🔧") for r in rep) == 2, (ok, capricioasa.n, rep)
    finally:
        EXECUTA["miniatura"] = vechi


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
    ap.add_argument("--livreaza", default="", help="TAG: pune rezultatul din --out în videos.json, la „De aprobat”")
    a = ap.parse_args()
    if a.verifica:
        return verifica()
    if a.livreaza:
        v = livreaza(a.out, a.livreaza, os.environ.get("GITHUB_REPOSITORY", "igorturcanu/cadru-studio"))
        print("La „De aprobat”:", v["title"] if v else "nimic")
        return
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
        progres_issue(a.cerere, pasi, jurnal)
    progres_issue(a.cerere, pasi, [])
    a.la_fiecare_pas = la_fiecare_pas
    ok = False
    try:
        jurnal, ctx = executa(pasi, a, iesire)
        stare["jurnal"], stare["ctx"] = jurnal, ctx
    finally:                                             # orice s-ar întâmpla, raportul există
        ok = raport(a.cerere, motiv, pasi, stare["jurnal"], stare["ctx"], iesire)
        progres_issue(a.cerere, pasi, stare["jurnal"], gata=True)
        if not a.fara_memorie and not a.test:
            tine_minte(a.cerere, pasi, ok)
    print(f"\n{'Gata' if ok else 'Gata pe jumătate'}: {iesire / 'raport.md'}")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
