import * as THREE from "three";

/**
 * Real-Time Zombie Horde & Sector Wave Combat Engine (`models.gd` + `battle.gd` Port)
 * ----------------------------------------------------------------------------
 * - 4 Cohesive Hard-Surface Archetypes sharing 1 flat-faceted PBR material (4 DCs total):
 *     0 Walker  (max 112): hunched dark street clothes, gray-ochre skin, crimson stain
 *     1 Runner  (max  32): dash-orange torn safety vest, reflective stripes, sprint lean
 *     2 Breaker (max  18): hulking riot brute, yellow helmet, broken visor + red slit
 *     3 Bomber  (max  18): toxic-lime hazmat suit, respirator, twin red pressure tanks
 * - 1-DC Pooled Impact / Toxic-Lime / Amber Burst VFX (`0` idle DCs, ZERO PointLight toggles!)
 * - Street approach spawning (nudged out of buildings via `resolveBuildingCollision`),
 *   road crater drag, rubble detour/block check, Jersey barricade blocking/chip damage,
 *   3-wave + evac progress loop (`active -> cleared / overrun`), and zero-GC update.
 */

const KIND_WALKER = 0;
const KIND_RUNNER = 1;
const KIND_BREAKER = 2;
const KIND_BOMBER = 3;

const MAX_BY_KIND = Object.freeze([112, 32, 18, 18]);
const TOTAL_CAP = 180;
const KIND_NAMES = ["walker", "runner", "breaker", "bomber"];

const KIND_CFG = Object.freeze([
  { hp: 70, speed: 2.9, dps: 8, radius: 0.62, barrierMult: 1.0, scale: 1.56 },
  { hp: 55, speed: 4.7, dps: 11, radius: 0.56, barrierMult: 0.9, scale: 1.54 },
  { hp: 190, speed: 2.05, dps: 22, radius: 0.88, barrierMult: 3.0, scale: 1.60 },
  { hp: 85, speed: 2.95, dps: 12, radius: 0.66, barrierMult: 1.5, scale: 1.58 },
]);

// Palette matching models.gd
const C_BLACK = 0x191f23;
const C_CHARCOAL = 0x31363b;
const C_STEEL = 0x495054;
const C_PALE = 0xdbded5;
const C_RED = 0xc43220;
const C_YELLOW = 0xecb63e;
const C_SKIN_INF = 0xb2a08a;
const C_BLOOD = 0x82251f;
const C_DASH_ORANGE = 0xeb551b;
const C_BRUTE_ARMOR = 0x3a4547;
const C_TOXIC_LIME = 0xb5d336;
const C_WALKER_CLOTH = 0x602524;

class ZombieGeo {
  constructor() {
    this.pos = [];
    this.col = [];
    this._c = new THREE.Color();
    this.sx = 1;
    this.sy = 1;
    this.sz = 1;
  }
  scaleAll(sx, sy, sz) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
  }
  _xf(lx, ly, lz, cx, cy, cz, rx = 0, ry = 0, rz = 0) {
    let x = lx, y = ly, z = lz;
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y * c - z * s, nz = y * s + z * c; y = ny; z = nz; }
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x * c - y * s, ny = x * s + y * c; x = nx; y = ny; }
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x * c + z * s, nz = -x * s + z * c; x = nx; z = nz; }
    return [(x + cx) * this.sx, (y + cy) * this.sy, (z + cz) * this.sz];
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
    const xf = (x, y, z) => this._xf(x, y, z, cx, cy, cz, rx, ry, rz);
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz), p101 = xf(hx, -hy, hz), p111 = xf(hx, hy, hz), p011 = xf(-hx, hy, hz);
    this.quad(p011, p111, p110, p010, hex, 1.06);
    this.quad(p000, p100, p101, p001, hex, 0.58);
    this.quad(p001, p101, p111, p011, hex, 0.90);
    this.quad(p100, p000, p010, p110, hex, 0.72);
    this.quad(p101, p100, p110, p111, hex, 0.80);
    this.quad(p000, p001, p011, p010, hex, 0.76);
  }
  drum(cx, cy, cz, radius, height, hex, segs = 8, topScale = 1.0) {
    const hy = height * 0.5;
    const rt = radius * topScale;
    const tc = this._xf(0, hy, 0, cx, cy, cz);
    const bc = this._xf(0, -hy, 0, cx, cy, cz);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = this._xf(Math.cos(a0) * radius, -hy, Math.sin(a0) * radius, cx, cy, cz);
      const b1 = this._xf(Math.cos(a1) * radius, -hy, Math.sin(a1) * radius, cx, cy, cz);
      const t1 = this._xf(Math.cos(a1) * rt, hy, Math.sin(a1) * rt, cx, cy, cz);
      const t0 = this._xf(Math.cos(a0) * rt, hy, Math.sin(a0) * rt, cx, cy, cz);
      const sh = 0.74 + 0.24 * Math.max(0, Math.cos(a0 - 0.8));
      this.quad(b0, b1, t1, t0, hex, sh);
      this.tri(t0, t1, tc, hex, 1.08);
      this.tri(b1, b0, bc, hex, 0.62);
    }
  }
  rod(a, b, w, hex) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
    this.box((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5, w, w, len, hex, pitch, yaw, 0);
  }
  toGeometry(unitScale = 1.24) {
    const geo = new THREE.BufferGeometry();
    const out = new Float32Array(this.pos.length);
    for (let i = 0; i < this.pos.length; i++) out[i] = this.pos[i] * unitScale;
    geo.setAttribute("position", new THREE.BufferAttribute(out, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

function buildZombieGeo(kind) {
  const g = new ZombieGeo();
  const isRunner = kind === KIND_RUNNER;
  const isBreaker = kind === KIND_BREAKER;
  const isBomber = kind === KIND_BOMBER;

  let cloth = C_WALKER_CLOTH;
  let leg = 0x384451;
  let lean = 0.26;
  if (isRunner) {
    g.scaleAll(0.92, 0.99, 1.0);
    cloth = C_DASH_ORANGE;
    leg = C_BLACK;
    lean = 0.47;
  } else if (isBreaker) {
    g.scaleAll(1.45, 1.22, 1.32);
    cloth = C_BRUTE_ARMOR;
    leg = C_CHARCOAL;
    lean = 0.22;
  } else if (isBomber) {
    g.scaleAll(1.18, 1.06, 1.1);
    cloth = C_TOXIC_LIME;
    leg = 0x6f8420;
    lean = 0.26;
  }

  const torso = 0.90;
  for (const k of [-1, 1]) {
    const hip = [k * 0.14, torso, 0];
    const knee = [k * 0.16, torso * 0.56, 0.10 + k * 0.12];
    const foot = [k * 0.20, 0.11, k * 0.16];
    g.rod(hip, knee, 0.21, leg);
    g.rod(knee, foot, 0.17, leg);
    g.box(foot[0], 0.10, foot[2] + 0.05, 0.20, 0.18, 0.34, isRunner ? C_DASH_ORANGE : C_BLACK);
  }
  g.box(0, torso + 0.31, lean * 0.47, 0.48, 0.67, 0.33, cloth, lean, 0, 0);
  g.box(0, torso + 0.06, 0, 0.51, 0.11, 0.36, C_BLACK);
  g.box(0, torso + 0.79, lean + 0.03, 0.32, 0.38, 0.32, C_SKIN_INF);

  // Bloodied clothes / jaw detail
  if (kind === KIND_WALKER) {
    g.box(0, torso + 0.93, lean, 0.34, 0.13, 0.34, 0x322824);
    g.box(0.12, torso + 0.49, lean * 0.62 + 0.17, 0.20, 0.24, 0.05, C_BLOOD);
    g.box(0, torso + 0.66, lean + 0.20, 0.16, 0.08, 0.03, 0x752420);
  }

  for (const s of [-1, 1]) {
    const a = [0.28 * s, torso + 0.53, lean * 0.76];
    const b = isRunner
      ? [s * 0.35, torso + 0.27, lean * 0.56 - s * 0.22]
      : isBreaker
        ? [s * 0.43, torso + 0.19, lean * 0.86 - s * 0.12]
        : [s * 0.36, torso + 0.40, lean + 0.31];
    const c = isRunner
      ? [s * 0.26, torso + 0.42, lean * 0.56 + 0.25]
      : isBreaker
        ? [s * 0.37, torso + 0.24, lean * 0.86 + 0.32]
        : [s * 0.24, torso + 0.55, lean + 0.59];
    g.rod(a, b, 0.185, cloth);
    g.rod(b, c, 0.145, C_SKIN_INF);
    g.box(c[0], c[1], c[2], isBreaker ? 0.27 : 0.16, isBreaker ? 0.28 : 0.15, isBreaker ? 0.25 : 0.16, isBreaker ? C_CHARCOAL : C_SKIN_INF);
    if (isBreaker) g.box(a[0], a[1], a[2], 0.26, 0.22, 0.37, C_YELLOW);
  }

  if (isRunner) {
    // Torn safety vest + reflective white shoulder stripes + hood
    g.box(0, torso + 0.88, lean - 0.04, 0.38, 0.31, 0.34, C_DASH_ORANGE);
    g.box(0, torso + 0.84, lean + 0.16, 0.34, 0.11, 0.10, C_BLACK);
    for (const s of [-1, 1]) g.box(0.15 * s, torso + 0.39, lean * 0.55, 0.075, 0.50, 0.36, C_PALE, lean, 0, 0);
  } else if (isBreaker) {
    // Riot plate carrier, yellow belt, yellow helmet & cracked visor with glowing red slit
    g.box(0, torso + 0.33, lean * 0.48, 0.58, 0.53, 0.54, C_BRUTE_ARMOR, lean, 0, 0);
    g.box(0, torso + 0.40, lean * 0.55, 0.60, 0.095, 0.55, C_YELLOW, lean, 0, 0);
    g.drum(0, torso + 0.96, lean + 0.01, 0.30, 0.22, C_YELLOW, 8, 0.68);
    g.box(0, torso + 0.81, lean + 0.19, 0.41, 0.21, 0.11, C_BLACK);
    g.box(0, torso + 0.79, lean + 0.25, 0.29, 0.065, 0.02, C_RED);
  } else if (isBomber) {
    // Hazmat hood, respirator & twin red pressure tanks w/ yellow valves
    g.drum(0, torso + 0.89, lean, 0.29, 0.35, C_TOXIC_LIME, 8, 0.75);
    g.box(0, torso + 0.86, lean + 0.23, 0.40, 0.19, 0.14, C_BLACK);
    g.box(0, torso + 0.71, lean + 0.31, 0.18, 0.16, 0.19, C_STEEL);
    g.box(0, torso + 0.48, -0.17, 0.61, 0.79, 0.21, C_BLACK);
    for (const s of [-1, 1]) {
      g.drum(s * 0.185, torso + 0.52, -0.31, 0.17, 0.82, C_RED, 8);
      g.drum(s * 0.185, torso + 0.72, -0.31, 0.18, 0.12, C_BLACK, 8);
      g.drum(s * 0.185, torso + 0.99, -0.31, 0.11, 0.15, C_YELLOW, 8);
    }
  }

  return g.toGeometry(KIND_CFG[kind].scale);
}

export function createZombieHordeSystem({
  sampleTerrain,
  resolveBuildingCollision,
  roadCraters,
  buildingDestruction,
  triggerBlastAudio,
} = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Zombie_Horde";

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.08,
    envMapIntensity: 0.78,
  });

  const meshes = [0, 1, 2, 3].map((k) => {
    const m = new THREE.InstancedMesh(buildZombieGeo(k), mat, MAX_BY_KIND[k]);
    m.name = `ZombieHorde_${KIND_NAMES[k]}`;
    m.count = 0;
    m.castShadow = false;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return m;
  });

  // 1-DC Soft Billboard Burst / Toxic-Mist / Crimson Droplet FX (0 idle DCs, ZERO dodecahedron polygons!)
  const MAX_FX = 96;
  const fxTex = (() => {
    const S = 64;
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const ny = (y / (S - 1)) * 2 - 1;
      for (let x = 0; x < S; x++) {
        const nx = (x / (S - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const h1 = Math.sin(nx * 5.2 + ny * 3.7) * Math.cos(nx * 3.1 - ny * 4.9);
        const h2 = Math.sin((nx + 0.4) * 11.3 - (ny - 0.3) * 9.7);
        const wisp = 0.80 + 0.14 * h1 + 0.06 * h2;
        const edge = Math.max(0, 1.0 - r / Math.max(0.55, wisp));
        const a = Math.min(1, edge * edge * (1.25 - 0.25 * edge));
        const idx = (y * S + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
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
  const fxGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const fxAlphaArr = new Float32Array(MAX_FX);
  const fxAlphaAttr = new THREE.InstancedBufferAttribute(fxAlphaArr, 1);
  fxAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  fxGeo.setAttribute("aFxAlpha", fxAlphaAttr);
  const fxMat = new THREE.MeshBasicMaterial({
    map: fxTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  fxMat.customProgramCacheKey = () => "nyc-zombie-fx-soft-billboard-v1";
  fxMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aFxAlpha;\nvarying float vFxAlpha;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFxAlpha = aFxAlpha;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFxAlpha;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vFxAlpha;\nif (diffuseColor.a < 0.008) discard;");
  };
  const fxMesh = new THREE.InstancedMesh(fxGeo, fxMat, MAX_FX);
  fxMesh.name = "ZombieHorde_ImpactBurstFX";
  fxMesh.count = 0;
  fxMesh.visible = false;
  fxMesh.frustumCulled = false;
  fxMesh.renderOrder = 9;
  fxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(fxMesh);

  const fxSlots = Array.from({ length: MAX_FX }, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    age: 0, life: 0.5, s0: 0.25, s1: 1.4, r: 1, g: 1, b: 1,
  }));
  let fxCursor = 0;

  function spawnFxBurst(x, y, z, count, hex, s0, s1, speed, life) {
    const col = new THREE.Color(hex);
    for (let i = 0; i < count; i++) {
      const f = fxSlots[fxCursor];
      fxCursor = (fxCursor + 1) % MAX_FX;
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      f.active = true;
      f.x = x; f.y = y; f.z = z;
      f.vx = Math.cos(ang) * sp;
      f.vy = 1.6 + Math.random() * speed * 0.9;
      f.vz = Math.sin(ang) * sp;
      f.age = 0;
      f.life = life * (0.75 + Math.random() * 0.45);
      f.s0 = s0; f.s1 = s1 * (0.75 + Math.random() * 0.5);
      f.r = col.r; f.g = col.g; f.b = col.b;
    }
  }

  // Flat typed zombie state arrays (zero-GC hot loop)
  const zActive = new Uint8Array(TOTAL_CAP);
  const zKind = new Uint8Array(TOTAL_CAP);
  const zX = new Float32Array(TOTAL_CAP);
  const zY = new Float32Array(TOTAL_CAP);
  const zBaseY = new Float32Array(TOTAL_CAP);
  zBaseY.fill(NaN);
  const zZ = new Float32Array(TOTAL_CAP);
  const zYaw = new Float32Array(TOTAL_CAP);
  const zHp = new Float32Array(TOTAL_CAP);
  const zHitFlash = new Float32Array(TOTAL_CAP);
  const zPhase = new Float32Array(TOTAL_CAP);
  const zAtkCd = new Float32Array(TOTAL_CAP);
  let commanderFogFilter = null;
  let isCommanderViewActive = false;
  let riggedHiddenSet = null;

  // 1-DC Real Rescuable Civilians (`16` evacuees waiting inside 2 golden rescue rings A & B!)
  const CIV_COUNT = 16;
  const civGeo = (() => {
    const cg = new ZombieGeo();
    cg.box(0, 0.50, 0, 0.36, 0.80, 0.24, 0x3b4958);
    cg.box(0, 1.15, 0, 0.44, 0.64, 0.30, 0x67b7dc);
    cg.drum(0, 1.66, 0, 0.22, 0.30, 0xe8c4a0, 8);
    return cg.toGeometry(1.52);
  })();
  const civInst = new THREE.InstancedMesh(civGeo, mat, CIV_COUNT);
  civInst.name = "Crisis_Rescuable_Civilians";
  civInst.count = 0;
  civInst.castShadow = false;
  civInst.frustumCulled = false;
  group.add(civInst);
  const rescueRingGeo = new THREE.RingGeometry(4.4, 5.0, 32);
  rescueRingGeo.rotateX(-Math.PI * 0.5);
  const rescueRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, depthWrite: false });
  const rescueRings = [
    new THREE.Mesh(rescueRingGeo, rescueRingMat),
    new THREE.Mesh(rescueRingGeo, rescueRingMat),
  ];
  rescueRings[0].visible = false;
  rescueRings[1].visible = false;
  group.add(rescueRings[0], rescueRings[1]);
  const civState = Array.from({ length: CIV_COUNT }, (_, i) => ({
    x: 0, y: 0, z: 0, state: "waiting", zone: i < 8 ? 0 : 1, phase: i * 1.1,
  }));
  const rescueZones = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  let rescued = 0;

  let wave = 1;
  const maxWaves = 3;
  let kills = 0;
  let spawnedTotal = 0;
  let evacProgress = 0;
  let status = "active"; // "active" | "cleared" | "overrun"
  let activeSector = null;
  let rngState = 1337;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 0) + 0.28;

  function nudgeSafe(x, z, r) {
    if (typeof resolveBuildingCollision !== "function") return { x, z };
    let cx = x, cz = z;
    for (let it = 0; it < 3; it++) {
      const hit = resolveBuildingCollision(cx, cz, r, groundY(cx, cz));
      if (!hit || !hit.collided) break;
      cx = hit.x;
      cz = hit.z;
    }
    return { x: cx, z: cz };
  }

  function countKind(kind) {
    let n = 0;
    for (let i = 0; i < TOTAL_CAP; i++) if (zActive[i] && zKind[i] === kind) n++;
    return n;
  }

  function allocZombie(kind, x, z) {
    if (countKind(kind) >= MAX_BY_KIND[kind]) return -1;
    let slot = -1;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) { slot = i; break; }
    }
    if (slot < 0) return -1;
    const cfg = KIND_CFG[kind];
    const safe = nudgeSafe(x, z, cfg.radius + 0.5);
    zActive[slot] = 1;
    zKind[slot] = kind;
    zX[slot] = safe.x;
    zZ[slot] = safe.z;
    zBaseY[slot] = NaN;
    zY[slot] = groundY(safe.x, safe.z);
    zYaw[slot] = 0;
    zHp[slot] = cfg.hp * (1 + (wave - 1) * 0.12);
    zHitFlash[slot] = 0;
    zPhase[slot] = rand() * Math.PI * 2;
    zAtkCd[slot] = 0.2 + rand() * 0.4;
    spawnedTotal++;
    return slot;
  }

  function spawnWaveCluster(sector, totalCount) {
    if (!sector) return 0;
    const baseYaw = Number.isFinite(sector.yaw) ? sector.yaw : -0.504;
    const fwdX = Math.sin(baseYaw), fwdZ = Math.cos(baseYaw);
    const rightX = Math.cos(baseYaw), rightZ = -Math.sin(baseYaw);

    // 4 Manhattan street-corridor approach vectors (in front, behind, and cross-street flanks)
    const approaches = [
      { dx: -fwdX, dz: -fwdZ, latX: rightX, latZ: rightZ },
      { dx: fwdX, dz: fwdZ, latX: rightX, latZ: rightZ },
      { dx: rightX, dz: rightZ, latX: fwdX, latZ: fwdZ },
      { dx: -rightX, dz: -rightZ, latX: fwdX, latZ: fwdZ },
    ];

    let spawned = 0;
    for (let i = 0; i < totalCount; i++) {
      let kind = KIND_WALKER;
      const roll = rand();
      if (roll > 0.89) kind = KIND_BOMBER;
      else if (roll > 0.78) kind = KIND_BREAKER;
      else if (roll > 0.56) kind = KIND_RUNNER;
      const app = approaches[i % approaches.length];
      const dist = (i < 16 ? 26 : 36) + rand() * 28;
      const spread = (rand() - 0.5) * 14.0;
      const sx = sector.x + app.dx * dist + app.latX * spread;
      const sz = sector.z + app.dz * dist + app.latZ * spread;
      if (allocZombie(kind, sx, sz) >= 0) spawned++;
    }
    return spawned;
  }

  function resetForSector(sector) {
    zActive.fill(0);
    for (const f of fxSlots) f.active = false;
    fxMesh.count = 0;
    fxMesh.visible = false;
    wave = 1;
    kills = 0;
    spawnedTotal = 0;
    rescued = 0;
    evacProgress = 0;
    status = "active";
    activeSector = sector || null;
    if (sector) {
      // Seed guaranteed vanguard showcasing all 4 zombie silhouettes clearly downrange!
      const baseYaw = Number.isFinite(sector.yaw) ? sector.yaw : -0.504;
      const downX = -Math.sin(baseYaw), downZ = -Math.cos(baseYaw);
      const rightX = Math.cos(baseYaw), rightZ = -Math.sin(baseYaw);
      const anchorX = sector.x + downX * 26;
      const anchorZ = sector.z + downZ * 26;
      allocZombie(KIND_BREAKER, anchorX - rightX * 3.0, anchorZ - rightZ * 3.0);
      allocZombie(KIND_BOMBER, anchorX + rightX * 3.2, anchorZ + rightZ * 3.2);
      allocZombie(KIND_RUNNER, anchorX - rightX * 1.2 + downX * 3.5, anchorZ - rightZ * 1.2 + downZ * 3.5);
      allocZombie(KIND_RUNNER, anchorX + rightX * 1.6 + downX * 4.5, anchorZ + rightZ * 1.6 + downZ * 4.5);
      spawnWaveCluster(sector, 32);

      // Seed 2 real civilian rescue zones A (down-left) & B (down-right / cross-street)
      const zA = nudgeSafe(sector.x + downX * 17 - rightX * 11, sector.z + downZ * 17 - rightZ * 11, 1.5);
      const zB = nudgeSafe(sector.x + downX * 14 + rightX * 12, sector.z + downZ * 14 + rightZ * 12, 1.5);
      rescueZones[0].x = zA.x; rescueZones[0].z = zA.z;
      rescueZones[1].x = zB.x; rescueZones[1].z = zB.z;
      rescueRings[0].position.set(zA.x, groundY(zA.x, zA.z) + 0.16, zA.z);
      rescueRings[1].position.set(zB.x, groundY(zB.x, zB.z) + 0.16, zB.z);
      rescueRings[0].visible = true;
      rescueRings[1].visible = true;
      for (let i = 0; i < CIV_COUNT; i++) {
        const zn = rescueZones[i < 8 ? 0 : 1];
        const a = ((i % 8) / 8) * Math.PI * 2;
        const p = nudgeSafe(zn.x + Math.cos(a) * 2.2, zn.z + Math.sin(a) * 2.2, 0.6);
        civState[i].x = p.x;
        civState[i].z = p.z;
        civState[i].y = groundY(p.x, p.z);
        civState[i].state = "waiting";
      }
    }
    syncMatrices(0);
  }

  function spawnNextWave() {
    if (!activeSector) return { ok: false, spawned: 0, wave };
    wave = Math.min(9, wave + 1);
    if (status === "cleared" || status === "overrun") status = "active";
    const cnt = Math.min(56, 36 + wave * 6);
    const spawned = spawnWaveCluster(activeSector, cnt);
    return { ok: true, spawned, wave };
  }

  function detonateBomber(x, y, z, selfIdx) {
    spawnFxBurst(x, y + 0.9, z, 10, 0x8ea832, 0.35, 1.45, 4.2, 0.68);
    spawnFxBurst(x, y + 0.7, z, 5, 0xd99b2e, 0.25, 1.05, 3.6, 0.38);
    if (typeof triggerBlastAudio === "function") triggerBlastAudio({ x, y, z });
    if (buildingDestruction?.triggerBlastFlash) {
      buildingDestruction.triggerBlastFlash(x, y + 1.2, z, 40.0, 42.0, 0.24);
    }
    // Toxic chain-damage nearby zombies (excluding selfIdx)
    const r2 = 5.6 * 5.6;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i] || i === selfIdx) continue;
      const dx = zX[i] - x, dz = zZ[i] - z;
      if (dx * dx + dz * dz <= r2) {
        zHp[i] -= 48;
        zHitFlash[i] = 0.22;
        if (zHp[i] <= 0) {
          zActive[i] = 0;
          kills++;
        }
      }
    }
  }

  function damageZombie(idx, dmg, knockX = 0, knockZ = 0) {
    if (idx < 0 || idx >= TOTAL_CAP || !zActive[idx]) {
      return { killed: false, kind: -1, x: 0, y: 0, z: 0 };
    }
    const kind = zKind[idx];
    const x = zX[idx], y = zY[idx], z = zZ[idx];
    zHp[idx] -= dmg;
    zHitFlash[idx] = 0.16;
    if (knockX || knockZ) {
      const safe = nudgeSafe(x + knockX * 0.25, z + knockZ * 0.25, KIND_CFG[kind].radius);
      zX[idx] = safe.x;
      zZ[idx] = safe.z;
    }
    if (zHp[idx] <= 0) {
      zActive[idx] = 0;
      kills++;
      if (kind === KIND_BOMBER) {
        detonateBomber(x, y, z, idx);
      } else {
        spawnFxBurst(x, y + 0.9, z, 4, 0x7c1717, 0.12, 0.38, 3.0, 0.32);
      }
      return { killed: true, kind, x, y, z };
    }
    spawnFxBurst(x, y + 0.95, z, 2, 0x991b1b, 0.08, 0.24, 2.2, 0.22);
    return { killed: false, kind, x, y, z };
  }

  function applyBlastDamage(x, z, radius, maxDmg = 180) {
    const r = Math.max(1.0, radius);
    const r2 = r * r;
    let killed = 0;
    const by = groundY(x, z);
    spawnFxBurst(x, by + 0.8, z, 10, 0xf97316, 0.42, 1.45, 6.4, 0.56);
    spawnFxBurst(x, by + 1.0, z, 6, 0x3f3f46, 0.55, 1.75, 4.4, 0.72);
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      const dx = zX[i] - x, dz = zZ[i] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const falloff = 1.0 - (d / r) * 0.62;
      const kind = zKind[i];
      zHp[i] -= maxDmg * falloff;
      zHitFlash[i] = 0.25;
      if (zHp[i] <= 0) {
        const zx = zX[i], zy = zY[i], zz = zZ[i];
        zActive[i] = 0;
        kills++;
        killed++;
        if (kind === KIND_BOMBER) detonateBomber(zx, zy, zz, i);
      } else if (d > 0.1) {
        const push = (1.0 - d / r) * 2.2;
        const safe = nudgeSafe(zX[i] + (dx / d) * push, zZ[i] + (dz / d) * push, KIND_CFG[kind].radius);
        zX[i] = safe.x;
        zZ[i] = safe.z;
      }
    }
    return killed;
  }

  function queryNearestTarget(x, z, maxRange, preferHeavy = false) {
    let bestIdx = -1;
    let bestScore = Infinity;
    const maxR2 = maxRange * maxRange;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      const dx = zX[i] - x, dz = zZ[i] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxR2) continue;
      let score = d2;
      if (preferHeavy) {
        const k = zKind[i];
        if (k === KIND_BREAKER) score *= 0.45;
        else if (k === KIND_BOMBER) score *= 0.62;
      }
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return null;
    const dx = zX[bestIdx] - x, dz = zZ[bestIdx] - z;
    return {
      idx: bestIdx,
      kind: zKind[bestIdx],
      x: zX[bestIdx],
      y: zY[bestIdx] + 1.05,
      z: zZ[bestIdx],
      dist: Math.hypot(dx, dz),
      hp: zHp[bestIdx],
    };
  }

  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _scl = new THREE.Vector3(1, 1, 1);
  const _col = new THREE.Color();

  function syncMatrices(elapsed, camera = null) {
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      // Hide underground zombies or fogged zombies in Commander view
      if (isCommanderViewActive) {
        if (Number.isFinite(zBaseY[i])) continue;
        if (commanderFogFilter && !commanderFogFilter(zX[i], zZ[i])) continue;
      }
      // Hide zombies currently drawn by the realistic Mixamo L4D pool (zero double-draw!)
      if (riggedHiddenSet && riggedHiddenSet.has(i)) continue;
      const k = zKind[i];
      const slot = counts[k];
      if (slot >= MAX_BY_KIND[k]) continue;
      counts[k] = slot + 1;
      const bob = Math.abs(Math.sin(zPhase[i])) * (k === KIND_RUNNER ? 0.14 : 0.08);
      const roll = Math.sin(zPhase[i]) * (k === KIND_BREAKER ? 0.06 : 0.10);
      const pitch = zHitFlash[i] > 0 ? -0.18 : (k === KIND_RUNNER ? 0.10 : 0.0);
      _pos.set(zX[i], zY[i] + bob, zZ[i]);
      _euler.set(pitch, zYaw[i], roll);
      _quat.setFromEuler(_euler);
      const sc = zHitFlash[i] > 0 ? 1.06 : 1.0;
      _scl.set(sc, sc, sc);
      _mat.compose(_pos, _quat, _scl);
      meshes[k].setMatrixAt(slot, _mat);
    }
    for (let k = 0; k < 4; k++) {
      meshes[k].count = counts[k];
      meshes[k].visible = counts[k] > 0;
      if (counts[k] > 0) meshes[k].instanceMatrix.needsUpdate = true;
    }

    // Update soft billboard impact/toxic burst FX (camera-proximity faded so lenses stay crystal clear!)
    const hasCam = Boolean(camera && camera.position);
    const camX = hasCam ? camera.position.x : 0;
    const camY = hasCam ? camera.position.y : 0;
    const camZ = hasCam ? camera.position.z : 0;
    let fxAlive = 0;
    for (let i = 0; i < MAX_FX; i++) {
      const f = fxSlots[i];
      if (!f.active) continue;
      const t = Math.min(1, f.age / Math.max(0.05, f.life));
      const proxFade = hasCam
        ? Math.max(0, Math.min(1, (Math.hypot(f.x - camX, f.y - camY, f.z - camZ) - 1.4) / 2.8))
        : 1.0;
      const alpha = Math.pow(1.0 - t, 1.4) * (f.s1 <= 0.5 ? 0.62 : 0.48) * proxFade;
      if (alpha <= 0.02) continue;
      const sz = f.s0 + (f.s1 - f.s0) * Math.sqrt(t);
      _pos.set(f.x, f.y, f.z);
      if (camera && camera.quaternion) _quat.copy(camera.quaternion);
      else _quat.identity();
      _scl.setScalar(sz);
      _mat.compose(_pos, _quat, _scl);
      fxMesh.setMatrixAt(fxAlive, _mat);
      fxAlphaArr[fxAlive] = alpha;
      _col.setRGB(f.r, f.g, f.b);
      fxMesh.setColorAt(fxAlive, _col);
      fxAlive++;
    }
    fxMesh.count = fxAlive;
    fxMesh.visible = fxAlive > 0;
    if (fxAlive > 0) {
      fxMesh.instanceMatrix.needsUpdate = true;
      fxAlphaAttr.needsUpdate = true;
      if (fxMesh.instanceColor) fxMesh.instanceColor.needsUpdate = true;
    }

    // Update real rescuable civilians
    let civAlive = 0;
    for (let i = 0; i < CIV_COUNT; i++) {
      const c = civState[i];
      if (c.state === "rescued") continue;
      const bob = c.state === "running" ? Math.abs(Math.sin(c.phase)) * 0.16 : 0;
      _pos.set(c.x, c.y + bob, c.z);
      _euler.set(c.state === "running" ? 0.12 : 0, c.phase * 0.1, 0);
      _quat.setFromEuler(_euler);
      _scl.set(1, 1, 1);
      civInst.setMatrixAt(civAlive++, _mat.compose(_pos, _quat, _scl));
    }
    civInst.count = civAlive;
    civInst.visible = civAlive > 0;
    if (civAlive > 0) civInst.instanceMatrix.needsUpdate = true;
  }

  function pickZombieAtWorld(wx, wz, maxRadius = 5.5) {
    let bestIdx = -1;
    let bestD2 = maxRadius * maxRadius;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      const dx = zX[i] - wx, dz = zZ[i] - wz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
    }
    return bestIdx >= 0 ? { idx: bestIdx, x: zX[bestIdx], y: zY[bestIdx], z: zZ[bestIdx] } : null;
  }

  function countZombiesNear(x, z, radius = 12.0) {
    const r2 = radius * radius;
    let n = 0;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      const dx = zX[i] - x, dz = zZ[i] - z;
      if (dx * dx + dz * dz <= r2) n++;
    }
    return n;
  }

  function injectFlankingWave(count = 6, fromX = 0, fromZ = 0, sector = null) {
    const sec = sector || activeSector;
    if (!sec) return 0;
    let spawned = 0;
    const baseDx = fromX - sec.x;
    const baseDz = fromZ - sec.z;
    const bl = Math.hypot(baseDx, baseDz) || 1;
    const dirX = baseDx / bl;
    const dirZ = baseDz / bl;
    for (let i = 0; i < TOTAL_CAP && spawned < count; i++) {
      if (zActive[i]) continue;
      const dist = 42 + Math.random() * 14;
      const spread = (Math.random() - 0.5) * 14;
      const rx = sec.x + dirX * dist - dirZ * spread;
      const rz = sec.z + dirZ * dist + dirX * spread;
      const safe = nudgeSafe(rx, rz, 0.7);
      const kind = spawned === count - 1 ? KIND_RUNNER : spawned % 5 === 0 ? KIND_BREAKER : KIND_WALKER;
      const cfg = KIND_CFG[kind];
      zActive[i] = 1;
      zKind[i] = kind;
      zX[i] = safe.x;
      zZ[i] = safe.z;
      zBaseY[i] = NaN;
      zY[i] = groundY(safe.x, safe.z);
      zYaw[i] = Math.atan2(sec.x - safe.x, sec.z - safe.z);
      zHp[i] = cfg.hp;
      zHitFlash[i] = 0;
      zPhase[i] = Math.random() * 6.28;
      zAtkCd[i] = 0.4;
      spawned++;
      spawnedTotal++;
    }
    return spawned;
  }

  const _rayOut = { hit: false, idx: -1, dist: Infinity, point: new THREE.Vector3(), headshot: false };
  function raycastZombies(origin, dir, maxDist = 220) {
    _rayOut.hit = false;
    _rayOut.idx = -1;
    _rayOut.dist = maxDist;
    _rayOut.headshot = false;
    if (!origin || !dir) return _rayOut;
    const ox = origin.x, oy = origin.y, oz = origin.z;
    const dx = dir.x, dy = dir.y, dz = dir.z;
    const len2 = dx * dx + dy * dy + dz * dz;
    if (len2 < 1e-6) return _rayOut;
    let bestT = maxDist;
    let bestIdx = -1;
    let bestHead = false;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      const cx = zX[i], cy = zY[i], cz = zZ[i];
      const hScale = KIND_CFG[zKind[i]].scale;
      const r = KIND_CFG[zKind[i]].radius * 1.15;
      // Fast ray-vs-bounding-sphere reject on torso/head center
      const midY = cy + 0.95 * hScale;
      const mx = cx - ox, my = midY - oy, mz = cz - oz;
      const proj = mx * dx + my * dy + mz * dz;
      if (proj < -1.0 || proj > bestT + 1.5) continue;
      const qx = ox + dx * proj - cx;
      const qy = oy + dy * proj - midY;
      const qz = oz + dz * proj - cz;
      const bodyH = 1.05 * hScale;
      if (qx * qx + qz * qz <= r * r && Math.abs(qy) <= bodyH) {
        const t = Math.max(0.1, proj - r * 0.6);
        if (t < bestT) {
          bestT = t;
          bestIdx = i;
          bestHead = (oy + dy * proj) >= cy + 1.32 * hScale;
        }
      }
    }
    if (bestIdx >= 0) {
      _rayOut.hit = true;
      _rayOut.idx = bestIdx;
      _rayOut.dist = bestT;
      _rayOut.point.set(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT);
      _rayOut.headshot = bestHead;
    }
    return _rayOut;
  }

  function applyPlayerDamageToZombie(idx, dmg, headshot = false) {
    if (idx < 0 || idx >= TOTAL_CAP || !zActive[idx]) return { killed: false };
    const mult = headshot ? 1.5 : 1.0;
    const res = damageZombie(idx, dmg * mult, 0, 0);
    return res || { killed: false };
  }

  function update(dt, elapsed, squads = [], barricades = [], sectorCenter = null, objectives = null, camera = null) {
    const safeDt = Math.min(dt || 0, 0.05);
    const sec = sectorCenter || activeSector;

    // Step FX even when idle (faster ballistic drop for small crimson droplets)
    for (let i = 0; i < MAX_FX; i++) {
      const f = fxSlots[i];
      if (!f.active) continue;
      f.age += safeDt;
      if (f.age >= f.life) { f.active = false; continue; }
      f.x += f.vx * safeDt;
      f.y += f.vy * safeDt;
      f.z += f.vz * safeDt;
      f.vy -= (f.s1 <= 0.5 ? 14.0 : 4.5) * safeDt;
    }

    let aliveSquads = 0;
    let emsAlive = false;
    for (let s = 0; s < squads.length; s++) {
      if ((squads[s].hp ?? 100) > 0) {
        aliveSquads++;
        if (squads[s].canHeal || squads[s].id === "mobile_charlie" || squads[s].id === "ems") emsAlive = true;
      }
    }

    let aliveCount = 0;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      aliveCount++;
      if (zHitFlash[i] > 0) zHitFlash[i] = Math.max(0, zHitFlash[i] - safeDt);
      if (zAtkCd[i] > 0) zAtkCd[i] = Math.max(0, zAtkCd[i] - safeDt);

      const kind = zKind[i];
      const cfg = KIND_CFG[kind];
      const isUndergroundZ = Number.isFinite(zBaseY[i]);
      let tx = isUndergroundZ ? zX[i] : (sec ? sec.x : zX[i]);
      let tz = isUndergroundZ ? zZ[i] : (sec ? sec.z : zZ[i]);
      let targetSquad = null;
      let bestD2 = Infinity;

      for (let s = 0; s < squads.length; s++) {
        const sq = squads[s];
        if ((sq.hp ?? 100) <= 0) continue;
        const sqY = Number.isFinite(sq.rawY) ? sq.rawY : sq.y;
        if (isUndergroundZ && (!Number.isFinite(sqY) || Math.abs(sqY - zBaseY[i]) >= 5.0)) continue;
        const dx = sq.x - zX[i], dz = sq.z - zZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          targetSquad = sq;
          tx = sq.x;
          tz = sq.z;
        }
      }

      const dx = tx - zX[i], dz = tz - zZ[i];
      const dist = Math.hypot(dx, dz);
      const reach = targetSquad?.isVehicle ? 4.4 : 2.3;

      if (dist > reach) {
        let spd = cfg.speed;
        const crater = roadCraters?.sampleCraterAt?.(zX[i], zZ[i]);
        if (crater?.slowdown) spd *= Math.max(0.55, crater.slowdown);
        let vx = (dx / Math.max(dist, 0.001)) * spd;
        let vz = (dz / Math.max(dist, 0.001)) * spd;

        // Tighter crowd separation (prevents close-range L4D zombies from stacking in the same pixel!)
        for (let step = 1; step <= 24; step++) {
          const j = (i + step * 7) % TOTAL_CAP;
          if (!zActive[j] || j === i) continue;
          const sx = zX[i] - zX[j], sz = zZ[i] - zZ[j];
          const sd2 = sx * sx + sz * sz;
          if (sd2 < 0.78 * 0.78) {
            const sd = Math.sqrt(sd2);
            const nxSep = sd > 0.001 ? sx / sd : Math.cos(i * 1.618);
            const nzSep = sd > 0.001 ? sz / sd : Math.sin(i * 1.618);
            const push = (0.78 - sd) * 3.8;
            vx += nxSep * push;
            vz += nzSep * push;
          } else if (sd2 < 2.25) {
            const sd = Math.sqrt(sd2);
            const push = (1.5 - sd) * 1.4;
            vx += (sx / sd) * push;
            vz += (sz / sd) * push;
          }
        }

        let nx = zX[i] + vx * safeDt;
        let nz = zZ[i] + vz * safeDt;

        // Barricade blocking & chip damage
        let blockedByBarrier = false;
        if (barricades && barricades.length) {
          for (let bi = 0; bi < barricades.length; bi++) {
            const b = barricades[bi];
            if (!b || b.hp <= 0) continue;
            const bd = Math.hypot(nx - b.x, nz - b.z);
            if (bd < (b.radius || 5.2) * 0.68) {
              blockedByBarrier = true;
              if (zAtkCd[i] <= 0) {
                zAtkCd[i] = 0.85;
                b.hp -= cfg.dps * cfg.barrierMult * 0.9;
                if (b.hp <= 0 && b.mesh) b.mesh.visible = false;
              }
              break;
            }
          }
        }

        if (!blockedByBarrier) {
          if (buildingDestruction?.isRoadBlocked?.(nx, nz, 0.8)) {
            // Slide laterally around collapsed rubble mounds
            const perpX = zX[i] - vz * safeDt * 0.6;
            const perpZ = zZ[i] + vx * safeDt * 0.6;
            nx = perpX;
            nz = perpZ;
          }
          if (isUndergroundZ) {
            zX[i] = nx;
            zZ[i] = nz;
            zY[i] = zBaseY[i];
          } else {
            const safe = nudgeSafe(nx, nz, cfg.radius);
            zX[i] = safe.x;
            zZ[i] = safe.z;
            zY[i] = groundY(safe.x, safe.z);
          }
          zPhase[i] += spd * safeDt * 3.1;
        }
        zYaw[i] = Math.atan2(dx, dz);
      } else if (targetSquad && zAtkCd[i] <= 0) {
        zAtkCd[i] = 0.9;
        if (kind === KIND_BOMBER) {
          const bx = zX[i], by = zY[i], bz = zZ[i];
          zActive[i] = 0;
          kills++;
          detonateBomber(bx, by, bz, i);
          if (typeof targetSquad.onHit === "function") targetSquad.onHit(22);
        } else if (typeof targetSquad.onHit === "function") {
          targetSquad.onHit(cfg.dps);
        }
      }
    }

    // Real Civilian Rescue & Evac Logic: ONLY triggers once a Mobile Squad opens the Evac Point!
    if (sec) {
      const evacOpen = Boolean(objectives && objectives.evacPoint && objectives.evacPoint.opened);
      const hubX = evacOpen ? objectives.evacPoint.x : sec.x;
      const hubZ = evacOpen ? objectives.evacPoint.z : sec.z;
      for (let i = 0; i < CIV_COUNT; i++) {
        const c = civState[i];
        if (c.state === "rescued") continue;
        if (c.state === "waiting" && evacOpen) {
          c.state = "running";
        }
        if (c.state === "running") {
          const dx = hubX - c.x, dz = hubZ - c.z;
          const d = Math.hypot(dx, dz);
          if (d <= 5.2) {
            c.state = "rescued";
            rescued++;
          } else {
            const spd = 4.9;
            const nx = c.x + (dx / d) * spd * safeDt;
            const nz = c.z + (dz / d) * spd * safeDt;
            const safe = nudgeSafe(nx, nz, 0.55);
            c.x = safe.x; c.z = safe.z; c.y = groundY(safe.x, safe.z);
            c.phase += safeDt * 9.0;
          }
        }
      }
      rescueRings[0].visible = !evacOpen && civState.some((c) => c.zone === 0 && c.state === "waiting");
      rescueRings[1].visible = !evacOpen && civState.some((c) => c.zone === 1 && c.state === "waiting");
    }

    evacProgress = Math.round((rescued / CIV_COUNT) * 100);
    if (status === "active") {
      if (aliveSquads === 0) {
        status = "overrun";
      } else if (aliveCount === 0 && wave < maxWaves) {
        spawnNextWave();
      } else if ((aliveCount === 0 && wave >= maxWaves) || rescued >= CIV_COUNT) {
        status = "cleared";
      }
    }

    syncMatrices(elapsed || 0, camera);
  }

  function getStats() {
    const byKind = { walker: 0, runner: 0, breaker: 0, bomber: 0 };
    let alive = 0;
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      alive++;
      byKind[KIND_NAMES[zKind[i]]]++;
    }
    return {
      wave,
      maxWaves,
      alive,
      spawnedTotal,
      kills,
      rescued,
      totalCivilians: CIV_COUNT,
      evacProgress: Math.round(evacProgress),
      status,
      byKind,
    };
  }

  function dispose() {
    for (const m of meshes) {
      group.remove(m);
      m.geometry.dispose();
    }
    group.remove(fxMesh);
    fxGeo.dispose();
    fxMat.dispose();
    fxTex.dispose();
    mat.dispose();
  }

  function getNearbyAliveForRig(cx, cz, radius = 48.0, maxCount = 16, outArr = [], cy = NaN) {
    outArr.length = 0;
    const r2 = radius * radius;
    const checkY = Number.isFinite(cy);
    const cands = [];
    for (let i = 0; i < TOTAL_CAP; i++) {
      if (!zActive[i]) continue;
      if (checkY && Math.abs(zY[i] - cy) > 6.0) continue;
      const dx = zX[i] - cx;
      const dz = zZ[i] - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) cands.push({ idx: i, d2 });
    }
    cands.sort((a, b) => a.d2 - b.d2);
    const lim = Math.min(maxCount, cands.length);
    for (let k = 0; k < lim; k++) {
      const i = cands[k].idx;
      outArr.push({
        idx: i,
        kind: zKind[i],
        x: zX[i],
        y: zY[i],
        z: zZ[i],
        yaw: zYaw[i],
        phase: zPhase[i],
        hitFlash: zHitFlash[i],
      });
    }
    return outArr.length;
  }

  function spawnSubwayAmbush(points = []) {
    let spawned = 0;
    for (let p = 0; p < points.length; p++) {
      const pt = points[p];
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y) || !Number.isFinite(pt.z)) continue;
      let slot = -1;
      for (let i = 0; i < TOTAL_CAP; i++) {
        if (!zActive[i]) { slot = i; break; }
      }
      if (slot < 0) break;
      const kind = p % 4 === 0 ? KIND_RUNNER : p % 7 === 0 ? KIND_BREAKER : KIND_WALKER;
      const cfg = KIND_CFG[kind];
      zActive[slot] = 1;
      zKind[slot] = kind;
      zX[slot] = pt.x;
      zZ[slot] = pt.z;
      zBaseY[slot] = pt.y;
      zY[slot] = pt.y;
      zYaw[slot] = rand() * Math.PI * 2;
      zHp[slot] = cfg.hp;
      zHitFlash[slot] = 0;
      zPhase[slot] = rand() * Math.PI * 2;
      zAtkCd[slot] = 0.35;
      spawned++;
      spawnedTotal++;
    }
    return spawned;
  }

  return {
    group,
    resetForSector,
    spawnNextWave,
    injectFlankingWave,
    spawnSubwayAmbush,
    getNearbyAliveForRig,
    setCommanderFogFilter: (fn, isCommander = false) => {
      commanderFogFilter = typeof fn === "function" ? fn : null;
      isCommanderViewActive = Boolean(isCommander);
    },
    setRiggedHiddenIndices: (set) => {
      riggedHiddenSet = set || null;
    },
    countZombiesNear,
    raycastZombies,
    applyPlayerDamageToZombie,
    queryNearestTarget,
    pickZombieAtWorld,
    damageZombie,
    applyBlastDamage,
    update,
    getStats,
    getRescueZones: () => rescueZones,
    setRescuedCount: (n) => { rescued = Math.max(0, Math.min(CIV_COUNT, n | 0)); evacProgress = Math.round((rescued / CIV_COUNT) * 100); },
    dispose,
  };
}

export default createZombieHordeSystem;
