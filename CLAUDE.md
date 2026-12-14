# Reguli pentru agenți (Claude și alții) în acest repo

Repo-ul are două aplicații web statice, publicate pe GitHub Pages:
- **Cadru Studio** (rădăcina: `index.html`): studio video pentru YouTube. Pentru rulare și teste: skill-ul `run-cadru-studio`.
- **Planora 3D** (`randare-3d/`): editor de case 2D + 3D (three.js, fără build). Detalii în `randare-3d/README.md`.

## Cum lucrezi
1. Răspunsurile și textele din aplicație sunt în **română**. Textele noi din Planora trec prin `t('…')`; traducerile sunt în `randare-3d/js/i18n-dict.js`, apoi `node randare-3d/tools/lang-build.js`.
2. **Niciodată direct pe `main`.** Lucrezi pe o ramură nouă și deschizi un pull request. Igor îl verifică și apasă Merge. În răspuns dai mereu linkul PR-ului.
3. Modifici doar ce s-a cerut; soluția cea mai simplă care merge.
4. **Fără chei API, parole sau tokenuri în cod.** Cheile utilizatorului rămân în browser (localStorage) sau în `.env` (ignorat de git).
5. Fără biblioteci noi încărcate din CDN-uri necunoscute; three.js e în `randare-3d/vendor/`.

6. **Nu spui „gata” înainte să rulezi verificarea.** Rulezi testele sau comanda care dovedește schimbarea și spui rezultatul real. Dacă nu ai putut rula ceva, spui asta clar.
7. **Cereri de confirmare la comenzi care șterg** (`rm -rf`, `git reset --hard`, ștergeri de foldere sau de ramuri): întrebi înainte și spui exact ce se șterge.
8. **Economie de citit:** nu citești și nu cauți în `media/`, `muzica/mostre/`, `muzica/samples/` și `randare-3d/vendor/` decât dacă sarcina cere asta (sunt imagini, sunete și biblioteci gata făcute, fără cod de editat). Restul din `muzica/` (aplicația și `server/`) e cod și se citește normal.

## Înainte de PR (Planora)
- `node randare-3d/tools/test-editor.mjs` trebuie să treacă (are nevoie de `npm i --no-save playwright && npx playwright install chromium`). Testele rulează și automat pe GitHub la fiecare PR (`.github/workflows/teste-planora.yml`).
- Te uiți la capturile din `test-out/` pentru schimbările vizuale.
- Actualizezi `randare-3d/README.md` când adaugi o funcție.

## Unde e codul Planora
- `js/editor.js`: planul 2D, scena 3D, panourile, salvarea proiectului (`P.levels[i]` = walls, openings, rooms, items…).
- `js/catalog.js` + `js/furniture*.js`: obiectele și modelele lor. `js/openings.js`: uși și ferestre. `js/layouts.js`: bucătării, băi, dormitoare.
- `js/instalatii.js`: electricitate, apă, canalizare, internet/TV și verificarea ușilor (reguli simplificate, de estimare).
- `js/costs.js` + `preturi.json`: prețurile pe 7 țări. `magazin.json`: produsele și culorile din magazin (se editează fără cod).
- În browser: `window.planora` (ex. `planora.instalatii()`, `planora.verificaUsi()`, `planora.renderPhoto()`).
