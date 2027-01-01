---
name: design-fara-sablon
description: Reguli ca paginile Cadru Studio, Planora 3D și site-ul canalului să nu arate „făcute de AI” și să meargă bine pe tabletă și telefon. Folosește-l înainte de orice schimbare vizuală, panou, buton sau pagină nouă.
---
# Design fără șablon (pagini care nu arată „generate de AI”)

Ideile vin din proiectul [anti-slop](https://github.com/miqdadbadjuber/anti-slop) (licență MIT, versiunea `bf84720`, verificat de Paznic: ✅ SIGUR). Le-am rescris pe scurt, în română, doar partea de UI și de ecrane mici. Nimic din proiect nu se instalează și nu rulează.

Regula de bază: **fiecare element trebuie să aibă un motiv.** Dacă nu poți spune într-o propoziție de ce e acolo, scoate-l.

## Înainte să desenezi
- Spune în scris ce treabă face ecranul și ce hotărăște omul pe el (ex. Planora: „pun un perete și văd cât costă”). Ierarhia pornește de la asta.
- Culorile vin din identitatea proiectului (Cadru, Planora, canalul „Sounds and Dreamscapes”), nu din gradientul albastru-mov tipic AI. Cel mult 2–3 culori de bază + 1 accent, iar accentul doar în 1–2 locuri importante.

## Ce scoatem (semne de „șablon AI”)
- Sticlă (glassmorphism), strălucire, umbre moi și colțuri foarte rotunjite pe tot: doar pe 1–2 elemente care chiar trebuie să iasă în față.
- Carduri identice copiate pentru fiecare funcție, cutii în cutii, „bento” fără motiv: lista sau un rând simplu e adesea mai cinstit.
- Emoji ca decor în texte de interfață, săgeți mici pe toate butoanele, insigne „AI Powered”, puncte colorate care pulsează fără să arate o stare reală.
- Cifre inventate în panouri, logo-uri de clienți care nu există, activitate falsă. Arătăm doar date reale; altfel o stare goală cinstită („Încă nu ai clipuri. Apasă Creează.”).
- Butoane care nu fac nimic. Ori merg, ori scriu clar „În curând”, ori nu apar.
- Animații care se repetă la nesfârșit. Mișcarea arată un moment, apoi se oprește.

## Tabletă și telefon (Igor lucrează pe tabletă)
- Telefonul are propriul aranjament, nu e pagina de calculator micșorată: coloanele se pun una sub alta, textul și spațiile se micșorează cu intenție.
- Pragurile (breakpoints) se pun unde se strică conținutul, nu după lista de telefoane.
- Text fluid cu `clamp()`; fără secțiuni `100vh` (folosește `auto` sau `dvh`); padding pe mobil cam la jumătate.
- Grile cu `minmax()`/`auto-fit`; copiii cu `min-width: 0`; textele lungi cu `overflow-wrap: anywhere`; tabelele late în cutie cu `overflow-x: auto` sau transformate în carduri.
- Nicio derulare orizontală pe toată pagina (verifică: `document.documentElement.scrollWidth <= innerWidth`).
- Butoane de cel puțin 44 × 44 px, cu spațiu între ele; orice „hover” are și echivalent la atingere.
- Bara de jos sau de sus nu are voie să acopere conținutul (padding + `env(safe-area-inset-*)`); meniul ☰ are și cuvântul „Meniu”.

## Viteză
- Imaginile și clipurile au dimensiuni sau `aspect-ratio`, ca pagina să nu sară la încărcare.
- Prima imagine mare: `fetchpriority="high"`, fără lazy; restul `loading="lazy"`.
- Scripturile străine cu `defer`, sau încărcate la nevoie.

## Verificarea de la final
1. Capturi la 390 px (telefon), 820 px (tabletă) și 1440 px (calculator) cu agentul `tester-browser`.
2. Fără derulare orizontală, butoane de minim 44 px, nimic acoperit de bare.
3. Treci prin lista „Ce scoatem” și scrie motivul pentru fiecare efect păstrat.
