#!/usr/bin/env python3
"""
fabrica_explicativ.py - Shorturi explicative de tehnologie, în stil infografic (vertical 1080x1920, sub 59 s).

Subiectele și faptele verificate sunt în program-explicative.json (aceleași idei ca butoanele din Cadru Studio → Scenarii).
  1. Scenariul (Gemini): cârlig, ce este, 3 pași, avantaje, sfaturi, concluzie; o a doua trecere îl verifică cu faptele.
  2. Vocea: Gemini TTS. Dacă nu merge, clipul iese fără voce, cu textul pe ecran și muzică (scrie în raport).
  3. Pozele: Unsplash (verticale, gratuite) sau generate cu Gemini; controlul: clare, fără oameni, fără logo-uri, fără text.
  4. Muzica: o piesă calmă cu Lyria, încet sub voce.
  5. Montajul (OpenCV): panouri grafit cu turcoaz, lime și chihlimbar; titlu, poză cu zoom lent, subtitrare, bară de progres.
  6. Controlul: durata, 1080x1920, volumul, fără ecran negru, textele.
Livrabile: short.mp4, miniatura.jpg, poze.jpg, texte.txt (titlu, descriere EN + RO, etichete, scenariul), raport.md, rezultat.json.

  export GEMINI_API_KEY=...  UNSPLASH_ACCESS_KEY=...
  python3 tools/fabrica_explicativ.py --out iesire              # următorul subiect nefăcut din program
  python3 tools/fabrica_explicativ.py --nr 3 --out iesire       # subiectul 3
  python3 tools/fabrica_explicativ.py --test --out /tmp/expl    # fără chei și fără internet
"""
import argparse
import base64
import json
import os
import random
import re
import shutil
import subprocess
import sys
import urllib.parse
from argparse import Namespace
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

AICI = Path(__file__).resolve().parent
REPO = AICI.parent
sys.path.insert(0, str(AICI))
import fabrica as fb  # noqa: E402  (aceleași unelte ca fabrica de clipuri relaxante)

PROGRAM = REPO / "program-explicative.json"
W, H, FPS = 1080, 1920, 30
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
ACCENTE = [(34, 211, 238), (163, 230, 53), (251, 191, 36)]      # turcoaz, lime, chihlimbar (RGB); fără violet și albastru închis
CARD = (60, 560, 960, 720)                                       # x, y, lățime, înălțime: fereastra cu poza
VOCE = os.environ.get("FABRICA_VOCE", "Charon")
# lista de modele de la Google nu le arată mereu pe cele de voce: le încercăm pe rând, cel mai nou primul
TTS_MODELE = [m for m in [os.environ.get("FABRICA_TTS_MODEL"), "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"] if m]
CTA_FINAL = "Follow for more simple tech explainers"
ETICHETE_SCENE = ["", "WHAT IT IS", "STEP 1", "STEP 2", "STEP 3", "BENEFITS", "TIPS", "TAKEAWAY"]
log, run, durata, probe = fb.log, fb.run, fb.durata, fb.probe


# ----------------------------------------------------------------------------
# 0. Ce subiect facem
# ----------------------------------------------------------------------------
def alege_subiect(nr):
    prog = json.loads(PROGRAM.read_text())
    rows = sorted(prog["rows"], key=lambda r: r["nr"])
    if nr:
        return next((r for r in rows if r["nr"] == nr), None), prog
    ist_f = REPO / "fabrica" / "istoric.json"
    ist = json.loads(ist_f.read_text()) if ist_f.exists() else []
    facute = {x.get("program_nr") for x in ist if x.get("format") == "explicativ"}
    return next((r for r in rows if r["nr"] not in facute), None), prog


# ----------------------------------------------------------------------------
# 1. Scenariul și verificarea faptelor
# ----------------------------------------------------------------------------
def scenariul(client, rand):
    prompt = f"""You write a YouTube Shorts script: a tech explainer in the style of an infographic read aloud, for a general audience.
Topic (in Romanian): {rand['subiect']}
Verified facts (in Romanian, December 2026). Use only these numbers and dates; do not add other figures: {rand['fapte']}
Language of the video: English.

Return ONLY JSON:
{{"titlu": "...", "titlu_ro": "...", "slug": "...",
 "scene": [{{"eticheta": "...", "titlu_ecran": "...", "narare": "...", "cautare": "...", "prompt_imagine": "..."}}],
 "descriere": "...", "descriere_ro": "...", "etichete": ["..."], "hashtaguri": ["..."], "comentariu": "..."}}

Rules:
- exactly 8 scenes in this order: 1 hook (a surprising question or fact), 2 what it is, 3-5 how it works in three steps, 6 benefits, 7 practical tips, 8 short takeaway.
- eticheta, in this order: "", "WHAT IT IS", "STEP 1", "STEP 2", "STEP 3", "BENEFITS", "TIPS", "TAKEAWAY".
- titlu_ecran: the on-screen headline, at most 5 words.
- narare: one spoken sentence, 8 to 18 words; the 8 sentences together 100 to 125 words, so they fit in about 50 seconds.
- write numbers as digits with their unit (340–550 km, 20–40 ms, 2.4 GHz), because the sentence is also shown on screen.
- cautare: an Unsplash search for a photo that shows the idea: 2 to 4 English words, things and places, no people, no brand or product names.
- prompt_imagine: an English prompt for an AI image of the same idea: clean, modern, bright vivid colors, no people, no text, no logos.
- no exact prices, no advertising for companies or brands, no promises; nothing about holidays (Christmas, New Year, Halloween and the like).
- titlu: a catchy, honest English title, at most 70 characters, without "#shorts"; titlu_ro: the same title in Romanian.
- slug: 2 to 4 lowercase English words joined with hyphens.
- descriere: 2 or 3 English sentences with the key idea; descriere_ro: their Romanian translation.
- etichete: 12 to 15 English YouTube tags; hashtaguri: 3 hashtags; comentariu: a friendly English question for the pinned comment."""
    for _ in range(3):
        plan = fb.cere_json(client, prompt)
        sc = plan.get("scene") or []
        gasit = fb.INTERZIS.search(json.dumps(plan, ensure_ascii=False))
        if len(sc) == 8 and all(s.get("narare") and s.get("titlu_ecran") for s in sc) and not gasit:
            return plan
        prompt += "\nIMPORTANT: exactly 8 scenes, each with titlu_ecran and narare" + (f"; do not use the word „{gasit.group(0)}”." if gasit else ".")
    raise RuntimeError("Gemini nu a dat un scenariu bun cu 8 scene.")


def verifica_faptele(client, rand, plan):
    """A doua trecere: verifică fiecare propoziție cu faptele și corectează ce e greșit, depășit sau nesigur."""
    scene = [{k: s.get(k, "") for k in ("eticheta", "titlu_ecran", "narare", "cautare", "prompt_imagine")} for s in plan["scene"]]
    prompt = f"""Check this tech explainer script against the verified facts and against well-established knowledge.
Verified facts (Romanian, December 2026): {rand['fapte']}
Script scenes (JSON): {json.dumps(scene, ensure_ascii=False)}
Return ONLY JSON {{"probleme": ["each problem found, short, in Romanian"], "scene": [the same 8 scenes with the same keys, corrected]}}.
Fix any wrong, outdated or uncertain number, date or version, any exact price and any advertising for a brand.
Keep each narare one sentence of 8 to 18 words. If nothing is wrong, probleme is [] and the scenes stay unchanged."""
    try:
        v = fb.cere_json(client, prompt)
    except Exception as e:
        return [f"verificarea nu a mers: {e}"], False
    noi = v.get("scene") or []
    if len(noi) == 8 and all(s.get("narare") and s.get("titlu_ecran") for s in noi):
        for vechi, nou in zip(plan["scene"], noi):
            vechi.update({k: nou[k] for k in ("titlu_ecran", "narare") if nou.get(k)})
    return [str(p) for p in (v.get("probleme") or [])], True


# ----------------------------------------------------------------------------
# 2. Vocea (Gemini TTS)
# ----------------------------------------------------------------------------
def modele_tts(client):
    try:
        nume = [str(getattr(m, "name", "")).replace("models/", "") for m in client.models.list()]
        gasite = sorted((n for n in nume if "tts" in n), key=lambda n: (fb._versiune(n), "flash" in n), reverse=True)
    except Exception:
        gasite = []
    env = [m for m in [os.environ.get("FABRICA_TTS_MODEL")] if m]
    return list(dict.fromkeys(env + sorted(set(gasite) | set(TTS_MODELE[len(env):]), key=lambda n: (fb._versiune(n), "flash" in n), reverse=True)))


def voce_gemini(client, text, dest, work):
    """Toată narațiunea dintr-o singură cerere (limita zilnică e mică). Întoarce numele modelului sau ridică eroarea."""
    from google import genai
    from google.genai import types
    # vocea merge doar pe versiunea v1beta a API-ului (pe v1, Google nu cunoaște „speechConfig”)
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options=types.HttpOptions(api_version="v1beta"))
    cfg = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(
            prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=VOCE))))
    cerere = "Read this as a clear, friendly tech explainer for YouTube Shorts, at a lively but natural pace:\n\n" + text
    ultima = None
    for model in modele_tts(client)[:4]:
        try:
            r = client.models.generate_content(model=model, contents=cerere, config=cfg)
            part = next(p for p in r.candidates[0].content.parts if getattr(p, "inline_data", None) and p.inline_data.data)
            d = part.inline_data.data
            d = base64.b64decode(d) if isinstance(d, str) else d
            mime = str(part.inline_data.mime_type or "")
            brut = work / "voce_bruta"
            brut.write_bytes(d)
            if "wav" in mime:
                intrare = ["-i", brut]
            else:                                   # PCM 16 biți, mono (ex. audio/L16;codec=pcm;rate=24000)
                m = re.search(r"rate=(\d+)", mime)
                intrare = ["-f", "s16le", "-ar", m.group(1) if m else "24000", "-ac", "1", "-i", brut]
            run(["ffmpeg", "-y", "-v", "error", *intrare, "-ar", "48000", "-ac", "1", dest])
            return model
        except Exception as e:
            ultima = e
            log(f"   voce ({model}): {str(e)[:300]}")
    raise RuntimeError(f"Gemini TTS nu a răspuns: {ultima}")


def voce_test(narari, dest, work):
    """Pentru --test: un ton scurt pe fiecare propoziție, cu pauze între ele (ca să se vadă potrivirea scenelor)."""
    bucati = []
    for i, t in enumerate(narari):
        f = work / f"vt_{i}.wav"
        sec = max(1.5, len(t.split()) / 2.6)
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"sine=frequency={300 + 40 * i}:sample_rate=48000:duration={sec:.2f}",
             "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-filter_complex", "[0:a]volume=0.4[a];[a][1:a]concat=n=2:v=0:a=1,atrim=0:" + f"{sec + 0.35:.2f}",
             "-ac", "1", f])
        bucati.append(f)
    lst = work / "vt.txt"
    lst.write_text("".join(f"file '{f}'\n" for f in bucati))
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-ar", "48000", "-ac", "1", dest])


def curata_voce(src, dest, max_sec):
    """Taie liniștea de la capete, egalizează volumul și, dacă e prea lungă, o grăbește puțin (cel mult 15%)."""
    tmp = dest.with_name("voce_taiata.wav")
    run(["ffmpeg", "-y", "-v", "error", "-i", src, "-af",
         "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
         "-ar", "48000", "-ac", "1", tmp])
    d = durata(tmp)
    tempo = min(1.15, d / max_sec) if d > max_sec else 1.0
    af = (f"atempo={tempo:.3f}," if tempo > 1 else "") + "loudnorm=I=-15:TP=-1.5:LRA=9"
    run(["ffmpeg", "-y", "-v", "error", "-i", tmp, "-af", af, "-ar", "48000", "-ac", "1", dest])
    return durata(dest), tempo


def pauze(path):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-af", "silencedetect=n=-38dB:d=0.15", "-f", "null", "-"],
                       capture_output=True, text=True)
    st = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", r.stderr)]
    en = [float(x) for x in re.findall(r"silence_end: (-?[\d.]+)", r.stderr)]
    return [(a + b) / 2 for a, b in zip(st, en)]


def granite(narari, total, mijloace):
    """Unde începe fiecare scenă în voce: după numărul de litere, apoi lipit de pauza cea mai apropiată."""
    lit = [max(1, len(t)) for t in narari]
    cum, s = [], 0
    for x in lit[:-1]:
        s += x
        cum.append(total * s / sum(lit))
    rez, prev = [0.0], 0.0
    for b in cum:
        cand = [m for m in mijloace if abs(m - b) <= 1.2 and m > prev + 1.0]
        alege = min(cand, key=lambda m: abs(m - b)) if cand else b
        alege = max(alege, prev + 1.0)
        rez.append(alege)
        prev = alege
    return rez


# ----------------------------------------------------------------------------
# 3. Pozele
# ----------------------------------------------------------------------------
def unsplash(cautare, dest, key, k, folosite):
    h = {"Authorization": f"Client-ID {key}", "Accept-Version": "v1"}
    url = "https://api.unsplash.com/search/photos?" + urllib.parse.urlencode(
        {"query": cautare, "orientation": "landscape", "per_page": 10, "content_filter": "high"})
    try:
        res = fb.http_json(url, h).get("results", [])
    except Exception as e:
        log("   Unsplash:", e)
        return []
    poze = []
    for p in res:
        text = " ".join(str(p.get(x) or "") for x in ("description", "alt_description"))
        if p["id"] in folosite or fb.INTERZIS.search(text) or min(p.get("width", 0), p.get("height", 0)) < 1400:
            continue
        f = dest / f"s{k}_{p['id']}.jpg"
        try:
            fb.descarca(p["urls"]["raw"] + "&w=1600&h=1100&fit=crop&crop=entropy&q=85&fm=jpg", f)
            try:
                fb.http_json(p["links"]["download_location"], h)     # regula Unsplash: anunțăm descărcarea
            except Exception:
                pass
            poze.append({"fisier": f, "id": p["id"], "credit": f"{p['user']['name']} – https://unsplash.com/photos/{p['id']}"})
        except Exception as e:
            log("   descărcare:", e)
        if len(poze) >= 3:
            break
    return poze


def detaliu(f):
    g = np.asarray(Image.open(f).convert("L").resize((448, 308), Image.LANCZOS)).astype(np.float32)
    return float(np.abs(4 * g[1:-1, 1:-1] - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]).mean())


def poza_buna(client, f, idee):
    from google.genai import types
    if detaliu(f) < 6:
        return False, "neclară"
    mic = f.with_suffix(".mic.jpg")
    Image.open(f).convert("RGB").resize((640, 440)).save(mic, quality=85)
    intrebare = (f"This photo illustrates a tech explainer scene about: {idee}. Answer ONLY JSON "
                 '{"ok": true/false, "motiv": "scurt, în română"}. ok=false if: a person or face is clearly visible, '
                 "readable text, a brand logo or watermark, holiday decorations, blurry or low quality, "
                 "or it clearly does not fit the idea. ok=true for a sharp, clean, attractive photo that fits.")
    try:
        v = fb.cere_json(client, intrebare, [types.Part.from_bytes(data=mic.read_bytes(), mime_type="image/jpeg")])
    except Exception as e:
        v = {"ok": True, "motiv": f"neverificată ({str(e)[:80]})"}
    mic.unlink(missing_ok=True)
    return bool(v.get("ok")), str(v.get("motiv", ""))


def grafic_rezerva(f, k):
    """Când nu e nicio poză bună: un fundal tehnic desenat (grilă și cercuri în culoarea scenei)."""
    import cv2
    a = ACCENTE[k % 3][::-1]
    im = np.zeros((1100, 1600, 3), np.uint8)
    im[:] = (40, 32, 26)
    for x in range(0, 1600, 60):
        cv2.line(im, (x, 0), (x, 1099), (58, 50, 44), 1, cv2.LINE_AA)
    for y in range(0, 1100, 60):
        cv2.line(im, (0, y), (1599, y), (58, 50, 44), 1, cv2.LINE_AA)
    for r in range(80, 900, 110):
        cv2.circle(im, (800, 550), r, a, 3, cv2.LINE_AA)
    cv2.circle(im, (800, 550), 40, a, -1, cv2.LINE_AA)
    cv2.imwrite(str(f), im)


def pozele(client, plan, work, test, verifica):
    brute = work / "poze_brute"
    brute.mkdir(exist_ok=True)
    key = os.environ.get("UNSPLASH_ACCESS_KEY")
    alese, credite, respinse, folosite, reale, ai = [], [], [], set(), 0, [0]
    for k, sc in enumerate(plan["scene"]):
        gata = None
        if test:
            gata = brute / f"t{k}.jpg"
            run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                 f"gradients=s=1600x1100:c0=0x{random.randint(0, 0xFFFFFF):06x}:c1=0x{random.randint(0, 0xFFFFFF):06x}:seed={k}",
                 "-frames:v", "1", gata])
            credite.append(f"Test {k}")
            reale += 1
        else:
            cand = unsplash(sc.get("cautare", ""), brute, key, k, folosite) if key else []
            if not cand:
                d = brute / f"g{k}"
                d.mkdir(exist_ok=True)
                cand = fb.poze_gemini(client, {"prompturi_poze": [sc.get("prompt_imagine") or sc["titlu_ecran"]]}, d, 1)
            for p in cand:
                ok, motiv = poza_buna(client, p["fisier"], f"{sc['titlu_ecran']} – {sc['narare']}")
                if ok:
                    gata = p["fisier"]
                    folosite.add(p.get("id"))
                    if p.get("credit"):
                        credite.append(p["credit"])
                    else:
                        ai[0] += 1
                    reale += 1
                    break
                respinse.append(f"scena {k + 1}, {Path(p['fisier']).name}: {motiv}")
        if gata is None:
            gata = brute / f"rezerva{k}.jpg"
            grafic_rezerva(gata, k)
        alese.append(gata)
    verifica("Pozele", reale >= 6, f"{reale} din 8 scene cu poză" + (f", {len(respinse)} respinse la control" if respinse else ""))
    return alese, credite, respinse, ai[0]


# ----------------------------------------------------------------------------
# 5. Montajul (panouri în stil infografic)
# ----------------------------------------------------------------------------
def font(p, s):
    return ImageFont.truetype(p, s)


def rupe(d, text, f, lat):
    linii, cur = [], ""
    for c in text.split():
        t = (cur + " " + c).strip()
        if not cur or d.textlength(t, font=f) <= lat:
            cur = t
        else:
            linii.append(cur)
            cur = c
    return linii + ([cur] if cur else [])


def potriveste(d, text, cale, marimi, lat, max_linii):
    for s in marimi:
        f = font(cale, s)
        linii = rupe(d, text, f, lat)
        if len(linii) <= max_linii:
            return f, linii, s
    return f, linii[:max_linii], s


def fundal(accent):
    """Grafit cu grilă fină și o lumină slabă în culoarea scenei (desenată la un sfert, apoi mărită)."""
    import cv2
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    top, jos = np.array([16, 20, 24], np.float32), np.array([24, 30, 37], np.float32)
    im = (top + (jos - top) * y[..., None]).repeat(W, axis=1)
    im = np.clip(im, 0, 255).astype(np.uint8)
    for x in range(0, W, 54):
        im[:, x] = np.minimum(im[:, x].astype(np.int16) + 7, 255).astype(np.uint8)
    for yy in range(0, H, 54):
        im[yy, :] = np.minimum(im[yy, :].astype(np.int16) + 7, 255).astype(np.uint8)
    q = np.zeros((H // 4, W // 4), np.float32)
    yy, xx = np.mgrid[0:H // 4, 0:W // 4]
    q[:] = np.clip(1 - np.hypot(xx - W // 16, yy - H // 20) / (W // 3.2), 0, 1) ** 2 * 0.16
    glow = cv2.resize(q, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]
    return np.clip(im + glow * np.array(accent, np.float32), 0, 255).astype(np.uint8)


def panou(sc, k, n, accent, nume, fundaluri, cu_titlu=True, legenda=None):
    """Panoul static al unei scene (RGB, 1080x1920), desenat de 2 ori mai mare pentru margini netede."""
    S = 2
    base = Image.fromarray(fundaluri[k % 3]).resize((W * S, H * S), Image.NEAREST)
    d = ImageDraw.Draw(base)
    a = tuple(accent)
    # antet: subiectul și numărul scenei
    d.text((60 * S, 170 * S), nume.upper(), font=font(BOLD, 36 * S), fill=(229, 231, 235))
    t = f"{k + 1}/{n}"
    ft = font(BOLD, 36 * S)
    d.text(((W - 60) * S - d.textlength(t, font=ft), 170 * S), t, font=ft, fill=a)
    d.rounded_rectangle((60 * S, 240 * S, 1020 * S, 248 * S), radius=4 * S, fill=(44, 52, 61))
    if cu_titlu:
        et = sc.get("eticheta") or ""
        f, linii, s = potriveste(d, sc["titlu_ecran"], BOLD, [84 * S, 74 * S, 64 * S], 960 * S, 2)
        bloc = (74 if et else 0) + len(linii) * int(s / S * 1.14)
        y = 268 + max(0, (262 - bloc) // 2)          # eticheta și titlul, centrate între antet și poză
        if et:
            fe = font(BOLD, 30 * S)
            lat = d.textlength(et, font=fe)
            d.rounded_rectangle((60 * S, y * S, 60 * S + lat + 44 * S, (y + 54) * S), radius=27 * S, fill=a)
            d.text((82 * S, (y + 9) * S), et, font=fe, fill=(11, 15, 18))
            y += 74
        for ln in linii:
            d.text((60 * S, y * S), ln, font=f, fill=(255, 255, 255))
            y += int(s / S * 1.14)
    # rama ferestrei cu poza: contur și colțuri de „ecran de comandă”
    x0, y0, cw, ch = CARD
    d.rounded_rectangle(((x0 - 8) * S, (y0 - 8) * S, (x0 + cw + 8) * S, (y0 + ch + 8) * S), radius=42 * S, outline=a, width=4 * S)
    L, o = 64, 22
    for cx, cy, dx, dy in [(x0 - o, y0 - o, 1, 1), (x0 + cw + o, y0 - o, -1, 1), (x0 - o, y0 + ch + o, 1, -1), (x0 + cw + o, y0 + ch + o, -1, -1)]:
        d.line((cx * S, cy * S, (cx + dx * L) * S, cy * S), fill=a, width=6 * S)
        d.line((cx * S, cy * S, cx * S, (cy + dy * L) * S), fill=a, width=6 * S)
    # subtitrarea (narațiunea), ferită de butoanele YouTube din dreapta și de jos
    text = legenda if legenda is not None else sc["narare"]
    f, linii, s = potriveste(d, text, BOLD, [46 * S, 42 * S, 38 * S], 800 * S, 4)
    lh = int(s / S * 1.3)
    hbox = len(linii) * lh + 44
    y0c = CARD[1] + CARD[3] + 42
    d.rounded_rectangle((60 * S, y0c * S, 930 * S, (y0c + hbox) * S), radius=24 * S, fill=(31, 38, 46))
    d.rounded_rectangle((60 * S, y0c * S, 70 * S, (y0c + hbox) * S), radius=5 * S, fill=a)
    yy = y0c + 22
    for ln in linii:
        d.text((96 * S, yy * S), ln, font=f, fill=(243, 244, 246))
        yy += lh
    import cv2
    return cv2.cvtColor(np.asarray(base.resize((W, H), Image.LANCZOS)), cv2.COLOR_RGB2BGR)


def pregateste_poza(f):
    import cv2
    cw, ch = CARD[2], CARD[3]
    im = ImageOps.fit(Image.open(f).convert("RGB"), (round(cw * 1.08), round(ch * 1.08)), Image.LANCZOS)
    return cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)


def masca_card():
    cw, ch = CARD[2], CARD[3]
    m = Image.new("L", (cw * 4, ch * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, cw * 4 - 1, ch * 4 - 1), radius=34 * 4, fill=255)
    a = np.asarray(m.resize((cw, ch), Image.LANCZOS)).astype(np.float32) / 255
    return a, 1 - a


def monteaza(plan, nume, poze, start, total, final_voce, out_mp4, audio):
    """Desenează fiecare cadru (OpenCV) și îl dă direct lui ffmpeg. start = începutul fiecărei scene, în secunde."""
    import cv2
    n = len(plan["scene"])
    fundaluri = [fundal(ACCENTE[i]) for i in range(3)]
    plin, gol, poze_m = [], [], []
    for k, sc in enumerate(plan["scene"]):
        acc = ACCENTE[k % 3]
        plin.append(panou(sc, k, n, acc, nume, fundaluri))
        gol.append(panou(sc, k, n, acc, nume, fundaluri, cu_titlu=False))
        poze_m.append(pregateste_poza(poze[k]))
    cta = panou(plan["scene"][-1], n - 1, n, ACCENTE[(n - 1) % 3], nume, fundaluri, legenda=CTA_FINAL)
    w1, w2 = masca_card()
    x0, y0, cw, ch = CARD
    capete = list(start[1:]) + [total]
    nf = int(round(total * FPS))
    FADE, TRECERE = 0.35, 0.30

    def cadru(k, t_local, t_abs):
        dur = capete[k] - start[k]
        baza = cta if (k == n - 1 and final_voce and t_abs >= final_voce + 0.25) else plin[k]
        fr = baza.copy()
        if t_local < FADE:                           # titlul apare lin
            a = t_local / FADE
            fr[250:560] = cv2.addWeighted(baza[250:560], a, gol[k][250:560], 1 - a, 0)
        src = poze_m[k]
        z = 1 + 0.07 * min(1.0, max(0.0, t_local / max(dur, 0.1)))
        kz = cw * z / src.shape[1]
        M = np.float32([[kz, 0, cw / 2 - kz * src.shape[1] / 2], [0, kz, ch / 2 - kz * src.shape[0] / 2]])
        ph = cv2.warpAffine(src, M, (cw, ch), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        roi = fr[y0:y0 + ch, x0:x0 + cw]
        fr[y0:y0 + ch, x0:x0 + cw] = cv2.blendLinear(ph, roi, w1, w2)
        p = int(60 + 960 * min(1.0, t_abs / total))     # bara de progres
        cv2.rectangle(fr, (60, 240), (p, 248), ACCENTE[k % 3][::-1], -1, cv2.LINE_AA)
        return fr

    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           *audio, "-map", "0:v", *(["-map", "1:a", "-c:a", "aac", "-b:a", "192k"] if audio else []),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
           "-t", f"{total:.3f}", str(out_mp4)]
    log("+ montaj OpenCV →", out_mp4)
    pr = subprocess.Popen([str(c) for c in cmd], stdin=subprocess.PIPE)
    k = 0
    for i in range(nf):
        t = i / FPS
        while k < n - 1 and t >= capete[k]:
            k += 1
        fr = cadru(k, t - start[k], t)
        if k < n - 1 and t > capete[k] - TRECERE:      # trecere lină spre scena următoare
            a = (t - (capete[k] - TRECERE)) / TRECERE
            fr = cv2.addWeighted(cadru(k + 1, 0.0, t), a, fr, 1 - a, 0)
        pr.stdin.write(fr.tobytes())
    pr.stdin.close()
    if pr.wait():
        raise RuntimeError("ffmpeg nu a putut face video-ul")
    return plin[0]


# ----------------------------------------------------------------------------
def muzica(client, work, test, secunde):
    mus = work / "muzica"
    mus.mkdir(exist_ok=True)
    if test:
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"sine=frequency=262:sample_rate=48000:duration={secunde}",
             "-f", "lavfi", "-i", f"sine=frequency=392:sample_rate=48000:duration={secunde}", "-filter_complex",
             "[0][1]amix=inputs=2,volume=0.4,aformat=channel_layouts=stereo", mus / "track_00.wav"])
    else:
        import make_video as mv
        cwd = Path.cwd()
        os.chdir(work)
        try:
            mv.MUSIC_DIR = Path("muzica")
            mv.MUSIC_PROMPT = ("light airy ambient electronic, soft warm synth pads and gentle plucks, modern and optimistic, "
                               "steady calm groove, no drums, no vocals")
            if fb.MODEL_BUN.get("lyria"):
                mv.MUSIC_MODEL = fb.MODEL_BUN["lyria"]
            mv.MUSIC_BPM = 90
            mv.make_music(Namespace(music_dir=None, tracks=1, track_seconds=max(66, int(secunde) + 5)))
        finally:
            os.chdir(cwd)
    piese = [p for p in fb.controleaza_piese(mus) if p["ok"]] if not test else [{"fisier": "track_00.wav"}]
    return (mus / piese[0]["fisier"]) if piese else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--nr", default="", help="numărul subiectului din program-explicative.json; gol = următorul nefăcut")
    ap.add_argument("--test", action="store_true", help="fără chei și fără internet")
    a = ap.parse_args()

    out = Path(a.out).resolve()
    work = out / "lucru"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    nr = int(a.nr) if str(a.nr).strip().isdigit() else (3 if a.test else 0)   # testul are scenariul despre Bluetooth (nr. 3)
    rand, prog = alege_subiect(nr)
    if not rand:
        sys.exit("Toate subiectele din program-explicative.json sunt făcute. Adaugă altele la sfârșitul listei.")
    zi = fb.zi_azi()
    log(f"Subiectul {rand['nr']}: {rand['nume']} · {rand['subiect']}")
    raport = {"tema": rand["nume"], "subiect": rand["subiect"], "format": "explicativ", "program_nr": rand["nr"], "program_zi": zi,
              "inceput": datetime.now(timezone.utc).isoformat(timespec="seconds"), "verificari": [], "ok": False}

    def verifica(nume, ok, detalii=""):
        raport["verificari"].append({"nume": nume, "ok": bool(ok), "detalii": detalii})
        log(("✅ " if ok else "❌ ") + nume + (f" — {detalii}" if detalii else ""))

    # 1. scenariul
    if a.test:
        client = None
        narari = ["Your earbuds talk to your phone without a single wire. How?",
                  "Bluetooth is short-range radio that links devices about ten metres apart.",
                  "First, the two devices find each other and pair with a shared secret code.",
                  "Then they hop between radio channels many times a second to avoid noise.",
                  "Finally, sound or data travels in tiny packets on the 2.4 gigahertz band.",
                  "It saves battery, needs no cables and works almost everywhere you go.",
                  "Keep devices close and forget old pairings when the sound starts to stutter.",
                  "Bluetooth 6 can even measure distance, so your gadgets keep getting smarter."]
        titluri = ["No Wires, Just Waves", "Short-Range Radio", "Pair With a Code", "Hop Between Channels",
                   "Tiny Packets of Sound", "Why It's Handy", "Two Quick Tips", "Smarter Every Year"]
        plan = {"titlu": "How Bluetooth Really Works", "titlu_ro": "Cum funcționează de fapt Bluetooth", "slug": "how-bluetooth-works",
                "scene": [{"eticheta": ETICHETE_SCENE[i], "titlu_ecran": titluri[i], "narare": narari[i], "cautare": "", "prompt_imagine": ""}
                          for i in range(8)],
                "descriere": "A quick, simple look at how Bluetooth links your devices.", "descriere_ro": "O privire rapidă la Bluetooth.",
                "etichete": ["bluetooth", "how bluetooth works", "tech explained"], "hashtaguri": ["#bluetooth", "#tech", "#explained"],
                "comentariu": "Which Bluetooth device do you use the most?"}
        probleme, verificat = [], True
    else:
        client = fb.gemini()
        plan = scenariul(client, rand)
        probleme, verificat = verifica_faptele(client, rand, plan)
    for i, sc in enumerate(plan["scene"]):
        sc["eticheta"] = ETICHETE_SCENE[i] if i < 8 else sc.get("eticheta", "")
    narari = [sc["narare"].strip() for sc in plan["scene"]]
    cuvinte = sum(len(t.split()) for t in narari)
    verifica("Scenariul", len(plan["scene"]) == 8, f"8 scene, {cuvinte} de cuvinte")
    verifica("Verificarea faptelor", verificat, (f"{len(probleme)} corectate: " + "; ".join(probleme)[:400]) if probleme else "nimic greșit găsit")

    # 2. vocea
    voce, final_voce, model_voce, lead, coada = None, None, None, 0.4, 1.8
    try:
        brut = work / "voce_gemini.wav"
        if a.test:
            voce_test(narari, brut, work)
            model_voce = "test"
        else:
            model_voce = voce_gemini(client, " ".join(narari), brut, work)
        voce = work / "voce.wav"
        dv, tempo = curata_voce(brut, voce, 59.0 - lead - coada)
        verifica("Vocea", True, f"{dv:.1f} s, vocea {VOCE} ({model_voce})" + (f", grăbită cu {round((tempo - 1) * 100)}%" if tempo > 1 else ""))
    except Exception as e:
        voce = None
        verifica("Vocea", False, f"fără voce: {str(e)[:200]}. Textul rămâne pe ecran.")

    if voce:
        g = granite(narari, dv, pauze(voce))
        start = [0.0] + [lead + x for x in g[1:]]
        final_voce = lead + dv
        total = min(59.0, final_voce + coada)
    else:
        dur = [min(8.0, max(4.0, len(t.split()) / 2.6 + 1.2)) for t in narari]
        k = min(1.0, 57.0 / sum(dur))
        dur = [x * k for x in dur]
        start = [sum(dur[:i]) for i in range(8)]
        total = sum(dur)

    log("Scenele încep la:", ", ".join(f"{x:.1f}" for x in start), f"· total {total:.1f} s")

    # 3. pozele
    poze, credite, respinse, cu_ai = pozele(client, plan, work, a.test, verifica)

    # 4. muzica și sunetul
    piesa = muzica(client, work, a.test, total + 3)
    verifica("Muzica", piesa is not None, "o piesă calmă Lyria, încet sub voce" if piesa else "fără muzică (Lyria nu a dat o piesă bună)")
    sunet = work / "sunet.wav"
    fade = f"afade=t=out:st={max(0.0, total - 2):.2f}:d=2"
    if voce and piesa:
        run(["ffmpeg", "-y", "-v", "error", "-i", voce, "-i", piesa, "-filter_complex",
             f"[0:a]adelay={int(lead * 1000)}:all=1,aformat=channel_layouts=stereo[v];"
             f"[1:a]loudnorm=I=-16:TP=-2,volume=-18dB,afade=t=in:d=1,aformat=channel_layouts=stereo[m];"
             f"[v][m]amix=inputs=2:duration=longest:normalize=0,atrim=0:{total:.3f},{fade},loudnorm=I=-16:TP=-1.5:LRA=11",
             "-ar", "48000", "-ac", "2", sunet])
    elif voce or piesa:
        src = voce or piesa
        pre = f"adelay={int(lead * 1000)}:all=1," if voce else "afade=t=in:d=1,"
        run(["ffmpeg", "-y", "-v", "error", "-i", src, "-af",
             f"{pre}aformat=channel_layouts=stereo,apad,atrim=0:{total:.3f},{fade},loudnorm=I=-16:TP=-1.5:LRA=11",
             "-ar", "48000", "-ac", "2", sunet])
    else:
        sunet = None

    # 5. montajul
    video = out / "short.mp4"
    nume = rand["nume"]
    monteaza(plan, nume, poze, start, total, final_voce, video, ["-i", str(sunet)] if sunet else [])

    # 6. controlul final
    d = durata(video)
    verifica("Durata", 20 <= d <= 59.5, f"{d:.1f} s")
    wh = probe(video, "stream=width,height").split()
    verifica("Format vertical 9:16", wh[:2] == ["1080", "1920"], "x".join(wh[:2]))
    vol = fb.lufs(video, 1, max(5, min(50, d - 2))) if sunet else None
    verifica("Volumul", vol is not None and -22 <= vol <= -10, f"{vol:.1f} LUFS" if vol is not None else "fără sunet")
    neg = fb.cadre_negre(video)
    verifica("Fără ecran negru", neg == 0, f"{neg} bucăți negre")

    # livrabile
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{min(1.2, start[1] - 0.4 if len(start) > 1 else 1.2):.2f}", "-i", video,
         "-frames:v", "1", "-vf", "scale=720:1280", "-q:v", "2", out / "miniatura.jpg"])
    foi = [ImageOps.fit(Image.open(p).convert("RGB"), (320, 220), Image.LANCZOS) for p in poze]
    coala = Image.new("RGB", (320 * 4, 220 * 2), (16, 20, 24))
    for i, f in enumerate(foi):
        coala.paste(f, ((i % 4) * 320, (i // 4) * 220))
    coala.save(out / "poze.jpg", quality=88)

    titlu = plan["titlu"].replace("#shorts", "").strip()[:90] + " #shorts"
    descr = [plan.get("descriere", "").strip(), "", "In this Short:"] + \
            [f"• {sc['titlu_ecran']}" for sc in plan["scene"][1:]] + ["", " ".join(plan.get("hashtaguri", [])[:3] + ["#shorts"])]
    if plan.get("descriere_ro"):
        descr += ["", "🇷🇴 RO: " + plan["descriere_ro"].strip()]
    descr += ["", ("📷 Photos: Unsplash — " + "; ".join(credite)) if credite and not a.test else "🖼️ Images: free photos and AI images",
              "🖼️ Some images created with AI" if cu_ai and credite else "",
              "🎙️ Narration: AI voice (Google Gemini)" if voce else "", "🎵 Music: created with Google Lyria (AI)" if piesa else ""]
    etichete = list(dict.fromkeys([e.strip() for e in plan.get("etichete", []) if e.strip()] + ["tech explained", "shorts"]))[:30]
    texte = (f"TITLU:\n{titlu}\n\n" + (f"TITLUL ÎN ROMÂNĂ (doar pentru tine):\n{plan['titlu_ro']}\n\n" if plan.get("titlu_ro") else "") +
             "DESCRIERE:\n" + "\n".join(x for x in descr if x is not None).strip() + "\n\nETICHETE:\n" + ", ".join(etichete) + "\n\n"
             f"COMENTARIU FIXAT:\n{plan.get('comentariu', 'What should we explain next?')}\n\n"
             "SCENARIUL (ce spune vocea, ca să verifici faptele):\n" +
             "\n".join(f"{i + 1}. [{sc['titlu_ecran']}] {sc['narare']}" for i, sc in enumerate(plan["scene"])) + "\n")
    (out / "texte.txt").write_text(texte)
    verifica("Textele", len(titlu) <= 100 and not fb.INTERZIS.search(texte), f"titlu {len(titlu)} caractere")

    mar = video.stat().st_size
    r = [f"# Raport Short explicativ: {titlu}", "",
         f"**Subiectul {rand['nr']}:** {rand['nume']} — {rand['subiect']}  ", f"**Durata:** {d:.1f} s · **Mărimea:** {mar / 1e6:.1f} MB · 1080×1920", "",
         "## Verificări", ""] + [("✅ " if v["ok"] else "❌ ") + f"**{v['nume']}** — {v['detalii']}" for v in raport["verificari"]] + \
        ["", "Panouri grafit cu turcoaz, lime și chihlimbar: subiectul și scena sus, eticheta (PASUL 1…), titlul mare, poza cu zoom lent "
         "în rama de „ecran de comandă”, subtitrarea vocii jos (ferită de butoanele YouTube) și bara de progres. La final: "
         f"„{CTA_FINAL}”.", "", "**Nu-l urca pe Sounds and Dreamscapes:** e despre tehnologie, nu muzică relaxantă; pune-l pe un canal separat.", ""]
    if respinse:
        r += ["Poze respinse la control:", ""] + [f"- {x}" for x in respinse] + [""]
    (out / "raport.md").write_text("\n".join(r) + "\n")
    raport["ok"] = all(v["ok"] for v in raport["verificari"])
    raport.update({"titlu": titlu, "slug": plan.get("slug") or "explicativ", "durata": round(d), "marime": mar, "credite": credite,
                   "voce": bool(voce), "plan": plan, "gata": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    (out / "rezultat.json").write_text(json.dumps(raport, ensure_ascii=False, indent=1, default=str))
    shutil.rmtree(work, ignore_errors=True)
    log("\nGATA Short explicativ:", out, "· verificări:", "toate trecute" if raport["ok"] else "unele au picat (vezi raport.md)")


if __name__ == "__main__":
    main()
