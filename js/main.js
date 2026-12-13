import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from './core/ascii-atlas.js';
import { AzulUI } from './games/azul/render/ui.js';
import { CarcassonneUI } from './games/carcassonne/render/ui.js';
import { CoupUI } from './games/coup/render/ui.js';
import { DeepSeaUI } from './games/deepsea/render/ui.js';
import { LoveLetterUI } from './games/loveletter/render/ui.js';
import { SaboteurUI } from './games/saboteur/render/ui.js';
import { SkullUI } from './games/skull/render/ui.js';
import { MultiplayerClient } from './net/multiplayer.js';

let activeGameUI = null;
let emblemTimer = null;

function updateHubGfxButton() {
  const btn = document.getElementById('hub-toggle-gfx');
  if (!btn) return;
  const ultra = isUltraQuality();
  btn.classList.toggle('active', ultra);
  btn.textContent = ultra ? 'GFX: Ultra 2×' : 'GFX: Std 1×';
}

function showHub() {
  if (activeGameUI) {
    activeGameUI.destroy();
    activeGameUI = null;
  }
  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('game-screen').style.display = 'none';
  document.getElementById('saboteur-root').style.display = 'none';
  document.getElementById('party-root').style.display = 'none';
  document.getElementById('hub-screen').style.display = 'flex';
  updateHubGfxButton();
  startEmblemAnimation();
}

function stopEmblemAnimation() {
  if (emblemTimer) {
    clearInterval(emblemTimer);
    emblemTimer = null;
  }
}

function startEmblemAnimation() {
  stopEmblemAnimation();
  let frame = 0;
  const render = () => {
    const spark = frame % 2 === 0 ? '*' : '+';
    const water = frame % 2 === 0 ? '~~~' : '-~-';
    const setEl = (id, html) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    };

    setEl(
      'hub-art-carc',
      `<span style="color:#f4a261">   /\\  _##_  /\\   </span>\n` +
        `<span style="color:#d8e2dc">  |##||####||##|  </span>\n` +
        `<span style="color:#4ade80">..</span><span style="color:#e2e8f0">==</span><span style="color:#38bdf8">${water}</span><span style="color:#e2e8f0">==</span><span style="color:#4ade80">.,${spark},..</span>`
    );
    setEl(
      'hub-art-sab',
      `<span style="color:#64748b">  ################  </span>\n` +
        `<span style="color:#f59e0b">  ==</span><span style="color:#facc15">[GOLD:${spark}]</span><span style="color:#f59e0b">====  </span>\n` +
        `<span style="color:#94a3b8">   O---O  ⛏  ${spark}    </span>`
    );
    setEl(
      'hub-art-loveletter',
      `<span style="color:#f472b6">  .------------.  </span>\n` +
        `<span style="color:#fb7185">  | \\  ♥  /  ${spark} |  </span>\n` +
        `<span style="color:#f472b6">  '------------'  </span>`
    );
    setEl(
      'hub-art-skull',
      `<span style="color:#f8fafc">   .---.   </span><span style="color:#f472b6"> .---. </span>\n` +
        `<span style="color:#f8fafc">  ( o_o )  </span><span style="color:#f472b6">( ✿${spark}✿ )</span>\n` +
        `<span style="color:#94a3b8">   '---'   </span><span style="color:#4ade80"> '---' </span>`
    );
    setEl(
      'hub-art-coup',
      `<span style="color:#facc15">  [DUKE]  </span><span style="color:#ef4444">[ASSN]  </span>\n` +
        `<span style="color:#38bdf8">   (◉)  ${spark}  (⚔)    </span>\n` +
        `<span style="color:#fb923c">  2 COINS -> BLUFF</span>`
    );
    setEl(
      'hub-art-azul',
      `<span style="color:#38bdf8">  ◆ </span><span style="color:#facc15">■ </span><span style="color:#ef4444">▲ </span><span style="color:#4ade80">● </span><span style="color:#e879f9">◆  </span>\n` +
        `<span style="color:#94a3b8">  [MOSAIC WALL ${spark}] </span>\n` +
        `<span style="color:#38bdf8">  ■ ◆ ● ▲ ■       </span>`
    );
    setEl(
      'hub-art-deepsea',
      `<span style="color:#38bdf8">  ~ O2: ${frame % 2 === 0 ? '25' : '24'} ~  ${spark}  </span>\n` +
        `<span style="color:#facc15">   &lt;(SUB)===[==]  </span>\n` +
        `<span style="color:#2dd4bf">  ▲ ◆ ■ [TREASURE]</span>`
    );
    frame++;
  };
  render();
  emblemTimer = setInterval(render, 650);
}

function launchGame(gameId, mpClient = null, prejoinedLobby = null) {
  stopEmblemAnimation();
  if (activeGameUI) {
    activeGameUI.destroy();
    activeGameUI = null;
  }
  document.getElementById('hub-screen').style.display = 'none';

  if (gameId === 'saboteur') {
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'none';
    document.getElementById('party-root').style.display = 'none';
    const sabRoot = document.getElementById('saboteur-root');
    sabRoot.style.display = 'block';
    activeGameUI = new SaboteurUI(sabRoot, {
      mpClient,
      prejoinedLobby,
      onBackToHub: () => showHub(),
    });
  } else if (
    gameId === 'loveletter' ||
    gameId === 'skull' ||
    gameId === 'coup' ||
    gameId === 'azul' ||
    gameId === 'deepsea'
  ) {
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'none';
    document.getElementById('saboteur-root').style.display = 'none';
    const partyRoot = document.getElementById('party-root');
    partyRoot.style.display = 'block';
    const UIMap = {
      loveletter: LoveLetterUI,
      skull: SkullUI,
      coup: CoupUI,
      azul: AzulUI,
      deepsea: DeepSeaUI,
    };
    const UIClass = UIMap[gameId];
    activeGameUI = new UIClass(partyRoot, {
      mpClient,
      prejoinedLobby,
      onBackToHub: () => showHub(),
    });
  } else {
    document.getElementById('saboteur-root').style.display = 'none';
    document.getElementById('party-root').style.display = 'none';
    document.getElementById('setup-screen').style.display = 'flex';
    activeGameUI = new CarcassonneUI({
      mpClient,
      prejoinedLobby,
      onBackToHub: () => showHub(),
    });
  }
  window.__carcassonneUI = activeGameUI;
}

async function joinCodeFromHub(code, name, reconnectToken = null) {
  const mp = new MultiplayerClient({});
  await mp.fetchServerInfo();
  const data = await mp.joinRoom(code, name, reconnectToken);
  const gameId = data.gameId || data.lobby?.gameId || 'carcassonne';
  launchGame(gameId, mp, data.lobby);
}

window.addEventListener('DOMContentLoaded', async () => {
  onGfxQualityChange(() => updateHubGfxButton());
  const hubGfx = document.getElementById('hub-toggle-gfx');
  if (hubGfx) {
    hubGfx.addEventListener('click', () => toggleGfxQuality());
  }

  document.getElementById('hub-pick-carc').addEventListener('click', () => launchGame('carcassonne'));
  document.getElementById('hub-pick-sab').addEventListener('click', () => launchGame('saboteur'));
  document.getElementById('hub-pick-ll').addEventListener('click', () => launchGame('loveletter'));
  document.getElementById('hub-pick-skull').addEventListener('click', () => launchGame('skull'));
  document.getElementById('hub-pick-coup').addEventListener('click', () => launchGame('coup'));
  document.getElementById('hub-pick-azul').addEventListener('click', () => launchGame('azul'));
  document.getElementById('hub-pick-dsa').addEventListener('click', () => launchGame('deepsea'));

  document.getElementById('hub-join-btn').addEventListener('click', async () => {
    const code = document.getElementById('hub-join-code').value.trim().toUpperCase();
    const name = document.getElementById('hub-join-name').value.trim() || 'Guest';
    const errEl = document.getElementById('hub-join-error');
    errEl.textContent = '';
    if (!code) {
      errEl.textContent = 'Please enter a 5-character room code.';
      return;
    }
    try {
      await joinCodeFromHub(code, name);
    } catch (err) {
      errEl.textContent = err.message;
    }
  });

  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  const tempMp = new MultiplayerClient({});
  const saved = tempMp.loadSession();

  if (roomParam) {
    const code = roomParam.trim().toUpperCase();
    const token = saved && saved.roomCode === code ? saved.clientToken : null;
    const name = (saved && saved.name) || 'Guest';
    try {
      await joinCodeFromHub(code, name, token);
      return;
    } catch (err) {
      showHub();
      document.getElementById('hub-join-code').value = code;
      document.getElementById('hub-join-error').textContent = err.message;
      return;
    }
  }

  if (saved && saved.roomCode && saved.clientToken) {
    try {
      await joinCodeFromHub(saved.roomCode, saved.name || 'Player', saved.clientToken);
      return;
    } catch {
      tempMp.clearSession();
    }
  }

  showHub();
});
