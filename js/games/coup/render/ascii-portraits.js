import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { COUP_ROLE_META } from '../engine/rules.js';

const coupCache = new LRUCanvasCache();
onGfxQualityChange(() => coupCache.clear());

export function clearCoupPortraitCache() {
  coupCache.clear();
}

const ROLE_TAG = {
  DUKE: 'TAX +3',
  ASSASSIN: 'KILL 3C',
  CAPTAIN: 'STEAL +2',
  AMBASSADOR: 'SWAP +2',
  CONTESSA: 'BLOCK KILL',
};

function drawCoupPortraitScene(ctx, w, h, role, color, revealed, tier) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.05, w * 0.5, h * 0.48, w * 0.58);
  grad.addColorStop(0, revealed ? '#334155' : color);
  grad.addColorStop(0.35, '#0f172a');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const main = revealed ? '#64748b' : color;
  ctx.fillStyle = main;

  // Stylized cyberpunk silhouette bust
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.37, w * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.2, h * 0.76);
  ctx.quadraticCurveTo(w * 0.5, h * 0.46, w * 0.8, h * 0.76);
  ctx.closePath();
  ctx.fill();

  // Role-specific glowing emblem / visor
  ctx.fillStyle = revealed ? '#94a3b8' : '#fef08a';
  if (role === 'DUKE') {
    // High spiked crown
    ctx.beginPath();
    ctx.moveTo(w * 0.3, h * 0.24);
    ctx.lineTo(w * 0.38, h * 0.14);
    ctx.lineTo(w * 0.5, h * 0.22);
    ctx.lineTo(w * 0.62, h * 0.14);
    ctx.lineTo(w * 0.7, h * 0.24);
    ctx.closePath();
    ctx.fill();
  } else if (role === 'ASSASSIN') {
    // Crimson cyber-visor + crossed daggers
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(w * 0.34, h * 0.34, w * 0.32, h * 0.06);
  } else if (role === 'CAPTAIN') {
    // Tactical officer cap & star
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(w * 0.28, h * 0.2, w * 0.44, h * 0.08);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.24, w * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === 'AMBASSADOR') {
    // Glowing emerald halo ring
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = Math.max(2, w * 0.045);
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.37, w * 0.26, 0, Math.PI * 2);
    ctx.stroke();
  } else if (role === 'CONTESSA') {
    // Crimson tiara & heart brooch
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(w * 0.34, h * 0.18, w * 0.32, h * 0.06);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.6, w * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  if (tier >= 2) {
    ctx.strokeStyle = main;
    ctx.lineWidth = Math.max(1, w * 0.02);
    ctx.strokeRect(w * 0.14, h * 0.12, w * 0.72, h * 0.68);
  }
}

export function getCachedCoupCanvas(role, { hidden = false, revealed = false, glow = true } = {}) {
  const tier = getQualityTier();
  const key = hidden
    ? `COUP2:HIDDEN:t${tier}`
    : `COUP2:${role}:${revealed ? 'L' : 'A'}:t${tier}:${glow ? 'G' : 'F'}`;
  let out = coupCache.get(key);
  if (out) return out;

  const meta = COUP_ROLE_META[role] || COUP_ROLE_META.DUKE;

  out = rasterizeSceneToAsciiCanvas({
    cssW: 132,
    cssH: 168,
    baseCols: 22,
    baseRows: 16,
    glowMode: glow && !revealed && !hidden,
    drawScene: (sctx, sw, sh, t) => {
      if (hidden) {
        const g = sctx.createRadialGradient(sw * 0.5, sh * 0.5, sw * 0.05, sw * 0.5, sh * 0.5, sw * 0.6);
        g.addColorStop(0, '#1e293b');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, sw, sh);
        sctx.strokeStyle = '#475569';
        sctx.lineWidth = Math.max(2, sw * 0.04);
        sctx.strokeRect(sw * 0.2, sh * 0.2, sw * 0.6, sh * 0.6);
      } else {
        drawCoupPortraitScene(sctx, sw, sh, role, meta.color, revealed, t);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      const border = hidden ? '#475569' : revealed ? '#ef4444' : meta.color;
      drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#facc15', tier: t, scale: sc });
      if (hidden) {
        drawOverlayBanner(ctx, 'INFLUENCE', pw, ph * 0.44, {
          fontSize: 11 * sc,
          color: '#94a3b8',
          border: '#475569',
          h: 22 * sc,
          marginX: 8 * sc,
          lineWidth: 1.5 * sc,
        });
        return;
      }

      if (revealed) {
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.lineWidth = Math.max(2.5, 3 * sc);
        ctx.beginPath();
        ctx.moveTo(10 * sc, 10 * sc);
        ctx.lineTo(pw - 10 * sc, ph - 10 * sc);
        ctx.moveTo(pw - 10 * sc, 10 * sc);
        ctx.lineTo(10 * sc, ph - 10 * sc);
        ctx.stroke();
        ctx.restore();
        drawOverlayBadge(ctx, 'LOST', pw / 2, ph * 0.42, {
          fontSize: 14 * sc,
          color: '#fef2f2',
          bg: 'rgba(153, 27, 27, 0.94)',
          border: '#ef4444',
          align: 'center',
          padX: 10 * sc,
          padY: 3 * sc,
          lineWidth: 1.6 * sc,
        });
      } else if (ROLE_TAG[role]) {
        drawOverlayBadge(ctx, ROLE_TAG[role], pw / 2, 8 * sc, {
          fontSize: 9.5 * sc,
          color: '#fef08a',
          border,
          align: 'center',
          padX: 6 * sc,
          padY: 2 * sc,
          lineWidth: 1.3 * sc,
        });
      }

      drawOverlayBanner(ctx, meta.name.toUpperCase(), pw, ph - 26 * sc, {
        fontSize: 11.5 * sc,
        color: revealed ? '#fca5a5' : '#f8fafc',
        border,
        h: 20 * sc,
        marginX: 7 * sc,
        lineWidth: 1.5 * sc,
      });
    },
  });

  coupCache.set(key, out);
  return out;
}
