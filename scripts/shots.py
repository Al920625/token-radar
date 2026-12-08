#!/usr/bin/env python3
"""shots.py — take the 3 required screenshots with headless Chromium (Playwright).
Board, a protocol detail view, and a filtered view. 1440x900, PNG.
Requires: python playwright + chromium (already in this VM: ~/.cache/ms-playwright).
Usage: python3 scripts/shots.py   (run after `node main.ts`)
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out" / "dashboard"
SHOTS = ROOT / "screenshots"

def main() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("playwright (python) is not installed; cannot take screenshots here.")
        return 1
    board = json.loads((ROOT / "out" / "board.json").read_text())
    top_slug = board["rows"][0]["slug"]
    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto((OUT / "index.html").as_uri())
        page.wait_for_timeout(800)
        page.screenshot(path=str(SHOTS / "board.png"))
        page.goto((OUT / "index.html").as_uri() + f"#detail={top_slug}")
        page.wait_for_timeout(800)
        page.screenshot(path=str(SHOTS / "detail.png"))
        page.goto((OUT / "index.html").as_uri() + "#filter=category:Lending&sort=p_5x_30d")
        page.wait_for_timeout(800)
        page.evaluate("document.querySelector('.controls').scrollIntoView({block: 'start'})")
        page.wait_for_timeout(400)
        page.screenshot(path=str(SHOTS / "filtered.png"))
        browser.close()
    for f in ("board.png", "detail.png", "filtered.png"):
        print(f, (SHOTS / f).stat().st_size, "bytes")
    print("top protocol for detail shot:", top_slug)
    return 0

if __name__ == "__main__":
    sys.exit(main())
