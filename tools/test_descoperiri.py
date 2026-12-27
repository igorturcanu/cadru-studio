#!/usr/bin/env python3
"""Testele robotului Descoperiri GitHub (fără internet).

  python3 tools/test_descoperiri.py
"""
import json
import os
import sys
import tempfile
import types
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import descoperiri as dz  # noqa: E402


def colecteaza_proba():
    acum = datetime.now(timezone.utc)
    dz.gh, dz.PAUZA_CAUTARE = dz.gh_proba(dz.date_proba(acum)), 0
    s = json.loads(dz.SETARI.read_text(encoding="utf-8"))
    avert = []
    return dz.colecteaza("igorturcanu", s, acum, avert), s, avert


class Teste(unittest.TestCase):
    def test_colectare(self):
        date, s, avert = colecteaza_proba()
        self.assertEqual(avert, [])
        c = date["candidati"]
        self.assertIn("miqdadbadjuber/luna", c)              # stea de săptămâna asta (ca în captura lui Igor)
        self.assertNotIn("bob/vechi", c)                    # stea veche și depozit neatins: nu intră
        self.assertIn("bob/house3d", c)                     # publicat de cineva urmărit
        self.assertEqual(date["versiuni"][0]["versiune"], "r190")
        self.assertFalse(any(n.startswith("igorturcanu/") for n in c))

    def test_raport_si_avertismente(self):
        date, s, avert = colecteaza_proba()
        r = dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert)
        for titlu in ("Ce se poate folosi", "Idei de proiecte noi", "oamenii pe care îi urmărești", "Versiuni noi", "Nou și popular"):
            self.assertIn(titlu, r)
        self.assertIn("drepturi de autor", r)               # luna e și downloader de YouTube
        self.assertIn("fără licență declarată", r)

    def test_fara_urmariti(self):
        date, s, avert = colecteaza_proba()
        date["urmariti"], date["activitate"] = [], []
        r = dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert)
        self.assertIn("Încă nu urmărești pe nimeni", r)

    def test_gemini_nu_poate_inventa_depozite(self):
        date, s, avert = colecteaza_proba()
        raspuns = {"rezumat": "x", "potriviri": [{"repo": "ana/ro-tts", "proiect": "Glas Studio", "cum_folosim": "voce"},
                                                  {"repo": "inventat/nu-exista", "proiect": "Cadru Studio"}],
                   "idei_noi": [{"titlu": "Idee", "de_ce": "y", "din_repo": ["inventat/nu-exista", "bob/house3d"]}],
                   "sugestii": ["s1", 5]}
        fals = types.ModuleType("fabrica")
        fals.gemini = lambda: None
        fals.cere_json = lambda client, prompt, incercari=2: json.loads(json.dumps(raspuns))
        sys.modules["fabrica"] = fals
        os.environ["GEMINI_API_KEY"] = "test"
        try:
            a, motiv = dz.potrivire_gemini(date, s)
        finally:
            del sys.modules["fabrica"], os.environ["GEMINI_API_KEY"]
        self.assertEqual([p["repo"] for p in a["potriviri"]], ["ana/ro-tts"])
        self.assertEqual(a["idei_noi"][0]["din_repo"], ["bob/house3d"])
        self.assertEqual(a["sugestii"], ["s1"])
        self.assertIn("1 depozite inventate", motiv)

    def test_gemini_cade_raportul_tot_iese(self):
        date, s, avert = colecteaza_proba()
        fals = types.ModuleType("fabrica")
        fals.gemini = lambda: None
        def cade(*a, **k):
            raise RuntimeError("429 quota")
        fals.cere_json = cade
        sys.modules["fabrica"] = fals
        os.environ["GEMINI_API_KEY"] = "test"
        try:
            a, motiv = dz.potrivire_gemini(date, s)
        finally:
            del sys.modules["fabrica"], os.environ["GEMINI_API_KEY"]
        self.assertIsNone(a)
        self.assertIn("Gemini nu a mers", motiv)

    def test_linia_de_comanda(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(dz.main(["--test", "--raport", f"{d}/r.md"]), 0)
            self.assertIn("🔭 Descoperiri GitHub", Path(f"{d}/r.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
