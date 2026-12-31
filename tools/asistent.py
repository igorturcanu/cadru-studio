#!/usr/bin/env python3
"""Asistentul meu: un singur loc din care Igor folosește TOATE uneltele lui (fabrica, robotul foto, Fotograful,
Dispecerul cu agenții lui, muzica, Urechea, Paznicul, Descoperirile, site-ul canalului, Planora, Glas Studio, Kitty).

Pornește de la infograficul „AI vs GenAI vs AGI vs ASI vs OI” și îl face real, cinstit:
  1. AI (reguli)            → scripturile care fac la fel de fiecare dată: verifică linkuri, depozite, prompturi din coduri.
  2. GenAI (creează)        → poze, muzică, clipuri, Short-uri, texte (Dispecerul, fabrica, robotul foto, Fotograful).
  3. Planificatorul         → în poză „AGI” (încă NU există nicăieri): aici e un planificator care împarte o cerere
                              mare în pași și dă fiecare pas departamentului potrivit.
  4. Bucla de îmbunătățire  → în poză „ASI” (NU există): aici e verificatorul + reparatorul după fiecare etapă,
                              plus o privire peste istoric care PROPUNE îmbunătățiri. Nu se schimbă singur.
  5. Igor (OI)              → omul aprobă: publicarea pe YouTube, cheltuieli, ștergeri, trimiteri de mesaje.

  python3 tools/asistent.py "Fă 8 poze verticale cu aurora boreală, apoi un Short cu ele și pian"
  python3 tools/asistent.py "…" --porneste --out iesire    # pornește și roboții (în GitHub Actions, cu GH_TOKEN)
  python3 tools/asistent.py --catalog                      # toate departamentele și uneltele, pe niveluri
  python3 tools/asistent.py --catalog-md agenti/asistent-catalog.md
  python3 tools/asistent.py --invata --out iesire          # bucla de îmbunătățire: ce merge prost și ce propune
  python3 tools/asistent.py --verifica                     # testele (fără internet)

Din telefon: issue cu titlul „Asistent: …” (sau caseta „🧠 Asistentul meu” din Cadru Studio › Videoclipuri).
Totul e gratuit: planul îl fac regulile locale; cu cheia gratuită Gemini, cererile neclare sunt înțelese mai bine.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
PY = sys.executable or "python3"
REPO = os.environ.get("GITHUB_REPOSITORY", "igorturcanu/cadru-studio")
SITE = "https://igorturcanu.github.io/cadru-studio/"
MAX_PASI = 6                     # o cerere pornește cel mult 6 roboți (să nu se umple coada din greșeală)

NIVELURI = {
    "AI": ("⚙️", "AI — reguli și scripturi",
           "Fac exact la fel de fiecare dată, fără AI: verifică linkuri, depozite străine, fac prompturi din coduri."),
    "GenAI": ("🎨", "GenAI — creează",
              "Fac ceva nou: poze, muzică, voce, clipuri, Short-uri, miniaturi, titluri și descrieri."),
    "AGI": ("🧭", "Planificatorul (în poză: AGI)",
            "AGI încă nu există. Aici e partea reală din el: împarte o cerere mare în pași și alege departamentul."),
    "ASI": ("🔁", "Bucla de îmbunătățire (în poză: ASI)",
            "ASI nu există. Aici: verificator + reparator după fiecare etapă și propuneri din istoric, doar cu acordul tău."),
    "OI": ("🧑", "Igor (OI) — omul decide",
           "Publicarea pe YouTube, banii, ștergerile și mesajele trimise oamenilor le aprobi tu."),
}


def fara_diacritice(s):
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").lower()


# ----------------------------------------------------------------------------------------------------
# Ce scoatem din cerere pentru roboți
def numar(cerere, implicit, lo=1, hi=16):
    m = re.search(r"\b(\d{1,2})\s*(?:de\s+)?(?:poze|imagini|fotografii|cadre|photos|images)", fara_diacritice(cerere))
    n = int(m.group(1)) if m else implicit
    return max(lo, min(hi, n))


def vertical(cerere):
    return bool(re.search(r"vertical|9:16|short|reels|tiktok|telefon|portret", fara_diacritice(cerere)))


CUVINTE_COMANDA = re.compile(
    r"^\s*(?:te rog\s+)?(?:f[aă](?:-mi)?|genereaz[aă](?:-mi)?|creeaz[aă](?:-mi)?|vreau|caut[aă](?:-mi)?|adu(?:-mi)?|"
    r"verific[aă](?:-mi)?|scrie(?:-mi)?|compune(?:-mi)?|pune|g[aă]se[sș]te(?:-mi)?|actualizeaz[aă]|arat[aă](?:-mi)?)\s+",
    re.I)


def tema(cerere):
    t = re.sub(r"https?://\S+", "", cerere)
    t = CUVINTE_COMANDA.sub("", t.strip())
    t = re.sub(r"^\s*(?:un |o )?(?:clip|video)(?:ul)?\s+(?:lung\s+)?(?:de\s+)?(?:3|trei)\s+ore\s*(?:cu|de|despre)?\s+", "", t, flags=re.I)
    t = re.sub(r"^\s*(?:un|o|niste|niște|\d{1,2}(?:\s+de)?)?\s*(?:poze|imagini|fotografii|cadre|clipuri|short(?:-uri)?|clip)"
               r"(?:\s+(?:verticale|orizontale|reale|libere|4k|8k|1080p))*\s*(?:cu|de|din|pentru|despre)?\s+", "", t, flags=re.I)
    t = re.sub(r"^(?:un|o|ni[sș]te)\s+", "", t.strip(" .,:;"), flags=re.I)
    t = re.sub(r"\s+(?:cu|de|din|pe|la|si|și)$", "", t, flags=re.I)
    return t[:200] or cerere[:200]


STIL_COD = re.compile(r"(/[a-z][a-z0-9]{2,30})", re.I)

# ----------------------------------------------------------------------------------------------------
# Departamentele: fiecare unealtă pe care o are Igor, cu nivelul ei și felul în care o pornește asistentul.
#   tip "workflow": asistentul pornește robotul de pe GitHub (gh workflow run), cu parametrii din cerere
#   tip "local":    asistentul rulează unealta pe loc și pune rezultatul în răspuns (rapid, fără chei)
#   tip "pagina":   e o aplicație în care lucrezi tu (îți dă linkul și ce să apeși)
#   tip "kitty":    e treaba lui Kitty (AI Personal), care are uneltele de email, calendar, memento…
#   tip "oi":       se oprește la tine: aprobi tu
DEPARTAMENTE = [
    {"id": "fabrica", "nume": "Fabrica (clip de 3 ore)", "nivel": "GenAI", "tip": "workflow", "fisier": "fabrica.yml",
     "ce": "clipul relaxant lung de 3 ore cap-coadă: plan, poze 4K, muzică nouă, natură, verificare, miniatură, texte, Short",
     "cuvinte": r"3 ore|trei ore|clip(?:ul)? lung|video(?:ul)? lung|fabric|clip nou de somn|sleep music 3",
     "param": lambda c: {"tema": tema(c), "format": "lung"}},
    {"id": "robot_foto", "nume": "Robotul foto (generează poze)", "nivel": "GenAI", "tip": "workflow", "fisier": "robot-foto.yml",
     "ce": "generează gratuit N poze pe temă (FLUX), fiecare cu alt unghi, obiectiv și lumină; coduri de stil ca /papercraft",
     "cuvinte": r"(?:genereaz|f[aă]|creeaz|desen).{0,25}(?:poz|imagin|fotograf|cadre|ilustra)|(?:poz|imagin)\w* (?:ai|generate)",
     "param": lambda c: {"tema": tema(c), "n": str(numar(c, 8)), "vertical": "da" if vertical(c) else "nu",
                         "stil": (STIL_COD.search(c).group(1) if STIL_COD.search(c) else "")}},
    {"id": "fotograf", "nume": "Fotograful (poze și clipuri reale)", "nivel": "GenAI", "tip": "workflow", "fisier": "fotograf.yml",
     "ce": "caută poze și clipuri reale libere de drepturi (Pexels, Unsplash, Pixabay) în 1080p/4K/8K și le pune în galerie",
     "cuvinte": r"(?:caut|adu|g[aă]se).{0,25}(?:poz|clipur|imagin|filmar)|poze reale|clipuri reale|stock|pexels|unsplash|pixabay",
     "param": lambda c: {"tema": tema(c),
                         "tip": "clipuri" if re.search(r"clip|filmar|video", fara_diacritice(c)) and not re.search(r"poz", fara_diacritice(c)) else
                                ("poze" if not re.search(r"clip|filmar|video", fara_diacritice(c)) else "ambele"),
                         "calitate": "8k" if "8k" in c.lower() else ("1080p" if "1080" in c else "4k")}},
    {"id": "dispecer", "nume": "Dispecerul și echipa lui", "nivel": "GenAI", "tip": "workflow", "fisier": "dispecer.yml",
     "ce": "Short 4K, text animat, muzică nouă ascultată de Urechea, sunet de natură, culori, lumini, miniatură, "
           "trei formate, titlu/descriere/etichete, separare pe instrumente, rețeta de stil din clipuri care au mers; "
           "după fiecare etapă: verificator + reparator (de până la 3 ori)",
     "cuvinte": r"short|reel|tiktok|clip|video|anima|muzic|melodi|pian|pies[aă]|cantec|cântec|somn|ploaie|valuri|"
                r"miniatur|thumbnail|trei formate|separ|instrument|stil(?:ul)? din|inva[tț][aă] stilul|titlu|descriere|etichete|"
                r"culori|lumin|neon|cinemagraf",
     "param": lambda c: {"cerere": c[:480]}},
    {"id": "prompt", "nume": "Prompturi din coduri (/godrays, /lowangle…)", "nivel": "AI", "tip": "local",
     "ce": "transformă codurile scurte în prompt complet în engleză pentru generatoare de poze sau video (FLUX, Gemini, Veo, Kling)",
     "cuvinte": r"\bprompt|(?:^|\s)/[a-z]{3,}",
     "cmd": lambda c: [PY, str(AICI / "coduri_prompt.py")] + (["--video"] if re.search(r"video|clip|veo|kling", fara_diacritice(c)) else []) + ["--", re.sub(r"^\s*(?:f[aă]-mi |scrie-mi |un )?prompt(?:ul)?\s*(?:pentru|cu)?\s*:?\s*", "", c, flags=re.I)[:400]]},
    {"id": "linkuri", "nume": "Verificatorul de linkuri", "nivel": "AI", "tip": "local",
     "ce": "verifică dacă linkurile clipurilor se deschid (GitHub Releases, gofile, site) înainte să le trimiți cuiva",
     "cuvinte": r"verific\w*.{0,20}link|linkuri(?:le)?|se deschide|/releases/|gofile\.io",
     "cmd": lambda c: [PY, str(AICI / "verifica_linkuri.py")] + (
         ["--zile=-1", "--"] + re.findall(r"https://[^\s<>\"']+", c)[:5] if re.search(r"https://", c) else ["--zile", "14"])},
    {"id": "paznic", "nume": "Paznicul (depozite și skill-uri străine)", "nivel": "AI", "tip": "workflow", "fisier": "paznic.yml",
     "ce": "citește un depozit GitHub străin fără să ruleze nimic din el și spune dacă e sigur (✅ / ⚠️ / 🛑)",
     "cuvinte": r"github\.com/[\w.-]+/[\w.-]+|verific\w*:?\s+(?:skill\w*\s+)?[\w.-]+/[\w.-]+|depozit|repo\b|e sigur|skill nou|plugin",
     "param": lambda c: {"depozite": " ".join(dict.fromkeys(
         m.rstrip("/.") for m in re.findall(r"(?:github\.com/)?\b([\w.-]+/[\w.-]+)", c)
         if not m.startswith(("http", "www")) and "." not in m.split("/")[0][:1]))[:300]}},
    {"id": "descoperiri", "nume": "Descoperiri GitHub", "nivel": "AI", "tip": "workflow", "fisier": "descoperiri.yml",
     "ce": "se uită pe GitHub în locul tău (oameni urmăriți, stele, Explore) și scrie o dare de seamă în română",
     "cuvinte": r"descoperir|noutat\w* (?:pe|de pe) github|ce e nou pe github",
     "param": lambda c: {"zile": (re.search(r"(\d{1,2})\s*zile", c).group(1) if re.search(r"(\d{1,2})\s*zile", c) else "7")}},
    {"id": "canal_site", "nume": "Site-ul canalului", "nivel": "AI", "tip": "workflow", "fisier": "canal-site.yml",
     "ce": "actualizează pagina canalului Sounds and Dreamscapes cu clipurile și comentariile noi",
     "cuvinte": r"site(?:ul)? (?:canal|de prezentare al canalului)|pagina canalului|actualizeaz\w* site",
     "param": lambda c: {}},
    {"id": "youtube", "nume": "Robotul YouTube (condusul canalului)", "nivel": "AI", "tip": "workflow",
     "fisier": "robot-youtube.yml",
     "ce": "verifică titluri, descrieri, miniaturi și clipurile pe lista SEO și pe regulile canalului; calendarul de "
           "publicare, idei noi, comentarii fără răspuns (ciorne), fișa algoritmului; nu publică singur",
     "cuvinte": r"robot(?:ul)? youtube|audit\w*(?: (?:al|pe|la))? (?:canal\w*|youtube)|\bseo\b|reten[tț]i\w* (?:pe )?youtube|algoritm\w* youtube|scor(?:ul)? titlu|verific\w* (?:titl|descrier|miniatur|canal)|"
                r"calendar(?:ul)? de publicare|c[aâ]nd s[aă] public|ora (?:bun[aă] )?de publicare|program(?:ul)? de publicare|"
                r"comentari\w* (?:f[aă]r[aă] r[aă]spuns|noi)|idei de teme|canal(?:ul)?(?: meu)? (?:de )?youtube|monetiz",
     "param": lambda c: {"comanda": comanda_youtube(c)}},
    {"id": "aprobare", "nume": "Publicarea pe YouTube", "nivel": "OI", "tip": "oi",
     "ce": "urcarea pe YouTube se face doar după ce te uiți tu: Cadru Studio › Videoclipuri › De aprobat › ✅ Aprob",
     "cuvinte": r"\b(?:public[aă]|urc[aă]|posteaz[aă]|upload)\b|\bpe youtube\b",
     "link": SITE + "#videoclipuri"},
    {"id": "planora", "nume": "Planora 3D (case 2D + 3D)", "nivel": "GenAI", "tip": "pagina",
     "ce": "desenezi casa, mobila, instalațiile (curent, apă, internet), casa inteligentă, poze 3D și filmări pentru Shorts",
     "cuvinte": r"planora|cas[aăe]\b|apartament|camer|mobil[aă]|buc[aă]t[aă]ri|baie|plan 3d|instala[tț]ii|cas[aă] inteligent",
     "link": SITE + "randare-3d/"},
    {"id": "glas", "nume": "Glas Studio (voce)", "nivel": "GenAI", "tip": "pagina",
     "ce": "citește textul cu voce în română (și alte limbi), fără cheie; voce pentru Shorts și Planora",
     "cuvinte": r"\bvoce|cite[sș]te|narare|nara[tț]i|dublaj|text în voce|text in voce|tts",
     "link": SITE + "voce/"},
    {"id": "cadru", "nume": "Cadru Studio (montaj)", "nivel": "GenAI", "tip": "pagina",
     "ce": "montaj, scenarii, subtitrări, teme, Video AI 4K, import din link, clipurile tale",
     "cuvinte": r"montaj|subtitr|scenari|editeaz[aă] clipul|taie clipul",
     "link": SITE},
    {"id": "kitty", "nume": "Kitty (AI Personal)", "nivel": "GenAI", "tip": "kitty",
     "ce": "email (doar ciorne), calendar, mementouri, vremea, curs valutar, rute, vacanțe, memorie, documente, "
           "prezentări, quiz, site-uri mici, cod QR, idei și analiză YouTube",
     "cuvinte": r"email|e-mail|mail|calendar|memento|aminte[sș]te|vreme|curs valutar|valut|rut[aă]|drum|vacan[tț]|"
                r"concediu|prezentare|document|quiz|cod qr|\bqr\b|idei de video|concuren[tț]|comentarii",
     "kitty": "Spune-i lui Kitty exact cererea asta; ea are uneltele (gmail_ciorna, calendar_adauga, seteaza_memento, "
              "vremea, curs_valutar, ruta, planifica_vacanta, creeaza_prezentare, creeaza_document, cod_qr, idei_video…)."},
]
DEP = {d["id"]: d for d in DEPARTAMENTE}


def comanda_youtube(c):
    """Din cererea liberă, comanda pentru Robotul YouTube (vezi tools/robot_youtube.py, comanda_din_issue)."""
    t = fara_diacritice(c)
    m = re.search(r"titl\w*\s*[:„\"«]\s*(.+?)[”\"»]?\s*$", c or "")
    if m:
        return ("titlu " + m.group(1).strip())[:200]
    for cuv, cmd in [(r"comentari", "comentarii"), (r"calendar|c[aâ]nd s[aă] public|ora .*publicare|program", "calendar"),
                     (r"\bidei", "idei"), (r"lecti|ce a invatat|ce stie", "lecții"), (r"unelt", "unelte")]:
        if re.search(cuv, t):
            return cmd
    return "audit"
INTERZIS = re.compile(r"\b(christmas|xmas|santa|halloween|easter|cr[aă]ciun|anul nou|pa[sș]te|revelion|valentine)\b", re.I)
PLATA = re.compile(r"\b(pl[aă]t\w*|abonament\w*|cump[aă]r\w*|premium|cu bani|card(?:ul)? bancar)\b", re.I)
STERGE = re.compile(r"\b([sș]terge\w*|elimin[aă] tot|delete)\b", re.I)


# ----------------------------------------------------------------------------------------------------
# 3. Planificatorul: împarte cererea în pași
DESPARTITORI = re.compile(r"\s*(?:\n+|;|\s+(?:apoi|dup[aă] aceea|dup[aă] care|iar la urm[aă]|și apoi|si apoi|"
                          r"și după|si dupa)\s+)\s*", re.I)


CONECTORI = re.compile(r"^\s*(?:\d{1,2}[.)]\s+)?(?:(?:apoi|dup[aă] aceea|dup[aă] care|iar|și|si|la urm[aă])\s+)?", re.I)


def imparte(cerere):
    bucati = [CONECTORI.sub("", b).strip(" ,.-") for b in DESPARTITORI.split(cerere or "") if b and b.strip(" ,.-")]
    return [b for b in bucati if len(b) >= 3][:MAX_PASI] or ([cerere.strip()] if cerere.strip() else [])


ORDINE_PRIORITATE = ["aprobare", "fabrica", "linkuri", "paznic", "descoperiri", "canal_site", "fotograf",
                     "robot_foto", "prompt", "planora", "glas", "youtube", "kitty", "cadru", "dispecer"]


def clasifica(bucata):
    """Primul departament din ORDINE_PRIORITATE ale cărui cuvinte apar în bucată (cel mai specific câștigă)."""
    t = fara_diacritice(bucata)
    for i in ORDINE_PRIORITATE:
        if re.search(fara_diacritice(DEP[i]["cuvinte"]), t, re.I):
            return i
    return None


def clasifica_gemini(bucata):
    """Doar pentru o bucată pe care regulile nu o înțeleg; cheia Gemini e gratuită. Fără cheie: None."""
    cheie = os.environ.get("GEMINI_API_KEY") or os.environ.get("GEMENI_API_KEY")
    if not cheie:
        return None
    try:
        from google import genai
    except ImportError:
        return None
    lista = "\n".join(f"- {d['id']}: {d['ce']}" for d in DEPARTAMENTE if d["id"] != "aprobare")
    intrebare = (f"Cererea unui creator de video, în română: «{bucata[:400]}».\nDepartamente:\n{lista}\n"
                 "Răspunde DOAR cu id-ul departamentului care se potrivește cel mai bine, sau «niciunul».")
    for model in ("gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash"):
        try:
            r = genai.Client(api_key=cheie).models.generate_content(model=model, contents=intrebare)
            raspuns = (r.text or "").strip().strip("`*. ").lower()
            return raspuns if raspuns in DEP and raspuns != "aprobare" else None
        except Exception as e:                       # cota gratuită plină sau model mutat: încercăm următorul
            print("   Gemini", model, "nu a răspuns:", str(e)[:120], file=sys.stderr)
    return None


def planifica(cerere, fara_ai=False):
    """Întoarce (pasi, opriri). Fiecare pas: {"bucata", "dep", "param"/"cmd"}. Opririle sunt regulile lui Igor."""
    opriri = []
    if INTERZIS.search(cerere):
        opriri.append("Fără material de sărbători (regula ta). Alege o temă de natură, de exemplu un lac de munte la apus.")
    if PLATA.search(cerere):
        opriri.append("Ceva cu plată: nu pornesc nimic cu bani. Folosesc doar variantele gratuite; dacă vrei totuși, decizi tu.")
    if STERGE.search(cerere):
        opriri.append("Ștergerile le aprobi tu, una câte una (nu le face asistentul singur).")
    if opriri:
        return [], opriri
    pasi, tema_anterioara = [], ""
    for b in imparte(cerere):
        d = clasifica(b) or (None if fara_ai else clasifica_gemini(b))
        if not d:
            pasi.append({"bucata": b, "dep": None})
            continue
        dep = DEP[d]
        p = {"bucata": b, "dep": d}
        if d == "dispecer" and tema_anterioara and fara_diacritice(tema_anterioara) not in fara_diacritice(b):
            b = p["bucata"] = f"{b} (tema: {tema_anterioara})"    # „apoi un Short cu ele” păstrează tema pașilor de dinainte
        if dep["tip"] == "workflow":
            p["param"] = dep["param"](b)
            tema_anterioara = p["param"].get("tema") or tema_anterioara
        elif dep["tip"] == "local":
            p["cmd"] = dep["cmd"](b)
        pasi.append(p)
    # Paznicul fără niciun autor/depozit în text nu are ce verifica: îl spunem, nu-l pornim gol
    for p in pasi:
        if p["dep"] == "linkuri" and "https://" not in p["bucata"] and not re.search(r"toate|videos|toat[ae] linkuri", fara_diacritice(p["bucata"])):
            p["lipsa"] = "Lipește linkul (care începe cu https://). Pentru toate clipurile din ultimele 14 zile scrie „verifică toate linkurile”."
        if p["dep"] == "paznic" and not p["param"].get("depozite"):
            p["lipsa"] = "Scrie depozitul ca autor/nume (de exemplu microsoft/markitdown) sau lipește linkul lui."
    return pasi, []


# ----------------------------------------------------------------------------------------------------
# Execuția: pornește roboții (doar cu --porneste) și rulează uneltele locale
def porneste_workflow(fisier, param, simulare=False):
    cmd = ["gh", "workflow", "run", fisier, "--repo", REPO]
    for k, v in param.items():
        if v not in (None, ""):
            cmd += ["-f", f"{k}={v}"]
    if simulare:
        return True, "(simulare) " + " ".join(cmd[:4])
    inceput = time.time()
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, f"nu am putut porni: {e}"
    if r.returncode != 0:
        return False, (r.stderr or r.stdout).strip()[:300]
    return True, "pornit: " + (link_rulare(fisier, inceput, r.stdout + r.stderr) or
                               f"https://github.com/{REPO}/actions/workflows/{fisier}")


def link_rulare(fisier, inceput, iesire="", asteapta=20):
    """Linkul direct la rularea abia pornită (ca Igor să vadă exact robotul lui, nu lista tuturor)."""
    m = re.search(r"https://github\.com/\S+/actions/runs/\d+", iesire or "")
    if m:
        return m.group(0)
    prag = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(inceput - 5))
    for _ in range(max(1, asteapta // 4)):
        time.sleep(4)
        try:
            r = subprocess.run(["gh", "api", f"repos/{REPO}/actions/workflows/{fisier}/runs?event=workflow_dispatch&per_page=5",
                                "--jq", f'[.workflow_runs[] | select(.created_at >= "{prag}") | .html_url] | first // ""'],
                               capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            continue
        url = r.stdout.strip()
        if r.returncode == 0 and url.startswith("https://"):
            return url
    return ""


def ruleaza_local(cmd, timp=240):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timp, cwd=RADACINA)
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, f"nu a mers: {e}"
    text = (r.stdout or "") + (("\n" + r.stderr) if r.returncode and r.stderr else "")
    return r.returncode == 0, text.strip()[-3000:]


def executa(pasi, porneste=False, simulare=False):
    for p in pasi:
        dep = DEP.get(p["dep"]) if p["dep"] else None
        if not dep:
            p["stare"], p["detalii"] = "❓", ("Nu am înțeles la ce departament merge. Răspunde cu acest pas scris mai concret, de ex. "
                                             "„Generează 8 poze cu…”, „Short cu…”, „Verifică autor/depozit”.")
        elif p.get("lipsa"):
            p["stare"], p["detalii"] = "✋", p["lipsa"]
        elif dep["tip"] == "workflow":
            if porneste or simulare:
                ok, det = porneste_workflow(dep["fisier"], p["param"], simulare=simulare)
                p["stare"], p["detalii"] = ("🚀" if ok else "⚠️"), det
            else:
                p["stare"], p["detalii"] = "📝", "doar planul (rulează cu --porneste ca să plece robotul)"
        elif dep["tip"] == "local":
            ok, det = ruleaza_local(p["cmd"])
            p["stare"], p["detalii"] = ("✅" if ok else "⚠️"), det
        elif dep["tip"] == "pagina":
            p["stare"], p["detalii"] = "👉", f"Deschide {dep['link']}"
        elif dep["tip"] == "kitty":
            p["stare"], p["detalii"] = "🐱", dep["kitty"]
        elif dep["tip"] == "oi":
            p["stare"], p["detalii"] = "🧑", f"Aprobi tu: {dep['link']} (✅ Aprob urcă pe YouTube, ↻ Refă îl face din nou)"
    return pasi


# ----------------------------------------------------------------------------------------------------
# 4. Bucla de îmbunătățire: se uită la istoric și PROPUNE (nu schimbă nimic singură)
def invata(istoric_dispecer=None, rulari=None, videos=None):
    """istoric_dispecer: fabrica/dispecer-istoric.json; rulari: [{"workflow", "concluzie"}] din GitHub Actions;
    videos: videos.json. Întoarce lista de propuneri, în română."""
    prop = []
    ist = istoric_dispecer or []
    if ist:
        pe_unealta = {}
        for c in ist[-50:]:
            for u in set(c.get("unelte") or []):
                tot, rau = pe_unealta.get(u, (0, 0))
                pe_unealta[u] = (tot + 1, rau + (0 if c.get("ok") else 1))
        for u, (tot, rau) in sorted(pe_unealta.items(), key=lambda x: -x[1][1]):
            if tot >= 3 and rau / tot >= 0.34:
                prop.append(f"Dispecerul: cererile cu „{u}” au ieșit pe jumătate în {rau} din {tot} cazuri. "
                            f"Propun un fir care să repare verificatorul sau reparatorul acelei etape.")
    if rulari:
        pe_wf = {}
        for r in rulari:
            tot, rau = pe_wf.get(r["workflow"], (0, 0))
            pe_wf[r["workflow"]] = (tot + 1, rau + (1 if r.get("concluzie") in ("failure", "timed_out") else 0))
        for wf, (tot, rau) in sorted(pe_wf.items(), key=lambda x: -x[1][1]):
            if tot >= 3 and rau / tot >= 0.3:
                prop.append(f"Robotul „{wf}” a căzut de {rau} ori din ultimele {tot} rulări. "
                            f"Propun să-l dăm agentului reparator-erori (cea mai mică reparație).")
    if videos:
        astept = [v.get("title", "?") for v in videos if v.get("stare") == "de_aprobat"]
        if len(astept) >= 3:
            prop.append(f"{len(astept)} clipuri așteaptă la „De aprobat” (de ex. „{astept[0][:60]}”). "
                        f"Uită-te la ele când ai 5 minute, ca fabrica să nu lucreze degeaba.")
    if not prop:
        prop.append("Nimic nu cade des în ultimele rulări. Nu propun schimbări acum.")
    return prop


def citeste_json(f, implicit):
    try:
        return json.loads(Path(f).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return implicit


def rulari_github(limita=100):
    """Ultimele rulări ale roboților (doar cu GH_TOKEN, în Actions). Fără token: listă goală."""
    if not (os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")):
        return []
    try:
        r = subprocess.run(["gh", "api", f"repos/{REPO}/actions/runs?per_page={limita}",
                            "--jq", "[.workflow_runs[] | {workflow: .name, concluzie: .conclusion}]"],
                           capture_output=True, text=True, timeout=60)
        return json.loads(r.stdout) if r.returncode == 0 and r.stdout.strip() else []
    except (OSError, subprocess.TimeoutExpired, ValueError) as e:
        print("   nu am putut citi rulările:", e, file=sys.stderr)
        return []


# ----------------------------------------------------------------------------------------------------
def raport(cerere, pasi, opriri):
    L = [f"## 🧠 Asistentul meu: {cerere[:200]}", ""]
    if opriri:
        L += ["### 🧑 M-am oprit la regulile tale", ""] + [f"- {o}" for o in opriri] + [""]
        return "\n".join(L)
    L += [f"🧭 **Planificatorul** a împărțit cererea în {len(pasi)} {'pas' if len(pasi) == 1 else 'pași'}:", ""]
    for i, p in enumerate(pasi, 1):
        dep = DEP.get(p["dep"]) if p["dep"] else None
        niv = NIVELURI[dep["nivel"]][0] + " " + dep["nivel"] if dep else "❓"
        L.append(f"**{i}. {p.get('stare', '')} {dep['nume'] if dep else 'Neînțeles'}** · {niv} · „{p['bucata'][:120]}”")
        if p.get("param"):
            L.append("   parametri: " + ", ".join(f"{k}={v}" for k, v in p["param"].items() if v not in (None, "")))
        det = p.get("detalii", "")
        if dep and dep["tip"] == "local" and det:
            L += ["", "```", det[-2500:], "```"]
        elif det:
            L.append("   " + det)
        L.append("")
    L += ["🔁 **Bucla de îmbunătățire**: fiecare robot pornit are verificatorul și reparatorul lui (de până la 3 ori). "
          "Ce iese ajunge la „De aprobat” sau într-un Release, iar tu (🧑 OI) decizi ce se publică.", ""]
    return "\n".join(L)


def catalog_md():
    L = ["# 🧠 Asistentul meu: toate uneltele, într-un singur loc", "",
         "Generat de `python3 tools/asistent.py --catalog-md agenti/asistent-catalog.md` (nu-l edita de mână).", ""]
    for niv, (ic, titlu, desc) in NIVELURI.items():
        L += [f"## {ic} {titlu}", "", desc, ""]
        deps = [d for d in DEPARTAMENTE if d["nivel"] == niv]
        if niv == "AGI":
            L += ["- **Planificatorul** (`tools/asistent.py`): împarte cererea după „apoi”, „;” sau rânduri noi (și liste 1. 2. 3. pe rânduri separate), "
                  "dă fiecare pas departamentului potrivit (reguli locale; cu cheia gratuită Gemini și cererile neclare).",
                  "- **Dispecerul** (`tools/dispecer.py`): planul pe etape pentru poze, muzică, Short, texte.", ""]
        if niv == "ASI":
            L += ["- **Verificator + Reparator** după fiecare etapă a Dispecerului și a fabricii (de până la 3 ori, apoi altă sursă).",
                  "- **Urechea ca omul** (`tools/urechea_om.py`): ascultă muzica și o repară în buclă.",
                  "- **Ochiul Gemini**: se uită la fiecare poză ca un om (mâini deformate, text, întuneric).",
                  "- **Asistentul `--invata`**: citește istoricul Dispecerului, rulările roboților și „De aprobat”, "
                  "apoi PROPUNE ce să reparăm. Nu schimbă nimic singur.", ""]
        if niv == "OI":
            L += ["- Tot ce e publicare, bani, ștergeri sau mesaje către oameni se oprește la Igor.", ""]
        for d in deps:
            cum = {"workflow": f"robotul `{d.get('fisier', '')}`", "local": "rulat pe loc", "pagina": f"[deschide]({d.get('link', '')})",
                   "kitty": "prin Kitty", "oi": f"[De aprobat]({d.get('link', '')})"}[d["tip"]]
            L.append(f"- **{d['nume']}** ({cum}): {d['ce']}.")
        L.append("")
    L += ["## Unelte pe fișierele tale (dintr-un fir Claude sau pe calculator)", "",
          "- `tools/cel_mai_bun_moment.py`: cel mai frumos moment dintr-un clip lung → Short.",
          "- `tools/apa_curge.py`: apa curge într-o poză nemișcată (cinemagraf), fără AI.",
          "- `tools/taie_taceri.py`: taie pauzele lungi din vorbire.",
          "- `tools/trei_formate.py`: 16:9, 9:16 și 1:1 din același clip.",
          "- `tools/lumini.py`, `tools/coloreaza.py`: lumini și culori pe poze reale.",
          "- `tools/separa_muzica.py`: voce, tobe, bas și restul (Demucs).",
          "- `tools/arhitect.py`: casa din dimensiuni → plan 3D (izometric, față, spate, etaje) + video de prezentare pentru clienți.", "",
          "## Cum îl folosești", "",
          "- Din telefon: issue cu titlul **„Asistent: …”** sau caseta **🧠 Asistentul meu** din Cadru Studio › Videoclipuri.",
          "- Mai mulți pași deodată: „Generează 8 poze verticale cu aurora boreală; apoi Short cu pian și vânt”.",
          "- Un pas neînțeles (❓) sau incomplet (✋): răspunzi în același issue cu un comentariu doar cu acei pași; îi reia doar pe ei.",
          "- Lângă fiecare robot pornit (🚀) e linkul direct la rularea lui.",
          "- Luni dimineața, singur: bucla de îmbunătățire scrie în issue-ul „🔁 Asistentul: ce propun”.",
          "- Kitty: spune-i aceeași cerere; pentru fabrică și poze ea îți dă titlul de issue „Asistent: …”.", ""]
    return "\n".join(L)


# ----------------------------------------------------------------------------------------------------
def verifica():
    erori = []

    def ok(cond, msg):
        if not cond:
            erori.append(msg)

    def dep_pentru(c):
        p, o = planifica(c, fara_ai=True)
        return [x["dep"] for x in p], o

    ok(dep_pentru("Generează 8 poze verticale cu aurora boreală /papercraft")[0] == ["robot_foto"], "poze generate")
    p, _ = planifica("Generează 8 poze verticale cu aurora boreală /papercraft", fara_ai=True)
    ok(p[0]["param"] == {"tema": "aurora boreală /papercraft", "n": "8", "vertical": "da", "stil": "/papercraft"},
       f"parametri robot foto: {p[0]['param']}")
    ok(dep_pentru("Caută poze reale 8K cu cascade")[0] == ["fotograf"], "fotograf")
    ok(tema("Caută poze reale 8K cu cascade") == "cascade", f"tema fotograf: {tema('Caută poze reale 8K cu cascade')}")
    p, _ = planifica("Caută clipuri reale 8K cu cascade", fara_ai=True)
    ok(p[0]["param"]["tip"] == "clipuri" and p[0]["param"]["calitate"] == "8k", f"fotograf parametri: {p[0]['param']}")
    ok(dep_pentru("Short cu o lagună tropicală, pian și valuri")[0] == ["dispecer"], "dispecer short")
    ok(dep_pentru("muzică de somn de 10 minute cu ploaie")[0] == ["dispecer"], "dispecer muzică")
    ok(dep_pentru("Fă un clip lung de 3 ore cu un lac de munte")[0] == ["fabrica"], "fabrica")
    ok(dep_pentru("Verifică: microsoft/markitdown")[0] == ["paznic"], "paznic")
    p, _ = planifica("verifică dacă e sigur https://github.com/microsoft/markitdown", fara_ai=True)
    ok(p[0]["param"]["depozite"] == "microsoft/markitdown", f"paznic depozit: {p[0]['param']}")
    p, _ = planifica("verifică un depozit nou", fara_ai=True)
    ok(p[0].get("lipsa"), "paznic fără depozit trebuie să ceară numele")
    ok(dep_pentru("Pune un memento mâine la 9 pentru dentist")[0] == ["kitty"], "kitty memento")
    ok(dep_pentru("Desenează o bucătărie în Planora")[0] == ["planora"], "planora")
    ok(dep_pentru("Publică pe YouTube ultimul Short")[0] == ["aprobare"], "publicarea la Igor")
    ok(dep_pentru("Fă un audit al canalului meu de YouTube")[0] == ["youtube"], "robotul youtube: audit")
    p, _ = planifica("Verifică titlul: Rain on a Cabin Window 🌧 Sleep Music • 3 Hours 4K", fara_ai=True)
    ok(p[0]["dep"] == "youtube" and p[0]["param"]["comanda"].startswith("titlu Rain on a Cabin"), f"titlu: {p[0]}")
    p, _ = planifica("Când să public clipurile săptămâna asta?", fara_ai=True)
    ok(p[0]["dep"] == "youtube" and p[0]["param"]["comanda"] == "calendar", f"calendar: {p[0]}")
    ok(comanda_youtube("arată-mi comentariile fără răspuns") == "comentarii", "comentarii")
    for fraza, dep in [("Publică pe canalul meu de YouTube clipul cu lacul", "aprobare"),
                       ("Urcă pe YouTube clipul și verifică titlul", "aprobare"),
                       ("Fă un clip lung de 3 ore cu un lac și verifică retenția", "fabrica"),
                       ("Fă un audit de securitate pentru Planora", "planora"),
                       ("Fă un audit al Planora 3D pe tabletă", "planora"),
                       ("Verifică miniatura și descrierea pentru canal", "youtube"),
                       ("Arată-mi comentariile fără răspuns", "youtube")]:
        ok(dep_pentru(fraza)[0][:1] == [dep], f"„{fraza}” trebuie la {dep}, nu la {dep_pentru(fraza)[0]}")
    ok(dep_pentru("Caută poze reale cu un curcan")[0] == ["fotograf"], "„curcan” nu e „urcă”")
    p, _ = planifica("Verifică dacă se deschide https://github.com/igorturcanu/cadru-studio/releases/tag/x", fara_ai=True)
    ok([x["dep"] for x in p] == ["linkuri"] and p[0]["cmd"][-1].endswith("/tag/x") and "--zile=-1" in p[0]["cmd"],
       f"linkul lui Igor merge la verificatorul de linkuri: {p}")
    ok(numar("Fă 20 de poze cu munți", 8) == 16 and tema("Generează 6 de poze cu munți") == "munți", "„20 de poze”")
    ok(tema("Fă un clip lung de 3 ore cu un lac de munte") == "lac de munte", f"tema fabrica: {tema('Fă un clip lung de 3 ore cu un lac de munte')}")
    p, _ = planifica("verifică linkul http://exemplu.ro", fara_ai=True)
    ok(p[0].get("lipsa"), "fără https:// cere linkul, nu verifică tot")
    ok(tema("Generează 4 poze /papercraft cu https://x.ro/a.jpg") == "/papercraft", "tema fără „cu” la final")
    ok(len(imparte("Short cu un vas de 1. clasa")) == 1, "cifra din frază nu taie cererea")
    ok(len(imparte("1. Short cu mare\n2. Generează 4 poze cu munți")) == 2, "lista 1. 2. pe rânduri")
    p, _ = planifica("prompt --lista", fara_ai=True)
    ok(p[0]["cmd"][-2] == "--", "textul promptului nu devine opțiune")
    ok(dep_pentru("prompt /godrays /lowangle misty pine forest")[0] == ["prompt"], "prompt din coduri")
    # Planificatorul: mai mulți pași
    d, _ = dep_pentru("Generează 6 poze cu un far pe stânci; apoi Short cu pian și valuri\nverifică microsoft/markitdown")
    ok(d == ["robot_foto", "dispecer", "paznic"], f"împărțirea în pași: {d}")
    p, _ = planifica("Generează 6 poze cu un far pe stânci; apoi Short cu pian și valuri", fara_ai=True)
    ok("far pe stânci" in p[1]["param"]["cerere"], f"tema trece la pasul următor: {p[1]['param']}")
    ok(len(imparte("; ".join(["Short cu mare"] * 10))) == MAX_PASI, "cel mult MAX_PASI pași")
    # Regulile lui Igor (OI)
    ok(dep_pentru("Short de Crăciun cu brad")[1], "sărbătorile se opresc")
    ok(dep_pentru("cumpără abonament premium la un generator")[1], "plata se oprește")
    ok(dep_pentru("șterge toate Release-urile vechi")[1], "ștergerea se oprește")
    # Execuția (simulare, fără internet și fără GitHub)
    p, _ = planifica("Generează 4 poze cu deșert la apus; apoi ceva fără sens xyz", fara_ai=True)
    executa(p, simulare=True)
    ok(p[0]["stare"] == "🚀" and "robot-foto.yml" in p[0]["detalii"], f"simulare robot: {p[0]}")
    ok(p[1]["stare"] == "❓", "pasul neînțeles e marcat")
    p, _ = planifica("prompt /godrays lac de munte", fara_ai=True)
    executa(p)
    ok(p[0]["stare"] == "✅" and "prompt" in p[0]["detalii"].lower() or "god" in p[0]["detalii"].lower(),
       f"prompt local: {p[0].get('detalii', '')[:200]}")
    r = raport("x", p, [])
    ok("Planificatorul" in r and "Bucla de îmbunătățire" in r, "raportul are nivelurile")
    # Bucla de îmbunătățire
    ist = [{"unelte": ["poze", "short"], "ok": False}] * 3 + [{"unelte": ["muzica"], "ok": True}] * 3
    pr = invata(ist, [{"workflow": "Fabrica", "concluzie": "failure"}] * 2 + [{"workflow": "Fabrica", "concluzie": "success"}],
                [{"title": "A", "stare": "de_aprobat"}] * 3)
    ok(any("„poze”" in x for x in pr) and any("Fabrica" in x for x in pr) and any("De aprobat" in x for x in pr),
       f"propuneri: {pr}")
    ok(not any("muzica" in x for x in pr), "nu propune pentru ce merge")
    ok(link_rulare("x.yml", time.time(), "Created … https://github.com/a/b/actions/runs/123\n") ==
       "https://github.com/a/b/actions/runs/123", "linkul direct din ieșirea lui gh")
    ok(invata() == ["Nimic nu cade des în ultimele rulări. Nu propun schimbări acum."], "fără istoric")
    # Catalogul acoperă fiecare departament și fiecare robot există
    cm = catalog_md()
    for d in DEPARTAMENTE:
        ok(d["nume"] in cm, f"catalogul fără {d['nume']}")
        if d["tip"] == "workflow":
            ok((RADACINA / ".github" / "workflows" / d["fisier"]).exists(), f"lipsește robotul {d['fisier']}")
    # Parametrii trimiși fiecărui robot trebuie să fie inputuri reale ale lui (altfel se strică în tăcere)
    for d in DEPARTAMENTE:
        if d["tip"] != "workflow":
            continue
        y = (RADACINA / ".github" / "workflows" / d["fisier"]).read_text(encoding="utf-8")
        m = re.search(r"workflow_dispatch:\s*\n((?:\s{4,}.*\n)*)", y)
        inputuri = set(re.findall(r"^\s{6}([a-z_]+):\s*$", m.group(1), re.M)) if m else None
        ok(inputuri is not None, f"{d['fisier']} nu se poate porni cu workflow_dispatch")
        exemplu = d["param"]("Generează 4 poze cu un lac github.com/a/b 7 zile")
        ok(set(exemplu) <= (inputuri or set()), f"{d['fisier']}: parametri necunoscuți {set(exemplu) - (inputuri or set())}")
    if erori:
        print("❌ Asistentul:", len(erori), "greșeli")
        for e in erori:
            print("  -", e)
        return 1
    print("✅ Asistentul: toate verificările au trecut")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cerere", nargs="?", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--porneste", action="store_true", help="pornește roboții de pe GitHub (cere GH_TOKEN)")
    ap.add_argument("--fara-ai", action="store_true", help="doar regulile locale, chiar dacă există cheie Gemini")
    ap.add_argument("--catalog", action="store_true")
    ap.add_argument("--catalog-md", default="")
    ap.add_argument("--invata", action="store_true", help="bucla de îmbunătățire: propuneri din istoric")
    ap.add_argument("--verifica", action="store_true")
    a = ap.parse_args()
    if a.verifica:
        return verifica()
    if a.catalog or a.catalog_md:
        text = catalog_md()
        if a.catalog_md:
            Path(a.catalog_md).write_text(text, encoding="utf-8")
            print("Scris:", a.catalog_md)
        else:
            print(text)
        return 0
    out = Path(a.out) if a.out else None
    if out:
        out.mkdir(parents=True, exist_ok=True)
    if not a.invata and re.match(r"\s*(?:ce propui|ce (?:sa|ar trebui sa) imbunatat|imbunatatiri\b|ce merge prost|bucla de)",
                                 fara_diacritice(a.cerere)):
        a.invata = True                                  # „Asistent: ce propui?” = bucla de îmbunătățire
    if a.invata:
        prop = invata(citeste_json(RADACINA / "fabrica" / "dispecer-istoric.json", []), rulari_github(),
                      citeste_json(RADACINA / "videos.json", []))
        text = "## 🔁 Bucla de îmbunătățire: ce propun\n\n" + "\n".join(f"- {x}" for x in prop) + \
               "\n\nNu schimb nimic singur: alegi tu ce facem (🧑 OI).\n"
        print(text)
        if out:
            (out / "raport.md").write_text(text, encoding="utf-8")
        return 0
    cerere = " ".join((a.cerere or "").replace("\r", "").split(" "))[:1500].strip()
    if not cerere:
        ap.error("scrie ce vrei, de ex.: \"Generează 8 poze cu un far; apoi Short cu pian și valuri\"")
    pasi, opriri = planifica(cerere, a.fara_ai)
    executa(pasi, porneste=a.porneste)
    text = raport(cerere, pasi, opriri)
    print(text)
    if out:
        (out / "raport.md").write_text(text, encoding="utf-8")
        (out / "plan.json").write_text(json.dumps({"cerere": cerere, "pasi": pasi, "opriri": opriri,
                                                   "data": time.strftime("%Y-%m-%d %H:%M")}, ensure_ascii=False, indent=1),
                                       encoding="utf-8")
    return 1 if any(p.get("stare") == "⚠️" for p in pasi) else 0


if __name__ == "__main__":
    sys.exit(main())
