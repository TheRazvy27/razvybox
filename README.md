# ASCII Gamebox (RazvyBox) — Offline & Self-Hosted Party Platform

A cross-platform, zero-dependency browser partybox of tabletop classics rendered as dense, multi-shaded **colored ASCII art** on an HTML5 HiDPI `<canvas>` — playable on **Windows, macOS, Linux, iOS, and Android** (solo vs. AI bots, local hotseat, LAN Wi-Fi, or remote over the Internet).

Currently includes **7 complete tabletop classics**, all powered by a pre-baked **Ultra 2× / Standard 1× Colored ASCII Glyph Atlas**:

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
