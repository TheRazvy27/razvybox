import {
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';

const coasterCache = new LRUCanvasCache();
onGfxQualityChange(() => coasterCache.clear());

export function clearSkullCoasterCache() {
  coasterCache.clear();
}

export function getCachedCoasterCanvas(kind, opts = {}) {
  const tier = getQualityTier();
  const hasRose = !!opts.hasRosePoint;
  const color = opts.playerColor || '#f59e0b';
  const glow = opts.glow ?? true;
  const key = `SKL2:${kind}:t${tier}:${hasRose ? 'R' : 'N'}:${kind === 'EMPTY' ? color : 'C'}:${glow ? 'G' : 'F'}`;
  let out = coasterCache.get(key);
  if (out) return out;

  out = rasterizeSceneToAsciiCanvas({
    cssW: 165,
    cssH: 180,
    baseCols: 22,
    baseRows: 16,
    glowMode: glow,
    drawScene: (sctx, sw, sh, t) => {
      const cx = sw * 0.5;
      const cy = sh * 0.47;
      const r = Math.min(sw, sh) * 0.4;

      if (kind === 'EMPTY') {
        sctx.strokeStyle = hasRose ? '#f43f5e' : color;
        sctx.lineWidth = Math.max(2, sw * 0.04);
        sctx.beginPath();
        sctx.arc(cx, cy, r, 0, Math.PI * 2);
        sctx.stroke();
        if (hasRose) {
          sctx.fillStyle = '#fb7185';
          sctx.beginPath();
          sctx.arc(cx, cy, r * 0.35, 0, Math.PI * 2);
          sctx.fill();
        }
        return;
      }

      if (kind === 'BACK') {
        const g = sctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        g.addColorStop(0, '#f59e0b');
        g.addColorStop(0.6, '#78350f');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.beginPath();
        sctx.arc(cx, cy, r, 0, Math.PI * 2);
        sctx.fill();
        sctx.strokeStyle = '#facc15';
        sctx.lineWidth = Math.max(2, sw * 0.035);
        sctx.beginPath();
        sctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
        sctx.stroke();
        return;
      }

      if (kind === 'FLOWER') {
        // Ornate concentric rose / lotus petals
        const g = sctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        g.addColorStop(0, '#fde047');
        g.addColorStop(0.55, '#ec4899');
        g.addColorStop(0.88, '#4c0519');
        g.addColorStop(1, '#04060a');
        sctx.fillStyle = g;
        sctx.beginPath();
        sctx.arc(cx, cy, r, 0, Math.PI * 2);
        sctx.fill();

        const petals = t >= 2 ? 10 : 6;
        sctx.fillStyle = '#f472b6';
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2;
          sctx.beginPath();
          sctx.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.32, 0, Math.PI * 2);
          sctx.fill();
        }
        sctx.fillStyle = '#fef08a';
        sctx.beginPath();
        sctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
        sctx.fill();
        return;
      }

      // SKULL: Crimson medallion with unmistakable ivory skull + hollow eye sockets
      const g = sctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
      g.addColorStop(0, '#991b1b');
      g.addColorStop(0.75, '#450a0a');
      g.addColorStop(1, '#04060a');
      sctx.fillStyle = g;
      sctx.beginPath();
      sctx.arc(cx, cy, r, 0, Math.PI * 2);
      sctx.fill();

      // Ivory cranium + jaw
      sctx.fillStyle = '#f8fafc';
      sctx.beginPath();
      sctx.arc(cx, cy - r * 0.1, r * 0.52, 0, Math.PI * 2);
      sctx.fill();
      sctx.fillRect(cx - r * 0.32, cy + r * 0.18, r * 0.64, r * 0.38);

      // Dark crimson eye sockets + nose + teeth slits
      sctx.fillStyle = '#090d16';
      sctx.beginPath();
      sctx.arc(cx - r * 0.2, cy - r * 0.1, r * 0.15, 0, Math.PI * 2);
      sctx.arc(cx + r * 0.2, cy - r * 0.1, r * 0.15, 0, Math.PI * 2);
      sctx.fill();
      sctx.fillStyle = '#ef4444';
      sctx.beginPath();
      sctx.arc(cx - r * 0.2, cy - r * 0.1, r * 0.06, 0, Math.PI * 2);
      sctx.arc(cx + r * 0.2, cy - r * 0.1, r * 0.06, 0, Math.PI * 2);
      sctx.fill();
      sctx.fillStyle = '#090d16';
      sctx.fillRect(cx - r * 0.06, cy + r * 0.08, r * 0.12, r * 0.12);
      for (const tx of [-0.18, 0, 0.18]) {
        sctx.fillRect(cx + r * tx - r * 0.03, cy + r * 0.32, r * 0.06, r * 0.24);
      }
    },
    drawOverlay: (ctx, pw, ph, sc) => {
      const border = kind === 'SKULL' ? '#ef4444' : kind === 'FLOWER' ? '#f472b6' : kind === 'BACK' ? '#facc15' : color;
      if (kind === 'EMPTY') {
        drawOverlayBadge(ctx, hasRose ? '★ 1 PT' : 'EMPTY MAT', pw / 2, ph - 26 * sc, {
          fontSize: 10.5 * sc,
          color: hasRose ? '#fb7185' : '#94a3b8',
          border,
          align: 'center',
          padX: 7 * sc,
          padY: 2.5 * sc,
          lineWidth: 1.4 * sc,
        });
        return;
      }
      const text = kind === 'SKULL' ? '☠ SKULL' : kind === 'FLOWER' ? '✿ FLOWER' : 'FACE DOWN';
      drawOverlayBanner(ctx, text, pw, ph - 26 * sc, {
        fontSize: 11.5 * sc,
        color: kind === 'SKULL' ? '#fecaca' : kind === 'FLOWER' ? '#fbcfe8' : '#fef08a',
        bg: kind === 'SKULL' ? 'rgba(69, 10, 10, 0.94)' : 'rgba(4, 6, 10, 0.92)',
        border,
        h: 20 * sc,
        marginX: 10 * sc,
        lineWidth: 1.5 * sc,
      });
    },
  });

  coasterCache.set(key, out);
  return out;
}
