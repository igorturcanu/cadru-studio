# Părerile lui Igor despre mostre

Câte un fișier pe părere: `NR.json`, unde NR e numărul issue-ului „Părere muzică: 👍/👎 nume.mp3”.
Le scrie robotul `.github/workflows/pareri-muzica.yml`; `tools/urechea_om.py` le citește pe toate, în ordinea
numerelor, și mută puțin limitele Urechii după ele. O părere greșită se șterge ștergând fișierul ei.
