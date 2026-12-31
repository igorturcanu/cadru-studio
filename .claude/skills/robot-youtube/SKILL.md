---
name: robot-youtube
description: Când lucrezi la canalul YouTube al lui Igor (Sounds and Dreamscapes) - titluri, descrieri, miniaturi, verificarea unui clip înainte de urcare, calendarul de publicare, idei de teme, comentarii, raportul canalului - folosește Robotul YouTube (tools/robot_youtube.py) și lecțiile lui.
---
# Robotul YouTube

Unealta: `tools/robot_youtube.py` (manualul: `agenti/robot-youtube.md`, workflow: `.github/workflows/robot-youtube.yml`).
Lecțiile vin din cele 13 infografice trimise de Igor pe Pinterest (31 dec 2026), adaptate la muzică relaxantă.

## Înainte să livrezi un clip lung sau un Short
1. `python3 tools/robot_youtube.py --titlu "…"`: nota ≥ 90; altfel folosește o variantă propusă.
2. `python3 tools/robot_youtube.py --texte texte.txt --durata 10800`: capitole de la 0:00, 3–5 hashtag-uri,
   10–15 etichete sub 500 de caractere, link de abonare, nota despre AI, traducerea în română, credite, comentariu fixat.
3. `python3 tools/robot_youtube.py --miniatura m.jpg --foaie foaie.jpg`: 1280x720, sub 2 MB, citibilă la 168 px.
4. `python3 tools/robot_youtube.py --video clip.mp4 --minute 10`: muzica din prima secundă, fără negru, fără pauze
   de liniște, o trecere la 20–60 s, −14 … −20 LUFS, vârf sub −1 dBFS.
Repară ce iese ⚠️ înainte de livrare și spune-i lui Igor nota.

## Regulile canalului pe care robotul le apără
- Fără teme de sărbători (Crăciun, Winter Wonderland, Ajun…), fără nimic cu plată.
- Titlul conține „Sleep Music”, „Relaxing Music” sau „Relaxing Piano”; „4K” doar dacă clipul e 4K.
- „Altered/synthetic content” = Da la fiecare clip; robotul nu publică și nu răspunde la comentarii (doar ciorne).
- Clipuri lungi marți și vineri la 20:00 ora României; fiecare clip lung are un Short care trimite spre el.

## Când adaugi o lecție nouă
Pune-o în lista `LECTII` (poza, originalul, „la noi”, cum verifică), adaugă verificatorul și un test în `verifica()`,
apoi `python3 tools/robot_youtube.py --manual-md agenti/robot-youtube.md` și `--verifica`.
