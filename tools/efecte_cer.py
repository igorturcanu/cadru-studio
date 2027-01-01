#!/usr/bin/env python3
"""Cer viu: efectele „tablou viu” învățate din clipurile de pe Pinterest trimise de Igor (31 dec 2026), desenate aici,
gratuit, fără AI. Le folosește tools/efecte_vii.py (--efect stele,aurora,…), iar tools/tablou_montaj.py le alege singur.

Ce am văzut în clipuri și ce face fiecare efect:
  stele          stele care clipesc pe cerul de noapte + din când în când o stea căzătoare (plajă cu lună, grădini de noapte)
  aurora         aurora boreală: perdele verzi-turcoaz-mov care cresc încet în primele secunde și „respiră” (plaja cu palmieri)
  pasari         stoluri mici de păsări (siluete) care trec încet pe cer, bătând din aripi (globul cu cascadă, palatul pastel)
  raze           razele soarelui care pulsează lin din punctul cel mai luminos; noaptea, haloul lunii care respiră
  sclipiri       sclipiri scurte pe florile și apa luminoasă + praf de lumină care urcă încet (insulele plutitoare, meduzele)
  apa_luminoasa  valuri de lumină care vin spre noi pe apa albastră (spuma bioluminescentă); ziua, o sclipire fină pe lac
  lumini_calde   ferestrele, felinarele și focul pâlpâie cald, cu halou (cabana cu foc de tabără, grădinile cu felinare)
  apa_curge      cascadele și apa curg (unduirea din tools/apa_curge.py, aici în buclă de ~3 s, ca în clipuri)

Reguli (Igor e sensibil la mișcare): nimic nu tremură, totul e lent; lumina se adaugă „ca lumina” (amestec ecran).
"""
import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

EFECTE_CER = ("stele", "aurora", "pasari", "raze", "sclipiri", "apa_luminoasa", "lumini_calde", "apa_curge")


def lum(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def neted(x, r):
    """Estompare gaussiană a unei hărți 0..1 (float)."""
    im = Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(0.5, r)))
    return np.asarray(im, np.float32) / 255


def masca_cer(m):
    """Unde e cer (pe imaginea mică): sus, albăstrui sau întunecat, nu negru de tot (siluetele de palmier rămân
    în față) și nu foarte luminos (luna, norii luminați)."""
    h = m.shape[0]
    L = lum(m)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    sus = np.clip((0.72 - y) / 0.3, 0, 1)
    albastru = np.clip((m[..., 2] - m[..., 0] + 25) / 40, 0, 1)
    nenegru = np.clip((L - 6) / 14, 0, 1)
    nealb = np.clip((215 - L) / 60, 0, 1)
    return neted(sus * albastru * nenegru * nealb, m.shape[1] / 160)


def masca_apa(m):
    """Apa (pe imaginea mică): jos, albastru-turcoaz, cu ceva lumină."""
    h = m.shape[0]
    L = lum(m)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    jos = np.clip((y - 0.42) / 0.18, 0, 1)
    albastru = np.clip((m[..., 2] - m[..., 0] - 10) / 40, 0, 1)
    lumina = np.clip((L - 25) / 50, 0, 1)
    return neted(jos * albastru * lumina, m.shape[1] / 200)


def masca_calda(m):
    """Luminile calde (ferestre, felinare, foc): portocaliu-auriu și luminos."""
    L = lum(m)
    cald = np.clip((m[..., 0] - m[..., 2] - 50) / 50, 0, 1)
    tare = np.clip((L - 120) / 60, 0, 1)
    return np.clip(cald * tare, 0, 1)


def e_noapte(m):
    return float(lum(m).mean()) < 75


PRAG_FLORI = 0.01               # cât din poză trebuie să fie flori ca să cadă petale și să zboare fluturi (măsurat pe 37 de poze)


def masca_flori(m):
    """Florile (pe imaginea mică): pete mici colorate (mov, roz, roșu, galben, portocaliu) printre verde, sub linia
    cerului. Frunzișul de toamnă (pete mari, fără verde în jur), apusul și munții nu trec."""
    h, w = m.shape[:2]
    hsv = np.asarray(Image.fromarray(np.clip(m, 0, 255).astype(np.uint8)).convert("HSV"), np.float32)
    nuanta, sat, val = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    mov = ((nuanta > 235) | (nuanta < 12)) & (sat > 0.18) & (val > 0.35)
    galben = (nuanta >= 12) & (nuanta < 58) & (sat > 0.55) & (val > 0.75)
    verde = (nuanta >= 45) & (nuanta < 170) & (sat > 0.18) & (val > 0.15) & ~galben   # iarbă, și cea măslinie din fundal
    jos = np.linspace(0, 1, h, dtype=np.float32)[:, None] > 0.35
    f = (mov | galben) & jos
    dese = neted(f.astype(np.float32), w / 30)                 # pete mici, nu întinderi (frunze de toamnă)
    printre_verde = neted(verde.astype(np.float32), w / 25)
    return f & (dese < 0.45) & (printre_verde > 0.2)


def flori_vad(baza):
    """(cât din poză sunt flori, culorile lor de la cea mai des întâlnită): după ele se colorează petalele."""
    m = mic(baza, 256)
    f = masca_flori(m)
    parte = float(f.mean())
    if not f.any():
        return 0.0, []
    hsv = np.asarray(Image.fromarray(np.clip(m, 0, 255).astype(np.uint8)).convert("HSV"), np.float32)[..., 0] * 360 / 255
    grupe = [f & ((hsv > 235) | (hsv < 12)), f & (hsv >= 12) & (hsv < 58)]       # mov-roz-roșu, galben-portocaliu
    culori = [(int(g.sum()), tuple(int(v) for v in m[g].mean(axis=0))) for g in grupe if g.sum() >= 0.2 * f.sum()]
    return parte, [c for _, c in sorted(culori, reverse=True)]


def ce_efecte_vad(baza, intreaba=True):
    """Ce efecte se potrivesc unei poze (le alege tablou_montaj când nu i se spune): noaptea stele (dacă e cer),
    sursa de lumină -> raze, apă albastră -> apa_luminoasa, lumini calde -> lumini_calde, ziua cu cer -> pasari,
    flori -> petale (în culoarea florilor) și fluturi, păpădii -> puf. Pe munți, lacuri și păduri fără flori nu cad
    petale. Dacă poate, întreabă o dată Ochiul scenei (Gemini, tools/ochi_scena.py) ce se vede; fără el alege prudent."""
    m = mic(baza, 256)
    cer, apa, cald = masca_cer(m).mean(), masca_apa(m).mean(), masca_calda(m).mean()
    noapte = e_noapte(m)
    ai = None
    if intreaba:
        import ochi_scena
        ai = ochi_scena.vede(baza)
    ef = []
    if noapte and cer > 0.06:
        ef.append("stele")
    if sursa_lumina(m) is not None:
        ef.append("raze")
    if noapte and apa > 0.04:                                 # ziua, sclipirile pe un lac oglindă arată a praf sau
        ef.append("apa_luminoasa")                            # a fulgi: lacul rămâne liniștit (se poate cere din temă)
    parte_flori = flori_vad(baza)[0]
    flori = not noapte and (ai["flori"] if ai else parte_flori >= PRAG_FLORI)
    if noapte:
        if cald > 0.004:
            ef.append("lumini_calde")
    elif ai and ai["lumini_aprinse"] and cald > 0.004:       # ziua pâlpâie doar ce chiar e aprins (felinar, foc),
        ef.append("lumini_calde")                             # nu frunzele de toamnă în soare sau un apus
    # apa care curge: noaptea ca în clipurile Pinterest; ziua doar când Ochiul scenei vede o cascadă sau un râu
    # (singur, robotul confundă pantele de munte în ceață și norii cu apa). Tema o poate cere și ea (apa_curgatoare).
    if (noapte and apa_curgatoare(baza)) or (not noapte and ai and (ai["cascada"] or ai["rau_curge"])):
        ef.insert(0, "apa_curge")
    if not noapte and cer > (0.18 if flori else 0.05):         # printre flori, de aproape: păsări doar dacă e cer larg
        ef.append("pasari")
    if flori:                                                 # petale și fluturi doar unde chiar sunt flori
        ef += ["petale", "fluturi"]
        if ai and ai["papadii"]:                              # puf de păpădie doar când Ochiul vede păpădii (singur,
            ef.append("puf")                                  # robotul confundă puful cu florile albe mici)
    return ef


def puncte_flori(baza, n=300, seed=1):
    """Până la n locuri cu flori, ca fracțiuni (x, y) din cadru: de aici pornesc petalele și aici se așază fluturii."""
    m = mic(baza, 256)
    ys, xs = np.nonzero(masca_flori(m))
    if not len(xs):
        return []
    alese = np.random.default_rng(seed).choice(len(xs), size=min(n, len(xs)), replace=False)
    h, w = m.shape[:2]
    return [((xs[i] + 0.5) / w, (ys[i] + 0.5) / h) for i in alese]


def apa_sigura(m):
    """Apă albastră clară, întinsă până jos în cadru (lac, mare, râu lat), pe imaginea mică. Pantele de munte în
    ceață și norii albaștri nu ajung aici (măsurat pe 43 de poze)."""
    a = masca_apa(m)
    return float(a.mean()) > 0.1 and float(a[int(a.shape[0] * 0.85):].mean()) > 0.3


def apa_curgatoare(baza):
    """Se vede apă care poate curge (cascadă, râu, spumă albă) jos în cadru, nu pe cer? Pentru apa_curge cerută din temă."""
    import apa_curge
    m = mic(baza, 256)
    mc = apa_curge.masca_apa(baza[::4, ::4], 0.25)
    cer_mc = np.asarray(Image.fromarray((masca_cer(m) * 255).astype(np.uint8)).resize(mc.shape[::-1]), np.float32) / 255
    apa_mc = mc * (1 - np.clip(cer_mc * 2, 0, 1))
    sus = float(apa_mc[: int(apa_mc.shape[0] * 0.4)].sum() / max(1e-6, apa_mc.sum()))
    f = baza[::4, ::4].astype(np.float32)
    spuma = ((f.mean(axis=2) > 205) & (f.max(axis=2) - f.min(axis=2) < 30)).astype(np.float32) * (1 - np.clip(cer_mc * 2, 0, 1))
    spuma[: int(spuma.shape[0] * 0.5)] = 0                 # apa albă (cascadă, repezișuri) sub linia cerului
    if apa_sigura(m) or (float(apa_mc.mean()) > 0.015 and sus < 0.5 and float(spuma.mean()) > 0.03):
        return True
    import ochi_scena                                      # tema cere cascadă: dacă Ochiul scenei vede apă care curge
    ai = ochi_scena.vede(baza)
    return bool(ai and (ai["cascada"] or ai["rau_curge"]))


def mic(baza, latime):
    H, W = baza.shape[:2]
    w = max(16, int(latime))
    h = max(16, int(round(H * w / W)))
    return np.asarray(Image.fromarray(baza).resize((w, h), Image.BILINEAR), np.float32)


def sursa_lumina(m):
    """(x, y, rază) pe imaginea mică pentru soare / lună: cel mai luminos loc din jumătatea de sus, dacă e clar luminos."""
    h, w = m.shape[:2]
    L = neted(lum(m) / 255, w / 120) * 255
    sus = L[: int(h * 0.6)].copy()
    cer = masca_cer(m)
    yy, xx = np.mgrid[0:h, 0:w]
    for _ in range(4):                                          # cel mai luminos loc care chiar e pe cer
        y, x = np.unravel_index(int(np.argmax(sus)), sus.shape)
        if sus[y, x] < 215 or sus[y, x] - float(np.median(L)) < 60:
            return None
        r = max(2.0, float(np.sqrt((sus > sus[y, x] - 25).sum() / math.pi)))
        d = np.sqrt((yy - y) ** 2 + (xx - x) ** 2)
        lipit = y < r * 0.7 or x < r * 0.7 or x > w - 1 - r * 0.7    # lipit de margine: spumă, zăpadă, nu soare
        inel = (d > r * 1.6) & (d < r * 1.6 + w / 25)
        if not lipit and inel.any() and float(cer[inel].mean()) > 0.45 and float((m[..., 2] - m[..., 0])[inel].mean()) > 12:     # în jurul soarelui / lunii e cer, nu cascadă sau nor alb
            return float(x), float(y), r
        sus[d[: sus.shape[0]] < r * 3] = 0
    return None


def stralucire(marime, culoare=(255, 250, 235)):
    """Punct de lumină cu halou (float RGB, se adună peste cadru)."""
    s = max(2, int(marime))
    y, x = np.mgrid[-s:s + 1, -s:s + 1].astype(np.float32)
    r = np.sqrt(x * x + y * y) / s
    a = np.clip(np.exp(-r * r * 10) + 0.5 * np.exp(-r * r * 2.5) * 0.4, 0, 1)
    return a[..., None] * np.array(culoare, np.float32)[None, None]


def sclipire_cruce(marime, culoare):
    """Sclipire în cruce (4 raze subțiri), ca pe apa și florile din clipuri."""
    s = max(3, int(marime))
    y, x = np.mgrid[-s:s + 1, -s:s + 1].astype(np.float32) / s
    raze = np.exp(-np.abs(y) * 40) * np.clip(1 - np.abs(x), 0, 1) ** 2 + np.exp(-np.abs(x) * 40) * np.clip(1 - np.abs(y), 0, 1) ** 2
    miez = np.exp(-(x * x + y * y) * 30)
    a = np.clip(raze * 0.9 + miez, 0, 1)
    return a[..., None] * np.array(culoare, np.float32)[None, None]


def aduna(cadru, g, x, y):
    """Adună lumina g (float RGB) cu centrul în (x, y)."""
    h, w = g.shape[:2]
    x0, y0 = int(x - w / 2), int(y - h / 2)
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(cadru.shape[1], x0 + w), min(cadru.shape[0], y0 + h)
    if X1 > X0 and Y1 > Y0:
        z = cadru[Y0:Y1, X0:X1].astype(np.float32) + g[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
        cadru[Y0:Y1, X0:X1] = np.clip(z, 0, 255).astype(np.uint8)


def pasare(marime, faza, culoare=(28, 28, 38)):
    """Silueta unei păsări în zbor (aripile în „M”), RGBA; faza 0..1 = bătaia aripii."""
    s = max(6, int(marime))
    im = Image.new("RGBA", (s * 2, s * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = s
    ridicare = math.sin(2 * math.pi * faza) * s * 0.55
    gros = max(1, s // 6)
    for semn in (-1, 1):
        cot = (c + semn * s * 0.45, c - ridicare * 0.6)
        varf = (c + semn * s * 0.95, c - ridicare + s * 0.12)
        d.line([(c, c + s * 0.05), cot, varf], fill=culoare + (235,), width=gros, joint="curve")
    d.ellipse((c - gros, c - gros * 0.6, c + gros, c + gros * 1.2), fill=culoare + (240,))
    return im.filter(ImageFilter.GaussianBlur(max(0.3, s / 40)))


def aspect_vis(baza, tarie=1.0):
    """Aspectul „de vis” al tuturor clipurilor Pinterest: umbrele ridicate (se vede și noaptea), culori foarte vii,
    umbre spre albastru-turcoaz și lumini spre auriu (complementare), strălucire (bloom) pe tot ce e luminos și
    claritate fină. `tarie` 0..1 (0 = neschimbat)."""
    from PIL import ImageEnhance
    if tarie <= 0:
        return baza
    im = Image.fromarray(baza)
    W = im.width
    x = np.asarray(im, np.float32) / 255
    L = lum(x)[..., None]
    ridicat = np.clip(L, 1e-4, 1) ** (1 - 0.28 * tarie) / np.clip(L, 1e-4, 1)          # umbrele ies la lumină
    x = np.clip(x * ridicat, 0, 1)
    L = lum(x)[..., None]
    umbre = np.clip(1 - L * 2.2, 0, 1) * 0.06 * tarie
    lumini = np.clip(L * 2 - 1.1, 0, 1) * 0.06 * tarie
    x = np.clip(x + umbre * np.array([-0.6, 0.2, 1.0]) + lumini * np.array([1.0, 0.5, -0.8]), 0, 1)
    im = Image.fromarray((x * 255).astype(np.uint8))
    im = ImageEnhance.Color(im).enhance(1 + 0.4 * tarie)
    im = ImageEnhance.Contrast(im).enhance(1 + 0.08 * tarie)
    im = im.filter(ImageFilter.UnsharpMask(radius=max(1, W // 900), percent=int(60 * tarie), threshold=2))
    a = np.asarray(im, np.float32)
    luminos = np.clip((lum(a) - 170) / 70, 0, 1)[..., None] * a                      # bloom: doar ce e luminos
    mic_l = Image.fromarray(luminos.astype(np.uint8)).resize((max(8, W // 4), max(8, im.height // 4)), Image.BILINEAR)
    mic_l = mic_l.filter(ImageFilter.GaussianBlur(max(1.0, W / 4 / 50)))
    halou = np.asarray(mic_l.resize(im.size, Image.BILINEAR), np.float32) * 0.7 * tarie
    a = a + halou * (255 - a) / 255
    return np.clip(a, 0, 255).astype(np.uint8)


class CerViu:
    """Pregătește efectele cerute pe primul cadru (unde e cerul, apa, luminile) și le desenează pe fiecare cadru."""

    def __init__(self, efecte, baza, secunde, nr=10, seed=1):
        self.efecte = [e for e in efecte if e in EFECTE_CER]
        H, W = baza.shape[:2]
        self.W, self.H = W, H
        self.k = W / 1080.0                                    # mărimile sunt gândite pentru 1080 lățime
        self.rnd = random.Random(f"{seed}-cer")
        lat = min(480, max(160, W // 4))
        self.m = mic(baza, lat)
        self.h, self.w = self.m.shape[:2]
        self.noapte = e_noapte(self.m)
        self.cer = masca_cer(self.m)
        yy, xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        self.u, self.v = xx / self.w, yy / self.h
        self.nr = max(1, min(30, nr))
        self.secunde = secunde
        if "stele" in self.efecte:
            self._stele()
        if "aurora" in self.efecte:
            rand = np.nonzero(self.cer.mean(1) > 0.25)[0]
            self.cer_jos = (rand.max() + 1) / self.h if len(rand) else 0.5
        if "raze" in self.efecte:
            self.sursa = sursa_lumina(self.m)
            if self.sursa:
                sx, sy, _ = self.sursa
                dx, dy = (xx - sx) / self.w, (yy - sy) / self.w
                self.r = np.sqrt(dx * dx + dy * dy)
                self.th = np.arctan2(dy, dx)
        if "apa_luminoasa" in self.efecte:
            self.apa = masca_apa(self.m) * (1 - np.clip(self.cer * 2, 0, 1))   # cerul albastru de la orizont nu e apă
            rng = np.random.default_rng(self.rnd.randrange(1 << 30))
            self.f_apa = rng.uniform(0.15, 0.5, self.apa.shape).astype(np.float32)
            self.faza_apa = rng.uniform(0, 6.28, self.apa.shape).astype(np.float32)
            c = self.m * self.apa[..., None]
            medie = c.reshape(-1, 3).sum(0) / max(1e-3, self.apa.sum())
            self.culoare_apa = np.clip(medie / max(1.0, medie.max()) * 255 * 0.6 + np.array([60, 140, 255]) * 0.4, 0, 255)
        if "lumini_calde" in self.efecte:
            mc = masca_calda(self.m)
            self.cald = neted(mc, 1.0)
            self.halou = neted(mc, self.w / 45) * 3
            self.faze = [self.rnd.uniform(0, 6.28) for _ in range(3)]
        if "sclipiri" in self.efecte:
            self._sclipiri()
        if "apa_curge" in self.efecte:
            import apa_curge
            self._apa_curge = apa_curge
            mc = apa_curge.masca_apa(baza, 0.25)
            cer_mare = np.asarray(Image.fromarray((self.cer * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR),
                                  np.float32) / 255
            self.masca_curge = (mc * (1 - np.clip(cer_mare * 2, 0, 1))).astype(np.float32)   # norii albi nu curg
            self.prep_curge = apa_curge.pregateste(baza, self.masca_curge, 1.0)
        if "pasari" in self.efecte:
            self._pasari()

    # ---------------------------------------------------------------- pregătiri
    def _stele(self):
        p = self.cer.ravel() ** 2
        n = int(np.clip(self.cer.mean() * 900 * (self.W * self.H) / (1080 * 1920) ** 1 * (self.nr / 10), 30, 1200))
        if p.sum() <= 0:
            self.stele = []
        else:
            rng = np.random.default_rng(self.rnd.randrange(1 << 30))
            idx = rng.choice(len(p), size=n, p=p / p.sum())
            self.stele = []
            for i in idx:
                y, x = divmod(int(i), self.w)
                X = (x + rng.uniform()) * self.W / self.w
                Y = (y + rng.uniform()) * self.H / self.h
                mare = rng.uniform() < 0.08
                self.stele.append((X, Y, (rng.uniform(2.6, 4.2) if mare else rng.uniform(1.2, 2.4)) * self.k,
                                   rng.uniform(0.35, 1.0) * (1.4 if mare else 1.0), rng.uniform(0.15, 0.8), rng.uniform(0, 6.28)))
        self.sprite_stea = {}
        # stelele căzătoare: rare (una la ~14 s), doar unde e cer, de sus spre dreapta-jos sau stânga-jos
        self.cazatoare = []
        t = self.rnd.uniform(2, 6)
        while t < self.secunde:
            if self.stele:
                X, Y = self.stele[self.rnd.randrange(len(self.stele))][:2]
                self.cazatoare.append((t, X, Y * 0.6, self.rnd.choice((-1, 1)), self.rnd.uniform(0.7, 1.0)))
            t += self.rnd.uniform(10, 18)

    def _sclipiri(self):
        L = lum(self.m)
        sat = self.m.max(-1) - self.m.min(-1)
        scor = (L / 255) * 0.6 + (sat / 255) * 0.4
        scor[: int(self.h * 0.15)] = 0
        prag = np.quantile(scor, 0.97)
        ys, xs = np.nonzero(scor >= prag)
        self.sclipiri = []
        for _ in range(self.nr * 3 if len(xs) else 0):
            i = self.rnd.randrange(len(xs))
            x, y = xs[i], ys[i]
            c = self.m[y, x]
            culoare = tuple(float(v) for v in np.clip(c / max(1.0, c.max()) * 120 + 150, 0, 255))
            self.sclipiri.append(((x + 0.5) * self.W / self.w, (y + 0.5) * self.H / self.h, self.rnd.uniform(3.0, 7.0),
                                  self.rnd.uniform(0, 7), self.rnd.uniform(9, 16) * self.k, culoare))
        self.praf = [(self.rnd.uniform(0, self.W), self.rnd.uniform(0, self.H), self.rnd.uniform(0.008, 0.02) * self.H,
                      self.rnd.uniform(0.15, 0.35), self.rnd.uniform(0, 6.28), self.rnd.uniform(2.0, 4.5) * self.k)
                     for _ in range(self.nr * 2)]
        self.sprite_scl = {}

    def _pasari(self):
        """Stoluri de 3-7 păsări, unul la ~16 s, de la o margine la alta în 14-22 s, în formă de V larg."""
        self.stoluri = []
        t = -self.rnd.uniform(4, 10)
        while t < self.secunde:
            n = self.rnd.randint(3, 7)
            spre = self.rnd.choice((-1, 1))
            dur = self.rnd.uniform(14, 22)
            y = self.rnd.uniform(0.08, 0.38) * self.H
            marime = self.rnd.uniform(0.014, 0.024) * self.W
            membri = []
            for j in range(n):
                rang = (j + 1) // 2 * (1 if j % 2 else -1)
                membri.append((-abs(rang) * marime * 2.2, rang * marime * 1.4 + self.rnd.uniform(-0.3, 0.3) * marime,
                               self.rnd.uniform(2.2, 3.2), self.rnd.uniform(0, 1), marime * self.rnd.uniform(0.85, 1.15)))
            arc = self.rnd.uniform(-0.08, 0.05) * self.H              # drum curbat: urcă sau coboară lin, nu drept
            self.stoluri.append((t, dur, spre, y, membri, arc))
            t += self.rnd.uniform(12, 20)
        self.sprite_pas = {}

    # ---------------------------------------------------------------- straturi de lumină (imaginea mică)
    def _aurora(self, t):
        u, v = self.u, self.v
        strat = np.zeros((self.h, self.w, 3), np.float32)
        intrare = min(1.0, t / 3.0) ** 1.5 * (0.8 + 0.2 * math.sin(2 * math.pi * t / 9.0))
        for k, (a, b, c, viteza) in enumerate(((0.7, 1.9, 9.0, 1.0), (1.1, 2.7, 13.0, -0.7))):
            jos = self.cer_jos * (0.62 + 0.07 * np.sin(2 * np.pi * (a * u + 0.03 * viteza * t) + k)
                                  + 0.04 * np.sin(2 * np.pi * (b * u - 0.05 * t) + 1.3 * k))
            raze = (0.5 + 0.5 * np.sin(2 * np.pi * (c * u + 0.12 * viteza * t) + 2 * np.sin(2 * np.pi * (2.3 * u - 0.04 * t))))
            raze = raze ** 2 * (0.6 + 0.4 * np.sin(2 * np.pi * (3.7 * u - 0.07 * viteza * t) + 0.5)) ** 2 + 0.15
            d = jos - v                                         # cât de sus deasupra marginii de jos a perdelei
            margine = 1 / (1 + np.exp(-np.clip(d, -1, 1) / 0.012))   # marginea de jos: moale, fără linie
            i = np.exp(-np.maximum(d, 0) / (0.18 * self.cer_jos)) * margine * 1.3
            i = i * (0.35 + 0.65 * raze) * (1.0 if k == 0 else 0.6)
            sus = np.clip(d / (0.3 * self.cer_jos), 0, 1)[..., None]
            verde, turcoaz, mov = (np.array(x, np.float32) for x in ((40, 255, 150), (40, 200, 255), (160, 70, 255)))
            culoare = verde * (1 - sus) ** 2 + turcoaz * 2 * sus * (1 - sus) + mov * sus ** 2
            strat += i[..., None] * culoare
        return strat * (self.cer[..., None] * intrare * 0.9)

    def _raze(self, t):
        sx, sy, raza = self.sursa
        puls = 0.85 + 0.15 * math.sin(2 * math.pi * 0.08 * t)
        rr = self.r / max(1e-3, raza / self.w)
        if self.noapte:                                         # luna: halou moale care respiră
            i = (np.exp(-(rr / 4.5) ** 2) * 0.55 + np.exp(-rr / 9.0) * 0.25) * puls
            return i[..., None] * np.array([210, 225, 255], np.float32)
        th = self.th
        raze = ((0.5 + 0.5 * np.cos(14 * th + 0.35 * math.sin(0.1 * t))) * (0.5 + 0.5 * np.cos(23 * th - 0.05 * t + 1))) ** 3
        i = (raze * np.exp(-self.r / 0.5) * 0.35 + np.exp(-(rr / 3.0) ** 2) * 0.35) * puls
        return i[..., None] * np.array([255, 228, 170], np.float32)

    def _apa(self, t):
        u, v = self.u, self.v
        val = 0.5 + 0.5 * np.sin(2 * np.pi * (v * 14 - 0.32 * t) + 1.6 * np.sin(2 * np.pi * (u * 2.2 + 0.05 * t)))
        sclip = np.maximum(0, np.sin(2 * np.pi * self.f_apa * t + self.faza_apa)) ** 24   # sclipiri la întâmplare
        if self.noapte:                                         # spuma bioluminescentă: valuri de lumină spre mal
            i = self.apa * (val ** 3 * 0.8 + sclip * 0.5) * 0.75
        else:                                                   # ziua: doar sclipiri fine pe apă, fără dungi
            i = self.apa * sclip * 0.7
        return i[..., None] * self.culoare_apa[None, None].astype(np.float32)

    def _lumini(self, t):
        f = (math.sin(2 * math.pi * 7.3 * t + self.faze[0]) * 0.5 + math.sin(2 * math.pi * 3.1 * t + self.faze[1]) * 0.3
             + math.sin(2 * math.pi * 11.7 * t + self.faze[2]) * 0.2)
        castig = 1.0 + self.cald * 0.07 * f
        halou = np.clip(self.halou, 0, 1) * (0.55 + 0.1 * f)
        return castig, halou[..., None] * np.array([255, 170, 80], np.float32)

    # ---------------------------------------------------------------- un cadru
    def deseneaza(self, cadru, t):
        H, W = self.H, self.W
        if "apa_curge" in self.efecte and self.prep_curge is not None:   # o buclă la ~3 s: cascada curge repede
            cadru = self._apa_curge.cadru(cadru, self.masca_curge, None, None, (t / 3.0) % 1.0, 1.0, 1.0, self.prep_curge)
        strat = None
        castig = None
        if "aurora" in self.efecte:
            strat = self._aurora(t)
        if "raze" in self.efecte and self.sursa:
            s = self._raze(t)
            strat = s if strat is None else strat + s
        if "apa_luminoasa" in self.efecte:
            s = self._apa(t)
            strat = s if strat is None else strat + s
        if "lumini_calde" in self.efecte:
            castig, s = self._lumini(t)
            strat = s if strat is None else strat + s
        if castig is not None:
            g = np.asarray(Image.fromarray(castig.astype(np.float32), "F").resize((W, H), Image.BILINEAR))
            cadru = np.clip(cadru * g[..., None], 0, 255).astype(np.uint8)
        if strat is not None:                                   # amestec „ecran”: lumina nu arde albul
            mare = np.asarray(Image.fromarray(np.clip(strat, 0, 255).astype(np.uint8)).resize((W, H), Image.BILINEAR),
                              np.uint16)
            c = cadru.astype(np.uint16)
            cadru = (c + mare * (255 - c) // 255).astype(np.uint8)
        if "stele" in self.efecte:
            for X, Y, s, b, f, fz in self.stele:
                tarie = b * (0.55 + 0.45 * math.sin(2 * math.pi * f * t + fz)) ** 2
                if tarie < 0.04:
                    continue
                k = (int(s * 2), int(tarie * 12))
                if k not in self.sprite_stea:
                    self.sprite_stea[k] = stralucire(s, (255 * tarie, 250 * tarie, 235 * tarie))
                aduna(cadru, self.sprite_stea[k], X, Y)
            for t0, X, Y, semn, b in self.cazatoare:            # steaua căzătoare: 0,9 s, cu coadă care se stinge
                u = t - t0
                if 0 <= u <= 0.9:
                    lung = 0.22 * W
                    for j in range(24):
                        q = max(0.0, u - j * 0.012)
                        x = X + semn * lung * q / 0.9
                        y = Y + 0.45 * lung * q / 0.9
                        aduna(cadru, stralucire(max(2, 2.6 * self.k * (1 - j / 30)),
                                                tuple(c * b * (1 - j / 24) * math.sin(math.pi * u / 0.9) for c in (255, 250, 240))), x, y)
        if "sclipiri" in self.efecte:
            for x, y, perioada, faza, s, culoare in self.sclipiri:
                u = (t + faza) % perioada
                if u > 0.8:
                    continue
                tarie = math.sin(math.pi * u / 0.8) ** 2
                k = (int(s), culoare, int(tarie * 10))
                if k not in self.sprite_scl:
                    self.sprite_scl[k] = sclipire_cruce(s * (0.6 + 0.4 * tarie), tuple(c * tarie for c in culoare))
                aduna(cadru, self.sprite_scl[k], x, y)
            for x0, y0, viteza, f, fz, s in self.praf:          # praful de lumină urcă încet și se leagănă
                y = (y0 - viteza * t) % (H * 1.05)
                x = x0 + 0.02 * W * math.sin(2 * math.pi * f * t + fz)
                tarie = 0.35 + 0.35 * math.sin(2 * math.pi * f * 1.7 * t + fz)
                k = ("p", int(s * 2), int(tarie * 10))
                if k not in self.sprite_scl:
                    self.sprite_scl[k] = stralucire(s, (255 * tarie, 245 * tarie, 255 * tarie))
                aduna(cadru, self.sprite_scl[k], x, y)
        if "pasari" in self.efecte:
            from fluturi import lipeste
            for t0, dur, spre, y0, membri, arc in self.stoluri:
                u = t - t0
                if not 0 <= u <= dur:
                    continue
                cap = -0.1 * W + 1.2 * W * u / dur
                x_cap = cap if spre > 0 else W - cap
                for dx, dy, bataie, faza, marime in membri:
                    fz = (bataie * u + faza) % 1.0
                    k = (int(marime), int(fz * 8))
                    if k not in self.sprite_pas:
                        self.sprite_pas[k] = pasare(marime, k[1] / 8)
                    y = y0 + dy + arc * math.sin(math.pi * u / dur) + 0.012 * H * math.sin(0.6 * u + faza * 6)
                    lipeste(cadru, self.sprite_pas[k], x_cap + dx * spre * (1 + 0.15 * math.sin(0.4 * u + faza * 5)), y)
        return cadru
