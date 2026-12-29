import * as THREE from "three";

/**
 * GPT-Inspired Cohesive Hard-Surface Tactical Forces (`models.gd` Port)
 * ----------------------------------------------------------------------------
 * - `[1] 巡警队 (NYPD)`: 6 armed tactical officers + 1 NYPD patrol cruiser (flashing strobes)
 * - `[2] 医疗组 (EMS)`: 4 trauma medics (red-cross backpacks) + 1 FDNY/EMS ambulance
 * - `[3] 步兵班 (Infantry)`: 8 US Army olive BDU riflemen (helmets, vests, M4s)
 * - `[4] M1 主战坦克 (M1 Abrams)`: sloped desert-tan armor, 8 road wheels/side, 11 ERA skirts,
 *   rotating bustle turret, 120mm cannon w/ recoil kick, twin antennas, .50 cal MG & headlights
 * - `[5] M2 步战车 (M2 Bradley)`: olive-drab IFV, dual TOW launcher pod, rotating turret & 25mm gun
 * - `救援直升机 (Chopper)`: olive fuselage, stub wings, spinning 16m rotor orbiting overhead
 * - Deployable Jersey hazard barricades (`[B]`) + Engineer rubble/crater clear (`[C]`)
 * - Total active draw calls: strictly <= 16 DCs (flat-faceted vertex-colored PBR, roughness 0.78)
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
    this.quad(p011, p111, p110, p010, hex, 1.07);
    this.quad(p000, p100, p101, p001, hex, 0.58);
    this.quad(p001, p101, p111, p011, hex, 0.90);
    this.quad(p100, p000, p010, p110, hex, 0.72);
    this.quad(p101, p100, p110, p111, hex, 0.80);
    this.quad(p000, p001, p011, p010, hex, 0.76);
  }
  drum(cx, cy, cz, radius, height, hex, segs = 12, topScale = 1.0, rx = 0, ry = 0, rz = 0) {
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

// Exact palette from models.gd
const C_BLACK = 0x191f23;
const C_CHARCOAL = 0x31363b;
const C_STEEL = 0x495054;
const C_GREEN = 0x646444;
const C_TAN = 0x938055;
const C_TAN_DARK = 0x7a6945;
const C_DRAB = 0x68714f;
const C_PALE = 0xdbded5;
const C_BLUE = 0x216aac;
const C_RED = 0xc43220;
const C_YELLOW = 0xecb63e;
const C_CONCRETE = 0xa59e8e;

// ---- Build GPT M1 Abrams Tank (hull + independent rotating turret) ----
function buildM1Abrams(mat, unitScale = 1.12) {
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
    for (let j = 0; j < 11; j++) {
      g.box(1.75 * s, 1.13, -3.05 + j * 0.616, 0.32, 0.70, 0.58, C_TAN_DARK);
    }
    g.box(1.55 * s, 1.46, 0, 0.90, 0.14, 7.14, C_TAN);
    g.box(1.47 * s, 1.40, 3.50, 0.42, 0.29, 0.16, 0xfff3d0);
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
  for (const s of [-1, 1]) {
    tg.box(s * 0.99, 2.06, 1.29, 1.28, 0.78, 1.10, C_TAN, 0.21, s * 0.32);
    tg.drum(s * 0.826, 2.71, 0.069, 0.46, 0.25, C_GREEN, 10);
    tg.box(s * 1.35, 2.60, -1.0, 0.54, 0.50, 1.74, C_GREEN);
    tg.box(s * 1.42, 3.48, -1.55, 0.048, 2.0, 0.048, C_BLACK);
    tg.box(s * 1.65, 2.17, 0.23, 0.05, 0.349, 0.64, C_PALE);
  }
  tg.box(0.82, 3.0, 0.09, 0.21, 0.48, 0.38, C_CHARCOAL);
  tg.box(0.82, 3.22, 0.70, 0.142, 0.15, 1.68, C_BLACK);
  const turretBase = new THREE.Mesh(tg.toGeometry(unitScale), mat);
  turretBase.castShadow = true;
  turretBase.receiveShadow = true;
  turret.add(turretBase);

  // Separate cannon barrel group for crisp 120mm recoil kick!
  const barrel = new THREE.Group();
  const bg = new ModelGeo();
  bg.drum(0, 2.10, 3.40, 0.18, 5.09, C_TAN, 10, 0.76, Math.PI * 0.5);
  bg.drum(0, 2.10, 2.0, 0.245, 1.65, C_GREEN, 10, 1.0, Math.PI * 0.5);
  bg.drum(0, 2.10, 5.88, 0.18, 0.32, C_CHARCOAL, 10, 1.0, Math.PI * 0.5);
  const barrelMesh = new THREE.Mesh(bg.toGeometry(unitScale), mat);
  barrelMesh.castShadow = true;
  barrel.add(barrelMesh);
  turret.add(barrel);

  // Muzzle flash additive halo (hidden when idle)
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

// ---- Build GPT M2 Bradley IFV ----
function buildM2Bradley(mat, unitScale = 1.12) {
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
  }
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
  tg.drum(0.48, 2.97, -0.37, 0.42, 0.36, C_GREEN, 8);
  tg.box(0, 2.54, 1.36, 0.32, 0.33, 1.94, C_CHARCOAL);
  tg.box(0, 2.54, 2.82, 0.14, 0.14, 1.27, C_BLACK);
  tg.box(0.88, 3.55, -1.05, 0.042, 2.64, 0.042, C_STEEL);
  const tMesh = new THREE.Mesh(tg.toGeometry(unitScale), mat);
  tMesh.castShadow = true;
  turret.add(tMesh);
  root.add(turret);
  return { root, turret };
}

// ---- Build Tactical NYPD Cruiser & FDNY/EMS Ambulance ----
function buildPatrolVehicle(mat, kind, unitScale = 1.08) {
  const g = new ModelGeo();
  const isAmb = kind === "ems";
  if (isAmb) {
    g.box(0, 1.35, -0.65, 2.38, 1.95, 3.95, 0xf2f4f7);
    g.box(0, 0.96, 2.02, 2.14, 1.25, 1.68, 0xf2f4f7);
    g.box(0, 1.44, 2.32, 1.92, 0.62, 0.85, 0x263847);
    g.box(0, 0.85, -0.65, 2.42, 0.24, 3.98, C_RED);
    // Bold red crosses on both sides & roof
    for (const s of [-1, 1]) {
      g.box(s * 1.22, 1.62, -0.65, 0.06, 0.85, 0.26, C_RED);
      g.box(s * 1.22, 1.62, -0.65, 0.06, 0.26, 0.85, C_RED);
    }
    g.box(0, 2.36, -0.65, 1.15, 0.06, 0.30, C_RED);
    g.box(0, 2.36, -0.65, 0.30, 0.06, 1.15, C_RED);
    g.box(-0.55, 2.42, 1.25, 0.45, 0.16, 0.24, C_RED);
    g.box(0.55, 2.42, 1.25, 0.45, 0.16, 0.24, 0xfefefe);
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-1.65, 1.95]) g.drum(wx, 0.42, wz, 0.42, 0.28, C_BLACK, 8, 1.0, 0, 0, Math.PI * 0.5);
    }
  } else {
    g.box(0, 0.72, 0, 2.04, 0.72, 4.92, 0xf4f7fb);
    g.box(0, 0.82, 0, 2.08, 0.24, 4.65, C_BLUE);
    g.box(0, 1.42, -0.25, 1.82, 0.62, 2.45, 0x203042);
    g.box(0, 1.76, -0.25, 1.84, 0.14, 2.52, 0xf4f7fb);
    g.box(-0.42, 1.92, 0.05, 0.54, 0.16, 0.26, C_RED);
    g.box(0.42, 1.92, 0.05, 0.54, 0.16, 0.26, 0x1674ff);
    g.box(0, 0.72, 2.56, 1.12, 0.50, 0.18, C_BLACK);
    for (const wx of [-0.94, 0.94]) {
      for (const wz of [-1.48, 1.48]) g.drum(wx, 0.37, wz, 0.37, 0.26, C_BLACK, 8, 1.0, 0, 0, Math.PI * 0.5);
    }
  }
  const mesh = new THREE.Mesh(g.toGeometry(unitScale), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---- Build GPT Tactical Soldier (`models.gd` person roles 0=NYPD, 1=EMS, 2=Infantry) ----
function buildSoldierGeometry(role, unitScale = 1.24) {
  const g = new ModelGeo();
  const armed = role === 0 || role === 2;
  const cloth = role === 0 ? 0x224272 : role === 1 ? 0xd9e2ed : 0x767452;
  const gear = role === 0 ? 0x232f40 : role === 1 ? 0x40a090 : 0x4f523b;
  const leg = role === 1 ? 0x384451 : role === 0 ? 0x172b4a : 0x525138;
  const skin = role === 0 ? 0xca936f : role === 1 ? 0xad7551 : 0x87503b;
  const torso = 0.92;

  for (const k of [-1, 1]) {
    const hip = [k * 0.14, torso, 0];
    const knee = [k * 0.16, torso * 0.55, 0.08];
    const foot = [k * 0.20, 0.11, k * 0.08];
    g.rod(hip, knee, 0.21, leg);
    g.rod(knee, foot, 0.17, leg);
    g.box(foot[0], 0.10, foot[2] + 0.05, 0.20, 0.18, 0.34, C_BLACK);
  }
  g.box(0, torso + 0.31, 0, 0.48, 0.67, 0.33, cloth);
  g.box(0, torso + 0.06, 0, 0.51, 0.11, 0.36, C_BLACK);
  g.box(0, torso + 0.79, 0.03, 0.32, 0.38, 0.32, skin);
  g.box(0, torso + 0.34, 0, 0.50, 0.49, 0.38, gear);
  g.box(0, torso + 0.35, -0.23, 0.35, 0.46, 0.22, armed ? C_CHARCOAL : C_PALE);
  g.drum(0, torso + 0.96, 0.02, 0.26, 0.22, cloth, 8, 0.72);
  g.box(0, torso + 0.83, 0.19, 0.34, 0.10, 0.08, C_BLACK);
  if (role === 1) {
    g.box(0, torso + 0.36, -0.35, 0.26, 0.08, 0.05, C_RED);
    g.box(0, torso + 0.36, -0.35, 0.08, 0.27, 0.05, C_RED);
  } else {
    g.box(0, torso + 0.47, -0.34, 0.30, 0.11, 0.05, role === 0 ? C_BLUE : C_YELLOW);
  }
  for (const s of [-1, 1]) {
    const a = [0.28 * s, torso + 0.53, 0];
    const b = [0.36 * s, torso + 0.29, armed ? 0.16 : 0.05];
    const c = [armed ? 0.12 : 0.32 * s, armed ? torso + 0.48 : torso + 0.08, armed ? 0.49 - s * 0.16 : 0.15];
    g.rod(a, b, 0.18, cloth);
    g.rod(b, c, 0.14, cloth);
    g.box(c[0], c[1], c[2], 0.15, 0.14, 0.15, armed ? C_BLACK : skin);
  }
  if (armed) {
    g.box(0.13, torso + 0.55, 0.52, 0.14, 0.15, 0.84, C_BLACK);
    g.box(0.13, torso + 0.56, 1.02, 0.07, 0.07, 0.40, C_CHARCOAL);
    g.box(0.13, torso + 0.65, 0.52, 0.10, 0.11, 0.24, C_STEEL);
  }
  return g.toGeometry(unitScale);
}

// ---- Build GPT Tactical Chopper (`models.gd` chopper) ----
function buildChopper(mat, unitScale = 1.08) {
  const root = new THREE.Group();
  root.name = "Unit_Rescue_Chopper";
  const g = new ModelGeo();
  g.box(0, 0, -0.7, 2.58, 2.20, 6.90, C_GREEN);
  g.box(0, 0, 2.72, 2.46, 1.85, 2.36, C_CHARCOAL, -0.33);
  g.box(0, -0.65, 3.49, 2.15, 0.94, 1.83, C_GREEN);
  g.box(0, 0, -6.7, 0.80, 0.71, 7.50, C_GREEN, 0.13);
  g.box(0, 0.95, -10.0, 0.29, 2.50, 1.13, C_GREEN, -0.50);
  for (const s of [-1, 1]) {
    g.box(s * 2.16, -0.44, 0, 2.10, 0.23, 1.69, C_GREEN);
    g.box(s * 2.53, -0.75, 0, 0.76, 0.67, 2.16, C_CHARCOAL);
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
  return { root, rotor };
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
} = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Tactical_TaskForce";

  const unitMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.16,
    envMapIntensity: 0.88,
  });

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 0) + 0.28;

  // Squad Definitions (matching 01-出勤编制.png & 车队伏击.png)
  const squads = [
    {
      idx: 0, id: "nypd", badge: "1 巡警", nameZh: "巡警队", shortZh: "巡警",
      count: 6, isVehicle: false, color: "#3b82f6", hex: 0x3b82f6,
      x: 0, z: 0, y: 0, yaw: -0.504, targetX: 0, targetZ: 0, speed: 6.4,
      state: "standby", selected: true,
    },
    {
      idx: 1, id: "ems", badge: "2 医护", nameZh: "医疗组", shortZh: "医护",
      count: 4, isVehicle: false, color: "#14b8a6", hex: 0x14b8a6,
      x: 0, z: 0, y: 0, yaw: -0.504, targetX: 0, targetZ: 0, speed: 6.8,
      state: "standby", selected: false,
    },
    {
      idx: 2, id: "infantry", badge: "3 步兵", nameZh: "步兵班", shortZh: "步兵",
      count: 8, isVehicle: false, color: "#ecb63e", hex: 0xecb63e,
      x: 0, z: 0, y: 0, yaw: -0.504, targetX: 0, targetZ: 0, speed: 6.0,
      state: "standby", selected: false,
    },
    {
      idx: 3, id: "m1_tank", badge: "4 M1", nameZh: "M1 主战坦克", shortZh: "M1",
      count: 1, isVehicle: true, color: "#f59e0b", hex: 0xf59e0b,
      x: 0, z: 0, y: 0, yaw: -0.504, targetX: 0, targetZ: 0, speed: 9.2,
      turretYaw: -0.504, turretGoalYaw: -0.504, recoil: 0, flashTimer: 0,
      state: "standby", selected: false,
    },
    {
      idx: 4, id: "m2_bradley", badge: "5 M2", nameZh: "M2 步战车", shortZh: "M2",
      count: 1, isVehicle: true, color: "#84cc16", hex: 0x84cc16,
      x: 0, z: 0, y: 0, yaw: -0.504, targetX: 0, targetZ: 0, speed: 10.6,
      turretYaw: -0.504, turretGoalYaw: -0.504,
      state: "standby", selected: false,
    },
  ];

  // Build 3D models
  const m1 = buildM1Abrams(unitMat, 1.12);
  const m2 = buildM2Bradley(unitMat, 1.12);
  const nypdCruiser = buildPatrolVehicle(unitMat, "nypd", 1.08);
  const emsAmbulance = buildPatrolVehicle(unitMat, "ems", 1.08);
  const chopper = buildChopper(unitMat, 1.08);
  group.add(m1.root, m2.root, nypdCruiser, emsAmbulance, chopper.root);

  // 3 Instanced Soldier Meshes (1 DC each for NYPD, EMS, Infantry!)
  const nypdGeo = buildSoldierGeometry(0);
  const emsGeo = buildSoldierGeometry(1);
  const infGeo = buildSoldierGeometry(2);
  const nypdInst = new THREE.InstancedMesh(nypdGeo, unitMat, 6);
  const emsInst = new THREE.InstancedMesh(emsGeo, unitMat, 4);
  const infInst = new THREE.InstancedMesh(infGeo, unitMat, 8);
  nypdInst.name = "Squad_NYPD_6"; nypdInst.castShadow = true; nypdInst.frustumCulled = false;
  emsInst.name = "Squad_EMS_4"; emsInst.castShadow = true; emsInst.frustumCulled = false;
  infInst.name = "Squad_Infantry_8"; infInst.castShadow = true; infInst.frustumCulled = false;
  group.add(nypdInst, emsInst, infInst);

  // Selection Rings + Move Order Waypoint Marker (0 shadow cost)
  const ringGeo = new THREE.RingGeometry(2.6, 3.15, 28);
  ringGeo.rotateX(-Math.PI * 0.5);
  const selRings = squads.map((sq) => {
    const r = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: sq.hex, transparent: true, opacity: 0.9, depthWrite: false })
    );
    r.scale.setScalar(sq.isVehicle ? 1.55 : 1.15);
    r.renderOrder = 10;
    group.add(r);
    return r;
  });

  const wpRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, depthWrite: false })
  );
  wpRing.visible = false;
  wpRing.renderOrder = 11;
  group.add(wpRing);
  let wpTimer = 0;

  // Artillery shell tracer projectile
  const shellMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd27a })
  );
  shellMesh.visible = false;
  group.add(shellMesh);
  const activeShells = [];

  // Deployable Jersey Barricades
  const barrierGeo = buildBarrierGeometry();
  const barricades = [];
  const tacticalBlockers = [];

  // Chopper patrol state
  let chopperCenter = { x: 0, z: -400 };
  let chopperTarget = null;
  let chopperTimer = 0;
  let hostileTargetHook = null;

  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _scl = new THREE.Vector3(1, 1, 1);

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
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);

    // Tight in-lane avenue column formation (ZERO units clipping sidewalk buildings!)
    const layouts = [
      { f: 2, r: -2.6 },   // 0 NYPD
      { f: -8, r: -2.4 },  // 1 EMS
      { f: -2, r: 2.6 },   // 2 Infantry
      { f: 11, r: 1.4 },   // 3 M1 Abrams Tank (front-and-center hero position!)
      { f: -14, r: 1.6 },  // 4 M2 Bradley IFV
    ];
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const l = layouts[i];
      const rawX = sx + fwdX * l.f + rightX * l.r;
      const rawZ = sz + fwdZ * l.f + rightZ * l.r;
      const safe = nudgeOutOfBuilding(rawX, rawZ, sq.isVehicle ? 3.2 : 1.6);
      sq.x = safe.x;
      sq.z = safe.z;
      sq.y = groundY(sq.x, sq.z);
      sq.targetX = sq.x;
      sq.targetZ = sq.z;
      sq.yaw = yaw + Math.PI; // face downrange along avenue
      if (sq.isVehicle) {
        sq.turretYaw = sq.yaw;
        sq.turretGoalYaw = sq.yaw;
      }
      sq.state = "standby";
    }
    chopperCenter = { x: sx, z: sz };
    chopperTarget = null;
    wpRing.visible = false;
    dirtySquads = true;
    syncVisuals(0, 0);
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

  function issueMoveOrder(wx, wz) {
    const sel = getSelectedSquads();
    if (!sel.length) return false;
    let slot = 0;
    for (const sq of sel) {
      const ox = (slot % 2 === 0 ? -1 : 1) * Math.floor((slot + 1) / 2) * 5.2;
      const oz = -Math.floor(slot / 2) * 5.5;
      const safe = nudgeOutOfBuilding(wx + ox, wz + oz, sq.isVehicle ? 3.0 : 1.6);
      sq.targetX = safe.x;
      sq.targetZ = safe.z;
      sq.state = "moving";
      slot++;
    }
    wpRing.position.set(wx, groundY(wx, wz) + 0.18, wz);
    wpRing.visible = true;
    wpTimer = 1.6;
    return true;
  }

  function executeShellImpact(sh) {
    const hitPos = new THREE.Vector3(sh.tx, sh.ty, sh.tz);
    if (typeof triggerBlastAudio === "function") triggerBlastAudio(hitPos);

    if (sh.hitBuilding && buildingDestruction && typeof buildingDestruction.damageAtPoint === "function") {
      buildingDestruction.damageAtPoint(hitPos, {
        power: 96,
        radius: 5.5,
        weapon: "tank_120mm",
      });
    } else {
      if (roadCraters && typeof roadCraters.addCrater === "function") {
        roadCraters.addCrater(sh.tx, sh.tz, 3.8);
      }
      if (buildingDestruction && typeof buildingDestruction.triggerBlastFlash === "function") {
        buildingDestruction.triggerBlastFlash(sh.tx, sh.ty + 1.0, sh.tz, 64.0, 68.0, 0.34);
      }
    }
    squads[3].state = "standby";
  }

  function fireTankArtillery(wx, wy, wz, hitBuilding = false) {
    const tank = squads[3];
    const targetY = Number.isFinite(wy) ? wy : groundY(wx, wz);
    const dx = wx - tank.x, dz = wz - tank.z;
    const goalYaw = Math.atan2(dx, dz);
    tank.turretGoalYaw = goalYaw;
    tank.turretYaw = goalYaw;
    tank.recoil = 0.72;
    tank.flashTimer = 0.18;
    tank.state = "firing";

    const sx = tank.x + Math.sin(goalYaw) * 6.4;
    const sz = tank.z + Math.cos(goalYaw) * 6.4;
    const sy = tank.y + 2.35;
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
    const rec = { x: wx, y: by, z: wz, radius: 5.8, rotY: headingRad, mesh };
    barricades.push(rec);
    tacticalBlockers.push(rec);
    return rec;
  }

  function clearObstacleAt(wx, wz) {
    let clearedRubble = 0;
    let clearedCraters = 0;
    let clearedBarricades = 0;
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

  function syncSquadInst(inst, sq, elapsed, offsets) {
    const moving = sq.state === "moving";
    for (let i = 0; i < sq.count; i++) {
      const o = offsets[i];
      const cy = Math.cos(sq.yaw), sy = Math.sin(sq.yaw);
      const px = sq.x + o[0] * cy + o[1] * sy;
      const pz = sq.z - o[0] * sy + o[1] * cy;
      const bob = moving ? Math.abs(Math.sin(elapsed * 9.5 + i * 1.4)) * 0.16 : 0;
      _pos.set(px, groundY(px, pz) + bob, pz);
      _euler.set(moving ? 0.08 : 0, sq.yaw, 0);
      _quat.setFromEuler(_euler);
      inst.setMatrixAt(i, _mat.compose(_pos, _quat, _scl));
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  const OFF_NYPD = [[-1.6, -1.2], [0, -1.2], [1.6, -1.2], [-1.6, 1.0], [0, 1.0], [1.6, 1.0]];
  const OFF_EMS = [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.2], [1.2, 1.2]];
  const OFF_INF = [[-2.4, -1.4], [-0.8, -1.4], [0.8, -1.4], [2.4, -1.4], [-2.4, 1.0], [-0.8, 1.0], [0.8, 1.0], [2.4, 1.0]];
  let dirtySquads = true;

  function syncVisuals(dt, elapsed) {
    // Only rebuild & upload soldier InstancedMesh matrices on deploy or while moving
    if (dirtySquads || squads[0].state === "moving") syncSquadInst(nypdInst, squads[0], elapsed, OFF_NYPD);
    if (dirtySquads || squads[1].state === "moving") syncSquadInst(emsInst, squads[1], elapsed, OFF_EMS);
    if (dirtySquads || squads[2].state === "moving") syncSquadInst(infInst, squads[2], elapsed, OFF_INF);
    dirtySquads = false;

    // Park NYPD cruiser & EMS ambulance inline behind their squads along open avenue
    nypdCruiser.position.set(
      squads[0].x - Math.sin(squads[0].yaw) * 6.5,
      groundY(squads[0].x - Math.sin(squads[0].yaw) * 6.5, squads[0].z - Math.cos(squads[0].yaw) * 6.5),
      squads[0].z - Math.cos(squads[0].yaw) * 6.5
    );
    nypdCruiser.rotation.y = squads[0].yaw;
    emsAmbulance.position.set(
      squads[1].x - Math.sin(squads[1].yaw) * 6.8,
      groundY(squads[1].x - Math.sin(squads[1].yaw) * 6.8, squads[1].z - Math.cos(squads[1].yaw) * 6.8),
      squads[1].z - Math.cos(squads[1].yaw) * 6.8
    );
    emsAmbulance.rotation.y = squads[1].yaw;

    // M1 Abrams
    const tk = squads[3];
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

    // M2 Bradley
    const br = squads[4];
    m2.root.position.set(br.x, br.y, br.z);
    m2.root.rotation.y = br.yaw;
    m2.turret.rotation.y = br.turretYaw - br.yaw;

    // Selection rings
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const ring = selRings[i];
      ring.visible = sq.selected;
      if (sq.selected) {
        ring.position.set(sq.x, sq.y + 0.16, sq.z);
        const pulse = 1.0 + 0.05 * Math.sin(elapsed * 5.0 + i);
        ring.scale.setScalar((sq.isVehicle ? 1.55 : 1.15) * pulse);
      }
    }

    // Chopper gentle tactical orbit
    if (chopperTimer > 0) {
      chopperTimer = Math.max(0, chopperTimer - dt);
      if (chopperTimer === 0) chopperTarget = null;
    }
    const hc = chopperTarget || chopperCenter;
    const hRad = chopperTarget ? 32 : 76;
    const hAng = elapsed * (chopperTarget ? 0.65 : 0.28);
    const hx = hc.x + Math.cos(hAng) * hRad;
    const hz = hc.z + Math.sin(hAng) * hRad;
    chopper.root.position.set(hx, groundY(hc.x, hc.z) + (chopperTarget ? 36 : 54) + Math.sin(elapsed * 1.4) * 1.6, hz);
    chopper.root.rotation.y = -hAng;
    chopper.rotor.rotation.y = elapsed * 24.0;
  }

  function update(dt, elapsed) {
    const safeDt = Math.min(dt || 0, 0.05);

    // Move units smoothly along avenues with building/rubble collision avoidance
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const dx = sq.targetX - sq.x;
      const dz = sq.targetZ - sq.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.6) {
        sq.state = "moving";
        const spd = roadCraters?.sampleCraterAt?.(sq.x, sq.z)?.slowdown
          ? sq.speed * roadCraters.sampleCraterAt(sq.x, sq.z).slowdown
          : sq.speed;
        const step = Math.min(dist, spd * safeDt);
        const nx = sq.x + (dx / dist) * step;
        const nz = sq.z + (dz / dist) * step;
        const blocked = buildingDestruction?.isRoadBlocked?.(nx, nz, 1.2);
        if (!blocked) {
          const safe = nudgeOutOfBuilding(nx, nz, sq.isVehicle ? 2.6 : 1.4);
          sq.x = safe.x;
          sq.z = safe.z;
        } else {
          sq.targetX = sq.x;
          sq.targetZ = sq.z;
          sq.state = "blocked";
        }
        const wantYaw = Math.atan2(dx, dz);
        let diff = wantYaw - sq.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sq.yaw += diff * Math.min(1, safeDt * 6.5);
        sq.y = groundY(sq.x, sq.z);
        if (sq.isVehicle && sq.flashTimer <= 0) sq.turretGoalYaw = sq.yaw;
      } else if (sq.state === "moving") {
        sq.state = "standby";
      }

      if (sq.isVehicle) {
        let tDiff = sq.turretGoalYaw - sq.turretYaw;
        while (tDiff > Math.PI) tDiff -= Math.PI * 2;
        while (tDiff < -Math.PI) tDiff += Math.PI * 2;
        sq.turretYaw += tDiff * Math.min(1, safeDt * 7.5);
      }
    }

    // Active 120mm artillery shells
    if (activeShells.length > 0) {
      for (let i = activeShells.length - 1; i >= 0; i--) {
        const sh = activeShells[i];
        sh.t += safeDt;
        const u = Math.min(1, sh.t / sh.dur);
        const arc = Math.sin(u * Math.PI) * 5.2;
        shellMesh.position.set(
          sh.sx + (sh.tx - sh.sx) * u,
          sh.sy + (sh.ty - sh.sy) * u + arc,
          sh.sz + (sh.tz - sh.sz) * u
        );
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

    syncVisuals(safeDt, elapsed || 0);
  }

  function getRevealPoints(outArr, focusPos) {
    let n = 0;
    if (focusPos && n < outArr.length) {
      outArr[n++].set(focusPos.x, focusPos.y + 0.5, focusPos.z, 26.0);
    }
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
      color: sq.color,
      x: sq.x,
      y: sq.y + (sq.isVehicle ? 4.4 : 3.2),
      z: sq.z,
      state: sq.state,
      selected: sq.selected,
    }));
  }

  function dispose() {
    unitMat.dispose();
    nypdGeo.dispose();
    emsGeo.dispose();
    infGeo.dispose();
    ringGeo.dispose();
    barrierGeo.dispose();
  }

  return {
    group,
    deployToSector,
    selectSquad,
    getSelectedSquads,
    getSquadStates,
    issueMoveOrder,
    fireTankArtillery,
    deployBarricade,
    clearObstacleAt,
    summonChopperSupport,
    getRevealPoints,
    getTacticalBlockers: () => tacticalBlockers,
    setHostileTargetHook: (fn) => { hostileTargetHook = typeof fn === "function" ? fn : null; },
    getHostileTargetHook: () => hostileTargetHook,
    update,
    dispose,
  };
}

export default createTacticalUnitsSystem;
