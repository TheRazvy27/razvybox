import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { LL_CARD_META } from '../data/cards.js';

export const TAROT_WORLD_W = 132;
export const TAROT_WORLD_H = 176;

const tarotCache = new LRUCanvasCache();
onGfxQualityChange(() => tarotCache.clear());

export function clearLoveLetterTarotCache() {
  tarotCache.clear();
}

function drawRoleArt(ctx, w, h, type, color, tier) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.04, w * 0.5, h * 0.48, w * 0.58);
  grad.addColorStop(0, color);
  grad.addColorStop(0.28, '#1e293b');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = color;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = Math.max(1.5, w * 0.035);

  switch (type) {
    case 'SPY': {
      // Hooded cloak & magnifying eye
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.72);
      ctx.quadraticCurveTo(w * 0.5, h * 0.16, w * 0.76, h * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, w * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, w * 0.07, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'GUARD': {
      // Knight helmet + upright halberd spear
      ctx.fillRect(w * 0.34, h * 0.34, w * 0.24, h * 0.3);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w * 0.38, h * 0.43, w * 0.16, h * 0.06);
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(w * 0.72, h * 0.24);
      ctx.lineTo(w * 0.72, h * 0.72);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(w * 0.72, h * 0.2);
      ctx.lineTo(w * 0.84, h * 0.34);
      ctx.lineTo(w * 0.72, h * 0.4);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'PRIEST': {
      // Radiant golden chalice / eye of insight
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.46, w * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(w * 0.45, h * 0.28, w * 0.1, h * 0.36);
      ctx.fillRect(w * 0.33, h * 0.4, w * 0.34, h * 0.08);
      break;
    }
    case 'BARON': {
      // Crossed dueling swords & balance scales
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = Math.max(2, w * 0.06);
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.3);
      ctx.lineTo(w * 0.76, h * 0.68);
      ctx.moveTo(w * 0.76, h * 0.3);
      ctx.lineTo(w * 0.24, h * 0.68);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.49, w * 0.13, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'HANDMAID': {
      // Protective emerald shield
      ctx.beginPath();
      ctx.moveTo(w * 0.26, h * 0.3);
      ctx.lineTo(w * 0.74, h * 0.3);
      ctx.lineTo(w * 0.7, h * 0.56);
      ctx.lineTo(w * 0.5, h * 0.72);
      ctx.lineTo(w * 0.3, h * 0.56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.47, w * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'PRINCE': {
      // Three-pointed royal circlet crown
      ctx.beginPath();
      ctx.moveTo(w * 0.22, h * 0.64);
      ctx.lineTo(w * 0.24, h * 0.34);
      ctx.lineTo(w * 0.38, h * 0.48);
      ctx.lineTo(w * 0.5, h * 0.28);
      ctx.lineTo(w * 0.62, h * 0.48);
      ctx.lineTo(w * 0.76, h * 0.34);
      ctx.lineTo(w * 0.78, h * 0.64);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'CHANCELLOR': {
      // Wax-sealed royal scroll
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(w * 0.28, h * 0.28, w * 0.44, h * 0.42);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.52, w * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'KING': {
      // Tall jeweled sovereign crown + scepter
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h * 0.66);
      ctx.lineTo(w * 0.22, h * 0.32);
      ctx.lineTo(w * 0.36, h * 0.48);
      ctx.lineTo(w * 0.5, h * 0.24);
      ctx.lineTo(w * 0.64, h * 0.48);
      ctx.lineTo(w * 0.78, h * 0.32);
      ctx.lineTo(w * 0.8, h * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.52, w * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'COUNTESS': {
      // Ornate violet fan / rose crest
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.66);
      ctx.arc(w * 0.5, h * 0.62, w * 0.32, Math.PI * 1.15, Math.PI * 1.85);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, w * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'PRINCESS': {
      // Radiant heart + golden tiara
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(w * 0.39, h * 0.45, w * 0.15, 0, Math.PI * 2);
      ctx.arc(w * 0.61, h * 0.45, w * 0.15, 0, Math.PI * 2);
      ctx.moveTo(w * 0.25, h * 0.49);
      ctx.lineTo(w * 0.5, h * 0.72);
      ctx.lineTo(w * 0.75, h * 0.49);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(w * 0.32, h * 0.26, w * 0.36, h * 0.07);
      break;
    }
    default:
      break;
  }

  if (tier >= 2) {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1, w * 0.015);
    ctx.strokeRect(w * 0.12, h * 0.14, w * 0.76, h * 0.68);
  }
}

export function getCachedTarotCanvas(card, { hidden = false, glow = true, selected = false } = {}) {
  const tier = getQualityTier();
  const type = card?.type || 'HIDDEN';
  const key = hidden
    ? `LL2:BACK:t${tier}:${glow ? 'G' : 'F'}`
    : `LL2:${type}:${selected ? 'S' : 'N'}:t${tier}:${glow ? 'G' : 'F'}`;
  let out = tarotCache.get(key);
  if (out) return out;

  const meta = LL_CARD_META[type] || { rank: '?', name: 'Hidden', color: '#94a3b8' };

  out = rasterizeSceneToAsciiCanvas({
    cssW: TAROT_WORLD_W,
    cssH: TAROT_WORLD_H,
    baseCols: 22,
    baseRows: 16,
    glowMode: glow && !hidden,
    drawScene: (sctx, sw, sh, t) => {
      if (hidden) {
        const g = sctx.createRadialGradient(sw * 0.5, sh * 0.5, sw * 0.05, sw * 0.5, sh * 0.5, sw * 0.6);
        g.addColorStop(0, '#9f1239');
        g.addColorStop(0.55, '#3b0764');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, sw, sh);
        sctx.fillStyle = '#facc15';
        sctx.beginPath();
        sctx.arc(sw * 0.5, sh * 0.5, sw * 0.2, 0, Math.PI * 2);
        sctx.fill();
      } else {
        drawRoleArt(sctx, sw, sh, type, meta.color, t);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      const border = hidden ? '#ff4d6d' : selected ? '#facc15' : meta.color;
      drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#facc15', tier: t, scale: sc });
      if (hidden) {
        drawOverlayBanner(ctx, 'LOVE LETTER', pw, ph * 0.45, {
          fontSize: 11 * sc,
          color: '#facc15',
          border: '#ff4d6d',
          h: 22 * sc,
          marginX: 8 * sc,
          lineWidth: 1.5 * sc,
        });
        return;
      }
      // Crisp top-left Rank badge
      const rankVal = meta.value ?? meta.rank ?? card?.value ?? '?';
      drawOverlayBadge(ctx, String(rankVal), 8 * sc, 8 * sc, {
        fontSize: 18 * sc,
        color: '#fef08a',
        border,
        padX: 7 * sc,
        padY: 3 * sc,
        lineWidth: 1.6 * sc,
      });
      // Crisp bottom Role Name banner
      drawOverlayBanner(ctx, meta.name.toUpperCase(), pw, ph - 27 * sc, {
        fontSize: 11.5 * sc,
        color: '#f8fafc',
        border,
        h: 20 * sc,
        marginX: 7 * sc,
        lineWidth: 1.5 * sc,
      });
    },
  });

  tarotCache.set(key, out);
  return out;
}
