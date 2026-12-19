import {
  drawCardFrame,
  drawOverlayBadge,
  drawOverlayBanner,
  getQualityTier,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeSceneToAsciiCanvas,
} from '../../../core/ascii-atlas.js';
import { getLang } from '../../../core/i18n.js';

const templeCache = new LRUCanvasCache();
onGfxQualityChange(() => templeCache.clear());

const IG_LABELS = {
  en: {
    TREASURE: 'TREASURE',
    ARTIFACT: 'ARTIFACT',
    CLAIMED: 'CLAIMED',
    LEFT: 'LEFT',
    SNAKES: 'SNAKES',
    SPIDERS: 'SPIDERS',
    MUMMY: 'MUMMY',
    LAVA: 'LAVA',
    BOULDER: 'BOULDER',
  },
  ro: {
    TREASURE: 'COMOARĂ',
    ARTIFACT: 'ARTEFACT',
    CLAIMED: 'LUAT',
    LEFT: 'RĂMASE',
    SNAKES: 'ȘERPI',
    SPIDERS: 'PĂIANJENI',
    MUMMY: 'MUMIE',
    LAVA: 'LAVĂ',
    BOULDER: 'BOLOVAN',
  },
};

function lbl(key) {
  const lang = getLang();
  return IG_LABELS[lang]?.[key] || IG_LABELS.en[key] || key;
}

function drawFacetedGem(ctx, cx, cy, r, fill, hi, rim) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.85, cy - r * 0.25);
  ctx.lineTo(cx + r * 0.55, cy + r * 0.85);
  ctx.lineTo(cx - r * 0.55, cy + r * 0.85);
  ctx.lineTo(cx - r * 0.85, cy - r * 0.25);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.stroke();

  // Inner bright facet
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.65);
  ctx.lineTo(cx + r * 0.42, cy - r * 0.1);
  ctx.lineTo(cx, cy + r * 0.4);
  ctx.lineTo(cx - r * 0.42, cy - r * 0.1);
  ctx.closePath();
  ctx.fillStyle = hi;
  ctx.fill();
  ctx.restore();
}

function drawTreasureScene(ctx, w, h, value, tier) {
  // Deep turquoise/emerald chamber glow
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.05, w * 0.5, h * 0.5, w * 0.58);
  grad.addColorStop(0, '#134e4a');
  grad.addColorStop(0.55, '#0b2228');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Golden treasure mound base
  ctx.fillStyle = '#ca8a04';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.66, w * 0.36, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Layered faceted gems (turquoise, ruby, gold)
  const count = value >= 13 ? 5 : value >= 7 ? 4 : 3;
  const positions = [
    [0.5, 0.47, 0.22, '#2dd4bf', '#ccfbf1', '#0f766e'],
    [0.31, 0.57, 0.16, '#fb7185', '#ffe4e6', '#be123c'],
    [0.69, 0.57, 0.16, '#facc15', '#fef9c3', '#a16207'],
    [0.39, 0.38, 0.12, '#38bdf8', '#e0f2fe', '#0369a1'],
    [0.62, 0.38, 0.12, '#c084fc', '#f3e8ff', '#7e22ce'],
  ];
  for (let i = count - 1; i >= 0; i--) {
    const [px, py, rr, fill, hi, rim] = positions[i];
    drawFacetedGem(ctx, w * px, h * py, w * rr, fill, hi, rim);
  }

  // Extra sparkle rays at 2x / 4x
  if (tier >= 2) {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(1, w * 0.02);
    const sp = [[0.24, 0.34], [0.76, 0.34], [0.5, 0.28]];
    for (const [sx, sy] of sp) {
      const r = w * 0.06;
      ctx.beginPath();
      ctx.moveTo(w * sx - r, h * sy);
      ctx.lineTo(w * sx + r, h * sy);
      ctx.moveTo(w * sx, h * sy - r);
      ctx.lineTo(w * sx, h * sy + r);
      ctx.stroke();
    }
  }
}

function drawArtifactScene(ctx, w, h, claimed, tier) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.04, w * 0.5, h * 0.5, w * 0.58);
  grad.addColorStop(0, claimed ? '#334155' : '#713f12');
  grad.addColorStop(0.55, claimed ? '#1e293b' : '#3b0764');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const gold = claimed ? '#64748b' : '#facc15';
  const bright = claimed ? '#94a3b8' : '#fef08a';
  const gem = claimed ? '#475569' : '#2dd4bf';

  // Sunbeam crown rays behind idol
  ctx.strokeStyle = bright;
  ctx.lineWidth = Math.max(1.5, w * 0.035);
  const rays = tier >= 2 ? 12 : 8;
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + Math.cos(ang) * w * 0.2, h * 0.48 + Math.sin(ang) * h * 0.16);
    ctx.lineTo(w * 0.5 + Math.cos(ang) * w * 0.4, h * 0.48 + Math.sin(ang) * h * 0.32);
    ctx.stroke();
  }

  // Ornate Mayan golden sun-mask / idol
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.48, w * 0.24, 0, Math.PI * 2);
  ctx.fill();

  // Inner carved face & turquoise eyes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(w * 0.39, h * 0.42, w * 0.07, h * 0.05);
  ctx.fillRect(w * 0.54, h * 0.42, w * 0.07, h * 0.05);
  ctx.fillStyle = gem;
  ctx.fillRect(w * 0.405, h * 0.43, w * 0.04, h * 0.03);
  ctx.fillRect(w * 0.555, h * 0.43, w * 0.04, h * 0.03);
  ctx.fillStyle = bright;
  ctx.fillRect(w * 0.41, h * 0.54, w * 0.18, h * 0.04);
}

function drawHazardScene(ctx, w, h, hazardType, tier) {
  // Dark crimson atmospheric backdrop
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.05, w * 0.5, h * 0.5, w * 0.6);
  grad.addColorStop(0, '#450a0a');
  grad.addColorStop(0.65, '#1c0608');
  grad.addColorStop(1, '#04060a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (hazardType === 'SNAKES') {
    // Coiled emerald-and-crimson viper with fangs
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = Math.max(3, w * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.22, h * 0.68);
    ctx.bezierCurveTo(w * 0.85, h * 0.72, w * 0.82, h * 0.52, w * 0.3, h * 0.54);
    ctx.bezierCurveTo(w * 0.12, h * 0.54, w * 0.25, h * 0.35, w * 0.52, h * 0.36);
    ctx.stroke();

    // Hood / Viper head
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(w * 0.54, h * 0.35, w * 0.17, h * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing crimson eyes + white fangs + forked tongue
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(w * 0.46, h * 0.32, w * 0.06, h * 0.04);
    ctx.fillRect(w * 0.57, h * 0.32, w * 0.06, h * 0.04);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(w * 0.49, h * 0.4, w * 0.035, h * 0.055);
    ctx.fillRect(w * 0.57, h * 0.4, w * 0.035, h * 0.055);
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(w * 0.54, h * 0.42);
    ctx.lineTo(w * 0.54, h * 0.49);
    ctx.lineTo(w * 0.48, h * 0.53);
    ctx.moveTo(w * 0.54, h * 0.49);
    ctx.lineTo(w * 0.6, h * 0.53);
    ctx.stroke();
  } else if (hazardType === 'SPIDERS') {
    // Silver radial cobweb
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1, w * 0.02);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.48);
      ctx.lineTo(w * 0.5 + Math.cos(a) * w * 0.45, h * 0.48 + Math.sin(a) * h * 0.35);
      ctx.stroke();
    }
    if (tier >= 2) {
      for (const rr of [0.18, 0.32]) {
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.48, w * rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Bold 8-legged arachnid
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = Math.max(2, w * 0.045);
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 4; leg++) {
        const ly = h * (0.37 + leg * 0.075);
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.48);
        ctx.lineTo(w * (0.5 + side * 0.24), ly - h * 0.04);
        ctx.lineTo(w * (0.5 + side * 0.38), ly + h * 0.05);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.52, w * 0.14, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.39, w * 0.09, 0, Math.PI * 2);
    ctx.fill();
    // Crimson hourglass
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(w * 0.46, h * 0.49, w * 0.08, h * 0.07);
  } else if (hazardType === 'MUMMY') {
    // Bandaged golden-white sarcophagus silhouette
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect?.(w * 0.27, h * 0.25, w * 0.46, h * 0.48, w * 0.16);
    if (!ctx.roundRect) ctx.rect(w * 0.27, h * 0.25, w * 0.46, h * 0.48);
    ctx.fill();

    // Diagonal golden bandage wraps
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = Math.max(2, h * 0.032);
    for (let y = 0.3; y <= 0.68; y += 0.085) {
      ctx.beginPath();
      ctx.moveTo(w * 0.25, h * y);
      ctx.lineTo(w * 0.75, h * (y + 0.03));
      ctx.stroke();
    }
    // Dark eye slit + glowing crimson eyes
    ctx.fillStyle = '#090d16';
    ctx.fillRect(w * 0.31, h * 0.39, w * 0.38, h * 0.085);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(w * 0.36, h * 0.41, w * 0.09, h * 0.045);
    ctx.fillRect(w * 0.55, h * 0.41, w * 0.09, h * 0.045);
  } else if (hazardType === 'LAVA') {
    // Jagged dark volcano cone
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(w * 0.1, h * 0.76);
    ctx.lineTo(w * 0.38, h * 0.36);
    ctx.lineTo(w * 0.62, h * 0.36);
    ctx.lineTo(w * 0.9, h * 0.76);
    ctx.closePath();
    ctx.fill();

    // Erupting molten orange-yellow magma plume & river
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.37);
    ctx.quadraticCurveTo(w * 0.5, h * 0.16, w * 0.64, h * 0.37);
    ctx.lineTo(w * 0.7, h * 0.76);
    ctx.lineTo(w * 0.3, h * 0.76);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(w * 0.43, h * 0.37);
    ctx.quadraticCurveTo(w * 0.5, h * 0.24, w * 0.57, h * 0.37);
    ctx.lineTo(w * 0.58, h * 0.76);
    ctx.lineTo(w * 0.42, h * 0.76);
    ctx.closePath();
    ctx.fill();

    // Floating embers
    ctx.fillStyle = '#fef08a';
    for (const [ex, ey] of [[0.3, 0.25], [0.7, 0.24], [0.5, 0.2]]) {
      ctx.fillRect(w * ex, h * ey, w * 0.06, h * 0.04);
    }
  } else {
    // BOULDER: Giant cracked rolling granite sphere with motion arcs
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = Math.max(2, w * 0.035);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * (0.34 + i * 0.13));
      ctx.lineTo(w * 0.3, h * (0.34 + i * 0.13));
      ctx.stroke();
    }

    const r = w * 0.28;
    const bx = w * 0.56;
    const by = h * 0.49;
    const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, r * 0.1, bx, by, r);
    g.addColorStop(0, '#cbd5e1');
    g.addColorStop(0.6, '#64748b');
    g.addColorStop(1, '#334155');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();

    // Jagged impact cracks
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(bx - r * 0.4, by - r * 0.3);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + r * 0.45, by - r * 0.15);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - r * 0.1, by + r * 0.55);
    ctx.stroke();
  }
}

export function getCachedIncanChamberCanvas(entry, { glow = true } = {}) {
  const tier = getQualityTier();
  const lang = getLang();
  const c = entry.card;
  const key = `IG2:${c.kind}:${c.value || c.hazardType}:${c.expeditionNum || 0}:${entry.remainderGems}:${entry.claimed ? 1 : 0}:t${tier}:${lang}:${glow ? 'G' : 'F'}`;
  let out = templeCache.get(key);
  if (out) return out;

  const cssW = 132;
  const cssH = 176;

  out = rasterizeSceneToAsciiCanvas({
    cssW,
    cssH,
    baseCols: 22,
    baseRows: 16,
    glowMode: glow,
    drawScene: (sctx, sw, sh, t) => {
      if (c.kind === 'TREASURE') {
        drawTreasureScene(sctx, sw, sh, c.value, t);
      } else if (c.kind === 'ARTIFACT') {
        drawArtifactScene(sctx, sw, sh, entry.claimed, t);
      } else {
        drawHazardScene(sctx, sw, sh, c.hazardType, t);
      }
    },
    drawOverlay: (ctx, pw, ph, sc, t) => {
      if (c.kind === 'TREASURE') {
        const hasRem = entry.remainderGems > 0;
        const border = hasRem ? '#facc15' : '#2dd4bf';
        drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#2dd4bf', tier: t, scale: sc });
        // Huge bold value badge top-left + gem icon
        drawOverlayBadge(ctx, `${c.value}◆`, 8 * sc, 8 * sc, {
          fontSize: 18 * sc,
          color: '#fef08a',
          border,
          padX: 7 * sc,
          padY: 3 * sc,
          lineWidth: 1.6 * sc,
        });
        if (hasRem) {
          drawOverlayBadge(ctx, `${lbl('LEFT')}: +${entry.remainderGems}`, pw / 2, ph - 48 * sc, {
            fontSize: 11 * sc,
            color: '#facc15',
            border: '#facc15',
            align: 'center',
            padX: 7 * sc,
            padY: 2.5 * sc,
            lineWidth: 1.4 * sc,
          });
        }
        drawOverlayBanner(ctx, lbl('TREASURE'), pw, ph - 26 * sc, {
          fontSize: 11.5 * sc,
          color: '#2dd4bf',
          border,
          h: 20 * sc,
          marginX: 7 * sc,
          lineWidth: 1.5 * sc,
        });
      } else if (c.kind === 'ARTIFACT') {
        const border = entry.claimed ? '#64748b' : '#facc15';
        drawCardFrame(ctx, pw, ph, { borderColor: border, accentColor: '#c084fc', tier: t, scale: sc });
        drawOverlayBadge(ctx, `★ #${c.expeditionNum}`, 8 * sc, 8 * sc, {
          fontSize: 13 * sc,
          color: entry.claimed ? '#94a3b8' : '#facc15',
          border,
          padX: 6 * sc,
          padY: 2.5 * sc,
          lineWidth: 1.5 * sc,
        });
        if (entry.claimed) {
          drawOverlayBadge(ctx, lbl('CLAIMED'), pw / 2, ph * 0.48 - 10 * sc, {
            fontSize: 13 * sc,
            color: '#4ade80',
            border: '#4ade80',
            align: 'center',
            padX: 8 * sc,
            padY: 3 * sc,
            lineWidth: 1.6 * sc,
          });
        }
        drawOverlayBanner(ctx, `${lbl('ARTIFACT')} · ${c.value}◆`, pw, ph - 26 * sc, {
          fontSize: 10.5 * sc,
          color: entry.claimed ? '#94a3b8' : '#fef08a',
          border,
          h: 20 * sc,
          marginX: 7 * sc,
          lineWidth: 1.5 * sc,
        });
      } else {
        // HAZARD
        drawCardFrame(ctx, pw, ph, {
          borderColor: '#ef4444',
          accentColor: '#fb923c',
          tier: t,
          warningStripes: true,
          scale: sc,
        });
        drawOverlayBadge(ctx, '!', 8 * sc, 10 * sc, {
          fontSize: 15 * sc,
          color: '#fef2f2',
          bg: 'rgba(153, 27, 27, 0.94)',
          border: '#ef4444',
          padX: 7 * sc,
          padY: 2 * sc,
          lineWidth: 1.5 * sc,
        });
        drawOverlayBanner(ctx, lbl(c.hazardType), pw, ph - 29 * sc, {
          fontSize: 12 * sc,
          color: '#fecaca',
          bg: 'rgba(69, 10, 10, 0.94)',
          border: '#ef4444',
          h: 21 * sc,
          marginX: 7 * sc,
          lineWidth: 1.6 * sc,
        });
      }
    },
  });

  templeCache.set(key, out);
  return out;
}
