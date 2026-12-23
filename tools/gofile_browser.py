#!/usr/bin/env python3
"""Deschide linkuri gofile într-un Chromium adevărat (ca Igor pe telefon), apasă Download și spune dacă pornește descărcarea."""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(accept_downloads=True, user_agent="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
    pg = ctx.new_page()
    for url in sys.argv[1:]:
        try:
            pg.goto(url, wait_until="networkidle", timeout=60000)
            pg.wait_for_timeout(4000)
            txt = pg.inner_text("body")
            nume = [l for l in txt.splitlines() if l.strip().endswith(".mp4")]
            try:
                with pg.expect_download(timeout=30000) as d:
                    pg.get_by_text("Download", exact=True).first.click()
                dl = d.value
                print(f"== {url}\nFIȘIER: {nume}\nDESCĂRCARE PORNITĂ: {dl.suggested_filename} de la {dl.url[:80]}", flush=True)
                dl.cancel()
            except Exception as e:
                print(f"== {url}\nFIȘIER: {nume}\nDESCĂRCAREA NU PORNEȘTE: {e}\nPAGINA: {txt[:400]!r}", flush=True)
        except Exception as e:
            print(f"== {url}\nEROARE: {e}", flush=True)
    b.close()
