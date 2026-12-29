---
name: robot-foto
description: Use when making or improving photos, thumbnails or frames for Igor's videos with light effects (sun rays, starburst, light leak, rainbow prism, bokeh, reflections, motion) or camera codes like /godrays /lowangle /dronepullaway, either on real photos (tools/lumini.py) or as prompts for AI image/video generators (tools/coduri_prompt.py).
---

# Robotul foto: lumini, efecte și coduri de cameră

Învățat din cele 20 de capturi Pinterest trimise de Igor pe 25 dec 2026 (coduri /godrays, /lightburst, /prismflare, reflection codes, unghiuri, obiective, mișcări de cameră Flow/Gemini, 30 de stiluri, rezoluții).

## Trei unelte, în ordinea asta
1. **Fotograful** `tools/fotograf.py` găsește poze și clipuri reale 4K (Pexels, Unsplash, Pixabay…).
2. **Coloristul** `tools/coloreaza.py --stil vii|neon|cyber|…` schimbă culorile (merge și pe clipuri).
3. **Iluminatorul** `tools/lumini.py` adaugă lumina (doar pe poze):
   - `--analiza` arată ce vede: luminozitate, contrast, saturație, claritate, unde e soarele, dacă e „soare” (pată mică) sau doar cer alb, verdeață, apă jos, căldură.
   - `--auto` alege singur; `--efect raze,stea` sau coduri `--efect /godrays`; `--reteta apus_cinematic`; `--foaie` pentru comparație; `--putere 0.3…1.5`.
   - Efecte ★ pentru video relaxante: raze, stea, scurgere, curcubeu, bokeh, vis, aurie, oglinda, ceata (ceața NU în fabrică).
   - Restul (miscare, zoom, glitch, laser, aberatie, dubla, miniatura) sunt pentru Shorts, miniaturi, Planora, nu pentru somn.

Fabrica: `python3 tools/fabrica.py --lumina auto` (sau o rețetă). Clipurile video nu se ating.

## Pentru prompturi AI (poze sau video)
`python3 tools/coduri_prompt.py "/godrays /lowangle /85mm lac de munte la răsărit"` → prompt complet în engleză, cu regulile de calitate (4K, clar, fără text, fără oameni). `--video` pentru Veo/Flow/Kling (adaugă „single continuous shot, smooth stable camera”). `--lista lumina|unghi|obiectiv|miscare|reflexie|compozitie|actiune|tranzitie|stil|culoare`.

## Poze generate singur, pe o temă (regizorul de cadre)
`tools/regizor_poze.py` planifică un set: alt unghi, obiectiv, lumină și compoziție la fiecare poză, ceața scoasă din temă, prompt video lin pentru fiecare cadru. Generează gratuit (Cloudflare FLUX → Hugging Face → Pollinations), controlează și mărește la 4K; rezervă: poze reale + Iluminator.
- `--zi AAAA-LL-ZZ` ia tema din `program-fabrica.json`; `--tema "…" --n 8 --genereaza [--vertical] [--stil /cod] [--iluminator]`; `--capturi` = ce s-a învățat din fiecare din cele 20 de capturi.
- Lumi fantastice de noapte (capturile din 26 dec): `--stil /cosmicnight|/floatingworlds|/spacevista|/lavaocean|/lanternforest|/worldinside|/sacredglow|/povride`; fiecare cadru vine cu `sunet` (tools/natura.py) și `muzica` (modul robotului muzician), vezi `LUMI_FANTASTICE` în coduri_prompt.py și tabelul din agenti/prompturi-imagini.md.
- Igor cere poze gata făcute cu un issue „Generează poze: …” (workflow `robot-foto.yml` → Release) sau din Cadru Studio › Galerie › Robot foto.
- Fabrica: `--poze-ai N` / variabila `FABRICA_POZE_AI`; `--ochi` / `FABRICA_OCHI=1` repară pozele cu Ochiul (altfel doar le notează în raport).

## Ochiul (tools/ochi.py): verifică și repară ca un ochi de fotograf
- `python3 tools/ochi.py poza.jpg` → nota 0–100, paleta cu nume și armonie, gama, dominanta, detaliile, focusul, adâncimea, unde cade privirea, logo în colț, ce trebuie reparat.
- `--repara out.jpg [--putere 0.7]`, `--foaie foaie.jpg` (uită-te la ea!), `--referinta model.jpg` (culorile pozei-model), `--prompt` (cuvinte de prompt dintr-o poză-model), `--test`.
- Regizorul îl folosește singur: notă sub `PRAG_OCHI` (55) → refacere o dată cu cuvintele din `OCHI_IN_PROMPT`; `--referinta`, `--fara-ochi`.
- Pragurile sunt calibrate pe poze reale 4K și pe pozele Pollinations (detalii fine < 2,2, dominantă > 20 doar pe tonuri neutre). Fâșiile plate de pe margini (`benzi_margini`) și logo-ul din colț se taie înainte de orice măsurare. Ceața NU o recunoaște: se oprește din prompt (`fara_ceata` pe tot promptul, inclusiv pe codurile de lumină). Dacă o poză bună primește notă mică, verifică întâi foaia, apoi pragul din `_verdict`.
- Ghidul tehnic (capturile 17–20): `coduri_prompt.unghi_vedere(mm)`, `rezolutie(w, h)`, `senzor_info(nume)`.
- După ce schimbi codurile sau listele regizorului: `python3 tools/regizor_poze.py --exporta` (altfel `--test` pică).

## Regulile lui Igor (nu le încălca)
- Poze CLARE, luminoase, culori vii; fără ceață, pâclă sau cer gri în fabrică (agenti/prompturi-imagini.md).
- 4K: poza trebuie să aibă cel puțin 3840 px lățime; `--analiza` avertizează.
- Fără oameni, text, logo-uri, sărbători. Nimic cu plată.
- Pozele de pe Pinterest NU se folosesc: sunt ale autorilor. Copiem doar ideea efectului, cu poze reale libere sau generate.
- Efectele schimbă ce se vede: în descriere „light effects added digitally”, la YouTube „conținut modificat” = Da.

## Cum verifici
- Apa care curge (cinemagraf): `python3 tools/apa_curge.py poza.jpg clip.mp4 --secunde 10`, apoi buclezi clipul în montaj (ffmpeg `-stream_loop`) cu zoom lent. Generatorul gratuit (Pollinations) pune semnătura „pollinations.ai” jos în dreapta: taie ~4,5% de jos înainte.
- `python3 tools/lumini.py --test`, `python3 tools/coduri_prompt.py --test` și `python3 tools/regizor_poze.py --test` (fără internet, câteva secunde).
- Uită-te mereu la rezultat: `--foaie` pe 2–3 poze reale (pădure, plajă cu soare, lac). Dacă efectul spală poza (negrele devin gri) sau razele pleacă din cerul alb, scade `--putere` sau alege alt efect.
