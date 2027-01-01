# 📺 Robotul YouTube — ce a învățat și cum îl folosești

Învățat din cele 13 infografice trimise de Igor pe Pinterest (31 dec 2026), adaptate la canalul „Sounds and Dreamscapes” (muzică relaxantă, fără voce, fără față). Totul gratuit.

## Cum îl pornești

- De pe telefon: un issue cu titlul **`YouTube: audit`** (sau `YouTube: titlu <titlul tău>`, `YouTube: idei`, `YouTube: calendar`, `YouTube: comentarii`, `YouTube: lecții`, `YouTube: unelte`). Răspunsul vine în issue.
- Din Cadru Studio › Videoclipuri › „📺 Robotul YouTube”.
- Singur, în fiecare luni dimineață: issue-ul „📺 Robotul YouTube: săptămâna”.
- Pe calculator: `python3 tools/robot_youtube.py --help`.

## Lecțiile (din poză → la noi → cum verifică robotul)

### The perfect YouTube video structure

- **În poză:** Cârlig 0–15 s, previzualizare, conținut, întreruperi de tipar, momente de reangajare la 70–90%, îndemn puternic la final.
- **La noi:** Primele 15 secunde: cea mai frumoasă poză și muzica deja pornită (fără liniște, fără negru). Schimbare blândă de imagine la 20–60 s (pentru somn nu mai des de 8 s). Butoanele canalului la început, mijloc și final; ecran de final în ultimele 20 s.
- **Robotul:** --video (liniște/negru la început, ritmul schimbărilor), --texte (capitole)

### YouTube Thumbnail Psychology

- **În poză:** Privire în ochi, emoție, curiozitate, contrast de culoare, un singur obiect în centrul atenției, text mare, simplitate, săgeți care duc privirea.
- **La noi:** Fără fețe: un singur subiect clar (cascada, lacul, cabana), contrast puternic dar liniștit, cel mult 4 cuvinte mari, citibile și la mărimea de pe telefon (168 px). Aglomerat = mai puține clicuri. Trei variante pentru „Test & compare” din YouTube Studio (gratuit).
- **Robotul:** --miniatura (mărime, greutate, contrast, focus, aglomerare, text, foaia pentru telefon)

### YouTube SEO Checklist for Beginners (15 pași)

- **În poză:** Cuvinte cheie, titlu sub 60 de caractere cu cuvântul cheie la început, descriere (primele 100–150 de caractere), 10–15 etichete, miniatură 1280x720, 3–5 hashtag-uri, capitole, ecran de final, carduri, nume de fișier cu cuvântul cheie, subtitrări, implicare, constanță.
- **La noi:** Toate se verifică la fiecare clip, cu o excepție cinstită: subtitrările nu au rost la muzică fără voce. Numele fișierului: tema-relaxing-piano-3-hours-4k.mp4 (îl dă robotul).
- **Robotul:** --audit, --titlu, --texte

### Best YouTube Niches in 2026

- **În poză:** AI, finanțe, motivație, automatizare fără față, tehnologie, productivitate, dezvoltare personală, gaming, povești, Shorts educative.
- **La noi:** Nișa noastră (relaxare/somn) e veșnic verde și fără față. Vecinii buni, fără să schimbi canalul: „focus/study music” (productivitate), „meditation/spa”, „sleep stories” cu Glas Studio (povești).
- **Robotul:** --idei

### How to get your first 1000 subscribers

- **În poză:** Nișă clară, valoare, titluri cu cuvinte căutate, miniaturi care atrag, constanță, Shorts, răspunsuri la comentarii, analiză, tendințe, răbdare.
- **La noi:** Fiecare clip lung are un Short care trimite spre el; răspunzi la fiecare comentariu în 24 de ore (robotul scrie ciornele); program fix marți și vineri.
- **Robotul:** --audit (Short lipsă), --comentarii, --calendar

### The best YouTube channels for learning editing

- **În poză:** Cinecom, Premiere Gal, Justin Odisho, Casey Faris, Peter McKinnon, Premiere Basics, Finzar, MrAlexTech; Premiere Pro, After Effects, DaVinci Resolve.
- **La noi:** Doar gratuit: DaVinci Resolve (varianta gratuită) + Cadru Studio › Montaj. De învățat: Casey Faris și MrAlexTech (Resolve), Cinecom (tranziții). Premiere și After Effects sunt cu plată: nu.
- **Robotul:** --unelte

### YouTube Audience Retention Secrets

- **În poză:** Cârlig în 5 s, fără timp mort, bucle deschise, schimbări vizuale, ritm, curiozitate, răsplată.
- **La noi:** La somn retenția înseamnă să nu deranjezi: fără pauze de liniște, fără salturi de volum, fără tremur; schimbări vizuale line, regulate. Tăria sunetului constantă (−14 … −20 LUFS).
- **Robotul:** --video (tăria, vârfurile, liniștea)

### The YouTube Retention Blueprint

- **În poză:** Întrerupere de tipar la fiecare 20 s, primele 30 s decid, emoția = retenție, momente de reangajare la 30–60 s, la mijloc și înainte de final.
- **La noi:** La mijloc (50%) reapar butoanele canalului — momentul nostru de reangajare; o temă care stârnește o emoție (dor, liniște, căldură) în titlu și descriere.
- **Robotul:** --video, --titlu (cuvântul-beneficiu)

### YouTube Automation Monetization Tricks

- **În poză:** 1000 de abonați + 4000 de ore în 12 luni (sau 10 milioane de vizualizări Shorts în 90 de zile); nișe cu RPM mare; unelte AI; SEO; playlisturi; comentariu fixat; mai multe surse de venit.
- **La noi:** Playlisturi pe teme (Somn, Ploaie, Munte, Focus), comentariu fixat la fiecare clip (îl scrie robotul), carduri spre clipul cel mai vizionat. Orele de vizionare se văd doar în YouTube Studio.
- **Robotul:** --saptamanal (progresul spre monetizare), --texte (comentariul fixat)

### Algorithm Secrets: 5 platforms

- **În poză:** YouTube: timp de vizionare, rata de clic (CTR), retenție, implicare, timpul sesiunii. Pinterest: cuvinte cheie, pini proaspeți, salvări și clicuri.
- **La noi:** Robotul ține o fișă pe cei 5 factori YouTube. Pinterest e gratuit și aduce oameni: din fiecare miniatură iese un pin 1000x1500 cu cuvinte cheie (--pin).
- **Robotul:** --saptamanal (fișa celor 5 factori), --pin

### Best time to upload on YouTube in 2026

- **În poză:** Luni–vineri 15–18, sâmbătă 10–12, duminică 9–11 (ora spectatorului); verifică în Studio „When your viewers are on YouTube”.
- **La noi:** Clipurile lungi: marți și vineri la 20:00 ora României (seara, înainte de somn în Europa, după-amiaza în SUA). Shorts: în ferestrele din poză, socotite pentru SUA (Est). Studio are ultimul cuvânt.
- **Robotul:** --calendar

### Old vs New YouTube (2026)

- **În poză:** Clipuri mai bune, program constant, satisfacția spectatorului, test A/B la fiecare miniatură, titluri clare, Shorts ca motor separat, conținutul AI etichetat, comunitate, sesiune lungă, publicul potrivit, studiul clipurilor-surpriză ale concurenților, ambalajul (titlu + miniatură) cel mai important.
- **La noi:** „Conținut modificat/sintetic” = Da la fiecare clip (muzica și pozele trec prin AI); 3 miniaturi în Test & compare; ecran de final spre un playlist (sesiune lungă); robotul caută clipurile-surpriză.
- **Robotul:** --audit (eticheta AI în descriere), --idei (concurenți, cu cheie)

### How YouTube works: videos & recommendations

- **În poză:** Shorts, clipuri lungi, live; pagina principală personalizată; recomandări după timp de vizionare și CTR; căutare și tendințe; comunitate; monetizare; dublaj AI; analize în Studio.
- **La noi:** Clipurile noastre vin mai ales din recomandări și căutare: ambalajul și primele minute contează cel mai mult. O postare în fila Comunitate la fiecare clip nou (robotul scrie textul).
- **Robotul:** --texte (textul pentru Comunitate)

### 50+ Free AI Tools for Marketing, Writing, Video & Design

- **În poză:** Unelte AI gratuite pentru scris, video, design, social media, productivitate.
- **La noi:** Avem deja echivalentele gratuite în casă (vezi --unelte); nu adăugăm nimic cu plată.
- **Robotul:** --unelte

## Uneltele din poze și varianta noastră gratuită

| În poză | La noi (gratuit) | Unde |
|---|---|---|
| ChatGPT (scenariu, texte) | Gemini gratuit + fabrica/Dispecerul (titlu, descriere EN+RO, etichete) | `tools/fabrica.py, tools/dispecer.py` |
| ElevenLabs (voce AI) | Glas Studio (voce în română și engleză, fără cheie) | `voce/` |
| Pictory / InVideo (video AI) | Fabrica (clip de 3 ore) + Cadru Studio › Video AI 4K | `tools/fabrica.py, index.html` |
| Canva (miniaturi) | miniatura.py + Ochiul (alege și repară poza, scrie textul) | `tools/miniatura.py, tools/ochi.py` |
| vidIQ / TubeBuddy (SEO, cercetare) | Robotul YouTube (acesta) + vidIQ plan gratuit (150 credite/lună) | `tools/robot_youtube.py` |
| CapCut / Premiere (montaj) | Cadru Studio › Montaj (+ pachet pentru CapCut) și DaVinci Resolve gratuit | `index.html` |
| After Effects (motion) | Animatorul și textul animat din Dispecer | `tools/animator.py` |
| Muzică AI | Robotul muzician (compoziție proprie, samples libere) ascultat de Urechea | `tools/compune_muzica.py` |
| Google Trends / YouTube Suggest | Robotul YouTube --idei (cu YT_API_KEY: clipurile-surpriză ale nișei) | `tools/robot_youtube.py` |
| Planificator de postări | Robotul YouTube --calendar + programarea din YouTube Studio | `tools/robot_youtube.py` |

## Ce nu face niciodată singur

Nu publică, nu răspunde la comentarii, nu schimbă titluri pe YouTube, nu cheltuie bani. Dă liste și ciorne; Igor apasă. Publicarea rămâne la butonul „✅ Aprob” din Cadru Studio.
