import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToLocal } from "../geo/projection.js";
import { loadTerrainGrid } from "../loaders/binaryLoader.js";

// Manhattan 28.9° street grid unit axes (+X = East, -Z = North):
// Avenue axis runs NNE (+sin 28.9°, -cos 28.9°); Crosstown axis runs ESE (+cos 28.9°, +sin 28.9°)
const MANHATTAN_GRID_RAD = (28.9 * Math.PI) / 180;
const AVE_DIR_X = Math.sin(MANHATTAN_GRID_RAD);
const AVE_DIR_Z = -Math.cos(MANHATTAN_GRID_RAD);
const CROSS_DIR_X = Math.cos(MANHATTAN_GRID_RAD);
const CROSS_DIR_Z = Math.sin(MANHATTAN_GRID_RAD);

// Explicit Hero Landmark Plaza Exclusion Zones (zero props or parked cars ever overlap!)
// 1. 220 Central Park South Villa porte-cochère canopy (40.767207, -73.980206)
// 2. Lincoln Center Josie Robertson Plaza & Revson Fountain (40.772359, -73.983537, rot -0.509231)
const CPS_220_PORTE = latLonToLocal(40.767207, -73.980206);
const LINCOLN_PLAZA = latLonToLocal(40.772359, -73.983537);
const LINCOLN_COS = Math.cos(-0.509231);
const LINCOLN_SIN = Math.sin(-0.509231);

function isInsideHeroPlazaExclusion(x, z, pad = 0.0) {
  const cdx = x - CPS_220_PORTE.x;
  const cdz = z - CPS_220_PORTE.z;
  const cpsR = 10.5 + pad;
  if (cdx * cdx + cdz * cdz < cpsR * cpsR) return true;

  const ldx = x - LINCOLN_PLAZA.x;
  const ldz = z - LINCOLN_PLAZA.z;
  const lx = ldx * LINCOLN_COS + ldz * LINCOLN_SIN;
  const lz = -ldx * LINCOLN_SIN + ldz * LINCOLN_COS;
  if (Math.abs(lx) < 44.0 + pad && Math.abs(lz) < 28.5 + pad) return true;
  return false;
}

// 9 balanced ~1.2–1.6 km Manhattan spatial district clusters along Z (+Z = South / FiDi, -Z = North / Inwood)
// Eliminates the old 11.8 km Uptown mega-zone so Midtown/Central Park driving NEVER submits Harlem/Inwood triangles!
const DISTRICT_ZONES = [
  "FiDi",
  "Tribeca_SoHo",
  "Village_Chelsea",
  "Midtown_South",
  "Midtown_North",
  "CentralPark_South",
  "Upper_Sides",
  "Harlem",
  "WashingtonHeights_Inwood",
];

function getDistrictZoneIndex(z) {
  if (z >= 2600) return 0; // Lower Manhattan / FiDi / Battery Park
  if (z >= 1300) return 1; // Tribeca / Chinatown / SoHo / LES
  if (z >= 100) return 2; // Greenwich Village / Chelsea / Union Square / Flatiron
  if (z >= -1050) return 3; // Midtown South (23rd / 34th / ESB / MSG / Bryant Park / 42nd)
  if (z >= -2150) return 4; // Midtown North (Times Sq / 30 Rock / 50th / 57th / CPS)
  if (z >= -3600) return 5; // Central Park South / 60th-79th / Lincoln Center
  if (z >= -5200) return 6; // UES / UWS / Museum Mile (79th-102nd)
  if (z >= -7600) return 7; // Harlem / Morningside / East Harlem (102nd-135th)
  return 8; // Hamilton Heights / Washington Heights / Inwood (>135th)
}

// Tiered street-level horizontal culling distances (meters, < 45m AGL)
export const STREET_CULL_TIERS = Object.freeze({
  MICRO: 340,   // trash, hydrant, mailbox, meter, bollard, cafe, newsrack, kiosk, bench, planter, citibike, steam
  MEDIUM: 480,  // parked cars, bus shelters, awnings, subway kiosks, lamp night halos
  TALL: 780,    // tall streetlamps, traffic signals, avenue trees (visible down long avenues!)
});

/**
 * Classifies any street-furniture mesh/group name into its tiered street-level horizontal cull distance (m).
 * @param {string} name
 * @returns {number} 340 | 480 | 780
 */
export function resolvePropCullDist(name) {
  const n = String(name || "").toLowerCase();
  // Tall avenue landmarks visible down long Manhattan avenues (checked before micro keywords like "planter")
  if (
    n.includes("cobralamps_poles") ||
    n.includes("cobralamps_luminaires") ||
    n.includes("trafficsignals") ||
    n.includes("avenuetrees") ||
    n.includes("streetlight") ||
    n.includes("signal")
  ) {
    return STREET_CULL_TIERS.TALL;
  }
  // Medium street props: parked cars, bus shelters, awnings, subway entrances, lamp night halos
  if (
    n.includes("busshelter") ||
    n.includes("bus_shelter") ||
    n.includes("parked") ||
    n.includes("subway") ||
    n.includes("awning") ||
    n.includes("nighthalos") ||
    n.includes("entrances")
  ) {
    return STREET_CULL_TIERS.MEDIUM;
  }
  // Tiny micro-props completely invisible behind NYC blocks beyond 340m
  if (
    n.includes("trash") ||
    n.includes("hydrant") ||
    n.includes("mailbox") ||
    n.includes("meter") ||
    n.includes("bollard") ||
    n.includes("cafe") ||
    n.includes("newsrack") ||
    n.includes("kiosk") ||
    n.includes("bench") ||
    n.includes("planter") ||
    n.includes("citibike") ||
    n.includes("steam") ||
    n.includes("sidewalkdetails")
  ) {
    return STREET_CULL_TIERS.MICRO;
  }
  if (n.includes("lamp")) return STREET_CULL_TIERS.TALL;
  return STREET_CULL_TIERS.MEDIUM;
}

/**
 * Synchronized 18-second NYC traffic signal cycle shared by both visual signal poles
 * (`streetFurniture.js`) and the real-graph Traffic AI (`treesAndTraffic.js`):
 *   - 0.0..7.5s:   Avenue GREEN, Crosstown RED
 *   - 7.5..9.0s:   Avenue AMBER, Crosstown RED
 *   - 9.0..16.5s:  Avenue RED,   Crosstown GREEN
 *   - 16.5..18.0s: Avenue RED,   Crosstown AMBER
 *
 * @param {number} elapsed - Elapsed time in seconds
 * @returns {{ aveState: "green" | "amber" | "red", crossState: "green" | "amber" | "red" }}
 */
const SIG_AVE_GREEN = Object.freeze({ aveState: "green", crossState: "red" });
const SIG_AVE_AMBER = Object.freeze({ aveState: "amber", crossState: "red" });
const SIG_CROSS_GREEN = Object.freeze({ aveState: "red", crossState: "green" });
const SIG_CROSS_AMBER = Object.freeze({ aveState: "red", crossState: "amber" });

export function getTrafficSignalState(elapsed) {
  const t = Number.isFinite(elapsed) ? ((elapsed % 18.0) + 18.0) % 18.0 : 0.0;
  if (t < 7.5) return SIG_AVE_GREEN;
  if (t < 9.0) return SIG_AVE_AMBER;
  if (t < 16.5) return SIG_CROSS_GREEN;
  return SIG_CROSS_AMBER;
}

/**
 * Normalize & apply baked vertex color (with optional smooth vertical shading)
 * so primitives merge cleanly via mergeGeometries().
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

function makeSegment(ax, ay, az, bx, by, bz, rBottom, rTop, radialSegs = 5, openEnded = false) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1, openEnded);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function makeColoredTris(positions, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return colorGeo(geo, hex, yShadeMin, yShadeMax, y0, y1);
}

/**
 * 5-face solid box omitting the unseen bottom (-Y) face -> 10 tris instead of 12!
 */
function makeNoBottomBox(w, h, d, cx, cy, cz, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;
  const yb = cy - h * 0.5;
  const yt = cy + h * 0.5;
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;
  const pos = [
    // +Y top
    x0, yt, z1,  x1, yt, z1,  x1, yt, z0,
    x0, yt, z1,  x1, yt, z0,  x0, yt, z0,
    // +Z front
    x0, yb, z1,  x1, yb, z1,  x1, yt, z1,
    x0, yb, z1,  x1, yt, z1,  x0, yt, z1,
    // -Z back
    x1, yb, z0,  x0, yb, z0,  x0, yt, z0,
    x1, yb, z0,  x0, yt, z0,  x1, yt, z0,
    // +X right
    x1, yb, z1,  x1, yb, z0,  x1, yt, z0,
    x1, yb, z1,  x1, yt, z0,  x1, yt, z1,
    // -X left
    x0, yb, z0,  x0, yb, z1,  x0, yt, z1,
    x0, yb, z0,  x0, yt, z1,  x0, yt, z0,
  ];
  return makeColoredTris(pos, hex, yShadeMin, yShadeMax, y0, y1);
}

/**
 * 5-face sloped solid prism (omits unseen -Y bottom face -> 10 tris):
 * Top surface slopes linearly from yTopBack at zBack to yTopFront at zFront.
 */
function makeSlopedPrism(
  x0,
  x1,
  zBack,
  zFront,
  yBot,
  yTopBack,
  yTopFront,
  hex,
  yShadeMin = 1.0,
  yShadeMax = 1.0
) {
  const yMin = Math.min(yBot, yTopBack, yTopFront);
  const yMax = Math.max(yBot, yTopBack, yTopFront);
  const pos = [
    // Sloped top (+Y/+Z outward)
    x0, yTopFront, zFront,  x1, yTopFront, zFront,  x1, yTopBack, zBack,
    x0, yTopFront, zFront,  x1, yTopBack, zBack,    x0, yTopBack, zBack,
    // Front (+Z)
    x0, yBot, zFront,       x1, yBot, zFront,       x1, yTopFront, zFront,
    x0, yBot, zFront,       x1, yTopFront, zFront,  x0, yTopFront, zFront,
    // Back (-Z)
    x1, yBot, zBack,        x0, yBot, zBack,        x0, yTopBack, zBack,
    x1, yBot, zBack,        x0, yTopBack, zBack,    x1, yTopBack, zBack,
    // Right (+X)
    x1, yBot, zFront,       x1, yBot, zBack,        x1, yTopBack, zBack,
    x1, yBot, zFront,       x1, yTopBack, zBack,    x1, yTopFront, zFront,
    // Left (-X)
    x0, yBot, zBack,        x0, yBot, zFront,       x0, yTopFront, zFront,
    x0, yBot, zBack,        x0, yTopFront, zFront,  x0, yTopBack, zBack,
  ];
  return makeColoredTris(pos, hex, yShadeMin, yShadeMax, yMin, yMax);
}

function finalizeInstancedCluster(mesh, padRadius = 3.0) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) {
    mesh.boundingSphere.radius += padRadius;
  }
  if (mesh.boundingBox) {
    mesh.userData.bboxXZ = {
      minX: mesh.boundingBox.min.x,
      maxX: mesh.boundingBox.max.x,
      minZ: mesh.boundingBox.min.z,
      maxZ: mesh.boundingBox.max.z,
    };
  }
  mesh.frustumCulled = true;
  return mesh;
}

// ---------- Kind 0: NYC Cobra-Head Streetlamp (8.5m pole + 2.4m curved arm along +Z) ----------
function createStreetlampGeometries() {
  const poleParts = [];

  const base = new THREE.CylinderGeometry(0.16, 0.25, 1.30, 4, 1, true);
  base.translate(0, 0.40, 0);
  poleParts.push(colorGeo(base, 0x2b3036));

  const collar = new THREE.CylinderGeometry(0.19, 0.19, 0.14, 4, 1, true);
  collar.translate(0, 1.08, 0);
  poleParts.push(colorGeo(collar, 0x383e46));

  const shaft = new THREE.CylinderGeometry(0.075, 0.135, 7.25, 4, 1, true);
  shaft.translate(0, 4.74, 0);
  poleParts.push(colorGeo(shaft, 0x333940));

  const armPts = [
    [0, 7.75, 0.04, 0.064],
    [0, 8.52, 1.08, 0.054],
    [0, 8.56, 2.34, 0.046],
  ];
  for (let i = 0; i < armPts.length - 1; i++) {
    const p0 = armPts[i];
    const p1 = armPts[i + 1];
    const seg = makeSegment(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p0[3], p1[3], 4, true);
    poleParts.push(colorGeo(seg, 0x3c434c));
  }

  const brace = makeSegment(0, 7.05, 0.08, 0, 8.36, 1.12, 0.032, 0.032, 4, true);
  poleParts.push(colorGeo(brace, 0x363c44));

  const hood = new THREE.BoxGeometry(0.44, 0.15, 0.78);
  hood.translate(0, 8.57, 2.50);
  poleParts.push(colorGeo(hood, 0xa2abb6));

  const lampParts = [];
  const lens = new THREE.BoxGeometry(0.40, 0.14, 0.54);
  lens.translate(0, 8.46, 2.60);
  lampParts.push(prepPlainGeo(lens));

  const haloParts = [];
  function buildSoftCone(rTop, rBot, yTop, yBot, peakCol, power, radialSegs = 6, heightSegs = 2) {
    const h = yTop - yBot;
    const raw = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs, heightSegs, true);
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g.getAttribute("uv")) g.deleteAttribute("uv");
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    g.translate(0, (yTop + yBot) * 0.5, 2.60);

    const pos = g.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color(peakCol);
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp((yTop - pos.getY(i)) / h, 0, 1);
      const topSoft = THREE.MathUtils.smoothstep(t, 0.0, 0.06);
      const fade = Math.pow(1.0 - t, power) * (0.45 + 0.55 * topSoft);
      colors[i * 3] = col.r * fade;
      colors[i * 3 + 1] = col.g * fade;
      colors[i * 3 + 2] = col.b * fade;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }

  haloParts.push(buildSoftCone(0.24, 2.35, 8.40, 2.60, 0xffbd64, 2.35, 6, 2));
  haloParts.push(buildSoftCone(0.16, 0.88, 8.42, 7.10, 0xffe0a8, 1.9, 6, 1));

  return {
    poleGeo: mergeAndDispose(poleParts),
    lampGeo: mergeAndDispose(lampParts),
    haloGeo: mergeAndDispose(haloParts),
  };
}

// ---------- Kind 1: Authentic NYC Cantilevered Mast-Arm Traffic Signal + Green Street-Name Blades + Pedestrian WALK/DON'T WALK ----------
function createTrafficSignalGeometries() {
  const poleParts = [];
  const POLE_BASE = 0x22272e;
  const POLE_STEEL = 0x2e353d;
  const POLE_ARM = 0x353d46;
  const SIGN_GREEN = 0x0d5c34;
  const SIGN_WHITE = 0xf0f4f8;

  // 1) Cast-iron NYC M-2 pedestal base + bolted flange collar (anchored -0.25m into sidewalk!)
  const flange = new THREE.CylinderGeometry(0.32, 0.34, 0.08, 5, 1, false);
  flange.translate(0, 0.01, 0);
  poleParts.push(colorGeo(flange, POLE_BASE));

  const base = new THREE.CylinderGeometry(0.17, 0.27, 1.22, 5, 1, true);
  base.translate(0, 0.36, 0);
  poleParts.push(colorGeo(base, POLE_BASE, 0.86, 1.06, -0.25, 0.97));

  const baseCollar = new THREE.CylinderGeometry(0.20, 0.20, 0.12, 5, 1, true);
  baseCollar.translate(0, 0.98, 0);
  poleParts.push(colorGeo(baseCollar, POLE_ARM));

  // Tapered dark-slate steel shaft + NYC finial cap
  const shaft = new THREE.CylinderGeometry(0.10, 0.155, 5.75, 5, 1, true);
  shaft.translate(0, 3.88, 0);
  poleParts.push(colorGeo(shaft, POLE_STEEL, 0.88, 1.06, 1.0, 6.75));

  const finial = new THREE.ConeGeometry(0.125, 0.26, 5);
  finial.translate(0, 6.88, 0);
  poleParts.push(colorGeo(finial, POLE_ARM));

  // 2) Cantilevered 4.15m NYC M-2 Mast Arm reaching cleanly over roadway lanes (+Z) + gusset & top tie-brace
  const mast = makeSegment(0, 6.22, 0.02, 0, 6.38, 4.15, 0.095, 0.062, 4, true);
  poleParts.push(colorGeo(mast, POLE_ARM));

  const mastTie = makeSegment(0, 6.74, 0.05, 0, 6.31, 1.48, 0.032, 0.028, 3, true);
  poleParts.push(colorGeo(mastTie, POLE_STEEL));

  const bracket = new THREE.BoxGeometry(0.26, 0.48, 0.56);
  bracket.translate(0, 6.20, 0.26);
  poleParts.push(colorGeo(bracket, POLE_BASE));

  // 3) Iconic Green NYC Street-Name Sign Blades (lean 2-part blades with crisp white lettering strips on both faces!)
  const armBlade = new THREE.BoxGeometry(0.050, 0.30, 1.42);
  armBlade.translate(0, 6.36, 2.68);
  poleParts.push(colorGeo(armBlade, SIGN_GREEN, 0.90, 1.06, 6.21, 6.51));
  for (const sx of [-1, 1]) {
    const txt = new THREE.PlaneGeometry(1.12, 0.095);
    txt.rotateY(sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    txt.translate(sx * 0.030, 6.36, 2.68);
    poleParts.push(colorGeo(txt, SIGN_WHITE));
  }

  // Pole-mounted cross-street green sign blade (faces ±Z!)
  const poleBlade = new THREE.BoxGeometry(1.10, 0.24, 0.048);
  poleBlade.translate(0, 5.14, 0.0);
  poleParts.push(colorGeo(poleBlade, SIGN_GREEN));
  for (const sz of [-1, 1]) {
    const txt = new THREE.PlaneGeometry(0.84, 0.075);
    if (sz < 0) txt.rotateY(Math.PI);
    txt.translate(0, 5.14, sz * 0.028);
    poleParts.push(colorGeo(txt, SIGN_WHITE));
  }

  // 4) Dual Overhead + Near-Pole NYC DOT Traffic-Yellow 3-Lens Signal Heads w/ Black Hooded Visors
  const redLensParts = [];
  const amberLensParts = [];
  const greenLensParts = [];

  function addSignalHead(cx, cy, cz, scale) {
    const hanger = new THREE.CylinderGeometry(0.034, 0.034, 0.42 * scale, 4, 1, true);
    hanger.translate(cx, cy + 0.72 * scale, cz);
    poleParts.push(colorGeo(hanger, POLE_BASE));

    // Classic NYC DOT traffic-yellow aluminum signal housing
    const body = new THREE.BoxGeometry(0.36 * scale, 1.08 * scale, 0.36 * scale);
    body.translate(cx, cy, cz);
    poleParts.push(colorGeo(body, 0xf4ba16, 0.90, 1.08, cy - 0.54 * scale, cy + 0.54 * scale));

    const topCap = new THREE.BoxGeometry(0.56 * scale, 0.075 * scale, 0.42 * scale);
    topCap.translate(cx, cy + 0.56 * scale, cz);
    poleParts.push(colorGeo(topCap, 0x181c22));

    const offsetsY = [0.32 * scale, 0.0, -0.32 * scale];
    for (const sx of [-1, 1]) {
      for (let a = 0; a < 3; a++) {
        const ay = cy + offsetsY[a];
        // Ultra-lean 4-tri double-faced visor awning over each lens (vs 12-tri box -> saves 144 tris/pole!)
        const x0 = cx + sx * 0.18 * scale;
        const x1 = cx + sx * 0.32 * scale;
        const yv = ay + 0.115 * scale;
        const z0 = cz - 0.115 * scale;
        const z1 = cz + 0.115 * scale;
        const vMin = Math.min(x0, x1), vMax = Math.max(x0, x1);
        poleParts.push(
          makeColoredTris(
            [
              vMin, yv, z1,  vMax, yv, z1,  vMax, yv, z0,
              vMin, yv, z1,  vMax, yv, z0,  vMin, yv, z0,
              vMin, yv, z0,  vMax, yv, z0,  vMax, yv, z1,
              vMin, yv, z0,  vMax, yv, z1,  vMin, yv, z1,
            ],
            0x161a20
          )
        );

        const lens = new THREE.CircleGeometry(0.106 * scale, 6);
        lens.rotateY(sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        lens.translate(cx + sx * 0.195 * scale, ay, cz);

        if (a === 0) redLensParts.push(colorGeo(lens, 0xff281c));
        else if (a === 1) amberLensParts.push(colorGeo(lens, 0xffaa0c));
        else greenLensParts.push(colorGeo(lens, 0x1aff72));
      }
    }
  }

  addSignalHead(0, 5.56, 3.55, 1.04); // Far lane cantilevered head
  addSignalHead(0, 5.48, 1.85, 0.98); // Mid lane cantilevered head
  const nearArm = makeSegment(0, 4.68, 0.04, 0, 4.68, 0.40, 0.044, 0.040, 4, true);
  poleParts.push(colorGeo(nearArm, POLE_BASE));
  addSignalHead(0, 4.05, 0.38, 0.90); // Near pole signal head

  // 5) Corner Pedestrian WALK / DON'T WALK Signal Box (hooded black housing + live animated lunar-white WALK & Portland-orange HAND!)
  const pedBracket = makeSegment(0, 2.82, 0.05, 0, 2.82, 0.26, 0.036, 0.034, 4, true);
  poleParts.push(colorGeo(pedBracket, POLE_BASE));

  const pedBox = new THREE.BoxGeometry(0.40, 0.44, 0.28);
  pedBox.translate(0, 2.82, 0.28);
  poleParts.push(colorGeo(pedBox, 0x1b2026));

  // Hooded visor around pedestrian signal display
  const pedHoodTop = new THREE.BoxGeometry(0.42, 0.035, 0.14);
  pedHoodTop.translate(0, 3.03, 0.47);
  poleParts.push(colorGeo(pedHoodTop, 0x14181d));
  for (const sx of [-1, 1]) {
    const pedHoodSide = new THREE.BoxGeometry(0.032, 0.42, 0.12);
    pedHoodSide.translate(sx * 0.195, 2.82, 0.46);
    poleParts.push(colorGeo(pedHoodSide, 0x14181d));
  }

  // Animated Pedestrian Lenses (on front +Z crosswalk face & ±X side-street crosswalk face!)
  // Red phase -> bright Portland-orange DON'T WALK hand panel (upper)
  const pedStopFront = new THREE.PlaneGeometry(0.14, 0.16);
  pedStopFront.translate(-0.08, 2.84, 0.425);
  redLensParts.push(colorGeo(pedStopFront, 0xff5410));

  // Amber phase -> flashing countdown orange digit block (right side)
  const pedCountFront = new THREE.PlaneGeometry(0.12, 0.15);
  pedCountFront.translate(0.08, 2.84, 0.425);
  amberLensParts.push(colorGeo(pedCountFront, 0xff6a14));

  // Green phase -> crisp lunar-white WALK person panel (lower/center)
  const pedWalkFront = new THREE.PlaneGeometry(0.13, 0.18);
  pedWalkFront.translate(0.0, 2.81, 0.426);
  greenLensParts.push(colorGeo(pedWalkFront, 0xeef9ff));

  // Pedestrian push-button / aluminum crosswalk instruction plate at chest height
  const pedButtonBox = new THREE.BoxGeometry(0.12, 0.22, 0.07);
  pedButtonBox.translate(0, 1.24, 0.16);
  poleParts.push(colorGeo(pedButtonBox, 0xc8d0d8));

  return {
    poleGeo: mergeAndDispose(poleParts),
    redLensGeo: mergeAndDispose(redLensParts),
    amberLensGeo: mergeAndDispose(amberLensParts),
    greenLensGeo: mergeAndDispose(greenLensParts),
  };
}

// ---------- Kind 2: Lush Botanical NYC Avenue Street Tree (Recessed Soil Bed + 1.5m x 1.5m Wrought-Iron Tree Guard + Fluted Trunk + 6-Lobe Sculpted Canopy) ----------
function createAvenueTreeGeometries() {
  const baseParts = [];
  const GRANITE_CURB = 0xb4afa6;
  const SOIL_DARK = 0x3b2c20;
  const WROUGHT_IRON = 0x1a1e24;
  const BARK_DARK = 0x4b3c2f;
  const BARK_MID = 0x625040;
  const BARK_LIGHT = 0x705c4a;

  // 1) Crisp Recessed Granite Tree-Pit Coping Frame (1.68m x 1.68m, anchored -0.24m into sidewalk so zero hill gaps!)
  // 4 perimeter stone rails leave a genuinely recessed interior soil bed at y = +0.025m!
  const pitFrameH = 0.31;
  const pitCy = -0.08;
  baseParts.push(makeNoBottomBox(1.68, pitFrameH, 0.12, 0, pitCy, 0.78, GRANITE_CURB, 0.88, 1.06, -0.24, 0.08));
  baseParts.push(makeNoBottomBox(1.68, pitFrameH, 0.12, 0, pitCy, -0.78, GRANITE_CURB, 0.88, 1.06, -0.24, 0.08));
  baseParts.push(makeNoBottomBox(0.12, pitFrameH, 1.44, 0.78, pitCy, 0, GRANITE_CURB, 0.88, 1.06, -0.24, 0.08));
  baseParts.push(makeNoBottomBox(0.12, pitFrameH, 1.44, -0.78, pitCy, 0, GRANITE_CURB, 0.88, 1.06, -0.24, 0.08));

  // Recessed dark organic soil / mulch bed
  const soil = new THREE.PlaneGeometry(1.46, 1.46);
  soil.rotateX(-Math.PI * 0.5);
  soil.translate(0, 0.028, 0);
  baseParts.push(colorGeo(soil, SOIL_DARK));

  // 2) Authentic Low Black Wrought-Iron NYC Tree Guard (1.50m x 1.50m, height 0.46m — lean 3-sided iron bars!)
  const gHalf = 0.75;
  const gTopY = 0.45;
  const gBotY = 0.14;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.CylinderGeometry(0.022, 0.022, 0.48, 4, 1, true);
      post.translate(sx * gHalf, 0.28, sz * gHalf);
      baseParts.push(colorGeo(post, WROUGHT_IRON));
    }
    // Top & bottom perimeter iron rails along Z & X (6 tris/rail instead of 10 tris)
    baseParts.push(colorGeo(makeSegment(sx * gHalf, gTopY, -gHalf, sx * gHalf, gTopY, gHalf, 0.018, 0.018, 3, true), WROUGHT_IRON));
    baseParts.push(colorGeo(makeSegment(sx * gHalf, gBotY, -gHalf, sx * gHalf, gBotY, gHalf, 0.015, 0.015, 3, true), WROUGHT_IRON));
    baseParts.push(colorGeo(makeSegment(-gHalf, gTopY, sx * gHalf, gHalf, gTopY, sx * gHalf, 0.018, 0.018, 3, true), WROUGHT_IRON));
    baseParts.push(colorGeo(makeSegment(-gHalf, gBotY, sx * gHalf, gHalf, gBotY, sx * gHalf, 0.015, 0.015, 3, true), WROUGHT_IRON));

    // Vertical iron pickets along all 4 sides (3 slender pickets per side = 12 crisp NYC guard pickets)
    for (const o of [-0.38, 0.0, 0.38]) {
      const pZ = new THREE.CylinderGeometry(0.012, 0.012, 0.34, 3, 1, true);
      pZ.translate(sx * gHalf, 0.30, o);
      baseParts.push(colorGeo(pZ, WROUGHT_IRON));

      const pX = new THREE.CylinderGeometry(0.012, 0.012, 0.34, 3, 1, true);
      pX.translate(o, 0.30, sx * gHalf);
      baseParts.push(colorGeo(pX, WROUGHT_IRON));
    }
  }

  // 3) Sculpted Tapered Fluted Trunk + Lower Root Flare + 4 Asymmetric Major Boughs
  const flare = new THREE.CylinderGeometry(0.205, 0.31, 0.62, 6, 1, true);
  const fPos = flare.getAttribute("position");
  for (let i = 0; i < fPos.count; i++) {
    const px = fPos.getX(i);
    const py = fPos.getY(i);
    const pz = fPos.getZ(i);
    const ang = Math.atan2(pz, px);
    const tBot = THREE.MathUtils.clamp((0.31 - py) / 0.62, 0, 1);
    const flute = 1.0 + 0.14 * tBot * Math.cos(ang * 3.0 + 0.5);
    fPos.setXYZ(i, px * flute, py + 0.30, pz * flute);
  }
  flare.computeVertexNormals();
  baseParts.push(colorGeo(flare, BARK_DARK, 0.78, 1.02, 0.0, 0.62));

  const trunkLo = makeSegment(0, 0.56, 0, 0.06, 1.95, -0.04, 0.205, 0.165, 5, true);
  baseParts.push(colorGeo(trunkLo, BARK_MID, 0.88, 1.04, 0.56, 1.95));

  const trunkHi = makeSegment(0.06, 1.90, -0.04, 0.02, 3.22, 0.03, 0.165, 0.125, 5, true);
  baseParts.push(colorGeo(trunkHi, BARK_LIGHT, 0.92, 1.08, 1.90, 3.22));

  const boughs = [
    [0.05, 2.48, -0.01,  0.96, 4.18,  0.54, 0.095, 0.048],
    [0.04, 2.58,  0.00, -0.92, 4.26, -0.46, 0.092, 0.046],
    [0.03, 2.75,  0.02, -0.42, 4.42,  0.84, 0.082, 0.042],
    [0.02, 2.86,  0.02,  0.48, 4.55, -0.82, 0.078, 0.040],
  ];
  for (const b of boughs) {
    const seg = makeSegment(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 4, true);
    baseParts.push(colorGeo(seg, BARK_MID, 0.88, 1.06, 2.4, 4.6));
  }

  // 4) Lush Multi-Layered Botanical Canopy (6 asymmetric sculpted sub-crowns, bent foliage normals, sunlit-to-shaded AO = 144 tris!)
  const canopyParts = [];
  const lobes = [
    { x:  0.08, y: 6.18, z: -0.05, r: 1.82, sx: 1.12, sy: 0.90, sz: 1.08, detail: 1, tone: 1.08, seed: 1.3 },
    { x: -1.02, y: 4.95, z:  0.64, r: 1.68, sx: 1.16, sy: 0.84, sz: 1.10, detail: 1, tone: 0.99, seed: 2.9 },
    { x:  1.16, y: 5.26, z: -0.58, r: 1.62, sx: 1.14, sy: 0.86, sz: 1.06, detail: 0, tone: 1.04, seed: 4.5 },
    { x: -0.42, y: 4.68, z: -1.04, r: 1.54, sx: 1.16, sy: 0.82, sz: 1.10, detail: 0, tone: 0.93, seed: 6.2 },
    { x:  0.88, y: 4.56, z:  0.94, r: 1.48, sx: 1.12, sy: 0.80, sz: 1.12, detail: 0, tone: 0.97, seed: 8.1 },
    { x: -1.08, y: 5.62, z: -0.44, r: 1.36, sx: 1.10, sy: 0.88, sz: 1.06, detail: 0, tone: 1.03, seed: 10.4 },
  ];

  const centerY = 5.15;
  const invY = 1.0 / (7.85 - 3.10);

  for (let li = 0; li < lobes.length; li++) {
    const l = lobes[li];
    const raw =
      l.detail === 1
        ? new THREE.OctahedronGeometry(l.r, 1)
        : new THREE.IcosahedronGeometry(l.r, 0);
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
      const crinkle =
        1.0 +
        0.13 * Math.sin(ux * 3.8 + l.seed) * Math.cos(uz * 3.4 - l.seed * 0.6) +
        0.08 * Math.sin(uy * 4.2 + ux * 2.8 + l.seed * 1.2);
      const skirtY = uy < -0.15 ? 0.86 : 1.0;
      vx = vx * crinkle * l.sx + l.x;
      vy = vy * crinkle * l.sy * skirtY + l.y;
      vz = vz * crinkle * l.sz + l.z;
      pos.setXYZ(i, vx, vy, vz);
    }

    g.computeVertexNormals();
    const nrm = g.getAttribute("normal");
    const colors = new Float32Array(vCount * 3);

    // Smooth Foliage Bent Normals (88% continuous smooth lobe+canopy radial normals + 12% subtle leaf facet!)
    // Eliminates flat-triangle origami faceting at 0 extra tris while keeping lush multi-cluster botanical depth!
    for (let i = 0; i < vCount; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);

      const lx = (px - l.x) / l.sx;
      const ly = (py - l.y) / l.sy;
      const lz = (pz - l.z) / l.sz;
      const lDist = Math.hypot(lx, ly, lz) || 1.0;

      const rx = px;
      const ry = (py - centerY) * 1.15;
      const rz = pz;
      const rDist = Math.hypot(rx, ry, rz) || 1.0;

      let bx = nrm.getX(i) * 0.12 + (lx / lDist) * 0.36 + (rx / rDist) * 0.52;
      let by = nrm.getY(i) * 0.12 + (ly / lDist) * 0.36 + (ry / rDist) * 0.52;
      let bz = nrm.getZ(i) * 0.12 + (lz / lDist) * 0.36 + (rz / rDist) * 0.52;
      const bLen = Math.hypot(bx, by, bz) || 1.0;
      bx /= bLen;
      by /= bLen;
      bz /= bLen;
      nrm.setXYZ(i, bx, by, bz);

      const hFrac = THREE.MathUtils.clamp((py - 3.10) * invY, 0.0, 1.0);
      const radialAO = THREE.MathUtils.clamp((rDist - 0.65) / 2.25, 0.0, 1.0);
      const upSun = THREE.MathUtils.clamp(by * 0.5 + 0.5, 0.0, 1.0);
      const lum = (0.48 + 0.46 * hFrac + 0.24 * upSun) * (0.76 + 0.24 * radialAO) * l.tone;
      const warmTip = THREE.MathUtils.clamp(hFrac * upSun, 0.0, 1.0);

      colors[i * 3] = Math.min(1.0, lum * (0.94 + 0.20 * warmTip));
      colors[i * 3 + 1] = Math.min(1.0, lum * (1.00 + 0.14 * warmTip));
      colors[i * 3 + 2] = Math.min(1.0, lum * (0.88 - 0.08 * warmTip));
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    canopyParts.push(g);
  }

  return {
    baseGeo: mergeAndDispose(baseParts),
    canopyGeo: mergeAndDispose(canopyParts),
  };
}

// ---------- Kind 3: Classic Green NYC Subway Entrance Stairs, Ornate Cast-Iron Railings & Glowing Green/Red Globes ----------
function createSubwayKioskGeometries() {
  const frameParts = [];
  const globeParts = [];

  // 1) Granite Coping Plinth & Recessed Stepped Stairwell Entry Well (anchored -0.28m into sidewalk)
  const plinth = new THREE.BoxGeometry(4.95, 0.42, 2.38);
  plinth.translate(0, -0.08, 0);
  frameParts.push(colorGeo(plinth, 0xbab6ac, 0.88, 1.05, -0.29, 0.13));

  // Shaded underground stairwell floor & white-tile inner side walls
  const pitWall = new THREE.BoxGeometry(4.42, 0.04, 1.90);
  pitWall.translate(-0.12, 0.135, 0);
  frameParts.push(colorGeo(pitWall, 0x181c22));

  // 7 descending granite stair treads with crisp dark anti-slip nosings
  for (let s = 0; s < 7; s++) {
    const sx = 1.62 - s * 0.54;
    const sy = 0.215 - s * 0.011;
    const shade = Math.max(0x28, 0x74 - s * 0x0b);
    const stepHex = (shade << 16) | ((shade + 2) << 8) | (shade + 5);
    const step = new THREE.BoxGeometry(0.48, 0.042, 1.84);
    step.translate(sx, sy, 0);
    frameParts.push(colorGeo(step, stepHex));

    const nosing = new THREE.BoxGeometry(0.06, 0.046, 1.84);
    nosing.translate(sx + 0.22, sy + 0.004, 0);
    frameParts.push(colorGeo(nosing, 0x22262d));
  }

  // Warm underground station light spill strip inside the deep stairwell end
  const stairGlow = new THREE.PlaneGeometry(1.15, 1.65);
  stairGlow.rotateX(-Math.PI * 0.5);
  stairGlow.translate(-1.58, 0.165, 0);
  globeParts.push(colorGeo(stairGlow, 0xffe4aa));

  // 2) Iconic Cast-Iron Dark-Green NYC MTA Railings & Ornate Corner Posts
  const GREEN = 0x164a32;
  const GREEN_DARK = 0x0e3322;
  const GREEN_TRIM = 0x1e6042;

  const backPanel = new THREE.BoxGeometry(0.14, 1.08, 2.20);
  backPanel.translate(-2.28, 0.66, 0);
  frameParts.push(colorGeo(backPanel, GREEN, 0.86, 1.08, 0.12, 1.20));

  const backRail = new THREE.BoxGeometry(0.22, 0.11, 2.28);
  backRail.translate(-2.28, 1.23, 0);
  frameParts.push(colorGeo(backRail, GREEN_DARK));

  for (const sz of [-1, 1]) {
    const kick = new THREE.BoxGeometry(4.48, 0.34, 0.12);
    kick.translate(-0.04, 0.30, sz * 1.04);
    frameParts.push(colorGeo(kick, GREEN));

    const topRail = new THREE.BoxGeometry(4.58, 0.10, 0.18);
    topRail.translate(-0.04, 1.23, sz * 1.04);
    frameParts.push(colorGeo(topRail, GREEN_DARK));

    const midRail = new THREE.BoxGeometry(4.46, 0.075, 0.10);
    midRail.translate(-0.04, 0.90, sz * 1.04);
    frameParts.push(colorGeo(midRail, GREEN_TRIM));

    // Inner stainless stair grab-handrail descending into stairwell
    const innerHandrail = makeSegment(1.95, 0.98, sz * 0.90, -1.95, 0.56, sz * 0.90, 0.022, 0.022, 4, true);
    frameParts.push(colorGeo(innerHandrail, 0xc8d2dc));

    // Ornate vertical cast-iron balusters + box-newels
    for (let px = -2.24; px <= 2.18; px += 0.55) {
      const isNewel = px < -2.1 || px > 2.0 || Math.abs(px) < 0.15;
      const w = isNewel ? 0.13 : 0.065;
      const post = new THREE.BoxGeometry(w, 1.08, isNewel ? 0.14 : 0.075);
      post.translate(px, 0.67, sz * 1.04);
      frameParts.push(colorGeo(post, isNewel ? GREEN_DARK : GREEN));
    }

    // Tall fluted corner MTA globe standard posts at open entrance throat
    const lampBase = new THREE.CylinderGeometry(0.11, 0.145, 0.72, 6, 1, true);
    lampBase.translate(2.22, 0.50, sz * 1.04);
    frameParts.push(colorGeo(lampBase, GREEN_DARK));

    const lampPost = new THREE.CylinderGeometry(0.066, 0.098, 2.42, 6, 1, true);
    lampPost.translate(2.22, 2.02, sz * 1.04);
    frameParts.push(colorGeo(lampPost, GREEN));

    const globeCollar = new THREE.CylinderGeometry(0.14, 0.095, 0.14, 6, 1, true);
    globeCollar.translate(2.22, 3.16, sz * 1.04);
    frameParts.push(colorGeo(globeCollar, GREEN_DARK));

    // Iconic NYC Subway Entrance Globe: top half takes instanceColor (green OR red!), bottom half stays bright glowing opal!
    const topDome = new THREE.SphereGeometry(0.268, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.52);
    topDome.translate(2.22, 3.36, sz * 1.04);
    globeParts.push(colorGeo(topDome, 0xffffff));

    const botDome = new THREE.SphereGeometry(0.262, 7, 3, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52);
    botDome.translate(2.22, 3.36, sz * 1.04);
    globeParts.push(colorGeo(botDome, 0xf2f7f4));
  }

  // 3) Overhead Black MTA Entrance Marquee Sign w/ White Stripe & Colorful NYC Route Bullets
  const signFrame = new THREE.BoxGeometry(0.18, 0.50, 2.28);
  signFrame.translate(2.22, 2.68, 0);
  frameParts.push(colorGeo(signFrame, GREEN_DARK));

  const signBoard = new THREE.BoxGeometry(0.22, 0.38, 2.10);
  signBoard.translate(2.22, 2.68, 0);
  frameParts.push(colorGeo(signBoard, 0x111419));

  const signStripe = new THREE.BoxGeometry(0.24, 0.050, 2.00);
  signStripe.translate(2.22, 2.82, 0);
  frameParts.push(colorGeo(signStripe, 0xf2f5f8));

  // Crisp NYC MTA line bullets (Red 1/2/3, Blue A/C/E, Green 4/5/6, Orange B/D/F/M) on both faces
  const bulletHex = [0xee352e, 0x0039a6, 0x00933c, 0xff6319];
  for (let b = 0; b < bulletHex.length; b++) {
    const bz = -0.64 + b * 0.24;
    for (const sx of [-1, 1]) {
      const disc = new THREE.CircleGeometry(0.088, 6);
      disc.rotateY(sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      disc.translate(2.22 + sx * 0.116, 2.64, bz);
      frameParts.push(colorGeo(disc, bulletHex[b]));
    }
  }

  // White station-name text bar beside bullets
  const nameBar = new THREE.BoxGeometry(0.232, 0.058, 0.72);
  nameBar.translate(2.22, 2.66, 0.52);
  frameParts.push(colorGeo(nameBar, 0xeef3f8));

  const underLight = new THREE.BoxGeometry(0.12, 0.07, 1.72);
  underLight.translate(2.22, 2.40, 0);
  globeParts.push(colorGeo(underLight, 0xfff4d8));

  return {
    frameGeo: mergeAndDispose(frameParts),
    globeGeo: mergeAndDispose(globeParts),
  };
}

// ---------- Kind 4: Upgraded NYC Classic Cast-Iron Fire Hydrant ----------
function createFireHydrantGeometry() {
  const parts = [];
  const IRON_BODY = 0x242b33;
  const IRON_RIM = 0x353e48;
  const SILVER_CAP = 0xd6dee6;

  // Ground mounting flange plate anchored cleanly into sidewalk (-0.26..0.06m)
  const flange = new THREE.CylinderGeometry(0.19, 0.21, 0.32, 6, 1, false);
  flange.translate(0, -0.10, 0);
  parts.push(colorGeo(flange, IRON_RIM));

  // Tapered cast-iron NYC barrel + collar flange ring
  const barrel = new THREE.CylinderGeometry(0.128, 0.156, 0.62, 6, 1, true);
  barrel.translate(0, 0.35, 0);
  parts.push(colorGeo(barrel, IRON_BODY, 0.84, 1.08, 0.04, 0.66));

  const neckCollar = new THREE.CylinderGeometry(0.165, 0.165, 0.065, 6, 1, false);
  neckCollar.translate(0, 0.64, 0);
  parts.push(colorGeo(neckCollar, IRON_RIM));

  // Iconic silver-painted NYC dome bonnet + pentagonal operating nut
  const bonnet = new THREE.SphereGeometry(0.148, 6, 3, 0, Math.PI * 2, 0, Math.PI * 0.52);
  bonnet.scale(1.0, 1.15, 1.0);
  bonnet.translate(0, 0.66, 0);
  parts.push(colorGeo(bonnet, SILVER_CAP, 0.90, 1.08, 0.66, 0.84));

  const nut = new THREE.CylinderGeometry(0.044, 0.048, 0.085, 5, 1, false);
  nut.translate(0, 0.86, 0);
  parts.push(colorGeo(nut, 0xe4ebf2));

  // Front large steamer nozzle + dual side 2.5" hose nozzles
  const steamer = new THREE.CylinderGeometry(0.068, 0.072, 0.14, 6, 1, false);
  steamer.rotateX(Math.PI * 0.5);
  steamer.translate(0, 0.43, 0.165);
  parts.push(colorGeo(steamer, SILVER_CAP));

  const sideBar = new THREE.CylinderGeometry(0.048, 0.048, 0.41, 6, 1, false);
  sideBar.rotateZ(Math.PI * 0.5);
  sideBar.translate(0, 0.49, 0);
  parts.push(colorGeo(sideBar, SILVER_CAP));

  return mergeAndDispose(parts);
}

// ---------- Kind 5: Upgraded NYC Cemusa Glass & Steel Bus Stop Shelter ----------
function createBusShelterGeometries() {
  const frameParts = [];
  const DARK_STEEL = 0x252b33;
  const TRIM_SILVER = 0xa8b2be;

  // Sleek cantilevered roof canopy + stainless edge fascia + warm ceiling soffit trim
  const roof = new THREE.BoxGeometry(3.92, 0.11, 1.68);
  roof.translate(0, 2.52, 0.02);
  frameParts.push(colorGeo(roof, DARK_STEEL, 0.90, 1.06, 2.46, 2.58));

  const fasciaF = new THREE.BoxGeometry(3.96, 0.055, 0.045);
  fasciaF.translate(0, 2.53, 0.86);
  frameParts.push(colorGeo(fasciaF, TRIM_SILVER));
  const fasciaB = new THREE.BoxGeometry(3.96, 0.055, 0.045);
  fasciaB.translate(0, 2.53, -0.82);
  frameParts.push(colorGeo(fasciaB, TRIM_SILVER));

  const soffit = new THREE.BoxGeometry(3.64, 0.025, 1.42);
  soffit.translate(0, 2.455, 0.02);
  frameParts.push(colorGeo(soffit, 0x626b75));

  for (const cx of [-1.78, -0.58, 0.58, 1.78]) {
    const col = new THREE.BoxGeometry(0.095, 2.76, 0.095);
    col.translate(cx, 1.10, -0.68);
    frameParts.push(colorGeo(col, DARK_STEEL));

    const foot = new THREE.BoxGeometry(0.18, 0.34, 0.18);
    foot.translate(cx, -0.10, -0.68);
    frameParts.push(colorGeo(foot, 0x3b424c));
  }

  const topRail = new THREE.BoxGeometry(3.56, 0.07, 0.07);
  topRail.translate(0, 2.40, -0.68);
  frameParts.push(colorGeo(topRail, DARK_STEEL));
  const botRail = new THREE.BoxGeometry(3.56, 0.07, 0.07);
  botRail.translate(0, 0.24, -0.68);
  frameParts.push(colorGeo(botRail, DARK_STEEL));

  // Double-sided illuminated ad vitrine frame on left end
  const adFrameFront = new THREE.BoxGeometry(0.18, 2.68, 0.12);
  adFrameFront.translate(-1.78, 1.08, 0.60);
  frameParts.push(colorGeo(adFrameFront, DARK_STEEL));
  const adFrameTop = new THREE.BoxGeometry(0.18, 0.14, 1.34);
  adFrameTop.translate(-1.78, 2.38, -0.04);
  frameParts.push(colorGeo(adFrameTop, DARK_STEEL));
  const adFrameBot = new THREE.BoxGeometry(0.18, 0.24, 1.34);
  adFrameBot.translate(-1.78, 0.22, -0.04);
  frameParts.push(colorGeo(adFrameBot, DARK_STEEL));

  // Right side column + authentic NYC MTA blue bus-stop lollipop blade sign + schedule case
  const rightMidCol = new THREE.BoxGeometry(0.085, 2.76, 0.085);
  rightMidCol.translate(1.78, 1.10, 0.20);
  frameParts.push(colorGeo(rightMidCol, DARK_STEEL));

  const mtaSign = new THREE.BoxGeometry(0.06, 0.28, 0.60);
  mtaSign.translate(1.78, 2.28, 0.52);
  frameParts.push(colorGeo(mtaSign, 0x005cb8));
  const mtaBadge = new THREE.BoxGeometry(0.072, 0.12, 0.42);
  mtaBadge.translate(1.78, 2.28, 0.52);
  frameParts.push(colorGeo(mtaBadge, 0xeef4fa));

  // Slatted metal bench + ergonomic anti-sleep armrests
  const benchSeat = new THREE.BoxGeometry(2.10, 0.065, 0.44);
  benchSeat.translate(0.32, 0.48, -0.34);
  frameParts.push(colorGeo(benchSeat, 0x4b5460));
  const benchBack = new THREE.BoxGeometry(2.10, 0.28, 0.05);
  benchBack.translate(0.32, 0.72, -0.54);
  frameParts.push(colorGeo(benchBack, 0x404854));
  for (const bx of [-0.46, 0.32, 1.10]) {
    const leg = new THREE.BoxGeometry(0.07, 0.74, 0.36);
    leg.translate(bx, 0.11, -0.34);
    frameParts.push(colorGeo(leg, DARK_STEEL));
    const arm = new THREE.BoxGeometry(0.042, 0.22, 0.40);
    arm.translate(bx, 0.61, -0.34);
    frameParts.push(colorGeo(arm, TRIM_SILVER));
  }

  const glassParts = [];
  const rearGlass = new THREE.BoxGeometry(3.48, 2.10, 0.03);
  rearGlass.translate(0, 1.32, -0.68);
  glassParts.push(prepPlainGeo(rearGlass));

  const sideGlass = new THREE.BoxGeometry(0.03, 2.10, 0.82);
  sideGlass.translate(1.78, 1.32, -0.24);
  glassParts.push(prepPlainGeo(sideGlass));

  const adParts = [];
  const adHeader = new THREE.BoxGeometry(0.155, 0.22, 1.08);
  adHeader.translate(-1.78, 2.14, -0.04);
  adParts.push(colorGeo(adHeader, 0xf2f0ea));

  const adArtwork = new THREE.BoxGeometry(0.155, 1.46, 1.08);
  adArtwork.translate(-1.78, 1.29, -0.04);
  adParts.push(colorGeo(adArtwork, 0xffffff, 0.86, 1.04, 0.56, 2.02));

  const adFooter = new THREE.BoxGeometry(0.155, 0.20, 1.08);
  adFooter.translate(-1.78, 0.45, -0.04);
  adParts.push(colorGeo(adFooter, 0xe8e6e0));

  // Overhead warm ceiling LED light bar inside bus shelter canopy
  const roofLight = new THREE.BoxGeometry(2.60, 0.03, 0.16);
  roofLight.translate(0.25, 2.435, -0.10);
  adParts.push(colorGeo(roofLight, 0xfff5dc));

  return {
    frameGeo: mergeAndDispose(frameParts),
    glassGeo: mergeAndDispose(glassParts),
    adGeo: mergeAndDispose(adParts),
  };
}

// ---------- Kind 6A: Sidewalk Granite Planter Box + Classic Navy-Blue USPS Mailbox ----------
function createPlanterMailboxGeometry() {
  const parts = [];

  const pBox = new THREE.BoxGeometry(1.14, 0.86, 0.74);
  pBox.translate(-0.36, 0.17, 0);
  parts.push(colorGeo(pBox, 0xc8c3b9, 0.88, 1.04, -0.26, 0.60));

  const pCoping = new THREE.BoxGeometry(1.24, 0.10, 0.82);
  pCoping.translate(-0.36, 0.63, 0);
  parts.push(colorGeo(pCoping, 0xddd8ce));

  // Sculpted multi-tuft evergreen shrubs (octahedral botanical tufts instead of flat balls)
  const shrubs = [
    { x: -0.54, y: 0.96, z: 0.04, r: 0.34, sx: 1.26, sy: 0.94, sz: 1.04, hex: 0x3b6e35 },
    { x: -0.22, y: 1.02, z: -0.04, r: 0.31, sx: 1.18, sy: 0.98, sz: 1.04, hex: 0x4b823f },
    { x: -0.02, y: 0.88, z: 0.06, r: 0.24, sx: 1.12, sy: 0.88, sz: 1.02, hex: 0x569047 },
  ];
  for (const s of shrubs) {
    const g = new THREE.IcosahedronGeometry(s.r, 0);
    g.scale(s.sx, s.sy, s.sz);
    g.translate(s.x, s.y, s.z);
    parts.push(colorGeo(g, s.hex, 0.72, 1.10, 0.62, 1.38));
  }

  const USPS_NAVY = 0x183c73;
  const USPS_DARK = 0x112b54;
  const mx = 0.68;

  const mBody = new THREE.BoxGeometry(0.54, 1.26, 0.54);
  mBody.translate(mx, 0.37, 0);
  parts.push(colorGeo(mBody, USPS_NAVY, 0.76, 1.06, -0.26, 1.00));

  const mVault = new THREE.CylinderGeometry(0.27, 0.27, 0.54, 5, 1, false, 0, Math.PI);
  mVault.rotateZ(Math.PI * 0.5);
  mVault.translate(mx, 1.00, 0);
  parts.push(colorGeo(mVault, USPS_NAVY, 0.92, 1.10, 1.00, 1.27));

  const chute = new THREE.BoxGeometry(0.38, 0.16, 0.12);
  chute.translate(mx, 1.01, 0.28);
  parts.push(colorGeo(chute, USPS_DARK));

  const emblem = new THREE.BoxGeometry(0.32, 0.14, 0.56);
  emblem.translate(mx, 0.76, 0);
  parts.push(colorGeo(emblem, 0xecf1f7));

  return mergeAndDispose(parts);
}

// ---------- Kind 6B: Authentic NYC LinkNYC Slim Brushed-Aluminum Wi-Fi Kiosk (Batched in 800m Tiles!) ----------
function createLinkNycKioskGeometries() {
  const bodyParts = [];
  const screenParts = [];
  const ALU_SILVER = 0xcfd6df;
  const BEZEL_DARK = 0x1d222a;
  const BASE_CHARCOAL = 0x262c34;

  // Compact sidewalk foundation plinth anchored -0.24m
  bodyParts.push(makeNoBottomBox(0.94, 0.34, 0.34, 0, -0.07, 0, BASE_CHARCOAL));

  // Sleek brushed-aluminum slim NYC LinkNYC monolith (0.90m W x 2.86m H x 0.24m D)
  bodyParts.push(makeNoBottomBox(0.90, 2.74, 0.24, 0, 1.47, 0, ALU_SILVER, 0.90, 1.08, 0.10, 2.84));
  // Rounded brushed-silver crown cap
  const crown = new THREE.CylinderGeometry(0.12, 0.12, 0.90, 6, 1, false);
  crown.rotateZ(Math.PI * 0.5);
  crown.translate(0, 2.84, 0);
  bodyParts.push(colorGeo(crown, ALU_SILVER));

  // Matte black recessed screen bezels on BOTH front (+Z) & back (-Z) faces
  bodyParts.push(makeNoBottomBox(0.76, 1.62, 0.254, 0, 1.72, 0, BEZEL_DARK));

  // Side interactive Android tablet strip + crimson 911 button accent
  bodyParts.push(makeNoBottomBox(0.03, 0.42, 0.16, 0.455, 1.28, 0, BEZEL_DARK));
  bodyParts.push(makeNoBottomBox(0.034, 0.07, 0.07, 0.458, 0.96, 0, 0xd82822));

  // Dual glowing 55" high-brightness LinkNYC digital ad/map display screens (baked into tile.glow!)
  for (const sz of [-1, 1]) {
    const scr = new THREE.PlaneGeometry(0.68, 1.46);
    if (sz < 0) scr.rotateY(Math.PI);
    scr.translate(0, 1.72, sz * 0.132);
    screenParts.push(colorGeo(scr, 0xffffff, 0.88, 1.06, 0.99, 2.45));
  }

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    screenGeo: mergeAndDispose(screenParts),
  };
}

// ---------- Kind 6C: Authentic NYC DOT ParkNYC Solar Muni-Meter Pay Station + Wire Litter Basket (Batched in 800m Tiles!) ----------
function createParkNycMeterGeometries() {
  const bodyParts = [];
  const screenParts = [];
  const METER_SLATE = 0x2b313a;
  const PARKNYC_TEAL = 0x008b74;
  const SOLAR_BLUE = 0x1a2c48;
  const STEEL_FACE = 0xbac3ce;
  const BASKET_GREEN = 0x1c4a35;
  const BASKET_STEEL = 0xb6c0cc;

  // 1) Slim ParkNYC Solar Muni-Meter Kiosk at x = -0.26m (anchored -0.24m)
  const mx = -0.26;
  bodyParts.push(makeNoBottomBox(0.42, 0.32, 0.36, mx, -0.08, 0, 0x22272e));
  bodyParts.push(makeNoBottomBox(0.36, 1.54, 0.28, mx, 0.85, 0, METER_SLATE, 0.88, 1.06, 0.08, 1.62));

  // Signature teal-green ParkNYC crown band + white "P" emblem strip
  bodyParts.push(makeNoBottomBox(0.375, 0.26, 0.295, mx, 1.50, 0, PARKNYC_TEAL));
  bodyParts.push(makeNoBottomBox(0.16, 0.14, 0.308, mx, 1.50, 0, 0xf2f6fa));

  // Angled photovoltaic solar panel top cap
  const solar = makeNoBottomBox(0.38, 0.055, 0.32, 0, 0, 0, SOLAR_BLUE);
  solar.rotateX(0.24);
  solar.translate(mx, 1.67, -0.01);
  bodyParts.push(solar);

  // Recessed brushed-steel keypad / card faceplate
  bodyParts.push(makeNoBottomBox(0.26, 0.58, 0.03, mx, 1.02, 0.145, STEEL_FACE));

  // Backlit cyan LCD screen (baked into tile.glow!)
  const lcd = new THREE.PlaneGeometry(0.18, 0.13);
  lcd.translate(mx, 1.24, 0.165);
  screenParts.push(colorGeo(lcd, 0xb8f4ff));

  // 2) Companion NYC Dark-Green & Stainless Cylindrical Wire Litter Basket at x = +0.44m
  const bx = 0.44;
  const basket = new THREE.CylinderGeometry(0.23, 0.18, 0.96, 6, 1, true);
  basket.translate(bx, 0.28, 0.02);
  bodyParts.push(colorGeo(basket, BASKET_GREEN, 0.78, 1.08, -0.20, 0.76));

  const mouth = new THREE.CircleGeometry(0.22, 6);
  mouth.rotateX(-Math.PI * 0.5);
  mouth.translate(bx, 0.74, 0.02);
  bodyParts.push(colorGeo(mouth, 0x151920));

  const rim = new THREE.CylinderGeometry(0.242, 0.242, 0.06, 6, 1, true);
  rim.translate(bx, 0.75, 0.02);
  bodyParts.push(colorGeo(rim, BASKET_STEEL));

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    screenGeo: mergeAndDispose(screenParts),
  };
}

// ---------- Curbside Parked Cars (Strictly Side-Street Curb Aligned, Batched into Existing 800m Tiles -> 0 Extra Draw Calls!) ----------
function createParkedCarGeometries(isCompactSuv = false) {
  const bodyParts = [];
  const glassParts = [];
  const trimParts = [];

  if (!isCompactSuv) {
    // Sleek NYC Parked Sedan (1.84m W x 4.38m L, tires flush at y = 0, facing +Z)
    bodyParts.push(makeNoBottomBox(1.82, 0.58, 4.34, 0, 0.62, 0, 0xffffff, 0.86, 1.06, 0.33, 0.91));
    bodyParts.push(makeNoBottomBox(1.72, 0.15, 1.26, 0, 0.98, 1.38, 0xffffff, 0.94, 1.06, 0.90, 1.06));
    bodyParts.push(makeNoBottomBox(1.72, 0.14, 0.88, 0, 0.98, -1.58, 0xffffff, 0.92, 1.05, 0.90, 1.05));
    bodyParts.push(makeNoBottomBox(1.48, 0.08, 2.04, 0, 1.46, -0.10, 0xffffff));

    // Tapered dark reflective cabin glass + chrome front trim + alloy rims
    const glass = new THREE.CylinderGeometry(0.98, 1.18, 0.48, 4);
    glass.rotateY(Math.PI * 0.25);
    glass.scale(1.02, 1.0, 1.42);
    glass.translate(0, 1.18, -0.10);
    glassParts.push(colorGeo(glass, 0x162436, 0.85, 1.16, 0.94, 1.42));

    glassParts.push(makeNoBottomBox(0.88, 0.045, 0.06, 0, 0.74, 2.18, 0xcfd8e2));

    // Bumpers, grille, NY license plate, headlights/taillights lens accents, and 4 flush tires
    trimParts.push(makeNoBottomBox(1.86, 0.20, 0.14, 0, 0.38, 2.16, 0x1e2228));
    trimParts.push(makeNoBottomBox(1.86, 0.20, 0.14, 0, 0.38, -2.16, 0x1e2228));
    trimParts.push(makeNoBottomBox(0.84, 0.18, 0.06, 0, 0.64, 2.17, 0x15181d));
    trimParts.push(makeNoBottomBox(0.36, 0.12, 0.04, 0, 0.56, -2.18, 0xe8ca6a));
    // Subtle unlit headlight & ruby taillight lenses
    for (const sx of [-0.66, 0.66]) {
      glassParts.push(makeNoBottomBox(0.32, 0.14, 0.05, sx, 0.74, 2.17, 0xdbe6f2));
      trimParts.push(makeNoBottomBox(0.34, 0.13, 0.05, sx, 0.76, -2.17, 0x8c181a));
    }
    for (const wx of [-0.84, 0.84]) {
      const sgn = wx > 0 ? 1 : -1;
      for (const wz of [-1.30, 1.30]) {
        const tire = new THREE.CylinderGeometry(0.30, 0.30, 0.22, 6, 1, true);
        tire.rotateZ(Math.PI * 0.5);
        tire.translate(wx, 0.30, wz);
        trimParts.push(colorGeo(tire, 0x181b20));

        const sidewall = new THREE.CircleGeometry(0.30, 6);
        sidewall.rotateY(sgn > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        sidewall.translate(wx + sgn * 0.11, 0.30, wz);
        trimParts.push(colorGeo(sidewall, 0x1c2026));

        const rim = new THREE.CircleGeometry(0.165, 6);
        rim.rotateY(sgn > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        rim.translate(wx + sgn * 0.116, 0.30, wz);
        glassParts.push(colorGeo(rim, 0xb8c2ce));
      }
    }
  } else {
    // Sleek NYC Parked Crossover / Compact SUV (1.88m W x 4.52m L, tires flush at y = 0, facing +Z)
    bodyParts.push(makeNoBottomBox(1.86, 0.70, 4.48, 0, 0.72, 0, 0xffffff, 0.86, 1.06, 0.37, 1.07));
    bodyParts.push(makeNoBottomBox(1.78, 0.18, 1.24, 0, 1.14, 1.50, 0xffffff, 0.94, 1.06, 1.05, 1.23));
    bodyParts.push(makeNoBottomBox(1.68, 0.09, 2.76, 0, 1.70, -0.54, 0xffffff));
    bodyParts.push(makeNoBottomBox(1.76, 0.54, 0.22, 0, 1.40, -2.12, 0xffffff));

    const cabinGlass = makeNoBottomBox(1.70, 0.52, 2.54, 0, 1.40, -0.48, 0x131f2e, 0.86, 1.16, 1.14, 1.66);
    glassParts.push(cabinGlass);
    const wind = makeNoBottomBox(1.66, 0.56, 0.14, 0, 0, 0, 0x18293d);
    wind.rotateX(-0.34);
    wind.translate(0, 1.38, 0.84);
    glassParts.push(wind);
    glassParts.push(makeNoBottomBox(1.02, 0.32, 0.06, 0, 0.84, 2.25, 0xc2ccd8));

    trimParts.push(makeNoBottomBox(1.90, 0.24, 0.16, 0, 0.42, 2.24, 0x1c2026));
    trimParts.push(makeNoBottomBox(1.90, 0.24, 0.16, 0, 0.42, -2.24, 0x1c2026));
    trimParts.push(makeNoBottomBox(0.36, 0.12, 0.04, 0, 0.66, -2.25, 0xe8ca6a));
    for (const sx of [-0.68, 0.68]) {
      glassParts.push(makeNoBottomBox(0.30, 0.16, 0.05, sx, 0.88, 2.25, 0xdbe6f2));
      trimParts.push(makeNoBottomBox(0.28, 0.22, 0.05, sx, 0.94, -2.25, 0x8c181a));
    }
    for (const wx of [-0.88, 0.88]) {
      const sgn = wx > 0 ? 1 : -1;
      for (const wz of [-1.38, 1.38]) {
        const tire = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 6, 1, true);
        tire.rotateZ(Math.PI * 0.5);
        tire.translate(wx, 0.35, wz);
        trimParts.push(colorGeo(tire, 0x171a20));

        const sidewall = new THREE.CircleGeometry(0.35, 6);
        sidewall.rotateY(sgn > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        sidewall.translate(wx + sgn * 0.12, 0.35, wz);
        trimParts.push(colorGeo(sidewall, 0x1b1f26));

        const rim = new THREE.CircleGeometry(0.20, 6);
        rim.rotateY(sgn > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        rim.translate(wx + sgn * 0.126, 0.35, wz);
        glassParts.push(colorGeo(rim, 0xbec8d4));
      }
    }
  }

  return {
    bodyGeo: mergeAndDispose(bodyParts),
    glassGeo: mergeAndDispose(glassParts),
    trimGeo: mergeAndDispose(trimParts),
  };
}

// ---------- Kind 7: Ground-Floor 3D Commercial Storefront Awning / Canopy ----------
function createStorefrontAwningGeometry() {
  const parts = [];
  const halfW = 2.75;
  const zBack = -0.18;
  const zFront = 1.80;
  const yTop = 4.02;
  const yFront = 3.36;

  const slopeDx = zFront - zBack;
  const slopeDy = yFront - yTop;
  const slopeLen = Math.hypot(slopeDx, slopeDy);
  const slopeAngle = Math.atan2(-slopeDy, slopeDx);

  const canopySlab = new THREE.BoxGeometry(halfW * 2.0, 0.06, slopeLen);
  canopySlab.rotateX(slopeAngle);
  canopySlab.translate(0, (yTop + yFront) * 0.5, (zBack + zFront) * 0.5);
  parts.push(colorGeo(canopySlab, 0xffffff, 0.82, 1.06, yFront - 0.04, yTop + 0.04));

  const valance = new THREE.BoxGeometry(halfW * 2.01, 0.28, 0.045);
  valance.translate(0, yFront - 0.13, zFront);
  parts.push(colorGeo(valance, 0xf2f2f2, 0.84, 1.02, yFront - 0.27, yFront + 0.01));

  function addSideGusset(sx) {
    const xOut = sx * (halfW - 0.02);
    const xIn = sx * (halfW - 0.06);
    const x0 = Math.min(xOut, xIn);
    const x1 = Math.max(xOut, xIn);
    const p = [
      x1, yTop, zBack,   x1, yFront, zFront, x1, yFront, zBack,
      x0, yTop, zBack,   x0, yFront, zBack,  x0, yFront, zFront,
    ];
    parts.push(makeColoredTris(p, 0xebebeb, 0.78, 1.0, yFront, yTop));
  }
  addSideGusset(-1);
  addSideGusset(1);

  const ledger = new THREE.BoxGeometry(halfW * 2.02, 0.09, 0.12);
  ledger.translate(0, yTop, zBack + 0.02);
  parts.push(colorGeo(ledger, 0x262a30));

  for (const bx of [-2.56, 2.56]) {
    const brace = makeSegment(bx, yFront - 0.48, zBack + 0.06, bx, yFront + 0.12, zFront - 0.32, 0.026, 0.024, 4, true);
    parts.push(colorGeo(brace, 0x2a2f36));
  }

  return mergeAndDispose(parts);
}

// ---------- Kind 8: NYC Citi Bike Blue Docking Station (<= 140 tris, 6 royal-blue bikes + rail + map kiosk!) ----------
function createCitiBikeDockGeometry() {
  const parts = [];
  const CITI_BLUE = 0x0058c4; // Iconic NYC Citi Bike royal blue
  const CITI_BRIGHT = 0x0c74e8;
  const TIRE_DARK = 0x1e222a;
  const SILVER_RAIL = 0x9aa4b2;
  const BASE_STEEL = 0x2a303a;

  // 1) Compact curb docking base plate (5.04m along curb ±X, 0.56m deep, anchored to -0.25m, 10 tris)
  parts.push(makeNoBottomBox(5.04, 0.30, 0.56, 0, -0.10, -0.04, BASE_STEEL));

  // 2) Brushed silver steel docking beam along -Z = -0.22m (4.28m long, 10 tris)
  parts.push(makeNoBottomBox(4.28, 0.46, 0.14, 0.24, 0.28, -0.22, SILVER_RAIL, 0.86, 1.08, 0.05, 0.51));

  // 3) Iconic Citi Bike Royal-Blue Map & Payment Kiosk totem at -X = -2.26m (10 tris + 2-tri crisp white map screen = 12 tris)
  parts.push(makeNoBottomBox(0.42, 2.02, 0.16, -2.26, 1.05, -0.14, CITI_BLUE, 0.84, 1.12, 0.04, 2.06));
  // Crisp white/ice-blue street map graphic panel on front (+Z) of kiosk (2 tris)
  parts.push(
    makeColoredTris(
      [
        -2.43, 1.16, -0.055,  -2.09, 1.16, -0.055,  -2.09, 1.88, -0.055,
        -2.43, 1.16, -0.055,  -2.09, 1.88, -0.055,  -2.43, 1.88, -0.055,
      ],
      0xe8f3ff
    )
  );

  // Helper: 4-triangle hexagon tire wheel disc in YZ plane at x = bx
  function addHexWheel(bx, cy, cz, r) {
    const pts = [];
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      pts.push([bx, cy + Math.sin(a) * r, cz + Math.cos(a) * r]);
    }
    const p = [];
    for (let k = 1; k <= 4; k++) {
      p.push(
        pts[0][0], pts[0][1], pts[0][2],
        pts[k][0], pts[k][1], pts[k][2],
        pts[k + 1][0], pts[k + 1][1], pts[k + 1][2]
      );
    }
    parts.push(makeColoredTris(p, TIRE_DARK));
  }

  // 4) Row of 6 Iconic Royal-Blue NYC Citi Bikes docked along rack (18 tris/bike * 6 = 108 tris -> grand total = 140 tris!)
  const bikeXs = [-1.50, -0.82, -0.14, 0.54, 1.22, 1.90];
  for (let i = 0; i < bikeXs.length; i++) {
    const bx = bikeXs[i];
    // Front wheel (docked into silver rack at z = 0.06) + Rear wheel (at z = 0.94): 4 + 4 = 8 tris
    addHexWheel(bx, 0.30, 0.06, 0.29);
    addHexWheel(bx, 0.30, 0.94, 0.29);

    // Royal-blue Citi Bike side frame & signature solid blue rear skirt guard (YZ quad = 2 tris)
    parts.push(
      makeColoredTris(
        [
          bx, 0.34, 0.14,  bx, 0.34, 1.06,  bx, 0.80, 1.02,
          bx, 0.34, 0.14,  bx, 0.80, 1.02,  bx, 0.86, 0.16,
        ],
        CITI_BLUE,
        0.86,
        1.08,
        0.34,
        0.86
      )
    );

    // Bright royal-blue top frame/saddle/rear-fender strip (XZ top strip = 2 tris, reads cleanly from aerial!)
    const hw = 0.085;
    parts.push(
      makeColoredTris(
        [
          bx - hw, 0.78, 0.18,  bx + hw, 0.78, 0.18,  bx + hw, 0.74, 1.12,
          bx - hw, 0.78, 0.18,  bx + hw, 0.74, 1.12,  bx - hw, 0.74, 1.12,
        ],
        CITI_BRIGHT
      )
    );

    // Signature silver-blue front Citi Bike basket + wide handlebar bar (top tray 2 tris + front face 2 tris + upright stem 2 tris = 6 tris)
    const bW = 0.18;
    parts.push(
      makeColoredTris(
        [
          // Basket top & handlebar crossbar (reads clearly from above!)
          bx - bW, 0.92, -0.08,  bx + bW, 0.92, -0.08,  bx + bW, 0.92, 0.18,
          bx - bW, 0.92, -0.08,  bx + bW, 0.92, 0.18,   bx - bW, 0.92, 0.18,
          // Basket front silver-blue face
          bx - bW, 0.74, -0.08,  bx + bW, 0.74, -0.08,  bx + bW, 0.92, -0.08,
          bx - bW, 0.74, -0.08,  bx + bW, 0.92, -0.08,  bx - bW, 0.92, -0.08,
        ],
        0xd4e4f7
      )
    );
    // Royal-blue handlebar stem / front fork upright (2 tris)
    parts.push(
      makeColoredTris(
        [
          bx - 0.04, 0.34, 0.06,  bx + 0.04, 0.34, 0.06,  bx + 0.04, 0.96, 0.14,
          bx - 0.04, 0.34, 0.06,  bx + 0.04, 0.96, 0.14,  bx - 0.04, 0.96, 0.14,
        ],
        CITI_BLUE
      )
    );
  }

  return mergeAndDispose(parts);
}

// ---------- Kind 9: Iconic NYC Con Ed Orange-White Striped Steam Chimney + GPU Rising Steam Plumes ----------
function createSteamVentGeometries() {
  const chimneyParts = [];
  const CONED_ORANGE = 0xf05a1a;
  const CONED_WHITE = 0xf4f6f8;
  const IRON_DARK = 0x292f37;

  // Heavy cast-iron street manhole steam collar anchored flush below sidewalk/curb (y = -0.26..0.16m)
  const collar = new THREE.CylinderGeometry(0.32, 0.36, 0.42, 6, 1, false);
  collar.translate(0, -0.05, 0);
  chimneyParts.push(colorGeo(collar, IRON_DARK));

  // 5 alternating Con Ed Orange / Crisp White tapered cylindrical steam stack bands (y = 0.16..3.00m)
  const bands = [
    { y0: 0.16, y1: 0.74, r0: 0.225, r1: 0.214, hex: CONED_ORANGE },
    { y0: 0.74, y1: 1.30, r0: 0.214, r1: 0.204, hex: CONED_WHITE },
    { y0: 1.30, y1: 1.86, r0: 0.204, r1: 0.194, hex: CONED_ORANGE },
    { y0: 1.86, y1: 2.42, r0: 0.194, r1: 0.184, hex: CONED_WHITE },
    { y0: 2.42, y1: 2.98, r0: 0.184, r1: 0.175, hex: CONED_ORANGE },
  ];
  for (const b of bands) {
    const h = b.y1 - b.y0;
    const seg = new THREE.CylinderGeometry(b.r1, b.r0, h, 6, 1, true);
    seg.translate(0, (b.y0 + b.y1) * 0.5, 0);
    chimneyParts.push(colorGeo(seg, b.hex, 0.90, 1.06, b.y0, b.y1));
  }

  // Steel exhaust lip collar & dark recessed top flue mouth at y = 3.00m
  const lip = new THREE.CylinderGeometry(0.205, 0.205, 0.08, 6, 1, true);
  lip.translate(0, 2.98, 0);
  chimneyParts.push(colorGeo(lip, 0x3a414a));

  const flueCap = new THREE.CircleGeometry(0.18, 6);
  flueCap.rotateX(-Math.PI * 0.5);
  flueCap.translate(0, 2.96, 0);
  chimneyParts.push(colorGeo(flueCap, 0x181c22));

  // Part B: GPU-Animated Soft Rising Steam Plume Geometry (8 fuller staggered puffs x 2 crossed quads = 32 tris!)
  // Custom vertex attribute `aSteamInfo` = vec4(u [-1..1], v [-1..1], puffPhase [0..1], quadAzimuth [rad])
  const PUFF_COUNT = 8;
  const QUADS_PER_PUFF = 2;
  const totalQuads = PUFF_COUNT * QUADS_PER_PUFF;
  const positions = new Float32Array(totalQuads * 6 * 3);
  const steamInfo = new Float32Array(totalQuads * 6 * 4);

  const quadCorners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ];

  let pIdx = 0;
  let sIdx = 0;
  for (let p = 0; p < PUFF_COUNT; p++) {
    const phase = p / PUFF_COUNT;
    const baseAz = (p * 0.78539816) % Math.PI; // Staggered 45° rotations for 360° volumetric fullness
    // Placeholder geometry bounds covering full y = 3..18m rising plume so computeBoundingBox() is accurate!
    const approxY = 3.2 + phase * 15.0;
    const approxR = 0.65 + phase * 2.85;
    for (let q = 0; q < QUADS_PER_PUFF; q++) {
      const az = baseAz + q * (Math.PI * 0.5);
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      for (let c = 0; c < 6; c++) {
        const u = quadCorners[c][0];
        const v = quadCorners[c][1];
        positions[pIdx++] = u * approxR * ca;
        positions[pIdx++] = approxY + v * approxR;
        positions[pIdx++] = u * approxR * sa;

        steamInfo[sIdx++] = u;
        steamInfo[sIdx++] = v;
        steamInfo[sIdx++] = phase;
        steamInfo[sIdx++] = az;
      }
    }
  }

  const steamGeo = new THREE.BufferGeometry();
  steamGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  steamGeo.setAttribute("aSteamInfo", new THREE.BufferAttribute(steamInfo, 4));
  steamGeo.computeBoundingBox();
  steamGeo.computeBoundingSphere();

  return {
    chimneyGeo: mergeAndDispose(chimneyParts),
    steamGeo,
  };
}

function createSteamPlumeMaterial(sharedUniforms) {
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  steamMat.customProgramCacheKey = () => "nyc-coned-steam-plume-v2";

  steamMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uNightFactor = sharedUniforms.uNightFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        attribute vec4 aSteamInfo;
        varying vec2 vSteamUv;
        varying float vSteamLife;
        varying float vSteamSeed;`
      )
      .replace(
        "#include <project_vertex>",
        `float stSeed = 0.0;
        #ifdef USE_INSTANCING
          stSeed = fract( sin( instanceMatrix[3].x * 0.0173 + instanceMatrix[3].z * 0.0291 ) * 43758.5453 );
        #endif
        float stLife = fract( uTime * 0.22 + stSeed + aSteamInfo.z );
        float stLifeSafe = max( stLife, 1e-4 );
        vSteamUv = aSteamInfo.xy;
        vSteamLife = stLife;
        vSteamSeed = stSeed;

        float stRiseY = 3.02 + pow( stLifeSafe, 0.86 ) * 15.0;
        float stRadius = 0.62 + pow( stLifeSafe, 0.72 ) * 2.85;
        float stAngle = aSteamInfo.w + stLife * 0.85 * ( stSeed > 0.5 ? 1.0 : -1.0 );
        float stCos = cos( stAngle );
        float stSin = sin( stAngle );
        float stCurlX = sin( uTime * 1.15 + stLife * 5.2 + stSeed * 6.28318 ) * ( 0.16 + stLife * 0.92 );
        float stCurlZ = cos( uTime * 0.95 + stLife * 4.6 + stSeed * 9.42477 ) * ( 0.16 + stLife * 0.92 );
        float stTilt = 0.32 * aSteamInfo.y * stRadius;

        vec3 stLocalPos = vec3(
          stCurlX + ( aSteamInfo.x * stRadius ) * stCos - stTilt * stSin,
          stRiseY + aSteamInfo.y * stRadius * 0.92,
          stCurlZ + ( aSteamInfo.x * stRadius ) * stSin + stTilt * stCos
        );

        vec4 mvPosition = vec4( stLocalPos, 1.0 );
        #ifdef USE_BATCHING
          mvPosition = batchingMatrix * mvPosition;
        #endif
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        // Cohesive prevailing Manhattan breeze drift in world space (+X east, -Z north)
        float stDrift = stLife * stLife;
        mvPosition.x += stDrift * 4.2;
        mvPosition.z -= stDrift * 2.4;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform float uNightFactor;
        varying vec2 vSteamUv;
        varying float vSteamLife;
        varying float vSteamSeed;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float stR = length( vSteamUv );
        if ( stR >= 1.0 ) discard;
        float stBase = smoothstep( 1.0, 0.06, stR );
        float stN1 = sin( vSteamUv.x * 4.2 + vSteamLife * 6.0 + vSteamSeed * 12.566 );
        float stN2 = cos( vSteamUv.y * 4.6 - vSteamLife * 5.0 + vSteamSeed * 8.141 );
        float stWisp = 0.76 + 0.24 * ( stN1 * stN2 );
        float stPuff = pow( max( stBase, 1e-4 ), 1.25 ) * stWisp;
        float stFadeIn = smoothstep( 0.0, 0.09, vSteamLife );
        float stFadeOut = 1.0 - smoothstep( 0.48, 1.0, vSteamLife );
        float stAlpha = clamp( stPuff * stFadeIn * stFadeOut * ( 0.78 - uNightFactor * 0.18 ), 0.0, 0.85 );
        if ( stAlpha < 0.008 ) discard;
        // Volumetric sunlit crest vs cool-blue underside self-shadow contrast (crisp in daylight & dusk/night!)
        float stShade = clamp( 0.5 + 0.5 * vSteamUv.y, 0.0, 1.0 );
        vec3 stDayCol = mix( vec3( 0.84, 0.88, 0.94 ), vec3( 1.0, 1.0, 1.0 ), stShade );
        vec3 stNightCol = mix( vec3( 0.60, 0.57, 0.54 ), vec3( 0.76, 0.74, 0.70 ), stShade );
        diffuseColor.rgb = mix( stDayCol, stNightCol, uNightFactor );
        diffuseColor.a = stAlpha;`
      );
  };

  return steamMat;
}

// ---------- Kind 10: Skyscraper 3D Glass Revolving Door + Illuminated Brushed-Steel Marquee Canopy ----------
function createSkyscraperRevolvingEntranceGeometries() {
  const structureParts = [];
  const glassParts = [];
  const glowParts = [];

  const BRONZE_DARK = 0x2c2825;
  const STEEL_BRUSHED = 0x9099a4;
  const CHROME_BRIGHT = 0xdde5ef;
  const BRASS_PUSH = 0xd6ae50;
  const GRANITE_SILL = 0x5c5b58;

  // 1) Protruding Brushed-Steel / Dark-Bronze Marquee Canopy (5.0m W x 0.38m H x 2.15m D at y = 3.55m, rear to z = -0.18)
  const marquee = new THREE.BoxGeometry(5.00, 0.38, 2.33);
  marquee.translate(0, 3.74, 0.985);
  structureParts.push(colorGeo(marquee, BRONZE_DARK, 0.86, 1.08, 3.55, 3.93));

  structureParts.push(makeNoBottomBox(5.06, 0.11, 0.05, 0, 3.875, 2.155, STEEL_BRUSHED));
  structureParts.push(makeNoBottomBox(5.06, 0.06, 0.05, 0, 3.58, 2.155, STEEL_BRUSHED));
  for (const sx of [-1, 1]) {
    structureParts.push(makeNoBottomBox(0.05, 0.11, 2.34, sx * 2.505, 3.875, 0.99, STEEL_BRUSHED));

    // Angled steel tension tie-rods anchoring marquee to skyscraper facade
    const tieRod = makeSegment(sx * 1.96, 4.66, -0.14, sx * 1.96, 3.91, 1.82, 0.030, 0.030, 4, true);
    structureParts.push(colorGeo(tieRod, STEEL_BRUSHED));
  }

  // 2) Dark-Bronze / Steel Portal Frame (4.6m W x 3.55m H, z = -0.18..0.38m, sub-base to y = -0.25m)
  structureParts.push(makeNoBottomBox(4.64, 0.31, 0.64, 0, -0.095, 0.14, GRANITE_SILL));

  for (const sx of [-1, 1]) {
    structureParts.push(makeNoBottomBox(0.24, 3.80, 0.56, sx * 2.18, 1.65, 0.10, BRONZE_DARK, 0.86, 1.06, -0.25, 3.55));
    structureParts.push(makeNoBottomBox(0.14, 3.50, 0.42, sx * 1.12, 1.81, 0.17, BRONZE_DARK));
  }

  structureParts.push(makeNoBottomBox(4.36, 0.16, 0.44, 0, 2.74, 0.16, BRONZE_DARK));
  structureParts.push(makeNoBottomBox(4.56, 0.18, 0.52, 0, 3.46, 0.12, BRONZE_DARK));

  // 3) Hero 3D Cylindrical Glass Revolving Door (r = 1.02m, h = 2.65m, protruding at z = 0.70m)
  const drumZ = 0.70;
  const drumCap = new THREE.CylinderGeometry(1.06, 1.06, 0.22, 8);
  drumCap.translate(0, 2.66, drumZ);
  structureParts.push(colorGeo(drumCap, BRONZE_DARK, 0.88, 1.08, 2.55, 2.77));

  const drumCrown = new THREE.CylinderGeometry(1.08, 1.08, 0.055, 8, 1, true);
  drumCrown.translate(0, 2.74, drumZ);
  structureParts.push(colorGeo(drumCrown, STEEL_BRUSHED));

  // Left & right curved drum enclosure walls leaving +Z sidewalk throat & -Z lobby throat open
  const throatHalf = 0.66; // ~38 deg open entry throat
  const arcLen = Math.PI - throatHalf * 2;
  for (const tStart of [throatHalf, Math.PI + throatHalf]) {
    const baseArc = new THREE.CylinderGeometry(1.04, 1.04, 0.37, 4, 1, true, tStart, arcLen);
    baseArc.translate(0, -0.065, drumZ);
    structureParts.push(colorGeo(baseArc, BRONZE_DARK));

    const glassArc = new THREE.CylinderGeometry(1.02, 1.02, 2.46, 4, 1, true, tStart, arcLen);
    glassArc.translate(0, 1.35, drumZ);
    glassParts.push(prepPlainGeo(glassArc));
  }

  for (const ang of [throatHalf, -throatHalf, Math.PI - throatHalf, Math.PI + throatHalf]) {
    structureParts.push(makeNoBottomBox(0.075, 2.54, 0.075, Math.sin(ang) * 1.03, 1.33, drumZ + Math.cos(ang) * 1.03, BRONZE_DARK));
  }

  // Central brushed-chrome rotor post + 4 angled glass wings + horizontal brass push-bars
  const rotor = new THREE.CylinderGeometry(0.076, 0.076, 2.56, 5, 1, true);
  rotor.translate(0, 1.34, drumZ);
  structureParts.push(colorGeo(rotor, CHROME_BRIGHT));

  for (let w = 0; w < 4; w++) {
    const ang = Math.PI * 0.25 + w * Math.PI * 0.5;
    const wingGlass = new THREE.PlaneGeometry(0.82, 2.38);
    wingGlass.translate(0.49, 1.33, 0);
    wingGlass.rotateY(ang);
    wingGlass.translate(0, 0, drumZ);
    glassParts.push(prepPlainGeo(wingGlass));

    const botRail = makeNoBottomBox(0.84, 0.08, 0.036, 0.49, 0.14, 0, BRONZE_DARK);
    botRail.rotateY(ang);
    botRail.translate(0, 0, drumZ);
    structureParts.push(botRail);

    const pushBar = makeNoBottomBox(0.72, 0.052, 0.062, 0.49, 1.06, 0, BRASS_PUSH);
    pushBar.rotateY(ang);
    pushBar.translate(0, 0, drumZ);
    structureParts.push(pushBar);
  }

  // 4) Flanking Left & Right Glass Double Lobby Side Doors (1.0m wide each) + Chrome Pull-Handles
  for (const sx of [-1, 1]) {
    const cx = sx * 1.62;
    const sideGlass = new THREE.PlaneGeometry(0.90, 2.56);
    sideGlass.translate(cx, 1.36, 0.28);
    glassParts.push(prepPlainGeo(sideGlass));

    structureParts.push(makeNoBottomBox(0.055, 2.58, 0.055, cx, 1.35, 0.29, BRONZE_DARK));

    for (const hx of [-0.08, 0.08]) {
      const pull = new THREE.CylinderGeometry(0.022, 0.022, 0.62, 4, 1, true);
      pull.translate(cx + hx, 1.14, 0.34);
      structureParts.push(colorGeo(pull, CHROME_BRIGHT));
    }
  }

  // Upper transom glass across full portal width
  const transomGlass = new THREE.PlaneGeometry(4.12, 0.56);
  transomGlass.translate(0, 3.10, 0.28);
  glassParts.push(prepPlainGeo(transomGlass));

  // 5) Warm Illuminated Lobby Interior Backing + Downward Marquee Soffit Downlights + Front Address Plaque
  const lobbyBack = new THREE.PlaneGeometry(4.24, 3.38);
  lobbyBack.translate(0, 1.75, 0.035);
  glowParts.push(colorGeo(lobbyBack, 0xffe4ad, 0.82, 1.08, 0.06, 3.44));

  for (const sz of [1.02, 1.72]) {
    const strip = new THREE.PlaneGeometry(4.06, 0.22);
    strip.rotateX(Math.PI * 0.5);
    strip.translate(0, 3.545, sz);
    glowParts.push(colorGeo(strip, 0xfff4d6));
  }

  const addrPlaque = new THREE.PlaneGeometry(1.36, 0.14);
  addrPlaque.translate(0, 3.72, 2.165);
  glowParts.push(colorGeo(addrPlaque, 0xffebc0));

  return {
    structureGeo: mergeAndDispose(structureParts),
    glassGeo: mergeAndDispose(glassParts),
    glowGeo: mergeAndDispose(glowParts),
  };
}

// ---------- Kind 11: Iconic NYC Brownstone 3D 6-Step Carved Stone Stoop + Wrought-Iron Handrails + Arched Door ----------
function createBrownstoneStoopGeometries() {
  const stoopParts = [];
  const transomParts = [];

  const STONE_TREAD = 0xa97f66;
  const STONE_WALL = 0x87604a;
  const STONE_RISER = 0x674736;
  const WROUGHT_IRON = 0x1c2026;
  const DOOR_WOOD = 0x3b1e16;
  const DOOR_PANEL = 0x28130e;
  const BRASS_GLINT = 0xdcb65a;

  // 1) Solid Masonry Landing & Sloped Sub-Base down to y = -0.35m (zero gaps on hills!)
  stoopParts.push(makeNoBottomBox(2.12, 1.56, 0.63, 0, 0.43, 0.135, STONE_WALL, 0.84, 1.04, -0.35, 1.21));
  stoopParts.push(makeNoBottomBox(2.14, 0.055, 0.65, 0, 1.232, 0.145, STONE_TREAD));
  stoopParts.push(makeSlopedPrism(-1.06, 1.06, 0.45, 1.65, -0.35, 1.18, 0.14, STONE_RISER, 0.80, 0.98));

  // 2) 6 Carved Warm-Brownstone Steps (width = 2.1m, z = 0.45..1.65m, y = 0.0..1.26m)
  for (let k = 0; k < 6; k++) {
    const zFront = 1.65 - k * 0.20;
    const yBot = k * 0.18;
    const yTop = (k + 1) * 0.18;
    const zRiser = zFront - 0.022;

    stoopParts.push(
      makeColoredTris(
        [
          -1.05, yBot, zRiser,           1.05, yBot, zRiser,           1.05, yTop - 0.04, zRiser,
          -1.05, yBot, zRiser,           1.05, yTop - 0.04, zRiser,   -1.05, yTop - 0.04, zRiser,
        ],
        STONE_RISER
      )
    );
    stoopParts.push(makeNoBottomBox(2.10, 0.044, 0.225, 0, yTop - 0.022, zFront - 0.112, STONE_TREAD));
  }
  stoopParts.push(
    makeColoredTris(
      [
        -1.05, 1.08, 0.45,   1.05, 1.08, 0.45,   1.05, 1.21, 0.45,
        -1.05, 1.08, 0.45,   1.05, 1.21, 0.45,  -1.05, 1.21, 0.45,
      ],
      STONE_RISER
    )
  );

  // 3) Carved Brownstone Cheek Walls (balustrades, 0.26m thick), Newel Pedestals & Wrought-Iron Handrails
  const cheekSlopeAng = Math.atan2(1.88 - 0.72, 1.65 - 0.45);
  const cheekSlopeLen = Math.hypot(1.88 - 0.72, 1.65 - 0.45);
  for (const sx of [-1, 1]) {
    const cx = sx * 1.18;
    stoopParts.push(makeNoBottomBox(0.26, 2.23, 0.63, cx, 0.765, 0.135, STONE_WALL, 0.84, 1.04, -0.35, 1.88));
    stoopParts.push(makeNoBottomBox(0.30, 0.08, 0.65, cx, 1.92, 0.145, STONE_TREAD));

    stoopParts.push(makeSlopedPrism(cx - 0.13, cx + 0.13, 0.45, 1.65, -0.35, 1.88, 0.72, STONE_WALL, 0.82, 1.04));
    const coping = makeNoBottomBox(0.30, 0.08, cheekSlopeLen + 0.06, 0, 0, 0, STONE_TREAD);
    coping.rotateX(cheekSlopeAng);
    coping.translate(cx, 1.33, 1.05);
    stoopParts.push(coping);

    stoopParts.push(makeNoBottomBox(0.35, 1.24, 0.35, cx, 0.27, 1.66, STONE_WALL, 0.84, 1.06, -0.35, 0.89));
    stoopParts.push(makeNoBottomBox(0.42, 0.085, 0.42, cx, 0.93, 1.66, STONE_TREAD));
    const finial = new THREE.ConeGeometry(0.14, 0.17, 4, 1, true);
    finial.rotateY(Math.PI * 0.25);
    finial.translate(cx, 1.055, 1.66);
    stoopParts.push(colorGeo(finial, STONE_TREAD));

    // Crisp black wrought-iron top handrail + return + vertical pickets
    const slopeRail = makeSegment(cx, 1.14, 1.60, cx, 2.24, 0.45, 0.025, 0.025, 4, true);
    stoopParts.push(colorGeo(slopeRail, WROUGHT_IRON));
    const topRail = makeSegment(cx, 2.24, 0.45, cx, 2.24, -0.14, 0.025, 0.025, 4, true);
    stoopParts.push(colorGeo(topRail, WROUGHT_IRON));

    for (let p = 0; p < 3; p++) {
      const t = (p + 0.35) / 2.85;
      const pz = 1.56 - t * 1.11;
      const yCoping = 0.82 + t * 1.08;
      const yRail = 1.17 + t * 1.07;
      const picket = makeSegment(cx, yCoping, pz, cx, yRail, pz, 0.015, 0.015, 3, true);
      stoopParts.push(colorGeo(picket, WROUGHT_IRON));
    }
    const landPicket = makeSegment(cx, 1.94, 0.14, cx, 2.24, 0.14, 0.015, 0.015, 3, true);
    stoopParts.push(colorGeo(landPicket, WROUGHT_IRON));
  }

  // 4) Recessed Carved Stone Arched Doorway Portal Surround (z = -0.18..0.30m, y = 1.26..3.95m)
  for (const sx of [-1, 1]) {
    stoopParts.push(makeNoBottomBox(0.32, 2.52, 0.48, sx * 0.86, 2.52, 0.06, STONE_WALL, 0.88, 1.06, 1.26, 3.78));
  }
  stoopParts.push(makeNoBottomBox(2.28, 0.20, 0.60, 0, 3.88, 0.12, STONE_TREAD));
  stoopParts.push(makeNoBottomBox(0.24, 0.24, 0.14, 0, 3.78, 0.30, STONE_TREAD));

  // Semi-circular stone arch molding & warm glowing arched glass fanlight transom (5 smooth segments)
  const archCy = 3.16;
  const rIn = 0.68;
  const rOut = 0.88;
  const archSegs = 5;
  const archPos = [];
  const fanPos = [];
  for (let s = 0; s < archSegs; s++) {
    const a0 = (s / archSegs) * Math.PI;
    const a1 = ((s + 1) / archSegs) * Math.PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    archPos.push(
      rIn * c0, archCy + rIn * s0, 0.30,   rOut * c0, archCy + rOut * s0, 0.30,  rOut * c1, archCy + rOut * s1, 0.30,
      rIn * c0, archCy + rIn * s0, 0.30,   rOut * c1, archCy + rOut * s1, 0.30,  rIn * c1, archCy + rIn * s1, 0.30
    );
    archPos.push(
      rIn * c0, archCy + rIn * s0, 0.06,   rIn * c0, archCy + rIn * s0, 0.30,    rIn * c1, archCy + rIn * s1, 0.30,
      rIn * c0, archCy + rIn * s0, 0.06,   rIn * c1, archCy + rIn * s1, 0.30,    rIn * c1, archCy + rIn * s1, 0.06
    );
    fanPos.push(
      0, archCy, 0.09,   rIn * c0, archCy + rIn * s0, 0.09,   rIn * c1, archCy + rIn * s1, 0.09
    );
  }
  stoopParts.push(makeColoredTris(archPos, STONE_WALL, 0.90, 1.08, archCy, archCy + rOut));
  transomParts.push(makeColoredTris(fanPos, 0xffe4a4, 0.90, 1.10, archCy, archCy + rIn));

  stoopParts.push(makeNoBottomBox(1.42, 0.06, 0.14, 0, archCy, 0.12, STONE_WALL));
  for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
    const spoke = makeSegment(0, archCy, 0.105, Math.cos(ang) * rIn, archCy + Math.sin(ang) * rIn, 0.105, 0.012, 0.012, 3, true);
    stoopParts.push(colorGeo(spoke, WROUGHT_IRON));
  }

  // 5) Dark Mahogany Paneled Double Wooden Front Door + Brass Doorknob & Kickplate Glint
  const doorSlab = new THREE.PlaneGeometry(1.40, 1.90);
  doorSlab.translate(0, 2.21, 0.075);
  stoopParts.push(colorGeo(doorSlab, DOOR_WOOD, 0.86, 1.06, 1.26, 3.16));

  const astragal = new THREE.PlaneGeometry(0.055, 1.88);
  astragal.translate(0, 2.21, 0.090);
  stoopParts.push(colorGeo(astragal, DOOR_PANEL));

  for (const sx of [-1, 1]) {
    for (const py of [1.74, 2.66]) {
      const panel = new THREE.PlaneGeometry(0.46, 0.66);
      panel.translate(sx * 0.36, py, 0.088);
      stoopParts.push(colorGeo(panel, DOOR_PANEL));
    }
    const knob = new THREE.PlaneGeometry(0.052, 0.125);
    knob.translate(sx * 0.095, 2.16, 0.096);
    stoopParts.push(colorGeo(knob, BRASS_GLINT));
  }
  const kickplate = new THREE.PlaneGeometry(1.32, 0.14);
  kickplate.translate(0, 1.34, 0.090);
  stoopParts.push(colorGeo(kickplate, BRASS_GLINT));

  return {
    stoopGeo: mergeAndDispose(stoopParts),
    transomGeo: mergeAndDispose(transomParts),
  };
}

// ---------- Kind 12: UES / Park Ave / Pre-War 3D Doorman Fabric Canopy + Brass Vestibule ----------
function createDoormanCanopyGeometries() {
  const fabricParts = [];
  const vestibuleParts = [];
  const glassParts = [];
  const glowParts = [];

  const GOLD_TRIM = 0xdcb44e;
  const BRASS_POLE = 0xd2a84c;
  const LIMESTONE = 0xd4cdc0;
  const GRANITE_SILL = 0x6b6761;
  const BRONZE_DOOR = 0x2b2724;

  // 1) Classic NYC Rounded-Arch Fabric Tunnel Canopy (width = 2.7m, z = -0.18..2.35m, y = 2.65..3.35m)
  const zBack = -0.18;
  const zFront = 2.35;
  const archCy = 2.94;
  const rxOut = 1.35;
  const ryOut = 0.42;
  const rxIn = 1.15;
  const ryIn = 0.29;
  const yValanceBot = 2.65;
  const segs = 6;

  const tunnelPos = [];
  const frontEyebrowPos = [];
  const goldTrimPos = [];

  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI;
    const a1 = ((s + 1) / segs) * Math.PI;
    const x0 = rxOut * Math.cos(a0), y0 = archCy + ryOut * Math.sin(a0);
    const x1 = rxOut * Math.cos(a1), y1 = archCy + ryOut * Math.sin(a1);
    const ix0 = rxIn * Math.cos(a0), iy0 = archCy - 0.06 + ryIn * Math.sin(a0);
    const ix1 = rxIn * Math.cos(a1), iy1 = archCy - 0.06 + ryIn * Math.sin(a1);

    tunnelPos.push(
      x0, y0, zFront,   x0, y0, zBack,    x1, y1, zBack,
      x0, y0, zFront,   x1, y1, zBack,    x1, y1, zFront
    );
    frontEyebrowPos.push(
      ix0, iy0, zFront,   x0, y0, zFront,   x1, y1, zFront,
      ix0, iy0, zFront,   x1, y1, zFront,   ix1, iy1, zFront
    );
    const gx0 = ix0 * 1.03, gy0 = iy0 + 0.032;
    const gx1 = ix1 * 1.03, gy1 = iy1 + 0.032;
    goldTrimPos.push(
      ix0, iy0, zFront + 0.012,   gx0, gy0, zFront + 0.012,   gx1, gy1, zFront + 0.012,
      ix0, iy0, zFront + 0.012,   gx1, gy1, zFront + 0.012,   ix1, iy1, zFront + 0.012
    );
  }

  for (const sx of [-1, 1]) {
    const xS = sx * rxOut;
    const xInS = sx * rxIn;
    if (sx > 0) {
      tunnelPos.push(
        xS, yValanceBot, zFront,  xS, yValanceBot, zBack,  xS, archCy, zBack,
        xS, yValanceBot, zFront,  xS, archCy, zBack,       xS, archCy, zFront
      );
      frontEyebrowPos.push(
        xInS, yValanceBot, zFront,  xS, yValanceBot, zFront,  xS, archCy, zFront,
        xInS, yValanceBot, zFront,  xS, archCy, zFront,       xInS, archCy - 0.06, zFront
      );
    } else {
      tunnelPos.push(
        xS, yValanceBot, zBack,   xS, yValanceBot, zFront,  xS, archCy, zFront,
        xS, yValanceBot, zBack,   xS, archCy, zFront,       xS, archCy, zBack
      );
      frontEyebrowPos.push(
        xS, yValanceBot, zFront,  xInS, yValanceBot, zFront,  xInS, archCy - 0.06, zFront,
        xS, yValanceBot, zFront,  xInS, archCy - 0.06, zFront,  xS, archCy, zFront
      );
    }

    vestibuleParts.push(makeNoBottomBox(0.03, 0.052, zFront - zBack + 0.02, sx * (rxOut + 0.005), yValanceBot + 0.022, (zBack + zFront) * 0.5, GOLD_TRIM));
  }

  fabricParts.push(makeColoredTris(tunnelPos, 0xffffff, 0.80, 1.08, yValanceBot, archCy + ryOut));
  fabricParts.push(makeColoredTris(frontEyebrowPos, 0xf2f2f2, 0.84, 1.04, yValanceBot, archCy + ryOut));
  vestibuleParts.push(makeColoredTris(goldTrimPos, GOLD_TRIM));

  // 2) 4 Slender Gleaming Brass Support Stanchion Poles (y = -0.25..2.68m) + Horizontal Side Tie-Bars
  for (const sx of [-1, 1]) {
    const px = sx * 1.28;
    for (const pz of [2.26, 1.18]) {
      const pole = new THREE.CylinderGeometry(0.036, 0.038, 2.93, 4, 1, true);
      pole.translate(px, 1.215, pz);
      vestibuleParts.push(colorGeo(pole, BRASS_POLE, 0.88, 1.08, -0.25, 2.68));

      vestibuleParts.push(makeNoBottomBox(0.15, 0.08, 0.15, px, 0.03, pz, BRASS_POLE));
    }
    const sideTie = makeSegment(px, 2.66, -0.10, px, 2.66, 2.26, 0.026, 0.026, 4, true);
    vestibuleParts.push(colorGeo(sideTie, BRASS_POLE));
  }

  // 3) Recessed Limestone / Granite Entry Portal + Double Dark-Bronze & Glass Lobby Doors + Brass Push Bars
  vestibuleParts.push(makeNoBottomBox(2.86, 0.33, 0.64, 0, -0.085, 0.14, GRANITE_SILL));

  for (const sx of [-1, 1]) {
    vestibuleParts.push(makeNoBottomBox(0.36, 3.60, 0.48, sx * 1.24, 1.55, 0.06, LIMESTONE, 0.88, 1.05, -0.25, 3.35));
  }
  vestibuleParts.push(makeNoBottomBox(2.86, 0.52, 0.52, 0, 3.09, 0.08, LIMESTONE));

  vestibuleParts.push(makeNoBottomBox(2.12, 0.12, 0.12, 0, 2.77, 0.16, BRONZE_DOOR));
  vestibuleParts.push(makeNoBottomBox(2.12, 0.16, 0.12, 0, 0.16, 0.16, BRONZE_DOOR));
  vestibuleParts.push(makeNoBottomBox(0.09, 2.68, 0.12, 0, 1.44, 0.16, BRONZE_DOOR));

  for (const sx of [-1, 1]) {
    vestibuleParts.push(makeNoBottomBox(0.76, 0.050, 0.065, sx * 0.50, 1.06, 0.22, BRASS_POLE));
  }

  const doorGlass = new THREE.PlaneGeometry(2.04, 2.52);
  doorGlass.translate(0, 1.46, 0.14);
  glassParts.push(prepPlainGeo(doorGlass));

  // 4) Warm Glowing Recessed Ceiling Downlight Strip + Pre-War Lobby Interior Glow
  const ceilingStrip = new THREE.PlaneGeometry(0.28, 1.88);
  ceilingStrip.rotateX(Math.PI * 0.5);
  ceilingStrip.translate(0, 3.24, 1.12);
  glowParts.push(colorGeo(ceilingStrip, 0xfff3d0));

  const lobbyBack = new THREE.PlaneGeometry(2.08, 2.72);
  lobbyBack.translate(0, 1.46, 0.035);
  glowParts.push(colorGeo(lobbyBack, 0xffe2a6, 0.84, 1.08, 0.10, 2.82));

  return {
    fabricGeo: mergeAndDispose(fabricParts),
    vestibuleGeo: mergeAndDispose(vestibuleParts),
    glassGeo: mergeAndDispose(glassParts),
    glowGeo: mergeAndDispose(glowParts),
  };
}

// ---------- Kind 13: Commercial Retail / Boutique / Cafe 3D Recessed Double Glass Storefront Door + Illuminated Signbox ----------
function createRetailStorefrontDoorGeometries() {
  const frameParts = [];
  const glassParts = [];
  const signParts = [];
  const glowParts = [];

  const ALU_DARK = 0x22262d;
  const GRANITE_STEP = 0xcac5ba;
  const BULKHEAD_DARK = 0x3a3f48;
  const CHROME_PUSH = 0xdce4ee;

  frameParts.push(makeNoBottomBox(4.04, 0.35, 0.66, 0, -0.075, 0.15, GRANITE_STEP));

  for (const sx of [-1, 1]) {
    frameParts.push(makeNoBottomBox(0.16, 3.55, 0.56, sx * 1.92, 1.875, 0.10, ALU_DARK));
    frameParts.push(makeNoBottomBox(0.12, 2.94, 0.42, sx * 0.98, 1.57, 0.17, ALU_DARK));
    frameParts.push(makeNoBottomBox(0.86, 0.46, 0.36, sx * 1.45, 0.33, 0.16, BULKHEAD_DARK));
  }

  frameParts.push(makeNoBottomBox(3.86, 0.10, 0.38, 0, 2.70, 0.19, ALU_DARK));
  frameParts.push(makeNoBottomBox(4.04, 0.66, 0.58, 0, 3.33, 0.11, ALU_DARK));

  frameParts.push(makeNoBottomBox(0.085, 2.55, 0.08, 0, 1.375, 0.15, ALU_DARK));
  frameParts.push(makeNoBottomBox(1.88, 0.14, 0.08, 0, 0.17, 0.15, ALU_DARK));
  frameParts.push(makeNoBottomBox(1.88, 0.09, 0.08, 0, 2.61, 0.15, ALU_DARK));

  for (const sx of [-1, 1]) {
    frameParts.push(makeNoBottomBox(0.74, 0.052, 0.062, sx * 0.48, 1.05, 0.21, CHROME_PUSH));
  }

  const doorGlass = new THREE.PlaneGeometry(1.82, 2.38);
  doorGlass.translate(0, 1.39, 0.14);
  glassParts.push(prepPlainGeo(doorGlass));

  for (const sx of [-1, 1]) {
    const winGlass = new THREE.PlaneGeometry(0.84, 2.12);
    winGlass.translate(sx * 1.45, 1.62, 0.30);
    glassParts.push(prepPlainGeo(winGlass));
  }
  const upperTransomGlass = new THREE.PlaneGeometry(3.76, 0.24);
  upperTransomGlass.translate(0, 2.88, 0.29);
  glassParts.push(prepPlainGeo(upperTransomGlass));

  const shopGlow = new THREE.PlaneGeometry(3.74, 2.88);
  shopGlow.translate(0, 1.54, 0.035);
  glowParts.push(colorGeo(shopGlow, 0xffe4ad, 0.84, 1.08, 0.10, 2.98));

  signParts.push(makeNoBottomBox(3.90, 0.58, 0.08, 0, 3.34, 0.43, 0xffffff, 0.90, 1.08, 3.05, 3.63));

  return {
    frameGeo: mergeAndDispose(frameParts),
    glassGeo: mergeAndDispose(glassParts),
    signGeo: mergeAndDispose(signParts),
    glowGeo: mergeAndDispose(glowParts),
  };
}

// ---------- Kind 14: NYC 3D Angled Steel Cellar Bulkhead Doors (Bilco Diamond-Plate Sidewalk Hatches) ----------
function createCellarBulkheadGeometry() {
  const parts = [];

  const STEEL_LEAF = 0xeff3f7;
  const STEEL_CURB = 0xb8c0c8;
  const STEEL_TRIM = 0x727a84;

  parts.push(makeSlopedPrism(-0.775, 0.775, -0.15, 1.30, -0.25, 0.32, 0.04, STEEL_CURB, 0.76, 1.02));
  parts.push(makeNoBottomBox(1.58, 0.14, 0.16, 0, 0.35, -0.10, STEEL_TRIM));

  const runZ = 1.34;
  const dropY = 0.30;
  const slopeAng = Math.atan2(dropY, runZ);
  const leafLen = Math.hypot(runZ, dropY);
  const midY = 0.228;
  const midZ = 0.61;

  for (const sx of [-1, 1]) {
    const leaf = makeNoBottomBox(0.75, 0.038, leafLen, 0, 0, 0, STEEL_LEAF, 0.90, 1.06, -0.02, 0.02);
    leaf.rotateX(slopeAng);
    leaf.translate(sx * 0.395, midY, midZ);
    parts.push(leaf);

    for (const hz of [0.26, 0.94]) {
      const hy = 0.36 - ((hz + 0.06) / runZ) * dropY + 0.015;
      const hinge = makeNoBottomBox(0.06, 0.052, 0.15, 0, 0, 0, STEEL_TRIM);
      hinge.rotateX(slopeAng);
      hinge.translate(sx * 0.775, hy, hz);
      parts.push(hinge);
    }

    parts.push(makeNoBottomBox(0.16, 0.040, 0.040, sx * 0.36, 0.145, 1.04, STEEL_TRIM));
  }

  const centerSeam = makeNoBottomBox(0.085, 0.036, leafLen + 0.02, 0, 0, 0, STEEL_TRIM);
  centerSeam.rotateX(slopeAng);
  centerSeam.translate(0, midY + 0.018, midZ);
  parts.push(centerSeam);

  return mergeAndDispose(parts);
}

// ---------- Kind 15: NYC Sidewalk Cafe Umbrella Table Set & Classic Wire Litter Basket ----------
function createSidewalkCafeSetGeometries() {
  const furnParts = [];
  const umbParts = [];

  const IRON_DARK = 0x262b32;
  const TABLE_TOP = 0xe8e2d6;
  const CHAIR_SEAT = 0x7a5438;
  const POLE_WOOD = 0x483a2e;
  const FINIAL_BRASS = 0xd8b45c;
  const BASKET_GREEN = 0x1e4c36;
  const BASKET_STEEL = 0xb6c0cc;

  // 1) Round Bistro Cafe Table (r = 0.44m, y = 0.74m) + Slender Pedestal anchored to -0.20m
  const tableTop = new THREE.CylinderGeometry(0.44, 0.44, 0.038, 6);
  tableTop.translate(0, 0.74, 0);
  furnParts.push(colorGeo(tableTop, TABLE_TOP));

  const tableRim = new THREE.CylinderGeometry(0.452, 0.452, 0.042, 6, 1, true);
  tableRim.translate(0, 0.738, 0);
  furnParts.push(colorGeo(tableRim, IRON_DARK));

  const pedestal = new THREE.CylinderGeometry(0.030, 0.036, 0.94, 4, 1, true);
  pedestal.translate(0, 0.27, 0);
  furnParts.push(colorGeo(pedestal, IRON_DARK));

  const tableBase = new THREE.CylinderGeometry(0.22, 0.26, 0.16, 6, 1, true);
  tableBase.translate(0, -0.02, 0);
  furnParts.push(colorGeo(tableBase, IRON_DARK));
  const tableBaseCap = new THREE.CircleGeometry(0.22, 6);
  tableBaseCap.rotateX(-Math.PI * 0.5);
  tableBaseCap.translate(0, 0.06, 0);
  furnParts.push(colorGeo(tableBaseCap, IRON_DARK));

  // 2) 2 Compact Sidewalk Bistro Chairs flanking table
  for (const sx of [-1, 1]) {
    const cx = sx * 0.64;
    furnParts.push(makeNoBottomBox(0.38, 0.040, 0.38, cx, 0.45, 0, CHAIR_SEAT));

    const back = makeNoBottomBox(0.035, 0.34, 0.36, 0, 0, 0, IRON_DARK);
    back.rotateZ(-sx * 0.10);
    back.translate(sx * 0.81, 0.68, 0);
    furnParts.push(back);

    for (const sz of [-0.165, 0.165]) {
      furnParts.push(makeNoBottomBox(0.34, 0.62, 0.034, cx, 0.14, sz, IRON_DARK));
    }
  }

  // 3) Tilted Sun Umbrella Pole (tilt = 0.07 rad) + Fabric Canopy (r = 1.05m, y = 2.35m)
  const tilt = 0.07;
  const umbPole = new THREE.CylinderGeometry(0.020, 0.022, 1.72, 4, 1, true);
  umbPole.rotateZ(tilt);
  umbPole.translate(-0.058, 1.59, 0);
  furnParts.push(colorGeo(umbPole, POLE_WOOD));

  const finial = new THREE.ConeGeometry(0.045, 0.08, 4, 1, true);
  finial.translate(-0.118, 2.47, 0);
  furnParts.push(colorGeo(finial, FINIAL_BRASS));

  const canopy = new THREE.ConeGeometry(1.05, 0.36, 6, 1, true);
  canopy.rotateZ(tilt);
  canopy.translate(-0.106, 2.26, 0);
  umbParts.push(colorGeo(canopy, 0xffffff, 0.84, 1.08, 2.04, 2.46));

  const valance = new THREE.CylinderGeometry(1.05, 1.06, 0.10, 6, 1, true);
  valance.rotateZ(tilt);
  valance.translate(-0.092, 2.04, 0);
  umbParts.push(colorGeo(valance, 0xf2f2f2, 0.88, 1.0, 1.98, 2.10));

  // 4) Compact NYC Dark-Green / Stainless Cylindrical Wire Litter Basket offset neatly beside table
  const bx = 0.22;
  const bz = 0.88;
  const basketBody = new THREE.CylinderGeometry(0.23, 0.18, 0.94, 6, 1, true);
  basketBody.translate(bx, 0.31, bz);
  furnParts.push(colorGeo(basketBody, BASKET_GREEN, 0.78, 1.08, -0.16, 0.78));

  const basketMouth = new THREE.CircleGeometry(0.22, 6);
  basketMouth.rotateX(-Math.PI * 0.5);
  basketMouth.translate(bx, 0.76, bz);
  furnParts.push(colorGeo(basketMouth, 0x161a20));

  const basketRim = new THREE.CylinderGeometry(0.242, 0.242, 0.065, 6, 1, true);
  basketRim.translate(bx, 0.765, bz);
  furnParts.push(colorGeo(basketRim, BASKET_STEEL));

  const basketBand = new THREE.CylinderGeometry(0.214, 0.214, 0.036, 6, 1, true);
  basketBand.translate(bx, 0.40, bz);
  furnParts.push(colorGeo(basketBand, BASKET_STEEL));

  return {
    furnitureGeo: mergeAndDispose(furnParts),
    umbrellaGeo: mergeAndDispose(umbParts),
  };
}

/**
 * Extracts raw Float32Arrays from a BufferGeometry once for zero-allocation static tile batching.
 */
function extractProtoArrays(geo) {
  const pos = geo.getAttribute("position").array;
  const nrm = geo.getAttribute("normal").array;
  const colAttr = geo.getAttribute("color");
  const col = colAttr ? colAttr.array : null;
  return { pos, nrm, col, count: pos.length / 3 };
}

/**
 * Bakes heterogeneous static entrance/detail instances in one compact 2D tile into a SINGLE
 * BufferGeometry with exact tight XZ AABB & bounding sphere (zero per-instance temp objects!).
 */
function bakeStaticTileGeometry(entries, hasColor, hasRM, hasGlowMul) {
  let totalVerts = 0;
  for (let e = 0; e < entries.length; e++) {
    totalVerts += entries[e].proto.count;
  }
  if (totalVerts === 0) return null;

  const outPos = new Float32Array(totalVerts * 3);
  const outNrm = new Float32Array(totalVerts * 3);
  const outCol = hasColor ? new Uint8Array(totalVerts * 3) : null;
  const outRM = hasRM ? new Uint8Array(totalVerts * 2) : null;
  const outGlowMul = hasGlowMul ? new Uint8Array(totalVerts) : null;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let vOff = 0;

  for (let e = 0; e < entries.length; e++) {
    const ent = entries[e];
    const p = ent.proto;
    const srcPos = p.pos;
    const srcNrm = p.nrm;
    const srcCol = p.col;
    const vCount = p.count;
    ent._vStart = vOff;
    ent._vCount = vCount;

    const tx = ent.x, ty = ent.y, tz = ent.z;
    const cosY = Math.cos(ent.rotY);
    const sinY = Math.sin(ent.rotY);
    const pitch = ent.pitch || 0;
    const hasPitch = pitch !== 0;
    const cosP = hasPitch ? Math.cos(pitch) : 1.0;
    const sinP = hasPitch ? Math.sin(pitch) : 0.0;
    const tr255 = ent.tr * 255;
    const tg255 = ent.tg * 255;
    const tb255 = ent.tb * 255;
    const rByte = hasRM ? Math.round(ent.rough * 255) : 0;
    const mByte = hasRM ? Math.round(ent.metal * 255) : 0;
    const gByte = hasGlowMul ? Math.round(ent.glowMul * 255) : 255;

    for (let i = 0; i < vCount; i++) {
      const s3 = i * 3;
      const d3 = (vOff + i) * 3;
      const px0 = srcPos[s3], py0 = srcPos[s3 + 1], pz0 = srcPos[s3 + 2];
      const py = hasPitch ? py0 * cosP - pz0 * sinP : py0;
      const pz = hasPitch ? py0 * sinP + pz0 * cosP : pz0;
      const wx = tx + px0 * cosY + pz * sinY;
      const wy = ty + py;
      const wz = tz - px0 * sinY + pz * cosY;

      outPos[d3] = wx;
      outPos[d3 + 1] = wy;
      outPos[d3 + 2] = wz;

      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;

      const nx0 = srcNrm[s3], ny0 = srcNrm[s3 + 1], nz0 = srcNrm[s3 + 2];
      const ny = hasPitch ? ny0 * cosP - nz0 * sinP : ny0;
      const nz = hasPitch ? ny0 * sinP + nz0 * cosP : nz0;
      outNrm[d3] = nx0 * cosY + nz * sinY;
      outNrm[d3 + 1] = ny;
      outNrm[d3 + 2] = -nx0 * sinY + nz * cosY;

      if (outCol) {
        let cr, cg, cb;
        if (srcCol) {
          cr = srcCol[s3] * tr255;
          cg = srcCol[s3 + 1] * tg255;
          cb = srcCol[s3 + 2] * tb255;
        } else {
          cr = tr255;
          cg = tg255;
          cb = tb255;
        }
        outCol[d3] = cr >= 255 ? 255 : cr <= 0 ? 0 : (cr + 0.5) | 0;
        outCol[d3 + 1] = cg >= 255 ? 255 : cg <= 0 ? 0 : (cg + 0.5) | 0;
        outCol[d3 + 2] = cb >= 255 ? 255 : cb <= 0 ? 0 : (cb + 0.5) | 0;
      }
      if (outRM) {
        const d2 = (vOff + i) * 2;
        outRM[d2] = rByte;
        outRM[d2 + 1] = mByte;
      }
      if (outGlowMul) {
        outGlowMul[vOff + i] = gByte;
      }
    }
    vOff += vCount;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(outNrm, 3));
  if (outCol) geo.setAttribute("color", new THREE.BufferAttribute(outCol, 3, true));
  if (outRM) geo.setAttribute("aRM", new THREE.BufferAttribute(outRM, 2, true));
  if (outGlowMul) geo.setAttribute("aGlowMul", new THREE.BufferAttribute(outGlowMul, 1, true));

  geo.boundingBox = new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ),
    new THREE.Vector3(maxX, maxY, maxZ)
  );
  const bsphere = new THREE.Sphere();
  geo.boundingBox.getBoundingSphere(bsphere);
  bsphere.radius += 1.5;
  geo.boundingSphere = bsphere;

  return { geo, minX, maxX, minZ, maxZ, tris: totalVerts / 3 };
}

function hash01(x, z, idx) {
  let n = Math.imul((x * 19.1 + z * 37.7 + idx * 11.3) | 0, 1664525) + 1013904223;
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

/**
 * Synchronous factory for zero-GC flat Int32Array spatial hash collision against curbside parked cars.
 * Keeping this outside `async function buildStreetFurniture` lets V8 TurboFan keep all registers unboxed (0 B/call!).
 */
function createParkedCarCollider(parkedCars, parkedHidden) {
  const PARKED_CELL = 16.0;
  const PARKED_INV_CELL = 1.0 / PARKED_CELL;
  const PARKED_HASH_SIZE = 4096;
  const PARKED_HASH_MASK = PARKED_HASH_SIZE - 1;
  const parkedCellHead = new Int32Array(PARKED_HASH_SIZE);
  parkedCellHead.fill(-1);
  const parkedCellNext = new Int32Array(parkedCars.length);
  for (let i = 0; i < parkedCars.length; i++) {
    const pc = parkedCars[i];
    const gx = Math.floor(pc.x * PARKED_INV_CELL);
    const gz = Math.floor(pc.z * PARKED_INV_CELL);
    const h = (Math.imul(gx, 73856093) ^ Math.imul(gz, 19349663)) & PARKED_HASH_MASK;
    parkedCellNext[i] = parkedCellHead[h];
    parkedCellHead[h] = i;
  }
  const _parkMtv = { hit: false, nx: 0, nz: 0, depth: 0 };
  const _parkCollideOut = { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0, normalX: 0, normalZ: 0, penetration: 0, otherSpeed: 0 };

  return function collideParkedCars(playerState) {
    _parkCollideOut.hit = false;
    _parkCollideOut.pushX = 0;
    _parkCollideOut.pushZ = 0;
    _parkCollideOut.nx = 0;
    _parkCollideOut.nz = 0;
    _parkCollideOut.normalX = 0;
    _parkCollideOut.normalZ = 0;
    _parkCollideOut.penetration = 0;
    _parkCollideOut.otherSpeed = 0;
    if (!playerState || parkedCars.length === 0) return _parkCollideOut;

    const posObj = playerState.pos;
    const px = Number.isFinite(playerState.x) ? playerState.x : posObj && Number.isFinite(posObj.x) ? posObj.x : NaN;
    const py = Number.isFinite(playerState.y) ? playerState.y : posObj && Number.isFinite(posObj.y) ? posObj.y : NaN;
    const pz = Number.isFinite(playerState.z) ? playerState.z : posObj && Number.isFinite(posObj.z) ? posObj.z : NaN;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return _parkCollideOut;

    let dX = 0, dZ = 1;
    if (Number.isFinite(playerState.dirX) && Number.isFinite(playerState.dirZ)) {
      const l = Math.sqrt(playerState.dirX * playerState.dirX + playerState.dirZ * playerState.dirZ);
      if (l > 1e-4) { dX = playerState.dirX / l; dZ = playerState.dirZ / l; }
    } else if (Number.isFinite(playerState.headingRad)) {
      dX = Math.sin(playerState.headingRad); dZ = Math.cos(playerState.headingRad);
    } else if (Number.isFinite(playerState.yaw)) {
      dX = Math.sin(playerState.yaw); dZ = Math.cos(playerState.yaw);
    }
    const pHL = Number.isFinite(playerState.halfLen) ? playerState.halfLen : 2.35;
    const pHW = Number.isFinite(playerState.halfWidth) ? playerState.halfWidth : 0.98;
    const hasPy = Number.isFinite(py);

    const gx = Math.floor(px * PARKED_INV_CELL), gz = Math.floor(pz * PARKED_INV_CELL);
    let totalX = 0, totalZ = 0, hitAny = false;
    for (let dx = -1; dx <= 1; dx++) {
      const hx = Math.imul(gx + dx, 73856093);
      for (let dz = -1; dz <= 1; dz++) {
        let idx = parkedCellHead[(hx ^ Math.imul(gz + dz, 19349663)) & PARKED_HASH_MASK];
        while (idx !== -1) {
          const curIdx = idx;
          idx = parkedCellNext[idx];
          if (parkedHidden[curIdx]) continue;
          const pc = parkedCars[curIdx];
          if (hasPy && Math.abs(pc.y - py) > 3.0) continue;
          if (parkedObbOverlapMTV2D(px, pz, dX, dZ, pHL, pHW, pc.x, pc.z, pc.dirX, pc.dirZ, pc.halfLen, pc.halfWidth, 0.05, _parkMtv)) {
            totalX += _parkMtv.nx * _parkMtv.depth;
            totalZ += _parkMtv.nz * _parkMtv.depth;
            hitAny = true;
          }
        }
      }
    }
    if (hitAny) {
      const len = Math.sqrt(totalX * totalX + totalZ * totalZ);
      const uNx = len > 1e-5 ? totalX / len : 0;
      const uNz = len > 1e-5 ? totalZ / len : 0;
      _parkCollideOut.hit = true;
      _parkCollideOut.pushX = totalX;
      _parkCollideOut.pushZ = totalZ;
      _parkCollideOut.nx = uNx;
      _parkCollideOut.nz = uNz;
      _parkCollideOut.normalX = uNx;
      _parkCollideOut.normalZ = uNz;
      _parkCollideOut.penetration = len;
    }
    return _parkCollideOut;
  };
}

/**
 * Exact 2D SAT OBB MTV check for solid player-car <-> curbside parked-car collision.
 */
function parkedObbOverlapMTV2D(ax, az, adx, adz, aHL, aHW, bx, bz, bdx, bdz, bHL, bHW, pad, out) {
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
  const arx = -adz, arz = adx;
  const brx = -bdz, brz = bdx;
  const cFF = Math.abs(adx * bdx + adz * bdz);
  const cFR = Math.abs(adx * brx + adz * brz);
  const cRF = Math.abs(arx * bdx + arz * bdz);
  const cRR = Math.abs(arx * brx + arz * brz);

  let minOverlap = Infinity;
  let mtvX = 0, mtvZ = 0;

  let dist = dx * adx + dz * adz;
  let ov = aL + bL * cFF + bW * cFR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = adx * s; mtvZ = adz * s; }

  dist = dx * arx + dz * arz;
  ov = aW + bL * cRF + bW * cRR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = arx * s; mtvZ = arz * s; }

  dist = dx * bdx + dz * bdz;
  ov = bL + aL * cFF + aW * cRF - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = bdx * s; mtvZ = bdz * s; }

  dist = dx * brx + dz * brz;
  ov = bW + aL * cFR + aW * cRR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = brx * s; mtvZ = brz * s; }

  out.hit = true;
  out.nx = mtvX;
  out.nz = mtvZ;
  out.depth = minOverlap;
  return true;
}

/**
 * Single streaming 2D XZ triangle pass over `sidewalks.bin` (or an already-loaded BufferGeometry)
 * rejecting any curbside parked-car candidate whose padded OBB touches ANY raised sidewalk triangle.
 * Allocates zero persistent triangle arrays (~20ms once at boot) and guarantees 0.00% sidewalk clips!
 */
function filterParkedCarsAgainstSidewalks(candidates, sidewalksSource) {
  if (!candidates || candidates.length === 0 || !sidewalksSource) return candidates;

  let pos = null;
  let nrm = null;
  let srcIdx = null;
  let nScale = 1.0;
  let vc = 0;
  let ic = 0;

  if (sidewalksSource instanceof ArrayBuffer && sidewalksSource.byteLength >= 16) {
    const dv = new DataView(sidewalksSource);
    const magic = dv.getUint32(0, true);
    const isV3 = magic === 0x4e594333;
    const isV2 = magic === 0x4e594332;
    if (magic !== 0x4e594331 && !isV2 && !isV3) return candidates;
    if (isV3) {
      if (sidewalksSource.byteLength < 20) return candidates;
      vc = dv.getUint32(4, true);
      ic = dv.getUint32(8, true);
      const flags = dv.getUint32(12, true);
      if (vc < 3 || ic < 3) return candidates;
      let off = 20;
      pos = new Float32Array(sidewalksSource, off, vc * 3);
      off += vc * 3 * 4;
      nrm = new Int8Array(sidewalksSource, off, vc * 3);
      off += (vc * 3 + 3) & ~3;
      if ((flags & 1) !== 0) off += vc * 2 * 4;
      if ((flags & 2) !== 0) off += (vc * 3 + 3) & ~3;
      if ((flags & 4) !== 0) off += vc * 4;
      srcIdx = (flags & 8) !== 0
        ? new Uint16Array(sidewalksSource, off, ic)
        : new Uint32Array(sidewalksSource, off, ic);
      nScale = 1.0 / 127.0;
    } else {
      vc = dv.getUint32(4, true);
      ic = vc;
      if (vc < 3) return candidates;
      let off = 16;
      pos = new Float32Array(sidewalksSource, off, vc * 3);
      off += vc * 3 * 4;
      nrm = isV2
        ? new Int8Array(sidewalksSource, off, vc * 3)
        : new Float32Array(sidewalksSource, off, vc * 3);
      nScale = isV2 ? 1.0 / 127.0 : 1.0;
    }
  } else if (sidewalksSource && typeof sidewalksSource.getAttribute === "function") {
    const pAttr = sidewalksSource.getAttribute("position");
    const nAttr = sidewalksSource.getAttribute("normal");
    if (!pAttr || !nAttr || pAttr.count < 3) return candidates;
    pos = pAttr.array;
    nrm = nAttr.array;
    srcIdx = sidewalksSource.index ? sidewalksSource.index.array : null;
    nScale = nAttr.normalized && nrm instanceof Int8Array ? 1.0 / 127.0 : 1.0;
    vc = pAttr.count;
    ic = srcIdx ? srcIdx.length : vc;
  } else {
    return candidates;
  }

  const CELL = 25.0;
  const candGrid = new Map();
  const rejected = new Uint8Array(candidates.length);

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const pad = c.halfLen + 0.35;
    const gx0 = Math.floor((c.x - pad) / CELL);
    const gx1 = Math.floor((c.x + pad) / CELL);
    const gz0 = Math.floor((c.z - pad) / CELL);
    const gz1 = Math.floor((c.z + pad) / CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
        let arr = candGrid.get(k);
        if (!arr) { arr = []; candGrid.set(k, arr); }
        arr.push(i);
      }
    }
  }

  function ptInTri2D(px, pz, ax, az, bx, bz, cx, cz) {
    const v0x = cx - ax, v0z = cz - az;
    const v1x = bx - ax, v1z = bz - az;
    const v2x = px - ax, v2z = pz - az;
    const d00 = v0x * v0x + v0z * v0z;
    const d01 = v0x * v1x + v0z * v1z;
    const d02 = v0x * v2x + v0z * v2z;
    const d11 = v1x * v1x + v1z * v1z;
    const d12 = v1x * v2x + v1z * v2z;
    const inv = d00 * d11 - d01 * d01;
    if (inv > -1e-10 && inv < 1e-10) return false;
    const u = (d11 * d02 - d01 * d12) / inv;
    const v = (d00 * d12 - d01 * d02) / inv;
    return u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001;
  }

  // 11 perimeter + center sample offsets along the car OBB (padded +12cm off the granite curb!)
  const SAMPLES = [
    [-1.0, -1.0], [-1.0, 1.0],
    [-0.5, -1.0], [-0.5, 1.0],
    [ 0.0, -1.0], [ 0.0, 1.0],
    [ 0.5, -1.0], [ 0.5, 1.0],
    [ 1.0, -1.0], [ 1.0, 1.0],
    [ 0.0,  0.0],
  ];

  for (let t = 0; t + 2 < ic; t += 3) {
    const i0 = srcIdx ? srcIdx[t] : t;
    const i1 = srcIdx ? srcIdx[t + 1] : t + 1;
    const i2 = srcIdx ? srcIdx[t + 2] : t + 2;
    if (nrm[i0 * 3 + 1] * nScale < 0.5) continue;
    const ax = pos[i0 * 3], az = pos[i0 * 3 + 2];
    const bx = pos[i1 * 3], bz = pos[i1 * 3 + 2];
    const cx = pos[i2 * 3], cz = pos[i2 * 3 + 2];
    const minX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
    const maxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
    const minZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
    const maxZ = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);

    const gx0 = Math.floor(minX / CELL);
    const gx1 = Math.floor(maxX / CELL);
    const gz0 = Math.floor(minZ / CELL);
    const gz1 = Math.floor(maxZ / CELL);

    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = candGrid.get(((gx + 32768) << 16) | ((gz + 32768) & 0xffff));
        if (!arr) continue;
        for (let j = 0; j < arr.length; j++) {
          const idx = arr[j];
          if (rejected[idx]) continue;
          const c = candidates[idx];
          const reach = c.halfLen + 0.35;
          if (c.x + reach < minX || c.x - reach > maxX || c.z + reach < minZ || c.z - reach > maxZ) continue;

          const pHL = c.halfLen + 0.12;
          const pHW = c.halfWidth + 0.12;
          const tx = c.dirX, tz = c.dirZ;
          const rx = -tz, rz = tx;

          let hit = false;
          // 1) Any of the 11 padded car footprint points inside sidewalk triangle
          for (let s = 0; s < SAMPLES.length; s++) {
            const sx = c.x + tx * (SAMPLES[s][0] * pHL) + rx * (SAMPLES[s][1] * pHW);
            const sz = c.z + tz * (SAMPLES[s][0] * pHL) + rz * (SAMPLES[s][1] * pHW);
            if (ptInTri2D(sx, sz, ax, az, bx, bz, cx, cz)) {
              hit = true;
              break;
            }
          }
          // 2) Any sidewalk triangle vertex poking inside the padded car OBB
          if (!hit) {
            const verts = [[ax, az], [bx, bz], [cx, cz]];
            for (let v = 0; v < 3; v++) {
              const vx = verts[v][0] - c.x;
              const vz = verts[v][1] - c.z;
              if (Math.abs(vx * tx + vz * tz) <= pHL && Math.abs(vx * rx + vz * rz) <= pHW) {
                hit = true;
                break;
              }
            }
          }
          if (hit) rejected[idx] = 1;
        }
      }
    }
  }

  const out = [];
  for (let i = 0; i < candidates.length; i++) {
    if (!rejected[i]) out.push(candidates[i]);
  }
  return out;
}

/**
 * Generates strictly-aligned curbside parked cars tucked cleanly inside Manhattan one-way side-street
 * asphalt gutters (0.00% raised-sidewalk clips, 0.00% active AI-lane overlaps, clear of crosswalks,
 * intersections, fire hydrants, bus shelters, subway kiosks, Citi Bikes, doorways, 220 CPS & Lincoln Center!).
 */
function generateCurbsideParkedCars(rawGraph, allProps, sampleTerrainFn, sidewalksSource = null) {
  if (!rawGraph || !Array.isArray(rawGraph.nodes) || !Array.isArray(rawGraph.edges)) return [];

  const nodes = rawGraph.nodes;
  const rawEdges = rawGraph.edges;

  // 1) Spatial hash over ALL street props for exact hydrant/bus/subway/doorway/tree clearance + fallback elevation
  const PROP_CELL = 25.0;
  const propGrid = new Map();
  for (let i = 0; i < allProps.length; i++) {
    const p = allProps[i];
    const k = `${Math.floor(p.x / PROP_CELL)},${Math.floor(p.z / PROP_CELL)}`;
    let arr = propGrid.get(k);
    if (!arr) { arr = []; propGrid.set(k, arr); }
    arr.push(p);
  }

  // 2) Spatial hash over ALL graph intersection nodes (enforce >= 15.5m corner/crosswalk setback!)
  const NODE_CELL = 30.0;
  const nodeGrid = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const nx = Number(n[0]), nz = Number(n[1]);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) continue;
    const k = `${Math.floor(nx / NODE_CELL)},${Math.floor(nz / NODE_CELL)}`;
    let arr = nodeGrid.get(k);
    if (!arr) { arr = []; nodeGrid.set(k, arr); }
    arr.push([nx, nz]);
  }

  // 3) Spatial hash over ALL road edge segments (so parked cars NEVER clip into cross-streets or centerlines!)
  const EDGE_CELL = 40.0;
  const edgeSegGrid = new Map();
  const directedPairs = new Set();
  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i];
    if (Array.isArray(e) && e.length >= 6) {
      directedPairs.add(`${e[0] | 0}_${e[1] | 0}`);
    }
  }

  for (let ei = 0; ei < rawEdges.length; ei++) {
    const e = rawEdges[ei];
    if (!Array.isArray(e) || e.length < 6) continue;
    const halfW = Math.max(3.0, Math.min(18.0, Number(e[2]) || 6.0));
    const pts = e[5];
    if (!Array.isArray(pts) || pts.length < 4) continue;
    for (let k = 0; k + 3 < pts.length; k += 2) {
      const ax = Number(pts[k]), az = Number(pts[k + 1]);
      const bx = Number(pts[k + 2]), bz = Number(pts[k + 3]);
      if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) continue;
      const minX = Math.min(ax, bx) - halfW - 6;
      const maxX = Math.max(ax, bx) + halfW + 6;
      const minZ = Math.min(az, bz) - halfW - 6;
      const maxZ = Math.max(az, bz) + halfW + 6;
      const gx0 = Math.floor(minX / EDGE_CELL), gx1 = Math.floor(maxX / EDGE_CELL);
      const gz0 = Math.floor(minZ / EDGE_CELL), gz1 = Math.floor(maxZ / EDGE_CELL);
      const segRec = { ei, ax, az, bx, bz, halfW };
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = `${gx},${gz}`;
          let arr = edgeSegGrid.get(key);
          if (!arr) { arr = []; edgeSegGrid.set(key, arr); }
          arr.push(segRec);
        }
      }
    }
  }

  function pointToSegDistSq(px, pz, ax, az, bx, bz) {
    const vx = bx - ax, vz = bz - az;
    const l2 = vx * vx + vz * vz;
    if (l2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
    const cx = ax + t * vx, cz = az + t * vz;
    return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  }

  function isNearAnyNode(px, pz, minD) {
    const minD2 = minD * minD;
    const gx = Math.floor(px / NODE_CELL), gz = Math.floor(pz / NODE_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = nodeGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const d2 = (px - arr[i][0]) ** 2 + (pz - arr[i][1]) ** 2;
          if (d2 < minD2) return true;
        }
      }
    }
    return false;
  }

  function hitsOtherRoadOrCenterline(px, pz, hostEi) {
    const gx = Math.floor(px / EDGE_CELL), gz = Math.floor(pz / EDGE_CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = edgeSegGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const seg = arr[i];
          const d2 = pointToSegDistSq(px, pz, seg.ax, seg.az, seg.bx, seg.bz);
          if (seg.ei === hostEi) {
            // Strictly clear of host road centerline (>= 2.35m!)
            if (d2 < 2.35 * 2.35) return true;
          } else {
            // Strictly clear of any other intersecting/adjacent roadway + sidewalk corner!
            const clr = seg.halfW + 3.2;
            if (d2 < clr * clr) return true;
          }
        }
      }
    }
    return false;
  }

  // Min distance required from each street_props.bin kind (hydrants 6.8m, bus shelters 12m, doorways 5.5m, etc.)
  const KIND_MIN_DIST_SQ = [
    2.6 * 2.6,   // 0: streetlamp
    10.0 * 10.0, // 1: traffic signal (intersection corner)
    3.4 * 3.4,   // 2: avenue tree
    9.0 * 9.0,   // 3: subway entrance
    6.8 * 6.8,   // 4: NYC fire hydrant (15 ft law!)
    12.0 * 12.0, // 5: bus stop shelter (no parking in bus zone!)
    3.2 * 3.2,   // 6: planter/mailbox/LinkNYC/ParkNYC
    5.2 * 5.2,   // 7: storefront awning
    8.0 * 8.0,   // 8: Citi Bike dock
    7.5 * 7.5,   // 9: Con Ed steam vent
    5.6 * 5.6,   // 10: skyscraper revolving door
    5.4 * 5.4,   // 11: brownstone stoop
    5.6 * 5.6,   // 12: doorman canopy
    5.4 * 5.4,   // 13: retail doorway
    4.0 * 4.0,   // 14: cellar hatch
    4.6 * 4.6,   // 15: sidewalk cafe
  ];

  function checkPropsAndElevation(px, pz) {
    const gx = Math.floor(px / PROP_CELL), gz = Math.floor(pz / PROP_CELL);
    let wSum = 0, ySum = 0, nearBlockProp = false;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = propGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const pr = arr[i];
          const d2 = (px - pr.x) ** 2 + (pz - pr.z) ** 2;
          if (d2 < KIND_MIN_DIST_SQ[pr.kind]) return null;
          if (d2 < 24.0 * 24.0) {
            nearBlockProp = true;
            const w = 1.0 / (d2 + 1.0);
            wSum += w;
            ySum += w * pr.y;
          }
        }
      }
    }
    if (!nearBlockProp) return null; // Only park on verified developed city blocks!
    return wSum > 0 ? ySum / wSum - 0.16 : null;
  }

  const placedGrid = new Map();
  function isFarFromParkedCars(px, pz, minSep = 6.9) {
    const min2 = minSep * minSep;
    const gx = Math.floor(px / 16), gz = Math.floor(pz / 16);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = placedGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const d2 = (px - arr[i].x) ** 2 + (pz - arr[i].z) ** 2;
          if (d2 < min2) return false;
        }
      }
    }
    return true;
  }

  const parkedCars = [];
  const MAX_PARKED_CARS = 860;
  const MAX_CANDIDATES = sidewalksSource ? 1200 : MAX_PARKED_CARS;

  // Deterministic order across Manhattan core side streets so Midtown/Village/Chelsea/SoHo/UES/UWS/FiDi all feel alive!
  const sideIndices = [];
  for (let ei = 0; ei < rawEdges.length; ei++) {
    const e = rawEdges[ei];
    if (!Array.isArray(e) || e.length < 6) continue;
    if (e.length >= 9 && Array.isArray(e[8])) continue; // Never park on elevated3D highway viaducts!
    const fromNode = e[0] | 0, toNode = e[1] | 0;
    const halfW = Number(e[2]) || 0;
    const isMajor = Number(e[3]) ? 1 : 0;
    const axis = Number(e[4]) ? 1 : 0;
    if (isMajor !== 0 || axis !== 1) continue; // Strictly crosstown side streets!
    if (halfW < 4.35 || halfW > 6.2) continue;

    const hasReverse = directedPairs.has(`${toNode}_${fromNode}`);
    const isOneWay = hasReverse ? 0 : e.length >= 8 ? (Number(e[7]) ? 1 : 0) : 1;
    if (!isOneWay) continue;

    const roadLanes = e.length >= 7 && Number.isFinite(Number(e[6])) ? Math.round(Number(e[6])) : 2;
    const isMultiLane = roadLanes >= 3 && halfW >= 5.2;
    if (isMultiLane) continue; // Single-lane one-way side street -> AI runs right of center, left gutter has wide clearance!

    const pts = e[5];
    if (!Array.isArray(pts) || pts.length < 4) continue;
    const mz = 0.5 * (Number(pts[1]) + Number(pts[pts.length - 1]));
    if (mz < -4600 || mz > 4700) continue;

    sideIndices.push({ ei, sortKey: hash01(Number(pts[0]), mz, ei * 29 + 7) });
  }
  sideIndices.sort((a, b) => a.sortKey - b.sortKey);

  for (let si = 0; si < sideIndices.length && parkedCars.length < MAX_CANDIDATES; si++) {
    const ei = sideIndices[si].ei;
    const e = rawEdges[ei];
    const halfW = Number(e[2]);
    const pts = e[5];

    // True asphalt gutter edge sits at `halfW * 0.88` (matching `sidewalks.bin` 0.885*halfW granite curb!).
    // Tuck outer curb-side edge (`maxHalfW = 0.96m`) cleanly >= 14cm INSIDE the asphalt gutter, while keeping
    // >= 2.25m center-to-center clearance from active AI traffic lane (`aiLaneOff`)!
    const aiLaneOff = Math.min(halfW * 0.16, 0.85);
    const maxCarHalfW = 0.96;
    const gutterCenterMax = halfW * 0.88 - maxCarHalfW - 0.15;
    if (gutterCenterMax < 1.95) continue;

    const curbSides = [];
    if (Math.abs(-gutterCenterMax - aiLaneOff) >= 2.35) curbSides.push(-1);
    if (Math.abs(gutterCenterMax - aiLaneOff) >= 2.55) curbSides.push(1);
    if (curbSides.length === 0) continue;

    for (let k = 0; k + 3 < pts.length && parkedCars.length < MAX_CANDIDATES; k += 2) {
      const ax = Number(pts[k]), az = Number(pts[k + 1]);
      const bx = Number(pts[k + 2]), bz = Number(pts[k + 3]);
      const segDx = bx - ax, segDz = bz - az;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 40.0) continue; // Only cleanly long mid-block stretches!

      const tx = segDx / segLen, tz = segDz / segLen;
      const rx = -tz, rz = tx; // Right vector matching treesAndTraffic.js!
      const rotY = Math.atan2(tx, tz); // Parked neatly facing WITH one-way traffic!

      for (let cs = 0; cs < curbSides.length && parkedCars.length < MAX_CANDIDATES; cs++) {
        const sideSign = curbSides[cs];

        // Walk mid-block with realistic NYC gaps (strict >= 15.5m setback from BOTH corners!)
        let d = 16.5 + hash01(ax + sideSign * 7, az, ei + k) * 5.0;
        const dEnd = segLen - 16.5;
        while (d <= dEnd && parkedCars.length < MAX_CANDIDATES) {
          const hSlot = hash01(ax + d * 1.7, az - d * 1.3, ei * 13 + cs * 31);
          if (hSlot < 0.58) {
            const isSuv = hash01(ax + d, az - d, ei + 911) > 0.64;
            const carHalfW = isSuv ? 0.96 : 0.93;
            const latOff = sideSign * (halfW * 0.88 - carHalfW - 0.16);
            if (Math.abs(latOff - aiLaneOff) >= 2.30) {
              const px = ax + tx * d + rx * latOff;
              const pz = az + tz * d + rz * latOff;

              // Check Hero Plazas (220 CPS porte-cochère + Lincoln Center Plaza)
              if (
                !isInsideHeroPlazaExclusion(px, pz, 5.5) &&
                !isNearAnyNode(px, pz, 15.5) &&
                isFarFromParkedCars(px, pz, 6.9)
              ) {
                // Check center + front/rear bumper against ALL road centerlines & cross-streets
                const fx = px + tx * 2.25, fz = pz + tz * 2.25;
                const bxCar = px - tx * 2.25, bzCar = pz - tz * 2.25;
                if (
                  !hitsOtherRoadOrCenterline(px, pz, ei) &&
                  !hitsOtherRoadOrCenterline(fx, fz, ei) &&
                  !hitsOtherRoadOrCenterline(bxCar, bzCar, ei)
                ) {
                  const estY = checkPropsAndElevation(px, pz);
                  if (estY !== null) {
                    let py = estY;
                    let pitch = 0;
                    if (typeof sampleTerrainFn === "function") {
                      const yF = sampleTerrainFn(fx, fz) + 0.28;
                      const yR = sampleTerrainFn(bxCar, bzCar) + 0.28;
                      if (Number.isFinite(yF) && Number.isFinite(yR)) {
                        py = 0.5 * (yF + yR);
                        pitch = THREE.MathUtils.clamp(-(yF - yR) / 4.5, -0.15, 0.15);
                      }
                    }
                    const rec = {
                      x: px,
                      y: py,
                      z: pz,
                      rotY,
                      pitch,
                      dirX: tx,
                      dirZ: tz,
                      halfLen: isSuv ? 2.28 : 2.20,
                      halfWidth: carHalfW,
                      isSuv,
                      seed: hash01(pz, px, ei * 7 + parkedCars.length),
                    };
                    parkedCars.push(rec);
                    const pk = `${Math.floor(px / 16)},${Math.floor(pz / 16)}`;
                    let pArr = placedGrid.get(pk);
                    if (!pArr) { pArr = []; placedGrid.set(pk, pArr); }
                    pArr.push(rec);
                  }
                }
              }
            }
          }
          d += 7.4 + hash01(az + d, ax - d, ei + 53) * 6.2;
        }
      }
    }
  }

  // Exact streaming verification against sidewalks.bin (guarantees 0.00% raised-sidewalk clips!)
  const verified = sidewalksSource
    ? filterParkedCarsAgainstSidewalks(parkedCars, sidewalksSource)
    : parkedCars;
  return verified.length > MAX_PARKED_CARS ? verified.slice(0, MAX_PARKED_CARS) : verified;
}

/**
 * Loads `/data/street_props.bin` (Float32Array stride 5: [x, y, z, rotY, kind])
 * and builds instanced NYC street furniture partitioned into 5 spatial district clusters
 * with accurate computed bounding spheres (`frustumCulled = true`) + altitude-adaptive LOD:
 *   kind=0: Cobra-Head Streetlamp + additive night light-cone/halo
 *   kind=1: NYC Yellow Traffic Signal Pole + synced 18s red/amber/green lenses
 *   kind=2: Avenue Sidewalk Tree (granite planter + trunk + rounded canopy)
 *   kind=3: Classic Green NYC Subway Entrance Kiosk + glowing globes
 *   kind=4: NYC Classic Fire Hydrant
 *   kind=5: NYC Glass & Steel Bus Stop Shelter + backlit ad panel
 *   kind=6: Sidewalk Granite Planter Box + Classic Navy-Blue USPS Mailbox
 *   kind=7: Ground-Floor 3D Commercial Storefront Awning / Canopy
 *   kind=8: NYC Citi Bike Royal-Blue Docking Station (<= 140 tris, 6 docked bikes + map kiosk)
 *   kind=9: NYC Con Ed Striped Street Steam Vent + GPU-animated rising white steam plumes (0..18m)
 *   kind=10: Skyscraper 3D Glass Revolving Door + Illuminated Brushed-Steel Marquee Canopy
 *   kind=11: NYC Brownstone 3D 6-Step Carved Stone Stoop + Wrought-Iron Handrails + Arched Door
 *   kind=12: UES / Park Ave / Pre-War 3D Doorman Fabric Canopy + Brass Vestibule
 *   kind=13: Commercial Retail / Boutique / Cafe 3D Recessed Double Glass Storefront Door + Illuminated Signbox
 *   kind=14: NYC 3D Angled Steel Cellar Bulkhead Doors (Bilco Sidewalk Hatches)
 *   kind=15: NYC Sidewalk Cafe Umbrella Table Set & Classic Wire Litter Basket
 *
 * Returns { group, count, update(time, nightFactor, cameraPos?) }
 */
export async function buildStreetFurniture(url, options = null) {
  const group = new THREE.Group();
  group.name = "NYC_StreetFurniture";

  const emptyDebug = () => ({
    meshes: [],
    kindTotals: [],
    linkNycCount: 0,
    parkNycCount: 0,
    planterMailboxCount: 0,
    parkedCarCount: 0,
  });
  const emptyCollide = () => ({ hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0, normalX: 0, normalZ: 0, penetration: 0, otherSpeed: 0 });

  let data = null;
  let sampleTerrainFn = options && typeof options.sampleTerrain === "function" ? options.sampleTerrain : null;
  let rawTrafficGraph = options && options.trafficGraph && typeof options.trafficGraph === "object" ? options.trafficGraph : null;
  let sidewalksSource = (options && (options.sidewalksGeo || options.sidewalksBuffer)) || null;

  try {
    if (url && typeof url === "object" && ArrayBuffer.isView(url)) {
      data =
        url instanceof Float32Array
          ? url
          : new Float32Array(url.buffer, url.byteOffset, Math.floor(url.byteLength / 4));
    } else if (url) {
      const graphUrl = (options && options.trafficGraphUrl) || "/data/traffic_graph.json";
      const terrainUrl = (options && options.terrainUrl) || "/data/terrain.bin";
      const sidewalksUrl = (options && options.sidewalksUrl) || "/data/sidewalks.bin";
      const tasks = [
        fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
        rawTrafficGraph
          ? Promise.resolve(rawTrafficGraph)
          : fetch(graphUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        sampleTerrainFn
          ? Promise.resolve(null)
          : loadTerrainGrid(terrainUrl).catch(() => null),
        sidewalksSource
          ? Promise.resolve(sidewalksSource)
          : fetch(sidewalksUrl).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
      ];
      const [spBuf, tgJson, terrainGrid, swBuf] = await Promise.all(tasks);
      if (spBuf && spBuf.byteLength >= 20) {
        data = new Float32Array(spBuf);
      }
      if (tgJson && Array.isArray(tgJson.nodes) && Array.isArray(tgJson.edges)) {
        rawTrafficGraph = tgJson;
      }
      if (!sampleTerrainFn && terrainGrid && typeof terrainGrid.sample === "function") {
        sampleTerrainFn = terrainGrid.sample;
      }
      if (!sidewalksSource && swBuf) {
        sidewalksSource = swBuf;
      }
    }
  } catch {
    data = null;
  }

  if (!data || data.length < 5) {
    return {
      group,
      count: 0,
      update() {},
      getParkedCars: () => [],
      getDestructiblePropData: () => [],
      getParkedCarColliderData: () => [],
      hideInstancedProp() {},
      collapseBakedRange() {},
      markParkedCarHidden() {},
      restoreAllHidden() {},
      hidePropsInFootprint: () => 0,
      restorePropsInFootprint: () => 0,
      restoreAllHiddenProps() {},
      findNearestParkedCar: () => null,
      hijackParkedCar: () => ({ ok: false }),
      restoreHijackedParkedCars: () => 0,
      setShadowsEnabled() {},
      applyTieredCulling() { return 0; },
      collideParkedCars: emptyCollide,
      _getDebug: emptyDebug,
    };
  }

  const totalRecords = Math.floor(data.length / 5);
  const KIND_COUNT = 16;
  const buckets = Array.from({ length: KIND_COUNT }, () =>
    Array.from({ length: DISTRICT_ZONES.length }, () => [])
  );
  const kindTotals = new Int32Array(KIND_COUNT);
  const allAcceptedProps = [];

  for (let i = 0; i < totalRecords; i++) {
    const base = i * 5;
    const x = data[base];
    const y = data[base + 1];
    const z = data[base + 2];
    const rotY = data[base + 3];
    const kind = Math.round(data[base + 4]);

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (kind < 0 || kind >= KIND_COUNT) continue;
    // Strict Hero Plaza guard: zero props ever overlap 220 CPS porte-cochère or Lincoln Center Plaza!
    if (isInsideHeroPlazaExclusion(x, z, 0.0)) continue;
    const ry = Number.isFinite(rotY) ? rotY : 0;

    const rec = { x, y, z, rotY: ry, idx: i, kind };
    const zone = getDistrictZoneIndex(z);
    buckets[kind][zone].push(rec);
    allAcceptedProps.push(rec);
    kindTotals[kind]++;
  }

  let count = 0;
  for (let k = 0; k < KIND_COUNT; k++) count += kindTotals[k];
  if (count === 0) {
    return {
      group,
      count: 0,
      update() {},
      getParkedCars: () => [],
      getDestructiblePropData: () => [],
      getParkedCarColliderData: () => [],
      hideInstancedProp() {},
      collapseBakedRange() {},
      markParkedCarHidden() {},
      restoreAllHidden() {},
      hidePropsInFootprint: () => 0,
      restorePropsInFootprint: () => 0,
      restoreAllHiddenProps() {},
      findNearestParkedCar: () => null,
      hijackParkedCar: () => ({ ok: false }),
      restoreHijackedParkedCars: () => 0,
      setShadowsEnabled() {},
      applyTieredCulling() { return 0; },
      collideParkedCars: emptyCollide,
      _getDebug: emptyDebug,
    };
  }

  // Generate strictly-aligned curbside parked cars tucked cleanly in the gutter (0% sidewalk clips!)
  const parkedCars = generateCurbsideParkedCars(rawTrafficGraph, allAcceptedProps, sampleTerrainFn, sidewalksSource);
  sidewalksSource = null; // Release temporary buffer immediately for GC!
  count += parkedCars.length;
  const destructibleProps = [];

  // 100m 2D spatial hash over ALL building-adjacent & sidewalk props (awnings, doors, stoops, canopies,
  // kiosks, cafes, shelters, hydrants, Citi Bikes, steam vents) for O(1) collapse footprint hiding!
  const FP_CELL = 100.0;
  const footprintPropGrid = new Map();
  function registerFootprintProp(entry) {
    const k = `${Math.floor(entry.x / FP_CELL)},${Math.floor(entry.z / FP_CELL)}`;
    let cell = footprintPropGrid.get(k);
    if (!cell) {
      cell = [];
      footprintPropGrid.set(k, cell);
    }
    cell.push(entry);
    return entry;
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Helper to record exact XZ bounds of an instance list for zero-allocation point-to-AABB culling
  function computeListBounds(list, pad = 4.0) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  }

  // Zero-allocation altitude + point-to-AABB XZ horizontal distance culling groups:
  //   - detailTiles (kind 14, 15): visible ONLY when cameraY <= 240 AND XZ AABB dist <= 240m
  //   - entranceTiles (kind 6, 10..13, parked cars): visible ONLY when cameraY <= 380 AND XZ AABB dist <= 380m
  //   - midDistClusters (kind 4, 5, 7, 8, 9): XZ AABB dist <= 550m when cameraY < 450 (+ >520m / >950m alt hide)
  //   - streetZoneClusters (kind 0, 1, 2, 3): XZ AABB dist <= 1350m when alt < 45m, ramping to 5500m at 100m,
  //     full island >= 100m (+ kind 0, 1 hidden when alt > 950m); canopies castShadow only <= 320m when alt < 45m!
  const detailTiles = [];
  const entranceTiles = [];
  const midDistClusters = [];
  const mediumAltHideMeshes = [];
  const lampHaloClusters = []; // Night cones: visible only when nf > 0.15 AND alt <= 520m (and <= 550m XZ below 450m)
  const signalClusters = [];
  const allClusterMeshes = [];

  let lampGlowMat = null;
  let lampHaloMat = null;
  let subwayGlobeMat = null;
  let busAdMat = null;
  let entranceGlowMat = null;
  let citiBikeTris = 0;
  let signalTris = 0;
  let avenueTreeBaseTris = 0;
  let avenueTreeCanopyTris = 0;
  let subwayTris = 0;
  let parkedCarTris = 0;
  let linkNycCount = 0;
  let parkNycCount = 0;
  let planterMailboxCount = 0;
  const entranceTris = {};
  const steamUniforms = {
    uTime: { value: 0.0 },
    uNightFactor: { value: 0.0 },
  };

  // ---- Kind 0: NYC Cobra-Head Streetlamps ----
  if (kindTotals[0] > 0) {
    const { poleGeo, lampGeo, haloGeo } = createStreetlampGeometries();
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.56,
    });
    lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff5dc,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 0.14,
      roughness: 0.22,
      metalness: 0.05,
    });
    lampHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[0][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, n);
      const lampMesh = new THREE.InstancedMesh(lampGeo, lampGlowMat, n);
      const haloMesh = new THREE.InstancedMesh(haloGeo, lampHaloMat, n);
      poleMesh.name = `Street_CobraLamps_Poles_${zName}`;
      lampMesh.name = `Street_CobraLamps_Luminaires_${zName}`;
      haloMesh.name = `Street_CobraLamps_NightHalos_${zName}`;
      poleMesh.castShadow = false;
      poleMesh.receiveShadow = true;
      lampMesh.castShadow = false;
      lampMesh.receiveShadow = false;
      haloMesh.castShadow = false;
      haloMesh.receiveShadow = false;
      haloMesh.visible = false;
      haloMesh.renderOrder = 6;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMesh.setMatrixAt(i, dummy.matrix);
        lampMesh.setMatrixAt(i, dummy.matrix);
        haloMesh.setMatrixAt(i, dummy.matrix);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 0,
          subKind: "lamp",
          tier: 1,
          radius: 0.28,
          halfW: 0.28,
          halfL: 0.28,
          mass: 185,
          meshes: [poleMesh, lampMesh, haloMesh],
          instanceId: i,
        });
      }

      finalizeInstancedCluster(poleMesh, 4.0);
      finalizeInstancedCluster(lampMesh, 4.0);
      finalizeInstancedCluster(haloMesh, 8.0);
      poleMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      lampMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      haloMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      haloMesh.userData.selfCulled = true;
      group.add(poleMesh, lampMesh, haloMesh);
      allClusterMeshes.push(poleMesh, lampMesh, haloMesh);
      mediumAltHideMeshes.push(poleMesh, lampMesh);
      const hb = computeListBounds(list, 8.0);
      lampHaloClusters.push({ mesh: haloMesh, minX: hb.minX, maxX: hb.maxX, minZ: hb.minZ, maxZ: hb.maxZ, cullDistSq: STREET_CULL_TIERS.MEDIUM * STREET_CULL_TIERS.MEDIUM, lastVisible: false });
    }
  }

  // ---- Kind 1: NYC Cantilevered Mast-Arm Traffic Signal Poles + Green Street Blades + Animated WALK/DON'T WALK ----
  if (kindTotals[1] > 0) {
    const { poleGeo, redLensGeo, amberLensGeo, greenLensGeo } = createTrafficSignalGeometries();
    signalTris =
      (poleGeo.getAttribute("position").count +
        redLensGeo.getAttribute("position").count +
        amberLensGeo.getAttribute("position").count +
        greenLensGeo.getAttribute("position").count) /
      3;
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.46,
    });
    // vertexColors enabled so traffic Red/Amber/Green AND pedestrian WALK (lunar-white) / DON'T WALK (orange) share 0 extra DCs!
    const redLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    const amberLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    const greenLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[1][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, n);
      const redLensMesh = new THREE.InstancedMesh(redLensGeo, redLensMat, n);
      const amberLensMesh = new THREE.InstancedMesh(amberLensGeo, amberLensMat, n);
      const greenLensMesh = new THREE.InstancedMesh(greenLensGeo, greenLensMat, n);
      poleMesh.name = `Street_TrafficSignals_Poles_${zName}`;
      redLensMesh.name = `Street_TrafficSignals_RedLenses_${zName}`;
      amberLensMesh.name = `Street_TrafficSignals_AmberLenses_${zName}`;
      greenLensMesh.name = `Street_TrafficSignals_GreenLenses_${zName}`;
      poleMesh.castShadow = false;
      poleMesh.receiveShadow = true;
      redLensMesh.castShadow = false;
      redLensMesh.receiveShadow = false;
      amberLensMesh.castShadow = false;
      amberLensMesh.receiveShadow = false;
      greenLensMesh.castShadow = false;
      greenLensMesh.receiveShadow = false;

      const signalAxes = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMesh.setMatrixAt(i, dummy.matrix);
        redLensMesh.setMatrixAt(i, dummy.matrix);
        amberLensMesh.setMatrixAt(i, dummy.matrix);
        greenLensMesh.setMatrixAt(i, dummy.matrix);

        const faceX = Math.cos(p.rotY);
        const faceZ = -Math.sin(p.rotY);
        const dotAve = Math.abs(faceX * AVE_DIR_X + faceZ * AVE_DIR_Z);
        const dotCross = Math.abs(faceX * CROSS_DIR_X + faceZ * CROSS_DIR_Z);
        signalAxes[i] = dotAve >= dotCross ? 0 : 1;

        col.setRGB(0.15, 0.15, 0.15);
        redLensMesh.setColorAt(i, col);
        amberLensMesh.setColorAt(i, col);
        greenLensMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 1,
          subKind: "signal",
          tier: 1,
          radius: 0.34,
          halfW: 0.34,
          halfL: 0.34,
          mass: 320,
          meshes: [poleMesh, redLensMesh, amberLensMesh, greenLensMesh],
          instanceId: i,
        });
      }

      finalizeInstancedCluster(poleMesh, 4.0);
      finalizeInstancedCluster(redLensMesh, 4.0);
      finalizeInstancedCluster(amberLensMesh, 4.0);
      finalizeInstancedCluster(greenLensMesh, 4.0);
      poleMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      redLensMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      amberLensMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      greenLensMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      group.add(poleMesh, redLensMesh, amberLensMesh, greenLensMesh);
      allClusterMeshes.push(poleMesh, redLensMesh, amberLensMesh, greenLensMesh);
      mediumAltHideMeshes.push(poleMesh, redLensMesh, amberLensMesh, greenLensMesh);
      signalClusters.push({ redLensMesh, amberLensMesh, greenLensMesh, signalAxes });
    }
  }

  // ---- Kind 2: Lush Botanical Avenue Sidewalk Trees + 1.5m Wrought-Iron Tree Guards (ALWAYS visible!) ----
  if (kindTotals[2] > 0) {
    const { baseGeo, canopyGeo } = createAvenueTreeGeometries();
    avenueTreeBaseTris = baseGeo.getAttribute("position").count / 3;
    avenueTreeCanopyTris = canopyGeo.getAttribute("position").count / 3;
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.14,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.87,
      metalness: 0.0,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[2][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const baseMesh = new THREE.InstancedMesh(baseGeo, baseMat, n);
      const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, n);
      baseMesh.name = `Street_AvenueTrees_Planters_${zName}`;
      canopyMesh.name = `Street_AvenueTrees_Canopies_${zName}`;
      baseMesh.castShadow = false;
      baseMesh.receiveShadow = true;
      canopyMesh.castShadow = true;
      canopyMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        const h1 = hash01(p.x, p.z, p.idx);
        const h2 = hash01(p.z, p.x, p.idx + 97);
        const h3 = hash01(p.x + 41, p.z - 19, p.idx + 211);
        const scXZ = 0.88 + h1 * 0.28;
        const scY = 0.90 + h2 * 0.26;

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1.0, scY, 1.0);
        dummy.updateMatrix();
        baseMesh.setMatrixAt(i, dummy.matrix);

        dummy.rotation.set(0, h1 * Math.PI * 2, 0);
        dummy.scale.set(scXZ, scY, scXZ);
        dummy.updateMatrix();
        canopyMesh.setMatrixAt(i, dummy.matrix);

        // Authentic Manhattan avenue tree species (London Plane / Pin Oak / Honey Locust / Callery Pear)
        let hue, sat, lit;
        if (h3 < 0.58) {
          hue = 0.268 + h1 * 0.060;
          sat = 0.35 + h2 * 0.13;
          lit = 0.22 + h3 * 0.10;
        } else if (h3 < 0.90) {
          hue = 0.228 + h1 * 0.042;
          sat = 0.37 + h2 * 0.12;
          lit = 0.25 + (h3 - 0.58) * 0.22;
        } else {
          hue = 0.185 + h1 * 0.040;
          sat = 0.42 + h2 * 0.10;
          lit = 0.27 + (h3 - 0.90) * 0.50;
        }
        col.setHSL(hue, sat, lit);
        canopyMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 2,
          subKind: "avenue_tree",
          tier: 2,
          radius: 0.72,
          halfW: 0.72,
          halfL: 0.72,
          colorHex: col.getHex(),
        });
      }

      finalizeInstancedCluster(baseMesh, 3.0);
      finalizeInstancedCluster(canopyMesh, 5.0);
      baseMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      canopyMesh.userData.cullDist = STREET_CULL_TIERS.TALL;
      group.add(baseMesh, canopyMesh);
      allClusterMeshes.push(baseMesh, canopyMesh);
    }
  }

  // ---- Kind 3: Classic Green NYC Subway Entrance Stairs & Glowing Green/Red Globes (ALWAYS visible!) ----
  if (kindTotals[3] > 0) {
    const { frameGeo, globeGeo } = createSubwayKioskGeometries();
    subwayTris =
      (frameGeo.getAttribute("position").count + globeGeo.getAttribute("position").count) / 3;
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.46,
    });
    subwayGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.38,
      roughness: 0.20,
      metalness: 0.05,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[3][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const frameMesh = new THREE.InstancedMesh(frameGeo, frameMat, n);
      const globeMesh = new THREE.InstancedMesh(globeGeo, subwayGlobeMat, n);
      frameMesh.name = `Street_SubwayKiosks_Structure_${zName}`;
      globeMesh.name = `Street_SubwayKiosks_Globes_${zName}`;
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      globeMesh.castShadow = false;
      globeMesh.receiveShadow = false;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        frameMesh.setMatrixAt(i, dummy.matrix);
        globeMesh.setMatrixAt(i, dummy.matrix);

        // ~82% iconic MTA glowing emerald-green globes + ~18% authentic NYC red exit/part-time globes!
        const isRedGlobe = hash01(p.x, p.z, p.idx + 313) > 0.82;
        if (isRedGlobe) {
          col.setHex(0xff5242);
        } else {
          col.setHex(0x42e894);
        }
        globeMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 3,
          subKind: "subway",
          tier: 2,
          isObb: true,
          halfW: 2.48,
          halfL: 1.19,
        });
      }

      finalizeInstancedCluster(frameMesh, 3.5);
      finalizeInstancedCluster(globeMesh, 3.5);
      frameMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      globeMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      group.add(frameMesh, globeMesh);
      allClusterMeshes.push(frameMesh, globeMesh);
    }
  }

  // ---- Kind 4: NYC Classic Fire Hydrants (hidden at alt > 520m) ----
  if (kindTotals[4] > 0) {
    const hydrantGeo = createFireHydrantGeometry();
    const hydrantMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.40,
      metalness: 0.54,
      envMapIntensity: 1.15,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[4][z];
      const n = list.length;
      if (n === 0) continue;

      const hydrantMesh = new THREE.InstancedMesh(hydrantGeo, hydrantMat, n);
      hydrantMesh.name = `Street_FireHydrants_${DISTRICT_ZONES[z]}`;
      hydrantMesh.castShadow = false;
      hydrantMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        hydrantMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx);
        const s = 0.92 + h * 0.14;
        col.setRGB(s, s, s * 1.01);
        hydrantMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 4,
          subKind: "hydrant",
          tier: 1,
          radius: 0.28,
          halfW: 0.28,
          halfL: 0.28,
          mass: 90,
          meshes: [hydrantMesh],
          instanceId: i,
        });
        registerFootprintProp({ x: p.x, z: p.z, kind: 4, meshes: [hydrantMesh], instanceId: i });
      }

      finalizeInstancedCluster(hydrantMesh, 1.5);
      hydrantMesh.userData.cullDist = STREET_CULL_TIERS.MICRO;
      hydrantMesh.userData.selfCulled = true;
      group.add(hydrantMesh);
      allClusterMeshes.push(hydrantMesh);
      const b = computeListBounds(list, 2.0);
      midDistClusters.push({ meshes: [hydrantMesh], minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxAlt: 520, cullDistSq: STREET_CULL_TIERS.MICRO * STREET_CULL_TIERS.MICRO, lastVisible: true });
    }
  }

  // ---- Kind 5: NYC Glass & Steel Bus Stop Shelters (hidden at alt > 950m) ----
  if (kindTotals[5] > 0) {
    const { frameGeo, glassGeo, adGeo } = createBusShelterGeometries();
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.58,
      envMapIntensity: 1.1,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x9ac6e2,
      roughness: 0.10,
      metalness: 0.42,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.40,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    busAdMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffe4b8),
      emissiveIntensity: 0.06,
      roughness: 0.28,
      metalness: 0.05,
    });

    const adPalettes = [0xf5d694, 0xe6a8b8, 0x9fc5e8, 0x9bd4c4, 0xf0e4cf, 0xe8b68c];

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[5][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const frameMesh = new THREE.InstancedMesh(frameGeo, frameMat, n);
      const glassMesh = new THREE.InstancedMesh(glassGeo, glassMat, n);
      const adMesh = new THREE.InstancedMesh(adGeo, busAdMat, n);
      frameMesh.name = `Street_BusShelters_Frame_${zName}`;
      glassMesh.name = `Street_BusShelters_Glass_${zName}`;
      adMesh.name = `Street_BusShelters_AdPanels_${zName}`;
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = false;
      adMesh.castShadow = false;
      adMesh.receiveShadow = false;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        frameMesh.setMatrixAt(i, dummy.matrix);
        glassMesh.setMatrixAt(i, dummy.matrix);
        adMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx + 17);
        col.setHex(adPalettes[Math.floor(h * adPalettes.length) % adPalettes.length]);
        adMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 5,
          subKind: "bus_shelter",
          tier: 2,
          isObb: true,
          halfW: 1.96,
          halfL: 0.84,
          shatterGlass: true,
          meshes: [glassMesh],
          instanceId: i,
        });
        registerFootprintProp({ x: p.x, z: p.z, kind: 5, meshes: [frameMesh, glassMesh, adMesh], instanceId: i });
      }

      finalizeInstancedCluster(frameMesh, 3.0);
      finalizeInstancedCluster(glassMesh, 3.0);
      finalizeInstancedCluster(adMesh, 3.0);
      frameMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      glassMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      adMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      frameMesh.userData.selfCulled = true;
      glassMesh.userData.selfCulled = true;
      adMesh.userData.selfCulled = true;
      group.add(frameMesh, glassMesh, adMesh);
      allClusterMeshes.push(frameMesh, glassMesh, adMesh);
      const b = computeListBounds(list, 3.5);
      midDistClusters.push({ meshes: [frameMesh, glassMesh, adMesh], minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxAlt: 950, cullDistSq: STREET_CULL_TIERS.MEDIUM * STREET_CULL_TIERS.MEDIUM, lastVisible: true });
    }
  }

  // ---- Kind 6 (Planter/USPS Mailbox + LinkNYC Aluminum Kiosks + ParkNYC Solar Pay Meters) ----
  // Merged directly into our 800m x 800m material-batched entranceTiles below (-5 net draw calls!)

  // ---- Kind 7: Ground-Floor 3D Commercial Storefront Awnings / Canopies (hidden at alt > 950m) ----
  if (kindTotals[7] > 0) {
    const awningGeo = createStorefrontAwningGeometry();
    const awningMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.80,
      metalness: 0.05,
    });
    const awningPalette = [
      0x1b365d, 0x1d4d35, 0x6e1f2d, 0x2d333c,
      0xe0d6c0, 0xa44a32, 0x314e6b, 0x473327,
    ];

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[7][z];
      const n = list.length;
      if (n === 0) continue;

      const awningMesh = new THREE.InstancedMesh(awningGeo, awningMat, n);
      awningMesh.name = `Street_StorefrontAwnings_${DISTRICT_ZONES[z]}`;
      awningMesh.castShadow = true;
      awningMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        awningMesh.setMatrixAt(i, dummy.matrix);

        const h1 = hash01(p.x, p.z, p.idx + 59);
        const h2 = hash01(p.z, p.x, p.idx + 127);
        col.setHex(awningPalette[Math.floor(h1 * awningPalette.length) % awningPalette.length]);
        col.multiplyScalar(0.92 + h2 * 0.14);
        awningMesh.setColorAt(i, col);
        registerFootprintProp({ x: p.x, z: p.z, kind: 7, meshes: [awningMesh], instanceId: i });
      }

      finalizeInstancedCluster(awningMesh, 3.5);
      awningMesh.userData.cullDist = STREET_CULL_TIERS.MEDIUM;
      awningMesh.userData.selfCulled = true;
      group.add(awningMesh);
      allClusterMeshes.push(awningMesh);
      const b = computeListBounds(list, 4.0);
      midDistClusters.push({ meshes: [awningMesh], minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxAlt: 950, cullDistSq: STREET_CULL_TIERS.MEDIUM * STREET_CULL_TIERS.MEDIUM, lastVisible: true });
    }
  }

  // ---- Kind 8: NYC Citi Bike Blue Docking Stations (<= 140 tris, castShadow = false, hidden at alt > 520m) ----
  if (kindTotals[8] > 0) {
    const citiGeo = createCitiBikeDockGeometry();
    citiBikeTris = citiGeo.getAttribute("position").count / 3;
    const citiMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.42,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[8][z];
      const n = list.length;
      if (n === 0) continue;

      const citiMesh = new THREE.InstancedMesh(citiGeo, citiMat, n);
      citiMesh.name = `Street_CitiBikeDocks_${DISTRICT_ZONES[z]}`;
      citiMesh.castShadow = false;
      citiMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        citiMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx + 83);
        const s = 0.95 + h * 0.09;
        col.setRGB(s, s, s);
        citiMesh.setColorAt(i, col);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 8,
          subKind: "citibike",
          tier: 1,
          isObb: true,
          halfW: 2.52,
          halfL: 0.65,
          mass: 190,
          meshes: [citiMesh],
          instanceId: i,
        });
        registerFootprintProp({ x: p.x, z: p.z, kind: 8, meshes: [citiMesh], instanceId: i });
      }

      finalizeInstancedCluster(citiMesh, 3.5);
      citiMesh.userData.cullDist = STREET_CULL_TIERS.MICRO;
      citiMesh.userData.selfCulled = true;
      group.add(citiMesh);
      allClusterMeshes.push(citiMesh);
      const b = computeListBounds(list, 4.0);
      midDistClusters.push({ meshes: [citiMesh], minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxAlt: 520, cullDistSq: STREET_CULL_TIERS.MICRO * STREET_CULL_TIERS.MICRO, lastVisible: true });
    }
  }

  // ---- Kind 9: NYC Con Ed Striped Street Steam Vents + GPU Rising Steam Plumes (hidden at alt > 520m) ----
  if (kindTotals[9] > 0) {
    const { chimneyGeo, steamGeo } = createSteamVentGeometries();
    const chimneyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.28,
    });
    const steamMat = createSteamPlumeMaterial(steamUniforms);

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[9][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const chimneyMesh = new THREE.InstancedMesh(chimneyGeo, chimneyMat, n);
      const steamMesh = new THREE.InstancedMesh(steamGeo, steamMat, n);
      chimneyMesh.name = `Street_ConEdSteam_Chimneys_${zName}`;
      steamMesh.name = `Street_ConEdSteam_Plumes_${zName}`;
      chimneyMesh.castShadow = false;
      chimneyMesh.receiveShadow = true;
      steamMesh.castShadow = false;
      steamMesh.receiveShadow = false;
      steamMesh.renderOrder = 7;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chimneyMesh.setMatrixAt(i, dummy.matrix);
        steamMesh.setMatrixAt(i, dummy.matrix);
        destructibleProps.push({
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          kind: 9,
          subKind: "steamvent",
          tier: 1,
          radius: 0.36,
          halfW: 0.36,
          halfL: 0.36,
          mass: 95,
          meshes: [chimneyMesh],
          instanceId: i,
        });
        registerFootprintProp({ x: p.x, z: p.z, kind: 9, meshes: [chimneyMesh, steamMesh], instanceId: i });
      }

      finalizeInstancedCluster(chimneyMesh, 2.5);
      // Extra bounding-sphere padding for 18m rising + wind-drifted steam plumes so zero frustum clipping!
      finalizeInstancedCluster(steamMesh, 22.0);
      chimneyMesh.userData.cullDist = STREET_CULL_TIERS.MICRO;
      steamMesh.userData.cullDist = STREET_CULL_TIERS.MICRO;
      chimneyMesh.userData.selfCulled = true;
      steamMesh.userData.selfCulled = true;
      group.add(chimneyMesh, steamMesh);
      allClusterMeshes.push(chimneyMesh, steamMesh);
      const b = computeListBounds(list, 10.0);
      midDistClusters.push({ meshes: [chimneyMesh, steamMesh], minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxAlt: 520, cullDistSq: STREET_CULL_TIERS.MICRO * STREET_CULL_TIERS.MICRO, lastVisible: true });
    }
  }

  // ---- Compact 800m x 800m 2D Spatial Tiles & Material-Batched PBR Meshes for Kinds 6, 10..15 + Curbside Parked Cars ----
  // Consolidates street-level kiosks (LinkNYC / ParkNYC / USPS), 3D entrances, and curbside parked cars into
  // ONLY 3 meshes/tile (entranceTiles) + 1 mesh/tile (detailTiles), zero shadow casting, exact per-vertex (roughness, metalness),
  // and strict point-to-AABB XZ horizontal distance culling (380m for entrance/curb tiles, 240m for detail tiles)!
  const hasAnyEntrances =
    kindTotals[6] > 0 ||
    parkedCars.length > 0 ||
    kindTotals[10] > 0 ||
    kindTotals[11] > 0 ||
    kindTotals[12] > 0 ||
    kindTotals[13] > 0;
  const hasAnyDetails = kindTotals[14] > 0 || kindTotals[15] > 0;

  if (hasAnyEntrances || hasAnyDetails) {
    const TILE_SIZE = 800.0;

    // Shared per-vertex (roughness, metalness) PBR material for all opaque entrance & sidewalk-detail geometry
    const entranceOpaqueMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
    });
    entranceOpaqueMat.customProgramCacheKey = () => "nyc-entrance-rm-pbr-v1";
    entranceOpaqueMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute vec2 aRM;
          varying vec2 vRM;`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vRM = aRM;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec2 vRM;`
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          roughnessFactor *= vRM.x;`
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          metalnessFactor *= vRM.y;`
        );
    };

    let entranceGlassMat = null;
    if (hasAnyEntrances) {
      entranceGlassMat = new THREE.MeshStandardMaterial({
        color: 0x8cc2e6,
        roughness: 0.08,
        metalness: 0.45,
        envMapIntensity: 1.65,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      entranceGlowMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.52,
        roughness: 0.28,
        metalness: 0.04,
      });
      entranceGlowMat.customProgramCacheKey = () => "nyc-entrance-glow-pbr-v2";
      entranceGlowMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
            attribute float aGlowMul;
            varying float vGlowMul;`
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            vGlowMul = aGlowMul;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            `#include <common>
            varying float vGlowMul;`
          )
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
            totalEmissiveRadiance *= diffuseColor.rgb * vGlowMul;`
          );
      };
    }

    // Build and extract prototype arrays once, then dispose temporary prototype BufferGeometries
    let p6Planter = null;
    let p6LinkBody = null, p6LinkScreen = null;
    let p6ParkBody = null, p6ParkScreen = null;
    if (kindTotals[6] > 0) {
      const pmG = createPlanterMailboxGeometry();
      p6Planter = extractProtoArrays(pmG);
      pmG.dispose();

      const lnG = createLinkNycKioskGeometries();
      p6LinkBody = extractProtoArrays(lnG.bodyGeo);
      p6LinkScreen = extractProtoArrays(lnG.screenGeo);
      lnG.bodyGeo.dispose(); lnG.screenGeo.dispose();

      const pkG = createParkNycMeterGeometries();
      p6ParkBody = extractProtoArrays(pkG.bodyGeo);
      p6ParkScreen = extractProtoArrays(pkG.screenGeo);
      pkG.bodyGeo.dispose(); pkG.screenGeo.dispose();
    }

    let pCarSedBody = null, pCarSedGlass = null, pCarSedTrim = null;
    let pCarSuvBody = null, pCarSuvGlass = null, pCarSuvTrim = null;
    if (parkedCars.length > 0) {
      const sedG = createParkedCarGeometries(false);
      pCarSedBody = extractProtoArrays(sedG.bodyGeo);
      pCarSedGlass = extractProtoArrays(sedG.glassGeo);
      pCarSedTrim = extractProtoArrays(sedG.trimGeo);
      parkedCarTris = (pCarSedBody.count + pCarSedGlass.count + pCarSedTrim.count) / 3;
      sedG.bodyGeo.dispose(); sedG.glassGeo.dispose(); sedG.trimGeo.dispose();

      const suvG = createParkedCarGeometries(true);
      pCarSuvBody = extractProtoArrays(suvG.bodyGeo);
      pCarSuvGlass = extractProtoArrays(suvG.glassGeo);
      pCarSuvTrim = extractProtoArrays(suvG.trimGeo);
      suvG.bodyGeo.dispose(); suvG.glassGeo.dispose(); suvG.trimGeo.dispose();
    }

    let p10Struct = null, p10Glass = null, p10Glow = null;
    if (kindTotals[10] > 0) {
      const g = createSkyscraperRevolvingEntranceGeometries();
      p10Struct = extractProtoArrays(g.structureGeo);
      p10Glass = extractProtoArrays(g.glassGeo);
      p10Glow = extractProtoArrays(g.glowGeo);
      entranceTris[10] = (p10Struct.count + p10Glass.count + p10Glow.count) / 3;
      g.structureGeo.dispose(); g.glassGeo.dispose(); g.glowGeo.dispose();
    }

    let p11Stoop = null, p11Transom = null;
    if (kindTotals[11] > 0) {
      const g = createBrownstoneStoopGeometries();
      p11Stoop = extractProtoArrays(g.stoopGeo);
      p11Transom = extractProtoArrays(g.transomGeo);
      entranceTris[11] = (p11Stoop.count + p11Transom.count) / 3;
      g.stoopGeo.dispose(); g.transomGeo.dispose();
    }

    let p12Fabric = null, p12Vest = null, p12Glass = null, p12Glow = null;
    if (kindTotals[12] > 0) {
      const g = createDoormanCanopyGeometries();
      p12Fabric = extractProtoArrays(g.fabricGeo);
      p12Vest = extractProtoArrays(g.vestibuleGeo);
      p12Glass = extractProtoArrays(g.glassGeo);
      p12Glow = extractProtoArrays(g.glowGeo);
      entranceTris[12] = (p12Fabric.count + p12Vest.count + p12Glass.count + p12Glow.count) / 3;
      g.fabricGeo.dispose(); g.vestibuleGeo.dispose(); g.glassGeo.dispose(); g.glowGeo.dispose();
    }

    let p13Frame = null, p13Glass = null, p13Sign = null, p13Glow = null;
    if (kindTotals[13] > 0) {
      const g = createRetailStorefrontDoorGeometries();
      p13Frame = extractProtoArrays(g.frameGeo);
      p13Glass = extractProtoArrays(g.glassGeo);
      p13Sign = extractProtoArrays(g.signGeo);
      p13Glow = extractProtoArrays(g.glowGeo);
      entranceTris[13] = (p13Frame.count + p13Glass.count + p13Sign.count + p13Glow.count) / 3;
      g.frameGeo.dispose(); g.glassGeo.dispose(); g.signGeo.dispose(); g.glowGeo.dispose();
    }

    let p14Cellar = null;
    if (kindTotals[14] > 0) {
      const g = createCellarBulkheadGeometry();
      p14Cellar = extractProtoArrays(g);
      entranceTris[14] = p14Cellar.count / 3;
      g.dispose();
    }

    let p15Furn = null, p15Umb = null;
    if (kindTotals[15] > 0) {
      const g = createSidewalkCafeSetGeometries();
      p15Furn = extractProtoArrays(g.furnitureGeo);
      p15Umb = extractProtoArrays(g.umbrellaGeo);
      entranceTris[15] = (p15Furn.count + p15Umb.count) / 3;
      g.furnitureGeo.dispose(); g.umbrellaGeo.dispose();
    }

    // Per-instance authentic NYC color palettes (converted to linear RGB once!)
    const brownstoneTints = [
      [1.04, 0.98, 0.94],
      [0.95, 0.91, 0.88],
      [1.08, 1.04, 0.96],
      [0.92, 0.92, 0.94],
      [1.02, 0.95, 0.90],
    ];
    const doormanColors = [0x123322, 0x4e141c, 0x14223c, 0x1d2026, 0x123322, 0x4e141c].map((h) => new THREE.Color(h));
    const boutiqueColors = [0xf0e4cc, 0x4e3326, 0x8e1e2a, 0x18543a, 0x1e447a, 0x6c1d2e, 0xb88228, 0x2f3a48].map((h) => new THREE.Color(h));
    const cellarColors = [0x868e98, 0x4e555f, 0x2c4a3c, 0x3d434b, 0x68707a].map((h) => new THREE.Color(h));
    const cafeUmbrellaHexes = [0xede4cf, 0x185639, 0x6e1b29, 0x1a3358, 0xa2462e];
    const cafeUmbrellaColors = cafeUmbrellaHexes.map((h) => new THREE.Color(h));
    const linkScreenHexes = [0x8ee4ff, 0xffe4a4, 0xa8f0d8, 0xd4dcff, 0xffd0c0, 0xe8f6ff];
    const linkScreenColors = linkScreenHexes.map((h) => new THREE.Color(h));
    const parkedCarHexes = [
      0x181c22, // Obsidian black
      0x222730, // Charcoal metallic
      0x9aa4b2, // Brushed silver
      0x4e5866, // Graphite grey
      0x1e324a, // Midnight navy
      0xe6ebf0, // Pearl white
      0x68202a, // Deep burgundy
      0x34423b, // Dark olive slate
      0x282e38, // Gunmetal
      0xf4bc16, // Parked NYC yellow cab (~10%)
    ];
    const parkedCarColors = parkedCarHexes.map((h) => new THREE.Color(h));

    // Bucket kind 10..13 into 800m x 800m Entrance Tiles & kind 14..15 into 800m x 800m Detail Tiles
    const entTileMap = new Map();
    const detTileMap = new Map();

    function getEntTile(x, z) {
      const tx = Math.floor(x / TILE_SIZE);
      const tz = Math.floor(z / TILE_SIZE);
      const key = `${tx}_${tz}`;
      let t = entTileMap.get(key);
      if (!t) {
        t = { key, opaque: [], glow: [], glass: [] };
        entTileMap.set(key, t);
      }
      return t;
    }

    function getDetTile(x, z) {
      const tx = Math.floor(x / TILE_SIZE);
      const tz = Math.floor(z / TILE_SIZE);
      const key = `${tx}_${tz}`;
      let t = detTileMap.get(key);
      if (!t) {
        t = { key, opaque: [] };
        detTileMap.set(key, t);
      }
      return t;
    }

    if (p6Planter) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[6][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getEntTile(p.x, p.z);
          const hType = hash01(p.x, p.z, p.idx + 41);
          const hVar = hash01(p.z, p.x, p.idx + 109);
          if (hType < 0.40) {
            // Classic Granite Planter Box + USPS Navy-Blue Mailbox
            const s = 0.94 + hVar * 0.11;
            const rec = {
              x: p.x, y: p.y, z: p.z, rotY: p.rotY,
              kind: 6, subKind: "mailbox", tier: 1, isObb: true,
              halfW: 0.96, halfL: 0.44, mass: 165,
              mesh: null, vStart: 0, vCount: 0,
              glowMesh: null, gStart: 0, gCount: 0,
            };
            destructibleProps.push(rec);
            const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 6, bakedRanges: [] });
            tile.opaque.push({ proto: p6Planter, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: s, tg: s, tb: s, rough: 0.70, metal: 0.16, _ownerRec: rec, _fpRec: fpRec });
            planterMailboxCount++;
          } else if (hType < 0.70) {
            // Sleek LinkNYC Slim Brushed-Aluminum Wi-Fi Kiosk + Dual Glowing Digital Screens
            const scIdx = Math.floor(hVar * linkScreenColors.length) % linkScreenColors.length;
            const sc = linkScreenColors[scIdx];
            const rec = {
              x: p.x, y: p.y, z: p.z, rotY: p.rotY,
              kind: 6, subKind: "linknyc", tier: 1, isObb: true,
              halfW: 0.48, halfL: 0.22, mass: 240,
              colorHex: linkScreenHexes[scIdx],
              mesh: null, vStart: 0, vCount: 0,
              glowMesh: null, gStart: 0, gCount: 0,
            };
            destructibleProps.push(rec);
            const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 6, bakedRanges: [] });
            tile.opaque.push({ proto: p6LinkBody, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, rough: 0.28, metal: 0.74, _ownerRec: rec, _fpRec: fpRec });
            tile.glow.push({ proto: p6LinkScreen, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: sc.r, tg: sc.g, tb: sc.b, glowMul: 0.78, _ownerRec: rec, _fpRec: fpRec, _isGlow: true });
            linkNycCount++;
          } else {
            // Authentic NYC DOT ParkNYC Solar Muni-Meter Pay Station + Wire Litter Basket
            const rec = {
              x: p.x, y: p.y, z: p.z, rotY: p.rotY,
              kind: 6, subKind: "parknyc", tier: 1, isObb: true,
              halfW: 0.56, halfL: 0.26, mass: 95,
              mesh: null, vStart: 0, vCount: 0,
              glowMesh: null, gStart: 0, gCount: 0,
            };
            destructibleProps.push(rec);
            const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 6, bakedRanges: [] });
            tile.opaque.push({ proto: p6ParkBody, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, rough: 0.42, metal: 0.54, _ownerRec: rec, _fpRec: fpRec });
            tile.glow.push({ proto: p6ParkScreen, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, glowMul: 0.85, _ownerRec: rec, _fpRec: fpRec, _isGlow: true });
            parkNycCount++;
          }
        }
      }
    }

    if (pCarSedBody && parkedCars.length > 0) {
      for (let i = 0; i < parkedCars.length; i++) {
        const pc = parkedCars[i];
        const tile = getEntTile(pc.x, pc.z);
        const paintIdx = Math.floor(pc.seed * parkedCarColors.length) % parkedCarColors.length;
        const paint = parkedCarColors[paintIdx];
        pc.id = i;
        pc.colorHex = parkedCarHexes[paintIdx];
        pc.colorR = paint.r;
        pc.colorG = paint.g;
        pc.colorB = paint.b;
        pc.mesh = null;
        pc.vStart = 0;
        pc.vCount = 0;
        const bodyProto = pc.isSuv ? pCarSuvBody : pCarSedBody;
        const glassProto = pc.isSuv ? pCarSuvGlass : pCarSedGlass;
        const trimProto = pc.isSuv ? pCarSuvTrim : pCarSedTrim;
        tile.opaque.push({ proto: bodyProto, x: pc.x, y: pc.y, z: pc.z, rotY: pc.rotY, pitch: pc.pitch, tr: paint.r, tg: paint.g, tb: paint.b, rough: 0.22, metal: 0.44, _ownerRec: pc });
        tile.opaque.push({ proto: glassProto, x: pc.x, y: pc.y, z: pc.z, rotY: pc.rotY, pitch: pc.pitch, tr: 1, tg: 1, tb: 1, rough: 0.08, metal: 0.66, _ownerRec: pc });
        tile.opaque.push({ proto: trimProto, x: pc.x, y: pc.y, z: pc.z, rotY: pc.rotY, pitch: pc.pitch, tr: 1, tg: 1, tb: 1, rough: 0.85, metal: 0.12, _ownerRec: pc });
      }
    }

    if (p10Struct) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[10][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getEntTile(p.x, p.z);
          const h = hash01(p.x, p.z, p.idx + 131);
          const tint = 0.92 + h * 0.16;
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 10, bakedRanges: [] });
          tile.opaque.push({ proto: p10Struct, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: tint, tg: tint * 0.99, tb: tint * 0.98, rough: 0.30, metal: 0.68, _fpRec: fpRec });
          tile.glass.push({ proto: p10Glass, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, _fpRec: fpRec });
          tile.glow.push({ proto: p10Glow, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, glowMul: 1.0, _fpRec: fpRec });
          const sinY = Math.sin(p.rotY), cosY = Math.cos(p.rotY);
          destructibleProps.push({
            x: p.x + sinY * 0.55, y: p.y, z: p.z + cosY * 0.55, rotY: p.rotY,
            kind: 10, subKind: "revolving_door", tier: 2, isObb: true,
            halfW: 2.32, halfL: 0.92,
          });
        }
      }
    }

    if (p11Stoop) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[11][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getEntTile(p.x, p.z);
          const h1 = hash01(p.x, p.z, p.idx + 173);
          const h2 = hash01(p.z, p.x, p.idx + 229);
          const t = brownstoneTints[Math.floor(h1 * brownstoneTints.length) % brownstoneTints.length];
          const m = 0.94 + h2 * 0.12;
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 11, bakedRanges: [] });
          tile.opaque.push({ proto: p11Stoop, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: t[0] * m, tg: t[1] * m, tb: t[2] * m, rough: 0.78, metal: 0.14, _fpRec: fpRec });
          tile.glow.push({ proto: p11Transom, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, glowMul: 1.0, _fpRec: fpRec });
          const sinY = Math.sin(p.rotY), cosY = Math.cos(p.rotY);
          destructibleProps.push({
            x: p.x + sinY * 0.78, y: p.y, z: p.z + cosY * 0.78, rotY: p.rotY,
            kind: 11, subKind: "stoop", tier: 2, isObb: true,
            halfW: 1.32, halfL: 0.88,
          });
        }
      }
    }

    if (p12Fabric) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[12][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getEntTile(p.x, p.z);
          const h1 = hash01(p.x, p.z, p.idx + 263);
          const h2 = hash01(p.z, p.x, p.idx + 311);
          const c = doormanColors[Math.floor(h1 * doormanColors.length) % doormanColors.length];
          const m = 0.92 + h2 * 0.18;
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 12, bakedRanges: [] });
          tile.opaque.push({ proto: p12Fabric, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: c.r * m, tg: c.g * m, tb: c.b * m, rough: 0.84, metal: 0.04, _fpRec: fpRec });
          tile.opaque.push({ proto: p12Vest, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, rough: 0.36, metal: 0.54, _fpRec: fpRec });
          tile.glass.push({ proto: p12Glass, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, _fpRec: fpRec });
          tile.glow.push({ proto: p12Glow, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, glowMul: 1.0, _fpRec: fpRec });
          // Twin brass canopy stanchion posts at local (±1.28, +2.26)
          const cosY = Math.cos(p.rotY), sinY = Math.sin(p.rotY);
          for (const sx of [-1.28, 1.28]) {
            destructibleProps.push({
              x: p.x + sx * cosY + 2.26 * sinY,
              y: p.y,
              z: p.z - sx * sinY + 2.26 * cosY,
              rotY: p.rotY,
              kind: 12, subKind: "stanchion", tier: 2,
              radius: 0.24, halfW: 0.24, halfL: 0.24,
            });
          }
        }
      }
    }

    if (p13Frame) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[13][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getEntTile(p.x, p.z);
          const h1 = hash01(p.x, p.z, p.idx + 353);
          const h2 = hash01(p.z, p.x, p.idx + 401);
          const c = boutiqueColors[Math.floor(h1 * boutiqueColors.length) % boutiqueColors.length];
          const m = 0.92 + h2 * 0.14;
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 13, bakedRanges: [] });
          tile.opaque.push({ proto: p13Frame, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, rough: 0.34, metal: 0.56, _fpRec: fpRec });
          tile.glass.push({ proto: p13Glass, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, _fpRec: fpRec });
          tile.glow.push({ proto: p13Glow, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, glowMul: 1.0, _fpRec: fpRec });
          tile.glow.push({ proto: p13Sign, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: c.r * m, tg: c.g * m, tb: c.b * m, glowMul: 0.62, _fpRec: fpRec });
        }
      }
    }

    if (p14Cellar) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[14][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getDetTile(p.x, p.z);
          const h1 = hash01(p.x, p.z, p.idx + 449);
          const h2 = hash01(p.z, p.x, p.idx + 499);
          const c = cellarColors[Math.floor(h1 * cellarColors.length) % cellarColors.length];
          const m = 0.92 + h2 * 0.16;
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 14, bakedRanges: [] });
          tile.opaque.push({ proto: p14Cellar, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: c.r * m, tg: c.g * m, tb: c.b * m, rough: 0.44, metal: 0.62, _fpRec: fpRec });
          const sinY = Math.sin(p.rotY), cosY = Math.cos(p.rotY);
          destructibleProps.push({
            x: p.x + sinY * 0.58, y: p.y, z: p.z + cosY * 0.58, rotY: p.rotY,
            kind: 14, subKind: "cellar", tier: 4, isObb: true,
            halfW: 0.80, halfL: 0.72,
          });
        }
      }
    }

    if (p15Furn) {
      for (let z = 0; z < DISTRICT_ZONES.length; z++) {
        const list = buckets[15][z];
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const tile = getDetTile(p.x, p.z);
          const h1 = hash01(p.x, p.z, p.idx + 547);
          const h2 = hash01(p.z, p.x, p.idx + 607);
          const umbIdx = Math.floor(h1 * cafeUmbrellaColors.length) % cafeUmbrellaColors.length;
          const c = cafeUmbrellaColors[umbIdx];
          const m = 0.92 + h2 * 0.14;
          const rec = {
            x: p.x, y: p.y, z: p.z, rotY: p.rotY,
            kind: 15, subKind: "cafe", tier: 1, isObb: true,
            halfW: 1.05, halfL: 1.05, mass: 68,
            colorHex: cafeUmbrellaHexes[umbIdx],
            mesh: null, vStart: 0, vCount: 0,
            glowMesh: null, gStart: 0, gCount: 0,
          };
          destructibleProps.push(rec);
          const fpRec = registerFootprintProp({ x: p.x, z: p.z, kind: 15, bakedRanges: [] });
          tile.opaque.push({ proto: p15Furn, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: 1, tg: 1, tb: 1, rough: 0.46, metal: 0.48, _ownerRec: rec, _fpRec: fpRec });
          tile.opaque.push({ proto: p15Umb, x: p.x, y: p.y, z: p.z, rotY: p.rotY, tr: c.r * m, tg: c.g * m, tb: c.b * m, rough: 0.80, metal: 0.04, _ownerRec: rec, _fpRec: fpRec });
        }
      }
    }

    // Helper: Bind contiguous baked vertex ranges onto owning destructible prop / parked car & footprint hide records
    function bindBakedRanges(entries, mesh, isGlow) {
      for (let i = 0; i < entries.length; i++) {
        const ent = entries[i];
        const fpRec = ent._fpRec;
        if (fpRec && ent._vCount > 0) {
          const ranges = fpRec.bakedRanges;
          const last = ranges.length > 0 ? ranges[ranges.length - 1] : null;
          if (last && last[0] === mesh && last[1] + last[2] === ent._vStart) {
            last[2] += ent._vCount;
          } else {
            ranges.push([mesh, ent._vStart, ent._vCount]);
          }
        }
        const rec = ent._ownerRec;
        if (!rec) continue;
        if (isGlow) {
          if (!rec.glowMesh) {
            rec.glowMesh = mesh;
            rec.gStart = ent._vStart;
            rec.gCount = ent._vCount;
          } else if (rec.glowMesh === mesh && rec.gStart + rec.gCount === ent._vStart) {
            rec.gCount += ent._vCount;
          }
        } else {
          if (!rec.mesh) {
            rec.mesh = mesh;
            rec.vStart = ent._vStart;
            rec.vCount = ent._vCount;
          } else if (rec.mesh === mesh && rec.vStart + rec.vCount === ent._vStart) {
            rec.vCount += ent._vCount;
          }
        }
      }
    }

    // Bake each 800m x 800m Entrance Tile (max 3 meshes/tile: Opaque + Glow + Glass, castShadow = false!)
    for (const tile of entTileMap.values()) {
      const tileMeshes = [];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let tileTris = 0;

      const bakedOp = bakeStaticTileGeometry(tile.opaque, true, true, false);
      if (bakedOp) {
        const m = new THREE.Mesh(bakedOp.geo, entranceOpaqueMat);
        m.name = `Street_Entrances_Opaque_${tile.key}`;
        m.castShadow = false;
        m.receiveShadow = true;
        m.frustumCulled = true;
        m.userData.bboxXZ = { minX: bakedOp.minX, maxX: bakedOp.maxX, minZ: bakedOp.minZ, maxZ: bakedOp.maxZ };
        m.userData.cullDist = 380;
        m.userData.selfCulled = true;
        bindBakedRanges(tile.opaque, m, false);
        group.add(m);
        tileMeshes.push(m);
        allClusterMeshes.push(m);
        tileTris += bakedOp.tris;
        if (bakedOp.minX < minX) minX = bakedOp.minX;
        if (bakedOp.maxX > maxX) maxX = bakedOp.maxX;
        if (bakedOp.minZ < minZ) minZ = bakedOp.minZ;
        if (bakedOp.maxZ > maxZ) maxZ = bakedOp.maxZ;
      }

      const bakedGlow = bakeStaticTileGeometry(tile.glow, true, false, true);
      if (bakedGlow) {
        const m = new THREE.Mesh(bakedGlow.geo, entranceGlowMat);
        m.name = `Street_Entrances_Glow_${tile.key}`;
        m.castShadow = false;
        m.receiveShadow = false;
        m.frustumCulled = true;
        m.userData.bboxXZ = { minX: bakedGlow.minX, maxX: bakedGlow.maxX, minZ: bakedGlow.minZ, maxZ: bakedGlow.maxZ };
        m.userData.cullDist = 380;
        m.userData.selfCulled = true;
        bindBakedRanges(tile.glow, m, true);
        group.add(m);
        tileMeshes.push(m);
        allClusterMeshes.push(m);
        tileTris += bakedGlow.tris;
        if (bakedGlow.minX < minX) minX = bakedGlow.minX;
        if (bakedGlow.maxX > maxX) maxX = bakedGlow.maxX;
        if (bakedGlow.minZ < minZ) minZ = bakedGlow.minZ;
        if (bakedGlow.maxZ > maxZ) maxZ = bakedGlow.maxZ;
      }

      const bakedGlass = bakeStaticTileGeometry(tile.glass, false, false, false);
      if (bakedGlass) {
        const m = new THREE.Mesh(bakedGlass.geo, entranceGlassMat);
        m.name = `Street_Entrances_Glass_${tile.key}`;
        m.castShadow = false;
        m.receiveShadow = false;
        m.frustumCulled = true;
        m.userData.bboxXZ = { minX: bakedGlass.minX, maxX: bakedGlass.maxX, minZ: bakedGlass.minZ, maxZ: bakedGlass.maxZ };
        m.userData.cullDist = 380;
        m.userData.selfCulled = true;
        bindBakedRanges(tile.glass, m, false);
        group.add(m);
        tileMeshes.push(m);
        allClusterMeshes.push(m);
        tileTris += bakedGlass.tris;
        if (bakedGlass.minX < minX) minX = bakedGlass.minX;
        if (bakedGlass.maxX > maxX) maxX = bakedGlass.maxX;
        if (bakedGlass.minZ < minZ) minZ = bakedGlass.minZ;
        if (bakedGlass.maxZ > maxZ) maxZ = bakedGlass.maxZ;
      }

      if (tileMeshes.length > 0) {
        entranceTiles.push({ key: tile.key, meshes: tileMeshes, minX, maxX, minZ, maxZ, tris: tileTris, lastVisible: true });
      }
    }

    // Bake each 800m x 800m Sidewalk-Detail Tile (1 mesh/tile: kind 14 + kind 15, castShadow = false!)
    for (const tile of detTileMap.values()) {
      const baked = bakeStaticTileGeometry(tile.opaque, true, true, false);
      if (!baked) continue;
      const m = new THREE.Mesh(baked.geo, entranceOpaqueMat);
      m.name = `Street_SidewalkDetails_${tile.key}`;
      m.castShadow = false;
      m.receiveShadow = true;
      m.frustumCulled = true;
      m.userData.bboxXZ = { minX: baked.minX, maxX: baked.maxX, minZ: baked.minZ, maxZ: baked.maxZ };
      m.userData.cullDist = 240;
      m.userData.selfCulled = true;
      bindBakedRanges(tile.opaque, m, false);
      group.add(m);
      allClusterMeshes.push(m);
      detailTiles.push({ key: tile.key, meshes: [m], minX: baked.minX, maxX: baked.maxX, minZ: baked.minZ, maxZ: baked.maxZ, tris: baked.tris, lastVisible: true });
    }
  }

  // Zero-DC static prop hiding & baked range collapse (gl.bufferSubData via addUpdateRange -> < 0.005 ms!)
  const instancedBackups = new Map();
  const bakedBackups = new Map();
  const parkedHidden = new Uint8Array(parkedCars.length);
  const hijackedParkedIds = new Set();

  function hideInstancedProp(mesh, instanceId) {
    if (!mesh || !mesh.instanceMatrix) return false;
    const idx = instanceId | 0;
    if (idx < 0 || idx >= mesh.count) return false;
    const arr = mesh.instanceMatrix.array;
    const o = idx * 16;

    let meshMap = instancedBackups.get(mesh);
    if (!meshMap) {
      meshMap = new Map();
      instancedBackups.set(mesh, meshMap);
    }
    if (!meshMap.has(idx)) {
      meshMap.set(idx, arr.slice(o, o + 16));
    }

    // Zero 3x3 scale & park cleanly below sea level
    arr[o] = 0; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
    arr[o + 4] = 0; arr[o + 5] = 0; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = 0; arr[o + 11] = 0;
    arr[o + 12] = 0; arr[o + 13] = -500; arr[o + 14] = 0; arr[o + 15] = 1;

    if (typeof mesh.instanceMatrix.addUpdateRange === "function") {
      if (mesh.instanceMatrix.updateRanges && mesh.instanceMatrix.updateRanges.length >= 32) {
        mesh.instanceMatrix.clearUpdateRanges();
      } else {
        mesh.instanceMatrix.addUpdateRange(o, 16);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  function collapseBakedRange(mesh, vStart, vCount) {
    if (!mesh || !mesh.geometry) return false;
    const posAttr = mesh.geometry.getAttribute("position");
    if (!posAttr) return false;
    const start = vStart | 0;
    const cnt = vCount | 0;
    if (start < 0 || cnt <= 0 || start + cnt > posAttr.count) return false;

    const arr = posAttr.array;
    const fStart = start * 3;
    const fCount = cnt * 3;

    let meshMap = bakedBackups.get(mesh);
    if (!meshMap) {
      meshMap = new Map();
      bakedBackups.set(mesh, meshMap);
    }
    if (!meshMap.has(start)) {
      meshMap.set(start, arr.slice(fStart, fStart + fCount));
    }

    for (let i = fStart, end = fStart + fCount; i < end; i += 3) {
      arr[i] = 0;
      arr[i + 1] = -500;
      arr[i + 2] = 0;
    }

    if (typeof posAttr.addUpdateRange === "function") {
      if (posAttr.updateRanges && posAttr.updateRanges.length >= 32) {
        posAttr.clearUpdateRanges();
      } else {
        posAttr.addUpdateRange(fStart, fCount);
      }
    }
    posAttr.needsUpdate = true;
    return true;
  }

  function markParkedCarHidden(parkedIdx, isHidden = true) {
    const idx = parkedIdx | 0;
    if (idx >= 0 && idx < parkedHidden.length) {
      parkedHidden[idx] = isHidden ? 1 : 0;
    }
  }

  function restoreInstancedProp(mesh, instanceId) {
    if (!mesh || !mesh.instanceMatrix) return false;
    const meshMap = instancedBackups.get(mesh);
    if (!meshMap) return false;
    const idx = instanceId | 0;
    const orig = meshMap.get(idx);
    if (!orig) return false;
    const o = idx * 16;
    mesh.instanceMatrix.array.set(orig, o);
    meshMap.delete(idx);
    if (meshMap.size === 0) instancedBackups.delete(mesh);
    if (typeof mesh.instanceMatrix.addUpdateRange === "function") {
      if (mesh.instanceMatrix.updateRanges && mesh.instanceMatrix.updateRanges.length >= 32) {
        mesh.instanceMatrix.clearUpdateRanges();
      } else {
        mesh.instanceMatrix.addUpdateRange(o, 16);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  function restoreBakedRange(mesh, vStart, vCount) {
    if (!mesh || !mesh.geometry) return false;
    const meshMap = bakedBackups.get(mesh);
    if (!meshMap) return false;
    const start = vStart | 0;
    const orig = meshMap.get(start);
    if (!orig) return false;
    const posAttr = mesh.geometry.getAttribute("position");
    if (!posAttr) return false;
    const fStart = start * 3;
    posAttr.array.set(orig, fStart);
    meshMap.delete(start);
    if (meshMap.size === 0) bakedBackups.delete(mesh);
    if (typeof posAttr.addUpdateRange === "function") {
      if (posAttr.updateRanges && posAttr.updateRanges.length >= 32) {
        posAttr.clearUpdateRanges();
      } else {
        posAttr.addUpdateRange(fStart, orig.length);
      }
    }
    posAttr.needsUpdate = true;
    return true;
  }

  // O(1) Spatial-Hashed Building-Collapse Footprint Prop Hiding & Instant Restore (0 per-frame GC!)
  const hiddenByFootprintKey = new Map();
  const footprintHideRefCount = new Map();

  function hidePropsInFootprint(key, cx, cz, halfW, halfD, cosRot, sinRot, pad = 2.8) {
    if (
      key == null ||
      !Number.isFinite(cx) || !Number.isFinite(cz) ||
      !Number.isFinite(halfW) || !Number.isFinite(halfD) ||
      !Number.isFinite(cosRot) || !Number.isFinite(sinRot)
    ) {
      return 0;
    }
    const existing = hiddenByFootprintKey.get(key);
    if (existing) return existing.length;

    const effPad = Number.isFinite(pad) ? Math.max(0, pad) : 2.8;
    const effW = Math.max(0.5, halfW) + effPad;
    const effD = Math.max(0.5, halfD) + effPad;
    const rMax = Math.hypot(effW, effD) + 1.5;
    const gx0 = Math.floor((cx - rMax) / FP_CELL);
    const gx1 = Math.floor((cx + rMax) / FP_CELL);
    const gz0 = Math.floor((cz - rMax) / FP_CELL);
    const gz1 = Math.floor((cz + rMax) / FP_CELL);

    const matched = [];
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const cell = footprintPropGrid.get(`${gx},${gz}`);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const ent = cell[i];
          const dx = ent.x - cx;
          const dz = ent.z - cz;
          const lx = dx * cosRot + dz * sinRot;
          const lz = -dx * sinRot + dz * cosRot;
          if (Math.abs(lx) <= effW && Math.abs(lz) <= effD) {
            matched.push(ent);
            const prevRc = footprintHideRefCount.get(ent) || 0;
            footprintHideRefCount.set(ent, prevRc + 1);
            if (prevRc === 0) {
              if (ent.meshes) {
                for (let m = 0; m < ent.meshes.length; m++) {
                  hideInstancedProp(ent.meshes[m], ent.instanceId);
                }
              }
              if (ent.bakedRanges) {
                for (let r = 0; r < ent.bakedRanges.length; r++) {
                  const br = ent.bakedRanges[r];
                  collapseBakedRange(br[0], br[1], br[2]);
                }
              }
            }
          }
        }
      }
    }
    hiddenByFootprintKey.set(key, matched);
    return matched.length;
  }

  function restorePropsInFootprint(key) {
    const matched = hiddenByFootprintKey.get(key);
    if (!matched) return 0;
    hiddenByFootprintKey.delete(key);
    let restored = 0;
    for (let i = 0; i < matched.length; i++) {
      const ent = matched[i];
      const nextRc = (footprintHideRefCount.get(ent) || 1) - 1;
      if (nextRc > 0) {
        footprintHideRefCount.set(ent, nextRc);
        continue;
      }
      footprintHideRefCount.delete(ent);
      if (ent.meshes) {
        for (let m = 0; m < ent.meshes.length; m++) {
          restoreInstancedProp(ent.meshes[m], ent.instanceId);
        }
      }
      if (ent.bakedRanges) {
        for (let r = 0; r < ent.bakedRanges.length; r++) {
          const br = ent.bakedRanges[r];
          restoreBakedRange(br[0], br[1], br[2]);
        }
      }
      restored++;
    }
    return restored;
  }

  function restoreAllHidden() {
    hiddenByFootprintKey.clear();
    footprintHideRefCount.clear();
    for (const [mesh, meshMap] of instancedBackups.entries()) {
      const arr = mesh.instanceMatrix.array;
      for (const [idx, orig] of meshMap.entries()) {
        arr.set(orig, idx * 16);
      }
      if (typeof mesh.instanceMatrix.clearUpdateRanges === "function") {
        mesh.instanceMatrix.clearUpdateRanges();
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    instancedBackups.clear();

    for (const [mesh, meshMap] of bakedBackups.entries()) {
      const posAttr = mesh.geometry.getAttribute("position");
      if (!posAttr) continue;
      const arr = posAttr.array;
      for (const [vStart, orig] of meshMap.entries()) {
        arr.set(orig, vStart * 3);
      }
      if (typeof posAttr.clearUpdateRanges === "function") {
        posAttr.clearUpdateRanges();
      }
      posAttr.needsUpdate = true;
    }
    bakedBackups.clear();
    parkedHidden.fill(0);
    hijackedParkedIds.clear();
  }

  function restoreAllHiddenProps() {
    restoreAllHidden();
  }

  // ---------- Curbside Parked-Car Carjacking (findNearestParkedCar / hijackParkedCar / restoreHijackedParkedCars) ----------
  const PARKED_SEDAN_SPECS = [
    { vehicleSpecId: "porsche", label: "保时捷 911 GT3 RS" },
    { vehicleSpecId: "muscle", label: "美式宽体 V8 肌肉车" },
    { vehicleSpecId: "supercar", label: "意大利 V12 超跑" },
  ];

  function mapParkedCarToShowroomSpec(pc) {
    if (!pc) return { vehicleSpecId: "taxi", label: "NYC 黄色出租车" };
    if (pc.colorHex === 0xf4bc16) {
      return { vehicleSpecId: "taxi", label: "NYC 黄色出租车" };
    }
    if (pc.isSuv) {
      return { vehicleSpecId: "gwagon", label: "奔驰 AMG G63 大G" };
    }
    return PARKED_SEDAN_SPECS[Math.abs(pc.id | 0) % PARKED_SEDAN_SPECS.length];
  }

  /**
   * Finds the closest visible curbside parked car within `maxDist` meters.
   * Returns `{ source: "parked", id, x, y, z, yaw, vehicleSpecId, label, dist }` or `null`.
   */
  function findNearestParkedCar(x, z, maxDist = 7.0) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || parkedCars.length === 0) return null;
    const lim = Number.isFinite(maxDist) && maxDist > 0 ? maxDist : 7.0;
    const limSq = lim * lim;

    let bestDistSq = limSq;
    let bestPc = null;

    for (let i = 0; i < parkedCars.length; i++) {
      if (parkedHidden[i]) continue;
      const pc = parkedCars[i];
      const dx = pc.x - x;
      if (dx > lim || dx < -lim) continue;
      const dz = pc.z - z;
      if (dz > lim || dz < -lim) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestPc = pc;
      }
    }

    if (!bestPc) return null;
    const spec = mapParkedCarToShowroomSpec(bestPc);
    return {
      source: "parked",
      id: bestPc.id,
      x: bestPc.x,
      y: bestPc.y,
      z: bestPc.z,
      yaw: bestPc.rotY,
      vehicleSpecId: spec.vehicleSpecId,
      label: spec.label,
      dist: Math.sqrt(bestDistSq),
    };
  }

  /**
   * Cleanly hides curbside parked car `id` (collapsing its baked mesh range / disabling its collider)
   * and returns `{ ok: true, id, x, y, z, yaw, vehicleSpecId, label }` for `playerVehicle`!
   */
  function hijackParkedCar(id) {
    const idx = Number(id);
    if (!Number.isInteger(idx) || idx < 0 || idx >= parkedCars.length) {
      return { ok: false };
    }
    if (parkedHidden[idx]) {
      return { ok: false };
    }
    const pc = parkedCars[idx];
    if (!pc) return { ok: false };

    if (pc.mesh && pc.vCount > 0) {
      collapseBakedRange(pc.mesh, pc.vStart, pc.vCount);
    } else if (pc.meshes && Number.isInteger(pc.instanceId)) {
      for (let m = 0; m < pc.meshes.length; m++) {
        hideInstancedProp(pc.meshes[m], pc.instanceId);
      }
    }
    markParkedCarHidden(idx, true);
    hijackedParkedIds.add(idx);

    const spec = mapParkedCarToShowroomSpec(pc);
    return {
      ok: true,
      id: pc.id,
      x: pc.x,
      y: pc.y,
      z: pc.z,
      yaw: pc.rotY,
      vehicleSpecId: spec.vehicleSpecId,
      label: spec.label,
    };
  }

  /**
   * Restores all curbside parked cars previously hidden via `hijackParkedCar(id)`.
   */
  function restoreHijackedParkedCars() {
    let restored = 0;
    for (const idx of hijackedParkedIds) {
      const pc = parkedCars[idx];
      if (!pc) continue;
      if (pc.mesh && pc.vCount > 0) {
        restoreBakedRange(pc.mesh, pc.vStart, pc.vCount);
      } else if (pc.meshes && Number.isInteger(pc.instanceId)) {
        for (let m = 0; m < pc.meshes.length; m++) {
          restoreInstancedProp(pc.meshes[m], pc.instanceId);
        }
      }
      markParkedCarHidden(idx, false);
      restored++;
    }
    hijackedParkedIds.clear();
    return restored;
  }

  // Flat Int32Array Linked-List Spatial Hash over curbside parked cars -> STRICT 0 per-frame GC!
  const collideParkedCars = createParkedCarCollider(parkedCars, parkedHidden);

  let lastAveState = "";
  let lastCrossState = "";
  let lastSignalNf = -1;
  let lastHideMedium = null;

  const DETAIL_MAX_ALT = 240;
  const DETAIL_MAX_DIST_SQ = 240 * 240;
  const ENTRANCE_MAX_ALT = 380;
  const ENTRANCE_MAX_DIST_SQ = 380 * 380;
  const MID_XZ_CULL_ALT = 450;
  const MID_MAX_DIST_SQ = 550 * 550;

  const lensLitCol = new THREE.Color();
  const lensDimCol = new THREE.Color(0.13, 0.13, 0.13);

  // Supports BOTH new signature update(elapsed, nightFactor, cameraY, camX, camZ)
  // and legacy update(elapsed, nightFactor, cameraPos) with zero per-frame allocations!
  function update(time, nightFactor, camArg = 0, camXArg = NaN, camZArg = NaN) {
    const nf = THREE.MathUtils.clamp(nightFactor || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;

    let alt = 0;
    let camX = NaN;
    let camZ = NaN;
    if (typeof camArg === "number") {
      if (Number.isFinite(camArg)) alt = camArg;
      if (Number.isFinite(camXArg)) camX = camXArg;
      if (Number.isFinite(camZArg)) camZ = camZArg;
    } else if (camArg && typeof camArg === "object") {
      if (Number.isFinite(camArg.y)) alt = camArg.y;
      if (Number.isFinite(camArg.x)) camX = camArg.x;
      if (Number.isFinite(camArg.z)) camZ = camArg.z;
    }
    const hasXZ = Number.isFinite(camX) && Number.isFinite(camZ);

    const hideDetailAlt = alt > DETAIL_MAX_ALT;
    const hideEntranceAlt = alt > ENTRANCE_MAX_ALT;
    const hideMicroAlt = alt > 520;
    const hideMedium = alt > 950;
    const useMidXZCull = hasXZ && alt < MID_XZ_CULL_ALT;

    // 0a) Tight 2D point-to-AABB culling for kind 14..15 (<= 240m alt AND <= 240m XZ dist)
    for (let i = 0; i < detailTiles.length; i++) {
      const tile = detailTiles[i];
      let show = !hideDetailAlt;
      if (show && hasXZ) {
        const dx = camX < tile.minX ? tile.minX - camX : camX > tile.maxX ? camX - tile.maxX : 0;
        const dz = camZ < tile.minZ ? tile.minZ - camZ : camZ > tile.maxZ ? camZ - tile.maxZ : 0;
        show = dx * dx + dz * dz <= DETAIL_MAX_DIST_SQ;
      }
      tile.lastVisible = show;
      const ms = tile.meshes;
      for (let m = 0; m < ms.length; m++) {
        if (ms[m].visible !== show) ms[m].visible = show;
      }
    }

    // 0b) Tight 2D point-to-AABB culling for kind 6, 10..13 & parked cars (<= 380m alt AND <= 380m XZ dist)
    for (let i = 0; i < entranceTiles.length; i++) {
      const tile = entranceTiles[i];
      let show = !hideEntranceAlt;
      if (show && hasXZ) {
        const dx = camX < tile.minX ? tile.minX - camX : camX > tile.maxX ? camX - tile.maxX : 0;
        const dz = camZ < tile.minZ ? tile.minZ - camZ : camZ > tile.maxZ ? camZ - tile.maxZ : 0;
        show = dx * dx + dz * dz <= ENTRANCE_MAX_DIST_SQ;
      }
      tile.lastVisible = show;
      const ms = tile.meshes;
      for (let m = 0; m < ms.length; m++) {
        if (ms[m].visible !== show) ms[m].visible = show;
      }
    }

    // 0c) Combined altitude + tiered XZ culling (340m micro-props, 480m bus shelters & awnings) when alt < 450m
    for (let i = 0; i < midDistClusters.length; i++) {
      const cl = midDistClusters[i];
      let show = alt <= cl.maxAlt;
      if (show && useMidXZCull) {
        const dx = camX < cl.minX ? cl.minX - camX : camX > cl.maxX ? camX - cl.maxX : 0;
        const dz = camZ < cl.minZ ? cl.minZ - camZ : camZ > cl.maxZ ? camZ - cl.maxZ : 0;
        show = dx * dx + dz * dz <= (cl.cullDistSq || MID_MAX_DIST_SQ);
      }
      cl.lastVisible = show;
      const ms = cl.meshes;
      for (let m = 0; m < ms.length; m++) {
        if (ms[m].visible !== show) ms[m].visible = show;
      }
    }

    // 0d) Altitude hide for streetlamps & traffic signals (alt > 950m);
    //     Street-level tiered XZ zone culling (340m / 480m / 780m) runs via `applyTieredCulling(camX, camZ, camAGL)`!
    if (hideMedium !== lastHideMedium) {
      lastHideMedium = hideMedium;
      const showMedium = !hideMedium;
      for (let i = 0; i < mediumAltHideMeshes.length; i++) {
        mediumAltHideMeshes[i].visible = showMedium;
      }
    }
    if (hasXZ && (alt <= 220.0 || lastTieredCulled)) {
      applyTieredCulling(camX, camZ, alt);
    }

    // 1) Streetlamp warm glow + night additive light cones (nf > 0.15 AND alt <= 520m, XZ <= 480m below 450m)
    if (lampGlowMat && !hideMedium) {
      lampGlowMat.emissiveIntensity = 0.14 + Math.pow(nf, 0.85) * 4.2;
    }
    const allowHalos = nf > 0.15 && !hideMicroAlt;
    if (lampHaloMat && lampHaloClusters.length > 0) {
      for (let i = 0; i < lampHaloClusters.length; i++) {
        const hc = lampHaloClusters[i];
        let show = allowHalos;
        if (show && useMidXZCull) {
          const dx = camX < hc.minX ? hc.minX - camX : camX > hc.maxX ? camX - hc.maxX : 0;
          const dz = camZ < hc.minZ ? hc.minZ - camZ : camZ > hc.maxZ ? camZ - hc.maxZ : 0;
          show = dx * dx + dz * dz <= (hc.cullDistSq || MID_MAX_DIST_SQ);
        }
        hc.lastVisible = show;
        if (hc.mesh.visible !== show) hc.mesh.visible = show;
      }
      if (allowHalos) {
        const nightRamp = (nf - 0.15) / 0.85;
        lampHaloMat.opacity = Math.pow(nightRamp, 1.3) * 0.072;
      } else {
        lampHaloMat.opacity = 0.0;
      }
    }

    // 2) Iconic luminous NYC Subway entrance globes (always visible!)
    if (subwayGlobeMat) {
      const subtleBreath = 0.96 + 0.04 * Math.sin(t * 1.4);
      subwayGlobeMat.emissiveIntensity = (0.30 + Math.pow(nf, 0.8) * 3.4) * subtleBreath;
    }

    // 3) Backlit NYC Bus Stop Shelter advertisement panels
    if (busAdMat && !hideMedium) {
      busAdMat.emissiveIntensity = 0.06 + Math.pow(nf, 0.9) * 1.15;
    }

    // 3b) Warm 3D Entrance Lobby Interiors, Marquee Soffits, Brownstone Fanlights & Retail Signboxes
    if (!hideEntranceAlt && entranceGlowMat) {
      entranceGlowMat.emissiveIntensity = 0.52 + Math.pow(nf, 0.85) * 2.15;
    }

    // 4) GPU-Animated Con Ed Rising Street Steam Plumes (0 CPU loop cost!)
    if (!hideMicroAlt) {
      steamUniforms.uTime.value = t;
      steamUniforms.uNightFactor.value = nf;
    }

    // 5) Synchronized 18s NYC Traffic Signal & Pedestrian WALK/DON'T WALK cycle across all 5 district clusters
    // Lens meshes carry rich baked vertex colors (Red/Amber/Green traffic + Lunar-White WALK / Portland-Orange HAND!)
    if (signalClusters.length > 0 && !hideMedium) {
      const { aveState, crossState } = getTrafficSignalState(t);
      if (aveState !== lastAveState || crossState !== lastCrossState || Math.abs(nf - lastSignalNf) > 0.02) {
        lastAveState = aveState;
        lastCrossState = crossState;
        lastSignalNf = nf;

        const boost = 0.92 + nf * 1.05;
        lensLitCol.setRGB(boost, boost, boost);

        const aveR = aveState === "red" ? lensLitCol : lensDimCol;
        const aveA = aveState === "amber" ? lensLitCol : lensDimCol;
        const aveG = aveState === "green" ? lensLitCol : lensDimCol;
        const crossR = crossState === "red" ? lensLitCol : lensDimCol;
        const crossA = crossState === "amber" ? lensLitCol : lensDimCol;
        const crossG = crossState === "green" ? lensLitCol : lensDimCol;

        for (let c = 0; c < signalClusters.length; c++) {
          const sc = signalClusters[c];
          const axes = sc.signalAxes;
          const n = axes.length;
          for (let i = 0; i < n; i++) {
            if (axes[i] === 0) {
              sc.redLensMesh.setColorAt(i, aveR);
              sc.amberLensMesh.setColorAt(i, aveA);
              sc.greenLensMesh.setColorAt(i, aveG);
            } else {
              sc.redLensMesh.setColorAt(i, crossR);
              sc.amberLensMesh.setColorAt(i, crossA);
              sc.greenLensMesh.setColorAt(i, crossG);
            }
          }
          if (sc.redLensMesh.instanceColor) sc.redLensMesh.instanceColor.needsUpdate = true;
          if (sc.amberLensMesh.instanceColor) sc.amberLensMesh.instanceColor.needsUpdate = true;
          if (sc.greenLensMesh.instanceColor) sc.greenLensMesh.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  // Pre-build flat O(zones) tiered-culling table for all non-selfCulled meshes (ZERO per-frame allocations!)
  // Every non-selfCulled zone mesh carries exact `userData.bboxXZ` + tiered `userData.cullDist` (340m / 480m / 780m).
  const mediumAltHideSet = new Set(mediumAltHideMeshes);
  const tieredZoneEntries = [];
  let lastTieredCulled = false;
  for (let i = 0; i < allClusterMeshes.length; i++) {
    const m = allClusterMeshes[i];
    if (!Number.isFinite(m.userData.cullDist)) {
      m.userData.cullDist = resolvePropCullDist(m.name);
    }
    if (m.userData.selfCulled) continue;
    const b = m.userData.bboxXZ;
    if (!b) continue;
    const cd = m.userData.cullDist;
    tieredZoneEntries.push({
      mesh: m,
      minX: b.minX,
      maxX: b.maxX,
      minZ: b.minZ,
      maxZ: b.maxZ,
      cullDist: cd,
      cullDistSq: cd * cd,
      maxAlt: mediumAltHideSet.has(m) ? 950 : Infinity,
    });
  }

  /**
   * Fast O(zones) zero-allocation tiered street-level horizontal distance culling helper for `main.js`.
   * - Below 45m AGL (street/driving): culls every non-selfCulled zone mesh by its tiered `userData.cullDist`
   *   (340m micro-props, 480m subway kiosks/shelters, 780m tall streetlamps/traffic signals/avenue trees).
   * - Between 45m and 220m AGL: smoothly ramps each tier's cull radius up to 1,150m.
   * - Above 220m AGL: respects each mesh's `maxAlt` ceiling.
   *
   * @param {number} camX
   * @param {number} camZ
   * @param {number} camAGL
   * @returns {number} Count of currently visible non-selfCulled zone meshes
   */
  function applyTieredCulling(camX, camZ, camAGL = 0) {
    if (!Number.isFinite(camX) || !Number.isFinite(camZ)) return tieredZoneEntries.length;
    const agl = Number.isFinite(camAGL) ? camAGL : 0;
    const isStreet = agl <= 45.0;
    const isMidAlt = !isStreet && agl <= 220.0;
    const midBlend = isMidAlt ? Math.min(1.0, (agl - 45.0) / 75.0) : 0.0;
    lastTieredCulled = isStreet || isMidAlt;

    let visibleCount = 0;
    for (let i = 0, len = tieredZoneEntries.length; i < len; i++) {
      const e = tieredZoneEntries[i];
      let show = agl <= e.maxAlt;
      if (show && (isStreet || isMidAlt)) {
        const dx = camX < e.minX ? e.minX - camX : camX > e.maxX ? camX - e.maxX : 0.0;
        const dz = camZ < e.minZ ? e.minZ - camZ : camZ > e.maxZ ? camZ - e.maxZ : 0.0;
        const dSq = dx * dx + dz * dz;
        if (isStreet) {
          show = dSq <= e.cullDistSq;
        } else {
          const midDist = e.cullDist + (Math.max(e.cullDist, 1150.0) - e.cullDist) * midBlend;
          show = dSq <= midDist * midDist;
        }
      }
      if (e.mesh.visible !== show) e.mesh.visible = show;
      if (show) visibleCount++;
    }
    return visibleCount;
  }

  // Cache base castShadow state on every street-furniture mesh for zero-allocation lossless aerial shadow toggling!
  const shadowCastingClusterMeshes = [];
  for (let i = 0; i < allClusterMeshes.length; i++) {
    const m = allClusterMeshes[i];
    const baseCast = !!m.castShadow;
    m.userData._baseCastShadow = baseCast;
    if (baseCast) shadowCastingClusterMeshes.push(m);
  }
  let lastShadowsEnabled = true;

  function setShadowsEnabled(enabled) {
    const on = !!enabled;
    if (on === lastShadowsEnabled) return;
    lastShadowsEnabled = on;
    for (let i = 0; i < shadowCastingClusterMeshes.length; i++) {
      const m = shadowCastingClusterMeshes[i];
      m.castShadow = on ? !!m.userData._baseCastShadow : false;
    }
  }

  // Initialize traffic signal states & visibility immediately on frame 0
  update(0, 0, 0, NaN, NaN);

  return {
    group,
    count,
    update,
    setShadowsEnabled,
    applyTieredCulling,
    getParkedCars: () => parkedCars,
    getDestructiblePropData: () => destructibleProps,
    getParkedCarColliderData: () => parkedCars,
    hideInstancedProp,
    collapseBakedRange,
    markParkedCarHidden,
    restoreAllHidden,
    hidePropsInFootprint,
    restorePropsInFootprint,
    restoreAllHiddenProps,
    findNearestParkedCar,
    hijackParkedCar,
    restoreHijackedParkedCars,
    collideParkedCars,
    _getDebug() {
      let activeEntTiles = 0, activeEntMeshes = 0, activeEntTris = 0;
      for (let i = 0; i < entranceTiles.length; i++) {
        if (entranceTiles[i].lastVisible) {
          activeEntTiles++;
          activeEntMeshes += entranceTiles[i].meshes.length;
          activeEntTris += entranceTiles[i].tris;
        }
      }
      let activeDetTiles = 0, activeDetMeshes = 0, activeDetTris = 0;
      for (let i = 0; i < detailTiles.length; i++) {
        if (detailTiles[i].lastVisible) {
          activeDetTiles++;
          activeDetMeshes += detailTiles[i].meshes.length;
          activeDetTris += detailTiles[i].tris;
        }
      }
      let activeMidMeshes = 0;
      for (let i = 0; i < midDistClusters.length; i++) {
        if (midDistClusters[i].lastVisible) activeMidMeshes += midDistClusters[i].meshes.length;
      }
      return {
        zoneNames: DISTRICT_ZONES,
        kindTotals: Array.from(kindTotals),
        citiBikeTris,
        signalTris,
        avenueTreeBaseTris,
        avenueTreeCanopyTris,
        subwayTris,
        parkedCarTris,
        linkNycCount,
        parkNycCount,
        planterMailboxCount,
        parkedCarCount: parkedCars.length,
        entranceTris,
        meshCount: allClusterMeshes.length,
        meshes: allClusterMeshes,
        entranceTileCount: entranceTiles.length,
        detailTileCount: detailTiles.length,
        activeEntTiles,
        activeEntMeshes,
        activeEntTris,
        activeDetTiles,
        activeDetMeshes,
        activeDetTris,
        activeMidMeshes,
        midClusterCount: midDistClusters.length,
        mediumCount: mediumAltHideMeshes.length,
        haloCount: lampHaloClusters.length,
      };
    },
  };
}
