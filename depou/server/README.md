# Serverul tău pentru Depou Video (Cloudflare)

Pe Gofile gratuit, fișierele pe care nu le descarcă nimeni o vreme se șterg singure. Pe serverul tău, linkurile rămân până le ștergi tu. Poți pune și parolă sau dată de expirare.

Serverul e un singur fișier, [`worker.js`](worker.js). Rulează pe Cloudflare Workers și ține fișierele în Cloudflare R2.

## Cât costă
- R2 are gratuit, în fiecare lună, **10 GB** de stocare și operațiile obișnuite. Descărcările nu se plătesc niciodată.
- Peste 10 GB plătești în jur de **0,015 $ pe GB pe lună**. 20 GB în plus înseamnă cam 0,30 $ pe lună. Prețurile la zi sunt pe [pagina R2](https://developers.cloudflare.com/r2/pricing/).
- Ca să pornească R2, Cloudflare îți cere de obicei un card. Cât stai sub limita gratuită, nu se ia niciun ban de pe el.
- Workers pe planul gratuit e de ajuns, nu trebuie plan plătit.

## Pașii (merge și de pe tabletă, din Chrome)

1. **Cont.** Intră pe <https://dash.cloudflare.com/sign-up>, fă-ți cont și confirmă adresa de email.
2. **Pornește R2.** În meniul din stânga: **Storage & databases → R2** (sau caută „R2”). Apasă **Get started / Purchase R2** și pune cardul. Planul ales trebuie să fie cel gratuit, cu 0 $.
3. **Fă un bucket.** În R2 apasă **Create bucket**. Numele: `depou-video`. Locația o lași automată. Apoi **Create bucket**.
4. **Fă Worker-ul.** Mergi la **Workers & Pages → Create → Start with Hello World** (sau „Create Worker”). Numele: `depou-video`. Apasă **Deploy**.
5. **Pune codul.**
   - În Depou Video de pe tabletă: **Setări → Serverul meu → ⧉ Copiază codul serverului**.
   - În Cloudflare, pe pagina worker-ului: **Edit code**. Șterge tot ce e acolo, lipește codul și apasă **Deploy**.
6. **Leagă bucket-ul.** Pe pagina worker-ului: **Settings → Bindings → Add → R2 bucket**.
   - La **Variable name** scrii exact `DEPOZIT`.
   - La bucket alegi `depou-video`.
   - Apoi **Save / Deploy**.
7. **Pune parola.** **Settings → Variables and Secrets → Add**.
   - Tipul: **Secret**.
   - Numele: exact `PAROLA`.
   - Valoarea: o parolă lungă, aleasă de tine. Cu ea, doar tableta ta poate urca și șterge fișiere.
   - Apoi **Deploy**.
8. **Ia adresa.** Sus pe pagina worker-ului apare o adresă de forma `https://depou-video.<numele-tau>.workers.dev`. Dacă o deschizi, trebuie să scrie „Serverul merge ✔”.
9. **În Depou Video:**
   - Mergi la **Setări → „Serverul meu (Cloudflare)”**.
   - Lipește adresa și scrie parola de la pasul 7.
   - Apasă **Verifică legătura**. Trebuie să apară „Merge ✔”. Apoi apasă **Salvează**.

De acum, **Partajează** urcă o copie pe serverul tău. Linkul arată așa: `https://depou-video.<numele-tau>.workers.dev/s/…`.

## Ce face serverul
- `/s/<id>` este pagina pe care o deschide cel care primește linkul. Are player pentru filmări și buton **Descarcă**. Dacă linkul are parolă, pagina o cere întâi.
- Un dosar din Depou are un singur link, cu toate fișierele din el.
- Din Depou (⋮ → Acces, parolă și expirare) poți opri linkul, îi poți pune parolă sau o dată de expirare.
- Ștergerea din Depou cu bifa „Șterge și copia online” șterge fișierul și de pe server.
- Lista tuturor fișierelor nu e publică. Fără parola serverului nu se poate urca, schimba sau șterge nimic.

## Dacă ceva nu merge
- **„Serverului îi lipsește secretul PAROLA”**: refă pasul 7 și apasă **Deploy**.
- **„Lipsește legătura R2 cu numele DEPOZIT”**: refă pasul 6. Numele trebuie să fie exact `DEPOZIT`, cu litere mari.
- **„Parola serverului nu e bună”**: în Depou, parola trebuie să fie aceeași ca secretul `PAROLA`.
- Fișierele mari urcă pe bucăți de 50 MB. Dacă se întrerupe internetul, o bucată se mai încearcă de două ori. Dacă tot nu merge, apasă din nou **Partajează**.
