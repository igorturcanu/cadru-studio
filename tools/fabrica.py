#!/usr/bin/env python3
"""
fabrica.py - Fabrica automată de clipuri relaxante de 3 ore pentru Sounds and Dreamscapes.

Face TOT, de la temă la fișierul gata de urcat, și verifică rezultatul:
  1. Planul (Gemini): tema, ce poze se caută, muzica, sunetul de natură, titlul, descrierea, etichetele.
  2. Pozele: Unsplash (gratuit, cu numele fotografilor) sau, fără cheie Unsplash, generate cu Gemini.
  3. Controlul pozelor (Gemini vede fiecare poză): fără oameni, fără text, fără sărbători, clare.
  4. Muzica: piese noi de pian cu Lyria (Gemini); dacă Lyria nu merge, compozitorul propriu
     (tools/compune_muzica.py, ~8 piese diferite de ~7 min). Controlul pieselor: durată, volum, fără tăceri,
     plus agentul Urechea (tools/urechea.py): note rare, vârf, stereo.
  5. Montajul (tools/make_video.py): treceri lente, sunetul de natură sub pian, butoanele canalului.
  6. Controlul final: durata, volumul (LUFS) la început/mijloc/sfârșit, cadre negre, mărimea.
  7. Livrabile: video.mp4, previzualizare.mp4 (2 min), poze.jpg (toate pozele), miniatura.jpg,
     texte.txt (titlu, descriere, etichete), raport.md (ce s-a pus și ce s-a verificat), rezultat.json.

  export GEMINI_API_KEY=...          (obligatoriu: plan, control, muzică)
  export UNSPLASH_ACCESS_KEY=...     (recomandat: poze reale, gratuite)
  python3 tools/fabrica.py --tema "lac de munte la răsărit" --out iesire
  python3 tools/fabrica.py --out iesire                      # alege singur tema următoare
  python3 tools/fabrica.py --tema "..." --schimbari "muzică mai lentă, fără ceață" --out iesire
  python3 tools/fabrica.py --muzica somn --out iesire        # muzică foarte lină pentru somn (auto: când titlul spune „sleep”)

Programul pe 60 de zile (program-fabrica.json): fără --tema, fabrica ia tema zilei din program.
  python3 tools/fabrica.py --format short --out iesire          # Shortul de azi: 58 s, 2160x3840 (4K vertical), 6 poze verticale
  python3 tools/fabrica.py --format short --zi 2026-12-20 --out iesire
  python3 tools/fabrica.py --out iesire                         # clipul de 3 ore: azi sau următoarea zi cu „3 ore”

Test fără chei și fără internet (poze și sunete false, 6 minute):
  python3 tools/fabrica.py --test --hours 0.1 --out /tmp/test_fabrica
"""
import argparse
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from argparse import Namespace
from datetime import datetime, timezone
from pathlib import Path

AICI = Path(__file__).resolve().parent
START = Path.cwd()
REPO = AICI.parent
sys.path.insert(0, str(AICI))

# modelele se încearcă pe rând: Google redenumește sau retrage modele vechi
# Doar modele noi: lista de la Google (cel mai nou primul) are întâietate, astea sunt doar rezerva.
TEXT_MODELE = [m for m in [os.environ.get("FABRICA_TEXT_MODEL"), "gemini-3.8-flash", "gemini-flash-latest"] if m]
IMAGE_MODELE = [m for m in [os.environ.get("FABRICA_IMAGE_MODEL"), "gemini-3.8-flash-image"] if m]
VECHI = 3.0                 # modelele Gemini mai vechi de 3.0 nu se folosesc
MODEL_BUN = {}


def _versiune(nume):
    m = re.search(r"gemini-(\d+(?:\.\d+)?)", nume)
    return float(m.group(1)) if m else 0.0


def descopera_modele(client):
    """Întreabă Google ce modele sunt acum (numele se schimbă des) și le pune pe cele noi primele."""
    if "lista" in MODEL_BUN:
        return
    MODEL_BUN["lista"] = True
    try:
        nume = [str(getattr(m, "name", "")).replace("models/", "") for m in client.models.list()]
    except Exception as e:
        log("   lista modelelor:", str(e)[:200])
        return
    log("   modele Gemini disponibile:", ", ".join(n for n in nume if "gemini" in n or "lyria" in n)[:900])
    rau = re.compile(r"image|tts|audio|live|embedding|vision|thinking|robotics|computer|exp-|lite|nano", re.I)
    text = sorted((n for n in nume if "flash" in n and not rau.search(n) and _versiune(n) >= VECHI), key=_versiune, reverse=True)
    imag = sorted((n for n in nume if "image" in n and "gemini" in n and _versiune(n) >= VECHI), key=_versiune, reverse=True)
    lyria = [n for n in nume if "lyria" in n and ("realtime" in n or "live" in n)]
    def pune(lista, gasite, env):
        alese = [m for m in [os.environ.get(env)] if m]
        toate = sorted(set(gasite) | {m for m in lista if m not in alese and _versiune(m)}, key=_versiune, reverse=True)
        rest = [m for m in lista if m not in alese and not _versiune(m)]      # ex. gemini-flash-latest
        lista[:] = alese + [m for m in toate if m not in alese] + rest
    pune(TEXT_MODELE, text, "FABRICA_TEXT_MODEL")
    pune(IMAGE_MODELE, imag, "FABRICA_IMAGE_MODEL")
    if lyria:
        MODEL_BUN["lyria"] = "models/" + lyria[0]
CANAL = "Sounds and Dreamscapes"
LOGO = AICI.parent / "media" / "logo-canal.png"   # logo-ul canalului (copac + notă muzicală)
# poze încețoșate, cu ceață sau spălăcite: nu le vrea Igor
CEATA = re.compile(r"\b(fog|foggy|mist|misty|haze|hazy|smog|overcast|gloomy|moody|dull)\b", re.I)
CTA = ("👍 If this music helps you relax, like the video and subscribe to Sounds and Dreamscapes — turn on the bell 🔔\n"
       "💬 Tell us where you are listening from.\n"
       "📤 Share it with someone who needs a calm moment today.")
INTERZIS = re.compile(r"\b(christmas|xmas|santa claus|halloween|easter|new year'?s?|valentine'?s?|thanksgiving|"
                      r"crăciun|craciun|anul nou|paște|paste|christmas tree|wreaths?|fireworks|jack-o)\b", re.I)
MAX_BYTES = 1_990_000_000           # sub limita de 2 GiB a unui fișier din GitHub Releases (peste ea: gofile)
# Regula lui Igor: 4K cu maxrate de cel puțin 8M, sau 1080p cu cel puțin 5M (și atunci fără „4K” în titlu)
CALITATE = {"4k": {"size": "3840x2160", "vertical": "2160x3840", "maxrate": "8M", "crf": "20", "min_px": 3840},
            "1080p": {"size": "1920x1080", "vertical": "1080x1920", "maxrate": "5M", "crf": "21", "min_px": 2400}}
TEME_IMPLICITE = [
    "lac de munte în ceață la răsărit", "pădure de bambus cu lumină blândă", "cascadă ascunsă în junglă",
    "câmp de lavandă la apus", "fiord liniștit cu apă turcoaz", "pârâu de munte printre pietre cu mușchi",
    "deșert cu dune aurii la apus", "lac cu nuferi în zori", "plajă pustie cu valuri mici",
    "vale alpină cu flori sălbatice", "pădure de mesteceni toamna", "insule tropicale văzute de sus",
    "râu lin printre dealuri verzi", "grădină japoneză cu iaz și pietre", "fântână de bambus într-o grădină zen",
    "grădină chinezească cu pavilion și lac în ceață", "cascadă sub lună cu fântână de marmură", "ghețar albastru și munți",
    "lac de cratere cu apă smarald", "pădure tropicală după ploaie", "câmpuri de orez în terase",
]


# ----------------------------------------------------------------------------
def log(*a):
    print(*a, flush=True)


def run(cmd, **kw):
    log("+", " ".join(str(c) for c in cmd)[:240])
    return subprocess.run([str(c) for c in cmd], check=True, **kw)


def probe(path, entry="format=duration"):
    return subprocess.run(["ffprobe", "-v", "error", "-show_entries", entry, "-of", "default=nw=1:nk=1", str(path)],
                          check=True, capture_output=True, text=True).stdout.strip()


def durata(path):
    return float(probe(path))


def gemini():
    from google import genai
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("Lipsește GEMINI_API_KEY.")
    return genai.Client(api_key=key)


def cere_json(client, prompt, parts=None, incercari=3, opreste_la_cota=False):
    from google.genai import types
    cfg = types.GenerateContentConfig(response_mime_type="application/json", temperature=0.8)
    ultima = None
    descopera_modele(client)
    modele = [MODEL_BUN["text"]] if "text" in MODEL_BUN else TEXT_MODELE[:8]
    for model in modele:
        for i in range(incercari):
            try:
                r = client.models.generate_content(model=model, contents=(parts or []) + [prompt], config=cfg)
                MODEL_BUN["text"] = model
                return json.loads(r.text)
            except Exception as e:      # limită de cereri, JSON stricat, model inexistent
                ultima = e
                log(f"   Gemini ({model}): {str(e)[:300]}")
                if re.search(r"404|not found|NOT_FOUND|not supported|API key|PERMISSION|401|403", str(e)):
                    break               # alt model, nu altă încercare
                if opreste_la_cota and re.search(r"429|RESOURCE_EXHAUSTED", str(e)):
                    raise RuntimeError(f"Gemini: cota gratuită e plină ({model})") from e
                time.sleep(4 * (i + 1))
    raise RuntimeError(f"Gemini nu a răspuns (modele încercate: {', '.join(modele)}). Ultima eroare: {ultima}")


def http_json(url, headers=None):
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


def descarca(url, dest, headers=None):
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f)


# ----------------------------------------------------------------------------
# 1. Tema și planul
# ----------------------------------------------------------------------------
PROGRAM = REPO / "program-fabrica.json"


def zi_azi():
    """Data de azi la Igor (Olanda), ca AAAA-LL-ZZ."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Amsterdam")).strftime("%Y-%m-%d")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def rand_program(zi, lung):
    """Rândul din programul pe 60 de zile (program-fabrica.json).
    Short: rândul zilei. Clip de 3 ore: rândul zilei, dacă are „3 ore”, altfel următoarea zi cu clip de 3 ore."""
    try:
        rows = sorted(json.loads(PROGRAM.read_text())["rows"], key=lambda r: r.get("zi", ""))
    except Exception:
        return None
    if lung:
        return next((r for r in rows if r.get("zi", "") >= zi and "3 ore" in str(r.get("format", ""))), None)
    return next((r for r in rows if r.get("zi") == zi), None)


def alege_tema(istoric):
    folosite = {str(x.get("tema", "")).lower() for x in istoric}
    teme_fisier = REPO / "tools" / "fabrica_teme.txt"
    teme = TEME_IMPLICITE
    if teme_fisier.exists():
        teme = [t.strip() for t in teme_fisier.read_text().splitlines() if t.strip() and not t.startswith("#")] or teme
    libere = [t for t in teme if t.lower() not in folosite]
    return (libere or teme)[0] if libere else random.choice(teme)


# ----------------------------------------------------------------------------
# Agenții (agenti/*.md): rolurile scrise în română, cu regulile lor.
# Fabrica ia secțiunea „Reguli pentru fabrică” din fiecare; Igor le poate edita fără cod.
# ----------------------------------------------------------------------------
AGENTI = REPO / "agenti"


def rol(nume):
    """Titlul rolului și regulile lui pentru fabrică (gol dacă fișierul lipsește)."""
    try:
        text = (AGENTI / f"{nume}.md").read_text()
    except OSError:
        return ""
    titlu = re.search(r"^# (.+)$", text, re.M)
    reguli = re.search(r"^## Reguli pentru fabrică\s*\n(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not reguli:
        return ""
    return f"{titlu.group(1).strip() if titlu else nume}:\n{reguli.group(1).strip()}"


def reteta_text():
    """Rețeta de stil învățată din clipurile care au mers (tools/reteta_stil.py), pe scurt, pentru Short."""
    try:
        sys.path.insert(0, str(REPO / "tools"))
        import reteta_stil
        r = reteta_stil.incarca()
    except Exception as e:
        log(f"   rețeta de stil nu s-a putut citi ({type(e).__name__}): merg fără ea")
        return ""
    if not r:
        return ""
    g = r["reguli"]
    rand = [f"hook de {g['hook_secunde']} s ({g['hook_cum'] or 'o întrebare sau o promisiune clară'})",
            f"text {g['text_animatie']}, {g['text_pozitie']}, câte {g['cuvinte_pe_ecran']} cuvinte"]
    rand += g["structura"][:4] + g["observatii"][:4]
    return ("Rețeta de stil (din clipurile care au mers; folosește doar ritmul și ideea, nu copia nimic):\n- "
            + "\n- ".join(rand))


def reguli_agenti(short=False):
    roluri = ["muzica-relaxanta", "optimizare-youtube", "prompturi-imagini"] + (["editor-shorts"] if short else [])
    reteta = reteta_text() if short else ""
    bucati = [r for r in (rol(n) for n in roluri) if r] + ([reteta] if reteta else [])
    return ("Echipa ta are aceste roluri; respectă regulile fiecăruia:\n\n" + "\n\n".join(bucati)) if bucati else ""


def parerea_controlorului(client, texte, durata_ore=None, rezolutie=None):
    """A doua părere (agenti/controlor.md) despre titlu, descriere și etichete. Nu oprește fabrica."""
    reguli = rol("controlor")
    if not client or not reguli:
        return ["## Controlorul (a doua părere)", "", "Nu s-a cerut (test sau fără agenti/controlor.md).", ""]
    fapte = []
    if durata_ore is not None:
        fapte.append(f"durata reală: {durata_ore:.2f} ore")
    if rezolutie:
        fapte.append(f"rezoluția reală: {rezolutie}")
    prompt = (f"Ești {reguli}\n\nFapte măsurate de fabrică: {', '.join(fapte) or '-'}.\n\n"
              f"Textele de verificat:\n{texte[:6000]}\n\n"
              'Răspunde DOAR cu JSON: {"verdict": "GATA" sau "MAI E DE LUCRU", '
              '"probleme": ["în română: ce, unde, cum se repară"], "bune": ["1-3 lucruri bune"]}')
    try:
        p = cere_json(client, prompt, incercari=2)
    except Exception as e:
        return ["## Controlorul (a doua părere)", "", f"Nu a răspuns ({str(e)[:200]}).", ""]
    verdict = "GATA" if str(p.get("verdict", "")).strip().upper() == "GATA" else "MAI E DE LUCRU"
    r = ["## Controlorul (a doua părere)", "", f"**Verdict:** {verdict}", ""]
    r += [f"- ⚠️ {x}" for x in p.get("probleme", []) if str(x).strip()]
    r += [f"- 👍 {x}" for x in p.get("bune", []) if str(x).strip()]
    return r + ["", "_E doar o a doua părere, după agenti/controlor.md; nu oprește fabrica._", ""]


def fa_planul(client, tema, schimbari, deja, program=None, short=False):
    din_program = ""
    if program:
        din_program = (f"Din programul lui Igor pe 60 de zile, ziua {program.get('zi')} ({program.get('ziua')}): "
                       f"titlul propus „{program.get('titlu', '')}”; pozele: {program.get('imagini', '')} "
                       f"Culorile: {program.get('culori', '')}. Etichetele propuse: {program.get('etichete', '')}. "
                       "Pornește de la ele (le poți face mai bune). Pozele rămân clare și colorate chiar dacă tema pomenește ceața.")
    if short:
        ce_fel = f"un YouTube Short de 58 de secunde, vertical 9:16, cu 6 poze de natură, treceri lente și pian original liniștit"
        regula_titlu = "titlu în engleză, sub 70 de caractere, cu un emoji potrivit, se termină cu #shorts"
        nr_poze, unghi = 10, "poze VERTICALE (portret), variate (unghi, oră, detaliu)"
    else:
        ce_fel = "un clip de 3 ore cu poze de natură 4K, treceri lente și pian original liniștit"
        regula_titlu = "titlu în engleză, sub 70 de caractere, începe cu expresia căutată (ex. Relaxing Piano), se termină cu • 3 Hours"
        nr_poze, unghi = 22, "variate (unghi, oră, detaliu)"
    prompt = f"""Ești regizorul canalului YouTube „{CANAL}”. Acum faci {ce_fel}.
Tema clipului (în română): {tema}
{din_program}
{('Schimbări cerute de Igor față de varianta trecută: ' + schimbari) if schimbari else ''}
Clipuri deja făcute (nu repeta titlurile): {deja}

{reguli_agenti(short)}

Reguli: doar natură, culori vii, liniștit; poze CLARE și luminoase, cu aer limpede: FĂRĂ ceață, abur, pâclă, cer gri înnorat sau culori spălăcite (nu folosi cuvintele fog, mist, misty, haze în căutări); fără oameni, fără animale mari în prim-plan, fără text; scene cu ADÂNCIME (prim-plan, plan mijlociu, fundal), ca omul să simtă că e în mijlocul peisajului; în fiecare scenă ține mici viețuitoare naturale, vii și clare (albine pe flori, fluturi, păsări în depărtare, pești sau valuri pe apă, libelule) unde se potrivește; dacă tema e despre ceață sau burniță, poza rămâne totuși CLARĂ și LUMINOASĂ (ceața doar ca nori joși, văzuți de departe, nu peste prim-plan); FĂRĂ sărbători
(Crăciun, Anul Nou, Halloween, Paște etc.); fără promisiuni medicale (nu „vindecă”, „tratează”); nimic inventat.
Titlul și descrierea folosesc psihologie de marketing ETICĂ: întâi expresia căutată și beneficiul real pentru om (somn, lectură, concentrare),
apoi un detaliu concret și adevărat (locul, sunetul, durata); curiozitate doar ce se vede și se aude în clip. INTERZIS: urgență sau raritate falsă
(„doar azi”, „ultima șansă”), cifre sau recenzii inventate, frică, „nimeni nu știe”, clickbait pe care clipul nu-l respectă.

Răspunde DOAR cu JSON:
{{
 "tema_en": "tema în engleză, 3-6 cuvinte",
 "slug": "2-4 cuvinte în engleză cu cratimă, ex. misty-mountain-lake",
 "cautari": ["8 căutări scurte în engleză pentru Unsplash, toate pe aceeași temă, {unghi}"],
 "prompturi_poze": ["{nr_poze} descrieri în engleză pentru poze generate, fiecare alt moment/unghi al temei, cu adâncime (foreground, middle ground, background) și un mic detaliu viu (ex. bees over flowers, butterflies, birds, ripples on water), fără oameni și fără text"],
 "muzica": "prompt în engleză pentru Lyria: slow solo piano ..., fără tobe, fără voce",
 "bpm": 60,
 "sunet": "unul din: valuri, lac, parau, ploaie, furtuna, pasari, vant, greieri, foc, cascada, none (sunetul de natură care se potrivește cu ce se VEDE: valuri la mare/plajă, parau în pădure cu apă, foc la cabană, greieri noaptea)",
 "se_vede": "o propoziție în română: ce se vede",
 "titlu": "{regula_titlu}",
 "titlu_ro": "traducerea titlului în română",
 "titluri_rezerva": ["2 titluri de rezervă"],
 "descriere_inceput": "2 rânduri în engleză: expresia căutată și ce primește omul (somn, lectură, concentrare)",
 "descriere_ro": "traducerea în română a celor 2 rânduri",
 "pentru_ce": ["4 scurte în engleză: falling asleep, reading and studying, ..."],
 "hashtaguri": ["#relaxingmusic", "#...", "#..."],
 "etichete": ["20-28 etichete în engleză, de la exacte la largi, include «Sounds and Dreamscapes»"]
}}"""
    for _ in range(3):                  # dacă scapă un cuvânt de sărbătoare, cere alt plan
        plan = cere_json(client, prompt)
        gasit = INTERZIS.search(json.dumps(plan, ensure_ascii=False))
        if not gasit:
            break
        log(f"   planul are „{gasit.group(0)}”, cer altul")
        prompt += f"\nNU folosi cuvântul „{gasit.group(0)}” și nimic legat de sărbători."
    else:
        raise RuntimeError(f"Planul tot conține o temă de sărbători („{gasit.group(0)}”); schimbă tema.")
    plan["sunet"] = sunet_potrivit(plan)
    plan["bpm"] = int(plan.get("bpm") or 60)
    return plan


# ----------------------------------------------------------------------------
# 2-3. Pozele și controlul lor
# ----------------------------------------------------------------------------
def poze_fotograf(plan, dest, n, vertical=False, calitate="4k", clipuri=True, mareste_clipuri=False):
    """Agentul Fotograf (tools/fotograf.py): poze și clipuri video din Pexels, Unsplash, Pixabay, Wikimedia, Openverse,
    la rezoluția cerută, fără ce s-a folosit în alte videouri și fără dubluri. Clipurile vin doar cu cheie Pexels/Pixabay."""
    import fotograf
    are_clipuri = clipuri and (os.environ.get("PEXELS_API_KEY") or os.environ.get("PIXABAY_API_KEY"))
    surse = ["pexels", "unsplash", "pixabay"]          # cele mai bune pentru peisaje; Wikimedia/Openverse ca rezervă
    rez = fotograf.aduna(plan["cautari"], dest, n + 16, tip="ambele" if are_clipuri else "poze",
                         calitate=calitate, orientare="portrait" if vertical else "landscape", surse=surse,
                         mareste_clipuri=mareste_clipuri and are_clipuri, mareste_acum=False)
    if len(rez) < n:
        log(f"   Fotograful are {len(rez)}; caut și în Wikimedia și Openverse")
        rez += fotograf.aduna(plan["cautari"][:4], dest, n + 16 - len(rez), tip="poze", calitate=calitate,
                              orientare="portrait" if vertical else "landscape", surse=["wikimedia", "openverse"])
    return [{"fisier": Path(r["fisier"]), "credit": r["credit"], "id": r["id"], "tip": r["tip"],
             "amprenta": r.get("amprenta"), "mareste": r.get("mareste", False)} for r in rez]


def mareste_alese(bune):
    """Clipurile 1080p primite cu --mareste-clipuri se măresc la 4K abia după control, doar cele alese
    (tools/mareste_4k.py, ffmpeg, gratuit). Un clip care nu se poate mări iese din listă."""
    import fotograf
    rez = []
    for p in bune:
        if p.get("mareste"):
            log(f"   Măresc la 4K: {p['fisier'].name}")
            f4 = fotograf.mareste_clip(p["fisier"])
            if not f4:
                continue
            p = dict(p, fisier=Path(f4), mareste=False)
        rez.append(p)
    return rez


def poze_gemini(client, plan, dest, n, vertical=False):
    from google.genai import types
    import base64
    descopera_modele(client)
    model = MODEL_BUN.get("imagine", IMAGE_MODELE[0])
    stil = ("photorealistic, ultra detailed, vivid saturated natural colors, crisp and sharp, clear air, bright light, "
            "no fog, no mist, no haze, serene, immersive depth with foreground, middle ground and background, "
            "tiny natural life such as bees, butterflies, birds or ripples on water, no people, no text, no watermark, "
            + ("9:16 vertical portrait" if vertical else "16:9 landscape"))
    poze = []
    for i, pr in enumerate(plan["prompturi_poze"][: n + 4]):
        f = dest / f"g_{i:02d}.png"
        try:
            cfg = types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"],
                                              image_config=types.ImageConfig(aspect_ratio="9:16" if vertical else "16:9"))
            r = client.models.generate_content(model=model, contents=f"{pr}. {stil}", config=cfg)
            for part in r.candidates[0].content.parts:
                if getattr(part, "inline_data", None) and part.inline_data.data:
                    d = part.inline_data.data
                    f.write_bytes(base64.b64decode(d) if isinstance(d, str) else d)
                    poze.append({"fisier": f, "credit": None})
                    break
        except Exception as e:
            log("   imagine:", e)
            alt = [m for m in IMAGE_MODELE if m != model]
            if i == 0 and alt and re.search(r"404|not found|NOT_FOUND|not supported", str(e)):
                model = alt[0]
        else:
            MODEL_BUN["imagine"] = model
    return poze


def poze_robot(plan, dest, n, vertical=False, calitate="4k"):
    """Robotul foto generează singur poze gratuite (FLUX) după cadrele Regizorului (tools/regizor_poze.py)."""
    import regizor_poze
    if n <= 0 or not plan.get("cadre"):
        return []
    marime = CALITATE[calitate]["vertical" if vertical else "size"]
    w, h = (int(x) for x in marime.split("x"))
    deja = sum(1 for f in Path(dest).glob("ai*/ai_*.jpg"))
    cadre = plan["cadre"][deja % len(plan["cadre"]):] + plan["cadre"]
    try:
        bune, probleme = regizor_poze.genereaza_set(cadre[:n], Path(dest) / f"ai{deja}", w, h, log=log)
    except Exception as e:
        log(f"   Robotul foto nu a putut genera ({e})")
        return []
    for pr in probleme[:6]:
        log("   robot foto:", pr)
    return [{"fisier": p["fisier"], "credit": None, "id": f"ai-{p['generator']}-{p['fisier'].stem}",
             "tip": "poza", "ai": True, "coduri": p["coduri"]} for p in bune]


def claritate(f):
    """Măsoară poza (micșorată la 384 px): culoare, detaliu fin și ceață. Întoarce (ok, motiv)."""
    # Aceleași praguri sunt și în Cadru Studio (index.html, qcImage), la agenții de scenă și la Controlorul de calitate.
    # Dacă le schimbi aici, schimbă-le și acolo.
    import numpy as np
    from PIL import Image
    im = Image.open(f).convert("RGB").resize((384, 216), Image.LANCZOS)
    sat = np.asarray(im.convert("HSV"))[..., 1].astype(float).mean()
    g = np.asarray(im.convert("L")).astype(float)
    detaliu = np.abs(4 * g[1:-1, 1:-1] - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]).mean()
    ceata = np.percentile(np.asarray(im).astype(float).min(axis=2), 10)   # ceața ridică „canalul întunecat”
    # întunecat: media luminii mică ȘI niciun loc luminos (peisajele de noapte cu aurore au zone luminoase și trec)
    lum, varf = g.mean(), np.percentile(g, 95)
    if lum < 60 and varf < 140:
        return False, f"prea întunecată (luminozitate {lum:.0f}, vârf {varf:.0f})"
    if detaliu < 9:
        return False, f"neclară sau încețoșată (detaliu {detaliu:.1f})"
    if sat < 38:
        return False, f"culori spălăcite (saturație {sat:.0f})"
    if ceata > 45:
        return False, f"pâclă / ceață (nivel {ceata:.0f})"
    return True, ""


def controleaza_poze(client, poze, tema_en, n):
    from google.genai import types
    bune, respinse = [], []
    for p in poze:
        if len(bune) >= n:
            break
        imagine = p["fisier"]
        if p["fisier"].suffix.lower() in (".mp4", ".mov", ".webm"):      # clip video: verificăm un cadru din mijloc
            imagine = p["fisier"].with_suffix(".cadru.jpg")
            try:
                run(["ffmpeg", "-y", "-v", "error", "-ss", 4, "-i", p["fisier"], "-frames:v", "1", "-q:v", "2", imagine])
            except Exception as e:
                respinse.append(dict(p, motiv=f"clipul nu se deschide ({e})"))
                continue
        try:
            ok, motiv = claritate(imagine)
        except Exception as e:
            ok, motiv = True, ""
            log("   claritate:", e)
        if not ok:
            respinse.append(dict(p, motiv=motiv))
            continue
        mic = p["fisier"].with_suffix(".mic.jpg")
        run(["ffmpeg", "-y", "-v", "error", "-i", imagine, "-vf", "scale=768:-2", mic])
        intrebare = (f"This photo is for a calm relaxation video about: {tema_en}. Answer ONLY JSON "
                     '{"ok": true/false, "motiv": "scurt, în română"}. ok=false if: people or faces are visible, '
                     "any text/logo/watermark, holiday decorations (Christmas trees, festive lights, wreaths, pumpkins, "
                     "fireworks), blurry, soft or out of focus, fog/mist/haze/smoke, grey overcast or washed-out dull colors, "
                     "dark/gloomy or low quality, or it does not fit the theme. ok=true only for a crisp, sharp, bright photo "
                     "with vivid, attractive colors.")
        try:
            v = cere_json(client, intrebare, [types.Part.from_bytes(data=mic.read_bytes(), mime_type="image/jpeg")])
        except Exception as e:
            v = {"ok": True, "motiv": f"neverificată ({e})"}
        mic.unlink(missing_ok=True)
        (bune if v.get("ok") else respinse).append(dict(p, motiv=v.get("motiv", "")))
    return bune, respinse


# ----------------------------------------------------------------------------
# 4. Muzica și controlul ei
# ----------------------------------------------------------------------------
def tacere(path, prag_db=-50, secunde=3):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-af", f"silencedetect=n={prag_db}dB:d={secunde}",
                        "-f", "null", "-"], capture_output=True, text=True)
    return len(re.findall(r"silence_start", r.stderr))


def volum_mediu(path):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"mean_volume:\s*(-?[\d.]+)", r.stderr)
    return float(m.group(1)) if m else -99.0


def fa_ascultare(video, d, dest, bucata=180):
    """Versiunea pentru ascultat pe telefon sau tabletă: 1080p, imagine standard (yuv420p), informația de
    pornire la început (+faststart), mică. Trei bucăți din clipul întreg: început, mijloc, sfârșit
    (câte 3 minute; mai scurte dacă clipul e scurt). Clipul 4K H.264 nivel 5.1 nu se deschide pe multe telefoane."""
    b = max(5, min(bucata, d / 3))
    start = [0, max(0, d / 2 - b / 2), max(0, d - b)]
    ins = []
    for t in start:
        ins += ["-ss", round(t, 2), "-t", round(b, 2), "-i", video]
    flt = "".join(f"[{i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[v{i}];"
                  for i in range(3))
    flt += "".join(f"[v{i}][{i}:a]" for i in range(3)) + "concat=n=3:v=1:a=1[v][a]"
    run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex", flt, "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high", "-level", "4.1", "-crf", "26",
         "-maxrate", "1500k", "-bufsize", "3000k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
         "-movflags", "+faststart", dest])


URECHE_OM_FACUTE = {}   # piesele bune trec o singură dată prin bucla de reparare (cele respinse, din nou)


def ureche_om(cale):
    """Urechea „ca omul” (tools/urechea_om.py), în buclă închisă: ascultă, repară mixajul (salturi, pocnituri,
    înalte ascuțite) și ascultă din nou, de cel mult 3 ori; păstrează varianta cea mai bună. Asprimea, monotonia
    și repetiția nu se pot repara din mixaj: atunci piesa e respinsă și compozitorul încearcă alt seed.
    Dacă Urechea nu poate asculta, piesa rămâne (nu oprim fabrica)."""
    def cheie(f):                         # numele + mărimea + ora scrierii: o piesă rescrisă e ascultată din nou
        st = f.stat()
        return (str(f), st.st_size, st.st_mtime_ns)

    if cheie(cale) in URECHE_OM_FACUTE:
        return {"ok": True, "probleme": [], "nota": URECHE_OM_FACUTE[cheie(cale)]}
    tmp = cale.with_name(cale.stem + ".om" + cale.suffix)
    try:
        import urechea_om
        stil = MUZICA_STIL["stil"] if MUZICA_STIL["stil"] in urechea_om.LIMITE_OM else "calm"
        v = urechea_om.asculta_si_repara(cale, tmp, stil, sari=("tarie",))   # tăria o egalizează fabrica oricum
        if v.get("reparata") and tmp.exists():
            tmp.replace(cale)
        if v["ok"]:
            URECHE_OM_FACUTE[cheie(cale)] = v["nota"]
        log(f"   Urechea ca omul: {cale.name} nota {v['nota']} (pe treceri: {v['istorie_note']})")
        return {"ok": v["ok"], "probleme": [p["text"] for p in v["probleme"]], "nota": v["nota"]}
    except Exception as e:
        log(f"   Urechea ca omul indisponibilă pentru {cale.name}: {str(e)[:150]}")
        return {"ok": True, "probleme": []}
    finally:
        tmp.unlink(missing_ok=True)


NATURA_URECHE = {}                    # ce a auzit Urechea la mixajul muzică + natură (pentru raport)


NATURA_SUB_MAX = 30                   # natura nu coboară mai jos de atât sub muzică (s-ar pierde de tot)


def ambient_ascultat(audio, kind, below_db):
    """make_video.add_ambient, ascultat de Urechea ca omul: dacă natura (valuri, ploaie, păsări) acoperă
    melodia în banda 1–4 kHz, mixajul se reface cu natura exact atât mai încet cât trebuie (natura se scalează
    liniar, deci fiecare dB în minus la natură e un dB în plus pentru melodie), plus 1 dB de siguranță;
    cel mult două corecturi și niciodată mai jos de 30 dB sub muzică.
    Muzica se măsoară singură (natura = mixaj − muzică), deci păsările nu scad nota melodiei."""
    import math
    import make_video as mv
    original = mv.add_ambient_fara_ureche
    out = original(audio, kind, below_db)
    try:
        import urechea_om
        stil = MUZICA_STIL["stil"] if MUZICA_STIL["stil"] in urechea_om.LIMITE_OM else "calm"
        lim = urechea_om.LIMITE_OM[stil]["natura_db"]
        pornire = below_db
        for corectura in range(3):
            db = urechea_om.natura_in_mixaj(audio, out)
            if not math.isfinite(db):             # muzica nu are nimic în 1–4 kHz: nu e ce măsura
                log("   Urechea: muzica nu are destul în 1–4 kHz ca să compar natura cu ea; las mixajul așa")
                break
            NATURA_URECHE.update(stil=stil, peste_db=round(db, 1), limita=lim, sub_db=below_db,
                                 pornire_db=pornire, ok=db >= lim)
            nou = min(NATURA_SUB_MAX, below_db + math.ceil(lim - db + 1))
            if db >= lim or corectura == 2 or nou <= below_db:
                break
            log(f"   Urechea: natura acoperă melodia (muzica doar cu {db:.1f} dB peste ea în 1–4 kHz); "
                f"o pun la {nou:g} dB sub muzică")
            below_db = nou
            out = original(audio, kind, below_db)
        log(f"   Urechea: natura la {below_db:g} dB sub muzică, melodia cu {NATURA_URECHE['peste_db']} dB "
            f"peste ea în 1–4 kHz ({'bine' if NATURA_URECHE['ok'] else 'tot prea tare'}, cel puțin {lim:g})")
    except Exception as e:                       # Urechea nu poate asculta: mixajul rămâne cum l-a făcut make_video
        log(f"   Urechea nu a putut asculta natura: {str(e)[:150]}")
    return out


def pune_urechea_pe_natura():
    """make_video.build cheamă add_ambient: îl înlocuim cu varianta ascultată (o singură dată)."""
    import make_video as mv
    if not hasattr(mv, "add_ambient_fara_ureche"):
        mv.add_ambient_fara_ureche = mv.add_ambient
        mv.add_ambient = ambient_ascultat


def randuri_urechea(piese):
    """Raportul pe înțeles: nota fiecărei piese la Urechea ca omul și de ce."""
    r = []
    for p in piese:
        nota = p.get("nota_om")
        motive = "; ".join(p.get("urechea") or []) or ("fără probleme" if nota is not None else
                                                        "neascultată de Urechea ca omul (mod de probă sau eroare)")
        stare = "✅" if p["ok"] else "❌ respinsă"
        r.append(f"| {p['fisier']} | {nota if nota is not None else '–'} | {stare} | {motive} |")
    return r


def controleaza_piese(folder, ureche=True):
    """Durată, volum, tăceri; apoi agentul Urechea (tools/urechea.py): note rare, tărie, vârf, stereo."""
    piese = []
    for f in sorted(folder.iterdir()):
        if f.suffix.lower() not in (".wav", ".mp3", ".m4a", ".flac", ".ogg"):
            continue
        d, vol, tac = durata(f), volum_mediu(f), tacere(f)
        ok = d >= 60 and vol > -45 and tac == 0
        p = {"fisier": f.name, "durata": round(d), "volum_db": vol, "taceri": tac, "ok": ok}
        if ok and ureche:
            try:
                import urechea
                # tăria și vârful se egalizează oricum după control; aici contează notele rare și stereo-ul ciudat
                v = urechea.asculta(f, limite_urechea())
                p["urechea"] = v["probleme"]
                if v["ok"]:                             # ascultă și „ca omul”: repară mixajul pe loc
                    v = ureche_om(f)
                    p["urechea"] = v["probleme"]
                    if v.get("nota") is not None:
                        p["nota_om"] = v["nota"]
                if not v["ok"]:
                    p["ok"] = False
                    log(f"   Urechea respinge {f.name}: {'; '.join(v['probleme'])}")
            except Exception as e:                      # Urechea nu poate asculta: nu blocăm fabrica
                log(f"   Urechea indisponibilă pentru {f.name}: {str(e)[:150]}")
        piese.append(p)
        ok = p["ok"]
        if not ok:
            f.rename(f.with_suffix(f.suffix + ".respinsa"))
    return piese


# ----------------------------------------------------------------------------
# Rezerva muzicală: când Lyria nu dă piese bune (credite epuizate, eroare, lipsă de model),
# compunem piese cu robotul muzician (tools/compune_muzica.py, instrumentele din muzica/samples, vezi CREDITE.md).
# Piesele trec aceleași verificări ca cele de la Lyria.
# ----------------------------------------------------------------------------
MUZICA_SURSA = {"sursa": "lyria", "piese": []}   # "compozitor" sau "samples" când se folosește rezerva
MUZICA_STIL = {"stil": "calm", "frecventa": None}   # "somn" = foarte lin; "terapeutic" = ambient, cu frecvență (--muzica)
PROMPT_SOMN = ", very soft and quiet sleep music, lullaby feel, gentle and slow, no accents, warm and dark tone"
PROMPT_STIL = {"somn": PROMPT_SOMN,
               "terapeutic": ", ambient meditation music, warm evolving pads, sparse soft piano and gentle bells, "
                             "slow chord changes, very long reverb, no beat, no drums",
               "zen": ", traditional Chinese zen music, slow bamboo flute (dizi) melody, soft guzheng zither arpeggios "
                      "and glissandos, gentle erhu, pentatonic, spacious temple reverb, no drums, no vocals",
               "handpan": ", meditative handpan (hang drum) music, gentle flowing rhythmic patterns, warm low ding, "
                          "optional Andean pan flute melody and soft didgeridoo drone, natural reverb, no drums, no vocals",
               "noapte": ", ethereal night-sky ambient music, lush evolving synth pad, very low soft drone, sparse crystal "
                         "chimes like twinkling stars panned wide, lydian, huge spacious reverb, no beat, no drums, no vocals"}


# în stilul canalelor mari de muzică terapeutică, dar ETIC: fără promisiuni medicale, fără linkuri străine
AVERTISMENT = ("⚠️ Please don't listen while driving or operating machinery. This music is made for relaxation; "
               "it is not a medical treatment and does not replace advice from a doctor.")
AVERTISMENT_RO = ("Nu asculta la volan sau când lucrezi cu utilaje. Muzica e pentru relaxare; nu e un tratament "
                  "și nu înlocuiește sfatul medicului.")


def capitole(ore):
    """Capitolele clipului (YouTube le arată pe bara de timp): început, apoi la fiecare jumătate de oră, final lin."""
    total = int(ore * 3600)
    if total < 20 * 60:
        return []
    def ts(x):                                  # forma pe care o recunoaște YouTube: 0:00, 30:00, 1:00:00
        return f"{x // 3600}:{x % 3600 // 60:02d}:{x % 60:02d}" if x >= 3600 else f"{x // 60}:{x % 60:02d}"
    rand = ["⏱️ Chapters:", f"{ts(0)} Begin: settle in and breathe slowly"]
    pasi = list(range(1800, total - 900, 1800)) if total >= 3600 else []
    rand += [f"{ts(x)} Deep relaxation, part {i + 1}" for i, x in enumerate(pasi)]
    mijloc = total // 2 // 60 * 60
    if total < 3600:                            # YouTube arată capitolele doar de la 3 în sus, la cel puțin 10 s
        rand.append(f"{ts(mijloc)} Deep relaxation")
    rand.append(f"{ts(max(60, mijloc + 60 if total < 3600 else 0, total - 600))} Gentle ending")
    return rand + [""]


def ce_se_aude(n_piese):
    """Ce se aude, adevărat pentru stilul ales (pentru descriere)."""
    if MUZICA_STIL["stil"] == "terapeutic":
        f = MUZICA_STIL["frecventa"] if MUZICA_SURSA["sursa"] == "compozitor" else None   # doar ce chiar se aude
        acordaj = (" tuned to A = 432 Hz" if f == 432 else f" with a very soft {f} Hz tone underneath" if f else "")
        return f"original ambient music: warm pads, soft piano and gentle bells{acordaj} ({n_piese} pieces)"
    if MUZICA_STIL["stil"] == "somn":
        return f"very soft, slow original sleep music ({n_piese} pieces)"
    if MUZICA_STIL["stil"] == "noapte":
        return f"original ethereal night-sky ambient music: warm pads, a deep soft drone and twinkling chimes ({n_piese} pieces)"
    if MUZICA_STIL["stil"] == "zen":
        folosite = {i for p in MUZICA_SURSA.get("piese", []) for i in p.get("instrumente", [])} \
            if MUZICA_SURSA.get("sursa") == "compozitor" else set()
        asia = [n for i, n in (("flaut_bambus", "bamboo flute"), ("xiao", "xiao flute"), ("erhu", "erhu"),
                                ("guzheng", "guzheng")) if i in folosite] or ["bamboo flute", "erhu", "guzheng"]
        lista = ", ".join(asia[:-1]) + " and " + asia[-1] if len(asia) > 1 else asia[0]
        return f"original calm Chinese-style zen music: {lista} ({n_piese} pieces)"
    if MUZICA_STIL["stil"] == "handpan":
        folosite = {i for p in MUZICA_SURSA.get("piese", []) for i in p.get("instrumente", [])} \
            if MUZICA_SURSA.get("sursa") == "compozitor" else set()
        lume = [n for i, n in (("handpan", "handpan"), ("nai", "pan flute"), ("didgeridoo", "soft didgeridoo drone"),
                               ("violoncel", "cello")) if i in folosite] or ["handpan"]
        lista = ", ".join(lume[:-1]) + " and " + lume[-1] if len(lume) > 1 else lume[0]
        return f"original meditative music: {lista} ({n_piese} pieces)"
    return f"slow, gentle original piano ({n_piese} pieces)"


def sunet_potrivit(plan):
    """Sunetul de natură al clipului: ce a ales planul (dacă e în listă), altfel după temă (tools/natura.py)."""
    import natura
    vechi = {"water": "parau", "rain": "ploaie", "wind": "vant"}
    s = vechi.get(plan.get("sunet"), plan.get("sunet"))
    if s in natura.SUNETE:
        return s
    if s in ("none", "", None) and plan.get("sunet") == "none":
        return None
    return natura.alege(" ".join(str(plan.get(k) or "") for k in ("tema_en", "titlu", "se_vede")))


def frecventa_din(*texte):
    """„528 Hz” sau „432Hz” în titlu/temă -> 528 / 432 (doar frecvențele cunoscute de robot)."""
    import compune_muzica as cm
    for m in re.finditer(r"\b(\d{3})\s?hz\b", " ".join(t or "" for t in texte), re.I):
        if int(m.group(1)) in cm.FRECVENTE:
            return int(m.group(1))
    return None


# muzica zen: cuvintele care cer muzica (câștigă mereu, afară de o frecvență în titlu) și cuvintele de peisaj
# (bambus, templu), care aleg zen doar dacă nu s-a cerut alt stil („pădure de bambus, muzică de somn” rămâne somn)
ZEN_MUZICA = (r"\bzen\b|chinese|\bchina\b|chinez|guzheng|erhu|\bdizi\b|\bxiao\b|guqin|bamboo flute|flaut de bambus|"
              r"flaut din bambus|\boriental\b|\basian\b|\basiatic")
ZEN_PEISAJ = r"bamboo|bambus|\btemple|\btemplu|pagod"
# handpan: instrumentul cerut pe nume (hang drum, handpan, didgeridoo) câștigă și peste meditație; fără frecvență în titlu
HANDPAN = r"handpan|hand pan|hang drum|didgeridoo"
# noapte (cer înstelat, aurora, lună): câștigă peste somn (titlurile canalului au mereu „Sleep Music”), nu și peste
# frecvențe, handpan sau zen cerute pe nume
NOAPTE = (r"aurora|northern lights|starry|\b(under|beneath) (the )?stars|stars (at|over|in the) |milky way|galax|"
          r"night sky|moonlit|moonlight|full moon|under (the|a) moon|moon over|cosmic|nebula|\bstele\b|înstelat|instelat|"
          r"lun[aă] plin[aă]|sub lun[aă]|lumina lunii|calea lactee")


def stil_din_text(*texte):
    """Stilul muzicii după cuvintele din titlu, temă sau cerere (folosit de fabrică și de Dispecer)."""
    text = " ".join(t or "" for t in texte)
    f = frecventa_din(text)
    terapeutic = bool(f or re.search(r"meditat|healing|therap|terapeut|chakra|solfeggio|reiki|vindec|\b\d{3} ?hz\b",
                                     text, re.I))
    somn = bool(re.search(r"sleep|somn|lullaby|bedtime|adormi", text, re.I))
    if re.search(HANDPAN, text, re.I) and not f:
        return "handpan"
    if re.search(ZEN_MUZICA, text, re.I) and not f:
        return "zen"
    if re.search(NOAPTE, text, re.I) and not terapeutic:
        return "noapte"
    if re.search(ZEN_PEISAJ, text, re.I) and not terapeutic and not somn:
        return "zen"
    return "terapeutic" if terapeutic else "somn" if somn else "calm"


def stil_muzica(alegere, *texte):
    """--muzica auto: „Zen” când titlul sau tema cer muzică chinezească sau zen (bamboo flute, guzheng, erhu) ori
    arată doar un peisaj zen (bambus, templu) fără alt stil cerut, „Terapeutic” la frecvențe sau meditație
    (528 Hz, healing, meditation), „Somn” la somn (sleep, somn, lullaby), altfel calm."""
    if alegere in ("calm", "somn", "terapeutic", "zen", "handpan", "noapte"):
        return alegere
    return stil_din_text(*texte)


def limite_urechea():
    """Limitele Urechii în fabrică: tăria și vârful se egalizează oricum după control; în modul somn
    se acceptă și note mai rare (dar tot fără goluri)."""
    import urechea
    if MUZICA_STIL["stil"] == "somn":
        return {**urechea.LIMITE_SOMN, **urechea.LIMITE_FABRICA}
    if MUZICA_STIL["stil"] == "terapeutic":
        return {**urechea.LIMITE_TERAPEUTIC, **urechea.LIMITE_FABRICA}
    if MUZICA_STIL["stil"] == "noapte":
        return {**urechea.LIMITE_NOAPTE, **urechea.LIMITE_FABRICA}
    if MUZICA_STIL["stil"] == "zen":
        return {**urechea.LIMITE_ZEN, **urechea.LIMITE_FABRICA}
    if MUZICA_STIL["stil"] == "handpan":
        return {**urechea.LIMITE_HANDPAN, **urechea.LIMITE_FABRICA}
    return urechea.LIMITE_FABRICA


SAMPLES_DIR = Path(__file__).resolve().parent.parent / "muzica" / "samples"
PENTATONIC = [0, 2, 4, 7, 9]               # do major pentatonic: calm, fără disonanțe


def note_pian():
    """Dicționar {nota MIDI: fișier} din muzica/samples/pian (numele fișierului e nota, 60 = Do central)."""
    note = {}
    for f in (SAMPLES_DIR / "pian").glob("*.mp3"):
        if f.stem.isdigit():
            note[int(f.stem)] = f
    return note


def piesa_din_samples(dest, secunde, bpm, seed):
    """Compune o piesă de `secunde` din note de pian, cu treceri lente. Întoarce calea piesei sau None."""
    note = note_pian()
    if not note:
        return None
    rnd = random.Random(seed)
    baza = [n for n in note if (n - 60) % 12 in PENTATONIC]   # notele din scara pentatonică
    if not baza:
        baza = list(note)
    pas = 60.0 / max(40, min(120, bpm)) * 2                    # o notă la două bătăi
    n_note = max(8, int(secunde / pas))
    alese = [(rnd.choice(baza), round(i * pas * 1000)) for i in range(n_note)]
    cmd = ["ffmpeg", "-y", "-v", "error"]
    for nota, _ in alese:
        cmd += ["-i", str(note[nota])]
    parti = []
    for i, (_, ms) in enumerate(alese):
        parti.append(f"[{i}:a]adelay={ms}|{ms},volume=0.55[a{i}]")
    intrari = "".join(f"[a{i}]" for i in range(len(alese)))
    filtru = ";".join(parti) + f";{intrari}amix=inputs={len(alese)}:normalize=0,"
    filtru += f"atrim=0:{secunde},afade=t=in:d=3,afade=t=out:st={max(0, secunde - 5)}:d=4,loudnorm=I=-18:TP=-2:LRA=11[out]"
    cmd += ["-filter_complex", filtru, "-map", "[out]", "-ar", "48000", "-ac", "2", str(dest)]
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True)
    except subprocess.CalledProcessError as e:
        log("   rezerva: ffmpeg a eșuat:", (e.stderr or "")[-300:])
        return None
    return dest


def rezerva_muzicala(folder, n, secunde, bpm, tema=""):
    """Pune n piese în folder când Lyria nu merge.

    Întâi compozitorul tools/compune_muzica.py: fiecare piesă are altă tonalitate, alt mod și alte
    instrumente (pian, harpă, chitară, vioară, violoncel, flaut…), cu formă intro-A-B-A-C-A-final.
    Seed-urile vin din temă + data zilei, deci fiecare clip are muzică nouă.
    Dacă lipsește numpy sau sample-urile, cade pe vechile note de pian pentatonice."""
    facute = 0
    try:
        import compune_muzica as cm
        stil = MUZICA_STIL["stil"]
        seeds = cm.plan_piese(f"{tema}|{datetime.now(timezone.utc):%Y-%m-%d}", n + 6, stil)
        rezerve = seeds[n:]                                   # seed-uri de schimb, dacă Urechea respinge o piesă
        for i, seed in enumerate(seeds[:n]):
            dest = folder / f"rezerva_{i:02d}.wav"
            for incercare in range(3):
                try:
                    info = cm.compune(dest, seed, secunde=secunde, stil=stil,
                                      frecventa=MUZICA_STIL["frecventa"] if stil == "terapeutic" else None)
                except RuntimeError as e:                     # partitura n-a trecut propria verificare
                    log(f"   compozitor: seed {seed} refăcut ({e})")
                    info = None
                if info:
                    try:
                        import urechea
                        v = urechea.asculta(dest, limite_urechea())
                    except Exception as e:                # Urechea nu poate asculta: piesa rămâne, dar se notează
                        log(f"   Urechea indisponibilă pentru {dest.name}: {str(e)[:150]}")
                        v = {"ok": True, "probleme": []}
                    if v["ok"]:
                        v = ureche_om(dest)
                    if v["ok"]:
                        break
                    log(f"   Urechea: {dest.name} refăcută ({'; '.join(v['probleme'])})")
                    info = None
                if not rezerve:
                    break
                seed = rezerve.pop(0)
            if not info:                                  # nicio variantă bună: nu lăsăm pe disc o piesă fără credite
                dest.unlink(missing_ok=True)
                continue
            MUZICA_SURSA["piese"].append({"fisier": dest.name, "tonalitate": info["tonalitate"],
                                          "instrumente": list(dict.fromkeys(info["instrumente"])),
                                          "bpm": info["bpm"], "secunde": info["secunde"],
                                          "fraze_sec": info.get("fraze_sec", [])})
            log(f"   compozitor: {dest.name} · {info['tonalitate']} · {', '.join(dict.fromkeys(info['instrumente']))}")
            facute += 1
        if facute:
            MUZICA_SURSA["sursa"] = "compozitor"
    except Exception as e:                                   # numpy sau sample-uri lipsă: varianta veche
        log("   compozitor indisponibil:", str(e)[:200])
    if not facute:
        for i in range(n):
            dest = folder / f"rezerva_{i:02d}.wav"
            if piesa_din_samples(dest, secunde, bpm, seed=i + 1):
                facute += 1
        if facute:
            MUZICA_SURSA["sursa"] = "samples"
            log(f"   rezerva: {facute} piese compuse din notele de pian (samples)")
    return facute


def linie_muzica():
    if MUZICA_SURSA["sursa"] == "compozitor":
        instr = sorted({i for p in MUZICA_SURSA["piese"] for i in p["instrumente"]})
        nume = {"pian": "piano", "harpa": "harp", "chitara": "guitar", "vioara": "violin", "violoncel": "cello",
                "contrabas": "double bass", "flaut": "flute", "corn": "French horn", "corzi": "string ensemble",
                "pian_pasla": "soft felt piano", "viola": "viola", "clarinet": "clarinet", "marimba": "soft marimba",
                "clopotei": "glockenspiel", "pad_cald": "warm pad", "guzheng": "guzheng", "xiao": "xiao flute",
                "erhu": "erhu", "flaut_bambus": "bamboo flute", "handpan": "handpan", "nai": "pan flute",
                "didgeridoo": "didgeridoo", "bol": "Tibetan singing bowl", "clopotei_vant": "wind chimes"}
        lista = ", ".join(nume.get(i, i) for i in instr)
        surse = []
        if "pian" in instr:
            surse.append("Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0, creativecommons.org/licenses/by/3.0, "
                         "samples edited)")
        if set(instr) & {"harpa", "vioara", "violoncel", "contrabas", "flaut", "corn", "corzi", "pian_pasla", "viola",
                         "clarinet", "marimba", "clopotei"}:
            surse.append("VSCO 2 Community Edition by Versilian Studios (CC0, versilian-studios.com/vsco-community)")
        asia = {"guzheng": "guzheng by Pufermufin (Freesound, CC0) via XSXB-Band-Samples by sparklecatta-lang",
                "xiao": "xiao flute from the Versilian Community Sample Library by Versilian Studios (CC0) via XSXB-Band-Samples",
                "erhu": "erhu samples from sfzinstruments (CC0)",
                "flaut_bambus": "bamboo flute samples by Simone Piervergili (CC0)"}
        surse += [asia[i] for i in ("guzheng", "xiao", "erhu", "flaut_bambus") if i in instr]
        lume = {"handpan": "handpan notes by GAMEDRIX974 (Freesound, CC0)",
                "nai": "pan flute notes by timohanes (Freesound, CC0)",
                "didgeridoo": "didgeridoo by gazbooth (Freesound, CC0)",
                "bol": "Tibetan singing bowl by hollandm (Freesound, CC0)",
                "clopotei_vant": "wind chimes by Anthousai (Freesound, CC0)"}
        surse += [lume[i] for i in ("handpan", "nai", "didgeridoo", "bol", "clopotei_vant") if i in instr]
        if "chitara" in instr:
            surse.append("tonejs-instruments guitar by Nicholaus Brosowsky (CC BY 3.0, samples edited)")
        return ("🎵 Music: original compositions for Sounds and Dreamscapes (" + lista + "), played with samples from "
                + ", ".join(surse))
    if MUZICA_SURSA["sursa"] == "samples":
        return "🎵 Music: piano notes from Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), arranged for Sounds and Dreamscapes"
    return "🎵 Music: original piano created with Google Lyria (AI) for Sounds and Dreamscapes"


# ----------------------------------------------------------------------------
# 6. Controlul final
# ----------------------------------------------------------------------------
def lufs(path, start, cat=60):
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(start), "-t", str(cat), "-i", str(path),
                        "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    m = re.findall(r"I:\s*(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else None


def cadre_negre(path):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-vf", "blackdetect=d=1.5:pix_th=0.08",
                        "-an", "-f", "null", "-"], capture_output=True, text=True)
    return len(re.findall(r"black_start", r.stderr))


# ----------------------------------------------------------------------------
def fals(work, n, secunde_piesa):
    """Pentru --test: poze colorate și piese de test, fără internet."""
    img, mus = work / "poze_brute", work / "muzica"
    img.mkdir(parents=True, exist_ok=True)
    mus.mkdir(parents=True, exist_ok=True)
    poze = []
    for i in range(n):
        f = img / f"t_{i:02d}.jpg"
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
             f"gradients=s=1920x1080:c0=0x{random.randint(0, 0xFFFFFF):06x}:c1=0x{random.randint(0, 0xFFFFFF):06x}:seed={i}",
             "-frames:v", "1", f])
        poze.append({"fisier": f, "credit": f"Test {i} – https://unsplash.com/photos/test{i}"})
    for i, hz in enumerate([220, 262, 294, 330]):
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
             f"sine=frequency={hz}:sample_rate=48000:duration={secunde_piesa}", "-af", "volume=0.3,aformat=channel_layouts=stereo",
             mus / f"track_{i:02d}.wav"])
    return poze


def ochi_pe_poza(tinta, repara, raport):
    """Ochiul (tools/ochi.py) notează poza (culori, adâncime, focus, privire) în raport; cu `repara` o și repară blând."""
    try:
        import ochi
        im = ochi.deschide(tinta)
        an = ochi.analizeaza(im)
        rand = {"poza": Path(tinta).name, "nota": an["nota"], "probleme": an["probleme"][:4]}
        if repara and an["repara"]:
            nou, facut, nota = ochi.repara_sigur(im, an, 0.5)   # reparația rămâne doar dacă nota nu scade
            if facut:
                nou.save(tinta, quality=94, subsampling=0)
                rand.update(reparat=facut, nota_dupa=nota)
        raport.setdefault("ochi", []).append(rand)
    except Exception as e:   # Ochiul nu oprește fabrica
        log(f"   Ochiul: {Path(tinta).name} nenotată ({e})")


REFERINTA = {}                        # referința aleasă singură pentru tema clipului (fabrica/referinte-vizuale.json)
PUTERE_REFERINTA = 0.35               # cât mută Ochiul culorile pozei spre referință (blând: poza rămâne a noastră)
PRAG_REFERINTA = 1.5                  # cel puțin un cuvânt anume comun (lavandă, bambus, handpan…) sau trei largi


def alege_referinta(plan, tema, work, raport):
    """Fabrica alege singură clipul-referință potrivit temei (din fabrica/referinte-vizuale.json, făcut de
    tools/referinte_vizuale.py): după tema în română, tema în engleză și stilul muzicii (zen, handpan).
    Din referință se face poza-model pentru Ochi (paleta, lumina, contrastul) și linkul ei îl folosește
    Urechea comparativă la eșantionul de 2 minute. Fără potrivire bună, nu se folosește nicio referință."""
    REFERINTA.clear()
    try:
        import referinte_vizuale as rv
        stil = MUZICA_STIL["stil"] if MUZICA_STIL["stil"] in ("zen", "handpan") else ""
        # stilul (zen, handpan) contează ca un cuvânt întreg: o temă zen cu o grădină primește referința zen (intenționat)
        text = " ".join(str(x or "") for x in (tema, plan.get("tema_en"), stil))
        ref, scor = rv.potrivire(text, minim=PRAG_REFERINTA, cu_scor=True)
        if not ref:
            log(f"   Referință: niciuna nu se potrivește destul cu „{tema}” (cel mai bun scor {scor:g})")
            return None
        model = Path(work) / "poza_model_referinta.png"
        rv.poza_model(ref, model)
        REFERINTA.update(ref, model=model, scor=scor)
        raport["referinta"] = {"tema": ref.get("tema_ro"), "link": ref.get("link"), "scor": scor,
                               "paleta": [p["hex"] for p in ref.get("paleta", [])], "efecte": ref.get("efecte", [])}
        log(f"   Referință aleasă singur: {ref.get('tema_ro')} ({ref.get('link')}, scor {scor:g})")
        return ref
    except Exception as e:                    # fără referință fabrica merge ca înainte
        log(f"   Referință: nu s-a putut alege ({str(e)[:150]})")
        return None


def referinta_pe_poza(tinta, raport):
    """Ochiul mută blând culorile și lumina pozei spre referință (ochi.potriveste); schimbarea rămâne doar dacă
    nota Ochiului nu scade cu mai mult de 2 puncte (o paletă nepotrivită nu strică poza)."""
    if not REFERINTA.get("model"):
        return
    try:
        import ochi
        from PIL import Image
        im = ochi.deschide(tinta)
        inainte = ochi.analizeaza(im)["nota"]
        nou = ochi.potriveste(im, Image.open(REFERINTA["model"]).convert("RGB"), PUTERE_REFERINTA)
        dupa = ochi.analizeaza(nou)["nota"]
        pastrat = dupa >= inainte - 2
        if pastrat:
            nou.save(tinta, quality=94, subsampling=0)
        raport.setdefault("referinta_poze", []).append({"poza": Path(tinta).name, "nota_inainte": inainte,
                                                        "nota_dupa": dupa, "pastrat": pastrat})
    except Exception as e:
        log(f"   Referință: {Path(tinta).name} rămâne cum era ({str(e)[:120]})")


ESANTION_SEC = 120                    # Urechea, Ochiul și Echilibru ascultă/văd 2 minute, nu tot clipul de 3 ore


def taie_esantion(video, start, dest, secunde=ESANTION_SEC):
    """2 minute din clip, fără re-encodare (copiere de pachete: durează câteva secunde și la 4K)."""
    run(["ffmpeg", "-y", "-v", "error", "-ss", round(max(0.0, start), 2), "-t", secunde, "-i", video,
         "-c", "copy", "-avoid_negative_ts", "make_zero", dest])
    return dest


def verifica_esantion(video, d, work, raport, client, somn=False, scurt=False):
    """Pașii automați de la final, pe un eșantion de 2 minute (la Short: tot clipul, are 58 s):
    1. Echilibru (tools/echilibru.py): tremur, orizont strâmb, tăieturi pe muzică; la somn și lumina din final
       (pe 2 minute luate chiar dinaintea cadrului de final);
    2. Ochiul (tools/ochi.py) pe 6 cadre din eșantion: imaginea așa cum o vede omul (după montaj și culori);
    3. Urechea comparativă (tools/urechea_comparativa.py): Gemini ascultă eșantionul lângă referința aleasă și dă
       nota din 10 și asemănarea. O cerere Gemini; la cota plină (429) pasul se sare imediat.
    Totul e sfat în raport (nu oprește livrarea): un clip de 3 ore nu se reface pentru o notă."""
    work = Path(work)
    rez = {"secunde": min(ESANTION_SEC, round(d)), "probleme": []}
    start = 0.0 if scurt else max(0.0, d * 0.25)          # după butoanele de la început, înainte de cele de la mijloc
    rez["de_la"] = round(start)
    try:
        es = video if scurt else taie_esantion(video, start, work / "esantion.mp4")
    except Exception as e:
        log(f"   Eșantion: nu s-a putut tăia ({str(e)[:150]})")
        raport["esantion"] = {"eroare": str(e)[:200]}
        return raport["esantion"]
    try:
        import echilibru
        ech = echilibru.analizeaza(es, somn=False)
        rez["echilibru"] = {k: ech.get(k) for k in ("tremur", "orizont", "tempo", "pe_muzica", "scena_medie")}
        rez["echilibru"]["probleme"], rez["echilibru"]["sfaturi"] = ech["probleme"], ech["sfaturi"]
        if somn and not scurt:
            coada = taie_esantion(video, max(0.0, d - 25 - ESANTION_SEC), work / "esantion_final.mp4")
            lf = echilibru.lumina_finala(coada, echilibru.durata(coada))
            rez["echilibru"]["lumina_finala"] = lf
            if lf and not lf["ok"]:
                rez["echilibru"]["probleme"].append(f"în ultimele minute sunt {lf['cadre_reci']} cadre cu lumină albastră puternică")
        rez["probleme"] += rez["echilibru"]["probleme"]
    except Exception as e:
        log(f"   Echilibru pe eșantion: {str(e)[:150]}")
    try:
        import ochi
        from PIL import Image
        note, probleme = [], []
        dir_c = work / "cadre_esantion"
        dir_c.mkdir(exist_ok=True)
        lung = min(ESANTION_SEC, d)
        sari = 11.0 if scurt else 0.0                    # la Short: după butoanele din primele 10 s
        # logo-ul canalului (stânga-jos) nu e un „semn străin”: Ochiul îl lasă deoparte
        logo = [[0.0, 0.80, 0.18, 1.0]] if not scurt else None
        for i in range(6):
            f = dir_c / f"c{i}.jpg"
            run(["ffmpeg", "-y", "-v", "error", "-ss", round(sari + (lung - sari) * (i + 0.5) / 6, 2), "-i", es,
                 "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", f])
            an = ochi.analizeaza(Image.open(f).convert("RGB"), fara=logo)
            note.append(an["nota"])
            probleme += an["probleme"][:2]
        comune = [x for x in dict.fromkeys(probleme) if probleme.count(x) >= 3]   # doar ce se vede pe jumătate din cadre
        rez["ochi"] = {"nota": round(sum(note) / len(note)), "note": note, "probleme": comune}
        rez["probleme"] += comune
    except Exception as e:
        log(f"   Ochiul pe eșantion: {str(e)[:150]}")
    if client is not None:
        try:
            import urechea_comparativa as uc
            ur = uc.compara(es, REFERINTA.get("link"), MUZICA_STIL["stil"], client=client)
            rez["urechea_comparativa"] = ur
            log(f"   Urechea comparativă: {ur['nota']}/10" + (f", asemănare {ur['asemanare']}/10" if ur.get("asemanare") else ""))
        except Exception as e:                # cotă Gemini plină: pasul se sare, fabrica merge mai departe
            log(f"   Urechea comparativă sărită: {str(e)[:150]}")
            rez["urechea_comparativa"] = {"eroare": str(e)[:200]}
    raport["esantion"] = rez
    return rez


def randuri_esantion(rez):
    """Secțiunea din raport.md: ce au găsit Echilibrul, Ochiul și Urechea comparativă pe cele 2 minute."""
    if not rez or rez.get("eroare"):
        return []
    r = [f"## Verificarea pe eșantion ({rez['secunde']} s de la {rez['de_la'] // 60}:{rez['de_la'] % 60:02d})", ""]
    e = rez.get("echilibru")
    if e:
        det = []
        if e.get("tremur") is not None:
            det.append(f"tremur {e['tremur']:.2f} %/cadru")
        det.append(f"orizont {e['orizont']:+.1f}°" if e.get("orizont") is not None else "fără orizont clar")
        if e.get("pe_muzica") is not None:
            det.append(f"tăieturi pe muzică {e['pe_muzica'] * 100:.0f} %")
        if e.get("lumina_finala"):
            det.append("lumina din final " + ("caldă" if e["lumina_finala"]["ok"] else "prea rece"))
        r.append(("✅ " if not e["probleme"] else "⚠️ ") + "**Echilibru** — " + ", ".join(det))
        r += [f"  - {x}" for x in e["probleme"]] + [f"  - sfat: {x}" for x in e.get("sfaturi", [])]
    o = rez.get("ochi")
    if o:
        r.append(("✅ " if o["nota"] >= 70 else "⚠️ ") + f"**Ochiul pe cadre** — nota medie {o['nota']}/100 "
                 f"(cadre: {', '.join(map(str, o['note']))})")
        r += [f"  - {x}" for x in o["probleme"]]
    u = rez.get("urechea_comparativa")
    if u and not u.get("eroare"):
        r.append(("✅ " if u["bun"] else "⚠️ ") + f"**Urechea comparativă (Gemini)** — {u['nota']}/10"
                 + (f", asemănare cu referința {u['asemanare']}/10 ({u['referinta']})" if u.get("asemanare") else ""))
        r += [f"  - bine: {x}" for x in u["ce_e_bine"]] + [f"  - lipsește: {x}" for x in u["ce_lipseste"]]
        r += [f"  - sfat pentru compozitor: {x}" for x in u["sfaturi"]]
    elif u:
        r.append("➖ **Urechea comparativă** — sărită (Gemini nu a răspuns: cota gratuită sau eroare)")
    return r + [""]


def ordine_frumoasa(bune):
    """Cea mai frumoasă poză prima, apoi în ordinea frumuseții (culori, claritate, lumină — tools/miniatura.py),
    ca primele secunde să-l atragă pe cel care deschide clipul."""
    sys.path.insert(0, str(AICI))
    import miniatura as mn
    note = []
    for p in bune:
        try:
            note.append(mn.scor(mn.deschide(p["fisier"])))
        except Exception as e:
            log("   scor poză:", e)
            note.append(-1e9)
    ordine = sorted(range(len(bune)), key=lambda i: -note[i])
    log("   ordinea pozelor (cea mai frumoasă prima):", [Path(bune[i]["fisier"]).name for i in ordine][:5], "…")
    return [bune[i] for i in ordine]


def miniatura(imagini, plan, durata, rezolutie, dest, vertical=False, rezerva=()):
    """Miniatura YouTube: cea mai frumoasă poză din clip, culori vii, tema mare, durata și calitatea pe etichete
    (tools/miniatura.py). Dacă nu merge, rămâne vechiul cadru simplu, ca livrarea să nu se oprească."""
    tema = re.sub(r"\s+", " ", str(plan.get("tema_en") or plan.get("slug", "").replace("-", " "))).strip().title()
    try:
        run([sys.executable, AICI / "miniatura.py", "--poze", imagini, "--tema", tema, "--durata", durata,
             "--calitate", "4K" if rezolutie == "4k" else "HD", "--out", dest] + (["--vertical"] if vertical else []))
    except Exception as e:
        log("miniatura nouă n-a mers, folosesc cadrul simplu:", e)
        run(["ffmpeg", "-y", "-v", "error", *rezerva, "-frames:v", "1", "-q:v", "2", dest])


def main_short(a, out, work, plan, raport, verifica, client, tema):
    """Shortul zilei: 58 s, 4K vertical (2160x3840; 1080x1920 cu --rezolutie 1080p), 6 poze verticale, o piesă de pian nouă, butoanele canalului la început."""
    n = max(4, min(a.poze, 7))
    brute = work / "poze_brute"
    brute.mkdir(exist_ok=True)
    if a.test:
        poze = fals(work, n, 75)
        bune, respinse = poze[:n], []
    else:
        poze = poze_robot(plan, brute, min(a.poze_ai, n), vertical=True, calitate=a.rezolutie) if a.poze_ai else []
        poze += poze_fotograf(plan, brute, n - len(poze), vertical=True, calitate=a.rezolutie, clipuri=False)
        if len(poze) < n and a.poze_ai:       # rezerva AI doar când Igor a pornit pozele AI (FABRICA_POZE_AI)
            poze += poze_robot(plan, brute, n - len(poze) + 1, vertical=True, calitate=a.rezolutie)
        if len(poze) < n:
            log("Pozele verticale găsite nu ajung; generez cu Gemini.")
            poze += poze_gemini(client, plan, brute, n - len(poze), vertical=True)
        bune, respinse = controleaza_poze(client, poze, plan["tema_en"], n)
    verifica("Pozele", len(bune) >= 4, f"{len(bune)} bune, {len(respinse)} respinse la control")
    if len(bune) < 3:
        raport["eroare"] = "Prea puține poze bune pentru Short."
        (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
        sys.exit(raport["eroare"])
    imagini = work / "imagini"
    shutil.rmtree(imagini, ignore_errors=True)
    imagini.mkdir()
    bune = ordine_frumoasa(bune)
    for i, p in enumerate(bune):
        run(["ffmpeg", "-y", "-v", "error", "-i", p["fisier"], "-q:v", "2", imagini / f"img_{i:02d}.jpg"])
        referinta_pe_poza(imagini / f"img_{i:02d}.jpg", raport)
        ochi_pe_poza(imagini / f"img_{i:02d}.jpg", a.ochi, raport)
    raport["media"] = [{"id": p["id"], "amprenta": p.get("amprenta")} for p in bune if p.get("id")]

    # o piesă nouă de pian (sau două, ca să avem de unde alege)
    import make_video as mv
    os.chdir(work)
    mv.MUSIC_DIR = Path("muzica")
    if not a.test:
        mv.MUSIC_PROMPT = plan["muzica"] + ", slow, calm, beautiful melody, no drums, no vocals" + \
            PROMPT_STIL.get(MUZICA_STIL["stil"], "")
        if MODEL_BUN.get("lyria"):
            mv.MUSIC_MODEL = MODEL_BUN["lyria"]
        mv.MUSIC_BPM = plan["bpm"]
        mv.make_music(Namespace(music_dir=None, tracks=2, track_seconds=75))
    piese = [p for p in controleaza_piese(work / "muzica", ureche=not a.test) if p["ok"]]
    if not piese and not a.test:
        if rezerva_muzicala(work / "muzica", 2, 75, plan["bpm"], tema=plan["tema_en"] + " short"):
            piese = [p for p in controleaza_piese(work / "muzica", ureche=not a.test) if p["ok"]]
    verifica("Muzica", bool(piese), f"{len(piese)} piese bune (durată, volum, fără tăceri), sursa: {MUZICA_SURSA['sursa']}")
    if not piese:
        raport["eroare"] = "Lyria nu a dat nicio piesă bună pentru Short."
        (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
        sys.exit(raport["eroare"])
    piesa = work / "piesa.wav"
    run(["ffmpeg", "-y", "-v", "error", "-i", work / "muzica" / piese[0]["fisier"],
         "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-ac", "2", piesa])
    # de unde pornește muzica în Short: la începutul unei fraze, ca cele 58 s să se încheie pe un final de frază
    # (idee din „music slice picker” al proiectului Luna); piesele Lyria n-au fraze cunoscute: de la 0
    start_muzica = 0
    info_piesa = next((m for m in MUZICA_SURSA["piese"] if m["fisier"] == piese[0]["fisier"] and m.get("fraze_sec")), None)
    if info_piesa:
        import compune_muzica as cm
        _, capat = cm.bucata_pentru_clip(info_piesa, 58)
        start_muzica = max(0.0, capat - 58)              # cele 58 s se încheie exact pe finalul frazei
        if start_muzica + 58 > info_piesa["secunde"]:
            start_muzica = 0

    # montajul: butoanele canalului în primele 10 s, cadrul cu logo la final
    cta = work / "cta.png"
    avatar = ["--avatar", str(LOGO)] if LOGO.exists() else []
    vert = a.calitate["vertical"]
    run([sys.executable, AICI / "make_overlay.py", *avatar, "--size", vert, "--out", cta])
    final = REPO / "media" / "short-final.jpg"           # poza de final a lui Igor, dacă o pune în repo
    video = out / "short.mp4"
    run([sys.executable, AICI / "make_short.py", "--images", imagini, "--audio", piesa, "--audio-start", start_muzica,
         *avatar, "--hook", "", "--end-text", "Subscribe for more calm music", "--size", vert,
         "--fps", 30, "--seconds", 58, "--zoom", 0.04, "--cta", cta, "--cta-start", 0.5, "--cta-seconds", 10,
         *(["--final", final] if final.exists() else []), "--work", work / "short", "--out", video])

    # control final
    d = durata(video)
    verifica("Durata", 57 <= d <= 59.5, f"{d:.1f} s")
    wh = probe(video, "stream=width,height").split()
    verifica("Format vertical 9:16", "x".join(wh[:2]) == vert, "x".join(wh[:2]))
    vol = lufs(video, 3, 50)
    verifica("Volumul", vol is not None and -22 <= vol <= -10, f"{vol:.1f} LUFS" if vol is not None else "?")
    neg = cadre_negre(video)
    verifica("Fără ecran negru", neg == 0, f"{neg} bucăți negre")
    mar = video.stat().st_size
    verifica_esantion(video, d, work, raport, client, scurt=True)

    # livrabile
    miniatura(imagini, plan, "58 SEC", a.rezolutie, out / "miniatura.jpg", vertical=True,
              rezerva=["-ss", 2, "-i", video, "-frames:v", "1", "-vf", "scale=720:1280"])
    lst = sorted(imagini.iterdir())
    ins = []
    for f in lst:
        ins += ["-i", f]
    flt = ";".join(f"[{i}:v]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,setsar=1[s{i}]" for i in range(len(lst)))
    lay = "|".join(f"{i * 270}_0" for i in range(len(lst)))
    run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex",
         flt + ";" + "".join(f"[s{i}]" for i in range(len(lst))) + f"xstack=inputs={len(lst)}:layout={lay}[o]",
         "-map", "[o]", "-frames:v", "1", "-q:v", "3", out / "poze.jpg"])
    credite = [p["credit"] for p in bune if p.get("credit")]
    descr = [plan["descriere_inceput"].strip(), "",
             f"🌿 {plan['tema_en'].capitalize()} · 🎹 original calm piano", "",
             "👍 Like, subscribe to Sounds and Dreamscapes and share it with someone who needs a calm moment.", "",
             " ".join((plan.get("hashtaguri", [])[:3]) + ["#shorts"])]
    if plan.get("descriere_ro"):
        descr += ["", "🇷🇴 RO: " + plan["descriere_ro"].strip()]
    nr_ai = sum(1 for p in bune if p.get("ai"))
    descr += ["", ("📷 Photos: Unsplash — " + "; ".join(credite)) if credite else "🖼️ Images: created with AI for Sounds and Dreamscapes"]
    if credite and nr_ai:
        descr += [f"🖼️ {nr_ai} of the images were created with AI (FLUX) for Sounds and Dreamscapes."]
    descr += [linie_muzica()]
    etichete = list(dict.fromkeys([e.strip() for e in plan.get("etichete", []) if e.strip()] + [CANAL, "shorts"]))[:30]
    titlu = plan["titlu"] if "#shorts" in plan["titlu"].lower() else (plan["titlu"][:90] + " #shorts")
    texte = (f"TITLU:\n{titlu}\n\n" + (f"TITLUL ÎN ROMÂNĂ (doar pentru tine):\n{plan['titlu_ro']}\n\n" if plan.get("titlu_ro") else "") +
             "DESCRIERE:\n" + "\n".join(descr) + "\n\nETICHETE:\n" + ", ".join(etichete) + "\n\n"
             "COMENTARIU FIXAT:\nWhere are you listening from today? 🌍 Subscribe for a new calm moment every day. ✨\n")
    (out / "texte.txt").write_text(texte)
    verifica("Textele", len(titlu) <= 100 and not INTERZIS.search(texte), f"titlu {len(titlu)} caractere")

    r = [f"# Raport Short: {titlu}", "", f"**Tema:** {tema}" + (f"  \n**Ziua din program:** {raport.get('program_nr')} ({raport.get('program_zi')})" if raport.get("program_zi") else ""),
         f"**Durata:** {d:.1f} s · **Mărimea:** {mar / 1e6:.1f} MB · " + "×".join(wh[:2]), "", "## Verificări", ""] + \
        [("✅ " if v["ok"] else "❌ ") + f"**{v['nume']}** — {v['detalii']}" for v in raport["verificari"]] + \
        ["", f"{len(bune)} poze verticale cu zoom foarte lent și treceri line; butoanele canalului (logo, LIKE, SUBSCRIBE) în primele 10 s, "
         "puse mai sus, ca să nu se suprapună cu butoanele YouTube; la final cadrul cu logo-ul și SUBSCRIBE."
         + (" Ultima poză: poza ta de final (media/short-final.jpg)." if final.exists() else ""), ""]
    if respinse:
        r += ["Respinse la control:", ""] + [f"- {Path(p['fisier']).name}: {p.get('motiv', '')}" for p in respinse] + [""]
    r += randuri_esantion(raport.get("esantion"))
    if REFERINTA:
        r += [f"Referința aleasă singur: **{REFERINTA.get('tema_ro')}** ({REFERINTA.get('link')}).", ""]
    r += parerea_controlorului(client, texte, rezolutie="x".join(wh[:2]))
    (out / "raport.md").write_text("\n".join(r) + "\n")
    raport["ok"] = all(v["ok"] for v in raport["verificari"])
    raport.update({"titlu": titlu, "slug": plan.get("slug", "short"), "durata": round(d), "marime": mar,
                   "se_vede": plan.get("se_vede", ""), "credite": credite, "piese": 1, "poze": len(bune), "sunet": None,
                   "gata": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
    shutil.rmtree(work, ignore_errors=True)
    log("\nGATA Short:", out, "· verificări:", "toate trecute" if raport["ok"] else "unele au picat (vezi raport.md)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tema", default="")
    ap.add_argument("--schimbari", default="", help="ce să fie altfel față de varianta trecută")
    ap.add_argument("--out", required=True)
    ap.add_argument("--hours", type=float, default=3.0)
    ap.add_argument("--poze", type=int, default=20)
    ap.add_argument("--piese", type=int, default=6)
    ap.add_argument("--secunde-piesa", type=int, default=180)
    ap.add_argument("--rezolutie", choices=["4k", "1080p"], default="4k",
                    help="4k = 3840x2160 la 8M (regula lui Igor); 1080p = 1920x1080 la 5M")
    ap.add_argument("--maxrate", default="", help="gol = după rezoluție (8M la 4K, 5M la 1080p)")
    ap.add_argument("--stil", default="", help="stil de culoare al agentului Colorist (tools/coloreaza.py --lista)")
    ap.add_argument("--mareste-clipuri", dest="mareste_clipuri", action="store_true",
                    default=os.environ.get("FABRICA_MARESTE", "").strip().lower() in ("1", "da", "true"),
                    help="primește și clipuri Pexels/Pixabay 1080p și le mărește gratuit la 4K (tools/mareste_4k.py)")
    ap.add_argument("--poze-ai", dest="poze_ai", type=int, default=int(os.environ.get("FABRICA_POZE_AI", "0").strip() or 0)
                    if os.environ.get("FABRICA_POZE_AI", "0").strip().isdigit() else 0,
                    help="câte poze generează singur robotul foto (gratuit, FLUX) în fiecare clip; restul sunt reale")
    ap.add_argument("--lumina", default="", help="efecte de lumină ale Iluminatorului pe poze: auto, o rețetă "
                    "sau efecte cu virgulă (tools/lumini.py --lista)")
    ap.add_argument("--ochi", action="store_true", default=os.environ.get("FABRICA_OCHI", "0").strip() == "1",
                    help="Ochiul (tools/ochi.py) repară blând fiecare poză (niveluri, culori, claritate, logo în colț); "
                         "fără el, doar notează pozele în raport")
    ap.add_argument("--muzica", choices=["auto", "calm", "somn", "terapeutic", "zen", "handpan", "noapte"], default="auto",
                    help="stilul robotului muzician: somn = foarte lin și încet; terapeutic = ambient (432/528 Hz din titlu); zen = flaut de bambus, erhu, guzheng; handpan = handpan, nai, didgeridoo; "
                         "auto = după titlu și temă")
    ap.add_argument("--test", action="store_true", help="fără chei și fără internet")
    ap.add_argument("--format", choices=["lung", "short"], default="lung", help="lung = 3 ore 16:9; short = 58 s 9:16")
    ap.add_argument("--zi", default="", help="ziua din programul pe 60 de zile (AAAA-LL-ZZ); gol = azi")
    a = ap.parse_args()
    if a.lumina:   # o greșeală de scriere se vede acum, nu după descărcarea pozelor
        import lumini
        lumini.verifica_pentru_fabrica(a.lumina)
    a.calitate = CALITATE[a.rezolutie]
    a.maxrate = a.maxrate or a.calitate["maxrate"]
    if float(a.maxrate.rstrip("Mm")) < float(a.calitate["maxrate"].rstrip("M")):
        log(f"maxrate {a.maxrate} e sub regula pentru {a.rezolutie}; folosesc {a.calitate['maxrate']}")
        a.maxrate = a.calitate["maxrate"]

    out = Path(a.out).resolve()
    work = out / "lucru"
    work.mkdir(parents=True, exist_ok=True)
    istoric_f = REPO / "fabrica" / "istoric.json"
    istoric = json.loads(istoric_f.read_text()) if istoric_f.exists() else []
    zi = a.zi.strip() or zi_azi()
    rand = rand_program(zi, a.format == "lung")
    if a.tema.strip() and rand and a.tema.strip().lower() != str(rand.get("tema", "")).lower():
        rand = None                      # tema dată de mână (ex. „Refă”) are întâietate față de program
    tema = a.tema.strip() or (rand or {}).get("tema") or alege_tema(istoric)
    raport = {"tema": tema, "schimbari": a.schimbari, "inceput": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "verificari": [], "ok": False, "format": a.format,
              "program_zi": (rand or {}).get("zi"), "program_nr": (rand or {}).get("nr")}
    if rand:
        log(f"Din program: ziua {rand.get('nr')} ({rand.get('zi')}, {rand.get('ziua')}) · {rand.get('format')} · {tema}")

    def verifica(nume, ok, detalii=""):
        raport["verificari"].append({"nume": nume, "ok": bool(ok), "detalii": detalii})
        log(("✅ " if ok else "❌ ") + nume + (f" — {detalii}" if detalii else ""))

    # 1. plan
    deja = []
    try:
        deja = [v.get("title", "") for v in json.loads((REPO / "videos.json").read_text())]
    except Exception:
        pass
    if a.test:
        client = None
        plan = {"tema_en": "test theme", "slug": "test", "cautari": [], "prompturi_poze": [], "muzica": "test",
                "bpm": 60, "sunet": "parau", "se_vede": "Poze de test.",
                "titlu": "Calm Test Lake 🌊 Relaxing Piano #shorts" if a.format == "short" else "Relaxing Piano Test • 3 Hours",
                "titlu_ro": "Lac de test 🌊 Pian relaxant", "titluri_rezerva": [],
                "descriere_inceput": "Relaxing piano music for a calm test.\nThree hours of test.",
                "descriere_ro": "Muzică relaxantă de pian pentru un test liniștit.",
                "pentru_ce": ["testing"], "hashtaguri": ["#test"], "etichete": ["test", CANAL]}
    else:
        client = gemini()
        plan = fa_planul(client, tema, a.schimbari, "; ".join(deja[-30:]), program=rand, short=a.format == "short")
        # Regizorul de cadre: fiecare poză alt unghi, obiectiv, lumină și compoziție (codurile din tools/coduri_prompt.py)
        import regizor_poze
        nr_cadre = max(a.poze, 8) + 4
        plan["cadre"] = regizor_poze.plan_cadre(plan["tema_en"], nr_cadre, zi, a.format == "short",
                                                descrieri=plan.get("prompturi_poze") or None)
        plan["prompturi_poze"] = [c["prompt"] for c in plan["cadre"]]
    plan["titlu"] = re.sub(r"\s*\b4K\b", "", plan["titlu"]).strip() if a.rezolutie != "4k" else plan["titlu"]
    if a.rezolutie == "4k" and a.format == "lung" and "4K" not in plan["titlu"] and len(plan["titlu"]) <= 96:
        plan["titlu"] += " 4K"
    raport["plan"] = plan
    raport["rezolutie"] = a.rezolutie
    MUZICA_STIL["stil"] = stil_muzica(a.muzica, plan.get("titlu"), plan.get("tema_en"), tema)
    MUZICA_STIL["frecventa"] = frecventa_din(plan.get("titlu"), plan.get("tema_en"), tema) if MUZICA_STIL["stil"] == "terapeutic" else None
    raport["muzica_stil"] = MUZICA_STIL["stil"]
    log("   muzica în modul:", MUZICA_STIL["stil"])
    verifica("Planul clipului", True, plan["titlu"])
    alege_referinta(plan, tema, work, raport)
    if a.format == "short":
        return main_short(a, out, work, plan, raport, verifica, client, tema)

    # 2-3. poze
    brute = work / "poze_brute"
    brute.mkdir(exist_ok=True)
    if a.test:
        poze = fals(work, a.poze, a.secunde_piesa)
        bune, respinse = poze[: a.poze], []
    else:
        poze = poze_robot(plan, brute, a.poze_ai, calitate=a.rezolutie) if a.poze_ai else []
        poze += poze_fotograf(plan, brute, a.poze - len(poze), calitate=a.rezolutie,
                              mareste_clipuri=getattr(a, "mareste_clipuri", False))
        if len(poze) < a.poze and a.poze_ai:  # rezerva AI doar când Igor a pornit pozele AI (FABRICA_POZE_AI)
            log("Pozele și clipurile găsite nu ajung; robotul foto generează restul (gratuit).")
            poze += poze_robot(plan, brute, a.poze - len(poze) + 2, calitate=a.rezolutie)
        if len(poze) < a.poze:
            log("Tot nu ajung; încerc și Gemini.")
            poze += poze_gemini(client, plan, brute, a.poze - len(poze))
        bune, respinse = controleaza_poze(client, poze, plan["tema_en"], a.poze)
        bune = mareste_alese(bune)
    verifica("Pozele", len(bune) >= max(min(12, a.poze), int(a.poze * 0.7)),
             f"{len(bune)} bune, {len(respinse)} respinse la control")
    if len(bune) < 2:
        raport["eroare"] = "Prea puține poze bune."
        (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
        sys.exit(raport["eroare"])
    imagini = work / "imagini"
    shutil.rmtree(imagini, ignore_errors=True)
    imagini.mkdir()
    bune = ordine_frumoasa(bune)
    for i, p in enumerate(bune):
        tinta = imagini / f"img_{i:02d}{p['fisier'].suffix.lower()}"
        if a.stil:   # agentul Colorist: aceleași poze, alte culori
            import coloreaza
            coloreaza.coloreaza(p["fisier"], tinta, a.stil)
        else:
            shutil.copy(p["fisier"], tinta)
        if a.lumina and p.get("tip") != "clip":   # agentul Iluminator: raze, stea, auriu… doar pe poze
            import lumini
            try:
                pasi = lumini.aplica_fisier(tinta, tinta, a.lumina)
            except Exception as e:   # o poză ciudată nu oprește toată fabrica; rămâne fără efecte
                log(f"   Iluminator: {tinta.name} rămâne fără efecte ({e})")
                pasi = []
            if pasi:
                raport.setdefault("lumini", []).append({"poza": tinta.name, "efecte": pasi})
        if p.get("tip") != "clip":
            referinta_pe_poza(tinta, raport)
            ochi_pe_poza(tinta, a.ochi, raport)
    if a.stil:
        raport["stil"] = a.stil
    nr_clipuri = sum(1 for p in bune if p.get("tip") == "clip")
    raport["media"] = [{"id": p["id"], "amprenta": p.get("amprenta")} for p in bune if p.get("id")]

    # 4. muzica
    import make_video as mv
    import natura
    os.chdir(work)
    mv.WORK = Path("work")
    mv.IMG_DIR = mv.WORK / "images"
    mv.MUSIC_DIR = Path("muzica")
    # cu 432/528 Hz în titlu, muzica o face compozitorul propriu: doar el acordează exact și pune tonul,
    # deci titlul și descrierea spun adevărul (Lyria nu știe să acordeze la o frecvență)
    cu_frecventa = MUZICA_STIL["stil"] == "terapeutic" and bool(MUZICA_STIL["frecventa"])
    (work / "muzica").mkdir(parents=True, exist_ok=True)
    if cu_frecventa and not a.test:
        log(f"   muzica: compozitorul propriu, acordat pentru {MUZICA_STIL['frecventa']} Hz")
    if not a.test and not cu_frecventa:
        mv.MUSIC_PROMPT = plan["muzica"] + ", slow, calm, no drums, no vocals" + \
            PROMPT_STIL.get(MUZICA_STIL["stil"], "")
        if MODEL_BUN.get("lyria"):
            mv.MUSIC_MODEL = MODEL_BUN["lyria"]
            log("   muzica cu", mv.MUSIC_MODEL)
        mv.MUSIC_BPM = plan["bpm"]
        mv.make_music(Namespace(music_dir=None, tracks=a.piese, track_seconds=a.secunde_piesa))
    piese = controleaza_piese(work / "muzica", ureche=not a.test)
    bune_p = [p for p in piese if p["ok"]]
    tinta = {"somn": -21, "terapeutic": -20, "zen": -19, "handpan": -18, "noapte": -19}.get(MUZICA_STIL["stil"], -18)   # somn/terapeutic: mai încet, ca robotul
    for p in bune_p:                     # aceeași tărie la toate piesele, ca să nu sară volumul
        f = work / "muzica" / p["fisier"]
        tmp = f.with_name("norm_" + f.stem + ".wav")
        run(["ffmpeg", "-y", "-v", "error", "-i", f, "-af", f"loudnorm=I={tinta}:TP={-3 if tinta < -18 else -2}:LRA=11", "-ar", "48000", "-ac", "2", tmp])
        f.unlink()
        tmp.rename(f.with_suffix(".wav"))
        p["fisier"] = f.with_suffix(".wav").name
    if len(bune_p) < 2 and not a.test:
        if rezerva_muzicala(work / "muzica", max(8, a.piese), max(400, a.secunde_piesa), plan["bpm"], tema=plan["tema_en"]):
            piese = controleaza_piese(work / "muzica", ureche=not a.test)
            bune_p = [p for p in piese if p["ok"]]
    verifica("Muzica", len(bune_p) >= min(3, a.piese),
             f"{len(bune_p)} piese bune din {len(piese)} (durată, volum, fără tăceri, Urechea), sursa: {MUZICA_SURSA['sursa']}")
    if MUZICA_SURSA["piese"]:                # doar piesele care au trecut controlul
        MUZICA_SURSA["piese"] = [m for m in MUZICA_SURSA["piese"] if m["fisier"] in {p["fisier"] for p in bune_p}]
        raport["muzica"] = MUZICA_SURSA["piese"]
    if len(bune_p) < 2:
        raport["eroare"] = "Prea puține piese bune (Lyria nu a mers)."
        (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
        sys.exit(raport["eroare"])

    # 5. montaj
    rate = float(a.maxrate.rstrip("Mm"))
    mv.MAXRATE[:] = [a.maxrate, f"{rate * 2:g}M"]
    mv.CRF[0] = a.calitate["crf"]
    mv.PRESET[0] = "faster" if a.rezolutie == "4k" else "medium"     # 4K pe 4 procesoare GitHub: să încapă în 5 ore
    mv.LOOK[0] = ",eq=saturation=1.12:contrast=1.03,unsharp=5:5:0.4:5:5:0.0"
    cta, endcard = work / "cta.png", work / "endcard.png"
    first = next((f for f in sorted(imagini.iterdir()) if f.suffix.lower() in (".jpg", ".jpeg", ".png")), None)
    if first is None:                     # doar clipuri: miniatura și cadrul de final din primul clip
        first = work / "primul_cadru.jpg"
        run(["ffmpeg", "-y", "-v", "error", "-ss", 4, "-i", sorted(imagini.iterdir())[0], "-frames:v", "1", "-q:v", "2", first])
    avatar = ["--avatar", str(LOGO)] if LOGO.exists() else []
    run([sys.executable, AICI / "make_overlay.py", *avatar, "--size", a.calitate["size"], "--out", cta])
    run([sys.executable, AICI / "make_overlay.py", *avatar, "--size", a.calitate["size"], "--endcard", first, "--out", endcard])
    video = out / "video.mp4"
    spi, fade = 40, 4
    if a.test:
        spi, fade = 12, 3
    args = Namespace(hours=a.hours, seconds_per_image=spi, fade=fade, audio_fade=4, ambient=plan["sunet"],
                     ambient_db=natura.SUNETE[plan["sunet"]][0] if plan["sunet"] in natura.SUNETE else 12, logo=str(LOGO) if LOGO.exists() else None, cta=str(cta) if a.hours >= 0.05 else None, cta_start=8, cta_seconds=15,
                     endcard=str(endcard), end_seconds=25, zoom=0, effects=True, water=0, vivid=True,
                     images_dir=str(imagini), size=a.calitate["size"], fps=24, output=str(video), maxrate=a.maxrate,
                     crf=a.calitate["crf"])
    pune_urechea_pe_natura()
    mv.build(args)
    raport["urechea"] = {"piese": [{"fisier": p["fisier"], "nota": p.get("nota_om"), "ok": p["ok"],
                                    "probleme": p.get("urechea") or []} for p in piese],
                         "natura": dict(NATURA_URECHE)}

    # 6. control final
    total = int(a.hours * 3600)
    d = durata(video)
    verifica("Durata", abs(d - total) <= 5, f"{d / 3600:.2f} ore")
    mar = video.stat().st_size
    wh = probe(video, "stream=width,height").split()
    verifica("Rezoluția", "x".join(wh[:2]) == a.calitate["size"], "x".join(wh[:2]) + f" ({a.rezolutie})")
    mbps = mar * 8 / max(d, 1) / 1e6
    verifica("Calitatea (bitrate)", mbps >= 0.5, f"{mbps:.1f} Mbps în medie, plafon {a.maxrate}, {mar / 1e9:.2f} GB")
    vol = [lufs(video, t) for t in (30, max(0, d / 2), max(0, d - 120))]
    ok_vol = all(v is not None and -26 <= v <= -10 for v in vol)
    verifica("Volumul (început, mijloc, sfârșit)", ok_vol, ", ".join(f"{v:.1f} LUFS" if v is not None else "?" for v in vol))
    ciclu_a = work / "work" / ("audio_cycle_ambient.wav" if plan["sunet"] else "audio_cycle.wav")
    tac = tacere(ciclu_a) if ciclu_a.exists() else 0
    verifica("Fără tăceri în muzică", tac == 0, f"{tac} pauze de peste 3 s")
    if NATURA_URECHE:
        verifica("Natura nu acoperă melodia", NATURA_URECHE["ok"],
                 f"melodia cu {NATURA_URECHE['peste_db']} dB peste natură în 1–4 kHz (bine: cel puțin "
                 f"{NATURA_URECHE['limita']:g}), natura la {NATURA_URECHE['sub_db']:g} dB sub muzică")
    ciclu_v = work / "work" / "video_cycle.mp4"
    neg = cadre_negre(ciclu_v) if ciclu_v.exists() else 0
    verifica("Fără ecran negru", neg == 0, f"{neg} bucăți negre")

    # 6b. pașii automați pe un eșantion de 2 minute: Echilibru, Ochiul, Urechea comparativă
    verifica_esantion(video, d, work, raport, client, somn=MUZICA_STIL["stil"] == "somn")

    # 7. livrabile
    ciclu = durata(ciclu_v) if ciclu_v.exists() else 0
    run(["ffmpeg", "-y", "-v", "error", "-ss", 0, "-t", 60, "-i", video, "-ss", max(0, d / 2), "-t", 60, "-i", video,
         "-filter_complex", "[0:v]scale=1280:-2,setsar=1[v0];[1:v]scale=1280:-2,setsar=1[v1];"
         "[v0][0:a][v1][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
         "-movflags", "+faststart", out / "previzualizare.mp4"])
    fa_ascultare(video, d, out / "ascultare.mp4")
    cols = 5
    rows = (len(bune) + cols - 1) // cols
    lst = sorted(imagini.iterdir())
    ins = []
    for f in lst:
        ins += (["-ss", 4] if f.suffix.lower() == ".mp4" else []) + ["-i", f]
    flt = ";".join(f"[{i}:v]scale=384:216:force_original_aspect_ratio=increase,crop=384:216,setsar=1[s{i}]" for i in range(len(lst)))
    lay = "|".join(f"{(i % cols) * 384}_{(i // cols) * 216}" for i in range(len(lst)))
    run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex",
         flt + ";" + "".join(f"[s{i}]" for i in range(len(lst))) + f"xstack=inputs={len(lst)}:layout={lay}:fill=black[o]",
         "-map", "[o]", "-frames:v", "1", "-q:v", "3", out / "poze.jpg"])
    ore = f"{a.hours:g} HOUR" + ("" if a.hours == 1 else "S") if a.hours >= 1 else f"{round(a.hours * 60)} MIN"
    miniatura(imagini, plan, ore, a.rezolutie, out / "miniatura.jpg",
              rezerva=["-i", first, "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720"])

    credite = [p["credit"] for p in bune if p.get("credit")]
    sunete = {k: v[1] for k, v in natura.SUNETE.items()}
    descr = [plan["descriere_inceput"].strip(), "",
             f"🌿 What you see: {plan['tema_en']} in {len(bune) - nr_clipuri} calm photographs"
             + (f" and {nr_clipuri} real nature video clips" if nr_clipuri else "") + ", with slow, gentle transitions."
             + (f" Colours are an artistic \"{a.stil}\" grade made in editing, not a special camera." if a.stil else "")
             + (" Soft light effects (sun rays, sun glow, warm light) were added digitally in editing." if raport.get("lumini") else ""),
             ("🎹 What you hear: " + ce_se_aude(len(bune_p))) +
             (f" with {sunete[plan['sunet']]} softly in the background." if plan["sunet"] else "."),
             "🎧 Best with headphones, sitting or lying down somewhere quiet and comfortable.", "",
             "Good for:"] + [f"• {x}" for x in plan.get("pentru_ce", [])] + [""] + capitole(a.hours) + [AVERTISMENT, ""]
    if credite:
        surse_txt = ", ".join(sorted({c.split(" / ")[1].split(" (")[0] for c in credite if " / " in c})) or "Unsplash"
        descr += [f"📷 Photos{' and video clips' if nr_clipuri else ''}: {surse_txt} ({len(credite)} credits below)"]
        nr_ai = sum(1 for p in bune if p.get("ai"))
        if nr_ai:
            descr += [f"🖼️ {nr_ai} of the images were created with AI (FLUX) for Sounds and Dreamscapes."]
    else:
        gen = "FLUX" if any(p.get("ai") for p in bune) else "Google Gemini"
        descr += [f"🖼️ Images: created with AI ({gen}) for Sounds and Dreamscapes"]
    descr += [linie_muzica(), "", CTA, "",
              " ".join(plan.get("hashtaguri", [])[:3])]
    if plan.get("descriere_ro"):
        descr += ["", "🇷🇴 RO: " + plan["descriere_ro"].strip(),
                  "🎧 Cel mai bine cu căști, stând sau întins, într-un loc liniștit. " + AVERTISMENT_RO]
    if credite:
        descr += ["", "Photo credits:"] + credite
    etichete = list(dict.fromkeys([e.strip() for e in plan.get("etichete", []) if e.strip()] + [CANAL]))[:30]
    texte = f"TITLU:\n{plan['titlu']}\n\n" + (f"TITLUL ÎN ROMÂNĂ (doar pentru tine):\n{plan['titlu_ro']}\n\n" if plan.get("titlu_ro") else "") + \
            "TITLURI DE REZERVĂ:\n" + "\n".join(plan.get("titluri_rezerva", [])) + \
            "\n\nDESCRIERE:\n" + "\n".join(descr) + "\n\nETICHETE:\n" + ", ".join(etichete) + "\n"
    (out / "texte.txt").write_text(texte)
    verifica("Textele", len(plan["titlu"]) <= 100 and not INTERZIS.search(texte), f"titlu {len(plan['titlu'])} caractere")

    # raportul pe înțeles
    pornire, rand = [], 0.0
    for p in bune_p:
        pornire.append(f"| {p['fisier']} | {int(rand // 60)}:{int(rand % 60):02d} | {p['durata'] // 60}:{p['durata'] % 60:02d} | {p['volum_db']:.1f} dB |")
        rand += p["durata"] - 4
    treceri = mv.TRANSITIONS_BASE
    r = [f"# Raport: {plan['titlu']}", "", f"**Tema:** {tema}" + (f"  \n**Schimbări cerute:** {a.schimbari}" if a.schimbari else ""),
         f"**Durata:** {d / 3600:.2f} ore · **Mărimea:** {mar / 1e9:.2f} GB · **Ciclul care se repetă:** {ciclu / 60:.1f} min", "",
         "## Verificări", ""] + [("✅ " if v["ok"] else "❌ ") + f"**{v['nume']}** — {v['detalii']}" for v in raport["verificari"]] + [
         "", "## Muzica (un ciclu; se repetă până la final)", "", "| Piesa | Începe la | Durata | Volum înainte de egalizare |", "|---|---|---|---|"] + pornire + [
         "", f"Între piese: dizolvare de 4 s. Sunet de natură: **{plan['sunet'] or 'fără'}**, la {NATURA_URECHE.get('sub_db', args.ambient_db):g} dB sub muzică. "
         "Modul muzicii: **" + MUZICA_STIL["stil"] + (f", {MUZICA_STIL['frecventa']} Hz" if MUZICA_STIL["frecventa"] else "") + "**. "
         "Toate piesele egalizate la aceeași tărie (" + str({"somn": -21, "terapeutic": -20}.get(MUZICA_STIL["stil"], -18)) + " LUFS). Început: muzica intră lin în 3 s; final: se stinge în 8 s.", ""] + (
        ["Piese compuse de compozitorul propriu (fiecare altă tonalitate și alte instrumente):", ""] +
        [f"- {m['fisier']}: {m['tonalitate']}, {m['bpm']} BPM, {', '.join(m['instrumente'])}" for m in MUZICA_SURSA["piese"]] + [""]
        if MUZICA_SURSA["piese"] else []) + [
         "## Urechea ca omul (nota din 100; trece de la 70)", "", "| Piesa | Nota | Stare | De ce |", "|---|---|---|---|"] + \
        randuri_urechea(piese) + [""] + ([
         f"Natura: Urechea a ascultat mixajul; natura a pornit la {NATURA_URECHE['pornire_db']:g} dB sub muzică și "
         f"a rămas la {NATURA_URECHE['sub_db']:g} dB, melodia fiind cu {NATURA_URECHE['peste_db']} dB peste ea "
         "în banda în care auzim cel mai bine (1–4 kHz).", ""] if NATURA_URECHE else []) + [
         ] + randuri_esantion(raport.get("esantion")) + ([
         f"Referința aleasă singur pentru temă: **{REFERINTA.get('tema_ro')}** ({REFERINTA.get('link')}); "
         f"Ochiul a mutat blând culorile pozelor spre paleta ei ({sum(1 for x in raport.get('referinta_poze', []) if x['pastrat'])}"
         f" din {len(raport.get('referinta_poze', []))} poze au păstrat schimbarea).", ""] if REFERINTA else []) + [
         "## Pozele și trecerile", "",
         f"{len(bune)} poze, câte {spi} s fiecare, treceri de {fade} s, pe rând: {', '.join(treceri)}. "
         "Butoanele canalului: la început (secunda 8), la mijloc și înainte de final; cadrul de final în ultimele 25 s.", ""]
    if respinse:
        r += ["Respinse la control:", ""] + [f"- {Path(p['fisier']).name}: {p.get('motiv', '')}" for p in respinse] + [""]
    if credite:
        r += ["Fotografi:", ""] + [f"- {c}" for c in credite] + [""]
    r += parerea_controlorului(client, texte, durata_ore=d / 3600, rezolutie="x".join(wh[:2]))
    (out / "raport.md").write_text("\n".join(r) + "\n")

    raport["ok"] = all(v["ok"] for v in raport["verificari"])
    raport.update({"titlu": plan["titlu"], "slug": plan.get("slug", "clip"), "durata": round(d), "marime": mar,
                   "se_vede": plan.get("se_vede", ""), "credite": credite, "piese": len(bune_p), "poze": len(bune),
                   "sunet": plan["sunet"], "clipuri": nr_clipuri, "gata": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
    shutil.rmtree(work, ignore_errors=True)
    log("\nGATA:", out, "· verificări:", "toate trecute" if raport["ok"] else "unele au picat (vezi raport.md)")


if __name__ == "__main__":
    try:
        main()
    except BaseException as e:          # eroarea pe înțeles, pentru mesajul de pe GitHub
        if isinstance(e, SystemExit) and e.code in (0, None):
            raise
        import traceback
        out = next((sys.argv[i + 1] for i, x in enumerate(sys.argv[:-1]) if x == "--out"), None)
        if out:
            (START / out).mkdir(parents=True, exist_ok=True)
            text = str(e.code) if isinstance(e, SystemExit) else f"{type(e).__name__}: {e}"
            ((START / out) / "eroare.txt").write_text(
                text[:1500] + "\n\n" + "".join(traceback.format_exc()[-1200:]))
        raise
