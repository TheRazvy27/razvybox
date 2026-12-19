import { getGfxLabel, isUltraQuality, onGfxQualityChange, toggleGfxQuality } from './core/ascii-atlas.js';
import { GAME_CATALOG, getGameById, getLocalizedGame } from './core/game-catalog.js';
import { getLang, onLangChange, t, toggleLang } from './core/i18n.js';
import { renderQRCanvas } from './core/qr.js';
import { AzulUI } from './games/azul/render/ui.js';
import { CarcassonneUI } from './games/carcassonne/render/ui.js';
import { CartographersUI } from './games/cartographers/render/ui.js';
import { ShadowChancellorUI } from './games/shadowchancellor/render/ui.js';
import { SignalIntruderUI } from './games/signalintruder/render/ui.js';
import { WhistUI } from './games/whist/render/ui.js';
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
import {
  getSharedServerInfo,
  MultiplayerClient,
  onTunnelStatusChange,
  refreshSharedServerInfo,
  startSharedTunnel,
  stopSharedTunnel,
} from './net/multiplayer.js';

let activeGameUI = null;
let emblemTimer = null;

function updateHubGfxButton() {
  const btn = document.getElementById('hub-toggle-gfx');
  if (!btn) return;
  const ultra = isUltraQuality();
  btn.classList.toggle('active', ultra);
  btn.textContent = getGfxLabel(false);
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
    const bubble = frame % 2 === 0 ? 'o °' : '° o';
    setEl(
      'hub-art-deepsea',
      `<span style="color:#38bdf8">  ~ O₂:25 ~  ${bubble}  </span>\n` +
        `<span style="color:#facc15">  &lt;=[SUB]==[==]  ${spark}  </span>\n` +
        `<span style="color:#2dd4bf">  ▲ </span><span style="color:#38bdf8">■ </span><span style="color:#facc15">⬟ </span><span style="color:#ff4d6d">⬢ [ABYSS]</span>`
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
      `<span style="color:#ff4d6d">  /✦\\</span><span style="color:#4ade80">/✦\\</span><span style="color:#38bdf8">/✦\\</span><span style="color:#facc15"> [GOLD:${spark}]</span>\n` +
        `<span style="color:#ff4d6d">  \\◆/</span><span style="color:#4ade80">\\◆/</span><span style="color:#38bdf8">\\◆/</span><span style="color:#a78bfa">  ◆ONYX◆ </span>\n` +
        `<span style="color:#f472b6">  [NOBLE +3VP] -> 15</span>`
    );
    setEl(
      'hub-art-cartographers',
      `<span style="color:#94a3b8">  /\\  </span><span style="color:#4ade80">♣♣♣ </span><span style="color:#38bdf8">~~~ </span><span style="color:#facc15">[11×11]</span>\n` +
        `<span style="color:#4ade80">  ♣♣  </span><span style="color:#fb923c">H=H </span><span style="color:#facc15">w"w  </span><span style="color:#a78bfa">${spark} MAP </span>\n` +
        `<span style="color:#94a3b8">  SPRING · DECREE A/B</span>`
    );
    setEl(
      'hub-art-shadowchancellor',
      `<span style="color:#38bdf8">  [REFORM 0/5]  </span><span style="color:#facc15">${spark}</span>\n` +
        `<span style="color:#ef4444">  [AUTOCRAT 0/6] </span>\n` +
        `<span style="color:#f8fafc">  [JA]  or  [NEIN]</span>`
    );
    setEl(
      'hub-art-signalintruder',
      `<span style="color:#38bdf8">  [08:00] </span><span style="color:#2dd4bf">30 LOCS ${spark}</span>\n` +
        `<span style="color:#ef4444">  [!] INTRUDER ??? </span>\n` +
        `<span style="color:#facc15">  [TV STAGE / QR]  </span>`
    );
    setEl(
      'hub-art-whist',
      `<span style="color:#e2e8f0">  [A♠] </span><span style="color:#ff4d6d">[K♥] </span><span style="color:#fb923c">[Q♦] </span><span style="color:#4ade80">[J♣]</span>\n` +
        `<span style="color:#facc15">  1–8–1 · PE FRUNTE ${spark}</span>\n` +
        `<span style="color:#38bdf8">  5-STREAK: +10/-10 </span>`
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
    gameId === 'cartographers' ||
    gameId === 'shadowchancellor' ||
    gameId === 'signalintruder' ||
    gameId === 'whist'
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
      shadowchancellor: ShadowChancellorUI,
      signalintruder: SignalIntruderUI,
      whist: WhistUI,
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

function updateHubLangUI() {
  const lang = getLang();
  const btn = document.getElementById('hub-toggle-lang');
  if (btn) {
    btn.textContent = lang === 'ro' ? 'RO | en' : 'EN | ro';
    btn.classList.toggle('active', lang === 'ro');
  }
  const gameLangBtn = document.getElementById('btn-toggle-lang');
  if (gameLangBtn) {
    gameLangBtn.textContent = lang === 'ro' ? 'RO | en' : 'EN | ro';
    gameLangBtn.classList.toggle('active', lang === 'ro');
  }

  const sub = document.getElementById('hub-subtitle');
  if (sub) sub.textContent = t('hub_subtitle');
  const jt = document.getElementById('hub-join-title');
  if (jt) jt.textContent = t('join_bar_title');
  const jc = document.getElementById('hub-join-code');
  if (jc) jc.placeholder = t('room_code_ph');
  const jn = document.getElementById('hub-join-name');
  if (jn) jn.placeholder = t('your_name_ph');
  const jb = document.getElementById('hub-join-btn');
  if (jb) jb.textContent = t('btn_join_room');

  const playableCount = GAME_CATALOG.filter((g) => g.status === 'playable').length;
  const ph = document.getElementById('hub-playable-hdr');
  if (ph) ph.textContent = t('playable_now', { n: playableCount });
}

function renderHubCatalog() {
  const playableEl = document.getElementById('hub-cards');
  const soonEl = document.getElementById('hub-coming-soon');
  if (!playableEl || !soonEl) return;

  const lang = getLang();
  playableEl.innerHTML = '';
  soonEl.innerHTML = '';

  for (const rawGame of GAME_CATALOG) {
    const g = getLocalizedGame(rawGame, lang);
    const isPlayable = g.status === 'playable';
    const card = document.createElement('div');
    card.className = `hub-card panel${isPlayable ? '' : ' hub-card-soon'}`;
    card.dataset.game = g.id;

    const compLabel = t(`comp_${g.complexity}`, {}, lang);

    card.innerHTML = `
      <pre id="${g.artId}" class="hub-emblem"></pre>
      <div class="hub-card-top">
        <h3 style="color:${g.accentColor};">${g.title}</h3>
        <span class="hub-status-pill ${isPlayable ? 'playable' : 'soon'}">${isPlayable ? t('status_playable', {}, lang) : t('status_soon', {}, lang)}</span>
      </div>
      <div class="hub-pills-row">
        <span class="hub-pill" title="${t('lbl_players', {}, lang)}">👥 ${g.players}</span>
        <span class="hub-pill" title="${t('lbl_duration', {}, lang)}">⏱ ${g.duration}</span>
        <span class="hub-pill" title="${t('lbl_complexity', {}, lang)}">◆ ${compLabel}</span>
      </div>
      <p class="hub-desc">${g.shortDescription}</p>
      <div class="hub-card-actions">
        ${isPlayable
          ? `<button id="${g.pickId}" class="btn btn-primary hub-play-btn">${t('btn_play', {}, lang)}</button>`
          : `<button class="btn hub-play-btn" disabled>${t('status_soon', {}, lang)}</button>`}
        <button class="btn hub-guide-btn" data-guide="${g.id}" title="${g.title}">?</button>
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
    delete modal.dataset.gameId;
  }
}

function openGuideModal(gameId) {
  const lang = getLang();
  const g = getLocalizedGame(getGameById(gameId), lang);
  const modal = document.getElementById('hub-guide-modal');
  if (!g || !modal) return;

  const artEl = document.getElementById(g.artId);
  const artHtml = artEl ? artEl.innerHTML : '';
  const isPlayable = g.status === 'playable';
  const compLabel = t(`comp_${g.complexity}`, {}, lang);
  modal.dataset.gameId = gameId;

  modal.innerHTML = `
    <div class="hub-guide-dialog panel">
      <div class="hub-guide-hdr">
        <div>
          <span class="hub-status-pill ${isPlayable ? 'playable' : 'soon'}" style="margin-right:8px;">${isPlayable ? t('status_playable', {}, lang) : t('status_soon', {}, lang)}</span>
          <strong style="color:${g.accentColor};font-size:18px;">${g.title}</strong>
          <span style="color:var(--text-dim);font-size:12px;margin-left:8px;">${g.category}</span>
        </div>
        <button id="hub-guide-close" class="btn btn-sm" aria-label="Close">✕</button>
      </div>

      <pre class="hub-emblem hub-guide-emblem">${artHtml}</pre>

      <div class="hub-pills-row" style="justify-content:center;margin-bottom:12px;">
        <span class="hub-pill">👥 ${g.players}</span>
        <span class="hub-pill">⏱ ${g.duration}</span>
        <span class="hub-pill">◆ ${compLabel}</span>
        <span class="hub-pill">★ ${g.vibe}</span>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">${t('modal_overview', {}, lang)}</div>
        <p>${g.guide.overview}</p>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">${t('modal_how_to_play', {}, lang)}</div>
        <ul class="hub-guide-list">
          ${g.guide.howToPlay.map((step) => `<li>${step}</li>`).join('')}
        </ul>
      </div>

      <div class="hub-guide-section">
        <div class="panel-title">${t('modal_tips', {}, lang)}</div>
        <ul class="hub-guide-list">
          ${g.guide.proTips.map((tip) => `<li>${tip}</li>`).join('')}
        </ul>
      </div>

      ${g.guide.expansionsOrModes ? `
        <div class="hub-guide-section">
          <div class="panel-title">${t('modal_modes', {}, lang)}</div>
          <p style="color:var(--text-dim);font-size:12px;">${g.guide.expansionsOrModes}</p>
        </div>
      ` : ''}

      <div class="hub-guide-footer">
        <button id="hub-guide-close-bottom" class="btn">${t('btn_close', {}, lang)}</button>
        ${isPlayable
          ? `<button id="hub-guide-launch" class="btn btn-primary">${t('btn_launch', { title: g.title }, lang)}</button>`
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
  updateHubLangUI();
  onLangChange(() => {
    updateHubLangUI();
    renderHubCatalog();
    if (document.getElementById('hub-screen')?.style.display !== 'none') {
      startEmblemAnimation();
    }
    const modal = document.getElementById('hub-guide-modal');
    if (modal && modal.style.display === 'flex' && modal.dataset.gameId) {
      openGuideModal(modal.dataset.gameId);
    }
  });
  const hubLangBtn = document.getElementById('hub-toggle-lang');
  if (hubLangBtn) hubLangBtn.addEventListener('click', () => toggleLang());
  const gameLangBtn = document.getElementById('btn-toggle-lang');
  if (gameLangBtn) gameLangBtn.addEventListener('click', () => toggleLang());

  onGfxQualityChange(() => updateHubGfxButton());
  const hubGfx = document.getElementById('hub-toggle-gfx');
  if (hubGfx) {
    hubGfx.addEventListener('click', () => toggleGfxQuality());
  }

  initTunnelAndQrUI();
  refreshSharedServerInfo();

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

let tunnelErrorDismissed = false;

function openQrModal(url, title = 'SCAN TO JOIN') {
  const modal = document.getElementById('qr-modal');
  if (!modal) return;
  const targetUrl = String(url || window.location.href);
  modal.innerHTML = `
    <div class="qr-dialog panel">
      <div class="hub-guide-hdr" style="width:100%;">
        <strong style="color:var(--accent);">${title}</strong>
        <button id="qr-close-btn" class="btn btn-sm" aria-label="Close">✕</button>
      </div>
      <div id="qr-canvas-host" class="qr-canvas-wrap"></div>
      <a class="tunnel-url-link" href="${targetUrl}" target="_blank" rel="noopener" style="font-size:12px;">${targetUrl}</a>
      <div style="display:flex;gap:8px;width:100%;justify-content:center;">
        <button id="qr-copy-btn" class="btn btn-sm btn-primary">Copy Link</button>
        <button id="qr-done-btn" class="btn btn-sm">Close</button>
      </div>
    </div>
  `;
  const host = modal.querySelector('#qr-canvas-host');
  host.appendChild(renderQRCanvas(targetUrl, { sizePx: 220 }));
  const close = () => {
    modal.style.display = 'none';
  };
  modal.querySelector('#qr-close-btn').onclick = close;
  modal.querySelector('#qr-done-btn').onclick = close;
  modal.querySelector('#qr-copy-btn').onclick = () => {
    navigator.clipboard?.writeText(targetUrl);
  };
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
  modal.style.display = 'flex';
}

function renderHubTunnelBar(info) {
  const goBtn = document.getElementById('hub-go-online');
  const bar = document.getElementById('hub-tunnel-bar');
  if (!goBtn || !bar) return;

  if (!info || !info.isLocalHost) {
    goBtn.style.display = 'none';
    bar.style.display = 'none';
    return;
  }

  const status = info.tunnelStatus || 'offline';
  if (status === 'online' && info.publicUrl) {
    goBtn.style.display = 'none';
    bar.style.display = 'flex';
    bar.innerHTML = `
      <span class="tunnel-online-pill">🟢 ONLINE</span>
      <a class="tunnel-url-link" href="${info.publicUrl}" target="_blank" rel="noopener">${info.publicUrl}</a>
      <button id="hub-tunnel-copy" class="btn btn-sm">Copy Link</button>
      <button id="hub-tunnel-qr" class="btn btn-sm">QR</button>
      <button id="hub-tunnel-stop" class="btn btn-sm" style="border-color:#ef4444;color:#fca5a5;">■ Stop Tunnel</button>
    `;
    bar.querySelector('#hub-tunnel-copy').onclick = () => navigator.clipboard?.writeText(info.publicUrl);
    bar.querySelector('#hub-tunnel-qr').onclick = () => openQrModal(info.publicUrl, 'PUBLIC SERVER QR');
    bar.querySelector('#hub-tunnel-stop').onclick = () => stopSharedTunnel();
    return;
  }

  if (status === 'starting') {
    goBtn.style.display = 'inline-flex';
    goBtn.disabled = true;
    goBtn.textContent = '⏳ Starting tunnel...';
    bar.style.display = 'none';
    return;
  }

  goBtn.style.display = 'inline-flex';
  goBtn.disabled = false;
  goBtn.textContent = '🌐 Go Online';

  if (status === 'error' && !tunnelErrorDismissed) {
    bar.style.display = 'flex';
    bar.innerHTML = `
      <div class="tunnel-install-tip">
        <strong>Could not start cloudflared tunnel</strong>${info.tunnelError ? `: ${info.tunnelError}` : ''}.<br/>
        Install <code>cloudflared</code> for free remote play (no account needed):<br/>
        • Windows: <code>winget install -e --id Cloudflare.cloudflared</code><br/>
        • macOS: <code>brew install cloudflared</code><br/>
        • Linux: <code>https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/</code>
      </div>
    `;
  } else {
    bar.style.display = 'none';
  }
}

function enhanceLobbyInviteControls() {
  const info = getSharedServerInfo();
  const status = info?.tunnelStatus || 'offline';
  const publicUrl = info?.publicUrl || null;

  // Upgrade Party Pack & Saboteur .invite-row elements
  document.querySelectorAll('.invite-row').forEach((row) => {
    const input = row.querySelector('input[type="text"]');
    if (input && publicUrl && input.value.includes('?room=')) {
      const qIdx = input.value.indexOf('?room=');
      const roomQuery = input.value.slice(qIdx);
      const upgraded = `${publicUrl}/${roomQuery}`;
      if (input.value !== upgraded) {
        input.value = upgraded;
        const copyBtn = row.querySelector('button');
        if (copyBtn) {
          copyBtn.onclick = () => navigator.clipboard?.writeText(upgraded);
        }
      }
    }

    if (!row.querySelector('.lobby-qr-btn')) {
      const qrBtn = document.createElement('button');
      qrBtn.type = 'button';
      qrBtn.className = 'btn btn-sm lobby-qr-btn';
      qrBtn.textContent = 'QR';
      qrBtn.onclick = () => {
        const val = input?.value || window.location.href;
        openQrModal(val, 'INVITE QR');
      };
      row.appendChild(qrBtn);
    }

    let tunnelBtn = row.querySelector('.lobby-tunnel-btn');
    if (info?.isLocalHost) {
      if (!tunnelBtn) {
        tunnelBtn = document.createElement('button');
        tunnelBtn.type = 'button';
        tunnelBtn.className = 'btn btn-sm lobby-tunnel-btn';
        row.appendChild(tunnelBtn);
      }
      const nextText = status === 'online' && publicUrl
        ? '🟢 ONLINE · Stop'
        : status === 'starting'
        ? '⏳ Starting...'
        : '🌐 Go Online';
      const nextDisabled = status === 'starting';
      const nextBorder = status === 'online' && publicUrl ? 'rgb(34, 197, 94)' : '';
      const nextColor = status === 'online' && publicUrl ? 'rgb(74, 222, 128)' : '';
      if (tunnelBtn.disabled !== nextDisabled) tunnelBtn.disabled = nextDisabled;
      if (tunnelBtn.style.borderColor !== nextBorder) tunnelBtn.style.borderColor = nextBorder;
      if (tunnelBtn.style.color !== nextColor) tunnelBtn.style.color = nextColor;
      if (tunnelBtn.textContent !== nextText) tunnelBtn.textContent = nextText;
      tunnelBtn.onclick = status === 'online' && publicUrl
        ? () => stopSharedTunnel()
        : () => startSharedTunnel();
    } else if (tunnelBtn) {
      tunnelBtn.remove();
    }
  });

  // Also enhance Carcassonne's .lobby-invite-actions
  const carcActions = document.querySelector('.lobby-invite-actions');
  const carcUrlBox = document.getElementById('lobby-invite-url');
  const copyLanBtn = document.getElementById('btn-copy-lan');
  if (copyLanBtn && info?.isCloud && copyLanBtn.style.display !== 'none') {
    copyLanBtn.style.display = 'none';
  }
  if (carcActions && carcUrlBox) {
    if (publicUrl && carcUrlBox.textContent.includes('?room=')) {
      const qIdx = carcUrlBox.textContent.indexOf('?room=');
      const nextUrl = `${publicUrl}/${carcUrlBox.textContent.slice(qIdx)}`;
      if (carcUrlBox.textContent !== nextUrl) {
        carcUrlBox.textContent = nextUrl;
      }
    }
    if (!carcActions.querySelector('.lobby-qr-btn')) {
      const qrBtn = document.createElement('button');
      qrBtn.type = 'button';
      qrBtn.className = 'btn btn-sm lobby-qr-btn';
      qrBtn.textContent = 'QR';
      qrBtn.onclick = () => openQrModal(carcUrlBox.textContent.trim() || window.location.href, 'INVITE QR');
      carcActions.appendChild(qrBtn);
    }
  }
}

function initTunnelAndQrUI() {
  const goBtn = document.getElementById('hub-go-online');
  if (goBtn) {
    goBtn.addEventListener('click', async () => {
      tunnelErrorDismissed = false;
      goBtn.disabled = true;
      goBtn.textContent = '⏳ Starting tunnel...';
      await startSharedTunnel();
    });
  }

  onTunnelStatusChange((info) => {
    renderHubTunnelBar(info);
    enhanceLobbyInviteControls();
  });

  let enhancing = false;
  const observer = new MutationObserver((mutations) => {
    if (enhancing) return;
    if (!mutations.some((m) => m.addedNodes.length > 0)) return;
    enhancing = true;
    observer.disconnect();
    try {
      enhanceLobbyInviteControls();
    } finally {
      observer.observe(document.body, { childList: true, subtree: false });
      ['party-root', 'saboteur-root', 'setup-screen'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) observer.observe(el, { childList: true, subtree: true });
      });
      enhancing = false;
    }
  });
  observer.observe(document.body, { childList: true, subtree: false });
  ['party-root', 'saboteur-root', 'setup-screen'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { childList: true, subtree: true });
  });
}
