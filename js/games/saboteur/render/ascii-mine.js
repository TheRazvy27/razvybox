/**
 * Adaptive 32x22 (1x) / 64x44 (Ultra 2x) Portrait Colored ASCII Mine Shader & LRU Cache
 * SDD-08 §1 (REQ-GFX-001..005)
 */

import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { getRotatedMineEdges, getRotatedMineLinks } from '../engine/mine.js';

export const CARD_PX_W = 192; // Fixed world card width (32*6 at 1x, 64*3 at 2x)
export const CARD_PX_H = 264; // Fixed world card height (22*12 at 1x, 44*6 at 2x)

const MAT = {
  ROCK: 0,
  TUNNEL: 1,
  TIMBER: 2,
  CAVEIN: 3,
  GOAL_VAULT: 4,
  GOLD: 5,
  COAL: 6,
  DOOR_BLUE: 7,
  DOOR_GREEN: 8,
  CRYSTAL: 9,
  LADDER: 10,
};

const RAMPS = {
  [MAT.ROCK]: '.:;#8@%',
  [MAT.TUNNEL]: ' .:-=+*',
  [MAT.TIMBER]: '|=#H+',
  [MAT.CAVEIN]: 'X#^/\\',
  [MAT.GOAL_VAULT]: '.:=#?@',
  [MAT.GOLD]: '.*oO0@$',
  [MAT.COAL]: '.:;#8@',
  [MAT.DOOR_BLUE]: '|=+#[]',
  [MAT.DOOR_GREEN]: '|=+#[]',
  [MAT.CRYSTAL]: '*^o@+',
  [MAT.LADDER]: '|=H#',
};

const cardCache = new LRUCanvasCache();
const supBuffers = new Map();

onGfxQualityChange(() => {
  cardCache.clear();
});

export function clearMineCardCache() {
  cardCache.clear();
}

function getMineMetrics(ultra) {
  const cols = ultra ? 64 : 32;
  const rows = ultra ? 44 : 22;
  const supW = cols * 4; // 256 in 2x, 128 in 1x
  const supH = rows * 8; // 352 in 2x, 176 in 1x
  const cellW = CARD_PX_W / cols; // 3 in 2x, 6 in 1x
  const cellH = CARD_PX_H / rows; // 6 in 2x, 12 in 1x
  return { cols, rows, supW, supH, cellW, cellH, u: cols / 32, ultra };
}

function getSupBuffer(supW, supH) {
  const key = `${supW}x${supH}`;
  let entry = supBuffers.get(key);
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = supW;
    canvas.height = supH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    entry = { canvas, ctx };
    supBuffers.set(key, entry);
  }
  return entry;
}

function hash2D(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function strSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Get (or generate & cache) 32x22 (1x) or 64x44 (Ultra 2x) portrait ASCII canvas.
 */
export function getCachedMineCardCanvas(cardDef, rot = 0, glowMode = true, dpr = 1, peekTag = null) {
  const ultra = isUltraQuality();
  const is4x = typeof localStorage !== 'undefined' && localStorage.getItem('gamebox_gfx_quality') === 'ultra4x';
  const scale = Math.min(2, Math.max(1, dpr));
  const key = `${cardDef.id}_${rot}_${glowMode ? 1 : 0}_${peekTag || 'none'}_${is4x ? '4x' : ultra ? '2x' : '1x'}_${scale}`;
  const cached = cardCache.get(key);
  if (cached) return cached;

  const m = getMineMetrics(ultra);
  const grid = generateMineAsciiGrid(cardDef, rot, peekTag, m);
  const out = rasterizeAsciiGridToCanvas(grid, m.cols, m.rows, m.cellW, m.cellH, glowMode, scale, {
    cssW: CARD_PX_W,
    cssH: CARD_PX_H,
  });

  const ctx = out.getContext('2d');
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
  ctx.lineWidth = scale;
  ctx.strokeRect(0.5, 0.5, out.width - 1, out.height - 1);

  cardCache.set(key, out);
  return out;
}

function edgeMid(e, m) {
  if (e === 0) return [m.supW * 0.5, 0];
  if (e === 1) return [m.supW, m.supH * 0.5];
  if (e === 2) return [m.supW * 0.5, m.supH];
  return [0, m.supH * 0.5];
}

function edgeStub(e, m) {
  if (e === 0) return [m.supW * 0.5, m.supH * 0.34];
  if (e === 1) return [m.supW * 0.66, m.supH * 0.5];
  if (e === 2) return [m.supW * 0.5, m.supH * 0.66];
  return [m.supW * 0.34, m.supH * 0.5];
}

function markMatLine(matBuf, m, x0, y0, x1, y1, radCells, mat) {
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = ((x0 + (x1 - x0) * t) / m.supW) * m.cols;
    const cy = ((y0 + (y1 - y0) * t) / m.supH) * m.rows;
    const r0 = Math.max(0, Math.floor(cy - radCells));
    const r1 = Math.min(m.rows - 1, Math.ceil(cy + radCells));
    const c0 = Math.max(0, Math.floor(cx - radCells * 1.4));
    const c1 = Math.min(m.cols - 1, Math.ceil(cx + radCells * 1.4));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        matBuf[r][c] = mat;
      }
    }
  }
}

export function generateMineAsciiGrid(cardDef, rot, peekTag, m = getMineMetrics(isUltraQuality())) {
  const { ctx } = getSupBuffer(m.supW, m.supH);
  const seed = strSeed(cardDef.id);
  const u = m.u;
  const matBuf = Array.from({ length: m.rows }, () => new Uint8Array(m.cols));

  if (cardDef.id === 'FACE_DOWN_GOAL' || (cardDef.isGoal && peekTag === 'HIDDEN')) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, m.supW, m.supH);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6 * u;
    ctx.strokeRect(10 * u, 10 * u, m.supW - 20 * u, m.supH - 20 * u);
    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) matBuf[r][c] = MAT.GOAL_VAULT;
    }
    const grid = sampleGrid(ctx, m, matBuf, seed);
    stampCenteredText(grid, m, Math.round(11 * u), '? VAULT ?', '#38bdf8', MAT.GOAL_VAULT);
    if (peekTag === 'GOLD') stampCenteredText(grid, m, Math.round(15 * u), '[GOLD!]', '#facc15', MAT.GOLD);
    else if (peekTag === 'COAL') stampCenteredText(grid, m, Math.round(15 * u), '[COAL]', '#94a3b8', MAT.COAL);
    return grid;
  }

  const rockGrad = ctx.createLinearGradient(0, 0, m.supW, m.supH);
  rockGrad.addColorStop(0, '#334155');
  rockGrad.addColorStop(0.5, '#1e293b');
  rockGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = rockGrad;
  ctx.fillRect(0, 0, m.supW, m.supH);

  const links = getRotatedMineLinks(cardDef, rot);
  const edges = getRotatedMineEdges(cardDef, rot);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawTunnelStroke = (x0, y0, x1, y1, cx, cy, isBridgeOver = false) => {
    ctx.strokeStyle = isBridgeOver ? '#78350f' : '#451a03';
    ctx.lineWidth = (isBridgeOver ? 28 : 30) * u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (cx !== null) ctx.quadraticCurveTo(cx, cy, x1, y1);
    else ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = isBridgeOver ? '#fbbf24' : '#d97706';
    ctx.lineWidth = (isBridgeOver ? 18 : 20) * u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (cx !== null) ctx.quadraticCurveTo(cx, cy, x1, y1);
    else ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 6 * u;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (cx !== null) ctx.quadraticCurveTo(cx, cy, x1, y1);
    else ctx.lineTo(x1, y1);
    ctx.stroke();
  };

  if (cardDef.special === 'BRIDGE') {
    const [wx, wy] = edgeMid(3, m);
    const [ex, ey] = edgeMid(1, m);
    drawTunnelStroke(wx, wy, ex, ey, null, null, false);
    markMatLine(matBuf, m, wx, wy, ex, ey, 2.0 * u, MAT.TUNNEL);

    const [nx, ny] = edgeMid(0, m);
    const [sx, sy] = edgeMid(2, m);
    drawTunnelStroke(nx, ny, sx, sy, null, null, true);
    markMatLine(matBuf, m, nx, ny, sx, sy, 2.2 * u, MAT.TIMBER);
  } else {
    for (const grp of links) {
      if (grp.length === 1) {
        const [px, py] = edgeMid(grp[0], m);
        const [tx, ty] = edgeStub(grp[0], m);
        drawTunnelStroke(px, py, tx, ty, null, null, false);
        markMatLine(matBuf, m, px, py, tx, ty, 2.0 * u, MAT.TUNNEL);
      } else if (grp.length === 2) {
        const [p0x, p0y] = edgeMid(grp[0], m);
        const [p1x, p1y] = edgeMid(grp[1], m);
        drawTunnelStroke(p0x, p0y, p1x, p1y, m.supW * 0.5, m.supH * 0.5, false);
        markMatLine(matBuf, m, p0x, p0y, m.supW * 0.5, m.supH * 0.5, 2.0 * u, MAT.TUNNEL);
        markMatLine(matBuf, m, m.supW * 0.5, m.supH * 0.5, p1x, p1y, 2.0 * u, MAT.TUNNEL);
      } else {
        for (const e of grp) {
          const [px, py] = edgeMid(e, m);
          drawTunnelStroke(px, py, m.supW * 0.5, m.supH * 0.5, null, null, false);
          markMatLine(matBuf, m, px, py, m.supW * 0.5, m.supH * 0.5, 2.0 * u, MAT.TUNNEL);
        }
      }
    }
  }

  if (cardDef.isDeadEnd) {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(m.supW * 0.5, m.supH * 0.5, 22 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4 * u;
    ctx.beginPath();
    ctx.moveTo(m.supW * 0.5 - 16 * u, m.supH * 0.5 - 16 * u);
    ctx.lineTo(m.supW * 0.5 + 16 * u, m.supH * 0.5 + 16 * u);
    ctx.moveTo(m.supW * 0.5 + 16 * u, m.supH * 0.5 - 16 * u);
    ctx.lineTo(m.supW * 0.5 - 16 * u, m.supH * 0.5 + 16 * u);
    ctx.stroke();
    markMatLine(matBuf, m, m.supW * 0.5 - 14 * u, m.supH * 0.5, m.supW * 0.5 + 14 * u, m.supH * 0.5, 2.5 * u, MAT.CAVEIN);
  }

  if (cardDef.special === 'DOOR_BLUE' || cardDef.special === 'DOOR_GREEN') {
    const isBlue = cardDef.special === 'DOOR_BLUE';
    ctx.fillStyle = isBlue ? '#38bdf8' : '#4ade80';
    ctx.fillRect(m.supW * 0.5 - 16 * u, m.supH * 0.5 - 16 * u, 32 * u, 32 * u);
    markMatLine(
      matBuf, m,
      m.supW * 0.5 - 12 * u, m.supH * 0.5,
      m.supW * 0.5 + 12 * u, m.supH * 0.5,
      2.2 * u, isBlue ? MAT.DOOR_BLUE : MAT.DOOR_GREEN
    );
  }

  if (cardDef.isStart || cardDef.special === 'LADDER') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(m.supW * 0.5 - 14 * u, m.supH * 0.5 - 22 * u, 28 * u, 44 * u);
    markMatLine(matBuf, m, m.supW * 0.5, m.supH * 0.5 - 18 * u, m.supW * 0.5, m.supH * 0.5 + 18 * u, 2.0 * u, MAT.LADDER);
  }

  if (cardDef.hasCrystal) {
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.arc(m.supW * 0.25, m.supH * 0.25, 14 * u, 0, Math.PI * 2);
    ctx.fill();
    markMatLine(matBuf, m, m.supW * 0.25, m.supH * 0.25, m.supW * 0.25, m.supH * 0.25, 2.0 * u, MAT.CRYSTAL);
  }

  if (cardDef.isGoal && cardDef.goalType === 'GOLD') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(m.supW * 0.5, m.supH * 0.5, 28 * u, 0, Math.PI * 2);
    ctx.fill();
    markMatLine(matBuf, m, m.supW * 0.5 - 12 * u, m.supH * 0.5, m.supW * 0.5 + 12 * u, m.supH * 0.5, 3.0 * u, MAT.GOLD);
  } else if (cardDef.isGoal && cardDef.goalType === 'COAL') {
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(m.supW * 0.5, m.supH * 0.5, 24 * u, 0, Math.PI * 2);
    ctx.fill();
    markMatLine(matBuf, m, m.supW * 0.5 - 10 * u, m.supH * 0.5, m.supW * 0.5 + 10 * u, m.supH * 0.5, 2.8 * u, MAT.COAL);
  }

  const grid = sampleGrid(ctx, m, matBuf, seed);

  if (cardDef.isStart) stampCenteredText(grid, m, Math.round(11 * u), '|===|', '#fef08a', MAT.LADDER);
  if (cardDef.special === 'LADDER') stampCenteredText(grid, m, Math.round(4 * u), '[LAD]', '#facc15', MAT.LADDER);
  if (cardDef.special === 'DOOR_BLUE') stampCenteredText(grid, m, Math.round(11 * u), '[BLUE]', '#38bdf8', MAT.DOOR_BLUE);
  if (cardDef.special === 'DOOR_GREEN') stampCenteredText(grid, m, Math.round(11 * u), '[GRN]', '#4ade80', MAT.DOOR_GREEN);
  if (cardDef.hasCrystal) stampCenteredText(grid, m, Math.round(4 * u), '*CRY*', '#f0abfc', MAT.CRYSTAL);
  if (cardDef.isGoal && cardDef.goalType === 'GOLD') stampCenteredText(grid, m, Math.round(11 * u), '$GOLD$', '#fde047', MAT.GOLD);
  if (cardDef.isGoal && cardDef.goalType === 'COAL') stampCenteredText(grid, m, Math.round(11 * u), '[COAL]', '#94a3b8', MAT.COAL);

  void edges;
  return grid;
}

function sampleGrid(ctx, m, matBuf, seed) {
  const imgData = ctx.getImageData(0, 0, m.supW, m.supH).data;
  const grid = Array.from({ length: m.rows }, () => new Array(m.cols));

  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const mat = matBuf[r][c];
      const ramp = RAMPS[mat] || RAMPS[MAT.ROCK];
      let rS = 0; let gS = 0; let bS = 0;
      const x0 = c * 4;
      const y0 = r * 8;
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const i = ((y0 + dy) * m.supW + (x0 + dx)) * 4;
          rS += imgData[i]; gS += imgData[i + 1]; bS += imgData[i + 2];
        }
      }
      const rAvg = Math.min(255, (rS / 32) * 1.15);
      const gAvg = Math.min(255, (gS / 32) * 1.15);
      const bAvg = Math.min(255, (bS / 32) * 1.15);
      const lum = (0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg) / 255;
      const noise = (hash2D(c, r, seed) - 0.5) * 0.16;
      const norm = Math.min(0.99, Math.max(0.05, lum + noise));
      let ch = ramp[Math.floor(norm * ramp.length)];
      let color = `rgb(${rAvg | 0},${gAvg | 0},${bAvg | 0})`;

      if (m.ultra && mat === MAT.CRYSTAL && (c + r) % 2 === 0) {
        ch = '◆';
        color = '#f5d0fe';
      } else if (m.ultra && mat === MAT.TIMBER && r % 4 === 0) {
        ch = '=';
      }

      grid[r][c] = { ch, color, mat };
    }
  }
  return grid;
}

function stampCenteredText(grid, m, row, text, color, mat) {
  const startCol = Math.max(1, Math.floor((m.cols - text.length) / 2));
  const r = Math.min(m.rows - 2, Math.max(1, row));
  for (let i = 0; i < text.length; i++) {
    const c = startCol + i;
    if (c < m.cols - 1) {
      grid[r][c] = { ch: text[i], color, mat };
    }
  }
}
