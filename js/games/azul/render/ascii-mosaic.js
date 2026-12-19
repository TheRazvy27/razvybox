import {
  drawCardFrame,
  drawOverlayBadge,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { AZUL_TILE_META } from '../engine/rules.js';

const mosaicCache = new LRUCanvasCache();
onGfxQualityChange(() => mosaicCache.clear());

export function clearAzulMosaicCache() {
  mosaicCache.clear();
}

export function getCachedAzulTileCanvas(color, opts = {}) {
  const tier = getQualityTier();
  const guide = !!opts.guide;
  const glow = opts.glow ?? true;
  const key = `AZ2:${color}:${guide ? 'G' : 'F'}:t${tier}:${glow ? '1' : '0'}`;
  let out = mosaicCache.get(key);
  if (out) return out;

  const meta = AZUL_TILE_META[color] || { color: '#94a3b8', name: color };
  const mainCol = guide ? '#334155' : meta.color;

  out = rasterizeSceneToAsciiCanvas({
    cssW: 48,
    cssH: 48,
    baseCols: 10,
    baseRows: 8,
    glowMode: glow && !guide,
    drawScene: (sctx, sw, sh, t) => {
      const cx = sw * 0.5;
      const cy = sh * 0.5;
      sctx.fillStyle = guide ? '#0b1120' : '#04060a';
      sctx.fillRect(0, 0, sw, sh);

      if (color === 'FIRST') {
        sctx.fillStyle = '#38bdf8';
        sctx.fillRect(sw * 0.12, sh * 0.12, sw * 0.76, sh * 0.76);
        return;
      }

      // Distinct stained-glass mosaic pattern per color
      sctx.fillStyle = mainCol;
      sctx.strokeStyle = guide ? '#475569' : '#f8fafc';
      sctx.lineWidth = Math.max(1.5, sw * 0.06);

      if (color === 'BLUE') {
        // Cobalt sunburst star
        sctx.beginPath();
        sctx.arc(cx, cy, sw * 0.36, 0, Math.PI * 2);
        sctx.fill();
        const rays = t >= 2 ? 8 : 4;
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2;
          sctx.beginPath();
          sctx.moveTo(cx, cy);
          sctx.lineTo(cx + Math.cos(a) * sw * 0.42, cy + Math.sin(a) * sh * 0.42);
          sctx.stroke();
        }
      } else if (color === 'YELLOW') {
        // Golden nested diamonds
        sctx.beginPath();
        sctx.moveTo(cx, sh * 0.12);
        sctx.lineTo(sw * 0.88, cy);
        sctx.lineTo(cx, sh * 0.88);
        sctx.lineTo(sw * 0.12, cy);
        sctx.closePath();
        sctx.fill();
        sctx.stroke();
      } else if (color === 'RED') {
        // Crimson floral cross
        sctx.fillRect(sw * 0.34, sh * 0.14, sw * 0.32, sh * 0.72);
        sctx.fillRect(sw * 0.14, sh * 0.34, sw * 0.72, sh * 0.32);
        sctx.fillStyle = guide ? '#475569' : '#fef08a';
        sctx.beginPath();
        sctx.arc(cx, cy, sw * 0.14, 0, Math.PI * 2);
        sctx.fill();
      } else if (color === 'BLACK') {
        // Obsidian/violet diagonal lattice
        sctx.fillStyle = guide ? '#334155' : '#6366f1';
        sctx.fillRect(sw * 0.15, sh * 0.15, sw * 0.7, sh * 0.7);
        sctx.strokeStyle = guide ? '#475569' : '#e2e8f0';
        sctx.beginPath();
        sctx.moveTo(sw * 0.18, sh * 0.18);
        sctx.lineTo(sw * 0.82, sh * 0.82);
        sctx.moveTo(sw * 0.82, sh * 0.18);
        sctx.lineTo(sw * 0.18, sh * 0.82);
        sctx.stroke();
      } else {
        // TEAL / SNOWFLAKE quatrefoil
        for (const [ox, oy] of [[0.35, 0.35], [0.65, 0.35], [0.35, 0.65], [0.65, 0.65]]) {
          sctx.beginPath();
          sctx.arc(sw * ox, sh * oy, sw * 0.2, 0, Math.PI * 2);
          sctx.fill();
        }
        sctx.fillStyle = guide ? '#475569' : '#ccfbf1';
        sctx.beginPath();
        sctx.arc(cx, cy, sw * 0.13, 0, Math.PI * 2);
        sctx.fill();
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      drawCardFrame(ctx, pw, ph, { borderColor: mainCol, tier: t, scale: sc });
      if (color === 'FIRST') {
        drawOverlayBadge(ctx, '1ST', pw / 2, ph * 0.28, {
          fontSize: 13 * sc,
          color: '#fef08a',
          border: '#38bdf8',
          align: 'center',
          padX: 4 * sc,
          padY: 2 * sc,
          lineWidth: 1.3 * sc,
        });
      }
    },
  });

  mosaicCache.set(key, out);
  return out;
}
