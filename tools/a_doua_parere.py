#!/usr/bin/env python3
"""A doua părere pentru poze generate de AI: Gemini (gratuit, cu limită pe zi) se uită la ce Ochiul nu vede.

Ochiul (tools/ochi.py) măsoară culori, lumină, focus și adâncime, dar nu știe ce e în poză. Gemini vede
mâini cu 6 degete, fețe strâmbe, scris stricat („Relxing Pinao”), obiecte topite sau dublate, linii care
nu se leagă. Doar sfat: dacă nu e cheie, cota zilnică e plină sau rețeaua cade, întoarce None și generarea
merge mai departe ca înainte.

Cheia: GEMINI_API_KEY sau GEMENI_API_KEY în mediu (secret pe GitHub sau .env), niciodată în cod.
Poza se micșorează la cel mult 1024 px înainte să plece (mai puține date, cota ține mai mult).

  python3 tools/a_doua_parere.py poza.jpg [alta.jpg ...] [--json]
  python3 tools/a_doua_parere.py --test        # fără rețea: verifică citirea răspunsului
"""
import argparse
import base64
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

MODELE = [m for m in [os.environ.get("PARERE_MODEL"), "gemini-3.8-flash", "gemini-3.5-flash",
                      "gemini-flash-latest", "gemini-2.5-flash"] if m and re.fullmatch(r"[a-z0-9.\-]+", m)]
COTA = {"plina": 0}           # câte modele au spus „cota de azi e plină”; după toate, nu mai întrebăm în rularea asta
URL = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
LATURA = 1024
GRAV = {"mica": 1, "medie": 2, "mare": 3}
CATEGORII = {"maini": "mâini sau degete greșite", "fata": "față deformată", "text": "scris stricat sau fără sens",
             "obiecte": "obiecte topite, dublate sau imposibile", "perspectiva": "perspectivă sau orizont greșit",
             "artefacte": "pete, zgomot, margini ciudate", "altceva": "altceva ciudat"}

INTREBARE = (
    "You are a strict photo editor checking an AI-generated image for a relaxing nature YouTube video. "
    "Look ONLY for generation defects a viewer would notice: malformed hands or fingers, distorted faces or "
    "bodies, garbled or misspelled text and fake letters, melted/duplicated/impossible objects, broken "
    "perspective or tilted horizon, visible artifacts or smears. Do not judge style, colour or composition. "
    "{extra}"
    "Reply ONLY with JSON: {{\"defecte\": [{{\"tip\": one of {tipuri}, \"gravitate\": \"mica\"|\"medie\"|\"mare\", "
    "\"unde\": short English location}}], \"text_vazut\": exact text you can read or \"\", "
    "\"verdict\": \"bun\"|\"refa\"}}. Use \"refa\" only for a defect a normal viewer would spot at once.")


def cheie():
    return os.environ.get("GEMINI_API_KEY") or os.environ.get("GEMENI_API_KEY")


def _jpeg(im):
    from PIL import Image
    im = im.convert("RGB")
    if max(im.size) > LATURA:
        im = im.copy()
        im.thumbnail((LATURA, LATURA), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=88)
    return base64.b64encode(b.getvalue()).decode()


def citeste_raspuns(text):
    """Din textul modelului scoate {defecte, text_vazut, verdict, probleme (în română), grav (0–3)}."""
    t = (text or "").strip()
    if t.startswith("```"):
        t = t.strip("`")
        t = t[t.find("{"):]
    t = t[t.find("{"): t.rfind("}") + 1]
    d = json.loads(t)
    defecte = []
    for x in d.get("defecte") or []:
        if not isinstance(x, dict):
            continue
        tip = str(x.get("tip", "altceva")).lower()
        tip = tip if tip in CATEGORII else "altceva"
        grav = str(x.get("gravitate", "medie")).lower()
        grav = grav if grav in GRAV else "medie"
        defecte.append({"tip": tip, "gravitate": grav, "unde": str(x.get("unde", ""))[:80]})
    verdict = "refa" if str(d.get("verdict", "")).lower() == "refa" else "bun"
    if verdict == "bun" and any(x["gravitate"] == "mare" for x in defecte):
        verdict = "refa"                       # un defect mare nu trece, orice ar spune verdictul
    return {"defecte": defecte, "text_vazut": str(d.get("text_vazut", ""))[:120], "verdict": verdict,
            "grav": max((GRAV[x["gravitate"]] for x in defecte), default=0),
            "probleme": [f"{CATEGORII[x['tip']]} ({x['gravitate']}{', ' + x['unde'] if x['unde'] else ''})"
                         for x in defecte]}


def parere(im, text_asteptat=None, timp=40):
    """Întreabă Gemini. text_asteptat: scrisul care TREBUIE să fie în poză (miniatură), ca să-l verifice literă
    cu literă. Întoarce dict (vezi citeste_raspuns) + "model", sau None când nu se poate (fără cheie, cotă, rețea)."""
    k = cheie()
    if not k or COTA["plina"] >= len(MODELE):
        return None
    extra = (f"The image is meant to show exactly this text: \"{text_asteptat}\". Flag any letter that differs. "
             if text_asteptat else "The image should contain NO text at all; any letters are a defect. ")
    corp = json.dumps({
        "contents": [{"parts": [
            {"text": INTREBARE.format(extra=extra, tipuri=json.dumps(list(CATEGORII)))},
            {"inline_data": {"mime_type": "image/jpeg", "data": _jpeg(im)}}]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json"},
    }).encode()
    obosite = set()
    for model in [m for m in MODELE for _ in (0, 1)]:   # fiecare model de două ori (503 = Google ocupat o clipă)
        if model in obosite:
            continue
        cerere = urllib.request.Request(URL.format(model), data=corp, method="POST",
                                        headers={"Content-Type": "application/json", "x-goog-api-key": k})
        try:
            with urllib.request.urlopen(cerere, timeout=timp) as r:
                date = json.loads(r.read())
            text = "".join(p.get("text", "") for p in date["candidates"][0]["content"]["parts"])
            rez = citeste_raspuns(text)
            rez["model"] = model
            return rez
        except urllib.error.HTTPError as e:
            # 404 = modelul nu mai e; 429 = cota gratuită pe azi; 400/403 = cheie greșită (nu are rost să insistăm)
            print(f"   a doua părere: {model} a răspuns {e.code}", file=sys.stderr)
            if e.code in (400, 401, 403):
                return None
            if e.code == 503:
                time.sleep(3)
            elif e.code == 429:                # cota gratuită a modelului e plină: nu-l mai încercăm azi
                obosite.add(model)
                COTA.setdefault("modele", set()).add(model)
                COTA["plina"] = len(COTA["modele"])
            else:
                obosite.add(model)
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            print(f"   a doua părere: rețeaua nu răspunde ({str(e)[:80]})", file=sys.stderr)
            return None
        except (KeyError, IndexError, ValueError) as e:
            print(f"   a doua părere: {model} a dat un răspuns de necitit ({str(e)[:80]})", file=sys.stderr)
    return None


def text_ro(rez):
    if rez is None:
        return "a doua părere: indisponibilă (fără cheie Gemini, cota de azi plină sau fără rețea)"
    if not rez["defecte"]:
        return f"a doua părere ({rez['model']}): nimic ciudat"
    return (f"a doua părere ({rez['model']}): {'DE REFĂCUT' if rez['verdict'] == 'refa' else 'trece'} · "
            + "; ".join(rez["probleme"]))


def test():
    r = citeste_raspuns('```json\n{"defecte":[{"tip":"maini","gravitate":"mare","unde":"left hand"},'
                        '{"tip":"zzz","gravitate":"??"}],"text_vazut":"","verdict":"bun"}\n```')
    assert r["verdict"] == "refa" and r["grav"] == 3, r           # defect mare → refă, orice ar zice modelul
    assert r["defecte"][1] == {"tip": "altceva", "gravitate": "medie", "unde": ""}
    assert "mâini" in r["probleme"][0]
    r = citeste_raspuns('{"defecte": [], "text_vazut": "", "verdict": "bun"}')
    assert r["verdict"] == "bun" and r["grav"] == 0 and r["probleme"] == []
    try:
        citeste_raspuns("nu e json")
        raise AssertionError("trebuia ValueError")
    except ValueError:
        pass
    from PIL import Image
    mare = Image.new("RGB", (3840, 2160), (40, 90, 160))
    from PIL import Image as _I
    mic = _I.open(io.BytesIO(base64.b64decode(_jpeg(mare))))
    assert max(mic.size) == LATURA, mic.size                      # poza pleacă micșorată
    vechi = {k: os.environ.pop(k, None) for k in ("GEMINI_API_KEY", "GEMENI_API_KEY")}
    try:
        assert parere(mare) is None                               # fără cheie: nimic, fără eroare
    finally:
        os.environ.update({k: v for k, v in vechi.items() if v})
    assert "indisponibilă" in text_ro(None)
    # cota plină (429) la toate modelele: o singură încercare pe model, apoi nicio cerere în restul rulării
    cereri = []
    def plin(req, timeout=0):
        cereri.append(req.full_url)
        raise urllib.error.HTTPError(req.full_url, 429, "Too Many Requests", {}, None)
    vechi_open, vechi_cheie = urllib.request.urlopen, os.environ.get("GEMINI_API_KEY")
    urllib.request.urlopen, os.environ["GEMINI_API_KEY"] = plin, "test-fals"
    try:
        assert parere(mare) is None and len(cereri) == len(MODELE), cereri
        assert parere(mare) is None and len(cereri) == len(MODELE), "după cota plină nu se mai întreabă"
    finally:
        urllib.request.urlopen = vechi_open
        COTA.clear()
        COTA["plina"] = 0
        if vechi_cheie is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = vechi_cheie
    print("TEST OK: răspunsul se citește, defectul mare cere refacere, fără cheie → None, poza pleacă la 1024 px")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("poze", nargs="*")
    ap.add_argument("--text", help="scrisul care trebuie să apară în poză (miniatură)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not a.poze:
        ap.error("dă cel puțin o poză sau --test")
    from lumini import deschide
    for p in a.poze:
        try:
            rez = parere(deschide(p), a.text)
        except (OSError, ValueError) as e:
            print(f"{p}: nu se poate deschide ({e})", file=sys.stderr)
            continue
        print(json.dumps({"poza": p, **(rez or {"indisponibil": True})}, ensure_ascii=False) if a.json
              else f"{p}: {text_ro(rez)}")


if __name__ == "__main__":
    main()
