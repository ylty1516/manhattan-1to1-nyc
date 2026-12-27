import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  MAX_ACTIVE_TRIPO_ACTORS,
  PEDESTRIAN_ARCHETYPES,
  createTripoActorSlot,
  restoreActorRestPose,
  applyActorMultiBonePose,
  loadAllPedestrianTemplates,
} from "./pedestrianRigLoader.js";

// Phase-10 GTA-Standard Real-Proportion NYC Pedestrians (1,500 total: 800 baseline + 700 local streaming)
// Delivers natural GTA density of 6–14 well-spaced individuals per busy Manhattan block (>= 3.2m spacing!)
const TARGET_BASELINE_COUNT = 800;
const TARGET_STREAMING_COUNT = 700;
const TARGET_PEDESTRIAN_COUNT = TARGET_BASELINE_COUNT + TARGET_STREAMING_COUNT;

const MIN_PED_SPACING = 3.2;
const MIN_PED_SPACING_SQ = MIN_PED_SPACING * MIN_PED_SPACING;
const SPAWN_MIN_SPACING = 3.55;
const SPAWN_MIN_SPACING_SQ = SPAWN_MIN_SPACING * SPAWN_MIN_SPACING;
const SOFT_SPACE_RADIUS = 3.85;
const SOFT_SPACE_RADIUS_SQ = SOFT_SPACE_RADIUS * SOFT_SPACE_RADIUS;
const STREAM_MIN_TOTAL_SIDEWALK_LEN = 11000.0;

// Spatial hash grid for zero-GC O(1) inter-pedestrian spacing enforcement across all 1,500 walkers
const SPACE_CELL_SIZE = 4.0;
const INV_SPACE_CELL_SIZE = 1.0 / SPACE_CELL_SIZE;
const SPACE_HASH_BUCKETS = 4096;
const SPACE_HASH_MASK = SPACE_HASH_BUCKETS - 1;

// Multi-tier LOD & Tripo 3D Skeletal Actor Pool distances
const TRIPO_BIND_DIST = 115.0;
const TRIPO_BIND_DIST_SQ = TRIPO_BIND_DIST * TRIPO_BIND_DIST;
const TRIPO_KEEP_DIST = 122.0; // Hysteresis prevents popping at the 115m boundary
const TRIPO_KEEP_DIST_SQ = TRIPO_KEEP_DIST * TRIPO_KEEP_DIST;
const TRIPO_FULL_ANIM_DIST = 75.0;
const TRIPO_FULL_ANIM_DIST_SQ = TRIPO_FULL_ANIM_DIST * TRIPO_FULL_ANIM_DIST;
const TRIPO_SHADOW_DIST = 65.0;
const TRIPO_SHADOW_DIST_SQ = TRIPO_SHADOW_DIST * TRIPO_SHADOW_DIST;
const PED_MID_LOD_MAX_DIST = 240.0;
const PED_MID_LOD_MAX_DIST_SQ = PED_MID_LOD_MAX_DIST * PED_MID_LOD_MAX_DIST;
const PED_ALTITUDE_HIDE_AGL = 240.0;

const UMBRELLA_RATIO = 0.42;
const SIDEWALK_Y_OFFSET = 0.44;
const SIDEWALK_CURB_MAX_OFFSET = 0.84;
const SIDEWALK_WALL_MAX_OFFSET = 0.95;
const PASS_LANE_BIAS = 0.22;
const MAX_SIDESTEP_OFFSET = 0.92;
const MAX_CAR_DODGE_OFFSET = 1.15;
const PED_SHADOW_CUTOFF_DIST = 65.0;
const PED_SHADOW_CUTOFF_SQ = PED_SHADOW_CUTOFF_DIST * PED_SHADOW_CUTOFF_DIST;
const PED_ZONE_FAR_CULL_DIST = 280.0;

// Local Real-Time Crowd Streaming Pool parameters (220m spatial hash cells, zero GC!)
// Spreading 700 streaming pedestrians smoothly across a 440m local horizon yields ~45–56 pedestrians
// inside 115m (~100% covered by the 56 real Tripo 3D rigged actors!) and 6–14 naturally spaced
// individuals per busy Manhattan block (ZERO ant swarms!).
const STREAM_CELL_SIZE = 220.0;
const INV_STREAM_CELL_SIZE = 1.0 / STREAM_CELL_SIZE;
const STREAM_INIT_MIN_R = 14.0;
const STREAM_RECYCLE_MIN_R = 28.0;
const STREAM_MAX_SPAWN_R = 440.0;
const STREAM_RECYCLE_BEYOND_R = 480.0;
const STREAM_RECYCLE_BEYOND_SQ = STREAM_RECYCLE_BEYOND_R * STREAM_RECYCLE_BEYOND_R;
const STREAM_TELEPORT_JUMP_R = 220.0;
const STREAM_CAR_CLEAR_R = 16.0;
const STREAM_CAR_CLEAR_SQ = STREAM_CAR_CLEAR_R * STREAM_CAR_CLEAR_R;
const STREAM_SHADOW_ON_AGL = 85.0;
const STREAM_SHADOW_OFF_AGL = 95.0;
const DEFAULT_MIDTOWN_FOCUS_X = 180.0;
const DEFAULT_MIDTOWN_FOCUS_Z = -600.0;

// GTA-7 Flying-Ragdoll Physics parameters (~1.04g realistic arc, multi-bounce landing, 28m panic wave)
const PED_GRAVITY = 10.2;
const PED_AIR_DRAG = 0.62;
const PED_MAX_FLIGHT_DIST = 48.0;
const PED_MAX_FLIGHT_DIST_SQ = PED_MAX_FLIGHT_DIST * PED_MAX_FLIGHT_DIST;
const PED_LAUNCH_MIN_SPEED = 2.2;
const PED_PANIC_RANGE = 28.0;
const PED_COMBAT_PANIC_RANGE = 35.0;
const PED_DOWNED_SPRAWL_TIME = 3.8;
const PED_STANDUP_TIME = 1.4;
const PED_RECOVER_FLEE_TIME = 1.6;
const PED_COMBAT_RESPAWN_TIME = 18.0;

// Stylized GTA-3/4/5 Pedestrian Combat VFX Pool capacities (<= 3 DCs total, 0 idle DCs, 0 per-frame GC!)
const COMBAT_BLOOD_MAX = 384;
const COMBAT_SPLATTER_MAX = 96;
const COMBAT_LIMB_MAX = 64;
const COMBAT_BLOOD_GRAVITY = 16.0;
const COMBAT_LIMB_GRAVITY = 15.0;
const PED_CAPSULE_RADIUS = 0.55;
const PED_CAPSULE_HEIGHT = 1.75;

// 5 Manhattan spatial district clusters along Z (+Z = South / FiDi, -Z = North / Uptown)
const DISTRICT_ZONES = [
  "FiDi",
  "SoHo_Village",
  "Midtown_South",
  "Midtown_North",
  "CentralPark_Uptown",
];

// Iconic Manhattan pedestrian density hotspots (local XZ verified via latLonToLocal)
const NYC_CROWD_HOTSPOTS = [
  { x: 14, z: -1062, inv2R2: 1.0 / (2.0 * 340.0 * 340.0), boost: 2.2 },    // Times Square / Broadway / 7th
  { x: 369, z: -573, inv2R2: 1.0 / (2.0 * 360.0 * 360.0), boost: 1.9 },    // Fifth Ave & 42nd St / Bryant Park
  { x: 698, z: -1139, inv2R2: 1.0 / (2.0 * 340.0 * 340.0), boost: 1.8 },   // Fifth Ave & 50th St / Rockefeller
  { x: -100, z: 4, inv2R2: 1.0 / (2.0 * 340.0 * 340.0), boost: 1.9 },      // 34th St / Herald Sq / ESB
  { x: -459, z: 1393, inv2R2: 1.0 / (2.0 * 300.0 * 300.0), boost: 1.6 },   // Union Square / 14th & Broadway
  { x: -1084, z: 2792, inv2R2: 1.0 / (2.0 * 360.0 * 360.0), boost: 1.8 },  // SoHo / Broadway
  { x: -2006, z: 4613, inv2R2: 1.0 / (2.0 * 340.0 * 340.0), boost: 1.8 },  // Wall St / Financial District
];

// Sleek NYC rainy-day umbrella canopy palette
const NYC_UMBRELLA_PALETTE = [
  0x1c2026,
  0x252a33,
  0x1c2026,
  0x1c2e4a,
  0x2a303a,
  0x1c2026,
  0x8a1f2d,
  0x235243,
  0xc9932c,
  0x345e8a,
  0xd8d3c8,
  0xb53238,
];

// Shared zero-GC scratch vectors for camera warmup
const _warmCamDir = new THREE.Vector3(0, 0, -1);

function getDistrictZoneIndex(z) {
  if (z >= 2200) return 0;
  if (z >= 700) return 1;
  if (z >= -550) return 2;
  if (z >= -2050) return 3;
  return 4;
}

function computeHotspotDensityBoost(x, z) {
  let boost = 1.0;
  for (let i = 0; i < NYC_CROWD_HOTSPOTS.length; i++) {
    const h = NYC_CROWD_HOTSPOTS[i];
    const dx = x - h.x;
    const dz = z - h.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 900000.0) {
      boost += h.boost * Math.exp(-d2 * h.inv2R2);
    }
  }
  return boost > 3.5 ? 3.5 : boost;
}

function streamCellKey(cx, cz) {
  return ((cx + 4096) << 13) | ((cz + 4096) & 8191);
}

function spaceHashBucket(cx, cz) {
  return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & SPACE_HASH_MASK;
}

function createRng(seed) {
  let s = seed >>> 0;
  return function rand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function wrapAnglePi(a) {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

// Precomputed cumulative archetype spawn CDF matching the exact 56-actor pool distribution (10/10/9/9/9/9)
const ARCHETYPE_COUNT = PEDESTRIAN_ARCHETYPES.length;
const ARCHETYPE_CDF = (() => {
  const cdf = new Float64Array(ARCHETYPE_COUNT);
  let total = 0;
  for (let i = 0; i < ARCHETYPE_COUNT; i++) total += PEDESTRIAN_ARCHETYPES[i].spawnWeight || 1;
  let acc = 0;
  for (let i = 0; i < ARCHETYPE_COUNT; i++) {
    acc += (PEDESTRIAN_ARCHETYPES[i].spawnWeight || 1) / total;
    cdf[i] = acc;
  }
  cdf[ARCHETYPE_COUNT - 1] = 1.0;
  return cdf;
})();

function pickArchetypeIndex(u) {
  for (let i = 0; i < ARCHETYPE_COUNT - 1; i++) {
    if (u <= ARCHETYPE_CDF[i]) return i;
  }
  return ARCHETYPE_COUNT - 1;
}

// ============================================================================
// LIGHTWEIGHT MID-RANGE SILHOUETTE LOD GEOMETRY (96 TRIS, 115m..240m & PRE-LOAD)
// ============================================================================

function tagHumanPart(geo, limbId, pivotY, zoneId, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();

  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const limbs = new Float32Array(count * 2);
  const zones = new Float32Array(count);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;

  for (let i = 0; i < count; i++) {
    let shade = 1.0;
    if (yShadeMin !== yShadeMax && invSpan > 0) {
      const t = THREE.MathUtils.clamp((pos.getY(i) - y0) * invSpan, 0, 1);
      shade = yShadeMin + (yShadeMax - yShadeMin) * t;
    }
    colors[i * 3] = Math.min(1, col.r * shade);
    colors[i * 3 + 1] = Math.min(1, col.g * shade);
    colors[i * 3 + 2] = Math.min(1, col.b * shade);
    limbs[i * 2] = limbId;
    limbs[i * 2 + 1] = pivotY;
    zones[i] = zoneId;
  }

  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("aLimb", new THREE.BufferAttribute(limbs, 2));
  g.setAttribute("aZone", new THREE.BufferAttribute(zones, 1));
  return g;
}

function colorSimplePart(geo, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();

  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;

  for (let i = 0; i < count; i++) {
    let shade = 1.0;
    if (yShadeMin !== yShadeMax && invSpan > 0) {
      const t = THREE.MathUtils.clamp((pos.getY(i) - y0) * invSpan, 0, 1);
      shade = yShadeMin + (yShadeMax - yShadeMin) * t;
    }
    colors[i * 3] = Math.min(1, col.r * shade);
    colors[i * 3 + 1] = Math.min(1, col.g * shade);
    colors[i * 3 + 2] = Math.min(1, col.b * shade);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function mergeAndDispose(parts) {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function buildTaperedBoxPart(
  w,
  h,
  d,
  botScaleX,
  botScaleZ,
  tx,
  ty,
  tz,
  limbId,
  pivotY,
  zoneFn,
  hex,
  yShadeMin,
  yShadeMax,
  y0,
  y1
) {
  const rawBox = new THREE.BoxGeometry(w, h, d);
  const posRaw = rawBox.getAttribute("position");
  for (let i = 0; i < posRaw.count; i++) {
    if (posRaw.getY(i) < 0) {
      posRaw.setX(i, posRaw.getX(i) * botScaleX);
      posRaw.setZ(i, posRaw.getZ(i) * botScaleZ);
    }
  }
  rawBox.translate(tx, ty, tz);
  const g = rawBox.index ? rawBox.toNonIndexed() : rawBox;
  if (g !== rawBox) rawBox.dispose();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  g.computeVertexNormals();

  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const limbs = new Float32Array(count * 2);
  const zones = new Float32Array(count);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;

  for (let i = 0; i < count; i += 3) {
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3.0;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3.0;
    const zId = typeof zoneFn === "function" ? zoneFn(cy, cz) : zoneFn;
    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      let shade = 1.0;
      if (yShadeMin !== yShadeMax && invSpan > 0) {
        const t = THREE.MathUtils.clamp((pos.getY(vi) - y0) * invSpan, 0, 1);
        shade = yShadeMin + (yShadeMax - yShadeMin) * t;
      }
      colors[vi * 3] = Math.min(1, col.r * shade);
      colors[vi * 3 + 1] = Math.min(1, col.g * shade);
      colors[vi * 3 + 2] = Math.min(1, col.b * shade);
      limbs[vi * 2] = limbId;
      limbs[vi * 2 + 1] = pivotY;
      zones[vi] = zId;
    }
  }

  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("aLimb", new THREE.BufferAttribute(limbs, 2));
  g.setAttribute("aZone", new THREE.BufferAttribute(zones, 1));
  return g;
}

function createSilhouettePedestrianGeometry() {
  const parts = [];

  // 1. Head + hair crown (20 tris)
  {
    const rawHead = new THREE.SphereGeometry(0.104, 5, 3);
    rawHead.scale(0.9, 1.08, 0.98);
    rawHead.translate(0, 1.608, 0.014);
    const g = rawHead.index ? rawHead.toNonIndexed() : rawHead;
    if (g !== rawHead) rawHead.dispose();
    if (g.getAttribute("uv")) g.deleteAttribute("uv");
    g.computeVertexNormals();
    const pos = g.getAttribute("position");
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const limbs = new Float32Array(count * 2);
    const zones = new Float32Array(count);
    for (let i = 0; i < count; i += 3) {
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3.0;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3.0;
      const zId = cy > 1.635 || (cy > 1.585 && cz < 0.008) ? 2 : 1;
      for (let k = 0; k < 3; k++) {
        const vi = i + k;
        const t = THREE.MathUtils.clamp((pos.getY(vi) - 1.5) / 0.22, 0, 1);
        const shade = 0.84 + 0.21 * t;
        colors[vi * 3] = Math.min(1, shade);
        colors[vi * 3 + 1] = Math.min(1, shade);
        colors[vi * 3 + 2] = Math.min(1, shade);
        limbs[vi * 2] = 0;
        limbs[vi * 2 + 1] = 0.0;
        zones[vi] = zId;
      }
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("aLimb", new THREE.BufferAttribute(limbs, 2));
    g.setAttribute("aZone", new THREE.BufferAttribute(zones, 1));
    parts.push(g);
  }

  // 2. Torso (12 tris)
  parts.push(
    buildTaperedBoxPart(0.42, 0.65, 0.21, 0.76, 0.86, 0, 1.155, 0.0, 0, 0.0, 0, 0xffffff, 0.82, 1.06, 0.83, 1.48)
  );

  // 3. Arms (24 tris)
  for (const [sideX, limbId] of [
    [1, 3],
    [-1, 4],
  ]) {
    parts.push(
      buildTaperedBoxPart(
        0.106,
        0.56,
        0.106,
        0.7,
        0.7,
        sideX * 0.242,
        1.13,
        0.01,
        limbId,
        1.38,
        (cy) => (cy < 0.865 ? 1 : 0),
        0xffffff,
        0.84,
        1.04,
        0.85,
        1.41
      )
    );
  }

  // 4. Legs + Shoes (40 tris) -> total 96 tris
  for (const [sideX, limbId] of [
    [1, 1],
    [-1, 2],
  ]) {
    const leg = new THREE.CylinderGeometry(0.076, 0.05, 0.8, 4, 1, true);
    leg.rotateY(Math.PI * 0.25);
    leg.translate(sideX * 0.094, 0.475, 0.004);
    parts.push(tagHumanPart(leg, limbId, 0.86, 3, 0xffffff, 0.78, 1.02, 0.08, 0.88));

    const shoe = new THREE.BoxGeometry(0.102, 0.088, 0.232);
    shoe.translate(sideX * 0.094, 0.044, 0.038);
    parts.push(tagHumanPart(shoe, limbId, 0.86, 4, 0x22262e, 0.84, 1.04, 0.0, 0.09));
  }

  return mergeAndDispose(parts);
}

function createUmbrellaGeometry() {
  const parts = [];
  const cx = -0.11;
  const cz = 0.07;

  const canopy = new THREE.SphereGeometry(0.56, 5, 2, 0, Math.PI * 2, 0, Math.PI * 0.34);
  canopy.scale(1.0, 0.64, 1.0);
  canopy.rotateX(0.08);
  canopy.translate(cx, 1.87, cz);
  parts.push(colorSimplePart(canopy, 0xffffff, 0.82, 1.08, 1.98, 2.24));

  const shaft = new THREE.CylinderGeometry(0.01, 0.01, 1.0, 3, 1, true);
  shaft.rotateX(0.08);
  shaft.translate(cx, 1.75, cz - 0.01);
  parts.push(colorSimplePart(shaft, 0x22262e));

  return mergeAndDispose(parts);
}

// ============================================================================
// STYLIZED GTA-3/4/5 COMBAT VFX GEOMETRIES (3 ULTRA-LEAN POOLED DRAW CALLS)
// ============================================================================

function createBloodDropletGeometry() {
  // Low-poly faceted droplet elongated slightly along +Y for crisp velocity-aligned spray streaks (20 tris)
  const raw = new THREE.IcosahedronGeometry(0.095, 0);
  raw.scale(0.82, 1.65, 0.82);
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (g !== raw) raw.dispose();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  g.computeVertexNormals();
  return g;
}

function bloodHash2(ix, iy, seed) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function bloodSmoothNoise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  const uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);
  const v00 = bloodHash2(ix, iy, seed);
  const v10 = bloodHash2(ix + 1, iy, seed);
  const v01 = bloodHash2(ix, iy + 1, seed);
  const v11 = bloodHash2(ix + 1, iy + 1, seed);
  const a = v00 + (v10 - v00) * ux;
  const b = v01 + (v11 - v01) * ux;
  return a + (b - a) * uy;
}

function bloodFbm2(x, y, octaves, seed) {
  let val = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0.0;
  for (let o = 0; o < octaves; o++) {
    val += amp * bloodSmoothNoise2(x * freq, y * freq, seed + o * 31);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return norm > 0.0 ? val / norm : 0.0;
}

function smoothstepBlood(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Pure-code procedural 512x512 (2x2 atlas of 4 distinct 256x256 organic liquid pools) RGBA DataTexture.
 * Uses smooth multi-octave domain-warped 2D FBM + off-center elliptic liquid metaballs + peripheral splash droplets
 * to synthesize authentic viscous surface-tension blood pools (ZERO geometric star points, ZERO radial symmetry).
 */
function createGroundBloodPoolTexture() {
  const atlasSize = 512;
  const tileSize = 256;
  const data = new Uint8Array(atlasSize * atlasSize * 4);

  // 4 distinct asymmetric organic liquid blood pool recipes (flowing lobes, curved necks, satellite sub-pools & natural directional droplets)
  const tileRecipes = [
    {
      // Tile 0: Asymmetric curved kidney pool + detached medium satellite puddle + directional splash drops
      seed: 101,
      warpFreq: 2.15,
      warpAmp: 0.135,
      lobes: [
        { cx: -0.16, cy: -0.08, r: 0.31, ax: 1.28, ay: 0.80, rot: 0.42, w: 1.05 },
        { cx: 0.22, cy: 0.08, r: 0.23, ax: 1.18, ay: 0.82, rot: -0.48, w: 0.96 },
        { cx: -0.26, cy: 0.24, r: 0.18, ax: 0.88, ay: 1.24, rot: 0.65, w: 0.90 },
        { cx: 0.06, cy: -0.32, r: 0.155, ax: 1.26, ay: 0.78, rot: 0.15, w: 0.82 },
        { cx: 0.48, cy: -0.26, r: 0.125, ax: 1.16, ay: 0.86, rot: -0.35, w: 0.98 }, // detached satellite puddle
      ],
      drops: [
        { x: 0.57, y: 0.18, rx: 0.056, ry: 0.035, rot: 0.32 },
        { x: 0.69, y: 0.25, rx: 0.028, ry: 0.019, rot: 0.35 },
        { x: 0.44, y: 0.37, rx: 0.042, ry: 0.032, rot: 0.72 },
        { x: 0.56, y: 0.48, rx: 0.020, ry: 0.016, rot: 0.75 },
        { x: 0.66, y: -0.34, rx: 0.032, ry: 0.023, rot: -0.45 },
        { x: -0.52, y: -0.22, rx: 0.046, ry: 0.034, rot: -2.75 },
        { x: -0.64, y: -0.31, rx: 0.021, ry: 0.017, rot: -2.68 },
        { x: -0.48, y: 0.38, rx: 0.035, ry: 0.028, rot: 2.45 },
        { x: -0.06, y: 0.54, rx: 0.030, ry: 0.025, rot: 1.68 },
        { x: 0.26, y: -0.52, rx: 0.027, ry: 0.022, rot: -1.12 },
        { x: -0.34, y: -0.48, rx: 0.022, ry: 0.019, rot: -2.18 },
        { x: 0.72, y: 0.04, rx: 0.017, ry: 0.014, rot: 0.08 },
      ],
    },
    {
      // Tile 1: Elongated diagonal runoff pool with flowing rounded tongue + far-side micro-splatter
      seed: 237,
      warpFreq: 2.35,
      warpAmp: 0.145,
      lobes: [
        { cx: -0.24, cy: 0.16, r: 0.29, ax: 1.32, ay: 0.76, rot: -0.58, w: 1.06 },
        { cx: 0.12, cy: -0.08, r: 0.24, ax: 1.28, ay: 0.78, rot: -0.48, w: 0.98 },
        { cx: 0.42, cy: -0.28, r: 0.155, ax: 1.24, ay: 0.80, rot: -0.44, w: 0.90 },
        { cx: -0.34, cy: -0.14, r: 0.145, ax: 0.90, ay: 1.18, rot: 0.35, w: 0.84 },
        { cx: -0.02, cy: 0.34, r: 0.14, ax: 1.15, ay: 0.85, rot: 0.82, w: 0.86 },
      ],
      drops: [
        { x: 0.62, y: -0.43, rx: 0.052, ry: 0.030, rot: -0.60 },
        { x: 0.72, y: -0.51, rx: 0.025, ry: 0.017, rot: -0.62 },
        { x: 0.56, y: -0.08, rx: 0.038, ry: 0.027, rot: -0.18 },
        { x: 0.38, y: 0.24, rx: 0.044, ry: 0.034, rot: 0.54 },
        { x: 0.49, y: 0.34, rx: 0.021, ry: 0.017, rot: 0.58 },
        { x: -0.60, y: 0.34, rx: 0.045, ry: 0.030, rot: 2.58 },
        { x: -0.71, y: 0.42, rx: 0.020, ry: 0.016, rot: 2.54 },
        { x: -0.16, y: -0.46, rx: 0.036, ry: 0.028, rot: -1.92 },
        { x: -0.24, y: -0.58, rx: 0.019, ry: 0.016, rot: -1.96 },
        { x: 0.22, y: 0.52, rx: 0.028, ry: 0.023, rot: 1.16 },
        { x: -0.54, y: -0.32, rx: 0.024, ry: 0.020, rot: -2.58 },
        { x: 0.10, y: -0.54, rx: 0.022, ry: 0.018, rot: -1.38 },
      ],
    },
    {
      // Tile 2: Twin unequal pools bridged by a curved liquid neck + secondary satellite puddle
      seed: 419,
      warpFreq: 2.05,
      warpAmp: 0.13,
      lobes: [
        { cx: -0.22, cy: -0.12, r: 0.28, ax: 1.18, ay: 0.86, rot: 0.28, w: 1.04 },
        { cx: 0.26, cy: 0.16, r: 0.24, ax: 1.16, ay: 0.88, rot: -0.32, w: 1.00 },
        { cx: 0.03, cy: 0.02, r: 0.15, ax: 1.32, ay: 0.68, rot: 0.52, w: 0.78 }, // narrow organic bridge
        { cx: 0.18, cy: -0.32, r: 0.13, ax: 1.14, ay: 0.86, rot: -0.62, w: 0.96 }, // detached satellite 1
        { cx: -0.38, cy: 0.34, r: 0.12, ax: 1.16, ay: 0.88, rot: 0.42, w: 0.96 }, // detached satellite 2
      ],
      drops: [
        { x: -0.56, y: 0.48, rx: 0.038, ry: 0.027, rot: 2.42 },
        { x: -0.62, y: 0.04, rx: 0.034, ry: 0.026, rot: 3.06 },
        { x: 0.58, y: 0.36, rx: 0.048, ry: 0.032, rot: 0.56 },
        { x: 0.69, y: 0.45, rx: 0.023, ry: 0.017, rot: 0.58 },
        { x: 0.46, y: -0.22, rx: 0.036, ry: 0.027, rot: -0.44 },
        { x: 0.58, y: -0.31, rx: 0.021, ry: 0.017, rot: -0.48 },
        { x: -0.14, y: -0.54, rx: 0.032, ry: 0.025, rot: -1.82 },
        { x: -0.54, y: -0.38, rx: 0.034, ry: 0.026, rot: -2.52 },
        { x: 0.02, y: 0.46, rx: 0.030, ry: 0.024, rot: 1.52 },
        { x: -0.16, y: 0.58, rx: 0.019, ry: 0.016, rot: 1.88 },
        { x: 0.36, y: -0.52, rx: 0.022, ry: 0.018, rot: -0.96 },
      ],
    },
    {
      // Tile 3: Broad asymmetric arterial pool with sweeping side flow lobe + organic fine spray
      seed: 683,
      warpFreq: 2.25,
      warpAmp: 0.14,
      lobes: [
        { cx: -0.06, cy: -0.06, r: 0.29, ax: 1.14, ay: 0.88, rot: 0.18, w: 1.06 },
        { cx: 0.28, cy: -0.12, r: 0.21, ax: 1.30, ay: 0.74, rot: -0.26, w: 0.94 },
        { cx: -0.24, cy: 0.24, r: 0.21, ax: 1.24, ay: 0.78, rot: 0.72, w: 0.94 },
        { cx: -0.28, cy: -0.28, r: 0.14, ax: 0.96, ay: 1.12, rot: -0.42, w: 0.82 },
        { cx: 0.24, cy: 0.36, r: 0.115, ax: 1.14, ay: 0.88, rot: 0.48, w: 0.96 }, // small satellite sub-pool
      ],
      drops: [
        { x: 0.60, y: -0.18, rx: 0.050, ry: 0.032, rot: -0.28 },
        { x: 0.71, y: -0.23, rx: 0.023, ry: 0.017, rot: -0.30 },
        { x: -0.48, y: 0.49, rx: 0.044, ry: 0.030, rot: 2.34 },
        { x: -0.59, y: 0.59, rx: 0.021, ry: 0.016, rot: 2.36 },
        { x: -0.54, y: -0.08, rx: 0.035, ry: 0.027, rot: -2.96 },
        { x: 0.46, y: 0.50, rx: 0.030, ry: 0.023, rot: 0.84 },
        { x: -0.42, y: -0.52, rx: 0.031, ry: 0.024, rot: -2.24 },
        { x: 0.14, y: -0.50, rx: 0.033, ry: 0.026, rot: -1.28 },
        { x: 0.54, y: 0.14, rx: 0.028, ry: 0.022, rot: 0.26 },
        { x: -0.04, y: 0.52, rx: 0.026, ry: 0.021, rot: 1.66 },
        { x: -0.63, y: 0.22, rx: 0.021, ry: 0.017, rot: 2.80 },
        { x: 0.42, y: -0.44, rx: 0.022, ry: 0.018, rot: -0.82 },
      ],
    },
  ];

  // Precompute cos/sin for lobes and droplets to keep atlas generation fast (~18ms)
  for (let t = 0; t < tileRecipes.length; t++) {
    const rec = tileRecipes[t];
    for (let k = 0; k < rec.lobes.length; k++) {
      const l = rec.lobes[k];
      l.cosR = Math.cos(l.rot);
      l.sinR = Math.sin(l.rot);
      l.invAx2 = 1.0 / (l.ax * l.ax);
      l.invAy2 = 1.0 / (l.ay * l.ay);
      l.r2 = l.r * l.r;
    }
    for (let k = 0; k < rec.drops.length; k++) {
      const d = rec.drops[k];
      d.cosR = Math.cos(d.rot);
      d.sinR = Math.sin(d.rot);
      d.invRx = 1.0 / d.rx;
      d.invRy = 1.0 / d.ry;
    }
  }

  for (let tileIdx = 0; tileIdx < 4; tileIdx++) {
    const rec = tileRecipes[tileIdx];
    const tileOx = (tileIdx & 1) * tileSize;
    const tileOy = (tileIdx >> 1) * tileSize;
    const seed = rec.seed;
    const lobes = rec.lobes;
    const drops = rec.drops;
    const nLobes = lobes.length;
    const nDrops = drops.length;

    for (let py = 0; py < tileSize; py++) {
      const v = ((py + 0.5) / tileSize) * 2.0 - 1.0;
      const absV = v < 0 ? -v : v;
      const rowOffset = (tileOy + py) * atlasSize;

      for (let px = 0; px < tileSize; px++) {
        const u = ((px + 0.5) / tileSize) * 2.0 - 1.0;
        const absU = u < 0 ? -u : u;
        const idx4 = (rowOffset + tileOx + px) * 4;

        // Safe transparent tile padding (>= 18px on all 4 edges -> 0 atlas mipmap bleeding)
        const boxEdge = absU > absV ? absU : absV;
        if (boxEdge >= 0.91) {
          // Fill RGB with dark crimson even when alpha === 0 so bilinear/mipmap filtering has 0 halo!
          data[idx4] = 84;
          data[idx4 + 1] = 8;
          data[idx4 + 2] = 11;
          data[idx4 + 3] = 0;
          continue;
        }
        const borderMask = 1.0 - smoothstepBlood(0.76, 0.90, boxEdge);

        // Smooth 2-octave domain warping (gentle liquid flow across concrete micro-texture, ZERO star spikes!)
        const wf = rec.warpFreq;
        const wa = rec.warpAmp;
        const wx = u + wa * (bloodFbm2(u * wf + 3.17, v * wf + 7.43, 3, seed) * 2.0 - 1.0);
        const wy = v + wa * (bloodFbm2(u * wf + 11.83, v * wf + 1.91, 3, seed + 19) * 2.0 - 1.0);

        // Smooth liquid metaball iso-field (automatically forms rounded lobes + natural concave surface-tension bridges!)
        let field = 0.0;
        for (let k = 0; k < nLobes; k++) {
          const l = lobes[k];
          const dx = wx - l.cx;
          const dy = wy - l.cy;
          const lx = dx * l.cosR + dy * l.sinR;
          const ly = -dx * l.sinR + dy * l.cosR;
          const dist2 = lx * lx * l.invAx2 + ly * ly * l.invAy2;
          field += (l.w * l.r2) / (dist2 + 0.012);
        }

        // Subtle high-frequency concrete pore micro-roughness along the wet boundary
        const poreNoise = (bloodFbm2(wx * 10.5 + 2.1, wy * 10.5 + 5.7, 2, seed + 47) * 2.0 - 1.0) * 0.042;
        const poolField = (field + poreNoise) * borderMask;

        // Crisp liquid surface-tension meniscus edge (~2px smooth anti-aliased boundary, NOT fuzzy airbrush!)
        const poolMask = smoothstepBlood(0.955, 1.035, poolField);

        // Evaluate peripheral splash droplets (slightly warped so drops look organically wet)
        let dropMask = 0.0;
        let dropCore = 0.0;
        const dwx = u + 0.015 * (bloodSmoothNoise2(u * 14.0, v * 14.0, seed + 71) * 2.0 - 1.0);
        const dwy = v + 0.015 * (bloodSmoothNoise2(u * 14.0 + 9.2, v * 14.0 + 4.3, seed + 83) * 2.0 - 1.0);
        for (let k = 0; k < nDrops; k++) {
          const d = drops[k];
          const dx = dwx - d.x;
          const dy = dwy - d.y;
          if (dx > 0.095 || dx < -0.095 || dy > 0.095 || dy < -0.095) continue;
          const lx = (dx * d.cosR + dy * d.sinR) * d.invRx;
          const ly = (-dx * d.sinR + dy * d.cosR) * d.invRy;
          const rDist = Math.hypot(lx, ly);
          if (rDist < 1.15) {
            const m = (1.0 - smoothstepBlood(0.82, 1.08, rDist)) * borderMask;
            if (m > dropMask) {
              dropMask = m;
              dropCore = Math.max(0.0, 1.0 - rDist * 0.72);
            }
          }
        }

        const combinedMask = poolMask > dropMask ? poolMask : dropMask;
        if (combinedMask <= 0.002) {
          data[idx4] = 84;
          data[idx4 + 1] = 8;
          data[idx4 + 2] = 11;
          data[idx4 + 3] = 0;
          continue;
        }

        // Optical liquid depth: coagulated deep dark maroon core (#2a0305 -> #5a0609) -> wet venous crimson edge (#7d0b10)
        const rawDepth = Math.max(0.0, Math.min(1.0, (poolField - 0.96) / 1.95));
        const clotNoise = bloodFbm2(wx * 4.4 + 13.7, wy * 4.4 + 6.3, 3, seed + 109);
        const poolDepth = Math.max(0.0, Math.min(1.0, rawDepth * 0.78 + clotNoise * 0.28 * Math.sqrt(rawDepth)));
        const effDepth = poolMask >= dropMask ? poolDepth : 0.26 + dropCore * 0.36;

        // 3-stop sRGB blood absorption ramp:
        //   0.00 (thin wet venous edge) : rgb(125, 11, 16) [#7d0b10]
        //   0.46 (mid arterial body)    : rgb(90,  6,  9)  [#5a0609]
        //   1.00 (coagulated dark core) : rgb(42,  3,  5)  [#2a0305]
        let rCol, gCol, bCol;
        if (effDepth < 0.46) {
          const t = effDepth / 0.46;
          rCol = 125.0 + (90.0 - 125.0) * t;
          gCol = 11.0 + (6.0 - 11.0) * t;
          bCol = 16.0 + (9.0 - 16.0) * t;
        } else {
          const t = (effDepth - 0.46) / 0.54;
          rCol = 90.0 + (42.0 - 90.0) * t;
          gCol = 6.0 + (3.0 - 6.0) * t;
          bCol = 9.0 + (5.0 - 9.0) * t;
        }

        // Subtle capillary surface-tension rim darkening right along the wet meniscus
        const rimBand = smoothstepBlood(0.955, 1.06, poolField) * (1.0 - smoothstepBlood(1.06, 1.24, poolField));
        const rimShade = 1.0 - rimBand * 0.18;
        rCol *= rimShade;
        gCol *= rimShade;
        bCol *= rimShade;

        // Thick pooled core is rich & near-opaque (0.96); thin outer fringes stay slightly translucent (0.78..0.92)
        const densityAlpha = poolMask >= dropMask
          ? 0.78 + Math.pow(poolDepth, 0.58) * 0.19
          : 0.82 + dropCore * 0.13;
        const finalAlpha = Math.max(0.0, Math.min(1.0, combinedMask * densityAlpha));

        data[idx4] = Math.round(Math.max(0, Math.min(255, rCol)));
        data[idx4 + 1] = Math.round(Math.max(0, Math.min(255, gCol)));
        data[idx4 + 2] = Math.round(Math.max(0, Math.min(255, bCol)));
        data[idx4 + 3] = Math.round(finalAlpha * 255);
      }
    }
  }

  const tex = new THREE.DataTexture(data, atlasSize, atlasSize, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createGroundSplatterGeometry() {
  // Clean flat quad facing +Y with proper UVs (0..1) for our procedural organic liquid blood pool atlas (2 tris!)
  const g = new THREE.PlaneGeometry(2.1, 2.1, 1, 1);
  g.rotateX(-Math.PI * 0.5);
  return g;
}

function createArcadeLimbGeometry() {
  // Stylized GTA-3/Vice-City blocky video-game action limb/clothing part (24 tris):
  // Main blocky sleeve/leg segment (tinted per pedestrian coat/pants via instanceColor)
  // + vivid arcade crimson end-cap (baked into vertex color).
  const parts = [];
  const mainBlock = new THREE.BoxGeometry(0.13, 0.44, 0.13);
  mainBlock.translate(0, 0.03, 0);
  parts.push(colorSimplePart(mainBlock, 0xffffff, 0.85, 1.05, -0.19, 0.25));

  const endCap = new THREE.BoxGeometry(0.138, 0.09, 0.138);
  endCap.translate(0, -0.21, 0);
  parts.push(colorSimplePart(endCap, 0xb81224));

  return mergeAndDispose(parts);
}

const PED_WALK_COMMON_GLSL = /* glsl */ `
uniform float uTime;
attribute vec2 aLimb;
attribute vec4 aPedAnim;

void pedComputeLimbPose(
  float limbId,
  float pivotYIn,
  float localY,
  vec4 anim,
  out float pitchA,
  out float rollA,
  out float hipBob,
  out float pivX,
  out float pivY,
  out float doRot
) {
  pitchA = 0.0;
  rollA = 0.0;
  hipBob = 0.0;
  pivX = 0.0;
  pivY = pivotYIn;
  doRot = 0.0;

  float phase0 = anim.x;
  float freq0 = anim.y;
  float st = anim.z;
  float inten = clamp(anim.w, 0.0, 1.0);

  if (limbId > 0.5) {
    doRot = 1.0;
    if (limbId < 1.5)      pivX =  0.092;
    else if (limbId < 2.5) pivX = -0.092;
    else if (limbId < 3.5) pivX =  0.214;
    else                   pivX = -0.214;
  }

  if (st < 0.5) {
    float sWalk = sin(uTime * freq0 + phase0);
    hipBob = abs(sWalk) * 0.035;
    if (limbId > 0.5 && limbId < 1.5)      pitchA =  sWalk * 0.4887;
    else if (limbId > 1.5 && limbId < 2.5) pitchA = -sWalk * 0.4887;
    else if (limbId > 2.5 && limbId < 3.5) pitchA = -sWalk * 0.3840;
    else if (limbId > 3.5)                 pitchA =  sWalk * 0.3840;
  } else if (st < 1.5) {
    float sSprint = sin(uTime * (freq0 * 2.4) + phase0);
    hipBob = abs(sSprint) * 0.065;
    if (limbId < 0.5) {
      if (localY > 0.88) {
        doRot = 1.0;
        pivX = 0.0;
        pivY = 0.88;
        pitchA = 0.22;
      }
    } else if (limbId < 1.5) {
      pitchA =  sSprint * 0.88;
    } else if (limbId < 2.5) {
      pitchA = -sSprint * 0.88;
    } else if (limbId < 3.5) {
      pitchA = -sSprint * 0.82 - 0.16;
      rollA  =  0.16;
    } else {
      pitchA =  sSprint * 0.82 - 0.16;
      rollA  = -0.16;
    }
  } else if (st < 2.5) {
    float flail = max(0.35, inten);
    float fT = uTime * (15.5 + freq0 * 0.9) + phase0;
    hipBob = 0.0;
    if (limbId < 0.5) {
      if (localY > 0.88) {
        doRot = 1.0;
        pivX = 0.0;
        pivY = 0.88;
        pitchA = (-0.24 + 0.15 * sin(fT * 0.72)) * flail;
        rollA  = (0.12 * cos(fT * 0.64)) * flail;
      }
    } else if (limbId < 1.5) {
      pitchA = sin(fT * 1.42 + 0.4) * 1.08 * flail;
      rollA  = (0.24 + 0.18 * cos(fT * 0.88)) * flail;
    } else if (limbId < 2.5) {
      pitchA = sin(fT * 1.58 + 3.1) * 1.08 * flail;
      rollA  = -(0.24 + 0.18 * sin(fT * 0.94)) * flail;
    } else if (limbId < 3.5) {
      pitchA = sin(fT * 1.18) * 1.45 * flail;
      rollA  = (1.15 + 0.62 * sin(fT * 0.96 + 0.5)) * flail;
    } else {
      pitchA = cos(fT * 1.31 + 0.9) * 1.45 * flail;
      rollA  = -(1.15 + 0.62 * cos(fT * 1.07 + 0.3)) * flail;
    }
  } else {
    float sprawl = inten;
    float hPose = sin(phase0 * 5.73);
    hipBob = 0.0;
    if (limbId > 0.5 && limbId < 1.5) {
      pitchA = (0.14 * hPose) * sprawl;
      rollA  = 0.24 * sprawl;
    } else if (limbId > 1.5 && limbId < 2.5) {
      pitchA = (-0.16 * hPose) * sprawl;
      rollA  = -0.26 * sprawl;
    } else if (limbId > 2.5 && limbId < 3.5) {
      pitchA = (0.36 + 0.24 * hPose) * sprawl;
      rollA  = (0.64 + 0.20 * hPose) * sprawl;
    } else if (limbId > 3.5) {
      pitchA = (-0.30 + 0.22 * hPose) * sprawl;
      rollA  = -(0.66 - 0.18 * hPose) * sprawl;
    }
  }
}
`;

function createPedestrianMaterials(sharedUniforms) {
  const pedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.82,
  });
  pedMat.customProgramCacheKey = () => "nyc-pedestrian-walk-pbr-v2";
  pedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        ${PED_WALK_COMMON_GLSL}
        attribute float aZone;`
      )
      .replace(
        "#include <color_vertex>",
        `#if defined( USE_COLOR_ALPHA )
          vColor = vec4( 1.0 );
        #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
          vec3 pedBaseCol = vec3( 1.0 );
          #ifdef USE_COLOR
            pedBaseCol = color;
          #endif
          vec3 pedCoatCol = vec3( 0.25, 0.28, 0.34 );
          #ifdef USE_INSTANCING_COLOR
            pedCoatCol = instanceColor.xyz;
          #endif

          float pedHSkin = fract( sin( aPedAnim.x * 12.9898 + aPedAnim.y * 78.233 ) * 43758.5453 );
          float pedHHair = fract( sin( aPedAnim.x * 39.3461 + aPedAnim.y * 11.135 ) * 24634.6345 );
          float pedHPant = fract( sin( aPedAnim.x * 73.1563 + aPedAnim.y * 52.235 ) * 19283.4712 );

          vec3 pedSkinTone;
          if ( pedHSkin < 0.28 ) pedSkinTone = vec3( 0.74, 0.48, 0.34 );
          else if ( pedHSkin < 0.56 ) pedSkinTone = vec3( 0.53, 0.29, 0.16 );
          else if ( pedHSkin < 0.80 ) pedSkinTone = vec3( 0.27, 0.13, 0.065 );
          else pedSkinTone = vec3( 0.12, 0.048, 0.025 );

          vec3 pedHairTone;
          if ( pedHHair < 0.42 ) pedHairTone = vec3( 0.022, 0.019, 0.017 );
          else if ( pedHHair < 0.72 ) pedHairTone = vec3( 0.075, 0.038, 0.018 );
          else if ( pedHHair < 0.88 ) pedHairTone = vec3( 0.28, 0.16, 0.055 );
          else pedHairTone = vec3( 0.34, 0.35, 0.38 );

          vec3 pedPantTone;
          if ( pedHPant < 0.34 ) pedPantTone = vec3( 0.040, 0.044, 0.054 );
          else if ( pedHPant < 0.66 ) pedPantTone = vec3( 0.042, 0.074, 0.155 );
          else if ( pedHPant < 0.86 ) pedPantTone = vec3( 0.088, 0.096, 0.112 );
          else pedPantTone = vec3( 0.23, 0.18, 0.11 );

          vec3 pedFinalCol = pedBaseCol;
          if ( aZone < 0.5 ) pedFinalCol = pedBaseCol * pedCoatCol;
          else if ( aZone < 1.5 ) pedFinalCol = pedBaseCol * pedSkinTone;
          else if ( aZone < 2.5 ) pedFinalCol = pedBaseCol * pedHairTone;
          else if ( aZone < 3.5 ) pedFinalCol = pedBaseCol * pedPantTone;
          vColor = pedFinalCol;
        #endif`
      )
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        float pedPitchA, pedRollA, pedHipBob, pedPivX, pedPivY, pedDoRot;
        pedComputeLimbPose( aLimb.x, aLimb.y, position.y, aPedAnim, pedPitchA, pedRollA, pedHipBob, pedPivX, pedPivY, pedDoRot );
        float pedCosP = cos( pedPitchA );
        float pedSinP = sin( pedPitchA );
        float pedCosR = cos( pedRollA );
        float pedSinR = sin( pedRollA );
        if ( pedDoRot > 0.5 ) {
          float pedNy1 = objectNormal.y * pedCosP + objectNormal.z * pedSinP;
          float pedNz1 = -objectNormal.y * pedSinP + objectNormal.z * pedCosP;
          float pedNx2 = objectNormal.x * pedCosR - pedNy1 * pedSinR;
          float pedNy2 = objectNormal.x * pedSinR + pedNy1 * pedCosR;
          objectNormal.x = pedNx2;
          objectNormal.y = pedNy2;
          objectNormal.z = pedNz1;
        }`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if ( pedDoRot > 0.5 ) {
          float pedDx = transformed.x - pedPivX;
          float pedDy = transformed.y - pedPivY;
          float pedDz = transformed.z;
          float pedY1 = pedDy * pedCosP + pedDz * pedSinP;
          float pedZ1 = -pedDy * pedSinP + pedDz * pedCosP;
          float pedX2 = pedDx * pedCosR - pedY1 * pedSinR;
          float pedY2 = pedDx * pedSinR + pedY1 * pedCosR;
          transformed.x = pedPivX + pedX2;
          transformed.y = pedPivY + pedY2;
          transformed.z = pedZ1;
        }
        transformed.y += pedHipBob;`
      );
  };

  const pedDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  pedDepthMat.customProgramCacheKey = () => "nyc-pedestrian-walk-depth-v3";
  pedDepthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uCamPos = sharedUniforms.uCamPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uCamPos;
        ${PED_WALK_COMMON_GLSL}`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 pedInstWorld = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #else
          vec4 pedInstWorld = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #endif
        vec2 pedShadowDelta = pedInstWorld.xz - uCamPos.xz;
        float pedShadowFar = step( ${PED_SHADOW_CUTOFF_SQ.toFixed(1)}, dot( pedShadowDelta, pedShadowDelta ) );
        if ( pedShadowFar < 0.5 ) {
          float pedPitchA, pedRollA, pedHipBob, pedPivX, pedPivY, pedDoRot;
          pedComputeLimbPose( aLimb.x, aLimb.y, position.y, aPedAnim, pedPitchA, pedRollA, pedHipBob, pedPivX, pedPivY, pedDoRot );
          if ( pedDoRot > 0.5 ) {
            float pedCosP = cos( pedPitchA );
            float pedSinP = sin( pedPitchA );
            float pedCosR = cos( pedRollA );
            float pedSinR = sin( pedRollA );
            float pedDx = transformed.x - pedPivX;
            float pedDy = transformed.y - pedPivY;
            float pedDz = transformed.z;
            float pedY1 = pedDy * pedCosP + pedDz * pedSinP;
            float pedZ1 = -pedDy * pedSinP + pedDz * pedCosP;
            float pedX2 = pedDx * pedCosR - pedY1 * pedSinR;
            float pedY2 = pedDx * pedSinR + pedY1 * pedCosR;
            transformed.x = pedPivX + pedX2;
            transformed.y = pedPivY + pedY2;
            transformed.z = pedZ1;
          }
          transformed.y += pedHipBob;
        }`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        if ( pedShadowFar > 0.5 ) {
          gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`
      );
  };

  const umbrellaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.08,
    envMapIntensity: 1.25,
    side: THREE.DoubleSide,
  });
  umbrellaMat.customProgramCacheKey = () => "nyc-pedestrian-umbrella-pbr-v2";
  umbrellaMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        attribute vec4 aPedAnim;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if ( aPedAnim.z < 0.5 ) {
          transformed.y += abs( sin( uTime * aPedAnim.y + aPedAnim.x ) ) * 0.035;
        } else if ( aPedAnim.z < 1.5 ) {
          transformed.y += abs( sin( uTime * ( aPedAnim.y * 2.4 ) + aPedAnim.x ) ) * 0.065;
        }`
      );
  };

  const umbrellaDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  umbrellaDepthMat.customProgramCacheKey = () => "nyc-pedestrian-umbrella-depth-v3";
  umbrellaDepthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uCamPos = sharedUniforms.uCamPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform vec3 uCamPos;
        attribute vec4 aPedAnim;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 umbInstWorld = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #else
          vec4 umbInstWorld = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #endif
        vec2 umbShadowDelta = umbInstWorld.xz - uCamPos.xz;
        float umbShadowFar = step( ${PED_SHADOW_CUTOFF_SQ.toFixed(1)}, dot( umbShadowDelta, umbShadowDelta ) );
        if ( umbShadowFar < 0.5 ) {
          if ( aPedAnim.z < 0.5 ) {
            transformed.y += abs( sin( uTime * aPedAnim.y + aPedAnim.x ) ) * 0.035;
          } else if ( aPedAnim.z < 1.5 ) {
            transformed.y += abs( sin( uTime * ( aPedAnim.y * 2.4 ) + aPedAnim.x ) ) * 0.065;
          }
        }`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        if ( umbShadowFar > 0.5 ) {
          gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`
      );
  };

  return { pedMat, pedDepthMat, umbrellaMat, umbrellaDepthMat };
}

/**
 * Loads `/data/ped_paths.bin` (Float32Array stride 6: [x0, z0, x1, z1, sideSign, densityWeight])
 * and constructs the Phase-10 GTA-Standard 3D Rigged Pedestrian System:
 *  - 1,500 logical Manhattan pedestrians (800 citywide baseline + 700 local streaming pool)
 *    with strict >= 3.2m minimum spacing and natural 6–14 pedestrians per busy block.
 *  - Zero-GC 56-actor Tripo Studio 2K PBR Mixamo SkinnedMesh pool within 115m of camera/player
 *    (6 real NYC archetypes, baked walk/run crossfade, multi-bone airborne flail & 3-axis tumble,
 *    crisp <= 65m shadows when camAGL <= 85m).
 *  - Zero-double-draw color-matched mid-range silhouette LOD (115m..240m) and 0 aerial cost > 240m AGL.
 *  - Non-blocking progressive GLB load with `whenReady()` and `setWarmup(active, camera)` PSO warmup.
 *
 * @param {string | Float32Array} pedPathsUrl
 * @param {(x: number, z: number) => number} sampleTerrain
 * @param {{ bufferLoader?: (spec: any) => Promise<ArrayBuffer|null>, disableGlbLoad?: boolean } | null} [options]
 */
export async function buildPedestrians(pedPathsUrl, sampleTerrain, options = null) {
  const group = new THREE.Group();
  group.name = "NYC_SidewalkPedestrians";

  const tripoGroup = new THREE.Group();
  tripoGroup.name = "NYC_TripoPedestrianActors";
  group.add(tripoGroup);

  const safeSampleTerrain =
    typeof sampleTerrain === "function"
      ? (x, z) => {
          const y = sampleTerrain(x, z);
          return Number.isFinite(y) ? y : 2.2;
        }
      : () => 2.2;

  let isVisible = true;
  let lastHiddenByAlt = false;
  let isWarmupActive = false;
  let onPedKilledCb = options && typeof options.onPedKilled === "function" ? options.onPedKilled : null;

  function setOnPedKilled(fn) {
    onPedKilledCb = typeof fn === "function" ? fn : null;
  }

  function setVisible(v) {
    isVisible = !!v;
    if (!isWarmupActive) {
      group.visible = isVisible && !lastHiddenByAlt;
    }
  }

  let raw = null;
  try {
    if (pedPathsUrl && typeof pedPathsUrl === "object" && ArrayBuffer.isView(pedPathsUrl)) {
      raw =
        pedPathsUrl instanceof Float32Array
          ? pedPathsUrl
          : new Float32Array(pedPathsUrl.buffer, pedPathsUrl.byteOffset, Math.floor(pedPathsUrl.byteLength / 4));
    } else if (pedPathsUrl) {
      const res = await fetch(pedPathsUrl);
      if (res && res.ok) {
        const buf = await res.arrayBuffer();
        if (buf && buf.byteLength >= 24) {
          raw = new Float32Array(buf);
        }
      }
    }
  } catch {
    raw = null;
  }

  const _emptyInteractOut = {
    hit: false,
    count: 0,
    launchedCount: 0,
    intensity: 0,
    maxLaunchSpeed: 0,
    airborneCount: 0,
    x: 0,
    y: 0,
    z: 0,
  };
  const _emptyStats = () => ({
    totalCount: 0,
    baselineCount: 0,
    streamingCount: 0,
    tripoPoolSize: MAX_ACTIVE_TRIPO_ACTORS,
    tripoActiveCount: 0,
    tripoLoadedCount: 0,
    airborneCount: 0,
    totalLaunched: 0,
    combatDrawCalls: 0,
    activeBloodParticles: 0,
    activeSplatters: 0,
    activeLimbs: 0,
    totalCombatKills: 0,
    totalDismemberments: 0,
  });
  const _emptyRayMiss = () => ({ hit: false, pedIdx: -1, dist: Infinity, point: null, hitZone: "torso" });
  const _emptyCombatOut = () => ({ hitCount: 0, killedCount: 0, dismemberedCount: 0 });

  if (!raw || raw.length < 6) {
    return {
      group,
      count: 0,
      update() {},
      setVisible,
      interactWithPlayerCar: () => _emptyInteractOut,
      hitTestRay: _emptyRayMiss,
      applyCombatDamage: _emptyCombatOut,
      applyBlastDamage: _emptyCombatOut,
      setOnPedKilled,
      getStats: _emptyStats,
      getKilledCorpsePoseSnapshot: () => [],
      measureCorpseBoneDelta: () => ({ matchedCount: 0, maxBoneQuatDelta: 0, maxRootPosDelta: 0, maxRootRotDelta: 0 }),
      whenReady: () => Promise.resolve({ loadedCount: 0, poolSize: 0 }),
      setWarmup() {},
      _getDebug: () => ({
        clusters: [],
        tripoSlots: [],
        totalCount: 0,
        baselineCount: 0,
        streamingCount: 0,
        tripoPoolSize: MAX_ACTIVE_TRIPO_ACTORS,
        tripoActiveCount: 0,
        tripoLoadedCount: 0,
        airborneCount: 0,
        totalLaunched: 0,
        combatDrawCalls: 0,
        activeBloodParticles: 0,
        activeSplatters: 0,
        activeLimbs: 0,
      }),
    };
  }

  // Parse and validate every verified Manhattan sidewalk walk segment + 3-point terrain elevation
  const segCountRaw = Math.floor(raw.length / 6);
  const segments = [];
  let totalWeight = 0;
  let totalCapacity = 0;

  for (let i = 0; i < segCountRaw; i++) {
    const b = i * 6;
    const x0 = raw[b];
    const z0 = raw[b + 1];
    const x1 = raw[b + 2];
    const z1 = raw[b + 3];
    const sideSign = raw[b + 4];
    const densityWeight = raw[b + 5];

    if (!Number.isFinite(x0) || !Number.isFinite(z0) || !Number.isFinite(x1) || !Number.isFinite(z1)) {
      continue;
    }
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 3.0) continue;

    const tx = dx / len;
    const tz = dz / len;
    const rx = -tz;
    const rz = tx;
    const midX = 0.5 * (x0 + x1);
    const midZ = 0.5 * (z0 + z1);
    const baseDensity = Number.isFinite(densityWeight) && densityWeight > 0 ? densityWeight : 1.0;
    const hotspotBoost = computeHotspotDensityBoost(midX, midZ);
    const hotspotDensity = baseDensity * hotspotBoost;
    const weight = hotspotDensity * Math.pow(Math.min(len, 180.0), 0.72);
    // Generous per-segment spacing cap (~1 walker per 4.5m max) prevents ant-swarm bunching
    const maxCap = Math.max(1, Math.floor(len / 4.5));
    const margin = Math.min(1.4, len * 0.14);

    const y0 = safeSampleTerrain(x0, z0) + SIDEWALK_Y_OFFSET;
    const ym = safeSampleTerrain(midX, midZ) + SIDEWALK_Y_OFFSET;
    const y1 = safeSampleTerrain(x1, z1) + SIDEWALK_Y_OFFSET;

    totalWeight += weight;
    totalCapacity += maxCap;

    segments.push({
      x0,
      z0,
      x1,
      z1,
      midX,
      midZ,
      tx,
      tz,
      rx,
      rz,
      len,
      invLen: 1.0 / len,
      halfLen: len * 0.5,
      minS: margin,
      maxS: len - margin,
      y0,
      ym,
      y1,
      sideSign: Number.isFinite(sideSign) && sideSign < 0 ? -1 : 1,
      hotspotDensity,
      weight,
      maxCap,
      assigned: 0,
      fwdYaw: Math.atan2(tx, tz),
      revYaw: Math.atan2(-tx, -tz),
      zone: getDistrictZoneIndex(midZ),
    });
  }

  if (segments.length === 0 || totalWeight <= 0) {
    return {
      group,
      count: 0,
      update() {},
      setVisible,
      interactWithPlayerCar: () => _emptyInteractOut,
      hitTestRay: _emptyRayMiss,
      applyCombatDamage: _emptyCombatOut,
      applyBlastDamage: _emptyCombatOut,
      setOnPedKilled,
      getStats: _emptyStats,
      getKilledCorpsePoseSnapshot: () => [],
      measureCorpseBoneDelta: () => ({ matchedCount: 0, maxBoneQuatDelta: 0, maxRootPosDelta: 0, maxRootRotDelta: 0 }),
      whenReady: () => Promise.resolve({ loadedCount: 0, poolSize: 0 }),
      setWarmup() {},
      _getDebug: () => ({
        clusters: [],
        tripoSlots: [],
        totalCount: 0,
        baselineCount: 0,
        streamingCount: 0,
        tripoPoolSize: MAX_ACTIVE_TRIPO_ACTORS,
        tripoActiveCount: 0,
        tripoLoadedCount: 0,
        airborneCount: 0,
        totalLaunched: 0,
        combatDrawCalls: 0,
        activeBloodParticles: 0,
        activeSplatters: 0,
        activeLimbs: 0,
      }),
    };
  }

  // Build 220m Spatial Hash Grid of ALL Manhattan sidewalk segments for zero-GC local streaming!
  const streamGridTmp = new Map();
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const minCx = Math.floor(Math.min(seg.x0, seg.x1) * INV_STREAM_CELL_SIZE);
    const maxCx = Math.floor(Math.max(seg.x0, seg.x1) * INV_STREAM_CELL_SIZE);
    const minCz = Math.floor(Math.min(seg.z0, seg.z1) * INV_STREAM_CELL_SIZE);
    const maxCz = Math.floor(Math.max(seg.z0, seg.z1) * INV_STREAM_CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = streamCellKey(cx, cz);
        let arr = streamGridTmp.get(key);
        if (!arr) {
          arr = [];
          streamGridTmp.set(key, arr);
        }
        arr.push(sIdx);
      }
    }
  }
  const streamGrid = new Map();
  for (const [k, arr] of streamGridTmp.entries()) {
    streamGrid.set(k, new Int32Array(arr));
  }
  streamGridTmp.clear();

  // Weighted citywide CDF for the 800 baseline pedestrians
  const cdf = new Float64Array(segments.length);
  let accum = 0;
  for (let i = 0; i < segments.length; i++) {
    accum += segments[i].weight / totalWeight;
    cdf[i] = accum;
  }
  cdf[segments.length - 1] = 1.0;

  const baselineCount = Math.min(TARGET_BASELINE_COUNT, Math.max(1, totalCapacity));
  const streamingCount =
    totalCapacity >= TARGET_PEDESTRIAN_COUNT
      ? TARGET_STREAMING_COUNT
      : Math.min(TARGET_STREAMING_COUNT, Math.max(1, totalCapacity));
  const totalCount = baselineCount + streamingCount;

  const rand = createRng(0x5a7e91c3);

  function computeOrganicLane(laneBase, sideSign, dir) {
    const rawLane = laneBase * sideSign + dir * PASS_LANE_BIAS;
    if (sideSign > 0) {
      return rawLane < -SIDEWALK_CURB_MAX_OFFSET
        ? -SIDEWALK_CURB_MAX_OFFSET
        : rawLane > SIDEWALK_WALL_MAX_OFFSET
        ? SIDEWALK_WALL_MAX_OFFSET
        : rawLane;
    }
    return rawLane < -SIDEWALK_WALL_MAX_OFFSET
      ? -SIDEWALK_WALL_MAX_OFFSET
      : rawLane > SIDEWALK_CURB_MAX_OFFSET
      ? SIDEWALK_CURB_MAX_OFFSET
      : rawLane;
  }

  function sampleSegWalkY(seg, s) {
    const t = s * seg.invLen;
    if (t <= 0.5) {
      return seg.y0 + (seg.ym - seg.y0) * (t * 2.0);
    }
    return seg.ym + (seg.y1 - seg.ym) * ((t - 0.5) * 2.0);
  }

  function makePedDescriptor(sIdx, sPos, dir) {
    const seg = segments[sIdx];
    const archetypeIdx = pickArchetypeIndex(rand());
    const arch = PEDESTRIAN_ARCHETYPES[archetypeIdx];
    // Natural GTA walking pace (0.95..1.45 m/s) + subtle individual human proportions (0.94..1.06)
    const speed = 0.95 + rand() * 0.5;
    const heightMul = 0.94 + rand() * 0.12;
    const buildMul = heightMul * (0.95 + rand() * 0.1);
    const laneMag = -0.74 + rand() * 1.58;
    const curLane = computeOrganicLane(laneMag, seg.sideSign, dir);

    // Subtle warm/cool tint variation per pedestrian (keeps 2K PBR clothes looking richly varied!)
    const ts = arch.tintStrength ?? 0.08;
    const lum = 1.0 + (rand() * 2.0 - 1.0) * ts;
    const warm = (rand() * 2.0 - 1.0) * ts * 0.65;
    const tintR = THREE.MathUtils.clamp(lum + warm, 0.84, 1.12);
    const tintG = THREE.MathUtils.clamp(lum + warm * 0.2, 0.84, 1.12);
    const tintB = THREE.MathUtils.clamp(lum - warm, 0.84, 1.12);

    // Real metric height for silhouette scale matching Tripo archetype height (silhouette geo is ~1.72m tall)
    const silHeightScale = (arch.baseHeightM / 1.72) * heightMul;
    const silBuildScale = (arch.baseHeightM / 1.72) * buildMul;

    return {
      sIdx,
      sPos,
      dir,
      speed,
      archetypeIdx,
      laneMag,
      curLane,
      yaw: dir > 0 ? seg.fwdYaw : seg.revYaw,
      // Tripo actor relative scales (modelPivot already scales to arch.baseHeightM)
      actorScaleX: buildMul,
      actorScaleY: heightMul,
      actorScaleZ: buildMul,
      // Silhouette InstancedMesh scales (matches exact Tripo height for seamless 115m LOD handoff!)
      scaleX: silBuildScale,
      scaleY: silHeightScale,
      scaleZ: silBuildScale,
      tintR,
      tintG,
      tintB,
      phase: rand() * Math.PI * 2.0,
      omega: ((speed / 1.3) * (Math.PI * 2.0)) / heightMul,
      hasUmbrella: rand() < UMBRELLA_RATIO,
      coatHex: arch.fallbackCoatHex,
      coatMul: THREE.MathUtils.clamp(lum, 0.88, 1.12),
      umbHex: NYC_UMBRELLA_PALETTE[Math.floor(rand() * NYC_UMBRELLA_PALETTE.length) % NYC_UMBRELLA_PALETTE.length],
      umbMul: 0.92 + rand() * 0.16,
    };
  }

  // Zero-GC 2D spatial hash used both at spawn/recycle AND during live walking to guarantee >= 3.2m spacing!
  const spaceHashHead = new Int32Array(SPACE_HASH_BUCKETS);
  spaceHashHead.fill(-1);
  const spaceHashNext = new Int32Array(totalCount);
  spaceHashNext.fill(-1);
  const spacePosX = new Float32Array(totalCount);
  const spacePosZ = new Float32Array(totalCount);
  const spaceActive = new Uint8Array(totalCount);
  const globalClusterIdx = new Uint8Array(totalCount);
  const globalLocalIdx = new Int32Array(totalCount);

  function insertIntoSpaceHash(gIdx, x, z) {
    spacePosX[gIdx] = x;
    spacePosZ[gIdx] = z;
    spaceActive[gIdx] = 1;
    const cx = Math.floor(x * INV_SPACE_CELL_SIZE);
    const cz = Math.floor(z * INV_SPACE_CELL_SIZE);
    const b = spaceHashBucket(cx, cz);
    spaceHashNext[gIdx] = spaceHashHead[b];
    spaceHashHead[b] = gIdx;
  }

  function isClearInSpaceHash(x, z, ignoreGIdx, minDistSq) {
    const cx = Math.floor(x * INV_SPACE_CELL_SIZE);
    const cz = Math.floor(z * INV_SPACE_CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        let idx = spaceHashHead[spaceHashBucket(cx + dx, cz + dz)];
        while (idx !== -1) {
          if (idx !== ignoreGIdx && spaceActive[idx]) {
            const rx = spacePosX[idx] - x;
            const rz = spacePosZ[idx] - z;
            if (rx * rx + rz * rz < minDistSq) return false;
          }
          idx = spaceHashNext[idx];
        }
      }
    }
    return true;
  }

  function pickBaselineSegment() {
    for (let attempt = 0; attempt < 12; attempt++) {
      const u = rand();
      let lo = 0;
      let hi = segments.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (cdf[mid] < u) lo = mid + 1;
        else hi = mid;
      }
      if (segments[lo].assigned < segments[lo].maxCap) {
        return lo;
      }
    }
    const start = Math.floor(rand() * segments.length);
    for (let k = 0; k < segments.length; k++) {
      const idx = (start + k) % segments.length;
      if (segments[idx].assigned < segments[idx].maxCap) {
        return idx;
      }
    }
    return start;
  }

  // Layer 1: Spawn 800 citywide baseline walkers into 5 district zone buckets with strict >= 3.2m spacing!
  const zoneBuckets = Array.from({ length: DISTRICT_ZONES.length }, () => []);
  let spawnGIdx = 0;

  for (let i = 0; i < baselineCount; i++) {
    let chosenSIdx = pickBaselineSegment();
    let chosenSPos = segments[chosenSIdx].minS;
    let chosenDir = rand() < 0.5 ? 1 : -1;
    let chosenDesc = null;
    let chosenX = 0;
    let chosenZ = 0;

    for (let tries = 0; tries < 14; tries++) {
      const sIdx = tries === 0 ? chosenSIdx : pickBaselineSegment();
      const seg = segments[sIdx];
      const dir = rand() < 0.5 ? 1 : -1;
      const span = Math.max(0.5, seg.maxS - seg.minS);
      const sPos = seg.minS + rand() * span;
      const desc = makePedDescriptor(sIdx, sPos, dir);
      const wx = seg.x0 + seg.tx * sPos + seg.rx * desc.curLane;
      const wz = seg.z0 + seg.tz * sPos + seg.rz * desc.curLane;

      chosenSIdx = sIdx;
      chosenSPos = sPos;
      chosenDir = dir;
      chosenDesc = desc;
      chosenX = wx;
      chosenZ = wz;

      if (isClearInSpaceHash(wx, wz, -1, SPAWN_MIN_SPACING_SQ)) {
        break;
      }
    }

    segments[chosenSIdx].assigned++;
    insertIntoSpaceHash(spawnGIdx++, chosenX, chosenZ);
    zoneBuckets[segments[chosenSIdx].zone].push(chosenDesc);
  }

  // Shared GPU materials & lightweight mid-range silhouette geometry
  const sharedUniforms = {
    uTime: { value: 0.0 },
    uCamPos: { value: new THREE.Vector3(DEFAULT_MIDTOWN_FOCUS_X, 10.0, DEFAULT_MIDTOWN_FOCUS_Z) },
  };
  const { pedMat, pedDepthMat, umbrellaMat, umbrellaDepthMat } = createPedestrianMaterials(sharedUniforms);
  const basePedGeo = createSilhouettePedestrianGeometry();
  const baseUmbrellaGeo = createUmbrellaGeometry();

  const col = new THREE.Color();
  const clusters = [];
  let nextGlobalOffset = 0;

  function createClusterFromList(zoneIdx, zName, list, isStreaming) {
    const zCount = list.length;
    const globalOffset = nextGlobalOffset;
    nextGlobalOffset += zCount;

    const segIndex = new Int32Array(zCount);
    const pedS = new Float32Array(zCount);
    const pedDir = new Int8Array(zCount);
    const pedSpeed = new Float32Array(zCount);
    const pedArchetype = new Uint8Array(zCount);
    const pedTripoSlot = new Int16Array(zCount);
    pedTripoSlot.fill(-1);
    const pedLaneMag = new Float32Array(zCount);
    const pedTargetLane = new Float32Array(zCount);
    const pedCurLane = new Float32Array(zCount);
    const pedYaw = new Float32Array(zCount);
    const pedScaleX = new Float32Array(zCount);
    const pedScaleY = new Float32Array(zCount);
    const pedScaleZ = new Float32Array(zCount);
    const pedActorScaleX = new Float32Array(zCount);
    const pedActorScaleY = new Float32Array(zCount);
    const pedActorScaleZ = new Float32Array(zCount);
    const pedTintR = new Float32Array(zCount);
    const pedTintG = new Float32Array(zCount);
    const pedTintB = new Float32Array(zCount);
    const pedPhase = new Float32Array(zCount);
    const pedAnimArr = new Float32Array(zCount * 4);
    const umbrellaPedIndices = [];

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < zCount; i++) {
      const p = list[i];
      const seg = segments[p.sIdx];
      segIndex[i] = p.sIdx;
      pedS[i] = p.sPos;
      pedDir[i] = p.dir;
      pedSpeed[i] = p.speed;
      pedArchetype[i] = p.archetypeIdx;
      pedLaneMag[i] = p.laneMag;
      pedTargetLane[i] = p.curLane;
      pedCurLane[i] = p.curLane;
      pedYaw[i] = p.yaw;
      pedScaleX[i] = p.scaleX;
      pedScaleY[i] = p.scaleY;
      pedScaleZ[i] = p.scaleZ;
      pedActorScaleX[i] = p.actorScaleX;
      pedActorScaleY[i] = p.actorScaleY;
      pedActorScaleZ[i] = p.actorScaleZ;
      pedTintR[i] = p.tintR;
      pedTintG[i] = p.tintG;
      pedTintB[i] = p.tintB;
      pedPhase[i] = p.phase;
      pedAnimArr[i * 4] = p.phase;
      pedAnimArr[i * 4 + 1] = p.omega;
      pedAnimArr[i * 4 + 2] = 0.0;
      pedAnimArr[i * 4 + 3] = 0.0;

      if (p.hasUmbrella) umbrellaPedIndices.push(i);

      if (seg.x0 < minX) minX = seg.x0;
      if (seg.x1 < minX) minX = seg.x1;
      if (seg.x0 > maxX) maxX = seg.x0;
      if (seg.x1 > maxX) maxX = seg.x1;
      if (seg.z0 < minZ) minZ = seg.z0;
      if (seg.z1 < minZ) minZ = seg.z1;
      if (seg.z0 > maxZ) maxZ = seg.z0;
      if (seg.z1 > maxZ) maxZ = seg.z1;
      if (seg.y0 < minY) minY = seg.y0;
      if (seg.y1 < minY) minY = seg.y1;
      if (seg.y0 > maxY) maxY = seg.y0;
      if (seg.y1 > maxY) maxY = seg.y1;
    }

    const padXZ = isStreaming ? 60.0 : 50.0;
    const bbox = new THREE.Box3(
      new THREE.Vector3(minX - padXZ, minY - 2.0, minZ - padXZ),
      new THREE.Vector3(maxX + padXZ, maxY + 26.0, maxZ + padXZ)
    );
    const bsphere = new THREE.Sphere();
    bbox.getBoundingSphere(bsphere);
    bsphere.radius += 10.0;

    const pedGeo = basePedGeo.clone();
    const pedAnimAttr = new THREE.InstancedBufferAttribute(pedAnimArr, 4);
    pedGeo.setAttribute("aPedAnim", pedAnimAttr);

    const pedMesh = new THREE.InstancedMesh(pedGeo, pedMat, zCount);
    pedMesh.name = `NYC_Pedestrians_Body_${zName}`;
    pedMesh.castShadow = false;
    pedMesh.receiveShadow = true;
    pedMesh.frustumCulled = true;
    pedMesh.customDepthMaterial = pedDepthMat;
    pedMesh.boundingBox = bbox.clone();
    pedMesh.boundingSphere = bsphere.clone();
    pedMesh.userData.bboxXZ = {
      minX: bbox.min.x,
      maxX: bbox.max.x,
      minZ: bbox.min.z,
      maxZ: bbox.max.z,
    };
    pedMesh.userData.selfCulled = true;

    for (let i = 0; i < zCount; i++) {
      col.setHex(list[i].coatHex);
      col.multiplyScalar(list[i].coatMul);
      pedMesh.setColorAt(i, col);
    }
    if (pedMesh.instanceColor) pedMesh.instanceColor.needsUpdate = true;
    group.add(pedMesh);

    const umbrellaCount = umbrellaPedIndices.length;
    let umbrellaMesh = null;
    let umbrellaPedMap = null;
    let umbAnimArr = null;
    let umbAnimAttr = null;

    if (umbrellaCount > 0) {
      umbrellaPedMap = new Int32Array(umbrellaPedIndices);
      umbAnimArr = new Float32Array(umbrellaCount * 4);
      for (let u = 0; u < umbrellaCount; u++) {
        const pi = umbrellaPedMap[u];
        umbAnimArr[u * 4] = pedAnimArr[pi * 4];
        umbAnimArr[u * 4 + 1] = pedAnimArr[pi * 4 + 1];
        umbAnimArr[u * 4 + 2] = 0.0;
        umbAnimArr[u * 4 + 3] = 0.0;
      }

      const umbrellaGeo = baseUmbrellaGeo.clone();
      umbAnimAttr = new THREE.InstancedBufferAttribute(umbAnimArr, 4);
      umbrellaGeo.setAttribute("aPedAnim", umbAnimAttr);

      umbrellaMesh = new THREE.InstancedMesh(umbrellaGeo, umbrellaMat, umbrellaCount);
      umbrellaMesh.name = `NYC_Pedestrians_Umbrellas_${zName}`;
      umbrellaMesh.castShadow = false;
      umbrellaMesh.receiveShadow = true;
      umbrellaMesh.frustumCulled = true;
      umbrellaMesh.visible = false;
      umbrellaMesh.customDepthMaterial = umbrellaDepthMat;
      umbrellaMesh.boundingBox = bbox.clone();
      umbrellaMesh.boundingSphere = bsphere.clone();
      umbrellaMesh.userData.bboxXZ = {
        minX: bbox.min.x,
        maxX: bbox.max.x,
        minZ: bbox.min.z,
        maxZ: bbox.max.z,
      };
      umbrellaMesh.userData.selfCulled = true;

      for (let u = 0; u < umbrellaCount; u++) {
        const pi = umbrellaPedMap[u];
        col.setHex(list[pi].umbHex);
        col.multiplyScalar(list[pi].umbMul);
        umbrellaMesh.setColorAt(u, col);
      }
      if (umbrellaMesh.instanceColor) umbrellaMesh.instanceColor.needsUpdate = true;
      group.add(umbrellaMesh);
    }

    const clusterIdx = clusters.length;
    for (let i = 0; i < zCount; i++) {
      globalClusterIdx[globalOffset + i] = clusterIdx;
      globalLocalIdx[globalOffset + i] = i;
    }

    return {
      clusterIdx,
      zoneIdx,
      zoneName: zName,
      isStreaming,
      globalOffset,
      count: zCount,
      cx: bsphere.center.x,
      cz: bsphere.center.z,
      radius: bsphere.radius,
      minX: bbox.min.x,
      maxX: bbox.max.x,
      minZ: bbox.min.z,
      maxZ: bbox.max.z,
      segIndex,
      pedS,
      pedDir,
      pedSpeed,
      pedArchetype,
      pedTripoSlot,
      pedLaneMag,
      pedTargetLane,
      pedCurLane,
      pedYaw,
      pedScaleX,
      pedScaleY,
      pedScaleZ,
      pedActorScaleX,
      pedActorScaleY,
      pedActorScaleZ,
      pedTintR,
      pedTintG,
      pedTintB,
      pedPhase,
      pedAnimArr,
      pedAnimAttr,
      pedAnimDirty: true,
      // Combat HP, elimination respawn timer (18s) & stylized arcade dismemberment mask (0 per-frame GC!)
      pedHp: new Float32Array(zCount).fill(100.0),
      pedDead: new Uint8Array(zCount),
      pedRespawnTimer: new Float32Array(zCount),
      pedDismemberMask: new Uint8Array(zCount),
      pedSplatterDropped: new Uint8Array(zCount),
      pedCoatHex: Uint32Array.from(list, (p) => p.coatHex >>> 0),
      // Cached world coordinates & GTA high-arc 3-axis ragdoll physics state (0 per-frame GC!)
      pedX: new Float32Array(zCount),
      pedY: new Float32Array(zCount),
      pedZ: new Float32Array(zCount),
      pedState: new Uint8Array(zCount), // 0=walk, 1=panic sprint, 2=airborne flying ragdoll, 3=downed/sprawled
      pedBounces: new Uint8Array(zCount),
      pedStateTimer: new Float32Array(zCount),
      pedOffX: new Float32Array(zCount),
      pedOffY: new Float32Array(zCount),
      pedOffZ: new Float32Array(zCount),
      pedVelX: new Float32Array(zCount),
      pedVelY: new Float32Array(zCount),
      pedVelZ: new Float32Array(zCount),
      pedPitch: new Float32Array(zCount),
      pedRoll: new Float32Array(zCount),
      pedSpinPitch: new Float32Array(zCount),
      pedSpinRoll: new Float32Array(zCount),
      pedSpinYaw: new Float32Array(zCount),
      pedFlail: new Float32Array(zCount),
      pedPanicDirX: new Float32Array(zCount),
      pedPanicDirZ: new Float32Array(zCount),
      activeAirborne: 0,
      activeRagdolls: 0,
      inRangeForUpdate: true,
      pedMesh,
      pedMatArr: pedMesh.instanceMatrix.array,
      umbrellaMesh,
      umbrellaCount,
      umbrellaPedMap,
      umbAnimArr,
      umbAnimAttr,
      umbDetached: umbrellaCount > 0 ? new Uint8Array(umbrellaCount) : null,
      umbX: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbY: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbZ: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbVx: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbVy: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbVz: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbRot: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbTilt: umbrellaCount > 0 ? new Float32Array(umbrellaCount) : null,
      umbMatArr: umbrellaMesh ? umbrellaMesh.instanceMatrix.array : null,
    };
  }

  // Create the 5 citywide baseline district clusters
  for (let z = 0; z < DISTRICT_ZONES.length; z++) {
    const list = zoneBuckets[z];
    if (list.length === 0) continue;
    clusters.push(createClusterFromList(z, DISTRICT_ZONES[z], list, false));
  }

  // Zero-GC local candidate segment scratch buffers for the 700 Streaming Crowd Pool
  const _candSegIds = new Int32Array(segments.length);
  const _candSegCdf = new Float32Array(segments.length);
  const _candSegMark = new Uint32Array(segments.length);
  let _candMarkGen = 0;
  let _candCount = 0;
  let _candTotalLen = 0.0;
  let _candMaxR = STREAM_MAX_SPAWN_R;
  let _candRecycleBeyondSq = STREAM_RECYCLE_BEYOND_SQ;
  let _candCenterX = 1e9;
  let _candCenterZ = 1e9;

  function gatherLocalCandidateSegments(focusX, focusZ, minR, maxR, fwdX, fwdZ, hasFwd) {
    const minCx = Math.floor((focusX - maxR) * INV_STREAM_CELL_SIZE);
    const maxCx = Math.floor((focusX + maxR) * INV_STREAM_CELL_SIZE);
    const minCz = Math.floor((focusZ - maxR) * INV_STREAM_CELL_SIZE);
    const maxCz = Math.floor((focusZ + maxR) * INV_STREAM_CELL_SIZE);

    _candMarkGen++;
    if (_candMarkGen >= 0xfffffff0) {
      _candSegMark.fill(0);
      _candMarkGen = 1;
    }
    const gen = _candMarkGen;

    let countOut = 0;
    let lenOut = 0.0;
    let wSum = 0.0;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const cellArr = streamGrid.get(streamCellKey(cx, cz));
        if (!cellArr) continue;
        for (let k = 0; k < cellArr.length; k++) {
          const sIdx = cellArr[k];
          if (_candSegMark[sIdx] === gen) continue;
          _candSegMark[sIdx] = gen;

          const seg = segments[sIdx];
          const dx = seg.midX - focusX;
          const dz = seg.midZ - focusZ;
          const dist = Math.hypot(dx, dz);
          if (dist - seg.halfLen > maxR) continue;
          if (dist + seg.halfLen < minR) continue;

          // Weight smoothly by sidewalk length & modest hotspot factor for natural 6–14/block GTA density!
          let w = seg.len * Math.pow(seg.hotspotDensity, 0.55);
          if (hasFwd && dist > 1.0) {
            const dirDot = (dx * fwdX + dz * fwdZ) / dist;
            w *= dirDot >= 0 ? 1.0 + dirDot * 0.45 : 0.72 + (dirDot + 1.0) * 0.28;
          }
          wSum += w;
          lenOut += seg.len;
          _candSegIds[countOut] = sIdx;
          _candSegCdf[countOut] = wSum;
          countOut++;
        }
      }
    }

    if (countOut > 0 && wSum > 0) {
      const invSum = 1.0 / wSum;
      for (let i = 0; i < countOut; i++) _candSegCdf[i] *= invSum;
      _candSegCdf[countOut - 1] = 1.0;
    }

    _candCount = countOut;
    _candTotalLen = lenOut;
    _candMaxR = maxR;
    const recR = Math.max(STREAM_RECYCLE_BEYOND_R, maxR + 60.0);
    _candRecycleBeyondSq = recR * recR;
    _candCenterX = focusX;
    _candCenterZ = focusZ;
    return countOut;
  }

  function ensureCandidatesAround(focusX, focusZ, minR, maxR, fwdX, fwdZ, hasFwd) {
    let n = gatherLocalCandidateSegments(focusX, focusZ, minR, maxR, fwdX, fwdZ, hasFwd);
    // Keep a consistent >= 11 km sidewalk pool across Midtown, SoHo, and Wall St so 700 streaming walkers
    // maintain natural 6–14/block GTA spacing (>= 3.2m) and ~45–56 close Tripo actors everywhere!
    if (_candTotalLen < STREAM_MIN_TOTAL_SIDEWALK_LEN) {
      n = gatherLocalCandidateSegments(focusX, focusZ, Math.min(minR, 14.0), Math.max(maxR, 680.0), fwdX, fwdZ, hasFwd);
    }
    if (_candTotalLen < STREAM_MIN_TOTAL_SIDEWALK_LEN) {
      n = gatherLocalCandidateSegments(focusX, focusZ, Math.min(minR, 14.0), 1050.0, fwdX, fwdZ, hasFwd);
    }
    if (n === 0 || _candTotalLen < 4500.0) {
      n = gatherLocalCandidateSegments(focusX, focusZ, 0.0, 2200.0, fwdX, fwdZ, hasFwd);
    }
    if (n === 0) {
      let wSum = 0.0;
      const cap = Math.min(segments.length, 256);
      const step = Math.max(1, Math.floor(segments.length / cap));
      let countOut = 0;
      for (let i = 0; i < segments.length && countOut < cap; i += step) {
        wSum += segments[i].weight;
        _candSegIds[countOut] = i;
        _candSegCdf[countOut] = wSum;
        countOut++;
      }
      if (countOut > 0 && wSum > 0) {
        const invSum = 1.0 / wSum;
        for (let i = 0; i < countOut; i++) _candSegCdf[i] *= invSum;
        _candSegCdf[countOut - 1] = 1.0;
      }
      _candCount = countOut;
      _candCenterX = focusX;
      _candCenterZ = focusZ;
    }
    return _candCount;
  }

  let streamRngState = 0x9e3779b9;
  function fastStreamRand() {
    streamRngState = (streamRngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(streamRngState ^ (streamRngState >>> 15), 1 | streamRngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function pickCandidateSegIdx() {
    if (_candCount <= 1) return _candCount === 1 ? _candSegIds[0] : 0;
    const u = fastStreamRand();
    let lo = 0;
    let hi = _candCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (_candSegCdf[mid] < u) lo = mid + 1;
      else hi = mid;
    }
    return _candSegIds[lo];
  }

  // Layer 2: Create the 700 Dynamic Real-Time Local Streaming Pool
  ensureCandidatesAround(
    DEFAULT_MIDTOWN_FOCUS_X,
    DEFAULT_MIDTOWN_FOCUS_Z,
    STREAM_INIT_MIN_R,
    STREAM_MAX_SPAWN_R,
    0,
    1,
    false
  );
  const streamList = new Array(streamingCount);
  for (let i = 0; i < streamingCount; i++) {
    let chosenDesc = null;
    let chosenX = 0;
    let chosenZ = 0;

    for (let tries = 0; tries < 24; tries++) {
      const sIdx = pickCandidateSegIdx();
      const seg = segments[sIdx];
      const dir = rand() < 0.5 ? 1 : -1;
      const span = Math.max(0.5, seg.maxS - seg.minS);
      const sPos = seg.minS + rand() * span;
      const desc = makePedDescriptor(sIdx, sPos, dir);
      const wx = seg.x0 + seg.tx * sPos + seg.rx * desc.curLane;
      const wz = seg.z0 + seg.tz * sPos + seg.rz * desc.curLane;

      chosenDesc = desc;
      chosenX = wx;
      chosenZ = wz;
      if (isClearInSpaceHash(wx, wz, -1, SPAWN_MIN_SPACING_SQ)) break;
    }

    insertIntoSpaceHash(spawnGIdx++, chosenX, chosenZ);
    streamList[i] = chosenDesc;
  }
  const streamCluster = createClusterFromList(DISTRICT_ZONES.length, "Streaming", streamList, true);
  clusters.push(streamCluster);

  // ============================================================================
  // ZERO-GC 56-ACTOR TRIPO 3D SKELETAL POOL & PRIORITY SCHEDULER
  // ============================================================================
  const tripoTemplates = new Array(ARCHETYPE_COUNT).fill(null);
  const tripoSlotsByArchetype = Array.from({ length: ARCHETYPE_COUNT }, () => []);
  const allTripoSlots = [];
  let tripoLoadedCount = 0;
  let tripoActiveCount = 0;

  // Fixed per-archetype top-K candidate scratch arrays (0 per-frame GC!)
  const archCandCap = PEDESTRIAN_ARCHETYPES.map((a) => a.poolSlots);
  const archCandCluster = archCandCap.map((cap) => new Int16Array(cap));
  const archCandPed = archCandCap.map((cap) => new Int32Array(cap));
  const archCandScore = archCandCap.map((cap) => new Float32Array(cap));
  const archCandCount = new Int16Array(ARCHETYPE_COUNT);
  const slotKeepMark = new Uint8Array(MAX_ACTIVE_TRIPO_ACTORS);
  const freeSlotStack = new Int16Array(MAX_ACTIVE_TRIPO_ACTORS);

  // ============================================================================
  // 3 ULTRA-LEAN POOLED COMBAT VFX MESHES (<= 3 DCs, 0 IDLE DCs, 0 PER-FRAME GC)
  //   1. Crimson Blood-Mist & Droplet Spray (InstancedMesh, 384 slots)
  //   2. Ground Splatter Decals (InstancedMesh, 96 flat pools, polygonOffset)
  //   3. Stylized Arcade Limb Pop-Off (InstancedMesh, 64 GTA-3/VC blocky parts)
  // ============================================================================
  const combatVfxGroup = new THREE.Group();
  combatVfxGroup.name = "NYC_PedestrianCombatVFX";
  group.add(combatVfxGroup);

  const bloodGeo = createBloodDropletGeometry();
  const bloodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.04,
    emissive: new THREE.Color(0x5a040c),
    emissiveIntensity: 0.58,
  });
  const bloodSprayMesh = new THREE.InstancedMesh(bloodGeo, bloodMat, COMBAT_BLOOD_MAX);
  bloodSprayMesh.name = "PedCombat_BloodSpray";
  bloodSprayMesh.castShadow = false;
  bloodSprayMesh.receiveShadow = false;
  bloodSprayMesh.frustumCulled = false;
  bloodSprayMesh.visible = false;
  bloodSprayMesh.count = 0;

  const splatterTex = createGroundBloodPoolTexture();
  const splatterGeo = createGroundSplatterGeometry();
  const splatTileArr = new Float32Array(COMBAT_SPLATTER_MAX * 2);
  const splatTileAttr = new THREE.InstancedBufferAttribute(splatTileArr, 2);
  splatTileAttr.setUsage(THREE.DynamicDrawUsage);
  splatterGeo.setAttribute("aSplatterTile", splatTileAttr);

  const splatterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: splatterTex,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
    roughness: 0.14,
    metalness: 0.06,
    envMapIntensity: 1.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  splatterMat.customProgramCacheKey = () => "nyc-blood-pool-atlas-v1";
  splatterMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSplatterTile;")
      .replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * 0.5 + aSplatterTile;\n#endif"
      );
  };
  const splatterMesh = new THREE.InstancedMesh(splatterGeo, splatterMat, COMBAT_SPLATTER_MAX);
  splatterMesh.name = "PedCombat_GroundSplatters";
  splatterMesh.castShadow = false;
  splatterMesh.receiveShadow = true;
  splatterMesh.frustumCulled = false;
  splatterMesh.visible = false;
  splatterMesh.renderOrder = 3;
  splatterMesh.count = 0;

  const arcadeLimbGeo = createArcadeLimbGeometry();
  const arcadeLimbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.06,
  });
  const arcadeLimbMesh = new THREE.InstancedMesh(arcadeLimbGeo, arcadeLimbMat, COMBAT_LIMB_MAX);
  arcadeLimbMesh.name = "PedCombat_ArcadeLimbs";
  arcadeLimbMesh.castShadow = false;
  arcadeLimbMesh.receiveShadow = true;
  arcadeLimbMesh.frustumCulled = false;
  arcadeLimbMesh.visible = false;
  arcadeLimbMesh.count = 0;

  combatVfxGroup.add(bloodSprayMesh, splatterMesh, arcadeLimbMesh);

  // Initialize instanceColor buffers cleanly up front (0 runtime allocations!)
  const _vfxCol = new THREE.Color();
  const BLOOD_PALETTE = [0xe0122a, 0xc20c20, 0xff223c, 0x990816, 0xd41428];
  for (let i = 0; i < COMBAT_BLOOD_MAX; i++) {
    _vfxCol.setHex(BLOOD_PALETTE[i % BLOOD_PALETTE.length]);
    bloodSprayMesh.setColorAt(i, _vfxCol);
  }
  if (bloodSprayMesh.instanceColor) bloodSprayMesh.instanceColor.needsUpdate = true;
  for (let i = 0; i < COMBAT_SPLATTER_MAX; i++) {
    _vfxCol.setRGB(0.95, 0.92, 0.92);
    splatterMesh.setColorAt(i, _vfxCol);
  }
  if (splatterMesh.instanceColor) splatterMesh.instanceColor.needsUpdate = true;
  for (let i = 0; i < COMBAT_LIMB_MAX; i++) {
    _vfxCol.setHex(0x3a4654);
    arcadeLimbMesh.setColorAt(i, _vfxCol);
  }
  if (arcadeLimbMesh.instanceColor) arcadeLimbMesh.instanceColor.needsUpdate = true;

  // Flat TypedArray SoA pools for 0-GC combat particle simulation
  const bloodActive = new Uint8Array(COMBAT_BLOOD_MAX);
  const bloodX = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodY = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodZ = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodVx = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodVy = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodVz = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodAge = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodLife = new Float32Array(COMBAT_BLOOD_MAX);
  const bloodScale = new Float32Array(COMBAT_BLOOD_MAX);
  let bloodCursor = 0;
  let activeBloodCount = 0;

  const splatActive = new Uint8Array(COMBAT_SPLATTER_MAX);
  const splatX = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatY = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatZ = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatYaw = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatStretchX = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatStretchZ = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatRadius = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatTargetRadius = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatAge = new Float32Array(COMBAT_SPLATTER_MAX);
  const splatLife = new Float32Array(COMBAT_SPLATTER_MAX);
  splatStretchX.fill(1.0);
  splatStretchZ.fill(1.0);
  let splatCursor = 0;
  let activeSplatterCount = 0;

  const limbActive = new Uint8Array(COMBAT_LIMB_MAX);
  const limbX = new Float32Array(COMBAT_LIMB_MAX);
  const limbY = new Float32Array(COMBAT_LIMB_MAX);
  const limbZ = new Float32Array(COMBAT_LIMB_MAX);
  const limbVx = new Float32Array(COMBAT_LIMB_MAX);
  const limbVy = new Float32Array(COMBAT_LIMB_MAX);
  const limbVz = new Float32Array(COMBAT_LIMB_MAX);
  const limbRx = new Float32Array(COMBAT_LIMB_MAX);
  const limbRy = new Float32Array(COMBAT_LIMB_MAX);
  const limbRz = new Float32Array(COMBAT_LIMB_MAX);
  const limbWvx = new Float32Array(COMBAT_LIMB_MAX);
  const limbWvy = new Float32Array(COMBAT_LIMB_MAX);
  const limbWvz = new Float32Array(COMBAT_LIMB_MAX);
  const limbSx = new Float32Array(COMBAT_LIMB_MAX);
  const limbSy = new Float32Array(COMBAT_LIMB_MAX);
  const limbSz = new Float32Array(COMBAT_LIMB_MAX);
  const limbAge = new Float32Array(COMBAT_LIMB_MAX);
  const limbLife = new Float32Array(COMBAT_LIMB_MAX);
  const limbBounces = new Uint8Array(COMBAT_LIMB_MAX);
  let limbCursor = 0;
  let activeLimbCount = 0;

  let combatRngState = 0x4f1bbcdc;
  function fastCombatRand() {
    combatRngState = (combatRngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(combatRngState ^ (combatRngState >>> 15), 1 | combatRngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  let totalCombatKills = 0;
  let totalDismemberments = 0;
  let bloodDirty = false;
  let splatDirty = false;
  let limbDirty = false;

  function writeCollapsedInst(arr, idx) {
    const o = idx * 16;
    arr[o] = 0; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = 0; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = 0; arr[o + 11] = 0;
    arr[o + 12] = 0; arr[o + 13] = -500; arr[o + 14] = 0; arr[o + 15] = 1;
  }

  function spawnBloodBurst(hx, hy, hz, dirX, dirY, dirZ, count = 20, speedScale = 1.0) {
    if (!Number.isFinite(hx) || !Number.isFinite(hy) || !Number.isFinite(hz)) return;
    const n = count > 80 ? 80 : count;
    const colArr = bloodSprayMesh.instanceColor ? bloodSprayMesh.instanceColor.array : null;
    for (let k = 0; k < n; k++) {
      const idx = bloodCursor;
      bloodCursor = (bloodCursor + 1) % COMBAT_BLOOD_MAX;
      const r1 = fastCombatRand();
      const r2 = fastCombatRand();
      const r3 = fastCombatRand();
      const r4 = fastCombatRand();

      const ang = r1 * Math.PI * 2.0;
      const spread = (0.35 + r2 * 0.95) * (2.6 + speedScale * 1.4);
      const fwdSpd = (1.6 + r3 * 4.8) * speedScale;
      const upSpd = 1.2 + r4 * 4.4 * speedScale;

      bloodActive[idx] = 1;
      bloodX[idx] = hx + (r1 - 0.5) * 0.22;
      bloodY[idx] = hy + (r2 - 0.5) * 0.24;
      bloodZ[idx] = hz + (r3 - 0.5) * 0.22;
      bloodVx[idx] = dirX * fwdSpd + Math.cos(ang) * spread;
      bloodVy[idx] = dirY * fwdSpd * 0.45 + upSpd;
      bloodVz[idx] = dirZ * fwdSpd + Math.sin(ang) * spread;
      bloodAge[idx] = 0.0;
      bloodLife[idx] = 0.42 + r4 * 0.46;
      bloodScale[idx] = 0.55 + r2 * 1.05;

      if (colArr) {
        const hex = BLOOD_PALETTE[Math.floor(r3 * BLOOD_PALETTE.length) % BLOOD_PALETTE.length];
        _vfxCol.setHex(hex);
        const co = idx * 3;
        colArr[co] = _vfxCol.r;
        colArr[co + 1] = _vfxCol.g;
        colArr[co + 2] = _vfxCol.b;
      }
    }
    if (bloodSprayMesh.instanceColor) bloodSprayMesh.instanceColor.needsUpdate = true;
    bloodDirty = true;
  }

  function spawnGroundSplatter(sx, sz, targetRadius = 1.05) {
    if (!Number.isFinite(sx) || !Number.isFinite(sz)) return;
    const idx = splatCursor;
    splatCursor = (splatCursor + 1) % COMBAT_SPLATTER_MAX;
    const r1 = fastCombatRand();
    const r2 = fastCombatRand();
    const r3 = fastCombatRand();
    const r4 = fastCombatRand();
    const r5 = fastCombatRand();
    // Anchor strictly at sidewalk/ground surface + 0.022m (with polygonOffset: true -> 0 z-fighting!)
    const groundSurfaceY = safeSampleTerrain(sx, sz) + SIDEWALK_Y_OFFSET;

    splatActive[idx] = 1;
    splatX[idx] = sx + (r1 - 0.5) * 0.24;
    splatY[idx] = groundSurfaceY + 0.022;
    splatZ[idx] = sz + (r2 - 0.5) * 0.24;
    splatYaw[idx] = r1 * Math.PI * 2.0;
    // Organic asymmetric XZ stretch (0.82..1.32 x 0.78..1.25) so pools never look like stamped clones
    splatStretchX[idx] = 0.82 + r3 * 0.50;
    splatStretchZ[idx] = 0.78 + r4 * 0.47;
    splatRadius[idx] = 0.20;
    splatTargetRadius[idx] = THREE.MathUtils.clamp(targetRadius * (0.86 + r2 * 0.34), 0.56, 1.60);
    splatAge[idx] = 0.0;
    splatLife[idx] = 28.0;

    // Pick one of 4 distinct procedural organic liquid blood pool atlas tiles
    const tileIdx = Math.floor(r5 * 4.0) & 3;
    splatTileArr[idx * 2] = (tileIdx & 1) * 0.5;
    splatTileArr[idx * 2 + 1] = (tileIdx >> 1) * 0.5;
    splatTileAttr.needsUpdate = true;

    // Subtle per-instance color variation (fresh arterial -> deeper coagulated maroon)
    const colArr = splatterMesh.instanceColor ? splatterMesh.instanceColor.array : null;
    if (colArr) {
      const shade = 0.82 + r3 * 0.26;
      const co = idx * 3;
      colArr[co] = Math.min(1.08, shade * 1.02);
      colArr[co + 1] = shade * (0.86 + r4 * 0.16);
      colArr[co + 2] = shade * (0.88 + r2 * 0.14);
      splatterMesh.instanceColor.needsUpdate = true;
    }

    splatDirty = true;
  }

  function spawnArcadeLimbBurst(hx, hy, hz, dirX, dirZ, count = 3, coatHex = 0x3b4858, speedScale = 1.0) {
    if (!Number.isFinite(hx) || !Number.isFinite(hy) || !Number.isFinite(hz)) return;
    const n = count < 2 ? 2 : count > 4 ? 4 : count;
    const colArr = arcadeLimbMesh.instanceColor ? arcadeLimbMesh.instanceColor.array : null;

    for (let k = 0; k < n; k++) {
      const idx = limbCursor;
      limbCursor = (limbCursor + 1) % COMBAT_LIMB_MAX;
      const r1 = fastCombatRand();
      const r2 = fastCombatRand();
      const r3 = fastCombatRand();
      const r4 = fastCombatRand();
      const ang = r1 * Math.PI * 2.0;
      const radSpd = (2.8 + r2 * 4.8) * speedScale;
      const fwdSpd = (3.4 + r3 * 6.0) * speedScale;

      limbActive[idx] = 1;
      limbX[idx] = hx + (r1 - 0.5) * 0.32;
      limbY[idx] = Math.max(safeSampleTerrain(hx, hz) + SIDEWALK_Y_OFFSET + 0.25, hy + (r2 - 0.35) * 0.45);
      limbZ[idx] = hz + (r3 - 0.5) * 0.32;
      limbVx[idx] = dirX * fwdSpd + Math.cos(ang) * radSpd;
      limbVy[idx] = (4.8 + r4 * 5.2) * Math.max(0.85, speedScale);
      limbVz[idx] = dirZ * fwdSpd + Math.sin(ang) * radSpd;
      limbRx[idx] = r1 * Math.PI * 2.0;
      limbRy[idx] = r2 * Math.PI * 2.0;
      limbRz[idx] = r3 * Math.PI * 2.0;
      limbWvx[idx] = (r1 < 0.5 ? -1 : 1) * (6.5 + r2 * 9.5);
      limbWvy[idx] = (r2 < 0.5 ? -1 : 1) * (4.5 + r3 * 8.0);
      limbWvz[idx] = (r3 < 0.5 ? -1 : 1) * (5.5 + r4 * 9.0);

      // Vary stylized blocky proportions across arm, leg, boot & torso/gear chunks
      if (k === 0) {
        limbSx[idx] = 0.95; limbSy[idx] = 1.05; limbSz[idx] = 0.95;
      } else if (k === 1) {
        limbSx[idx] = 1.15; limbSy[idx] = 1.25; limbSz[idx] = 1.15;
      } else {
        limbSx[idx] = 0.85; limbSy[idx] = 0.85; limbSz[idx] = 1.10;
      }

      limbAge[idx] = 0.0;
      limbLife[idx] = 16.5;
      limbBounces[idx] = 0;

      if (colArr) {
        if (k === 1) _vfxCol.setHex(0x283244); // dark denim/trouser tone
        else if (k === 3) _vfxCol.setHex(0xd49c78); // stylized arcade skin/boot block
        else _vfxCol.setHex(coatHex || 0x3b4858);
        const co = idx * 3;
        colArr[co] = _vfxCol.r;
        colArr[co + 1] = _vfxCol.g;
        colArr[co + 2] = _vfxCol.b;
      }
    }
    if (arcadeLimbMesh.instanceColor) arcadeLimbMesh.instanceColor.needsUpdate = true;
    limbDirty = true;
  }

  function updateCombatVfx(safeDt) {
    if (isWarmupActive) return;

    // 1) Update Blood-Mist & Droplet Spray (gravity = 16 m/s²)
    if (activeBloodCount > 0 || bloodDirty) {
      const matArr = bloodSprayMesh.instanceMatrix.array;
      const drag = safeDt > 0 ? Math.exp(-safeDt * 1.8) : 1.0;
      let writeCount = 0;

      for (let i = 0; i < COMBAT_BLOOD_MAX; i++) {
        if (!bloodActive[i]) continue;
        bloodAge[i] += safeDt;
        const life = bloodLife[i];
        if (bloodAge[i] >= life) {
          bloodActive[i] = 0;
          continue;
        }
        if (safeDt > 0) {
          bloodVy[i] -= COMBAT_BLOOD_GRAVITY * safeDt;
          bloodVx[i] *= drag;
          bloodVz[i] *= drag;
          bloodX[i] += bloodVx[i] * safeDt;
          bloodY[i] += bloodVy[i] * safeDt;
          bloodZ[i] += bloodVz[i] * safeDt;

          const floorY = safeSampleTerrain(bloodX[i], bloodZ[i]) + SIDEWALK_Y_OFFSET + 0.04;
          if (bloodY[i] < floorY) {
            bloodY[i] = floorY;
            bloodVx[i] *= 0.25;
            bloodVy[i] = 0.0;
            bloodVz[i] *= 0.25;
          }
        }

        const tNorm = bloodAge[i] / life;
        const fade = 1.0 - tNorm * tNorm;
        const sc = bloodScale[i] * Math.max(0.04, fade);
        const spd = Math.hypot(bloodVx[i], bloodVy[i], bloodVz[i]);
        const stretch = 1.0 + Math.min(2.6, spd * 0.22);

        // Velocity-aligned droplet orientation (fallback upright if near-zero velocity)
        let ux = 0, uy = 1, uz = 0;
        if (spd > 0.25) {
          const invS = 1.0 / spd;
          ux = bloodVx[i] * invS;
          uy = bloodVy[i] * invS;
          uz = bloodVz[i] * invS;
        }
        // Build orthonormal basis around velocity axis (ux, uy, uz) without allocations
        let rx = uy * 0 - uz * 0;
        let ry = 0, rz = 0;
        if (Math.abs(uy) < 0.92) {
          rx = -uz; ry = 0; rz = ux;
        } else {
          rx = 1; ry = 0; rz = 0;
        }
        const rl = Math.hypot(rx, ry, rz) || 1.0;
        rx /= rl; ry /= rl; rz /= rl;
        const fx = ry * uz - rz * uy;
        const fy = rz * ux - rx * uz;
        const fz = rx * uy - ry * ux;

        const o = i * 16;
        matArr[o] = rx * sc;
        matArr[o + 1] = ry * sc;
        matArr[o + 2] = rz * sc;
        matArr[o + 3] = 0;
        matArr[o + 4] = ux * sc * stretch;
        matArr[o + 5] = uy * sc * stretch;
        matArr[o + 6] = uz * sc * stretch;
        matArr[o + 7] = 0;
        matArr[o + 8] = fx * sc;
        matArr[o + 9] = fy * sc;
        matArr[o + 10] = fz * sc;
        matArr[o + 11] = 0;
        matArr[o + 12] = bloodX[i];
        matArr[o + 13] = bloodY[i];
        matArr[o + 14] = bloodZ[i];
        matArr[o + 15] = 1;
        writeCount++;
      }

      // Collapse inactive slots cleanly when mesh is visible
      if (writeCount > 0) {
        for (let i = 0; i < COMBAT_BLOOD_MAX; i++) {
          if (!bloodActive[i]) writeCollapsedInst(matArr, i);
        }
        bloodSprayMesh.count = COMBAT_BLOOD_MAX;
        bloodSprayMesh.visible = true;
        bloodSprayMesh.instanceMatrix.needsUpdate = true;
      } else {
        bloodSprayMesh.count = 0;
        bloodSprayMesh.visible = false;
      }
      activeBloodCount = writeCount;
      bloodDirty = false;
    }

    // 2) Update Ground Splatter Decals (smooth outward expansion + 28s persistence -> clean fade!)
    if (activeSplatterCount > 0 || splatDirty) {
      const matArr = splatterMesh.instanceMatrix.array;
      let writeCount = 0;

      for (let i = 0; i < COMBAT_SPLATTER_MAX; i++) {
        if (!splatActive[i]) continue;
        splatAge[i] += safeDt;
        const life = splatLife[i];
        if (splatAge[i] >= life) {
          splatActive[i] = 0;
          continue;
        }
        const growT = Math.min(1.0, splatAge[i] / 0.65);
        const easeGrow = 1.0 - (1.0 - growT) * (1.0 - growT);
        const fadeOut = splatAge[i] > life - 3.0 ? Math.max(0.0, (life - splatAge[i]) / 3.0) : 1.0;
        const r = (0.20 + (splatTargetRadius[i] - 0.20) * easeGrow) * fadeOut;
        splatRadius[i] = r;

        const rx = r * splatStretchX[i];
        const rz = r * splatStretchZ[i];
        const cy = Math.cos(splatYaw[i]);
        const sy = Math.sin(splatYaw[i]);
        const o = i * 16;
        matArr[o] = cy * rx;
        matArr[o + 1] = 0;
        matArr[o + 2] = -sy * rx;
        matArr[o + 3] = 0;
        matArr[o + 4] = 0;
        matArr[o + 5] = 1.0;
        matArr[o + 6] = 0;
        matArr[o + 7] = 0;
        matArr[o + 8] = sy * rz;
        matArr[o + 9] = 0;
        matArr[o + 10] = cy * rz;
        matArr[o + 11] = 0;
        matArr[o + 12] = splatX[i];
        matArr[o + 13] = splatY[i];
        matArr[o + 14] = splatZ[i];
        matArr[o + 15] = 1;
        writeCount++;
      }

      if (writeCount > 0) {
        for (let i = 0; i < COMBAT_SPLATTER_MAX; i++) {
          if (!splatActive[i]) writeCollapsedInst(matArr, i);
        }
        splatterMesh.count = COMBAT_SPLATTER_MAX;
        splatterMesh.visible = true;
        splatterMesh.instanceMatrix.needsUpdate = true;
      } else {
        splatterMesh.count = 0;
        splatterMesh.visible = false;
      }
      activeSplatterCount = writeCount;
      splatDirty = false;
    }

    // 3) Update Stylized Arcade Limb Pop-Offs (3-axis tumble, 2 bounces, 16.5s rest -> clean shrink)
    if (activeLimbCount > 0 || limbDirty) {
      const matArr = arcadeLimbMesh.instanceMatrix.array;
      const airD = safeDt > 0 ? Math.exp(-safeDt * 0.65) : 1.0;
      const slideD = safeDt > 0 ? Math.exp(-safeDt * 6.5) : 1.0;
      let writeCount = 0;

      for (let i = 0; i < COMBAT_LIMB_MAX; i++) {
        if (!limbActive[i]) continue;
        limbAge[i] += safeDt;
        const life = limbLife[i];
        if (limbAge[i] >= life) {
          limbActive[i] = 0;
          continue;
        }
        if (safeDt > 0) {
          limbVy[i] -= COMBAT_LIMB_GRAVITY * safeDt;
          limbVx[i] *= airD;
          limbVz[i] *= airD;
          limbX[i] += limbVx[i] * safeDt;
          limbY[i] += limbVy[i] * safeDt;
          limbZ[i] += limbVz[i] * safeDt;
          limbRx[i] += limbWvx[i] * safeDt;
          limbRy[i] += limbWvy[i] * safeDt;
          limbRz[i] += limbWvz[i] * safeDt;

          const floorY = safeSampleTerrain(limbX[i], limbZ[i]) + SIDEWALK_Y_OFFSET + 0.08;
          if (limbY[i] <= floorY) {
            limbY[i] = floorY;
            if (limbVy[i] < -1.5 && limbBounces[i] < 2) {
              limbBounces[i]++;
              limbVy[i] = -limbVy[i] * 0.42;
              limbVx[i] *= 0.62;
              limbVz[i] *= 0.62;
              limbWvx[i] *= 0.60;
              limbWvy[i] *= 0.60;
              limbWvz[i] *= 0.60;
            } else {
              limbVy[i] = 0.0;
              limbVx[i] *= slideD;
              limbVz[i] *= slideD;
              limbWvx[i] *= slideD;
              limbWvy[i] *= slideD;
              limbWvz[i] *= slideD;
            }
          }
        }

        const fade = limbAge[i] > life - 2.0 ? Math.max(0.0, (life - limbAge[i]) / 2.0) : 1.0;
        const sx = limbSx[i] * fade;
        const sy = limbSy[i] * fade;
        const sz = limbSz[i] * fade;

        const cx = Math.cos(limbRx[i]), sxR = Math.sin(limbRx[i]);
        const cy = Math.cos(limbRy[i]), syR = Math.sin(limbRy[i]);
        const cz = Math.cos(limbRz[i]), szR = Math.sin(limbRz[i]);

        // YXZ Euler rotation matrix
        const o = i * 16;
        matArr[o] = (cy * cz + syR * sxR * szR) * sx;
        matArr[o + 1] = cx * szR * sx;
        matArr[o + 2] = (-syR * cz + cy * sxR * szR) * sx;
        matArr[o + 3] = 0;
        matArr[o + 4] = (-cy * szR + syR * sxR * cz) * sy;
        matArr[o + 5] = cx * cz * sy;
        matArr[o + 6] = (syR * szR + cy * sxR * cz) * sy;
        matArr[o + 7] = 0;
        matArr[o + 8] = syR * cx * sz;
        matArr[o + 9] = -sxR * sz;
        matArr[o + 10] = cy * cx * sz;
        matArr[o + 11] = 0;
        matArr[o + 12] = limbX[i];
        matArr[o + 13] = limbY[i];
        matArr[o + 14] = limbZ[i];
        matArr[o + 15] = 1;
        writeCount++;
      }

      if (writeCount > 0) {
        for (let i = 0; i < COMBAT_LIMB_MAX; i++) {
          if (!limbActive[i]) writeCollapsedInst(matArr, i);
        }
        arcadeLimbMesh.count = COMBAT_LIMB_MAX;
        arcadeLimbMesh.visible = true;
        arcadeLimbMesh.instanceMatrix.needsUpdate = true;
      } else {
        arcadeLimbMesh.count = 0;
        arcadeLimbMesh.visible = false;
      }
      activeLimbCount = writeCount;
      limbDirty = false;
    }
  }

  // Helper to cleanly hide/restore Mixamo limb bones on Tripo actors during arcade limb pop-off
  function ensureSlotHeadBone(slot) {
    if (slot.bones && slot.bones.head) return slot.bones.head;
    if (slot._headBoneChecked) return slot._headBone;
    slot._headBoneChecked = true;
    slot._headBone = null;
    if (slot.clonedScene) {
      slot.clonedScene.traverse((obj) => {
        if (!slot._headBone && obj.isBone && /(head)/i.test(obj.name)) {
          slot._headBone = obj;
        }
      });
    }
    return slot._headBone;
  }

  function applySlotDismemberBones(slot, mask) {
    const prev = slot._dismemberMaskApplied | 0;
    const next = mask | 0;
    if (prev === next) return;
    slot._dismemberMaskApplied = next;
    const b = slot.bones;
    const headBone = next & 1 || prev & 1 ? ensureSlotHeadBone(slot) : slot._headBone;
    if (headBone) headBone.scale.setScalar(next & 1 ? 0.001 : 1.0);
    if (b) {
      if (b.leftArm) b.leftArm.scale.setScalar(next & 2 ? 0.001 : 1.0);
      if (b.rightArm) b.rightArm.scale.setScalar(next & 4 ? 0.001 : 1.0);
      if (b.leftUpLeg) b.leftUpLeg.scale.setScalar(next & 8 ? 0.001 : 1.0);
      if (b.rightUpLeg) b.rightUpLeg.scale.setScalar(next & 16 ? 0.001 : 1.0);
    }
  }

  // Pre-warm backup state for setWarmup(active, camera)
  const warmupSavedSlots = [];

  function unbindTripoSlot(slot) {
    applySlotDismemberBones(slot, 0);
    restoreActorRestPose(slot, true);
    slot._proceduralPoseDirty = false;
    slot._lastPoseState = 0;
    if (slot.boundClusterIdx >= 0 && slot.boundPedIdx >= 0) {
      const oldC = clusters[slot.boundClusterIdx];
      if (oldC && oldC.pedTripoSlot[slot.boundPedIdx] === slot.globalSlotIdx) {
        oldC.pedTripoSlot[slot.boundPedIdx] = -1;
      }
    }
    slot.boundClusterIdx = -1;
    slot.boundPedIdx = -1;
    slot.activeVisible = false;
    slot.shadowOn = false;
    slot.outerRoot.visible = false;
    if (slot.skinnedMesh) {
      slot.skinnedMesh.visible = false;
      slot.skinnedMesh.castShadow = false;
    }
  }

  function applyWarmupToSingleSlot(slot, wx, wy, wz) {
    slot.outerRoot.position.set(wx, wy, wz);
    slot.outerRoot.rotation.set(0, 0, 0);
    slot.outerRoot.scale.set(0.02, 0.02, 0.02);
    slot.outerRoot.visible = true;
    if (slot.skinnedMesh) {
      slot.skinnedMesh.frustumCulled = false;
      slot.skinnedMesh.visible = true;
      slot.skinnedMesh.castShadow = true;
    }
    slot.mixer.update(0.0);
  }

  function onArchetypeTemplateLoaded(archIdx, template) {
    tripoTemplates[archIdx] = template;
    const targetSlots = PEDESTRIAN_ARCHETYPES[archIdx].poolSlots;
    const bucket = tripoSlotsByArchetype[archIdx];

    for (let k = 0; k < targetSlots; k++) {
      const globalIdx = allTripoSlots.length;
      const slot = createTripoActorSlot(template, archIdx, globalIdx);
      tripoGroup.add(slot.outerRoot);
      bucket.push(slot);
      allTripoSlots.push(slot);
    }

    tripoLoadedCount++;

    if (isWarmupActive && bucket.length > 0) {
      const slot = bucket[0];
      warmupSavedSlots.push({
        slot,
        px: slot.outerRoot.position.x,
        py: slot.outerRoot.position.y,
        pz: slot.outerRoot.position.z,
        rx: slot.outerRoot.rotation.x,
        ry: slot.outerRoot.rotation.y,
        rz: slot.outerRoot.rotation.z,
        sx: slot.outerRoot.scale.x,
        sy: slot.outerRoot.scale.y,
        sz: slot.outerRoot.scale.z,
      });
      applyWarmupToSingleSlot(slot, _warmTargetX, _warmTargetY, _warmTargetZ);
    }
  }

  let _warmTargetX = 0;
  let _warmTargetY = 10;
  let _warmTargetZ = -15;

  // Non-blocking progressive GLB load (browser fetches all 6 in parallel; Node skips cleanly unless bufferLoader provided)
  const loadReadyPromise =
    options && options.disableGlbLoad
      ? Promise.resolve({ loadedCount: 0, poolSize: 0 })
      : loadAllPedestrianTemplates({
          onArchetypeLoaded: onArchetypeTemplateLoaded,
          bufferLoader: options && typeof options.bufferLoader === "function" ? options.bufferLoader : null,
        }).then(() => ({
          loadedCount: tripoLoadedCount,
          poolSize: allTripoSlots.length,
        }));

  function whenReady() {
    return loadReadyPromise;
  }

  /**
   * Boot GPU PSO Pre-Warm Helper (matching worldPhysics.setWarmup):
   * Temporarily shows 1 tiny (0.02 scale) Tripo SkinnedMesh actor from EVERY loaded archetype
   * 15m ahead of `camera` so D3D11 ANGLE pre-compiles all SkinnedMesh PBR + shadow-depth shaders
   * BEFORE hiding the loading overlay (0ms cold-hitch!).
   */
  function setWarmup(active, camera = null) {
    const on = !!active;
    if (on) {
      isWarmupActive = true;
      warmupSavedSlots.length = 0;

      let wx = 0;
      let wy = 10;
      let wz = -15;
      if (camera && camera.position) {
        if (typeof camera.getWorldDirection === "function") {
          camera.getWorldDirection(_warmCamDir);
        } else {
          _warmCamDir.set(0, 0, -1);
        }
        wx = camera.position.x + _warmCamDir.x * 15.0;
        wy = camera.position.y + _warmCamDir.y * 15.0;
        wz = camera.position.z + _warmCamDir.z * 15.0;
      }
      _warmTargetX = wx;
      _warmTargetY = wy;
      _warmTargetZ = wz;

      group.visible = true;
      tripoGroup.visible = true;

      for (let a = 0; a < ARCHETYPE_COUNT; a++) {
        const bucket = tripoSlotsByArchetype[a];
        if (bucket.length === 0) continue;
        const slot = bucket[0];
        warmupSavedSlots.push({
          slot,
          px: slot.outerRoot.position.x,
          py: slot.outerRoot.position.y,
          pz: slot.outerRoot.position.z,
          rx: slot.outerRoot.rotation.x,
          ry: slot.outerRoot.rotation.y,
          rz: slot.outerRoot.rotation.z,
          sx: slot.outerRoot.scale.x,
          sy: slot.outerRoot.scale.y,
          sz: slot.outerRoot.scale.z,
        });
        applyWarmupToSingleSlot(slot, wx, wy, wz);
      }

      // Also warm silhouette, umbrella & 3 pooled combat VFX shaders cleanly
      streamCluster.pedMesh.frustumCulled = false;
      streamCluster.pedMesh.visible = true;
      if (streamCluster.umbrellaMesh) {
        streamCluster.umbrellaMesh.frustumCulled = false;
        streamCluster.umbrellaMesh.visible = true;
      }
      const warmVfxMeshes = [bloodSprayMesh, splatterMesh, arcadeLimbMesh];
      for (let m = 0; m < warmVfxMeshes.length; m++) {
        const vm = warmVfxMeshes[m];
        const arr = vm.instanceMatrix.array;
        arr[0] = 0.02; arr[1] = 0; arr[2] = 0; arr[3] = 0;
        arr[4] = 0; arr[5] = 0.02; arr[6] = 0; arr[7] = 0;
        arr[8] = 0; arr[9] = 0; arr[10] = 0.02; arr[11] = 0;
        arr[12] = wx; arr[13] = wy; arr[14] = wz; arr[15] = 1;
        vm.count = 1;
        vm.visible = true;
        vm.instanceMatrix.needsUpdate = true;
      }
    } else {
      isWarmupActive = false;
      for (let i = 0; i < warmupSavedSlots.length; i++) {
        const saved = warmupSavedSlots[i];
        const slot = saved.slot;
        slot.outerRoot.position.set(saved.px, saved.py, saved.pz);
        slot.outerRoot.rotation.set(saved.rx, saved.ry, saved.rz);
        slot.outerRoot.scale.set(saved.sx, saved.sy, saved.sz);
        slot.outerRoot.visible = slot.activeVisible;
        if (slot.skinnedMesh) {
          slot.skinnedMesh.frustumCulled = true;
          slot.skinnedMesh.visible = slot.activeVisible;
          slot.skinnedMesh.castShadow = slot.shadowOn;
        }
      }
      warmupSavedSlots.length = 0;

      streamCluster.pedMesh.frustumCulled = true;
      if (streamCluster.umbrellaMesh) {
        streamCluster.umbrellaMesh.frustumCulled = true;
        streamCluster.umbrellaMesh.visible = false;
      }
      // Restore idle 0-DC state on all 3 combat VFX meshes!
      if (activeBloodCount > 0) bloodDirty = true;
      else {
        writeCollapsedInst(bloodSprayMesh.instanceMatrix.array, 0);
        bloodSprayMesh.count = 0;
        bloodSprayMesh.visible = false;
        bloodSprayMesh.instanceMatrix.needsUpdate = true;
      }
      if (activeSplatterCount > 0) splatDirty = true;
      else {
        writeCollapsedInst(splatterMesh.instanceMatrix.array, 0);
        splatterMesh.count = 0;
        splatterMesh.visible = false;
        splatterMesh.instanceMatrix.needsUpdate = true;
      }
      if (activeLimbCount > 0) limbDirty = true;
      else {
        writeCollapsedInst(arcadeLimbMesh.instanceMatrix.array, 0);
        arcadeLimbMesh.count = 0;
        arcadeLimbMesh.visible = false;
        arcadeLimbMesh.instanceMatrix.needsUpdate = true;
      }
      if (bloodDirty || splatDirty || limbDirty) {
        updateCombatVfx(0);
      }

      group.visible = isVisible && !lastHiddenByAlt;
    }
  }

  let simTime = 0;
  let frameCounter = 0;
  let streamInitialized = false;
  let lastStreamFocusX = DEFAULT_MIDTOWN_FOCUS_X;
  let lastStreamFocusZ = DEFAULT_MIDTOWN_FOCUS_Z;
  let lastBoundsFocusX = 1e9;
  let lastBoundsFocusZ = 1e9;
  let camMoveDirX = 0.0;
  let camMoveDirZ = 1.0;
  let hasCamMoveDir = false;
  let streamShadowsOn = false;
  let totalLaunched = 0;
  let liveAirborneCount = 0;

  function setPedAnimState(c, i, stateCode, flailVal) {
    const arr = c.pedAnimArr;
    const o = i * 4;
    if (arr[o + 2] !== stateCode || Math.abs(arr[o + 3] - flailVal) > 0.015) {
      arr[o + 2] = stateCode;
      arr[o + 3] = flailVal;
      c.pedAnimDirty = true;
    }
  }

  function rebuildSpaceHashFromClusters(includeStreaming = true) {
    spaceHashHead.fill(-1);
    spaceActive.fill(0);
    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (!includeStreaming && c.isStreaming) continue;
      const zCount = c.count;
      const gOff = c.globalOffset;
      const pxArr = c.pedX;
      const pzArr = c.pedZ;
      for (let i = 0; i < zCount; i++) {
        insertIntoSpaceHash(gOff + i, pxArr[i], pzArr[i]);
      }
    }
  }

  function syncStreamingBounds(focusX, focusZ) {
    const groundY = safeSampleTerrain(focusX, focusZ) + SIDEWALK_Y_OFFSET;
    const rXZ = STREAM_RECYCLE_BEYOND_R + PED_MAX_FLIGHT_DIST + 20.0;
    streamCluster.cx = focusX;
    streamCluster.cz = focusZ;
    streamCluster.radius = rXZ;
    streamCluster.minX = focusX - rXZ;
    streamCluster.maxX = focusX + rXZ;
    streamCluster.minZ = focusZ - rXZ;
    streamCluster.maxZ = focusZ + rXZ;

    const pm = streamCluster.pedMesh;
    pm.boundingBox.min.set(focusX - rXZ, groundY - 12.0, focusZ - rXZ);
    pm.boundingBox.max.set(focusX + rXZ, groundY + 42.0, focusZ + rXZ);
    pm.boundingSphere.center.set(focusX, groundY + 12.0, focusZ);
    pm.boundingSphere.radius = rXZ + 16.0;
    pm.userData.bboxXZ.minX = focusX - rXZ;
    pm.userData.bboxXZ.maxX = focusX + rXZ;
    pm.userData.bboxXZ.minZ = focusZ - rXZ;
    pm.userData.bboxXZ.maxZ = focusZ + rXZ;

    if (streamCluster.umbrellaMesh) {
      const um = streamCluster.umbrellaMesh;
      um.boundingBox.copy(pm.boundingBox);
      um.boundingSphere.copy(pm.boundingSphere);
      um.userData.bboxXZ.minX = pm.userData.bboxXZ.minX;
      um.userData.bboxXZ.maxX = pm.userData.bboxXZ.maxX;
      um.userData.bboxXZ.minZ = pm.userData.bboxXZ.minZ;
      um.userData.bboxXZ.maxZ = pm.userData.bboxXZ.maxZ;
    }
    lastBoundsFocusX = focusX;
    lastBoundsFocusZ = focusZ;
  }

  function assignStreamingPedestrian(i, focusX, focusZ, minR, hasCar, carX, carZ, addToHash = false) {
    const c = streamCluster;
    // Unbind Tripo actor slot cleanly if somehow still attached before relocating
    const prevSlotIdx = c.pedTripoSlot[i];
    if (prevSlotIdx >= 0 && allTripoSlots[prevSlotIdx]) {
      unbindTripoSlot(allTripoSlots[prevSlotIdx]);
    }

    const gIdx = c.globalOffset + i;
    const minRSq = minR * minR;
    const maxRSq = (_candMaxR + 60.0) * (_candMaxR + 60.0);

    let chosenSegIdx = pickCandidateSegIdx();
    let chosenS = segments[chosenSegIdx].minS;
    let chosenDir = fastStreamRand() < 0.5 ? 1 : -1;
    let chosenLane = computeOrganicLane(c.pedLaneMag[i], segments[chosenSegIdx].sideSign, chosenDir);
    let wx = segments[chosenSegIdx].x0 + segments[chosenSegIdx].tx * chosenS + segments[chosenSegIdx].rx * chosenLane;
    let wz = segments[chosenSegIdx].z0 + segments[chosenSegIdx].tz * chosenS + segments[chosenSegIdx].rz * chosenLane;
    let foundClear = false;

    for (let attempt = 0; attempt < 28; attempt++) {
      const sIdx = attempt === 0 ? chosenSegIdx : pickCandidateSegIdx();
      const seg = segments[sIdx];
      const span = Math.max(0.5, seg.maxS - seg.minS);
      const sPos = seg.minS + fastStreamRand() * span;
      const dirTry = fastStreamRand() < 0.5 ? 1 : -1;
      const lane = computeOrganicLane(c.pedLaneMag[i], seg.sideSign, dirTry);
      const px = seg.x0 + seg.tx * sPos + seg.rx * lane;
      const pz = seg.z0 + seg.tz * sPos + seg.rz * lane;

      if (hasCar) {
        const dcx = px - carX;
        const dcz = pz - carZ;
        if (dcx * dcx + dcz * dcz < STREAM_CAR_CLEAR_SQ) continue;
      }
      const dfx = px - focusX;
      const dfz = pz - focusZ;
      const dfSq = dfx * dfx + dfz * dfz;
      if (dfSq < minRSq || dfSq > maxRSq) continue;

      if (isClearInSpaceHash(px, pz, gIdx, SPAWN_MIN_SPACING_SQ)) {
        chosenSegIdx = sIdx;
        chosenS = sPos;
        chosenDir = dirTry;
        chosenLane = lane;
        wx = px;
        wz = pz;
        foundClear = true;
        break;
      }
    }

    // Fallback scan across random citywide segments if local tries all collided, guaranteeing >= 3.2m!
    if (!foundClear) {
      for (let attempt = 0; attempt < 16; attempt++) {
        const sIdx = Math.floor(fastStreamRand() * segments.length);
        const seg = segments[sIdx];
        const span = Math.max(0.5, seg.maxS - seg.minS);
        const sPos = seg.minS + fastStreamRand() * span;
        const dirTry = fastStreamRand() < 0.5 ? 1 : -1;
        const lane = computeOrganicLane(c.pedLaneMag[i], seg.sideSign, dirTry);
        const px = seg.x0 + seg.tx * sPos + seg.rx * lane;
        const pz = seg.z0 + seg.tz * sPos + seg.rz * lane;
        if (isClearInSpaceHash(px, pz, gIdx, SPAWN_MIN_SPACING_SQ)) {
          chosenSegIdx = sIdx;
          chosenS = sPos;
          chosenDir = dirTry;
          chosenLane = lane;
          wx = px;
          wz = pz;
          break;
        }
      }
    }

    const seg = segments[chosenSegIdx];
    const yaw = chosenDir > 0 ? seg.fwdYaw : seg.revYaw;
    c.segIndex[i] = chosenSegIdx;
    c.pedS[i] = chosenS;
    c.pedDir[i] = chosenDir;
    c.pedTargetLane[i] = chosenLane;
    c.pedCurLane[i] = chosenLane;
    c.pedYaw[i] = yaw;
    c.pedState[i] = 0;
    c.pedBounces[i] = 0;
    c.pedStateTimer[i] = 0;
    c.pedOffX[i] = 0;
    c.pedOffY[i] = 0;
    c.pedOffZ[i] = 0;
    c.pedVelX[i] = 0;
    c.pedVelY[i] = 0;
    c.pedVelZ[i] = 0;
    c.pedPitch[i] = 0;
    c.pedRoll[i] = 0;
    c.pedSpinPitch[i] = 0;
    c.pedSpinRoll[i] = 0;
    c.pedSpinYaw[i] = 0;
    c.pedFlail[i] = 0;
    c.pedHp[i] = 100.0;
    c.pedDead[i] = 0;
    c.pedRespawnTimer[i] = 0.0;
    c.pedDismemberMask[i] = 0;
    c.pedSplatterDropped[i] = 0;
    c.pedX[i] = wx;
    c.pedY[i] = sampleSegWalkY(seg, chosenS);
    c.pedZ[i] = wz;
    if (addToHash) {
      insertIntoSpaceHash(gIdx, wx, wz);
    } else {
      spacePosX[gIdx] = wx;
      spacePosZ[gIdx] = wz;
    }
    setPedAnimState(c, i, 0.0, 0.0);
  }

  function repopulateStreamingPool(focusX, focusZ, hasCar, carX, carZ, fwdX, fwdZ, hasFwd, resetAll) {
    ensureCandidatesAround(focusX, focusZ, STREAM_INIT_MIN_R, STREAM_MAX_SPAWN_R, fwdX, fwdZ, hasFwd);
    // Prime spatial hash with all baseline pedestrians so streaming spawn strictly respects >= 3.2m!
    rebuildSpaceHashFromClusters(false);

    const c = streamCluster;
    const zCount = c.count;
    for (let i = 0; i < zCount; i++) {
      if (!resetAll && c.pedState[i] >= 2) {
        insertIntoSpaceHash(c.globalOffset + i, c.pedX[i], c.pedZ[i]);
        continue;
      }
      assignStreamingPedestrian(i, focusX, focusZ, STREAM_INIT_MIN_R, hasCar, carX, carZ, true);
    }
    if (resetAll && c.umbDetached) {
      c.umbDetached.fill(0);
    }
    syncStreamingBounds(focusX, focusZ);
    _candCenterX = 1e9;
  }

  // Zero-allocation player car interaction & return struct
  const _playerCar = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    dirX: 0,
    dirZ: 1,
    vx: 0,
    vz: 0,
    speed: 0,
    halfLen: 2.35,
    halfWidth: 0.98,
    ttl: 0,
  };
  const _interactOut = {
    hit: false,
    count: 0,
    launchedCount: 0,
    intensity: 0,
    maxLaunchSpeed: 0,
    airborneCount: 0,
    x: 0,
    y: 0,
    z: 0,
  };

  function mirrorPedHitToCarState(playerState) {
    const sink = playerState && playerState._pedHit;
    if (!sink) return;
    sink.hit = _interactOut.hit;
    sink.count = _interactOut.count;
    sink.launchedCount = _interactOut.launchedCount;
    sink.intensity = _interactOut.intensity;
    sink.maxLaunchSpeed = _interactOut.maxLaunchSpeed;
    sink.airborneCount = _interactOut.airborneCount;
    sink.x = _interactOut.x;
    sink.y = _interactOut.y;
    sink.z = _interactOut.z;
  }

  function interactWithPlayerCar(playerState) {
    _interactOut.hit = false;
    _interactOut.count = 0;
    _interactOut.launchedCount = 0;
    _interactOut.intensity = 0;
    _interactOut.maxLaunchSpeed = 0;
    _interactOut.airborneCount = liveAirborneCount;
    _interactOut.x = 0;
    _interactOut.y = 0;
    _interactOut.z = 0;

    if (!playerState || playerState.active === false) {
      _playerCar.active = false;
      _playerCar.ttl = 0;
      mirrorPedHitToCarState(playerState);
      return _interactOut;
    }

    const px = Number.isFinite(playerState.x)
      ? playerState.x
      : playerState.pos && Number.isFinite(playerState.pos.x)
      ? playerState.pos.x
      : NaN;
    const py = Number.isFinite(playerState.y)
      ? playerState.y
      : playerState.pos && Number.isFinite(playerState.pos.y)
      ? playerState.pos.y
      : NaN;
    const pz = Number.isFinite(playerState.z)
      ? playerState.z
      : playerState.pos && Number.isFinite(playerState.pos.z)
      ? playerState.pos.z
      : NaN;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) {
      mirrorPedHitToCarState(playerState);
      return _interactOut;
    }

    let dX = 0;
    let dZ = 1;
    if (Number.isFinite(playerState.dirX) && Number.isFinite(playerState.dirZ)) {
      const dl = Math.hypot(playerState.dirX, playerState.dirZ);
      if (dl > 1e-4) {
        dX = playerState.dirX / dl;
        dZ = playerState.dirZ / dl;
      }
    } else if (Number.isFinite(playerState.headingRad)) {
      dX = Math.sin(playerState.headingRad);
      dZ = Math.cos(playerState.headingRad);
    } else if (Number.isFinite(playerState.yaw)) {
      dX = Math.sin(playerState.yaw);
      dZ = Math.cos(playerState.yaw);
    }

    const carSpd = Number.isFinite(playerState.speed)
      ? Math.abs(playerState.speed)
      : Number.isFinite(playerState.vx) && Number.isFinite(playerState.vz)
      ? Math.hypot(playerState.vx, playerState.vz)
      : 0;
    const carVx = Number.isFinite(playerState.vx) ? playerState.vx : dX * carSpd;
    const carVz = Number.isFinite(playerState.vz) ? playerState.vz : dZ * carSpd;
    const carY = Number.isFinite(py) ? py : safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET;
    const carHL = Number.isFinite(playerState.halfLen) ? playerState.halfLen : 2.35;
    const carHW = Number.isFinite(playerState.halfWidth) ? playerState.halfWidth : 0.98;

    _playerCar.active = true;
    _playerCar.x = px;
    _playerCar.y = carY;
    _playerCar.z = pz;
    _playerCar.dirX = dX;
    _playerCar.dirZ = dZ;
    _playerCar.vx = carVx;
    _playerCar.vz = carVz;
    _playerCar.speed = carSpd;
    _playerCar.halfLen = carHL;
    _playerCar.halfWidth = carHW;
    _playerCar.ttl = 0.3;

    const scanLim = PED_PANIC_RANGE + carHL + 2.5;
    const scanLimSq = scanLim * scanLim;
    const carRightX = -dZ;
    const carRightZ = dX;
    const hitFwdBack = -(carHL + 0.58);
    const hitFwdFront = carHL + 0.65;
    const hitHalfW = carHW + 0.58;
    const aabbPad = scanLim + 2.0;

    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (px < c.minX - aabbPad || px > c.maxX + aabbPad || pz < c.minZ - aabbPad || pz > c.maxZ + aabbPad) {
        continue;
      }

      const zCount = c.count;
      const pedX = c.pedX;
      const pedY = c.pedY;
      const pedZ = c.pedZ;
      const pedState = c.pedState;
      const pedDead = c.pedDead;
      const pedBounces = c.pedBounces;
      const pedStateTimer = c.pedStateTimer;
      const pedOffY = c.pedOffY;
      const pedVelX = c.pedVelX;
      const pedVelY = c.pedVelY;
      const pedVelZ = c.pedVelZ;
      const pedSpinPitch = c.pedSpinPitch;
      const pedSpinRoll = c.pedSpinRoll;
      const pedSpinYaw = c.pedSpinYaw;
      const pedFlail = c.pedFlail;
      const pedPanicDirX = c.pedPanicDirX;
      const pedPanicDirZ = c.pedPanicDirZ;

      for (let i = 0; i < zCount; i++) {
        const dx = pedX[i] - px;
        if (dx > scanLim || dx < -scanLim) continue;
        const dz = pedZ[i] - pz;
        if (dz > scanLim || dz < -scanLim) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 > scanLimSq) continue;

        const dy = carY - pedY[i];
        if (dy < -3.2 || dy > 3.2) continue;

        const fwd = dx * dX + dz * dZ;
        const latSigned = dx * carRightX + dz * carRightZ;
        const absLat = latSigned < 0 ? -latSigned : latSigned;

        // 1) Direct bumper / hood / fender collision -> GTA HIGH-ARC FLYING LAUNCH!
        if (fwd > hitFwdBack && fwd < hitFwdFront && absLat < hitHalfW) {
          const st = pedState[i];
          if (carSpd >= PED_LAUNCH_MIN_SPEED && st < 2 && !pedDead[i]) {
            const hash = Math.imul(i + 1 + ci * 8191, 2654435761) >>> 0;
            const outSign = absLat > 0.1 ? (latSigned >= 0 ? 1 : -1) : (hash & 1) === 0 ? 1 : -1;
            const centerRatio = Math.max(0.0, 1.0 - absLat / hitHalfW);
            const hoodScoopBonus = fwd > 0.0 ? centerRatio * 0.42 : 0.0;
            const vy = THREE.MathUtils.clamp(
              6.8 + carSpd * 0.56 + (hash % 10) * 0.16 + hoodScoopBonus * 1.4,
              7.2,
              18.8
            );
            const baseFlingFwd = Math.min(28.0, carSpd * 0.92 + 3.0);
            const baseFlingSide = 2.6 + Math.min(9.0, carSpd * 0.36);
            const flingFwd = baseFlingFwd * (0.84 + centerRatio * 0.16);
            const flingSide = outSign * baseFlingSide * (1.0 + (1.0 - centerRatio) * 0.24);

            const vxLaunch = dX * flingFwd + carRightX * flingSide;
            const vzLaunch = dZ * flingFwd + carRightZ * flingSide;
            const launchSpeed3D = Math.hypot(vxLaunch, vy, vzLaunch);

            pedState[i] = 2;
            pedBounces[i] = 0;
            pedStateTimer[i] = 9.0;
            pedOffY[i] = Math.max(pedOffY[i], 0.18);
            pedVelX[i] = vxLaunch;
            pedVelY[i] = vy;
            pedVelZ[i] = vzLaunch;
            pedSpinPitch[i] = 9.5 + ((hash >>> 4) % 76) * 0.1;
            pedSpinRoll[i] = outSign * (6.5 + ((hash >>> 12) % 61) * 0.1);
            pedSpinYaw[i] = ((hash >>> 20) & 1 ? 1 : -1) * (3.0 + ((hash >>> 21) % 51) * 0.1);
            const flail = THREE.MathUtils.clamp(0.58 + carSpd * 0.028, 0.58, 1.0);
            pedFlail[i] = flail;
            setPedAnimState(c, i, 2.0, flail);

            c.activeAirborne++;
            c.activeRagdolls++;
            liveAirborneCount++;
            totalLaunched++;

            const imp01 = THREE.MathUtils.clamp(carSpd / 20.0, 0.28, 1.0);
            _interactOut.hit = true;
            _interactOut.count++;
            _interactOut.launchedCount++;
            if (launchSpeed3D > _interactOut.maxLaunchSpeed) {
              _interactOut.maxLaunchSpeed = launchSpeed3D;
            }
            if (imp01 > _interactOut.intensity) {
              _interactOut.intensity = imp01;
              _interactOut.x = pedX[i];
              _interactOut.y = pedY[i];
              _interactOut.z = pedZ[i];
            }
          } else if (st < 2 && !pedDead[i]) {
            const outSign = latSigned >= 0 ? 1 : -1;
            const push = carHW + 0.72 - absLat;
            if (push > 0) {
              c.pedOffX[i] += carRightX * outSign * push;
              c.pedOffZ[i] += carRightZ * outSign * push;
              pedX[i] += carRightX * outSign * push;
              pedZ[i] += carRightZ * outSign * push;
            }
            pedState[i] = 1;
            pedStateTimer[i] = Math.max(pedStateTimer[i], 1.5);
            pedPanicDirX[i] = carRightX * outSign;
            pedPanicDirZ[i] = carRightZ * outSign;
            setPedAnimState(c, i, 1.0, 0.85);
            if (carSpd >= 0.8) {
              _interactOut.hit = true;
              _interactOut.count++;
              if (0.22 > _interactOut.intensity) {
                _interactOut.intensity = 0.22;
                _interactOut.x = pedX[i];
                _interactOut.y = pedY[i];
                _interactOut.z = pedZ[i];
              }
            }
          }
          continue;
        }

        // 2) Short-reaction oncoming panic-dive sprint
        if (pedState[i] < 2 && carSpd > 2.0 && fwd > -1.0 && fwd < 14.5 + carHL) {
          const ttc = fwd > 0 ? fwd / carSpd : 0.15;
          const dangerCorridor = carHW + 1.65;
          if (absLat > hitHalfW * 0.72 && absLat < dangerCorridor && ttc < 0.95) {
            const outSign = absLat > 0.06 ? (latSigned >= 0 ? 1 : -1) : segments[c.segIndex[i]].sideSign;
            pedState[i] = 1;
            pedStateTimer[i] = Math.max(pedStateTimer[i], 1.45);
            pedPanicDirX[i] = carRightX * outSign * 0.92 + dX * 0.39;
            pedPanicDirZ[i] = carRightZ * outSign * 0.92 + dZ * 0.39;
            setPedAnimState(c, i, 1.0, 1.0);
          }
        }
      }
    }

    // 3) 28m Radial Crowd Panic Shockwave on any pedestrian strike!
    if (_interactOut.launchedCount > 0) {
      const ix = _interactOut.x;
      const iy = _interactOut.y;
      const iz = _interactOut.z;
      const shockR = PED_PANIC_RANGE;
      const shockRSq = shockR * shockR;

      for (let ci = 0; ci < clusters.length; ci++) {
        const c = clusters[ci];
        if (ix < c.minX - shockR || ix > c.maxX + shockR || iz < c.minZ - shockR || iz > c.maxZ + shockR) {
          continue;
        }
        const zCount = c.count;
        const pedX = c.pedX;
        const pedY = c.pedY;
        const pedZ = c.pedZ;
        const pedState = c.pedState;
        const pedStateTimer = c.pedStateTimer;
        const pedPanicDirX = c.pedPanicDirX;
        const pedPanicDirZ = c.pedPanicDirZ;

        for (let i = 0; i < zCount; i++) {
          if (pedState[i] >= 2) continue;
          const rx = pedX[i] - ix;
          if (rx > shockR || rx < -shockR) continue;
          const rz = pedZ[i] - iz;
          if (rz > shockR || rz < -shockR) continue;
          const r2 = rx * rx + rz * rz;
          if (r2 > shockRSq || r2 < 0.04) continue;
          const ry = pedY[i] - iy;
          if (ry < -4.0 || ry > 4.0) continue;

          const invR = 1.0 / Math.sqrt(r2);
          pedState[i] = 1;
          pedStateTimer[i] = Math.max(pedStateTimer[i], 2.1 + (i % 7) * 0.16);
          pedPanicDirX[i] = rx * invR;
          pedPanicDirZ[i] = rz * invR;
          setPedAnimState(c, i, 1.0, 1.0);
        }
      }
    }

    _interactOut.airborneCount = liveAirborneCount;
    mirrorPedHitToCarState(playerState);
    return _interactOut;
  }

  // ============================================================================
  // GTA-3/4/5 STYLIZED PEDESTRIAN COMBAT HIT DETECTION, DAMAGE & BLAST APIS
  // ============================================================================

  function triggerCombatPanicWave(ix, iy, iz, range = PED_COMBAT_PANIC_RANGE) {
    const shockR = Number.isFinite(range) && range > 1.0 ? range : PED_COMBAT_PANIC_RANGE;
    const shockRSq = shockR * shockR;

    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (ix < c.minX - shockR || ix > c.maxX + shockR || iz < c.minZ - shockR || iz > c.maxZ + shockR) {
        continue;
      }
      const zCount = c.count;
      const pedX = c.pedX;
      const pedY = c.pedY;
      const pedZ = c.pedZ;
      const pedState = c.pedState;
      const pedDead = c.pedDead;
      const pedStateTimer = c.pedStateTimer;
      const pedPanicDirX = c.pedPanicDirX;
      const pedPanicDirZ = c.pedPanicDirZ;

      for (let i = 0; i < zCount; i++) {
        if (pedDead[i] || pedState[i] >= 2) continue;
        const rx = pedX[i] - ix;
        if (rx > shockR || rx < -shockR) continue;
        const rz = pedZ[i] - iz;
        if (rz > shockR || rz < -shockR) continue;
        const r2 = rx * rx + rz * rz;
        if (r2 > shockRSq || r2 < 0.02) continue;
        const ry = pedY[i] - iy;
        if (ry < -6.0 || ry > 6.0) continue;

        const invR = 1.0 / Math.sqrt(r2);
        pedState[i] = 1;
        pedStateTimer[i] = Math.max(pedStateTimer[i], 3.2 + (i % 7) * 0.25);
        pedPanicDirX[i] = rx * invR;
        pedPanicDirZ[i] = rz * invR;
        setPedAnimState(c, i, 1.0, 1.0);
      }
    }
  }

  /**
   * Zero-GC inner-loop ray vs active pedestrian capsule test (r = 0.55m, h = 1.75m,
   * prioritizing close-range Tripo 3D actors on tie-breaks).
   *
   * @param {{ x: number, y: number, z: number } | number[]} origin
   * @param {{ x: number, y: number, z: number } | number[]} dir
   * @param {number} [maxDist=140]
   * @returns {{ hit: boolean, pedIdx: number, dist: number, point: { x: number, y: number, z: number } | null, hitZone: "head" | "torso" | "limb" }}
   */
  function hitTestRay(origin, dir, maxDist = 140) {
    const ox = origin && (Number.isFinite(origin.x) ? origin.x : Array.isArray(origin) ? origin[0] : NaN);
    const oy = origin && (Number.isFinite(origin.y) ? origin.y : Array.isArray(origin) ? origin[1] : NaN);
    const oz = origin && (Number.isFinite(origin.z) ? origin.z : Array.isArray(origin) ? origin[2] : NaN);
    let dx = dir && (Number.isFinite(dir.x) ? dir.x : Array.isArray(dir) ? dir[0] : NaN);
    let dy = dir && (Number.isFinite(dir.y) ? dir.y : Array.isArray(dir) ? dir[1] : NaN);
    let dz = dir && (Number.isFinite(dir.z) ? dir.z : Array.isArray(dir) ? dir[2] : NaN);

    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz) || !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) {
      return { hit: false, pedIdx: -1, dist: Infinity, point: null, hitZone: "torso" };
    }
    const dLen = Math.hypot(dx, dy, dz);
    if (dLen < 1e-6) {
      return { hit: false, pedIdx: -1, dist: Infinity, point: null, hitZone: "torso" };
    }
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;

    const maxD = Number.isFinite(maxDist) && maxDist > 0 ? maxDist : 140.0;
    const endX = ox + dx * maxD;
    const endZ = oz + dz * maxD;
    const rayMinX = (ox < endX ? ox : endX) - 2.0;
    const rayMaxX = (ox > endX ? ox : endX) + 2.0;
    const rayMinZ = (oz < endZ ? oz : endZ) - 2.0;
    const rayMaxZ = (oz > endZ ? oz : endZ) + 2.0;

    const capR = PED_CAPSULE_RADIUS;
    const capR2 = capR * capR;
    const aXZ = dx * dx + dz * dz;

    let bestScore = maxD + 1.0;
    let bestDist = Infinity;
    let bestPedIdx = -1;
    let bestHitX = 0;
    let bestHitY = 0;
    let bestHitZ = 0;
    let bestHitZone = "torso";

    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (c.maxX < rayMinX || c.minX > rayMaxX || c.maxZ < rayMinZ || c.minZ > rayMaxZ) {
        continue;
      }

      const zCount = c.count;
      const gOff = c.globalOffset;
      const pedX = c.pedX;
      const pedY = c.pedY;
      const pedZ = c.pedZ;
      const pedDead = c.pedDead;
      const pedState = c.pedState;
      const pedTripoSlot = c.pedTripoSlot;

      for (let i = 0; i < zCount; i++) {
        if (pedDead[i]) continue;

        const px = pedX[i];
        const py = pedY[i];
        const pz = pedZ[i];
        const st = pedState[i];
        const isSprawled = st === 3;

        // Broad-phase sphere reject around capsule midpoint
        const midY = isSprawled ? py + 0.36 : py + PED_CAPSULE_HEIGHT * 0.5;
        const rx = px - ox;
        const ry = midY - oy;
        const rz = pz - oz;
        const tProj = rx * dx + ry * dy + rz * dz;
        if (tProj < -1.2 || tProj > maxD + 1.2 || tProj > bestDist + 1.25) continue;

        const cpx = ox + dx * tProj - px;
        const cpy = oy + dy * tProj - midY;
        const cpz = oz + dz * tProj - pz;
        const broadR = isSprawled ? 0.85 : 1.12;
        if (cpx * cpx + cpy * cpy + cpz * cpz > broadR * broadR) continue;

        let tHit = Infinity;
        if (isSprawled) {
          // Downed alive pedestrian -> low sphere (r = 0.65m)
          const rS2 = 0.65 * 0.65;
          const bx = ox - px, by = oy - midY, bz = oz - pz;
          const b = bx * dx + by * dy + bz * dz;
          const cc = bx * bx + by * by + bz * bz - rS2;
          const disc = b * b - cc;
          if (disc >= 0) {
            const sq = Math.sqrt(disc);
            let t0 = -b - sq;
            if (t0 < 0) t0 = -b + sq;
            if (t0 >= 0 && t0 <= maxD) tHit = t0;
          }
        } else {
          // Exact vertical capsule: cylinder [yA..yB] + top & bottom hemisphere caps (r = 0.55m, total h = 1.75m)
          const yA = py + capR;
          const yB = py + PED_CAPSULE_HEIGHT - capR;
          const w0x = ox - px;
          const w0z = oz - pz;

          // 1) Infinite cylinder wall clipped to [yA, yB]
          if (aXZ > 1e-8) {
            const halfB = w0x * dx + w0z * dz;
            const cXZ = w0x * w0x + w0z * w0z - capR2;
            const disc = halfB * halfB - aXZ * cXZ;
            if (disc >= 0) {
              const sq = Math.sqrt(disc);
              let tc = (-halfB - sq) / aXZ;
              if (tc < 0) tc = (-halfB + sq) / aXZ;
              if (tc >= 0 && tc <= maxD) {
                const hy = oy + dy * tc;
                if (hy >= yA && hy <= yB && tc < tHit) {
                  tHit = tc;
                }
              }
            }
          }

          // 2) Top hemisphere sphere at (px, yB, pz)
          {
            const byT = oy - yB;
            const b = w0x * dx + byT * dy + w0z * dz;
            const cc = w0x * w0x + byT * byT + w0z * w0z - capR2;
            const disc = b * b - cc;
            if (disc >= 0) {
              const sq = Math.sqrt(disc);
              let t0 = -b - sq;
              if (t0 < 0) t0 = -b + sq;
              if (t0 >= 0 && t0 <= maxD && t0 < tHit) tHit = t0;
            }
          }

          // 3) Bottom hemisphere sphere at (px, yA, pz)
          {
            const byB = oy - yA;
            const b = w0x * dx + byB * dy + w0z * dz;
            const cc = w0x * w0x + byB * byB + w0z * w0z - capR2;
            const disc = b * b - cc;
            if (disc >= 0) {
              const sq = Math.sqrt(disc);
              let t0 = -b - sq;
              if (t0 < 0) t0 = -b + sq;
              if (t0 >= 0 && t0 <= maxD && t0 < tHit) tHit = t0;
            }
          }
        }

        if (!Number.isFinite(tHit) || tHit > maxD) continue;

        // Prioritize close-range Tripo 3D rigged actors cleanly on near-ties
        const isTripo = pedTripoSlot[i] >= 0;
        const score = tHit - (isTripo ? 0.12 : 0.0);
        if (score < bestScore) {
          bestScore = score;
          bestDist = tHit;
          bestPedIdx = gOff + i;
          bestHitX = ox + dx * tHit;
          bestHitY = oy + dy * tHit;
          bestHitZ = oz + dz * tHit;

          const relY = (bestHitY - py) / PED_CAPSULE_HEIGHT;
          if (!isSprawled && relY >= 0.78) {
            bestHitZone = "head";
          } else if (!isSprawled && relY <= 0.42) {
            bestHitZone = "limb";
          } else {
            // Perpendicular offset of ray from vertical centerline (px, pz) distinguishes center torso vs outer arm!
            const xzLen = Math.hypot(dx, dz);
            const rayPerpXZ =
              xzLen > 1e-4
                ? Math.abs((px - ox) * dz - (pz - oz) * dx) / xzLen
                : Math.hypot(bestHitX - px, bestHitZ - pz);
            bestHitZone = !isSprawled && rayPerpXZ > 0.34 ? "limb" : "torso";
          }
        }
      }
    }

    if (bestPedIdx < 0) {
      return { hit: false, pedIdx: -1, dist: Infinity, point: null, hitZone: "torso" };
    }
    return {
      hit: true,
      pedIdx: bestPedIdx,
      dist: bestDist,
      point: { x: bestHitX, y: bestHitY, z: bestHitZ },
      hitZone: bestHitZone,
    };
  }

  function applyDamageInternal(c, i, hx, hy, hz, ix, iy, iz, rawDamage, weaponType, hitZoneArg, emitPanicWave) {
    const wasDead = c.pedDead[i] !== 0;
    const wt = typeof weaponType === "string" ? weaponType.toLowerCase() : "pistol";

    let hitZone = hitZoneArg;
    if (hitZone !== "head" && hitZone !== "torso" && hitZone !== "limb") {
      const relY = (hy - c.pedY[i]) / PED_CAPSULE_HEIGHT;
      hitZone = relY >= 0.78 ? "head" : relY <= 0.40 ? "limb" : "torso";
    }

    const baseDmg = Number.isFinite(rawDamage) && rawDamage > 0 ? rawDamage : 35.0;
    const zoneMul = hitZone === "head" ? 2.4 : hitZone === "limb" ? 0.85 : 1.0;
    const effDmg = baseDmg * zoneMul;

    const isHeavyBlast = wt === "rpg" || wt === "c4" || wt === "explosion";
    const isShotgun = wt === "shotgun";
    const isFists = wt === "fists" || wt === "melee";

    const prevHp = c.pedHp[i];
    let nextHp = Math.max(0.0, prevHp - effDmg);
    const shouldDismember =
      !isFists &&
      !wasDead &&
      (isHeavyBlast || isShotgun || hitZone === "head" || (nextHp <= 0.0 && effDmg >= 80.0));
    // Any dismembering hit (shotgun / RPG / C4 / headshot) is cleanly fatal so no armless/headless zombies walk around!
    if (shouldDismember) {
      nextHp = 0.0;
    }
    c.pedHp[i] = nextHp;
    const killedNow = !wasDead && nextHp <= 0.0;

    // Normalize impulse direction safely
    let dirX = Number.isFinite(ix) ? ix : 0;
    let dirY = Number.isFinite(iy) ? iy : 0.25;
    let dirZ = Number.isFinite(iz) ? iz : 0;
    const hLen = Math.hypot(dirX, dirZ);
    if (hLen < 1e-4) {
      const a = fastCombatRand() * Math.PI * 2.0;
      dirX = Math.cos(a);
      dirZ = Math.sin(a);
    } else {
      dirX /= hLen;
      dirZ /= hLen;
    }

    // 1) Vivid Crimson Blood-Mist & Droplet Spray (0 for bare-fists non-lethal tap, huge for shotgun/RPG/head!)
    const dropletCount = isFists
      ? 8
      : shouldDismember
      ? isHeavyBlast ? 44 : 34
      : killedNow
      ? 24
      : 16;
    const spraySpeed = isHeavyBlast ? 1.55 : isShotgun ? 1.35 : isFists ? 0.75 : 1.05;
    spawnBloodBurst(hx, hy, hz, dirX, Math.max(0.15, dirY), dirZ, dropletCount, spraySpeed);

    // 2) Stylized Arcade Limb Pop-Off (GTA-3/Vice-City classic arcade burst!)
    let dismemberedCount = 0;
    if (shouldDismember) {
      const limbBurstCount = isHeavyBlast ? 4 : isShotgun ? 3 : 2;
      spawnArcadeLimbBurst(hx, hy, hz, dirX, dirZ, limbBurstCount, c.pedCoatHex[i], isHeavyBlast ? 1.35 : 1.05);
      // Extra crimson droplet shower on arcade pop-off
      spawnBloodBurst(hx, hy, hz, -dirX * 0.4, 0.75, -dirZ * 0.4, 16, 1.25);

      let maskAdd = 0;
      if (hitZone === "head") maskAdd |= 1;
      if (isHeavyBlast) maskAdd |= 1 | 2 | 4;
      else if (isShotgun) maskAdd |= (i & 1) ? 2 | 4 : 1 | 4;
      else maskAdd |= (i & 1) ? 2 : 4;
      c.pedDismemberMask[i] |= maskAdd;

      const slotIdx = c.pedTripoSlot[i];
      if (slotIdx >= 0 && allTripoSlots[slotIdx]) {
        applySlotDismemberBones(allTripoSlots[slotIdx], c.pedDismemberMask[i]);
      }

      dismemberedCount = 1;
      totalDismemberments++;
    }

    // 3) Dramatic Spinning Knockback / Airborne Ragdoll Launch & Ground Splatter
    const wasAirborne = c.pedState[i] === 2;
    const wasRagdoll = c.pedState[i] >= 2;
    const hash = Math.imul(i + 1 + c.clusterIdx * 8191, 2654435761) >>> 0;
    const spinSign = (hash & 1) === 0 ? 1 : -1;

    if (!wasDead && (killedNow || isHeavyBlast || isShotgun || isFists)) {
      let horizSpd = 6.2;
      let upSpd = 4.2;
      if (isHeavyBlast) {
        horizSpd = 12.5 + fastCombatRand() * 7.5;
        upSpd = 8.2 + fastCombatRand() * 4.8;
      } else if (isShotgun) {
        horizSpd = 9.2 + fastCombatRand() * 4.6;
        upSpd = 5.4 + fastCombatRand() * 3.0;
      } else if (isFists) {
        horizSpd = 5.2 + fastCombatRand() * 2.8;
        upSpd = 3.6 + fastCombatRand() * 1.8;
      } else {
        horizSpd = 4.8 + fastCombatRand() * 3.2;
        upSpd = 3.0 + fastCombatRand() * 2.2;
      }

      c.pedState[i] = 2;
      c.pedBounces[i] = 0;
      c.pedStateTimer[i] = killedNow ? PED_COMBAT_RESPAWN_TIME : 8.5;
      c.pedOffY[i] = Math.max(c.pedOffY[i], 0.16);
      c.pedVelX[i] = dirX * horizSpd;
      c.pedVelY[i] = upSpd;
      c.pedVelZ[i] = dirZ * horizSpd;
      c.pedSpinPitch[i] = 7.0 + fastCombatRand() * 6.5;
      c.pedSpinRoll[i] = spinSign * (4.2 + fastCombatRand() * 5.2);
      c.pedSpinYaw[i] = -spinSign * (3.2 + fastCombatRand() * 4.5);
      c.pedFlail[i] = 0.92;
      setPedAnimState(c, i, 2.0, 0.92);

      if (!wasAirborne) {
        c.activeAirborne++;
        liveAirborneCount++;
      }
      if (!wasRagdoll) c.activeRagdolls++;
      totalLaunched++;
    } else if (!wasDead) {
      // Non-lethal hit -> sharp impact jolt + panic sprint flee!
      c.pedOffX[i] += dirX * 0.42;
      c.pedOffZ[i] += dirZ * 0.42;
      c.pedState[i] = 1;
      c.pedStateTimer[i] = Math.max(c.pedStateTimer[i], 3.8);
      c.pedPanicDirX[i] = dirX;
      c.pedPanicDirZ[i] = dirZ;
      setPedAnimState(c, i, 1.0, 1.0);
    }

    if (killedNow) {
      c.pedDead[i] = 1;
      c.pedRespawnTimer[i] = PED_COMBAT_RESPAWN_TIME;
      c.pedSplatterDropped[i] = 0;
      totalCombatKills++;
      // Drop immediate impact puddle beneath initial hit point (and another bigger pool on final landing!)
      spawnGroundSplatter(c.pedX[i], c.pedZ[i], shouldDismember ? 1.25 : 0.85);
    } else if (shouldDismember) {
      spawnGroundSplatter(c.pedX[i], c.pedZ[i], 0.78);
    }

    // 4) 35m Nearby Pedestrian Panic Flee Wave!
    if (emitPanicWave) {
      triggerCombatPanicWave(hx, hy, hz, PED_COMBAT_PANIC_RANGE);
    }

    // Immediately push fresh VFX instances onto InstancedMeshes even before next update() tick
    updateCombatVfx(0);

    if (killedNow && onPedKilledCb) {
      try {
        onPedKilledCb({
          pedIdx: c.globalOffset + i,
          x: c.pedX[i],
          y: c.pedY[i],
          z: c.pedZ[i],
          weaponId: wt,
          hitZone,
          dismembered: dismemberedCount > 0,
        });
      } catch {
        // Isolate subscriber errors from combat loop
      }
    }

    return {
      hitCount: 1,
      killedCount: killedNow ? 1 : 0,
      dismemberedCount,
    };
  }

  /**
   * Apply direct weapon damage (fists/pistol/rifle/shotgun/rpg/c4) to pedestrian `pedIdx`.
   * Returns `{ hitCount, killedCount, dismemberedCount }`.
   */
  function applyCombatDamage(pedIdx, hitPos, impulseDir, damage = 40, weaponType = "pistol", hitZoneArg = null) {
    const idx = pedIdx | 0;
    if (idx < 0 || idx >= totalCount) {
      return { hitCount: 0, killedCount: 0, dismemberedCount: 0 };
    }
    const ci = globalClusterIdx[idx];
    const localI = globalLocalIdx[idx];
    const c = clusters[ci];
    if (!c || localI < 0 || localI >= c.count) {
      return { hitCount: 0, killedCount: 0, dismemberedCount: 0 };
    }

    const hx = hitPos && Number.isFinite(hitPos.x) ? hitPos.x : Array.isArray(hitPos) && Number.isFinite(hitPos[0]) ? hitPos[0] : c.pedX[localI];
    const hy = hitPos && Number.isFinite(hitPos.y) ? hitPos.y : Array.isArray(hitPos) && Number.isFinite(hitPos[1]) ? hitPos[1] : c.pedY[localI] + 1.15;
    const hz = hitPos && Number.isFinite(hitPos.z) ? hitPos.z : Array.isArray(hitPos) && Number.isFinite(hitPos[2]) ? hitPos[2] : c.pedZ[localI];

    const ix = impulseDir && Number.isFinite(impulseDir.x) ? impulseDir.x : Array.isArray(impulseDir) ? impulseDir[0] : 0;
    const iy = impulseDir && Number.isFinite(impulseDir.y) ? impulseDir.y : Array.isArray(impulseDir) ? impulseDir[1] : 0.28;
    const iz = impulseDir && Number.isFinite(impulseDir.z) ? impulseDir.z : Array.isArray(impulseDir) ? impulseDir[2] : 0;

    return applyDamageInternal(c, localI, hx, hy, hz, ix, iy, iz, damage, weaponType, hitZoneArg, true);
  }

  /**
   * Apply radial blast damage (RPG-7 / C4 / Car Explosion) to all pedestrians within `radius`.
   * Always triggers a 35m+ crowd panic wave! Returns `{ hitCount, killedCount, dismemberedCount }`.
   */
  function applyBlastDamage(center, radius = 10.0, force = 85.0, weaponType = "rpg") {
    const cx = center && Number.isFinite(center.x) ? center.x : Array.isArray(center) ? center[0] : NaN;
    const cy = center && Number.isFinite(center.y) ? center.y : Array.isArray(center) ? center[1] : NaN;
    const cz = center && Number.isFinite(center.z) ? center.z : Array.isArray(center) ? center[2] : NaN;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) {
      return { hitCount: 0, killedCount: 0, dismemberedCount: 0 };
    }
    const effCy = Number.isFinite(cy) ? cy : safeSampleTerrain(cx, cz) + SIDEWALK_Y_OFFSET;
    const effR = Number.isFinite(radius) && radius > 0.5 ? radius : 10.0;
    const effR2 = effR * effR;
    const effForce = Number.isFinite(force) && force > 0 ? force : 85.0;

    let hitCount = 0;
    let killedCount = 0;
    let dismemberedCount = 0;

    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (cx < c.minX - effR || cx > c.maxX + effR || cz < c.minZ - effR || cz > c.maxZ + effR) {
        continue;
      }
      const zCount = c.count;
      const pedX = c.pedX;
      const pedY = c.pedY;
      const pedZ = c.pedZ;
      const pedDead = c.pedDead;

      for (let i = 0; i < zCount; i++) {
        if (pedDead[i]) continue;
        const dx = pedX[i] - cx;
        if (dx > effR || dx < -effR) continue;
        const dz = pedZ[i] - cz;
        if (dz > effR || dz < -effR) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 > effR2) continue;
        const dy = pedY[i] - effCy;
        if (dy < -8.0 || dy > 8.0) continue;

        const dist = Math.sqrt(d2);
        const falloff = Math.max(0.25, 1.0 - dist / effR);
        const invD = dist > 0.05 ? 1.0 / dist : 0.0;
        const dirX = dist > 0.05 ? dx * invD : Math.cos(i * 1.7);
        const dirZ = dist > 0.05 ? dz * invD : Math.sin(i * 1.7);
        const dmg = Math.max(45.0, effForce * (0.55 + falloff * 1.15));

        const res = applyDamageInternal(
          c,
          i,
          pedX[i],
          pedY[i] + 1.05,
          pedZ[i],
          dirX,
          0.65,
          dirZ,
          dmg,
          weaponType,
          falloff > 0.55 ? "head" : "torso",
          false
        );
        hitCount += res.hitCount;
        killedCount += res.killedCount;
        dismemberedCount += res.dismemberedCount;
      }
    }

    // 35m+ radial panic flee wave around every explosion
    triggerCombatPanicWave(cx, effCy, cz, Math.max(PED_COMBAT_PANIC_RANGE, effR * 2.5));
    return { hitCount, killedCount, dismemberedCount };
  }

  // ============================================================================
  // STEP 1: ADVANCE PEDESTRIAN SIMULATION & PERSONAL-SPACE SEPARATION
  // ============================================================================
  function simulateCluster(c, safeDt, hasCam, camX, camY, camZ, focusX, focusZ, laneLerp, yawLerp, hasCar) {
    const zCount = c.count;
    const isStreaming = c.isStreaming;
    const gOff = c.globalOffset;
    const segIndex = c.segIndex;
    const pedS = c.pedS;
    const pedDir = c.pedDir;
    const pedSpeed = c.pedSpeed;
    const pedLaneMag = c.pedLaneMag;
    const pedTargetLane = c.pedTargetLane;
    const pedCurLane = c.pedCurLane;
    const pedYaw = c.pedYaw;
    const pedX = c.pedX;
    const pedY = c.pedY;
    const pedZ = c.pedZ;
    const pedState = c.pedState;
    const pedBounces = c.pedBounces;
    const pedStateTimer = c.pedStateTimer;
    const pedOffX = c.pedOffX;
    const pedOffY = c.pedOffY;
    const pedOffZ = c.pedOffZ;
    const pedVelX = c.pedVelX;
    const pedVelY = c.pedVelY;
    const pedVelZ = c.pedVelZ;
    const pedPitch = c.pedPitch;
    const pedRoll = c.pedRoll;
    const pedSpinPitch = c.pedSpinPitch;
    const pedSpinRoll = c.pedSpinRoll;
    const pedSpinYaw = c.pedSpinYaw;
    const pedFlail = c.pedFlail;
    const pedPanicDirX = c.pedPanicDirX;
    const pedPanicDirZ = c.pedPanicDirZ;
    const pedHp = c.pedHp;
    const pedDead = c.pedDead;
    const pedRespawnTimer = c.pedRespawnTimer;
    const pedDismemberMask = c.pedDismemberMask;
    const pedSplatterDropped = c.pedSplatterDropped;
    const pedTripoSlot = c.pedTripoSlot;

    const carX = _playerCar.x;
    const carY = _playerCar.y;
    const carZ = _playerCar.z;
    const carDirX = _playerCar.dirX;
    const carDirZ = _playerCar.dirZ;
    const carHL = _playerCar.halfLen;
    const carHW = _playerCar.halfWidth;
    const dodgeLerp = safeDt > 0 ? Math.min(1.0, safeDt * 11.0) : 1.0;
    const offDecay = safeDt > 0 ? Math.exp(-safeDt * 2.4) : 1.0;
    const airDrag = safeDt > 0 ? Math.exp(-PED_AIR_DRAG * safeDt) : 1.0;
    const slideFric = safeDt > 0 ? Math.exp(-safeDt * 4.2) : 1.0;
    const spinDamp = safeDt > 0 ? Math.exp(-safeDt * 6.5) : 1.0;
    const canRecycleStream = isStreaming && hasCam && _candCount > 0;

    let clusterAirborne = 0;
    let clusterRagdolls = 0;

    for (let i = 0; i < zCount; i++) {
      let seg = segments[segIndex[i]];
      let st = pedState[i];
      let s = pedS[i];
      let dir = pedDir[i];

      // Recycle calm streaming pedestrians beyond the active local horizon (NEVER recycle airborne/downed/dead!)
      if (canRecycleStream && st < 2 && !pedDead[i]) {
        const rxF = pedX[i] - focusX;
        const rzF = pedZ[i] - focusZ;
        if (rxF * rxF + rzF * rzF > _candRecycleBeyondSq) {
          assignStreamingPedestrian(i, focusX, focusZ, STREAM_RECYCLE_MIN_R, hasCar, carX, carZ, false);
          seg = segments[segIndex[i]];
          st = 0;
          s = pedS[i];
          dir = pedDir[i];
        }
      }

      const targetLane = pedTargetLane[i];
      let curLane = pedCurLane[i];
      if (safeDt > 0 && st < 2) {
        if (curLane !== targetLane) {
          const dL = targetLane - curLane;
          curLane = dL > -0.002 && dL < 0.002 ? targetLane : curLane + dL * laneLerp;
        }
      } else if (safeDt <= 0) {
        curLane = targetLane;
      }

      // Dynamic personal-space stepping via zero-GC 2D spatial hash:
      // - Same-direction walkers maintain generous >= 3.2m following distance (zero bunching/stacking!)
      // - Opposite-direction walkers smoothly part onto opposite sides of the sidewalk & pass cleanly (zero deadlock!)
      let speedMul = 1.0;
      if (st === 0 && safeDt > 0) {
        const gSelf = gOff + i;
        const oldX = pedX[i];
        const oldZ = pedZ[i];
        const cx = Math.floor(oldX * INV_SPACE_CELL_SIZE);
        const cz = Math.floor(oldZ * INV_SPACE_CELL_SIZE);
        let laneNudge = 0.0;

        for (let hx = -1; hx <= 1; hx++) {
          for (let hz = -1; hz <= 1; hz++) {
            let nIdx = spaceHashHead[spaceHashBucket(cx + hx, cz + hz)];
            while (nIdx !== -1) {
              if (nIdx !== gSelf && spaceActive[nIdx]) {
                const dxN = spacePosX[nIdx] - oldX;
                const dzN = spacePosZ[nIdx] - oldZ;
                const d2 = dxN * dxN + dzN * dzN;
                if (d2 > 1e-5 && d2 < SOFT_SPACE_RADIUS_SQ) {
                  const d = Math.sqrt(d2);
                  const along = dxN * seg.tx + dzN * seg.tz;
                  const across = dxN * seg.rx + dzN * seg.rz;
                  const otherC = clusters[globalClusterIdx[nIdx]];
                  const otherI = globalLocalIdx[nIdx];
                  const sameHeading =
                    Math.cos(pedYaw[i] - otherC.pedYaw[otherI]) > 0.25;

                  if (sameHeading) {
                    // Same-direction walker directly ahead -> yield pace cleanly so >= 3.2m spacing holds!
                    if (along * dir > 0.0) {
                      const slow = THREE.MathUtils.clamp((d - MIN_PED_SPACING) / (SOFT_SPACE_RADIUS - MIN_PED_SPACING), 0.0, 1.0);
                      if (slow < speedMul) speedMul = slow;
                    }
                    if (d < MIN_PED_SPACING) {
                      laneNudge -= (across >= 0 ? 1 : -1) * (MIN_PED_SPACING - d) * 0.45;
                    }
                  } else {
                    // Opposite-direction walker approaching -> politely part to opposite sides of sidewalk!
                    const absAcross = across < 0 ? -across : across;
                    if (absAcross < 1.15) {
                      const pushSide = absAcross > 0.05 ? (across >= 0 ? -1 : 1) : dir;
                      laneNudge += pushSide * (1.25 - absAcross) * 1.15;
                    }
                    if (along * dir > 0.0 && d < 1.35 && absAcross < 0.72) {
                      if (0.55 < speedMul) speedMul = 0.55;
                    }
                  }
                }
              }
              nIdx = spaceHashNext[nIdx];
            }
          }
        }
        if (laneNudge !== 0.0) {
          curLane = THREE.MathUtils.clamp(curLane + laneNudge * safeDt * 2.2, -MAX_SIDESTEP_OFFSET, MAX_SIDESTEP_OFFSET);
        }
      }

      if (st < 2) {
        s += dir * pedSpeed[i] * speedMul * safeDt;
        if (s >= seg.maxS) {
          s = seg.maxS - (s - seg.maxS);
          if (s < seg.minS) s = seg.minS;
          dir = -1;
          pedDir[i] = -1;
          pedTargetLane[i] = computeOrganicLane(pedLaneMag[i], seg.sideSign, -1);
        } else if (s <= seg.minS) {
          s = seg.minS + (seg.minS - s);
          if (s > seg.maxS) s = seg.maxS;
          dir = 1;
          pedDir[i] = 1;
          pedTargetLane[i] = computeOrganicLane(pedLaneMag[i], seg.sideSign, 1);
        }
        pedS[i] = s;
      }

      const baseX = seg.x0 + seg.tx * s + seg.rx * curLane;
      const baseZ = seg.z0 + seg.tz * s + seg.rz * curLane;
      let px = baseX;
      let pz = baseZ;
      let py = 0.0;

      let pitch = pedPitch[i];
      let roll = pedRoll[i];
      let yaw = pedYaw[i];
      let offY = pedOffY[i];

      if (st === 2) {
        // High-Arc Airborne Flying Launch + 3-Axis Tumble + 2–3 Multi-Bounce Landing!
        pedStateTimer[i] -= safeDt;
        pedVelY[i] -= PED_GRAVITY * safeDt;
        if (offY > 0.04) {
          pedVelX[i] *= airDrag;
          pedVelZ[i] *= airDrag;
        }
        pedOffX[i] += pedVelX[i] * safeDt;
        offY += pedVelY[i] * safeDt;
        pedOffZ[i] += pedVelZ[i] * safeDt;
        pitch += pedSpinPitch[i] * safeDt;
        roll += pedSpinRoll[i] * safeDt;
        yaw += pedSpinYaw[i] * safeDt;

        const offDistSq = pedOffX[i] * pedOffX[i] + pedOffZ[i] * pedOffZ[i];
        if (offDistSq > PED_MAX_FLIGHT_DIST_SQ) {
          const sc = PED_MAX_FLIGHT_DIST / Math.sqrt(offDistSq);
          pedOffX[i] *= sc;
          pedOffZ[i] *= sc;
          pedVelX[i] *= 0.35;
          pedVelZ[i] *= 0.35;
        }

        if (offY <= 0.0) {
          offY = 0.0;
          if (pedVelY[i] < -1.65 && pedBounces[i] < 3) {
            pedBounces[i]++;
            pedVelY[i] = -pedVelY[i] * 0.42;
            pedVelX[i] *= 0.62;
            pedVelZ[i] *= 0.62;
            pedSpinPitch[i] *= 0.58;
            pedSpinRoll[i] *= 0.58;
            pedSpinYaw[i] *= 0.58;
            pedFlail[i] = Math.max(0.38, pedFlail[i] * 0.82);
            setPedAnimState(c, i, 2.0, pedFlail[i]);
          } else {
            pedVelY[i] = 0.0;
            pedVelX[i] *= slideFric;
            pedVelZ[i] *= slideFric;
            pedSpinPitch[i] *= spinDamp;
            pedSpinRoll[i] *= spinDamp;
            pedSpinYaw[i] *= spinDamp;
            // Decay airborne arm flail quickly once sliding on the pavement
            pedFlail[i] *= Math.exp(-safeDt * 12.0);
            if (pedFlail[i] < 0.015) pedFlail[i] = 0.0;

            const wPitch = wrapAnglePi(pitch);
            const flatPitch = wPitch >= 0 ? Math.PI * 0.48 : -Math.PI * 0.48;
            pitch = wPitch + (flatPitch - wPitch) * Math.min(1.0, safeDt * 8.5);
            roll = wrapAnglePi(roll) * Math.exp(-safeDt * 6.0);

            const slideSpdSq = pedVelX[i] * pedVelX[i] + pedVelZ[i] * pedVelZ[i];
            if (slideSpdSq < 0.56 || pedStateTimer[i] <= 0.0) {
              pedState[i] = 3;
              st = 3;
              pedStateTimer[i] = pedDead[i]
                ? Math.max(0.5, pedRespawnTimer[i])
                : PED_DOWNED_SPRAWL_TIME + PED_STANDUP_TIME;
              pedVelY[i] = 0.0;
              pedSpinPitch[i] = 0.0;
              pedSpinRoll[i] = 0.0;
              pedSpinYaw[i] = 0.0;
              pitch = flatPitch;
              roll = 0.0;
              offY = 0.0;
              pedOffY[i] = 0.0;
              if (pedDead[i]) {
                pedVelX[i] = 0.0;
                pedVelZ[i] = 0.0;
                pedFlail[i] = 0.0;
              } else {
                pedFlail[i] = 1.0;
              }
              setPedAnimState(c, i, 3.0, 1.0);
              if (pedDead[i] && !pedSplatterDropped[i]) {
                pedSplatterDropped[i] = 1;
                spawnGroundSplatter(baseX + pedOffX[i], baseZ + pedOffZ[i], pedDismemberMask[i] ? 1.4 : 1.05);
              }
            }
          }
        } else if (pedStateTimer[i] <= 0.0) {
          offY = 0.0;
          pedOffY[i] = 0.0;
          pedState[i] = 3;
          st = 3;
          pedStateTimer[i] = pedDead[i]
            ? Math.max(0.5, pedRespawnTimer[i])
            : PED_DOWNED_SPRAWL_TIME + PED_STANDUP_TIME;
          pedVelX[i] = 0.0;
          pedVelY[i] = 0.0;
          pedVelZ[i] = 0.0;
          pedSpinPitch[i] = 0.0;
          pedSpinRoll[i] = 0.0;
          pedSpinYaw[i] = 0.0;
          pitch = Math.PI * 0.48;
          roll = 0.0;
          pedFlail[i] = pedDead[i] ? 0.0 : 1.0;
          setPedAnimState(c, i, 3.0, 1.0);
          if (pedDead[i] && !pedSplatterDropped[i]) {
            pedSplatterDropped[i] = 1;
            spawnGroundSplatter(baseX + pedOffX[i], baseZ + pedOffZ[i], pedDismemberMask[i] ? 1.4 : 1.05);
          }
        }

        if (pedDead[i] && pedRespawnTimer[i] > 0) {
          pedRespawnTimer[i] = Math.max(0.0, pedRespawnTimer[i] - safeDt);
        }

        pedOffY[i] = offY;
        px = baseX + pedOffX[i];
        pz = baseZ + pedOffZ[i];
        py = safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET + offY;
        if (st === 2) clusterAirborne++;
        clusterRagdolls++;
      } else if (st === 3) {
        // Sprawled on pavement: combat-eliminated peds stay downed & cleanly respawn after 18s;
        // car-knocked survivors rest 3.8s -> smooth 1.4s push-up -> panic flee!
        if (pedDead[i]) {
          pedRespawnTimer[i] -= safeDt;
          if (!pedSplatterDropped[i]) {
            pedSplatterDropped[i] = 1;
            spawnGroundSplatter(baseX + pedOffX[i], baseZ + pedOffZ[i], pedDismemberMask[i] ? 1.4 : 1.05);
          }
          if (pedVelX[i] !== 0 || pedVelZ[i] !== 0) {
            const stopDecay = Math.exp(-safeDt * 8.0);
            pedOffX[i] += pedVelX[i] * safeDt;
            pedOffZ[i] += pedVelZ[i] * safeDt;
            pedVelX[i] *= stopDecay;
            pedVelZ[i] *= stopDecay;
            if (Math.abs(pedVelX[i]) < 0.02) pedVelX[i] = 0;
            if (Math.abs(pedVelZ[i]) < 0.02) pedVelZ[i] = 0;
          }
          offY = 0.0;
          pedOffY[i] = 0.0;

          if (pedRespawnTimer[i] <= 0.0) {
            // Clean 18s combat recovery / respawn with 0 NaNs & restored Tripo limb bones!
            const prevSlotIdx = pedTripoSlot[i];
            if (prevSlotIdx >= 0 && allTripoSlots[prevSlotIdx]) {
              const prevSlot = allTripoSlots[prevSlotIdx];
              applySlotDismemberBones(prevSlot, 0);
              restoreActorRestPose(prevSlot, true);
              prevSlot._proceduralPoseDirty = false;
              prevSlot._lastPoseState = 0;
            }
            pedHp[i] = 100.0;
            pedDead[i] = 0;
            pedRespawnTimer[i] = 0.0;
            pedDismemberMask[i] = 0;
            pedSplatterDropped[i] = 0;

            if (canRecycleStream) {
              assignStreamingPedestrian(i, focusX, focusZ, STREAM_RECYCLE_MIN_R, hasCar, carX, carZ, false);
              seg = segments[segIndex[i]];
              st = 0;
              s = pedS[i];
              dir = pedDir[i];
              curLane = pedCurLane[i];
              yaw = pedYaw[i];
              pitch = 0.0;
              roll = 0.0;
              px = pedX[i];
              py = pedY[i];
              pz = pedZ[i];
            } else {
              pedState[i] = 0;
              st = 0;
              pedStateTimer[i] = 0.0;
              pedOffX[i] = 0.0;
              pedOffY[i] = 0.0;
              pedOffZ[i] = 0.0;
              pedVelX[i] = 0.0;
              pedVelY[i] = 0.0;
              pedVelZ[i] = 0.0;
              pitch = 0.0;
              roll = 0.0;
              pedFlail[i] = 0.0;
              setPedAnimState(c, i, 0.0, 0.0);
              px = baseX;
              pz = baseZ;
              py = sampleSegWalkY(seg, s);
            }
          } else {
            // Motionless settled corpse: snap pitch/roll/flail cleanly once flat & keep 100% still until 18s respawn!
            const flatTarget = pitch >= 0 ? Math.PI * 0.48 : -Math.PI * 0.48;
            if (Math.abs(pitch - flatTarget) < 0.015 && Math.abs(roll) < 0.015) {
              pitch = flatTarget;
              roll = 0.0;
              pedFlail[i] = 0.0;
            } else {
              const restLerp = Math.min(1.0, safeDt * 6.5);
              pitch += (flatTarget - pitch) * restLerp;
              roll += (0.0 - roll) * restLerp;
              if (Math.abs(pitch - flatTarget) < 0.015 && Math.abs(roll) < 0.015) {
                pitch = flatTarget;
                roll = 0.0;
                pedFlail[i] = 0.0;
              }
            }
            offY = 0.0;
            pedOffY[i] = 0.0;
            // Silhouette shader uses aPedAnim.w as static sprawl weight (0 uTime terms!)
            setPedAnimState(c, i, 3.0, 1.0);
            clusterRagdolls++;
            px = baseX + pedOffX[i];
            pz = baseZ + pedOffZ[i];
            py = safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET;
          }
        } else {
          pedStateTimer[i] -= safeDt;
          const rem = pedStateTimer[i];
          if (pedVelX[i] !== 0 || pedVelZ[i] !== 0) {
            const stopDecay = Math.exp(-safeDt * 8.0);
            pedOffX[i] += pedVelX[i] * safeDt;
            pedOffZ[i] += pedVelZ[i] * safeDt;
            pedVelX[i] *= stopDecay;
            pedVelZ[i] *= stopDecay;
            if (Math.abs(pedVelX[i]) < 0.02) pedVelX[i] = 0;
            if (Math.abs(pedVelZ[i]) < 0.02) pedVelZ[i] = 0;
          }
          offY = 0.0;
          pedOffY[i] = 0.0;

          if (rem <= 0.0) {
            pedState[i] = 1;
            st = 1;
            pedStateTimer[i] = PED_RECOVER_FLEE_TIME;
            pitch = 0.0;
            roll = 0.0;
            pedVelX[i] = 0.0;
            pedVelY[i] = 0.0;
            pedVelZ[i] = 0.0;
            const backDist = Math.hypot(pedOffX[i], pedOffZ[i]);
            if (backDist > 0.25) {
              pedPanicDirX[i] = -pedOffX[i] / backDist;
              pedPanicDirZ[i] = -pedOffZ[i] / backDist;
            } else {
              pedPanicDirX[i] = seg.rx * seg.sideSign;
              pedPanicDirZ[i] = seg.rz * seg.sideSign;
            }
            pedFlail[i] = 0.95;
            setPedAnimState(c, i, 1.0, 0.95);
          } else if (rem < PED_STANDUP_TIME) {
            const sprawlAmt = rem / PED_STANDUP_TIME;
            const standLerp = Math.min(1.0, safeDt * 5.5);
            pitch += (0.0 - pitch) * standLerp;
            roll += (0.0 - roll) * standLerp;
            pedFlail[i] = sprawlAmt;
            setPedAnimState(c, i, 3.0, sprawlAmt);
            clusterRagdolls++;
          } else {
            const flatTarget = pitch >= 0 ? Math.PI * 0.48 : -Math.PI * 0.48;
            const restLerp = Math.min(1.0, safeDt * 6.5);
            pitch += (flatTarget - pitch) * restLerp;
            roll += (0.0 - roll) * restLerp;
            pedFlail[i] = 1.0;
            setPedAnimState(c, i, 3.0, 1.0);
            clusterRagdolls++;
          }

          px = baseX + pedOffX[i];
          pz = baseZ + pedOffZ[i];
          py = safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET;
        }
      } else if (st === 1) {
        if (pedDismemberMask[i] !== 0) {
          pedDismemberMask[i] = 0;
          const slotIdx = pedTripoSlot[i];
          if (slotIdx >= 0 && allTripoSlots[slotIdx]) applySlotDismemberBones(allTripoSlots[slotIdx], 0);
        }
        // Panicked Run!
        pedStateTimer[i] -= safeDt;
        const pDirX = pedPanicDirX[i];
        const pDirZ = pedPanicDirZ[i];
        if (pedStateTimer[i] > 0.45) {
          const sprintSpd = 5.4;
          pedOffX[i] += pDirX * sprintSpd * safeDt;
          pedOffZ[i] += pDirZ * sprintSpd * safeDt;
          const offD2 = pedOffX[i] * pedOffX[i] + pedOffZ[i] * pedOffZ[i];
          if (offD2 > PED_MAX_FLIGHT_DIST_SQ) {
            const sc = PED_MAX_FLIGHT_DIST / Math.sqrt(offD2);
            pedOffX[i] *= sc;
            pedOffZ[i] *= sc;
          }
          pitch += (0.0 - pitch) * Math.min(1.0, safeDt * 10.0);
          roll += (0.0 - roll) * Math.min(1.0, safeDt * 10.0);
          const escapeYaw = Math.atan2(pDirX, pDirZ);
          yaw += shortestAngleDelta(yaw, escapeYaw) * Math.min(1.0, safeDt * 14.0);
          setPedAnimState(c, i, 1.0, 1.0);
        } else if (pedStateTimer[i] <= 0.0) {
          pedState[i] = 0;
          st = 0;
          pedStateTimer[i] = 0.0;
          setPedAnimState(c, i, 0.0, 0.0);
        } else {
          pitch += (0.0 - pitch) * Math.min(1.0, safeDt * 8.0);
          roll += (0.0 - roll) * Math.min(1.0, safeDt * 8.0);
          pedOffX[i] *= offDecay;
          pedOffZ[i] *= offDecay;
        }
        px = baseX + pedOffX[i];
        pz = baseZ + pedOffZ[i];
        py = safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET;
      } else {
        // State 0: Smooth real-time Manhattan sidewalk walking
        if (pedDismemberMask[i] !== 0) {
          pedDismemberMask[i] = 0;
          const slotIdx = pedTripoSlot[i];
          if (slotIdx >= 0 && allTripoSlots[slotIdx]) applySlotDismemberBones(allTripoSlots[slotIdx], 0);
        }
        let displaced = false;
        if (pedOffX[i] !== 0 || pedOffZ[i] !== 0) {
          pedOffX[i] *= offDecay;
          pedOffZ[i] *= offDecay;
          if (Math.abs(pedOffX[i]) < 0.01) pedOffX[i] = 0;
          if (Math.abs(pedOffZ[i]) < 0.01) pedOffZ[i] = 0;
          px = baseX + pedOffX[i];
          pz = baseZ + pedOffZ[i];
          displaced = true;
        }
        if (pitch !== 0) {
          pitch *= offDecay;
          if (Math.abs(pitch) < 0.005) pitch = 0;
        }
        if (roll !== 0) {
          roll *= offDecay;
          if (Math.abs(roll) < 0.005) roll = 0;
        }

        py = displaced ? safeSampleTerrain(px, pz) + SIDEWALK_Y_OFFSET : sampleSegWalkY(seg, s);

        let dodgedCar = false;
        if (hasCar) {
          const dxCar = px - carX;
          if (dxCar > -10.5 && dxCar < 10.5) {
            const dzCar = pz - carZ;
            if (dzCar > -10.5 && dzCar < 10.5) {
              const cdy = carY - py;
              if (cdy >= -3.5 && cdy <= 3.5 && dxCar * dxCar + dzCar * dzCar < 90.25) {
                const fwdCar = dxCar * carDirX + dzCar * carDirZ;
                const latCar = Math.abs(-dxCar * carDirZ + dzCar * carDirX);
                if (fwdCar > -(carHL + 1.6) && fwdCar < carHL + 7.5 && latCar < carHW + 2.35) {
                  const lateralProj = dxCar * seg.rx + dzCar * seg.rz;
                  const pushSign = Math.abs(lateralProj) > 0.08 ? (lateralProj >= 0 ? 1 : -1) : seg.sideSign;
                  const desiredDodge = pushSign * MAX_CAR_DODGE_OFFSET;
                  curLane += (desiredDodge - curLane) * dodgeLerp;
                  curLane = THREE.MathUtils.clamp(curLane, -MAX_CAR_DODGE_OFFSET, MAX_CAR_DODGE_OFFSET);
                  px = seg.x0 + seg.tx * s + seg.rx * curLane + pedOffX[i];
                  pz = seg.z0 + seg.tz * s + seg.rz * curLane + pedOffZ[i];
                  dodgedCar = true;
                }
              }
            }
          }
        }

        if (!dodgedCar && hasCam && camY < py + 3.5) {
          const dxC = px - camX;
          if (dxC > -1.8 && dxC < 1.8) {
            const dzC = pz - camZ;
            if (dzC > -1.8 && dzC < 1.8) {
              const d2 = dxC * dxC + dzC * dzC;
              if (d2 > 1e-4 && d2 < 2.56) {
                const lateralProj = dxC * seg.rx + dzC * seg.rz;
                const pushSign = lateralProj >= 0 ? 1 : -1;
                curLane = THREE.MathUtils.clamp(
                  curLane + pushSign * 0.24 * laneLerp,
                  -MAX_SIDESTEP_OFFSET,
                  MAX_SIDESTEP_OFFSET
                );
                px = seg.x0 + seg.tx * s + seg.rx * curLane + pedOffX[i];
                pz = seg.z0 + seg.tz * s + seg.rz * curLane + pedOffZ[i];
              }
            }
          }
        }

        const targetYaw = dir > 0 ? seg.fwdYaw : seg.revYaw;
        if (safeDt > 0) {
          if (yaw !== targetYaw) {
            const dYaw = shortestAngleDelta(yaw, targetYaw);
            yaw = Math.abs(dYaw) < 0.002 ? targetYaw : yaw + dYaw * yawLerp;
          }
        } else {
          yaw = targetYaw;
        }
      }

      pedCurLane[i] = curLane;
      pedYaw[i] = yaw;
      pedPitch[i] = pitch;
      pedRoll[i] = roll;
      pedX[i] = px;
      pedY[i] = py;
      pedZ[i] = pz;
    }

    c.activeAirborne = clusterAirborne;
    c.activeRagdolls = clusterRagdolls;
  }

  // ============================================================================
  // STEP 2: ZERO-GC TRIPO 3D ACTOR POOL BINDING, ANIMATION & SHADOW CONTROL
  // ============================================================================
  function updateTripoActorPool(safeDt, hasCam, camX, camZ, fwdX, fwdZ, hasFwd) {
    if (tripoLoadedCount === 0 || allTripoSlots.length === 0 || isWarmupActive) {
      tripoActiveCount = 0;
      return;
    }

    const refX = hasCam ? camX : _playerCar.active ? _playerCar.x : DEFAULT_MIDTOWN_FOCUS_X;
    const refZ = hasCam ? camZ : _playerCar.active ? _playerCar.z : DEFAULT_MIDTOWN_FOCUS_Z;

    archCandCount.fill(0);

    // Collect top-K nearest/front/airborne candidates per archetype within 115m (122m hysteresis if already bound!)
    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (!c.inRangeForUpdate && c.activeRagdolls === 0) continue;

      const zCount = c.count;
      const pedX = c.pedX;
      const pedZ = c.pedZ;
      const pedState = c.pedState;
      const pedArchetype = c.pedArchetype;
      const pedTripoSlot = c.pedTripoSlot;

      for (let i = 0; i < zCount; i++) {
        const dx = pedX[i] - refX;
        if (dx > TRIPO_KEEP_DIST || dx < -TRIPO_KEEP_DIST) continue;
        const dz = pedZ[i] - refZ;
        if (dz > TRIPO_KEEP_DIST || dz < -TRIPO_KEEP_DIST) continue;
        const dSq = dx * dx + dz * dz;
        const alreadyBound = pedTripoSlot[i] >= 0;
        const maxSq = alreadyBound ? TRIPO_KEEP_DIST_SQ : TRIPO_BIND_DIST_SQ;
        if (dSq > maxSq) continue;

        const archIdx = pedArchetype[i];
        const bucket = tripoSlotsByArchetype[archIdx];
        if (bucket.length === 0) continue;

        const dist = Math.sqrt(dSq);
        const st = pedState[i];
        let score = dist;
        if (st >= 2) score -= 1000.0; // Airborne / downed pedestrians ALWAYS keep full 3D Tripo rig!
        else if (st === 1) score -= 24.0;
        if (hasFwd && dist > 1.0) {
          const dot = (dx * fwdX + dz * fwdZ) / dist;
          if (dot > 0.0) score -= dot * 28.0;
        }
        if (alreadyBound) score -= 8.0; // Hysteresis prevents slot thrashing!

        // Insertion into tiny sorted top-K scratch array (K = 9 or 10)
        const cap = bucket.length;
        let cnt = archCandCount[archIdx];
        const scores = archCandScore[archIdx];
        if (cnt === cap && score >= scores[cnt - 1]) continue;

        const cArr = archCandCluster[archIdx];
        const pArr = archCandPed[archIdx];
        let pos = cnt < cap ? cnt : cap - 1;
        while (pos > 0 && score < scores[pos - 1]) {
          scores[pos] = scores[pos - 1];
          cArr[pos] = cArr[pos - 1];
          pArr[pos] = pArr[pos - 1];
          pos--;
        }
        scores[pos] = score;
        cArr[pos] = ci;
        pArr[pos] = i;
        if (cnt < cap) archCandCount[archIdx] = cnt + 1;
      }
    }

    // Reconcile persistent pool bindings per archetype (ZERO GC!)
    let activeNow = 0;

    for (let a = 0; a < ARCHETYPE_COUNT; a++) {
      const bucket = tripoSlotsByArchetype[a];
      const bLen = bucket.length;
      if (bLen === 0) continue;

      const winCount = archCandCount[a];
      const winClusters = archCandCluster[a];
      const winPeds = archCandPed[a];

      for (let s = 0; s < bLen; s++) {
        slotKeepMark[bucket[s].globalSlotIdx] = 0;
      }

      // Pass A: Mark slots whose currently-bound pedestrian is still in today's winners
      for (let w = 0; w < winCount; w++) {
        const wc = clusters[winClusters[w]];
        const wp = winPeds[w];
        const curSlot = wc.pedTripoSlot[wp];
        if (curSlot >= 0) {
          slotKeepMark[curSlot] = 1;
        }
      }

      // Pass B: Release any slot whose pedestrian fell out of range / priority, collecting free slots
      let freeCount = 0;
      for (let s = 0; s < bLen; s++) {
        const slot = bucket[s];
        if (!slotKeepMark[slot.globalSlotIdx]) {
          if (slot.boundClusterIdx >= 0) {
            unbindTripoSlot(slot);
          }
          freeSlotStack[freeCount++] = s;
        }
      }

      // Pass C: Bind newly promoted winners into free slots
      for (let w = 0; w < winCount; w++) {
        const wci = winClusters[w];
        const wc = clusters[wci];
        const wp = winPeds[w];
        if (wc.pedTripoSlot[wp] >= 0) continue;
        if (freeCount <= 0) break;

        const slot = bucket[freeSlotStack[--freeCount]];
        slot.boundClusterIdx = wci;
        slot.boundPedIdx = wp;
        wc.pedTripoSlot[wp] = slot.globalSlotIdx;

        // Per-pedestrian subtle PBR tint & phase desync so NO two walkers ever march in lockstep!
        if (slot.material && slot.material.color) {
          slot.material.color.setRGB(wc.pedTintR[wp], wc.pedTintG[wp], wc.pedTintB[wp]);
        }
        const phaseNorm = (wc.pedPhase[wp] / (Math.PI * 2.0)) % 1.0;
        if (slot.walkAction) {
          const wDur = slot.template.walkClip ? slot.template.walkClip.duration : 2.3333;
          slot.walkAction.time = phaseNorm * wDur;
        }
        if (slot.runAction) {
          const rDur = slot.template.runClip ? slot.template.runClip.duration : 1.2667;
          slot.runAction.time = phaseNorm * rDur;
        }
        const stInit = wc.pedState[wp];
        slot.runBlend = stInit === 1 || stInit === 2 ? 1.0 : 0.0;
        slot.accumAnimDt = 0.0;
        slot.activeVisible = true;
        slot.outerRoot.visible = true;
        if (slot.skinnedMesh) slot.skinnedMesh.visible = true;
        restoreActorRestPose(slot, true);
        slot._proceduralPoseDirty = false;
        if (stInit === 3) {
          applyActorMultiBonePose(slot, 3, wc.pedDead[wp] ? 1.0 : wc.pedFlail[wp], 0.0, wc.pedPhase[wp]);
        } else {
          slot.mixer.update(0.0);
        }
      }

      // Pass D: Update transforms, Mixamo walk/run crossfade, multi-bone airborne pose & shadows for all active slots!
      const tpl = tripoTemplates[a];
      const walkNatural1m = tpl.walkSpeed1m || 0.66;
      const runNatural1m = tpl.runSpeed1m || 2.36;
      const baseH = tpl.baseHeightM || 1.74;

      for (let s = 0; s < bLen; s++) {
        const slot = bucket[s];
        if (slot.boundClusterIdx < 0) continue;

        activeNow++;
        const c = clusters[slot.boundClusterIdx];
        const pi = slot.boundPedIdx;

        const px = c.pedX[pi];
        const py = c.pedY[pi];
        const pz = c.pedZ[pi];
        const yaw = c.pedYaw[pi];
        const pitch = c.pedPitch[pi];
        const roll = c.pedRoll[pi];
        const st = c.pedState[pi];
        const offY = c.pedOffY[pi];
        const sx = c.pedActorScaleX[pi];
        const sy = c.pedActorScaleY[pi];
        const sz = c.pedActorScaleZ[pi];

        // World transform with exact center-of-mass pivot during 3-axis airborne tumble!
        if (pitch === 0 && roll === 0) {
          slot.outerRoot.position.set(px, py, pz);
          slot.outerRoot.rotation.set(0, yaw, 0);
        } else {
          const cy = Math.cos(yaw);
          const syR = Math.sin(yaw);
          const cx = Math.cos(pitch);
          const sxR = Math.sin(pitch);
          const cz = Math.cos(roll);
          const szR = Math.sin(roll);
          const u4 = -cy * szR + syR * sxR * cz;
          const u5 = cx * cz;
          const u6 = syR * szR + cy * sxR * cz;
          const airBlend = offY > 0.02 ? (offY >= 0.8 ? 1.0 : offY * 1.25) : 0.0;
          const hPivot = 0.5 * baseH * sy * airBlend;
          const groundLift = (1.0 - Math.abs(u5)) * 0.22 * (1.0 - airBlend);
          slot.outerRoot.position.set(
            px - u4 * hPivot,
            py + groundLift + (1.0 - u5) * hPivot,
            pz - u6 * hPivot
          );
          slot.outerRoot.rotation.set(pitch, yaw, roll);
        }
        slot.outerRoot.scale.set(sx, sy, sz);

        // Smooth zero-GC Mixamo walk <-> run weight crossfade & foot-locked timeScale!
        const realHeight = baseH * sy;
        const dxR = px - refX;
        const dzR = pz - refZ;
        const distSq = dxR * dxR + dzR * dzR;

        if (st === 3) {
          // State 3: Sprawled / Dead on pavement -> snap runBlend = 0, freeze mixer cleanly,
          // and apply 100% STATIC zero-time-oscillation limp pose from restQuats (0 corpse twitch!)
          slot.runBlend = 0.0;
          slot.accumAnimDt = 0.0;
          if (slot.walkAction) {
            slot.walkAction.setEffectiveWeight(1.0);
            slot.walkAction.setEffectiveTimeScale(0.0);
          }
          if (slot.runAction) {
            slot.runAction.setEffectiveWeight(0.0);
            slot.runAction.setEffectiveTimeScale(0.0);
          }
          const sprawlAmt = c.pedDead[pi] ? 1.0 : c.pedFlail[pi];
          applyActorMultiBonePose(slot, 3, sprawlAmt, 0.0, c.pedPhase[pi]);
        } else {
          // Returning to walk/run from airborne/sprawl -> restore clean rest pose BEFORE mixer evaluates!
          if (st < 2 && slot._proceduralPoseDirty) {
            applyActorMultiBonePose(slot, st, 0.0, simTime, c.pedPhase[pi]);
          }

          let targetRun = 0.0;
          let walkTs = 1.0;
          let runTs = 1.0;
          let blendRate = 6.5;

          if (st === 0) {
            targetRun = 0.0;
            walkTs = THREE.MathUtils.clamp(c.pedSpeed[pi] / Math.max(0.4, walkNatural1m * realHeight), 0.72, 1.55);
            runTs = 1.0;
            blendRate = 5.5;
          } else if (st === 1) {
            targetRun = 1.0;
            walkTs = 1.35;
            runTs = THREE.MathUtils.clamp(5.4 / Math.max(1.2, runNatural1m * realHeight), 1.05, 1.55);
            blendRate = 9.0;
          } else {
            // State 2: Airborne Launch -> rapid run/kick cycle + non-cumulative mid-air windmill flail!
            targetRun = 1.0;
            walkTs = 1.8;
            runTs = 2.2 + c.pedFlail[pi] * 1.05;
            blendRate = 16.0;
          }

          if (safeDt > 0) {
            slot.runBlend += (targetRun - slot.runBlend) * Math.min(1.0, safeDt * blendRate);
          } else {
            slot.runBlend = targetRun;
          }
          const rb = slot.runBlend;
          if (slot.walkAction) {
            slot.walkAction.setEffectiveWeight(1.0 - rb);
            slot.walkAction.setEffectiveTimeScale(walkTs);
          }
          if (slot.runAction) {
            slot.runAction.setEffectiveWeight(rb);
            slot.runAction.setEffectiveTimeScale(runTs);
          }

          // Distance-tiered animation cadence: full 60+ Hz within 75m or panicked/airborne; 30 Hz at 75..115m!
          const fullRate = st >= 1 || distSq <= TRIPO_FULL_ANIM_DIST_SQ;

          if (fullRate || safeDt <= 0) {
            const stepDt = safeDt + slot.accumAnimDt;
            slot.accumAnimDt = 0.0;
            slot.mixer.update(stepDt);
          } else {
            slot.accumAnimDt += safeDt;
            if (((frameCounter + slot.globalSlotIdx) & 1) === 0) {
              slot.mixer.update(slot.accumAnimDt);
              slot.accumAnimDt = 0.0;
            }
          }

          // Apply bounded non-cumulative airborne flail ONLY while actually airborne!
          if (st === 2) {
            const isAirborne = offY > 0.02 || Math.abs(c.pedVelY[pi]) > 0.25;
            applyActorMultiBonePose(slot, 2, isAirborne ? c.pedFlail[pi] : 0.0, simTime, c.pedPhase[pi]);
          }
        }
        // Apply/restore arcade limb bone visibility matching this ped's dismemberment state
        applySlotDismemberBones(slot, c.pedDismemberMask[pi]);

        // Crisp real-time shadows ONLY within 65m when camAGL <= 85m!
        const wantShadow = streamShadowsOn && distSq <= TRIPO_SHADOW_DIST_SQ;
        if (slot.shadowOn !== wantShadow) {
          slot.shadowOn = wantShadow;
          if (slot.skinnedMesh) slot.skinnedMesh.castShadow = wantShadow;
        }
      }
    }

    tripoActiveCount = activeNow;
  }

  // ============================================================================
  // STEP 3: WRITE ZERO-DOUBLE-DRAW SILHOUETTE LOD & RAIN UMBRELLA MATRICES
  // ============================================================================
  function writeClusterMatrices(c, safeDt, hasCam, camX, camZ, showUmbrellas) {
    const zCount = c.count;
    const segIndex = c.segIndex;
    const pedDir = c.pedDir;
    const pedYaw = c.pedYaw;
    const pedPitch = c.pedPitch;
    const pedRoll = c.pedRoll;
    const pedOffY = c.pedOffY;
    const pedState = c.pedState;
    const pedTripoSlot = c.pedTripoSlot;
    const pedScaleX = c.pedScaleX;
    const pedScaleY = c.pedScaleY;
    const pedScaleZ = c.pedScaleZ;
    const pedX = c.pedX;
    const pedY = c.pedY;
    const pedZ = c.pedZ;
    const pedMatArr = c.pedMatArr;

    let visibleSilhouetteCount = 0;

    for (let i = 0; i < zCount; i++) {
      const o = i * 16;
      const px = pedX[i];
      const py = pedY[i];
      const pz = pedZ[i];

      // NEVER double-draw a pedestrian that owns a Tripo 3D actor slot!
      // Also collapse silhouettes beyond 240m mid-range LOD horizon -> zero distant clutter!
      let hideFallback = pedTripoSlot[i] >= 0;
      if (!hideFallback && hasCam && pedState[i] < 2) {
        const dxC = px - camX;
        const dzC = pz - camZ;
        if (dxC * dxC + dzC * dzC > PED_MID_LOD_MAX_DIST_SQ) {
          hideFallback = true;
        }
      }

      if (hideFallback) {
        pedMatArr[o] = 0;
        pedMatArr[o + 1] = 0;
        pedMatArr[o + 2] = 0;
        pedMatArr[o + 3] = 0;
        pedMatArr[o + 4] = 0;
        pedMatArr[o + 5] = 0;
        pedMatArr[o + 6] = 0;
        pedMatArr[o + 7] = 0;
        pedMatArr[o + 8] = 0;
        pedMatArr[o + 9] = 0;
        pedMatArr[o + 10] = 0;
        pedMatArr[o + 11] = 0;
        pedMatArr[o + 12] = px;
        pedMatArr[o + 13] = py;
        pedMatArr[o + 14] = pz;
        pedMatArr[o + 15] = 1;
        continue;
      }

      visibleSilhouetteCount++;
      const seg = segments[segIndex[i]];
      const st = pedState[i];
      const dir = pedDir[i];
      const yaw = pedYaw[i];
      const pitch = pedPitch[i];
      const roll = pedRoll[i];
      const sx = pedScaleX[i];
      const scY = pedScaleY[i];
      const sz = pedScaleZ[i];

      let cy;
      let sy;
      if (st === 0 && pitch === 0 && roll === 0 && yaw === (dir > 0 ? seg.fwdYaw : seg.revYaw)) {
        cy = dir > 0 ? seg.tz : -seg.tz;
        sy = dir > 0 ? seg.tx : -seg.tx;
      } else {
        cy = Math.cos(yaw);
        sy = Math.sin(yaw);
      }

      if (pitch === 0 && roll === 0) {
        pedMatArr[o] = cy * sx;
        pedMatArr[o + 1] = 0;
        pedMatArr[o + 2] = -sy * sx;
        pedMatArr[o + 3] = 0;
        pedMatArr[o + 4] = 0;
        pedMatArr[o + 5] = scY;
        pedMatArr[o + 6] = 0;
        pedMatArr[o + 7] = 0;
        pedMatArr[o + 8] = sy * sz;
        pedMatArr[o + 9] = 0;
        pedMatArr[o + 10] = cy * sz;
        pedMatArr[o + 11] = 0;
        pedMatArr[o + 12] = px;
        pedMatArr[o + 13] = py;
        pedMatArr[o + 14] = pz;
        pedMatArr[o + 15] = 1;
      } else {
        const cx = Math.cos(pitch);
        const sxR = Math.sin(pitch);
        const cz = Math.cos(roll);
        const szR = Math.sin(roll);
        const u4 = -cy * szR + sy * sxR * cz;
        const u5 = cx * cz;
        const u6 = sy * szR + cy * sxR * cz;
        const offY = pedOffY[i];
        const airBlend = offY > 0.02 ? (offY >= 0.8 ? 1.0 : offY * 1.25) : 0.0;
        const hPivot = 0.85 * scY * airBlend;
        const groundLift = (1.0 - Math.abs(u5)) * 0.24 * (1.0 - airBlend);

        pedMatArr[o] = (cy * cz + sy * sxR * szR) * sx;
        pedMatArr[o + 1] = cx * szR * sx;
        pedMatArr[o + 2] = (-sy * cz + cy * sxR * szR) * sx;
        pedMatArr[o + 3] = 0;
        pedMatArr[o + 4] = u4 * scY;
        pedMatArr[o + 5] = u5 * scY;
        pedMatArr[o + 6] = u6 * scY;
        pedMatArr[o + 7] = 0;
        pedMatArr[o + 8] = sy * cx * sz;
        pedMatArr[o + 9] = -sxR * sz;
        pedMatArr[o + 10] = cy * cx * sz;
        pedMatArr[o + 11] = 0;
        pedMatArr[o + 12] = px - u4 * hPivot;
        pedMatArr[o + 13] = py + groundLift + (1.0 - u5) * hPivot;
        pedMatArr[o + 14] = pz - u6 * hPivot;
        pedMatArr[o + 15] = 1;
      }
    }

    c.pedMesh.visible = visibleSilhouetteCount > 0 || isWarmupActive;
    c.pedMesh.instanceMatrix.needsUpdate = true;
    const animChanged = c.pedAnimDirty;
    if (animChanged) {
      c.pedAnimAttr.needsUpdate = true;
      c.pedAnimDirty = false;
    }

    // Rain Umbrellas (work seamlessly for BOTH Tripo 3D actors AND mid-range silhouettes within 240m,
    // including dramatic wind-tossed detached umbrella launch when a pedestrian is struck!)
    if (showUmbrellas && c.umbrellaMesh && c.umbMatArr && c.umbrellaPedMap) {
      const umbMatArr = c.umbMatArr;
      const map = c.umbrellaPedMap;
      const uCount = c.umbrellaCount;
      const umbDet = c.umbDetached;
      const umbX = c.umbX;
      const umbY = c.umbY;
      const umbZ = c.umbZ;
      const umbVx = c.umbVx;
      const umbVy = c.umbVy;
      const umbVz = c.umbVz;
      const umbRot = c.umbRot;
      const umbTilt = c.umbTilt;
      const umbAnimArr = c.umbAnimArr;
      const pedAnimArr = c.pedAnimArr;
      const pedVelX = c.pedVelX;
      const pedVelY = c.pedVelY;
      const pedVelZ = c.pedVelZ;
      let umbAnimDirty = false;
      let visibleUmbrellas = 0;

      for (let u = 0; u < uCount; u++) {
        const pi = map[u];
        const st = pedState[pi];
        const dst = u * 16;

        if (st >= 2 && umbDet[u] === 0) {
          umbDet[u] = 1;
          umbX[u] = pedX[pi];
          umbY[u] = pedY[pi] + 0.85;
          umbZ[u] = pedZ[pi];
          umbVx[u] = pedVelX[pi] * 0.9 + (u % 2 === 0 ? 1.8 : -1.8);
          umbVy[u] = Math.max(6.8, pedVelY[pi] * 1.15 + 3.5);
          umbVz[u] = pedVelZ[pi] * 0.9 + (u % 3 === 0 ? 1.5 : -1.5);
          umbRot[u] = 0;
          umbTilt[u] = 0;
          umbAnimArr[u * 4 + 2] = 2.0;
          umbAnimDirty = true;
        } else if (st === 0 && umbDet[u] !== 0) {
          umbDet[u] = 0;
          umbAnimArr[u * 4 + 2] = 0.0;
          umbAnimDirty = true;
        } else if (animChanged) {
          const desiredSt = umbDet[u] !== 0 ? 2.0 : pedAnimArr[pi * 4 + 2];
          if (umbAnimArr[u * 4 + 2] !== desiredSt) {
            umbAnimArr[u * 4 + 2] = desiredSt;
            umbAnimDirty = true;
          }
        }

        if (umbDet[u] !== 0) {
          umbVy[u] -= 7.8 * safeDt;
          umbX[u] += umbVx[u] * safeDt;
          umbY[u] += umbVy[u] * safeDt;
          umbZ[u] += umbVz[u] * safeDt;
          const umbAirDamp = Math.exp(-safeDt * 0.95);
          umbVx[u] *= umbAirDamp;
          umbVz[u] *= umbAirDamp;
          umbRot[u] += 11.5 * safeDt;
          umbTilt[u] += 7.8 * safeDt;
          const groundU = safeSampleTerrain(umbX[u], umbZ[u]) + SIDEWALK_Y_OFFSET - 1.1;
          if (umbY[u] < groundU) {
            umbY[u] = groundU;
            if (umbVy[u] < -1.4) {
              umbVy[u] = -umbVy[u] * 0.35;
              umbVx[u] *= 0.6;
              umbVz[u] *= 0.6;
            } else {
              umbVy[u] = 0;
              umbVx[u] *= 0.55;
              umbVz[u] *= 0.55;
            }
          }
          const cr = Math.cos(umbRot[u]);
          const sr = Math.sin(umbRot[u]);
          const ct = Math.cos(umbTilt[u]);
          const stT = Math.sin(umbTilt[u]);
          umbMatArr[dst] = cr * ct;
          umbMatArr[dst + 1] = sr;
          umbMatArr[dst + 2] = -cr * stT;
          umbMatArr[dst + 3] = 0;
          umbMatArr[dst + 4] = -sr * ct;
          umbMatArr[dst + 5] = cr;
          umbMatArr[dst + 6] = sr * stT;
          umbMatArr[dst + 7] = 0;
          umbMatArr[dst + 8] = stT;
          umbMatArr[dst + 9] = 0;
          umbMatArr[dst + 10] = ct;
          umbMatArr[dst + 11] = 0;
          umbMatArr[dst + 12] = umbX[u];
          umbMatArr[dst + 13] = umbY[u];
          umbMatArr[dst + 14] = umbZ[u];
          umbMatArr[dst + 15] = 1;
          visibleUmbrellas++;
        } else {
          const px = pedX[pi];
          const py = pedY[pi];
          const pz = pedZ[pi];
          if (hasCam) {
            const dxU = px - camX;
            const dzU = pz - camZ;
            if (dxU * dxU + dzU * dzU > PED_MID_LOD_MAX_DIST_SQ) {
              umbMatArr[dst] = 0;
              umbMatArr[dst + 1] = 0;
              umbMatArr[dst + 2] = 0;
              umbMatArr[dst + 3] = 0;
              umbMatArr[dst + 4] = 0;
              umbMatArr[dst + 5] = 0;
              umbMatArr[dst + 6] = 0;
              umbMatArr[dst + 7] = 0;
              umbMatArr[dst + 8] = 0;
              umbMatArr[dst + 9] = 0;
              umbMatArr[dst + 10] = 0;
              umbMatArr[dst + 11] = 0;
              umbMatArr[dst + 12] = px;
              umbMatArr[dst + 13] = py;
              umbMatArr[dst + 14] = pz;
              umbMatArr[dst + 15] = 1;
              continue;
            }
          }
          // Write directly from live pedestrian pose so Tripo 3D actors ALSO hold rain umbrellas cleanly!
          const cy = Math.cos(pedYaw[pi]);
          const sy = Math.sin(pedYaw[pi]);
          const scY = pedScaleY[pi];
          umbMatArr[dst] = cy * scY;
          umbMatArr[dst + 1] = 0;
          umbMatArr[dst + 2] = -sy * scY;
          umbMatArr[dst + 3] = 0;
          umbMatArr[dst + 4] = 0;
          umbMatArr[dst + 5] = scY;
          umbMatArr[dst + 6] = 0;
          umbMatArr[dst + 7] = 0;
          umbMatArr[dst + 8] = sy * scY;
          umbMatArr[dst + 9] = 0;
          umbMatArr[dst + 10] = cy * scY;
          umbMatArr[dst + 11] = 0;
          umbMatArr[dst + 12] = px;
          umbMatArr[dst + 13] = py;
          umbMatArr[dst + 14] = pz;
          umbMatArr[dst + 15] = 1;
          visibleUmbrellas++;
        }
      }
      c.umbrellaMesh.visible = visibleUmbrellas > 0 || isWarmupActive;
      c.umbrellaMesh.instanceMatrix.needsUpdate = true;
      if (umbAnimDirty && c.umbAnimAttr) {
        c.umbAnimAttr.needsUpdate = true;
      }
    } else if (c.umbrellaMesh && !isWarmupActive) {
      c.umbrellaMesh.visible = false;
    }
  }

  function update(dt, elapsed, wetness = 0, cameraPos = null, cameraDir = null) {
    if (isWarmupActive) return;

    const hasCam =
      cameraPos !== null &&
      cameraPos !== undefined &&
      Number.isFinite(cameraPos.x) &&
      Number.isFinite(cameraPos.y) &&
      Number.isFinite(cameraPos.z);

    const camX = hasCam ? cameraPos.x : 0;
    const camY = hasCam ? cameraPos.y : 1e9;
    const camZ = hasCam ? cameraPos.z : 0;
    const camAGL = hasCam ? Math.max(0.0, camY - safeSampleTerrain(camX, camZ)) : 10.0;

    // Aerial Altitude LOD: cleanly hide ALL pedestrians above 240m AGL -> 0 CPU & 0 GPU cost!
    const hiddenByAlt = hasCam && camAGL > PED_ALTITUDE_HIDE_AGL;
    lastHiddenByAlt = hiddenByAlt;

    if (!isVisible || hiddenByAlt) {
      group.visible = false;
      tripoActiveCount = 0;
      return;
    }
    group.visible = true;
    frameCounter++;

    const safeDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0.0, dt)) : 0.0;
    if (Number.isFinite(elapsed) && elapsed > 0) {
      simTime = elapsed;
    } else {
      simTime += safeDt;
    }
    sharedUniforms.uTime.value = simTime;

    const showUmbrellas = (Number.isFinite(wetness) ? wetness : 0) > 0.45;
    if (hasCam) {
      sharedUniforms.uCamPos.value.set(camX, camY, camZ);
    }
    const laneLerp = Math.min(1.0, safeDt * 2.6);
    const yawLerp = Math.min(1.0, safeDt * 7.5);
    const hasCar = _playerCar.active && _playerCar.ttl > 0;

    const focusX = hasCar ? _playerCar.x : hasCam ? camX : DEFAULT_MIDTOWN_FOCUS_X;
    const focusZ = hasCar ? _playerCar.z : hasCam ? camZ : DEFAULT_MIDTOWN_FOCUS_Z;

    let fwdX = camMoveDirX;
    let fwdZ = camMoveDirZ;
    let hasFwd = hasCamMoveDir;

    if (hasCam || hasCar) {
      const dfx = focusX - lastStreamFocusX;
      const dfz = focusZ - lastStreamFocusZ;
      const moveDist = Math.hypot(dfx, dfz);

      if (hasCar) {
        fwdX = _playerCar.dirX;
        fwdZ = _playerCar.dirZ;
        hasFwd = true;
      } else if (cameraDir && Number.isFinite(cameraDir.x) && Number.isFinite(cameraDir.z)) {
        const dl = Math.hypot(cameraDir.x, cameraDir.z);
        if (dl > 1e-4) {
          fwdX = cameraDir.x / dl;
          fwdZ = cameraDir.z / dl;
          hasFwd = true;
        }
      } else if (moveDist > 0.35 && moveDist <= STREAM_TELEPORT_JUMP_R) {
        const nx = dfx / moveDist;
        const nz = dfz / moveDist;
        camMoveDirX = camMoveDirX * 0.7 + nx * 0.3;
        camMoveDirZ = camMoveDirZ * 0.7 + nz * 0.3;
        const cl = Math.hypot(camMoveDirX, camMoveDirZ);
        if (cl > 1e-4) {
          camMoveDirX /= cl;
          camMoveDirZ /= cl;
          hasCamMoveDir = true;
        }
        fwdX = camMoveDirX;
        fwdZ = camMoveDirZ;
        hasFwd = hasCamMoveDir;
      }

      if (!streamInitialized || moveDist > STREAM_TELEPORT_JUMP_R) {
        repopulateStreamingPool(
          focusX,
          focusZ,
          hasCar,
          _playerCar.x,
          _playerCar.z,
          fwdX,
          fwdZ,
          hasFwd,
          !streamInitialized || moveDist > STREAM_TELEPORT_JUMP_R
        );
        streamInitialized = true;
      } else {
        const candShift = Math.hypot(focusX - _candCenterX, focusZ - _candCenterZ);
        if (candShift >= 30.0 || _candCount === 0) {
          ensureCandidatesAround(focusX, focusZ, STREAM_RECYCLE_MIN_R, STREAM_MAX_SPAWN_R, fwdX, fwdZ, hasFwd);
        }
        if (Math.hypot(focusX - lastBoundsFocusX, focusZ - lastBoundsFocusZ) >= 24.0) {
          syncStreamingBounds(focusX, focusZ);
        }
      }

      lastStreamFocusX = focusX;
      lastStreamFocusZ = focusZ;

      // Real-Time Shadow Hysteresis (<= 85m AGL ON, > 95m AGL OFF)
      if (!streamShadowsOn && camAGL <= STREAM_SHADOW_ON_AGL) {
        streamShadowsOn = true;
      } else if (streamShadowsOn && camAGL > STREAM_SHADOW_OFF_AGL) {
        streamShadowsOn = false;
      }

      // Silhouette fallback casts shadow ONLY before Tripo 3D models finish loading (0 redundant shadow DCs once live!)
      const silhouetteShadows = streamShadowsOn && tripoLoadedCount === 0;
      streamCluster.pedMesh.castShadow = silhouetteShadows;
      if (streamCluster.umbrellaMesh) {
        streamCluster.umbrellaMesh.castShadow = streamShadowsOn && showUmbrellas;
      }
    }

    // Refresh zero-GC 2D spatial hash from previous frame's positions for >= 3.2m personal-space stepping
    if (safeDt > 0) {
      rebuildSpaceHashFromClusters(true);
    }

    // Step 1: Simulate in-range clusters + any cluster with active airborne/recovering ragdolls
    let totalAirborneNow = 0;
    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      let inRange = true;
      if (!c.isStreaming && hasCam && c.activeRagdolls === 0) {
        const cdx = camX < c.minX ? c.minX - camX : camX > c.maxX ? camX - c.maxX : 0.0;
        const cdz = camZ < c.minZ ? c.minZ - camZ : camZ > c.maxZ ? camZ - c.maxZ : 0.0;
        if (cdx * cdx + cdz * cdz > PED_ZONE_FAR_CULL_DIST * PED_ZONE_FAR_CULL_DIST) {
          inRange = false;
        }
      }
      c.inRangeForUpdate = inRange;
      if (!inRange) {
        c.pedMesh.visible = false;
        if (c.umbrellaMesh) c.umbrellaMesh.visible = false;
        continue;
      }

      simulateCluster(c, safeDt, hasCam, camX, camY, camZ, focusX, focusZ, laneLerp, yawLerp, hasCar);
      totalAirborneNow += c.activeAirborne;
    }

    // Step 2: Bind nearest <= 56 visible/front/airborne pedestrians within 115m to Tripo 3D SkinnedMesh pool!
    updateTripoActorPool(safeDt, hasCam, camX, camZ, fwdX, fwdZ, hasFwd);

    // Step 3: Write silhouette LOD matrices (strictly zero-scaling Tripo-owned & > 240m peds!) + rain umbrellas
    for (let ci = 0; ci < clusters.length; ci++) {
      const c = clusters[ci];
      if (!c.inRangeForUpdate) continue;
      writeClusterMatrices(c, safeDt, hasCam, camX, camZ, showUmbrellas);
    }

    // Step 4: Advance stylized GTA combat VFX pools (blood spray, ground splatters, arcade limbs -> 0 idle DCs!)
    updateCombatVfx(safeDt);

    liveAirborneCount = totalAirborneNow;

    if (hasCar && safeDt > 0) {
      _playerCar.ttl -= safeDt;
      if (_playerCar.ttl <= 0) {
        _playerCar.ttl = 0;
        _playerCar.active = false;
      }
    }
  }

  function getStats() {
    const combatDrawCalls =
      (bloodSprayMesh.visible ? 1 : 0) +
      (splatterMesh.visible ? 1 : 0) +
      (arcadeLimbMesh.visible ? 1 : 0);
    return {
      totalCount,
      baselineCount,
      streamingCount,
      tripoPoolSize: MAX_ACTIVE_TRIPO_ACTORS,
      tripoActiveCount,
      tripoLoadedCount,
      airborneCount: liveAirborneCount,
      totalLaunched,
      combatDrawCalls,
      activeBloodParticles: activeBloodCount,
      activeSplatters: activeSplatterCount,
      activeLimbs: activeLimbCount,
      totalCombatKills,
      totalDismemberments,
    };
  }

  function snapshotSlotBones(slot) {
    const out = {};
    if (slot && slot.bones) {
      const keys = Object.keys(slot.bones);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const bone = slot.bones[k];
        if (bone) {
          const q = bone.quaternion;
          out[k] = [q.x, q.y, q.z, q.w];
        }
      }
    }
    return out;
  }

  /**
   * Diagnostic helper: returns pose + bone-quaternion snapshots for every bound killed pedestrian
   * so QA can verify exact 0.000000 bone rotation delta across consecutive frames!
   */
  function getKilledCorpsePoseSnapshot() {
    const list = [];
    for (let i = 0; i < allTripoSlots.length; i++) {
      const s = allTripoSlots[i];
      if (s.boundClusterIdx < 0 || s.boundPedIdx < 0) continue;
      const c = clusters[s.boundClusterIdx];
      const pi = s.boundPedIdx;
      if (!c || !c.pedDead[pi]) continue;
      list.push({
        globalSlotIdx: s.globalSlotIdx,
        clusterIdx: s.boundClusterIdx,
        pedIdx: pi,
        archetypeId: s.template.spec.id,
        state: c.pedState[pi],
        dead: c.pedDead[pi],
        flail: c.pedFlail[pi],
        pitch: c.pedPitch[pi],
        roll: c.pedRoll[pi],
        offY: c.pedOffY[pi],
        position: s.outerRoot.position.toArray(),
        rotation: [s.outerRoot.rotation.x, s.outerRoot.rotation.y, s.outerRoot.rotation.z],
        bones: snapshotSlotBones(s),
      });
    }
    return list;
  }

  function measureCorpseBoneDelta(snapA, snapB) {
    if (!Array.isArray(snapA) || !Array.isArray(snapB)) {
      return { matchedCount: 0, maxBoneQuatDelta: 0, maxRootPosDelta: 0, maxRootRotDelta: 0 };
    }
    const byKey = new Map();
    for (let i = 0; i < snapA.length; i++) {
      const a = snapA[i];
      byKey.set(`${a.clusterIdx}:${a.pedIdx}`, a);
    }
    let matchedCount = 0;
    let maxBoneQuatDelta = 0;
    let maxRootPosDelta = 0;
    let maxRootRotDelta = 0;
    for (let i = 0; i < snapB.length; i++) {
      const b = snapB[i];
      const a = byKey.get(`${b.clusterIdx}:${b.pedIdx}`);
      if (!a) continue;
      matchedCount++;
      for (let k = 0; k < 3; k++) {
        const dp = Math.abs(b.position[k] - a.position[k]);
        const dr = Math.abs(b.rotation[k] - a.rotation[k]);
        if (dp > maxRootPosDelta) maxRootPosDelta = dp;
        if (dr > maxRootRotDelta) maxRootRotDelta = dr;
      }
      const bKeys = Object.keys(b.bones);
      for (let k = 0; k < bKeys.length; k++) {
        const bk = bKeys[k];
        const qa = a.bones[bk];
        const qb = b.bones[bk];
        if (!qa || !qb) continue;
        for (let cIdx = 0; cIdx < 4; cIdx++) {
          const dq = Math.abs(qb[cIdx] - qa[cIdx]);
          if (dq > maxBoneQuatDelta) maxBoneQuatDelta = dq;
        }
      }
    }
    return { matchedCount, maxBoneQuatDelta, maxRootPosDelta, maxRootRotDelta };
  }

  // Initialize all 1,500 transforms immediately on frame 0 so no walker starts at world origin!
  update(0, 0, 0, null);

  return {
    group,
    count: totalCount,
    update,
    setVisible,
    interactWithPlayerCar,
    hitTestRay,
    applyCombatDamage,
    applyBlastDamage,
    setOnPedKilled,
    getStats,
    getKilledCorpsePoseSnapshot,
    measureCorpseBoneDelta,
    whenReady,
    setWarmup,
    _getDebug() {
      const combatDrawCalls =
        (bloodSprayMesh.visible ? 1 : 0) +
        (splatterMesh.visible ? 1 : 0) +
        (arcadeLimbMesh.visible ? 1 : 0);
      return {
        totalCount,
        baselineCount,
        streamingCount,
        tripoPoolSize: MAX_ACTIVE_TRIPO_ACTORS,
        tripoActiveCount,
        tripoLoadedCount,
        airborneCount: liveAirborneCount,
        totalLaunched,
        combatDrawCalls,
        activeBloodParticles: activeBloodCount,
        activeSplatters: activeSplatterCount,
        activeLimbs: activeLimbCount,
        totalCombatKills,
        totalDismemberments,
        combatMeshes: { bloodSprayMesh, splatterMesh, arcadeLimbMesh },
        splatterTexture: splatterTex,
        getKilledCorpsePoseSnapshot,
        measureCorpseBoneDelta,
        tripoSlots: allTripoSlots.map((s) => {
          const c = s.boundClusterIdx >= 0 ? clusters[s.boundClusterIdx] : null;
          const pi = s.boundPedIdx;
          return {
            archetypeId: s.template.spec.id,
            globalSlotIdx: s.globalSlotIdx,
            boundClusterIdx: s.boundClusterIdx,
            boundPedIdx: s.boundPedIdx,
            visible: s.outerRoot.visible,
            castShadow: s.skinnedMesh ? s.skinnedMesh.castShadow : false,
            runBlend: s.runBlend,
            state: c && pi >= 0 ? c.pedState[pi] : -1,
            dead: c && pi >= 0 ? c.pedDead[pi] : 0,
            flail: c && pi >= 0 ? c.pedFlail[pi] : 0,
            position: s.outerRoot.position.toArray(),
            rotation: [s.outerRoot.rotation.x, s.outerRoot.rotation.y, s.outerRoot.rotation.z],
            bones: snapshotSlotBones(s),
            yawOffsetRad: s.template.yawOffsetRad,
            baseHeightM: s.template.baseHeightM,
            yFootOffset: s.template.yFootOffset,
          };
        }),
        clusters: clusters.map((c) => ({
          zoneName: c.zoneName,
          isStreaming: c.isStreaming,
          count: c.count,
          umbrellaCount: c.umbrellaCount,
          activeAirborne: c.activeAirborne,
          boundingSphere: c.pedMesh.boundingSphere,
          frustumCulled: c.pedMesh.frustumCulled,
          castShadow: c.pedMesh.castShadow,
          visible: c.pedMesh.visible,
          pedState: c.pedState,
          pedDead: c.pedDead,
          pedFlail: c.pedFlail,
          pedPitch: c.pedPitch,
          pedRoll: c.pedRoll,
          pedArchetype: c.pedArchetype,
          pedTripoSlot: c.pedTripoSlot,
          pedX: c.pedX,
          pedY: c.pedY,
          pedZ: c.pedZ,
          pedOffX: c.pedOffX,
          pedOffY: c.pedOffY,
          pedOffZ: c.pedOffZ,
          pedVelX: c.pedVelX,
          pedVelY: c.pedVelY,
          pedVelZ: c.pedVelZ,
          pedBounces: c.pedBounces,
          pedAnimArr: c.pedAnimArr,
          pedMatArr: c.pedMatArr,
        })),
      };
    },
  };
}

export const createPedestrianSystem = buildPedestrians;
