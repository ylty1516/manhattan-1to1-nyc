import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// 5 Manhattan spatial district clusters along Z (+Z = South / FiDi, -Z = North / Uptown)
const DISTRICT_ZONES = [
  "FiDi",
  "SoHo_Village",
  "Midtown_South",
  "Midtown_North",
  "CentralPark_Uptown",
];

function getDistrictZoneIndex(z) {
  if (z >= 2200) return 0; // Lower Manhattan / Financial District / Tribeca
  if (z >= 700) return 1; // SoHo / Greenwich Village / LES / Union Square
  if (z >= -550) return 2; // Midtown South (Flatiron / 23rd / 34th / ESB / MSG / Bryant Park)
  if (z >= -2050) return 3; // Midtown North (42nd / GCT / Times Sq / 30 Rock / 57th / CPS)
  return 4; // Central Park / UES / UWS / Harlem / Uptown
}

function hash2D(x, y) {
  let n = Math.imul((x | 0) * 374761393 + (y | 0) * 668265263, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Deterministic 128x128 DataTexture pair for NYC Cedar Wooden Water Towers:
 *   - v in [0.28, 0.98]: weathered vertical cedar barrel staves + fine wood grain
 *   - v in [0.00, 0.24]: conical tar-shingle roof overlap courses + grit texture
 * Pure grayscale luminance modulation (~0.89 avg) so vertexColors + instanceColor
 * carry exact cedar/slate hues with zero mipmap color bleed and 100% Node/WebGL safety.
 */
function makeWaterTowerWoodMaps() {
  const W = 128;
  const H = 128;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  for (let py = 0; py < H; py++) {
    const v = py / (H - 1);
    for (let px = 0; px < W; px++) {
      const u = px / W;
      let lum, bv;

      if (v >= 0.26) {
        // Vertical cedar barrel staves (32 staves around tank circumference)
        const stavePos = u * 32.0;
        const staveIdx = Math.floor(stavePos);
        const staveLocal = stavePos - staveIdx;
        const isSeam = staveLocal < 0.11 || staveLocal > 0.91;
        const staveTone = 0.87 + (hash2D(staveIdx, 19) - 0.5) * 0.16;
        const grain = (hash2D(px, py >> 2) - 0.5) * 0.07;
        // Subtle damp weathering gradient near lower staves
        const hFrac = (v - 0.26) / 0.74;
        const moisture = 0.88 + 0.14 * Math.min(1, hFrac * 1.4);
        if (isSeam) {
          lum = 0.62 * moisture;
          bv = 62;
        } else {
          lum = Math.min(1.0, (staveTone + grain) * moisture);
          bv = 178 + (hash2D(staveIdx, 7) - 0.5) * 28 + grain * 180;
        }
      } else {
        // Layered tar-shingle horizontal courses for conical roof cap & plank deck
        const coursePos = (v / 0.26) * 7.0;
        const courseIdx = Math.floor(coursePos);
        const courseLocal = coursePos - courseIdx;
        const shinglePos = u * 24.0 + (courseIdx % 2) * 0.5;
        const shIdx = Math.floor(shinglePos);
        const shLocal = shinglePos - shIdx;
        const isShadowLine = courseLocal < 0.14;
        const isTabSeam = shLocal < 0.06;
        const grit = (hash2D(px, py) - 0.5) * 0.09;
        const tabTone = 0.89 + (hash2D(shIdx, courseIdx * 13 + 5) - 0.5) * 0.12;
        if (isShadowLine) {
          lum = 0.68 + grit * 0.5;
          bv = 74;
        } else if (isTabSeam) {
          lum = 0.76 + grit * 0.5;
          bv = 104;
        } else {
          lum = Math.min(1.0, tabTone + grit);
          bv = 166 + grit * 210;
        }
      }

      const idx = (py * W + px) * 4;
      const c = Math.max(0, Math.min(255, Math.round(lum * 255)));
      albedo[idx] = c;
      albedo[idx + 1] = c;
      albedo[idx + 2] = c;
      albedo[idx + 3] = 255;

      const b = Math.max(0, Math.min(255, Math.round(bv)));
      bump[idx] = b;
      bump[idx + 1] = b;
      bump[idx + 2] = b;
      bump[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bump, W, H, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Deterministic 128x128 DataTexture pair for NYC Elevator Bulkhead Penthouses:
 *   - v in [0.18, 0.98]: running-bond brick / concrete penthouse masonry courses + recessed mortar
 *   - v in [0.00, 0.14]: clean flat solid neutral for steel doors, limestone coping & exhaust pipe
 */
function makeBulkheadMasonryMaps() {
  const W = 128;
  const H = 128;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  for (let py = 0; py < H; py++) {
    const v = py / (H - 1);
    for (let px = 0; px < W; px++) {
      const u = px / W;
      let lum, bv;

      if (v < 0.16) {
        // Flat clean metal/stone trim band (zero brick bleed on steel door, coping & vent!)
        lum = 0.96;
        bv = 128;
      } else {
        const wallV = (v - 0.16) / 0.84;
        const courses = 12.0;
        const rPos = wallV * courses;
        const row = Math.floor(rPos);
        const rLocal = rPos - row;
        const blocks = 8.0;
        const cPos = u * blocks + (row % 2 === 0 ? 0.0 : 0.5);
        const col = Math.floor(cPos);
        const cLocal = cPos - col;

        const isMortar = rLocal < 0.13 || cLocal < 0.065;
        const blockVar = (hash2D(col, row * 17 + 3) - 0.5) * 0.14;
        const grain = (hash2D(px, py) - 0.5) * 0.055;
        // Subtle roofline soot weathering directly beneath coping parapet
        const copingWeather = wallV > 0.84 ? 1.0 - (wallV - 0.84) * 0.45 : 1.0;

        if (isMortar) {
          lum = (0.74 + grain * 0.6) * copingWeather;
          bv = 68;
        } else {
          lum = Math.min(1.0, (0.92 + blockVar + grain) * copingWeather);
          bv = 182 + blockVar * 120 + grain * 140;
        }
      }

      const idx = (py * W + px) * 4;
      const c = Math.max(0, Math.min(255, Math.round(lum * 255)));
      albedo[idx] = c;
      albedo[idx + 1] = c;
      albedo[idx + 2] = c;
      albedo[idx + 3] = 255;

      const b = Math.max(0, Math.min(255, Math.round(bv)));
      bump[idx] = b;
      bump[idx + 1] = b;
      bump[idx + 2] = b;
      bump[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bump, W, H, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Normalize & tint a BufferGeometry so it merges cleanly with mergeGeometries()
 * while carrying crisp baked vertex colors (and optional remapped UVs for textured materials).
 */
function colorGeo(geo, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1, uvOpts = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute("normal")) g.computeVertexNormals();

  const pos = g.getAttribute("position");
  const count = pos.count;

  if (uvOpts) {
    const srcUv = g.getAttribute("uv");
    const uvs = new Float32Array(count * 2);
    if (uvOpts.flat) {
      const [fu, fv] = uvOpts.flat;
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = fu;
        uvs[i * 2 + 1] = fv;
      }
    } else if (uvOpts.wallBand) {
      const [uScale, vMin, vMax, wy0, wy1] = uvOpts.wallBand;
      const nrm = g.getAttribute("normal");
      const invY = Math.abs(wy1 - wy0) > 1e-4 ? 1.0 / (wy1 - wy0) : 0.0;
      for (let i = 0; i < count; i++) {
        const nx = nrm.getX(i);
        const nz = nrm.getZ(i);
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const uCoord = Math.abs(nx) > Math.abs(nz) ? pz * uScale : px * uScale;
        const vt = THREE.MathUtils.clamp((py - wy0) * invY, 0, 1);
        uvs[i * 2] = uCoord;
        uvs[i * 2 + 1] = vMin + (vMax - vMin) * vt;
      }
    } else if (uvOpts.remap && srcUv) {
      const [uMul, vMin, vMax] = uvOpts.remap;
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = srcUv.getX(i) * uMul;
        uvs[i * 2 + 1] = vMin + (vMax - vMin) * THREE.MathUtils.clamp(srcUv.getY(i), 0, 1);
      }
    } else {
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = srcUv ? srcUv.getX(i) : 0.5;
        uvs[i * 2 + 1] = srcUv ? srcUv.getY(i) : 0.5;
      }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  } else if (g.getAttribute("uv")) {
    g.deleteAttribute("uv");
  }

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

function mergeAndDispose(parts) {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Builds an axis-aligned box omitting unseen buried faces (e.g. omitBottom/omitTop)
 * to spend triangle budget strictly on crisp visible architectural details!
 */
function makeOpenBoxGeo(w, h, d, { omitBottom = false, omitTop = false, omitFront = false, omitBack = false } = {}) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;
  const pos = [];
  const pushQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  };
  // +X
  pushQuad(hw, -hh, hd, hw, -hh, -hd, hw, hh, -hd, hw, hh, hd);
  // -X
  pushQuad(-hw, -hh, -hd, -hw, -hh, hd, -hw, hh, hd, -hw, hh, -hd);
  // +Y
  if (!omitTop) pushQuad(-hw, hh, hd, hw, hh, hd, hw, hh, -hd, -hw, hh, -hd);
  // -Y
  if (!omitBottom) pushQuad(-hw, -hh, -hd, hw, -hh, -hd, hw, -hh, hd, -hw, -hh, hd);
  // +Z
  if (!omitFront) pushQuad(-hw, -hh, hd, hw, -hh, hd, hw, hh, hd, -hw, hh, hd);
  // -Z
  if (!omitBack) pushQuad(hw, -hh, -hd, -hw, -hh, -hd, -hw, hh, -hd, hw, hh, -hd);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeStrut(ax, ay, az, bx, by, bz, radius, radialSegs = 4, openEnded = true) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegs, 1, openEnded);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function makeFacetedGeo(positions, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1, uvOpts = null) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return colorGeo(geo, hex, yShadeMin, yShadeMax, y0, y1, uvOpts);
}

function finalizeInstancedCluster(mesh, padRadius = 2.5) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  if (
    mesh.boundingBox &&
    Number.isFinite(mesh.boundingBox.min.x) &&
    Number.isFinite(mesh.boundingBox.max.x) &&
    Number.isFinite(mesh.boundingBox.min.z) &&
    Number.isFinite(mesh.boundingBox.max.z)
  ) {
    mesh.userData.bboxXZ = {
      minX: mesh.boundingBox.min.x - padRadius,
      maxX: mesh.boundingBox.max.x + padRadius,
      minZ: mesh.boundingBox.min.z - padRadius,
      maxZ: mesh.boundingBox.max.z + padRadius,
    };
  }
  if (mesh.boundingSphere) {
    mesh.boundingSphere.radius += padRadius;
  }
  mesh.frustumCulled = true;
  return mesh;
}

// ---------- Prototype 0: Iconic NYC Cedar Wooden Water Tower (~8.1m tall) ----------
// Wood mesh: weathered vertical cedar staves + overhanging platform deck + conical tar-shingle roof cap
// Steel mesh: 3 crisp dark wrought-iron barrel hoops + steel finial + full 4-face diagonal X-braced trestle + roof dunnage beams!
function createWaterTowerGeometries() {
  const woodParts = [];

  // Overhanging timber platform deck (8-sided closed = 32 tris)
  const deck = new THREE.CylinderGeometry(1.94, 1.94, 0.22, 8);
  deck.translate(0, 2.86, 0);
  woodParts.push(colorGeo(deck, 0x7b6149, 0.92, 1.04, 2.75, 2.97, { flat: [0.5, 0.14] }));

  // Weathered vertical cedar stave barrel (8-sided open = 16 tris, mapped to vertical cedar stave UV band!)
  const tank = new THREE.CylinderGeometry(1.58, 1.67, 3.56, 8, 1, true);
  tank.translate(0, 4.75, 0);
  const tankColored = colorGeo(tank, 0xa88059, 0.78, 1.10, 2.97, 6.53, { remap: [1.0, 0.30, 0.96] });
  // Subtle alternating stave-panel contrast on each vertical octant face (0 extra tris!)
  const tCol = tankColored.getAttribute("color");
  for (let face = 0; face < 8; face++) {
    const staveMod = 0.93 + ((face * 5 + 3) % 4) * 0.042;
    for (let v = 0; v < 6; v++) {
      const vi = face * 6 + v;
      if (vi < tCol.count) {
        tCol.setXYZ(
          vi,
          Math.min(1, tCol.getX(vi) * staveMod),
          Math.min(1, tCol.getY(vi) * staveMod),
          Math.min(1, tCol.getZ(vi) * staveMod)
        );
      }
    }
  }
  woodParts.push(tankColored);

  // Conical tar-shingle roof cap with overhanging eaves (8-sided closed = 16 tris, mapped to shingle UV band!)
  const roof = new THREE.ConeGeometry(2.02, 1.50, 8);
  roof.translate(0, 7.24, 0);
  woodParts.push(colorGeo(roof, 0x3b414a, 0.84, 1.14, 6.49, 7.99, { remap: [1.0, 0.02, 0.22] }));

  const steelParts = [];

  // 3 crisp dark wrought-iron barrel tension hoops (tighter spacing near higher-pressure tank bottom!)
  for (const hy of [3.28, 4.18, 5.52]) {
    const r = 1.70 - (hy - 2.97) * 0.025;
    const hoop = new THREE.CylinderGeometry(r, r, 0.13, 8, 1, true);
    hoop.translate(0, hy, 0);
    steelParts.push(colorGeo(hoop, 0x262b32));
  }

  // Metallic steel finial crowning the conical tar-shingle roof (4-sided open = 4 tris)
  const finial = new THREE.ConeGeometry(0.11, 0.40, 4, 1, true);
  finial.translate(0, 8.12, 0);
  steelParts.push(colorGeo(finial, 0x2e343c));

  const baseR = 1.38;
  const topR = 1.18;
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  // Twin heavy steel roof dunnage I-beams resting cleanly on the building roof (2 x 10 = 20 tris)
  for (const sz of [-baseR, baseR]) {
    const dunnage = makeOpenBoxGeo(3.38, 0.48, 0.30, { omitBottom: true });
    dunnage.translate(0, -0.06, sz);
    steelParts.push(colorGeo(dunnage, 0x3d444e, 0.88, 1.06, -0.30, 0.18));
  }

  // 4 splayed structural steel trestle legs landing squarely onto the roof dunnage beams (4 x 8 = 32 tris)
  for (const [sx, sz] of corners) {
    const leg = makeStrut(sx * baseR, 0.12, sz * baseR, sx * topR, 2.74, sz * topR, 0.105, 4, true);
    steelParts.push(colorGeo(leg, 0x4b535e));
  }

  // Twin upper steel deck-support cross-girders directly beneath timber platform (2 x 8 = 16 tris)
  for (const sz of [-topR, topR]) {
    const girder = makeOpenBoxGeo(2.68, 0.24, 0.22, { omitTop: true, omitBottom: true });
    girder.translate(0, 2.65, sz);
    steelParts.push(colorGeo(girder, 0x424a54));
  }

  // Full 4-face diagonal steel X-braced cross-bracing between all 4 trestle legs (8 x 6 = 48 tris)
  for (let i = 0; i < 4; i++) {
    const c0 = corners[i];
    const c1 = corners[(i + 1) % 4];
    const diagA = makeStrut(c0[0] * baseR, 0.22, c0[1] * baseR, c1[0] * topR, 2.58, c1[1] * topR, 0.050, 3, true);
    const diagB = makeStrut(c1[0] * baseR, 0.22, c1[1] * baseR, c0[0] * topR, 2.58, c0[1] * topR, 0.050, 3, true);
    steelParts.push(colorGeo(diagA, 0x525b66));
    steelParts.push(colorGeo(diagB, 0x4b535e));
  }

  // Central insulated frost-box water riser pipe (4-sided open = 8 tris)
  const riser = new THREE.CylinderGeometry(0.24, 0.26, 3.05, 4, 1, true);
  riser.translate(0, 1.25, 0);
  steelParts.push(colorGeo(riser, 0x5c636d));

  return {
    woodGeo: mergeAndDispose(woodParts),
    steelGeo: mergeAndDispose(steelParts),
  };
}

// ---------- Prototype 1: Rooftop HVAC Chiller / Cooling Tower Bank (~3.2m tall) ----------
// Twin steel support skids + louvered galvanized side grilles + 3D recessed dark fan intake wells + 90-deg ductwork elbow!
function createHvacGeometry() {
  const parts = [];

  // Twin structural steel support skids lifting chiller cleanly off roof (2 x 10 = 20 tris)
  for (const sz of [-1.14, 1.14]) {
    const skid = makeOpenBoxGeo(5.18, 0.56, 0.34, { omitBottom: true });
    skid.translate(0, 0.06, sz);
    parts.push(colorGeo(skid, 0x464e58, 0.88, 1.06, -0.22, 0.34));
  }

  // Main galvanized chiller housing (12 tris)
  const body = new THREE.BoxGeometry(4.78, 2.04, 2.62);
  body.translate(0, 1.36, 0);
  parts.push(colorGeo(body, 0xbcc3cb, 0.87, 1.06, 0.34, 2.38));

  // Crisp overhanging galvanized top flange rim (10 tris, open bottom)
  const rim = makeOpenBoxGeo(4.90, 0.16, 2.74, { omitBottom: true });
  rim.translate(0, 2.42, 0);
  parts.push(colorGeo(rim, 0xd2d8df));

  // Louvered galvanized side grilles on BOTH flanks (dark recessed intake + 3 angled 3D louver slats per side = 16 tris!)
  for (const sz of [-1, 1]) {
    const zBack = sz * 1.322;
    const zOut = sz * 1.385;
    const xL = -2.06;
    const xR = 2.06;
    const backPos =
      sz > 0
        ? [xL, 0.78, zBack, xR, 0.78, zBack, xR, 1.94, zBack, xL, 0.78, zBack, xR, 1.94, zBack, xL, 1.94, zBack]
        : [xR, 0.78, zBack, xL, 0.78, zBack, xL, 1.94, zBack, xR, 0.78, zBack, xL, 1.94, zBack, xR, 1.94, zBack];
    parts.push(makeFacetedGeo(backPos, 0x262c34));

    for (const ly of [0.98, 1.36, 1.74]) {
      const yTop = ly + 0.11;
      const yBot = ly - 0.11;
      const slatPos =
        sz > 0
          ? [xL, yBot, zOut, xR, yBot, zOut, xR, yTop, zBack, xL, yBot, zOut, xR, yTop, zBack, xL, yTop, zBack]
          : [xR, yBot, zOut, xL, yBot, zOut, xL, yTop, zBack, xR, yBot, zOut, xL, yTop, zBack, xR, yTop, zBack];
      parts.push(makeFacetedGeo(slatPos, 0x9aa3ae));
    }
  }

  // Twin fan shroud cowls with DARK RECESSED 3D FUNNEL FAN INTAKE WELLS + fan blade crossbars (46 tris total)
  const fanSegs = 7;
  for (const fx of [-1.18, 1.18]) {
    const cowl = new THREE.CylinderGeometry(0.86, 0.96, 0.70, fanSegs, 1, true);
    cowl.translate(fx, 2.82, 0);
    parts.push(colorGeo(cowl, 0xa5aeb8, 0.90, 1.07, 2.47, 3.17));

    // Recessed dark 3D funnel well dipping 0.36m INSIDE the fan shroud (7 tris, catches realistic AO!)
    const wellPos = [];
    const rWell = 0.85;
    const yLip = 3.15;
    const yCore = 2.78;
    for (let s = 0; s < fanSegs; s++) {
      const a0 = (s / fanSegs) * Math.PI * 2;
      const a1 = ((s + 1) / fanSegs) * Math.PI * 2;
      wellPos.push(
        fx + Math.cos(a1) * rWell,
        yLip,
        Math.sin(a1) * rWell,
        fx + Math.cos(a0) * rWell,
        yLip,
        Math.sin(a0) * rWell,
        fx,
        yCore,
        0
      );
    }
    parts.push(makeFacetedGeo(wellPos, 0x2a313a, 0.45, 1.0, yCore, yLip));

    // Crisp crossed fan blade silhouette inside recessed well (2 upward-facing tris per fan = 4 tris total)
    const yBlade = 2.98;
    const bR = 0.62;
    const bW = 0.09;
    const blades = [
      fx - bR, yBlade, bW, fx + bR, yBlade, bW, fx + bR, yBlade, -bW,
      fx - bW, yBlade, -bR, fx - bW, yBlade, bR, fx + bW, yBlade, bR,
    ];
    parts.push(makeFacetedGeo(blades, 0x48515c));
  }

  // Rooftop galvanized sheet-metal 90-degree ductwork elbow exiting chiller down into roof (16 tris)
  const ductHoriz = makeOpenBoxGeo(0.76, 0.66, 0.74, { omitBottom: true });
  ductHoriz.translate(2.74, 1.56, 0.28);
  parts.push(colorGeo(ductHoriz, 0xa8b1bc));

  const ductDrop = makeOpenBoxGeo(0.74, 1.68, 0.74, { omitTop: true, omitBottom: true });
  ductDrop.translate(2.76, 0.44, 0.28);
  parts.push(colorGeo(ductDrop, 0x959ea9, 0.88, 1.04, -0.40, 1.28));

  return mergeAndDispose(parts);
}

// ---------- Prototype 2: Rooftop Elevator Bulkhead / Mechanical House (~4.9m tall) ----------
// Brick/concrete masonry penthouse contrast + recessed parapet coping lip + steel access door + exhaust vent pipe!
function createBulkheadGeometry() {
  const parts = [];
  const flatUV = { flat: [0.5, 0.05] };

  // Waterproofed dark-concrete base flashing plinth (8 tris, flat UV)
  const plinth = makeOpenBoxGeo(5.32, 0.78, 4.22, { omitBottom: true, omitTop: true });
  plinth.translate(0, 0.04, 0);
  parts.push(colorGeo(plinth, 0x767470, 0.88, 1.02, -0.35, 0.43, flatUV));

  // Main brick/concrete masonry penthouse shaft (8 tris, mapped to running-bond masonry UV band!)
  const core = makeOpenBoxGeo(5.20, 3.86, 4.10, { omitBottom: true, omitTop: true });
  core.translate(0, 2.35, 0);
  parts.push(
    colorGeo(core, 0xd4cbc0, 0.86, 1.05, 0.42, 4.28, {
      wallBand: [0.42, 0.20, 0.96, 0.42, 4.28],
    })
  );

  // Projecting limestone/concrete coping parapet lip + TRUE RECESSED dark tar/gravel roof deck (26 tris, flat UV)
  const ox = 2.76;
  const oz = 2.22;
  const ix = 2.38;
  const iz = 1.84;
  const yBot = 4.26;
  const yTop = 4.68;
  const yDeck = 4.44;

  // Outer coping lip skirt (8 tris)
  const copingOuter = makeOpenBoxGeo(ox * 2, yTop - yBot, oz * 2, { omitBottom: true, omitTop: true });
  copingOuter.translate(0, (yBot + yTop) * 0.5, 0);
  parts.push(colorGeo(copingOuter, 0xe2ddd4, 0.94, 1.04, yBot, yTop, flatUV));

  // Top parapet coping cap ring (4 quads = 8 tris)
  const capRingPos = [
    -ox, yTop, oz, ox, yTop, oz, ix, yTop, iz, -ox, yTop, oz, ix, yTop, iz, -ix, yTop, iz,
    ox, yTop, -oz, -ox, yTop, -oz, -ix, yTop, -iz, ox, yTop, -oz, -ix, yTop, -iz, ix, yTop, -iz,
    -ox, yTop, -oz, -ox, yTop, oz, -ix, yTop, iz, -ox, yTop, -oz, -ix, yTop, iz, -ix, yTop, -iz,
    ox, yTop, oz, ox, yTop, -oz, ix, yTop, -iz, ox, yTop, oz, ix, yTop, -iz, ix, yTop, iz,
  ];
  parts.push(makeFacetedGeo(capRingPos, 0xeae5dc, 1.0, 1.0, 0, 1, flatUV));

  // 4 inner recessed parapet walls framing the recessed roof deck (8 tris)
  const innerParapetPos = [
    -ix, yDeck, -iz, ix, yDeck, -iz, ix, yTop, -iz, -ix, yDeck, -iz, ix, yTop, -iz, -ix, yTop, -iz,
    ix, yDeck, iz, -ix, yDeck, iz, -ix, yTop, iz, ix, yDeck, iz, -ix, yTop, iz, ix, yTop, iz,
    ix, yDeck, -iz, ix, yDeck, iz, ix, yTop, iz, ix, yDeck, -iz, ix, yTop, iz, ix, yTop, -iz,
    -ix, yDeck, iz, -ix, yDeck, -iz, -ix, yTop, -iz, -ix, yDeck, iz, -ix, yTop, -iz, -ix, yTop, iz,
  ];
  parts.push(makeFacetedGeo(innerParapetPos, 0xbab3a8, 0.88, 1.0, yDeck, yTop, flatUV));

  // Recessed dark tar/gravel penthouse roof floor (2 tris)
  const roofFloorPos = [
    -ix, yDeck, iz, ix, yDeck, iz, ix, yDeck, -iz,
    -ix, yDeck, iz, ix, yDeck, -iz, -ix, yDeck, -iz,
  ];
  parts.push(makeFacetedGeo(roofFloorPos, 0x454a52, 1.0, 1.0, 0, 1, flatUV));

  // Recessed louvered mechanical vents on North & South faces (2 x 6 = 12 tris, flat UV)
  for (const sz of [-1, 1]) {
    const zIn = sz * 2.062;
    const zOut = sz * 2.115;
    const xL = -0.72;
    const xR = 1.82;
    const backPos =
      sz > 0
        ? [xL, 2.52, zIn, xR, 2.52, zIn, xR, 3.58, zIn, xL, 2.52, zIn, xR, 3.58, zIn, xL, 3.58, zIn]
        : [xR, 2.52, zIn, xL, 2.52, zIn, xL, 3.58, zIn, xR, 2.52, zIn, xL, 3.58, zIn, xR, 3.58, zIn];
    parts.push(makeFacetedGeo(backPos, 0x2b313a, 1.0, 1.0, 0, 1, flatUV));

    for (const ly of [2.80, 3.24]) {
      const yT = ly + 0.10;
      const yB = ly - 0.10;
      const slatPos =
        sz > 0
          ? [xL, yB, zOut, xR, yB, zOut, xR, yT, zIn, xL, yB, zOut, xR, yT, zIn, xL, yT, zIn]
          : [xR, yB, zOut, xL, yB, zOut, xL, yT, zIn, xR, yB, zOut, xL, yT, zIn, xR, yT, zIn];
      parts.push(makeFacetedGeo(slatPos, 0x6f7782, 1.0, 1.0, 0, 1, flatUV));
    }
  }

  // Painted steel rooftop access door + crisp steel awning lintel hood + concrete threshold (14 tris, flat UV)
  const doorPos = [
    2.62, 0.16, 1.18, 2.62, 0.16, 0.12, 2.62, 2.34, 0.12,
    2.62, 0.16, 1.18, 2.62, 2.34, 0.12, 2.62, 2.34, 1.18,
  ];
  parts.push(makeFacetedGeo(doorPos, 0x3b4450, 0.90, 1.04, 0.16, 2.34, flatUV));

  const doorHood = makeOpenBoxGeo(0.28, 0.16, 1.24, { omitBack: true });
  doorHood.translate(2.74, 2.40, 0.65);
  parts.push(colorGeo(doorHood, 0x5c6570, 1.0, 1.0, 0, 1, flatUV));

  const doorStep = makeOpenBoxGeo(0.32, 0.18, 1.26, { omitBottom: true, omitBack: true });
  doorStep.translate(2.76, 0.08, 0.65);
  parts.push(colorGeo(doorStep, 0x9b9892, 1.0, 1.0, 0, 1, flatUV));

  // Small galvanized roof exhaust vent pipe + mushroom rain cap (20 tris, flat UV)
  const ventPipe = new THREE.CylinderGeometry(0.24, 0.28, 0.62, 5, 1, true);
  ventPipe.translate(-1.32, 4.74, -0.72);
  parts.push(colorGeo(ventPipe, 0x8c95a0, 1.0, 1.0, 0, 1, flatUV));

  const ventCap = new THREE.ConeGeometry(0.50, 0.26, 5);
  ventCap.translate(-1.32, 5.14, -0.72);
  parts.push(colorGeo(ventCap, 0xaeb6c0, 1.0, 1.0, 0, 1, flatUV));

  return mergeAndDispose(parts);
}

// ---------- Prototype 3: Tall Building Roof Spire / Broadcast Antenna (~18.2m tall) ----------
function createSpireGeometries() {
  const mastParts = [];

  const plinth = new THREE.CylinderGeometry(1.15, 1.48, 2.8, 6);
  plinth.translate(0, 0.80, 0);
  mastParts.push(colorGeo(plinth, 0x626a74));

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = makeStrut(
      Math.cos(a) * 2.15,
      -0.25,
      Math.sin(a) * 2.15,
      Math.cos(a) * 0.65,
      4.4,
      Math.sin(a) * 0.65,
      0.09,
      4,
      true
    );
    mastParts.push(colorGeo(strut, 0x7c8590));
  }

  const lower = new THREE.CylinderGeometry(0.42, 0.78, 5.6, 6, 1, true);
  lower.translate(0, 5.0, 0);
  mastParts.push(colorGeo(lower, 0xb8c0ca));

  const ring1 = new THREE.CylinderGeometry(0.98, 0.94, 0.32, 6);
  ring1.translate(0, 5.2, 0);
  mastParts.push(colorGeo(ring1, 0x767f8a));

  const ring2 = new THREE.CylinderGeometry(0.68, 0.64, 0.24, 6, 1, true);
  ring2.translate(0, 8.2, 0);
  mastParts.push(colorGeo(ring2, 0x858f9b));

  const midWhite1 = new THREE.CylinderGeometry(0.32, 0.42, 1.9, 5, 1, true);
  midWhite1.translate(0, 8.75, 0);
  mastParts.push(colorGeo(midWhite1, 0xe4e9ef));

  const midRed = new THREE.CylinderGeometry(0.25, 0.32, 1.7, 5, 1, true);
  midRed.translate(0, 10.55, 0);
  mastParts.push(colorGeo(midRed, 0xd44a3c));

  const midWhite2 = new THREE.CylinderGeometry(0.19, 0.25, 1.8, 5, 1, true);
  midWhite2.translate(0, 12.30, 0);
  mastParts.push(colorGeo(midWhite2, 0xe4e9ef));

  const needle = new THREE.CylinderGeometry(0.045, 0.18, 4.9, 5, 1, true);
  needle.translate(0, 15.65, 0);
  mastParts.push(colorGeo(needle, 0xd4dce4));

  const beaconParts = [];
  const topLight = new THREE.OctahedronGeometry(0.40, 1);
  topLight.translate(0, 18.24, 0);
  beaconParts.push(colorGeo(topLight, 0xff3b2b));

  for (const sx of [-0.38, 0.38]) {
    const midLight = new THREE.OctahedronGeometry(0.20, 0);
    midLight.translate(sx, 11.42, 0);
    beaconParts.push(colorGeo(midLight, 0xff3b2b));
  }

  return {
    mastGeo: mergeAndDispose(mastParts),
    beaconGeo: mergeAndDispose(beaconParts),
  };
}

// ---------- Prototype 4: Rooftop Sky Garden / Terrace Planters (~5.8m x 3.6m) ----------
function createSkyGardenGeometries() {
  const planterParts = [];

  const boxCore = makeOpenBoxGeo(5.55, 0.94, 3.35, { omitBottom: true, omitTop: true });
  boxCore.translate(0, 0.17, 0);
  planterParts.push(colorGeo(boxCore, 0xd4cfc5, 0.88, 1.04, -0.1, 0.64));

  const coping = makeOpenBoxGeo(5.82, 0.12, 3.60, { omitBottom: true });
  coping.translate(0, 0.69, 0);
  planterParts.push(colorGeo(coping, 0xe6e2d8));

  const soil = new THREE.PlaneGeometry(5.22, 3.02);
  soil.rotateX(-Math.PI * 0.5);
  soil.translate(0, 0.756, 0);
  planterParts.push(colorGeo(soil, 0x45372b));

  const benchSeat = makeOpenBoxGeo(3.40, 0.12, 0.56, { omitBottom: true });
  benchSeat.translate(0, 0.48, 2.02);
  planterParts.push(colorGeo(benchSeat, 0xa27954, 0.92, 1.06, 0.42, 0.54));
  for (const bx of [-1.25, 1.25]) {
    const leg = makeOpenBoxGeo(0.16, 0.58, 0.48, { omitBottom: true, omitTop: true });
    leg.translate(bx, 0.16, 2.00);
    planterParts.push(colorGeo(leg, 0x3b4048));
  }

  const trellis = makeOpenBoxGeo(4.84, 0.88, 0.07, { omitBottom: true });
  trellis.translate(0, 1.34, -1.58);
  planterParts.push(colorGeo(trellis, 0x946e4d, 0.88, 1.05, 0.90, 1.78));

  const trunk1 = new THREE.CylinderGeometry(0.075, 0.125, 1.55, 4, 1, true);
  trunk1.translate(-1.42, 1.35, -0.18);
  planterParts.push(colorGeo(trunk1, 0x624d3e));

  const trunk2 = new THREE.CylinderGeometry(0.070, 0.115, 1.38, 4, 1, true);
  trunk2.translate(1.48, 1.26, 0.08);
  planterParts.push(colorGeo(trunk2, 0x624d3e));

  const foliageParts = [];
  const clusters = [
    { x: -1.48, y: 2.42, z: -0.10, r: 1.06, sx: 1.22, sy: 0.92, sz: 1.08, ws: 6, hs: 4 },
    { x: 1.54, y: 2.22, z: 0.02, r: 0.96, sx: 1.18, sy: 0.90, sz: 1.08, ws: 6, hs: 4 },
    { x: -0.18, y: 1.22, z: 0.16, r: 0.94, sx: 1.65, sy: 0.72, sz: 1.15, ws: 5, hs: 4 },
    { x: 0.45, y: 1.14, z: -0.25, r: 0.82, sx: 1.55, sy: 0.70, sz: 1.10, ws: 5, hs: 4 },
  ];
  for (const c of clusters) {
    const s = new THREE.SphereGeometry(c.r, c.ws, c.hs);
    s.scale(c.sx, c.sy, c.sz);
    s.translate(c.x, c.y, c.z);
    foliageParts.push(colorGeo(s, 0xffffff, 0.68, 1.12, 0.60, 3.38));
  }

  return {
    planterGeo: mergeAndDispose(planterParts),
    foliageGeo: mergeAndDispose(foliageParts),
  };
}

// ---------- Prototype 5: Architectural Glass Atrium Skylight (~5.6m x 4.0m) ----------
// Low-roughness (0.08) reflective blue-silver tinted skylight glass ribs with warm glowing interior at night!
function createSkylightGeometries() {
  const frameParts = [];

  // Structural metal curb & crisp overhanging anodized flashing collar (20 tris)
  const curb = makeOpenBoxGeo(5.74, 0.78, 4.14, { omitBottom: true });
  curb.translate(0, 0.09, 0);
  frameParts.push(colorGeo(curb, 0x454d58, 0.86, 1.04, -0.30, 0.48));

  const collar = makeOpenBoxGeo(5.86, 0.10, 4.26, { omitBottom: true });
  collar.translate(0, 0.51, 0);
  frameParts.push(colorGeo(collar, 0x2c333d));

  const hx = 2.78;
  const hz = 1.96;
  const rx = 1.04;
  const yBase = 0.54;
  const yPeak = 2.18;

  // Main aluminum ridge beam (8 tris)
  const ridge = makeStrut(-rx, yPeak, 0, rx, yPeak, 0, 0.088, 4, true);
  frameParts.push(colorGeo(ridge, 0x202730));

  // 4 corner structural hip rafters (32 tris)
  const hips = [
    [-hx, -hz, -rx],
    [-hx, hz, -rx],
    [hx, -hz, rx],
    [hx, hz, rx],
  ];
  for (const [cx, cz, rEnd] of hips) {
    const hip = makeStrut(cx, yBase, cz, rEnd, yPeak, 0, 0.075, 4, true);
    frameParts.push(colorGeo(hip, 0x262e38));
  }

  // 6 crisp architectural skylight glazing ribs along both long glazed slopes (36 tris)
  for (const mx of [-rx, 0, rx]) {
    for (const sz of [-1, 1]) {
      const rib = makeStrut(mx, yBase, sz * hz, mx, yPeak, 0, 0.052, 3, true);
      frameParts.push(colorGeo(rib, 0x2d3642));
    }
  }

  // Horizontal mid-slope purlin glazing bars (12 tris)
  const pt = 0.50;
  const px = hx + (rx - hx) * pt;
  const pz = hz * (1 - pt);
  const py = yBase + (yPeak - yBase) * pt;
  for (const sz of [-1, 1]) {
    const pStrut = makeStrut(-px, py, sz * pz, px, py, sz * pz, 0.044, 3, true);
    frameParts.push(colorGeo(pStrut, 0x333c48));
  }

  // Subdivided architectural skylight glass bays (12 tris) with subtle per-bay glint & luminous interior core gradient!
  const gx = hx - 0.04;
  const gz = hz - 0.04;
  const grx = rx - 0.02;
  const gy0 = yBase + 0.02;
  const gy1 = yPeak - 0.04;

  const glassParts = [];
  // +Z slope (3 glazed bays: left triangle, left-mid quad, right-mid quad, right triangle -> split cleanly along ribs)
  const posSlopeLeft = [-gx, gy0, gz, -grx, gy0, gz, -grx, gy1, 0];
  const posSlopeCenterL = [-grx, gy0, gz, 0, gy0, gz, 0, gy1, 0, -grx, gy0, gz, 0, gy1, 0, -grx, gy1, 0];
  const posSlopeCenterR = [0, gy0, gz, grx, gy0, gz, grx, gy1, 0, 0, gy0, gz, grx, gy1, 0, 0, gy1, 0];
  const posSlopeRight = [grx, gy0, gz, gx, gy0, gz, grx, gy1, 0];
  // -Z slope
  const negSlopeRight = [gx, gy0, -gz, grx, gy0, -gz, grx, gy1, 0];
  const negSlopeCenterR = [grx, gy0, -gz, 0, gy0, -gz, 0, gy1, 0, grx, gy0, -gz, 0, gy1, 0, grx, gy1, 0];
  const negSlopeCenterL = [0, gy0, -gz, -grx, gy0, -gz, -grx, gy1, 0, 0, gy0, -gz, -grx, gy1, 0, 0, gy1, 0];
  const negSlopeLeft = [-grx, gy0, -gz, -gx, gy0, -gz, -grx, gy1, 0];
  // End hip gables (-X and +X)
  const endWest = [-gx, gy0, -gz, -gx, gy0, gz, -grx, gy1, 0];
  const endEast = [gx, gy0, gz, gx, gy0, -gz, grx, gy1, 0];

  glassParts.push(makeFacetedGeo(posSlopeLeft, 0xf2f7fc, 0.84, 1.10, gy0, gy1));
  glassParts.push(makeFacetedGeo(posSlopeCenterL, 0xffffff, 0.86, 1.12, gy0, gy1));
  glassParts.push(makeFacetedGeo(posSlopeCenterR, 0xf5f9fd, 0.86, 1.12, gy0, gy1));
  glassParts.push(makeFacetedGeo(posSlopeRight, 0xeef5fb, 0.84, 1.10, gy0, gy1));
  glassParts.push(makeFacetedGeo(negSlopeRight, 0xf4f8fc, 0.84, 1.10, gy0, gy1));
  glassParts.push(makeFacetedGeo(negSlopeCenterR, 0xf8fbff, 0.86, 1.12, gy0, gy1));
  glassParts.push(makeFacetedGeo(negSlopeCenterL, 0xffffff, 0.86, 1.12, gy0, gy1));
  glassParts.push(makeFacetedGeo(negSlopeLeft, 0xeff5fc, 0.84, 1.10, gy0, gy1));
  glassParts.push(makeFacetedGeo(endWest, 0xeaf2fa, 0.82, 1.08, gy0, gy1));
  glassParts.push(makeFacetedGeo(endEast, 0xf2f7fc, 0.82, 1.08, gy0, gy1));

  return {
    frameGeo: mergeAndDispose(frameParts),
    glassGeo: mergeAndDispose(glassParts),
  };
}

function hash01(x, z, idx) {
  let n = Math.imul((x * 13.7 + z * 29.3 + idx * 7.1) | 0, 1664525) + 1013904223;
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

/**
 * Loads `/data/rooftops.bin` (Float32Array stride 6: [x, y, z, scale, kind, rotY])
 * and builds instanced 3D NYC rooftop micro-architecture partitioned into 5 spatial district
 * clusters with accurate computed bounding spheres (frustum-culled!) + altitude-adaptive LOD:
 *   kind=0: Cedar Wooden Water Tower (always visible)
 *   kind=1: HVAC Chiller / Cooling Tower Bank (always visible)
 *   kind=2: Elevator Bulkhead / Mechanical House (always visible)
 *   kind=3: Roof Spire / Broadcast Antenna + Aviation Beacons (always visible)
 *   kind=4: Rooftop Sky Garden / Terrace Planters (hidden at extreme overview alt > 950m)
 *   kind=5: Architectural Glass Atrium Skylight (hidden at extreme overview alt > 950m)
 *
 * Returns { group, count, update(time, nightFactor, cameraPos?), hidePropsInFootprint(...), restorePropsInFootprint(bin), restoreAllHiddenProps(), getHiddenPropCount() }
 */
export async function buildRooftopDetails(url) {
  const group = new THREE.Group();
  group.name = "NYC_RooftopDetails";

  let data = null;
  try {
    if (url && typeof url === "object" && ArrayBuffer.isView(url)) {
      data =
        url instanceof Float32Array
          ? url
          : new Float32Array(url.buffer, url.byteOffset, Math.floor(url.byteLength / 4));
    } else if (url) {
      const res = await fetch(url);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf && buf.byteLength >= 24) {
          data = new Float32Array(buf);
        }
      }
    }
  } catch {
    data = null;
  }

  if (!data || data.length < 6) {
    return {
      group,
      count: 0,
      update() {},
      hidePropsInFootprint: () => ({ hiddenCount: 0 }),
      restorePropsInFootprint: () => ({ restoredCount: 0 }),
      restoreAllHiddenProps: () => ({ restoredCount: 0 }),
      getHiddenPropCount: () => 0,
      _getDebug: () => ({ clusters: 0, zones: [] }),
    };
  }

  const totalRecords = Math.floor(data.length / 6);
  const buckets = Array.from({ length: 6 }, () => Array.from({ length: DISTRICT_ZONES.length }, () => []));
  const kindTotals = new Int32Array(6);

  for (let i = 0; i < totalRecords; i++) {
    const base = i * 6;
    const x = data[base];
    const y = data[base + 1];
    const z = data[base + 2];
    const rawScale = data[base + 3];
    const kind = Math.round(data[base + 4]);
    const rotY = data[base + 5];

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (kind < 0 || kind > 5) continue;
    const scale = Number.isFinite(rawScale) && rawScale > 0.05 && rawScale < 12 ? rawScale : 1.0;
    const ry = Number.isFinite(rotY) ? rotY : 0;

    const zone = getDistrictZoneIndex(z);
    buckets[kind][zone].push({ x, y, z, scale, rotY: ry, idx: i });
    kindTotals[kind]++;
  }

  let count = 0;
  for (let k = 0; k < 6; k++) count += kindTotals[k];
  if (count === 0) {
    return {
      group,
      count: 0,
      update() {},
      hidePropsInFootprint: () => ({ hiddenCount: 0 }),
      restorePropsInFootprint: () => ({ restoredCount: 0 }),
      restoreAllHiddenProps: () => ({ restoredCount: 0 }),
      getHiddenPropCount: () => 0,
      _getDebug: () => ({ clusters: 0, zones: [] }),
    };
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const allClusterMeshes = [];
  const highAltHideMeshes = []; // Fine rooftop details (sky gardens & skylights) hidden above 950m

  // ---- Kind 0: NYC Cedar Wooden Water Towers ----
  if (kindTotals[0] > 0) {
    const { woodGeo, steelGeo } = createWaterTowerGeometries();
    const woodMaps = makeWaterTowerWoodMaps();
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodMaps.map,
      bumpMap: woodMaps.bumpMap,
      bumpScale: 0.06,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.55,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.62,
      envMapIntensity: 1.18,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[0][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const woodMesh = new THREE.InstancedMesh(woodGeo, woodMat, n);
      const steelMesh = new THREE.InstancedMesh(steelGeo, steelMat, n);
      woodMesh.name = `Rooftop_WaterTowers_Tank_${zName}`;
      steelMesh.name = `Rooftop_WaterTowers_Trestle_${zName}`;
      woodMesh.castShadow = true;
      woodMesh.receiveShadow = true;
      steelMesh.castShadow = false;
      steelMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        woodMesh.setMatrixAt(i, dummy.matrix);
        steelMesh.setMatrixAt(i, dummy.matrix);

        // Weathered cedar stave batch variation (warm reddish cedar -> silvered weathered cedar)
        const h = hash01(p.x, p.z, p.idx);
        const h2 = hash01(p.z, p.x, p.idx + 23);
        tint.setRGB(0.86 + h * 0.20, 0.85 + h * 0.15 + h2 * 0.04, 0.80 + h2 * 0.16);
        woodMesh.setColorAt(i, tint);
      }

      finalizeInstancedCluster(woodMesh, 3.0);
      finalizeInstancedCluster(steelMesh, 3.0);
      group.add(woodMesh, steelMesh);
      allClusterMeshes.push(woodMesh, steelMesh);
    }
  }

  // ---- Kind 1: Rooftop HVAC Chiller / Cooling Tower Banks ----
  if (kindTotals[1] > 0) {
    const hvacGeo = createHvacGeometry();
    const hvacMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.54,
      envMapIntensity: 1.15,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[1][z];
      const n = list.length;
      if (n === 0) continue;

      const hvacMesh = new THREE.InstancedMesh(hvacGeo, hvacMat, n);
      hvacMesh.name = `Rooftop_HVAC_Units_${DISTRICT_ZONES[z]}`;
      hvacMesh.castShadow = true;
      hvacMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        hvacMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx);
        const v = 0.89 + h * 0.17;
        tint.setRGB(v * 0.98, v, v * 1.03);
        hvacMesh.setColorAt(i, tint);
      }

      finalizeInstancedCluster(hvacMesh, 3.0);
      group.add(hvacMesh);
      allClusterMeshes.push(hvacMesh);
    }
  }

  // ---- Kind 2: Rooftop Elevator Bulkheads / Mechanical Houses ----
  if (kindTotals[2] > 0) {
    const bulkGeo = createBulkheadGeometry();
    const bulkMaps = makeBulkheadMasonryMaps();
    const bulkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bulkMaps.map,
      bumpMap: bulkMaps.bumpMap,
      bumpScale: 0.08,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.06,
      envMapIntensity: 0.55,
    });
    // Authentic NYC penthouse masonry palettes (limestone, weathered concrete, pre-war red/terracotta brick, brownstone, cream stucco)
    const palettes = [
      [1.00, 0.97, 0.93],
      [0.88, 0.86, 0.83],
      [0.94, 0.74, 0.64],
      [0.83, 0.86, 0.89],
      [0.98, 0.91, 0.82],
      [0.82, 0.65, 0.57],
    ];

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[2][z];
      const n = list.length;
      if (n === 0) continue;

      const bulkMesh = new THREE.InstancedMesh(bulkGeo, bulkMat, n);
      bulkMesh.name = `Rooftop_ElevatorBulkheads_${DISTRICT_ZONES[z]}`;
      bulkMesh.castShadow = true;
      bulkMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        bulkMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx);
        const pal = palettes[Math.floor(h * palettes.length) % palettes.length];
        tint.setRGB(pal[0], pal[1], pal[2]);
        bulkMesh.setColorAt(i, tint);
      }

      finalizeInstancedCluster(bulkMesh, 3.5);
      group.add(bulkMesh);
      allClusterMeshes.push(bulkMesh);
    }
  }

  // ---- Kind 3: Tall Building Roof Spires & Broadcast Antennas ----
  let beaconMat = null;
  if (kindTotals[3] > 0) {
    const { mastGeo, beaconGeo } = createSpireGeometries();
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.25,
    });
    beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff3b28,
      emissive: new THREE.Color(0xff1e14),
      emissiveIntensity: 0.3,
      roughness: 0.24,
      metalness: 0.1,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[3][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const mastMesh = new THREE.InstancedMesh(mastGeo, mastMat, n);
      const beaconMesh = new THREE.InstancedMesh(beaconGeo, beaconMat, n);
      mastMesh.name = `Rooftop_RoofSpires_${zName}`;
      beaconMesh.name = `Rooftop_AviationBeacons_${zName}`;
      mastMesh.castShadow = false;
      mastMesh.receiveShadow = true;
      beaconMesh.castShadow = false;
      beaconMesh.receiveShadow = false;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mastMesh.setMatrixAt(i, dummy.matrix);
        beaconMesh.setMatrixAt(i, dummy.matrix);
      }

      finalizeInstancedCluster(mastMesh, 6.0);
      finalizeInstancedCluster(beaconMesh, 6.0);
      group.add(mastMesh, beaconMesh);
      allClusterMeshes.push(mastMesh, beaconMesh);
    }
  }

  // ---- Kind 4: Rooftop Sky Gardens / Terrace Planters ----
  if (kindTotals[4] > 0) {
    const { planterGeo, foliageGeo } = createSkyGardenGeometries();
    const planterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0.55,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[4][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const planterMesh = new THREE.InstancedMesh(planterGeo, planterMat, n);
      const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, n);
      planterMesh.name = `Rooftop_SkyGardens_Planters_${zName}`;
      foliageMesh.name = `Rooftop_SkyGardens_Foliage_${zName}`;
      planterMesh.castShadow = false;
      planterMesh.receiveShadow = true;
      foliageMesh.castShadow = false;
      foliageMesh.receiveShadow = true;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        const h1 = hash01(p.x, p.z, p.idx);
        const h2 = hash01(p.z, p.x, p.idx + 73);
        const h3 = hash01(p.x + 19, p.z - 43, p.idx + 149);

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        planterMesh.setMatrixAt(i, dummy.matrix);
        foliageMesh.setMatrixAt(i, dummy.matrix);

        const sv = 0.94 + h2 * 0.10;
        tint.setRGB(sv, sv * 0.99, sv * 0.96);
        planterMesh.setColorAt(i, tint);

        const hue = 0.235 + h1 * 0.095;
        const sat = 0.44 + h2 * 0.16;
        const lit = 0.32 + h3 * 0.14;
        tint.setHSL(hue, sat, lit);
        foliageMesh.setColorAt(i, tint);
      }

      finalizeInstancedCluster(planterMesh, 3.0);
      finalizeInstancedCluster(foliageMesh, 3.0);
      group.add(planterMesh, foliageMesh);
      allClusterMeshes.push(planterMesh, foliageMesh);
      highAltHideMeshes.push(planterMesh, foliageMesh);
    }
  }

  // ---- Kind 5: Architectural Glass Atrium Skylights ----
  let skylightGlassMat = null;
  const skylightDayCol = new THREE.Color(0x82b8e2);
  const skylightNightCol = new THREE.Color(0xffd28c);
  if (kindTotals[5] > 0) {
    const { frameGeo, glassGeo } = createSkylightGeometries();
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.30,
    });
    skylightGlassMat = new THREE.MeshStandardMaterial({
      color: skylightDayCol.clone(),
      vertexColors: true,
      roughness: 0.08,
      metalness: 0.62,
      envMapIntensity: 1.75,
      emissive: new THREE.Color(0xffb34e),
      emissiveIntensity: 0.0,
    });

    for (let z = 0; z < DISTRICT_ZONES.length; z++) {
      const list = buckets[5][z];
      const n = list.length;
      if (n === 0) continue;

      const zName = DISTRICT_ZONES[z];
      const frameMesh = new THREE.InstancedMesh(frameGeo, frameMat, n);
      const glassMesh = new THREE.InstancedMesh(glassGeo, skylightGlassMat, n);
      frameMesh.name = `Rooftop_Skylights_Frame_${zName}`;
      glassMesh.name = `Rooftop_Skylights_Glass_${zName}`;
      frameMesh.castShadow = false;
      frameMesh.receiveShadow = true;
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = false;

      for (let i = 0; i < n; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        frameMesh.setMatrixAt(i, dummy.matrix);
        glassMesh.setMatrixAt(i, dummy.matrix);

        const h = hash01(p.x, p.z, p.idx + 31);
        tint.setRGB(0.90 + h * 0.14, 0.95 + h * 0.09, 0.99 + h * 0.05);
        glassMesh.setColorAt(i, tint);
      }

      finalizeInstancedCluster(frameMesh, 3.0);
      finalizeInstancedCluster(glassMesh, 3.0);
      group.add(frameMesh, glassMesh);
      allClusterMeshes.push(frameMesh, glassMesh);
      highAltHideMeshes.push(frameMesh, glassMesh);
    }
  }

  let lastHideHighAlt = false;
  const highAltHideSet = new Set(highAltHideMeshes);

  function update(time, nightFactor, cameraPos = null, focusPos = null, maxCullDist = Infinity) {
    const nf = THREE.MathUtils.clamp(nightFactor || 0, 0, 1);
    const t = Number.isFinite(time) ? time : 0;

    // Altitude-adaptive LOD: keep iconic water towers, HVAC, bulkheads & spires visible at all heights;
    // hide tiny rooftop sky-gardens & skylights above 950m overview altitude (0 GPU cost when sub-pixel!)
    const alt = cameraPos && Number.isFinite(cameraPos.y) ? cameraPos.y : 0;
    const hideHighAlt = alt > 950;
    lastHideHighAlt = hideHighAlt;

    const ref = focusPos || cameraPos;
    const hasRef = Boolean(ref && Number.isFinite(ref.x) && Number.isFinite(ref.z));
    const useDistCull =
      hasRef && (Number.isFinite(maxCullDist) || (alt > 0 && alt < 360));
    const effMaxDist = Number.isFinite(maxCullDist)
      ? maxCullDist
      : alt < 180
        ? 1600
        : 3200;
    const effMaxDistSq = effMaxDist * effMaxDist;

    for (let i = 0; i < allClusterMeshes.length; i++) {
      const mesh = allClusterMeshes[i];
      if (!mesh) continue;
      let vis = !(hideHighAlt && highAltHideSet.has(mesh));
      if (vis && useDistCull) {
        const bb = mesh.userData?.bboxXZ;
        if (bb) {
          let minX, maxX, minZ, maxZ;
          if ((Array.isArray(bb) || ArrayBuffer.isView(bb)) && bb.length >= 4) {
            minX = bb[0];
            minZ = bb[1];
            maxX = bb[2];
            maxZ = bb[3];
          } else {
            minX = bb.minX;
            maxX = bb.maxX;
            minZ = bb.minZ;
            maxZ = bb.maxZ;
          }
          if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minZ) && Number.isFinite(maxZ)) {
            const dx = ref.x < minX ? minX - ref.x : ref.x > maxX ? ref.x - maxX : 0.0;
            const dz = ref.z < minZ ? minZ - ref.z : ref.z > maxZ ? ref.z - maxZ : 0.0;
            vis = dx * dx + dz * dz <= effMaxDistSq;
          }
        }
      }
      if (mesh.visible !== vis) mesh.visible = vis;
    }

    if (beaconMat) {
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.3);
      beaconMat.emissiveIntensity = 0.22 + nf * 2.8 * pulse;
    }
    if (skylightGlassMat && !hideHighAlt) {
      skylightGlassMat.color.copy(skylightDayCol).lerp(skylightNightCol, nf * 0.72);
      skylightGlassMat.emissiveIntensity = Math.pow(nf, 1.1) * 1.48;
    }
  }

  // Footprint-based hiding & restore for waist-cut / collapsed / toppling buildings
  const hiddenByBin = new Map(); // String(bin) -> Array<{ mesh, idx, origMat: Float32Array(16) }>
  const hiddenKeySet = new Set(); // `${mesh.uuid}:${idx}` prevents repeat calls from overwriting backups

  function hidePropsInFootprint(
    bin,
    cx,
    cz,
    halfW,
    halfD,
    cosRot = 1,
    sinRot = 0,
    pad = 2.5,
    minY = -Infinity
  ) {
    if (
      bin == null ||
      !Number.isFinite(cx) ||
      !Number.isFinite(cz) ||
      !Number.isFinite(halfW) ||
      !Number.isFinite(halfD)
    ) {
      return { hiddenCount: 0 };
    }
    const binKey = String(bin);
    const cR = Number.isFinite(cosRot) ? cosRot : 1;
    const sR = Number.isFinite(sinRot) ? sinRot : 0;
    const effPad = Number.isFinite(pad) ? Math.max(0, pad) : 2.5;
    const effHalfW = Math.max(0, halfW) + effPad;
    const effHalfD = Math.max(0, halfD) + effPad;
    const effMinY = typeof minY === "number" && !Number.isNaN(minY) ? minY : -Infinity;
    const maxR = Math.hypot(effHalfW, effHalfD);

    let binEntries = hiddenByBin.get(binKey) || null;
    let hiddenCount = 0;

    for (let m = 0; m < allClusterMeshes.length; m++) {
      const mesh = allClusterMeshes[m];
      if (!mesh || !mesh.isInstancedMesh || !mesh.instanceMatrix || !mesh.instanceMatrix.array) {
        continue;
      }

      const bb = mesh.userData?.bboxXZ;
      if (bb) {
        let minX, maxX, minZ, maxZ;
        if ((Array.isArray(bb) || ArrayBuffer.isView(bb)) && bb.length >= 4) {
          minX = bb[0];
          minZ = bb[1];
          maxX = bb[2];
          maxZ = bb[3];
        } else if (typeof bb === "object") {
          minX = bb.minX;
          maxX = bb.maxX;
          minZ = bb.minZ;
          maxZ = bb.maxZ;
        }
        if (
          Number.isFinite(minX) &&
          Number.isFinite(maxX) &&
          Number.isFinite(minZ) &&
          Number.isFinite(maxZ) &&
          minX <= maxX &&
          minZ <= maxZ &&
          (cx + maxR < minX || cx - maxR > maxX || cz + maxR < minZ || cz - maxR > maxZ)
        ) {
          continue;
        }
      }

      const arr = mesh.instanceMatrix.array;
      const instCount = mesh.count | 0;
      let dirty = false;

      for (let i = 0; i < instCount; i++) {
        const o = i * 16;
        if (o + 16 > arr.length) break;
        const px = arr[o + 12];
        const py = arr[o + 13];
        const pz = arr[o + 14];
        if (py < effMinY || py < -5000) continue;

        const dx = px - cx;
        const dz = pz - cz;
        const lx = dx * cR + dz * sR;
        const lz = -dx * sR + dz * cR;
        if (Math.abs(lx) <= effHalfW && Math.abs(lz) <= effHalfD) {
          const key = `${mesh.uuid}:${i}`;
          if (!hiddenKeySet.has(key)) {
            hiddenKeySet.add(key);
            const origMat = new Float32Array(16);
            origMat.set(arr.subarray(o, o + 16));
            if (!binEntries) {
              binEntries = [];
              hiddenByBin.set(binKey, binEntries);
            }
            binEntries.push({ mesh, idx: i, origMat });
          }

          arr[o] = 0;
          arr[o + 1] = 0;
          arr[o + 2] = 0;
          arr[o + 3] = 0;
          arr[o + 4] = 0;
          arr[o + 5] = 0;
          arr[o + 6] = 0;
          arr[o + 7] = 0;
          arr[o + 8] = 0;
          arr[o + 9] = 0;
          arr[o + 10] = 0;
          arr[o + 11] = 0;
          arr[o + 12] = 0;
          arr[o + 13] = -9999;
          arr[o + 14] = 0;
          arr[o + 15] = 1;
          dirty = true;
          hiddenCount++;
        }
      }

      if (dirty) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    }

    return { hiddenCount };
  }

  function restorePropsInFootprint(bin) {
    if (bin == null) return { restoredCount: 0 };
    const binKey = String(bin);
    const entries = hiddenByBin.get(binKey);
    if (!entries || entries.length === 0) {
      hiddenByBin.delete(binKey);
      return { restoredCount: 0 };
    }

    const touched = new Set();
    let restoredCount = 0;
    for (let i = 0; i < entries.length; i++) {
      const { mesh, idx, origMat } = entries[i];
      if (!mesh) continue;
      hiddenKeySet.delete(`${mesh.uuid}:${idx}`);
      const arr = mesh.instanceMatrix?.array;
      const o = idx * 16;
      if (arr && o + 16 <= arr.length) {
        arr.set(origMat, o);
        touched.add(mesh);
        restoredCount++;
      }
    }
    hiddenByBin.delete(binKey);
    for (const mesh of touched) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    return { restoredCount };
  }

  function restoreAllHiddenProps() {
    if (hiddenByBin.size === 0) {
      hiddenKeySet.clear();
      return { restoredCount: 0 };
    }

    const touched = new Set();
    let restoredCount = 0;
    for (const entries of hiddenByBin.values()) {
      for (let i = 0; i < entries.length; i++) {
        const { mesh, idx, origMat } = entries[i];
        if (!mesh) continue;
        const arr = mesh.instanceMatrix?.array;
        const o = idx * 16;
        if (arr && o + 16 <= arr.length) {
          arr.set(origMat, o);
          touched.add(mesh);
          restoredCount++;
        }
      }
    }
    hiddenByBin.clear();
    hiddenKeySet.clear();
    for (const mesh of touched) {
      mesh.instanceMatrix.needsUpdate = true;
    }
    return { restoredCount };
  }

  return {
    group,
    count,
    update,
    hidePropsInFootprint,
    restorePropsInFootprint,
    restoreAllHiddenProps,
    getHiddenPropCount: () => hiddenKeySet.size,
    _getDebug() {
      return {
        zoneNames: DISTRICT_ZONES,
        meshCount: allClusterMeshes.length,
        meshes: allClusterMeshes,
        highAltHideCount: highAltHideMeshes.length,
      };
    },
  };
}
