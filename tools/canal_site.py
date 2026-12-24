#!/usr/bin/env python3
"""Robotul site-ului canalului „Sounds and Dreamscapes" (pagina canal/).

Ce face, o dată pe săptămână (workflow-ul .github/workflows/canal-site.yml):
  1. Ia lista videoclipurilor publice din fluxul RSS al canalului (gratuit, fără cheie).
  2. Dacă există cheia YT_API_KEY (secret GitHub, gratuită din Google Cloud), ia și:
       - numărul de abonați;
       - comentariile REALE ale ascultătorilor și le păstrează doar pe cele frumoase
         (fără linkuri, fără reclame „subscribe to me", fără critici, nu ale canalului).
     Textul comentariului nu se schimbă niciodată; se păstrează autorul și linkul spre comentariu.
  3. Scrie canal/date.json, pe care îl citește pagina.

Nimic nu se inventează: fără cheie, secțiunea de comentarii rămâne cum era.
Un comentariu nedorit se ascunde punând id-ul lui pe un rând în canal/ascunse.txt.

Rulare locală:  python3 tools/canal_site.py            (live)
                python3 tools/canal_site.py --test     (verifică filtrele, fără rețea)
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

CANAL_ID = "UCe9dhMa0X-THraPFeVQm1lQ"
RADACINA = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = os.path.join(RADACINA, "canal", "date.json")
ASCUNSE = os.path.join(RADACINA, "canal", "ascunse.txt")
RSS = f"https://www.youtube.com/feeds/videos.xml?channel_id={CANAL_ID}"
API = "https://www.googleapis.com/youtube/v3/"
MAX_COMENTARII = 30

# Regula lui Igor: fără material de sărbători pe canal/site.
SARBATORI = re.compile(r"christmas|xmas|winter wonderland|santa|🎄|crăciun|craciun|ajun", re.I)
# Doar videoclipurile care țin de tema canalului.
TEMA = re.compile(r"relax|sleep|calm|piano|ambient|meditat|nature|peace|rain|water|ocean|"
                  r"forest|stress|study|focus|dream|serene|lake|waterfall|muzic", re.I)

POZITIVE = re.compile(
    r"\b(love|lovely|beautiful|relax\w*|sleep\w*|calm\w*|peace\w*|thank\w*|amazing|wonderful|"
    r"great|perfect|helped|helps|soothing|gorgeous|magic\w*|bless\w*|heal\w*|"
    r"frumo\w*|minunat\w*|mulțum\w*|multum\w*|superb\w*|liniști\w*|linisti\w*|"
    r"hermos\w*|gracias|precios\w*|schön|schon|danke|merci|magnifique|bellissim\w*|grazie)\b",
    re.I)
NEGATIVE = re.compile(
    r"\b(lag(gy|ging|s)?|bad|hate|boring|annoy\w*|worst|ads|reclam\w*|urât|urat|prost\w*|"
    r"stutter\w*|glitch\w*|loud|noise|fake|scam)\b", re.I)
RECLAMA = re.compile(r"https?://|www\.|\.com\b|subscrib\w* (to )?(me|my)|sub4sub|my channel|"
                     r"check (out )?my|thanks for (the )?subscri|canalul meu|abonează-te la mine", re.I)


def e_comentariu_bun(text, autor_id=""):
    """Păstrează doar comentariile reale, frumoase, fără reclame."""
    t = (text or "").strip()
    if autor_id == CANAL_ID:
        return False
    if not 12 <= len(t) <= 280:
        return False
    if RECLAMA.search(t) or NEGATIVE.search(t):
        return False
    return bool(POZITIVE.search(t))


def e_video_potrivit(titlu):
    return bool(TEMA.search(titlu or "")) and not SARBATORI.search(titlu or "")


def descarca(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "canal-site-robot/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        if r.status != 200:
            raise RuntimeError(f"HTTP {r.status} la {url.split('?')[0]}")
        return r.read()


def videoclipuri_din_rss(xml_bytes):
    ns = {"a": "http://www.w3.org/2005/Atom",
          "yt": "http://www.youtube.com/xml/schemas/2015",
          "media": "http://search.yahoo.com/mrss/"}
    rad = ET.fromstring(xml_bytes)
    lista = []
    for e in rad.findall("a:entry", ns):
        vid = e.findtext("yt:videoId", default="", namespaces=ns)
        titlu = e.findtext("a:title", default="", namespaces=ns)
        data = e.findtext("a:published", default="", namespaces=ns)[:10]
        stat = e.find("media:group/media:community/media:statistics", ns)
        vizionari = int(stat.get("views", "0")) if stat is not None else 0
        if vid and e_video_potrivit(titlu):
            lista.append({"id": vid, "titlu": titlu, "data": data, "vizionari": vizionari})
    return lista


def api(cale, **param):
    param["key"] = os.environ["YT_API_KEY"]
    return json.loads(descarca(API + cale + "?" + urllib.parse.urlencode(param)))


def comentarii_pentru(video, ascunse):
    try:
        r = api("commentThreads", part="snippet", videoId=video["id"], maxResults=50,
                order="relevance", textFormat="plainText")
    except Exception as ex:  # comentarii oprite la un video: nu oprim tot robotul
        print(f"  ! comentarii {video['id']}: {ex}")
        return []
    bune = []
    for it in r.get("items", []):
        s = it["snippet"]["topLevelComment"]["snippet"]
        cid = it["snippet"]["topLevelComment"]["id"]
        autor_id = (s.get("authorChannelId") or {}).get("value", "")
        if cid in ascunse or not e_comentariu_bun(s.get("textOriginal") or s.get("textDisplay", ""), autor_id):
            continue
        bune.append({"id": cid, "text": (s.get("textOriginal") or s.get("textDisplay", "")).strip(),
                     "autor": s.get("authorDisplayName", ""),
                     "data": s.get("publishedAt", "")[:10],
                     "video": video["id"], "video_titlu": video["titlu"],
                     "link": f"https://www.youtube.com/watch?v={video['id']}&lc={cid}"})
    return bune


def citeste_ascunse():
    if not os.path.exists(ASCUNSE):
        return set()
    with open(ASCUNSE, encoding="utf-8") as f:
        return {l.strip() for l in f if l.strip() and not l.startswith("#")}


def main():
    with open(DATE, encoding="utf-8") as f:
        date = json.load(f)
    ascunse = citeste_ascunse()

    try:
        noi = videoclipuri_din_rss(descarca(RSS))
    except Exception as ex:
        print(f"Nu am putut citi lista de videoclipuri: {ex}. Păstrez datele vechi.")
        return 1
    vechi = {v["id"]: v for v in date.get("videoclipuri", [])}
    for v in noi:
        vechi[v["id"]] = {**vechi.get(v["id"], {}), **v}
    date["videoclipuri"] = sorted((v for v in vechi.values() if e_video_potrivit(v["titlu"])),
                                  key=lambda v: v.get("data", ""), reverse=True)
    print(f"Videoclipuri: {len(date['videoclipuri'])} ({len(noi)} din RSS)")

    if os.environ.get("YT_API_KEY"):
        try:
            st = api("channels", part="statistics", id=CANAL_ID)["items"][0]["statistics"]
            date["abonati"] = int(st.get("subscriberCount", date.get("abonati", 0)))
        except Exception as ex:
            print(f"  ! abonați: {ex}")
        toate = {c["id"]: c for c in date.get("comentarii", []) if c["id"] not in ascunse}
        for v in date["videoclipuri"][:25]:
            for c in comentarii_pentru(v, ascunse):
                toate[c["id"]] = c
        date["comentarii"] = sorted(toate.values(), key=lambda c: c["data"], reverse=True)[:MAX_COMENTARII]
        print(f"Comentarii frumoase păstrate: {len(date['comentarii'])}")
    else:
        date["comentarii"] = [c for c in date.get("comentarii", []) if c["id"] not in ascunse]
        print("Fără YT_API_KEY: comentariile și abonații rămân cum erau.")

    date["actualizat"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with open(DATE, "w", encoding="utf-8") as f:
        json.dump(date, f, ensure_ascii=False, indent=1)
        f.write("\n")
    return 0


def test():
    bune = ["This music helped me sleep so well, thank you 💙",
            "Muzica asta e minunată, mulțumesc!",
            "Beautiful and calming, listening from Brazil"]
    rele = [("Thanks For Subscribe!", ""), ("Uhhmm why are the pictures laggy", ""),
            ("Beautiful! check my channel www.x.com", ""), ("nice", ""),
            ("Thank you for listening! please subscribe", CANAL_ID)]
    for t in bune:
        assert e_comentariu_bun(t), t
    for t, a in rele:
        assert not e_comentariu_bun(t, a), t
    assert e_comentariu_bun("The lagoon looks so calm and beautiful")
    assert not e_video_potrivit("Winter Wonderland 🎄 Relaxing Christmas Piano Music")
    assert e_video_potrivit("Autumn Forest Stream & Soft Piano • 3 Hours 4K")
    rss = b"""<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns:media="http://search.yahoo.com/mrss/"><entry><yt:videoId>abc</yt:videoId>
      <title>Calm Piano for Sleep</title><published>2026-12-20T10:00:00+00:00</published>
      <media:group><media:community><media:statistics views="42"/></media:community></media:group>
      </entry><entry><yt:videoId>xmas</yt:videoId><title>Christmas Piano</title>
      <published>2026-12-21T10:00:00+00:00</published></entry></feed>"""
    v = videoclipuri_din_rss(rss)
    assert v == [{"id": "abc", "titlu": "Calm Piano for Sleep", "data": "2026-12-20", "vizionari": 42}], v
    print("Toate testele filtrelor au trecut.")
    return 0


if __name__ == "__main__":
    sys.exit(test() if "--test" in sys.argv else main())
