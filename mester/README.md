# Meșter: asistent de programare în română

Deschide: https://igorturcanu.github.io/cadru-studio/mester/ (merge pe tabletă, telefon și calculator).

Îi scrii ce vrei („fă o pagină cu un formular”, „de ce nu merge butonul?”), iar Meșter citește fișierele, scrie cod, rulează JavaScript, ține o listă de pași și îți cere voie înainte să schimbe ceva. Totul în browser: fișierele stau în IndexedDB, cheile în localStorage, nimic pe un server al nostru.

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

Nu există în browser: git, python, npm, căutare Google.

## Moduri (Shift+Tab sau butonul „Mod”)
Întreabă (implicit) · Acceptă editările · Plan (doar citește, apoi butonul „Aprobă planul”) · Automat. În Setări pui reguli „permise mereu” și „interzise mereu”, ex. `terminal(ls *)`, `terminal(rm *)`, `scrie_fisier(/docs/**)`. Interzisele câștigă mereu.

## Comenzi
`/ajutor /curata /compact /istoric /revino /mod /model /setari /instrumente /agenti /comenzi /permisiuni /memorie /init /cost /fisiere /spatiu /depozit /schimbari /trimite /export`. Comenzile tale: fișiere `/.mester/comenzi/nume.md` (cu `$ARGUMENTE`).
Scurtături: `!comandă` (terminal direct), `#regulă` (în MESTER.md), `@/cale` (fișier în mesaj), Esc oprește, ↑ mesajul trecut.

`MESTER.md` e memoria proiectului: Meșter o citește la fiecare mesaj. `/revino` întoarce discuția **și** fișierele la un mesaj de dinainte.

## GitHub
În Setări pui un token „fine-grained” (Contents + Pull requests, doar pe depozitele alese). `/depozit autor/nume [ramura]` aduce până la 400 de fișiere text; `/trimite titlu` face o ramură `mester/…`, un commit și un pull request. Nu scrie niciodată direct pe ramura principală.

## Cod
`js/app.js` (ecranul, comenzile), `js/motor.js` (bucla agentului, subagenți, rezumat, revenire), `js/unelte.js` (instrumentele și permisiunile), `js/modele.js` (Gemini, OpenAI-compatibil, demo), `js/fs.js` (fișierele, IndexedDB), `js/shell.js` (terminalul, JavaScript izolat, diferențe), `js/github.js`, `js/zip.js`, `js/markdown.js` (fără HTML din text).

Teste: `node mester/teste/test-mester.mjs` (Playwright, modelele simulate, capturi în `test-out/mester/`). Rulează și pe GitHub la fiecare PR (`.github/workflows/teste-mester.yml`).
