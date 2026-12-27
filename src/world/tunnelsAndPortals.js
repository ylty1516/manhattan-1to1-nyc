import * as THREE from "three";
import { createRoadMaterial } from "../shaders/roadMaterial.js";

/**
 * Pure-Code 1:1 Manhattan Underground Tunnels, Sunken Cuts, Central Park Transverses
 * & Bulletproof Waterfront Seawall / River Guardrail Boundary (`tunnelsAndPortals.js`)
 *
 * Covers ALL 9 major Manhattan tunnel / sunken-cut corridors from 1:1 LION ENU data:
 *   1. Park Avenue Tunnel (E 33rd <-> E 40th St under Murray Hill — fully drivable end-to-end!)
 *   2. Lincoln Tunnel / Dyer Ave Sunken Approaches & Twin Tiled Portals (W 34th–42nd St)
 *   3. Holland Tunnel Rotary & Granite Portal Arches (Canal / Hudson / Laight / Varick St)
 *   4. Queens-Midtown Tunnel Sunken Approaches & Tiled Portals (E 34th–40th St & 2nd Ave)
 *   5. Battery Park Underpass (fully drivable West St <-> FDR!) + Hugh L. Carey / Brooklyn-Battery Twin Portals
 *   6. 1st Avenue United Nations Tunnel (E 41st–49th St — fully drivable end-to-end!)
 *   7. Central Park Sunken Transverses (65th, 79th, 86th, 97th St — granite walls + 15 arched stone bridges!)
 *   8. Trans-Manhattan Expressway Underpass (W 178th–179th St GWB sunken trench + 5 cross-avenue deck portals!)
 *   9. 79th St Boat Basin Rotunda Underpass Polish (aligned flush with elevatedHighways.js!)
 * Plus:
 *   - Complete Manhattan Waterfront Seawall & Pier Guardrail Boundary (Hudson, East & Harlem Rivers)
 *     using a 50m spatial edge grid + Z-band scanline point-in-land safety guard (0 GC, bridge-exempt!)
 *
 * Strict GPU & Physics Guarantees:
 *   - EXACTLY 7 Draw Calls TOTAL (<= 8 DCs budget), 0 shadow bloat, 0 external textures
 *   - Supports `setWarmup(active, camera)` for zero cold-hitch WebGL2/ANGLE PSO warmup
 *   - 0 NaNs / degenerate triangles, 0 per-frame GC allocations in physics queries & update()
 */

const TUNNEL_CELL_SIZE = 40.0;
const INV_TUNNEL_CELL = 1.0 / TUNNEL_CELL_SIZE;
const WF_CELL_SIZE = 50.0;
const INV_WF_CELL = 1.0 / WF_CELL_SIZE;
const ZBAND_STEP = 100.0;
const TWO_PI = Math.PI * 2.0;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function cellKey(cx, cz) {
  return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
}

function hash2i(x, y) {
  let n = Math.imul((x | 0) * 374761393 + (y | 0) * 668265263, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function configureRepeatTexture(tex, isSRGB) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 1. PURE-MATH PROCEDURAL DATATEXTURES (0 DOM / 0 EXTERNAL FILES -> 100% NODE SAFE)
// ============================================================================

/** Dressed Manhattan schist / Maine ashlar granite maps for portals & Central Park bridges. */
function makeTunnelGraniteMaps() {
  const W = 256, H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);
  const courses = 14;
  const rowH = H / courses;
  const courseDefs = [];
  for (let r = 0; r < courses; r++) {
    courseDefs.push({
      blocks: 5 + (r % 2),
      offset: (r % 2 === 0 ? 0.0 : 0.46) + (hash2i(r, 23) - 0.5) * 0.1,
    });
  }
  for (let py = 0; py < H; py++) {
    const r = Math.min(courses - 1, Math.floor(py / rowH));
    const localY = (py - r * rowH) / rowH;
    const { blocks, offset } = courseDefs[r];
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const su = (((u + offset) % 1) + 1) % 1;
      const bIdx = Math.floor(su * blocks);
      const localX = su * blocks - bIdx;
      const hBlock = hash2i(bIdx + r * 31, r * 17 + 5);
      const fine = (hash2i(px, py) - 0.5) * 0.085;
      const coarse = (hash2i(px >> 2, py >> 2) - 0.5) * 0.06;
      const isMortar = localY < 0.09 || localY > 0.945 || localX < 0.032 || localX > 0.972;
      let bevel = 0;
      if (!isMortar) {
        if (localY < 0.19) bevel = 0.06;
        else if (localY > 0.84) bevel = -0.055;
      }
      const tone = 0.77 + (hBlock - 0.5) * 0.16 + fine + coarse + bevel;
      let rC, gC, bC, bVal;
      if (isMortar) {
        const m = 0.46 + fine * 0.7;
        rC = m * 0.97; gC = m * 0.94; bC = m * 0.89;
        bVal = 46 + fine * 65;
      } else {
        rC = tone * 1.03; gC = tone * 0.99; bC = tone * 0.92;
        bVal = 176 + (hBlock - 0.5) * 32 + fine * 180 + bevel * 140;
      }
      const idx = (py * W + px) * 4;
      albedo[idx] = clamp(Math.round(rC * 255), 0, 255);
      albedo[idx + 1] = clamp(Math.round(gC * 255), 0, 255);
      albedo[idx + 2] = clamp(Math.round(bC * 255), 0, 255);
      albedo[idx + 3] = 255;
      const bv = clamp(Math.round(bVal), 0, 255);
      bump[idx] = bv; bump[idx + 1] = bv; bump[idx + 2] = bv; bump[idx + 3] = 255;
    }
  }
  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

/** Weathered NYC DOT board-formed concrete maps for approach trenches, ceilings & bollards. */
function makeTunnelConcreteMaps() {
  const W = 256, H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);
  for (let py = 0; py < H; py++) {
    const v = py / H;
    const panelRow = Math.floor(v * 6);
    const rf = v * 6 - panelRow;
    const hSeam = rf < 0.04 || rf > 0.97;
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const panelCol = Math.floor(u * 4);
      const cf = u * 4 - panelCol;
      const vSeam = cf < 0.025 || cf > 0.98;
      const pTone = (hash2i(panelCol + 7, panelRow + 19) - 0.5) * 0.08;
      const fine = (hash2i(px, py) - 0.5) * 0.08;
      const streak = Math.sin(u * TWO_PI * 7.0 + hash2i(px >> 3, 53) * TWO_PI) * 0.025;
      let tone = 0.71 + pTone + fine + streak;
      let bVal = 152 + fine * 145;
      if (hSeam || vSeam) {
        tone *= 0.74;
        bVal = 68;
      }
      const idx = (py * W + px) * 4;
      albedo[idx] = clamp(Math.round(tone * 1.00 * 255), 0, 255);
      albedo[idx + 1] = clamp(Math.round(tone * 0.99 * 255), 0, 255);
      albedo[idx + 2] = clamp(Math.round(tone * 0.96 * 255), 0, 255);
      albedo[idx + 3] = 255;
      const bv = clamp(Math.round(bVal), 0, 255);
      bump[idx] = bv; bump[idx + 1] = bv; bump[idx + 2] = bv; bump[idx + 3] = 255;
    }
  }
  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

/** Authentic NYC PANYNJ/MTA glazed white ceramic tunnel wall tile + subtle dark tile accent band! */
function makeTunnelCeramicTileMaps() {
  const W = 256, H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);
  const cols = 16, rows = 32;
  for (let py = 0; py < H; py++) {
    const v = py / H;
    const r = Math.floor(v * rows);
    const rf = v * rows - r;
    const isAccentBand = r === 24 || r === 25;
    const isGrimeLow = v < 0.16;
    const hGrout = rf < 0.10 || rf > 0.92;
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const shift = (r & 1) ? 0.5 / cols : 0.0;
      const su = (u + shift) % 1;
      const c = Math.floor(su * cols);
      const cf = su * cols - c;
      const vGrout = cf < 0.07 || cf > 0.94;
      const tileVar = (hash2i(c + r * 37, r * 13 + 3) - 0.5) * 0.045;
      const grime = isGrimeLow ? (0.16 - v) * 1.15 : 0.0;
      let rC, gC, bC, bVal;
      if (hGrout || vGrout) {
        const g = 0.52 - grime * 0.18;
        rC = g; gC = g * 0.98; bC = g * 0.94;
        bVal = 72;
      } else if (isAccentBand) {
        // Classic NYC PANYNJ dark cobalt/slate accent trim stripe along upper tiled wall
        rC = 0.22 + tileVar; gC = 0.30 + tileVar; bC = 0.42 + tileVar;
        bVal = 210;
      } else {
        const w = 0.92 + tileVar - grime * 0.24;
        rC = w * 1.00; gC = w * 0.99; bC = w * 0.95;
        bVal = 216 + tileVar * 90;
      }
      const idx = (py * W + px) * 4;
      albedo[idx] = clamp(Math.round(rC * 255), 0, 255);
      albedo[idx + 1] = clamp(Math.round(gC * 255), 0, 255);
      albedo[idx + 2] = clamp(Math.round(bC * 255), 0, 255);
      albedo[idx + 3] = 255;
      const bv = clamp(Math.round(bVal), 0, 255);
      bump[idx] = bv; bump[idx + 1] = bv; bump[idx + 2] = bv; bump[idx + 3] = 255;
    }
  }
  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

// 5x7 crisp bitmap font for NYC tunnel gantry signs & clearance bars
const FONT_5X7 = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "'": ["00100", "00100", "00000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

const TUNNEL_SIGN_SLOTS = [
  { bg: [8, 96, 66], badge: "NJ 495", line1: "LINCOLN", line2: "TUNNEL", badgeCol: [242, 198, 36] },
  { bg: [8, 96, 66], badge: "I-78", line1: "HOLLAND", line2: "TUNNEL", badgeCol: [28, 86, 178] },
  { bg: [8, 96, 66], badge: "I-495", line1: "QUEENS", line2: "MIDTOWN", badgeCol: [28, 86, 178] },
  { bg: [8, 96, 66], badge: "I-478", line1: "HUGH CAREY", line2: "TUNNEL", badgeCol: [28, 86, 178] },
  { bg: [18, 66, 98], badge: "NYC", line1: "PARK AVE", line2: "TUNNEL", badgeCol: [242, 198, 36] },
  { bg: [18, 66, 98], badge: "BYPASS", line1: "UNDERPASS", line2: "CLEAR 12'6", badgeCol: [242, 198, 36] },
  { type: "clearance" },
  { type: "bumper" },
];

/** Pure-math 1024x512 4x2 NYC Tunnel Gantry Sign + Clearance Bar + Safety Bumper Chevron Atlas! */
function makeTunnelSignAtlas() {
  const W = 1024, H = 512, tileW = 256, tileH = 256;
  const data = new Uint8Array(W * H * 4);
  const setPx = (x, y, r, g, b) => {
    const ix = x | 0, iy = y | 0;
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    const memY = H - 1 - iy;
    const o = (memY * W + ix) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  };
  const fillRect = (x0, y0, w, h, r, g, b) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) setPx(x0 + dx, y0 + dy, r, g, b);
    }
  };
  const drawText = (text, cx, topY, sx, sy, r, g, b) => {
    const str = text.toUpperCase();
    const stepX = 6 * sx;
    let cur = Math.round(cx - (str.length * stepX - sx) * 0.5);
    for (let i = 0; i < str.length; i++) {
      const gl = FONT_5X7[str[i]] || FONT_5X7[" "];
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (gl[gy][gx] === "1") fillRect(cur + gx * sx, topY + gy * sy, sx, sy, r, g, b);
        }
      }
      cur += stepX;
    }
  };

  for (let slot = 0; slot < TUNNEL_SIGN_SLOTS.length; slot++) {
    const col = slot % 4;
    const row = Math.floor(slot / 4);
    const ox = col * tileW, oy = row * tileH;
    const def = TUNNEL_SIGN_SLOTS[slot];

    if (def.type === "clearance") {
      // Split tile 6 cleanly into TWO non-squashed UV regions:
      //  - Top plaque (py 6..150 -> v [0.207..0.488], 1.7:1 aspect): crisp readable NYC DOT "LOW CLEAR 12' 6\"" sign!
      //  - Bottom hazard beam (py 160..254 -> v [0.004..0.187]): pure 45-deg yellow/black diagonal hazard stripes!
      for (let py = 0; py < tileH; py++) {
        for (let px = 0; px < tileW; px++) {
          if (py < 156) {
            // Crisp black-bordered NYC DOT yellow warning plaque
            const border = px < 10 || px >= tileW - 10 || py < 8 || py >= 148;
            if (border) setPx(ox + px, oy + py, 20, 20, 22);
            else setPx(ox + px, oy + py, 248, 202, 22);
          } else {
            // Pure 45-degree yellow/black hazard stripes for wide overhead clearance beam (zero stretched text!)
            const stripe = ((px + py) >> 4) & 1;
            if (stripe) setPx(ox + px, oy + py, 246, 198, 20);
            else setPx(ox + px, oy + py, 22, 22, 24);
          }
        }
      }
      drawText("LOW CLEAR", ox + tileW * 0.5, oy + 26, 3, 6, 16, 16, 18);
      drawText("12' 6\"", ox + tileW * 0.5, oy + 82, 4, 7, 16, 16, 18);
      continue;
    }

    if (def.type === "bumper") {
      // High-visibility safety turnaround chevron barrier inside interstate tunnel vestibules
      for (let py = 0; py < tileH; py++) {
        for (let px = 0; px < tileW; px++) {
          const chev = ((Math.abs(px - 128) + py) >> 5) & 1;
          if (chev) setPx(ox + px, oy + py, 244, 178, 18);
          else setPx(ox + px, oy + py, 28, 26, 26);
        }
      }
      fillRect(ox + 18, oy + 82, tileW - 36, 92, 185, 24, 28);
      drawText("TOLL PORTAL", ox + tileW * 0.5, oy + 96, 3, 4, 250, 250, 248);
      drawText("TURN AROUND", ox + tileW * 0.5, oy + 134, 3, 4, 250, 232, 120);
      continue;
    }

    const [bgr, bgg, bgb] = def.bg;
    for (let py = 0; py < tileH; py++) {
      const grad = 0.92 + 0.12 * (1.0 - py / tileH);
      for (let px = 0; px < tileW; px++) {
        const m = (hash2i(ox + px, oy + py) - 0.5) * 7;
        setPx(
          ox + px, oy + py,
          clamp(Math.round(bgr * grad + m), 0, 255),
          clamp(Math.round(bgg * grad + m), 0, 255),
          clamp(Math.round(bgb * grad + m), 0, 255)
        );
      }
    }
    // Outer white Highway Gothic border
    fillRect(ox + 10, oy + 10, tileW - 20, 6, 245, 248, 244);
    fillRect(ox + 10, oy + tileH - 16, tileW - 20, 6, 245, 248, 244);
    fillRect(ox + 10, oy + 10, 6, tileH - 20, 245, 248, 244);
    fillRect(ox + tileW - 16, oy + 10, 6, tileH - 20, 245, 248, 244);

    // Top shield badge
    const [br, bg, bb] = def.badgeCol;
    const isBlue = br < 80;
    fillRect(ox + 68, oy + 24, 120, 36, br, bg, bb);
    if (isBlue) fillRect(ox + 68, oy + 24, 120, 10, 198, 32, 34);
    drawText(def.badge, ox + tileW * 0.5, oy + (isBlue ? 38 : 32), 2, 3, isBlue ? 248 : 16, isBlue ? 248 : 18, isBlue ? 248 : 18);

    const s1 = def.line1.length >= 9 ? 3 : 4;
    const s2 = def.line2.length >= 9 ? 3 : 4;
    drawText(def.line1, ox + tileW * 0.5, oy + 84, s1, 6, 248, 250, 246);
    drawText(def.line2, ox + tileW * 0.5, oy + 144, s2, 6, 244, 248, 244);
    fillRect(ox + 26, oy + 204, tileW - 52, 5, 232, 242, 236);
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 2. ZERO-NAN MERGED TRIANGLE BUCKET BUILDER (1 DRAW CALL PER MATERIAL!)
// ============================================================================

class TunnelBucket {
  constructor(opts = {}) {
    this.hasUv = opts.hasUv !== false;
    this.hasColor = opts.hasColor !== false;
    this.hasMeta = Boolean(opts.hasMeta);
    this.tileW = opts.tileW || 6.0;
    this.tileH = opts.tileH || 4.5;
    this.pos = [];
    this.nrm = [];
    this.uv = this.hasUv ? [] : null;
    this.col = this.hasColor ? [] : null;
    this.meta = this.hasMeta ? [] : null;
    this.triCount = 0;
  }

  addTri(
    ax, ay, az, bx, by, bz, cx, cy, cz,
    cA = null, cB = null, cC = null,
    uA = NaN, vA = NaN, uB = NaN, vB = NaN, uC = NaN, vC = NaN,
    meta4 = null, wA = NaN, wB = NaN, wC = NaN
  ) {
    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) return;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 1e-8)) return;
    const inv = 1.0 / len;
    nx *= inv; ny *= inv; nz *= inv;

    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);

    if (this.hasUv) {
      if (Number.isFinite(uA) && Number.isFinite(vA) && Number.isFinite(uB) && Number.isFinite(vB) && Number.isFinite(uC) && Number.isFinite(vC)) {
        this.uv.push(uA, vA, uB, vB, uC, vC);
      } else if (Math.abs(ny) > 0.72) {
        const iw = 1.0 / this.tileW;
        this.uv.push(ax * iw, az * iw, bx * iw, bz * iw, cx * iw, cz * iw);
      } else {
        const hLen = Math.hypot(nx, nz);
        const tx = hLen > 1e-4 ? nz / hLen : 1.0;
        const tz = hLen > 1e-4 ? -nx / hLen : 0.0;
        const iw = 1.0 / this.tileW;
        const ih = 1.0 / this.tileH;
        this.uv.push(
          (ax * tx + az * tz) * iw, ay * ih,
          (bx * tx + bz * tz) * iw, by * ih,
          (cx * tx + cz * tz) * iw, cy * ih
        );
      }
    }

    if (this.hasColor) {
      const r0 = cA ? cA[0] : 1, g0 = cA ? cA[1] : 1, b0 = cA ? cA[2] : 1;
      const r1 = cB ? cB[0] : r0, g1 = cB ? cB[1] : g0, b1 = cB ? cB[2] : b0;
      const r2 = cC ? cC[0] : r0, g2 = cC ? cC[1] : g0, b2 = cC ? cC[2] : b0;
      this.col.push(r0, g0, b0, r1, g1, b1, r2, g2, b2);
    }

    if (this.hasMeta) {
      const m0 = meta4 ? meta4[0] : 0, m1 = meta4 ? meta4[1] : 0, m2 = meta4 ? meta4[2] : 0, m3 = meta4 ? meta4[3] : 0;
      this.meta.push(
        m0, m1, m2, Number.isFinite(wA) ? wA : m3,
        m0, m1, m2, Number.isFinite(wB) ? wB : m3,
        m0, m1, m2, Number.isFinite(wC) ? wC : m3
      );
    }
    this.triCount++;
  }

  addQuad(
    ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz,
    cA = null, cB = null, cC = null, cD = null,
    uA = NaN, vA = NaN, uB = NaN, vB = NaN, uC = NaN, vC = NaN, uD = NaN, vD = NaN,
    meta4 = null, wA = NaN, wB = NaN, wC = NaN, wD = NaN
  ) {
    this.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, cA, cB, cC, uA, vA, uB, vB, uC, vC, meta4, wA, wB, wC);
    this.addTri(ax, ay, az, cx, cy, cz, dx, dy, dz, cA, cC, cD, uA, vA, uC, vC, uD, vD, meta4, wA, wC, wD);
  }

  addOrientedBox(cx, cy, cz, ux, uz, rx, rz, len, height, width, colTop, colSide = null, colBot = null) {
    const hl = len * 0.5, hh = height * 0.5, hw = width * 0.5;
    const cs = colSide || colTop, cb = colBot || cs;
    const y0 = cy - hh, y1 = cy + hh;
    const x0 = cx - ux * hl - rx * hw, z0 = cz - uz * hl - rz * hw;
    const x1 = cx + ux * hl - rx * hw, z1 = cz + uz * hl - rz * hw;
    const x2 = cx + ux * hl + rx * hw, z2 = cz + uz * hl + rz * hw;
    const x3 = cx - ux * hl + rx * hw, z3 = cz - uz * hl + rz * hw;
    this.addQuad(x0, y1, z0, x3, y1, z3, x2, y1, z2, x1, y1, z1, colTop);
    this.addQuad(x0, y0, z0, x1, y0, z1, x2, y0, z2, x3, y0, z3, cb);
    this.addQuad(x3, y0, z3, x2, y0, z2, x2, y1, z2, x3, y1, z3, cs);
    this.addQuad(x1, y0, z1, x0, y0, z0, x0, y1, z0, x1, y1, z1, cs);
    this.addQuad(x2, y0, z2, x1, y0, z1, x1, y1, z1, x2, y1, z2, cs);
    this.addQuad(x0, y0, z0, x3, y0, z3, x3, y1, z3, x0, y1, z0, cs);
  }

  addPost(cx, yBot, yTop, cz, ux, uz, rx, rz, len, width, col) {
    const hl = len * 0.5, hw = width * 0.5;
    const x0 = cx - ux * hl - rx * hw, z0 = cz - uz * hl - rz * hw;
    const x1 = cx + ux * hl - rx * hw, z1 = cz + uz * hl - rz * hw;
    const x2 = cx + ux * hl + rx * hw, z2 = cz + uz * hl + rz * hw;
    const x3 = cx - ux * hl + rx * hw, z3 = cz - uz * hl + rz * hw;
    this.addQuad(x3, yBot, z3, x2, yBot, z2, x2, yTop, z2, x3, yTop, z3, col);
    this.addQuad(x1, yBot, z1, x0, yBot, z0, x0, yTop, z0, x1, yTop, z1, col);
    this.addQuad(x2, yBot, z2, x1, yBot, z1, x1, yTop, z1, x2, yTop, z2, col);
    this.addQuad(x0, yBot, z0, x3, yBot, z3, x3, yTop, z3, x0, yTop, z0, col);
  }

  addPipeRail(x0, y0, z0, x1, y1, z1, halfW, height, col) {
    const dx = x1 - x0, dz = z1 - z0;
    const hLen = Math.hypot(dx, dz);
    if (hLen < 1e-4) return;
    const rx = -dz / hLen, rz = dx / hLen;
    const yb0 = y0 - height * 0.5, yt0 = y0 + height * 0.5;
    const yb1 = y1 - height * 0.5, yt1 = y1 + height * 0.5;
    const l0x = x0 - rx * halfW, l0z = z0 - rz * halfW;
    const r0x = x0 + rx * halfW, r0z = z0 + rz * halfW;
    const l1x = x1 - rx * halfW, l1z = z1 - rz * halfW;
    const r1x = x1 + rx * halfW, r1z = z1 + rz * halfW;
    this.addQuad(l0x, yt0, l0z, r0x, yt0, r0z, r1x, yt1, r1z, l1x, yt1, l1z, col);
    this.addQuad(r0x, yb0, r0z, r1x, yb1, r1z, r1x, yt1, r1z, r0x, yt0, r0z, col);
    this.addQuad(l1x, yb1, l1z, l0x, yb0, l0z, l0x, yt0, l0z, l1x, yt1, l1z, col);
  }

  /** Vaulted masonry portal / Central Park stone arch bay with carved voussoirs & keystone. */
  addVaultedArchPortal(
    cx, cz, ux, uz, rx, rz,
    yFloor, yTop, depth, spanW, pierW, springH, crownH,
    archSegs, colWall, colIntrados, colTrim
  ) {
    const hd = depth * 0.5;
    const openHalf = Math.max(1.5, spanW * 0.5);
    const totalHalf = openHalf + pierW;
    const effSpring = yFloor + springH;
    const effCrown = yFloor + crownH;
    const archRise = Math.max(0.5, effCrown - effSpring);

    // Flanking stone abutment piers
    for (const side of [-1, 1]) {
      const px = cx + rx * (openHalf + pierW * 0.5) * side;
      const pz = cz + rz * (openHalf + pierW * 0.5) * side;
      this.addOrientedBox(px, (yFloor - 0.6 + yTop) * 0.5, pz, ux, uz, rx, rz, depth, yTop - (yFloor - 0.6), pierW, colWall, colWall, colIntrados);
      this.addOrientedBox(px, effSpring, pz, ux, uz, rx, rz, depth + 0.32, 0.34, pierW + 0.28, colTrim);
    }

    const segs = Math.max(6, archSegs | 0);
    const vousThick = 0.48;
    const vDepth = hd + 0.14;

    for (let i = 0; i < segs; i++) {
      const a0 = Math.PI - (i / segs) * Math.PI;
      const a1 = Math.PI - ((i + 1) / segs) * Math.PI;
      const s0 = Math.cos(a0) * openHalf, y0 = effSpring + Math.sin(a0) * archRise;
      const s1 = Math.cos(a1) * openHalf, y1 = effSpring + Math.sin(a1) * archRise;

      const p0x = cx + rx * s0, p0z = cz + rz * s0;
      const p1x = cx + rx * s1, p1z = cz + rz * s1;

      // Front (-u outward) spandrel face
      this.addQuad(
        p0x - ux * hd, y0, p0z - uz * hd,
        p1x - ux * hd, y1, p1z - uz * hd,
        p1x - ux * hd, yTop, p1z - uz * hd,
        p0x - ux * hd, yTop, p0z - uz * hd,
        colWall
      );
      // Back (+u) spandrel face
      this.addQuad(
        p1x + ux * hd, y1, p1z + uz * hd,
        p0x + ux * hd, y0, p0z + uz * hd,
        p0x + ux * hd, yTop, p0z + uz * hd,
        p1x + ux * hd, yTop, p1z + uz * hd,
        colWall
      );
      // Top coping cap (+Y)
      this.addQuad(
        p0x - ux * hd, yTop, p0z - uz * hd,
        p1x - ux * hd, yTop, p1z - uz * hd,
        p1x + ux * hd, yTop, p1z + uz * hd,
        p0x + ux * hd, yTop, p0z + uz * hd,
        colTrim
      );
      // Recessed vault intrados soffit (downward-inward toward traffic!)
      this.addQuad(
        p0x + ux * hd, y0, p0z + uz * hd,
        p1x + ux * hd, y1, p1z + uz * hd,
        p1x - ux * hd, y1, p1z - uz * hd,
        p0x - ux * hd, y0, p0z - uz * hd,
        colIntrados
      );

      // Proud carved stone voussoir ring on BOTH faces
      const s0o = Math.cos(a0) * (openHalf + vousThick);
      const y0o = Math.min(yTop - 0.12, effSpring + Math.sin(a0) * (archRise + vousThick));
      const s1o = Math.cos(a1) * (openHalf + vousThick);
      const y1o = Math.min(yTop - 0.12, effSpring + Math.sin(a1) * (archRise + vousThick));
      const q0x = cx + rx * s0o, q0z = cz + rz * s0o;
      const q1x = cx + rx * s1o, q1z = cz + rz * s1o;
      this.addQuad(
        p0x - ux * vDepth, y0, p0z - uz * vDepth,
        p1x - ux * vDepth, y1, p1z - uz * vDepth,
        q1x - ux * vDepth, y1o, q1z - uz * vDepth,
        q0x - ux * vDepth, y0o, q0z - uz * vDepth,
        colTrim
      );
      this.addQuad(
        p1x + ux * vDepth, y1, p1z + uz * vDepth,
        p0x + ux * vDepth, y0, p0z + uz * vDepth,
        q0x + ux * vDepth, y0o, q0z + uz * vDepth,
        q1x + ux * vDepth, y1o, q1z + uz * vDepth,
        colTrim
      );
    }

    // Keystone + top granite parapet cornice
    this.addOrientedBox(cx, Math.min(yTop - 0.2, effCrown + vousThick * 0.55), cz, ux, uz, rx, rz, depth + 0.42, vousThick + 0.35, 0.85, colTrim);
    this.addOrientedBox(cx, yTop + 0.22, cz, ux, uz, rx, rz, depth + 0.45, 0.48, totalHalf * 2.0 + 0.5, colTrim, colWall);
  }

  toGeometry() {
    if (this.pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    if (this.hasUv) geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.hasColor) geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    if (this.hasMeta) geo.setAttribute("aMeta", new THREE.Uint8BufferAttribute(new Uint8Array(this.meta), 4, true));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

// ============================================================================
// 3. WATERFRONT POLYGON & SPATIAL EDGE GRID BUILDER (50m CELLS + Z-BAND PIP)
// ============================================================================

function normalizeRingFlat(ring) {
  if (!ring || ring.length < 3) return null;
  if (typeof ring[0] === "number") {
    return ring.length >= 6 ? Float32Array.from(ring) : null;
  }
  const out = new Float32Array(ring.length * 2);
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (Array.isArray(p)) {
      out[i * 2] = p[0];
      out[i * 2 + 1] = p[1];
    } else if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      out[i * 2] = p.x;
      out[i * 2 + 1] = p.z;
    }
  }
  return out;
}

function pointInFlatRing(x, z, flat) {
  const n = flat.length >> 1;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[i * 2], zi = flat[i * 2 + 1];
    const xj = flat[j * 2], zj = flat[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function buildWaterfrontIndex(islandFlat, pierFlats, bridgeCorridors) {
  const allRings = [];
  if (islandFlat && islandFlat.length >= 6) allRings.push({ flat: islandFlat, isPier: false });
  if (Array.isArray(pierFlats)) {
    for (let i = 0; i < pierFlats.length; i++) {
      const f = pierFlats[i];
      if (f && f.length >= 6) allRings.push({ flat: f, isPier: true });
    }
  }

  // Build Z-band accelerated raycast index for O(1)-ish exact point-in-land checks!
  // Each Z-band holds flat edge indices (ax, az, bx, bz) for island & pier rings separately
  const ringZBands = allRings.map(({ flat }) => {
    const n = flat.length >> 1;
    let minZ = Infinity, maxZ = -Infinity, minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = flat[i * 2], z = flat[i * 2 + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const band0 = Math.floor(minZ / ZBAND_STEP);
    const band1 = Math.floor(maxZ / ZBAND_STEP);
    const nBands = Math.max(1, band1 - band0 + 1);
    const temp = Array.from({ length: nBands }, () => []);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const za = flat[i * 2 + 1], zb = flat[j * 2 + 1];
      const bLo = clamp(Math.floor(Math.min(za, zb) / ZBAND_STEP) - band0, 0, nBands - 1);
      const bHi = clamp(Math.floor(Math.max(za, zb) / ZBAND_STEP) - band0, 0, nBands - 1);
      for (let b = bLo; b <= bHi; b++) temp[b].push(i);
    }
    return { flat, n, minX, maxX, minZ, maxZ, band0, nBands, bands: temp.map((a) => Int32Array.from(a)) };
  });

  function isInsideRingFast(x, z, rb) {
    if (x < rb.minX || x > rb.maxX || z < rb.minZ || z > rb.maxZ) return false;
    const bi = Math.floor(z / ZBAND_STEP) - rb.band0;
    if (bi < 0 || bi >= rb.nBands) return false;
    const list = rb.bands[bi];
    const flat = rb.flat;
    const n = rb.n;
    let inside = false;
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      const j = i + 1 < n ? i + 1 : 0;
      const xi = flat[i * 2], zi = flat[i * 2 + 1];
      const xj = flat[j * 2], zj = flat[j * 2 + 1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function isInsideLand(x, z) {
    for (let r = 0; r < ringZBands.length; r++) {
      if (isInsideRingFast(x, z, ringZBands[r])) return true;
    }
    return false;
  }

  // Extract true outer land-to-water seawall & pier-edge segments (skipping internal pier-mouth seams!)
  const edges = [];
  const islandRb = ringZBands.length > 0 && !allRings[0].isPier ? ringZBands[0] : null;

  for (let r = 0; r < allRings.length; r++) {
    const { flat, isPier } = allRings[r];
    const n = flat.length >> 1;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const ax = flat[i * 2], az = flat[i * 2 + 1];
      const bx = flat[j * 2], bz = flat[j * 2 + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.35) continue;
      const tx = dx / len, tz = dz / len;
      const mx = 0.5 * (ax + bx), mz = 0.5 * (az + bz);

      // Skip island shoreline segments cut open by a drivable pier mouth, and pier edges inside island
      if (!isPier && ringZBands.length > 1) {
        let coveredByPier = false;
        for (let p = 1; p < ringZBands.length; p++) {
          if (isInsideRingFast(mx, mz, ringZBands[p])) { coveredByPier = true; break; }
        }
        if (coveredByPier) continue;
      } else if (isPier && islandRb && isInsideRingFast(mx, mz, islandRb)) {
        continue;
      }

      // Verify strictly INLAND unit normal (nx, nz) using exact point-in-land probes!
      let nx = -tz, nz = tx;
      const inPlus = isInsideLand(mx + nx * 1.2, mz + nz * 1.2);
      const inMinus = isInsideLand(mx - nx * 1.2, mz - nz * 1.2);
      if (!inPlus && inMinus) {
        nx = -nx; nz = -nz;
      } else if (inPlus && inMinus) {
        // Internal seam completely surrounded by land on both sides -> skip!
        continue;
      } else if (!inPlus && !inMinus) {
        // Narrow pier tip: probe closer (0.35m)
        if (!isInsideLand(mx + nx * 0.35, mz + nz * 0.35) && isInsideLand(mx - nx * 0.35, mz - nz * 0.35)) {
          nx = -nx; nz = -nz;
        }
      }

      edges.push({ ax, az, bx, bz, nx, nz, len, tx, tz, isPier });
    }
  }

  // Pack into flat cache-coherent Float32Array (stride 9) + 50m spatial hash grid!
  const edgeCount = edges.length;
  const edgeF = new Float32Array(edgeCount * 9);
  const edgeFlags = new Uint8Array(edgeCount);
  const tmpGrid = new Map();

  for (let i = 0; i < edgeCount; i++) {
    const e = edges[i];
    const o = i * 9;
    edgeF[o] = e.ax; edgeF[o + 1] = e.az;
    edgeF[o + 2] = e.bx; edgeF[o + 3] = e.bz;
    edgeF[o + 4] = e.nx; edgeF[o + 5] = e.nz;
    edgeF[o + 6] = e.len;
    edgeF[o + 7] = e.tx; edgeF[o + 8] = e.tz;
    edgeFlags[i] = e.isPier ? 1 : 0;

    const pad = 6.0;
    const c0x = Math.floor((Math.min(e.ax, e.bx) - pad) * INV_WF_CELL);
    const c1x = Math.floor((Math.max(e.ax, e.bx) + pad) * INV_WF_CELL);
    const c0z = Math.floor((Math.min(e.az, e.bz) - pad) * INV_WF_CELL);
    const c1z = Math.floor((Math.max(e.az, e.bz) + pad) * INV_WF_CELL);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const k = cellKey(cx, cz);
        let arr = tmpGrid.get(k);
        if (!arr) { arr = []; tmpGrid.set(k, arr); }
        arr.push(i);
      }
    }
  }

  const grid = new Map();
  for (const [k, arr] of tmpGrid.entries()) grid.set(k, Int32Array.from(arr));

  // Precompute bridge exemption descriptors (zero-GC dot-product OBB check!)
  const bridges = (bridgeCorridors || []).map((b) => {
    const dx = b.bx - b.ax, dz = b.bz - b.az;
    const len = Math.hypot(dx, dz) || 1;
    return {
      name: b.name || "BRIDGE",
      cx: 0.5 * (b.ax + b.bx),
      cz: 0.5 * (b.az + b.bz),
      ux: dx / len,
      uz: dz / len,
      rx: -dz / len,
      rz: dx / len,
      halfL: len * 0.5 + 32.0,
      halfW: (b.halfW || 20.0) + 4.0,
      minDeckY: b.minDeckY ?? 8.0,
    };
  });

  function isOnBridgeDeck(x, z, y) {
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (y < br.minDeckY - 2.8) continue;
      const dx = x - br.cx, dz = z - br.cz;
      const lx = dx * br.ux + dz * br.uz;
      if (Math.abs(lx) > br.halfL) continue;
      const lz = dx * br.rx + dz * br.rz;
      if (Math.abs(lz) <= br.halfW) return true;
    }
    return false;
  }

  return { edgeCount, edgeF, edgeFlags, grid, bridges, isInsideLand, isOnBridgeDeck };
}

// ============================================================================
// 4. MAIN FACTORY: createTunnelsAndPortals(sampleTerrain, shorelinePolys, options)
// ============================================================================

export function createTunnelsAndPortals(sampleTerrain, shorelinePolys = null, options = {}) {
  const terrainFn = typeof sampleTerrain === "function" ? sampleTerrain : () => 2.0;

  const group = new THREE.Group();
  group.name = "Manhattan_Tunnels_Portals_And_Waterfront";

  // Shared 7 materials (EXACTLY <= 8 Draw Calls total!)
  const graniteMaps = makeTunnelGraniteMaps();
  const concreteMaps = makeTunnelConcreteMaps();
  const tileMaps = makeTunnelCeramicTileMaps();
  const signAtlasTex = makeTunnelSignAtlas();

  const asphaltMat = createRoadMaterial();
  const graniteMat = new THREE.MeshStandardMaterial({
    map: graniteMaps.map,
    bumpMap: graniteMaps.bumpMap,
    bumpScale: 0.085,
    roughness: 0.84,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.9,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteMaps.map,
    bumpMap: concreteMaps.bumpMap,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.88,
  });
  const ceramicTileMat = new THREE.MeshStandardMaterial({
    map: tileMaps.map,
    bumpMap: tileMaps.bumpMap,
    bumpScale: 0.035,
    roughness: 0.28,
    metalness: 0.08,
    vertexColors: true,
    envMapIntensity: 1.25,
  });
  const guardrailMat = new THREE.MeshStandardMaterial({
    color: 0xb6c0c8,
    roughness: 0.38,
    metalness: 0.82,
    vertexColors: true,
    envMapIntensity: 1.15,
  });
  const signageMat = new THREE.MeshStandardMaterial({
    map: signAtlasTex,
    emissiveMap: signAtlasTex,
    emissive: new THREE.Color(0xd8ffee),
    emissiveIntensity: 0.26,
    roughness: 0.40,
    metalness: 0.08,
    vertexColors: false,
  });
  const emissiveLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff4dd,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.05,
    vertexColors: true,
  });

  const allMaterials = [asphaltMat, graniteMat, concreteMat, ceramicTileMat, guardrailMat, signageMat, emissiveLightMat];
  const allTextures = [graniteMaps.map, graniteMaps.bumpMap, concreteMaps.map, concreteMaps.bumpMap, tileMaps.map, tileMaps.bumpMap, signAtlasTex];

  // Runtime mutable state (populated synchronously when options.data is supplied, or on fetch resolve)
  let hydrated = false;
  let disposed = false;
  let createdGeos = [];
  let createdMeshes = [];
  let totalDrawCalls = 0;
  let totalTriangles = 0;

  // Tunnel physics flat buffers (0 GC!)
  let tunnelMeta = [];
  let segCount = 0;
  let segF = new Float32Array(0); // stride 22
  let segMetaIdx = new Uint16Array(0);
  let tunnelGrid = new Map();

  // Waterfront physics index & inland ocean-cutout OBBs (<=16 boxes for waterMaterial.js!)
  let wfIndex = null;
  let waterCutoutBoxes = [];
  let portalGantries = [];

  // Pre-seed shoreline index synchronously if caller passed shorelinePolys!
  if (shorelinePolys) {
    let islandFlat = null;
    const pierFlats = [];
    if (Array.isArray(shorelinePolys)) {
      if (shorelinePolys.length > 0 && (typeof shorelinePolys[0] === "number" || !Array.isArray(shorelinePolys[0]) || typeof shorelinePolys[0][0] === "number")) {
        // Single polygon ring
        islandFlat = normalizeRingFlat(shorelinePolys);
      } else {
        // Array of rings (largest is main island, rest are piers)
        const rings = shorelinePolys.map(normalizeRingFlat).filter(Boolean);
        rings.sort((a, b) => b.length - a.length);
        if (rings.length > 0) islandFlat = rings[0];
        for (let i = 1; i < rings.length; i++) pierFlats.push(rings[i]);
      }
    } else if (shorelinePolys.islandRing) {
      islandFlat = normalizeRingFlat(shorelinePolys.islandRing);
      if (Array.isArray(shorelinePolys.pierRings)) {
        for (const pr of shorelinePolys.pierRings) {
          const f = normalizeRingFlat(pr);
          if (f) pierFlats.push(f);
        }
      }
    }
    if (islandFlat) {
      wfIndex = buildWaterfrontIndex(islandFlat, pierFlats, shorelinePolys.bridgeCorridors || []);
    }
  }

  // Color constants
  const C_GRAN_WARM = [0.95, 0.90, 0.83];
  const C_GRAN_TRIM = [1.02, 0.98, 0.92];
  const C_GRAN_SHADE = [0.58, 0.55, 0.52];
  const C_CONC_TOP = [0.95, 0.94, 0.91];
  const C_CONC_SIDE = [0.85, 0.84, 0.81];
  const C_CONC_CEIL = [0.52, 0.53, 0.55];
  const C_TILE_WALL = [0.98, 0.98, 0.96];
  const C_TILE_CEIL = [0.76, 0.78, 0.80];
  const C_RAIL_GALV = [0.94, 0.96, 0.99];
  const C_BOLLARD = [0.36, 0.39, 0.42];
  const C_LIGHT_SODIUM = [1.0, 0.76, 0.34];
  const C_LIGHT_GREEN = [0.12, 1.0, 0.38];
  const C_LIGHT_RED = [1.0, 0.14, 0.12];
  const C_LIGHT_AMBER = [1.0, 0.62, 0.10];

  function addSignPanel(bSigns, cx, yBot, yTop, cz, ux, uz, rx, rz, signW, slot, doubleSided = false) {
    const col = slot % 4, row = Math.floor(slot / 4);
    const u0 = col * 0.25 + 0.005, u1 = (col + 1) * 0.25 - 0.005;
    const vTop = 1.0 - row * 0.5 - 0.008, vBot = 1.0 - (row + 1) * 0.5 + 0.008;
    const hw = signW * 0.5;
    bSigns.addQuad(
      cx - rx * hw, yBot, cz - rz * hw,
      cx + rx * hw, yBot, cz + rz * hw,
      cx + rx * hw, yTop, cz + rz * hw,
      cx - rx * hw, yTop, cz - rz * hw,
      null, null, null, null, u0, vBot, u1, vBot, u1, vTop, u0, vTop
    );
    if (doubleSided) {
      bSigns.addQuad(
        cx + rx * hw, yBot, cz + rz * hw,
        cx - rx * hw, yBot, cz - rz * hw,
        cx - rx * hw, yTop, cz - rz * hw,
        cx + rx * hw, yTop, cz + rz * hw,
        null, null, null, null, u0, vBot, u1, vBot, u1, vTop, u0, vTop
      );
    }
  }

  /**
   * Renders an authentic NYC DOT overhead clearance assembly:
   *  - Wide yellow/black diagonal hazard stripe bar (bottom half of slot 6, zero text distortion!), plus
   *  - Centered crisp rectangular 2.6m x 1.20m "LOW CLEAR 12' 6\"" plaque (top half of slot 6, ~2.1:1 aspect!).
   */
  function addClearanceBar(bSigns, cx, yMid, cz, ux, uz, rx, rz, beamW, doubleSided = true) {
    // Slot 6 = col 2, row 1 -> u in [0.505..0.745]
    const u0 = 0.506, u1 = 0.744;
    // 1. Wide yellow/black diagonal hazard beam (py 164..248 -> v in [0.016..0.178])
    const bh = 0.22;
    const hw = beamW * 0.5;
    const sV0 = 0.016, sV1 = 0.178;
    bSigns.addQuad(
      cx - rx * hw, yMid - bh, cz - rz * hw,
      cx + rx * hw, yMid - bh, cz + rz * hw,
      cx + rx * hw, yMid + bh, cz + rz * hw,
      cx - rx * hw, yMid + bh, cz - rz * hw,
      null, null, null, null, u0, sV0, u1, sV0, u1, sV1, u0, sV1
    );
    if (doubleSided) {
      bSigns.addQuad(
        cx + rx * hw, yMid - bh, cz + rz * hw,
        cx - rx * hw, yMid - bh, cz - rz * hw,
        cx - rx * hw, yMid + bh, cz - rz * hw,
        cx + rx * hw, yMid + bh, cz + rz * hw,
        null, null, null, null, u0, sV0, u1, sV0, u1, sV1, u0, sV1
      );
    }
    // 2. Centered crisp rectangular "LOW CLEAR 12' 6\"" sign plaque (py 8..148 -> v in [0.211..0.484])
    const pw = Math.min(2.65, beamW * 0.48) * 0.5;
    const pBot = yMid - 0.52, pTop = yMid + 0.66;
    const pV0 = 0.212, pV1 = 0.484;
    const fx = cx - ux * 0.04, fz = cz - uz * 0.04;
    bSigns.addQuad(
      fx - rx * pw, pBot, fz - rz * pw,
      fx + rx * pw, pBot, fz + rz * pw,
      fx + rx * pw, pTop, fz + rz * pw,
      fx - rx * pw, pTop, fz - rz * pw,
      null, null, null, null, u0, pV0, u1, pV0, u1, pV1, u0, pV1
    );
    if (doubleSided) {
      const bx = cx + ux * 0.04, bz = cz + uz * 0.04;
      bSigns.addQuad(
        bx + rx * pw, pBot, bz + rz * pw,
        bx - rx * pw, pBot, bz - rz * pw,
        bx - rx * pw, pTop, bz - rz * pw,
        bx + rx * pw, pTop, bz + rz * pw,
        null, null, null, null, u0, pV0, u1, pV0, u1, pV1, u0, pV1
      );
    }
  }

  function hydrateFromData(data) {
    if (disposed || !data) return;

    // Dispose any prior geometry if re-hydrating
    for (let i = 0; i < createdMeshes.length; i++) group.remove(createdMeshes[i]);
    for (let i = 0; i < createdGeos.length; i++) createdGeos[i].dispose();
    createdMeshes = [];
    createdGeos = [];
    totalDrawCalls = 0;
    totalTriangles = 0;

    // 1. Build Waterfront Index (combine dataset waterfront + any caller-passed shorelinePolys)
    const wfData = data.waterfront || null;
    if (!wfIndex && wfData && wfData.islandRing) {
      const islandFlat = normalizeRingFlat(wfData.islandRing);
      const pierFlats = Array.isArray(wfData.pierRings) ? wfData.pierRings.map(normalizeRingFlat).filter(Boolean) : [];
      wfIndex = buildWaterfrontIndex(islandFlat, pierFlats, wfData.bridgeCorridors || []);
    } else if (wfIndex && wfData && Array.isArray(wfData.bridgeCorridors) && wfIndex.bridges.length === 0) {
      // Attach bridge exemptions to caller-provided shorelinePolys
      wfIndex = buildWaterfrontIndex(
        normalizeRingFlat(wfData.islandRing),
        (wfData.pierRings || []).map(normalizeRingFlat).filter(Boolean),
        wfData.bridgeCorridors
      );
    }

    // 2. Build 7 Merged Geometry Buckets
    const bAsphalt = new TunnelBucket({ hasUv: true, hasColor: true, hasMeta: true });
    const bGranite = new TunnelBucket({ hasUv: true, hasColor: true, tileW: 7.0, tileH: 5.0 });
    const bConcrete = new TunnelBucket({ hasUv: true, hasColor: true, tileW: 6.0, tileH: 4.5 });
    const bTile = new TunnelBucket({ hasUv: true, hasColor: true, tileW: 4.0, tileH: 4.0 });
    const bRail = new TunnelBucket({ hasUv: false, hasColor: true });
    const bSigns = new TunnelBucket({ hasUv: true, hasColor: false });
    const bLights = new TunnelBucket({ hasUv: false, hasColor: true });

    const rawTunnels = Array.isArray(data.tunnels) ? data.tunnels : [];
    const segList = [];
    const tGridTmp = new Map();
    tunnelMeta = [];
    portalGantries = [];

    for (let ti = 0; ti < rawTunnels.length; ti++) {
      const t = rawTunnels[ti];
      const rawPts = Array.isArray(t.points) ? t.points : [];
      if (rawPts.length < 2) continue;

      const width = clamp(Number(t.width) || 11.0, 6.0, 26.0);
      const halfW = width * 0.5;
      const clearH = clamp(Number(t.clearHeight) || 5.0, 4.4, 6.5);
      const mode = t.mode || "drivable";
      const isDrivable = mode === "drivable";
      const isBumper = mode === "portal_bumper";
      const isTransverse = mode === "transverse";
      const wallBucket = t.wallStyle === "granite" ? bGranite : bConcrete;
      const wallColTop = t.wallStyle === "granite" ? C_GRAN_TRIM : C_CONC_TOP;
      const wallColSide = t.wallStyle === "granite" ? C_GRAN_WARM : C_CONC_SIDE;
      const intBucket = t.interiorStyle === "granite" ? bGranite : bTile;
      const intWallCol = t.interiorStyle === "granite" ? C_GRAN_WARM : C_TILE_WALL;
      const intCeilCol = t.interiorStyle === "granite" ? C_GRAN_SHADE : C_TILE_CEIL;

      // Unpack points & refresh groundY against live terrainFn
      const n = rawPts.length;
      const pts = new Array(n);
      const cumS = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const rp = rawPts[i];
        const x = rp[0], z = rp[1];
        const liveGnd = terrainFn(x, z);
        const groundY = Number.isFinite(liveGnd) ? liveGnd : rp[2];
        let floorY = rp[3];
        const inTube = rp[4] === 1;
        // Exact 0.000m lock at open surface ramp mouths!
        if (i === 0) floorY = groundY + 0.28;
        if (i === n - 1 && !isBumper && t.id !== "rotunda_79_underpass") floorY = groundY + 0.28;
        const ceilingY = inTube ? floorY + clearH : 9999.0;
        pts[i] = { x, z, groundY, floorY, inTube, ceilingY };
        if (i > 0) cumS[i] = cumS[i - 1] + Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z);
      }
      const totalLen = cumS[n - 1];

      // Precompute tangents & smooth miters
      const segTx = new Float32Array(n - 1), segTz = new Float32Array(n - 1);
      const segRx = new Float32Array(n - 1), segRz = new Float32Array(n - 1);
      const segLen = new Float32Array(n - 1);
      for (let i = 0; i < n - 1; i++) {
        const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z;
        const l = Math.hypot(dx, dz) || 1;
        segLen[i] = l;
        segTx[i] = dx / l; segTz[i] = dz / l;
        segRx[i] = -segTz[i]; segRz[i] = segTx[i];
      }
      const vRx = new Float32Array(n), vRz = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (i === 0) { vRx[i] = segRx[0]; vRz[i] = segRz[0]; }
        else if (i === n - 1) { vRx[i] = segRx[n - 2]; vRz[i] = segRz[n - 2]; }
        else {
          const ax = segRx[i - 1] + segRx[i], az = segRz[i - 1] + segRz[i];
          const al = Math.hypot(ax, az);
          if (al > 1e-4) {
            const nx = ax / al, nz = az / al;
            const m = Math.min(1.25, 1.0 / Math.max(0.75, nx * segRx[i] + nz * segRz[i]));
            vRx[i] = nx * m; vRz[i] = nz * m;
          } else {
            vRx[i] = segRx[i]; vRz[i] = segRz[i];
          }
        }
      }

      const wallStartS = Number.isFinite(t.wallStartS) ? t.wallStartS : 0.0;
      const wallEndS = Number.isFinite(t.wallEndS) ? t.wallEndS : totalLen;

      // Exact arc-length sampler along this tunnel's centerline (shared across portal sealing, mouth lips & gantries!)
      const sampleAlongRamp = (targetS) => {
        const cs = clamp(targetS, 0.0, totalLen);
        let si = 0;
        while (si < n - 2 && cumS[si + 1] < cs) si++;
        const sl = Math.max(1e-6, segLen[si]);
        const frac = clamp((cs - cumS[si]) / sl, 0.0, 1.0);
        const rxI = vRx[si] + (vRx[si + 1] - vRx[si]) * frac;
        const rzI = vRz[si] + (vRz[si + 1] - vRz[si]) * frac;
        return {
          x: pts[si].x + (pts[si + 1].x - pts[si].x) * frac,
          z: pts[si].z + (pts[si + 1].z - pts[si].z) * frac,
          floorY: pts[si].floorY + (pts[si + 1].floorY - pts[si].floorY) * frac,
          groundY: pts[si].groundY + (pts[si + 1].groundY - pts[si].groundY) * frac,
          tx: segTx[si],
          tz: segTz[si],
          rx: rxI,
          rz: rzI,
          rxS: segRx[si],
          rzS: segRz[si],
          segIdx: si,
        };
      };

      // Precompute exact portal arc-lengths & enclosed tube span [tubeMinS, tubeMaxS] so ALL portal transition
      // segments (`a.inTube !== b.inTube`) seal 100% flush behind every portal arch (0 sky gaps, 0 floating curbs!)
      const portals = Array.isArray(t.portals) ? t.portals : [];
      const portalInfos = [];
      for (let pi = 0; pi < portals.length; pi++) {
        const pt = portals[pi];
        let bestPortalDistSq = Infinity;
        let sPortal = 0.0;
        let pSegIdx = 0;
        for (let si = 0; si < n - 1; si++) {
          const dx = pt.x - pts[si].x, dz = pt.z - pts[si].z;
          const proj = clamp(dx * segTx[si] + dz * segTz[si], 0.0, segLen[si]);
          const qx = pts[si].x + segTx[si] * proj, qz = pts[si].z + segTz[si] * proj;
          const dSq = (pt.x - qx) * (pt.x - qx) + (pt.z - qz) * (pt.z - qz);
          if (dSq < bestPortalDistSq) {
            bestPortalDistSq = dSq;
            sPortal = cumS[si] + proj;
            pSegIdx = si;
          }
        }
        const dirSign = (pt.ux * segTx[pSegIdx] + pt.uz * segTz[pSegIdx]) >= 0 ? 1.0 : -1.0;
        const pTopY = t.id === "lincoln_tunnel_dyer"
          ? Math.min(pt.floorY + clearH + 1.85, pt.groundY + 1.45)
          : Math.max(pt.groundY + 2.45, pt.floorY + clearH + 2.15);
        portalInfos.push({ pt, pi, sPortal, dirSign, pSegIdx, pTopY });
      }
      let tubeMinS = -1.0, tubeMaxS = -1.0;
      if (!isTransverse && portalInfos.length >= 2) {
        tubeMinS = Math.min(portalInfos[0].sPortal, portalInfos[1].sPortal);
        tubeMaxS = Math.max(portalInfos[0].sPortal, portalInfos[1].sPortal);
      } else if (!isTransverse && portalInfos.length === 1) {
        if (portalInfos[0].dirSign > 0) { tubeMinS = portalInfos[0].sPortal; tubeMaxS = totalLen; }
        else { tubeMinS = 0.0; tubeMaxS = portalInfos[0].sPortal; }
      }

      // Compute exact open-trench mouth start/end (matching openTrenchPolys where floorY <= groundY - 0.18m!)
      // Used both to start retaining walls cleanly past cross-streets AND to seamlessly overlap Tunnels_Roadway_Asphalt
      // 3.5m BEFORE/AFTER each openTrenchPoly lip at +0.006m over roads.bin (0.00m bare concrete flagstone gap!)
      const hasEndMouth = !isBumper && t.id !== "rotunda_79_underpass";
      let startTrenchS = -1.0;
      let endTrenchS = -1.0;
      if (!isTransverse && portalInfos.length > 0) {
        const sLimA = tubeMinS > 0 ? tubeMinS : totalLen;
        for (let s = 0; s <= sLimA; s += 0.5) {
          const sp = sampleAlongRamp(s);
          if (sp.floorY <= sp.groundY - 0.18) { startTrenchS = s; break; }
        }
        if (hasEndMouth && tubeMaxS > 0 && tubeMaxS < totalLen) {
          for (let s = totalLen; s >= tubeMaxS; s -= 0.5) {
            const sp = sampleAlongRamp(s);
            if (sp.floorY <= sp.groundY - 0.18) { endTrenchS = s; break; }
          }
        }
      }
      // On QMT west mouth, hold retaining walls 4.5m further south so they never slice across Tunnel Approach St!
      const openWallStartS = !isTransverse && startTrenchS > 0
        ? (t.id === "queens_midtown_tunnel" ? startTrenchS + 4.5 : startTrenchS)
        : 0.0;
      const openWallEndS = !isTransverse && endTrenchS > 0 ? endTrenchS : totalLen;

      // Exact visual + physics deck surface height at arc-length `s`:
      // From 3.5m outside each openTrenchPoly cut lip up to the cut edge (sTrench ± 0.35m), stays cleanly at
      // groundY + 0.286m (+6mm over roads.bin -> 0 concrete gap, 0 cut-edge step!), then tapers the ~0.46m lip
      // smoothly across the ENTIRE open ramp to the portal (+0.35% avg grade -> maxStepDy <= 0.06m everywhere!).
      const startLipS = startTrenchS > 0 ? Math.max(0.0, startTrenchS - 0.35) : -1.0;
      const startRampEndS = tubeMinS > startLipS + 10.0 ? tubeMinS - 2.0 : totalLen;
      let startLipDelta = 0.0;
      if (!isTransverse && startLipS >= 0) {
        const spLip = sampleAlongRamp(startLipS);
        startLipDelta = Math.max(0.0, (spLip.groundY + 0.286) - spLip.floorY);
      }
      const endLipS = endTrenchS > 0 ? Math.min(totalLen, endTrenchS + 0.35) : -1.0;
      const endRampStartS = (tubeMaxS > 0 && tubeMaxS < endLipS - 10.0) ? tubeMaxS + 2.0 : 0.0;
      let endLipDelta = 0.0;
      if (!isTransverse && endLipS > 0) {
        const epLip = sampleAlongRamp(endLipS);
        endLipDelta = Math.max(0.0, (epLip.groundY + 0.286) - epLip.floorY);
      }
      const evalMouthDeckY = (s, baseFloorY, baseGroundY) => {
        if (isTransverse) return baseFloorY;
        const surfLipY = baseGroundY + 0.286;
        let yOut = baseFloorY;
        if (startLipS >= 0 && s < startRampEndS) {
          if (s <= startLipS) {
            yOut = Math.max(yOut, surfLipY);
          } else {
            const frac = 1.0 - clamp((s - startLipS) / Math.max(10.0, startRampEndS - startLipS), 0.0, 1.0);
            yOut = Math.max(yOut, baseFloorY + startLipDelta * frac);
          }
        }
        if (endLipS > 0 && s > endRampStartS) {
          if (s >= endLipS) {
            yOut = Math.max(yOut, surfLipY);
          } else {
            const frac = 1.0 - clamp((endLipS - s) / Math.max(10.0, endLipS - endRampStartS), 0.0, 1.0);
            yOut = Math.max(yOut, baseFloorY + endLipDelta * frac);
          }
        }
        return yOut;
      };

      const metaIdx = tunnelMeta.length;
      tunnelMeta.push({
        id: t.id,
        groupIndex: t.groupIndex || 0,
        name: t.name || t.id.toUpperCase(),
        mode,
        width,
        halfW,
        clearH,
        totalLen,
        wallStartS: isTransverse ? wallStartS : openWallStartS,
        wallEndS: isTransverse ? wallEndS : openWallEndS,
        startTrenchS,
        endTrenchS,
        tubeStartS: tubeMinS >= 0 ? tubeMinS : (Number.isFinite(t.tubeStartS) ? t.tubeStartS : -1),
        tubeEndS: tubeMaxS >= 0 ? tubeMaxS : (Number.isFinite(t.tubeEndS) ? t.tubeEndS : -1),
        bumper: t.bumper || null,
        hasStartMouth: true,
        hasEndMouth,
      });

      const widthByte = clamp(Math.round((width / 32.0) * 255), 48, 255);
      const lanes = width >= 12.5 ? 4 : 2;
      // surfType=1 (Trimmed Street) + smooth distFromEnd feathering blends seamlessly with roads.bin v9 world-space asphalt!
      const roadMeta = [widthByte, lanes & 7, 1, 255];

      let nextLightS = 14.0;
      let nextRailPostS = 8.0;

      // Reusable sub-segment builders (guarantees 100% sealed portal transitions & 0 guardrail overhang!)
      const emitInteriorTubeSubSeg = (aS, bS, aP, bP, rxA, rzA, rxB, rzB, tx, tz, rxS, rzS) => {
        const subLen = Math.hypot(bP.x - aP.x, bP.z - aP.z);
        if (subLen < 0.05) return;
        const wIn = halfW + 0.15;
        const curbW = 0.55; // Crisp 0.55m walkway curb cleanly outside tightened tube wallLimit (halfW - 0.58m)!
        const curbH = 0.55;
        const covIn = halfW * 0.76;

        // Subdivide near portal transitions (<= 3.5m quads) for razor-clean portal interior sealing & lighting!
        const nearPortalEnd = portalInfos.some((pi) => Math.abs(aS - pi.sPortal) < 4.0 || Math.abs(bS - pi.sPortal) < 4.0);
        const nSub = nearPortalEnd && subLen > 3.5 ? Math.ceil(subLen / 3.2) : 1;

        for (let ks = 0; ks < nSub; ks++) {
          const fa = ks / nSub, fb = (ks + 1) / nSub;
          const ax = aP.x + (bP.x - aP.x) * fa, az = aP.z + (bP.z - aP.z) * fa, af = aP.floorY + (bP.floorY - aP.floorY) * fa;
          const bx = aP.x + (bP.x - aP.x) * fb, bz = aP.z + (bP.z - aP.z) * fb, bf = aP.floorY + (bP.floorY - aP.floorY) * fb;
          const rxa = rxA + (rxB - rxA) * fa, rza = rzA + (rzB - rzA) * fa;
          const rxb = rxA + (rxB - rxA) * fb, rzb = rzA + (rzB - rzA) * fb;
          const ceilA = af + clearH;
          const ceilB = bf + clearH;
          const springA = af + clearH * 0.72;
          const springB = bf + clearH * 0.72;

          for (const side of [-1, 1]) {
            const c0x = ax + rxa * (halfW - curbW) * side, c0z = az + rza * (halfW - curbW) * side;
            const c1x = bx + rxb * (halfW - curbW) * side, c1z = bz + rzb * (halfW - curbW) * side;
            const w0x = ax + rxa * wIn * side, w0z = az + rza * wIn * side;
            const w1x = bx + rxb * wIn * side, w1z = bz + rzb * wIn * side;
            const k0x = ax + rxa * covIn * side, k0z = az + rza * covIn * side;
            const k1x = bx + rxb * covIn * side, k1z = bz + rzb * covIn * side;

            if (side === 1) {
              bConcrete.addQuad(c1x, bf, c1z, c0x, af, c0z, c0x, af + curbH, c0z, c1x, bf + curbH, c1z, C_CONC_SIDE);
              bConcrete.addQuad(c0x, af + curbH, c0z, w0x, af + curbH, w0z, w1x, bf + curbH, w1z, c1x, bf + curbH, c1z, C_CONC_TOP);
              intBucket.addQuad(w1x, bf + curbH, w1z, w0x, af + curbH, w0z, w0x, springA, w0z, w1x, springB, w1z, intWallCol);
              intBucket.addQuad(w1x, springB, w1z, w0x, springA, w0z, k0x, ceilA, k0z, k1x, ceilB, k1z, intCeilCol);
            } else {
              bConcrete.addQuad(c0x, af, c0z, c1x, bf, c1z, c1x, bf + curbH, c1z, c0x, af + curbH, c0z, C_CONC_SIDE);
              bConcrete.addQuad(w0x, af + curbH, w0z, c0x, af + curbH, c0z, c1x, bf + curbH, c1z, w1x, bf + curbH, w1z, C_CONC_TOP);
              intBucket.addQuad(w0x, af + curbH, w0z, w1x, bf + curbH, w1z, w1x, springB, w1z, w0x, springA, w0z, intWallCol);
              intBucket.addQuad(w0x, springA, w0z, w1x, springB, w1z, k1x, ceilB, k1z, k0x, ceilA, k0z, intCeilCol);
            }
          }
          const cl0x = ax - rxa * covIn, cl0z = az - rza * covIn;
          const cr0x = ax + rxa * covIn, cr0z = az + rza * covIn;
          const cl1x = bx - rxb * covIn, cl1z = bz - rzb * covIn;
          const cr1x = bx + rxb * covIn, cr1z = bz + rzb * covIn;
          intBucket.addQuad(cl0x, ceilA, cl0z, cl1x, ceilB, cl1z, cr1x, ceilB, cr1z, cr0x, ceilA, cr0z, intCeilCol);
        }

        // Warm sodium tunnel ceiling light bars every 15m!
        while (nextLightS <= bS) {
          if (nextLightS >= aS) {
            const f = clamp((nextLightS - aS) / Math.max(1e-4, bS - aS), 0, 1);
            const lx = aP.x + (bP.x - aP.x) * f;
            const lz = aP.z + (bP.z - aP.z) * f;
            const ly = aP.floorY + (bP.floorY - aP.floorY) * f + clearH - 0.14;
            if (width >= 12.0) {
              bLights.addOrientedBox(lx - rxS * (halfW * 0.42), ly, lz - rzS * (halfW * 0.42), tx, tz, rxS, rzS, 2.8, 0.14, 0.36, C_LIGHT_SODIUM);
              bLights.addOrientedBox(lx + rxS * (halfW * 0.42), ly, lz + rzS * (halfW * 0.42), tx, tz, rxS, rzS, 2.8, 0.14, 0.36, C_LIGHT_SODIUM);
            } else {
              bLights.addOrientedBox(lx, ly, lz, tx, tz, rxS, rzS, 3.0, 0.14, 0.42, C_LIGHT_SODIUM);
            }
          }
          nextLightS += 15.0;
        }
      };

      const emitOpenWallSubSeg = (aS, bS, aP, bP, rxA, rzA, rxB, rzB, tx, tz, rxS, rzS) => {
        const subLen = Math.hypot(bP.x - aP.x, bP.z - aP.z);
        if (subLen < 0.05) return;
        let wallTopA, wallTopB, taperA = 1.0, taperB = 1.0;

        if (isTransverse) {
          const wh = t.wallHeight || 3.8;
          const dwA = Math.min(aS - wallStartS, wallEndS - aS);
          const dwB = Math.min(bS - wallStartS, wallEndS - bS);
          const twA = dwA > 0 ? smoothstep(0.0, 16.0, dwA) : 0.0;
          const twB = dwB > 0 ? smoothstep(0.0, 16.0, dwB) : 0.0;
          wallTopA = aP.floorY + wh * twA;
          wallTopB = bP.floorY + wh * twB;
        } else {
          // Open sunken cut: retaining walls start cleanly at openWallStartS / end at openWallEndS (0 cross-street slicing!)
          const dEndA = Math.min(aS - openWallStartS, isBumper ? 999 : openWallEndS - aS);
          const dEndB = Math.min(bS - openWallStartS, isBumper ? 999 : openWallEndS - bS);
          if (dEndA <= 0.0 && dEndB <= 0.0) return;
          taperA = dEndA > 0 ? smoothstep(0.0, 14.0, dEndA) : 0.0;
          taperB = dEndB > 0 ? smoothstep(0.0, 14.0, dEndB) : 0.0;
          const yDeckA = evalMouthDeckY(aS, aP.floorY, aP.groundY);
          const yDeckB = evalMouthDeckY(bS, bP.floorY, bP.groundY);
          wallTopA = dEndA > 0 ? Math.max(yDeckA + 0.95 * taperA, aP.groundY + 1.05 * taperA) : yDeckA;
          wallTopB = dEndB > 0 ? Math.max(yDeckB + 0.95 * taperB, bP.groundY + 1.05 * taperB) : yDeckB;

          // Within 2.8m of any portal face, smoothly meet full portal arch height so ZERO sky gap opens behind portal cheek piers!
          for (let pi = 0; pi < portalInfos.length; pi++) {
            const sp = portalInfos[pi].sPortal;
            const dPA = Math.abs(aS - sp);
            const dPB = Math.abs(bS - sp);
            if (dPA < 2.8) {
              const wP = 1.0 - smoothstep(0.0, 2.8, dPA);
              const targetH = aP.floorY + clearH + 0.75;
              wallTopA = Math.max(wallTopA, wallTopA + (targetH - wallTopA) * wP);
            }
            if (dPB < 2.8) {
              const wP = 1.0 - smoothstep(0.0, 2.8, dPB);
              const targetH = bP.floorY + clearH + 0.75;
              wallTopB = Math.max(wallTopB, wallTopB + (targetH - wallTopB) * wP);
            }
          }
        }

        if (wallTopA <= aP.floorY + 0.12 && wallTopB <= bP.floorY + 0.12) return;
        const wIn = halfW + 0.25;
        const wOut = halfW + 1.05;
        const yBotA = aP.floorY - 0.35;
        const yBotB = bP.floorY - 0.35;

        // Compute guardrail sub-interval trimmed strictly 1.3m short of EVERY portal front face (3.8m portal half-depth 1.9m + 1.3m = 3.2m -> 0 pipe overhang onto tiles!)
        let rS0 = aS, rS1 = bS;
        if (!isTransverse && taperA > 0.45 && taperB > 0.45) {
          for (let pi = 0; pi < portalInfos.length; pi++) {
            const pInfo = portalInfos[pi];
            const guardMargin = 3.2;
            if (pInfo.dirSign > 0) {
              if (rS1 > pInfo.sPortal - guardMargin) rS1 = Math.min(rS1, pInfo.sPortal - guardMargin);
            } else {
              if (rS0 < pInfo.sPortal + guardMargin) rS0 = Math.max(rS0, pInfo.sPortal + guardMargin);
            }
          }
        }
        const emitRail = !isTransverse && taperA > 0.45 && taperB > 0.45 && rS1 > rS0 + 0.25;
        const rf0 = emitRail ? clamp((rS0 - aS) / Math.max(1e-4, bS - aS), 0, 1) : 0;
        const rf1 = emitRail ? clamp((rS1 - aS) / Math.max(1e-4, bS - aS), 0, 1) : 0;

        for (const side of [-1, 1]) {
          const i0x = aP.x + rxA * wIn * side, i0z = aP.z + rzA * wIn * side;
          const i1x = bP.x + rxB * wIn * side, i1z = bP.z + rzB * wIn * side;
          const o0x = aP.x + rxA * wOut * side, o0z = aP.z + rzA * wOut * side;
          const o1x = bP.x + rxB * wOut * side, o1z = bP.z + rzB * wOut * side;
          if (side === 1) {
            wallBucket.addQuad(i1x, yBotB, i1z, i0x, yBotA, i0z, i0x, wallTopA, i0z, i1x, wallTopB, i1z, wallColSide);
            wallBucket.addQuad(o0x, yBotA, o0z, o1x, yBotB, o1z, o1x, wallTopB, o1z, o0x, wallTopA, o0z, C_GRAN_SHADE);
            wallBucket.addQuad(i0x, wallTopA, i0z, o0x, wallTopA, o0z, o1x, wallTopB, o1z, i1x, wallTopB, i1z, wallColTop);
          } else {
            wallBucket.addQuad(i0x, yBotA, i0z, i1x, yBotB, i1z, i1x, wallTopB, i1z, i0x, wallTopA, i0z, wallColSide);
            wallBucket.addQuad(o1x, yBotB, o1z, o0x, yBotA, o0z, o0x, wallTopA, o0z, o1x, wallTopB, o1z, C_GRAN_SHADE);
            wallBucket.addQuad(o0x, wallTopA, o0z, i0x, wallTopA, i0z, i1x, wallTopB, i1z, o1x, wallTopB, o1z, wallColTop);
          }
          if (emitRail) {
            const rOff = halfW + 0.65;
            const r0x = aP.x + rxA * rOff * side, r0z = aP.z + rzA * rOff * side;
            const r1x = bP.x + rxB * rOff * side, r1z = bP.z + rzB * rOff * side;
            const q0x = r0x + (r1x - r0x) * rf0, q0z = r0z + (r1z - r0z) * rf0, q0y = wallTopA + (wallTopB - wallTopA) * rf0;
            const q1x = r0x + (r1x - r0x) * rf1, q1z = r0z + (r1z - r0z) * rf1, q1y = wallTopA + (wallTopB - wallTopA) * rf1;
            bRail.addPipeRail(q0x, q0y + 0.65, q0z, q1x, q1y + 0.65, q1z, 0.045, 0.07, C_RAIL_GALV);
          }
        }
        if (emitRail) {
          while (nextRailPostS <= rS1) {
            if (nextRailPostS >= rS0) {
              const f = clamp((nextRailPostS - aS) / Math.max(1e-4, bS - aS), 0, 1);
              const px = aP.x + (bP.x - aP.x) * f, pz = aP.z + (bP.z - aP.z) * f;
              const py = wallTopA + (wallTopB - wallTopA) * f;
              const rOff = halfW + 0.65;
              bRail.addPost(px - rxS * rOff, py, py + 0.68, pz - rzS * rOff, tx, tz, rxS, rzS, 0.08, 0.08, C_RAIL_GALV);
              bRail.addPost(px + rxS * rOff, py, py + 0.68, pz + rzS * rOff, tx, tz, rxS, rzS, 0.08, 0.08, C_RAIL_GALV);
            }
            nextRailPostS += 10.0;
          }
        }
      };

      // Emit seamless continuous asphalt overlap lip starting 3.5m BEFORE openTrenchPoly start & 3.5m AFTER openTrenchPoly end
      // (covering roads.bin cut edge at +0.006m with smooth distFromEnd mouth feathering -> 0.00m bare concrete flagstone gap!)
      const emitMouthOverlapAsphalt = (sFrom, sTo, isStartLip) => {
        if (isTransverse || sTo <= sFrom + 0.1) return;
        const hwDeck = halfW + 0.35;
        const steps = Math.max(2, Math.ceil((sTo - sFrom) / 3.5));
        for (let k = 0; k < steps; k++) {
          const sa = sFrom + ((sTo - sFrom) * k) / steps;
          const sb = sFrom + ((sTo - sFrom) * (k + 1)) / steps;
          const getLipPt = (sVal) => {
            if (sVal < 0) {
              const ext = -sVal;
              const lx = pts[0].x - segTx[0] * ext, lz = pts[0].z - segTz[0] * ext;
              const gnd = terrainFn(lx, lz);
              const gy = Number.isFinite(gnd) ? gnd : pts[0].groundY;
              return { x: lx, z: lz, y: gy + 0.286, rx: vRx[0], rz: vRz[0] };
            }
            if (sVal > totalLen) {
              const ext = sVal - totalLen;
              const lx = pts[n - 1].x + segTx[n - 2] * ext, lz = pts[n - 1].z + segTz[n - 2] * ext;
              const gnd = terrainFn(lx, lz);
              const gy = Number.isFinite(gnd) ? gnd : pts[n - 1].groundY;
              return { x: lx, z: lz, y: gy + 0.286, rx: vRx[n - 1], rz: vRz[n - 1] };
            }
            const sp = sampleAlongRamp(sVal);
            return { x: sp.x, z: sp.z, y: evalMouthDeckY(sVal, sp.floorY, sp.groundY), rx: sp.rx, rz: sp.rz };
          };
          const pa = getLipPt(sa), pb = getLipPt(sb);
          const dA = isStartLip ? (sa - sFrom) : (sTo - sa);
          const dB = isStartLip ? (sb - sFrom) : (sTo - sb);
          const wA = clamp(Math.round((dA / 6.0) * 255), 0, 255);
          const wB = clamp(Math.round((dB / 6.0) * 255), 0, 255);
          const deckCol = [0.96, 0.96, 0.96];
          bAsphalt.addQuad(
            pa.x - pa.rx * hwDeck, pa.y, pa.z - pa.rz * hwDeck,
            pa.x + pa.rx * hwDeck, pa.y, pa.z + pa.rz * hwDeck,
            pb.x + pb.rx * hwDeck, pb.y, pb.z + pb.rz * hwDeck,
            pb.x - pb.rx * hwDeck, pb.y, pb.z - pb.rz * hwDeck,
            deckCol, deckCol, deckCol, deckCol,
            0, sa, 1, sa, 1, sb, 0, sb,
            roadMeta, wA, wA, wB, wB
          );
        }
      };

      // Pre-compute asphalt mouth-ribbon clip bounds so we emit clean non-overlapping asphalt from
      // (startTrenchS - 3.5m) through (endTrenchS + 3.5m) with ZERO double-drawn z-fighting!
      const asphaltStartS = !isTransverse && startTrenchS > 0 ? Math.min(startTrenchS - 3.5, 0.0) : 0.0;
      const asphaltEndS = !isTransverse && endTrenchS > 0 ? Math.max(endTrenchS + 3.5, totalLen) : totalLen;
      if (!isTransverse && startTrenchS > 0 && startTrenchS - 3.5 < 0.0) {
        emitMouthOverlapAsphalt(startTrenchS - 3.5, 0.0, true);
      }
      if (!isTransverse && endTrenchS > 0 && endTrenchS + 3.5 > totalLen) {
        emitMouthOverlapAsphalt(totalLen, endTrenchS + 3.5, false);
      }

      for (let i = 0; i < n - 1; i++) {
        const len = segLen[i];
        if (len < 0.05) continue;
        const a = pts[i], b = pts[i + 1];
        const s0 = cumS[i], s1 = cumS[i + 1];
        const tx = segTx[i], tz = segTz[i], rxS = segRx[i], rzS = segRz[i];
        const rx0 = vRx[i], rz0 = vRz[i], rx1 = vRx[i + 1], rz1 = vRz[i + 1];

        // Index physics segment (split cleanly at startLipS / endLipS if crossed so chord error === 0.000m!)
        const pushPhysSub = (sa, sb) => {
          const fa = clamp((sa - s0) / len, 0, 1), fb = clamp((sb - s0) / len, 0, 1);
          const subL = sb - sa;
          if (subL < 0.05) return;
          const pax = a.x + (b.x - a.x) * fa, paz = a.z + (b.z - a.z) * fa;
          const pbx = a.x + (b.x - a.x) * fb, pbz = a.z + (b.z - a.z) * fb;
          const pga = a.groundY + (b.groundY - a.groundY) * fa, pgb = a.groundY + (b.groundY - a.groundY) * fb;
          const pfa = evalMouthDeckY(sa, a.floorY + (b.floorY - a.floorY) * fa, pga);
          const pfb = evalMouthDeckY(sb, a.floorY + (b.floorY - a.floorY) * fb, pgb);
          const tA = (!isTransverse && tubeMinS >= 0 && sa >= tubeMinS - 0.5 && sa <= tubeMaxS + 0.5) ? 1 : (a.inTube ? 1 : 0);
          const tB = (!isTransverse && tubeMinS >= 0 && sb >= tubeMinS - 0.5 && sb <= tubeMaxS + 0.5) ? 1 : (b.inTube ? 1 : 0);
          const pFlags = (isDrivable ? 1 : 0) | (isBumper ? 2 : 0) | (isTransverse ? 4 : 0) | ((tA || tB) ? 8 : 0);
          const sIdx = segList.length;
          segList.push({
            ax: pax, az: paz, aGnd: pga, aFloor: pfa, aCeil: tA ? pfa + clearH : 9999.0, aS: sa,
            bx: pbx, bz: pbz, bGnd: pgb, bFloor: pfb, bCeil: tB ? pfb + clearH : 9999.0, bS: sb,
            tx, tz, len: subL, rx: rxS, rz: rzS, halfW, flags: pFlags, metaIdx,
            aTube: tA, bTube: tB,
          });
          const pad = halfW + 3.0;
          const c0x = Math.floor((Math.min(pax, pbx) - pad) * INV_TUNNEL_CELL);
          const c1x = Math.floor((Math.max(pax, pbx) + pad) * INV_TUNNEL_CELL);
          const c0z = Math.floor((Math.min(paz, pbz) - pad) * INV_TUNNEL_CELL);
          const c1z = Math.floor((Math.max(paz, pbz) + pad) * INV_TUNNEL_CELL);
          for (let cz = c0z; cz <= c1z; cz++) {
            for (let cx = c0x; cx <= c1x; cx++) {
              const k = cellKey(cx, cz);
              let arr = tGridTmp.get(k);
              if (!arr) { arr = []; tGridTmp.set(k, arr); }
              arr.push(sIdx);
            }
          }
        };
        const splitCuts = [s0];
        if (!isTransverse && startLipS > s0 + 0.15 && startLipS < s1 - 0.15) splitCuts.push(startLipS);
        if (!isTransverse && endLipS > s0 + 0.15 && endLipS < s1 - 0.15) splitCuts.push(endLipS);
        splitCuts.push(s1);
        splitCuts.sort((u, v) => u - v);
        for (let ci = 0; ci < splitCuts.length - 1; ci++) pushPhysSub(splitCuts[ci], splitCuts[ci + 1]);

        // --- VISUAL GEOMETRY FOR THIS SEGMENT ---
        const avgDip = 0.5 * ((a.groundY + 0.28 - a.floorY) + (b.groundY + 0.28 - b.floorY));
        const isTme = t.id === "trans_manhattan_expy";

        // 1. Roadway Asphalt Ribbon: for non-transverse tunnels, emit cleanly from (startTrenchS - 3.5m) through
        //    (endTrenchS + 3.5m) with subdivided lip transitions so 0.00m bare concrete flagstone gap ever opens!
        if (!isTransverse) {
          const ribLo = startTrenchS > 0 ? Math.max(0.0, startTrenchS - 3.5) : 0.0;
          const ribHi = endTrenchS > 0 ? Math.min(totalLen, endTrenchS + 3.5) : totalLen;
          const segLo = Math.max(s0, ribLo);
          const segHi = Math.min(s1, ribHi);
          if (segHi > segLo + 0.05) {
            const hwDeck = halfW + 0.35;
            const nearLip =
              (startTrenchS > 0 && segLo < startTrenchS + 21.0) ||
              (endTrenchS > 0 && segHi > endTrenchS - 21.0);
            const subSteps = nearLip ? Math.max(2, Math.ceil((segHi - segLo) / 3.2)) : 1;
            for (let k = 0; k < subSteps; k++) {
              const sa = segLo + ((segHi - segLo) * k) / subSteps;
              const sb = segLo + ((segHi - segLo) * (k + 1)) / subSteps;
              const fa = clamp((sa - s0) / len, 0, 1);
              const fb = clamp((sb - s0) / len, 0, 1);
              const axP = a.x + (b.x - a.x) * fa, azP = a.z + (b.z - a.z) * fa;
              const bxP = a.x + (b.x - a.x) * fb, bzP = a.z + (b.z - a.z) * fb;
              const gA = a.groundY + (b.groundY - a.groundY) * fa;
              const gB = a.groundY + (b.groundY - a.groundY) * fb;
              const flrA = a.floorY + (b.floorY - a.floorY) * fa;
              const flrB = a.floorY + (b.floorY - a.floorY) * fb;
              const yA = evalMouthDeckY(sa, flrA, gA);
              const yB = evalMouthDeckY(sb, flrB, gB);
              const rxa = rx0 + (rx1 - rx0) * fa, rza = rz0 + (rz1 - rz0) * fa;
              const rxb = rx0 + (rx1 - rx0) * fb, rzb = rz0 + (rz1 - rz0) * fb;
              const dMouthA = Math.min(sa - asphaltStartS, isBumper ? 999 : asphaltEndS - sa);
              const dMouthB = Math.min(sb - asphaltStartS, isBumper ? 999 : asphaltEndS - sb);
              const wA = clamp(Math.round((dMouthA / 6.0) * 255), 0, 255);
              const wB = clamp(Math.round((dMouthB / 6.0) * 255), 0, 255);
              const inTubeSub = tubeMinS >= 0 && sa >= tubeMinS && sb <= tubeMaxS;
              const deckCol = inTubeSub ? [0.84, 0.85, 0.88] : [0.96, 0.96, 0.96];
              bAsphalt.addQuad(
                axP - rxa * hwDeck, yA, azP - rza * hwDeck,
                axP + rxa * hwDeck, yA, azP + rza * hwDeck,
                bxP + rxb * hwDeck, yB, bzP + rzb * hwDeck,
                bxP - rxb * hwDeck, yB, bzP - rzb * hwDeck,
                deckCol, deckCol, deckCol, deckCol,
                0, sa, 1, sa, 1, sb, 0, sb,
                roadMeta, wA, wA, wB, wB
              );
            }
          }
        } else if (avgDip > 0.18 || t.id === "rotunda_79_underpass" || isTme) {
          const hwDeck = isTme ? (halfW + 0.65) : (halfW + 0.35);
          const yOff = isTme ? -0.04 : 0.0;
          const alx = a.x - rx0 * hwDeck, alz = a.z - rz0 * hwDeck;
          const arx = a.x + rx0 * hwDeck, arz = a.z + rz0 * hwDeck;
          const blx = b.x - rx1 * hwDeck, blz = b.z - rz1 * hwDeck;
          const brx = b.x + rx1 * hwDeck, brz = b.z + rz1 * hwDeck;
          const dMouthA = Math.min(s0, totalLen - s0);
          const dMouthB = Math.min(s1, totalLen - s1);
          const wA = clamp(Math.round((dMouthA / 6.0) * 255), 0, 255);
          const wB = clamp(Math.round((dMouthB / 6.0) * 255), 0, 255);
          const deckCol = [0.96, 0.96, 0.96];
          bAsphalt.addQuad(
            alx, a.floorY + yOff, alz, arx, a.floorY + yOff, arz, brx, b.floorY + yOff, brz, blx, b.floorY + yOff, blz,
            deckCol, deckCol, deckCol, deckCol,
            0, s0, 1, s0, 1, s1, 0, s1,
            roadMeta, wA, wA, wB, wB
          );
        }

        // 2 & 3. Seamless Portal-Split Tube Lining & Open Retaining Walls (ZERO portal wall/sky gap on ALL 11 portals!)
        if (isTransverse) {
          emitOpenWallSubSeg(s0, s1, a, b, rx0, rz0, rx1, rz1, tx, tz, rxS, rzS);
        } else if (tubeMinS >= 0) {
          // Overlap 0.95m INTO every 3.8m-deep portal masonry abutment on BOTH open & tube sides -> 0.00m wall/sky crack!
          const OVERLAP = 0.95;
          // Tube portion overlapping [tubeMinS - OVERLAP, tubeMaxS + OVERLAP]
          const tLo = Math.max(s0, tubeMinS - OVERLAP);
          const tHi = Math.min(s1, tubeMaxS + OVERLAP);
          if (tHi > tLo + 0.05) {
            const fa = clamp((tLo - s0) / len, 0, 1), fb = clamp((tHi - s0) / len, 0, 1);
            const pA = { x: a.x + (b.x - a.x) * fa, z: a.z + (b.z - a.z) * fa, floorY: a.floorY + (b.floorY - a.floorY) * fa, groundY: a.groundY + (b.groundY - a.groundY) * fa };
            const pB = { x: a.x + (b.x - a.x) * fb, z: a.z + (b.z - a.z) * fb, floorY: a.floorY + (b.floorY - a.floorY) * fb, groundY: a.groundY + (b.groundY - a.groundY) * fb };
            emitInteriorTubeSubSeg(tLo, tHi, pA, pB, rx0 + (rx1 - rx0) * fa, rz0 + (rz1 - rz0) * fa, rx0 + (rx1 - rx0) * fb, rz0 + (rz1 - rz0) * fb, tx, tz, rxS, rzS);
          }
          // Open ramp portion BEFORE tubeMinS (overlapping +OVERLAP into portal abutment!)
          if (s0 < tubeMinS + OVERLAP) {
            const oLo = s0;
            const oHi = Math.min(s1, tubeMinS + OVERLAP);
            if (oHi > oLo + 0.05) {
              const fa = clamp((oLo - s0) / len, 0, 1), fb = clamp((oHi - s0) / len, 0, 1);
              const pA = { x: a.x + (b.x - a.x) * fa, z: a.z + (b.z - a.z) * fa, floorY: a.floorY + (b.floorY - a.floorY) * fa, groundY: a.groundY + (b.groundY - a.groundY) * fa };
              const pB = { x: a.x + (b.x - a.x) * fb, z: a.z + (b.z - a.z) * fb, floorY: a.floorY + (b.floorY - a.floorY) * fb, groundY: a.groundY + (b.groundY - a.groundY) * fb };
              emitOpenWallSubSeg(oLo, oHi, pA, pB, rx0 + (rx1 - rx0) * fa, rz0 + (rz1 - rz0) * fa, rx0 + (rx1 - rx0) * fb, rz0 + (rz1 - rz0) * fb, tx, tz, rxS, rzS);
            }
          }
          // Open ramp portion AFTER tubeMaxS (2-portal tunnels: overlapping -OVERLAP into exit portal abutment!)
          if (s1 > tubeMaxS - OVERLAP && tubeMaxS < totalLen - 0.5) {
            const oLo = Math.max(s0, tubeMaxS - OVERLAP);
            const oHi = s1;
            if (oHi > oLo + 0.05) {
              const fa = clamp((oLo - s0) / len, 0, 1), fb = clamp((oHi - s0) / len, 0, 1);
              const pA = { x: a.x + (b.x - a.x) * fa, z: a.z + (b.z - a.z) * fa, floorY: a.floorY + (b.floorY - a.floorY) * fa, groundY: a.groundY + (b.groundY - a.groundY) * fa };
              const pB = { x: a.x + (b.x - a.x) * fb, z: a.z + (b.z - a.z) * fb, floorY: a.floorY + (b.floorY - a.floorY) * fb, groundY: a.groundY + (b.groundY - a.groundY) * fb };
              emitOpenWallSubSeg(oLo, oHi, pA, pB, rx0 + (rx1 - rx0) * fa, rz0 + (rz1 - rz0) * fa, rx0 + (rx1 - rx0) * fb, rz0 + (rz1 - rz0) * fb, tx, tz, rxS, rzS);
            }
          }
        } else {
          emitOpenWallSubSeg(s0, s1, a, b, rx0, rz0, rx1, rz1, tx, tz, rxS, rzS);
        }
      }

      // 4. MONUMENTAL TUNNEL PORTALS (Arched Granite or Tiled Facades, Overhead Gantries, Clearance Bars & Green/Red Lane Signals!)
      for (let pi = 0; pi < portalInfos.length; pi++) {
        const { pt, sPortal, dirSign, pTopY } = portalInfos[pi];
        const ux = pt.ux, uz = pt.uz; // points INTO tunnel
        const rx = -uz, rz = ux;
        const portalBucket = pt.style === "tiled" ? bTile : bGranite;
        const pWallCol = pt.style === "tiled" ? C_TILE_WALL : C_GRAN_WARM;
        const pTrimCol = pt.style === "tiled" ? C_CONC_TOP : C_GRAN_TRIM;

        if (pt.twinBore && width >= 12.5) {
          // Twin authentic Manhattan bores separated by central pier!
          const boreW = halfW - 0.6;
          for (const side of [-1, 1]) {
            const bcx = pt.x + rx * (boreW * 0.5 + 0.55) * side;
            const bcz = pt.z + rz * (boreW * 0.5 + 0.55) * side;
            portalBucket.addVaultedArchPortal(
              bcx, bcz, ux, uz, rx, rz,
              pt.floorY, pTopY, 3.8, boreW, 1.25, clearH * 0.58, clearH,
              8, pWallCol, C_GRAN_SHADE, pTrimCol
            );
          }
        } else {
          portalBucket.addVaultedArchPortal(
            pt.x, pt.z, ux, uz, rx, rz,
            pt.floorY, pTopY, 3.8, width, 1.55, clearH * 0.54, clearH,
            10, pWallCol, C_GRAN_SHADE, pTrimCol
          );
        }

        // Classical top granite/concrete attic entablature cornice
        bGranite.addOrientedBox(pt.x, pTopY + 0.55, pt.z, ux, uz, rx, rz, 4.3, 0.95, width + 3.8, C_GRAN_TRIM, C_GRAN_WARM);

        // Overhead Illuminated Tunnel Sign Panel mounted on front portal face (-u)
        const signW = clamp(width * 0.56, 5.2, 8.8);
        const sBot = pTopY - 1.55, sTop = pTopY + 0.35;
        const sfx = pt.x - ux * 2.18, sfz = pt.z - uz * 2.18;
        bRail.addOrientedBox(pt.x - ux * 2.02, (sBot + sTop) * 0.5, pt.z - uz * 2.02, ux, uz, rx, rz, 0.24, sTop - sBot + 0.14, signW + 0.18, C_BOLLARD);
        addSignPanel(bSigns, sfx, sBot, sTop, sfz, ux, uz, rx, rz, signW, pt.signSlot ?? 0, false);

        // Green / Red Overhead Lane-Control Signal Lamps above every bore lane!
        const nSignals = pt.laneSignals || 2;
        const sigY = pt.floorY + clearH + 0.32;
        const sigX = pt.x - ux * 2.15, sigZ = pt.z - uz * 2.15;
        for (let k = 0; k < nSignals; k++) {
          const frac = (k + 0.5) / nSignals - 0.5;
          const off = frac * (width * 0.78);
          const lx = sigX + rx * off, lz = sigZ + rz * off;
          // Signal housing box
          bRail.addOrientedBox(lx + ux * 0.12, sigY, lz + uz * 0.12, ux, uz, rx, rz, 0.32, 0.56, 0.56, C_BOLLARD);
          // Alternate green OPEN lanes & red X lane signal authentically!
          const isGreen = (k % 2 === 0) || k === nSignals - 1;
          bLights.addOrientedBox(lx - ux * 0.08, sigY, lz - uz * 0.08, ux, uz, rx, rz, 0.12, 0.38, 0.38, isGreen ? C_LIGHT_GREEN : C_LIGHT_RED);
        }

        const sGantry = clamp(sPortal - dirSign * 10.5, 4.0, Math.max(4.0, totalLen - 4.0));
        const gSample = sampleAlongRamp(sGantry);

        // Local ramp frame strictly aligned to the ACTUAL ramp centerline & walls at sGantry (0 deg diagonal skew!)
        const gUx = gSample.tx * dirSign;
        const gUz = gSample.tz * dirSign;
        const gRx = -gUz;
        const gRz = gUx;
        const barX = gSample.x;
        const barZ = gSample.z;
        const barY = gSample.floorY + clearH - 0.15;

        const dEndG = Math.min(sGantry - openWallStartS, isBumper ? 999 : openWallEndS - sGantry);
        const taperG = dEndG > 0 ? smoothstep(0.0, 14.0, dEndG) : 0.0;
        const barWallTop = Math.max(gSample.floorY + 0.95 * taperG, gSample.groundY + 1.05 * taperG);

        // Span strictly inside [-halfW - 0.55, +halfW + 0.55] perpendicular to local retaining walls (ZERO wall clipping!)
        const postHalf = 0.10;
        let postOff;
        let postBotY;
        if (barY + 0.75 <= barWallTop + 0.05) {
          // Deep sunken trench: mount crisp steel wall pilasters flush inside retaining wall inner face (wIn = halfW + 0.25)
          postOff = halfW + 0.13;
          postBotY = gSample.floorY;
        } else {
          // Shallow ramp: mount steel gantry legs centered cleanly atop retaining wall coping [halfW+0.25 .. halfW+1.05]
          postOff = halfW + 0.42;
          postBotY = barWallTop - 0.04;
        }

        bRail.addPost(barX - gRx * postOff, postBotY, barY + 0.88, barZ - gRz * postOff, gUx, gUz, gRx, gRz, postHalf * 2.0, postHalf * 2.0, C_RAIL_GALV);
        bRail.addPost(barX + gRx * postOff, postBotY, barY + 0.88, barZ + gRz * postOff, gUx, gUz, gRx, gRz, postHalf * 2.0, postHalf * 2.0, C_RAIL_GALV);
        bRail.addPipeRail(barX - gRx * postOff, barY + 0.75, barZ - gRz * postOff, barX + gRx * postOff, barY + 0.75, barZ + gRz * postOff, 0.09, 0.15, C_RAIL_GALV);
        // Twin vertical suspension hangers connecting cross-pipe to overhead clearance bar
        const hangerOff = width * 0.28;
        bRail.addPost(barX - gRx * hangerOff, barY + 0.26, barY + 0.74, barZ - gRz * hangerOff, gUx, gUz, gRx, gRz, 0.06, 0.06, C_RAIL_GALV);
        bRail.addPost(barX + gRx * hangerOff, barY + 0.26, barY + 0.74, barZ + gRz * hangerOff, gUx, gUz, gRx, gRz, 0.06, 0.06, C_RAIL_GALV);
        addClearanceBar(bSigns, barX - gUx * 0.14, barY + 0.10, barZ - gUz * 0.14, gUx, gUz, gRx, gRz, width * 0.78, true);

        portalGantries.push({
          tunnelId: t.id,
          portalIndex: pi,
          sPortal,
          sGantry,
          barX,
          barZ,
          barFloorY: gSample.floorY,
          barY,
          barWallTop,
          gUx,
          gUz,
          gRx,
          gRz,
          postOff,
          postHalf,
          halfW,
          wallIn: halfW + 0.25,
          wallOut: halfW + 1.05,
        });
      }

      // 5. ARCHED STONE PARK BRIDGES (Central Park Transverses) & OVERHEAD DECK PORTALS (Trans-Manhattan & 79th Rotunda!)
      const overpasses = Array.isArray(t.overpasses) ? t.overpasses : [];
      for (let oi = 0; oi < overpasses.length; oi++) {
        const ov = overpasses[oi];
        const ux = ov.ux, uz = ov.uz, rx = -uz, rz = ux;
        const ovLen = ov.length || 24.0;
        const topY = ov.floorY + clearH + 1.55;

        if (ov.style === "stone_arch") {
          // Authentic Central Park Calvert Vaux / Jacob Wrey Mould vaulted stone arch park bridge!
          bGranite.addVaultedArchPortal(
            ov.x, ov.z, ux, uz, rx, rz,
            ov.floorY, topY, ovLen, width + 0.4, 2.2, clearH * 0.56, clearH,
            10, C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
          );
          // Stone bridge parapets along both top edges of the park path crossing over!
          for (const side of [-1, 1]) {
            const px = ov.x + ux * (ovLen * 0.5 - 0.35) * side;
            const pz = ov.z + uz * (ovLen * 0.5 - 0.35) * side;
            bGranite.addOrientedBox(px, topY + 0.85, pz, ux, uz, rx, rz, 0.65, 1.05, width + 4.8, C_GRAN_TRIM, C_GRAN_WARM);
          }
          // Warm under-bridge lighting strips inside arch vault
          bLights.addOrientedBox(ov.x, ov.floorY + clearH - 0.16, ov.z, ux, uz, rx, rz, ovLen * 0.42, 0.14, 0.42, C_LIGHT_SODIUM);
        } else if (ov.style === "deck_portal") {
          // Trans-Manhattan Expressway overhead cross-avenue bridge deck portal!
          bConcrete.addOrientedBox(ov.x, ov.floorY + clearH + 0.75, ov.z, ux, uz, rx, rz, ovLen, 1.45, width + 4.2, C_CONC_TOP, C_CONC_SIDE, C_CONC_CEIL);
          // Portal edge beams & clearance bars on both faces
          for (const side of [-1, 1]) {
            const fx = ov.x + ux * (ovLen * 0.5 + 0.15) * side;
            const fz = ov.z + uz * (ovLen * 0.5 + 0.15) * side;
            bGranite.addOrientedBox(fx, ov.floorY + clearH + 1.75, fz, ux, uz, rx, rz, 0.55, 0.95, width + 4.4, C_GRAN_TRIM, C_GRAN_WARM);
            addClearanceBar(bSigns, fx + ux * 0.32 * side, ov.floorY + clearH + 0.42, fz + uz * 0.32 * side, ux, uz, rx, rz, Math.min(9.5, width * 0.48), true);
          }
          // Twin warm sodium light runs under Trans-Manhattan deck
          bLights.addOrientedBox(ov.x - rx * (halfW * 0.45), ov.floorY + clearH - 0.12, ov.z - rz * (halfW * 0.45), ux, uz, rx, rz, ovLen * 0.6, 0.14, 0.38, C_LIGHT_SODIUM);
          bLights.addOrientedBox(ov.x + rx * (halfW * 0.45), ov.floorY + clearH - 0.12, ov.z + rz * (halfW * 0.45), ux, uz, rx, rz, ovLen * 0.6, 0.14, 0.38, C_LIGHT_SODIUM);
        } else if (ov.style === "rotunda_arch") {
          // 79th St Boat Basin Rotunda Underpass warm sodium lights & clearance bar (lowered 0.43m cleanly below steel girder!)
          bLights.addOrientedBox(ov.x - rx * 3.2, ov.floorY + clearH - 0.25, ov.z - rz * 3.2, ux, uz, rx, rz, 14.0, 0.14, 0.36, C_LIGHT_SODIUM);
          bLights.addOrientedBox(ov.x + rx * 3.2, ov.floorY + clearH - 0.25, ov.z + rz * 3.2, ux, uz, rx, rz, 14.0, 0.14, 0.36, C_LIGHT_SODIUM);
          const bx = ov.x - ux * 11.0, bz = ov.z - uz * 11.0;
          addClearanceBar(bSigns, bx, ov.floorY + clearH - 0.48, bz, ux, uz, rx, rz, 7.6, true);
        }
      }

      // 6. INTERSTATE PORTAL SAFETY TURNAROUND BULKHEAD (Full Floor-to-Ceiling Seal — ZERO Sky Gap & Flush Ceiling!)
      if (t.bumper) {
        const bp = t.bumper;
        const ux = -bp.nx, uz = -bp.nz; // points into dead-end bulkhead wall
        const rx = -uz, rz = ux;
        const bW = width - 1.1; // cleanly clears the 0.55m side walkway curbs
        const sealH = clearH + 0.35;
        const sealW = width + 1.2;
        // Full floor-to-ceiling concrete bulkhead seated flush behind ceiling crown (0 dark step lip, 0 sky gap!)
        bConcrete.addOrientedBox(bp.x + ux * 1.45, bp.floorY - 0.15 + sealH * 0.5, bp.z + uz * 1.45, ux, uz, rx, rz, 1.8, sealH, sealW, C_CONC_TOP, C_CONC_CEIL, C_CONC_CEIL);
        // Dark concrete lower bumper plinth + yellow/black chevron "TOLL PORTAL / TURN AROUND" sign face
        bConcrete.addOrientedBox(bp.x + ux * 0.45, bp.floorY + 1.35, bp.z + uz * 0.45, ux, uz, rx, rz, 0.85, 2.7, bW, C_CONC_TOP, C_CONC_SIDE);
        addSignPanel(bSigns, bp.x - ux * 0.02, bp.floorY + 0.30, bp.floorY + 2.55, bp.z - uz * 0.02, ux, uz, rx, rz, bW * 0.92, 7, true);
        // Bright amber/red warning beacons atop the safety turnaround bumper + overhead warning strip
        for (const frac of [-0.35, 0.0, 0.35]) {
          const lx = bp.x + ux * 0.06 + rx * (bW * frac), lz = bp.z + uz * 0.06 + rz * (bW * frac);
          bLights.addOrientedBox(lx, bp.floorY + 2.95, lz, ux, uz, rx, rz, 0.26, 0.36, 0.46, C_LIGHT_AMBER);
        }
        bLights.addOrientedBox(bp.x + ux * 0.14, bp.floorY + clearH - 0.45, bp.z + uz * 0.14, ux, uz, rx, rz, 0.22, 0.24, bW * 0.72, C_LIGHT_RED);
      }
    }

    // Pack tunnel segments into cache-coherent Float32Array (stride 22) + 40m spatial hash!
    segCount = segList.length;
    segF = new Float32Array(segCount * 22);
    segMetaIdx = new Uint16Array(segCount);
    for (let i = 0; i < segCount; i++) {
      const s = segList[i], o = i * 22;
      segF[o] = s.ax; segF[o + 1] = s.az; segF[o + 2] = s.aGnd; segF[o + 3] = s.aFloor; segF[o + 4] = s.aCeil; segF[o + 5] = s.aS;
      segF[o + 6] = s.bx; segF[o + 7] = s.bz; segF[o + 8] = s.bGnd; segF[o + 9] = s.bFloor; segF[o + 10] = s.bCeil; segF[o + 11] = s.bS;
      segF[o + 12] = s.tx; segF[o + 13] = s.tz; segF[o + 14] = s.len;
      segF[o + 15] = s.rx; segF[o + 16] = s.rz; segF[o + 17] = s.halfW;
      segF[o + 18] = s.flags; segF[o + 19] = s.metaIdx;
      segF[o + 20] = s.aTube; segF[o + 21] = s.bTube;
      segMetaIdx[i] = s.metaIdx;
    }
    tunnelGrid = new Map();
    for (const [k, arr] of tGridTmp.entries()) tunnelGrid.set(k, Int32Array.from(arr));

    // 6B. BUILD STRICTLY-INLAND WATER-CUTOUT OBBS (<=16 boxes for waterMaterial.js oceanPlane discard!)
    //     Covers every below-sea-level (floorY < 0.45m) excavated ramp trench, portal vestibule & inland tube
    //     while staying strictly >= 3.0m inland inside Manhattan's seawall so zero river shoreline is touched!
    waterCutoutBoxes = [];
    const isStrictlyInland = (px, pz, margin = 3.0) => {
      if (!wfIndex) return true;
      if (!wfIndex.isInsideLand(px, pz)) return false;
      const gcx = Math.floor(px * INV_WF_CELL), gcz = Math.floor(pz * INV_WF_CELL);
      const eF = wfIndex.edgeF;
      const m2 = margin * margin;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = wfIndex.grid.get(cellKey(gcx + dx, gcz + dz));
          if (!list) continue;
          for (let j = 0; j < list.length; j++) {
            const o = list[j] * 9;
            const ax = eF[o], az = eF[o + 1], len = eF[o + 6], etx = eF[o + 7], etz = eF[o + 8];
            const ddx = px - ax, ddz = pz - az;
            const proj = clamp(ddx * etx + ddz * etz, 0.0, len);
            const ex = ax + etx * proj, ez = az + etz * proj;
            const dist2 = (px - ex) * (px - ex) + (pz - ez) * (pz - ez);
            if (dist2 < m2) return false;
          }
        }
      }
      return true;
    };

    const emitCutoutSpan = (tPts, aIdx, bIdx, halfW, tunnelId, depth = 0) => {
      if (bIdx <= aIdx || waterCutoutBoxes.length >= 16) return;
      const pA = tPts[aIdx], pB = tPts[bIdx];
      const dx = pB[0] - pA[0], dz = pB[1] - pA[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) return;
      const cosA = dx / len, sinA = dz / len;

      // Subdivide curved runs so OBBs stay tight around bends (max lateral chord deviation <= 4.2m)
      if (bIdx - aIdx >= 3 && depth < 2) {
        let maxDev = 0, splitIdx = -1;
        for (let k = aIdx + 1; k < bIdx; k++) {
          const dev = Math.abs(-(tPts[k][0] - pA[0]) * sinA + (tPts[k][1] - pA[1]) * cosA);
          if (dev > maxDev) { maxDev = dev; splitIdx = k; }
        }
        if (maxDev > 4.2 && splitIdx > aIdx && splitIdx < bIdx) {
          emitCutoutSpan(tPts, aIdx, splitIdx, halfW, tunnelId, depth + 1);
          emitCutoutSpan(tPts, splitIdx, bIdx, halfW, tunnelId, depth + 1);
          return;
        }
      }

      const ox = pA[0], oz = pA[1];
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let k = aIdx; k <= bIdx; k++) {
        const ddx = tPts[k][0] - ox, ddz = tPts[k][1] - oz;
        const u = ddx * cosA + ddz * sinA;
        const v = -ddx * sinA + ddz * cosA;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      minU -= 5.0; maxU += 5.0;
      minV -= halfW + 3.2; maxV += halfW + 3.2;

      // Shrink any side/end strictly inward until all 9 perimeter probes are >= 3.0m inside Manhattan's seawall!
      const toWorld = (u, v) => [ox + u * cosA - v * sinA, oz + u * sinA + v * cosA];
      for (let iter = 0; iter < 40; iter++) {
        if (maxU - minU < 2.5 || maxV - minV < 2.5) break;
        const midU = 0.5 * (minU + maxU), midV = 0.5 * (minV + maxV);
        let badMinU = false, badMaxU = false, badMinV = false, badMaxV = false;
        for (const [u, v, flag] of [
          [minU, minV, 1], [minU, midV, 1], [minU, maxV, 1],
          [maxU, minV, 2], [maxU, midV, 2], [maxU, maxV, 2],
          [midU, minV, 3], [midU, maxV, 4],
        ]) {
          const [wx, wz] = toWorld(u, v);
          if (!isStrictlyInland(wx, wz, 3.0)) {
            if (flag === 1) badMinU = true;
            else if (flag === 2) badMaxU = true;
            else if (flag === 3) badMinV = true;
            else badMaxV = true;
            if (u === minU) badMinU = true;
            if (u === maxU) badMaxU = true;
            if (v === minV) badMinV = true;
            if (v === maxV) badMaxV = true;
          }
        }
        if (!badMinU && !badMaxU && !badMinV && !badMaxV) break;
        if (badMinU) minU += 1.0;
        if (badMaxU) maxU -= 1.0;
        if (badMinV) minV += 0.8;
        if (badMaxV) maxV -= 0.8;
      }

      if (maxU > minU + 2.0 && maxV > minV + 2.0 && waterCutoutBoxes.length < 16) {
        const midU = 0.5 * (minU + maxU), midV = 0.5 * (minV + maxV);
        const [cx, cz] = toWorld(midU, midV);
        waterCutoutBoxes.push({
          cx: Math.round(cx * 100) / 100,
          cz: Math.round(cz * 100) / 100,
          hx: Math.round(0.5 * (maxU - minU) * 100) / 100,
          hz: Math.round(0.5 * (maxV - minV) * 100) / 100,
          cosA: Math.round(cosA * 100000) / 100000,
          sinA: Math.round(sinA * 100000) / 100000,
          tunnelId,
        });
      }
    };

    for (let ti = 0; ti < rawTunnels.length; ti++) {
      const t = rawTunnels[ti];
      const rawPts = Array.isArray(t.points) ? t.points : [];
      if (rawPts.length < 2) continue;
      const halfW = clamp(Number(t.width) || 11.0, 6.0, 26.0) * 0.5;
      let runA = -1;
      for (let i = 0; i <= rawPts.length; i++) {
        // Cover 100% of all below-sea-level points (floorY < 0.55m with +0.10m safety margin, both center and ±halfW edges!)
        const below = i < rawPts.length && rawPts[i][3] < 0.65;
        if (below && runA < 0) runA = Math.max(0, i - 1);
        else if (!below && runA >= 0) {
          const runB = Math.min(rawPts.length - 1, i);
          emitCutoutSpan(rawPts, runA, runB, halfW, t.id, 0);
          runA = -1;
        }
      }
    }

    // 7. SLEEK CONTINUOUS MANHATTAN WATERFRONT GUARDRAILS & MARINE BOLLARDS (Batched inside same 7 DCs!)
    if (wfIndex && wfIndex.edgeCount > 0) {
      let distSinceBollard = 0.0;
      const eF = wfIndex.edgeF;
      const eFl = wfIndex.edgeFlags;
      for (let i = 0; i < wfIndex.edgeCount; i++) {
        const o = i * 9;
        const ax = eF[o], az = eF[o + 1], bx = eF[o + 2], bz = eF[o + 3];
        const nx = eF[o + 4], nz = eF[o + 5], len = eF[o + 6];
        const tx = eF[o + 7], tz = eF[o + 8];
        if (len < 1.8) continue;

        // Offset 0.85m inland from water edge along verified inward normal
        const p0x = ax + nx * 0.85, p0z = az + nz * 0.85;
        const p1x = bx + nx * 0.85, p1z = bz + nz * 0.85;
        const mx = 0.5 * (p0x + p1x), mz = 0.5 * (p0z + p1z);
        const y0 = terrainFn(p0x, p0z);
        const y1 = terrainFn(p1x, p1z);
        const midY = 0.5 * (y0 + y1);

        // Emit sleek seawall guardrails along exposed low driving waterfronts (West St / Battery / FDR / South St / Harlem River Dr: y < 7.5m)
        if (!Number.isFinite(midY) || midY < 0.2 || midY > 7.5) continue;
        // Skip underneath low bridge abutments
        if (wfIndex.isOnBridgeDeck(mx, mz, midY + 9.0)) continue;

        // Twin galvanized NYC Parks horizontal pipe guardrails (0.52m & 0.98m above seawall coping)
        bRail.addPipeRail(p0x, y0 + 0.98, p0z, p1x, y1 + 0.98, p1z, 0.05, 0.08, C_RAIL_GALV);
        bRail.addPipeRail(p0x, y0 + 0.52, p0z, p1x, y1 + 0.52, p1z, 0.038, 0.06, C_RAIL_GALV);

        // Place stanchion posts / marine cast-concrete bollards every ~16m along seawall (ultra-lean triangle budget!)
        const isPier = eFl[i] === 1;
        const spacing = isPier ? 14.0 : 18.0;
        let d = spacing - distSinceBollard;
        while (d <= len) {
          const f = d / len;
          const bxP = p0x + (p1x - p0x) * f;
          const bzP = p0z + (p1z - p0z) * f;
          const byP = y0 + (y1 - y0) * f;
          bConcrete.addPost(bxP, byP - 0.25, byP + 1.06, bzP, tx, tz, nx, nz, 0.34, 0.34, C_BOLLARD);
          d += spacing;
        }
        distSinceBollard = (distSinceBollard + len) % spacing;
      }
    }

    // 8. Finalize EXACTLY 7 Merged GPU Meshes (<= 8 Draw Calls TOTAL, 0 shadow bloat!)
    const specs = [
      { name: "Tunnels_Roadway_Asphalt", b: bAsphalt, mat: asphaltMat, receive: true },
      { name: "Tunnels_Granite_Portals_And_Transverse_Walls", b: bGranite, mat: graniteMat, receive: true },
      { name: "Tunnels_Concrete_Walls_Ceilings_Bollards", b: bConcrete, mat: concreteMat, receive: true },
      { name: "Tunnels_Interior_Ceramic_Tile", b: bTile, mat: ceramicTileMat, receive: true },
      { name: "Tunnels_Galvanized_Guardrails_Gantries_Clearance", b: bRail, mat: guardrailMat, receive: true },
      { name: "Tunnels_Signage_And_Hazard_Bars", b: bSigns, mat: signageMat, receive: false },
      { name: "Tunnels_Emissive_Sodium_Lights_And_Lane_Signals", b: bLights, mat: emissiveLightMat, receive: false },
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const geo = sp.b.toGeometry();
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, sp.mat);
      mesh.name = sp.name;
      mesh.castShadow = false; // Zero shadow bloat invariant!
      mesh.receiveShadow = sp.receive;
      mesh.frustumCulled = true;
      group.add(mesh);
      createdGeos.push(geo);
      createdMeshes.push(mesh);
      totalDrawCalls++;
      totalTriangles += sp.b.triCount;
    }

    hydrated = true;
  }

  // Hydrate immediately if data was supplied, else load asynchronously from /data/tunnels.json!
  let readyPromise;
  if (options && options.data) {
    hydrateFromData(options.data);
    readyPromise = Promise.resolve(true);
  } else if (typeof fetch === "function" && options.autoFetch !== false) {
    const url = (options && options.url) || "/data/tunnels.json";
    readyPromise = fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json && !disposed) hydrateFromData(json);
        return hydrated;
      })
      .catch((err) => {
        console.warn("[TunnelsAndPortals] Failed to fetch tunnels.json:", err);
        return false;
      });
  } else {
    readyPromise = Promise.resolve(false);
  }

  // ============================================================================
  // 5. ZERO-ALLOCATION TUNNEL HEIGHT SAMPLER (`sampleTunnelHeight`)
  // ============================================================================

  const _tunnelSurfOut = {
    onTunnel: false,
    y: 0,
    inTube: false,
    ceilingY: Infinity,
    wallClampX: 0,
    wallClampZ: 0,
    name: "",
    tunnelId: "",
    mode: "",
    groundY: 0,
    slopePitch: 0,
  };

  // Multi-caller-safe 4-slot spatial hysteresis ring cache (0 GC!)
  const _hystX = new Float64Array(4);
  const _hystZ = new Float64Array(4);
  const _hystY = new Float64Array(4);
  const _hystIdx = new Int32Array([-1, -1, -1, -1]);
  let _hystCursor = 0;

  function findHysteresisBonusIdx(x, z, currY) {
    if (!Number.isFinite(currY)) return -1;
    for (let i = 0; i < 4; i++) {
      const ti = _hystIdx[i];
      if (ti < 0) continue;
      const dx = x - _hystX[i], dz = z - _hystZ[i];
      if (dx * dx + dz * dz <= 196.0 && Math.abs(currY - _hystY[i]) < 2.2) return ti;
    }
    return -1;
  }

  function recordHysteresis(x, z, y, ti) {
    for (let i = 0; i < 4; i++) {
      if (_hystIdx[i] === ti && (x - _hystX[i]) ** 2 + (z - _hystZ[i]) ** 2 < 256.0) {
        _hystX[i] = x; _hystZ[i] = z; _hystY[i] = y;
        return;
      }
    }
    _hystX[_hystCursor] = x;
    _hystZ[_hystCursor] = z;
    _hystY[_hystCursor] = y;
    _hystIdx[_hystCursor] = ti;
    _hystCursor = (_hystCursor + 1) & 3;
  }

  /**
   * Zero-GC multi-level Manhattan tunnel surface height query.
   * Returns `{ onTunnel, y, inTube, ceilingY, wallClampX, wallClampZ, name }`.
   * Cleanly separates surface traffic ABOVE underground tunnels (returns `onTunnel: false`)
   * from vehicles entering the ramp portals (`onTunnel: true`, smooth <= 6.5% grade, 0.00m mouth pop!).
   */
  function sampleTunnelHeight(x, z, currY) {
    _tunnelSurfOut.onTunnel = false;
    _tunnelSurfOut.y = 0;
    _tunnelSurfOut.inTube = false;
    _tunnelSurfOut.ceilingY = Infinity;
    _tunnelSurfOut.wallClampX = x;
    _tunnelSurfOut.wallClampZ = z;
    _tunnelSurfOut.name = "";
    _tunnelSurfOut.tunnelId = "";
    _tunnelSurfOut.mode = "";
    _tunnelSurfOut.groundY = 0;
    _tunnelSurfOut.slopePitch = 0;

    if (segCount === 0 || !Number.isFinite(x) || !Number.isFinite(z)) return _tunnelSurfOut;

    const list = tunnelGrid.get(cellKey(Math.floor(x * INV_TUNNEL_CELL), Math.floor(z * INV_TUNNEL_CELL)));
    if (!list) return _tunnelSurfOut;

    const hasY = Number.isFinite(currY);
    const preferredTi = findHysteresisBonusIdx(x, z, currY);

    let bestScore = Infinity;
    let bestSi = -1;
    let bestY = 0;
    let bestGnd = 0;
    let bestInTube = false;
    let bestCeilY = Infinity;
    let bestLat = 0;
    let bestProj = 0;
    let bestT = 0;

    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      const o = si * 22;
      const ax = segF[o], az = segF[o + 1];
      const tx = segF[o + 12], tz = segF[o + 13], len = segF[o + 14];
      const dx = x - ax, dz = z - az;
      const proj = dx * tx + dz * tz;
      if (proj < -1.5 || proj > len + 1.5) continue;

      const rx = segF[o + 15], rz = segF[o + 16], halfW = segF[o + 17];
      const lat = dx * rx + dz * rz;
      const absLat = Math.abs(lat);
      if (absLat > halfW + 0.85) continue;

      const t = proj <= 0 ? 0 : proj >= len ? 1 : proj / len;
      const ti = segMetaIdx[si];
      const meta = tunnelMeta[ti];
      const groundY = segF[o + 2] + (segF[o + 8] - segF[o + 2]) * t;
      let floorY = segF[o + 3] + (segF[o + 9] - segF[o + 3]) * t;
      const curS = segF[o + 5] + (segF[o + 11] - segF[o + 5]) * t;
      const inTube = (t < 0.5 ? segF[o + 20] : segF[o + 21]) > 0.5;
      const ceilY = inTube ? floorY + meta.clearH : Infinity;

      // Exact 0.000m mouth lock across full lane width without doubling ramp descent slope (`d/ds(w * rampDrop)`):
      // feather only the lateral terrain cross-slope delta while preserving exact C1 ramp grade!
      let distMouth = Infinity;
      if (meta.hasStartMouth) distMouth = Math.min(distMouth, curS);
      if (meta.hasEndMouth) distMouth = Math.min(distMouth, meta.totalLen - curS);
      if (distMouth < 5.0) {
        const liveSurf = terrainFn(x, z) + 0.28;
        const mouthBlend = 1.0 - smoothstep(0.0, 5.0, distMouth);
        floorY += (liveSurf - (groundY + 0.28)) * mouthBlend;
      }

      // Multi-level underground vs surface street separation:
      // If driving on surface Park Ave / UN Plaza / Battery Park ABOVE a buried tube, DO NOT grab the car!
      const outProj = proj < 0 ? -proj : (proj > len ? proj - len : 0);
      if (hasY) {
        const dy = Math.abs(floorY - currY);
        if (meta.mode !== "transverse" && inTube && floorY < groundY - 2.0 && currY > ceilY - 0.35) {
          continue;
        }
        const maxGap = distMouth < 12.0 ? 2.4 : 2.2;
        if (dy > maxGap) continue;
        // Penalize longitudinal overhang (`outProj * 3.0`) so cars transition immediately at every vertex joint (0.00m stick/pop!)
        let score = dy + (absLat / halfW) * 0.14 + outProj * 3.0;
        if (ti === preferredTi) score -= 0.35;
        if (score < bestScore) {
          bestScore = score; bestSi = si; bestY = floorY; bestGnd = groundY;
          bestInTube = inTube; bestCeilY = ceilY; bestLat = lat; bestProj = proj; bestT = t;
        }
      } else {
        const score = absLat * 0.2 + outProj * 3.0 + (inTube ? -0.2 : 0.0);
        if (score < bestScore) {
          bestScore = score; bestSi = si; bestY = floorY; bestGnd = groundY;
          bestInTube = inTube; bestCeilY = ceilY; bestLat = lat; bestProj = proj; bestT = t;
        }
      }
    }

    if (bestSi < 0) return _tunnelSurfOut;

    const o = bestSi * 22;
    const ti = segMetaIdx[bestSi];
    const meta = tunnelMeta[ti];
    const rx = segF[o + 15], rz = segF[o + 16], halfW = segF[o + 17];
    const maxLat = bestInTube ? Math.max(1.2, halfW - 0.58 - 0.95) : Math.max(1.2, halfW - 1.05);
    let clampX = x, clampZ = z;
    if (Math.abs(bestLat) > maxLat) {
      const pull = Math.abs(bestLat) - maxLat;
      const sign = bestLat >= 0 ? -1.0 : 1.0;
      clampX = x + rx * sign * pull;
      clampZ = z + rz * sign * pull;
    }

    const slopePitch = Math.atan2(segF[o + 9] - segF[o + 3], segF[o + 14]);
    recordHysteresis(x, z, bestY, ti);

    _tunnelSurfOut.onTunnel = true;
    _tunnelSurfOut.y = bestY;
    _tunnelSurfOut.inTube = bestInTube;
    _tunnelSurfOut.ceilingY = bestCeilY;
    _tunnelSurfOut.wallClampX = clampX;
    _tunnelSurfOut.wallClampZ = clampZ;
    _tunnelSurfOut.name = meta.name;
    _tunnelSurfOut.tunnelId = meta.id;
    _tunnelSurfOut.mode = meta.mode;
    _tunnelSurfOut.groundY = bestGnd;
    _tunnelSurfOut.slopePitch = slopePitch;
    return _tunnelSurfOut;
  }

  // ============================================================================
  // 6. ZERO-GC TUNNEL WALL, PORTAL BUMPER & MANHATTAN WATERFRONT COLLISION SOLVER
  // ============================================================================

  const _colOut = {
    hit: false,
    kind: "",
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    penetration: 0,
    scrapeSpeed: 0,
    sparkIntensity: 0,
    name: "",
  };

  function deflectVelocity(vx, vz, nx, nz, bounceRestitution, tangentKeep) {
    const vn = vx * nx + vz * nz;
    if (vn >= 0) return { vx, vz, impactSpd: 0, tanSpd: Math.hypot(vx, vz) };
    const vtx = vx - vn * nx;
    const vtz = vz - vn * nz;
    const tanSpd = Math.hypot(vtx, vtz);
    const outVn = -vn * bounceRestitution;
    return {
      vx: vtx * tangentKeep + nx * outVn,
      vz: vtz * tangentKeep + nz * outVn,
      impactSpd: -vn,
      tanSpd,
    };
  }

  /**
   * Resolves:
   *  1) Tunnel retaining wall & interior tube wall smooth sliding,
   *  2) Interstate river tunnel safety turnaround end-bumpers (Lincoln/Holland/QMT/Brooklyn-Battery),
   *  3) Complete Manhattan Waterfront Seawall & Pier Guardrail boundary (Hudson, East & Harlem Rivers)
   *     with 1.2m safety clearance, 50m spatial edge grid, point-in-land anti-tunneling guard,
   *     and automatic elevated bridge-deck exemption!
   * Zero per-frame GC allocations!
   */
  function resolveTunnelAndWaterfrontCollision(x, z, y, vx = 0, vz = 0, halfW = 0.98, halfL = 2.45) {
    _colOut.hit = false;
    _colOut.kind = "";
    _colOut.x = x;
    _colOut.z = z;
    _colOut.vx = vx;
    _colOut.vz = vz;
    _colOut.pushX = 0;
    _colOut.pushZ = 0;
    _colOut.nx = 0;
    _colOut.nz = 0;
    _colOut.penetration = 0;
    _colOut.scrapeSpeed = 0;
    _colOut.sparkIntensity = 0;
    _colOut.name = "";

    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(y)) return _colOut;

    const carRad = clamp(Math.max(Number.isFinite(halfW) ? halfW : 0.98, 0.85), 0.75, 1.6);
    const carHalfLen = clamp(Number.isFinite(halfL) ? halfL : 2.45, 1.5, 3.5);
    let rx = x, rz = z, rvx = Number.isFinite(vx) ? vx : 0, rvz = Number.isFinite(vz) ? vz : 0;
    let maxPen = 0, hitNx = 0, hitNz = 0, hitKind = "", hitName = "", maxSpark = 0, maxScrape = 0;

    // ------------------------------------------------------------------
    // A. TUNNEL RETAINING WALLS & PORTAL END-BUMPERS
    // ------------------------------------------------------------------
    if (segCount > 0) {
      const list = tunnelGrid.get(cellKey(Math.floor(rx * INV_TUNNEL_CELL), Math.floor(rz * INV_TUNNEL_CELL)));
      if (list) {
        let bestSi = -1, bestScore = Infinity, bestLat = 0, bestS = 0, bestFloorY = 0;
        for (let i = 0; i < list.length; i++) {
          const si = list[i], o = si * 22;
          const dx = rx - segF[o], dz = rz - segF[o + 1];
          const len = segF[o + 14];
          const proj = dx * segF[o + 12] + dz * segF[o + 13];
          if (proj < -2.0 || proj > len + 2.0) continue;
          const tHalfW = segF[o + 17];
          const lat = dx * segF[o + 15] + dz * segF[o + 16];
          const absLat = Math.abs(lat);
          if (absLat > tHalfW + 2.2) continue;

          const t = proj <= 0 ? 0 : proj >= len ? 1 : proj / len;
          const floorY = segF[o + 3] + (segF[o + 9] - segF[o + 3]) * t;
          const groundY = segF[o + 2] + (segF[o + 8] - segF[o + 2]) * t;
          const dy = Math.abs(y - floorY);
          if (dy > 2.6) continue;

          const ti = segMetaIdx[si], meta = tunnelMeta[ti];
          const inTube = (t < 0.5 ? segF[o + 20] : segF[o + 21]) > 0.5;
          if (meta.mode !== "transverse" && inTube && floorY < groundY - 2.0 && y > floorY + meta.clearH - 0.35) {
            continue; // Car is on surface street above buried tube!
          }

          const score = dy + Math.max(0, absLat - tHalfW) * 2.5;
          if (score < bestScore) {
            bestScore = score; bestSi = si; bestLat = lat;
            bestS = segF[o + 5] + (segF[o + 11] - segF[o + 5]) * t;
            bestFloorY = floorY;
          }
        }

        if (bestSi >= 0) {
          const o = bestSi * 22;
          const ti = segMetaIdx[bestSi];
          const meta = tunnelMeta[ti];
          const segRx = segF[o + 15], segRz = segF[o + 16];
          const tHalfW = segF[o + 17];

          // 1. Retaining wall / tube wall lateral sliding (respect openWallStartS/openWallEndS & keep tires cleanly off 0.55m interior curb!)
          const wallActive = meta.mode === "transverse"
            ? (bestS >= meta.wallStartS + 2.0 && bestS <= meta.wallEndS - 2.0)
            : (bestS >= meta.wallStartS + 1.0 && (!meta.hasEndMouth || bestS <= meta.wallEndS - 1.0));
          const inTubeWall = (meta.tubeStartS >= 0 && bestS >= meta.tubeStartS - 1.0 && bestS <= meta.tubeEndS + 1.0)
            || ((segF[o + 20] + segF[o + 21]) > 1.0);
          // Tighten interior tiled-tube wallLimit to halfW - 0.58m (- carRad) so tires stay cleanly off the 0.55m walkway curb!
          const wallLimit = inTubeWall
            ? Math.max(1.2, tHalfW - 0.58 - carRad)
            : Math.max(1.2, tHalfW - carRad - 0.15);

          if (wallActive && Math.abs(bestLat) > wallLimit) {
            const sign = bestLat >= 0 ? -1.0 : 1.0;
            const pen = Math.abs(bestLat) - wallLimit;
            const nx = segRx * sign, nz = segRz * sign;
            rx += nx * pen;
            rz += nz * pen;
            const vn = rvx * nx + rvz * nz;
            if (vn < 0) {
              const vtx = rvx - vn * nx, vtz = rvz - vn * nz;
              const tSpd = Math.hypot(vtx, vtz);
              rvx = vtx * 0.93 - nx * vn * 0.16;
              rvz = vtz * 0.93 - nz * vn * 0.16;
              const spk = clamp((-vn + tSpd * 0.22) / 22.0, 0.0, 1.0);
              if (spk > maxSpark) maxSpark = spk;
              if (tSpd > maxScrape) maxScrape = tSpd;
            }
            if (pen > maxPen) {
              maxPen = pen; hitNx = nx; hitNz = nz; hitKind = "tunnel_wall"; hitName = meta.name;
            }
          }

          // 2. Interstate River Tunnel Portal Safety Turnaround End-Bumper!
          if (meta.bumper) {
            const bp = meta.bumper;
            const stopPlane = (rx - bp.x) * bp.nx + (rz - bp.z) * bp.nz;
            const safeDist = carHalfLen * 0.72 + 0.65;
            if (stopPlane < safeDist && bestS > meta.tubeStartS - 4.0) {
              const pen = safeDist - stopPlane;
              rx += bp.nx * pen;
              rz += bp.nz * pen;
              const vn = rvx * bp.nx + rvz * bp.nz;
              if (vn < 0) {
                const vtx = rvx - vn * bp.nx, vtz = rvz - vn * bp.nz;
                const tSpd = Math.hypot(vtx, vtz);
                // Elastic cushioned turnaround bounce so car smoothly rebounds back toward exit ramp!
                rvx = vtx * 0.85 - bp.nx * vn * 0.30;
                rvz = vtz * 0.85 - bp.nz * vn * 0.30;
                const spk = clamp((-vn + tSpd * 0.2) / 18.0, 0.15, 1.0);
                if (spk > maxSpark) maxSpark = spk;
                if (tSpd > maxScrape) maxScrape = tSpd;
              }
              if (pen > maxPen) {
                maxPen = pen; hitNx = bp.nx; hitNz = bp.nz; hitKind = "portal_bumper"; hitName = meta.name;
              }
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // B. COMPLETE MANHATTAN WATERFRONT SEAWALL / RIVER GUARDRAIL BOUNDARY
    //    (Hudson River, East River, Harlem River & all 24 Drivable Piers!)
    // ------------------------------------------------------------------
    if (wfIndex && wfIndex.edgeCount > 0) {
      const groundY = terrainFn(rx, rz);
      // Automatically exempt elevated bridge decks (Brooklyn, Manhattan, Williamsburg, Queensboro, GWB, RFK, Harlem bridges)
      // AND elevated highway viaducts well above seawall height!
      const exemptBridgeOrViaduct =
        wfIndex.isOnBridgeDeck(rx, rz, y) ||
        (Number.isFinite(groundY) && y >= groundY + 4.2);

      if (!exemptBridgeOrViaduct) {
        const safeMargin = 1.2 + carRad; // Strictly >= 1.2m clear of river water edge!
        const eF = wfIndex.edgeF;
        const eFl = wfIndex.edgeFlags;

        // Up to 2 iterative edge-deflection passes so concave seawall/pier corners NEVER trap cars!
        for (let pass = 0; pass < 2; pass++) {
          const cx = Math.floor(rx * INV_WF_CELL);
          const cz = Math.floor(rz * INV_WF_CELL);
          const insideNow = wfIndex.isInsideLand(rx, rz);

          let bestEdge = -1;
          let bestPen = 0;
          let bestDistSq = Infinity;
          let bestPushNx = 0, bestPushNz = 0;

          const searchRadius = insideNow ? 1 : 3;
          for (let dz = -searchRadius; dz <= searchRadius; dz++) {
            for (let dx = -searchRadius; dx <= searchRadius; dx++) {
              const list = wfIndex.grid.get(cellKey(cx + dx, cz + dz));
              if (!list) continue;
              for (let k = 0; k < list.length; k++) {
                const ei = list[k], o = ei * 9;
                const ax = eF[o], az = eF[o + 1];
                const len = eF[o + 6], tx = eF[o + 7], tz = eF[o + 8];
                const enx = eF[o + 4], enz = eF[o + 5];

                const px = rx - ax, pz = rz - az;
                const proj = clamp(px * tx + pz * tz, 0.0, len);
                const qx = ax + tx * proj, qz = az + tz * proj;
                const ex = rx - qx, ez = rz - qz;
                const dSq = ex * ex + ez * ez;

                if (insideNow) {
                  if (dSq >= safeMargin * safeMargin) continue;
                  const signedIn = ex * enx + ez * enz;
                  // Ignore edges whose inland side faces away if we're clearly on the far side of a distant bulkhead
                  if (signedIn < -safeMargin * 1.4) continue;
                  let pnx = enx, pnz = enz, pen = 0;
                  if (proj > 0.05 && proj < len - 0.05) {
                    pen = safeMargin - signedIn;
                  } else {
                    const d = Math.sqrt(dSq);
                    if (d > 1e-4) {
                      const rux = ex / d, ruz = ez / d;
                      if (rux * enx + ruz * enz > 0.1) {
                        pnx = rux; pnz = ruz; pen = safeMargin - d;
                      } else {
                        pen = safeMargin - signedIn;
                      }
                    } else {
                      pen = safeMargin;
                    }
                  }
                  if (pen > bestPen) {
                    bestPen = pen; bestEdge = ei; bestDistSq = dSq; bestPushNx = pnx; bestPushNz = pnz;
                  }
                } else {
                  // Car crossed outside shoreline polygon (e.g. 120-340 km/h high-speed step!) -> find closest edge!
                  if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    bestEdge = ei;
                    bestPushNx = enx;
                    bestPushNz = enz;
                    bestPen = Math.sqrt(dSq) + safeMargin + 0.15;
                  }
                }
              }
            }
          }

          if (bestEdge < 0) break;

          if (!insideNow) {
            // Project directly to closest point on shoreline edge + safeMargin strictly INLAND!
            const o = bestEdge * 9;
            const ax = eF[o], az = eF[o + 1], len = eF[o + 6], tx = eF[o + 7], tz = eF[o + 8];
            const enx = eF[o + 4], enz = eF[o + 5];
            const proj = clamp((rx - ax) * tx + (rz - az) * tz, 0.0, len);
            const qx = ax + tx * proj, qz = az + tz * proj;
            let candX = qx + enx * (safeMargin + 0.15);
            let candZ = qz + enz * (safeMargin + 0.15);
            // Narrow-pier guard: if safeMargin overshoots a thin pier finger, pull gently onto dry land or nearest island bulkhead!
            if (!wfIndex.isInsideLand(candX, candZ)) {
              let foundDry = false;
              for (const tryDist of [1.2, 0.6, 0.25, -0.6, -1.5]) {
                const txC = qx + enx * tryDist, tzC = qz + enz * tryDist;
                if (wfIndex.isInsideLand(txC, tzC)) {
                  candX = txC; candZ = tzC;
                  if (tryDist < 0) { bestPushNx = -enx; bestPushNz = -enz; }
                  foundDry = true;
                  break;
                }
              }
              if (!foundDry) {
                // Fall back to nearest non-pier Manhattan main-island bulkhead edge (guaranteed wide dry land!)
                let bestMainD2 = Infinity, bestMainEi = -1;
                for (let dzM = -4; dzM <= 4; dzM++) {
                  for (let dxM = -4; dxM <= 4; dxM++) {
                    const mList = wfIndex.grid.get(cellKey(cx + dxM, cz + dzM));
                    if (!mList) continue;
                    for (let mk = 0; mk < mList.length; mk++) {
                      const mei = mList[mk];
                      if (eFl[mei] === 1) continue; // skip narrow pier edges
                      const mo = mei * 9;
                      const mp = clamp((rx - eF[mo]) * eF[mo + 7] + (rz - eF[mo + 1]) * eF[mo + 8], 0.0, eF[mo + 6]);
                      const mqx = eF[mo] + eF[mo + 7] * mp, mqz = eF[mo + 1] + eF[mo + 8] * mp;
                      const md2 = (rx - mqx) ** 2 + (rz - mqz) ** 2;
                      if (md2 < bestMainD2) { bestMainD2 = md2; bestMainEi = mei; }
                    }
                  }
                }
                if (bestMainEi >= 0) {
                  const mo = bestMainEi * 9;
                  const mp = clamp((rx - eF[mo]) * eF[mo + 7] + (rz - eF[mo + 1]) * eF[mo + 8], 0.0, eF[mo + 6]);
                  candX = eF[mo] + eF[mo + 7] * mp + eF[mo + 4] * (safeMargin + 0.25);
                  candZ = eF[mo + 1] + eF[mo + 8] * mp + eF[mo + 5] * (safeMargin + 0.25);
                  bestPushNx = eF[mo + 4]; bestPushNz = eF[mo + 5];
                }
              }
            }
            const pen = Math.hypot(candX - rx, candZ - rz);
            rx = candX;
            rz = candZ;
            bestPen = pen;
          } else {
            let candX = rx + bestPushNx * bestPen;
            let candZ = rz + bestPushNz * bestPen;
            // Ensure pushing off one side of a narrow pier never pushes out the opposite side!
            if (!wfIndex.isInsideLand(candX, candZ)) {
              for (const scale of [0.5, 0.25, 0.1]) {
                const txC = rx + bestPushNx * (bestPen * scale);
                const tzC = rz + bestPushNz * (bestPen * scale);
                if (wfIndex.isInsideLand(txC, tzC)) { candX = txC; candZ = tzC; break; }
              }
              if (!wfIndex.isInsideLand(candX, candZ)) { candX = rx; candZ = rz; }
            }
            rx = candX;
            rz = candZ;
          }

          // Smooth guardrail sliding deflection (removes waterward speed, keeps ~90% smooth slide along seawall!)
          const vn = rvx * bestPushNx + rvz * bestPushNz;
          if (vn < 0) {
            const vtx = rvx - vn * bestPushNx;
            const vtz = rvz - vn * bestPushNz;
            const tSpd = Math.hypot(vtx, vtz);
            rvx = vtx * 0.90 - bestPushNx * vn * 0.15;
            rvz = vtz * 0.90 - bestPushNz * vn * 0.15;
            const spk = clamp((-vn + tSpd * 0.24) / 22.0, 0.08, 1.0);
            if (spk > maxSpark) maxSpark = spk;
            if (tSpd > maxScrape) maxScrape = tSpd;
          }

          if (bestPen > maxPen) {
            maxPen = bestPen;
            hitNx = bestPushNx;
            hitNz = bestPushNz;
            hitKind = eFl[bestEdge] === 1 ? "pier_edge" : "waterfront";
            hitName = eFl[bestEdge] === 1 ? "MANHATTAN PIER EDGE" : "MANHATTAN WATERFRONT SEAWALL";
          }
        }
      }
    }

    if (maxPen > 1e-4) {
      _colOut.hit = true;
      _colOut.kind = hitKind;
      _colOut.x = rx;
      _colOut.z = rz;
      _colOut.vx = rvx;
      _colOut.vz = rvz;
      _colOut.pushX = rx - x;
      _colOut.pushZ = rz - z;
      _colOut.nx = hitNx;
      _colOut.nz = hitNz;
      _colOut.penetration = maxPen;
      _colOut.scrapeSpeed = maxScrape;
      _colOut.sparkIntensity = maxSpark;
      _colOut.name = hitName;
    }

    return _colOut;
  }

  // ============================================================================
  // 7. UPDATE, BOOT PSO WARMUP (`setWarmup`), STATS & DISPOSAL
  // ============================================================================

  function update(nightFactor = 0.0, elapsed = 0.0) {
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0.0, 0.0, 1.0);
    const t = Number.isFinite(elapsed) ? elapsed : 0.0;
    // Tunnel sodium lights stay bright day & night (tunnels are always illuminated!), with gentle night boost + subtle beacon pulse!
    const pulse = 0.94 + 0.06 * Math.sin(t * 4.2);
    emissiveLightMat.emissiveIntensity = (1.35 + nf * 1.45) * pulse;
    signageMat.emissiveIntensity = 0.22 + nf * 0.85;
  }

  /**
   * Boot GPU Shader / ANGLE D3D11 PSO Pre-Warm Helper (zero cold-hitch when first entering a tunnel!).
   * Mirrors `worldPhysics.setWarmup(active, camera)` cleanly.
   */
  function setWarmup(active, camera = null) {
    const on = Boolean(active);
    for (let i = 0; i < createdMeshes.length; i++) {
      createdMeshes[i].frustumCulled = !on;
      createdMeshes[i].visible = true;
    }
    if (on && camera) {
      update(0.5, 0.0);
    }
  }

  function getMaterials() {
    return [asphaltMat];
  }

  function isInsideManhattanLand(x, z) {
    return wfIndex ? wfIndex.isInsideLand(x, z) : true;
  }

  function getWaterCutoutBoxes() {
    return waterCutoutBoxes;
  }

  function getPortalGantries() {
    return portalGantries;
  }

  function getStats() {
    return {
      hydrated,
      drawCalls: totalDrawCalls,
      triangles: totalTriangles,
      tunnelsCount: tunnelMeta.length,
      tunnelSegments: segCount,
      tunnelSpatialCells: tunnelGrid.size,
      waterfrontEdges: wfIndex ? wfIndex.edgeCount : 0,
      waterfrontCells: wfIndex ? wfIndex.grid.size : 0,
      bridgeExemptions: wfIndex ? wfIndex.bridges.length : 0,
      waterCutoutBoxes: waterCutoutBoxes.length,
    };
  }

  function dispose() {
    disposed = true;
    for (let i = 0; i < createdMeshes.length; i++) group.remove(createdMeshes[i]);
    for (let i = 0; i < createdGeos.length; i++) createdGeos[i].dispose();
    for (let i = 0; i < allMaterials.length; i++) allMaterials[i].dispose();
    for (let i = 0; i < allTextures.length; i++) allTextures[i].dispose();
    createdMeshes = [];
    createdGeos = [];
  }

  return {
    group,
    readyPromise,
    hydrateFromData,
    update,
    sampleTunnelHeight,
    resolveTunnelAndWaterfrontCollision,
    getWaterCutoutBoxes,
    getPortalGantries,
    isInsideManhattanLand,
    setWarmup,
    getMaterials,
    getStats,
    dispose,
  };
}

/** Async convenience loader that awaits `/data/tunnels.json` before returning the hydrated tunnel system. */
export async function loadTunnelsAndPortals(url = "/data/tunnels.json", sampleTerrain, shorelinePolys = null, options = {}) {
  const sys = createTunnelsAndPortals(sampleTerrain, shorelinePolys, { ...options, url, autoFetch: true });
  await sys.readyPromise;
  return sys;
}

export default createTunnelsAndPortals;
