// Uși glisante (pe role) din magazinele de bricolaj din Olanda, verificate pe site-urile magazinelor la 12 decembrie 2026.
// Prețurile se schimbă des: în aplicație apar ca „preț verificat la data …” și cu linkul spre produs.
// Fiecare model are un stil 3D în openings.js (cheia), culorile posibile și cum se montează.

export const CHECKED = '12 decembrie 2026';

const MONTAJ_PERETE = 'Șina se prinde pe perete deasupra golului (cu dibluri, în zidărie sau în profil de lemn la rigips) și are de două ori lățimea ușii. Lângă gol trebuie să fie perete liber cel puțin cât lățimea ușii, fără priză, întrerupător sau tablou, iar deasupra golului cam 10 cm pentru șină. Ușa se agață pe role, jos se pune ghidajul de podea (ușa nu se bălăbănește), apoi opritoarele la capete. Ușa nu are prag și nu închide etanș: mirosul se oprește în mare parte, dar nu complet.';

export const DOOR_SHOP = {
  role_moderna: {
    nume: 'Ușă netedă pe role (tip CanDo Pure Original)', magazin: 'Praxis',
    descriere: 'Foaie netedă, fără caneluri, lăcuită; minimalistă. Grosime 40 mm.',
    culori: [['alb', 'Alb pur (RAL 9010)'], ['lemn', 'Stejar deschis lăcuit']],
    marimi: 'lățime 63, 73, 78, 83, 88, 93 cm × înălțime 201,5 / 211,5 / 231,5 cm',
    pret: 'preț prin configuratorul Praxis (la verificare: 30% reducere)',
    sina: [['modern', 'Șină modernă albă cu mască (Praxis Loftdeur „Modern wit” 200 cm, 187,50 €, cu opritor)'], ['basic', 'Șină neagră simplă'], ['ascuns', 'Sistem „onzichtbaar” montat în spatele ușii, cu soft-close']],
    montaj: MONTAJ_PERETE,
    link: 'https://www.praxis.nl/hout-ramen-trappen-deuren/binnendeuren-kozijnen/binnendeuren-op-maat/cando-binnendeur-schuifdeur-pure-original-ba01-zuiver-wit-gelakt-stomp-93x231-5cm/10489658',
  },
  role_panouri: {
    nume: 'Ușă albă cu panouri pe role (PERTURA seria 5000 / 6100)', magazin: 'Hornbach',
    descriere: 'Ușă lăcuită albă, variantă modernă a ușii cu panouri, fără îmbinări vizibile; 8 ani garanție.',
    culori: [['alb', 'Alb lăcuit'], ['negru', 'Negru lăcuit (seria 6152)']],
    marimi: '63–93 cm × 201,5 / 211,5 cm',
    pret: 'de la 231 € (6101, 63×201,5) până la ~312–325 € (seria 5000, 83–93 cm), fără șină',
    sina: [['modern', 'Șină modernă cu mască'], ['basic', 'Șină neagră simplă'], ['spaak', 'Șină neagră cu roți cu spițe']],
    montaj: MONTAJ_PERETE,
    link: 'https://www.hornbach.nl/p/pertura-schuifdeur-5510-wit-afgelakt-211-5x83-cm/12548241/',
  },
  role_cover_sticla: {
    nume: 'Ușă cu geam, stil industrial (tip CanDo Cover Glass)', magazin: 'Praxis',
    descriere: 'Ușă lăcuită mat cu geam montat din fabrică; linii drepte, aspect industrial.',
    culori: [['alb', 'Chalk White (alb cretă)'], ['negru', 'Negru'], ['antracit', 'Antracit']],
    marimi: '83, 88, 93 cm × 201,5 / 211,5 / 231,5 cm',
    pret: 'preț prin configuratorul Praxis; șina și mânerele se comandă separat',
    sticla: [['clar', 'Geam clar (inclus)']],
    sina: [['basic', 'Șină neagră simplă'], ['modern', 'Șină modernă cu mască'], ['spaak', 'Șină cu roți cu spițe']],
    montaj: MONTAJ_PERETE,
    link: 'https://www.praxis.nl/hout-ramen-trappen-deuren/binnendeuren-kozijnen/binnendeuren-op-maat/cando-binnendeur-schuifdeur-cover-glass-ec03-chalk-white-gelakt-stomp-93x201-5cm/10544689',
  },
  role_japandi: {
    nume: 'Ușă Japandi cu linii rotunjite (tip CanDo Elegant Flow)', magazin: 'Praxis',
    descriere: 'Ușă albă lăcuită cu geam clar și baghete rotunjite, potrivită stilului Japandi.',
    culori: [['alb', 'Alb pur (lăcuit)']],
    marimi: '83, 88, 93 cm × 201,5 / 211,5 / 231,5 cm',
    pret: 'preț prin configuratorul Praxis (la verificare: 30% reducere)',
    sticla: [['clar', 'Geam clar (inclus)']],
    sina: [['modern', 'Șină modernă cu mască'], ['basic', 'Șină neagră simplă']],
    montaj: MONTAJ_PERETE,
    link: 'https://www.praxis.nl/hout-ramen-trappen-deuren/binnendeuren-kozijnen/binnendeuren-op-maat/cando-binnendeur-schuifdeur-elegant-flow-bc05-zuiver-wit-gelakt-stomp-93x231-5cm/10534650',
  },
  role_otel_sticla: {
    nume: 'Ușă din oțel negru cu sticlă pe role (PERTURA 2670)', magazin: 'Hornbach',
    descriere: 'Set complet: ușă din oțel vopsit negru mat (RAL 9005), montanți de 32 mm și baghete de 20 mm, geam securizat de 5 mm; cam 35 kg. Se poate monta pe stânga sau pe dreapta.',
    culori: [['negru', 'Negru mat (RAL 9005)']],
    marimi: '100 × 215 cm sau 100 × 235 cm',
    pret: '569 € set complet cu șină (soft-close separat); livrare în 2–3 săptămâni',
    sticla: [['clar', 'Geam clar'], ['mat', 'Geam mat (nu se vede prin el)'], ['fumuriu', 'Geam gri fumuriu']],
    sina: [['basic', 'Șină „basic”'], ['spaak', 'Șină cu roți cu spițe'], ['modern', 'Șină „modern”']],
    montaj: MONTAJ_PERETE + ' Ușa e grea (35 kg): magazinul recomandă montajul de către un profesionist.',
    link: 'https://www.hornbach.nl/p/pertura-schuifdeur-zwart-2670-100x215-cm-mat-glas-met-rail-modern/12689046/',
  },
  granar: {
    nume: 'Ușă de hambar din lemn (BARNDOOR Brits / Wales vintage)', magazin: 'Hornbach',
    descriere: 'Ușă din lemn în stil vintage, set complet cu șină „basic” și mânere.',
    culori: [['lemn', 'Lemn netratat'], ['gri', 'Gri'], ['negru', 'Negru']],
    marimi: '95 × 215 cm; PERTURA Barndoor la comandă, pe măsură',
    pret: 'PERTURA Barndoor pe măsură de la 290 €',
    sina: [['basic', 'Șină neagră cu role']],
    montaj: MONTAJ_PERETE,
    link: 'https://www.hornbach.nl/c/bouwstoffen-hout-ramen-deuren/binnendeuren/schuifdeuren/S9980/',
  },
  role_in_perete: {
    nume: 'Ușă care intră în perete (ECLISSE Unico SD)', magazin: 'Hornbach',
    descriere: 'Ușa alunecă în întregime într-o casetă metalică ascunsă în perete: nu se vede șina și nu ocupă loc nici pe perete.',
    culori: [['alb', 'Alb (ușa se cumpără separat)'], ['lemn', 'Lemn']],
    marimi: 'casetă pentru ușă de 830 / 880 / 930 mm × 2115 / 2315 mm',
    pret: 'caseta 2115 × 830 mm: 316 € (ușa și pachetul de finisaj din lemn separat)',
    sina: [['ascuns', 'Șina e în casetă']],
    montaj: 'Se montează când se construiește sau se reface peretele: caseta metalică intră într-un perete de rigips (profile de 75 sau 100 mm), lângă gol, pe lățimea ușii. Pe peretele cu casetă nu se pun prize, întrerupătoare sau cuie. Se termină cu pachetul de finisaj din lemn al producătorului.',
    link: 'https://www.hornbach.nl/p/eclisse-unico-sd-inbouw-schuifdeursysteem-2115-x-830-mm/12590697/',
  },
  role_skytta: {
    nume: 'Uși glisante pe ramă de aluminiu (IKEA SKYTTA)', magazin: 'IKEA',
    descriere: 'Ramă de aluminiu cu panouri la alegere (alb, sticlă semitransparentă, lucios, lemn, oglindă); pentru dulap în perete, cameră de haine sau ca să împarți o cameră în două. Mâner integrat în ramă. IKEA nu vinde uși de interior obișnuite; aceasta e varianta lor pentru separat camere.',
    culori: [['alb', 'Ramă albă'], ['negru', 'Ramă neagră']],
    marimi: 'ușă 77,1 cm lățime, 196 cm înălțime (și variante mai înalte); grosime 2,7 cm',
    pret: 'după combinație, în planificatorul IKEA; 10 ani garanție',
    sticla: [['mat', 'Panou semitransparent'], ['clar', 'Sticlă']],
    sina: [['podea', 'Șină pe tavan și pe podea']],
    montaj: 'Se montează o șină pe tavan și una pe podea; dacă tavanul e mai sus decât ușile, se pune o mască de tavan. IKEA recomandă montajul de către meseriași.',
    link: 'https://www.ikea.com/be/nl/p/skytta-schuifdeurframe-wit-60497728',
  },
};
