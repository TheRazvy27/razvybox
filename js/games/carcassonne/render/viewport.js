import { TILE_ABBEY } from '../data/catalog.js';
import { rotateAnchor } from '../data/tile-helpers.js';
import { coordKey, getLegalPlacements, getTile } from '../engine/board.js';
import { getFairyTileCoord, PHASES } from '../engine/rules.js';
import {
  drawAsciiSprite,
  drawTowerBadge,
  FIGURE_SPRITES,
  getCachedTileCanvas,
  TILE_PX_SIZE,
} from './ascii-shader.js';

const FONT_FAMILY =
  '"SF Mono", "JetBrains Mono", "Cascadia Mono", "Consolas", "Menlo", "DejaVu Sans Mono", "Roboto Mono", monospace';

export class BoardViewport {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks || {};

    this.panX = 0;
    this.panY = 0;
    this.zoom = 0.7;
    this.minZoom = 0.08;
    this.maxZoom = 2.6;

    const isSmallTouch =
      typeof window !== 'undefined' &&
      window.innerWidth <= 900 &&
      (navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)')?.matches);

    this.glowMode = !isSmallTouch;
    this.animateAmbient = true;
    this.showLegalHints = true;
    this.inputLocked = false;

    this.state = null;
    this.activeRot = 0;
    this.abbeyMode = false;
    this.abbeyPlacements = [];
    this.legalPlacements = [];
    this.selectionBadges = [];
    this.hoveredTile = null;
    this.hoveredGhost = null;
    this.selectedGhost = null; // { x, y } locked tap-to-preview slot for touch

    this._pointers = new Map();
    this._dragStart = null;
    this._dragMoved = false;
    this._pinchStartDist = null;
    this._pinchStartZoom = 1;
    this._animFrame = null;
    this._startTime = performance.now();

    this._bindEvents();
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.width = Math.max(200, rect.width);
    this.height = Math.max(200, rect.height);
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  centerOn(wx = 0, wy = 0) {
    this.panX = wx * TILE_PX_SIZE;
    this.panY = wy * TILE_PX_SIZE;
  }

  setZoom(newZoom, pivotScreenX = this.width / 2, pivotScreenY = this.height / 2) {
    const clamped = Math.min(this.maxZoom, Math.max(this.minZoom, newZoom));
    const worldBeforeX = (pivotScreenX - this.width / 2) / this.zoom + this.panX;
    const worldBeforeY = (pivotScreenY - this.height / 2) / this.zoom + this.panY;
    this.zoom = clamped;
    this.panX = worldBeforeX - (pivotScreenX - this.width / 2) / this.zoom;
    this.panY = worldBeforeY - (pivotScreenY - this.height / 2) / this.zoom;
  }

  setState(state, activeRot, selectionBadges = [], abbeyMode = false, inputLocked = false) {
    this.state = state;
    this.activeRot = activeRot;
    this.abbeyMode = abbeyMode;
    this.inputLocked = inputLocked;
    this.selectionBadges = selectionBadges;

    if (state && state.phase === PHASES.PLACE_TILE && state.activeTile && !inputLocked) {
      this.legalPlacements = getLegalPlacements(state, state.activeTile);
      this.abbeyPlacements = abbeyMode ? getLegalPlacements(state, TILE_ABBEY) : [];
    } else {
      this.legalPlacements = [];
      this.abbeyPlacements = [];
      this.selectedGhost = null;
    }

    if (this.selectedGhost) {
      const stillValid = abbeyMode
        ? this.abbeyPlacements.some((p) => p.x === this.selectedGhost.x && p.y === this.selectedGhost.y)
        : this.legalPlacements.some((p) => p.x === this.selectedGhost.x && p.y === this.selectedGhost.y);
      if (!stillValid) this.selectedGhost = null;
    }
  }

  confirmSelectedGhost() {
    if (!this.selectedGhost || this.inputLocked) return false;
    const { x, y } = this.selectedGhost;
    if (this.abbeyMode) {
      const match = this.abbeyPlacements.find((p) => p.x === x && p.y === y);
      if (match && this.callbacks.onPlaceAbbey) {
        this.selectedGhost = null;
        this.callbacks.onPlaceAbbey(x, y);
        return true;
      }
      return false;
    }
    const match = this.legalPlacements.find(
      (p) => p.x === x && p.y === y && p.rot === this.activeRot
    );
    if (match && this.callbacks.onPlaceTile) {
      this.selectedGhost = null;
      this.callbacks.onPlaceTile(x, y, this.activeRot);
      return true;
    }
    return false;
  }

  startLoop() {
    if (this._animFrame) cancelAnimationFrame(this._animFrame);
    const loop = (now) => {
      this.render(now);
      this._animFrame = requestAnimationFrame(loop);
    };
    this._animFrame = requestAnimationFrame(loop);
  }

  stopLoop() {
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }
  }

  screenToWorld(sx, sy) {
    const wx = (sx - this.width / 2) / this.zoom + this.panX;
    const wy = (sy - this.height / 2) / this.zoom + this.panY;
    return {
      wx,
      wy,
      tx: Math.floor(wx / TILE_PX_SIZE + 0.5),
      ty: Math.floor(wy / TILE_PX_SIZE + 0.5),
    };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());

    // Unified Pointer Events for Mouse + Touch (1-finger pan, 2-finger pinch)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.canvas.setPointerCapture?.(e.pointerId);
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

      if (this._pointers.size === 1) {
        this._dragStart = { x: e.clientX, y: e.clientY };
        this._dragMoved = false;
        this._pinchStartDist = null;
      } else if (this._pointers.size === 2) {
        const pts = Array.from(this._pointers.values());
        this._pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this._pinchStartZoom = this.zoom;
        this._dragMoved = true;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this._pointers.has(e.pointerId)) {
        const prev = this._pointers.get(e.pointerId);
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

        if (this._pointers.size === 1 && this._dragStart) {
          const totalDist = Math.hypot(e.clientX - this._dragStart.x, e.clientY - this._dragStart.y);
          if (totalDist > 10) this._dragMoved = true;
          if (this._dragMoved) {
            this.panX -= (e.clientX - prev.x) / this.zoom;
            this.panY -= (e.clientY - prev.y) / this.zoom;
          }
        } else if (this._pointers.size === 2 && this._pinchStartDist) {
          const pts = Array.from(this._pointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
          const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
          if (this._pinchStartDist > 10) {
            this.setZoom(this._pinchStartZoom * (dist / this._pinchStartDist), midX, midY);
          }
        }
      }

      if (this.state && sx >= 0 && sx <= this.width && sy >= 0 && sy <= this.height) {
        const { tx, ty } = this.screenToWorld(sx, sy);
        const placed = getTile(this.state.board, tx, ty);
        this.hoveredTile = placed || null;
        if (this.callbacks.onHoverTile) {
          this.callbacks.onHoverTile(this.hoveredTile, tx, ty);
        }

        if (this.state.phase === PHASES.PLACE_TILE && !this.inputLocked) {
          if (this.abbeyMode) {
            this.hoveredGhost = this.abbeyPlacements.find((p) => p.x === tx && p.y === ty) || null;
          } else {
            this.hoveredGhost =
              this.legalPlacements.find((p) => p.x === tx && p.y === ty && p.rot === this.activeRot) || null;
          }
        } else {
          this.hoveredGhost = null;
        }
      }
    });

    const endPointer = (e) => {
      const wasTracked = this._pointers.has(e.pointerId);
      const pointerType = this._pointers.get(e.pointerId)?.type || e.pointerType;
      this._pointers.delete(e.pointerId);
      if (this._pointers.size < 2) this._pinchStartDist = null;
      if (!wasTracked || this._pointers.size > 0) return;
      if (this._dragMoved) return;

      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (sx < 0 || sx > this.width || sy < 0 || sy > this.height) return;

      this._handleTapOrClick(sx, sy, pointerType === 'touch');
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.setZoom(this.zoom * factor, sx, sy);
      },
      { passive: false }
    );
  }

  _handleTapOrClick(sx, sy, isTouch) {
    if (!this.state) return;
    const { wx, wy, tx, ty } = this.screenToWorld(sx, sy);

    // Inspect tile on tap even when input is locked
    const tappedTile = getTile(this.state.board, tx, ty);
    if (this.callbacks.onHoverTile) {
      this.callbacks.onHoverTile(tappedTile || null, tx, ty);
    }

    if (this.inputLocked) return;

    // 1. Check selection badges (>= 44px effective hit radius)
    if (this.selectionBadges.length > 0) {
      let bestBadge = null;
      let bestDist = Math.max(44, 54 / this.zoom);
      for (const b of this.selectionBadges) {
        const d = Math.hypot(wx - b.wx, wy - b.wy);
        if (d < bestDist) {
          bestDist = d;
          bestBadge = b;
        }
      }
      if (bestBadge && this.callbacks.onSelectBadge) {
        this.callbacks.onSelectBadge(bestBadge);
        return;
      }
    }

    // 2. Place tile (or Abbey) on legal ghost
    if (this.state.phase === PHASES.PLACE_TILE) {
      if (this.abbeyMode) {
        const match = this.abbeyPlacements.find((p) => p.x === tx && p.y === ty);
        if (!match) return;
        if (isTouch) {
          if (this.selectedGhost && this.selectedGhost.x === tx && this.selectedGhost.y === ty) {
            this.confirmSelectedGhost();
          } else {
            this.selectedGhost = { x: tx, y: ty };
            this.callbacks.onSelectGhost?.(this.selectedGhost);
          }
        } else {
          this.callbacks.onPlaceAbbey?.(tx, ty);
        }
        return;
      }

      const anyRotMatch = this.legalPlacements.find((p) => p.x === tx && p.y === ty);
      const exactMatch = this.legalPlacements.find(
        (p) => p.x === tx && p.y === ty && p.rot === this.activeRot
      );

      if (isTouch) {
        if (!anyRotMatch) return;
        if (this.selectedGhost && this.selectedGhost.x === tx && this.selectedGhost.y === ty && exactMatch) {
          this.confirmSelectedGhost();
        } else {
          // If current rotation isn't legal at (tx,ty), auto-snap to first legal rotation there
          if (!exactMatch && this.callbacks.onSnapRotation) {
            this.callbacks.onSnapRotation(anyRotMatch.rot);
          }
          this.selectedGhost = { x: tx, y: ty };
          this.callbacks.onSelectGhost?.(this.selectedGhost);
        }
      } else if (exactMatch) {
        this.callbacks.onPlaceTile?.(tx, ty, this.activeRot);
      }
    }
  }

  render(now) {
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#04060a';
    ctx.fillRect(0, 0, this.width, this.height);

    if (!this.state) {
      ctx.restore();
      return;
    }

    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.panX, -this.panY);

    const halfW = this.width / (2 * this.zoom);
    const halfH = this.height / (2 * this.zoom);
    const minTx = Math.floor((this.panX - halfW) / TILE_PX_SIZE - 1);
    const maxTx = Math.ceil((this.panX + halfW) / TILE_PX_SIZE + 1);
    const minTy = Math.floor((this.panY - halfH) / TILE_PX_SIZE - 1);
    const maxTy = Math.ceil((this.panY + halfH) / TILE_PX_SIZE + 1);

    const abbotEnabled = Boolean(this.state.expansions?.abbot);

    // 1. Blit cached 48x24 ASCII tiles with frustum culling
    for (const tile of this.state.board.values()) {
      if (tile.x < minTx || tile.x > maxTx || tile.y < minTy || tile.y > maxTy) continue;
      const bmp = getCachedTileCanvas(tile.def, tile.rot, this.glowMode, dpr, abbotEnabled);
      const px = tile.x * TILE_PX_SIZE - TILE_PX_SIZE / 2;
      const py = tile.y * TILE_PX_SIZE - TILE_PX_SIZE / 2;
      ctx.drawImage(bmp, px, py, TILE_PX_SIZE, TILE_PX_SIZE);

      // Subtle animated accent border on lastPlaced tile (REQ-MP-007)
      if (this.state.lastPlaced && this.state.lastPlaced.x === tile.x && this.state.lastPlaced.y === tile.y) {
        const pulse = 0.45 + 0.4 * Math.sin(now * 0.005);
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(px + 2, py + 2, TILE_PX_SIZE - 4, TILE_PX_SIZE - 4);
      }
    }

    // 2. Ambient ASCII animations
    if (this.animateAmbient) {
      this._renderAmbientAnimations(ctx, now, minTx, maxTx, minTy, maxTy);
    }

    // 3. Legal placement ghost boxes
    if (!this.inputLocked && this.state.phase === PHASES.PLACE_TILE && this.abbeyMode) {
      for (const p of this.abbeyPlacements) {
        if (p.x < minTx || p.x > maxTx || p.y < minTy || p.y > maxTy) continue;
        const px = p.x * TILE_PX_SIZE - TILE_PX_SIZE / 2;
        const py = p.y * TILE_PX_SIZE - TILE_PX_SIZE / 2;
        const isPreviewed =
          (this.hoveredGhost && this.hoveredGhost.x === p.x && this.hoveredGhost.y === p.y) ||
          (this.selectedGhost && this.selectedGhost.x === p.x && this.selectedGhost.y === p.y);
        if (isPreviewed) {
          const previewBmp = getCachedTileCanvas(TILE_ABBEY, 0, this.glowMode, dpr, abbotEnabled);
          ctx.save();
          ctx.globalAlpha = 0.8;
          ctx.drawImage(previewBmp, px, py, TILE_PX_SIZE, TILE_PX_SIZE);
          ctx.restore();
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 3;
          ctx.strokeRect(px + 2, py + 2, TILE_PX_SIZE - 4, TILE_PX_SIZE - 4);
        } else {
          ctx.save();
          ctx.setLineDash([10, 6]);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
          ctx.lineWidth = 3;
          ctx.strokeRect(px + 4, py + 4, TILE_PX_SIZE - 8, TILE_PX_SIZE - 8);
          ctx.restore();
          ctx.fillStyle = '#facc15';
          ctx.font = `bold 16px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('[ABBEY]', p.x * TILE_PX_SIZE, p.y * TILE_PX_SIZE);
        }
      }
    } else if (!this.inputLocked && this.state.phase === PHASES.PLACE_TILE && this.state.activeTile && this.showLegalHints) {
      const seenCoords = new Set();
      for (const p of this.legalPlacements) {
        if (p.x < minTx || p.x > maxTx || p.y < minTy || p.y > maxTy) continue;
        const key = coordKey(p.x, p.y);
        const matchesCurrentRot = p.rot === this.activeRot;
        if (!matchesCurrentRot && seenCoords.has(key)) continue;
        if (matchesCurrentRot) seenCoords.add(key);

        const px = p.x * TILE_PX_SIZE - TILE_PX_SIZE / 2;
        const py = p.y * TILE_PX_SIZE - TILE_PX_SIZE / 2;
        const isSelected = this.selectedGhost && this.selectedGhost.x === p.x && this.selectedGhost.y === p.y;
        const isHovered = this.hoveredGhost && this.hoveredGhost.x === p.x && this.hoveredGhost.y === p.y;

        if ((isHovered || isSelected) && matchesCurrentRot) {
          const previewBmp = getCachedTileCanvas(this.state.activeTile, this.activeRot, this.glowMode, dpr, abbotEnabled);
          ctx.save();
          ctx.globalAlpha = isSelected ? 0.85 : 0.72;
          ctx.drawImage(previewBmp, px, py, TILE_PX_SIZE, TILE_PX_SIZE);
          ctx.restore();
          ctx.strokeStyle = isSelected ? '#4ade80' : '#38bdf8';
          ctx.lineWidth = isSelected ? 4 : 3;
          ctx.strokeRect(px + 2, py + 2, TILE_PX_SIZE - 4, TILE_PX_SIZE - 4);
        } else {
          ctx.save();
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = matchesCurrentRot ? 'rgba(56, 189, 248, 0.78)' : 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = matchesCurrentRot ? 2 : 1;
          ctx.strokeRect(px + 4, py + 4, TILE_PX_SIZE - 8, TILE_PX_SIZE - 8);
          ctx.restore();
          if (matchesCurrentRot) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.8)';
            ctx.font = `bold 16px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('+', p.x * TILE_PX_SIZE, p.y * TILE_PX_SIZE);
          }
        }
      }
    }

    // 4. Towers
    for (const tile of this.state.board.values()) {
      if (tile.towerHeight > 0) {
        const capColor = tile.towerCapOwnerId !== null
          ? this.state.players[tile.towerCapOwnerId]?.color
          : null;
        drawTowerBadge(
          ctx,
          tile.x * TILE_PX_SIZE,
          tile.y * TILE_PX_SIZE,
          tile.towerHeight,
          tile.towerCapped,
          capColor,
          this.glowMode
        );
      }
    }

    // 5. Barns
    for (const barn of this.state.barns) {
      const p = this.state.players[barn.ownerId];
      const wx = (barn.cx + 0.5) * TILE_PX_SIZE;
      const wy = (barn.cy + 0.5) * TILE_PX_SIZE;
      drawAsciiSprite(ctx, FIGURE_SPRITES.BARN, wx, wy, p?.color || '#fff', this.glowMode);
    }

    // 6. Placed Figures
    for (const fig of this.state.figures) {
      if (fig.isTowerCap) continue;
      const tile = getTile(this.state.board, fig.x, fig.y);
      if (!tile) continue;
      const fDef = tile.def.features.find((f) => f.id === fig.featureId);
      if (!fDef) continue;
      const [ax, ay] = rotateAnchor(fDef.anchor, tile.rot);
      const wx = (tile.x - 0.5 + ax) * TILE_PX_SIZE;
      const wy = (tile.y - 0.5 + ay) * TILE_PX_SIZE;
      const owner = this.state.players[fig.ownerId];
      const sprite = FIGURE_SPRITES[fig.kind] || FIGURE_SPRITES.MEEPLE;
      drawAsciiSprite(ctx, sprite, wx, wy, owner?.color || '#fff', this.glowMode);
    }

    // 7. Dragon & Fairy tokens
    if (this.state.dragonPos) {
      const dx = this.state.dragonPos.x * TILE_PX_SIZE + TILE_PX_SIZE * 0.25;
      const dy = this.state.dragonPos.y * TILE_PX_SIZE - TILE_PX_SIZE * 0.22;
      drawAsciiSprite(ctx, FIGURE_SPRITES.DRAGON, dx, dy, '#ef4444', true);
    }

    const fairyCoord = getFairyTileCoord(this.state);
    if (fairyCoord) {
      const fx = fairyCoord.x * TILE_PX_SIZE - TILE_PX_SIZE * 0.28;
      const fy = fairyCoord.y * TILE_PX_SIZE - TILE_PX_SIZE * 0.28;
      drawAsciiSprite(ctx, FIGURE_SPRITES.FAIRY, fx, fy, '#6ee7b7', true);
    }

    // 8. Interactive Selection Badges
    if (!this.inputLocked) {
      for (const b of this.selectionBadges) {
        ctx.save();
        ctx.fillStyle = '#04060a';
        ctx.strokeStyle = b.color || '#facc15';
        ctx.lineWidth = 2;
        const label = `[${b.badge}]`;
        ctx.font = `bold 14px ${FONT_FAMILY}`;
        const tw = Math.max(36, ctx.measureText(label).width + 14);
        ctx.fillRect(b.wx - tw / 2, b.wy - 15, tw, 30);
        ctx.strokeRect(b.wx - tw / 2, b.wy - 15, tw, 30);
        ctx.fillStyle = b.color || '#facc15';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, b.wx, b.wy);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  _renderAmbientAnimations(ctx, now, minTx, maxTx, minTy, maxTy) {
    const t = (now - this._startTime) * 0.001;
    ctx.save();
    ctx.font = `bold 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const tile of this.state.board.values()) {
      if (tile.x < minTx || tile.x > maxTx || tile.y < minTy || tile.y > maxTy) continue;
      const cx = tile.x * TILE_PX_SIZE;
      const cy = tile.y * TILE_PX_SIZE;

      if (tile.def.hasVolcano) {
        const pulse = Math.sin(t * 4 + tile.x) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(253, 224, 71, ${0.4 + pulse * 0.5})`;
        ctx.fillText('*', cx - 12 + Math.sin(t * 3) * 6, cy - 28 - ((t * 14) % 16));
        ctx.fillStyle = `rgba(239, 68, 68, ${0.4 + (1 - pulse) * 0.5})`;
        ctx.fillText('^', cx + 10, cy - 24 - ((t * 18 + 7) % 16));
      } else if (tile.def.hasPortal) {
        const angle = t * 2.5;
        ctx.fillStyle = 'rgba(167, 139, 250, 0.8)';
        ctx.fillText('+', cx + Math.cos(angle) * 26, cy + Math.sin(angle) * 26);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.8)';
        ctx.fillText('*', cx - Math.cos(angle) * 26, cy - Math.sin(angle) * 26);
      } else if (tile.def.edges.includes('RIVER')) {
        const drift = ((t * 24) % 40) - 20;
        ctx.fillStyle = 'rgba(224, 251, 252, 0.55)';
        ctx.fillText('~', cx + drift, cy + Math.sin(t * 2 + tile.x) * 8);
      }
    }
    ctx.restore();
  }
}
