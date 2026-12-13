# ASCII Gamebox (RazvyBox) — Offline & Self-Hosted Party Platform

A cross-platform, zero-dependency browser partybox of tabletop classics rendered as dense, multi-shaded **colored ASCII art** on an HTML5 HiDPI `<canvas>` — playable on **Windows, macOS, Linux, iOS, and Android** (solo vs. AI bots, local hotseat, LAN Wi-Fi, or remote over the Internet).

Currently includes **2 full games** (with more on the way!):

---

## Included Games

### 1. Carcassonne (`2–5` Players · `2–6` with Inns & Cathedrals)
- **48×24 Procedural Colored ASCII Renderer:** `192×192` supersampled scene painter with offscreen caching, `3×3`/`5×3` multi-character figure sprites, toggleable **CRT Glow / Phosphor Bloom**, and ambient animations.
- **Complete 201-Tile Catalog & 12-Port Topology:**
  - **Base Game** (`72` tiles, including `8` Garden variants)
  - **The Abbot & Gardens** (default ON)
  - **The River** (`12` tiles)
  - **Inns & Cathedrals** (`18` tiles — unlocks the **6th player**)
  - **Traders & Builders** (`24` tiles)
  - **The Princess & the Dragon** (`30` tiles)
  - **The Tower** (`18` tiles)
  - **Abbey & Mayor** (`12` draw tiles + `1` Abbey reserve tile/player)
  - **20th Anniversary Expansion** (`15` tiles)
- **Free 8-Color Swatch Picker:** Choose from 8 neon-readable player colors with automatic collision swapping.

### 2. Saboteur & Saboteur 2 (`3–10` Players · `2–12` with Saboteur 2)
- **32×22 Portrait Colored ASCII Mine Renderer:** Glowing timber tunnels, rock walls, dead-end cave-ins, Start Ladder, `? VAULT ?` Goal doors, Bridges, Blue/Green Doors, Ladders, Crystals, and private Map peek badges.
- **Full Base + Saboteur 2 Expansion:**
  - **Base (`110` cards):** `44` path cards, `27` action cards (Break/Fix Tools, Dual-Fix, Map, Rockfall), `11` roles, `28` gold cards.
  - **Saboteur 2 (`+50` cards & `15` roles):** Bridges, Double-Bends, Ladders, Blue/Green Doors, Mixed paths, `10` Crystals, Theft, Hands Off, Trapped, Free at Last, Swap Hands, Inspection, Swap Hats, 2-card Self-Cleanse, `1–3` card Cycle Pass, and `5/4/3/2/1` GP payouts.
- **Per-Seat Private Sync & Privacy Curtain:** Remote players only receive their own secret hand, role, and Map/Inspection peeks; local multi-human games include an optional Pass-and-Play Privacy Curtain.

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
