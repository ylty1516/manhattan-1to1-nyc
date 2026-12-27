import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToLocal } from "../geo/projection.js";

/**
 * Deterministic pure-math 256x256 weathered ashlar granite/limestone DataTexture pair
 * (sRGB albedo map + linear bumpMap) — works identically in WebGL2, GLTFExporter, and Node.js!
 */
function makeAshlarGraniteMaps() {
  const W = 256;
  const H = 256;
  const albedo = new Uint8Array(W * H * 4);
  const bump = new Uint8Array(W * H * 4);

  const hash2 = (x, y) => {
    let n = Math.imul((x | 0) * 374761393 + (y | 0) * 668265263, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  const courses = 16;
  const rowH = H / courses;

  // Deterministic running-bond ashlar block breaks per course
  const courseBreaks = [];
  for (let r = 0; r < courses; r++) {
    const blocks = 6 + (r % 2); // 6 or 7 dressed ashlar blocks per tile width
    const offset = (r % 2 === 0 ? 0.0 : 0.47) + (hash2(r, 17) - 0.5) * 0.14;
    courseBreaks.push({ blocks, offset });
  }

  for (let py = 0; py < H; py++) {
    const r = Math.min(courses - 1, Math.floor(py / rowH));
    const localY = (py - r * rowH) / rowH;
    const { blocks, offset } = courseBreaks[r];

    for (let px = 0; px < W; px++) {
      const u = px / W;
      const shiftedU = (((u + offset) % 1) + 1) % 1;
      const bIdx = Math.floor(shiftedU * blocks);
      const localX = shiftedU * blocks - bIdx;

      const hBlock = hash2(bIdx + r * 31, r * 13 + 7);
      const hWarm = hash2(bIdx * 7 + 3, r * 29 + 11);
      const fineGrain = (hash2(px, py) - 0.5) * 0.075;
      const coarseMottle =
        (hash2(px >> 2, py >> 2) - 0.5) * 0.06 + (hash2(px >> 4, py >> 3) - 0.5) * 0.05;

      // Subtle vertical rainwater weathering streaks across ashlar face
      const streak = Math.sin(u * Math.PI * 14.0 + hash2(px >> 3, 91) * 6.28) * 0.025;

      // Dressed mortar joints (horizontal bed joint + vertical head joint)
      const hJoint = localY < 0.095 || localY > 0.945;
      const vJoint = localX < 0.032 || localX > 0.972;
      const isMortar = hJoint || vJoint;

      // Crisp chiseled top highlight / shadowed bottom bevel on each stone block
      let bevel = 0.0;
      if (!isMortar) {
        if (localY < 0.19) bevel = 0.055;
        else if (localY > 0.85) bevel = -0.055;
      }

      // Natural Maine granite / Rosendale limestone ashlar tone variation per block
      const baseTone = 0.80 + (hBlock - 0.5) * 0.16 + fineGrain + coarseMottle + bevel + streak;
      const warmShift = (hWarm - 0.5) * 0.055;

      let rCol, gCol, bCol, bumpVal;
      if (isMortar) {
        const m = 0.50 + fineGrain * 0.8;
        rCol = m * 0.98;
        gCol = m * 0.95;
        bCol = m * 0.90;
        bumpVal = 46 + fineGrain * 80;
      } else {
        rCol = baseTone * (1.03 + warmShift);
        gCol = baseTone * (0.99 + warmShift * 0.35);
        bCol = baseTone * (0.93 - warmShift * 0.65);
        bumpVal = 178 + (hBlock - 0.5) * 28 + fineGrain * 190 + bevel * 140;
      }

      const idx = (py * W + px) * 4;
      albedo[idx] = Math.max(0, Math.min(255, Math.round(rCol * 255)));
      albedo[idx + 1] = Math.max(0, Math.min(255, Math.round(gCol * 255)));
      albedo[idx + 2] = Math.max(0, Math.min(255, Math.round(bCol * 255)));
      albedo[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round(bumpVal)));
      bump[idx] = bv;
      bump[idx + 1] = bv;
      bump[idx + 2] = bv;
      bump[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bump, W, H, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.anisotropy = 8;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Collapses hundreds of small bridge parts into <= 4 merged draw calls per bridge
 * (1 DC per shared material), assigning exact 1:1 metric triplanar UVs on textured
 * masonry and preserving baked/per-mesh vertex colors with 0 NaNs!
 */
function batchMeshesByMaterial(bridgeGroup) {
  bridgeGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(bridgeGroup.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  bridgeGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    toRemove.push(obj);
    const mat = obj.material;
    const raw = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    raw.applyMatrix4(relMat);
    if (!raw.getAttribute("normal")) raw.computeVertexNormals();

    const needsUv = !!(mat.map || mat.bumpMap || mat.roughnessMap || mat.metalnessMap);
    const metricTile = mat.userData?.metricTile || null;
    const useColor = !!mat.vertexColors;
    const tintHex = obj.userData?.tintColor ?? null;
    const yShade = obj.userData?.yShade ?? null;

    const srcPos = raw.getAttribute("position");
    const srcNrm = raw.getAttribute("normal");
    const srcCol = raw.getAttribute("color");
    const vCount = srcPos.count;

    const outPos = [];
    const outNrm = [];
    const outUv = needsUv ? [] : null;
    const outCol = useColor ? [] : null;

    const tintCol = tintHex !== null ? new THREE.Color(tintHex) : null;
    const tileW = metricTile ? metricTile[0] : 10.0;
    const tileH = metricTile ? metricTile[1] : 10.0;

    for (let i = 0; i < vCount; i += 3) {
      va.fromBufferAttribute(srcPos, i);
      vb.fromBufferAttribute(srcPos, i + 1);
      vc.fromBufferAttribute(srcPos, i + 2);
      if (
        !Number.isFinite(va.x) || !Number.isFinite(va.y) || !Number.isFinite(va.z) ||
        !Number.isFinite(vb.x) || !Number.isFinite(vb.y) || !Number.isFinite(vb.z) ||
        !Number.isFinite(vc.x) || !Number.isFinite(vc.y) || !Number.isFinite(vc.z)
      ) {
        continue;
      }
      e1.subVectors(vb, va);
      e2.subVectors(vc, va);
      fn.crossVectors(e1, e2);
      const fLen = fn.length();
      if (fLen < 1e-8) continue;
      fn.divideScalar(fLen);

      const hLen = Math.hypot(fn.x, fn.z);
      const tx = hLen > 1e-4 ? fn.z / hLen : 1;
      const tz = hLen > 1e-4 ? -fn.x / hLen : 0;
      const isHoriz = Math.abs(fn.y) > 0.72;

      for (let k = 0; k < 3; k++) {
        const vi = i + k;
        const px = srcPos.getX(vi);
        const py = srcPos.getY(vi);
        const pz = srcPos.getZ(vi);
        let nx = srcNrm.getX(vi);
        let ny = srcNrm.getY(vi);
        let nz = srcNrm.getZ(vi);
        if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
          nx = fn.x;
          ny = fn.y;
          nz = fn.z;
        }
        outPos.push(px, py, pz);
        outNrm.push(nx, ny, nz);

        if (needsUv) {
          if (isHoriz) {
            outUv.push(px / tileW, pz / tileW);
          } else {
            outUv.push((px * tx + pz * tz) / tileW, py / tileH);
          }
        }

        if (useColor) {
          let r = srcCol ? srcCol.getX(vi) : 1.0;
          let g = srcCol ? srcCol.getY(vi) : 1.0;
          let b = srcCol ? srcCol.getZ(vi) : 1.0;
          if (tintCol) {
            r *= tintCol.r;
            g *= tintCol.g;
            b *= tintCol.b;
          }
          if (yShade) {
            const [y0, y1, s0, s1] = yShade;
            const t = y1 > y0 ? THREE.MathUtils.clamp((py - y0) / (y1 - y0), 0, 1) : 1;
            const s = s0 + (s1 - s0) * t;
            r = Math.min(1, r * s);
            g = Math.min(1, g * s);
            b = Math.min(1, b * s);
          }
          outCol.push(r, g, b);
        }
      }
    }

    raw.dispose();
    if (outPos.length === 0) return;

    const clean = new THREE.BufferGeometry();
    clean.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3));
    clean.setAttribute("normal", new THREE.Float32BufferAttribute(outNrm, 3));
    if (needsUv) clean.setAttribute("uv", new THREE.Float32BufferAttribute(outUv, 2));
    if (useColor) clean.setAttribute("color", new THREE.Float32BufferAttribute(outCol, 3));

    if (!buckets.has(mat)) buckets.set(mat, { geos: [], castShadow: false, receiveShadow: false });
    const bucket = buckets.get(mat);
    bucket.geos.push(clean);
    if (obj.castShadow) bucket.castShadow = true;
    if (obj.receiveShadow !== false) bucket.receiveShadow = true;
  });

  for (const obj of toRemove) {
    if (obj.parent) obj.parent.remove(obj);
    obj.geometry.dispose();
  }
  for (let i = bridgeGroup.children.length - 1; i >= 0; i--) {
    if (bridgeGroup.children[i].children.length === 0 && !bridgeGroup.children[i].isMesh) {
      bridgeGroup.remove(bridgeGroup.children[i]);
    }
  }

  for (const [mat, b] of buckets.entries()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) {
      console.warn("[Bridges] Failed to merge material bucket on", bridgeGroup.name);
      continue;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.userData.defaultCastShadow = b.castShadow;
    bridgeGroup.add(mesh);
  }

  // Compute exact world-space XZ bounding circle for dynamic shadow-frustum culling
  bridgeGroup.updateMatrixWorld(true);
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (const child of bridgeGroup.children) {
    if (!child.isMesh || !child.geometry) continue;
    const pos = child.geometry.getAttribute("position");
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  }
  if (minX <= maxX) {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    let maxR2 = 0;
    for (const child of bridgeGroup.children) {
      if (!child.isMesh || !child.geometry) continue;
      const pos = child.geometry.getAttribute("position");
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
        const dx = v.x - cx;
        const dz = v.z - cz;
        const r2 = dx * dx + dz * dz;
        if (r2 > maxR2) maxR2 = r2;
      }
    }
    bridgeGroup.userData.boundsCenter = { x: cx, z: cz };
    bridgeGroup.userData.boundsRadius = Math.sqrt(maxR2);
  } else {
    bridgeGroup.userData.boundsCenter = { x: bridgeGroup.position.x, z: bridgeGroup.position.z };
    bridgeGroup.userData.boundsRadius = 0;
  }
}

/**
 * Builds a single continuous watertight swept prism along X from xStart to xEnd
 * following yCenterFn(x) — ZERO overlapping box segments and ZERO z-fighting!
 * Supports per-face top/side/bottom vertex colors + optional plank-band striping.
 */
function buildSweptPrismGeo(
  xStart,
  xEnd,
  segs,
  yCenterFn,
  zCenter,
  height,
  width,
  { topHex = 0xffffff, sideHex = 0xd8dce0, botHex = 0x8a9098, plankBands = false } = {}
) {
  const halfH = height * 0.5;
  const halfW = width * 0.5;
  const zL = zCenter - halfW;
  const zR = zCenter + halfW;

  const xs = new Float32Array(segs + 1);
  const ys = new Float32Array(segs + 1);
  for (let i = 0; i <= segs; i++) {
    const x = xStart + (i / segs) * (xEnd - xStart);
    xs[i] = x;
    ys[i] = yCenterFn(x);
  }

  const pos = [];
  const col = [];
  const cTop = new THREE.Color(topHex);
  const cSide = new THREE.Color(sideHex);
  const cBot = new THREE.Color(botHex);

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, c, shade = 1.0) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    const r = Math.min(1, c.r * shade);
    const g = Math.min(1, c.g * shade);
    const b = Math.min(1, c.b * shade);
    col.push(r, g, b, r, g, b, r, g, b);
  };

  const pushQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, c, shade = 1.0) => {
    pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, c, shade);
    pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, c, shade);
  };

  for (let i = 0; i < segs; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    const yt0 = ys[i] + halfH;
    const yb0 = ys[i] - halfH;
    const yt1 = ys[i + 1] + halfH;
    const yb1 = ys[i + 1] - halfH;

    const topShade = plankBands ? (i % 2 === 0 ? 1.04 : 0.93) : 1.0;

    // Top face (+Y)
    pushQuad(x0, yt0, zR, x1, yt1, zR, x1, yt1, zL, x0, yt0, zL, cTop, topShade);
    // Bottom face (-Y)
    pushQuad(x0, yb0, zL, x1, yb1, zL, x1, yb1, zR, x0, yb0, zR, cBot, 1.0);
    // Right flank (+Z)
    pushQuad(x0, yb0, zR, x1, yb1, zR, x1, yt1, zR, x0, yt0, zR, cSide, 1.0);
    // Left flank (-Z)
    pushQuad(x1, yb1, zL, x0, yb0, zL, x0, yt0, zL, x1, yt1, zL, cSide, 0.96);
  }

  // End caps (-X start and +X end)
  const yts = ys[0] + halfH;
  const ybs = ys[0] - halfH;
  pushQuad(xStart, ybs, zL, xStart, ybs, zR, xStart, yts, zR, xStart, yts, zL, cSide, 0.92);

  const yte = ys[segs] + halfH;
  const ybe = ys[segs] - halfH;
  pushQuad(xEnd, ybe, zR, xEnd, ybe, zL, xEnd, yte, zL, xEnd, yte, zR, cSide, 0.92);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Pure-Code 1:1 Museum-Grade Structural Builder for NYC's Five Iconic Manhattan Bridges
 * Placed at exact real-world WGS84 shoreline-to-shoreline alignments, tightly merged
 * to EXACTLY 4 draw calls per bridge (20 total DC across all 5 bridges!):
 *  1. Brooklyn Bridge (Weathered Ashlar Gothic Twin-Arch Towers 84.3m, Roebling Stay Web, Elevated Wood Promenade & Warm Necklace Lights)
 *  2. Manhattan Bridge ("Manhattan Bridge Blue" #4a7396 Beaux-Arts Arch-Portal Towers, Twin Decks & Warm Necklace Lights)
 *  3. Williamsburg Bridge (Cantilevered Silver-Grey Splayed Lattice Towers with 4-Face X-Bracing & Dual-Level Decks)
 *  4. Ed Koch Queensboro Bridge (59th St Double-Cantilever Silver-Grey Steel Truss & 4 Sculpted Finial-Topped Granite/Steel Piers)
 *  5. George Washington Bridge (Monumental 184m Exposed-Steel X-Braced Art Deco Towers, Curved Portal Arch, Double Deck & Sweeping Twin Cables)
 */
// Module-level cache of solid bridge tower/anchorage pier colliders (respecting ALL open vehicular portals!)
let _cachedBridgePierColliders = [];

/**
 * Returns solid tower/anchorage pier footprints for all 5 iconic Manhattan bridges
 * (strictly excluding every open vehicular portal & bridge roadway per AGENTS.md!).
 * Each entry: { x, z, yMin, yMax, radius, halfW, halfL, dirX, dirZ, bridgeName }
 */
export function getBridgePierColliders() {
  return _cachedBridgePierColliders;
}

export function buildManhattanBridges() {
  const group = new THREE.Group();
  group.name = "ManhattanBridges";

  const necklaceMats = [];
  const bridgePierColliders = [];
  const UP = new THREE.Vector3(0, 1, 0);

  function createBridgeFrame(latA, lonA, latB, lonB, name) {
    const a = latLonToLocal(latA, lonA);
    const b = latLonToLocal(latB, lonB);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const frame = new THREE.Group();
    frame.name = name;
    frame.position.set((a.x + b.x) * 0.5, 0, (a.z + b.z) * 0.5);
    // Align local +X axis along A -> B
    const rotY = Math.atan2(-dz, dx);
    frame.rotation.y = rotY;
    group.add(frame);

    const dirX = Math.cos(rotY);
    const dirZ = -Math.sin(rotY);
    const rightX = Math.sin(rotY);
    const rightZ = Math.cos(rotY);

    // Records a solid OBB pier collider in bridge-local coordinates (lx along bridge, lz transverse),
    // automatically transformed into exact 1:1 world XZ!
    const registerLocalPier = (lx, lz, sizeX, sizeZ, yMin, yMax) => {
      const halfL = Math.max(0.2, sizeX * 0.5);
      const halfW = Math.max(0.2, sizeZ * 0.5);
      const wx = frame.position.x + lx * dirX + lz * rightX;
      const wz = frame.position.z + lx * dirZ + lz * rightZ;
      if (!Number.isFinite(wx) || !Number.isFinite(wz) || !Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
        return;
      }
      bridgePierColliders.push({
        x: wx,
        z: wz,
        yMin,
        yMax,
        radius: Math.hypot(halfW, halfL),
        halfW,
        halfL,
        dirX,
        dirZ,
        bridgeName: name,
      });
    };

    return { frame, length, registerLocalPier };
  }

  function tagMesh(mesh, { castShadow = false, receiveShadow = true, tintColor = null, yShade = null } = {}) {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    if (tintColor !== null) mesh.userData.tintColor = tintColor;
    if (yShade !== null) mesh.userData.yShade = yShade;
    return mesh;
  }

  function addBox(parent, w, h, d, x, y, z, mat, opts = {}) {
    const m = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), opts);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function addStrut(parent, p0, p1, thickA, thickB, mat, opts = {}) {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return null;
    const m = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(thickA, len, thickB), mat), opts);
    m.position.copy(p0).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    parent.add(m);
    return m;
  }

  function addXBraceZ(parent, x, y0, y1, z0, z1, thick, mat, opts = {}) {
    addStrut(parent, new THREE.Vector3(x, y0, z0), new THREE.Vector3(x, y1, z1), thick, thick, mat, opts);
    addStrut(parent, new THREE.Vector3(x, y0, z1), new THREE.Vector3(x, y1, z0), thick, thick, mat, opts);
  }

  function addXBraceX(parent, z, y0, y1, x0, x1, thick, mat, opts = {}) {
    addStrut(parent, new THREE.Vector3(x0, y0, z), new THREE.Vector3(x1, y1, z), thick, thick, mat, opts);
    addStrut(parent, new THREE.Vector3(x1, y0, z), new THREE.Vector3(x0, y1, z), thick, thick, mat, opts);
  }

  // Sculpted Beaux-Arts / Art Deco curved steel arch portal spandrel (extruded along X)
  function buildArchPortalSpandrelGeo(spanHalfZ, yBot, yTop, archRise, depthX) {
    const s = new THREE.Shape();
    const archSpring = yBot;
    const archPeak = Math.min(yTop - 1.4, yBot + archRise);
    s.moveTo(-spanHalfZ, archSpring);
    s.absellipse(0, archSpring, spanHalfZ, archPeak - archSpring, Math.PI, 0, true, 0);
    s.lineTo(spanHalfZ, yTop);
    s.lineTo(-spanHalfZ, yTop);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, { depth: depthX, bevelEnabled: false, curveSegments: 14 });
    geo.translate(0, 0, -depthX * 0.5);
    geo.rotateY(Math.PI * 0.5);
    return geo;
  }

  // Continuous zero-z-fighting roadway/promenade strip + optional stiffening trusses & rails
  function addContinuousDeck(
    frame,
    xStart,
    xEnd,
    width,
    deckYFn,
    deckMat,
    {
      zCenter = 0,
      thickness = 2.2,
      segs = 32,
      topHex = 0x474e58,
      sideHex = 0x6c737d,
      botHex = 0x30363e,
      plankBands = false,
      castShadow = true,
      railMat = null,
      railTint = null,
      railH = 2.6,
      railPosts = false,
      trussH = 0,
      trussZOffsets = null,
      curbMat = null,
    } = {}
  ) {
    const deckGeo = buildSweptPrismGeo(xStart, xEnd, segs, deckYFn, zCenter, thickness, width, {
      topHex,
      sideHex,
      botHex,
      plankBands,
    });
    const deckMesh = tagMesh(new THREE.Mesh(deckGeo, deckMat), { castShadow, receiveShadow: true });
    frame.add(deckMesh);

    if (curbMat) {
      for (const side of [-1, 1]) {
        const cz = zCenter + side * (width * 0.455);
        const curbGeo = buildSweptPrismGeo(
          xStart,
          xEnd,
          segs,
          (x) => deckYFn(x) + thickness * 0.5 + 0.14,
          cz,
          0.52,
          0.62,
          { topHex: 0x9aa0a8, sideHex: 0x828890, botHex: 0x565c64 }
        );
        frame.add(tagMesh(new THREE.Mesh(curbGeo, curbMat), { castShadow: false, receiveShadow: true }));
      }
    }

    if (railMat) {
      const zLines = trussZOffsets || [zCenter - width * 0.48, zCenter + width * 0.48];
      for (const sz of zLines) {
        const topChordGeo = buildSweptPrismGeo(
          xStart,
          xEnd,
          segs,
          (x) => deckYFn(x) + railH,
          sz,
          0.56,
          0.56,
          { topHex: 0xffffff, sideHex: 0xedf1f5, botHex: 0xc2cad2 }
        );
        frame.add(tagMesh(new THREE.Mesh(topChordGeo, railMat), { tintColor: railTint }));

        const botChordGeo = buildSweptPrismGeo(
          xStart,
          xEnd,
          segs,
          (x) => deckYFn(x) + 0.85,
          sz,
          0.72,
          0.64,
          { topHex: 0xf4f7fa, sideHex: 0xdce2e8, botHex: 0xb0b8c2 }
        );
        frame.add(tagMesh(new THREE.Mesh(botChordGeo, railMat), { tintColor: railTint }));

        const span = xEnd - xStart;
        for (let i = 0; i < segs; i++) {
          const x0 = xStart + (i / segs) * span;
          const x1 = xStart + ((i + 1) / segs) * span;
          const y0 = deckYFn(x0);
          const y1 = deckYFn(x1);

          if (railPosts) {
            addBox(frame, 0.28, railH - 0.5, 0.28, x0, y0 + railH * 0.52, sz, railMat, { tintColor: railTint });
          }

          if (trussH > 0) {
            const pA = new THREE.Vector3(x0, y0 + 0.9, sz);
            const pB = new THREE.Vector3(x1, y1 + trussH, sz);
            const pC = new THREE.Vector3(x0, y0 + trussH, sz);
            const pD = new THREE.Vector3(x1, y1 + 0.9, sz);
            addStrut(frame, i % 2 === 0 ? pA : pC, i % 2 === 0 ? pB : pD, 0.44, 0.44, railMat, {
              tintColor: railTint,
            });
            addStrut(frame, new THREE.Vector3(x0, y0 + 0.9, sz), new THREE.Vector3(x0, y0 + trussH, sz), 0.46, 0.46, railMat, {
              tintColor: railTint,
            });
          }
        }
      }
    }
  }

  // Helper: parabolic suspension cables + vertical suspenders + Roebling diagonal stays + night necklace lights
  function addSuspensionCables(
    frame,
    xA,
    xB,
    towerH,
    deckYFn,
    zOffsets,
    cableMat,
    lightMat,
    {
      diagonalStays = false,
      stayCount = 11,
      segs = 38,
      cableRadius = 0.42,
      cableTint = null,
      suspenderZOffsets = null,
      lightZOffsets = null,
      lowClearance = 3.4,
    } = {}
  ) {
    const span = xB - xA;
    const lowY = deckYFn((xA + xB) * 0.5) + lowClearance;
    const suspZs = suspenderZOffsets || zOffsets;
    const lightZs = lightZOffsets || suspZs;

    const sampleCurve = (z) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = xA + t * span;
        const u = (t - 0.5) * 2;
        const y = lowY + (towerH - lowY) * (u * u);
        pts.push(new THREE.Vector3(x, y, z));
      }
      return pts;
    };

    for (const z of zOffsets) {
      const pts = sampleCurve(z);
      const curve = new THREE.CatmullRomCurve3(pts);
      const cableGeo = new THREE.TubeGeometry(curve, segs, cableRadius, 6, false);
      frame.add(tagMesh(new THREE.Mesh(cableGeo, cableMat), { tintColor: cableTint }));

      if (diagonalStays) {
        for (const tEnd of [xA, xB]) {
          const dir = tEnd === xA ? 1 : -1;
          for (let k = 1; k <= stayCount; k++) {
            const xDeck = tEnd + dir * k * (span * 0.036);
            const p0 = new THREE.Vector3(tEnd, towerH - 1.8, z);
            const p1 = new THREE.Vector3(xDeck, deckYFn(xDeck) + 1.1, z);
            const v = new THREE.Vector3().subVectors(p1, p0);
            const stay = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, v.length(), 4), cableMat), {
              tintColor: cableTint,
            });
            stay.position.copy(p0).addScaledVector(v, 0.5);
            stay.quaternion.setFromUnitVectors(UP, v.normalize());
            frame.add(stay);
          }
        }
      }
    }

    for (const z of suspZs) {
      const pts = sampleCurve(z);
      for (let i = 1; i < segs; i++) {
        const p = pts[i];
        const dy = deckYFn(p.x);
        const h = p.y - dy;
        if (h > 1.2) {
          const susp = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, h, 4), cableMat), {
            tintColor: cableTint,
          });
          susp.position.set(p.x, dy + h * 0.5, z);
          frame.add(susp);
        }
      }
    }

    if (lightMat) {
      for (const z of lightZs) {
        const pts = sampleCurve(z);
        for (let i = 2; i < segs; i += 2) {
          const p = pts[i];
          const bulb = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(0.62, 6, 4), lightMat), {
            castShadow: false,
            receiveShadow: false,
          });
          bulb.position.set(p.x, p.y + 0.68, z);
          frame.add(bulb);
        }
      }
    }
  }

  function addSideSpanCable(
    frame,
    xTower,
    xAnchor,
    towerH,
    anchorY,
    deckYFn,
    zOffsets,
    cableMat,
    lightMat,
    {
      diagonalStays = false,
      stayCount = 6,
      segs = 18,
      cableRadius = 0.38,
      cableTint = null,
      suspenderZOffsets = null,
      lightZOffsets = null,
    } = {}
  ) {
    const suspZs = suspenderZOffsets || zOffsets;
    const lightZs = lightZOffsets || suspZs;

    const sampleSide = (z) => {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = xTower + (xAnchor - xTower) * t;
        const y = anchorY + (towerH - anchorY) * Math.pow(1 - t, 1.85);
        pts.push(new THREE.Vector3(x, y, z));
      }
      return pts;
    };

    for (const z of zOffsets) {
      const pts = sampleSide(z);
      const curve = new THREE.CatmullRomCurve3(pts);
      frame.add(
        tagMesh(new THREE.Mesh(new THREE.TubeGeometry(curve, segs, cableRadius, 6, false), cableMat), {
          tintColor: cableTint,
        })
      );

      if (diagonalStays) {
        for (let k = 1; k <= stayCount; k++) {
          const frac = k * 0.125;
          const xDeck = xTower + (xAnchor - xTower) * frac;
          const p0 = new THREE.Vector3(xTower, towerH - 1.8, z);
          const p1 = new THREE.Vector3(xDeck, deckYFn(xDeck) + 1.1, z);
          const v = new THREE.Vector3().subVectors(p1, p0);
          const stay = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, v.length(), 4), cableMat), {
            tintColor: cableTint,
          });
          stay.position.copy(p0).addScaledVector(v, 0.5);
          stay.quaternion.setFromUnitVectors(UP, v.normalize());
          frame.add(stay);
        }
      }
    }

    for (const z of suspZs) {
      const pts = sampleSide(z);
      for (let i = 1; i < segs; i++) {
        const p = pts[i];
        const dy = deckYFn(p.x);
        const h = p.y - dy;
        if (h > 1.5) {
          const susp = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, h, 4), cableMat), {
            tintColor: cableTint,
          });
          susp.position.set(p.x, dy + h * 0.5, z);
          frame.add(susp);
        }
      }
    }

    if (lightMat) {
      for (const z of lightZs) {
        const pts = sampleSide(z);
        for (let i = 2; i < segs; i += 2) {
          const p = pts[i];
          const bulb = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(0.58, 6, 4), lightMat), {
            castShadow: false,
            receiveShadow: false,
          });
          bulb.position.set(p.x, p.y + 0.64, z);
          frame.add(bulb);
        }
      }
    }
  }

  // =========================================================================
  // SHARED PBR ARCHITECTURAL BRIDGE MATERIALS (STRICTLY <= 4 DC PER BRIDGE!)
  // =========================================================================
  const ashlarMaps = makeAshlarGraniteMaps();

  // 1. Weathered Ashlar Granite / Limestone Masonry (with 1:1 metric triplanar UVs + bump + vertex AO!)
  const graniteMat = new THREE.MeshStandardMaterial({
    color: 0xd8cec0,
    map: ashlarMaps.map,
    bumpMap: ashlarMaps.bumpMap,
    bumpScale: 0.24,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.58,
  });
  graniteMat.userData.metricTile = [14.0, 9.5];

  // 2. Vertex-Colored Matte Deck & Timber Surface (asphalt roadways + Brooklyn wood-plank promenade in 1 DC!)
  const matteDeckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.83,
    metalness: 0.03,
    envMapIntensity: 0.52,
  });

  // 3a. Galvanized Steel Cable & Stiffening Truss Material (Brooklyn Bridge)
  const steelCableMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.80,
    envMapIntensity: 1.35,
  });

  // 3b. Iconic "Manhattan Bridge Blue" (#4a7396) Painted Beaux-Arts Structural Steel
  const blueSteelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.30,
    metalness: 0.56,
    envMapIntensity: 1.25,
  });

  // 3c. Structural Silver-Grey Steel & Galvanized Cables (Williamsburg, Queensboro, George Washington)
  const silverSteelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.27,
    metalness: 0.78,
    envMapIntensity: 1.35,
  });

  // 4a. Warm Amber Incandescent NYC Necklace Cable Lights (Brooklyn, Manhattan, Williamsburg, Queensboro)
  const warmNecklace = new THREE.MeshStandardMaterial({
    color: 0xffe8b5,
    emissive: new THREE.Color(0xffbe55),
    emissiveIntensity: 0.0,
    roughness: 0.18,
    metalness: 0.12,
    envMapIntensity: 1.0,
  });

  // 4b. Crisp Diamond-White Hudson Skyline Necklace Lights (George Washington Bridge)
  const coolNecklace = new THREE.MeshStandardMaterial({
    color: 0xeaf6ff,
    emissive: new THREE.Color(0xb8e0ff),
    emissiveIntensity: 0.0,
    roughness: 0.16,
    metalness: 0.12,
    envMapIntensity: 1.0,
  });
  necklaceMats.push(warmNecklace, coolNecklace);

  // =========================================================================
  // 1. BROOKLYN BRIDGE (Weathered Ashlar Twin-Pointed Gothic Towers 84.3m!)
  //    4 DC: graniteMat, matteDeckMat, steelCableMat, warmNecklace
  // =========================================================================
  {
    const { frame, length, registerLocalPier } = createBridgeFrame(40.7117, -74.0036, 40.7001, -73.9896, "Brooklyn_Bridge");
    const halfL = length * 0.5;
    const xFarEnd = length * 0.475 + 11.5; // Terminates cleanly inside far Brooklyn granite anchorage (0 floating stub!)
    const deckSpanLen = xFarEnd + halfL;
    const towerX = 243; // Exact 486m East River main span
    const deckY = (x) => 11.0 + 31.5 * Math.max(0, 1 - Math.pow(x / (length * 0.52), 2));

    // Twin asphalt roadways passing cleanly THROUGH the two carved Gothic arches (z = -8.6, +8.6)
    for (const rz of [-8.6, 8.6]) {
      addContinuousDeck(frame, -halfL, xFarEnd, 8.2, deckY, matteDeckMat, {
        zCenter: rz,
        thickness: 2.1,
        segs: 36,
        topHex: 0x454c56,
        sideHex: 0x676f79,
        botHex: 0x2e343c,
        curbMat: matteDeckMat,
      });
    }

    // Outer & inner galvanized steel Warren stiffening trusses flanking the twin roadways
    const trussLines = [-13.2, -4.3, 4.3, 13.2];
    for (const tz of trussLines) {
      const isOuter = Math.abs(tz) > 10;
      const topChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 3.45, tz, 0.52, 0.52);
      frame.add(tagMesh(new THREE.Mesh(topChord, steelCableMat), { tintColor: isOuter ? 0xc2ccd6 : 0xb2bcc8 }));
      const botChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 0.75, tz, 0.65, 0.58);
      frame.add(tagMesh(new THREE.Mesh(botChord, steelCableMat), { tintColor: 0xa6b1bd }));

      for (let i = 0; i < 36; i++) {
        const x0 = -halfL + (i / 36) * deckSpanLen;
        const x1 = -halfL + ((i + 1) / 36) * deckSpanLen;
        const y0 = deckY(x0);
        const y1 = deckY(x1);
        const pA = new THREE.Vector3(x0, y0 + 0.85, tz);
        const pB = new THREE.Vector3(x1, y1 + 3.4, tz);
        const pC = new THREE.Vector3(x0, y0 + 3.4, tz);
        const pD = new THREE.Vector3(x1, y1 + 0.85, tz);
        addStrut(frame, i % 2 === 0 ? pA : pC, i % 2 === 0 ? pB : pD, 0.36, 0.36, steelCableMat, {
          tintColor: 0xb4beca,
        });
        addStrut(frame, pA, pC, 0.38, 0.38, steelCableMat, { tintColor: 0xb8c2ce });
      }
    }

    // Steel transverse floorbeams & central promenade support portal bents between the twin roadways
    for (let i = 1; i < 36; i++) {
      const x = -halfL + (i / 36) * deckSpanLen;
      if (Math.abs(Math.abs(x) - towerX) < 10.5) continue;
      const dy = deckY(x);
      addBox(frame, 0.58, 0.78, 26.8, x, dy - 0.9, 0, steelCableMat, { tintColor: 0x9aa5b2 });
      if (Math.abs(x) < length * 0.43) {
        // Cross-beam carrying the elevated wooden pedestrian promenade above the traffic!
        addBox(frame, 0.45, 0.55, 8.8, x, dy + 3.9, 0, steelCableMat, { tintColor: 0xb0bac6 });
      }
    }

    // Iconic elevated central wood-plank pedestrian promenade (cleanly segmented around the two central Gothic piers!)
    const promY = (x) => deckY(x) + 4.55;
    const promSpanRanges = [
      [-length * 0.43, -towerX - 8.2, 14],
      [-towerX + 8.2, towerX - 8.2, 22],
      [towerX + 8.2, length * 0.43, 14],
    ];
    for (const [xa, xb, pSegs] of promSpanRanges) {
      addContinuousDeck(frame, xa, xb, 5.0, promY, matteDeckMat, {
        zCenter: 0,
        thickness: 0.65,
        segs: pSegs,
        topHex: 0xc29a6c,
        sideHex: 0x9c7852,
        botHex: 0x6f553b,
        plankBands: true,
        castShadow: true,
        railMat: matteDeckMat,
        railTint: 0x8f6b47,
        railH: 1.75,
        railPosts: true,
      });
    }

    // Cantilevered wooden viewing balconies & arch-side bypass boardwalks around each Gothic tower central pier
    for (const tx of [-towerX, towerX]) {
      const py = promY(tx);
      // Manhattan & Brooklyn facing timber lookout decks hugging the central Gothic pier
      for (const sx of [-1, 1]) {
        addBox(frame, 2.2, 0.62, 7.6, tx + sx * 8.6, py, 0, matteDeckMat, { tintColor: 0xbe9668 });
      }
      // Twin side bypass boardwalks hugging the inner faces of both carved Gothic arches (z = ±4.1)
      for (const sz of [-4.1, 4.1]) {
        addBox(frame, 18.8, 0.58, 1.55, tx, py, sz, matteDeckMat, { tintColor: 0xb89062 });
        addBox(frame, 18.8, 0.28, 0.24, tx, py + 1.55, sz + (sz > 0 ? 0.68 : -0.68), matteDeckMat, {
          tintColor: 0x8a6744,
        });
      }
    }

    // Build reusable sculpted Neo-Gothic Granite Tower geometry with TRUE CARVED TWIN POINTED ARCHWAYS
    function buildGothicTowerWallGeo(depthX) {
      const wall = new THREE.Shape();
      wall.moveTo(-21.2, 33.0);
      wall.lineTo(21.2, 33.0);
      wall.lineTo(19.6, 82.4);
      wall.lineTo(-19.6, 82.4);
      wall.closePath();

      for (const centerZ of [-8.6, 8.6]) {
        const hole = new THREE.Path();
        const halfW = 4.95;
        const springY = 57.5;
        const apexY = 72.4;
        hole.moveTo(centerZ - halfW, 34.8);
        hole.lineTo(centerZ + halfW, 34.8);
        hole.lineTo(centerZ + halfW, springY);
        hole.quadraticCurveTo(centerZ + halfW * 0.92, springY + 9.6, centerZ, apexY);
        hole.quadraticCurveTo(centerZ - halfW * 0.92, springY + 9.6, centerZ - halfW, springY);
        hole.closePath();
        wall.holes.push(hole);
      }

      const geo = new THREE.ExtrudeGeometry(wall, { depth: depthX, bevelEnabled: false, curveSegments: 14 });
      geo.translate(0, 0, -depthX * 0.5);
      geo.rotateY(Math.PI * 0.5);
      return geo;
    }

    // Protruding Gothic stone voussoir arch surrounds framing BOTH pointed lancet archways
    function buildArchLintelGeo(centerZ, depthX) {
      const halfIn = 4.82;
      const halfOut = 6.0;
      const springY = 57.5;
      const apexIn = 72.4;
      const apexOut = 74.1;

      const lintel = new THREE.Shape();
      lintel.moveTo(centerZ - halfOut, springY - 1.2);
      lintel.lineTo(centerZ - halfIn, springY - 1.2);
      lintel.lineTo(centerZ - halfIn, springY);
      lintel.quadraticCurveTo(centerZ - halfIn * 0.92, springY + 9.6, centerZ, apexIn);
      lintel.quadraticCurveTo(centerZ + halfIn * 0.92, springY + 9.6, centerZ + halfIn, springY);
      lintel.lineTo(centerZ + halfIn, springY - 1.2);
      lintel.lineTo(centerZ + halfOut, springY - 1.2);
      lintel.lineTo(centerZ + halfOut, springY + 0.2);
      lintel.quadraticCurveTo(centerZ + halfOut * 0.92, springY + 10.9, centerZ, apexOut);
      lintel.quadraticCurveTo(centerZ - halfOut * 0.92, springY + 10.9, centerZ - halfOut, springY + 0.2);
      lintel.closePath();

      const geo = new THREE.ExtrudeGeometry(lintel, { depth: depthX, bevelEnabled: false, curveSegments: 14 });
      geo.translate(0, 0, -depthX * 0.5);
      geo.rotateY(Math.PI * 0.5);
      return geo;
    }

    const towerShade = [0, 84, 0.78, 1.06];
    for (const tx of [-towerX, towerX]) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, 0);

      // Stepped underwater granite masonry caisson & battered plinth base (-3.2 -> 34.8m)
      addBox(tower, 18.8, 19.2, 46.2, 0, 6.4, 0, graniteMat, {
        castShadow: true,
        tintColor: 0xc2b9ac,
        yShade: [-3, 16, 0.64, 0.95],
      });
      addBox(tower, 16.4, 18.6, 43.2, 0, 24.6, 0, graniteMat, { castShadow: true, yShade: towerShade });
      // Projecting deck-level water-table belt cornice ledge
      addBox(tower, 17.8, 1.9, 44.8, 0, 33.9, 0, graniteMat, { castShadow: true, tintColor: 0xf4eee4 });

      // Carved Twin Pointed Gothic Archway Masonry Wall (33m -> 82.4m)
      const wallMesh = tagMesh(new THREE.Mesh(buildGothicTowerWallGeo(12.2), graniteMat), {
        castShadow: true,
        yShade: towerShade,
      });
      tower.add(wallMesh);

      // Projecting Gothic voussoir arch lintels framing BOTH pointed archways
      for (const cz of [-8.6, 8.6]) {
        const lintelMesh = tagMesh(new THREE.Mesh(buildArchLintelGeo(cz, 13.7), graniteMat), {
          castShadow: true,
          tintColor: 0xf6f0e6,
          yShade: towerShade,
        });
        tower.add(lintelMesh);
      }

      // Stepped Neo-Gothic vertical masonry buttresses + arch-springing impost ledges on outer flanks & central pier
      for (const bz of [-17.4, 0, 17.4]) {
        const isCenter = bz === 0;
        addBox(tower, 15.0, 27.0, isCenter ? 5.2 : 6.2, 0, 48.2, bz, graniteMat, {
          castShadow: true,
          yShade: towerShade,
        });
        // Projecting Gothic arch-springing impost cornice ledge (y = 57.4m)
        addBox(tower, 16.0, 1.25, isCenter ? 6.0 : 7.0, 0, 57.4, bz, graniteMat, { tintColor: 0xf5efe5 });
        // Stepped buttress setback cap ledge (y = 61.8m)
        addBox(tower, 15.6, 1.15, isCenter ? 5.6 : 6.6, 0, 61.8, bz, graniteMat, { tintColor: 0xf0e9de });
        // Upper tapered buttress shaft
        addBox(tower, 13.6, 18.6, isCenter ? 4.2 : 5.0, 0, 71.2, bz, graniteMat, {
          castShadow: true,
          yShade: towerShade,
        });
      }

      // Stepped outer flank nose piers
      for (const fz of [-20.8, 20.8]) {
        addBox(tower, 10.4, 34.0, 2.2, 0, 51.0, fz, graniteMat, { yShade: towerShade });
      }

      // Multi-stepped projecting Neo-Gothic crown entablature, corbelled frieze & cornice at EXACT 84.3m!
      addBox(tower, 14.8, 1.3, 41.4, 0, 79.8, 0, graniteMat, { tintColor: 0xeae2d6 });
      addBox(tower, 13.8, 2.6, 40.4, 0, 81.6, 0, graniteMat, { yShade: towerShade });
      addBox(tower, 16.4, 1.75, 43.8, 0, 83.42, 0, graniteMat, { castShadow: true, tintColor: 0xf8f3ea });

      // 4 Steel cable saddle housings crowning the Gothic granite cornice
      for (const sz of [-13.2, -4.4, 4.4, 13.2]) {
        addBox(tower, 4.4, 1.35, 2.2, 0, 84.85, sz, steelCableMat, { tintColor: 0x9aa4b0 });
      }

      frame.add(tower);

      // Register Brooklyn Bridge Gothic Tower colliders (keeping BOTH twin roadway arches |z| ∈ [3.65, 13.55] 100% OPEN!)
      // Caisson stops at y = 34.8m (>= 5.4m below 40.2m deck!) so roadway cars NEVER trigger below-deck collisions!
      registerLocalPier(tx, 0, 18.8, 46.2, -3.2, 34.8);
      registerLocalPier(tx, -17.4, 15.0, 7.2, 34.8, 84.3); // South outer Gothic buttress pier (z ∈ [-21.0, -13.8])
      registerLocalPier(tx, 0.0, 15.0, 6.6, 34.8, 84.3);   // Central Gothic pier between twin roadways (|z| <= 3.3)
      registerLocalPier(tx, 17.4, 15.0, 7.2, 34.8, 84.3);  // North outer Gothic buttress pier (z ∈ [13.8, 21.0])
    }

    // Massive Weathered Ashlar Manhattan & Brooklyn Shore Anchorages (x = ±length * 0.475)
    // Manhattan (sx = -1): authentic open-roadway anchorage keeping twin roadways (|z| ∈ [4.2, 13.4]) 100% open sky!
    // Brooklyn far end (sx = +1): finished monumental marine granite terminal anchorage descending to y = -3.2m (0 floating stub!)
    for (const sx of [-1, 1]) {
      const ax = sx * (length * 0.475);
      const yBaseTop = Math.min(deckY(ax - 12.2), deckY(ax + 12.2)) - 1.25;
      const baseH = yBaseTop + 3.2;
      addBox(frame, 24.0, baseH, 35.2, ax, -3.2 + baseH * 0.5, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 22, 0.72, 1.02],
      });
      addBox(frame, 25.2, 1.2, 36.4, ax, yBaseTop - 0.65, 0, graniteMat, { tintColor: 0xf2ebe0 });
      registerLocalPier(ax, 0, 24.0, 35.2, -3.2, Math.max(0.5, yBaseTop - 1.6));

      // Outer North & South cable-anchor flanking piers (|z| ∈ [13.5, 17.7]) receiving outer cables z = ±13.2
      const outerH = 20.8 - yBaseTop;
      for (const sz of [-1, 1]) {
        addBox(frame, 24.0, outerH, 4.2, ax, yBaseTop + outerH * 0.5, sz * 15.6, graniteMat, {
          castShadow: true,
          yShade: [0, 22, 0.80, 1.04],
        });
        addBox(frame, 24.8, 1.1, 4.8, ax, 21.35, sz * 15.6, graniteMat, { tintColor: 0xf2ebe0 });
        addBox(frame, 5.0, 3.0, 0.8, ax, 17.2, sz * 13.45, graniteMat, { tintColor: 0xe6dfd3 });
        registerLocalPier(ax, sz * 15.6, 24.0, 4.2, yBaseTop, 21.9);
      }

      // Central cable-anchor median pier (|z| <= 3.9, clear of inner trusses ±4.3 & roadways |z| >= 4.5)
      const midH = 20.2 - yBaseTop;
      addBox(frame, 24.0, midH, 7.8, ax, yBaseTop + midH * 0.5, 0, graniteMat, {
        castShadow: true,
        yShade: [0, 22, 0.80, 1.04],
      });
      addBox(frame, 24.8, 1.0, 8.1, ax, 20.7, 0, graniteMat, { tintColor: 0xf2ebe0 });
      for (const sz of [-1, 1]) {
        addBox(frame, 5.0, 3.0, 0.7, ax, 17.2, sz * 4.15, graniteMat, { tintColor: 0xe6dfd3 });
      }
      registerLocalPier(ax, 0, 24.0, 7.8, yBaseTop, 21.2);

      if (sx === 1) {
        // Monumental harbor-water cutwater foundation & finished ashlar terminal wall capping the Brooklyn anchorage!
        addBox(frame, 28.0, 5.8, 39.2, ax, -0.3, 0, graniteMat, {
          castShadow: true,
          tintColor: 0xc0b7aa,
          yShade: [-3.2, 2.6, 0.65, 0.94],
        });
        const endWallH = 20.8 - yBaseTop;
        addBox(frame, 4.4, endWallH, 35.2, ax + 9.8, yBaseTop + endWallH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [yBaseTop, 21.5, 0.82, 1.04],
        });
        addBox(frame, 5.4, 1.25, 36.8, ax + 9.8, 21.4, 0, graniteMat, { tintColor: 0xf6f0e6 });
        registerLocalPier(ax + 9.8, 0, 4.4, 35.2, yBaseTop, 22.0);
      }
    }

    // 4 sweeping parabolic steel suspension cables + dense vertical suspenders + Roebling diagonal stay-cable web + warm amber necklace lights!
    const zCables = [-13.2, -4.4, 4.4, 13.2];
    addSuspensionCables(frame, -towerX, towerX, 84.6, deckY, zCables, steelCableMat, warmNecklace, {
      diagonalStays: true,
      stayCount: 12,
      segs: 42,
      cableRadius: 0.44,
      cableTint: 0xe6edf4,
    });
    addSideSpanCable(frame, -towerX, -length * 0.475, 84.6, 17, deckY, zCables, steelCableMat, warmNecklace, {
      diagonalStays: true,
      stayCount: 7,
      segs: 18,
      cableRadius: 0.40,
      cableTint: 0xe6edf4,
    });
    addSideSpanCable(frame, towerX, length * 0.475, 84.6, 17, deckY, zCables, steelCableMat, warmNecklace, {
      diagonalStays: true,
      stayCount: 7,
      segs: 18,
      cableRadius: 0.40,
      cableTint: 0xe6edf4,
    });
  }

  // =========================================================================
  // 2. MANHATTAN BRIDGE ("Manhattan Bridge Blue" #4a7396 Beaux-Arts Arch-Portal Towers, Twin Decks & Warm Necklace Lights!)
  //    4 DC: graniteMat, matteDeckMat, blueSteelMat, warmNecklace
  // =========================================================================
  {
    // Exact 1:1 NYC Manhattan Bridge LION right-of-way (Canal/Forsyth -> Flatbush Ext, 0 Chinatown/Confucius Plaza collisions!)
    const { frame, length, registerLocalPier } = createBridgeFrame(40.7150, -73.9949, 40.6983, -73.9857, "Manhattan_Bridge");
    const halfL = length * 0.5;
    const xFarEnd = length * 0.475 + 10.5; // Terminates cleanly inside far Brooklyn granite anchorage (0 floating stub!)
    const deckSpanLen = xFarEnd + halfL;
    const towerX = 224; // Exact 448m main span
    const deckY = (x) => 12.0 + 32.0 * Math.max(0, 1 - Math.pow(x / (length * 0.52), 2));

    const MB_BLUE = 0x4a7396;
    const MB_BLUE_LIGHT = 0x5783a8;
    const MB_BLUE_DEEP = 0x3b5e7c;

    // Lower deck (wide central roadway + 4 NYC subway tracks)
    addContinuousDeck(frame, -halfL, xFarEnd, 35.0, deckY, matteDeckMat, {
      thickness: 2.2,
      segs: 36,
      topHex: 0x444b55,
      sideHex: 0x5c6470,
      botHex: 0x2c323a,
    });

    // Upper Twin Decks (authentic Manhattan Bridge outer upper vehicular wings flanking the central lower roadway!)
    for (const uz of [-11.8, 11.8]) {
      addContinuousDeck(frame, -halfL * 0.96, xFarEnd, 9.4, (x) => deckY(x) + 6.4, matteDeckMat, {
        zCenter: uz,
        thickness: 1.5,
        segs: 34,
        topHex: 0x4a515c,
        sideHex: 0x676f7a,
        botHex: 0x303740,
        castShadow: false,
      });
    }

    // 4 Deep Manhattan-Bridge-Blue Warren Stiffening Trusses linking lower & upper twin decks
    const mbTrussZs = [-17.2, -6.4, 6.4, 17.2];
    for (const tz of mbTrussZs) {
      const topChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 8.0, tz, 0.62, 0.58);
      frame.add(tagMesh(new THREE.Mesh(topChord, blueSteelMat), { tintColor: MB_BLUE }));
      const botChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 0.9, tz, 0.78, 0.68);
      frame.add(tagMesh(new THREE.Mesh(botChord, blueSteelMat), { tintColor: MB_BLUE_DEEP }));

      for (let i = 0; i < 36; i++) {
        const x0 = -halfL + (i / 36) * deckSpanLen;
        const x1 = -halfL + ((i + 1) / 36) * deckSpanLen;
        const y0 = deckY(x0);
        const y1 = deckY(x1);
        const pA = new THREE.Vector3(x0, y0 + 1.0, tz);
        const pB = new THREE.Vector3(x1, y1 + 7.9, tz);
        const pC = new THREE.Vector3(x0, y0 + 7.9, tz);
        const pD = new THREE.Vector3(x1, y1 + 1.0, tz);
        addStrut(frame, i % 2 === 0 ? pA : pC, i % 2 === 0 ? pB : pD, 0.44, 0.44, blueSteelMat, {
          tintColor: MB_BLUE,
        });
        addStrut(frame, pA, pC, 0.48, 0.48, blueSteelMat, { tintColor: MB_BLUE });
      }
    }

    // Twin Beaux-Arts Manhattan Bridge Blue Arch-Portal Towers (102m + 110m ornamental crowns!)
    const mbCenterArchLow = buildArchPortalSpandrelGeo(5.8, 52.0, 59.5, 4.4, 4.6);
    const mbCenterArchMid = buildArchPortalSpandrelGeo(5.8, 76.0, 84.5, 5.2, 4.6);
    const mbCenterArchTop = buildArchPortalSpandrelGeo(5.8, 92.0, 100.8, 5.4, 4.8);
    const mbSideArchTop = buildArchPortalSpandrelGeo(4.8, 92.5, 100.8, 4.4, 4.4);

    for (const tx of [-towerX, towerX]) {
      // Sculpted weathered-ashlar granite water-level caisson pier (descending cleanly to y = -3.2m!)
      addBox(frame, 16.8, 23.2, 46.4, tx, 8.4, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 20, 0.68, 1.0],
      });
      addBox(frame, 18.2, 2.2, 47.8, tx, 20.5, 0, graniteMat, { tintColor: 0xf4eee4 });
      registerLocalPier(tx, 0, 16.8, 46.4, -3.2, 21.6); // Below lower deck (y ≈ 36m)

      // 4 iconic fluted Manhattan Bridge Blue vertical steel tower columns + Beaux-Arts sphere-finial crowns!
      for (const pz of [-17.2, -6.4, 6.4, 17.2]) {
        addBox(frame, 5.2, 83.0, 3.6, tx, 62.5, pz, blueSteelMat, {
          castShadow: true,
          tintColor: MB_BLUE,
          yShade: [22, 104, 0.86, 1.08],
        });
        registerLocalPier(tx, pz, 5.6, 3.6, 21.0, 104.0); // Keeps center & outer deck portals 100% OPEN!
        // Flanged architectural pilaster ribs along front/back of each column
        addBox(frame, 6.1, 80.0, 1.8, tx, 62.0, pz, blueSteelMat, { tintColor: MB_BLUE_DEEP });
        // Stepped Beaux-Arts cornice collar + cupola pedestal + crowning orb & spire finial!
        addBox(frame, 6.8, 2.3, 5.2, tx, 103.6, pz, blueSteelMat, { tintColor: MB_BLUE_LIGHT });
        const cupola = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 4.0, 8), blueSteelMat), {
          tintColor: MB_BLUE_LIGHT,
        });
        cupola.position.set(tx, 106.6, pz);
        frame.add(cupola);
        const orb = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(1.45, 8, 6), blueSteelMat), {
          tintColor: MB_BLUE_LIGHT,
        });
        orb.position.set(tx, 109.7, pz);
        frame.add(orb);
      }

      // True sculpted Beaux-Arts arched steel portal spandrels across center & upper side bays!
      for (const archGeo of [mbCenterArchLow, mbCenterArchMid, mbCenterArchTop]) {
        const am = tagMesh(new THREE.Mesh(archGeo.clone(), blueSteelMat), {
          castShadow: true,
          tintColor: MB_BLUE_LIGHT,
        });
        am.position.set(tx, 0, 0);
        frame.add(am);
      }
      for (const sideZ of [-11.8, 11.8]) {
        const sam = tagMesh(new THREE.Mesh(mbSideArchTop.clone(), blueSteelMat), { tintColor: MB_BLUE_LIGHT });
        sam.position.set(tx, 0, sideZ);
        frame.add(sam);
      }

      // Horizontal cornice tie beams + crisp X-bracing inside paired outer bays
      for (const cy of [58.0, 82.0, 100.6]) {
        addBox(frame, 5.4, 2.6, 39.2, tx, cy, 0, blueSteelMat, { tintColor: MB_BLUE });
      }
      for (const [zA, zB] of [
        [-16.8, -6.8],
        [6.8, 16.8],
      ]) {
        addXBraceZ(frame, tx, 24, 56, zA, zB, 1.05, blueSteelMat, { tintColor: MB_BLUE_DEEP });
        addXBraceZ(frame, tx, 60, 80, zA, zB, 1.05, blueSteelMat, { tintColor: MB_BLUE_DEEP });
        addXBraceZ(frame, tx, 84, 93, zA, zB, 0.95, blueSteelMat, { tintColor: MB_BLUE_DEEP });
      }
    }
    mbCenterArchLow.dispose();
    mbCenterArchMid.dispose();
    mbCenterArchTop.dispose();
    mbSideArchTop.dispose();

    // Granite shore anchorages (Manhattan open-deck; Brooklyn far end finished monumental marine terminal to y = -3.2m!)
    for (const sx of [-1, 1]) {
      const ax = sx * (length * 0.475);
      const yBaseTop = Math.min(deckY(ax - 11.2), deckY(ax + 11.2)) - 1.30;
      const baseH = yBaseTop + 3.2;
      addBox(frame, 22.0, baseH, 42.4, ax, -3.2 + baseH * 0.5, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 25, 0.72, 1.02],
      });
      addBox(frame, 23.2, 1.2, 43.6, ax, yBaseTop - 0.65, 0, graniteMat, { tintColor: 0xf2ebe0 });
      registerLocalPier(ax, 0, 22.0, 42.4, -3.2, Math.max(0.5, yBaseTop - 1.6));

      // Outer flanking cable-anchor walls (|z| ∈ [17.5, 21.3]) cleanly outside lower & upper twin decks
      const outerH = 24.4 - yBaseTop;
      for (const sz of [-1, 1]) {
        addBox(frame, 22.0, outerH, 3.8, ax, yBaseTop + outerH * 0.5, sz * 19.4, graniteMat, {
          castShadow: true,
          yShade: [0, 25, 0.80, 1.04],
        });
        addBox(frame, 23.0, 1.1, 4.6, ax, 24.95, sz * 19.4, graniteMat, { tintColor: 0xf2ebe0 });
        addBox(frame, 4.8, 3.4, 0.8, ax, 19.0, sz * 17.3, graniteMat, { tintColor: 0xe6dfd3 });
        registerLocalPier(ax, sz * 19.4, 22.0, 3.8, yBaseTop, 25.5);
      }

      // Slim inner cable-anchor divider piers aligned strictly along existing ±6.4m trusses (|z| ∈ [5.82, 6.98])
      const innerH = 21.6 - yBaseTop;
      for (const sz of [-1, 1]) {
        addBox(frame, 20.0, innerH, 0.96, ax, yBaseTop + innerH * 0.5, sz * 6.4, graniteMat, {
          castShadow: true,
          yShade: [0, 22, 0.80, 1.04],
        });
        addBox(frame, 20.8, 0.8, 1.16, ax, 22.0, sz * 6.4, graniteMat, { tintColor: 0xf2ebe0 });
        registerLocalPier(ax, sz * 6.4, 20.0, 1.0, yBaseTop, 22.4);
      }

      if (sx === 1) {
        // Monumental harbor cutwater base + finished Beaux-Arts granite terminal bulkhead capping Brooklyn anchorage!
        addBox(frame, 25.6, 5.8, 46.0, ax, -0.3, 0, graniteMat, {
          castShadow: true,
          tintColor: 0xc0b7aa,
          yShade: [-3.2, 2.6, 0.65, 0.94],
        });
        const endWallH = 24.4 - yBaseTop;
        addBox(frame, 4.2, endWallH, 42.4, ax + 8.9, yBaseTop + endWallH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [yBaseTop, 25.0, 0.82, 1.04],
        });
        addBox(frame, 5.2, 1.3, 44.0, ax + 8.9, 25.0, 0, graniteMat, { tintColor: 0xf6f0e6 });
        registerLocalPier(ax + 8.9, 0, 4.2, 42.4, yBaseTop, 25.6);
      }
    }

    // 4 Sweeping Manhattan Bridge Blue suspension cables + warm amber necklace lights!
    const zCables = [-17.2, -6.4, 6.4, 17.2];
    addSuspensionCables(frame, -towerX, towerX, 102.0, deckY, zCables, blueSteelMat, warmNecklace, {
      segs: 36,
      cableRadius: 0.44,
      cableTint: MB_BLUE_LIGHT,
    });
    addSideSpanCable(frame, -towerX, -length * 0.475, 102.0, 19, deckY, zCables, blueSteelMat, warmNecklace, {
      segs: 18,
      cableRadius: 0.40,
      cableTint: MB_BLUE_LIGHT,
    });
    addSideSpanCable(frame, towerX, length * 0.475, 102.0, 19, deckY, zCables, blueSteelMat, warmNecklace, {
      segs: 18,
      cableRadius: 0.40,
      cableTint: MB_BLUE_LIGHT,
    });
  }

  // =========================================================================
  // 3. WILLIAMSBURG BRIDGE (Cantilevered Silver-Grey Steel Truss Towers, 4-Face X-Bracing & Dual-Level Decks!)
  //    4 DC: graniteMat, matteDeckMat, silverSteelMat, warmNecklace
  // =========================================================================
  {
    const { frame, length, registerLocalPier } = createBridgeFrame(40.7176, -73.9855, 40.7103, -73.9592, "Williamsburg_Bridge");
    const halfL = length * 0.5;
    const xFarEnd = length * 0.475 + 10.5; // Terminates cleanly inside far Brooklyn granite anchorage (0 floating stub!)
    const deckSpanLen = xFarEnd + halfL;
    const towerX = 244; // Exact 488m main span
    const deckY = (x) => 12.0 + 33.0 * Math.max(0, 1 - Math.pow(x / (length * 0.52), 2));

    const WB_STEEL = 0xb4beca;
    const WB_STEEL_DEEP = 0x939fae;
    const WB_CABLE = 0xe2eaf2;

    // Dual-Level Decks: Lower wide vehicular/transit asphalt deck + Upper elevated roadway/pedestrian deck!
    addContinuousDeck(frame, -halfL, xFarEnd, 33.4, deckY, matteDeckMat, {
      thickness: 2.2,
      segs: 36,
      topHex: 0x454c56,
      sideHex: 0x676f79,
      botHex: 0x2e343c,
    });
    addContinuousDeck(frame, -halfL * 0.94, xFarEnd, 14.4, (x) => deckY(x) + 5.8, matteDeckMat, {
      thickness: 1.4,
      segs: 34,
      topHex: 0x525a65,
      sideHex: 0x727a86,
      botHex: 0x353c45,
      castShadow: false,
    });

    // Deep iconic Williamsburg 9.2m silver-grey Warren stiffening trusses along both outer flanks + overhead sway beams
    for (const tz of [-16.6, 16.6]) {
      const topChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 9.2, tz, 0.72, 0.72);
      frame.add(tagMesh(new THREE.Mesh(topChord, silverSteelMat), { tintColor: WB_STEEL }));
      const botChord = buildSweptPrismGeo(-halfL, xFarEnd, 36, (x) => deckY(x) + 0.9, tz, 0.86, 0.78);
      frame.add(tagMesh(new THREE.Mesh(botChord, silverSteelMat), { tintColor: WB_STEEL_DEEP }));

      for (let i = 0; i < 36; i++) {
        const x0 = -halfL + (i / 36) * deckSpanLen;
        const x1 = -halfL + ((i + 1) / 36) * deckSpanLen;
        const y0 = deckY(x0);
        const y1 = deckY(x1);
        const pA = new THREE.Vector3(x0, y0 + 1.0, tz);
        const pB = new THREE.Vector3(x1, y1 + 9.1, tz);
        const pC = new THREE.Vector3(x0, y0 + 9.1, tz);
        const pD = new THREE.Vector3(x1, y1 + 1.0, tz);
        addStrut(frame, i % 2 === 0 ? pA : pC, i % 2 === 0 ? pB : pD, 0.56, 0.56, silverSteelMat, {
          tintColor: WB_STEEL,
        });
        addStrut(frame, pA, pC, 0.58, 0.58, silverSteelMat, { tintColor: WB_STEEL });
      }
    }
    // Overhead lateral truss sway cross-beams tying both stiffening trusses above the upper deck
    for (let i = 2; i < 35; i += 2) {
      const x = -halfL + (i / 36) * deckSpanLen;
      if (Math.abs(Math.abs(x) - towerX) < 12) continue;
      addBox(frame, 0.75, 0.85, 33.2, x, deckY(x) + 9.1, 0, silverSteelMat, { tintColor: WB_STEEL_DEEP });
    }

    // Cantilevered Silver-Grey Splayed 8-Column Lattice Towers with FULL 4-Face X-Bracing (99m tall!)
    for (const tx of [-towerX, towerX]) {
      addBox(frame, 18.0, 23.2, 45.0, tx, 8.4, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 20, 0.68, 1.0],
      });
      addBox(frame, 19.4, 2.0, 46.6, tx, 20.4, 0, graniteMat, { tintColor: 0xf2ece2 });
      registerLocalPier(tx, 0, 18.0, 45.0, -3.2, 21.4); // Caisson strictly below decks
      registerLocalPier(tx, -16.2, 10.5, 6.4, 21.0, 99.0); // South splayed tower legs (|z| >= 13.0 -> portal OPEN!)
      registerLocalPier(tx, 16.2, 10.5, 6.4, 21.0, 99.0);  // North splayed tower legs

      const yBase = 21.0;
      const yTop = 99.0;
      const tiers = 4;

      // Splayed 4-corner battered lattice legs on North & South flanks (8 colossal steel legs total!)
      for (const side of [-1, 1]) {
        const zBOut = side * 19.4;
        const zBIn = side * 13.0;
        const zTOut = side * 16.4;
        const zTIn = side * 12.6;
        const xBHalf = 5.0;
        const xTHalf = 2.8;

        for (const sx of [-1, 1]) {
          addStrut(
            frame,
            new THREE.Vector3(tx + sx * xBHalf, yBase, zBOut),
            new THREE.Vector3(tx + sx * xTHalf, yTop, zTOut),
            2.1,
            2.1,
            silverSteelMat,
            { castShadow: true, tintColor: WB_STEEL }
          );
          addStrut(
            frame,
            new THREE.Vector3(tx + sx * xBHalf, yBase, zBIn),
            new THREE.Vector3(tx + sx * xTHalf, yTop, zTIn),
            2.1,
            2.1,
            silverSteelMat,
            { castShadow: true, tintColor: WB_STEEL }
          );
        }

        // Crisp 4-tier X-bracing on BOTH transverse (Z) and longitudinal (X) tower leg faces!
        for (let b = 0; b < tiers; b++) {
          const f0 = b / tiers;
          const f1 = (b + 1) / tiers;
          const y0 = yBase + (yTop - yBase) * f0;
          const y1 = yBase + (yTop - yBase) * f1;
          const x0 = xBHalf + (xTHalf - xBHalf) * f0;
          const x1 = xBHalf + (xTHalf - xBHalf) * f1;
          const zOut0 = zBOut + (zTOut - zBOut) * f0;
          const zIn0 = zBIn + (zTIn - zBIn) * f0;
          const zOut1 = zBOut + (zTOut - zBOut) * f1;
          const zIn1 = zBIn + (zTIn - zBIn) * f1;

          // Transverse Z-face X-braces on both East & West tower faces
          for (const sx of [-1, 1]) {
            addStrut(
              frame,
              new THREE.Vector3(tx + sx * x0, y0, zOut0),
              new THREE.Vector3(tx + sx * x1, y1, zIn1),
              0.92,
              0.92,
              silverSteelMat,
              { tintColor: WB_STEEL_DEEP }
            );
            addStrut(
              frame,
              new THREE.Vector3(tx + sx * x0, y0, zIn0),
              new THREE.Vector3(tx + sx * x1, y1, zOut1),
              0.92,
              0.92,
              silverSteelMat,
              { tintColor: WB_STEEL_DEEP }
            );
          }
          // Longitudinal X-face X-braces on outer & inner tower leg flanks
          addStrut(
            frame,
            new THREE.Vector3(tx - x0, y0, zOut0),
            new THREE.Vector3(tx + x1, y1, zOut1),
            0.92,
            0.92,
            silverSteelMat,
            { tintColor: WB_STEEL_DEEP }
          );
          addStrut(
            frame,
            new THREE.Vector3(tx + x0, y0, zOut0),
            new THREE.Vector3(tx - x1, y1, zOut1),
            0.92,
            0.92,
            silverSteelMat,
            { tintColor: WB_STEEL_DEEP }
          );
        }

        // Signature cantilevered deck-level steel support brackets projecting outward from tower legs
        const dyT = deckY(tx);
        addStrut(
          frame,
          new THREE.Vector3(tx, dyT - 8.5, zBOut),
          new THREE.Vector3(tx, dyT + 0.5, side * 22.8),
          1.4,
          1.4,
          silverSteelMat,
          { tintColor: WB_STEEL }
        );
        addBox(frame, 5.2, 1.6, 5.4, tx, dyT + 0.2, side * 20.2, silverSteelMat, { tintColor: WB_STEEL });

        // Iconic cantilevered steel saddle crown truss atop each tower leg
        addBox(frame, 8.6, 3.2, 7.6, tx, yTop + 1.2, side * 14.5, silverSteelMat, { tintColor: WB_STEEL });
      }

      // Horizontal portal cross-trusses & crisp overhead X-bracing across the roadway
      for (const cy of [57, 78, 97]) {
        addBox(frame, 6.0, 3.8, 34.8, tx, cy, 0, silverSteelMat, { tintColor: WB_STEEL });
      }
      addXBraceZ(frame, tx, 59, 76, -12.6, 12.6, 1.05, silverSteelMat, { tintColor: WB_STEEL_DEEP });
      addXBraceZ(frame, tx, 80, 95, -12.6, 12.6, 1.05, silverSteelMat, { tintColor: WB_STEEL_DEEP });
    }

    // Intermediate cantilevered approach lattice bents & stone shore anchorages (descending cleanly to y = -3.2m!)
    for (const sx of [-1, 1]) {
      const midX = sx * (towerX + (length * 0.475 - towerX) * 0.5);
      const dyMid = deckY(midX);
      for (const pz of [-15.8, 15.8]) {
        addBox(frame, 3.4, dyMid + 3.2, 3.4, midX, -3.2 + (dyMid + 3.2) * 0.5, pz, silverSteelMat, { tintColor: WB_STEEL_DEEP });
        registerLocalPier(midX, pz, 3.4, 3.4, -3.2, dyMid);
      }
      addXBraceZ(frame, midX, 4, dyMid - 1, -15.4, 15.4, 0.9, silverSteelMat, { tintColor: WB_STEEL_DEEP });

      const ax = sx * (length * 0.475);
      const yBaseTop = Math.min(deckY(ax - 11.2), deckY(ax + 11.2)) - 1.30;
      const baseH = yBaseTop + 3.2;
      addBox(frame, 22.0, baseH, 41.2, ax, -3.2 + baseH * 0.5, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 24, 0.72, 1.02],
      });
      addBox(frame, 23.2, 1.2, 42.4, ax, yBaseTop - 0.65, 0, graniteMat, { tintColor: 0xf2ebe0 });
      registerLocalPier(ax, 0, 22.0, 41.2, -3.2, Math.max(0.5, yBaseTop - 1.6));
      const wallH = 23.6 - yBaseTop;
      for (const sz of [-1, 1]) {
        addBox(frame, 22.0, wallH, 4.6, ax, yBaseTop + wallH * 0.5, sz * 18.3, graniteMat, {
          castShadow: true,
          yShade: [0, 24, 0.80, 1.04],
        });
        addBox(frame, 23.0, 1.1, 5.2, ax, 24.15, sz * 18.3, graniteMat, { tintColor: 0xf2ebe0 });
        addBox(frame, 4.6, 3.2, 1.2, ax, 18.2, sz * 15.4, graniteMat, { tintColor: 0xe6dfd3 });
        registerLocalPier(ax, sz * 18.3, 22.0, 4.6, yBaseTop, 24.7);
      }
      if (sx === 1) {
        // Monumental marine foundation + finished granite terminal bulkhead sealing the far Brooklyn anchorage!
        addBox(frame, 25.6, 5.8, 44.8, ax, -0.3, 0, graniteMat, {
          castShadow: true,
          tintColor: 0xc0b7aa,
          yShade: [-3.2, 2.6, 0.65, 0.94],
        });
        addBox(frame, 4.2, wallH, 41.2, ax + 8.9, yBaseTop + wallH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [yBaseTop, 24.2, 0.82, 1.04],
        });
        addBox(frame, 5.2, 1.25, 42.8, ax + 8.9, 24.2, 0, graniteMat, { tintColor: 0xf6f0e6 });
        registerLocalPier(ax + 8.9, 0, 4.2, 41.2, yBaseTop, 24.8);
      }
    }

    // Sweeping bright galvanized suspension cables + warm amber necklace lights!
    const zCables = [-14.8, 14.8];
    addSuspensionCables(frame, -towerX, towerX, 99.6, deckY, zCables, silverSteelMat, warmNecklace, {
      segs: 36,
      cableRadius: 0.56,
      cableTint: WB_CABLE,
    });
    addSideSpanCable(frame, -towerX, -length * 0.475, 99.6, 18, deckY, zCables, silverSteelMat, warmNecklace, {
      segs: 18,
      cableRadius: 0.50,
      cableTint: WB_CABLE,
    });
    addSideSpanCable(frame, towerX, length * 0.475, 99.6, 18, deckY, zCables, silverSteelMat, warmNecklace, {
      segs: 18,
      cableRadius: 0.50,
      cableTint: WB_CABLE,
    });
  }

  // =========================================================================
  // 4. ED KOCH QUEENSBORO (59TH ST) BRIDGE (Double-Cantilever Silver-Grey Steel Truss & 4 Finial-Topped Granite/Steel Piers!)
  //    4 DC: graniteMat, matteDeckMat, silverSteelMat, warmNecklace
  // =========================================================================
  {
    const { frame, length, registerLocalPier } = createBridgeFrame(40.7606, -73.9633, 40.7510, -73.9438, "Queensboro_Bridge");
    const halfL = length * 0.5;
    const xFarEnd = length * 0.45 + 6.0; // Terminates cleanly into Queens granite anchor pier (eliminates 91.6m floating stub!)
    const deckY = (x) => 38.0 + 6.5 * Math.cos((x / (length * 0.5)) * Math.PI * 0.5);

    const QB_STEEL = 0xb8c2ce;
    const QB_STEEL_DEEP = 0x96a2b0;
    const QB_FINIAL = 0xd2dce6;

    // Double-deck continuous swept asphalt roadways (upper & lower decks, ZERO z-fighting!)
    addContinuousDeck(frame, -halfL, xFarEnd, 29.8, deckY, matteDeckMat, {
      thickness: 2.0,
      segs: 36,
      topHex: 0x464d57,
      sideHex: 0x676f7a,
      botHex: 0x2e343d,
      railMat: silverSteelMat,
      railTint: QB_STEEL,
      railH: 2.6,
    });
    addContinuousDeck(frame, -halfL * 0.92, xFarEnd, 25.4, (x) => deckY(x) - 5.4, matteDeckMat, {
      thickness: 1.7,
      segs: 34,
      topHex: 0x3e454f,
      sideHex: 0x5c6470,
      botHex: 0x2a3038,
      castShadow: false,
    });
    // Lower cantilever chord steel box girders carrying the lower deck
    for (const gz of [-13.8, 13.8]) {
      const lowerChord = buildSweptPrismGeo(-halfL * 0.92, xFarEnd, 34, (x) => deckY(x) - 5.4, gz, 1.35, 1.15);
      frame.add(tagMesh(new THREE.Mesh(lowerChord, silverSteelMat), { tintColor: QB_STEEL_DEEP }));
    }

    // 4 Sculpted Finial-Topped Granite/Steel Cantilever Piers (Manhattan, Roosevelt Island W & E, Queens)
    const towerXs = [-length * 0.34, -length * 0.08, length * 0.09, length * 0.34];
    const qbPortalArch = buildArchPortalSpandrelGeo(12.2, 72.0, 79.5, 4.5, 4.4);

    for (const tx of towerXs) {
      // Sculpted battered ashlar granite pier + stepped cutwater base descending cleanly to y = -3.2m!
      addBox(frame, 16.4, 17.2, 38.6, tx, 5.4, 0, graniteMat, {
        castShadow: true,
        tintColor: 0xc4bbb0,
        yShade: [-3, 14, 0.66, 0.96],
      });
      addBox(frame, 14.4, 27.0, 35.4, tx, 27.0, 0, graniteMat, {
        castShadow: true,
        yShade: [14, 41, 0.82, 1.04],
      });
      addBox(frame, 16.2, 2.4, 37.6, tx, 40.8, 0, graniteMat, { tintColor: 0xf4eee4 });
      const qbLowSoffit = deckY(tx) - 8.5;
      registerLocalPier(tx, 0, 16.4, 38.6, -3.2, qbLowSoffit); // Granite pier >= 3.1m below lower deck!

      for (const pz of [-13.8, 13.8]) {
        // Tapered silver-grey steel cantilever tower post
        addBox(frame, 5.8, 64.5, 4.4, tx, 73.2, pz, silverSteelMat, {
          castShadow: true,
          tintColor: QB_STEEL,
          yShade: [41, 106, 0.88, 1.08],
        });
        registerLocalPier(tx, pz, 5.8, 4.4, qbLowSoffit, 106.0); // Outer tower posts keep roadways |z| <= 11.6 OPEN!
        // Henry Hornbostel Beaux-Arts sculpted finial crown (pedestal + lantern ring + faceted obelisk + crown orb!)
        addBox(frame, 6.8, 2.4, 5.4, tx, 106.0, pz, silverSteelMat, { tintColor: QB_FINIAL });
        const lantern = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.6, 2.6, 6), silverSteelMat), {
          tintColor: QB_STEEL_DEEP,
        });
        lantern.position.set(tx, 108.4, pz);
        frame.add(lantern);
        const finial = tagMesh(new THREE.Mesh(new THREE.ConeGeometry(2.7, 9.6, 4), silverSteelMat), {
          tintColor: QB_FINIAL,
        });
        finial.position.set(tx, 114.2, pz);
        finial.rotation.y = Math.PI * 0.25;
        frame.add(finial);
        const orb = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(0.95, 6, 4), silverSteelMat), {
          tintColor: QB_FINIAL,
        });
        orb.position.set(tx, 119.3, pz);
        frame.add(orb);
      }

      // Arched Beaux-Arts steel portal spandrel + upper portal tie beam & X-bracing between North & South posts
      const pa = tagMesh(new THREE.Mesh(qbPortalArch.clone(), silverSteelMat), { tintColor: QB_STEEL });
      pa.position.set(tx, 0, 0);
      frame.add(pa);
      addBox(frame, 5.0, 4.4, 31.8, tx, 97.5, 0, silverSteelMat, { tintColor: QB_STEEL });
      addXBraceZ(frame, tx, 79.5, 95.5, -13.2, 13.2, 1.05, silverSteelMat, { tintColor: QB_STEEL_DEEP });
    }
    qbPortalArch.dispose();

    // Shore anchor granite piers at both cantilever anchor ends
    // Manhattan (sx = -1): open lower-deck portal + open upper deck!
    // Queens far end (sx = +1): monumental harbor granite terminal pier descending to y = -3.2m (0 floating stub!)
    for (const sx of [-1, 1]) {
      const ax = sx === 1 ? length * 0.45 + 3.0 : -length * 0.45;
      const pierDepth = sx === 1 ? 20.0 : 13.0;
      const yMinDeck = Math.min(deckY(ax - 7.0), deckY(ax + 7.0));
      const yLowBot = yMinDeck - 5.4 - 1.05;
      const yUpBot = yMinDeck - 1.15;
      const baseH = yLowBot + 3.2;
      addBox(frame, pierDepth, baseH, 34.8, ax, -3.2 + baseH * 0.5, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 34, 0.72, 1.02],
      });
      addBox(frame, pierDepth + 1.4, 1.4, 36.2, ax, yLowBot - 0.75, 0, graniteMat, { tintColor: 0xf2ece2 });
      registerLocalPier(ax, 0, pierDepth, 34.8, -3.2, Math.max(0.5, yLowBot - 2.0));
      const cheekH = yUpBot - yLowBot;
      for (const sz of [-1, 1]) {
        addBox(frame, pierDepth, cheekH, 4.4, ax, yLowBot + cheekH * 0.5, sz * 15.2, graniteMat, {
          castShadow: true,
          yShade: [30, 39, 0.84, 1.04],
        });
        addBox(frame, pierDepth + 1.0, 1.0, 5.0, ax, yUpBot - 0.55, sz * 15.2, graniteMat, { tintColor: 0xf2ece2 });
        registerLocalPier(ax, sz * 15.2, pierDepth, 4.4, yLowBot, yUpBot);
      }
      if (sx === 1) {
        // Stepped underwater marine cutwater footing + finished Beaux-Arts ashlar terminal wall capping both decks!
        addBox(frame, pierDepth + 4.2, 6.2, 39.0, ax, -0.1, 0, graniteMat, {
          castShadow: true,
          tintColor: 0xc0b7aa,
          yShade: [-3.2, 3.0, 0.64, 0.94],
        });
        const yCapTop = yMinDeck + 3.6;
        const endH = yCapTop - yLowBot;
        addBox(frame, 6.8, endH, 34.8, ax + 6.6, yLowBot + endH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [yLowBot, yCapTop, 0.82, 1.05],
        });
        addBox(frame, 7.8, 1.5, 36.8, ax + 6.6, yCapTop + 0.7, 0, graniteMat, { tintColor: 0xf6f0e6 });
        for (const sz of [-1, 1]) {
          addBox(frame, 6.8, 5.4, 5.2, ax + 6.6, yCapTop + 3.4, sz * 15.2, graniteMat, { tintColor: 0xf0e9de });
        }
        registerLocalPier(ax + 6.6, 0, 6.8, 34.8, yLowBot, yCapTop + 1.5);
      }
    }

    // Undulating Double-Cantilever Upper Steel Truss Chords + Full Crisp Diagonal Truss Webbing!
    const chordSegs = 44;
    const chordPts = [];
    for (let i = 0; i <= chordSegs; i++) {
      const t = i / chordSegs;
      const x = -length * 0.45 + t * length * 0.90;
      let y = 56.5;
      for (const tx of towerXs) {
        y += 42.5 * Math.exp(-Math.pow((x - tx) / 138, 2));
      }
      chordPts.push(new THREE.Vector3(x, Math.min(102.0, y), 0));
    }

    for (const pz of [-13.8, 13.8]) {
      const shifted = chordPts.map((p) => new THREE.Vector3(p.x, p.y, pz));
      const curve = new THREE.CatmullRomCurve3(shifted);
      frame.add(
        tagMesh(new THREE.Mesh(new THREE.TubeGeometry(curve, 52, 1.02, 6, false), silverSteelMat), {
          tintColor: QB_STEEL,
        })
      );

      for (let i = 0; i < shifted.length; i++) {
        const p = shifted[i];
        const dy = deckY(p.x);
        const h = p.y - (dy - 5.4);
        // Vertical cantilever truss post spanning full lower-to-upper chord depth
        addBox(frame, 1.08, h, 1.08, p.x, dy - 5.4 + h * 0.5, pz, silverSteelMat, { tintColor: QB_STEEL });

        // Crisp Warren / Pratt cantilever diagonal X-webbing triangulating every bay!
        if (i < shifted.length - 1) {
          const pNext = shifted[i + 1];
          const dyNext = deckY(pNext.x);
          const b0 = new THREE.Vector3(p.x, dy + 0.5, pz);
          const b1 = new THREE.Vector3(pNext.x, dyNext + 0.5, pz);
          const t0 = new THREE.Vector3(p.x, p.y, pz);
          const t1 = new THREE.Vector3(pNext.x, pNext.y, pz);
          addStrut(frame, b0, t1, 0.80, 0.80, silverSteelMat, { tintColor: QB_STEEL_DEEP });
          addStrut(frame, t0, b1, 0.80, 0.80, silverSteelMat, { tintColor: QB_STEEL_DEEP });
        }

        // Warm architectural contour lamps along sweeping upper double-cantilever profile
        if (i % 3 === 0) {
          const lamp = tagMesh(new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 4), warmNecklace), {
            castShadow: false,
            receiveShadow: false,
          });
          lamp.position.set(p.x, p.y + 0.9, pz);
          frame.add(lamp);
        }
      }
    }

    // Overhead lateral cross-bracing linking North & South cantilever trusses
    for (let i = 2; i < chordPts.length - 2; i += 2) {
      const p = chordPts[i];
      addBox(frame, 1.05, 1.05, 27.6, p.x, p.y - 0.5, 0, silverSteelMat, { tintColor: QB_STEEL_DEEP });
    }
  }

  // =========================================================================
  // 5. GEORGE WASHINGTON BRIDGE (Monumental 184m Exposed-Steel X-Braced Art Deco Twin Towers, Double Deck & Sweeping Twin Main Cables!)
  //    4 DC: graniteMat, matteDeckMat, silverSteelMat, coolNecklace
  // =========================================================================
  {
    const { frame, length, registerLocalPier } = createBridgeFrame(40.8492, -73.9410, 40.8535, -73.9648, "George_Washington_Bridge");
    const halfL = length * 0.5;
    const xFarEnd = length * 0.475 + 10.5; // Terminates cleanly inside far NJ granite anchorage (eliminates 40.6m floating stub!)
    const towerX = 533; // Exact 1,067m Hudson River main span
    const deckY = (x) => 56.0 + 11.0 * Math.max(0, 1 - Math.pow(x / (length * 0.52), 2));

    const GWB_STEEL = 0xb8c3cf;
    const GWB_STEEL_DEEP = 0x95a1b0;
    const GWB_CABLE = 0xe4ecf4;

    // Double-Deck Hudson Crossing: Upper 8-lane asphalt highway + Martha Washington lower 6-lane highway!
    addContinuousDeck(frame, -halfL, xFarEnd, 36.0, deckY, matteDeckMat, {
      thickness: 2.3,
      segs: 38,
      topHex: 0x464d57,
      sideHex: 0x67707b,
      botHex: 0x2e353e,
      railMat: silverSteelMat,
      railTint: GWB_CABLE,
      railH: 2.7,
    });
    addContinuousDeck(frame, -halfL * 0.92, xFarEnd, 31.8, (x) => deckY(x) - 9.0, matteDeckMat, {
      thickness: 1.9,
      segs: 36,
      topHex: 0x3e454f,
      sideHex: 0x5c6470,
      botHex: 0x2a3038,
      castShadow: false,
      railMat: silverSteelMat,
      railTint: GWB_STEEL_DEEP,
      railH: 8.8,
      trussH: 8.8,
      trussZOffsets: [-16.6, 16.6],
    });

    // Signature GWB Art Deco Curved Steel Arch Portal framing the highway beneath y = 86m!
    const gwbRoadwayArch = buildArchPortalSpandrelGeo(13.6, 74.0, 86.5, 9.2, 8.2);

    // Monumental 184m Exposed-Steel X-Braced Art Deco Twin Towers!
    for (const tx of [-towerX, towerX]) {
      // Sculpted ashlar granite waterline base caisson descending cleanly to y = -3.2m!
      addBox(frame, 23.6, 19.2, 58.6, tx, 6.4, 0, graniteMat, {
        castShadow: true,
        yShade: [-3, 16, 0.66, 1.0],
      });
      addBox(frame, 25.0, 2.2, 60.0, tx, 16.6, 0, graniteMat, { tintColor: 0xf4eee4 });
      registerLocalPier(tx, 0, 23.6, 58.6, -3.2, 17.7); // Waterline caisson far below lower deck (~48m)
      registerLocalPier(tx, -18.5, 10.0, 8.8, 17.5, 183.0); // South tower leg complex (|z| >= 14.1 -> roadways OPEN!)
      registerLocalPier(tx, 18.5, 10.0, 8.8, 17.5, 183.0);  // North tower leg complex

      const yBase = 17.5;
      const yTop = 183.0;
      const legLevels = [18, 46, 74, 102, 130, 156, 181];

      // 8 colossal slightly-battered exposed vertical steel columns (2 front/back x 4 transverse legs!)
      const zLegPairs = [
        [-22.8, -20.6],
        [-14.2, -13.4],
        [14.2, 13.4],
        [22.8, 20.6],
      ];
      const xBHalf = 4.2;
      const xTHalf = 3.0;

      for (const [zB, zT] of zLegPairs) {
        for (const sx of [-1, 1]) {
          addStrut(
            frame,
            new THREE.Vector3(tx + sx * xBHalf, yBase, zB),
            new THREE.Vector3(tx + sx * xTHalf, yTop, zT),
            2.9,
            2.7,
            silverSteelMat,
            { castShadow: true, tintColor: GWB_STEEL }
          );
        }
      }

      // Full 6-bay exposed Art Deco X-bracing on BOTH transverse (Z) faces AND longitudinal (X) outer flanks!
      for (let k = 0; k < legLevels.length; k++) {
        const cy = legLevels[k];
        const fk = (cy - yBase) / (yTop - yBase);
        const xk = xBHalf + (xTHalf - xBHalf) * fk;
        const zOutK = 22.8 + (20.6 - 22.8) * fk;
        const zInK = 14.2 + (13.4 - 14.2) * fk;

        // Horizontal ties between paired outer legs at every tier
        for (const side of [-1, 1]) {
          addBox(frame, xk * 2 + 1.8, 3.6, zOutK - zInK + 3.2, tx, cy, side * ((zOutK + zInK) * 0.5), silverSteelMat, {
            tintColor: GWB_STEEL,
          });
        }

        if (k < legLevels.length - 1) {
          const yNext = legLevels[k + 1];
          const fNext = (yNext - yBase) / (yTop - yBase);
          const xNext = xBHalf + (xTHalf - xBHalf) * fNext;
          const zOutN = 22.8 + (20.6 - 22.8) * fNext;
          const zInN = 14.2 + (13.4 - 14.2) * fNext;

          for (const side of [-1, 1]) {
            // Transverse X-bracing on both river faces (East & West) of each outer leg
            for (const sx of [-1, 1]) {
              addStrut(
                frame,
                new THREE.Vector3(tx + sx * xk, cy + 1.5, side * zOutK),
                new THREE.Vector3(tx + sx * xNext, yNext - 1.5, side * zInN),
                1.35,
                1.35,
                silverSteelMat,
                { tintColor: GWB_STEEL_DEEP }
              );
              addStrut(
                frame,
                new THREE.Vector3(tx + sx * xk, cy + 1.5, side * zInK),
                new THREE.Vector3(tx + sx * xNext, yNext - 1.5, side * zOutN),
                1.35,
                1.35,
                silverSteelMat,
                { tintColor: GWB_STEEL_DEEP }
              );
            }
            // Longitudinal X-bracing on North & South outer flanks
            addStrut(
              frame,
              new THREE.Vector3(tx - xk, cy + 1.5, side * zOutK),
              new THREE.Vector3(tx + xNext, yNext - 1.5, side * zOutN),
              1.35,
              1.35,
              silverSteelMat,
              { tintColor: GWB_STEEL_DEEP }
            );
            addStrut(
              frame,
              new THREE.Vector3(tx + xk, cy + 1.5, side * zOutK),
              new THREE.Vector3(tx - xNext, yNext - 1.5, side * zOutN),
              1.35,
              1.35,
              silverSteelMat,
              { tintColor: GWB_STEEL_DEEP }
            );
          }
        }
      }

      // Signature GWB Curved Art Deco Steel Arch Portal above the upper highway!
      const archMesh = tagMesh(new THREE.Mesh(gwbRoadwayArch.clone(), silverSteelMat), {
        castShadow: true,
        tintColor: GWB_STEEL,
      });
      archMesh.position.set(tx, 0, 0);
      frame.add(archMesh);

      // Massive overhead center portal beams & colossal 3-bay X-bracing (y = 86m -> 181m)
      const portalLevels = [86, 118, 150, 181];
      for (let k = 0; k < portalLevels.length; k++) {
        const cy = portalLevels[k];
        const fk = (cy - yBase) / (yTop - yBase);
        const zSpan = (22.8 + (20.6 - 22.8) * fk) * 2 + 3.0;
        addBox(frame, 8.2, 6.0, zSpan, tx, cy, 0, silverSteelMat, { tintColor: GWB_STEEL });
        if (k < portalLevels.length - 1) {
          addXBraceZ(frame, tx, cy + 2.8, portalLevels[k + 1] - 2.8, -13.5, 13.5, 1.85, silverSteelMat, {
            tintColor: GWB_STEEL_DEEP,
          });
        }
      }

      // Stepped Art Deco Tower Crown Coping at exact 184m + 4 massive cable saddle housings!
      addBox(frame, 9.8, 2.4, 48.0, tx, 183.4, 0, silverSteelMat, { tintColor: GWB_CABLE });
      for (const sz of [-19.6, -16.8, 16.8, 19.6]) {
        addBox(frame, 6.4, 2.0, 2.2, tx, 185.2, sz, silverSteelMat, { tintColor: GWB_STEEL_DEEP });
      }
    }
    gwbRoadwayArch.dispose();

    // Monumental Washington Heights & Palisades granite shoreline anchorages
    // Manhattan (sx = -1): Twin flanking cable-anchor pylons (|z| ∈ [16.7, 24.1]) framing a 33.4m-wide OPEN arched portal!
    // NJ far end (sx = +1): Monumental Palisades ashlar granite cliff-pier terminal anchorage descending into Hudson water (y = -3.2m)!
    const gwbAncYUpBot = Math.min(deckY(-length * 0.475 - 11.2), deckY(-length * 0.475 + 11.2)) - 1.25;
    const gwbAncArchGeo = buildArchPortalSpandrelGeo(16.75, gwbAncYUpBot - 1.95, gwbAncYUpBot, 1.2, 21.4);
    for (const sx of [-1, 1]) {
      const ax = sx * (length * 0.475);
      const pylonH = gwbAncYUpBot + 3.2;
      for (const sz of [-1, 1]) {
        addBox(frame, 22.0, pylonH, 7.4, ax, -3.2 + pylonH * 0.5, sz * 20.4, graniteMat, {
          castShadow: true,
          yShade: [-3, 55, 0.70, 1.04],
        });
        addBox(frame, 23.4, 1.8, 8.4, ax, gwbAncYUpBot - 0.95, sz * 20.4, graniteMat, { tintColor: 0xf2ece2 });
        registerLocalPier(ax, sz * 20.4, 22.0, 7.4, -3.2, gwbAncYUpBot); // Flanking pylons keep Manhattan 33.4m portal OPEN!
      }
      const ancArch = tagMesh(new THREE.Mesh(gwbAncArchGeo.clone(), graniteMat), {
        castShadow: true,
        tintColor: 0xeee6d8,
      });
      ancArch.position.set(ax, 0, 0);
      frame.add(ancArch);

      if (sx === 1) {
        // Monumental NJ Palisades marine foundation & solid stone terminal cliff-anchorage capping both upper & lower decks!
        const yLowSoffit = gwbAncYUpBot - 9.0;
        addBox(frame, 26.8, 6.8, 52.8, ax, 0.2, 0, graniteMat, {
          castShadow: true,
          tintColor: 0xc0b7aa,
          yShade: [-3.2, 3.6, 0.64, 0.94],
        });
        const cliffH = yLowSoffit + 3.2;
        addBox(frame, 22.0, cliffH, 48.2, ax, -3.2 + cliffH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [-3.2, yLowSoffit, 0.68, 1.00],
        });
        addBox(frame, 23.4, 1.6, 49.6, ax, yLowSoffit - 0.8, 0, graniteMat, { tintColor: 0xf2ece2 });
        const yCapTop = gwbAncYUpBot + 5.2;
        const capH = yCapTop - yLowSoffit;
        addBox(frame, 6.4, capH, 48.2, ax + 7.8, yLowSoffit + capH * 0.5, 0, graniteMat, {
          castShadow: true,
          yShade: [yLowSoffit, yCapTop, 0.80, 1.06],
        });
        addBox(frame, 7.6, 1.8, 50.2, ax + 7.8, yCapTop + 0.85, 0, graniteMat, { tintColor: 0xf6f0e6 });
        for (const sz of [-1, 1]) {
          addBox(frame, 8.2, 4.8, 8.2, ax + 7.2, yCapTop + 3.2, sz * 20.4, graniteMat, { tintColor: 0xf2ece2 });
        }
        registerLocalPier(ax, 0, 22.0, 48.2, -3.2, yLowSoffit);
        registerLocalPier(ax + 7.8, 0, 6.4, 48.2, yLowSoffit, yCapTop + 1.8);
      }
    }
    gwbAncArchGeo.dispose();

    // Authentic Sweeping Paired Twin Main Cables (4 massive cables in 2 North/South pairs!) + suspenders & night necklace lights!
    const zTwinCables = [-19.6, -16.8, 16.8, 19.6];
    const zSusp = [-18.2, 18.2];
    addSuspensionCables(frame, -towerX, towerX, 184.4, deckY, zTwinCables, silverSteelMat, coolNecklace, {
      segs: 44,
      cableRadius: 0.56,
      cableTint: GWB_CABLE,
      suspenderZOffsets: zSusp,
      lightZOffsets: zSusp,
    });
    addSideSpanCable(frame, -towerX, -length * 0.475, 184.4, 55, deckY, zTwinCables, silverSteelMat, coolNecklace, {
      segs: 18,
      cableRadius: 0.52,
      cableTint: GWB_CABLE,
      suspenderZOffsets: zSusp,
      lightZOffsets: zSusp,
    });
    addSideSpanCable(frame, towerX, length * 0.475, 184.4, 55, deckY, zTwinCables, silverSteelMat, coolNecklace, {
      segs: 18,
      cableRadius: 0.52,
      cableTint: GWB_CABLE,
      suspenderZOffsets: zSusp,
      lightZOffsets: zSusp,
    });
  }

  // Batch every bridge's static geometry cleanly by material (EXACTLY 4 DC per bridge = 20 total DC!)
  for (const bridgeFrame of group.children) {
    batchMeshesByMaterial(bridgeFrame);
  }

  _cachedBridgePierColliders = bridgePierColliders;

  function update(nightFactor) {
    const nf = THREE.MathUtils.clamp(nightFactor || 0, 0, 1);
    for (const m of necklaceMats) {
      m.emissiveIntensity = nf * 3.4;
    }
  }

  return { group, update, getBridgePierColliders: () => bridgePierColliders };
}
