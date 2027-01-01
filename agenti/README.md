# Agenții (rolurile) fabricii și ai lui Kitty

Șapte roluri de lucru, în română, adaptate la regulile canalului Sounds and Dreamscapes și ale proiectelor lui Igor.
Fiecare fișier spune cine e agentul, ce face, regulile lui și ce predă.

| Fișier | Rolul | Unde se folosește |
|---|---|---|
| `muzica-relaxanta.md` | Regizorul muzicii relaxante | fabrica (planul muzicii), Kitty, Cadru → Muzică |
| `optimizare-youtube.md` | Specialistul YouTube | fabrica (titlu, descriere, etichete), Cadru → Publică |
| `editor-shorts.md` | Editorul de Shorts | fabrica (Shorts), Asistentul de montaj |
| `prompturi-imagini.md` | Inginerul de prompturi pentru poze | fabrica (căutări și poze), Miniaturi |
| `povestitor-vizual.md` | Povestitorul vizual | Cadru → Scenarii, clipuri explicative, Planora video |
| `controlor.md` | Controlorul (a doua părere) | fabrica (verdict în raport.md), orice livrare |
| `dispecer.md` | Dispecerul (agentul-șef) | `tools/dispecer.py`, issue „Fă: …” |
| `asistent-catalog.md` | **Asistentul meu**: toate uneltele, pe cele 5 niveluri (AI, GenAI, Planificator, Bucla, Igor) | `tools/asistent.py`, issue „Asistent: …”, caseta 🧠 din Cadru |

## Cum le folosește fabrica
`tools/fabrica.py` citește secțiunea **„Reguli pentru fabrică”** din fișiere și o pune în cererea către Gemini:
- la plan: `muzica-relaxanta`, `optimizare-youtube`, `prompturi-imagini` (și `editor-shorts` pentru Shorts);
- la final: `controlor` citește titlul, descrierea și etichetele și scrie verdictul în `raport.md`
  (secțiunea „Controlorul”). E doar o a doua părere: nu oprește fabrica.

Schimbi o regulă? Editezi fișierul aici (direct pe GitHub) și fabrica o ia de la următorul clip, fără cod.

## Un singur loc: Asistentul meu (`tools/asistent.py`)
Deasupra Dispecerului: **o cerere** (și mai mulți pași deodată) → **Planificatorul** o împarte → fiecare pas merge
la robotul lui (fabrica, robotul foto, Fotograful, Dispecerul, Paznicul, Descoperiri, site-ul canalului), la o
pagină (Planora, Glas Studio, Cadru) sau la Kitty (email, calendar, mementouri). Publicarea, banii și ștergerile se
opresc la Igor. „Asistent: ce propui?” pornește bucla de îmbunătățire (citește rulările, propune, nu schimbă singur).
Lista completă: [`asistent-catalog.md`](asistent-catalog.md). Testele: `python3 tools/asistent.py --verifica`.

## Echipa legată: Dispecerul (`tools/dispecer.py`)
Ca într-un flux n8n cu agenți: **un mesaj** → **agentul-șef** → **sub-agenții, fiecare cu uneltele lui** → rezultatul.

```
 Igor: issue „Fă: Short cu lagună tropicală, culori vii, pian și valuri”
   └─ Dispecerul (plan cu Gemini, sau reguli locale fără cheie)
        ├─ Analistul de stil → reteta (1-3 linkuri YouTube, Gemini le vede)    ✔ verificator: a analizat măcar un clip, are structură
        ├─ Fotograful   → poze (FLUX gratuit) / poze_reale (Pexels, Unsplash)   ✔ verificator: câte, clare, nu negre, verticale
        ├─ Coloristul   → culori (vii, neon, cyber, termic…)                    ✔ verificator: nu strică pozele (altfel revine)
        ├─ Iluminatorul → lumini (alese singur după poză)                        ✔ verificator: la fel
        ├─ Muzicianul   → muzica (compozitorul nostru)                           ✔ Urechea: dacă nu sună bine, compune alta
        ├─ Sunetistul   → natura (CC0) + mixaj (natura cu 12 dB sub muzică)      ✔ verificator: durată, nu liniște, nu prea tare
        ├─ Editorul     → short (4K vertical) · miniatura · trei_formate         ✔ verificator: 2160x3840, 50–60 s, sunet, fără ecran negru, <2 MB
        ├─ Animatorul   → animatie (text animat peste poze, HyperFrames)        ✔ verificator: 4K vertical, durată, sunet, se mișcă, fără negru
        ├─ Specialistul YouTube → texte (titlu, descriere EN+RO, etichete)   ✔ verificator: regulile canalului (Relaxing Piano, #shorts, fără 4K fals, RO, nota AI)
        ├─ Separatorul  → separa (Demucs: voce, tobe, bas, restul)              ✔ verificator: piste nevide
        └─ Fabrica      → clipul de 3 ore (îl predă liniei fabrica.yml)
   └─ după fiecare etapă: Verificatorul → Reparatorul → Verificatorul (de până la 3 ori)
   └─ la final: „De aprobat” în Cadru Studio → ✅ Aprob (urcă pe YouTube) / ↻ Refă (aceeași cerere + schimbările)
```
- Fiecare etapă are verificatorul ei și **Reparatorul** ei. Bucla, de până la 3 ori:
  `unealta → verificatorul → (greșeală) → Reparatorul repară → verificatorul se uită din nou`.
  Reparatorul repară pe loc ce se poate (scoate poza neagră, taie vertical, mărește la 4K, pune înapoi doar poza stricată
  de Colorist, aduce sunetul la tăria bună, lungește natura, pune muzica pe Short, îl aduce la 2160x3840, micșorează
  miniatura sub 2 MB) sau pornește unealta din nou cu alți parametri (alt seed, putere mai mică, fără poza întunecată).
- Un pas nu trece mai departe până nu e verificat. După 3 reparări nereușite: ocolirea (altă sursă de poze, cu aceeași
  buclă); dacă nici așa, un pas esențial oprește lanțul (nu se predă ceva stricat), iar raportul spune exact ce a rămas.
  Raportul arată, pas cu pas, ce a găsit fiecare verificator și ce a reparat Reparatorul.
- Pornești: issue „Fă: …” (și de pe telefon) sau Actions → Dispecer. Primești un Release + raportul în issue.
- Local: `python3 tools/dispecer.py "…" --doar-plan`, `--unelte`, `--test` (fără internet), `--verifica` (testele).
- Al doilea rând de verificatori: cu cheia Gemini, „ochiul Gemini” se uită la fiecare poză ca un om (mâini deformate,
  text, întunecată, nu se potrivește temei); poza respinsă merge la Reparator.
- Progresul: în issue, un comentariu se schimbă după fiecare etapă (✅ ⏳ ▫️, câte reparări).
- Memoria: ultimele 50 de cereri în `fabrica/dispecer-istoric.json` (pentru Kitty și Cadru Studio).

## Sursa și licența
Rolurile pornesc de la proiectul [Agency Agents](https://github.com/msitarzewski/agency-agents)
(roluri: Focus Music Architect, Video Optimization Specialist, Short-Video Editing Coach,
Image Prompt Engineer, Visual Storyteller, Reality Checker), licență MIT:

> MIT License — Copyright (c) 2025 AgentLand Contributors.
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
> permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright
> notice and this permission notice shall be included in all copies or substantial portions of the Software.
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
> OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Textele de aici sunt rescrise în română și schimbate pentru proiectele noastre; n-am instalat pachetul original.
