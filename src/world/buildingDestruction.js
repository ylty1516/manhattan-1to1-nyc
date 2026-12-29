import * as THREE from "three";
import earcut from "earcut";
import { createFallingSectionBuildingMaterial } from "../shaders/buildingMaterial.js";

/**
 * Phase-14 Clean Shell-Blast & True Multi-Height Sectional 3D Building Toppling Engine
 * (`src/world/buildingDestruction.js`)
 *
 * Core Design & Strict WebGL2 / 60.0 FPS Budgets:
 *   - ZERO Stuffed Interior Rebar/Girder/Pillar Boxes & ZERO Sky-Hole Discards:
 *     * Completely removes `BuildingDestruction_BreachInteriorRebar` and all rebar/girder pools.
 *     * Every weapon impact blasts a clean, crisp, depth-shaded concrete crater directly on the
 *       building's original 8-layer 4K CAS PBR facade while bursting dramatic facade-tinted stone/brick
 *       chunks, dense pixel/masonry splinters, glittering glass shards, shell fireballs & dust plumes!
 *   - Strict <= 4 Pooled VFX Draw Calls (`0` idle DCs, `0` per-frame GC, `setWarmup` preserved):
 *       DC #1: `BuildingDestruction_CrumbleChunks`      (6,144) — Faceted stone/brick/pixel debris (0.12-0.72m)
 *       DC #2: `BuildingDestruction_ParticleCrumble`    (3,072) — High-velocity masonry splinters, glass & dust
 *       DC #3: `BuildingDestruction_ExplosionFX`          (384) — Multi-stage shell fireballs, shockwaves & sparks
 *       DC #4: `BuildingDestruction_SmokeClouds`          (448) — Sunlit/golden-hour billowing dust & smoke plumes
 *   - True Multi-Height Sectional 3D Toppling (Mid/Upper Blast Leaves Standing Lower Base 100% Intact!):
 *     * Tracks structural damage vertically (`fractureY`) and horizontally (`fallDir`).
 *     * Case A (Base Collapse): `fractureY <= baseY + max(5.5, remH * 0.25)` or `remH < 14m` -> topples the
 *       entire remaining building from ground hinge `pivY = baseY` via `uCollapseTilt` (`isBaseCollapse=true`,
 *       `baseIntact=false`), hides storefronts, shatters into low drivable street rubble (`<= 0.68m`).
 *     * Case B (Mid/Upper Sectional Split): `fractureY > baseCutoff` & `currentTopY - fractureY >= 6.0m` ->
 *       1. Standing lower base `[baseY .. fractureY]` stays 100% intact & unmoved (`uCollapseCut` clips above
 *          `fractureY + jagNoise`, `storefronts stay intact`, `baseIntact=true`, `isBaseCollapse=false`,
 *          baseIntact=true, isBaseCollapse=false, true mesh-sliced recessed architectural concrete floor slab
 *          `BuildingDestruction_SlicedCrossSections` inset 0.20m strictly inside real wall contours!).
 *       2. Pooled falling upper section (`<= 4` reusable meshes, `0` idle DCs, uniform-linked `buildingMaterial`
 *          clone sharing the exact cached GLSL program) matches original windows/brick/glass/parapet 100%,
 *          hinges at `fractureY` (`0° -> 42°`), shears off under `18 m/s²` gravity with forward tumble,
 *          and shatters into low drivable street rubble (`<= 0.68m`).
 *       3. Live `currentTopY = fractureY` immediately clips `raycastBuildings()` so shots above `fractureY`
 *          fly freely over the stump while shots below `fractureY` hit and can trigger Stage-2 base collapse!
 */

export const NYD1_MAGIC = 0x4e594431; // 'NYD1'
export const NYD1_STRIDE = 15; // [bin, cx, cz, halfW, halfD, cosRot, sinRot, baseY, topY, styleId, r01, g01, b01, chunkId, seed01]

const MAX_DAMAGE_SPHERES = 8;
const MAX_COLLAPSE_SLOTS = 8;
const MAX_FALLING_SECTIONS = 4;
const FALLING_SECTION_MAX_VERTS = 108;

// True mesh-sliced architectural waist-cut cross-section slab constants
const INITIAL_SECTION_TOTAL_VERTS = 24576;
const SLAB_THICKNESS_M = 0.22;
const SLAB_TOP_OFFSET_M = -0.14;
const SLAB_INSET_M = 0.20;
const SLAB_MAX_MITER_M = 0.35;
const SLAB_SNAP_TOL_M = 0.25;
const SLAB_LIGHT_COL = new THREE.Color(0x94918b); // light dusty architectural concrete interior
const SLAB_DARK_COL = new THREE.Color(0x74716c);  // perimeter & partition concrete tone
const SLAB_RIM_COL = new THREE.Color(0x6b6863);   // sheared slab rim & underside concrete tone

// Exact 4-Draw-Call Pooled VFX Capacities (`0` idle DCs!)
const MAX_CRUMBLE_CHUNKS = 6144;
const MAX_PARTICLE_CRUMBLE = 3072;
const MAX_EXPLOSION_FX = 512;
const MAX_SMOKE = 448;

const MAX_CRUMBLE_EMITTERS = 32;
const MAX_RUBBLE_FIELDS = 24;
const RUBBLE_GRID_N = 8;

const GRID_CELL = 100.0;
const INV_GRID = 1.0 / GRID_CELL;
const HASH_BUCKETS = 4096;
const HASH_MASK = HASH_BUCKETS - 1;

// Dedicated 40m 2D spatial grid for ultra-fast <0.05ms DDA raycastBuildings()
const RAY_CELL = 40.0;
const INV_RAY_CELL = 1.0 / RAY_CELL;
const MAX_RAY_GRID_CELLS = 262144;

const GRAVITY_CHUNK = 20.5;
const GRAVITY_PARTICLE = 15.8;
const GRAVITY_SPARK = 12.0;
const SECTION_GRAVITY = 18.0;
const EMBER_COOL_DURATION = 1.8;

// Multi-height sectional topple thresholds
const SECTION_SHEAR_RAD = (42.0 * Math.PI) / 180.0; // Stage 1 hinged tilt -> Stage 2 shear-off free fall
const SECTION_MIN_UPPER_H = 6.0;
const SECTION_MIN_TOTAL_H = 14.0;

// Rigid-body base topple thresholds (shatters on street slam at >= 62 deg)
const TOPPLE_SHATTER_RAD = (62.0 * Math.PI) / 180.0;
const TOPPLE_MAX_RAD = (66.0 * Math.PI) / 180.0;
const TOPPLE_CRUSH_START_RAD = 0.7854; // 45 deg
const TOPPLE_CRUSH_END_RAD = 1.152;    // ~66 deg

// Layered tactical road-blocking rubble mounds (skirts driveable, core blocks streets until cleared!)
const MAX_RUBBLE_HEIGHT_M = 2.25;
const MAX_SETTLED_CHUNK_TOP_M = 2.45;

const FLAG_HERO = 1 << 0;

// Reusable frozen sentinel (0 GC on idle queries)
const NO_RUBBLE = Object.freeze({ onRubble: false, y: 0 });

// Exact 16-Archetype bay widths matching `scripts/compile_city_assets.mjs` & `buildingMaterial.js`!
const STYLE_BAY_W = [
  2.60, 2.45, 2.25, 2.55, 2.35, 2.40, 2.65, 2.70,
  2.95, 3.00, 2.60, 3.10, 2.15, 3.40, 2.60, 2.55,
];

// Fallback per-archetype facade RGB [0..1]
const STYLE_FALLBACK_RGB = [
  [0.72, 0.70, 0.65], // 0 SoHo Cast-Iron
  [0.44, 0.29, 0.22], // 1 Brownstone
  [0.54, 0.27, 0.21], // 2 Red-Brick Tenement
  [0.72, 0.68, 0.60], // 3 Limestone Co-op
  [0.68, 0.64, 0.56], // 4 Art Deco
  [0.24, 0.22, 0.21], // 5 Miesian Bronze
  [0.56, 0.54, 0.51], // 6 Brutalist Concrete
  [0.52, 0.34, 0.31], // 7 Postmodern Granite
  [0.46, 0.54, 0.62], // 8 Modern Glass
  [0.48, 0.55, 0.63], // 9 Diagrid Glass
  [0.62, 0.44, 0.33], // 10 Terracotta Fin
  [0.74, 0.70, 0.62], // 11 Beaux-Arts Stone
  [0.65, 0.62, 0.56], // 12 Gothic Revival
  [0.50, 0.28, 0.22], // 13 Industrial Brick
  [0.56, 0.32, 0.26], // 14 Post-War Brick
  [0.64, 0.61, 0.56], // 15 Midtown Retail
];

// ============================================================================
// 1. DETERMINISTIC MATH, SHADER-PARITY & HASH HELPERS (0 GC, 0 NaN)
// ============================================================================

function clamp(v, lo, hi) {
  return v <= lo ? lo : v >= hi ? hi : v;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3.0 - 2.0 * t);
}

/** Exact CPU parity with `buildingMaterial.js` vertex shader `crushSinkY` formula */
function computeToppleCrushSinkY(tiltAngle, heightM) {
  const bSpan = Math.max(heightM, 4.0);
  const crushT = smoothstep(TOPPLE_CRUSH_START_RAD, TOPPLE_CRUSH_END_RAD, tiltAngle);
  return crushT * Math.min(bSpan * 0.16, 12.0);
}

function hashCell(cx, cz) {
  let h = Math.imul(cx | 0, 73856093) ^ Math.imul(cz | 0, 19349663);
  h ^= h >>> 13;
  return h & HASH_MASK;
}

function makePrng(seedInit = 0x51a7c9e3) {
  let s = seedInit >>> 0;
  return function nextRand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function parseVec3(input, outVec) {
  if (!input) return false;
  if (Array.isArray(input) && input.length >= 3) {
    const x = Number(input[0]);
    const y = Number(input[1]);
    const z = Number(input[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    outVec.set(x, y, z);
    return true;
  }
  const x = Number(input.x);
  const y = Number(input.y);
  const z = Number(input.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  outVec.set(x, Number.isFinite(y) ? y : 0, z);
  return true;
}

// ============================================================================
// 2. PURE-MATH PROCEDURAL TEXTURES & GEOMETRIES (0 DOM / 100% NODE SAFE!)
// ============================================================================

/**
 * Pure-math 128x128 fractured stone/concrete/masonry aggregate PBR texture pair
 * for DC #1 `BuildingDestruction_CrumbleChunks`.
 */
function createStoneChunkTextures(size = 128) {
  const albedo = new Uint8Array(size * size * 4);
  const bump = new Uint8Array(size * size * 4);
  const inv = 1.0 / (size - 1);

  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const n1 = smoothNoise2D(u * 8.0 + 1.7, v * 8.0 + 4.3);
      const n2 = smoothNoise2D(u * 19.0 + 11.2, v * 19.0 + 7.9);
      const n3 = smoothNoise2D(u * 42.0 + 27.1, v * 42.0 + 19.6);
      const ridge = 1.0 - Math.abs(n2 * 2.0 - 1.0);
      const crack = ridge > 0.86 ? 0.72 : 1.0;
      const lum = clamp((0.76 + (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.16 + (n3 - 0.5) * 0.12) * crack, 0.44, 1.08);
      const h = clamp01(0.45 + (n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.25 + (n3 - 0.5) * 0.18 - (crack < 1.0 ? 0.22 : 0.0));

      const o = (y * size + x) * 4;
      const val = Math.round(clamp01(lum) * 255);
      const bVal = Math.round(h * 255);
      albedo[o] = val;
      albedo[o + 1] = val;
      albedo[o + 2] = Math.max(0, Math.round(val * 0.98));
      albedo[o + 3] = 255;

      bump[o] = bVal;
      bump[o + 1] = bVal;
      bump[o + 2] = bVal;
      bump[o + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bump, size, size, THREE.RGBAFormat);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = 8;
  bumpMap.generateMipmaps = true;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Irregular faceted/beveled broken stone & concrete masonry chunk geometry (36 tris, crisp flat faces!).
 */
function buildCrumbleChunkGeometry() {
  const base = new THREE.DodecahedronGeometry(0.56, 0);
  const g = base.index ? base.toNonIndexed() : base;
  const pos = g.getAttribute("position");
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Quantize position to bucket identical corner vertices so the hull stays 100% watertight!
    const qx = Math.round(x * 100.0);
    const qy = Math.round(y * 100.0);
    const qz = Math.round(z * 100.0);
    const h = hash2D(qx * 7 + qy * 13, qz * 19 + qy * 5);
    const jag = 0.80 + h * 0.36;
    // Slight angular slab anisotropy (broader XZ, slightly flatter Y like real broken concrete/stone!)
    const nx = x * jag * 1.08;
    const ny = y * jag * 0.88;
    const nz = z * jag * 1.04;
    pos.setXYZ(i, nx, ny, nz);
    uvs[i * 2] = 0.5 + nx * 0.85 + nz * 0.35;
    uvs[i * 2 + 1] = 0.5 + ny * 0.95;
  }

  g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  if (base !== g) base.dispose();
  return g;
}

/** Pure-math soft multi-lobe volumetric smoke & concrete dust cloud DataTexture (128x128 RGBA) */
function createDustCloudDataTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const inv = 2.0 / (size - 1);
  const lobes = [
    [0.0, 0.0, 0.60, 1.0],
    [-0.27, 0.15, 0.44, 0.86],
    [0.29, 0.11, 0.42, 0.84],
    [-0.15, -0.23, 0.45, 0.80],
    [0.21, -0.19, 0.40, 0.78],
  ];

  for (let y = 0; y < size; y++) {
    const ny = y * inv - 1.0;
    for (let x = 0; x < size; x++) {
      const nx = x * inv - 1.0;
      const rEdge = Math.hypot(nx, ny);
      const edgeMask = clamp01(1.0 - rEdge);
      const smoothEdge = edgeMask * edgeMask * (3.0 - 2.0 * edgeMask);

      let density = 0.0;
      for (let k = 0; k < lobes.length; k++) {
        const dx = nx - lobes[k][0];
        const dy = ny - lobes[k][1];
        const d = Math.hypot(dx, dy) / lobes[k][2];
        const fall = clamp01(1.0 - d);
        density = Math.max(density, fall * fall * (3.0 - 2.0 * fall) * lobes[k][3]);
      }

      const px = (nx + 1.0) * 3.4;
      const py = (ny + 1.0) * 3.4;
      const fbm =
        smoothNoise2D(px, py) * 0.55 +
        smoothNoise2D(px * 2.15 + 11.3, py * 2.15 + 5.7) * 0.30 +
        smoothNoise2D(px * 4.45 + 23.1, py * 4.45 + 17.9) * 0.15;

      const alpha = clamp01(density * smoothEdge * (0.64 + 0.58 * fbm));
      const topLight = clamp01(0.66 + 0.24 * (ny * 0.5 + 0.5) + 0.18 * (fbm - 0.5));
      const o = (y * size + x) * 4;
      data[o] = Math.round(clamp01(topLight * 1.02) * 255);
      data[o + 1] = Math.round(clamp01(topLight * 1.0) * 255);
      data[o + 2] = Math.round(clamp01(topLight * 0.97) * 255);
      data[o + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 2B. TRUE MESH-SLICED ARCHITECTURAL WAIST-CUT CROSS-SECTION ENGINE
// ============================================================================

/**
 * Pure-math 128x128 light dusty architectural concrete floor-plate DataTexture (0 DOM / Node-safe!).
 * Features subtle troweled aggregate + faint 6.0m structural column/partition bay lines so sliced
 * floor plates read authentically from aerial and street-level look-down angles.
 */
function createCrossSectionFloorTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const inv = 1.0 / size;
  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const n1 = smoothNoise2D(u * 10.0 + 3.1, v * 10.0 + 8.7);
      const n2 = smoothNoise2D(u * 26.0 + 19.3, v * 26.0 + 13.5);
      const n3 = smoothNoise2D(u * 52.0 + 41.2, v * 52.0 + 29.9);
      let lum = 0.90 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.06;

      // Subtle architectural structural slab joints (tile = 6.0m structural bay)
      const dxEdge = Math.min(u, 1.0 - u);
      const dyEdge = Math.min(v, 1.0 - v);
      const dxHalf = Math.abs(u - 0.5);
      const dyHalf = Math.abs(v - 0.5);
      if (dxEdge < 0.022 || dyEdge < 0.022) lum *= 0.78;
      else if (dxHalf < 0.014 || dyHalf < 0.014) lum *= 0.89;

      // Subtle structural concrete column pad hint at bay corners
      const cornerDist = Math.hypot(dxEdge, dyEdge);
      if (cornerDist < 0.075) {
        const padT = clamp01(1.0 - cornerDist / 0.075);
        lum *= 1.0 - 0.24 * padT;
      }

      const o = (y * size + x) * 4;
      const r = Math.round(clamp01(lum * 1.005) * 255);
      const g = Math.round(clamp01(lum * 0.996) * 255);
      const b = Math.round(clamp01(lum * 0.978) * 255);
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Signed shoelace area in XZ: outer CCW (with outward = (-dz, dx)) < 0; hole CW > 0. */
function signedAreaXZ(ring) {
  const n = ring.length;
  if (n < 3) return 0.0;
  let sum = 0.0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return 0.5 * sum;
}

/** Ray-casting point-in-ring test in XZ. */
function pointInRingXZ(px, pz, ring) {
  const n = ring.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i][0];
    const zi = ring[i][1];
    const xj = ring[j][0];
    const zj = ring[j][1];
    const intersect = (zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegmentXZ(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 <= 1e-12) return Math.hypot(px - ax, pz - az);
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / len2);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distToRingBoundaryXZ(px, pz, ring) {
  let best = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const d = distPointToSegmentXZ(px, pz, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

function pointInPolyWithHolesXZ(px, pz, outer, holes) {
  if (!pointInRingXZ(px, pz, outer)) return false;
  if (holes && holes.length > 0) {
    for (let i = 0; i < holes.length; i++) {
      if (pointInRingXZ(px, pz, holes[i])) return false;
    }
  }
  return true;
}

/** Exact overhang distance outside sampled cross-section contours (0.000 when strictly inside). */
function computePointOverhangXZ(px, pz, polyGroups) {
  if (!polyGroups || polyGroups.length === 0) return 0.0;
  let best = Infinity;
  for (let g = 0; g < polyGroups.length; g++) {
    const pg = polyGroups[g];
    if (pointInPolyWithHolesXZ(px, pz, pg.outer, pg.holes)) return 0.0;
    const dOut = distToRingBoundaryXZ(px, pz, pg.outer);
    if (dOut < best) best = dOut;
    if (pg.holes) {
      for (let h = 0; h < pg.holes.length; h++) {
        const dH = distToRingBoundaryXZ(px, pz, pg.holes[h]);
        if (dH < best) best = dH;
      }
    }
  }
  return best <= 1e-4 ? 0.0 : best;
}

/** Remove tiny duplicate edges and collinear diagonal split vertices along flat walls. */
function cleanClosedRingXZ(rawRing, minEdge = 0.03, collinearSinTol = 0.018) {
  const dedup = [];
  for (let i = 0; i < rawRing.length; i++) {
    const p = rawRing[i];
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (dedup.length === 0 || Math.hypot(p[0] - dedup[dedup.length - 1][0], p[1] - dedup[dedup.length - 1][1]) >= minEdge) {
      dedup.push([p[0], p[1]]);
    }
  }
  if (dedup.length >= 2 && Math.hypot(dedup[0][0] - dedup[dedup.length - 1][0], dedup[0][1] - dedup[dedup.length - 1][1]) < minEdge) {
    dedup.pop();
  }
  if (dedup.length < 3) return [];

  let changed = true;
  let guard = 0;
  while (changed && dedup.length >= 3 && guard < 8) {
    changed = false;
    guard++;
    const next = [];
    const n = dedup.length;
    for (let i = 0; i < n; i++) {
      const prev = dedup[(i - 1 + n) % n];
      const cur = dedup[i];
      const nxt = dedup[(i + 1) % n];
      const v1x = cur[0] - prev[0];
      const v1z = cur[1] - prev[1];
      const v2x = nxt[0] - cur[0];
      const v2z = nxt[1] - cur[1];
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);
      if (l1 < minEdge || l2 < minEdge) {
        changed = true;
        continue;
      }
      const cross = Math.abs(v1x * v2z - v1z * v2x) / (l1 * l2);
      const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
      if (cross < collinearSinTol && dot > 0.0) {
        changed = true;
        continue;
      }
      next.push(cur);
    }
    if (next.length >= 3) {
      dedup.length = 0;
      for (let i = 0; i < next.length; i++) dedup.push(next[i]);
    } else {
      break;
    }
  }
  return dedup.length >= 3 ? dedup : [];
}

/**
 * Inset a closed oriented ring strictly toward the solid slab interior by `insetM` (`0.20m`)
 * along mitered inward edge normals `(+dz/len, -dx/len)` (clamped to `<= maxMiterM = 0.35m`).
 * Verifies every vertex AND every edge midpoint stays strictly inside the original contour!
 */
function insetClosedRingXZ(ring, insetM, maxMiterM, origOuter, origHoles, isHole = false) {
  const n = ring.length;
  if (n < 3) return null;
  if (insetM <= 1e-4) return ring.map((p) => [p[0], p[1]]);

  const origArea = signedAreaXZ(ring);
  const absOrigArea = Math.abs(origArea);
  if (absOrigArea < 0.25) return null;

  const scales = isHole
    ? [1.0, 0.5, 0.25, 0.1, 0.0]
    : [1.0, 0.5, 0.25, 0.1, 0.025];

  const edgeNormals = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1.0;
    // Outward normal of oriented edge is (-dz, +dx), so inward normal into solid slab is (+dz, -dx)
    edgeNormals[i] = [dz / len, -dx / len];
  }

  for (let si = 0; si < scales.length; si++) {
    const sc = scales[si];
    const targetInset = insetM * sc;
    const targetMaxMiter = maxMiterM * sc;
    if (targetInset <= 1e-4) return ring.map((p) => [p[0], p[1]]);

    const candidate = new Array(n);
    let ok = true;

    for (let i = 0; i < n; i++) {
      const p = ring[i];
      const nPrev = edgeNormals[(i - 1 + n) % n];
      const nNext = edgeNormals[i];
      let bx = nPrev[0] + nNext[0];
      let bz = nPrev[1] + nNext[1];
      const bLen = Math.hypot(bx, bz);
      if (bLen > 1e-4) {
        bx /= bLen;
        bz /= bLen;
      } else {
        bx = nPrev[0];
        bz = nPrev[1];
      }
      const denom = bx * nPrev[0] + bz * nPrev[1];
      const mLen = denom > 0.25 ? Math.min(targetInset / denom, targetMaxMiter) : targetMaxMiter;

      // Per-vertex shrink guard so narrow wings / acute tips never cross outside the original wall
      let chosen = null;
      const vSteps = [1.0, 0.5, 0.25, 0.1, 0.0];
      for (let vi = 0; vi < vSteps.length; vi++) {
        const lenTry = mLen * vSteps[vi];
        const qx = p[0] + bx * lenTry;
        const qz = p[1] + bz * lenTry;
        if (lenTry === 0.0) {
          chosen = [p[0], p[1]];
          break;
        }
        if (isHole) {
          // Moving a hole wall into solid slab means staying inside outer AND outside ALL courtyard holes (including siblings!)
          if (pointInPolyWithHolesXZ(qx, qz, origOuter, origHoles)) {
            chosen = [qx, qz];
            break;
          }
        } else {
          if (pointInPolyWithHolesXZ(qx, qz, origOuter, origHoles)) {
            chosen = [qx, qz];
            break;
          }
        }
      }
      if (!chosen) {
        ok = false;
        break;
      }
      candidate[i] = chosen;
    }

    if (!ok) continue;

    // Verify edge midpoints remain strictly inside solid contour (blocks bowties across narrow corridors)
    for (let i = 0; i < n; i++) {
      const a = candidate[i];
      const b = candidate[(i + 1) % n];
      const mx = 0.5 * (a[0] + b[0]);
      const mz = 0.5 * (a[1] + b[1]);
      if (isHole) {
        if (!pointInPolyWithHolesXZ(mx, mz, origOuter, origHoles)) {
          ok = false;
          break;
        }
      } else {
        if (!pointInPolyWithHolesXZ(mx, mz, origOuter, origHoles)) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) continue;

    const newArea = signedAreaXZ(candidate);
    if (newArea * origArea <= 0.0) continue;
    if (isHole) {
      if (Math.abs(newArea) < absOrigArea * 0.99) continue;
    } else {
      if (Math.abs(newArea) < absOrigArea * 0.15) continue;
    }
    return candidate;
  }

  return isHole ? ring.map((p) => [p[0], p[1]]) : null;
}

/** Chain oriented 2D segments into closed loop(s) in O(N) using quantized dedup & 0.6m spatial hash. */
function chainSegmentsToLoopsXZ(segments, snapTol = SLAB_SNAP_TOL_M) {
  const m = segments.length;
  if (m < 3) return [];

  // Deduplicate nearly identical directed wall segments in O(N) via quantized key Set
  const seenSegs = new Set();
  const uniq = [];
  for (let i = 0; i < m; i++) {
    const s = segments[i];
    if (
      !Number.isFinite(s.ax) ||
      !Number.isFinite(s.az) ||
      !Number.isFinite(s.bx) ||
      !Number.isFinite(s.bz)
    ) {
      continue;
    }
    if (Math.hypot(s.bx - s.ax, s.bz - s.az) < 0.03) continue;
    const key = `${Math.round(s.ax * 10)},${Math.round(s.az * 10)},${Math.round(s.bx * 10)},${Math.round(s.bz * 10)}`;
    if (seenSegs.has(key)) continue;
    seenSegs.add(key);
    uniq.push(s);
  }
  const nSeg = uniq.length;
  if (nSeg < 3) return [];

  // 0.6m spatial hash keyed by segment start endpoint (ax, az) for O(1) 3x3 neighbor lookup
  const cellSize = Math.max(0.6, snapTol);
  const invCell = 1.0 / cellSize;
  const startGrid = new Map();
  for (let i = 0; i < nSeg; i++) {
    const s = uniq[i];
    const cellKey = `${Math.floor(s.ax * invCell)},${Math.floor(s.az * invCell)}`;
    let bucket = startGrid.get(cellKey);
    if (!bucket) {
      bucket = [];
      startGrid.set(cellKey, bucket);
    }
    bucket.push(i);
  }

  const used = new Uint8Array(nSeg);
  const loops = [];
  const snapTolSq = snapTol * snapTol;
  const maxSteps = Math.min(nSeg + 2, 1500);

  for (let startIdx = 0; startIdx < nSeg; startIdx++) {
    if (used[startIdx]) continue;
    used[startIdx] = 1;
    const first = uniq[startIdx];
    const loopPts = [[first.ax, first.az]];
    let curX = first.bx;
    let curZ = first.bz;
    let prevDx = first.bx - first.ax;
    let prevDz = first.bz - first.az;
    let prevLen = Math.hypot(prevDx, prevDz) || 1.0;
    let closed = false;

    for (let step = 0; step < maxSteps; step++) {
      const closeDist = Math.hypot(curX - first.ax, curZ - first.az);
      if (loopPts.length >= 3 && closeDist <= snapTol) {
        closed = true;
        break;
      }

      let bestJ = -1;
      let bestDistSq = snapTolSq;
      let bestScore = Infinity;

      const gx = Math.floor(curX * invCell);
      const gz = Math.floor(curZ * invCell);
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          const bucket = startGrid.get(`${gx + ox},${gz + oz}`);
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const j = bucket[bi];
            if (used[j]) continue;
            const cand = uniq[j];
            const dxGap = cand.ax - curX;
            const dzGap = cand.az - curZ;
            const dSq = dxGap * dxGap + dzGap * dzGap;
            if (dSq > snapTolSq) continue;

            // Break ties at shared junctions using straightest continuation (keeps wings cleanly separated)
            const cDx = cand.bx - cand.ax;
            const cDz = cand.bz - cand.az;
            const cLen = Math.hypot(cDx, cDz) || 1.0;
            const dot = (prevDx * cDx + prevDz * cDz) / (prevLen * cLen);
            const score = dSq * 16.0 + (1.0 - dot) * 0.04;
            if (score < bestScore) {
              bestScore = score;
              bestDistSq = dSq;
              bestJ = j;
            }
          }
        }
      }

      if (bestJ < 0) {
        if (loopPts.length >= 3 && closeDist <= 0.55) {
          closed = true;
        }
        break;
      }

      used[bestJ] = 1;
      const chosen = uniq[bestJ];
      if (bestDistSq > 1e-6 && bestDistSq <= snapTolSq) {
        loopPts.push([0.5 * (curX + chosen.ax), 0.5 * (curZ + chosen.az)]);
      } else {
        loopPts.push([chosen.ax, chosen.az]);
      }
      prevDx = chosen.bx - chosen.ax;
      prevDz = chosen.bz - chosen.az;
      prevLen = Math.hypot(prevDx, prevDz) || 1.0;
      curX = chosen.bx;
      curZ = chosen.bz;
    }

    if (closed && loopPts.length >= 3) {
      const cleaned = cleanClosedRingXZ(loopPts);
      if (cleaned.length >= 3 && Math.abs(signedAreaXZ(cleaned)) >= 1.5) {
        loops.push(cleaned);
      }
    }
  }

  return loops;
}

/** Classify closed rings into outer contours + interior courtyard holes by nesting depth parity. */
function classifyLoopsToPolyGroups(loops) {
  if (!loops || loops.length === 0) return [];
  const items = loops.map((ring, idx) => {
    const area = signedAreaXZ(ring);
    const absArea = Math.abs(area);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    return {
      idx,
      ring,
      area,
      absArea,
      sample: ring[0],
      minX,
      maxX,
      minZ,
      maxZ,
      parentIdx: -1,
      depth: 0,
    };
  });

  items.sort((a, b) => b.absArea - a.absArea);

  for (let i = 0; i < items.length; i++) {
    const child = items[i];
    const sx = child.sample[0];
    const sz = child.sample[1];
    let depth = 0;
    let bestParent = -1;
    let bestParentArea = Infinity;
    for (let j = 0; j < i; j++) {
      const par = items[j];
      if (sx < par.minX || sx > par.maxX || sz < par.minZ || sz > par.maxZ) continue;
      if (pointInRingXZ(sx, sz, par.ring)) {
        depth++;
        if (par.absArea < bestParentArea) {
          bestParentArea = par.absArea;
          bestParent = j;
        }
      }
    }
    child.depth = depth;
    child.parentIdx = bestParent;
  }

  const groupsByIdx = new Map();
  const groups = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if ((it.depth & 1) === 0) {
      // Outer contour: force CCW-in-XZ (signedArea < 0 -> inward normal (+dz, -dx))
      const outer = it.area > 0 ? it.ring.slice().reverse() : it.ring;
      const g = { outer, holes: [] };
      groupsByIdx.set(i, g);
      groups.push(g);
    }
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if ((it.depth & 1) === 1 && it.parentIdx >= 0) {
      const pg = groupsByIdx.get(it.parentIdx);
      if (pg) {
        // Interior courtyard hole: force CW-in-XZ (signedArea > 0 -> inward into solid slab (+dz, -dx))
        const hole = it.area < 0 ? it.ring.slice().reverse() : it.ring;
        pg.holes.push(hole);
      }
    }
  }
  return groups;
}

/**
 * Strictly-inside horizontal scanline slab fallback derived solely from real wall intersection segments.
 * NEVER fabricates an unclipped OBB rectangle!
 */
function buildScanlineFallbackQuads(segments, bs, insetM = SLAB_INSET_M) {
  if (!segments || segments.length < 2) return { insetQuads: [], origQuads: [] };
  const cosR = bs.cosRot;
  const sinR = bs.sinRot;
  const localSegs = [];
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const ax0 = s.ax - bs.cx;
    const az0 = s.az - bs.cz;
    const bx0 = s.bx - bs.cx;
    const bz0 = s.bz - bs.cz;
    const alx = ax0 * cosR + az0 * sinR;
    const alz = -ax0 * sinR + az0 * cosR;
    const blx = bx0 * cosR + bz0 * sinR;
    const blz = -bx0 * sinR + bz0 * cosR;
    localSegs.push([alx, alz, blx, blz]);
    if (alz < minZ) minZ = alz;
    if (alz > maxZ) maxZ = alz;
    if (blz < minZ) minZ = blz;
    if (blz > maxZ) maxZ = blz;
  }
  const spanZ = maxZ - minZ;
  if (spanZ < 0.6) return { insetQuads: [], origQuads: [] };
  const bands = clamp(Math.round(spanZ / 1.25), 4, 24);
  const dzBand = spanZ / bands;
  const insetQuads = [];
  const origQuads = [];

  for (let bi = 0; bi < bands; bi++) {
    const zMid = minZ + (bi + 0.5) * dzBand;
    const zLoRaw = minZ + bi * dzBand;
    const zHiRaw = minZ + (bi + 1) * dzBand;
    const zLo = Math.max(minZ + insetM, zLoRaw);
    const zHi = Math.min(maxZ - insetM, zHiRaw);
    if (zHi <= zLo + 0.05) continue;

    const hits = [];
    for (let i = 0; i < localSegs.length; i++) {
      const [ax, az, bx, bz] = localSegs[i];
      if ((az <= zMid && bz > zMid) || (bz <= zMid && az > zMid)) {
        const t = (zMid - az) / (bz - az);
        hits.push(ax + (bx - ax) * t);
      }
    }
    hits.sort((a, b) => a - b);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const x0Raw = hits[k];
      const x1Raw = hits[k + 1];
      const x0 = x0Raw + insetM;
      const x1 = x1Raw - insetM;
      if (x1 <= x0 + 0.15) continue;
      const makeWorldQuad = (xa, xb, za, zb) =>
        [
          [xa, zb],
          [xb, zb],
          [xb, za],
          [xa, za],
        ].map(([lx, lz]) => [
          bs.cx + lx * cosR - lz * sinR,
          bs.cz + lx * sinR + lz * cosR,
        ]);
      origQuads.push({ outer: makeWorldQuad(x0Raw, x1Raw, zLoRaw, zHiRaw), holes: [] });
      insetQuads.push({ outer: makeWorldQuad(x0, x1, zLo, zHi), holes: [] });
    }
  }
  return { insetQuads, origQuads };
}

/** Collect oriented horizontal intersection segments of `bs`'s wall triangles against `y = planeY`. */
function collectWallSliceSegments(bs, planeY, chunkMeshes) {
  const MAX_SLICE_SEGMENTS = 1200;
  const segs = [];
  if (!chunkMeshes || chunkMeshes.length === 0) return segs;

  const cosR = bs.cosRot;
  const sinR = bs.sinRot;
  const hwPad = bs.halfW + 0.85;
  const hdPad = bs.halfD + 0.85;
  // Real Manhattan sloped-block walls use deep `skirtBaseY = minSwY - 2.2` (often 4-10m below baseY!)
  // and parapet/penthouse tops slightly above `origTopY`, so match vertically against `planeY` with ±16m guard.
  const minY = bs.baseY - 16.0;
  const maxY = bs.origTopY + 16.0;
  const expectedHNorm = clamp((bs.origTopY - bs.baseY) / 550.0, 0.0, 1.0);
  const hasSeed = bs.seed01 >= 0.0;
  const seedRef = bs.seed01;

  const cA = Math.abs(cosR);
  const sA = Math.abs(sinR);
  const exW = bs.halfW * cA + bs.halfD * sA + 2.0;
  const ezW = bs.halfW * sA + bs.halfD * cA + 2.0;
  const bMinX = bs.cx - exW;
  const bMaxX = bs.cx + exW;
  const bMinZ = bs.cz - ezW;
  const bMaxZ = bs.cz + ezW;

  const targetChunkId = bs.chunkId;
  const ordered = [];
  for (let m = 0; m < chunkMeshes.length; m++) {
    const mesh = chunkMeshes[m];
    if (!mesh || !mesh.geometry) continue;
    const bbXZ = mesh.userData && mesh.userData.bboxXZ;
    if (bbXZ) {
      if (bbXZ.maxX < bMinX || bbXZ.minX > bMaxX || bbXZ.maxZ < bMinZ || bbXZ.minZ > bMaxZ) continue;
    } else if (mesh.geometry.boundingBox) {
      const gb = mesh.geometry.boundingBox;
      if (gb.max.x < bMinX || gb.min.x > bMaxX || gb.max.z < bMinZ || gb.min.z > bMaxZ) continue;
    }
    if (targetChunkId >= 0 && mesh.name === `Manhattan_Buildings_Chunk_${targetChunkId}`) {
      ordered.unshift(mesh);
    } else {
      ordered.push(mesh);
    }
  }

  for (let m = 0; m < ordered.length; m++) {
    if (segs.length >= MAX_SLICE_SEGMENTS) break;
    const geo = ordered[m].geometry;
    const posAttr = geo.getAttribute("position");
    const metaAttr = geo.getAttribute("aMeta");
    if (!posAttr || !metaAttr || !posAttr.array || !metaAttr.array) continue;
    const nrmAttr = geo.getAttribute("normal");
    const idxAttr = geo.index;

    const posArr = posAttr.array;
    const metaArr = metaAttr.array;
    const metaScale = metaAttr.normalized ? 1.0 / 255.0 : 1.0;
    const nrmArr = nrmAttr ? nrmAttr.array : null;
    const nrmScale = nrmAttr && nrmAttr.normalized ? 1.0 / 127.0 : 1.0;
    const idxArr = idxAttr ? idxAttr.array : null;
    const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(posAttr.count / 3);

    const meshSegStart = segs.length;

    for (let t = 0; t < triCount; t++) {
      if (segs.length >= MAX_SLICE_SEGMENTS) break;
      const i0 = idxArr ? idxArr[t * 3] : t * 3;
      const i1 = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
      const i2 = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;

      const p0 = i0 * 3;
      const p1 = i1 * 3;
      const p2 = i2 * 3;
      const ay = posArr[p0 + 1];
      const by = posArr[p1 + 1];
      const cy = posArr[p2 + 1];

      const triMinY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
      const triMaxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
      if (triMaxY < planeY || triMinY > planeY || triMinY < minY - 12.0 || triMaxY > maxY + 12.0) continue;

      const ax = posArr[p0];
      const az = posArr[p0 + 2];
      const bx = posArr[p1];
      const bz = posArr[p1 + 2];
      const cx = posArr[p2];
      const cz = posArr[p2 + 2];

      const triMinX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
      const triMaxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
      if (triMaxX < bMinX || triMinX > bMaxX) continue;
      const triMinZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
      const triMaxZ = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);
      if (triMaxZ < bMinZ || triMinZ > bMaxZ) continue;

      const mOff = i0 * 4;
      const mW = metaArr[mOff + 3] * metaScale;
      if (mW > 0.5) continue;
      if (hasSeed) {
        const mY = metaArr[mOff + 1] * metaScale;
        const mZ = metaArr[mOff + 2] * metaScale;
        if (Math.abs(mZ - seedRef) >= 0.008 || Math.abs(mY - expectedHNorm) >= 0.018) continue;
      }

      const daX = ax - bs.cx, daZ = az - bs.cz;
      const laX = daX * cosR + daZ * sinR, laZ = -daX * sinR + daZ * cosR;
      if (Math.abs(laX) > hwPad || Math.abs(laZ) > hdPad || ay < minY || ay > maxY) continue;
      const dbX = bx - bs.cx, dbZ = bz - bs.cz;
      const lbX = dbX * cosR + dbZ * sinR, lbZ = -dbX * sinR + dbZ * cosR;
      if (Math.abs(lbX) > hwPad || Math.abs(lbZ) > hdPad || by < minY || by > maxY) continue;
      const dcX = cx - bs.cx, dcZ = cz - bs.cz;
      const lcX = dcX * cosR + dcZ * sinR, lcZ = -dcX * sinR + dcZ * cosR;
      if (Math.abs(lcX) > hwPad || Math.abs(lcZ) > hdPad || cy < minY || cy > maxY) continue;

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      let nx = e1y * e2z - e1z * e2y;
      let nz = e1x * e2y - e1y * e2x;
      let nXZ = Math.hypot(nx, nz);
      if (nXZ < 1e-4 && nrmArr) {
        nx = nrmArr[p0] * nrmScale;
        nz = nrmArr[p0 + 2] * nrmScale;
        nXZ = Math.hypot(nx, nz);
      }
      if (nXZ < 1e-4) continue;
      const ny = e1z * e2x - e1x * e2z;
      if (nXZ < 0.25 * Math.hypot(nx, ny, nz)) continue;

      let hitCount = 0;
      let h0x = 0, h0z = 0, h1x = 0, h1z = 0;
      if ((ay <= planeY && by > planeY) || (by <= planeY && ay > planeY)) {
        const f = (planeY - ay) / (by - ay);
        h0x = ax + (bx - ax) * f;
        h0z = az + (bz - az) * f;
        hitCount = 1;
      }
      if ((by <= planeY && cy > planeY) || (cy <= planeY && by > planeY)) {
        const f = (planeY - by) / (cy - by);
        const px = bx + (cx - bx) * f;
        const pz = bz + (cz - bz) * f;
        if (hitCount === 0) { h0x = px; h0z = pz; } else { h1x = px; h1z = pz; }
        hitCount++;
      }
      if (hitCount < 2 && ((cy <= planeY && ay > planeY) || (ay <= planeY && cy > planeY))) {
        const f = (planeY - cy) / (ay - cy);
        const px = cx + (ax - cx) * f;
        const pz = cz + (az - cz) * f;
        if (hitCount === 0) { h0x = px; h0z = pz; } else { h1x = px; h1z = pz; }
        hitCount++;
      }
      if (hitCount < 2) continue;

      let sAx = h0x, sAz = h0z, sBx = h1x, sBz = h1z;
      const sdx = sBx - sAx;
      const sdz = sBz - sAz;
      if (sdx * sdx + sdz * sdz < 4e-4) continue;

      if (-sdz * nx + sdx * nz < 0.0) {
        const tx = sAx, tz = sAz;
        sAx = sBx; sAz = sBz;
        sBx = tx; sBz = tz;
      }
      segs.push({ ax: sAx, az: sAz, bx: sBx, bz: sBz, nx: nx / nXZ, nz: nz / nXZ });
    }

    if (m === 0 && targetChunkId >= 0 && ordered[0].name === `Manhattan_Buildings_Chunk_${targetChunkId}` && segs.length - meshSegStart >= 3) {
      break;
    }
  }

  return segs;
}

/**
 * Build true mesh-sliced thin horizontal concrete cross-section slab data for `bs` at `cutY`.
 * Returns `null` if no real building wall triangles are available (NEVER emits an unclipped box!).
 */
function sliceBuildingCrossSection(bs, cutY, chunkMeshes) {
  if (!chunkMeshes || chunkMeshes.length === 0) return null;

  const tryOffsets = [0.0, -0.25, -0.55, 0.25, 0.55];
  let bestPolyGroups = null;
  let bestSegments = null;
  let sliceY = cutY;
  let method = "earcut";

  for (let oi = 0; oi < tryOffsets.length; oi++) {
    const planeY = clamp(cutY + tryOffsets[oi], bs.baseY + 0.35, bs.origTopY - 0.15);
    const segs = collectWallSliceSegments(bs, planeY, chunkMeshes);
    if (segs.length < 3) continue;
    const loops = chainSegmentsToLoopsXZ(segs, SLAB_SNAP_TOL_M);
    const polyGroups = classifyLoopsToPolyGroups(loops);
    if (polyGroups.length > 0) {
      bestPolyGroups = polyGroups;
      bestSegments = segs;
      sliceY = planeY;
      break;
    }
    if (!bestSegments || segs.length > bestSegments.length) {
      bestSegments = segs;
      sliceY = planeY;
    }
  }

  let insetGroups = [];
  if (bestPolyGroups && bestPolyGroups.length > 0) {
    for (let gi = 0; gi < bestPolyGroups.length; gi++) {
      const pg = bestPolyGroups[gi];
      const inOuter = insetClosedRingXZ(pg.outer, SLAB_INSET_M, SLAB_MAX_MITER_M, pg.outer, pg.holes, false);
      if (!inOuter || inOuter.length < 3) continue;
      const inHoles = [];
      for (let hi = 0; hi < pg.holes.length; hi++) {
        const rawH = pg.holes[hi];
        const inH = insetClosedRingXZ(rawH, SLAB_INSET_M, SLAB_MAX_MITER_M, pg.outer, pg.holes, true);
        if (inH && inH.length >= 3) {
          let holeSafe = true;
          for (let k = 0; k < inH.length; k++) {
            if (!pointInRingXZ(inH[k][0], inH[k][1], inOuter)) {
              holeSafe = false;
              break;
            }
          }
          if (holeSafe) {
            inHoles.push(inH);
          } else {
            let origHoleSafe = true;
            for (let k = 0; k < rawH.length; k++) {
              if (!pointInRingXZ(rawH[k][0], rawH[k][1], inOuter)) {
                origHoleSafe = false;
                break;
              }
            }
            if (origHoleSafe) inHoles.push(rawH.map((p) => [p[0], p[1]]));
          }
        }
      }
      insetGroups.push({ outer: inOuter, holes: inHoles, origOuter: pg.outer, origHoles: pg.holes });
    }
  }

  if (insetGroups.length === 0 && bestSegments && bestSegments.length >= 2) {
    const scanRes = buildScanlineFallbackQuads(bestSegments, bs, SLAB_INSET_M);
    if (scanRes.insetQuads.length > 0) {
      method = "scanline";
      bestPolyGroups = scanRes.origQuads;
      insetGroups = scanRes.insetQuads.map((q, qi) => ({
        outer: q.outer,
        holes: [],
        origOuter: scanRes.origQuads[qi].outer,
        origHoles: [],
      }));
    }
  }

  if (insetGroups.length === 0) return null;

  const slabTopY = Math.max(bs.baseY + SLAB_THICKNESS_M + 0.10, cutY + SLAB_TOP_OFFSET_M);
  const slabBotY = slabTopY - SLAB_THICKNESS_M;
  const cosR = bs.cosRot;
  const sinR = bs.sinRot;

  const posList = [];
  const nrmList = [];
  const uvList = [];
  const colList = [];
  let totalArea = 0.0;
  let totalHoles = 0;
  let maxOverhang = 0.0;
  let minInset = Infinity;

  function toLocalUV(wx, wz) {
    const dx = wx - bs.cx;
    const dz = wz - bs.cz;
    const lx = dx * cosR + dz * sinR;
    const lz = -dx * sinR + dz * cosR;
    return [lx / 6.0, lz / 6.0];
  }

  function pushVert(x, y, z, nx, ny, nz, u, v, r, g, b) {
    posList.push(x, y, z);
    nrmList.push(nx, ny, nz);
    uvList.push(u, v);
    colList.push(r, g, b);
  }

  function evalSlabColor(wx, wz, origOuter, origHoles, isRimOrBottom) {
    if (isRimOrBottom) {
      const n = smoothNoise2D(wx * 0.45 + bs.cx * 0.1, wz * 0.45 + bs.cz * 0.1);
      const shade = 0.90 + (n - 0.5) * 0.16;
      return [SLAB_RIM_COL.r * shade, SLAB_RIM_COL.g * shade, SLAB_RIM_COL.b * shade];
    }
    const dOut = distToRingBoundaryXZ(wx, wz, origOuter);
    let dEdge = dOut;
    if (origHoles) {
      for (let h = 0; h < origHoles.length; h++) {
        const dH = distToRingBoundaryXZ(wx, wz, origHoles[h]);
        if (dH < dEdge) dEdge = dH;
      }
    }
    const edgeT = smoothstep(0.15, 2.2, dEdge);
    const n = smoothNoise2D(wx * 0.25 + 1.3, wz * 0.25 + 7.1);
    const t = clamp01(edgeT * 0.72 + n * 0.28);
    return [
      lerp(SLAB_DARK_COL.r, SLAB_LIGHT_COL.r, t),
      lerp(SLAB_DARK_COL.g, SLAB_LIGHT_COL.g, t),
      lerp(SLAB_DARK_COL.b, SLAB_LIGHT_COL.b, t),
    ];
  }

  for (let gi = 0; gi < insetGroups.length; gi++) {
    const ig = insetGroups[gi];
    totalHoles += ig.holes.length;

    for (let k = 0; k < ig.outer.length; k++) {
      const p = ig.outer[k];
      const ov = computePointOverhangXZ(p[0], p[1], bestPolyGroups);
      if (ov > maxOverhang) maxOverhang = ov;
      const d = distToRingBoundaryXZ(p[0], p[1], ig.origOuter);
      if (d < minInset) minInset = d;
    }
    for (let h = 0; h < ig.holes.length; h++) {
      const hr = ig.holes[h];
      for (let k = 0; k < hr.length; k++) {
        const p = hr[k];
        const ov = computePointOverhangXZ(p[0], p[1], bestPolyGroups);
        if (ov > maxOverhang) maxOverhang = ov;
        const d = distToRingBoundaryXZ(p[0], p[1], ig.origHoles[h]);
        if (d < minInset) minInset = d;
      }
    }

    const flat = [];
    const holeIndices = [];
    const pts = [];
    for (let i = 0; i < ig.outer.length; i++) {
      flat.push(ig.outer[i][0], ig.outer[i][1]);
      pts.push(ig.outer[i]);
    }
    for (let h = 0; h < ig.holes.length; h++) {
      holeIndices.push(flat.length / 2);
      const hr = ig.holes[h];
      for (let i = 0; i < hr.length; i++) {
        flat.push(hr[i][0], hr[i][1]);
        pts.push(hr[i]);
      }
    }

    const triIdx = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined, 2);
    for (let ti = 0; ti + 2 < triIdx.length; ti += 3) {
      let a = pts[triIdx[ti]];
      let b = pts[triIdx[ti + 1]];
      let c = pts[triIdx[ti + 2]];
      if (!a || !b || !c) continue;
      const crossY = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      const area = Math.abs(crossY) * 0.5;
      if (area < 1e-4) continue;
      if (crossY < 0.0) {
        const tmp = b; b = c; c = tmp;
      }

      const mx = (a[0] + b[0] + c[0]) / 3.0;
      const mz = (a[1] + b[1] + c[1]) / 3.0;
      if (!pointInPolyWithHolesXZ(mx, mz, ig.origOuter, ig.origHoles)) continue;
      totalArea += area;

      const uvA = toLocalUV(a[0], a[1]);
      const uvB = toLocalUV(b[0], b[1]);
      const uvC = toLocalUV(c[0], c[1]);
      const cA = evalSlabColor(a[0], a[1], ig.origOuter, ig.origHoles, false);
      const cB = evalSlabColor(b[0], b[1], ig.origOuter, ig.origHoles, false);
      const cC = evalSlabColor(c[0], c[1], ig.origOuter, ig.origHoles, false);

      pushVert(a[0], slabTopY, a[1], 0, 1, 0, uvA[0], uvA[1], cA[0], cA[1], cA[2]);
      pushVert(b[0], slabTopY, b[1], 0, 1, 0, uvB[0], uvB[1], cB[0], cB[1], cB[2]);
      pushVert(c[0], slabTopY, c[1], 0, 1, 0, uvC[0], uvC[1], cC[0], cC[1], cC[2]);

      const bCol = evalSlabColor(mx, mz, ig.origOuter, ig.origHoles, true);
      pushVert(a[0], slabBotY, a[1], 0, -1, 0, uvA[0], uvA[1], bCol[0], bCol[1], bCol[2]);
      pushVert(c[0], slabBotY, c[1], 0, -1, 0, uvC[0], uvC[1], bCol[0], bCol[1], bCol[2]);
      pushVert(b[0], slabBotY, b[1], 0, -1, 0, uvB[0], uvB[1], bCol[0], bCol[1], bCol[2]);
    }

    const rimRings = [ig.outer, ...ig.holes];
    for (let rr = 0; rr < rimRings.length; rr++) {
      const ring = rimRings[rr];
      const rn = ring.length;
      for (let i = 0; i < rn; i++) {
        const p0 = ring[i];
        const p1 = ring[(i + 1) % rn];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz);
        if (len < 1e-3) continue;
        const rnx = -dz / len;
        const rnz = dx / len;
        const uLen = len / 6.0;
        const vRim = SLAB_THICKNESS_M / 6.0;
        const rc = evalSlabColor(0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), ig.origOuter, ig.origHoles, true);

        pushVert(p0[0], slabBotY, p0[1], rnx, 0, rnz, 0, 0, rc[0], rc[1], rc[2]);
        pushVert(p1[0], slabBotY, p1[1], rnx, 0, rnz, uLen, 0, rc[0], rc[1], rc[2]);
        pushVert(p1[0], slabTopY, p1[1], rnx, 0, rnz, uLen, vRim, rc[0], rc[1], rc[2]);

        pushVert(p0[0], slabBotY, p0[1], rnx, 0, rnz, 0, 0, rc[0], rc[1], rc[2]);
        pushVert(p1[0], slabTopY, p1[1], rnx, 0, rnz, uLen, vRim, rc[0], rc[1], rc[2]);
        pushVert(p0[0], slabTopY, p0[1], rnx, 0, rnz, 0, vRim, rc[0], rc[1], rc[2]);
      }
    }
  }

  const vertCount = Math.floor(posList.length / 3);
  if (vertCount < 3 || totalArea < 0.2) return null;

  return {
    bin: bs.bin,
    cutY,
    sliceY,
    slabTopY,
    slabBotY,
    method,
    loops: insetGroups.length,
    holes: totalHoles,
    vertCount,
    triCount: Math.floor(vertCount / 3),
    areaM2: totalArea,
    initialMaxOverhangM: maxOverhang,
    minInsetM: Number.isFinite(minInset) ? minInset : 0.0,
    auditPolyGroups: bestPolyGroups,
    origPos: new Float32Array(posList),
    origNrm: new Float32Array(nrmList),
    uv: new Float32Array(uvList),
    col: new Float32Array(colList),
  };
}

// ============================================================================
// 3. CLEAN SHELL-BLAST & MULTI-HEIGHT SECTIONAL 3D TOPPLING ENGINE FACTORY
// ============================================================================

export function createBuildingDestructionSystem(options = {}) {
  let buildingMat = options.buildingMat || null;
  let onChunkDamaged = typeof options.onChunkDamaged === "function" ? options.onChunkDamaged : null;
  const upgradedChunkIds = new Set();
  function setOnChunkDamaged(fn) {
    onChunkDamaged = typeof fn === "function" ? fn : null;
  }
  function notifyChunkDamaged(chunkId) {
    if (!Number.isFinite(chunkId) || upgradedChunkIds.has(chunkId)) return;
    upgradedChunkIds.add(chunkId);
    if (typeof onChunkDamaged === "function") onChunkDamaged(chunkId);
  }
  let streetSystemRef = options.streetSystem || null;
  let explicitChunkMeshes = Array.isArray(options.buildingChunkMeshes) ? options.buildingChunkMeshes.slice() : null;
  let discoveredChunkMeshes = null;
  const sampleTerrain = typeof options.sampleTerrain === "function" ? options.sampleTerrain : () => 0;
  const audio = options.audio || null;
  const onCameraShake = typeof options.onCameraShake === "function" ? options.onCameraShake : null;
  let onBuildingToppled = typeof options.onBuildingToppled === "function" ? options.onBuildingToppled : null;
  const toppledAwardedKeys = new Set();

  function setOnBuildingToppled(fn) {
    onBuildingToppled = typeof fn === "function" ? fn : null;
  }

  function notifyBuildingToppledOnce(bin, x, z, height, stage) {
    const key = `${bin}:${stage}`;
    if (toppledAwardedKeys.has(key)) return;
    toppledAwardedKeys.add(key);
    if (onBuildingToppled) {
      try {
        onBuildingToppled({ bin, x, z, height, stage });
      } catch (_) {}
    }
  }

  const group = new THREE.Group();
  group.name = "NYC_Building_Destruction_VFX";

  const rng = makePrng(0x2026c13d);

  // Pre-allocated scratch math objects (STRICT 0 per-frame GC!)
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _quatTmp = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _mat4 = new THREE.Matrix4();
  const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);
  const _col = new THREE.Color();
  const _whiteCol = new THREE.Color(0xffffff);
  const _hitVec = new THREE.Vector3();
  const _normalVec = new THREE.Vector3();
  const _tmpA = new THREE.Vector3();
  const _tmpB = new THREE.Vector3();
  const _camPosVec = new THREE.Vector3();
  const _camRight = new THREE.Vector3(1, 0, 0);
  const _camUp = new THREE.Vector3(0, 1, 0);
  const _camFwd = new THREE.Vector3(0, 0, -1);
  const _fxRight = new THREE.Vector3();
  const _fxUp = new THREE.Vector3();
  const _fxFwd = new THREE.Vector3();
  const _warmDir = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const _worldRightFallback = new THREE.Vector3(1, 0, 0);

  // --------------------------------------------------------------------------
  // A. BUILDING CATALOG (44,544 NYD1 BUILDINGS) & 100m 2D SPATIAL HASH GRID
  // --------------------------------------------------------------------------
  let bldgCount = 0;
  let heroCount = 0;
  let bBin = new Int32Array(0);
  let bCx = new Float32Array(0);
  let bCz = new Float32Array(0);
  let bHalfW = new Float32Array(0);
  let bHalfD = new Float32Array(0);
  let bCos = new Float32Array(0);
  let bSin = new Float32Array(0);
  let bBaseY = new Float32Array(0);
  let bTopY = new Float32Array(0);
  let bCurrentTopY = new Float32Array(0);
  let bR = new Float32Array(0);
  let bG = new Float32Array(0);
  let bB = new Float32Array(0);
  let bStyle = new Uint8Array(0);
  let bChunk = new Int16Array(0);
  let bSeed01 = new Float32Array(0);
  let bFlags = new Uint8Array(0);
  let bHp = new Float32Array(0);
  let bStage = new Uint8Array(0); // 0=intact, 1=damaged, 2=toppling, 3=collapsed
  let bHitCount = new Uint16Array(0);
  const bNames = new Map();
  const bHeroObjects = new Map();
  const binToIdx = new Map();

  const bucketHead = new Int32Array(HASH_BUCKETS);
  bucketHead.fill(-1);
  let hashEntryIdx = new Int32Array(0);
  let hashEntryNext = new Int32Array(0);
  let hashEntryCount = 0;
  let hashCapacity = 0;

  // Dedicated 40m 2D spatial grid for zero-GC <0.05ms DDA `raycastBuildings()`
  let rayMinGx = 0;
  let rayMaxGx = -1;
  let rayMinGz = 0;
  let rayMaxGz = -1;
  let rayGridW = 0;
  let rayGridH = 0;
  let rayMinX = 0;
  let rayMaxX = 0;
  let rayMinZ = 0;
  let rayMaxZ = 0;
  let rayCellHead = new Int32Array(0);
  let rayEntryIdx = new Int32Array(0);
  let rayEntryNext = new Int32Array(0);
  let rayEntryCount = 0;
  let rayEntryCap = 0;
  let rayStamp = new Uint32Array(0);
  let rayQuerySeq = 1;
  let rayGridDirty = true;

  // Reusable zero-GC scratch result for `raycastBuildings()`
  const _rayOrigScratch = new THREE.Vector3();
  const _rayDirScratch = new THREE.Vector3();
  const _rayToppleOrig = new THREE.Vector3();
  const _rayToppleDir = new THREE.Vector3();
  const _rayToppleNrm = new THREE.Vector3();
  const _rayHitOut = {
    hit: false,
    dist: Infinity,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    bin: 0,
    isHero: false,
  };

  let loadedChunkBuildings = 0;
  let syntheticBinSeq = 90000001;

  function ensureRayEntryCapacity(needed) {
    if (needed <= rayEntryCap) return;
    const nextCap = Math.max(needed + 2048, rayEntryCap * 2, 65536);
    const nIdx = new Int32Array(nextCap);
    const nNext = new Int32Array(nextCap);
    if (rayEntryCount > 0) {
      nIdx.set(rayEntryIdx.subarray(0, rayEntryCount));
      nNext.set(rayEntryNext.subarray(0, rayEntryCount));
    }
    rayEntryIdx = nIdx;
    rayEntryNext = nNext;
    rayEntryCap = nextCap;
  }

  function rebuildRayGrid() {
    rayGridDirty = false;
    rayEntryCount = 0;
    if (bldgCount === 0) {
      rayGridW = 0;
      rayGridH = 0;
      return;
    }

    if (rayStamp.length < bldgCount) {
      rayStamp = new Uint32Array(bldgCount + 256);
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < bldgCount; i++) {
      const cx = bCx[i];
      const cz = bCz[i];
      const cA = Math.abs(bCos[i]);
      const sA = Math.abs(bSin[i]);
      const ex = bHalfW[i] * cA + bHalfD[i] * sA;
      const ez = bHalfW[i] * sA + bHalfD[i] * cA;
      if (cx - ex < minX) minX = cx - ex;
      if (cx + ex > maxX) maxX = cx + ex;
      if (cz - ez < minZ) minZ = cz - ez;
      if (cz + ez > maxZ) maxZ = cz + ez;
    }

    rayMinGx = Math.floor((minX - 80.0) * INV_RAY_CELL);
    rayMaxGx = Math.floor((maxX + 80.0) * INV_RAY_CELL);
    rayMinGz = Math.floor((minZ - 80.0) * INV_RAY_CELL);
    rayMaxGz = Math.floor((maxZ + 80.0) * INV_RAY_CELL);
    rayGridW = Math.max(1, rayMaxGx - rayMinGx + 1);
    rayGridH = Math.max(1, rayMaxGz - rayMinGz + 1);

    // Safety cap on dense grid memory (Manhattan 7km x 22km @ 40m = ~96k cells << 262k cap)
    if (rayGridW * rayGridH > MAX_RAY_GRID_CELLS) {
      rayGridW = Math.min(rayGridW, 512);
      rayGridH = Math.min(rayGridH, 512);
      rayMaxGx = rayMinGx + rayGridW - 1;
      rayMaxGz = rayMinGz + rayGridH - 1;
    }

    rayMinX = rayMinGx * RAY_CELL;
    rayMaxX = (rayMaxGx + 1) * RAY_CELL;
    rayMinZ = rayMinGz * RAY_CELL;
    rayMaxZ = (rayMaxGz + 1) * RAY_CELL;

    const totalCells = rayGridW * rayGridH;
    if (rayCellHead.length < totalCells) {
      rayCellHead = new Int32Array(totalCells);
    }
    rayCellHead.fill(-1, 0, totalCells);

    for (let i = 0; i < bldgCount; i++) {
      const cx = bCx[i];
      const cz = bCz[i];
      const cA = Math.abs(bCos[i]);
      const sA = Math.abs(bSin[i]);
      const ex = bHalfW[i] * cA + bHalfD[i] * sA + 0.5;
      const ez = bHalfW[i] * sA + bHalfD[i] * cA + 0.5;
      const gx0 = clamp(Math.floor((cx - ex) * INV_RAY_CELL), rayMinGx, rayMaxGx);
      const gx1 = clamp(Math.floor((cx + ex) * INV_RAY_CELL), rayMinGx, rayMaxGx);
      const gz0 = clamp(Math.floor((cz - ez) * INV_RAY_CELL), rayMinGz, rayMaxGz);
      const gz1 = clamp(Math.floor((cz + ez) * INV_RAY_CELL), rayMinGz, rayMaxGz);
      ensureRayEntryCapacity(rayEntryCount + (gx1 - gx0 + 1) * (gz1 - gz0 + 1));

      for (let gz = gz0; gz <= gz1; gz++) {
        const rowOff = (gz - rayMinGz) * rayGridW;
        for (let gx = gx0; gx <= gx1; gx++) {
          const cellIdx = rowOff + (gx - rayMinGx);
          const e = rayEntryCount++;
          rayEntryIdx[e] = i;
          rayEntryNext[e] = rayCellHead[cellIdx];
          rayCellHead[cellIdx] = e;
        }
      }
    }
  }

  function ensureHashCapacity(needed) {
    if (needed <= hashCapacity) return;
    const nextCap = Math.max(needed + 1024, hashCapacity * 2, 16384);
    const nIdx = new Int32Array(nextCap);
    const nNext = new Int32Array(nextCap);
    if (hashEntryCount > 0) {
      nIdx.set(hashEntryIdx.subarray(0, hashEntryCount));
      nNext.set(hashEntryNext.subarray(0, hashEntryCount));
    }
    hashEntryIdx = nIdx;
    hashEntryNext = nNext;
    hashCapacity = nextCap;
  }

  function insertBuildingIntoHash(idx) {
    const cx = bCx[idx];
    const cz = bCz[idx];
    const rad = Math.hypot(bHalfW[idx], bHalfD[idx]);
    const x0 = Math.floor((cx - rad) * INV_GRID);
    const x1 = Math.floor((cx + rad) * INV_GRID);
    const z0 = Math.floor((cz - rad) * INV_GRID);
    const z1 = Math.floor((cz + rad) * INV_GRID);
    ensureHashCapacity(hashEntryCount + (x1 - x0 + 1) * (z1 - z0 + 1));

    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const h = hashCell(gx, gz);
        const e = hashEntryCount++;
        hashEntryIdx[e] = idx;
        hashEntryNext[e] = bucketHead[h];
        bucketHead[h] = e;
      }
    }
  }

  function rebuildSpatialHash() {
    bucketHead.fill(-1);
    hashEntryCount = 0;
    for (let i = 0; i < bldgCount; i++) {
      insertBuildingIntoHash(i);
    }
    rebuildRayGrid();
  }

  function allocateBuildingArrays(totalCap) {
    const oBin = bBin;
    const oCx = bCx;
    const oCz = bCz;
    const oHW = bHalfW;
    const oHD = bHalfD;
    const oCos = bCos;
    const oSin = bSin;
    const oBY = bBaseY;
    const oTY = bTopY;
    const oCTY = bCurrentTopY;
    const oR = bR;
    const oG = bG;
    const oB = bB;
    const oStyle = bStyle;
    const oChunk = bChunk;
    const oSeed01 = bSeed01;
    const oFlags = bFlags;
    const oHp = bHp;
    const oStage = bStage;
    const oHits = bHitCount;

    bBin = new Int32Array(totalCap);
    bCx = new Float32Array(totalCap);
    bCz = new Float32Array(totalCap);
    bHalfW = new Float32Array(totalCap);
    bHalfD = new Float32Array(totalCap);
    bCos = new Float32Array(totalCap);
    bSin = new Float32Array(totalCap);
    bBaseY = new Float32Array(totalCap);
    bTopY = new Float32Array(totalCap);
    bCurrentTopY = new Float32Array(totalCap);
    bR = new Float32Array(totalCap);
    bG = new Float32Array(totalCap);
    bB = new Float32Array(totalCap);
    bStyle = new Uint8Array(totalCap);
    bChunk = new Int16Array(totalCap);
    bSeed01 = new Float32Array(totalCap);
    bFlags = new Uint8Array(totalCap);
    bHp = new Float32Array(totalCap);
    bStage = new Uint8Array(totalCap);
    bHitCount = new Uint16Array(totalCap);

    if (bldgCount > 0) {
      bBin.set(oBin.subarray(0, bldgCount));
      bCx.set(oCx.subarray(0, bldgCount));
      bCz.set(oCz.subarray(0, bldgCount));
      bHalfW.set(oHW.subarray(0, bldgCount));
      bHalfD.set(oHD.subarray(0, bldgCount));
      bCos.set(oCos.subarray(0, bldgCount));
      bSin.set(oSin.subarray(0, bldgCount));
      bBaseY.set(oBY.subarray(0, bldgCount));
      bTopY.set(oTY.subarray(0, bldgCount));
      bCurrentTopY.set(oCTY.subarray(0, bldgCount));
      bR.set(oR.subarray(0, bldgCount));
      bG.set(oG.subarray(0, bldgCount));
      bB.set(oB.subarray(0, bldgCount));
      bStyle.set(oStyle.subarray(0, bldgCount));
      bChunk.set(oChunk.subarray(0, bldgCount));
      bSeed01.set(oSeed01.subarray(0, bldgCount));
      bFlags.set(oFlags.subarray(0, bldgCount));
      bHp.set(oHp.subarray(0, bldgCount));
      bStage.set(oStage.subarray(0, bldgCount));
      bHitCount.set(oHits.subarray(0, bldgCount));
    }
  }

  function safeSampleTerrain(x, z, fallbackY = 0) {
    const v = sampleTerrain(x, z);
    return Number.isFinite(v) ? v : fallbackY;
  }

  function loadDestructBuffer(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 16) {
      return { loaded: false, count: 0, error: "Buffer too small" };
    }
    const header = new Uint32Array(arrayBuffer, 0, 4);
    const magic = header[0];
    const count = header[1];
    const stride = header[2];
    if (magic !== NYD1_MAGIC || stride < 14 || count === 0) {
      return {
        loaded: false,
        count: 0,
        error: `Invalid NYD1 header (magic=0x${magic.toString(16)}, stride=${stride}, count=${count})`,
      };
    }
    const neededBytes = 16 + count * stride * 4;
    if (arrayBuffer.byteLength < neededBytes) {
      return { loaded: false, count: 0, error: "Truncated NYD1 payload" };
    }

    const hasSeed01 = stride >= 15;
    const floats = new Float32Array(arrayBuffer, 16, count * stride);

    const savedHeroes = [];
    for (let i = 0; i < bldgCount; i++) {
      if (bFlags[i] & FLAG_HERO) {
        savedHeroes.push({
          bin: bBin[i],
          cx: bCx[i],
          cz: bCz[i],
          halfW: bHalfW[i],
          halfD: bHalfD[i],
          cos: bCos[i],
          sin: bSin[i],
          baseY: bBaseY[i],
          topY: bTopY[i],
          style: bStyle[i],
          r: bR[i],
          g: bG[i],
          b: bB[i],
          name: bNames.get(i) || "",
          heroObj: bHeroObjects.get(i) || null,
        });
      }
    }

    bldgCount = 0;
    heroCount = 0;
    binToIdx.clear();
    bNames.clear();
    bHeroObjects.clear();

    allocateBuildingArrays(count + savedHeroes.length + 128);

    for (let i = 0; i < count; i++) {
      const o = i * stride;
      const rawBin = Math.round(floats[o]);
      const cx = floats[o + 1];
      const cz = floats[o + 2];
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;

      let bin = rawBin > 0 ? rawBin : syntheticBinSeq++;
      while (binToIdx.has(bin)) bin = syntheticBinSeq++;

      const hw = clamp(Number.isFinite(floats[o + 3]) ? floats[o + 3] : 8.0, 2.0, 260.0);
      const hd = clamp(Number.isFinite(floats[o + 4]) ? floats[o + 4] : 8.0, 2.0, 260.0);
      let cR = Number.isFinite(floats[o + 5]) ? floats[o + 5] : 1.0;
      let sR = Number.isFinite(floats[o + 6]) ? floats[o + 6] : 0.0;
      const len = Math.hypot(cR, sR);
      if (len > 1e-4) {
        cR /= len;
        sR /= len;
      } else {
        cR = 1.0;
        sR = 0.0;
      }

      const baseY = Number.isFinite(floats[o + 7]) ? floats[o + 7] : safeSampleTerrain(cx, cz, 0);
      const topY = Number.isFinite(floats[o + 8]) ? Math.max(baseY + 4.0, floats[o + 8]) : baseY + 18.0;
      const styleId = clamp(Math.round(floats[o + 9] || 0), 0, 15);
      const fb = STYLE_FALLBACK_RGB[styleId];
      const r01 = Number.isFinite(floats[o + 10]) ? clamp01(floats[o + 10]) : fb[0];
      const g01 = Number.isFinite(floats[o + 11]) ? clamp01(floats[o + 11]) : fb[1];
      const b01 = Number.isFinite(floats[o + 12]) ? clamp01(floats[o + 12]) : fb[2];
      const chunkId = Number.isFinite(floats[o + 13]) ? Math.round(floats[o + 13]) : 0;
      const rawSeed = hasSeed01 ? floats[o + 14] : -1.0;
      const seed01 = hasSeed01 && Number.isFinite(rawSeed) && rawSeed >= 0.0 ? clamp01(rawSeed) : -1.0;

      const idx = bldgCount++;
      bBin[idx] = bin;
      bCx[idx] = cx;
      bCz[idx] = cz;
      bHalfW[idx] = hw;
      bHalfD[idx] = hd;
      bCos[idx] = cR;
      bSin[idx] = sR;
      bBaseY[idx] = baseY;
      bTopY[idx] = topY;
      bCurrentTopY[idx] = topY;
      bR[idx] = r01;
      bG[idx] = g01;
      bB[idx] = b01;
      bStyle[idx] = styleId;
      bChunk[idx] = chunkId;
      bSeed01[idx] = seed01;
      bFlags[idx] = 0;
      bHp[idx] = 100.0;
      bStage[idx] = 0;
      bHitCount[idx] = 0;
      binToIdx.set(bin, idx);
    }

    loadedChunkBuildings = bldgCount;

    for (let i = 0; i < savedHeroes.length; i++) {
      const h = savedHeroes[i];
      if (binToIdx.has(h.bin)) {
        const exIdx = binToIdx.get(h.bin);
        if (!(bFlags[exIdx] & FLAG_HERO)) {
          bFlags[exIdx] |= FLAG_HERO;
          heroCount++;
        }
        if (h.name) bNames.set(exIdx, h.name);
        if (h.heroObj) bHeroObjects.set(exIdx, h.heroObj);
        continue;
      }
      const idx = bldgCount++;
      bBin[idx] = h.bin;
      bCx[idx] = h.cx;
      bCz[idx] = h.cz;
      bHalfW[idx] = h.halfW;
      bHalfD[idx] = h.halfD;
      bCos[idx] = h.cos;
      bSin[idx] = h.sin;
      bBaseY[idx] = h.baseY;
      bTopY[idx] = h.topY;
      bCurrentTopY[idx] = h.topY;
      bR[idx] = h.r;
      bG[idx] = h.g;
      bB[idx] = h.b;
      bStyle[idx] = h.style;
      bChunk[idx] = -1;
      bSeed01[idx] = -1.0;
      bFlags[idx] = FLAG_HERO;
      bHp[idx] = 100.0;
      bStage[idx] = 0;
      bHitCount[idx] = 0;
      if (h.name) bNames.set(idx, h.name);
      if (h.heroObj) bHeroObjects.set(idx, h.heroObj);
      binToIdx.set(h.bin, idx);
      heroCount++;
    }

    rebuildSpatialHash();
    return { loaded: true, count: loadedChunkBuildings, totalIndexed: bldgCount, source: "nyd1" };
  }

  function loadFromFallbackIndex(fallbackIndex, fallbackMeta) {
    if (!fallbackIndex || fallbackIndex.length < 6) {
      return { loaded: false, count: 0, source: "none" };
    }
    const count = Math.floor(fallbackIndex.length / 6);
    const gridAngle = (-28.9 * Math.PI) / 180;
    const cDef = Math.cos(gridAngle);
    const sDef = Math.sin(gridAngle);

    const buf = new ArrayBuffer(16 + count * NYD1_STRIDE * 4);
    const hdr = new Uint32Array(buf, 0, 4);
    hdr[0] = NYD1_MAGIC;
    hdr[1] = count;
    hdr[2] = NYD1_STRIDE;
    hdr[3] = 0;
    const f = new Float32Array(buf, 16, count * NYD1_STRIDE);

    for (let i = 0; i < count; i++) {
      const cx = fallbackIndex[i * 6];
      const cz = fallbackIndex[i * 6 + 1];
      const rad = fallbackIndex[i * 6 + 2];
      const baseY = fallbackIndex[i * 6 + 3];
      const topY = fallbackIndex[i * 6 + 4];
      const metaIdx = Math.round(fallbackIndex[i * 6 + 5]);
      const m = fallbackMeta && fallbackMeta[metaIdx];
      const bin = m && m[0] > 0 ? m[0] : syntheticBinSeq++;
      const styleId = m ? clamp(Math.round(m[7] || 0), 0, 15) : 15;
      const rgb = STYLE_FALLBACK_RGB[styleId];
      const half = clamp(rad * 0.72, 3.0, 180.0);

      const o = i * NYD1_STRIDE;
      f[o] = bin;
      f[o + 1] = cx;
      f[o + 2] = cz;
      f[o + 3] = half;
      f[o + 4] = half;
      f[o + 5] = cDef;
      f[o + 6] = sDef;
      f[o + 7] = baseY;
      f[o + 8] = topY;
      f[o + 9] = styleId;
      f[o + 10] = rgb[0];
      f[o + 11] = rgb[1];
      f[o + 12] = rgb[2];
      f[o + 13] = 0;
      f[o + 14] = -1.0;
    }
    const res = loadDestructBuffer(buf);
    res.source = "fallback_index";
    return res;
  }

  async function loadDestructData(url = "/data/buildings_destruct.bin", fallbackIndex = null, fallbackMeta = null) {
    if (typeof globalThis.fetch === "function" && url) {
      try {
        const resp = await globalThis.fetch(url);
        if (resp && resp.ok) {
          const buf = await resp.arrayBuffer();
          const res = loadDestructBuffer(buf);
          if (res.loaded) return res;
        }
      } catch {
        // Fall through to legacy index
      }
    }
    if (fallbackIndex) return loadFromFallbackIndex(fallbackIndex, fallbackMeta);
    return { loaded: false, count: 0, source: "none" };
  }

  function registerHeroLandmarks(heroRecords, heroGroup = null) {
    if (!Array.isArray(heroRecords) || heroRecords.length === 0) return 0;

    const dedicatedByName = new Map();
    const dedicatedByBin = new Map();
    if (heroGroup && typeof heroGroup.traverse === "function") {
      heroGroup.traverse((obj) => {
        if (!obj || obj === heroGroup) return;
        const n = obj.name || "";
        if (!n || n.startsWith("HeroZone_") || n.includes("_Mega") || n === "Hero_Landmark_Street_Details") return;
        if (obj.parent && (obj.parent === heroGroup || (obj.parent.name && obj.parent.name.startsWith("HeroZone_")))) {
          if (!dedicatedByName.has(n)) dedicatedByName.set(n, obj);
          const hb = obj.userData && obj.userData.heroBin;
          if (hb > 0 && !dedicatedByBin.has(hb)) dedicatedByBin.set(hb, obj);
        }
      });
    }

    const neededCap = bldgCount + heroRecords.length + 16;
    if (neededCap > bBin.length) allocateBuildingArrays(neededCap);

    let added = 0;
    for (let i = 0; i < heroRecords.length; i++) {
      const rec = heroRecords[i];
      if (!rec) continue;
      const bc = rec.boundsCenter || rec.center || rec;
      const cx = Number(bc.x ?? rec.cx);
      const cz = Number(bc.z ?? rec.cz);
      if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;

      let bin = Number(rec.heroBin || rec.bin || 0);
      if (!Number.isFinite(bin) || bin <= 0) bin = syntheticBinSeq++;
      bin = Math.round(bin);

      if (binToIdx.has(bin)) {
        const exIdx = binToIdx.get(bin);
        if (!(bFlags[exIdx] & FLAG_HERO)) {
          bFlags[exIdx] |= FLAG_HERO;
          heroCount++;
        }
        if (rec.heroName || rec.name) bNames.set(exIdx, rec.heroName || rec.name);
        const ded = dedicatedByBin.get(bin) || (rec.name && dedicatedByName.get(rec.name)) || null;
        if (ded) bHeroObjects.set(exIdx, ded);
        continue;
      }

      const bbox = rec.bbox;
      let halfW = clamp(Number(rec.boundsRadius || rec.rad || 22) * 0.72, 4.0, 150.0);
      let halfD = halfW;
      let baseY = safeSampleTerrain(cx, cz, 0);
      let topY = baseY + clamp(Number(rec.heightM || 65), 10.0, 560.0);
      let useCx = cx;
      let useCz = cz;

      if (bbox && Number.isFinite(bbox.minX) && Number.isFinite(bbox.maxX)) {
        useCx = 0.5 * (bbox.minX + bbox.maxX);
        useCz = 0.5 * (bbox.minZ + bbox.maxZ);
        halfW = clamp(0.5 * (bbox.maxX - bbox.minX), 4.0, 180.0);
        halfD = clamp(0.5 * (bbox.maxZ - bbox.minZ), 4.0, 180.0);
        if (Number.isFinite(bbox.minY)) baseY = bbox.minY;
        if (Number.isFinite(bbox.maxY)) topY = Math.max(baseY + 8.0, bbox.maxY);
      }

      const styleId = clamp(Math.round(rec.style ?? 11), 0, 15);
      const rgb = STYLE_FALLBACK_RGB[styleId];
      const idx = bldgCount++;
      bBin[idx] = bin;
      bCx[idx] = useCx;
      bCz[idx] = useCz;
      bHalfW[idx] = halfW;
      bHalfD[idx] = halfD;
      bCos[idx] = 1.0;
      bSin[idx] = 0.0;
      bBaseY[idx] = baseY;
      bTopY[idx] = topY;
      bCurrentTopY[idx] = topY;
      bR[idx] = rgb[0];
      bG[idx] = rgb[1];
      bB[idx] = rgb[2];
      bStyle[idx] = styleId;
      bChunk[idx] = -1;
      bSeed01[idx] = -1.0;
      bFlags[idx] = FLAG_HERO;
      bHp[idx] = 100.0;
      bStage[idx] = 0;
      bHitCount[idx] = 0;

      bNames.set(idx, rec.heroName || rec.name || `Hero #${bin}`);
      const ded = dedicatedByBin.get(bin) || (rec.name && dedicatedByName.get(rec.name)) || null;
      if (ded) bHeroObjects.set(idx, ded);

      binToIdx.set(bin, idx);
      insertBuildingIntoHash(idx);
      heroCount++;
      added++;
    }
    if (added > 0) rayGridDirty = true;
    return added;
  }

  function findBuildingAt(x, y, z, maxDist = 26.0) {
    if (bldgCount === 0) return -1;
    const gx0 = Math.floor(x * INV_GRID);
    const gz0 = Math.floor(z * INV_GRID);

    let bestIdx = -1;
    let bestScore = maxDist;
    const hasY = Number.isFinite(y);

    for (let dxCell = -1; dxCell <= 1; dxCell++) {
      for (let dzCell = -1; dzCell <= 1; dzCell++) {
        let e = bucketHead[hashCell(gx0 + dxCell, gz0 + dzCell)];
        while (e !== -1) {
          const idx = hashEntryIdx[e];
          e = hashEntryNext[e];

          const dx = x - bCx[idx];
          const dz = z - bCz[idx];
          const cR = bCos[idx];
          const sR = bSin[idx];
          const lx = dx * cR + dz * sR;
          const lz = -dx * sR + dz * cR;
          const ex = Math.max(0.0, Math.abs(lx) - bHalfW[idx]);
          const ez = Math.max(0.0, Math.abs(lz) - bHalfD[idx]);
          const dist = Math.hypot(ex, ez);

          if (dist <= bestScore) {
            let vPen = 0.0;
            if (hasY) {
              const effTopY = bCurrentTopY[idx];
              if (y > effTopY + 8.0) vPen = (y - (effTopY + 8.0)) * 0.25;
              else if (y < bBaseY[idx] - 6.0) vPen = (bBaseY[idx] - 6.0 - y) * 0.25;
            }
            const score = dist + vPen + (dist < 0.001 ? Math.hypot(lx, lz) * 1e-4 : 0.0);
            if (score < bestScore) {
              bestScore = score;
              bestIdx = idx;
            }
          }
        }
      }
    }
    return bestIdx;
  }

  // --------------------------------------------------------------------------
  // B. 4 PRE-ALLOCATED GPU VFX POOLS (<= 4 VFX DCs, 0 IDLE DCs!) + SECTIONAL POOLS (0 IDLE DCs!)
  // --------------------------------------------------------------------------

  // --- DC #1: Faceted Stone/Brick/Concrete Crumble Chunks (6,144 slots, 0.12-0.72m) ---
  const { map: chunkAlbedoMap, bumpMap: chunkBumpMap } = createStoneChunkTextures(128);
  const chunkGeo = buildCrumbleChunkGeometry();
  const chunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: chunkAlbedoMap,
    bumpMap: chunkBumpMap,
    bumpScale: 0.085,
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.85,
  });
  const chunkMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, MAX_CRUMBLE_CHUNKS);
  chunkMesh.name = "BuildingDestruction_CrumbleChunks";
  chunkMesh.castShadow = true;
  chunkMesh.receiveShadow = true;
  chunkMesh.frustumCulled = false;
  chunkMesh.visible = false;
  chunkMesh.count = 0;
  chunkMesh.setColorAt(0, _whiteCol);
  group.add(chunkMesh);

  const chBin = new Int32Array(MAX_CRUMBLE_CHUNKS);
  const chX = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chY = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chZ = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chVx = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chVy = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chVz = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chRx = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chRy = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chRz = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chAvx = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chAvy = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chAvz = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chSx = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chSy = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chSz = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chCr = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chCg = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chCb = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chGroundY = new Float32Array(MAX_CRUMBLE_CHUNKS);
  const chSettled = new Uint8Array(MAX_CRUMBLE_CHUNKS);
  const chRubbleDone = new Uint8Array(MAX_CRUMBLE_CHUNKS);
  const chAge = new Float32Array(MAX_CRUMBLE_CHUNKS);
  let activeChunks = 0;
  let chunkMatrixDirty = false;
  let chunkColorDirty = false;

  // --- DC #2: Dense Particle Disintegration Cloud (3,072 slots: glass shards, concrete dust grains & sparks) ---
  const particleGeo = new THREE.OctahedronGeometry(0.5, 0);
  const particleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.44,
    envMapIntensity: 1.45,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLE_CRUMBLE);
  particleMesh.name = "BuildingDestruction_ParticleCrumble";
  particleMesh.castShadow = false;
  particleMesh.receiveShadow = false;
  particleMesh.frustumCulled = false;
  particleMesh.visible = false;
  particleMesh.count = 0;
  particleMesh.setColorAt(0, _whiteCol);
  group.add(particleMesh);

  const ptX = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptY = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptZ = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptVx = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptVy = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptVz = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptRx = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptRy = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptRz = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptAvx = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptAvy = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptAvz = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptSx = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptSy = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptSz = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptLife = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptMaxLife = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptGroundY = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptDrag = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptGravScale = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptSettled = new Uint8Array(MAX_PARTICLE_CRUMBLE);
  const ptCr = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptCg = new Float32Array(MAX_PARTICLE_CRUMBLE);
  const ptCb = new Float32Array(MAX_PARTICLE_CRUMBLE);
  let activeParticles = 0;
  let particleCursor = 0;
  let particleMatrixDirty = false;
  let particleColorDirty = false;

  // --- DC #3: Volumetric Turbulent Plasma Fireballs, Dual Shockwave Rings & Elongated Spark Streaks (512 slots, 1 DC!) ---
  const fxGeo = new THREE.PlaneGeometry(1, 1);
  const fxKindAttrArr = new Float32Array(MAX_EXPLOSION_FX);
  const fxKindAttr = new THREE.InstancedBufferAttribute(fxKindAttrArr, 1);
  fxKindAttr.setUsage(THREE.DynamicDrawUsage);
  fxGeo.setAttribute("aFxKind", fxKindAttr);

  const fxLifeSeedArr = new Float32Array(MAX_EXPLOSION_FX * 3); // [age01, seed, heatScale]
  const fxLifeSeedAttr = new THREE.InstancedBufferAttribute(fxLifeSeedArr, 3);
  fxLifeSeedAttr.setUsage(THREE.DynamicDrawUsage);
  fxGeo.setAttribute("aFxLifeSeed", fxLifeSeedAttr);

  const fxShaderUniforms = {
    uFxTime: { value: 0.0 },
  };
  let localFxClock = 0.0;

  const fxMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  fxMat.customProgramCacheKey = () => "nyc-crumble-explosion-fx-v4-plasma";
  fxMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFxTime = fxShaderUniforms.uFxTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aFxKind;
        attribute vec3 aFxLifeSeed;
        varying float vFxKind;
        varying vec3 vFxLifeSeed;
        varying vec2 vFxLocal;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFxKind = aFxKind;
        vFxLifeSeed = aFxLifeSeed;
        vFxLocal = position.xy * 2.0;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uFxTime;
        varying float vFxKind;
        varying vec3 vFxLifeSeed;
        varying vec2 vFxLocal;

        float fxHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float fxNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), u.x),
            mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fxFbm(vec2 p) {
          float v = 0.0;
          float a = 0.54;
          for (int k = 0; k < 3; k++) {
            v += a * fxNoise(p);
            p = p * 2.13 + vec2(5.7, 11.3);
            a *= 0.48;
          }
          return v;
        }`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 pFx = vFxLocal;
        float r2Fx = dot(pFx, pFx);
        float rFx = sqrt(r2Fx);
        float age01 = clamp(vFxLifeSeed.x, 0.0, 1.0);
        float seedFx = vFxLifeSeed.y;
        float heatScale = max(0.35, vFxLifeSeed.z);

        if (vFxKind < 0.5) {
          // Kind 0: Volumetric Turbulent Blackbody Plasma Fireball (white-yellow -> fierce orange -> crimson -> soot dissolve)
          if (rFx >= 1.0) discard;
          vec2 dirFx = pFx / max(rFx, 1e-4);
          float swirlT = uFxTime * 2.4 + seedFx * 13.7;
          vec2 billowUv = pFx * (2.35 + age01 * 0.95) + vec2(sin(seedFx * 6.28) * 1.4, -uFxTime * 1.65 - age01 * 1.25);
          float n1 = fxFbm(billowUv + vec2(seedFx * 11.0, seedFx * 7.0));
          float n2 = fxFbm(billowUv * 2.15 - dirFx * 0.45 + vec2(0.0, -swirlT * 0.55));
          float turb = n1 * 0.62 + n2 * 0.38;

          // Organic billowing plasma edge dissolution over lifetime
          float rWarped = rFx + (turb - 0.48) * (0.34 + 0.36 * age01);
          float shellFade = smoothstep(1.0, 0.22 + age01 * 0.46, rWarped);
          float boundMask = smoothstep(1.0, 0.72, rFx);
          float density = shellFade * boundMask;
          if (density <= 0.005) discard;

          // Physical blackbody cooling temperature across radius & lifetime
          float radialCore = clamp(1.0 - rWarped * 0.82, 0.0, 1.0);
          float temp = clamp(radialCore * (1.36 - age01 * 1.02) + (n2 - 0.36) * 0.78, 0.0, 1.55);

          vec3 cSoot = vec3(0.18, 0.04, 0.01);
          vec3 cCrimson = vec3(1.38, 0.20, 0.03);
          vec3 cOrange = vec3(2.45, 0.88, 0.12);
          vec3 cWhite = vec3(3.15, 2.75, 1.65);

          vec3 plasmaCol = mix(cSoot, cCrimson, smoothstep(0.08, 0.38, temp));
          plasmaCol = mix(plasmaCol, cOrange, smoothstep(0.36, 0.74, temp));
          plasmaCol = mix(plasmaCol, cWhite, smoothstep(0.72, 1.18, temp));

          float lifeFade = pow(1.0 - age01, 1.28);
          float finalMask = density * lifeFade * (0.68 + 0.62 * turb);
          diffuseColor.rgb = plasmaCol * finalMask * heatScale;
          diffuseColor.a = clamp(finalMask, 0.0, 1.0);
        } else if (vFxKind < 1.5) {
          // Kind 1: High-Velocity Elongated Glowing Incandescent Spark Streak (blazing tip + tapered plasma tail)
          float ux = pFx.x;
          float vy = pFx.y; // +1 = leading tip, -1 = trailing tail
          float tailGrad = smoothstep(-1.0, 0.72, vy);
          float headHot = exp(-ux * ux * 11.0 - (vy - 0.64) * (vy - 0.64) * 20.0);
          float streak = exp(-ux * ux * (14.0 + 12.0 * (1.0 - tailGrad))) * tailGrad * smoothstep(1.0, 0.72, vy);
          float maskFx = clamp(streak * 0.90 + headHot * 1.25, 0.0, 1.0);
          vec3 sparkTint = mix(diffuseColor.rgb, vec3(2.5, 2.35, 1.75), clamp(headHot * 0.82, 0.0, 1.0));
          diffuseColor.rgb = sparkTint * maskFx;
          diffuseColor.a *= maskFx;
        } else {
          // Kind 2/3: Snappy Dual Supersonic Blast Shockwave Ring + Turbulent Vapor Shimmer
          if (rFx >= 1.0) discard;
          vec2 dirFx = pFx / max(rFx, 1e-4);
          float ringNoise = fxNoise(dirFx * 3.2 + vec2(seedFx * 9.0, uFxTime * 1.5));
          float frontDelta = (rFx - 0.84) * 18.5;
          float sharpFront = exp(-frontDelta * frontDelta);
          float innerWaveDelta = (rFx - 0.70) * 8.5;
          float vaporTrail = exp(-innerWaveDelta * innerWaveDelta) * (0.35 + 0.65 * ringNoise) * 0.45;
          float innerGlow = clamp(1.0 - rFx, 0.0, 1.0) * 0.10 * (1.0 - age01);
          float maskFx = clamp((sharpFront * 1.15 + vaporTrail + innerGlow) * smoothstep(1.0, 0.90, rFx), 0.0, 1.0);
          vec3 shockTint = mix(diffuseColor.rgb, vec3(2.4, 2.25, 1.85), sharpFront * 0.62);
          diffuseColor.rgb = shockTint * maskFx;
          diffuseColor.a *= maskFx;
        }`
      );
  };

  const explosionFxMesh = new THREE.InstancedMesh(fxGeo, fxMat, MAX_EXPLOSION_FX);
  explosionFxMesh.name = "BuildingDestruction_ExplosionFX";
  explosionFxMesh.castShadow = false;
  explosionFxMesh.receiveShadow = false;
  explosionFxMesh.frustumCulled = false;
  explosionFxMesh.visible = false;
  explosionFxMesh.count = 0;
  explosionFxMesh.renderOrder = 7;
  explosionFxMesh.setColorAt(0, _whiteCol);
  group.add(explosionFxMesh);

  // Single Pooled Transient Explosion Flash PointLight (0 draw calls, castShadow = false -> 0 shadow cost!)
  // Keep `.visible = true` permanently (intensity = 0 when idle) so explosions never change NUM_POINT_LIGHTS and trigger full-scene shader recompiles!
  const blastFlashLight = new THREE.PointLight(0xffaa48, 0.0, 58.0, 1.65);
  blastFlashLight.name = "BuildingDestruction_BlastFlashLight";
  blastFlashLight.castShadow = false;
  blastFlashLight.visible = true;
  group.add(blastFlashLight);
  let blastFlashActive = false;
  let blastFlashAge = 1.0;
  let blastFlashDur = 0.28;
  let blastFlashPeak = 0.0;

  function triggerBlastFlash(x, y, z, peakIntensity = 52.0, distance = 58.0, duration = 0.28) {
    const curRemaining =
      blastFlashAge < blastFlashDur
        ? blastFlashPeak * Math.pow(1.0 - blastFlashAge / Math.max(0.02, blastFlashDur), 2.1)
        : 0.0;
    if (peakIntensity < curRemaining * 0.65) return;
    blastFlashLight.position.set(x, y + 1.4, z);
    blastFlashLight.distance = distance;
    blastFlashLight.color.setRGB(1.0, 0.94, 0.78);
    blastFlashLight.intensity = peakIntensity;
    blastFlashActive = true;
    blastFlashPeak = peakIntensity;
    blastFlashDur = Math.max(0.12, duration);
    blastFlashAge = 0.0;
  }

  const fKind = new Uint8Array(MAX_EXPLOSION_FX);
  const fX = new Float32Array(MAX_EXPLOSION_FX);
  const fY = new Float32Array(MAX_EXPLOSION_FX);
  const fZ = new Float32Array(MAX_EXPLOSION_FX);
  const fVx = new Float32Array(MAX_EXPLOSION_FX);
  const fVy = new Float32Array(MAX_EXPLOSION_FX);
  const fVz = new Float32Array(MAX_EXPLOSION_FX);
  const fNx = new Float32Array(MAX_EXPLOSION_FX);
  const fNy = new Float32Array(MAX_EXPLOSION_FX);
  const fNz = new Float32Array(MAX_EXPLOSION_FX);
  const fSize0 = new Float32Array(MAX_EXPLOSION_FX);
  const fSize1 = new Float32Array(MAX_EXPLOSION_FX);
  const fAge = new Float32Array(MAX_EXPLOSION_FX);
  const fMaxAge = new Float32Array(MAX_EXPLOSION_FX);
  const fCr = new Float32Array(MAX_EXPLOSION_FX);
  const fCg = new Float32Array(MAX_EXPLOSION_FX);
  const fCb = new Float32Array(MAX_EXPLOSION_FX);
  const fSeed = new Float32Array(MAX_EXPLOSION_FX);
  const fGroundY = new Float32Array(MAX_EXPLOSION_FX);
  let activeExplosionFx = 0;
  let fxCursor = 0;

  // --- DC #4: Volumetric Sunlit Concrete Dust & Pyroclastic Smoke Plumes (448 slots) ---
  const smokeTex = createDustCloudDataTexture(128);
  const smokeGeo = new THREE.PlaneGeometry(1, 1);
  const smokeAlphaArr = new Float32Array(MAX_SMOKE);
  const smokeAlphaAttr = new THREE.InstancedBufferAttribute(smokeAlphaArr, 1);
  smokeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute("aDustAlpha", smokeAlphaAttr);

  const smokeEmberArr = new Float32Array(MAX_SMOKE);
  const smokeEmberAttr = new THREE.InstancedBufferAttribute(smokeEmberArr, 1);
  smokeEmberAttr.setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute("aDustEmber", smokeEmberAttr);

  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    color: 0xffffff,
    transparent: true,
    alphaTest: 0.01,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  smokeMat.customProgramCacheKey = () => "nyc-bldg-dust-cloud-v2-pyro";
  smokeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aDustAlpha;
        attribute float aDustEmber;
        varying float vDustAlpha;
        varying float vDustEmber;
        varying vec2 vDustLocal;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vDustAlpha = aDustAlpha;
        vDustEmber = aDustEmber;
        vDustLocal = position.xy * 2.0;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vDustAlpha;
        varying float vDustEmber;
        varying vec2 vDustLocal;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (vDustEmber > 0.01) {
          float rDust = length(vDustLocal);
          float coreFire = exp(-rDust * rDust * 3.2) * diffuseColor.a * vDustEmber;
          vec3 pyroGlow = mix(vec3(1.15, 0.24, 0.02), vec3(2.10, 0.85, 0.16), clamp(coreFire * 1.4, 0.0, 1.0));
          diffuseColor.rgb += pyroGlow * coreFire * 0.92;
        }
        diffuseColor.a *= vDustAlpha;`
      );
  };

  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeMesh.name = "BuildingDestruction_SmokeClouds";
  smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false;
  smokeMesh.frustumCulled = false;
  smokeMesh.visible = false;
  smokeMesh.count = 0;
  smokeMesh.renderOrder = 6;
  smokeMesh.setColorAt(0, _whiteCol);
  group.add(smokeMesh);

  const pX = new Float32Array(MAX_SMOKE);
  const pY = new Float32Array(MAX_SMOKE);
  const pZ = new Float32Array(MAX_SMOKE);
  const pVx = new Float32Array(MAX_SMOKE);
  const pVy = new Float32Array(MAX_SMOKE);
  const pVz = new Float32Array(MAX_SMOKE);
  const pSize0 = new Float32Array(MAX_SMOKE);
  const pSize1 = new Float32Array(MAX_SMOKE);
  const pRot = new Float32Array(MAX_SMOKE);
  const pRotVel = new Float32Array(MAX_SMOKE);
  const pAge = new Float32Array(MAX_SMOKE);
  const pMaxAge = new Float32Array(MAX_SMOKE);
  const pPeakAlpha = new Float32Array(MAX_SMOKE);
  const pBaseR = new Float32Array(MAX_SMOKE);
  const pBaseG = new Float32Array(MAX_SMOKE);
  const pBaseB = new Float32Array(MAX_SMOKE);
  const pEmberHot = new Float32Array(MAX_SMOKE);
  let activeSmoke = 0;
  let smokeCursor = 0;

  // --- True Mesh-Sliced Waist-Cut Cross-Section Pool (1 shared dynamic BufferGeometry, 0 idle DCs!) ---
  const crossSectionFloorTex = createCrossSectionFloorTexture(128);
  const crossSectionMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: crossSectionFloorTex,
    bumpMap: chunkBumpMap,
    bumpScale: 0.055,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.55,
  });

  let crossSectionCapVerts = INITIAL_SECTION_TOTAL_VERTS;
  let csPosArr = new Float32Array(crossSectionCapVerts * 3);
  let csNrmArr = new Float32Array(crossSectionCapVerts * 3);
  let csUvArr = new Float32Array(crossSectionCapVerts * 2);
  let csColArr = new Float32Array(crossSectionCapVerts * 3);

  const crossSectionGeo = new THREE.BufferGeometry();
  let csPosAttr = new THREE.BufferAttribute(csPosArr, 3);
  csPosAttr.setUsage(THREE.DynamicDrawUsage);
  let csNrmAttr = new THREE.BufferAttribute(csNrmArr, 3);
  csNrmAttr.setUsage(THREE.DynamicDrawUsage);
  let csUvAttr = new THREE.BufferAttribute(csUvArr, 2);
  csUvAttr.setUsage(THREE.DynamicDrawUsage);
  let csColAttr = new THREE.BufferAttribute(csColArr, 3);
  csColAttr.setUsage(THREE.DynamicDrawUsage);
  crossSectionGeo.setAttribute("position", csPosAttr);
  crossSectionGeo.setAttribute("normal", csNrmAttr);
  crossSectionGeo.setAttribute("uv", csUvAttr);
  crossSectionGeo.setAttribute("color", csColAttr);
  crossSectionGeo.setDrawRange(0, 0);

  const crossSectionMesh = new THREE.Mesh(crossSectionGeo, crossSectionMat);
  crossSectionMesh.name = "BuildingDestruction_SlicedCrossSections";
  crossSectionMesh.castShadow = false;
  crossSectionMesh.receiveShadow = true;
  crossSectionMesh.frustumCulled = false;
  crossSectionMesh.visible = false;
  group.add(crossSectionMesh);
  let activeCrossSections = 0;
  let activeCrossSectionVerts = 0;

  function ensureCrossSectionCapacity(neededVerts) {
    if (neededVerts <= crossSectionCapVerts) return;
    let nextCap = crossSectionCapVerts;
    while (nextCap < neededVerts) nextCap *= 2;
    crossSectionCapVerts = nextCap;
    csPosArr = new Float32Array(nextCap * 3);
    csNrmArr = new Float32Array(nextCap * 3);
    csUvArr = new Float32Array(nextCap * 2);
    csColArr = new Float32Array(nextCap * 3);
    csPosAttr = new THREE.BufferAttribute(csPosArr, 3);
    csPosAttr.setUsage(THREE.DynamicDrawUsage);
    csNrmAttr = new THREE.BufferAttribute(csNrmArr, 3);
    csNrmAttr.setUsage(THREE.DynamicDrawUsage);
    csUvAttr = new THREE.BufferAttribute(csUvArr, 2);
    csUvAttr.setUsage(THREE.DynamicDrawUsage);
    csColAttr = new THREE.BufferAttribute(csColArr, 3);
    csColAttr.setUsage(THREE.DynamicDrawUsage);
    crossSectionGeo.setAttribute("position", csPosAttr);
    crossSectionGeo.setAttribute("normal", csNrmAttr);
    crossSectionGeo.setAttribute("uv", csUvAttr);
    crossSectionGeo.setAttribute("color", csColAttr);
  }

  function resolveBuildingChunkMeshes() {
    if (explicitChunkMeshes && explicitChunkMeshes.length > 0) return explicitChunkMeshes;
    if (discoveredChunkMeshes && discoveredChunkMeshes.length > 0) return discoveredChunkMeshes;
    let root = group;
    while (root.parent) root = root.parent;
    if (root === group || typeof root.traverse !== "function") return [];
    const found = [];
    root.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.geometry) return;
      const geo = obj.geometry;
      if (!geo.getAttribute("position") || !geo.getAttribute("aMeta")) return;
      if ((buildingMat && obj.material === buildingMat) || (obj.name && obj.name.startsWith("Manhattan_Buildings_Chunk_"))) {
        found.push(obj);
      }
    });
    if (found.length > 0) discoveredChunkMeshes = found;
    return found;
  }

  // --- Pooled Falling Upper-Tower Section Meshes (MAX 4 slots, 0 idle DCs, 100% original PBR!) ---
  let fallingSectionMat = createFallingSectionBuildingMaterial(buildingMat);
  const fallingSections = [];

  for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
    const geo = new THREE.BufferGeometry();
    const posArr = new Float32Array(FALLING_SECTION_MAX_VERTS * 3);
    const nrmArr = new Float32Array(FALLING_SECTION_MAX_VERTS * 3);
    const uvArr = new Float32Array(FALLING_SECTION_MAX_VERTS * 2);
    const colArr = new Float32Array(FALLING_SECTION_MAX_VERTS * 3);
    const metaArr = new Uint8Array(FALLING_SECTION_MAX_VERTS * 4);

    const posAttr = new THREE.BufferAttribute(posArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const nrmAttr = new THREE.BufferAttribute(nrmArr, 3);
    nrmAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uvArr, 2);
    uvAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colArr, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    const metaAttr = new THREE.BufferAttribute(metaArr, 4, true);
    metaAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute("position", posAttr);
    geo.setAttribute("normal", nrmAttr);
    geo.setAttribute("uv", uvAttr);
    geo.setAttribute("color", colAttr);
    geo.setAttribute("aMeta", metaAttr);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10.0);
    geo.setDrawRange(0, 0);

    const mesh = new THREE.Mesh(geo, fallingSectionMat);
    mesh.name = `BuildingDestruction_FallingSection_${s}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    group.add(mesh);

    fallingSections.push({
      slot: s,
      active: false,
      bin: 0,
      idx: -1,
      mesh,
      geo,
      posArr,
      nrmArr,
      uvArr,
      colArr,
      metaArr,
      posAttr,
      nrmAttr,
      uvAttr,
      colAttr,
      metaAttr,
      phase: 0, // 1=hinged tilt (0->42 deg), 2=shear-off free fall & forward tumble
      age: 0.0,
      emitAccum: 0.0,
      fractureY: 0.0,
      origCx: 0.0,
      origCz: 0.0,
      halfW: 8.0,
      halfD: 8.0,
      halfH: 6.0,
      secH: 12.0,
      cosRot: 1.0,
      sinRot: 0.0,
      baseY: 0.0,
      r01: 0.65,
      g01: 0.62,
      b01: 0.58,
      fallLocalX: -1.0,
      fallLocalZ: 0.0,
      fallWX: -1.0,
      fallWZ: 0.0,
      notchWX: -1.0,
      notchWZ: 0.0,
      pivOff: 5.0,
      pivX: 0.0,
      pivY: 0.0,
      pivZ: 0.0,
      r0: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      vx: 0.0,
      vy: 0.0,
      vz: 0.0,
      hingeAxis: new THREE.Vector3(0, 0, 1),
      baseQuat: new THREE.Quaternion(),
      hingeQuat: new THREE.Quaternion(),
      tiltAngle: 0.0,
      angularVel: 0.0,
    });
  }

  /**
   * Zero-GC (< 0.04ms) in-place geometry builder for a falling upper building section `[yBot .. yTop]`.
   * Matches `scripts/compile_city_assets.mjs` (`extrudeBuildingVolume` + `addTri`) BIT-FOR-BIT for
   * `aMeta` (`Uint8x4` normalized), integer bay-fit metric UVs, vertex RGB, recessed parapet & solid broken bottom cap!
   */
  function populateFallingSectionGeometry(
    sec,
    halfW,
    halfD,
    yBot,
    yTop,
    baseY,
    origTopY,
    styleId,
    r01,
    g01,
    b01,
    seed01,
    isOriginalRoof
  ) {
    const pos = sec.posArr;
    const nrm = sec.nrmArr;
    const uv = sec.uvArr;
    const col = sec.colArr;
    const meta = sec.metaArr;

    const hx = Math.max(1.0, halfW);
    const hz = Math.max(1.0, halfD);
    const secH = Math.max(1.5, yTop - yBot);
    const halfH = secH * 0.5;
    const origH = Math.max(4.0, origTopY - baseY);
    const bayW = STYLE_BAY_W[styleId] || 2.55;

    const qm0 = clamp(Math.round((styleId / 15.0) * 255.0), 0, 255);
    const qm1 = clamp(Math.round((Math.min(origH, 550.0) / 550.0) * 255.0), 0, 255);
    const qm2 = clamp(Math.round((seed01 >= 0.0 ? seed01 : 0.5) * 255.0), 0, 255);

    let vi = 0;
    function pushTri(
      ax, ay, az, bx, by, bz, cx, cy, cz,
      nx, ny, nz,
      uA, vA, uB, vB, uC, vC,
      cr, cg, cb,
      isRoofByte
    ) {
      const p = vi * 3;
      pos[p] = ax; pos[p + 1] = ay; pos[p + 2] = az;
      pos[p + 3] = bx; pos[p + 4] = by; pos[p + 5] = bz;
      pos[p + 6] = cx; pos[p + 7] = cy; pos[p + 8] = cz;

      nrm[p] = nx; nrm[p + 1] = ny; nrm[p + 2] = nz;
      nrm[p + 3] = nx; nrm[p + 4] = ny; nrm[p + 5] = nz;
      nrm[p + 6] = nx; nrm[p + 7] = ny; nrm[p + 8] = nz;

      col[p] = cr; col[p + 1] = cg; col[p + 2] = cb;
      col[p + 3] = cr; col[p + 4] = cg; col[p + 5] = cb;
      col[p + 6] = cr; col[p + 7] = cg; col[p + 8] = cb;

      const u = vi * 2;
      uv[u] = uA; uv[u + 1] = vA;
      uv[u + 2] = uB; uv[u + 3] = vB;
      uv[u + 4] = uC; uv[u + 5] = vC;

      const m = vi * 4;
      meta[m] = qm0; meta[m + 1] = qm1; meta[m + 2] = qm2; meta[m + 3] = isRoofByte;
      meta[m + 4] = qm0; meta[m + 5] = qm1; meta[m + 6] = qm2; meta[m + 7] = isRoofByte;
      meta[m + 8] = qm0; meta[m + 9] = qm1; meta[m + 10] = qm2; meta[m + 11] = isRoofByte;
      vi += 3;
    }

    function pushQuad(
      x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3,
      nx, ny, nz,
      u0, v0, u1, v1, u2, v2, u3, v3,
      cr, cg, cb,
      isRoofByte
    ) {
      pushTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, nx, ny, nz, u0, v0, u1, v1, u2, v2, cr, cg, cb, isRoofByte);
      pushTri(x0, y0, z0, x2, y2, z2, x3, y3, z3, nx, ny, nz, u0, v0, u2, v2, u3, v3, cr, cg, cb, isRoofByte);
    }

    // Outer perimeter corners CCW viewed from +Y: O0(-hx,+hz), O1(+hx,+hz), O2(+hx,-hz), O3(-hx,-hz)
    const ox0 = -hx, oz0 = hz;
    const ox1 = hx, oz1 = hz;
    const ox2 = hx, oz2 = -hz;
    const ox3 = -hx, oz3 = -hz;

    // 1) Four Vertical Perimeter Walls: crisp dark fractured concrete bottom lip (`0.55m`) + exact original PBR facade!
    const rimH = Math.min(0.55, secH * 0.14);
    const yWallBot = -halfH + rimH;
    const vWall0 = (yBot + rimH) - baseY;
    const vWall1 = yTop - baseY;
    const vRim0 = yBot - baseY;

    const faces = [
      [ox0, oz0, ox1, oz1, 0, 1, 2.0 * hx],   // +Z
      [ox1, oz1, ox2, oz2, 1, 0, 2.0 * hz],   // +X
      [ox2, oz2, ox3, oz3, 0, -1, 2.0 * hx],  // -Z
      [ox3, oz3, ox0, oz0, -1, 0, 2.0 * hz],  // -X
    ];

    let snappedPerim = 0.0;
    for (let f = 0; f < 4; f++) {
      const fx0 = faces[f][0];
      const fz0 = faces[f][1];
      const fx1 = faces[f][2];
      const fz1 = faces[f][3];
      const fnx = faces[f][4];
      const fnz = faces[f][5];
      const edgeLen = faces[f][6];
      const uSpan = Math.max(1, Math.round(edgeLen / bayW)) * bayW;
      const u0 = snappedPerim;
      const u1 = u0 + uSpan;
      snappedPerim = u1;

      // Dark broken concrete fracture strip along the sheared bottom edge (isRoof=255 -> zero sliced half-windows!)
      pushQuad(
        fx0, -halfH, fz0,
        fx1, -halfH, fz1,
        fx1, yWallBot, fz1,
        fx0, yWallBot, fz0,
        fnx, 0, fnz,
        u0, vRim0, u1, vRim0, u1, vWall0, u0, vWall0,
        0.13, 0.125, 0.12,
        255
      );

      // Exact original 16-archetype Manhattan PBR facade wall (isRoof=0!)
      pushQuad(
        fx0, yWallBot, fz0,
        fx1, yWallBot, fz1,
        fx1, halfH, fz1,
        fx0, halfH, fz0,
        fnx, 0, fnz,
        u0, vWall0, u1, vWall0, u1, vWall1, u0, vWall1,
        r01, g01, b01,
        0
      );
    }

    // 2) Solid Dark Broken Concrete Underside Cap at -halfH (normal -Y -> never hollow when tumbling!)
    pushTri(
      ox0, -halfH, oz0, ox2, -halfH, oz2, ox1, -halfH, oz1,
      0, -1, 0,
      ox0 * 0.08, oz0 * 0.08, ox2 * 0.08, oz2 * 0.08, ox1 * 0.08, oz1 * 0.08,
      0.11, 0.105, 0.10,
      255
    );
    pushTri(
      ox0, -halfH, oz0, ox3, -halfH, oz3, ox2, -halfH, oz2,
      0, -1, 0,
      ox0 * 0.08, oz0 * 0.08, ox3 * 0.08, oz3 * 0.08, ox2 * 0.08, oz2 * 0.08,
      0.11, 0.105, 0.10,
      255
    );

    // 3) Top Cap: Authentic Recessed Rooftop Parapet (if original roof & wide enough) OR Solid Flat Broken Cap!
    const rRoof = isOriginalRoof ? clamp01(r01 * 0.56 + 34.0 / 255.0) : 0.14;
    const gRoof = isOriginalRoof ? clamp01(g01 * 0.56 + 34.0 / 255.0) : 0.135;
    const bRoof = isOriginalRoof ? clamp01(b01 * 0.56 + 36.0 / 255.0) : 0.13;

    if (isOriginalRoof && secH >= 6.5 && hx >= 2.2 && hz >= 2.2) {
      const inset = Math.min(0.65, hx * 0.22, hz * 0.22);
      const ix = hx - inset;
      const iz = hz - inset;
      const deckY = halfH - 0.78;
      const rCop = clamp01(r01 * 1.07 + 14.0 / 255.0);
      const gCop = clamp01(g01 * 1.07 + 14.0 / 255.0);
      const bCop = clamp01(b01 * 1.07 + 13.0 / 255.0);
      const rInW = clamp01(r01 * 0.76 + 8.0 / 255.0);
      const gInW = clamp01(g01 * 0.76 + 8.0 / 255.0);
      const bInW = clamp01(b01 * 0.76 + 8.0 / 255.0);

      const outerPts = [[ox0, oz0], [ox1, oz1], [ox2, oz2], [ox3, oz3]];
      const innerPts = [[-ix, iz], [ix, iz], [ix, -iz], [-ix, -iz]];

      for (let e = 0; e < 4; e++) {
        const ne = (e + 1) & 3;
        const p0 = outerPts[e];
        const p1 = outerPts[ne];
        const q0 = innerPts[e];
        const q1 = innerPts[ne];

        // Top horizontal coping strip (+Y)
        pushQuad(
          p0[0], halfH, p0[1],
          p1[0], halfH, p1[1],
          q1[0], halfH, q1[1],
          q0[0], halfH, q0[1],
          0, 1, 0,
          p0[0] * 0.08, p0[1] * 0.08,
          p1[0] * 0.08, p1[1] * 0.08,
          q1[0] * 0.08, q1[1] * 0.08,
          q0[0] * 0.08, q0[1] * 0.08,
          rCop, gCop, bCop,
          255
        );

        // Inner vertical parapet drop wall (facing inward into terrace)
        const idxE = q1[0] - q0[0];
        const idzE = q1[1] - q0[1];
        const ilen = Math.hypot(idxE, idzE) || 1.0;
        const inx = idzE / ilen;
        const inz = -idxE / ilen;
        pushQuad(
          q1[0], deckY, q1[1],
          q0[0], deckY, q0[1],
          q0[0], halfH, q0[1],
          q1[0], halfH, q1[1],
          inx, 0, inz,
          0, 0, ilen * 0.08, 0, ilen * 0.08, 0.08, 0, 0.08,
          rInW, gInW, bInW,
          255
        );
      }

      // Recessed inner roof slab (+Y)
      pushQuad(
        -ix, deckY, iz,
        ix, deckY, iz,
        ix, deckY, -iz,
        -ix, deckY, -iz,
        0, 1, 0,
        -ix * 0.08, iz * 0.08,
        ix * 0.08, iz * 0.08,
        ix * 0.08, -iz * 0.08,
        -ix * 0.08, -iz * 0.08,
        rRoof, gRoof, bRoof,
        255
      );
    } else {
      // Flat roof / sheared upper-section top cap (+Y)
      pushQuad(
        ox0, halfH, oz0,
        ox1, halfH, oz1,
        ox2, halfH, oz2,
        ox3, halfH, oz3,
        0, 1, 0,
        ox0 * 0.08, oz0 * 0.08,
        ox1 * 0.08, oz1 * 0.08,
        ox2 * 0.08, oz2 * 0.08,
        ox3 * 0.08, oz3 * 0.08,
        rRoof, gRoof, bRoof,
        255
      );
    }

    sec.geo.setDrawRange(0, vi);
    sec.geo.boundingSphere.center.set(0, 0, 0);
    sec.geo.boundingSphere.radius = Math.hypot(hx, halfH, hz);
    sec.posAttr.needsUpdate = true;
    sec.nrmAttr.needsUpdate = true;
    sec.uvAttr.needsUpdate = true;
    sec.colAttr.needsUpdate = true;
    sec.metaAttr.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // C. TRACKED BUILDING STATES, CRATERS, CRUMBLE EMITTERS & RUBBLE HEIGHTFIELDS
  // --------------------------------------------------------------------------

  // Per-building structural tracking (only created when a building is damaged/toppling/collapsed!)
  const buildingStates = [];
  const buildingStateByBin = new Map();

  // Up to 8 active GPU toppling/collapsed slots synced into `uCollapseCenterHalf/RotY/Prog/Tilt[8]`
  const collapseSlots = [];

  // Up to 8 active GPU breach/spall spheres synced into `uDamageSpheres[8]` & `uDamageMeta[8]`
  // Each crater stores both pre-topple `(origX, origY, origZ)` and live world `(x, y, z)` for hole-with-tower sync!
  const craters = [];

  // Continuous post-hit breach-edge particle crumble emitters (`~2.5s` duration, 0 GC!)
  const crumbleEmitters = [];

  // Low-profile drivable collapsed building rubble heightfields (`<= 0.72m` peak!)
  const rubbleFields = [];
  const rubbleFieldByBin = new Map();

  const eventListeners = new Set();

  function emitEvent(payload) {
    if (eventListeners.size === 0) return;
    for (const cb of eventListeners) {
      try {
        cb(payload);
      } catch {
        // Isolate listener exceptions
      }
    }
  }

  function hideStreetPropsIfBound(bin, cx, cz, halfW, halfD, cosRot, sinRot) {
    if (streetSystemRef && typeof streetSystemRef.hidePropsInFootprint === "function") {
      streetSystemRef.hidePropsInFootprint(bin, cx, cz, halfW, halfD, cosRot, sinRot, 2.8);
    }
  }

  function restoreStreetPropsIfBound(bin, all = false) {
    if (!streetSystemRef) return;
    if (all && typeof streetSystemRef.restoreAllHiddenProps === "function") {
      streetSystemRef.restoreAllHiddenProps();
    } else if (!all && typeof streetSystemRef.restorePropsInFootprint === "function") {
      streetSystemRef.restorePropsInFootprint(bin);
    }
  }

  function getOrCreateBuildingState(idx) {
    const bin = bBin[idx];
    let bs = buildingStateByBin.get(bin);
    if (bs) return bs;

    const halfW = bHalfW[idx];
    const halfD = bHalfD[idx];
    const baseY = bBaseY[idx];
    const origTopY = bTopY[idx];
    const currentTopY = bCurrentTopY[idx];
    const origHeightM = Math.max(8.0, origTopY - baseY);

    bs = {
      idx,
      bin,
      isHero: Boolean(bFlags[idx] & FLAG_HERO),
      state: "damaged", // "damaged" | "section_toppling" | "section_collapsed" | "toppling" | "collapsed"
      cx: bCx[idx],
      cz: bCz[idx],
      halfW,
      halfD,
      cosRot: bCos[idx],
      sinRot: bSin[idx],
      baseY,
      topY: currentTopY,
      origTopY,
      currentTopY,
      heightM: Math.max(4.0, currentTopY - baseY),
      origHeightM,
      seed01: bSeed01[idx],
      rubbleMaxH: clamp(1.18 + origHeightM * 0.012, 1.18, MAX_RUBBLE_HEIGHT_M),
      shaderSlot: -1,
      // Sectional split & multi-stage collapse tracking
      baseIntact: true,
      isBaseCollapse: false,
      cutActive: false,
      cutY: origTopY,
      cutJagAmp: 0.72,
      cutSeed: 0.0,
      crossSection: null,
      chunkId: bChunk[idx],
      sectionCollapseCount: 0,
      activeSectionCount: 0,
      // Elevation-aware structural notch damage accumulation
      notchThreshold: clamp(76.0 + Math.min(halfW, halfD) * 0.85, 78.0, 108.0),
      notchPosX: 0.0,
      notchNegX: 0.0,
      notchPosZ: 0.0,
      notchNegZ: 0.0,
      notchTotal: 0.0,
      notchSumLX: 0.0,
      notchSumLZ: 0.0,
      notchSumY: 0.0,
      notchWeightSum: 0.0,
      bandHits: [],
      breachCount: 0,
      lastImpactLocalX: -halfW,
      lastImpactLocalZ: 0.0,
      // Real 3D rigid-body directional toppling state
      fallLocalX: -1.0,
      fallLocalZ: 0.0,
      fallWX: -bCos[idx],
      fallWZ: -bSin[idx],
      pivOff: Math.min(halfW, halfD) * 0.72,
      pivotWX: bCx[idx],
      pivotWY: baseY,
      pivotWZ: bCz[idx],
      hingeAxis: new THREE.Vector3(0, 0, 1),
      hingeQuat: new THREE.Quaternion(),
      invHingeQuat: new THREE.Quaternion(),
      tiltAngle: 0.0,
      angularVel: 0.0,
      crushSinkY: 0.0,
      toppleAge: 0.0,
      toppleEmitAccum: 0.0,
    };

    buildingStates.push(bs);
    buildingStateByBin.set(bin, bs);
    return bs;
  }

  /** Transform a pre-topple world point by building `bs`'s live 3D topple rotation + crushSinkY */
  function transformPointByTopple(bs, ox, oy, oz, outVec) {
    if (!bs || bs.state !== "toppling" || bs.tiltAngle <= 1e-5) {
      outVec.set(ox, oy, oz);
      return outVec;
    }
    _tmpA.set(ox - bs.pivotWX, oy - bs.pivotWY, oz - bs.pivotWZ);
    _tmpA.applyQuaternion(bs.hingeQuat);
    outVec.set(
      bs.pivotWX + _tmpA.x,
      bs.pivotWY + _tmpA.y - bs.crushSinkY,
      bs.pivotWZ + _tmpA.z
    );
    return outVec;
  }

  /** Inverse-transform a live world point on a toppling building back to pre-topple coordinates */
  function inverseTransformPointByTopple(bs, wx, wy, wz, outVec) {
    if (!bs || bs.state !== "toppling" || bs.tiltAngle <= 1e-5) {
      outVec.set(wx, wy, wz);
      return outVec;
    }
    _tmpA.set(wx - bs.pivotWX, wy + bs.crushSinkY - bs.pivotWY, wz - bs.pivotWZ);
    _tmpA.applyQuaternion(bs.invHingeQuat);
    outVec.set(bs.pivotWX + _tmpA.x, bs.pivotWY + _tmpA.y, bs.pivotWZ + _tmpA.z);
    return outVec;
  }

  /** Pack & upload all active mesh-sliced cross-section slabs into the 1 shared dynamic BufferGeometry. */
  function syncCrossSections() {
    let totalVerts = 0;
    let count = 0;
    for (let i = 0; i < collapseSlots.length; i++) {
      const bs = collapseSlots[i];
      if (!bs.cutActive || bs.state === "collapsed" || !bs.crossSection || count >= MAX_COLLAPSE_SLOTS) continue;
      totalVerts += bs.crossSection.vertCount;
      count++;
    }

    if (totalVerts === 0 || count === 0) {
      activeCrossSections = 0;
      activeCrossSectionVerts = 0;
      crossSectionGeo.setDrawRange(0, 0);
      crossSectionMesh.visible = false;
      return;
    }

    ensureCrossSectionCapacity(totalVerts);

    let vCursor = 0;
    let sCount = 0;
    for (let i = 0; i < collapseSlots.length; i++) {
      const bs = collapseSlots[i];
      if (!bs.cutActive || bs.state === "collapsed" || !bs.crossSection || sCount >= MAX_COLLAPSE_SLOTS) continue;
      const cs = bs.crossSection;
      cs.bufferVertStart = vCursor;
      const vc = cs.vertCount;
      const oPos = cs.origPos;
      const oNrm = cs.origNrm;
      const isToppling = bs.state === "toppling" && bs.tiltAngle > 1e-5;

      const dst3 = vCursor * 3;
      const dst2 = vCursor * 2;
      if (isToppling) {
        for (let k = 0; k < vc; k++) {
          const p3 = k * 3;
          transformPointByTopple(bs, oPos[p3], oPos[p3 + 1], oPos[p3 + 2], _pos);
          _tmpA.set(oNrm[p3], oNrm[p3 + 1], oNrm[p3 + 2]).applyQuaternion(bs.hingeQuat);
          const d = dst3 + p3;
          csPosArr[d] = Number.isFinite(_pos.x) ? _pos.x : 0.0;
          csPosArr[d + 1] = Number.isFinite(_pos.y) ? _pos.y : -9999.0;
          csPosArr[d + 2] = Number.isFinite(_pos.z) ? _pos.z : 0.0;
          csNrmArr[d] = Number.isFinite(_tmpA.x) ? _tmpA.x : 0.0;
          csNrmArr[d + 1] = Number.isFinite(_tmpA.y) ? _tmpA.y : 1.0;
          csNrmArr[d + 2] = Number.isFinite(_tmpA.z) ? _tmpA.z : 0.0;
        }
      } else {
        csPosArr.set(oPos, dst3);
        csNrmArr.set(oNrm, dst3);
      }
      csUvArr.set(cs.uv, dst2);
      csColArr.set(cs.col, dst3);

      vCursor += vc;
      sCount++;
    }

    activeCrossSections = sCount;
    activeCrossSectionVerts = vCursor;
    crossSectionGeo.setDrawRange(0, vCursor);
    csPosAttr.needsUpdate = true;
    csNrmAttr.needsUpdate = true;
    csUvAttr.needsUpdate = true;
    csColAttr.needsUpdate = true;
    crossSectionMesh.visible = vCursor > 0;
  }

  /** Synchronize `uDamageSpheres[8]`, `uDamageMeta[8]`, and `uCollapse*[8]` (including `uCollapseTilt` & `uCollapseCut`) */
  function syncBuildingUniforms() {
    const u = buildingMat && buildingMat.userData && buildingMat.userData.uniforms;
    if (!u) return;

    const cCount = Math.min(craters.length, MAX_DAMAGE_SPHERES);
    if (u.uDamageCount) u.uDamageCount.value = cCount;
    const spheres = u.uDamageSpheres && u.uDamageSpheres.value;
    const metas = u.uDamageMeta && u.uDamageMeta.value;
    if (spheres && metas) {
      for (let i = 0; i < MAX_DAMAGE_SPHERES; i++) {
        if (i < cCount) {
          const c = craters[i];
          spheres[i].set(c.x, c.y, c.z, c.radius);
          metas[i].set(c.intensity, c.seed, c.emberGlow, 0.0);
          notifyChunkDamaged(c.chunkId);
        } else {
          spheres[i].set(0.0, -9999.0, 0.0, 0.0);
          metas[i].set(0.0, 0.0, 0.0, 0.0);
        }
      }
    }

    let colSlot = 0;
    const centers = u.uCollapseCenterHalf && u.uCollapseCenterHalf.value;
    const rots = u.uCollapseRotY && u.uCollapseRotY.value;
    const progs = u.uCollapseProg && u.uCollapseProg.value;
    const tilts = u.uCollapseTilt && u.uCollapseTilt.value;
    const cuts = u.uCollapseCut && u.uCollapseCut.value;

    for (let i = 0; i < collapseSlots.length; i++) {
      const bs = collapseSlots[i];
      const needsSlot = !bs.isHero && (bs.cutActive || bs.state === "toppling" || bs.state === "collapsed");
      if (needsSlot && colSlot < MAX_COLLAPSE_SLOTS) {
        notifyChunkDamaged(bs.chunkId);
        bs.shaderSlot = colSlot;
        if (centers && rots && progs) {
          centers[colSlot].set(bs.cx, bs.cz, bs.halfW, bs.halfD);
          // Always pass `origTopY` in rots.w so `aMeta.y` matches static compiled building vertices!
          rots[colSlot].set(bs.cosRot, bs.sinRot, bs.baseY, bs.origTopY);
          if (bs.state === "collapsed") {
            progs[colSlot].set(1.0, bs.rubbleMaxH, bs.seed01, 1.0);
            if (tilts) tilts[colSlot].set(bs.fallWX, bs.fallWZ, bs.tiltAngle, bs.pivOff);
            if (cuts) cuts[colSlot].set(0.0, 0.0, 0.0, 0.0);
          } else if (bs.state === "toppling") {
            const prog = clamp(bs.tiltAngle / TOPPLE_SHATTER_RAD, 0.002, 0.96);
            progs[colSlot].set(prog, bs.rubbleMaxH, bs.seed01, 1.0);
            if (tilts) tilts[colSlot].set(bs.fallWX, bs.fallWZ, bs.tiltAngle, bs.pivOff);
            if (cuts) {
              if (bs.cutActive) cuts[colSlot].set(bs.cutY, bs.cutJagAmp, bs.cutSeed, 1.0);
              else cuts[colSlot].set(0.0, 0.0, 0.0, 0.0);
            }
          } else {
            // Standing lower stump (`section_toppling` or `section_collapsed`): NEVER tilts/moves, cleanly clipped above `cutY`!
            progs[colSlot].set(0.0, bs.rubbleMaxH, bs.seed01, 1.0);
            if (tilts) tilts[colSlot].set(0.0, 0.0, 0.0, 0.0);
            if (cuts) cuts[colSlot].set(bs.cutY, bs.cutJagAmp, bs.cutSeed, 1.0);
          }
        }
        colSlot++;
      } else {
        bs.shaderSlot = -1;
      }
    }

    if (u.uCollapseCount) u.uCollapseCount.value = colSlot;
    if (centers && rots && progs) {
      for (let i = colSlot; i < MAX_COLLAPSE_SLOTS; i++) {
        centers[i].set(0.0, 0.0, 0.0, 0.0);
        rots[i].set(1.0, 0.0, 0.0, 10.0);
        progs[i].set(0.0, 0.0, 0.0, 0.0);
        if (tilts) tilts[i].set(0.0, 0.0, 0.0, 0.0);
        if (cuts) cuts[i].set(0.0, 0.0, 0.0, 0.0);
      }
    }
  }

  // --------------------------------------------------------------------------
  // D. POOLED VFX SPAWNERS (STRICTLY 4 VFX DCs: CHUNKS, PARTICLES, FX, SMOKE)
  // --------------------------------------------------------------------------

  function recycleOldestChunkIndex() {
    if (activeChunks === 0) return 0;
    let bestIdx = 0;
    let bestAge = -1.0;
    for (let i = 0; i < activeChunks; i++) {
      if (chSettled[i] && chAge[i] > bestAge) {
        bestAge = chAge[i];
        bestIdx = i;
      }
    }
    if (bestAge >= 0.0) return bestIdx;
    for (let i = 0; i < activeChunks; i++) {
      if (chAge[i] > bestAge) {
        bestAge = chAge[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function swapRemoveChunk(i) {
    const last = --activeChunks;
    if (i !== last) {
      chBin[i] = chBin[last];
      chX[i] = chX[last]; chY[i] = chY[last]; chZ[i] = chZ[last];
      chVx[i] = chVx[last]; chVy[i] = chVy[last]; chVz[i] = chVz[last];
      chRx[i] = chRx[last]; chRy[i] = chRy[last]; chRz[i] = chRz[last];
      chAvx[i] = chAvx[last]; chAvy[i] = chAvy[last]; chAvz[i] = chAvz[last];
      chSx[i] = chSx[last]; chSy[i] = chSy[last]; chSz[i] = chSz[last];
      chCr[i] = chCr[last]; chCg[i] = chCg[last]; chCb[i] = chCb[last];
      chGroundY[i] = chGroundY[last];
      chSettled[i] = chSettled[last];
      chRubbleDone[i] = chRubbleDone[last];
      chAge[i] = chAge[last];
      _pos.set(chX[i], chY[i], chZ[i]);
      _euler.set(chRx[i], chRy[i], chRz[i]);
      _quat.setFromEuler(_euler);
      _scale.set(chSx[i], chSy[i], chSz[i]);
      _mat4.compose(_pos, _quat, _scale);
      chunkMesh.setMatrixAt(i, _mat4);
      _col.setRGB(chCr[i], chCg[i], chCb[i]);
      chunkMesh.setColorAt(i, _col);
      chunkMatrixDirty = true;
      chunkColorDirty = true;
    }
    chunkMesh.count = activeChunks;
    chunkMesh.visible = activeChunks > 0;
  }

  /** Spawn a faceted architectural masonry/concrete crumble chunk in DC #1 (strictly 0.12-0.72m!) */
  function spawnCrumbleChunk(bin, x, y, z, vx, vy, vz, sx, sy, sz, r, g, b, settledImmediate = false) {
    let slot;
    if (activeChunks < MAX_CRUMBLE_CHUNKS) {
      slot = activeChunks++;
    } else {
      slot = recycleOldestChunkIndex();
    }

    const csx = clamp(sx, 0.14, 0.72);
    const csy = clamp(sy, 0.12, 0.56);
    const csz = clamp(sz, 0.14, 0.72);
    const cr = clamp01(r);
    const cg = clamp01(g);
    const cb = clamp01(b);
    const gY = safeSampleTerrain(x, z, 0);

    chBin[slot] = bin;
    chX[slot] = x;
    chY[slot] = y;
    chZ[slot] = z;
    chVx[slot] = vx;
    chVy[slot] = vy;
    chVz[slot] = vz;
    chRx[slot] = settledImmediate ? (rng() - 0.5) * 0.24 : rng() * 6.283185;
    chRy[slot] = rng() * 6.283185;
    chRz[slot] = settledImmediate ? (rng() - 0.5) * 0.24 : rng() * 6.283185;
    chAvx[slot] = settledImmediate ? 0 : (rng() - 0.5) * 14.0;
    chAvy[slot] = settledImmediate ? 0 : (rng() - 0.5) * 14.0;
    chAvz[slot] = settledImmediate ? 0 : (rng() - 0.5) * 14.0;
    chSx[slot] = csx;
    chSy[slot] = csy;
    chSz[slot] = csz;
    chCr[slot] = cr;
    chCg[slot] = cg;
    chCb[slot] = cb;
    chGroundY[slot] = gY;
    chSettled[slot] = settledImmediate ? 1 : 0;
    chRubbleDone[slot] = settledImmediate ? 1 : 0;
    chAge[slot] = 0;

    _pos.set(x, y, z);
    _euler.set(chRx[slot], chRy[slot], chRz[slot]);
    _quat.setFromEuler(_euler);
    _scale.set(csx, csy, csz);
    _mat4.compose(_pos, _quat, _scale);
    chunkMesh.setMatrixAt(slot, _mat4);
    _col.setRGB(cr, cg, cb);
    chunkMesh.setColorAt(slot, _col);
    chunkMatrixDirty = true;
    chunkColorDirty = true;
    chunkMesh.count = activeChunks;
    chunkMesh.visible = true;
    return slot;
  }

  function flushChunkMeshUpdates() {
    if (chunkMatrixDirty && activeChunks > 0) {
      chunkMesh.instanceMatrix.needsUpdate = true;
      chunkMatrixDirty = false;
    }
    if (chunkColorDirty && chunkMesh.instanceColor && activeChunks > 0) {
      chunkMesh.instanceColor.needsUpdate = true;
      chunkColorDirty = false;
    }
  }

  /** Spawn a fine disintegration particle in DC #2 (glass shard, concrete dust grain, masonry crumb or spark) */
  function spawnCrumbleParticle(x, y, z, vx, vy, vz, sx, sy, sz, r, g, b, life, drag = 0.65, gravScale = 1.0) {
    let slot;
    if (activeParticles < MAX_PARTICLE_CRUMBLE) {
      slot = activeParticles++;
    } else {
      slot = particleCursor;
      particleCursor = (particleCursor + 1) % MAX_PARTICLE_CRUMBLE;
    }

    const cr = clamp01(r);
    const cg = clamp01(g);
    const cb = clamp01(b);

    ptX[slot] = x;
    ptY[slot] = y;
    ptZ[slot] = z;
    ptVx[slot] = vx;
    ptVy[slot] = vy;
    ptVz[slot] = vz;
    ptRx[slot] = rng() * 6.283185;
    ptRy[slot] = rng() * 6.283185;
    ptRz[slot] = rng() * 6.283185;
    ptAvx[slot] = (rng() - 0.5) * 24.0;
    ptAvy[slot] = (rng() - 0.5) * 24.0;
    ptAvz[slot] = (rng() - 0.5) * 24.0;
    ptSx[slot] = sx;
    ptSy[slot] = sy;
    ptSz[slot] = sz;
    ptLife[slot] = life;
    ptMaxLife[slot] = life;
    ptGroundY[slot] = safeSampleTerrain(x, z, 0) + 0.05;
    ptDrag[slot] = drag;
    ptGravScale[slot] = gravScale;
    ptSettled[slot] = 0;
    ptCr[slot] = cr;
    ptCg[slot] = cg;
    ptCb[slot] = cb;

    _pos.set(x, y, z);
    _euler.set(ptRx[slot], ptRy[slot], ptRz[slot]);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    particleMesh.setMatrixAt(slot, _mat4);
    _col.setRGB(cr, cg, cb);
    particleMesh.setColorAt(slot, _col);
    particleMatrixDirty = true;
    particleColorDirty = true;
    particleMesh.count = activeParticles;
    particleMesh.visible = true;
  }

  function flushParticleMeshUpdates() {
    if (particleMatrixDirty && activeParticles > 0) {
      particleMesh.instanceMatrix.needsUpdate = true;
      particleMatrixDirty = false;
    }
    if (particleColorDirty && particleMesh.instanceColor && activeParticles > 0) {
      particleMesh.instanceColor.needsUpdate = true;
      particleColorDirty = false;
    }
  }

  function spawnExplosionFx(kind, x, y, z, vx, vy, vz, size0, size1, r, g, b, maxAge, nx = 0, ny = 1, nz = 0, groundY = 0) {
    let slot;
    if (activeExplosionFx < MAX_EXPLOSION_FX) {
      slot = activeExplosionFx++;
    } else {
      slot = fxCursor;
      fxCursor = (fxCursor + 1) % MAX_EXPLOSION_FX;
    }
    const seed = rng();
    fKind[slot] = kind;
    fX[slot] = x;
    fY[slot] = y;
    fZ[slot] = z;
    fVx[slot] = vx;
    fVy[slot] = vy;
    fVz[slot] = vz;
    fNx[slot] = nx;
    fNy[slot] = ny;
    fNz[slot] = nz;
    fSize0[slot] = size0;
    fSize1[slot] = size1;
    fAge[slot] = 0;
    fMaxAge[slot] = maxAge;
    fCr[slot] = r;
    fCg[slot] = g;
    fCb[slot] = b;
    fSeed[slot] = seed;
    fGroundY[slot] = groundY;
    fxKindAttrArr[slot] = kind >= 2 ? 2.0 : kind;
    const o3 = slot * 3;
    fxLifeSeedArr[o3] = 0.0;
    fxLifeSeedArr[o3 + 1] = seed;
    fxLifeSeedArr[o3 + 2] = 1.0;

    _pos.set(x, y, z);
    _quat.identity();
    _scale.set(size0, size0, 1.0);
    _mat4.compose(_pos, _quat, _scale);
    explosionFxMesh.setMatrixAt(slot, _mat4);
    _col.setRGB(r, g, b);
    explosionFxMesh.setColorAt(slot, _col);
    explosionFxMesh.instanceMatrix.needsUpdate = true;
    fxKindAttr.needsUpdate = true;
    fxLifeSeedAttr.needsUpdate = true;
    if (explosionFxMesh.instanceColor) explosionFxMesh.instanceColor.needsUpdate = true;
    explosionFxMesh.visible = true;
    explosionFxMesh.count = activeExplosionFx;
  }

  function spawnSmokePuff(x, y, z, vx, vy, vz, size0, size1, peakAlpha, r, g, b, maxAge, emberHot = 0.0) {
    let slot;
    if (activeSmoke < MAX_SMOKE) {
      slot = activeSmoke++;
    } else {
      slot = smokeCursor;
      smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
    }
    pX[slot] = x;
    pY[slot] = y;
    pZ[slot] = z;
    pVx[slot] = vx;
    pVy[slot] = vy;
    pVz[slot] = vz;
    pSize0[slot] = size0;
    pSize1[slot] = size1;
    pRot[slot] = rng() * 6.283185;
    pRotVel[slot] = (rng() - 0.5) * 0.65;
    pAge[slot] = 0;
    pMaxAge[slot] = maxAge;
    pPeakAlpha[slot] = peakAlpha;
    pBaseR[slot] = r;
    pBaseG[slot] = g;
    pBaseB[slot] = b;
    pEmberHot[slot] = emberHot;

    _pos.set(x, y, z);
    _quat.identity();
    _scale.set(size0, size0, 1.0);
    _mat4.compose(_pos, _quat, _scale);
    smokeMesh.setMatrixAt(slot, _mat4);
    smokeAlphaArr[slot] = 0.08 * peakAlpha;
    smokeEmberArr[slot] = emberHot;
    _col.setRGB(clamp01(r), clamp01(g), clamp01(b));
    smokeMesh.setColorAt(slot, _col);
    smokeMesh.instanceMatrix.needsUpdate = true;
    smokeAlphaAttr.needsUpdate = true;
    smokeEmberAttr.needsUpdate = true;
    if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    smokeMesh.visible = true;
    smokeMesh.count = activeSmoke;
  }

  /** Register a ~2.5s continuous post-hit edge particle crumble cascade emitter */
  function registerCrumbleEmitter(bin, origX, origY, origZ, nx, ny, nz, radius, r01, g01, b01, duration = 2.5, rate = 38.0) {
    if (crumbleEmitters.length >= MAX_CRUMBLE_EMITTERS) crumbleEmitters.shift();
    crumbleEmitters.push({
      bin,
      origX,
      origY,
      origZ,
      nx,
      ny,
      nz,
      radius,
      r01,
      g01,
      b01,
      age: 0.0,
      maxAge: duration,
      rate,
      accum: 0.0,
    });
  }

  // --------------------------------------------------------------------------
  // E. AUDIO, CAMERA SHAKE & INTENSE LOCALIZED IMPACT CRUMBLING BURSTS
  // --------------------------------------------------------------------------

  let lastCamX = 0;
  let lastCamY = 30;
  let lastCamZ = 0;
  let hasCamPos = false;

  function distanceToCamera(x, y, z) {
    if (!hasCamPos) return 26.0;
    return Math.hypot(x - lastCamX, y - lastCamY, z - lastCamZ);
  }

  function triggerShake(trauma01, x, y, z) {
    if (!onCameraShake) return;
    const dist = distanceToCamera(x, y, z);
    const atten = 1.0 / (1.0 + Math.pow(dist / 85.0, 1.32));
    const amt = clamp01(trauma01 * atten);
    if (amt > 0.015) onCameraShake(amt, { x, y, z });
  }

  function playBlastAudio(type, x, y, z, intensity = 1.0, playRpgBoom = false) {
    if (!audio) return;
    const dist = distanceToCamera(x, y, z);
    if (playRpgBoom && typeof audio.playWeaponSound === "function") {
      audio.playWeaponSound("rpg_boom", dist, intensity);
    }
    if (typeof audio.playBuildingDestructionSound === "function") {
      audio.playBuildingDestructionSound(type, dist, intensity);
    }
  }

  /**
   * Unleash dramatic shell-impact stone/brick/pixel chunk spray + dense splinter/glass/dust cloud +
   * fireball + shockwave + billowing sunlit smoke plumes strictly from the exact hit point (ZERO rebar boxes!).
   */
  function spawnLocalizedImpactVfx(hx, hy, hz, nx, ny, nz, radius, r01, g01, b01, type, bin = 0) {
    const isSmall = type === "pistol" || type === "rifle" || type === "bullet";
    const isShotgun = type === "shotgun";
    const isRam = type === "vehicle_ram";
    const isMega = type === "rpg" || type === "rocket" || type === "c4" || type === "explosion" || type === "collapse_impact" || radius >= 5.2;

    const chunkCount = isMega ? 104 : isRam ? 44 : isShotgun ? 30 : 12;
    const particleCount = isMega ? 210 : isRam ? 92 : isShotgun ? 72 : 36;
    const fireballCount = isMega ? 13 : isShotgun ? 3 : isRam ? 2 : 1;
    const sparkCount = isMega ? 76 : isShotgun ? 28 : isRam ? 24 : 16;
    const smokeCount = isMega ? 48 : isShotgun ? 18 : isRam ? 20 : 8;

    const terrY = safeSampleTerrain(hx, hz, 0);
    const spreadR = clamp(radius * 0.42, 0.25, 3.2);

    // Transient local warm explosion PointLight flash (0.28s decay, castShadow = false -> 0 shadow cost!)
    if (isMega) {
      triggerBlastFlash(
        hx + nx * 1.1,
        Math.max(hy, terrY + 1.2),
        hz + nz * 1.1,
        type === "collapse_impact" ? 64.0 : 54.0,
        Math.max(54.0, radius * 7.8),
        0.28
      );
    } else if (isShotgun || isRam) {
      triggerBlastFlash(hx + nx * 0.4, Math.max(hy, terrY + 0.6), hz + nz * 0.4, 16.0, 22.0, 0.14);
    }

    // 1) DC #1: Faceted architectural stone/brick/concrete crumble chunks (0.12-0.72m), facade-color matched!
    for (let i = 0; i < chunkCount; i++) {
      const ang = rng() * 6.283185;
      const spd = (isMega ? 8.5 : isShotgun ? 6.5 : isRam ? 6.0 : 4.2) + rng() * (isMega ? 14.5 : 7.0);
      const sx0 = hx + (rng() - 0.5) * spreadR + nx * 0.32;
      const sy0 = Math.max(hy + (rng() - 0.45) * spreadR, terrY + 0.25);
      const sz0 = hz + (rng() - 0.5) * spreadR + nz * 0.32;
      const vx = Math.cos(ang) * spd * 0.65 + nx * (spd * 0.78);
      const vy = (isMega ? 2.5 : 1.2) + rng() * (isMega ? 11.5 : 5.2);
      const vz = Math.sin(ang) * spd * 0.65 + nz * (spd * 0.78);

      const isCharred = rng() < 0.26;
      const shade = isCharred ? 0.26 + rng() * 0.20 : 0.74 + rng() * 0.36;
      const baseSz = (isMega ? 0.24 : isShotgun ? 0.17 : 0.12) + rng() * (isMega ? 0.44 : isShotgun ? 0.28 : 0.16);
      spawnCrumbleChunk(
        bin,
        sx0,
        sy0,
        sz0,
        vx,
        vy,
        vz,
        clamp(baseSz * (0.85 + rng() * 0.35), 0.14, 0.70),
        clamp(baseSz * (0.58 + rng() * 0.34), 0.12, 0.52),
        clamp(baseSz * (0.85 + rng() * 0.35), 0.14, 0.70),
        r01 * shade,
        g01 * shade,
        b01 * shade,
        false
      );
    }
    flushChunkMeshUpdates();

    // 2) DC #2: Dense particle disintegration cloud — glass shards, pulverizing concrete dust grains & sparks!
    let glassCount = 0;
    for (let i = 0; i < particleCount; i++) {
      const ang = rng() * 6.283185;
      const spd = (isMega ? 10.5 : isShotgun ? 8.0 : 5.5) + rng() * (isMega ? 22.0 : 11.0);
      const px0 = hx + (rng() - 0.5) * spreadR * 1.15 + nx * 0.35;
      const py0 = Math.max(hy + (rng() - 0.45) * spreadR * 1.15, terrY + 0.18);
      const pz0 = hz + (rng() - 0.5) * spreadR * 1.15 + nz * 0.35;
      const vx = Math.cos(ang) * spd * 0.74 + nx * (spd * 0.72);
      const vy = (isMega ? 2.8 : 1.0) + rng() * (isMega ? 14.5 : 7.0);
      const vz = Math.sin(ang) * spd * 0.74 + nz * (spd * 0.72);

      const mod = i % 5;
      if (mod === 0) {
        // Sparkling shattered glass shard
        glassCount++;
        const tint = rng();
        const cr = tint < 0.5 ? 0.72 : 0.88;
        const cg = tint < 0.5 ? 0.88 : 0.96;
        const cb = 1.0;
        const w = 0.07 + rng() * 0.14;
        spawnCrumbleParticle(px0, py0, pz0, vx, vy, vz, w, w * (0.8 + rng() * 0.6), 0.028, cr, cg, cb, 1.8 + rng() * 1.8, 0.45, 0.95);
      } else if (mod === 1 && isMega) {
        // Hot orange-gold glowing masonry ember grain
        const w = 0.05 + rng() * 0.09;
        spawnCrumbleParticle(px0, py0, pz0, vx * 1.15, vy * 1.1, vz * 1.15, w, w, w, 1.0, 0.58 + rng() * 0.32, 0.16, 0.9 + rng() * 1.0, 0.35, 0.85);
      } else {
        // Pulverized fine concrete / brick dust grain & pebble
        const shade = 0.62 + rng() * 0.46;
        const isFineDust = mod >= 3;
        const sz = isFineDust ? 0.04 + rng() * 0.075 : 0.075 + rng() * 0.125;
        spawnCrumbleParticle(
          px0, py0, pz0,
          vx * (isFineDust ? 0.68 : 0.95),
          vy * (isFineDust ? 0.65 : 0.95),
          vz * (isFineDust ? 0.68 : 0.95),
          sz, sz * (0.7 + rng() * 0.5), sz * (0.7 + rng() * 0.5),
          lerp(0.74, r01, 0.62) * shade,
          lerp(0.72, g01, 0.62) * shade,
          lerp(0.68, b01, 0.62) * shade,
          isFineDust ? 1.9 + rng() * 2.2 : 2.2 + rng() * 2.0,
          isFineDust ? 1.65 : 0.55,
          isFineDust ? 0.42 : 1.0
        );
      }
    }
    flushParticleMeshUpdates();

    // 3) DC #3: Volumetric turbulent plasma fireballs + dual expanding shockwave rings + curved spark trails!
    for (let i = 0; i < fireballCount; i++) {
      const isCorePuff = i === 0 && isMega;
      const fSize0 = isCorePuff
        ? Math.max(3.8, radius * 0.62)
        : (isMega ? 3.2 : isShotgun ? 1.5 : 0.65) + rng() * (isMega ? 2.8 : 0.65);
      const fSize1 = fSize0 * (isCorePuff ? 3.6 : isMega ? 3.4 : 2.1);
      const off = isCorePuff ? 0.35 : isMega ? Math.min(2.6, radius * 0.38) : 0.25;
      spawnExplosionFx(
        0,
        hx + (rng() - 0.5) * off + nx * (isMega ? 0.95 : 0.28),
        hy + (rng() - 0.35) * off,
        hz + (rng() - 0.5) * off + nz * (isMega ? 0.95 : 0.28),
        nx * (isMega ? 3.6 + rng() * 5.2 : 1.0) + (rng() - 0.5) * 3.0,
        (isMega ? 3.4 : 0.8) + rng() * (isMega ? 6.4 : 1.6),
        nz * (isMega ? 3.6 + rng() * 5.2 : 1.0) + (rng() - 0.5) * 3.0,
        fSize0,
        fSize1,
        1.0,
        0.88 + rng() * 0.12,
        0.48 + rng() * 0.28,
        (isCorePuff ? 0.36 : isMega ? 0.42 : 0.14) + rng() * (isMega ? 0.34 : 0.08),
        nx,
        ny,
        nz,
        terrY
      );
    }

    if (isMega || isShotgun) {
      const ringMax = isMega ? Math.max(16.5, radius * 2.8) : 6.2;
      // Ring 1: Fast supersonic blast shockwave ring aligned to impact normal
      spawnExplosionFx(
        2,
        hx + nx * 0.75,
        hy + ny * 0.35,
        hz + nz * 0.75,
        0,
        0,
        0,
        isMega ? 2.4 : 1.0,
        ringMax,
        1.0,
        0.86,
        0.54,
        isMega ? 0.30 : 0.20,
        nx,
        ny,
        nz,
        terrY
      );
      if (isMega) {
        // Ring 2: Wide ground-hugging amber-dust pressure wave sweeping across the avenue
        spawnExplosionFx(
          3,
          hx,
          Math.min(hy, terrY + 2.8) + 0.35,
          hz,
          0,
          0.35,
          0,
          3.2,
          ringMax * 1.32,
          1.0,
          0.68,
          0.26,
          0.52,
          0,
          1,
          0,
          terrY
        );
      }
    }

    for (let i = 0; i < sparkCount; i++) {
      const ang = rng() * 6.283185;
      const spd = (isMega ? 16.5 : 9.5) + rng() * (isMega ? 28.0 : 12.5);
      spawnExplosionFx(
        1,
        hx + (rng() - 0.5) * Math.min(2.1, spreadR) + nx * 0.38,
        hy + (rng() - 0.4) * Math.min(2.1, spreadR),
        hz + (rng() - 0.5) * Math.min(2.1, spreadR) + nz * 0.38,
        Math.cos(ang) * spd * 0.76 + nx * (spd * 0.74),
        (isMega ? 5.2 : 2.0) + rng() * (isMega ? 17.5 : 8.5),
        Math.sin(ang) * spd * 0.76 + nz * (spd * 0.74),
        (isMega ? 0.22 : 0.12) + rng() * 0.18,
        (isMega ? 1.55 : 0.70) + rng() * (isMega ? 1.65 : 0.60),
        1.0,
        0.74 + rng() * 0.24,
        0.24 + rng() * 0.18,
        (isMega ? 0.46 : 0.22) + rng() * (isMega ? 0.56 : 0.24),
        0,
        1,
        0,
        terrY
      );
    }

    // 4) DC #4: Sunlit / golden-hour billowing concrete dust & pyroclastic smoke plumes!
    const dustR = lerp(0.76, r01, 0.36);
    const dustG = lerp(0.74, g01, 0.36);
    const dustB = lerp(0.70, b01, 0.36);
    for (let i = 0; i < smokeCount; i++) {
      const ang = rng() * 6.283185;
      const spd = (isMega ? 5.8 : isSmall ? 1.8 : 3.6) + rng() * (isMega ? 14.5 : 4.8);
      const isSoot = isMega && i < Math.floor(smokeCount * 0.35);
      const shade = isSoot ? 0.22 + rng() * 0.14 : 0.80 + rng() * 0.22;
      spawnSmokePuff(
        hx + (rng() - 0.5) * spreadR * 1.1 + nx * (isMega ? 1.1 : 0.28),
        Math.max(hy + (rng() - 0.45) * spreadR, terrY + 0.8),
        hz + (rng() - 0.5) * spreadR * 1.1 + nz * (isMega ? 1.1 : 0.28),
        Math.cos(ang) * spd * 0.72 + nx * (spd * 0.76),
        (isMega ? 2.2 : 0.7) + rng() * (isMega ? 7.8 : 2.2),
        Math.sin(ang) * spd * 0.72 + nz * (spd * 0.76),
        (isMega ? 3.4 : isSmall ? 0.75 : 1.8) + rng() * (isMega ? 3.0 : 0.9),
        (isMega ? 22.0 : isSmall ? 3.6 : 9.2) + rng() * (isMega ? 18.0 : 3.6),
        isSoot ? 0.82 : 0.62 + rng() * 0.20,
        dustR * shade,
        dustG * shade,
        dustB * shade,
        (isMega ? 5.4 : isSmall ? 1.7 : 3.2) + rng() * (isMega ? 3.6 : 1.2),
        isSoot ? 0.85 : isMega ? 0.32 : 0.0
      );
    }

    return { chunkCount, glassCount };
  }

  // --------------------------------------------------------------------------
  // F. RUBBLE HEIGHTFIELD, SECTIONAL 3D TOPPLING & STREET IMPACT SHATTER PHYSICS
  // --------------------------------------------------------------------------

  function addRubbleField(
    idx,
    bin,
    cx,
    cz,
    footprintCx,
    footprintCz,
    halfW,
    halfD,
    rubbleHalfW,
    rubbleHalfD,
    cosRot,
    sinRot,
    baseY,
    maxH,
    baseCollapsed
  ) {
    if (rubbleFields.length >= MAX_RUBBLE_FIELDS) {
      const old = rubbleFields.shift();
      if (old && rubbleFieldByBin.get(old.bin) === old) rubbleFieldByBin.delete(old.bin);
    }
    const cells = new Float32Array(RUBBLE_GRID_N * RUBBLE_GRID_N);
    const clampedMaxH = clamp(maxH, 0.95, MAX_RUBBLE_HEIGHT_M);
    const baseDomeH = clamp(clampedMaxH * 0.84, 0.85, 1.88);
    for (let rz = 0; rz < RUBBLE_GRID_N; rz++) {
      const nz = ((rz + 0.5) / RUBBLE_GRID_N) * 2.0 - 1.0;
      for (let rx = 0; rx < RUBBLE_GRID_N; rx++) {
        const nx = ((rx + 0.5) / RUBBLE_GRID_N) * 2.0 - 1.0;
        const r2 = Math.min(1.0, nx * nx + nz * nz);
        const dome = clamp01(1.0 - r2 * 0.78);
        cells[rz * RUBBLE_GRID_N + rx] = baseDomeH * (0.28 + 0.72 * dome);
      }
    }
    const rf = {
      idx,
      bin,
      cx,
      cz,
      footprintCx,
      footprintCz,
      halfW,
      halfD,
      rubbleHalfW,
      rubbleHalfD,
      cosRot,
      sinRot,
      baseY,
      maxH: clampedMaxH,
      baseCollapsed: Boolean(baseCollapsed),
      cells,
    };
    rubbleFields.push(rf);
    rubbleFieldByBin.set(bin, rf);
    return rf;
  }

  function ensureRubbleField(bs) {
    // Reuse an existing base-collapsed rubble field if already created for this bin
    for (let i = 0; i < rubbleFields.length; i++) {
      if (rubbleFields[i].bin === bs.bin && rubbleFields[i].baseCollapsed) return rubbleFields[i];
    }
    const spanH = Math.max(8.0, bs.currentTopY - bs.baseY);
    const fallSpan = Math.min(spanH * 0.34, 22.0);
    return addRubbleField(
      bs.idx,
      bs.bin,
      bs.cx + bs.fallWX * fallSpan * 0.30,
      bs.cz + bs.fallWZ * fallSpan * 0.30,
      bs.cx,
      bs.cz,
      bs.halfW,
      bs.halfD,
      bs.halfW * 1.42 + Math.abs(bs.fallLocalX) * fallSpan * 0.42,
      bs.halfD * 1.42 + Math.abs(bs.fallLocalZ) * fallSpan * 0.42,
      bs.cosRot,
      bs.sinRot,
      bs.baseY,
      bs.rubbleMaxH,
      true
    );
  }

  function depositSettledChunkToRubble(bin, wx, wz, chunkSy) {
    for (let i = rubbleFields.length - 1; i >= 0; i--) {
      const rf = rubbleFields[i];
      if (rf.bin !== bin) continue;
      const dx = wx - rf.cx;
      const dz = wz - rf.cz;
      const lx = dx * rf.cosRot + dz * rf.sinRot;
      const lz = -dx * rf.sinRot + dz * rf.cosRot;
      const u = (lx / Math.max(1.0, rf.rubbleHalfW) + 1.0) * 0.5;
      const v = (lz / Math.max(1.0, rf.rubbleHalfD) + 1.0) * 0.5;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const gx = clamp(Math.floor(u * RUBBLE_GRID_N), 0, RUBBLE_GRID_N - 1);
      const gz = clamp(Math.floor(v * RUBBLE_GRID_N), 0, RUBBLE_GRID_N - 1);
      const ci = gz * RUBBLE_GRID_N + gx;
      rf.cells[ci] = Math.min(rf.maxH, rf.cells[ci] + chunkSy * 0.085);
      return;
    }
  }

  function ensureCollapseSlot(bs) {
    if (collapseSlots.includes(bs)) return;
    if (collapseSlots.length >= MAX_COLLAPSE_SLOTS) {
      let victim =
        collapseSlots.find((s) => s.state === "collapsed") ||
        collapseSlots.find((s) => s.state === "section_collapsed" && s.activeSectionCount === 0) ||
        collapseSlots[0];
      if (victim) restoreBuilding(victim.bin);
    }
    collapseSlots.push(bs);
  }

  /** Synchronize craters & stump cap for a base-toppling building in exact 3D lockstep */
  function syncTopplingAttachments(bs) {
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      if (c.bin !== bs.bin) continue;
      transformPointByTopple(bs, c.origX, c.origY, c.origZ, _pos);
      c.x = _pos.x;
      c.y = _pos.y;
      c.z = _pos.z;
    }
    if (bs.cutActive && bs.crossSection) {
      syncCrossSections();
    }
  }

  /**
   * Stage-3 Street Impact Shatter for a Falling Upper Building Section (Case B):
   * Leaves the standing lower base `[baseY .. fractureY]` 100% intact & solid (`baseIntact = true`,
   * `isBaseCollapse = false`, storefronts intact!), hides the upper-section mesh, erupts massive
   * facade-tinted chunks + dust + low-profile drivable street rubble (`<= 0.68m`) at the landing zone!
   */
  function shatterFallingSection(sec, instant = false) {
    if (!sec || !sec.active) return 0;

    sec.active = false;
    sec.phase = 0;
    sec.mesh.visible = false;

    const bs = buildingStateByBin.get(sec.bin) || null;
    if (bs) {
      bs.activeSectionCount = Math.max(0, bs.activeSectionCount - 1);
      if (bs.state === "section_toppling" && bs.activeSectionCount === 0) {
        bs.state = "section_collapsed";
      }
    }

    const impX = sec.pos.x;
    const impZ = sec.pos.z;
    const terrY = safeSampleTerrain(impX, impZ, sec.baseY);
    const impY = terrY + 1.4;

    // Street-impact rubble mound at landing zone (`baseCollapsed: false` so standing lower base stays 100% SOLID!)
    const rubbleMaxH = clamp(1.15 + sec.secH * 0.018, 1.15, MAX_RUBBLE_HEIGHT_M);
    addRubbleField(
      sec.idx,
      sec.bin,
      impX,
      impZ,
      sec.origCx,
      sec.origCz,
      sec.halfW,
      sec.halfD,
      Math.max(sec.halfW, sec.halfH * 0.55) * 1.25,
      Math.max(sec.halfD, sec.halfH * 0.55) * 1.25,
      sec.cosRot,
      sec.sinRot,
      terrY,
      rubbleMaxH,
      false
    );

    const r01 = sec.r01;
    const g01 = sec.g01;
    const b01 = sec.b01;
    const shatterChunks = instant ? 180 : clamp(Math.round(170 + sec.secH * 3.0), 180, 280);
    const spreadSpan = Math.max(sec.halfW, sec.halfD, sec.secH * 0.35);

    for (let i = 0; i < shatterChunks; i++) {
      const spreadX = (rng() - 0.5) * spreadSpan * 2.1;
      const spreadZ = (rng() - 0.5) * spreadSpan * 2.1;
      const wx = impX + spreadX * sec.cosRot - spreadZ * sec.sinRot;
      const wz = impZ + spreadX * sec.sinRot + spreadZ * sec.cosRot;
      const gY = safeSampleTerrain(wx, wz, terrY);

      const csx = 0.20 + rng() * 0.46;
      const csy = 0.14 + rng() * 0.34;
      const csz = 0.20 + rng() * 0.46;
      const isDark = rng() < 0.24;
      const shade = isDark ? 0.28 + rng() * 0.22 : 0.74 + rng() * 0.34;

      if (instant) {
        const rs = sampleRubbleHeight(wx, wz);
        const surfY = rs.onRubble ? rs.y : gY + 0.14;
        const rotHalfV = csy * 0.52;
        const hPile = Math.max(
          gY - rotHalfV * 0.10,
          Math.min(surfY + 0.08 - rotHalfV, gY + MAX_SETTLED_CHUNK_TOP_M - rotHalfV)
        );
        spawnCrumbleChunk(sec.bin, wx, hPile, wz, 0, 0, 0, csx, csy, csz, r01 * shade, g01 * shade, b01 * shade, true);
        depositSettledChunkToRubble(sec.bin, wx, wz, csy);
      } else {
        const ang = rng() * 6.283185;
        const outSpd = 5.5 + rng() * 14.5;
        const startY = gY + 1.0 + rng() * Math.min(10.0, sec.secH * 0.35);
        spawnCrumbleChunk(
          sec.bin,
          wx,
          startY,
          wz,
          Math.cos(ang) * outSpd + sec.fallWX * (3.5 + rng() * 6.0),
          2.2 + rng() * 10.5,
          Math.sin(ang) * outSpd + sec.fallWZ * (3.5 + rng() * 6.0),
          csx,
          csy,
          csz,
          r01 * shade,
          g01 * shade,
          b01 * shade,
          false
        );
      }
    }
    flushChunkMeshUpdates();

    if (!instant) {
      const { glassCount } = spawnLocalizedImpactVfx(impX, impY, impZ, sec.fallWX, 0.85, sec.fallWZ, 11.0, r01, g01, b01, "collapse_impact", sec.bin);

      for (let k = 0; k < 26; k++) {
        const ang = (k / 26) * 6.283185 + rng() * 0.25;
        const outSpd = 10.5 + rng() * 17.5;
        const dustR = lerp(0.76, r01, 0.34) * (0.78 + rng() * 0.24);
        const dustG = lerp(0.74, g01, 0.34) * (0.78 + rng() * 0.24);
        const dustB = lerp(0.70, b01, 0.34) * (0.78 + rng() * 0.24);
        spawnSmokePuff(
          impX + Math.cos(ang) * (3.5 + rng() * 7.5),
          impY + rng() * 4.0,
          impZ + Math.sin(ang) * (3.5 + rng() * 7.5),
          Math.cos(ang) * outSpd + sec.fallWX * 5.5,
          2.0 + rng() * 6.8,
          Math.sin(ang) * outSpd + sec.fallWZ * 5.5,
          5.5 + rng() * 4.5,
          28.0 + rng() * 24.0,
          0.74 + rng() * 0.16,
          dustR,
          dustG,
          dustB,
          6.2 + rng() * 3.8,
          k < 6 ? 0.35 : 0.0
        );
      }

      if (glassCount > 0) {
        emitEvent({
          type: "glass_shattered",
          bin: sec.bin,
          hitPos: { x: impX, y: impY, z: impZ },
          shardCount: glassCount,
          stage: bStage[sec.idx],
        });
      }

      playBlastAudio("collapse", impX, impY, impZ, 0.96, true);
      playBlastAudio("rubble", impX, impY, impZ, 0.96, false);
      triggerShake(0.88, impX, impY, impZ);
    }

    emitEvent({
      type: "section_collapsed",
      bin: sec.bin,
      idx: sec.idx,
      stage: bStage[sec.idx],
      hp: bHp[sec.idx],
      state: bs ? bs.state : "section_collapsed",
      fractureY: sec.fractureY,
      isBaseCollapse: false,
      baseIntact: bs ? bs.baseIntact : true,
      currentTopY: bs ? bs.currentTopY : sec.fractureY,
      shatterChunks,
      fallDir: { x: sec.fallWX, z: sec.fallWZ },
      cx: sec.origCx,
      cz: sec.origCz,
      halfW: sec.halfW,
      halfD: sec.halfD,
      cosRot: sec.cosRot,
      sinRot: sec.sinRot,
      worldPos: { x: impX, y: impY, z: impZ },
      building: buildStateSnapshot(sec.idx),
    });

    return shatterChunks;
  }

  /**
   * Case B — Mid-Floor / Upper-Floor Sectional 3D Topple:
   *   - Standing lower base `[baseY .. fractureY]` stays 100% INTACT & UNMOVED (`baseIntact = true`,
   *     `isBaseCollapse = false`, storefronts untouched, cleanly clipped via `uCollapseCut` + solid dark stump cap!).
   *   - Upper tower `[fractureY .. prevTopY]` spawns in the 4-slot falling-section pool with exact original PBR
   *     facade, hinges at `fractureY` toward `fallDir`, shears off at 42° under `18 m/s²` gravity, and shatters on street!
   *   - Live `currentTopY = fractureY` + reset lower-stump damage counters enable Stage-2 secondary base collapse!
   */
  function startSectionalTopple(bs, fractureY, dirLX, dirLZ, instant = false) {
    if (bs.isHero || bs.state === "toppling" || bs.state === "collapsed") return false;

    const prevTopY = bs.currentTopY;
    const clampedCutY = clamp(fractureY, bs.baseY + 5.5, prevTopY - SECTION_MIN_UPPER_H);
    const secH = prevTopY - clampedCutY;
    if (secH < SECTION_MIN_UPPER_H - 0.01) return false;

    ensureCollapseSlot(bs);

    const len = Math.hypot(dirLX, dirLZ);
    const flx = len > 1e-4 ? dirLX / len : -1.0;
    const flz = len > 1e-4 ? dirLZ / len : 0.0;

    let fallWX = flx * bs.cosRot - flz * bs.sinRot;
    let fallWZ = flx * bs.sinRot + flz * bs.cosRot;
    const wLen = Math.hypot(fallWX, fallWZ);
    if (wLen > 1e-4) {
      fallWX /= wLen;
      fallWZ /= wLen;
    } else {
      fallWX = -1.0;
      fallWZ = 0.0;
    }

    const ex = Math.abs(flx) > 1e-4 ? bs.halfW / Math.abs(flx) : 1e9;
    const ez = Math.abs(flz) > 1e-4 ? bs.halfD / Math.abs(flz) : 1e9;
    const pivOff = Math.min(ex, ez) * 0.72;
    const pivX = bs.cx + fallWX * pivOff;
    const pivY = clampedCutY;
    const pivZ = bs.cz + fallWZ * pivOff;

    // Acquire a pooled falling-section slot (shatter oldest active slot cleanly if all 4 are busy)
    let sec = null;
    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      if (!fallingSections[s].active) {
        sec = fallingSections[s];
        break;
      }
    }
    if (!sec) {
      let oldest = fallingSections[0];
      for (let s = 1; s < MAX_FALLING_SECTIONS; s++) {
        if (fallingSections[s].age > oldest.age) oldest = fallingSections[s];
      }
      shatterFallingSection(oldest, true);
      sec = oldest;
    }

    const idx = bs.idx;
    const isOriginalRoof = Math.abs(prevTopY - bs.origTopY) < 0.25;
    populateFallingSectionGeometry(
      sec,
      bs.halfW,
      bs.halfD,
      clampedCutY,
      prevTopY,
      bs.baseY,
      bs.origTopY,
      bStyle[idx],
      bR[idx],
      bG[idx],
      bB[idx],
      bs.seed01,
      isOriginalRoof
    );

    const midY = 0.5 * (clampedCutY + prevTopY);
    const halfH = secH * 0.5;
    const yawRad = -Math.atan2(bs.sinRot, bs.cosRot);

    sec.active = true;
    sec.bin = bs.bin;
    sec.idx = idx;
    sec.phase = 1;
    sec.age = 0.0;
    sec.emitAccum = 0.0;
    sec.fractureY = clampedCutY;
    sec.origCx = bs.cx;
    sec.origCz = bs.cz;
    sec.halfW = bs.halfW;
    sec.halfD = bs.halfD;
    sec.halfH = halfH;
    sec.secH = secH;
    sec.cosRot = bs.cosRot;
    sec.sinRot = bs.sinRot;
    sec.baseY = bs.baseY;
    sec.r01 = bR[idx];
    sec.g01 = bG[idx];
    sec.b01 = bB[idx];
    sec.fallLocalX = flx;
    sec.fallLocalZ = flz;
    sec.fallWX = fallWX;
    sec.fallWZ = fallWZ;
    sec.notchWX = fallWX;
    sec.notchWZ = fallWZ;
    sec.pivOff = pivOff;
    sec.pivX = pivX;
    sec.pivY = pivY;
    sec.pivZ = pivZ;
    sec.r0.set(bs.cx - pivX, midY - pivY, bs.cz - pivZ);
    sec.hingeAxis.set(fallWZ, 0.0, -fallWX).normalize();
    sec.baseQuat.setFromAxisAngle(_worldUp, yawRad);
    sec.tiltAngle = 0.020; // Immediate crisp 1.1 deg give-way at fracture seam!
    sec.angularVel = 0.22;
    sec.vx = 0.0;
    sec.vy = 0.0;
    sec.vz = 0.0;
    sec.hingeQuat.setFromAxisAngle(sec.hingeAxis, sec.tiltAngle);

    _tmpA.copy(sec.r0).applyQuaternion(sec.hingeQuat);
    sec.pos.set(pivX + _tmpA.x, pivY + _tmpA.y, pivZ + _tmpA.z);
    sec.mesh.position.copy(sec.pos);
    sec.mesh.quaternion.multiplyQuaternions(sec.hingeQuat, sec.baseQuat);
    sec.mesh.visible = true;

    // Update standing lower stump `[baseY .. fractureY]` — STAYS 100% INTACT & UNMOVED!
    bs.cutActive = true;
    bs.cutY = clampedCutY;
    bs.cutJagAmp = clamp(0.48 + Math.min(bs.halfW, bs.halfD) * 0.022, 0.48, 0.82);
    bs.cutSeed = (bs.seed01 >= 0.0 ? bs.seed01 * 19.7 : 3.7) + bs.sectionCollapseCount * 4.3;
    bs.currentTopY = clampedCutY;
    bs.topY = clampedCutY;
    bs.heightM = Math.max(4.0, clampedCutY - bs.baseY);
    bCurrentTopY[idx] = clampedCutY;
    bs.baseIntact = true;
    bs.isBaseCollapse = false;
    bs.sectionCollapseCount++;
    bs.activeSectionCount++;
    bs.state = "section_toppling";
    // Keep lower base tilt strictly 0!
    bs.tiltAngle = 0.0;
    bs.angularVel = 0.0;
    bs.crushSinkY = 0.0;
    bs.fallLocalX = flx;
    bs.fallLocalZ = flz;
    bs.fallWX = fallWX;
    bs.fallWZ = fallWZ;

    // Reset lower-stump damage counters so Stage-2 base blasts can collapse the remaining lower base cleanly!
    bs.notchPosX = 0.0;
    bs.notchNegX = 0.0;
    bs.notchPosZ = 0.0;
    bs.notchNegZ = 0.0;
    bs.notchTotal = 0.0;
    bs.notchSumLX = 0.0;
    bs.notchSumLZ = 0.0;
    bs.notchSumY = 0.0;
    bs.notchWeightSum = 0.0;
    bs.bandHits.length = 0;
    bs.notchThreshold = clamp(72.0 + Math.min(bs.halfW, bs.halfD) * 0.78, 72.0, 100.0);
    bHp[idx] = 100.0;
    bStage[idx] = 1; // Standing lower stump remains hittable & solid (NOT stage 3!)

    // Remove craters & crumble emitters that sat above the sheared fracture plane
    for (let i = craters.length - 1; i >= 0; i--) {
      if (craters[i].bin === bs.bin && craters[i].origY > clampedCutY + 0.5) {
        craters.splice(i, 1);
      }
    }
    for (let i = crumbleEmitters.length - 1; i >= 0; i--) {
      if (crumbleEmitters[i].bin === bs.bin && crumbleEmitters[i].origY > clampedCutY + 0.5) {
        crumbleEmitters.splice(i, 1);
      }
    }

    // Replace any prior slice cleanly & build exact mesh-sliced architectural concrete slab (0.20m inset)
    let crossSection = null;
    try {
      crossSection = sliceBuildingCrossSection(bs, clampedCutY, resolveBuildingChunkMeshes());
    } catch (err) {
      console.warn("[WaistCut] slice skipped:", err);
      crossSection = null;
    }
    bs.crossSection = crossSection;
    syncCrossSections();
    syncBuildingUniforms();

    // Fracture-seam rip blast right at `fractureY`! (NEVER hides ground storefronts!)
    spawnLocalizedImpactVfx(
      pivX,
      clampedCutY,
      pivZ,
      fallWX,
      0.30,
      fallWZ,
      Math.max(5.5, Math.min(bs.halfW, bs.halfD) * 0.65),
      bR[idx],
      bG[idx],
      bB[idx],
      "explosion",
      bs.bin
    );
    playBlastAudio("collapse", bs.cx, clampedCutY, bs.cz, 0.92, false);
    triggerShake(0.68, bs.cx, clampedCutY, bs.cz);

    emitEvent({
      type: "section_toppling",
      bin: bs.bin,
      idx,
      state: "section_toppling",
      fractureY: clampedCutY,
      isBaseCollapse: false,
      baseIntact: true,
      currentTopY: bs.currentTopY,
      fallDir: { x: fallWX, z: fallWZ },
      fallLocalDir: { x: flx, z: flz },
      cx: bs.cx,
      cz: bs.cz,
      halfW: bs.halfW,
      halfD: bs.halfD,
      cosRot: bs.cosRot,
      sinRot: bs.sinRot,
      building: buildStateSnapshot(idx),
    });

    notifyBuildingToppledOnce(bs.bin, bs.cx, bs.cz, secH, bs.sectionCollapseCount);

    if (instant) {
      sec.pos.set(pivX + fallWX * Math.min(secH * 0.55, 18.0), safeSampleTerrain(pivX, pivZ, bs.baseY) + 1.0, pivZ + fallWZ * Math.min(secH * 0.55, 18.0));
      shatterFallingSection(sec, true);
    }
    return true;
  }

  /** Case A — Transition the remaining building base `[baseY .. currentTopY]` into ground-hinge 3D toppling! */
  function startToppling(bs, dirLX, dirLZ) {
    if (bs.state === "toppling" || bs.state === "collapsed") return;
    if (bs.isHero) return;

    ensureCollapseSlot(bs);

    const len = Math.hypot(dirLX, dirLZ);
    const flx = len > 1e-4 ? dirLX / len : -1.0;
    const flz = len > 1e-4 ? dirLZ / len : 0.0;

    let fallWX = flx * bs.cosRot - flz * bs.sinRot;
    let fallWZ = flx * bs.sinRot + flz * bs.cosRot;
    const wLen = Math.hypot(fallWX, fallWZ);
    if (wLen > 1e-4) {
      fallWX /= wLen;
      fallWZ /= wLen;
    } else {
      fallWX = -1.0;
      fallWZ = 0.0;
    }

    const ex = Math.abs(flx) > 1e-4 ? bs.halfW / Math.abs(flx) : 1e9;
    const ez = Math.abs(flz) > 1e-4 ? bs.halfD / Math.abs(flz) : 1e9;
    const pivOff = Math.min(ex, ez) * 0.72;

    bs.fallLocalX = flx;
    bs.fallLocalZ = flz;
    bs.fallWX = fallWX;
    bs.fallWZ = fallWZ;
    bs.pivOff = pivOff;
    bs.pivotWX = bs.cx + fallWX * pivOff;
    bs.pivotWY = bs.baseY;
    bs.pivotWZ = bs.cz + fallWZ * pivOff;
    bs.hingeAxis.set(fallWZ, 0.0, -fallWX).normalize();

    bs.state = "toppling";
    bs.isBaseCollapse = true;
    bs.baseIntact = false;
    bs.tiltAngle = 0.018;
    bs.angularVel = 0.16;
    bs.crushSinkY = 0.0;
    bs.toppleAge = 0.0;
    bs.toppleEmitAccum = 0.0;
    bs.hingeQuat.setFromAxisAngle(bs.hingeAxis, bs.tiltAngle);
    bs.invHingeQuat.copy(bs.hingeQuat).invert();

    bStage[bs.idx] = 2;
    bHp[bs.idx] = Math.min(bHp[bs.idx], 20.0);

    // Hide ground storefronts ONLY on Case A base collapse!
    hideStreetPropsIfBound(bs.bin, bs.cx, bs.cz, bs.halfW, bs.halfD, bs.cosRot, bs.sinRot);

    syncTopplingAttachments(bs);
    syncBuildingUniforms();

    spawnLocalizedImpactVfx(
      bs.pivotWX,
      bs.pivotWY + 2.2,
      bs.pivotWZ,
      fallWX,
      0.35,
      fallWZ,
      Math.max(5.5, Math.min(bs.halfW, bs.halfD) * 0.6),
      bR[bs.idx],
      bG[bs.idx],
      bB[bs.idx],
      "explosion",
      bs.bin
    );
    playBlastAudio("collapse", bs.cx, bs.baseY + 8.0, bs.cz, 0.95, false);
    triggerShake(0.75, bs.cx, bs.baseY + 6.0, bs.cz);

    emitEvent({
      type: "toppling",
      bin: bs.bin,
      idx: bs.idx,
      state: "toppling",
      fractureY: bs.baseY,
      isBaseCollapse: true,
      baseIntact: false,
      currentTopY: bs.currentTopY,
      fallDir: { x: fallWX, z: fallWZ },
      fallLocalDir: { x: flx, z: flz },
      cx: bs.cx,
      cz: bs.cz,
      halfW: bs.halfW,
      halfD: bs.halfD,
      cosRot: bs.cosRot,
      sinRot: bs.sinRot,
      building: buildStateSnapshot(bs.idx),
    });

    notifyBuildingToppledOnce(
      bs.bin,
      bs.cx,
      bs.cz,
      Math.max(4.0, bs.currentTopY - bs.baseY),
      bs.sectionCollapseCount > 0 ? 2 : 1
    );
  }

  /**
   * Street-Impact Shatter when a base-toppling building slams past >= 62°!
   * Hides the finished collapsed static mesh (`uCollapseProg.x = 1.0`), removes any stump cap,
   * and lays a low-profile drivable street rubble field (`<= 0.68m`) + towering dust shockwave!
   */
  function shatterToppledBuilding(bs, instant = false) {
    if (bs.state === "collapsed") return 0;

    ensureCollapseSlot(bs);
    const remSpanH = Math.max(8.0, bs.currentTopY - bs.baseY);
    bs.state = "collapsed";
    bs.isBaseCollapse = true;
    bs.baseIntact = false;
    bs.cutActive = false;
    bs.crossSection = null;
    bs.currentTopY = bs.baseY;
    bs.topY = bs.baseY;
    bs.heightM = 0.0;
    bCurrentTopY[bs.idx] = bs.baseY;
    bStage[bs.idx] = 3;
    bHp[bs.idx] = 0.0;

    hideStreetPropsIfBound(bs.bin, bs.cx, bs.cz, bs.halfW, bs.halfD, bs.cosRot, bs.sinRot);

    for (let i = craters.length - 1; i >= 0; i--) {
      if (craters[i].bin === bs.bin) craters.splice(i, 1);
    }
    for (let i = crumbleEmitters.length - 1; i >= 0; i--) {
      if (crumbleEmitters[i].bin === bs.bin) crumbleEmitters.splice(i, 1);
    }

    syncCrossSections();
    ensureRubbleField(bs);

    const reachM = Math.min(remSpanH * 0.46, 32.0);
    const impX = bs.pivotWX + bs.fallWX * reachM * Math.sin(Math.max(bs.tiltAngle, 0.85));
    const impZ = bs.pivotWZ + bs.fallWZ * reachM * Math.sin(Math.max(bs.tiltAngle, 0.85));
    const impY = safeSampleTerrain(impX, impZ, bs.baseY) + 1.8;

    // Re-nest any earlier settled chunks belonging to this building cleanly at/below low-profile rubble cap!
    for (let i = 0; i < activeChunks; i++) {
      if (!chSettled[i] || chBin[i] !== bs.bin) continue;
      const gTerr = safeSampleTerrain(chX[i], chZ[i], chGroundY[i]);
      chGroundY[i] = gTerr;
      const rsPre = sampleRubbleHeight(chX[i], chZ[i]);
      const surfY = rsPre.onRubble ? rsPre.y : gTerr + 0.14;
      const rotHalfV =
        0.5 *
        (chSy[i] * Math.abs(Math.cos(chRx[i]) * Math.cos(chRz[i])) +
          chSx[i] * Math.abs(Math.sin(chRz[i])) +
          chSz[i] * Math.abs(Math.sin(chRx[i])));
      chY[i] = Math.max(
        gTerr - rotHalfV * 0.12,
        Math.min(surfY + 0.08 - rotHalfV, gTerr + MAX_SETTLED_CHUNK_TOP_M - rotHalfV)
      );
      _pos.set(chX[i], chY[i], chZ[i]);
      _euler.set(chRx[i], chRy[i], chRz[i]);
      _quat.setFromEuler(_euler);
      _scale.set(chSx[i], chSy[i], chSz[i]);
      _mat4.compose(_pos, _quat, _scale);
      chunkMesh.setMatrixAt(i, _mat4);
      chunkMatrixDirty = true;
    }

    const r01 = bR[bs.idx];
    const g01 = bG[bs.idx];
    const b01 = bB[bs.idx];
    const shatterChunks = instant ? 240 : clamp(Math.round(230 + remSpanH * 2.2), 240, 360);

    for (let i = 0; i < shatterChunks; i++) {
      const along = rng();
      const spreadX = (rng() - 0.5) * bs.halfW * 2.2;
      const spreadZ = (rng() - 0.5) * bs.halfD * 2.2;
      const baseWX = bs.cx + spreadX * bs.cosRot - spreadZ * bs.sinRot + bs.fallWX * along * reachM * 0.72;
      const baseWZ = bs.cz + spreadX * bs.sinRot + spreadZ * bs.cosRot + bs.fallWZ * along * reachM * 0.72;
      const gY = safeSampleTerrain(baseWX, baseWZ, bs.baseY);

      const csx = 0.22 + rng() * 0.46;
      const csy = 0.15 + rng() * 0.34;
      const csz = 0.22 + rng() * 0.46;
      const isDark = rng() < 0.24;
      const shade = isDark ? 0.28 + rng() * 0.22 : 0.72 + rng() * 0.34;

      if (instant) {
        const rs = sampleRubbleHeight(baseWX, baseWZ);
        const surfY = rs.onRubble ? rs.y : gY + 0.14;
        const rotHalfV = csy * 0.52;
        const hPile = Math.max(
          gY - rotHalfV * 0.10,
          Math.min(surfY + 0.08 - rotHalfV, gY + MAX_SETTLED_CHUNK_TOP_M - rotHalfV)
        );
        spawnCrumbleChunk(bs.bin, baseWX, hPile, baseWZ, 0, 0, 0, csx, csy, csz, r01 * shade, g01 * shade, b01 * shade, true);
        depositSettledChunkToRubble(bs.bin, baseWX, baseWZ, csy);
      } else {
        const ang = rng() * 6.283185;
        const outSpd = 5.0 + rng() * 14.0;
        const startY = gY + 1.2 + rng() * Math.min(14.0, remSpanH * 0.32);
        spawnCrumbleChunk(
          bs.bin,
          baseWX,
          startY,
          baseWZ,
          Math.cos(ang) * outSpd + bs.fallWX * (3.5 + rng() * 6.5),
          2.5 + rng() * 11.0,
          Math.sin(ang) * outSpd + bs.fallWZ * (3.5 + rng() * 6.5),
          csx,
          csy,
          csz,
          r01 * shade,
          g01 * shade,
          b01 * shade,
          false
        );
      }
    }
    // Mix 5 fallen rooftop architectural props (cedar water-tower staves & bent HVAC boxes) into the mound
    for (let rp = 0; rp < 5; rp++) {
      const px = bs.cx + (rng() - 0.5) * bs.halfW * 1.1 + bs.fallWX * (2.0 + rng() * 6.0);
      const pz = bs.cz + (rng() - 0.5) * bs.halfD * 1.1 + bs.fallWZ * (2.0 + rng() * 6.0);
      const gYp = safeSampleTerrain(px, pz, bs.baseY);
      const isHvac = rp >= 3;
      const sx = isHvac ? 1.4 + rng() * 0.8 : 0.45 + rng() * 0.25;
      const sy = isHvac ? 0.75 + rng() * 0.45 : 0.42 + rng() * 0.28;
      const sz = isHvac ? 1.1 + rng() * 0.6 : 1.85 + rng() * 0.9;
      spawnCrumbleChunk(bs.bin, px, gYp + 0.9 + rng() * 0.75, pz, 0, 0, 0, sx, sy, sz, 0.48, isHvac ? 0.52 : 0.33, isHvac ? 0.55 : 0.24, true);
    }
    flushChunkMeshUpdates();

    if (!instant) {
      const { glassCount } = spawnLocalizedImpactVfx(impX, impY, impZ, bs.fallWX, 0.85, bs.fallWZ, 12.0, r01, g01, b01, "collapse_impact", bs.bin);

      for (let k = 0; k < 28; k++) {
        const ang = (k / 28) * 6.283185 + rng() * 0.25;
        const outSpd = 11.0 + rng() * 18.0;
        const dustR = lerp(0.76, r01, 0.34) * (0.78 + rng() * 0.24);
        const dustG = lerp(0.74, g01, 0.34) * (0.78 + rng() * 0.24);
        const dustB = lerp(0.70, b01, 0.34) * (0.78 + rng() * 0.24);
        spawnSmokePuff(
          impX + Math.cos(ang) * (4.0 + rng() * 8.0),
          impY + rng() * 4.5,
          impZ + Math.sin(ang) * (4.0 + rng() * 8.0),
          Math.cos(ang) * outSpd + bs.fallWX * 6.0,
          2.0 + rng() * 7.2,
          Math.sin(ang) * outSpd + bs.fallWZ * 6.0,
          6.0 + rng() * 5.0,
          30.0 + rng() * 26.0,
          0.74 + rng() * 0.16,
          dustR,
          dustG,
          dustB,
          6.6 + rng() * 4.0,
          k < 8 ? 0.45 : 0.0
        );
      }

      if (glassCount > 0) {
        emitEvent({
          type: "glass_shattered",
          bin: bs.bin,
          hitPos: { x: impX, y: impY, z: impZ },
          shardCount: glassCount,
          stage: 3,
        });
      }

      playBlastAudio("collapse", impX, impY, impZ, 1.0, true);
      playBlastAudio("rubble", impX, impY, impZ, 1.0, false);
      triggerShake(0.96, impX, impY, impZ);
    }

    syncBuildingUniforms();

    emitEvent({
      type: "collapsed",
      bin: bs.bin,
      stage: 3,
      hp: 0,
      state: "collapsed",
      fractureY: bs.baseY,
      isBaseCollapse: true,
      baseIntact: false,
      currentTopY: bs.baseY,
      shatterChunks,
      fallDir: { x: bs.fallWX, z: bs.fallWZ },
      cx: bs.cx,
      cz: bs.cz,
      halfW: bs.halfW,
      halfD: bs.halfD,
      cosRot: bs.cosRot,
      sinRot: bs.sinRot,
      worldPos: { x: impX, y: impY, z: impZ },
      building: buildStateSnapshot(bs.idx),
    });

    return shatterChunks;
  }

  // --------------------------------------------------------------------------
  // G. PUBLIC DAMAGE, BREACH-HOLE, COLLAPSE, RUBBLE & RESTORE API
  // --------------------------------------------------------------------------

  function buildStateSnapshot(idx) {
    if (idx < 0 || idx >= bldgCount) return null;
    const bin = bBin[idx];
    const bs = buildingStateByBin.get(bin) || null;

    let notchWX = 0;
    let notchWZ = 0;
    if (bs && bs.notchWeightSum > 1e-4) {
      const nlx = bs.notchSumLX / bs.notchWeightSum;
      const nlz = bs.notchSumLZ / bs.notchWeightSum;
      const nLen = Math.hypot(nlx, nlz);
      if (nLen > 1e-4) {
        const ux = nlx / nLen;
        const uz = nlz / nLen;
        notchWX = ux * bs.cosRot - uz * bs.sinRot;
        notchWZ = ux * bs.sinRot + uz * bs.cosRot;
      }
    }

    const thresh = bs ? bs.notchThreshold : 100.0;
    let activeSecSnap = null;
    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      const fs = fallingSections[s];
      if (fs.active && fs.bin === bin) {
        activeSecSnap = {
          phase: fs.phase,
          tiltAngleDeg: (fs.tiltAngle * 180.0) / Math.PI,
          fractureY: fs.fractureY,
          pos: { x: fs.pos.x, y: fs.pos.y, z: fs.pos.z },
          vel: { x: fs.vx, y: fs.vy, z: fs.vz },
          fallDir: { x: fs.fallWX, z: fs.fallWZ },
          notchDir: { x: fs.notchWX, z: fs.notchWZ },
          secH: fs.secH,
        };
        break;
      }
    }

    const liveTopY = bCurrentTopY[idx];
    const origTopY = bTopY[idx];
    return {
      bin,
      name: bNames.get(idx) || `Manhattan Building #${bin}`,
      isHero: Boolean(bFlags[idx] & FLAG_HERO),
      state: bs ? bs.state : bStage[idx] === 3 ? "collapsed" : bStage[idx] > 0 ? "damaged" : "intact",
      voxelized: false,
      breachCount: 0,
      baseIntact: bs ? bs.baseIntact : bStage[idx] !== 3,
      isBaseCollapse: bs ? bs.isBaseCollapse : bStage[idx] === 3,
      cutActive: bs ? bs.cutActive : false,
      fractureY: bs && bs.cutActive ? bs.cutY : bBaseY[idx],
      sectionCollapseCount: bs ? bs.sectionCollapseCount : 0,
      activeFallingSection: activeSecSnap,
      supportRatio: bs ? clamp01(1.0 - bs.notchTotal / Math.max(1.0, thresh * 1.45)) : 1.0,
      supportSides: bs
        ? {
            posX: clamp01(1.0 - bs.notchPosX / thresh),
            negX: clamp01(1.0 - bs.notchNegX / thresh),
            posZ: clamp01(1.0 - bs.notchPosZ / thresh),
            negZ: clamp01(1.0 - bs.notchNegZ / thresh),
          }
        : { posX: 1, negX: 1, posZ: 1, negZ: 1 },
      tiltAngleDeg: bs ? (bs.tiltAngle * 180.0) / Math.PI : 0.0,
      fallDir: bs ? { x: bs.fallWX, z: bs.fallWZ } : { x: 0, z: 0 },
      fallLocalDir: bs ? { x: bs.fallLocalX, z: bs.fallLocalZ } : { x: 0, z: 0 },
      notchDir: { x: notchWX, z: notchWZ },
      cx: bCx[idx],
      cz: bCz[idx],
      halfW: bHalfW[idx],
      halfD: bHalfD[idx],
      cosRot: bCos[idx],
      sinRot: bSin[idx],
      baseY: bBaseY[idx],
      topY: liveTopY,
      currentTopY: liveTopY,
      origTopY,
      heightM: Math.max(0.0, liveTopY - bBaseY[idx]),
      origHeightM: Math.max(0.0, origTopY - bBaseY[idx]),
      styleId: bStyle[idx],
      chunkId: bChunk[idx],
      seed01: bSeed01[idx],
      hp: bHp[idx],
      stage: bStage[idx],
      collapseProgress: bs
        ? bs.state === "collapsed"
          ? 1.0
          : bs.state === "toppling"
          ? clamp01(bs.tiltAngle / TOPPLE_SHATTER_RAD)
          : 0.0
        : 0.0,
      craterCount: bHitCount[idx],
    };
  }

  /**
   * Register or deepen a clean shell-blast crater in `uDamageSpheres[8]` (ZERO sky-hole discard!).
   */
  function addOrDeepenCrater(idx, bs, hx, hy, hz, craterRad, intensity, emberGlow) {
    const bin = bBin[idx];
    inverseTransformPointByTopple(bs, hx, hy, hz, _tmpB);
    const ox = _tmpB.x;
    const oy = _tmpB.y;
    const oz = _tmpB.z;

    let merged = null;
    const mergeDist = Math.max(1.25, craterRad * 0.62);
    for (let i = craters.length - 1; i >= 0; i--) {
      const c = craters[i];
      if (c.bin !== bin) continue;
      const d = Math.hypot(c.origX - ox, c.origY - oy, c.origZ - oz);
      if (d <= Math.max(mergeDist, c.radius * 0.65)) {
        merged = c;
        break;
      }
    }

    if (merged) {
      merged.radius = clamp(Math.max(merged.radius, craterRad) + craterRad * 0.14, 0.55, 7.6);
      merged.intensity = clamp(merged.intensity + (intensity < 0.45 ? intensity * 0.58 : 0.20), 0.18, 1.45);
      merged.emberGlow = Math.max(merged.emberGlow, clamp(emberGlow, 0.0, 2.0));
      transformPointByTopple(bs, merged.origX, merged.origY, merged.origZ, _pos);
      merged.x = _pos.x;
      merged.y = _pos.y;
      merged.z = _pos.z;
      return { crater: merged, isNew: false };
    }

    if (craters.length >= MAX_DAMAGE_SPHERES) craters.shift();
    const clampedInt = clamp(intensity, 0.16, 1.45);

    const crater = {
      bin,
      chunkId: bChunk[idx],
      origX: ox,
      origY: oy,
      origZ: oz,
      x: hx,
      y: hy,
      z: hz,
      radius: craterRad,
      intensity: clampedInt,
      seed: rng() * 255.0,
      emberGlow: clamp(emberGlow, 0.0, 2.0),
    };
    craters.push(crater);
    return { crater, isNew: true };
  }

  /** Compute dominant vertical fracture band `fractureY` & horizontal notch vector `(dirLX, dirLZ)` */
  function computeFractureBandAndDir(bs) {
    const hits = bs.bandHits;
    let bestBandW = -1.0;
    let bestSumY = 0.0;
    let bestSumLX = 0.0;
    let bestSumLZ = 0.0;

    if (hits && hits.length > 0) {
      for (let i = 0; i < hits.length; i++) {
        const refY = hits[i].y;
        let wAcc = 0.0;
        let yAcc = 0.0;
        let lxAcc = 0.0;
        let lzAcc = 0.0;
        for (let j = 0; j < hits.length; j++) {
          const h = hits[j];
          if (Math.abs(h.y - refY) <= 7.5) {
            wAcc += h.w;
            yAcc += h.y * h.w;
            lxAcc += h.lx * h.w;
            lzAcc += h.lz * h.w;
          }
        }
        if (wAcc > bestBandW) {
          bestBandW = wAcc;
          bestSumY = yAcc;
          bestSumLX = lxAcc;
          bestSumLZ = lzAcc;
        }
      }
    }

    let rawFractureY = bs.baseY;
    let dirLX = 0.0;
    let dirLZ = 0.0;

    if (bestBandW > 1e-3 && bestBandW >= bs.notchWeightSum * 0.45) {
      rawFractureY = bestSumY / bestBandW;
      dirLX = bestSumLX / bestBandW;
      dirLZ = bestSumLZ / bestBandW;
    } else if (bs.notchWeightSum > 1e-3) {
      rawFractureY = bs.notchSumY / bs.notchWeightSum;
      dirLX = bs.notchSumLX / bs.notchWeightSum;
      dirLZ = bs.notchSumLZ / bs.notchWeightSum;
    }

    const dLen = Math.hypot(dirLX, dirLZ);
    if (dLen > 0.2) {
      dirLX /= dLen;
      dirLZ /= dLen;
    } else {
      const iLen = Math.hypot(bs.lastImpactLocalX, bs.lastImpactLocalZ);
      if (iLen > 0.2) {
        dirLX = bs.lastImpactLocalX / iLen;
        dirLZ = bs.lastImpactLocalZ / iLen;
      } else {
        dirLX = -1.0;
        dirLZ = 0.0;
      }
    }

    const maxCutY = Math.max(bs.baseY, bs.currentTopY - SECTION_MIN_UPPER_H);
    const fractureY = clamp(rawFractureY, bs.baseY, maxCutY);
    return { fractureY, dirLX, dirLZ };
  }

  /**
   * Apply weapon bullet, shotgun, RPG-7, C4, demolition blast, or vehicle crash damage at `worldPos`!
   * Keeps the original photorealistic textured building 100% intact everywhere outside the localized
   * jagged `discard` breach hole, erupts with intense localized particle/chunk crumbling, and triggers
   * real 3D rigid-body directional toppling when 2-3 heavy blasts notch one side of the lower facade!
   */
  function damageAtPoint(worldPos, opts = {}) {
    if (!parseVec3(worldPos, _hitVec)) {
      return { hit: false, bin: 0, stage: 0, hp: 100, state: "intact", collapsed: false, toppling: false, voxelized: false, carvedCount: 0, breached: false };
    }
    const hx = _hitVec.x;
    const hy = _hitVec.y;
    const hz = _hitVec.z;
    const type = String(opts.type || "explosion").toLowerCase();

    const isPistol = type === "pistol" || type === "bullet";
    const isRifle = type === "rifle";
    const isShotgun = type === "shotgun";
    const isRam = type === "vehicle_ram";
    const isC4 = type === "c4";
    const isRpg = type === "rpg" || type === "rocket";
    const isSmall = isPistol || isRifle;
    const isMega = isRpg || isC4 || type === "explosion" || (Number.isFinite(opts.radius) && opts.radius >= 5.2);

    const defaultRadius = isPistol ? 0.65 : isRifle ? 0.85 : isShotgun ? 1.55 : isRam ? 3.6 : isC4 ? 7.6 : isRpg ? 6.8 : 7.0;
    const radius = clamp(Number.isFinite(opts.radius) ? opts.radius : defaultRadius, 0.45, 22.0);
    const force = clamp(Number.isFinite(opts.force) ? opts.force : isMega ? 95.0 : isShotgun ? 28.0 : 12.0, 1.0, 220.0);

    // Outward blast normal (prefer caller hitNormal, else point outward from building center)
    let hasCallerNormal = false;
    let nx = 0.0;
    let ny = 0.25;
    let nz = 1.0;
    if (opts.hitNormal && parseVec3(opts.hitNormal, _normalVec) && _normalVec.lengthSq() > 1e-4) {
      _normalVec.normalize();
      nx = _normalVec.x;
      ny = _normalVec.y;
      nz = _normalVec.z;
      hasCallerNormal = true;
    }

    let idx = -1;
    if (opts.bin != null && binToIdx.has(Math.round(opts.bin))) {
      idx = binToIdx.get(Math.round(opts.bin));
    } else if (hasCallerNormal) {
      // Nudge 0.25m inward along -hitNormal so raycast hits right on a party wall resolve to the exact struck building!
      idx = findBuildingAt(hx - nx * 0.25, hy, hz - nz * 0.25, Math.max(18.0, radius * 2.0));
      if (idx < 0) idx = findBuildingAt(hx, hy, hz, Math.max(18.0, radius * 2.0));
    } else {
      idx = findBuildingAt(hx, hy, hz, Math.max(18.0, radius * 2.0));
    }

    if (!hasCallerNormal && idx >= 0) {
      const dx = hx - bCx[idx];
      const dz = hz - bCz[idx];
      const dLen = Math.hypot(dx, dz);
      if (dLen > 0.25) {
        nx = dx / dLen;
        nz = dz / dLen;
      }
    }

    // Missed building footprint: street explosion + flying concrete rubble chunks & dust!
    if (idx < 0) {
      spawnLocalizedImpactVfx(hx, hy, hz, nx, Math.max(0.5, ny), nz, radius, 0.54, 0.52, 0.50, type, 0);
      playBlastAudio(isRam ? "vehicle_ram" : "blast", hx, hy, hz, isMega ? 0.95 : 0.65, isMega);
      triggerShake(isMega ? 0.66 : 0.20, hx, hy, hz);
      return { hit: false, bin: 0, stage: 0, hp: 100, state: "intact", collapsed: false, toppling: false, voxelized: false, carvedCount: 0, breached: false };
    }

    const bin = bBin[idx];
    const isHero = Boolean(bFlags[idx] & FLAG_HERO);
    const r01 = bR[idx];
    const g01 = bG[idx];
    const b01 = bB[idx];
    bHitCount[idx] = Math.min(65535, bHitCount[idx] + 1);

    // HERO LANDMARKS: lush localized shell-impact chunk/particle/dust burst WITHOUT modifying HeroZone_*!
    if (isHero) {
      const { chunkCount, glassCount } = spawnLocalizedImpactVfx(hx, hy, hz, nx, ny, nz, radius, r01, g01, b01, type, bin);
      registerCrumbleEmitter(bin, hx, hy, hz, nx, ny, nz, clamp(radius * 0.45, 0.5, 3.0), r01, g01, b01, 2.4, isMega ? 48.0 : 18.0);
      bHp[idx] = Math.max(15.0, bHp[idx] - (isMega ? 16.0 : isShotgun ? 4.0 : 1.5));
      bStage[idx] = bHp[idx] < 55.0 ? 2 : 1;

      if (glassCount > 0) {
        emitEvent({ type: "glass_shattered", bin, hitPos: { x: hx, y: hy, z: hz }, shardCount: glassCount, stage: bStage[idx] });
      }
      emitEvent({
        type: "damaged",
        bin,
        stage: bStage[idx],
        hp: bHp[idx],
        state: "damaged",
        isHero: true,
        baseIntact: true,
        isBaseCollapse: false,
        currentTopY: bCurrentTopY[idx],
        damageType: type,
        worldPos: { x: hx, y: hy, z: hz },
        building: buildStateSnapshot(idx),
      });
      playBlastAudio(isMega ? "blast" : "rubble", hx, hy, hz, isMega ? 1.0 : 0.65, isMega);
      if (glassCount > 8) playBlastAudio("glass", hx, hy, hz, 0.72, false);
      triggerShake(isMega ? 0.70 : 0.22, hx, hy, hz);
      return {
        hit: true,
        bin,
        stage: bStage[idx],
        hp: bHp[idx],
        state: "damaged",
        collapsed: false,
        toppling: false,
        sectionToppling: false,
        isBaseCollapse: false,
        baseIntact: true,
        currentTopY: bCurrentTopY[idx],
        voxelized: false,
        breached: false,
        carvedCount: chunkCount,
        isHero: true,
        name: bNames.get(idx) || `Hero #${bin}`,
      };
    }

    // Standard Manhattan chunk building — NEVER voxel-swapped, ZERO stuffed interior boxes!
    const bs = getOrCreateBuildingState(idx);

    // Already base-collapsed -> splash secondary rubble & explosion burst on the low-profile mound!
    if (bs.state === "collapsed") {
      const { chunkCount, glassCount } = spawnLocalizedImpactVfx(hx, hy, hz, nx, Math.max(0.5, ny), nz, radius * 0.85, r01, g01, b01, type, bin);
      if (glassCount > 0) emitEvent({ type: "glass_shattered", bin, hitPos: { x: hx, y: hy, z: hz }, shardCount: glassCount, stage: 3 });
      playBlastAudio("rubble", hx, hy, hz, 0.88, isMega);
      triggerShake(isMega ? 0.48 : 0.16, hx, hy, hz);
      return {
        hit: true,
        bin,
        stage: 3,
        hp: 0,
        state: "collapsed",
        collapsed: true,
        alreadyCollapsed: true,
        toppling: false,
        sectionToppling: false,
        isBaseCollapse: true,
        baseIntact: false,
        currentTopY: bs.baseY,
        voxelized: false,
        breached: false,
        carvedCount: chunkCount,
        isHero: false,
        name: bNames.get(idx) || `Manhattan Building #${bin}`,
      };
    }

    // Compute clean shell-blast crater radius & intensity on the original 8-layer PBR facade
    const craterRad = isPistol
      ? clamp(radius * 0.95, 0.55, 0.95)
      : isRifle
      ? clamp(radius * 0.95, 0.70, 1.15)
      : isShotgun
      ? clamp(radius * 1.15, 1.55, 2.25)
      : isRam
      ? clamp(radius * 0.62, 1.85, 2.55)
      : isC4
      ? clamp(radius * 0.76, 4.4, 7.6)
      : clamp(radius * 0.72, 3.8, 7.0);

    const dmgIntensity = isPistol
      ? 0.24
      : isRifle
      ? 0.34
      : isShotgun
      ? 0.72
      : isRam
      ? 0.78
      : isC4
      ? 1.24
      : isRpg
      ? 1.08
      : isMega
      ? 1.10
      : 0.45;

    // Fast ~1.8s subtle inner hot-ash ember ONLY on explosive RPG/C4 blasts (`0.0` on ram/shotgun/rifle/pistol!)
    const emberInit = isC4 || isRpg || type === "explosion" ? 1.0 : 0.0;

    const { crater } = addOrDeepenCrater(idx, bs, hx, hy, hz, craterRad, dmgIntensity, emberInit);

    // Register ~2.5s continuous post-hit edge particle crumble cascade (pouring masonry dust & splinters!)
    registerCrumbleEmitter(
      bin,
      crater.origX,
      crater.origY,
      crater.origZ,
      nx,
      ny,
      nz,
      Math.max(0.45, crater.radius * 0.48),
      r01,
      g01,
      b01,
      isMega ? 2.8 : isShotgun || isRam ? 2.4 : 1.6,
      isMega ? 58.0 : isShotgun || isRam ? 34.0 : 16.0
    );

    // Burst crisp facade-tinted stone chunks, dense pixel/masonry splinters, glass, fireballs & dust plumes!
    const { chunkCount, glassCount } = spawnLocalizedImpactVfx(hx, hy, hz, nx, ny, nz, craterRad, r01, g01, b01, type, bin);

    // Update structural HP & elevation-aware notch accumulation across ALL standing floors `[baseY .. currentTopY]`!
    const hpLoss = isC4 ? 34.0 : isRpg ? 28.0 : isMega ? 30.0 : isRam ? 14.0 : isShotgun ? 10.0 : isRifle ? 2.4 : 1.5;
    bHp[idx] = Math.max(1.0, bHp[idx] - hpLoss);
    if (bStage[idx] === 0) bStage[idx] = 1;

    const ldx = crater.origX - bs.cx;
    const ldz = crater.origZ - bs.cz;
    const blx = ldx * bs.cosRot + ldz * bs.sinRot;
    const blz = -ldx * bs.sinRot + ldz * bs.cosRot;
    bs.lastImpactLocalX = blx;
    bs.lastImpactLocalZ = blz;

    const forceScale = clamp(force / 90.0, 0.75, 1.35);
    const notchPower = isC4
      ? 52.0 * forceScale
      : isRpg
      ? 45.0 * forceScale
      : isMega
      ? 46.0 * forceScale
      : isRam
      ? 18.0
      : isShotgun
      ? 14.0
      : isRifle
      ? 3.0
      : 1.8;

    let startedToppling = false;
    let startedSectionTopple = false;
    let startedBaseTopple = false;

    if (bs.state !== "toppling") {
      const clampedHitY = clamp(crater.origY, bs.baseY, bs.currentTopY);
      const bLen = Math.hypot(blx, blz);
      const ax = bLen > 0.2 ? blx / bLen : 1.0;
      const az = bLen > 0.2 ? blz / bLen : 0.0;
      if (blx >= 0) bs.notchPosX += notchPower * (0.45 + 0.55 * Math.abs(ax));
      else bs.notchNegX += notchPower * (0.45 + 0.55 * Math.abs(ax));
      if (blz >= 0) bs.notchPosZ += notchPower * (0.45 + 0.55 * Math.abs(az));
      else bs.notchNegZ += notchPower * (0.45 + 0.55 * Math.abs(az));
      bs.notchTotal += notchPower;
      bs.notchSumLX += blx * notchPower;
      bs.notchSumLZ += blz * notchPower;
      bs.notchSumY += clampedHitY * notchPower;
      bs.notchWeightSum += notchPower;
      if (bs.bandHits.length >= 24) bs.bandHits.shift();
      bs.bandHits.push({ y: clampedHitY, lx: blx, lz: blz, w: notchPower });

      const sideMax = Math.max(bs.notchPosX, bs.notchNegX, bs.notchPosZ, bs.notchNegZ);
      const shouldCollapse =
        sideMax >= bs.notchThreshold ||
        bs.notchTotal >= bs.notchThreshold * 1.35 ||
        bHp[idx] <= 1.0;

      if (shouldCollapse) {
        const { fractureY, dirLX, dirLZ } = computeFractureBandAndDir(bs);
        const remH = bs.currentTopY - bs.baseY;
        const baseCutoffY = bs.baseY + Math.max(5.5, remH * 0.25);
        const canSectionSplit =
          remH >= SECTION_MIN_TOTAL_H &&
          fractureY > baseCutoffY &&
          bs.currentTopY - fractureY >= SECTION_MIN_UPPER_H;

        if (canSectionSplit) {
          // Case B: Mid-Floor / Upper-Floor Sectional 3D Topple (standing base stays 100% intact!)
          startedSectionTopple = startSectionalTopple(bs, fractureY, dirLX, dirLZ, false);
          startedToppling = startedSectionTopple;
        }
        if (!startedSectionTopple) {
          // Case A: Ground Base Collapse
          startToppling(bs, dirLX, dirLZ);
          startedBaseTopple = true;
          startedToppling = true;
        }
      }
    } else {
      bs.angularVel += isMega ? 0.24 : 0.04;
    }

    syncBuildingUniforms();

    if (glassCount > 0) {
      emitEvent({ type: "glass_shattered", bin, hitPos: { x: hx, y: hy, z: hz }, shardCount: glassCount, stage: bStage[idx] });
    }

    if (!startedToppling) {
      if (isMega) {
        playBlastAudio("blast", hx, hy, hz, 1.0, true);
        playBlastAudio("rubble", hx, hy, hz, 0.85, false);
        if (glassCount > 10) playBlastAudio("glass", hx, hy, hz, 0.78, false);
        triggerShake(0.76, hx, hy, hz);
      } else if (isRam) {
        playBlastAudio("vehicle_ram", hx, hy, hz, clamp01(0.55 + force / 65.0), false);
        triggerShake(0.42, hx, hy, hz);
      } else if (isShotgun) {
        playBlastAudio("rubble", hx, hy, hz, 0.72, false);
        playBlastAudio("glass", hx, hy, hz, 0.55, false);
        triggerShake(0.26, hx, hy, hz);
      } else {
        if (chunkCount >= 4) playBlastAudio("rubble", hx, hy, hz, 0.40, false);
        triggerShake(0.09, hx, hy, hz);
      }
    }

    const snap = buildStateSnapshot(idx);
    emitEvent({
      type: "voxel_carved",
      bin,
      carvedCount: chunkCount,
      breached: false,
      state: bs.state,
      isBaseCollapse: bs.isBaseCollapse,
      baseIntact: bs.baseIntact,
      currentTopY: bs.currentTopY,
      fractureY: bs.cutActive ? bs.cutY : bs.baseY,
      damageType: type,
      worldPos: { x: hx, y: hy, z: hz },
      building: snap,
    });
    emitEvent({
      type: "damaged",
      bin,
      stage: bStage[idx],
      hp: bHp[idx],
      state: bs.state,
      breached: false,
      isBaseCollapse: bs.isBaseCollapse,
      baseIntact: bs.baseIntact,
      currentTopY: bs.currentTopY,
      fractureY: bs.cutActive ? bs.cutY : bs.baseY,
      damageType: type,
      worldPos: { x: hx, y: hy, z: hz },
      building: snap,
    });

    return {
      hit: true,
      bin,
      stage: bStage[idx],
      hp: bHp[idx],
      state: bs.state,
      collapsed: bs.state === "collapsed",
      toppling: bs.state === "toppling" || startedSectionTopple,
      sectionToppling: startedSectionTopple || bs.activeSectionCount > 0,
      isBaseCollapse: startedBaseTopple || bs.isBaseCollapse,
      baseIntact: bs.baseIntact,
      fractureY: bs.cutActive ? bs.cutY : bs.baseY,
      currentTopY: bs.currentTopY,
      voxelized: false,
      breached: false,
      holeRadius: 0,
      carvedCount: chunkCount,
      supportRatio: snap ? snap.supportRatio : 1.0,
      fallDir: { x: bs.fallWX, z: bs.fallWZ },
      isHero: false,
      name: snap ? snap.name : `Manhattan Building #${bin}`,
    };
  }

  /**
   * Trigger directional 3D topple & street-impact collapse by BIN or world position `{ x, y, z }`.
   * If `impactPoint.y` lies cleanly in the mid/upper band (and `!opts.forceBase`), triggers Case B
   * sectional toppling leaving the standing lower base intact; otherwise triggers Case A base collapse!
   */
  function collapseBuilding(binOrPos, opts = {}) {
    let idx = -1;
    let impactPos = null;
    if (typeof binOrPos === "number" && Number.isFinite(binOrPos)) {
      const k = Math.round(binOrPos);
      if (binToIdx.has(k)) idx = binToIdx.get(k);
    } else if (parseVec3(binOrPos, _hitVec)) {
      impactPos = { x: _hitVec.x, y: _hitVec.y, z: _hitVec.z };
      idx = findBuildingAt(_hitVec.x, _hitVec.y, _hitVec.z, 28.0);
    }
    if (idx < 0) {
      return { hit: false, bin: 0, stage: 0, hp: 100, state: "intact", collapsed: false, toppling: false };
    }
    if (!impactPos && opts.impactPoint && parseVec3(opts.impactPoint, _hitVec)) {
      impactPos = { x: _hitVec.x, y: _hitVec.y, z: _hitVec.z };
    }

    const bin = bBin[idx];
    const isHero = Boolean(bFlags[idx] & FLAG_HERO);
    if (isHero) {
      const pt = impactPos || { x: bCx[idx], y: bBaseY[idx] + 12.0, z: bCz[idx] };
      return damageAtPoint(pt, { radius: 8.5, force: 110.0, type: "rpg", bin });
    }

    const bs = getOrCreateBuildingState(idx);
    if (bs.state === "collapsed") {
      return {
        hit: true,
        bin,
        stage: 3,
        hp: 0,
        state: "collapsed",
        collapsed: true,
        toppling: false,
        isBaseCollapse: true,
        baseIntact: false,
        currentTopY: bs.baseY,
        isHero: false,
        name: bNames.get(idx) || `Manhattan Building #${bin}`,
      };
    }

    let dirLX = -1.0;
    let dirLZ = 0.0;
    if (impactPos) {
      const dx = impactPos.x - bs.cx;
      const dz = impactPos.z - bs.cz;
      const lx = dx * bs.cosRot + dz * bs.sinRot;
      const lz = -dx * bs.sinRot + dz * bs.cosRot;
      const l = Math.hypot(lx, lz);
      if (l > 0.5) {
        dirLX = lx / l;
        dirLZ = lz / l;
      }
    } else if (bs.notchWeightSum > 1e-3) {
      const l = Math.hypot(bs.notchSumLX, bs.notchSumLZ);
      if (l > 1e-3) {
        dirLX = bs.notchSumLX / l;
        dirLZ = bs.notchSumLZ / l;
      }
    }

    const remH = bs.currentTopY - bs.baseY;
    const baseCutoffY = bs.baseY + Math.max(5.5, remH * 0.25);
    const wantsSectional =
      !opts.forceBase &&
      impactPos &&
      Number.isFinite(impactPos.y) &&
      remH >= SECTION_MIN_TOTAL_H &&
      impactPos.y > baseCutoffY &&
      bs.currentTopY - impactPos.y >= SECTION_MIN_UPPER_H;

    if (wantsSectional) {
      startSectionalTopple(bs, impactPos.y, dirLX, dirLZ, Boolean(opts.instant));
    } else if (opts.instant) {
      startToppling(bs, dirLX, dirLZ);
      bs.tiltAngle = TOPPLE_SHATTER_RAD;
      bs.crushSinkY = computeToppleCrushSinkY(bs.tiltAngle, bs.origHeightM);
      bs.hingeQuat.setFromAxisAngle(bs.hingeAxis, bs.tiltAngle);
      bs.invHingeQuat.copy(bs.hingeQuat).invert();
      shatterToppledBuilding(bs, true);
    } else if (bs.state !== "toppling") {
      const notchWX = bs.cx + (dirLX * bs.halfW * 0.92) * bs.cosRot - (dirLZ * bs.halfD * 0.92) * bs.sinRot;
      const notchWZ = bs.cz + (dirLX * bs.halfW * 0.92) * bs.sinRot + (dirLZ * bs.halfD * 0.92) * bs.cosRot;
      const notchWY = bs.baseY + Math.min(remH * 0.16, 6.5);
      addOrDeepenCrater(idx, bs, notchWX, notchWY, notchWZ, 5.4, 1.25, 1.0);
      startToppling(bs, dirLX, dirLZ);
    }

    const snap = buildStateSnapshot(idx);
    return {
      hit: true,
      bin,
      stage: bStage[idx],
      hp: bHp[idx],
      state: bs.state,
      collapsed: bs.state === "collapsed",
      toppling: bs.state === "toppling" || bs.state === "section_toppling",
      sectionToppling: bs.activeSectionCount > 0,
      isBaseCollapse: bs.isBaseCollapse,
      baseIntact: bs.baseIntact,
      fractureY: bs.cutActive ? bs.cutY : bs.baseY,
      currentTopY: bs.currentTopY,
      voxelized: false,
      fallDir: { x: bs.fallWX, z: bs.fallWZ },
      isHero: false,
      name: snap ? snap.name : `Manhattan Building #${bin}`,
    };
  }

  /** Instantaneously restore a single building cleanly (clears uCollapseCut, stump cap, falling section, craters & rubble!) */
  function restoreBuilding(bin) {
    const k = Math.round(Number(bin));
    if (!binToIdx.has(k)) return false;
    const idx = binToIdx.get(k);
    const wasDamaged =
      bStage[idx] > 0 ||
      bHp[idx] < 100.0 ||
      bCurrentTopY[idx] !== bTopY[idx] ||
      buildingStateByBin.has(k);

    bHp[idx] = 100.0;
    bStage[idx] = 0;
    bHitCount[idx] = 0;
    bCurrentTopY[idx] = bTopY[idx];

    const bs = buildingStateByBin.get(k);
    if (bs) {
      bs.cutActive = false;
      bs.crossSection = null;
      bs.baseIntact = true;
      bs.isBaseCollapse = false;
      buildingStateByBin.delete(k);
      const pos = buildingStates.indexOf(bs);
      if (pos >= 0) buildingStates.splice(pos, 1);
      const cPos = collapseSlots.indexOf(bs);
      if (cPos >= 0) collapseSlots.splice(cPos, 1);
    }

    // Hide & release any active falling upper section belonging to this building
    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      if (fallingSections[s].active && fallingSections[s].bin === k) {
        fallingSections[s].active = false;
        fallingSections[s].phase = 0;
        fallingSections[s].mesh.visible = false;
      }
    }

    // Remove craters & crumble emitters for this building
    for (let i = craters.length - 1; i >= 0; i--) {
      if (craters[i].bin === k) craters.splice(i, 1);
    }
    for (let i = crumbleEmitters.length - 1; i >= 0; i--) {
      if (crumbleEmitters[i].bin === k) crumbleEmitters.splice(i, 1);
    }

    // Remove DC #1 crumble chunks belonging to this building
    for (let i = activeChunks - 1; i >= 0; i--) {
      if (chBin[i] === k) swapRemoveChunk(i);
    }
    flushChunkMeshUpdates();

    // Remove all rubble heightfields (section impact + base collapse) belonging to this building
    for (let i = rubbleFields.length - 1; i >= 0; i--) {
      if (rubbleFields[i].bin === k) rubbleFields.splice(i, 1);
    }
    rubbleFieldByBin.delete(k);

    for (const tk of toppledAwardedKeys) {
      if (tk.startsWith(`${k}:`)) toppledAwardedKeys.delete(tk);
    }

    syncCrossSections();
    syncBuildingUniforms();
    restoreStreetPropsIfBound(k, false);

    if (wasDamaged) {
      emitEvent({
        type: "restored",
        all: false,
        bin: k,
        cx: bCx[idx],
        cz: bCz[idx],
        halfW: bHalfW[idx],
        halfD: bHalfD[idx],
        cosRot: bCos[idx],
        sinRot: bSin[idx],
        building: buildStateSnapshot(idx),
      });
    }
    return wasDamaged;
  }

  /** Instantaneously restore ALL buildings & clear ALL VFX/sectional pools -> strictly 0 active DCs! */
  function restoreAll() {
    let restoredCount = 0;
    for (let i = 0; i < bldgCount; i++) {
      if (bStage[i] > 0 || bHp[i] < 100.0 || bCurrentTopY[i] !== bTopY[i]) {
        bHp[i] = 100.0;
        bStage[i] = 0;
        bHitCount[i] = 0;
        bCurrentTopY[i] = bTopY[i];
        restoredCount++;
      }
    }

    buildingStates.length = 0;
    buildingStateByBin.clear();
    collapseSlots.length = 0;
    rubbleFields.length = 0;
    rubbleFieldByBin.clear();
    craters.length = 0;
    crumbleEmitters.length = 0;
    toppledAwardedKeys.clear();
    blastFlashAge = blastFlashDur;
    blastFlashActive = false;
    blastFlashLight.intensity = 0.0;

    // Reset DC #1 CrumbleChunks
    activeChunks = 0;
    chunkMesh.count = 0;
    chunkMesh.visible = false;
    chunkMatrixDirty = false;
    chunkColorDirty = false;

    // Reset DC #2 ParticleCrumble
    activeParticles = 0;
    particleCursor = 0;
    particleMesh.count = 0;
    particleMesh.visible = false;
    particleMatrixDirty = false;
    particleColorDirty = false;

    // Reset DC #3 ExplosionFX
    activeExplosionFx = 0;
    fxCursor = 0;
    explosionFxMesh.count = 0;
    explosionFxMesh.visible = false;

    // Reset DC #4 SmokeClouds
    activeSmoke = 0;
    smokeCursor = 0;
    smokeMesh.count = 0;
    smokeMesh.visible = false;

    // Reset Mesh-Sliced Cross-Section Pool & Pooled Falling Upper Sections
    activeCrossSections = 0;
    activeCrossSectionVerts = 0;
    crossSectionGeo.setDrawRange(0, 0);
    crossSectionMesh.visible = false;

    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      fallingSections[s].active = false;
      fallingSections[s].phase = 0;
      fallingSections[s].mesh.visible = false;
    }

    syncBuildingUniforms();
    restoreStreetPropsIfBound(0, true);

    emitEvent({
      type: "restored",
      all: true,
      restoredCount,
    });
    return restoredCount;
  }

  /**
   * Phase-14 Clean Shell-Blast: ALWAYS returns `false` (no sky-hole `discard` openings to shoot through;
   * shots above a sheared sectional stump pass freely because `raycastBuildings` clips OBB height to `currentTopY`!).
   */
  function isPointInBreachHole() {
    return false;
  }

  /** Backward-compat stub: NEVER voxelizes or hides intact buildings! */
  function isPointInVoxelizedFootprint() {
    return false;
  }

  /** Backward-compat stub: returns `null` so weapons use fast `raycastBuildings` directly! */
  function raycastVoxelBuildings() {
    return null;
  }

  // Hoisted zero-GC scratch state for `raycastBuildings` (ZERO closure or object allocation per ray!)
  let _rbOx = 0.0;
  let _rbOy = 0.0;
  let _rbOz = 0.0;
  let _rbDx = 0.0;
  let _rbDy = 0.0;
  let _rbDz = 0.0;
  let _rbBestDist = 0.0;
  let _rbBestIdx = -1;
  let _rbBestPx = 0.0;
  let _rbBestPy = 0.0;
  let _rbBestPz = 0.0;
  let _rbBestNx = 0.0;
  let _rbBestNy = 1.0;
  let _rbBestNz = 0.0;
  let _rbHasCraters = false;
  let _rbHasCollapsed = false;

  function testBuildingOBBForRay(idx) {
    if (bStage[idx] === 3) return;
    const cx = bCx[idx];
    const cz = bCz[idx];
    if (_rbHasCollapsed && isPointInCollapsedFootprint(cx, cz, 0.0)) return;

    let rox = _rbOx;
    let roy = _rbOy;
    let roz = _rbOz;
    let rdx = _rbDx;
    let rdy = _rbDy;
    let rdz = _rbDz;
    let bsTopple = null;

    if (bStage[idx] === 2) {
      const bs = buildingStateByBin.get(bBin[idx]);
      if (bs && bs.state === "toppling" && bs.tiltAngle > 1e-4) {
        bsTopple = bs;
        _rayToppleOrig.set(_rbOx - bs.pivotWX, _rbOy + bs.crushSinkY - bs.pivotWY, _rbOz - bs.pivotWZ);
        _rayToppleOrig.applyQuaternion(bs.invHingeQuat);
        rox = bs.pivotWX + _rayToppleOrig.x;
        roy = bs.pivotWY + _rayToppleOrig.y;
        roz = bs.pivotWZ + _rayToppleOrig.z;

        _rayToppleDir.set(_rbDx, _rbDy, _rbDz).applyQuaternion(bs.invHingeQuat);
        rdx = _rayToppleDir.x;
        rdy = _rayToppleDir.y;
        rdz = _rayToppleDir.z;
      }
    }

    const cR = bCos[idx];
    const sR = bSin[idx];
    const hx = bHalfW[idx];
    const hz = bHalfD[idx];
    const minY = bBaseY[idx];
    const maxY = bCurrentTopY[idx];
    if (maxY <= minY + 0.05) return;

    const rx0 = rox - cx;
    const rz0 = roz - cz;
    const loX = rx0 * cR + rz0 * sR;
    const loZ = -rx0 * sR + rz0 * cR;
    const ldX = rdx * cR + rdz * sR;
    const ldZ = -rdx * sR + rdz * cR;

    let tMin = -1e30;
    let tMax = _rbBestDist;
    let hitAxis = -1;
    let hitSign = 0;

    // X slab [-hx, +hx]
    if (ldX > -1e-8 && ldX < 1e-8) {
      if (loX < -hx || loX > hx) return;
    } else {
      const inv = 1.0 / ldX;
      let t1 = (-hx - loX) * inv;
      let t2 = (hx - loX) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tMin) { tMin = t1; hitAxis = 0; hitSign = s; }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax || tMax < 0.0) return;
    }

    // Y slab [minY, maxY]
    if (rdy > -1e-8 && rdy < 1e-8) {
      if (roy < minY || roy > maxY) return;
    } else {
      const inv = 1.0 / rdy;
      let t1 = (minY - roy) * inv;
      let t2 = (maxY - roy) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tMin) { tMin = t1; hitAxis = 1; hitSign = s; }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax || tMax < 0.0) return;
    }

    // Z slab [-hz, +hz]
    if (ldZ > -1e-8 && ldZ < 1e-8) {
      if (loZ < -hz || loZ > hz) return;
    } else {
      const inv = 1.0 / ldZ;
      let t1 = (-hz - loZ) * inv;
      let t2 = (hz - loZ) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tMin) { tMin = t1; hitAxis = 2; hitSign = s; }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax || tMax < 0.0) return;
    }

    // Match FrontSide Mesh.raycast: require ray entry at tMin >= 0 (never self-hit interior backfaces!)
    if (tMin < 0.0 || tMin >= _rbBestDist) return;

    const px = _rbOx + _rbDx * tMin;
    const py = _rbOy + _rbDy * tMin;
    const pz = _rbOz + _rbDz * tMin;

    // Breach-hole pass-through: ignore front-wall entry inside a real carved `discard` breach cavity!
    if (_rbHasCraters && isPointInBreachHole(px, py, pz)) return;

    let wnx = 0.0;
    let wny = 0.0;
    let wnz = 0.0;
    if (hitAxis === 0) {
      wnx = hitSign * cR;
      wnz = hitSign * sR;
    } else if (hitAxis === 1) {
      wny = hitSign;
    } else if (hitAxis === 2) {
      wnx = -hitSign * sR;
      wnz = hitSign * cR;
    } else {
      wnx = -_rbDx;
      wny = -_rbDy;
      wnz = -_rbDz;
    }

    if (bsTopple) {
      _rayToppleNrm.set(wnx, wny, wnz).applyQuaternion(bsTopple.hingeQuat).normalize();
      wnx = _rayToppleNrm.x;
      wny = _rayToppleNrm.y;
      wnz = _rayToppleNrm.z;
    }

    _rbBestDist = tMin;
    _rbBestIdx = idx;
    _rbBestPx = px;
    _rbBestPy = py;
    _rbBestPz = pz;
    _rbBestNx = wnx;
    _rbBestNy = wny;
    _rbBestNz = wnz;
  }

  /**
   * Phase-13 Round-2 Ultra-Fast Zero-GC Building Raycast (`< 0.05ms` avg — ~1,700x faster than
   * brute-force 32-chunk mesh raycasting!).
   * Traverses the 40m 2D spatial grid via Amanatides-Woo DDA with exact 3D Ray-vs-OBB slab tests
   * across all 44,537 rotated Manhattan building OBBs:
   *   - Skips collapsed footprints (`isPointInCollapsedFootprint` / `bStage === 3`).
   *   - Skips breached front-wall hits where `isPointInBreachHole(entryPt)` is true so follow-up
   *     bullets and RPGs pass straight through carved jagged openings!
   *   - Supports live 3D toppling buildings in lockstep with `uCollapseTilt`.
   * Returns `{ hit: true, dist, point, normal, bin, isHero }` (in `out` or reusable scratch) or `null`.
   */
  function raycastBuildings(origin, dir, maxDist = 180.0, out = null) {
    if (out) out.hit = false;
    if (bldgCount === 0) return null;
    if (!parseVec3(origin, _rayOrigScratch) || !parseVec3(dir, _rayDirScratch)) return null;

    const dLen = _rayDirScratch.length();
    if (dLen < 1e-6) return null;
    const invDLen = 1.0 / dLen;
    const ox = _rayOrigScratch.x;
    const oy = _rayOrigScratch.y;
    const oz = _rayOrigScratch.z;
    const dx = _rayDirScratch.x * invDLen;
    const dy = _rayDirScratch.y * invDLen;
    const dz = _rayDirScratch.z * invDLen;

    const limitDist = Number.isFinite(maxDist) && maxDist > 0.0 ? maxDist : 180.0;
    if (rayGridDirty) rebuildRayGrid();
    if (rayGridW === 0 || rayGridH === 0) return null;

    // Monotonic O(1) per-ray building deduplication stamp (0 allocations!)
    let stamp = ++rayQuerySeq;
    if (stamp >= 0xfffffffe) {
      rayStamp.fill(0);
      rayQuerySeq = 1;
      stamp = 1;
    }

    _rbOx = ox;
    _rbOy = oy;
    _rbOz = oz;
    _rbDx = dx;
    _rbDy = dy;
    _rbDz = dz;
    _rbBestDist = limitDist;
    _rbBestIdx = -1;
    _rbHasCraters = craters.length > 0;
    _rbHasCollapsed = rubbleFields.length > 0;

    // 1) Check any actively toppling towers (<= 8 slots) since leaning upper floors can overhang adjacent 40m cells!
    for (let i = 0; i < collapseSlots.length; i++) {
      const bs = collapseSlots[i];
      if (bs.state === "toppling") {
        rayStamp[bs.idx] = stamp;
        testBuildingOBBForRay(bs.idx);
      }
    }

    // 2) Clip 2D XZ ray against Manhattan 40m spatial grid bounds
    let tEnter = 0.0;
    let tExit = _rbBestDist;

    if (dx > -1e-9 && dx < 1e-9) {
      if (ox < rayMinX || ox > rayMaxX) tEnter = 1e30;
    } else {
      const invX = 1.0 / dx;
      let tx1 = (rayMinX - ox) * invX;
      let tx2 = (rayMaxX - ox) * invX;
      if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
      if (tx1 > tEnter) tEnter = tx1;
      if (tx2 < tExit) tExit = tx2;
    }

    if (dz > -1e-9 && dz < 1e-9) {
      if (oz < rayMinZ || oz > rayMaxZ) tEnter = 1e30;
    } else {
      const invZ = 1.0 / dz;
      let tz1 = (rayMinZ - oz) * invZ;
      let tz2 = (rayMaxZ - oz) * invZ;
      if (tz1 > tz2) { const tmp = tz1; tz1 = tz2; tz2 = tmp; }
      if (tz1 > tEnter) tEnter = tz1;
      if (tz2 < tExit) tExit = tz2;
    }

    // 3) Front-to-back 2D Amanatides-Woo grid DDA traversal with immediate early-exit once tCur > _rbBestDist!
    if (tEnter <= tExit) {
      const sx = ox + dx * tEnter;
      const sz = oz + dz * tEnter;
      let gx = clamp(Math.floor(sx * INV_RAY_CELL), rayMinGx, rayMaxGx);
      let gz = clamp(Math.floor(sz * INV_RAY_CELL), rayMinGz, rayMaxGz);

      const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
      const stepZ = dz > 1e-9 ? 1 : dz < -1e-9 ? -1 : 0;
      const tDeltaX = stepX !== 0 ? Math.abs(RAY_CELL / dx) : 1e30;
      const tDeltaZ = stepZ !== 0 ? Math.abs(RAY_CELL / dz) : 1e30;

      const nextBoundX = (gx + (stepX > 0 ? 1 : 0)) * RAY_CELL;
      const nextBoundZ = (gz + (stepZ > 0 ? 1 : 0)) * RAY_CELL;
      let tMaxX = stepX !== 0 ? tEnter + (nextBoundX - sx) / dx : 1e30;
      let tMaxZ = stepZ !== 0 ? tEnter + (nextBoundZ - sz) / dz : 1e30;

      let tCur = tEnter;
      const maxSteps = rayGridW + rayGridH + 4;

      for (let step = 0; step < maxSteps; step++) {
        if (tCur > _rbBestDist || tCur > tExit) break;

        let e = rayCellHead[(gz - rayMinGz) * rayGridW + (gx - rayMinGx)];
        while (e !== -1) {
          const idx = rayEntryIdx[e];
          e = rayEntryNext[e];
          if (rayStamp[idx] === stamp) continue;
          rayStamp[idx] = stamp;
          testBuildingOBBForRay(idx);
        }

        if (tMaxX < tMaxZ) {
          tCur = tMaxX;
          tMaxX += tDeltaX;
          gx += stepX;
        } else {
          tCur = tMaxZ;
          tMaxZ += tDeltaZ;
          gz += stepZ;
        }
        if (gx < rayMinGx || gx > rayMaxGx || gz < rayMinGz || gz > rayMaxGz) break;
      }
    }

    if (_rbBestIdx < 0) return null;

    const target = out || _rayHitOut;
    target.hit = true;
    target.dist = _rbBestDist;
    if (target.point && typeof target.point.set === "function") {
      target.point.set(_rbBestPx, _rbBestPy, _rbBestPz);
    } else {
      target.point = { x: _rbBestPx, y: _rbBestPy, z: _rbBestPz };
    }
    if (target.normal && typeof target.normal.set === "function") {
      target.normal.set(_rbBestNx, _rbBestNy, _rbBestNz);
    } else {
      target.normal = { x: _rbBestNx, y: _rbBestNy, z: _rbBestNz };
    }
    target.bin = bBin[_rbBestIdx];
    target.isHero = Boolean(bFlags[_rbBestIdx] & FLAG_HERO);
    return target;
  }

  /** Returns `true` ONLY when `(x, z)` lies inside a fully BASE-collapsed building footprint (`baseCollapsed === true`).
   * Standing lower stumps (`baseIntact === true`) return `false` so they remain 100% SOLID for player/car/NYPD collisions! */
  function isPointInCollapsedFootprint(x, z, pad = 0.0) {
    const n = rubbleFields.length;
    if (n === 0) return false;
    const p = Number.isFinite(pad) ? pad : 0.0;
    for (let i = 0; i < n; i++) {
      const rf = rubbleFields[i];
      if (!rf.baseCollapsed) continue;
      const dx = x - rf.footprintCx;
      const dz = z - rf.footprintCz;
      const lx = dx * rf.cosRot + dz * rf.sinRot;
      const lz = -dx * rf.sinRot + dz * rf.cosRot;
      if (Math.abs(lx) <= rf.halfW + p && Math.abs(lz) <= rf.halfD + p) {
        return true;
      }
    }
    return false;
  }

  /**
   * Bilinearly samples low-profile drivable settled rubble height (`baseY + 0.14 .. baseY + <= 0.72m`).
   * Returns frozen `{ onRubble: false, y: 0 }` (0 GC!) when idle or outside rubble fields.
   */
  function sampleRubbleHeight(x, z) {
    const n = rubbleFields.length;
    if (n === 0) return NO_RUBBLE;

    let onRubble = false;
    let bestY = -Infinity;

    for (let i = 0; i < n; i++) {
      const rf = rubbleFields[i];
      const dx = x - rf.cx;
      const dz = z - rf.cz;
      const lx = dx * rf.cosRot + dz * rf.sinRot;
      const lz = -dx * rf.sinRot + dz * rf.cosRot;
      if (Math.abs(lx) > rf.rubbleHalfW || Math.abs(lz) > rf.rubbleHalfD) continue;

      const u = ((lx / Math.max(1.0, rf.rubbleHalfW)) + 1.0) * 0.5 * (RUBBLE_GRID_N - 1);
      const v = ((lz / Math.max(1.0, rf.rubbleHalfD)) + 1.0) * 0.5 * (RUBBLE_GRID_N - 1);
      const ix0 = clamp(Math.floor(u), 0, RUBBLE_GRID_N - 1);
      const iz0 = clamp(Math.floor(v), 0, RUBBLE_GRID_N - 1);
      const ix1 = Math.min(RUBBLE_GRID_N - 1, ix0 + 1);
      const iz1 = Math.min(RUBBLE_GRID_N - 1, iz0 + 1);
      const fx = clamp01(u - ix0);
      const fz = clamp01(v - iz0);

      const h00 = rf.cells[iz0 * RUBBLE_GRID_N + ix0];
      const h10 = rf.cells[iz0 * RUBBLE_GRID_N + ix1];
      const h01 = rf.cells[iz1 * RUBBLE_GRID_N + ix0];
      const h11 = rf.cells[iz1 * RUBBLE_GRID_N + ix1];
      const h = lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fz);

      const edgeNorm = Math.max(
        Math.abs(lx) / Math.max(1.0, rf.rubbleHalfW),
        Math.abs(lz) / Math.max(1.0, rf.rubbleHalfD)
      );
      const edgeFade = edgeNorm > 0.78 ? clamp01((1.0 - edgeNorm) / 0.22) : 1.0;
      const localH = Math.min(MAX_RUBBLE_HEIGHT_M, h * edgeFade);
      if (localH > 0.06) {
        const y = rf.baseY + localH;
        if (y > bestY) {
          bestY = y;
          onRubble = true;
        }
      }
    }

    return onRubble ? { onRubble: true, y: bestY } : NO_RUBBLE;
  }

  function getRoadBlockers() {
    const out = [];
    for (let i = 0; i < rubbleFields.length; i++) {
      const rf = rubbleFields[i];
      out.push({
        bin: rf.bin,
        x: rf.cx,
        z: rf.cz,
        radius: Math.max(rf.rubbleHalfW, rf.rubbleHalfD) * 0.72,
        heightM: rf.maxH,
        halfW: rf.rubbleHalfW,
        halfD: rf.rubbleHalfD,
      });
    }
    return out;
  }

  function isRoadBlocked(x, z, padM = 1.5) {
    for (let i = 0; i < rubbleFields.length; i++) {
      const rf = rubbleFields[i];
      const dx = x - rf.cx;
      const dz = z - rf.cz;
      const lx = dx * rf.cosRot + dz * rf.sinRot;
      const lz = -dx * rf.sinRot + dz * rf.cosRot;
      if (Math.abs(lx) > rf.rubbleHalfW + padM || Math.abs(lz) > rf.rubbleHalfD + padM) continue;
      const rs = sampleRubbleHeight(x, z);
      if (rs.onRubble && rs.y - rf.baseY > 0.75) return true;
    }
    return false;
  }

  function clearRubbleAt(x, z, radius = 18.0) {
    const r2 = radius * radius;
    let clearedFields = 0;
    for (let i = rubbleFields.length - 1; i >= 0; i--) {
      const rf = rubbleFields[i];
      const dx = rf.cx - x;
      const dz = rf.cz - z;
      if (dx * dx + dz * dz <= r2 + Math.max(rf.rubbleHalfW, rf.rubbleHalfD) ** 2) {
        if (rubbleFieldByBin.get(rf.bin) === rf) rubbleFieldByBin.delete(rf.bin);
        rubbleFields.splice(i, 1);
        clearedFields++;
      }
    }
    let clearedChunks = 0;
    for (let i = activeChunks - 1; i >= 0; i--) {
      if (!chSettled[i]) continue;
      const dx = chX[i] - x;
      const dz = chZ[i] - z;
      if (dx * dx + dz * dz <= r2) {
        swapRemoveChunk(i);
        clearedChunks++;
      }
    }
    if (clearedChunks > 0) flushChunkMeshUpdates();
    return { clearedFields, clearedChunks };
  }

  function getBuildingState(bin) {
    const k = Math.round(Number(bin));
    if (!binToIdx.has(k)) return null;
    return buildStateSnapshot(binToIdx.get(k));
  }

  function getDestroyedBuildings() {
    const out = [];
    for (let i = 0; i < bldgCount; i++) {
      if (bStage[i] > 0 || bHp[i] < 100.0) {
        out.push(buildStateSnapshot(i));
      }
    }
    return out;
  }

  function onBuildingEvent(cb) {
    if (typeof cb !== "function") return () => {};
    eventListeners.add(cb);
    return () => eventListeners.delete(cb);
  }

  function setBuildingMaterial(mat) {
    buildingMat = mat || null;
    const nextSecMat = createFallingSectionBuildingMaterial(buildingMat);
    const oldSecMat = fallingSectionMat;
    fallingSectionMat = nextSecMat;
    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      fallingSections[s].mesh.material = fallingSectionMat;
    }
    if (oldSecMat && oldSecMat !== fallingSectionMat) oldSecMat.dispose();
    syncBuildingUniforms();
  }

  function setStreetSystem(streetSys) {
    streetSystemRef = streetSys || null;
  }

  function setBuildingChunkMeshes(meshes) {
    explicitChunkMeshes = Array.isArray(meshes) ? meshes.slice() : null;
    discoveredChunkMeshes = null;
  }

  /**
   * Diagnostic audit verifying zero overhanging stump boxes and zero vertex overhang across ALL
   * active mesh-sliced cross-section slabs vs their real sampled building wall contours.
   */
  function getCrossSectionOverhangAudit() {
    let maxOverhangM = 0.0;
    const perSection = [];
    let activeCount = 0;

    for (let i = 0; i < collapseSlots.length; i++) {
      const bs = collapseSlots[i];
      if (!bs.cutActive || bs.state === "collapsed" || !bs.crossSection) continue;
      const cs = bs.crossSection;
      const vc = cs.vertCount;
      const start = Number.isInteger(cs.bufferVertStart) ? cs.bufferVertStart : 0;
      const hasLiveVerts = crossSectionMesh.visible && start + vc <= activeCrossSectionVerts;
      let secMaxOver = 0.0;

      for (let k = 0; k < vc; k++) {
        let px;
        let py;
        let pz;
        if (hasLiveVerts) {
          const d3 = (start + k) * 3;
          px = csPosArr[d3];
          py = csPosArr[d3 + 1];
          pz = csPosArr[d3 + 2];
          if (bs.state === "toppling" && bs.tiltAngle > 1e-5) {
            inverseTransformPointByTopple(bs, px, py, pz, _tmpB);
            px = _tmpB.x;
            py = _tmpB.y;
            pz = _tmpB.z;
          }
        } else {
          const p3 = k * 3;
          px = cs.origPos[p3];
          py = cs.origPos[p3 + 1];
          pz = cs.origPos[p3 + 2];
        }
        const ov = computePointOverhangXZ(px, pz, cs.auditPolyGroups);
        if (ov > secMaxOver) secMaxOver = ov;
      }

      if (secMaxOver > maxOverhangM) maxOverhangM = secMaxOver;
      activeCount++;
      perSection.push({
        bin: bs.bin,
        cutY: bs.cutY,
        sliceY: cs.sliceY,
        method: cs.method,
        loops: cs.loops,
        holes: cs.holes,
        vertCount: cs.vertCount,
        triCount: cs.triCount,
        areaM2: cs.areaM2,
        maxOverhangM: secMaxOver,
        minInsetM: cs.minInsetM,
      });
    }

    return {
      activeSections: activeCount,
      activeStumpBoxes: 0,
      maxOverhangM,
      perSection,
    };
  }

  // --------------------------------------------------------------------------
  // H. PER-FRAME ZERO-GC UPDATE LOOP (TOPPLING, HOLE SYNC, EMITTERS & 5 POOLS)
  // --------------------------------------------------------------------------

  let isWarmupActive = false;

  function computeBillboardBasis(camPos, px, py, pz) {
    _camFwd.set(camPos.x - px, camPos.y - py, camPos.z - pz);
    const len = _camFwd.length();
    if (len > 1e-4) _camFwd.multiplyScalar(1.0 / len);
    else _camFwd.set(0, 0, 1);
    _camRight.crossVectors(_worldUp, _camFwd);
    if (_camRight.lengthSq() < 1e-5) _camRight.copy(_worldRightFallback);
    else _camRight.normalize();
    _camUp.crossVectors(_camFwd, _camRight).normalize();
  }

  function computePlaneBasisFromNormal(nx, ny, nz) {
    _fxFwd.set(nx, ny, nz);
    const l = _fxFwd.length();
    if (l > 1e-4) _fxFwd.multiplyScalar(1.0 / l);
    else _fxFwd.set(0, 1, 0);
    const ref = Math.abs(_fxFwd.y) > 0.92 ? _worldRightFallback : _worldUp;
    _fxRight.crossVectors(ref, _fxFwd).normalize();
    _fxUp.crossVectors(_fxFwd, _fxRight).normalize();
  }

  function update(dt, elapsed = 0, nightFactor = 0, sunColor = null, skyTint = null, cameraPos = null) {
    if (isWarmupActive) return;

    if (cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.z)) {
      lastCamX = cameraPos.x;
      lastCamY = Number.isFinite(cameraPos.y) ? cameraPos.y : 25.0;
      lastCamZ = cameraPos.z;
      hasCamPos = true;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;

    // Fast idle early-out (0.001ms when undisturbed!)
    let anyEmber = false;
    for (let i = 0; i < craters.length; i++) {
      if (craters[i].emberGlow > 0.0005) { anyEmber = true; break; }
    }
    let anyToppling = false;
    for (let i = 0; i < collapseSlots.length; i++) {
      if (collapseSlots[i].state === "toppling") { anyToppling = true; break; }
    }
    let anyFallingSection = false;
    for (let i = 0; i < MAX_FALLING_SECTIONS; i++) {
      if (fallingSections[i].active) { anyFallingSection = true; break; }
    }
    let anyMovingChunk = false;
    for (let i = 0; i < activeChunks; i++) {
      if (!chSettled[i]) { anyMovingChunk = true; break; }
    }

    if (
      !anyEmber &&
      !anyToppling &&
      !anyFallingSection &&
      !blastFlashActive &&
      crumbleEmitters.length === 0 &&
      !anyMovingChunk &&
      activeParticles === 0 &&
      activeExplosionFx === 0 &&
      activeSmoke === 0
    ) {
      for (let i = 0; i < activeChunks; i++) chAge[i] += safeDt;
      return;
    }

    let uniformsDirty = false;

    // 1) Cool breach-rim hot embers rapidly over EMBER_COOL_DURATION (~2.2s)
    if (anyEmber) {
      const coolStep = safeDt / EMBER_COOL_DURATION;
      for (let i = 0; i < craters.length; i++) {
        if (craters[i].emberGlow > 0.0) {
          const nextGlow = craters[i].emberGlow - coolStep;
          craters[i].emberGlow = nextGlow <= 0.001 ? 0.0 : nextGlow;
        }
      }
      uniformsDirty = true;
    }

    // 2) Step Continuous Post-Hit Breach-Edge Particle Crumble Emitters (~2.5s cascading masonry dust!)
    if (crumbleEmitters.length > 0) {
      for (let i = crumbleEmitters.length - 1; i >= 0; i--) {
        const em = crumbleEmitters[i];
        em.age += safeDt;
        if (em.age >= em.maxAge) {
          crumbleEmitters.splice(i, 1);
          continue;
        }
        const bsOwner = em.bin > 0 ? buildingStateByBin.get(em.bin) : null;
        if (bsOwner && bsOwner.state === "collapsed") {
          crumbleEmitters.splice(i, 1);
          continue;
        }
        const fade = clamp01(1.0 - em.age / em.maxAge);
        em.accum += safeDt * em.rate * fade;
        const spawnN = Math.min(8, Math.floor(em.accum));
        if (spawnN > 0) {
          em.accum -= spawnN;
          transformPointByTopple(bsOwner, em.origX, em.origY, em.origZ, _tmpB);
          const cx0 = _tmpB.x;
          const cy0 = _tmpB.y;
          const cz0 = _tmpB.z;
          const ringR = em.radius * (0.72 + rng() * 0.35);

          for (let k = 0; k < spawnN; k++) {
            const ang = rng() * 6.283185;
            // Tangent spread around jagged rim circumference
            const tx = em.nz;
            const tz = -em.nx;
            const offT = Math.cos(ang) * ringR;
            const offY = Math.sin(ang) * ringR;
            const px = cx0 + tx * offT + em.nx * 0.18;
            const py = cy0 + offY;
            const pz = cz0 + tz * offT + em.nz * 0.18;

            const isGlass = rng() < 0.16;
            const shade = 0.65 + rng() * 0.40;
            const sz = isGlass ? 0.05 + rng() * 0.08 : 0.045 + rng() * 0.095;
            spawnCrumbleParticle(
              px, py, pz,
              em.nx * (0.8 + rng() * 2.2) + (rng() - 0.5) * 1.4,
              -0.4 - rng() * 1.6,
              em.nz * (0.8 + rng() * 2.2) + (rng() - 0.5) * 1.4,
              sz, sz * (isGlass ? 0.9 : 0.8), isGlass ? 0.025 : sz * 0.8,
              isGlass ? 0.78 : em.r01 * shade,
              isGlass ? 0.92 : em.g01 * shade,
              isGlass ? 1.0 : em.b01 * shade,
              1.1 + rng() * 1.2,
              0.75,
              0.85
            );
          }
          // Occasional tiny tumbling stone pebble flaking off fresh breach edge
          if (rng() < 0.28 * fade) {
            const ps = 0.13 + rng() * 0.14;
            const sh = 0.75 + rng() * 0.25;
            spawnCrumbleChunk(
              em.bin,
              cx0 + (rng() - 0.5) * ringR,
              cy0 + (rng() - 0.5) * ringR,
              cz0 + (rng() - 0.5) * ringR,
              em.nx * (1.2 + rng() * 2.5),
              -0.5 + rng() * 1.2,
              em.nz * (1.2 + rng() * 2.5),
              ps, ps * 0.75, ps,
              em.r01 * sh, em.g01 * sh, em.b01 * sh,
              false
            );
          }
        }
      }
    }

    // 3) Step Real 3D Rigid-Body Directional Base Toppling (`Case A`, ground hinge `pivY = baseY`)
    if (anyToppling) {
      for (let b = 0; b < collapseSlots.length; b++) {
        const bs = collapseSlots[b];
        if (bs.state !== "toppling") continue;

        bs.toppleAge += safeDt;
        const liveSpanH = Math.max(8.0, bs.currentTopY - bs.baseY);
        const effH = clamp(liveSpanH * 0.50, 8.5, 40.0);
        const angularAccel = (24.0 / effH) * Math.sin(bs.tiltAngle + 0.16);
        bs.angularVel = Math.min(3.0, bs.angularVel + angularAccel * safeDt);
        bs.tiltAngle = Math.min(TOPPLE_MAX_RAD, bs.tiltAngle + bs.angularVel * safeDt);
        bs.crushSinkY = computeToppleCrushSinkY(bs.tiltAngle, bs.origHeightM);
        bs.hingeQuat.setFromAxisAngle(bs.hingeAxis, bs.tiltAngle);
        bs.invHingeQuat.copy(bs.hingeQuat).invert();

        syncTopplingAttachments(bs);
        uniformsDirty = true;

        // Check roof-edge street slam impact using live remaining top `bs.currentTopY`!
        let hitGroundImpact = bs.tiltAngle >= TOPPLE_SHATTER_RAD;
        if (!hitGroundImpact && bs.tiltAngle >= 0.733) {
          const roofEdgeX = bs.cx + bs.fallWX * bs.pivOff;
          const roofEdgeZ = bs.cz + bs.fallWZ * bs.pivOff;
          transformPointByTopple(bs, roofEdgeX, bs.currentTopY, roofEdgeZ, _pos);
          const gTerr = safeSampleTerrain(_pos.x, _pos.z, bs.baseY);
          if (_pos.y <= gTerr + 1.8) {
            hitGroundImpact = true;
          }
        }

        bs.toppleEmitAccum += safeDt;
        if (!hitGroundImpact && bs.toppleEmitAccum >= 0.08) {
          bs.toppleEmitAccum = 0.0;
          const r01 = bR[bs.idx];
          const g01 = bG[bs.idx];
          const b01 = bB[bs.idx];
          const tx = bs.fallWZ;
          const tz = -bs.fallWX;
          const seamHalf = Math.max(bs.halfW, bs.halfD) * 0.85;

          for (let c = 0; c < 4; c++) {
            const along = (rng() - 0.5) * 2.0 * seamHalf;
            const px = bs.pivotWX + tx * along;
            const py = bs.pivotWY + 0.8 + rng() * 3.8;
            const pz = bs.pivotWZ + tz * along;
            const sh = 0.72 + rng() * 0.30;
            const sz = 0.18 + rng() * 0.34;
            spawnCrumbleChunk(
              bs.bin,
              px, py, pz,
              bs.fallWX * (2.5 + rng() * 5.0) + (rng() - 0.5) * 3.0,
              1.0 + rng() * 3.5,
              bs.fallWZ * (2.5 + rng() * 5.0) + (rng() - 0.5) * 3.0,
              sz, sz * 0.72, sz,
              r01 * sh, g01 * sh, b01 * sh,
              false
            );
          }

          for (let k = 0; k < 14; k++) {
            const along = (rng() - 0.5) * 2.0 * seamHalf;
            const hFrac = rng() * 0.45;
            const origPx = bs.pivotWX + tx * along;
            const origPy = bs.baseY + 1.0 + hFrac * liveSpanH;
            const origPz = bs.pivotWZ + tz * along;
            transformPointByTopple(bs, origPx, origPy, origPz, _pos);
            const isGlass = k % 4 === 0;
            const sh = 0.68 + rng() * 0.35;
            const sz = isGlass ? 0.07 + rng() * 0.10 : 0.05 + rng() * 0.10;
            spawnCrumbleParticle(
              _pos.x, _pos.y, _pos.z,
              bs.fallWX * (3.0 + rng() * 6.0) + (rng() - 0.5) * 3.2,
              -0.8 + rng() * 3.2,
              bs.fallWZ * (3.0 + rng() * 6.0) + (rng() - 0.5) * 3.2,
              sz, sz * 0.85, isGlass ? 0.025 : sz * 0.85,
              isGlass ? 0.78 : r01 * sh,
              isGlass ? 0.92 : g01 * sh,
              isGlass ? 1.0 : b01 * sh,
              1.6 + rng() * 1.4,
              0.85,
              0.85
            );
          }

          for (let s = 0; s < 3; s++) {
            const along = (rng() - 0.5) * 2.0 * seamHalf;
            const sh = 0.78 + rng() * 0.22;
            spawnSmokePuff(
              bs.pivotWX + tx * along,
              bs.pivotWY + 1.2 + rng() * 3.5,
              bs.pivotWZ + tz * along,
              bs.fallWX * (3.8 + rng() * 5.2) + (rng() - 0.5) * 4.0,
              2.2 + rng() * 4.5,
              bs.fallWZ * (3.8 + rng() * 5.2) + (rng() - 0.5) * 4.0,
              3.8 + rng() * 2.8,
              18.0 + rng() * 14.0,
              0.60,
              lerp(0.75, r01, 0.35) * sh,
              lerp(0.73, g01, 0.35) * sh,
              lerp(0.70, b01, 0.35) * sh,
              4.2 + rng() * 2.2
            );
          }
        }

        if (hitGroundImpact) {
          shatterToppledBuilding(bs, false);
          uniformsDirty = false;
        }
      }
    }

    // 3B) Step True 3D Multi-Stage Falling Upper Building Sections (`Case B`: Stage 1 Hinge -> Stage 2 Free Fall -> Stage 3 Shatter!)
    if (anyFallingSection) {
      for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
        const sec = fallingSections[s];
        if (!sec.active) continue;

        sec.age += safeDt;
        sec.emitAccum += safeDt;

        if (sec.phase === 1) {
          // Stage 1: Hinged Tilt at `fractureY` (0° -> 42°) directly toward the carved notch!
          const effH = clamp(sec.secH * 0.50, 5.5, 32.0);
          const angAccel = (26.0 / effH) * Math.sin(sec.tiltAngle + 0.20);
          sec.angularVel = Math.min(2.8, sec.angularVel + angAccel * safeDt);
          sec.tiltAngle += sec.angularVel * safeDt;
          sec.hingeQuat.setFromAxisAngle(sec.hingeAxis, sec.tiltAngle);

          _tmpA.copy(sec.r0).applyQuaternion(sec.hingeQuat);
          sec.pos.set(sec.pivX + _tmpA.x, sec.pivY + _tmpA.y, sec.pivZ + _tmpA.z);
          sec.mesh.position.copy(sec.pos);
          sec.mesh.quaternion.multiplyQuaternions(sec.hingeQuat, sec.baseQuat);

          // Continuous ripping horizontal fracture-seam debris & billowing dust plumes at `fractureY`!
          if (sec.emitAccum >= 0.075) {
            sec.emitAccum = 0.0;
            const tx = sec.fallWZ;
            const tz = -sec.fallWX;
            const seamHalf = Math.max(sec.halfW, sec.halfD) * 0.85;
            for (let c = 0; c < 4; c++) {
              const along = (rng() - 0.5) * 2.0 * seamHalf;
              const sh = 0.72 + rng() * 0.30;
              const sz = 0.16 + rng() * 0.30;
              spawnCrumbleChunk(
                sec.bin,
                sec.pivX + tx * along,
                sec.pivY + (rng() - 0.3) * 1.4,
                sec.pivZ + tz * along,
                sec.fallWX * (2.6 + rng() * 5.2) + (rng() - 0.5) * 3.0,
                0.8 + rng() * 3.2,
                sec.fallWZ * (2.6 + rng() * 5.2) + (rng() - 0.5) * 3.0,
                sz, sz * 0.72, sz,
                sec.r01 * sh, sec.g01 * sh, sec.b01 * sh,
                false
              );
            }
            for (let k = 0; k < 12; k++) {
              const along = (rng() - 0.5) * 2.0 * seamHalf;
              const isGlass = k % 4 === 0;
              const sh = 0.68 + rng() * 0.35;
              const sz = isGlass ? 0.06 + rng() * 0.10 : 0.045 + rng() * 0.09;
              spawnCrumbleParticle(
                sec.pivX + tx * along,
                sec.pivY + (rng() - 0.25) * 2.2,
                sec.pivZ + tz * along,
                sec.fallWX * (3.2 + rng() * 5.8) + (rng() - 0.5) * 3.0,
                -0.8 + rng() * 2.8,
                sec.fallWZ * (3.2 + rng() * 5.8) + (rng() - 0.5) * 3.0,
                sz, sz * 0.85, isGlass ? 0.025 : sz * 0.85,
                isGlass ? 0.78 : sec.r01 * sh,
                isGlass ? 0.92 : sec.g01 * sh,
                isGlass ? 1.0 : sec.b01 * sh,
                1.5 + rng() * 1.4,
                0.85,
                0.85
              );
            }
            for (let d = 0; d < 2; d++) {
              const along = (rng() - 0.5) * 2.0 * seamHalf;
              const sh = 0.78 + rng() * 0.22;
              spawnSmokePuff(
                sec.pivX + tx * along,
                sec.pivY + rng() * 1.8,
                sec.pivZ + tz * along,
                sec.fallWX * (3.5 + rng() * 4.8) + (rng() - 0.5) * 3.5,
                1.6 + rng() * 3.8,
                sec.fallWZ * (3.5 + rng() * 4.8) + (rng() - 0.5) * 3.5,
                3.4 + rng() * 2.4,
                16.0 + rng() * 12.0,
                0.58,
                lerp(0.75, sec.r01, 0.35) * sh,
                lerp(0.73, sec.g01, 0.35) * sh,
                lerp(0.70, sec.b01, 0.35) * sh,
                3.8 + rng() * 2.0
              );
            }
          }

          // Transition Stage 1 -> Stage 2 at 42° shear-off with exact tangential velocity continuity!
          if (sec.tiltAngle >= SECTION_SHEAR_RAD) {
            _tmpA.set(sec.pos.x - sec.pivX, sec.pos.y - sec.pivY, sec.pos.z - sec.pivZ);
            _tmpB.crossVectors(sec.hingeAxis, _tmpA).multiplyScalar(sec.angularVel);
            sec.vx = _tmpB.x + sec.fallWX * 1.8;
            sec.vy = Math.min(_tmpB.y, -0.5);
            sec.vz = _tmpB.z + sec.fallWZ * 1.8;
            // Realistic skyscraper rotational inertia once detached from hinge (pitches cleanly ~80-115 deg to street!)
            sec.angularVel = Math.min(sec.angularVel * 0.62, 0.92);
            sec.phase = 2;
          }
        } else if (sec.phase === 2) {
          // Stage 2: Real 3D Free-Fall under `g = 18.0 m/s²` + Controlled Forward Pitch Tumble!
          sec.vy -= SECTION_GRAVITY * safeDt;
          sec.pos.x += sec.vx * safeDt;
          sec.pos.y += sec.vy * safeDt;
          sec.pos.z += sec.vz * safeDt;
          sec.angularVel *= Math.exp(-safeDt * 0.35);
          sec.tiltAngle += sec.angularVel * safeDt;
          sec.hingeQuat.setFromAxisAngle(sec.hingeAxis, sec.tiltAngle);

          sec.mesh.position.copy(sec.pos);
          sec.mesh.quaternion.multiplyQuaternions(sec.hingeQuat, sec.baseQuat);

          if (sec.emitAccum >= 0.09) {
            sec.emitAccum = 0.0;
            const sh = 0.78 + rng() * 0.22;
            spawnSmokePuff(
              sec.pos.x + (rng() - 0.5) * sec.halfW,
              sec.pos.y,
              sec.pos.z + (rng() - 0.5) * sec.halfD,
              sec.vx * 0.25 + (rng() - 0.5) * 3.0,
              1.2 + rng() * 2.8,
              sec.vz * 0.25 + (rng() - 0.5) * 3.0,
              4.0 + rng() * 2.5,
              18.0 + rng() * 12.0,
              0.52,
              lerp(0.75, sec.r01, 0.35) * sh,
              lerp(0.73, sec.g01, 0.35) * sh,
              lerp(0.70, sec.b01, 0.35) * sh,
              3.5 + rng() * 1.8
            );
          }

          // Exact OBB lowest-corner world Y test -> Stage 3 Street Impact Shatter!
          _mat4.makeRotationFromQuaternion(sec.mesh.quaternion);
          const me = _mat4.elements;
          const vertHalf =
            Math.abs(me[1]) * sec.halfW +
            Math.abs(me[5]) * sec.halfH +
            Math.abs(me[9]) * sec.halfD;
          const lowestY = sec.pos.y - vertHalf;
          const terrY = safeSampleTerrain(sec.pos.x, sec.pos.z, sec.baseY);
          if (lowestY <= terrY + 1.0 || sec.age >= 9.0) {
            shatterFallingSection(sec, false);
          }
        }
      }
    }

    if (uniformsDirty) {
      syncBuildingUniforms();
    }

    // 4) Step DC #1 Faceted Concrete/Stone Crumble Chunks (settle cleanly into low-profile <= 0.72m rubble!)
    if (activeChunks > 0) {
      for (let i = 0; i < activeChunks; i++) {
        chAge[i] += safeDt;
        if (chSettled[i]) continue;

        chVy[i] -= GRAVITY_CHUNK * safeDt;
        chX[i] += chVx[i] * safeDt;
        chY[i] += chVy[i] * safeDt;
        chZ[i] += chVz[i] * safeDt;
        chRx[i] += chAvx[i] * safeDt;
        chRy[i] += chAvy[i] * safeDt;
        chRz[i] += chAvz[i] * safeDt;

        const rsNow = rubbleFields.length > 0 ? sampleRubbleHeight(chX[i], chZ[i]) : NO_RUBBLE;
        const baseSurfY = rsNow.onRubble ? rsNow.y : chGroundY[i] + 0.14;
        const halfH = chSy[i] * 0.5;
        const gy = Math.max(
          chGroundY[i] - halfH * 0.10,
          Math.min(baseSurfY + 0.08 - halfH, chGroundY[i] + MAX_SETTLED_CHUNK_TOP_M - halfH)
        );

        if (chY[i] <= gy) {
          chY[i] = gy;
          if (Math.abs(chVy[i]) > 2.2) {
            chVy[i] = -chVy[i] * 0.24;
            chVx[i] *= 0.52;
            chVz[i] *= 0.52;
            chAvx[i] *= 0.44;
            chAvy[i] *= 0.48;
            chAvz[i] *= 0.44;
            chGroundY[i] = safeSampleTerrain(chX[i], chZ[i], chGroundY[i]);
          } else {
            const damp = Math.exp(-safeDt * 9.0);
            chVx[i] *= damp;
            chVz[i] *= damp;
            chAvx[i] *= damp;
            chAvy[i] *= damp;
            chAvz[i] *= damp;
            chRx[i] *= Math.exp(-safeDt * 7.5);
            chRz[i] *= Math.exp(-safeDt * 7.5);
            chVy[i] = 0.0;
            if (chVx[i] * chVx[i] + chVz[i] * chVz[i] < 0.07) {
              chSettled[i] = 1;
              chRx[i] = clamp(chRx[i], -0.22, 0.22);
              chRz[i] = clamp(chRz[i], -0.22, 0.22);
              chGroundY[i] = safeSampleTerrain(chX[i], chZ[i], chGroundY[i]);
              if (!chRubbleDone[i]) {
                chRubbleDone[i] = 1;
                if (chBin[i] > 0) depositSettledChunkToRubble(chBin[i], chX[i], chZ[i], chSy[i]);
              }
              const rsFinal = rubbleFields.length > 0 ? sampleRubbleHeight(chX[i], chZ[i]) : NO_RUBBLE;
              const finalSurfY = rsFinal.onRubble ? rsFinal.y : chGroundY[i] + 0.14;
              const rotHalfV =
                0.5 *
                (chSy[i] * Math.abs(Math.cos(chRx[i]) * Math.cos(chRz[i])) +
                  chSx[i] * Math.abs(Math.sin(chRz[i])) +
                  chSz[i] * Math.abs(Math.sin(chRx[i])));
              chY[i] = Math.max(
                chGroundY[i] - rotHalfV * 0.10,
                Math.min(finalSurfY + 0.08 - rotHalfV, chGroundY[i] + MAX_SETTLED_CHUNK_TOP_M - rotHalfV)
              );
            }
          }
        }

        _pos.set(chX[i], chY[i], chZ[i]);
        _euler.set(chRx[i], chRy[i], chRz[i]);
        _quat.setFromEuler(_euler);
        _scale.set(chSx[i], chSy[i], chSz[i]);
        _mat4.compose(_pos, _quat, _scale);
        chunkMesh.setMatrixAt(i, _mat4);
        chunkMatrixDirty = true;
      }
      flushChunkMeshUpdates();
    }

    // 5) Step DC #2 Dense Particle Disintegration Cloud (glass shards, concrete dust grains & sparks)
    if (activeParticles > 0) {
      for (let i = activeParticles - 1; i >= 0; i--) {
        ptLife[i] -= safeDt;
        if (ptLife[i] <= 0.0) {
          const last = --activeParticles;
          if (i !== last) {
            ptX[i] = ptX[last]; ptY[i] = ptY[last]; ptZ[i] = ptZ[last];
            ptVx[i] = ptVx[last]; ptVy[i] = ptVy[last]; ptVz[i] = ptVz[last];
            ptRx[i] = ptRx[last]; ptRy[i] = ptRy[last]; ptRz[i] = ptRz[last];
            ptAvx[i] = ptAvx[last]; ptAvy[i] = ptAvy[last]; ptAvz[i] = ptAvz[last];
            ptSx[i] = ptSx[last]; ptSy[i] = ptSy[last]; ptSz[i] = ptSz[last];
            ptLife[i] = ptLife[last]; ptMaxLife[i] = ptMaxLife[last];
            ptGroundY[i] = ptGroundY[last]; ptDrag[i] = ptDrag[last];
            ptGravScale[i] = ptGravScale[last]; ptSettled[i] = ptSettled[last];
            ptCr[i] = ptCr[last]; ptCg[i] = ptCg[last]; ptCb[i] = ptCb[last];
            _col.setRGB(ptCr[i], ptCg[i], ptCb[i]);
            particleMesh.setColorAt(i, _col);
            particleColorDirty = true;
          }
          continue;
        }

        if (!ptSettled[i]) {
          const dFactor = Math.exp(-safeDt * ptDrag[i]);
          ptVy[i] -= GRAVITY_PARTICLE * ptGravScale[i] * safeDt;
          ptVx[i] *= dFactor;
          ptVz[i] *= dFactor;
          ptX[i] += ptVx[i] * safeDt;
          ptY[i] += ptVy[i] * safeDt;
          ptZ[i] += ptVz[i] * safeDt;
          ptRx[i] += ptAvx[i] * safeDt;
          ptRy[i] += ptAvy[i] * safeDt;
          ptRz[i] += ptAvz[i] * safeDt;

          if (ptY[i] <= ptGroundY[i]) {
            ptY[i] = ptGroundY[i];
            if (Math.abs(ptVy[i]) > 1.8) {
              ptVy[i] = -ptVy[i] * 0.28;
              ptVx[i] *= 0.54;
              ptVz[i] *= 0.54;
              ptAvx[i] *= 0.52;
              ptAvy[i] *= 0.52;
              ptAvz[i] *= 0.52;
            } else {
              ptSettled[i] = 1;
              ptVx[i] = 0; ptVy[i] = 0; ptVz[i] = 0;
            }
          }
        }

        const fadeScale = clamp01(ptLife[i] / 0.45);
        _pos.set(ptX[i], ptY[i], ptZ[i]);
        _euler.set(ptRx[i], ptRy[i], ptRz[i]);
        _quat.setFromEuler(_euler);
        _scale.set(ptSx[i] * fadeScale, ptSy[i] * fadeScale, ptSz[i] * fadeScale);
        _mat4.compose(_pos, _quat, _scale);
        particleMesh.setMatrixAt(i, _mat4);
        particleMatrixDirty = true;
      }

      particleMesh.count = activeParticles;
      particleMesh.visible = activeParticles > 0;
      flushParticleMeshUpdates();
    }

    // 6) Step DC #3 Volumetric Plasma Fireballs, Dual Shockwave Rings, Curved Spark Trails & Transient Flash Light
    localFxClock += safeDt;
    fxShaderUniforms.uFxTime.value = localFxClock;

    if (blastFlashActive) {
      blastFlashAge += safeDt;
      if (blastFlashAge >= blastFlashDur) {
        blastFlashLight.intensity = 0.0;
        blastFlashActive = false;
      } else {
        const lt = clamp01(blastFlashAge / blastFlashDur);
        const lFade = Math.pow(1.0 - lt, 2.2);
        blastFlashLight.intensity = blastFlashPeak * lFade;
        blastFlashLight.color.setRGB(
          1.0,
          lerp(0.94, 0.34, lt),
          lerp(0.76, 0.04, Math.min(1.0, lt * 1.45))
        );
      }
    }

    if (activeExplosionFx > 0) {
      const refCamX = hasCamPos ? lastCamX : 0;
      const refCamY = hasCamPos ? lastCamY : 40;
      const refCamZ = hasCamPos ? lastCamZ : 60;
      _camPosVec.set(refCamX, refCamY, refCamZ);
      const sparkDrag = Math.exp(-safeDt * 1.15);

      for (let i = activeExplosionFx - 1; i >= 0; i--) {
        fAge[i] += safeDt;
        if (fAge[i] >= fMaxAge[i]) {
          const last = --activeExplosionFx;
          if (i !== last) {
            fKind[i] = fKind[last];
            fxKindAttrArr[i] = fxKindAttrArr[last];
            fX[i] = fX[last]; fY[i] = fY[last]; fZ[i] = fZ[last];
            fVx[i] = fVx[last]; fVy[i] = fVy[last]; fVz[i] = fVz[last];
            fNx[i] = fNx[last]; fNy[i] = fNy[last]; fNz[i] = fNz[last];
            fSize0[i] = fSize0[last]; fSize1[i] = fSize1[last];
            fAge[i] = fAge[last]; fMaxAge[i] = fMaxAge[last];
            fCr[i] = fCr[last]; fCg[i] = fCg[last]; fCb[i] = fCb[last];
            fSeed[i] = fSeed[last];
            fGroundY[i] = fGroundY[last];
            const dst3 = i * 3;
            const src3 = last * 3;
            fxLifeSeedArr[dst3] = fxLifeSeedArr[src3];
            fxLifeSeedArr[dst3 + 1] = fxLifeSeedArr[src3 + 1];
            fxLifeSeedArr[dst3 + 2] = fxLifeSeedArr[src3 + 2];
          }
          continue;
        }

        const t = clamp01(fAge[i] / fMaxAge[i]);
        const kind = fKind[i];
        const o3 = i * 3;
        fxLifeSeedArr[o3] = t;
        fxLifeSeedArr[o3 + 1] = fSeed[i];
        fxLifeSeedArr[o3 + 2] = 1.0;

        if (kind === 0) {
          fX[i] += fVx[i] * safeDt;
          fY[i] += fVy[i] * safeDt;
          fZ[i] += fVz[i] * safeDt;
          fVx[i] *= Math.exp(-safeDt * 2.8);
          fVz[i] *= Math.exp(-safeDt * 2.8);
          fVy[i] += 1.8 * safeDt; // Buoyant thermal rise!

          const sz = lerp(fSize0[i], fSize1[i], Math.pow(t, 0.52));
          computeBillboardBasis(_camPosVec, fX[i], fY[i], fZ[i]);
          _mat4.makeBasis(_camRight, _camUp, _camFwd);
          _mat4.scale(_scale.set(sz, sz, 1.0));
          _mat4.setPosition(fX[i], fY[i], fZ[i]);
          explosionFxMesh.setMatrixAt(i, _mat4);

          fxLifeSeedArr[o3 + 2] = 1.28;
          _col.setRGB(1.0, 1.0, 1.0);
          explosionFxMesh.setColorAt(i, _col);
        } else if (kind === 1) {
          fVy[i] -= GRAVITY_SPARK * 1.18 * safeDt;
          fVx[i] *= sparkDrag;
          fVz[i] *= sparkDrag;
          fX[i] += fVx[i] * safeDt;
          fY[i] += fVy[i] * safeDt;
          fZ[i] += fVz[i] * safeDt;

          // Street-surface spark skitter bounce!
          const gFloor = fGroundY[i] + 0.06;
          if (fY[i] < gFloor) {
            fY[i] = gFloor;
            fVy[i] = Math.abs(fVy[i]) * 0.44 + 0.7;
            fVx[i] *= 0.76;
            fVz[i] *= 0.76;
          }

          _fxUp.set(fVx[i], fVy[i], fVz[i]);
          const spd = _fxUp.length();
          if (spd > 1e-3) _fxUp.multiplyScalar(1.0 / spd);
          else _fxUp.set(0, 1, 0);

          _fxFwd.set(refCamX - fX[i], refCamY - fY[i], refCamZ - fZ[i]).normalize();
          _fxRight.crossVectors(_fxUp, _fxFwd);
          if (_fxRight.lengthSq() < 1e-5) _fxRight.copy(_worldRightFallback);
          else _fxRight.normalize();
          _fxFwd.crossVectors(_fxRight, _fxUp).normalize();

          const fade = 1.0 - t * t;
          const w = fSize0[i] * (0.48 + 0.52 * fade);
          const len = clamp(fSize1[i] * (0.45 + spd * 0.072) * (0.45 + 0.55 * fade), 0.28, 4.4);
          _mat4.makeBasis(_fxRight, _fxUp, _fxFwd);
          _mat4.scale(_scale.set(w, len, 1.0));
          _mat4.setPosition(fX[i], fY[i], fZ[i]);
          explosionFxMesh.setMatrixAt(i, _mat4);

          _col.setRGB(
            fCr[i] * fade * 1.85,
            fCg[i] * fade * (1.18 - 0.62 * t),
            fCb[i] * fade * Math.max(0.0, 1.0 - 1.25 * t)
          );
          explosionFxMesh.setColorAt(i, _col);
        } else {
          fY[i] += fVy[i] * safeDt;
          const expandT = 1.0 - Math.pow(1.0 - t, 2.6);
          const sz = lerp(fSize0[i], fSize1[i], expandT);
          const fade = Math.pow(1.0 - t, 1.55);
          if (kind === 3) {
            computePlaneBasisFromNormal(0, 1, 0);
          } else {
            computePlaneBasisFromNormal(fNx[i], fNy[i], fNz[i]);
          }
          _mat4.makeBasis(_fxRight, _fxUp, _fxFwd);
          _mat4.scale(_scale.set(sz, sz, 1.0));
          _mat4.setPosition(fX[i], fY[i], fZ[i]);
          explosionFxMesh.setMatrixAt(i, _mat4);

          _col.setRGB(
            fCr[i] * fade * 1.65,
            fCg[i] * fade * (1.22 - 0.35 * t),
            fCb[i] * fade * (0.98 - 0.45 * t)
          );
          explosionFxMesh.setColorAt(i, _col);
        }
      }

      explosionFxMesh.count = activeExplosionFx;
      explosionFxMesh.visible = activeExplosionFx > 0;
      if (activeExplosionFx > 0) {
        explosionFxMesh.instanceMatrix.needsUpdate = true;
        fxKindAttr.needsUpdate = true;
        fxLifeSeedAttr.needsUpdate = true;
        if (explosionFxMesh.instanceColor) explosionFxMesh.instanceColor.needsUpdate = true;
      }
    }

    // 7) Step DC #4 Sunlit Concrete Dust & Pyroclastic Smoke Plumes
    if (activeSmoke > 0) {
      const nf = clamp01(Number.isFinite(nightFactor) ? nightFactor : 0);
      const dayMask = 1.0 - nf;
      const sunR = sunColor && Number.isFinite(sunColor.r) ? sunColor.r : 1.0;
      const sunG = sunColor && Number.isFinite(sunColor.g) ? sunColor.g : 0.90;
      const sunB = sunColor && Number.isFinite(sunColor.b) ? sunColor.b : 0.78;
      const skyR = skyTint && Number.isFinite(skyTint.r) ? skyTint.r : 0.62;
      const skyG = skyTint && Number.isFinite(skyTint.g) ? skyTint.g : 0.72;
      const skyB = skyTint && Number.isFinite(skyTint.b) ? skyTint.b : 0.88;

      const litR = lerp(0.20 + 0.08 * skyR, clamp(sunR * 0.64 + skyR * 0.32 + 0.16, 0.3, 1.18), dayMask);
      const litG = lerp(0.18 + 0.09 * skyG, clamp(sunG * 0.62 + skyG * 0.34 + 0.16, 0.3, 1.12), dayMask);
      const litB = lerp(0.22 + 0.10 * skyB, clamp(sunB * 0.56 + skyB * 0.38 + 0.16, 0.3, 1.15), dayMask);

      const refCamX = hasCamPos ? lastCamX : 0;
      const refCamY = hasCamPos ? lastCamY : 40;
      const refCamZ = hasCamPos ? lastCamZ : 60;
      _camPosVec.set(refCamX, refCamY, refCamZ);

      const horizDrag = Math.exp(-safeDt * 0.45);
      const windX = Math.sin(elapsed * 0.16) * 0.9;
      const windZ = Math.cos(elapsed * 0.13) * 0.7;

      for (let i = activeSmoke - 1; i >= 0; i--) {
        pAge[i] += safeDt;
        if (pAge[i] >= pMaxAge[i]) {
          const last = --activeSmoke;
          if (i !== last) {
            pX[i] = pX[last]; pY[i] = pY[last]; pZ[i] = pZ[last];
            pVx[i] = pVx[last]; pVy[i] = pVy[last]; pVz[i] = pVz[last];
            pSize0[i] = pSize0[last]; pSize1[i] = pSize1[last];
            pRot[i] = pRot[last]; pRotVel[i] = pRotVel[last];
            pAge[i] = pAge[last]; pMaxAge[i] = pMaxAge[last];
            pPeakAlpha[i] = pPeakAlpha[last];
            pBaseR[i] = pBaseR[last]; pBaseG[i] = pBaseG[last]; pBaseB[i] = pBaseB[last];
            pEmberHot[i] = pEmberHot[last];
          }
          continue;
        }

        const t = clamp01(pAge[i] / pMaxAge[i]);
        pVx[i] = pVx[i] * horizDrag + windX * safeDt;
        pVz[i] = pVz[i] * horizDrag + windZ * safeDt;
        pVy[i] = pVy[i] * Math.exp(-safeDt * 0.28) + 0.48 * safeDt;
        pX[i] += pVx[i] * safeDt;
        pY[i] += pVy[i] * safeDt;
        pZ[i] += pVz[i] * safeDt;
        pRot[i] += pRotVel[i] * safeDt;

        const growT = 1.0 - Math.pow(1.0 - t, 2.2);
        const sz = lerp(pSize0[i], pSize1[i], growT);
        const fadeIn = clamp01(t / 0.08);
        const fadeOut = clamp01(1.0 - Math.max(0.0, (t - 0.28) / 0.72));
        smokeAlphaArr[i] = pPeakAlpha[i] * fadeIn * fadeOut * fadeOut;

        computeBillboardBasis(_camPosVec, pX[i], pY[i], pZ[i]);
        const cRot = Math.cos(pRot[i]);
        const sRot = Math.sin(pRot[i]);
        _fxRight.set(
          _camRight.x * cRot + _camUp.x * sRot,
          _camRight.y * cRot + _camUp.y * sRot,
          _camRight.z * cRot + _camUp.z * sRot
        );
        _fxUp.set(
          -_camRight.x * sRot + _camUp.x * cRot,
          -_camRight.y * sRot + _camUp.y * cRot,
          -_camRight.z * sRot + _camUp.z * cRot
        );

        _mat4.makeBasis(_fxRight, _fxUp, _camFwd);
        _mat4.scale(_scale.set(sz, sz, 1.0));
        _mat4.setPosition(pX[i], pY[i], pZ[i]);
        smokeMesh.setMatrixAt(i, _mat4);

        const hotGlow = pEmberHot[i] * clamp01(1.0 - pAge[i] / 0.88);
        smokeEmberArr[i] = hotGlow;
        _col.setRGB(
          clamp01(pBaseR[i] * litR + hotGlow * 0.72),
          clamp01(pBaseG[i] * litG + hotGlow * 0.24),
          clamp01(pBaseB[i] * litB + hotGlow * 0.04)
        );
        smokeMesh.setColorAt(i, _col);
      }

      smokeMesh.count = activeSmoke;
      smokeMesh.visible = activeSmoke > 0;
      if (activeSmoke > 0) {
        smokeMesh.instanceMatrix.needsUpdate = true;
        smokeAlphaAttr.needsUpdate = true;
        smokeEmberAttr.needsUpdate = true;
        if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // --------------------------------------------------------------------------
  // I. BOOT HDR PSO PRE-WARMUP (0ms COLD-DETONATION & SECTIONAL COLLAPSE HITCH!)
  // --------------------------------------------------------------------------

  function setWarmup(active, camera = null) {
    const on = Boolean(active);
    if (on) {
      isWarmupActive = true;
      let wx = 0;
      let wy = 10;
      let wz = -15;
      if (camera && camera.position) {
        if (typeof camera.getWorldDirection === "function") {
          camera.getWorldDirection(_warmDir);
        } else {
          _warmDir.set(0, 0, -1);
        }
        wx = camera.position.x + _warmDir.x * 15.0;
        wy = camera.position.y + _warmDir.y * 15.0;
        wz = camera.position.z + _warmDir.z * 15.0;
      }

      _pos.set(wx, wy, wz);
      _quat.identity();
      _scale.set(0.02, 0.02, 0.02);
      _mat4.compose(_pos, _quat, _scale);

      chunkMesh.visible = true;
      chunkMesh.count = Math.max(1, activeChunks);
      if (activeChunks === 0) {
        chunkMesh.setMatrixAt(0, _mat4);
        chunkMesh.setColorAt(0, _whiteCol);
      }
      chunkMesh.instanceMatrix.needsUpdate = true;
      if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;

      particleMesh.visible = true;
      particleMesh.count = Math.max(1, activeParticles);
      if (activeParticles === 0) {
        particleMesh.setMatrixAt(0, _mat4);
        particleMesh.setColorAt(0, _whiteCol);
      }
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

      explosionFxMesh.visible = true;
      explosionFxMesh.count = Math.max(1, activeExplosionFx);
      if (activeExplosionFx === 0) {
        fxKindAttrArr[0] = 0.0;
        fxLifeSeedArr[0] = 0.2;
        fxLifeSeedArr[1] = 0.5;
        fxLifeSeedArr[2] = 1.0;
        explosionFxMesh.setMatrixAt(0, _mat4);
        explosionFxMesh.setColorAt(0, _whiteCol);
      }
      explosionFxMesh.instanceMatrix.needsUpdate = true;
      fxKindAttr.needsUpdate = true;
      fxLifeSeedAttr.needsUpdate = true;
      if (explosionFxMesh.instanceColor) explosionFxMesh.instanceColor.needsUpdate = true;

      smokeMesh.visible = true;
      smokeMesh.count = Math.max(1, activeSmoke);
      if (activeSmoke === 0) {
        smokeAlphaArr[0] = 0.5;
        smokeEmberArr[0] = 0.4;
        smokeMesh.setMatrixAt(0, _mat4);
        smokeMesh.setColorAt(0, _whiteCol);
      }
      smokeMesh.instanceMatrix.needsUpdate = true;
      smokeAlphaAttr.needsUpdate = true;
      smokeEmberAttr.needsUpdate = true;
      if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;

      // Pre-warm pooled mesh-sliced cross-section slab PSO (`0ms` cold waist-cut hitch!)
      if (activeCrossSectionVerts === 0) {
        ensureCrossSectionCapacity(3);
        csPosArr[0] = wx; csPosArr[1] = wy; csPosArr[2] = wz;
        csPosArr[3] = wx + 0.01; csPosArr[4] = wy; csPosArr[5] = wz;
        csPosArr[6] = wx; csPosArr[7] = wy; csPosArr[8] = wz + 0.01;
        csNrmArr[0] = 0; csNrmArr[1] = 1; csNrmArr[2] = 0;
        csNrmArr[3] = 0; csNrmArr[4] = 1; csNrmArr[5] = 0;
        csNrmArr[6] = 0; csNrmArr[7] = 1; csNrmArr[8] = 0;
        csUvArr[0] = 0; csUvArr[1] = 0;
        csUvArr[2] = 0.01; csUvArr[3] = 0;
        csUvArr[4] = 0; csUvArr[5] = 0.01;
        csColArr[0] = SLAB_LIGHT_COL.r; csColArr[1] = SLAB_LIGHT_COL.g; csColArr[2] = SLAB_LIGHT_COL.b;
        csColArr[3] = SLAB_LIGHT_COL.r; csColArr[4] = SLAB_LIGHT_COL.g; csColArr[5] = SLAB_LIGHT_COL.b;
        csColArr[6] = SLAB_LIGHT_COL.r; csColArr[7] = SLAB_LIGHT_COL.g; csColArr[8] = SLAB_LIGHT_COL.b;
        crossSectionGeo.setDrawRange(0, 3);
        csPosAttr.needsUpdate = true;
        csNrmAttr.needsUpdate = true;
        csUvAttr.needsUpdate = true;
        csColAttr.needsUpdate = true;
      }
      crossSectionMesh.visible = true;

      // Pre-warm pooled falling-section PBR mesh PSO (`0ms` cold mid-floor collapse hitch!)
      const warmSec = fallingSections[0];
      if (!warmSec.active) {
        populateFallingSectionGeometry(warmSec, 1.0, 1.0, 10.0, 18.0, 0.0, 30.0, 3, 0.65, 0.62, 0.58, 0.5, true);
        warmSec.mesh.position.set(wx, wy, wz);
        warmSec.mesh.quaternion.identity();
        warmSec.mesh.scale.set(0.01, 0.01, 0.01);
        warmSec.mesh.visible = true;
      }

      group.visible = true;
    } else {
      isWarmupActive = false;

      if (activeChunks === 0) {
        chunkMesh.setMatrixAt(0, _zeroMat4);
        chunkMesh.instanceMatrix.needsUpdate = true;
      }
      chunkMesh.count = activeChunks;
      chunkMesh.visible = activeChunks > 0;

      if (activeParticles === 0) {
        particleMesh.setMatrixAt(0, _zeroMat4);
        particleMesh.instanceMatrix.needsUpdate = true;
      }
      particleMesh.count = activeParticles;
      particleMesh.visible = activeParticles > 0;

      explosionFxMesh.count = activeExplosionFx;
      explosionFxMesh.visible = activeExplosionFx > 0;

      if (activeSmoke === 0) {
        smokeAlphaArr[0] = 0.0;
        smokeEmberArr[0] = 0.0;
        smokeAlphaAttr.needsUpdate = true;
        smokeEmberAttr.needsUpdate = true;
      }
      smokeMesh.count = activeSmoke;
      smokeMesh.visible = activeSmoke > 0;

      crossSectionGeo.setDrawRange(0, activeCrossSectionVerts);
      crossSectionMesh.visible = activeCrossSectionVerts > 0;

      const warmSec = fallingSections[0];
      if (!warmSec.active) {
        warmSec.mesh.scale.set(1, 1, 1);
        warmSec.mesh.visible = false;
      }
    }
  }

  function getStats() {
    let damagedCount = 0;
    let collapsedCount = 0;
    for (let i = 0; i < bldgCount; i++) {
      if (bStage[i] === 3) collapsedCount++;
      else if (bStage[i] > 0) damagedCount++;
    }

    let topplingBuildings = 0;
    let sectionCollapsedBuildings = 0;
    for (let i = 0; i < collapseSlots.length; i++) {
      const s = collapseSlots[i];
      if (s.state === "toppling") topplingBuildings++;
      if (s.cutActive && s.baseIntact) sectionCollapsedBuildings++;
    }

    let activeFallingSectionsCount = 0;
    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      if (fallingSections[s].mesh.visible) activeFallingSectionsCount++;
    }

    let settledChunks = 0;
    let airborneChunks = 0;
    let maxSettledChunkHeightAboveTerrain = 0.0;
    for (let i = 0; i < activeChunks; i++) {
      if (chSettled[i]) {
        settledChunks++;
        const topAbove = (chY[i] + chSy[i] * 0.5) - chGroundY[i];
        if (topAbove > maxSettledChunkHeightAboveTerrain) maxSettledChunkHeightAboveTerrain = topAbove;
      } else {
        airborneChunks++;
      }
    }

    const vfxDrawCalls =
      (chunkMesh.visible ? 1 : 0) +
      (particleMesh.visible ? 1 : 0) +
      (explosionFxMesh.visible ? 1 : 0) +
      (smokeMesh.visible ? 1 : 0);

    const activeDrawCalls =
      vfxDrawCalls +
      (crossSectionMesh.visible ? 1 : 0) +
      activeFallingSectionsCount;

    return {
      loadedBuildings: loadedChunkBuildings,
      heroLandmarks: heroCount,
      totalIndexed: bldgCount,
      damagedBuildings: damagedCount,
      voxelizedBuildings: 0,
      topplingBuildings,
      sectionCollapsedBuildings,
      collapsedBuildings: collapsedCount,
      destroyed: damagedCount + collapsedCount,
      activeCraters: craters.length,
      activeBreachHoles: 0,
      activeCrumbleEmitters: crumbleEmitters.length,
      activeCollapseSlots: Math.min(collapseSlots.length, MAX_COLLAPSE_SLOTS),
      activeCrumbleChunks: activeChunks,
      settledChunks,
      airborneChunks,
      maxSettledChunkHeightAboveTerrain,
      activeParticleCrumble: activeParticles,
      activeExplosionFx,
      activeSmoke,
      activeSectionCaps: activeCrossSections,
      activeCrossSections,
      activeStumpBoxes: 0,
      activeFallingSections: activeFallingSectionsCount,
      activeBreachRebar: 0,
      floatingGirders: 0,
      // Backward-compatible telemetry aliases
      activeVoxels: activeChunks,
      standingVoxels: 0,
      flyingVoxels: activeChunks,
      airborneVoxels: airborneChunks,
      settledVoxels: settledChunks,
      activeShrapnel: activeParticles,
      activeGirders: 0,
      activeGlass: activeParticles,
      activeDebris: activeChunks,
      activeFlashes: activeExplosionFx,
      activeDust: activeSmoke,
      activeRuins: rubbleFields.length,
      vfxDrawCalls,
      totalDrawCalls: group.children.length,
      activeDrawCalls,
      isIdle:
        activeDrawCalls === 0 &&
        craters.length === 0 &&
        collapseSlots.length === 0 &&
        rubbleFields.length === 0 &&
        crumbleEmitters.length === 0 &&
        activeFallingSectionsCount === 0,
    };
  }

  function dispose() {
    eventListeners.clear();
    buildingStates.length = 0;
    buildingStateByBin.clear();
    collapseSlots.length = 0;
    rubbleFields.length = 0;
    rubbleFieldByBin.clear();
    craters.length = 0;
    crumbleEmitters.length = 0;
    toppledAwardedKeys.clear();
    blastFlashAge = blastFlashDur;
    blastFlashActive = false;
    blastFlashLight.intensity = 0.0;

    chunkAlbedoMap.dispose();
    chunkBumpMap.dispose();
    chunkGeo.dispose();
    chunkMat.dispose();
    chunkMesh.dispose();

    particleGeo.dispose();
    particleMat.dispose();
    particleMesh.dispose();

    fxGeo.dispose();
    fxMat.dispose();
    explosionFxMesh.dispose();

    smokeTex.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    smokeMesh.dispose();

    crossSectionFloorTex.dispose();
    crossSectionGeo.dispose();
    crossSectionMat.dispose();

    for (let s = 0; s < MAX_FALLING_SECTIONS; s++) {
      fallingSections[s].geo.dispose();
    }
    if (fallingSectionMat) fallingSectionMat.dispose();
  }

  if (options.heroSystem) {
    const hs = options.heroSystem;
    const records =
      hs.landmarks ||
      hs.heroBounds ||
      (hs.group && hs.group.userData && hs.group.userData.landmarks) ||
      null;
    if (records) registerHeroLandmarks(records, hs.group || null);
  }

  return {
    group,
    loadDestructData,
    loadDestructBuffer,
    registerHeroLandmarks,
    setBuildingMaterial,
    setOnChunkDamaged,
    setBuildingChunkMeshes,
    setStreetSystem,
    getCrossSectionOverhangAudit,
    findBuildingAt,
    damageAtPoint,
    collapseBuilding,
    isPointInBreachHole,
    raycastBuildings,
    raycastVoxelBuildings,
    isPointInVoxelizedFootprint,
    isPointInCollapsedFootprint,
    sampleRubbleHeight,
    getRoadBlockers,
    isRoadBlocked,
    clearRubbleAt,
    restoreBuilding,
    restoreAll,
    getBuildingState,
    getDestroyedBuildings,
    onBuildingEvent,
    setOnBuildingToppled,
    triggerBlastFlash,
    update,
    setWarmup,
    getStats,
    dispose,
  };
}

export default createBuildingDestructionSystem;
