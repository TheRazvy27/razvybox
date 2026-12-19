import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';

const circusCache = new LRUCanvasCache();
onGfxQualityChange(() => circusCache.clear());

const NUM_COLORS = {
  1: '#38bdf8',
  2: '#4ade80',
  3: '#facc15',
  4: '#fb923c',
  5: '#ff4d6d',
  6: '#e879f9',
  7: '#2dd4bf',
  8: '#a78bfa',
  9: '#f8fafc',
  10: '#fde047',
};

export function getCachedScoutCardCanvas(card, { hidden = false, selected = false, glow = true } = {}) {
  const tier = getQualityTier();
  const key = hidden
    ? `SCT2:BACK:t${tier}`
    : `SCT2:${card.top}:${card.bottom}:${selected ? 'S' : 'N'}:t${tier}:${glow ? 'G' : 'F'}`;
  let out = circusCache.get(key);
  if (out) return out;

  const topCol = hidden ? '#fb923c' : NUM_COLORS[card.top] || '#f8fafc';
  const botCol = hidden ? '#7c2d12' : NUM_COLORS[card.bottom] || '#64748b';

  out = rasterizeSceneToAsciiCanvas({
    cssW: 84,
    cssH: 152,
    baseCols: 14,
    baseRows: 16,
    glowMode: glow && !hidden,
    drawScene: (sctx, sw, sh, t) => {
      const g = sctx.createLinearGradient(0, 0, 0, sh);
      if (hidden) {
        g.addColorStop(0, '#9a3412');
        g.addColorStop(0.5, '#431407');
        g.addColorStop(1, '#9a3412');
      } else {
        g.addColorStop(0, topCol);
        g.addColorStop(0.45, '#0f172a');
        g.addColorStop(0.55, '#090d16');
        g.addColorStop(1, '#1e293b');
      }
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, sw, sh);

      // Circus starburst rays in center
      sctx.strokeStyle = hidden ? '#facc15' : topCol;
      sctx.lineWidth = Math.max(1, sw * 0.03);
      const rays = t >= 2 ? 10 : 6;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2;
        sctx.beginPath();
        sctx.moveTo(sw * 0.5, sh * 0.5);
        sctx.lineTo(sw * 0.5 + Math.cos(a) * sw * 0.45, sh * 0.5 + Math.sin(a) * sh * 0.35);
        sctx.stroke();
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      const border = selected ? '#facc15' : topCol;
      drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#facc15', tier: t, scale: sc });
      if (hidden) {
        drawOverlayBanner(ctx, 'SCOUT', pw, ph * 0.43, {
          fontSize: 11 * sc,
          color: '#facc15',
          border: '#fb923c',
          h: 22 * sc,
          marginX: 6 * sc,
          lineWidth: 1.5 * sc,
        });
        return;
      }

      // Bright top active numeral
      drawOverlayBadge(ctx, String(card.top), pw / 2, 12 * sc, {
        fontSize: 24 * sc,
        color: topCol,
        border,
        align: 'center',
        padX: 10 * sc,
        padY: 4 * sc,
        lineWidth: 1.8 * sc,
      });

      // Center divider line
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = Math.max(1, sc);
      ctx.beginPath();
      ctx.moveTo(8 * sc, ph * 0.54);
      ctx.lineTo(pw - 8 * sc, ph * 0.54);
      ctx.stroke();
      ctx.restore();

      // Dimmed bottom inverted numeral
      drawOverlayBadge(ctx, String(card.bottom), pw / 2, ph - 36 * sc, {
        fontSize: 15 * sc,
        color: '#94a3b8',
        border: botCol,
        align: 'center',
        padX: 8 * sc,
        padY: 2.5 * sc,
        lineWidth: 1.2 * sc,
      });
    },
  });

  circusCache.set(key, out);
  return out;
}
