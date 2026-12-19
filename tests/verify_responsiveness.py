#!/usr/bin/env python3
"""
Headless Browser Responsiveness & SSE Interrupt Latency Verification for RazvyBox.
Tests:
1. Typing Continuity Test: Focus player name <input> in a live 2-client Lobby and type
   a 16-character name slowly over 3.5s -> assert 0 blur events and all 16 chars intact.
2. Single-Click & Interrupt Latency Test: In Carcassonne (2 clients), verify SSE is open
   and Guest placing a tile reaches Host & returns confirmed state to Guest in < 500ms
   locally (or < 900ms on live Vercel) with 0 dropped clicks and 0 console errors.
"""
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
CDP_PORT = int(os.environ.get("E2E_CDP_PORT", "9246"))
IS_REMOTE = URL.startswith("https://")
MAX_LATENCY_MS = float(os.environ.get("MAX_LATENCY_MS", "900" if IS_REMOTE else "500"))


def run_checks(cdp):
    pool = BrowserPool(cdp)
    try:
        # Open Host (Desktop) & Guest (Mobile) in Carcassonne Lobby
        host = pool.open_page(1440, 900, URL)
        wait_for(cdp, host, "!!document.querySelector('#hub-pick-carc')", desc="hub carc")
        ev(cdp, host, "document.querySelector('#hub-pick-carc').click()")
        wait_for(cdp, host, "!!document.querySelector('#mode-host')", desc="mode-host")
        ev(cdp, host, "document.querySelector('#mode-host').click()")
        code = wait_for(cdp, host, "window.__carcassonneUI?.mp?.roomCode || ''", desc="carc room code")

        guest = pool.open_page(390, 844, f"{URL}/?room={code}")
        wait_for(cdp, host, "(window.__carcassonneUI?.mp?.lobby?.seats?.filter(s => s.claimed && !s.isBot)?.length || 0) >= 2", desc="guest joined")
        wait_for(cdp, guest, "!!document.querySelector('#lobby-seats input[type=\"text\"]')", desc="guest lobby input")

        # Verify SSE EventSource is connected on both clients!
        wait_for(cdp, host, "window.__carcassonneUI?.mp?._sseOpen === true", desc="host SSE open")
        wait_for(cdp, guest, "window.__carcassonneUI?.mp?._sseOpen === true", desc="guest SSE open")

        # --- TEST 1: Typing Continuity Test (16 chars slowly over ~3.5s) ---
        target_name = "ArchitectRazvan9"
        assert len(target_name) == 16
        ev(cdp, guest, """(() => {
          const inp = document.querySelector('#lobby-seats input[type="text"]');
          window.__blurCount = 0;
          window.__trackedInput = inp;
          inp.addEventListener('blur', () => { window.__blurCount++; });
          inp.focus();
          inp.value = '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        })()""")

        t_type_start = time.perf_counter()
        for ch in target_name:
            cdp.call("Input.dispatchKeyEvent", {"type": "keyDown", "text": ch, "key": ch}, guest)
            cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": ch}, guest)
            time.sleep(0.22)  # 16 * 0.22s = ~3.52s spanning multiple sync/heartbeat windows
        type_dur = time.perf_counter() - t_type_start

        typing_res = ev(cdp, guest, """(() => ({
          stillFocused: document.activeElement === window.__trackedInput,
          blurCount: window.__blurCount,
          value: window.__trackedInput.value
        }))()""")
        assert typing_res["stillFocused"], f"Input lost focus while typing! {typing_res}"
        assert typing_res["blurCount"] == 0, f"Input blurred {typing_res['blurCount']} times while typing!"
        assert typing_res["value"] == target_name, f"Typed value corrupted: got {typing_res['value']!r}, expected {target_name!r}"
        # Blur to flush any deferred updates
        ev(cdp, guest, "window.__trackedInput.blur()")
        print(f"  [PASS] Typing Continuity Test: 16/16 chars intact over {type_dur:.2f}s, 0 blurs")

        # --- TEST 2: Single-Click & Interrupt Latency Test ---
        ev(cdp, host, "document.querySelector('#btn-start-game').click()")
        wait_for(cdp, host, "window.__carcassonneUI?.state?.phase === 'PLACE_TILE'", desc="host game start")
        wait_for(cdp, guest, "window.__carcassonneUI?.state?.phase === 'PLACE_TILE'", desc="guest game start")

        place_js = """(async () => {
          const { getLegalPlacements } = await import('/js/games/carcassonne/engine/board.js');
          const ui = window.__carcassonneUI;
          const slot = getLegalPlacements(ui.state, ui.state.activeTile)[0];
          ui.handlePlaceTile(slot.x, slot.y, slot.rot);
          return true;
        })()"""

        # Host places tile #1 & skips -> Guest's turn
        ev(cdp, host, place_js)
        wait_for(cdp, host, "window.__carcassonneUI?.state?.phase === 'PLACE_FIGURE_OR_ACTION'", desc="host figure phase")
        ev(cdp, host, "window.__carcassonneUI._handleSkipKey()")
        wait_for(cdp, guest, "window.__carcassonneUI?.state?.currentPlayerIndex === 1 && window.__carcassonneUI?.state?.phase === 'PLACE_TILE'", desc="guest turn ready")

        # Pre-compute Guest's legal placement so timing measures ONLY action -> Host -> SSE -> Guest round-trip!
        slot = ev(cdp, guest, """(async () => {
          const { getLegalPlacements } = await import('/js/games/carcassonne/engine/board.js');
          const ui = window.__carcassonneUI;
          return getLegalPlacements(ui.state, ui.state.activeTile)[0];
        })()""")

        t0 = time.perf_counter()
        ev(cdp, guest, f"window.__carcassonneUI.handlePlaceTile({slot['x']}, {slot['y']}, {slot['rot']})")
        # Poll CDP tightly (every 10ms) to measure true browser-to-browser SSE round-trip latency
        deadline = time.perf_counter() + 5.0
        confirmed = False
        while time.perf_counter() < deadline:
            ok = ev(cdp, guest, "window.__carcassonneUI?.state?.phase === 'PLACE_FIGURE_OR_ACTION' && window.__carcassonneUI?.state?.board?.size === 3")
            if ok:
                confirmed = True
                break
            time.sleep(0.01)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        assert confirmed, "Guest tile placement was not confirmed!"
        assert dt_ms < MAX_LATENCY_MS, f"SSE round-trip latency too slow: {dt_ms:.1f}ms (limit {MAX_LATENCY_MS:.0f}ms)"
        print(f"  [PASS] SSE Interrupt Round-Trip Latency: {dt_ms:.1f}ms (limit < {MAX_LATENCY_MS:.0f}ms, 0 dropped clicks)")

        errs = cdp.drain_errors()
        assert not errs, f"Console/runtime errors detected: {errs[:5]}"
        print(f"\n=== RESPONSIVENESS VERIFICATION PASSED ON {URL} (0 CONSOLE ERRORS) ===")
    finally:
        pool.close_all()


def main():
    user_dir = tempfile.mkdtemp(prefix="razvy_resp_")
    proc = subprocess.Popen(
        [BRAVE, "--headless=new", f"--remote-debugging-port={CDP_PORT}", f"--user-data-dir={user_dir}",
         "--no-first-run", "--disable-gpu", "--mute-audio", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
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
        print(f"Running Responsiveness & SSE Latency Verification against {URL}...")
        run_checks(cdp)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
