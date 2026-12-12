---
name: casa-inteligenta-planora
description: Add smart-home features to Planora 3D (sensors, relays, ESP32/Arduino controller, Wi-Fi coverage, a home dashboard per room) on top of randare-3d/js/instalatii.js, with the safety rules for mains wiring. Use when asked to add smart home, sensors, home automation, Wi-Fi/mesh placement or a home command panel to Planora.
---

# Casa inteligentă în Planora 3D

Ideile vin din infograficele trimise de Igor (casă inteligentă cu Arduino, panouri de casă ca ARGON și Eagle Eyes, soluții Wi-Fi). Planora are deja instalațiile în `randare-3d/js/instalatii.js`: tipurile de cameră (`roomKind`), regulile pe cameră (`RULES`), grupurile de trasee (`GROUPS`: el, apa, canal, net, gaz, caldura, solar), planul pe nivel (`planLevel`) și pe casă (`planHouse`), cantitățile (`qtyRows`) și desenul pieselor (`piece`).

## Ce se poate adăuga (pe pași mici, câte un PR)
1. **Grup nou „smart”** în `GROUPS` (de ex. `senzor`, `releu`, `controler`, `ap_wifi`), cu culoare proprie în `LINES` și nume în `COUNT_NAMES`, ca să apară la cantități.
2. **Reguli pe cameră** în `RULES`: hol și living → senzor de mișcare (PIR) și de lumină; bucătărie → senzor de gaz și fum (doar ca ajutor, lângă detectorul certificat); baie → senzor de umiditate pentru ventilator; dormitor → temperatură și umiditate (DHT22); intrare → senzor de ușă și încuietoare.
3. **Controlerul** (ESP32 cu Wi-Fi, sau Arduino cu modul de rețea) lângă tabloul electric, cu relee pentru lumini, ventilator, jaluzele și aer condiționat.
4. **Acoperire Wi-Fi**: router lângă intrarea internetului; pentru case mari sau pe etaje, un modul mesh pe fiecare nivel; puncte de acces pe cablu unde există RJ45 (grupul `net`).
5. **Panou de casă** în interfață: pe fiecare cameră starea senzorilor (temperatură, umiditate, mișcare, lumină) și butoane ON/OFF, ca în panourile ARGON și Eagle Eyes; date simulate, marcate clar ca exemplu.

## Siguranță (obligatoriu, și în interfață)
- Releele pe 230 V și tot ce ține de tabloul electric: doar de un electrician autorizat. Planora face estimare și prezentare, nu proiect de execuție (ca restul instalațiilor).
- Senzorul de gaz nu înlocuiește un detector de fum sau de gaz certificat.
- Camerele de supraveghere: doar pe proprietatea proprie; nimic trimis în afară fără acord.

## Cum lucrezi
- Textele noi trec prin `t('…')`; traducerile în `randare-3d/js/i18n-dict.js`, apoi `node randare-3d/tools/lang-build.js`.
- Înainte de PR: `node randare-3d/tools/test-editor.mjs` trebuie să treacă; te uiți la capturile din `test-out/`.
- Actualizezi `randare-3d/README.md`. Ramură nouă, pull request, Igor apasă Merge (vezi `CLAUDE.md`).
