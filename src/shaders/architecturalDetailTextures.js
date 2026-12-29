import * as THREE from "three";

/**
 * Pure-Math Deterministic 8-Layer 512x512 Seamless Photoreal NYC Architectural PBR DataArrayTexture Library
 *
 * Zero DOM / Canvas / External Image Dependencies -> executes identically in WebGL2 Chrome & Node ESM.
 * Every material layer is mathematically periodic across [0, 512) in both X and Y (exact integer feature
 * cycles + power-of-2 wrapped lattice value/Worley noise + periodic heightfield central-difference normals).
 *
 * Output Textures (2 x 512 x 512 x 8 RGBA8 = 16 MB raw CPU/GPU singleton):
 *   1. `albedoRoughArray` (NoColorSpace):
 *        - RGB: Linear detail modulation multiplier centered at 128 = 1.0 (maps [0..255] -> [0.62..1.38])
 *               carrying authentic material grain, kiln/quarry mineral tint variance & patina.
 *        - A:   Physical surface roughness [0..255] -> [0.0..1.0].
 *   2. `normalAoArray` (NoColorSpace):
 *        - R:   Tangent-X surface slope (128 = 0, [-1..+1]).
 *        - G:   Tangent-Y surface slope (128 = 0, [-1..+1]).
 *        - B:   Crevice Ambient Occlusion [0..255] (deeply darkened mortar joints, ashlar bevels,
 *               rustication grooves, formwork seams, panel reveals, classical flutes).
 *        - A:   Micro-porosity / wetness-absorption & matte-crystal mask [0..255].
 *
 * Layer Index Contract (matches `buildingMaterial.js` v9):
 *   0: Weathered Manhattan Red/Brown Brick (running-bond 16x40 courses)
 *   1: Carved Indiana Limestone Ashlar (4x8 staggered monumental blocks + bevels + veining)
 *   2: Classic NYC Brownstone Sandstone (4x6 heavy rusticated quartz sandstone courses)
 *   3: Board-Formed Brutalist / Precast Concrete (horizontal wood grain + tie-rod dimples + lift seams)
 *   4: Flamed / Polished Pink-Gray Postmodern Granite (crystalline feldspar/quartz/biotite + panel reveals)
 *   5: SoHo Cast-Iron Painted Architectural Metal (32 classical flutes + bolted riveted flanges)
 *   6: Modern Brushed Anodized Curtain-Wall Metal & Spandrel (directional brushed grain + shadow-box seams)
 *   7: NYC Built-Up Tar, Gravel & EPDM Rooftop (pebbled ballast aggregate + lap-welded tar seams + blotches)
 */

const TEX_SIZE = 512;
const TEX_MASK = TEX_SIZE - 1;
const TEX_PIXELS = TEX_SIZE * TEX_SIZE;
const LAYER_COUNT = 8;

export const ARCH_TEXTURE_LAYERS = Object.freeze([
  { id: 0, key: "manhattan_brick", name: "Weathered Manhattan Red/Brown Brick", tileM: [2.8, 2.8] },
  { id: 1, key: "indiana_limestone", name: "Carved Indiana Limestone Ashlar", tileM: [5.6, 3.8] },
  { id: 2, key: "nyc_brownstone", name: "Classic NYC Brownstone Sandstone", tileM: [4.4, 3.0] },
  { id: 3, key: "brutalist_concrete", name: "Board-Formed Brutalist / Precast Concrete", tileM: [6.0, 4.0] },
  { id: 4, key: "postmodern_granite", name: "Flamed / Polished Postmodern Granite", tileM: [5.0, 3.7] },
  { id: 5, key: "soho_cast_iron", name: "SoHo Cast-Iron Painted Architectural Metal", tileM: [2.6, 4.0] },
  { id: 6, key: "anodized_curtain_metal", name: "Modern Brushed Anodized Curtain-Wall Metal", tileM: [3.0, 3.9] },
  { id: 7, key: "nyc_tar_gravel_roof", name: "NYC Built-Up Tar, Gravel & EPDM Rooftop", tileM: [8.0, 8.0] },
]);

let cachedBundle = null;

// ============================================================================
// Fast Deterministic Periodic Noise & Heightfield Helpers (Zero Math.sin in inner loops)
// ============================================================================

function hash2i(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) * 2.3283064365386963e-10; // [0, 1)
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Generates a periodic 512x512 float noise field by upsampling a (px x py) deterministic
 * random lattice with Hermite smoothstep interpolation. Both px and py MUST be powers of 2
 * <= 512, guaranteeing exact mathematical seamlessness across [0, 512).
 */
function makePeriodicLayer(px, py, seed, out = null) {
  const dst = out || new Float32Array(TEX_PIXELS);
  const grid = new Float32Array(px * py);
  for (let gy = 0; gy < py; gy++) {
    const rowOff = gy * px;
    for (let gx = 0; gx < px; gx++) {
      grid[rowOff + gx] = hash2i(gx, gy, seed);
    }
  }

  const maskX = px - 1;
  const maskY = py - 1;
  const stepX = px / TEX_SIZE;
  const stepY = py / TEX_SIZE;

  const ix0Arr = new Int32Array(TEX_SIZE);
  const ix1Arr = new Int32Array(TEX_SIZE);
  const uxArr = new Float32Array(TEX_SIZE);
  for (let x = 0; x < TEX_SIZE; x++) {
    const fx = x * stepX;
    const i0 = fx | 0;
    const tx = fx - i0;
    ix0Arr[x] = i0 & maskX;
    ix1Arr[x] = (i0 + 1) & maskX;
    uxArr[x] = tx * tx * (3 - 2 * tx);
  }

  for (let y = 0; y < TEX_SIZE; y++) {
    const fy = y * stepY;
    const j0 = fy | 0;
    const ty = fy - j0;
    const uy = ty * ty * (3 - 2 * ty);
    const r0 = (j0 & maskY) * px;
    const r1 = ((j0 + 1) & maskY) * px;
    const dstRow = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const i0 = ix0Arr[x];
      const i1 = ix1Arr[x];
      const ux = uxArr[x];
      const v0 = grid[r0 + i0] + (grid[r0 + i1] - grid[r0 + i0]) * ux;
      const v1 = grid[r1 + i0] + (grid[r1 + i1] - grid[r1 + i0]) * ux;
      dst[dstRow + x] = v0 + (v1 - v0) * uy;
    }
  }
  return dst;
}

/**
 * Accumulates multi-octave periodic fBm into `out` normalized to [0, 1].
 * octaves = array of [px, py, weight, seedOffset].
 */
function makePeriodicFbm(octaves, baseSeed, scratch, out = null) {
  const dst = out || new Float32Array(TEX_PIXELS);
  dst.fill(0);
  let wSum = 0;
  for (let k = 0; k < octaves.length; k++) {
    const [px, py, w, sOff] = octaves[k];
    makePeriodicLayer(px, py, baseSeed + sOff, scratch);
    for (let i = 0; i < TEX_PIXELS; i++) {
      dst[i] += scratch[i] * w;
    }
    wSum += w;
  }
  const invW = wSum > 0 ? 1 / wSum : 1;
  for (let i = 0; i < TEX_PIXELS; i++) {
    dst[i] *= invW;
  }
  return dst;
}

/**
 * Generates a periodic 512x512 Worley F1/F2 cellular pebble field on a (cellsX x cellsY)
 * wrapped integer cell grid. Outputs:
 *   f1Out: closest feature distance normalized [0..1] (0 at pebble center, ~0.7 at edge)
 *   idOut: per-cell deterministic hash [0..1] for pebble albedo variance
 */
function makePeriodicWorley(cellsX, cellsY, seed, f1Out, idOut) {
  const totalCells = cellsX * cellsY;
  const ptX = new Float32Array(totalCells);
  const ptY = new Float32Array(totalCells);
  const ptId = new Float32Array(totalCells);
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const idx = cy * cellsX + cx;
      ptX[idx] = 0.05 + 0.90 * hash2i(cx, cy, seed + 17);
      ptY[idx] = 0.05 + 0.90 * hash2i(cx, cy, seed + 43);
      ptId[idx] = hash2i(cx, cy, seed + 89);
    }
  }

  const sx = cellsX / TEX_SIZE;
  const sy = cellsY / TEX_SIZE;

  for (let y = 0; y < TEX_SIZE; y++) {
    const gy = (y * sy + 0.5) % cellsY;
    const cy0 = Math.floor(gy);
    const fy = gy - cy0;
    const rowOff = y * TEX_SIZE;

    for (let x = 0; x < TEX_SIZE; x++) {
      const gx = (x * sx + 0.5) % cellsX;
      const cx0 = Math.floor(gx);
      const fx = gx - cx0;

      let bestD2 = 9.0;
      let secondD2 = 9.0;
      let bestId = 0.5;

      for (let oy = -1; oy <= 1; oy++) {
        let ny = cy0 + oy;
        if (ny < 0) ny += cellsY;
        else if (ny >= cellsY) ny -= cellsY;
        const nRow = ny * cellsX;
        for (let ox = -1; ox <= 1; ox++) {
          let nx = cx0 + ox;
          if (nx < 0) nx += cellsX;
          else if (nx >= cellsX) nx -= cellsX;
          const ci = nRow + nx;
          const dx = ox + ptX[ci] - fx;
          const dy = oy + ptY[ci] - fy;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            secondD2 = bestD2;
            bestD2 = d2;
            bestId = ptId[ci];
          } else if (d2 < secondD2) {
            secondD2 = d2;
          }
        }
      }
      // Rounded pebble dome profile: (sqrt(second) - sqrt(first)) gives crisp ridge edges!
      const d1 = Math.sqrt(bestD2);
      const d2 = Math.sqrt(secondD2);
      const edgeDist = clamp01((d2 - d1) * 1.45);
      const dome = clamp01(1.0 - d1 * 1.15);
      f1Out[rowOff + x] = clamp01(edgeDist * 0.65 + dome * 0.35);
      idOut[rowOff + x] = bestId;
    }
  }
}

/**
 * Encodes linear detail multiplier around 1.0 (128 = 1.0, range [0.62..1.38] -> [0..255]).
 */
function encodeDetailByte(mult) {
  const b = Math.round(128.0 + (mult - 1.0) * (127.0 / 0.38));
  return b < 0 ? 0 : b > 255 ? 255 : b;
}

function encodeByte01(v) {
  const b = Math.round(v * 255.0);
  return b < 0 ? 0 : b > 255 ? 255 : b;
}

function encodeSlopeByte(s) {
  const b = Math.round(128.0 + s * 127.0);
  return b < 0 ? 0 : b > 255 ? 255 : b;
}

/**
 * Re-centers layer RGB detail multipliers so the layer mean stays tightly balanced around 1.00
 * (prevents far-mip brightness drift while keeping rich local contrast in [0.62..1.38]).
 */
function balanceAndWriteAlbedoRough(albedoDst, layerIdx, rBuf, gBuf, bBuf, roughBuf) {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < TEX_PIXELS; i++) {
    sumR += rBuf[i];
    sumG += gBuf[i];
    sumB += bBuf[i];
  }
  const avgR = sumR / TEX_PIXELS;
  const avgG = sumG / TEX_PIXELS;
  const avgB = sumB / TEX_PIXELS;
  // Re-center each channel gently toward 1.00 (byte 128) so far mipmaps stay color-neutral
  // while preserving rich per-brick / per-block / per-crystal chromatic grain!
  const gainR = avgR > 0.05 ? lerp(1.0, 1.0 / avgR, 0.88) : 1.0;
  const gainG = avgG > 0.05 ? lerp(1.0, 1.0 / avgG, 0.88) : 1.0;
  const gainB = avgB > 0.05 ? lerp(1.0, 1.0 / avgB, 0.88) : 1.0;

  const baseOff = layerIdx * TEX_PIXELS * 4;
  // Seamless periodic 3x3 high-frequency micro-contrast sharpening (+0.20 Laplacian unsharp)
  // Uses exact power-of-2 & TEX_MASK wrap -> 0 tile-edge seams, razor-sharp 4K brick/ashlar/fluting!
  const sharpAmp = 0.20;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ym1 = ((y - 1) & TEX_MASK) * TEX_SIZE;
    const yp1 = ((y + 1) & TEX_MASK) * TEX_SIZE;
    const y0 = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = y0 + x;
      const xm1 = (x - 1) & TEX_MASK;
      const xp1 = (x + 1) & TEX_MASK;

      const avgR4 = 0.25 * (rBuf[ym1 + x] + rBuf[yp1 + x] + rBuf[y0 + xm1] + rBuf[y0 + xp1]);
      const avgG4 = 0.25 * (gBuf[ym1 + x] + gBuf[yp1 + x] + gBuf[y0 + xm1] + gBuf[y0 + xp1]);
      const avgB4 = 0.25 * (bBuf[ym1 + x] + bBuf[yp1 + x] + bBuf[y0 + xm1] + bBuf[y0 + xp1]);

      const rSharp = (rBuf[i] + (rBuf[i] - avgR4) * sharpAmp) * gainR;
      const gSharp = (gBuf[i] + (gBuf[i] - avgG4) * sharpAmp) * gainG;
      const bSharp = (bBuf[i] + (bBuf[i] - avgB4) * sharpAmp) * gainB;

      const o = baseOff + i * 4;
      albedoDst[o] = encodeDetailByte(rSharp);
      albedoDst[o + 1] = encodeDetailByte(gSharp);
      albedoDst[o + 2] = encodeDetailByte(bSharp);
      albedoDst[o + 3] = encodeByte01(clamp01(roughBuf[i]));
    }
  }
}

/**
 * Computes seamless periodic tangent-space normal slopes (dH/dx, dH/dy) + multi-radius
 * cavity AO from `heightBuf`, combining with explicit geometric `aoBuf` and `porosityBuf`.
 */
function writeNormalAoFromHeight(normDst, layerIdx, heightBuf, aoBuf, porosityBuf, normalStrength, cavityAoStrength) {
  const baseOff = layerIdx * TEX_PIXELS * 4;
  for (let y = 0; y < TEX_SIZE; y++) {
    const ym1 = ((y - 1) & TEX_MASK) * TEX_SIZE;
    const yp1 = ((y + 1) & TEX_MASK) * TEX_SIZE;
    const ym3 = ((y - 3) & TEX_MASK) * TEX_SIZE;
    const yp3 = ((y + 3) & TEX_MASK) * TEX_SIZE;
    const y0 = y * TEX_SIZE;

    for (let x = 0; x < TEX_SIZE; x++) {
      const xm1 = (x - 1) & TEX_MASK;
      const xp1 = (x + 1) & TEX_MASK;
      const xm3 = (x - 3) & TEX_MASK;
      const xp3 = (x + 3) & TEX_MASK;

      // 3x3 periodic Sobel filter for crisp, anti-aliased tangent-space slopes
      const tl = heightBuf[ym1 + xm1];
      const tc = heightBuf[ym1 + x];
      const tr = heightBuf[ym1 + xp1];
      const ml = heightBuf[y0 + xm1];
      const mc = heightBuf[y0 + x];
      const mr = heightBuf[y0 + xp1];
      const bl = heightBuf[yp1 + xm1];
      const bc = heightBuf[yp1 + x];
      const br = heightBuf[yp1 + xp1];

      const dhdx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.25 * normalStrength;
      const dhdy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * 0.25 * normalStrength;

      // Multi-radius periodic local concavity -> natural micro-crevice AO
      const avgNear = 0.25 * (tc + bc + ml + mr);
      const avgMid = 0.25 * (heightBuf[ym3 + x] + heightBuf[yp3 + x] + heightBuf[y0 + xm3] + heightBuf[y0 + xp3]);
      const concavity = Math.max(0, (avgNear * 0.55 + avgMid * 0.45) - mc);
      const heightAO = clamp01(1.0 - concavity * cavityAoStrength);

      const finalAO = clamp01(aoBuf[y0 + x] * heightAO);
      const o = baseOff + (y0 + x) * 4;
      normDst[o] = encodeSlopeByte(Math.max(-1, Math.min(1, dhdx)));
      normDst[o + 1] = encodeSlopeByte(Math.max(-1, Math.min(1, dhdy)));
      normDst[o + 2] = encodeByte01(finalAO);
      normDst[o + 3] = encodeByte01(clamp01(porosityBuf[y0 + x]));
    }
  }
}

// ============================================================================
// 8 Distinct Seamless 512x512 NYC Material Layer Synthesizers
// ============================================================================

/**
 * Layer 0: Weathered Manhattan Red/Brown Brick (running-bond 16x40 courses)
 */
function buildLayer0Brick(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  makePeriodicFbm([[16, 16, 0.35, 11], [64, 64, 0.35, 29], [128, 128, 0.20, 47], [256, 256, 0.10, 71]], 101, scratch, nA);
  makePeriodicFbm([[8, 4, 0.50, 13], [16, 8, 0.30, 31], [32, 32, 0.20, 61]], 157, scratch, nB); // soot & efflorescence drift
  makePeriodicFbm([[64, 128, 0.45, 7], [256, 256, 0.55, 19]], 211, scratch, nC); // fine clay grit & mortar sand

  const cols = 16;
  const rows = 40;
  const mortarV = 0.145; // horizontal bed joint fraction of course height
  const mortarH = 0.056; // vertical head joint fraction of brick width

  for (let y = 0; y < TEX_SIZE; y++) {
    const vBase = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const uBase = x / TEX_SIZE;

      // Subtle hand-laid organic warp (periodic via nA!)
      const warpU = (nA[idx] - 0.5) * 0.0028;
      const warpV = (nC[idx] - 0.5) * 0.0020;

      let rowF = (vBase + warpV) * rows + 0.5;
      while (rowF < 0) rowF += rows;
      while (rowF >= rows) rowF -= rows;
      const rowIdx = Math.floor(rowF) % rows;
      const fy = rowF - Math.floor(rowF);

      const stagger = (rowIdx & 1) * 0.5;
      let colF = (uBase + warpU) * cols + stagger + 0.25;
      while (colF < 0) colF += cols;
      while (colF >= cols) colF -= cols;
      const colIdx = Math.floor(colF) % cols;
      const fx = colF - Math.floor(colF);

      // Distance from brick inner edge (0 in mortar, 1 deep on brick face) — tightened for 4K crispness
      const edgeY = Math.min(fy, 1.0 - fy);
      const edgeX = Math.min(fx, 1.0 - fx);
      const inY = smoothstep(mortarV * 0.50, mortarV * 0.86, edgeY);
      const inX = smoothstep(mortarH * 0.48, mortarH * 0.86, edgeX);
      const brickMask = inX * inY;

      // Kiln-fired per-brick deterministic variance
      const bh1 = hash2i(colIdx, rowIdx, 907);
      const bh2 = hash2i(colIdx, rowIdx, 1423);
      const bh3 = hash2i(colIdx, rowIdx, 2089);

      // Subtle clinker/darkened bricks (~14%), warm iron-oxide red/brown variance
      const isClinker = bh3 > 0.86 ? 1.0 : 0.0;
      const brickTone = lerp(0.81, 1.21, bh1) * (isClinker > 0.5 ? 0.76 : 1.0);
      const clayGrain = 0.88 + 0.24 * nA[idx] + (nC[idx] - 0.5) * 0.18;
      const bR = brickTone * lerp(0.95, 1.11, bh2) * clayGrain;
      const bG = brickTone * lerp(0.91, 1.03, bh2 * 0.7 + bh1 * 0.3) * clayGrain;
      const bB = brickTone * lerp(0.87, 0.99, bh1) * clayGrain;

      // Recessed sandy gray-buff lime mortar
      const sand = 0.80 + 0.18 * nC[idx];
      const mR = sand * 0.96;
      const mG = sand * 0.95;
      const mB = sand * 0.92;

      // Weathering: vertical soot streaks & faint chalky mineral efflorescence
      const soot = smoothstep(0.58, 0.92, nB[idx]) * 0.16;
      const effl = smoothstep(0.76, 0.95, nA[idx] * 0.6 + nB[idx] * 0.4) * (1.0 - brickMask * 0.45) * 0.14;

      let r = lerp(mR, bR, brickMask);
      let g = lerp(mG, bG, brickMask);
      let b = lerp(mB, bB, brickMask);
      r = r * (1.0 - soot) + effl * 0.95;
      g = g * (1.0 - soot) + effl * 0.95;
      b = b * (1.0 - soot) + effl * 0.92;

      // Sculpted brick bevel height + pitted clay face + recessed sandy mortar bed
      const bevelY = smoothstep(mortarV * 0.42, mortarV * 1.45, edgeY);
      const bevelX = smoothstep(mortarH * 0.40, mortarH * 1.40, edgeX);
      const faceCrown = bevelX * bevelY;
      const chipPit = smoothstep(0.18, 0.34, nC[idx]);
      const brickHeight = (0.72 + 0.22 * bh1) * faceCrown * (0.90 + 0.10 * chipPit) + (nA[idx] - 0.5) * 0.10 * faceCrown;
      const mortarHeight = 0.08 + 0.08 * nC[idx];

      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      roughBuf[idx] = lerp(0.95, lerp(0.79, 0.89, 1.0 - bh2) - isClinker * 0.08 + (nC[idx] - 0.5) * 0.07, brickMask);
      hBuf[idx] = lerp(mortarHeight, brickHeight, brickMask);
      aoBuf[idx] = lerp(0.28 + 0.10 * nC[idx], 0.94 + 0.06 * faceCrown, brickMask);
      porBuf[idx] = lerp(0.96, 0.80 - isClinker * 0.18 + 0.10 * nC[idx], brickMask);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 0, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 0, hBuf, aoBuf, porBuf, 2.85, 1.95);
}

/**
 * Layer 1: Carved Indiana Limestone Ashlar (4x8 staggered monumental blocks + chiselled bevels + veining)
 */
function buildLayer1Limestone(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Horizontal sedimentary limestone banding
  makePeriodicFbm([[4, 16, 0.42, 13], [8, 32, 0.32, 37], [32, 64, 0.18, 59], [128, 128, 0.08, 83]], 307, scratch, nA);
  // Vertical rainwater patina streaks
  makePeriodicFbm([[32, 4, 0.50, 17], [64, 8, 0.30, 41], [128, 16, 0.20, 67]], 389, scratch, nB);
  // Fine oolitic calcite/fossil mineral grain
  makePeriodicFbm([[64, 64, 0.40, 23], [256, 256, 0.60, 53]], 443, scratch, nC);

  const cols = 4;
  const rows = 8;
  const jointV = 0.052;
  const jointH = 0.022;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      const rowF = (v * rows + 0.5) % rows;
      const rowIdx = Math.floor(rowF) % rows;
      const fy = rowF - Math.floor(rowF);

      const stagger = (rowIdx & 1) * 0.5;
      const colF = (u * cols + stagger + 0.25) % cols;
      const colIdx = Math.floor(colF) % cols;
      const fx = colF - Math.floor(colF);

      const edgeY = Math.min(fy, 1.0 - fy);
      const edgeX = Math.min(fx, 1.0 - fx);
      const inY = smoothstep(jointV * 0.28, jointV * 0.72, edgeY);
      const inX = smoothstep(jointH * 0.28, jointH * 0.72, edgeX);
      const stoneMask = inX * inY;

      // Crisp 45-degree chiselled ashlar bevels
      const bevY = smoothstep(jointV * 0.28, jointV * 1.75, edgeY);
      const bevX = smoothstep(jointH * 0.28, jointH * 1.70, edgeX);
      const bevel = bevX * bevY;

      const sh1 = hash2i(colIdx, rowIdx, 1117);
      const sh2 = hash2i(colIdx, rowIdx, 1759);

      // Warm banded sedimentary limestone veining + per-block quarry tone
      const vein = 0.87 + 0.26 * nA[idx];
      const blockTone = lerp(0.88, 1.13, sh1);
      const oolite = 0.92 + 0.16 * nC[idx];
      const warmShift = (sh2 - 0.5) * 0.06;

      // Subtle dark rainwater patina cascading just under each horizontal bed joint (smoothly masked at joint)
      const dripDecay = Math.exp(-(1.0 - fy) * 5.2) * smoothstep(1.0 - jointV * 0.4, 1.0 - jointV * 1.4, fy);
      const rainStreak = dripDecay * smoothstep(0.38, 0.85, nB[idx]) * 0.18 * stoneMask;

      let r = blockTone * vein * oolite * (1.01 + warmShift) * (1.0 - rainStreak);
      let g = blockTone * vein * oolite * (1.00 + warmShift * 0.45) * (1.0 - rainStreak * 1.02);
      let b = blockTone * vein * oolite * (0.97 - warmShift * 0.65) * (1.0 - rainStreak * 1.06);

      // Recessed chiselled ashlar mortar joint
      const jTone = 0.65 + 0.10 * nC[idx];
      r = lerp(jTone, r, stoneMask);
      g = lerp(jTone * 0.99, g, stoneMask);
      b = lerp(jTone * 0.96, b, stoneMask);

      const hFace = (0.76 + 0.12 * sh1) * bevel + (nA[idx] - 0.5) * 0.08 * bevel + (nC[idx] - 0.5) * 0.04;
      const hJoint = 0.08 + 0.04 * nC[idx];

      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      roughBuf[idx] = lerp(0.93, lerp(0.68, 0.84, nC[idx] * 0.6 + (1.0 - nA[idx]) * 0.4) - rainStreak * 0.25, stoneMask);
      hBuf[idx] = lerp(hJoint, hFace, stoneMask);
      aoBuf[idx] = lerp(0.30, 0.82 + 0.18 * bevel, stoneMask) * (1.0 - rainStreak * 0.30);
      porBuf[idx] = lerp(0.92, 0.66 + 0.18 * nC[idx], stoneMask);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 1, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 1, hBuf, aoBuf, porBuf, 2.95, 1.85);
}

/**
 * Layer 2: Classic NYC Brownstone Sandstone (4x6 heavy rusticated quartz sandstone courses)
 */
function buildLayer2Brownstone(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Chiselled pillowed quarry-face relief & Triassic bedding
  makePeriodicFbm([[8, 16, 0.35, 19], [32, 32, 0.35, 43], [64, 64, 0.20, 79], [128, 128, 0.10, 107]], 521, scratch, nA);
  // Bush-hammered chisel stroke texture (fine vertical/diagonal tooling)
  makePeriodicFbm([[128, 32, 0.45, 11], [256, 64, 0.35, 29], [256, 256, 0.20, 61]], 601, scratch, nB);
  // Coarse sandy quartz grit
  makePeriodicFbm([[128, 128, 0.35, 5], [256, 256, 0.65, 37]], 677, scratch, nC);

  const cols = 4;
  const rows = 6;
  const jointV = 0.088;
  const jointH = 0.036;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      const rowF = (v * rows + 0.5) % rows;
      const rowIdx = Math.floor(rowF) % rows;
      const fy = rowF - Math.floor(rowF);

      const stagger = (rowIdx & 1) * 0.5;
      const colF = (u * cols + stagger + 0.25) % cols;
      const colIdx = Math.floor(colF) % cols;
      const fx = colF - Math.floor(colF);

      const edgeY = Math.min(fy, 1.0 - fy);
      const edgeX = Math.min(fx, 1.0 - fx);

      // Heavy recessed rustication groove + wide pitched chamfer + drafted border
      const inY = smoothstep(jointV * 0.30, jointV * 0.76, edgeY);
      const inX = smoothstep(jointH * 0.30, jointH * 0.76, edgeX);
      const blockMask = inX * inY;

      const rustY = smoothstep(jointV * 0.35, jointV * 2.55, edgeY);
      const rustX = smoothstep(jointH * 0.35, jointH * 2.40, edgeX);
      const rustPillow = rustX * rustY;

      // Inner bush-hammered raised panel inside drafted stone border
      const innerPanel = smoothstep(jointV * 1.9, jointV * 2.8, edgeY) * smoothstep(jointH * 1.8, jointH * 2.6, edgeX);

      const bh1 = hash2i(colIdx, rowIdx, 2203);
      const bh2 = hash2i(colIdx, rowIdx, 2819);

      // Warm deep umber / iron-sienna sandstone color variation
      const tone = lerp(0.82, 1.18, bh1);
      const quartzGrit = 0.86 + 0.28 * nC[idx];
      const chiselTex = 0.89 + 0.22 * nB[idx];
      const warm = (bh2 - 0.5) * 0.11;

      let r = tone * quartzGrit * chiselTex * (1.04 + warm);
      let g = tone * quartzGrit * chiselTex * (0.98 + warm * 0.35);
      let b = tone * quartzGrit * chiselTex * (0.92 - warm * 0.55);

      // Subtle lighter chiselled draft margin highlight around raised pillow face
      const marginHi = (1.0 - innerPanel) * blockMask * rustPillow * 0.06;
      r += marginHi;
      g += marginHi * 0.92;
      b += marginHi * 0.84;

      // Deep dark shadowed rustication joint
      const jCol = 0.68 + 0.12 * nC[idx];
      r = lerp(jCol, r, blockMask);
      g = lerp(jCol * 0.95, g, blockMask);
      b = lerp(jCol * 0.90, b, blockMask);

      // Deeply sculpted pillowed rustication + coarse bush-hammered sandstone relief
      const hStone = (0.36 + 0.52 * rustPillow) * (0.90 + 0.16 * bh1)
                   + innerPanel * ((nA[idx] - 0.5) * 0.18 + (nB[idx] - 0.5) * 0.12)
                   + (nC[idx] - 0.5) * 0.07 * blockMask;
      const hGroove = 0.04 + 0.04 * nC[idx];

      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      roughBuf[idx] = lerp(0.96, lerp(0.82, 0.93, nC[idx] * 0.65 + nB[idx] * 0.35), blockMask);
      hBuf[idx] = lerp(hGroove, hStone, blockMask);
      aoBuf[idx] = lerp(0.22, 0.72 + 0.28 * rustPillow, blockMask);
      porBuf[idx] = lerp(0.98, 0.84 + 0.12 * nC[idx], blockMask);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 2, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 2, hBuf, aoBuf, porBuf, 3.15, 2.00);
}

/**
 * Layer 3: Board-Formed Brutalist / Precast Concrete (wood formwork grain + tie-rod dimples + rain streaks)
 */
function buildLayer3Concrete(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Horizontal wood-plank formwork grain (stretched strongly along X)
  makePeriodicFbm([[8, 64, 0.38, 17], [16, 128, 0.34, 41], [32, 256, 0.28, 83]], 733, scratch, nA);
  // Vertical rain weathering & water staining streaks
  makePeriodicFbm([[32, 4, 0.45, 23], [64, 8, 0.35, 59], [128, 16, 0.20, 97]], 809, scratch, nB);
  // Fine concrete aggregate & air-void pitting
  makePeriodicFbm([[32, 32, 0.30, 11], [128, 128, 0.35, 31], [256, 256, 0.35, 73]], 887, scratch, nC);

  const panelCols = 2;
  const panelRows = 4;
  const boardsPerPanel = 4; // 16 wooden formwork boards vertically
  const totalBoards = panelRows * boardsPerPanel;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      const pColF = (u * panelCols + 0.25) % panelCols;
      const pRowF = (v * panelRows + 0.375) % panelRows;
      const pCol = Math.floor(pColF) % panelCols;
      const pRow = Math.floor(pRowF) % panelRows;
      const pFx = pColF - Math.floor(pColF);
      const pFy = pRowF - Math.floor(pRowF);

      // Horizontal formwork board index & seam (aligned with pRowF phase: 0.375 * 4 = 1.5 -> dead center of board!)
      const bRowF = (v * totalBoards + 1.5) % totalBoards;
      const bRow = Math.floor(bRowF) % totalBoards;
      const bFy = bRowF - Math.floor(bRowF);
      const boardEdge = Math.min(bFy, 1.0 - bFy);
      const boardSeam = 1.0 - smoothstep(0.02, 0.09, boardEdge);
      const boardHash = hash2i(pCol, bRow, 3109);

      // Major concrete pour-lift panel reveal seam
      const pEdgeX = Math.min(pFx, 1.0 - pFx);
      const pEdgeY = Math.min(pFy, 1.0 - pFy);
      const panelJoint = 1.0 - smoothstep(0.008, 0.022, pEdgeX) * smoothstep(0.014, 0.036, pEdgeY);
      const panelHash = hash2i(pCol, pRow, 3557);

      // Architectural tie-rod cone dimples (2x2 symmetric grid per panel = 4x8 across tile)
      const tieU = (pFx * 2.0) % 1.0;
      const tieV = (pFy * 2.0) % 1.0;
      const dxTie = (tieU - 0.5) * 1.5; // compensate 6m x 4m aspect ratio so dimples are circular!
      const dyTie = (tieV - 0.5) * 1.0;
      const tieR = Math.sqrt(dxTie * dxTie + dyTie * dyTie);
      const tieDimple = 1.0 - smoothstep(0.030, 0.068, tieR);
      // Subtle vertical rust/rain stain trailing below each tie-rod hole (fades cleanly before panel joint)
      const belowTie = tieV < 0.5 ? Math.exp(-(0.5 - tieV) * 6.0) * smoothstep(0.02, 0.14, tieV) : 0.0;
      const tieDrip = belowTie * (1.0 - smoothstep(0.015, 0.065, Math.abs(dxTie))) * (0.45 + 0.55 * nB[idx]) * 0.24 * (1.0 - panelJoint);

      // Wood grain ridges + air-void concrete pitting
      const woodGrain = 0.88 + 0.24 * nA[idx];
      const pit = smoothstep(0.14, 0.24, nC[idx]); // dark micro air-void bug holes
      const rainWeather = smoothstep(0.42, 0.88, nB[idx]) * 0.16;
      const concreteTone = lerp(0.92, 1.09, panelHash) * lerp(0.95, 1.05, boardHash);

      let lum = concreteTone * woodGrain * (0.86 + 0.14 * pit) * (1.0 - rainWeather) * (1.0 - tieDrip);
      lum *= (1.0 - boardSeam * 0.14) * (1.0 - tieDimple * 0.42);
      // Shared recessed concrete caulk-joint tone eliminates panel-to-panel color step at reveal seams
      lum = lerp(lum, 0.70 + 0.06 * nC[idx], panelJoint);

      // Slight cool-warm aggregate shift
      const warmDust = (nC[idx] - 0.5) * 0.04;
      rBuf[idx] = lum * (1.01 + warmDust + tieDrip * 0.22);
      gBuf[idx] = lum * (1.00 + warmDust * 0.5);
      bBuf[idx] = lum * (0.98 - warmDust * 0.7 - tieDrip * 0.15);

      const hBoard = 0.62 + 0.12 * boardHash + (nA[idx] - 0.5) * 0.18 - (1.0 - pit) * 0.14;
      const hFinal = lerp(hBoard - boardSeam * 0.14 - tieDimple * 0.45, 0.16 + 0.04 * nC[idx], panelJoint);

      roughBuf[idx] = clamp01(lerp(0.76, 0.92, nC[idx] * 0.55 + (1.0 - nA[idx]) * 0.45) + (1.0 - pit) * 0.10 + panelJoint * 0.12);
      hBuf[idx] = clamp01(hFinal);
      aoBuf[idx] = clamp01((1.0 - boardSeam * 0.20) * (1.0 - panelJoint * 0.56) * (1.0 - tieDimple * 0.58) * (0.88 + 0.12 * pit));
      porBuf[idx] = clamp01(0.76 + 0.18 * (1.0 - pit) + 0.08 * nC[idx]);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 3, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 3, hBuf, aoBuf, porBuf, 2.65, 1.85);
}

/**
 * Layer 4: Flamed / Polished Pink-Gray Postmodern Granite (crystalline mineral speckle + crisp panel reveals)
 */
function buildLayer4Granite(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Macro granite magma swirl / quarry veining
  makePeriodicFbm([[8, 8, 0.40, 13], [32, 32, 0.35, 37], [64, 64, 0.25, 71]], 953, scratch, nA);
  // Medium feldspar crystal clusters
  makePeriodicFbm([[64, 64, 0.45, 19], [128, 128, 0.55, 53]], 1031, scratch, nB);
  // Fine biotite/quartz mineral grain
  makePeriodicFbm([[128, 128, 0.35, 29], [256, 256, 0.65, 89]], 1103, scratch, nC);

  const cols = 4;
  const rows = 4;
  const jointW = 0.022;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      const colF = (u * cols + 0.5) % cols;
      const rowF = (v * rows + 0.5) % rows;
      const colIdx = Math.floor(colF) % cols;
      const rowIdx = Math.floor(rowF) % rows;
      const fx = colF - Math.floor(colF);
      const fy = rowF - Math.floor(rowF);

      const edgeX = Math.min(fx, 1.0 - fx);
      const edgeY = Math.min(fy, 1.0 - fy);
      const inX = smoothstep(jointW * 0.22, jointW * 0.85, edgeX);
      const inY = smoothstep(jointW * 0.25, jointW * 0.90, edgeY);
      const slabMask = inX * inY;
      const bevel = smoothstep(jointW * 0.25, jointW * 1.65, edgeX) * smoothstep(jointW * 0.28, jointW * 1.75, edgeY);

      const pH1 = hash2i(colIdx, rowIdx, 4093);
      const pH2 = hash2i(colIdx, rowIdx, 4517);

      // Authentic multi-mineral granite composition:
      // 1) Biotite mica dark flecks (low values of fine grain nC)
      // 2) Bright translucent quartz sparkles (high values of nC * nB)
      // 3) Warm pink/salmon feldspar clusters (mid-high nB)
      const grain = nC[idx];
      const cluster = nB[idx];
      const micaSpeck = 1.0 - smoothstep(0.18, 0.34, grain);
      const quartzCrystal = smoothstep(0.66, 0.86, grain * 0.65 + cluster * 0.35);
      const feldspar = smoothstep(0.45, 0.78, cluster);

      const slabTone = lerp(0.92, 1.09, pH1) * (0.93 + 0.14 * nA[idx]);
      let r = slabTone * (0.96 + 0.16 * feldspar + 0.14 * quartzCrystal - 0.34 * micaSpeck);
      let g = slabTone * (0.94 + 0.08 * feldspar + 0.14 * quartzCrystal - 0.35 * micaSpeck);
      let b = slabTone * (0.94 + 0.05 * feldspar + 0.16 * quartzCrystal - 0.34 * micaSpeck);

      // Subtle cool/warm quarry slab variance
      r *= 1.0 + (pH2 - 0.5) * 0.05;
      b *= 1.0 - (pH2 - 0.5) * 0.05;

      // Dark matte caulk reveal seam
      r = lerp(0.64, r, slabMask);
      g = lerp(0.64, g, slabMask);
      b = lerp(0.65, b, slabMask);

      // Specular crystal variation: quartz & polished mica flash low roughness (~0.16), flamed feldspar matte (~0.46)
      const graniteRough = clamp01(lerp(0.38, 0.22, quartzCrystal) - micaSpeck * 0.10 + (1.0 - cluster) * 0.08 + (pH2 - 0.5) * 0.06);
      const hSlab = 0.78 * bevel + (cluster - 0.5) * 0.07 + (grain - 0.5) * 0.05;

      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      roughBuf[idx] = lerp(0.84, graniteRough, slabMask);
      hBuf[idx] = lerp(0.12, hSlab, slabMask);
      aoBuf[idx] = lerp(0.34, 0.86 + 0.14 * bevel, slabMask);
      porBuf[idx] = lerp(0.86, clamp01(0.32 - 0.14 * quartzCrystal + 0.10 * feldspar), slabMask);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 4, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 4, hBuf, aoBuf, porBuf, 2.35, 1.65);
}

/**
 * Layer 5: SoHo Cast-Iron Painted Architectural Metal (32 classical vertical flutes + bolted riveted flanges)
 */
function buildLayer5CastIron(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Multi-coat heritage painted cast-iron orange-peel micro-texture & gentle patina
  makePeriodicFbm([[16, 16, 0.35, 17], [64, 64, 0.40, 43], [128, 128, 0.25, 79]], 1223, scratch, nA);
  // Subtle vertical rain/dust settling inside flute troughs
  makePeriodicFbm([[32, 8, 0.50, 29], [64, 16, 0.50, 61]], 1301, scratch, nB);
  // Fine brushed-paint micro-grain
  makePeriodicFbm([[128, 128, 0.40, 11], [256, 256, 0.60, 53]], 1381, scratch, nC);

  const flutes = 32; // 32 classical concave flutes across 2.6m (~8.1cm pitch)
  const panelRows = 2; // bolted foundry plate courses
  const rivetsX = 16;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    const pRowF = (v * panelRows + 0.5) % panelRows;
    const pFy = pRowF - Math.floor(pRowF);
    const pEdgeY = Math.min(pFy, 1.0 - pFy);

    // Bolted cast-iron horizontal collar/flange band at panel joint (stops flutes cleanly like real foundry work!)
    const seamGroove = 1.0 - smoothstep(0.006, 0.016, pEdgeY);
    const flangeBand = 1.0 - smoothstep(0.048, 0.072, pEdgeY);
    const fluteAllow = smoothstep(0.068, 0.095, pEdgeY);

    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      // Classical concave flute + crisp flat fillet ridge between flutes (phase-centered on smooth trough)
      const flPhase = (u * flutes + 0.5) % 1.0;
      const flCenter = (flPhase - 0.5) * 2.0; // [-1, 1]
      const absC = Math.abs(flCenter);
      // Fillet occupies outer 18%, semicircular concave flute occupies inner 82%
      const fluteU = Math.min(1.0, absC / 0.82);
      const concaveDepth = Math.sqrt(Math.max(0.0, 1.0 - fluteU * fluteU)); // 1 at trough bottom, 0 at fillet
      const filletRidge = smoothstep(0.76, 0.88, absC);

      // Raised hemispherical rivets seated along both sides of the horizontal casting flange
      const rivU = ((u * rivetsX) % 1.0) - 0.5;
      const rivV = (pEdgeY - 0.036) * 24.0;
      const rivR = Math.sqrt(rivU * rivU * 4.2 + rivV * rivV);
      const rivetBump = Math.sqrt(Math.max(0.0, 1.0 - Math.min(1.0, rivR * 1.45) ** 2)) * (1.0 - seamGroove);

      // Paint patina: raised ridges & rivets catch crisp satin sheen; flute troughs collect deeper dust/AO
      const paintGrain = 0.93 + 0.14 * nA[idx] + (nC[idx] - 0.5) * 0.08;
      const troughDust = concaveDepth * fluteAllow * (0.12 + 0.10 * nB[idx]);
      const edgeHighlight = (filletRidge * fluteAllow * 0.14 + rivetBump * 0.16) * (1.0 - seamGroove);

      let lum = paintGrain * (1.0 - troughDust + edgeHighlight) * (1.0 - seamGroove * 0.34);
      // Subtle cast-iron flange lip accent
      lum *= 1.0 + flangeBand * (1.0 - seamGroove) * 0.04;

      rBuf[idx] = lum * (1.00 + (nA[idx] - 0.5) * 0.025);
      gBuf[idx] = lum * 1.00;
      bBuf[idx] = lum * (1.01 - (nA[idx] - 0.5) * 0.025);

      // Heightfield: proud fillets + bolted flange + raised rivets, carved concave flutes & hairline seam
      const hFlute = 0.72 - concaveDepth * 0.44 * fluteAllow;
      const hFlange = 0.78 + 0.16 * rivetBump;
      const hBase = lerp(hFlute, hFlange, flangeBand) - seamGroove * 0.52 + (nA[idx] - 0.5) * 0.035;

      roughBuf[idx] = clamp01(0.44 + concaveDepth * fluteAllow * 0.18 - filletRidge * 0.10 - rivetBump * 0.10 + (nC[idx] - 0.5) * 0.08 + seamGroove * 0.28);
      hBuf[idx] = clamp01(hBase);
      aoBuf[idx] = clamp01((1.0 - concaveDepth * fluteAllow * 0.48) * (1.0 - seamGroove * 0.68) * (0.94 + 0.06 * rivetBump));
      porBuf[idx] = clamp01(0.32 + concaveDepth * fluteAllow * 0.20 + seamGroove * 0.36);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 5, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 5, hBuf, aoBuf, porBuf, 3.05, 1.80);
}

/**
 * Layer 6: Modern Brushed Anodized Curtain-Wall Metal & Spandrel (directional brushed grain + shadow-box seams)
 */
function buildLayer6AnodizedMetal(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Fine horizontal anisotropic brushed-aluminum/bronze micro-scratches
  makePeriodicFbm([[16, 128, 0.35, 11], [32, 256, 0.45, 37], [64, 256, 0.20, 71]], 1481, scratch, nA);
  // Subtle large-scale anodization oil-canning / rolled-sheet luster variation
  makePeriodicFbm([[8, 8, 0.55, 19], [16, 16, 0.45, 53]], 1559, scratch, nB);
  // Crisp micro-satin grain
  makePeriodicFbm([[64, 256, 0.50, 23], [256, 256, 0.50, 67]], 1627, scratch, nC);

  const cols = 2;
  const rows = 4;
  const seamX = 0.016;
  const seamY = 0.024;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      const colF = (u * cols + 0.5) % cols;
      const rowF = (v * rows + 0.5) % rows;
      const colIdx = Math.floor(colF) % cols;
      const rowIdx = Math.floor(rowF) % rows;
      const fx = colF - Math.floor(colF);
      const fy = rowF - Math.floor(rowF);

      const edgeX = Math.min(fx, 1.0 - fx);
      const edgeY = Math.min(fy, 1.0 - fy);
      const inX = smoothstep(seamX * 0.25, seamX * 0.90, edgeX);
      const inY = smoothstep(seamY * 0.25, seamY * 0.90, edgeY);
      const panelMask = inX * inY;

      // Crisp machined aluminum/bronze panel chamfer edge
      const bevel = smoothstep(seamX * 0.30, seamX * 1.9, edgeX) * smoothstep(seamY * 0.30, seamY * 1.9, edgeY);
      const pH = hash2i(colIdx, rowIdx, 5113);

      // Subtle architectural anodized shadow-box sheen gradient + crisp directional brush lines
      const brushed = 0.90 + 0.20 * nA[idx] + (nC[idx] - 0.5) * 0.07;
      const anodizeVar = lerp(0.93, 1.08, pH) * (0.95 + 0.10 * nB[idx]);
      const chamferSpec = (1.0 - bevel) * panelMask * 0.14;

      let lum = anodizeVar * brushed + chamferSpec;
      // Dark EPDM shadow-box gasket reveal
      lum = lerp(0.62, lum, panelMask);

      rBuf[idx] = lum;
      gBuf[idx] = lum;
      bBuf[idx] = lum * (1.0 + (pH - 0.5) * 0.03);

      const hPanel = 0.78 * bevel + (nB[idx] - 0.5) * 0.04 + (nA[idx] - 0.5) * 0.045;
      roughBuf[idx] = lerp(0.78, clamp01(0.24 + 0.14 * (1.0 - nA[idx]) + (pH - 0.5) * 0.05), panelMask);
      hBuf[idx] = lerp(0.10, hPanel, panelMask);
      aoBuf[idx] = lerp(0.32, 0.88 + 0.12 * bevel, panelMask);
      porBuf[idx] = lerp(0.84, clamp01(0.18 + 0.10 * nC[idx]), panelMask);
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 6, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 6, hBuf, aoBuf, porBuf, 2.25, 1.60);
}

/**
 * Layer 7: NYC Built-Up Tar, Gravel & EPDM Rooftop (pebbled ballast aggregate + lap-welded seams + pooling blotches)
 */
function buildLayer7Roof(albedoDst, normDst, bufs) {
  const { rBuf, gBuf, bBuf, roughBuf, hBuf, aoBuf, porBuf, nA, nB, nC, scratch } = bufs;
  // Weathering blotches & rainwater pooling rings
  makePeriodicFbm([[4, 4, 0.42, 13], [8, 8, 0.33, 37], [16, 16, 0.25, 71]], 1733, scratch, nA);
  // Multi-scale periodic Worley gravel ballast pebbles (48x48 coarse pebbles + fine aggregate grit)
  makePeriodicWorley(48, 48, 1811, nB, nC);
  const gritBuf = new Float32Array(TEX_PIXELS);
  makePeriodicFbm([[128, 128, 0.45, 29], [256, 256, 0.55, 67]], 1907, scratch, gritBuf);

  const rolls = 4; // 4 parallel 2.0m-wide tar/EPDM membrane rolls across 8.0m tile
  const crossLaps = 2; // staggered cross-lap joints every 4.0m

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const rowOff = y * TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const idx = rowOff + x;
      const u = x / TEX_SIZE;

      // Membrane roll lap seams (longitudinal along Y, staggered cross-laps along X; phase-centered away from 0/511)
      const rollF = (u * rolls + 0.25) % rolls;
      const rollIdx = Math.floor(rollF) % rolls;
      const rFx = rollF - Math.floor(rollF);
      const lapEdgeX = Math.min(rFx, 1.0 - rFx);
      const longLap = 1.0 - smoothstep(0.012, 0.042, lapEdgeX);

      const crossF = (v * crossLaps + (rollIdx & 1) * 0.5 + 0.25) % crossLaps;
      const cFy = crossF - Math.floor(crossF);
      const lapEdgeY = Math.min(cFy, 1.0 - cFy);
      const crossLap = 1.0 - smoothstep(0.008, 0.028, lapEdgeY);
      const tarSeam = Math.max(longLap, crossLap);

      // Rainwater pooling / mineral stain rings + bare tar membrane patches
      const poolN = nA[idx];
      const bareTar = smoothstep(0.64, 0.84, poolN); // where ballast thinned out exposing darker tar
      const mineralRing = smoothstep(0.54, 0.64, poolN) * (1.0 - smoothstep(0.66, 0.76, poolN)); // chalky dried-puddle rim
      const gravelCov = clamp01((1.0 - bareTar * 0.72) * (1.0 - tarSeam * 0.88));

      // Pebbled ballast stones (mix of quartz gray, warm buff gravel, dark basalt; smooth anti-aliased pebble crevices!)
      const pebH = nB[idx];
      const pebId = nC[idx];
      const pebFace = smoothstep(0.08, 0.36, pebH);
      const pebTone = lerp(0.80, lerp(0.76, 1.24, pebId), pebFace) * (0.86 + 0.24 * gritBuf[idx]);
      const warmStone = (pebId - 0.5) * 0.09 * pebFace;

      // Dark mastic tar base & raised lap-weld bead
      const tarTone = (0.76 + 0.14 * gritBuf[idx]) * (1.0 - bareTar * 0.14);

      let r = lerp(tarTone, pebTone * (1.02 + warmStone), gravelCov);
      let g = lerp(tarTone, pebTone * (1.00 + warmStone * 0.4), gravelCov);
      let b = lerp(tarTone * 1.02, pebTone * (0.97 - warmStone * 0.6), gravelCov);

      // Chalky dried rainwater puddle ring & dark tar lap bead
      r += mineralRing * 0.09;
      g += mineralRing * 0.085;
      b += mineralRing * 0.075;
      const seamDark = 1.0 - tarSeam * 0.22;
      r *= seamDark;
      g *= seamDark;
      b *= seamDark;

      const hGravel = 0.25 + 0.65 * pebH + (gritBuf[idx] - 0.5) * 0.12;
      const hTar = 0.20 + 0.28 * tarSeam + (gritBuf[idx] - 0.5) * 0.05;

      rBuf[idx] = r;
      gBuf[idx] = g;
      bBuf[idx] = b;
      roughBuf[idx] = clamp01(lerp(0.64 - tarSeam * 0.08, 0.90 + 0.07 * (1.0 - pebH), gravelCov));
      hBuf[idx] = clamp01(lerp(hTar, hGravel, gravelCov));
      aoBuf[idx] = clamp01(lerp(0.84 - tarSeam * 0.18, 0.56 + 0.44 * pebH, gravelCov));
      porBuf[idx] = clamp01(lerp(0.36, 0.88 + 0.08 * gritBuf[idx], gravelCov));
    }
  }

  balanceAndWriteAlbedoRough(albedoDst, 7, rBuf, gBuf, bBuf, roughBuf);
  writeNormalAoFromHeight(normDst, 7, hBuf, aoBuf, porBuf, 2.65, 1.80);
}

// ============================================================================
// Singleton Builder & Disposer
// ============================================================================

let configuredMaxAnisotropy = 16;

export function setArchitecturalTextureMaxAnisotropy(maxAniso) {
  const clamped = Math.max(1, Math.min(16, Math.round(Number(maxAniso) || 16)));
  configuredMaxAnisotropy = clamped;
  if (cachedBundle) {
    if (cachedBundle.albedoRoughArray) {
      cachedBundle.albedoRoughArray.anisotropy = clamped;
      cachedBundle.albedoRoughArray.needsUpdate = true;
    }
    if (cachedBundle.normalAoArray) {
      cachedBundle.normalAoArray.anisotropy = clamped;
      cachedBundle.normalAoArray.needsUpdate = true;
    }
  }
  return configuredMaxAnisotropy;
}

function configureArrayTexture(tex) {
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = configuredMaxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Returns the cached singleton pair of 8-layer 512x512 WebGL2 PBR `DataArrayTexture`s.
 * Allocated ONCE (~16 MB raw RGBA8 total) and shared across all Manhattan building chunks.
 */
export function getArchitecturalDetailTextures() {
  if (cachedBundle) return cachedBundle;

  const totalBytes = TEX_PIXELS * 4 * LAYER_COUNT;
  const albedoRoughData = new Uint8Array(totalBytes);
  const normalAoData = new Uint8Array(totalBytes);

  // Reusable scratch buffers (zero per-layer GC pressure!)
  const bufs = {
    rBuf: new Float32Array(TEX_PIXELS),
    gBuf: new Float32Array(TEX_PIXELS),
    bBuf: new Float32Array(TEX_PIXELS),
    roughBuf: new Float32Array(TEX_PIXELS),
    hBuf: new Float32Array(TEX_PIXELS),
    aoBuf: new Float32Array(TEX_PIXELS),
    porBuf: new Float32Array(TEX_PIXELS),
    nA: new Float32Array(TEX_PIXELS),
    nB: new Float32Array(TEX_PIXELS),
    nC: new Float32Array(TEX_PIXELS),
    scratch: new Float32Array(TEX_PIXELS),
  };

  buildLayer0Brick(albedoRoughData, normalAoData, bufs);
  buildLayer1Limestone(albedoRoughData, normalAoData, bufs);
  buildLayer2Brownstone(albedoRoughData, normalAoData, bufs);
  buildLayer3Concrete(albedoRoughData, normalAoData, bufs);
  buildLayer4Granite(albedoRoughData, normalAoData, bufs);
  buildLayer5CastIron(albedoRoughData, normalAoData, bufs);
  buildLayer6AnodizedMetal(albedoRoughData, normalAoData, bufs);
  buildLayer7Roof(albedoRoughData, normalAoData, bufs);

  const albedoRoughArray = configureArrayTexture(
    new THREE.DataArrayTexture(albedoRoughData, TEX_SIZE, TEX_SIZE, LAYER_COUNT)
  );
  const normalAoArray = configureArrayTexture(
    new THREE.DataArrayTexture(normalAoData, TEX_SIZE, TEX_SIZE, LAYER_COUNT)
  );

  cachedBundle = {
    albedoRoughArray,
    normalAoArray,
    width: TEX_SIZE,
    height: TEX_SIZE,
    layers: LAYER_COUNT,
    layerInfo: ARCH_TEXTURE_LAYERS,
  };
  return cachedBundle;
}

/**
 * Disposes GPU VRAM for the cached singleton architectural PBR `DataArrayTexture`s.
 */
export function disposeArchitecturalDetailTextures() {
  if (!cachedBundle) return;
  if (cachedBundle.albedoRoughArray) cachedBundle.albedoRoughArray.dispose();
  if (cachedBundle.normalAoArray) cachedBundle.normalAoArray.dispose();
  cachedBundle = null;
}
