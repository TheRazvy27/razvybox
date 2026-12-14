/**
 * Zero-dependency Pure-JS QR Code Generator (Byte mode, ECC Level L, Versions 1-8).
 * Renders a crisp, scannable <canvas> with quiet zone.
 */

// Total data codewords & ECC codewords per block for Level L, Versions 1..8
// [version, totalDataBytes, ecBytesPerBlock, numBlocks, alignPositions]
const QR_VERSIONS = [
  null,
  [1, 19, 7, 1, []],
  [2, 34, 10, 1, [6, 18]],
  [3, 55, 15, 1, [6, 22]],
  [4, 80, 20, 1, [6, 26]],
  [5, 108, 26, 1, [6, 30]],
  [6, 136, 18, 2, [6, 34]],
  [7, 156, 20, 2, [6, 22, 38]],
  [8, 194, 24, 2, [6, 24, 42]],
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function encodeBytes(text) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const out = [];
  for (let i = 0; i < text.length; i++) out.push(text.charCodeAt(i) & 0xff);
  return new Uint8Array(out);
}

function buildCodewords(bytes, versionSpec) {
  const [, totalData, ecPerBlock, numBlocks] = versionSpec;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode 0100 (Byte), 8-bit char count for Versions 1-9
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    dataBytes.push(v);
  }
  const pad = [0xec, 0x11];
  let pi = 0;
  while (dataBytes.length < totalData) {
    dataBytes.push(pad[pi++ % 2]);
  }

  // Split into blocks & interleave
  const shortBlockLen = Math.floor(totalData / numBlocks);
  const longBlocks = totalData % numBlocks;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = shortBlockLen + (b >= numBlocks - longBlocks ? 1 : 0);
    const blk = Uint8Array.from(dataBytes.slice(offset, offset + len));
    offset += len;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  const result = [];
  const maxDataLen = shortBlockLen + (longBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) result.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) result.push(ec[i]);
  }
  return result;
}

function makeMatrix(version, alignPos) {
  const size = version * 4 + 17;
  const mod = Array.from({ length: size }, () => new Int8Array(size)); // 0=unset, 1=dark, -1=light
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r][c] = dark ? 1 : -1;
    isFunc[r][c] = 1;
  };

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onRing || inCore));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r0 of alignPos) {
    for (const c0 of alignPos) {
      if (isFunc[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const d = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r0 + dr, c0 + dc, d === 0 || d === 2);
        }
      }
    }
  }

  // Dark module & reserve format info
  setFunc(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) isFunc[8][i] = 1;
    if (!isFunc[i][8]) isFunc[i][8] = 1;
  }
  for (let i = size - 8; i < size; i++) {
    if (!isFunc[8][i]) isFunc[8][i] = 1;
    if (!isFunc[i][8]) isFunc[i][8] = 1;
  }

  return { size, mod, isFunc };
}

function drawFormatInfo(mod, size, maskId) {
  // ECC L = 01
  const data = (0b01 << 3) | maskId;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0b10100110111 << (i - 10);
  }
  const bits = ((data << 10) | rem) ^ 0b101010000010010;

  for (let i = 0; i <= 5; i++) mod[8][i] = ((bits >>> i) & 1) ? 1 : -1;
  mod[8][7] = ((bits >>> 6) & 1) ? 1 : -1;
  mod[8][8] = ((bits >>> 7) & 1) ? 1 : -1;
  mod[7][8] = ((bits >>> 8) & 1) ? 1 : -1;
  for (let i = 9; i < 15; i++) mod[14 - i][8] = ((bits >>> i) & 1) ? 1 : -1;

  for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = ((bits >>> i) & 1) ? 1 : -1;
  for (let i = 8; i < 15; i++) mod[size - 15 + i][8] = ((bits >>> i) & 1) ? 1 : -1;
  mod[size - 8][8] = 1;
}

function applyMaskAndData(versionSpec, codewords) {
  const [version, , , , alignPos] = versionSpec;
  const { size, mod, isFunc } = makeMatrix(version, alignPos);

  // Place data bits in zig-zag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let lr = 0; lr < 2; lr++) {
        const c = right - lr;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          mod[r][c] = dark ? 1 : -1;
        }
      }
    }
    upward = !upward;
  }

  // Pick mask 0..7 with lowest penalty (simple & fast dark-balance + runs)
  const masks = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = null;

  for (let m = 0; m < 8; m++) {
    const g = mod.map((row) => Int8Array.from(row));
    const fn = masks[m];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && fn(r, c)) g[r][c] = -g[r][c];
      }
    }
    drawFormatInfo(g, size, m);

    let penalty = 0;
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      let runLen = 1;
      for (let c = 0; c < size; c++) {
        if (g[r][c] === 1) darkCount++;
        if (c > 0 && g[r][c] === g[r][c - 1]) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (g[r][c] === g[r - 1][c]) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runLen = 1;
        }
      }
    }
    const pct = Math.abs((darkCount * 100) / (size * size) - 50);
    penalty += Math.floor(pct / 5) * 10;

    if (penalty < bestScore) {
      bestScore = penalty;
      bestMask = m;
      bestGrid = g;
    }
  }

  return { size, grid: bestGrid, mask: bestMask };
}

export function generateQRMatrix(text) {
  const bytes = encodeBytes(String(text || ''));
  let spec = null;
  for (let v = 1; v < QR_VERSIONS.length; v++) {
    // 2 bytes overhead (4-bit mode + 8-bit length + 4-bit terminator = 2 bytes)
    if (bytes.length + 2 <= QR_VERSIONS[v][1]) {
      spec = QR_VERSIONS[v];
      break;
    }
  }
  if (!spec) spec = QR_VERSIONS[QR_VERSIONS.length - 1];
  const codewords = buildCodewords(bytes, spec);
  return applyMaskAndData(spec, codewords);
}

export function renderQRCanvas(text, { sizePx = 220, fg = '#04060a', bg = '#f8fafc' } = {}) {
  const { size, grid } = generateQRMatrix(text);
  const quiet = 3;
  const totalMods = size + quiet * 2;
  const scale = Math.max(2, Math.floor(sizePx / totalMods));
  const px = totalMods * scale;

  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, px, px);

  ctx.fillStyle = fg;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
  return canvas;
}
