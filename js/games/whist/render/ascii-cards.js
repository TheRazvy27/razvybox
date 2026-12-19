import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { SUIT_META } from '../engine/rules.js';

const cardCache = new LRUCanvasCache();
onGfxQualityChange(() => cardCache.clear());

function drawSuitPipScene(ctx, w, h, suit, color, rank, tier) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.04, w * 0.5, h * 0.5, w * 0.56);
  grad.addColorStop(0, color);
  grad.addColorStop(0.32, '#0f172a');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = color;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * 0.24;

  if (suit === 'D') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r * 1.15);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'H') {
    ctx.beginPath();
    ctx.arc(cx - r * 0.48, cy - r * 0.22, r * 0.54, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.48, cy - r * 0.22, r * 0.54, 0, Math.PI * 2);
    ctx.moveTo(cx - r * 0.98, cy - r * 0.05);
    ctx.lineTo(cx, cy + r * 1.05);
    ctx.lineTo(cx + r * 0.98, cy - r * 0.05);
    ctx.fill();
  } else if (suit === 'S') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.1);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.15);
    ctx.lineTo(cx - r * 0.92, cy + r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - r * 0.42, cy + r * 0.25, r * 0.45, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.42, cy + r * 0.25, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - r * 0.18, cy + r * 0.35, r * 0.36, r * 0.72);
  } else {
    // Clubs
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.45, r * 0.48, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.5, cy + r * 0.18, r * 0.46, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.5, cy + r * 0.18, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - r * 0.18, cy + r * 0.3, r * 0.36, r * 0.72);
  }

  // Court crown flourish for J/Q/K/A at 2x/4x
  if (['J', 'Q', 'K', 'A'].includes(String(rank)) && tier >= 2) {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.strokeRect(w * 0.16, h * 0.2, w * 0.68, h * 0.6);
  }
}

export function renderWhistCardCanvas(card, { playable = true, isTrump = false, glow = true, compact = false } = {}) {
  const tier = getQualityTier();
  const isHidden = !card || card.hidden;
  const key = `WH2:${card?.id || 'BACK'}:t${tier}:${playable ? 1 : 0}:${isTrump ? 1 : 0}:${glow ? 1 : 0}:${compact ? 1 : 0}`;
  const cached = cardCache.get(key);
  if (cached) return cached;

  // Fixed CSS dimensions across ALL tiers (1x / 2x / 4x) — zero layout stretching!
  const cssW = compact ? 68 : 82;
  const cssH = compact ? 98 : 116;

  const fgCol = isHidden ? '#facc15' : SUIT_META[card.suit]?.color || '#e2e8f0';
  const drawCol = playable ? fgCol : '#64748b';
  const borderCol = isHidden ? '#facc15' : !playable ? '#334155' : isTrump ? '#facc15' : fgCol;

  const cvs = rasterizeSceneToAsciiCanvas({
    cssW,
    cssH,
    baseCols: 14,
    baseRows: 12,
    glowMode: glow && playable,
    drawScene: (sctx, sw, sh, t) => {
      if (isHidden) {
        const g = sctx.createRadialGradient(sw * 0.5, sh * 0.5, sw * 0.04, sw * 0.5, sh * 0.5, sw * 0.6);
        g.addColorStop(0, '#713f12');
        g.addColorStop(0.5, '#1e293b');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, sw, sh);
        sctx.strokeStyle = '#facc15';
        sctx.lineWidth = Math.max(1.5, sw * 0.04);
        sctx.strokeRect(sw * 0.18, sh * 0.18, sw * 0.64, sh * 0.64);
      } else {
        drawSuitPipScene(sctx, sw, sh, card.suit, drawCol, card.rank, t);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      drawCardFrame(ctx, pw, ph, { borderColor: borderCol, accentColor: '#facc15', tier: t, scale: sc });
      if (isHidden) {
        drawOverlayBadge(ctx, '[ ? ]', pw / 2, ph * 0.36, {
          fontSize: (compact ? 14 : 16) * sc,
          color: '#fef08a',
          border: '#facc15',
          align: 'center',
          padX: 6 * sc,
          padY: 3 * sc,
          lineWidth: 1.5 * sc,
        });
        drawOverlayBanner(ctx, 'BLIND', pw, ph - 24 * sc, {
          fontSize: 9.5 * sc,
          color: '#facc15',
          border: '#facc15',
          h: 17 * sc,
          marginX: 5 * sc,
          lineWidth: 1.3 * sc,
        });
        return;
      }

      const sym = SUIT_META[card.suit]?.symbol || card.suit;
      const rankStr = String(card.rank);
      // Top-left crisp corner rank + suit
      drawOverlayBadge(ctx, `${rankStr}${sym}`, 5 * sc, 5 * sc, {
        fontSize: (compact ? 12 : 14) * sc,
        color: drawCol,
        border: borderCol,
        padX: 4.5 * sc,
        padY: 2 * sc,
        lineWidth: 1.3 * sc,
      });
      // Bottom-right crisp corner suit + rank
      drawOverlayBadge(ctx, `${sym}${rankStr}`, pw - 5 * sc, ph - (compact ? 23 : 26) * sc, {
        fontSize: (compact ? 11 : 12.5) * sc,
        color: drawCol,
        border: borderCol,
        align: 'right',
        padX: 4 * sc,
        padY: 2 * sc,
        lineWidth: 1.2 * sc,
      });
      if (isTrump) {
        drawOverlayBadge(ctx, '★', pw - 5 * sc, 5 * sc, {
          fontSize: 11 * sc,
          color: '#facc15',
          border: '#facc15',
          align: 'right',
          padX: 4 * sc,
          padY: 1.5 * sc,
          lineWidth: 1.2 * sc,
        });
      }
    },
  });

  cardCache.set(key, cvs);
  return cvs;
}
