# Agenții (rolurile) fabricii și ai lui Kitty

Șase roluri de lucru, în română, adaptate la regulile canalului Sounds and Dreamscapes și ale proiectelor lui Igor.
Fiecare fișier spune cine e agentul, ce face, regulile lui și ce predă.

| Fișier | Rolul | Unde se folosește |
|---|---|---|
| `muzica-relaxanta.md` | Regizorul muzicii relaxante | fabrica (planul muzicii), Kitty, Cadru → Muzică |
| `optimizare-youtube.md` | Specialistul YouTube | fabrica (titlu, descriere, etichete), Cadru → Publică |
| `editor-shorts.md` | Editorul de Shorts | fabrica (Shorts), Asistentul de montaj |
| `prompturi-imagini.md` | Inginerul de prompturi pentru poze | fabrica (căutări și poze), Miniaturi |
| `povestitor-vizual.md` | Povestitorul vizual | Cadru → Scenarii, clipuri explicative, Planora video |
| `controlor.md` | Controlorul (a doua părere) | fabrica (verdict în raport.md), orice livrare |

## Cum le folosește fabrica
`tools/fabrica.py` citește secțiunea **„Reguli pentru fabrică”** din fișiere și o pune în cererea către Gemini:
- la plan: `muzica-relaxanta`, `optimizare-youtube`, `prompturi-imagini` (și `editor-shorts` pentru Shorts);
- la final: `controlor` citește titlul, descrierea și etichetele și scrie verdictul în `raport.md`
  (secțiunea „Controlorul”). E doar o a doua părere: nu oprește fabrica.

Schimbi o regulă? Editezi fișierul aici (direct pe GitHub) și fabrica o ia de la următorul clip, fără cod.

## Sursa și licența
Rolurile pornesc de la proiectul [Agency Agents](https://github.com/msitarzewski/agency-agents)
(roluri: Focus Music Architect, Video Optimization Specialist, Short-Video Editing Coach,
Image Prompt Engineer, Visual Storyteller, Reality Checker), licență MIT:

> MIT License — Copyright (c) 2025 AgentLand Contributors.
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
> permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright
> notice and this permission notice shall be included in all copies or substantial portions of the Software.
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
> OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Textele de aici sunt rescrise în română și schimbate pentru proiectele noastre; n-am instalat pachetul original.
