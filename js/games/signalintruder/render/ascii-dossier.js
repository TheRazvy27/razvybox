import {
  isUltraQuality,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';

const DIGITS = {
  '0': ['###', '# #', '# #', '# #', '###'],
  '1': ['  #', '  #', '  #', '  #', '  #'],
  '2': ['###', '  #', '###', '#  ', '###'],
  '3': ['###', '  #', '###', '  #', '###'],
  '4': ['# #', '# #', '###', '  #', '  #'],
  '5': ['###', '#  ', '###', '  #', '###'],
  '6': ['###', '#  ', '###', '# #', '###'],
  '7': ['###', '  #', '  #', '  #', '  #'],
  '8': ['###', '# #', '###', '# #', '###'],
  '9': ['###', '# #', '###', '  #', '###'],
  ':': ['   ', ' # ', '   ', ' # ', '   '],
};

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

export function formatMmSs(ms) {
  const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function renderSignalClockCanvas({
  remainingMs = 0,
  phase = 'INTERROGATION',
  paused = false,
  glow = true,
  large = false,
  frame = 0,
} = {}) {
  const cols = 30;
  const rows = 9;
  const g = makeGrid(cols, rows);
  const str = formatMmSs(remainingMs);
  const pulse = frame % 2 === 0;

  let color = '#38bdf8';
  if (paused) color = '#facc15';
  else if (remainingMs < 45000) color = pulse ? '#ef4444' : '#fb7185';
  else if (remainingMs < 120000) color = '#facc15';

  putText(g, 0, 0, '+' + '-'.repeat(cols - 2) + '+', '#334155');
  for (let r = 1; r < rows - 1; r++) {
    putText(g, 0, r, '|', '#334155');
    putText(g, cols - 1, r, '|', '#334155');
  }
  putText(g, 0, rows - 1, '+' + '-'.repeat(cols - 2) + '+', '#334155');

  const label = paused ? ' PAUSED ' : ` ${phase} `;
  putText(g, Math.max(2, Math.floor((cols - label.length) / 2)), 0, label, color);

  const startX = 4;
  for (let i = 0; i < str.length; i++) {
    const glyph = DIGITS[str[i]] || DIGITS['0'];
    const gx = startX + i * 4;
    for (let r = 0; r < 5; r++) {
      putText(g, gx, 2 + r, glyph[r], color);
    }
  }

  const ultra = isUltraQuality();
  const baseW = large ? 13 : ultra ? 9 : 8;
  const baseH = large ? 22 : ultra ? 16 : 15;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return rasterizeAsciiGridToCanvas(g, cols, rows, baseW, baseH, glow, dpr, {
    cssW: large ? 380 : 250,
    cssH: large ? 154 : 108,
  });
}

export function renderSignalDossierCanvas({
  isIntruder = false,
  locationIcon = '[???]',
  locationName = 'UNKNOWN',
  roleName = 'AGENT',
  hidden = false,
  glow = true,
  frame = 0,
} = {}) {
  const ultra = isUltraQuality();
  const cols = ultra ? 50 : 38;
  const rows = 11;
  const g = makeGrid(cols, rows);
  const pulse = frame % 2 === 0;

  const borderColor = hidden ? '#475569' : isIntruder ? (pulse ? '#ef4444' : '#f87171') : '#38bdf8';
  putText(g, 0, 0, '+' + '='.repeat(cols - 2) + '+', borderColor);
  for (let r = 1; r < rows - 1; r++) {
    putText(g, 0, r, '|', borderColor);
    putText(g, cols - 1, r, '|', borderColor);
  }
  putText(g, 0, rows - 1, '+' + '='.repeat(cols - 2) + '+', borderColor);

  if (hidden) {
    putText(g, 3, 2, ':: CLASSIFIED SIGNAL DOSSIER ::', '#94a3b8');
    putText(g, 3, 5, '[ SCREEN HIDDEN — TAP TO REVEAL ]', '#facc15');
    putText(g, 3, 8, 'Keep secret from nearby players.', '#64748b');
  } else if (isIntruder) {
    putText(g, 3, 2, '!! SIGNAL INTRUDER DETECTED !!', '#ef4444');
    putText(g, 3, 4, '[ STAY UNDETECTED · DEDUCE TARGET ]', '#fca5a5');
    putText(g, 3, 6, 'LOCATION : ??? UNKNOWN ???', '#facc15');
    putText(g, 3, 8, `ROLE     : ${roleName}`, '#ef4444');
  } else {
    putText(g, 3, 2, ':: AGENT CLEARANCE VERIFIED ::', '#38bdf8');
    putText(g, 3, 4, `EMBLEM   : ${locationIcon}`, '#4ade80');
    putText(g, 3, 6, `LOCATION : ${String(locationName).slice(0, cols - 16)}`, '#f8fafc');
    putText(g, 3, 8, `ROLE     : ${String(roleName).slice(0, cols - 16)}`, '#38bdf8');
  }

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return rasterizeAsciiGridToCanvas(g, cols, rows, ultra ? 9 : 8, ultra ? 18 : 16, glow, dpr, {
    cssW: 360,
    cssH: 176,
  });
}
