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


def run(*cmd):
    print("+", " ".join(cmd)[:200], flush=True)
    subprocess.run(cmd, check=True, cwd=REPO)


def gb(n):
    return f"{n / 1e9:.1f}".replace(".", ",") + " GB"


def main():
    out = Path(sys.argv[1]).resolve()
    r = json.loads((out / "rezultat.json").read_text())
    repo = os.environ.get("GITHUB_REPOSITORY", "igorturcanu/cadru-studio")
    acum = datetime.now(timezone.utc)
    slug = re.sub(r"[^a-z0-9-]+", "-", str(r.get("slug", "clip")).lower()).strip("-")[:40] or "clip"
    tag = f"clip-{acum:%Y-%m-%d-%H%M}-{slug}"
    nume = {"video.mp4": f"{slug}-3-ore.mp4", "previzualizare.mp4": "previzualizare.mp4", "poze.jpg": "poze.jpg",
            "miniatura.jpg": "miniatura.jpg", "texte.txt": "texte.txt", "raport.md": "raport.md"}
    for vechi, nou in nume.items():
        if vechi != nou:
            (out / vechi).rename(out / nou)
    url = lambda f: f"https://github.com/{repo}/releases/download/{tag}/{f}"
    verif = "\n".join(("✅ " if v["ok"] else "❌ ") + f"{v['nume']} — {v['detalii']}" for v in r["verificari"])
    note = (f"**{r['titlu']}**\n\nTema: {r['tema']}\n\n{verif}\n\n"
            "Îți place? Descarcă fișierul de 3 ore și urcă-l pe YouTube (textele sunt în texte.txt). "
            "Nu-ți place? Din panou apasă „Refă” și scrie ce să schimbe.")
    (out / "note.md").write_text(note)
    run("gh", "release", "create", tag, "--title", r["titlu"][:120], "--notes-file", str(out / "note.md"),
        *[str(out / f) for f in nume.values()])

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
        "download": url(nume["video.mp4"]),
        "short": None,
        "youtube": None,
        "seen": (r.get("se_vede") or r["tema"]) + f" {r['poze']} poze, treceri lente variate, butoanele canalului la început, mijloc și final.",
        "heard": f"Pian original ({r['piese']} piese Lyria noi), {sunet} la 12 dB sub pian.",
        "credits": {"photos": r.get("credite", []),
                    "music": "Muzică: pian original generat cu Google Lyria (AI) pentru canalul Sounds and Dreamscapes."},
        "note": "Făcut de Fabrica automată. Raport: " + url("raport.md") + " · Texte: " + url("texte.txt"),
        "fabrica": {"tag": tag, "ok": bool(r.get("ok")), "raport": url("raport.md"), "texte": url("texte.txt"),
                    "poze": url("poze.jpg"), "tema": r["tema"]},
    }
    vids.insert(0, intrare)
    vf.write_text(json.dumps(vids, ensure_ascii=False, indent=2) + "\n")
    ist_f = REPO / "fabrica" / "istoric.json"
    ist_f.parent.mkdir(exist_ok=True)
    ist = json.loads(ist_f.read_text()) if ist_f.exists() else []
    ist.append({"tema": r["tema"], "titlu": r["titlu"], "tag": tag, "data": acum.isoformat(timespec="seconds"), "ok": bool(r.get("ok"))})
    ist_f.write_text(json.dumps(ist, ensure_ascii=False, indent=1) + "\n")

    run("git", "config", "user.name", "Fabrica")
    run("git", "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    run("git", "add", "videos.json", thumb, str(ist_f.relative_to(REPO)))
    run("git", "commit", "-m", f"Fabrica: {r['titlu'][:60]}")
    for _ in range(3):                      # dacă între timp s-a schimbat ceva pe main
        try:
            run("git", "pull", "--rebase", "-q")
            run("git", "push")
            break
        except subprocess.CalledProcessError:
            continue

    refa = f"https://github.com/{repo}/issues/new?" + urllib.parse.urlencode({
        "title": f"Refă: {r['tema']}", "body": f"Tema: {r['tema']}\nCe să schimbe: "})
    mesaj = (f"🎬 **Gata: {r['titlu']}**\n\n{verif}\n\n"
             f"- ▶ Previzualizare (2 min): {url('previzualizare.mp4')}\n"
             f"- 🖼️ Toate pozele: {url('poze.jpg')}\n"
             f"- 📋 Raport (muzică, treceri, verificări): {url('raport.md')}\n"
             f"- 📝 Texte pentru YouTube: {url('texte.txt')}\n"
             f"- ⬇️ Clipul de 3 ore ({gb(int(r['marime']))}): {url(nume['video.mp4'])}\n\n"
             f"Îți place → descarcă și urcă-l. Nu-ți place → [Refă]({refa}) și scrie ce să schimbe.")
    (out / "mesaj.md").write_text(mesaj)
    (out / "livrare.env").write_text(f"tag={tag}\ndownload={url(nume['video.mp4'])}\n")
    print(mesaj)


if __name__ == "__main__":
    main()
