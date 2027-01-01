#!/usr/bin/env python3
"""Ochiul scenei: îl întreabă o dată pe Gemini (gratuit) ce se vede într-o poză, ca tabloul viu să pună doar efecte
care se potrivesc: cascadă sau râu care curge, lac liniștit, flori (și pe copac, ca la cireș), păpădii cu puf,
lumini aprinse (ferestre, felinare, foc), noapte.

Fără cheie, fără rețea sau cu cota plină răspunde None, iar efecte_cer alege singur, prudent (fără apă care curge
ziua, fără lumini care pâlpâie pe frunze de toamnă). Răspunsurile se țin minte după poză (o întrebare pe poză).

  python3 tools/ochi_scena.py poza.jpg
  python3 tools/ochi_scena.py --test          # fără rețea
"""
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from a_doua_parere import MODELE, URL, _jpeg, cheie  # noqa: E402

CAMPURI = {
    "cascada": "a waterfall is clearly visible",
    "rau_curge": "a flowing river, stream or rapids with moving water is clearly visible",
    "lac_linistit": "a calm lake, pond or sea surface is clearly visible",
    "flori": "flowers are clearly visible (in grass, bushes or on trees, e.g. cherry blossom)",
    "papadii": "dandelion seed heads (white fluffy balls) are visible",
    "lumini_aprinse": "artificial or fire lights are lit (lit windows, lanterns, candles, campfire); "
                      "sunlit autumn leaves or a sunset sky do NOT count",
    "noapte": "it is night",
}
INTREBARE = ("You look at one landscape photo for a calm nature video. Answer each question with true or false, "
             "only for what is really visible. Reply ONLY with JSON with exactly these keys: "
             + "; ".join(f"\"{k}\": {v}" for k, v in CAMPURI.items()) + ".")
MEMORIE = {}                  # amprenta pozei -> răspuns (în rularea asta)
FISIER = Path(os.environ.get("OCHI_SCENA_CACHE", Path.home() / ".cache" / "cadru" / "ochi_scena.json"))
OPRIT = {"cota": False}


def amprenta(baza):
    mic = np.asarray(Image.fromarray(np.asarray(baza, np.uint8)).convert("L").resize((32, 18)), np.uint8)
    return hashlib.sha1(mic.tobytes()).hexdigest()[:16]


def citeste(text):
    """Din textul modelului: dict cu toate cheile din CAMPURI, doar True/False (orice altceva = False)."""
    t = (text or "").strip()
    t = t[t.find("{"): t.rfind("}") + 1]
    d = json.loads(t)
    if isinstance(d, list):
        d = next((x for x in d if isinstance(x, dict)), {})
    return {k: d.get(k) is True or str(d.get(k)).lower() == "true" for k in CAMPURI}


def _din_fisier():
    try:
        return json.loads(FISIER.read_text())
    except (OSError, ValueError):
        return {}


def _in_fisier(cheie_poza, rez):
    try:
        d = _din_fisier()
        d[cheie_poza] = rez
        FISIER.parent.mkdir(parents=True, exist_ok=True)
        FISIER.write_text(json.dumps(d))
    except OSError as e:
        print(f"   ochiul scenei: nu pot ține minte răspunsul ({e})", file=sys.stderr)


def vede(baza, timp=40):
    """Ce se vede în poză (numpy RGB), sau None când nu se poate întreba (fără cheie, cotă, rețea, EFECTE_AI=0)."""
    k = cheie()
    if not k or os.environ.get("EFECTE_AI", "1") == "0" or OPRIT["cota"]:
        return None
    a = amprenta(baza)
    if a in MEMORIE:
        return MEMORIE[a]
    vechi = _din_fisier().get(a)
    if isinstance(vechi, dict) and set(CAMPURI) <= set(vechi):
        MEMORIE[a] = vechi
        return vechi
    corp = json.dumps({"contents": [{"parts": [
        {"text": INTREBARE},
        {"inline_data": {"mime_type": "image/jpeg", "data": _jpeg(Image.fromarray(np.asarray(baza, np.uint8)))}}]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}).encode()
    cota = 0
    for model in MODELE:
        cerere = urllib.request.Request(URL.format(model), data=corp, method="POST",
                                        headers={"Content-Type": "application/json", "x-goog-api-key": k})
        try:
            with urllib.request.urlopen(cerere, timeout=timp) as r:
                date = json.loads(r.read())
            rez = citeste("".join(p.get("text", "") for p in date["candidates"][0]["content"]["parts"]))
            MEMORIE[a] = rez
            _in_fisier(a, rez)
            return rez
        except urllib.error.HTTPError as e:
            print(f"   ochiul scenei: {model} a răspuns {e.code}", file=sys.stderr)
            if e.code in (400, 401, 403):
                return None
            cota += e.code == 429
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            print(f"   ochiul scenei: rețeaua nu răspunde ({str(e)[:80]})", file=sys.stderr)
            return None
        except (KeyError, IndexError, ValueError) as e:
            print(f"   ochiul scenei: {model} a dat un răspuns de necitit ({str(e)[:80]})", file=sys.stderr)
    if cota == len(MODELE):
        OPRIT["cota"] = True                 # cota gratuită de azi e plină: nu mai întrebăm în rularea asta
    return None


def test():
    r = citeste('```json\n{"cascada": true, "flori": "true", "noapte": 1, "lac_linistit": false}\n```')
    assert r["cascada"] and r["flori"] and not r["noapte"] and not r["lac_linistit"] and set(r) == set(CAMPURI), r
    assert citeste('[{"papadii": true}]')["papadii"]
    vechi = os.environ.pop("GEMINI_API_KEY", None), os.environ.pop("GEMENI_API_KEY", None)
    try:
        assert vede(np.zeros((20, 30, 3), np.uint8)) is None, "fără cheie nu se întreabă nimic"
    finally:
        for nume, v in zip(("GEMINI_API_KEY", "GEMENI_API_KEY"), vechi):
            if v is not None:
                os.environ[nume] = v
    a = np.zeros((90, 160, 3), np.uint8)
    b = a.copy()
    b[:, 80:] = 200
    assert amprenta(a) == amprenta(a.copy()) and amprenta(a) != amprenta(b)
    print("ochi_scena: test OK")


def main():
    if "--test" in sys.argv:
        return test()
    for cale in sys.argv[1:]:
        print(cale, json.dumps(vede(np.asarray(Image.open(cale).convert("RGB"))), ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
