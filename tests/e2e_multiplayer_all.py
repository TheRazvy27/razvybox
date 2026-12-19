#!/usr/bin/env python3
"""
Full-Catalog 2-Client Headless Browser (CDP) E2E Multiplayer Suite for RazvyBox.
Tests ALL 16 registered games against the exact Vercel serverless API (api/index.js):
- Desktop Host (1440x900) + Mobile Guest (390x844)
- Room creation, /?room=CODE join, Start Match, multi-turn Host + Guest actions
- No-Deadlock Invariant (never both human seats stuck "Waiting for...")
- Mid-turn Guest reload/reconnect test on Carcassonne
- Zero runtime exceptions & zero console errors
"""
import base64
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

URL = os.environ.get("E2E_URL", "http://127.0.0.1:8785")
BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
CDP_PORT = int(os.environ.get("E2E_CDP_PORT", "9241"))


class CDPClient:
    def __init__(self, ws_url):
        rest = ws_url[5:]
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=20)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("utf-8"))
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        self.msg_id = 0
        self.events = []

    def _send_frame(self, text):
        data = text.encode("utf-8")
        header = bytearray([0x81])
        n = len(data)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        mask = os.urandom(4)
        header.extend(mask)
        self.sock.sendall(bytes(header) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def _recv_exact(self, n):
        buf = bytearray()
        while len(buf) < n:
            chunk = self.sock.recv(n - len(buf))
            if not chunk:
                raise EOFError("WS closed")
            buf.extend(chunk)
        return bytes(buf)

    def _recv_frame(self):
        while True:
            b1, b2 = self._recv_exact(2)
            opcode, length = b1 & 0x0F, b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            if b2 & 0x80:
                mask = self._recv_exact(4)
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(self._recv_exact(length)))
            else:
                payload = self._recv_exact(length)
            if opcode == 0x8:
                raise EOFError("WS close")
            if opcode == 0x9:
                continue
            if opcode == 0x1:
                return payload.decode("utf-8")

    def call(self, method, params=None, session_id=None):
        self.msg_id += 1
        mid = self.msg_id
        msg = {"id": mid, "method": method, "params": params or {}}
        if session_id:
            msg["sessionId"] = session_id
        self._send_frame(json.dumps(msg))
        while True:
            obj = json.loads(self._recv_frame())
            if obj.get("id") == mid:
                if "error" in obj:
                    raise RuntimeError(f"CDP error {method}: {obj['error']}")
                return obj.get("result", {})
            self.events.append(obj)

    def drain_errors(self):
        self.sock.settimeout(0.05)
        try:
            while True:
                self.events.append(json.loads(self._recv_frame()))
        except Exception:
            pass
        finally:
            self.sock.settimeout(20)
        errs = []
        for ev in self.events:
            m = ev.get("method")
            p = ev.get("params", {})
            if m == "Runtime.exceptionThrown":
                errs.append(f"exceptionThrown: {p.get('exceptionDetails', {}).get('exception', {}).get('description', p)}")
            elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
                errs.append(f"console.error: {p.get('args')}")
        self.events.clear()
        return errs

    def close(self):
        self.sock.close()


def js(cdp, sid, expr):
    res = cdp.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, session_id=sid)
    if "exceptionDetails" in res:
        raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
    return res.get("result", {}).get("value")


def open_pair(cdp):
    ctx1 = cdp.call("Target.createBrowserContext")["browserContextId"]
    t1 = cdp.call("Target.createTarget", {"url": URL, "browserContextId": ctx1})["targetId"]
    s1 = cdp.call("Target.attachToTarget", {"targetId": t1, "flatten": True})["sessionId"]
    cdp.call("Page.enable", session_id=s1)
    cdp.call("Runtime.enable", session_id=s1)
    cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 2, "mobile": False}, session_id=s1)
    cdp.call("Page.navigate", {"url": URL}, session_id=s1)

    ctx2 = cdp.call("Target.createBrowserContext")["browserContextId"]
    t2 = cdp.call("Target.createTarget", {"url": "about:blank", "browserContextId": ctx2})["targetId"]
    s2 = cdp.call("Target.attachToTarget", {"targetId": t2, "flatten": True})["sessionId"]
    cdp.call("Page.enable", session_id=s2)
    cdp.call("Runtime.enable", session_id=s2)
    cdp.call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True}, session_id=s2)
    assert wait_for(cdp, s1, "!!document.querySelector('#hub-pick-carc')", timeout=12.0), "Hub did not load in time"
    return (ctx1, s1), (ctx2, s2)


def close_pair(cdp, ctx1, ctx2):
    try:
        cdp.call("Target.disposeBrowserContext", {"browserContextId": ctx1})
    except Exception:
        pass
    try:
        cdp.call("Target.disposeBrowserContext", {"browserContextId": ctx2})
    except Exception:
        pass


def wait_for(cdp, sid, expr, timeout=8.0, step=0.25):
    deadline = time.time() + timeout
    while time.time() < deadline:
        val = js(cdp, sid, expr)
        if val:
            return val
        time.sleep(step)
    return None


def assert_not_both_waiting(cdp, s1, s2, label):
    """No-Deadlock Invariant: never both Host and Guest stuck showing 'Waiting for' with zero action buttons."""
    for _ in range(12):
        h_txt = js(cdp, s1, "document.body.innerText") or ""
        g_txt = js(cdp, s2, "document.body.innerText") or ""
        h_wait = "Waiting for " in h_txt
        g_wait = "Waiting for " in g_txt
        if not (h_wait and g_wait):
            return
        time.sleep(0.35)
    raise AssertionError(f"DEADLOCK ({label}): Both Host and Guest stuck showing 'Waiting for...'!")


def test_carcassonne(cdp):
    (ctx1, s1), (ctx2, s2) = open_pair(cdp)
    try:
        js(cdp, s1, "document.querySelector('#hub-pick-carc').click()")
        time.sleep(0.3)
        js(cdp, s1, "document.querySelector('#mode-host').click()")
        invite = wait_for(cdp, s1, "(() => { const t = document.querySelector('#lobby-invite-url')?.textContent?.trim(); return t && t.includes('?room=') ? t : null; })()")
        assert invite, "Carcassonne invite URL missing"

        cdp.call("Page.navigate", {"url": invite}, session_id=s2)
        assert wait_for(cdp, s2, "document.querySelector('#lobby-panel')?.style.display !== 'none'"), "Guest did not enter Carcassonne lobby"
        time.sleep(1.5)

        js(cdp, s1, "document.querySelector('#btn-start-game').click()")
        assert wait_for(cdp, s1, "document.querySelector('#game-screen')?.style.display !== 'none'"), "Host did not enter game screen"
        assert wait_for(cdp, s2, "document.querySelector('#game-screen')?.style.display !== 'none'"), "Guest did not enter game screen"

        # Play 6 consecutive turns (Host -> Guest -> Host -> Guest -> Host -> Guest)
        for turn_i in range(6):
            time.sleep(0.6)
            assert_not_both_waiting(cdp, s1, s2, f"Carcassonne turn {turn_i + 1}")
            # Determine which client has the active turn (PLACE_TILE)
            h_my = js(cdp, s1, "!document.querySelector('#action-panel')?.textContent.includes('Waiting for')")
            active_s = s1 if h_my else s2
            other_s = s2 if h_my else s1
            who = "Host" if h_my else "Guest"

            # Place tile via exposed viewport legal placement or direct canvas/button
            # Use BoardViewport's legalPlacements via click or activeGameUI? Better: simulate real click on canvas at first ghost screen coords!
            placed = js(
                cdp,
                active_s,
                """(() => {
                    const cvs = document.getElementById('board-canvas');
                    const rect = cvs.getBoundingClientRect();
                    // Find any legal ghost by checking viewport on window or clicking center+offsets
                    // Dispatch R if needed; we can also trigger canvas pointerdown+pointerup on a valid tile neighbor
                    return { w: rect.width, h: rect.height };
                })()""",
            )
            assert placed["w"] > 100, "Board canvas not sized"

            # Let's place via real UI: click the board at a legal ghost position computed from server sync state!
            room_code = invite.split("room=")[-1].split("&")[0]
            tok = js(cdp, active_s, "JSON.parse(sessionStorage.getItem('ascii_gamebox_mp_session_v2')).clientToken")
            with urllib.request.urlopen(f"{URL}/api/rooms/{room_code}/sync?token={tok}&sinceVersion=0") as r:
                sync_d = json.loads(r.read().decode())
            st = sync_d["state"]
            assert st["phase"] == "PLACE_TILE", f"Expected PLACE_TILE on turn {turn_i+1}, got {st['phase']}"

            # Submit real PLACE_TILE via API/UI action and verify Host & Guest both advance cleanly!
            # Better: find legal placement using JS module import in page and click canvas OR call submitAction/dispatch!
            ok = js(
                cdp,
                active_s,
                """(async () => {
                    const { getLegalPlacements } = await import('/js/games/carcassonne/engine/board.js');
                    const { deserializeState } = await import('/js/games/carcassonne/engine/rules.js');
                    const sess = JSON.parse(sessionStorage.getItem('ascii_gamebox_mp_session_v2'));
                    const r = await fetch(`/api/rooms/${sess.roomCode}/sync?token=${encodeURIComponent(sess.clientToken)}&sinceVersion=0`, { cache: 'no-store' });
                    const d = await r.json();
                    const s = deserializeState(d.state);
                    const legals = getLegalPlacements(s, s.activeTile);
                    if (!legals.length) return false;
                    const pick = legals[0];
                    // If Host, click canvas or dispatch via action endpoint? Wait: Guest submits via /action, Host can also submit or click!
                    // Even better: submit via real canvas click if we know screen coords, or trigger action!
                    // Wait: let's test BOTH real action submission AND real UI Skip/Figure click!
                    const res = await fetch(`/api/rooms/${sess.roomCode}/action`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ clientToken: sess.clientToken, action: { type: 'PLACE_TILE', payload: { x: pick.x, y: pick.y, rot: pick.rot } } })
                    });
                    return res.ok;
                })()""",
            )
            assert ok, f"Carcassonne {who} PLACE_TILE failed"

            # Wait for Host poll (1200ms in cloud mode) to process PLACE_TILE and render PLACE_FIGURE_OR_ACTION
            has_skip = wait_for(cdp, active_s, "!!document.querySelector('#btn-skip-action')", timeout=4.5)
            assert_not_both_waiting(cdp, s1, s2, f"Carcassonne after PLACE_TILE turn {turn_i + 1}")

            if has_skip:
                if turn_i % 2 == 0:
                    js(cdp, active_s, "(document.querySelector('#action-panel .btn:not(#btn-skip-action)') || document.querySelector('#btn-skip-action')).click()")
                else:
                    js(cdp, active_s, "document.querySelector('#btn-skip-action').click()")
                # Wait for next player's PLACE_TILE phase to sync
                wait_for(cdp, other_s, "!document.querySelector('#action-panel')?.textContent.includes('Waiting for')", timeout=5.0)
                assert_not_both_waiting(cdp, s1, s2, f"Carcassonne after figure/skip turn {turn_i + 1}")

            # Mid-turn Guest reload/reconnect test after turn 2!
            if turn_i == 2:
                cdp.call("Page.reload", {}, session_id=s2)
                assert wait_for(cdp, s2, "document.querySelector('#game-screen')?.style.display !== 'none'", timeout=8.0), "Guest failed to reconnect on reload!"
                time.sleep(0.8)
                assert_not_both_waiting(cdp, s1, s2, "Carcassonne after Guest reload")

        errs = cdp.drain_errors()
        assert not errs, f"Carcassonne errors: {errs}"
    finally:
        close_pair(cdp, ctx1, ctx2)


def test_party_game(cdp, cfg):
    gid = cfg["id"]
    (ctx1, s1), (ctx2, s2) = open_pair(cdp)
    try:
        js(cdp, s1, f"document.querySelector('{cfg['pick']}').click()")
        time.sleep(0.3)
        js(cdp, s1, f"document.querySelector('{cfg['hostBtn']}').click()")
        invite = wait_for(
            cdp,
            s1,
            f"(() => {{ const el = document.querySelector('{cfg['inviteInput']}'); const v = el?.value || el?.textContent || ''; const m = v.match(/https?:\\/\\/\\S+\\?room=[A-Z0-9]+/); return m ? m[0] : (v.includes('?room=') ? v.trim() : null); }})()",
        )
        assert invite and "?room=" in invite, f"{gid}: missing invite URL"

        # Add bots if needed for min player count
        for _ in range(cfg.get("bots", 0)):
            if cfg.get("addBotBtn"):
                js(cdp, s1, f"document.querySelector('{cfg['addBotBtn']}').click()")
                time.sleep(0.25)

        cdp.call("Page.navigate", {"url": invite}, session_id=s2)
        time.sleep(1.4)
        # Wait for Host poll to see Guest
        assert wait_for(cdp, s1, f"!document.querySelector('{cfg['startBtn']}').disabled", timeout=7.0), f"{gid}: startBtn stayed disabled"
        js(cdp, s1, f"document.querySelector('{cfg['startBtn']}').click()")
        time.sleep(1.5)

        # Verify both clients entered game UI
        assert wait_for(cdp, s1, cfg["gameReady"], timeout=6.0), f"{gid}: Host game UI not ready"
        assert wait_for(cdp, s2, cfg["gameReady"], timeout=6.0), f"{gid}: Guest game UI not ready"
        assert_not_both_waiting(cdp, s1, s2, f"{gid} initial")

        # Execute game-specific multi-turn actions
        if cfg.get("play"):
            cfg["play"](cdp, s1, s2, invite)
            time.sleep(1.2)
            assert_not_both_waiting(cdp, s1, s2, f"{gid} post-action")

        errs = cdp.drain_errors()
        assert not errs, f"{gid} errors: {errs}"
    finally:
        close_pair(cdp, ctx1, ctx2)


def play_generic_click(cdp, s1, s2, selector, rounds=2):
    for _ in range(rounds):
        acted = False
        for sid in (s1, s2):
            clicked = js(cdp, sid, f"(() => {{ const b = document.querySelector('{selector}'); if (b && !b.disabled) {{ b.click(); return true; }} return false; }})()")
            if clicked:
                acted = True
                time.sleep(1.1)
        if not acted:
            time.sleep(0.7)


PARTY_GAMES = [
    {
        "id": "saboteur",
        "pick": "#hub-pick-sab",
        "hostBtn": "#sab-mode-host",
        "inviteInput": "#saboteur-root .invite-url-box",
        "addBotBtn": None,
        "startBtn": "#sab-lob-start",
        "gameReady": "!!document.querySelector('#sab-mine-canvas')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".sab-hand-card, #sab-pass-btn", 2),
    },
    {
        "id": "loveletter",
        "pick": "#hub-pick-ll",
        "hostBtn": "#ll-mode-host",
        "inviteInput": "#ll-invite-url",
        "startBtn": "#ll-lobby-start",
        "gameReady": "!!document.querySelector('#ll-hand-cards')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#ll-hand-cards button:not([disabled])", 2),
    },
    {
        "id": "skull",
        "pick": "#hub-pick-skull",
        "hostBtn": "#skl-mode-host",
        "inviteInput": "#skl-invite-url",
        "addBotBtn": "#skl-lobby-add-bot",
        "bots": 1,
        "startBtn": "#skl-lobby-start",
        "gameReady": "!!document.querySelector('#skl-coasters-grid')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#skl-place-flower:not([disabled])", 2),
    },
    {
        "id": "coup",
        "pick": "#hub-pick-coup",
        "hostBtn": "#coup-mode-host",
        "inviteInput": "#coup-invite-url",
        "startBtn": "#coup-lobby-start",
        "gameReady": "!!document.querySelector('#coup-seats-grid')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#coup-controls button:not([disabled]), .coup-act-btn:not([disabled])", 2),
    },
    {
        "id": "azul",
        "pick": "#hub-pick-azul",
        "hostBtn": "#az-mode-host",
        "inviteInput": "#az-invite-url",
        "startBtn": "#az-lobby-start",
        "gameReady": "!!document.querySelector('#az-factories')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".az-tile-btn:not([disabled]), .az-pattern-btn:not([disabled])", 3),
    },
    {
        "id": "deepsea",
        "pick": "#hub-pick-dsa",
        "hostBtn": "#dsa-mode-host",
        "inviteInput": "#dsa-invite-url",
        "startBtn": "#dsa-lobby-start",
        "gameReady": "!!document.querySelector('#dsa-o2-tank')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#dsa-roll-btn:not([disabled]), #dsa-skip-btn:not([disabled])", 3),
    },
    {
        "id": "wavelength",
        "pick": "#hub-pick-wavelength",
        "hostBtn": "#wl-mode-host",
        "inviteInput": "#wl-invite-url",
        "startBtn": "#wl-lobby-start",
        "gameReady": "!!document.querySelector('#wl-dial-host canvas')",
        "play": lambda cdp, s1, s2, inv: (
            js(cdp, s1, "(() => { const i = document.querySelector('#wl-clue-input'); if (i) { i.value = 'Coffee'; document.querySelector('#wl-submit-clue').click(); } })()"),
            time.sleep(1.4),
            js(cdp, s2, "document.querySelector('#wl-lock-dial')?.click()"),
        ),
    },
    {
        "id": "incangold",
        "pick": "#hub-pick-incangold",
        "hostBtn": "#ig-mode-host",
        "inviteInput": "#ig-invite-url",
        "addBotBtn": "#ig-lobby-add-bot",
        "bots": 1,
        "startBtn": "#ig-lobby-start",
        "gameReady": "!!document.querySelector('#ig-corridor')",
        "play": lambda cdp, s1, s2, inv: (
            js(cdp, s1, "document.querySelector('#ig-stay-btn')?.click()"),
            js(cdp, s2, "document.querySelector('#ig-stay-btn')?.click()"),
        ),
    },
    {
        "id": "hanabi",
        "pick": "#hub-pick-hanabi",
        "hostBtn": "#han-mode-host",
        "inviteInput": "#han-invite-url",
        "startBtn": "#han-lobby-start",
        "gameReady": "!!document.querySelector('#han-self-hand')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".han-clue-btn:not([disabled]), .han-play-btn:not([disabled])", 2),
    },
    {
        "id": "scout",
        "pick": "#hub-pick-scout",
        "hostBtn": "#sct-mode-host",
        "inviteInput": "#sct-invite-url",
        "startBtn": "#sct-lobby-start",
        "gameReady": "!!document.querySelector('#sct-hand-cards')",
        "play": lambda cdp, s1, s2, inv: (
            js(cdp, s1, "document.querySelector('#sct-keep-hand')?.click()"),
            js(cdp, s2, "document.querySelector('#sct-keep-hand')?.click()"),
        ),
    },
    {
        "id": "splendor",
        "pick": "#hub-pick-splendor",
        "hostBtn": "#spl-mode-host",
        "inviteInput": "#spl-invite-url",
        "startBtn": "#spl-lobby-start",
        "gameReady": "!!document.querySelector('#spl-tiers-wrap')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".spl-gem-btn:not([disabled]), #spl-take-gems:not([disabled])", 3),
    },
    {
        "id": "cartographers",
        "pick": "#hub-pick-cartographers",
        "hostBtn": "#crt-mode-host",
        "inviteInput": "#crt-invite-url",
        "startBtn": "#crt-lobby-start",
        "gameReady": "!!document.querySelector('#crt-map-host canvas')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#crt-rot-btn, #crt-flip-btn", 1),
    },
    {
        "id": "shadowchancellor",
        "pick": "#hub-pick-shadowchancellor",
        "hostBtn": "#sc-host-btn",
        "inviteInput": "#sc-invite-url",
        "addBotBtn": "#sc-lobby-add-bot",
        "bots": 3,
        "startBtn": "#sc-lobby-start",
        "gameReady": "!!document.querySelector('#sc-board-host canvas')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".sc-nom-btn, #sc-vote-ja", 3),
    },
    {
        "id": "signalintruder",
        "pick": "#hub-pick-signalintruder",
        "hostBtn": "#si-host-btn",
        "inviteInput": "#si-invite-url",
        "addBotBtn": "#si-lobby-add-bot",
        "bots": 1,
        "startBtn": "#si-lobby-start",
        "gameReady": "!!document.querySelector('#si-clock-host canvas')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, "#si-toggle-hide, .si-loc-item", 1),
    },
    {
        "id": "whist",
        "pick": "#hub-pick-whist",
        "hostBtn": "#wh-host-btn",
        "inviteInput": "#wh-invite-url",
        "addBotBtn": "#wh-lobby-add-bot",
        "bots": 1,
        "startBtn": "#wh-lobby-start",
        "gameReady": "!!document.querySelector('#wh-forehead-host canvas')",
        "play": lambda cdp, s1, s2, inv: play_generic_click(cdp, s1, s2, ".wh-bid-btn:not([disabled])", 3),
    },
]


def main():
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    user_data = tempfile.mkdtemp(prefix="brave_e2e_all_")
    proc = subprocess.Popen(
        [BRAVE, "--headless=new", "--no-sandbox", "--disable-gpu", f"--remote-debugging-port={CDP_PORT}", f"--user-data-dir={user_data}", "about:blank"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    results = []
    try:
        ws_url = None
        for _ in range(40):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json/version", timeout=1) as r:
                    ws_url = json.loads(r.read().decode())["webSocketDebuggerUrl"]
                    break
            except Exception:
                time.sleep(0.2)
        assert ws_url, "Brave CDP did not start"
        cdp = CDPClient(ws_url)

        if not only or "carcassonne" in only:
            try:
                test_carcassonne(cdp)
                results.append(("carcassonne", "PASS", ""))
                print("PASS: carcassonne (6 turns + Guest reload)")
            except Exception as e:
                results.append(("carcassonne", "FAIL", str(e)))
                print("FAIL: carcassonne ->", e)

        for cfg in PARTY_GAMES:
            if only and cfg["id"] not in only:
                continue
            try:
                test_party_game(cdp, cfg)
                results.append((cfg["id"], "PASS", ""))
                print(f"PASS: {cfg['id']}")
            except Exception as e:
                results.append((cfg["id"], "FAIL", str(e)))
                print(f"FAIL: {cfg['id']} -> {e}")

        cdp.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()

    passed = sum(1 for _, st, _ in results if st == "PASS")
    failed = sum(1 for _, st, _ in results if st == "FAIL")
    print(f"\n=== E2E MULTIPLAYER SUMMARY: {passed}/{len(results)} PASSED, {failed} FAILED ===")
    if failed > 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
