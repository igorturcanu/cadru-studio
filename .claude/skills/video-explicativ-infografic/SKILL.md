---
name: video-explicativ-infografic
description: Make or improve infographic-style explainer videos and Shorts in Cadru Studio (Starlink, Wi-Fi, Bluetooth, NFC, Smart TV, LED/OLED, GPUs, satellites, space agencies, smart home, computers, dashboards, cloud) - script structure, verified facts with dates, visual style and thumbnail rules. Use when asked to add explainer topics, change the "Explicație tehnologie (infografic)" style, or build a tech explainer video.
---

# Clipuri explicative în stil infografic (Cadru Studio)

Igor trimite infografice (Pinterest) despre tehnologie și vrea din ele clipuri explicative scurte. În aplicație asta e la **Scenarii**: rândul de butoane „Idei de clipuri explicative” (`#wIdei`) și stilul **„Explicație tehnologie (infografic)”** din `#wStyle`. Codul e în `index.html`, lângă `$('#wGo').onclick`: lista `INFO_IDEI` (nume, subiect, fapte verificate) și `reguliInfo` (structura cerută modelului).

## Fabrica de Shorturi explicative
`tools/fabrica_explicativ.py` face dintr-un subiect din `program-explicative.json` un Short gata de urcat, **doar când Igor îl cere** (`.github/workflows/fabrica.yml`, Run workflow cu `format` = `explicativ`). Fabrica de noapte face numai muzică pentru Sounds and Dreamscapes; nu programa explicative automat. Test fără chei: `python3 tools/fabrica_explicativ.py --test --out /tmp/expl`, apoi te uiți la câteva cadre (`ffmpeg -ss 6 -i /tmp/expl/short.mp4 -frames:v 1 cadru.jpg`). Subiectele din aplicație (`INFO_IDEI` din `index.html`) și din program trebuie să rămână la fel: când adaugi unul, îl pui în ambele.

## Cum adaugi un subiect nou
1. Adaugi un rând în `INFO_IDEI`: `['Nume scurt', 'Subiectul clipului', 'Fapte verificate, cu anul lor']`.
2. Faptele care se schimbă (versiuni, prețuri, numere de sateliți, misiuni) le verifici pe web înainte și le scrii cu anul. Fără prețuri exacte în scenariu: diferă pe țări.
3. Rulezi skill-ul `run-cadru-studio` (fluxul `smoke`) și verifici că `page errors: none`; dai click pe noul buton și te uiți că se completează subiectul, stilul și lungimea de 1 minut.
4. Ramură nouă și pull request; Igor apasă Merge (vezi `CLAUDE.md`).

## Structura unui scenariu (ca un infografic citit cu voce tare)
Cârlig → ce este (o propoziție) → cum funcționează în 3 pași (întâi, apoi, la final) → 2–3 avantaje → 2 sfaturi practice → concluzie scurtă. Fiecare idee într-o propoziție scurtă, ca „Împarte în scene” să facă din ea o scenă. Short: 1 minut (~150 de cuvinte), 9:16.

## Fapte corectate față de infografice (decembrie 2026)
Infograficele de pe Pinterest sunt des generate cu AI și depășite. Verificate:
- **Bluetooth**: cea mai nouă versiune e 6.x (6.0 în septembrie 2024, 6.1 în aprilie 2025), nu 5.3.
- **NVIDIA**: după Ada Lovelace (2022) a venit Blackwell (2024–2025); cifrele financiare din infografice sunt din 2024.
- **Starlink**: orbită joasă aprox. 340–550 km, întârziere aprox. 20–40 ms. În Olanda, Residential: aprox. 35 € (100 Mbps), 55 € (200 Mbps), 75 € (Max) pe lună (decembrie 2026); prețurile din infografic sunt din SUA.
- **Orbite**: joasă aprox. 160–2.000 km; medie până la 35.786 km (GPS); geostaționară la 35.786 km; eliptică înaltă.
- **Casa cu Arduino**: orice montaj pe 230 V îl face un electrician; în clip se spune asta.

## Aspect vizual
- Fundal grafit închis cu accente turcoaz, lime și chihlimbar, ca tema „Futurist” din panoul lui Igor; fără violet și fără albastru închis (preferința lui).
- Poze și iconițe fără logo-uri de firmă, fără oameni recognoscibili, fără text inventat în imagine. Pozele: Openverse/Unsplash cu licență liberă, imagini NASA libere sau generate cu AI.
- Text mare pe ecran, puțin, ținut 2–3 secunde; cifrele cu unitatea lor (km, ms, Mbps).
- Miniatura 1280×720: subiectul în 2–3 cuvinte mari, o imagine centrală clară, contrast mare.

## Reguli
- Răspunsuri și texte în română; titlul și descrierea pentru YouTube după limba canalului.
- Nimic de sărbători (Crăciun, Anul Nou, Halloween etc.), fără promisiuni false, fără reclamă la firme.
- Nu urca și nu publica nimic pe YouTube; Igor publică.
