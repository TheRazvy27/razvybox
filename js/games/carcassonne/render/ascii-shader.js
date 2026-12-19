/**
 * Adaptive 48x24 (1x) / 96x48 (Ultra 2x) Colored ASCII Shader & LRU Tile Cache
 * SDD-08 §1 (REQ-GFX-001..005)
 */

import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { rotateAnchor, rotatePort, PORT_EDGE } from '../data/tile-helpers.js';

export const BASE_CELL_W = 8;
export const BASE_CELL_H = 16;
export const TILE_PX_SIZE = 384; // Fixed world px size (48*8 at 1x, 96*4 at 2x)

const FONT_FAMILY =
  '"SF Mono", "JetBrains Mono", "Cascadia Mono", "Consolas", "Menlo", "DejaVu Sans Mono", "Roboto Mono", monospace';

const MAT = {
  FIELD: 0,
  CITY_WALL: 1,
  CITY_ROOF: 2,
  CITY_SHADOW: 3,
  ROAD: 4,
  ROAD_CURB: 18,
  RIVER: 5,
  MONASTERY: 6,
  ABBEY: 19,
  CATHEDRAL: 7,
  INN: 8,
  VOLCANO: 9,
  PORTAL: 10,
  TOWER: 11,
  SHIELD: 12,
  PRINCESS: 13,
  ARROW: 14,
  GOOD_WINE: 15,
  GOOD_GRAIN: 16,
  GOOD_CLOTH: 17,
  GARDEN: 20,
  CITY_GATE: 21,
};

const RAMPS = {
  [MAT.FIELD]: " .,:;'\"v*",
  [MAT.CITY_ROOF]: '.:-=xXZ08#',
  [MAT.CITY_SHADOW]: ' .:-=xX',
  [MAT.CITY_WALL]: ':|+=H#8@',
  [MAT.CITY_GATE]: '[]H#8@',
  [MAT.ROAD]: '.:-=+*#',
  [MAT.ROAD_CURB]: ' .:-',
  [MAT.RIVER]: ' ._-=~:',
  [MAT.MONASTERY]: '.:+xX#H^',
  [MAT.ABBEY]: '.:=+*H#@^',
  [MAT.CATHEDRAL]: '.:=*X#M^',
  [MAT.INN]: '.:+=xX*',
  [MAT.VOLCANO]: " .'^xX#8@",
  [MAT.PORTAL]: ' .:*oO0@',
  [MAT.TOWER]: ':|=#H8[]',
  [MAT.SHIELD]: '+*#X@',
  [MAT.PRINCESS]: '.*+^@',
  [MAT.ARROW]: '.:=+*#>',
  [MAT.GOOD_WINE]: 'oO0@#W',
  [MAT.GOOD_GRAIN]: '.,:;*G',
  [MAT.GOOD_CLOTH]: '=-~#L',
  [MAT.GARDEN]: ';o+@*',
};

const tileCache = new LRUCanvasCache();
const supBuffers = new Map();

onGfxQualityChange(() => {
  tileCache.clear();
});

export function clearTileCache() {
  tileCache.clear();
}

function getQualityMetrics(ultra) {
  const cols = ultra ? 96 : 48;
  const rows = ultra ? 48 : 24;
  const supW = cols * 4;
  const supH = rows * 8;
  const cellW = TILE_PX_SIZE / cols;
  const cellH = TILE_PX_SIZE / rows;
  return { cols, rows, supW, supH, cellW, cellH, u: cols / 48, ultra };
}

function getSceneBuffer(supW, supH) {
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

function tileSeed(tileId) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < tileId.length; i++) {
    h ^= tileId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Get (or procedurally generate and cache) the 48x24 (1x) or 96x48 (Ultra 2x) ASCII canvas.
 */
export function getCachedTileCanvas(tileDef, rot, glowMode, dpr = 1, abbotEnabled = true) {
  const ultra = isUltraQuality();
  const is4x = typeof localStorage !== 'undefined' && localStorage.getItem('gamebox_gfx_quality') === 'ultra4x';
  const scale = Math.min(2, Math.max(1, dpr));
  const key = `${tileDef.id}_${rot}_${glowMode ? 1 : 0}_${abbotEnabled ? 1 : 0}_${is4x ? '4x' : ultra ? '2x' : '1x'}_${scale}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const m = getQualityMetrics(ultra);
  const grid = generateAsciiGrid(tileDef, rot, abbotEnabled, m);
  const out = rasterizeAsciiGridToCanvas(grid, m.cols, m.rows, m.cellW, m.cellH, glowMode, scale, {
    cssW: TILE_PX_SIZE,
    cssH: TILE_PX_SIZE,
  });

  const ctx = out.getContext('2d');
  ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.fillRect(0, 0, 2 * scale, 2 * scale);
  ctx.fillRect(out.width - 2 * scale, 0, 2 * scale, 2 * scale);
  ctx.fillRect(0, out.height - 2 * scale, 2 * scale, 2 * scale);
  ctx.fillRect(out.width - 2 * scale, out.height - 2 * scale, 2 * scale, 2 * scale);

  tileCache.set(key, out);
  return out;
}

export function generateAsciiGrid(tileDef, rot, abbotEnabled = true, m = getQualityMetrics(isUltraQuality())) {
  const { ctx } = getSceneBuffer(m.supW, m.supH);
  const seed = tileSeed(tileDef.id);
  const S = m.supW;
  const u = m.u;

  const matBuf = Array.from({ length: m.rows }, () => new Uint8Array(m.cols));

  // 1. Base Field background
  const fieldGrad = ctx.createLinearGradient(0, 0, S, S);
  fieldGrad.addColorStop(0, '#2a6f3b');
  fieldGrad.addColorStop(0.5, '#1b4d28');
  fieldGrad.addColorStop(1, '#0e2d17');
  ctx.fillStyle = fieldGrad;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < (m.ultra ? 32 : 22); i++) {
    const px = hash2D(i, 1, seed) * S;
    const py = hash2D(i, 2, seed) * S;
    const rad = (10 + hash2D(i, 3, seed) * 18) * u;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(63, 163, 77, 0.28)' : 'rgba(13, 43, 24, 0.45)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  if (tileDef.isAbbey) {
    ctx.fillStyle = '#292218';
    ctx.fillRect(6 * u, 6 * u, S - 12 * u, S - 12 * u);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8 * u;
    ctx.strokeRect(12 * u, 12 * u, S - 24 * u, S - 24 * u);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3 * u;
    ctx.strokeRect(22 * u, 22 * u, S - 44 * u, S - 44 * u);
    markMatRect(matBuf, m, 2 * u, 1 * u, m.cols - 4 * u, m.rows - 2 * u, MAT.ABBEY);
  }

  const cityFeatures = tileDef.features.filter((f) => f.type === 'CITY');
  const roadFeatures = tileDef.features.filter((f) => f.type === 'ROAD');
  const riverFeatures = tileDef.features.filter((f) => f.type === 'RIVER');
  const monasteryFeatures = tileDef.features.filter((f) => f.type === 'MONASTERY');
  const gardenFeatures = abbotEnabled ? tileDef.features.filter((f) => f.type === 'GARDEN') : [];

  // 2. Rivers
  for (const rf of riverFeatures) {
    const wEdges = getFeatureWorldEdges(rf, rot);
    paintPathFeature(ctx, matBuf, m, wEdges, S, {
      outerColor: '#03254c',
      outerWidth: 42 * u,
      innerColor: '#0096c7',
      innerWidth: 30 * u,
      highlightColor: '#90e0ef',
      highlightWidth: 10 * u,
      mat: MAT.RIVER,
      curbMat: MAT.RIVER,
      isStart: tileDef.isRiverStart,
      isEnd: tileDef.isRiverEnd,
    });
  }

  // 3. Cities
  const roadStubWorldEdges = [];
  for (const rf of roadFeatures) {
    const wEdges = getFeatureWorldEdges(rf, rot);
    if (wEdges.length === 1) roadStubWorldEdges.push(wEdges[0]);
  }
  for (const cf of cityFeatures) {
    const wEdges = getFeatureWorldEdges(cf, rot);
    paintCityFeature(ctx, matBuf, m, wEdges, S, cf, rot, seed, roadStubWorldEdges);
  }

  // 4. Roads
  for (let ri = 0; ri < roadFeatures.length; ri++) {
    const rf = roadFeatures[ri];
    const wEdges = getFeatureWorldEdges(rf, rot);
    const isOverpassSecond = tileDef.visualHint === 'OVERPASS' && ri === 1;
    const isMonasteryRoad = tileDef.visualHint === 'MONASTERY_ROAD' && wEdges.length === 1;
    paintRoadFeature(ctx, matBuf, m, wEdges, S, {
      isOverpassSecond,
      isMonasteryRoad,
      isJunction: tileDef.visualHint === 'JUNCTION',
      hasCity: cityFeatures.length > 0,
    });
  }

  // 5. Monasteries & Gardens
  for (const mf of monasteryFeatures) {
    const [ax, ay] = rotateAnchor(mf.anchor, rot);
    paintMonastery(ctx, matBuf, m, ax * S, ay * S, tileDef.isAbbey);
  }
  for (const gf of gardenFeatures) {
    const [ax, ay] = rotateAnchor(gf.anchor, rot);
    paintGarden(ctx, matBuf, m, ax * S, ay * S, seed);
  }

  // 6. Landmarks & Icons
  if (tileDef.hasVolcano) paintVolcano(ctx, matBuf, m, S * 0.5, S * 0.5);
  if (tileDef.hasPortal) paintPortal(ctx, matBuf, m, S * 0.5, S * 0.5);
  if (tileDef.hasTower) paintTowerFoundation(ctx, matBuf, m, S * 0.5, S * 0.5);

  for (const f of tileDef.features) {
    if (f.type === 'GARDEN' && !abbotEnabled) continue;
    const [ax, ay] = rotateAnchor(f.anchor, rot);
    const px = ax * S;
    const py = ay * S;
    if (f.hasCathedral) paintCathedral(ctx, matBuf, m, px, py);
    if (f.hasShield) paintShield(ctx, matBuf, m, px, py);
    if (f.hasInn) paintInn(ctx, matBuf, m, Math.min(S - 24 * u, px + 24 * u), Math.max(24 * u, py - 18 * u));
    if (f.hasPrincess) paintPrincess(ctx, matBuf, m, px, py);
    if (f.tradeGood) paintTradeGood(ctx, matBuf, m, px, py, f.tradeGood);
    if (f.hasArrow) paintArrow(ctx, matBuf, m, px, py);
  }

  // Stage 2: Sample 4x8 blocks -> colored ASCII grid
  const imgData = ctx.getImageData(0, 0, S, S).data;
  const grid = Array.from({ length: m.rows }, () => new Array(m.cols));

  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const mat = matBuf[r][c];
      const ramp = RAMPS[mat] || RAMPS[MAT.FIELD];

      let rSum = 0; let gSum = 0; let bSum = 0;
      const x0 = c * 4;
      const y0 = r * 8;
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const idx = ((y0 + dy) * S + (x0 + dx)) * 4;
          rSum += imgData[idx];
          gSum += imgData[idx + 1];
          bSum += imgData[idx + 2];
        }
      }
      let rAvg = rSum / 32;
      let gAvg = gSum / 32;
      let bAvg = bSum / 32;

      const lum = 0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg;
      const satBoost = 1.22;
      rAvg = Math.min(255, Math.max(0, lum + (rAvg - lum) * satBoost));
      gAvg = Math.min(255, Math.max(0, lum + (gAvg - lum) * satBoost));
      bAvg = Math.min(255, Math.max(0, lum + (bAvg - lum) * satBoost));

      const noise = (hash2D(c, r, seed) - 0.5) * 0.16;
      const normL = Math.min(0.99, Math.max(0.05, lum / 255 + noise));

      let ch = ramp[Math.floor(normL * ramp.length)];
      let color = `rgb(${rAvg | 0},${gAvg | 0},${bAvg | 0})`;

      if (mat === MAT.FIELD && hash2D(c * 3, r * 5, seed) > 0.968) {
        ch = '*';
        color = '#e9c46a';
      } else if (mat === MAT.ROAD) {
        const midC = m.cols * 0.5;
        const midR = m.rows * 0.5;
        const isCenter = Math.abs(c - midC) < 1.2 || Math.abs(r - midR) < 1.2;
        if (isCenter && (c + r) % 2 === 0) {
          ch = Math.abs(c - midC) < 1.2 && (r < m.rows * 0.33 || r > m.rows * 0.66) ? '|' : '=';
          color = '#ffffff';
        } else if (m.ultra && hash2D(c * 7, r * 11, seed) > 0.85) {
          ch = 'o';
          color = '#e2e8f0';
        } else {
          color = normL > 0.6 ? '#f1f5f9' : '#cbd5e1';
        }
      } else if (mat === MAT.ROAD_CURB) {
        ch = ':';
        color = '#334155';
      } else if (m.ultra && mat === MAT.CITY_WALL && (c + r) % 3 === 0) {
        ch = 'H';
      } else if (m.ultra && mat === MAT.RIVER && (c + r) % 5 === 0) {
        ch = '~';
        color = '#bae6fd';
      }

      grid[r][c] = { ch, color, mat };
    }
  }

  stampFeatureLegendGlyphs(grid, m, tileDef, rot, abbotEnabled);
  return grid;
}

function getFeatureWorldEdges(feature, rot) {
  const edgeSet = new Set();
  for (const lp of feature.ports) {
    const wp = rotatePort(lp, rot);
    edgeSet.add(PORT_EDGE[wp]);
  }
  return Array.from(edgeSet).sort((a, b) => a - b);
}

function edgeMidpoint(edgeIdx, S) {
  if (edgeIdx === 0) return [S * 0.5, 0];
  if (edgeIdx === 1) return [S, S * 0.5];
  if (edgeIdx === 2) return [S * 0.5, S];
  return [0, S * 0.5];
}

function edgeInwardPoint(edgeIdx, S, dist) {
  if (edgeIdx === 0) return [S * 0.5, dist];
  if (edgeIdx === 1) return [S - dist, S * 0.5];
  if (edgeIdx === 2) return [S * 0.5, S - dist];
  return [dist, S * 0.5];
}

function markMatCircle(matBuf, m, cx, cy, radCells, mat) {
  const r0 = Math.max(0, Math.floor(cy - radCells));
  const r1 = Math.min(m.rows - 1, Math.ceil(cy + radCells));
  const c0 = Math.max(0, Math.floor(cx - radCells * 2));
  const c1 = Math.min(m.cols - 1, Math.ceil(cx + radCells * 2));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const dx = (c - cx) / 2;
      const dy = r - cy;
      if (dx * dx + dy * dy <= radCells * radCells) {
        matBuf[r][c] = mat;
      }
    }
  }
}

function markMatRect(matBuf, m, c0, r0, w, h, mat) {
  const cStart = Math.max(0, Math.round(c0));
  const rStart = Math.max(0, Math.round(r0));
  const cEnd = Math.min(m.cols, Math.round(c0 + w));
  const rEnd = Math.min(m.rows, Math.round(r0 + h));
  for (let r = rStart; r < rEnd; r++) {
    for (let c = cStart; c < cEnd; c++) {
      matBuf[r][c] = mat;
    }
  }
}

function markMatLine(matBuf, m, x0, y0, x1, y1, S, widthPx, mat) {
  const steps = 36;
  const radCells = Math.max(0.8, (widthPx / S) * m.rows * 0.52);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    markMatCircle(matBuf, m, (x / S) * m.cols, (y / S) * m.rows, radCells, mat);
  }
}

function markMatQuad(matBuf, m, x0, y0, cx, cy, x1, y1, S, widthPx, mat) {
  const steps = 36;
  const radCells = Math.max(0.8, (widthPx / S) * m.rows * 0.52);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    markMatCircle(matBuf, m, (x / S) * m.cols, (y / S) * m.rows, radCells, mat);
  }
}

function paintPathFeature(ctx, matBuf, m, wEdges, S, opts) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawPass = (color, width, markMat) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (wEdges.length === 2) {
      const [p0x, p0y] = edgeMidpoint(wEdges[0], S);
      const [p1x, p1y] = edgeMidpoint(wEdges[1], S);
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(S * 0.5, S * 0.5, p1x, p1y);
      ctx.stroke();
      if (markMat !== null) markMatQuad(matBuf, m, p0x, p0y, S * 0.5, S * 0.5, p1x, p1y, S, width, markMat);
    } else if (wEdges.length === 1) {
      const [p0x, p0y] = edgeMidpoint(wEdges[0], S);
      const [tx, ty] = edgeInwardPoint(wEdges[0], S, S * 0.36);
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      if (markMat !== null) markMatLine(matBuf, m, p0x, p0y, tx, ty, S, width, markMat);
    }
  };

  drawPass(opts.outerColor, opts.outerWidth, opts.curbMat);
  drawPass(opts.innerColor, opts.innerWidth, opts.mat);
  drawPass(opts.highlightColor, opts.highlightWidth, null);

  if (opts.isStart || opts.isEnd) {
    ctx.fillStyle = '#0077b6';
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, (opts.isEnd ? 36 : 22) * m.u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#90e0ef';
    ctx.beginPath();
    ctx.arc(S * 0.46, S * 0.46, (opts.isEnd ? 20 : 12) * m.u, 0, Math.PI * 2);
    ctx.fill();
    markMatCircle(matBuf, m, m.cols * 0.5, m.rows * 0.5, (opts.isEnd ? 4.5 : 2.8) * m.u, MAT.RIVER);
  }
}

function paintRoadFeature(ctx, matBuf, m, wEdges, S, opts) {
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const u = m.u;

  if (wEdges.length === 2) {
    const [p0x, p0y] = edgeMidpoint(wEdges[0], S);
    const [p1x, p1y] = edgeMidpoint(wEdges[1], S);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = (opts.isOverpassSecond ? 24 : 26) * u;
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(S * 0.5, S * 0.5, p1x, p1y);
    ctx.stroke();
    markMatQuad(matBuf, m, p0x, p0y, S * 0.5, S * 0.5, p1x, p1y, S, 24 * u, MAT.ROAD_CURB);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 16 * u;
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(S * 0.5, S * 0.5, p1x, p1y);
    ctx.stroke();
    markMatQuad(matBuf, m, p0x, p0y, S * 0.5, S * 0.5, p1x, p1y, S, 16 * u, MAT.ROAD);
  } else if (wEdges.length === 1) {
    const e = wEdges[0];
    const stubDist = opts.isMonasteryRoad ? S * 0.44 : opts.hasCity ? S * 0.34 : S * 0.42;
    const [p0x, p0y] = edgeMidpoint(e, S);
    const [tx, ty] = edgeInwardPoint(e, S, stubDist);

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 26 * u;
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 16 * u;
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    if (e === 0) {
      const endR = Math.max(6 * u, Math.round((stubDist / S) * m.rows));
      markMatRect(matBuf, m, 21 * u, 0, 6 * u, endR + 1 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 22 * u, 0, 4 * u, endR, MAT.ROAD);
      if (opts.hasCity) paintCityGate(ctx, matBuf, m, 24 * u, endR, true);
    } else if (e === 2) {
      const startR = Math.min(m.rows - 6 * u, m.rows - Math.round((stubDist / S) * m.rows));
      markMatRect(matBuf, m, 21 * u, startR - 1 * u, 6 * u, m.rows - startR + 1 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 22 * u, startR, 4 * u, m.rows - startR, MAT.ROAD);
      if (opts.hasCity) paintCityGate(ctx, matBuf, m, 24 * u, startR - 1 * u, true);
    } else if (e === 1) {
      const startC = Math.min(m.cols - 12 * u, m.cols - Math.round((stubDist / S) * m.cols));
      markMatRect(matBuf, m, startC - 1 * u, 10 * u, m.cols - startC + 1 * u, 4 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, startC, 11 * u, m.cols - startC, 2 * u, MAT.ROAD);
      if (opts.hasCity) paintCityGate(ctx, matBuf, m, startC - 1 * u, 12 * u, false);
    } else {
      const endC = Math.max(12 * u, Math.round((stubDist / S) * m.cols));
      markMatRect(matBuf, m, 0, 10 * u, endC + 1 * u, 4 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 0, 11 * u, endC, 2 * u, MAT.ROAD);
      if (opts.hasCity) paintCityGate(ctx, matBuf, m, endC, 12 * u, false);
    }
  }

  if (wEdges.length === 2 && (wEdges[1] - wEdges[0] + 4) % 4 === 2) {
    if (wEdges[0] === 0 || wEdges[0] === 2) {
      markMatRect(matBuf, m, 21 * u, 0, 1 * u, m.rows, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 26 * u, 0, 1 * u, m.rows, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 22 * u, 0, 4 * u, m.rows, MAT.ROAD);
    } else {
      markMatRect(matBuf, m, 0, 10 * u, m.cols, 1 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 0, 13 * u, m.cols, 1 * u, MAT.ROAD_CURB);
      markMatRect(matBuf, m, 0, 11 * u, m.cols, 2 * u, MAT.ROAD);
    }
  }
}

function paintCityGate(ctx, matBuf, m, col, row, horizontal) {
  ctx.fillStyle = '#e2e8f0';
  const u = m.u;
  if (horizontal) {
    markMatRect(matBuf, m, col - 4 * u, row - 1 * u, 8 * u, 2 * u, MAT.CITY_GATE);
    ctx.fillRect((col - 4 * u) * 4, (row - 1 * u) * 8, 32 * u, 16 * u);
  } else {
    markMatRect(matBuf, m, col - 1 * u, row - 2 * u, 2 * u, 4 * u, MAT.CITY_GATE);
    ctx.fillRect((col - 1 * u) * 4, (row - 2 * u) * 8, 8 * u, 32 * u);
  }
}

function paintCityFeature(ctx, matBuf, m, wEdges, S, cf, rot, seed, roadStubEdges = []) {
  const u = m.u;
  ctx.save();
  ctx.beginPath();

  if (wEdges.length === 4 || wEdges.length === 3) {
    ctx.rect(0, 0, S, S);
  } else if (wEdges.length === 2) {
    const diff = (wEdges[1] - wEdges[0] + 4) % 4;
    if (diff === 2) {
      if (wEdges[0] === 0) {
        ctx.moveTo(0, 0); ctx.lineTo(S, 0);
        ctx.quadraticCurveTo(S * 0.70, S * 0.5, S, S);
        ctx.lineTo(0, S);
        ctx.quadraticCurveTo(S * 0.30, S * 0.5, 0, 0);
      } else {
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(S * 0.5, S * 0.30, S, 0);
        ctx.lineTo(S, S);
        ctx.quadraticCurveTo(S * 0.5, S * 0.70, 0, S);
      }
    } else {
      const eA = wEdges[0];
      const eB = wEdges[1];
      const corners = [[0, 0], [S, 0], [S, S], [0, S]];
      let shared = 0;
      if ((eA === 0 && eB === 1) || (eA === 1 && eB === 0)) shared = 1;
      else if ((eA === 1 && eB === 2) || (eA === 2 && eB === 1)) shared = 2;
      else if ((eA === 2 && eB === 3) || (eA === 3 && eB === 2)) shared = 3;
      const cPrev = corners[(shared + 3) % 4];
      const cCurr = corners[shared];
      const cNext = corners[(shared + 1) % 4];
      ctx.moveTo(cPrev[0], cPrev[1]);
      ctx.lineTo(cCurr[0], cCurr[1]);
      ctx.lineTo(cNext[0], cNext[1]);
      ctx.quadraticCurveTo(S * 0.5, S * 0.5, cPrev[0], cPrev[1]);
    }
  } else if (wEdges.length === 1) {
    const e = wEdges[0];
    if (e === 0) {
      ctx.moveTo(0, 0); ctx.lineTo(S, 0); ctx.quadraticCurveTo(S * 0.5, S * 0.62, 0, 0);
    } else if (e === 1) {
      ctx.moveTo(S, 0); ctx.lineTo(S, S); ctx.quadraticCurveTo(S * 0.38, S * 0.5, S, 0);
    } else if (e === 2) {
      ctx.moveTo(S, S); ctx.lineTo(0, S); ctx.quadraticCurveTo(S * 0.5, S * 0.38, S, S);
    } else {
      ctx.moveTo(0, S); ctx.lineTo(0, 0); ctx.quadraticCurveTo(S * 0.62, S * 0.5, 0, S);
    }
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#f4a261');
  grad.addColorStop(0.5, '#d96b27');
  grad.addColorStop(1, '#7a2518');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.clip();
  const roofCount = m.ultra ? 26 : 16;
  for (let i = 0; i < roofCount; i++) {
    const rx = hash2D(i, 11, seed) * (S - 24 * u);
    const ry = hash2D(i, 12, seed) * (S - 24 * u);
    const rw = (14 + hash2D(i, 13, seed) * 18) * u;
    const rh = (12 + hash2D(i, 14, seed) * 14) * u;
    ctx.fillStyle = i % 3 === 0 ? '#ffe39f' : i % 2 === 0 ? '#e76f51' : '#9b2c2c';
    ctx.fillRect(rx, ry, rw, rh);
    if (m.ultra) {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(rx + 2 * u, ry + 2 * u, rw - 4 * u, 2 * u);
    }
    ctx.fillStyle = '#4a1510';
    ctx.fillRect(rx + 2 * u, ry + rh - 3 * u, rw - 2 * u, 3 * u);
  }
  ctx.restore();

  if (wEdges.length < 4) {
    ctx.strokeStyle = '#d8e2dc';
    ctx.lineWidth = 8 * u;
    ctx.stroke();
  }

  if (wEdges.length === 3) {
    const openEdge = [0, 1, 2, 3].find((e) => !wEdges.includes(e));
    const hasStub = roadStubEdges.includes(openEdge);
    const depth = hasStub ? 0.66 : 0.44;
    ctx.fillStyle = '#1b4d28';
    ctx.strokeStyle = '#d8e2dc';
    ctx.lineWidth = 7 * u;
    ctx.beginPath();
    if (openEdge === 0) {
      ctx.moveTo(0, 0); ctx.lineTo(S, 0); ctx.quadraticCurveTo(S * 0.5, S * depth, 0, 0);
    } else if (openEdge === 1) {
      ctx.moveTo(S, 0); ctx.lineTo(S, S); ctx.quadraticCurveTo(S * (1 - depth), S * 0.5, S, 0);
    } else if (openEdge === 2) {
      ctx.moveTo(S, S); ctx.lineTo(0, S); ctx.quadraticCurveTo(S * 0.5, S * (1 - depth), S, S);
    } else {
      ctx.moveTo(0, S); ctx.lineTo(0, 0); ctx.quadraticCurveTo(S * depth, S * 0.5, 0, S);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const pullBackDepth = roadStubEdges.length > 0 ? 0.34 : 0.22;
  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const nx = (c + 0.5) / m.cols;
      const ny = (r + 0.5) / m.rows;
      if (isPointInCity(nx, ny, wEdges, pullBackDepth, roadStubEdges)) {
        const isEdgeWall = isPointNearCityWall(nx, ny, wEdges, pullBackDepth, roadStubEdges);
        matBuf[r][c] = isEdgeWall ? MAT.CITY_WALL : MAT.CITY_ROOF;
      }
    }
  }
  void cf;
  void rot;
}

function isPointInCity(nx, ny, wEdges, pullBackDepth = 0.22, roadStubEdges = []) {
  if (wEdges.length === 4) return true;
  if (wEdges.length === 3) {
    const openEdge = [0, 1, 2, 3].find((e) => !wEdges.includes(e));
    const hasStub = roadStubEdges.includes(openEdge);
    const d = hasStub ? 0.36 : 0.24;
    if (openEdge === 0) return ny > d * Math.sin(nx * Math.PI);
    if (openEdge === 1) return nx < 1 - d * Math.sin(ny * Math.PI);
    if (openEdge === 2) return ny < 1 - d * Math.sin(nx * Math.PI);
    return nx > d * Math.sin(ny * Math.PI);
  }
  if (wEdges.length === 2) {
    const diff = (wEdges[1] - wEdges[0] + 4) % 4;
    if (diff === 2) {
      if (wEdges[0] === 0) return nx < (1 - pullBackDepth - 0.45) || nx > (pullBackDepth + 0.45) || (ny < 0.2 || ny > 0.8);
      return ny < (1 - pullBackDepth - 0.45) || ny > (pullBackDepth + 0.45) || (nx < 0.2 || nx > 0.8);
    }
    const eA = wEdges[0];
    const eB = wEdges[1];
    if ((eA === 0 && eB === 3) || (eA === 3 && eB === 0)) return nx + ny < 0.92;
    if ((eA === 0 && eB === 1) || (eA === 1 && eB === 0)) return (1 - nx) + ny < 0.92;
    if ((eA === 1 && eB === 2) || (eA === 2 && eB === 1)) return (1 - nx) + (1 - ny) < 0.92;
    return nx + (1 - ny) < 0.92;
  }
  if (wEdges.length === 1) {
    const e = wEdges[0];
    if (e === 0) return ny < 0.34 * Math.sin(nx * Math.PI);
    if (e === 1) return nx > 1 - 0.34 * Math.sin(ny * Math.PI);
    if (e === 2) return ny > 1 - 0.34 * Math.sin(nx * Math.PI);
    return nx < 0.34 * Math.sin(ny * Math.PI);
  }
  return false;
}

function isPointNearCityWall(nx, ny, wEdges, pullBackDepth, roadStubEdges) {
  if (wEdges.length === 4) return false;
  const eps = 0.045;
  return (
    !isPointInCity(nx + eps, ny, wEdges, pullBackDepth, roadStubEdges) ||
    !isPointInCity(nx - eps, ny, wEdges, pullBackDepth, roadStubEdges) ||
    !isPointInCity(nx, ny + eps, wEdges, pullBackDepth, roadStubEdges) ||
    !isPointInCity(nx, ny - eps, wEdges, pullBackDepth, roadStubEdges)
  );
}

function paintMonastery(ctx, matBuf, m, px, py, isAbbey) {
  const u = m.u;
  if (isAbbey) {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py - 8 * u, 36 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(px - 32 * u, py - 6 * u, 64 * u, 34 * u);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px - 22 * u, py + 4 * u, 44 * u, 24 * u);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px - 4 * u, py - 38 * u, 8 * u, 24 * u);
    ctx.fillRect(px - 10 * u, py - 30 * u, 20 * u, 6 * u);
    markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 4.5 * u, MAT.ABBEY);
    return;
  }

  ctx.fillStyle = '#7f4f24';
  ctx.fillRect(px - 28 * u, py - 16 * u, 56 * u, 38 * u);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(px, py - 34 * u);
  ctx.lineTo(px + 30 * u, py - 8 * u);
  ctx.lineTo(px - 30 * u, py - 8 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d4a373';
  ctx.fillRect(px - 20 * u, py - 8 * u, 40 * u, 28 * u);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(px - 3 * u, py - 28 * u, 6 * u, 18 * u);
  ctx.fillRect(px - 9 * u, py - 22 * u, 18 * u, 4 * u);
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 3.6 * u, MAT.MONASTERY);
}

function paintGarden(ctx, matBuf, m, px, py, seed) {
  const u = m.u;
  ctx.fillStyle = '#15803d';
  ctx.fillRect(px - 26 * u, py - 20 * u, 52 * u, 40 * u);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 4 * u;
  ctx.strokeRect(px - 24 * u, py - 18 * u, 48 * u, 36 * u);

  const colors = ['#f472b6', '#fb7185', '#fde047', '#f9a8d4', '#4ade80'];
  for (let i = 0; i < 10; i++) {
    const bx = px - 18 * u + hash2D(i, 41, seed) * 36 * u;
    const by = py - 12 * u + hash2D(i, 42, seed) * 24 * u;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(bx, by, 4.5 * u, 0, Math.PI * 2);
    ctx.fill();
  }

  const gc = Math.round((px / m.supW) * m.cols);
  const gr = Math.round((py / m.supH) * m.rows);
  markMatRect(matBuf, m, gc - 6 * u, gr - 3 * u, 12 * u, 6 * u, MAT.GARDEN);
}

function paintCathedral(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#a21caf';
  ctx.fillRect(px - 26 * u, py - 18 * u, 52 * u, 36 * u);
  ctx.fillStyle = '#e879f9';
  ctx.beginPath();
  ctx.moveTo(px - 16 * u, py - 36 * u); ctx.lineTo(px - 3 * u, py - 12 * u); ctx.lineTo(px - 29 * u, py - 12 * u);
  ctx.moveTo(px + 16 * u, py - 36 * u); ctx.lineTo(px + 29 * u, py - 12 * u); ctx.lineTo(px + 3 * u, py - 12 * u);
  ctx.fill();
  ctx.fillStyle = '#fae8ff';
  ctx.beginPath();
  ctx.arc(px, py + 3 * u, 9 * u, 0, Math.PI * 2);
  ctx.fill();
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 3.2 * u, MAT.CATHEDRAL);
}

function paintShield(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(px, py, 15 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#93c5fd';
  ctx.fillRect(px - 3 * u, py - 10 * u, 6 * u, 20 * u);
  ctx.fillRect(px - 10 * u, py - 3 * u, 20 * u, 6 * u);
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 1.8 * u, MAT.SHIELD);
}

function paintInn(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#0077b6';
  ctx.beginPath();
  ctx.arc(px + 8 * u, py + 10 * u, 12 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(px - 12 * u, py - 10 * u, 20 * u, 18 * u);
  ctx.fillStyle = '#ffedd5';
  ctx.fillRect(px - 6 * u, py - 5 * u, 8 * u, 8 * u);
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 2.2 * u, MAT.INN);
}

function paintVolcano(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.moveTo(px, py - 34 * u);
  ctx.lineTo(px + 36 * u, py + 26 * u);
  ctx.lineTo(px - 36 * u, py + 26 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(px, py - 16 * u, 13 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(px, py - 18 * u, 7 * u, 0, Math.PI * 2);
  ctx.fill();
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 3.8 * u, MAT.VOLCANO);
}

function paintPortal(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 6 * u;
  ctx.beginPath();
  ctx.arc(px, py, 24 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  ctx.arc(px, py, 13 * u, 0, Math.PI * 2);
  ctx.stroke();
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 3.0 * u, MAT.PORTAL);
}

function paintPrincess(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.arc(px, py, 14 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.fillRect(px - 8 * u, py - 5 * u, 16 * u, 8 * u);
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 1.8 * u, MAT.PRINCESS);
}

function paintTowerFoundation(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#334155';
  ctx.fillRect(px - 22 * u, py - 22 * u, 44 * u, 44 * u);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 5 * u;
  ctx.strokeRect(px - 18 * u, py - 18 * u, 36 * u, 36 * u);
  markMatRect(matBuf, m, Math.round((px / m.supW) * m.cols) - 3 * u, Math.round((py / m.supH) * m.rows) - 2 * u, 6 * u, 4 * u, MAT.TOWER);
}

function paintTradeGood(ctx, matBuf, m, px, py, good) {
  const u = m.u;
  const color = good === 'WINE' ? '#c026d3' : good === 'GRAIN' ? '#eab308' : '#14b8a6';
  const mat = good === 'WINE' ? MAT.GOOD_WINE : good === 'GRAIN' ? MAT.GOOD_GRAIN : MAT.GOOD_CLOTH;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px, py, 15 * u, 0, Math.PI * 2);
  ctx.fill();
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 2.0 * u, mat);
}

function paintArrow(ctx, matBuf, m, px, py) {
  const u = m.u;
  ctx.fillStyle = '#3b82f6';
  ctx.beginPath();
  ctx.arc(px, py, 12 * u, 0, Math.PI * 2);
  ctx.fill();
  markMatCircle(matBuf, m, (px / m.supW) * m.cols, (py / m.supH) * m.rows, 1.8 * u, MAT.ARROW);
}

function stampFeatureLegendGlyphs(grid, m, tileDef, rot, abbotEnabled) {
  const u = m.u;
  for (const f of tileDef.features) {
    if (f.type === 'GARDEN' && !abbotEnabled) continue;
    const [ax, ay] = rotateAnchor(f.anchor, rot);
    const col = Math.min(m.cols - 2, Math.max(1, Math.round(ax * (m.cols - 1))));
    const row = Math.min(m.rows - 2, Math.max(1, Math.round(ay * (m.rows - 1))));

    if (f.type === 'GARDEN') grid[row][col] = { ch: '@', color: '#f472b6', mat: MAT.GARDEN };
    if (f.tradeGood) {
      const ch = f.tradeGood === 'WINE' ? 'W' : f.tradeGood === 'GRAIN' ? 'G' : 'L';
      const color = f.tradeGood === 'WINE' ? '#f0abfc' : f.tradeGood === 'GRAIN' ? '#fde047' : '#5eead4';
      grid[row][col] = { ch, color, mat: MAT.GOOD_WINE };
    }
    if (f.hasShield) grid[row][col] = { ch: '*', color: '#93c5fd', mat: MAT.SHIELD };
    if (f.hasCathedral) grid[row][col] = { ch: 'C', color: '#fae8ff', mat: MAT.CATHEDRAL };
    if (f.hasInn) {
      const ic = Math.min(m.cols - 2, Math.round(col + 4 * u));
      const ir = Math.max(1, Math.round(row - 2 * u));
      grid[ir][ic] = { ch: 'I', color: '#fb923c', mat: MAT.INN };
    }
    if (f.hasPrincess) grid[row][col] = { ch: 'P', color: '#f472b6', mat: MAT.PRINCESS };
    if (f.hasArrow) {
      const arrows = ['▲', '»', '▼', '«'];
      const ac = Math.min(m.cols - 2, Math.round(col + 3 * u));
      grid[row][ac] = { ch: arrows[rot % 4], color: '#60a5fa', mat: MAT.ARROW };
    }
  }
  if (tileDef.hasVolcano) grid[Math.round(12 * u)][Math.round(24 * u)] = { ch: 'V', color: '#fde047', mat: MAT.VOLCANO };
  if (tileDef.hasDragon) grid[Math.round(2 * u)][Math.round(43 * u)] = { ch: 'D', color: '#ef4444', mat: MAT.VOLCANO };
  if (tileDef.hasPortal) grid[Math.round(12 * u)][Math.round(24 * u)] = { ch: 'O', color: '#a78bfa', mat: MAT.PORTAL };
  if (tileDef.hasTower) grid[Math.round(12 * u)][Math.round(24 * u)] = { ch: 'T', color: '#cbd5e1', mat: MAT.TOWER };
}

export const FIGURE_SPRITES = {
  MEEPLE: [' o ', '/|\\', '/ \\'],
  ABBOT: [' /^\\ ', '/(A)\\', ' | | '],
  BIG_MEEPLE: [' (O) ', '/[#]\\', '/ | \\'],
  BUILDER: ['_[o]_', '/|B|\\', ' / \\ '],
  PIG: [' ,__, ', '(o..o)', ' "\'\'" '],
  MAYOR: [' \\^/ ', ' (Y) ', ' /|\\ '],
  WAGON: ['.===.', '| W |', 'O---O'],
  BARN: [' /^\\ ', '/[b]\\', '|___|'],
  DRAGON: ['/\\_/\\', '<@V@>', '\\~^~/'],
  FAIRY: ['\\*/', '-✦-', '/*\\'],
};

export function drawAsciiSprite(ctx, lines, cx, cy, color, glowMode = false) {
  const rows = lines.length;
  const cols = lines[0].length;
  const w = (cols + 1.5) * BASE_CELL_W;
  const h = (rows + 0.6) * BASE_CELL_H;

  ctx.save();
  ctx.fillStyle = 'rgba(4, 6, 10, 0.92)';
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);

  ctx.font = `bold 13px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (glowMode) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
  }

  for (let r = 0; r < rows; r++) {
    const py = cy + (r - (rows - 1) / 2) * (BASE_CELL_H - 1);
    ctx.fillText(lines[r], cx, py);
  }
  ctx.restore();
}

export function drawTowerBadge(ctx, cx, cy, height, capped, capColor, glowMode) {
  const lines = ['+---+', `|T:${height}|`, '|===|', '+---+'];
  drawAsciiSprite(ctx, lines, cx, cy, '#cbd5e1', glowMode);
  if (capped && capColor) {
    drawAsciiSprite(ctx, FIGURE_SPRITES.MEEPLE, cx, cy - 34, capColor, glowMode);
  }
}
