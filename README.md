# Cadru Studio

Studio video în română care merge direct în browser. Faci video-uri pentru canale YouTube fără prezentator.

**Adresa:** https://igorturcanu.github.io/cadru-studio/

## Ce face

- **Creează:** scenariu → voce → fundal → opțiuni, apoi „Generează video” construiește montajul scenă cu scenă.
- **Anatomie 3D (izometric):** stil de fundal în Creează și în Montaj. Un obiect 3D desenat ca o schemă tehnică se rotește încet pe o masă cu grilă; obiectul se alege după textul scenei (satelit, router/Wi-Fi, placă video, casă, server/cloud, telefon/NFC, televizor), altfel un mecanism cu roți dințate. Se alege singur când apeși o idee de clip explicativ.
- **Psihologie de marketing etică:** titlurile, scenariile (cârlig și final) și textele de publicare urmează aceleași reguli (`PSIH_ETIC`): curiozitate reală, cifre adevărate, beneficiul omului întâi; fără urgență falsă, cifre inventate sau clickbait. Fabrica (`tools/fabrica.py`) are aceleași reguli pentru titlu și descriere.
- **Montaj:** încarci, lipești sau imporți din link filme, poze și audio. Le pui pe timeline, le tai și adaugi text (subtitrare, titlu, karaoke), filtre, zoom, voce și muzică. Exporți video WebM sau MP4.
- **Agenți:** o echipă de agenți AI (Scenarist, Regizor, Casting, Design de producție, Colorist, Compozitor, agenți de scenă, Tranziții, Montajist, Finisare 4K, Publicare, plus agenți personalizați) care lucrează în paralel din aceeași memorie, își spun ce s-a schimbat și pun filmul pe timeline. Tu dai note fiecăruia și aprobi rezultatele.
- **Efecte:** efecte de culoare (Oră de aur, Albastru rece, Culori vii, Visător, Film decolorat, Noir, alb-negru, sepia), mișcări (zoom înăuntru/în afară, panoramări) și tranziții (fade prin negru, flash alb, tăietură).
- **Video AI 4K:** clipuri generate cu Gemini Omni Flash, Kling 3.0, Seedance 2.5, Veo 3.1 sau Grok Imagine 1.5, crescute la 4K.
- **Export 4K:** Montajul exportă la 720p, 1080p sau 4K (3840×2160).
- **Miniaturi:** editor de thumbnail 1280×720, salvat ca PNG.
- **Proiecte:** se salvează în browser (IndexedDB), cu tot cu fișiere.
- **Ghid:** fiecare buton explicat.

Totul rulează local, în browser. Fișierele nu pleacă de pe dispozitiv.

## Claude vizionează video de pe YouTube (/watch)

În `.claude/skills/watch/` e skill-ul `/watch` (din [bradautomates/claude-video](https://github.com/bradautomates/claude-video), MIT). În Claude Code, în acest repo, scrii `/watch <link YouTube> <întrebarea ta>` și Claude „vizionează” videoul: cadre + transcript, sau Gemini dacă pui o cheie gratuită. Detalii în [`.claude/skills/watch/SURSA.md`](.claude/skills/watch/SURSA.md).

## AI pe site-ul tău (cheia Groq)

În tabul **Scenarii → 🔑 Cheia ta AI (Groq)** pui cheia ta Groq (`gsk_…`) și alegi modelul. Apoi „Scrie scenariul”, „5 idei de titlu” și „Împarte cu AI” merg direct pe GitHub Pages, fără claude.ai. Cheia se păstrează doar în browserul tău (localStorage) și se trimite doar la `api.groq.com`. Nu o pune niciodată în cod sau în repo.

În claude.ai, aceleași butoane folosesc Claude. Bifa „Folosește Groq și în claude.ai” forțează Groq și acolo.

## Agenți (echipa de producție)

Fila **Agenți** pornește o echipă de agenți, fiecare cu o singură treabă. Un dirijor simplu pornește în paralel fiecare agent ale cărui dependențe sunt gata (de ex. Casting, Design de producție, Colorist și Compozitor pornesc împreună după Scenarist; agenții de scenă își împart scenele). Toți citesc **Memoria comună** (personaje, locuri, stil, reguli). Când un agent refăcut e aprobat, cei care depind de el sunt marcați „de refăcut” și apare un mesaj în **Discuția echipei**. Cu „Aprob eu fiecare rezultat”, nimic nu merge mai departe fără „✓ Aprobă”.

- Agenții care scriu folosesc Claude (în claude.ai) sau cheia Groq din Scenarii; fără AI, echipa împarte ideea în fraze și caută poze/muzică.
- Cadrele scenelor: poze gratuite din Openverse (cu credite) sau clipuri AI prin modelul ales în Video AI 4K (costă la fal.ai; o scenă deja făcută nu se regenerează decât la cerere).
- Montajistul pune totul pe timeline cu titlu, subtitrări, efectul de culoare, mișcări și tranziții; Finisarea pune exportul pe 4K și spune ce surse sunt sub 4K.
- Fiecare departament are agentul lui: Scriere, Regie, Imagine, Sunet, Post-producție, Miniaturi (miniatura din cea mai bună poză), Publicare, Calitate și Arhivă (salvează proiectul în Proiecte).
- **Controlul calității** folosește aceleași praguri ca `tools/fabrica.py` (`claritate`, `controleaza_piese`): agenții de scenă resping singuri pozele întunecate, neclare, spălăcite sau cu ceață; **Controlorul de calitate** verifică la final pozele (și dublurile, rezoluția, forma), muzica (volum, pauze de peste 3 s, distorsiuni, repetări), montajul, exportul, textele și miniatura, dă un scor și „↻ Refă ce a picat”. După export, Montajul verifică și fișierul (rezoluție, durată, sunet).
- **🏭 Tema zilei din fabrică** ia tema, titlul, descrierea și etichetele din `program-fabrica.json` și avertizează dacă `fabrica/istoric.json` arată că fabrica a făcut-o deja.
- Echipa, memoria și discuția se păstrează în browser (`localStorage`, cheia `cadru-echipa`); pozele și clipurile nu, se refac după reîncărcare.

## Video AI 4K (Gemini Omni Flash, Kling 3.0, Seedance 2.5, Veo 3.1, Grok Imagine)

Fila **Video AI 4K** generează clipuri AI și le pune direct în Materiale. Toate modelele merg prin [fal.ai](https://fal.ai), cu cheia ta (păstrată doar în browser, trimisă doar la `queue.fal.run`).

| Model | Endpoint fal.ai | Ce iese |
|---|---|---|
| Gemini Omni Flash 1.2 | `google/gemini-omni-flash/v1.2/text-to-video`, `google/gemini-omni-flash/image-to-video` | 360p–4K, 3–15 s, sunet |
| Kling 3.0 Pro | `fal-ai/kling-video/v3/pro/text-to-video`, `.../image-to-video` | 1080p, sunet |
| Kling 3.0 4K | `fal-ai/kling-video/v3/4k/text-to-video`, `.../image-to-video` | 4K nativ (~$0.42/s) |
| Seedance 2.5 | `bytedance/seedance-2.5/text-to-video`, `.../image-to-video` | 480p/720p, până la 30 s, sunet |
| Seedance 2.5 Flash | `bytedance/seedance-2.5/flash/text-to-video` | 480p/720p, ieftin |
| Veo 3.1 | `fal-ai/veo3.1`, `fal-ai/veo3.1/image-to-video` | 720p–4K, până la 8 s |
| Grok Imagine 1.5 (xAI) | `xai/grok-imagine-video/v1.5/text-to-video`, `.../v1.5/image-to-video` | 480p–1080p, până la 15 s, cu sunet |

- **Costă bani:** generarea (per secundă, plătită la fal.ai) și „4K cu AI” (`fal-ai/bytedance-upscaler/upscale/video`, `target_resolution: 4k`).
- **Gratuit:** „4K local” (redesenare la 3840×2160 în browser), exportul din Montaj la 4K (selectorul „Export 4K” din antet) și „Fă promptul mai bun” cu cheia Groq.
- Opțiunile (durată, format, rezoluție) se citesc live din schema modelului pe fal.ai când browserul o poate încărca; altfel se folosesc valorile de mai sus. În „Avansat” poți schimba endpointul și adăuga parametri JSON.
- **▶ Totul automat:** din câteva fraze face scenele, clipurile, muzica gratuită, titlul și descrierea, le pune pe timeline și pornește exportul 4K. Durata poate fi „doar scenele”, 10 minute, 1 oră sau 3 ore (clipurile se repetă în buclă).
- **Local, gratuit: ComfyUI** (de ex. MiniMax H3 sau Wan pe placa ta video ori pe un server GPU închiriat). Pornești ComfyUI cu `--enable-cors-header`, pui `{{PROMPT}}` în promptul pozitiv, exporți workflow-ul cu Workflow → Export (API) și îl încarci în filă. Cadru trimite scenele la `/prompt`, așteaptă în `/history` și ia video-ul din `/view`.
- **Video de 3 ore în 4K, rapid:** `python3 tools/ai_video_4k.py loop a.mp4 b.mp4 … --music muzica.mp3 --hours 3` repetă clipurile și muzica fără re-encodare, deci durează minute, nu ore. Exportul din browser merge în timp real (3 ore durează 3 ore).
- **Regizor AI (gratuit cu Groq):** scrii câteva fraze, primești 3–10 scene cu prompt complet și mișcare de cameră. Le generezi aici sau copiezi prompturile în site-uri cu credite gratuite (ex. Digen AI, care nu are API) și încarci clipurile înapoi.
- Pe calculator: `tools/ai_video_4k.py` (`gen`, `upscale`, `join`), cu `FAL_KEY` în mediu.

### Mărire gratuită la 4K (`tools/mareste_4k.py`)

Fără cont și fără plată. Două metode:

- `ffmpeg` (implicit): deband pentru cer și apă, lanczos, claritate adaptivă `cas`, granulație fină. Rapidă (pe 4 nuclee, ~0,12× timp real la 4K).
- `ai`: Real-ESRGAN General x4v3 (BSD-3, ONNX publicat de Qualcomm AI Hub, verificat prin sha256), pe procesor cu `onnxruntime`. `--ai-viteza fin` (implicit, ~23 s/cadru pe 4 nuclee, cel mai clar: la proba pe valuri claritatea a urcat de la 31 la 49 față de ffmpeg) sau `rapid` (~7 s/cadru, la probă n-a fost mai clar decât ffmpeg); `--amestec 0.7` păstrează 30% din clipul original ca imaginea să nu pară pictată. Potrivită pentru clipuri scurte care apoi se pun în buclă.

```
python3 tools/mareste_4k.py mareste clip_1080p.mp4 -o clip_4k.mp4
python3 tools/mareste_4k.py mareste clip.mp4 --metoda ai -o clip_4k_ai.mp4
python3 tools/mareste_4k.py verifica clip_4k.mp4      # 3840x2160 (sau 2160x3840), maxrate >= 8M citit din fișier, claritate
python3 tools/mareste_4k.py compara clip.mp4 clip_4k.mp4 clip_4k_ai.mp4 -o foaie.png
```

- Regula canalului: refuză `--maxrate` sub 8M; implicit 20M.
- Fabrica: `--mareste-clipuri` (sau `FABRICA_MARESTE=da`) primește și clipuri Pexels/Pixabay 1080p și le mărește înainte de montaj; fără el, totul rămâne ca înainte (doar 4K nativ). Fotograful: `--mareste-clipuri`.
- Poze: `python3 tools/mareste_4k.py poza poza.jpg -o poza_4k.jpg` (Real-ESRGAN, tăiată la 16:9 sau 9:16; fără onnxruntime trece pe lanczos).
- Teste: `python3 tools/test_mareste_4k.py` și `python3 tools/robot_4k.py --test`.

### Robotul 4K (`tools/robot_4k.py`, `.github/workflows/robot-4k.yml`)

Un singur robot, gratuit, pentru poze ȘI video 4K:

1. generează poze pe o temă (robotul foto: FLUX gratuit, rezervă poze reale), sau ia pozele tale (`--poze-gata dosar/`);
2. le mărește la 3840×2160 (vertical 2160×3840) cu Real-ESRGAN;
3. face din primele clipuri 4K cu apropiere lentă, fără tremur (efecte de tablou viu doar la cerere, `--efect auto`), maxrate 20M;
4. opțional mărește la 4K și clipul tău (`--clip fișier` sau link direct https; nu YouTube/TikTok);
5. verifică tot (mărimea pozelor, ffprobe pe clipuri) și scrie `raport.json`.

```
python3 tools/robot_4k.py --tema "lac de munte la răsărit" --poze 6 --clipuri 2 --dir iesire_4k
python3 tools/robot_4k.py --clip clip_1080p.mp4 --metoda ai --secunde-clip 8 --dir iesire_4k
```

Pe GitHub: Actions → **Robotul 4K** → Run workflow (sau Meșter → Roboți). Rezultatul stă la „Artifacts” 7 zile. Depozitul e public: nu pune linkuri private. Pe procesorul GitHub: o poză AI ~3 s, un clip de 15 s din poză ~1–2 min, AI pe clip ~23 s/cadru (de aceea max 10 s).

## Voce: Glas Studio (studio audio în română)

Fila **Voce** (și separat la `/voce/`) este un studio audio original, cu instrumentele unui site ca ElevenLabs, în română, care rulează în browser:

- **Text în voce:** Piper, vocea românească „Mihai” (CC0, folosire comercială liberă), plus voci CC0/domeniu public în engleză, germană, spaniolă, italiană, franceză, rusă, ucraineană și maghiară. Fără cheie; prima dată descarcă vocea (~63 MB) de pe huggingface.co și o păstrează în browser. Viteză, expresivitate, pauze, „stiluri” (ton grav/tânăr), texte lungi pe paragrafe, WAV.
- **Șabloane și vocile mele:** 6 șabloane de text cu setări (documentar, poveste, meditație, reclamă, intro de canal, știre); timbru (cald/clar/radio) și spațiu (cameră/sală); setările se salvează sub un nume (`glas-voci-mele` în localStorage). Fiecare voce are și **⬇ SRT** (timp pe fiecare frază, cuvintele împărțite după lungime).
- **În Cadru → Creează → Voce → „🗣️ Voce Glas”:** fiecare scenă e citită cu vocea aleasă (Mihai sau o voce salvată), scena durează cât vorbirea, iar cu Subtitrări pornite pista primește subtitrări karaoke (`S.subs`), fără Groq. Codul comun e în `voce/sunet.js`.
- **Schimbă vocea:** mai gravă/subțire (WSOLA, fără schimbarea vitezei), copil, uriaș, robot, extraterestru, telefon, radio, sală, peșteră, ecou; „Citit de AI” = transcriere Groq + citire Piper.
- **Clonare voce:** doar cu acord: fraza de acord înregistrată, mostra curățată și fișa acordului. Clonarea se face în ElevenLabs (plătit) sau cu OpenVoice V2 (MIT) local; XTTS/F5 sunt necomerciale.
- **Dublaj:** Groq Whisper → traducere Groq (`openai/gpt-oss-120b`) → Piper, pus la momentele originale, cu fundalul original opțional.
- **Transcriere:** Groq Whisper (TXT, SRT) sau dictare live din browser.
- **Efecte sonore** sintetizate (ploaie, vânt, valuri, foc, pârâu, tunet, whoosh, zgomot roz/maro…) și căutare Openverse cu licențe comerciale.
- **Curăță vocea:** filtre, scoate bâzâitul de 50 Hz, poartă de zgomot, compresor, normalizare.
- Cheia Groq e aceeași ca în Cadru (`cadru-groq-key`, doar în localStorage). Butonul **＋ În video (Cadru)** pune sunetul pe pista Voce (`window.cadruAddVoice`).
- Biblioteci în `voce/vendor/`: onnxruntime-web 1.18 (MIT), piper-phonemize + espeak-ng (GPL-3, sursa: github.com/espeak-ng/espeak-ng). Pentru agenți: `window.glas`.

## Muzică (generator de muzică instrumentală)

Fila **Muzică** (și separat la `/muzica/`, instalabilă pe telefon ca aplicație) compune muzică direct în browser, fără cont:

- 119 stiluri și 62 de instrumente pe 6 piste (acum și chitările, harpa, clavecinul, koto, sitar, țambal, care lipseau din liste), plus 9 seturi de tobe; tempo, tonalitate, 15 scări, energie, volum pe pistă, reverb, fade.
- **8 instrumente reale înregistrate** (★): pian de concert (Salamander, stereo), chitară, harpă, vioară, violoncel, contrabas, flaut, corn (VSCO 2, CC0). Sample-urile sunt în `muzica/samples/` (vezi `CREDITE.md`).
- 17 sunete de natură și frecvențe 174–963 Hz plus binaurale.
- **Mastering automat** la −14 LUFS (standardul YouTube) sau −18 LUFS pentru somn.
- **Buclă perfectă** (se reia fără cusătură) și buclă repetată până la **10 ore**.
- **Piste separate (stems)**, **certificat de licență** cu ID și **pachet YouTube** (titlu, descriere, etichete, în engleză sau română).
- **Echipa muzicală (agenți)**: scrii tema (ex. „ploaie într-o pădure de pini, pian lent pentru somn, 10 minute”) și apeși „Pornește echipa”. Producătorul alege stilul, Compozitorul tempo-ul, gama și melodia, Aranjorul instrumentele (și scoate tobele la piesele liniștite), Sunetistul natura și frecvențele, Inginerul masteringul și durata. Controlorul de calitate ascultă începutul, mijlocul și finalul: volum (LUFS), vârfuri, pauze, stereo, natura față de muzică (~12 dB sub), forma piesei (de câte ori revine refrenul), varietatea melodiei, buclele și durata. Ce pică trimite înapoi la agentul care repară (de 2 ori, automat). „↻ Altă variantă” păstrează stilul și face altă melodie; „🏭 Tema zilei din fabrică” ia tema din `program-fabrica.json`.
- **Mastering pe toată piesa:** la descărcare, piesa e randată întreagă, măsurată (LUFS) pe toată lungimea și adusă exact la țintă (−14 sau −18), cu un limitator blând.
- **Piese diferite legate (1–3 ore):** în „Buclă / durată lungă”, opțiunea „Piese diferite legate” face 1–3 ore din piese de ~10 minute, fiecare cu altă melodie (alt seed, altă tonalitate dacă e „auto”), fiecare cu masteringul ei, legate lin în 8 s. Nu e o buclă repetată. Echipa de agenți o alege singură pentru teme de peste 10 minute.
- **🎼 Lyria (Google):** în Echipa muzicală, agenții scriu promptul din temă, Lyria compune piesa (Lyria 3 Pro, Clip, 3.5 sau 4), apoi natura și frecvența aleasă se pun sub ea la 12 dB, masteringul se face pe toată piesa, iar Controlorul verifică volumul, vârfurile și pauzele. Mai multe piese se leagă lin. Merge cu cheia Gemini a utilizatorului, salvată doar în browser (localStorage `cadru-gemini-key`), cu facturarea pornită în Google AI Studio (Lyria nu are nivel gratuit). Test fără cost: `LYRIA_MOCK_MP3=piesa.mp3 node .claude/skills/run-cadru-studio/muzica-lyria.cjs mock`.
- **🎼 ACE-Step 1.5 (gratuit):** model open source asemănător cu Lyria (licență MIT, muzica se poate folosi comercial). Rulează pe serverul oficial gratuit `ACE-Music/Ace-Step-v1.5` de pe Hugging Face (ZeroGPU), apelat direct din browser. Utilizatorul pune tokenul lui gratuit Hugging Face (doar în localStorage `cadru-hf-token`). Folosește promptul scris de agenți, apoi aceleași etape ca la Lyria: legare, natură + frecvență, mastering pe toată piesa, control. Instrumental sau cu versuri. Test: `ACE_MOCK_MP3=piesa.mp3 node .claude/skills/run-cadru-studio/muzica-acestep.cjs mock` (`real` încearcă serverul adevărat).
- **Agenții care învață (Lyria și ACE-Step):** *Maestrul de prompturi* scrie prompturi detaliate (instrumente, interpretare umană, structură, dinamică, sunetul înregistrării) după atmosfera temei. *Agentul de sunet* face ce face un inginer de studio: taie sub 30 Hz, îndulcește asprimea de la 3 kHz, adaugă „aer”, compresie blândă 2:1, sală (reverb) după atmosferă și puțin mai multă lățime stereo. *Caietul de rețete* (localStorage `cadru-retete`): „👍 Îmi place” sub o piesă păstrează rețeta, iar la teme cu aceeași atmosferă Maestrul pornește de la ea.
- **Fabrica de muzică gratuită pe Google Colab:** `tools/ace_step_colab.ipynb` rulează ACE-Step 1.5 pe placa gratuită T4: scrii temele, câte piese (până la 10 min fiecare), apoi leagă piesele bune într-o piesă lungă (ex. 3 ore) la −14 LUFS, în Google Drive › Fabrica-muzica. Controlul pieselor e ca la fabrică (fără tăceri peste 3 s, volum peste −45 dB).
- „＋ În video (Cadru)” pune melodia în Materiale; „Descarcă” dă WAV, MP4 (AAC) sau WebM (Opus).
- **Studio AI cu abonament**: generări cu voce și versuri, pe credite (Gratuit, Creator 5 €, Pro 12 €, pachet 3 €). Serverul e în `muzica/server/` și pornește după pașii din [muzica/server/README.md](muzica/server/README.md).

Mostre de un minut în `muzica/mostre/`.

## AI Personal: ce merge unde

- **Pe orice site (gratuit):** căutare poze și muzică cu licență liberă (Openverse) și imagini AI rapide (Pollinations), cu buton „＋ În Materiale”.
- **Doar în claude.ai, cu conectorul AI Personal:** imagini 8K și melodii generate (costă bani).

## Meșter (asistent de programare în română)

Aplicația `mester/` (https://igorturcanu.github.io/cadru-studio/mester/): chat de programare cu instrumente (citește, scrie, editează, caută, terminal cu JavaScript, sarcini, subagenți, întrebări), moduri de aprobare, comenzi slash, memorie `MESTER.md`, revenire la un mesaj, istoric și GitHub (aduce un depozit, trimite pull request). Modele gratuite: Gemini (cheie din AI Studio), OpenRouter `openrouter/free` sau demo fără cheie. Detalii în `mester/README.md`. Link și din bara Cadru: „Meșter (cod)”.

## Planora 3D (randări 3D pentru case)

În folderul `randare-3d/` e un sait separat: pagină de prezentare și editor de plan 2D/3D cu randări foto și vederi 360°. Detalii în [randare-3d/README.md](randare-3d/README.md).

## Depou Video (filmările tale, păstrate pe tabletă)

În folderul `depou/` e o aplicație separată: https://igorturcanu.github.io/cadru-studio/depou/
Copiezi filmările de pe tabletă într-o bibliotecă cu dosare, note, căutare și player. Fișierele rămân pe tabletă
(memoria privată a browserului), fără cont și fără internet. Alegi o limită (implicit 25 GB); când o depășești,
aplicația îți propune să ștergi cele mai vechi filmări, în afară de cele marcate cu ★. Butonul „Trimite” le dă
mai departe prin WhatsApp, e-mail etc. Se poate instala pe ecranul principal (Chrome → „Adaugă pe ecranul de pornire”).
Atenție: dacă ștergi datele site-ului din Chrome, se șterg și filmările.

## Site-ul canalului (canal/)
Pagina publică a canalului „Sounds and Dreamscapes”: https://igorturcanu.github.io/cadru-studio/canal/
- Un singur buton mare de abonare, playerul de somn cu temporizator (muzica se stinge singură în ultimul minut), videoclipurile pe nevoi (somn, studiu, meditație, apă, 3 ore), engleză/română.
- „Ce spun ascultătorii”: doar comentarii **reale** de pe YouTube, alese de robot (fără linkuri, reclame sau critici, nu ale canalului). Nimic inventat. Un comentariu nedorit se ascunde punând id-ul lui în `canal/ascunse.txt`.
- Robotul `tools/canal_site.py` (workflow „Site canal”, lunea) ia videoclipurile noi din RSS (fără cheie). Pentru comentarii și abonați are nevoie de secretul `YT_API_KEY` (cheie gratuită YouTube Data API v3). Fără material de sărbători.

## Robotul YouTube (`tools/robot_youtube.py`, gratuit)
Ajutorul pentru condusul canalului „Sounds and Dreamscapes”, învățat din cele 13 infografice trimise de Igor (structura clipului, psihologia miniaturilor, lista SEO cu 15 pași, nișe, primii 1000 de abonați, montaj, retenție, monetizare, algoritmi, ora de publicare, „YouTube vechi vs 2026”, cum lucrează YouTube). Fiecare lecție e adaptată la muzică relaxantă și are un verificator în cod; manualul complet e în [agenti/robot-youtube.md](agenti/robot-youtube.md).
- **De pe telefon:** issue `YouTube: audit` (raportul), `YouTube: titlu <titlul tău>` (notă 0–100 + 3 variante + numele fișierului), `YouTube: texte` (lipești tot texte.txt: capitole, hashtag-uri, etichete, eticheta AI, comentariul fixat, postarea în Comunitate), `YouTube: calendar`, `YouTube: idei`, `YouTube: comentarii`, `YouTube: lecții`, `YouTube: unelte`. Sau caseta „📺 Robotul YouTube” din Cadru Studio › Videoclipuri, ori „Asistent: fă un audit al canalului”.
- **Singur, lunea** (după „Site canal”): raportul săptămânii în issue-ul „📺 Robotul YouTube: săptămâna” — ce ai de făcut, fișa celor 5 factori ai algoritmului, clipurile pe lista SEO, calendarul (marți și vineri 20:00, Shorts miercuri și duminică), idei noi fără sărbători, lecția săptămânii.
- **Pe calculator:** `--miniatura m.jpg --foaie f.jpg` (mărime, greutate, contrast, subiect, aglomerare, text citibil pe telefon + foaia la 3 mărimi), `--video clip.mp4` (muzică din prima secundă, fără negru, fără pauze de liniște, ritmul trecerilor, tăria LUFS, vârfuri), `--pin m.jpg --titlu-pin "…" --out pin.jpg` (poză 1000x1500 pentru Pinterest, cu descriere).
- **Cheia gratuită `YT_API_KEY`** (aceeași ca la site-ul canalului): Google Cloud Console → proiect nou → „YouTube Data API v3” → Enable → Credentials → Create API key (restricționează-o la YouTube Data API v3) → GitHub › Settings › Secrets › Actions › `YT_API_KEY`. Cu ea robotul vede abonații live, comentariile fără răspuns (scrie ciorne) și clipurile-surpriză ale nișei. Fără ea merge tot restul.
- Nu publică, nu răspunde la comentarii și nu schimbă nimic pe YouTube: dă liste și ciorne, Igor apasă. Testele: `python3 tools/robot_youtube.py --verifica`.

## Pași următori

- Server mic pentru import din linkuri care nu permit descărcarea directă
- Voce AI și imagini de stoc puse automat pe scene
- Conturi și proiecte sincronizate între dispozitive

Un singur fișier: `index.html`, fără build.

## Aspect: Crom, Neon sau Simplu

Lângă „Export” e alegerea aspectului: **✨ Crom** (implicit: negru adânc, rame metalice, butoane aurii, titluri cromate), **💠 Neon** (cyan, violet, roz) sau **Simplu** (aspectul vechi). Alegerea rămâne în browser (`cadru-skin`). Crom și Neon sunt întunecate; tema luminoasă (◐) le oprește.

## Asistentul de montaj (tehnici ca în CapCut, făcute de noi)

În Montaj, sus: scrii ce vrei sau apeși un buton. Știe: **cârlig în 3 s** (zoom rapid, whoosh, text pop; în dreapta vezi dacă începutul e bun), **tăieturi pe ritm** (BPM din melodia de pe pista Muzică), **zoom rapid (punch-in)** și **puls pe ritm**, **efecte sonore** sintetizate în browser (whoosh, pop, clic, bum, ding; intră în export), **text animat** (pop, cuvânt cu cuvânt, mașină de scris, urcă), **viteză** 0,25×–4× pe filme, **cadru înghețat**, **tăiere la N secunde** pentru Shorts. Ce nu înțelege trimite la AI (cheia Groq) ca să-l transforme în comenzi. **💬 Subtitrări din voce**: vocea de pe pista Voce (sau sunetul filmului selectat) merge la Groq Whisper (`whisper-large-v3-turbo`, cheia gratuită a utilizatorului, bucăți WAV 16 kHz de 10 min); rândurile scurte apar pe video cu cuvântul rostit evidențiat. **📦 Pachet pentru CapCut**: un .zip cu fișierele folosite, `montaj.txt` (ordinea, tăieturile, viteza, textele), `subtitrari.srt` și creditele, ca să continui în CapCut sau alt editor (CapCut nu are API oficial). Pentru agenți: `window.cadruMontaj` (`S`, `op`, `asistent`). Test: flow `montajpro`.

## Galerie + agenții Fotograf și Clipuri

- Tab-ul **Galerie** caută poze și clipuri video 1080p / 4K / 8K doar în surse care dau voie la folosire pe YouTube: Pexels (poze + clipuri), Unsplash, Pixabay, Wikimedia Commons (CC0, CC BY, CC BY-SA), Openverse (fără NC) și NASA. Respinge ce e prea mic, clipurile sub 8 s, oamenii/textul/sărbătorile și ce s-a folosit deja. „☆ Păstrează” pune în galeria ta (în browser), „＋ Montaj” aduce fișierul în Materiale și pune creditul la descriere.
- Cheile gratuite (Pexels, Unsplash, Pixabay) se scriu în pagină și rămân doar în browser. Fără chei merg Wikimedia, Openverse și NASA.
- **🤖 Cere agenților** deschide un issue „Caută poze: …”; `.github/workflows/fotograf.yml` rulează `tools/fotograf.py`, adaugă rezultatele în `galerie.json` (galeria canalului) și răspunde în issue. Merge și din Actions › Fotograf.
- YouTube, Google Images și Pinterest nu sunt surse: pozele de acolo sunt ale autorilor.
- Test fără rețea: `python3 tools/fotograf.py --test`.

## Agentul Colorist (stiluri de culoare pe poze și clipuri reale)

`tools/coloreaza.py` schimbă doar culorile, contrastul și strălucirea, cu ffmpeg (gratuit, fără AI, orice rezoluție): `vii` (tropical, ca pe Pinterest), `neon`, `cyber` (albastru strălucitor), `uv`, `termic`, `infrarosu`, `polarizare`, `fuziune`.

- `python3 tools/coloreaza.py poza.jpg --toate --out foaie.jpg` face o foaie cu originalul și toate stilurile; `--stil termic --out x.jpg` aplică unul; merge și pe `.mp4`.
- Fabrica: `python3 tools/fabrica.py --stil vii …` colorează toate pozele și clipurile clipului; descrierea spune că e un efect de montaj, nu o cameră specială.

## Agentul Iluminator (efecte de lumină pe poze reale) și codurile de cameră

`tools/lumini.py` adaugă lumina din pozele-model de pe Pinterest, local, gratuit, fără AI (Pillow + numpy, orice rezoluție, sub o secundă pe poză): `raze` (/godrays), `stea` (/lightburst), `scurgere` (/lightleak), `curcubeu` (/prismflare), `ceata`, `bokeh`, `vis` (/dreamcore), `aurie` (/goldenhour), `oglinda` (/waterreflection), `miniatura` (tilt-shift), `dubla` (/doubleexposure), `miscare`, `zoom`, `aberatie`, `glitch`, `laser`, plus 7 rețete (`dimineata_in_padure`, `apus_cinematic`…).

- `--analiza` arată ce vede robotul (soare, claritate, 4K, culori) și ce recomandă; `--auto` aplică singur; `--foaie` face foaia de comparație.
- Fabrica: `python3 tools/fabrica.py --lumina auto …` (doar pe poze, nu pe clipuri; fără ceață, ca pozele să rămână clare). Descrierea spune că lumina e adăugată digital.
- `tools/coduri_prompt.py` are 139 de coduri (toate cele 30 de stiluri din captura „30 secret codes”), ghidul tehnic din capturile 17–20 (`unghi_vedere(mm)`, `rezolutie(w, h)`, `senzor_info()`) și manualul celor 20 de capturi (`CAPTURI`). Coduri (unghiuri, obiective, lumini, reflexii, compoziție, mișcări de cameră pentru Veo/Flow, tranziții, stiluri) și face din ele promptul complet în engleză: `python3 tools/coduri_prompt.py "/godrays /lowangle lac de munte" [--video]`.
- **Fluturi care zboară peste clip** (`tools/fluturi.py`, gratuit, fără AI): 1–4 fluturi desenați (4 specii, aripi netede, 16 poziții de bătaie) zboară lin peste o poză sau un clip, pe drumuri line, fără salturi; sunetul clipului rămâne neatins. `python3 tools/fluturi.py clip.mp4 cu_fluturi.mp4 --nr 3`. În Dispecer ajunge cuvântul „fluturi” în cerere („Short zen cu fântână de bambus și fluturi”). Test: `python3 tools/fluturi.py --test`.
- **Apa care curge în poză** (`tools/apa_curge.py`, cinemagraf, gratuit, fără AI): găsește singur apa (albastru, turcoaz, spumă), o face să curgă în jos cu o unduire fină și sclipiri, iar stelele din cer sclipesc; restul pozei stă pe loc. Scoate o buclă video fără cusătură, bună pentru clipurile /worldinside, /cosmicnight, cascade și valuri: `python3 tools/apa_curge.py poza.jpg clip.mp4 --secunde 10` (verifică mereu cu `--masca m.png` ce a ales ca apă: poate prinde nori albi și nu găsește apa foarte întunecată; atunci `--apa-sus 0.5` sau `--masca-in zona.png`, pictată de tine, alb = apă). Test: `python3 tools/apa_curge.py --test`.
- Ghidul pentru agenți: `.claude/skills/robot-foto/SKILL.md`. Teste: `python3 tools/lumini.py --test`, `python3 tools/coduri_prompt.py --test`.

### Asistentul meu: toate uneltele, într-un singur loc (`tools/asistent.py`)
- Issue „Asistent: Generează 8 poze cu un far; apoi Short cu pian și valuri” sau caseta 🧠 din Videoclipuri: Planificatorul
  împarte cererea în pași și pornește robotul potrivit (fabrica, robotul foto, Fotograful, Dispecerul, Paznicul, Descoperiri,
  site-ul canalului); paginile (Planora, Glas Studio) și Kitty (email, calendar, mementouri) primesc indicații.
- Cele 5 niveluri din infograficul AI/GenAI/AGI/ASI/OI, făcute cinstit (AGI = planificator, ASI = buclă de verificare,
  OI = Igor aprobă). „Asistent: ce propui?” citește rulările și propune îmbunătățiri, fără să schimbe singur nimic.
- Pas neînțeles (❓/✋): comentariu în același issue doar cu acel pas, și îl reia doar pe el. Lângă fiecare robot pornit e linkul
  direct la rularea lui. Luni dimineața scrie singur ce propune, în issue-ul „🔁 Asistentul: ce propun”.
- Lista: `agenti/asistent-catalog.md`. Teste: `python3 tools/asistent.py --verifica`.

### Robotul de linkuri și gofile
- gofile mută clipurile în „cold storage” după câteva zile. Fabrica pune în `videos.json` câmpul `rezerva` (Release-ul cu
  bucățile de sub 2 GiB): când gofile nu mai merge, robotul verifică rezerva, iar Cadru arată butonul „Copia de rezervă”.
- Clipurile vechi fără copie au câmpul `expirat` (motivul): robotul nu mai dă alarmă pentru ele, iar Cadru scrie că linkul a expirat.

### Dispecerul: toți agenții legați, dintr-un singur mesaj (`tools/dispecer.py`)
- Issue cu titlul „Fă: Short cu aurora boreală, stil neon, pian și vânt” (sau Actions → Dispecer): agentul-șef împarte munca
  Fotografului, Coloristului, Iluminatorului, Muzicianului (cu Urechea), Sunetistului și Editorului; clipurile de 3 ore le dă Fabricii.
- După fiecare etapă rulează un verificator; la greșeală, Reparatorul etapei o repară și verificatorul se uită din nou
  (de până la 3 ori, apoi ocolire). Un pas nu trece mai departe nereparat.
- Schema și regulile: `agenti/README.md`, `agenti/dispecer.md`. Teste: `python3 tools/dispecer.py --verifica`.
- **Din Cadru Studio:** Videoclipuri → „🤖 Fă”: scrii cererea și apeși „Fă” (deschide issue-ul). În issue vezi etapa la care au ajuns agenții.
- **Gata de urcat:** Short 4K + miniatură + `texte.txt` (titlu, descriere EN+RO, etichete, comentariu fixat), verificate și reparate.
  Short-ul apare la „De aprobat”: **✅ Aprob** îl urcă pe YouTube, **↻ Refă** trimite aceeași cerere plus ce să schimbe.
- Personaje în mișcare (aleargă, sar, se întorc): scrie în cerere „o fată care aleargă…” (`regizor_poze.py --personaje`).
- Melodii desfăcute pe instrumente: „separă pe instrumente https://…/piesa.mp3” sau `python3 tools/separa_muzica.py piesa.mp3`
  (Demucs, gratuit; doar pe muzică pe care ai voie s-o prelucrezi).
- **Rețeta de stil (Analistul de stil, `tools/reteta_stil.py`):** „Fă: învață stilul din https://youtube.com/shorts/… https://youtu.be/…”.
  Gemini se uită la 1-3 clipuri care au mers bine (nu se descarcă nimic) și scrie regulile: hook, cât stă un cadru, mișcarea
  pozelor, cum apare textul, sunetul. Se salvează în `fabrica/reteta-stil.json` (+ `.md` de citit); de atunci Dispecerul
  (zoom, treceri, text, natura sub muzică) și Short-urile fabricii le folosesc. Se copiază doar ritmul, nu imagini, text sau muzică.
  Altă rețetă = alte linkuri. Pentru a renunța la ea: șterge cele două fișiere.
- **Animatorul (`tools/animator.py`, HyperFrames de la HeyGen, gratuit, Apache-2.0):** „Fă: Short animat cu text cuvânt cu cuvânt…”.
  Clipul se scrie ca pagină HTML (doar CSS, nimic din internet) și se filmează cadru cu cadru în Chrome, 4K vertical, peste
  pozele Fotografului, cu muzica Muzicianului. Felul textului vine din rețeta de stil. HyperFrames are versiunile fixate
  (`tools/hyperframes/package-lock.json`, instalat cu `npm ci --ignore-scripts`), cu telemetria oprită și fără nicio cheie în mediul lui.
  Probă: `(cd tools/hyperframes && npm ci --ignore-scripts) && python3 tools/animator.py --test`.
  Rețeta se aplică în limitele unui canal de relaxare (zoom ≤ 0,06, treceri ≥ 0,8 s, natura sub muzică ≥ 10 dB, doar la Short-uri);
  „ritm rapid” sau „în stilul rețetei” în cerere ridică limitele.

### Urcare directă pe YouTube (butonul „✅ Aprob”, `tools/youtube_urca.py`)
Gratuit, o singură dată (merge și de pe tabletă, din browser):
1. [console.cloud.google.com](https://console.cloud.google.com) → proiect nou → „APIs & Services” → activezi **YouTube Data API v3**.
2. „OAuth consent screen”: tip External, adaugi adresa ta la „Test users”, apoi **Publish app** („In production”;
   în „Testing” cheia expiră după 7 zile).
3. „Credentials” → „Create credentials” → OAuth client ID → **Web application**, cu redirect
   `https://developers.google.com/oauthplayground`.
4. [OAuth Playground](https://developers.google.com/oauthplayground) → ⚙️ „Use your own OAuth credentials” (client ID + secret) →
   scope `https://www.googleapis.com/auth/youtube.upload` și `https://www.googleapis.com/auth/youtube.force-ssl` → Authorize
   (cu contul canalului) → „Exchange authorization code for tokens” → copiezi **Refresh token**.
5. În repo: Settings → Secrets → Actions: `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.
- Regula YouTube: un proiect Google neverificat poate urca **doar privat**. Clipul apare privat pe canal (îl faci Public
  dintr-o atingere în YouTube Studio). După auditul gratuit al proiectului (formularul „YouTube API Services – Audit”)
  pui variabila `YT_VIZIBILITATE=public` (Settings → Variables) și „Aprob” urcă direct public.
- Miniatura personalizată cere canal verificat cu telefonul (YouTube Studio → Setări → Eligibilitate).

### Robotul foto singur: poze pe orice subiect, gata făcute (`tools/regizor_poze.py`)

Regizorul de cadre face singur un set de poze pe o temă (sau pe tema unei zile din `program-fabrica.json`): fiecare poză are alt unghi, alt obiectiv potrivit unghiului, altă lumină și altă compoziție, plus un detaliu viu mic; ceața din temă se scoate (Igor vrea poze clare), fără oameni și fără text. Aceeași temă + aceeași zi dau aceleași cadre. Pentru fiecare cadru scrie și un prompt video cu o mișcare lină și buclă (`/dronepullaway`, `/dollyin`… + `/seamlessloop`).

- Generatoare gratuite, în ordine: Cloudflare Workers AI FLUX (dacă există `CF_ACCOUNT_ID` + `CF_API_TOKEN`), Hugging Face FLUX schnell (`HF_TOKEN`), Pollinations FLUX (fără cheie). Fiecare poză e controlată (luminozitate, claritate, culori, fără dubluri) și mărită la 4K. Dacă generatoarele nu merg, completează cu poze reale (Fotograful) + lumina cadrului (Iluminatorul).
- `python3 tools/regizor_poze.py --zi 2026-12-13 --plan` arată cadrele; `--tema "turquoise lagoon" --n 8 --genereaza [--vertical] [--stil /papercraft] [--iluminator]` le face (în `poze_robot/`: pozele, `cadre.json`, `foaie.jpg`); `--capturi` arată manualul celor 20 de capturi; `--exporta` scrie `fabrica/robot-foto.json` (pentru Cadru Studio și Kitty); `--test` merge fără internet.
- **Lumi fantastice de noapte** (învățate din capturile Pinterest): `--stil /cosmicnight`, `/floatingworlds`, `/spacevista`, `/lavaocean`, `/lanternforest`, `/worldinside`, `/sacredglow`, `/povride`. Fiecare cadru primește lumini de noapte, culori vii, mișcare lentă și, în `cadre.json`, sunetul de natură și modul muzicii care i se potrivesc (tabelul din `agenti/prompturi-imagini.md`).
- **La cerere, gata făcute:** issue cu titlul „Generează poze: SUBIECT” (în text: „8 poze”, „vertical”, „stil /papercraft”, „efecte”) sau Actions → Robot foto. `.github/workflows/robot-foto.yml` răspunde în issue cu un Release: pozele 4K, `poze.zip`, foaia de contact și prompturile video.
- **În Cadru Studio:** fila Galerie → „📷 Robot foto”: subiect sau ziua din program, câte, format, stil → poze FLUX direct în browser, cu ＋ Montaj, Descarcă, Alta, Prompt video și „🚀 4K, gata făcute (GitHub)”.
- **În fabrică:** `--poze-ai N` (sau variabila de depozit `FABRICA_POZE_AI`, implicit 0) pune N poze AI ale regizorului în clip, restul poze reale; planul clipului primește oricum cadrele variate ale regizorului. Descrierea spune câte imagini sunt AI.
- **Kitty:** skill-ul `kitty-robot-foto-regizor` (aceeași metodă, plus cum cere pozele 4K prin issue).
- **Ochiul robotului (`tools/ochi.py`, fără AI, Pillow + numpy):** se uită la poză ca un fotograf: paleta (5 culori cu nume, armonia lor), gama (negru adânc, alb curat, zone arse), dominanta de culoare (cald, rece, verde) măsurată doar pe tonurile neutre, saturația, detaliile fine și zgomotul, focusul (harta clarității pe 6×6 zone, fundal moale = adâncime de câmp), adâncimea (contrast, culoare și claritate din față spre fundal), unde cade privirea (harta de atenție) și dacă lumina duce ochiul acolo, plus logo-uri sau scris în colțuri (ex. „pollinations.ai”) și fâșii plate pe margini. Dă o notă 0–100 și repară blând: niveluri, dominantă, vibranță, claritate, lumină spre subiect, tăierea colțului cu logo sau a fâșiei de pe margine (16:9 rămâne 16:9). Cu o poză-model îi preia culorile și lumina (`--referinta`) și scrie cuvintele de prompt din ea (`--prompt`).
  - `python3 tools/ochi.py poza.jpg` (raport), `--repara iesire.jpg`, `--foaie foaie.jpg` (înainte/după + harta privirii + harta focusului), `--referinta model.jpg`, `--json`, `--test`.
  - În regizor, fiecare poză generată e notată; sub 55 se face din nou o dată, cu promptul reparat (bucla „generează → critică → refă”), și se păstrează cea mai bună; `--referinta model.jpg` pune cuvintele pozei-model în prompturi și culorile ei pe poze; `--fara-ochi` îl oprește.
  - Pe GitHub: o poză lipită în issue-ul „Generează poze: …” devine poza-model; Release-ul are coloana „Ochiul” (nota înainte → după și ce a reparat).
  - În fabrică (clipuri lungi și Shorts): notează fiecare poză în `raport` („ochi”); repararea e pornită în fabrica de noapte (`FABRICA_OCHI`, implicit 1 în `fabrica.yml`; variabila de depozit `FABRICA_OCHI=0` o oprește; local: `--ochi`) și rămâne doar dacă nota nu scade (`ochi.repara_sigur`).
  - **Miniaturi (scris pe poză):** `--miniatura` judecă doar poza de sub titlu și, la reparat, lasă scrisul neatins (vigneta și lumina nu-l mai întunecă; nu se taie nimic). Zonele cu scris vin din `miniatura.jpg.text.json`, pe care `tools/miniatura.py` îl scrie lângă fiecare miniatură (sigur); fără el, `ochi.zone_text()` le caută singur, dar doar aproximativ (poate rata un titlu alb pe cer deschis). Locul scrisului se umple, pentru notă, cu poza de lângă el, în oglindă; nota e a pozei, nu a literelor (literele albe cu contur negru făceau poza să pară mai contrastată decât e). `miniatura.py --ochi` (sau `MINIATURA_OCHI=1`) repară poza ÎNAINTE de scris.
- **A doua părere (`tools/a_doua_parere.py`, Gemini gratuit):** vede ce Ochiul nu poate: mâini sau degete greșite, fețe strâmbe, scris stricat, obiecte topite sau dublate, orizont strâmb. Doar sfat: fără cheie (`GEMINI_API_KEY`/`GEMENI_API_KEY`), cu cota de azi plină sau fără rețea nu schimbă nimic. Poza pleacă micșorată la 1024 px, la Google (pe planul gratuit Google o poate folosi la antrenare: trimite doar poze generate, nu poze personale). La cota zilnică plină se oprește pentru tot restul rulării. În regizor e pornită cu `A_DOUA_PARERE=1` (în `robot-foto.yml` implicit; variabila de depozit `A_DOUA_PARERE=0` o oprește): la „refă” cadrul se mai generează o dată, cu „anatomically correct, no text” în prompt.
  - `python3 tools/a_doua_parere.py poza.jpg [--text "TITLUL"] [--json]`, `--test`.
- **Echilibrul clipului (`tools/echilibru.py`, ffmpeg + numpy):** tremurul (mișcarea care nu e lină; zoom-ul lent nu se socotește), orizontul strâmb (în grade), schimbările de scenă și dacă vin pe bătaia muzicii (tempo din sunet, ca la Urechea), cât ține o scenă și cât de regulat. La clipurile de somn („sleep”/„somn” în nume sau `--somn`): lumina din ultimele 20 de minute, fără albastru puternic. `--repara iesire.mp4` îndreaptă orizontul (doar până la 4°; peste, poate fi o pantă adevărată), stabilizează și încălzește lin finalul (2 minute de trecere spre ~3000 K, puțin mai întunecat); re-encodează tot clipul, deci la 3 ore 4K durează mult. `--fara-somn` oprește verificarea luminii când numele conține „night” din altă cauză. Clipurile de 3 ore se citesc pe 6 ferestre de 30 s. Pentru montaj: `echilibru.taieturi_pe_ritm(lungime, bpm)` dă momentele de tăiere la început de măsură.
  - `python3 tools/echilibru.py clip.mp4 [--somn] [--json] [--repara iesire.mp4]`, `--test`.

## Fabrica automată (clipuri de 3 ore, singure)

`.github/workflows/fabrica.yml` + `tools/fabrica.py` fac un clip întreg fără om: plan (Gemini) → poze și clipuri (agentul Fotograf: Pexels, Unsplash, Pixabay, apoi Wikimedia/Openverse; sar peste ce s-a folosit deja) → controlul pozelor (fără oameni, text, sărbători) → muzică nouă (Lyria; dacă nu merge, compozitorul propriu `tools/compune_muzica.py`) egalizată la -18 LUFS → montaj cu `make_video.py` (treceri, sunet de natură, butoanele canalului) → control final (durată, volum la început/mijloc/sfârșit, tăceri, ecran negru, mărime) → texte YouTube → GitHub Release (clipul, previzualizare de 2 min, toate pozele, miniatura, texte, raport) → `videos.json`.

**Echipa de roluri (`agenti/`):** șase roluri scrise în română (Regizorul muzicii relaxante, Specialistul YouTube, Editorul de Shorts, Inginerul de prompturi pentru poze, Povestitorul vizual, Controlorul), adaptate după [Agency Agents](https://github.com/msitarzewski/agency-agents) (MIT). Fabrica pune secțiunea „Reguli pentru fabrică” din fiecare în cererea pentru plan, iar la final Controlorul citește titlul, descrierea și etichetele și scrie un verdict (GATA / MAI E DE LUCRU) în `raport.md`. E doar o a doua părere: nu oprește fabrica. Regulile se schimbă editând fișierele, fără cod. Kitty are aceeași echipă în skill-ul `kitty-echipa-agenti`.

**Robotul muzician (`tools/compune_muzica.py`, gratuit):** când Lyria nu merge, fabrica compune singură ~8 piese de ~6,5 minute, fiecare în altă tonalitate, alt mod, alt tempo și cu alte instrumente reale (pian de concert Salamander în 3 straturi de forță, harpă, vioară, violoncel, contrabas, flaut, corn și corzi din VSCO 2, vezi `muzica/samples/CREDITE.md`). Cântă legat și natural: acompaniament curgător în optimi cu pedală (notele sună până la schimbarea acordului), melodie în fraze „întrebare–răspuns” cu un vârf la mijloc, temă care se ține minte și revine cu variații, acorduri legate, dinamică pe frază și ritenuto la final. Își verifică singur partitura: nicio pauză între note mai lungă de 1,2 s. Regulile (tempo, pauza maximă, tărie, sală, moduri, palete nedorite) se schimbă fără cod în `muzica/robot-muzician.json`. Masteringul e în două treceri (−18 LUFS, vârf −1,5 dB). Seed-urile vin din temă + data zilei, deci fiecare clip are muzică nouă. Încercare: `python3 tools/compune_muzica.py --plan "Misty Lake" --n 4 --secunde 120 --dir /tmp/m`. Teste: `python3 tools/test_robot_muzician.py`.

**Modul „Somn” al robotului muzician (`--stil somn`):** pentru muzică de adormit. Tempo 50–56, totul cântat foarte încet și egal (fără accente și fără părți mai „pline”), melodie mai jos și cu note mai lungi, dar acompaniamentul curge mai departe, deci fără goluri. Un fundal cald (pad) sună tot timpul, sunetul înalt e îndulcit (tăiat peste 7,5 kHz), sala e mai mare, iar volumul e mai mic: −21 LUFS, vârf −3 dB. Instrumente în plus, toate gratuite (VSCO 2 CE, CC0): pian cu pâslă (pian vertical cântat foarte încet), violă, clarinet, marimbă moale, clopoței rari, plus fundalul cald sintetizat de noi. Fabrica îl alege singură când titlul sau tema vorbesc de somn (sleep, somn, lullaby), sau la cerere: `python3 tools/fabrica.py --muzica somn …` (`calm` îl oprește). Regulile lui sunt în `muzica/robot-muzician.json`, la cheia `somn`. Urechea are limite proprii pentru somn: `python3 tools/urechea.py --somn piesa.wav`. Încercare: `python3 tools/compune_muzica.py somn.wav --seed 7 --secunde 120 --stil somn`.

**Modul „Terapeutic” (`--stil terapeutic`), învățat de la canalele mari de muzică terapeutică:** ambient fără ritm, ca în clipurile lungi de 432/528 Hz. Un fundal cald (pad + o notă joasă ținută) sună tot timpul, acordurile se schimbă lin la 15–20 s, deasupra vin fraze rare de 3–5 note (pian cu pâslă, harpă, flaut) și clopoței foarte încet, corzile „respiră” la fiecare al doilea acord, sala e foarte mare (coadă de ~6 s), volumul −20 LUFS. Frecvența se ia din titlu (`--frecventa 528`): la 432 tot sunetul e acordat cu La = 432 Hz; la 528, 396, 639… tonica piesei cade exact pe frecvență și sub muzică sună un ton pur, foarte încet. Descrierea spune exact asta, fără promisiuni medicale. Fabrica îl alege singură când titlul are „528 Hz”, meditation, healing, chakra, solfeggio (`--muzica terapeutic` la cerere). Urechea are limite proprii: `python3 tools/urechea.py --terapeutic piesa.wav`. Încercare: `python3 tools/compune_muzica.py t.wav --stil terapeutic --frecventa 528 --secunde 150`.

**Modul „Zen” (`--stil zen`), învățat din clipurile mari de muzică zen chinezească:** gamă pentatonică (gong, shang, zhi, yu: cinci note care nu se freacă niciodată), guzheng care curge peste o notă de bas, glissando de guzheng la început de frază, melodie lentă de flaut de bambus, xiao sau erhu cu respirații între fraze, alunecări de arcuș la erhu și apogiaturi la flaut. Instrumentele sunt înregistrări reale CC0 (guzheng, xiao, erhu, flaut de bambus; `python3 tools/construieste_samples.py --asia` le descarcă, le acordează și le măsoară). Fabrica și Dispecerul îl aleg singure când titlul are zen, bamboo, guzheng, erhu, chinese, temple (`--muzica zen` la cerere). Urechea are limite proprii: `python3 tools/urechea.py --zen piesa.wav`. Încercare: `python3 tools/compune_muzica.py z.wav --stil zen --secunde 120`.

**Modul „Handpan” (`--stil handpan`), învățat din clipurile lui Malte Marten și Yatao trimise de Igor:** ding-ul (nota de jos) pe prima bătaie, figuri curgătoare în șaisprezecimi pe gama handpan-ului (celtică, kurd, amara), tempoul care respiră ca la un om, uneori nai (flaut de Pan), violoncel sau un pad cald deasupra și o dronă moale de didgeridoo. Fabrica și Dispecerul îl aleg singure la handpan, hang drum, didgeridoo (`--muzica handpan`); Urechea: `python3 tools/urechea.py --handpan piesa.wav`. Modul „Terapeutic” are acum și seri de spa: bol tibetan și clopoței de vânt. Instrumentele noi (handpan, nai, didgeridoo, bol, clopoței de vânt) sunt înregistrări CC0 de pe Freesound: `python3 tools/construieste_samples.py --lume`.

**Tablou viu (`tools/efecte_vii.py`, gratuit, fără AI):** petale de cireș, frunze, licurici care clipesc sau ceață care trece încet prin partea de jos, desenate peste o poză sau un clip (fundalul nu se mișcă, sunetul rămâne). `python3 tools/efecte_vii.py poza.jpg out.mp4 --efect petale,ceata --secunde 20`. În Dispecer ajung cuvintele din cerere (petale/cireș, frunze care cad, licurici/fireflies, ceață/mist). Test: `--test`.

**Cer viu și tablou montaj (`tools/efecte_cer.py`, `tools/tablou_montaj.py`, gratuit, fără AI, învățate din clipurile Pinterest din 31 dec 2026):** efecte noi în `efecte_vii.py`: `stele` (clipesc + stea căzătoare), `aurora` (perdele verzi-turcoaz-mov care cresc și respiră), `pasari` (stoluri care trec pe un drum curbat), `raze` (soarele pulsează; noaptea haloul lunii), `sclipiri` (sclipiri pe flori și apă + praf de lumină), `apa_luminoasa` (valuri luminoase spre mal), `lumini_calde` (ferestre, felinare, foc care pâlpâie), `apa_curge` (cascada curge în buclă de ~3 s). `--efect auto` = robotul alege singur după poză. `--camera fix|apropiere|spirala|orbita` (vitezele măsurate în clipuri; fără margini negre, fără tremur) și `--aspect 0..1` (aspectul „de vis”: umbre ridicate, culori vii, strălucire). `tablou_montaj.py` face din câteva poze clipul întreg: scene cu efecte + cameră, dizolvări de 0,6 s, muzica robotului (stilul ales din temă) și natura potrivită: `python3 tools/tablou_montaj.py a.jpg b.jpg --tema "starry beach, aurora" --out tablou.mp4`. Robotul muzician are stilul nou `--stil noapte` (pad continuu, dronă ~40-60 Hz, clopoței ca stelele, sală uriașă; fabrica îl alege la aurora/stars/moon). Robotul foto: 9 referințe noi în `fabrica/referinte-vizuale.json` și codurile `/aurora /starfield /bioluminescent /dreamglow /livingwallpaper /moonlitgarden /floatingislands /fireglow`. Teste: `python3 tools/efecte_vii.py --test`, `python3 tools/tablou_montaj.py --test`.

**Referințe vizuale (`tools/referinte_vizuale.py`):** robotul de poze învață din clipurile de relaxare care au mers bine cum arată imaginea: Gemini se uită la două minute din fiecare link (nu se descarcă nimic) și scrie paleta, lumina, contrastul, saturația, căldura, claritatea, ce se mișcă și un prompt pentru generator. Biblioteca e în `fabrica/referinte-vizuale.json`. `--tema "cascadă cu petale" --model m.png` face o poză-model din paleta referinței, iar `python3 tools/ochi.py poza.jpg --referinta m.png --repara out.jpg` mută culorile și lumina pozei noastre spre ea.

**Sunete reale de natură (`tools/natura.py`, `muzica/natura/`):** 11 înregistrări CC0 de pe Freesound (valuri, lac, pârâu, fântână de bambus dintr-o grădină zen, ploaie, furtună cu tunete departe, păsări, vânt, greieri, foc, cascadă), verificate să nu aibă voci, trafic sau pocnituri, repetate fără cusătură. Fabrica alege sunetul după ce **se vede** în clip (planul AI îl propune; altfel cuvintele din temă: ocean → valuri, waterfall → cascadă, campfire → foc), îl pune la nivelul potrivit sub muzică (valurile mai tare, păsările mai încet) și adaugă un al doilea strat unde se potrivește (pârâu + păsări). `python3 tools/natura.py --lista` arată tot; `--ambient valuri` merge și în `make_video.py`. Autorii: `muzica/natura/CREDITE.md`.

**Descrierile fabricii, în stilul canalelor de muzică terapeutică:** ce se vede, ce se aude (adevărat pentru modul ales, cu 432/528 Hz explicat corect), „🎧 cel mai bine cu căști”, la ce e bun, capitole pe bara de timp (început, părți de câte 30 min, final lin), avertismentul „nu asculta la volan; nu e un tratament”, blocul în română, creditele pozelor. Fără linkuri de Facebook/Telegram și fără oferte de vânzare sau licențiere: doar linkurile canalului tău.

**Urechea (`tools/urechea.py`):** agentul care ascultă fiecare piesă (de la compozitor, Lyria sau ACE-Step) și o respinge dacă are note rare (pauză de peste 1,6 s între note noi sau sub 1,8 note noi pe secundă), liniște, vârfuri, stereo ciudat sau e prea scurtă. Fabrica reface singură piesa respinsă cu alt seed (de 3 ori). `python3 tools/urechea.py piesa.wav`.

**Urechea „ca omul” (`tools/urechea_om.py`):** ascultă piesa cum o aude un om, îi dă o notă (0–100) și spune ce trebuie schimbat. Măsoară salturile bruște de tărie (ferestre de 3 s, ca EBU R128; un salt trezește omul), pocniturile (lovituri de 10 ms mult peste ce e în jur), înaltele ascuțite (energia peste 4 kHz), asprimea (disonanța senzorială Plomp–Levelt/Sethares: note care se freacă), monotonia și repetiția (croma în timp) și, dacă îi dai și natura, dacă valurile acoperă melodia în banda 1–4 kHz. Lucrează în buclă închisă: repară mixajul (îndulcește înaltele, netezește salturile și pocniturile, dă natura mai încet) și ascultă din nou, de cel mult 3 ori. Asprimea, monotonia și repetiția se repară doar compunând din nou: fabrica respinge piesa și compozitorul încearcă alt seed. Limitele sunt pe stil (somn e cel mai sensibil). `python3 tools/urechea_om.py piesa.wav --stil somn --natura valuri.wav`, `--repara buna.wav` pentru bucla cu reparare, `--test` fără internet. Fără EEG sau alte aparate: totul se măsoară pe sunet.

Urechea mai aude și: stereo-ul prea larg (corelația stânga–dreapta sub 0,1: în căști sunetul „fuge” din cap; se îngustează singur), tăria potrivită stilului (calm −21…−15, somn −25…−18, terapeutic −24…−16 LUFS; se potrivește singură), tonalitatea și tempoul (doar ca sfat, cu tempoul înjumătățit la arpegiile în optimi). Un clip de 1–3 ore se ascultă pe 12 bucăți de 20 s, ca să nu umple memoria. În fabrică, Urechea ascultă și mixajul cu natura: dacă valurile sau ploaia acoperă melodia în 1–4 kHz, natura se pune mai încet cu câte 3 dB (de cel mult 3 ori). Muzica se măsoară singură (natura = mixaj − muzică), deci păsările nu mai scad nota. Raportul fabricii (`raport.md`) are tabelul „Urechea ca omul”: nota fiecărei piese, respinsă sau nu, și de ce.

**Părerea ta reglează Urechea:** pe pagina [muzica/pareri.html](https://igorturcanu.github.io/cadru-studio/muzica/pareri.html) asculți mostre de 45 s și apeși „👍 Îmi place” sau „👎 Nu-mi place”; se deschide un issue gata scris („Părere muzică: 👍 somn_1.mp3”). Robotul `.github/workflows/pareri-muzica.yml` măsoară mostra, scrie părerea în `muzica/pareri-urechea/NR.json` (câte un fișier pe părere; o părere greșită se șterge ștergând fișierul) și răspunde în issue ce limită s-a mutat. O mostră care nu-ți place, dar trecea, strânge limita de care era cea mai aproape (dacă o poate prinde); una care îți place, dar pica, lărgește limitele la care pica. O părere mută o limită cu cel mult 10% din scară, de tot cel mult 35%, și niciodată dincolo de ce are sens (de exemplu, limita de pocnituri nu scade sub 0,25 pe minut). Mostre noi: pui mp3-ul în `muzica/pareri/` și un rând în `muzica/pareri/lista.json`. `python3 tools/urechea_om.py --arata-reglaje` arată ce s-a mutat.

**Instrumentele:** `tools/construieste_samples.py` refă notele din `muzica/samples/` din bibliotecile originale gratuite (Salamander de pe GitHub sfzinstruments, VSCO 2 CE de pe GitHub sgossner) și verifică înălțimea fiecărei note prin măsurare.

**Unelte cu idei din Luna** (proiectul [Luna](https://github.com/miqdadbadjuber/luna), AGPL-3.0: am luat doar ideile, codul e scris de noi; descărcarea de pe YouTube/TikTok nu se preia):
- `tools/taie_taceri.py voce.wav curata.wav`: scurtează pauzele lungi din voce (audio sau video), lăsând respirații de 0,3 s.
- `tools/cel_mai_bun_moment.py clip.mp4 --short short.mp4`: găsește local, fără chei API, cele mai frumoase 58 s dintr-un clip lung (claritate, culori, lumină, mișcare blândă) și le taie ca Short vertical.
- `tools/trei_formate.py clip.mp4`: același clip în 16:9, 9:16 și 1:1, cu fundal estompat în loc de tăiere.
- Shortul fabricii pornește muzica de la începutul unei fraze, ca să se termine pe un final de frază (`bucata_pentru_clip`).

- **Când:** luni, miercuri și vineri dimineața; la cerere din Actions; sau când proprietarul deschide un issue „Clip nou: …” ori „Refă: …” (butoanele din panou).
- **Secrete (Settings → Secrets → Actions):** `GEMINI_API_KEY` (obligatoriu), `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY` (poze 4K și clipuri video, gratuit), `PIXABAY_API_KEY` (opțional).
- **Test fără chei:** `python3 tools/fabrica.py --test --hours 0.1 --poze 10 --secunde-piesa 70 --out /tmp/t`
- **Calitate:** implicit 4K (3840×2160, maxrate 8M; Short 2160×3840). Cu `--rezolutie 1080p` iese 1920×1080 la 5M și titlul nu mai spune „4K”. Controlul final verifică rezoluția și bitrate-ul.
- **Livrare:** clipul 4K de 3 ore are 5–11 GB, deci nu încape în Releases (max 2 GB): se urcă pe gofile.io și linkul ajunge în `videos.json`; dacă gofile nu merge, clipul e tăiat în părți redabile sub 2 GB. Pozele folosite se notează în `fabrica/media-folosite.json`, ca să nu se repete.
- **Vitrina „Glob de cristal”** (Cadru Studio › Videoclipuri, sus): videoul ales într-un glob luminos, categorii (Somn, Relaxare, Studiu, Natură, Pian), player, cifrele canalului, „Gata pentru YouTube?” (titlu, miniatură, Short, link, fișă, autorii pozelor) și butoane care copiază titlul, o ciornă de descriere și etichetele. ◐ schimbă culoarea: auriu-mov sau albastru. Același glob e și pe pagina canalului (`canal/`).
- **De aprobat:** fiecare clip nou al fabricii intră în `videos.json` cu `"stare": "de_aprobat"` și apare în Cadru Studio › Videoclipuri › De aprobat (cu numărul pe tab). „✅ Aprob” deschide issue-ul „Aprob: TAG”; `.github/workflows/aprobare.yml` + `tools/aprobare.py` îl trec în „aprobat” și răspund cu pașii pentru YouTube. „↻ Refă” cere ce să schimbe și deschide „Refă: …” pentru fabrică.
- YouTube nu permite urcarea automată ca public fără auditul Google, deci urcarea o faci tu.

### Robotul „Descoperiri GitHub” (`tools/descoperiri.py`, gratuit)
- **Ce face:** în fiecare luni la 08:00 (ora Moldovei; vara 09:00) se uită pe GitHub în locul tău: ce publică și ce marchează cu stea oamenii pe care îi urmărești, ce versiuni noi au depozitele cu stea de la tine și ce e nou și popular (Explore nu are API, deci caută depozitele noi cu multe stele și temele tale: video, voce, muzică, three.js, agenți AI, casă inteligentă).
- **Darea de seamă:** issue „🔭 Descoperiri GitHub · DATA” în română: ce se poate folosi și în care proiect (Cadru, fabrica, robotul muzician, Glas Studio, Planora, Kitty…), cum anume, efortul, idei de proiecte noi și sugestii. Fiecare depozit are stele, licență și avertismente (fără licență, cu plată, descărcare de pe YouTube). Analiza o face Gemini (`GEMINI_API_KEY`, gratuit); când Gemini nu răspunde (limită zilnică), GitHub Models (AI gratuit, cu tokenul robotului); dacă niciunul nu merge, potrivire după cuvinte cheie. AI-ul nu poate „inventa” depozite: robotul le scoate pe cele care nu au fost găsite. Textul străin (descrieri, răspunsul AI) e curățat: fără @mențiuni, linkuri sau comenzi. Depozitele-momeală (stele cumpărate, „programe piratate” care ascund viruși) sunt ascunse și doar numărate.
- **Pornești oricând:** issue nou cu titlul „Descoperiri GitHub” (răspunsul vine în el) sau Actions → Descoperiri GitHub → Run workflow.
- **Se schimbă fără cod:** `descoperiri.json` (proiectele tale, temele căutate, câte zile, avertismentele). Teste: `python3 tools/test_descoperiri.py`; probă fără internet: `python3 tools/descoperiri.py --test --raport /tmp/r.md`.
- Merge doar cu date publice și tokenul gratuit al GitHub Actions. Dacă nu urmărești pe nimeni, se uită la autorii depozitelor cu stea de la tine; apasă **Follow** pe cei care îți plac. Raportul săptămânii trecute se închide singur când vine cel nou.

### Oscilla: muzică zen și efecte de tranziție sintetizate (gratuit, Apache-2.0)
- **Ce face:** robotul `.github/workflows/oscilla.yml` randează partiturile din `muzica/oscilla/` cu [Oscilla](https://github.com/Oscilla-Sound/Oscilla) (instrumente modelate fizic, fără mostre și fără drepturi de plătit): `zen-koto-shakuhachi` (64 s, se repetă fără cusătură), `calm-harpa-flaut` (58 s) și efecte de tranziție tăiate gata pentru Shorts (urcare + impact, cimbal invers + cădere, sintetizator + impact).
- **Unde iau fișierele:** Release-ul [oscilla-mostre](https://github.com/igorturcanu/cadru-studio/releases/tag/oscilla-mostre) (MP3 + statisticile randării).
- **Pornești:** Actions → Oscilla → Run workflow (randează și pune MP3-urile în Release). Când schimbi o partitură JSON (note, tempo, instrumente) într-un PR, robotul doar o randează de probă. Instrumentele disponibile: koto, shakuhachi, harpă, flaut, viori, pian, cor, gayageum, taiko și altele.
- **Siguranță:** Paznicul a dat ✅ SIGUR pentru oscilla-mcp 0.1.7; robotul instalează exact versiunile din `muzica/oscilla/randare/package-lock.json` (96 de pachete, toate de pe registry.npmjs.org, cu sume de control), fără scripturile de instalare, doar pe GitHub. Randarea rulează fără drept de scriere; publicarea e un pas separat, doar la Run workflow (un PR doar randează).

### Paznicul (`tools/paznic.py`, gratuit): verifică depozitele străine înainte să luăm ceva din ele
- **Ce caută (fără să ruleze nimic din depozit):** viruși și furt de date (descarcă-și-rulează, cod ascuns, parole și cookie-uri din browser, portofele crypto, chei SSH/cloud, trimitere pe Discord/Telegram, mineri, keyloggere, .exe ascunse), lucruri care pornesc singure (postinstall, setup.py, .pth, hook-uri), instrucțiuni ascunse pentru AI și caractere invizibile, chei scăpate, dependențe cu probleme cunoscute (baza gratuită OSV.dev), stele cumpărate și licența.
- **Verdict:** ✅ SIGUR · ⚠️ ATENȚIE · 🛑 PERICULOS (nu se folosește).
- **Regula pentru ⚠️ ATENȚIE:** nu se instalează niciodată întreg. Luăm doar idei sau fișierele pe care Claude le-a citit rând cu rând; fără scripturi de instalare, hook-uri, servere MCP sau programe gata compilate.
- **Pornești:** issue nou „Verifică: autor/depozit” (răspunsul vine în issue) sau Actions → Paznic. Robotul Descoperiri pune verdictul Paznicului la primele 10 recomandări și le scoate pe cele periculoase.
- **Skill-uri și pluginuri pentru Kitty (sau Claude):** issue nou „Verifică skill: nume” cu textul skill-ului în corp (plus linkul GitHub, dacă e un plugin). Textul unui skill e citit ca instrucțiuni care se execută: Paznicul caută și cereri de parole sau chei, trimiterea memoriei sau a fișierelor la adrese din afară, „nu-i spune utilizatorului” și permisiuni de a rula orice comandă. Local: `python3 tools/paznic.py --lokal skill.md`.
- Teste: `python3 tools/test_paznic.py`; probă: `python3 tools/paznic.py --test`. E o verificare statică: prinde tiparele cunoscute, nu e o garanție 100%.
