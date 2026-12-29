import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToLocal } from "../geo/projection.js";
import { getTrafficSignalState } from "./streetFurniture.js";

// Tight 450m x 450m spatial tiling coalesced to <= 30 active tiles (strict <= 30 tree DCs city-wide!)
const TREE_RAW_TILE_SIZE = 450.0;
const TREE_MAX_SPATIAL_TILES = 30;
const TREE_LOD_NEAR_IN_SQ = 460.0 * 460.0;   // Switch FAR -> NEAR <= 460m (40m hysteresis band around 480m!)
const TREE_LOD_NEAR_OUT_SQ = 500.0 * 500.0;  // Switch NEAR -> FAR > 500m

/**
 * Coalesce raw 450m x 450m park-tree cells greedily down to `maxTiles` while keeping
 * dense Central Park / Midtown cells tightly bounded (~450m–900m) for surgical frustum & LOD culling.
 */
function buildCoalescedTreeTiles(rawCells, maxTiles = TREE_MAX_SPATIAL_TILES) {
  const clusters = [];
  for (const cell of rawCells.values()) {
    clusters.push({
      indices: cell.indices,
      minX: cell.minX,
      maxX: cell.maxX,
      minY: cell.minY,
      maxY: cell.maxY,
      minZ: cell.minZ,
      maxZ: cell.maxZ,
    });
  }
  while (clusters.length > maxTiles) {
    let bestI = -1;
    let bestJ = -1;
    let bestCost = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      const a = clusters[i];
      for (let j = i + 1; j < clusters.length; j++) {
        const b = clusters[j];
        const nMinX = a.minX < b.minX ? a.minX : b.minX;
        const nMaxX = a.maxX > b.maxX ? a.maxX : b.maxX;
        const nMinZ = a.minZ < b.minZ ? a.minZ : b.minZ;
        const nMaxZ = a.maxZ > b.maxZ ? a.maxZ : b.maxZ;
        const spanX = nMaxX - nMinX;
        const spanZ = nMaxZ - nMinZ;
        const diag = Math.hypot(spanX, spanZ);
        const maxSpan = spanX > spanZ ? spanX : spanZ;
        const nCount = a.indices.length + b.indices.length;
        const cost = diag * (1.0 + maxSpan * 0.0005) * Math.pow(nCount, 0.30);
        if (cost < bestCost) {
          bestCost = cost;
          bestI = i;
          bestJ = j;
        }
      }
    }
    if (bestI < 0) break;
    const a = clusters[bestI];
    const b = clusters[bestJ];
    for (let k = 0; k < b.indices.length; k++) a.indices.push(b.indices[k]);
    if (b.minX < a.minX) a.minX = b.minX;
    if (b.maxX > a.maxX) a.maxX = b.maxX;
    if (b.minY < a.minY) a.minY = b.minY;
    if (b.maxY > a.maxY) a.maxY = b.maxY;
    if (b.minZ < a.minZ) a.minZ = b.minZ;
    if (b.maxZ > a.maxZ) a.maxZ = b.maxZ;
    clusters.splice(bestJ, 1);
  }
  clusters.sort((a, b) => b.minZ - a.minZ);
  return clusters;
}

/**
 * Normalize & apply baked vertex color (with optional vertical hemisphere shading)
 * so multi-part geometries merge seamlessly with mergeGeometries().
 */
function colorGeo(geo, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();

  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;

  for (let i = 0; i < count; i++) {
    let s = 1.0;
    if (yShadeMin !== yShadeMax && invSpan > 0) {
      const t = THREE.MathUtils.clamp((pos.getY(i) - y0) * invSpan, 0, 1);
      s = yShadeMin + (yShadeMax - yShadeMin) * t;
    }
    colors[i * 3] = Math.min(1, col.r * s);
    colors[i * 3 + 1] = Math.min(1, col.g * s);
    colors[i * 3 + 2] = Math.min(1, col.b * s);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function prepPlainGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  return g;
}

function mergeAndDispose(parts) {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function hashSeed(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function createPrng(seed = 1337) {
  let s = (seed | 0) || 1337;
  return function nextRand() {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Exact zero-allocation 4-axis Separating Axis Theorem (SAT) 2D OBB overlap test.
 * Returns true iff the two padded vehicle footprints intersect in XZ.
 */
function obbsOverlap2D(ax, az, adx, adz, aHL, aHW, bx, bz, bdx, bdz, bHL, bHW, pad = 0.0) {
  const dx = bx - ax;
  const dz = bz - az;
  const aL = aHL + pad;
  const aW = aHW + pad;
  const bL = bHL + pad;
  const bW = bHW + pad;

  const maxR = aL + aW + bL + bW;
  if (dx * dx + dz * dz >= maxR * maxR) return false;

  const arx = -adz;
  const arz = adx;
  const brx = -bdz;
  const brz = bdx;

  const cFF = Math.abs(adx * bdx + adz * bdz);
  const cFR = Math.abs(adx * brx + adz * brz);
  const cRF = Math.abs(arx * bdx + arz * bdz);
  const cRR = Math.abs(arx * brx + arz * brz);

  // Axis 1: A forward
  if (Math.abs(dx * adx + dz * adz) >= aL + bL * cFF + bW * cFR) return false;
  // Axis 2: A right
  if (Math.abs(dx * arx + dz * arz) >= aW + bL * cRF + bW * cRR) return false;
  // Axis 3: B forward
  if (Math.abs(dx * bdx + dz * bdz) >= bL + aL * cFF + aW * cRF) return false;
  // Axis 4: B right
  if (Math.abs(dx * brx + dz * brz) >= bW + aL * cFR + aW * cRR) return false;

  return true;
}

/**
 * Exact zero-allocation 4-axis SAT 2D OBB overlap + Minimum Translation Vector (MTV).
 * Pushes box A (player car) cleanly out of box B (AI vehicle) along the minimum penetration axis.
 * Populates `out = { hit, nx, nz, depth }` and returns `true` iff overlapping.
 */
function obbOverlapMTV2D(ax, az, adx, adz, aHL, aHW, bx, bz, bdx, bdz, bHL, bHW, pad, out) {
  const dx = ax - bx;
  const dz = az - bz;
  const aL = aHL + pad;
  const aW = aHW + pad;
  const bL = bHL + pad;
  const bW = bHW + pad;

  const maxR = aL + aW + bL + bW;
  if (dx * dx + dz * dz >= maxR * maxR) {
    out.hit = false;
    return false;
  }

  const arx = -adz;
  const arz = adx;
  const brx = -bdz;
  const brz = bdx;

  const cFF = Math.abs(adx * bdx + adz * bdz);
  const cFR = Math.abs(adx * brx + adz * brz);
  const cRF = Math.abs(arx * bdx + arz * bdz);
  const cRR = Math.abs(arx * brx + arz * brz);

  let minOverlap = Infinity;
  let mtvX = 0;
  let mtvZ = 0;

  // Axis 1: A forward
  let dist = dx * adx + dz * adz;
  let overlap = aL + bL * cFF + bW * cFR - Math.abs(dist);
  if (overlap <= 0) {
    out.hit = false;
    return false;
  }
  if (overlap < minOverlap) {
    minOverlap = overlap;
    const s = dist >= 0 ? 1 : -1;
    mtvX = adx * s;
    mtvZ = adz * s;
  }

  // Axis 2: A right
  dist = dx * arx + dz * arz;
  overlap = aW + bL * cRF + bW * cRR - Math.abs(dist);
  if (overlap <= 0) {
    out.hit = false;
    return false;
  }
  if (overlap < minOverlap) {
    minOverlap = overlap;
    const s = dist >= 0 ? 1 : -1;
    mtvX = arx * s;
    mtvZ = arz * s;
  }

  // Axis 3: B forward
  dist = dx * bdx + dz * bdz;
  overlap = bL + aL * cFF + aW * cRF - Math.abs(dist);
  if (overlap <= 0) {
    out.hit = false;
    return false;
  }
  if (overlap < minOverlap) {
    minOverlap = overlap;
    const s = dist >= 0 ? 1 : -1;
    mtvX = bdx * s;
    mtvZ = bdz * s;
  }

  // Axis 4: B right
  dist = dx * brx + dz * brz;
  overlap = bW + aL * cFR + aW * cRR - Math.abs(dist);
  if (overlap <= 0) {
    out.hit = false;
    return false;
  }
  if (overlap < minOverlap) {
    minOverlap = overlap;
    const s = dist >= 0 ? 1 : -1;
    mtvX = brx * s;
    mtvZ = brz * s;
  }

  out.hit = true;
  out.nx = mtvX;
  out.nz = mtvZ;
  out.depth = minOverlap;
  return true;
}

function makeBranchSegment(ax, ay, az, bx, by, bz, rBottom, rTop, radialSegs = 4) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1, true);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

// Hero landmark plaza exclusions (220 Central Park South porte-cochère + Lincoln Center Josie Robertson Plaza)
const CPS_220_PORTE_POS = latLonToLocal(40.767207, -73.980206);
const LINCOLN_PLAZA_POS = latLonToLocal(40.772359, -73.983537);
const LINCOLN_PLAZA_COS = Math.cos(-0.509231);
const LINCOLN_PLAZA_SIN = Math.sin(-0.509231);

function isInsideHeroPlazaExclusion(x, z) {
  const cdx = x - CPS_220_PORTE_POS.x;
  const cdz = z - CPS_220_PORTE_POS.z;
  if (cdx * cdx + cdz * cdz < 10.5 * 10.5) return true;
  const ldx = x - LINCOLN_PLAZA_POS.x;
  const ldz = z - LINCOLN_PLAZA_POS.z;
  const lx = ldx * LINCOLN_PLAZA_COS + ldz * LINCOLN_PLAZA_SIN;
  const lz = -ldx * LINCOLN_PLAZA_SIN + ldz * LINCOLN_PLAZA_COS;
  if (Math.abs(lx) < 44.0 && Math.abs(lz) < 28.5) return true;
  return false;
}

// ============================================================================
// 1. 2-TIER LOD BOTANICAL MANHATTAN PARK TREES (Central Park & NYC Parks)
//    - Unified Trunk+Canopy InstancedMesh per tight spatial tile (50% fewer DCs!)
//    - NEAR LOD (<= 480m): 82 tris (fluted bark trunk + 2 boughs + 3 sculpted organic lobes)
//    - FAR  LOD (>  480m): 26 tris (tapered bark stalk + sculpted botanical crown w/ matched AO)
//    - Shared instanceMatrix & instanceColor buffers between NEAR/FAR (0 duplicate VRAM!)
// ============================================================================
function attachFoliageMask(geo, val) {
  const count = geo.getAttribute("position").count;
  const mask = new Float32Array(count);
  if (val !== 0) mask.fill(val);
  geo.setAttribute("aFoliageMask", new THREE.BufferAttribute(mask, 1));
  return geo;
}

function buildSculptedCanopyLobes(lobes, centerY = 5.95) {
  const parts = [];
  const invY = 1.0 / (9.8 - 3.2);

  for (let li = 0; li < lobes.length; li++) {
    const l = lobes[li];
    const raw = l.octa ? new THREE.OctahedronGeometry(l.r, 0) : new THREE.IcosahedronGeometry(l.r, 0);
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g.getAttribute("uv")) g.deleteAttribute("uv");

    const pos = g.getAttribute("position");
    const vCount = pos.count;

    for (let i = 0; i < vCount; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);
      const rLen = Math.hypot(vx, vy, vz) || 1.0;
      const ux = vx / rLen;
      const uy = vy / rLen;
      const uz = vz / rLen;
      const leafCrinkle =
        1.0 +
        0.16 * Math.sin(ux * 3.9 + l.seed) * Math.cos(uz * 3.7 - l.seed * 0.7) +
        0.10 * Math.sin(uy * 4.5 + ux * 2.9 + l.seed * 1.3);
      const skirtY = uy < -0.15 ? 0.78 : 1.02;
      vx = vx * leafCrinkle * l.sx + l.x;
      vy = vy * leafCrinkle * l.sy * skirtY + l.y;
      vz = vz * leafCrinkle * l.sz + l.z;
      pos.setXYZ(i, vx, vy, vz);
    }

    // True per-face flat architectural normals (crisp faceted diorama foliage matching GPT v0.11.0!)
    g.computeVertexNormals();
    const nrm = g.getAttribute("normal");
    const colors = new Float32Array(vCount * 3);

    for (let i = 0; i < vCount; i += 3) {
      const fny = (nrm.getY(i) + nrm.getY(i + 1) + nrm.getY(i + 2)) / 3.0;
      const fpy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3.0;
      const fpx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3.0;
      const fpz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3.0;
      const rDist = Math.hypot(fpx, (fpy - centerY) * 1.1, fpz);

      const hFrac = THREE.MathUtils.clamp((fpy - 3.2) * invY, 0.0, 1.0);
      const radialAO = THREE.MathUtils.clamp((rDist - 0.75) / 2.95, 0.0, 1.0);
      const upSun = THREE.MathUtils.clamp(fny * 0.55 + 0.45, 0.0, 1.0);
      const facetVar = 0.90 + 0.20 * Math.abs(Math.sin((i + 1) * 2.13 + l.seed * 4.7));

      const lum = (0.46 + 0.42 * hFrac + 0.26 * upSun) * (0.76 + 0.24 * radialAO) * l.tone * facetVar;
      const warmTip = THREE.MathUtils.clamp(hFrac * upSun, 0.0, 1.0);
      const r = Math.min(1.0, lum * (0.94 + 0.22 * warmTip));
      const gr = Math.min(1.0, lum * (1.00 + 0.12 * warmTip));
      const b = Math.min(1.0, lum * (0.82 - 0.10 * warmTip));
      for (let k = 0; k < 3; k++) {
        colors[(i + k) * 3] = r;
        colors[(i + k) * 3 + 1] = gr;
        colors[(i + k) * 3 + 2] = b;
      }
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    attachFoliageMask(g, 1.0);
    parts.push(g);
  }
  return parts;
}

function createParkTreeNearGeometry() {
  const parts = [];

  // 1) Crisp 5-sided tapered dark-bark trunk anchored -0.35m below sloped park turf (10 tris)
  const mainTrunk = new THREE.CylinderGeometry(0.18, 0.50, 4.10, 5, 1, true);
  const fPos = mainTrunk.getAttribute("position");
  for (let i = 0; i < fPos.count; i++) {
    const px = fPos.getX(i);
    const py = fPos.getY(i);
    const pz = fPos.getZ(i);
    const ang = Math.atan2(pz, px);
    const tBot = THREE.MathUtils.clamp((0.2 - py) / 2.2, 0, 1);
    const flute = 1.0 + 0.14 * tBot * Math.cos(ang * 3.0 + 0.4);
    fPos.setXYZ(i, px * flute + (py > 0 ? 0.04 : 0.0), py + 1.70, pz * flute);
  }
  mainTrunk.computeVertexNormals();
  parts.push(attachFoliageMask(colorGeo(mainTrunk, 0x4f3f32, 0.72, 1.04, -0.35, 3.75), 0.0));

  // 2) Three angled spreading boughs supporting the faceted leaf clusters (3 x 6 = 18 tris -> 28 trunk tris)
  const boughA = makeBranchSegment(0.04, 2.75, -0.02, -1.42, 4.90, 0.86, 0.14, 0.068, 3);
  parts.push(attachFoliageMask(colorGeo(boughA, 0x564537, 0.86, 1.04, 2.6, 5.1), 0.0));
  const boughB = makeBranchSegment(0.04, 2.95, 0.02, 1.44, 5.05, -0.82, 0.13, 0.064, 3);
  parts.push(attachFoliageMask(colorGeo(boughB, 0x564537, 0.86, 1.04, 2.6, 5.2), 0.0));
  const boughC = makeBranchSegment(0.0, 3.15, 0.04, 0.18, 5.25, 1.24, 0.12, 0.058, 3);
  parts.push(attachFoliageMask(colorGeo(boughC, 0x564537, 0.86, 1.04, 2.9, 5.4), 0.0));

  // 3) Asymmetric 5-cluster crisp flat-shaded faceted canopy (84 tris -> 112 tris total NEAR LOD!)
  const canopyParts = buildSculptedCanopyLobes([
    { x:  0.06, y: 7.42, z: -0.08, r: 2.38, sx: 1.24, sy: 0.86, sz: 1.18, tone: 1.08, seed: 1.1 },
    { x: -1.48, y: 5.58, z:  0.90, r: 2.02, sx: 1.22, sy: 0.80, sz: 1.15, tone: 0.94, seed: 2.7 },
    { x:  1.42, y: 5.84, z: -0.96, r: 1.98, sx: 1.18, sy: 0.82, sz: 1.12, tone: 1.02, seed: 4.3 },
    { x:  0.24, y: 5.95, z:  1.48, r: 1.62, sx: 1.18, sy: 0.78, sz: 1.10, tone: 0.98, seed: 5.9, octa: true },
    { x: -0.82, y: 6.55, z: -1.16, r: 1.56, sx: 1.16, sy: 0.80, sz: 1.12, tone: 1.05, seed: 7.4, octa: true },
  ]);
  for (let i = 0; i < canopyParts.length; i++) parts.push(canopyParts[i]);

  return {
    geo: mergeAndDispose(parts),
    trunkTris: 28,
    canopyTris: 76,
  };
}

function createParkTreeFarGeometry() {
  const parts = [];

  // 1) Crisp 3-sided tapered bark trunk stalk (6 tris)
  const stalk = new THREE.CylinderGeometry(0.24, 0.50, 4.55, 3, 1, true);
  stalk.translate(0, 1.925, 0);
  stalk.computeVertexNormals();
  parts.push(attachFoliageMask(colorGeo(stalk, 0x4f3f32, 0.76, 1.04, -0.35, 4.20), 0.0));

  // 2) Single flat-shaded faceted crown (20 tris -> 26 tris total FAR LOD!)
  const canopyParts = buildSculptedCanopyLobes(
    [{ x: 0.02, y: 6.22, z: -0.02, r: 3.24, sx: 1.18, sy: 0.84, sz: 1.12, tone: 1.02, seed: 1.9 }],
    6.05
  );
  for (let i = 0; i < canopyParts.length; i++) parts.push(canopyParts[i]);

  return {
    geo: mergeAndDispose(parts),
    trunkTris: 6,
    canopyTris: 20,
  };
}

function createUnifiedParkTreeMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.89,
    metalness: 0.0,
  });
  mat.customProgramCacheKey = () => "nyc-park-tree-unified-v1";
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aFoliageMask;
        varying float vFoliageMask;`
      )
      .replace(
        "#include <color_vertex>",
        `vFoliageMask = aFoliageMask;
        #if defined( USE_COLOR_ALPHA )
          vColor = vec4( 1.0 );
        #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
          vColor = vec3( 1.0 );
        #endif
        #ifdef USE_COLOR
          vColor *= color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aFoliageMask );
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vFoliageMask;`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( 0.93, 0.87, vFoliageMask );`
      );
  };
  return mat;
}

// ============================================================================
// 2. DETAILED MULTI-PART NYC VEHICLE FLEET PROTOTYPES (tires flush at y = 0)
//    All prototypes face +Z (headlights at +halfLen, taillights at -halfLen)
// ============================================================================

function createSedanPrototypes() {
  const bodyParts = [];
  const chassis = new THREE.BoxGeometry(1.90, 0.64, 4.54);
  chassis.translate(0, 0.66, 0);
  bodyParts.push(prepPlainGeo(chassis));

  const hood = new THREE.BoxGeometry(1.80, 0.17, 1.32);
  hood.translate(0, 1.03, 1.44);
  bodyParts.push(prepPlainGeo(hood));

  const trunk = new THREE.BoxGeometry(1.80, 0.16, 0.94);
  trunk.translate(0, 1.03, -1.66);
  bodyParts.push(prepPlainGeo(trunk));

  const roof = new THREE.BoxGeometry(1.56, 0.085, 2.18);
  roof.translate(0, 1.535, -0.10);
  bodyParts.push(prepPlainGeo(roof));

  for (const sx of [-1, 1]) {
    const mirror = new THREE.BoxGeometry(0.16, 0.10, 0.14);
    mirror.translate(sx * 1.01, 1.06, 0.56);
    bodyParts.push(prepPlainGeo(mirror));
  }

  const glassParts = [];
  const glass = new THREE.CylinderGeometry(1.04, 1.24, 0.52, 4);
  glass.rotateY(Math.PI * 0.25);
  glass.scale(1.03, 1.0, 1.46);
  glass.translate(0, 1.24, -0.10);
  glassParts.push(colorGeo(glass, 0x162638, 0.85, 1.18, 0.98, 1.50));

  const chromeTrim = new THREE.BoxGeometry(0.96, 0.045, 0.08);
  chromeTrim.translate(0, 0.78, 2.29);
  glassParts.push(colorGeo(chromeTrim, 0xcfd8e2));

  for (const wx of [-0.88, 0.88]) {
    for (const wz of [-1.37, 1.37]) {
      const rim = new THREE.CylinderGeometry(0.18, 0.18, 0.255, 6);
      rim.rotateZ(Math.PI * 0.5);
      rim.translate(wx, 0.32, wz);
      glassParts.push(colorGeo(rim, 0xb2bcc8));
    }
  }

  const trimParts = [];
  const fBump = new THREE.BoxGeometry(1.94, 0.22, 0.16);
  fBump.translate(0, 0.40, 2.27);
  trimParts.push(colorGeo(fBump, 0x20242a));

  const grille = new THREE.BoxGeometry(0.90, 0.22, 0.07);
  grille.translate(0, 0.69, 2.285);
  trimParts.push(colorGeo(grille, 0x171b20));

  const rBump = new THREE.BoxGeometry(1.94, 0.22, 0.16);
  rBump.translate(0, 0.40, -2.27);
  trimParts.push(colorGeo(rBump, 0x20242a));

  const rocker = new THREE.BoxGeometry(1.92, 0.14, 2.22);
  rocker.translate(0, 0.32, 0);
  trimParts.push(colorGeo(rocker, 0x1c2026));

  const plate = new THREE.BoxGeometry(0.38, 0.13, 0.04);
  plate.translate(0, 0.58, -2.29);
  trimParts.push(colorGeo(plate, 0xe8ca6a));

  for (const wx of [-0.88, 0.88]) {
    for (const wz of [-1.37, 1.37]) {
      const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 6);
      wheel.rotateZ(Math.PI * 0.5);
      wheel.translate(wx, 0.32, wz);
      trimParts.push(colorGeo(wheel, 0x191c21));
    }
  }

  // Crisp hard-surface warm headlights (+Z) & red taillight bars (-Z) for overhead readability
  for (const hx of [-0.66, 0.66]) {
    const hl = new THREE.BoxGeometry(0.34, 0.14, 0.06);
    hl.translate(hx, 0.74, 2.30);
    glassParts.push(colorGeo(hl, 0xfff0c8));
    const tl = new THREE.BoxGeometry(0.38, 0.14, 0.06);
    tl.translate(hx, 0.76, -2.30);
    trimParts.push(colorGeo(tl, 0xc82420));
  }

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    glassGeo: mergeAndDispose(glassParts),
    trimGeo: mergeAndDispose(trimParts),
  };
}

function createNypdPrototypes() {
  const liveryParts = [];
  const NYPD_BLUE = 0x0052b4;

  const mainStripe = new THREE.BoxGeometry(1.936, 0.18, 4.22);
  mainStripe.translate(0, 0.76, 0.02);
  liveryParts.push(colorGeo(mainStripe, NYPD_BLUE));

  const lowerStripe = new THREE.BoxGeometry(1.936, 0.065, 3.86);
  lowerStripe.translate(0, 0.54, 0.0);
  liveryParts.push(colorGeo(lowerStripe, NYPD_BLUE));

  const hoodBand = new THREE.BoxGeometry(1.36, 0.025, 0.42);
  hoodBand.translate(0, 1.125, 1.46);
  liveryParts.push(colorGeo(hoodBand, NYPD_BLUE));

  const trunkBand = new THREE.BoxGeometry(1.28, 0.12, 0.04);
  trunkBand.translate(0, 0.96, -2.285);
  liveryParts.push(colorGeo(trunkBand, NYPD_BLUE));

  for (const px of [-0.42, 0.42]) {
    const upright = new THREE.BoxGeometry(0.08, 0.50, 0.16);
    upright.translate(px, 0.58, 2.38);
    liveryParts.push(colorGeo(upright, 0x1a1e24));
  }
  const pushTop = new THREE.BoxGeometry(0.94, 0.075, 0.10);
  pushTop.translate(0, 0.76, 2.40);
  liveryParts.push(colorGeo(pushTop, 0x1a1e24));
  const pushMid = new THREE.BoxGeometry(0.94, 0.075, 0.10);
  pushMid.translate(0, 0.52, 2.40);
  liveryParts.push(colorGeo(pushMid, 0x1a1e24));

  const barMount = new THREE.BoxGeometry(1.18, 0.065, 0.24);
  barMount.translate(0, 1.605, 0.06);
  liveryParts.push(colorGeo(barMount, 0x1b2028));

  const lightParts = [];
  const redPod = new THREE.BoxGeometry(0.46, 0.11, 0.22);
  redPod.translate(-0.33, 1.675, 0.06);
  lightParts.push(colorGeo(redPod, 0xff1616));

  const whitePod = new THREE.BoxGeometry(0.18, 0.095, 0.20);
  whitePod.translate(0, 1.67, 0.06);
  lightParts.push(colorGeo(whitePod, 0xd8e2f0));

  const bluePod = new THREE.BoxGeometry(0.46, 0.11, 0.22);
  bluePod.translate(0.33, 1.675, 0.06);
  lightParts.push(colorGeo(bluePod, 0x1668ff));

  return {
    liveryGeo: mergeAndDispose(liveryParts),
    lightbarGeo: mergeAndDispose(lightParts),
  };
}

// Dedicated ultra-lean 2-DC NYPD Pursuit Interceptor geometry (1 merged body DC + 1 strobing lightbar DC!)
function createPursuitCruiserPrototypes() {
  const bodyParts = [];
  const WHITE = 0xf4f7fb;
  const NYPD_BLUE = 0x0052b4;
  const GLASS = 0x142234;
  const TRIM = 0x1a1e25;
  const RIM = 0xb8c4d0;

  // Muscular Explorer/Interceptor pursuit silhouette facing +Z (tires flush y = 0)
  const lowerBody = new THREE.BoxGeometry(2.02, 0.72, 4.92);
  lowerBody.translate(0, 0.72, 0);
  bodyParts.push(colorGeo(lowerBody, WHITE, 0.90, 1.04, 0.36, 1.08));

  const hood = new THREE.BoxGeometry(1.92, 0.20, 1.44);
  hood.translate(0, 1.15, 1.56);
  bodyParts.push(colorGeo(hood, WHITE, 0.94, 1.05, 1.05, 1.25));

  const roof = new THREE.BoxGeometry(1.78, 0.11, 2.74);
  roof.translate(0, 1.72, -0.44);
  bodyParts.push(colorGeo(roof, WHITE));

  // NYPD royal-blue livery stripes + hood & rear deck markings
  const mainStripe = new THREE.BoxGeometry(2.05, 0.22, 4.54);
  mainStripe.translate(0, 0.80, 0.02);
  bodyParts.push(colorGeo(mainStripe, NYPD_BLUE));

  const hoodStripe = new THREE.BoxGeometry(1.42, 0.03, 0.46);
  hoodStripe.translate(0, 1.26, 1.58);
  bodyParts.push(colorGeo(hoodStripe, NYPD_BLUE));

  const rearStripe = new THREE.BoxGeometry(1.54, 0.18, 0.05);
  rearStripe.translate(0, 1.00, -2.47);
  bodyParts.push(colorGeo(rearStripe, NYPD_BLUE));

  // Tinted cabin glass
  const cabinGlass = new THREE.BoxGeometry(1.80, 0.56, 2.58);
  cabinGlass.translate(0, 1.40, -0.38);
  bodyParts.push(colorGeo(cabinGlass, GLASS, 0.85, 1.18, 1.12, 1.68));

  const windshield = new THREE.BoxGeometry(1.74, 0.58, 0.14);
  windshield.rotateX(-0.38);
  windshield.translate(0, 1.40, 0.94);
  bodyParts.push(colorGeo(windshield, GLASS));

  // Heavy NYPD front ramming push-bumper + bumpers + lightbar bracket
  for (const px of [-0.46, 0.46]) {
    const upright = new THREE.BoxGeometry(0.10, 0.58, 0.18);
    upright.translate(px, 0.62, 2.56);
    bodyParts.push(colorGeo(upright, TRIM));
  }
  const pushTop = new THREE.BoxGeometry(1.06, 0.09, 0.12);
  pushTop.translate(0, 0.84, 2.58);
  bodyParts.push(colorGeo(pushTop, TRIM));
  const pushMid = new THREE.BoxGeometry(1.06, 0.09, 0.12);
  pushMid.translate(0, 0.54, 2.58);
  bodyParts.push(colorGeo(pushMid, TRIM));

  const fBump = new THREE.BoxGeometry(2.06, 0.24, 0.16);
  fBump.translate(0, 0.42, 2.46);
  bodyParts.push(colorGeo(fBump, TRIM));
  const rBump = new THREE.BoxGeometry(2.06, 0.24, 0.16);
  rBump.translate(0, 0.42, -2.46);
  bodyParts.push(colorGeo(rBump, TRIM));

  const barBase = new THREE.BoxGeometry(1.28, 0.07, 0.26);
  barBase.translate(0, 1.80, 0.02);
  bodyParts.push(colorGeo(barBase, TRIM));

  for (const wx of [-0.94, 0.94]) {
    for (const wz of [-1.48, 1.48]) {
      const tire = new THREE.CylinderGeometry(0.37, 0.37, 0.26, 6);
      tire.rotateZ(Math.PI * 0.5);
      tire.translate(wx, 0.37, wz);
      bodyParts.push(colorGeo(tire, TRIM));

      const rim = new THREE.CylinderGeometry(0.20, 0.20, 0.275, 6);
      rim.rotateZ(Math.PI * 0.5);
      rim.translate(wx, 0.37, wz);
      bodyParts.push(colorGeo(rim, RIM));
    }
  }

  // DC #2: Flashing Red/White/Blue Roof Lightbar + Wig-Wag Front Grille & Rear Deck Strobes
  const lightParts = [];
  const redPod = new THREE.BoxGeometry(0.54, 0.14, 0.26);
  redPod.translate(-0.36, 1.89, 0.02);
  lightParts.push(colorGeo(redPod, 0xff1624));

  const whitePod = new THREE.BoxGeometry(0.20, 0.12, 0.24);
  whitePod.translate(0, 1.88, 0.02);
  lightParts.push(colorGeo(whitePod, 0xf2f7ff));

  const bluePod = new THREE.BoxGeometry(0.54, 0.14, 0.26);
  bluePod.translate(0.36, 1.89, 0.02);
  lightParts.push(colorGeo(bluePod, 0x1672ff));

  // Front headlights / wig-wag flashers
  const flHead = new THREE.BoxGeometry(0.36, 0.16, 0.08);
  flHead.translate(-0.68, 0.84, 2.48);
  lightParts.push(colorGeo(flHead, 0xfff4d8));
  const frHead = new THREE.BoxGeometry(0.36, 0.16, 0.08);
  frHead.translate(0.68, 0.84, 2.48);
  lightParts.push(colorGeo(frHead, 0xfff4d8));

  // Rear red/blue deck & brake strobes
  const rlTail = new THREE.BoxGeometry(0.38, 0.18, 0.08);
  rlTail.translate(-0.68, 0.88, -2.48);
  lightParts.push(colorGeo(rlTail, 0xff1e24));
  const rrTail = new THREE.BoxGeometry(0.38, 0.18, 0.08);
  rrTail.translate(0.68, 0.88, -2.48);
  lightParts.push(colorGeo(rrTail, 0x1e74ff));

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    lightbarGeo: mergeAndDispose(lightParts),
  };
}

function createSuvPrototypes() {
  const bodyParts = [];
  const chassis = new THREE.BoxGeometry(2.04, 0.80, 5.12);
  chassis.translate(0, 0.80, 0);
  bodyParts.push(prepPlainGeo(chassis));

  const hood = new THREE.BoxGeometry(1.96, 0.22, 1.48);
  hood.translate(0, 1.24, 1.72);
  bodyParts.push(prepPlainGeo(hood));

  const roof = new THREE.BoxGeometry(1.86, 0.11, 3.28);
  roof.translate(0, 1.88, -0.66);
  bodyParts.push(prepPlainGeo(roof));

  const rearCap = new THREE.BoxGeometry(1.92, 0.64, 0.26);
  rearCap.translate(0, 1.54, -2.41);
  bodyParts.push(prepPlainGeo(rearCap));

  for (const sx of [-1, 1]) {
    const mirror = new THREE.BoxGeometry(0.18, 0.13, 0.16);
    mirror.translate(sx * 1.10, 1.26, 0.68);
    bodyParts.push(prepPlainGeo(mirror));
  }

  const glassParts = [];
  const cabinGlass = new THREE.BoxGeometry(1.88, 0.60, 3.04);
  cabinGlass.translate(0, 1.54, -0.58);
  glassParts.push(colorGeo(cabinGlass, 0x121d2b, 0.86, 1.16, 1.24, 1.84));

  const windshield = new THREE.BoxGeometry(1.82, 0.64, 0.16);
  windshield.rotateX(-0.34);
  windshield.translate(0, 1.53, 1.00);
  glassParts.push(colorGeo(windshield, 0x17273a, 0.85, 1.18, 1.22, 1.84));

  const grille = new THREE.BoxGeometry(1.16, 0.44, 0.08);
  grille.translate(0, 0.92, 2.57);
  glassParts.push(colorGeo(grille, 0xcad4e0));

  for (const rx of [-0.82, 0.82]) {
    const rail = new THREE.BoxGeometry(0.06, 0.06, 2.74);
    rail.translate(rx, 1.96, -0.72);
    glassParts.push(colorGeo(rail, 0xc0cad6));
  }

  for (const wx of [-0.95, 0.95]) {
    for (const wz of [-1.56, 1.56]) {
      const rim = new THREE.CylinderGeometry(0.24, 0.24, 0.285, 6);
      rim.rotateZ(Math.PI * 0.5);
      rim.translate(wx, 0.40, wz);
      glassParts.push(colorGeo(rim, 0xc2ccd8));
    }
  }

  const trimParts = [];
  const fBump = new THREE.BoxGeometry(2.08, 0.26, 0.18);
  fBump.translate(0, 0.46, 2.56);
  trimParts.push(colorGeo(fBump, 0x1d2127));

  const rBump = new THREE.BoxGeometry(2.08, 0.26, 0.18);
  rBump.translate(0, 0.46, -2.56);
  trimParts.push(colorGeo(rBump, 0x1d2127));

  const stepBoard = new THREE.BoxGeometry(2.14, 0.08, 2.38);
  stepBoard.translate(0, 0.34, 0);
  trimParts.push(colorGeo(stepBoard, 0x22262e));

  for (const wx of [-0.95, 0.95]) {
    for (const wz of [-1.56, 1.56]) {
      const tire = new THREE.CylinderGeometry(0.40, 0.40, 0.27, 6);
      tire.rotateZ(Math.PI * 0.5);
      tire.translate(wx, 0.40, wz);
      trimParts.push(colorGeo(tire, 0x181b20));
    }
  }

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    glassGeo: mergeAndDispose(glassParts),
    trimGeo: mergeAndDispose(trimParts),
  };
}

function createMtaBusPrototypes() {
  const bodyParts = [];

  const lowerBlue = new THREE.BoxGeometry(2.54, 0.96, 11.76);
  lowerBlue.translate(0, 0.90, 0);
  bodyParts.push(colorGeo(lowerBlue, 0x0052a5, 0.88, 1.06, 0.42, 1.38));

  const upperWhite = new THREE.BoxGeometry(2.50, 1.72, 11.72);
  upperWhite.translate(0, 2.24, 0);
  bodyParts.push(colorGeo(upperWhite, 0xf2f5f9, 0.94, 1.04, 1.38, 3.10));

  const topStripe = new THREE.BoxGeometry(2.54, 0.20, 11.60);
  topStripe.translate(0, 2.86, 0);
  bodyParts.push(colorGeo(topStripe, 0x0058b0));

  const bellows = new THREE.BoxGeometry(2.58, 2.66, 0.70);
  bellows.translate(0, 1.75, -0.50);
  bodyParts.push(colorGeo(bellows, 0x262b32));

  const podFront = new THREE.BoxGeometry(1.88, 0.38, 3.65);
  podFront.translate(0, 3.29, 2.45);
  bodyParts.push(colorGeo(podFront, 0xd8dfe6));

  const podRear = new THREE.BoxGeometry(1.88, 0.34, 3.10);
  podRear.translate(0, 3.27, -3.35);
  bodyParts.push(colorGeo(podRear, 0xd0d7df));

  const fBump = new THREE.BoxGeometry(2.58, 0.30, 0.20);
  fBump.translate(0, 0.56, 5.92);
  bodyParts.push(colorGeo(fBump, 0x1e2228));

  const rBump = new THREE.BoxGeometry(2.58, 0.30, 0.20);
  rBump.translate(0, 0.56, -5.92);
  bodyParts.push(colorGeo(rBump, 0x1e2228));

  for (const wx of [-1.20, 1.20]) {
    for (const wz of [-4.10, 0.72, 4.00]) {
      const w = new THREE.CylinderGeometry(0.47, 0.47, 0.32, 6);
      w.rotateZ(Math.PI * 0.5);
      w.translate(wx, 0.47, wz);
      bodyParts.push(colorGeo(w, 0x1a1d22));

      const rim = new THREE.CylinderGeometry(0.24, 0.24, 0.335, 6);
      rim.rotateZ(Math.PI * 0.5);
      rim.translate(wx, 0.47, wz);
      bodyParts.push(colorGeo(rim, 0xa0aab6));
    }
  }

  const winParts = [];
  const sideGlassFront = new THREE.BoxGeometry(2.55, 1.02, 5.05);
  sideGlassFront.translate(0, 2.08, 2.58);
  winParts.push(prepPlainGeo(sideGlassFront));

  const sideGlassRear = new THREE.BoxGeometry(2.55, 1.02, 4.48);
  sideGlassRear.translate(0, 2.08, -3.28);
  winParts.push(prepPlainGeo(sideGlassRear));

  const frontGlass = new THREE.BoxGeometry(2.26, 1.22, 0.10);
  frontGlass.translate(0, 2.02, 5.86);
  winParts.push(prepPlainGeo(frontGlass));

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    windowGeo: mergeAndDispose(winParts),
  };
}

function createDeliveryTruckGeometry() {
  const parts = [];

  const cab = new THREE.BoxGeometry(2.16, 1.72, 1.88);
  cab.translate(0, 1.44, 2.58);
  parts.push(colorGeo(cab, 0xf2f5f8, 0.90, 1.05, 0.58, 2.30));

  const windshield = new THREE.BoxGeometry(2.00, 0.78, 0.08);
  windshield.translate(0, 1.78, 3.53);
  parts.push(colorGeo(windshield, 0x1a2a3c));

  const cabSideGlass = new THREE.BoxGeometry(2.19, 0.68, 0.96);
  cabSideGlass.translate(0, 1.78, 2.74);
  parts.push(colorGeo(cabSideGlass, 0x1a2a3c));

  const grille = new THREE.BoxGeometry(1.42, 0.36, 0.08);
  grille.translate(0, 1.02, 3.53);
  parts.push(colorGeo(grille, 0x3b424c));

  const fBump = new THREE.BoxGeometry(2.24, 0.26, 0.18);
  fBump.translate(0, 0.56, 3.56);
  parts.push(colorGeo(fBump, 0x262b32));

  const cargoBox = new THREE.BoxGeometry(2.34, 2.38, 5.02);
  cargoBox.translate(0, 2.04, -1.04);
  parts.push(colorGeo(cargoBox, 0xf6f8fa, 0.92, 1.05, 0.85, 3.23));

  const topTrim = new THREE.BoxGeometry(2.38, 0.11, 5.06);
  topTrim.translate(0, 3.19, -1.04);
  parts.push(colorGeo(topTrim, 0xc2cbd4));

  const botTrim = new THREE.BoxGeometry(2.38, 0.10, 5.06);
  botTrim.translate(0, 0.88, -1.04);
  parts.push(colorGeo(botTrim, 0xb8c2cc));

  const fleetStripe = new THREE.BoxGeometry(2.365, 0.24, 4.44);
  fleetStripe.translate(0, 2.15, -1.04);
  parts.push(colorGeo(fleetStripe, 0x2b5788));

  const rearDoor = new THREE.BoxGeometry(2.02, 2.06, 0.06);
  rearDoor.translate(0, 1.96, -3.55);
  parts.push(colorGeo(rearDoor, 0xd4dae2));

  const rBump = new THREE.BoxGeometry(2.28, 0.18, 0.24);
  rBump.translate(0, 0.54, -3.60);
  parts.push(colorGeo(rBump, 0x262b32));

  const chassisFrame = new THREE.BoxGeometry(1.76, 0.34, 6.20);
  chassisFrame.translate(0, 0.68, 0.05);
  parts.push(colorGeo(chassisFrame, 0x232830));

  for (const wx of [-1.06, 1.06]) {
    for (const wz of [-1.96, 2.38]) {
      const tire = new THREE.CylinderGeometry(0.44, 0.44, 0.32, 6);
      tire.rotateZ(Math.PI * 0.5);
      tire.translate(wx, 0.44, wz);
      parts.push(colorGeo(tire, 0x191c22));

      const rim = new THREE.CylinderGeometry(0.22, 0.22, 0.335, 6);
      rim.rotateZ(Math.PI * 0.5);
      rim.translate(wx, 0.44, wz);
      parts.push(colorGeo(rim, 0x9aa4b2));
    }
  }

  return mergeAndDispose(parts);
}

function createSharedVehicleLightsPrototypes() {
  const hlParts = [];
  for (const sx of [-1, 1]) {
    const lamp = new THREE.BoxGeometry(0.26, 0.86, 0.10);
    lamp.translate(sx * 0.37, 0.06, 0);
    hlParts.push(colorGeo(lamp, 0xfff8e2));

    const drl = new THREE.BoxGeometry(0.22, 0.26, 0.11);
    drl.translate(sx * 0.37, -0.42, 0.01);
    hlParts.push(colorGeo(drl, 0xfff0cc));
  }

  const blParts = [];
  for (const sx of [-1, 1]) {
    const tail = new THREE.BoxGeometry(0.28, 1.0, 0.11);
    tail.translate(sx * 0.37, 0, 0);
    blParts.push(prepPlainGeo(tail));
  }
  const centerBar = new THREE.BoxGeometry(0.76, 0.28, 0.08);
  centerBar.translate(0, 0.04, -0.01);
  blParts.push(prepPlainGeo(centerBar));

  const amberGeo = prepPlainGeo(new THREE.BoxGeometry(1, 1, 1));

  return {
    headlightsGeo: mergeAndDispose(hlParts),
    brakelightsGeo: mergeAndDispose(blParts),
    amberSignGeo: amberGeo,
  };
}

function createStatenIslandFerryPrototypes() {
  const hullParts = [];

  const waterline = new THREE.BoxGeometry(11.8, 1.8, 38.5);
  waterline.translate(0, 0.3, 0);
  hullParts.push(colorGeo(waterline, 0x262b32));

  for (const sz of [-1, 1]) {
    const bowWater = new THREE.CylinderGeometry(5.6, 5.9, 1.8, 10);
    bowWater.scale(1.0, 1.0, 0.55);
    bowWater.translate(0, 0.3, sz * 19.2);
    hullParts.push(colorGeo(bowWater, 0x262b32));

    const bowOrange = new THREE.CylinderGeometry(5.8, 5.6, 2.7, 10);
    bowOrange.scale(1.0, 1.0, 0.56);
    bowOrange.translate(0, 2.55, sz * 19.2);
    hullParts.push(colorGeo(bowOrange, 0xe85e1a));
  }

  const mainHull = new THREE.BoxGeometry(12.2, 2.7, 38.6);
  mainHull.translate(0, 2.55, 0);
  hullParts.push(colorGeo(mainHull, 0xe85e1a, 0.90, 1.06, 1.2, 3.9));

  const deck1Core = new THREE.BoxGeometry(10.2, 2.5, 31.0);
  deck1Core.translate(0, 5.15, 0);
  hullParts.push(colorGeo(deck1Core, 0xe46522));

  const deck2Floor = new THREE.BoxGeometry(11.4, 0.36, 33.4);
  deck2Floor.translate(0, 6.58, 0);
  hullParts.push(colorGeo(deck2Floor, 0xf2f5f8));

  const deck2Cabin = new THREE.BoxGeometry(9.4, 2.30, 26.5);
  deck2Cabin.translate(0, 7.90, 0);
  hullParts.push(colorGeo(deck2Cabin, 0xf4f6f9, 0.92, 1.04, 6.75, 9.05));

  const topRoof = new THREE.BoxGeometry(10.0, 0.32, 28.0);
  topRoof.translate(0, 9.20, 0);
  hullParts.push(colorGeo(topRoof, 0xe4e8ee));

  for (const sz of [-1, 1]) {
    const bridge = new THREE.BoxGeometry(7.2, 1.95, 5.2);
    bridge.translate(0, 10.32, sz * 9.8);
    hullParts.push(colorGeo(bridge, 0xf6f8fa));

    const bridgeRoof = new THREE.BoxGeometry(7.6, 0.24, 5.8);
    bridgeRoof.translate(0, 11.40, sz * 9.8);
    hullParts.push(colorGeo(bridgeRoof, 0xdce2e8));
  }

  for (const fz of [-2.4, 2.4]) {
    const stack = new THREE.CylinderGeometry(0.95, 1.18, 3.2, 10);
    stack.translate(0, 10.85, fz);
    hullParts.push(colorGeo(stack, 0xe85e1a));

    const stackCap = new THREE.CylinderGeometry(0.98, 0.98, 0.72, 10);
    stackCap.translate(0, 12.65, fz);
    hullParts.push(colorGeo(stackCap, 0x22262c));
  }

  const winParts = [];
  const lowerWin = new THREE.BoxGeometry(10.42, 1.18, 28.4);
  lowerWin.translate(0, 5.18, 0);
  winParts.push(prepPlainGeo(lowerWin));

  const upperWin = new THREE.BoxGeometry(9.62, 1.12, 24.4);
  upperWin.translate(0, 7.98, 0);
  winParts.push(prepPlainGeo(upperWin));

  for (const sz of [-1, 1]) {
    const bridgeWin = new THREE.BoxGeometry(7.38, 0.86, 5.38);
    bridgeWin.translate(0, 10.46, sz * 9.8);
    winParts.push(prepPlainGeo(bridgeWin));
  }

  return {
    hullGeo: mergeAndDispose(hullParts),
    windowGeo: mergeAndDispose(winParts),
  };
}

// ============================================================================
// 3. REAL MANHATTAN LION ONE-WAY & MULTI-LANE TRAFFIC GRAPH COMPILER
// ============================================================================

function buildFallbackCorridorGraph() {
  const aveSpecs = [
    { lon0: -73.9970, lat0: 40.7315, lon1: -73.9495, lat1: 40.7965, halfW: 9.0, oneWayDir: -1 },
    { lon0: -73.9872, lat0: 40.7422, lon1: -73.9516, lat1: 40.7912, halfW: 8.5, oneWayDir: 1 },
    { lon0: -73.9810, lat0: 40.7471, lon1: -73.9522, lat1: 40.7866, halfW: 10.0, oneWayDir: 0 },
    { lon0: -73.9922, lat0: 40.7365, lon1: -73.9720, lat1: 40.7652, halfW: 9.0, oneWayDir: 1 },
    { lon0: -73.9965, lat0: 40.7430, lon1: -73.9788, lat1: 40.7675, halfW: 9.0, oneWayDir: -1 },
  ];
  const nodes = [];
  const edges = [];

  const cols = aveSpecs.length;
  const rows = 6;
  const gridIds = [];
  for (let c = 0; c < cols; c++) {
    const spec = aveSpecs[c];
    const colIds = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const p = latLonToLocal(
        spec.lat0 + (spec.lat1 - spec.lat0) * t,
        spec.lon0 + (spec.lon1 - spec.lon0) * t
      );
      const id = nodes.length;
      nodes.push([p.x, p.z, 1]);
      colIds.push(id);
    }
    gridIds.push(colIds);
  }
  for (let c = 0; c < cols; c++) {
    const ow = aveSpecs[c].oneWayDir;
    for (let r = 0; r < rows - 1; r++) {
      const a = gridIds[c][r];
      const b = gridIds[c][r + 1];
      const na = nodes[a];
      const nb = nodes[b];
      if (ow >= 0) edges.push([a, b, aveSpecs[c].halfW, 1, 0, [na[0], na[1], nb[0], nb[1]], 4, ow === 0 ? 0 : 1]);
      if (ow <= 0) edges.push([b, a, aveSpecs[c].halfW, 1, 0, [nb[0], nb[1], na[0], na[1]], 4, ow === 0 ? 0 : 1]);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = gridIds[c][r];
      const b = gridIds[c + 1][r];
      const na = nodes[a];
      const nb = nodes[b];
      edges.push([a, b, 7.5, r % 2 === 0 ? 1 : 0, 1, [na[0], na[1], nb[0], nb[1]], 2, 0]);
      edges.push([b, a, 7.5, r % 2 === 0 ? 1 : 0, 1, [nb[0], nb[1], na[0], na[1]], 2, 0]);
    }
  }
  return { nodes, edges };
}

/**
 * Build a smooth right-hand offset lane polyline from raw centerline vertices.
 * Right vector in Three.js (+X East, +Y Up, -Z North): Forward x Up = (-dz, dx).
 */
function buildLanePolyline(rawPts, segDx, segDz, laneOffset, laneIdx, laneKey, rawPtsY = null) {
  const ptCount = rawPts.length;
  const segCount = ptCount - 1;
  const ptsX = new Float32Array(ptCount);
  const ptsZ = new Float32Array(ptCount);
  const ptsY = rawPtsY && rawPtsY.length === ptCount ? new Float32Array(rawPtsY) : null;

  for (let k = 0; k < ptCount; k++) {
    let rx, rz;
    if (k === 0) {
      rx = -segDz[0];
      rz = segDx[0];
    } else if (k === ptCount - 1) {
      rx = -segDz[segCount - 1];
      rz = segDx[segCount - 1];
    } else {
      const rx0 = -segDz[k - 1];
      const rz0 = segDx[k - 1];
      const rx1 = -segDz[k];
      const rz1 = segDx[k];
      rx = rx0 + rx1;
      rz = rz0 + rz1;
      const rl = Math.hypot(rx, rz);
      if (rl > 1e-4) {
        rx /= rl;
        rz /= rl;
      } else {
        rx = rx1;
        rz = rz1;
      }
    }
    ptsX[k] = rawPts[k][0] + rx * laneOffset;
    ptsZ[k] = rawPts[k][1] + rz * laneOffset;
  }

  const cumDist = new Float32Array(ptCount);
  const lSegDx = new Float32Array(segCount);
  const lSegDz = new Float32Array(segCount);
  let len = 0;
  for (let s = 0; s < segCount; s++) {
    const dx = ptsX[s + 1] - ptsX[s];
    const dz = ptsZ[s + 1] - ptsZ[s];
    const l = Math.hypot(dx, dz);
    len += l;
    cumDist[s + 1] = len;
    if (l > 1e-5) {
      lSegDx[s] = dx / l;
      lSegDz[s] = dz / l;
    } else {
      lSegDx[s] = segDx[s];
      lSegDz[s] = segDz[s];
    }
  }
  if (len < 6.0) return null;

  return {
    laneIdx,
    laneKey,
    offset: laneOffset,
    ptsX,
    ptsY,
    ptsZ,
    cumDist,
    lSegDx,
    lSegDz,
    segCount,
    len,
    startDirX: lSegDx[0],
    startDirZ: lSegDz[0],
    endDirX: lSegDx[segCount - 1],
    endDirZ: lSegDz[segCount - 1],
    stopDist: 0,
    enterTrim: 0,
    exitTrim: 0,
  };
}

/**
 * Compile raw traffic_graph.json (supporting both legacy 6-field, Phase-4 LION 8-field,
 * and 3D elevation-aware `[fromIdx, toIdx, halfW, isMajor, axis, ptsFlat, lanes?, isOneWay?, ptsY?]`
 * edges + optional 4th node coordinate `y`!) into fast multi-lane simulation structures.
 */
function compileRoadGraph(raw) {
  if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges) || raw.edges.length === 0) {
    return null;
  }

  const nodeCount = raw.nodes.length;
  const nodes = new Array(nodeCount);
  const nodeMaxHalfW = new Float32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const n = raw.nodes[i];
    const hasY = Array.isArray(n) && n.length >= 4 && Number.isFinite(Number(n[3]));
    nodes[i] = {
      x: Number(n[0]) || 0,
      z: Number(n[1]) || 0,
      hasSignal: Boolean(n[2]),
      y: hasY ? Number(n[3]) : NaN,
    };
  }

  // Pre-scan directed node pairs so older 6-field traffic_graph.json safely infers one-way edges
  const directedPairs = new Set();
  for (let i = 0; i < raw.edges.length; i++) {
    const e = raw.edges[i];
    if (Array.isArray(e) && e.length >= 6) {
      directedPairs.add(`${e[0] | 0}_${e[1] | 0}`);
    }
  }

  const edges = [];
  const laneMeta = []; // flat array indexed by laneKey -> { edgeId, laneIdx, lane }
  let totalLanes = 0;

  for (let i = 0; i < raw.edges.length; i++) {
    const e = raw.edges[i];
    if (!Array.isArray(e) || e.length < 6) continue;
    const fromNode = e[0] | 0;
    const toNode = e[1] | 0;
    if (fromNode < 0 || fromNode >= nodeCount || toNode < 0 || toNode >= nodeCount || fromNode === toNode) {
      continue;
    }

    const halfW = Math.max(3.0, Math.min(18.0, Number(e[2]) || 6.0));
    const isMajor = Number(e[3]) ? 1 : 0;
    const axis = Number(e[4]) ? 1 : 0;
    const ptsFlat = e[5];
    if (!Array.isArray(ptsFlat) || ptsFlat.length < 4) continue;

    // Gracefully handle optional Phase-4 LION fields [lanes, isOneWay]
    const hasExplicitOneWay = e.length >= 8 && e[7] !== undefined && e[7] !== null;
    const hasReverseEdge = directedPairs.has(`${toNode}_${fromNode}`);
    // Safety: never treat an edge as one-way if an explicit reverse edge exists between the same nodes!
    const isOneWay = hasReverseEdge
      ? 0
      : hasExplicitOneWay
      ? Number(e[7]) ? 1 : 0
      : 1;

    const hasExplicitLanes = e.length >= 7 && Number.isFinite(Number(e[6])) && Number(e[6]) >= 1;
    const roadLanes = hasExplicitLanes
      ? Math.max(1, Math.min(8, Math.round(Number(e[6]))))
      : isOneWay
      ? Math.max(1, Math.round((halfW * 2.0) / 3.4))
      : Math.max(1, Math.round(halfW / 3.4));

    // Extract deduplicated centerline points (with optional per-vertex 3D elevation `e[8]` or node `y`)
    const explicitPtsY = e.length >= 9 && Array.isArray(e[8]) ? e[8] : null;
    const rawPts = [];
    const rawY = [];
    let hasAnyExplicitY = false;
    for (let k = 0; k + 1 < ptsFlat.length; k += 2) {
      const px = Number(ptsFlat[k]);
      const pz = Number(ptsFlat[k + 1]);
      if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
      if (rawPts.length > 0) {
        const prev = rawPts[rawPts.length - 1];
        if ((px - prev[0]) * (px - prev[0]) + (pz - prev[1]) * (pz - prev[1]) < 0.04) continue;
      }
      const ptIdx = k >> 1;
      const pyVal = explicitPtsY && ptIdx < explicitPtsY.length ? Number(explicitPtsY[ptIdx]) : NaN;
      if (Number.isFinite(pyVal)) hasAnyExplicitY = true;
      rawPts.push([px, pz]);
      rawY.push(pyVal);
    }
    if (rawPts.length < 2) continue;

    // Ensure polyline runs from fromNode -> toNode
    const fn = nodes[fromNode];
    const tn = nodes[toNode];
    const first = rawPts[0];
    const last = rawPts[rawPts.length - 1];
    const dFirstFrom = (first[0] - fn.x) ** 2 + (first[1] - fn.z) ** 2;
    const dLastFrom = (last[0] - fn.x) ** 2 + (last[1] - fn.z) ** 2;
    if (dLastFrom + 1.0 < dFirstFrom) {
      rawPts.reverse();
      rawY.reverse();
    }

    const segCount = rawPts.length - 1;
    const segDx = new Float64Array(segCount);
    const segDz = new Float64Array(segCount);
    const rawCum = new Float64Array(rawPts.length);
    let centerLen = 0;
    for (let s = 0; s < segCount; s++) {
      const dx = rawPts[s + 1][0] - rawPts[s][0];
      const dz = rawPts[s + 1][1] - rawPts[s][1];
      const l = Math.hypot(dx, dz);
      if (l > 1e-5) {
        segDx[s] = dx / l;
        segDz[s] = dz / l;
        centerLen += l;
      } else {
        segDx[s] = s > 0 ? segDx[s - 1] : 0;
        segDz[s] = s > 0 ? segDz[s - 1] : 1;
      }
      rawCum[s + 1] = centerLen;
    }
    if (centerLen < 6.0) continue;

    // Resolve optional per-vertex 3D road elevation array when node Y or edge ptsY are present
    let lanePtsY = null;
    if (hasAnyExplicitY || Number.isFinite(fn.y) || Number.isFinite(tn.y)) {
      lanePtsY = new Float32Array(rawPts.length);
      const yStart = Number.isFinite(rawY[0]) ? rawY[0] : Number.isFinite(fn.y) ? fn.y : tn.y;
      const yEnd = Number.isFinite(rawY[rawY.length - 1]) ? rawY[rawY.length - 1] : Number.isFinite(tn.y) ? tn.y : fn.y;
      for (let k = 0; k < rawPts.length; k++) {
        if (Number.isFinite(rawY[k])) {
          lanePtsY[k] = rawY[k];
        } else {
          const frac = centerLen > 1e-5 ? rawCum[k] / centerLen : 0;
          lanePtsY[k] = yStart + (yEnd - yStart) * frac;
        }
      }
    }

    // Multi-lane parallel offset computation:
    //   - True one-way multi-lane avenues (isOneWay === 1 && roadLanes >= 3 && halfW >= 5.2):
    //     Spread across 2 parallel travel lanes (+dLane outer/right, -dLane inner/left) with >= 3.36m
    //     center-to-center spacing (clearing Bus+Bus 2.54m by >= 0.82m & staying clear of bike lanes & curbs!)
    //   - Narrow one-way streets (1-2 lanes): single centered-right lane inside roadbed
    //   - Two-way streets: strict right-hand lane inside right half of asphalt
    const useMultiLane = isOneWay === 1 && roadLanes >= 3 && halfW >= 5.2;
    let offsets;
    if (useMultiLane) {
      const dLane = Math.max(1.68, Math.min(halfW * 0.30, 2.20));
      offsets = [dLane, -dLane];
    } else if (isOneWay === 1) {
      offsets = [Math.min(halfW * 0.16, 0.85)];
    } else {
      offsets = [Math.min(halfW * 0.44, 3.4)];
    }

    const edgeId = edges.length;
    const builtLanes = [];
    for (let li = 0; li < offsets.length; li++) {
      const lane = buildLanePolyline(rawPts, segDx, segDz, offsets[li], li, totalLanes + li, lanePtsY);
      if (lane) builtLanes.push(lane);
    }
    if (builtLanes.length === 0) continue;

    // Re-index laneKeys cleanly in case one offset failed
    for (let li = 0; li < builtLanes.length; li++) {
      builtLanes[li].laneIdx = li;
      builtLanes[li].laneKey = totalLanes++;
      laneMeta.push({ edgeId, laneIdx: li, lane: builtLanes[li] });
    }

    if (halfW > nodeMaxHalfW[fromNode]) nodeMaxHalfW[fromNode] = halfW;
    if (halfW > nodeMaxHalfW[toNode]) nodeMaxHalfW[toNode] = halfW;

    const lane0 = builtLanes[0];
    const midX = 0.5 * (lane0.ptsX[0] + lane0.ptsX[lane0.ptsX.length - 1]);
    const midZ = 0.5 * (lane0.ptsZ[0] + lane0.ptsZ[lane0.ptsZ.length - 1]);

    edges.push({
      id: edgeId,
      fromNode,
      toNode,
      halfW,
      roadLanes,
      isOneWay,
      numLanes: builtLanes.length,
      lanes: builtLanes,
      laneOffset: lane0.offset,
      isMajor,
      axis,
      len: lane0.len,
      startDirX: lane0.startDirX,
      startDirZ: lane0.startDirZ,
      endDirX: lane0.endDirX,
      endDirZ: lane0.endDirZ,
      midX,
      midZ,
      stopDist: 0,
      enterTrim: 0,
      exitTrim: 0,
      hasSignalAtTo: nodes[toNode].hasSignal,
      alive: true,
    });
  }

  if (edges.length === 0) return null;

  // Iteratively prune dead-end sink edges so every active edge circulates endlessly
  const outEdges = Array.from({ length: nodeCount }, () => []);
  let changed = true;
  while (changed) {
    changed = false;
    for (let n = 0; n < nodeCount; n++) outEdges[n].length = 0;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.alive) outEdges[e.fromNode].push(i);
    }
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.alive && outEdges[e.toNode].length === 0) {
        e.alive = false;
        changed = true;
      }
    }
  }

  for (let n = 0; n < nodeCount; n++) outEdges[n].length = 0;
  const aliveEdges = [];
  let oneWayEdgeCount = 0;
  let multiLaneEdgeCount = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e.alive) continue;
    outEdges[e.fromNode].push(i);
    aliveEdges.push(i);
    if (e.isOneWay) oneWayEdgeCount++;
    if (e.numLanes >= 2) multiLaneEdgeCount++;
  }
  if (aliveEdges.length === 0) {
    for (let i = 0; i < edges.length; i++) {
      edges[i].alive = true;
      outEdges[edges[i].fromNode].push(i);
      aliveEdges.push(i);
    }
  }

  // Finalize stop lines (cleanly before crosswalk!) & turn trim zones on EVERY lane of every edge
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const fromMaxW = nodeMaxHalfW[e.fromNode] || e.halfW;
    const toMaxW = nodeMaxHalfW[e.toNode] || e.halfW;

    for (let li = 0; li < e.lanes.length; li++) {
      const ln = e.lanes[li];
      const stopBack = Math.min(Math.max(e.halfW, toMaxW * 0.85) + 7.5, ln.len * 0.36);
      ln.stopDist = Math.max(2.0, ln.len - stopBack);
      ln.enterTrim = Math.min(Math.max(e.halfW, fromMaxW * 0.72) * 0.78 + 1.6, ln.len * 0.22, 8.5);
      ln.exitTrim = Math.min(Math.max(e.halfW, toMaxW * 0.72) * 0.78 + 1.6, ln.len * 0.22, 8.5);
      if (ln.stopDist >= ln.len - ln.exitTrim - 0.5) {
        ln.stopDist = Math.max(1.0, ln.len - ln.exitTrim - 0.8);
      }
    }
    e.stopDist = e.lanes[0].stopDist;
    e.enterTrim = e.lanes[0].enterTrim;
    e.exitTrim = e.lanes[0].exitTrim;
  }

  return {
    nodes,
    edges,
    outEdges,
    aliveEdges,
    totalLanes,
    laneMeta,
    oneWayEdgeCount,
    multiLaneEdgeCount,
  };
}

function sampleLane(lane, s, out) {
  const clamped = s <= 0 ? 0 : s >= lane.len ? lane.len : s;
  const segCount = lane.segCount;
  if (segCount === 1) {
    const t = lane.len > 1e-5 ? clamped / lane.len : 0;
    out.x = lane.ptsX[0] + (lane.ptsX[1] - lane.ptsX[0]) * t;
    out.z = lane.ptsZ[0] + (lane.ptsZ[1] - lane.ptsZ[0]) * t;
    out.y = lane.ptsY ? lane.ptsY[0] + (lane.ptsY[1] - lane.ptsY[0]) * t : NaN;
    out.dx = lane.lSegDx[0];
    out.dz = lane.lSegDz[0];
    return out;
  }

  const cum = lane.cumDist;
  let lo = 0;
  let hi = segCount - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < clamped) lo = mid + 1;
    else hi = mid;
  }

  const d0 = cum[lo];
  const d1 = cum[lo + 1];
  const span = d1 - d0;
  const t = span > 1e-5 ? (clamped - d0) / span : 0;

  out.x = lane.ptsX[lo] + (lane.ptsX[lo + 1] - lane.ptsX[lo]) * t;
  out.z = lane.ptsZ[lo] + (lane.ptsZ[lo + 1] - lane.ptsZ[lo]) * t;
  out.y = lane.ptsY ? lane.ptsY[lo] + (lane.ptsY[lo + 1] - lane.ptsY[lo]) * t : NaN;
  out.dx = lane.lSegDx[lo];
  out.dz = lane.lSegDz[lo];
  return out;
}

const _turnP0 = { x: 0, y: NaN, z: 0, dx: 0, dz: 1 };
const _turnP2 = { x: 0, y: NaN, z: 0, dx: 0, dz: 1 };

function buildTurnBezier(graph, edgeA, laneIdxA, edgeB, laneIdxB, outTurn) {
  const laneA = edgeA.lanes[laneIdxA] || edgeA.lanes[0];
  const laneB = edgeB.lanes[laneIdxB] || edgeB.lanes[0];
  sampleLane(laneA, laneA.len - laneA.exitTrim, _turnP0);
  sampleLane(laneB, laneB.enterTrim, _turnP2);

  const q0x = _turnP0.x;
  const q0z = _turnP0.z;
  const q2x = _turnP2.x;
  const q2z = _turnP2.z;
  const t0x = _turnP0.dx;
  const t0z = _turnP0.dz;
  const t2x = _turnP2.dx;
  const t2z = _turnP2.dz;

  const dx = q2x - q0x;
  const dz = q2z - q0z;
  const det = t0x * t2z - t0z * t2x;
  const dot = t0x * t2x + t0z * t2z;

  let q1x = 0.5 * (q0x + q2x);
  let q1z = 0.5 * (q0z + q2z);

  if (Math.abs(det) > 0.14) {
    const a = (dx * t2z - dz * t2x) / det;
    const b = (t0x * dz - t0z * dx) / det;
    if (a > 0.4 && b > 0.4 && a < 24.0 && b < 24.0) {
      q1x = q0x + a * t0x;
      q1z = q0z + a * t0z;
    } else if (dot < -0.5) {
      q1x += t0x * 3.8;
      q1z += t0z * 3.8;
    }
  } else if (dot < -0.5) {
    q1x += t0x * 4.2;
    q1z += t0z * 4.2;
  }

  const node = graph.nodes[edgeA.toNode];
  const ndx = q1x - node.x;
  const ndz = q1z - node.z;
  if (Math.hypot(ndx, ndz) > 19.0) {
    q1x = 0.5 * (q0x + q2x);
    q1z = 0.5 * (q0z + q2z);
  }

  let arcLen = 0;
  let prevX = q0x;
  let prevZ = q0z;
  const STEPS = 8;
  for (let i = 1; i <= STEPS; i++) {
    const u = i / STEPS;
    const inv = 1 - u;
    const bx = inv * inv * q0x + 2 * inv * u * q1x + u * u * q2x;
    const bz = inv * inv * q0z + 2 * inv * u * q1z + u * u * q2z;
    arcLen += Math.hypot(bx - prevX, bz - prevZ);
    prevX = bx;
    prevZ = bz;
  }

  outTurn.q0x = q0x;
  outTurn.q0z = q0z;
  outTurn.q1x = q1x;
  outTurn.q1z = q1z;
  outTurn.q2x = q2x;
  outTurn.q2z = q2z;
  outTurn.y0 = Number.isFinite(_turnP0.y) ? _turnP0.y : NaN;
  outTurn.y2 = Number.isFinite(_turnP2.y) ? _turnP2.y : NaN;
  outTurn.arcLen = Math.max(0.5, arcLen);
  outTurn.isSharp = dot < 0.72;
  outTurn.fallbackDx = t2x;
  outTurn.fallbackDz = t2z;
  return outTurn;
}

function evalTurnBezier(turn, s, out, groundYSampler = null) {
  const u = THREE.MathUtils.clamp(s / turn.arcLen, 0, 1);
  const inv = 1 - u;
  out.x = inv * inv * turn.q0x + 2 * inv * u * turn.q1x + u * u * turn.q2x;
  out.z = inv * inv * turn.q0z + 2 * inv * u * turn.q1z + u * u * turn.q2z;
  const hasY0 = Number.isFinite(turn.y0);
  const hasY2 = Number.isFinite(turn.y2);
  if (hasY0 && hasY2) {
    out.y = turn.y0 + (turn.y2 - turn.y0) * u;
  } else if (hasY0 && !hasY2) {
    const g2 = typeof groundYSampler === "function" ? groundYSampler(turn.q2x, turn.q2z) : turn.y0;
    out.y = turn.y0 + (g2 - turn.y0) * u;
  } else if (!hasY0 && hasY2) {
    const g0 = typeof groundYSampler === "function" ? groundYSampler(turn.q0x, turn.q0z) : turn.y2;
    out.y = g0 + (turn.y2 - g0) * u;
  } else {
    out.y = NaN;
  }

  const tx = 2 * inv * (turn.q1x - turn.q0x) + 2 * u * (turn.q2x - turn.q1x);
  const tz = 2 * inv * (turn.q1z - turn.q0z) + 2 * u * (turn.q2z - turn.q1z);
  const tl = Math.hypot(tx, tz);
  if (tl > 1e-4) {
    out.dx = tx / tl;
    out.dz = tz / tl;
  } else {
    out.dx = turn.fallbackDx;
    out.dz = turn.fallbackDz;
  }
  return out;
}

// ============================================================================
// 4. MAIN BUILDER: 24,000+ SPATIAL PARK TREES + 1,200 ONE-WAY LION VEHICLES
//    + MULTI-LANE AVENUES + RIDE-TAXI CAMERA HOOK + STATEN ISLAND FERRIES
// ============================================================================

const VEH_KIND_SEDAN = 0; // Yellow Cab, NYPD Cruiser, Civilian Sedan
const VEH_KIND_SUV = 1; // Escalade-style Luxury SUV
const VEH_KIND_BUS = 2; // 11.8m NYC MTA Blue & White City Bus
const VEH_KIND_TRUCK = 3; // 7.2m White NYC Delivery Box Truck
const ROAD_SURFACE_Y_OFFSET = 0.28; // Flush on lowered +0.28m asphalt roadbed (16 cm below +0.44m sidewalks)

const CLASS_SPECS = [
  { halfLen: 2.30, halfWidth: 0.96, mass: 1650, aMax: 4.5, bComf: 3.9, timeHeadway: 1.05, aveMin: 10.6, aveMax: 14.0, crossMin: 8.2, crossMax: 11.0, cornerMax: 6.8 },
  { halfLen: 2.58, halfWidth: 1.03, mass: 2450, aMax: 4.3, bComf: 3.7, timeHeadway: 1.10, aveMin: 10.4, aveMax: 13.6, crossMin: 8.0, crossMax: 10.8, cornerMax: 6.4 },
  { halfLen: 5.90, halfWidth: 1.27, mass: 13500, aMax: 2.8, bComf: 2.9, timeHeadway: 1.35, aveMin: 8.6,  aveMax: 10.8, crossMin: 7.2, crossMax: 9.2,  cornerMax: 5.0 },
  { halfLen: 3.60, halfWidth: 1.17, mass: 5800, aMax: 3.2, bComf: 3.1, timeHeadway: 1.25, aveMin: 9.0,  aveMax: 11.4, crossMin: 7.5, crossMax: 9.5,  cornerMax: 5.4 },
];

function fallbackSignalState(elapsed) {
  const cyc = ((elapsed % 18.0) + 18.0) % 18.0;
  if (cyc < 7.5) return { aveState: "green", crossState: "red" };
  if (cyc < 9.0) return { aveState: "amber", crossState: "red" };
  if (cyc < 16.5) return { aveState: "red", crossState: "green" };
  return { aveState: "red", crossState: "amber" };
}

/**
 * Instanced 1:1 Multi-Layered Botanical Park Trees (partitioned into 5 frustum-culled spatial zones!)
 * + 1,200 Real LION 3D Elevation-Aware One-Way / Multi-Lane Manhattan Vehicles (0 SAT OBB overlaps, 0 red-light runners!)
 * + Playable Car <-> AI Traffic Yielding & Solid Collision Hook (`interactWithPlayerCar`, `setRoadHeightSampler`)
 * + Ride-Taxi Camera Hook (`getRideTaxiPose`, `nextRideTaxi`)
 * + Double-Deck Staten Island Orange Ferries
 */
export async function buildTreesAndTraffic(
  treesBinUrl,
  sampleTerrain,
  trafficGraphUrl = "/data/traffic_graph.json",
  options = null
) {
  const root = new THREE.Group();
  root.name = "NatureAndTraffic";

  const safeSampleTerrain =
    typeof sampleTerrain === "function"
      ? (x, z) => {
          const y = sampleTerrain(x, z);
          return Number.isFinite(y) ? y : 2.2;
        }
      : () => 2.2;

  let roadHeightSampler =
    typeof options === "function"
      ? options
      : options && typeof options.sampleRoadHeight === "function"
      ? options.sampleRoadHeight
      : null;

  let linkedPedSystem =
    options && options.pedestrianSystem && typeof options.pedestrianSystem.interactWithPlayerCar === "function"
      ? options.pedestrianSystem
      : null;

  let buildingCollider =
    options && typeof options.resolveBuildingCollision === "function"
      ? options.resolveBuildingCollision
      : options && typeof options.buildingCollider === "function"
      ? options.buildingCollider
      : null;

  function setBuildingCollider(fn) {
    buildingCollider = typeof fn === "function" ? fn : null;
  }

  function sampleSurfaceRoadY(x, z) {
    return safeSampleTerrain(x, z) + ROAD_SURFACE_Y_OFFSET;
  }

  function setRoadHeightSampler(fn) {
    roadHeightSampler = typeof fn === "function" ? fn : null;
    // Immediately re-ground ONLY vehicles on elevated3D edges; keep surface edges strictly on terrain + 0.28m!
    if (typeof vehicles !== "undefined" && vehicles.length > 0) {
      const regroundTmp = { x: 0, y: NaN, z: 0, dx: 0, dz: 1 };
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (v.inTurn) {
          evalTurnBezier(v.turn, v.turnS, regroundTmp, sampleSurfaceRoadY);
        } else {
          const edge = graph.edges[v.edgeId];
          const lane = edge ? edge.lanes[v.laneIdx] || edge.lanes[0] : null;
          if (lane) sampleLane(lane, v.s, regroundTmp);
          else regroundTmp.y = NaN;
        }
        const fX = v.x + v.dirX * v.halfLen;
        const fZ = v.z + v.dirZ * v.halfLen;
        const rX = v.x - v.dirX * v.halfLen;
        const rZ = v.z - v.dirZ * v.halfLen;
        const yF = sampleVehicleRoadY(fX, fZ, v.y, regroundTmp.y);
        const yR = sampleVehicleRoadY(rX, rZ, v.y, regroundTmp.y);
        v.y = 0.5 * (yF + yR);
        vyArr[i] = v.y;
        const rawSlope = -(yF - yR) / (v.halfLen * 2.0);
        v.pitch = rawSlope < -0.22 ? -0.22 : rawSlope > 0.22 ? 0.22 : rawSlope;
      }
      syncInstanceBuffers(0, lastSigTime);
    }
  }

  function registerPedestrianSystem(pedSys) {
    linkedPedSystem =
      pedSys && typeof pedSys.interactWithPlayerCar === "function" ? pedSys : null;
  }

  /**
   * 3D Elevation-Aware Road Surface Height Sampler:
   * Strictly ONLY queries `roadHeightSampler(x, z, graphY)` on elevated3D edges/turns that carry
   * an explicit `graphY` profile (`ptsY` / 3D node Y). Surface edges (`graphY === NaN`) stay strictly
   * locked to `terrain + 0.28m` so ground taxis underneath Park Ave Viaduct / HHP / FDR NEVER get
   * sucked up onto elevated highway decks!
   */
  function sampleVehicleRoadY(x, z, hintY = NaN, graphY = NaN) {
    if (!Number.isFinite(graphY)) {
      return safeSampleTerrain(x, z) + ROAD_SURFACE_Y_OFFSET;
    }
    if (roadHeightSampler) {
      const res = roadHeightSampler(x, z, graphY);
      const yVal = typeof res === "number" ? res : res && Number.isFinite(res.y) ? res.y : NaN;
      if (Number.isFinite(yVal)) return yVal;
    }
    return graphY;
  }

  // ---------- 1. Tight 450m Spatial-Tiled 2-Tier LOD Botanical Park Trees (<= 30 active DCs!) ----------
  let count = 0;
  let data = null;
  try {
    if (treesBinUrl && typeof treesBinUrl === "object" && ArrayBuffer.isView(treesBinUrl)) {
      data =
        treesBinUrl instanceof Float32Array
          ? treesBinUrl
          : new Float32Array(treesBinUrl.buffer, treesBinUrl.byteOffset, Math.floor(treesBinUrl.byteLength / 4));
      count = Math.floor(data.length / 5);
    } else if (treesBinUrl) {
      const res = await fetch(treesBinUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf && buf.byteLength >= 20) {
          data = new Float32Array(buf);
          count = Math.floor(data.length / 5);
        }
      }
    }
  } catch {
    count = 0;
  }

  const treeClusterMeshes = [];
  const treeTileEntries = []; // { nearMesh, farMesh, minX, maxX, minY, maxY, minZ, maxZ, count, lodState }
  let parkTrunkTris = 0;
  let parkCanopyTris = 0;
  let parkNearTris = 0;
  let parkFarTris = 0;
  let parkTreeTrunks = new Float32Array(0);
  if (count > 0 && data) {
    const rawCells = new Map();
    const invTile = 1.0 / TREE_RAW_TILE_SIZE;
    let placedTreeTotal = 0;
    for (let i = 0; i < count; i++) {
      const x = data[i * 5];
      const y = data[i * 5 + 1];
      const z = data[i * 5 + 2];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (isInsideHeroPlazaExclusion(x, z)) continue;
      const gx = Math.floor(x * invTile);
      const gz = Math.floor(z * invTile);
      const key = `${gx},${gz}`;
      let cell = rawCells.get(key);
      if (!cell) {
        cell = { indices: [], minX: x, maxX: x, minY: y, maxY: y, minZ: z, maxZ: z };
        rawCells.set(key, cell);
      }
      cell.indices.push(i);
      if (x < cell.minX) cell.minX = x;
      if (x > cell.maxX) cell.maxX = x;
      if (y < cell.minY) cell.minY = y;
      if (y > cell.maxY) cell.maxY = y;
      if (z < cell.minZ) cell.minZ = z;
      if (z > cell.maxZ) cell.maxZ = z;
      placedTreeTotal++;
    }

    parkTreeTrunks = new Float32Array(placedTreeTotal * 4);
    let trunkWriteOff = 0;

    const nearPack = createParkTreeNearGeometry();
    const farPack = createParkTreeFarGeometry();
    const nearTreeGeo = nearPack.geo;
    const farTreeGeo = farPack.geo;
    parkTrunkTris = nearPack.trunkTris;
    parkCanopyTris = nearPack.canopyTris;
    parkNearTris = Math.round(nearTreeGeo.getAttribute("position").count / 3);
    parkFarTris = Math.round(farTreeGeo.getAttribute("position").count / 3);

    const unifiedTreeMat = createUnifiedParkTreeMaterial();
    const treeTiles = buildCoalescedTreeTiles(rawCells, TREE_MAX_SPATIAL_TILES);
    const treeDummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let tIdx = 0; tIdx < treeTiles.length; tIdx++) {
      const tile = treeTiles[tIdx];
      const indices = tile.indices;
      const n = indices.length;
      if (n === 0) continue;

      const nearMesh = new THREE.InstancedMesh(nearTreeGeo, unifiedTreeMat, n);
      const farMesh = new THREE.InstancedMesh(farTreeGeo, unifiedTreeMat, n);
      nearMesh.name = `ParkTrees_Tile_${tIdx}_Near`;
      farMesh.name = `ParkTrees_Tile_${tIdx}_Far`;
      nearMesh.castShadow = false;
      nearMesh.receiveShadow = true;
      farMesh.castShadow = false;
      farMesh.receiveShadow = true;

      for (let k = 0; k < n; k++) {
        const i = indices[k];
        const x = data[i * 5];
        const y = data[i * 5 + 1];
        const zPos = data[i * 5 + 2];
        const sc = data[i * 5 + 3];
        const seed = data[i * 5 + 4];
        const s2 = hashSeed(i * 17 + 31);
        const s3 = hashSeed(i * 43 + 97);
        const s4 = hashSeed(i * 71 + 13);

        treeDummy.position.set(x, y, zPos);
        treeDummy.rotation.set(0, seed * Math.PI * 2, 0);
        const scXZ = sc * (0.92 + s4 * 0.22);
        const scY = sc * (0.88 + s2 * 0.28);
        treeDummy.scale.set(scXZ, scY, scXZ);
        treeDummy.updateMatrix();
        nearMesh.setMatrixAt(k, treeDummy.matrix);

        // Export flat [x, y, z, trunkRadius] for WorldPhysics solid trunk collision
        const trunkR = Math.max(0.30, Math.min(0.85, 0.45 * scXZ));
        parkTreeTrunks[trunkWriteOff] = x;
        parkTreeTrunks[trunkWriteOff + 1] = y;
        parkTreeTrunks[trunkWriteOff + 2] = zPos;
        parkTreeTrunks[trunkWriteOff + 3] = trunkR;
        trunkWriteOff += 4;

        // Authentic Central Park botanical species palette (Oak / Elm / London Plane / Honey Locust)
        let hue, sat, lit;
        if (s4 < 0.56) {
          hue = 0.270 + seed * 0.065;
          sat = 0.34 + s2 * 0.14;
          lit = 0.20 + s3 * 0.10;
        } else if (s4 < 0.90) {
          hue = 0.228 + seed * 0.045;
          sat = 0.36 + s2 * 0.12;
          lit = 0.24 + s3 * 0.09;
        } else {
          hue = 0.175 + seed * 0.045;
          sat = 0.42 + s2 * 0.12;
          lit = 0.26 + s3 * 0.09;
        }
        col.setHSL(hue, sat, lit);
        nearMesh.setColorAt(k, col);
      }

      nearMesh.instanceMatrix.needsUpdate = true;
      if (nearMesh.instanceColor) nearMesh.instanceColor.needsUpdate = true;
      // Zero duplicate GPU memory: FAR LOD shares exact instanceMatrix & instanceColor buffers with NEAR!
      farMesh.instanceMatrix = nearMesh.instanceMatrix;
      farMesh.instanceColor = nearMesh.instanceColor;

      nearMesh.computeBoundingBox();
      nearMesh.computeBoundingSphere();
      if (nearMesh.boundingSphere) nearMesh.boundingSphere.radius += 7.0;
      nearMesh.frustumCulled = true;

      farMesh.boundingBox = nearMesh.boundingBox ? nearMesh.boundingBox.clone() : null;
      farMesh.boundingSphere = nearMesh.boundingSphere ? nearMesh.boundingSphere.clone() : null;
      farMesh.frustumCulled = true;

      const bb = nearMesh.boundingBox;
      const minX = bb ? bb.min.x : tile.minX - 6.0;
      const maxX = bb ? bb.max.x : tile.maxX + 6.0;
      const minY = bb ? bb.min.y : tile.minY - 1.0;
      const maxY = bb ? bb.max.y : tile.maxY + 12.0;
      const minZ = bb ? bb.min.z : tile.minZ - 6.0;
      const maxZ = bb ? bb.max.z : tile.maxZ + 6.0;
      const bboxXZ = { minX, maxX, minZ, maxZ };
      nearMesh.userData.bboxXZ = bboxXZ;
      farMesh.userData.bboxXZ = bboxXZ;

      // Default to FAR LOD until first cameraPos arrives (never draw both NEAR & FAR simultaneously!)
      nearMesh.visible = false;
      farMesh.visible = true;

      root.add(nearMesh, farMesh);
      treeClusterMeshes.push(nearMesh, farMesh);
      treeTileEntries.push({
        nearMesh,
        farMesh,
        minX,
        maxX,
        minY,
        maxY,
        minZ,
        maxZ,
        count: n,
        lodState: 2, // 0=culled, 1=near, 2=far
      });
    }
  }

  // Zero-GC per-frame 2-tier tree LOD & street-level/tactical distance culling sync
  function updateTreeTileLODs(cameraPos, focusPos = null, maxTreeDist = Infinity) {
    const len = treeTileEntries.length;
    if (len === 0 || !cameraPos) return;
    const camX = cameraPos.x;
    const camY = cameraPos.y;
    const camZ = cameraPos.z;
    if (!Number.isFinite(camX) || !Number.isFinite(camY) || !Number.isFinite(camZ)) return;

    const useTacDist = Number.isFinite(maxTreeDist);
    const refX = useTacDist && focusPos && Number.isFinite(focusPos.x) ? focusPos.x : camX;
    const refZ = useTacDist && focusPos && Number.isFinite(focusPos.z) ? focusPos.z : camZ;

    const camAGL = Math.max(0.0, camY - safeSampleTerrain(camX, camZ));
    const hEff = camY < camAGL ? camY : camAGL;
    const cullByDist = useTacDist || hEff < 100.0;
    let maxDistSq = Infinity;
    if (useTacDist) {
      maxDistSq = maxTreeDist * maxTreeDist;
    } else if (cullByDist) {
      const zt = hEff <= 45.0 ? 0.0 : (hEff - 45.0) / 55.0;
      const maxDist = 1350.0 + zt * 4150.0;
      maxDistSq = maxDist * maxDist;
    }

    for (let i = 0; i < len; i++) {
      const t = treeTileEntries[i];
      const dx = refX < t.minX ? t.minX - refX : refX > t.maxX ? refX - t.maxX : 0.0;
      const dz = refZ < t.minZ ? t.minZ - refZ : refZ > t.maxZ ? refZ - t.maxZ : 0.0;
      const xzSq = dx * dx + dz * dz;

      if (cullByDist && xzSq > maxDistSq) {
        if (t.nearMesh.visible) t.nearMesh.visible = false;
        if (t.farMesh.visible) t.farMesh.visible = false;
        t.lodState = 0;
        continue;
      }

      const dy = camY < t.minY ? t.minY - camY : camY > t.maxY ? camY - t.maxY : 0.0;
      const d3Sq = xzSq + dy * dy;

      let wantState;
      if (t.lodState === 1) {
        wantState = d3Sq > TREE_LOD_NEAR_OUT_SQ ? 2 : 1;
      } else {
        wantState = d3Sq <= TREE_LOD_NEAR_IN_SQ ? 1 : 2;
      }

      const wantNear = wantState === 1;
      const wantFar = wantState === 2;
      if (t.nearMesh.visible !== wantNear) t.nearMesh.visible = wantNear;
      if (t.farMesh.visible !== wantFar) t.farMesh.visible = wantFar;
      t.lodState = wantState;
    }
  }

  // ---------- 2. Optional Crisis Fast-Path: Skip 1,200 AI Vehicles, Ferries & NYPD Pursuit ----------
  const skipTraffic = Boolean(options && options.skipTraffic === true);
  if (skipTraffic) {
    const emptyArr = [];
    const emptyObj = { hit: false };
    return {
      group: root,
      treeCount: count,
      vehicleCount: 0,
      skipTraffic: true,
      update(_dt, _nightFactor, _elapsed = undefined, cameraPos = null, focusPos = null, maxTreeDist = Infinity) {
        updateTreeTileLODs(cameraPos, focusPos, maxTreeDist);
      },
      setTrafficVisible() {},
      getRideTaxiPose: () => null,
      nextRideTaxi: () => null,
      getParkTreeTrunks: () => parkTreeTrunks,
      getNearbyVehicles: () => emptyArr,
      interactWithPlayerCar: () => emptyArr,
      setRoadHeightSampler(fn) {
        roadHeightSampler = typeof fn === "function" ? fn : null;
      },
      setBuildingCollider,
      registerPedestrianSystem,
      findNearestCarjackTarget: () => null,
      hijackTrafficVehicle: () => null,
      hitTestVehicleRay: () => emptyObj,
      damageTrafficVehicle: () => false,
      damagePursuitAt: () => false,
      applyBlastDamageToVehicles: () => 0,
      setWantedLevel() {},
      getPursuitBlips: () => emptyArr,
      getPursuitTelemetry: () => ({ wantedStars: 0, activeCount: 0, evading: false, units: emptyArr }),
      setOnCruiserWreckEvent() {},
      getAirborneWreckPositions: () => emptyArr,
      setWarmup() {},
      _getSimDebug() {
        return {
          graph: null,
          vehicles: emptyArr,
          drawCalls: 0,
          pursuitDrawCalls: 0,
          pursuitUnits: emptyArr,
          wantedStars: 0,
          activePursuitCount: 0,
          treeClusterMeshes,
          treeTileEntries,
          parkTrunkTris,
          parkCanopyTris,
          parkNearTris,
          parkFarTris,
          rideTaxiId: -1,
          obbsOverlap2D,
          obbOverlapMTV2D,
        };
      },
    };
  }

  // ---------- 2. Load & Compile Real Manhattan LION One-Way Traffic Graph ----------
  let rawGraph = null;
  try {
    if (trafficGraphUrl && typeof trafficGraphUrl === "object") {
      rawGraph = trafficGraphUrl;
    } else if (trafficGraphUrl) {
      const res = await fetch(trafficGraphUrl);
      if (res.ok) {
        rawGraph = await res.json();
      }
    }
  } catch {
    rawGraph = null;
  }

  const graph = compileRoadGraph(rawGraph) || compileRoadGraph(buildFallbackCorridorGraph());
  const rng = createPrng(20260421);

  const trafficGroup = new THREE.Group();
  trafficGroup.name = "LivingTraffic";
  root.add(trafficGroup);

  // ---------- 3. Build Diverse Multi-Part Instanced Fleet: 1,200 NYC Vehicles (14 road DCs + 2 ferry DCs) ----------
  const TAXI_COUNT = 440;
  const NYPD_COUNT = 72;
  const CIV_SEDAN_COUNT = 268;
  const SEDAN_TOTAL = TAXI_COUNT + NYPD_COUNT + CIV_SEDAN_COUNT; // 780
  const SUV_COUNT = 228;
  const BUS_COUNT = 108;
  const TRUCK_COUNT = 84;
  const VEHICLE_TOTAL = SEDAN_TOTAL + SUV_COUNT + BUS_COUNT + TRUCK_COUNT; // 1200

  const sedanProtos = createSedanPrototypes();
  const nypdProtos = createNypdPrototypes();
  const suvProtos = createSuvPrototypes();
  const busProtos = createMtaBusPrototypes();
  const truckGeo = createDeliveryTruckGeometry();
  const sharedLights = createSharedVehicleLightsPrototypes();

  const carPaintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.34,
    envMapIntensity: 1.28,
  });
  const carGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.06,
    metalness: 0.62,
    envMapIntensity: 1.65,
  });
  const carTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.12,
  });
  const nypdLiveryMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.30,
    metalness: 0.26,
    envMapIntensity: 1.15,
  });
  const nypdLightbarMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const busBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.30,
    metalness: 0.26,
    envMapIntensity: 1.2,
  });
  const busWindowMat = new THREE.MeshStandardMaterial({
    color: 0x1b2938,
    emissive: new THREE.Color(0xffd88a),
    emissiveIntensity: 0.03,
    roughness: 0.09,
    metalness: 0.54,
    envMapIntensity: 1.5,
  });
  const truckBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.20,
    envMapIntensity: 1.12,
  });
  const amberSignMat = new THREE.MeshStandardMaterial({
    color: 0xffdf78,
    emissive: new THREE.Color(0xffb824),
    emissiveIntensity: 0.38,
    roughness: 0.24,
    metalness: 0.05,
  });
  const headlightsMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const brakelightsMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  function makeInstanced(geo, mat, n, name, castShadow, receiveShadow) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.name = name;
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.frustumCulled = false;
    return m;
  }

  const sedanBodyMesh = makeInstanced(sedanProtos.bodyGeo, carPaintMat, SEDAN_TOTAL, "Traffic_Sedans_Body", true, true);
  const sedanGlassMesh = makeInstanced(sedanProtos.glassGeo, carGlassMat, SEDAN_TOTAL, "Traffic_Sedans_Glass", true, true);
  const sedanTrimMesh = makeInstanced(sedanProtos.trimGeo, carTrimMat, SEDAN_TOTAL, "Traffic_Sedans_Trim", false, true);

  const suvBodyMesh = makeInstanced(suvProtos.bodyGeo, carPaintMat, SUV_COUNT, "Traffic_SUVs_Body", true, true);
  const suvGlassMesh = makeInstanced(suvProtos.glassGeo, carGlassMat, SUV_COUNT, "Traffic_SUVs_Glass", true, true);
  const suvTrimMesh = makeInstanced(suvProtos.trimGeo, carTrimMat, SUV_COUNT, "Traffic_SUVs_Trim", false, true);

  const nypdLiveryMesh = makeInstanced(nypdProtos.liveryGeo, nypdLiveryMat, NYPD_COUNT, "Traffic_NYPD_Livery", false, true);
  const nypdLightbarMesh = makeInstanced(nypdProtos.lightbarGeo, nypdLightbarMat, NYPD_COUNT, "Traffic_NYPD_Lightbars", false, false);

  const busBodyMesh = makeInstanced(busProtos.bodyGeo, busBodyMat, BUS_COUNT, "Traffic_MTABuses_Body", true, true);
  const busWinMesh = makeInstanced(busProtos.windowGeo, busWindowMat, BUS_COUNT, "Traffic_MTABuses_Windows", false, true);

  const truckBodyMesh = makeInstanced(truckGeo, truckBodyMat, TRUCK_COUNT, "Traffic_DeliveryTrucks_Body", true, true);

  const amberSignCount = TAXI_COUNT + BUS_COUNT;
  const amberSignMesh = makeInstanced(sharedLights.amberSignGeo, amberSignMat, amberSignCount, "Traffic_AmberRoofSigns", false, false);
  const headlightsMesh = makeInstanced(sharedLights.headlightsGeo, headlightsMat, VEHICLE_TOTAL, "Traffic_All_Headlights", false, false);
  const brakelightsMesh = makeInstanced(sharedLights.brakelightsGeo, brakelightsMat, VEHICLE_TOTAL, "Traffic_All_BrakeLights", false, false);

  const shadowCastingVehMeshes = [
    sedanBodyMesh,
    sedanGlassMesh,
    suvBodyMesh,
    suvGlassMesh,
    busBodyMesh,
    truckBodyMesh,
  ];

  trafficGroup.add(
    sedanBodyMesh,
    sedanGlassMesh,
    sedanTrimMesh,
    suvBodyMesh,
    suvGlassMesh,
    suvTrimMesh,
    nypdLiveryMesh,
    nypdLightbarMesh,
    busBodyMesh,
    busWinMesh,
    truckBodyMesh,
    amberSignMesh,
    headlightsMesh,
    brakelightsMesh
  );

  const HEADLIGHT_LOCAL = [
    [0.78, 2.29, 1.50, 0.18, 1.0],
    [0.96, 2.58, 1.66, 0.22, 1.0],
    [0.96, 5.93, 2.02, 0.22, 1.0],
    [0.92, 3.57, 1.74, 0.20, 1.0],
  ];
  const BRAKELIGHT_LOCAL = [
    [0.82, -2.29, 1.52, 0.18, 1.0],
    [1.06, -2.58, 1.68, 0.34, 1.0],
    [1.24, -5.93, 2.08, 0.44, 1.0],
    [0.95, -3.59, 1.84, 0.22, 1.0],
  ];
  const TAXI_MEDALLION_LOCAL = [1.67, 0.08, 0.62, 0.22, 0.26];
  const BUS_ROUTESIGN_LOCAL = [2.86, 5.90, 1.84, 0.26, 0.10];

  const cCol = new THREE.Color();
  const civilianSedanPalette = [
    0x1b2028, 0x232934, 0x9ba6b4, 0xe6ebf0, 0x253b56, 0x68212c, 0x4a5462,
  ];
  const suvPalette = [
    0x14181e, 0x181d24, 0x1b212a, 0x252c36, 0x213247, 0xdce2ea, 0x8b95a3,
  ];

  for (let i = 0; i < SEDAN_TOTAL; i++) {
    if (i < TAXI_COUNT) {
      cCol.setHex(i % 3 === 0 ? 0xf8c318 : i % 3 === 1 ? 0xf4b614 : 0xf6bc16);
    } else if (i < TAXI_COUNT + NYPD_COUNT) {
      cCol.setHex(0xf4f7fb);
    } else {
      cCol.setHex(civilianSedanPalette[(i - TAXI_COUNT - NYPD_COUNT) % civilianSedanPalette.length]);
    }
    sedanBodyMesh.setColorAt(i, cCol);
  }
  if (sedanBodyMesh.instanceColor) sedanBodyMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < SUV_COUNT; i++) {
    suvBodyMesh.setColorAt(i, cCol.setHex(suvPalette[i % suvPalette.length]));
  }
  if (suvBodyMesh.instanceColor) suvBodyMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < VEHICLE_TOTAL; i++) {
    brakelightsMesh.setColorAt(i, cCol.setRGB(0.45, 0.05, 0.04));
  }
  if (brakelightsMesh.instanceColor) brakelightsMesh.instanceColor.needsUpdate = true;
  for (let i = 0; i < NYPD_COUNT; i++) {
    nypdLightbarMesh.setColorAt(i, cCol.setRGB(1.4, 0.4, 1.4));
  }
  if (nypdLightbarMesh.instanceColor) nypdLightbarMesh.instanceColor.needsUpdate = true;

  // ---------- 4. Spawn 1,200 Vehicles across Multi-Lane One-Way & Two-Way Manhattan Network ----------
  const vehicles = [];
  const laneVehicles = Array.from({ length: graph.totalLanes }, () => []);
  const laneIncomingTurn = Array.from({ length: graph.totalLanes }, () => []);
  const nodeTurningVehicles = Array.from({ length: graph.nodes.length }, () => []);
  const nodeClaimedThisTick = Array.from({ length: graph.nodes.length }, () => []);
  const occupiedLaneKeys = [];
  const occupiedIncomingKeys = [];
  const occupiedNodeTurnIds = [];
  const occupiedNodeClaimIds = [];

  function isMidtownSuperCore(x, z) {
    return z >= -1400 && z <= 1050 && x >= -950 && x <= 1050;
  }
  function isMidtownWide(x, z) {
    return z >= -1850 && z <= 1450 && x >= -1550 && x <= 1650;
  }
  function isFidiCore(x, z) {
    return z >= 3350 && z <= 4900 && x >= -2950 && x <= -1000;
  }

  function computeSpawnWeight(edge, kind) {
    if (!edge.alive) return 0;
    const spec = CLASS_SPECS[kind];
    const usableLen = edge.stopDist - edge.enterTrim - spec.halfLen * 2.4;
    if (usableLen < 3.0) return 0;
    if (kind === VEH_KIND_BUS && (edge.halfW < 4.8 || edge.len < 22.0)) return 0;
    if (kind === VEH_KIND_TRUCK && (edge.halfW < 3.8 || edge.len < 15.0)) return 0;

    let w = edge.len * (edge.isMajor ? 7.5 : 1.0) * (edge.numLanes >= 2 ? 1.75 : 1.0);
    if (edge.hasSignalAtTo) w *= 1.65;
    if (kind === VEH_KIND_BUS) w *= edge.isMajor ? 9.0 : 0.12;
    if (kind === VEH_KIND_TRUCK) w *= edge.isMajor ? 3.5 : 0.65;

    const z = edge.midZ;
    const x = edge.midX;
    if (isMidtownSuperCore(x, z)) w *= 42.0;
    else if (isMidtownWide(x, z)) w *= 15.0;
    else if (isFidiCore(x, z)) w *= 24.0;
    else if (z > 1450 && z < 3350) w *= 3.4;
    else if (z >= -3200 && z < -1850) w *= 1.4;
    else w *= 0.10;
    return w;
  }

  function buildSpawnPool(kind) {
    const pool = [];
    let total = 0;
    for (let i = 0; i < graph.aliveEdges.length; i++) {
      const e = graph.edges[graph.aliveEdges[i]];
      const w = computeSpawnWeight(e, kind);
      if (w > 0) {
        total += w;
        pool.push({ edgeId: e.id, cumW: total });
      }
    }
    if (pool.length === 0) {
      for (let i = 0; i < graph.aliveEdges.length; i++) {
        const e = graph.edges[graph.aliveEdges[i]];
        if (e.len > CLASS_SPECS[kind].halfLen * 2.2) {
          total += e.len;
          pool.push({ edgeId: e.id, cumW: total });
        }
      }
    }
    return { pool, total };
  }

  const spawnPools = [
    buildSpawnPool(VEH_KIND_SEDAN),
    buildSpawnPool(VEH_KIND_SUV),
    buildSpawnPool(VEH_KIND_BUS),
    buildSpawnPool(VEH_KIND_TRUCK),
  ];

  function pickWeightedEdge(kind) {
    const { pool, total } = spawnPools[kind];
    if (pool.length === 0) return graph.aliveEdges[0];
    const r = rng() * total;
    let lo = 0;
    let hi = pool.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pool[mid].cumW < r) lo = mid + 1;
      else hi = mid;
    }
    return pool[lo].edgeId;
  }

  // Pre-allocated scratch buffers for zero-GC pickNextEdgeAndLane()
  const _nonUIds = new Int32Array(32);
  const _nonUDots = new Float32Array(32);
  const _uTurnIds = new Int32Array(32);
  const _uTurnDots = new Float32Array(32);
  const _choiceIds = new Int32Array(32);
  const _choiceDots = new Float32Array(32);
  const _straightIds = new Int32Array(32);
  const _straightDots = new Float32Array(32);
  const _turnIds = new Int32Array(32);
  const _turnDots = new Float32Array(32);
  const _pickWeights = new Float64Array(32);
  const _nextPickOut = { edgeId: 0, laneIdx: 0 };

  function pickNextEdgeAndLane(currEdgeId, currLaneIdx, kind, prevRng) {
    const curr = graph.edges[currEdgeId];
    const outs = graph.outEdges[curr.toNode];
    if (!outs || outs.length === 0) {
      _nextPickOut.edgeId = currEdgeId;
      _nextPickOut.laneIdx = currLaneIdx < curr.numLanes ? currLaneIdx : 0;
      return _nextPickOut;
    }

    let nextEdgeId;
    if (outs.length === 1) {
      nextEdgeId = outs[0];
    } else {
      let nonUCount = 0;
      let uTurnCount = 0;
      const outLen = outs.length < 32 ? outs.length : 32;
      for (let i = 0; i < outLen; i++) {
        const candId = outs[i];
        const cand = graph.edges[candId];
        const dot = curr.endDirX * cand.startDirX + curr.endDirZ * cand.startDirZ;
        const isBack = cand.toNode === curr.fromNode || dot < -0.78;
        if (isBack) {
          _uTurnIds[uTurnCount] = candId;
          _uTurnDots[uTurnCount++] = dot;
        } else {
          _nonUIds[nonUCount] = candId;
          _nonUDots[nonUCount++] = dot;
        }
      }

      let cCount = 0;
      if (nonUCount > 0) {
        if (kind === VEH_KIND_BUS) {
          for (let i = 0; i < nonUCount; i++) {
            const e = graph.edges[_nonUIds[i]];
            if (e.isMajor && e.halfW >= 4.8 && e.len >= 20.0) {
              _choiceIds[cCount] = _nonUIds[i];
              _choiceDots[cCount++] = _nonUDots[i];
            }
          }
          if (cCount === 0) {
            for (let i = 0; i < nonUCount; i++) {
              const e = graph.edges[_nonUIds[i]];
              if (e.halfW >= 4.6 && e.len >= 16.0) {
                _choiceIds[cCount] = _nonUIds[i];
                _choiceDots[cCount++] = _nonUDots[i];
              }
            }
          }
        } else if (kind === VEH_KIND_TRUCK) {
          for (let i = 0; i < nonUCount; i++) {
            const e = graph.edges[_nonUIds[i]];
            if (e.halfW >= 3.8 && e.len >= 14.0) {
              _choiceIds[cCount] = _nonUIds[i];
              _choiceDots[cCount++] = _nonUDots[i];
            }
          }
        }
        if (cCount === 0) {
          for (let i = 0; i < nonUCount; i++) {
            _choiceIds[i] = _nonUIds[i];
            _choiceDots[i] = _nonUDots[i];
          }
          cCount = nonUCount;
        }
      } else {
        for (let i = 0; i < uTurnCount; i++) {
          _choiceIds[i] = _uTurnIds[i];
          _choiceDots[i] = _uTurnDots[i];
        }
        cCount = uTurnCount;
      }

      if (cCount === 1) {
        nextEdgeId = _choiceIds[0];
      } else {
        let sCount = 0;
        let tCount = 0;
        for (let i = 0; i < cCount; i++) {
          if (_choiceDots[i] > 0.72) {
            _straightIds[sCount] = _choiceIds[i];
            _straightDots[sCount++] = _choiceDots[i];
          } else {
            _turnIds[tCount] = _choiceIds[i];
            _turnDots[tCount++] = _choiceDots[i];
          }
        }

        let bIds = _choiceIds;
        let bDots = _choiceDots;
        let bCount = cCount;
        if (sCount > 0 && tCount > 0) {
          const currInMid = isMidtownWide(curr.midX, curr.midZ);
          let straightStays = false;
          for (let i = 0; i < sCount; i++) {
            const se = graph.edges[_straightIds[i]];
            if (isMidtownWide(se.midX, se.midZ)) { straightStays = true; break; }
          }
          let turnStays = false;
          for (let i = 0; i < tCount; i++) {
            const te = graph.edges[_turnIds[i]];
            if (isMidtownWide(te.midX, te.midZ)) { turnStays = true; break; }
          }
          const straightProb = currInMid && !straightStays && turnStays ? 0.32 : 0.68;
          if (prevRng() < straightProb) {
            bIds = _straightIds;
            bDots = _straightDots;
            bCount = sCount;
          } else {
            bIds = _turnIds;
            bDots = _turnDots;
            bCount = tCount;
          }
        }

        let sumW = 0;
        const curDistMid = Math.abs(curr.midZ + 150);
        for (let i = 0; i < bCount; i++) {
          const ce = graph.edges[bIds[i]];
          const dot = bDots[i];
          let w = 1.0 + (dot > 0 ? dot * 0.5 : 0);
          if (ce.isMajor) w *= 3.2;
          if (ce.numLanes >= 2) w *= 1.45;
          if (ce.hasSignalAtTo) w *= 1.25;
          if (isMidtownSuperCore(ce.midX, ce.midZ)) w *= 5.2;
          else if (isMidtownWide(ce.midX, ce.midZ)) w *= 2.8;
          else if (isFidiCore(ce.midX, ce.midZ)) w *= 4.2;
          else if (Math.abs(ce.midZ + 150) < curDistMid) w *= 2.2;
          _pickWeights[i] = w;
          sumW += w;
        }
        let pick = prevRng() * sumW;
        nextEdgeId = bIds[bCount - 1];
        for (let i = 0; i < bCount; i++) {
          pick -= _pickWeights[i];
          if (pick <= 0) {
            nextEdgeId = bIds[i];
            break;
          }
        }
      }
    }

    const nextEdge = graph.edges[nextEdgeId];
    let nextLaneIdx = 0;
    if (nextEdge.numLanes >= 2) {
      const dot = curr.endDirX * nextEdge.startDirX + curr.endDirZ * nextEdge.startDirZ;
      if (dot > 0.72 && curr.numLanes >= 2) {
        nextLaneIdx = currLaneIdx < nextEdge.numLanes ? currLaneIdx : 0;
      } else if (kind === VEH_KIND_BUS) {
        nextLaneIdx = prevRng() < 0.85 ? 0 : 1;
      } else {
        const cross = curr.endDirX * nextEdge.startDirZ - curr.endDirZ * nextEdge.startDirX;
        if (cross > 0.35) nextLaneIdx = prevRng() < 0.78 ? 0 : 1;
        else if (cross < -0.35) nextLaneIdx = prevRng() < 0.78 ? 1 : 0;
        else nextLaneIdx = prevRng() < 0.5 ? 0 : 1;
      }
    }

    _nextPickOut.edgeId = nextEdgeId;
    _nextPickOut.laneIdx = nextLaneIdx;
    return _nextPickOut;
  }

  // Spawn helper guaranteeing exact 0 initial SAT OBB overlaps + generous 2D/1D clearance
  const SPAWN_CELL = 16.0;
  const spawnGrid = new Map();
  function spawnCellKey(cx, cz) {
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  }
  function hasSpawnConflict(px, pz, dx, dz, halfLen, halfWidth, pad) {
    const cx = Math.floor(px / SPAWN_CELL);
    const cz = Math.floor(pz / SPAWN_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const arr = spawnGrid.get(spawnCellKey(cx + ox, cz + oz));
        if (!arr) continue;
        for (let j = 0; j < arr.length; j++) {
          const sp = arr[j];
          if (obbsOverlap2D(px, pz, dx, dz, halfLen, halfWidth, sp.x, sp.z, sp.dx, sp.dz, sp.halfLen, sp.halfWidth, pad)) {
            return true;
          }
        }
      }
    }
    return false;
  }
  function registerSpawnPos(px, pz, dx, dz, halfLen, halfWidth) {
    const k = spawnCellKey(Math.floor(px / SPAWN_CELL), Math.floor(pz / SPAWN_CELL));
    let arr = spawnGrid.get(k);
    if (!arr) {
      arr = [];
      spawnGrid.set(k, arr);
    }
    arr.push({ x: px, z: pz, dx, dz, halfLen, halfWidth });
  }

  const spawnTmp = { x: 0, y: NaN, z: 0, dx: 0, dz: 1 };
  let spawnedCount = 0;

  function findCleanSpawn(kind) {
    const spec = CLASS_SPECS[kind];

    for (let attempt = 0; attempt < 180; attempt++) {
      const edgeId = pickWeightedEdge(kind);
      const edge = graph.edges[edgeId];
      const laneIdx =
        edge.numLanes >= 2
          ? kind === VEH_KIND_BUS
            ? rng() < 0.82 ? 0 : 1
            : rng() < 0.5 ? 0 : 1
          : 0;
      const lane = edge.lanes[laneIdx];
      const sMin = Math.min(lane.len * 0.38, lane.enterTrim + spec.halfLen + 1.5);
      const sMax = Math.max(sMin + 0.5, lane.stopDist - spec.halfLen - 1.5);
      if (sMax <= sMin + 0.5) continue;

      const s = sMin + rng() * (sMax - sMin);

      // Strict 1D clearance on same (edge, laneIdx)
      let conflict = false;
      const list = laneVehicles[lane.laneKey];
      for (let j = 0; j < list.length; j++) {
        const other = list[j];
        if (Math.abs(s - other.s) < spec.halfLen + other.halfLen + 4.8) {
          conflict = true;
          break;
        }
      }
      if (conflict) continue;

      sampleLane(lane, s, spawnTmp);
      if (hasSpawnConflict(spawnTmp.x, spawnTmp.z, spawnTmp.dx, spawnTmp.dz, spec.halfLen, spec.halfWidth, 1.4)) {
        continue;
      }

      return { edgeId, laneIdx, laneKey: lane.laneKey, s, x: spawnTmp.x, y: spawnTmp.y, z: spawnTmp.z, dx: spawnTmp.dx, dz: spawnTmp.dz };
    }

    // Fallback scan across all alive edges and lanes
    for (let i = 0; i < graph.aliveEdges.length; i++) {
      const edgeId = graph.aliveEdges[(i * 19 + spawnedCount * 7) % graph.aliveEdges.length];
      const edge = graph.edges[edgeId];
      if (edge.len < spec.halfLen * 2.4 + 4.5) continue;
      if (kind === VEH_KIND_BUS && edge.halfW < 4.6) continue;
      for (let li = 0; li < edge.numLanes; li++) {
        const lane = edge.lanes[li];
        const s = Math.min(lane.stopDist - spec.halfLen - 0.8, lane.len * 0.5);
        if (s < spec.halfLen + 1.2) continue;
        const list = laneVehicles[lane.laneKey];
        let ok = true;
        for (let j = 0; j < list.length; j++) {
          if (Math.abs(s - list[j].s) < spec.halfLen + list[j].halfLen + 3.8) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        sampleLane(lane, s, spawnTmp);
        if (!hasSpawnConflict(spawnTmp.x, spawnTmp.z, spawnTmp.dx, spawnTmp.dz, spec.halfLen, spec.halfWidth, 1.0)) {
          return { edgeId, laneIdx: li, laneKey: lane.laneKey, s, x: spawnTmp.x, y: spawnTmp.y, z: spawnTmp.z, dx: spawnTmp.dx, dz: spawnTmp.dz };
        }
      }
    }
    return null;
  }

  let nextAmberSlot = 0;
  function spawnVehicle(kind, subType, classSlot, nypdSlot = -1, amberSlot = -1) {
    const sp = findCleanSpawn(kind);
    if (!sp) return null;
    const spec = CLASS_SPECS[kind];
    const edge = graph.edges[sp.edgeId];
    const nxt = pickNextEdgeAndLane(sp.edgeId, sp.laneIdx, kind, rng);
    const speedFactor = rng();
    const desiredAve = spec.aveMin + speedFactor * (spec.aveMax - spec.aveMin);
    const desiredCross = spec.crossMin + speedFactor * (spec.crossMax - spec.crossMin);
    const baseSpeed = edge.axis === 0 || edge.isMajor ? desiredAve : desiredCross;
    const y0 = sampleVehicleRoadY(sp.x, sp.z, sp.y, sp.y);

    const v = {
      id: vehicles.length,
      kind,
      subType,
      classSlot,
      nypdSlot,
      amberSlot,
      halfLen: spec.halfLen,
      halfWidth: spec.halfWidth,
      mass: spec.mass,
      hp: 100.0,
      maxHp: 100.0,
      aMax: spec.aMax,
      bComf: spec.bComf,
      invTwoSqrtAB: 1.0 / (2.0 * Math.sqrt(spec.aMax * spec.bComf)),
      timeHeadway: spec.timeHeadway,
      desiredAve,
      desiredCross,
      cornerMax: spec.cornerMax,
      edgeId: sp.edgeId,
      laneIdx: sp.laneIdx,
      laneKey: sp.laneKey,
      nextEdgeId: nxt.edgeId,
      nextLaneIdx: nxt.laneIdx,
      s: sp.s,
      inTurn: false,
      turnS: 0,
      turnFromEdgeId: -1,
      turnFromLaneIdx: 0,
      turnToEdgeId: -1,
      turnToLaneIdx: 0,
      turnToLaneKey: -1,
      turnNodeId: -1,
      turn: {
        q0x: 0, q0z: 0, q1x: 0, q1z: 0, q2x: 0, q2z: 0,
        y0: NaN, y2: NaN,
        arcLen: 1, isSharp: false, fallbackDx: 0, fallbackDz: 1,
      },
      speed: baseSpeed * (0.45 + rng() * 0.45),
      accel: 0,
      isBraking: false,
      brakeGlow: 0,
      stoppedForRed: false,
      stoppedForPlayer: false,
      stuckTimer: 0,
      knockTimer: 0,
      knockVx: 0,
      knockVz: 0,
      knockYaw: Math.atan2(sp.dx, sp.dz),
      knockYawVel: 0,
      recoverTimer: 0,
      recStartX: sp.x,
      recStartZ: sp.z,
      recStartDirX: sp.dx,
      recStartDirZ: sp.dz,
      knockElevated: false,
      x: sp.x,
      y: y0,
      z: sp.z,
      dirX: sp.dx,
      dirZ: sp.dz,
      yaw: Math.atan2(sp.dx, sp.dz),
      pitch: 0,
    };

    vehicles.push(v);
    if (laneVehicles[sp.laneKey].length === 0) occupiedLaneKeys.push(sp.laneKey);
    laneVehicles[sp.laneKey].push(v);
    registerSpawnPos(sp.x, sp.z, sp.dx, sp.dz, spec.halfLen, spec.halfWidth);
    spawnedCount++;
    return v;
  }

  for (let i = 0; i < TAXI_COUNT; i++) {
    spawnVehicle(VEH_KIND_SEDAN, "taxi", i, -1, nextAmberSlot++);
  }
  for (let i = 0; i < NYPD_COUNT; i++) {
    spawnVehicle(VEH_KIND_SEDAN, "nypd", TAXI_COUNT + i, i, -1);
  }
  for (let i = 0; i < CIV_SEDAN_COUNT; i++) {
    spawnVehicle(VEH_KIND_SEDAN, "sedan", TAXI_COUNT + NYPD_COUNT + i, -1, -1);
  }
  for (let i = 0; i < SUV_COUNT; i++) {
    spawnVehicle(VEH_KIND_SUV, "suv", i, -1, -1);
  }
  for (let i = 0; i < BUS_COUNT; i++) {
    spawnVehicle(VEH_KIND_BUS, "bus", i, -1, nextAmberSlot++);
  }
  for (let i = 0; i < TRUCK_COUNT; i++) {
    spawnVehicle(VEH_KIND_TRUCK, "truck", i, -1, -1);
  }

  // Hide any unused instance slots cleanly below sea level
  const hiddenMat = new THREE.Matrix4().makeTranslation(0, -500, 0).scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
  const usedSedan = new Uint8Array(SEDAN_TOTAL);
  const usedSuv = new Uint8Array(SUV_COUNT);
  const usedNypd = new Uint8Array(NYPD_COUNT);
  const usedBus = new Uint8Array(BUS_COUNT);
  const usedTruck = new Uint8Array(TRUCK_COUNT);
  const usedAmber = new Uint8Array(amberSignCount);
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (v.kind === VEH_KIND_SEDAN) usedSedan[v.classSlot] = 1;
    else if (v.kind === VEH_KIND_SUV) usedSuv[v.classSlot] = 1;
    else if (v.kind === VEH_KIND_BUS) usedBus[v.classSlot] = 1;
    else if (v.kind === VEH_KIND_TRUCK) usedTruck[v.classSlot] = 1;
    if (v.nypdSlot >= 0) usedNypd[v.nypdSlot] = 1;
    if (v.amberSlot >= 0) usedAmber[v.amberSlot] = 1;
  }
  for (let i = 0; i < SEDAN_TOTAL; i++) {
    if (!usedSedan[i]) {
      sedanBodyMesh.setMatrixAt(i, hiddenMat);
      sedanGlassMesh.setMatrixAt(i, hiddenMat);
      sedanTrimMesh.setMatrixAt(i, hiddenMat);
    }
  }
  for (let i = 0; i < SUV_COUNT; i++) {
    if (!usedSuv[i]) {
      suvBodyMesh.setMatrixAt(i, hiddenMat);
      suvGlassMesh.setMatrixAt(i, hiddenMat);
      suvTrimMesh.setMatrixAt(i, hiddenMat);
    }
  }
  for (let i = 0; i < NYPD_COUNT; i++) {
    if (!usedNypd[i]) {
      nypdLiveryMesh.setMatrixAt(i, hiddenMat);
      nypdLightbarMesh.setMatrixAt(i, hiddenMat);
    }
  }
  for (let i = 0; i < BUS_COUNT; i++) {
    if (!usedBus[i]) {
      busBodyMesh.setMatrixAt(i, hiddenMat);
      busWinMesh.setMatrixAt(i, hiddenMat);
    }
  }
  for (let i = 0; i < TRUCK_COUNT; i++) {
    if (!usedTruck[i]) truckBodyMesh.setMatrixAt(i, hiddenMat);
  }
  for (let i = 0; i < amberSignCount; i++) {
    if (!usedAmber[i]) amberSignMesh.setMatrixAt(i, hiddenMat);
  }
  for (let i = vehicles.length; i < VEHICLE_TOTAL; i++) {
    headlightsMesh.setMatrixAt(i, hiddenMat);
    brakelightsMesh.setMatrixAt(i, hiddenMat);
  }

  // ---------- 5. Double-Deck Staten Island Orange Ferries & River Ferries (2 DCs) ----------
  const ferryRoutes = [
    [latLonToLocal(40.7008, -74.0132), latLonToLocal(40.6680, -74.0450)],
    [latLonToLocal(40.7032, -74.0170), latLonToLocal(40.6885, -74.0415)],
    [latLonToLocal(40.7500, -74.0140), latLonToLocal(40.7020, -74.0240)],
    [latLonToLocal(40.7440, -73.9675), latLonToLocal(40.7035, -73.9965)],
  ];

  const ferryProtos = createStatenIslandFerryPrototypes();
  const ferryHullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.24,
    envMapIntensity: 1.25,
  });
  const ferryWindowMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c3b,
    emissive: new THREE.Color(0xffd27c),
    emissiveIntensity: 0.04,
    roughness: 0.10,
    metalness: 0.54,
    envMapIntensity: 1.55,
  });

  const ferryHullMesh = makeInstanced(ferryProtos.hullGeo, ferryHullMat, ferryRoutes.length, "Traffic_StatenIslandFerries_Hull", true, true);
  const ferryWinMesh = makeInstanced(ferryProtos.windowGeo, ferryWindowMat, ferryRoutes.length, "Traffic_StatenIslandFerries_Windows", false, false);
  trafficGroup.add(ferryHullMesh, ferryWinMesh);

  const ferryState = ferryRoutes.map((route, i) => ({
    route,
    phase: i * 0.27,
    speed: 0.011 + i * 0.002,
  }));

  // ---------- 5b. Dedicated Dynamic NYPD Pursuit Cruisers (MAX 2 Units, Calm Escapable, 0 Idle DCs when stars === 0!) ----------
  const MAX_PURSUIT_UNITS = 2;
  const PURSUIT_ID_BASE = -100; // Pursuit cruiser IDs: -100..-101 (never collides with -1 no-hit sentinel!)
  const pursuitGroup = new THREE.Group();
  pursuitGroup.name = "NYPD_PursuitCruisers";
  pursuitGroup.visible = false;
  root.add(pursuitGroup);

  const pursuitProtos = createPursuitCruiserPrototypes();
  const pursuitBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.26,
    metalness: 0.34,
    envMapIntensity: 1.32,
  });
  const pursuitUniforms = {
    uPursuitTime: { value: 0.0 },
  };
  const pursuitLightbarMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  pursuitLightbarMat.customProgramCacheKey = () => "nyc-nypd-pursuit-strobe-v1";
  pursuitLightbarMat.onBeforeCompile = (shader) => {
    shader.uniforms.uPursuitTime = pursuitUniforms.uPursuitTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vStrobeSide;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vStrobeSide = position.x;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uPursuitTime;
        varying float vStrobeSide;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float strobeA = step( 0.0, sin( uPursuitTime * 22.0 ) );
        float doubleFlash = 0.65 + 0.35 * step( 0.0, sin( uPursuitTime * 66.0 ) );
        if ( vStrobeSide < -0.10 ) {
          diffuseColor.rgb *= mix( 0.35, 3.2 * doubleFlash, strobeA );
        } else if ( vStrobeSide > 0.10 ) {
          diffuseColor.rgb *= mix( 0.35, 3.2 * doubleFlash, 1.0 - strobeA );
        } else {
          diffuseColor.rgb *= 1.45 + 0.55 * sin( uPursuitTime * 16.0 );
        }`
      );
  };

  const pursuitBodyMesh = makeInstanced(pursuitProtos.bodyGeo, pursuitBodyMat, MAX_PURSUIT_UNITS, "NYPD_Pursuit_Body", true, true);
  const pursuitLightbarMesh = makeInstanced(pursuitProtos.lightbarGeo, pursuitLightbarMat, MAX_PURSUIT_UNITS, "NYPD_Pursuit_Lightbars", false, false);
  pursuitBodyMesh.visible = false;
  pursuitLightbarMesh.visible = false;
  pursuitBodyMesh.count = 0;
  pursuitLightbarMesh.count = 0;
  pursuitGroup.add(pursuitBodyMesh, pursuitLightbarMesh);

  let wantedStars = 0;
  let activePursuitCount = 0;
  let nearestSirenDist = Infinity;
  let pursuitWarmupActive = false;
  const pursuitTarget = {
    hasTarget: false,
    x: 0,
    y: 2.5,
    z: 0,
    vx: 0,
    vz: 0,
    isOnFoot: false,
  };
  const _pursuitWallScratch = {
    hit: false,
    collided: false,
    x: 0,
    z: 0,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
  };
  const _pursuitWallResult = { x: 0, z: 0, nx: 0, nz: 0 };
  const _wallTanScratch = { x: 0, z: 0 };
  const PURSUIT_WALL_RADIUS = 1.55;
  const PURSUIT_ONFOOT_STANDOFF = 4.05;

  function queryPursuitWall(x, z, radius, y) {
    if (!buildingCollider) return null;
    _pursuitWallScratch.hit = false;
    _pursuitWallScratch.collided = false;
    _pursuitWallScratch.x = x;
    _pursuitWallScratch.z = z;
    _pursuitWallScratch.pushX = 0;
    _pursuitWallScratch.pushZ = 0;
    _pursuitWallScratch.nx = 0;
    _pursuitWallScratch.nz = 0;

    const res = buildingCollider(x, z, radius, y, _pursuitWallScratch);
    if (!res || (!res.collided && !res.hit)) return null;

    let rx = x;
    let rz = z;
    if (Number.isFinite(res.x) && Number.isFinite(res.z) && (res.x !== x || res.z !== z)) {
      rx = res.x;
      rz = res.z;
    } else if (Number.isFinite(res.pushX) || Number.isFinite(res.pushZ)) {
      rx = x + (Number.isFinite(res.pushX) ? res.pushX : 0);
      rz = z + (Number.isFinite(res.pushZ) ? res.pushZ : 0);
    }

    let nx = Number.isFinite(res.nx) ? res.nx : Number.isFinite(res.normalX) ? res.normalX : 0;
    let nz = Number.isFinite(res.nz) ? res.nz : Number.isFinite(res.normalZ) ? res.normalZ : 0;
    const nLen = Math.hypot(nx, nz);
    if (nLen > 1e-4) {
      nx /= nLen;
      nz /= nLen;
    } else {
      const dx = rx - x;
      const dz = rz - z;
      const dLen = Math.hypot(dx, dz);
      if (dLen > 1e-5) {
        nx = dx / dLen;
        nz = dz / dLen;
      } else {
        nx = 0;
        nz = 1;
      }
    }

    _pursuitWallResult.x = rx;
    _pursuitWallResult.z = rz;
    _pursuitWallResult.nx = nx;
    _pursuitWallResult.nz = nz;
    return _pursuitWallResult;
  }

  const pursuitUnits = Array.from({ length: MAX_PURSUIT_UNITS }, (_, idx) => ({
    idx,
    active: false,
    x: 0,
    y: -500,
    z: 0,
    dirX: 0,
    dirZ: 1,
    yaw: 0,
    pitch: 0,
    speed: 0,
    vx: 0,
    vz: 0,
    halfLen: 2.50,
    halfWidth: 1.02,
    mass: 2200,
    hp: 100.0,
    maxHp: 100.0,
    flankSign: idx % 2 === 0 ? 1 : -1,
    flankDist: 3.4 + (idx >> 1) * 2.4,
    ramCooldown: 0,
    distToPlayer: Infinity,
    wallAvoidTimer: 0,
    wallSlideX: 0,
    wallSlideZ: 1,
    wallStuckTimer: 0,
    lostVisual: false,
    lostVisualTimer: 0.0,
    disabledTimer: 0.0,
    tumbleVx: 0.0,
    tumbleVy: 0.0,
    tumbleVz: 0.0,
    tumbleRoll: 0.0,
    tumblePitch: 0.0,
    tumbleRollVel: 0.0,
    tumblePitchVel: 0.0,
    tumbleYawVel: 0.0,
    bounceCount: 0,
    justBounced: false,
  }));
  let onCruiserWreckEventCb = null;
  const _wreckPosOut = [];
  const _wreckPosPool = Array.from({ length: MAX_PURSUIT_UNITS }, () => ({
    id: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    airborne: false,
    heightAboveGround: 0,
    disabledTimer: 0,
    bounceCount: 0,
    justBounced: false,
  }));
  const _wreckEventScratch = {
    type: "launch",
    id: 0,
    x: 0,
    y: 0,
    z: 0,
    speed: 0,
    vy: 0,
    bounceCount: 0,
  };
  const PURSUIT_TUMBLE_GRAVITY = 10.5;
  const PURSUIT_BOUNCE_RESTITUTION = 0.38;
  const PURSUIT_MAX_BOUNCES = 2;

  function setOnCruiserWreckEvent(fn) {
    onCruiserWreckEventCb = typeof fn === "function" ? fn : null;
  }

  function emitCruiserWreckEvent(type, u, speed) {
    if (!onCruiserWreckEventCb) return;
    _wreckEventScratch.type = type;
    _wreckEventScratch.id = PURSUIT_ID_BASE - u.idx;
    _wreckEventScratch.x = u.x;
    _wreckEventScratch.y = u.y;
    _wreckEventScratch.z = u.z;
    _wreckEventScratch.speed = speed;
    _wreckEventScratch.vy = u.tumbleVy;
    _wreckEventScratch.bounceCount = u.bounceCount;
    try {
      onCruiserWreckEventCb(_wreckEventScratch);
    } catch {
      // Isolate wreck callback errors from traffic simulation
    }
  }

  function getAirborneWreckPositions(outArr) {
    const target = Array.isArray(outArr) ? outArr : _wreckPosOut;
    let n = 0;
    for (let k = 0; k < MAX_PURSUIT_UNITS; k++) {
      const u = pursuitUnits[k];
      if (!u.active || u.disabledTimer <= 0) continue;
      const groundY = safeSampleTerrain(u.x, u.z) + ROAD_SURFACE_Y_OFFSET;
      const heightAboveGround = Math.max(0.0, u.y - groundY);
      const airborne = heightAboveGround > 0.35 || Math.abs(u.tumbleVy) > 0.45;
      if (!airborne && u.disabledTimer <= 8.0) continue;
      const slot = _wreckPosPool[n];
      slot.id = PURSUIT_ID_BASE - u.idx;
      slot.x = u.x;
      slot.y = u.y;
      slot.z = u.z;
      slot.vx = u.tumbleVx;
      slot.vy = u.tumbleVy;
      slot.vz = u.tumbleVz;
      slot.airborne = airborne;
      slot.heightAboveGround = heightAboveGround;
      slot.disabledTimer = u.disabledTimer;
      slot.bounceCount = u.bounceCount;
      slot.justBounced = u.justBounced;
      target[n++] = slot;
    }
    if (target.length !== n) target.length = n;
    return target;
  }
  const _pursuitTumbleEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const _pursuitTumbleQuat = new THREE.Quaternion();
  const _pursuitTumblePos = new THREE.Vector3();
  const _pursuitTumbleScale = new THREE.Vector3(1, 1, 1);
  const _pursuitTumbleMat = new THREE.Matrix4();
  const _pursuitBlipsOut = [];
  const _pursuitBlipPool = Array.from({ length: MAX_PURSUIT_UNITS }, () => ({
    x: 0,
    z: 0,
    yaw: 0,
    dist: 0,
  }));

  // ---------- 6. Fast L1-Cache Int32 Linked-List Spatial Hash & IDM Multi-Lane Physics ----------
  const CELL_SIZE = 16.0;
  const INV_CELL = 1.0 / CELL_SIZE;
  const GRID_HASH_SIZE = 4096;
  const GRID_HASH_MASK = GRID_HASH_SIZE - 1;
  const cellHead = new Int32Array(GRID_HASH_SIZE);
  const vehNext = new Int32Array(vehicles.length);
  const tmpSample = { x: 0, y: NaN, z: 0, dx: 0, dz: 1 };

  const laneRank = new Int32Array(vehicles.length);
  const nextSpeeds = new Float32Array(vehicles.length);
  const nextSteps = new Float32Array(vehicles.length);
  const nextAccels = new Float32Array(vehicles.length);
  const CLOSE_CAP = 12;
  const closeIds = new Int32Array(vehicles.length * CLOSE_CAP);
  const closeCounts = new Uint8Array(vehicles.length);

  // Flat L1-cache SoA arrays for ultra-fast spatial hash scanning (~4.8 KB each -> zero pointer chasing!)
  const vxArr = new Float32Array(vehicles.length);
  const vyArr = new Float32Array(vehicles.length);
  const vzArr = new Float32Array(vehicles.length);
  const vdxArr = new Float32Array(vehicles.length);
  const vdzArr = new Float32Array(vehicles.length);
  const vhlArr = new Float32Array(vehicles.length);
  const vhwArr = new Float32Array(vehicles.length);
  const vspdArr = new Float32Array(vehicles.length);
  const vLaneArr = new Int32Array(vehicles.length);
  const vTurnArr = new Uint8Array(vehicles.length);
  for (let i = 0; i < vehicles.length; i++) {
    vhlArr[i] = vehicles[i].halfLen;
    vhwArr[i] = vehicles[i].halfWidth;
    vyArr[i] = vehicles[i].y;
  }

  // Zero-allocation Playable Car <-> AI Traffic state & collision scratch buffers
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
  const _mtvScratch = { hit: false, nx: 0, nz: 0, depth: 0 };
  const _interactOut = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    otherSpeed: 0,
    nx: 0,
    nz: 0,
    normalX: 0,
    normalZ: 0,
    penetration: 0,
    otherVx: 0,
    otherVz: 0,
    otherMass: 1650,
    massRatio: 0.5,
    impactIntensity: 0,
    vehicleId: -1,
    subType: "",
  };

  // Pre-allocated zero-GC pool for GTA GPS Radar `getNearbyVehicles(x, z, radius, outArray?)`
  const NEARBY_POOL_MAX = 96;
  const _nearbyPool = Array.from({ length: NEARBY_POOL_MAX }, () => ({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    dirX: 0,
    dirZ: 1,
    subType: "",
    kind: 0,
    speed: 0,
  }));
  const _defaultNearbyOut = [];

  /**
   * Zero-GC spatial query returning nearby AI vehicles `{ x, y, z, heading, subType, kind, speed }`
   * for the GTA GPS Radar (`gtaRadar.js`). Reuses pre-allocated entry objects (0 per-frame GC!).
   */
  function getNearbyVehicles(x, z, radius = 260, outArray = null) {
    const out = Array.isArray(outArray) ? outArray : _defaultNearbyOut;
    if (!trafficVisible || vehicles.length === 0 || !Number.isFinite(x) || !Number.isFinite(z)) {
      if (out.length !== 0) out.length = 0;
      return out;
    }
    const r = Number.isFinite(radius) && radius > 0 ? radius : 260;
    const r2 = r * r;
    let countOut = 0;

    if (r <= 200) {
      const span = Math.ceil(r * INV_CELL);
      const cx0 = Math.floor(x * INV_CELL);
      const cz0 = Math.floor(z * INV_CELL);
      for (let ox = -span; ox <= span && countOut < NEARBY_POOL_MAX; ox++) {
        const hx = Math.imul(cx0 + ox, 73856093);
        for (let oz = -span; oz <= span && countOut < NEARBY_POOL_MAX; oz++) {
          let uIdx = cellHead[(hx ^ Math.imul(cz0 + oz, 19349663)) & GRID_HASH_MASK];
          while (uIdx !== -1 && countOut < NEARBY_POOL_MAX) {
            const curU = uIdx;
            uIdx = vehNext[uIdx];
            const dx = vxArr[curU] - x;
            const dz = vzArr[curU] - z;
            if (dx * dx + dz * dz <= r2) {
              const v = vehicles[curU];
              const slot = _nearbyPool[countOut];
              slot.x = vxArr[curU];
              slot.y = vyArr[curU];
              slot.z = vzArr[curU];
              slot.dirX = vdxArr[curU];
              slot.dirZ = vdzArr[curU];
              slot.heading = Math.atan2(vdxArr[curU], vdzArr[curU]);
              slot.subType = v.subType;
              slot.kind = v.kind;
              slot.speed = v.speed;
              out[countOut++] = slot;
            }
          }
        }
      }
    } else {
      const vLen = vehicles.length;
      for (let i = 0; i < vLen && countOut < NEARBY_POOL_MAX; i++) {
        const dx = vxArr[i] - x;
        const dz = vzArr[i] - z;
        if (dx * dx + dz * dz <= r2) {
          const v = vehicles[i];
          const slot = _nearbyPool[countOut];
          slot.x = vxArr[i];
          slot.y = vyArr[i];
          slot.z = vzArr[i];
          slot.dirX = vdxArr[i];
          slot.dirZ = vdzArr[i];
          slot.heading = Math.atan2(vdxArr[i], vdzArr[i]);
          slot.subType = v.subType;
          slot.kind = v.kind;
          slot.speed = v.speed;
          out[countOut++] = slot;
        }
      }
    }
    if (out.length !== countOut) out.length = countOut;
    return out;
  }

  const MIN_GAP = 3.25; // Strict >= 3.2m per-(edge, laneIdx) bumper-to-bumper spacing!
  const IDM_S0 = 3.55; // Comfortable standstill headway

  function idmAccel(v, v0, gap, vLead) {
    const speed = v.speed;
    let freeTerm;
    if (speed <= v0) {
      const r = speed / (v0 > 0.5 ? v0 : 0.5);
      const r2 = r * r;
      freeTerm = r2 * r2;
    } else {
      freeTerm = 1.0 + (speed - v0) * 0.85;
    }
    if (gap <= 0.15) return -10.5;
    const dv = speed - vLead;
    const brakeTerm = speed * v.timeHeadway + speed * dv * v.invTwoSqrtAB;
    const sStar = IDM_S0 + (brakeTerm > 0 ? brakeTerm : 0);
    const ratio = sStar / (gap > 0.35 ? gap : 0.35);
    return v.aMax * (1.0 - freeTerm - ratio * ratio);
  }

  let trafficVisible = true;
  let lastHighAltShadowOff = false;
  function setTrafficVisible(v) {
    trafficVisible = v;
    trafficGroup.visible = v;
    pursuitGroup.visible = v && (activePursuitCount > 0 || pursuitWarmupActive);
  }

  // ---------- 6b. Carjacking, Vehicle Ballistics/Explosion & Dynamic NYPD Pursuit APIs ----------

  const SHOWROOM_SPEC_MAP = {
    taxi: { vehicleSpecId: "taxi", label: "NYC 黄色出租车" },
    police: { vehicleSpecId: "police", label: "NYPD 警用拦截车" },
    supercar: { vehicleSpecId: "supercar", label: "意大利 V12 超跑" },
    porsche: { vehicleSpecId: "porsche", label: "保时捷 911 GT3 RS" },
    muscle: { vehicleSpecId: "muscle", label: "美式宽体 V8 肌肉车" },
    gwagon: { vehicleSpecId: "gwagon", label: "奔驰 AMG G63 大G" },
  };
  const CIVILIAN_SEDAN_SPECS = [
    SHOWROOM_SPEC_MAP.supercar,
    SHOWROOM_SPEC_MAP.porsche,
    SHOWROOM_SPEC_MAP.muscle,
  ];

  function mapVehicleToShowroomSpec(v) {
    if (!v) return SHOWROOM_SPEC_MAP.taxi;
    if (v.subType === "taxi") return SHOWROOM_SPEC_MAP.taxi;
    if (v.subType === "nypd") return SHOWROOM_SPEC_MAP.police;
    if (v.subType === "suv" || v.subType === "truck" || v.subType === "bus") {
      return SHOWROOM_SPEC_MAP.gwagon;
    }
    return CIVILIAN_SEDAN_SPECS[Math.abs(v.id | 0) % CIVILIAN_SEDAN_SPECS.length];
  }

  function syncSingleVehicleMatrices(v, nf = 0, sigTime = lastSigTime) {
    const sinY = v.dirX;
    const cosY = v.dirZ;
    const p = v.pitch;
    const sinP = p;
    const cosP = 1.0 - 0.5 * p * p;

    const m0 = cosY;
    const m2 = -sinY;
    const m4 = sinY * sinP;
    const m5 = cosP;
    const m6 = cosY * sinP;
    const m8 = sinY * cosP;
    const m9 = -sinP;
    const m10 = cosY * cosP;
    const px = v.x;
    const py = v.y;
    const pz = v.z;

    if (v.kind === VEH_KIND_SEDAN) {
      const sIdx = v.classSlot;
      writeVehMat(sedanBodyMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      writeVehMat(sedanGlassMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      writeVehMat(sedanTrimMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      sedanBodyMesh.instanceMatrix.needsUpdate = true;
      sedanGlassMesh.instanceMatrix.needsUpdate = true;
      sedanTrimMesh.instanceMatrix.needsUpdate = true;
      if (v.nypdSlot >= 0) {
        writeVehMat(nypdLiveryMesh.instanceMatrix.array, v.nypdSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(nypdLightbarMesh.instanceMatrix.array, v.nypdSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        nypdLiveryMesh.instanceMatrix.needsUpdate = true;
        nypdLightbarMesh.instanceMatrix.needsUpdate = true;
      }
      if (v.amberSlot >= 0) {
        writeLocalMat(amberSignMesh.instanceMatrix.array, v.amberSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, TAXI_MEDALLION_LOCAL);
        amberSignMesh.instanceMatrix.needsUpdate = true;
      }
    } else if (v.kind === VEH_KIND_SUV) {
      const sIdx = v.classSlot;
      writeVehMat(suvBodyMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      writeVehMat(suvGlassMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      writeVehMat(suvTrimMesh.instanceMatrix.array, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      suvBodyMesh.instanceMatrix.needsUpdate = true;
      suvGlassMesh.instanceMatrix.needsUpdate = true;
      suvTrimMesh.instanceMatrix.needsUpdate = true;
    } else if (v.kind === VEH_KIND_BUS) {
      const bIdx = v.classSlot;
      writeVehMat(busBodyMesh.instanceMatrix.array, bIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      writeVehMat(busWinMesh.instanceMatrix.array, bIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      busBodyMesh.instanceMatrix.needsUpdate = true;
      busWinMesh.instanceMatrix.needsUpdate = true;
      if (v.amberSlot >= 0) {
        writeLocalMat(amberSignMesh.instanceMatrix.array, v.amberSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, BUS_ROUTESIGN_LOCAL);
        amberSignMesh.instanceMatrix.needsUpdate = true;
      }
    } else if (v.kind === VEH_KIND_TRUCK) {
      writeVehMat(truckBodyMesh.instanceMatrix.array, v.classSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      truckBodyMesh.instanceMatrix.needsUpdate = true;
    }

    writeLocalMat(headlightsMesh.instanceMatrix.array, v.id, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, HEADLIGHT_LOCAL[v.kind]);
    writeLocalMat(brakelightsMesh.instanceMatrix.array, v.id, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, BRAKELIGHT_LOCAL[v.kind]);
    headlightsMesh.instanceMatrix.needsUpdate = true;
    brakelightsMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Immediately relocates a hijacked or exploded AI traffic car cleanly >= 350m away
   * onto a clear road lane (0 duplicate overlap at the hijack/explosion site!).
   */
  function relocateTrafficVehicleFarAway(v, avoidX, avoidZ) {
    const minDistSq = 350.0 * 350.0;
    const spec = CLASS_SPECS[v.kind] || CLASS_SPECS[0];
    let chosenEdgeId = -1;
    let chosenLaneIdx = 0;
    let chosenS = 0;
    let chosenX = avoidX + 420.0;
    let chosenY = safeSampleTerrain(chosenX, avoidZ + 420.0) + ROAD_SURFACE_Y_OFFSET;
    let chosenZ = avoidZ + 420.0;
    let chosenDx = 0;
    let chosenDz = 1;

    for (let attempt = 0; attempt < 96; attempt++) {
      const edgeId =
        attempt < 64
          ? pickWeightedEdge(v.kind)
          : graph.aliveEdges[(attempt * 37 + v.id * 13) % graph.aliveEdges.length];
      const edge = graph.edges[edgeId];
      if (!edge || !edge.alive || edge.len < spec.halfLen * 2.6 + 4.0) continue;
      if (v.kind === VEH_KIND_BUS && edge.halfW < 4.6) continue;
      const dxE = edge.midX - avoidX;
      const dzE = edge.midZ - avoidZ;
      if (dxE * dxE + dzE * dzE < minDistSq) continue;

      const laneIdx = edge.numLanes >= 2 ? ((v.id + attempt) & 1) : 0;
      const lane = edge.lanes[laneIdx] || edge.lanes[0];
      const sMin = Math.min(lane.len * 0.35, lane.enterTrim + spec.halfLen + 1.5);
      const sMax = Math.max(sMin + 0.5, lane.stopDist - spec.halfLen - 1.5);
      if (sMax <= sMin + 0.5) continue;
      const s = sMin + rng() * (sMax - sMin);

      // Check 1D clearance on target lane
      const list = laneVehicles[lane.laneKey];
      let clear = true;
      for (let j = 0; j < list.length; j++) {
        const other = list[j];
        if (other.id === v.id) continue;
        if (Math.abs(s - other.s) < spec.halfLen + other.halfLen + 4.5) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      sampleLane(lane, s, tmpSample);
      if ((tmpSample.x - avoidX) ** 2 + (tmpSample.z - avoidZ) ** 2 < minDistSq) continue;

      chosenEdgeId = edgeId;
      chosenLaneIdx = laneIdx;
      chosenS = s;
      chosenX = tmpSample.x;
      chosenZ = tmpSample.z;
      chosenDx = tmpSample.dx;
      chosenDz = tmpSample.dz;
      chosenY = sampleVehicleRoadY(chosenX, chosenZ, tmpSample.y, tmpSample.y);
      break;
    }

    // Fallback: pick farthest alive edge from (avoidX, avoidZ) if small synthetic test graph
    if (chosenEdgeId < 0 && graph.aliveEdges.length > 0) {
      let bestEId = graph.aliveEdges[0];
      let bestD2 = -1;
      for (let i = 0; i < graph.aliveEdges.length; i++) {
        const e = graph.edges[graph.aliveEdges[i]];
        const d2 = (e.midX - avoidX) ** 2 + (e.midZ - avoidZ) ** 2;
        if (d2 > bestD2) {
          bestD2 = d2;
          bestEId = e.id;
        }
      }
      const edge = graph.edges[bestEId];
      const lane = edge.lanes[0];
      chosenEdgeId = bestEId;
      chosenLaneIdx = 0;
      chosenS = Math.min(lane.stopDist - spec.halfLen - 0.5, lane.len * 0.5);
      if (chosenS < 1.0) chosenS = lane.len * 0.5;
      sampleLane(lane, chosenS, tmpSample);
      chosenX = tmpSample.x;
      chosenZ = tmpSample.z;
      chosenDx = tmpSample.dx;
      chosenDz = tmpSample.dz;
      chosenY = sampleVehicleRoadY(chosenX, chosenZ, tmpSample.y, tmpSample.y);
    }

    const edge = graph.edges[chosenEdgeId >= 0 ? chosenEdgeId : v.edgeId];
    const lane = edge.lanes[chosenLaneIdx] || edge.lanes[0];
    const nxt = pickNextEdgeAndLane(edge.id, chosenLaneIdx, v.kind, rng);

    v.edgeId = edge.id;
    v.laneIdx = chosenLaneIdx;
    v.laneKey = lane.laneKey;
    v.nextEdgeId = nxt.edgeId;
    v.nextLaneIdx = nxt.laneIdx;
    v.s = chosenS;
    v.inTurn = false;
    v.turnS = 0;
    v.turnFromEdgeId = -1;
    v.turnToEdgeId = -1;
    v.turnToLaneKey = -1;
    v.turnNodeId = -1;
    v.x = chosenX;
    v.y = chosenY;
    v.z = chosenZ;
    v.dirX = chosenDx;
    v.dirZ = chosenDz;
    v.yaw = Math.atan2(chosenDx, chosenDz);
    v.pitch = 0;
    v.speed = 6.5;
    v.accel = 0;
    v.hp = v.maxHp;
    v.knockTimer = 0;
    v.knockVx = 0;
    v.knockVz = 0;
    v.knockYawVel = 0;
    v.recoverTimer = 0;
    v.isBraking = false;
    v.brakeGlow = 0;
    v.stoppedForRed = false;
    v.stoppedForPlayer = false;
    v.stuckTimer = 0;

    vxArr[v.id] = v.x;
    vyArr[v.id] = v.y;
    vzArr[v.id] = v.z;
    vdxArr[v.id] = v.dirX;
    vdzArr[v.id] = v.dirZ;
    vspdArr[v.id] = v.speed;
    vLaneArr[v.id] = v.laneKey;
    vTurnArr[v.id] = 0;

    syncSingleVehicleMatrices(v);
    rebuildSpatialGridAndLanes();

    if (rideTaxiId === v.id) {
      pickRideTaxi(v.id);
    }
  }

  /**
   * Finds the closest live AI traffic vehicle (or active NYPD pursuit cruiser) within `maxDist` meters.
   * Returns `{ source: "traffic", id, x, y, z, yaw, speed, vehicleSpecId, label, dist }` or `null`.
   */
  function findNearestCarjackTarget(x, z, maxDist = 8.0) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const lim = Number.isFinite(maxDist) && maxDist > 0 ? maxDist : 8.0;
    const limSq = lim * lim;

    let bestDistSq = limSq;
    let bestV = null;
    let bestPursuit = null;

    if (trafficVisible) {
      for (let i = 0; i < vehicles.length; i++) {
        const dx = vxArr[i] - x;
        if (dx > lim || dx < -lim) continue;
        const dz = vzArr[i] - z;
        if (dz > lim || dz < -lim) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 <= bestDistSq) {
          bestDistSq = d2;
          bestV = vehicles[i];
          bestPursuit = null;
        }
      }
    }

    if (activePursuitCount > 0) {
      for (let k = 0; k < activePursuitCount; k++) {
        const u = pursuitUnits[k];
        if (!u.active || u.disabledTimer > 0) continue;
        const dx = u.x - x;
        const dz = u.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= bestDistSq) {
          bestDistSq = d2;
          bestV = null;
          bestPursuit = u;
        }
      }
    }

    if (bestPursuit) {
      return {
        source: "traffic",
        id: PURSUIT_ID_BASE - bestPursuit.idx,
        x: bestPursuit.x,
        y: bestPursuit.y,
        z: bestPursuit.z,
        yaw: bestPursuit.yaw,
        speed: bestPursuit.speed,
        vehicleSpecId: SHOWROOM_SPEC_MAP.police.vehicleSpecId,
        label: SHOWROOM_SPEC_MAP.police.label,
        dist: Math.sqrt(bestDistSq),
      };
    }

    if (!bestV) return null;
    const spec = mapVehicleToShowroomSpec(bestV);
    return {
      source: "traffic",
      id: bestV.id,
      x: bestV.x,
      y: bestV.y,
      z: bestV.z,
      yaw: Math.atan2(bestV.dirX, bestV.dirZ),
      speed: bestV.speed,
      vehicleSpecId: spec.vehicleSpecId,
      label: spec.label,
      dist: Math.sqrt(bestDistSq),
    };
  }

  /**
   * Immediately hijacks AI vehicle `id`, relocating it far away instantaneously so
   * ZERO duplicate vehicle overlaps the player's stolen car!
   * Returns `{ ok: true, id, x, y, z, yaw, vehicleSpecId, label }` (or `{ ok: false }`).
   */
  function hijackTrafficVehicle(id) {
    const numId = Number(id);
    if (!Number.isInteger(numId)) return { ok: false };

    // Support carjacking an active NYPD pursuit cruiser too (`id = PURSUIT_ID_BASE - idx`)
    if (numId <= PURSUIT_ID_BASE) {
      const pIdx = PURSUIT_ID_BASE - numId;
      const u = pursuitUnits[pIdx];
      if (!u || !u.active || u.disabledTimer > 0) return { ok: false };
      const out = {
        ok: true,
        id: numId,
        x: u.x,
        y: u.y,
        z: u.z,
        yaw: u.yaw,
        vehicleSpecId: SHOWROOM_SPEC_MAP.police.vehicleSpecId,
        label: SHOWROOM_SPEC_MAP.police.label,
      };
      u.active = false;
      u.lostVisual = true;
      u.disabledTimer = 10.0;
      syncPursuitInstances();
      return out;
    }

    if (numId < 0 || numId >= vehicles.length) return { ok: false };
    const v = vehicles[numId];
    if (!v) return { ok: false };

    const spec = mapVehicleToShowroomSpec(v);
    const out = {
      ok: true,
      id: v.id,
      x: v.x,
      y: v.y,
      z: v.z,
      yaw: Math.atan2(v.dirX, v.dirZ),
      vehicleSpecId: spec.vehicleSpecId,
      label: spec.label,
    };

    relocateTrafficVehicleFarAway(v, out.x, out.z);
    return out;
  }

  /**
   * Exact zero-GC inner-loop ray vs 3D OBB test against all live AI traffic vehicles
   * and active NYPD pursuit cruisers.
   * Returns `{ hit, id, dist, point, subType, isPursuit }`.
   */
  function hitTestVehicleRay(origin, dir, maxDist = 140) {
    const ox = origin && (Number.isFinite(origin.x) ? origin.x : Array.isArray(origin) ? origin[0] : NaN);
    const oy = origin && (Number.isFinite(origin.y) ? origin.y : Array.isArray(origin) ? origin[1] : NaN);
    const oz = origin && (Number.isFinite(origin.z) ? origin.z : Array.isArray(origin) ? origin[2] : NaN);
    let dx = dir && (Number.isFinite(dir.x) ? dir.x : Array.isArray(dir) ? dir[0] : NaN);
    let dy = dir && (Number.isFinite(dir.y) ? dir.y : Array.isArray(dir) ? dir[1] : NaN);
    let dz = dir && (Number.isFinite(dir.z) ? dir.z : Array.isArray(dir) ? dir[2] : NaN);

    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz) || !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) {
      return { hit: false, id: -1, dist: Infinity, point: null };
    }
    const dLen = Math.hypot(dx, dy, dz);
    if (dLen < 1e-6) {
      return { hit: false, id: -1, dist: Infinity, point: null };
    }
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;

    const maxD = Number.isFinite(maxDist) && maxDist > 0 ? maxDist : 140.0;
    let bestDist = maxD;
    let bestId = -1;
    let bestSubType = "";
    let bestIsPursuit = false;

    function testCarObb(cx, cy, cz, fwdX, fwdZ, halfW, halfH, halfL) {
      // Broad-phase sphere reject
      const rx = cx - ox;
      const ry = cy - oy;
      const rz = cz - oz;
      const boundR = halfL + halfW + halfH;
      const tProj = rx * dx + ry * dy + rz * dz;
      if (tProj < -boundR || tProj > bestDist + boundR) return Infinity;
      const px = ox + dx * tProj - cx;
      const py = oy + dy * tProj - cy;
      const pz = oz + dz * tProj - cz;
      if (px * px + py * py + pz * pz > boundR * boundR) return Infinity;

      // Transform ray origin & direction into local OBB axes:
      // Right = (-fwdZ, 0, fwdX), Up = (0, 1, 0), Fwd = (fwdX, 0, fwdZ)
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const relX = ox - cx;
      const relY = oy - cy;
      const relZ = oz - cz;

      const locOx = relX * rightX + relZ * rightZ;
      const locOy = relY;
      const locOz = relX * fwdX + relZ * fwdZ;

      const locDx = dx * rightX + dz * rightZ;
      const locDy = dy;
      const locDz = dx * fwdX + dz * fwdZ;

      let tMin = 0.0;
      let tMax = bestDist;

      // X slab [-halfW, halfW]
      if (Math.abs(locDx) < 1e-8) {
        if (locOx < -halfW || locOx > halfW) return Infinity;
      } else {
        const inv = 1.0 / locDx;
        let t1 = (-halfW - locOx) * inv;
        let t2 = (halfW - locOx) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return Infinity;
      }

      // Y slab [-halfH, halfH]
      if (Math.abs(locDy) < 1e-8) {
        if (locOy < -halfH || locOy > halfH) return Infinity;
      } else {
        const inv = 1.0 / locDy;
        let t1 = (-halfH - locOy) * inv;
        let t2 = (halfH - locOy) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return Infinity;
      }

      // Z slab [-halfL, halfL]
      if (Math.abs(locDz) < 1e-8) {
        if (locOz < -halfL || locOz > halfL) return Infinity;
      } else {
        const inv = 1.0 / locDz;
        let t1 = (-halfL - locOz) * inv;
        let t2 = (halfL - locOz) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return Infinity;
      }

      return tMin >= 0 && tMin <= bestDist ? tMin : Infinity;
    }

    if (trafficVisible) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const halfH =
          v.kind === VEH_KIND_BUS
            ? 1.65
            : v.kind === VEH_KIND_TRUCK
            ? 1.60
            : v.kind === VEH_KIND_SUV
            ? 0.98
            : 0.80;
        const t = testCarObb(vxArr[i], vyArr[i] + halfH, vzArr[i], vdxArr[i], vdzArr[i], vhwArr[i] + 0.08, halfH, vhlArr[i] + 0.08);
        if (t < bestDist) {
          bestDist = t;
          bestId = v.id;
          bestSubType = v.subType;
          bestIsPursuit = false;
        }
      }
    }

    if (activePursuitCount > 0) {
      for (let k = 0; k < activePursuitCount; k++) {
        const u = pursuitUnits[k];
        if (!u.active || u.disabledTimer > 0) continue;
        const halfH = 0.96;
        const t = testCarObb(u.x, u.y + halfH, u.z, u.dirX, u.dirZ, u.halfWidth + 0.08, halfH, u.halfLen + 0.08);
        if (t < bestDist) {
          bestDist = t;
          bestId = PURSUIT_ID_BASE - u.idx;
          bestSubType = "nypd";
          bestIsPursuit = true;
        }
      }
    }

    if (bestId === -1) {
      return { hit: false, id: -1, dist: Infinity, point: null };
    }
    return {
      hit: true,
      id: bestId,
      dist: bestDist,
      point: {
        x: ox + dx * bestDist,
        y: oy + dy * bestDist,
        z: oz + dz * bestDist,
      },
      subType: bestSubType,
      isPursuit: bestIsPursuit,
    };
  }

  function destroyPursuitCruiser(u, blastX = NaN, blastY = NaN, blastZ = NaN, power = 100.0) {
    u.hp = 0.0;
    u.disabledTimer = 14.0;
    u.lostVisual = false;
    u.lostVisualTimer = 0.0;
    u.speed = 0.0;
    u.vx = 0.0;
    u.vz = 0.0;

    let awayX = Number.isFinite(blastX) ? u.x - blastX : -u.dirX;
    let awayZ = Number.isFinite(blastZ) ? u.z - blastZ : -u.dirZ;
    const aLen = Math.hypot(awayX, awayZ);
    if (aLen > 1e-4) {
      awayX /= aLen;
      awayZ /= aLen;
    } else {
      awayX = (u.idx % 2 === 0 ? 1 : -1) * 0.72;
      awayZ = 0.69;
    }
    const pScale = Math.max(0.75, Math.min(1.5, (Number(power) || 100) / 100.0));
    const hHash1 = hashSeed(u.idx * 71 + Math.round(internalSimTime * 19));
    const hHash2 = hashSeed(u.idx * 113 + Math.round(internalSimTime * 31));
    const hSpeed = (9.5 + hHash1 * 5.5) * pScale;
    u.tumbleVx = awayX * hSpeed;
    u.tumbleVz = awayZ * hSpeed;
    u.tumbleVy = (12.2 + hHash2 * 4.3) * pScale;
    u.tumbleRoll = 0.0;
    u.tumblePitch = u.pitch;
    u.tumbleRollVel = (u.flankSign >= 0 ? 1 : -1) * (5.2 + pScale * 2.2);
    u.tumblePitchVel = 4.2 + pScale * 1.8;
    u.tumbleYawVel = (u.flankSign >= 0 ? -1 : 1) * (3.8 + pScale * 1.5);
    u.bounceCount = 0;
    u.justBounced = false;
    emitCruiserWreckEvent("launch", u, Math.hypot(u.tumbleVx, u.tumbleVy, u.tumbleVz));
  }

  /**
   * Damages an AI traffic vehicle (or NYPD pursuit cruiser) (`hp 100 -> 0`).
   * On destruction (e.g. 1 RPG blast or sustained rifle fire):
   *  - NYPD pursuit cruisers fling/tumble dramatically and enter `disabledTimer = 14.0`
   *  - AI civilian traffic relocates cleanly far away so `gtaWeapons` spawns a fiery car explosion!
   */
  function damageTrafficVehicle(id, damage = 20, isBlast = false) {
    const numId = Number(id);
    if (!Number.isInteger(numId)) return { exploded: false, id: -1, hp: 0, x: 0, y: 0, z: 0 };
    const rawDmg = Number.isFinite(damage) && damage > 0 ? damage : 20.0;

    if (numId <= PURSUIT_ID_BASE) {
      const pIdx = PURSUIT_ID_BASE - numId;
      const u = pursuitUnits[pIdx];
      if (!u || !u.active || u.disabledTimer > 0) return { exploded: false, isPursuit: true, id: numId, hp: 0, x: 0, y: 0, z: 0 };
      const effDmg = isBlast && rawDmg >= 65 ? Math.max(rawDmg, u.maxHp) : rawDmg;
      u.hp = Math.max(0.0, u.hp - effDmg);
      if (u.hp <= 0.0) {
        const bx = u.x, by = u.y, bz = u.z;
        destroyPursuitCruiser(u, pursuitTarget.hasTarget ? pursuitTarget.x : bx, by, pursuitTarget.hasTarget ? pursuitTarget.z : bz, effDmg);
        syncPursuitInstances();
        return { exploded: true, isPursuit: true, id: numId, hp: 0, x: bx, y: by, z: bz };
      }
      u.speed *= 0.65;
      return { exploded: false, isPursuit: true, id: numId, hp: u.hp, x: u.x, y: u.y, z: u.z };
    }

    if (numId < 0 || numId >= vehicles.length) return { exploded: false, id: numId, hp: 0, x: 0, y: 0, z: 0 };
    const v = vehicles[numId];
    if (!v) return { exploded: false, id: numId, hp: 0, x: 0, y: 0, z: 0 };

    const effDmg = isBlast && rawDmg >= 65 ? Math.max(rawDmg, v.maxHp) : rawDmg;
    v.hp = Math.max(0.0, v.hp - effDmg);

    if (v.hp <= 0.0) {
      const bx = v.x;
      const by = v.y;
      const bz = v.z;
      relocateTrafficVehicleFarAway(v, bx, bz);
      return { exploded: true, id: v.id, hp: 0, x: bx, y: by, z: bz };
    }

    // Panic brake / hit shudder
    v.isBraking = true;
    v.brakeGlow = 1.0;
    v.speed = Math.max(0, v.speed * 0.72);
    return { exploded: false, id: v.id, hp: v.hp, x: v.x, y: v.y, z: v.z };
  }

  /**
   * Radial damage API for NYPD Pursuit Cruisers (`RPG-7`, `C4`, grenades, gunfire hits).
   * Hits active cruisers within `radius + 3.2m`; on `hp <= 0`, sets `disabledTimer = 14.0`,
   * flings & tumbles the cruiser realistically, and returns `{ destroyed, positions, hitCount }`.
   */
  function damagePursuitAt(worldPos, radius = 6.0, damage = 100.0) {
    const wx = worldPos && Number.isFinite(worldPos.x) ? worldPos.x : Array.isArray(worldPos) ? worldPos[0] : NaN;
    const wy = worldPos && Number.isFinite(worldPos.y) ? worldPos.y : Array.isArray(worldPos) ? worldPos[1] : NaN;
    const wz = worldPos && Number.isFinite(worldPos.z) ? worldPos.z : Array.isArray(worldPos) ? worldPos[2] : NaN;
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) {
      return { destroyed: 0, positions: [], hitCount: 0 };
    }
    const baseR = Number.isFinite(radius) && radius >= 0 ? radius : 6.0;
    const hitR = baseR + 3.2;
    const hitR2 = hitR * hitR;
    const rawDmg = Number.isFinite(damage) && damage > 0 ? damage : 100.0;

    let destroyed = 0;
    let hitCount = 0;
    const positions = [];

    for (let k = 0; k < MAX_PURSUIT_UNITS; k++) {
      const u = pursuitUnits[k];
      if (!u.active || u.disabledTimer > 0) continue;
      const dx = u.x - wx;
      const dz = u.z - wz;
      const d2 = dx * dx + dz * dz;
      if (d2 > hitR2) continue;
      if (Number.isFinite(wy) && Math.abs(u.y - wy) > hitR + 6.0) continue;

      hitCount++;
      const effDmg = rawDmg >= 90.0 ? Math.max(rawDmg, u.maxHp) : rawDmg;
      u.hp = Math.max(0.0, u.hp - effDmg);
      if (u.hp <= 0.0) {
        const px = u.x;
        const py = u.y + 0.9;
        const pz = u.z;
        destroyPursuitCruiser(u, wx, wy, wz, effDmg);
        destroyed++;
        positions.push({ x: px, y: py, z: pz, id: PURSUIT_ID_BASE - u.idx });
      } else {
        u.speed *= 0.65;
        u.vx = u.dirX * u.speed;
        u.vz = u.dirZ * u.speed;
      }
    }

    if (hitCount > 0) {
      syncPursuitInstances();
    }
    return { destroyed, positions, hitCount };
  }

  /**
   * Optional blast helper: applies radial blast damage to all AI traffic & pursuit cars inside `radius`.
   * Returns array of `{ id, x, y, z, isPursuit }` exploded vehicles.
   */
  function applyBlastDamageToVehicles(center, radius = 10.0, force = 85.0) {
    const cx = center && Number.isFinite(center.x) ? center.x : Array.isArray(center) ? center[0] : NaN;
    const cy = center && Number.isFinite(center.y) ? center.y : Array.isArray(center) ? center[1] : NaN;
    const cz = center && Number.isFinite(center.z) ? center.z : Array.isArray(center) ? center[2] : NaN;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return [];
    const effR = Number.isFinite(radius) && radius > 0.5 ? radius : 10.0;
    const effR2 = effR * effR;
    const exploded = [];

    for (let i = 0; i < vehicles.length; i++) {
      const dx = vxArr[i] - cx;
      if (dx > effR || dx < -effR) continue;
      const dz = vzArr[i] - cz;
      if (dz > effR || dz < -effR) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 > effR2) continue;
      if (Number.isFinite(cy) && Math.abs(vyArr[i] - cy) > 8.0) continue;
      const falloff = 1.0 - Math.sqrt(d2) / effR;
      const res = damageTrafficVehicle(i, force * (0.65 + falloff * 0.85), true);
      if (res.exploded) exploded.push({ id: res.id, x: res.x, y: res.y, z: res.z, isPursuit: false });
    }

    const pursuitRes = damagePursuitAt(center, effR, Math.max(force, 100.0));
    for (let j = 0; j < pursuitRes.positions.length; j++) {
      const p = pursuitRes.positions[j];
      exploded.push({ id: p.id, x: p.x, y: p.y, z: p.z, isPursuit: true });
    }
    return exploded;
  }

  const PURSUIT_ACCEL_MPS2 = 5.2;

  function computePursuitTopSpeed(stars) {
    // Calm, easy-to-outrun NYPD pace: 10.5 m/s (38 km/h) at 1★ up to 14.8 m/s (53 km/h) at 5★!
    const s = Math.max(1, Math.min(5, Number(stars) || 1));
    return 10.5 + (s - 1) * 1.075;
  }

  function computePursuitSpawnSpeed(stars) {
    // 8.0 m/s at 1★ up to 11.5 m/s at 5★
    const s = Math.max(1, Math.min(5, Number(stars) || 1));
    return Math.min(computePursuitTopSpeed(s), 8.0 + (s - 1) * 0.875);
  }

  /**
   * Gently repositions a far-behind (> 210m) NYPD pursuit cruiser strictly BEHIND
   * the player (95–135m rear avenue, NEVER ahead of the player's nose!).
   */
  function repositionPursuitUnitBehind(u, px, pz, fwdX, fwdZ, slotIdx) {
    const fLen = Math.hypot(fwdX, fwdZ);
    const fx = fLen > 1e-4 ? fwdX / fLen : 0.0;
    const fz = fLen > 1e-4 ? fwdZ / fLen : 1.0;
    const rearX = -fx;
    const rearZ = -fz;
    const rightX = -fz;
    const rightZ = fx;

    const desiredRearDist = 105.0 + (slotIdx % 4) * 8.0; // 105..129m strictly inside 95–135m rear band
    const lateralFan = u.flankSign * (8.0 + (slotIdx >> 1) * 14.0);
    const targetSpawnX = px + rearX * desiredRearDist + rightX * lateralFan;
    const targetSpawnZ = pz + rearZ * desiredRearDist + rightZ * lateralFan;

    let bestX = targetSpawnX;
    let bestZ = targetSpawnZ;
    let bestDistSq = Infinity;
    let foundRoad = false;

    // Pass 1: real Manhattan surface road strictly 95–135m BEHIND player (forwardDot <= -45m), wall-clear
    for (let i = 0; i < graph.aliveEdges.length; i++) {
      const e = graph.edges[graph.aliveEdges[i]];
      if (e.lanes[0] && e.lanes[0].ptsY) continue;
      const dxP = e.midX - px;
      const dzP = e.midZ - pz;
      const forwardDot = dxP * fx + dzP * fz;
      if (forwardDot > -45.0) continue; // STRICTLY behind player's forward plane!
      const dP2 = dxP * dxP + dzP * dzP;
      if (dP2 < 95.0 * 95.0 || dP2 > 135.0 * 135.0) continue;
      const dxQ = e.midX - targetSpawnX;
      const dzQ = e.midZ - targetSpawnZ;
      const q2 = dxQ * dxQ + dzQ * dzQ;
      if (q2 < bestDistSq) {
        if (buildingCollider) {
          const sy = safeSampleTerrain(e.midX, e.midZ) + ROAD_SURFACE_Y_OFFSET;
          if (queryPursuitWall(e.midX, e.midZ, PURSUIT_WALL_RADIUS, sy)) continue;
        }
        bestDistSq = q2;
        bestX = e.midX;
        bestZ = e.midZ;
        foundRoad = true;
      }
    }

    // Pass 2: wider 95–135m rear hemisphere (forwardDot <= -20m) if Pass 1 had no edge near coastline
    if (!foundRoad) {
      for (let i = 0; i < graph.aliveEdges.length; i++) {
        const e = graph.edges[graph.aliveEdges[i]];
        if (e.lanes[0] && e.lanes[0].ptsY) continue;
        const dxP = e.midX - px;
        const dzP = e.midZ - pz;
        const forwardDot = dxP * fx + dzP * fz;
        if (forwardDot > -20.0) continue;
        const dP2 = dxP * dxP + dzP * dzP;
        if (dP2 < 95.0 * 95.0 || dP2 > 135.0 * 135.0) continue;
        const dxQ = e.midX - targetSpawnX;
        const dzQ = e.midZ - targetSpawnZ;
        const q2 = dxQ * dxQ + dzQ * dzQ;
        if (q2 < bestDistSq) {
          if (buildingCollider) {
            const sy = safeSampleTerrain(e.midX, e.midZ) + ROAD_SURFACE_Y_OFFSET;
            if (queryPursuitWall(e.midX, e.midZ, PURSUIT_WALL_RADIUS, sy)) continue;
          }
          bestDistSq = q2;
          bestX = e.midX;
          bestZ = e.midZ;
          foundRoad = true;
        }
      }
    }

    let spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
    if (buildingCollider) {
      for (let iter = 0; iter < 3; iter++) {
        const wHit = queryPursuitWall(bestX, bestZ, PURSUIT_WALL_RADIUS, spawnY);
        if (!wHit) break;
        bestX = wHit.x + wHit.nx * 0.015;
        bestZ = wHit.z + wHit.nz * 0.015;
        spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
      }
      // Guarantee wall push never shoves a fallback spawn ahead of the player's nose
      if ((bestX - px) * fx + (bestZ - pz) * fz > -10.0) {
        bestX = px + rearX * 112.0;
        bestZ = pz + rearZ * 112.0;
        spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
        const wHitFinal = queryPursuitWall(bestX, bestZ, PURSUIT_WALL_RADIUS, spawnY);
        if (wHitFinal) {
          bestX = wHitFinal.x + wHitFinal.nx * 0.015;
          bestZ = wHitFinal.z + wHitFinal.nz * 0.015;
          spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
        }
      }
    }

    const toPx = px - bestX;
    const toPz = pz - bestZ;
    const toLen = Math.hypot(toPx, toPz) || 1.0;
    u.active = true;
    u.x = bestX;
    u.z = bestZ;
    u.dirX = toPx / toLen;
    u.dirZ = toPz / toLen;
    u.yaw = Math.atan2(u.dirX, u.dirZ);
    u.y = spawnY;
    u.pitch = 0;
    u.speed = computePursuitSpawnSpeed(wantedStars);
    u.vx = u.dirX * u.speed;
    u.vz = u.dirZ * u.speed;
    u.ramCooldown = 0;
    u.wallAvoidTimer = 0;
    u.wallSlideX = u.dirX;
    u.wallSlideZ = u.dirZ;
    u.wallStuckTimer = 0;
    u.lostVisual = false;
    u.lostVisualTimer = 0.0;
    u.disabledTimer = 0.0;
    u.tumbleVx = 0.0;
    u.tumbleVy = 0.0;
    u.tumbleVz = 0.0;
    u.tumbleRoll = 0.0;
    u.tumblePitch = 0.0;
    u.tumbleRollVel = 0.0;
    u.tumblePitchVel = 0.0;
    u.tumbleYawVel = 0.0;
    u.bounceCount = 0;
    u.justBounced = false;
    u.distToPlayer = toLen;
  }

  function spawnPursuitUnitAt(u, px, pz, quadrantSeed) {
    // If player is moving briskly (> 3 m/s), bias initial spawn onto rear/flank avenues (never in front of nose!)
    const pSpd = Math.hypot(pursuitTarget.vx, pursuitTarget.vz);
    if (pursuitTarget.hasTarget && pSpd > 3.0) {
      repositionPursuitUnitBehind(u, px, pz, pursuitTarget.vx / pSpd, pursuitTarget.vz / pSpd, quadrantSeed);
      u.hp = u.maxHp;
      return;
    }

    const angle = ((quadrantSeed % 4) * Math.PI * 0.5) + 0.35 + (u.idx * 0.21);
    const desiredDist = 62.0 + (u.idx % 4) * 14.0;
    const targetSpawnX = px + Math.cos(angle) * desiredDist;
    const targetSpawnZ = pz + Math.sin(angle) * desiredDist;

    let bestX = targetSpawnX;
    let bestZ = targetSpawnZ;
    let bestDistSq = Infinity;

    // Snap cleanly onto the nearest real Manhattan surface road edge in that quadrant (clear of buildings)!
    for (let i = 0; i < graph.aliveEdges.length; i++) {
      const e = graph.edges[graph.aliveEdges[i]];
      if (e.lanes[0] && e.lanes[0].ptsY) continue; // Keep pursuit spawns on surface street grid
      const dxP = e.midX - px;
      const dzP = e.midZ - pz;
      const dP2 = dxP * dxP + dzP * dzP;
      if (dP2 < 36.0 * 36.0 || dP2 > 145.0 * 145.0) continue;
      const dxQ = e.midX - targetSpawnX;
      const dzQ = e.midZ - targetSpawnZ;
      const q2 = dxQ * dxQ + dzQ * dzQ;
      if (q2 < bestDistSq) {
        if (buildingCollider) {
          const sy = safeSampleTerrain(e.midX, e.midZ) + ROAD_SURFACE_Y_OFFSET;
          if (queryPursuitWall(e.midX, e.midZ, PURSUIT_WALL_RADIUS, sy)) continue;
        }
        bestDistSq = q2;
        bestX = e.midX;
        bestZ = e.midZ;
      }
    }

    let spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
    if (buildingCollider) {
      for (let iter = 0; iter < 3; iter++) {
        const wHit = queryPursuitWall(bestX, bestZ, PURSUIT_WALL_RADIUS, spawnY);
        if (!wHit) break;
        bestX = wHit.x + wHit.nx * 0.015;
        bestZ = wHit.z + wHit.nz * 0.015;
        spawnY = safeSampleTerrain(bestX, bestZ) + ROAD_SURFACE_Y_OFFSET;
      }
    }

    const toPx = px - bestX;
    const toPz = pz - bestZ;
    const toLen = Math.hypot(toPx, toPz) || 1.0;
    u.active = true;
    u.x = bestX;
    u.z = bestZ;
    u.dirX = toPx / toLen;
    u.dirZ = toPz / toLen;
    u.yaw = Math.atan2(u.dirX, u.dirZ);
    u.y = spawnY;
    u.pitch = 0;
    u.speed = computePursuitSpawnSpeed(wantedStars);
    u.vx = u.dirX * u.speed;
    u.vz = u.dirZ * u.speed;
    u.hp = u.maxHp;
    u.ramCooldown = 0;
    u.wallAvoidTimer = 0;
    u.wallSlideX = u.dirX;
    u.wallSlideZ = u.dirZ;
    u.wallStuckTimer = 0;
    u.lostVisual = false;
    u.lostVisualTimer = 0.0;
    u.disabledTimer = 0.0;
    u.tumbleVx = 0.0;
    u.tumbleVy = 0.0;
    u.tumbleVz = 0.0;
    u.tumbleRoll = 0.0;
    u.tumblePitch = 0.0;
    u.tumbleRollVel = 0.0;
    u.tumblePitchVel = 0.0;
    u.tumbleYawVel = 0.0;
    u.bounceCount = 0;
    u.justBounced = false;
    u.distToPlayer = toLen;
  }

  function syncPursuitInstances() {
    if (pursuitWarmupActive) return;
    if (activePursuitCount <= 0) {
      pursuitBodyMesh.count = 0;
      pursuitLightbarMesh.count = 0;
      pursuitBodyMesh.visible = false;
      pursuitLightbarMesh.visible = false;
      pursuitGroup.visible = false;
      return;
    }

    const bodyArr = pursuitBodyMesh.instanceMatrix.array;
    const barArr = pursuitLightbarMesh.instanceMatrix.array;
    let bodyWritten = 0;
    let barWritten = 0;

    for (let k = 0; k < MAX_PURSUIT_UNITS; k++) {
      const u = pursuitUnits[k];
      if (!u.active || k >= activePursuitCount) continue;

      if (u.disabledTimer > 0) {
        _pursuitTumbleEuler.set(u.tumblePitch, u.yaw, u.tumbleRoll, "YXZ");
        _pursuitTumbleQuat.setFromEuler(_pursuitTumbleEuler);
        _pursuitTumblePos.set(u.x, u.y, u.z);
        _pursuitTumbleMat.compose(_pursuitTumblePos, _pursuitTumbleQuat, _pursuitTumbleScale);
        _pursuitTumbleMat.toArray(bodyArr, bodyWritten * 16);
        bodyWritten++;
      } else {
        const sinY = u.dirX;
        const cosY = u.dirZ;
        const p = u.pitch;
        const sinP = p;
        const cosP = 1.0 - 0.5 * p * p;

        const m0 = cosY;
        const m2 = -sinY;
        const m4 = sinY * sinP;
        const m5 = cosP;
        const m6 = cosY * sinP;
        const m8 = sinY * cosP;
        const m9 = -sinP;
        const m10 = cosY * cosP;

        writeVehMat(bodyArr, bodyWritten, m0, m2, m4, m5, m6, m8, m9, m10, u.x, u.y, u.z);
        bodyWritten++;
        if (!u.lostVisual) {
          writeVehMat(barArr, barWritten, m0, m2, m4, m5, m6, m8, m9, m10, u.x, u.y, u.z);
          barWritten++;
        }
      }
    }

    pursuitBodyMesh.count = bodyWritten;
    pursuitLightbarMesh.count = barWritten;
    const showBody = trafficVisible && bodyWritten > 0;
    const showBars = trafficVisible && barWritten > 0;
    pursuitBodyMesh.visible = showBody;
    pursuitLightbarMesh.visible = showBars;
    pursuitGroup.visible = showBody;
    if (bodyWritten > 0) pursuitBodyMesh.instanceMatrix.needsUpdate = true;
    if (barWritten > 0) pursuitLightbarMesh.instanceMatrix.needsUpdate = true;
  }

  function chooseWallTangentToward(nx, nz, toPlayerX, toPlayerZ, flankSign, prevSlideX, prevSlideZ, keepPrev) {
    // Two unit tangents (±90° from wall normal): T1 = (-nz, nx), T2 = (nz, -nx)
    const t1x = -nz;
    const t1z = nx;
    const t2x = nz;
    const t2z = -nx;

    const d1 = t1x * toPlayerX + t1z * toPlayerZ;
    const d2 = t2x * toPlayerX + t2z * toPlayerZ;
    let tx;
    let tz;

    if (keepPrev) {
      // Preserve committed detour direction around a single building face unless player is strongly the other way
      const p1 = t1x * prevSlideX + t1z * prevSlideZ;
      const p2 = t2x * prevSlideX + t2z * prevSlideZ;
      const s1 = d1 + p1 * 0.65;
      const s2 = d2 + p2 * 0.65;
      if (s1 >= s2) {
        tx = t1x;
        tz = t1z;
      } else {
        tx = t2x;
        tz = t2z;
      }
    } else if (Math.abs(d1 - d2) < 0.14) {
      // Near-head-on into facade: split left/right by flankSign so cruisers pincer around Midtown blocks!
      if (flankSign >= 0) {
        tx = t1x;
        tz = t1z;
      } else {
        tx = t2x;
        tz = t2z;
      }
    } else if (d1 >= d2) {
      tx = t1x;
      tz = t1z;
    } else {
      tx = t2x;
      tz = t2z;
    }
    _wallTanScratch.x = tx;
    _wallTanScratch.z = tz;
    return _wallTanScratch;
  }

  function updatePursuitCruisers(dt, sigTime) {
    pursuitUniforms.uPursuitTime.value = sigTime;
    if (activePursuitCount <= 0) {
      nearestSirenDist = Infinity;
      return;
    }
    if (!pursuitTarget.hasTarget) {
      syncPursuitInstances();
      return;
    }

    const px = pursuitTarget.x;
    const pz = pursuitTarget.z;
    const pvx = pursuitTarget.vx;
    const pvz = pursuitTarget.vz;
    const pSpd = Math.hypot(pvx, pvz);
    const isPlayerOnFootOrSlow = Boolean(pursuitTarget.isOnFoot) || pSpd < 3.0;
    const topSpeed = computePursuitTopSpeed(wantedStars); // 13.0..19.0 m/s (46.8..68.4 km/h)!
    const steerRate = 2.8 + wantedStars * 0.25;
    let playerFwdX = 0.0;
    let playerFwdZ = 1.0;
    let hasPlayerFwd = false;
    if (pSpd > 0.5) {
      playerFwdX = pvx / pSpd;
      playerFwdZ = pvz / pSpd;
      hasPlayerFwd = true;
    } else if (_playerCar.active) {
      playerFwdX = _playerCar.dirX;
      playerFwdZ = _playerCar.dirZ;
      hasPlayerFwd = true;
    }
    let minD = Infinity;

    for (let k = 0; k < activePursuitCount; k++) {
      const u = pursuitUnits[k];

      // 0a. Wrecked / Blown-Up NYPD Cruiser Sky-High Tumble & Cooldown (14s, zero instant respawn!)
      u.justBounced = false;
      if (u.disabledTimer > 0) {
        u.disabledTimer = Math.max(0.0, u.disabledTimer - dt);
        if (u.active && dt > 0) {
          u.tumbleVy -= PURSUIT_TUMBLE_GRAVITY * dt;
          let wx = u.x + u.tumbleVx * dt;
          let wz = u.z + u.tumbleVz * dt;
          let wy = u.y + u.tumbleVy * dt;
          if (buildingCollider) {
            const wHit = queryPursuitWall(wx, wz, PURSUIT_WALL_RADIUS, wy);
            if (wHit) {
              wx = wHit.x + wHit.nx * 0.02;
              wz = wHit.z + wHit.nz * 0.02;
              u.tumbleVx *= -0.35;
              u.tumbleVz *= -0.35;
            }
          }
          const groundY = safeSampleTerrain(wx, wz) + ROAD_SURFACE_Y_OFFSET;
          if (wy <= groundY) {
            wy = groundY;
            const impactSpeed = -u.tumbleVy;
            if (impactSpeed > 2.2 && u.bounceCount < PURSUIT_MAX_BOUNCES) {
              u.tumbleVy = impactSpeed * PURSUIT_BOUNCE_RESTITUTION;
              u.bounceCount += 1;
              u.justBounced = true;
              u.tumbleVx *= 0.72;
              u.tumbleVz *= 0.72;
              u.tumbleRollVel *= 0.74;
              u.tumblePitchVel *= 0.74;
              u.tumbleYawVel *= 0.74;
              u.x = wx;
              u.y = wy;
              u.z = wz;
              emitCruiserWreckEvent("bounce", u, impactSpeed);
            } else {
              u.tumbleVy = 0.0;
              const drag = Math.exp(-4.5 * dt);
              u.tumbleVx *= drag;
              u.tumbleVz *= drag;
              u.tumbleRollVel *= drag;
              u.tumblePitchVel *= drag;
              u.tumbleYawVel *= drag;
            }
          }
          u.x = wx;
          u.y = wy;
          u.z = wz;
          u.tumbleRoll += u.tumbleRollVel * dt;
          u.tumblePitch += u.tumblePitchVel * dt;
          u.yaw += u.tumbleYawVel * dt;
          u.dirX = Math.sin(u.yaw);
          u.dirZ = Math.cos(u.yaw);
        }
        u.distToPlayer = Infinity;
        if (u.disabledTimer <= 0.0) {
          u.active = false;
          u.lostVisual = true;
        }
        continue;
      }

      // 0b. Lost-Visual Cool-Off State (NEVER teleports behind a moving player!)
      if (u.lostVisual) {
        u.lostVisualTimer += dt;
        if (u.active) {
          u.speed = Math.max(0.0, u.speed - 6.5 * dt);
          u.vx = u.dirX * u.speed;
          u.vz = u.dirZ * u.speed;
          if (u.speed > 0.05 && dt > 0) {
            let cx = u.x + u.vx * dt;
            let cz = u.z + u.vz * dt;
            if (buildingCollider) {
              const wHit = queryPursuitWall(cx, cz, PURSUIT_WALL_RADIUS, u.y);
              if (wHit) {
                cx = wHit.x + wHit.nx * 0.02;
                cz = wHit.z + wHit.nz * 0.02;
                u.speed = 0.0;
              }
            }
            u.x = cx;
            u.z = cz;
            u.y = safeSampleTerrain(u.x, u.z) + ROAD_SURFACE_Y_OFFSET;
          }
          const dLost = Math.hypot(px - u.x, pz - u.z);
          u.distToPlayer = dLost;
          if (dLost > 170.0 || u.lostVisualTimer > 7.5) {
            u.active = false;
          }
        } else {
          u.distToPlayer = Infinity;
        }
        continue;
      }

      if (!u.active) {
        spawnPursuitUnitAt(u, px, pz, k);
      }

      let dxRaw = px - u.x;
      let dzRaw = pz - u.z;
      let distRaw = Math.hypot(dxRaw, dzRaw);

      // Calm Escapable NYPD Rule: ELIMINATE endless rear respawn loops!
      // When a cruiser falls > 105m behind a moving player (pSpd > 7 m/s) or > 165m overall,
      // DO NOT teleport-respawn it behind the player — enter lostVisual cool-off so driving away genuinely clears stars!
      if ((distRaw > 105.0 && pSpd > 7.0) || distRaw > 165.0) {
        u.lostVisual = true;
        u.lostVisualTimer = 0.0;
        u.distToPlayer = distRaw;
        continue;
      }

      const invDistRaw = distRaw > 1e-4 ? 1.0 / distRaw : 0.0;
      const toPlayerX = distRaw > 1e-4 ? dxRaw * invDistRaw : u.dirX;
      const toPlayerZ = distRaw > 1e-4 ? dzRaw * invDistRaw : u.dirZ;

      // Compute intercept goal with flanking offset so multiple cruisers box in instead of stacking
      const leadT = isPlayerOnFootOrSlow ? 0.0 : Math.min(0.85, distRaw / 42.0);
      let gx = px + pvx * leadT;
      let gz = pz + pvz * leadT;
      if (isPlayerOnFootOrSlow) {
        // Flanking arrest stop arc around on-foot player (4.85..5.85m stand-off, strictly >= 4.05m!)
        const rightX = -toPlayerZ;
        const rightZ = toPlayerX;
        const flankArcR = 4.85 + (k >> 1) * 1.0;
        const latBlend = distRaw > 6.5 ? 1.0 : Math.max(0.0, (distRaw - flankArcR) / (6.5 - flankArcR));
        gx = px - toPlayerX * flankArcR + rightX * u.flankSign * (2.4 + (k & 1) * 1.0) * latBlend;
        gz = pz - toPlayerZ * flankArcR + rightZ * u.flankSign * (2.4 + (k & 1) * 1.0) * latBlend;
      } else if (distRaw > 8.0) {
        const rightX = pSpd > 1.0 ? -pvz / pSpd : -u.dirZ;
        const rightZ = pSpd > 1.0 ? pvx / pSpd : u.dirX;
        gx += rightX * u.flankSign * u.flankDist;
        gz += rightZ * u.flankSign * u.flankDist;
      }

      let desX = gx - u.x;
      let desZ = gz - u.z;
      let desLen = Math.hypot(desX, desZ);
      if (desLen > 1e-4) {
        desX /= desLen;
        desZ /= desLen;
      } else {
        desX = toPlayerX;
        desZ = toPlayerZ;
      }

      // Proactive building-wall look-ahead whisker (4.4m ahead) so cruisers steer around blocks smoothly!
      if (buildingCollider && dt > 0 && distRaw > PURSUIT_ONFOOT_STANDOFF + 1.0) {
        const probeDist = Math.min(4.6, Math.max(2.6, u.speed * 0.28));
        const probeHit = queryPursuitWall(u.x + u.dirX * probeDist, u.z + u.dirZ * probeDist, PURSUIT_WALL_RADIUS, u.y);
        if (probeHit) {
          const keepPrev = u.wallAvoidTimer > 0.15;
          const tan = chooseWallTangentToward(
            probeHit.nx,
            probeHit.nz,
            toPlayerX,
            toPlayerZ,
            u.flankSign,
            u.wallSlideX,
            u.wallSlideZ,
            keepPrev
          );
          // Slight outward normal bias (22%) keeps fender cleanly off building facade while rounding corner
          const sx = tan.x * 0.96 + probeHit.nx * 0.28;
          const sz = tan.z * 0.96 + probeHit.nz * 0.28;
          const sLen = Math.hypot(sx, sz) || 1.0;
          u.wallSlideX = sx / sLen;
          u.wallSlideZ = sz / sLen;
          u.wallAvoidTimer = Math.max(u.wallAvoidTimer, 0.85);
        }
      }

      // Apply active tangential wall-avoidance steering around Manhattan building blocks
      if (u.wallAvoidTimer > 0) {
        u.wallAvoidTimer = Math.max(0.0, u.wallAvoidTimer - dt);
        // If direct path toward player is clear again after rounding corner, release wall detour early
        if (u.wallAvoidTimer < 0.55 && buildingCollider) {
          const directHit = queryPursuitWall(u.x + toPlayerX * 4.2, u.z + toPlayerZ * 4.2, PURSUIT_WALL_RADIUS + 0.15, u.y);
          if (!directHit) {
            u.wallAvoidTimer = Math.max(0.0, u.wallAvoidTimer - dt * 2.5);
          }
        }
        const avoidWeight = u.wallAvoidTimer > 0.25 ? 0.92 : u.wallAvoidTimer / 0.25;
        desX = desX * (1.0 - avoidWeight) + u.wallSlideX * avoidWeight;
        desZ = desZ * (1.0 - avoidWeight) + u.wallSlideZ * avoidWeight;
      }

      // Soft inter-cruiser separation (>= 6.5m) so NYPD interceptors fan out cleanly
      for (let j = 0; j < activePursuitCount; j++) {
        if (j === k) continue;
        const o = pursuitUnits[j];
        if (!o.active) continue;
        const sx = u.x - o.x;
        const sz = u.z - o.z;
        const sd2 = sx * sx + sz * sz;
        if (sd2 > 1e-4 && sd2 < 42.25) {
          const sd = Math.sqrt(sd2);
          const w = (6.5 - sd) / 6.5;
          desX += (sx / sd) * w * 1.35;
          desZ += (sz / sd) * w * 1.35;
        }
      }
      const nLen = Math.hypot(desX, desZ);
      if (nLen > 1e-4) {
        desX /= nLen;
        desZ /= nLen;
      }

      // Smooth steering toward intercept / wall-avoidance vector (faster turn authority while skirting walls)
      const desiredYaw = Math.atan2(desX, desZ);
      let dYaw = (desiredYaw - u.yaw) % (Math.PI * 2.0);
      if (dYaw > Math.PI) dYaw -= Math.PI * 2.0;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2.0;
      const effSteerRate = u.wallAvoidTimer > 0 ? steerRate * 1.65 : steerRate;
      const maxTurn = effSteerRate * dt;
      if (dYaw > maxTurn) dYaw = maxTurn;
      else if (dYaw < -maxTurn) dYaw = -maxTurn;
      u.yaw += dYaw;
      u.dirX = Math.sin(u.yaw);
      u.dirZ = Math.cos(u.yaw);

      // Speed profile:
      //  - On foot / slow player (< 3 m/s or isOnFoot): smooth progressive halt at >= 4.05m stand-off!
      //  - Driving chase: realistic, escapable pursuit strictly capped at topSpeed (13.0..19.0 m/s)!
      let targetSpd = topSpeed;
      if (u.wallAvoidTimer > 0) targetSpd = Math.min(targetSpd, Math.min(topSpeed, 12.5));
      if (Math.abs(dYaw) > 0.35) targetSpd *= 0.72;

      if (isPlayerOnFootOrSlow) {
        const stopRadius = 4.85 + (k >> 1) * 1.0; // Comfortably above 4.05m hard stand-off!
        if (distRaw <= stopRadius + 0.15) {
          targetSpd = 0.0;
        } else if (distRaw < 18.0) {
          const brakeCap = (distRaw - stopRadius) * 1.35;
          if (brakeCap < targetSpd) targetSpd = brakeCap;
        }
      } else if (distRaw < 6.0) {
        targetSpd = Math.min(topSpeed, Math.max(4.5, pSpd * 1.02 + 1.2));
      }
      if (targetSpd > topSpeed) targetSpd = topSpeed;

      if (targetSpd >= u.speed) {
        // Realistic NYPD cruiser acceleration capped cleanly at 6.5 m/s²
        u.speed = Math.min(targetSpd, u.speed + PURSUIT_ACCEL_MPS2 * dt);
      } else {
        const brakeDecel = isPlayerOnFootOrSlow
          ? Math.max(14.5, (u.speed - targetSpd) * 9.5)
          : Math.max(10.0, (u.speed - targetSpd) * 6.0);
        u.speed = Math.max(targetSpd, u.speed - brakeDecel * dt);
      }
      if (u.speed > topSpeed) u.speed = topSpeed;
      if (isPlayerOnFootOrSlow && distRaw <= 4.35 && u.speed < 0.35) {
        u.speed = 0.0;
      }
      u.vx = u.dirX * u.speed;
      u.vz = u.dirZ * u.speed;

      // Advance position
      let nextX = u.x + u.vx * dt;
      let nextZ = u.z + u.vz * dt;

      // 1) Solid Building-Wall Collision Resolution (0 skyscraper penetrations!)
      let hitWallThisStep = false;
      if (buildingCollider) {
        for (let iter = 0; iter < 3; iter++) {
          const wHit = queryPursuitWall(nextX, nextZ, PURSUIT_WALL_RADIUS, u.y);
          if (!wHit) break;
          hitWallThisStep = true;
          // Slide strictly out to resolved wall-clear coordinate (+ 0.015m epsilon along normal)
          nextX = wHit.x + wHit.nx * 0.015;
          nextZ = wHit.z + wHit.nz * 0.015;

          const keepPrev = u.wallAvoidTimer > 0.2;
          const tan = chooseWallTangentToward(
            wHit.nx,
            wHit.nz,
            toPlayerX,
            toPlayerZ,
            u.flankSign,
            u.wallSlideX,
            u.wallSlideZ,
            keepPrev
          );
          u.wallSlideX = tan.x;
          u.wallSlideZ = tan.z;
          u.wallAvoidTimer = 1.15;

          // Remove inward normal velocity component & turn smoothly along the wall tangent
          const vDotN = u.vx * wHit.nx + u.vz * wHit.nz;
          if (vDotN < 0) {
            u.vx -= wHit.nx * vDotN;
            u.vz -= wHit.nz * vDotN;
          }
          const tangYaw = Math.atan2(tan.x, tan.z);
          let tdYaw = (tangYaw - u.yaw) % (Math.PI * 2.0);
          if (tdYaw > Math.PI) tdYaw -= Math.PI * 2.0;
          if (tdYaw < -Math.PI) tdYaw += Math.PI * 2.0;
          const snapTurn = Math.min(Math.abs(tdYaw), steerRate * dt * 2.5);
          u.yaw += tdYaw >= 0 ? snapTurn : -snapTurn;
          u.dirX = Math.sin(u.yaw);
          u.dirZ = Math.cos(u.yaw);
          u.speed = Math.min(Math.hypot(u.vx, u.vz) * 0.9, Math.min(topSpeed, 12.0));
          u.vx = u.dirX * u.speed;
          u.vz = u.dirZ * u.speed;
        }
      }

      if (hitWallThisStep && u.speed < 1.2) {
        u.wallStuckTimer += dt;
        if (u.wallStuckTimer > 3.5) {
          if (pSpd > 7.0 || distRaw > 105.0) {
            // Player is pulling away — NEVER teleport stuck cruiser behind them!
            u.lostVisual = true;
            u.lostVisualTimer = 0.0;
            continue;
          }
          // Gentle local unstick turn (no teleport loop!)
          u.yaw += u.flankSign * 1.15;
          u.dirX = Math.sin(u.yaw);
          u.dirZ = Math.cos(u.yaw);
          u.wallStuckTimer = 0.0;
          u.wallAvoidTimer = 1.2;
        }
      } else {
        u.wallStuckTimer = Math.max(0.0, u.wallStuckTimer - dt);
      }

      // 2) Enforce >= 4.0m stand-off around player when on foot / slow (and >= 3.8m soft ramming guard when driving!)
      const nxToP = nextX - px;
      const nzToP = nextZ - pz;
      const nDist = Math.hypot(nxToP, nzToP);
      const minStandOff = isPlayerOnFootOrSlow ? PURSUIT_ONFOOT_STANDOFF : 3.8;
      if (nDist < minStandOff) {
        if (nDist > 1e-4) {
          nextX = px + (nxToP / nDist) * minStandOff;
          nextZ = pz + (nzToP / nDist) * minStandOff;
        } else {
          nextX = px - u.dirX * minStandOff;
          nextZ = pz - u.dirZ * minStandOff;
        }
        u.speed = isPlayerOnFootOrSlow ? 0.0 : u.speed * 0.62;
        u.vx = u.dirX * u.speed;
        u.vz = u.dirZ * u.speed;

        // Re-verify building clearance if player stand-off push approached a nearby facade!
        if (buildingCollider) {
          const wHit2 = queryPursuitWall(nextX, nextZ, PURSUIT_WALL_RADIUS, u.y);
          if (wHit2) {
            nextX = wHit2.x + wHit2.nx * 0.015;
            nextZ = wHit2.z + wHit2.nz * 0.015;
            // If still inside player stand-off, slide tangentially along wall away from player
            const rpx = nextX - px;
            const rpz = nextZ - pz;
            if (rpx * rpx + rpz * rpz < minStandOff * minStandOff) {
              const t1x = -wHit2.nz, t1z = wHit2.nx;
              const signAway = rpx * t1x + rpz * t1z >= 0 ? 1 : -1;
              const need = minStandOff - Math.hypot(rpx, rpz) + 0.1;
              nextX += t1x * signAway * need;
              nextZ += t1z * signAway * need;
              const wHit3 = queryPursuitWall(nextX, nextZ, PURSUIT_WALL_RADIUS, u.y);
              if (wHit3) {
                nextX = wHit3.x + wHit3.nx * 0.015;
                nextZ = wHit3.z + wHit3.nz * 0.015;
              }
            }
          }
        }
      }

      // When halted in on-foot arrest stand-off, keep cruiser angled cleanly toward player
      if (isPlayerOnFootOrSlow && u.speed < 0.25 && distRaw <= 7.5 && distRaw > 1e-4) {
        const faceYaw = Math.atan2(px - nextX, pz - nextZ);
        let fdYaw = (faceYaw - u.yaw) % (Math.PI * 2.0);
        if (fdYaw > Math.PI) fdYaw -= Math.PI * 2.0;
        if (fdYaw < -Math.PI) fdYaw += Math.PI * 2.0;
        const fTurn = Math.min(Math.abs(fdYaw), dt * 2.4);
        u.yaw += fdYaw >= 0 ? fTurn : -fTurn;
        u.dirX = Math.sin(u.yaw);
        u.dirZ = Math.cos(u.yaw);
      }

      u.x = nextX;
      u.z = nextZ;

      const fX = u.x + u.dirX * u.halfLen;
      const fZ = u.z + u.dirZ * u.halfLen;
      const rX = u.x - u.dirX * u.halfLen;
      const rZ = u.z - u.dirZ * u.halfLen;
      const yF = safeSampleTerrain(fX, fZ) + ROAD_SURFACE_Y_OFFSET;
      const yR = safeSampleTerrain(rX, rZ) + ROAD_SURFACE_Y_OFFSET;
      u.y = 0.5 * (yF + yR);
      const rawSlope = -(yF - yR) / (u.halfLen * 2.0);
      u.pitch = rawSlope < -0.22 ? -0.22 : rawSlope > 0.22 ? 0.22 : rawSlope;

      const finalDist = Math.hypot(u.x - px, u.z - pz);
      u.distToPlayer = finalDist;
      if (finalDist < minD) minD = finalDist;
    }

    nearestSirenDist = minD;
    syncPursuitInstances();
  }

  /**
   * Activates calm escapable NYPD Pursuit Cruisers (MAX 2 units ever: 1★–2★ -> 1 unit, 3★–5★ -> 2 units; 0 idle DCs when `stars === 0`!).
   */
  function setWantedLevel(stars, playerPos = null, playerVel = null, extra = null) {
    const rawStars = typeof stars === "object" && stars !== null ? stars.wantedStars : stars;
    const s = Number.isFinite(rawStars) ? Math.max(0, Math.min(5, Math.round(rawStars))) : 0;
    const prevStars = wantedStars;
    const escalated = s > prevStars;
    wantedStars = s;
    activePursuitCount = s >= 3 ? Math.min(MAX_PURSUIT_UNITS, 2) : s >= 1 ? 1 : 0;

    if (playerPos) {
      const px = Number.isFinite(playerPos.x) ? playerPos.x : Array.isArray(playerPos) ? playerPos[0] : NaN;
      const py = Number.isFinite(playerPos.y) ? playerPos.y : Array.isArray(playerPos) ? playerPos[1] : NaN;
      const pz = Number.isFinite(playerPos.z) ? playerPos.z : Array.isArray(playerPos) ? playerPos[2] : NaN;
      if (Number.isFinite(px) && Number.isFinite(pz)) {
        pursuitTarget.hasTarget = true;
        pursuitTarget.x = px;
        pursuitTarget.y = Number.isFinite(py) ? py : safeSampleTerrain(px, pz) + ROAD_SURFACE_Y_OFFSET;
        pursuitTarget.z = pz;
      }
    }
    if (playerVel) {
      const vx = Number.isFinite(playerVel.x) ? playerVel.x : Number.isFinite(playerVel.vx) ? playerVel.vx : Array.isArray(playerVel) ? playerVel[0] : 0;
      const vz = Number.isFinite(playerVel.z) ? playerVel.z : Number.isFinite(playerVel.vz) ? playerVel.vz : Array.isArray(playerVel) ? playerVel[2] : 0;
      pursuitTarget.vx = Number.isFinite(vx) ? vx : 0;
      pursuitTarget.vz = Number.isFinite(vz) ? vz : 0;
    }
    if (typeof extra === "boolean") {
      pursuitTarget.isOnFoot = extra;
    } else if (extra && typeof extra === "object" && typeof extra.isOnFoot === "boolean") {
      pursuitTarget.isOnFoot = extra.isOnFoot;
    } else if (playerPos && typeof playerPos.isOnFoot === "boolean") {
      pursuitTarget.isOnFoot = playerPos.isOnFoot;
    } else if (playerVel && typeof playerVel.isOnFoot === "boolean") {
      pursuitTarget.isOnFoot = playerVel.isOnFoot;
    } else if (playerPos) {
      pursuitTarget.isOnFoot = false;
    }

    const baseX = pursuitTarget.hasTarget ? pursuitTarget.x : _playerCar.active ? _playerCar.x : 0;
    const baseZ = pursuitTarget.hasTarget ? pursuitTarget.z : _playerCar.active ? _playerCar.z : 0;

    let minD = Infinity;
    for (let k = 0; k < MAX_PURSUIT_UNITS; k++) {
      const u = pursuitUnits[k];
      if (k < activePursuitCount) {
        if (prevStars === 0 && s > 0) {
          // Fresh wanted chase: clear stale lostVisual / disabled state
          u.lostVisual = false;
          u.lostVisualTimer = 0.0;
          u.disabledTimer = 0.0;
          u.hp = u.maxHp;
        } else if (escalated && u.lostVisual && u.disabledTimer <= 0) {
          // Player escalated wanted stars with a new crime: allow backup slot to engage
          u.lostVisual = false;
          u.lostVisualTimer = 0.0;
        }

        if (!u.active && !u.lostVisual && u.disabledTimer <= 0) {
          spawnPursuitUnitAt(u, baseX, baseZ, k);
        } else if (u.active && !u.lostVisual && u.disabledTimer <= 0) {
          u.distToPlayer = Math.hypot(u.x - baseX, u.z - baseZ);
        } else {
          u.distToPlayer = Infinity;
        }
        if (u.active && !u.lostVisual && u.disabledTimer <= 0 && u.distToPlayer < minD) {
          minD = u.distToPlayer;
        }
      } else {
        u.active = false;
        u.lostVisual = false;
        u.lostVisualTimer = 0.0;
        u.disabledTimer = 0.0;
        u.hp = u.maxHp;
        u.distToPlayer = Infinity;
      }
    }
    nearestSirenDist = activePursuitCount > 0 ? minD : Infinity;
    syncPursuitInstances();
    return activePursuitCount;
  }

  /**
   * Returns active NYPD Pursuit Cruiser blips `[{ x, z, yaw, dist }]` for the 2.5D GTA Radar (0 GC!).
   */
  function getPursuitBlips() {
    let n = 0;
    for (let k = 0; k < activePursuitCount; k++) {
      const u = pursuitUnits[k];
      if (!u.active || u.lostVisual || u.disabledTimer > 0) continue;
      const b = _pursuitBlipPool[n];
      b.x = u.x;
      b.z = u.z;
      b.yaw = u.yaw;
      b.dist = u.distToPlayer;
      _pursuitBlipsOut[n++] = b;
    }
    if (_pursuitBlipsOut.length !== n) _pursuitBlipsOut.length = n;
    return _pursuitBlipsOut;
  }

  function getPursuitTelemetry() {
    return {
      wantedStars,
      activeCount: activePursuitCount,
      nearestSirenDist,
      drawCalls: (pursuitBodyMesh.visible ? 1 : 0) + (pursuitLightbarMesh.visible ? 1 : 0),
    };
  }

  const _warmPursuitDir = new THREE.Vector3(0, 0, -1);
  function setWarmup(active, camera = null) {
    const on = !!active;
    pursuitWarmupActive = on;
    if (on) {
      let wx = 0, wy = 10, wz = -15;
      if (camera && camera.position) {
        if (typeof camera.getWorldDirection === "function") {
          camera.getWorldDirection(_warmPursuitDir);
        } else {
          _warmPursuitDir.set(0, 0, -1);
        }
        wx = camera.position.x + _warmPursuitDir.x * 16.0;
        wy = camera.position.y + _warmPursuitDir.y * 16.0;
        wz = camera.position.z + _warmPursuitDir.z * 16.0;
      }
      const bArr = pursuitBodyMesh.instanceMatrix.array;
      const lArr = pursuitLightbarMesh.instanceMatrix.array;
      for (const arr of [bArr, lArr]) {
        arr[0] = 0.02; arr[1] = 0; arr[2] = 0; arr[3] = 0;
        arr[4] = 0; arr[5] = 0.02; arr[6] = 0; arr[7] = 0;
        arr[8] = 0; arr[9] = 0; arr[10] = 0.02; arr[11] = 0;
        arr[12] = wx; arr[13] = wy; arr[14] = wz; arr[15] = 1;
      }
      pursuitGroup.visible = true;
      pursuitBodyMesh.count = 1;
      pursuitLightbarMesh.count = 1;
      pursuitBodyMesh.visible = true;
      pursuitLightbarMesh.visible = true;
      pursuitBodyMesh.instanceMatrix.needsUpdate = true;
      pursuitLightbarMesh.instanceMatrix.needsUpdate = true;
    } else {
      syncPursuitInstances();
    }
  }

  // ---------- 7. Ride-Taxi Camera Hook State (0 per-frame GC allocations!) ----------
  let rideTaxiId = -1;
  let rideSwitchCount = 0;
  const rideVisited = new Set();
  let rideInitialized = false;
  let rideSmoothX = 0;
  let rideSmoothY = 0;
  let rideSmoothZ = 0;
  let rideSmoothDirX = 0;
  let rideSmoothDirZ = 1;
  let rideSmoothPitch = 0;
  let lastRidePollTime = -999;

  function snapRideCameraToTaxi(tv) {
    if (!tv) return;
    rideSmoothX = tv.x + tv.dirX * 0.65;
    rideSmoothZ = tv.z + tv.dirZ * 0.65;
    rideSmoothY = tv.y + 2.02;
    rideSmoothDirX = tv.dirX;
    rideSmoothDirZ = tv.dirZ;
    rideSmoothPitch = tv.pitch;
    rideInitialized = true;
  }

  function pickRideTaxi(excludeId = -1) {
    if (vehicles.length === 0) {
      rideTaxiId = -1;
      return -1;
    }
    if (rideVisited.size > 24) rideVisited.clear();
    rideSwitchCount++;

    let bestId = -1;
    let bestScore = -1e9;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.subType !== "taxi") continue;
      if (v.id === excludeId && vehicles.length > 1) continue;

      const edge = graph.edges[v.inTurn ? v.turnToEdgeId : v.edgeId];
      let score = 0;
      if (isMidtownSuperCore(v.x, v.z)) score += 120;
      else if (isMidtownWide(v.x, v.z)) score += 48;
      else if (isFidiCore(v.x, v.z)) score += 32;

      if (edge) {
        if (edge.isMajor && edge.axis === 0) score += 55;
        else if (edge.isMajor) score += 28;
        if (edge.numLanes >= 2) score += 30;
      }

      if (v.speed > 5.0) score += 36;
      else if (v.speed > 1.5) score += 18;
      else if (!v.stoppedForRed) score += 8;

      if (!rideVisited.has(v.id)) score += 85;
      score += hashSeed(v.id * 31 + rideSwitchCount * 17) * 10.0;

      if (score > bestScore) {
        bestScore = score;
        bestId = v.id;
      }
    }

    if (bestId < 0) bestId = vehicles[0].id;
    rideTaxiId = bestId;
    rideVisited.add(bestId);
    snapRideCameraToTaxi(vehicles[bestId]);
    return bestId;
  }

  function nextRideTaxi() {
    return pickRideTaxi(rideTaxiId);
  }

  function updateRideTaxiSpring(dt) {
    if (rideTaxiId < 0 || rideTaxiId >= vehicles.length) return;
    const tv = vehicles[rideTaxiId];
    if (!rideInitialized) {
      snapRideCameraToTaxi(tv);
      return;
    }
    if (dt <= 0) return;

    const tx = tv.x + tv.dirX * 0.65;
    const tz = tv.z + tv.dirZ * 0.65;
    const ty = tv.y + 2.02;

    const posAlpha = 1.0 - Math.exp(-18.0 * dt);
    const dirAlpha = 1.0 - Math.exp(-6.5 * dt);

    rideSmoothX += (tx - rideSmoothX) * posAlpha;
    rideSmoothY += (ty - rideSmoothY) * posAlpha;
    rideSmoothZ += (tz - rideSmoothZ) * posAlpha;

    rideSmoothDirX += (tv.dirX - rideSmoothDirX) * dirAlpha;
    rideSmoothDirZ += (tv.dirZ - rideSmoothDirZ) * dirAlpha;
    const dLen = Math.hypot(rideSmoothDirX, rideSmoothDirZ);
    if (dLen > 1e-4) {
      rideSmoothDirX /= dLen;
      rideSmoothDirZ /= dLen;
    } else {
      rideSmoothDirX = tv.dirX;
      rideSmoothDirZ = tv.dirZ;
    }
    rideSmoothPitch += (tv.pitch - rideSmoothPitch) * dirAlpha;
  }

  function getRideTaxiPose(outPos, outLookAt, outSpeedInfo) {
    lastRidePollTime = internalSimTime;
    if (rideTaxiId < 0 || rideTaxiId >= vehicles.length) {
      pickRideTaxi(-1);
    }
    const tv = vehicles[rideTaxiId];
    if (!tv) return false;
    if (!rideInitialized) snapRideCameraToTaxi(tv);

    if (outPos) {
      outPos.set(rideSmoothX, rideSmoothY, rideSmoothZ);
    }
    if (outLookAt) {
      const lx = rideSmoothX + rideSmoothDirX * 26.0;
      const lz = rideSmoothZ + rideSmoothDirZ * 26.0;
      const tvEdge = graph.edges[tv.inTurn ? tv.turnToEdgeId : tv.edgeId];
      const tvElevated = Boolean(
        tv.inTurn
          ? Number.isFinite(tv.turn.y0) || Number.isFinite(tv.turn.y2)
          : tvEdge && tvEdge.lanes[tv.laneIdx]?.ptsY
      );
      const lookGraphY = tvElevated ? rideSmoothY - 2.02 : NaN;
      const ly = sampleVehicleRoadY(lx, lz, rideSmoothY - 2.02, lookGraphY) + 2.00 - rideSmoothPitch * 12.0;
      outLookAt.set(lx, ly, lz);
    }
    if (outSpeedInfo) {
      const edge = graph.edges[tv.inTurn ? tv.turnToEdgeId : tv.edgeId];
      const sigState =
        typeof getTrafficSignalState === "function"
          ? getTrafficSignalState(lastSigTime)
          : fallbackSignalState(lastSigTime);
      const axisSig = edge && edge.axis === 1 ? sigState.crossState : sigState.aveState;
      outSpeedInfo.speedKmh = Math.round(tv.speed * 3.6);
      outSpeedInfo.isBraking = !!tv.isBraking;
      outSpeedInfo.signalState = axisSig;
      outSpeedInfo.stoppedForRed = !!tv.stoppedForRed;
      outSpeedInfo.taxiId = tv.id;
    }
    return true;
  }

  /**
   * Check whether vehicle `v` attempting to enter `edge.toNode` conflicts with an active
   * or newly-claimed turner `tv` inside the same intersection node.
   */
  function isNodeTurnCompatible(v, edge, upcomingSharpTurn, tv) {
    const tvFromId = tv.inTurn ? tv.turnFromEdgeId : tv.edgeId;
    const tvFromLane = tv.inTurn ? tv.turnFromLaneIdx : tv.laneIdx;
    const tvToId = tv.inTurn ? tv.turnToEdgeId : tv.nextEdgeId;
    const tvToLane = tv.inTurn ? tv.turnToLaneIdx : tv.nextLaneIdx;
    const tvSharp = tv.inTurn ? tv.turn.isSharp : false;

    // 1) Parallel multi-lane straight flow from the SAME one-way avenue into matching separate lanes!
    if (
      !upcomingSharpTurn &&
      !tvSharp &&
      tvFromId === v.edgeId &&
      tvFromLane !== v.laneIdx &&
      tvToId === v.nextEdgeId &&
      tvToLane !== v.nextLaneIdx
    ) {
      return true;
    }

    // 2) Opposing straight-through flow on separate sides of a two-way avenue!
    if (!upcomingSharpTurn && !tvSharp && tvFromId !== v.edgeId && tvToId !== v.nextEdgeId) {
      const tvFrom = graph.edges[tvFromId];
      if (tvFrom && edge.toNode === tvFrom.toNode) {
        const dot = edge.endDirX * tvFrom.endDirX + edge.endDirZ * tvFrom.endDirZ;
        if (dot < -0.84) {
          // Verify opposing lanes have safe physical lateral separation
          const sep = Math.abs(edge.lanes[v.laneIdx].offset + tvFrom.lanes[tvFromLane].offset);
          if (sep >= v.halfWidth + tv.halfWidth + 1.0) return true;
        }
      }
    }

    return false;
  }

  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  const dayWinCol = new THREE.Color(0x1e2c3b);
  const nightWinCol = new THREE.Color(0xffe7ad);

  let internalSimTime = 0;
  let lastSigTime = 0;

  function rebuildSpatialGridAndLanes() {
    for (let i = 0; i < occupiedLaneKeys.length; i++) {
      laneVehicles[occupiedLaneKeys[i]].length = 0;
    }
    occupiedLaneKeys.length = 0;
    for (let i = 0; i < occupiedIncomingKeys.length; i++) {
      laneIncomingTurn[occupiedIncomingKeys[i]].length = 0;
    }
    occupiedIncomingKeys.length = 0;
    for (let i = 0; i < occupiedNodeTurnIds.length; i++) {
      nodeTurningVehicles[occupiedNodeTurnIds[i]].length = 0;
    }
    occupiedNodeTurnIds.length = 0;
    for (let i = 0; i < occupiedNodeClaimIds.length; i++) {
      nodeClaimedThisTick[occupiedNodeClaimIds[i]].length = 0;
    }
    occupiedNodeClaimIds.length = 0;
    cellHead.fill(-1);

    const vCount = vehicles.length;
    for (let i = 0; i < vCount; i++) {
      const v = vehicles[i];
      const vx0 = v.x;
      const vz0 = v.z;
      vxArr[i] = vx0;
      vyArr[i] = v.y;
      vzArr[i] = vz0;
      vdxArr[i] = v.dirX;
      vdzArr[i] = v.dirZ;
      vspdArr[i] = v.speed;
      vLaneArr[i] = v.laneKey;
      vTurnArr[i] = v.inTurn ? 1 : 0;

      if (!v.inTurn) {
        const list = laneVehicles[v.laneKey];
        if (list.length === 0) occupiedLaneKeys.push(v.laneKey);
        list.push(v);
      } else {
        const inc = laneIncomingTurn[v.turnToLaneKey];
        if (inc.length === 0) occupiedIncomingKeys.push(v.turnToLaneKey);
        inc.push(v);
        if (v.turnNodeId >= 0) {
          const nt = nodeTurningVehicles[v.turnNodeId];
          if (nt.length === 0) occupiedNodeTurnIds.push(v.turnNodeId);
          nt.push(v);
        }
      }

      const cx = Math.floor(vx0 * INV_CELL);
      const cz = Math.floor(vz0 * INV_CELL);
      const h = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & GRID_HASH_MASK;
      vehNext[i] = cellHead[h];
      cellHead[h] = i;
    }

    // Inline insertion sort per active lane (0 allocations!)
    for (let i = 0; i < occupiedLaneKeys.length; i++) {
      const list = laneVehicles[occupiedLaneKeys[i]];
      const n = list.length;
      for (let a = 1; a < n; a++) {
        const key = list[a];
        const ks = key.s;
        let b = a - 1;
        while (b >= 0 && list[b].s > ks) {
          list[b + 1] = list[b];
          b--;
        }
        list[b + 1] = key;
      }
      for (let r = 0; r < n; r++) {
        laneRank[list[r].id] = r;
      }
    }
  }

  const _stepPairOut = { accel: 0, maxDs: Infinity };

  function scanSpatialClearance(i, v, v0, accelIn, maxDsIn) {
    let accel = accelIn;
    let maxDs = maxDsIn;
    let cCount = 0;
    const cBase = i * CLOSE_CAP;

    const vx = vxArr[i];
    const vy = vyArr[i];
    const vz = vzArr[i];
    const vdx = vdxArr[i];
    const vdz = vdzArr[i];
    const vRightX = -vdz;
    const vRightZ = vdx;
    const vHL = vhlArr[i];
    const vHW = vhwArr[i];
    const vInTurn = vTurnArr[i] !== 0;
    const vLaneKey = vLaneArr[i];
    const vcx = Math.floor(vx * INV_CELL);
    const vcz = Math.floor(vz * INV_CELL);

    for (let ox = -1; ox <= 1; ox++) {
      const hx = Math.imul(vcx + ox, 73856093);
      for (let oz = -1; oz <= 1; oz++) {
        let uIdx = cellHead[(hx ^ Math.imul(vcz + oz, 19349663)) & GRID_HASH_MASK];
        while (uIdx !== -1) {
          const curUIdx = uIdx;
          uIdx = vehNext[uIdx];
          if (curUIdx === i) continue;

          // Multi-level viaduct separation: upper-deck traffic never yields/collides with surface cars underneath!
          const dyLevel = vyArr[curUIdx] - vy;
          if (dyLevel > 3.2 || dyLevel < -3.2) continue;

          const dx = vxArr[curUIdx] - vx;
          const dz = vzArr[curUIdx] - vz;
          const d2 = dx * dx + dz * dz;
          const uHL = vhlArr[curUIdx];
          const sumHL = vHL + uHL;
          const searchR = sumHL + 14.5;
          if (d2 > searchR * searchR) continue;

          const closeR = sumHL + 3.8;
          if (d2 < closeR * closeR && cCount < CLOSE_CAP) {
            closeIds[cBase + cCount++] = curUIdx;
          }

          const uInTurn = vTurnArr[curUIdx] !== 0;
          if (!vInTurn && !uInTurn && vLaneKey === vLaneArr[curUIdx]) continue;

          const fwd = dx * vdx + dz * vdz;
          if (fwd <= 0.10) continue;

          const latSigned = dx * vRightX + dz * vRightZ;
          const lat = latSigned < 0 ? -latSigned : latSigned;
          const udx = vdxArr[curUIdx];
          const udz = vdzArr[curUIdx];
          const uHW = vhwArr[curUIdx];
          const dirDot = vdx * udx + vdz * udz;

          const absCos = dirDot < 0 ? -dirDot : dirDot;
          const crossSin = vRightX * udx + vRightZ * udz;
          const absSin = crossSin < 0 ? -crossSin : crossSin;
          const uLatExtent = absSin * uHL + absCos * uHW;
          const uFwdExtent = absCos * uHL + absSin * uHW;

          if (!vInTurn && !uInTurn && absCos > 0.94 && lat >= vHW + uLatExtent + 0.32) {
            continue;
          }

          const uSpd = vspdArr[curUIdx];
          const directPath = lat < vHW + uLatExtent + 0.50;
          let predictiveCross = false;
          if (!directPath && absCos < 0.88 && uSpd > 0.5) {
            const uLatVel = (udx * vRightX + udz * vRightZ) * uSpd;
            if (latSigned * uLatVel < -0.1) {
              let ttc = fwd / (v.speed > 2.5 ? v.speed : 2.5);
              if (ttc < 0.1) ttc = 0.1;
              else if (ttc > 2.0) ttc = 2.0;
              const predLat = latSigned + uLatVel * ttc;
              if ((predLat < 0 ? -predLat : predLat) < vHW + uLatExtent + 0.90 || predLat * latSigned <= 0) {
                predictiveCross = true;
              }
            }
          }

          if (directPath || predictiveCross) {
            const gap2D = fwd - vHL - uFwdExtent;
            if (gap2D < 16.5) {
              const uFwdToV = -dx * udx - dz * udz;
              const uLatToV = Math.abs(dx * udz - dz * udx);
              const vInFrontOfU = uFwdToV > 0.25 && uLatToV < uHW + vHW + 0.55;

              const uWaitingOutsideMyTurn =
                vInTurn &&
                !uInTurn &&
                uSpd < 0.8 &&
                gap2D > 1.25 &&
                graph.edges[vehicles[curUIdx].edgeId].toNode === v.turnNodeId;

              const acuteDeadlockRelease =
                !uWaitingOutsideMyTurn &&
                v.stuckTimer > 4.5 &&
                uSpd < 0.3 &&
                gap2D > 1.25 &&
                !v.stoppedForRed &&
                i < curUIdx;

              const mustYield =
                uWaitingOutsideMyTurn || acuteDeadlockRelease
                  ? false
                  : directPath
                  ? true
                  : !vInFrontOfU || uSpd > v.speed + 0.5 || curUIdx < i;

              if (mustYield) {
                const vLeadProj = dirDot > 0 ? uSpd * dirDot : 0;
                const a2D = idmAccel(v, v0, gap2D, vLeadProj);
                if (a2D < accel) accel = a2D;
                const minBuf = directPath ? 2.55 : 2.95;
                const hardLimit = gap2D > minBuf ? gap2D - minBuf : 0;
                if (hardLimit < maxDs) maxDs = hardLimit;
              }
            }
          }
        }
      }
    }

    closeCounts[i] = cCount;
    _stepPairOut.accel = accel;
    _stepPairOut.maxDs = maxDs;
    return _stepPairOut;
  }

  function computeVehicleAccelerations(dt, aveState, crossState, cameraPos, cameraInsideRideTaxi) {
    const vCount = vehicles.length;
    const checkCam = cameraPos !== null && cameraPos !== undefined && !cameraInsideRideTaxi;
    const camX = checkCam ? cameraPos.x : 0;
    const camY = checkCam ? cameraPos.y : 1e9;
    const camZ = checkCam ? cameraPos.z : 0;

    for (let i = 0; i < vCount; i++) {
      const v = vehicles[i];
      v.stoppedForRed = false;
      v.stoppedForPlayer = false;

      if (v.knockTimer > 0 || v.recoverTimer > 0) {
        nextSpeeds[i] = 0;
        nextSteps[i] = 0;
        nextAccels[i] = -6.0;
        continue;
      }

      let v0;
      let accel;
      let maxDs = Infinity;

      if (!v.inTurn) {
        const edge = graph.edges[v.edgeId];
        const lane = edge.lanes[v.laneIdx];
        const nextEdge = graph.edges[v.nextEdgeId];
        const nextLane = nextEdge.lanes[v.nextLaneIdx] || nextEdge.lanes[0];
        const turnDot = lane.endDirX * nextLane.startDirX + lane.endDirZ * nextLane.startDirZ;
        const upcomingSharpTurn = turnDot < 0.72;

        v0 = edge.axis === 0 || edge.isMajor ? v.desiredAve : v.desiredCross;
        const distToTurn = lane.len - lane.exitTrim - v.s;
        if (upcomingSharpTurn && distToTurn < 20.0) {
          const blend = distToTurn <= 0 ? 0 : distToTurn / 20.0;
          v0 = v.cornerMax + (v0 - v.cornerMax) * blend;
        }

        if (v.speed <= v0) {
          const rf = v.speed / (v0 > 0.5 ? v0 : 0.5);
          const rf2 = rf * rf;
          accel = v.aMax * (1.0 - rf2 * rf2);
        } else {
          const dec = (v.speed - v0) * 1.8;
          accel = -(dec < v.bComf ? dec : v.bComf);
        }

        const list = laneVehicles[v.laneKey];
        const r = laneRank[v.id];
        if (r >= 0 && r + 1 < list.length) {
          const lead = list[r + 1];
          const gap = lead.s - lead.halfLen - (v.s + v.halfLen);
          const aLead = idmAccel(v, v0, gap, lead.speed);
          if (aLead < accel) accel = aLead;
          const allowed = lead.s - lead.halfLen - v.halfLen - MIN_GAP - v.s;
          if (allowed < maxDs) maxDs = allowed > 0 ? allowed : 0;
          if (lead.stoppedForRed && gap < 6.5 && v.speed < 1.8) v.stoppedForRed = true;
        } else {
          const incTurns = laneIncomingTurn[nextLane.laneKey];
          const estTurnArc = lane.exitTrim + nextLane.enterTrim > 2.0 ? lane.exitTrim + nextLane.enterTrim : 2.0;
          for (let j = 0; j < incTurns.length; j++) {
            const tv = incTurns[j];
            let gap;
            if (tv.turnFromEdgeId === v.edgeId && tv.turnFromLaneIdx === v.laneIdx) {
              gap = distToTurn + tv.turnS - tv.halfLen - v.halfLen;
            } else {
              gap = distToTurn + estTurnArc - (tv.turn.arcLen - tv.turnS) - tv.halfLen - v.halfLen;
            }
            const aT = idmAccel(v, v0, gap, tv.speed);
            if (aT < accel) accel = aT;
            const allowed = gap - MIN_GAP;
            if (allowed < maxDs) maxDs = allowed > 0 ? allowed : 0;
          }

          const nodeTurners = nodeTurningVehicles[edge.toNode];
          if (nodeTurners && nodeTurners.length > 0 && distToTurn < 24.0) {
            for (let j = 0; j < nodeTurners.length; j++) {
              const tv = nodeTurners[j];
              if (tv.turnFromEdgeId === v.edgeId && tv.turnFromLaneIdx === v.laneIdx) continue;
              if (isNodeTurnCompatible(v, edge, upcomingSharpTurn, tv)) continue;
              const boxGap = distToTurn - v.halfLen - 1.35 > 0 ? distToTurn - v.halfLen - 1.35 : 0;
              const aBox = idmAccel(v, v0, boxGap > 0.05 ? boxGap : 0.05, 0);
              if (aBox < accel) accel = aBox;
              if (boxGap < maxDs) maxDs = boxGap;
            }
          }

          const nextList = laneVehicles[nextLane.laneKey];
          if (nextList && nextList.length > 0) {
            const tailOnNext = nextList[0];
            const gapToNext = distToTurn + estTurnArc + (tailOnNext.s - nextLane.enterTrim) - tailOnNext.halfLen - v.halfLen;
            if (gapToNext < 44.0) {
              const aN = idmAccel(v, v0, gapToNext, tailOnNext.speed);
              if (aN < accel) accel = aN;
              const allowed = gapToNext - MIN_GAP;
              if (allowed < maxDs) maxDs = allowed > 0 ? allowed : 0;
            }
            const entryClear = tailOnNext.s - tailOnNext.halfLen - nextLane.enterTrim;
            if (entryClear < v.halfLen * 2.0 + MIN_GAP && tailOnNext.speed < 2.2) {
              const distToStopBar = lane.stopDist - (v.s + v.halfLen);
              if (distToStopBar >= -0.35 && distToStopBar < 26.0) {
                const aHold = idmAccel(v, v0, distToStopBar > 0.05 ? distToStopBar : 0.05, 0);
                if (aHold < accel) accel = aHold;
                const holdLim = distToStopBar > 0 ? distToStopBar : 0;
                if (holdLim < maxDs) maxDs = holdLim;
              }
            }
          }
        }

        // Synchronized 18s Manhattan Traffic Light Compliance (0 red-light runners!)
        if (edge.hasSignalAtTo) {
          const signal = edge.axis === 0 ? aveState : crossState;
          if (signal !== "green") {
            const distToStop = lane.stopDist - (v.s + v.halfLen);
            const canStopBehindLine = distToStop >= -0.05 || (distToStop >= -0.45 && v.speed < 2.2);
            if (canStopBehindLine && distToStop < 34.0) {
              const reqDecel = distToStop > 0.2 ? (v.speed * v.speed) / (2.0 * distToStop) : 99.0;
              const mustStop = signal === "red" || (signal === "amber" && reqDecel <= 6.8);
              if (mustStop) {
                const effGap = distToStop > 0.05 ? distToStop : 0.05;
                let aSig;
                if (effGap < 0.8 && v.speed < 2.5) {
                  aSig = -6.8;
                } else {
                  const desiredDecel = (v.speed * v.speed) / (2.0 * effGap > 0.5 ? 2.0 * effGap : 0.5);
                  const brakeA = -(desiredDecel * 1.15 < 9.2 ? desiredDecel * 1.15 : 9.2);
                  const idmA = idmAccel(v, v0, effGap + 2.4, 0);
                  aSig = idmA < brakeA ? idmA : brakeA;
                }
                if (aSig < accel) accel = aSig;
                const stopAllowance = distToStop > 0 ? distToStop : 0;
                if (stopAllowance < maxDs) maxDs = stopAllowance;
                if (distToStop < 3.0 && v.speed < 1.8) v.stoppedForRed = true;
              }
            }
          }
        }
      } else {
        const nextEdge = graph.edges[v.turnToEdgeId];
        const nextLane = nextEdge.lanes[v.turnToLaneIdx] || nextEdge.lanes[0];
        v0 = v.turn.isSharp ? v.cornerMax : nextEdge.axis === 0 || nextEdge.isMajor ? v.desiredAve : v.desiredCross;
        if (v.speed <= v0) {
          const rf = v.speed / (v0 > 0.5 ? v0 : 0.5);
          const rf2 = rf * rf;
          accel = v.aMax * (1.0 - rf2 * rf2);
        } else {
          const dec = (v.speed - v0) * 2.0;
          accel = -(dec < v.bComf ? dec : v.bComf);
        }

        const remTurn = v.turn.arcLen - v.turnS;
        const incTurns = laneIncomingTurn[v.turnToLaneKey];
        for (let j = 0; j < incTurns.length; j++) {
          const other = incTurns[j];
          if (other.id === v.id) continue;
          const otherRem = other.turn.arcLen - other.turnS;
          if (otherRem < remTurn - 0.01 || (Math.abs(otherRem - remTurn) <= 0.01 && other.id < v.id)) {
            const gap = remTurn - otherRem - other.halfLen - v.halfLen;
            const aO = idmAccel(v, v0, gap, other.speed);
            if (aO < accel) accel = aO;
            const lim = gap - MIN_GAP;
            if (lim < maxDs) maxDs = lim > 0 ? lim : 0;
          }
        }

        const nextList = laneVehicles[v.turnToLaneKey];
        if (nextList && nextList.length > 0) {
          const lead = nextList[0];
          const gap = remTurn + (lead.s - nextLane.enterTrim) - lead.halfLen - v.halfLen;
          if (gap < 36.0) {
            const aL = idmAccel(v, v0, gap, lead.speed);
            if (aL < accel) accel = aL;
            const lim = gap - MIN_GAP;
            if (lim < maxDs) maxDs = lim > 0 ? lim : 0;
          }
        }
      }

      const sp = scanSpatialClearance(i, v, v0, accel, maxDs);
      accel = sp.accel;
      maxDs = sp.maxDs;

      // Playable Car <-> AI Traffic Polite Braking & Yielding (within 22m ahead / crossing!)
      const pCarLive = _playerCar.active && _playerCar.ttl > 0;
      if (pCarLive) {
        const pdy = _playerCar.y - v.y;
        if (pdy >= -3.2 && pdy <= 3.2) {
          const pdx = _playerCar.x - v.x;
          const pdz = _playerCar.z - v.z;
          const pd2 = pdx * pdx + pdz * pdz;
          if (pd2 < 784.0) {
            const pFwd = pdx * v.dirX + pdz * v.dirZ;
            const pLat = Math.abs(-pdx * v.dirZ + pdz * v.dirX);
            const dirDot = v.dirX * _playerCar.dirX + v.dirZ * _playerCar.dirZ;
            const absCos = dirDot < 0 ? -dirDot : dirDot;
            const crossSin = -v.dirZ * _playerCar.dirX + v.dirX * _playerCar.dirZ;
            const absSin = crossSin < 0 ? -crossSin : crossSin;
            const pFwdExt = absCos * _playerCar.halfLen + absSin * _playerCar.halfWidth;
            const pLatExt = absSin * _playerCar.halfLen + absCos * _playerCar.halfWidth;

            const gapToPlayer = pFwd - v.halfLen - pFwdExt;
            const inAiCorridor = pFwd > -0.35 && gapToPlayer < 22.0 && pLat < v.halfWidth + pLatExt + 0.85;

            // Predictive cross-yield when AI is within 22m ahead of a moving player car
            const relVx = v.x - _playerCar.x;
            const relVz = v.z - _playerCar.z;
            const aheadOfPlayer = relVx * _playerCar.dirX + relVz * _playerCar.dirZ;
            const latToPlayer = Math.abs(-relVx * _playerCar.dirZ + relVz * _playerCar.dirX);
            const crossYield =
              !inAiCorridor &&
              _playerCar.speed > 1.5 &&
              aheadOfPlayer > 0.0 &&
              aheadOfPlayer < 22.0 &&
              latToPlayer < _playerCar.halfWidth + v.halfLen + 3.2 &&
              pFwd > -0.5 &&
              gapToPlayer < 16.0 &&
              absCos < 0.82;

            if (inAiCorridor || crossYield) {
              const effGap = gapToPlayer > 0.05 ? gapToPlayer : 0.05;
              const pLeadProj = dirDot > 0 ? Math.max(0, _playerCar.vx * v.dirX + _playerCar.vz * v.dirZ) : 0;
              let aPly = idmAccel(v, v0, effGap, pLeadProj);
              if (effGap < 6.5) {
                const brakeForce = -Math.min(9.6, (v.speed * v.speed) / Math.max(0.5, 2.0 * effGap) * 1.25 + 1.5);
                if (brakeForce < aPly) aPly = brakeForce;
              }
              if (aPly < accel) accel = aPly;
              const hardStop = gapToPlayer > 1.65 ? gapToPlayer - 1.65 : 0;
              if (hardStop < maxDs) maxDs = hardStop;
              if (gapToPlayer < 10.0) v.stoppedForPlayer = true;
            }
          }
        }
      }

      // Player / Camera Polite NYC Braking in Street Walk (skipped when riding inside Ride-Taxi or Driving Mode!)
      if (!pCarLive && checkCam && camY < v.y + 4.0) {
        const cdx = camX - v.x;
        const cdz = camZ - v.z;
        if (cdx * cdx + cdz * cdz < 256.0) {
          const cfwd = cdx * v.dirX + cdz * v.dirZ;
          const clat = Math.abs(-cdx * v.dirZ + cdz * v.dirX);
          if (cfwd > -0.3 && cfwd - v.halfLen < 12.0 && clat < v.halfWidth + 1.85) {
            const camGap = cfwd - v.halfLen - 2.2 > 0 ? cfwd - v.halfLen - 2.2 : 0;
            const aCam =
              camGap < 0.8
                ? -9.5
                : Math.min(idmAccel(v, v0, camGap, 0), (-(v.speed * v.speed) / (2.0 * camGap > 0.6 ? 2.0 * camGap : 0.6)) * 1.25);
            if (aCam < accel) accel = aCam;
            if (camGap < maxDs) maxDs = camGap;
            if (camGap < 3.5) v.stoppedForPlayer = true;
          }
        }
      }

      if (accel < -9.8) accel = -9.8;
      else if (accel > v.aMax) accel = v.aMax;

      let newSpeed = v.speed + accel * dt;
      if (newSpeed < 0) newSpeed = 0;
      let ds = v.speed * dt + 0.5 * accel * dt * dt;
      if (ds < 0) ds = 0;

      if (ds > maxDs) {
        ds = maxDs > 0 ? maxDs : 0;
        if (ds < 0.002) {
          newSpeed = 0;
          if (accel > -2.2) accel = -2.2;
        } else {
          const capV = ds / (dt > 1e-4 ? dt : 1e-4);
          if (newSpeed > capV) newSpeed = capV;
          if (accel > -1.6) accel = -1.6;
        }
      }

      nextSpeeds[i] = newSpeed;
      nextSteps[i] = ds;
      nextAccels[i] = accel;
    }
  }

  function commitVehicleAdvances(dt) {
    const vCount = vehicles.length;
    const glowStep = dt * 10.0 < 1.0 ? dt * 10.0 : 1.0;

    for (let i = 0; i < vCount; i++) {
      const v = vehicles[i];
      // 1) Mass-weighted GTA knockback / PIT-spin skid physics (+0 DCs, 0 GC!)
      if (v.knockTimer > 0) {
        v.knockTimer -= dt;
        v.x += v.knockVx * dt;
        v.z += v.knockVz * dt;
        const drag = Math.exp(-dt * 3.1);
        const spinDrag = Math.exp(-dt * 2.75);
        v.knockVx *= drag;
        v.knockVz *= drag;
        v.knockYaw += v.knockYawVel * dt;
        v.knockYawVel *= spinDrag;

        v.dirX = Math.sin(v.knockYaw);
        v.dirZ = Math.cos(v.knockYaw);
        v.speed = Math.hypot(v.knockVx, v.knockVz);
        v.isBraking = true;
        v.brakeGlow = 1.0;

        // Guardrail #2: surface AI cars ALWAYS stay grounded at terrain + 0.28m (never query elevated decks!)
        const fX = v.x + v.dirX * v.halfLen;
        const fZ = v.z + v.dirZ * v.halfLen;
        const rX = v.x - v.dirX * v.halfLen;
        const rZ = v.z - v.dirZ * v.halfLen;
        const graphYHint = v.knockElevated ? v.y : NaN;
        const yF = sampleVehicleRoadY(fX, fZ, v.y, graphYHint);
        const yR = sampleVehicleRoadY(rX, rZ, v.y, graphYHint);
        v.y = 0.5 * (yF + yR);
        const rawSlope = -(yF - yR) / (v.halfLen * 2.0);
        v.pitch = rawSlope < -0.22 ? -0.22 : rawSlope > 0.22 ? 0.22 : rawSlope;

        vxArr[i] = v.x;
        vyArr[i] = v.y;
        vzArr[i] = v.z;
        vdxArr[i] = v.dirX;
        vdzArr[i] = v.dirZ;
        vspdArr[i] = v.speed;

        if (v.knockTimer <= 0) {
          v.knockTimer = 0;
          v.knockVx = 0;
          v.knockVz = 0;
          v.knockYawVel = 0;
          v.recoverTimer = 0.75;
          v.recStartX = v.x;
          v.recStartZ = v.z;
          v.recStartDirX = v.dirX;
          v.recStartDirZ = v.dirZ;
        }
        continue;
      }

      // 2) Smooth 0.75s lane recovery after PIT-spin (zero snapping!)
      if (v.recoverTimer > 0) {
        v.recoverTimer -= dt;
        const tRaw = 1.0 - (v.recoverTimer > 0 ? v.recoverTimer / 0.75 : 0);
        const t = tRaw * tRaw * (3.0 - 2.0 * tRaw);
        if (v.inTurn) {
          evalTurnBezier(v.turn, v.turnS, tmpSample, sampleSurfaceRoadY);
        } else {
          const edge = graph.edges[v.edgeId];
          const lane = edge ? edge.lanes[v.laneIdx] || edge.lanes[0] : null;
          if (lane) sampleLane(lane, v.s, tmpSample);
          else {
            tmpSample.x = v.x;
            tmpSample.z = v.z;
            tmpSample.y = NaN;
            tmpSample.dx = v.dirX;
            tmpSample.dz = v.dirZ;
          }
        }
        v.x = v.recStartX + (tmpSample.x - v.recStartX) * t;
        v.z = v.recStartZ + (tmpSample.z - v.recStartZ) * t;
        let dxL = v.recStartDirX + (tmpSample.dx - v.recStartDirX) * t;
        let dzL = v.recStartDirZ + (tmpSample.dz - v.recStartDirZ) * t;
        const dl = Math.hypot(dxL, dzL);
        if (dl > 1e-4) {
          v.dirX = dxL / dl;
          v.dirZ = dzL / dl;
        } else {
          v.dirX = tmpSample.dx;
          v.dirZ = tmpSample.dz;
        }
        const fX = v.x + v.dirX * v.halfLen;
        const fZ = v.z + v.dirZ * v.halfLen;
        const rX = v.x - v.dirX * v.halfLen;
        const rZ = v.z - v.dirZ * v.halfLen;
        const graphYHint = Number.isFinite(tmpSample.y) ? tmpSample.y : NaN;
        const yF = sampleVehicleRoadY(fX, fZ, v.y, graphYHint);
        const yR = sampleVehicleRoadY(rX, rZ, v.y, graphYHint);
        v.y = 0.5 * (yF + yR);
        const rawSlope = -(yF - yR) / (v.halfLen * 2.0);
        v.pitch = rawSlope < -0.22 ? -0.22 : rawSlope > 0.22 ? 0.22 : rawSlope;
        v.speed = 0;
        v.brakeGlow += (0 - v.brakeGlow) * glowStep;

        vxArr[i] = v.x;
        vyArr[i] = v.y;
        vzArr[i] = v.z;
        vdxArr[i] = v.dirX;
        vdzArr[i] = v.dirZ;
        vspdArr[i] = 0;
        if (v.recoverTimer < 0) v.recoverTimer = 0;
        continue;
      }

      let ds = nextSteps[i];
      let newSpeed = nextSpeeds[i];
      let newAccel = nextAccels[i];

      if (!v.inTurn && ds > 0) {
        const edge = graph.edges[v.edgeId];
        const lane = edge.lanes[v.laneIdx];
        const turnStartS = lane.len - lane.exitTrim;
        if (v.s + ds >= turnStartS) {
          const nextEdge = graph.edges[v.nextEdgeId];
          const nextLane = nextEdge.lanes[v.nextLaneIdx] || nextEdge.lanes[0];
          const upcomingSharp = lane.endDirX * nextLane.startDirX + lane.endDirZ * nextLane.startDirZ < 0.72;
          const claims = nodeClaimedThisTick[edge.toNode];
          let conflictClaim = false;
          for (let j = 0; j < claims.length; j++) {
            if (!isNodeTurnCompatible(v, edge, upcomingSharp, claims[j])) {
              conflictClaim = true;
              break;
            }
          }
          if (conflictClaim) {
            ds = turnStartS - v.s - 0.15 > 0 ? turnStartS - v.s - 0.15 : 0;
            newSpeed = ds > 0.001 ? Math.min(newSpeed, ds / (dt > 1e-4 ? dt : 1e-4)) : 0;
            if (newAccel > -2.0) newAccel = -2.0;
          } else {
            if (claims.length === 0) occupiedNodeClaimIds.push(edge.toNode);
            claims.push(v);
          }
        }
      }

      const prevInTurn = v.inTurn;
      const prevEdgeId = v.edgeId;
      const prevLaneIdx = v.laneIdx;
      const prevNextEdgeId = v.nextEdgeId;
      const prevNextLaneIdx = v.nextLaneIdx;

      let candInTurn = prevInTurn;
      let candEdgeId = prevEdgeId;
      let candLaneIdx = prevLaneIdx;
      let candLaneKey = v.laneKey;
      let candS = v.s;
      let candTurnS = v.turnS;
      let builtNewTurn = false;

      if (ds > 0) {
        if (!candInTurn) {
          const edge = graph.edges[candEdgeId];
          const lane = edge.lanes[candLaneIdx];
          candS += ds;
          const turnStartS = lane.len - lane.exitTrim;
          if (candS >= turnStartS) {
            const overshoot = candS - turnStartS;
            const nextEdge = graph.edges[prevNextEdgeId];
            const nextLane = nextEdge.lanes[prevNextLaneIdx] || nextEdge.lanes[0];
            buildTurnBezier(graph, edge, candLaneIdx, nextEdge, nextLane.laneIdx, v.turn);
            builtNewTurn = true;
            candInTurn = true;
            candTurnS = overshoot;
            if (candTurnS >= v.turn.arcLen) {
              const rem = candTurnS - v.turn.arcLen;
              candInTurn = false;
              candEdgeId = prevNextEdgeId;
              candLaneIdx = nextLane.laneIdx;
              candLaneKey = nextLane.laneKey;
              candS = Math.min(nextLane.len - nextLane.exitTrim - 0.1, nextLane.enterTrim + rem);
              sampleLane(nextLane, candS, tmpSample);
            } else {
              evalTurnBezier(v.turn, candTurnS, tmpSample, sampleSurfaceRoadY);
            }
          } else {
            sampleLane(lane, candS, tmpSample);
          }
        } else {
          candTurnS += ds;
          if (candTurnS >= v.turn.arcLen) {
            const overshoot = candTurnS - v.turn.arcLen;
            const nextEdge = graph.edges[v.turnToEdgeId];
            const nextLane = nextEdge.lanes[v.turnToLaneIdx] || nextEdge.lanes[0];
            candInTurn = false;
            candEdgeId = v.turnToEdgeId;
            candLaneIdx = nextLane.laneIdx;
            candLaneKey = nextLane.laneKey;
            candS = Math.min(nextLane.len - nextLane.exitTrim - 0.1, nextLane.enterTrim + overshoot);
            sampleLane(nextLane, candS, tmpSample);
          } else {
            evalTurnBezier(v.turn, candTurnS, tmpSample, sampleSurfaceRoadY);
          }
        }

        // Exact 4-axis SAT OBB non-penetration safety guard using Step B's cached close neighbors + Player Car!
        let satBlocked = false;
        const cCount = closeCounts[i];
        if (cCount > 0) {
          const cBase = i * CLOSE_CAP;
          const vHL = vhlArr[i];
          const vHW = vhwArr[i];
          for (let ci = 0; ci < cCount; ci++) {
            const uIdx = closeIds[cBase + ci];
            const dyLevel = vyArr[uIdx] - v.y;
            if (dyLevel > 3.2 || dyLevel < -3.2) continue;
            if (
              obbsOverlap2D(
                tmpSample.x,
                tmpSample.z,
                tmpSample.dx,
                tmpSample.dz,
                vHL,
                vHW,
                vxArr[uIdx],
                vzArr[uIdx],
                vdxArr[uIdx],
                vdzArr[uIdx],
                vhlArr[uIdx],
                vhwArr[uIdx],
                0.18
              )
            ) {
              satBlocked = true;
              break;
            }
          }
        }
        if (!satBlocked && _playerCar.active && _playerCar.ttl > 0) {
          const pdy = _playerCar.y - v.y;
          if (pdy >= -3.2 && pdy <= 3.2) {
            if (
              obbsOverlap2D(
                tmpSample.x,
                tmpSample.z,
                tmpSample.dx,
                tmpSample.dz,
                vhlArr[i],
                vhwArr[i],
                _playerCar.x,
                _playerCar.z,
                _playerCar.dirX,
                _playerCar.dirZ,
                _playerCar.halfLen,
                _playerCar.halfWidth,
                0.14
              )
            ) {
              satBlocked = true;
              v.stoppedForPlayer = true;
            }
          }
        }

        if (satBlocked) {
          ds = 0;
          newSpeed = 0;
          newAccel = -4.5;
        }
      }

      v.speed = newSpeed;
      v.accel = newAccel;

      if (v.speed < 0.25 && !v.stoppedForRed && !v.stoppedForPlayer) {
        v.stuckTimer += dt;
        if (!v.inTurn && v.stuckTimer > 5.0) {
          const edge = graph.edges[v.edgeId];
          if (graph.outEdges[edge.toNode].length > 1) {
            const nxt = pickNextEdgeAndLane(v.edgeId, v.laneIdx, v.kind, rng);
            v.nextEdgeId = nxt.edgeId;
            v.nextLaneIdx = nxt.laneIdx;
            v.stuckTimer = 2.5;
          }
        }
      } else {
        v.stuckTimer = 0;
      }

      v.isBraking = v.accel < -0.8 || v.speed < 1.2;
      const targetGlow = v.isBraking ? 1.0 : 0.0;
      v.brakeGlow += (targetGlow - v.brakeGlow) * glowStep;

      if (ds > 0) {
        if (builtNewTurn) {
          const nextEdge = graph.edges[prevNextEdgeId];
          const nextLane = nextEdge.lanes[prevNextLaneIdx] || nextEdge.lanes[0];
          v.turnFromEdgeId = prevEdgeId;
          v.turnFromLaneIdx = prevLaneIdx;
          v.turnToEdgeId = prevNextEdgeId;
          v.turnToLaneIdx = nextLane.laneIdx;
          v.turnToLaneKey = nextLane.laneKey;
          v.turnNodeId = graph.edges[prevEdgeId].toNode;
        }

        const exitedTurn = (prevInTurn || builtNewTurn) && !candInTurn;
        v.inTurn = candInTurn;
        v.edgeId = candEdgeId;
        v.laneIdx = candLaneIdx;
        v.laneKey = candLaneKey;
        v.s = candS;
        v.turnS = candTurnS;

        if (exitedTurn) {
          const nxt = pickNextEdgeAndLane(v.edgeId, v.laneIdx, v.kind, rng);
          v.nextEdgeId = nxt.edgeId;
          v.nextLaneIdx = nxt.laneIdx;
        }

        v.x = tmpSample.x;
        v.z = tmpSample.z;
        v.dirX = tmpSample.dx;
        v.dirZ = tmpSample.dz;
        vxArr[i] = tmpSample.x;
        vzArr[i] = tmpSample.z;
        vdxArr[i] = tmpSample.dx;
        vdzArr[i] = tmpSample.dz;

        const fX = v.x + v.dirX * v.halfLen;
        const fZ = v.z + v.dirZ * v.halfLen;
        const rX = v.x - v.dirX * v.halfLen;
        const rZ = v.z - v.dirZ * v.halfLen;
        const graphYHint = Number.isFinite(tmpSample.y) ? tmpSample.y : NaN;
        const yFront = sampleVehicleRoadY(fX, fZ, v.y, graphYHint);
        const yRear = sampleVehicleRoadY(rX, rZ, v.y, graphYHint);
        v.y = 0.5 * (yFront + yRear);
        vyArr[i] = v.y;
        const rawSlope = -(yFront - yRear) / (v.halfLen * 2.0);
        v.pitch = rawSlope < -0.22 ? -0.22 : rawSlope > 0.22 ? 0.22 : rawSlope;
      }
    }
  }

  /**
   * Playable Car <-> AI Traffic Physics, Yielding & Pedestrian Sidestepping Hook.
   * Call once per fixed 1/60s step while Driving Mode is active (or pass null / { active: false } to clear).
   * Zero per-frame GC allocations!
   *
   * @param {object | null} playerState - { x, y, z, dirX?, dirZ?, headingRad?|yaw?, vx?, vz?, speed?, halfLen?, halfWidth?, active? }
   * @returns {{ hit: boolean, pushX: number, pushZ: number, otherSpeed: number, normalX: number, normalZ: number, penetration: number, otherVx: number, otherVz: number, vehicleId: number, subType: string }}
   */
  function interactWithPlayerCar(playerState) {
    _interactOut.hit = false;
    _interactOut.pushX = 0;
    _interactOut.pushZ = 0;
    _interactOut.otherSpeed = 0;
    _interactOut.nx = 0;
    _interactOut.nz = 0;
    _interactOut.normalX = 0;
    _interactOut.normalZ = 0;
    _interactOut.penetration = 0;
    _interactOut.otherVx = 0;
    _interactOut.otherVz = 0;
    _interactOut.otherMass = 1650;
    _interactOut.massRatio = 0.5;
    _interactOut.impactIntensity = 0;
    _interactOut.vehicleId = -1;
    _interactOut.subType = "";

    if (!playerState || playerState.active === false) {
      _playerCar.active = false;
      _playerCar.ttl = 0;
      if (linkedPedSystem) linkedPedSystem.interactWithPlayerCar(null);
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
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return _interactOut;

    let pDirX = 0;
    let pDirZ = 1;
    if (Number.isFinite(playerState.dirX) && Number.isFinite(playerState.dirZ)) {
      const dl = Math.hypot(playerState.dirX, playerState.dirZ);
      if (dl > 1e-4) {
        pDirX = playerState.dirX / dl;
        pDirZ = playerState.dirZ / dl;
      }
    } else if (Number.isFinite(playerState.headingRad)) {
      pDirX = Math.sin(playerState.headingRad);
      pDirZ = Math.cos(playerState.headingRad);
    } else if (Number.isFinite(playerState.yaw)) {
      pDirX = Math.sin(playerState.yaw);
      pDirZ = Math.cos(playerState.yaw);
    }

    const pSpd = Number.isFinite(playerState.speed)
      ? Math.abs(playerState.speed)
      : Number.isFinite(playerState.vx) && Number.isFinite(playerState.vz)
      ? Math.hypot(playerState.vx, playerState.vz)
      : 0;
    const pVx = Number.isFinite(playerState.vx) ? playerState.vx : pDirX * pSpd;
    const pVz = Number.isFinite(playerState.vz) ? playerState.vz : pDirZ * pSpd;
    const pHL = Number.isFinite(playerState.halfLen)
      ? playerState.halfLen
      : Number.isFinite(playerState.halfLength)
      ? playerState.halfLength
      : 2.35;
    const pHW = Number.isFinite(playerState.halfWidth) ? playerState.halfWidth : 0.98;
    const pMass = Number.isFinite(playerState.mass) && playerState.mass > 100 ? playerState.mass : 1750;
    const effPy = Number.isFinite(py) ? py : sampleVehicleRoadY(px, pz, NaN, NaN);

    _playerCar.active = true;
    _playerCar.x = px;
    _playerCar.y = effPy;
    _playerCar.z = pz;
    _playerCar.dirX = pDirX;
    _playerCar.dirZ = pDirZ;
    _playerCar.vx = pVx;
    _playerCar.vz = pVz;
    _playerCar.speed = pSpd;
    _playerCar.halfLen = pHL;
    _playerCar.halfWidth = pHW;
    _playerCar.ttl = 0.25;

    // Forward cleanly to sidewalk pedestrian system if registered
    if (linkedPedSystem) {
      linkedPedSystem.interactWithPlayerCar(_playerCar);
    }

    if (!trafficVisible || vehicles.length === 0) return _interactOut;

    // Fast 3x3 cell spatial hash scan for exact SAT OBB vehicle-to-vehicle collision + immediate AI braking
    const pcx = Math.floor(px * INV_CELL);
    const pcz = Math.floor(pz * INV_CELL);
    let totalPushX = 0;
    let totalPushZ = 0;
    let maxPen = 0;
    let bestNx = 0;
    let bestNz = 0;
    let hitOtherSpeed = 0;
    let hitOtherVx = 0;
    let hitOtherVz = 0;
    let hitOtherMass = 1650;
    let hitMassRatio = 0.5;
    let hitImpactIntensity = 0;
    let hitId = -1;
    let hitSubType = "";

    for (let ox = -1; ox <= 1; ox++) {
      const hx = Math.imul(pcx + ox, 73856093);
      for (let oz = -1; oz <= 1; oz++) {
        let uIdx = cellHead[(hx ^ Math.imul(pcz + oz, 19349663)) & GRID_HASH_MASK];
        while (uIdx !== -1) {
          const curU = uIdx;
          uIdx = vehNext[uIdx];

          const dy = vyArr[curU] - effPy;
          if (dy > 3.2 || dy < -3.2) continue;

          if (
            obbOverlapMTV2D(
              px,
              pz,
              pDirX,
              pDirZ,
              pHL,
              pHW,
              vxArr[curU],
              vzArr[curU],
              vdxArr[curU],
              vdzArr[curU],
              vhlArr[curU],
              vhwArr[curU],
              0.06,
              _mtvScratch
            )
          ) {
            const v = vehicles[curU];
            const pen = _mtvScratch.depth;
            const mtvNx = _mtvScratch.nx;
            const mtvNz = _mtvScratch.nz;
            const mRatio = Math.max(0.08, Math.min(0.88, pMass / (pMass + v.mass)));
            const aiVx = v.knockTimer > 0 ? v.knockVx : v.dirX * v.speed;
            const aiVz = v.knockTimer > 0 ? v.knockVz : v.dirZ * v.speed;
            const relVx = pVx - aiVx;
            const relVz = pVz - aiVz;
            const closing = -(relVx * mtvNx + relVz * mtvNz);
            const impactSpd = Math.max(closing, Math.hypot(relVx, relVz) * 0.45);
            const imp01 = Math.max(0.08, Math.min(1.0, impactSpd / 20.0));

            totalPushX += mtvNx * pen;
            totalPushZ += mtvNz * pen;
            if (pen > maxPen) {
              maxPen = pen;
              bestNx = mtvNx;
              bestNz = mtvNz;
              hitOtherSpeed = v.speed;
              hitOtherVx = aiVx;
              hitOtherVz = aiVz;
              hitOtherMass = v.mass;
              hitMassRatio = mRatio;
              hitImpactIntensity = imp01;
              hitId = v.id;
              hitSubType = v.subType;
            }

            // Mass-weighted GTA knockback & PIT-maneuver spin on AI vehicle!
            const pushDirX = -mtvNx;
            const pushDirZ = -mtvNz;
            const impulseMag = Math.min(20.0, (Math.max(impactSpd, 2.2) * 1.12 + pen * 5.0) * mRatio);
            const pushOut = pen * mRatio * 0.72;
            v.x += pushDirX * pushOut;
            v.z += pushDirZ * pushOut;

            if (impulseMag > 1.35 || pSpd > 3.0) {
              const curVx = v.knockTimer > 0 ? v.knockVx : v.dirX * v.speed * 0.45;
              const curVz = v.knockTimer > 0 ? v.knockVz : v.dirZ * v.speed * 0.45;
              let nvx = curVx + pushDirX * impulseMag + relVx * mRatio * 0.32;
              let nvz = curVz + pushDirZ * impulseMag + relVz * mRatio * 0.32;
              const nLen = Math.hypot(nvx, nvz);
              if (nLen > 20.0) {
                const sc = 20.0 / nLen;
                nvx *= sc;
                nvz *= sc;
              }
              v.knockVx = nvx;
              v.knockVz = nvz;

              // PIT-spin lever arm: contact point offset along AI car's length x lateral impulse!
              const rX = px - v.x;
              const rZ = pz - v.z;
              const torque2D = rZ * pushDirX - rX * pushDirZ;
              const spinAdd = Math.max(-5.8, Math.min(5.8, torque2D * (impulseMag / Math.max(1.4, v.halfLen)) * 0.38));
              if (v.knockTimer <= 0) {
                v.knockYaw = Math.atan2(v.dirX, v.dirZ);
                v.knockYawVel = spinAdd;
              } else {
                v.knockYawVel = Math.max(-6.5, Math.min(6.5, v.knockYawVel + spinAdd * 0.55));
              }
              const dur = Math.max(0.95, Math.min(2.0, 0.85 + impulseMag * 0.085));
              if (dur > v.knockTimer) v.knockTimer = dur;
              v.recoverTimer = 0;

              // Guardrail #2: preserve exact elevation isolation flag so surface AI cars stay on terrain + 0.28m
              const curEdge = graph.edges[v.edgeId];
              const curLane = curEdge ? curEdge.lanes[v.laneIdx] || curEdge.lanes[0] : null;
              v.knockElevated = Boolean(
                v.inTurn
                  ? Number.isFinite(v.turn.y0) || Number.isFinite(v.turn.y2)
                  : curLane && curLane.ptsY !== null
              );
            }

            v.speed = Math.min(v.speed * 0.30, 8.0);
            v.accel = -8.8;
            v.isBraking = true;
            v.brakeGlow = 1.0;
            v.stoppedForPlayer = true;
            vxArr[curU] = v.x;
            vzArr[curU] = v.z;
            vspdArr[curU] = v.speed;
          }
        }
      }
    }

    // Also check solid SAT OBB collision & soft ramming against active NYPD Pursuit Cruisers!
    if (activePursuitCount > 0) {
      for (let k = 0; k < activePursuitCount; k++) {
        const u = pursuitUnits[k];
        if (!u.active || u.disabledTimer > 0) continue;
        const dy = u.y - effPy;
        if (dy > 3.2 || dy < -3.2) continue;
        if (
          obbOverlapMTV2D(
            px,
            pz,
            pDirX,
            pDirZ,
            pHL,
            pHW,
            u.x,
            u.z,
            u.dirX,
            u.dirZ,
            u.halfLen,
            u.halfWidth,
            0.08,
            _mtvScratch
          )
        ) {
          const pen = _mtvScratch.depth;
          const mtvNx = _mtvScratch.nx;
          const mtvNz = _mtvScratch.nz;
          const mRatio = Math.max(0.15, Math.min(0.80, pMass / (pMass + u.mass)));
          totalPushX += mtvNx * pen * 0.85;
          totalPushZ += mtvNz * pen * 0.85;
          u.x -= mtvNx * pen * mRatio * 0.8;
          u.z -= mtvNz * pen * mRatio * 0.8;
          if (buildingCollider) {
            const wRam = queryPursuitWall(u.x, u.z, PURSUIT_WALL_RADIUS, u.y);
            if (wRam) {
              u.x = wRam.x + wRam.nx * 0.015;
              u.z = wRam.z + wRam.nz * 0.015;
            }
          }
          u.speed *= 0.65;
          u.vx = u.dirX * u.speed;
          u.vz = u.dirZ * u.speed;
          if (pen > maxPen) {
            maxPen = pen;
            bestNx = mtvNx;
            bestNz = mtvNz;
            hitOtherSpeed = u.speed;
            hitOtherVx = u.vx;
            hitOtherVz = u.vz;
            hitOtherMass = u.mass;
            hitMassRatio = mRatio;
            hitImpactIntensity = Math.max(0.25, Math.min(1.0, Math.hypot(pVx - u.vx, pVz - u.vz) / 18.0));
            hitId = PURSUIT_ID_BASE - u.idx;
            hitSubType = "nypd";
          }
        }
      }
    }

    if (hitId !== -1) {
      const pushLen = Math.hypot(totalPushX, totalPushZ);
      const unitNx = pushLen > 1e-5 ? totalPushX / pushLen : bestNx;
      const unitNz = pushLen > 1e-5 ? totalPushZ / pushLen : bestNz;
      _interactOut.hit = true;
      _interactOut.pushX = totalPushX;
      _interactOut.pushZ = totalPushZ;
      _interactOut.otherSpeed = hitOtherSpeed;
      _interactOut.nx = unitNx;
      _interactOut.nz = unitNz;
      _interactOut.normalX = unitNx;
      _interactOut.normalZ = unitNz;
      _interactOut.penetration = pushLen > 1e-5 ? pushLen : maxPen;
      _interactOut.otherVx = hitOtherVx;
      _interactOut.otherVz = hitOtherVz;
      _interactOut.otherMass = hitOtherMass;
      _interactOut.massRatio = hitMassRatio;
      _interactOut.impactIntensity = hitImpactIntensity;
      _interactOut.vehicleId = hitId;
      _interactOut.subType = hitSubType;
    }

    return _interactOut;
  }

  function stepTrafficPhysics(dt, sigTime, cameraPos) {
    lastSigTime = sigTime;
    const sigState =
      typeof getTrafficSignalState === "function"
        ? getTrafficSignalState(sigTime)
        : fallbackSignalState(sigTime);
    const aveState = sigState?.aveState || "green";
    const crossState = sigState?.crossState || "red";

    let cameraInsideRideTaxi = false;
    if (cameraPos && rideTaxiId >= 0 && rideTaxiId < vehicles.length && internalSimTime - lastRidePollTime < 0.35) {
      const rtv = vehicles[rideTaxiId];
      const rdx = cameraPos.x - rtv.x;
      const rdz = cameraPos.z - rtv.z;
      if (rdx * rdx + rdz * rdz < 25.0) {
        cameraInsideRideTaxi = true;
      }
    }

    rebuildSpatialGridAndLanes();
    computeVehicleAccelerations(dt, aveState, crossState, cameraPos, cameraInsideRideTaxi);
    commitVehicleAdvances(dt);
    if (_playerCar.active && dt > 0) {
      _playerCar.ttl -= dt;
      if (_playerCar.ttl <= 0) {
        _playerCar.ttl = 0;
        _playerCar.active = false;
      }
    }
  }

  // Direct TypedArray matrix writers (zero GC allocations!)
  function writeVehMat(arr, idx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz) {
    const o = idx * 16;
    arr[o] = m0;      arr[o + 1] = 0;   arr[o + 2] = m2;   arr[o + 3] = 0;
    arr[o + 4] = m4;  arr[o + 5] = m5;  arr[o + 6] = m6;   arr[o + 7] = 0;
    arr[o + 8] = m8;  arr[o + 9] = m9;  arr[o + 10] = m10; arr[o + 11] = 0;
    arr[o + 12] = px; arr[o + 13] = py; arr[o + 14] = pz;  arr[o + 15] = 1;
  }

  function writeLocalMat(arr, idx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, loc) {
    const ty = loc[0], tz = loc[1], sx = loc[2], sy = loc[3], sz = loc[4];
    const o = idx * 16;
    arr[o] = m0 * sx;      arr[o + 1] = 0;        arr[o + 2] = m2 * sx;   arr[o + 3] = 0;
    arr[o + 4] = m4 * sy;  arr[o + 5] = m5 * sy;  arr[o + 6] = m6 * sy;   arr[o + 7] = 0;
    arr[o + 8] = m8 * sz;  arr[o + 9] = m9 * sz;  arr[o + 10] = m10 * sz; arr[o + 11] = 0;
    arr[o + 12] = px + m4 * ty + m8 * tz;
    arr[o + 13] = py + m5 * ty + m9 * tz;
    arr[o + 14] = pz + m6 * ty + m10 * tz;
    arr[o + 15] = 1;
  }

  function syncInstanceBuffers(nf, sigTime) {
    headlightsMat.color.setScalar(0.84 + Math.pow(nf, 0.82) * 2.15);
    amberSignMat.emissiveIntensity = 0.34 + Math.pow(nf, 0.80) * 3.10;

    busWindowMat.color.copy(dayWinCol).lerp(nightWinCol, nf * 0.72);
    busWindowMat.emissiveIntensity = 0.03 + Math.pow(nf, 0.85) * 1.45;

    ferryWindowMat.color.copy(dayWinCol).lerp(nightWinCol, nf * 0.82);
    ferryWindowMat.emissiveIntensity = 0.04 + Math.pow(nf, 0.85) * 2.10;

    const nightTailBoost = Math.pow(nf, 0.85);
    const vCount = vehicles.length;

    const sedBodyArr = sedanBodyMesh.instanceMatrix.array;
    const sedGlassArr = sedanGlassMesh.instanceMatrix.array;
    const sedTrimArr = sedanTrimMesh.instanceMatrix.array;
    const suvBodyArr = suvBodyMesh.instanceMatrix.array;
    const suvGlassArr = suvGlassMesh.instanceMatrix.array;
    const suvTrimArr = suvTrimMesh.instanceMatrix.array;
    const nypdLivArr = nypdLiveryMesh.instanceMatrix.array;
    const nypdBarArr = nypdLightbarMesh.instanceMatrix.array;
    const nypdColArr = nypdLightbarMesh.instanceColor.array;
    const busBodyArr = busBodyMesh.instanceMatrix.array;
    const busWinArr = busWinMesh.instanceMatrix.array;
    const truckArr = truckBodyMesh.instanceMatrix.array;
    const amberArr = amberSignMesh.instanceMatrix.array;
    const hlArr = headlightsMesh.instanceMatrix.array;
    const blArr = brakelightsMesh.instanceMatrix.array;
    const blColArr = brakelightsMesh.instanceColor.array;

    const baseR = 0.42 + nightTailBoost * 1.05;
    const baseG = 0.04 + nightTailBoost * 0.08;
    const baseB = 0.04 + nightTailBoost * 0.06;
    const addR = 1.35 + nightTailBoost * 0.85;
    const addG = 0.11 + nightTailBoost * 0.07;
    const addB = 0.08 + nightTailBoost * 0.05;

    for (let i = 0; i < vCount; i++) {
      const v = vehicles[i];
      const sinY = v.dirX;
      const cosY = v.dirZ;
      const p = v.pitch;
      const sinP = p;
      const cosP = 1.0 - 0.5 * p * p;

      const m0 = cosY;
      const m2 = -sinY;
      const m4 = sinY * sinP;
      const m5 = cosP;
      const m6 = cosY * sinP;
      const m8 = sinY * cosP;
      const m9 = -sinP;
      const m10 = cosY * cosP;
      const px = v.x;
      const py = v.y;
      const pz = v.z;

      if (v.kind === VEH_KIND_SEDAN) {
        const sIdx = v.classSlot;
        writeVehMat(sedBodyArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(sedGlassArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(sedTrimArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);

        if (v.nypdSlot >= 0) {
          const ns = v.nypdSlot;
          writeVehMat(nypdLivArr, ns, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
          writeVehMat(nypdBarArr, ns, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);

          const pulse = Math.sin(sigTime * 4.2 + ns * 1.618);
          const co = ns * 3;
          nypdColArr[co] = 0.55 + (0.5 + 0.5 * pulse) * (1.25 + nf * 1.35);
          nypdColArr[co + 1] = 0.42 + nf * 0.25;
          nypdColArr[co + 2] = 0.55 + (0.5 - 0.5 * pulse) * (1.35 + nf * 1.45);
        }
        if (v.amberSlot >= 0) {
          writeLocalMat(amberArr, v.amberSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, TAXI_MEDALLION_LOCAL);
        }
      } else if (v.kind === VEH_KIND_SUV) {
        const sIdx = v.classSlot;
        writeVehMat(suvBodyArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(suvGlassArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(suvTrimArr, sIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      } else if (v.kind === VEH_KIND_BUS) {
        const bIdx = v.classSlot;
        writeVehMat(busBodyArr, bIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        writeVehMat(busWinArr, bIdx, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
        if (v.amberSlot >= 0) {
          writeLocalMat(amberArr, v.amberSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, BUS_ROUTESIGN_LOCAL);
        }
      } else if (v.kind === VEH_KIND_TRUCK) {
        writeVehMat(truckArr, v.classSlot, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz);
      }

      writeLocalMat(hlArr, i, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, HEADLIGHT_LOCAL[v.kind]);
      writeLocalMat(blArr, i, m0, m2, m4, m5, m6, m8, m9, m10, px, py, pz, BRAKELIGHT_LOCAL[v.kind]);

      const bg = v.brakeGlow;
      const bo = i * 3;
      blColArr[bo] = baseR + bg * addR;
      blColArr[bo + 1] = baseG + bg * addG;
      blColArr[bo + 2] = baseB + bg * addB;
    }

    sedanBodyMesh.instanceMatrix.needsUpdate = true;
    sedanGlassMesh.instanceMatrix.needsUpdate = true;
    sedanTrimMesh.instanceMatrix.needsUpdate = true;
    suvBodyMesh.instanceMatrix.needsUpdate = true;
    suvGlassMesh.instanceMatrix.needsUpdate = true;
    suvTrimMesh.instanceMatrix.needsUpdate = true;
    nypdLiveryMesh.instanceMatrix.needsUpdate = true;
    nypdLightbarMesh.instanceMatrix.needsUpdate = true;
    if (nypdLightbarMesh.instanceColor) nypdLightbarMesh.instanceColor.needsUpdate = true;
    busBodyMesh.instanceMatrix.needsUpdate = true;
    busWinMesh.instanceMatrix.needsUpdate = true;
    truckBodyMesh.instanceMatrix.needsUpdate = true;
    amberSignMesh.instanceMatrix.needsUpdate = true;
    headlightsMesh.instanceMatrix.needsUpdate = true;
    brakelightsMesh.instanceMatrix.needsUpdate = true;
    if (brakelightsMesh.instanceColor) brakelightsMesh.instanceColor.needsUpdate = true;
  }

  function updateFerries(dt) {
    for (let i = 0; i < ferryState.length; i++) {
      const f = ferryState[i];
      f.phase = (f.phase + f.speed * dt) % 2;
      const pingPong = f.phase <= 1 ? f.phase : 2 - f.phase;
      const dir = f.phase <= 1 ? 1 : -1;
      const a = f.route[0];
      const b = f.route[1];
      const x = a.x + (b.x - a.x) * pingPong;
      const z = a.z + (b.z - a.z) * pingPong;

      dummy.position.set(x, 0.05, z);
      dummy.rotation.set(0, Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir), 0, "YXZ");
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      ferryHullMesh.setMatrixAt(i, dummy.matrix);
      ferryWinMesh.setMatrixAt(i, dummy.matrix);
    }
    ferryHullMesh.instanceMatrix.needsUpdate = true;
    ferryWinMesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, nightFactor, elapsed = undefined, cameraPos = null, focusPos = null, maxTreeDist = Infinity) {
    // Always sync 2-tier park tree LODs & street-level/tactical culling even if traffic is toggled off!
    updateTreeTileLODs(cameraPos, focusPos, maxTreeDist);
    if (!trafficVisible) return;
    const clampedDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
    const nf = THREE.MathUtils.clamp(nightFactor || 0, 0, 1);
    internalSimTime += clampedDt;
    const sigTime = typeof elapsed === "number" && Number.isFinite(elapsed) ? elapsed : internalSimTime;

    // Altitude shadow LOD: disable sub-pixel vehicle shadow-casting above 520m while keeping all 1,200 vehicles visible!
    const alt = cameraPos && Number.isFinite(cameraPos.y) ? cameraPos.y : 0;
    const shadowOff = alt > 520;
    if (shadowOff !== lastHighAltShadowOff) {
      lastHighAltShadowOff = shadowOff;
      const cast = !shadowOff;
      for (let i = 0; i < shadowCastingVehMeshes.length; i++) {
        shadowCastingVehMeshes[i].castShadow = cast;
      }
    }

    if (clampedDt > 0) {
      stepTrafficPhysics(clampedDt, sigTime, cameraPos);
      updatePursuitCruisers(clampedDt, sigTime);
      updateRideTaxiSpring(clampedDt);
      updateFerries(clampedDt);
    } else {
      updatePursuitCruisers(0, sigTime);
      updateFerries(0);
    }
    syncInstanceBuffers(nf, sigTime);
  }

  // Pick initial lively Midtown Ride-Taxi, build frame-0 spatial hash, and initialize transforms cleanly
  rebuildSpatialGridAndLanes();
  pickRideTaxi(-1);
  update(0, 0, 0, null);

  return {
    group: root,
    treeCount: count,
    vehicleCount: vehicles.length,
    update,
    setTrafficVisible,
    getRideTaxiPose,
    nextRideTaxi,
    getParkTreeTrunks: () => parkTreeTrunks,
    getNearbyVehicles,
    interactWithPlayerCar,
    setRoadHeightSampler,
    setBuildingCollider,
    registerPedestrianSystem,
    findNearestCarjackTarget,
    hijackTrafficVehicle,
    hitTestVehicleRay,
    damageTrafficVehicle,
    damagePursuitAt,
    applyBlastDamageToVehicles,
    setWantedLevel,
    getPursuitBlips,
    getPursuitTelemetry,
    setOnCruiserWreckEvent,
    getAirborneWreckPositions,
    setWarmup,
    _getSimDebug() {
      return {
        graph,
        vehicles,
        drawCalls: trafficGroup.children.length,
        pursuitDrawCalls: (pursuitBodyMesh.visible ? 1 : 0) + (pursuitLightbarMesh.visible ? 1 : 0),
        pursuitUnits,
        wantedStars,
        activePursuitCount,
        treeClusterMeshes,
        treeTileEntries,
        parkTrunkTris,
        parkCanopyTris,
        parkNearTris,
        parkFarTris,
        rideTaxiId,
        obbsOverlap2D,
        obbOverlapMTV2D,
      };
    },
  };
}
