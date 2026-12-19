import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { HAN_COLOR_META } from '../engine/rules.js';

const fireworkCache = new LRUCanvasCache();
onGfxQualityChange(() => fireworkCache.clear());

const SUIT_SYM = {
  RED: '♥',
  YELLOW: '★',
  GREEN: '♣',
  BLUE: '◆',
  WHITE: '○',
  RAINBOW: '✦',
};

function drawFireworkBurst(ctx, w, h, hex, rank, tier) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.04, w * 0.5, h * 0.5, w * 0.55);
  grad.addColorStop(0, hex);
  grad.addColorStop(0.45, '#0f172a');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const rays = Math.min(16, 6 + rank * 2 + (tier >= 2 ? 2 : 0));
  ctx.strokeStyle = hex;
  ctx.lineWidth = Math.max(1.5, w * 0.038);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + Math.cos(a) * w * 0.09, h * 0.48 + Math.sin(a) * h * 0.08);
    ctx.lineTo(w * 0.5 + Math.cos(a) * w * 0.4, h * 0.48 + Math.sin(a) * h * 0.32);
    ctx.stroke();
  }
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.48, w * 0.12, 0, Math.PI * 2);
  ctx.fill();
}

export function getCachedHanabiCardCanvas(card, { isSelf = false, glow = true } = {}) {
  const tier = getQualityTier();
  const key = isSelf
    ? `HAN2:S:${card.knownColor || 'N'}:${card.knownNumber || 'N'}:${(card.notColors || []).join('')}:${(card.notNumbers || []).join('')}:t${tier}:${glow ? 'G' : 'F'}`
    : `HAN2:O:${card.color}:${card.number}:${card.knownColor || 'N'}:${card.knownNumber || 'N'}:t${tier}:${glow ? 'G' : 'F'}`;
  let out = fireworkCache.get(key);
  if (out) return out;

  out = rasterizeSceneToAsciiCanvas({
    cssW: 112,
    cssH: 144,
    baseCols: 18,
    baseRows: 14,
    glowMode: glow,
    drawScene: (sctx, sw, sh, t) => {
      if (isSelf) {
        const kCol = card.knownColor ? HAN_COLOR_META[card.knownColor].hex : '#475569';
        const g = sctx.createRadialGradient(sw * 0.5, sh * 0.5, sw * 0.04, sw * 0.5, sh * 0.5, sw * 0.55);
        g.addColorStop(0, kCol);
        g.addColorStop(0.4, '#0f172a');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, sw, sh);
      } else {
        const meta = HAN_COLOR_META[card.color] || HAN_COLOR_META.WHITE;
        drawFireworkBurst(sctx, sw, sh, meta.hex, card.number || 1, t);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      if (isSelf) {
        const kCol = card.knownColor ? HAN_COLOR_META[card.knownColor].hex : '#64748b';
        const kSym = card.knownColor ? SUIT_SYM[card.knownColor] || '✦' : '?';
        const kNum = card.knownNumber !== null && card.knownNumber !== undefined ? String(card.knownNumber) : '?';
        drawCardFrame(ctx, pw, ph, { borderColor: kCol, tier: t, scale: sc });
        drawOverlayBadge(ctx, `${kNum} ${kSym}`, pw / 2, ph * 0.38, {
          fontSize: 20 * sc,
          color: kCol,
          border: kCol,
          align: 'center',
          padX: 8 * sc,
          padY: 4 * sc,
          lineWidth: 1.6 * sc,
        });
        const label = card.knownColor ? HAN_COLOR_META[card.knownColor].name.toUpperCase() : 'UNKNOWN';
        drawOverlayBanner(ctx, label, pw, ph - 25 * sc, {
          fontSize: 10 * sc,
          color: kCol,
          border: kCol,
          h: 18 * sc,
          marginX: 6 * sc,
          lineWidth: 1.4 * sc,
        });
        return;
      }

      const meta = HAN_COLOR_META[card.color] || HAN_COLOR_META.WHITE;
      const sym = SUIT_SYM[card.color] || '✦';
      drawCardFrame(ctx, pw, ph, { borderColor: meta.hex, accentColor: '#facc15', tier: t, scale: sc });
      // Huge unmistakable rank + colorblind suit symbol
      drawOverlayBadge(ctx, `${card.number}${sym}`, 7 * sc, 7 * sc, {
        fontSize: 17 * sc,
        color: meta.hex,
        border: meta.hex,
        padX: 6 * sc,
        padY: 2.5 * sc,
        lineWidth: 1.5 * sc,
      });
      if (card.knownColor || card.knownNumber !== null) {
        const clue = `CLUE ${card.knownNumber ?? '?'}${card.knownColor ? SUIT_SYM[card.knownColor] : ''}`;
        drawOverlayBadge(ctx, clue, pw / 2, ph - 44 * sc, {
          fontSize: 9 * sc,
          color: '#facc15',
          border: '#facc15',
          align: 'center',
          padX: 5 * sc,
          padY: 2 * sc,
          lineWidth: 1.2 * sc,
        });
      }
      drawOverlayBanner(ctx, `${meta.name.toUpperCase()} ${card.number}`, pw, ph - 24 * sc, {
        fontSize: 10 * sc,
        color: '#f8fafc',
        border: meta.hex,
        h: 18 * sc,
        marginX: 6 * sc,
        lineWidth: 1.4 * sc,
      });
    },
  });

  fireworkCache.set(key, out);
  return out;
}
