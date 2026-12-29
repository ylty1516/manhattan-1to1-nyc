import * as THREE from "three";

/**
 * True 3D Sunken Road Crater System (ported directly from `crater.gd`)
 * ----------------------------------------------------------------------------
 * - Cuts exact inner disc out of `roads.bin` & `road_markings.bin` via `uRoadCraters[24]`
 *   while leaving elevated viaducts/bridges untouched (vertical band check `abs(y - c.y) < 3.5m`).
 * - Builds 36-spoke jagged rocky soil bowl, upturned fractured asphalt slabs,
 *   12 radiating surface cracks, and 88 scattered rubble/paving chunks with flat normals.
 * - Exposes fast `sampleCraterAt(x, z)` for vehicle suspension dip/jolt & speed damping,
 *   plus `clearCraterAt(x, z, r)` and `restoreAll()` engineer/QA hooks.
 */

const MAX_CRATERS = 24;
const SLICES = 36;
const ROAD_ELEV_OFFSET = 0.28;

const ROCK_PALETTE = [0x484340, 0x554d43, 0x292927, 0x645747];
const PAVING_PALETTE = [0x393938, 0x4a4b49, 0x343536, 0x424344];
const SOIL_PALETTE = [0x191716, 0x29211c, 0x392e25, 0x4f4033];
const FISSURE_COL = 0x211f1f;
const SIDE_COL = 0x242628;
const RIM_BLEND_COL = 0x383534;

function makePrng(seedInit) {
  let s = seedInit >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashPos(x, z, r) {
  const ix = Math.round(x * 10) | 0;
  const iz = Math.round(z * 10) | 0;
  const ir = Math.round(r * 100) | 0;
  return (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(ir, 83492791)) >>> 0;
}

class CraterGeoBuilder {
  constructor() {
    this.pos = [];
    this.col = [];
    this._tmpC = new THREE.Color();
  }

  _pushVert(x, y, z, r, g, b) {
    this.pos.push(x, y, z);
    this.col.push(r, g, b);
  }

  tri(a, b, c, hex, shade = 1.0) {
    this._tmpC.setHex(hex);
    const r = Math.min(1, Math.max(0, this._tmpC.r * shade));
    const g = Math.min(1, Math.max(0, this._tmpC.g * shade));
    const bl = Math.min(1, Math.max(0, this._tmpC.b * shade));
    this._pushVert(a[0], a[1], a[2], r, g, bl);
    this._pushVert(b[0], b[1], b[2], r, g, bl);
    this._pushVert(c[0], c[1], c[2], r, g, bl);
  }

  quad(bl, br, tr, tl, hex, shade = 1.0) {
    this.tri(bl, br, tr, hex, shade);
    this.tri(bl, tr, tl, hex, shade);
  }

  addBox(cx, cy, cz, sx, sy, sz, hex, rx, ry, rz) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const cxA = Math.cos(rx), sxA = Math.sin(rx);
    const cyA = Math.cos(ry), syA = Math.sin(ry);
    const czA = Math.cos(rz), szA = Math.sin(rz);

    const xf = (lx, ly, lz) => {
      // XYZ euler
      const y1 = ly * cxA - lz * sxA;
      const z1 = ly * sxA + lz * cxA;
      const x2 = lx * cyA + z1 * syA;
      const z2 = -lx * syA + z1 * cyA;
      const x3 = x2 * czA - y1 * szA;
      const y3 = x2 * szA + y1 * czA;
      return [cx + x3, cy + y3, cz + z2];
    };

    const p000 = xf(-hx, -hy, -hz);
    const p100 = xf(hx, -hy, -hz);
    const p110 = xf(hx, hy, -hz);
    const p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz);
    const p101 = xf(hx, -hy, hz);
    const p111 = xf(hx, hy, hz);
    const p011 = xf(-hx, hy, hz);

    this.quad(p011, p111, p110, p010, hex, 1.04); // top
    this.quad(p000, p100, p101, p001, hex, 0.55); // bottom
    this.quad(p001, p101, p111, p011, hex, 0.88); // front
    this.quad(p100, p000, p010, p110, hex, 0.72); // back
    this.quad(p101, p100, p110, p111, hex, 0.80); // right
    this.quad(p000, p001, p011, p010, hex, 0.76); // left
  }

  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function buildCraterGeometry(cx, cz, radius) {
  const rng = makePrng(hashPos(cx, cz, radius));
  const vary = (amt) => 1.0 + (rng() * 2.0 - 1.0) * amt;
  const range = (lo, hi) => lo + rng() * (hi - lo);

  const g = new CraterGeoBuilder();
  const r = Math.max(1.6, radius);
  const depth = Math.min(1.38, r * 0.34);

  const spokes = [];
  for (let i = 0; i < SLICES; i++) {
    const angle = (Math.PI * 2.0 * (i + range(-0.28, 0.28))) / SLICES;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const vLip = vary(0.091);
    const lipY = range(0.058, 0.135) * r;
    const lip = [dx * r * 0.875 * vLip, lipY, dz * r * 0.875 * vLip];
    const vFall = vary(0.04);
    const fall = [dx * r * 1.08 * vFall, 0.045, dz * r * 1.08 * vFall];
    const d0 = r * 0.21 * vary(0.18);
    const d1 = r * 0.45 * vary(0.12);
    const d2 = r * 0.64 * vary(0.09);
    const d6 = r * 1.30 * vary(0.094);
    spokes.push([
      [dx * d0, -depth * vary(0.09), dz * d0],
      [dx * d1, -depth * 0.82 * vary(0.14), dz * d1],
      [dx * d2, -depth * 0.47 * vary(0.21), dz * d2],
      [lip[0], lip[1] - Math.min(0.29, r * 0.085), lip[2]],
      lip,
      fall,
      [dx * d6, -0.075, dz * d6],
    ]);
  }

  const centre = [0, -depth * 1.13, 0];

  for (let i = 0; i < SLICES; i++) {
    const a = spokes[i];
    const b = spokes[(i + 1) % SLICES];

    // Crater floor
    g.tri(centre, b[0], a[0], SOIL_PALETTE[0], vary(0.15));

    // 3 sloped rocky earth strata with deliberate flat facets
    for (let layer = 0; layer < 3; layer++) {
      const hex = SOIL_PALETTE[layer + 1];
      const sh = vary(0.22);
      g.tri(a[layer], b[layer], b[layer + 1], hex, sh);
      g.tri(a[layer], b[layer + 1], a[layer + 1], hex, sh * vary(0.15));
    }

    // Inner broken rock rim + upturned paving collar bridging smoothly beneath intact asphalt
    g.quad(a[3], b[3], b[4], a[4], ROCK_PALETTE[i % 4], 0.78);
    g.quad(a[4], b[4], b[5], a[5], PAVING_PALETTE[(i * 3) % 4], 0.72);
    g.quad(a[5], b[5], b[6], a[6], RIM_BLEND_COL, vary(0.13));

    // Sheared uplifted asphalt plates
    if (i % 5 !== 2) {
      const split = range(0.07, 0.25);
      const baseL = lerp3(a[4], b[4], split);
      const tl = [baseL[0], baseL[1] + range(0.05, 0.24), baseL[2]];
      const tr = [b[4][0], b[4][1] + range(0.05, 0.23), b[4][2]];
      const al0 = lerp3(a[5], b[5], split);
      const al = [al0[0], al0[1] + 0.015, al0[2]];
      const ar = [b[5][0], b[5][1] + 0.016, b[5][2]];

      g.quad(tl, tr, ar, al, PAVING_PALETTE[i % 4], 1.0);
      g.quad(baseL, b[4], tr, tl, SIDE_COL, 0.92);
      g.quad(tl, al, [al[0], al[1] - 0.09, al[2]], [tl[0], tl[1] - 0.20, tl[2]], SIDE_COL, 0.84);
      g.quad(ar, tr, [tr[0], tr[1] - 0.20, tr[2]], [ar[0], ar[1] - 0.09, ar[2]], SIDE_COL, 0.84);
    }

    // 12 jagged black radial surface fissures radiating across intact roadbed
    if (i % 3 === 0) {
      let hx = a[5][0];
      let hy = 0.036;
      let hz = a[5][2];
      const fLen = Math.hypot(hx, hz) || 1.0;
      const fx = hx / fLen;
      const fz = hz / fLen;
      const lx = -fz;
      const lz = fx;
      for (let j = 0; j < 5; j++) {
        const tW = r * (0.016 - 0.0025 * j);
        const stepFwd = r * range(0.05, 0.16);
        const stepLat = r * range(-0.08, 0.08);
        const tx = hx + fx * stepFwd + lx * stepLat;
        const tz = hz + fz * stepFwd + lz * stepLat;
        g.quad(
          [hx + lx * tW, hy, hz + lz * tW],
          [tx + lx * tW * 0.68, hy, tz + lz * tW * 0.68],
          [tx - lx * tW * 0.68, hy, tz - lz * tW * 0.68],
          [hx - lx * tW, hy, hz - lz * tW],
          FISSURE_COL,
          1.0
        );
        hx = tx;
        hz = tz;
      }
    }
  }

  // 88 uneven scattered rock & broken paving fragments inside bowl and outside lip
  for (let i = 0; i < 88; i++) {
    const angle = rng() * Math.PI * 2.0;
    let dist = r * (1.04 + Math.pow(rng(), 2.25) * 0.85);
    const sz = (0.042 + 0.090 * rng() * rng()) * (r * r) / Math.max(dist * 1.13, 0.5);
    const h = sz * range(0.24, 0.68);
    let y = h * 0.29 + 0.018;
    if (i % 4 === 0) {
      dist = r * range(0.12, 0.70);
      y = -depth * (1.04 - 1.04 * Math.pow(dist / r, 1.37)) + h * 0.4;
    }
    g.addBox(
      Math.cos(angle) * dist,
      y,
      Math.sin(angle) * dist,
      sz,
      h,
      sz * range(0.42, 1.28),
      ROCK_PALETTE[i % 4],
      range(-0.42, 0.42),
      rng() * Math.PI * 2.0,
      0.28 * vary(0.5)
    );
  }

  return g.toGeometry();
}

export function createRoadCraterSystem({ sampleTerrain, roadMat, roadMarkingsMat } = {}) {
  const group = new THREE.Group();
  group.name = "NYC_RoadCraters_3D";

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.04,
    side: THREE.FrontSide,
    envMapIntensity: 0.65,
  });

  const craters = [];
  let nextId = 1;
  const targetMats = [roadMat, roadMarkingsMat].filter(Boolean);

  function syncShaderUniforms() {
    const n = Math.min(MAX_CRATERS, craters.length);
    for (let mi = 0; mi < targetMats.length; mi++) {
      const u = targetMats[mi]?.userData?.uniforms;
      if (!u) continue;
      if (u.uRoadCraterCount) u.uRoadCraterCount.value = n;
      if (Array.isArray(u.uRoadCraters?.value)) {
        const arr = u.uRoadCraters.value;
        for (let i = 0; i < MAX_CRATERS; i++) {
          if (i < n) {
            const c = craters[i];
            arr[i].set(c.x, c.y, c.z, c.radius);
          } else {
            arr[i].set(0, -9999, 0, 0);
          }
        }
      }
    }
  }

  function addCrater(x, z, radius = 3.6) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const r = Math.max(1.8, Math.min(6.5, Number(radius) || 3.6));

    // Skip near-duplicate overlapping crater on exact same spot
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i];
      if (Math.hypot(x - c.x, z - c.z) < Math.min(r, c.radius) * 0.65) {
        return { id: c.id, x: c.x, y: c.y, z: c.z, radius: c.radius, depth: c.depth, reused: true };
      }
    }

    if (craters.length >= MAX_CRATERS) {
      const oldest = craters.shift();
      if (oldest) {
        group.remove(oldest.mesh);
        oldest.geo.dispose();
      }
    }

    const baseY = (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 0) + ROAD_ELEV_OFFSET;
    const geo = buildCraterGeometry(x, z, r);
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = `RoadCrater_${nextId}`;
    mesh.position.set(x, baseY, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    group.add(mesh);

    const rec = {
      id: nextId++,
      x,
      y: baseY,
      z,
      radius: r,
      depth: Math.min(1.38, r * 0.34),
      geo,
      mesh,
    };
    craters.push(rec);
    syncShaderUniforms();
    return { id: rec.id, x: rec.x, y: rec.y, z: rec.z, radius: rec.radius, depth: rec.depth, reused: false };
  }

  function sampleCraterAt(x, z) {
    for (let i = craters.length - 1; i >= 0; i--) {
      const c = craters[i];
      const dx = x - c.x;
      const dz = z - c.z;
      const d2 = dx * dx + dz * dz;
      const outer = c.radius * 1.25;
      if (d2 >= outer * outer) continue;
      const d = Math.sqrt(d2);
      const u = d / Math.max(c.radius, 0.5);
      if (u < 0.88) {
        const bowl = Math.max(0, 1.0 - Math.pow(u / 0.88, 1.65));
        return {
          inCrater: true,
          depthOffset: -c.depth * bowl * 0.82,
          rimBump: 0.0,
          slowdown: 0.56 + 0.16 * u,
        };
      }
      const rim = Math.max(0, 1.0 - Math.abs(u - 1.02) / 0.24);
      return {
        inCrater: true,
        depthOffset: 0.0,
        rimBump: rim * 0.24,
        slowdown: 0.78,
      };
    }
    return { inCrater: false, depthOffset: 0.0, rimBump: 0.0, slowdown: 1.0 };
  }

  function clearCraterAt(x, z, radius = 10.0) {
    let removed = 0;
    const r2 = radius * radius;
    for (let i = craters.length - 1; i >= 0; i--) {
      const c = craters[i];
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz <= r2) {
        group.remove(c.mesh);
        c.geo.dispose();
        craters.splice(i, 1);
        removed++;
      }
    }
    if (removed > 0) syncShaderUniforms();
    return removed;
  }

  function restoreAll() {
    while (craters.length > 0) {
      const c = craters.pop();
      group.remove(c.mesh);
      c.geo.dispose();
    }
    syncShaderUniforms();
  }

  function getCraters() {
    return craters.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z,
      radius: c.radius,
      depth: c.depth,
    }));
  }

  function dispose() {
    restoreAll();
    sharedMat.dispose();
  }

  return {
    group,
    addCrater,
    sampleCraterAt,
    clearCraterAt,
    restoreAll,
    getCraters,
    dispose,
  };
}

export default createRoadCraterSystem;
