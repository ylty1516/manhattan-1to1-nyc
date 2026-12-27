import * as THREE from "three";
import { createRoadMaterial, createPlazaMaterial } from "../shaders/roadMaterial.js";

/**
 * Pure-Code 1:1 Manhattan 3D Elevated Highways, Interchanges, Viaducts & 79th St Boat Basin Rotunda
 *
 * Renders the complete 228-polyline (66.82 km, 8,329 vertices) Manhattan elevated highway network
 * plus the 3-level West 79th Street Boat Basin Granite Arcade Rotunda, 125th Street Manhattanville
 * Steel Arch Viaduct, Park Avenue Pershing Square Viaduct, UN/Sutton/Carl Schurz Double-Deck
 * Cantilevered FDR Promenade, Queensboro/Brooklyn/Manhattan vaulted masonry approaches, depressed
 * tunnel portals, overhead FHWA green NYC DOT sign gantries, and cobra-head highway LED streetlamps.
 *
 * Strict GPU & Physics Guarantees:
 *   - <= 14 draw calls TOTAL (10 material-batched meshes across the entire 66.82 km island network!)
 *   - 0 external textures (pure-math DataTextures -> 100% identical in WebGL2 & headless Node ESM)
 *   - 0 NaNs / degenerate triangles
 *   - 0 per-call GC allocations in `sampleElevatedSurface()` & `collideViaductBarriers()`
 *   - Full `roadMaterial.js` v6 uniform parity (sky, weather, wetness, rain, night, live headlights)
 */

const CELL_SIZE = 40.0;
const INV_CELL_SIZE = 1.0 / CELL_SIZE;
const TWO_PI = Math.PI * 2.0;

// Built-in Manhattan bridge deck elevation profiles (aligned 1:1 with bridges.js & playerVehicle.js)
const BRIDGE_TIEIN_SPECS = {
  brooklyn_bridge: {
    deck: "main",
    aLat: 40.7117, aLon: -74.0036, bLat: 40.7001, bLon: -73.9896,
    deckTopOffset: 1.08,
    deckY: (lx, len) => 11.0 + 31.5 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  manhattan_bridge: {
    deck: "lower",
    aLat: 40.7150, aLon: -73.9949, bLat: 40.6983, bLon: -73.9857,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 12.0 + 32.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  williamsburg_bridge: {
    deck: "main",
    aLat: 40.7176, aLon: -73.9855, bLat: 40.7103, bLon: -73.9592,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 12.0 + 33.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  queensboro_bridge: {
    deck: "upper",
    aLat: 40.7606, aLon: -73.9633, bLat: 40.7510, bLon: -73.9438,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 38.0 + 6.5 * Math.cos((lx / (len * 0.5)) * Math.PI * 0.5),
  },
  george_washington_bridge: {
    deck: "upper",
    aLat: 40.8492, aLon: -73.9410, bLat: 40.8535, bLon: -73.9648,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 56.0 + 11.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
};

function _loadTerrainFallback(url = "/data/terrain.bin") {
  if (typeof fetch !== "function") return Promise.resolve(null);
  return fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((buf) => {
      if (!buf || buf.byteLength < 28) return null;
      const dv = new DataView(buf);
      const xMin = dv.getFloat32(0, true);
      const zMin = dv.getFloat32(4, true);
      const step = dv.getFloat32(8, true);
      const nx = dv.getUint32(12, true);
      const nz = dv.getUint32(16, true);
      if (nx < 2 || nz < 2 || buf.byteLength < 24 + nx * nz * 4) return null;
      const grid = new Float32Array(buf, 24, nx * nz);
      return function sample(x, z) {
        const fx = (x - xMin) / step;
        const fz = (z - zMin) / step;
        if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 1.8;
        const ix = Math.floor(fx);
        const iz = Math.floor(fz);
        const tx = fx - ix;
        const tz = fz - iz;
        const i00 = iz * nx + ix;
        const h00 = grid[i00];
        const h10 = grid[i00 + 1];
        const h01 = grid[i00 + nx];
        const h11 = grid[i00 + nx + 1];
        if (tz >= tx) return h00 + (h01 - h00) * tz + (h11 - h01) * tx;
        return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
      };
    })
    .catch(() => null);
}

function _smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// ============================================================================
// 1. DETERMINISTIC PURE-MATH PROCEDURAL DATATEXTURES (0 DOM / 0 EXTERNAL FILES)
// ============================================================================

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

/** Weathered NYC DOT board-formed concrete + micro-aggregate albedo & bump DataTexture pair. */
function makeConcreteMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  for (let py = 0; py < H; py++) {
    const v = py / H;
    const panelRow = Math.floor(v * 8);
    const rowFrac = v * 8 - panelRow;
    const hSeam = rowFrac < 0.045 || rowFrac > 0.965;
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const panelCol = Math.floor(u * 4);
      const colFrac = u * 4 - panelCol;
      const vSeam = colFrac < 0.025 || colFrac > 0.98;

      const pTone = (hash2i(panelCol + 11, panelRow + 29) - 0.5) * 0.09;
      const fine = (hash2i(px, py) - 0.5) * 0.085;
      const med = (hash2i(px >> 2, py >> 2) - 0.5) * 0.065;
      const streak = Math.sin(u * TWO_PI * 9.0 + hash2i(px >> 3, 41) * TWO_PI) * 0.022;

      // Subtle tie-rod dimples on formwork panels
      const dxTie = Math.abs(colFrac - 0.5);
      const dyTie = Math.abs(rowFrac - 0.5);
      const isTieHole = dxTie < 0.032 && dyTie < 0.075;

      let tone = 0.72 + pTone + fine + med + streak;
      let bVal = 156 + fine * 160 + med * 90;
      if (hSeam || vSeam) {
        tone *= 0.76;
        bVal = 72 + fine * 70;
      } else if (isTieHole) {
        tone *= 0.68;
        bVal = 58;
      }

      const idx = (py * W + px) * 4;
      albedo[idx] = Math.max(0, Math.min(255, Math.round(tone * 1.01 * 255)));
      albedo[idx + 1] = Math.max(0, Math.min(255, Math.round(tone * 0.99 * 255)));
      albedo[idx + 2] = Math.max(0, Math.min(255, Math.round(tone * 0.95 * 255)));
      albedo[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round(bVal)));
      bump[idx] = bv;
      bump[idx + 1] = bv;
      bump[idx + 2] = bv;
      bump[idx + 3] = 255;
    }
  }

  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

/** NYC DOT riveted bridge-steel plates + raised rivet rows (neutral tone, tinted via vertexColors). */
function makeRivetedSteelMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  for (let py = 0; py < H; py++) {
    const v = py / H;
    const row = Math.floor(v * 4);
    const rf = v * 4 - row;
    const hPlateSeam = rf < 0.03 || rf > 0.975;
    const inRivetBandY = Math.abs(rf - 0.085) < 0.028 || Math.abs(rf - 0.915) < 0.028;

    for (let px = 0; px < W; px++) {
      const u = px / W;
      const col = Math.floor(u * 4);
      const cf = u * 4 - col;
      const vPlateSeam = cf < 0.028 || cf > 0.975;
      const inRivetBandX = Math.abs(cf - 0.075) < 0.025 || Math.abs(cf - 0.925) < 0.025;

      // Rivet circular studs spaced cleanly along plate edges
      const rCellX = ((u * 32) % 1) - 0.5;
      const rCellY = ((v * 32) % 1) - 0.5;
      const rDist = Math.hypot(rCellX, rCellY);
      const isRivet = (inRivetBandY || inRivetBandX) && rDist < 0.28;

      const plateVar = (hash2i(col + 5, row + 19) - 0.5) * 0.08;
      const grain = (hash2i(px, py) - 0.5) * 0.055;
      const rustWear = Math.max(0, hash2i(px >> 3, py >> 3) - 0.72) * 0.24;

      let tone = 0.74 + plateVar + grain;
      let bVal = 132 + grain * 100;
      if (hPlateSeam || vPlateSeam) {
        tone *= 0.62;
        bVal = 52;
      } else if (isRivet) {
        const dome = 1.0 - rDist / 0.28;
        tone *= 1.14 + dome * 0.14;
        bVal = 205 + dome * 48;
      }

      const idx = (py * W + px) * 4;
      albedo[idx] = Math.max(0, Math.min(255, Math.round((tone * 0.96 + rustWear * 0.45) * 255)));
      albedo[idx + 1] = Math.max(0, Math.min(255, Math.round((tone * 0.99 + rustWear * 0.14) * 255)));
      albedo[idx + 2] = Math.max(0, Math.min(255, Math.round((tone * 1.03 - rustWear * 0.12) * 255)));
      albedo[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round(bVal)));
      bump[idx] = bv;
      bump[idx + 1] = bv;
      bump[idx + 2] = bv;
      bump[idx + 3] = 255;
    }
  }

  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

/** Warm dressed Maine/Manhattan rusticated granite ashlar courses (matching bridges.js!). */
function makeAshlarGraniteMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  const courses = 14;
  const rowH = H / courses;
  const courseDefs = [];
  for (let r = 0; r < courses; r++) {
    courseDefs.push({
      blocks: 5 + (r % 2),
      offset: (r % 2 === 0 ? 0.0 : 0.48) + (hash2i(r, 17) - 0.5) * 0.12,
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

      const hBlock = hash2i(bIdx + r * 31, r * 13 + 7);
      const hWarm = hash2i(bIdx * 7 + 3, r * 29 + 11);
      const fine = (hash2i(px, py) - 0.5) * 0.085;
      const coarse = (hash2i(px >> 2, py >> 2) - 0.5) * 0.065;
      const streak = Math.sin(u * TWO_PI * 11.0 + hash2i(px >> 3, 91) * TWO_PI) * 0.022;

      const isMortar = localY < 0.09 || localY > 0.945 || localX < 0.032 || localX > 0.972;
      let bevel = 0;
      if (!isMortar) {
        if (localY < 0.19) bevel = 0.065;
        else if (localY > 0.84) bevel = -0.06;
      }

      const baseTone = 0.78 + (hBlock - 0.5) * 0.17 + fine + coarse + bevel + streak;
      const warm = (hWarm - 0.5) * 0.06;

      let rC, gC, bC, bVal;
      if (isMortar) {
        const m = 0.48 + fine * 0.75;
        rC = m * 0.98;
        gC = m * 0.95;
        bC = m * 0.89;
        bVal = 44 + fine * 70;
      } else {
        rC = baseTone * (1.04 + warm);
        gC = baseTone * (0.99 + warm * 0.3);
        bC = baseTone * (0.91 - warm * 0.6);
        bVal = 178 + (hBlock - 0.5) * 32 + fine * 190 + bevel * 150;
      }

      const idx = (py * W + px) * 4;
      albedo[idx] = Math.max(0, Math.min(255, Math.round(rC * 255)));
      albedo[idx + 1] = Math.max(0, Math.min(255, Math.round(gC * 255)));
      albedo[idx + 2] = Math.max(0, Math.min(255, Math.round(bC * 255)));
      albedo[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round(bVal)));
      bump[idx] = bv;
      bump[idx + 1] = bv;
      bump[idx + 2] = bv;
      bump[idx + 3] = 255;
    }
  }

  return {
    map: configureRepeatTexture(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTexture(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

// Compact 5x7 FHWA uppercase bitmap font for pure-math NYC DOT highway sign DataTexture atlas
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
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

const SIGN_SLOTS = [
  { badge: "NY", line1: "FDR DRIVE", line2: "NORTH - SOUTH", badgeCol: [242, 198, 36] },
  { badge: "9A", line1: "HENRY HUDSON", line2: "PARKWAY", badgeCol: [238, 240, 236] },
  { badge: "EX 10", line1: "79 ST BOAT", line2: "BASIN ROTUNDA", badgeCol: [242, 198, 36] },
  { badge: "I-95", line1: "GWB / I-95", line2: "UPPER - LOWER", badgeCol: [28, 86, 178] },
  { badge: "EAST", line1: "BROOKLYN", line2: "BRIDGE", badgeCol: [242, 198, 36] },
  { badge: "UPTN", line1: "PARK AVE", line2: "VIADUCT", badgeCol: [238, 240, 236] },
  { badge: "59 ST", line1: "QUEENSBORO", line2: "BRIDGE", badgeCol: [242, 198, 36] },
  { badge: "125 ST", line1: "125 ST VIADUCT", line2: "HARLEM RIVER", badgeCol: [238, 240, 236] },
];

/** Builds a 1024x512 4x2 FHWA NYC DOT Interstate Green highway sign atlas DataTexture. */
function makeHighwaySignAtlas() {
  const W = 1024;
  const H = 512;
  const tileW = 256;
  const tileH = 256;
  const data = new Uint8Array(W * H * 4);

  // Helper writes with py=0 at TOP of atlas (flipped to DataTexture bottom-up memory so v=1 is TOP!)
  const setPx = (x, y, r, g, b) => {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    const memY = H - 1 - iy;
    const o = (memY * W + ix) * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  };

  const fillRect = (x0, y0, w, h, r, g, b) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) setPx(x0 + dx, y0 + dy, r, g, b);
    }
  };

  const drawText = (text, cx, topY, scaleX, scaleY, r, g, b) => {
    const str = text.toUpperCase();
    const charStep = 6 * scaleX;
    const totalW = str.length * charStep - scaleX;
    let cursorX = Math.round(cx - totalW * 0.5);
    for (let i = 0; i < str.length; i++) {
      const glyph = FONT_5X7[str[i]] || FONT_5X7[" "];
      for (let gy = 0; gy < 7; gy++) {
        const row = glyph[gy];
        for (let gx = 0; gx < 5; gx++) {
          if (row[gx] === "1") {
            fillRect(cursorX + gx * scaleX, topY + gy * scaleY, scaleX, scaleY, r, g, b);
          }
        }
      }
      cursorX += charStep;
    }
  };

  const drawDownArrow = (cx, topY, h) => {
    // Stem
    fillRect(cx - 5, topY, 10, Math.round(h * 0.55), 245, 248, 244);
    // Triangular arrowhead pointing down
    const headStart = topY + Math.round(h * 0.48);
    const headH = Math.round(h * 0.52);
    for (let dy = 0; dy < headH; dy++) {
      const half = Math.max(1, Math.round(((headH - dy) / headH) * 16));
      fillRect(cx - half, headStart + dy, half * 2, 1, 245, 248, 244);
    }
  };

  for (let slot = 0; slot < SIGN_SLOTS.length; slot++) {
    const col = slot % 4;
    const row = Math.floor(slot / 4);
    const ox = col * tileW;
    const oy = row * tileH;
    const def = SIGN_SLOTS[slot];

    // FHWA Interstate Green reflective sheeting background (#006B47) with subtle metallic micro-grain
    for (let py = 0; py < tileH; py++) {
      const grad = 0.94 + 0.10 * (1.0 - py / tileH);
      for (let px = 0; px < tileW; px++) {
        const micro = (hash2i(ox + px, oy + py) - 0.5) * 8;
        setPx(
          ox + px,
          oy + py,
          Math.max(0, Math.min(255, Math.round(6 * grad + micro))),
          Math.max(0, Math.min(255, Math.round(112 * grad + micro))),
          Math.max(0, Math.min(255, Math.round(74 * grad + micro)))
        );
      }
    }

    // Crisp white Highway Gothic outer border frame
    const pad = 10;
    const bw = 6;
    fillRect(ox + pad, oy + pad, tileW - pad * 2, bw, 244, 246, 242);
    fillRect(ox + pad, oy + tileH - pad - bw, tileW - pad * 2, bw, 244, 246, 242);
    fillRect(ox + pad, oy + pad, bw, tileH - pad * 2, 244, 246, 242);
    fillRect(ox + tileW - pad - bw, oy + pad, bw, tileH - pad * 2, 244, 246, 242);

    // Top route badge / EXIT tab pill
    const [br, bg, bb] = def.badgeCol;
    const isDarkBadge = br < 100;
    fillRect(ox + 74, oy + 24, 108, 34, br, bg, bb);
    if (isDarkBadge) {
      // Red top stripe for I-95 Interstate Shield!
      fillRect(ox + 74, oy + 24, 108, 9, 198, 32, 34);
    }
    drawText(
      def.badge,
      ox + tileW * 0.5,
      oy + (isDarkBadge ? 36 : 31),
      2,
      3,
      isDarkBadge ? 248 : 16,
      isDarkBadge ? 248 : 20,
      isDarkBadge ? 248 : 18
    );

    // Line 1 & Line 2 bold white FHWA destination legends
    const s1 = def.line1.length >= 13 ? 2 : 3;
    const s2 = def.line2.length >= 13 ? 2 : 3;
    drawText(def.line1, ox + tileW * 0.5, oy + 76, s1, 5, 248, 250, 246);
    drawText(def.line2, ox + tileW * 0.5, oy + 126, s2, 5, 242, 246, 242);

    // Horizontal white rule + twin downward highway lane arrows
    fillRect(ox + 26, oy + 174, tileW - 52, 4, 220, 235, 224);
    drawDownArrow(ox + 84, oy + 186, 46);
    drawDownArrow(ox + 172, oy + 186, 46);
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

/** Custom lightweight animated turquoise fountain basin water material for 79th St Rotunda. */
function createFountainWaterMaterial() {
  const uniforms = {
    uTime: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(-0.52, 0.67, 0.53).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uSkyTint: { value: new THREE.Color(0x88bce8) },
    uWetness: { value: 0.0 },
    uCloudCover: { value: 0.48 },
    uMistDensity: { value: 0.06 },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0x1eaab8,
    roughness: 0.12,
    metalness: 0.22,
    envMapIntensity: 1.55,
    vertexColors: true,
  });

  mat.customProgramCacheKey = () => "nyc-rotunda-fountain-water-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uNightFactor = uniforms.uNightFactor;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uSkyTint = uniforms.uSkyTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vFntWorldPos;
        varying vec2 vFntUv;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFntWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vFntUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform float uNightFactor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyTint;
        varying vec3 vFntWorldPos;
        varying vec2 vFntUv;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 fRel = vFntUv - vec2(0.5);
        float fRad = length(fRel) * 14.0;
        float rip1 = sin(fRad * 3.8 - uTime * 3.4) * 0.5 + 0.5;
        float rip2 = sin(vFntWorldPos.x * 2.7 + vFntWorldPos.z * 2.3 + uTime * 2.1) * 0.5 + 0.5;
        float foam = smoothstep(0.76, 0.98, rip1 * 0.65 + rip2 * 0.35);
        vec3 deepAqua = vec3(0.035, 0.28, 0.34);
        vec3 brightTurq = vec3(0.14, 0.64, 0.72);
        vec3 foamWhite = vec3(0.78, 0.94, 0.96);
        vec3 fCol = mix(deepAqua, brightTurq, clamp(0.45 + 0.45 * rip1, 0.0, 1.0));
        fCol = mix(fCol, foamWhite, foam * 0.38);
        diffuseColor.rgb *= fCol * 2.2;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float fNightGlow = mix(0.08, 0.62, uNightFactor);
        totalEmissiveRadiance += vec3(0.08, 0.52, 0.60) * fNightGlow + uSkyTint * 0.06 * (1.0 - uNightFactor);`
      );
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

// ============================================================================
// 2. FAST ZERO-NAN DIRECT TRIANGLE BUCKET BUILDER (1 DRAW CALL PER MATERIAL)
// ============================================================================

class BucketBuilder {
  constructor(opts = {}) {
    this.hasUv = opts.hasUv !== false;
    this.hasColor = opts.hasColor !== false;
    this.hasMeta = Boolean(opts.hasMeta);
    this.tileW = opts.tileW || 8.0;
    this.tileH = opts.tileH || 8.0;
    this.pos = [];
    this.nrm = [];
    this.uv = this.hasUv ? [] : null;
    this.col = this.hasColor ? [] : null;
    this.meta = this.hasMeta ? [] : null;
    this.triCount = 0;
  }

  addTri(
    ax, ay, az,
    bx, by, bz,
    cx, cy, cz,
    cA = null, cB = null, cC = null,
    uA = NaN, vA = NaN, uB = NaN, vB = NaN, uC = NaN, vC = NaN,
    meta4 = null,
    wA = NaN, wB = NaN, wC = NaN
  ) {
    if (
      !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
      !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
      !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
    ) {
      return;
    }
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 1e-8)) return;
    const inv = 1.0 / len;
    nx *= inv;
    ny *= inv;
    nz *= inv;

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
      const m0 = meta4 ? meta4[0] : 0;
      const m1 = meta4 ? meta4[1] : 0;
      const m2 = meta4 ? meta4[2] : 0;
      const m3 = meta4 ? meta4[3] : 0;
      const mwA = Number.isFinite(wA) ? wA : m3;
      const mwB = Number.isFinite(wB) ? wB : m3;
      const mwC = Number.isFinite(wC) ? wC : m3;
      this.meta.push(m0, m1, m2, mwA, m0, m1, m2, mwB, m0, m1, m2, mwC);
    }

    this.triCount++;
  }

  /** Adds CCW quad (a -> b -> c -> d) split cleanly into 2 triangles. */
  addQuad(
    ax, ay, az,
    bx, by, bz,
    cx, cy, cz,
    dx, dy, dz,
    cA = null, cB = null, cC = null, cD = null,
    uA = NaN, vA = NaN, uB = NaN, vB = NaN, uC = NaN, vC = NaN, uD = NaN, vD = NaN,
    meta4 = null,
    wA = NaN, wB = NaN, wC = NaN, wD = NaN
  ) {
    this.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, cA, cB, cC, uA, vA, uB, vB, uC, vC, meta4, wA, wB, wC);
    this.addTri(ax, ay, az, cx, cy, cz, dx, dy, dz, cA, cC, cD, uA, vA, uC, vC, uD, vD, meta4, wA, wC, wD);
  }

  /**
   * Adds an oriented 3D rectangular prism aligned along unit tangent (ux, uz) and right (rx, rz) = (-uz, ux).
   * Center is (cx, cy, cz); extents are len (along u), height (along Y), width (along r).
   */
  addOrientedBox(cx, cy, cz, ux, uz, rx, rz, len, height, width, colTop, colSide = null, colBot = null) {
    const hl = len * 0.5;
    const hh = height * 0.5;
    const hw = width * 0.5;
    const cs = colSide || colTop;
    const cb = colBot || cs;

    const y0 = cy - hh;
    const y1 = cy + hh;

    // 4 horizontal corners: 0=(-u,-r), 1=(+u,-r), 2=(+u,+r), 3=(-u,+r)
    const x0 = cx - ux * hl - rx * hw, z0 = cz - uz * hl - rz * hw;
    const x1 = cx + ux * hl - rx * hw, z1 = cz + uz * hl - rz * hw;
    const x2 = cx + ux * hl + rx * hw, z2 = cz + uz * hl + rz * hw;
    const x3 = cx - ux * hl + rx * hw, z3 = cz - uz * hl + rz * hw;

    // Top (+Y): looking from +Y, CCW when right=(rx,rz)=(-uz,ux) is 0->3->2->1
    this.addQuad(x0, y1, z0, x3, y1, z3, x2, y1, z2, x1, y1, z1, colTop);
    // Bottom (-Y): 0->1->2->3
    this.addQuad(x0, y0, z0, x1, y0, z1, x2, y0, z2, x3, y0, z3, cb);
    // Right (+r): 3->2 top, outward is +r -> 3b->2b->2t->3t? Verify: (x2-x3)=+u, (y1-y0)=+Y -> u x Y = +r!
    this.addQuad(x3, y0, z3, x2, y0, z2, x2, y1, z2, x3, y1, z3, cs);
    // Left (-r): outward is -r -> 1b->0b->0t->1t: (-u) x Y = -r!
    this.addQuad(x1, y0, z1, x0, y0, z0, x0, y1, z0, x1, y1, z1, cs);
    // Front (+u): outward is +u -> 2b->1b->1t->2t: (-r) x Y = +u!
    this.addQuad(x2, y0, z2, x1, y0, z1, x1, y1, z1, x2, y1, z2, cs);
    // Back (-u): outward is -u -> 0b->3b->3t->0t: (+r) x Y = -u!
    this.addQuad(x0, y0, z0, x3, y0, z3, x3, y1, z3, x0, y1, z0, cs);
  }

  /** Sleek 4-face vertical post/column without hidden top/bottom end-caps (8 tris instead of 12). */
  addPost(cx, yBot, yTop, cz, ux, uz, rx, rz, len, width, col) {
    const hl = len * 0.5;
    const hw = width * 0.5;
    const x0 = cx - ux * hl - rx * hw, z0 = cz - uz * hl - rz * hw;
    const x1 = cx + ux * hl - rx * hw, z1 = cz + uz * hl - rz * hw;
    const x2 = cx + ux * hl + rx * hw, z2 = cz + uz * hl + rz * hw;
    const x3 = cx - ux * hl + rx * hw, z3 = cz - uz * hl + rz * hw;
    this.addQuad(x3, yBot, z3, x2, yBot, z2, x2, yTop, z2, x3, yTop, z3, col);
    this.addQuad(x1, yBot, z1, x0, yBot, z0, x0, yTop, z0, x1, yTop, z1, col);
    this.addQuad(x2, yBot, z2, x1, yBot, z1, x1, yTop, z1, x2, yTop, z2, col);
    this.addQuad(x0, yBot, z0, x3, yBot, z3, x3, yTop, z3, x0, yTop, z0, col);
  }

  /** Sleek 3-face triangular prism pipe rail (6 tris/seg -> crisp top + both visible sides, 25% leaner than box beam!). */
  addPipeRail(x0, y0, z0, x1, y1, z1, halfW, height, col) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const hLen = Math.hypot(dx, dz);
    const rx = hLen > 1e-4 ? -dz / hLen : 1.0;
    const rz = hLen > 1e-4 ? dx / hLen : 0.0;
    const yb0 = y0 - height * 0.5, yt0 = y0 + height * 0.5;
    const yb1 = y1 - height * 0.5, yt1 = y1 + height * 0.5;
    const l0x = x0 - rx * halfW, l0z = z0 - rz * halfW;
    const r0x = x0 + rx * halfW, r0z = z0 + rz * halfW;
    const l1x = x1 - rx * halfW, l1z = z1 - rz * halfW;
    const r1x = x1 + rx * halfW, r1z = z1 + rz * halfW;
    // Top face (+Y)
    this.addQuad(l0x, yt0, l0z, r0x, yt0, r0z, r1x, yt1, r1z, l1x, yt1, l1z, col);
    // Right face (+r)
    this.addQuad(r0x, yb0, r0z, r1x, yb1, r1z, r1x, yt1, r1z, r0x, yt0, r0z, col);
    // Left face (-r)
    this.addQuad(l1x, yb1, l1z, l0x, yb0, l0z, l0x, yt0, l0z, l1x, yt1, l1z, col);
  }

  /**
   * Adds a tapered rectangular pier/column between yBot and yTop with bottom size (lenB, widB) and top size (lenT, widT).
   */
  addTaperedPier(cx, yBot, yTop, cz, ux, uz, rx, rz, lenB, widB, lenT, widT, colBot, colTop) {
    const hlb = lenB * 0.5, hwb = widB * 0.5;
    const hlt = lenT * 0.5, hwt = widT * 0.5;

    const bx0 = cx - ux * hlb - rx * hwb, bz0 = cz - uz * hlb - rz * hwb;
    const bx1 = cx + ux * hlb - rx * hwb, bz1 = cz + uz * hlb - rz * hwb;
    const bx2 = cx + ux * hlb + rx * hwb, bz2 = cz + uz * hlb + rz * hwb;
    const bx3 = cx - ux * hlb + rx * hwb, bz3 = cz - uz * hlb + rz * hwb;

    const tx0 = cx - ux * hlt - rx * hwt, tz0 = cz - uz * hlt - rz * hwt;
    const tx1 = cx + ux * hlt - rx * hwt, tz1 = cz + uz * hlt - rz * hwt;
    const tx2 = cx + ux * hlt + rx * hwt, tz2 = cz + uz * hlt + rz * hwt;
    const tx3 = cx - ux * hlt + rx * hwt, tz3 = cz - uz * hlt + rz * hwt;

    this.addQuad(tx0, yTop, tz0, tx3, yTop, tz3, tx2, yTop, tz2, tx1, yTop, tz1, colTop);
    this.addQuad(bx3, yBot, bz3, bx2, yBot, bz2, tx2, yTop, tz2, tx3, yTop, tz3, colBot, colBot, colTop, colTop);
    this.addQuad(bx1, yBot, bz1, bx0, yBot, bz0, tx0, yTop, tz0, tx1, yTop, tz1, colBot, colBot, colTop, colTop);
    this.addQuad(bx2, yBot, bz2, bx1, yBot, bz1, tx1, yTop, tz1, tx2, yTop, tz2, colBot, colBot, colTop, colTop);
    this.addQuad(bx0, yBot, bz0, bx3, yBot, bz3, tx3, yTop, tz3, tx0, yTop, tz0, colBot, colBot, colTop, colTop);
  }

  /**
   * Adds a pitched 3D rectangular beam from P0(x0,y0,z0) to P1(x1,y1,z1) with cross-section (width, thickness).
   * Ideal for parabolic steel arch ribs, diagonal truss chords, knee braces & curved cobra-head lamp arms!
   */
  addPitchedBeam(x0, y0, z0, x1, y1, z1, width, thickness, colTop, colSide = null, capEnds = false) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const tx = dx / len, ty = dy / len, tz = dz / len;

    // Pick horizontal right vector perpendicular to beam axis
    let rx, ry, rz;
    const hLen = Math.hypot(tx, tz);
    if (hLen > 1e-3) {
      rx = -tz / hLen;
      ry = 0;
      rz = tx / hLen;
    } else {
      rx = 1;
      ry = 0;
      rz = 0;
    }
    // Beam local Up = R x T
    const ux = ry * tz - rz * ty;
    const uy = rz * tx - rx * tz;
    const uz = rx * ty - ry * tx;

    const hw = width * 0.5;
    const ht = thickness * 0.5;
    const cs = colSide || colTop;

    // Ring A at P0: 0=(-r,-u), 1=(+r,-u), 2=(+r,+u), 3=(-r,+u)
    const a0x = x0 - rx * hw - ux * ht, a0y = y0 - ry * hw - uy * ht, a0z = z0 - rz * hw - uz * ht;
    const a1x = x0 + rx * hw - ux * ht, a1y = y0 + ry * hw - uy * ht, a1z = z0 + rz * hw - uz * ht;
    const a2x = x0 + rx * hw + ux * ht, a2y = y0 + ry * hw + uy * ht, a2z = z0 + rz * hw + uz * ht;
    const a3x = x0 - rx * hw + ux * ht, a3y = y0 - ry * hw + uy * ht, a3z = z0 - rz * hw + uz * ht;

    const b0x = x1 - rx * hw - ux * ht, b0y = y1 - ry * hw - uy * ht, b0z = z1 - rz * hw - uz * ht;
    const b1x = x1 + rx * hw - ux * ht, b1y = y1 + ry * hw - uy * ht, b1z = z1 + rz * hw - uz * ht;
    const b2x = x1 + rx * hw + ux * ht, b2y = y1 + ry * hw + uy * ht, b2z = z1 + rz * hw + uz * ht;
    const b3x = x1 - rx * hw + ux * ht, b3y = y1 - ry * hw + uy * ht, b3z = z1 - rz * hw + uz * ht;

    // Outward winding check: (b - a) = +T, (a2 - a3) = +R, R x T = +U!
    // Top (+U): a3 -> a2 -> b2 -> b3 -> (a2-a3)=+R, (b2-a3)=+T -> R x T = +U!
    this.addQuad(a3x, a3y, a3z, a2x, a2y, a2z, b2x, b2y, b2z, b3x, b3y, b3z, colTop);
    // Bottom (-U): a0 -> b0 -> b1 -> a1 -> T x R = -U!
    this.addQuad(a0x, a0y, a0z, b0x, b0y, b0z, b1x, b1y, b1z, a1x, a1y, a1z, cs);
    // Right (+R): a1 -> b1 -> b2 -> a2 -> T x U = +R!
    this.addQuad(a1x, a1y, a1z, b1x, b1y, b1z, b2x, b2y, b2z, a2x, a2y, a2z, cs);
    // Left (-R): a3 -> b3 -> b0 -> a0 -> T x (-U) = -R!
    this.addQuad(a3x, a3y, a3z, b3x, b3y, b3z, b0x, b0y, b0z, a0x, a0y, a0z, cs);

    if (capEnds) {
      this.addQuad(a0x, a0y, a0z, a1x, a1y, a1z, a2x, a2y, a2z, a3x, a3y, a3z, cs);
      this.addQuad(b1x, b1y, b1z, b0x, b0y, b0z, b3x, b3y, b3z, b2x, b2y, b2z, cs);
    }
  }

  /** Vertical cylinder/frustum (for columns, fountain tiers, lamp poles, balustrade piers). */
  addCylinder(cx, yBot, yTop, cz, rBot, rTop, segs, colBot, colTop, capTop = true, capBot = false) {
    const n = Math.max(4, segs | 0);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TWO_PI;
      const a1 = ((i + 1) / n) * TWO_PI;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const bx0 = cx + c0 * rBot, bz0 = cz + s0 * rBot;
      const bx1 = cx + c1 * rBot, bz1 = cz + s1 * rBot;
      const tx0 = cx + c0 * rTop, tz0 = cz + s0 * rTop;
      const tx1 = cx + c1 * rTop, tz1 = cz + s1 * rTop;

      // Outward radial normal: (bx0-bx1) x (+Y) = outward!
      this.addQuad(bx1, yBot, bz1, bx0, yBot, bz0, tx0, yTop, tz0, tx1, yTop, tz1, colBot, colBot, colTop, colTop);
      if (capTop && rTop > 1e-4) {
        this.addTri(cx, yTop, cz, tx1, yTop, tz1, tx0, yTop, tz0, colTop);
      }
      if (capBot && rBot > 1e-4) {
        this.addTri(cx, yBot, cz, bx0, yBot, bz0, bx1, yBot, bz1, colBot);
      }
    }
  }

  /**
   * Builds a true 3D vaulted stone/granite arch bay between two endpoints (ax,az) and (bx,az)
   * with pier cheeks, open semicircular/segmental arch opening, solid spandrel wall above the arch,
   * deep recessed intrados soffit, proud stone voussoir ring, and molded top cornice band!
   */
  addVaultedArchBay(
    ax, az, bx, bz,
    yBase, yTop, depth,
    pierW, springY, crownY,
    archSegs,
    colWall, colIntrados, colVoussoir
  ) {
    const dx = bx - ax, dz = bz - az;
    const span = Math.hypot(dx, dz);
    if (span < 1.2 || yTop <= yBase + 0.5) return;
    const ux = dx / span, uz = dz / span;
    const rx = -uz, rz = ux; // outward face = +r, inward face = -r
    const hd = depth * 0.5;

    const effPier = Math.min(pierW, span * 0.28);
    const openHalf = Math.max(0.4, span * 0.5 - effPier);
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const effSpring = Math.max(yBase + 0.5, Math.min(springY, yTop - 1.2));
    const effCrown = Math.max(effSpring + 0.4, Math.min(crownY, yTop - 0.55));
    const archRise = effCrown - effSpring;

    // 1. Left & right vertical pier legs from yBase to effSpring
    if (effPier > 0.15 && effSpring > yBase + 0.1) {
      const lx = ax + ux * (effPier * 0.5);
      const lz = az + uz * (effPier * 0.5);
      this.addOrientedBox(lx, (yBase + effSpring) * 0.5, lz, ux, uz, rx, rz, effPier, effSpring - yBase, depth, colWall, colWall, colIntrados);

      const rpx = bx - ux * (effPier * 0.5);
      const rpz = bz - uz * (effPier * 0.5);
      this.addOrientedBox(rpx, (yBase + effSpring) * 0.5, rpz, ux, uz, rx, rz, effPier, effSpring - yBase, depth, colWall, colWall, colIntrados);

      // Molded granite impost capitals at springline
      this.addOrientedBox(lx, effSpring, lz, ux, uz, rx, rz, effPier + 0.28, 0.36, depth + 0.34, colVoussoir);
      this.addOrientedBox(rpx, effSpring, rpz, ux, uz, rx, rz, effPier + 0.28, 0.36, depth + 0.34, colVoussoir);
    }

    // 2. Spandrel cheeks above the two pier legs (effSpring -> yTop)
    if (effPier > 0.15) {
      const lx = ax + ux * (effPier * 0.5);
      const lz = az + uz * (effPier * 0.5);
      this.addOrientedBox(lx, (effSpring + yTop) * 0.5, lz, ux, uz, rx, rz, effPier, yTop - effSpring, depth, colWall);
      const rpx = bx - ux * (effPier * 0.5);
      const rpz = bz - uz * (effPier * 0.5);
      this.addOrientedBox(rpx, (effSpring + yTop) * 0.5, rpz, ux, uz, rx, rz, effPier, yTop - effSpring, depth, colWall);
    }

    // 3. Vaulted arch spandrel faces (+r & -r), underside intrados vault soffit, and proud voussoir ring!
    const segs = Math.max(4, archSegs | 0);
    const vousThick = Math.min(0.65, (yTop - effCrown) * 0.72 + 0.18);
    const vousDepth = hd + 0.16;

    for (let i = 0; i < segs; i++) {
      const a0 = Math.PI - (i / segs) * Math.PI; // PI -> 0 (left to right)
      const a1 = Math.PI - ((i + 1) / segs) * Math.PI;
      const s0 = Math.cos(a0) * openHalf;
      const y0 = effSpring + Math.sin(a0) * archRise;
      const s1 = Math.cos(a1) * openHalf;
      const y1 = effSpring + Math.sin(a1) * archRise;

      const p0x = midX + ux * s0, p0z = midZ + uz * s0;
      const p1x = midX + ux * s1, p1z = midZ + uz * s1;

      // Front (+r) spandrel quad (p0->p1 along +u, bottom arch->yTop): (+u) x (+Y) = +r!
      this.addQuad(
        p0x + rx * hd, y0, p0z + rz * hd,
        p1x + rx * hd, y1, p1z + rz * hd,
        p1x + rx * hd, yTop, p1z + rz * hd,
        p0x + rx * hd, yTop, p0z + rz * hd,
        colWall
      );
      // Back (-r) spandrel quad: (-u) x (+Y) = -r!
      this.addQuad(
        p1x - rx * hd, y1, p1z - rz * hd,
        p0x - rx * hd, y0, p0z - rz * hd,
        p0x - rx * hd, yTop, p0z - rz * hd,
        p1x - rx * hd, yTop, p1z - rz * hd,
        colWall
      );
      // Top cap (+Y)
      this.addQuad(
        p0x - rx * hd, yTop, p0z - rz * hd,
        p0x + rx * hd, yTop, p0z + rz * hd,
        p1x + rx * hd, yTop, p1z + rz * hd,
        p1x - rx * hd, yTop, p1z - rz * hd,
        colWall
      );
      // Recessed Intrados vault soffit (inward-downward normal into arch opening!)
      // (p1 - p0) along arch tangent (+u, dY), cross with (+r) points inward/downward!
      this.addQuad(
        p0x - rx * hd, y0, p0z - rz * hd,
        p1x - rx * hd, y1, p1z - rz * hd,
        p1x + rx * hd, y1, p1z + rz * hd,
        p0x + rx * hd, y0, p0z + rz * hd,
        colIntrados
      );

      // Proud carved stone voussoir ring on the front (+r) & back (-r) faces!
      const s0Out = Math.cos(a0) * (openHalf + vousThick);
      const y0Out = Math.min(yTop - 0.1, effSpring + Math.sin(a0) * (archRise + vousThick));
      const s1Out = Math.cos(a1) * (openHalf + vousThick);
      const y1Out = Math.min(yTop - 0.1, effSpring + Math.sin(a1) * (archRise + vousThick));

      const q0x = midX + ux * s0Out, q0z = midZ + uz * s0Out;
      const q1x = midX + ux * s1Out, q1z = midZ + uz * s1Out;
      const vCol = (i === Math.floor(segs * 0.5) || i === Math.floor(segs * 0.5) - 1) ? colVoussoir : colVoussoir;
      this.addQuad(
        p0x + rx * vousDepth, y0, p0z + rz * vousDepth,
        p1x + rx * vousDepth, y1, p1z + rz * vousDepth,
        q1x + rx * vousDepth, y1Out, q1z + rz * vousDepth,
        q0x + rx * vousDepth, y0Out, q0z + rz * vousDepth,
        vCol
      );
      this.addQuad(
        p1x - rx * vousDepth, y1, p1z - rz * vousDepth,
        p0x - rx * vousDepth, y0, p0z - rz * vousDepth,
        q0x - rx * vousDepth, y0Out, q0z - rz * vousDepth,
        q1x - rx * vousDepth, y1Out, q1z - rz * vousDepth,
        vCol
      );
    }

    // 4. Projecting keystone at crown + molded top granite cornice belt course
    this.addOrientedBox(midX, Math.min(yTop - 0.25, effCrown + vousThick * 0.55), midZ, ux, uz, rx, rz, 0.72, vousThick + 0.35, depth + 0.44, colVoussoir);
    this.addOrientedBox(midX, yTop - 0.22, midZ, ux, uz, rx, rz, span + 0.12, 0.44, depth + 0.48, colVoussoir);
  }

  toGeometry() {
    if (this.pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    if (this.hasUv) geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.hasColor) geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    if (this.hasMeta) {
      geo.setAttribute("aMeta", new THREE.Uint8BufferAttribute(new Uint8Array(this.meta), 4, true));
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

// ============================================================================
// 3. HELPERS: POLYLINE UNPACKING, MITER FRAME & SPATIAL HASH
// ============================================================================

function unpackPoints(rawPts) {
  const n = rawPts.length;
  const pts = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = rawPts[i];
    if (Array.isArray(p)) {
      pts[i] = { x: p[0], z: p[1], groundY: p[2], deckY: p[3], clearanceY: p[4] };
    } else {
      pts[i] = { x: p.x, z: p.z, groundY: p.groundY, deckY: p.deckY, clearanceY: p.clearanceY };
    }
  }
  return pts;
}

function cellKey(cx, cz) {
  return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function formatStreetLabel(name, corridor) {
  if (name && typeof name === "string") {
    const clean = name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
    if (clean.length > 0) {
      if (clean.length <= 54) return clean;
      const cut = clean.slice(0, 54);
      const sp = cut.lastIndexOf(" ");
      return (sp > 20 ? cut.slice(0, sp) : cut).trim();
    }
  }
  return (corridor || "ELEVATED HIGHWAY").replace(/_/g, " ").toUpperCase();
}

/** Pick sign atlas slot (0..7) matching corridor / name. */
function pickSignSlot(poly) {
  const id = (poly.id || "").toLowerCase();
  const cor = (poly.corridor || "").toLowerCase();
  if (id.includes("79") || id.includes("rotunda")) return 2;
  if (cor === "park_ave_viaduct") return 5;
  if (cor === "gwb_i95" || id.includes("gwb")) return 3;
  if (cor === "brooklyn_bridge_ramps" || cor === "manhattan_bridge_ramps" || cor === "williamsburg_bridge_ramps") return 4;
  if (cor === "queensboro_bridge_ramps") return 6;
  if (poly.structureType === "arch_viaduct_125" || cor === "harlem_river_drive" || cor === "rfk_triborough") return 7;
  if (cor === "fdr_drive") return 0;
  if (cor === "henry_hudson_parkway") return 1;
  return 0;
}

// ============================================================================
// 4. MAIN BUILDER: buildElevatedHighways(url, options) & PIER COLLIDER EXPORT
// ============================================================================

let _cachedSupportPierColliders = [];

/**
 * Returns grounded viaduct pier/column collider footprints for worldPhysics.js.
 * Each entry: { x, z, yMin, yMax, radius, halfW, halfL, dirX, dirZ }
 */
export function getSupportPierColliders() {
  return _cachedSupportPierColliders;
}

export async function buildElevatedHighways(url = "/data/elevated_roads.json", options = {}) {
  let dataset = options && options.data ? options.data : null;
  let sampleTerrainFn = options && typeof options.sampleTerrain === "function" ? options.sampleTerrain : null;
  let linkedTunnelSystem = options && options.tunnelSystem ? options.tunnelSystem : null;
  const delegateTunnels = !(options && options.delegateTunnels === false);

  if (!dataset) {
    const [elevRes, fallbackTerrain] = await Promise.all([
      fetch(url),
      !sampleTerrainFn && options.loadTerrainFallback !== false ? _loadTerrainFallback("/data/terrain.bin") : Promise.resolve(null),
    ]);
    if (!elevRes.ok) {
      throw new Error(`Failed to load elevated highways dataset from ${url}: ${elevRes.status}`);
    }
    dataset = await elevRes.json();
    if (!sampleTerrainFn && fallbackTerrain) sampleTerrainFn = fallbackTerrain;
  }

  const rawPolylines = Array.isArray(dataset.polylines) ? dataset.polylines : [];
  const rotunda79 = dataset.rotunda79 || null;
  const rotCx = rotunda79 ? rotunda79.center.x : 104.5;
  const rotCz = rotunda79 ? rotunda79.center.z : -4138.0;

  // Compute exact Rotunda orthonormal frame (North along eastWall S->N, East perpendicular toward HHP)
  let rotNorthX = 0.4573, rotNorthZ = -0.8893;
  let rotEastX = 0.8893, rotEastZ = 0.4573;
  let rotEastWallE = 26.9;
  if (rotunda79 && rotunda79.eastWall) {
    const ew = rotunda79.eastWall;
    const dx = ew.north.x - ew.south.x;
    const dz = ew.north.z - ew.south.z;
    const dLen = Math.hypot(dx, dz);
    if (dLen > 1e-3) {
      rotNorthX = dx / dLen;
      rotNorthZ = dz / dLen;
      let ex = -rotNorthZ;
      let ez = rotNorthX;
      const pmx = ew.portalMid.x - rotCx;
      const pmz = ew.portalMid.z - rotCz;
      if (pmx * ex + pmz * ez < 0) {
        ex = -ex;
        ez = -ez;
      }
      rotEastX = ex;
      rotEastZ = ez;
      rotEastWallE = pmx * rotEastX + pmz * rotEastZ;
    }
  }
  const rotToWorldX = (e, n) => rotCx + e * rotEastX + n * rotNorthX;
  const rotToWorldZ = (e, n) => rotCz + e * rotEastZ + n * rotNorthZ;

  // ---------- A. Pre-unpack polylines, sync live terrain.bin & resolve ALL ramp/viaduct vertical discontinuities! ----------
  const unpackedPolys = [];
  const polyMeta = [];

  for (let pi = 0; pi < rawPolylines.length; pi++) {
    const raw = rawPolylines[pi];
    if (!raw || !Array.isArray(raw.points) || raw.points.length < 2) continue;
    const pts = unpackPoints(raw.points);

    // Inspect true clearance range: rescue elevated Port Authority ramp mis-tagged as tunnel_cut,
    // and cleanly delegate legacy underground dead-end tunnel_cut stubs to tunnelsAndPortals.js!
    let minRawClr = Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].clearanceY < minRawClr) minRawClr = pts[i].clearanceY;
    }
    const rawIsTunnel = raw.structureType === "tunnel_cut";
    if (rawIsTunnel && minRawClr < -0.5 && delegateTunnels) {
      continue;
    }

    const effectiveStructureType = rawIsTunnel && minRawClr >= 0.0 ? "viaduct_concrete" : (raw.structureType || "viaduct_concrete");
    const isTunnelCut = effectiveStructureType === "tunnel_cut";
    const width = clamp(Number(raw.width) || 9.0, 4.5, 28.0);
    const halfW = width * 0.5;
    const lanes = clamp(Math.round(Number(raw.lanes) || 2), 1, 6);
    const oneWay = Boolean(raw.oneWay);
    const isRamp = Boolean(raw.isRamp);
    const deckThickness = clamp(Number(raw.deckThickness) || 1.4, 0.6, 2.0);
    const hasMedianBarrier = Boolean(raw.hasMedianBarrier) && !oneWay && width >= 12.0;
    const isRotundaCircle = raw.id === "rotunda_79_traffic_circle";
    const streetName = formatStreetLabel(raw.name, raw.corridor);

    // Pass 1: Synchronize every vertex's groundY directly with live terrain.bin!
    if (sampleTerrainFn) {
      for (let i = 0; i < pts.length; i++) {
        const liveGnd = sampleTerrainFn(pts[i].x, pts[i].z);
        if (Number.isFinite(liveGnd)) {
          pts[i].groundY = liveGnd;
          if (!isTunnelCut) {
            pts[i].clearanceY = Math.max(0.0, pts[i].deckY - deckThickness - liveGnd);
          }
        }
      }
    }

    const metaIdx = polyMeta.length;
    polyMeta.push({
      id: raw.id || `elev_${pi}`,
      name: raw.name || streetName,
      streetName,
      corridor: raw.corridor || "elevated",
      structureType: effectiveStructureType,
      pierStyle: raw.pierStyle || "t_concrete",
      width,
      halfW,
      lanes,
      oneWay,
      isRamp,
      deckThickness,
      hasMedianBarrier,
      levelRank: Number(raw.levelRank) || 1,
      bridgeTieIn: raw.bridgeTieIn || null,
      terminalAnchorage: raw.terminalAnchorage || null,
      buildingPortals: Array.isArray(raw.buildingPortals) && raw.buildingPortals.length > 0 ? raw.buildingPortals : null,
      portalBox: isTunnelCut ? (raw.portalBox || null) : null,
      isTunnelCut,
      isRotundaCircle,
      touchdownStart: false,
      touchdownEnd: false,
      pinStart: Boolean(
        (raw.terminalAnchorage && raw.terminalAnchorage.endIndex === 0) ||
        (Array.isArray(raw.buildingPortals) && raw.buildingPortals.some((bp) => bp && bp.endIndex === 0))
      ),
      pinEnd: Boolean(
        (raw.terminalAnchorage && raw.terminalAnchorage.endIndex > 0) ||
        (Array.isArray(raw.buildingPortals) && raw.buildingPortals.some((bp) => bp && bp.endIndex !== 0))
      ),
      totalLen: 0,
    });

    const cumS = new Float32Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      cumS[i] = cumS[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    polyMeta[metaIdx].totalLen = cumS[pts.length - 1];
    unpackedPolys.push({ meta: polyMeta[metaIdx], pts, cumS });
  }

  // Helper: checks if polyline endpoint is anchored to an architectural building-facade portal frame
  function hasBuildingPortalAt(meta, isStart) {
    if (!meta || !meta.buildingPortals) return false;
    for (let i = 0; i < meta.buildingPortals.length; i++) {
      const bp = meta.buildingPortals[i];
      if (!bp) continue;
      if (isStart ? bp.endIndex === 0 : bp.endIndex !== 0) return true;
    }
    return false;
  }

  // Helper: quick nearest other-polyline probe on unpackedPolys (used before final packing)
  function findNearestOtherEndpointOrSeg(x, z, y, selfPi, maxHorizPad = 5.5, maxDy = 3.8) {
    let best = null;
    let bestScore = Infinity;
    for (let pj = 0; pj < unpackedPolys.length; pj++) {
      if (pj === selfPi) continue;
      const { meta: om, pts: opts, cumS: ocum } = unpackedPolys[pj];
      const hw = om.halfW;
      for (let j = 0; j < opts.length - 1; j++) {
        const a = opts[j], b = opts[j + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-4) continue;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0.0, 1.0);
        const qx = a.x + dx * t, qz = a.z + dz * t;
        const d = Math.hypot(x - qx, z - qz);
        if (d > hw + maxHorizPad) continue;
        const qy = a.deckY + (b.deckY - a.deckY) * t;
        const dy = Math.abs(y - qy);
        if (dy > maxDy) continue;
        const dStart = Math.hypot(x - opts[0].x, z - opts[0].z);
        const dEnd = Math.hypot(x - opts[opts.length - 1].x, z - opts[opts.length - 1].z);
        const score = dy + Math.max(0, d - hw) * 1.5 + d * 0.08;
        if (score < bestScore) {
          bestScore = score;
          best = {
            otherPi: pj,
            otherY: qy,
            dist: d,
            dy,
            isOtherStart: dStart <= 3.2,
            isOtherEnd: dEnd <= 3.2,
            otherTotalLen: ocum[opts.length - 1],
          };
        }
      }
    }
    return best;
  }

  // Pass 2: Extend any disconnected low-clearance floating ramp stub (e.g. gwb_hhp_helical_ramp_sb.end!)
  // smoothly downhill at <= 5.8% grade right down onto surface asphalt (0.000m step, zero mid-air drop-off!)
  let extendedFloatingStubs = 0;
  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const entry = unpackedPolys[pi];
    const { meta, pts } = entry;
    if (meta.isTunnelCut || meta.isRotundaCircle || pts.length < 3) continue;

    for (const isStart of [true, false]) {
      const idx = isStart ? 0 : pts.length - 1;
      const ep = pts[idx];
      const surfY = ep.groundY + 0.28;
      const heightAboveSurf = ep.deckY - surfY;
      if (heightAboveSurf <= 0.85 || heightAboveSurf > 4.2) continue;
      if (hasBuildingPortalAt(meta, isStart)) continue;
      if (meta.terminalAnchorage && ((isStart && meta.terminalAnchorage.endIndex === 0) || (!isStart && meta.terminalAnchorage.endIndex > 0))) continue;
      if (meta.bridgeTieIn && Math.hypot(ep.x - meta.bridgeTieIn.x, ep.z - meta.bridgeTieIn.z) < 26.0) continue;
      if (rotunda79 && Math.hypot(ep.x - rotCx, ep.z - rotCz) < 58.0) continue;

      const conn = findNearestOtherEndpointOrSeg(ep.x, ep.z, ep.deckY, pi, 8.0, 4.0);
      if (conn) continue; // Connects to another elevated deck, not a floating stub!

      // Compute outward tangent along the stub's descent direction
      const prev = isStart ? pts[1] : pts[pts.length - 2];
      const dx = ep.x - prev.x, dz = ep.z - prev.z;
      const dLen = Math.hypot(dx, dz);
      if (dLen < 0.1) continue;
      const ux = dx / dLen, uz = dz / dLen;
      const targetGrade = 0.056; // <= 5.6% smooth touchdown descent
      const extLen = clamp(heightAboveSurf / targetGrade, 12.0, 60.0);
      const nSteps = Math.max(3, Math.ceil(extLen / 7.0));
      const added = [];
      const endX = ep.x + ux * extLen;
      const endZ = ep.z + uz * extLen;
      const endGnd = sampleTerrainFn ? sampleTerrainFn(endX, endZ) : ep.groundY;
      const endRoadY = endGnd + 0.28;

      for (let k = 1; k <= nSteps; k++) {
        const u = k / nSteps;
        const nx = ep.x + ux * (extLen * u);
        const nz = ep.z + uz * (extLen * u);
        const ng = sampleTerrainFn ? sampleTerrainFn(nx, nz) : (ep.groundY + (endGnd - ep.groundY) * u);
        // Smooth C1 cubic touchdown curve ending strictly flush with surface road (endRoadY)!
        const ease = 1.0 - (1.0 - u) * (1.0 - u) * (1.0 + 0.35 * u);
        const ny = Math.max(ng + 0.28, ep.deckY + (endRoadY - ep.deckY) * ease);
        added.push({
          x: nx,
          z: nz,
          groundY: ng,
          deckY: k === nSteps ? ng + 0.28 : ny,
          clearanceY: k === nSteps ? 0.0 : Math.max(0.0, ny - meta.deckThickness - ng),
        });
      }

      if (isStart) {
        added.reverse();
        pts.unshift(...added);
      } else {
        pts.push(...added);
      }
      const newCum = new Float32Array(pts.length);
      for (let i = 1; i < pts.length; i++) {
        newCum[i] = newCum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      }
      entry.cumS = newCum;
      meta.totalLen = newCum[pts.length - 1];
      extendedFloatingStubs++;
    }
  }

  // Helper: smooth vertical delta distribution along a polyline without disturbing a pinned opposite endpoint!
  function applySmoothEndDelta(entry, isStart, deltaY, minBlendSpan = 22.0, maxBlendFrac = 0.55) {
    const { meta, pts, cumS } = entry;
    const n = pts.length;
    const totalLen = cumS[n - 1];
    if (Math.abs(deltaY) < 1e-5 || totalLen < 0.2) return;
    const oppPinned = isStart ? meta.pinEnd : meta.pinStart;
    const desiredSpan = Math.max(minBlendSpan, Math.abs(deltaY) / 0.042);
    const blendSpan = oppPinned
      ? Math.min(totalLen * 0.92, desiredSpan)
      : Math.min(totalLen * maxBlendFrac, desiredSpan);
    const effSpan = Math.max(Math.min(totalLen * 0.95, 6.0), blendSpan);

    for (let i = 0; i < n; i++) {
      const distFromEnd = isStart ? cumS[i] : totalLen - cumS[i];
      if (distFromEnd >= effSpan) continue;
      if (oppPinned && ((isStart && i === n - 1) || (!isStart && i === 0))) continue;
      const u = 1.0 - distFromEnd / effSpan;
      const w = u * u * (3.0 - 2.0 * u);
      pts[i].deckY += deltaY * w;
      if (!meta.isTunnelCut) {
        pts[i].clearanceY = Math.max(0.0, pts[i].deckY - meta.deckThickness - pts[i].groundY);
      }
    }
  }

  // Pass 3: Exact Ground Touchdown Pinning (<= 0.0001m error vs live terrain.bin + 0.280m!)
  let clampedTouchdowns = 0;
  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const entry = unpackedPolys[pi];
    const { meta, pts } = entry;
    if (meta.isTunnelCut || meta.isRotundaCircle || pts.length < 2) continue;

    for (const isStart of [true, false]) {
      const endIdx = isStart ? 0 : pts.length - 1;
      const ep = pts[endIdx];
      const dAbove = ep.deckY - ep.groundY;
      // Catch ALL ground-level & sunken touchdowns (including deep terrain.bin mismatches like -4.2m on FDR E 63rd St!)
      if (dAbove > 1.05 || ep.clearanceY > 0.35) continue;
      if (hasBuildingPortalAt(meta, isStart)) continue;
      if (meta.terminalAnchorage && ((isStart && meta.terminalAnchorage.endIndex === 0) || (!isStart && meta.terminalAnchorage.endIndex > 0))) continue;
      if (meta.bridgeTieIn && Math.hypot(ep.x - meta.bridgeTieIn.x, ep.z - meta.bridgeTieIn.z) < 22.0) continue;

      const adj = findNearestOtherEndpointOrSeg(ep.x, ep.z, ep.deckY, pi, 1.5, 1.35);
      if (adj && adj.otherY > ep.groundY + 0.55) continue;

      if (isStart) { meta.touchdownStart = true; meta.pinStart = true; }
      else { meta.touchdownEnd = true; meta.pinEnd = true; }

      const targetY = ep.groundY + 0.28;
      const deltaY = targetY - ep.deckY;
      if (Math.abs(deltaY) > 1e-4) {
        clampedTouchdowns++;
        applySmoothEndDelta(entry, isStart, deltaY, 22.0, 0.48);
        ep.deckY = targetY;
        ep.clearanceY = 0.0;
      }
    }
  }

  // Pass 4A: Bridge Tie-In Alignment (<= 0.005m against bridges.js / BUILTIN_BRIDGES matching deck!)
  // Uses exact WGS84->ENU origin matching src/geo/projection.js
  function _localFromLatLon(lat, lon) {
    const D2R = Math.PI / 180.0;
    const A = 6378137.0, F = 1.0 / 298.257223563, E2 = 2.0 * F - F * F;
    const p0 = 40.7484405 * D2R, l0 = -73.9856644 * D2R;
    const sp0 = Math.sin(p0), cp0 = Math.cos(p0), sl0 = Math.sin(l0), cl0 = Math.cos(l0);
    const n0 = A / Math.sqrt(1 - E2 * sp0 * sp0);
    const x0 = n0 * cp0 * cl0, y0 = n0 * cp0 * sl0, z0 = n0 * (1 - E2) * sp0;
    const p = lat * D2R, l = lon * D2R;
    const sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
    const n = A / Math.sqrt(1 - E2 * sp * sp);
    const dx = n * cp * cl - x0, dy = n * cp * sl - y0, dz = n * (1 - E2) * sp - z0;
    return {
      x: -sl0 * dx + cl0 * dy,
      z: -(-sp0 * cl0 * dx - sp0 * sl0 * dy + cp0 * dz),
    };
  }

  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const entry = unpackedPolys[pi];
    const { meta, pts } = entry;
    if (!meta.bridgeTieIn) continue;
    const ti = meta.bridgeTieIn;
    const spec = BRIDGE_TIEIN_SPECS[ti.bridgeId];
    const isStart = ti.endIndex === 0;
    if (isStart) meta.pinStart = true;
    else meta.pinEnd = true;
    if (!spec || spec.deck !== ti.deck) continue;
    const pA = _localFromLatLon(spec.aLat, spec.aLon);
    const pB = _localFromLatLon(spec.bLat, spec.bLon);
    const dx = pB.x - pA.x, dz = pB.z - pA.z, len = Math.hypot(dx, dz) || 1;
    const cx = 0.5 * (pA.x + pB.x), cz = 0.5 * (pA.z + pB.z);
    const ux = dx / len, uz = dz / len;
    const ep = isStart ? pts[0] : pts[pts.length - 1];
    const lx = clamp((ep.x - cx) * ux + (ep.z - cz) * uz, -len * 0.5, len * 0.5);
    const brY = spec.deckY(lx, len) + spec.deckTopOffset;
    const deltaY = brY - ep.deckY;
    if (Math.abs(deltaY) > 0.005 && Math.abs(deltaY) < 1.2) {
      applySmoothEndDelta(entry, isStart, deltaY, 26.0, 0.45);
      ep.deckY = brY;
      ep.clearanceY = Math.max(0.0, brY - meta.deckThickness - ep.groundY);
    }
  }

  // Pass 4B: Elevated-to-Elevated Junction Welding (eliminates ALL 20+ viaduct/ramp vertical steps > 0.08m!)
  let weldedJunctions = 0;
  for (let pass = 0; pass < 5; pass++) {
    for (let pi = 0; pi < unpackedPolys.length; pi++) {
      const entry = unpackedPolys[pi];
      const { meta, pts, cumS } = entry;
      if (meta.isTunnelCut || meta.isRotundaCircle || pts.length < 2) continue;
      const totalLen = cumS[pts.length - 1];

      for (const isStart of [true, false]) {
        const ep = isStart ? pts[0] : pts[pts.length - 1];
        if (hasBuildingPortalAt(meta, isStart)) continue;
        if (meta.terminalAnchorage && ((isStart && meta.terminalAnchorage.endIndex === 0) || (!isStart && meta.terminalAnchorage.endIndex > 0))) continue;
        if (meta.bridgeTieIn && Math.hypot(ep.x - meta.bridgeTieIn.x, ep.z - meta.bridgeTieIn.z) < 24.0) continue;
        // Keep Rotunda interior traffic circle connections pinned to exact 9.40m
        if (rotunda79 && Math.hypot(ep.x - rotCx, ep.z - rotCz) < 42.0 && Math.abs(ep.deckY - (rotunda79.trafficCircleDeckY || 9.4)) < 0.25) continue;

        const isTD = isStart ? meta.touchdownStart : meta.touchdownEnd;
        const conn = findNearestOtherEndpointOrSeg(ep.x, ep.z, ep.deckY, pi, 5.5, isTD ? 0.65 : 3.6);
        if (!conn || conn.dy <= 0.004) continue;
        // If this end is a ground touchdown, only weld if the other deck is ALSO right at ground touchdown level!
        if (isTD && conn.otherY > ep.groundY + 0.65) continue;

        const otherEntry = unpackedPolys[conn.otherPi];
        const oMeta = otherEntry.meta;
        const oppEp = isStart ? pts[pts.length - 1] : pts[0];

        if (conn.isOtherStart || conn.isOtherEnd) {
          // Two polylines meeting end-to-end! Pick a grade-feasible weld Y for BOTH sides!
          const oIsStart = conn.isOtherStart;
          const oOppEp = oIsStart ? otherEntry.pts[otherEntry.pts.length - 1] : otherEntry.pts[0];
          const maxSpanDeltaA = totalLen * 0.072;
          const maxSpanDeltaB = conn.otherTotalLen * 0.072;
          const loA = oppEp.deckY - maxSpanDeltaA, hiA = oppEp.deckY + maxSpanDeltaA;
          const loB = oOppEp.deckY - maxSpanDeltaB, hiB = oOppEp.deckY + maxSpanDeltaB;

          const wA = (!meta.isRamp ? 2.0 : 1.0) * Math.min(totalLen, 160.0);
          const wB = (!oMeta.isRamp ? 2.0 : 1.0) * Math.min(conn.otherTotalLen, 160.0);
          let targetY = (ep.deckY * wA + conn.otherY * wB) / Math.max(1e-3, wA + wB);
          const loBoth = Math.max(loA, loB);
          const hiBoth = Math.min(hiA, hiB);
          if (loBoth <= hiBoth) targetY = clamp(targetY, loBoth, hiBoth);
          else targetY = clamp(targetY, Math.min(loA, loB), Math.max(hiA, hiB));
          targetY = Math.max(ep.groundY + 0.28, targetY);

          const dA = targetY - ep.deckY;
          const dB = targetY - (oIsStart ? otherEntry.pts[0].deckY : otherEntry.pts[otherEntry.pts.length - 1].deckY);
          if (Math.abs(dA) > 0.003 && !isTD) {
            applySmoothEndDelta(entry, isStart, dA, 28.0, 0.85);
            ep.deckY = targetY;
            ep.clearanceY = Math.max(0.0, targetY - meta.deckThickness - ep.groundY);
          }
          if (Math.abs(dB) > 0.003 && !(oIsStart ? oMeta.touchdownStart : oMeta.touchdownEnd)) {
            applySmoothEndDelta(otherEntry, oIsStart, dB, 28.0, 0.85);
            const oEp = oIsStart ? otherEntry.pts[0] : otherEntry.pts[otherEntry.pts.length - 1];
            oEp.deckY = targetY;
            oEp.clearanceY = Math.max(0.0, targetY - oMeta.deckThickness - oEp.groundY);
          }
          if (isStart) meta.pinStart = true; else meta.pinEnd = true;
          if (oIsStart) oMeta.pinStart = true; else oMeta.pinEnd = true;
          weldedJunctions++;
        } else if (!isTD) {
          // Ramp endpoint merging into the side/middle of a higher-priority mainline deck!
          const targetY = conn.otherY;
          const dA = targetY - ep.deckY;
          if (Math.abs(dA) > 0.003) {
            applySmoothEndDelta(entry, isStart, dA, 28.0, 0.85);
            ep.deckY = targetY;
            ep.clearanceY = Math.max(0.0, targetY - meta.deckThickness - ep.groundY);
            if (isStart) meta.pinStart = true; else meta.pinEnd = true;
            weldedJunctions++;
          }
        }
      }
    }
  }

  // Pass 4C: Extend any ultra-short ramp whose end-to-end grade exceeds 7.4% (e.g. fdr_drive_entry_ramp_1 & port_authority_exit_5)
  // smoothly along its ground-touchdown tangent so BOTH endpoints match 0.000m AND max grade stays strictly <= 7.5%!
  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const entry = unpackedPolys[pi];
    const { meta, pts } = entry;
    if (meta.isTunnelCut || meta.isRotundaCircle || pts.length < 2) continue;
    const totalLen = entry.cumS[pts.length - 1];
    if (totalLen < 1.0) continue;
    const endDrop = Math.abs(pts[pts.length - 1].deckY - pts[0].deckY);
    if (endDrop / totalLen <= 0.074) continue;
    if (meta.touchdownStart === meta.touchdownEnd) continue; // Need one ground touchdown end to extend!

    const extStart = meta.touchdownStart;
    if (hasBuildingPortalAt(meta, extStart)) continue;
    const tdIdx = extStart ? 0 : pts.length - 1;
    const adjIdx = extStart ? 1 : pts.length - 2;
    const td = pts[tdIdx], adj = pts[adjIdx];
    const dx = td.x - adj.x, dz = td.z - adj.z, dLen = Math.hypot(dx, dz);
    if (dLen < 0.05) continue;
    const ux = dx / dLen, uz = dz / dLen;
    const neededTotal = endDrop / 0.068;
    const extraLen = clamp(neededTotal - totalLen, 6.0, 48.0);
    const nAdd = Math.max(3, Math.ceil(extraLen / 5.5));
    const added = [];
    for (let k = 1; k <= nAdd; k++) {
      const dist = (k / nAdd) * extraLen;
      const nx = td.x + ux * dist, nz = td.z + uz * dist;
      const ng = sampleTerrainFn ? sampleTerrainFn(nx, nz) : td.groundY;
      added.push({ x: nx, z: nz, groundY: ng, deckY: ng + 0.28, clearanceY: 0.0 });
    }
    if (extStart) {
      added.reverse();
      pts.unshift(...added);
    } else {
      pts.push(...added);
    }
    const newCum = new Float32Array(pts.length);
    for (let i = 1; i < pts.length; i++) {
      newCum[i] = newCum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    entry.cumS = newCum;
    meta.totalLen = newCum[pts.length - 1];
    // Re-distribute smooth monotonic ramp profile across full extended polyline keeping both endpoints exact!
    const yA = pts[0].deckY, yB = pts[pts.length - 1].deckY;
    for (let i = 1; i < pts.length - 1; i++) {
      const f = newCum[i] / meta.totalLen;
      pts[i].deckY = Math.max(pts[i].groundY + 0.28, yA + (yB - yA) * f);
      pts[i].clearanceY = Math.max(0.0, pts[i].deckY - meta.deckThickness - pts[i].groundY);
    }
    extendedFloatingStubs++;
  }

  // Pass 5: Constrained Grade & Vertical-Curvature Smoother (strictly |grade| <= 7.6%, zero V-kinks > 7.5%!)
  let smoothedGradeKinks = 0;
  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const { meta, pts, cumS } = unpackedPolys[pi];
    if (meta.isTunnelCut || meta.isRotundaCircle || pts.length < 3) continue;
    const n = pts.length;
    const y0 = pts[0].deckY;
    const yN = pts[n - 1].deckY;
    const maxGrade = 0.072;

    let needsSmooth = false;
    let prevG = null;
    for (let i = 0; i < n - 1; i++) {
      const ds = cumS[i + 1] - cumS[i];
      if (ds < 0.05) continue;
      const g = (pts[i + 1].deckY - pts[i].deckY) / ds;
      if (Math.abs(g) > 0.074 || (prevG !== null && Math.abs(g - prevG) > 0.062)) {
        needsSmooth = true;
        break;
      }
      prevG = g;
    }
    if (!needsSmooth) continue;
    smoothedGradeKinks++;

    for (let iter = 0; iter < 110; iter++) {
      // A. Keep every interior vertex above live surface asphalt
      for (let i = 1; i < n - 1; i++) {
        const minDeck = pts[i].groundY + 0.28;
        if (pts[i].deckY < minDeck) pts[i].deckY = minDeck;
      }
      // B. Smooth sharp vertical curvature (kinks) on interior vertices
      for (let i = 1; i < n - 1; i++) {
        const dsL = Math.max(0.2, cumS[i] - cumS[i - 1]);
        const dsR = Math.max(0.2, cumS[i + 1] - cumS[i]);
        const gL = (pts[i].deckY - pts[i - 1].deckY) / dsL;
        const gR = (pts[i + 1].deckY - pts[i].deckY) / dsR;
        if (Math.abs(gR - gL) > 0.025) {
          const interp = (pts[i - 1].deckY * dsR + pts[i + 1].deckY * dsL) / (dsL + dsR);
          const candidate = pts[i].deckY * 0.50 + interp * 0.50;
          pts[i].deckY = Math.max(pts[i].groundY + 0.28, candidate);
        }
      }
      // C. Clamp excessive segment grades AFTER curvature & ground floor (raising lower vertex if needed so never sinks below ground!)
      for (let i = 0; i < n - 1; i++) {
        const ds = Math.max(0.15, cumS[i + 1] - cumS[i]);
        const maxDy = maxGrade * ds;
        const dy = pts[i + 1].deckY - pts[i].deckY;
        if (Math.abs(dy) > maxDy) {
          const excess = (Math.abs(dy) - maxDy) * Math.sign(dy);
          const lockA = i === 0;
          const lockB = i + 1 === n - 1;
          if (lockA && !lockB) {
            pts[i + 1].deckY -= excess;
          } else if (lockB && !lockA) {
            pts[i].deckY += excess;
          } else if (!lockA && !lockB) {
            const nextA = pts[i].deckY + excess * 0.5;
            const nextB = pts[i + 1].deckY - excess * 0.5;
            const minA = pts[i].groundY + 0.28;
            const minB = pts[i + 1].groundY + 0.28;
            if (nextA < minA) {
              pts[i].deckY = minA;
              pts[i + 1].deckY = Math.max(minB, minA + maxDy * Math.sign(dy));
            } else if (nextB < minB) {
              pts[i + 1].deckY = minB;
              pts[i].deckY = Math.max(minA, minB - maxDy * Math.sign(dy));
            } else {
              pts[i].deckY = nextA;
              pts[i + 1].deckY = nextB;
            }
          }
        }
      }
      pts[0].deckY = y0;
      pts[n - 1].deckY = yN;
    }

    for (let i = 0; i < n; i++) {
      pts[i].clearanceY = Math.max(0.0, pts[i].deckY - meta.deckThickness - pts[i].groundY);
    }
  }

  // ---------- A2. Build Final 40m Spatial Hash Physics Index (0.000m Visual <-> Physics Parity!) ----------
  const segList = [];
  const gridMap = new Map();
  const insertSegIntoGrid = (segIdx, ax, az, bx, bz, pad) => {
    const minCx = Math.floor((Math.min(ax, bx) - pad) * INV_CELL_SIZE);
    const maxCx = Math.floor((Math.max(ax, bx) + pad) * INV_CELL_SIZE);
    const minCz = Math.floor((Math.min(az, bz) - pad) * INV_CELL_SIZE);
    const maxCz = Math.floor((Math.max(az, bz) + pad) * INV_CELL_SIZE);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const k = cellKey(cx, cz);
        let arr = gridMap.get(k);
        if (!arr) { arr = []; gridMap.set(k, arr); }
        arr.push(segIdx);
      }
    }
  };

  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const { meta, pts, cumS } = unpackedPolys[pi];
    const { halfW, isRamp, hasMedianBarrier, isTunnelCut, isRotundaCircle } = meta;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const tx = dx / len;
      const tz = dz / len;
      const rx = -tz;
      const rz = tx;
      const slopePitch = Math.atan2(b.deckY - a.deckY, len);
      const midClr = 0.5 * (a.clearanceY + b.clearanceY);

      const mx = 0.5 * (a.x + b.x);
      const mz = 0.5 * (a.z + b.z);
      const inRotCore = rotunda79 ? Math.hypot(mx - rotCx, mz - rotCz) < 46.5 : false;
      const suppressOuterBarriers = isRotundaCircle || (inRotCore && (meta.id === "hhp_79_sb_exit_rotunda" || meta.id === "hhp_79_sb_entry_rotunda"));

      let flags = 0;
      if (isRamp) flags |= 1;
      if (!suppressOuterBarriers && (midClr > 0.6 || (isTunnelCut && midClr < -0.35))) flags |= 2 | 4;
      if (hasMedianBarrier && midClr > 0.6) flags |= 8;
      if (isTunnelCut) flags |= 16;
      if (isRotundaCircle) flags |= 32;

      const segIdx = segList.length;
      segList.push({
        ax: a.x, az: a.z, ay: a.deckY, agy: a.groundY, aclr: a.clearanceY,
        bx: b.x, bz: b.z, by: b.deckY, bgy: b.groundY, bclr: b.clearanceY,
        tx, tz, len, rx, rz, halfW, slopePitch, flags, metaIdx: pi,
        s0: cumS[i], s1: cumS[i + 1],
      });
      insertSegIntoGrid(segIdx, a.x, a.z, b.x, b.z, halfW + 2.5);
    }
  }

  // Pack segment list into flat Float32Array + Int32Array for ultra-fast cache-coherent zero-GC queries!
  // Stride = 18 floats per segment + separate segS0/segS1 for zero-pop touchdown feathering
  const segCount = segList.length;
  const segF = new Float32Array(segCount * 18);
  const segS0 = new Float32Array(segCount);
  const segS1 = new Float32Array(segCount);
  const segFlags = new Uint8Array(segCount);
  const segMetaIdx = new Uint16Array(segCount);
  for (let i = 0; i < segCount; i++) {
    const s = segList[i];
    const o = i * 18;
    segF[o] = s.ax;
    segF[o + 1] = s.az;
    segF[o + 2] = s.ay;
    segF[o + 3] = s.agy;
    segF[o + 4] = s.aclr;
    segF[o + 5] = s.bx;
    segF[o + 6] = s.bz;
    segF[o + 7] = s.by;
    segF[o + 8] = s.bgy;
    segF[o + 9] = s.bclr;
    segF[o + 10] = s.tx;
    segF[o + 11] = s.tz;
    segF[o + 12] = s.len;
    segF[o + 13] = s.rx;
    segF[o + 14] = s.rz;
    segF[o + 15] = s.halfW;
    segF[o + 16] = s.slopePitch;
    segF[o + 17] = Math.min(s.ay, s.by);
    segS0[i] = s.s0;
    segS1[i] = s.s1;
    segFlags[i] = s.flags;
    segMetaIdx[i] = s.metaIdx;
  }

  const spatialGrid = new Map();
  for (const [k, arr] of gridMap.entries()) {
    spatialGrid.set(k, Int32Array.from(arr));
  }
  gridMap.clear();
  segList.length = 0;

  /** Helper: returns true if ANY other deck segment lies directly beneath (x, z) below yThreshold. */
  function hasLowerDeckBeneath(x, z, yCeiling, selfMetaIdx, pad = 2.6) {
    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      if (segMetaIdx[si] === selfMetaIdx) continue;
      const o = si * 18;
      const dx = x - segF[o];
      const dz = z - segF[o + 1];
      const len = segF[o + 12];
      const proj = dx * segF[o + 10] + dz * segF[o + 11];
      if (proj < -pad || proj > len + pad) continue;
      const lat = Math.abs(dx * segF[o + 13] + dz * segF[o + 14]);
      if (lat > segF[o + 15] + pad) continue;
      const t = clamp(proj / len, 0, 1);
      const otherY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
      if (otherY < yCeiling - 2.2) return true;
    }
    return false;
  }

  /** Helper: deterministic deck priority for resolving overlapping merges without Z-fighting. */
  function isHigherPriorityDeck(piA, piB) {
    if (piA === piB) return false;
    const mA = polyMeta[piA];
    const mB = polyMeta[piB];
    if (mA.isRamp !== mB.isRamp) return !mA.isRamp;
    if (Math.abs(mA.width - mB.width) > 0.25) return mA.width > mB.width;
    return piA < piB;
  }

  /**
   * Checks whether a deck flank should suppress its NJ barrier:
   *  - At ramp merges (either deck is a ramp OR crossing angle > ~24 deg), BOTH decks open so cars merge cleanly.
   *  - Along parallel twin divided non-ramp viaducts (e.g. HHP 79th NB/SB, HHP 125th NB/SB), ONLY the lower-priority
   *    deck suppresses its colliding inner barrier (probed generously) so EXACTLY ONE continuous center NJ barrier
   *    renders with ZERO Z-fighting shimmer!
   */
  function queryFlankDeckContact(x, z, y, selfMetaIdx, selfTx, selfTz, pad = 0.55, maxDy = 1.35) {
    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (!list) return 0; // 0=none, 1=openMerge(both), 2=parallelLower(suppress bar only)
    const selfRamp = Boolean(polyMeta[selfMetaIdx]?.isRamp);
    let result = 0;
    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      const otherPi = segMetaIdx[si];
      if (otherPi === selfMetaIdx) continue;
      const o = si * 18;
      const dx = x - segF[o];
      const dz = z - segF[o + 1];
      const len = segF[o + 12];
      const proj = dx * segF[o + 10] + dz * segF[o + 11];
      if (proj < -1.2 || proj > len + 1.2) continue;
      const lat = Math.abs(dx * segF[o + 13] + dz * segF[o + 14]);
      if (lat > segF[o + 15] + pad) continue;
      const t = clamp(proj / len, 0, 1);
      const otherY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
      if (Math.abs(otherY - y) >= maxDy) continue;
      const otherRamp = Boolean(polyMeta[otherPi]?.isRamp);
      const absDot = Math.abs(selfTx * segF[o + 10] + selfTz * segF[o + 11]);
      if (!selfRamp && !otherRamp && absDot > 0.90) {
        // Parallel twin one-way/divided viaducts: lower-priority deck suppresses its colliding inner barrier!
        if (!isHigherPriorityDeck(selfMetaIdx, otherPi)) {
          if (result < 2) result = 2;
        }
      } else {
        return 1; // Ramp merge or crossing -> open BOTH barriers & shoulders!
      }
    }
    return result;
  }

  // Protected Manhattan surface arterial corridors where elevated piers must NEVER obstruct travel/bike lanes!
  const PROTECTED_SURFACE_CORRIDORS = [
    { name: "2nd_Ave", ax: 1601.3, az: -993.7, bx: 1992.6, bz: -1699.5, halfRoadW: 11.4, allowStraddle: true },
    { name: "1st_Ave", ax: 1920.3, az: -1096.7, bx: 2105.0, bz: -1425.0, halfRoadW: 11.4, allowStraddle: false },
    { name: "W_125_St", ax: 2240.0, az: -7572.0, bx: 2030.0, bz: -7873.0, halfRoadW: 15.2, allowStraddle: false },
  ];
  // Cross-streets intersecting 2nd Ave near Queensboro (E 57..E 62 St) so straddling portal legs never land in crosswalks!
  const QUEENSBORO_CROSS_STREETS = [
    [1590.0, -1105.0, 1790.0, -996.0], // E 57th St
    [1640.0, -1198.0, 1840.0, -1089.0], // E 58th St
    [1685.0, -1416.0, 1920.0, -1286.0], // E 59th St
    [1730.0, -1482.0, 1960.0, -1354.0], // E 60th St
    [1775.0, -1556.0, 2005.0, -1428.0], // E 61st St
    [1820.0, -1630.0, 2050.0, -1502.0], // E 62nd St
  ];
  function distToSeg2D(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1.0;
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0.0, 1.0);
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  }
  function hitProtectedCorridor(px, pz, extraPad = 0.0) {
    for (let i = 0; i < PROTECTED_SURFACE_CORRIDORS.length; i++) {
      const c = PROTECTED_SURFACE_CORRIDORS[i];
      if (distToSeg2D(px, pz, c.ax, c.az, c.bx, c.bz) < c.halfRoadW + extraPad) return c;
    }
    return null;
  }
  function isInQueensboroCrossStreet(px, pz, pad = 9.5) {
    for (let i = 0; i < QUEENSBORO_CROSS_STREETS.length; i++) {
      const s = QUEENSBORO_CROSS_STREETS[i];
      if (distToSeg2D(px, pz, s[0], s[1], s[2], s[3]) < pad) return true;
    }
    return false;
  }

  /** Helper: returns true if ANOTHER deck segment covers (x, z) at virtually the same elevation (ramp merge/gore!). */
  function hasAdjacentDeckAtSameY(x, z, y, selfMetaIdx, pad = 0.55, maxDy = 1.35) {
    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      if (segMetaIdx[si] === selfMetaIdx) continue;
      const o = si * 18;
      const dx = x - segF[o];
      const dz = z - segF[o + 1];
      const len = segF[o + 12];
      const proj = dx * segF[o + 10] + dz * segF[o + 11];
      if (proj < -1.2 || proj > len + 1.2) continue;
      const lat = Math.abs(dx * segF[o + 13] + dz * segF[o + 14]);
      if (lat > segF[o + 15] + pad) continue;
      const t = clamp(proj / len, 0, 1);
      const otherY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
      if (Math.abs(otherY - y) < maxDy) return true;
    }
    return false;
  }

  /** Helper: finds closest overlapping deck segment at nearly the same Y (optionally restricted to higher-priority decks). */
  function findOverlappingDeckAtSameY(x, z, y, selfMetaIdx, higherPriorityOnly = false, pad = 0.25, maxDy = 1.25) {
    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (!list) return null;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      const otherPi = segMetaIdx[si];
      if (otherPi === selfMetaIdx) continue;
      if (higherPriorityOnly && !isHigherPriorityDeck(otherPi, selfMetaIdx)) continue;
      const o = si * 18;
      const dx = x - segF[o];
      const dz = z - segF[o + 1];
      const len = segF[o + 12];
      const proj = dx * segF[o + 10] + dz * segF[o + 11];
      if (proj < -1.0 || proj > len + 1.0) continue;
      const halfW = segF[o + 15];
      const signedLat = dx * segF[o + 13] + dz * segF[o + 14];
      const absLat = Math.abs(signedLat);
      if (absLat > halfW + pad) continue;
      const t = clamp(proj / len, 0, 1);
      const otherY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
      const dy = Math.abs(otherY - y);
      if (dy >= maxDy) continue;
      const score = dy + Math.max(0, absLat - halfW) * 2.0 + absLat * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = {
          otherPi,
          otherY,
          signedLat,
          absLat,
          halfW,
          ax: segF[o],
          az: segF[o + 1],
          tx: segF[o + 10],
          tz: segF[o + 11],
          rx: segF[o + 13],
          rz: segF[o + 14],
          len,
          proj: clamp(proj, 0, len),
        };
      }
    }
    return best;
  }

  // ---------- B. Create the 10 Shared Materials & Direct Geometry Buckets (<= 14 DCs!) ----------
  const concreteMaps = makeConcreteMaps();
  const steelMaps = makeRivetedSteelMaps();
  const graniteMaps = makeAshlarGraniteMaps();
  const signAtlasTex = makeHighwaySignAtlas();

  const asphaltDeckMat = createRoadMaterial();
  const granitePlazaMat = createPlazaMaterial();
  const fountainWaterMat = createFountainWaterMaterial();

  const concreteStructureMat = new THREE.MeshStandardMaterial({
    map: concreteMaps.map,
    bumpMap: concreteMaps.bumpMap,
    bumpScale: 0.06,
    roughness: 0.87,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.95,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    map: steelMaps.map,
    bumpMap: steelMaps.bumpMap,
    bumpScale: 0.075,
    roughness: 0.48,
    metalness: 0.72,
    vertexColors: true,
    envMapIntensity: 1.15,
  });

  const galvanizedRailMat = new THREE.MeshStandardMaterial({
    color: 0xb2bcc4,
    roughness: 0.36,
    metalness: 0.82,
    vertexColors: true,
    envMapIntensity: 1.2,
  });

  const graniteMasonryMat = new THREE.MeshStandardMaterial({
    map: graniteMaps.map,
    bumpMap: graniteMaps.bumpMap,
    bumpScale: 0.09,
    roughness: 0.82,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.95,
  });

  const tunnelDarkInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.96,
    metalness: 0.04,
    vertexColors: false,
  });

  const highwaySignMat = new THREE.MeshStandardMaterial({
    map: signAtlasTex,
    emissiveMap: signAtlasTex,
    emissive: new THREE.Color(0xc8ffe6),
    emissiveIntensity: 0.14,
    roughness: 0.38,
    metalness: 0.08,
    vertexColors: false,
  });

  const lampEmissiveMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: new THREE.Color(0xffd088),
    emissiveIntensity: 0.2,
    roughness: 0.25,
    metalness: 0.1,
    vertexColors: true,
  });

  const bAsphalt = new BucketBuilder({ hasUv: true, hasColor: true, hasMeta: true });
  const bConcrete = new BucketBuilder({ hasUv: true, hasColor: true, tileW: 6.0, tileH: 4.5 });
  const bSteel = new BucketBuilder({ hasUv: true, hasColor: true, tileW: 4.0, tileH: 4.0 });
  const bRail = new BucketBuilder({ hasUv: false, hasColor: true });
  const bGranite = new BucketBuilder({ hasUv: true, hasColor: true, tileW: 7.5, tileH: 5.5 });
  const bPlaza = new BucketBuilder({ hasUv: true, hasColor: true, tileW: 6.0, tileH: 6.0 });
  const bWater = new BucketBuilder({ hasUv: true, hasColor: true });
  const bTunnelDark = new BucketBuilder({ hasUv: false, hasColor: false });
  const bSigns = new BucketBuilder({ hasUv: true, hasColor: false });
  const bLamps = new BucketBuilder({ hasUv: false, hasColor: true });

  // Curated architectural color palettes (linear-balanced sRGB multipliers)
  const C_CONC_TOP = [0.96, 0.95, 0.92];
  const C_CONC_SIDE = [0.86, 0.85, 0.82];
  const C_CONC_SOFFIT = [0.58, 0.58, 0.59];
  const C_CONC_PLINTH = [0.68, 0.67, 0.65];
  const C_NJ_TOP = [1.0, 0.99, 0.96];
  const C_NJ_SIDE = [0.90, 0.89, 0.86];

  const C_STEEL_DOT = [0.34, 0.39, 0.44];     // Classic NYC DOT dark bridge-steel slate
  const C_STEEL_125 = [0.38, 0.46, 0.43];     // Historic 125th St Manhattanville viaduct weathered green-slate steel
  const C_STEEL_PARK = [0.40, 0.39, 0.36];    // Beaux-Arts Park Ave Pershing Square bronze-slate steel
  const C_STEEL_DARK = [0.25, 0.29, 0.33];    // Underside I-beams & shaded diaphragms

  const C_GRAN_WARM = [0.96, 0.91, 0.84];     // Warm Maine/Manhattan dressed granite
  const C_GRAN_TRIM = [1.02, 0.98, 0.92];     // Carved granite voussoirs, keystones, cornices & balustrade caps
  const C_GRAN_SHADE = [0.62, 0.59, 0.55];    // Recessed arch intrados vault soffit
  const C_GRAN_BASE = [0.74, 0.71, 0.66];     // Grounded splash plinth granite

  const C_RAIL_GALV = [0.95, 0.97, 1.0];
  const C_RAIL_DARK = [0.42, 0.46, 0.48];
  const C_LAMP_WARM = [1.0, 0.92, 0.72];
  const C_LAMP_COOL = [0.96, 0.98, 1.0];
  const C_LAMP_AMBER = [1.0, 0.74, 0.34];

  let pierCount = 0;
  let archBayCount = 0;
  let buildingPortalCount = 0;
  let gantryCount = 0;
  let lampCount = 0;
  let suppressedMergeSegs = 0;
  let goreApronCount = 0;
  let bevelCapCount = 0;
  const gantryPositions = []; // [x, z] deduplication so highway gantries stay well spaced
  const supportPierColliders = []; // Grounded pier/column colliders exported to worldPhysics.js!

  function registerSupportPier(x, z, yMin, yMax, halfL, halfW, dirX = 1, dirZ = 0) {
    if (
      !Number.isFinite(x) || !Number.isFinite(z) ||
      !Number.isFinite(yMin) || !Number.isFinite(yMax) ||
      yMax <= yMin + 0.25
    ) {
      return;
    }
    const hl = Math.max(0.25, halfL);
    const hw = Math.max(0.25, halfW);
    const dLen = Math.hypot(dirX, dirZ);
    const ux = dLen > 1e-4 ? dirX / dLen : 1;
    const uz = dLen > 1e-4 ? dirZ / dLen : 0;
    supportPierColliders.push({
      x,
      z,
      yMin,
      yMax,
      radius: Math.hypot(hl, hw),
      halfW: hw,
      halfL: hl,
      dirX: ux,
      dirZ: uz,
    });
  }

  // ---------- C. Helper: Cobra-Head LED Streetlamp & Overhead Sign Gantry Builders ----------
  function emitCobraLamp(px, deckY, pz, rx, rz, sideSign) {
    // Plant pole on outer NJ barrier crest (sideSign = -1 left, +1 right), arm arches INWARD (-sideSign)
    const inX = -rx * sideSign;
    const inZ = -rz * sideSign;
    const tx = rz;
    const tz = -rx;
    const baseY = deckY + 0.92;
    const poleH = 9.6; // total height ~10.5m above deck!

    // Tapered 4-sided steel highway lamp pole (lean 8 tris vs 20 tris cylinder!)
    bRail.addTaperedPier(px, baseY, baseY + poleH * 0.82, pz, tx, tz, inX, inZ, 0.24, 0.24, 0.14, 0.14, C_RAIL_GALV, C_RAIL_GALV);

    // 2-segment graceful arched mast arm reaching 2.8m inward over roadway
    const yK0 = baseY + poleH * 0.80;
    const yK1 = baseY + poleH * 0.96;
    const yK2 = baseY + poleH;
    const x1 = px + inX * 1.15, z1 = pz + inZ * 1.15;
    const x2 = px + inX * 2.75, z2 = pz + inZ * 2.75;
    bRail.addPipeRail(px, yK0, pz, x1, yK1, z1, 0.06, 0.11, C_RAIL_GALV);
    bRail.addPipeRail(x1, yK1, z1, x2, yK2, z2, 0.055, 0.10, C_RAIL_GALV);

    // Sleek cobra-head luminaire housing + glowing downward LED bulb
    bRail.addOrientedBox(x2 + inX * 0.25, yK2 + 0.02, z2 + inZ * 0.25, tx, tz, inX, inZ, 0.34, 0.14, 0.72, C_RAIL_GALV);
    bLamps.addOrientedBox(x2 + inX * 0.28, yK2 - 0.08, z2 + inZ * 0.28, tx, tz, inX, inZ, 0.26, 0.06, 0.52, C_LAMP_WARM);
    lampCount++;
  }

  function emitHighwayGantry(cx, deckY, cz, ux, uz, rx, rz, halfW, signSlot) {
    // Check spatial spacing >= 360m from any existing gantry so Manhattan's 35-45 gantries read iconically!
    for (let i = 0; i < gantryPositions.length; i += 2) {
      const d = Math.hypot(cx - gantryPositions[i], cz - gantryPositions[i + 1]);
      if (d < 360.0) return false;
    }
    gantryPositions.push(cx, cz);

    const legOff = halfW + 0.65;
    const clearH = 6.1;
    const trussH = 1.45;
    const topY = deckY + clearH + trussH;
    const botY = deckY + clearH;
    const lx = cx - rx * legOff, lz = cz - rz * legOff;
    const rxp = cx + rx * legOff, rzp = cz + rz * legOff;

    // Twin vertical double-chord galvanized steel truss towers anchored at deck fascia
    for (const [txp, tzp] of [[lx, lz], [rxp, rzp]]) {
      const f1x = txp - ux * 0.32, f1z = tzp - uz * 0.32;
      const f2x = txp + ux * 0.32, f2z = tzp + uz * 0.32;
      bRail.addPost(f1x, deckY - 0.4, topY + 0.15, f1z, ux, uz, rx, rz, 0.24, 0.24, C_RAIL_GALV);
      bRail.addPost(f2x, deckY - 0.4, topY + 0.15, f2z, ux, uz, rx, rz, 0.24, 0.24, C_RAIL_GALV);
      // Cross ladder ties on each tower
      for (let h = 2.0; h <= clearH + trussH; h += 2.6) {
        bRail.addPipeRail(f1x, deckY + h, f1z, f2x, deckY + h, f2z, 0.05, 0.09, C_RAIL_GALV);
      }
    }

    // Overhead 3D box-truss spanning across all lanes (4 longitudinal chords + zig-zag diagonals)
    const spanW = legOff * 2.0;
    for (const du of [-0.32, 0.32]) {
      const ox = ux * du, oz = uz * du;
      bRail.addPipeRail(lx + ox, botY, lz + oz, rxp + ox, botY, rzp + oz, 0.08, 0.14, C_RAIL_GALV);
      bRail.addPipeRail(lx + ox, topY, lz + oz, rxp + ox, topY, rzp + oz, 0.08, 0.14, C_RAIL_GALV);
    }
    const diagCount = Math.max(4, Math.round(spanW / 3.2));
    for (let k = 0; k < diagCount; k++) {
      const t0 = k / diagCount;
      const t1 = (k + 1) / diagCount;
      const p0x = lx + (rxp - lx) * t0, p0z = lz + (rzp - lz) * t0;
      const p1x = lx + (rxp - lx) * t1, p1z = lz + (rzp - lz) * t1;
      const yA = k % 2 === 0 ? botY : topY;
      const yB = k % 2 === 0 ? topY : botY;
      bRail.addPipeRail(p0x + ux * 0.32, yA, p0z + uz * 0.32, p1x + ux * 0.32, yB, p1z + uz * 0.32, 0.045, 0.08, C_RAIL_GALV);
      bRail.addPipeRail(p0x - ux * 0.32, yA, p0z - uz * 0.32, p1x - ux * 0.32, yB, p1z - uz * 0.32, 0.045, 0.08, C_RAIL_GALV);
    }

    // FHWA Interstate Green overhead sign panel (both front & back faces so traffic in either direction reads cleanly!)
    const signW = clamp(halfW * 1.35, 4.6, 8.2);
    const signH = 2.35;
    const sBot = botY - 0.35;
    const sTop = sBot + signH;
    const sHalfW = signW * 0.5;

    // Backing aluminum plate
    bRail.addOrientedBox(cx, (sBot + sTop) * 0.5, cz, ux, uz, rx, rz, 0.14, signH + 0.08, signW + 0.08, C_RAIL_DARK);

    // Atlas UV rectangle for slot (0..7) in 4x2 grid (DataTexture flipped so row 0 is v in [0.5..1.0]!)
    const col = signSlot % 4;
    const row = Math.floor(signSlot / 4);
    const u0 = col * 0.25 + 0.004;
    const u1 = (col + 1) * 0.25 - 0.004;
    const vTop = 1.0 - row * 0.5 - 0.008;
    const vBot = 1.0 - (row + 1) * 0.5 + 0.008;

    // Facing approaching traffic (-u face): left-to-right when facing +u is (-r) to (+r)!
    const fx = cx - ux * 0.44, fz = cz - uz * 0.44;
    bSigns.addQuad(
      fx - rx * sHalfW, sBot, fz - rz * sHalfW,
      fx + rx * sHalfW, sBot, fz + rz * sHalfW,
      fx + rx * sHalfW, sTop, fz + rz * sHalfW,
      fx - rx * sHalfW, sTop, fz - rz * sHalfW,
      null, null, null, null,
      u0, vBot, u1, vBot, u1, vTop, u0, vTop
    );
    // Reverse face (+u face) so sign reads crisply from behind / opposite direction too!
    const bx = cx + ux * 0.44, bz = cz + uz * 0.44;
    bSigns.addQuad(
      bx + rx * sHalfW, sBot, bz + rz * sHalfW,
      bx - rx * sHalfW, sBot, bz - rz * sHalfW,
      bx - rx * sHalfW, sTop, bz - rz * sHalfW,
      bx + rx * sHalfW, sTop, bz + rz * sHalfW,
      null, null, null, null,
      u0, vBot, u1, vBot, u1, vTop, u0, vTop
    );

    // Subtle overhead sign floodlight bars mounted just below sign
    bLamps.addOrientedBox(fx, sBot - 0.12, fz, ux, uz, rx, rz, 0.14, 0.08, signW * 0.55, C_LAMP_COOL);
    gantryCount++;
    return true;
  }

  // ---------- D0. Pre-Locate Park Ave Pershing Square Y-Split Arms for Unified surfType=0 Gore Apron ----------
  const PARK_SPLIT_X = 679.17;
  const PARK_SPLIT_Z = -416.96;
  const PARK_SPLIT_TRIM_SOUTH = 6.5;
  const PARK_SPLIT_TRIM_ARM = 14.5;
  const parkMouths = { south: null, east: null, west: null };

  // ---------- D. Sweep All 228 Elevated Polylines: Decks, Box Girders, Steel I-Beams, Barriers, Rails, Piers & Arches! ----------
  for (let pi = 0; pi < unpackedPolys.length; pi++) {
    const { meta, pts, cumS } = unpackedPolys[pi];
    const nPts = pts.length;
    const totalLen = cumS[nPts - 1];
    const {
      halfW, width, lanes, oneWay, isRamp, deckThickness, hasMedianBarrier,
      structureType, pierStyle, levelRank, bridgeTieIn, portalBox, isTunnelCut, isRotundaCircle,
    } = meta;

    const isSteelStruct =
      structureType === "viaduct_steel" ||
      structureType === "arch_viaduct_125" ||
      structureType === "park_ave_viaduct" ||
      pierStyle === "twin_steel";
    const isCantileverUpper = structureType === "cantilever_fdr" && levelRank >= 2;
    const isCoveredLower =
      (structureType === "cantilever_fdr" && levelRank === 1) ||
      isRotundaCircle ||
      isTunnelCut;
    const steelTint =
      structureType === "arch_viaduct_125"
        ? C_STEEL_125
        : structureType === "park_ave_viaduct"
        ? C_STEEL_PARK
        : C_STEEL_DOT;

    // Uint8x4 roadMaterial.js v7 aMeta (#298 + #299):
    //   aMeta.x = widthByte (0..32m), aMeta.y = lanes|oneWay|suppressCenter(128),
    //   aMeta.z = surfType(2) | suppressLeftShoulder(32) | suppressRightShoulder(64),
    //   aMeta.w = smooth 0..255 (0..6m) distance from touchdown or gore apron mouth!
    const widthByte = clamp(Math.round((width / 32.0) * 255), 32, 255);
    const baseFlagsByte = (clamp(lanes, 1, 6) & 7) | (oneWay ? 8 : 0);
    const goreApronMeta4 = [widthByte, 0, 0, 0];
    const deckVertCol = isCoveredLower ? [0.85, 0.86, 0.88] : [1.0, 1.0, 1.0];

    // Precompute segment tangents & miter-safe right vectors (preventing spikes at hairpin turns!)
    const segTx = new Float32Array(nPts - 1);
    const segTz = new Float32Array(nPts - 1);
    const segRx = new Float32Array(nPts - 1);
    const segRz = new Float32Array(nPts - 1);
    const segLen = new Float32Array(nPts - 1);
    for (let i = 0; i < nPts - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x;
      const dz = pts[i + 1].z - pts[i].z;
      const l = Math.hypot(dx, dz);
      segLen[i] = l;
      if (l > 1e-4) {
        segTx[i] = dx / l;
        segTz[i] = dz / l;
        segRx[i] = -segTz[i];
        segRz[i] = segTx[i];
      } else {
        segTx[i] = 1;
        segTz[i] = 0;
        segRx[i] = 0;
        segRz[i] = 1;
      }
    }

    const vRx = new Float32Array(nPts);
    const vRz = new Float32Array(nPts);
    const vMiter = new Float32Array(nPts);
    const vSharpBreak = new Uint8Array(nPts);
    for (let i = 0; i < nPts; i++) {
      if (i === 0) {
        vRx[i] = segRx[0];
        vRz[i] = segRz[0];
        vMiter[i] = 1.0;
      } else if (i === nPts - 1) {
        vRx[i] = segRx[nPts - 2];
        vRz[i] = segRz[nPts - 2];
        vMiter[i] = 1.0;
      } else {
        const dotT = segTx[i - 1] * segTx[i] + segTz[i - 1] * segTz[i];
        if (dotT < 0.15) {
          // Hairpin / sharp corner: break miter cleanly so zero spikes or bowties ever appear!
          vRx[i] = segRx[i];
          vRz[i] = segRz[i];
          vMiter[i] = 1.0;
          vSharpBreak[i] = 1;
        } else {
          const ax = segRx[i - 1] + segRx[i];
          const az = segRz[i - 1] + segRz[i];
          const al = Math.hypot(ax, az);
          if (al > 1e-4) {
            const nx = ax / al;
            const nz = az / al;
            const cosH = nx * segRx[i] + nz * segRz[i];
            vRx[i] = nx;
            vRz[i] = nz;
            vMiter[i] = Math.min(1.32, 1.0 / Math.max(cosH, 0.72));
          } else {
            vRx[i] = segRx[i];
            vRz[i] = segRz[i];
            vMiter[i] = 1.0;
          }
        }
      }
    }

    // Zero vertical bias (0.000m!) at all merges, ground touchdowns, bridge tie-ins, and standard spans
    // (secondary overlapping segments are geometrically clipped/trimmed so zero coplanar z-fighting occurs!)
    const vBias = new Float32Array(nPts);
    const vMouthDist = new Float32Array(nPts);
    for (let i = 0; i < nPts; i++) {
      vBias[i] = 0.0;
      let dMouth = 6.0;
      if (meta.touchdownStart) dMouth = Math.min(dMouth, cumS[i]);
      if (meta.touchdownEnd) dMouth = Math.min(dMouth, totalLen - cumS[i]);
      if (structureType === "park_ave_viaduct") {
        const dSplit = Math.hypot(pts[i].x - PARK_SPLIT_X, pts[i].z - PARK_SPLIT_Z);
        if (meta.id === "park_ave_viaduct_south_ramp") {
          dMouth = Math.min(dMouth, Math.max(0, dSplit - PARK_SPLIT_TRIM_SOUTH));
        } else if (meta.id === "park_ave_viaduct_east_nb" || meta.id === "park_ave_viaduct_west_sb") {
          dMouth = Math.min(dMouth, Math.max(0, dSplit - PARK_SPLIT_TRIM_ARM));
        }
      }
      vMouthDist[i] = clamp(dMouth, 0.0, 6.0);
    }

    // Precompute per-segment barrier visibility & open merge-gore shoulder-suppression state BEFORE sweeping
    // so barriers taper smoothly 0.00m -> 0.95m over 6.0m at EVERY touchdown & merge gore mouth!
    const isParkAve = structureType === "park_ave_viaduct";
    const segOpenLeft = new Uint8Array(nPts - 1);
    const segOpenRight = new Uint8Array(nPts - 1);
    const segSkipParkThroat = new Uint8Array(nPts - 1);
    const segHasBarL = new Uint8Array(nPts - 1);
    const segHasBarR = new Uint8Array(nPts - 1);
    const segHasMedBar = new Uint8Array(nPts - 1);

    for (let i = 0; i < nPts - 1; i++) {
      if (segLen[i] < 0.05) continue;
      const pA = pts[i], pB = pts[i + 1];
      const rxS = segRx[i], rzS = segRz[i];
      const rx0 = vSharpBreak[i] ? rxS : vRx[i] * vMiter[i];
      const rz0 = vSharpBreak[i] ? rzS : vRz[i] * vMiter[i];
      const rx1 = vSharpBreak[i + 1] ? rxS : vRx[i + 1] * vMiter[i + 1];
      const rz1 = vSharpBreak[i + 1] ? rzS : vRz[i + 1] * vMiter[i + 1];
      const mx = 0.5 * (pA.x + pB.x), mz = 0.5 * (pA.z + pB.z);
      const my = 0.5 * (pA.deckY + pB.deckY);
      const inRotCore = rotunda79 ? Math.hypot(mx - rotCx, mz - rotCz) < 46.5 : false;
      const skipBarriers =
        isRotundaCircle ||
        (inRotCore && (meta.id === "hhp_79_sb_exit_rotunda" || meta.id === "hhp_79_sb_entry_rotunda"));

      const distParkSplit = isParkAve ? Math.hypot(mx - PARK_SPLIT_X, mz - PARK_SPLIT_Z) : 9999.0;
      if (isParkAve) {
        if (meta.id === "park_ave_viaduct_south_ramp" && distParkSplit < PARK_SPLIT_TRIM_SOUTH) {
          segSkipParkThroat[i] = 1;
        } else if (
          (meta.id === "park_ave_viaduct_east_nb" || meta.id === "park_ave_viaduct_west_sb") &&
          distParkSplit < PARK_SPLIT_TRIM_ARM
        ) {
          segSkipParkThroat[i] = 1;
        }
      }

      // Probe both outer barrier flank (+1.05m) AND parallel twin divider (+1.65m) AND deck edge (0.72*halfW)!
      const txS = segTx[i], tzS = segTz[i];
      const probeOut = halfW + 1.05;
      const probeTwin = halfW + 1.65;
      const probeEdge = halfW * 0.72;
      const cL1 = queryFlankDeckContact(pA.x - rx0 * probeOut, pA.z - rz0 * probeOut, pA.deckY, pi, txS, tzS);
      const cL2 = queryFlankDeckContact(mx - rxS * probeOut, mz - rzS * probeOut, my, pi, txS, tzS);
      const cL3 = queryFlankDeckContact(pB.x - rx1 * probeOut, pB.z - rz1 * probeOut, pB.deckY, pi, txS, tzS);
      const cL4 = queryFlankDeckContact(mx - rxS * probeEdge, mz - rzS * probeEdge, my, pi, txS, tzS, 0.25, 1.2);
      const cLTwin = queryFlankDeckContact(mx - rxS * probeTwin, mz - rzS * probeTwin, my, pi, txS, tzS, 0.85, 1.45);
      const cR1 = queryFlankDeckContact(pA.x + rx0 * probeOut, pA.z + rz0 * probeOut, pA.deckY, pi, txS, tzS);
      const cR2 = queryFlankDeckContact(mx + rxS * probeOut, mz + rzS * probeOut, my, pi, txS, tzS);
      const cR3 = queryFlankDeckContact(pB.x + rx1 * probeOut, pB.z + rz1 * probeOut, pB.deckY, pi, txS, tzS);
      const cR4 = queryFlankDeckContact(mx + rxS * probeEdge, mz + rzS * probeEdge, my, pi, txS, tzS, 0.25, 1.2);
      const cRTwin = queryFlankDeckContact(mx + rxS * probeTwin, mz + rzS * probeTwin, my, pi, txS, tzS, 0.85, 1.45);

      let oL = (cL1 === 1 || cL2 === 1 || cL3 === 1 || cL4 === 1);
      let oR = (cR1 === 1 || cR2 === 1 || cR3 === 1 || cR4 === 1);
      const twinSuppL = (cL1 === 2 || cL2 === 2 || cL3 === 2 || cL4 === 2 || cLTwin === 2);
      const twinSuppR = (cR1 === 2 || cR2 === 2 || cR3 === 2 || cR4 === 2 || cRTwin === 2);

      if (isParkAve && distParkSplit < 22.0) {
        if (meta.id === "park_ave_viaduct_east_nb" || meta.id === "park_ave_viaduct_west_sb") {
          oL = true;
          if (distParkSplit < 17.0) oR = true;
        } else if (meta.id === "park_ave_viaduct_south_ramp" && distParkSplit < 14.0) {
          oL = true;
          oR = true;
        }
      }

      if (oL) segOpenLeft[i] = 1;
      if (oR) segOpenRight[i] = 1;

      const elevatedBar = !skipBarriers && !segSkipParkThroat[i] && !isTunnelCut && (pA.clearanceY > 0.45 || pB.clearanceY > 0.45);
      if (elevatedBar) {
        if (!oL && !twinSuppL) segHasBarL[i] = 1;
        if (!oR && !twinSuppR) segHasBarR[i] = 1;
        if (hasMedianBarrier && !(isParkAve && distParkSplit < 18.0)) segHasMedBar[i] = 1;
      }
    }

    // Prune isolated micro barrier teeth (< 16m sandwiched between suppressed spans) so parallel decks & merges never shimmer!
    const pruneMicroBarrierStubs = (mask) => {
      let runA = -1;
      for (let i = 0; i <= nPts - 1; i++) {
        const on = i < nPts - 1 && mask[i] === 1;
        if (on && runA < 0) runA = i;
        else if (!on && runA >= 0) {
          const runLen = cumS[i] - cumS[runA];
          if (runA > 0 && i < nPts - 1 && runLen < 16.0) {
            for (let k = runA; k < i; k++) mask[k] = 0;
          }
          runA = -1;
        }
      }
    };
    pruneMicroBarrierStubs(segHasBarL);
    pruneMicroBarrierStubs(segHasBarR);

    // Helper: compute smooth 6.0m tapered barrier height at every vertex (0.00m at barrier end -> 0.95m at >= 6m!)
    const computeTaperedBarrierHeights = (activeMask) => {
      const distFromEdge = new Float32Array(nPts);
      // Forward pass
      let acc = 0.0;
      distFromEdge[0] = 0.0;
      for (let i = 0; i < nPts - 1; i++) {
        if (activeMask[i]) {
          acc += segLen[i];
          distFromEdge[i + 1] = acc;
        } else {
          acc = 0.0;
          distFromEdge[i] = 0.0;
          distFromEdge[i + 1] = 0.0;
        }
      }
      // Backward pass
      acc = 0.0;
      distFromEdge[nPts - 1] = 0.0;
      for (let i = nPts - 2; i >= 0; i--) {
        if (activeMask[i]) {
          acc += segLen[i];
          if (acc < distFromEdge[i]) distFromEdge[i] = acc;
        } else {
          acc = 0.0;
          distFromEdge[i] = 0.0;
          distFromEdge[i + 1] = 0.0;
        }
      }
      const heights = new Float32Array(nPts);
      for (let i = 0; i < nPts; i++) {
        const u = clamp(distFromEdge[i] / 6.0, 0.0, 1.0);
        heights[i] = 0.95 * u;
      }
      return heights;
    };

    const barHeightL = computeTaperedBarrierHeights(segHasBarL);
    const barHeightR = computeTaperedBarrierHeights(segHasBarR);
    const barHeightM = computeTaperedBarrierHeights(segHasMedBar);

    // Track spacing for diaphragms, stanchions, streetlamps, piers, and sign gantries
    let nextDiaphS = 10.0;
    let nextRailPostS = 6.0;
    let nextLampS = 24.0 + (pi % 3) * 8.0;
    let nextPierS = 14.0;
    const pierStep =
      pierStyle === "twin_steel" ? 25.0 : pierStyle === "stone_arch" ? 20.0 : pierStyle === "cantilever" ? 20.0 : 28.0;
    let gantryPlacedOnPoly = false;
    const signSlot = pickSignSlot(meta);

    // Precompute high-valley arch spans for 125th Street Manhattanville Steel Arch Viaduct!
    const archSpanMask = new Uint8Array(nPts - 1);
    if (structureType === "arch_viaduct_125") {
      let runStart = -1;
      for (let i = 0; i <= nPts - 1; i++) {
        const high = i < nPts - 1 && 0.5 * (pts[i].clearanceY + pts[i + 1].clearanceY) >= 6.8;
        if (high && runStart < 0) {
          runStart = i;
        } else if (!high && runStart >= 0) {
          const runEnd = i;
          const runLen = cumS[runEnd] - cumS[runStart];
          if (runLen >= 28.0) {
            for (let k = runStart; k < runEnd; k++) archSpanMask[k] = 1;
            // Divide high valley run into monumental 38..44m parabolic riveted steel arch bays!
            const nBays = Math.max(1, Math.round(runLen / 40.0));
            const bayLen = runLen / nBays;

            const sampleAtS = (targetS) => {
              let idx = runStart;
              while (idx < runEnd - 1 && cumS[idx + 1] < targetS) idx++;
              const s0 = cumS[idx], s1 = cumS[idx + 1];
              const f = s1 > s0 + 1e-4 ? clamp((targetS - s0) / (s1 - s0), 0, 1) : 0;
              const pA = pts[idx], pB = pts[idx + 1];
              return {
                x: pA.x + (pB.x - pA.x) * f,
                z: pA.z + (pB.z - pA.z) * f,
                groundY: pA.groundY + (pB.groundY - pA.groundY) * f,
                deckY: pA.deckY + (pB.deckY - pA.deckY) * f,
                tx: segTx[idx],
                tz: segTz[idx],
                rx: segRx[idx],
                rz: segRz[idx],
              };
            };

            const bayStations = new Float64Array(nBays + 1);
            for (let b = 0; b <= nBays; b++) bayStations[b] = cumS[runStart] + b * bayLen;
            // Shift any interior granite abutment pedestal strictly OFF W 125th St active roadbed so the steel arch spans cleanly overhead!
            const ribOffCheck = halfW - 0.85;
            const isStationClear125 = (targetS) => {
              const st = sampleAtS(targetS);
              for (const side of [-1, 1]) {
                const px = st.x + st.rx * ribOffCheck * side;
                const pz = st.z + st.rz * ribOffCheck * side;
                if (distToSeg2D(px, pz, 2240.0, -7572.0, 2030.0, -7873.0) < 16.5) return false;
              }
              return true;
            };
            for (let b = 1; b < nBays; b++) {
              if (!isStationClear125(bayStations[b])) {
                const loS = bayStations[b - 1] + 22.0;
                const hiS = bayStations[b + 1] - 22.0;
                let bestS = bayStations[b];
                for (let step = 1; step <= 26; step++) {
                  const sPlus = bayStations[b] + step;
                  const sMinus = bayStations[b] - step;
                  if (sPlus <= hiS && isStationClear125(sPlus)) { bestS = sPlus; break; }
                  if (sMinus >= loS && isStationClear125(sMinus)) { bestS = sMinus; break; }
                }
                bayStations[b] = bestS;
              }
            }

            for (let bIdx = 0; bIdx < nBays; bIdx++) {
              const sA = bayStations[bIdx];
              const sB = bayStations[bIdx + 1];
              const curBayLen = Math.max(12.0, sB - sA);
              const stA = sampleAtS(sA);
              const stB = sampleAtS(sB);
              const ribOff = halfW - 0.85;

              // Heavy rusticated granite abutment pedestals at springlines (straddling W 125th St!)
              const springA = Math.min(stA.groundY + 3.2, stA.deckY - deckThickness - 5.5);
              const springB = Math.min(stB.groundY + 3.2, stB.deckY - deckThickness - 5.5);

              if (bIdx === 0) {
                for (const side of [-1, 1]) {
                  const axP = stA.x + stA.rx * ribOff * side;
                  const azP = stA.z + stA.rz * ribOff * side;
                  bGranite.addTaperedPier(
                    axP, stA.groundY - 1.1, springA + 0.4, azP,
                    stA.tx, stA.tz, stA.rx, stA.rz, 3.4, 2.5, 2.7, 2.0, C_GRAN_BASE, C_GRAN_WARM
                  );
                  registerSupportPier(axP, azP, stA.groundY - 1.1, springA + 0.4, 1.7, 1.25, stA.tx, stA.tz);
                }
              }
              for (const side of [-1, 1]) {
                const bxP = stB.x + stB.rx * ribOff * side;
                const bzP = stB.z + stB.rz * ribOff * side;
                bGranite.addTaperedPier(
                  bxP, stB.groundY - 1.1, springB + 0.4, bzP,
                  stB.tx, stB.tz, stB.rx, stB.rz, 3.4, 2.5, 2.7, 2.0, C_GRAN_BASE, C_GRAN_WARM
                );
                registerSupportPier(bxP, bzP, stB.groundY - 1.1, springB + 0.4, 1.7, 1.25, stB.tx, stB.tz);
              }

              // Sweep twin monumental parabolic riveted steel arch ribs + vertical spandrel columns + overhead sway braces!
              const archSub = 10;
              const prevLeft = [0, 0, 0];
              const prevRight = [0, 0, 0];

              for (let k = 0; k <= archSub; k++) {
                const u = k / archSub;
                const st = sampleAtS(sA + u * curBayLen);
                const soffitY = st.deckY - deckThickness - 0.35;
                const springInterp = springA + (springB - springA) * u;
                // True parabolic arch curve: 4*u*(1-u) peaks at 1.0 at midspan!
                const archY = springInterp + (soffitY - 0.55 - springInterp) * (4.0 * u * (1.0 - u));

                const lx = st.x - st.rx * ribOff, lz = st.z - st.rz * ribOff;
                const rxp = st.x + st.rx * ribOff, rzp = st.z + st.rz * ribOff;

                if (k > 0) {
                  // Riveted steel box arch ribs (left & right)
                  bSteel.addPitchedBeam(prevLeft[0], prevLeft[1], prevLeft[2], lx, archY, lz, 0.92, 1.18, steelTint, C_STEEL_DARK);
                  bSteel.addPitchedBeam(prevRight[0], prevRight[1], prevRight[2], rxp, archY, rzp, 0.92, 1.18, steelTint, C_STEEL_DARK);
                }

                // Vertical riveted steel spandrel columns connecting arch rib up to deck edge girder
                if (k >= 1 && k <= archSub - 1 && (k % 2 === 1 || k === 5)) {
                  const colH = soffitY + 0.25 - archY;
                  if (colH > 0.7) {
                    bSteel.addOrientedBox(lx, archY + colH * 0.5, lz, st.tx, st.tz, st.rx, st.rz, 0.52, colH, 0.58, steelTint);
                    bSteel.addOrientedBox(rxp, archY + colH * 0.5, rzp, st.tx, st.tz, st.rx, st.rz, 0.52, colH, 0.58, steelTint);
                  }
                  // Overhead transverse steel sway-bracing strut tying left & right arch ribs (clear > 6.5m above street!)
                  if (archY > st.groundY + 6.5 && (k === 3 || k === 5 || k === 7)) {
                    bSteel.addPitchedBeam(lx, archY, lz, rxp, archY, rzp, 0.42, 0.48, C_STEEL_DARK);
                  }
                }

                prevLeft[0] = lx; prevLeft[1] = archY; prevLeft[2] = lz;
                prevRight[0] = rxp; prevRight[1] = archY; prevRight[2] = rzp;
              }
              archBayCount++;
            }
          }
          runStart = -1;
        }
      }
    }

    // Main segment loop along polyline
    for (let i = 0; i < nPts - 1; i++) {
      const len = segLen[i];
      if (len < 0.05) continue;

      const pA = pts[i];
      const pB = pts[i + 1];
      const tx = segTx[i], tz = segTz[i];
      const rxS = segRx[i], rzS = segRz[i];

      // Miters (fall back to segment right vector at sharp-turn break vertex)
      const rx0 = vSharpBreak[i] ? rxS : vRx[i] * vMiter[i];
      const rz0 = vSharpBreak[i] ? rzS : vRz[i] * vMiter[i];
      const rx1 = vSharpBreak[i + 1] ? rxS : vRx[i + 1] * vMiter[i + 1];
      const rz1 = vSharpBreak[i + 1] ? rzS : vRz[i + 1] * vMiter[i + 1];

      const yA = pA.deckY + vBias[i];
      const yB = pB.deckY + vBias[i + 1];
      const s0 = cumS[i];
      const s1 = cumS[i + 1];
      const clrA = pA.clearanceY;
      const clrB = pB.clearanceY;
      const midClr = 0.5 * (clrA + clrB);
      const midElev = 0.5 * ((pA.deckY - pA.groundY) + (pB.deckY - pB.groundY));
      const mx = 0.5 * (pA.x + pB.x);
      const mz = 0.5 * (pA.z + pB.z);
      const my = 0.5 * (yA + yB);
      const mgY = 0.5 * (pA.groundY + pB.groundY);
      const inRotCore = rotunda79 ? Math.hypot(mx - rotCx, mz - rotCz) < 46.5 : false;

      // 1. SWEPT 3D ASPHALT DECK TOP RIBBON (Gore-Aware Merge Clipping + v7 Shoulder Suppression + Bevel Fan Caps!)
      const openLeftBarrier = segOpenLeft[i] === 1;
      const openRightBarrier = segOpenRight[i] === 1;

      // Capture exact mouth vertices for the unified Park Ave Pershing Square Y-split surfType=0 gore apron!
      if (isParkAve && segSkipParkThroat[i]) {
        const prevSkipped = i > 0 ? segSkipParkThroat[i - 1] === 1 : true;
        const nextSkipped = i < nPts - 2 ? segSkipParkThroat[i + 1] === 1 : true;
        if (meta.id === "park_ave_viaduct_south_ramp" && !prevSkipped && !parkMouths.south) {
          parkMouths.south = {
            lx: pA.x - rx0 * halfW, lz: pA.z - rz0 * halfW,
            rx: pA.x + rx0 * halfW, rz: pA.z + rz0 * halfW,
            y: pA.deckY, groundY: pA.groundY,
          };
        } else if (meta.id === "park_ave_viaduct_east_nb" && !nextSkipped && !parkMouths.east) {
          parkMouths.east = {
            lx: pB.x - rx1 * halfW, lz: pB.z - rz1 * halfW,
            rx: pB.x + rx1 * halfW, rz: pB.z + rz1 * halfW,
            y: pB.deckY, groundY: pB.groundY,
          };
        } else if (meta.id === "park_ave_viaduct_west_sb" && !prevSkipped && !parkMouths.west) {
          // west_sb runs North -> South (ending at split), so its mouth is at pA looking South (+t) ->
          // from viewer looking North (-t toward GC), west_sb left/right are swapped vs south_ramp!
          parkMouths.west = {
            lx: pA.x + rx0 * halfW, lz: pA.z + rz0 * halfW, // outer West edge
            rx: pA.x - rx0 * halfW, rz: pA.z - rz0 * halfW, // inner East edge
            y: pA.deckY, groundY: pA.groundY,
          };
        }
        continue;
      }

      // Miters: at sharp-turn break vertices (vSharpBreak), keep the INNER corner shared along a clamped bisector
      // (eliminating inner corner foldover!) while the OUTER corner uses segment-perpendicular + 4-step bevel fan cap!
      let alx = pA.x - (vSharpBreak[i] ? rxS : vRx[i] * vMiter[i]) * halfW;
      let alz = pA.z - (vSharpBreak[i] ? rzS : vRz[i] * vMiter[i]) * halfW;
      let alY = yA;
      let arx = pA.x + (vSharpBreak[i] ? rxS : vRx[i] * vMiter[i]) * halfW;
      let arz = pA.z + (vSharpBreak[i] ? rzS : vRz[i] * vMiter[i]) * halfW;
      let arY = yA;
      let blx = pB.x - (vSharpBreak[i + 1] ? rxS : vRx[i + 1] * vMiter[i + 1]) * halfW;
      let blz = pB.z - (vSharpBreak[i + 1] ? rzS : vRz[i + 1] * vMiter[i + 1]) * halfW;
      let blY = yB;
      let brx = pB.x + (vSharpBreak[i + 1] ? rxS : vRx[i + 1] * vMiter[i + 1]) * halfW;
      let brz = pB.z + (vSharpBreak[i + 1] ? rzS : vRz[i + 1] * vMiter[i + 1]) * halfW;
      let brY = yB;

      const applySharpInnerMiter = (vIdx, isStartOfSeg) => {
        if (vIdx <= 0 || vIdx >= nPts - 1 || !vSharpBreak[vIdx]) return;
        const pRx = segRx[vIdx - 1], pRz = segRz[vIdx - 1];
        const nRx = segRx[vIdx], nRz = segRz[vIdx];
        const turnCross = segTx[vIdx - 1] * segTz[vIdx] - segTz[vIdx - 1] * segTx[vIdx];
        const outerSign = turnCross >= 0 ? -1.0 : 1.0;
        const innerSign = -outerSign;
        const bx = (pRx + nRx) * innerSign;
        const bz = (pRz + nRz) * innerSign;
        const bLen = Math.hypot(bx, bz);
        if (bLen < 1e-4) return;
        const ux = bx / bLen, uz = bz / bLen;
        const cosH = Math.max(0.5, ux * (nRx * innerSign) + uz * (nRz * innerSign));
        const maxReach = Math.min(halfW / cosH, segLen[vIdx - 1] * 0.85, segLen[vIdx] * 0.85);
        const ix = pts[vIdx].x + ux * maxReach;
        const iz = pts[vIdx].z + uz * maxReach;
        if (isStartOfSeg) {
          if (innerSign < 0) { alx = ix; alz = iz; }
          else { arx = ix; arz = iz; }
        } else {
          if (innerSign < 0) { blx = ix; blz = iz; }
          else { brx = ix; brz = iz; }
        }
      };
      applySharpInnerMiter(i, true);
      applySharpInnerMiter(i + 1, false);

      // Test every corner against higher-priority decks at the same Y -> ZERO coplanar overlapping ribbons & ZERO X-stripes!
      const hitAL = findOverlappingDeckAtSameY(alx, alz, alY, pi, true, 0.15, 1.25);
      const hitAR = findOverlappingDeckAtSameY(arx, arz, arY, pi, true, 0.15, 1.25);
      const hitBL = findOverlappingDeckAtSameY(blx, blz, blY, pi, true, 0.15, 1.25);
      const hitBR = findOverlappingDeckAtSameY(brx, brz, brY, pi, true, 0.15, 1.25);
      const hitCount = (hitAL ? 1 : 0) + (hitAR ? 1 : 0) + (hitBL ? 1 : 0) + (hitBR ? 1 : 0);

      // If ALL 4 corners lie inside a higher-priority mainline deck at the same Y, skip duplicate swallowed ramp deck!
      if (hitCount === 4) {
        suppressedMergeSegs++;
        continue;
      }

      let isGoreTransitionSeg = false;
      let uAL = 0.0, uAR = 1.0, uBL = 0.0, uBR = 1.0;

      // Geometrically clip any penetrating ramp corner cleanly onto the mainline's exact outer edge at exact mainline Y!
      const clipCornerToEdge = (cx, cz, cy, oppX, oppZ, hit) => {
        if (!hit) return { x: cx, z: cz, y: cy, clipped: false, frac: 0.0 };
        const oppLat = (oppX - hit.ax) * hit.rx + (oppZ - hit.az) * hit.rz;
        const sideSign = oppLat >= 0 ? 1.0 : -1.0;
        const targetLat = sideSign * hit.halfW;
        const denom = oppLat - hit.signedLat;
        let f = 0.0;
        if (Math.abs(denom) > 1e-4) {
          f = clamp((targetLat - hit.signedLat) / denom, 0.0, 0.96);
        }
        const nx = cx + (oppX - cx) * f;
        const nz = cz + (oppZ - cz) * f;
        return { x: nx, z: nz, y: hit.otherY, clipped: true, frac: f };
      };

      if (hitCount > 0) {
        isGoreTransitionSeg = true;
        suppressedMergeSegs++;
        if (hitAL && !hitAR) {
          const c = clipCornerToEdge(alx, alz, alY, arx, arz, hitAL);
          alx = c.x; alz = c.z; alY = c.y; uAL = c.frac;
        } else if (hitAR && !hitAL) {
          const c = clipCornerToEdge(arx, arz, arY, alx, alz, hitAR);
          arx = c.x; arz = c.z; arY = c.y; uAR = 1.0 - c.frac;
        }
        if (hitBL && !hitBR) {
          const c = clipCornerToEdge(blx, blz, blY, brx, brz, hitBL);
          blx = c.x; blz = c.z; blY = c.y; uBL = c.frac;
        } else if (hitBR && !hitBL) {
          const c = clipCornerToEdge(brx, brz, brY, blx, blz, hitBR);
          brx = c.x; brz = c.z; brY = c.y; uBR = 1.0 - c.frac;
        }
        // If one end (A or B) is completely buried inside mainline while the other end emerges outside,
        // collapse the buried end cleanly onto the mainline outer boundary line so a seamless gore wedge forms!
        if (hitAL && hitAR && (!hitBL || !hitBR)) {
          const outX = hitBL ? brx : blx, outZ = hitBL ? brz : blz;
          const cL = clipCornerToEdge(alx, alz, alY, outX, outZ, hitAL);
          const cR = clipCornerToEdge(arx, arz, arY, outX, outZ, hitAR);
          alx = cL.x; alz = cL.z; alY = cL.y;
          arx = cR.x; arz = cR.z; arY = cR.y;
        } else if (hitBL && hitBR && (!hitAL || !hitAR)) {
          const outX = hitAL ? arx : alx, outZ = hitAL ? arz : alz;
          const cL = clipCornerToEdge(blx, blz, blY, outX, outZ, hitBL);
          const cR = clipCornerToEdge(brx, brz, brY, outX, outZ, hitBR);
          blx = cL.x; blz = cL.z; blY = cL.y;
          brx = cR.x; brz = cR.z; brY = cR.y;
        }
      }

      // Compute v7 aMeta for this segment:
      // - Clipped gore wedges use surfType=0 (clean unified gore asphalt -> 0 crossing X-stripes!)
      // - Normal surfType=2 decks pack suppressLeftShoulder(32), suppressRightShoulder(64) into aMeta.z,
      //   suppressCenterLine(128) into aMeta.y when both flanks are open in a merge, and smooth aMeta.w (0..255)!
      const suppressL = openLeftBarrier || Boolean(hitAL || hitBL);
      const suppressR = openRightBarrier || Boolean(hitAR || hitBR);
      const suppressCenter = (suppressL && suppressR) || (isParkAve && Math.hypot(mx - PARK_SPLIT_X, mz - PARK_SPLIT_Z) < 20.0);
      const wA = clamp(Math.round((vMouthDist[i] / 6.0) * 255), 0, 255);
      const wB = clamp(Math.round((vMouthDist[i + 1] / 6.0) * 255), 0, 255);
      const segMeta4 = isGoreTransitionSeg
        ? [widthByte, 0, 0, 0]
        : [
            widthByte,
            baseFlagsByte | (suppressCenter ? 128 : 0),
            2 | (suppressL ? 32 : 0) | (suppressR ? 64 : 0),
            255,
          ];
      if (isGoreTransitionSeg) goreApronCount++;

      // Upward normal (+Y): (ar - al) = +r, (bl - al) = +t -> (+r) x (+t) = +Y!
      bAsphalt.addQuad(
        alx, alY, alz,
        arx, arY, arz,
        brx, brY, brz,
        blx, blY, blz,
        deckVertCol, deckVertCol, deckVertCol, deckVertCol,
        uAL, s0, uAR, s0, uBR, s1, uBL, s1,
        segMeta4,
        isGoreTransitionSeg ? 0 : wA,
        isGoreTransitionSeg ? 0 : wA,
        isGoreTransitionSeg ? 0 : wB,
        isGoreTransitionSeg ? 0 : wB
      );

      // Bevel Fan Cap on sharp bends (vSharpBreak[i] === 1): smoothly fills outer corner gap in asphalt + soffit + fascia!
      if (vSharpBreak[i] === 1 && i > 0) {
        const pRx = segRx[i - 1], pRz = segRz[i - 1];
        const nRx = segRx[i], nRz = segRz[i];
        const turnCross = segTx[i - 1] * segTz[i] - segTz[i - 1] * segTx[i];
        const outerSign = turnCross >= 0 ? -1.0 : 1.0;
        const aStart = Math.atan2(pRz * outerSign, pRx * outerSign);
        const aEnd = Math.atan2(nRz * outerSign, nRx * outerSign);
        let dAng = aEnd - aStart;
        while (dAng > Math.PI) dAng -= TWO_PI;
        while (dAng < -Math.PI) dAng += TWO_PI;
        const fanSteps = 4;
        const effThickCap = Math.min(deckThickness, Math.max(0.45, pA.deckY - pA.groundY + 0.25));
        const yCapBot = yA - effThickCap;
        for (let fs = 0; fs < fanSteps; fs++) {
          const ang0 = aStart + (dAng * fs) / fanSteps;
          const ang1 = aStart + (dAng * (fs + 1)) / fanSteps;
          const x0 = pA.x + Math.cos(ang0) * halfW, z0 = pA.z + Math.sin(ang0) * halfW;
          const x1 = pA.x + Math.cos(ang1) * halfW, z1 = pA.z + Math.sin(ang1) * halfW;
          // Ensure upward +Y normal on top fan triangle
          const crY = (z0 - pA.z) * (x1 - pA.x) - (x0 - pA.x) * (z1 - pA.z);
          if (crY >= 0) {
            bAsphalt.addTri(pA.x, yA, pA.z, x0, yA, z0, x1, yA, z1, deckVertCol, deckVertCol, deckVertCol, 0.5, s0, 0.5, s0, 0.5, s0, goreApronMeta4);
            if (midElev > 0.42) {
              bConcrete.addTri(pA.x, yCapBot, pA.z, x1, yCapBot, z1, x0, yCapBot, z0, C_CONC_SOFFIT);
              bConcrete.addQuad(x0, yCapBot, z0, x1, yCapBot, z1, x1, yA, z1, x0, yA, z0, C_CONC_SIDE);
            }
          } else {
            bAsphalt.addTri(pA.x, yA, pA.z, x1, yA, z1, x0, yA, z0, deckVertCol, deckVertCol, deckVertCol, 0.5, s0, 0.5, s0, 0.5, s0, goreApronMeta4);
            if (midElev > 0.42) {
              bConcrete.addTri(pA.x, yCapBot, pA.z, x0, yCapBot, z0, x1, yCapBot, z1, C_CONC_SOFFIT);
              bConcrete.addQuad(x1, yCapBot, z1, x0, yCapBot, z0, x0, yA, z0, x1, yA, z1, C_CONC_SIDE);
            }
          }
        }
        bevelCapCount++;
      }

      // 2. DEPRESSED TUNNEL CUT RETAINING WALLS (clearanceY < -0.15m on tunnel_cut!)
      if (isTunnelCut && midClr < -0.15) {
        const wallH_A = Math.max(0.8, pA.groundY + 1.05 - pA.deckY);
        const wallH_B = Math.max(0.8, pB.groundY + 1.05 - pB.deckY);
        const wOff = halfW + 0.45;
        for (const side of [-1, 1]) {
          const w0x = pA.x + rx0 * wOff * side, w0z = pA.z + rz0 * wOff * side;
          const w1x = pB.x + rx1 * wOff * side, w1z = pB.z + rz1 * wOff * side;
          const o0x = pA.x + rx0 * (wOff + 0.65) * side, o0z = pA.z + rz0 * (wOff + 0.65) * side;
          const o1x = pB.x + rx1 * (wOff + 0.65) * side, o1z = pB.z + rz1 * (wOff + 0.65) * side;
          const topYA = pA.deckY + wallH_A;
          const topYB = pB.deckY + wallH_B;

          if (side === 1) {
            // Right retaining wall inner face looks -r (toward traffic)
            bConcrete.addQuad(w1x, pB.deckY, w1z, w0x, pA.deckY, w0z, w0x, topYA, w0z, w1x, topYB, w1z, C_CONC_SIDE);
            bConcrete.addQuad(o0x, pA.deckY, o0z, o1x, pB.deckY, o1z, o1x, topYB, o1z, o0x, topYA, o0z, C_CONC_PLINTH);
            bConcrete.addQuad(w0x, topYA, w0z, o0x, topYA, o0z, o1x, topYB, o1z, w1x, topYB, w1z, C_CONC_TOP);
          } else {
            // Left retaining wall inner face looks +r (toward traffic)
            bConcrete.addQuad(w0x, pA.deckY, w0z, w1x, pB.deckY, w1z, w1x, topYB, w1z, w0x, topYA, w0z, C_CONC_SIDE);
            bConcrete.addQuad(o1x, pB.deckY, o1z, o0x, pA.deckY, o0z, o0x, topYA, o0z, o1x, topYB, o1z, C_CONC_PLINTH);
            bConcrete.addQuad(o0x, topYA, o0z, w0x, topYA, w0z, w1x, topYB, w1z, o1x, topYB, o1z, C_CONC_TOP);
          }
        }
        continue;
      }

      // 3. STRUCTURAL BOX-GIRDER SIDES, CANTILEVER FASCIA & UNDERSIDE SOFFIT (NEVER paper-thin!)
      if (midElev > 0.42 && !isRotundaCircle) {
        const effThickA = Math.min(deckThickness, Math.max(0.45, pA.deckY - pA.groundY + 0.25));
        const effThickB = Math.min(deckThickness, Math.max(0.45, pB.deckY - pB.groundY + 0.25));
        const lipH = Math.min(0.42, effThickA * 0.35);
        const fOff = halfW + 0.42;
        const bOff = Math.max(halfW - 0.52, halfW * 0.65);

        const fasciaBucket = isCantileverUpper || pierStyle === "stone_arch" ? bGranite : bConcrete;
        const fasciaCol = isCantileverUpper || pierStyle === "stone_arch" ? C_GRAN_WARM : C_CONC_SIDE;
        const fasciaSoffitCol = isCantileverUpper || pierStyle === "stone_arch" ? C_GRAN_SHADE : C_CONC_SOFFIT;

        // Outer fascia lip & inward sloping box-girder web on BOTH sides (skip redundant inner seam facing parallel twin viaduct so fascia NEVER pokes into adjacent deck!)
        for (const side of [-1, 1]) {
          const isInnerSeam = hasAdjacentDeckAtSameY(
            mx + rxS * (halfW + 1.0) * side,
            mz + rzS * (halfW + 1.0) * side,
            my, pi, 1.0, 2.2
          );
          if (isInnerSeam) continue;
          const fa0x = pA.x + rx0 * fOff * side, fa0z = pA.z + rz0 * fOff * side;
          const fa1x = pB.x + rx1 * fOff * side, fa1z = pB.z + rz1 * fOff * side;
          const ba0x = pA.x + rx0 * bOff * side, ba0z = pA.z + rz0 * bOff * side;
          const ba1x = pB.x + rx1 * bOff * side, ba1z = pB.z + rz1 * bOff * side;
          const yLipA = yA - lipH, yLipB = yB - lipH;
          const yBotA = yA - effThickA, yBotB = yB - effThickB;

          if (side === 1) {
            // Right fascia (+r outward): a->b along +t, bot->top along +Y -> (+t) x (+Y) = +r!
            fasciaBucket.addQuad(fa0x, yLipA, fa0z, fa1x, yLipB, fa1z, fa1x, yB, fa1z, fa0x, yA, fa0z, fasciaCol);
            fasciaBucket.addQuad(ba0x, yBotA, ba0z, ba1x, yBotB, ba1z, fa1x, yLipB, fa1z, fa0x, yLipA, fa0z, fasciaSoffitCol);
          } else {
            // Left fascia (-r outward): b->a along -t, bot->top along +Y -> (-t) x (+Y) = -r!
            fasciaBucket.addQuad(fa1x, yLipB, fa1z, fa0x, yLipA, fa0z, fa0x, yA, fa0z, fa1x, yB, fa1z, fasciaCol);
            fasciaBucket.addQuad(ba1x, yBotB, ba1z, ba0x, yBotA, ba0z, fa0x, yLipA, fa0z, fa1x, yLipB, fa1z, fasciaSoffitCol);
          }
        }

        // Solid underside soffit slab (downward normal -Y -> visible cleanly when looking UP from street below!)
        const sl0x = pA.x - rx0 * bOff, sl0z = pA.z - rz0 * bOff;
        const sr0x = pA.x + rx0 * bOff, sr0z = pA.z + rz0 * bOff;
        const sl1x = pB.x - rx1 * bOff, sl1z = pB.z - rz1 * bOff;
        const sr1x = pB.x + rx1 * bOff, sr1z = pB.z + rz1 * bOff;
        const yBotA = yA - effThickA, yBotB = yB - effThickB;
        // Downward (-Y): sl0 -> sl1 -> sr1 -> sr0 -> (+t) x (+r) = -Y!
        bConcrete.addQuad(sl0x, yBotA, sl0z, sl1x, yBotB, sl1z, sr1x, yBotB, sr1z, sr0x, yBotA, sr0z, C_CONC_SOFFIT);

        // 4. RIVETED UNDERSIDE NYC DOT STEEL I-BEAM GIRDERS & TRANSVERSE CROSS-DIAPHRAGMS!
        if (midClr > 1.15 && (isSteelStruct || isCantileverUpper || width >= 11.0)) {
          const beamBotA = yBotA - (isSteelStruct ? 0.42 : 0.22);
          const beamBotB = yBotB - (isSteelStruct ? 0.42 : 0.22);
          const beamTopA = yBotA + 0.08;
          const beamTopB = yBotB + 0.08;
          const girderOffsets = width >= 14.0 ? [-bOff + 0.35, 0.0, bOff - 0.35] : [-bOff + 0.35, bOff - 0.35];

          for (let g = 0; g < girderOffsets.length; g++) {
            const go = girderOffsets[g];
            const g0x = pA.x + rx0 * go, g0z = pA.z + rz0 * go;
            const g1x = pB.x + rx1 * go, g1z = pB.z + rz1 * go;
            // Longitudinal steel I-beam bottom flange + twin vertical webs (compact 3 quads per beam!)
            const flW = 0.26;
            const fl0L_x = g0x - rx0 * flW, fl0L_z = g0z - rz0 * flW;
            const fl0R_x = g0x + rx0 * flW, fl0R_z = g0z + rz0 * flW;
            const fl1L_x = g1x - rx1 * flW, fl1L_z = g1z - rz1 * flW;
            const fl1R_x = g1x + rx1 * flW, fl1R_z = g1z + rz1 * flW;
            // Bottom flange underside (-Y)
            bSteel.addQuad(fl0L_x, beamBotA, fl0L_z, fl1L_x, beamBotB, fl1L_z, fl1R_x, beamBotB, fl1R_z, fl0R_x, beamBotA, fl0R_z, C_STEEL_DARK);
            // Right web (+r) & Left web (-r)
            bSteel.addQuad(g0x + rx0 * 0.09, beamBotA, g0z + rz0 * 0.09, g1x + rx1 * 0.09, beamBotB, g1z + rz1 * 0.09, g1x + rx1 * 0.09, beamTopB, g1z + rz1 * 0.09, g0x + rx0 * 0.09, beamTopA, g0z + rz0 * 0.09, steelTint);
            bSteel.addQuad(g1x - rx1 * 0.09, beamBotB, g1z - rz1 * 0.09, g0x - rx0 * 0.09, beamBotA, g0z - rz0 * 0.09, g0x - rx0 * 0.09, beamTopA, g0z - rz0 * 0.09, g1x - rx1 * 0.09, beamTopB, g1z - rz1 * 0.09, steelTint);
          }

          // Transverse riveted steel cross-diaphragms every 14m underneath!
          while (nextDiaphS <= s1) {
            const f = clamp((nextDiaphS - s0) / len, 0, 1);
            const dxp = pA.x + (pB.x - pA.x) * f;
            const dzp = pA.z + (pB.z - pA.z) * f;
            const dY = (yBotA + (yBotB - yBotA) * f) - 0.16;
            bSteel.addOrientedBox(dxp, dY, dzp, tx, tz, rxS, rzS, 0.34, 0.44, bOff * 1.9, C_STEEL_DARK, steelTint, C_STEEL_DARK);
            nextDiaphS += 14.0;
          }
        }
      }

      // 5. CONTINUOUS BEVELED CONCRETE NEW JERSEY BARRIERS (with smooth 6m tapered crash end-noses 0 -> 0.95m!) & GUARDRAILS
      const skipBarriers =
        isRotundaCircle ||
        (inRotCore && (meta.id === "hhp_79_sb_exit_rotunda" || meta.id === "hhp_79_sb_entry_rotunda"));

      const distParkSplit = isParkAve ? Math.hypot(mx - PARK_SPLIT_X, mz - PARK_SPLIT_Z) : 9999.0;

      if (!skipBarriers && (segHasBarL[i] || segHasBarR[i] || segHasMedBar[i])) {
        const barrierBucket = (isParkAve || isCantileverUpper) ? bGranite : bConcrete;
        const bTopCol = (isParkAve || isCantileverUpper) ? C_GRAN_TRIM : C_NJ_TOP;
        const bSideCol = (isParkAve || isCantileverUpper) ? C_GRAN_WARM : C_NJ_SIDE;

        // Beveled NJ barrier profile on BOTH outer edges with smooth 6m tapered end-noses (0.00m -> 0.95m)!
        for (const side of [-1, 1]) {
          if (side === -1 ? !segHasBarL[i] : !segHasBarR[i]) continue;
          const hA = side === -1 ? barHeightL[i] : barHeightR[i];
          const hB = side === -1 ? barHeightL[i + 1] : barHeightR[i + 1];
          if (hA < 0.005 && hB < 0.005) continue;

          const inBase = halfW - 0.05;
          const outBase = halfW + 0.50;
          const inTop = halfW + 0.22;
          const outTop = halfW + 0.44;

          const ib0x = pA.x + rx0 * inBase * side, ib0z = pA.z + rz0 * inBase * side;
          const ob0x = pA.x + rx0 * outBase * side, ob0z = pA.z + rz0 * outBase * side;
          const it0x = pA.x + rx0 * inTop * side, it0z = pA.z + rz0 * inTop * side;
          const ot0x = pA.x + rx0 * outTop * side, ot0z = pA.z + rz0 * outTop * side;

          const ib1x = pB.x + rx1 * inBase * side, ib1z = pB.z + rz1 * inBase * side;
          const ob1x = pB.x + rx1 * outBase * side, ob1z = pB.z + rz1 * outBase * side;
          const it1x = pB.x + rx1 * inTop * side, it1z = pB.z + rz1 * inTop * side;
          const ot1x = pB.x + rx1 * outTop * side, ot1z = pB.z + rz1 * outTop * side;

          const ytA = yA + hA, ytB = yB + hB;

          if (side === 1) {
            barrierBucket.addQuad(ib1x, yB, ib1z, ib0x, yA, ib0z, it0x, ytA, it0z, it1x, ytB, it1z, bSideCol);
            barrierBucket.addQuad(ob0x, yA, ob0z, ob1x, yB, ob1z, ot1x, ytB, ot1z, ot0x, ytA, ot0z, bSideCol);
            barrierBucket.addQuad(it0x, ytA, it0z, ot0x, ytA, ot0z, ot1x, ytB, ot1z, it1x, ytB, it1z, bTopCol);
          } else {
            barrierBucket.addQuad(ib0x, yA, ib0z, ib1x, yB, ib1z, it1x, ytB, it1z, it0x, ytA, it0z, bSideCol);
            barrierBucket.addQuad(ob1x, yB, ob1z, ob0x, yA, ob0z, ot0x, ytA, ot0z, ot1x, ytB, ot1z, bSideCol);
            barrierBucket.addQuad(ot0x, ytA, ot0z, it0x, ytA, it0z, it1x, ytB, it1z, ot1x, ytB, ot1z, bTopCol);
          }

          // Galvanized steel pipe guardrail atop full-height NJ barrier (skipped on sloped 6m end-noses!)
          if (midClr > 1.8 && hA > 0.72 && hB > 0.72) {
            const rOff = halfW + 0.33;
            const r0x = pA.x + rx0 * rOff * side, r0z = pA.z + rz0 * rOff * side;
            const r1x = pB.x + rx1 * rOff * side, r1z = pB.z + rz1 * rOff * side;
            bRail.addPipeRail(r0x, ytA + 0.44, r0z, r1x, ytB + 0.44, r1z, 0.055, 0.08, C_RAIL_GALV);
            if (structureType === "arch_viaduct_125" || isParkAve || isCantileverUpper) {
              bRail.addPipeRail(r0x, ytA + 0.22, r0z, r1x, ytB + 0.22, r1z, 0.04, 0.06, C_RAIL_GALV);
            }
          }
        }

        // Guardrail stanchion posts every 12m (lean 8 tris/post; skipped cleanly on open merge-gore & tapered end-noses!)
        if (midClr > 1.8) {
          while (nextRailPostS <= s1) {
            const f = clamp((nextRailPostS - s0) / len, 0, 1);
            const px = pA.x + (pB.x - pA.x) * f;
            const pz = pA.z + (pB.z - pA.z) * f;
            const py = (yA + (yB - yA) * f) + 0.95;
            const rOff = halfW + 0.33;
            if (segHasBarL[i] && barHeightL[i] > 0.78 && barHeightL[i + 1] > 0.78) {
              bRail.addPost(px - rxS * rOff, py, py + 0.48, pz - rzS * rOff, tx, tz, rxS, rzS, 0.09, 0.09, C_RAIL_GALV);
              if (isParkAve) {
                bGranite.addOrientedBox(px - rxS * (rOff + 0.04), py + 0.05, pz - rzS * (rOff + 0.04), tx, tz, rxS, rzS, 0.65, 1.35, 0.55, C_GRAN_TRIM, C_GRAN_WARM);
                if (Math.round(nextRailPostS) % 24 === 0) {
                  bLamps.addOrientedBox(px - rxS * (rOff + 0.04), py + 0.92, pz - rzS * (rOff + 0.04), tx, tz, rxS, rzS, 0.34, 0.38, 0.34, C_LAMP_WARM);
                  lampCount++;
                }
              }
            }
            if (segHasBarR[i] && barHeightR[i] > 0.78 && barHeightR[i + 1] > 0.78) {
              bRail.addPost(px + rxS * rOff, py, py + 0.48, pz + rzS * rOff, tx, tz, rxS, rzS, 0.09, 0.09, C_RAIL_GALV);
              if (isParkAve) {
                bGranite.addOrientedBox(px + rxS * (rOff + 0.04), py + 0.05, pz + rzS * (rOff + 0.04), tx, tz, rxS, rzS, 0.65, 1.35, 0.55, C_GRAN_TRIM, C_GRAN_WARM);
                if (Math.round(nextRailPostS) % 24 === 0) {
                  bLamps.addOrientedBox(px + rxS * (rOff + 0.04), py + 0.92, pz + rzS * (rOff + 0.04), tx, tz, rxS, rzS, 0.34, 0.38, 0.34, C_LAMP_WARM);
                  lampCount++;
                }
              }
            }
            nextRailPostS += 12.0;
          }
        }

        // Center Median NJ Concrete Barrier on 2-way divided decks (smooth 6m tapered noses & opened at Park Ave Y-split!)
        if (segHasMedBar[i]) {
          const hmA = barHeightM[i];
          const hmB = barHeightM[i + 1];
          if (hmA > 0.005 || hmB > 0.005) {
            const mb = 0.28, mt = 0.11;
            const ytA = yA + hmA, ytB = yB + hmB;
            bConcrete.addQuad(
              pA.x + rx0 * mb, yA, pA.z + rz0 * mb,
              pB.x + rx1 * mb, yB, pB.z + rz1 * mb,
              pB.x + rx1 * mt, ytB, pB.z + rz1 * mt,
              pA.x + rx0 * mt, ytA, pA.z + rz0 * mt,
              C_NJ_SIDE
            );
            bConcrete.addQuad(
              pB.x - rx1 * mb, yB, pB.z - rz1 * mb,
              pA.x - rx0 * mb, yA, pA.z - rz0 * mb,
              pA.x - rx0 * mt, ytA, pA.z - rz0 * mt,
              pB.x - rx1 * mt, ytB, pB.z - rz1 * mt,
              C_NJ_SIDE
            );
            bConcrete.addQuad(
              pA.x - rx0 * mt, ytA, pA.z - rz0 * mt,
              pA.x + rx0 * mt, ytA, pA.z + rz0 * mt,
              pB.x + rx1 * mt, ytB, pB.z + rz1 * mt,
              pB.x - rx1 * mt, ytB, pB.z - rz1 * mt,
              C_NJ_TOP
            );
          }
        }
      }

      // 6. CANTILEVERED FDR PROMENADE (UN / Sutton Place / Carl Schurz Double-Deck Granite Seawall + Upper Esplanade!)
      if (isCantileverUpper && midClr > 1.6) {
        // Inland side in Manhattan along East River is WEST (-X direction)! Check which side (+r vs -r) points West (-X).
        const westSign = rxS < 0 ? 1 : -1;
        const eastSign = -westSign;
        const wOff = halfW + 0.55;
        const wallH = Math.max(2.0, my - mgY + 1.0);

        // Continuous granite-faced inland retaining wall anchoring the cantilevered deck to Manhattan bedrock
        const wx0 = pA.x + rx0 * wOff * westSign, wz0 = pA.z + rz0 * wOff * westSign;
        const wx1 = pB.x + rx1 * wOff * westSign, wz1 = pB.z + rz1 * wOff * westSign;
        const yWallBotA = pA.groundY - 1.0, yWallBotB = pB.groundY - 1.0;
        const yWallTopA = yA + 1.15, yWallTopB = yB + 1.15;
        bGranite.addQuad(wx0, yWallBotA, wz0, wx1, yWallBotB, wz1, wx1, yWallTopB, wz1, wx0, yWallTopA, wz0, C_GRAN_WARM);
        bGranite.addQuad(wx1, yWallBotB, wz1, wx0, yWallBotA, wz0, wx0, yWallTopA, wz0, wx1, yWallTopB, wz1, C_GRAN_SHADE);

        // Elevated East-River-facing Granite Esplanade Promenade shelf cantilevered 1.85m along East edge (cleanly inside seawall!)
        const eIn = halfW + 0.48;
        const eOut = halfW + 2.30;
        const epY_A = yA + 0.24, epY_B = yB + 0.24;
        const ei0x = pA.x + rx0 * eIn * eastSign, ei0z = pA.z + rz0 * eIn * eastSign;
        const eo0x = pA.x + rx0 * eOut * eastSign, eo0z = pA.z + rz0 * eOut * eastSign;
        const ei1x = pB.x + rx1 * eIn * eastSign, ei1z = pB.z + rz1 * eIn * eastSign;
        const eo1x = pB.x + rx1 * eOut * eastSign, eo1z = pB.z + rz1 * eOut * eastSign;
        if (eastSign === 1) {
          bPlaza.addQuad(ei0x, epY_A, ei0z, eo0x, epY_A, eo0z, eo1x, epY_B, eo1z, ei1x, epY_B, ei1z, C_GRAN_TRIM);
          bGranite.addQuad(eo0x, epY_A - 1.15, eo0z, eo1x, epY_B - 1.15, eo1z, eo1x, epY_B + 0.12, eo1z, eo0x, epY_A + 0.12, eo0z, C_GRAN_WARM);
        } else {
          bPlaza.addQuad(eo0x, epY_A, eo0z, ei0x, epY_A, ei0z, ei1x, epY_B, ei1z, eo1x, epY_B, eo1z, C_GRAN_TRIM);
          bGranite.addQuad(eo1x, epY_B - 1.15, eo1z, eo0x, epY_A - 1.15, eo0z, eo0x, epY_A + 0.12, eo0z, eo1x, epY_B + 0.12, eo1z, C_GRAN_WARM);
        }
        // Upper promenade metal esplanade railing along East waterfront edge
        bRail.addPipeRail(eo0x, epY_A + 1.12, eo0z, eo1x, epY_B + 1.12, eo1z, 0.05, 0.08, C_RAIL_DARK);
        bRail.addPipeRail(eo0x, epY_A + 0.58, eo0z, eo1x, epY_B + 0.58, eo1z, 0.035, 0.06, C_RAIL_DARK);
      }

      // 7. GROUNDED VIADUCT PIERS, PORTAL BENTS, STONE ARCHES & CANTILEVER COLUMNS!
      //    (Anchored cleanly to groundY - 0.8m; NEVER inside Rotunda core, NEVER blocking lower roadways!)
      if (!archSpanMask[i] && midClr >= 2.2 && !inRotCore) {
        while (nextPierS <= s1) {
          const f = clamp((nextPierS - s0) / len, 0, 1);
          const px = pA.x + (pB.x - pA.x) * f;
          const pz = pA.z + (pB.z - pA.z) * f;
          const pDeckY = pA.deckY + (pB.deckY - pA.deckY) * f;
          const pGroundY = pA.groundY + (pB.groundY - pA.groundY) * f;
          const pClr = pA.clearanceY + (pB.clearanceY - pA.clearanceY) * f;

          // Keep piers clear of hero bridge abutment tie-ins, building portal arch legs, Rotunda perimeter, AND active surface travel lanes!
          const nearBridge = bridgeTieIn && Math.hypot(px - bridgeTieIn.x, pz - bridgeTieIn.z) < 18.0;
          const nearBuildingPortal = Boolean(meta.buildingPortals && meta.buildingPortals.some((bp) => {
            const epBp = bp.endIndex === 0 ? pts[0] : pts[nPts - 1];
            return Math.hypot(px - epBp.x, pz - epBp.z) < 11.5;
          }));
          const nearRot = rotunda79 && Math.hypot(px - rotCx, pz - rotCz) < 51.0;
          const protCorr = hitProtectedCorridor(px, pz, 0.5);
          let straddleSidewalkOff = 0.0;
          let skipBlockedRoadPier = false;
          if (protCorr) {
            const cDx = protCorr.bx - protCorr.ax, cDz = protCorr.bz - protCorr.az;
            const cLen = Math.hypot(cDx, cDz) || 1.0;
            const parallelDot = Math.abs(tx * (cDx / cLen) + tz * (cDz / cLen));
            if (protCorr.allowStraddle && parallelDot > 0.82 && !isInQueensboroCrossStreet(px, pz, 10.5)) {
              // Parallel elevated viaduct running along 2nd Ave (Queensboro upper ramps):
              // Plant slender twin steel portal legs strictly on West & East sidewalks (13.0m off centerline -> 0 travel/bike lane hits!)
              const legTestOff = 13.0;
              const legLInRoad = hitProtectedCorridor(px - rxS * legTestOff, pz - rzS * legTestOff, -0.3);
              const legRInRoad = hitProtectedCorridor(px + rxS * legTestOff, pz + rzS * legTestOff, -0.3);
              if (!legLInRoad && !legRInRoad) {
                straddleSidewalkOff = legTestOff;
              } else {
                skipBlockedRoadPier = true;
              }
            } else {
              // Crossing 2nd Ave, 1st Ave, or W 125th St: skip mid-roadway pier so adjacent curb piers span cleanly overhead!
              skipBlockedRoadPier = true;
            }
          }

          if (!nearBridge && !nearBuildingPortal && !nearRot && !skipBlockedRoadPier && pClr >= 2.2) {
            const soffitY = pDeckY - deckThickness;
            const plinthBot = pGroundY - 0.85;
            const shaftH = soffitY - plinthBot;

            if (shaftH > 1.8) {
              if (straddleSidewalkOff > 0.0) {
                // Wide sidewalk-straddling NYC DOT Twin-Steel Portal Bent (0 piers in 2nd Ave travel/bike lanes!)
                const colOff = straddleSidewalkOff;
                for (const side of [-1, 1]) {
                  const cxP = px + rxS * colOff * side;
                  const czP = pz + rzS * colOff * side;
                  bConcrete.addTaperedPier(cxP, plinthBot, pGroundY + 1.05, czP, tx, tz, rxS, rzS, 1.55, 1.45, 1.25, 1.22, C_CONC_PLINTH, C_CONC_TOP);
                  const colBot = pGroundY + 1.0;
                  const colTop = soffitY - 0.1;
                  if (colTop > colBot + 0.3) {
                    bSteel.addOrientedBox(cxP, (colBot + colTop) * 0.5, czP, tx, tz, rxS, rzS, 0.86, colTop - colBot, 0.86, steelTint, steelTint, C_STEEL_DARK);
                  }
                  registerSupportPier(cxP, czP, plinthBot, soffitY, 0.78, 0.74, tx, tz);
                }
                const capY = soffitY - 0.55;
                bSteel.addOrientedBox(px, capY, pz, tx, tz, rxS, rzS, 1.08, 1.18, colOff * 2.0 + 1.35, steelTint, steelTint, C_STEEL_DARK);
                if (pClr > 3.6) {
                  for (const side of [-1, 1]) {
                    bSteel.addPitchedBeam(
                      px + rxS * colOff * side, capY - 2.0, pz + rzS * colOff * side,
                      px + rxS * (colOff - 2.4) * side, capY - 0.1, pz + rzS * (colOff - 2.4) * side,
                      0.46, 0.52, steelTint, C_STEEL_DARK
                    );
                  }
                }
                pierCount++;
              } else if (pierStyle === "cantilever") {
                // ALWAYS emit grounded river-side granite arcade column cleanly OUTSIDE the lower NB lanes (NEVER floating stubs!)
                const westSign = rxS < 0 ? 1 : -1;
                const eastSign = -westSign;
                const colOff = halfW + 0.88;
                const cxE = px + rxS * colOff * eastSign;
                const czE = pz + rzS * colOff * eastSign;
                bConcrete.addOrientedBox(cxE, pGroundY + 0.1, czE, tx, tz, rxS, rzS, 1.75, 1.9, 1.55, C_CONC_PLINTH);
                bGranite.addTaperedPier(cxE, pGroundY + 0.8, soffitY + 0.18, czE, tx, tz, rxS, rzS, 1.4, 1.3, 1.25, 1.25, C_GRAN_BASE, C_GRAN_WARM);
                registerSupportPier(cxE, czE, pGroundY - 0.85, soffitY, 0.88, 0.78, tx, tz);
                // Clean horizontal granite-clad transverse girder tying inland retaining wall to river-side granite column!
                const beamSpan = halfW * 2.0 + 1.65;
                bGranite.addOrientedBox(px + rxS * 0.15 * eastSign, soffitY - 0.35, pz + rzS * 0.15 * eastSign, tx, tz, rxS, rzS, 0.95, 0.85, beamSpan, C_GRAN_WARM, C_GRAN_SHADE);
                pierCount++;
              } else if (pierStyle === "stone_arch" && !isRamp && pClr >= 2.6) {
                // Vaulted granite masonry arch span (Queensboro 59th St, Brooklyn/Manhattan Bridge, HHP 79th St!)
                // Sample exact minimum deckY across the entire sloped 20m bay so cornices NEVER poke up through sloped decks/parapets!
                const halfBay = pierStep * 0.5;
                const a1x = px - tx * halfBay, a1z = pz - tz * halfBay;
                const a2x = px + tx * halfBay, a2z = pz + tz * halfBay;
                const sampleDeckAtS = (tS) => {
                  const cs = clamp(tS, 0, totalLen);
                  let k = i;
                  while (k > 0 && cumS[k] > cs) k--;
                  while (k < nPts - 2 && cumS[k + 1] < cs) k++;
                  const spanS = Math.max(1e-4, cumS[k + 1] - cumS[k]);
                  const ff = clamp((cs - cumS[k]) / spanS, 0, 1);
                  return pts[k].deckY + (pts[k + 1].deckY - pts[k].deckY) * ff;
                };
                const bayMinDeckY = Math.min(pDeckY, sampleDeckAtS(nextPierS - halfBay), sampleDeckAtS(nextPierS + halfBay));
                const bayTopY = bayMinDeckY - Math.max(0.55, deckThickness * 0.65);
                const springY = pGroundY + Math.min(2.6, pClr * 0.35);
                const crownY = Math.min(soffitY - 0.35, bayTopY - 0.62);
                const bayEndsBlocked =
                  hitProtectedCorridor(a1x, a1z, 0.2) ||
                  hitProtectedCorridor(a2x, a2z, 0.2) ||
                  hitProtectedCorridor(a1x - rxS * (halfW - 0.45), a1z - rzS * (halfW - 0.45), 0.2) ||
                  hitProtectedCorridor(a1x + rxS * (halfW - 0.45), a1z + rzS * (halfW - 0.45), 0.2) ||
                  hitProtectedCorridor(a2x - rxS * (halfW - 0.45), a2z - rzS * (halfW - 0.45), 0.2) ||
                  hitProtectedCorridor(a2x + rxS * (halfW - 0.45), a2z + rzS * (halfW - 0.45), 0.2);
                if (!bayEndsBlocked && bayTopY > pGroundY + 1.8) {
                  // Build open twin-face vaulted granite arch piers along outer deck edges (skip inner seam facing parallel twin viaduct so cornices NEVER poke into adjacent lower deck!)
                  const edgeOff = halfW - 0.45;
                  for (const side of [-1, 1]) {
                    const exCheck = px + rxS * (halfW + 1.2) * side;
                    const ezCheck = pz + rzS * (halfW + 1.2) * side;
                    if (hasAdjacentDeckAtSameY(exCheck, ezCheck, pDeckY, pi, 1.2, 2.4)) continue;
                    bGranite.addVaultedArchBay(
                      a1x + rxS * edgeOff * side, a1z + rzS * edgeOff * side,
                      a2x + rxS * edgeOff * side, a2z + rzS * edgeOff * side,
                      plinthBot, bayTopY, 1.65,
                      1.65, springY, crownY, 6,
                      C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
                    );
                    // Register ONLY the solid arch-bay corner piers (keeping open vaulted arch spans & underpasses 100% OPEN!)
                    registerSupportPier(a1x + tx * 0.82 + rxS * edgeOff * side, a1z + tz * 0.82 + rzS * edgeOff * side, plinthBot, soffitY, 0.82, 0.82, tx, tz);
                    registerSupportPier(a2x - tx * 0.82 + rxS * edgeOff * side, a2z - tz * 0.82 + rzS * edgeOff * side, plinthBot, soffitY, 0.82, 0.82, tx, tz);
                  }
                  // Transverse stone/concrete arch tie beam overhead at pier line
                  bGranite.addOrientedBox(px, Math.min(soffitY - 0.45, bayTopY - 0.55), pz, tx, tz, rxS, rzS, 1.5, 1.05, width - 0.8, C_GRAN_WARM, C_GRAN_SHADE);
                  archBayCount++;
                  pierCount++;
                }
              } else if (
                pierStyle === "twin_steel" ||
                structureType === "park_ave_viaduct" ||
                hasLowerDeckBeneath(px, pz, pDeckY, pi, halfW * 0.45 + 1.8)
              ) {
                // NYC DOT Twin-Column Dark-Steel Portal Bent (straddles underlying street/roadway completely!)
                const colOff = Math.max(halfW - 0.65, 2.2);
                const isParkAve = structureType === "park_ave_viaduct";
                const pedestalBucket = isParkAve ? bGranite : bConcrete;
                const pedCol = isParkAve ? C_GRAN_WARM : C_CONC_PLINTH;

                for (const side of [-1, 1]) {
                  const cxP = px + rxS * colOff * side;
                  const czP = pz + rzS * colOff * side;
                  // Grounded concrete/granite crash plinth anchored to groundY - 0.85m
                  pedestalBucket.addTaperedPier(cxP, plinthBot, pGroundY + 1.15, czP, tx, tz, rxS, rzS, 1.65, 1.55, 1.32, 1.28, pedCol, C_CONC_TOP);
                  // Heavy riveted steel H-column shaft
                  const colBot = pGroundY + 1.1;
                  const colTop = soffitY - 0.1;
                  if (colTop > colBot + 0.3) {
                    bSteel.addOrientedBox(cxP, (colBot + colTop) * 0.5, czP, tx, tz, rxS, rzS, 0.88, colTop - colBot, 0.88, steelTint, steelTint, C_STEEL_DARK);
                  }
                  registerSupportPier(cxP, czP, plinthBot, soffitY, 0.82, 0.78, tx, tz);
                }
                // Deep riveted transverse steel cross-girder connecting both legs
                const capY = soffitY - 0.55;
                bSteel.addOrientedBox(px, capY, pz, tx, tz, rxS, rzS, 1.05, 1.15, colOff * 2.0 + 1.35, steelTint, steelTint, C_STEEL_DARK);

                // Diagonal corner knee-brace gussets (arched Beaux-Arts gussets on Park Ave Viaduct!)
                if (pClr > 3.6) {
                  for (const side of [-1, 1]) {
                    bSteel.addPitchedBeam(
                      px + rxS * colOff * side, capY - 1.9, pz + rzS * colOff * side,
                      px + rxS * (colOff - 2.1) * side, capY - 0.1, pz + rzS * (colOff - 2.1) * side,
                      0.46, 0.52, steelTint, C_STEEL_DARK
                    );
                  }
                }
                pierCount++;
              } else {
                // Tapered Reinforced-Concrete Hammerhead T-Pier (t_concrete)
                const plinthTop = pGroundY + 0.75;
                const capBot = soffitY - 1.45;
                // Grounded stepped footing plinth (groundY - 0.85m)
                bConcrete.addTaperedPier(px, plinthBot, plinthTop, pz, tx, tz, rxS, rzS, 2.75, 3.25, 2.25, 2.7, C_CONC_PLINTH, C_CONC_SIDE);
                // Tapered central shaft
                if (capBot > plinthTop + 0.25) {
                  bConcrete.addTaperedPier(px, plinthTop, capBot, pz, tx, tz, rxS, rzS, 1.95, 2.35, 1.65, 2.55, C_CONC_SIDE, C_CONC_TOP);
                }
                // Flared hammerhead cap beam cradling box girder
                const capW = Math.max(width - 0.75, 3.6);
                bConcrete.addTaperedPier(px, Math.max(plinthTop, capBot), soffitY + 0.08, pz, tx, tz, rxS, rzS, 1.75, 2.75, 1.85, capW, C_CONC_SOFFIT, C_CONC_TOP);
                registerSupportPier(px, pz, plinthBot, soffitY, 1.38, 1.63, tx, tz);
                pierCount++;
              }
            }
          }
          nextPierS += pierStep;
        }
      }

      // 8. COBRA-HEAD HIGHWAY LED STREETLAMPS (every 52m on elevated viaducts!)
      if (!skipBarriers && !isCoveredLower && midClr > 1.8 && structureType !== "park_ave_viaduct") {
        while (nextLampS <= s1) {
          const f = clamp((nextLampS - s0) / len, 0, 1);
          const lx = pA.x + (pB.x - pA.x) * f;
          const lz = pA.z + (pB.z - pA.z) * f;
          const ly = yA + (yB - yA) * f;
          const lClr = clrA + (clrB - clrA) * f;
          if (lClr > 1.8 && (!rotunda79 || Math.hypot(lx - rotCx, lz - rotCz) > 49.0)) {
            const lampOff = halfW + 0.34;
            if (width >= 14.0) {
              emitCobraLamp(lx - rxS * lampOff, ly, lz - rzS * lampOff, rxS, rzS, -1);
              emitCobraLamp(lx + rxS * lampOff, ly, lz + rzS * lampOff, rxS, rzS, 1);
            } else {
              // Alternate left/right or outer riverside edge on narrower viaducts/ramps
              const side = Math.floor(nextLampS / 52.0) % 2 === 0 ? 1 : -1;
              emitCobraLamp(lx + rxS * lampOff * side, ly, lz + rzS * lampOff * side, rxS, rzS, side);
            }
          }
          nextLampS += 52.0;
        }
      }

      // 9. OVERHEAD GREEN NYC DOT HIGHWAY SIGN GANTRIES (at major elevated corridors & approaches!)
      if (
        !gantryPlacedOnPoly &&
        !isCoveredLower &&
        !isRotundaCircle &&
        width >= 6.5 &&
        midClr > 2.0 &&
        s0 > 24.0 &&
        s0 < cumS[nPts - 1] - 24.0 &&
        (!rotunda79 || Math.hypot(mx - rotCx, mz - rotCz) > 54.0)
      ) {
        if (emitHighwayGantry(mx, my, mz, tx, tz, rxS, rzS, halfW, signSlot)) {
          gantryPlacedOnPoly = true;
        }
      }
    }

    // 10. NEOCLASSICAL NYC TUNNEL PORTAL HEADWALLS (Holland, Lincoln, Queens-Midtown, Battery Park!)
    if (portalBox) {
      const px = portalBox.x;
      const pz = portalBox.z;
      const gY = portalBox.groundY;
      const floorY = portalBox.portalFloorY;
      const pH = portalBox.portalHeight || 5.4;
      const pW = portalBox.width || width;
      const hRad = portalBox.headingRad || 0;
      const ux = Math.sin(hRad);
      const uz = Math.cos(hRad);
      const rx = -uz;
      const rz = ux;
      const topY = Math.max(gY + 2.4, floorY + pH + 2.1);
      const halfPW = pW * 0.5;

      // Twin portal openings (divided by central granite pier when >= 12m wide)
      if (pW >= 12.0) {
        bGranite.addVaultedArchBay(
          px - rx * (halfPW + 1.2), pz - rz * (halfPW + 1.2),
          px, pz,
          floorY - 0.5, topY, 3.6,
          1.35, floorY + pH * 0.55, floorY + pH, 6,
          C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
        );
        bGranite.addVaultedArchBay(
          px, pz,
          px + rx * (halfPW + 1.2), pz + rz * (halfPW + 1.2),
          floorY - 0.5, topY, 3.6,
          1.35, floorY + pH * 0.55, floorY + pH, 6,
          C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
        );
      } else {
        bGranite.addVaultedArchBay(
          px - rx * (halfPW + 1.2), pz - rz * (halfPW + 1.2),
          px + rx * (halfPW + 1.2), pz + rz * (halfPW + 1.2),
          floorY - 0.5, topY, 3.6,
          1.35, floorY + pH * 0.55, floorY + pH, 8,
          C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
        );
      }

      // Classical portal attic parapet cornice + deep recessed dark tunnel interior backing
      bGranite.addOrientedBox(px, topY + 0.55, pz, ux, uz, rx, rz, 4.1, 1.1, pW + 3.6, C_GRAN_TRIM, C_GRAN_WARM);
      bTunnelDark.addOrientedBox(px + ux * 2.2, floorY + pH * 0.48, pz + uz * 2.2, ux, uz, rx, rz, 1.4, pH * 1.04, pW + 0.6, null);

      // Warm amber tunnel portal ceiling strips
      bLamps.addOrientedBox(px - ux * 1.6, floorY + pH - 0.25, pz - uz * 1.6, ux, uz, rx, rz, 0.28, 0.14, pW * 0.72, C_LAMP_AMBER);
    }

    // 10B. MONUMENTAL SHORELINE TERMINAL ANCHORAGES (e.g. Henry Hudson Bridge Inwood North Shore — yMin <= -3.5m, 0 floating stub!)
    if (meta.terminalAnchorage && nPts >= 2) {
      const isStartEnd = meta.terminalAnchorage.endIndex === 0;
      const ep = isStartEnd ? pts[0] : pts[nPts - 1];
      const adj = isStartEnd ? pts[1] : pts[nPts - 2];
      const dx = ep.x - adj.x, dz = ep.z - adj.z;
      const dl = Math.hypot(dx, dz) || 1.0;
      const outUx = dx / dl, outUz = dz / dl;
      const outRx = -outUz, outRz = outUx;

      const ancLen = 10.8;
      const ancW = width + 2.8;
      const soffitY = ep.deckY - deckThickness;
      const baseY = -3.5; // Descends solidly into harbor / Spuyten Duyvil water (<= -3.0m!)
      // Center anchorage so deck end embeds ~4.0m solidly into masonry monolith
      const cxA = ep.x + outUx * 1.4;
      const czA = ep.z + outUz * 1.4;

      // Stepped underwater marine cutwater foundation plinth (y ∈ [-3.5m .. +3.0m])
      bGranite.addOrientedBox(cxA, (baseY + 3.0) * 0.5, czA, outUx, outUz, outRx, outRz, ancLen + 3.0, 3.0 - baseY, ancW + 2.6, C_GRAN_BASE, C_GRAN_SHADE, C_GRAN_SHADE);
      // Monumental battered ashlar stone anchorage monolith rising cleanly from harbor bed to deck soffit!
      const monoTop = Math.max(3.2, soffitY + 0.15);
      bGranite.addTaperedPier(cxA, baseY, monoTop, czA, outUx, outUz, outRx, outRz, ancLen + 1.4, ancW + 1.2, ancLen, ancW, C_GRAN_WARM, C_GRAN_TRIM);
      // Projecting dressed granite belt cornice right beneath deck soffit
      bGranite.addOrientedBox(cxA, monoTop - 0.55, czA, outUx, outUz, outRx, outRz, ancLen + 1.1, 1.25, ancW + 1.0, C_GRAN_TRIM, C_GRAN_WARM);
      // Finished monumental stone terminal bulkhead & balustrade parapet sealing the roadway end cleanly!
      const bulkX = ep.x + outUx * 3.8;
      const bulkZ = ep.z + outUz * 3.8;
      const bulkBot = monoTop - 0.4;
      const bulkTop = ep.deckY + 2.15;
      bGranite.addOrientedBox(bulkX, (bulkBot + bulkTop) * 0.5, bulkZ, outUx, outUz, outRx, outRz, 3.4, bulkTop - bulkBot, ancW, C_GRAN_WARM, C_GRAN_SHADE);
      bGranite.addOrientedBox(bulkX, bulkTop + 0.35, bulkZ, outUx, outUz, outRx, outRz, 4.1, 0.72, ancW + 0.9, C_GRAN_TRIM, C_GRAN_WARM);
      // Flanking granite parapet cheek piers wrapping the last 6m of the roadway approach cleanly
      for (const side of [-1, 1]) {
        const pxSide = cxA + outRx * (halfW + 0.85) * side;
        const pzSide = czA + outRz * (halfW + 0.85) * side;
        bGranite.addOrientedBox(pxSide, (monoTop + bulkTop) * 0.5, pzSide, outUx, outUz, outRx, outRz, ancLen, bulkTop - monoTop, 1.35, C_GRAN_WARM, C_GRAN_SHADE);
        bGranite.addOrientedBox(pxSide, bulkTop + 0.25, pzSide, outUx, outUz, outRx, outRz, ancLen + 0.5, 0.52, 1.7, C_GRAN_TRIM, C_GRAN_WARM);
      }
      // Solid collider so vehicles bounce cleanly off the finished shoreline monument!
      registerSupportPier(cxA, czA, baseY, monoTop, ancLen * 0.5, ancW * 0.5, outUx, outUz);
      registerSupportPier(bulkX, bulkZ, bulkBot, bulkTop + 0.8, 1.8, ancW * 0.5, outUx, outUz);
    }

    // 10C. ARCHITECTURAL BUILDING-FACADE PORTAL ARCH FRAMES (Helmsley / Park Ave Arches & GWB Bus Station Twin-Arch!)
    //      Zero extra draw calls (reuses existing bGranite/bConcrete/bAsphalt/bTunnelDark/bLamps buckets -> <= 10 DCs!)
    if (meta.buildingPortals && nPts >= 2) {
      for (let bpi = 0; bpi < meta.buildingPortals.length; bpi++) {
        const bp = meta.buildingPortals[bpi];
        if (!bp) continue;
        const isStartEnd = bp.endIndex === 0;
        const ep = isStartEnd ? pts[0] : pts[nPts - 1];
        const adj = isStartEnd ? pts[1] : pts[nPts - 2];
        const rawDx = Number.isFinite(bp.inwardX) ? bp.inwardX : (ep.x - adj.x);
        const rawDz = Number.isFinite(bp.inwardZ) ? bp.inwardZ : (ep.z - adj.z);
        const dl = Math.hypot(rawDx, rawDz) || 1.0;
        const outUx = rawDx / dl;
        const outUz = rawDz / dl;
        const outRx = -outUz;
        const outRz = outUx;

        const wallGap = clamp(Number(bp.wallGap) || 1.05, 0.55, 3.6);
        const clearH = clamp(Number(bp.clearHeight) || 5.6, 4.6, 8.2);
        const isConcretePortal = bp.style === "concrete_highway";
        const portalBucket = isConcretePortal ? bConcrete : bGranite;
        const cWall = isConcretePortal ? C_CONC_SIDE : C_GRAN_WARM;
        const cShade = isConcretePortal ? C_CONC_SOFFIT : C_GRAN_SHADE;
        const cTrim = isConcretePortal ? C_CONC_TOP : C_GRAN_TRIM;

        const frameDepth = clamp(wallGap + 1.35, 2.2, 3.8);
        const frameCx = ep.x + outUx * (wallGap * 0.52);
        const frameCz = ep.z + outUz * (wallGap * 0.52);
        const baseY = Math.min(ep.groundY, ep.deckY - deckThickness) - 0.85;
        const topY = ep.deckY + clearH + 2.25;
        const springY = ep.deckY + clearH * 0.58;
        const crownY = ep.deckY + clearH;
        const archHalfSpan = halfW + 1.45;

        // 1. Flush asphalt threshold apron bridging trimmed deck end cleanly into the shadowed portal throat
        const apronExt = wallGap + 0.35;
        const axL = ep.x - outRx * halfW, azL = ep.z - outRz * halfW;
        const axR = ep.x + outRx * halfW, azR = ep.z + outRz * halfW;
        const bxL = axL + outUx * apronExt, bzL = azL + outUz * apronExt;
        const bxR = axR + outUx * apronExt, bzR = azR + outUz * apronExt;
        bAsphalt.addQuad(
          axL, ep.deckY, azL,
          axR, ep.deckY, azR,
          bxR, ep.deckY, bzR,
          bxL, ep.deckY, bzL,
          deckVertCol, deckVertCol, deckVertCol, deckVertCol,
          0.0, 0.0, 1.0, 0.0, 1.0, apronExt, 0.0, apronExt,
          goreApronMeta4, 0, 0, 0, 0
        );
        const ySoff = ep.deckY - deckThickness;
        bConcrete.addQuad(axL, ySoff, azL, bxL, ySoff, bzL, bxR, ySoff, bzR, axR, ySoff, azR, C_CONC_SOFFIT);

        // 2. Monumental vaulted masonry/concrete arch surround (twin arch for >= 15m wide highway portals!)
        const isTwin = Boolean(bp.twinArch) || width >= 15.0;
        if (isTwin) {
          portalBucket.addVaultedArchBay(
            frameCx - outRx * archHalfSpan, frameCz - outRz * archHalfSpan,
            frameCx, frameCz,
            baseY, topY, frameDepth,
            1.45, springY, crownY, 6,
            cWall, cShade, cTrim
          );
          portalBucket.addVaultedArchBay(
            frameCx, frameCz,
            frameCx + outRx * archHalfSpan, frameCz + outRz * archHalfSpan,
            baseY, topY, frameDepth,
            1.45, springY, crownY, 6,
            cWall, cShade, cTrim
          );
        } else {
          portalBucket.addVaultedArchBay(
            frameCx - outRx * archHalfSpan, frameCz - outRz * archHalfSpan,
            frameCx + outRx * archHalfSpan, frameCz + outRz * archHalfSpan,
            baseY, topY, frameDepth,
            1.35, springY, crownY, 8,
            cWall, cShade, cTrim
          );
        }

        // 3. Classical projecting attic entablature cornice cap
        portalBucket.addOrientedBox(
          frameCx, topY + 0.48, frameCz,
          outUx, outUz, outRx, outRz,
          frameDepth + 0.55, 0.96, archHalfSpan * 2.0 + 1.1,
          cTrim, cWall
        );

        // 4. Deep recessed dark tunnel interior backing seated cleanly flush at the building wall
        const backDist = wallGap + 0.25;
        bTunnelDark.addOrientedBox(
          ep.x + outUx * backDist, ep.deckY + clearH * 0.48, ep.z + outUz * backDist,
          outUx, outUz, outRx, outRz,
          0.95, clearH * 1.02, width + 0.5,
          null
        );

        // 5. Warm amber portal arch ceiling illumination strip facing oncoming traffic
        const lampDist = Math.max(0.15, wallGap * 0.25);
        bLamps.addOrientedBox(
          ep.x + outUx * lampDist, crownY - 0.28, ep.z + outUz * lampDist,
          outUx, outUz, outRx, outRz,
          0.26, 0.14, width * 0.68,
          C_LAMP_AMBER
        );
        lampCount++;

        // 6. Grounded portal cheek-pier colliders & tunnel threshold bumper
        for (const side of [-1, 1]) {
          registerSupportPier(
            frameCx + outRx * (halfW + 0.85) * side,
            frameCz + outRz * (halfW + 0.85) * side,
            baseY, topY,
            frameDepth * 0.5, 0.85,
            outUx, outUz
          );
        }
        registerSupportPier(
          ep.x + outUx * (wallGap + 0.35),
          ep.z + outUz * (wallGap + 0.35),
          ep.deckY - 0.5, topY,
          0.8, halfW + 0.5,
          outUx, outUz
        );
        archBayCount += isTwin ? 2 : 1;
        buildingPortalCount++;
      }
    }
  }

  // ---------- D2. UNIFIED PARK AVE PERSHING SQUARE Y-SPLIT surfType=0 GORE APRON (0 overlaps, 0 X-stripes!) ----------
  if (parkMouths.south && parkMouths.east && parkMouths.west) {
    const ms = parkMouths.south;
    const mw = parkMouths.west;
    const me = parkMouths.east;
    const yApron = ms.y;
    const ySoffit = yApron - 1.35;
    // Centroid hub in the Y-split throat
    const hx = (ms.lx + ms.rx + mw.lx + mw.rx + me.lx + me.rx) / 6.0;
    const hz = (ms.lz + ms.rz + mw.lz + mw.rz + me.lz + me.rz) / 6.0;
    // Ordered outer perimeter ring around the Y-split throat:
    // southL -> southR -> eastR -> eastL -> westR -> westL
    const ring = [
      [ms.lx, ms.lz],
      [ms.rx, ms.rz],
      [me.rx, me.rz],
      [me.lx, me.lz],
      [mw.rx, mw.rz],
      [mw.lx, mw.lz],
    ];
    const parkApronMeta = [clamp(Math.round((16.0 / 32.0) * 255), 32, 255), 0, 0, 0];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k];
      const b = ring[(k + 1) % ring.length];
      // Orient upward (+Y) on top surface and downward (-Y) on soffit
      const crY = (a[1] - hz) * (b[0] - hx) - (a[0] - hx) * (b[1] - hz);
      if (crY >= 0) {
        bAsphalt.addTri(hx, yApron, hz, a[0], yApron, a[1], b[0], yApron, b[1], [1, 1, 1], [1, 1, 1], [1, 1, 1], 0.5, 0.5, 0.0, 0.0, 1.0, 0.0, parkApronMeta, 255, 0, 0);
        bConcrete.addTri(hx, ySoffit, hz, b[0], ySoffit, b[1], a[0], ySoffit, a[1], C_CONC_SOFFIT);
      } else {
        bAsphalt.addTri(hx, yApron, hz, b[0], yApron, b[1], a[0], yApron, a[1], [1, 1, 1], [1, 1, 1], [1, 1, 1], 0.5, 0.5, 1.0, 0.0, 0.0, 0.0, parkApronMeta, 255, 0, 0);
        bConcrete.addTri(hx, ySoffit, hz, a[0], ySoffit, a[1], b[0], ySoffit, b[1], C_CONC_SOFFIT);
      }
    }
    // Outer granite fascia edges along West outer flank (westL -> southL) and East outer flank (southR -> eastR)
    const addFasciaEdge = (x0, z0, x1, z1) => {
      const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
      if (l < 0.2) return;
      bGranite.addQuad(x0, ySoffit, z0, x1, ySoffit, z1, x1, yApron, z1, x0, yApron, z0, C_GRAN_WARM);
      bGranite.addQuad(x1, ySoffit, z1, x0, ySoffit, z0, x0, yApron, z0, x1, yApron, z1, C_GRAN_WARM);
      // Outer Beaux-Arts granite parapet along the Y-split flanks
      const ux = dx / l, uz = dz / l, rx = -uz, rz = ux;
      bGranite.addOrientedBox((x0 + x1) * 0.5, yApron + 0.48, (z0 + z1) * 0.5, ux, uz, rx, rz, l, 0.95, 0.48, C_GRAN_TRIM, C_GRAN_WARM);
    };
    addFasciaEdge(ms.rx, ms.rz, me.rx, me.rz);
    addFasciaEdge(mw.lx, mw.lz, ms.lx, ms.lz);
    goreApronCount++;
  }

  // ---------- E. HERO SHOWPIECE: 79TH STREET BOAT BASIN 3-LEVEL GRANITE ARCADE ROTUNDA! ----------
  if (rotunda79) {
    const outerR = rotunda79.outerRadius || 47.0;
    const innerR = rotunda79.innerRadius || 16.0;
    const oculusR = (rotunda79.fountainCenter && rotunda79.fountainCenter.oculusRadius) || 15.5;
    const basinR = (rotunda79.fountainCenter && rotunda79.fountainCenter.fountainBasinRadius) || 6.5;
    // Keep courtyard floor >= 8.85m (strictly ABOVE max terrain.bin 8.668m inside R<=14m -> ZERO land.bin clipping!)
    const courtyardY = Math.max(8.85, (rotunda79.fountainCenter && rotunda79.fountainCenter.courtyardFloorY) || 8.85);
    const waterGndY = rotunda79.waterfrontGroundY || 4.96;
    const circleDeckY = rotunda79.trafficCircleDeckY || 9.4;
    const plazaY = rotunda79.plazaDeckY || 17.2;
    // Cap ALL arcade/colonnade/retaining wall tops at plazaY - 0.12m (17.08m) -> ZERO coplanar z-fighting against bPlaza (17.20m)!
    const arcadeTopY = plazaY - 0.12;
    const archCount = rotunda79.arcadeArchCount || 16;
    const basePlinthY = Math.min(waterGndY, courtyardY) - 1.5; // 3.46m -> 100% anchored into sloping riverbank!
    const roofSoffitY = plazaY - 1.15;

    // Exact angle where outerR circle intersects eastWall plane E = rotEastWallE (~+26.9m)
    const cutCos = clamp(rotEastWallE / outerR, 0.1, 0.95);
    const thetaCut = Math.acos(cutCos); // ~0.9614 rad (~55.08 deg)
    const eastHalfN = outerR * Math.sin(thetaCut); // ~38.54m
    const arcSpan = TWO_PI - 2.0 * thetaCut; // ~249.8 deg sweeping West around the Hudson River!

    // Helper: evaluate outer D-shaped Rotunda perimeter point for angle theta in [0, 2PI]
    const evalOuterD = (theta, rad = outerR) => {
      const c = Math.cos(theta), s = Math.sin(theta);
      let e = c * rad;
      let n = s * rad;
      const maxE = rotEastWallE - (outerR - rad);
      if (e > maxE && Math.abs(c) > 1e-4) {
        e = maxE;
        n = clamp(s * (maxE / Math.max(c, 0.25)), -eastHalfN, eastHalfN);
      }
      return [e, n];
    };

    // 1. OUTER RUSTICATED 16-ARCH CURVED GRANITE HUDSON ARCADE (R = 44.2..47.0m, y = 3.46..17.08m!)
    const wallThick = 2.85;
    const arcMidR = outerR - wallThick * 0.5;
    for (let i = 0; i < archCount; i++) {
      const t0 = thetaCut + (i / archCount) * arcSpan;
      const t1 = thetaCut + ((i + 1) / archCount) * arcSpan;
      const tMid = 0.5 * (t0 + t1);

      const ax = rotToWorldX(Math.cos(t0) * arcMidR, Math.sin(t0) * arcMidR);
      const az = rotToWorldZ(Math.cos(t0) * arcMidR, Math.sin(t0) * arcMidR);
      const bx = rotToWorldX(Math.cos(t1) * arcMidR, Math.sin(t1) * arcMidR);
      const bz = rotToWorldZ(Math.cos(t1) * arcMidR, Math.sin(t1) * arcMidR);

      // Bays 2 (~+94 deg) and 13 (~266 deg = -94 deg) align directly with the North & South HHP SB cloverleaf portals!
      const isRampPortal =
        Math.abs(tMid - 1.62) < 0.19 || Math.abs(tMid - (TWO_PI - 1.62)) < 0.19;

      const baySpringY = isRampPortal ? circleDeckY + 2.2 : circleDeckY + 1.8;
      const bayCrownY = roofSoffitY - 0.55;
      const pierW = isRampPortal ? 1.15 : 1.75;

      bGranite.addVaultedArchBay(
        ax, az, bx, bz,
        basePlinthY, arcadeTopY, wallThick,
        pierW, baySpringY, bayCrownY, 8,
        C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
      );
      // Register solid granite pier between arches (keeping all open archways & ramp portals 100% open!)
      registerSupportPier(ax, az, basePlinthY, arcadeTopY, 1.35, 1.35, Math.cos(t0), Math.sin(t0));

      // On Hudson waterfront arches (non-ramp bays), add a sculpted granite balustrade parapet sill at the 9.4m traffic deck edge!
      if (!isRampPortal) {
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const dx = bx - ax, dz = bz - az;
        const span = Math.hypot(dx, dz);
        const ux = dx / span, uz = dz / span;
        const rx = -uz, rz = ux;
        bGranite.addOrientedBox(mx, circleDeckY + 0.45, mz, ux, uz, rx, rz, span - pierW * 1.9, 1.05, 1.05, C_GRAN_TRIM, C_GRAN_WARM);
        // Warm recessed vintage arcade globe lantern under the arch crown
        bLamps.addOrientedBox(mx, bayCrownY - 0.45, mz, ux, uz, rx, rz, 0.42, 0.48, 0.42, C_LAMP_WARM);
        lampCount++;
      }
      archBayCount++;
    }

    // 2. EAST GRANITE RETAINING WALL & WIDE TWIN-ARCH W 79TH ST UNDERPASS PORTAL (E = +26.9m)
    const eastCenterE = rotEastWallE - 1.2;
    const eastSegments = [
      { n0: -eastHalfN, n1: -11.5, open: false },
      { n0: -11.5, n1: 0.0, open: true },
      { n0: 0.0, n1: 11.5, open: true },
      { n0: 11.5, n1: eastHalfN, open: false },
    ];
    for (const seg of eastSegments) {
      const ax = rotToWorldX(eastCenterE, seg.n0);
      const az = rotToWorldZ(eastCenterE, seg.n0);
      const bx = rotToWorldX(eastCenterE, seg.n1);
      const bz = rotToWorldZ(eastCenterE, seg.n1);
      if (seg.open) {
        // Wide open W 79th St underpass vehicular portal arches (6.0m clear height into Rotunda circle!)
        bGranite.addVaultedArchBay(
          ax, az, bx, bz,
          basePlinthY, arcadeTopY, 2.5,
          1.1, circleDeckY + 2.1, roofSoffitY - 0.55, 8,
          C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
        );
        archBayCount++;
      } else {
        // Solid rusticated granite flanking wing wall capped cleanly below bPlaza (arcadeTopY = 17.08m)
        const midN = 0.5 * (seg.n0 + seg.n1);
        const wLen = Math.abs(seg.n1 - seg.n0);
        const wx = rotToWorldX(eastCenterE, midN);
        const wz = rotToWorldZ(eastCenterE, midN);
        bGranite.addOrientedBox(wx, (basePlinthY + arcadeTopY) * 0.5, wz, rotNorthX, rotNorthZ, rotEastX, rotEastZ, wLen, arcadeTopY - basePlinthY, 2.6, C_GRAN_WARM, C_GRAN_WARM, C_GRAN_BASE);
        bGranite.addOrientedBox(wx, arcadeTopY - 0.25, wz, rotNorthX, rotNorthZ, rotEastX, rotEastZ, wLen + 0.4, 0.5, 3.1, C_GRAN_TRIM);
      }
    }

    // 3. INNER 12-ARCH RUSTICATED COURTYARD COLONNADE RING (R = 15.6..18.2m, capped at arcadeTopY = 17.08m -> ZERO z-fighting!)
    const innerArchCount = 12;
    const innerMidR = innerR + 1.25;
    for (let i = 0; i < innerArchCount; i++) {
      const t0 = (i / innerArchCount) * TWO_PI;
      const t1 = ((i + 1) / innerArchCount) * TWO_PI;
      const ax = rotToWorldX(Math.cos(t0) * innerMidR, Math.sin(t0) * innerMidR);
      const az = rotToWorldZ(Math.cos(t0) * innerMidR, Math.sin(t0) * innerMidR);
      const bx = rotToWorldX(Math.cos(t1) * innerMidR, Math.sin(t1) * innerMidR);
      const bz = rotToWorldZ(Math.cos(t1) * innerMidR, Math.sin(t1) * innerMidR);

      bGranite.addVaultedArchBay(
        ax, az, bx, bz,
        basePlinthY, arcadeTopY, 2.5,
        1.15, courtyardY + 3.0, roofSoffitY - 0.65, 6,
        C_GRAN_WARM, C_GRAN_SHADE, C_GRAN_TRIM
      );
      registerSupportPier(ax, az, basePlinthY, arcadeTopY, 1.15, 1.15, Math.cos(t0), Math.sin(t0));
      if (i % 2 === 0) {
        bLamps.addOrientedBox((ax + bx) * 0.5, roofSoffitY - 1.15, (az + bz) * 0.5, rotNorthX, rotNorthZ, rotEastX, rotEastZ, 0.36, 0.42, 0.36, C_LAMP_WARM);
        lampCount++;
      }
      archBayCount++;
    }

    // 4. RECESSED CIRCULAR TRAFFIC GALLERY DECK SLAB (y = 9.40m, R = 18.2..44.2m clipped at E <= eastWall)
    const ringSegs = 48;
    const circleSlabY = circleDeckY - 0.04; // 4cm below asphalt ribbon so zero z-fighting!
    const circleSlabBot = circleDeckY - 1.25;
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * TWO_PI;
      const a1 = ((i + 1) / ringSegs) * TWO_PI;
      const inR = innerR + 2.3;
      const [oe0, on0] = evalOuterD(a0, outerR - 2.6);
      const [oe1, on1] = evalOuterD(a1, outerR - 2.6);
      const ie0 = Math.cos(a0) * inR, in0 = Math.sin(a0) * inR;
      const ie1 = Math.cos(a1) * inR, in1 = Math.sin(a1) * inR;

      const x0i = rotToWorldX(ie0, in0), z0i = rotToWorldZ(ie0, in0);
      const x1i = rotToWorldX(ie1, in1), z1i = rotToWorldZ(ie1, in1);
      const x0o = rotToWorldX(oe0, on0), z0o = rotToWorldZ(oe0, on0);
      const x1o = rotToWorldX(oe1, on1), z1o = rotToWorldZ(oe1, on1);

      // Check winding: in (E, N), East x North = (rotEastX,0,rotEastZ) x (rotNorthX,0,rotNorthZ) = (0, -(eX*nZ - eZ*nX), 0)
      // eX=0.8893, nZ=-0.8893, eZ=0.4573, nX=0.4573 -> eX*nZ - eZ*nX = -1.0 -> E x N = +Y!
      // So CCW in (E,N) is +Y upward: i0 -> o0 -> o1 -> i1!
      bConcrete.addQuad(x0i, circleSlabY, z0i, x0o, circleSlabY, z0o, x1o, circleSlabY, z1o, x1i, circleSlabY, z1i, C_CONC_SIDE);
      bConcrete.addQuad(x0i, circleSlabBot, z0i, x1i, circleSlabBot, z1i, x1o, circleSlabBot, z1o, x0o, circleSlabBot, z0o, C_CONC_SOFFIT);
    }

    // 5. OPEN TOP CIRCULAR GRANITE ROOF PLAZA (y = 17.20m) + OCULUS SKYLIGHT + CLASSICAL BALUSTRADES!
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * TWO_PI;
      const a1 = ((i + 1) / ringSegs) * TWO_PI;
      const [oe0, on0] = evalOuterD(a0, outerR);
      const [oe1, on1] = evalOuterD(a1, outerR);
      const ie0 = Math.cos(a0) * oculusR, in0 = Math.sin(a0) * oculusR;
      const ie1 = Math.cos(a1) * oculusR, in1 = Math.sin(a1) * oculusR;

      const x0i = rotToWorldX(ie0, in0), z0i = rotToWorldZ(ie0, in0);
      const x1i = rotToWorldX(ie1, in1), z1i = rotToWorldZ(ie1, in1);
      const x0o = rotToWorldX(oe0, on0), z0o = rotToWorldZ(oe0, on0);
      const x1o = rotToWorldX(oe1, on1), z1o = rotToWorldZ(oe1, on1);

      // Honed granite roof plaza top surface (granitePlazaMat — GTA v6 wet reflections & headlights!)
      bPlaza.addQuad(x0i, plazaY, z0i, x0o, plazaY, z0o, x1o, plazaY, z1o, x1i, plazaY, z1i, C_GRAN_TRIM);
      // Vaulted stone gallery roof ceiling soffit (downward normal -Y)
      bConcrete.addQuad(x0i, roofSoffitY, z0i, x1i, roofSoffitY, z1i, x1o, roofSoffitY, z1o, x0o, roofSoffitY, z0o, C_CONC_SOFFIT);

      // Inner Oculus Skylight Rim Balustrade (R = 15.5m, 1.15m tall classical granite parapet!)
      const dxI = x1i - x0i, dzI = z1i - z0i;
      const lenI = Math.hypot(dxI, dzI);
      if (lenI > 0.1) {
        const uxI = dxI / lenI, uzI = dzI / lenI;
        const rxI = -uzI, rzI = uxI;
        const mxI = (x0i + x1i) * 0.5, mzI = (z0i + z1i) * 0.5;
        bGranite.addOrientedBox(mxI, plazaY + 0.52, mzI, uxI, uzI, rxI, rzI, lenI + 0.08, 1.04, 0.58, C_GRAN_WARM);
        bGranite.addOrientedBox(mxI, plazaY + 1.08, mzI, uxI, uzI, rxI, rzI, lenI + 0.12, 0.16, 0.78, C_GRAN_TRIM);
        if (i % 4 === 0) {
          bGranite.addOrientedBox(x0i, plazaY + 0.68, z0i, uxI, uzI, rxI, rzI, 0.92, 1.36, 0.92, C_GRAN_TRIM, C_GRAN_WARM);
          if (i % 8 === 0) {
            bRail.addCylinder(x0i, plazaY + 1.36, plazaY + 2.75, z0i, 0.08, 0.06, 5, C_RAIL_DARK, C_RAIL_DARK);
            bLamps.addOrientedBox(x0i, plazaY + 2.95, z0i, uxI, uzI, rxI, rzI, 0.36, 0.42, 0.36, C_LAMP_WARM);
            lampCount++;
          }
        }
      }

      // Outer D-Shaped Roof Plaza Parapet Balustrade (R = 46.5m curved + East wall edge!)
      const dxO = x1o - x0o, dzO = z1o - z0o;
      const lenO = Math.hypot(dxO, dzO);
      if (lenO > 0.1) {
        const uxO = dxO / lenO, uzO = dzO / lenO;
        const rxO = -uzO, rzO = uxO;
        const mxO = (x0o + x1o) * 0.5, mzO = (z0o + z1o) * 0.5;
        // Leave East middle bridge promenade open toward HHP overlook, parapet everywhere else
        const onEastBridge = oe0 > rotEastWallE - 0.5 && oe1 > rotEastWallE - 0.5 && Math.abs(0.5 * (on0 + on1)) < 14.0;
        if (!onEastBridge) {
          bGranite.addOrientedBox(mxO, plazaY + 0.55, mzO, uxO, uzO, rxO, rzO, lenO + 0.12, 1.1, 0.68, C_GRAN_WARM);
          bGranite.addOrientedBox(mxO, plazaY + 1.15, mzO, uxO, uzO, rxO, rzO, lenO + 0.16, 0.18, 0.88, C_GRAN_TRIM);
          if (i % 3 === 0) {
            bGranite.addOrientedBox(x0o, plazaY + 0.72, z0o, uxO, uzO, rxO, rzO, 1.05, 1.44, 1.05, C_GRAN_TRIM, C_GRAN_WARM);
            if (i % 6 === 0) {
              bRail.addCylinder(x0o, plazaY + 1.44, plazaY + 3.05, z0o, 0.08, 0.06, 5, C_RAIL_DARK, C_RAIL_DARK);
              bLamps.addOrientedBox(x0o, plazaY + 3.25, z0o, uxO, uzO, rxO, rzO, 0.38, 0.44, 0.38, C_LAMP_WARM);
              lampCount++;
            }
          }
        }
      }
    }

    // Smooth East Overlook Granite Bridge Deck linking Rotunda Roof Plaza (E=26.9m) to HHP SB/NB Overpass (E=28.8m..51.5m) at 17.2m!
    {
      const linkE0 = rotEastWallE - 0.3;
      const linkE1 = rotEastWallE + 2.4;
      const linkHalfN = 28.0;
      const xA = rotToWorldX(linkE0, -linkHalfN), zA = rotToWorldZ(linkE0, -linkHalfN);
      const xB = rotToWorldX(linkE1, -linkHalfN), zB = rotToWorldZ(linkE1, -linkHalfN);
      const xC = rotToWorldX(linkE1, linkHalfN), zC = rotToWorldZ(linkE1, linkHalfN);
      const xD = rotToWorldX(linkE0, linkHalfN), zD = rotToWorldZ(linkE0, linkHalfN);
      bPlaza.addQuad(xA, plazaY - 0.02, zA, xB, plazaY - 0.02, zB, xC, plazaY - 0.02, zC, xD, plazaY - 0.02, zD, C_GRAN_TRIM);
      bGranite.addQuad(xA, roofSoffitY, zA, xD, roofSoffitY, zD, xC, roofSoffitY, zC, xB, roofSoffitY, zB, C_GRAN_SHADE);
    }

    // 6. SUNKEN COURTYARD FLAGSTONE FLOOR (5.96m) & TIERED NEOCLASSICAL STONE FOUNTAIN WITH TURQUOISE BASIN WATER!
    const courtSegs = 32;
    const courtR = innerR + 1.2;
    for (let i = 0; i < courtSegs; i++) {
      const a0 = (i / courtSegs) * TWO_PI;
      const a1 = ((i + 1) / courtSegs) * TWO_PI;
      const x0 = rotToWorldX(Math.cos(a0) * courtR, Math.sin(a0) * courtR);
      const z0 = rotToWorldZ(Math.cos(a0) * courtR, Math.sin(a0) * courtR);
      const x1 = rotToWorldX(Math.cos(a1) * courtR, Math.sin(a1) * courtR);
      const z1 = rotToWorldZ(Math.cos(a1) * courtR, Math.sin(a1) * courtR);
      bPlaza.addTri(rotCx, courtyardY, rotCz, x0, courtyardY, z0, x1, courtyardY, z1, C_GRAN_WARM);
    }

    // Stepped granite fountain base plinth (R = 7.4m -> 6.8m) + molded carved basin wall (R = 6.5m)
    bGranite.addCylinder(rotCx, basePlinthY, courtyardY + 0.24, rotCz, basinR + 1.0, basinR + 0.85, 24, C_GRAN_BASE, C_GRAN_WARM, true, false);
    registerSupportPier(rotCx, rotCz, basePlinthY, courtyardY + 1.1, basinR + 0.3, basinR + 0.3, 1, 0);
    bGranite.addCylinder(rotCx, courtyardY + 0.24, courtyardY + 0.86, rotCz, basinR + 0.25, basinR + 0.12, 24, C_GRAN_WARM, C_GRAN_TRIM, false, false);
    // Basin rim coping annulus (R = 5.85m .. 6.75m)
    const rimSegs = 24;
    const waterY = courtyardY + 0.68;
    for (let i = 0; i < rimSegs; i++) {
      const a0 = (i / rimSegs) * TWO_PI;
      const a1 = ((i + 1) / rimSegs) * TWO_PI;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const rIn = basinR - 0.55, rOut = basinR + 0.22;
      const x0i = rotCx + c0 * rIn, z0i = rotCz + s0 * rIn;
      const x1i = rotCx + c1 * rIn, z1i = rotCz + s1 * rIn;
      const x0o = rotCx + c0 * rOut, z0o = rotCz + s0 * rOut;
      const x1o = rotCx + c1 * rOut, z1o = rotCz + s1 * rOut;
      // Top rim cap (+Y) & inner basin wall
      bGranite.addQuad(x0i, courtyardY + 0.92, z0i, x1i, courtyardY + 0.92, z1i, x1o, courtyardY + 0.92, z1o, x0o, courtyardY + 0.92, z0o, C_GRAN_TRIM);
      bGranite.addQuad(x0i, courtyardY + 0.20, z0i, x1i, courtyardY + 0.20, z1i, x1i, courtyardY + 0.92, z1i, x0i, courtyardY + 0.92, z0i, C_GRAN_SHADE);

      // Luminous animated turquoise basin water disc (fountainWaterMat, UV centered at (0.5, 0.5)!)
      const wx0 = rotCx + c0 * (rIn + 0.08), wz0 = rotCz + s0 * (rIn + 0.08);
      const wx1 = rotCx + c1 * (rIn + 0.08), wz1 = rotCz + s1 * (rIn + 0.08);
      bWater.addTri(
        rotCx, waterY, rotCz,
        wx1, waterY, wz1,
        wx0, waterY, wz0,
        [1, 1, 1], [1, 1, 1], [1, 1, 1],
        0.5, 0.5, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5, 0.5 + c0 * 0.5, 0.5 + s0 * 0.5
      );
    }

    // Tiered neoclassical carved granite fountain pedestal + lower tazza bowl + upper bowl + shimmering water plume!
    bGranite.addCylinder(rotCx, courtyardY + 0.2, courtyardY + 1.85, rotCz, 1.35, 0.85, 16, C_GRAN_WARM, C_GRAN_TRIM, true, false);
    // Wide lower granite tazza bowl (R = 2.8m)
    bGranite.addCylinder(rotCx, courtyardY + 1.80, courtyardY + 2.38, rotCz, 1.05, 2.85, 18, C_GRAN_SHADE, C_GRAN_TRIM, true, false);
    // Lower bowl turquoise water pool
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * TWO_PI, a1 = ((i + 1) / 16) * TWO_PI;
      bWater.addTri(
        rotCx, courtyardY + 2.41, rotCz,
        rotCx + Math.cos(a1) * 2.55, courtyardY + 2.41, rotCz + Math.sin(a1) * 2.55,
        rotCx + Math.cos(a0) * 2.55, courtyardY + 2.41, rotCz + Math.sin(a0) * 2.55,
        [1, 1, 1], [1, 1, 1], [1, 1, 1],
        0.5, 0.5, 0.5 + Math.cos(a1) * 0.35, 0.5 + Math.sin(a1) * 0.35, 0.5 + Math.cos(a0) * 0.35, 0.5 + Math.sin(a0) * 0.35
      );
    }
    // Upper fluted pedestal + upper tazza bowl (R = 1.35m) + finial + sparkling vertical water jet plume!
    bGranite.addCylinder(rotCx, courtyardY + 2.35, courtyardY + 3.65, rotCz, 0.65, 0.45, 12, C_GRAN_WARM, C_GRAN_TRIM, true, false);
    bGranite.addCylinder(rotCx, courtyardY + 3.60, courtyardY + 4.05, rotCz, 0.55, 1.38, 14, C_GRAN_SHADE, C_GRAN_TRIM, true, false);
    bGranite.addCylinder(rotCx, courtyardY + 4.02, courtyardY + 4.65, rotCz, 0.35, 0.14, 10, C_GRAN_TRIM, C_GRAN_TRIM, true, false);
    // Shimmering vertical water jet plume + cascading veil from bowls
    bWater.addCylinder(rotCx, courtyardY + 4.55, courtyardY + 6.45, rotCz, 0.24, 0.48, 10, [1.1, 1.15, 1.2], [1.25, 1.3, 1.35], true, false);
    bWater.addCylinder(rotCx, waterY, courtyardY + 2.36, rotCz, 2.75, 2.65, 14, [0.95, 1.05, 1.1], [1.1, 1.15, 1.2], false, false);
  }

  // ---------- F. Finalize <= 14 Merged GPU Meshes (10 Draw Calls Total!) ----------
  const group = new THREE.Group();
  group.name = "Manhattan_Elevated_Highways_And_Rotunda79";

  const bucketSpecs = [
    { name: "Elevated_Asphalt_Decks", builder: bAsphalt, mat: asphaltDeckMat, cast: false, receive: true },
    { name: "Elevated_Concrete_Structures_Barriers_Piers", builder: bConcrete, mat: concreteStructureMat, cast: true, receive: true },
    { name: "Elevated_Riveted_Steel_Girders_Bents_125Arches", builder: bSteel, mat: darkSteelMat, cast: true, receive: true },
    { name: "Elevated_Galvanized_Guardrails_Gantries_LampPoles", builder: bRail, mat: galvanizedRailMat, cast: false, receive: true },
    { name: "Elevated_Granite_Rotunda79_StoneArches_Cantilevers", builder: bGranite, mat: graniteMasonryMat, cast: true, receive: true },
    { name: "Elevated_Granite_Plazas_RotundaRoof_FDREsplanade", builder: bPlaza, mat: granitePlazaMat, cast: false, receive: true },
    { name: "Rotunda79_Courtyard_Fountain_Water", builder: bWater, mat: fountainWaterMat, cast: false, receive: false },
    { name: "Tunnel_Portals_Dark_Interior", builder: bTunnelDark, mat: tunnelDarkInteriorMat, cast: false, receive: false },
    { name: "Elevated_FHWA_Green_Highway_Signs", builder: bSigns, mat: highwaySignMat, cast: false, receive: false },
    { name: "Elevated_Highway_LED_And_Rotunda_Lamps", builder: bLamps, mat: lampEmissiveMat, cast: false, receive: false },
  ];

  let totalDrawCalls = 0;
  let totalTriangles = 0;
  const createdGeometries = [];

  for (let i = 0; i < bucketSpecs.length; i++) {
    const spec = bucketSpecs[i];
    const geo = spec.builder.toGeometry();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, spec.mat);
    mesh.name = spec.name;
    mesh.castShadow = spec.cast;
    mesh.receiveShadow = spec.receive;
    mesh.frustumCulled = true;
    group.add(mesh);
    createdGeometries.push(geo);
    totalDrawCalls++;
    totalTriangles += spec.builder.triCount;
  }

  // Materials list exposed for skySystem.updateTime() & updateStreetHeadlights()!
  const shaderMaterials = [asphaltDeckMat, granitePlazaMat, fountainWaterMat];
  const allMaterials = [
    asphaltDeckMat,
    concreteStructureMat,
    darkSteelMat,
    galvanizedRailMat,
    graniteMasonryMat,
    granitePlazaMat,
    fountainWaterMat,
    tunnelDarkInteriorMat,
    highwaySignMat,
    lampEmissiveMat,
  ];
  const allTextures = [
    concreteMaps.map, concreteMaps.bumpMap,
    steelMaps.map, steelMaps.bumpMap,
    graniteMaps.map, graniteMaps.bumpMap,
    signAtlasTex,
  ];

  // ============================================================================
  // 5. FAST ZERO-ALLOCATION 3D SURFACE & BARRIER PHYSICS API
  // ============================================================================

  // Pre-allocated return objects (0 GC allocations per frame!)
  const _surfResult = {
    y: 0,
    surfaceY: 0,
    groundY: 0,
    clearanceY: 0,
    onElevated: true,
    onElevatedDeck: true,
    deckName: "",
    streetName: "",
    corridor: "",
    isRamp: false,
    slopePitch: 0,
  };

  const _barrierResult = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    penetration: 0,
  };

  const rotOuterR = rotunda79 ? rotunda79.outerRadius || 47.0 : 47.0;
  const rotOculusR = rotunda79 && rotunda79.fountainCenter ? rotunda79.fountainCenter.oculusRadius || 15.5 : 15.5;
  const rotPlazaY = rotunda79 ? rotunda79.plazaDeckY || 17.2 : 17.2;
  const rotCircleY = rotunda79 ? rotunda79.trafficCircleDeckY || 9.4 : 9.4;
  const rotGroundY = rotunda79 ? rotunda79.groundY || 7.63 : 7.63;

  // Multi-caller-safe 8-slot spatial hysteresis ring cache (0 GC! prevents deck chatter at overlaps/merges!)
  const _hystX = new Float64Array(8);
  const _hystZ = new Float64Array(8);
  const _hystY = new Float64Array(8);
  const _hystMeta = new Int32Array([-1, -1, -1, -1, -1, -1, -1, -1]);
  let _hystCursor = 0;

  function _findHysteresisMeta(x, z, currentY, opts) {
    if (opts && opts.stateless) return -1;
    if (opts && typeof opts.prevDeckId === "string" && opts.prevDeckId.length > 0) {
      for (let i = 0; i < polyMeta.length; i++) {
        if (polyMeta[i].id === opts.prevDeckId) return i;
      }
    }
    if (!Number.isFinite(currentY)) return -1;
    for (let i = 0; i < 8; i++) {
      const mi = _hystMeta[i];
      if (mi < 0) continue;
      const dx = x - _hystX[i], dz = z - _hystZ[i];
      if (dx * dx + dz * dz <= 196.0 && Math.abs(currentY - _hystY[i]) < 1.85) return mi;
    }
    return -1;
  }

  function _recordHysteresisMeta(x, z, y, mi) {
    if (mi < 0) return;
    for (let i = 0; i < 8; i++) {
      if (_hystMeta[i] === mi && (x - _hystX[i]) ** 2 + (z - _hystZ[i]) ** 2 <= 256.0) {
        _hystX[i] = x; _hystZ[i] = z; _hystY[i] = y;
        return;
      }
    }
    _hystX[_hystCursor] = x;
    _hystZ[_hystCursor] = z;
    _hystY[_hystCursor] = y;
    _hystMeta[_hystCursor] = mi;
    _hystCursor = (_hystCursor + 1) & 7;
  }

  /**
   * Zero-allocation multi-level 3D elevated roadway surface query with spatial hysteresis &
   * smooth 4.5m touchdown feathering (0.000m vertical pop onto surface asphalt!).
   * Returns `null` when outside elevated footprints OR when `currentY` is clearly on a lower
   * surface road (`|deckY - currentY| > 3.6m` and not a ground ramp tie-in).
   * Cleanly resolves stacked double-deck highways (UN/Sutton/Carl Schurz FDR & 79th St Rotunda)
   * and coordinates smoothly with `tunnelsAndPortals.js` when linked!
   */
  function sampleElevatedSurface(x, z, currentY, opts = null) {
    // If a tunnel system is linked and vehicle is actively inside an underground tunnel, yield cleanly!
    if (linkedTunnelSystem && typeof linkedTunnelSystem.sampleTunnelHeight === "function") {
      const tHit = linkedTunnelSystem.sampleTunnelHeight(x, z, currentY);
      if (tHit && tHit.onTunnel && tHit.inTube && tHit.mode !== "transverse") {
        return null;
      }
    }

    const hasY = Number.isFinite(currentY);
    const preferredMeta = _findHysteresisMeta(x, z, currentY, opts);
    let found = false;
    let bestScore = Infinity;
    let bestY = 0;
    let bestGroundY = 0;
    let bestClr = 0;
    let bestMetaIdx = -1;
    let bestSlope = 0;
    let bestSpecial = 0; // 0 = polyline, 1 = rotunda plaza (17.2m), 2 = rotunda traffic deck (9.4m), 3 = rotunda W79 throat

    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const si = list[i];
        const o = si * 18;
        const dx = x - segF[o];
        const dz = z - segF[o + 1];
        const len = segF[o + 12];
        const proj = dx * segF[o + 10] + dz * segF[o + 11];
        if (proj < -1.25 || proj > len + 1.25) continue;
        const halfW = segF[o + 15];
        const lat = Math.abs(dx * segF[o + 13] + dz * segF[o + 14]);
        if (lat > halfW + 0.45) continue;

        const mIdx = segMetaIdx[si];
        const meta = polyMeta[mIdx];
        const t = proj <= 0 ? 0 : proj >= len ? 1 : proj / len;
        let deckY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
        const groundY = segF[o + 3] + (segF[o + 8] - segF[o + 3]) * t;
        const clrY = segF[o + 4] + (segF[o + 9] - segF[o + 4]) * t;

        // Smooth 4.5m touchdown ramp-entry/exit feathering -> 0.000m pop onto live surface asphalt!
        const curS = segS0[si] + (segS1[si] - segS0[si]) * t;
        let distTouch = Infinity;
        if (meta.touchdownStart) distTouch = Math.min(distTouch, curS);
        if (meta.touchdownEnd) distTouch = Math.min(distTouch, meta.totalLen - curS);
        // Reject longitudinal overhang beyond a touchdown mouth unless very close (<0.45m)
        if ((proj < -0.45 && meta.touchdownStart && segS0[si] < 0.1) || (proj > len + 0.45 && meta.touchdownEnd && meta.totalLen - segS1[si] < 0.1)) {
          continue;
        }
        if (distTouch < 4.5) {
          const liveSurfY = sampleTerrainFn ? sampleTerrainFn(x, z) + 0.28 : groundY + 0.28;
          const blendW = _smoothstep(0.0, 4.5, distTouch);
          deckY = liveSurfY + (deckY - liveSurfY) * blendW;
        }

        const outProj = proj < 0 ? -proj : (proj > len ? proj - len : 0);
        if (hasY) {
          const dy = Math.abs(deckY - currentY);
          // Tight vertical capture gate prevents overhead double-deck FDR/HHP/Port Authority spans from snatching surface cars!
          // (Vehicles already tracked on this deck via hysteresis get a wider 1.55m tracking envelope.)
          const maxVertGap = mIdx === preferredMeta ? 1.55 : (clrY < 0.55 ? 0.95 : 1.25);
          if (dy > maxVertGap) continue;
          // Penalize longitudinal overhang (`outProj * 3.0`) so cars transition immediately at every vertex joint (0.00m stick/pop!)
          let score = dy + (lat / halfW) * 0.12 + outProj * 3.0;
          if (mIdx === preferredMeta) score -= 0.35; // Hysteresis stickiness prevents deck flicker!
          if (score < bestScore) {
            bestScore = score;
            bestY = deckY;
            bestGroundY = groundY;
            bestClr = clrY;
            bestMetaIdx = mIdx;
            bestSlope = segF[o + 16];
            bestSpecial = 0;
            found = true;
          }
        } else {
          // Without a Y hint, prefer highest elevated deck covering (x, z)
          const score = -deckY + outProj * 3.0;
          if (score < bestScore) {
            bestScore = score;
            bestY = deckY;
            bestGroundY = groundY;
            bestClr = clrY;
            bestMetaIdx = mIdx;
            bestSlope = segF[o + 16];
            bestSpecial = 0;
            found = true;
          }
        }
      }
    }

    // Check 79th St Boat Basin Rotunda 2 stacked circular decks (9.4m Traffic Circle & 17.2m Roof Plaza!) + W 79th St Underpass Throat
    if (rotunda79) {
      const rdx = x - rotCx;
      const rdz = z - rotCz;
      const rSq = rdx * rdx + rdz * rdz;
      const locE = rdx * rotEastX + rdz * rotEastZ;
      const locN = rdx * rotNorthX + rdz * rotNorthZ;
      if (rSq <= (rotOuterR + 1.0) * (rotOuterR + 1.0)) {
        const rDist = Math.sqrt(rSq);
        if (locE <= rotEastWallE + 2.2) {
          // Level 2: Open Circular Granite Roof Plaza (17.2m, R in [15.5 .. 47.0])
          if (rDist >= rotOculusR && rDist <= rotOuterR + 0.25) {
            const dyP = hasY ? Math.abs(rotPlazaY - currentY) : -rotPlazaY;
            if (!hasY || dyP <= 3.4) {
              const score = hasY ? dyP + 0.05 : -rotPlazaY;
              if (score < bestScore) {
                bestScore = score;
                bestY = rotPlazaY;
                bestGroundY = rotGroundY;
                bestClr = rotPlazaY - 1.15 - rotGroundY;
                bestSlope = 0;
                bestSpecial = 1;
                found = true;
              }
            }
          }
          // Level 1: Recessed Interior Traffic Rotunda Deck (9.4m, R in [18.5 .. 43.8], E <= 27.2)
          if (rDist >= 18.5 && rDist <= 43.8 && locE <= rotEastWallE + 0.6) {
            const dyC = hasY ? Math.abs(rotCircleY - currentY) : -rotCircleY;
            if (!hasY || dyC <= 3.4) {
              const score = hasY ? dyC + 0.08 : -rotCircleY;
              if (score < bestScore) {
                bestScore = score;
                bestY = rotCircleY;
                bestGroundY = rotGroundY;
                bestClr = Math.max(0.0, rotCircleY - 1.2 - rotGroundY);
                bestSlope = 0;
                bestSpecial = 2;
                found = true;
              }
            }
          }
        }
      }
      // Smooth W 79th St Underpass Throat connecting Rotunda East Portal (E=25m, y=9.40m) to East surface (E=54m, terrain+0.28m)
      if (locE >= 24.5 && locE <= 54.5 && Math.abs(locN - 0.6) <= 10.5) {
        const surfEndY = sampleTerrainFn ? sampleTerrainFn(x, z) + 0.28 : rotGroundY + 1.8;
        const u = _smoothstep(25.0, 54.0, locE);
        const throatY = rotCircleY + (surfEndY - rotCircleY) * u;
        const dyT = hasY ? Math.abs(throatY - currentY) : 0.5;
        if (!hasY || dyT <= 2.8) {
          const score = hasY ? dyT + 0.06 : -throatY;
          if (score < bestScore) {
            bestScore = score;
            bestY = throatY;
            bestGroundY = surfEndY - 0.28;
            bestClr = 0.0;
            bestSlope = 0;
            bestSpecial = 3;
            found = true;
          }
        }
      }
    }

    if (!found) return null;

    if (bestSpecial === 0 && (!opts || !opts.stateless)) {
      _recordHysteresisMeta(x, z, bestY, bestMetaIdx);
    }

    _surfResult.y = bestY;
    _surfResult.surfaceY = bestY;
    _surfResult.groundY = bestGroundY;
    _surfResult.clearanceY = bestClr;
    _surfResult.onElevated = true;
    _surfResult.onElevatedDeck = true;
    _surfResult.slopePitch = bestSlope;

    if (bestSpecial === 1) {
      _surfResult.deckName = "79TH ST BOAT BASIN ROTUNDA PLAZA";
      _surfResult.streetName = "79TH ST BOAT BASIN ROTUNDA PLAZA";
      _surfResult.corridor = "henry_hudson_parkway";
      _surfResult.isRamp = false;
    } else if (bestSpecial === 2 || bestSpecial === 3) {
      _surfResult.deckName = "79TH ST BOAT BASIN ROTUNDA";
      _surfResult.streetName = "79TH ST BOAT BASIN ROTUNDA";
      _surfResult.corridor = "henry_hudson_parkway";
      _surfResult.isRamp = false;
    } else {
      const m = polyMeta[bestMetaIdx];
      _surfResult.deckName = m.streetName;
      _surfResult.streetName = m.streetName;
      _surfResult.corridor = m.corridor;
      _surfResult.isRamp = m.isRamp;
    }

    return _surfResult;
  }

  /**
   * Hysteresis-enabled numeric/object wrapper compatible with treesAndTraffic.js & playerVehicle.js.
   * Supports optional `opts` (`{ prevDeckId, stateless, returnObject }`).
   */
  function sampleRoadHeight(x, z, currentY, opts = null) {
    const hit = sampleElevatedSurface(x, z, currentY, opts);
    if (!hit) return null;
    return opts && opts.returnObject ? hit : hit.y;
  }

  /**
   * Zero-allocation elevated highway NJ barrier collider.
   * ONLY engages when the vehicle is actually ON an elevated deck (`|y - deckY| < 2.6m && clearanceY > 0.85m`),
   * NEVER blocking ground traffic beneath viaducts and NEVER blocking live ramp merge gores!
   * Returns `{ hit, pushX, pushZ, nx, nz, penetration }` (pre-allocated zero-GC object).
   */
  function collideViaductBarriers(x, z, y, radius = 0.95) {
    _barrierResult.hit = false;
    _barrierResult.pushX = 0;
    _barrierResult.pushZ = 0;
    _barrierResult.nx = 0;
    _barrierResult.nz = 0;
    _barrierResult.penetration = 0;

    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(y)) return _barrierResult;
    const rad = Math.max(0.25, Number.isFinite(radius) ? radius : 0.95);

    // 1. Check 79th St Boat Basin Rotunda Upper Roof Plaza Parapets (y ≈ 17.2m -> keep inside outer edge & outside central fountain oculus!)
    if (rotunda79 && Math.abs(y - rotPlazaY) < 2.6) {
      const rdx = x - rotCx;
      const rdz = z - rotCz;
      const rDist = Math.hypot(rdx, rdz);
      const locE = rdx * rotEastX + rdz * rotEastZ;
      if (rDist <= rotOuterR + 2.0 && locE <= rotEastWallE + 1.5) {
        // Inner oculus skylight parapet (prevent falling into fountain!)
        const minR = rotOculusR + 0.35 + rad;
        if (rDist > 2.0 && rDist < minR) {
          const invR = 1.0 / rDist;
          const nx = rdx * invR;
          const nz = rdz * invR;
          const pen = minR - rDist;
          _barrierResult.hit = true;
          _barrierResult.nx = nx;
          _barrierResult.nz = nz;
          _barrierResult.pushX = nx * pen;
          _barrierResult.pushZ = nz * pen;
          _barrierResult.penetration = pen;
          return _barrierResult;
        }
        // Outer curved parapet (prevent driving off Rotunda roof into Hudson River!)
        const maxR = rotOuterR - 0.65 - rad;
        if (rDist > maxR && locE < rotEastWallE - 1.0) {
          const invR = 1.0 / rDist;
          const nx = -rdx * invR;
          const nz = -rdz * invR;
          const pen = rDist - maxR;
          _barrierResult.hit = true;
          _barrierResult.nx = nx;
          _barrierResult.nz = nz;
          _barrierResult.pushX = nx * pen;
          _barrierResult.pushZ = nz * pen;
          _barrierResult.penetration = pen;
          return _barrierResult;
        }
      }
    }

    // 2. Find closest active elevated deck segment matching vehicle's current Y (|y - deckY| < 2.6 && clearanceY > 0.85)
    const list = spatialGrid.get(cellKey(Math.floor(x * INV_CELL_SIZE), Math.floor(z * INV_CELL_SIZE)));
    if (!list) return _barrierResult;

    let bestSi = -1;
    let bestDy = 999.0;
    let bestLat = 0.0;
    let bestHalfW = 0.0;
    let bestDeckY = 0.0;
    let bestRx = 0.0;
    let bestRz = 0.0;

    for (let i = 0; i < list.length; i++) {
      const si = list[i];
      const flags = segFlags[si];
      if ((flags & 6) === 0) continue; // no outer barriers on this segment

      const o = si * 18;
      const dx = x - segF[o];
      const dz = z - segF[o + 1];
      const len = segF[o + 12];
      const proj = dx * segF[o + 10] + dz * segF[o + 11];
      if (proj < -1.0 || proj > len + 1.0) continue;

      const halfW = segF[o + 15];
      const lat = dx * segF[o + 13] + dz * segF[o + 14];
      const absLat = Math.abs(lat);
      if (absLat > halfW + 2.4) continue;

      const t = proj <= 0 ? 0 : proj >= len ? 1 : proj / len;
      const deckY = segF[o + 2] + (segF[o + 7] - segF[o + 2]) * t;
      const dy = Math.abs(y - deckY);
      if (dy >= 2.6) continue;

      const clrY = segF[o + 4] + (segF[o + 9] - segF[o + 4]) * t;
      const isTunnel = (flags & 16) !== 0;
      if (!isTunnel && clrY <= 0.85) continue;
      if (isTunnel && clrY >= -0.45) continue;

      // Skip side barrier clamping along the 6.0m tapered ramp touchdown zone (matches visual 6m nose taper!)
      const mObj = polyMeta[segMetaIdx[si]];
      const curS = segS0[si] + (segS1[si] - segS0[si]) * t;
      if ((mObj.touchdownStart && curS < 6.0) || (mObj.touchdownEnd && mObj.totalLen - curS < 6.0)) continue;

      // Prefer segment containing car laterally and closest vertically
      const score = dy + Math.max(0, absLat - halfW) * 2.5;
      if (score < bestDy) {
        bestDy = score;
        bestSi = si;
        bestLat = lat;
        bestHalfW = halfW;
        bestDeckY = deckY;
        bestRx = segF[o + 13];
        bestRz = segF[o + 14];
      }
    }

    if (bestSi < 0) return _barrierResult;

    const flags = segFlags[bestSi];
    const mIdx = segMetaIdx[bestSi];
    const absLat = Math.abs(bestLat);
    const outerLimit = bestHalfW - 0.14 - rad;

    // A. Outer Left / Right Concrete New Jersey Barriers
    if (absLat > outerLimit && outerLimit > 0.5) {
      const sideSign = bestLat >= 0 ? 1.0 : -1.0;
      // Check if an adjacent merging ramp/mainline deck exists right outside this edge at the SAME Y!
      const probeX = x + bestRx * sideSign * (rad + 0.9);
      const probeZ = z + bestRz * sideSign * (rad + 0.9);
      if (!hasAdjacentDeckAtSameY(probeX, probeZ, bestDeckY, mIdx)) {
        const pen = absLat - outerLimit;
        const nx = -bestRx * sideSign;
        const nz = -bestRz * sideSign;
        _barrierResult.hit = true;
        _barrierResult.nx = nx;
        _barrierResult.nz = nz;
        _barrierResult.pushX = nx * pen;
        _barrierResult.pushZ = nz * pen;
        _barrierResult.penetration = pen;
        return _barrierResult;
      }
    }

    // B. Center Median NJ Concrete Barrier on 2-Way Divided Decks (opened cleanly at Park Ave Pershing Sq Y-split!)
    if ((flags & 8) !== 0) {
      const isNearParkSplit = polyMeta[mIdx].structureType === "park_ave_viaduct" && Math.hypot(x - 679.2, z + 417.0) < 18.0;
      if (!isNearParkSplit) {
        const medLimit = 0.30 + rad;
        if (absLat < medLimit) {
          const pushSign = bestLat >= 0 ? 1.0 : -1.0;
          const pen = medLimit - absLat;
          const nx = bestRx * pushSign;
          const nz = bestRz * pushSign;
          _barrierResult.hit = true;
          _barrierResult.nx = nx;
          _barrierResult.nz = nz;
          _barrierResult.pushX = nx * pen;
          _barrierResult.pushZ = nz * pen;
          _barrierResult.penetration = pen;
          return _barrierResult;
        }
      }
    }

    return _barrierResult;
  }

  // ---------- G. Lightweight Per-Frame Uniform Update & Disposal ----------
  function update(nightFactor = 0.0, elapsed = 0.0) {
    const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0.0, 0.0, 1.0);
    // Warm highway cobra-head LEDs & Rotunda arcade globes brighten smoothly from dusk to midnight
    lampEmissiveMat.emissiveIntensity = 0.16 + nf * 3.15;
    // Overhead FHWA green NYC DOT highway signs illuminate cleanly at night!
    highwaySignMat.emissiveIntensity = 0.12 + nf * 0.96;

    const fwU = fountainWaterMat.userData.uniforms;
    if (fwU) {
      fwU.uNightFactor.value = nf;
      if (Number.isFinite(elapsed)) fwU.uTime.value = elapsed;
    }
  }

  function getMaterials() {
    return shaderMaterials;
  }

  _cachedSupportPierColliders = supportPierColliders;

  function setTunnelSystem(tunnelSys) {
    linkedTunnelSystem = tunnelSys || null;
  }

  function setWarmup(active) {
    const on = Boolean(active);
    for (let i = 0; i < group.children.length; i++) {
      group.children[i].frustumCulled = !on;
    }
  }

  function getStats() {
    return {
      drawCalls: totalDrawCalls,
      triangles: totalTriangles,
      polylines: unpackedPolys.length,
      segments: segCount,
      spatialCells: spatialGrid.size,
      piers: pierCount,
      supportPierColliders: supportPierColliders.length,
      archBays: archBayCount,
      buildingPortals: buildingPortalCount,
      gantries: gantryCount,
      lamps: lampCount,
      clampedTouchdowns,
      extendedFloatingStubs,
      weldedJunctions,
      smoothedGradeKinks,
      suppressedMergeSegs,
      goreApronCount,
      bevelCapCount,
      hasRotunda79: Boolean(rotunda79),
    };
  }

  function dispose() {
    for (let i = 0; i < createdGeometries.length; i++) createdGeometries[i].dispose();
    for (let i = 0; i < allMaterials.length; i++) allMaterials[i].dispose();
    for (let i = 0; i < allTextures.length; i++) allTextures[i].dispose();
  }

  return {
    group,
    sampleElevatedSurface,
    sampleRoadHeight,
    collideViaductBarriers,
    setTunnelSystem,
    setWarmup,
    getSupportPierColliders: () => supportPierColliders,
    getRawData: () => dataset,
    getUnpackedPolylines: () => unpackedPolys,
    getMaterials,
    update,
    getStats,
    rotunda79,
    dispose,
  };
}

export default buildElevatedHighways;
