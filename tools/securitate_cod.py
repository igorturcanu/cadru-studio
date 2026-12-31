#!/usr/bin/env python3
"""Paznicul codului: caută în depozit greșelile de securitate care se văd fără să rulezi nimic.

Ce verifică (fără internet, fără biblioteci):
  - CRITIC: chei, tokenuri și parole scăpate în cod (arată doar fișier:rând și tipul, niciodată valoarea);
  - MARE:   workflow-uri care lipesc text venit din afară (${{ inputs.x }}, ${{ github.event.* }},
            ${{ steps.*.outputs.* }}) direct într-un `run:` → oricine scrie acel text poate rula comenzi;
  - MEDIU:  scripturi încărcate prin http:// sau de pe site-uri necunoscute; workflow-uri fără `permissions:`;
  - MIC:    linkuri target="_blank" fără rel="noopener"; eval / new Function în JavaScript.

Pornire:  python3 tools/securitate_cod.py [dosar] [--raport raport.md] [--strict]
          --strict: cod de ieșire 1 dacă găsește ceva CRITIC sau MARE (pentru roboți).
"""
import argparse
import os
import re
import sys

SARIT = {".git", "node_modules", "vendor", "test-out", "__pycache__", "dist", "build", "muzica/samples"}
TEXT = re.compile(r"\.(js|mjs|cjs|ts|html?|css|py|sh|ya?ml|json|md|toml|env|txt)$", re.I)

CHEI = [
    ("cheie Google/Gemini", re.compile(r"AIza[0-9A-Za-z_\-]{35}")),
    ("token GitHub", re.compile(r"\b(ghp|gho|ghs|ghu)_[0-9A-Za-z]{36}\b|github_pat_[0-9A-Za-z_]{40,}")),
    ("cheie OpenAI/Anthropic", re.compile(r"\bsk-(ant-)?[A-Za-z0-9_\-]{24,}")),
    ("cheie AWS", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("cheie privată", re.compile(r"-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----")),
    ("token Slack", re.compile(r"\bxox[baprs]-[0-9A-Za-z\-]{10,}")),
]
# text venit din afară; numerele (issue.number, run_id) sunt sigure
DIN_AFARA = re.compile(r"\$\{\{\s*([^}]*\b(inputs\.|github\.event\.|steps\.[\w-]+\.outputs\.|github\.head_ref)[^}]*)\}\}")
SIGUR = re.compile(r"\.(number|id|run_id|run_number)\s*$|github\.event_name|github\.event\.(issue|pull_request|comment)\.user\.login")
SCRIPT_EXTERN = re.compile(r"<script[^>]+src=[\"'](https?:)?//([^/\"']+)", re.I)
GAZDE_CUNOSCUTE = {"cdn.jsdelivr.net", "unpkg.com", "www.youtube.com", "www.googletagmanager.com"}
BLANK = re.compile(r"<a\b[^>]*target=[\"']_blank[\"'][^>]*>", re.I)
EVAL = re.compile(r"(?<![\w.])(eval\s*\(|new\s+Function\s*\()")


def fisiere(radacina):
    for dosar, subdosare, nume in os.walk(radacina):
        rel = os.path.relpath(dosar, radacina).replace("\\", "/")
        subdosare[:] = [d for d in subdosare if d not in SARIT and f"{rel}/{d}".lstrip("./") not in SARIT]
        for n in nume:
            cale = os.path.join(dosar, n)
            if TEXT.search(n) and os.path.getsize(cale) < 2_000_000:
                yield os.path.relpath(cale, radacina).replace("\\", "/"), cale


def verifica_workflow(rel, linii):
    """Caută ${{ text din afară }} în blocurile run: (injecție de comenzi)."""
    gasite, in_run, indent_run = [], False, 0
    for i, l in enumerate(linii, 1):
        if not l.strip() or l.strip().startswith("#"):
            continue
        ind = len(l) - len(l.lstrip())
        m = re.match(r"\s*(-\s+)?run:\s*(.*)$", l)
        if m:
            in_run, indent_run = True, ind + (len(m.group(1)) if m.group(1) else 0)
            rest = m.group(2)
            if rest and rest not in ("|", ">", "|-", ">-"):
                gasite += [(i, x) for x in din_afara(rest)]
                in_run = False
            continue
        if in_run and ind <= indent_run:
            in_run = False
        if in_run:
            gasite += [(i, x) for x in din_afara(l)]
    rez = [("MARE", rel, i, f"`${{{{ {x} }}}}` lipit direct în `run:`: textul poate rula comenzi. Pune-l în `env:` și folosește \"$VARIABILA\".") for i, x in gasite]
    if not any(re.match(r"\s*permissions\s*:", l) for l in linii):
        rez.append(("MEDIU", rel, 1, "workflow fără `permissions:`: primește drepturile implicite, poate prea multe."))
    return rez


def din_afara(text):
    return [m.group(1).strip() for m in DIN_AFARA.finditer(text) if not SIGUR.search(m.group(1).strip())]


def verifica(radacina):
    rez = []
    for rel, cale in fisiere(radacina):
        try:
            t = open(cale, encoding="utf-8", errors="replace").read()
        except OSError:
            continue
        linii = t.split("\n")
        exemplu = rel.endswith((".example", ".md")) or "/teste/" in rel or rel.startswith("tools/test_")
        for i, l in enumerate(linii, 1):
            for tip, re_ in CHEI:
                if re_.search(l) and not exemplu:
                    rez.append(("CRITIC", rel, i, f"{tip} scăpată în cod (valoarea nu o arăt). Scoate-o, schimb-o la furnizor și pune-o în Secrets sau în Setări."))
            if rel.endswith((".html", ".htm")):
                for m in SCRIPT_EXTERN.finditer(l):
                    if m.group(1) == "http:":
                        rez.append(("MEDIU", rel, i, f"script încărcat prin http:// de la {m.group(2)}: oricine de pe rețea îl poate schimba."))
                    elif m.group(2) not in GAZDE_CUNOSCUTE:
                        rez.append(("MEDIU", rel, i, f"script de pe un site necunoscut ({m.group(2)}): pune-l local, ca three.js în vendor/."))
                for m in BLANK.finditer(l):
                    if "noopener" not in m.group(0) and "noreferrer" not in m.group(0):
                        rez.append(("MIC", rel, i, "link target=\"_blank\" fără rel=\"noopener\"."))
            if rel.endswith((".js", ".mjs")) and EVAL.search(l) and "teste/" not in rel:
                rez.append(("MIC", rel, i, "eval / new Function: rulează text ca și cod; verifică de unde vine textul."))
        if rel.startswith(".github/workflows/") and rel.endswith((".yml", ".yaml")):
            rez += verifica_workflow(rel, linii)
    ordine = {"CRITIC": 0, "MARE": 1, "MEDIU": 2, "MIC": 3}
    return sorted(rez, key=lambda x: (ordine[x[0]], x[1], x[2]))


def raport(rez):
    n = {g: sum(1 for x in rez if x[0] == g) for g in ("CRITIC", "MARE", "MEDIU", "MIC")}
    sus = "✅ Nimic CRITIC sau MARE." if not n["CRITIC"] and not n["MARE"] else "🛑 Sunt probleme CRITICE sau MARI: repară-le întâi."
    t = [f"## 🛡️ Paznicul codului\n\n{sus}  CRITIC {n['CRITIC']} · MARE {n['MARE']} · MEDIU {n['MEDIU']} · MIC {n['MIC']}\n"]
    for g in ("CRITIC", "MARE", "MEDIU"):
        lista = [x for x in rez if x[0] == g]
        if lista:
            t.append(f"\n### {g}\n" + "\n".join(f"- `{f}:{r}` {m}" for _, f, r, m in lista[:60]))
    mici = [x for x in rez if x[0] == "MIC"]
    if mici:
        t.append(f"\n<details><summary>MIC ({len(mici)})</summary>\n\n" + "\n".join(f"- `{f}:{r}` {m}" for _, f, r, m in mici[:150]) + "\n</details>")
    return "\n".join(t) + "\n"


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("dosar", nargs="?", default=".")
    a.add_argument("--raport")
    a.add_argument("--strict", action="store_true")
    o = a.parse_args()
    rez = verifica(o.dosar)
    text = raport(rez)
    if o.raport:
        open(o.raport, "w", encoding="utf-8").write(text)
    print(text)
    if o.strict and any(x[0] in ("CRITIC", "MARE") for x in rez):
        sys.exit(1)


if __name__ == "__main__":
    main()
