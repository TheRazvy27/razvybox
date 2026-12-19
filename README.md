# ASCII Gamebox (RazvyBox) — Offline & Self-Hosted Party Platform

A cross-platform, zero-dependency browser partybox of tabletop classics rendered as dense, multi-shaded **colored ASCII art** on an HTML5 HiDPI `<canvas>` — playable on **Windows, macOS, Linux, iOS, and Android** (solo vs. AI bots, local hotseat, LAN Wi-Fi, or remote over the Internet).

Currently includes **16 complete tabletop classics**, all powered by a pre-baked **Ultra 4× / 2× / 1× Colored ASCII Glyph Atlas** (with live **EN | RO** localization):

---

## Included Games

### 1. Carcassonne (`2–5` Players · `2–6` with Inns & Cathedrals)
- **96×48 (`2×`) / 48×24 (`1×`) Procedural Colored ASCII Renderer:** Supersampled scene painter with LRU offscreen caching, `3×3`/`5×3` multi-character figure sprites, toggleable **CRT Glow / Phosphor Bloom**, and ambient animations.
- **Complete 201-Tile Catalog & 12-Port Topology:** Base (`72` tiles incl. `8` Gardens), Abbot & Gardens, The River (`12`), Inns & Cathedrals (`18` — unlocks **6th player**), Traders & Builders (`24`), Princess & Dragon (`30`), The Tower (`18`), Abbey & Mayor (`12` + reserve Abbeys), and 20th Anniversary (`15`).
- **Free 8-Color Swatch Picker:** Neon-readable player colors with automatic collision swapping.

### 2. Saboteur & Saboteur 2 (`3–10` Players · `2–12` with Saboteur 2)
- **64×44 (`2×`) / 32×22 (`1×`) Portrait Colored ASCII Mine Renderer:** Glowing timber tunnels, rock walls, dead-end cave-ins, Start Ladder, `? VAULT ?` Goal doors, Bridges, Blue/Green Doors, Ladders, Crystals, and private Map peek badges.
- **Full Base + Saboteur 2 Expansion:** `110` Base cards + `50` Saboteur 2 path/action cards, `15` replacement roles, 2-card Self-Cleanse, `1–3` card Cycle Pass, and `5/4/3/2/1` GP payouts.

### 3. Love Letter (`2–4` Classic / `2–6` Expanded)
- **48×32 (`2×`) / 24×16 (`1×`) Colored ASCII Tarot Cards:** Jewel-toned character portraits with live Remaining Card Reference Tracker.
- **Both Editions:** Classic 16-card (`1–8`) and Expanded 21-card (`0` Spy, `6` Chancellor, `1–9`), Countess mandatory rule, Handmaid protection (including Prince self-target), Priest/Baron private notices, and Spy round-end bonus.

### 4. Skull (`3–6` Players)
- **44×24 (`2×`) / 22×12 (`1×`) ASCII Coaster Medallions:** Embossed card backs, neon Flowers, crimson-ivory Skulls, Rose point mats, and Skull-hit flash.
- **Simultaneous Opening Place & Bidding:** Mandatory own-stack-first reveal, blind pool disc loss on opponent Skull, and `2`-point / last-survivor win.

### 5. Coup (`2–6` Players)
- **44×28 (`2×`) / 22×14 (`1×`) Cyber-Dystopian ASCII Portraits:** Struck-through overlays on lost Influence, Action/Counteraction Cheat Sheet, and AI bots.
- **Real-Time Challenge & Block Windows:** Configurable reaction timer (`5s / 8s / 12s / No Timer`) with live ASCII countdown bar, `CHALLENGE_ACTION`, `BLOCK_ACTION`, `CHALLENGE_BLOCK`, Assassin 3-coin refund rule, and Ambassador Exchange.

### 6. Azul (`2–4` Players)
- **16×8 (`2×`) / 8×4 (`1×`) Stained-Glass ASCII Mosaics:** Colorblind-accessible distinct geometric patterns per color (`BLUE`, `YELLOW`, `RED`, `BLACK`, `TEAL`), circular Factory rings, and live Pattern Line overflow previews.
- **Exact Rules & AI:** `100`-tile Bag/Lid cycle, `1ST` Player Marker, exact horizontal + vertical cross-chain wall scoring, Floor Line penalties, and row/column/color end-game bonuses.

### 7. Deep Sea Adventure (`2–6` Players)
- **96-Col (`2×`) / 48-Col (`1×`) Bioluminescent ASCII Ocean Trench:** Surface Submarine, neon Oxygen Pressure Gauge (`25 O₂`), S-curve trench depth zones, rising air bubbles, and tethered divers.
- **3-Round Push-Your-Luck:** Shared O₂ drain, `0`-O₂ finish-turn rule, diver leapfrogging, face-down unbanked chips, 3-chip drowned bundles, and blank-chip path compression.

### 8. Wavelength (`2–12` Players)
- **80×36 (`2×`) / 40×18 (`1×`) Neon ASCII Radar Dial:** Touch-draggable oscilloscope needle, `105` spectrums, Team (`10`-pt) & Co-op (`7`-round) modes, Psychic target secrecy, Opponent Left/Right `+1` bonus, and Catch-Up rule.

### 9. Incan Gold (`3–8` Players)
- **28×16 (`2×`) / 14×8 (`1×`) Mayan Temple Chambers:** `5` expeditions, `30`-card temple deck + `5` Artifacts, simultaneous hidden Keep Going / Retreat decisions, remainder gem splitting, solo-retreat Artifact claims, and permanent 2nd-hazard removal.

### 10. Hanabi (`2–5` Players)
- **28×20 (`2×`) / 14×10 (`1×`) Neon Firework Cards:** Pure co-op reverse-information puzzle (`50`-card Classic / `60`-card Rainbow), strict self-hand masking, positive/negative clue tracking, `8` Clue / `3` Fuse tokens, and live Discard Pile Matrix.

### 11. Scout (`2–5` Players)
- **20×26 (`2×`) / 10×13 (`1×`) Circus-Neon Dual Cards:** `45`-card dual-sided deck, start-of-round `180°` hand flip, no-reorder hand, `Set > Run > Value` hierarchy, Scout insertion slots, `Scout & Show` tokens, and unbeaten Show scoring.

### 12. Splendor (`2–4` Players)
- **28×20 (`2×`) / 14×10 (`1×`) Faceted Gem Cards:** Full `90`-card Tier 1–3 decks, `10` Nobles, `2/3/4p` gem bank scaling, permanent discounts + Gold Wilds, `10`-token limit, and live `[BUY]` affordability highlights.

### 13. Cartographers (`1–10` Players)
- **11×11 Colored ASCII Kingdom Maps:** Simultaneous flip-and-write across `4` seasons, `12` Scoring Decrees, Mountain coins, Ruins constraint, neighbor Ambush monsters, and interactive rotate/flip ghost previews.

### 14. Shadow Chancellor (`5–10` Players)
- **82×26 (`2×`) / 46×18 (`1×`) Colored ASCII Senate Chambers:** Dual Cyan Reform (`0/5`) & Crimson Autocrat (`0/6`) tracks with `5–6p` / `7–8p` / `9–10p` Presidential Executive Powers (Investigate Loyalty, Special Election, Policy Peek, Execution), Veto Power, `3/3` Election Chaos, simultaneous hidden `JA/NEIN` ballots, and strict `privateBySeat` role/vision secrecy.

### 15. Signal Intruder (`3–10` Players + Optional TV Stage Mode)
- **Neon ASCII Segment Clock & Classified Dossier (`Ultra 2×` / `1×`):** `30` bilingual locations (`EN` & `RO`) with `7–10` unique roles each, Tap-to-Hide phone privacy toggle, interactive 30-location cross-out grid, unanimous `ACCUSATION_VOTE` with clock pause/resume, instant `INTRUDER_GUESS`, `FINAL_VOTE` on timer expiry, and optional **TV / Stage Display Mode** (`privateState: null`).

### 16. Romanian Whist (`3–6` Players)
- **High-Res Colored ASCII Playing Cards (`4×` / `2×` / `1×`):** Exact `24/32/40/48`-card deck scaling, `1–8–1` / `8–1–8` / `Quick` schedules, `1`-card **Forehead (*Pe frunte*)** reverse-info mode (`privateBySeat` masking), compulsory trumping, dealer bid-sum restriction, classic Whist score sheet with `5`-streak `+10/-10` bonuses, and optional `No 3 consecutive 0-bids` & `Mandatory Overtrumping` house rules.

---

## Quick Start — Single-Player / Local Hotseat

**Requirement:** Python **3.8+** (zero `pip` or `npm` packages to install).

- **Windows:** Double-click **`start-game.bat`** (or run `python server.py` in Command Prompt / PowerShell)
- **macOS:** Double-click **`start-game.command`** (or run `python3 server.py` in Terminal)
- **Linux:** Run **`./start-game.sh`** (or `python3 server.py`)

Your browser will open `http://localhost:8080` at the **ASCII Gamebox Hub**. Pick a game, configure Human/AI Bot players and expansions, and play!

---

## Going Multiplayer — Step-by-Step

### Option A: Same Wi-Fi (LAN)
1. Start the server with `start-game.bat` / `start-game.command` / `./start-game.sh`.
2. Pick a game and click **Host Multiplayer Room**.
3. Click **Copy Invite Link** (or **Copy LAN Link** if hosting from `localhost`) to copy `http://<your-lan-ip>:8080/?room=CODE`.
4. Friends on the same Wi-Fi (on laptops or phones!) open that link — or enter the 5-character code in the **Join Any Room by Code** bar on the Hub — to route straight into your lobby.

### Option B: Remote Over the Internet (via `cloudflared` — Free, No Account, No Port Forwarding)

**One-time install of `cloudflared`:**
- **Windows:** `winget install -e --id Cloudflare.cloudflared`
- **macOS:** `brew install cloudflared`
- **Linux:** Install via Cloudflare's package repository, `pacman -S cloudflared`, or download the binary from [Cloudflare Releases](https://github.com/cloudflare/cloudflared/releases).

**Launching with a public link:**
- **Automatic (Recommended):** Double-click **`start-online.bat`** / **`start-online.command`** / **`./start-online.sh`** (or run `python3 server.py --public`). Once you click **Host Multiplayer Room**, the lobby automatically displays your public `https://*.trycloudflare.com/?room=CODE` invite link!
- **Manual (2 Terminals):**
  1. Run `python3 server.py` in Terminal 1.
  2. Run `cloudflared tunnel --url http://localhost:8080` in Terminal 2.
  3. Open the printed `https://*.trycloudflare.com` URL in your browser and host a room.

> **Security Note:** Closing the terminal (`Ctrl+C`) immediately shuts down both the local game server and the temporary `cloudflared` tunnel URL.

---

## Controls

### Mobile / Touch
- **Pan Board:** 1-finger drag
- **Zoom:** 2-finger pinch (`0.25×` – `2.6×`)
- **Place Tile / Path Card:** Tap a highlighted ghost slot to preview it in place, use **`↺`** / **`↻`** to rotate (`0/90/180/270°` in Carcassonne; `0/180°` in Saboteur), then tap **`✓ Place`** (or tap the same slot again)
- **Scores / Log / Menu (Carcassonne):** Tap the top-bar drawer tabs

### Desktop Keyboard & Mouse
- **Rotate / Flip:** `R` (CW / 180° flip) / `Shift+R` (CCW)
- **Place Tile / Path:** Click any highlighted cyan ghost box (or gold `[ABBEY]` hole in Carcassonne Abbey mode)
- **Select Figure / Action Slot (Carcassonne):** `1–9` keys or click numbered badges on the board
- **Skip Figure / Confirm (Carcassonne):** `Space` or `Enter`
- **Pan / Zoom:** Click-and-drag, `WASD` / Arrows, Scroll wheel, `+` / `-`, and `0` to recenter
- **Undo Turn (Carcassonne Local only):** `U`
- **Legend & Help:** `H`

---

## Running Automated Tests

**Carcassonne Engine Suite (Node.js or JavaScriptCore):**
```bash
node tests/engine.test.mjs
# or on macOS without Node:
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/engine.test.mjs
```

**Saboteur & Saboteur 2 Engine Suite:**
```bash
node tests/saboteur.test.mjs
# or with jsc:
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/saboteur.test.mjs
```

**Multi-Game Private-State Server Suite (Python 3):**
```bash
python3 tests/server.test.py
```

**Vercel Serverless API Suite (Node.js):**
```bash
node tests/vercel-api.test.mjs
```

---

## Vercel Deployment (Free Hobby + Upstash Redis)

RazvyBox can run 24/7 on **Vercel Hobby** using **Upstash Redis** for serverless multiplayer rooms while keeping `server.py` intact for local LAN / `cloudflared` play:

1. Install and authenticate the Vercel CLI: `npm install -g vercel@latest && vercel login`
2. Link the project: `vercel link --yes --project razvybox`
3. Provision free Upstash Redis (Frankfurt `fra1`):
   ```bash
   vercel integration add upstash/upstash-kv --billing-plan free --meta primaryRegion=fra1 --name razvybox-redis
   ```
4. Deploy to production: `vercel --prod`

Static assets (`index.html`, `css/`, `js/`) are served from Vercel's CDN while `/api/*` routes through [api/index.js](api/index.js) and [api/_redis.js](api/_redis.js) using `KV_REST_API_URL` / `KV_REST_API_TOKEN` (with 6-hour room TTLs, `version`-gated `/sync` responses, and `10s`-throttled heartbeats).
