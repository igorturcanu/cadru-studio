#!/usr/bin/env python3
"""Teste pentru Paznicul codului (tools/securitate_cod.py), fără internet."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))
import securitate_cod as s  # noqa: E402

d = tempfile.mkdtemp()
os.makedirs(f"{d}/.github/workflows")
cheie = "AI" + "za" + "B" * 35  # construită pe bucăți, ca să nu fie o cheie în fișier
open(f"{d}/app.js", "w").write(f"const k = '{cheie}';\neval(x);\n")
open(f"{d}/index.html", "w").write('<script src="http://rau.example/x.js"></script>\n<a href="https://x" target="_blank">x</a>\n<a href="https://y" target="_blank" rel="noopener">y</a>\n')
open(f"{d}/.github/workflows/w.yml", "w").write("""name: w
on: workflow_dispatch
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - name: rau
        run: |
          echo "${{ inputs.tema }}"
          echo "${{ github.event.issue.number }}"
      - run: git commit -m "${{ steps.c.outputs.tema }}"
      - name: bun
        env:
          T: ${{ inputs.tema }}
        run: echo "$T"
""")
rez = s.verifica(d)
gr = [(g, f, r) for g, f, r, _ in rez]
assert ("CRITIC", "app.js", 1) in gr, gr
assert not any(f == "app.js" and cheie[:10] in m for _, f, _, m in rez), "valoarea cheii apare în raport"
assert ("MARE", ".github/workflows/w.yml", 9) in gr, gr
assert ("MARE", ".github/workflows/w.yml", 11) in gr, gr
assert not any(g == "MARE" and r in (10, 14, 15) for g, f, r in gr), "numărul de issue sau env: marcate greșit"
assert ("MEDIU", ".github/workflows/w.yml", 1) in gr, "lipsa permissions nu e văzută"
assert ("MEDIU", "index.html", 1) in gr and ("MIC", "index.html", 2) in gr and ("MIC", "index.html", 3) not in gr, gr
assert ("MIC", "app.js", 2) in gr, gr
t = s.raport(rez)
assert "🛑" in t and "CRITIC 1" in t and cheie not in t
assert "✅" in s.raport([])
print("Paznicul codului: toate testele trec")

# ---- Paznicul web (raport_zap) ----
import json  # noqa: E402
import raport_zap as z  # noqa: E402
f = os.path.join(d, "zap.json")
json.dump({"site": [{"@name": "https://igorturcanu.github.io/x/", "alerts": [
    {"pluginid": "10038", "alert": "CSP Header Not Set", "riskcode": "2", "count": "3"},
    {"pluginid": "99999", "alert": "Ceva nou", "riskcode": "1", "count": "1"},
    {"pluginid": "10109", "alert": "Modern Web Application", "riskcode": "0", "count": "1"}]}]}, open(f, "w"))
open(f[:-5] + ".url", "w").write("https://igorturcanu.github.io/x/mester/")
t, mari = z.raport(z.citeste([f, os.path.join(d, "lipsa.json")]))
assert "https://igorturcanu.github.io/x/mester/" in t, t
assert "Lipsește regula CSP" in t and "Ceva nou" in t and "Modern" not in t and mari == 0, t
assert "nu pot citi raportul ZAP" in t, t
print("Paznicul web: toate testele trec")
g = os.path.join(d, "zap2.json")
json.dump({"site": [{"@name": "https://igorturcanu.github.io", "alerts": [{"pluginid": "10038", "riskcode": "2", "count": "2"}, {"pluginid": "10116", "riskcode": "1", "count": "1"}]},
                    {"@name": "https://fonts.example", "alerts": [{"pluginid": "10038", "riskcode": "2", "count": "3"}]}]}, open(g, "w"))
t2, _ = z.raport(z.citeste([g]))
assert t2.count("Lipsește regula CSP") == 1 and "(5 locuri)" in t2 and "Out of Date" not in t2 and "MEDIU 1" in t2, t2
json.dump({"site": [{"@name": "a", "alerts": [{"pluginid": "1", "riskcode": "x", "count": "x"}]}, {"@name": "b", "alerts": [{"pluginid": "1", "riskcode": "2", "count": None}]}]}, open(g, "w"))
z.raport(z.citeste([g]))  # valori ciudate nu opresc raportul
print("Paznicul web: rapoartele se unesc corect")
