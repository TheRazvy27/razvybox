#!/usr/bin/env python3
"""
SDD-19 Automated Graphics Scaling & Bounding-Box Invariance Verification for RazvyBox.
Tests Incan Gold, Love Letter, Coup, Saboteur, Romanian Whist, Skull, Azul, and Carcassonne
across Desktop (1440x900: 1x -> 2x -> 4x) and Mobile (390x844: 1x -> 2x):
1. CSS Bounding Box Invariance: rect.width & rect.height stay identical (+/- 2px) across tiers.
2. Backing Canvas Density Increase: internal canvas width increases 1x < 2x <= 4x (capped <= 768px).
3. Zero mobile horizontal overflow & zero console errors.
4. Captures screenshots of Incan Gold (1x, 2x, 4x) and representative card games for visual inspection.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from e2e_multiplayer_all import CDPClient, BRAVE
from e2e_stress_multiplayer import BrowserPool, ev, wait_for

URL = os.environ.get("E2E_URL", "http://127.0.0.1:8785")
CDP_PORT = int(os.environ.get("E2E_CDP_PORT", "9247"))
SHOT_DIR = os.environ.get(
    "SHOT_DIR",
    "/Users/nicholas/.gemini/antigravity-cli/brain/d9ba8630-7516-4426-b48a-e8677c4cd5a2/scratch",
)

GAMES = [
    {
        "id": "incangold",
        "pick": "#hub-pick-incangold",
        "start": "#ig-start-btn",
        "canvas": ".ig-chamber-canvas",
        "ready": "!!document.querySelector('.ig-chamber-canvas')",
        "shots": ["standard", "ultra", "ultra4x"],
    },
    {
        "id": "loveletter",
        "pick": "#hub-pick-ll",
        "start": "#ll-start-btn",
        "canvas": ".ll-tarot-canvas",
        "ready": "!!document.querySelector('.ll-tarot-canvas')",
        "shots": ["ultra"],
    },
    {
        "id": "coup",
        "pick": "#hub-pick-coup",
        "start": "#coup-start-btn",
        "canvas": ".coup-portrait-canvas",
        "ready": "!!document.querySelector('.coup-portrait-canvas')",
        "shots": ["ultra"],
    },
    {
        "id": "whist",
        "pick": "#hub-pick-whist",
        "start": "#wh-start-btn",
        "canvas": "#wh-forehead-host canvas, #wh-hand-host canvas",
        "ready": "!!document.querySelector('#wh-forehead-host canvas, #wh-hand-host canvas')",
        "shots": ["ultra"],
    },
    {
        "id": "skull",
        "pick": "#hub-pick-skull",
        "start": "#skl-start-btn",
        "canvas": ".skl-coaster-canvas",
        "ready": "!!document.querySelector('.skl-coaster-canvas')",
        "shots": [],
    },
    {
        "id": "azul",
        "pick": "#hub-pick-azul",
        "start": "#az-start-btn",
        "canvas": "#az-factories canvas",
        "ready": "!!document.querySelector('#az-factories canvas')",
        "shots": [],
    },
    {
        "id": "saboteur",
        "pick": "#hub-pick-sab",
        "start": "#sab-start-btn",
        "canvas": "#sab-mine-canvas",
        "ready": "!!document.querySelector('#sab-mine-canvas')",
        "shots": [],
    },
    {
        "id": "carcassonne",
        "pick": "#hub-pick-carc",
        "start": "#btn-start-game",
        "canvas": "#board-canvas",
        "ready": "document.querySelector('#game-screen')?.style.display !== 'none' && !!document.querySelector('#board-canvas')",
        "shots": [],
    },
]


def set_quality(cdp, sid, quality):
    ev(cdp, sid, f"(async()=>{{ const m = await import('/js/core/ascii-atlas.js'); m.setGfxQuality('{quality}'); }})()")
    time.sleep(0.2)


def measure_canvas(cdp, sid, game):
    if game["id"] == "saboteur":
        return ev(cdp, sid, """(async () => {
          const el = document.querySelector('#sab-mine-canvas');
          const r = el.getBoundingClientRect();
          const { getCachedMineCardCanvas } = await import('/js/games/saboteur/render/ascii-mine.js');
          const st = window.__carcassonneUI?.state;
          const cell = st?.board ? Object.values(st.board)[0] : null;
          const card = cell?.card || cell?.def || st?.players?.[0]?.hand?.find(h => h.kind === 'PATH');
          const c = getCachedMineCardCanvas(card, 0, true, 1, null);
          return { cssW: Math.round(r.width), cssH: Math.round(r.height), pxW: c.width, pxH: c.height };
        })()""")
    if game["id"] == "carcassonne":
        return ev(cdp, sid, """(async () => {
          const el = document.querySelector('#board-canvas');
          const r = el.getBoundingClientRect();
          const { getCachedTileCanvas } = await import('/js/games/carcassonne/render/ascii-shader.js');
          const tile = window.__carcassonneUI?.state?.activeTile;
          const c = tile ? getCachedTileCanvas(tile, 0, true, 1, true) : { width: el.width, height: el.height };
          return { cssW: Math.round(r.width), cssH: Math.round(r.height), pxW: c.width, pxH: c.height };
        })()""")
    return ev(cdp, sid, f"""(() => {{
      const el = document.querySelector({json.dumps(game['canvas'])});
      const r = el.getBoundingClientRect();
      return {{ cssW: Math.round(r.width), cssH: Math.round(r.height), pxW: el.width, pxH: el.height }};
    }})()""")


def save_shot(cdp, sid, name):
    os.makedirs(SHOT_DIR, exist_ok=True)
    res = cdp.call("Page.captureScreenshot", {"format": "png"}, sid)
    path = os.path.join(SHOT_DIR, name)
    with open(path, "wb") as f:
        f.write(base64.b64decode(res["data"]))
    return path


def verify_game(cdp, game):
    pool = BrowserPool(cdp)
    try:
        # --- DESKTOP 1440x900: 1x -> 2x -> 4x ---
        desk = pool.open_page(1440, 900, URL)
        wait_for(cdp, desk, f"!!document.querySelector('{game['pick']}')", desc=f"{game['id']} hub")
        ev(cdp, desk, f"document.querySelector('{game['pick']}').click()")
        wait_for(cdp, desk, f"!!document.querySelector('{game['start']}')", desc=f"{game['id']} start btn")
        ev(cdp, desk, f"document.querySelector('{game['start']}').click()")
        wait_for(cdp, desk, game["ready"], desc=f"{game['id']} ready")

        # For Incan Gold, also flip extra chambers so Treasure + Hazard show in screenshots
        if game["id"] == "incangold":
            ev(cdp, desk, "window.__carcassonneUI.dispatchAction('DECISION', { choice: 'STAY' })")
            time.sleep(0.25)
            ev(cdp, desk, "window.__carcassonneUI.dispatchAction('DECISION', { choice: 'STAY' })")
            time.sleep(0.25)

        m = {}
        for tier in ("standard", "ultra", "ultra4x"):
            set_quality(cdp, desk, tier)
            m[tier] = measure_canvas(cdp, desk, game)
            if tier in game["shots"]:
                save_shot(cdp, desk, f"gfx_{game['id']}_{tier}.png")

        # Assert CSS bounding box invariance (±2px) across 1x, 2x, 4x
        for tier in ("ultra", "ultra4x"):
            dw = abs(m[tier]["cssW"] - m["standard"]["cssW"])
            dh = abs(m[tier]["cssH"] - m["standard"]["cssH"])
            assert dw <= 2 and dh <= 2, (
                f"[{game['id']}] CSS stretched on {tier}! 1x={m['standard']} vs {tier}={m[tier]}"
            )

        # Assert internal backing pixel width genuinely increases 1x -> 2x -> 4x (or hits 768px cap)
        assert m["ultra"]["pxW"] > m["standard"]["pxW"], (
            f"[{game['id']}] Backing pxW did not increase 1x->2x: {m}"
        )
        assert m["ultra4x"]["pxW"] >= m["ultra"]["pxW"], (
            f"[{game['id']}] Backing pxW decreased 2x->4x: {m}"
        )
        assert m["ultra4x"]["pxW"] <= 768 and m["ultra4x"]["pxH"] <= 768, (
            f"[{game['id']}] Backing canvas exceeded 768px cap: {m['ultra4x']}"
        )

        # --- MOBILE 390x844: 1x -> 2x + zero horizontal overflow ---
        mob = pool.open_page(390, 844, URL)
        wait_for(cdp, mob, f"!!document.querySelector('{game['pick']}')", desc=f"{game['id']} mob hub")
        ev(cdp, mob, f"document.querySelector('{game['pick']}').click()")
        wait_for(cdp, mob, f"!!document.querySelector('{game['start']}')", desc=f"{game['id']} mob start")
        ev(cdp, mob, f"document.querySelector('{game['start']}').click()")
        wait_for(cdp, mob, game["ready"], desc=f"{game['id']} mob ready")

        mm = {}
        for tier in ("standard", "ultra"):
            set_quality(cdp, mob, tier)
            mm[tier] = measure_canvas(cdp, mob, game)
            ov = ev(cdp, mob, "({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
            assert ov["sw"] <= ov["iw"] + 2, f"[{game['id']}] Mobile overflow at {tier}: {ov}"
        dw_m = abs(mm["ultra"]["cssW"] - mm["standard"]["cssW"])
        dh_m = abs(mm["ultra"]["cssH"] - mm["standard"]["cssH"])
        assert dw_m <= 2 and dh_m <= 2, f"[{game['id']}] Mobile CSS stretched 1x->2x: {mm}"

        print(
            f"  [PASS] {game['id']:<12} "
            f"CSS={m['standard']['cssW']}x{m['standard']['cssH']} (locked) | "
            f"pxW: 1x={m['standard']['pxW']} -> 2x={m['ultra']['pxW']} -> 4x={m['ultra4x']['pxW']} | "
            f"Mob={mm['standard']['cssW']}x{mm['standard']['cssH']}"
        )
    finally:
        pool.close_all()


def main():
    user_dir = tempfile.mkdtemp(prefix="razvy_gfx_")
    proc = subprocess.Popen(
        [BRAVE, "--headless=new", f"--remote-debugging-port={CDP_PORT}", f"--user-data-dir={user_dir}",
         "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        for _ in range(50):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json/version", timeout=1) as resp:
                    ws_url = json.loads(resp.read().decode())["webSocketDebuggerUrl"]
                    break
            except Exception:
                time.sleep(0.15)
        if not ws_url:
            raise RuntimeError("Brave CDP did not start")

        cdp = CDPClient(ws_url)
        print(f"Running SDD-19 Graphics Scaling Verification against {URL}...")
        for g in GAMES:
            verify_game(cdp, g)

        errs = cdp.drain_errors()
        assert not errs, f"Console/runtime errors detected: {errs[:5]}"
        print("\n=== ALL 8 GAMES PASSED GRAPHICS SCALING & BOUNDING-BOX INVARIANCE (0 CONSOLE ERRORS) ===")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
