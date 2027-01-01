#!/usr/bin/env python3
"""Paznicul web: transformă rapoartele OWASP ZAP (zap-baseline.py -J) într-o dare de seamă simplă, în română.

Pornire:  python3 tools/raport_zap.py zap/*.json --raport raport-web.md
ZAP rulează pe GitHub Actions (vezi .github/workflows/securitate.yml), în modul pasiv: citește paginile
ca un vizitator și se uită la anteturi, cookie-uri și scripturi; nu atacă site-ul.
"""
import argparse
import html
import os
import json
import sys

IGNORA = {"10116"}  # „ZAP is Out of Date”: ține de imaginea fixată, nu de site
def _n(v, implicit=1):
    """Un număr din raportul ZAP; o valoare ciudată nu oprește raportul."""
    try:
        return int(v)
    except (TypeError, ValueError):
        return implicit


RISC = {"3": "🔴 MARE", "2": "🟠 MEDIU", "1": "🟡 MIC", "0": "ℹ️ informativ"}
# explicații în română pentru ce găsește ZAP cel mai des la site-urile statice (GitHub Pages)
PE_ROMANESTE = {
    "10038": ("Lipsește regula CSP (ce scripturi au voie să ruleze)", "GitHub Pages nu lasă anteturi proprii, dar poți pune în <head> un <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; ...\">."),
    "10055": ("Regula CSP e prea largă", "Scoate 'unsafe-inline' / * unde se poate."),
    "10020": ("Pagina poate fi pusă în ramă pe alt site (clickjacking)", "Pe GitHub Pages nu se poate antetul X-Frame-Options; în CSP pune frame-ancestors (merge doar ca antet) sau un mic script care iese din ramă."),
    "10021": ("Lipsește X-Content-Type-Options", "Ține de serverul GitHub Pages; nu se poate schimba de aici. Risc mic pentru un site static."),
    "10035": ("Lipsește HSTS (forțarea HTTPS)", "GitHub Pages: bifează „Enforce HTTPS” în Settings → Pages. Pentru domeniul propriu, la furnizorul de domeniu."),
    "10063": ("Lipsește Permissions-Policy (camera, microfon, locație)", "Ține de server; pe GitHub Pages nu se poate. Risc mic."),
    "10098": ("Site-ul se lasă citit de pe orice alt site (CORS *)", "Normal pentru GitHub Pages; nu pune date secrete în fișierele site-ului."),
    "10017": ("Scripturi încărcate de pe alt site", "Pune scripturile local (ca three.js în vendor/) sau adaugă integrity=\"sha384-…\"."),
    "90003": ("Script extern fără verificare (SRI)", "Adaugă integrity=\"sha384-…\" crossorigin=\"anonymous\" la scripturile de pe alte site-uri."),
    "10027": ("Comentarii suspecte în cod (ex. TODO, parolă, admin)", "Verifică să nu fie informații interne în comentariile din pagină."),
    "10096": ("Date/ore în cod", "De obicei alarmă falsă."),
    "10109": ("Aplicație web modernă (JavaScript)", "Doar informativ."),
    "10049": ("Pagini păstrate în cache", "Informativ; ține de GitHub Pages."),
    "10015": ("Setări de cache incomplete", "Ține de server; risc mic pentru paginile publice."),
    "10036": ("Serverul își spune versiunea", "Ține de GitHub; nu se poate schimba."),
    "10037": ("Serverul spune ce tehnologie folosește (X-Powered-By)", "Ține de server."),
    "10011": ("Cookie fără Secure", "Dacă e cookie-ul tău, pune Secure; dacă e al unui serviciu extern, ignoră."),
    "10010": ("Cookie fără HttpOnly", "Dacă e cookie-ul tău, pune HttpOnly."),
    "10054": ("Cookie fără SameSite", "Dacă e cookie-ul tău, pune SameSite=Lax."),
    "10202": ("Formulare fără token anti-CSRF", "Pe un site static fără server și fără conturi e alarmă falsă; contează doar dacă formularul trimite date undeva cu sesiunea ta."),
    "90004": ("Izolare slabă față de Spectre (anteturi COOP/COEP)", "Ține de server; pe GitHub Pages nu se poate. Risc mic."),
    "40012": ("Posibil XSS (cod injectat prin adresă)", "Important: verifică pagina; folosește textContent în loc de innerHTML pentru textul din adresă."),
    "40014": ("Posibil XSS stocat", "Important: verifică pagina."),
}


def citeste(cai):
    site_uri = []
    for c in cai:
        try:
            d = json.load(open(c, encoding="utf-8"))
        except (OSError, ValueError) as e:
            site_uri.append({"@name": c, "eroare": f"nu pot citi raportul ZAP ({e})", "alerts": []})
            continue
        # adresa scanată exact (ZAP dă doar gazda): fișierul .url de lângă raport
        try:
            url = open(os.path.splitext(c)[0] + ".url", encoding="utf-8").read().strip()
        except OSError:
            url = ""
        lista = d.get("site", []) or [{"@name": c, "eroare": "raport gol (site-ul nu a răspuns?)", "alerts": []}]
        # ZAP poate da mai multe „site”-uri (gazde) pentru o pagină: le unim, iar alertele la fel se adună
        al = {}
        for s in lista:
            for a in s.get("alerts", []):
                k = str(a.get("pluginid"))
                if k in al:
                    al[k]["count"] = str(_n(al[k].get("count")) + _n(a.get("count")))
                else:
                    al[k] = dict(a)
        site_uri.append({"@name": url or lista[0].get("@name", c), "eroare": lista[0].get("eroare") if not al else None, "alerts": list(al.values())})
    return site_uri


def raport(site_uri):
    toate = [(s, a) for s in site_uri for a in s.get("alerts", [])]
    toate = [(s, a) for s, a in toate if str(a.get("pluginid")) not in IGNORA]
    mari = sum(1 for _, a in toate if a.get("riskcode") == "3")
    medii = sum(1 for _, a in toate if a.get("riskcode") == "2")
    sus = "🛑 ZAP a găsit probleme MARI: uită-te întâi la ele." if mari else ("🟠 Câteva lucruri de îmbunătățit, nimic grav." if medii else "✅ Nimic grav pe site-uri.")
    t = [f"## 🌐 Paznicul web (OWASP ZAP, scanare pasivă)\n\n{sus}  Site-uri: {len(site_uri)} · MARE {mari} · MEDIU {medii}\n"]
    for s in site_uri:
        nume = s.get("@name", "?")
        if s.get("eroare"):
            t.append(f"\n### {nume}\n- ⚠️ {s['eroare']}")
            continue
        al = sorted(s.get("alerts", []), key=lambda a: -_n(a.get("riskcode"), 0))
        al = [a for a in al if a.get("riskcode") != "0" and str(a.get("pluginid")) not in IGNORA]
        if not al:
            t.append(f"\n### {nume}\n- ✅ nimic de semnalat")
            continue
        t.append(f"\n<details><summary><b>{html.escape(nume)}</b>: {sum(1 for a in al if a.get('riskcode') == '3')} mari, {sum(1 for a in al if a.get('riskcode') == '2')} medii, {sum(1 for a in al if a.get('riskcode') == '1')} mici</summary>\n")
        for a in al[:20]:
            ro = PE_ROMANESTE.get(str(a.get("pluginid")))
            titlu, sfat = ro if ro else (a.get("alert") or a.get("name") or "?", "Vezi detaliile ZAP în artefactul rulării.")
            t.append(f"- {RISC.get(a.get('riskcode'), '?')} **{titlu}** ({a.get('count', len(a.get('instances', [])))} locuri). {sfat}")
        t.append("\n</details>")
    t.append("\n_ZAP doar citește paginile; nu atacă și nu schimbă nimic. Doar site-uri proprii, din securitate/site-uri.json._")
    return "\n".join(t) + "\n", mari


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("fisiere", nargs="*")
    a.add_argument("--raport")
    o = a.parse_args()
    text, mari = raport(citeste(o.fisiere))
    if o.raport:
        open(o.raport, "w", encoding="utf-8").write(text)
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
