// Produse din magazinele din Olanda (NL) și Moldova (MD), puse pe categorii, ca să le poți încerca direct în casă.
// Verificate pe site-urile magazinelor la 12 decembrie 2026. Prețurile se schimbă: în aplicație apar cu data și linkul.
// „aplica” spune ce face butonul „Pune în casă”:
//   { finish, color }                 → tapet / finisaj pe pereții camerei selectate (sau ai tuturor camerelor)
//   { curtain, curtainColor }         → jaluzele / rulouri pe fereastra selectată (sau pe toate)
//   { glazing }                       → tipul de geam pe toate ferestrele
//   { item, color?, count? }          → obiect pus în camera selectată (masă, scaune, dulap, lampă, lavoar, oglindă…)
//   { door }                          → modelul de ușă (din usi-magazin.js) pe ușile de interior
//   { handle }                        → clanțele ușilor   { lights }  → lămpile aprinse
//   { floor }                         → pardoseala camerei selectate (sau a tuturor)
export const CHECKED_SHOPS = '12 decembrie 2026';

export const SHOPS = {
  ikea: ['IKEA', 'NL', 'https://www.ikea.com/nl/nl/'],
  praxis: ['Praxis', 'NL', 'https://www.praxis.nl/'],
  gamma: ['GAMMA', 'NL', 'https://www.gamma.nl/'],
  hornbach: ['Hornbach', 'NL', 'https://www.hornbach.nl/'],
  jysk_md: ['JYSK Moldova', 'MD', 'https://jysk.md/ro/'],
  supraten: ['Supraten (Chișinău)', 'MD', 'https://supraten.md/'],
};

export const CATEGORIES = [
  ['tapet', '🧻 Tapet'], ['lumini', '💡 Lămpi și becuri'], ['jaluzele', '🪟 Jaluzele și rulouri'], ['geam', '🔲 Tipuri de geam'],
  ['usi', '🚪 Uși'], ['manere', '🔑 Clanțe'], ['dulapuri', '🗄 Dulapuri'], ['dining', '🍽 Masă și scaune'], ['baie', '🛁 Lavoar și oglindă'], ['pardoseli', '🟫 Pardoseli'],
];

export const PRODUCTS = [
  // ---------- tapet (vliesbehang: se dă cu adeziv pe perete, nu pe tapet; rola 53 cm × 10,05 m) ----------
  { cat: 'tapet', shop: 'praxis', name: 'Decomode vliesbehang Terrazzo', pret: '30,99 € / rolă (23,24 € cu reducere Praxis Plus)', det: 'Vlies: adezivul se dă pe perete, banda se poate împinge până se potrivește; nu se strânge și se scoate ușor. Rola: 52 cm × 10,05 m.', link: 'https://praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/decomode-vliesbehang-terrazzo-meerkleurig/5673538', aplica: { finish: 'tapet_terrazzo' } },
  { cat: 'tapet', shop: 'praxis', name: 'Decomode vliesbehang Linnen uni taupe', pret: '28,99 € / rolă (21,74 € cu reducere)', det: 'Aspect de in, culoare taupe; se pune la fel, cu adezivul pe perete.', link: 'https://praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/decomode-vliesbehang-linnen-uni-taupe/5576841', aplica: { finish: 'tapet_in', color: '#b8ab99' } },
  { cat: 'tapet', shop: 'praxis', name: 'Vliesbehang ornamente clasice (bej deschis, lila, gri)', pret: 'vezi pe site', det: 'Ornamente mari, discrete; merge și în casă modernă, și în casă clasică. Rola 10,05 m × 53 cm.', link: 'https://www.praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/vliesbehang-klassieke-ornamenten-heel-licht-zandbeige-lila-grijs-10-05m-x-53cm/10365497', aplica: { finish: 'tapet_ornamente', color: '#e9e2d6' } },
  { cat: 'tapet', shop: 'praxis', name: 'Livingwalls tapet cu flori (gri, roz, bej)', pret: 'vezi pe site', det: 'Aspect mat, potrivit pentru un perete de accent în dormitor sau living.', link: 'https://www.praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/livingwalls-behang-bloemmotief-grijs-roze-en-beige-53-cm-x-10-05-m-as-388993/10288409', aplica: { finish: 'tapet_floral', color: '#efe6e2' } },
  { cat: 'tapet', shop: 'praxis', name: 'Livingwalls tapet uni roz', pret: '50,80 € / rolă', det: 'Fără model, deci benzile se lipesc oricum una lângă alta; alternativă la vopsea.', link: 'https://www.praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/livingwalls-behang-effen-roze-53-cm-x-10-05-m-as-393307/10289166', aplica: { finish: 'tapet_in', color: '#e8c9c4' } },
  { cat: 'tapet', shop: 'praxis', name: 'Tapet geometric (stil modern)', pret: 'vezi pe site', det: 'Model generic: în secțiunea de tapet a magazinului găsești multe modele geometrice; aici vezi cum arată un perete de accent.', link: 'https://www.praxis.nl/verf-behang-wandbekleding/behang/vliesbehang/', aplica: { finish: 'tapet_geometric', color: '#eceae6' } },
  { cat: 'tapet', shop: 'supraten', name: 'Adeziv pentru toate tipurile de tapet (SUPRA-T)', pret: 'vezi la magazin', det: 'Adeziv produs de Supraten în Chișinău; magazinele: Orașul Meșterilor (str. Petricani 84) și Supraten-Ciocana (str. Meșterul Manole 14/1).', link: 'https://supraten.md/', aplica: null },

  // ---------- lămpi și becuri ----------
  { cat: 'lumini', shop: 'ikea', name: 'IKEA PS 2014 pendul alb, 35 cm', pret: '39,99 €', det: 'Pendul sferic cu lamele; becul se cumpără separat (bec LED E27 sferic, clar).', link: 'https://www.ikea.com/nl/en/cat/ceiling-lights-18750/f/white-ceiling-lights-f-colors--10156/', aplica: { item: 'pendul_sferic' } },
  { cat: 'lumini', shop: 'ikea', name: 'FYRTIOFYRA pendul crom/alb, 38 cm', pret: '14,99 €', det: 'Lumină care nu orbește, bună deasupra mesei sau a insulei de bucătărie, câte unul sau în pereche. Becul separat (LED E27 sferic opal).', link: 'https://www.ikea.com/nl/nl/p/fyrtiofyra-hanglamp-chroompatroon-wit-70510885', aplica: { item: 'lustra_liniara' } },
  { cat: 'lumini', shop: 'ikea', name: 'NYMÅNE plafonieră LED albă, 45 cm', pret: '39,99 €', det: 'LED încorporat, nu mai schimbi becul.', link: 'https://www.ikea.com/nl/en/cat/ceiling-lights-18750/f/white-ceiling-lights-f-colors--10156/', aplica: { item: 'plafoniera_rotunda' } },
  { cat: 'lumini', shop: 'ikea', name: 'ALÄNG plafonieră albă, 35 cm', pret: '29,99 €', det: 'Pentru 2 becuri LED E27 sferice opal (separat).', link: 'https://www.ikea.com/nl/nl/p/alang-plafondlamp-wit-60176039', aplica: { item: 'plafoniera_patrata' } },
  { cat: 'lumini', shop: 'ikea', name: 'BÄVE șină LED cu 5 spoturi, albă', pret: '69,99 €', det: 'Spoturi pe șină pentru bucătărie sau hol.', link: 'https://www.ikea.com/nl/en/cat/ceiling-lights-18750/f/white-ceiling-lights-f-colors--10156/', aplica: { item: 'spot_sina' } },
  { cat: 'lumini', shop: 'ikea', name: 'SOLKLINT pendul alamă / sticlă gri, 22 cm', pret: '27,99 €', det: 'Sticlă fumurie cu alamă, aspect modern-cald.', link: 'https://www.ikea.com/nl/en/cat/ceiling-lights-18750/f/white-ceiling-lights-f-colors--10156/', aplica: { item: 'lustra_inel' } },
  { cat: 'lumini', shop: 'ikea', name: 'Bec LED E27, alb cald 2700 K', pret: 'de la câțiva euro', det: 'Pentru casă se alege de obicei alb cald (2700 K): lumină plăcută, ca la becul clasic. 2200 K e și mai cald, pentru atmosferă. LED-ul consumă mult mai puțin decât becul clasic.', link: 'https://www.ikea.com/nl/en/cat/led-lamps-20516', aplica: { lights: 'on' } },

  // ---------- jaluzele și rulouri ----------
  { cat: 'jaluzele', shop: 'gamma', name: 'GAMMA rolă duo, lasă lumina, alb (4500)', pret: '55,24 € (90×160 cm); 169 € (180×160 cm)', det: 'Două straturi de material cu benzi transparente și opace: deschis, pe jumătate (lumină filtrată) sau închis (intimitate, dar nu întunecă complet). Se montează în sau pe tocul ferestrei, cu lănțișor; se poate scurta în lățime.', link: 'https://www.gamma.nl/assortiment/gamma-duo-rolgordijn-lichtdoorlatend-wit-kleurnr-4500-90x160-cm-bxh/p/B158629', aplica: { curtain: 'duo', curtainColor: '#f1eee8' } },
  { cat: 'jaluzele', shop: 'gamma', name: 'GAMMA rolă duo, alb / gri melanj (4404)', pret: '169 € (180×160 cm)', det: 'Aceeași rolă duo, în gri.', link: 'https://www.gamma.nl/assortiment/gamma-duo-rolgordijn-lichtdoorlatend-wit-grijs-gemeleerd-kleurnr-4404-180x160-cm-bxh/p/B158662', aplica: { curtain: 'duo', curtainColor: '#b9bab8' } },
  { cat: 'jaluzele', shop: 'gamma', name: 'OK rolă duo albă (ieftină)', pret: '19,99 € (80×150 cm); 24,99 € (100×150 cm)', det: 'Variantă de buget; nu se poate scurta în lungime.', link: 'https://www.gamma.nl/assortiment/ok-duo-rolgordijn-lichtdoorlatend-wit-100x150-cm-bxh/p/B149962', aplica: { curtain: 'duo', curtainColor: '#f4f2ee' } },
  { cat: 'jaluzele', shop: 'hornbach', name: 'Plisse la comandă', pret: 'după mărime', det: 'Material pliat în acordeon, prins pe tocul ferestrei; merge și la ferestrele de mansardă.', link: 'https://www.hornbach.nl/services/raamdecoratie-op-maat', aplica: { curtain: 'plisse', curtainColor: '#efe9de' } },
  { cat: 'jaluzele', shop: 'hornbach', name: 'Jaluzele orizontale din lemn (lamele 50 mm)', pret: 'după mărime', det: 'Lamele de lemn de 50 mm; cele din aluminiu au 16, 25 sau 50 mm.', link: 'https://www.hornbach.nl/services/raamdecoratie-op-maat', aplica: { curtain: 'lemn' } },
  { cat: 'jaluzele', shop: 'hornbach', name: 'Rolă opacă (verduisterend) pentru dormitor', pret: 'după mărime', det: 'Întunecă camera; bună în dormitor.', link: 'https://www.hornbach.nl/services/raamdecoratie-op-maat', aplica: { curtain: 'verduisterend', curtainColor: '#3e4247' } },

  // ---------- tipuri de geam ----------
  { cat: 'geam', shop: 'gamma', name: 'Geam HR++', pret: 'la geamgiu, după mărime', det: 'Două foi de sticlă cu strat care reflectă căldura și gaz între ele; U ≈ 1,2. Intră de obicei în tocurile existente (cere falț de cel puțin 24 mm).', link: 'https://www.gamma.nl/klusadvies/a/isolerend-glas', aplica: { glazing: 'hrpp' } },
  { cat: 'geam', shop: 'gamma', name: 'Geam triplu HR+++', pret: 'la geamgiu, după mărime', det: 'Trei foi de sticlă, izolează cel mai bine (U ≈ 0,9); e mai gros și mai greu, deci de obicei cere tocuri noi.', link: 'https://www.gamma.nl/klusadvies/a/isolerend-glas', aplica: { glazing: 'triplu' } },
  { cat: 'geam', shop: 'gamma', name: 'Geam dublu obișnuit', pret: 'la geamgiu', det: 'Termopan fără strat special; U ≈ 2,9, izolează mai slab decât HR++.', link: 'https://www.gamma.nl/klusadvies/a/isolerend-glas', aplica: { glazing: 'dublu' } },
  { cat: 'geam', shop: 'gamma', name: 'Geam mat (pentru baie)', pret: 'la geamgiu', det: 'Lasă lumina, dar nu se vede prin el.', link: 'https://www.gamma.nl/klusadvies/a/isolerend-glas', aplica: { glazing: 'mat' } },

  // ---------- uși (fișa completă e în usi-magazin.js) ----------
  { cat: 'usi', shop: 'praxis', name: 'CanDo Pure Original, ușă netedă pe role', pret: 'prin configurator', det: 'Ușă netedă, fără caneluri, lăcuită.', link: 'https://www.praxis.nl/', aplica: { door: 'role_moderna' } },
  { cat: 'usi', shop: 'hornbach', name: 'PERTURA 2670 oțel negru și sticlă', pret: '569 € set cu șină', det: 'Oțel negru mat, geam securizat de 5 mm, clar / mat / fumuriu.', link: 'https://www.hornbach.nl/', aplica: { door: 'role_otel_sticla' } },
  { cat: 'usi', shop: 'hornbach', name: 'PERTURA 5000 albă cu panouri (pe role)', pret: 'de la ~312 €', det: 'Ușă albă cu panouri, 8 ani garanție.', link: 'https://www.hornbach.nl/', aplica: { door: 'role_panouri' } },
  { cat: 'usi', shop: 'ikea', name: 'IKEA SKYTTA uși glisante pe ramă de aluminiu', pret: 'după combinație', det: 'Pentru dulap în perete sau ca să împarți o cameră.', link: 'https://www.ikea.com/', aplica: { door: 'role_skytta' } },

  // ---------- clanțe ----------
  { cat: 'manere', shop: 'praxis', name: 'Clanță neagră mată', pret: 'vezi pe site', det: 'Cea mai folosită în casele moderne, merge cu uși albe.', link: 'https://www.praxis.nl/', aplica: { handle: 'negru' } },
  { cat: 'manere', shop: 'gamma', name: 'Clanță inox periat', pret: 'vezi pe site', det: 'Clasică, nu se vede amprenta.', link: 'https://www.gamma.nl/', aplica: { handle: 'inox' } },
  { cat: 'manere', shop: 'hornbach', name: 'Clanță pătrată alamă', pret: 'vezi pe site', det: 'Accent cald, merge cu uși verde salvie sau albe.', link: 'https://www.hornbach.nl/', aplica: { handle: 'patrat_alama' } },

  // ---------- dulapuri ----------
  { cat: 'dulapuri', shop: 'ikea', name: 'PAX / KAMMARTORP alb cu oglindă gri, 100×38×236 cm', pret: '389 € (IKEA Belgia)', det: 'Element puțin adânc (38 cm), bun în camere mici; uși cu oglindă.', link: 'https://www.ikea.com/be/nl/p/pax-kammartorp-kledingkastcombinatie-wit-spiegelglas-grijs-s89613869', aplica: { item: 'dulap_sticla' } },
  { cat: 'dulapuri', shop: 'ikea', name: 'PAX cu uși FORSAND / BERGSBO / GRIMO albe', pret: 'ușă 50×229 cm: FORSAND 50 €, GRIMO 66 €, FARDAL lucios 101 €', det: 'Corp PAX + uși la alegere; interiorul (sertare, bare, coșuri) din seria KOMPLEMENT. Pentru uși glisante pe PAX trebuie tavan de cel puțin 240 cm.', link: 'https://www.ikea.com/nl/nl/cat/pax-deuren-met-scharnieren-19112/', aplica: { item: 'dulap', color: '#f2f1ec' } },
  { cat: 'dulapuri', shop: 'ikea', name: 'PAX cu uși FARDAL alb lucios', pret: 'ușă 50×229 cm: 101 €', det: 'Uși albe lucioase, aspect foarte modern.', link: 'https://www.ikea.com/nl/nl/cat/pax-deuren-met-scharnieren-19112/', aplica: { item: 'dulap_lucios' } },
  { cat: 'dulapuri', shop: 'ikea', name: 'PAX cu uși TONSTAD stejar / sticlă', pret: 'ușă 50×229 cm: 156 €', det: 'Furnir de stejar cu geam.', link: 'https://www.ikea.com/nl/nl/cat/pax-deuren-met-scharnieren-19112/', aplica: { item: 'dulap_glisant' } },
  { cat: 'dulapuri', shop: 'jysk_md', name: 'Dulapuri JYSK Moldova', pret: 'în lei, pe jysk.md', det: 'JYSK are magazine în Moldova din 2016 și livrează comenzile online în toată țara.', link: 'https://jysk.md/ro/', aplica: { item: 'dulap_lemn_mere' } },

  // ---------- masă și scaune ----------
  { cat: 'dining', shop: 'ikea', name: 'Masă de dining din lemn + 4 scaune', pret: 'vezi pe site', det: 'Masă dreptunghiulară cu scaune de jur împrejur.', link: 'https://www.ikea.com/nl/nl/', aplica: { item: 'masa', chairs: 'scaun' } },
  { cat: 'dining', shop: 'ikea', name: 'Masă rotundă cu picior central + scaune scoică', pret: 'vezi pe site', det: 'Bună în bucătării mici: nu te lovești de picioare.', link: 'https://www.ikea.com/nl/nl/', aplica: { item: 'masa_rotunda', chairs: 'scaun_eames' } },
  { cat: 'dining', shop: 'jysk_md', name: 'Masă industrială + scaune tapițate (JYSK Moldova)', pret: 'în lei, pe jysk.md', det: 'Lemn și metal; scaunele tapițate sunt comode la mese lungi.', link: 'https://jysk.md/ro/', aplica: { item: 'masa_industrial', chairs: 'scaun_tapitat' } },
  { cat: 'dining', shop: 'jysk_md', name: 'Masă cu blat de sticlă + scaune cromate', pret: 'în lei, pe jysk.md', det: 'Aspect modern, luminos.', link: 'https://jysk.md/ro/', aplica: { item: 'masa_sticla', chairs: 'scaun_cantilever' } },

  // ---------- baie: lavoar și oglindă ----------
  { cat: 'baie', shop: 'hornbach', name: 'TIGER set Reef alb lucios 60 cm (lavoar ceramic + oglindă)', pret: '355 €', det: 'Mobilier suspendat cu două sertare, lavoar ceramic cu o gaură pentru baterie, oglindă.', link: 'https://www.hornbach.nl/p/tiger-badkamermeubelset-reef-wit-glans-60-cm-met-twee-lades-incl-keramische-wastafel-met-een-kraangat-glans-wit-en-spiegel/12846883/', aplica: { item: 'lavoar_suspendat', also: 'oglinda' } },
  { cat: 'baie', shop: 'praxis', name: 'WEBO set London 60 cm aspect beton, baterie neagră', pret: '329 €', det: 'Mobilier cu lavoar, baterie neagră și scurgere incluse.', link: 'https://www.praxis.nl/badkamer-wc/badkamermeubels/badmeubelsets/webo-badkamermeubel-set-london-60cm-beton-badmeubel-met-wastafel-inclusief-zwarte-kraan-en-afv/10485645', aplica: { item: 'lavoar', color: '#9a9690', also: 'oglinda_led' } },
  { cat: 'baie', shop: 'hornbach', name: 'SANOX set Seville alb lucios 120 cm, oglindă cu lumină', pret: '995 €', det: 'Mobilier lung cu două sertare, lavoar ceramic Enjoy și oglindă cu iluminare.', link: 'https://www.hornbach.nl/p/sanox-badkamermeubelset-seville-hoogglans-wit-120-cm-met-edge-greep-en-twee-lades-incl-keramische-wastafel-enjoy-met-een-kraangat-en-spiegel-met-verlichting/12502095/', aplica: { item: 'lavoar_dublu', also: 'oglinda_led' } },
  { cat: 'baie', shop: 'hornbach', name: 'PELIPAL Cavallino stejar riviera 75 cm, oglindă cu lumină', pret: '1195 €', det: 'Fără mânere, două sertare, lavoar ceramic și oglindă cu iluminare.', link: 'https://www.hornbach.nl/c/badkamer-sanitair/badkamermeubels/badkamermeubelset/badmeubel-met-wastafel-en-spiegel/S35901/', aplica: { item: 'lavoar_bol', also: 'oglinda_led' } },

  // ---------- pardoseli ----------
  { cat: 'pardoseli', shop: 'praxis', name: 'Linoleum / PVC aspect lemn', pret: 'vezi pe site', det: 'Rezistent la apă, bun în bucătărie, hol, baie mică.', link: 'https://www.praxis.nl/', aplica: { floor: 'linoleum' } },
  { cat: 'pardoseli', shop: 'hornbach', name: 'Parchet laminat stejar gri', pret: 'vezi pe site', det: 'Se montează plutitor, peste folie.', link: 'https://www.hornbach.nl/', aplica: { floor: 'laminat_gri' } },
  { cat: 'pardoseli', shop: 'gamma', name: 'Gresie albă 60×60', pret: 'vezi pe site', det: 'Modern și ușor de curățat.', link: 'https://www.gamma.nl/', aplica: { floor: 'gresie' } },
];
