#!/usr/bin/env python3
"""
fabrica_livrare.py - după tools/fabrica.py: pune clipul într-un GitHub Release (link de descărcare
care nu expiră), îl adaugă în videos.json (apare pe site, în panou și la Kitty) și scrie mesajul pentru Igor.

  python3 tools/fabrica_livrare.py iesire        (în GitHub Actions, cu GH_TOKEN)
"""
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MAX_RELEASE = 1_990_000_000          # un fișier din GitHub Releases trebuie să aibă sub 2 GiB


def urca_gofile(f, incercari=3):
    """Clipul 4K de 3 ore (~5–11 GB) nu încape în Releases: îl urcăm pe gofile.io (gratuit, Igor a aprobat).
    Linkul ține cât timp fișierul e descărcat din când în când (se șterge după ~10 zile fără descărcări)."""
    for i in range(incercari):
        r = subprocess.run(["curl", "-sS", "--retry", "3", "-F", f"file=@{f}", "https://upload.gofile.io/uploadfile"],
                           capture_output=True, text=True)
        try:
            d = json.loads(r.stdout)
            if d.get("status") == "ok" and d["data"].get("downloadPage"):
                return d["data"]["downloadPage"]
        except Exception:
            pass
        print(f"gofile, încercarea {i + 1}: {r.stdout[:300]} {r.stderr[:300]}", flush=True)
    return None


def parti_redabile(f, durata_s):
    """Rezervă când gofile nu merge: bucăți MP4 redabile, fiecare sub 2 GiB, tăiate fără re-encodare."""
    marime = f.stat().st_size
    bucata_s = max(300, int(durata_s * MAX_RELEASE * 0.9 / marime))
    model = f.with_name(f.stem + "-partea-%02d.mp4")
    run("ffmpeg", "-y", "-v", "error", "-i", str(f), "-map", "0", "-c", "copy", "-f", "segment",
        "-segment_time", str(bucata_s), "-reset_timestamps", "1", str(model))
    return sorted(f.parent.glob(f.stem + "-partea-*.mp4"))


def run(*cmd):
    print("+", " ".join(cmd)[:200], flush=True)
    subprocess.run(cmd, check=True, cwd=REPO)


def gb(n):
    return f"{n / 1e9:.1f}".replace(".", ",") + " GB"


def commit(acum, fisiere, mesaj):
    run("git", "config", "user.name", "Fabrica")
    run("git", "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    run("git", "add", *fisiere)
    run("git", "commit", "-m", mesaj)
    for _ in range(3):                      # dacă între timp s-a schimbat ceva pe main
        try:
            run("git", "pull", "--rebase", "-q")
            run("git", "push")
            break
        except subprocess.CalledProcessError:
            subprocess.run(["git", "rebase", "--abort"], cwd=REPO)   # ieșim curat din rebase și mai încercăm
            continue


def istoric(r, tag, acum):
    ist_f = REPO / "fabrica" / "istoric.json"
    ist_f.parent.mkdir(exist_ok=True)
    ist = json.loads(ist_f.read_text()) if ist_f.exists() else []
    ist.append({"tema": r["tema"], "titlu": r["titlu"], "tag": tag, "data": acum.isoformat(timespec="seconds"), "ok": bool(r.get("ok")),
                "format": r.get("format", "lung"), "program_zi": r.get("program_zi")})
    ist_f.write_text(json.dumps(ist, ensure_ascii=False, indent=1) + "\n")
    return str(ist_f.relative_to(REPO))


def folosite(r, tag):
    """Pozele și clipurile din acest video intră în fabrica/media-folosite.json: agentul Fotograf nu le mai alege."""
    if not r.get("media"):
        return []
    sys.path.insert(0, str(REPO / "tools"))
    import fotograf
    fotograf.marcheaza_folosite(r["media"], tag)
    return [str(fotograf.FOLOSITE.relative_to(REPO))]


def livreaza_short(out, r, repo, acum):
    """Shortul zilei: Release cu fișierul de 58 s și textele, plus o intrare în shorts.json (pentru panou și Kitty)."""
    slug = re.sub(r"[^a-z0-9-]+", "-", str(r.get("slug", "short")).lower()).strip("-")[:40] or "short"
    zi = r.get("program_zi") or f"{acum:%Y-%m-%d}"
    tag = f"short-{zi}-{acum:%H%M}-{slug}"
    nume = {"short.mp4": f"{slug}-short.mp4", "miniatura.jpg": "miniatura.jpg", "poze.jpg": "poze.jpg",
            "texte.txt": "texte.txt", "raport.md": "raport.md"}
    for vechi, nou in nume.items():
        if vechi != nou:
            (out / vechi).rename(out / nou)
    url = lambda f: f"https://github.com/{repo}/releases/download/{tag}/{f}"
    verif = "\n".join(("✅ " if v["ok"] else "❌ ") + f"{v['nume']} — {v['detalii']}" for v in r["verificari"])
    zi_txt = f"Ziua {r.get('program_nr')} din program ({zi})" if r.get("program_zi") else f"Short făcut pe {zi}"
    (out / "note.md").write_text(f"**{r['titlu']}**\n\n{zi_txt} · Tema: {r['tema']}\n\n{verif}\n\n"
                                 "Îți place? Descarcă Shortul și urcă-l pe YouTube (textele sunt în texte.txt).")
    run("gh", "release", "create", tag, "--title", ("Short · " + r["titlu"])[:120], "--notes-file", str(out / "note.md"),
        *[str(out / f) for f in nume.values()])
    sf = REPO / "shorts.json"
    lista = json.loads(sf.read_text()) if sf.exists() else []
    lista.insert(0, {"id": tag, "zi": zi, "nr": r.get("program_nr"), "title": r["titlu"], "tema": r["tema"],
                     "duration": int(r["durata"]), "download": url(nume["short.mp4"]), "thumb": url("miniatura.jpg"),
                     "texte": url("texte.txt"), "raport": url("raport.md"), "ok": bool(r.get("ok")), "youtube": None})
    sf.write_text(json.dumps(lista, ensure_ascii=False, indent=2) + "\n")
    commit(acum, ["shorts.json", istoric(r, tag, acum)] + folosite(r, tag), f"Fabrica: Short {zi} · {r['titlu'][:50]}")
    mesaj = (f"🎬 **Shortul zilei e gata: {r['titlu']}**\n\n{zi_txt}\n\n{verif}\n\n"
             f"- ⬇️ Shortul (58 s, vertical): {url(nume['short.mp4'])}\n"
             f"- 📝 Titlu, descriere, etichete și comentariul fixat: {url('texte.txt')}\n"
             f"- 🖼️ Miniatura (gata făcută): {url('miniatura.jpg')}\n"
             f"- 🖼️ Pozele: {url('poze.jpg')}\n- 📋 Raport: {url('raport.md')}\n\n"
             "Îl verifici, apoi îl urci pe YouTube și lipești textele.")
    (out / "mesaj.md").write_text(mesaj)
    (out / "livrare.env").write_text(f"tag={tag}\ndownload={url(nume['short.mp4'])}\n")
    print(mesaj)


def main():
    out = Path(sys.argv[1]).resolve()
    r = json.loads((out / "rezultat.json").read_text())
    if r.get("format") == "short":
        return livreaza_short(out, r, os.environ.get("GITHUB_REPOSITORY", "igorturcanu/cadru-studio"), datetime.now(timezone.utc))
    repo = os.environ.get("GITHUB_REPOSITORY", "igorturcanu/cadru-studio")
    acum = datetime.now(timezone.utc)
    slug = re.sub(r"[^a-z0-9-]+", "-", str(r.get("slug", "clip")).lower()).strip("-")[:40] or "clip"
    tag = f"clip-{acum:%Y-%m-%d-%H%M}-{slug}"
    nume = {"video.mp4": f"{slug}-3-ore.mp4", "previzualizare.mp4": "previzualizare.mp4", "poze.jpg": "poze.jpg",
            "miniatura.jpg": "miniatura.jpg", "texte.txt": "texte.txt", "raport.md": "raport.md"}
    if (out / "ascultare.mp4").exists():          # versiunea pentru telefon/tabletă (1080p, 9 min din clip)
        nume["ascultare.mp4"] = "ascultare.mp4"
    for vechi, nou in nume.items():
        if vechi != nou:
            (out / vechi).rename(out / nou)
    url = lambda f: f"https://github.com/{repo}/releases/download/{tag}/{f}"
    verif = "\n".join(("✅ " if v["ok"] else "❌ ") + f"{v['nume']} — {v['detalii']}" for v in r["verificari"])
    note = (f"**{r['titlu']}**\n\nTema: {r['tema']}\n\n{verif}\n\n"
            "Îți place? Descarcă fișierul de 3 ore și urcă-l pe YouTube (textele sunt în texte.txt). "
            "Nu-ți place? Din panou apasă „Refă” și scrie ce să schimbe.")
    video = out / nume["video.mp4"]
    fisiere = [str(out / f) for f in nume.values()]
    descarcare, parti, unde = url(nume["video.mp4"]), [], "GitHub"
    if video.stat().st_size > MAX_RELEASE:
        fisiere.remove(str(video))
        legatura = urca_gofile(video)
        # gofile mută fișierele în „cold storage” (cere abonament) după câteva zile: punem mereu și o copie
        # pe GitHub, în bucăți redabile sub 2 GiB, ca clipul să nu se piardă niciodată (Claude le poate lipi la loc).
        loc = shutil.disk_usage(video.parent).free
        if not legatura or loc > video.stat().st_size * 1.15:
            parti = parti_redabile(video, r["durata"])
            fisiere += [str(x) for x in parti]
        else:
            print(f"Nu e loc pe disc pentru copia de rezervă ({gb(loc)} liber).", flush=True)
        if legatura and parti:
            descarcare, unde = legatura, "gofile"
            note += (f"\n\n⬇️ Clipul întreg ({gb(video.stat().st_size)}) e pe gofile: {legatura}"
                     f"\n\n🛟 Copie de rezervă aici, în {len(parti)} bucăți (dacă gofile cere abonament).")
        elif legatura:
            descarcare, unde = legatura, "gofile"
            note += f"\n\n⬇️ Clipul întreg ({gb(video.stat().st_size)}) e pe gofile: {legatura}"
        else:
            descarcare, unde = url(parti[0].name), "GitHub (pe bucăți)"
            note += ("\n\n⚠️ gofile nu a mers: clipul e pus aici în " + str(len(parti)) +
                     " bucăți redabile. Spune-i lui Claude să le lipească sau să-l urce din nou.")
        (out / "note.md").write_text(note)
    run("gh", "release", "create", tag, "--title", r["titlu"][:120], "--notes-file", str(out / "note.md"), *fisiere)

    thumb = f"media/fab-{acum:%Y%m%d%H%M}-{slug}.jpg"
    shutil.copy(out / "miniatura.jpg", REPO / thumb)
    vf = REPO / "videos.json"
    vids = json.loads(vf.read_text())
    sunet = {"water": "apă liniștită", "rain": "ploaie blândă", "wind": "vânt ușor"}.get(r.get("sunet"), "fără sunet de natură")
    intrare = {
        "id": f"fab-{acum:%Y-%m-%d-%H%M}-{slug}",
        "title": r["titlu"],
        "date": f"{acum:%Y-%m-%d}",
        "duration": int(r["durata"]),
        "size": gb(int(r["marime"])),
        "thumb": thumb,
        "preview": url("previzualizare.mp4"),
        "listen": url("ascultare.mp4") if "ascultare.mp4" in nume else None,
        "download": descarcare,
        # când clipul e pe gofile, copia pe bucăți din Release rămâne: robotul de linkuri o verifică în locul lui gofile
        "rezerva": f"https://github.com/{repo}/releases/tag/{tag}" if parti and "gofile" in unde else None,
        "short": None,
        "youtube": None,
        "seen": (r.get("se_vede") or r["tema"]) + f" {r['poze']} poze, treceri lente variate, butoanele canalului la început, mijloc și final.",
        "heard": f"Pian original ({r['piese']} piese noi), {sunet} la 12 dB sub pian.",
        "resolution": r.get("rezolutie", "1080p"),
        "credits": {"photos": r.get("credite", []),
                    "music": "Muzică: pian original generat cu Google Lyria (AI) pentru canalul Sounds and Dreamscapes."},
        "note": "Făcut de Fabrica automată. Raport: " + url("raport.md") + " · Texte: " + url("texte.txt"),
        "stare": "de_aprobat",   # pagina „De aprobat” din Cadru Studio: Aprob / Refă
        "fabrica": {"tag": tag, "ok": bool(r.get("ok")), "raport": url("raport.md"), "texte": url("texte.txt"),
                    "poze": url("poze.jpg"), "miniatura": url("miniatura.jpg"), "tema": r["tema"], "program_zi": r.get("program_zi"),
                    "rezerva": [url(x.name) for x in parti]},
    }
    vids.insert(0, intrare)
    vf.write_text(json.dumps(vids, ensure_ascii=False, indent=2) + "\n")
    commit(acum, ["videos.json", thumb, istoric(r, tag, acum)] + folosite(r, tag), f"Fabrica: {r['titlu'][:60]}")

    refa = f"https://github.com/{repo}/issues/new?" + urllib.parse.urlencode({
        "title": f"Refă: {r['tema']}", "body": f"Tema: {r['tema']}\nCe să schimbe: "})
    aprob = f"https://github.com/{repo}/issues/new?" + urllib.parse.urlencode({
        "title": f"Aprob: {tag}", "body": "Am văzut previzualizarea și raportul. E bun de urcat."})
    mesaj = (f"🎬 **Gata: {r['titlu']}**\n\n{verif}\n\n"
             f"👉 Îl aprobi din Cadru Studio › Videoclipuri › De aprobat, sau de aici: [✅ Aprob]({aprob}) · [↻ Refă]({refa})\n\n"
             f"- ▶ Previzualizare (2 min): {url('previzualizare.mp4')}\n"
             + (f"- 📱 Pentru telefon (9 min din clip, 1080p, se deschide peste tot): {url('ascultare.mp4')}\n" if "ascultare.mp4" in nume else "") +
             f"- 🖼️ Miniatura pentru YouTube (gata făcută): {url('miniatura.jpg')}\n"
             f"- 🖼️ Toate pozele: {url('poze.jpg')}\n"
             f"- 📋 Raport (muzică, treceri, verificări): {url('raport.md')}\n"
             f"- 📝 Texte pentru YouTube: {url('texte.txt')}\n"
             f"- ⬇️ Clipul de 3 ore, {str(r.get('rezolutie', '1080p')).upper()} ({gb(int(r['marime']))}, pe {unde}): {descarcare}\n"
             + (f"  (copie de rezervă în {len(parti)} bucăți: " + ", ".join(url(x.name) for x in parti) + ")\n" if parti else "") + "\n"
             f"Îți place → descarcă și urcă-l. Nu-ți place → [Refă]({refa}) și scrie ce să schimbe.")
    (out / "mesaj.md").write_text(mesaj)
    (out / "livrare.env").write_text(f"tag={tag}\ndownload={descarcare}\n")
    print(mesaj)


if __name__ == "__main__":
    main()
