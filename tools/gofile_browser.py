#!/usr/bin/env python3
"""Deschide linkuri gofile într-un Chromium adevărat (ca Igor pe telefon) și spune ce vede: fișier descărcabil sau „premium"."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(user_agent="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
    for url in sys.argv[1:]:
        api = []
        pg.on("response", lambda r: api.append(r) if "api.gofile.io/contents" in r.url else None)
        try:
            pg.goto(url, wait_until="networkidle", timeout=60000)
            pg.wait_for_timeout(5000)
            txt = pg.inner_text("body")[:600].replace("\n", " | ")
            js = ""
            for r in api[-1:]:
                try:
                    js = r.text()[:300]
                except Exception as e:
                    js = str(e)
            print(f"== {url}\nPAGINA: {txt}\nAPI: {js}\n", flush=True)
        except Exception as e:
            print(f"== {url}\nEROARE: {e}\n", flush=True)
    b.close()
