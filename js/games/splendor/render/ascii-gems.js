import {
  drawCardFrame,
  drawOverlayBadge,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { SPL_GEM_META } from '../data/cards.js';

const gemCache = new LRUCanvasCache();
onGfxQualityChange(() => gemCache.clear());

export function getCachedSplendorCardCanvas(card, { affordable = false, goldNeeded = 0, glow = true } = {}) {
  const tier = getQualityTier();
  const key = `SPL2:${card.uid}:${affordable ? 1 : 0}:${goldNeeded}:t${tier}:${glow ? 'G' : 'F'}`;
  let out = gemCache.get(key);
  if (out) return out;

  const meta = SPL_GEM_META[card.bonus] || SPL_GEM_META.DIAMOND;

  out = rasterizeSceneToAsciiCanvas({
    cssW: 112,
    cssH: 144,
    baseCols: 18,
    baseRows: 14,
    glowMode: glow,
    drawScene: (sctx, sw, sh, t) => {
      const grad = sctx.createRadialGradient(sw * 0.5, sh * 0.44, sw * 0.04, sw * 0.5, sh * 0.48, sw * 0.6);
      grad.addColorStop(0, meta.hex);
      grad.addColorStop(0.42, '#0f172a');
      grad.addColorStop(1, '#04060a');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, sw, sh);

      // Faceted jewel in center
      const cx = sw * 0.5;
      const cy = sh * 0.45;
      const r = sw * 0.25;
      sctx.fillStyle = meta.hex;
      sctx.beginPath();
      sctx.moveTo(cx, cy - r);
      sctx.lineTo(cx + r * 0.9, cy - r * 0.2);
      sctx.lineTo(cx + r * 0.55, cy + r * 0.85);
      sctx.lineTo(cx - r * 0.55, cy + r * 0.85);
      sctx.lineTo(cx - r * 0.9, cy - r * 0.2);
      sctx.closePath();
      sctx.fill();

      // Inner bright specular facet
      sctx.fillStyle = '#f8fafc';
      sctx.beginPath();
      sctx.moveTo(cx, cy - r * 0.62);
      sctx.lineTo(cx + r * 0.42, cy - r * 0.08);
      sctx.lineTo(cx, cy + r * 0.35);
      sctx.lineTo(cx - r * 0.42, cy - r * 0.08);
      sctx.closePath();
      sctx.fill();

      if (t >= 2) {
        sctx.strokeStyle = '#fef08a';
        sctx.lineWidth = Math.max(1, sw * 0.02);
        sctx.strokeRect(sw * 0.14, sh * 0.14, sw * 0.72, sh * 0.62);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      const border = affordable ? '#4ade80' : meta.hex;
      drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#facc15', tier: t, scale: sc });

      // Top-left prestige points badge
      if (card.points > 0) {
        drawOverlayBadge(ctx, `${card.points}VP`, 6 * sc, 6 * sc, {
          fontSize: 13 * sc,
          color: '#fef08a',
          border: '#facc15',
          padX: 5 * sc,
          padY: 2 * sc,
          lineWidth: 1.4 * sc,
        });
      }
      // Top-right bonus gem icon
      drawOverlayBadge(ctx, `${meta.short}◆`, pw - 6 * sc, 6 * sc, {
        fontSize: 11 * sc,
        color: meta.hex,
        border: meta.hex,
        align: 'right',
        padX: 5 * sc,
        padY: 2 * sc,
        lineWidth: 1.4 * sc,
      });

      // Bottom-left crisp cost pips
      const costEntries = Object.entries(card.cost).filter(([, v]) => v > 0);
      let cy = ph - 8 * sc;
      const pillH = 16 * sc;
      costEntries.forEach(([gName, amt], idx) => {
        const gm = SPL_GEM_META[gName];
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const px = (6 + col * 48) * sc;
        const py = cy - (row + 1) * (pillH + 3 * sc);
        drawOverlayBadge(ctx, `${gm.short}${amt}`, px, py, {
          fontSize: 10.5 * sc,
          color: gm.hex,
          border: gm.hex,
          padX: 5 * sc,
          padY: 2 * sc,
          lineWidth: 1.2 * sc,
        });
      });

      if (affordable) {
        const bTxt = goldNeeded > 0 ? `BUY ${goldNeeded}G` : 'BUY';
        drawOverlayBadge(ctx, bTxt, pw - 6 * sc, ph - 24 * sc, {
          fontSize: 9.5 * sc,
          color: '#4ade80',
          bg: 'rgba(6, 78, 59, 0.94)',
          border: '#4ade80',
          align: 'right',
          padX: 5 * sc,
          padY: 2 * sc,
          lineWidth: 1.3 * sc,
        });
      }
    },
  });

  gemCache.set(key, out);
  return out;
}
