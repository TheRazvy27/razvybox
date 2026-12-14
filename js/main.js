import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from './core/ascii-atlas.js';
import { GAME_CATALOG, getGameById } from './core/game-catalog.js';
import { AzulUI } from './games/azul/render/ui.js';
import { CarcassonneUI } from './games/carcassonne/render/ui.js';
import { CartographersUI } from './games/cartographers/render/ui.js';
import { CoupUI } from './games/coup/render/ui.js';
import { DeepSeaUI } from './games/deepsea/render/ui.js';
import { HanabiUI } from './games/hanabi/render/ui.js';
import { IncanGoldUI } from './games/incangold/render/ui.js';
import { LoveLetterUI } from './games/loveletter/render/ui.js';
import { SaboteurUI } from './games/saboteur/render/ui.js';
import { ScoutUI } from './games/scout/render/ui.js';
import { SkullUI } from './games/skull/render/ui.js';
import { SplendorUI } from './games/splendor/render/ui.js';
import { WavelengthUI } from './games/wavelength/render/ui.js';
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
    setEl(
      'hub-art-wavelength',
      `<span style="color:#f472b6">  COLD ◄──[${frame % 2 === 0 ? '▲' : '△'}]──► HOT </span>\n` +
        `<span style="color:#38bdf8">   (  ~ ${frame % 2 === 0 ? '68%' : '72%'} RADAR ~  )  </span>\n` +
        `<span style="color:#facc15">   [4pt][3pt][2pt]   </span>`
    );
    setEl(
      'hub-art-incangold',
      `<span style="color:#facc15">  ${spark} [TEMPLE] ◆ ◆ ◆   </span>\n` +
        `<span style="color:#ef4444">  !! TRAP: ${frame % 2 === 0 ? 'SNAKE' : 'LAVA '} !! </span>\n` +
        `<span style="color:#4ade80">  [STAY]  or  [FLEE] </span>`
    );
    setEl(
      'hub-art-hanabi',
      `<span style="color:#ef4444"> * </span><span style="color:#facc15">✦ </span><span style="color:#38bdf8">${spark} </span><span style="color:#4ade80">✦ </span><span style="color:#e879f9">* </span><span style="color:#f8fafc">[1→5]</span>\n` +
        `<span style="color:#38bdf8">  CLUES: 8  FUSES: 3 </span>\n` +
        `<span style="color:#94a3b8">  [?] [?] [?] [?]    </span>`
    );
    setEl(
      'hub-art-scout',
      `<span style="color:#fb923c">  [3|9] [7|2] [7|5]  </span>\n` +
        `<span style="color:#facc15">   ▲ FLIP HAND ONCE  </span>\n` +
        `<span style="color:#38bdf8">  SHOW SET or SCOUT${spark} </span>`
    );
    setEl(
      'hub-art-splendor',
      `<span style="color:#4ade80"> ◆</span><span style="color:#38bdf8">◆</span><span style="color:#ef4444">◆</span><span style="color:#f8fafc">◆</span><span style="color:#a78bfa">◆ </span><span style="color:#facc15">[GOLD:${spark}]</span>\n` +
        `<span style="color:#94a3b8">  TIER III -> 15 PTS </span>\n` +
        `<span style="color:#f472b6">  [NOBLE VISIT +3VP] </span>`
    );
    setEl(
      'hub-art-cartographers',
      `<span style="color:#a78bfa">  [11×11 KINGDOM ${spark}] </span>\n` +
        `<span style="color:#4ade80">  ♣♣♣ </span><span style="color:#facc15">▲▲ </span><span style="color:#38bdf8">~~~ </span><span style="color:#ef4444">⌂⌂⌂   </span>\n` +
        `<span style="color:#94a3b8">  SPRING · DECREE A/B</span>`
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
    gameId === 'deepsea' ||
    gameId === 'wavelength' ||
    gameId === 'incangold' ||
    gameId === 'hanabi' ||
    gameId === 'scout' ||
    gameId === 'splendor' ||
    gameId === 'cartographers'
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
      wavelength: WavelengthUI,
      incangold: IncanGoldUI,
      hanabi: HanabiUI,
      scout: ScoutUI,
      splendor: SplendorUI,
      cartographers: CartographersUI,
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

function renderHubCatalog() {
  const playableEl = document.getElementById('hub-cards');
  const soonEl = document.getElementById('hub-coming-soon');
  if (!playableEl || !soonEl) return;

  playableEl.innerHTML = '';
  soonEl.innerHTML = '';

  for (const g of GAME_CATALOG) {
    const isPlayable = g.status === 'playable';
    const card = document.createElement('div');
    card.className = `hub-card panel${isPlayable ? '' : ' hub-card-soon'}`;
    card.dataset.game = g.id;

    card.innerHTML = `
      <pre id="${g.artId}" class="hub-emblem"></pre>
      <div class="hub-card-top">
        <h3 style="color:${g.accentColor};">${g.title}</h3>
        <span class="hub-status-pill ${isPlayable ? 'playable' : 'soon'}">${isPlayable ? 'PLAYABLE' : 'COMING SOON'}</span>
      </div>
      <div class="hub-pills-row">
        <span class="hub-pill">👥 ${g.players}</span>
        <span class="hub-pill">⏱ ${g.duration}</span>
        <span class="hub-pill">◆ ${g.complexity}</span>
      </div>
      <p class="hub-desc">${g.shortDescription}</p>
      <div class="hub-card-actions">
        ${isPlayable
          ? `<button id="${g.pickId}" class="btn btn-primary hub-play-btn">▶ PLAY</button>`
          : `<button class="btn hub-play-btn" disabled>COMING SOON</button>`}
        <button class="btn hub-guide-btn" data-guide="${g.id}" title="How to Play ${g.title}">?</button>
      </div>
    `;

    if (isPlayable) {
      card.querySelector(`#${g.pickId}`).addEventListener('click', () => launchGame(g.id));
    }
    card.querySelector('.hub-guide-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      openGuideModal(g.id);
    });

    (isPlayable ? playableEl : soonEl).appendChild(card);
  }
}

function closeGuideModal() {
  const modal = document.getElementById('hub-guide-modal');
  if (modal) {
    modal.style.display = 'none';
    modal.innerHTML = '';
  }
}

function openGuideModal(gameId) {
  const g = getGameById(gameId);
  const modal = document.getElementById('hub-guide-modal');
  if (!g || !modal) return;

  const artEl = document.getElementById(g.artId);
  const artHtml = artEl ? artEl.innerHTML : '';
  const isPlayable = g.status === 'playable';

  modal.innerHTML = `
    <div class="hub-guide-dialog panel">
      <div class="hub-guide-hdr">
        <div>
          <span class="hub-status-pill ${isPlayable ? 'playable' : 'soon'}" style="margin-right:8px;">${isPlayable ? 'PLAYABLE' : 'COMING SOON'}</span>
          <strong style="color:${g.accentColor};font-size:18px;">${g.title}</strong>
          <span style="color:var(--text-dim);font-size:12px;margin-left:8px;">${g.category}</span>
        </div>
        <button id="hub-guide-close" class="btn btn-sm" aria-label="Close">✕</button>
      </div>

      <pre class="hub-emblem hub-guide-emblem">${artHtml}</pre>

      <div class="hub-pills-row" style="justify-content:center;margin-bottom:12px;">
        <span class="hub-pill">👥 ${g.players}</span>
        <span class="hub-pill">⏱ ${g.duration}</span>
        <span class="hub-pill">◆ ${g.complexity}</span>
        <span class="hub-pill">★ ${g.vibe}</span>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">OVERVIEW</div>
        <p>${g.guide.overview}</p>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">HOW A TURN WORKS</div>
        <ul class="hub-guide-list">
          ${g.guide.howToPlay.map((step) => `<li>${step}</li>`).join('')}
        </ul>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">QUICK TIPS</div>
        <ul class="hub-guide-list">
          ${g.guide.proTips.map((tip) => `<li>${tip}</li>`).join('')}
        </ul>
      </div>

      ${g.guide.expansionsOrModes ? `
        <div class="hub-guide-section">
          <div class="panel-title">MODES & EXPANSIONS</div>
          <p style="color:var(--text-dim);font-size:12px;">${g.guide.expansionsOrModes}</p>
        </div>
      ` : ''}

      <div class="hub-guide-footer">
        <button id="hub-guide-close-bottom" class="btn">Close</button>
        ${isPlayable
          ? `<button id="hub-guide-launch" class="btn btn-primary">▶ LAUNCH ${g.title}</button>`
          : ''}
      </div>
    </div>
  `;

  modal.style.display = 'flex';
  modal.querySelector('#hub-guide-close').onclick = closeGuideModal;
  modal.querySelector('#hub-guide-close-bottom').onclick = closeGuideModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeGuideModal();
  };
  const launchBtn = modal.querySelector('#hub-guide-launch');
  if (launchBtn) {
    launchBtn.onclick = () => {
      closeGuideModal();
      launchGame(g.id);
    };
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeGuideModal();
});

window.addEventListener('DOMContentLoaded', async () => {
  renderHubCatalog();
  onGfxQualityChange(() => updateHubGfxButton());
  const hubGfx = document.getElementById('hub-toggle-gfx');
  if (hubGfx) {
    hubGfx.addEventListener('click', () => toggleGfxQuality());
  }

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
