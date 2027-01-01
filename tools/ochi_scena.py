#!/usr/bin/env python3
"""Ochiul scenei: îl întreabă o dată pe Gemini (gratuit) ce se vede într-o poză, ca tabloul viu să pună doar efecte
care se potrivesc: cascadă sau râu care curge, flori (și pe copac, ca la cireș), păpădii cu puf, lumini aprinse
(ferestre, felinare, foc).

Fără cheie, fără rețea sau cu cota plină răspunde None, iar efecte_cer alege singur, prudent (fără apă care curge
ziua, fără lumini care pâlpâie pe frunze de toamnă). Răspunsurile se țin minte după poză (o întrebare pe poză), și
eșecurile: o poză la care nu s-a putut răspunde nu se mai întreabă în aceeași rulare. Fișierul de memorie e în
~/.cache/cadru/ochi_scena.json (altă cale cu OCHI_SCENA_CACHE, tot pe calculatorul tău).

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
    "flori": "flowers are clearly visible (in grass, bushes or on trees, e.g. cherry blossom)",
    "papadii": "dandelion seed heads (white fluffy balls) are visible",
    "lumini_aprinse": "artificial or fire lights are lit (lit windows, lanterns, candles, campfire); "
                      "sunlit autumn leaves or a sunset sky do NOT count",
}
INTREBARE = ("You look at one landscape photo for a calm nature video. Answer each question with true or false, "
             "only for what is really visible. Reply ONLY with JSON with exactly these keys: "
             + "; ".join(f"\"{k}\": {v}" for k, v in CAMPURI.items()) + ".")
MEMORIE = {}                  # amprenta pozei -> răspuns (în rularea asta)
FISIER = Path(os.environ.get("OCHI_SCENA_CACHE", Path.home() / ".cache" / "cadru" / "ochi_scena.json"))
OPRIT = {"cota": False}


def amprenta(baza):
    """Cheia pozei (gri 16x9, în 8 trepte): de obicei aceeași și după o tăietură mică sau o recomprimare."""
    mic = np.asarray(Image.fromarray(np.asarray(baza, np.uint8)).convert("L").resize((16, 9), Image.BOX), np.uint8)
    return hashlib.sha1((mic // 32).tobytes()).hexdigest()[:16]


def citeste(text):
    """Din textul modelului: dict cu toate cheile din CAMPURI, doar True/False (orice altceva = False)."""
    t = (text or "").strip()
    t = t[t.find("{"): t.rfind("}") + 1]
    d = json.loads(t)
    if isinstance(d, list):
        d = next((x for x in d if isinstance(x, dict)), {})
    if not isinstance(d, dict):
        raise ValueError("nu e un obiect JSON")
    return {k: d.get(k) is True or str(d.get(k)).lower() == "true" for k in CAMPURI}


def _din_fisier():
    try:
        d = json.loads(FISIER.read_text())
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


def _in_fisier(cheie_poza, rez):
    """Scrie printr-un fișier temporar și îl mută peste cel vechi, ca două rulări deodată să nu-l strice."""
    try:
        d = _din_fisier()
        d[cheie_poza] = rez
        FISIER.parent.mkdir(parents=True, exist_ok=True)
        tmp = FISIER.with_name(f"{FISIER.name}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(d))
        os.replace(tmp, FISIER)
    except OSError as e:
        print(f"   ochiul scenei: nu pot ține minte răspunsul ({e})", file=sys.stderr)


def _intreaba(baza, k, timp):
    """O întrebare la Gemini: dict, None (nu s-a putut, poza nu se mai întreabă) sau ridică _Opreste (cota e plină
    sau rețeaua nu merge: nu mai întrebăm nimic în rularea asta)."""
    corp = json.dumps({"contents": [{"parts": [
        {"text": INTREBARE},
        {"inline_data": {"mime_type": "image/jpeg", "data": _jpeg(Image.fromarray(np.asarray(baza, np.uint8)))}}]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}).encode()
    cota = incercate = 0
    for model in MODELE:
        cerere = urllib.request.Request(URL.format(model), data=corp, method="POST",
                                        headers={"Content-Type": "application/json", "x-goog-api-key": k})
        try:
            with urllib.request.urlopen(cerere, timeout=timp) as r:
                date = json.loads(r.read())
            if not date.get("candidates") and (date.get("promptFeedback") or {}).get("blockReason"):
                print("   ochiul scenei: poza a fost refuzată de filtru", file=sys.stderr)
                return None                  # același refuz la toate modelele: nu le mai încercăm
            parti = date["candidates"][0]["content"]["parts"]
            return citeste("".join(str(p.get("text") or "") for p in parti if isinstance(p, dict)))
        except urllib.error.HTTPError as e:
            print(f"   ochiul scenei: {model} a răspuns {e.code}", file=sys.stderr)
            if e.code in (400, 401, 403):
                raise _Opreste("cheia nu e primită")
            if e.code != 404:                # 404 = model scos: nu contează la socoteala cotei
                incercate += 1
                cota += e.code == 429
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            raise _Opreste(f"rețeaua nu răspunde ({str(e)[:80]})")
        except Exception as e:               # răspuns tăiat sau ciudat: încercăm modelul următor
            print(f"   ochiul scenei: {model} a dat un răspuns de necitit ({type(e).__name__})", file=sys.stderr)
    if incercate and cota == incercate:
        raise _Opreste("cota gratuită de azi e plină")
    return None


class _Opreste(Exception):
    pass


def vede(baza, timp=20):
    """Ce se vede în poză (numpy RGB), sau None când nu se poate întreba (fără cheie, cotă, rețea, EFECTE_AI=0).
    Nu ridică niciodată excepții: orice problemă înseamnă None, iar efectele se aleg prudent."""
    try:
        k = cheie()
        if not k or os.environ.get("EFECTE_AI", "1") == "0":
            return None
        a = amprenta(baza)
        if a in MEMORIE:
            return MEMORIE[a]
        vechi = _din_fisier().get(a)
        if isinstance(vechi, dict) and set(CAMPURI) <= set(vechi):
            MEMORIE[a] = {c: vechi[c] is True for c in CAMPURI}
            return MEMORIE[a]
        if OPRIT["cota"]:                    # cota plină: pozele știute vin din memorie, cele noi nu se mai întreabă
            return None
        try:
            rez = _intreaba(baza, k, timp)
        except _Opreste as e:
            print(f"   ochiul scenei: {e}; restul pozelor se aleg fără el", file=sys.stderr)
            OPRIT["cota"] = True
            rez = None
        MEMORIE[a] = rez                     # și eșecul: aceeași poză nu se mai întreabă în rularea asta
        if rez is not None:
            _in_fisier(a, rez)
        return rez
    except Exception as e:                   # nimic de aici nu are voie să oprească un montaj
        print(f"   ochiul scenei: eroare neașteptată ({type(e).__name__}), merg fără el", file=sys.stderr)
        return None


def test():
    r = citeste('```json\n{"cascada": true, "flori": "true", "papadii": 1, "rau_curge": false}\n```')
    assert r["cascada"] and r["flori"] and not r["papadii"] and not r["rau_curge"] and set(r) == set(CAMPURI), r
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
    # rețea stricată, răspuns ciudat, fișier de memorie stricat: None, fără excepții, și poza nu se mai întreabă
    import tempfile
    import unittest.mock as um
    global FISIER
    vechi_f = FISIER
    with tempfile.TemporaryDirectory() as d, um.patch.dict(os.environ, {"GEMINI_API_KEY": "x", "EFECTE_AI": "1"}):
        FISIER = Path(d) / "m.json"
        FISIER.write_text("null")
        poza = np.random.default_rng(1).integers(0, 255, (90, 160, 3)).astype(np.uint8)
        cereri = []

        class Raspuns:
            def __init__(self, corp):
                self.corp = corp

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def read(self):
                return self.corp
        try:
            import http.client
            for greseala in (http.client.IncompleteRead(b""), b'{"candidates": [{"content": {"parts": [{"text": null}]}}]}',
                             b'{"candidates": []}', b'[1, 2]'):
                MEMORIE.clear()
                OPRIT["cota"] = False

                def fals(cerere, timeout=0, g=greseala):
                    cereri.append(1)
                    if isinstance(g, Exception):
                        raise g
                    return Raspuns(g)
                with um.patch("urllib.request.urlopen", fals):
                    assert vede(poza) is None
                    n = len(cereri)
                    assert vede(poza) is None and len(cereri) == n, "eșecul se ține minte"
            MEMORIE.clear()
            OPRIT["cota"] = False
            bun = b'{"candidates": [{"content": {"parts": [{"text": "{\\"cascada\\": true}"}]}}]}'
            with um.patch("urllib.request.urlopen", lambda c, timeout=0: Raspuns(bun)):
                assert vede(poza)["cascada"]
            assert json.loads(FISIER.read_text())[amprenta(poza)]["cascada"], "răspunsul se scrie în memorie"
            FISIER.write_text(json.dumps({amprenta(poza): {c: "da" for c in CAMPURI}}))
            MEMORIE.clear()
            assert not any(vede(poza).values()), "din memorie se iau doar true/false adevărate"
            MEMORIE.clear()
            OPRIT["cota"] = False
            FISIER.write_text("{}")

            def e429(c, timeout=0):
                raise urllib.error.HTTPError(c.full_url, 429, "cota", {}, None)
            with um.patch("urllib.request.urlopen", e429):
                assert vede(poza) is None and OPRIT["cota"], "cota plină oprește întrebările"
                FISIER.write_text(json.dumps({amprenta(poza): {c: c == "papadii" for c in CAMPURI}}))
                MEMORIE.clear()
                assert vede(poza)["papadii"], "cu cota plină, pozele știute se iau tot din memorie"
        finally:
            FISIER = vechi_f
            MEMORIE.clear()
            OPRIT["cota"] = False
    print("ochi_scena: test OK")


def main():
    if "--test" in sys.argv:
        return test()
    for cale in sys.argv[1:]:
        print(cale, json.dumps(vede(np.asarray(Image.open(cale).convert("RGB"))), ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
