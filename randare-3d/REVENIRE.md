# Planora 3D: versiuni și revenire

## Versiunea

Numărul de versiune stă în `editor.html`, lângă titlul Planora 3D (`<small id="versiune">`). Când un client raportează o problemă, întreabă-l ce versiune vede în colț. Testele cer ca numărul să existe și să arate ca `v1.2.3`.

La fiecare lansare către clienți:

1. Mărești numărul în `editor.html` (`v1.0.0` → `v1.0.1` pentru reparații, `v1.1.0` pentru ceva nou).
2. Scrii un rând în `SCHIMBARI.md`.
3. După ce pull request-ul e unificat și testele de pe `main` sunt verzi, marchezi versiunea:

```bash
git switch main && git pull
git tag v1.0.1
git push origin v1.0.1
```

## Revenirea, dacă versiunea nouă strică ceva

GitHub Pages publică singur ce e pe `main`, în 1–3 minute, fără oprire. Deci revenirea înseamnă să pui pe `main` codul vechi.

Anulezi ultima unificare:

```bash
git switch main && git pull
git revert --no-edit -m 1 HEAD
git push
```

Sau te întorci la o versiune marcată, de exemplu `v1.0.0`:

```bash
git switch main && git pull
git revert --no-edit v1.0.0..HEAD
git push
```

Fără terminal: pe GitHub deschizi pull request-ul vinovat și apeși **Revert**, apoi unifici pull request-ul de anulare.

Apoi deschizi https://igorturcanu.github.io/cadru-studio/randare-3d/editor.html și verifici că în colț se vede versiunea veche (poate cere Ctrl+Shift+R).

## Cum afli că s-a stricat

- Testele „Teste Planora 3D” rulează la fiecare pull request și după fiecare unificare în `main`. Un X roșu pe `main` înseamnă: revino.
- Ca să nu poți unifica un pull request cu teste roșii: pe GitHub, **Settings → Branches → Add rule** pentru `main` → **Require status checks to pass** → alegi `teste`.
