import {
  getGfxQuality,
  isUltraQuality,
  LRUCanvasCache,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { SUIT_META } from '../engine/rules.js';

const cardCache = new LRUCanvasCache();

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

export function renderWhistCardCanvas(card, { playable = true, isTrump = false, glow = true, compact = false } = {}) {
  const quality = getGfxQuality();
  const isHidden = !card || card.hidden;
  const key = `${card?.id || 'BACK'}:${quality}:${playable ? 1 : 0}:${isTrump ? 1 : 0}:${glow ? 1 : 0}:${compact ? 1 : 0}`;
  const cached = cardCache.get(key);
  if (cached) return cached;

  const ultra = isUltraQuality();
  const cols = ultra ? 16 : 11;
  const rows = ultra ? 11 : 8;
  const g = makeGrid(cols, rows);

  let borderCol = '#475569';
  let fgCol = '#e2e8f0';
  if (!isHidden) {
    fgCol = SUIT_META[card.suit]?.color || '#e2e8f0';
    borderCol = !playable ? '#334155' : isTrump ? '#facc15' : fgCol;
  }

  putText(g, 0, 0, '+' + '-'.repeat(cols - 2) + '+', borderCol);
  for (let r = 1; r < rows - 1; r++) {
    putText(g, 0, r, '|', borderCol);
    putText(g, cols - 1, r, '|', borderCol);
  }
  putText(g, 0, rows - 1, '+' + '-'.repeat(cols - 2) + '+', borderCol);

  if (isHidden) {
    const backCol = '#facc15';
    if (ultra) {
      putText(g, 3, 2, '::::::::::', '#334155');
      putText(g, 3, 4, ':: [ ? ] ::', backCol);
      putText(g, 3, 5, ':: BLIND ::', '#94a3b8');
      putText(g, 3, 7, '::::::::::', '#334155');
    } else {
      putText(g, 2, 2, ':::::::', '#334155');
      putText(g, 2, 3, ': [?] :', backCol);
      putText(g, 2, 5, ':::::::', '#334155');
    }
  } else {
    const sym = SUIT_META[card.suit]?.symbol || card.suit;
    const rankStr = String(card.rank);
    const drawCol = playable ? fgCol : '#64748b';
    putText(g, 2, 1, `${rankStr}${sym}`, drawCol);
    putText(g, cols - 2 - rankStr.length - 1, rows - 2, `${sym}${rankStr}`, drawCol);

    const midX = Math.floor(cols / 2);
    const midY = Math.floor(rows / 2);
    if (ultra) {
      putText(g, midX - 2, midY - 1, `.---.`, drawCol);
      putText(g, midX - 2, midY, `| ${sym} |`, drawCol);
      putText(g, midX - 2, midY + 1, `'---'`, drawCol);
      if (isTrump) putText(g, 2, rows - 2, 'TRUMP', '#facc15');
    } else {
      putText(g, midX, midY, sym, drawCol);
      if (isTrump) putText(g, 2, rows - 2, '*', '#facc15');
    }
  }

  const cellW = compact ? (ultra ? 6 : 7) : (ultra ? 7 : 8);
  const cellH = compact ? (ultra ? 11 : 12) : (ultra ? 13 : 14);
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cvs = rasterizeAsciiGridToCanvas(g, cols, rows, cellW, cellH, glow && playable, dpr);
  cardCache.set(key, cvs);
  return cvs;
}
