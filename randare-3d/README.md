# Planora 3D

Sait de prezentare + editor web pentru randări 3D de case, construit după modelul paginii de randare 3D a Cedreo (aceleași secțiuni și funcții principale), cu nume, texte și imagini proprii.

- **Pagina de prezentare:** `randare-3d/index.html`
- **Editorul:** `randare-3d/editor.html` (șabloane: `editor.html?sablon=apartament`, `?sablon=casa`, `?sablon=gol`)
- Pe GitHub Pages: https://igorturcanu.github.io/cadru-studio/randare-3d/

## Ce merge de-adevăratelea

- **Plan 2D:** camere trase ca dreptunghi, pereți colț cu colț, uși și ferestre, cote, suprafețe, mutarea colțurilor, unealtă de măsurat, export PNG.
- **3D în timp real** (three.js): pereți cu goluri, pardoseli cu texturi, peste 60 de obiecte (mobilier, lumini, baie, bucătărie, exterior), selectare în 3D, pereți tăiați, tavan automat în interior, camere: perspectivă, de sus, interior, exterior.
- **Lumină:** ora zilei și orientarea nord mută soarele și umbrele; seara se aprind lămpile, noaptea e lumina lunii.
- **Randare foto:** HD / Full HD / 4K, formate 16:9, 4:3, 1:1, 4:5; 8–64 de treceri cu umbre moi și antialiasing (media mai multor cadre).
- **Vedere 360°:** panoramă echirectangulară 4096×2048 din poziția camerei, cu vizualizator în pagină.
- **Pereți și materiale:** grosimea fiecărui perete (butoane rapide 10–40 cm), finisaje pe perete, pe cameră sau pe toată casa (vopsea în orice culoare, faianță, cărămidă aparentă, piatră, lambriu, beton aparent).
- **Structura casei:** cărămidă plină, blocuri ceramice, BCA, beton armat, structură din lemn, panouri SIP; pereți interiori din BCA, gips-carton sau cărămidă. Grosimile se aplică pe plan, iar tabelul de cantități estimează cărămizi/blocuri, volumul de zidărie, vopseaua, pardoselile și suprafața acoperișului.
- **Izolație și coeficientul U:** în „Din ce se construiește casa” alegi izolația exterioară (polistiren alb, polistiren grafitat, vată minerală densă sau ușoară, fibră de lemn, ori fără) și grosimea ei (5–25 cm). Panoul arată coeficientul U al peretelui exterior (W/m²K) cu o notă orientativă și grosimea totală; „Aplică grosimile pe plan” pune zid + izolație. Tabelul de cantități scrie m² și m³ de izolație, iar calculatorul de costuri ia izolația aleasă (la m³) plus adezivul, plasa, diblurile și tencuiala de fațadă. Calcul: `wallU()` din `js/catalog.js`.
- **Secțiune de perete:** sub coeficientul U, desenul peretelui exterior strat cu strat (interior → exterior), cu culori și hașuri. Fiecare strat se poate schimba (gips-carton, placă hidrofugă, barieră de vapori, OSB, membrană anti-vânt, izolațiile, tencuială decorativă, plăcuțe de clincher, lambriu), i se scrie grosimea în mm, se mută spre interior/exterior sau se șterge; „+ Adaugă strat” îl pune la locul lui (plăcile de interior lângă zid, izolațiile sub finisaj, un finisaj nou îl înlocuiește pe cel vechi). U, grosimea aplicată pe plan, cantitățile și costurile (izolații la m³, OSB, clincher, plăci hidrofuge, lambriu la m²) urmează straturile. „Straturile propuse” revine la cele din structură + izolație. Straturile se salvează în proiect (`P.env.layers`).
- **Casă modulară și planșeu cu straturi:** structura nouă „Casă modulară (panouri din fabrică)” (cadru de lemn 45×200 mm cu vată) vine, ca în clipul despre peretele de 35 cm, cu gips-carton, placă hidrofugă, barieră de vapori, OSB, 10 cm fibră de lemn și tencuială decorativă: ~34,7 cm, U ≈ 0,14. „Planșeu între niveluri” are trei tipuri, desenate strat cu strat de sus în jos: placă de beton armat, grinzi de lemn, planșeu modular din casete de lemn; costurile urmează tipul (beton la m³, lemn + OSB, casete la m²; panourile modulare la m², cu OSB și placa hidrofugă incluse).
- **Bucătărie:** corp de bucătărie, insulă, coloană cuptor, corp suspendat, hotă; culori separate pentru fronturi și blat, 8 palete aplicabile pe toată bucătăria.
- **Unelte noi:** ușă dublă, ușă glisantă, ușă de balcon, cote fixe pe plan, etichete text, scară, șemineu, calorifer.
- **Acoperiș:** în două ape, în patru ape sau terasă, cu țiglă în mai multe culori.
- **Culori vii** (implicit, bifă în „Lumină și ambient”): filtru de ton neutru care păstrează nuanța (roșul rămâne roșu, verdele verde, albastrul albastru), puțină vibranță și contrast pentru detalii, partea de sus a cerului de zi albastru curat (la apus rămâne caldă). Fără bifă revine filtrul vechi ACES. Se aplică și în randările foto, 360° și video. Atenție la actualizarea three.js: `vendor/jsm/postprocessing/OutputPass.js` și `shaders/OutputShader.js` au câte o ramură „CUSTOM_TONE_MAPPING” adăugată de noi.
- **Calitate înaltă:** umbre de contact (ambient occlusion GTAO) în vederea live și în randare, lumină de mediu, tavan luminat în interior.
- **Limbi:** română, engleză, rusă, franceză, germană (selector în antet, sau `?lang=en` / `ru` / `fr` / `de`). Textele sunt în `js/i18n-dict.js`.
- **Niveluri:** parter și oricâte etaje; „Adaugă nivel deasupra” copiază pereții, ferestrele și camerele de dedesubt. Planul arată estompat nivelul de jos, iar „Toate nivelurile” arată casa întreagă.
- **Mod persoană:** vederile Interior, Exterior și Grădină te pun la înălțimea ochilor; te rotești 360° pe loc, mergi cu rotița, W/A/S/D sau săgețile (pe telefon cu butoanele ▲▼), dublu-clic pe podea ca să ajungi acolo. Pereții te opresc, ușile te lasă să treci. Modificările din proiect nu mută camera.
- **Scări:** dreaptă, în L, în U, în spirală, cu trepte în consolă și scară de pod; urcă singure până la nivelul de deasupra și fac gol în planșeu.
- **Scurgerea apei:** glafuri exterioare cu lăcrimar (aluminiu, piatră, tablă), pervaz interior, culoarea tâmplăriei, jgheaburi și burlane în 5 culori.
- **Grădină:** unelte pentru alei (6 materiale) și zone (gazon, flori, pietriș, terasă, pavaj, iaz), plus copaci, brad, pom fructifer, gard viu, gard, bancă, pergolă și iluminat de grădină care se aprinde seara.
- **Calculator de costuri:** cantitățile din proiect (toate nivelurile) se transformă în listă de cumpărături cu prețuri orientative pentru 7 țări: Republica Moldova, România, Olanda, Germania, Franța, Marea Britanie și Rusia (țara implicită urmează limba paginii), cu interval minim–maxim, prețuri proprii salvate, manoperă estimată, 16 unelte de construcție cu bifă, lista magazinelor și tipărire PDF.
- **Prețuri actualizate:** pagina citește `preturi.json` la fiecare deschidere, deci prețurile noi apar fără o versiune nouă a codului. Fișierul se regenerează cu `node randare-3d/tools/preturi-export.mjs AAAA-LL-ZZ`, iar o sarcină programată săptămânală verifică prețurile și propune actualizarea printr-un pull request.
- **Modele de case:** galerie cu imagini: vilă cu hol dublu înalt (scară imperială, scară rulantă, lift, candelabru, garaj dublu, piscină, fântână), casă modernă cu acoperiș plat, bloc de locuințe P+3 cu 8 apartamente, duplex, casă mică, plus modelele vechi (`?sablon=vila`, `casa_moderna`, `bloc`, `duplex`, `casa_mica`).
- **Porți, garduri și lumini:** poartă pietonală, poartă auto culisantă, gard metalic, gard din zidărie, stâlp cu lampă, aplice, spoturi încastrate, candelabru, balcon în consolă, balustradă din sticlă, coloane.
- **Pereți dintr-un clic:** clic pe perete și scrii lungimea, grosimea și înălțimea; butoane pentru fereastră, ușă, ușă dublă, glisantă și de balcon, puse automat în primul loc liber; dublu-clic pe un perete deschide direct mărimile.
- **Ieși afară / Intră în casă:** în modul persoană un buton te scoate prin cea mai apropiată ușă exterioară sau te bagă înapoi în casă.
- **Case parter moderne:** 4 modele noi, originale: casă parter cu streașină lată, casă în L cu curte interioară și piscină, casă cu acoperiș jos în patru ape, casă cu garaj închis (`?sablon=parter_modern`, `parter_l`, `parter_4ape`, `parter_garaj`).
- **Natură mai reală:** iarbă 3D cu fire (sute de mii de smocuri, desenate dintr-o singură dată), cer cu nori și soare, pădure la orizont cu ceață, copaci cu frunziș texturat (foios, brad cu ramuri zimțate, mesteacăn, tuia), iarbă decorativă cu spice, lavandă, bolovani, piscină cu mozaic și apă care reflectă cerul.
- **Fațade:** acoperiș plat cu streașină lată, lambriu de lemn dedesubt și bandă LED care se aprinde seara; acoperiș jos în patru ape cu streașină de 95 cm; perete de sticlă (3,6 m), ușă de garaj secțională; sticla reflectă cerul; finisaj de fațadă (lemn, piatră, cărămidă) doar pe partea de afară a peretelui.
- **Decor interior:** draperii, plantă mare (ficus), vază cu flori, cărți, oglindă rotundă; în modelele noi camerele sunt mobilate complet.
- **Video tur:** butonul 🎬 înregistrează un clip (20–60 s, 720p, 1080p sau 9:16): camera zboară în jurul casei, se apropie de ușă, intră și se uită de jur împrejur. Se descarcă ca .mp4 sau .webm.
- **Anatomie izometrică (video):** în fereastra 🎬 alegi „Tip clip: Anatomie izometrică”. Casa se rotește o dată (360°), văzută de sus ca într-un desen izometric, iar la mijlocul clipului etajele și acoperișul se ridică unul de altul ca să se vadă înăuntru, apoi se strâng la loc. Bun pentru Shorts și prezentări (din consola browserului: `planora.recordTour(30, null, 1080, 1920, 'iso')`).
- **Ferestre și uși cu formă:** fereastră rotundă, arcuită, înclinată, triunghiulară, panoramică (fără montant), cu grilaj și cu obloane; ușă pivot din lemn, ușă cu sticlă, ușă clasică cu panouri, ușă arcuită. Zidăria se închide în jurul formei, cu ramă și sticlă pe contur.
- **Acoperișuri moderne:** într-o apă (pantă de 10° cu pereții ridicați sub ea), în două ape fără streașină; învelitoare din țiglă, tablă fălțuită sau șindrilă bituminoasă.
- **Decor de fațadă:** soclu din piatră, ancadramente albe la ferestre, brâu sub streașină, streșini din lemn cu LED între etaje (fiecare cu bifă), copertină de sticlă peste ușă, lamele verticale din lemn, jardiniere, trepte de intrare, număr de casă luminos, ușă de garaj din lemn.
- **Birou de lucru:** bibliotecă cu dulapuri și cărți, birou cu sertare, monitor și lampă, scaun ergonomic, colț de lectură.
- **Bucătărie și scară cu LED:** bandă LED sub corpurile suspendate și la plintă, insulă cu lamele de lemn pe spate, scară cu trepte în consolă luminată sub fiecare treaptă.
- **Grădină:** alee din dale prin iarbă, vatră de foc, canapea de exterior în L, spoturi încastrate în sol.
- **Modele noi (runda 5):** casă modernă cu etaj și streșini din lemn, casă cu acoperiș din tablă, casă cu acoperiș într-o apă, vilă clasică cu ferestre arcuite (`?sablon=etaj_modern`, `casa_tabla`, `casa_o_apa`, `vila_clasica`); casa cu grădină și casa mică au acum soclu de piatră, obloane și uși clasice.
- **Proiectele mele:** mai multe proiecte salvate în browser, cu miniatură, deschidere, dublare și ștergere; un șablon deschis devine proiect nou și nu-l înlocuiește pe cel curent.
- **Fișă client:** o pagină cu randarea 3D, planul, camerele și cantitățile de materiale, cu câmpuri pentru client și observații; se tipărește sau se salvează ca PDF.
- **Planșă de prezentare:** din fișa client, butonul „Descarcă planșa de prezentare” compune o singură imagine: casa văzută din față, dinspre intrare (camera trece de gard dacă e nevoie), apoi fiecare nivel randat de sus, mobilat și fără tavan, cu numele camerelor, suprafețele și cotele generale, plus lista camerelor.
- **Curte de lux (runda 6):** perete cu cascadă și bazin, pergolă de aluminiu cu lamele și LED, gard din lamele de lemn cu aplice și iederă, zid de grădină cu LED care spală zidul, zid cu nișe rotunde luminate, iaz cu nuferi, balansoar ou, felinare din ratan (pe jos și suspendate), pietre rotunde de călcat, bordură din pietriș alb, bandă LED pe marginea aleii, palmier, șezlong. Model nou: casă parter cu curte de lux luminată (`?sablon=curte_lux`).
- **Arhitectură de vilă (runda 7):** ramă portal în jurul fațadei (căptușită cu lemn, cu LED și spoturi), volum plin pentru placări (vopsea, piatră, lemn, beton), zid-lamă din piatră luminat de jos, lamele verticale de aluminiu, trepte plutitoare cu LED sub fiecare treaptă, tavan exterior din lemn cu spoturi pentru console. Modele noi: vilă modernă neagră cu etaj în consolă (`?sablon=vila_neagra`) și vilă albă contemporană cu ramă neagră (`?sablon=vila_alba`).
- **Porți în gard:** golurile pentru porți se calculează acum după poziția porții, așa că poarta nu se mai suprapune cu gardul.
- **Plan din poză (📐):** fotografiezi un plan (și unul desenat de mână) și Planora construiește pereții, camerele, ușile, ferestrele și mobila. Recunoașterea se face cu Gemini (cheia gratuită a utilizatorului, ținută doar în browser și trimisă doar la Google) sau fără cheie: instrucțiunea se copiază în Claude sau Kitty împreună cu poza, iar răspunsul JSON se lipește înapoi. Marginile apropiate se aliniază singure, camerele în L nu primesc perete între bucăți, pereții de pe contur se fac de 30 cm, iar lățimea casei, dacă o știi, corectează scara. Poza poate rămâne sub planul 2D (butonul „Poza planului”) ca să compari sau să desenezi peste ea. Dacă pe schiță lipsește o dimensiune (un perete, lățimea sau sensul unei uși), Planora întâi te întreabă: scrii răspunsul și Gemini citește din nou planul, sau apeși „Construiește oricum”. În varianta cu Claude / Kitty, instrucțiunea copiată le cere să te întrebe în chat înainte să dea JSON-ul.
- **Proiecte:** salvare automată în browser, anulare/refacere, export/import `.json`, galerie „Randările mele” (IndexedDB).

## Casa mea inteligentă (panou)

- **🏡 Casa inteligentă** (butonul din colțul vederii 3D) deschide un panou întunecat, ca un tablou de comandă: sus numele proiectului, ceasul, data și vremea (Open-Meteo, gratuit, fără cheie): orașul se ia după fusul orar al telefonului, iar 📍 folosește locația exactă a telefonului (rotunjită la ~1 km, păstrată doar în browser); fără internet scrie clar că vremea lipsește.
- În mijloc, **casa din proiect se rotește într-un glob luminos** pe un piedestal (36 de cadre randate rapid în jurul casei, `planora.orbitFrames()`).
- Un card pentru fiecare cameră din plan (iconiță după tipul camerei, suprafață, nivel, temperatură și umiditate de exemplu); apăsat, aprinde sau stinge lumina camerei (exemplu).
- **Clima** (țintă cu −/+, moduri răcire/automat/ventilație/încălzire), **Energie** (consum estimat pe oră, zi, săptămână, lună; panourile solare din instalații, dacă sunt), **Siguranță** (alarmă, uși blocate de mobilă din verificarea ușilor, uși, ferestre și senzori propuși).
- **Scene:** Acasă, Dimineață, Noapte, Plec de acasă, Film: schimbă ora și luminile din scena 3D (și globul se randează din nou); „Plec” pornește alarma și stinge luminile.
- Scenele schimbă proiectul (ora și luminile), deci se pot anula cu Ctrl+Z. Vremea vine de la api.open-meteo.com (vede doar orașul și adresa IP a browserului).
- ⛶ Ecran întreg, bun pe tabletă. Senzorii nu sunt conectați: valorile sunt de exemplu și scrie asta pe ecran. Setările panoului stau în browser (`planora-casa-smart`). Codul: `js/casa-smart.js`.

## Butoanele, aranjate (proiectul pe tot ecranul)

- În vederea 3D, butoanele stau în două bare care se deschid și se închid: **🧰 Instrumente** (Vedere: calitate înaltă, toate nivelurile, pereți tăiați, desface casa · Casa: instalații, verifică ușile, casa inteligentă · Ajutoare: magazine, voce) și **🎥 Cameră** (arată camera aleasă: perspectivă, de sus, interior, exterior, grădină).
- Pe calculator barele stau deschise (ții minte dacă le închizi); pe telefon și tabletă stau închise și se închid singure după ce alegi ceva, ca să rămână casa la vedere.
- Pe calculator, ‹ › de pe marginile proiectului ascund sau arată panoul de unelte (stânga) și cel de proprietăți (dreapta). Pe telefon panourile se închid și când atingi proiectul.
- **⛶** (lângă 2D / 2D + 3D / 3D) lasă doar proiectul pe tot ecranul, fără bara de sus și fără panouri; încă o apăsare le aduce înapoi. Aranjarea se ține minte în browser (`planora-ui`).

## Instalațiile casei și verificarea ușilor

- **🔌 Instalații** (butonul din colțul vederii 3D): din plan se calculează automat electricitatea (tablou lângă intrare, puncte de lumină, întrerupătoare lângă uși, prize pe pereții liberi, prize de blat în bucătărie, circuite separate pentru aragaz/cuptor, frigider, hotă, mașina de spălat, priză IP44 în baie), internetul (RJ45) și TV-ul (coaxial), apa rece și caldă (racord, boiler, câte o țeavă la fiecare obiect sanitar) și canalizarea (Ø50 / Ø110, cu pantă de 2%). Pe etaje: tablou de etaj și coloane.
- În 3D pereții și mobila devin transparente și se văd cablurile, țevile, prizele, robinetele și boilerul, în culori diferite; opțiunea „Apa curge” arată sensul apei. Pe plan apar simbolurile și traseele.
- **Cantități:** metri de cablu pe tip (NYM 3×1,5, 3×2,5, 3×6, 5×6, UTP, RG6), metri de țeavă (apă rece, caldă, PVC 50/110), prize, întrerupătoare, doze, circuite, sifoane, robineți, coturi; cu 10% rezervă.
- **Blocuri cu apartamente:** camerele comune (casa scării) despart apartamentele. Fiecare apartament are tabloul lui electric, contor de apă cu robinet general, distribuitor, centrală (sau boiler), contor de gaz și coloană de canalizare; tabloul general și coloanele blocului (curent, apă, gaz) sunt în casa scării.
- **Bucătăria:** chiuveta și plita se pun automat pe corpul de bucătărie, la cel puțin 60 cm una de alta; plita pe gaz are robinet de gaz cu mâner galben, priză de aprindere și detector de gaz sus, lângă tavan; plita electrică are circuit separat 3×6.
- **Gazul** (bifă „Gaz”): contor, țeavă aparentă pe perete sub tavan, robinet înaintea fiecărui aparat, centrală termică pe gaz. Fără bifă: plită electrică și boiler electric.
- **Detaliile de sub chiuvetă și din baie:** robineți colțar (rece, cald), furtunuri flexibile, baterie, sifon în formă de U și scurgerea care coboară în perete și sub podea; la WC robinet colțar, furtun la rezervor și racord Ø110; la duș baterie pe perete, bară, pară și scurgere cu sifon; la mașina de spălat robinet cu racord și scurgere la 60 cm; piesă de curățare la baza coloanei.
- **Atingi orice piesă în 3D** (țeavă, cablu, robinet, priză) și vezi ce este și cum se schimbă; fereastra Instalații are și „Cum se schimbă și se repară” (sifon, flexibil, robinet colțar, WC, duș, priză, siguranță, centrală și gaz).
- **Bucătăria separată de living:** butonul „Separă bucătăria de living” (în fereastra Instalații) pune un perete plin (nu se vede în bucătărie, mirosul rămâne acolo) și o ușă mică de 80 cm pe role, care alunecă pe perete spre partea cu loc liber: nu se deschide înăuntru sau în afară. Ușa se pune la capătul fără mobilă în cale. Blocul din șabloane o are deja.
- **Încălzirea:** mixt (pardoseală în baie, bucătărie și hol, calorifere în rest), doar calorifere sau doar pardoseală. Caloriferele stau sub cea mai mare fereastră, cu mărimea după necesarul de căldură (~100 W/m², 120 în baie), robinet termostatic și detentor, tur și retur de la centrală. Pardoseala are serpentine cu pas de 15 cm și distribuitor cu câte un circuit pe cameră. Se calculează și puterea centralei.
- **Panouri solare:** pe panta acoperișului cea mai apropiată de sud (după busolă), pe acoperișul într-o apă sau pe suporturi la 30° pe cel plat; până la 24 de panouri de 430 W. Traseul: panouri → cabluri DC → invertor → tablou, plus baterie (opțional) și contor bidirecțional; în fereastră apar kWp și producția estimată pe an.
- **Uși pe role din magazinele din Olanda** (grupul „Uși pe role și glisante”, verificate pe 12 decembrie 2026, datele în `js/usi-magazin.js`): netedă (CanDo Pure, Praxis), albă cu panouri (Pertura 5000/6100, Hornbach), cu geam industrială (CanDo Cover Glass, Praxis), Japandi (CanDo Elegant Flow, Praxis), oțel negru și sticlă (Pertura 2670, Hornbach), ușă care intră în perete (Eclisse Unico SD, Hornbach), ramă de aluminiu (IKEA SKYTTA) și ușa de hambar (Barndoor, Hornbach). Când selectezi ușa apare fișa ei: magazin, preț verificat, mărimi, culorile din magazin, tipul de geam (clar, mat, fumuriu), șina (simplă, cu roți cu spițe, modernă cu mască, ascunsă), partea în care alunecă, cum se montează și linkul spre produs.
- **🛒 Magazine (Olanda și Moldova):** butonul „Magazine” deschide produse reale pe categorii (tapet, lămpi și becuri, jaluzele și rulouri, tipuri de geam, uși, clanțe, dulapuri, masă și scaune, lavoar și oglindă, pardoseli), din IKEA, Praxis, GAMMA, Hornbach, JYSK Moldova și Supraten, verificate pe 12 decembrie 2026 (`js/magazine.js`). Fiecare are prețul (unde e pe site), detalii de montaj și link; „Pune în casă” îl aplică în camera sau pe fereastra selectată. Noi în editor: 6 modele de tapet (in, dungi, flori, geometric, ornamente, terrazzo) cu culoarea la alegere, rolă duo, plisse și rolă opacă, tipuri de geam la ferestre (dublu, HR++, triplu HR+++, mat, fumuriu). Pe voce: „tapet cu flori în dormitor”, „rolă duo gri”, „geam triplu”.
- **🎤 Voce:** butonul „Voce” din colțul vederii 3D: spui (sau scrii) ce să schimbi și se schimbă direct. Exemple: „pune gard din lamele spre vecini”, „gard viu în față”, „schimbă poarta auto cu una din lemn”, „bucătăria verde salvie”, „ușile pe role albe”, „clanțe negre”, „mânere negre la bucătărie”, „ferestre antracit”, „pardoseală linoleum în dormitor”, „pereții din living bej”, „fațada gri”, „acoperiș în patru ape cu țiglă”, „seara cu lămpile aprinse”, „adaugă o canapea în living”, „separă bucătăria”, „arată instalațiile”, „anulează”. Merg și mai multe într-o frază („… și …”). Fără cheie AI, frazele se înțeleg după cuvinte cheie (`js/voce.js`); cu cheia Gemini de la „Plan din poză”, AI-ul înțelege și fraze libere și întoarce aceleași acțiuni. Recunoașterea vocii merge în Chrome (și pe Android); în alte browsere scrii comanda. Planora îți și răspunde cu voce ce a schimbat („Gata. Bucătăria: verde salvie…”): cu vocea Glas Mihai din Cadru Studio (`../voce/spune.js`) dacă ai descărcat-o o dată în Glas Studio, altfel cu vocea browserului; se oprește din căsuța „🔊 Îți răspund cu voce” din fereastra Voce.
- **🚪 Verifică ușile:** în fața fiecărei uși, pe ambele părți, trebuie să rămână 90 cm liberi. Zonele libere sunt verzi, cele blocate roșii; butonul „Mută obiectele care blochează ușile” mută mobila cât mai puțin, în aceeași cameră. Liftul, coloanele, scările și șemineul doar se semnalează.
- **Sectorul ușii:** în planul 2D zona în care se rotește foaia fiecărei uși e colorată (albastru deschis). Când tragi o piesă de mobilier peste ea, sectorul se face roșu pe loc și scrie ce lovește ușa („Ușa lovește: Canapea”), fără să apeși vreun buton.
- **📏 Încape?** (în panoul obiectului selectat): scrii mărimile din magazin în cm, apeși „Verifică cu mărimile astea” și vezi dacă piesa intră în perete, se suprapune cu alt obiect, e lovită de ușă, blochează cei 90 cm din fața ușii și dacă trece culcată prin ușa camerei. Dedesubt, mereu: măsoară cu ruleta înainte de comandă.
- Cod: `js/instalatii.js` (`swingSectors`, `fitCheck`). Din consolă: `planora.instalatii()`, `planora.verificaUsi()`, `planora.reparaUsi()`, `planora.sectoareUsi()`, `planora.incape(id)`.
- Regulile sunt simplificate, pentru ofertă și prezentare: proiectul de execuție îl face un electrician / instalator autorizat.

## Realism (casă modernă, nu machete)

- `js/realism.js`: materiale PBR cu texturi procedurale și normal map (lemn, stofă cu fibre, piele, bumbac, marmură, piatră, inox periat, lac), cutii cu muchii rotunjite, perne bombate, frunze cu nervură.
- `js/furniture.js`: 36 de piese de mobilier refăcute cu geometrie rotunjită (canapele, fotolii, pat cu plapumă, mese, scaune, bucătărie, baie, plante, lămpi, tablouri, covoare).
- Uși interioare cu foaie cu panouri în relief, ancadrament pe ambele fețe, clanță de inox și balamale; plinte albe pe pereții dinăuntru.
- Interior mai luminos (lumină ambientală și expunere crescute când camera e în casă).

## Modele schimbabile și produsele din magazin

- **Schimbă modelul:** selectezi un obiect (lampă, stâlp, copac, flori, piscină, canapea, scaun, masă, poartă etc.) și apeși pe alt model din galerie; îl înlocuiește pe loc. Familiile sunt în `FAMILIES` din `js/catalog.js`.
- **Mânere:** 16 modele pentru uși (clanțe, pătrate, butoane, bare) și 8 pentru bucătărie/dulapuri (bare, butoane, profil, fără mâner), cu opțiunea „Aplică la toată bucătăria”.
- **`magazin.json`:** aici pui culorile și produsele actuale din magazin (fațade de bucătărie, faianță, culori de uși/ferestre, vopsea). Editezi doar acest fișier; aplicația le arată automat în panou, fără modificări de cod.
- **Magazine din România (Altex, Hornbach.ro), prețuri în lei:** în 🛒 Magazine, filtrul 🇷🇴 arată saune (interior, compactă neagră, butoi de grădină, kit „fă-o singur”), chiuvete de bucătărie din granit și sifoane, mașini de spălat (și coloană cu uscător), oglinzi mari cu LED, dulap de baie suspendat și duș cu hidromasaj. Fiecare produs se pune în camera potrivită (saune și duș în baie, chiuvete în bucătărie). Modelele 3D noi sunt în `js/furniture8.js`.
- **Toate categoriile din meniul Altex (180 de modele 3D noi, câte 5 pe familie):** Smart Home (camere de supraveghere, senzori, sonerii și interfoane, alarmă și termostat), Electrice (tablou, power station, prelungitor, stabilizator, baterie de casă), lampadare și proiectoare, panouri solare (pe sol, pentru apă caldă, invertor, baterie, stație de încărcare mașină), atelier (banc, panou de scule, compresor, generator, scară), dispensere, uscătoare de mâini, accesorii baie, seifuri, cutii poștale, cuiere, pantofare, băncuțe de hol, console, mese de machiaj, rafturi pentru sticle, biblioteci, polițe, comode, lumânări, vaze, oglinzi, tablouri, ceasuri, rame foto, paravane, cutii de depozitare, hamace, căsuțe de grădină, lăzi, umbrele, grătare și mașini de tuns iarba. Modelele sunt în `js/furniture9.js` (tabelul `FAM`); se schimbă între ele din galeria de modele, iar în 🛒 Magazine fiecare are numele categoriei de pe Altex.ro. Obiectele de afară se pun automat în grădină, unul lângă altul.
- **Instalații pentru obiectele noi:** sauna primește circuit separat 16 A cu diferențial; coloana mașină + uscător primește două prize; dulapul de baie cu lavoar primește apă caldă, rece și scurgere. Pe voce: „pune o saună în baie”.
- **Desface casa:** butonul 🧩 separă acoperișul, etajele și parterul pe verticală.

## Ce e simulat sau lipsește față de Cedreo

- Randarea nu e fotorealistă cu ray tracing în cloud: e o randare WebGL în browser, îmbunătățită prin acumulare de cadre.
- Mobilierul e modelat din forme simple, nu un catalog de mii de modele 3D.
- Fără conturi, plăți sau proiecte în cloud: prețurile de pe pagină sunt orientative și butoanele duc în editor.
- Fără import din CAD; planul din poză e recunoscut de AI și trebuie verificat (camerele ies dreptunghiulare); pe scări nu se urcă efectiv în modul persoană (se schimbă nivelul cu butoanele).
- Cantitățile de materiale sunt estimări fără pierderi și fără fundație.

## Viteză

Măsurat cu Chromium pe o conexiune 4G lentă simulată (1,6 Mbit/s, 150 ms latență), cu fișiere comprimate gzip ca pe GitHub Pages:

| | înainte | acum |
|---|---|---|
| Pagina de prezentare pe mobil (încărcare completă) | 2,2 s, 382 KB | 0,5 s, 45 KB |
| Pagina de prezentare pe desktop | 3,7 s, 659 KB | 0,8 s, 99 KB |
| Editorul (încărcare completă) | 2,5 s, 20 de cereri | 2,0 s, 7 cereri |
| Vederea 3D în repaus, 5 secunde | ~300 de cadre | 2 cadre |

Ce s-a schimbat: imagini WebP în două mărimi (800 px și 1600 px), fiecare limbă într-un fișier separat (`js/lang/xx.js`, generat cu `node randare-3d/tools/lang-build.js` din `js/i18n-dict.js`), modulele pentru umbrele de contact se descarcă doar când e nevoie de ele, iar vederea 3D se desenează doar când se schimbă ceva.

## Imaginile din galerie

Toate imaginile din `galerie/` sunt generate cu editorul (`window.planora.renderPhoto`). Pagina folosește versiunile `.webp`; fișierele `.jpg` rămân ca sursă. Motorul 3D, three.js r160, e inclus în `vendor/` (licență MIT).

## Modele schimbabile (cel puțin 5 la fiecare detaliu)

- **Mobilă:** 26 de familii (canapele, fotolii, mese, scaune, toalete, lavoare, dușuri, căzi, hote, frigidere, copaci, flori, piscine, porți, garduri, bănci, umbrare...). Selectezi un obiect și apeși pe alt model din aceeași familie — se schimbă pe loc, păstrând poziția.
- **Uși:** 12 uși de intrare moderne (lamele, labirint, fagure, grilă, chevron, curbe, oțel perforat...), 13 uși de interior (moderne, shaker, rustice, de hambar, loft, franțuzești...) și 6 porți de garaj. Cod în `js/openings.js`.
- **Geamuri:** 14 modele + perdele (voal, draperii, jaluzele, rolă, lemn) pe partea de interior.
- **Bucătării:** 6 aranjamente cu dimensiuni (liniară, L, U, U cu bar, cu insulă, paralelă) și 6 băi (de la 2,10 × 1,20 m până la spa) — selectezi camera și apeși „Aranjează bucătăria / baia”. Cod în `js/layouts.js`.
- **Grădină:** 6 pachete (curte cu piscină 8 × 6 m, mediteraneană, modernă, japoneză, cottage, tropicală) din tab-ul „Grădină”.
- **Dormitor:** 7 paturi (clasic, platformă, cu sertare, box spring, fier forjat, capitonat, simplu), 6 dulapuri (alb lucios, glisant, cu sticlă, cu mânere din lemn, dressing deschis) plus „Pat cu dulapuri încastrate" (4,2 × 2,3 m), 6 noptiere. Cod în `js/furniture7.js`.
