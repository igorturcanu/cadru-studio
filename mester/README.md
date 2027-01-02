# Meșter: asistent de programare în română

Deschide: https://igorturcanu.github.io/cadru-studio/mester/ (merge pe tabletă, telefon și calculator).

Îi scrii ce vrei („fă o pagină cu un formular”, „de ce nu merge butonul?”), iar Meșter citește fișierele, scrie cod, rulează JavaScript, ține o listă de pași și îți cere voie înainte să schimbe ceva. Totul în browser: fișierele stau în IndexedDB, cheile în localStorage, nimic pe un server al nostru.

## Proiectele tale
Panoul **Proiecte** (sau `/proiecte`) are toate depozitele lui Igor: Cadru Studio (cu aplicațiile din el: Planora 3D, Glas Studio, muzică, Depou, site-ul canalului, Meșter), AI Personal, Madi Popescu, Cristina Collection, MobCheck, Ecou, Câștig și cele vechi. „Deschide” face un spațiu de lucru separat pentru proiect și aduce fișierele; „Toate depozitele mele” citește lista întreagă de pe GitHub cu tokenul din Setări (și pe cele private). Lista de bază e în `proiecte.json` (se editează fără cod).

## Roboții tăi
Panoul **Roboți** pornește roboții lui Igor de pe GitHub Actions: Asistentul meu, Dispecerul (poze, muzică, sunet, montaj), Fabrica de clipuri (3 ore sau Short), Robotul foto, Fotograful, Robotul 4K (gratuit: poze 4K generate și mărite cu Real-ESRGAN, clipuri 4K din ele, sau clipul tău mărit la 4K; totul rămâne la „Artifacts” pe pagina rulării), Robotul YouTube, Descoperiri, Paznicul, Verifică linkurile, Site-ul canalului. Fiecare are câmpurile lui și butonul „Pornește”; „Ultimele rulări” arată starea și, la final, „Rezultate” dă Release-ul cu fișierele. Același lucru merge din chat („pornește fabrica cu un Short despre un lac de munte”), cu instrumentele `roboti`, `porneste_robot` (cere voie mereu, în afară de modul Automat sau o regulă `porneste_robot(fabrica)`) și `stare_robot`. Roboții rulează pe GitHub, nu în tabletă, deci merg cât de repede merg acolo și poți închide Meșter.

Pornesc **doar cu tokenul tău** (drept „Actions: Read and write” pe depozit): pe site-ul public, fără token, nimeni altcineva nu-i poate porni. Lista e în `roboti.json` (se editează fără cod; câmpurile trebuie să aibă aceleași nume ca intrările `workflow_dispatch` din workflow).

## Paznicul de securitate
- **`/securitate`** în Meșter: verifică pe loc, fără internet, fișierele proiectului deschis (chei scăpate, `${{ inputs }}` lipit în `run:` din workflow-uri, scripturi străine, `innerHTML` cu text lipit, `eval`, linkuri fără `noopener`), apoi cere subagentului **securitate** (lista OWASP adaptată) să citească proiectul. Nu repară nimic fără voia ta.
- **Robotul „Paznicul de securitate”** (panoul Roboți sau Actions; `.github/workflows/securitate.yml`): în fiecare luni și la cerere verifică depozitul (`tools/securitate_cod.py`), cheile din tot istoricul (gitleaks) și site-urile tale cu OWASP ZAP în modul pasiv (citește ca un vizitator, nu atacă; lista în `securitate/site-uri.json`). Darea de seamă, în română, vine în issue-ul „🛡️ Paznicul de securitate”.
- Roboții care pornesc alți roboți (Asistentul, Dispecerul) cer voie de fiecare dată; în modul Automat, pornirea roboților tot cere voie, dacă nu ai o regulă `porneste_robot(nume)` în Setări.

## Aplicație instalabilă
Butonul **Instalează** (sau meniul browserului: Android „Instalează aplicația”, iPad/iPhone „Partajează → Adaugă pe ecranul principal”, calculator iconița din bara de adrese). Merge și fără internet (`sw.js` ține copia), doar modelul și GitHub au nevoie de rețea.

## Ce are în plus față de Claude Code
- **Previzualizare**: „Vezi pagina” (sau `/vezi /cale.html`) deschide pagina într-un cadru izolat, cu CSS-ul și JavaScript-ul din spațiul de lucru.
- **Voce**: „Dictează” (vorbești în română, Web Speech) și „Ascultă” la fiecare răspuns (citire cu voce, din browser).
- **Reîncercare automată** la limita gratuită (429) sau erori de server: 3 încercări cu pauză, ultima pe `gemini-flash-lite-latest`.
- **Memorie pentru toate proiectele**: `/memorie-globala` sau un rând care începe cu `##`.
- **Pașii următori** după fiecare lucrare: Verifică lucrarea (subagentul verificator), Arată schimbările, Vezi pagina, Trimite pe GitHub.
- Merge pe tabletă și telefon, fără instalare de programe și fără cont plătit.
Ce NU are (sincer): un calculator adevărat sub el (git, python, npm, teste reale de server), căutare Google, și modelele gratuite sunt mai slabe decât cele din Claude Code.

## Doar gratuit
Meșter trimite cereri doar la modele gratuite: Gemini flash / flash-lite / gemma (cheie din AI Studio, fără facturare pornită), OpenRouter `openrouter/free` sau modele `:free`, Groq, Cerebras, GitHub Models, Mistral și Ollama pe calculator. Orice alt model sau serviciu e refuzat înainte să plece cererea, iar „Arată modelele” listează doar modelele gratuite. La limita gratuită (429) Meșter așteaptă și încearcă alt model gratuit, niciodată unul cu plată. Verificarea stă chiar lângă fiecare cerere, deci nici reîncercările nu o pot ocoli. Serviciile de mai sus au un nivel gratuit: nu porni facturarea la niciunul. `localhost` e acceptat (Ollama pe calculatorul tău); ce pui tu în spatele lui e alegerea ta. O lucrare se oprește după 40 de cereri la model (se schimbă în Setări, 5-200), ca să nu umple cota pe zi.

## Echipă, rutare și lecții (idei din Ruflo, făcute pe gratuit)
- **Alege singur modelul** (Setări, pornit implicit, doar la Gemini): întrebările scurte de citit, căutat sau explicat merg pe `gemini-flash-lite-latest`, cu limita lui gratuită separată; tot ce schimbă sau verifică cod rămâne pe modelul tău. Dacă pe lite ceva nu merge (un instrument dă eroare), trece singur pe modelul puternic. Subagentul explorator merge tot pe lite. `/cost` arată cât a mers pe modelul gratuit lite și câte cereri a folosit lucrarea.
- **Echipa care lucrează singură** (Setări, pornită implicit): la o sarcină mare (cu mai mulți pași: „apoi”, listă numerotată, mai multe părți) echipa pornește singură; întrebările, codul lipit și răspunsurile scurte nu o pornesc. Tot doar cu modele gratuite și cu oprire la limita de cereri. Subagentul nou `cercetator` citește doar pagini https (fără acces la fișiere) și întoarce un rezumat cu surse; o adresă cu parametri (`?`) cere acordul și în Automat.
- **`/echipa sarcina`**: Meșter lucrează ca șef de echipă: planificatorul face planul, Meșter face pașii, verificatorul verifică, iar la „NU” repară și verifică încă o dată (cel mult de 2 ori).
- **Lecții** (`noteaza_lectie`): când ceva nu merge din prima și găsește calea bună, Meșter notează o propoziție; o primește la fiecare lucrare, în toate proiectele (cel mult 30, în acest browser). Le vezi cu `/lectii` și le ștergi cu `/lectii sterge 2` sau `/lectii sterge tot`. Ce seamănă a cheie sau token nu se salvează.

## Modelul (doar variante gratuite)
- **Google Gemini**: cheie gratuită din [AI Studio](https://aistudio.google.com/apikey). Implicit `gemini-flash-latest` (numele se ține singur la zi); butonul „Arată modelele” din Setări le listează pe toate.
- **Compatibil OpenAI**: [OpenRouter](https://openrouter.ai/keys) cu `openrouter/free` (alege singur un model gratuit care știe instrumente), Groq, sau Ollama pe calculator (`http://localhost:11434/v1`).
- **Demo**: fără cheie și fără internet, înțelege doar comenzi simple (`citește …`, `creează … cu …`, `rulează …`). E bun ca să vezi cum merg instrumentele și pentru teste.

## Partea 1: instrumentele
| Instrument | Ce face | Cere voie? |
|---|---|---|
| Citește, Listează, Găsește, Caută | citesc fișierele, glob, căutare ca grep | nu |
| Scrie, Editează | creează/înlocuiesc fișiere; editarea schimbă exact o bucată de text; arată diferența înainte | da (nu în „Acceptă editările”) |
| Terminal | ls, cat, grep, find, mkdir, rm, mv, cp, echo > fișier, tree, diff, sort, `js fișier.js` (JavaScript într-un Worker izolat, oprit după 8 s); legate cu `|`, `&&`, `;` | da |
| Sarcini | lista de pași, vizibilă în panou | nu |
| Subagent | un ajutor cu memorie curată (explorator, verificator, planificator sau ai tăi din `/.mester/agenti/*.md`) | nu (instrumentele lui da) |
| Întreabă | îți pune o întrebare cu variante | nu |
| Pagină web | citește o pagină https (multe site-uri blochează browserul prin CORS) | da |
| Roboți, Stare robot | lista roboților tăi de pe GitHub și starea rulărilor | nu |
| Pornește robot | pornește un robot pe GitHub Actions (fabrica, foto, dispecer…) | da |

Nu există în browser: git, python, npm, căutare Google.

## Moduri (Shift+Tab sau butonul „Mod”)
Întreabă (implicit) · Acceptă editările · Plan (doar citește, apoi butonul „Aprobă planul”) · Automat. În Setări pui reguli „permise mereu” și „interzise mereu”, ex. `terminal(ls *)`, `terminal(rm *)`, `scrie_fisier(/docs/**)`. Interzisele câștigă mereu.

## Comenzi
`/ajutor /proiecte /vezi /memorie-globala /curata /compact /istoric /revino /mod /model /setari /instrumente /agenti /comenzi /permisiuni /memorie /init /cost /fisiere /spatiu /depozit /schimbari /trimite /export`. Comenzile tale: fișiere `/.mester/comenzi/nume.md` (cu `$ARGUMENTE`).
Scurtături: `!comandă` (terminal direct), `#regulă` (în MESTER.md), `@/cale` (fișier în mesaj), Esc oprește, ↑ mesajul trecut.

`MESTER.md` e memoria proiectului: Meșter o citește la fiecare mesaj. `/revino` întoarce discuția **și** fișierele la un mesaj de dinainte.

## GitHub
În Setări pui un token „fine-grained” (Contents + Pull requests, plus Actions pentru roboți, doar pe depozitele alese, cu dată de expirare). `/depozit autor/nume [ramura]` aduce până la 400 de fișiere text; `/trimite titlu` face o ramură `mester/…`, un commit și un pull request. Nu scrie niciodată direct pe ramura principală.

## Cod
`js/app.js` (ecranul, comenzile), `js/motor.js` (bucla agentului, subagenți, rezumat, revenire), `js/unelte.js` (instrumentele și permisiunile), `js/modele.js` (Gemini, OpenAI-compatibil, demo), `js/fs.js` (fișierele, IndexedDB), `js/shell.js` (terminalul, JavaScript izolat, diferențe), `js/github.js`, `js/zip.js`, `js/markdown.js` (fără HTML din text).

Teste: `node mester/teste/test-mester.mjs` (Playwright, modelele simulate, capturi în `test-out/mester/`). Rulează și pe GitHub la fiecare PR (`.github/workflows/teste-mester.yml`).
