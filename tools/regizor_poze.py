#!/usr/bin/env python3
"""Robotul foto care generează singur pozele: Regizorul de cadre + generatorul gratuit.

Pentru o temă (scrisă de tine sau luată din programul fabricii pe 60 de zile) robotul:
1. face lista de cadre: fiecare poză are alt unghi, alt obiectiv, altă lumină și altă compoziție, din codurile
   învățate din capturile Pinterest (tools/coduri_prompt.py), după regulile canalului (clar, fără ceață,
   fără oameni, fără text, culori vii, adâncime, un mic detaliu viu);
2. generează pozele GRATUIT, fără plată: FLUX prin Pollinations (fără cheie). Dacă există chei gratuite
   puse în secrete, încearcă întâi Cloudflare Workers AI (CF_ACCOUNT_ID + CF_API_TOKEN) sau Hugging Face (HF_TOKEN);
3. controlează fiecare poză (claritate, prea întunecată/albă, dubluri) și o mărește la 4K;
4. dacă niciun generator nu merge: caută poze reale cu aceleași cadre (agentul Fotograf) și le pune lumina
   cadrului cu Iluminatorul (tools/lumini.py).

  python3 tools/regizor_poze.py --tema "frozen waterfall in a pine forest" --n 8 --plan     # doar lista de cadre
  python3 tools/regizor_poze.py --zi 2026-12-29 --plan                                     # tema zilei din program
  python3 tools/regizor_poze.py --tema "lagună tropicală" --n 6 --genereaza --dir poze/    # face pozele
  python3 tools/regizor_poze.py --tema "..." --genereaza --vertical --dir short/            # 9:16 pentru Shorts
  python3 tools/regizor_poze.py --program                                                  # cadrele pentru tot programul
  python3 tools/regizor_poze.py --test                                                     # fără internet

Pozele generate cu AI: la YouTube bifezi „conținut modificat sau sintetic” = Da.
"""
import argparse
import hashlib
import io
import json
import os
import random
import re
import sys
import time
import urllib.parse
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coduri_prompt as cp  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
PROGRAM = REPO / "program-fabrica.json"
UA = {"User-Agent": "cadru-studio-robot-foto/1.0"}

# ---------------------------------------------------------------- ce știe regizorul

# fiecare unghi vine cu obiectivele care i se potrivesc (un macro nu se face din dronă)
UNGHIURI = {
    "/wideangle": ["/14mm", "/24mm", "/deepfocus"],
    "/birdseye": ["/24mm", "/deepfocus"],
    "/lowangle": ["/14mm", "/24mm"],
    "/eyelevel": ["/35mm", "/50mm", "/200mm", "/anamorphic"],
    "/closeup": ["/85mm", "/macro", "/shallowdof"],
    "/overhead": ["/24mm", "/35mm"],
    "/wormsview": ["/14mm"],
}
COMPOZITII = ["/leadinglines", "/framewithinframe", "/foregroundframe", "/depthshot", "/ruleofthirds",
              "/symmetrymirror", "/vanishingpoint", "/negativespace"]
LUMINI_ZI = ["/goldenhour", "/sunrise", "/lightburst", "/godrays", "/backlit", "/clearday", "/softlight",
             "/rainbowrefraction"]
LUMINI_NOAPTE = ["/starrysky", "/moonlight", "/bluehour", "/bokeh"]
NOAPTE = re.compile(r"night|aurora|northern lights|star|milky|moon|noapte|stele|înstelat|lun[aă]|auror", re.I)
APA = re.compile(r"lake|sea|ocean|lagoon|river|stream|waterfall|pond|lac|mare|lagun|râu|pârâu|cascad", re.I)
DETALII_VII = ["a few butterflies", "bees over the flowers", "birds flying far away", "gentle ripples on the water",
               "a dragonfly", "small fish under clear water", "a deer far in the distance", "fireflies"]
# lumina de cadru → efectul Iluminatorului pentru pozele reale de rezervă
LUMINA_LOCALA = {"/goldenhour": "aurie", "/lightburst": "stea", "/godrays": "raze",
                 "/rainbowrefraction": "curcubeu", "/bokeh": "bokeh", "/sunrise": "aurie"}
# cuvinte pentru căutarea de poze reale (Pexels, Unsplash) care seamănă cu cadrul
CAUTARE = {"/birdseye": "aerial", "/overhead": "aerial top view", "/closeup": "close up", "/lowangle": "low angle",
           "/wormsview": "low angle", "/goldenhour": "golden hour", "/sunrise": "sunrise", "/lightburst": "sun",
           "/godrays": "sun rays", "/starrysky": "night stars", "/moonlight": "moonlight", "/bluehour": "twilight",
           "/symmetrymirror": "reflection", "/leadinglines": "path"}
MISCARI_LINE = ["/dronepullaway", "/dollyin", "/aerialorbit", "/panright", "/tiltup", "/pedestalup",
                "/truckleft", "/steadicam"]   # mișcările liniștite din capturile 11, 17, 19 (pentru clipuri AI)
STILURI = sorted(k for k, v in cp.CODURI.items() if v[0] == "stil")
INTERZISE = {"/misty", "/smoke", "/fog", "/silhouette"}   # Igor vrea poze clare, luminoase


CEATA = re.compile(r"(?:\b(?:light|soft|thin|gentle|morning|early|rolling|low)\s+)*\b(?:mist|fog|haze)\b(?:\s+and\b)?"
                   r"|\b(?:misty|foggy|hazy)\s+|(?<![^\W\d_])(?:ceață|ceața|ceata|negură|negura)(?![^\W\d_])", re.I)


def fara_ceata(text):
    """Igor vrea poze clare: scoate ceața/negura din descriere (și din programul fabricii)."""
    pastrate = []                              # „no fog”, „haze-free” rămân: sunt chiar regula lui Igor

    def pastreaza(m):
        pastrate.append(m.group(0))
        return f"\x01{len(pastrate) - 1}\x01"
    t = re.sub(r"\b(?:no|without)\s+(?:mist|fog|haze)(?:\s+(?:or|and)\s+(?:mist|fog|haze))*\b|\b(?:mist|fog|haze)-free\b",
               pastreaza, text, flags=re.I)
    t = CEATA.sub("", t)
    t = re.sub(r"\b(cu|și|si)\s+(și|si)\b", r"\1", t)
    t = re.sub(r"\s+(with|and|cu|și|si)\s*(,|$)", r"\2", t)
    t = re.sub(r"\s*,(\s*,)+", ",", t)
    t = re.sub("\x01(\\d+)\x01", lambda m: pastrate[int(m.group(1))], t)
    return re.sub(r"\s{2,}", " ", t).strip(" ,")


def subiect_din_program(rand):
    """Din rândul programului scoate descrierea în engleză a pozelor (fără „photorealistic, no text”…)."""
    txt = rand.get("imagini", "")
    m = re.search(r"\)\s*:\s*|:\s+", txt)          # „5 poze 16:9 (și 9:16 pentru Short): …”
    txt = txt[m.end():] if m else txt
    txt = txt.split("—")[0]
    txt = re.sub(r",\s*(photorealistic|vivid colors|no people|no text)\b", "", txt, flags=re.I)
    return txt.strip(" ,.") or rand.get("tema", "")


def rand_program(zi):
    try:
        rows = json.loads(PROGRAM.read_text())["rows"]
    except (OSError, ValueError, KeyError) as e:
        sys.exit(f"Nu pot citi programul {PROGRAM}: {e}")
    for r in rows:
        if r.get("zi") == zi:
            return r
    sys.exit(f"Ziua {zi} nu e în program ({rows[0]['zi']} … {rows[-1]['zi']}).")


# Modul „personaje în mișcare” (miniaturi, Shorts, clipuri cu povești; NU pentru clipurile de relaxare ale canalului):
# fiecare cadru primește alt cod de acțiune, iar regula „fără oameni” se schimbă în „personajul cerut, clar, în mișcare”.
ACTIUNI = ["/freezeaction", "/motionblur", "/speedtrail", "/bulletfreeze", "/multifreeze", "/ghostmotion"]
POZE_PERSONAJE = ["mid-stride running pose", "jumping in mid-air", "turning around with hair and clothes in motion",
                  "dynamic low crouch, about to sprint", "reaching forward, full body in action",
                  "spinning with fabric swirling", "leaping over an obstacle", "walking fast, looking back over the shoulder"]


def plan_cadre(tema, n=8, samanta="", vertical=False, descrieri=None, stil="", personaje=False):
    """Lista de cadre. Aceeași temă + aceeași sămânță dau aceleași cadre (se poate reface la fel).
    descrieri: descrieri de poze deja scrise (ex. de planul Gemini al fabricii); regizorul le „îmbracă”.
    stil: un cod de stil (/papercraft, /isometric…) pentru miniaturi sau Shorts; fabrica nu-l folosește."""
    if stil and (stil not in cp.CODURI or cp.CODURI[stil][0] != "stil"):
        raise ValueError(f"stil necunoscut: {stil} (vezi coduri_prompt.py --lista stil)")
    rng = random.Random(hashlib.sha256(f"{tema}|{samanta}".encode()).hexdigest())
    fantezie = cp.LUMI_FANTASTICE.get(stil)
    lumini = LUMINI_NOAPTE[:] if NOAPTE.search(tema) or fantezie else LUMINI_ZI[:]
    unghiuri = list(UNGHIURI)
    rng.shuffle(unghiuri)
    rng.shuffle(lumini)
    comp = COMPOZITII[:]
    if not APA.search(tema):
        comp.remove("/symmetrymirror")      # oglindirea are nevoie de apă
    rng.shuffle(comp)
    detalii = DETALII_VII[:]
    if not APA.search(tema):
        detalii = [d for d in detalii if "water" not in d and "fish" not in d]
    if fantezie:
        detalii = fantezie[3][:]
    elif NOAPTE.search(tema):
        detalii = ["fireflies", "a shooting star", "a warm light in a far cabin window"]
    rng.shuffle(detalii)
    miscari = MISCARI_LINE[:]
    rng.shuffle(miscari)
    cadre, vazute = [], set()
    for i in range(n):
        u = unghiuri[i % len(unghiuri)]
        o = UNGHIURI[u][(i // len(unghiuri)) % len(UNGHIURI[u])]
        lum = lumini[i % len(lumini)]
        c = comp[i % len(comp)]
        if (u, lum) in vazute:                 # nu două poze cu același unghi și aceeași lumină
            lum = lumini[(i + 1) % len(lumini)]
        vazute.add((u, lum))
        coduri = [u, o, lum, c] + ([ACTIUNI[i % len(ACTIUNI)]] if personaje else [])
        subiect = fara_ceata((descrieri[i % len(descrieri)] if descrieri else tema).strip().rstrip(".")) \
            or "a clear sunny landscape"
        detaliu = detalii[i % len(detalii)] if u != "/birdseye" else ""
        if personaje:                          # personajul e subiectul: în fiecare cadru altă mișcare
            actiune_data = re.search(r"\b(running|jumping|dancing|walking|flying|swimming|leaping|spinning)\b", subiect)
            detaliu = "" if actiune_data and i % 2 == 0 else \
                POZE_PERSONAJE[(i + rng.randrange(len(POZE_PERSONAJE))) % len(POZE_PERSONAJE)]
        text = f"{subiect}, {detaliu}" if detaliu else subiect
        prompt, _ = cp.construieste(text + " " + " ".join(coduri + ([stil] if stil else [])))
        alte = [x for x in miscari if not fantezie or x != fantezie[2]]
        m = fantezie[2] if fantezie and i % 2 == 0 else alte[i % len(alte)]   # lumile fantastice: lent, înainte
        video, _ = cp.construieste(f"{text} {lum} {m} /seamlessloop", video=True)
        if fantezie:                           # lumile fantastice: stilul întâi (generatorul ascultă mai mult de început),
            stil_text = cp.CODURI[stil][1]     # culori vii și luminoase de vis, nu „realiste” și întunecate
            prompt = (f"{stil_text}, bright luminous glowing scene, " + prompt.replace(", " + stil_text, "")
                      .replace("natural realistic colors", "vivid saturated dreamlike colors"))
            video = f"{stil_text}, " + video.replace(", photorealistic", ", cinematic fantasy")
        if personaje:
            prompt = prompt.replace("no people unless asked", "the character clearly visible and sharp, natural anatomy, "
                                    "expressive dynamic pose, one moment of motion")
            video = video.replace("no people unless asked", "the character moving naturally")
        prompt, video = fara_ceata(prompt), fara_ceata(video)   # nici codurile nu aduc ceață (Igor: poze clare)
        prompt += ", " + ("9:16 vertical composition, subject in the upper third" if vertical else "16:9 landscape")
        cautare = " ".join(dict.fromkeys(w for w in [CAUTARE.get(u, ""), CAUTARE.get(lum, "")] if w))
        nucleu = re.split(r"\s+(?:with|surrounded|full of)\s+|,", fara_ceata(tema) or "landscape", maxsplit=1)[0]
        nucleu = " ".join(w for w in nucleu.split() if w.lower() not in ("a", "an", "the", "in", "of", "quiet"))[:40]
        cadre.append({"nr": i + 1, "coduri": coduri, "prompt": prompt,
                      "cautare": f"{nucleu} {cautare}".strip(), "lumina_locala": LUMINA_LOCALA.get(lum),
                      "miscare": m, "video": video, "stil": stil or None,
                      **({"sunet": fantezie[0], "muzica": fantezie[1]} if fantezie else {}),
                      "samanta": rng.randrange(1, 2 ** 31)})
    for c in cadre:
        assert not INTERZISE.intersection(c["coduri"]), c
    return cadre


# ---------------------------------------------------------------- generatoarele gratuite


MAX_RASPUNS = 40 * 1024 * 1024
POLL_PAUZA = 16          # Pollinations fără cont primește o cerere la ~15 secunde de la același calculator


class _FaraRedirect(urllib.request.HTTPRedirectHandler):
    """Cererile cu token nu urmează redirecționări, ca tokenul să nu ajungă la alt site."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.has_header("Authorization"):
            raise urllib.error.HTTPError(newurl, code, "redirecționare refuzată (cerere cu token)", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_DESCHIDE = urllib.request.build_opener(_FaraRedirect).open


def _cere(req, timeout=90):
    with _DESCHIDE(req, timeout=timeout) as r:
        tip = r.headers.get("Content-Type", "")
        date = r.read(MAX_RASPUNS + 1)
        if len(date) > MAX_RASPUNS:
            raise RuntimeError("răspuns prea mare (peste 40 MB)")
        return tip, date


def gen_pollinations(prompt, w, h, samanta):
    """FLUX gratuit, fără cheie (image.pollinations.ai). Pentru cine are un token gratuit: POLLINATIONS_TOKEN."""
    q = urllib.parse.urlencode({"width": w, "height": h, "seed": samanta, "nologo": "true", "model": "flux",
                                "enhance": "false", "safe": "true"})
    url = "https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt[:1500]) + "?" + q
    antet = dict(UA)
    if os.environ.get("POLLINATIONS_TOKEN"):
        antet["Authorization"] = "Bearer " + os.environ["POLLINATIONS_TOKEN"]
    tip, date = _cere(urllib.request.Request(url, headers=antet))
    if not tip.startswith("image/"):
        raise RuntimeError(f"Pollinations a răspuns {tip}: {date[:200]!r}")
    return date


def gen_cloudflare(prompt, w, h, samanta):
    """FLUX.1 schnell pe Cloudflare Workers AI (plan gratuit: ~10.000 neuroni pe zi)."""
    cont, tok = os.environ["CF_ACCOUNT_ID"], os.environ["CF_API_TOKEN"]
    url = f"https://api.cloudflare.com/client/v4/accounts/{cont}/ai/run/@cf/black-forest-labs/flux-1-schnell"
    corp = json.dumps({"prompt": prompt[:2000], "steps": 8, "seed": samanta}).encode()
    _, date = _cere(urllib.request.Request(url, corp, {**UA, "Authorization": f"Bearer {tok}",
                                                         "Content-Type": "application/json"}))
    import base64
    r = json.loads(date)
    if not r.get("success"):
        raise RuntimeError(f"Cloudflare: {r.get('errors')}")
    return base64.b64decode(r["result"]["image"])


def gen_huggingface(prompt, w, h, samanta):
    """FLUX.1 schnell prin Hugging Face (cont gratuit, HF_TOKEN; are o limită lunară mică)."""
    url = "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell"
    corp = json.dumps({"inputs": prompt[:2000], "parameters": {"width": min(w, 1440), "height": min(h, 1440),
                                                                "seed": samanta}}).encode()
    tip, date = _cere(urllib.request.Request(url, corp, {**UA, "Authorization": f"Bearer {os.environ['HF_TOKEN']}",
                                                           "Content-Type": "application/json"}))
    if not tip.startswith("image/"):
        raise RuntimeError(f"Hugging Face a răspuns {tip}: {date[:200]!r}")
    return date


def generatoare(ales="auto"):
    """Generatoarele gratuite disponibile, în ordinea în care se încearcă."""
    toate = [("cloudflare", gen_cloudflare, ("CF_ACCOUNT_ID", "CF_API_TOKEN")),
             ("huggingface", gen_huggingface, ("HF_TOKEN",)),
             ("pollinations", gen_pollinations, ())]
    if ales != "auto":
        toate = [g for g in toate if g[0] == ales]
    return [(nume, f) for nume, f, chei in toate if all(os.environ.get(k) for k in chei)]


# ---------------------------------------------------------------- control și mărire la 4K


def controleaza(date):
    """(ok, motiv, poza PIL). Aceleași idei ca la Iluminator: claritate, nici negru, nici alb."""
    from PIL import Image
    import lumini
    try:
        im = Image.open(io.BytesIO(date)).convert("RGB")
    except Exception as e:
        return False, f"nu e o poză ({e})", None
    an = lumini.analizeaza(im)
    if an["luminozitate"] < 25 or an["luminozitate"] > 240:
        return False, f"prea întunecată sau prea albă ({an['luminozitate']})", im
    if an["claritate"] < 30:
        return False, f"neclară ({an['claritate']})", im
    if an["saturatie"] < 0.08:
        return False, "fără culoare", im
    return True, "bună", im


def amprenta(im):
    """Amprentă mică (8x8) ca să nu păstrăm două poze aproape la fel."""
    import numpy as np
    g = np.asarray(im.convert("L").resize((9, 8)), dtype=np.int16)
    biti = (g[:, :-1] > g[:, 1:]).flatten()
    return sum(1 << i for i, b in enumerate(biti) if b)


def la_marime(im, w, h):
    """Decupează la proporție și mărește (Lanczos + puțină claritate). Marcat în raport ca „mărită”."""
    from PIL import ImageFilter, ImageOps
    mare = ImageOps.fit(im, (w, h), method=3)
    if im.width < w:
        mare = mare.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    return mare


# A doua părere (tools/a_doua_parere.py, Gemini gratuit): mâini, fețe, scris stricat. Pornită cu A_DOUA_PARERE=1
# și o cheie Gemini; la „refă” cadrul se mai generează o dată. Fără cheie sau cu cota plină: nu schimbă nimic.
A_DOUA_PARERE = os.environ.get("A_DOUA_PARERE") == "1"
PARERE_IN_PROMPT = "anatomically correct, natural proportions, no text, no letters, no watermark"
PRAG_OCHI = 55          # sub această notă a Ochiului, cadrul se mai generează o dată, cu prompt reparat
# ce adaugă robotul în prompt când Ochiul găsește o problemă (bucla „generează → critică → refă”)
OCHI_IN_PROMPT = {
    "niveluri": "full tonal range, deep blacks and bright clean highlights",
    "dominanta": "neutral true-to-life white balance",
    "vibranta": "rich vivid natural colors",
    "claritate": "tack-sharp, intricate fine detail",
    "adancime": "strong sense of depth with distinct foreground, midground and background",
    "lumina_spre_privire": "the brightest light falls on the main subject",
}


def ochiul(im, ref=None, putere=0.5):
    """Ochiul robotului pe o poză generată: taie logo-ul din colț, o notează și o repară blând.
    Întoarce (poza, analiza de dinainte, ce s-a făcut, nota de după)."""
    import ochi
    an = ochi.analizeaza(im)
    nou, facut, nota = ochi.repara_sigur(im, an, putere)
    if ref is not None:      # nota se ia înainte: o poză-model întunecată nu trebuie să ceară „mai multă lumină”
        nou = ochi.potriveste(nou, ref, 0.5)
        facut.append("culorile pozei-model")
    return nou, an, facut, nota


def genereaza_set(cadre, dest, w=3840, h=2160, generator="auto", pauza=3.0, log=print, buget=1500,
                  ochi_activ=True, ref=None):
    """Generează pozele cadrelor. Întoarce lista de poze bune (dict) și lista de probleme.
    Un generator care dă erori de 3 ori la rând e scos; după `buget` secunde se oprește (fabrica nu stă ore).
    Ochiul (tools/ochi.py) notează fiecare poză; sub PRAG_OCHI cadrul se refă o dată cu promptul reparat
    și se păstrează poza cu nota mai mare. `ref` = poza-model (PIL) ale cărei culori și lumină se preiau."""
    start = time.monotonic()
    erori_la_rand = {}
    ultima_poll, asteptari = -1e9, 0
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    gen = generatoare(generator)
    bune, probleme, vazute = [], [], []
    if not gen:
        return bune, ["niciun generator disponibil"]
    # generatorul lucrează la cel mult ~1920 px; mărim după
    gw, gh = (1920, 1080) if w >= h else (1080, 1920)
    for c in cadre:
        if time.monotonic() - start > buget:
            probleme.append(f"timpul de {buget:.0f} s s-a terminat; restul cadrelor nu s-au generat")
            break
        gen = [g for g in gen if erori_la_rand.get(g[0], 0) < 3]
        if not gen:
            probleme.append("toate generatoarele au dat erori de 3 ori la rând; mă opresc")
            break
        f = dest / f"ai_{c['nr']:02d}.jpg"
        if f.exists():
            continue                           # același cadru de două ori: nu-l refacem
        ok = False
        rezerva = None                         # (nota, poza, nume, prompt, analiza, făcut) a primei încercări slabe
        pedeapsa = 0                           # a doua părere a găsit un defect la rezervă: o socotim mai slabă
        for nume, fn in gen:
            incercare = -1
            prompt = c["prompt"]
            while incercare < 1:
                incercare += 1
                if nume == "pollinations" and not os.environ.get("POLLINATIONS_TOKEN"):
                    time.sleep(max(0, POLL_PAUZA - (time.monotonic() - ultima_poll)))   # fără cont: o cerere la ~15 s
                    ultima_poll = time.monotonic()
                try:
                    date = fn(prompt, gw, gh, c["samanta"] + incercare)
                except urllib.error.HTTPError as e:
                    if e.code in (402, 429) and asteptari < 4:   # prea repede: așteptăm, nu e o eroare a generatorului
                        asteptari += 1
                        probleme.append(f"cadrul {c['nr']} · {nume}: HTTP {e.code}, aștept {POLL_PAUZA * 2} s")
                        time.sleep(POLL_PAUZA * 2 * (pauza > 0))
                        incercare -= 1                    # așteptarea nu se socotește încercare
                        continue
                    erori_la_rand[nume] = erori_la_rand.get(nume, 0) + 1
                    probleme.append(f"cadrul {c['nr']} · {nume}: {str(e)[:160]}")
                    if erori_la_rand[nume] >= 3:
                        break
                    time.sleep(pauza * 2)
                    continue
                except Exception as e:
                    erori_la_rand[nume] = erori_la_rand.get(nume, 0) + 1
                    probleme.append(f"cadrul {c['nr']} · {nume}: {str(e)[:160]}")
                    if erori_la_rand[nume] >= 3:
                        break
                    time.sleep(pauza * 2)
                    continue
                bun, motiv, im = controleaza(date)
                if bun:
                    a = amprenta(im)
                    if any(bin(a ^ b).count("1") <= 6 for b in vazute):
                        bun, motiv = False, "seamănă prea mult cu altă poză"
                if not bun:
                    probleme.append(f"cadrul {c['nr']} · {nume}: respinsă, {motiv}")
                    continue
                erori_la_rand[nume] = 0
                an, facut, nota = None, [], None
                if ochi_activ:
                    try:
                        im, an, facut, nota = ochiul(im, ref)
                    except Exception as e:      # Ochiul nu oprește generarea; se vede în raport
                        probleme.append(f"cadrul {c['nr']} · Ochiul: {str(e)[:120]}")
                par = None
                if A_DOUA_PARERE and incercare == 0 and nota is not None and nota >= PRAG_OCHI:
                    try:
                        import a_doua_parere
                        par = a_doua_parere.parere(im)
                    except Exception as e:      # ca Ochiul: a doua părere nu oprește generarea
                        probleme.append(f"cadrul {c['nr']} · a doua părere: {type(e).__name__}")
                    if par and par["verdict"] == "refa":
                        rezerva, pedeapsa = (nota, im, nume, prompt, an, facut), 30
                        probleme.append(f"cadrul {c['nr']} · a doua părere: {'; '.join(par['probleme'][:3])}; refac")
                        prompt = c["prompt"] + ", " + PARERE_IN_PROMPT
                        continue
                if nota is not None and nota < PRAG_OCHI and incercare == 0:
                    rezerva = max(rezerva, (nota, im, nume, prompt, an, facut), key=lambda r: r[0] if r else -1)
                    extra = [OCHI_IN_PROMPT[k] for k in an["repara"] if k in OCHI_IN_PROMPT]
                    probleme.append(f"cadrul {c['nr']} · Ochiul: nota {nota}, refac cu „{', '.join(extra) or 'altă sămânță'}”")
                    prompt = c["prompt"] + (", " + ", ".join(extra) if extra else "")
                    continue
                if rezerva and nota is not None and rezerva[0] - pedeapsa > nota:
                    nota, im, nume, prompt, an, facut = rezerva
                rezerva, pedeapsa = None, 0
                vazute.append(amprenta(im))
                la_marime(im, w, h).save(f, quality=93, subsampling=0)
                bune.append({"fisier": f, "cadru": c["nr"], "coduri": c["coduri"], "generator": nume,
                             "prompt": prompt, "marita": im.width < w, "tip": "poza", "ai": True,
                             **({"ochi": {"nota_inainte": an["nota"], "nota": nota, "reparat": facut,
                                          "probleme": an["probleme"][:4]}} if an else {}),
                             **({"a_doua_parere": par["probleme"][:4] or "nimic ciudat"} if par else {})})
                log(f"   cadrul {c['nr']}: {' '.join(c['coduri'])} → {f.name} ({nume})"
                    + (f" · Ochiul {an['nota']}→{nota}" if an else ""))
                ok = True
                break
            if ok:
                break
        if not ok and rezerva:                 # a doua încercare n-a mers: păstrăm prima poză, reparată cât s-a putut
            nota, im, nume, prompt, an, facut = rezerva
            vazute.append(amprenta(im))
            la_marime(im, w, h).save(f, quality=93, subsampling=0)
            bune.append({"fisier": f, "cadru": c["nr"], "coduri": c["coduri"], "generator": nume, "prompt": prompt,
                         "marita": im.width < w, "tip": "poza", "ai": True,
                         "ochi": {"nota_inainte": an["nota"], "nota": nota, "reparat": facut, "probleme": an["probleme"][:4]}})
        time.sleep(pauza)
    return bune, probleme


def rezerva_reale(cadre, dest, n, calitate="4k", vertical=False, log=print):
    """Fără generator: poze reale libere (Fotograf) cu căutările cadrelor + lumina cadrului (Iluminator)."""
    import fotograf
    import lumini
    cautari = list(dict.fromkeys(c["cautare"] for c in cadre))
    rez = fotograf.aduna(cautari, Path(dest), n, tip="poze", calitate=calitate,
                         orientare="portrait" if vertical else "landscape")
    bune = []
    for r, c in zip(rez, cadre * 4):
        f = Path(r["fisier"])
        if c.get("lumina_locala") and c["lumina_locala"] not in lumini.FABRICA_INTERZISE:
            try:
                lumini.aplica_fisier(f, f, c["lumina_locala"], putere=0.8)
            except Exception as e:
                log(f"   Iluminator: {f.name} rămâne fără efect ({e})")
        bune.append({"fisier": f, "credit": r.get("credit"), "id": r.get("id"), "tip": "poza",
                     "amprenta": r.get("amprenta"), "cadru": c["nr"], "coduri": c["coduri"], "ai": False})
    return bune


def foaie_contact(poze, iesire, latime=480):
    """O singură imagine cu toate pozele și codurile lor, ca Igor să vadă repede ce a ieșit."""
    from PIL import Image, ImageDraw, ImageOps
    if not poze:
        return None
    col = 3
    hh = int(latime * 9 / 16)
    rand = (len(poze) + col - 1) // col
    f = Image.new("RGB", (latime * col, hh * rand), (12, 12, 12))
    dr = ImageDraw.Draw(f)
    for i, p in enumerate(poze):
        im = ImageOps.fit(Image.open(p["fisier"]).convert("RGB"), (latime, hh))
        x, y = (i % col) * latime, (i // col) * hh
        f.paste(im, (x, y))
        t = " ".join(p.get("coduri", []))
        dr.rectangle([x, y + hh - 22, x + latime, y + hh], fill=(0, 0, 0))
        dr.text((x + 6, y + hh - 18), t, fill=(255, 255, 255))
    f.save(iesire, quality=88)
    return iesire


def exporta_pentru_site(iesire=REPO / "fabrica" / "robot-foto.json"):
    """Ce știe regizorul, pentru Cadru Studio (fila Galerie → Robot foto) și pentru Kitty."""
    folosite = set(UNGHIURI) | {o for v in UNGHIURI.values() for o in v} | set(COMPOZITII) | set(LUMINI_ZI) \
        | set(LUMINI_NOAPTE)
    date = {"unghiuri": UNGHIURI, "compozitii": COMPOZITII, "lumini_zi": LUMINI_ZI, "lumini_noapte": LUMINI_NOAPTE,
            "detalii": DETALII_VII, "noapte": NOAPTE.pattern, "ceata": CEATA.pattern.replace("[^\\W\\d_]", "\\p{L}"), "apa": APA.pattern,
            "texte": {c: cp.CODURI[c][1] for c in sorted(folosite)},
            "ro": {c: cp.CODURI[c][2].replace(" ★", "") for c in sorted(folosite)},
            "calitate": cp.CALITATE_POZA,
            "miscari": MISCARI_LINE, "stiluri": STILURI,
            "texte_extra": {c: cp.CODURI[c][1] for c in MISCARI_LINE + STILURI + ["/seamlessloop"]},
            "ro_extra": {c: cp.CODURI[c][2].replace(" ★", "") for c in MISCARI_LINE + STILURI},
            "calitate_video": cp.CALITATE_VIDEO,
            "lumi_fantastice": {c: {"sunet": s, "muzica": m, "miscare": mi, "detalii": d}
                                for c, (s, m, mi, d) in cp.LUMI_FANTASTICE.items()},
            "capturi": [{"nr": n, "titlu": t, "categorii": c, "cum": h} for n, t, c, h in cp.CAPTURI],
            "unghi_vedere": cp.UNGHI_VEDERE, "rezolutii": cp.REZOLUTII}
    Path(iesire).write_text(json.dumps(date, ensure_ascii=False, indent=1) + "\n")
    return iesire


# ---------------------------------------------------------------- linia de comandă


def natura_sunete():
    import natura
    return natura.SUNETE


def test():
    global POLL_PAUZA, generatoare
    t = "a frozen waterfall in a quiet pine forest"
    a, b = plan_cadre(t, 8, "2026-12-11"), plan_cadre(t, 8, "2026-12-11")
    assert a == b, "aceeași temă și zi trebuie să dea aceleași cadre"
    assert plan_cadre(t, 8, "2026-12-12") != a, "altă zi trebuie să dea alte cadre"
    assert len({c["coduri"][0] for c in a}) >= 6, "unghiurile trebuie să varieze"
    assert len({(c["coduri"][0], c["coduri"][2]) for c in a}) == 8, "fără două cadre cu același unghi și lumină"
    for c in a:
        assert "no people" in c["prompt"] and "4K" in c["prompt"] and "fog" not in c["prompt"].lower(), c["prompt"]
    noapte = plan_cadre("starry night over a mountain lake", 6, "x")
    assert all(c["coduri"][2] in LUMINI_NOAPTE for c in noapte), "noaptea are lumini de noapte"
    assert "9:16" in plan_cadre(t, 1, "x", vertical=True)[0]["prompt"]
    imb = plan_cadre(t, 2, "x", descrieri=["icicles glowing turquoise at the base of the falls"])
    assert imb[0]["prompt"].startswith("icicles glowing turquoise"), imb[0]["prompt"]
    rand = json.loads(PROGRAM.read_text())["rows"][0]
    s = subiect_din_program(rand)
    assert s and "photorealistic" not in s and "no people" not in s and "9:16" not in s and "Short" not in s, s
    assert len(a[0]["cautare"].split()) <= 9, a[0]["cautare"]
    x = fara_ceata("a calm mountain lake with light morning mist and snowy peaks")
    assert x == "a calm mountain lake with snowy peaks", x
    assert fara_ceata("misty pine forest at dawn") == "pine forest at dawn", fara_ceata("misty pine forest at dawn")
    assert fara_ceata("a river with fog") == "a river", fara_ceata("a river with fog")
    assert fara_ceata("crystal clear, no fog, sharp") == "crystal clear, no fog, sharp", fara_ceata("crystal clear, no fog, sharp")
    assert fara_ceata("lake, with fog, at dawn") == "lake, at dawn", fara_ceata("lake, with fog, at dawn")
    def stricat(prompt, w, h, samanta):
        stricat.n += 1
        raise RuntimeError("generator căzut")
    stricat.n = 0
    import tempfile
    vechi = generatoare
    generatoare = lambda ales="auto": [("stricat", stricat)]  # noqa: E731
    try:
        with tempfile.TemporaryDirectory() as d:
            b, pr = genereaza_set(a[:5], d, 640, 360, pauza=0, log=lambda *x: None)
        assert not b and stricat.n == 3 and "3 ori" in pr[-1], (stricat.n, pr)
    finally:
        generatoare = vechi
    x = fara_ceata("lac de munte cu ceață și brazi")
    assert x == "lac de munte cu brazi", x
    assert "fog" not in plan_cadre("fog", 1, "x")[0]["prompt"].lower()
    for tema_t in (t, "pine forest at sunrise", "mountain lake", "tropical beach"):   # nici codurile de lumină nu aduc ceață
        for c in plan_cadre(tema_t, 8, "2026-12-29"):
            assert not CEATA.search(c["prompt"]) and not CEATA.search(c["video"]), (c["coduri"], c["prompt"])
    assert "mist" not in plan_cadre("a lake with light morning mist and snowy peaks", 1, "x")[0]["prompt"]
    assert all("single continuous shot" in c["video"] and c["miscare"] in MISCARI_LINE for c in a)
    assert len({c["miscare"] for c in a}) >= 6, "mișcările video trebuie să varieze"
    for cod, (sunet, muzica, _, detalii) in cp.LUMI_FANTASTICE.items():   # toate lumile fantastice
        for c in plan_cadre("quiet valley", 4, "y", stil=cod):
            assert c["coduri"][2] in LUMINI_NOAPTE and "natural realistic" not in c["prompt"], (cod, c)
            assert c["sunet"] == sunet and c["muzica"] == muzica and cp.CODURI[cod][1] in c["video"], cod
            assert sunet is None or sunet in natura_sunete(), (cod, sunet)
            assert c["coduri"][0] == "/birdseye" or any(d in c["prompt"] for d in detalii), cod
    pers = plan_cadre("a woman running between giant glass bottles", 6, "x", vertical=True, personaje=True)
    assert all("no people" not in c["prompt"] and "character clearly visible" in c["prompt"] for c in pers), pers[0]
    assert len({c["coduri"][4] for c in pers}) == 6, "fiecare cadru altă acțiune"
    assert len({c["prompt"].split(", ")[1] for c in pers}) >= 3, "mișcările personajului trebuie să varieze"
    fz = plan_cadre("mountain lake", 3, "x", stil="/cosmicnight")    # lume fantastică: noapte, culori vii, sunet + muzică
    assert all(c["coduri"][2] in LUMINI_NOAPTE and c["sunet"] == "lac" and c["muzica"] == "terapeutic" for c in fz), fz
    assert "vivid saturated" in fz[0]["prompt"] and "natural realistic" not in fz[0]["prompt"]
    assert fz[0]["prompt"].startswith(cp.CODURI["/cosmicnight"][1]) and fz[0]["prompt"].count("sapphire") == 1
    assert fz[0]["miscare"] == "/dollyin" and "sapphire" in fz[0]["video"]
    st = plan_cadre(t, 2, "x", stil="/papercraft")
    assert "paper-cut" in st[0]["prompt"] and "paper-cut" not in a[0]["prompt"]
    try:
        plan_cadre(t, 1, "x", stil="/godrays")
        raise AssertionError("un cod de lumină nu e stil")
    except ValueError:
        pass
    # generator fals: verifică controlul, mărirea la 4K și dublurile, fără internet
    from PIL import Image
    import numpy as np
    original = generatoare

    def fals(prompt, w, h, samanta):
        rng = np.random.default_rng(samanta)
        x = np.linspace(0, 1, w)[None, :, None]
        y = np.linspace(0, 1, h)[:, None, None]
        a = (rng.uniform(20, 230, 3) * (1 - y) + rng.uniform(20, 230, 3) * y) * (0.5 + rng.uniform(-0.4, 0.8) * x)
        for _ in range(6):   # pete diferite la fiecare poză, ca să nu semene între ele
            cx, cy, r = rng.uniform(0, 1), rng.uniform(0, 1), rng.uniform(0.05, 0.25)
            a = a + 90 * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / r ** 2) * rng.uniform(-1, 1, 3)
        a = a + rng.normal(0, 25, (h, w, 3))
        b = io.BytesIO()
        Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(b, "JPEG")
        return b.getvalue()
    generatoare = lambda ales="auto": [("fals", fals)]  # noqa: E731
    try:
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            bune, prob = genereaza_set(a[:3], d, 1280, 720, pauza=0, log=lambda *x: None)
            assert len(bune) == 3, prob
            assert Image.open(bune[0]["fisier"]).size == (1280, 720)
            assert foaie_contact(bune, Path(d) / "foaie.jpg")
    finally:
        generatoare = original
    def plin(prompt, w, h, samanta):          # Pollinations „prea repede” (402) de două ori, apoi merge
        plin.n += 1
        if plin.n <= 2:
            raise urllib.error.HTTPError("u", 402, "Payment Required", {}, None)
        return fals(prompt, w, h, samanta)
    plin.n = 0
    vechea_pauza, POLL_PAUZA = POLL_PAUZA, 0
    generatoare = lambda ales="auto": [("pollinations", plin)]  # noqa: E731
    try:
        with tempfile.TemporaryDirectory() as d:
            b, pr = genereaza_set(a[:2], d, 640, 360, pauza=0, log=lambda *x: None)
        assert len(b) == 2 and any("402" in p for p in pr), (b, pr)
    finally:
        generatoare, POLL_PAUZA = original, vechea_pauza
    # bucla Ochiului: nota slabă → se refă o dată cu promptul reparat; se păstrează poza cu nota mai mare
    global ochiul
    vechiul_ochi, note, prompturi = ochiul, [], []

    def ochi_fals(im, ref=None, putere=0.5):
        n = note.pop(0)
        return im, {"nota": n, "repara": ["vibranta", "claritate"], "probleme": ["culori stinse"]}, ["vibranta"], n + 5

    def retine(prompt, w, h, samanta):
        prompturi.append(prompt)
        return fals(prompt, w, h, samanta)
    generatoare = lambda ales="auto": [("fals", retine)]  # noqa: E731
    ochiul = ochi_fals
    try:
        with tempfile.TemporaryDirectory() as d:
            note[:] = [30, 80]
            b, pr = genereaza_set(a[:1], d, 640, 360, pauza=0, log=lambda *x: None)
            assert len(b) == 1 and b[0]["ochi"]["nota"] == 85 and len(prompturi) == 2, (b, pr)
            assert OCHI_IN_PROMPT["vibranta"] in prompturi[1] and OCHI_IN_PROMPT["vibranta"] not in prompturi[0]
            assert any("Ochiul: nota 35" in p for p in pr), pr
        with tempfile.TemporaryDirectory() as d:
            note[:] = [40, 10]                 # a doua e mai slabă: rămâne prima
            b, pr = genereaza_set(a[1:2], d, 640, 360, pauza=0, log=lambda *x: None)
            assert len(b) == 1 and b[0]["ochi"]["nota"] == 45 and b[0]["prompt"] == a[1]["prompt"], b
        # a doua părere (Gemini, aici falsă): „refă” la prima → se refă cu promptul anatomic; nota bună nu ajunge
        global A_DOUA_PARERE
        import a_doua_parere
        vechea_parere, vechi_ad = a_doua_parere.parere, A_DOUA_PARERE
        raspunsuri = [{"verdict": "refa", "probleme": ["mâini sau degete greșite (mare)"]},
                      {"verdict": "bun", "probleme": []}]
        a_doua_parere.parere, A_DOUA_PARERE = (lambda im, text_asteptat=None: raspunsuri.pop(0)), True
        try:
            with tempfile.TemporaryDirectory() as d:
                note[:], prompturi[:] = [80, 70], []
                b, pr = genereaza_set(a[2:3], d, 640, 360, pauza=0, log=lambda *x: None)
                assert len(b) == 1 and len(prompturi) == 2 and PARERE_IN_PROMPT in prompturi[1], (b, prompturi)
                assert b[0]["ochi"]["nota"] == 75 and len(raspunsuri) == 1, (b, raspunsuri)   # a doua oară nu mai întreabă (cota)
                assert any("a doua părere: mâini" in p for p in pr), pr
        finally:
            a_doua_parere.parere, A_DOUA_PARERE = vechea_parere, vechi_ad
    finally:
        generatoare, ochiul = original, vechiul_ochi
    import ochi                                # Ochiul adevărat taie logo-ul „pollinations.ai” din colț
    cu_logo = Image.open(io.BytesIO(fals("x", 960, 540, 3))).filter(__import__("PIL.ImageFilter").ImageFilter.GaussianBlur(2))
    from PIL import ImageDraw
    dr = ImageDraw.Draw(cu_logo)
    for i in range(14):
        dr.text((960 - 190 + i * 12, 540 - 20), "W", fill=(255, 255, 255))
    nou, an, facut, nota = ochiul(cu_logo)
    assert an["semne"] and "taie_colt" in facut and nou.size == cu_logo.size and not ochi.semne_in_colturi(nou), (an["semne"], facut)
    fis = REPO / "fabrica" / "robot-foto.json"
    if fis.exists():
        import tempfile
        with tempfile.NamedTemporaryFile("r", suffix=".json") as t:
            exporta_pentru_site(t.name)
            assert json.loads(Path(t.name).read_text()) == json.loads(fis.read_text()), \
                "fabrica/robot-foto.json e vechi: rulează python3 tools/regizor_poze.py --exporta"
    print(f"TEST OK: cadre variate ({len({c['coduri'][0] for c in a})} unghiuri, "
          f"{len({c['coduri'][2] for c in a})} lumini), noapte, vertical, program, generator fals → 3 poze, "
          f"Ochiul: refacere la notă slabă + logo tăiat, a doua părere: refacere la mâini greșite")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tema", default="", help="subiectul (orice limbă; engleza dă rezultate mai bune)")
    ap.add_argument("--zi", default="", help="ziua din programul fabricii (AAAA-LL-ZZ)")
    ap.add_argument("--n", type=int, default=8)
    ap.add_argument("--vertical", action="store_true", help="9:16 pentru Shorts")
    ap.add_argument("--plan", action="store_true", help="doar lista de cadre (JSON)")
    ap.add_argument("--program", action="store_true", help="cadrele pentru toate zilele programului")
    ap.add_argument("--genereaza", action="store_true")
    ap.add_argument("--generator", default="auto", choices=["auto", "pollinations", "cloudflare", "huggingface"])
    ap.add_argument("--calitate", default="4k", choices=["4k", "1080p"])
    ap.add_argument("--fara-rezerva", action="store_true", help="nu căuta poze reale dacă generatorul nu merge")
    ap.add_argument("--dir", default="poze_robot")
    ap.add_argument("--exporta", action="store_true", help="scrie fabrica/robot-foto.json pentru Cadru Studio și Kitty")
    ap.add_argument("--stil", default="", help="cod de stil pentru miniaturi/Shorts, ex. /papercraft (nu în fabrică)")
    ap.add_argument("--personaje", action="store_true",
                    help="personaje în mișcare (aleargă, sar, se întorc), fiecare cadru altă acțiune; pentru miniaturi/Shorts")
    ap.add_argument("--iluminator", action="store_true",
                    help="pune și efectul local de lumină al cadrului (lumini.py) pe pozele AI")
    ap.add_argument("--capturi", action="store_true", help="manualul: ce a învățat robotul din cele 20 de capturi")
    ap.add_argument("--referinta", default="", help="poză-model: robotul îi ia culorile, lumina și cuvintele de prompt")
    ap.add_argument("--fara-ochi", action="store_true", help="nu nota și nu repara pozele cu Ochiul (tools/ochi.py)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if a.capturi:
        for n, t, c, h in cp.CAPTURI:
            print(f"{n:2d}. {t}\n    → {h}")
        return
    if a.exporta:
        print(exporta_pentru_site())
        return
    if a.program:
        rows = json.loads(PROGRAM.read_text())["rows"]
        tot = [{"zi": r["zi"], "tema": r["tema"],
                "cadre": [{"coduri": c["coduri"], "prompt": c["prompt"]}
                          for c in plan_cadre(subiect_din_program(r), 6, r["zi"], vertical="Short" in r["format"])]}
               for r in rows]
        print(json.dumps(tot, ensure_ascii=False, indent=1))
        return
    samanta, tema = a.zi, a.tema
    if a.zi and not tema:
        tema = subiect_din_program(rand_program(a.zi))
    if not tema:
        sys.exit("Spune --tema \"…\" sau --zi AAAA-LL-ZZ (vezi --help).")
    try:
        cadre = plan_cadre(tema, a.n, samanta or time.strftime("%Y-%m-%d"), a.vertical, stil=a.stil, personaje=a.personaje)
    except ValueError as e:
        sys.exit(str(e))
    if a.plan or not a.genereaza:
        print(json.dumps(cadre, ensure_ascii=False, indent=1))
        return
    w, h = (3840, 2160) if a.calitate == "4k" else (1920, 1080)
    if a.vertical:
        w, h = h, w
    ref = None
    if a.referinta:
        import ochi
        try:
            ref = ochi.deschide(a.referinta)
        except Exception as e:
            sys.exit(f"Poza-model nu se poate deschide: {e}")
        cuv = ochi.cuvinte_prompt(ochi.analizeaza(ref))
        for c in cadre:
            c["prompt"] = f"{c['prompt']}, {cuv}"
        print(f"Poza-model: {cuv}")
    print(f"Tema: {tema} · {len(cadre)} cadre · generatoare: {[g[0] for g in generatoare(a.generator)] or 'niciunul'}")
    t0 = time.monotonic()
    bune, probleme = genereaza_set(cadre, a.dir, w, h, a.generator, ochi_activ=not a.fara_ochi, ref=ref)
    rest = 1500 - (time.monotonic() - t0)              # tot jobul încape în cele 45 de minute de pe GitHub
    oprit = any(p.startswith(("niciun generator", "toate generatoarele")) for p in probleme)
    if len(bune) < len(cadre) and a.stil in cp.LUMI_FANTASTICE and rest > 120 and not oprit:
        # o lume fantastică nu se poate înlocui cu o poză reală: mai încerc o dată cadrele lipsă, cu altă sămânță
        facute = {p["cadru"] for p in bune}
        lipsa = [{**c, "samanta": c["samanta"] + 7} for c in cadre if c["nr"] not in facute]
        print(f"Generatorul a dat {len(bune)} din {len(cadre)}; mai încerc {len(lipsa)} cadre în {rest:.0f} s "
              f"(fără poze reale la stilul {a.stil}).")
        b2, p2 = genereaza_set(lipsa, a.dir, w, h, a.generator, buget=rest, ochi_activ=not a.fara_ochi, ref=ref)
        bune, probleme = sorted(bune + b2, key=lambda p: p["cadru"]), probleme + p2
    if a.iluminator:
        import lumini
        dupa_nr = {c["nr"]: c for c in cadre}
        for p in bune:
            ef = dupa_nr[p["cadru"]].get("lumina_locala")
            if ef and ef not in lumini.FABRICA_INTERZISE:
                try:
                    lumini.aplica_fisier(p["fisier"], p["fisier"], ef, putere=0.7)
                    p["efect"] = ef
                except Exception as e:
                    probleme.append(f"Iluminator pe {Path(p['fisier']).name}: {e}")
    if len(bune) < len(cadre) and a.stil in cp.LUMI_FANTASTICE:
        probleme.append(f"stilul {a.stil}: {len(cadre) - len(bune)} cadre fără poză (nu punem poze reale în locul unei lumi fantastice)")
    elif len(bune) < len(cadre) and not a.fara_rezerva:
        print(f"Generatorul a dat {len(bune)} din {len(cadre)}; completez cu poze reale + Iluminator.")
        try:
            bune += rezerva_reale(cadre[len(bune):], a.dir, len(cadre) - len(bune), a.calitate, a.vertical)
        except Exception as e:
            probleme.append(f"rezerva cu poze reale: {e}")
    for p in probleme:
        print("  !", p, file=sys.stderr)
    foaie = foaie_contact(bune, Path(a.dir) / "foaie.jpg")
    (Path(a.dir) / "cadre.json").write_text(json.dumps(
        {"tema": tema, "video": [{"cadru": c["nr"], "miscare": c["miscare"], "prompt": c["video"]} for c in cadre],
         "poze": [{k: str(v) if isinstance(v, Path) else v for k, v in p.items()} for p in bune],
         "probleme": probleme}, ensure_ascii=False, indent=1))
    print(f"Gata: {len(bune)} poze în {a.dir}" + (f", foaia {foaie}" if foaie else ""))
    if not bune:
        sys.exit(1)


if __name__ == "__main__":
    main()
