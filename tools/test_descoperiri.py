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


def colecteaza_proba(schimba=None):
    acum = datetime.now(timezone.utc)
    fals = dz.date_proba(acum)
    if schimba:
        schimba(fals)
    dz.gh, dz.PAUZA_CAUTARE = dz.gh_proba(fals), 0
    os.environ.pop("GITHUB_TOKEN", None)
    os.environ.pop("GH_TOKEN", None)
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
            a, erori = dz.potrivire_ai(date, s)
        finally:
            del sys.modules["fabrica"], os.environ["GEMINI_API_KEY"]
        self.assertEqual([p["repo"] for p in a["potriviri"]], ["ana/ro-tts"])
        self.assertEqual(a["idei_noi"][0]["din_repo"], ["bob/house3d"])
        self.assertEqual(a["sugestii"], ["s1"])
        self.assertIn("1 depozite inventate", a["motiv"])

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
            a, erori = dz.potrivire_ai(date, s)
        finally:
            del sys.modules["fabrica"], os.environ["GEMINI_API_KEY"]
        self.assertIsNone(a)
        self.assertIn("Gemini nu a mers", erori[0])

    def test_depozitul_lui_igor_in_cautare_nu_strica_raportul(self):
        date, s, avert = colecteaza_proba()
        self.assertNotIn("igorturcanu/cadru-studio", date["candidati"])
        for nume in date["popular"].values():
            self.assertNotIn("igorturcanu/cadru-studio", nume)
        dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert)

    def test_momelile_cu_virusi_sunt_ascunse(self):
        date, s, avert = colecteaza_proba()
        self.assertNotIn("momeala/tdr-plugin", date["candidati"])
        self.assertIn("momeala/tdr-plugin", date["suspecte"])
        self.assertTrue(dz.suspect({"name": "x", "stargazers_count": 2892, "forks_count": 5, "topics": []}))
        self.assertTrue(dz.suspect({"name": "unsloth", "stargazers_count": 40, "forks_count": 3, "topics": ["unsloth-windows-installer"]}))
        self.assertFalse(dz.suspect({"name": "bob", "stargazers_count": 4378, "forks_count": 401, "topics": ["3d", "mcp"]}))
        self.assertIn("depozite suspecte", dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert))

    def test_momeala_cu_stea_de_la_cineva_urmarit_nu_apare(self):
        def momeala(f):
            m = f["/search/repositories"]["items"][-1]
            f["/users/bob/starred"] = [{"starred_at": datetime.now(timezone.utc).isoformat(), "repo": m}]
        date, s, avert = colecteaza_proba(momeala)
        r = dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert)
        self.assertNotIn("momeala/tdr-plugin](", r)

    def test_ai_repo_ca_lista(self):
        date, s, avert = colecteaza_proba()
        a = dz.valideaza({"potriviri": [{"repo": ["x"]}, {"repo": "bob/house3d"}]}, date, "AI")
        self.assertEqual([p["repo"] for p in a["potriviri"]], ["bob/house3d"])

    def test_text_strain_curatat(self):
        t = dz.curat("Thanks @hacker see https://evil.example/x and owner/repo#12 [click](javascript:x) <img>")
        self.assertNotIn("@h", t)
        self.assertNotIn("http", t)
        self.assertNotIn("#12", t)
        self.assertFalse(set("[]()<>") & set(t))
        self.assertEqual(dz.curat(None), "")
        self.assertFalse(dz.curat("# Titlu fals").startswith("#"))
        self.assertIn("C", dz.curat("scris în C#1"))
        self.assertTrue(len(dz.curat("a" * 1000)) <= 301)

    def test_fara_urmariti_ia_autorii_stelelor(self):
        def gol(f):
            f["/users/igorturcanu/following"] = []
            f["/users/igorturcanu/starred"].append(f["/users/miqdadbadjuber/starred"][0]["repo"])
        date, s, avert = colecteaza_proba(gol)
        self.assertTrue(date["inlocuiti"])
        self.assertIn("miqdadbadjuber", date["urmariti"])
        r = dz.scrie_raport(date, dz.potrivire_simpla(date, s), "test", s, avert)
        self.assertIn("autorii stelelor tale", r)

    def test_ai_raspuns_ciudat_nu_strica(self):
        date, s, avert = colecteaza_proba()
        a = dz.valideaza({"rezumat": ["listă"], "potriviri": "text", "idei_noi": [{"titlu": 5}], "sugestii": "x"}, date, "AI")
        self.assertEqual((a["rezumat"], a["potriviri"], a["idei_noi"], a["sugestii"]), ("", [], [], []))
        self.assertNotIn("inventate", a["motiv"])
        dz.scrie_raport(date, a, a["motiv"], s, avert)

    def test_github_models_cand_gemini_cade(self):
        date, s, avert = colecteaza_proba()
        fals = types.ModuleType("fabrica")
        fals.gemini = lambda: None
        def cade(*a, **k):
            raise RuntimeError("429 quota")
        fals.cere_json = cade
        sys.modules["fabrica"] = fals
        os.environ["GEMINI_API_KEY"], os.environ["GITHUB_TOKEN"] = "test", "test"
        vechi = dz.cere_github_models
        dz.cere_github_models = lambda p: {"rezumat": "ok", "potriviri": [{"repo": "bob/house3d", "proiect": "Planora 3D"}]}
        dz.MODEL_FOLOSIT["github"] = "openai/test"
        try:
            a, erori = dz.potrivire_ai(date, s)
        finally:
            dz.cere_github_models = vechi
            del sys.modules["fabrica"], os.environ["GEMINI_API_KEY"], os.environ["GITHUB_TOKEN"]
        self.assertEqual(a["potriviri"][0]["repo"], "bob/house3d")
        self.assertIn("GitHub Models", a["motiv"])
        self.assertIn("Gemini nu a mers", erori[0])

    def test_linia_de_comanda(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(dz.main(["--test", "--raport", f"{d}/r.md"]), 0)
            self.assertIn("🔭 Descoperiri GitHub", Path(f"{d}/r.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
