import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

/**
 * Seeded Procedural Underground NYC Subway Station Dungeon & Irregular Lower Manhattan Back-Alleys
 * (`src/world/subwayDungeon.js` — Phase 25)
 * ----------------------------------------------------------------------------
 * - 100% dry underground subway chamber anchored below SoHo Broadway (subY = surfaceY - 8.2m, ceilY = subY + 4.2m).
 * - Seeded PRNG (`mulberry32(seed)`) randomizes:
 *     * 2 of 4 flanking passage gates/rubble blockades
 *     * 2 open bypass car doors on the abandoned 3-car MTA train
 *     * 3 glowing Ammo/Med Supply Crates (`[E]` pickup -> +35 HP & refill)
 *     * 8 underground Zombie Ambush Spawn Points
 * - Includes street-level irregular Chinatown/SoHo back-alley cover props (dumpsters, containers, sandbags, fences).
 * - Strict draw-call budget: <= 6 DCs total (underground hidden when player > 130m away or in Commander view!).
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class VertGeo {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.col = [];
    this._c = new THREE.Color();
  }
  _push(a, b, c, hex, shade, u0 = 0, v0 = 0, u1 = 1, v1 = 0, u2 = 1, v2 = 1) {
    this._c.setHex(hex);
    const r = Math.min(1, this._c.r * shade);
    const g = Math.min(1, this._c.g * shade);
    const bl = Math.min(1, this._c.b * shade);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.uv.push(u0, v0, u1, v1, u2, v2);
    this.col.push(r, g, bl, r, g, bl, r, g, bl);
  }
  quad(a, b, c, d, hex, shade = 1.0, uvScaleU = 1, uvScaleV = 1) {
    this._push(a, b, c, hex, shade, 0, 0, uvScaleU, 0, uvScaleU, uvScaleV);
    this._push(a, c, d, hex, shade, 0, 0, uvScaleU, uvScaleV, 0, uvScaleV);
  }
  box(cx, cy, cz, sx, sy, sz, hex, inward = false, uvScale = 0.25) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const p000 = [cx - hx, cy - hy, cz - hz], p100 = [cx + hx, cy - hy, cz - hz];
    const p110 = [cx + hx, cy + hy, cz - hz], p010 = [cx - hx, cy + hy, cz - hz];
    const p001 = [cx - hx, cy - hy, cz + hz], p101 = [cx + hx, cy - hy, cz + hz];
    const p111 = [cx + hx, cy + hy, cz + hz], p011 = [cx - hx, cy + hy, cz + hz];
    const uX = Math.max(1, sx * uvScale), uY = Math.max(1, sy * uvScale), uZ = Math.max(1, sz * uvScale);
    if (inward) {
      this.quad(p010, p110, p111, p011, hex, 0.72, uX, uZ); // ceiling down
      this.quad(p001, p101, p100, p000, hex, 0.85, uX, uZ); // floor up
      this.quad(p011, p111, p101, p001, hex, 0.92, uX, uY); // +z inward
      this.quad(p110, p010, p000, p100, hex, 0.92, uX, uY); // -z inward
      this.quad(p111, p110, p100, p101, hex, 0.88, uZ, uY); // +x inward
      this.quad(p010, p011, p001, p000, hex, 0.88, uZ, uY); // -x inward
    } else {
      this.quad(p011, p111, p110, p010, hex, 1.05, uX, uZ);
      this.quad(p000, p100, p101, p001, hex, 0.55, uX, uZ);
      this.quad(p001, p101, p111, p011, hex, 0.90, uX, uY);
      this.quad(p100, p000, p010, p110, hex, 0.76, uX, uY);
      this.quad(p101, p100, p110, p111, hex, 0.82, uZ, uY);
      this.quad(p000, p001, p011, p010, hex, 0.78, uZ, uY);
    }
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

function makeSubwayTileTexture() {
  const W = 256, H = 256;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / 32);
    const ly = y % 32;
    const isBand = row === 2 || row === 5;
    const grime = 0.72 + 0.28 * Math.min(1, y / (H * 0.55));
    for (let x = 0; x < W; x++) {
      const off = (row % 2) * 32;
      const lx = (x + off) % 64;
      const mortar = ly < 2 || lx < 2;
      const n = ((x * 374761393 + y * 668265263) ^ (x * y)) & 255;
      const jit = (n / 255 - 0.5) * 14;
      let r = 198, g = 200, b = 186;
      if (isBand) { r = 42; g = 104; b = 82; }
      if (mortar) { r = 74; g = 78; b = 72; }
      const idx = (y * W + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round((r + jit) * grime)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((g + jit) * grime)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round((b + jit) * grime)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeStationSignTexture() {
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#111518";
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "#e5e7eb";
      ctx.fillRect(10, 14, 492, 4);
      // Iconic blue MTA C/E line bullets
      for (const [cx, lbl] of [[52, "C"], [104, "E"]]) {
        ctx.fillStyle = "#0039a6";
        ctx.beginPath();
        ctx.arc(cx, 66, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 28px Helvetica, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(lbl, cx, 67);
      }
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 36px Helvetica, Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("SPRING ST", 148, 56);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 18px Helvetica, Arial, sans-serif";
      ctx.fillText("DOWNTOWN · SOHO", 150, 94);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }
  }
  const d = new Uint8Array([18, 22, 26, 255]);
  const tex = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function makeMtaTrainTexture() {
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext("2d");
    if (ctx) {
      // Brushed stainless steel base + horizontal fluting lines
      const gr = ctx.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, "#aeb8c0");
      gr.addColorStop(0.5, "#8f9aa3");
      gr.addColorStop(1, "#67727b");
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      for (let y = 148; y < 236; y += 8) ctx.fillRect(0, y, 512, 2);
      ctx.fillStyle = "rgba(0,0,0,0.14)";
      for (let y = 151; y < 239; y += 8) ctx.fillRect(0, y, 512, 2);
      // Iconic MTA blue belt stripe
      ctx.fillStyle = "#164685";
      ctx.fillRect(0, 128, 512, 24);
      // Dark window band + 6 recessed tinted bays + 2 center sliding door seams
      const drawWin = (x, y, w, h, lit = false) => {
        ctx.fillStyle = "#1b2126";
        ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
        ctx.fillStyle = lit ? "#856a3b" : "#0e1721";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "rgba(180,210,240,0.12)";
        ctx.fillRect(x + 2, y + 2, w - 4, 12);
      };
      // Left doors
      ctx.fillStyle = "#5d6871";
      ctx.fillRect(18, 42, 62, 186);
      ctx.strokeStyle = "#11161b";
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 42, 62, 186);
      ctx.beginPath(); ctx.moveTo(49, 42); ctx.lineTo(49, 228); ctx.stroke();
      drawWin(24, 58, 19, 54); drawWin(55, 58, 19, 54);
      // Mid passenger windows
      drawWin(96, 56, 56, 56);
      drawWin(166, 56, 56, 56);
      // Center doors
      ctx.fillStyle = "#5d6871";
      ctx.fillRect(236, 42, 62, 186);
      ctx.strokeRect(236, 42, 62, 186);
      ctx.beginPath(); ctx.moveTo(267, 42); ctx.lineTo(267, 228); ctx.stroke();
      drawWin(242, 58, 19, 54); drawWin(273, 58, 19, 54);
      // Right passenger windows
      drawWin(314, 56, 56, 56);
      drawWin(384, 56, 56, 56);
      // Right doors
      ctx.fillStyle = "#5d6871";
      ctx.fillRect(452, 42, 46, 186);
      ctx.strokeRect(452, 42, 46, 186);
      drawWin(460, 58, 30, 54);
      // Amber destination LED strip
      ctx.fillStyle = "#111518";
      ctx.fillRect(156, 26, 76, 16);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(162, 30, 64, 8);
      // Subtle lower grime band
      ctx.fillStyle = "rgba(28,24,18,0.38)";
      ctx.fillRect(0, 226, 512, 30);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }
  }
  const d = new Uint8Array([140, 150, 160, 255]);
  const tex = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

export function createSubwayDungeon({
  sampleTerrain,
  anchorLat = 40.72180,
  anchorLon = -73.99985,
  seed = 20261230,
} = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Subway_Dungeon_Root";

  const undergroundGroup = new THREE.Group();
  undergroundGroup.name = "Subway_Underground_Chambers";
  undergroundGroup.visible = false;
  group.add(undergroundGroup);

  const alleyGroup = new THREE.Group();
  alleyGroup.name = "LowerManhattan_Irregular_Alleys";
  group.add(alleyGroup);

  const anchor = latLonToLocal(anchorLat, anchorLon);
  const chinatown = latLonToLocal(40.71550, -73.99850);
  const ax = anchor.x;
  const az = anchor.z;
  const surfaceY = (typeof sampleTerrain === "function" ? sampleTerrain(ax, az) : 4.5) + 0.44;
  const subY = surfaceY - 8.2;
  const ceilH = 4.3;
  const ceilY = subY + ceilH;

  const tileTex = makeSubwayTileTexture();
  const tileMat = new THREE.MeshStandardMaterial({
    map: tileTex,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.45,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.48,
    envMapIntensity: 0.65,
  });
  const emissiveMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: new THREE.Color(0x10b981),
    emissiveIntensity: 0.75,
    roughness: 0.42,
    metalness: 0.35,
  });

  const signTex = makeStationSignTexture();
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const signGeo = new THREE.BoxGeometry(3.8, 0.72, 0.14);
  const trainTex = makeMtaTrainTexture();
  const trainBodyMat = new THREE.MeshStandardMaterial({
    map: trainTex,
    roughness: 0.44,
    metalness: 0.62,
    envMapIntensity: 0.7,
  });
  const trainCarGeo = new THREE.BoxGeometry(2.8, 2.6, 14.6);
  const sharedCrateGeo = new THREE.BoxGeometry(1.15, 0.78, 0.82);

  // Entrance kiosk at street level (offset slightly onto Broadway open edge)
  const kioskX = ax + 8.0;
  const kioskZ = az + 14.0;
  const kioskY = (typeof sampleTerrain === "function" ? sampleTerrain(kioskX, kioskZ) : surfaceY - 0.44) + 0.44;

  // Dynamic seeded state
  let currentSeed = seed >>> 0;
  let crates = []; // { id, x, y, z, looted, mesh }
  let ambushPoints = []; // { x, y, z }
  let blockedGates = []; // { minX, maxX, minZ, maxZ }
  let pillars = []; // { x, z, r }
  let dynamicMeshes = [];
  let crateMeshGroup = new THREE.Group();
  undergroundGroup.add(crateMeshGroup);

  // Build street-level entrance kiosk + irregular Lower Manhattan alleys ONCE
  function buildStreetKioskAndAlleys() {
    const g = new VertGeo();
    // Classic NYC pine-green iron subway kiosk railing + twin glowing green globes
    g.box(kioskX, kioskY + 0.55, kioskZ - 2.4, 3.8, 1.1, 0.25, 0x275641);
    g.box(kioskX - 1.8, kioskY + 0.55, kioskZ, 0.25, 1.1, 4.8, 0x275641);
    g.box(kioskX + 1.8, kioskY + 0.55, kioskZ, 0.25, 1.1, 4.8, 0x275641);
    g.box(kioskX - 1.8, kioskY + 2.1, kioskZ + 2.2, 0.18, 2.2, 0.18, 0x1e3f30);
    g.box(kioskX + 1.8, kioskY + 2.1, kioskZ + 2.2, 0.18, 2.2, 0.18, 0x1e3f30);
    g.box(kioskX, kioskY + 2.9, kioskZ + 2.2, 3.8, 0.55, 0.26, 0x191f23);
    // Dark stairwell pit visual slab
    g.box(kioskX, kioskY + 0.04, kioskZ, 3.3, 0.08, 4.4, 0x0b1218);
    // Irregular Chinatown / SoHo side-alley cover props (strictly outside main Broadway/avenue center corridor!)
    const alleyRng = mulberry32(99173);
    const anchors = [
      { cx: chinatown.x, cz: chinatown.z },
      { cx: ax, cz: az },
    ];
    for (const anc of anchors) {
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + (alleyRng() - 0.5) * 0.35;
        const rad = 24 + alleyRng() * 52;
        const px = anc.cx + Math.cos(ang) * rad;
        const pz = anc.cz + Math.sin(ang) * rad;
        // Keep central driving lanes clear so vehicles never clip blank fences mid-avenue!
        if (Math.abs(px - anc.cx) < 16.5) continue;
        const py = (typeof sampleTerrain === "function" ? sampleTerrain(px, pz) : surfaceY) + 0.35;
        const pick = i % 4;
        if (pick === 0) {
          g.box(px, py + 0.68, pz, 1.9, 1.32, 1.25, 0x2c4b37);
          g.box(px, py + 1.38, pz, 1.96, 0.12, 1.32, 0x1d2326);
        } else if (pick === 1) {
          g.box(px, py + 1.15, pz, 3.2, 2.2, 1.9, alleyRng() > 0.5 ? 0x6b3a2e : 0x34495e);
        } else if (pick === 2) {
          g.box(px, py + 0.40, pz, 2.6, 0.80, 0.60, 0x9c8b68);
        } else {
          // Low concrete-and-steel tactical barricade (never a 1.9m opaque blank wall!)
          g.box(px, py + 0.42, pz, 2.8, 0.82, 0.38, 0x646b73);
          g.box(px, py + 0.90, pz, 2.8, 0.18, 0.30, 0xd97706);
        }
      }
    }
    const mesh = new THREE.Mesh(g.toGeometry(), metalMat);
    mesh.name = "LowerManhattan_Alleys_And_SubwayKiosk";
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    alleyGroup.add(mesh);

    // Glowing twin green entrance globes
    const globes = new VertGeo();
    globes.box(kioskX - 1.8, kioskY + 3.25, kioskZ + 2.2, 0.46, 0.46, 0.46, 0x34d399);
    globes.box(kioskX + 1.8, kioskY + 3.25, kioskZ + 2.2, 0.46, 0.46, 0.46, 0x34d399);
    const globeMesh = new THREE.Mesh(globes.toGeometry(), emissiveMat);
    globeMesh.name = "SubwayKiosk_GreenGlobes";
    alleyGroup.add(globeMesh);
  }
  buildStreetKioskAndAlleys();

  function clearDynamic() {
    for (const m of dynamicMeshes) {
      undergroundGroup.remove(m);
      if (m.userData?.ownsGeo !== false) m.geometry?.dispose?.();
    }
    dynamicMeshes = [];
    while (crateMeshGroup.children.length > 0) {
      crateMeshGroup.children.pop();
    }
    crates = [];
    ambushPoints = [];
    blockedGates = [];
    pillars = [];
  }

  function regenerate(nextSeed = (currentSeed + 1) >>> 0) {
    clearDynamic();
    currentSeed = nextSeed >>> 0;
    const rng = mulberry32(currentSeed);

    const tileG = new VertGeo();
    const metalG = new VertGeo();
    const trainG = new VertGeo();
    const lightG = new VertGeo();

    // 1. Main Island Platform & Twin Track Hall: 26m wide (X: ax-13..ax+13) x 92m long (Z: az-46..az+46)
    tileG.box(ax, subY + ceilH * 0.5, az, 26.0, ceilH, 92.0, 0xd9ddd4, true, 0.22);
    // Raised center island platform (X: ax-6..ax+6, Z: az-36..az+36, +0.9m above rails)
    tileG.box(ax, subY + 0.45, az, 11.6, 0.9, 72.0, 0x8e928c, false, 0.25);
    // Yellow tactile edge strips along both sides of the platform
    metalG.box(ax - 5.65, subY + 0.91, az, 0.42, 0.04, 72.0, 0xeab308);
    metalG.box(ax + 5.65, subY + 0.91, az, 0.42, 0.04, 72.0, 0xeab308);

    // Track bed rails & ties (west X=ax-9.5, east X=ax+9.5)
    for (const side of [-1, 1]) {
      const tx = ax + side * 9.5;
      metalG.box(tx - 0.72, subY + 0.08, az, 0.14, 0.14, 90.0, 0x6b7280);
      metalG.box(tx + 0.72, subY + 0.08, az, 0.14, 0.14, 90.0, 0x6b7280);
      for (let zOff = -42; zOff <= 42; zOff += 2.8) {
        metalG.box(tx, subY + 0.03, az + zOff, 2.2, 0.06, 0.28, 0x3b2f26);
      }
    }

    // Riveted pine-green steel I-beam columns down the island platform
    for (let zOff = -30; zOff <= 30; zOff += 10) {
      for (const s of [-1, 1]) {
        const px = ax + s * 3.8;
        const pz = az + zOff;
        metalG.box(px, subY + 0.9 + (ceilH - 0.9) * 0.5, pz, 0.42, ceilH - 0.9, 0.42, 0x275641);
        pillars.push({ x: px, z: pz, r: 0.45 });
      }
    }

    // Turnstiles near center mezzanine exit (Z: az+6..az+18)
    for (let tx = -4.0; tx <= 4.0; tx += 1.6) {
      metalG.box(ax + tx, subY + 1.45, az + 14.0, 0.28, 1.1, 0.95, 0x94a3b8);
    }

    // Seeded Randomization 1: Block 2 of 4 flanking alcoves/passages with concrete rubble/steel gates!
    const gateCandidates = [
      { x: ax - 3.5, z: az - 20, sx: 4.5, sz: 1.8 },
      { x: ax + 3.5, z: az - 20, sx: 4.5, sz: 1.8 },
      { x: ax - 3.5, z: az + 24, sx: 4.5, sz: 1.8 },
      { x: ax + 3.5, z: az + 24, sx: 4.5, sz: 1.8 },
    ];
    const shuffledIdx = [0, 1, 2, 3].sort(() => rng() - 0.5);
    for (let k = 0; k < 2; k++) {
      const gDef = gateCandidates[shuffledIdx[k]];
      metalG.box(gDef.x, subY + 2.0, gDef.z, gDef.sx, 2.2, gDef.sz, 0x5c574f);
      metalG.box(gDef.x, subY + 1.4, gDef.z + 0.95, gDef.sx, 0.25, 0.14, 0xd97706);
      blockedGates.push({
        minX: gDef.x - gDef.sx * 0.5,
        maxX: gDef.x + gDef.sx * 0.5,
        minZ: gDef.z - gDef.sz * 0.5,
        maxZ: gDef.z + gDef.sz * 0.5,
      });
    }

    // Abandoned 3-Car MTA Train on West Track (textured stainless steel w/ 6 bays + twin sliding doors!)
    const openCarA = Math.floor(rng() * 3);
    const createdTrainMeshes = [];
    for (let c = 0; c < 3; c++) {
      const cz = az - 18 + c * 15.8;
      const tx = ax - 9.4;
      const base = subY + 0.65;
      const car = new THREE.Mesh(trainCarGeo, trainBodyMat);
      car.name = `Subway_MTA_Car_${c}`;
      car.position.set(tx, base + 1.4, cz);
      car.userData.ownsGeo = false;
      undergroundGroup.add(car);
      createdTrainMeshes.push(car);
      trainG.box(tx, base + 2.75, cz, 2.6, 0.26, 14.4, 0xcbd5e1); // roof
      if (c === openCarA) {
        // Subtle dim warm interior doorway glow strip indicating pass-through car
        lightG.box(tx + 1.42, base + 1.32, cz, 0.03, 1.42, 0.88, 0x7c5c2a);
      }
    }

    // Emissive Ceiling Fluorescent Tubes + Red Emergency Tunnel Beacons (ZERO PointLights!)
    for (let zOff = -38; zOff <= 38; zOff += 12) {
      lightG.box(ax - 2.2, ceilY - 0.14, az + zOff, 0.24, 0.08, 2.8, 0xdbeafe);
      lightG.box(ax + 2.2, ceilY - 0.14, az + zOff, 0.24, 0.08, 2.8, 0xdbeafe);
    }
    lightG.box(ax, ceilY - 0.4, az - 44.5, 1.6, 0.4, 0.2, 0xef4444);
    lightG.box(ax, ceilY - 0.4, az + 44.5, 1.6, 0.4, 0.2, 0xef4444);
    // Crisp black-enamel MTA Station Signboard ("SPRING ST · C/E")
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.name = "Subway_MTA_Station_Sign";
    signMesh.position.set(ax, ceilY - 0.85, az + 4);
    signMesh.userData.ownsGeo = false;
    undergroundGroup.add(signMesh);
    // Mounting steel rods
    metalG.box(ax - 1.5, ceilY - 0.30, az + 4, 0.06, 0.62, 0.06, 0x334155);
    metalG.box(ax + 1.5, ceilY - 0.30, az + 4, 0.06, 0.62, 0.06, 0x334155);

    // 3 Seeded Supply Crates ([E] pickup) sharing 1 cached geometry
    const crateSpots = [
      { x: ax + 1.8, z: az - 28 },
      { x: ax - 2.0, z: az - 8 },
      { x: ax + 2.4, z: az + 8 },
      { x: ax - 1.5, z: az + 29 },
      { x: ax + 3.0, z: az - 14 },
    ].sort(() => rng() - 0.5);
    for (let i = 0; i < 3; i++) {
      const sp = crateSpots[i];
      const cm = new THREE.Mesh(sharedCrateGeo, crateMat);
      cm.position.set(sp.x, subY + 1.29, sp.z);
      crateMeshGroup.add(cm);
      crates.push({ id: `sub_crate_${i}`, x: sp.x, y: subY + 0.9, z: sp.z, looted: false, mesh: cm });
    }

    // 8 Underground Ambush Zombie Spawn Points
    for (let i = 0; i < 8; i++) {
      const sideX = (rng() - 0.5) * 8.4;
      const zPos = az - 34 + i * 9.2 + (rng() - 0.5) * 4.0;
      ambushPoints.push({ x: ax + sideX, y: subY + 0.9, z: zPos });
    }

    const mTile = new THREE.Mesh(tileG.toGeometry(), tileMat);
    mTile.name = "Subway_Tile_Walls_Floors_Ceil";
    mTile.receiveShadow = false;
    const mMetal = new THREE.Mesh(metalG.toGeometry(), metalMat);
    mMetal.name = "Subway_Steel_Beams_Rails_Turnstiles";
    const mTrain = new THREE.Mesh(trainG.toGeometry(), metalMat);
    mTrain.name = "Subway_Abandoned_MTA_Train_Roofs";
    const mLights = new THREE.Mesh(lightG.toGeometry(), emissiveMat);
    mLights.name = "Subway_Emissive_Lights_Signs";
    undergroundGroup.add(mTile, mMetal, mTrain, mLights);
    dynamicMeshes = [mTile, mMetal, mTrain, mLights, signMesh, ...createdTrainMeshes];
  }
  regenerate(currentSeed);

  function isPointInSubway(x, z, y) {
    if (!Number.isFinite(y) || y >= surfaceY - 2.0) return false;
    return Math.abs(x - ax) <= 13.5 && Math.abs(z - az) <= 46.5;
  }

  function sampleSubwaySurface(x, z, currentY) {
    if (isPointInSubway(x, z, currentY)) {
      const onPlatform = Math.abs(x - ax) <= 5.8 && Math.abs(z - az) <= 36.0;
      return {
        onSubway: true,
        inSubway: true,
        y: onPlatform ? subY + 0.9 : subY + 0.05,
        ceilingY: ceilY,
        zone: onPlatform ? "platform" : "tracks",
      };
    }
    return null;
  }

  function resolveSubwayCollision(x, z, y, radius = 0.45) {
    if (!isPointInSubway(x, z, y)) return null;
    let cx = x;
    let cz = z;
    let hit = false;
    const minX = ax - 12.2 + radius;
    const maxX = ax + 12.2 - radius;
    const minZ = az - 44.8 + radius;
    const maxZ = az + 44.8 - radius;
    if (cx < minX) { cx = minX; hit = true; }
    if (cx > maxX) { cx = maxX; hit = true; }
    if (cz < minZ) { cz = minZ; hit = true; }
    if (cz > maxZ) { cz = maxZ; hit = true; }
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      const dx = cx - p.x, dz = cz - p.z;
      const d = Math.hypot(dx, dz);
      const minD = p.r + radius;
      if (d < minD && d > 0.001) {
        cx = p.x + (dx / d) * minD;
        cz = p.z + (dz / d) * minD;
        hit = true;
      }
    }
    for (let i = 0; i < blockedGates.length; i++) {
      const b = blockedGates[i];
      if (cx > b.minX - radius && cx < b.maxX + radius && cz > b.minZ - radius && cz < b.maxZ + radius) {
        const dl = Math.abs(cx - (b.minX - radius));
        const dr = Math.abs((b.maxX + radius) - cx);
        const dt = Math.abs(cz - (b.minZ - radius));
        const db = Math.abs((b.maxZ + radius) - cz);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) cx = b.minX - radius;
        else if (m === dr) cx = b.maxX + radius;
        else if (m === dt) cz = b.minZ - radius;
        else cz = b.maxZ + radius;
        hit = true;
      }
    }
    return hit ? { collided: true, x: cx, z: cz } : null;
  }

  function getEntrancePrompt(x, z, y) {
    if (isPointInSubway(x, z, y)) {
      for (let i = 0; i < crates.length; i++) {
        const c = crates[i];
        if (!c.looted && Math.hypot(x - c.x, z - c.z) <= 3.2) {
          return { action: "crate", crateId: c.id, label: "按 [E] 搜刮地铁补给箱 (+35 HP / 补弹)" };
        }
      }
      if (Math.hypot(x - ax, z - (az + 16.0)) <= 4.8) {
        return {
          action: "exit",
          label: "按 [E] 沿阶梯返回苏豪街面",
          targetX: kioskX,
          targetY: kioskY + 0.1,
          targetZ: kioskZ + 4.2,
        };
      }
      return null;
    }
    if (Math.hypot(x - kioskX, z - kioskZ) <= 5.8) {
      return {
        action: "enter",
        label: "按 [E] 进入随机地下地铁站",
        targetX: ax,
        targetY: subY + 0.95,
        targetZ: az + 15.0,
      };
    }
    return null;
  }

  function lootCrate(id) {
    const c = crates.find((k) => k.id === id && !k.looted);
    if (!c) return false;
    c.looted = true;
    if (c.mesh) c.mesh.visible = false;
    return true;
  }

  function setVisibleForContext(playerPos, isCommanderView) {
    if (isCommanderView || !playerPos) {
      undergroundGroup.visible = false;
      return;
    }
    undergroundGroup.visible =
      isPointInSubway(playerPos.x, playerPos.z, playerPos.y) ||
      Math.hypot(playerPos.x - kioskX, playerPos.z - kioskZ) <= 22.0;
  }

  function dispose() {
    clearDynamic();
    tileTex.dispose();
    tileMat.dispose();
    metalMat.dispose();
    emissiveMat.dispose();
    crateMat.dispose();
    signTex.dispose();
    signMat.dispose();
    signGeo.dispose();
    trainTex.dispose();
    trainBodyMat.dispose();
    trainCarGeo.dispose();
    sharedCrateGeo.dispose();
  }

  return {
    group,
    regenerate,
    getSeed: () => currentSeed,
    getAmbushPoints: () => ambushPoints,
    getEntranceWorldPos: () => ({ x: kioskX, y: kioskY, z: kioskZ }),
    getSubwayPlatformSpawn: () => ({ x: ax, y: subY + 0.95, z: az + 10.2, ceilY }),
    isPointInSubway,
    sampleSubwaySurface,
    resolveSubwayCollision,
    getEntrancePrompt,
    lootCrate,
    setVisibleForContext,
    getStats: () => ({
      seed: currentSeed,
      cratesRemaining: crates.filter((c) => !c.looted).length,
      cratesTotal: crates.length,
      ambushCount: ambushPoints.length,
      blockedGatesCount: blockedGates.length,
      subY,
      surfaceY,
    }),
    dispose,
  };
}

export default createSubwayDungeon;
