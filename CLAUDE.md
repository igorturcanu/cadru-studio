# Reguli pentru agenți (Claude și alții) în acest repo

Repo-ul are trei aplicații web statice, publicate pe GitHub Pages:
- **Cadru Studio** (rădăcina: `index.html`): studio video pentru YouTube. Pentru rulare și teste: skill-ul `run-cadru-studio`.
- **Planora 3D** (`randare-3d/`): editor de case 2D + 3D (three.js, fără build). Detalii în `randare-3d/README.md`.
- **Meșter** (`mester/`): asistent de programare în română (chat cu instrumente, terminal în browser, aprobări, subagenți, GitHub). Detalii în `mester/README.md`; teste: `node mester/teste/test-mester.mjs`.

## Cum lucrezi
1. Răspunsurile și textele din aplicație sunt în **română**. Textele noi din Planora trec prin `t('…')`; traducerile sunt în `randare-3d/js/i18n-dict.js`, apoi `node randare-3d/tools/lang-build.js`.
2. **Niciodată direct pe `main`.** Lucrezi pe o ramură nouă și deschizi un pull request. Igor îl verifică și apasă Merge. În răspuns dai mereu linkul PR-ului.
3. Modifici doar ce s-a cerut; soluția cea mai simplă care merge.
4. **Fără chei API, parole sau tokenuri în cod.** Cheile utilizatorului rămân în browser (localStorage) sau în `.env` (ignorat de git).
5. Fără biblioteci noi încărcate din CDN-uri necunoscute; three.js e în `randare-3d/vendor/`.

## Înainte de PR (Planora)
- `node randare-3d/tools/test-editor.mjs` trebuie să treacă (are nevoie de `npm i --no-save playwright && npx playwright install chromium`). Testele rulează și automat pe GitHub la fiecare PR (`.github/workflows/teste-planora.yml`).
- Te uiți la capturile din `test-out/` pentru schimbările vizuale.
- Actualizezi `randare-3d/README.md` când adaugi o funcție.

## Securitate (la fiecare PR, Planora și Cadru)
- Înainte de Merge, agentul principal pornește subagenții `recenzent-cod` (verificatorul separat) și `verificator-securitate` (lista OWASP adaptată). Orice problemă CRITICĂ sau MARE se repară înainte de Merge.
- Robotul `.github/workflows/securitate.yml` (Paznicul de securitate, luni și la cerere): `tools/securitate_cod.py` pe cod (chei, `${{ inputs }}` lipit în `run:`, scripturi străine), gitleaks pe tot istoricul și OWASP ZAP pasiv pe site-urile din `securitate/site-uri.json`; raport în issue-ul „🛡️ Paznicul de securitate”. Înainte de PR: `python3 tools/securitate_cod.py . --strict`.
- Robotul `.github/workflows/verifica-chei.yml` (gitleaks) caută chei scăpate la fiecare PR; alarmele false se trec în `.gitleaks.toml`.
- Poarta `.claude/hooks/poarta.py` oprește comenzile care șterg ireversibil (rm -rf larg, push forțat sau pe main, reset --hard, ștergeri de Release-uri). Dacă te oprește, ceri acordul lui Igor sau alegi o cale sigură. Testele ei: `python3 .claude/hooks/test_poarta.py`.

## Agenții (în `.claude/agents/`, în română)
- `avocatul-diavolului`: contrazice ideile mari înainte de cod (dubluri, ce strică, ce costă, varianta mai simplă); verdict FĂ-O / MAI MIC / NU.
- `planificator`: planul înainte de cod (pași, fișiere, „gata înseamnă”, riscuri).
- `tester`: test întâi, apoi cod; măsoară acoperirea codului schimbat (țintă 80%).
- `recenzent-cod`: verificatorul separat de dinainte de Merge; dă „Se poate da Merge: DA/NU”.
- `verificator-securitate`: lista OWASP adaptată.
- `reparator-erori`: repară cu cea mai mică schimbare când un test sau un robot GitHub e roșu.
- `tester-browser`: încearcă pagina ca un om, pe telefon și pe calculator, cu capturi; are și un „mod strict” cu note.
- `vanator-erori-ascunse`: găsește erorile înghițite în tăcere (catch gol, fetch fără verificare, salvări fără plasă).
- `optimizator-viteza`: măsoară și face mai rapide Planora 3D și Cadru, mai ales pe tabletă (înainte/după, cu cifre).
- `curatator-documentatie`: scoate codul nefolosit și ține la zi README-ul și ghidurile.

Canalul YouTube (titluri, descrieri, miniaturi, verificarea clipurilor, calendar, comentarii): skill-ul `.claude/skills/robot-youtube` și `tools/robot_youtube.py`. Skill nou pentru orice schimbare vizuală: `.claude/skills/design-fara-sablon` (pagini care nu arată „generate de AI”, bune pe tabletă și telefon). Depozitele străine se verifică întâi cu Paznicul (`tools/paznic.py`, issue „Verifică: autor/depozit”), iar skill-urile și pluginurile noi (pentru Kitty sau Claude) cu issue-ul „Verifică skill: nume” sau `--lokal`. **Ce iese ⚠️ ATENȚIE nu se instalează niciodată întreg:** luăm doar idei sau fișiere citite rând cu rând (fără scripturi de instalare, hook-uri, servere MCP sau programe compilate). Ce iese 🛑 nu se folosește.

## Unde e codul Planora
- `js/editor.js`: planul 2D, scena 3D, panourile, salvarea proiectului (`P.levels[i]` = walls, openings, rooms, items…).
- `js/catalog.js` + `js/furniture*.js`: obiectele și modelele lor. `js/openings.js`: uși și ferestre. `js/layouts.js`: bucătării, băi, dormitoare.
- `js/arhitect.js`: robotul Arhitect (casa din dimensiuni, funcție pură). `js/planuri3d.js`: planșa 3D și video de prezentare pentru clienți. Fără ecran: `tools/arhitect.py`.
- `js/instalatii.js`: electricitate, apă, canalizare, internet/TV și verificarea ușilor (reguli simplificate, de estimare).
- `js/costs.js` + `preturi.json`: prețurile pe 7 țări. `magazin.json`: produsele și culorile din magazin (se editează fără cod).
- În browser: `window.planora` (ex. `planora.instalatii()`, `planora.verificaUsi()`, `planora.renderPhoto()`).

## Linkuri trimise lui Igor
- Înainte să-i dai lui Igor un link (clip, Short, miniatură, texte), verifică-l: `python3 tools/verifica_linkuri.py URL`. Dacă nu se deschide, nu-l trimite; repară-l întâi.
- Robotul `.github/workflows/verifica-linkuri.yml` verifică zilnic linkurile din `videos.json` și `shorts.json` și deschide issue-ul „🔗 Linkuri care nu se deschid” când ceva nu merge.
- gofile.io mută fișierele în „cold storage” (cere abonament) după câteva zile: clipurile mari au mereu și o copie de rezervă în GitHub Releases, pe bucăți.
