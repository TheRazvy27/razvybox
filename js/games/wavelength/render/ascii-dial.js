import {
  isUltraQuality,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';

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

export function renderWavelengthDialCanvas({
  guessNeedle = 50,
  targetCenter = null,
  showTarget = false,
  leftLabel = 'LEFT',
  rightLabel = 'RIGHT',
  glow = true,
  frame = 0,
} = {}) {
  const ultra = isUltraQuality();
  const cols = ultra ? 80 : 40;
  const rows = ultra ? 36 : 18;
  const g = makeGrid(cols, rows);

  const cx = (cols - 1) / 2;
  const cy = rows - (ultra ? 6 : 4);
  const outerR = ultra ? 28 : 13.5;
  const innerR = ultra ? 12 : 5.5;
  const aspectY = 1.95; // Terminal character height-to-width compensation

  for (let y = 1; y < cy + 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const dx = x - cx;
      const dy = (cy - y) * aspectY;
      const r = Math.hypot(dx, dy);
      if (dy < -0.5 || r > outerR + 1.2 || r < innerR * 0.45) continue;

      const angle = Math.atan2(dy, dx); // 0 = right (100), PI = left (0)
      const pct = Math.max(0, Math.min(100, (1 - angle / Math.PI) * 100));

      // Outer arc bezel
      if (r >= outerR - 0.9 && r <= outerR + 0.9) {
        const isTick = Math.round(pct) % 10 === 0;
        g[y][x] = {
          ch: isTick ? '+' : '-',
          color: isTick ? '#a78bfa' : '#38bdf8',
        };
        continue;
      }

      // Inner hub
      if (r <= innerR) {
        if (r >= innerR - 1.1) {
          g[y][x] = { ch: '=', color: '#38bdf8' };
        }
        continue;
      }

      // Wedge interior
      if (showTarget && targetCenter !== null) {
        const diff = Math.abs(pct - targetCenter);
        if (diff <= 3) {
          g[y][x] = { ch: '#', color: '#fef08a' };
        } else if (diff <= 9) {
          g[y][x] = { ch: '*', color: '#fb923c' };
        } else if (diff <= 15) {
          g[y][x] = { ch: '+', color: '#facc15' };
        } else {
          g[y][x] = { ch: '.', color: '#1e293b' };
        }
      } else {
        // Shutter scanline animation
        const scan = (y + frame) % 3 === 0;
        g[y][x] = {
          ch: scan ? '~' : ':',
          color: scan ? '#312e81' : '#1e293b',
        };
      }
    }
  }

  // Draw Radar Needle at guessNeedle
  const needleAngle = (1 - guessNeedle / 100) * Math.PI;
  const steps = ultra ? 48 : 24;
  for (let i = 1; i <= steps; i++) {
    const rad = innerR * 0.4 + ((outerR - innerR * 0.4) * i) / steps;
    const nx = Math.round(cx + Math.cos(needleAngle) * rad);
    const ny = Math.round(cy - (Math.sin(needleAngle) * rad) / aspectY);
    if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
      g[ny][nx] = { ch: i === steps ? '◆' : 'O', color: '#38bdf8' };
    }
  }

  // Center readout & Spectrum Labels
  const dialStr = `[ ${String(guessNeedle).padStart(3, ' ')} ]`;
  putText(g, Math.floor(cx - dialStr.length / 2), cy, dialStr, '#f8fafc');
  putText(g, 2, rows - 2, `◀ ${leftLabel.slice(0, Math.floor(cols / 2) - 4)}`, '#38bdf8');
  const rTxt = `${rightLabel.slice(0, Math.floor(cols / 2) - 4)} ▶`;
  putText(g, cols - rTxt.length - 2, rows - 2, rTxt, '#e879f9');

  if (showTarget && targetCenter !== null) {
    const tStr = `TARGET: ${targetCenter}`;
    putText(g, Math.floor(cx - tStr.length / 2), 1, tStr, '#facc15');
  }

  const cellW = ultra ? 5 : 10;
  const cellH = ultra ? 9 : 18;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return rasterizeAsciiGridToCanvas(g, cols, rows, cellW, cellH, glow, dpr, { cssW: 420, cssH: 252 });
}

export function dialCoordsToPercent(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height * 0.82;
  const dx = clientX - cx;
  const dy = Math.max(0.001, cy - clientY);
  const angle = Math.atan2(dy, dx);
  const pct = (1 - angle / Math.PI) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}
