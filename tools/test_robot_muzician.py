#!/usr/bin/env python3
"""Testele robotului muzician, ale Urechii și ale uneltelor luate ca idee din Luna.

  python3 tools/test_robot_muzician.py
"""
import math
import random
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compune_muzica as cm  # noqa: E402
import taie_taceri as tt  # noqa: E402
import urechea  # noqa: E402


def partitura(seed, secunde=240):
    p = cm.parametri(seed)
    c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
    fraze = c.compune(secunde)
    return p, c, fraze


def note_wav(cale, distanta, secunde=70):
    """Un fișier de test: note scurte de pian sintetic la fiecare `distanta` secunde."""
    sr = 22050
    x = np.zeros(int(secunde * sr), np.float32)
    t = np.arange(int(1.2 * sr)) / sr
    ton = (np.sin(2 * np.pi * 330 * t) * np.exp(-t * 3)).astype(np.float32)
    for k, s in enumerate(np.arange(0.5, secunde - 1.5, distanta)):
        i = int(s * sr)
        x[i:i + len(ton)] += ton * (0.25 + 0.05 * (k % 3))
    y = np.stack([x, np.roll(x, 40)], 1) * 0.3
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "-",
                    "-af", "loudnorm=I=-18:TP=-2", str(cale)], input=y.tobytes(), check=True)


class Robot(unittest.TestCase):
    def test_fara_note_rare(self):
        """Regula lui Igor: nicio pauză lungă între note, la nicio combinație de instrumente."""
        for seed in range(1, 25):
            _, c, _ = partitura(seed)
            self.assertLess(cm.pauza_maxima(c.note), cm.REGULI_IMPLICITE["pauza_max_sec"], f"seed {seed}")

    def test_note_pe_secunda(self):
        for seed in (3, 7, 59):
            _, c, _ = partitura(seed)
            dens = len(c.note) / max(n[0] for n in c.note)
            self.assertGreater(dens, 2.0, f"seed {seed}: prea puține note ({dens:.2f}/s)")

    def test_tema_revine(self):
        """Tema A se ține minte: melodia de la început apare din nou mai târziu."""
        p, c, _ = partitura(59, 300)
        mel = cm.PALETE[p["paleta"]][0]
        note = [m for t, i, m, v, *_ in sorted(c.note) if i == mel and v > 0.35]
        inceput = tuple(note[:6])
        aparitii = sum(tuple(note[k:k + 6]) == inceput for k in range(1, len(note) - 6))
        self.assertGreaterEqual(aparitii, 1)

    def test_melodie_fara_salturi_mari(self):
        salturi = total = 0
        for seed in range(1, 15):
            p, c, _ = partitura(seed)
            pal = cm.PALETE[p["paleta"]]
            m = [n[2] for n in sorted(c.note) if n[3] > 0.35 and n[1] in (pal[0], pal[4])]
            d = np.abs(np.diff(m))
            salturi += int((d > 7).sum())
            total += len(d)
        self.assertLess(salturi / total, 0.03)

    def test_final_pe_tonica(self):
        for seed in (2, 11, 40):
            p, c, _ = partitura(seed)
            ultima = sorted(c.note)[-1]
            self.assertEqual(ultima[2] % 12, p["tonica"] % 12)

    def test_reguli_gresite_nu_blocheaza(self):
        """Un singur mod, o singură paletă sau valori greșite în JSON: robotul merge mai departe."""
        import json as js
        vechi = cm.REGULI_FISIER
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "r.json"
            f.write_text(js.dumps({"moduri": ["minor", "frigian"], "palete_interzise": list(range(1, 12)),
                                   "lufs": "-18,ametadata", "bpm_min": 90, "bpm_max": 70}))
            cm.REGULI_FISIER = f
            try:
                r = cm.reguli()
                self.assertEqual(r["moduri"], ["minor"])
                self.assertEqual(r["lufs"], -18)
                self.assertLessEqual(r["bpm_min"], r["bpm_max"])
                self.assertEqual(len(cm.plan_piese("o temă", 5)), 5)
            finally:
                cm.REGULI_FISIER = vechi

    def test_bucata_pentru_clip(self):
        info = {"secunde": 300, "fraze_sec": [20, 40, 60, 80, 100, 120]}
        a, b = cm.bucata_pentru_clip(info, 58)
        self.assertEqual((a, b), (0.0, 60))
        a, b = cm.bucata_pentru_clip(info, 41)
        self.assertAlmostEqual(b - a, 40)

    def test_reguli_din_fisier(self):
        r = cm.reguli()
        self.assertEqual(r["pauza_max_sec"], 1.2)
        self.assertIn("major", r["moduri"])

    def test_piesa_reala_trece_de_urechea(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "p.wav"
            info = cm.compune(out, 59, secunde=75)
            v = urechea.asculta(out)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertAlmostEqual(v["lufs"], -18, delta=1.0)
            self.assertLess(v["varf_db"], -1.0)
            self.assertTrue(info["fraze_sec"])
            self.assertIn("pian", info["instrumente"])


class Somn(unittest.TestCase):
    """Modul „Somn”: mai lent, mai încet, mai jos, fără accente, dar tot fără goluri între note."""

    def partitura(self, seed, secunde=200):
        p = cm.parametri(seed, None, "somn")
        c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
        c.compune(secunde)
        return p, c

    def test_lin_si_fara_goluri(self):
        r = cm.reguli("somn")
        for seed in range(1, 21):
            p, c = self.partitura(seed)
            self.assertTrue(50 <= p["bpm"] <= 56, p["bpm"])
            self.assertLessEqual(cm.pauza_maxima(c.note), r["pauza_max_sec"], f"seed {seed}")
            mel = [n for n in c.note if n[1] not in ("pad_cald", "corzi", "contrabas")]
            self.assertLess(max(n[3] for n in mel), 0.36, f"seed {seed}: o notă prea tare")
            self.assertLess(max(n[2] for n in c.note if n[1] != "clopotei"), 92, f"seed {seed}: notă prea înaltă")

    def test_instrumentele_noi_exista(self):
        for instr in {i for pal in cm.PALETE_SOMN for i in pal if i} | {"clopotei"}:
            self.assertTrue(list((cm.SAMPLES / instr).glob("*.mp3")), instr)

    def test_reguli_somn_din_fisier(self):
        r = cm.reguli("somn")
        self.assertLessEqual(r["lufs"], -20)
        self.assertLessEqual(r["bpm_max"], 60)
        with self.assertRaises(ValueError):
            cm.reguli("rock")

    def test_piesa_somn_trece_de_urechea(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "s.wav"
            info = cm.compune(out, 30, secunde=90, stil="somn")
            v = urechea.asculta(out, urechea.LIMITE_SOMN)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertAlmostEqual(v["lufs"], -21, delta=1.0)
            self.assertLess(v["varf_db"], -2.0)
            self.assertEqual(info["stil"], "somn")


class FabricaSomn(unittest.TestCase):
    def test_alegerea_modului(self):
        import fabrica
        self.assertEqual(fabrica.stil_muzica("auto", "Rain on a Cabin 🌧 Sleep Music with Gentle Piano"), "somn")
        self.assertEqual(fabrica.stil_muzica("auto", "Relaxing Piano • 3 Hours"), "calm")
        self.assertEqual(fabrica.stil_muzica("calm", "Sleep Music"), "calm")
        self.assertEqual(fabrica.stil_muzica("somn", ""), "somn")

    def test_limite_si_credite(self):
        import fabrica
        vechi = dict(fabrica.MUZICA_STIL), dict(fabrica.MUZICA_SURSA)
        try:
            fabrica.MUZICA_STIL["stil"] = "somn"
            self.assertEqual(fabrica.limite_urechea()["note_pe_secunda_min"], urechea.LIMITE_SOMN["note_pe_secunda_min"])
            fabrica.MUZICA_STIL["stil"] = "calm"
            self.assertEqual(fabrica.limite_urechea(), urechea.LIMITE_FABRICA)
            fabrica.MUZICA_SURSA.update({"sursa": "compozitor", "piese": [{"instrumente": ["pian_pasla", "pad_cald"]}]})
            linie = fabrica.linie_muzica()
            self.assertIn("soft felt piano", linie)
            self.assertIn("VSCO 2", linie)
        finally:
            fabrica.MUZICA_STIL.update(vechi[0])
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update(vechi[1])


class UrecheaPeNatura(unittest.TestCase):
    """Fabrica: Urechea ascultă mixajul muzică + natură și dă natura mai încet când acoperă melodia;
    raportul arată nota fiecărei piese și de ce."""

    def test_natura_prea_tare_se_da_mai_incet(self):
        import fabrica
        import make_video as mv
        sr = 22050
        t = np.arange(sr * 40) / sr
        muz = sum(0.1 * np.sin(2 * np.pi * f * t) for f in (1046.5, 1318.5, 1568.0, 2093.0))
        nat = 0.3 * np.random.default_rng(3).standard_normal(len(t))
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            a = d / "muzica.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
                            str(a)], input=muz.astype(np.float32).tobytes(), check=True)
            sub = []

            def mix_fals(audio, kind, below_db):          # natura cu atât mai încet cu cât below_db e mai mare
                sub.append(below_db)
                out = d / f"mix_{below_db:g}.wav"
                x = muz + nat * 10 ** (-(below_db - 6) / 20)
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
                                str(out)], input=x.astype(np.float32).tobytes(), check=True)
                return out

            vechi = getattr(mv, "add_ambient_fara_ureche", None), mv.add_ambient
            try:
                mv.add_ambient_fara_ureche = mix_fals
                fabrica.NATURA_URECHE.clear()
                fabrica.ambient_ascultat(a, "valuri", 6)
            finally:
                if vechi[0] is None:
                    del mv.add_ambient_fara_ureche
                else:
                    mv.add_ambient_fara_ureche = vechi[0]
                mv.add_ambient = vechi[1]
            self.assertGreater(len(sub), 1, "natura prea tare trebuia dată mai încet")
            self.assertEqual(sub, sorted(sub))
            self.assertLessEqual(len(sub), 3)
            self.assertTrue(fabrica.NATURA_URECHE["ok"], fabrica.NATURA_URECHE)   # dintr-o corectură, cât trebuie
            self.assertEqual(fabrica.NATURA_URECHE["sub_db"], sub[-1])
            self.assertEqual(fabrica.NATURA_URECHE["pornire_db"], 6)

    def test_raportul_are_nota_si_motivul(self):
        import fabrica
        r = fabrica.randuri_urechea([
            {"fisier": "a.wav", "ok": True, "nota_om": 90, "urechea": []},
            {"fisier": "b.wav", "ok": False, "nota_om": 60, "urechea": ["note care se freacă"]},
            {"fisier": "c.wav", "ok": False, "urechea": ["note rare"]}])
        self.assertIn("| a.wav | 90 | ✅ | fără probleme |", r)
        self.assertIn("| b.wav | 60 | ❌ respinsă | note care se freacă |", r)
        self.assertIn("| c.wav | – | ❌ respinsă | note rare |", r)


class Terapeutic(unittest.TestCase):
    """Modul „Terapeutic” (învățat din canalele de muzică terapeutică): ambient, note rare, fundal care nu tace."""

    def test_partitura_ambient(self):
        r = cm.reguli("terapeutic")
        for seed in range(1, 11):
            p = cm.parametri(seed, None, "terapeutic")
            c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
            c.compune(200)
            self.assertLessEqual(cm.pauza_maxima(c.note), r["pauza_max_sec"], f"seed {seed}")
            pad = sorted(n[0] for n in c.note if n[1] == "pad_cald")
            self.assertTrue(pad and pad[0] < 1, f"seed {seed}: fundalul trebuie să înceapă imediat")
            self.assertLess(max(b - a for a, b in zip(pad, pad[1:])), 12, f"seed {seed}: gol în fundal")

    def test_acordaj(self):
        p = cm.parametri(4, None, "terapeutic")
        self.assertEqual(cm.acordaj_pentru(p, 432), (p["tonica"], 432 / 440))
        ton, r = cm.acordaj_pentru(p, 528)
        hz = 440 * 2 ** ((ton - 69) / 12) * r
        octave = math.log2(528 / hz)
        self.assertAlmostEqual(octave, round(octave), places=6)   # tonica sună chiar pe 528 Hz (sau o octavă)
        self.assertEqual(cm.acordaj_pentru(p, None), (p["tonica"], 1.0))
        with self.assertRaises(ValueError):
            cm.compune(Path(tempfile.gettempdir()) / "x.wav", 1, secunde=30, stil="calm", frecventa=528)
        with self.assertRaises(ValueError):
            cm.compune(Path(tempfile.gettempdir()) / "x.wav", 1, secunde=30, stil="terapeutic", frecventa=500)

    def test_piesa_trece_de_urechea(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "t.wav"
            info = cm.compune(out, 4, secunde=120, stil="terapeutic", frecventa=528)
            v = urechea.asculta(out, urechea.LIMITE_TERAPEUTIC)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertAlmostEqual(v["lufs"], -20, delta=1.0)
            self.assertEqual(info["stil"], "terapeutic")


class Zen(unittest.TestCase):
    """Modul „Zen” (învățat din clipurile cu flaut de bambus, erhu și guzheng): pentatonic, fără goluri, instrumente reale."""

    def test_partitura_pentatonica(self):
        r = cm.reguli("zen")
        for seed in range(1, 13):
            p = cm.parametri(seed, None, "zen")
            self.assertIn(p["mod"], cm.MODURI_PENTA)
            c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
            fraze = c.compune(150)
            self.assertLessEqual(cm.pauza_maxima(c.note), r["pauza_max_sec"], f"seed {seed}")
            gama = cm.MODURI_PENTA[p["mod"]]
            straine = [n for n in c.note if (n[2] - p["tonica"]) % 12 not in gama]
            self.assertEqual(straine, [], f"seed {seed}: note din afara gamei pentatonice")
            self.assertEqual(fraze, sorted(fraze), f"seed {seed}: frazele trebuie să fie în ordine")
            mel = cm.PALETE_ZEN[p["paleta"]][0]
            self.assertTrue(any(n[1] == mel for n in c.note), f"seed {seed}: lipsește melodia ({mel})")

    def test_instrumentele_exista_si_sunt_acordate(self):
        for nume in ("guzheng", "xiao", "erhu", "flaut_bambus"):
            note = cm.instrument(nume)
            self.assertGreaterEqual(len(note), 10, nume)
            self.assertTrue(all(len(x) > cm.SR for x in note.values()), f"{nume}: note prea scurte")
        import construieste_samples as cs
        for nume in ("xiao", "erhu", "flaut_bambus"):
            for midi, x in list(cm.instrument(nume).items())[::4]:
                self.assertLess(abs(cs.acord_masurat(x, midi)), 25, f"{nume} {midi}: notă falsă")

    def test_alunecarea_erhu(self):
        y = cm.nota_expresiva("erhu", 69, lungime=1.5, de_la=67, alunecare=0.3)
        self.assertEqual(len(y), int(1.5 * cm.SR))
        self.assertTrue(np.isfinite(y).all())
        self.assertLess(float(np.abs(y[-200:]).max()), 0.02, "nota trebuie să se stingă lin, fără clic")

    def test_coarda_ciupita_vie(self):
        """Guzheng-ul „ca de om”: aceeași notă în alt moment poate suna altfel (alt sample), ciupită încet e mai
        închisă la culoare, iar la același moment iese identic (aceeași piesă la același seed)."""
        cm.CIUPITE_VII[0] = True
        try:
            a = cm.ciupita_vie("guzheng", 64, 0.3, 12.5, 2.0)
            self.assertTrue(np.array_equal(a, cm.ciupita_vie("guzheng", 64, 0.3, 12.5, 2.0)))
            self.assertTrue(np.isfinite(a).all())
            self.assertLess(float(np.abs(a[-200:]).max()), 0.02, "coarda trebuie oprită lin, fără clic")

            def inalte(x):
                X = np.abs(np.fft.rfft(x[:cm.SR, 0]))
                f = np.fft.rfftfreq(cm.SR, 1 / cm.SR)
                return X[f > 3000].sum() / X.sum()
            self.assertLess(inalte(cm.ciupita_vie("guzheng", 64, 0.06, 3.0)), inalte(cm.ciupita_vie("guzheng", 64, 0.32, 3.0)))
            lungimi = {len(cm.ciupita_vie("guzheng", 64, 0.2, t / 10, 2.0)) for t in range(12)}
            self.assertGreater(len(lungimi), 3, "lungimea notelor trebuie să varieze puțin")
        finally:
            cm.CIUPITE_VII[0] = False

    def test_a_doua_voce_erhu_sub_flaut(self):
        p = cm.parametri(7, None, "zen")
        p["paleta"] = 0                                   # flaut de bambus + guzheng
        c = cm.Compozitor(p, random.Random(7))
        c.compune(240)
        lungi = [n for n in c.note if n[1] == "erhu" and n[5] and n[5] > 4]
        self.assertGreaterEqual(len(lungi), 4, "erhu-ul trebuie să țină note lungi sub flaut")

    def test_piesa_trece_de_urechea(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "z.wav"
            info = cm.compune(out, 5, secunde=100, stil="zen")
            v = urechea.asculta(out, urechea.LIMITE_ZEN)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertAlmostEqual(v["lufs"], -19, delta=1.0)
            self.assertIn("pentatonic", info["tonalitate"])

    def test_fabrica_alege_zen_si_fantana(self):
        import fabrica
        import natura
        self.assertEqual(fabrica.stil_muzica("auto", "Chinese Zen Music: Bamboo Flute, Erhu & Guzheng"), "zen")
        self.assertEqual(fabrica.stil_muzica("auto", "Zen Garden • Relaxing Music"), "zen")
        self.assertEqual(fabrica.stil_muzica("auto", "Mossy Waterfall 528 Hz Healing Music"), "terapeutic")
        self.assertEqual(natura.alege("Peaceful Bamboo Fountain Sounds & Healing Piano"), "fantana_bambus")
        self.assertEqual(natura.alege("Mossy waterfall in the forest"), "cascada")
        # o cascadă sau o fântână de marmură nu primește sunetul fântânii de bambus (descrierea ar minți)
        self.assertEqual(natura.alege("cascadă sub lună cu fântână de marmură"), "cascada")
        self.assertEqual(natura.alege("Japanese garden with koi pond"), "lac")
        self.assertEqual(natura.alege("Zen garden with bamboo"), "fantana_bambus")
        # stilul cerut câștigă în fața peisajului; „orientare” nu e „oriental”
        self.assertEqual(fabrica.stil_muzica("auto", "Bamboo forest sleep music"), "somn")
        self.assertEqual(fabrica.stil_muzica("auto", "Lake with vertical orientation"), "calm")
        self.assertEqual(fabrica.stil_muzica("auto", "Bamboo Forest • Relaxing Music"), "zen")
        vechi = dict(fabrica.MUZICA_STIL), dict(fabrica.MUZICA_SURSA)
        try:
            fabrica.MUZICA_STIL["stil"] = "zen"
            fabrica.MUZICA_SURSA.update({"sursa": "compozitor", "piese": [{"instrumente": ["flaut_bambus", "guzheng"]}]})
            linie = fabrica.linie_muzica()
            self.assertIn("Simone Piervergili", linie)
            self.assertIn("Pufermufin", linie)
            self.assertNotIn("xiao", linie)                # doar instrumentele din piesă
            self.assertIn("bamboo flute and guzheng", fabrica.ce_se_aude(4))
            self.assertNotIn("Salamander", linie)          # fără pian, fără creditul pianului
            self.assertNotIn("VSCO", linie)
        finally:
            fabrica.MUZICA_STIL.update(vechi[0])
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update(vechi[1])


class Noapte(unittest.TestCase):
    """Modul „Noapte” (învățat din clipurile Pinterest cu cer înstelat): fundal continuu, dronă joasă, clopoței ca stelele."""

    def test_partitura_noapte(self):
        r = cm.reguli("noapte")
        for seed in range(1, 7):
            p = cm.parametri(seed, None, "noapte")
            self.assertIn(p["mod"], r["moduri"])
            c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
            c.compune(90)
            self.assertLessEqual(cm.pauza_maxima(c.note), r["pauza_max_sec"], f"seed {seed}")
            jos = [f for _, _, f, *_ in c.tonuri]
            self.assertTrue(jos and 30 <= min(jos) <= 62, f"seed {seed}: lipsește drona joasă ({jos})")
            sus = [n for n in c.note if n[1] in ("clopotei", "clopotei_vant") and n[2] >= 84]
            self.assertGreater(len(sus), 20, f"seed {seed}: prea puține „stele” (clopoței sus)")
            self.assertGreater(max(abs(n[4]) for n in sus), 0.7, "clopoțeii trebuie împrăștiați larg stânga-dreapta")

    def test_piesa_trece_de_urechi(self):
        import urechea_om
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "n.wav"
            info = cm.compune(out, 3, secunde=80, stil="noapte")
            v = urechea.asculta(out, urechea.LIMITE_NOAPTE)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertEqual(info["stil"], "noapte")
            self.assertIn("noapte", urechea_om.LIMITE_OM)

    def test_fabrica_alege_noapte(self):
        import fabrica
        self.assertEqual(fabrica.stil_muzica("auto", "Aurora over a Tropical Beach 🌌 Sleep Music"), "noapte")
        self.assertEqual(fabrica.stil_muzica("auto", "Starry Night Lake • Relaxing Piano"), "noapte")
        self.assertEqual(fabrica.stil_muzica("auto", "Full Moon Garden 528 Hz healing"), "terapeutic")
        self.assertEqual(fabrica.stil_muzica("auto", "Moonlit bamboo flute zen"), "zen")
        self.assertEqual(fabrica.stil_muzica("auto", "Rain on a Cozy Cabin Window • Sleep Music"), "somn")
        self.assertEqual(fabrica.stil_muzica("auto", "Starfish beach morning"), "calm")
        vechi = dict(fabrica.MUZICA_STIL)
        try:
            fabrica.MUZICA_STIL["stil"] = "noapte"
            self.assertIn("night-sky", fabrica.ce_se_aude(2))
            self.assertEqual(fabrica.limite_urechea()["note_pe_secunda_min"], urechea.LIMITE_NOAPTE["note_pe_secunda_min"])
        finally:
            fabrica.MUZICA_STIL.update(vechi)


class Handpan(unittest.TestCase):
    """Modul „Handpan” (învățat de la Malte Marten, Yatao): gama handpan-ului, fără goluri, instrumente reale CC0."""

    def test_partitura_handpan(self):
        r = cm.reguli("handpan")
        for seed in range(1, 9):
            p = cm.parametri(seed, None, "handpan")
            self.assertIn(p["mod"], cm.MODURI_HANDPAN)
            c = cm.Compozitor(p, random.Random(seed * 7919 + 1))
            fraze = c.compune(120)
            self.assertLessEqual(cm.pauza_maxima(c.note), r["pauza_max_sec"], f"seed {seed}")
            gama = cm.MODURI_HANDPAN[p["mod"]]
            straine = [n for n in c.note if n[1] == "handpan" and (n[2] - p["tonica"]) % 12 not in gama]
            self.assertEqual(straine, [], f"seed {seed}: note de handpan din afara gamei")
            self.assertEqual(fraze, sorted(fraze))
            self.assertTrue(any(n[1] == "handpan" for n in c.note), f"seed {seed}: lipsește handpan-ul")

    def test_instrumentele_lume_exista_si_sunt_acordate(self):
        import construieste_samples as cs
        for nume, minim in (("handpan", 12), ("nai", 10), ("didgeridoo", 1), ("bol", 1), ("clopotei_vant", 4)):
            note = cm.instrument(nume)
            self.assertGreaterEqual(len(note), minim, nume)
        for nume in ("handpan", "nai"):
            for midi, x in list(cm.instrument(nume).items())[:-1:3]:
                self.assertLess(abs(cs.acord_masurat(x, midi)), 25, f"{nume} {midi}: notă falsă")

    def test_piesa_trece_de_urechea(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "h.wav"
            info = cm.compune(out, 3, secunde=100, stil="handpan")
            v = urechea.asculta(out, urechea.LIMITE_HANDPAN)
            self.assertTrue(v["ok"], v["probleme"])
            self.assertIn("handpan", info["instrumente"])
            self.assertIn("(handpan)", info["tonalitate"])

    def test_spa_cu_bol(self):
        p = next(cm.parametri(s, None, "terapeutic") for s in range(1, 60)
                 if cm.PALETE_TERAPEUTIC[cm.parametri(s, None, "terapeutic")["paleta"]][3] == "bol")
        c = cm.Compozitor(p, random.Random(5))
        c.compune(120)
        self.assertTrue(any(n[1] == "bol" for n in c.note), "paleta de spa trebuie să aibă bolul tibetan")

    def test_fabrica_alege_handpan_si_credite(self):
        import fabrica
        self.assertEqual(fabrica.stil_muzica("auto", "Handpan Music for Meditation • Forest River"), "handpan")
        self.assertEqual(fabrica.stil_muzica("auto", "Hang drum & didgeridoo"), "handpan")
        self.assertEqual(fabrica.stil_muzica("auto", "Handpan 432 Hz healing"), "terapeutic")
        self.assertEqual(fabrica.stil_muzica("auto", "Hanging gardens at dawn"), "calm")
        vechi = dict(fabrica.MUZICA_STIL), dict(fabrica.MUZICA_SURSA)
        try:
            fabrica.MUZICA_STIL["stil"] = "handpan"
            fabrica.MUZICA_SURSA.update({"sursa": "compozitor", "piese": [{"instrumente": ["handpan", "nai"]}]})
            linie = fabrica.linie_muzica()
            self.assertIn("GAMEDRIX974", linie)
            self.assertIn("timohanes", linie)
            self.assertNotIn("gazbooth", linie)
            self.assertIn("handpan and pan flute", fabrica.ce_se_aude(3))
        finally:
            fabrica.MUZICA_STIL.update(vechi[0])
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update(vechi[1])


class FabricaReferintaSiEsantion(unittest.TestCase):
    """Fabrica alege singură referința potrivită temei și verifică un eșantion de 2 minute (nu tot clipul)."""

    def setUp(self):
        import fabrica
        self.fabrica = fabrica
        self.vechi = dict(fabrica.MUZICA_STIL)

    def tearDown(self):
        self.fabrica.MUZICA_STIL.clear()
        self.fabrica.MUZICA_STIL.update(self.vechi)
        self.fabrica.REFERINTA.clear()

    def test_alege_referinta_dupa_tema(self):
        f = self.fabrica
        with tempfile.TemporaryDirectory() as d:
            f.MUZICA_STIL["stil"] = "zen"
            raport = {}
            ref = f.alege_referinta({"tema_en": "bamboo water fountain in a zen garden"}, "fântână de bambus", d, raport)
            self.assertIsNotNone(ref)
            self.assertIn("bambus", ref["tema_ro"])
            self.assertTrue(Path(f.REFERINTA["model"]).exists())
            self.assertEqual(raport["referinta"]["link"], ref["link"])
            f.MUZICA_STIL["stil"] = "calm"
            raport = {}
            self.assertIsNone(f.alege_referinta({"tema_en": "Relaxing Piano Music"}, "pian relaxant", d, raport))
            self.assertNotIn("referinta", raport)
            self.assertEqual(f.REFERINTA, {})

    def test_referinta_muta_culorile_pozei(self):
        from PIL import Image
        f = self.fabrica
        import ochi
        with tempfile.TemporaryDirectory() as d:
            f.MUZICA_STIL["stil"] = "zen"
            f.alege_referinta({"tema_en": "bamboo water fountain in a zen garden"}, "fântână de bambus", d, {})
            poza = Path(d) / "p.jpg"
            rr = np.random.default_rng(3)
            a = np.clip(rr.normal(128, 40, (180, 320, 3)), 0, 255).astype(np.uint8)
            a[..., 0] = np.clip(a[..., 0].astype(int) + 60, 0, 255)       # o poză prea roșie
            Image.fromarray(a).save(poza, quality=95)
            raport = {}
            f.referinta_pe_poza(poza, raport)
            rand = raport["referinta_poze"][0]
            self.assertIn("pastrat", rand)
            if rand["pastrat"]:
                mm, _ = ochi._ycc_stat(Image.open(f.REFERINTA["model"]).convert("RGB"))
                m0, _ = ochi._ycc_stat(Image.fromarray(a))
                m1, _ = ochi._ycc_stat(Image.open(poza).convert("RGB"))
                self.assertLess(abs(m1[2] - mm[2]), abs(m0[2] - mm[2]))      # mai aproape de paleta referinței

    def test_esantion_de_doua_minute(self):
        """Pe un clip de 4 minute: Echilibrul și Ochiul văd 2 minute, raportul are secțiunea; fără Gemini, Urechea
        comparativă nu se cheamă (client None) și nimic nu se oprește."""
        f = self.fabrica
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            v = d / "clip.mp4"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=12:d=240",
                            "-f", "lavfi", "-i", "sine=frequency=330:duration=240", "-shortest", "-c:v", "libx264",
                            "-preset", "ultrafast", "-g", "24", "-c:a", "aac", str(v)], check=True)
            raport = {}
            rez = f.verifica_esantion(v, 240.0, d, raport, None)
            self.assertIs(rez, raport["esantion"])
            self.assertEqual(rez["de_la"], 60)
            self.assertLessEqual(abs(cm_durata(d / "esantion.mp4") - 120), 3)
            self.assertIn("echilibru", rez)
            self.assertEqual(len(rez["ochi"]["note"]), 6)
            self.assertNotIn("urechea_comparativa", rez)
            text = "\n".join(f.randuri_esantion(rez))
            self.assertIn("Verificarea pe eșantion", text)
            self.assertIn("Ochiul pe cadre", text)
            rez = f.verifica_esantion(v, 240.0, d, {}, None, somn=True)
            self.assertIn("lumina_finala", rez["echilibru"])
            # Urechea comparativă cu Gemini care cade (cota plină): pasul se sare, raportul spune de ce
            import urechea_comparativa as uc
            vechi = uc.compara
            uc.compara = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("429 RESOURCE_EXHAUSTED"))
            try:
                rez = f.verifica_esantion(v, 240.0, d, {}, object(), scurt=True)
            finally:
                uc.compara = vechi
            self.assertIn("eroare", rez["urechea_comparativa"])
            self.assertIn("sărită", "\n".join(f.randuri_esantion(rez)))


def cm_durata(cale):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0",
                                 str(cale)], capture_output=True, text=True, check=True).stdout)


class Natura(unittest.TestCase):
    def test_tema_dupa_imagine(self):
        import natura
        self.assertEqual(natura.alege("Ocean sunset on a tropical beach"), "valuri")
        self.assertEqual(natura.alege("Mossy waterfall in the forest"), "cascada")
        self.assertEqual(natura.alege("Rain on a cozy cabin window"), "ploaie")
        self.assertEqual(natura.alege("Thunderstorm over the mountains"), "furtuna")
        self.assertEqual(natura.alege("Campfire under the stars"), "foc")
        self.assertIsNone(natura.alege("Golden vineyards"))

    def test_fisiere_si_bucla(self):
        import natura
        for nume in natura.SUNETE:
            self.assertTrue(natura.fisier(nume).exists(), nume)
        x = np.random.default_rng(1).normal(0, 0.1, (natura.SR * 20, 2)).astype(np.float32)
        y = natura.bucla(x, 50)
        self.assertEqual(len(y), natura.SR * 50)
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(natura.strat("parau", 30, Path(d) / "p.wav"))
            self.assertFalse(natura.strat("nu_exista", 30, Path(d) / "n.wav"))

    def test_fabrica_alege_stilul_si_sunetul(self):
        import fabrica
        self.assertEqual(fabrica.stil_muzica("auto", "Mossy Waterfall 528 Hz Healing Music"), "terapeutic")
        self.assertEqual(fabrica.stil_muzica("auto", "Deep Meditation • Ocean"), "terapeutic")
        self.assertEqual(fabrica.frecventa_din("Ocean Waves 432Hz • Sleep"), 432)
        self.assertIsNone(fabrica.frecventa_din("3 Hours 4K"))
        self.assertEqual(fabrica.sunet_potrivit({"sunet": "water", "tema_en": "forest"}), "parau")
        self.assertEqual(fabrica.sunet_potrivit({"sunet": "", "tema_en": "Ocean sunset"}), "valuri")
        self.assertIsNone(fabrica.sunet_potrivit({"sunet": "none", "tema_en": "Ocean sunset"}))
        cap = fabrica.capitole(3)
        self.assertEqual(cap[1].split()[0], "0:00")
        self.assertIn("2:30:00 Deep relaxation, part 5", cap)
        self.assertGreaterEqual(len(cap), 5)
        self.assertEqual(fabrica.capitole(0.1), [])
        self.assertNotIn("telegram", fabrica.AVERTISMENT.lower())
        self.assertGreaterEqual(len([x for x in fabrica.capitole(0.5) if ":" in x[:6]]), 3)   # minim 3 pentru YouTube
        self.assertEqual(__import__('natura').alege("Fireflies in a summer garden"), "pasari")
        vechi = dict(fabrica.MUZICA_STIL), dict(fabrica.MUZICA_SURSA)
        try:                                        # frecvența apare în descriere doar dacă chiar se aude
            fabrica.MUZICA_STIL.update(stil="terapeutic", frecventa=528)
            fabrica.MUZICA_SURSA["sursa"] = "lyria"
            self.assertNotIn("528", fabrica.ce_se_aude(3))
            fabrica.MUZICA_SURSA["sursa"] = "compozitor"
            self.assertIn("528 Hz", fabrica.ce_se_aude(3))
        finally:
            fabrica.MUZICA_STIL.update(vechi[0])
            fabrica.MUZICA_SURSA.clear()
            fabrica.MUZICA_SURSA.update(vechi[1])


class Urechea(unittest.TestCase):
    def test_respinge_note_rare(self):
        with tempfile.TemporaryDirectory() as d:
            rar, des = Path(d) / "rar.wav", Path(d) / "des.wav"
            note_wav(rar, 4.0)
            note_wav(des, 0.5)
            v_rar, v_des = urechea.asculta(rar), urechea.asculta(des)
            self.assertFalse(v_rar["ok"])
            self.assertTrue(any("note rare" in p for p in v_rar["probleme"]))
            self.assertLess(v_des["pauza_note_max"], 1.6, v_des)


class TaieTaceri(unittest.TestCase):
    def test_bucati(self):
        b = tt.bucati_pastrate(10.0, [(2.0, 5.0), (8.0, None)], 0.3)
        self.assertEqual(b, [(0.0, 2.15), (4.85, 8.15), (9.85, 10.0)])   # la final rămâne o coadă scurtă

    def test_pauze_scurte_raman(self):
        self.assertEqual(tt.bucati_pastrate(5.0, [(1.0, 1.2)], 0.3), [(0.0, 5.0)])


if __name__ == "__main__":
    unittest.main(verbosity=2)
