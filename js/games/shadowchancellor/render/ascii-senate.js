import {
  isUltraQuality,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { getExecutiveTrack, SC_POWERS } from '../engine/rules.js';

function makeGrid(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#1e293b' }))
  );
}

function putText(g, x, y, text, color) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  for (let i = 0; i < text.length; i++) {
    const cx = x + i;
    if (cx >= 0 && cx < cols && y >= 0 && y < rows) {
      g[y][cx] = { ch: text[i], color };
    }
  }
}

function drawBox(g, x, y, w, h, color, title = '') {
  putText(g, x, y, '+' + '-'.repeat(Math.max(0, w - 2)) + '+', color);
  for (let r = 1; r < h - 1; r++) {
    putText(g, x, y + r, '|', color);
    putText(g, x + w - 1, y + r, '|', color);
  }
  putText(g, x, y + h - 1, '+' + '-'.repeat(Math.max(0, w - 2)) + '+', color);
  if (title) {
    putText(g, x + 2, y, ` ${title} `, color);
  }
}

function powerTag(power, compact = false) {
  if (!power) return compact ? '   ' : '  ---  ';
  switch (power) {
    case SC_POWERS.INVESTIGATE:
      return compact ? 'EYE' : ' INVST ';
    case SC_POWERS.SPECIAL_ELECTION:
      return compact ? 'ELC' : ' ELECT ';
    case SC_POWERS.POLICY_PEEK:
      return compact ? 'PEK' : ' PEEK! ';
    case SC_POWERS.EXECUTION:
      return compact ? 'EXE' : ' EXEC! ';
    default:
      return compact ? '   ' : '  ---  ';
  }
}

export function renderSenateCanvas({
  reformLaws = 0,
  autocratLaws = 0,
  electionTracker = 0,
  playerCount = 5,
  drawPileCount = 17,
  discardPileCount = 0,
  vetoUnlocked = false,
  glow = true,
  frame = 0,
} = {}) {
  const ultra = isUltraQuality();
  const cols = ultra ? 82 : 46;
  const rows = ultra ? 26 : 18;
  const g = makeGrid(cols, rows);
  const track = getExecutiveTrack(playerCount);
  const pulse = frame % 2 === 0;

  if (ultra) {
    // Outer Senate Frame
    drawBox(g, 0, 0, cols, rows, '#334155', 'SHADOW CHANCELLOR · SENATE CHAMBERS');

    // Reformist Track (Cyan)
    drawBox(g, 2, 2, cols - 4, 8, '#0284c7', `REFORMIST AGENDA (${reformLaws}/5)`);
    for (let i = 0; i < 5; i++) {
      const sx = 5 + i * 14;
      const filled = i < reformLaws;
      const borderCol = filled ? '#38bdf8' : '#1e3a5f';
      drawBox(g, sx, 4, 12, 5, borderCol);
      if (filled) {
        putText(g, sx + 2, 5, '########', '#38bdf8');
        putText(g, sx + 2, 6, ' REFORM ', '#e0f2fe');
        putText(g, sx + 2, 7, '########', '#38bdf8');
      } else {
        putText(g, sx + 3, 6, i === 4 ? ' WIN! ' : ` [0${i + 1}] `, i === 4 ? '#7dd3fc' : '#475569');
      }
    }

    // Autocrat Track (Crimson)
    drawBox(g, 2, 11, cols - 4, 9, '#b91c1c', `AUTHORITARIAN AGENDA (${autocratLaws}/6)${vetoUnlocked ? ' · VETO ON' : ''}`);
    for (let i = 0; i < 6; i++) {
      const sx = 4 + i * 12;
      const filled = i < autocratLaws;
      const borderCol = filled ? '#ef4444' : '#5f1e26';
      drawBox(g, sx, 13, 11, 6, borderCol);
      if (filled) {
        putText(g, sx + 1, 14, '#########', '#ef4444');
        putText(g, sx + 1, 15, ' AUTOCRT ', '#fee2e2');
        putText(g, sx + 1, 16, '#########', '#ef4444');
        putText(g, sx + 2, 17, i === 5 ? ' WIN! ' : 'ENACTED', '#fca5a5');
      } else {
        const pTag = i === 5 ? '  WIN! ' : powerTag(track[i], false);
        const tagCol = track[i] === SC_POWERS.EXECUTION ? '#f87171' : track[i] ? '#facc15' : '#64748b';
        putText(g, sx + 3, 15, `[0${i + 1}]`, '#64748b');
        putText(g, sx + 2, 16, pTag, i === 5 ? '#f87171' : tagCol);
        if (i === 4) putText(g, sx + 2, 17, '+ VETO ', '#fbbf24');
      }
    }

    // Election Tracker & Deck Footer
    const chaosDots = [0, 1, 2].map((i) => (i < electionTracker ? '[*]' : '[ ]')).join(' ');
    const chaosCol = electionTracker >= 2 ? (pulse ? '#facc15' : '#ef4444') : '#eab308';
    putText(g, 4, 22, `ELECTION CHAOS: ${chaosDots} (${electionTracker}/3)`, chaosCol);
    putText(g, 48, 22, `DRAW: ${String(drawPileCount).padStart(2, '0')}  |  DISCARD: ${String(discardPileCount).padStart(2, '0')}`, '#94a3b8');
    putText(g, 4, 23, autocratLaws >= 3 ? '! DANGER: Electing Shadow Chancellor = INSTANT AUTOCRAT WIN !' : 'Legislate 5 Reform Laws or Execute Shadow Chancellor to win.', autocratLaws >= 3 ? '#f87171' : '#64748b');
  } else {
    // Standard 1x compact grid (46x18)
    drawBox(g, 0, 0, cols, rows, '#334155', 'SENATE');
    putText(g, 2, 2, `REFORM (${reformLaws}/5):`, '#38bdf8');
    for (let i = 0; i < 5; i++) {
      const sx = 2 + i * 8;
      const filled = i < reformLaws;
      putText(g, sx, 3, filled ? '[#####]' : `[ 0${i + 1}  ]`, filled ? '#38bdf8' : '#334155');
    }

    putText(g, 2, 6, `AUTOCRAT (${autocratLaws}/6)${vetoUnlocked ? ' VETO!' : ''}:`, '#ef4444');
    for (let i = 0; i < 6; i++) {
      const sx = 2 + i * 7;
      const filled = i < autocratLaws;
      const tag = i === 5 ? 'WIN' : powerTag(track[i], true);
      putText(g, sx, 7, filled ? '[####]' : `[${tag.trim().padEnd(3, ' ').slice(0, 3)} ]`, filled ? '#ef4444' : '#64748b');
      putText(g, sx + 1, 8, filled ? 'LAW ' : ` 0${i + 1} `, filled ? '#fca5a5' : '#475569');
    }

    const chaosDots = [0, 1, 2].map((i) => (i < electionTracker ? '(*)' : '( )')).join('');
    putText(g, 2, 11, `CHAOS ${chaosDots} ${electionTracker}/3`, electionTracker >= 2 ? '#facc15' : '#eab308');
    putText(g, 26, 11, `DECK:${drawPileCount} DSC:${discardPileCount}`, '#94a3b8');
    putText(g, 2, 13, autocratLaws >= 3 ? '! >=3 LAWS: SHADOW CHANCELLOR WIN RISK !' : '5 Reform Laws or Execute Shadow = WIN', autocratLaws >= 3 ? '#f87171' : '#64748b');
  }

  const cellW = ultra ? 8 : 10;
  const cellH = ultra ? 15 : 18;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return rasterizeAsciiGridToCanvas(g, cols, rows, cellW, cellH, glow, dpr, { cssW: 540, cssH: 300 });
}
