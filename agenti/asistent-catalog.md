# 🧠 Asistentul meu: toate uneltele, într-un singur loc

Generat de `python3 tools/asistent.py --catalog-md agenti/asistent-catalog.md` (nu-l edita de mână).

## ⚙️ AI — reguli și scripturi

Fac exact la fel de fiecare dată, fără AI: verifică linkuri, depozite străine, fac prompturi din coduri.

- **Prompturi din coduri (/godrays, /lowangle…)** (rulat pe loc): transformă codurile scurte în prompt complet în engleză pentru generatoare de poze sau video (FLUX, Gemini, Veo, Kling).
- **Verificatorul de linkuri** (rulat pe loc): verifică dacă linkurile clipurilor se deschid (GitHub Releases, gofile, site) înainte să le trimiți cuiva.
- **Paznicul (depozite și skill-uri străine)** (robotul `paznic.yml`): citește un depozit GitHub străin fără să ruleze nimic din el și spune dacă e sigur (✅ / ⚠️ / 🛑).
- **Descoperiri GitHub** (robotul `descoperiri.yml`): se uită pe GitHub în locul tău (oameni urmăriți, stele, Explore) și scrie o dare de seamă în română.
- **Site-ul canalului** (robotul `canal-site.yml`): actualizează pagina canalului Sounds and Dreamscapes cu clipurile și comentariile noi.
- **Robotul YouTube (condusul canalului)** (robotul `robot-youtube.yml`): verifică titluri, descrieri, miniaturi și clipurile pe lista SEO și pe regulile canalului; calendarul de publicare, idei noi, comentarii fără răspuns (ciorne), fișa algoritmului; nu publică singur.

## 🎨 GenAI — creează

Fac ceva nou: poze, muzică, voce, clipuri, Short-uri, miniaturi, titluri și descrieri.

- **Fabrica (clip de 3 ore)** (robotul `fabrica.yml`): clipul relaxant lung de 3 ore cap-coadă: plan, poze 4K, muzică nouă, natură, verificare, miniatură, texte, Short.
- **Robotul foto (generează poze)** (robotul `robot-foto.yml`): generează gratuit N poze pe temă (FLUX), fiecare cu alt unghi, obiectiv și lumină; coduri de stil ca /papercraft.
- **Fotograful (poze și clipuri reale)** (robotul `fotograf.yml`): caută poze și clipuri reale libere de drepturi (Pexels, Unsplash, Pixabay) în 1080p/4K/8K și le pune în galerie.
- **Dispecerul și echipa lui** (robotul `dispecer.yml`): Short 4K, text animat, muzică nouă ascultată de Urechea, sunet de natură, culori, lumini, miniatură, trei formate, titlu/descriere/etichete, separare pe instrumente, rețeta de stil din clipuri care au mers; după fiecare etapă: verificator + reparator (de până la 3 ori).
- **Planora 3D (case 2D + 3D)** ([deschide](https://igorturcanu.github.io/cadru-studio/randare-3d/)): desenezi casa, mobila, instalațiile (curent, apă, internet), casa inteligentă, poze 3D și filmări pentru Shorts.
- **Glas Studio (voce)** ([deschide](https://igorturcanu.github.io/cadru-studio/voce/)): citește textul cu voce în română (și alte limbi), fără cheie; voce pentru Shorts și Planora.
- **Cadru Studio (montaj)** ([deschide](https://igorturcanu.github.io/cadru-studio/)): montaj, scenarii, subtitrări, teme, Video AI 4K, import din link, clipurile tale.
- **Kitty (AI Personal)** (prin Kitty): email (doar ciorne), calendar, mementouri, vremea, curs valutar, rute, vacanțe, memorie, documente, prezentări, quiz, site-uri mici, cod QR, idei și analiză YouTube.

## 🧭 Planificatorul (în poză: AGI)

AGI încă nu există. Aici e partea reală din el: împarte o cerere mare în pași și alege departamentul.

- **Planificatorul** (`tools/asistent.py`): împarte cererea după „apoi”, „;” sau rânduri noi (și liste 1. 2. 3. pe rânduri separate), dă fiecare pas departamentului potrivit (reguli locale; cu cheia gratuită Gemini și cererile neclare).
- **Dispecerul** (`tools/dispecer.py`): planul pe etape pentru poze, muzică, Short, texte.


## 🔁 Bucla de îmbunătățire (în poză: ASI)

ASI nu există. Aici: verificator + reparator după fiecare etapă și propuneri din istoric, doar cu acordul tău.

- **Verificator + Reparator** după fiecare etapă a Dispecerului și a fabricii (de până la 3 ori, apoi altă sursă).
- **Urechea ca omul** (`tools/urechea_om.py`): ascultă muzica și o repară în buclă.
- **Ochiul Gemini**: se uită la fiecare poză ca un om (mâini deformate, text, întuneric).
- **Asistentul `--invata`**: citește istoricul Dispecerului, rulările roboților și „De aprobat”, apoi PROPUNE ce să reparăm. Nu schimbă nimic singur.


## 🧑 Igor (OI) — omul decide

Publicarea pe YouTube, banii, ștergerile și mesajele trimise oamenilor le aprobi tu.

- Tot ce e publicare, bani, ștergeri sau mesaje către oameni se oprește la Igor.

- **Publicarea pe YouTube** ([De aprobat](https://igorturcanu.github.io/cadru-studio/#videoclipuri)): urcarea pe YouTube se face doar după ce te uiți tu: Cadru Studio › Videoclipuri › De aprobat › ✅ Aprob.

## Unelte pe fișierele tale (dintr-un fir Claude sau pe calculator)

- `tools/cel_mai_bun_moment.py`: cel mai frumos moment dintr-un clip lung → Short.
- `tools/apa_curge.py`: apa curge într-o poză nemișcată (cinemagraf), fără AI.
- `tools/taie_taceri.py`: taie pauzele lungi din vorbire.
- `tools/trei_formate.py`: 16:9, 9:16 și 1:1 din același clip.
- `tools/lumini.py`, `tools/coloreaza.py`: lumini și culori pe poze reale.
- `tools/separa_muzica.py`: voce, tobe, bas și restul (Demucs).

## Cum îl folosești

- Din telefon: issue cu titlul **„Asistent: …”** sau caseta **🧠 Asistentul meu** din Cadru Studio › Videoclipuri.
- Mai mulți pași deodată: „Generează 8 poze verticale cu aurora boreală; apoi Short cu pian și vânt”.
- Un pas neînțeles (❓) sau incomplet (✋): răspunzi în același issue cu un comentariu doar cu acei pași; îi reia doar pe ei.
- Lângă fiecare robot pornit (🚀) e linkul direct la rularea lui.
- Luni dimineața, singur: bucla de îmbunătățire scrie în issue-ul „🔁 Asistentul: ce propun”.
- Kitty: spune-i aceeași cerere; pentru fabrică și poze ea îți dă titlul de issue „Asistent: …”.
