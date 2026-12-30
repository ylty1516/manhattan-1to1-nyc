import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

/**
 * 5 Curated 1:1 Real-GPS Manhattan Crisis Sectors (`《纽约丧尸危机》`)
 * + GPT-inspired NYC Crisis Dressing (Medical Triage Tents, Helipad `H`,
 *   Jersey Hazard Barricades, Burning Car Wrecks, Flashing Police Strobes,
 *   Interactive Green-Globe Subway Portals, and Live Running 3-Car MTA Trains!)
 *
 * Draw-call budget: <= 9 active DCs total (static merged meshes culled > 900m,
 * 1 instanced fire/strobe light pool, 1 instanced rising smoke pool, 2 MTA trains).
 */

export const CRISIS_SECTORS = Object.freeze([
  Object.freeze({
    id: "midtown_hospital",
    code: "01",
    nameZh: "中城医疗枢纽",
    nameEn: "Midtown Metro Hospital",
    subtitleZh: "第五大道与 42 街 · 伤员撤离中心",
    missionTypeZh: "基地撤离",
    missionTagColor: "#fbbf24",
    threatZh: "高危",
    briefZh: "依托布莱恩特公园与第五大道构筑医疗防线，保卫直升机停机坪与地铁疏散口。",
    lat: 40.75349,
    lon: -73.98089,
    yaw: -0.504,
    pitch: (56 * Math.PI) / 180,
    span: 88,
    hour: 17.5,
    weather: "after_rain",
    pairedSectorId: "times_square",
    subwayLabel: "Subway A·C · 42 St Bryant Pk",
    subwayOffset: [16, -24],
    craterOffset: [-6, 26],
    wrecks: [
      { ox: -5, oz: 32, rot: 0.45, kind: "cab" },
      { ox: 6, oz: -32, rot: -0.65, kind: "sedan" },
    ],
    tents: [
      { ox: -16, oz: -14, rot: -0.504 },
      { ox: -12, oz: -22, rot: -0.504 },
    ],
    helipad: { ox: -22, oz: 12 },
    barricades: [
      { ox: -2, oz: 26, rot: 1.07 },
      { ox: 4, oz: -26, rot: 1.07 },
    ],
    strobeOffset: [2, 24],
  }),
  Object.freeze({
    id: "times_square",
    code: "02",
    nameZh: "时代广场防线",
    nameEn: "Times Square Containment",
    subtitleZh: "百老汇与第七大道 · 雨夜守塔",
    missionTypeZh: "雨夜守塔",
    missionTagColor: "#f87171",
    threatZh: "极危",
    briefZh: "霓虹雨夜下封锁时代广场交叉口，依托 M1 坦克与巡警路障抵御北侧尸潮。",
    lat: 40.7580,
    lon: -73.9855,
    yaw: -0.504,
    pitch: (56 * Math.PI) / 180,
    span: 88,
    hour: 22.0,
    weather: "neon_rain",
    pairedSectorId: "midtown_hospital",
    subwayLabel: "Subway 1·2·3 · Times Sq 42 St",
    subwayOffset: [-18, -28],
    craterOffset: [6, 26],
    wrecks: [
      { ox: -8, oz: 30, rot: 0.9, kind: "cab" },
      { ox: 14, oz: -28, rot: -0.4, kind: "sedan" },
    ],
    tents: [{ ox: -22, oz: -14, rot: -0.504 }],
    helipad: null,
    barricades: [
      { ox: 0, oz: 28, rot: 1.07 },
      { ox: -10, oz: -26, rot: 1.07 },
    ],
    strobeOffset: [-4, 24],
  }),
  Object.freeze({
    id: "fidi_bridge",
    code: "03",
    nameZh: "金融区布鲁克林大桥",
    nameEn: "FiDi Brooklyn Bridgehead",
    subtitleZh: "帕克街与东河桥头 · 装甲撤离",
    missionTypeZh: "车队接应",
    missionTagColor: "#60a5fa",
    threatZh: "高危",
    briefZh: "控制布鲁克林大桥曼哈顿引桥咽喉，掩护东撤车队穿越晨雾。",
    lat: 40.71246,
    lon: -74.00486,
    yaw: -0.92,
    pitch: (56 * Math.PI) / 180,
    span: 96,
    hour: 7.4,
    weather: "morning_mist",
    pairedSectorId: "soho_broadway",
    subwayLabel: "Subway 4·5·6 · Brooklyn Bridge",
    subwayOffset: [-14, 18],
    craterOffset: [16, -8],
    wrecks: [
      { ox: 10, oz: 16, rot: -0.82, kind: "cab" },
      { ox: -12, oz: -18, rot: 0.42, kind: "sedan" },
    ],
    tents: [{ ox: -24, oz: 10, rot: -0.92 }],
    helipad: { ox: -34, oz: 22 },
    barricades: [
      { ox: 12, oz: 2, rot: 0.65 },
      { ox: 6, oz: -14, rot: 0.65 },
    ],
    strobeOffset: [10, 4],
  }),
  Object.freeze({
    id: "soho_broadway",
    code: "04",
    nameZh: "苏豪百老汇",
    nameEn: "SoHo Broadway Corridor",
    subtitleZh: "百老汇与布鲁姆街 · 铸铁街区",
    missionTypeZh: "街区清剿",
    missionTagColor: "#34d399",
    threatZh: "警戒",
    briefZh: "沿历史石板街区建立前哨封锁线，清除街心路障并连通地铁转运线。",
    lat: 40.72180,
    lon: -73.99985,
    yaw: -0.504,
    pitch: (56 * Math.PI) / 180,
    span: 86,
    hour: 14.5,
    weather: "clear",
    pairedSectorId: "fidi_bridge",
    subwayLabel: "Subway N·Q·R · Prince St",
    subwayOffset: [18, 12],
    craterOffset: [-10, -14],
    wrecks: [
      { ox: 8, oz: -12, rot: 0.25, kind: "cab" },
      { ox: -14, oz: 20, rot: -1.1, kind: "sedan" },
    ],
    tents: [{ ox: 20, oz: -18, rot: -0.504 }],
    helipad: null,
    barricades: [
      { ox: -6, oz: 10, rot: 1.07 },
      { ox: 10, oz: 24, rot: 1.07 },
    ],
    strobeOffset: [-2, 12],
  }),
  Object.freeze({
    id: "harlem_viaduct",
    code: "05",
    nameZh: "哈莱姆高架防线",
    nameEn: "Harlem 125th St Viaduct",
    subtitleZh: "百老汇高架地铁线 · 极危阻击",
    missionTypeZh: "据点防守",
    missionTagColor: "#f87171",
    threatZh: "极危",
    briefZh: "高架钢轨上仍有 1 号线列车往返运行，在桥下设立装甲检查站阻断北上感染。",
    lat: 40.819487,
    lon: -73.959030,
    yaw: -0.504,
    pitch: (56 * Math.PI) / 180,
    span: 96,
    hour: 18.2,
    weather: "neon_rain",
    pairedSectorId: "midtown_hospital",
    subwayLabel: "Subway 1 · 125 St Viaduct",
    subwayOffset: [16, -24],
    craterOffset: [-6, 22],
    wrecks: [
      { ox: -10, oz: 28, rot: 0.55, kind: "sedan" },
      { ox: 12, oz: 30, rot: -0.88, kind: "cab" },
    ],
    tents: [{ ox: 18, oz: -12, rot: -0.504 }],
    helipad: null,
    barricades: [
      { ox: -2, oz: 24, rot: 1.07 },
      { ox: -8, oz: -24, rot: 1.07 },
    ],
    strobeOffset: [2, 22],
  }),
].map((s) => {
  const p = latLonToLocal(s.lat, s.lon);
  return Object.freeze({ ...s, x: p.x, z: p.z });
}));

// ---- Lightweight Flat-Faceted Hard-Surface Geometry Builder (matching geometry.gd) ----
class HardGeo {
  constructor() {
    this.pos = [];
    this.col = [];
    this._c = new THREE.Color();
    this.ox = 0; this.oy = 0; this.oz = 0; this.rotY = 0;
  }
  pose(x, y, z, rotY = 0) {
    this.ox = x; this.oy = y; this.oz = z; this.rotY = rotY;
  }
  _xf(lx, ly, lz, rx = 0, ry = 0, rz = 0) {
    let x = lx, y = ly, z = lz;
    if (rx) {
      const c = Math.cos(rx), s = Math.sin(rx);
      const ny = y * c - z * s, nz = y * s + z * c;
      y = ny; z = nz;
    }
    if (rz) {
      const c = Math.cos(rz), s = Math.sin(rz);
      const nx = x * c - y * s, ny = x * s + y * c;
      x = nx; y = ny;
    }
    const totY = this.rotY + ry;
    if (totY) {
      const c = Math.cos(totY), s = Math.sin(totY);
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
    const xf = (x, y, z) => {
      let lx = x, ly = y, lz = z;
      if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = ly * c - lz * s, nz = ly * s + lz * c; ly = ny; lz = nz; }
      if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = lx * c - ly * s, ny = lx * s + ly * c; lx = nx; ly = ny; }
      if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = lx * c + lz * s, nz = -lx * s + lz * c; lx = nx; lz = nz; }
      return this._xf(cx + lx, cy + ly, cz + lz);
    };
    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz), p101 = xf(hx, -hy, hz), p111 = xf(hx, hy, hz), p011 = xf(-hx, hy, hz);
    this.quad(p011, p111, p110, p010, hex, 1.06);
    this.quad(p000, p100, p101, p001, hex, 0.58);
    this.quad(p001, p101, p111, p011, hex, 0.90);
    this.quad(p100, p000, p010, p110, hex, 0.72);
    this.quad(p101, p100, p110, p111, hex, 0.80);
    this.quad(p000, p001, p011, p010, hex, 0.76);
  }
  drum(cx, cy, cz, radius, height, hex, segs = 10, topScale = 1.0) {
    const hy = height * 0.5;
    const rt = radius * topScale;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = this._xf(cx + Math.cos(a0) * radius, cy - hy, cz + Math.sin(a0) * radius);
      const b1 = this._xf(cx + Math.cos(a1) * radius, cy - hy, cz + Math.sin(a1) * radius);
      const t1 = this._xf(cx + Math.cos(a1) * rt, cy + hy, cz + Math.sin(a1) * rt);
      const t0 = this._xf(cx + Math.cos(a0) * rt, cy + hy, cz + Math.sin(a0) * rt);
      const shade = 0.74 + 0.24 * Math.max(0, Math.cos(a0 - 0.8));
      this.quad(b0, b1, t1, t0, hex, shade);
      const tc = this._xf(cx, cy + hy, cz);
      this.tri(t0, t1, tc, hex, 1.08);
    }
  }
  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

// Color palette matching models.gd & transit_art.gd
const C_STEEL = 0x495054;
const C_CONCRETE = 0xa59e8e;
const C_YELLOW = 0xecb63e;
const C_BLACK = 0x191f23;
const C_CHARCOAL = 0x31363b;
const C_RED = 0xc43220;
const C_PALE = 0xdbded5;
const C_MINT = 0xc0d1c0;
const C_GREEN_CROSS = 0x008967;
const C_BASE_GREEN = 0x646444;
const C_SUBWAY_PINE = 0x275641;
const C_SUBWAY_BEAM = 0x385963;
const C_SUBWAY_GLOBE = 0x53e3a3;
const C_TRAIN_BODY = 0xafbcc0;
const C_TRAIN_STRIPE = 0x215490;
const C_TRAIN_ROOF = 0xdce2e0;
const C_TRAIN_GLASS = 0x284456;

function appendBarricade(g, x, y, z, rotY) {
  g.pose(x, y, z, rotY);
  for (let i = -2; i <= 2; i++) {
    const oz = i * 2.28;
    g.box(0, 0.24, oz, 0.88, 0.48, 2.20, C_STEEL);
    g.box(0, 0.72, oz, 0.50, 0.80, 2.20, C_CONCRETE);
    g.box(0, 1.05, oz, 0.54, 0.26, 2.20, C_YELLOW);
    for (let j = -2; j <= 2; j++) {
      g.box(0, 1.05, oz + j * 0.42, 0.58, 0.27, 0.18, C_BLACK, 0.31);
    }
    if (i % 2 === 0) g.drum(0, 1.32, oz, 0.16, 0.28, C_RED, 8);
  }
}

function appendTriageTent(g, x, y, z, rotY) {
  g.pose(x, y, z, rotY);
  for (const s of [-1, 1]) {
    g.box(1.62 * s, 2.97, 0, 3.58, 0.24, 5.46, C_PALE, 0, 0, -0.33 * s);
    g.box(3.17 * s, 1.25, 0, 0.14, 2.48, 5.36, C_MINT);
    g.box(1.62 * s, 3.14, 0, 2.40, 0.05, 0.72, C_GREEN_CROSS, 0, 0, -0.33 * s);
    g.box(1.62 * s, 3.14, 0, 0.72, 0.08, 2.40, C_GREEN_CROSS, 0, 0, -0.33 * s);
    for (const tz of [-2.67, 2.67]) g.box(2.26 * s, 1.23, tz, 1.96, 2.48, 0.14, C_PALE);
  }
  g.box(0, 0.16, 0, 6.45, 0.24, 5.63, C_BASE_GREEN);
}

function appendHelipad(g, x, y, z) {
  g.pose(x, y, z, 0);
  g.drum(0, 0.06, 0, 8.2, 0.12, 0xefdda7, 28);
  g.drum(0, 0.11, 0, 7.6, 0.12, 0x4c6365, 28);
  for (const hx of [-2.4, 2.4]) g.box(hx, 0.20, 0, 1.25, 0.06, 8.2, 0xede7dc);
  g.box(0, 0.20, 0, 5.1, 0.06, 1.25, 0xede7dc);
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2;
    g.drum(Math.cos(a) * 7.9, 0.24, Math.sin(a) * 7.9, 0.18, 0.36, C_RED, 6);
  }
}

function appendWreckCar(g, x, y, z, rotY, kind) {
  g.pose(x, y, z, rotY);
  const bodyHex = kind === "cab" ? 0x9b7222 : 0x3b3d40;
  g.box(0, 0.56, 0, 1.96, 0.68, 4.55, bodyHex, 0.05, 0, -0.07);
  g.box(0, 1.12, -0.18, 1.66, 0.54, 2.15, C_CHARCOAL, 0.05, 0, -0.07);
  g.box(0, 0.94, 1.48, 1.84, 0.22, 1.28, 0x262422, 0.14, 0, -0.07);
  for (const wx of [-0.90, 0.90]) {
    for (const wz of [-1.35, 1.35]) {
      g.box(wx, 0.30, wz, 0.26, 0.56, 0.62, C_BLACK);
    }
  }
}

function appendSubwayPortal(g, x, y, z, rotY) {
  g.pose(x, y, z, rotY);
  g.box(0, 0.11, 0, 4.7, 0.26, 8.2, 0x10171d);
  for (let j = 0; j < 7; j++) {
    g.box(0, 0.24 - j * 0.03, 3.2 - j * 0.65, 4.0, 0.10, 0.44, 0x9c988b);
  }
  for (const d of [-1, 1]) {
    g.box(d * 2.22, 0.83, 0, 0.32, 1.28, 8.4, C_SUBWAY_PINE);
    g.box(d * 2.22, 1.56, 0, 0.38, 0.15, 8.5, C_SUBWAY_BEAM);
    for (const j of [-3.8, 3.8]) {
      g.drum(d * 2.22, 1.55, j, 0.12, 3.05, C_SUBWAY_PINE, 8);
      g.drum(d * 2.22, 3.25, j, 0.38, 0.62, C_SUBWAY_GLOBE, 10);
    }
  }
  g.box(0, 2.90, -3.7, 5.0, 1.08, 0.34, 0x121c1c);
  g.box(0, 2.90, -3.50, 3.8, 0.28, 0.08, 0xede7dc);
}

function buildMtaTrainGeometry() {
  const g = new HardGeo();
  for (let n = -1; n <= 1; n++) {
    g.pose(0, 0, n * 15.37, 0);
    g.box(0, 0.31, 0, 2.67, 0.58, 14.85, 0x242f32);
    g.box(0, 1.92, 0, 3.0, 2.83, 15.0, C_TRAIN_BODY);
    g.box(0, 1.49, 0, 3.04, 0.34, 15.04, C_TRAIN_STRIPE);
    g.box(0, 3.39, 0, 2.84, 0.23, 14.87, C_TRAIN_ROOF);
    for (const j of [-4.0, 4.0]) {
      g.box(0, 3.62, j, 1.96, 0.38, 3.11, 0x8a9c9f);
    }
    for (const d of [-1, 1]) {
      for (let k = 0; k < 8; k++) {
        const z = -6.1 + k * 1.74;
        g.box(d * 1.54, 2.40, z, 0.09, 1.06, 1.18, C_TRAIN_GLASS);
      }
      g.box(0, 2.46, d * 7.53, 2.68, 1.32, 0.12, C_TRAIN_GLASS);
      g.box(0, 2.70, d * 7.61, 0.85, 0.48, 0.09, C_YELLOW);
      for (const e of [-1, 1]) g.box(e * 0.95, 1.38, d * 7.56, 0.38, 0.30, 0.10, C_PALE);
    }
  }
  return g.toGeometry();
}

export function createCrisisSectorsSystem({ sampleTerrain, roadCraters } = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Crisis_Sectors";

  const propMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.14,
    envMapIntensity: 0.82,
  });

  const sectorMeshes = new Map();
  const subwayPortals = [];
  const fireAnchors = [];
  const strobeAnchors = [];
  const seededCraters = new Set();

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 0) + 0.28;

  for (const s of CRISIS_SECTORS) {
    const g = new HardGeo();
    for (const b of s.barricades) {
      const bx = s.x + b.ox, bz = s.z + b.oz;
      appendBarricade(g, bx, groundY(bx, bz), bz, b.rot);
    }
    for (const t of s.tents) {
      const tx = s.x + t.ox, tz = s.z + t.oz;
      appendTriageTent(g, tx, groundY(tx, tz), tz, t.rot);
    }
    if (s.helipad) {
      const hx = s.x + s.helipad.ox, hz = s.z + s.helipad.oz;
      appendHelipad(g, hx, groundY(hx, hz) + 0.02, hz);
    }
    for (const w of s.wrecks) {
      const wx = s.x + w.ox, wz = s.z + w.oz;
      const wy = groundY(wx, wz);
      appendWreckCar(g, wx, wy, wz, w.rot, w.kind);
      fireAnchors.push({ sectorId: s.id, x: wx, y: wy + 1.05, z: wz });
    }
    if (s.subwayOffset) {
      const sx = s.x + s.subwayOffset[0], sz = s.z + s.subwayOffset[1];
      const sy = groundY(sx, sz);
      appendSubwayPortal(g, sx, sy, sz, -0.504);
      subwayPortals.push({
        sectorId: s.id,
        pairedSectorId: s.pairedSectorId,
        label: s.subwayLabel,
        x: sx,
        y: sy + 3.4,
        z: sz,
      });
    }
    if (s.strobeOffset) {
      const lx = s.x + s.strobeOffset[0], lz = s.z + s.strobeOffset[1];
      strobeAnchors.push({ sectorId: s.id, x: lx, y: groundY(lx, lz) + 2.2, z: lz });
    }

    const geo = g.toGeometry();
    const mesh = new THREE.Mesh(geo, propMat);
    mesh.name = `CrisisSectorProps_${s.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    group.add(mesh);
    sectorMeshes.set(s.id, { sector: s, mesh, geo });
  }

  // Shared 1-DC Instanced Volumetric Crossed-Quad Wreck Flames (ZERO atan, ZERO fwidth, ZERO flat spheres!)
  function createCrossedFlameGeo(w = 2.2, h = 2.8) {
    const hw = w * 0.5;
    const pos = new Float32Array([
      // Quad A (XY)
      -hw, 0, 0,  hw, 0, 0,  hw, h, 0,
      -hw, 0, 0,  hw, h, 0, -hw, h, 0,
      // Quad B (YZ)
      0, 0, -hw,  0, 0, hw,  0, h, hw,
      0, 0, -hw,  0, h, hw,  0, h, -hw,
      // Quad C (diagonal 45 deg for rich 360 overhead silhouette!)
      -hw * 0.707, 0, -hw * 0.707,  hw * 0.707, 0, hw * 0.707,  hw * 0.707, h, hw * 0.707,
      -hw * 0.707, 0, -hw * 0.707,  hw * 0.707, h, hw * 0.707, -hw * 0.707, h, -hw * 0.707,
    ]);
    const uv = new Float32Array([
      0, 0, 1, 0, 1, 1,  0, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1,  0, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1,  0, 0, 1, 1, 0, 1,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return geo;
  }

  function createSoftRadialTex(size = 64) {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / (size * 0.5) - 1.0;
        const dy = (y + 0.5) / (size * 0.5) - 1.0;
        const r = Math.min(1.0, Math.hypot(dx, dy));
        const glow = Math.pow(1.0 - r, 2.35);
        const core = Math.pow(1.0 - Math.min(1.0, r * 2.2), 2.0) * 0.55;
        const a = Math.min(1.0, glow + core);
        const o = (y * size + x) * 4;
        data[o] = 255; data[o + 1] = 255; data[o + 2] = 255;
        data[o + 3] = Math.round(a * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const fireGeo = createCrossedFlameGeo(2.3, 3.0);
  const fireMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNightFactor: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vec4 worldOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vSeed = fract(sin(dot(worldOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNightFactor;
      varying vec2 vUv;
      varying float vSeed;

      float fHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float fNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
          mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        float t = uTime * 3.1 + vSeed * 25.0;
        float cx = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float n1 = fNoise(vec2(cx * 2.8 + vSeed * 7.0, y * 3.2 - t));
        float n2 = fNoise(vec2(cx * 5.6 - t * 0.35, y * 6.4 - t * 1.65));
        float turb = n1 * 0.65 + n2 * 0.35;
        float sway = (n1 - 0.5) * 0.42 * y;
        float widthAtY = mix(0.86, 0.08, pow(max(y, 0.0), 0.72));
        float radial = abs(cx + sway) / max(widthAtY, 0.05);
        float shape = smoothstep(1.05, 0.22, radial + (turb - 0.48) * 0.62);
        float vert = smoothstep(0.0, 0.10, y) * smoothstep(1.0, 0.22, y + turb * 0.22);
        float alpha = clamp(shape * vert * 1.25, 0.0, 1.0);
        // Rising hot ember flecks
        float eGrid = fHash(floor(vec2(cx * 6.0 + 3.0, y * 10.0 - t * 2.2)));
        float ember = step(0.965, eGrid) * smoothstep(0.2, 0.9, y) * (1.0 - smoothstep(0.65, 1.0, abs(cx)));
        alpha = max(alpha, ember * 0.85);
        if (alpha < 0.02) discard;

        vec3 coreCol = vec3(1.55, 1.22, 0.45);
        vec3 midCol = vec3(1.25, 0.46, 0.07);
        vec3 tipCol = vec3(0.58, 0.10, 0.02);
        float heat = clamp((1.0 - y) * 0.78 + (1.0 - radial) * 0.38 + (n2 - 0.5) * 0.25, 0.0, 1.0);
        vec3 col = mix(tipCol, midCol, smoothstep(0.18, 0.56, heat));
        col = mix(col, coreCol, smoothstep(0.58, 0.92, heat));
        col = mix(col, vec3(1.6, 0.95, 0.32), ember);
        col *= (0.85 + 0.45 * uNightFactor);
        gl_FragColor = vec4(col, alpha * 0.88);
      }
    `,
  });
  const fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, Math.max(1, fireAnchors.length));
  fireMesh.name = "CrisisSector_VolumetricFires";
  fireMesh.castShadow = false;
  fireMesh.receiveShadow = false;
  fireMesh.frustumCulled = false;
  fireMesh.renderOrder = 8;
  group.add(fireMesh);

  // Shared 1-DC Instanced Soft Radial Police Strobe Sprites (horizontal + crossed glow -> 0 flat octagons!)
  const strobeTex = createSoftRadialTex(64);
  const strobeGeo = createCrossedFlameGeo(2.6, 2.6);
  strobeGeo.translate(0, -1.3, 0);
  const strobeMat = new THREE.MeshBasicMaterial({
    map: strobeTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const strobeMesh = new THREE.InstancedMesh(strobeGeo, strobeMat, Math.max(1, strobeAnchors.length * 2));
  strobeMesh.name = "CrisisSector_PoliceStrobes";
  strobeMesh.castShadow = false;
  strobeMesh.receiveShadow = false;
  strobeMesh.frustumCulled = false;
  strobeMesh.renderOrder = 9;
  group.add(strobeMesh);

  // Shared 1-DC Soft Billboard Dark Smoke Plumes above Burning Wrecks (ZERO dodecahedron polygons!)
  const smokeTex = (() => {
    const S = 64;
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const ny = (y / (S - 1)) * 2 - 1;
      for (let x = 0; x < S; x++) {
        const nx = (x / (S - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const wisp = 0.78 + 0.14 * Math.sin(nx * 4.5 + ny * 3.8) * Math.cos(nx * 3.2 - ny * 4.4) + 0.06 * Math.sin((nx - 0.3) * 9.5 + ny * 8.1);
        const edge = Math.max(0, 1.0 - r / Math.max(0.5, wisp));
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
  const SMOKE_PER_FIRE = 5;
  const totalSmoke = fireAnchors.length * SMOKE_PER_FIRE;
  const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    color: 0x2a2e33,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, Math.max(1, totalSmoke));
  smokeMesh.name = "CrisisSector_SmokePlumes";
  smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false;
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 6;
  group.add(smokeMesh);

  // 2 Live Running 3-Car Stainless-Steel MTA Elevated Subway Trains (matching transit_art.gd!)
  const trainGeo = buildMtaTrainGeometry();
  const trainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0.45,
    envMapIntensity: 1.0,
  });

  // Track 1: Harlem Riverside Drive 125th St Steel Arch Viaduct (exact centerline y = 25.71m!)
  const harlemP0 = [2031.78, -7532.19];
  const harlemPMid = [2214.89, -7865.65];
  const harlemP1 = [2450.49, -8138.97];
  const harlemTrackAngle = Math.atan2(harlemP1[0] - harlemP0[0], harlemP1[1] - harlemP0[1]);
  const trainHarlem = new THREE.Mesh(trainGeo, trainMat);
  trainHarlem.name = "MTA_Elevated_Train_Harlem125";
  trainHarlem.castShadow = false;
  trainHarlem.receiveShadow = true;
  group.add(trainHarlem);

  // Track 2: Manhattan Bridge East River Rail Deck (east-west gliding above East River!)
  const mbA = latLonToLocal(40.7130, -73.9960);
  const mbB = latLonToLocal(40.7016, -73.9886);
  const trainBridge = new THREE.Mesh(trainGeo, trainMat);
  trainBridge.name = "MTA_Bridge_Train_Manhattan";
  trainBridge.castShadow = false;
  trainBridge.receiveShadow = true;
  trainBridge.rotation.y = Math.atan2(mbB.x - mbA.x, mbB.z - mbA.z);
  group.add(trainBridge);

  let activeSectorId = CRISIS_SECTORS[0].id;
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _scl = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _col = new THREE.Color();

  function getSector(id) {
    return CRISIS_SECTORS.find((s) => s.id === id) || CRISIS_SECTORS[0];
  }

  function activateSector(id) {
    const s = getSector(id);
    activeSectorId = s.id;
    // Seed 1 crisp pre-placed battle road crater per sector on first visit
    if (roadCraters && s.craterOffset && !seededCraters.has(s.id)) {
      roadCraters.addCrater(s.x + s.craterOffset[0], s.z + s.craterOffset[1], 3.5);
      seededCraters.add(s.id);
    }
    return s;
  }

  function update(dt, elapsed, nightFactor, cameraPos, cameraQuat = null) {
    const t = Number.isFinite(elapsed) ? elapsed : 0;
    const nf = Math.max(0, Math.min(1, Number(nightFactor) || 0));

    // Distance-cull sector prop meshes (> 950m hidden unless active)
    for (const [id, entry] of sectorMeshes) {
      if (id === activeSectorId) {
        entry.mesh.visible = true;
        continue;
      }
      if (!cameraPos) {
        entry.mesh.visible = false;
        continue;
      }
      const d = Math.hypot(cameraPos.x - entry.sector.x, cameraPos.z - entry.sector.z);
      entry.mesh.visible = d < 950;
    }

    // Update volumetric burning wreck flames + soft radial red/blue police strobes
    fireMat.uniforms.uTime.value = t;
    fireMat.uniforms.uNightFactor.value = nf;
    for (let i = 0; i < fireAnchors.length; i++) {
      const f = fireAnchors[i];
      const vis = f.sectorId === activeSectorId || (cameraPos && Math.hypot(cameraPos.x - f.x, cameraPos.z - f.z) < 750);
      const flick = 0.92 + 0.16 * Math.sin(t * 9.3 + i * 2.1);
      const sx = vis ? 1.05 * flick : 0.0001;
      const sy = vis ? (1.05 + 0.18 * nf) * flick : 0.0001;
      _pos.set(f.x, f.y - 0.15, f.z);
      _scl.set(sx, sy, sx);
      _mat.compose(_pos, _quat, _scl);
      fireMesh.setMatrixAt(i, _mat);
    }
    fireMesh.instanceMatrix.needsUpdate = true;

    let stIdx = 0;
    for (let i = 0; i < strobeAnchors.length; i++) {
      const st = strobeAnchors[i];
      const vis = st.sectorId === activeSectorId || (cameraPos && Math.hypot(cameraPos.x - st.x, cameraPos.z - st.z) < 750);
      const redOn = Math.sin(t * 11.5 + i) > 0;
      const baseS = vis ? (0.95 + 0.55 * nf) : 0.0001;
      _pos.set(st.x - 1.15, st.y, st.z);
      _scl.setScalar(redOn ? baseS : baseS * 0.22);
      _mat.compose(_pos, _quat, _scl);
      strobeMesh.setMatrixAt(stIdx, _mat);
      _col.setHex(0xff1e2d).multiplyScalar(redOn ? 1.55 : 0.22);
      strobeMesh.setColorAt(stIdx, _col);
      stIdx++;

      _pos.set(st.x + 1.15, st.y, st.z);
      _scl.setScalar(!redOn ? baseS : baseS * 0.22);
      _mat.compose(_pos, _quat, _scl);
      strobeMesh.setMatrixAt(stIdx, _mat);
      _col.setHex(0x1f82ff).multiplyScalar(!redOn ? 1.55 : 0.22);
      strobeMesh.setColorAt(stIdx, _col);
      stIdx++;
    }
    strobeMesh.instanceMatrix.needsUpdate = true;
    if (strobeMesh.instanceColor) strobeMesh.instanceColor.needsUpdate = true;

    // Update rising dark soft-billboard smoke plumes above active burning wrecks (camera-proximity faded)
    let smIdx = 0;
    for (let i = 0; i < fireAnchors.length; i++) {
      const f = fireAnchors[i];
      const vis = f.sectorId === activeSectorId || (cameraPos && Math.hypot(cameraPos.x - f.x, cameraPos.z - f.z) < 700);
      for (let k = 0; k < SMOKE_PER_FIRE; k++) {
        if (!vis) {
          _scl.setScalar(0.0001);
          _pos.set(f.x, -999, f.z);
          _quat.identity();
        } else {
          const ph = ((t * 0.22 + k / SMOKE_PER_FIRE + i * 0.17) % 1.0);
          const drift = ph * 4.8;
          const sx = f.x + drift * 0.65 + Math.sin(t + k) * 0.45;
          const sy = f.y + 1.1 + ph * 13.5;
          const sz = f.z - drift * 0.45;
          const dCam = cameraPos ? Math.hypot(sx - cameraPos.x, sy - cameraPos.y, sz - cameraPos.z) : 99;
          if (dCam < 3.2) {
            _scl.setScalar(0.0001);
            _pos.set(sx, -999, sz);
          } else {
            _pos.set(sx, sy, sz);
            const r = 1.65 + ph * 4.2;
            _scl.set(r, r * 0.92, 1.0);
          }
          if (cameraQuat) _quat.copy(cameraQuat);
          else _quat.identity();
        }
        _mat.compose(_pos, _quat, _scl);
        smokeMesh.setMatrixAt(smIdx++, _mat);
      }
    }
    _quat.identity();
    smokeMesh.instanceMatrix.needsUpdate = true;

    // Animate Harlem 125th St elevated 3-car MTA train strictly ON DECK (y = 25.85m above 25.71m viaduct!)
    const hLoop = ((t * 12.5 + 80) % 240) - 120;
    const tx = harlemPMid[0] + Math.sin(harlemTrackAngle) * hLoop;
    const tz = harlemPMid[1] + Math.cos(harlemTrackAngle) * hLoop;
    trainHarlem.position.set(tx, 25.85, tz);
    trainHarlem.rotation.y = harlemTrackAngle;

    // Animate Manhattan Bridge rail-deck MTA train
    const bFrac = 0.5 + 0.42 * Math.sin(t * 0.085);
    const bx = mbA.x + (mbB.x - mbA.x) * bFrac;
    const bz = mbA.z + (mbB.z - mbA.z) * bFrac;
    const bArch = 24.0 + Math.sin(bFrac * Math.PI) * 18.0;
    trainBridge.position.set(bx, bArch, bz);
  }

  function dispose() {
    for (const entry of sectorMeshes.values()) {
      group.remove(entry.mesh);
      entry.geo.dispose();
    }
    sectorMeshes.clear();
    propMat.dispose();
    fireGeo.dispose();
    fireMat.dispose();
    strobeGeo.dispose();
    strobeMat.dispose();
    strobeTex.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    smokeTex.dispose();
    trainGeo.dispose();
    trainMat.dispose();
  }

  return {
    group,
    sectors: CRISIS_SECTORS,
    getSector,
    getActiveSectorId: () => activeSectorId,
    activateSector,
    getSubwayPortals: () => subwayPortals.filter((p) => p.sectorId === activeSectorId),
    update,
    dispose,
  };
}

export default createCrisisSectorsSystem;
