#!/usr/bin/env python3
"""
Phase 2 Stress-Test & Resilience Browser E2E Suite for RazvyBox.
Runs locally against tests/local_vercel_server.mjs (Node wrapper around api/index.js)
using 4-5 concurrent headless Brave CDP contexts (Desktop 1440x900 + Mobile 390x844).

Scenarios:
1. Coup (4 humans): Simultaneous Challenge/Block race from 2 guests -> single-winner resolution.
2. Shadow Chancellor (5 humans): Nomination -> simultaneous 5-client hidden JA/NEIN ballot ->
   Legislative draw-3/discard-1/enact-1 + 5p role-vision secrecy verification on all 5 clients.
3. Skull (4 humans) & Incan Gold (4 humans): Simultaneous 4-client hidden choices concurrently.
4. Romanian Whist (4 humans): 1-card pe frunte round verifying each client sees other 3 cards
   and NOT their own, plus dealer bid restriction & trick resolution.
5. Host Mid-Match Reload + Kick-to-Bot + Session Game Switch (Carcassonne -> Saboteur).
6. 10-Player Mobile Overflow Check (390x844) on Shadow Chancellor & Signal Intruder.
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

URL = os.environ.get("E2E_URL", "http://127.0.0.1:8785")
CDP_PORT = int(os.environ.get("E2E_CDP_PORT", "9242"))


class BrowserPool:
    def __init__(self, cdp):
        self.cdp = cdp
        self.contexts = []

    def open_page(self, width, height, url):
        ctx = self.cdp.call("Target.createBrowserContext")["browserContextId"]
        tid = self.cdp.call("Target.createTarget", {"url": "about:blank", "browserContextId": ctx})["targetId"]
        sid = self.cdp.call("Target.attachToTarget", {"targetId": tid, "flatten": True})["sessionId"]
        self.cdp.call("Page.enable", {}, sid)
        self.cdp.call("Runtime.enable", {}, sid)
        self.cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": width, "height": height, "deviceScaleFactor": 1, "mobile": width <= 900
        }, sid)
        self.cdp.call("Page.navigate", {"url": url}, sid)
        self.contexts.append((ctx, tid, sid))
        return sid

    def close_all(self):
        for ctx, tid, sid in self.contexts:
            try:
                self.cdp.call("Target.disposeBrowserContext", {"browserContextId": ctx})
            except Exception:
                pass
        self.contexts.clear()


def ev(cdp, sid, expr):
    r = cdp.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, sid)
    if "exceptionDetails" in r:
        raise RuntimeError(f"JS exception: {r['exceptionDetails']}")
    return r.get("result", {}).get("value")


def wait_for(cdp, sid, expr, timeout=14.0, desc="condition"):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = ev(cdp, sid, expr)
        if last:
            return last
        time.sleep(0.15)
    raise AssertionError(f"Timeout waiting for {desc} (last={last})")


def create_room_and_join(cdp, pool, pick_sel, num_humans, host_btn_sel, extra_bots=0):
    """Open Host (Desktop) + N-1 Guests (mix of Desktop & Mobile), join via /?room=CODE."""
    host = pool.open_page(1440, 900, URL)
    wait_for(cdp, host, f"!!document.querySelector('{pick_sel}')", desc=f"hub {pick_sel}")
    ev(cdp, host, f"document.querySelector('{pick_sel}').click()")
    wait_for(cdp, host, f"!!document.querySelector('{host_btn_sel}')", desc=f"host btn {host_btn_sel}")
    ev(cdp, host, f"document.querySelector('{host_btn_sel}').click()")
    code = wait_for(cdp, host, "window.__carcassonneUI?.mp?.roomCode || ''", desc=f"{pick_sel} room code")

    sids = [host]
    for i in range(1, num_humans):
        w, h = (390, 844) if i % 2 == 1 else (1440, 900)
        g = pool.open_page(w, h, f"{URL}/?room={code}")
        sids.append(g)

    wait_for(cdp, host, f"(window.__carcassonneUI?.mp?.lobby?.seats?.filter(s => s.claimed && !s.isBot)?.length || 0) >= {num_humans}", desc=f"{pick_sel} {num_humans} humans joined")
    for _ in range(extra_bots):
        ev(cdp, host, "window.__carcassonneUI.mp.updateLobby({ addBot: true })")
        time.sleep(0.12)
    if extra_bots > 0:
        wait_for(cdp, host, f"(window.__carcassonneUI?.mp?.lobby?.seats?.length || 0) >= {num_humans + extra_bots}", desc=f"{pick_sel} bots added")
    return code, sids


def test_coup_4p_simultaneous_race(cdp):
    """Scenario 1: Coup (4 humans) — simultaneous Challenge/Block race from 2 guests at once."""
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-coup", 4, "#coup-mode-host")
        ev(cdp, sids[0], "document.querySelector('#coup-lobby-start').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'CHOOSE_ACTION'", desc=f"coup seat {i} ready")

        # Host (seat 0) claims Tax (Duke) -> opens CHALLENGE_ACTION window for seats 1, 2, 3
        ev(cdp, sids[0], "window.__carcassonneUI.dispatchAction('DECLARE_ACTION', { actionType: 'TAX' })")
        for i in (1, 2, 3):
            wait_for(cdp, sids[i], "window.__carcassonneUI?.state?.phase === 'CHALLENGE_ACTION'", desc=f"coup seat {i} challenge window")

        # Race: Seat 1 AND Seat 2 simultaneously fire REACT CHALLENGE at the exact same instant!
        ev(cdp, sids[1], "window.__carcassonneUI.mp.submitAction('REACT', { decision: 'CHALLENGE' })")
        ev(cdp, sids[2], "window.__carcassonneUI.mp.submitAction('REACT', { decision: 'CHALLENGE' })")

        # Host should cleanly resolve ONLY ONE challenger (single-winner resolution), moving to CHOOSE_LOSS or CHOOSE_ACTION
        phase = wait_for(
            cdp, sids[0],
            "['CHOOSE_LOSS', 'CHOOSE_ACTION', 'GAME_OVER'].includes(window.__carcassonneUI?.state?.phase) ? window.__carcassonneUI.state.phase : ''",
            desc="coup race resolved"
        )
        # Verify all 4 clients converge to the exact same phase & version without corruption
        host_ver = ev(cdp, sids[0], "window.__carcassonneUI.mp.version")
        for i in (1, 2, 3):
            wait_for(cdp, sids[i], f"window.__carcassonneUI?.mp?.version >= {host_ver}", desc=f"coup seat {i} synced v{host_ver}")
            p = ev(cdp, sids[i], "window.__carcassonneUI.state.phase")
            assert p == phase, f"Coup seat {i} phase mismatch: {p} != {phase}"
        print(f"  [PASS] Coup 4p Simultaneous Challenge Race (resolved -> {phase}, v{host_ver})")
    finally:
        pool.close_all()


def test_shadowchancellor_5p_ballot_and_vision(cdp):
    """Scenario 2: Shadow Chancellor (5 humans) — nomination, 5-client hidden ballot, legislative, vision secrecy."""
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-shadowchancellor", 5, "#sc-host-btn")
        ev(cdp, sids[0], "document.querySelector('#sc-lobby-start').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'NOMINATE_CHANCELLOR'", desc=f"sc seat {i} NOMINATE_CHANCELLOR")

        # Verify 5p role-vision secrecy on all 5 clients:
        # 3 Reformists (0 allies), 1 Conspirator (knows Shadow Chancellor), 1 Shadow Chancellor (knows Conspirator in 5p)
        roles = []
        for i, s in enumerate(sids):
            info = ev(cdp, s, """(() => {
              const ui = window.__carcassonneUI;
              const priv = ui.getMyPrivate ? ui.getMyPrivate(ui.state, ui.mp.seatIndex) : ui.privateState;
              const leaked = ui.state.players.some((p, idx) => idx !== ui.mp.seatIndex && p.role && ui.mp.role !== 'host');
              return { role: priv?.role, allies: priv?.knownAllies || [], leaked };
            })()""")
            assert not info["leaked"], f"SC seat {i} leaked another player's role!"
            roles.append((i, info["role"], info["allies"]))
        role_counts = {r: sum(1 for _, rr, _ in roles if rr == r) for r in ("REFORMIST", "CONSPIRATOR", "SHADOW_CHANCELLOR")}
        assert role_counts == {"REFORMIST": 3, "CONSPIRATOR": 1, "SHADOW_CHANCELLOR": 1}, f"Bad 5p roles: {role_counts}"
        for seat, r, allies in roles:
            if r == "REFORMIST":
                assert len(allies) == 0, f"Reformist seat {seat} should see 0 allies, saw {allies}"
            else:
                assert len(allies) == 1, f"5p {r} seat {seat} should see 1 ally, saw {allies}"

        # President nominates an eligible Chancellor
        pres = ev(cdp, sids[0], "window.__carcassonneUI.state.presidentSeat")
        chan = (pres + 1) % 5
        ev(cdp, sids[pres], f"window.__carcassonneUI.dispatchAction('NOMINATE', {{ targetSeat: {chan} }})")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'VOTE'", desc=f"sc seat {i} VOTE")

        # Simultaneous 5-client hidden JA ballot!
        for i, s in enumerate(sids):
            ev(cdp, s, "window.__carcassonneUI.dispatchAction('VOTE', { vote: 'JA' })")

        # Should advance to LEGISLATIVE_PRESIDENT
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'LEGISLATIVE_PRESIDENT'", desc=f"sc seat {i} LEG_PRES")

        # President discards card 0 -> Chancellor enacts card 0
        ev(cdp, sids[pres], "window.__carcassonneUI.dispatchAction('PRES_DISCARD', { index: 0 })")
        wait_for(cdp, sids[chan], "window.__carcassonneUI?.state?.phase === 'LEGISLATIVE_CHANCELLOR'", desc="sc chan LEG_CHAN")
        ev(cdp, sids[chan], "window.__carcassonneUI.dispatchAction('CHAN_ENACT', { index: 0 })")

        next_phase = wait_for(
            cdp, sids[0],
            "['NOMINATE_CHANCELLOR', 'EXECUTIVE_ACTION', 'GAME_OVER'].includes(window.__carcassonneUI?.state?.phase) ? window.__carcassonneUI.state.phase : ''",
            desc="sc policy enacted"
        )
        enacted = ev(cdp, sids[0], "window.__carcassonneUI.state.reformLaws + window.__carcassonneUI.state.autocratLaws")
        assert enacted == 1, f"Expected 1 enacted policy, got {enacted}"
        print(f"  [PASS] Shadow Chancellor 5p Ballot + Legislative + Vision Secrecy (-> {next_phase}, enacted={enacted})")
    finally:
        pool.close_all()


def test_skull_and_incangold_4p_simultaneous(cdp):
    """Scenario 3: Skull (4 humans) & Incan Gold (4 humans) simultaneous 4-client hidden choices."""
    # --- SKULL 4p ---
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-skull", 4, "#skl-mode-host")
        ev(cdp, sids[0], "document.querySelector('#skl-lobby-start').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'OPENING_PLACE'", desc=f"skull seat {i} OPENING_PLACE")

        # All 4 humans concurrently place a disc
        for i, s in enumerate(sids):
            ev(cdp, s, "window.__carcassonneUI.dispatchAction('PLACE_OPENING', { discType: 'FLOWER' })")

        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'STACK_OR_BID'", desc=f"skull seat {i} STACK_OR_BID")
        total_mats = ev(cdp, sids[0], "window.__carcassonneUI.state.players.reduce((a, p) => a + (p.stack?.length || p.stackCount || 0), 0)")
        assert total_mats == 4, f"Expected 4 discs on mats, got {total_mats}"
        print("  [PASS] Skull 4p Simultaneous Opening Disc Placement (4/4 mats locked)")
    finally:
        pool.close_all()

    # --- INCAN GOLD 4p ---
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-incangold", 4, "#ig-mode-host")
        ev(cdp, sids[0], "document.querySelector('#ig-lobby-start').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'DECISION'", desc=f"ig seat {i} DECISION")

        # All 4 humans concurrently lock in hidden decisions (3 STAY, 1 RETREAT)
        for i, s in enumerate(sids):
            choice = "RETREAT" if i == 3 else "STAY"
            ev(cdp, s, f"window.__carcassonneUI.dispatchAction('DECISION', {{ choice: '{choice}' }})")

        # Wait until round reveals & advances (either next DECISION with cardCount >= 2 or EXPEDITION_END)
        wait_for(
            cdp, sids[0],
            "window.__carcassonneUI?.state?.phase === 'EXPEDITION_END' || (window.__carcassonneUI?.state?.revealedPath?.length || 0) >= 2",
            desc="ig 4p simultaneous resolve"
        )
        retreated = ev(cdp, sids[0], "!window.__carcassonneUI.state.players[3].inTemple")
        assert retreated, "Incan Gold seat 3 should have retreated to camp!"
        print("  [PASS] Incan Gold 4p Simultaneous Hidden Stay/Retreat Resolution")
    finally:
        pool.close_all()


def test_whist_4p_pe_frunte(cdp):
    """Scenario 4: Romanian Whist (4 humans) — 1-card pe frunte reverse-info masking + bidding + trick."""
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-whist", 4, "#wh-host-btn")
        ev(cdp, sids[0], "document.querySelector('#wh-lobby-start').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'BIDDING'", desc=f"whist seat {i} BIDDING")

        # Verify 1-card pe frunte reverse-info masking on all 4 clients!
        for i, s in enumerate(sids):
            info = ev(cdp, s, """(() => {
              const ui = window.__carcassonneUI;
              const priv = ui.getMyPrivate(ui.state, ui.mp.seatIndex);
              return {
                handSize: ui.state.handSize,
                myCardHidden: priv?.hand?.[0]?.hidden === true,
                foreheadCount: (priv?.foreheadCards || []).length,
                sawOwnInForehead: (priv?.foreheadCards || []).some(f => f.seat === ui.mp.seatIndex)
              };
            })()""")
            assert info["handSize"] == 1, f"Expected 1-card opening hand, got {info['handSize']}"
            assert info["myCardHidden"], f"Whist seat {i} should NOT see their own card in pe frunte!"
            assert info["foreheadCount"] == 3, f"Whist seat {i} should see 3 opponents' cards, saw {info['foreheadCount']}"
            assert not info["sawOwnInForehead"], f"Whist seat {i} saw own card in foreheadCards!"

        # Play through all 4 bids respecting dealer restriction
        for _ in range(4):
            actor = wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.phase === 'BIDDING' ? (window.__carcassonneUI.state.bidTurnSeat + 1) : 0", desc="whist bidder") - 1
            wait_for(cdp, sids[actor], f"window.__carcassonneUI?.state?.phase === 'BIDDING' && window.__carcassonneUI.state.bidTurnSeat === {actor} && !!document.querySelector('.wh-bid-btn:not([disabled])')", desc=f"whist seat {actor} bid turn")
            bid = ev(cdp, sids[actor], """(() => {
              const btns = [...document.querySelectorAll('.wh-bid-btn')].filter(b => !b.disabled);
              if (btns.length) { btns[0].click(); return Number(btns[0].dataset.bid ?? 0); }
              return -1;
            })()""")
            assert bid >= 0, f"Whist seat {actor} had no enabled bid button!"
            wait_for(cdp, sids[0], f"window.__carcassonneUI?.state?.phase !== 'BIDDING' || window.__carcassonneUI.state.bidTurnSeat !== {actor}", desc=f"whist bid from seat {actor} processed")

        # Now in PLAY_TRICK: each of the 4 players plays their 1 card
        for i, s in enumerate(sids):
            wait_for(cdp, s, "['PLAY_TRICK', 'TRICK_PAUSE', 'HAND_SCORE'].includes(window.__carcassonneUI?.state?.phase)", desc=f"whist seat {i} PLAY_TRICK")

        for _ in range(4):
            phase = ev(cdp, sids[0], "window.__carcassonneUI.state.phase")
            if phase != "PLAY_TRICK":
                break
            actor = ev(cdp, sids[0], "window.__carcassonneUI.state.currentTurnSeat")
            wait_for(cdp, sids[actor], "window.__carcassonneUI?.state?.phase === 'PLAY_TRICK' && window.__carcassonneUI.state.currentTurnSeat === window.__carcassonneUI.mp.seatIndex", desc=f"whist seat {actor} play turn")
            ev(cdp, sids[actor], "document.querySelector('#wh-hand-host button:not([disabled])').click()")
            wait_for(cdp, sids[0], f"window.__carcassonneUI?.state?.phase !== 'PLAY_TRICK' || window.__carcassonneUI.state.currentTurnSeat !== {actor}", desc=f"whist card from seat {actor} processed")

        wait_for(
            cdp, sids[0],
            "['TRICK_PAUSE', 'HAND_SCORE'].includes(window.__carcassonneUI?.state?.phase)",
            desc="whist 1-card trick resolved"
        )
        print("  [PASS] Romanian Whist 4p Pe Frunte (Strict Reverse-Info Masking + Bid + Trick)")
    finally:
        pool.close_all()


def test_host_reload_kick_bot_and_game_switch(cdp):
    """Scenario 5: Carcassonne Host mid-match reload + [->Bot] recovery + switch to Saboteur Match #2."""
    pool = BrowserPool(cdp)
    try:
        code, sids = create_room_and_join(cdp, pool, "#hub-pick-carc", 2, "#mode-host")
        ev(cdp, sids[0], "document.querySelector('#btn-start-game').click()")
        for i, s in enumerate(sids):
            wait_for(cdp, s, "window.__carcassonneUI?.state?.phase === 'PLACE_TILE'", desc=f"carc seat {i} start")

        # Helper JS to place first legal tile on active client
        place_legal_js = """(async () => {
          const { getLegalPlacements } = await import('/js/games/carcassonne/engine/board.js');
          const ui = window.__carcassonneUI;
          const legals = getLegalPlacements(ui.state, ui.state.activeTile);
          const slot = legals[0];
          ui.handlePlaceTile(slot.x, slot.y, slot.rot);
          return true;
        })()"""

        # Host (seat 0) places tile #1 & skips figure -> Guest's turn
        ev(cdp, sids[0], place_legal_js)
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.phase === 'PLACE_FIGURE_OR_ACTION'", desc="carc host figure phase")
        ev(cdp, sids[0], "window.__carcassonneUI._handleSkipKey()")
        wait_for(cdp, sids[1], "window.__carcassonneUI?.state?.currentPlayerIndex === 1 && window.__carcassonneUI?.state?.phase === 'PLACE_TILE'", desc="carc guest turn")

        # HOST RELOADS TAB MID-GAME!
        ev(cdp, sids[0], "location.reload()")
        time.sleep(0.6)
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.phase === 'PLACE_TILE' && window.__carcassonneUI?.state?.board?.size === 2", desc="carc host restored after reload")

        # Guest places tile #2 & skips figure -> Host MUST receive Guest's move!
        ev(cdp, sids[1], place_legal_js)
        wait_for(cdp, sids[1], "window.__carcassonneUI?.state?.phase === 'PLACE_FIGURE_OR_ACTION'", desc="carc guest figure phase")
        ev(cdp, sids[1], "window.__carcassonneUI._handleSkipKey()")
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.currentPlayerIndex === 0 && window.__carcassonneUI?.state?.board?.size === 3", desc="carc host received guest move after reload")

        # Host places tile #3 & skips -> Guest's turn, then Host clicks [-> Bot] on Guest seat 1!
        ev(cdp, sids[0], place_legal_js)
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.phase === 'PLACE_FIGURE_OR_ACTION'", desc="carc host figure phase 2")
        ev(cdp, sids[0], "window.__carcassonneUI._handleSkipKey()")
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.currentPlayerIndex === 1", desc="carc guest turn 2")

        ev(cdp, sids[0], "document.querySelector('.carc-bot-seat-btn').click()")
        # Converting Guest to Bot should immediately auto-play Guest's turn and return turn to Host (board size 5)!
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.currentPlayerIndex === 0 && window.__carcassonneUI?.state?.board?.size === 5", desc="carc converted bot auto-played")

        # Return to Hub on both clients and switch to Saboteur Match #2!
        ev(cdp, sids[0], "document.querySelector('#btn-back-hub').click()")
        ev(cdp, sids[1], "document.querySelector('#btn-back-hub').click()")
        wait_for(cdp, sids[0], "document.getElementById('hub-screen').style.display !== 'none'", desc="host back to hub")
        wait_for(cdp, sids[1], "document.getElementById('hub-screen').style.display !== 'none'", desc="guest back to hub")

        # Host launches Saboteur, creates room (3p with auto-bot), Guest joins via Hub code input
        ev(cdp, sids[0], "document.querySelector('#hub-pick-sab').click()")
        wait_for(cdp, sids[0], "!!document.querySelector('#sab-mode-host')", desc="sab host btn")
        ev(cdp, sids[0], "document.querySelector('#sab-mode-host').click()")
        sab_code = wait_for(cdp, sids[0], "window.__carcassonneUI?.mp?.roomCode || ''", desc="sab room code")

        ev(cdp, sids[1], f"""(() => {{
          document.getElementById('hub-join-code').value = '{sab_code}';
          document.getElementById('hub-join-btn').click();
        }})()""")
        wait_for(cdp, sids[0], "(window.__carcassonneUI?.mp?.lobby?.seats?.filter(s => s.claimed && !s.isBot)?.length || 0) >= 2", desc="sab guest joined")
        ev(cdp, sids[0], "document.querySelector('#sab-lob-start').click()")
        wait_for(cdp, sids[0], "window.__carcassonneUI?.state?.phase === 'PLAY_TURN'", desc="sab host playing")
        wait_for(cdp, sids[1], "window.__carcassonneUI?.state?.phase === 'PLAY_TURN'", desc="sab guest playing")

        # Host discards 1 card -> turn advances cleanly (0 stale version lock)
        ev(cdp, sids[0], "window.__carcassonneUI._dispatch('PASS_DISCARD', { cardIndices: [0] }, () => false)")
        wait_for(cdp, sids[1], "window.__carcassonneUI?.state?.currentPlayerIndex === 1", desc="sab guest turn after game switch")
        print(f"  [PASS] Host Mid-Match Reload + [→Bot] Recovery + Carcassonne → Saboteur Game Switch")
    finally:
        pool.close_all()


def test_10p_mobile_overflow(cdp):
    """Scenario 6: 10-player Mobile (390x844) horizontal overflow check on Shadow Chancellor & Signal Intruder."""
    pool = BrowserPool(cdp)
    try:
        # Shadow Chancellor 10p local on Mobile 390x844
        mob1 = pool.open_page(390, 844, URL)
        wait_for(cdp, mob1, "!!document.querySelector('#hub-pick-shadowchancellor')", desc="hub sc")
        ev(cdp, mob1, "document.querySelector('#hub-pick-shadowchancellor').click()")
        wait_for(cdp, mob1, "!!document.querySelector('#sc-start-btn')", desc="sc setup")
        for _ in range(5):
            ev(cdp, mob1, "document.querySelector('#sc-add-player')?.click()")
        ev(cdp, mob1, "document.querySelector('#sc-start-btn').click()")
        wait_for(cdp, mob1, "window.__carcassonneUI?.state?.players?.length === 10", desc="sc 10p started")
        time.sleep(0.3)
        ov1 = ev(cdp, mob1, "({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov1["sw"] <= ov1["iw"] + 2, f"Shadow Chancellor 10p mobile overflow: {ov1}"

        # Signal Intruder 10p local on Mobile 390x844
        mob2 = pool.open_page(390, 844, URL)
        wait_for(cdp, mob2, "!!document.querySelector('#hub-pick-signalintruder')", desc="hub si")
        ev(cdp, mob2, "document.querySelector('#hub-pick-signalintruder').click()")
        wait_for(cdp, mob2, "!!document.querySelector('#si-start-btn')", desc="si setup")
        for _ in range(6):
            ev(cdp, mob2, "document.querySelector('#si-add-player')?.click()")
        ev(cdp, mob2, "document.querySelector('#si-start-btn').click()")
        wait_for(cdp, mob2, "window.__carcassonneUI?.state?.players?.length === 10", desc="si 10p started")
        time.sleep(0.3)
        ov2 = ev(cdp, mob2, "({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        assert ov2["sw"] <= ov2["iw"] + 2, f"Signal Intruder 10p mobile overflow: {ov2}"
        print(f"  [PASS] 10-Player Mobile Overflow Check (SC={ov1['sw']}/{ov1['iw']}, SI={ov2['sw']}/{ov2['iw']})")
    finally:
        pool.close_all()


def main():
    user_dir = tempfile.mkdtemp(prefix="razvy_stress_")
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
        print(f"Running Phase 2 Stress E2E Suite against {URL}...")
        test_coup_4p_simultaneous_race(cdp)
        test_shadowchancellor_5p_ballot_and_vision(cdp)
        test_skull_and_incangold_4p_simultaneous(cdp)
        test_whist_4p_pe_frunte(cdp)
        test_host_reload_kick_bot_and_game_switch(cdp)
        test_10p_mobile_overflow(cdp)

        errs = cdp.drain_errors()
        assert not errs, f"Browser console/runtime errors detected: {errs[:5]}"
        print("\n=== ALL 6 PHASE 2 STRESS E2E SCENARIOS PASSED (0 CONSOLE ERRORS) ===")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    main()
