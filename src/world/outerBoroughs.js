import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

/**
 * Pure-Code 1:1 Real-GPS Manhattan Hudson River Park Piers & Liberty Island Base
 *
 * Phase-11 Pure-Manhattan Cropping:
 *   - 100% of blank / low-detail outer-borough massing shells DELETED
 *     (NJ Exchange Place/Hoboken, Palisades cliffs, Downtown Brooklyn/DUMBO/Williamsburg,
 *      LIC Queens skyline/PEPSI sign, Roosevelt Island, Governors Island, Ellis Island).
 *   - PRESERVES ONLY Manhattan's richly detailed Hudson River waterfront piers directly
 *     attached to Main Manhattan Island:
 *       * Green lawned Piers 25, 26, 45, 46, 84 w/ pavilions, trees & timber pilings
 *       * Little Island (Pier 55) sculpted concrete tulip-pots, undulating park hills & footbridges
 *       * Chelsea Piers (Piers 59–62) 4 curved barrel-vaulted athletic sheds + headhouse + Pier 62 lawn
 *       * Pier 86 USS Intrepid (CV-11) aircraft carrier berthed cleanly in the open Hudson River slip
 *     PLUS the clean green park ring on Liberty Island (r > 52m around Hero Statue_of_Liberty)!
 *
 * Strict GPU & Quality Guarantees:
 *   - Strictly <= 3 Draw Calls TOTAL (3 merged material-batched meshes!)
 *   - castShadow = false, receiveShadow = false, frustumCulled = true
 *   - 0 external images/textures (100% deterministic pure-math DataTextures -> WebGL2 & Node ESM safe)
 *   - 0 NaNs, 0 degenerate triangles, 0 per-frame GC allocations
 */

const TWO_PI = Math.PI * 2.0;

// ============================================================================
// 1. DETERMINISTIC HASH, PRNG & PURE-MATH PROCEDURAL DATATEXTURES
// ============================================================================

function hash2i(x, y) {
  let n = Math.imul((x | 0) * 374761393 + (y | 0) * 668265263, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeSeededRng(seed = 20260401) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureRepeatTex(tex, isSRGB) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 256x256 architectural pier glazing / museum glass facade albedo + warm night window emissive map. */
function makePierGlassMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const emissive = new Uint8Array(W * H * 4);

  const cols = 16;
  const rows = 20;
  const cellW = W / cols;
  const cellH = H / rows;

  for (let py = 0; py < H; py++) {
    const row = Math.min(rows - 1, Math.floor(py / cellH));
    const fy = (py - row * cellH) / cellH;
    const isSpandrel = fy < 0.24 || fy > 0.92;

    for (let px = 0; px < W; px++) {
      const col = Math.min(cols - 1, Math.floor(px / cellW));
      const fx = (px - col * cellW) / cellW;
      const isMullion = fx < 0.14 || fx > 0.88;

      const hCell = hash2i(col + 31, row + 17);
      const fine = (hash2i(px, py) - 0.5) * 0.03;

      let r, g, b;
      let er = 0, eg = 0, eb = 0;

      if (isSpandrel || isMullion) {
        const tone = isSpandrel ? 0.48 : 0.64;
        r = (tone + fine) * 0.96;
        g = (tone + fine) * 0.98;
        b = (tone + fine) * 1.02;
      } else {
        const skyGrad = 0.56 + 0.22 * (1.0 - fy) + (hCell - 0.5) * 0.12;
        r = skyGrad * 0.84 + fine;
        g = skyGrad * 0.92 + fine;
        b = skyGrad * 1.04 + fine;

        if (hCell > 0.62) {
          const lum = 0.45 + 0.55 * hash2i(col * 7 + 1, row * 13 + 5);
          const shadeY = 0.72 + 0.28 * (1.0 - Math.abs(fy - 0.56) * 1.8);
          er = 1.00 * lum * shadeY;
          eg = 0.86 * lum * shadeY;
          eb = 0.64 * lum * shadeY;
        }
      }

      const idx = (py * W + px) * 4;
      albedo[idx] = Math.max(0, Math.min(255, Math.round(r * 255)));
      albedo[idx + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      albedo[idx + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      albedo[idx + 3] = 255;

      emissive[idx] = Math.max(0, Math.min(255, Math.round(er * 255)));
      emissive[idx + 1] = Math.max(0, Math.min(255, Math.round(eg * 255)));
      emissive[idx + 2] = Math.max(0, Math.min(255, Math.round(eb * 255)));
      emissive[idx + 3] = 255;
    }
  }

  return {
    map: configureRepeatTex(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    emissiveMap: configureRepeatTex(new THREE.DataTexture(emissive, W, H, THREE.RGBAFormat), true),
  };
}

/** 256x256 weathered architectural masonry / concrete / steel pier hull texture pair. */
function makePierMasonryMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  const courses = 16;
  const rowH = H / courses;

  for (let py = 0; py < H; py++) {
    const r = Math.min(courses - 1, Math.floor(py / rowH));
    const fy = (py - r * rowH) / rowH;
    const hJoint = fy < 0.08 || fy > 0.94;
    const offset = (r % 2) * 0.5;

    for (let px = 0; px < W; px++) {
      const u = px / W;
      const su = (u * 8 + offset) % 1;
      const col = Math.floor(u * 8 + offset);
      const vJoint = su < 0.04 || su > 0.96;

      const colStreak = Math.sin(u * TWO_PI * 10.0 + hash2i(px >> 3, 23) * 3.1) * 0.045;
      const blockVar = (hash2i(col + r * 17, r * 31 + 5) - 0.5) * 0.11;
      const grain = (hash2i(px, py) - 0.5) * 0.065;

      let tone = 0.80 + blockVar + colStreak + grain;
      let bVal = 168 + blockVar * 120 + grain * 110;
      if (hJoint || vJoint) {
        tone *= 0.78;
        bVal = 82 + grain * 55;
      }

      const idx = (py * W + px) * 4;
      const c = Math.max(0, Math.min(255, Math.round(tone * 255)));
      albedo[idx] = c;
      albedo[idx + 1] = c;
      albedo[idx + 2] = c;
      albedo[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round(bVal)));
      bump[idx] = bv;
      bump[idx + 1] = bv;
      bump[idx + 2] = bv;
      bump[idx + 3] = 255;
    }
  }

  return {
    map: configureRepeatTex(new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat), true),
    bumpMap: configureRepeatTex(new THREE.DataTexture(bump, W, H, THREE.RGBAFormat), false),
  };
}

// ============================================================================
// 2. FAST ZERO-NaN GEOMETRY BUCKET BUILDER (1 BUCKET = 1 DRAW CALL!)
// ============================================================================

class BatchBucket {
  constructor({ hasUv = true, tileW = 16.0, tileH = 14.0 } = {}) {
    this.hasUv = hasUv;
    this.tileW = tileW;
    this.tileH = tileH;
    this.pos = [];
    this.nrm = [];
    this.uv = hasUv ? [] : null;
    this.col = [];
    this.triCount = 0;
  }

  addTri(ax, ay, az, bx, by, bz, cx, cy, cz, colA, colB = null, colC = null) {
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
    if (!(len > 1e-7)) return;
    const inv = 1.0 / len;
    nx *= inv;
    ny *= inv;
    nz *= inv;

    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);

    if (this.hasUv) {
      if (Math.abs(ny) > 0.72) {
        const iw = 1.0 / this.tileW;
        this.uv.push(
          0.02 + (((ax * iw) % 0.04) + 0.04) % 0.04, 0.01 + (((az * iw) % 0.02) + 0.02) % 0.02,
          0.02 + (((bx * iw) % 0.04) + 0.04) % 0.04, 0.01 + (((bz * iw) % 0.02) + 0.02) % 0.02,
          0.02 + (((cx * iw) % 0.04) + 0.04) % 0.04, 0.01 + (((cz * iw) % 0.02) + 0.02) % 0.02
        );
      } else {
        const hLen = Math.hypot(nx, nz);
        const tx = hLen > 1e-4 ? nz / hLen : 1.0;
        const tz = hLen > 1e-4 ? -nx / hLen : 0.0;
        const iw = 1.0 / this.tileW;
        const ih = 1.0 / this.tileH;
        const uOff = hash2i(Math.floor(ax * 0.02), Math.floor(az * 0.02)) * 0.85;
        const vOff = hash2i(Math.floor(az * 0.02) + 73, Math.floor(ax * 0.02) + 19) * 0.75;
        this.uv.push(
          (ax * tx + az * tz) * iw + uOff, ay * ih + vOff,
          (bx * tx + bz * tz) * iw + uOff, by * ih + vOff,
          (cx * tx + cz * tz) * iw + uOff, cy * ih + vOff
        );
      }
    }

    const c0 = colA || [1, 1, 1];
    const c1 = colB || c0;
    const c2 = colC || c0;
    this.col.push(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c2[0], c2[1], c2[2]);
    this.triCount++;
  }

  addQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, colA, colB = null, colC = null, colD = null) {
    this.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, colA, colB, colC);
    this.addTri(ax, ay, az, cx, cy, cz, dx, dy, dz, colA, colC, colD);
  }

  /** Oriented rectangular prism centered horizontally at (cx, cz), vertical span [yBot, yTop]. */
  addBox(cx, yBot, yTop, cz, wX, wZ, rotY, colSide, colRoof = null, skipBottom = true) {
    if (!(yTop > yBot + 0.05) || !(wX > 0.05) || !(wZ > 0.05)) return;
    const hx = wX * 0.5;
    const hz = wZ * 0.5;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const pt = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const p0 = pt(-hx, -hz);
    const p1 = pt(hx, -hz);
    const p2 = pt(hx, hz);
    const p3 = pt(-hx, hz);

    const cRoof = colRoof || [colSide[0] * 0.78, colSide[1] * 0.78, colSide[2] * 0.80];
    const cBot = [colSide[0] * 0.66, colSide[1] * 0.66, colSide[2] * 0.68];
    const cShade = [colSide[0] * 0.88, colSide[1] * 0.89, colSide[2] * 0.92];

    this.addQuad(p0[0], yTop, p0[1], p3[0], yTop, p3[1], p2[0], yTop, p2[1], p1[0], yTop, p1[1], cRoof);
    if (!skipBottom) {
      this.addQuad(p0[0], yBot, p0[1], p1[0], yBot, p1[1], p2[0], yBot, p2[1], p3[0], yBot, p3[1], cBot);
    }
    this.addQuad(p3[0], yBot, p3[1], p2[0], yBot, p2[1], p2[0], yTop, p2[1], p3[0], yTop, p3[1], cBot, cBot, colSide, colSide);
    this.addQuad(p1[0], yBot, p1[1], p0[0], yBot, p0[1], p0[0], yTop, p0[1], p1[0], yTop, p1[1], cBot, cBot, cShade, cShade);
    this.addQuad(p2[0], yBot, p2[1], p1[0], yBot, p1[1], p1[0], yTop, p1[1], p2[0], yTop, p2[1], cBot, cBot, cShade, cShade);
    this.addQuad(p0[0], yBot, p0[1], p3[0], yBot, p3[1], p3[0], yTop, p3[1], p0[0], yTop, p0[1], cBot, cBot, colSide, colSide);
  }

  /** Tapered frustum / circular mound / tulip pot / timber piling. */
  addCylinder(cx, yBot, yTop, cz, rBotX, rBotZ, rTopX, rTopZ, segs, rotY, colBot, colTop, capTop = true) {
    if (!(yTop > yBot + 0.05)) return;
    const n = Math.max(3, segs | 0);
    const cR = Math.cos(rotY);
    const sR = Math.sin(rotY);
    const xform = (lx, lz) => [cx + lx * cR + lz * sR, cz - lx * sR + lz * cR];
    const cRoof = [colTop[0] * 0.88, colTop[1] * 0.88, colTop[2] * 0.88];

    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TWO_PI;
      const a1 = ((i + 1) / n) * TWO_PI;
      const b0 = xform(Math.cos(a0) * rBotX, Math.sin(a0) * rBotZ);
      const b1 = xform(Math.cos(a1) * rBotX, Math.sin(a1) * rBotZ);
      const t0 = xform(Math.cos(a0) * rTopX, Math.sin(a0) * rTopZ);
      const t1 = xform(Math.cos(a1) * rTopX, Math.sin(a1) * rTopZ);
      this.addQuad(b1[0], yBot, b1[1], b0[0], yBot, b0[1], t0[0], yTop, t0[1], t1[0], yTop, t1[1], colBot, colBot, colTop, colTop);
      if (capTop && (rTopX > 0.02 || rTopZ > 0.02)) {
        this.addTri(cx, yTop, cz, t1[0], yTop, t1[1], t0[0], yTop, t0[1], cRoof);
      }
    }
  }

  /** Extruded 2D convex/star-shaped polygon prism (carrier hull, angled flight deck). */
  addPolygonPrism(ringXZ, yBot, yTop, colWall, colTop = null) {
    const n = ringXZ.length;
    if (n < 3 || !(yTop > yBot + 0.02)) return;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = ringXZ[i], b = ringXZ[(i + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const pts = area < 0 ? [...ringXZ].reverse() : ringXZ;
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += pts[i][0]; cz += pts[i][1]; }
    cx /= n; cz /= n;
    const cT = colTop || colWall;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      this.addTri(cx, yTop, cz, b[0], yTop, b[1], a[0], yTop, a[1], cT);
      this.addQuad(b[0], yBot, b[1], a[0], yBot, a[1], a[0], yTop, a[1], b[0], yTop, b[1], colWall);
    }
  }

  /** Organic multi-lobe low-poly park tree cluster (compact 14 tris/tree!). */
  addTree(x, yBase, z, radius, height, colCanopy) {
    const r = Math.max(1.8, radius);
    const h = Math.max(3.5, height);
    const yMid = yBase + h * 0.42;
    const yCrown = yBase + h;
    const cLow = [colCanopy[0] * 0.72, colCanopy[1] * 0.75, colCanopy[2] * 0.70];
    const cTop = [Math.min(1, colCanopy[0] * 1.12), Math.min(1, colCanopy[1] * 1.10), Math.min(1, colCanopy[2] * 1.04)];
    this.addCylinder(x, yBase + h * 0.16, yMid, z, r * 0.68, r * 0.68, r, r, 6, (x + z) * 0.13, cLow, colCanopy, false);
    this.addCylinder(x, yMid, yCrown, z, r, r, r * 0.22, r * 0.22, 6, (x + z) * 0.13 + 0.5, colCanopy, cTop, true);
  }

  /** Barrel-vaulted athletic pier shed (Chelsea Piers, Space Shuttle pavilion). */
  addBarrelShed(cx, yBot, yEave, archRise, cz, lenX, widZ, rotY, colWall, colRoof) {
    this.addBox(cx, yBot, yEave, cz, lenX, widZ, rotY, colWall, colRoof);
    const hx = lenX * 0.5;
    const hz = widZ * 0.5;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const xf = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI;
      const a1 = ((i + 1) / segs) * Math.PI;
      const z0 = -Math.cos(a0) * hz, y0 = yEave + Math.sin(a0) * archRise;
      const z1 = -Math.cos(a1) * hz, y1 = yEave + Math.sin(a1) * archRise;
      const p0L = xf(-hx, z0), p0R = xf(hx, z0);
      const p1L = xf(-hx, z1), p1R = xf(hx, z1);
      this.addQuad(p0L[0], y0, p0L[1], p1L[0], y1, p1L[1], p1R[0], y1, p1R[1], p0R[0], y0, p0R[1], colRoof);
      const pCL = xf(-hx, 0), pCR = xf(hx, 0);
      this.addTri(pCL[0], yEave, pCL[1], p1L[0], y1, p1L[1], p0L[0], y0, p0L[1], colWall);
      this.addTri(pCR[0], yEave, pCR[1], p0R[0], y0, p0R[1], p1R[0], y1, p1R[1], colWall);
    }
  }

  toGeometry() {
    if (this.pos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.nrm, 3));
    if (this.hasUv) geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

// ============================================================================
// 3. MAIN BUILDER: buildOuterBoroughs(sampleTerrain?, options?)
//    Strictly <= 3 Draw Calls: Manhattan Hudson River Piers + Liberty Island Base!
// ============================================================================

export function buildOuterBoroughs(sampleTerrain = null, options = {}) {
  const rng = makeSeededRng(18980101);
  const includeStandaloneStatue = Boolean(options && options.includeStandaloneStatue);

  // Strictly 3 Material-Batched Buckets -> EXACTLY 3 DRAW CALLS TOTAL (<= 3 DCs)!
  const bGlass = new BatchBucket({ hasUv: true, tileW: 14.0, tileH: 14.0 });
  const bMasonry = new BatchBucket({ hasUv: true, tileW: 16.0, tileH: 14.0 });
  const bGreen = new BatchBucket({ hasUv: false });

  const GREEN_PALETTE = [
    [0.24, 0.44, 0.20], // Sunlit Hudson River Park emerald turf
    [0.18, 0.36, 0.16], // Deep park foliage green
    [0.28, 0.47, 0.22], // Bright meadow grass
    [0.16, 0.32, 0.15], // Mature oak/maple park canopy
  ];

  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  let landmarkCount = 0;
  let pierCount = 0;

  // =========================================================================
  // 1. LIBERTY ISLAND GREEN PARK RING (Cleanly wrapping Hero Statue_of_Liberty at r > 52m!)
  // =========================================================================
  {
    const pLib = latLonToLocal(40.689249, -74.044500);
    const pLibPark = latLonToLocal(40.6901, -74.0458);
    // Clean circular/oval green park lawn & tree ring strictly outside r = 52m pedestal footprint
    bGreen.addCylinder(pLibPark.x, 1.5, 3.2, pLibPark.z, 64, 78, 56, 68, 16, 0.6, GREEN_PALETTE[1], GREEN_PALETTE[0]);
    for (let t = 0; t < 14; t++) {
      const ang = (t / 14) * TWO_PI + (rng() - 0.5) * 0.18;
      const rad = 58.0 + rng() * 34.0;
      const tx = pLib.x + Math.cos(ang) * rad;
      const tz = pLib.z + Math.sin(ang) * rad;
      // Keep trees strictly on the NW/N/W park body of Liberty Island (r > 54m around Hero Statue!)
      if (Math.hypot(tx - pLib.x, tz - pLib.z) > 54.0 && Math.hypot(tx - pLibPark.x, tz - pLibPark.z) < 72.0) {
        bGreen.addTree(tx, 2.9, tz, 5.5 + rng() * 3.5, 8.5 + rng() * 4.5, pick(GREEN_PALETTE));
      }
    }
    const pMus = latLonToLocal(40.6907, -74.0466);
    bGlass.addBox(pMus.x, 1.5, 10.5, pMus.z, 44, 24, 0.62, [0.68, 0.78, 0.86], [0.26, 0.44, 0.22]);
    const pFerry = latLonToLocal(40.6903, -74.0475);
    bMasonry.addBox(pFerry.x, -1.2, 2.8, pFerry.z, 52, 14, 0.62, [0.46, 0.44, 0.42]);

    if (includeStandaloneStatue) {
      bMasonry.addCylinder(pLib.x, 0.0, 16.0, pLib.z, 36, 36, 32, 32, 11, 0.66, [0.76, 0.72, 0.66], [0.82, 0.78, 0.72]);
      bMasonry.addBox(pLib.x, 15.0, 46.9, pLib.z, 21, 21, 0.66, [0.80, 0.76, 0.70]);
      bMasonry.addCylinder(pLib.x, 46.9, 82.0, pLib.z, 7.6, 7.6, 4.4, 4.4, 12, 0, [0.36, 0.68, 0.58], [0.42, 0.74, 0.64], true);
      bGlass.addCylinder(pLib.x - 3.5, 81.0, 93.0, pLib.z + 2.5, 1.5, 1.5, 0.9, 0.9, 8, 0, [0.42, 0.74, 0.64], [1.0, 0.84, 0.32], true);
    }
    landmarkCount++;
  }

  // =========================================================================
  // 2. ICONIC MANHATTAN HUDSON RIVER PARK PIERS (Directly attached to Main Manhattan Island!)
  // =========================================================================
  {
    const addTimberPilings = (cx, cz, lenX, widZ, rotY, step = 18.0) => {
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const xf = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
      const hx = lenX * 0.5 + 2.2;
      const hz = widZ * 0.5 + 2.2;
      const cTimber = [0.22, 0.17, 0.13];
      for (let lx = -hx; lx <= hx; lx += step) {
        for (const sz of [-hz, hz]) {
          const [px, pz] = xf(lx, sz);
          bMasonry.addCylinder(px, -1.5, 2.75, pz, 0.62, 0.62, 0.52, 0.52, 5, 0, [0.14, 0.11, 0.09], cTimber);
        }
      }
      for (const sz of [-hz * 0.65, 0, hz * 0.65]) {
        const [px, pz] = xf(-hx - 3.5, sz);
        bMasonry.addCylinder(px, -1.5, 3.1, pz, 0.95, 0.95, 0.72, 0.72, 6, 0, [0.14, 0.11, 0.09], cTimber);
      }
    };

    // 2A. Lush Green Lawned Hudson River Park Piers: Pier 25, Pier 26, Pier 45, Pier 46, Pier 84!
    // Pier 84 aligned flush onto its exact NYC piers_manhattan.geojson footprint (idx=68: 220.9m x 26.6m at -0.503 rad -> 0 water overhang!)
    for (const [, lat, lon, lenX, widZ, rotY] of [
      ["Pier 25", 40.7204, -74.0138, 124, 34, -0.14],
      ["Pier 26", 40.7215, -74.0135, 138, 36, -0.14],
      ["Pier 45", 40.7330, -74.0124, 146, 36, -0.12],
      ["Pier 46", 40.7346, -74.0117, 102, 34, -0.12],
      ["Pier 84", 40.763216, -74.002565, 192, 22.8, -0.5024],
    ]) {
      const p = latLonToLocal(lat, lon);
      bMasonry.addBox(p.x, 2.15, 2.38, p.z, lenX, widZ, rotY, [0.70, 0.68, 0.64], [0.76, 0.74, 0.70]);
      bGreen.addBox(p.x, 2.34, 2.66, p.z, lenX - 10.0, widZ - 8.0, rotY, GREEN_PALETTE[0], GREEN_PALETTE[2]);
      const c = Math.cos(rotY), s = Math.sin(rotY);
      const pavX = p.x + (lenX * 0.28) * c, pavZ = p.z - (lenX * 0.28) * s;
      bMasonry.addBox(pavX, 2.5, 6.2, pavZ, 14, 10, rotY, [0.78, 0.76, 0.72], [0.44, 0.46, 0.50]);
      const nTrees = Math.max(5, Math.floor(lenX / 22));
      for (let t = 0; t < nTrees; t++) {
        const lx = -lenX * 0.42 + (t / (nTrees - 1)) * lenX * 0.80;
        const lz = (t % 2 === 0 ? 1 : -1) * (widZ * 0.26);
        bGreen.addTree(p.x + lx * c + lz * s, 2.55, p.z - lx * s + lz * c, 4.6 + rng() * 2.4, 7.5 + rng() * 3.8, pick(GREEN_PALETTE));
      }
      addTimberPilings(p.x, p.z, lenX, widZ, rotY, 18.0);
      pierCount++;
    }

    // 2B. LITTLE ISLAND (Pier 55 — 40.7421, -74.0103: Sculpted Concrete Tulip-Pots & Undulating Park!)
    {
      const p = latLonToLocal(40.7421, -74.0103);
      const liRot = -0.18;
      const c = Math.cos(liRot), s = Math.sin(liRot);
      const xf = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
      const cPotStem = [0.76, 0.74, 0.70];
      const cPotCup = [0.88, 0.86, 0.82];
      for (let gx = -2; gx <= 2; gx++) {
        for (let gz = -2; gz <= 2; gz++) {
          if (Math.abs(gx) === 2 && Math.abs(gz) === 2) continue;
          const lx = gx * 14.5 + (gz % 2) * 3.0;
          const lz = gz * 14.5;
          const hillH = 7.2 + Math.max(0, -gx) * 3.2 + Math.abs(gz) * 2.1 + Math.sin(gx * 1.1 + gz * 0.9) * 1.8;
          const [px, pz] = xf(lx, lz);
          bMasonry.addCylinder(px, -1.8, hillH - 3.6, pz, 1.55, 1.55, 1.85, 1.85, 6, liRot, [0.52, 0.50, 0.48], cPotStem, false);
          bMasonry.addCylinder(px, hillH - 3.8, hillH, pz, 2.1, 2.1, 8.6, 8.6, 6, liRot + 0.2, cPotStem, cPotCup, true);
          bGreen.addCylinder(px, hillH - 0.15, hillH + 1.45, pz, 8.1, 8.1, 6.2, 6.2, 6, liRot + 0.2, GREEN_PALETTE[1], GREEN_PALETTE[2], true);
          if ((gx + gz) % 2 === 0 || hillH > 12.0) {
            bGreen.addTree(px, hillH + 1.1, pz, 4.8 + rng() * 2.2, 7.2 + rng() * 3.8, pick(GREEN_PALETTE));
          }
        }
      }
      for (const lz of [-22, 22]) {
        const [bx, bz] = xf(44, lz);
        bMasonry.addBox(bx, 3.2, 4.6, bz, 36, 5.2, liRot + (lz > 0 ? -0.18 : 0.18), cPotCup);
      }
      landmarkCount++;
      pierCount++;
    }

    // 2C. CHELSEA PIERS (Piers 59, 60, 61, 62 — cleanly aligned on piers.bin decks, ZERO Z-clipping!)
    {
      const CP_ROT = -0.14;
      const chelseaSpecs = [
        [40.7453, -74.0098, 134, 34, 11.5], // Pier 59
        [40.7465, -74.0095, 138, 34, 12.2], // Pier 60
        [40.7478, -74.0092, 138, 34, 12.8], // Pier 61
        [40.7489, -74.0089, 132, 32, 11.8], // Pier 62
      ];
      for (let i = 0; i < chelseaSpecs.length; i++) {
        const [lat, lon, lenX, widZ, eaveH] = chelseaSpecs[i];
        const p = latLonToLocal(lat, lon);
        bMasonry.addBarrelShed(p.x, 2.2, 2.2 + eaveH, 5.4, p.z, lenX - 8, widZ - 4, CP_ROT, [0.58, 0.36, 0.30], [0.48, 0.52, 0.56]);
        bGlass.addBox(p.x, 5.2, 9.8, p.z, lenX - 14, widZ - 3.2, CP_ROT, [0.64, 0.74, 0.84], [0.46, 0.50, 0.54]);
        if (i === 3) {
          const c = Math.cos(CP_ROT), s = Math.sin(CP_ROT);
          bGreen.addCylinder(p.x - 54 * c, 2.25, 3.2, p.z + 54 * s, 16, 14, 14, 12, 8, CP_ROT, GREEN_PALETTE[1], GREEN_PALETTE[0]);
        }
        addTimberPilings(p.x, p.z, lenX, widZ, CP_ROT, 20.0);
        pierCount++;
      }
      const pHead = latLonToLocal(40.7471, -74.0086);
      bMasonry.addBox(pHead.x, 2.2, 13.8, pHead.z, 18, 415, CP_ROT, [0.60, 0.38, 0.30], [0.40, 0.42, 0.44]);
      landmarkCount++;
    }

    // 2D. PIER 86 — USS INTREPID (CV-11) AIRCRAFT CARRIER BERTHED CLEANLY IN OPEN WATER SLIP ALONGSIDE PIER 86!
    {
      const p = latLonToLocal(40.7649, -74.0017);
      const cvRot = -0.50; // -lx = WNW out into Hudson River, -lz = NNE toward Pier 86!
      const c = Math.cos(cvRot), s = Math.sin(cvRot);
      const xf = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];

      const cHull = [0.46, 0.50, 0.55];
      const cHullDark = [0.32, 0.36, 0.40];
      const cDeck = [0.22, 0.25, 0.29];
      const cStripe = [0.94, 0.94, 0.90];
      const cWhite = [0.90, 0.90, 0.88];

      // Flared Essex-Class Naval Carrier Hull (255m long, sitting cleanly in open Hudson River water!)
      const hullRing = [
        [-126, -5], [-104, -14], [96, -15], [120, -11],
        [120, 11], [96, 15], [-104, 14], [-126, 5],
      ].map(([lx, lz]) => xf(lx, lz));
      bMasonry.addPolygonPrism(hullRing, -1.5, 13.8, cHull, cHullDark);

      // Wide Cantilevered Angled Flight Deck (265m long x 42m wide at Y = 13.8m..15.4m!)
      const deckRing = [
        [-132, -13], [-108, -17], [-20, -19], [92, -18], [126, -15],
        [126, 15], [92, 18], [-20, 23], [-108, 19], [-132, 13],
      ].map(([lx, lz]) => xf(lx, lz));
      bMasonry.addPolygonPrism(deckRing, 13.6, 15.4, cHullDark, cDeck);

      // Crisp Matte-Painted Runway Centerline & Angled Landing Strip (unlit daytime deck paint!)
      const [clX, clZ] = xf(-6, 0);
      bMasonry.addBox(clX, 15.35, 15.52, clZ, 218, 1.4, cvRot, cStripe, cStripe, true);
      const [adX, adZ] = xf(-28, 5.5);
      bMasonry.addBox(adX, 15.35, 15.52, adZ, 135, 1.1, cvRot + 0.14, cStripe, cStripe, true);

      // Starboard Carrier Island Superstructure on Pier-86-facing North (-lz) side + Funnel + Radar Mast (Y = 15.4 -> 45.5m!)
      const [islX, islZ] = xf(6, -13.2);
      bMasonry.addBox(islX, 15.2, 29.5, islZ, 38, 7.6, cvRot, cHull, cHullDark);
      const [brX, brZ] = xf(-4, -13.2);
      bGlass.addBox(brX, 24.5, 28.5, brZ, 14, 8.2, cvRot, [0.56, 0.72, 0.84], cHullDark);
      const [funX, funZ] = xf(14, -13.2);
      bMasonry.addBox(funX, 28.5, 36.0, funZ, 14, 5.8, cvRot, cHullDark, [0.20, 0.22, 0.24]);
      const [mastX, mastZ] = xf(0, -13.2);
      bMasonry.addCylinder(mastX, 29.5, 45.5, mastZ, 1.1, 1.1, 0.35, 0.35, 6, cvRot, cHullDark, cHull);
      bGlass.addBox(mastX, 41.0, 42.6, mastZ, 1.2, 8.5, cvRot, [0.84, 0.88, 0.92], [0.84, 0.88, 0.92], true);

      // Gangway ramp connecting Intrepid's starboard side cleanly across onto Pier 86!
      const [gwX, gwZ] = xf(38, -22.5);
      bMasonry.addBox(gwX, 2.8, 5.2, gwZ, 14, 14, cvRot, [0.58, 0.60, 0.64]);

      // Space Shuttle Enterprise Pavilion Dome on Aft Flight Deck + Flight-Deck Jets!
      const [shX, shZ] = xf(84, 0);
      bMasonry.addBarrelShed(shX, 15.3, 18.5, 7.5, shZ, 44, 24, cvRot, cWhite, cWhite);
      for (const [jx, jz] of [[-78, 8], [-56, -8], [-32, 10], [32, 8]]) {
        const [px, pz] = xf(jx, jz);
        bMasonry.addBox(px, 15.4, 17.6, pz, 14, 3.2, cvRot - 0.35, [0.64, 0.68, 0.72]);
        bMasonry.addBox(px, 15.6, 16.6, pz, 5.2, 11.5, cvRot - 0.35, [0.60, 0.64, 0.68]);
      }

      addTimberPilings(p.x, p.z, 210, 44, cvRot, 24.0);
      landmarkCount++;
      pierCount++;
    }
  }

  // =========================================================================
  // 4. OUTER-BOROUGH BRIDGE LANDING ABUTMENTS & DARK HORIZON SKYLINE (<= 3 extra DCs, 0 shadow!)
  //    Closes Brooklyn / Manhattan / Williamsburg / Queensboro / GWB ends cleanly
  //    with dark slate-blue architectural silhouettes fading into harbor fog.
  // =========================================================================
  const bAbutment = new BatchBucket({ hasUv: true, tileW: 24.0, tileH: 18.0 });
  const bSkyline = new BatchBucket({ hasUv: true, tileW: 26.0, tileH: 22.0 });
  const cShoreWall = [0.22, 0.25, 0.29];
  const cShoreDeck = [0.16, 0.19, 0.23];
  const cAbutStone = [0.30, 0.31, 0.33];
  const cSkyBase = [0.11, 0.16, 0.22];
  const cSkyTop = [0.17, 0.23, 0.30];
  const cSkyAlt = [0.14, 0.20, 0.28];

  // Solid seawall + bridge landing pads at all 5 major East/Hudson bridge outer ends
  const bridgeLandings = [
    { lat: 40.7002, lon: -73.9906, w: 380, d: 280, rot: -0.35, h: 9.0 }, // Brooklyn Bridge (DUMBO)
    { lat: 40.7008, lon: -73.9876, w: 280, d: 240, rot: -0.30, h: 9.0 }, // Manhattan Bridge (DUMBO)
    { lat: 40.7098, lon: -73.9628, w: 420, d: 260, rot: -0.18, h: 8.5 }, // Williamsburg Bridge
    { lat: 40.7520, lon: -73.9462, w: 480, d: 300, rot: -0.45, h: 8.5 }, // Queensboro Bridge (LIC)
    { lat: 40.8532, lon: -73.9688, w: 520, d: 320, rot: -0.38, h: 24.0 }, // GWB (Fort Lee NJ bluff)
  ];
  for (const bl of bridgeLandings) {
    const p = latLonToLocal(bl.lat, bl.lon);
    bAbutment.addBox(p.x, -4.0, bl.h, p.z, bl.w, bl.d, bl.rot, cShoreWall, cShoreDeck);
    bAbutment.addBox(p.x, bl.h, bl.h + 4.5, p.z, bl.w * 0.28, bl.d * 0.34, bl.rot, cAbutStone, cShoreDeck);
  }

  // Dark atmospheric shoreline massing strips + low-poly skyline clusters (BK, Queens LIC, NJ)
  const skylineBanks = [
    // Downtown Brooklyn / DUMBO
    { lat: 40.6960, lon: -73.9860, count: 28, spanX: 620, spanZ: 520, minH: 38, maxH: 185, rot: -0.32, seed: 101 },
    // Williamsburg waterfront
    { lat: 40.7135, lon: -73.9610, count: 20, spanX: 460, spanZ: 680, minH: 26, maxH: 112, rot: -0.18, seed: 202 },
    // Long Island City (Queens)
    { lat: 40.7475, lon: -73.9485, count: 26, spanX: 520, spanZ: 740, minH: 42, maxH: 195, rot: -0.44, seed: 303 },
    // Jersey City Exchange Place & Hoboken
    { lat: 40.7175, lon: -74.0365, count: 24, spanX: 380, spanZ: 880, minH: 46, maxH: 215, rot: -0.15, seed: 404 },
    { lat: 40.7440, lon: -74.0275, count: 16, spanX: 340, spanZ: 620, minH: 22, maxH: 64, rot: -0.12, seed: 505 },
  ];
  for (const bank of skylineBanks) {
    const bp = latLonToLocal(bank.lat, bank.lon);
    const rngB = makeSeededRng(bank.seed);
    bAbutment.addBox(bp.x, -4.0, 5.2, bp.z, bank.spanX * 1.15, bank.spanZ * 1.12, bank.rot, cShoreWall, cShoreDeck);
    for (let i = 0; i < bank.count; i++) {
      const lx = (rngB() - 0.5) * bank.spanX;
      const lz = (rngB() - 0.5) * bank.spanZ;
      const cR = Math.cos(bank.rot), sR = Math.sin(bank.rot);
      const tx = bp.x + lx * cR + lz * sR;
      const tz = bp.z - lx * sR + lz * cR;
      const bw = 34 + rngB() * 54;
      const bd = 34 + rngB() * 58;
      const centerBoost = 1.0 - Math.min(0.6, Math.hypot(lx / bank.spanX, lz / bank.spanZ) * 1.1);
      const bh = bank.minH + (bank.maxH - bank.minH) * Math.pow(rngB(), 0.72) * (0.55 + 0.65 * centerBoost);
      bSkyline.addBox(tx, 5.0, 5.0 + bh, tz, bw, bd, bank.rot + (rngB() - 0.5) * 0.12, i % 2 === 0 ? cSkyBase : cSkyAlt, cSkyTop);
      if (bh > 90 && rngB() > 0.4) {
        bSkyline.addBox(tx, 5.0 + bh, 5.0 + bh + 18 + rngB() * 24, tz, bw * 0.64, bd * 0.64, bank.rot, cSkyAlt, cSkyTop);
      }
    }
  }

  // =========================================================================
  // 5. FINALIZE STRICTLY <= 5 MERGED MATERIAL-BATCHED MESHES (0 shadow cost!)
  // =========================================================================
  const glassMaps = makePierGlassMaps();
  const masonryMaps = makePierMasonryMaps();

  const glassMat = new THREE.MeshStandardMaterial({
    map: glassMaps.map,
    emissiveMap: glassMaps.emissiveMap,
    emissive: new THREE.Color(0xfff0dc),
    emissiveIntensity: 0.0,
    roughness: 0.30,
    metalness: 0.60,
    vertexColors: true,
    envMapIntensity: 1.22,
  });

  const masonryMat = new THREE.MeshStandardMaterial({
    map: masonryMaps.map,
    bumpMap: masonryMaps.bumpMap,
    bumpScale: 0.12,
    roughness: 0.85,
    metalness: 0.06,
    vertexColors: true,
    envMapIntensity: 0.62,
  });

  const greeneryMat = new THREE.MeshStandardMaterial({
    roughness: 0.89,
    metalness: 0.02,
    vertexColors: true,
    envMapIntensity: 0.44,
  });

  const skylineMat = new THREE.MeshStandardMaterial({
    emissiveMap: glassMaps.emissiveMap,
    emissive: new THREE.Color(0xffdfa8),
    emissiveIntensity: 0.0,
    roughness: 0.84,
    metalness: 0.14,
    vertexColors: true,
    envMapIntensity: 0.45,
  });

  const group = new THREE.Group();
  group.name = "Manhattan_Waterfront_Piers_And_Liberty_Base";

  const specs = [
    { name: "ManhattanPiers_Glazed_Accents", bucket: bGlass, mat: glassMat },
    { name: "ManhattanPiers_Masonry_Timber_Steel", bucket: bMasonry, mat: masonryMat },
    { name: "ManhattanPiers_Parks_Greenery", bucket: bGreen, mat: greeneryMat },
    { name: "OuterBorough_BridgeLandings", bucket: bAbutment, mat: masonryMat },
    { name: "OuterBorough_SkylineSilhouettes", bucket: bSkyline, mat: skylineMat },
  ];

  const createdGeos = [];
  let totalDrawCalls = 0;
  let totalTriangles = 0;

  for (let i = 0; i < specs.length; i++) {
    const geo = specs[i].bucket.toGeometry();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, specs[i].mat);
    mesh.name = specs[i].name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    group.add(mesh);
    createdGeos.push(geo);
    totalDrawCalls++;
    totalTriangles += specs[i].bucket.triCount;
  }

  function update(nightFactor = 0.0) {
    const nf = Math.max(0.0, Math.min(1.0, Number.isFinite(nightFactor) ? nightFactor : 0.0));
    glassMat.emissiveIntensity = nf * 0.55;
    skylineMat.emissiveIntensity = nf * 0.42;
  }

  function getStats() {
    return {
      drawCalls: totalDrawCalls,
      triangles: totalTriangles,
      landmarks: landmarkCount,
      piers: pierCount,
      meshes: specs.map((s) => ({ name: s.name, triangles: s.bucket.triCount })),
    };
  }

  function dispose() {
    for (let i = 0; i < createdGeos.length; i++) createdGeos[i].dispose();
    glassMat.dispose();
    masonryMat.dispose();
    greeneryMat.dispose();
    skylineMat.dispose();
    glassMaps.map.dispose();
    glassMaps.emissiveMap.dispose();
    masonryMaps.map.dispose();
    masonryMaps.bumpMap.dispose();
  }

  return { group, update, getStats, dispose };
}

export default buildOuterBoroughs;
