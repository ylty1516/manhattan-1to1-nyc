import * as THREE from "three";

/**
 * Asymmetric 7-Squad Task Force (`src/world/tacticalUnits.js` — Phase 24 City War)
 * ----------------------------------------------------------------------------
 *   [1] 机动 A 队 (Alpha,    4 operators, #a855f7, 8.4 m/s, 1.45× DPS) — Player-possessable (F1)
 *   [2] 机动 B 队 (Bravo,    4 operators, #06b6d4, 8.2 m/s, 1.40× DPS) — Player-possessable (F2)
 *   [3] 机动 C 队 (Charlie,  4 operators, #10b981, 8.2 m/s, 1.35× DPS + revive) — Player-possessable (F3)
 *   [4] AI 巡警队 (NYPD,     6 officers,  #3b82f6, 0.45× DPS) — Escort only
 *   [5] AI 步兵班 (Infantry, 8 riflemen,  #ecb63e, 0.45× DPS) — Escort only
 *   [6] AI M1 坦克(Abrams,   1 tank,      #f59e0b, 0.55× DPS + Z artillery) — Escort only
 *   [7] AI M2 战车(Bradley,  1 IFV,       #84cc16, 0.55× DPS) — Escort only
 *
 * ONLY Mobile Squads (0..2) or a possessed FPS operator can build barricades,
 * plant proximity mines, build Aid Stations, and open Evac Points!
 */

class ModelGeo {
  constructor() {
    this.pos = [];
    this.col = [];
    this._c = new THREE.Color();
    this.ox = 0; this.oy = 0; this.oz = 0; this.rotY = 0;
  }
  pose(x, y, z, rotY = 0) {
    this.ox = x; this.oy = y; this.oz = z; this.rotY = rotY;
  }
  _xfLocal(lx, ly, lz, cx, cy, cz, rx, ry, rz) {
    let x = lx, y = ly, z = lz;
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y * c - z * s, nz = y * s + z * c; y = ny; z = nz; }
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x * c - y * s, ny = x * s + y * c; x = nx; y = ny; }
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x * c + z * s, nz = -x * s + z * c; x = nx; z = nz; }
    x += cx; y += cy; z += cz;
    if (this.rotY) {
      const c = Math.cos(this.rotY), s = Math.sin(this.rotY);
      const nx = x * c + z * s, nz = -x * s + z * c;
      x = nx; z = nz;
    }
    return [this.ox + x, this.oy + y, this.oz + z];
  }
  tri(a, b, c, hex, shade = 1.0) {
    this._c.setHex(hex);
    const r = Math.min(1, this._c.r * shade);
    const g = Math.min(1, this._c.g * shade);
    const bl = Math.min(1, this._c.b * shade);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.col.push(r, g, bl, r, g, bl, r, g, bl);
  }
  quad(a, b, c, d, hex, shade = 1.0) {
    this.tri(a, b, c, hex, shade);
    this.tri(a, c, d, hex, shade);
  }
  box(cx, cy, cz, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const xf = (x, y, z) => this._xfLocal(x, y, z, cx, cy, cz, rx, ry, rz);
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz), p101 = xf(hx, -hy, hz), p111 = xf(hx, hy, hz), p011 = xf(-hx, hy, hz);
    this.quad(p011, p111, p110, p010, hex, 1.08);
    this.quad(p000, p100, p101, p001, hex, 0.58);
    this.quad(p001, p101, p111, p011, hex, 0.92);
    this.quad(p100, p000, p010, p110, hex, 0.72);
    this.quad(p101, p100, p110, p111, hex, 0.80);
    this.quad(p000, p001, p011, p010, hex, 0.76);
  }
  drum(cx, cy, cz, radius, height, hex, segs = 10, topScale = 1.0, rx = 0, ry = 0, rz = 0) {
    const hy = height * 0.5;
    const rt = radius * topScale;
    const tc = this._xfLocal(0, hy, 0, cx, cy, cz, rx, ry, rz);
    const bc = this._xfLocal(0, -hy, 0, cx, cy, cz, rx, ry, rz);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = this._xfLocal(Math.cos(a0) * radius, -hy, Math.sin(a0) * radius, cx, cy, cz, rx, ry, rz);
      const b1 = this._xfLocal(Math.cos(a1) * radius, -hy, Math.sin(a1) * radius, cx, cy, cz, rx, ry, rz);
      const t1 = this._xfLocal(Math.cos(a1) * rt, hy, Math.sin(a1) * rt, cx, cy, cz, rx, ry, rz);
      const t0 = this._xfLocal(Math.cos(a0) * rt, hy, Math.sin(a0) * rt, cx, cy, cz, rx, ry, rz);
      const sh = 0.74 + 0.24 * Math.max(0, Math.cos(a0 - 0.8));
      this.quad(b0, b1, t1, t0, hex, sh);
      this.tri(t0, t1, tc, hex, 1.08);
      this.tri(b1, b0, bc, hex, 0.62);
    }
  }
  rod(a, b, width, hex) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5, mz = (a[2] + b[2]) * 0.5;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
    this.box(mx, my, mz, width, width, len, hex, pitch, yaw, 0);
  }
  toGeometry(scale = 1.0) {
    const geo = new THREE.BufferGeometry();
    const pArr = new Float32Array(this.pos.length);
    for (let i = 0; i < this.pos.length; i++) pArr[i] = this.pos[i] * scale;
    geo.setAttribute("position", new THREE.BufferAttribute(pArr, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

const C_BLACK = 0x191f23;
const C_CHARCOAL = 0x31363b;
const C_STEEL = 0x495054;
const C_GREEN = 0x646444;
const C_TAN = 0x9f8a5a;
const C_TAN_DARK = 0x7e6c44;
const C_DRAB = 0x68714f;
const C_PALE = 0xe6e9e0;
const C_BLUE = 0x2d7ef7;
const C_PURPLE = 0xa855f7;
const C_RED = 0xc43220;
const C_YELLOW = 0xecb63e;
const C_CONCRETE = 0xa59e8e;

// ---- Build M1 Abrams Tank (sloped sand armor, smoke racks, CITV, bustle rack, 120mm gun) ----
function buildM1Abrams(mat, unitScale = 1.28) {
  const root = new THREE.Group();
  root.name = "Unit_M1_Abrams";

  const g = new ModelGeo();
  for (const s of [-1, 1]) {
    g.box(1.47 * s, 0.64, 0, 0.77, 1.11, 6.97, C_BLACK);
    for (let i = 0; i < 8; i++) {
      const z = -2.95 + i * 0.84;
      g.drum(1.56 * s, 0.58, z, 0.42, 0.69, C_CHARCOAL, 10, 1.0, 0, 0, Math.PI * 0.5);
      g.drum(1.56 * s, 0.58, z, 0.31, 0.72, C_TAN, 10, 1.0, 0, 0, Math.PI * 0.5);
    }
    for (let j = 0; j < 11; j++) g.box(1.75 * s, 1.13, -3.05 + j * 0.616, 0.32, 0.70, 0.58, C_TAN_DARK);
    g.box(1.55 * s, 1.46, 0, 0.90, 0.14, 7.14, C_TAN);
    g.box(1.47 * s, 1.40, 3.50, 0.42, 0.29, 0.16, 0xfff3d0);
    g.box(0.88 * s, 0.92, 3.56, 0.24, 0.20, 0.30, C_CHARCOAL);
    g.box(1.48 * s, 0.72, 3.56, 0.86, 0.44, 0.08, C_BLACK);
  }
  g.box(0, 1.04, 0, 3.40, 0.98, 6.81, C_TAN);
  g.box(0, 1.46, 2.70, 2.81, 0.47, 1.82, C_TAN, 0.22);
  for (let j = 0; j < 11; j++) g.box(0, 1.56, -3.18 + j * 0.126, 2.40, 0.12, 0.065, C_CHARCOAL);
  const hullMesh = new THREE.Mesh(g.toGeometry(unitScale), mat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  root.add(hullMesh);

  const turret = new THREE.Group();
  turret.name = "M1_Turret";
  const tg = new ModelGeo();
  tg.drum(0, 1.62, 0, 1.53, 0.41, C_GREEN, 12);
  tg.box(0, 2.13, -0.46, 3.28, 0.93, 3.46, C_TAN);
  tg.box(0, 2.02, -2.52, 2.94, 0.10, 0.68, C_CHARCOAL);
  for (const s of [-1, 1]) tg.box(s * 1.44, 2.28, -2.52, 0.08, 0.56, 0.68, C_STEEL);
  tg.box(0, 2.52, -2.84, 2.96, 0.08, 0.08, C_STEEL);
  tg.box(-0.75, 2.24, -2.52, 0.92, 0.34, 0.52, C_GREEN);
  tg.box(0.82, 2.22, -2.52, 0.78, 0.30, 0.46, C_TAN_DARK);
  for (const s of [-1, 1]) {
    tg.box(s * 0.99, 2.06, 1.29, 1.28, 0.78, 1.10, C_TAN, 0.21, s * 0.32);
    tg.drum(s * 0.826, 2.71, 0.069, 0.46, 0.25, C_GREEN, 10);
    tg.box(s * 1.35, 2.60, -1.0, 0.54, 0.50, 1.74, C_GREEN);
    tg.box(s * 1.42, 3.48, -1.55, 0.048, 2.0, 0.048, C_BLACK);
    tg.box(s * 1.65, 2.17, 0.23, 0.05, 0.349, 0.64, C_PALE);
    for (let st = 0; st < 4; st++) {
      tg.drum(s * 1.56, 2.18 + (st % 2) * 0.16, 1.05 + Math.floor(st / 2) * 0.18, 0.068, 0.32, C_CHARCOAL, 6, 1.0, 0.95, s * 0.28);
    }
  }
  tg.drum(-0.62, 2.88, 0.82, 0.24, 0.38, C_TAN_DARK, 8);
  tg.box(-0.62, 2.94, 0.98, 0.22, 0.16, 0.12, 0x102230);
  tg.box(0.82, 3.0, 0.09, 0.21, 0.48, 0.38, C_CHARCOAL);
  tg.box(0.82, 3.22, 0.70, 0.142, 0.15, 1.68, C_BLACK);
  const turretBase = new THREE.Mesh(tg.toGeometry(unitScale), mat);
  turretBase.castShadow = true;
  turretBase.receiveShadow = true;
  turret.add(turretBase);

  const barrel = new THREE.Group();
  const bg = new ModelGeo();
  bg.drum(0, 2.10, 3.40, 0.18, 5.09, C_TAN, 10, 0.76, Math.PI * 0.5);
  bg.drum(0, 2.10, 2.0, 0.245, 1.65, C_GREEN, 10, 1.0, Math.PI * 0.5);
  bg.drum(0, 2.10, 5.88, 0.18, 0.32, C_CHARCOAL, 10, 1.0, Math.PI * 0.5);
  const barrelMesh = new THREE.Mesh(bg.toGeometry(unitScale), mat);
  barrelMesh.castShadow = true;
  barrel.add(barrelMesh);
  turret.add(barrel);

  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(1.15 * unitScale, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flash.position.set(0, 2.10 * unitScale, 6.2 * unitScale);
  flash.visible = false;
  barrel.add(flash);

  root.add(turret);
  return { root, turret, barrel, flash };
}

// ---- Build M2 Bradley IFV (olive-drab, dual TOW pod, recoiling 25mm cannon) ----
function buildM2Bradley(mat, unitScale = 1.28) {
  const root = new THREE.Group();
  root.name = "Unit_M2_Bradley";

  const g = new ModelGeo();
  g.box(0, 1.19, -0.13, 3.24, 1.36, 5.57, C_DRAB);
  g.box(0, 1.29, 2.63, 3.18, 0.96, 1.36, C_DRAB, 0.43);
  for (const k of [-1, 1]) {
    g.box(k * 1.36, 0.57, 0, 0.65, 0.84, 5.92, C_BLACK);
    for (let i = 0; i < 6; i++) {
      g.drum(k * 1.53, 0.58, -2.36 + i * 0.965, 0.46, 0.51, C_CHARCOAL, 10, 1.0, 0, 0, Math.PI * 0.5);
      g.drum(k * 1.53, 0.58, -2.36 + i * 0.965, 0.326, 0.54, C_GREEN, 10, 1.0, 0, 0, Math.PI * 0.5);
      g.box(k * 1.74, 1.26, -2.36 + i * 0.965, 0.245, 0.79, 0.88, C_DRAB);
    }
    g.box(k * 1.52, 1.75, 0, 0.54, 0.14, 5.99, C_DRAB);
    g.box(k * 1.24, 1.43, 3.25, 0.43, 0.21, 0.13, 0xfff3d0);
    for (let i = 0; i < 4; i++) g.box(k * 1.52, 1.91, -2.22 + i * 0.67, 0.28, 0.18, 0.49, C_BLACK);
  }
  for (let i = 0; i < 8; i++) g.box(-0.69, 1.91, 1.03 + i * 0.13, 0.95, 0.072, 0.068, C_CHARCOAL);
  g.box(0, 1.86, -1.97, 1.64, 0.14, 1.65, C_GREEN);
  const hullMesh = new THREE.Mesh(g.toGeometry(unitScale), mat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  root.add(hullMesh);

  const turret = new THREE.Group();
  const tg = new ModelGeo();
  tg.drum(0, 2.11, -0.11, 1.32, 0.64, C_GREEN, 8, 0.86);
  tg.box(0, 2.49, -0.31, 1.95, 0.56, 1.63, C_DRAB);
  tg.box(-1.06, 2.55, -0.01, 0.73, 0.72, 1.39, C_GREEN);
  tg.drum(-1.22, 2.66, 0.70, 0.12, 0.10, C_RED, 8, 1.0, Math.PI * 0.5);
  tg.drum(-0.90, 2.66, 0.70, 0.12, 0.10, C_RED, 8, 1.0, Math.PI * 0.5);
  tg.box(-0.74, 2.48, -0.02, 0.24, 0.26, 0.48, C_CHARCOAL);
  tg.drum(0.48, 2.97, -0.37, 0.42, 0.36, C_GREEN, 8);
  tg.box(0.48, 2.96, 0.0, 0.26, 0.16, 0.14, 0x102230);
  tg.box(0, 2.54, 1.06, 0.36, 0.36, 1.24, C_CHARCOAL);
  tg.box(0.88, 3.55, -1.05, 0.042, 2.64, 0.042, C_STEEL);
  const tMesh = new THREE.Mesh(tg.toGeometry(unitScale), mat);
  tMesh.castShadow = true;
  turret.add(tMesh);

  const barrel = new THREE.Group();
  const bg = new ModelGeo();
  bg.drum(0, 2.54, 2.45, 0.085, 1.85, C_BLACK, 8, 0.85, Math.PI * 0.5);
  bg.drum(0, 2.54, 3.38, 0.11, 0.22, C_CHARCOAL, 8, 1.0, Math.PI * 0.5);
  const bMesh = new THREE.Mesh(bg.toGeometry(unitScale), mat);
  bMesh.castShadow = true;
  barrel.add(bMesh);
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.55 * unitScale, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flash.position.set(0, 2.54 * unitScale, 3.58 * unitScale);
  flash.visible = false;
  barrel.add(flash);
  turret.add(barrel);

  root.add(turret);
  return { root, turret, barrel, flash };
}

// ---- Build Crisp High-Contrast Soldier (0=NYPD, 1=EMS/Charlie, 2=Infantry, 3=Alpha, 4=Bravo) ----
function buildSoldierGeometry(role, unitScale = 1.68) {
  const g = new ModelGeo();
  const armed = true;
  const cloth =
    role === 0 ? 0x2a66c4 : role === 1 ? 0x10b981 : role === 3 ? 0x5d4f7a : role === 4 ? 0x1f6e7e : 0x9b9256;
  const gear =
    role === 0 ? 0x1b2e4b : role === 1 ? 0x065f46 : role === 3 ? 0x4b2f66 : role === 4 ? 0x164e63 : 0x4f523b;
  const leg =
    role === 1 ? 0x1e3a34 : role === 0 ? 0x193159 : role === 3 ? 0x342a46 : role === 4 ? 0x1c3542 : 0x525138;
  const skin = role === 0 ? 0xca936f : role === 1 ? 0xad7551 : role === 4 ? 0xd09e78 : 0xc08b69;
  const badgeHex = role === 0 ? C_BLUE : role === 3 ? C_PURPLE : role === 4 ? 0x06b6d4 : role === 1 ? 0x10b981 : C_YELLOW;
  const torso = 0.92;

  for (const k of [-1, 1]) {
    const hip = [k * 0.15, torso, 0];
    const knee = [k * 0.17, torso * 0.55, 0.08];
    const foot = [k * 0.21, 0.11, k * 0.08];
    g.rod(hip, knee, 0.22, leg);
    g.rod(knee, foot, 0.18, leg);
    g.box(foot[0], 0.10, foot[2] + 0.05, 0.21, 0.19, 0.35, C_BLACK);
  }
  g.box(0, torso + 0.31, 0, 0.52, 0.68, 0.35, cloth);
  g.box(0, torso + 0.06, 0, 0.54, 0.12, 0.38, C_BLACK);
  g.box(0, torso + 0.80, 0.03, 0.33, 0.38, 0.33, skin);
  g.box(0, torso + 0.35, 0, 0.54, 0.49, 0.40, gear);
  g.box(0, torso + 0.35, -0.24, 0.38, 0.48, 0.23, role === 1 ? C_PALE : C_CHARCOAL);
  // High-contrast helmet cap color for instant overhead recognition!
  const helmHex = role === 1 ? 0x10b981 : role === 3 ? C_PURPLE : role === 4 ? 0x06b6d4 : role === 0 ? 0x3b82f6 : 0xeab308;
  g.drum(0, torso + 0.98, 0.02, 0.29, 0.24, helmHex, 8, 0.72);
  g.box(0, torso + 0.84, 0.20, 0.35, 0.11, 0.09, C_BLACK);
  if (role === 1) {
    g.box(0, torso + 0.36, -0.37, 0.29, 0.09, 0.06, C_RED);
    g.box(0, torso + 0.36, -0.37, 0.09, 0.29, 0.06, C_RED);
  } else {
    g.box(0, torso + 0.48, -0.36, 0.32, 0.12, 0.06, badgeHex);
  }
  for (const s of [-1, 1]) {
    const a = [0.30 * s, torso + 0.53, 0];
    const b = [0.38 * s, torso + 0.29, armed ? 0.16 : 0.05];
    const c = [armed ? 0.12 : 0.34 * s, armed ? torso + 0.48 : torso + 0.08, armed ? 0.50 - s * 0.16 : 0.15];
    g.rod(a, b, 0.19, cloth);
    g.rod(b, c, 0.15, cloth);
    g.box(c[0], c[1], c[2], 0.16, 0.15, 0.16, armed ? C_BLACK : skin);
  }
  if (armed) {
    g.box(0.13, torso + 0.55, 0.52, 0.15, 0.16, 0.88, C_BLACK);
    g.box(0.13, torso + 0.56, 1.04, 0.08, 0.08, 0.42, C_CHARCOAL);
    g.box(0.13, torso + 0.65, 0.52, 0.11, 0.12, 0.25, C_STEEL);
  }
  return g.toGeometry(unitScale);
}

// ---- Build Upgraded UH-60 Black Hawk Tactical Chopper ----
function buildChopper(mat, unitScale = 1.12) {
  const root = new THREE.Group();
  root.name = "Unit_Rescue_Chopper";
  const g = new ModelGeo();
  g.box(0, 0, -0.7, 2.58, 2.20, 6.90, C_GREEN);
  g.box(0, 0.08, 2.65, 2.42, 1.72, 2.22, 0x1e2c3a, -0.36);
  g.box(0, 0.05, 2.74, 0.14, 1.76, 2.26, C_GREEN, -0.36);
  g.box(0, -0.58, 3.85, 1.85, 0.86, 1.65, C_GREEN, 0.14);
  g.box(0, -0.68, 4.72, 1.15, 0.56, 0.72, C_CHARCOAL);
  g.box(0, 0, -6.7, 0.80, 0.71, 7.50, C_GREEN, 0.13);
  g.box(0, 0.95, -10.0, 0.29, 2.50, 1.13, C_GREEN, -0.50);
  g.box(0, -0.22, -9.85, 3.85, 0.18, 0.82, C_GREEN);
  for (const s of [-1, 1]) {
    g.box(s * 2.16, -0.44, 0, 2.10, 0.23, 1.69, C_GREEN);
    g.box(s * 2.53, -0.75, 0, 0.76, 0.67, 2.16, C_CHARCOAL);
    g.drum(s * 0.92, 1.18, 0.25, 0.44, 3.25, C_CHARCOAL, 8, 0.88, Math.PI * 0.5);
    g.drum(s * 0.92, 1.18, -1.45, 0.34, 0.45, C_BLACK, 8, 1.0, Math.PI * 0.5);
    g.box(s * 1.56, -0.18, 1.05, 0.12, 0.12, 1.25, C_BLACK, 0.25, s * 0.45);
    g.box(s * 1.38, 0.19, -1.0, 0.17, 1.18, 3.31, C_CHARCOAL);
    g.box(s * 1.58, -1.30, 0.43, 0.22, 1.23, 0.23, C_STEEL);
    g.box(s * 1.58, -1.90, 0.43, 0.40, 0.58, 0.64, C_BLACK);
  }
  g.box(0, 1.27, 0, 0.40, 1.66, 0.40, C_STEEL);
  const hull = new THREE.Mesh(g.toGeometry(unitScale), mat);
  hull.castShadow = false;
  root.add(hull);

  const rg = new ModelGeo();
  for (let i = 0; i < 2; i++) rg.box(0, 0, 0, 16.0, 0.08, 0.42, C_BLACK, 0, i * Math.PI * 0.5);
  const rotor = new THREE.Mesh(rg.toGeometry(unitScale), mat);
  rotor.position.y = 2.0 * unitScale;
  root.add(rotor);

  const trg = new ModelGeo();
  for (let i = 0; i < 2; i++) trg.box(0, 0, 0, 0.08, 2.8, 0.22, C_BLACK, i * Math.PI * 0.5, 0, 0);
  const tailRotor = new THREE.Mesh(trg.toGeometry(unitScale), mat);
  tailRotor.position.set(0.32 * unitScale, 1.48 * unitScale, -10.35 * unitScale);
  root.add(tailRotor);

  const beamGeo = new THREE.ConeGeometry(8.5, 48, 12, 1, true);
  beamGeo.translate(0, -24, 0);
  const searchlight = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  searchlight.position.set(0, -0.8 * unitScale, 3.6 * unitScale);
  searchlight.rotation.x = 0.28;
  searchlight.visible = false;
  root.add(searchlight);

  return { root, rotor, tailRotor, searchlight };
}

function buildBarrierGeometry() {
  const g = new ModelGeo();
  for (let i = -2; i <= 2; i++) {
    const z = i * 2.30;
    g.box(0, 0.24, z, 0.88, 0.48, 2.22, C_STEEL);
    g.box(0, 0.72, z, 0.51, 0.81, 2.22, C_CONCRETE);
    g.box(0, 1.05, z, 0.54, 0.26, 2.22, C_YELLOW);
    for (let j = -2; j <= 2; j++) g.box(0, 1.05, z + j * 0.42, 0.58, 0.27, 0.18, C_BLACK, 0.31);
    if (i % 2 === 0) g.drum(0, 1.32, z, 0.18, 0.28, C_RED, 8);
  }
  return g.toGeometry(1.0);
}

export function createTacticalUnitsSystem({
  sampleTerrain,
  roadCraters,
  buildingDestruction,
  resolveBuildingCollision,
  triggerBlastAudio,
  playWeaponSfx,
} = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Tactical_TaskForce";

  const unitMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.14,
    envMapIntensity: 0.90,
  });

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 0) + 0.28;

  // Asymmetric 7-Squad Roster:
  //   0..2: High-weight player-possessable Mobile Squads (Alpha / Bravo / Charlie, 4 operators each)
  //   3..6: Reduced-weight AI Escort Squads (NYPD / Infantry / M1 / M2)
  const CHARLIE_IDX = 2;
  const M1_IDX = 5;
  const M2_IDX = 6;
  const squads = [
    {
      idx: 0, id: "mobile_alpha", badge: "1 A队", nameZh: "机动 A 队", shortZh: "A队",
      count: 4, isVehicle: false, isMobile: true, canRevive: true, canHeal: false, dpsMult: 1.45,
      color: "#a855f7", hex: 0xa855f7,
      hp: 460, hpMax: 460, weaponRange: 34, fireCd: 0.18, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 8.4,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: true,
    },
    {
      idx: 1, id: "mobile_bravo", badge: "2 B队", nameZh: "机动 B 队", shortZh: "B队",
      count: 4, isVehicle: false, isMobile: true, canRevive: true, canHeal: false, dpsMult: 1.40,
      color: "#06b6d4", hex: 0x06b6d4,
      hp: 460, hpMax: 460, weaponRange: 34, fireCd: 0.20, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 8.2,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
    {
      idx: 2, id: "mobile_charlie", badge: "3 C队", nameZh: "机动 C 队 (救护)", shortZh: "C队",
      count: 4, isVehicle: false, isMobile: true, canRevive: true, canHeal: true, dpsMult: 1.35,
      color: "#10b981", hex: 0x10b981,
      hp: 440, hpMax: 440, weaponRange: 32, fireCd: 0.22, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 8.2,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
    {
      idx: 3, id: "nypd", badge: "4 巡警", nameZh: "AI 巡警队", shortZh: "巡警",
      count: 6, isVehicle: false, isMobile: false, canRevive: true, canHeal: false, dpsMult: 0.45,
      color: "#3b82f6", hex: 0x3b82f6,
      hp: 380, hpMax: 380, weaponRange: 28, fireCd: 0.34, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 6.4,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
    {
      idx: 4, id: "infantry", badge: "5 步兵", nameZh: "AI 步兵班", shortZh: "步兵",
      count: 8, isVehicle: false, isMobile: false, canRevive: true, canHeal: false, dpsMult: 0.45,
      color: "#ecb63e", hex: 0xecb63e,
      hp: 500, hpMax: 500, weaponRange: 32, fireCd: 0.28, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 6.0,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
    {
      idx: 5, id: "m1_tank", badge: "6 M1", nameZh: "AI M1 坦克", shortZh: "M1",
      count: 1, isVehicle: true, isMobile: false, canRevive: false, canHeal: false, dpsMult: 0.55,
      color: "#f59e0b", hex: 0xf59e0b,
      hp: 860, hpMax: 860, weaponRange: 39, coaxRange: 10, fireCd: 1.5, coaxCd: 0.24,
      bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 7.4,
      turretYaw: 0, turretGoalYaw: 0, recoil: 0, flashTimer: 0,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
    {
      idx: 6, id: "m2_bradley", badge: "7 M2", nameZh: "AI M2 战车", shortZh: "M2",
      count: 1, isVehicle: true, isMobile: false, canRevive: false, canHeal: false, dpsMult: 0.55,
      color: "#84cc16", hex: 0x84cc16,
      hp: 700, hpMax: 700, weaponRange: 44, fireCd: 0.42, bleedTimer: 0, reviveProg: 0,
      x: 0, z: 0, y: 0, yaw: 0, targetX: 0, targetZ: 0, speed: 9.2,
      turretYaw: 0, turretGoalYaw: 0, recoil: 0, flashTimer: 0,
      escortIdx: -1, pendingBuild: null, holding: false, focusIdx: -1, state: "standby", selected: false,
    },
  ];

  let possessedSquadIdx = -1;
  let possessedPose = null;

  for (const sq of squads) {
    sq.onHit = (dmg) => {
      if (sq.hp <= 0) return;
      sq.hp = Math.max(0, sq.hp - dmg);
      dirtySquads = true;
      if (sq.hp <= 0) {
        if (sq.canRevive && squads[CHARLIE_IDX].hp > 0) {
          sq.state = "bleeding";
          sq.bleedTimer = 21.0;
          sq.reviveProg = 0;
        } else {
          sq.state = "down";
        }
      }
    };
  }

  // Build 3D models (NO squad-glued patrol car / ambulance!)
  const m1 = buildM1Abrams(unitMat, 1.28);
  const m2 = buildM2Bradley(unitMat, 1.28);
  const chopper = buildChopper(unitMat, 1.12);
  group.add(m1.root, m2.root, chopper.root);

  // 5 Instanced Soldier Meshes (1 DC each: Alpha 4, Bravo 4, Charlie 4, NYPD 6, Infantry 8!)
  const alphaGeo = buildSoldierGeometry(3, 1.68);
  const bravoGeo = buildSoldierGeometry(4, 1.68);
  const charlieGeo = buildSoldierGeometry(1, 1.68);
  const nypdGeo = buildSoldierGeometry(0, 1.68);
  const infGeo = buildSoldierGeometry(2, 1.68);
  const alphaInst = new THREE.InstancedMesh(alphaGeo, unitMat, 4);
  const bravoInst = new THREE.InstancedMesh(bravoGeo, unitMat, 4);
  const charlieInst = new THREE.InstancedMesh(charlieGeo, unitMat, 4);
  const nypdInst = new THREE.InstancedMesh(nypdGeo, unitMat, 6);
  const infInst = new THREE.InstancedMesh(infGeo, unitMat, 8);
  alphaInst.name = "Squad_MobileAlpha_4"; alphaInst.castShadow = true; alphaInst.frustumCulled = false;
  bravoInst.name = "Squad_MobileBravo_4"; bravoInst.castShadow = true; bravoInst.frustumCulled = false;
  charlieInst.name = "Squad_MobileCharlie_4"; charlieInst.castShadow = true; charlieInst.frustumCulled = false;
  nypdInst.name = "Squad_NYPD_6"; nypdInst.castShadow = true; nypdInst.frustumCulled = false;
  infInst.name = "Squad_Infantry_8"; infInst.castShadow = true; infInst.frustumCulled = false;
  group.add(alphaInst, bravoInst, charlieInst, nypdInst, infInst);

  // Persistent Squad Base Rings + M1 Dual Range Rings (10m orange / 39m amber) + EMS 15m Teal Ring!
  const baseRingGeo = new THREE.RingGeometry(2.6, 3.2, 32);
  baseRingGeo.rotateX(-Math.PI * 0.5);
  const selRings = squads.map((sq) => {
    const r = new THREE.Mesh(
      baseRingGeo,
      new THREE.MeshBasicMaterial({ color: sq.hex, transparent: true, opacity: 0.42, depthWrite: false })
    );
    r.scale.setScalar(sq.isVehicle ? 1.62 : 1.32);
    r.renderOrder = 10;
    group.add(r);
    return r;
  });

  const makeRangeRing = (innerR, outerR, hex, opacity) => {
    const geo = new THREE.RingGeometry(innerR, outerR, 48);
    geo.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, depthWrite: false })
    );
    m.visible = false;
    m.renderOrder = 9;
    group.add(m);
    return m;
  };
  const m1CoaxRing = makeRangeRing(9.6, 10.1, 0xf97316, 0.72);
  const m1MainRing = makeRangeRing(38.4, 39.0, 0xf59e0b, 0.48);
  const emsHealRing = makeRangeRing(14.6, 15.1, 0x14b8a6, 0.58);

  const wpRing = new THREE.Mesh(
    baseRingGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthWrite: false })
  );
  wpRing.visible = false;
  wpRing.renderOrder = 11;
  group.add(wpRing);
  let wpTimer = 0;

  const shellMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  shellMesh.visible = false;
  group.add(shellMesh);
  const activeShells = [];

  // 2-DC Pooled Combat Tracers & Muzzle Flashes (0 idle DCs, additive, zero PointLight toggles!)
  const MAX_TRACERS = 96;
  const tracerGeo = new THREE.BoxGeometry(0.032, 0.032, 1.35);
  const tracerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_TRACERS);
  tracerMesh.name = "TacticalUnits_Tracers";
  tracerMesh.count = 0;
  tracerMesh.visible = false;
  tracerMesh.frustumCulled = false;
  tracerMesh.renderOrder = 10;
  group.add(tracerMesh);
  const tracerSlots = Array.from({ length: MAX_TRACERS }, () => ({
    active: false, sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, t: 0, dur: 0.14, hex: 0xffd27a,
  }));
  let tracerCursor = 0;
  let tracersFired = 0;
  let shellsFired = 0;

  const muzzleTex = (() => {
    const S = 64;
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const ny = (y / (S - 1)) * 2 - 1;
      for (let x = 0; x < S; x++) {
        const nx = (x / (S - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const core = Math.exp(-r * r * 10.5);
        const halo = Math.max(0, 1 - r);
        const star = Math.exp(-Math.min(Math.abs(nx), Math.abs(ny)) * 10.0) * halo * halo * 0.35;
        const a = Math.min(1, core * 0.95 + halo * halo * halo * 0.65 + star);
        const idx = (y * S + x) * 4;
        data[idx] = Math.round(Math.min(1, a * 1.05) * 255);
        data[idx + 1] = Math.round(Math.min(1, a * (0.76 + 0.24 * core)) * 255);
        data[idx + 2] = Math.round(Math.min(1, a * (0.34 + 0.66 * core)) * 255);
        data[idx + 3] = Math.round(a * 255);
      }
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  })();
  const MAX_MUZZLES = 32;
  const muzzleGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const muzzleMat = new THREE.MeshBasicMaterial({
    map: muzzleTex,
    color: 0xffd98a,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const muzzleMesh = new THREE.InstancedMesh(muzzleGeo, muzzleMat, MAX_MUZZLES);
  muzzleMesh.name = "TacticalUnits_Muzzles";
  muzzleMesh.count = 0;
  muzzleMesh.visible = false;
  muzzleMesh.frustumCulled = false;
  muzzleMesh.renderOrder = 10;
  group.add(muzzleMesh);
  const muzzleSlots = Array.from({ length: MAX_MUZZLES }, () => ({
    active: false, x: 0, y: 0, z: 0, t: 0, dur: 0.08, s: 1.0,
  }));
  let muzzleCursor = 0;

  // Deployable Jersey Barricades + 1-DC Instanced Proximity Mines + Mobile-Squad-Only Objectives!
  const barrierGeo = buildBarrierGeometry();
  const barricades = [];
  const tacticalBlockers = [];

  const MAX_MINES = 24;
  const mineGeo = new THREE.CylinderGeometry(0.42, 0.50, 0.16, 10);
  const mineMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.55,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.85,
  });
  const mineMesh = new THREE.InstancedMesh(mineGeo, mineMat, MAX_MINES);
  mineMesh.name = "Tactical_ProximityMines";
  mineMesh.count = 0;
  mineMesh.visible = false;
  mineMesh.frustumCulled = false;
  group.add(mineMesh);
  const mines = [];

  // Per-sector Aid Station & Evac Point 3D beacons (2 DCs total, owned strictly by Mobile Squads 0..2!)
  const aidBeaconGeo = new THREE.RingGeometry(4.4, 5.2, 32);
  aidBeaconGeo.rotateX(-Math.PI * 0.5);
  const aidBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aidBeaconMesh = new THREE.Mesh(aidBeaconGeo, aidBeaconMat);
  aidBeaconMesh.name = "Sector_AidStation_Beacon";
  aidBeaconMesh.visible = false;
  aidBeaconMesh.renderOrder = 10;
  group.add(aidBeaconMesh);

  const evacBeaconGeo = new THREE.RingGeometry(5.6, 6.6, 36);
  evacBeaconGeo.rotateX(-Math.PI * 0.5);
  const evacBeaconMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const evacBeaconMesh = new THREE.Mesh(evacBeaconGeo, evacBeaconMat);
  evacBeaconMesh.name = "Sector_EvacPoint_Beacon";
  evacBeaconMesh.visible = false;
  evacBeaconMesh.renderOrder = 10;
  group.add(evacBeaconMesh);

  const objectives = {
    aidStation: { x: 0, z: 0, y: 0, built: false, prog: 0, dur: 2.2, radius: 10.0 },
    evacPoint: { x: 0, z: 0, y: 0, opened: false, prog: 0, dur: 2.5, radius: 10.0, zombiesBlocking: 0 },
  };
  let activeSectorId = "";
  let onObjectiveEventCb = null;

  let zombieHorde = null;
  let chopperCenter = { x: 0, z: -400 };
  let chopperTarget = null;
  let chopperTimer = 0;
  let chopperFireCd = 0.7;
  let lastSfxAt = { pistol: 0, rifle: 0, shotgun: 0, rpg_boom: 0 };

  function emitSfx(kind, nowSec, distM = 28) {
    if (typeof playWeaponSfx !== "function") return;
    if (nowSec - (lastSfxAt[kind] || 0) < (kind === "rpg_boom" ? 0.25 : 0.16)) return;
    lastSfxAt[kind] = nowSec;
    try { playWeaponSfx(kind, distM); } catch (_) {}
  }

  // STRICTLY SEPARATED SCRATCH VECTORS (ZERO `_scl` POLLUTION BUG!)
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _unitScl = new THREE.Vector3(1, 1, 1);
  const _fxScl = new THREE.Vector3(1, 1, 1);
  const _col = new THREE.Color();
  const _look = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _rotMat = new THREE.Matrix4();
  const _proj = new THREE.Vector3();

  function spawnTracer(sx, sy, sz, tx, ty, tz, hex = 0xffd27a, dur = 0.13) {
    const sl = tracerSlots[tracerCursor];
    tracerCursor = (tracerCursor + 1) % MAX_TRACERS;
    sl.active = true;
    sl.sx = sx; sl.sy = sy; sl.sz = sz;
    sl.tx = tx; sl.ty = ty; sl.tz = tz;
    sl.t = 0; sl.dur = dur; sl.hex = hex;
    tracersFired++;
    const mz = muzzleSlots[muzzleCursor];
    muzzleCursor = (muzzleCursor + 1) % MAX_MUZZLES;
    mz.active = true; mz.x = sx; mz.y = sy; mz.z = sz; mz.t = 0; mz.dur = 0.075; mz.s = hex === 0xfbbf24 ? 0.58 : 0.40;
  }

  function nudgeOutOfBuilding(x, z, radius) {
    if (typeof resolveBuildingCollision !== "function") return { x, z };
    let cx = x, cz = z;
    for (let it = 0; it < 3; it++) {
      const hit = resolveBuildingCollision(cx, cz, radius, groundY(cx, cz));
      if (!hit || !hit.collided) break;
      cx = hit.x;
      cz = hit.z;
    }
    return { x: cx, z: cz };
  }

  function deployToSector(sector) {
    const sx = sector.x, sz = sector.z;
    const yaw = Number.isFinite(sector.yaw) ? sector.yaw : -0.504;
    // TRUE downrange direction AWAY from camera: camera is at (+sin(yaw), +cos(yaw))
    const downX = -Math.sin(yaw), downZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);

    // Spacious, non-overlapping 7-squad combined-arms formation facing incoming zombies (`+down`)!
    const layouts = [
      { d: 6.5,  r: -4.8 },  // 0 Mobile Alpha (front-left)
      { d: 7.5,  r: 4.4 },   // 1 Mobile Bravo (front-right)
      { d: -8.5, r: 4.8 },   // 2 Mobile Charlie (medic-ranger near triage/aid station)
      { d: 11.2, r: -1.8 },  // 3 AI NYPD (front escort screen)
      { d: 11.5, r: 2.4 },   // 4 AI Infantry (front-right escort screen)
      { d: -0.5, r: 1.5 },   // 5 AI M1 Abrams Tank (center-lane armor)
      { d: -8.0, r: -4.2 },  // 6 AI M2 Bradley IFV (support-left armor)
    ];

    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const l = layouts[i];
      const rawX = sx + downX * l.d + rightX * l.r;
      const rawZ = sz + downZ * l.d + rightZ * l.r;
      const safe = nudgeOutOfBuilding(rawX, rawZ, sq.isVehicle ? 3.4 : 2.0);
      sq.x = safe.x;
      sq.z = safe.z;
      sq.y = groundY(sq.x, sq.z);
      sq.targetX = sq.x;
      sq.targetZ = sq.z;
      sq.yaw = yaw + Math.PI; // faces +down toward zombies
      sq.hp = sq.hpMax;
      sq.bleedTimer = 0;
      sq.reviveProg = 0;
      sq.holding = false;
      sq.focusIdx = -1;
      sq.escortIdx = -1;
      sq.pendingBuild = null;
      sq.fireCd = 0.3 + i * 0.08;
      if (sq.isVehicle) {
        sq.turretYaw = sq.yaw;
        sq.turretGoalYaw = sq.yaw;
        sq.recoil = 0;
        sq.flashTimer = 0;
        sq.coaxCd = 0.2;
      }
      sq.state = "standby";
      sq.selected = i === 0;
    }

    // Place Aid Station (near triage tents) & Evac Point (near helipad/rear avenue)
    activeSectorId = sector.id || "";
    const tentOff = sector.tents && sector.tents[0] ? sector.tents[0] : { ox: -16, oz: -14 };
    const aidSafe = nudgeOutOfBuilding(sx + tentOff.ox * 0.72, sz + tentOff.oz * 0.72, 2.2);
    objectives.aidStation.x = aidSafe.x;
    objectives.aidStation.z = aidSafe.z;
    objectives.aidStation.y = groundY(aidSafe.x, aidSafe.z);
    objectives.aidStation.built = false;
    objectives.aidStation.prog = 0;

    const evacOff = sector.helipad ? sector.helipad : { ox: -18, oz: 14 };
    const evacSafe = nudgeOutOfBuilding(sx + evacOff.ox * 0.78, sz + evacOff.oz * 0.78, 2.5);
    objectives.evacPoint.x = evacSafe.x;
    objectives.evacPoint.z = evacSafe.z;
    objectives.evacPoint.y = groundY(evacSafe.x, evacSafe.z);
    objectives.evacPoint.opened = false;
    objectives.evacPoint.prog = 0;
    objectives.evacPoint.zombiesBlocking = 0;

    aidBeaconMesh.visible = true;
    aidBeaconMesh.position.set(objectives.aidStation.x, objectives.aidStation.y + 0.16, objectives.aidStation.z);
    evacBeaconMesh.visible = true;
    evacBeaconMesh.position.set(objectives.evacPoint.x, objectives.evacPoint.y + 0.16, objectives.evacPoint.z);

    possessedSquadIdx = -1;
    possessedPose = null;
    chopperCenter = { x: sx, z: sz };
    chopperTarget = null;
    wpRing.visible = false;
    dirtySquads = true;
    syncVisuals(0, 0, 0);
  }

  function selectSquad(indexOrAll, additive = false) {
    if (indexOrAll === -1) {
      for (const sq of squads) sq.selected = true;
      return;
    }
    for (let i = 0; i < squads.length; i++) {
      if (additive) {
        if (i === indexOrAll) squads[i].selected = !squads[i].selected;
      } else {
        squads[i].selected = i === indexOrAll;
      }
    }
  }

  function getSelectedSquads() {
    return squads.filter((s) => s.selected);
  }

  function holdSelectedSquads() {
    let held = 0;
    for (const sq of getSelectedSquads()) {
      if (sq.hp <= 0) continue;
      sq.targetX = sq.x;
      sq.targetZ = sq.z;
      sq.holding = true;
      sq.state = "holding";
      held++;
    }
    return held;
  }

  function issueMoveOrder(wx, wz) {
    const sel = getSelectedSquads().filter((s) => s.hp > 0);
    if (!sel.length) return false;
    let slot = 0;
    for (const sq of sel) {
      const ox = (slot % 2 === 0 ? -1 : 1) * Math.floor((slot + 1) / 2) * 5.8;
      const oz = -Math.floor(slot / 2) * 5.8;
      const safe = nudgeOutOfBuilding(wx + ox, wz + oz, sq.isVehicle ? 3.2 : 1.8);
      sq.targetX = safe.x;
      sq.targetZ = safe.z;
      sq.holding = false;
      sq.focusIdx = -1;
      sq.escortIdx = -1;
      sq.pendingBuild = null;
      sq.state = "moving";
      slot++;
    }
    wpRing.position.set(wx, groundY(wx, wz) + 0.18, wz);
    wpRing.material.color.setHex(0x38bdf8);
    wpRing.visible = true;
    wpTimer = 1.6;
    return true;
  }

  function issueFocusFire(zombieIdx, wx, wz) {
    const sel = getSelectedSquads().filter((s) => s.hp > 0);
    if (!sel.length) return false;
    for (const sq of sel) {
      sq.focusIdx = zombieIdx;
      sq.holding = false;
    }
    wpRing.position.set(wx, groundY(wx, wz) + 0.22, wz);
    wpRing.material.color.setHex(0xf87171);
    wpRing.visible = true;
    wpTimer = 1.2;
    return true;
  }

  function pickSquadAtScreen(ndcX, ndcY, camera, additive = false) {
    if (!camera) return -1;
    let bestIdx = -1;
    let bestDist = 0.085; // ~60px generous click radius on 1440x900
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      _proj.set(sq.x, sq.y + 1.8, sq.z).project(camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      const d = Math.hypot(_proj.x - ndcX, _proj.y - ndcY);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) selectSquad(bestIdx, additive);
    return bestIdx;
  }

  function selectSquadsInScreenRect(x0, y0, x1, y1, camera, additive = false) {
    if (!camera || typeof window === "undefined") return 0;
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const w = window.innerWidth, h = window.innerHeight;
    let count = 0;
    const hits = [];
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      _proj.set(sq.x, sq.y + 1.5, sq.z).project(camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      const sx = (_proj.x * 0.5 + 0.5) * w;
      const sy = (-_proj.y * 0.5 + 0.5) * h;
      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        hits.push(i);
        count++;
      }
    }
    if (count > 0) {
      for (let i = 0; i < squads.length; i++) {
        const inBox = hits.includes(i);
        if (additive) { if (inBox) squads[i].selected = true; }
        else squads[i].selected = inBox;
      }
    }
    return count;
  }

  function executeShellImpact(sh) {
    const hitPos = new THREE.Vector3(sh.tx, sh.ty, sh.tz);
    if (typeof triggerBlastAudio === "function") triggerBlastAudio(hitPos);
    emitSfx("rpg_boom", performance.now() * 0.001, 25);

    if (sh.hitBuilding && buildingDestruction && typeof buildingDestruction.damageAtPoint === "function") {
      buildingDestruction.damageAtPoint(hitPos, { power: 96, radius: 5.5, weapon: "tank_120mm" });
    } else {
      if (roadCraters && typeof roadCraters.addCrater === "function") {
        roadCraters.addCrater(sh.tx, sh.tz, 3.8);
      }
      if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
        buildingDestruction.triggerBlastFlash(sh.tx, sh.ty + 1.0, sh.tz, 64.0, 68.0, 0.34);
      }
    }
    if (zombieHorde && typeof zombieHorde.applyBlastDamage === "function") {
      zombieHorde.applyBlastDamage(sh.tx, sh.tz, 9.5, 220);
    }
    if (squads[M1_IDX].hp > 0 && squads[M1_IDX].state === "firing") squads[M1_IDX].state = "standby";
  }

  function fireTankArtillery(wx, wy, wz, hitBuilding = false) {
    const tank = squads[M1_IDX];
    const targetY = Number.isFinite(wy) ? wy : groundY(wx, wz);
    const dx = wx - tank.x, dz = wz - tank.z;
    const goalYaw = Math.atan2(dx, dz);
    tank.turretGoalYaw = goalYaw;
    tank.turretYaw = goalYaw;
    tank.recoil = 0.72;
    tank.flashTimer = 0.18;
    tank.state = "firing";
    shellsFired++;
    emitSfx("rpg_boom", performance.now() * 0.001, 18);

    const sx = tank.x + Math.sin(goalYaw) * 7.2;
    const sz = tank.z + Math.cos(goalYaw) * 7.2;
    const sy = tank.y + 2.65;
    activeShells.push({
      sx, sy, sz,
      tx: wx, ty: targetY, tz: wz,
      hitBuilding: Boolean(hitBuilding),
      t: 0,
      dur: Math.max(0.24, Math.min(0.65, Math.hypot(dx, dz) / 140)),
    });
    return { ok: true, from: [sx, sy, sz], to: [wx, targetY, wz], hitBuilding: Boolean(hitBuilding) };
  }

  function deployBarricade(wx, wz, headingRad = -0.504) {
    const by = groundY(wx, wz);
    const mesh = new THREE.Mesh(barrierGeo, unitMat);
    mesh.position.set(wx, by, wz);
    mesh.rotation.y = headingRad;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const rec = { x: wx, y: by, z: wz, radius: 5.8, rotY: headingRad, hp: 320, mesh };
    barricades.push(rec);
    tacticalBlockers.push(rec);
    return rec;
  }

  function plantMine(wx, wz) {
    if (mines.length >= MAX_MINES) mines.shift();
    const my = groundY(wx, wz) + 0.08;
    const rec = { x: wx, y: my, z: wz, armed: true, triggerR: 3.8, blastR: 7.5, dmg: 280 };
    mines.push(rec);
    dirtySquads = true;
    return rec;
  }

  function clearMines() {
    mines.length = 0;
    mineMesh.count = 0;
    mineMesh.visible = false;
  }

  function clearBarricades() {
    for (let i = barricades.length - 1; i >= 0; i--) {
      const b = barricades[i];
      if (b.mesh) group.remove(b.mesh);
      const bi = tacticalBlockers.indexOf(b);
      if (bi !== -1) tacticalBlockers.splice(bi, 1);
    }
    barricades.length = 0;
  }

  function assignEscortTarget(aiIdx, mobileIdx) {
    if (aiIdx < 3 || aiIdx >= squads.length) return false;
    if (mobileIdx < 0 || mobileIdx > 2) {
      squads[aiIdx].escortIdx = -1;
      return true;
    }
    squads[aiIdx].escortIdx = mobileIdx;
    squads[aiIdx].holding = false;
    squads[aiIdx].state = "escorting";
    return true;
  }

  function setPossessedSquad(idx, pose = null) {
    if (idx < 0 || idx > 2) {
      possessedSquadIdx = -1;
      possessedPose = null;
      dirtySquads = true;
      return -1;
    }
    possessedSquadIdx = idx;
    if (pose && Number.isFinite(pose.x) && Number.isFinite(pose.z)) {
      possessedPose = { x: pose.x, z: pose.z, yaw: Number.isFinite(pose.yaw) ? pose.yaw : squads[idx].yaw };
      const sq = squads[idx];
      sq.x = pose.x;
      sq.z = pose.z;
      sq.y = Number.isFinite(pose.y) ? pose.y : groundY(sq.x, sq.z);
      sq.yaw = possessedPose.yaw;
      sq.targetX = sq.x;
      sq.targetZ = sq.z;
    }
    dirtySquads = true;
    return possessedSquadIdx;
  }

  function dispatchMobileBuild(kind, wx, wz, headingRad = -0.504) {
    // Strictly dispatch ONLY Mobile Squads (0..2)!
    let chosen = null;
    let bestD = Infinity;
    for (let i = 0; i <= 2; i++) {
      const sq = squads[i];
      if (sq.hp <= 0) continue;
      const d = Math.hypot(sq.x - wx, sq.z - wz) - (sq.selected ? 18 : 0);
      if (d < bestD) { bestD = d; chosen = sq; }
    }
    if (!chosen) return null;
    const safe = nudgeOutOfBuilding(wx, wz, 1.8);
    chosen.targetX = safe.x;
    chosen.targetZ = safe.z;
    chosen.holding = false;
    chosen.pendingBuild = { kind: kind === "mine" ? "mine" : "barricade", x: safe.x, z: safe.z, headingRad };
    chosen.state = "moving";
    wpRing.position.set(safe.x, groundY(safe.x, safe.z) + 0.2, safe.z);
    wpRing.material.color.setHex(kind === "mine" ? 0xef4444 : 0xa855f7);
    wpRing.visible = true;
    wpTimer = 1.6;
    return chosen.idx;
  }

  function interactObjective(wx, wz) {
    const dAid = Math.hypot(wx - objectives.aidStation.x, wz - objectives.aidStation.z);
    if (!objectives.aidStation.built && dAid <= objectives.aidStation.radius + 3.0) {
      objectives.aidStation.prog = Math.min(objectives.aidStation.dur, objectives.aidStation.prog + 0.95);
      if (objectives.aidStation.prog >= objectives.aidStation.dur) {
        objectives.aidStation.built = true;
        if (onObjectiveEventCb) onObjectiveEventCb({ kind: "aid_built", sectorId: activeSectorId });
      }
      return { kind: "aid_station", built: objectives.aidStation.built, prog: +(objectives.aidStation.prog / objectives.aidStation.dur).toFixed(2) };
    }
    const dEvac = Math.hypot(wx - objectives.evacPoint.x, wz - objectives.evacPoint.z);
    if (!objectives.evacPoint.opened && dEvac <= objectives.evacPoint.radius + 3.0) {
      const zNear = zombieHorde?.countZombiesNear ? zombieHorde.countZombiesNear(objectives.evacPoint.x, objectives.evacPoint.z, 12.0) : 0;
      objectives.evacPoint.zombiesBlocking = zNear;
      if (zNear >= 6) {
        return { kind: "evac_blocked", zombiesBlocking: zNear };
      }
      objectives.evacPoint.prog = Math.min(objectives.evacPoint.dur, objectives.evacPoint.prog + 1.05);
      if (objectives.evacPoint.prog >= objectives.evacPoint.dur) {
        objectives.evacPoint.opened = true;
        if (onObjectiveEventCb) onObjectiveEventCb({ kind: "evac_opened", sectorId: activeSectorId });
      }
      return { kind: "evac_point", opened: objectives.evacPoint.opened, prog: +(objectives.evacPoint.prog / objectives.evacPoint.dur).toFixed(2) };
    }
    return null;
  }

  function getObjectives() {
    return {
      sectorId: activeSectorId,
      aidStation: { ...objectives.aidStation },
      evacPoint: { ...objectives.evacPoint },
    };
  }

  function setObjectivesState(st) {
    if (!st) return;
    if (st.aidBuilt !== undefined) {
      objectives.aidStation.built = Boolean(st.aidBuilt);
      objectives.aidStation.prog = objectives.aidStation.built ? objectives.aidStation.dur : 0;
    }
    if (st.evacOpened !== undefined) {
      objectives.evacPoint.opened = Boolean(st.evacOpened);
      objectives.evacPoint.prog = objectives.evacPoint.opened ? objectives.evacPoint.dur : 0;
    }
  }

  function exportSectorConstructs() {
    return {
      barricades: barricades.filter((b) => b.hp > 0).map((b) => ({ x: b.x, z: b.z, rotY: b.rotY, hp: b.hp })),
      mines: mines.map((m) => ({ x: m.x, z: m.z })),
      aidBuilt: objectives.aidStation.built,
      evacOpened: objectives.evacPoint.opened,
    };
  }

  function importSectorConstructs(data) {
    clearBarricades();
    clearMines();
    if (!data) return;
    if (Array.isArray(data.barricades)) {
      for (const b of data.barricades) {
        const rec = deployBarricade(b.x, b.z, b.rotY ?? -0.504);
        rec.hp = Number.isFinite(b.hp) ? b.hp : 320;
      }
    }
    if (Array.isArray(data.mines)) {
      for (const m of data.mines) plantMine(m.x, m.z);
    }
    setObjectivesState({ aidBuilt: Boolean(data.aidBuilt), evacOpened: Boolean(data.evacOpened) });
    dirtySquads = true;
  }

  function clearObstacleAt(wx, wz) {
    let clearedRubble = 0, clearedCraters = 0, clearedBarricades = 0;
    if (buildingDestruction && typeof buildingDestruction.clearRubbleAt === "function") {
      const r = buildingDestruction.clearRubbleAt(wx, wz, 22.0);
      clearedRubble = (r?.clearedFields || 0) + (r?.clearedChunks || 0);
    }
    if (roadCraters && typeof roadCraters.clearCraterAt === "function") {
      clearedCraters = roadCraters.clearCraterAt(wx, wz, 14.0);
    }
    for (let i = barricades.length - 1; i >= 0; i--) {
      const b = barricades[i];
      if (Math.hypot(b.x - wx, b.z - wz) <= 12.0) {
        group.remove(b.mesh);
        barricades.splice(i, 1);
        const bi = tacticalBlockers.indexOf(b);
        if (bi !== -1) tacticalBlockers.splice(bi, 1);
        clearedBarricades++;
      }
    }
    return { clearedRubble, clearedCraters, clearedBarricades };
  }

  function summonChopperSupport(wx, wz) {
    chopperTarget = { x: wx, z: wz };
    chopperTimer = 14.0;
    return true;
  }

  // STRICTLY uses `_unitScl.set(1, 1, 1)` — immune to tracer/muzzle scaling contamination!
  function syncSquadInst(inst, sq, elapsed, offsets, isPossessed = false) {
    const moving = sq.state === "moving" || sq.state === "escorting";
    const aliveCount = sq.hp > 0 ? Math.max(1, Math.ceil((sq.hp / sq.hpMax) * sq.count)) : 0;
    for (let i = 0; i < sq.count; i++) {
      // Hide slot 0 (camera avatar) when possessed in FPS/TPS while 3 squadmates cover in wedge!
      if (isPossessed && i === 0) {
        _pos.set(sq.x, -999, sq.z);
        _unitScl.set(0, 0, 0);
        _quat.identity();
        inst.setMatrixAt(i, _mat.compose(_pos, _quat, _unitScl));
        continue;
      }
      const o = isPossessed ? WEDGE_FOLLOW[i - 1] || offsets[i] : offsets[i];
      const cy = Math.cos(sq.yaw), sy = Math.sin(sq.yaw);
      const px = sq.x + o[0] * cy + o[1] * sy;
      const pz = sq.z - o[0] * sy + o[1] * cy;
      _unitScl.set(1, 1, 1);
      if (i >= aliveCount) {
        _pos.set(px, groundY(px, pz) + 0.22, pz);
        _euler.set(Math.PI * 0.5, sq.yaw + i * 0.6, 0);
      } else {
        const bob = moving ? Math.abs(Math.sin(elapsed * 9.5 + i * 1.4)) * 0.20 : 0;
        const roll = moving ? Math.sin(elapsed * 9.5 + i * 1.4) * 0.08 : 0;
        _pos.set(px, groundY(px, pz) + bob, pz);
        _euler.set(moving ? 0.14 : 0, sq.yaw, roll);
      }
      _quat.setFromEuler(_euler);
      inst.setMatrixAt(i, _mat.compose(_pos, _quat, _unitScl));
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  const OFF_4 = [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]];
  // Wide flanking wing kept clear of the 4.2m TPS over-the-shoulder camera arm!
  const WEDGE_FOLLOW = [[-3.8, -0.8], [3.8, -0.8], [-5.2, -3.6]];
  const OFF_NYPD = [[-1.8, -1.2], [0, -1.2], [1.8, -1.2], [-1.8, 1.2], [0, 1.2], [1.8, 1.2]];
  const OFF_INF = [[-2.5, -1.4], [-0.85, -1.4], [0.85, -1.4], [2.5, -1.4], [-2.5, 1.1], [-0.85, 1.1], [0.85, 1.1], [2.5, 1.1]];
  let dirtySquads = true;

  function syncVisuals(dt, elapsed, nightFactor = 0, camera = null) {
    if (dirtySquads || squads[0].state === "moving" || possessedSquadIdx === 0) syncSquadInst(alphaInst, squads[0], elapsed, OFF_4, possessedSquadIdx === 0);
    if (dirtySquads || squads[1].state === "moving" || possessedSquadIdx === 1) syncSquadInst(bravoInst, squads[1], elapsed, OFF_4, possessedSquadIdx === 1);
    if (dirtySquads || squads[2].state === "moving" || possessedSquadIdx === 2) syncSquadInst(charlieInst, squads[2], elapsed, OFF_4, possessedSquadIdx === 2);
    if (dirtySquads || squads[3].state === "moving" || squads[3].state === "escorting") syncSquadInst(nypdInst, squads[3], elapsed, OFF_NYPD, false);
    if (dirtySquads || squads[4].state === "moving" || squads[4].state === "escorting") syncSquadInst(infInst, squads[4], elapsed, OFF_INF, false);
    dirtySquads = false;

    // Proximity Mines 1-DC InstancedMesh
    mineMesh.count = mines.length;
    mineMesh.visible = mines.length > 0;
    if (mines.length > 0) {
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i];
        _pos.set(m.x, m.y, m.z);
        _quat.identity();
        _fxScl.set(1, 1, 1);
        mineMesh.setMatrixAt(i, _mat.compose(_pos, _quat, _fxScl));
      }
      mineMesh.instanceMatrix.needsUpdate = true;
      mineMat.emissiveIntensity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 8.0));
    }

    // Objective Beacons pulse (Aid Station emerald/green, Evac Point amber -> bright cyan-green when opened!)
    if (aidBeaconMesh.visible) {
      aidBeaconMat.color.setHex(objectives.aidStation.built ? 0x22c55e : 0x10b981);
      aidBeaconMat.opacity = objectives.aidStation.built ? 0.85 : 0.45 + 0.25 * Math.sin(elapsed * 4.0);
    }
    if (evacBeaconMesh.visible) {
      evacBeaconMat.color.setHex(objectives.evacPoint.opened ? 0x38bdf8 : objectives.evacPoint.zombiesBlocking >= 6 ? 0xef4444 : 0xf59e0b);
      evacBeaconMat.opacity = objectives.evacPoint.opened ? 0.88 : 0.45 + 0.25 * Math.sin(elapsed * 4.5);
    }

    // M1 Abrams (squads[M1_IDX])
    const tk = squads[M1_IDX];
    m1.root.position.set(tk.x, tk.y, tk.z);
    m1.root.rotation.y = tk.yaw;
    m1.turret.rotation.y = tk.turretYaw - tk.yaw;
    if (tk.recoil > 0) tk.recoil = Math.max(0, tk.recoil - dt * 2.4);
    m1.barrel.position.z = -tk.recoil;
    if (tk.flashTimer > 0) {
      tk.flashTimer = Math.max(0, tk.flashTimer - dt);
      m1.flash.visible = true;
      m1.flash.scale.setScalar(0.75 + tk.flashTimer * 4.0);
    } else {
      m1.flash.visible = false;
    }

    // M2 Bradley (squads[M2_IDX])
    const br = squads[M2_IDX];
    m2.root.position.set(br.x, br.y, br.z);
    m2.root.rotation.y = br.yaw;
    m2.turret.rotation.y = br.turretYaw - br.yaw;
    if (br.recoil > 0) br.recoil = Math.max(0, br.recoil - dt * 4.5);
    if (m2.barrel) m2.barrel.position.z = -br.recoil * 0.35;
    if (m2.flash) {
      if (br.flashTimer > 0) {
        br.flashTimer = Math.max(0, br.flashTimer - dt);
        m2.flash.visible = true;
        m2.flash.scale.setScalar(0.8 + br.flashTimer * 5.0);
      } else {
        m2.flash.visible = false;
      }
    }

    // Persistent ground rings + M1 dual range rings + Charlie 15m heal ring
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const ring = selRings[i];
      ring.visible = (sq.hp > 0 || sq.state === "bleeding") && possessedSquadIdx !== i;
      ring.position.set(sq.x, sq.y + 0.16, sq.z);
      ring.material.opacity = sq.selected ? 0.96 : sq.isMobile ? 0.56 : 0.32;
      const pulse = sq.selected ? 1.0 + 0.05 * Math.sin(elapsed * 5.0 + i) : 1.0;
      ring.scale.setScalar((sq.isVehicle ? 1.62 : sq.isMobile ? 1.42 : 1.24) * pulse);
    }
    m1CoaxRing.visible = tk.selected && tk.hp > 0;
    m1MainRing.visible = tk.selected && tk.hp > 0;
    if (m1CoaxRing.visible) {
      m1CoaxRing.position.set(tk.x, tk.y + 0.14, tk.z);
      m1MainRing.position.set(tk.x, tk.y + 0.12, tk.z);
    }
    const ch = squads[CHARLIE_IDX];
    emsHealRing.visible = ch.selected && ch.hp > 0;
    if (emsHealRing.visible) emsHealRing.position.set(ch.x, ch.y + 0.14, ch.z);

    // UH-60 Black Hawk patrol orbit — stay on far overwatch arc away from camera lens so it NEVER occludes squads
    if (chopperTimer > 0) {
      chopperTimer = Math.max(0, chopperTimer - dt);
      if (chopperTimer === 0) chopperTarget = null;
    }
    const hc = chopperTarget || chopperCenter;
    const hRad = chopperTarget ? 28 : 42;
    let hAng;
    if (camera) {
      const camAwayAng = Math.atan2(hc.z - camera.position.z, hc.x - camera.position.x);
      hAng = camAwayAng + Math.sin(elapsed * (chopperTarget ? 0.55 : 0.30)) * 0.92;
    } else {
      hAng = elapsed * (chopperTarget ? 0.65 : 0.28);
    }
    let hx = hc.x + Math.cos(hAng) * hRad;
    let hz = hc.z + Math.sin(hAng) * hRad;
    let hy = groundY(hc.x, hc.z) + (chopperTarget ? 30 : 38) + Math.sin(elapsed * 1.4) * 1.4;
    // Extra safety: never fly inside 65m of camera lens
    if (camera) {
      const dCam = Math.hypot(hx - camera.position.x, hy - camera.position.y, hz - camera.position.z);
      chopper.root.visible = dCam >= 58;
    } else {
      chopper.root.visible = true;
    }
    chopper.root.position.set(hx, hy, hz);
    chopper.root.rotation.y = -(hAng + Math.PI * 0.5);
    chopper.rotor.rotation.y = elapsed * 24.0;
    if (chopper.tailRotor) chopper.tailRotor.rotation.x = elapsed * 36.0;
    if (chopper.searchlight) chopper.searchlight.visible = (nightFactor || 0) > 0.25;

    // Pooled tracers & muzzles (STRICTLY uses `_fxScl` + camera-proximity hide so lenses stay clean!)
    const camPosX = camera ? camera.position.x : 0;
    const camPosY = camera ? camera.position.y : 0;
    const camPosZ = camera ? camera.position.z : 0;
    const hasCamPos = Boolean(camera && camera.position);
    let tAlive = 0;
    for (let i = 0; i < MAX_TRACERS; i++) {
      const tr = tracerSlots[i];
      if (!tr.active) continue;
      tr.t += dt;
      if (tr.t >= tr.dur) { tr.active = false; continue; }
      if (hasCamPos) {
        const dStart = Math.hypot(tr.sx - camPosX, tr.sy - camPosY, tr.sz - camPosZ);
        if (dStart < 1.8) continue;
      }
      const u = tr.t / tr.dur;
      _pos.set(tr.sx + (tr.tx - tr.sx) * u, tr.sy + (tr.ty - tr.sy) * u, tr.sz + (tr.tz - tr.sz) * u);
      if (hasCamPos) {
        const dCur = Math.hypot(_pos.x - camPosX, _pos.y - camPosY, _pos.z - camPosZ);
        if (dCur < 1.5) continue;
      }
      _look.set(tr.tx, tr.ty, tr.tz);
      _rotMat.lookAt(_pos, _look, _up);
      _quat.setFromRotationMatrix(_rotMat);
      _fxScl.set(1, 1, Math.max(0.5, Math.min(1.5, Math.hypot(tr.tx - tr.sx, tr.tz - tr.sz) * 0.045)));
      tracerMesh.setMatrixAt(tAlive, _mat.compose(_pos, _quat, _fxScl));
      _col.setHex(tr.hex);
      tracerMesh.setColorAt(tAlive, _col);
      tAlive++;
    }
    tracerMesh.count = tAlive;
    tracerMesh.visible = tAlive > 0;
    if (tAlive > 0) {
      tracerMesh.instanceMatrix.needsUpdate = true;
      if (tracerMesh.instanceColor) tracerMesh.instanceColor.needsUpdate = true;
    }

    let mAlive = 0;
    for (let i = 0; i < MAX_MUZZLES; i++) {
      const mz = muzzleSlots[i];
      if (!mz.active) continue;
      mz.t += dt;
      if (mz.t >= mz.dur) { mz.active = false; continue; }
      if (hasCamPos) {
        const dCam = Math.hypot(mz.x - camPosX, mz.y - camPosY, mz.z - camPosZ);
        if (dCam < 2.6) continue;
      }
      _pos.set(mz.x, mz.y, mz.z);
      if (camera && camera.quaternion) _quat.copy(camera.quaternion);
      else _quat.identity();
      _fxScl.setScalar(mz.s * (1.0 - (mz.t / mz.dur) * 0.55));
      muzzleMesh.setMatrixAt(mAlive, _mat.compose(_pos, _quat, _fxScl));
      mAlive++;
    }
    muzzleMesh.count = mAlive;
    muzzleMesh.visible = mAlive > 0;
    if (mAlive > 0) muzzleMesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, elapsed, nightFactor = 0, paused = false, camera = null) {
    if (paused) {
      syncVisuals(0, elapsed || 0, nightFactor, camera);
      return;
    }
    const safeDt = Math.min(dt || 0, 0.05);
    const nowSec = performance.now() * 0.001;

    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      if (sq.state === "bleeding") {
        sq.bleedTimer -= safeDt;
        if (sq.bleedTimer <= 0) { sq.state = "down"; sq.bleedTimer = 0; }
        continue;
      }
      if (sq.hp <= 0) { sq.state = "down"; continue; }
      if (sq.fireCd > 0) sq.fireCd = Math.max(0, sq.fireCd - safeDt);
      if (sq.coaxCd > 0) sq.coaxCd = Math.max(0, sq.coaxCd - safeDt);

      // AI Escort follow target (~10m offset behind/beside Mobile Squad)
      if (!sq.isMobile && sq.escortIdx >= 0 && sq.escortIdx <= 2 && squads[sq.escortIdx].hp > 0) {
        const leader = squads[sq.escortIdx];
        const ang = (sq.idx - 3) * 1.15 + 1.8;
        sq.targetX = leader.x + Math.cos(ang) * 10.0;
        sq.targetZ = leader.z + Math.sin(ang) * 10.0;
        sq.holding = false;
      }

      const dx = sq.targetX - sq.x;
      const dz = sq.targetZ - sq.z;
      const dist = Math.hypot(dx, dz);
      let isMoving = false;
      if (possessedSquadIdx === i && possessedPose) {
        sq.x = possessedPose.x;
        sq.z = possessedPose.z;
        sq.y = groundY(sq.x, sq.z);
        sq.yaw = possessedPose.yaw;
        sq.targetX = sq.x;
        sq.targetZ = sq.z;
        sq.state = "possessed";
      } else if (!sq.holding && dist > 0.6) {
        isMoving = true;
        sq.state = sq.escortIdx >= 0 ? "escorting" : "moving";
        const cr = roadCraters?.sampleCraterAt?.(sq.x, sq.z);
        const spd = cr?.slowdown ? sq.speed * cr.slowdown : sq.speed;
        const step = Math.min(dist, spd * safeDt);
        const nx = sq.x + (dx / dist) * step;
        const nz = sq.z + (dz / dist) * step;
        if (!buildingDestruction?.isRoadBlocked?.(nx, nz, 1.2)) {
          const safe = nudgeOutOfBuilding(nx, nz, sq.isVehicle ? 2.8 : 1.6);
          sq.x = safe.x;
          sq.z = safe.z;
        } else {
          sq.targetX = sq.x;
          sq.targetZ = sq.z;
          sq.state = "blocked";
          isMoving = false;
        }
        const wantYaw = Math.atan2(dx, dz);
        let diff = wantYaw - sq.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sq.yaw += diff * Math.min(1, safeDt * 6.5);
        sq.y = groundY(sq.x, sq.z);
        if (sq.isVehicle && sq.flashTimer <= 0) sq.turretGoalYaw = sq.yaw;
      } else if (sq.state === "moving" || sq.state === "escorting") {
        sq.state = sq.holding ? "holding" : "standby";
      }

      // Mobile Squad pending build execution on arrival!
      if (sq.isMobile && sq.pendingBuild) {
        const bd = Math.hypot(sq.x - sq.pendingBuild.x, sq.z - sq.pendingBuild.z);
        if (bd <= 5.5) {
          const pb = sq.pendingBuild;
          sq.pendingBuild = null;
          if (pb.kind === "mine") plantMine(pb.x, pb.z);
          else deployBarricade(pb.x, pb.z, pb.headingRad);
        }
      }

      // Charlie Mobile Squad (canHeal) heals + revives nearby allies in 15m (AND still fires rifle!)
      if (sq.canHeal) {
        for (const other of squads) {
          if (other === sq || other.state === "down") continue;
          const d = Math.hypot(other.x - sq.x, other.z - sq.z);
          if (other.state === "bleeding" && d <= 9.5) {
            other.reviveProg += safeDt;
            if (other.reviveProg >= 3.0) {
              other.hp = Math.round(other.hpMax * 0.45);
              other.state = "standby";
              other.bleedTimer = 0;
              other.reviveProg = 0;
              dirtySquads = true;
            }
          } else if (other.hp > 0 && other.hp < other.hpMax && d <= 15.0) {
            other.hp = Math.min(other.hpMax, other.hp + 16.0 * safeDt);
          }
        }
      }

      if (zombieHorde && sq.weaponRange > 0) {
        const tgt = zombieHorde.queryNearestTarget(sq.x, sq.z, sq.weaponRange, sq.id === "m1_tank");
        if (tgt) {
          const aimYaw = Math.atan2(tgt.x - sq.x, tgt.z - sq.z);
          if (sq.isVehicle) {
            sq.turretGoalYaw = aimYaw;
          } else if (!isMoving && possessedSquadIdx !== i) {
            let diff = aimYaw - sq.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            sq.yaw += diff * Math.min(1, safeDt * 6.5);
            dirtySquads = true;
          }
          if (!isMoving && !sq.holding && possessedSquadIdx !== i) sq.state = "firing";

          const mult = sq.dpsMult || 1.0;
          if (sq.id === "m1_tank") {
            if (tgt.dist < sq.coaxRange) {
              if (sq.coaxCd <= 0) {
                sq.coaxCd = 0.24;
                const sx = sq.x + Math.sin(sq.turretYaw) * 2.8;
                const sz = sq.z + Math.cos(sq.turretYaw) * 2.8;
                spawnTracer(sx, sq.y + 2.4, sz, tgt.x, tgt.y, tgt.z, 0xf97316, 0.10);
                emitSfx("rifle", nowSec, 22);
                zombieHorde.damageZombie(tgt.idx, 24 * mult, (tgt.x - sq.x) * 0.04, (tgt.z - sq.z) * 0.04);
              }
            } else if (sq.fireCd <= 0 && activeShells.length < 2) {
              sq.fireCd = 4.2;
              fireTankArtillery(tgt.x, tgt.y - 0.8, tgt.z, false);
            }
          } else if (sq.id === "m2_bradley" && sq.fireCd <= 0) {
            sq.fireCd = 0.34;
            sq.recoil = 0.65;
            sq.flashTimer = 0.09;
            const sx = sq.x + Math.sin(sq.turretYaw) * 4.2;
            const sz = sq.z + Math.cos(sq.turretYaw) * 4.2;
            spawnTracer(sx, sq.y + 3.0, sz, tgt.x, tgt.y, tgt.z, 0xfbbf24, 0.14);
            emitSfx("shotgun", nowSec, 26);
            zombieHorde.damageZombie(tgt.idx, 36 * mult, (tgt.x - sq.x) * 0.05, (tgt.z - sq.z) * 0.05);
          } else if (sq.fireCd <= 0) {
            sq.fireCd = sq.isMobile ? 0.19 : sq.id === "infantry" ? 0.34 : 0.40;
            const spreadX = (Math.random() - 0.5) * 1.4;
            const spreadZ = (Math.random() - 0.5) * 1.4;
            const tHex = 0xffd27a;
            spawnTracer(sq.x + spreadX, sq.y + 2.3, sq.z + spreadZ, tgt.x, tgt.y, tgt.z, tHex, 0.11);
            emitSfx(sq.id === "nypd" ? "pistol" : "rifle", nowSec, 28);
            zombieHorde.damageZombie(tgt.idx, 24 * mult, (tgt.x - sq.x) * 0.04, (tgt.z - sq.z) * 0.04);
          }
        } else if (!isMoving && sq.state === "firing") {
          sq.state = sq.holding ? "holding" : "standby";
        }
      }

      if (sq.isVehicle) {
        let tDiff = sq.turretGoalYaw - sq.turretYaw;
        while (tDiff > Math.PI) tDiff -= Math.PI * 2;
        while (tDiff < -Math.PI) tDiff += Math.PI * 2;
        sq.turretYaw += tDiff * Math.min(1, safeDt * 7.5);
      }
    }

    // Proximity Mines detonation check (trigger < 3.8m -> 7.5m blast, 280 dmg!)
    if (mines.length > 0 && zombieHorde) {
      for (let i = mines.length - 1; i >= 0; i--) {
        const m = mines[i];
        const nearZ = zombieHorde.queryNearestTarget(m.x, m.z, m.triggerR, false);
        if (nearZ) {
          mines.splice(i, 1);
          if (typeof zombieHorde.applyBlastDamage === "function") {
            zombieHorde.applyBlastDamage(m.x, m.z, m.blastR, m.dmg);
          }
          if (roadCraters && typeof roadCraters.addCrater === "function") {
            roadCraters.addCrater(m.x, m.z, 2.2);
          }
          if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
            buildingDestruction.triggerBlastFlash(m.x, m.y + 0.8, m.z, 48.0, 52.0, 0.28);
          }
          emitSfx("rpg_boom", nowSec, 20);
        }
      }
    }

    // Mobile-Squad-ONLY Aid Station & Evac Point progression (AI Escorts 3..6 CANNOT build/open!)
    let mobileAtAid = false;
    let mobileAtEvac = false;
    for (let i = 0; i <= 2; i++) {
      const sq = squads[i];
      if (sq.hp <= 0) continue;
      if (Math.hypot(sq.x - objectives.aidStation.x, sq.z - objectives.aidStation.z) <= objectives.aidStation.radius) {
        mobileAtAid = true;
      }
      if (Math.hypot(sq.x - objectives.evacPoint.x, sq.z - objectives.evacPoint.z) <= objectives.evacPoint.radius) {
        mobileAtEvac = true;
      }
    }
    if (!objectives.aidStation.built && mobileAtAid) {
      objectives.aidStation.prog = Math.min(objectives.aidStation.dur, objectives.aidStation.prog + safeDt);
      if (objectives.aidStation.prog >= objectives.aidStation.dur) {
        objectives.aidStation.built = true;
        if (onObjectiveEventCb) onObjectiveEventCb({ kind: "aid_built", sectorId: activeSectorId });
      }
    }
    if (objectives.aidStation.built) {
      for (const sq of squads) {
        if (sq.hp > 0 && sq.hp < sq.hpMax && Math.hypot(sq.x - objectives.aidStation.x, sq.z - objectives.aidStation.z) <= 16.0) {
          sq.hp = Math.min(sq.hpMax, sq.hp + 14.0 * safeDt);
        }
      }
    }
    const zBlock = zombieHorde?.countZombiesNear
      ? zombieHorde.countZombiesNear(objectives.evacPoint.x, objectives.evacPoint.z, 12.0)
      : 0;
    objectives.evacPoint.zombiesBlocking = zBlock;
    if (!objectives.evacPoint.opened && mobileAtEvac && zBlock < 6) {
      objectives.evacPoint.prog = Math.min(objectives.evacPoint.dur, objectives.evacPoint.prog + safeDt);
      if (objectives.evacPoint.prog >= objectives.evacPoint.dur) {
        objectives.evacPoint.opened = true;
        if (onObjectiveEventCb) onObjectiveEventCb({ kind: "evac_opened", sectorId: activeSectorId });
      }
    }

    if (zombieHorde) {
      chopperFireCd -= safeDt;
      if (chopperFireCd <= 0) {
        const cp = chopper.root.position;
        const tgt = zombieHorde.queryNearestTarget(cp.x, cp.z, 92, true);
        if (tgt) {
          chopperFireCd = 0.22;
          spawnTracer(cp.x, cp.y - 0.8, cp.z, tgt.x, tgt.y, tgt.z, 0x7dd3fc, 0.14);
          emitSfx("rifle", nowSec, 48);
          zombieHorde.damageZombie(tgt.idx, 30, 0, 0);
        } else {
          chopperFireCd = 0.45;
        }
      }
    }

    if (activeShells.length > 0) {
      for (let i = activeShells.length - 1; i >= 0; i--) {
        const sh = activeShells[i];
        sh.t += safeDt;
        const u = Math.min(1, sh.t / sh.dur);
        const arc = Math.sin(u * Math.PI) * 5.2;
        shellMesh.position.set(sh.sx + (sh.tx - sh.sx) * u, sh.sy + (sh.ty - sh.sy) * u + arc, sh.sz + (sh.tz - sh.sz) * u);
        shellMesh.visible = true;
        if (u >= 1) {
          shellMesh.visible = false;
          activeShells.splice(i, 1);
          executeShellImpact(sh);
        }
      }
    }

    if (wpTimer > 0) {
      wpTimer -= safeDt;
      wpRing.scale.setScalar(1.1 + (1.6 - wpTimer) * 0.45);
      if (wpTimer <= 0) wpRing.visible = false;
    }

    syncVisuals(safeDt, elapsed || 0, nightFactor, camera);
  }

  function getRevealPoints(outArr, focusPos) {
    let n = 0;
    if (focusPos && n < outArr.length) outArr[n++].set(focusPos.x, focusPos.y + 0.5, focusPos.z, 26.0);
    for (let i = 0; i < squads.length && n < outArr.length; i++) {
      const sq = squads[i];
      outArr[n++].set(sq.x, sq.y + 0.8, sq.z, sq.isVehicle ? 24.0 : 20.0);
    }
    return n;
  }

  function getSquadStates() {
    return squads.map((sq) => ({
      idx: sq.idx,
      id: sq.id,
      badge: sq.badge,
      nameZh: sq.nameZh,
      shortZh: sq.shortZh,
      count: sq.count,
      isVehicle: sq.isVehicle,
      isMobile: Boolean(sq.isMobile),
      canHeal: Boolean(sq.canHeal),
      escortIdx: sq.escortIdx,
      possessed: possessedSquadIdx === sq.idx,
      color: sq.color,
      x: sq.x,
      y: sq.y + (sq.isVehicle ? 5.1 : 4.2),
      rawY: sq.y,
      z: sq.z,
      hp: Math.round(sq.hp),
      hpMax: sq.hpMax,
      bleedTimer: Math.ceil(sq.bleedTimer || 0),
      onHit: sq.onHit,
      state: sq.state,
      selected: sq.selected,
    }));
  }

  function getVisualDiagnostics(camera) {
    const soldierInsts = [alphaInst, bravoInst, charlieInst, nypdInst, infInst];
    let soldierScaleMin = Infinity;
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();
    for (const inst of soldierInsts) {
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, tmpM);
        tmpM.decompose(tmpP, tmpQ, tmpS);
        soldierScaleMin = Math.min(soldierScaleMin, tmpS.x, tmpS.y, tmpS.z);
      }
    }
    let minSoldierPxH = Infinity;
    const w = typeof window !== "undefined" ? window.innerWidth : 1440;
    const h = typeof window !== "undefined" ? window.innerHeight : 900;
    if (camera) {
      for (const sq of squads) {
        if (sq.isVehicle) continue;
        const p0 = new THREE.Vector3(sq.x, sq.y, sq.z).project(camera);
        const p1 = new THREE.Vector3(sq.x, sq.y + 3.2, sq.z).project(camera);
        const pxH = Math.abs((p1.y - p0.y) * 0.5 * h);
        minSoldierPxH = Math.min(minSoldierPxH, pxH);
      }
    }
    let minBarricadeDist = Infinity;
    for (const b of barricades) {
      for (const sq of squads) {
        minBarricadeDist = Math.min(minBarricadeDist, Math.hypot(sq.x - b.x, sq.z - b.z));
      }
    }
    return {
      soldierScaleMin: Number.isFinite(soldierScaleMin) ? +soldierScaleMin.toFixed(3) : 1,
      minSoldierPxH: Number.isFinite(minSoldierPxH) ? +minSoldierPxH.toFixed(1) : 0,
      minBarricadeDist: Number.isFinite(minBarricadeDist) ? +minBarricadeDist.toFixed(2) : 999,
      viewport: [w, h],
    };
  }

  function resetSquadHealth() {
    for (const sq of squads) {
      sq.hp = sq.hpMax;
      sq.bleedTimer = 0;
      sq.reviveProg = 0;
      sq.holding = false;
      if (sq.state === "down" || sq.state === "bleeding") sq.state = "standby";
    }
    dirtySquads = true;
  }

  function getCombatTelemetry() {
    let curHp = 0, maxHp = 0;
    for (const sq of squads) { curHp += sq.hp; maxHp += sq.hpMax; }
    return {
      tracersFired,
      shellsFired,
      totalHpPct: maxHp > 0 ? Math.round((curHp / maxHp) * 100) : 0,
    };
  }

  function dispose() {
    unitMat.dispose();
    alphaGeo.dispose(); bravoGeo.dispose(); charlieGeo.dispose(); nypdGeo.dispose(); infGeo.dispose();
    mineGeo.dispose(); mineMat.dispose();
    aidBeaconGeo.dispose(); aidBeaconMat.dispose();
    evacBeaconGeo.dispose(); evacBeaconMat.dispose();
    baseRingGeo.dispose();
    barrierGeo.dispose();
    tracerGeo.dispose(); tracerMat.dispose();
    muzzleGeo.dispose(); muzzleMat.dispose(); muzzleTex.dispose();
    m1CoaxRing.geometry.dispose(); m1CoaxRing.material.dispose();
    m1MainRing.geometry.dispose(); m1MainRing.material.dispose();
    emsHealRing.geometry.dispose(); emsHealRing.material.dispose();
  }

  return {
    group,
    deployToSector,
    selectSquad,
    getSelectedSquads,
    getSquadStates,
    holdSelectedSquads,
    issueMoveOrder,
    issueFocusFire,
    pickSquadAtScreen,
    selectSquadsInScreenRect,
    fireTankArtillery,
    deployBarricade,
    plantMine,
    clearMines,
    clearBarricades,
    getMines: () => mines,
    assignEscortTarget,
    setPossessedSquad,
    getPossessedSquadIdx: () => possessedSquadIdx,
    dispatchMobileBuild,
    interactObjective,
    getObjectives,
    setObjectivesState,
    setOnObjectiveEvent: (cb) => { onObjectiveEventCb = typeof cb === "function" ? cb : null; },
    exportSectorConstructs,
    importSectorConstructs,
    clearObstacleAt,
    summonChopperSupport,
    getRevealPoints,
    getBarricades: () => barricades,
    getVisualDiagnostics,
    damageSquad: (idx, dmg) => { const sq = squads[idx]; if (!sq) return false; sq.onHit(dmg); return true; },
    resetSquadHealth,
    getCombatTelemetry,
    setZombieHorde: (h) => { zombieHorde = h || null; },
    getTacticalBlockers: () => tacticalBlockers,
    update,
    dispose,
  };
}

export default createTacticalUnitsSystem;
