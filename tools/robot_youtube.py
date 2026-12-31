#!/usr/bin/env python3
"""Robotul YouTube: ajutorul lui Igor la condusul canalului „Sounds and Dreamscapes”.

L-am învățat din cele 13 infografice trimise de Igor pe Pinterest (31 dec 2026): structura perfectă a unui clip,
psihologia miniaturilor, lista SEO cu 15 pași, nișele 2026, primii 1000 de abonați, canalele de învățat montaj,
secretele retenției (două), monetizarea, algoritmii platformelor, ora bună de publicare, „YouTube vechi vs 2026”
și cum lucrează YouTube. Fiecare lecție e adaptată la un canal de muzică relaxantă (nu la clipuri cu oameni care
vorbesc) și are un verificator în cod. Totul e gratuit; fără nicio cheie merg aproape toate.

  python3 tools/robot_youtube.py --saptamanal --out iesire      # raportul săptămânii (toate de mai jos, pe scurt)
  python3 tools/robot_youtube.py --audit                        # fiecare clip din videos.json pe lista SEO
  python3 tools/robot_youtube.py --titlu "Rain on a Cabin Window 🌧 Sleep Music • 3 Hours 4K"
  python3 tools/robot_youtube.py --texte texte.txt              # descrierea, capitolele, hashtag-urile, etichetele
  python3 tools/robot_youtube.py --miniatura m.jpg --foaie f.jpg  # miniatura (și cum arată pe telefon)
  python3 tools/robot_youtube.py --video clip.mp4               # primele minute: liniște, negru, schimbări, tărie
  python3 tools/robot_youtube.py --calendar 4                   # ce și când publici în următoarele 4 săptămâni
  python3 tools/robot_youtube.py --idei 8                       # teme noi (fără sărbători, fără repetări)
  python3 tools/robot_youtube.py --comentarii                   # comentarii fără răspuns + ciorne (cu YT_API_KEY)
  python3 tools/robot_youtube.py --pin m.jpg --titlu-pin "…" --out pin.jpg   # poză 1000x1500 pentru Pinterest
  python3 tools/robot_youtube.py --lectii | --unelte | --manual-md agenti/robot-youtube.md
  python3 tools/robot_youtube.py --verifica                     # testele (fără internet)

Ce NU face singur: nu publică, nu răspunde la comentarii, nu schimbă nimic pe YouTube. Scrie ciorne și liste;
Igor apasă. Cheia gratuită YT_API_KEY (secret GitHub) aduce abonații, vizualizările, comentariile și concurenții.
"""
import argparse
import json
import math
import os
import re
import subprocess
import sys
import unicodedata
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

AICI = Path(__file__).resolve().parent
RADACINA = AICI.parent
CANAL_ID = "UCe9dhMa0X-THraPFeVQm1lQ"
CANAL = "Sounds and Dreamscapes"
LINK_ABONARE = "https://www.youtube.com/@SoundsAndDreamscapes?sub_confirmation=1"
API = "https://www.googleapis.com/youtube/v3/"

# Regulile lui Igor (din memoria proiectului): fără sărbători, cuvintele obligatorii în titlu, 4K doar dacă e 4K.
SARBATORI = re.compile(r"christmas|xmas|santa|halloween|easter|valentine|new year|winter wonderland|🎄|🎅|"
                       r"cr[aă]ciun|ajun|revelion|pa[sș]te|anul nou", re.I)
OBLIGATORII = re.compile(r"sleep music|relaxing music|relaxing piano", re.I)
FOLOS = re.compile(r"\b(sleep|relax\w*|calm|focus|stud(?:y|ying)|stress|unwind|meditat\w*|deep sleep|rest|"
                   r"anxiety|reading|spa|yoga|peace\w*|heal\w*|soothing|insomnia)\b", re.I)
MOMELI = re.compile(r"you won'?t believe|shocking|insane|must watch|!!|\?\?|gone wrong|secret revealed", re.I)
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B50\u2744]")


def curat_md(text, n=200):
    """Text scris de străini (comentarii, titluri) pus în Markdown fără să strice nimic: fără @menționări,
    fără linkuri sau poze ascunse, fără să rupă tabelele."""
    t = re.sub(r"\s+", " ", str(text or "")).strip()[:n]
    t = t.replace("@", "@\u200b")
    return re.sub(r"([\\`*_\[\]()<>|!#])", r"\\\1", t)


def fara_diacritice(s):
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").lower()


# ====================================================================================================
# 1. Ce a învățat robotul: lecțiile din cele 13 infografice, adaptate la canal
# ====================================================================================================
LECTII = [
    {"id": "structura", "poza": "The perfect YouTube video structure",
     "original": "Cârlig 0–15 s, previzualizare, conținut, întreruperi de tipar, momente de reangajare la 70–90%, "
                 "îndemn puternic la final.",
     "la_noi": "Primele 15 secunde: cea mai frumoasă poză și muzica deja pornită (fără liniște, fără negru). "
               "Schimbare blândă de imagine la 20–60 s (pentru somn nu mai des de 8 s). Butoanele canalului la "
               "început, mijloc și final; ecran de final în ultimele 20 s.",
     "verifica": "--video (liniște/negru la început, ritmul schimbărilor), --texte (capitole)"},
    {"id": "miniatura", "poza": "YouTube Thumbnail Psychology",
     "original": "Privire în ochi, emoție, curiozitate, contrast de culoare, un singur obiect în centrul atenției, "
                 "text mare, simplitate, săgeți care duc privirea.",
     "la_noi": "Fără fețe: un singur subiect clar (cascada, lacul, cabana), contrast puternic dar liniștit, cel mult "
               "4 cuvinte mari, citibile și la mărimea de pe telefon (168 px). Aglomerat = mai puține clicuri. "
               "Trei variante pentru „Test & compare” din YouTube Studio (gratuit).",
     "verifica": "--miniatura (mărime, greutate, contrast, focus, aglomerare, text, foaia pentru telefon)"},
    {"id": "seo", "poza": "YouTube SEO Checklist for Beginners (15 pași)",
     "original": "Cuvinte cheie, titlu sub 60 de caractere cu cuvântul cheie la început, descriere (primele 100–150 de "
                 "caractere), 10–15 etichete, miniatură 1280x720, 3–5 hashtag-uri, capitole, ecran de final, carduri, "
                 "nume de fișier cu cuvântul cheie, subtitrări, implicare, constanță.",
     "la_noi": "Toate se verifică la fiecare clip, cu o excepție cinstită: subtitrările nu au rost la muzică fără voce. "
               "Numele fișierului: tema-relaxing-piano-3-hours-4k.mp4 (îl dă robotul).",
     "verifica": "--audit, --titlu, --texte"},
    {"id": "nise", "poza": "Best YouTube Niches in 2026",
     "original": "AI, finanțe, motivație, automatizare fără față, tehnologie, productivitate, dezvoltare personală, "
                 "gaming, povești, Shorts educative.",
     "la_noi": "Nișa noastră (relaxare/somn) e veșnic verde și fără față. Vecinii buni, fără să schimbi canalul: "
               "„focus/study music” (productivitate), „meditation/spa”, „sleep stories” cu Glas Studio (povești).",
     "verifica": "--idei"},
    {"id": "abonati", "poza": "How to get your first 1000 subscribers",
     "original": "Nișă clară, valoare, titluri cu cuvinte căutate, miniaturi care atrag, constanță, Shorts, "
                 "răspunsuri la comentarii, analiză, tendințe, răbdare.",
     "la_noi": "Fiecare clip lung are un Short care trimite spre el; răspunzi la fiecare comentariu în 24 de ore "
               "(robotul scrie ciornele); program fix marți și vineri.",
     "verifica": "--audit (Short lipsă), --comentarii, --calendar"},
    {"id": "montaj", "poza": "The best YouTube channels for learning editing",
     "original": "Cinecom, Premiere Gal, Justin Odisho, Casey Faris, Peter McKinnon, Premiere Basics, Finzar, "
                 "MrAlexTech; Premiere Pro, After Effects, DaVinci Resolve.",
     "la_noi": "Doar gratuit: DaVinci Resolve (varianta gratuită) + Cadru Studio › Montaj. De învățat: Casey Faris și "
               "MrAlexTech (Resolve), Cinecom (tranziții). Premiere și After Effects sunt cu plată: nu.",
     "verifica": "--unelte"},
    {"id": "retentie", "poza": "YouTube Audience Retention Secrets",
     "original": "Cârlig în 5 s, fără timp mort, bucle deschise, schimbări vizuale, ritm, curiozitate, răsplată.",
     "la_noi": "La somn retenția înseamnă să nu deranjezi: fără pauze de liniște, fără salturi de volum, fără "
               "tremur; schimbări vizuale line, regulate. Tăria sunetului constantă (−14 … −20 LUFS).",
     "verifica": "--video (tăria, vârfurile, liniștea)"},
    {"id": "blueprint", "poza": "The YouTube Retention Blueprint",
     "original": "Întrerupere de tipar la fiecare 20 s, primele 30 s decid, emoția = retenție, momente de reangajare "
                 "la 30–60 s, la mijloc și înainte de final.",
     "la_noi": "La mijloc (50%) reapar butoanele canalului — momentul nostru de reangajare; o temă care stârnește o "
               "emoție (dor, liniște, căldură) în titlu și descriere.",
     "verifica": "--video, --titlu (cuvântul-beneficiu)"},
    {"id": "monetizare", "poza": "YouTube Automation Monetization Tricks",
     "original": "1000 de abonați + 4000 de ore în 12 luni (sau 10 milioane de vizualizări Shorts în 90 de zile); "
                 "nișe cu RPM mare; unelte AI; SEO; playlisturi; comentariu fixat; mai multe surse de venit.",
     "la_noi": "Playlisturi pe teme (Somn, Ploaie, Munte, Focus), comentariu fixat la fiecare clip (îl scrie robotul), "
               "carduri spre clipul cel mai vizionat. Orele de vizionare se văd doar în YouTube Studio.",
     "verifica": "--saptamanal (progresul spre monetizare), --texte (comentariul fixat)"},
    {"id": "algoritm", "poza": "Algorithm Secrets: 5 platforms",
     "original": "YouTube: timp de vizionare, rata de clic (CTR), retenție, implicare, timpul sesiunii. "
                 "Pinterest: cuvinte cheie, pini proaspeți, salvări și clicuri.",
     "la_noi": "Robotul ține o fișă pe cei 5 factori YouTube. Pinterest e gratuit și aduce oameni: din fiecare "
               "miniatură iese un pin 1000x1500 cu cuvinte cheie (--pin).",
     "verifica": "--saptamanal (fișa celor 5 factori), --pin"},
    {"id": "ora", "poza": "Best time to upload on YouTube in 2026",
     "original": "Luni–vineri 15–18, sâmbătă 10–12, duminică 9–11 (ora spectatorului); verifică în Studio "
                 "„When your viewers are on YouTube”.",
     "la_noi": "Clipurile lungi: marți și vineri la 20:00 ora României (seara, înainte de somn în Europa, după-amiaza "
               "în SUA). Shorts: în ferestrele din poză, socotite pentru SUA (Est). Studio are ultimul cuvânt.",
     "verifica": "--calendar"},
    {"id": "nou2026", "poza": "Old vs New YouTube (2026)",
     "original": "Clipuri mai bune, program constant, satisfacția spectatorului, test A/B la fiecare miniatură, titluri "
                 "clare, Shorts ca motor separat, conținutul AI etichetat, comunitate, sesiune lungă, publicul potrivit, "
                 "studiul clipurilor-surpriză ale concurenților, ambalajul (titlu + miniatură) cel mai important.",
     "la_noi": "„Conținut modificat/sintetic” = Da la fiecare clip (muzica și pozele trec prin AI); 3 miniaturi în "
               "Test & compare; ecran de final spre un playlist (sesiune lungă); robotul caută clipurile-surpriză.",
     "verifica": "--audit (eticheta AI în descriere), --idei (concurenți, cu cheie)"},
    {"id": "cum_lucreaza", "poza": "How YouTube works: videos & recommendations",
     "original": "Shorts, clipuri lungi, live; pagina principală personalizată; recomandări după timp de vizionare și "
                 "CTR; căutare și tendințe; comunitate; monetizare; dublaj AI; analize în Studio.",
     "la_noi": "Clipurile noastre vin mai ales din recomandări și căutare: ambalajul și primele minute contează cel "
               "mai mult. O postare în fila Comunitate la fiecare clip nou (robotul scrie textul).",
     "verifica": "--texte (textul pentru Comunitate)"},
    {"id": "unelte_ai", "poza": "50+ Free AI Tools for Marketing, Writing, Video & Design",
     "original": "Unelte AI gratuite pentru scris, video, design, social media, productivitate.",
     "la_noi": "Avem deja echivalentele gratuite în casă (vezi --unelte); nu adăugăm nimic cu plată.",
     "verifica": "--unelte"},
]

# Uneltele din poze → ce folosim noi, gratuit
UNELTE = [
    ("ChatGPT (scenariu, texte)", "Gemini gratuit + fabrica/Dispecerul (titlu, descriere EN+RO, etichete)", "tools/fabrica.py, tools/dispecer.py"),
    ("ElevenLabs (voce AI)", "Glas Studio (voce în română și engleză, fără cheie)", "voce/"),
    ("Pictory / InVideo (video AI)", "Fabrica (clip de 3 ore) + Cadru Studio › Video AI 4K", "tools/fabrica.py, index.html"),
    ("Canva (miniaturi)", "miniatura.py + Ochiul (alege și repară poza, scrie textul)", "tools/miniatura.py, tools/ochi.py"),
    ("vidIQ / TubeBuddy (SEO, cercetare)", "Robotul YouTube (acesta) + vidIQ plan gratuit (150 credite/lună)", "tools/robot_youtube.py"),
    ("CapCut / Premiere (montaj)", "Cadru Studio › Montaj (+ pachet pentru CapCut) și DaVinci Resolve gratuit", "index.html"),
    ("After Effects (motion)", "Animatorul și textul animat din Dispecer", "tools/animator.py"),
    ("Muzică AI", "Robotul muzician (compoziție proprie, samples libere) ascultat de Urechea", "tools/compune_muzica.py"),
    ("Google Trends / YouTube Suggest", "Robotul YouTube --idei (cu YT_API_KEY: clipurile-surpriză ale nișei)", "tools/robot_youtube.py"),
    ("Planificator de postări", "Robotul YouTube --calendar + programarea din YouTube Studio", "tools/robot_youtube.py"),
]


# ====================================================================================================
# 2. Titlul
# ====================================================================================================
def nota_titlu(titlu, rezolutie="4k", altele=()):
    """Nota 0–100 a titlului, cu probleme și sfaturi (lecțiile seo, nou2026, blueprint)."""
    t = (titlu or "").strip()
    nota, probleme, sfaturi = 100, [], []

    def minus(n, p, s=None):
        nonlocal nota
        nota -= n
        probleme.append(p)
        if s:
            sfaturi.append(s)

    if not t:
        return {"nota": 0, "probleme": ["titlul lipsește"], "sfaturi": ["scrie un titlu"], "lungime": 0}
    if len(t) > 100:
        minus(30, f"are {len(t)} caractere; YouTube taie la 100", "scurtează sub 100")
    elif len(t) > 75:
        minus(6, f"are {len(t)} caractere: pe telefon se văd ~60–70", "pune tema și „Sleep Music/Relaxing Piano” în primele 60")
    m = OBLIGATORII.search(t)
    if not m:
        minus(20, "lipsește „Sleep Music” / „Relaxing Music” / „Relaxing Piano” (regula canalului)",
              "adaugă unul din ele, aproape de început")
    elif m.start() > 60:
        minus(8, "cuvântul cheie e după caracterul 60 (pe telefon nu se vede)", "mută-l mai în față")
    if not FOLOS.search(t):
        minus(8, "nu spune ce primește omul (somn, liniște, focus, stres…)", "adaugă un beneficiu: „for Deep Sleep”, „to Unwind”")
    if SARBATORI.search(t):
        minus(40, "temă de sărbători (regula lui Igor: fără)", "alege o temă de natură fără sărbători")
    if re.search(r"\b4k\b", t, re.I) and str(rezolutie).lower() not in ("4k", "2160p", "2160"):
        minus(25, "scrie „4K”, dar clipul nu e 4K (regula canalului)", "scoate „4K” din titlu")
    emoji = EMOJI.findall(t)
    if len(emoji) > 2:
        minus(6, f"{len(emoji)} emoji: arată a reclamă", "lasă unul singur, după temă")
    if emoji and EMOJI.match(t):
        minus(4, "începe cu emoji (căutarea citește întâi cuvintele)", "pune emoji-ul după temă")
    mari = [w for w in re.findall(r"[A-Za-z]{4,}", t) if w.isupper() and w not in ("HOURS",)]
    if len(mari) > 1:
        minus(6, "prea multe cuvinte SCRISE MARE", "scrie normal, cu majusculă doar la început")
    if MOMELI.search(t):
        minus(15, "sună a momeală (satisfacția spectatorului scade)", "spune clar ce e în clip")
    cuv = set(re.findall(r"[a-z]{3,}", fara_diacritice(t))) - {"the", "and", "with", "for", "hours", "music", "piano",
                                                               "relaxing", "sleep", "calm", "gentle", "soft"}
    for alt in altele:
        ca = set(re.findall(r"[a-z]{3,}", fara_diacritice(alt))) - {"the", "and", "with", "for", "hours", "music", "piano",
                                                                    "relaxing", "sleep", "calm", "gentle", "soft"}
        if cuv and ca and len(cuv & ca) >= 2 and len(cuv & ca) / len(cuv | ca) >= 0.5 and alt.strip() != t:
            minus(10, f"seamănă prea mult cu „{alt[:60]}”", "schimbă tema sau unghiul (altă oră, alt anotimp, alt loc)")
            break
    return {"nota": max(0, nota), "probleme": probleme, "sfaturi": list(dict.fromkeys(sfaturi)), "lungime": len(t)}


def variante_titlu(tema, durata="3 Hours", rezolutie="4k", emoji="🌙"):
    """Trei titluri după tiparul care merge la noi (tema + emoji + beneficiu + durată)."""
    tema = re.sub(r"\s+", " ", (tema or "Peaceful Nature").strip()).strip(" .")[:48]
    k = " 4K" if str(rezolutie).lower() in ("4k", "2160p") else ""
    v = [f"{tema} {emoji} Sleep Music with Gentle Piano • {durata}{k}",
         f"{tema} {emoji} Relaxing Piano for Deep Sleep & Stress Relief • {durata}{k}",
         f"Relaxing Piano Music {emoji} {tema} to Unwind and Fall Asleep • {durata}{k}"]
    return [x for x in v if len(x) <= 100]


GENERICE = re.compile(r"relaxing piano music|relaxing piano|relaxing music|sleep music|calm piano|gentle piano|soft piano|"
                      r"piano music|\bwith\b|\bmusic\b|\bfor\b.*$|\bto\b.*$|\bcalm nature\b", re.I)


def tema_din_titlu(titlu):
    """Scena din titlu („Relaxing Piano 🌼 Alpine Meadow Wildflowers • 3 Hours 4K” → „Alpine Meadow Wildflowers”)."""
    inainte = re.split(r"\s[•|]\s", titlu or "")[0]
    bucati = [b.strip(" &-,:") for b in EMOJI.split(inainte)]
    curate = [re.sub(r"\s+", " ", GENERICE.sub(" ", b)).strip(" &-,:") for b in bucati]
    curate = [c for c in curate if len(c) >= 4]
    return max(curate, key=len) if curate else (inainte.strip()[:40] or "Peaceful Nature")


def durata_din_titlu(titlu, implicit="3 Hours"):
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|minutes?|min)\b", titlu or "", re.I)
    if not m:
        return implicit
    unitate = "Hours" if m.group(2).lower().startswith("h") else "Minutes"
    return f"{m.group(1)} {unitate[:-1] if m.group(1) == '1' else unitate}"


def fisier_titlu(titlu, rezolutie):
    """Titlul pentru numele fișierului: fără „4K” dacă clipul nu e 4K."""
    return titlu if str(rezolutie).lower() == "4k" else re.sub(r"(?i)\s*\b4k\b", "", titlu or "")


def nume_fisier(titlu):
    """Numele fișierului înainte de urcare (pasul „Optimize file name” din lista SEO)."""
    t = SARBATORI.sub("", EMOJI.sub("", titlu or ""))
    t = re.sub(r"[^a-z0-9]+", "-", fara_diacritice(t)).strip("-")
    return (t[:80].rstrip("-") or "relaxing-piano") + ".mp4"


# ====================================================================================================
# 3. Descrierea, capitolele, hashtag-urile, etichetele (texte.txt, ca la fabrică)
# ====================================================================================================
def citeste_texte(text):
    sect, cheie = {}, None
    for linie in (text or "").splitlines():
        m = re.fullmatch(r"([A-ZĂÂÎȘȚ ()]{4,60}):", linie.strip())
        if m:
            cheie = m.group(1).split(" (")[0].strip()
            sect[cheie] = []
        elif cheie:
            sect[cheie].append(linie)
    return {k: "\n".join(v).strip() for k, v in sect.items()}


def secunde(ts):
    p = [int(x) for x in ts.split(":")]
    return sum(v * 60 ** i for i, v in enumerate(reversed(p)))


def verifica_texte(text, durata_s=None):
    t = citeste_texte(text)
    titlu = (t.get("TITLU") or "").splitlines()[0] if t.get("TITLU") else ""
    d = t.get("DESCRIERE", "")
    rez, nota = [], 100

    def r(ok, bun, rau, minus):
        nonlocal nota
        rez.append(("✅ " + bun) if ok else ("⚠️ " + rau))
        if not ok:
            nota -= minus

    cuvant = ""
    if titlu:
        m = re.match(r"\s*([^•🌙🌧🌿🌊🌲🌸🌼🌌❄🔥🌅🌇🌄🏔️]+)", EMOJI.sub("|", titlu))
        cuvant = (m.group(1).split("|")[0] if m else titlu).strip()[:40]
    inceput = d[:150].lower()
    cheie = [w for w in re.findall(r"[a-z]{4,}", fara_diacritice(cuvant)) if w not in ("with", "relaxing", "music", "piano")]
    r(bool(d), "are descriere", "descrierea lipsește", 30)
    r(not cheie or any(w in fara_diacritice(inceput) for w in cheie[:3]) and bool(OBLIGATORII.search(inceput) or FOLOS.search(inceput)),
      "primele 150 de caractere spun tema și ce primește omul", "primele 150 de caractere nu spun tema și beneficiul (se văd în căutare)", 10)
    cap = re.findall(r"^\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\b", d, re.M)
    cap_ok = len(cap) >= 3 and secunde(cap[0]) == 0 and all(secunde(b) - secunde(a) >= 10 for a, b in zip(cap, cap[1:]))
    if cap_ok and durata_s:
        cap_ok = secunde(cap[-1]) < durata_s
    r(cap_ok, f"{len(cap)} capitole, încep la 0:00", "capitole lipsă sau greșite (cel puțin 3, primul 0:00, la ≥10 s distanță)", 10)
    hashtag = re.findall(r"(?<![\w&])#\w+", d)
    r(3 <= len(hashtag) <= 5 or (len(hashtag) > 5 and len(hashtag) <= 15),
      f"{len(hashtag)} hashtag-uri", f"{len(hashtag)} hashtag-uri (bine: 3–5; peste 15 YouTube le ignoră pe toate)", 6)
    if len(hashtag) > 5:
        rez.append("ℹ️ peste 5 hashtag-uri: doar primele 3 apar deasupra titlului; păstrează cele mai bune primele")
    r("sub_confirmation=1" in d, "are linkul de abonare", "lipsește linkul de abonare (?sub_confirmation=1)", 6)
    r(bool(re.search(r"\bAI\b|Lyria|generat|synthetic|sintetic", d)), "spune că muzica/pozele trec prin AI",
      "nu spune nimic despre AI (2026: etichetat sau suprimat); bifează și „altered/synthetic” = Da", 8)
    r(bool(re.search(r"română|romana|Traducere", d, re.I)), "are traducerea în română", "lipsește traducerea în română (regula canalului)", 4)
    r(bool(re.search(r"unsplash|pexels|pixabay|credit|photo", d, re.I)), "are mulțumirile pentru poze", "lipsesc mulțumirile pentru poze", 4)
    et = [e.strip() for e in (t.get("ETICHETE") or "").split(",") if e.strip()]
    tot = sum(len(e) + 2 for e in et)
    r(10 <= len(et) <= 25 and tot <= 500, f"{len(et)} etichete ({tot}/500 caractere)",
      f"{len(et)} etichete, {tot}/500 caractere (bine: 10–15 amestecate, largi + precise, sub 500)", 6)
    r(bool(t.get("COMENTARIU FIXAT")), "are comentariul fixat", "lipsește comentariul fixat (pasul „Pin comment”)", 4)
    if titlu:
        nt = nota_titlu(titlu)
        rez.append(f"{'✅' if nt['nota'] >= 80 else '⚠️'} titlul: {nt['nota']}/100" +
                   (" — " + "; ".join(nt["probleme"][:2]) if nt["probleme"] else ""))
    return {"nota": max(0, nota), "linii": rez, "titlu": titlu, "comentariu": comentariu_fixat(titlu),
            "comunitate": postare_comunitate(titlu), "fisier": nume_fisier(titlu)}


def comentariu_fixat(titlu):
    return (f"🌙 Thank you for listening. Where are you listening from tonight? Tell me in a comment, I read every one.\n"
            f"If this helped you relax, subscribe for a new 3-hour video every Tuesday and Friday: {LINK_ABONARE}\n"
            "🇷🇴 Mulțumesc că asculți! De unde asculți în seara asta?")


def postare_comunitate(titlu):
    return (f"New tonight: {titlu.split('•')[0].strip() if titlu else 'a new relaxing video'} 🌙\n"
            "Which scene should I make next? 🌊 Ocean waves · 🌧 Rain on a window · 🏔 Mountain lake · 🌲 Forest stream\n"
            "(Vote in the poll or tell me in a comment.)")


# ====================================================================================================
# 4. Miniatura
# ====================================================================================================
def verifica_miniatura(cale, foaie=None):
    from PIL import Image
    import numpy as np
    sys.path.insert(0, str(AICI))
    import ochi

    cale = Path(cale)
    im = Image.open(cale)
    w, h = im.size
    marime = cale.stat().st_size
    rez, nota = [], 100

    def r(ok, bun, rau, minus):
        nonlocal nota
        rez.append(("✅ " + bun) if ok else ("⚠️ " + rau))
        if not ok:
            nota -= minus

    vertical = h > w
    r((w, h) in ((1280, 720), (1920, 1080), (3840, 2160)) or (vertical and (w, h) in ((1080, 1920), (2160, 3840))),
      f"mărime {w}x{h}", f"mărime {w}x{h} (YouTube cere 1280x720, 16:9)", 15)
    r(marime < 2 * 1024 * 1024, f"{marime / 1048576:.2f} MB", f"{marime / 1048576:.2f} MB: peste 2 MB YouTube refuză", 25)
    r(cale.suffix.lower() in (".jpg", ".jpeg", ".png"), "format bun", "format: folosește JPG sau PNG", 10)
    an = ochi.analizeaza(im, fara="auto")
    text = an.get("text") or []
    arie = sum((c[2] - c[0]) * (c[3] - c[1]) for c in text)
    r(an["nota"] >= 75, f"poza: {an['nota']}/100 la Ochi", f"poza: {an['nota']}/100 la Ochi ({'; '.join(an['probleme'][:2])})", 10)
    r(an["gama"]["intindere"] >= 150, "contrast bun", "contrast slab: se pierde în listă (psihologie: contrastul atrage)", 10)
    r(an["focus"]["raport"] >= 3, "are un subiect clar", "nu are un subiect clar (un singur obiect în centrul atenției)", 10)
    g = np.asarray(im.convert("L").resize((320, 180)), np.float32)
    muchii = float(((np.abs(np.diff(g, axis=1))[:-1] + np.abs(np.diff(g, axis=0))[:, :-1]) > 40).mean())
    r(muchii < 0.22, f"simplă (aglomerare {muchii:.0%})", f"aglomerată ({muchii:.0%} muchii): simplitatea câștigă pe telefon", 10)
    r(0.03 <= arie <= 0.45 or not text, f"text: {len(text)} zone, {arie:.0%} din poză" if text else "fără text (merge, dar 2–4 cuvinte mari ajută)",
      f"textul ocupă {arie:.0%} (bine: 5–40%, cel mult 4 cuvinte)", 8)
    # citibil pe telefon: diferența de lumină dintre text și ce e în jur, la 168x94
    mic = np.asarray(im.convert("L").resize((168, 94)), np.float32)
    citibil = True
    for x0, y0, x1, y1 in text[:3]:
        zona = mic[int(y0 * 94):max(int(y1 * 94), int(y0 * 94) + 1), int(x0 * 168):max(int(x1 * 168), int(x0 * 168) + 1)]
        if zona.size and float(zona.std()) < 28:
            citibil = False
    r(citibil, "textul se citește și la 168 px (telefon)", "textul se pierde la mărimea de pe telefon: litere mai mari, contur", 10)
    if foaie:
        fa_foaie(im, foaie)
        rez.append(f"🖼 foaia „cum arată pe telefon”: {foaie}")
    return {"nota": max(0, nota), "linii": rez, "ochi": an["nota"]}


def fa_foaie(im, iesire):
    """Miniatura la 3 mărimi (calculator, listă, telefon), ca Igor să vadă dacă se citește."""
    from PIL import Image, ImageDraw
    sys.path.insert(0, str(AICI))
    from miniatura import font
    im = im.convert("RGB")
    marimi = [(640, 360), (320, 180), (168, 94)]
    lat = sum(w for w, _ in marimi) + 40 * (len(marimi) + 1)
    foaie = Image.new("RGB", (lat, 360 + 80), (24, 24, 28))
    d = ImageDraw.Draw(foaie)
    x = 40
    for (w, h), et in zip(marimi, ["calculator", "listă / sugerate", "telefon"]):
        foaie.paste(im.resize((w, h), Image.LANCZOS), (x, 40))
        d.text((x, 40 + h + 10), et, fill=(230, 230, 230), font=font(18))
        x += w + 40
    foaie.save(iesire, quality=90)


# ====================================================================================================
# 5. Clipul: primele minute (liniște, negru, ritmul schimbărilor, tăria sunetului)
# ====================================================================================================
def _ff(args, timp=900):
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostats"] + args, capture_output=True, text=True, timeout=timp).stderr


def verifica_video(cale, minute=10):
    if not Path(cale).is_file():
        raise FileNotFoundError(f"clipul nu există: {cale}")
    t = min(max(1, minute), 60) * 60
    jurnal = _ff(["-t", str(t), "-i", str(cale), "-map", "0:a:0?", "-af", "silencedetect=n=-45dB:d=1.5,ebur128=peak=true",
                  "-f", "null", "-"])
    liniste = [(float(a), float(b)) for a, b in re.findall(r"silence_start: ([\d.]+).*?\n.*?silence_end: ([\d.]+)", jurnal, re.S)]
    lufs = re.findall(r"I:\s+(-?[\d.]+) LUFS", jurnal)
    varf = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", jurnal)
    vjurnal = _ff(["-t", str(t), "-i", str(cale), "-an", "-vf", "fps=2,scale=160:-2,blackdetect=d=0.5:pix_th=0.08",
                   "-f", "null", "-"])
    if "Duration:" not in vjurnal or re.search(r"Invalid data|could not find codec|Error opening", vjurnal):
        raise RuntimeError("ffmpeg nu poate citi clipul: " + vjurnal.strip().splitlines()[-1][:200] if vjurnal.strip() else "ffmpeg nu a răspuns")
    dur = re.search(r"Duration: (\d+):(\d+):([\d.]+)", vjurnal)
    if dur:
        t = min(t, int(dur.group(1)) * 3600 + int(dur.group(2)) * 60 + float(dur.group(3)))
    negru = [(float(a), float(b)) for a, b in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", vjurnal)]
    schimbari = schimbari_imagine(cale, t)
    return judeca_video(liniste, negru, schimbari, float(lufs[-1]) if lufs else None,
                        float(varf[-1]) if varf else None, t)


def schimbari_imagine(cale, t, pas=1.0, prag=18.0):
    """Momentele în care imaginea se schimbă (și trecerile lente, nu doar tăieturile): comparăm fiecare cadru
    (64x36, gri, unul pe secundă) cu cel de acum 4 secunde; un vârf peste prag = o schimbare."""
    import numpy as np
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-t", str(t), "-i", str(cale), "-an", "-vf",
                        f"fps={1 / pas},scale=64:36,format=gray", "-f", "rawvideo", "-"], capture_output=True, timeout=900)
    cadre = np.frombuffer(r.stdout, np.uint8)
    n = len(cadre) // (64 * 36)
    if n < 6:
        return []
    c = cadre[:n * 64 * 36].reshape(n, 36, 64).astype(np.float32)
    dif = np.array([0.0] * 4 + [float(np.abs(c[i] - c[i - 4]).mean()) for i in range(4, n)])
    ev, ultim = [], -99
    for i in range(1, n - 1):
        if dif[i] >= prag and dif[i] >= dif[i - 1] and dif[i] >= dif[i + 1] and i - ultim >= 5:
            ev.append(i * pas)
            ultim = i
    return ev


def judeca_video(liniste, negru, schimbari, lufs, varf, analizat_s):
    rez, nota = [], 100

    def r(ok, bun, rau, minus):
        nonlocal nota
        rez.append(("✅ " + bun) if ok else ("⚠️ " + rau))
        if not ok:
            nota -= minus

    r(not any(a < 3 for a, _ in liniste), "muzica pornește din prima secundă",
      "liniște la început: primele 5 secunde decid dacă rămân (cârligul)", 20)
    r(not any(a < 2 for a, _ in negru), "fără negru la început", "ecran negru la început: începe direct cu cea mai frumoasă poză", 15)
    goluri = [(a, b) for a, b in liniste if a >= 3 and b - a >= 3]
    r(not goluri, "fără pauze de liniște", f"{len(goluri)} pauze de liniște ≥3 s (trezesc omul): {', '.join(f'{a:.0f}s' for a, _ in goluri[:4])}", 15)
    if len(schimbari) >= 2:
        pasi = sorted(b - a for a, b in zip(schimbari, schimbari[1:]))
        med = pasi[len(pasi) // 2]
        r(8 <= med <= 75, f"o schimbare de imagine la ~{med:.0f} s (blând, regulat)",
          f"schimbare de imagine la ~{med:.0f} s (bine pentru relaxare: 20–60 s; sub 8 s e agitat, peste 75 s e prea static)", 10)
    else:
        r(analizat_s < 150, "prea scurt pentru ritm", f"aproape nicio schimbare în {analizat_s / 60:.0f} minute: pune o trecere lină la 20–60 s", 10)
    if lufs is not None:
        r(-21 <= lufs <= -13, f"tăria {lufs:.1f} LUFS (YouTube aduce la −14)",
          f"tăria {lufs:.1f} LUFS: bine −14 … −20 (prea încet = omul dă volumul tare și se sperie la reclame)", 10)
    if varf is not None:
        r(varf <= -1.0, f"vârf {varf:.1f} dBFS", f"vârf {varf:.1f} dBFS: peste −1 dB poate pârâi după compresia YouTube", 8)
    return {"nota": max(0, nota), "linii": rez, "schimbari": len(schimbari), "lufs": lufs, "analizat": analizat_s}


# ====================================================================================================
# 6. Canalul întreg: audit, calendar, idei, comentarii, progres
# ====================================================================================================
def citeste_json(f, implicit):
    try:
        return json.loads(Path(f).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return implicit
    except (OSError, ValueError) as e:
        print(f"⚠️ {f} nu se poate citi: {e}", file=sys.stderr)
        return implicit


def _cuvinte(t):
    return set(re.findall(r"[a-z]{3,}", fara_diacritice(EMOJI.sub(" ", t or "")))) - {"the", "and", "with", "for", "hours"}


def link_public(v, publice):
    """Linkul YouTube al clipului: din videos.json sau, dacă lipsește, găsit după titlu în lista publică (RSS)."""
    if v.get("youtube"):
        return v["youtube"]
    cv = _cuvinte(v.get("title"))
    for p in publice:
        cp = _cuvinte(p.get("titlu"))
        if "#shorts" not in (p.get("titlu") or "").lower() and cv and cp and len(cv & cp) / len(cv | cp) >= 0.75:
            return f"https://youtu.be/{p['id']}"
    return ""


def audit(videos, shorts, date_canal=None):
    """Fiecare clip din videos.json pe lista SEO și pe regulile canalului. Întoarce rânduri + acțiuni."""
    titluri = [v.get("title", "") for v in videos]
    lista_pub = (date_canal or {}).get("videoclipuri", [])
    publice = {x.get("id"): x for x in lista_pub}
    randuri, actiuni = [], []
    for v in videos:
        tit = v.get("title", "")
        nt = nota_titlu(tit, v.get("resolution") or ("4k" if "4K" in tit else "1080p"), [x for x in titluri if x != tit])
        semne = []
        yt = link_public(v, lista_pub)
        if yt and not v.get("youtube"):
            semne.append("public (găsit în RSS; scrie linkul în videos.json)")
        vid = (re.search(r"(?:youtu\.be/|v=)([\w-]{11})", yt) or [None, None])[1]
        if SARBATORI.search(tit):
            semne.append("🛑 sărbători")
            actiuni.append((1, f"„{tit[:50]}…” e temă de sărbători: nu-l publica (regula ta); dacă e public, pune-l Unlisted."))
        if not v.get("short") and v.get("duration", 0) >= 3600:
            semne.append("fără Short")
            actiuni.append((3, f"„{tit[:50]}…” nu are Short: Shorts sunt motorul separat care aduce abonați."))
        if not v.get("thumb"):
            semne.append("fără miniatură")
            actiuni.append((2, f"„{tit[:50]}…” nu are miniatură în videos.json."))
        if not (v.get("credits") or {}).get("photos") and not (v.get("credits") or {}).get("music"):
            semne.append("fără credite")
        if v.get("expirat"):
            semne.append("link expirat")
        if not yt:
            semne.append("nepublicat")
        dublura = next((x for x in nt["probleme"] if x.startswith("seamănă")), None)
        if dublura and not yt:
            semne.append("titlu aproape dublu")
            actiuni.append((3, f"„{tit[:50]}…” {dublura}: două clipuri aproape la fel se fură între ele; publică unul sau schimbă tema."))
        if nt["nota"] < 80:
            actiuni.append((4, f"Titlul „{tit[:50]}…” are {nt['nota']}/100: {nt['probleme'][0]}."))
        viz = publice.get(vid, {}).get("vizionari") if vid else None
        randuri.append({"titlu": tit, "data": v.get("date", ""), "nota": nt["nota"], "semne": semne,
                        "youtube": yt, "vizionari": viz})
    nepublicate = gata_de_publicat(videos, lista_pub)
    if nepublicate:
        actiuni.append((2, f"{len(nepublicate)} clipuri lungi gata dar nepublicate: în calendar intră în ordine, câte două pe "
                           "săptămână (marți și vineri, 20:00), întâi cele 4K și cele mai noi."))
    sh_pub = [s for s in shorts if s.get("youtube")]
    if shorts and not sh_pub:
        actiuni.append((5, f"{len(shorts)} Shorts în shorts.json fără link YouTube: după urcare, scrie linkul (sau „gata <Short>” lui Claude)."))
    actiuni.sort()
    return randuri, [a for _, a in dict.fromkeys((p, a) for p, a in actiuni)]


TZ_RO = None


def ora_ro(zi, ora=20, minut=0):
    """Ora României (cu ora de vară) → UTC, fără biblioteci în plus."""
    try:
        from zoneinfo import ZoneInfo
        return datetime(zi.year, zi.month, zi.day, ora, minut, tzinfo=ZoneInfo("Europe/Bucharest"))
    except Exception:
        # ultima duminică din martie – ultima din octombrie: UTC+3, altfel UTC+2
        def ultima_duminica(an, luna):
            d = date(an, luna + 1, 1) - timedelta(days=1) if luna < 12 else date(an, 12, 31)
            return d - timedelta(days=(d.weekday() + 1) % 7)
        vara = ultima_duminica(zi.year, 3) <= zi < ultima_duminica(zi.year, 10)
        return datetime(zi.year, zi.month, zi.day, ora, minut, tzinfo=timezone(timedelta(hours=3 if vara else 2)))


def gata_de_publicat(videos, publice=()):
    """Clipurile lungi gata, nepublicate, fără sărbători: întâi cele 4K, apoi cele mai noi."""
    gata = [v for v in videos if not link_public(v, publice) and not SARBATORI.search(v.get("title", ""))
            and v.get("duration", 0) >= 3600 and not v.get("expirat")]
    return sorted(gata, key=lambda v: (str(v.get("resolution") or ("4k" if "4K" in v.get("title", "") else "")).lower() != "4k",
                                       "".join(chr(255 - ord(c)) for c in v.get("date", ""))))


def calendar(saptamani, videos, start=None, idei=None, publice=()):
    """Marți și vineri 20:00 (România): întâi clipurile gata nepublicate, apoi idei noi. Shorts: miercuri și
    duminică, în ferestrele din poză (SUA Est: luni–vineri 15–18, duminică 9–11), socotite în ora României."""
    start = start or date.today()
    gata = gata_de_publicat(videos, publice)
    idei = list(idei or idei_teme(saptamani * 2, videos))
    sloturi = []
    d = start + timedelta(days=1)
    while d <= start + timedelta(weeks=saptamani):
        if d.weekday() in (1, 4):
            ce = gata.pop(0)["title"] if gata else ("💡 " + idei.pop(0)["titlu"] if idei else "💡 temă nouă")
            sloturi.append((ora_ro(d, 20), "clip lung 3 ore", ce))
        elif d.weekday() == 2:
            sloturi.append((ora_ro(d, 22, 30), "Short", "Short din clipul de marți (trimite spre el)"))
        elif d.weekday() == 6:
            sloturi.append((ora_ro(d, 17, 0), "Short", "Short din clipul de vineri (trimite spre el)"))
        d += timedelta(days=1)
    return sloturi


def ora_est(cand):
    try:
        from zoneinfo import ZoneInfo
        return cand.astimezone(ZoneInfo("America/New_York"))
    except Exception:
        return cand.astimezone(timezone.utc) - timedelta(hours=5)


ZILE = ["luni", "marți", "miercuri", "joi", "vineri", "sâmbătă", "duminică"]


def calendar_md(sloturi):
    r = ["| Când (ora României) | SUA Est | Ce | Titlu / temă |", "|---|---|---|---|"]
    for cand, tip, ce in sloturi:
        est = ora_est(cand)
        r.append(f"| {ZILE[cand.weekday()]} {cand:%d.%m} {cand:%H:%M} | {est:%H:%M} | {tip} | {ce} |")
    return "\n".join(r)


SCENE = [
    ("Rain on a Cozy Cabin Window", "🌧"), ("Misty Pine Forest at Dawn", "🌲"), ("Ocean Waves at Blue Hour", "🌊"),
    ("Quiet Mountain Lake at Night", "🏔"), ("Lavender Fields at Sunset", "💜"), ("Bamboo Garden with a Stone Fountain", "🎋"),
    ("Moonlit Desert Dunes", "🌙"), ("Japanese Zen Garden in the Rain", "🍃"), ("Northern Fjord at Twilight", "🌌"),
    ("Tuscan Hills at Golden Hour", "🌅"), ("Rainforest Stream after Rain", "🌿"), ("Lighthouse on a Calm Sea", "🌊"),
    ("Cherry Blossom River at Dawn", "🌸"), ("Cozy Library on a Rainy Night", "📚"), ("Starry Sky over a Quiet Meadow", "✨"),
    ("Icelandic Black Sand Beach", "🌊"), ("Mossy Waterfall in a Hidden Valley", "🌿"), ("Sunflower Field at Sunrise", "🌻"),
    ("Snowy Pine Forest in Silence", "❄"), ("Floating Lanterns on a Still Lake", "🏮"), ("Autumn Maple Path in the Rain", "🍁"),
    ("Coral Lagoon Underwater Calm", "🐠"), ("Alpine Hut under the Milky Way", "🌌"), ("Spa Stones and Warm Candlelight", "🕯"),
]
SCOPURI = [("Sleep Music with Gentle Piano", "somn"), ("Relaxing Piano for Focus & Study", "focus/studiu"),
           ("Relaxing Music to Reduce Stress", "stres"), ("Relaxing Piano for Deep Sleep", "somn adânc"),
           ("Relaxing Music for Meditation & Yoga", "meditație")]


def idei_teme(n, videos, extra=()):
    """Teme noi: scene neatinse încă × un scop (somn, focus, stres, meditație). Fără sărbători, fără repetări."""
    folosite = " ".join(fara_diacritice(v.get("title", "")) for v in videos) + " " + " ".join(fara_diacritice(x) for x in extra)
    rez = []
    for i, (scena, em) in enumerate(SCENE):
        cuv = [w for w in re.findall(r"[a-z]{4,}", fara_diacritice(scena)) if w not in ("with", "after", "over", "under", "quiet", "calm")]
        if cuv and sum(w in folosite for w in cuv) / len(cuv) >= 0.6:
            continue
        scop, ro = SCOPURI[i % len(SCOPURI)]
        tit = f"{scena} {em} {scop} • 3 Hours 4K"
        if SARBATORI.search(tit):
            continue
        rez.append({"titlu": tit, "scop": ro, "nota": nota_titlu(tit)["nota"], "fisier": nume_fisier(tit)})
        if len(rez) >= n:
            break
    return rez


# ---- cu cheia gratuită YT_API_KEY (în GitHub Actions)
def api(cale, **param):
    param["key"] = os.environ["YT_API_KEY"]
    url = API + cale + "?" + urllib.parse.urlencode(param)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "robot-youtube"}), timeout=30) as r:
        return json.loads(r.read())


def comentarii_fara_raspuns(limita=20):
    """Comentariile reale fără răspuns de la canal + o ciornă de răspuns. Nu trimite nimic."""
    if not os.environ.get("YT_API_KEY"):
        return None
    j = api("commentThreads", part="snippet,replies", allThreadsRelatedToChannelId=CANAL_ID, maxResults=50, order="time",
            textFormat="plainText")
    rez = []
    for it in j.get("items", []):
        s = it["snippet"]
        top = s["topLevelComment"]["snippet"]
        raspunsuri = (it.get("replies") or {}).get("comments", [])
        canalul_a_raspuns = any((r["snippet"].get("authorChannelId") or {}).get("value") == CANAL_ID for r in raspunsuri)
        if canalul_a_raspuns or (top.get("authorChannelId") or {}).get("value") == CANAL_ID:
            continue
        text = top.get("textDisplay", "")
        rez.append({"autor": top.get("authorDisplayName", ""), "text": text[:300], "video": s.get("videoId"),
                    "link": f"https://www.youtube.com/watch?v={s.get('videoId')}&lc={it['id']}",
                    "ciorna": ciorna_raspuns(text, top.get("authorDisplayName", ""))})
        if len(rez) >= limita:
            break
    return rez


def ciorna_raspuns(text, autor=""):
    t = fara_diacritice(text)
    nume = (autor or "").lstrip("@").split()[0][:20] if autor else ""
    salut = f"{nume}, " if nume else ""
    if re.search(r"[ăâîșț]|\b(multumesc|frumos|minunat|liniste|somn)\b", text.lower()) or re.search(r"\bmultumesc\b", t):
        return f"{salut}mulțumesc din suflet! Mă bucur că te ajută să te liniștești. Somn ușor! 🌙"
    if re.search(r"\b(sleep|slept|asleep|insomnia)\b", t):
        return f"Thank you {salut.rstrip(', ')}! I'm so glad it helped you sleep. Sweet dreams 🌙".replace("  ", " ")
    if re.search(r"\b(study|studying|focus|work)\b", t):
        return f"Thank you {salut.rstrip(', ')}! Good luck with your studies, you've got this ✨".replace("  ", " ")
    if re.search(r"\b(where|what|song|track|name|which)\b.*\?", t):
        return f"Thank you for asking{(' ' + nume) if nume else ''}! The music is original, made for this channel. Details are in the description 🎹"
    return f"Thank you so much{(' ' + nume) if nume else ''} for listening and for your kind words 🌙"


def clipuri_surpriza(cautari=("relaxing piano sleep music 3 hours", "rain sounds sleep piano", "nature relaxing music 4k"),
                     per=15):
    """Clipurile-surpriză ale nișei (multe vizualizări față de abonații canalului): ce titluri și teme merg acum."""
    if not os.environ.get("YT_API_KEY"):
        return None
    dupa = (datetime.now(timezone.utc) - timedelta(days=90)).strftime("%Y-%m-%dT%H:%M:%SZ")
    ids = []
    for q in cautari:
        j = api("search", part="snippet", q=q, type="video", maxResults=per, order="viewCount", publishedAfter=dupa)
        ids += [i["id"]["videoId"] for i in j.get("items", []) if i.get("id", {}).get("videoId")]
    ids = list(dict.fromkeys(ids))[:50]
    if not ids:
        return []
    v = api("videos", part="snippet,statistics,contentDetails", id=",".join(ids)).get("items", [])
    canale = list(dict.fromkeys(x["snippet"]["channelId"] for x in v))[:50]
    ab = {c["id"]: int(c["statistics"].get("subscriberCount", 0) or 0)
          for c in api("channels", part="statistics", id=",".join(canale)).get("items", [])}
    rez = []
    for x in v:
        viz = int(x["statistics"].get("viewCount", 0) or 0)
        a = ab.get(x["snippet"]["channelId"], 0)
        if SARBATORI.search(x["snippet"]["title"]):
            continue
        rez.append({"titlu": x["snippet"]["title"], "canal": x["snippet"]["channelTitle"], "vizualizari": viz,
                    "abonati": a, "scor": round(viz / max(a, 1000), 1), "link": f"https://youtu.be/{x['id']}"})
    rez.sort(key=lambda r: -r["scor"])
    return rez[:10]


def abonati_live():
    if not os.environ.get("YT_API_KEY"):
        return None
    it = api("channels", part="statistics", id=CANAL_ID).get("items", [])
    return int(it[0]["statistics"].get("subscriberCount", 0)) if it else None


# ---- Pinterest: un pin 1000x1500 din miniatură (algoritmul Pinterest: cuvinte cheie, pini proaspeți)
def fa_pin(miniatura, titlu, iesire):
    from PIL import Image, ImageDraw, ImageFilter
    sys.path.insert(0, str(AICI))
    from miniatura import font, rupe
    im = Image.open(miniatura).convert("RGB")
    W, H = 1000, 1500
    lat = int(im.width * H / im.height)
    st = max(0, (lat - W) // 2)
    fundal = im.resize((max(lat, W), H)).crop((st, 0, st + W, H)).filter(ImageFilter.GaussianBlur(28))
    fundal = Image.blend(fundal, Image.new("RGB", (W, H), (10, 14, 30)), 0.35)
    poza = im.resize((W - 80, int((W - 80) * im.height / im.width)), Image.LANCZOS)
    d = ImageDraw.Draw(fundal)
    curat = re.sub(r"\s+", " ", SARBATORI.sub("", tema_din_titlu(titlu))).strip() or "Relaxing Piano"
    durata = durata_din_titlu(titlu)
    # titlul: cât mai mare, dar să încapă pe cel mult 2 rânduri
    for marime in (84, 76, 68, 60, 52, 46):
        f = font(marime)
        randuri = rupe(d, curat, f, W - 100)
        if all(d.textlength(r, font=f) <= W - 100 for r in randuri):
            break
    inalt_titlu = len(randuri) * int(marime * 1.2)
    y0 = (H - (inalt_titlu + 60 + poza.height + 120)) // 2
    y = y0
    for linie in randuri:
        d.text(((W - d.textlength(linie, font=f)) / 2, y), linie, font=f, fill=(255, 255, 255), stroke_width=3, stroke_fill=(0, 0, 0))
        y += int(marime * 1.2)
    fundal.paste(poza, (40, y + 60))
    f2 = font(46)
    jos = f"{durata.upper()} • SLEEP & RELAX"
    d.text(((W - d.textlength(jos, font=f2)) / 2, y + 60 + poza.height + 50), jos, font=f2, fill=(255, 214, 102),
           stroke_width=2, stroke_fill=(0, 0, 0))
    f3 = font(34)
    d.text(((W - d.textlength(CANAL, font=f3)) / 2, H - 90), CANAL, font=f3, fill=(235, 235, 235))
    fundal.save(iesire, quality=90)
    desc = (f"{curat} – {durata.lower()} of calm piano music for sleep, relaxation and focus. Free on YouTube: {CANAL}. "
            "#sleepmusic #relaxingmusic #pianomusic #naturesounds #calm")
    return desc


# ====================================================================================================
# 7. Raportul săptămânii
# ====================================================================================================
def comune(clipuri):
    """Cuvintele care apar în cel puțin 2 din titlurile care au mers cel mai bine."""
    from collections import Counter
    c = Counter(w for p in clipuri for w in _cuvinte(p.get("titlu")) if len(w) >= 4)
    return [w for w, n in c.most_common(6) if n >= 2]


def raport_saptamanal(videos, shorts, date_canal, azi=None):
    azi = azi or date.today()
    randuri, actiuni = audit(videos, shorts, date_canal)
    publice = (date_canal or {}).get("videoclipuri", [])
    lungi = [p for p in publice if "#shorts" not in p.get("titlu", "").lower()]
    scurte = [p for p in publice if "#shorts" in p.get("titlu", "").lower()]
    ab = None
    try:
        ab = abonati_live()
    except Exception as e:
        print("   (abonații live nu au venit:", str(e)[:120], ")", file=sys.stderr)
    ab = ab if ab is not None else (date_canal or {}).get("abonati")
    md = [f"# 📺 Robotul YouTube — {CANAL}, săptămâna {azi:%d.%m.%Y}", ""]
    md += ["## Ce ai de făcut săptămâna asta (cele mai importante întâi)", ""]
    md += [f"{i}. {a}" for i, a in enumerate(actiuni[:7], 1)] or ["Nimic urgent. 👍"]
    # fișa celor 5 factori ai algoritmului
    md += ["", "## Fișa algoritmului YouTube (cei 5 factori din poză)", "",
           "| Factor | Ce știm | Ce faci |", "|---|---|---|"]
    if lungi:
        med = sorted(p.get("vizionari", 0) for p in lungi)[len(lungi) // 2]
        top = max(lungi, key=lambda p: p.get("vizionari", 0))
        md.append(f"| Ambalajul (CTR: procentul exact doar în Studio) | clip lung median: {med} vizualizări; cel mai bun: „{top['titlu'][:45]}…” ({top.get('vizionari', 0)}) | "
                  "3 miniaturi în Test & compare; copiază ce are cel mai bun clip |")
    else:
        md.append("| Ambalajul (CTR: procentul exact doar în Studio) | fără date publice încă | 3 miniaturi în Test & compare |")
    md.append("| Timp de vizionare | doar în YouTube Studio › Analytics | clipuri de 3 ore + playlisturi (sesiune lungă) |")
    top3 = sorted(lungi, key=lambda p: -p.get("vizionari", 0))[:3]
    md.append("| Retenție | `--video` pe fiecare clip înainte de urcare | muzica din prima secundă, fără pauze |")
    md.append(f"| Implicare | {'vezi comentariile de mai jos' if os.environ.get('YT_API_KEY') else 'cu YT_API_KEY robotul aduce comentariile'} | "
              "răspunde în 24 h; comentariu fixat cu o întrebare |")
    md.append(f"| Timpul sesiunii | {len(scurte)} Shorts și {len(lungi)} clipuri lungi publice | fiecare Short trimite spre clipul lung; ecran de final spre playlist |")
    if top3:
        md += ["", "**Ce a mers cel mai bine (clipuri lungi publice):** " +
               "; ".join(f"„{p['titlu'][:60]}” ({p.get('vizionari', 0)})" for p in top3) +
               "." + (f" Cuvinte comune: {', '.join(comune(top3))} — folosește-le în titlurile noi." if comune(top3) else "")]
    if ab:
        md += ["", f"**Abonați:** {ab:,}".replace(",", ".") +
               (" — pragul de 1.000 pentru monetizare e trecut ✅; mai trebuie 4.000 de ore de vizionare în 12 luni "
                "(sau 10 milioane de vizualizări Shorts în 90 de zile): verifică în Studio › Earn." if ab >= 1000 else
                f" — mai ai {1000 - ab} până la 1.000 (primul prag pentru monetizare).")]
    md += ["", "## Clipurile (lista SEO + regulile canalului)", "", "| Data | Titlu | Nota titlului | Semne |", "|---|---|---|---|"]
    for r in sorted(randuri, key=lambda r: r["data"], reverse=True)[:15]:
        md.append(f"| {r['data']} | {r['titlu'][:70]} | {r['nota']}/100 | {', '.join(r['semne']) or '✅'} |")
    md += ["", "## Calendarul următoarelor 2 săptămâni", "",
           "Dacă ai programat deja ceva în YouTube Studio, Studio are întâietate; aici e ce urmează din ce e gata.", "",
           calendar_md(calendar(2, videos, azi, publice=publice))]
    md += ["", "## 💡 Idei noi (fără sărbători, nefăcute încă)", ""]
    md += [f"- {i['titlu']} — pentru {i['scop']} (titlu {i['nota']}/100)" for i in idei_teme(5, videos)]
    try:
        sup = clipuri_surpriza()
    except Exception as e:
        sup = None
        md += ["", f"⚠️ Clipurile-surpriză nu au venit: {str(e)[:120]}"]
    if sup:
        md += ["", "## 🔎 Clipurile-surpriză ale nișei (ultimele 90 de zile)", "",
               "Vizualizări mult peste abonații canalului = tema și ambalajul au mers. Nu copiem; învățăm tiparul.", ""]
        md += [f"- [{curat_md(s['titlu'], 80)}]({s['link']}) — {curat_md(s['canal'], 40)}: {s['vizualizari']:,} viz., "
               f"canal cu {s['abonati']:,} abonați (×{s['scor']})".replace(",", ".") for s in sup]
    try:
        com = comentarii_fara_raspuns(10)
    except Exception as e:
        com = None
        md += ["", f"⚠️ Comentariile nu au venit: {str(e)[:120]}"]
    if com:
        md += ["", "## 💬 Comentarii fără răspuns (ciornele le trimiți tu)", ""]
        for c in com:
            md += [f"- **{curat_md(c['autor'], 40)}**: „{curat_md(c['text'], 160)}” — [deschide]({c['link']})",
                   f"  - ciornă: {curat_md(c['ciorna'], 300)}"]
    elif com is None:
        md += ["", "ℹ️ Fără cheia gratuită YT_API_KEY robotul nu vede comentariile, abonații live și concurenții "
                   "(pașii sunt în README, la „Robotul YouTube”)."]
    lec = LECTII[azi.isocalendar()[1] % len(LECTII)]
    md += ["", f"## 🎓 Lecția săptămânii: {lec['poza']}", "", f"- În poză: {lec['original']}", f"- La noi: {lec['la_noi']}"]
    md += ["", "_Robotul nu publică și nu răspunde singur: îți dă lista și ciornele, tu apeși._"]
    return "\n".join(md) + "\n"


# ====================================================================================================
# 8. Manualul, comenzile din issue, testele
# ====================================================================================================
def manual_md():
    r = ["# 📺 Robotul YouTube — ce a învățat și cum îl folosești", "",
         "Învățat din cele 13 infografice trimise de Igor pe Pinterest (31 dec 2026), adaptate la canalul "
         f"„{CANAL}” (muzică relaxantă, fără voce, fără față). Totul gratuit.", "",
         "## Cum îl pornești", "",
         "- De pe telefon: un issue cu titlul **`YouTube: audit`** (sau `YouTube: titlu <titlul tău>`, `YouTube: idei`, "
         "`YouTube: calendar`, `YouTube: comentarii`, `YouTube: lecții`, `YouTube: unelte`). Răspunsul vine în issue.",
         "- Din Cadru Studio › Videoclipuri › „📺 Robotul YouTube”.",
         "- Singur, în fiecare luni dimineață: issue-ul „📺 Robotul YouTube: săptămâna”.",
         "- Pe calculator: `python3 tools/robot_youtube.py --help`.", "",
         "## Lecțiile (din poză → la noi → cum verifică robotul)", ""]
    for l in LECTII:
        r += [f"### {l['poza']}", "", f"- **În poză:** {l['original']}", f"- **La noi:** {l['la_noi']}",
              f"- **Robotul:** {l['verifica']}", ""]
    r += ["## Uneltele din poze și varianta noastră gratuită", "", "| În poză | La noi (gratuit) | Unde |", "|---|---|---|"]
    r += [f"| {a} | {b} | `{c}` |" for a, b, c in UNELTE]
    r += ["", "## Ce nu face niciodată singur", "",
          "Nu publică, nu răspunde la comentarii, nu schimbă titluri pe YouTube, nu cheltuie bani. Dă liste și ciorne; "
          "Igor apasă. Publicarea rămâne la butonul „✅ Aprob” din Cadru Studio.", ""]
    return "\n".join(r)


def comanda_din_issue(text):
    """„YouTube: titlu X” → (comanda, argument). Necunoscut → raportul săptămânii."""
    t = re.sub(r"^\s*you\s*tube\s*:?\s*", "", (text or "").strip(), flags=re.I).strip()
    f = fara_diacritice(t)
    for cheie, cmd in [(r"^titl", "titlu"), (r"^ide", "idei"), (r"^calend|^program|^cand public", "calendar"),
                       (r"^coment", "comentarii"), (r"^lecti|^invat|^ce stii", "lectii"), (r"^unelt", "unelte"),
                       (r"^descrier|^texte", "texte"), (r"^audit|^raport|^verific|^saptam", "saptamanal")]:
        if re.search(cheie, f):
            arg = re.sub(r"^\S+\s*:?\s*", "", t, count=1).strip() if cmd in ("titlu", "texte") else ""
            return cmd, arg
    return "saptamanal", ""


def verifica():
    erori = []

    def ok(c, m):
        if not c:
            erori.append(m)

    bun = "Rain on a Cozy Cabin Window 🌧 Sleep Music with Gentle Piano • 3 Hours 4K"
    ok(nota_titlu(bun)["nota"] >= 90, f"titlu bun: {nota_titlu(bun)}")
    ok(nota_titlu("Winter Wonderland 🎄 Relaxing Christmas Piano Music • 3 Hours 4K")["nota"] <= 60, "sărbători penalizate")
    ok(nota_titlu("Lake Sunrise • 3 Hours")["nota"] <= 80, "lipsa cuvântului obligatoriu")
    ok(any("4K" in p for p in nota_titlu("Calm Lake 🌙 Sleep Music • 3 Hours 4K", "1080p")["probleme"]), "4K fals")
    ok(nota_titlu("x" * 120)["nota"] <= 50, "titlu prea lung")
    ok(nota_titlu("🌙🌙🌙 AMAZING INSANE Sleep Music!!")["nota"] <= 70, "emoji + momeli")
    ok(any("seamănă" in p for p in nota_titlu(bun, altele=["Rain on a Cozy Cabin Window 🌧 Sleep Music with Soft Piano • 3 Hours 4K"])["probleme"]),
       "titluri aproape identice")
    ok(all(nota_titlu(v)["nota"] >= 85 for v in variante_titlu("Misty Pine Forest at Dawn", emoji="🌲")), "variantele au notă mare")
    ok(tema_din_titlu("Relaxing Piano 🌼 Alpine Meadow Wildflowers • 3 Hours 4K") == "Alpine Meadow Wildflowers",
       tema_din_titlu("Relaxing Piano 🌼 Alpine Meadow Wildflowers • 3 Hours 4K"))
    ok(tema_din_titlu(bun) == "Rain on a Cozy Cabin Window", tema_din_titlu(bun))
    ok(tema_din_titlu("Mossy Forest Waterfall 🌿 528 Hz Relaxing Piano to Release Tension • 3 Hours 4K") == "Mossy Forest Waterfall",
       tema_din_titlu("Mossy Forest Waterfall 🌿 528 Hz Relaxing Piano to Release Tension • 3 Hours 4K"))
    ok(curat_md("@igor [x](http://a) ![p](u) a|b") == "@\u200bigor \\[x\\]\\(http://a\\) \\!\\[p\\]\\(u\\) a\\|b", curat_md("@igor [x](http://a) ![p](u) a|b"))
    ok(durata_din_titlu("Jungle 🌴 Relaxing Piano • 10 Minutes 4K") == "10 Minutes" and durata_din_titlu("x") == "3 Hours", "durata din titlu")
    ok(ora_est(ora_ro(date(2026, 7, 7))).hour == 13 and ora_est(ora_ro(date(2026, 1, 6))).hour == 13, "ora SUA Est vara și iarna")
    ok(not any("4K" in v for v in variante_titlu("Calm Lake", rezolutie="1080p")), "fără 4K la 1080p")
    ok(nume_fisier(fisier_titlu("Rain 🌧 Sleep Music • 3 Hours 4K", "1080p")) == "rain-sleep-music-3-hours.mp4", "fișier fără 4K la 1080p")
    ok(durata_din_titlu("x • 1 Hour") == "1 Hour" and durata_din_titlu("x • 3 hrs") == "3 Hours", "durata: unități")
    ok(nume_fisier(bun) == "rain-on-a-cozy-cabin-window-sleep-music-with-gentle-piano-3-hours-4k.mp4", nume_fisier(bun))
    texte = ("TITLU:\n" + bun + "\n\nDESCRIERE:\nRain on a cozy cabin window with gentle piano for deep sleep and relaxation.\n"
             "0:00 Rain begins\n45:00 Soft piano\n1:30:00 Deep sleep\n2:15:00 Gentle end\n"
             f"Subscribe: {LINK_ABONARE}\nMusic made with AI (Lyria). Photos: Unsplash.\n🇷🇴 Traducere în română: Ploaie…\n"
             "#sleepmusic #relaxingmusic #rain\n\nETICHETE:\n" + ", ".join(f"eticheta {i}" for i in range(12)) +
             "\n\nCOMENTARIU FIXAT:\nHi\n")
    vt = verifica_texte(texte, 10800)
    ok(vt["nota"] >= 95, f"texte bune: {vt['nota']} {vt['linii']}")
    rau = verifica_texte("TITLU:\nLake\n\nDESCRIERE:\nnice\n2:00 a\n1:00 b\n\nETICHETE:\na,b", 10800)
    ok(rau["nota"] <= 50, f"texte slabe: {rau['nota']}")
    ok(not verifica_texte(texte.replace("0:00 Rain", "0:05 Rain"), 10800)["linii"][2].startswith("✅"), "capitolul 1 trebuie 0:00")
    # clipul: judecata fără ffmpeg
    j = judeca_video([(0.0, 4.0), (600.0, 605.0)], [(0.0, 1.0)], [0, 2, 4, 6, 8], -30.0, 0.0, 600)
    ok(j["nota"] <= 30, f"clip prost: {j}")
    j = judeca_video([], [], [0, 30, 61, 90, 121, 150], -16.0, -2.0, 600)
    ok(j["nota"] == 100, f"clip bun: {j}")
    # canalul
    vids = [{"id": "a", "title": bun, "date": "2026-12-20", "duration": 10800, "resolution": "4k", "short": None,
             "thumb": "m.jpg", "youtube": None, "credits": {"photos": ["x"]}},
            {"id": "b", "title": "Winter Wonderland 🎄 Relaxing Christmas Piano Music • 3 Hours 4K", "date": "2026-12-04",
             "duration": 10800, "short": "s", "thumb": "m.jpg", "youtube": None}]
    randuri, actiuni = audit(vids, [{"id": "s", "youtube": None}], {})
    ok(any("sărbători" in a for a in actiuni) and any("Short" in a for a in actiuni), f"acțiuni: {actiuni}")
    ok(any("nepublicate" in a for a in actiuni), "clipuri gata nepublicate")
    sl = calendar(2, vids, date(2026, 12, 31))
    ok(sl and sl[0][0].weekday() == 4 and sl[0][0].hour == 20 and sl[0][2] == bun, f"primul slot vineri cu clipul gata: {sl[:1]}")
    ok(not any("Christmas" in ce for _, _, ce in sl), "fără sărbători în calendar")
    ok(ora_ro(date(2026, 7, 7)).utcoffset() == timedelta(hours=3) and ora_ro(date(2026, 1, 6)).utcoffset() == timedelta(hours=2),
       "ora de vară a României")
    idei = idei_teme(30, vids, ["Misty Pine Forest at Dawn"])
    ok(idei and not any("Rain on a Cozy Cabin" in i["titlu"] or "Misty Pine" in i["titlu"] for i in idei), "idei fără repetări")
    ok(all(not SARBATORI.search(i["titlu"]) and i["nota"] >= 80 for i in idei), "idei curate")
    md = raport_saptamanal(vids, [], {"abonati": 7480, "videoclipuri": [{"id": "x", "titlu": bun, "vizionari": 9}]},
                           date(2026, 12, 31))
    ok("Fișa algoritmului" in md and "Calendarul" in md and "Lecția săptămânii" in md and "1.000" in md, "raportul are tot")
    ok(comanda_din_issue("YouTube: titlu Rain on a window") == ("titlu", "Rain on a window"), str(comanda_din_issue("YouTube: titlu Rain on a window")))
    ok(comanda_din_issue("YouTube: idei")[0] == "idei" and comanda_din_issue("YouTube: ceva")[0] == "saptamanal", "comenzi issue")
    ok(comanda_din_issue("YouTube: lecții")[0] == "lectii" and comanda_din_issue("Youtube : calendar")[0] == "calendar", "diacritice/spații")
    ok("ciornă" not in ciorna_raspuns("This helped me sleep so well") and "sleep" in ciorna_raspuns("This helped me sleep"), "ciornă somn")
    ok("mulțumesc" in ciorna_raspuns("Multumesc, foarte frumos!", "Ana"), "ciornă în română")
    ok(len(LECTII) == 14 and all(l["la_noi"] and l["verifica"] for l in LECTII), "lecțiile")
    ok("Lecțiile" in manual_md() and "DaVinci" in manual_md(), "manualul")
    # miniatura și pinul pe o poză făcută aici (fără internet)
    try:
        from PIL import Image, ImageDraw
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            im = Image.new("RGB", (1280, 720), (20, 60, 110))
            d = ImageDraw.Draw(im)
            for i in range(720):
                d.line([(0, i), (1280, i)], fill=(20 + i // 8, 60 + i // 10, 110 + i // 9))
            d.ellipse([500, 200, 800, 500], fill=(250, 210, 120))
            d.rectangle([60, 520, 700, 660], fill=(255, 255, 255))
            d.rectangle([80, 540, 680, 640], fill=(10, 10, 10))
            f = Path(tmp) / "m.jpg"
            im.save(f, quality=90)
            vm = verifica_miniatura(f, Path(tmp) / "foaie.jpg")
            ok(vm["linii"][0].startswith("✅") and (Path(tmp) / "foaie.jpg").exists(), f"miniatura: {vm}")
            mare = Path(tmp) / "mare.png"
            Image.new("RGB", (1000, 1000)).save(mare)
            ok(verifica_miniatura(mare)["linii"][0].startswith("⚠️"), "mărime greșită prinsă")
            desc = fa_pin(f, bun, Path(tmp) / "pin.jpg")
            ok(Image.open(Path(tmp) / "pin.jpg").size == (1000, 1500) and "#sleepmusic" in desc, "pinul Pinterest")
    except ImportError as e:
        print("   (fără Pillow/numpy: sar peste testul miniaturii:", e, ")")
    if erori:
        print("❌ Teste picate:\n - " + "\n - ".join(erori))
        return 1
    print("✅ Robotul YouTube: toate testele au trecut.")
    return 0


def linii_md(titlu, rez):
    return "\n".join([f"## {titlu}: {rez['nota']}/100", ""] + [f"- {x}" for x in rez["linii"]]) + "\n"


def main():
    p = argparse.ArgumentParser(description="Robotul YouTube pentru canalul Sounds and Dreamscapes")
    p.add_argument("--saptamanal", action="store_true")
    p.add_argument("--audit", action="store_true")
    p.add_argument("--titlu")
    p.add_argument("--rezolutie", default="", help="4k sau 1080p (implicit: după titlu)")
    p.add_argument("--texte")
    p.add_argument("--durata", type=int, default=10800, help="secunde, pentru verificarea capitolelor")
    p.add_argument("--miniatura")
    p.add_argument("--foaie")
    p.add_argument("--video")
    p.add_argument("--minute", type=int, default=10)
    p.add_argument("--calendar", type=int, metavar="SAPTAMANI")
    p.add_argument("--idei", type=int, metavar="N")
    p.add_argument("--comentarii", action="store_true")
    p.add_argument("--pin")
    p.add_argument("--titlu-pin", default="")
    p.add_argument("--lectii", action="store_true")
    p.add_argument("--unelte", action="store_true")
    p.add_argument("--manual-md")
    p.add_argument("--issue", help="titlul unui issue „YouTube: …”")
    p.add_argument("--corp", help="fișier cu corpul issue-ului (ex. texte.txt lipit acolo)")
    p.add_argument("--out", help="dosar (raport.md) sau fișier (pin)")
    p.add_argument("--verifica", action="store_true")
    a = p.parse_args()
    if a.verifica:
        return verifica()
    videos = citeste_json(RADACINA / "videos.json", [])
    shorts = citeste_json(RADACINA / "shorts.json", [])
    date_canal = citeste_json(RADACINA / "canal" / "date.json", {})
    if a.issue:
        cmd, arg = comanda_din_issue(a.issue)
        corp = Path(a.corp).read_text(encoding="utf-8")[:20000] if a.corp and Path(a.corp).is_file() else ""
        if cmd == "titlu":
            arg = arg or next((l.strip() for l in corp.splitlines() if l.strip() and not l.strip().endswith(":")), "")
            if arg:
                a.titlu = arg[:150]
            else:
                cmd = "saptamanal"
        if cmd == "texte":
            if "DESCRIERE:" in corp:
                import tempfile
                f = Path(tempfile.mkdtemp()) / "texte.txt"
                f.write_text(corp, encoding="utf-8")
                a.texte = str(f)
            else:
                print("ℹ️ Pentru „YouTube: texte” lipește în issue tot texte.txt (TITLU:, DESCRIERE:, ETICHETE:).\n")
                cmd = "saptamanal"
        if cmd not in ("titlu", "texte"):
            setattr(a, cmd, 8 if cmd == "idei" else (4 if cmd == "calendar" else True))
    iesire = []
    if a.manual_md:
        Path(a.manual_md).write_text(manual_md(), encoding="utf-8")
        print("Scris:", a.manual_md)
        return 0
    if a.titlu:
        rez = a.rezolutie.lower() if a.rezolutie else ("4k" if re.search(r"\b4k\b", a.titlu, re.I) else "1080p")
        r = nota_titlu(a.titlu, rez, [v.get("title", "") for v in videos])
        durata = durata_din_titlu(a.titlu)
        iesire += [f"## Titlul: {r['nota']}/100 ({r['lungime']} caractere)", ""] + [f"- ⚠️ {x}" for x in r["probleme"]] + \
                  [f"- 💡 {x}" for x in r["sfaturi"]] + ["", "Variante:", ""] + \
                  [f"- {v} ({nota_titlu(v, rez)['nota']}/100)" for v in variante_titlu(tema_din_titlu(a.titlu), durata, rez)] + \
                  ["", f"Numele fișierului înainte de urcare: `{nume_fisier(fisier_titlu(a.titlu, rez))}`",
                   "", "ℹ️ „4K” apare în variante doar dacă era în titlul tău (regula: 4K doar dacă clipul e 4K).", ""]
    if a.texte:
        vt = verifica_texte(Path(a.texte).read_text(encoding="utf-8"), a.durata)
        iesire += [linii_md("Descrierea și etichetele", vt), "Comentariul fixat (ciornă):", "", "```", vt["comentariu"], "```", "",
                   "Postarea în Comunitate (ciornă):", "", "```", vt["comunitate"], "```", "", f"Numele fișierului: `{vt['fisier']}`", ""]
    if a.miniatura:
        iesire.append(linii_md("Miniatura", verifica_miniatura(a.miniatura, a.foaie)))
    if a.video:
        vv = verifica_video(a.video, a.minute)
        iesire.append(linii_md(f"Clipul (primele {vv['analizat'] / 60:.1f} minute)".replace(".0 minute", " minute"), vv))
    if a.audit:
        randuri, actiuni = audit(videos, shorts, date_canal)
        iesire += ["## Audit", ""] + [f"- {x}" for x in actiuni] + ["", "| Data | Titlu | Nota | Semne |", "|---|---|---|---|"] + \
                  [f"| {r['data']} | {r['titlu'][:70]} | {r['nota']} | {', '.join(r['semne']) or '✅'} |" for r in randuri] + [""]
    if a.calendar:
        iesire += ["## Calendarul", "", calendar_md(calendar(a.calendar, videos, publice=date_canal.get("videoclipuri", []))), ""]
    if a.idei:
        iesire += ["## Idei noi", ""] + [f"- {i['titlu']} — {i['scop']} ({i['nota']}/100), fișier `{i['fisier']}`"
                                         for i in idei_teme(a.idei, videos)] + [""]
    if a.comentarii:
        try:
            com = comentarii_fara_raspuns()
        except Exception as e:
            com = None
            iesire.append(f"⚠️ Comentariile nu au venit de la YouTube: {type(e).__name__} {str(e)[:120]}\n")
        if com is None and not os.environ.get("YT_API_KEY"):
            iesire.append("ℹ️ Pentru comentarii trebuie cheia gratuită YT_API_KEY (vezi README, „Robotul YouTube”).\n")
        elif com is not None:
            iesire += ["## Comentarii fără răspuns", ""] + [f"- **{curat_md(c['autor'], 40)}**: „{curat_md(c['text'], 160)}” — {c['link']}\n"
                                                          f"  - ciornă: {curat_md(c['ciorna'], 300)}" for c in com] + \
                      ([""] if com else ["Toate au răspuns. 👍", ""])
    if a.pin:
        out = a.out or "pin.jpg"
        desc = fa_pin(a.pin, a.titlu_pin or a.titlu or "Relaxing Piano", out)
        iesire += [f"## Pinul pentru Pinterest: {out}", "", "Descrierea (cu cuvinte cheie):", "", "```", desc, "```", ""]
    if a.lectii:
        iesire += ["## Ce am învățat din cele 13 poze", ""] + [f"- **{l['poza']}** — {l['la_noi']}" for l in LECTII] + [""]
    if a.unelte:
        iesire += ["## Uneltele din poze → varianta noastră gratuită", "", "| În poză | La noi | Unde |", "|---|---|---|"] + \
                  [f"| {x} | {y} | `{z}` |" for x, y, z in UNELTE] + [""]
    if a.saptamanal or not iesire:
        iesire.append(raport_saptamanal(videos, shorts, date_canal))
    text = "\n".join(iesire)
    print(text)
    if a.out and not a.pin:
        Path(a.out).mkdir(parents=True, exist_ok=True)
        (Path(a.out) / "raport.md").write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
