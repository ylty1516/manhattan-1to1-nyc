/**
 * NYC GTA-5 Complete Gameplay Loop Engine
 * ----------------------------------------------------------------------------
 * Features:
 *  - Player Economy ($25,000 start) with safe localStorage persistence ("nyc_gta5_save_v1")
 *    and resetSave() for QA/testing
 *  - 5 Playable Manhattan Missions ("差事任务") with a single <= 1 DC 3D Glowing Mission Beacon
 *    (strictly visible = false when idle — NEVER used for building click selection!)
 *  - 5 Buyable Cash-Earning Manhattan Properties ("买资产" — Dynasty 8 NYC) ticking live
 *    passive income every 30s + unlocking safehouse fast-travel & free garage car delivery
 *  - Dynamic NYPD 1★–5★ Wanted Star & Heat System with distance/time smooth evasion cooldown
 *    (> 100m from lastCrimePos for 7s) & Phone Bribe clearing
 *  - Spendable Cash Permanent Upgrades (`SHOP_UPGRADES`), Mystery Supply Crates (`SUPPLY_CRATES`),
 *    Quick Ammo Refill (`$500` / `$0` emergency), NYPD Cruiser Bounties (`+$2,500`) & Building Topple Bounties (`+$5,000`)
 *  - Zero per-frame GC allocations inside update(dt, playerPos, isDriving), HDR PSO setWarmup()
 */

import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

export const SAVE_STORAGE_KEY = "nyc_gta5_save_v1";
export const INITIAL_CASH = 25000;
export const PASSIVE_INCOME_INTERVAL_SEC = 30.0;
export const WANTED_EVADE_DIST_M = 100.0;
export const WANTED_EVADE_TIME_SEC = 7.0;
export const DELIVERY_FEE = 1500;
export const AMMO_ARMOR_COST = 2000;
export const QUICK_AMMO_COST = 500;
export const BRIBE_COST = 5000;
export const POLICE_BOUNTY_REWARD = 2500;
export const BUILDING_TOPPLE_BOUNTY_REWARD = 5000;
export const COMBO_WINDOW_SEC = 5.5;
export const PED_LAUNCH_BASE_REWARD = 200;
export const PED_LAUNCH_HOMERUN_BONUS = 100;
export const COMBAT_KILL_BASE_REWARD = 350;
export const COMBAT_KILL_HEAVY_BONUS = 150;

export const SHOP_UPGRADES = Object.freeze([
  Object.freeze({
    id: "mk2_weapons",
    name: "Mk.II 武器精通升级",
    nameEn: "Mk.II Weapon Mastery",
    price: 12000,
    icon: "🔥",
    badge: "+45% 火力",
    accent: "#fb7185",
    description: "+45% 伤害 / +60% 备弹上限 / 爆炸威力提升",
  }),
  Object.freeze({
    id: "nitro_mk2",
    name: "双涡轮氮气增压 Mk.II",
    nameEn: "Twin-Turbo Nitro Mk.II",
    price: 8000,
    icon: "⚡",
    badge: "蓝紫尾焰",
    accent: "#38bdf8",
    description: "+35% 推力 / 2倍回充 / 蓝紫等离子尾焰",
  }),
  Object.freeze({
    id: "armor_mk2",
    name: "重型防弹装甲套件",
    nameEn: "Heavy Ballistic Armor Mk.II",
    price: 6000,
    icon: "🛡️",
    badge: "双倍耐久",
    accent: "#34d399",
    description: "护甲+车身耐久翻倍，购买即回满",
  }),
  Object.freeze({
    id: "vip_garage",
    name: "曼哈顿 VIP 车库特权",
    nameEn: "Manhattan VIP Garage",
    price: 15000,
    icon: "👑",
    badge: "免费召唤",
    accent: "#fbbf24",
    description: "随时全车免费瞬间召唤 + 免费修车",
  }),
]);

export const CSGO_RARITY_TIERS = Object.freeze({
  mil_spec: Object.freeze({ id: "mil_spec", color: "#4b69ff", label: "军规级 · MIL-SPEC", shortLabel: "军规级" }),
  restricted: Object.freeze({ id: "restricted", color: "#8847ff", label: "受限级 · RESTRICTED", shortLabel: "受限级" }),
  classified: Object.freeze({ id: "classified", color: "#d32ce6", label: "保密级 · CLASSIFIED", shortLabel: "保密级" }),
  covert: Object.freeze({ id: "covert", color: "#eb4b4b", label: "隐秘级 · COVERT", shortLabel: "隐秘级" }),
  gold: Object.freeze({ id: "gold", color: "#ffd700", label: "★ 极其罕见 · RARE SPECIAL", shortLabel: "★ 极其罕见" }),
});

const CSGO_REEL_LEN = 52;
const CSGO_WIN_INDEX = 42;

const STREET_REEL_POOLS = Object.freeze({
  mil_spec: Object.freeze([
    { id: "st_ammo", csgoTier: "mil_spec", icon: "🔫", title: "街头弹药补充包" },
    { id: "st_armor", csgoTier: "mil_spec", icon: "🛡️", title: "凯夫拉防弹背心" },
    { id: "st_cash_s", csgoTier: "mil_spec", icon: "💵", title: "街头现金返利" },
  ]),
  restricted: Object.freeze([
    { id: "st_overcharge", csgoTier: "restricted", icon: "🚀", title: "全弹药超载 + RPG/C4" },
    { id: "st_cash_m", csgoTier: "restricted", icon: "💰", title: "曼哈顿现金袋" },
  ]),
  classified: Object.freeze([
    { id: "st_combo", csgoTier: "classified", icon: "⚡", title: "战术重装大礼包" },
    { id: "st_cash_hi", csgoTier: "classified", icon: "💎", title: "中城金库红包" },
  ]),
  covert: Object.freeze([
    { id: "st_voucher", csgoTier: "covert", icon: "🎟️", title: "商城 5 折尊享券" },
    { id: "st_cash_red", csgoTier: "covert", icon: "🔥", title: "隐秘现金大奖" },
  ]),
  gold: Object.freeze([
    { id: "st_gold", csgoTier: "gold", icon: "🏆", title: "街头黑金头奖" },
  ]),
});

const BLACKGOLD_REEL_POOLS = Object.freeze({
  mil_spec: Object.freeze([
    { id: "bg_ammo", csgoTier: "mil_spec", icon: "🔫", title: "战术弹药补给" },
  ]),
  restricted: Object.freeze([
    { id: "bg_armor", csgoTier: "restricted", icon: "🛡️", title: "特勤重型防弹套装" },
  ]),
  classified: Object.freeze([
    { id: "bg_overcharge", csgoTier: "classified", icon: "⚡", title: "全域战术超载大礼包" },
  ]),
  covert: Object.freeze([
    { id: "bg_cash_red", csgoTier: "covert", icon: "🔥", title: "华尔街黑金分红" },
    { id: "bg_voucher", csgoTier: "covert", icon: "🎟️", title: "商城 5 折黑金券" },
  ]),
  gold: Object.freeze([
    { id: "bg_gold_upg", csgoTier: "gold", icon: "👑", title: "永久商城升级直解" },
    { id: "bg_gold_jackpot", csgoTier: "gold", icon: "🏆", title: "曼哈顿黑金传说巨奖" },
  ]),
});

function toCsgoReelCard(entry, keySuffix) {
  const tier = CSGO_RARITY_TIERS[entry.csgoTier] || CSGO_RARITY_TIERS.mil_spec;
  const isSpecial = tier.id === "gold";
  return {
    id: `${entry.id}_${keySuffix}`,
    csgoTier: tier.id,
    csgoColor: tier.color,
    csgoLabel: tier.label,
    icon: entry.icon || "🎁",
    title: entry.title || "神秘奖励",
    reelDisplayTitle: isSpecial ? "★ 极其罕见特殊物品" : entry.title || "神秘奖励",
    reelIcon: isSpecial ? "★" : entry.icon || "🎁",
    isSpecial,
  };
}

function pickReelDecoyTier(crateId) {
  const r = Math.random();
  if (crateId === "crate_street") {
    if (r < 0.56) return "mil_spec";
    if (r < 0.80) return "restricted";
    if (r < 0.92) return "classified";
    if (r < 0.975) return "covert";
    return "gold";
  }
  if (r < 0.34) return "mil_spec";
  if (r < 0.60) return "restricted";
  if (r < 0.78) return "classified";
  if (r < 0.91) return "covert";
  return "gold";
}

export const SUPPLY_CRATES = Object.freeze([
  Object.freeze({
    id: "crate_street",
    name: "街头战术补给箱",
    nameEn: "Street Tactical Crate",
    price: 2500,
    icon: "📦",
    tier: "STREET",
    accent: "#38bdf8",
    badge: "高性价比",
    description: "概率开出 $4,500–$8,000 现金大奖、全弹药超载+额外RPG/C4、重型满甲补给或 5 折商城折扣券！",
  }),
  Object.freeze({
    id: "crate_blackgold",
    name: "曼哈顿黑金豪箱",
    nameEn: "Manhattan Black-Gold Crate",
    price: 10000,
    icon: "🏆",
    tier: "BLACKGOLD",
    accent: "#facc15",
    badge: "传说直解",
    description: "概率开出 $15,000–$30,000 传说巨奖、随机永久商城升级直解，或全域战术超载（满弹满甲+$12,000）！",
  }),
]);

export const VEHICLE_DELIVERY_CATALOG = Object.freeze([
  {
    id: "taxi",
    name: "NYC Yellow Cab",
    nameZh: "纽约黄出租",
    classLabel: "NYC SEDAN",
    accent: "#f6c438",
  },
  {
    id: "police",
    name: "NYPD Interceptor",
    nameZh: "NYPD 警用追击车",
    classLabel: "PURSUIT AWD",
    accent: "#4cc9ff",
  },
  {
    id: "supercar",
    name: "V12 Hypercar",
    nameZh: "意式 V12 超跑",
    classLabel: "HYPER AWD",
    accent: "#ff5c6c",
  },
  {
    id: "porsche",
    name: "Porsche 911 GT3 RS",
    nameZh: "保时捷 911 GT3 RS",
    classLabel: "TRACK RWD",
    accent: "#f59e0b",
  },
  {
    id: "muscle",
    name: "V8 Widebody Muscle",
    nameZh: "美式 V8 肌肉车",
    classLabel: "MUSCLE RWD",
    accent: "#fb7185",
  },
  {
    id: "gwagon",
    name: "Mercedes-AMG G63",
    nameZh: "奔驰 AMG G63",
    classLabel: "LUXURY SUV",
    accent: "#cbd5e1",
  },
]);

function withLocalCoords(def) {
  const local = latLonToLocal(def.lat, def.lon);
  const out = { ...def, x: local.x, z: local.z };
  if (Number.isFinite(def.dropoffLat) && Number.isFinite(def.dropoffLon)) {
    const drop = latLonToLocal(def.dropoffLat, def.dropoffLon);
    out.dropoffX = drop.x;
    out.dropoffZ = drop.z;
  }
  if (Number.isFinite(def.escapeHintLat) && Number.isFinite(def.escapeHintLon)) {
    const esc = latLonToLocal(def.escapeHintLat, def.escapeHintLon);
    out.escapeHintX = esc.x;
    out.escapeHintZ = esc.z;
  }
  return Object.freeze(out);
}

export const MISSIONS_CATALOG = Object.freeze([
  withLocalCoords({
    id: "midtown_demolition",
    title: "中城定点爆破合约",
    titleEn: "Midtown Demolition Contract",
    district: "Fifth Ave & E 44th St",
    districtZh: "第五大道 · 东44街",
    description: "前往第五大道与东44街交口，使用 RPG-7 或 C4 炸毁并推倒一栋建筑。",
    reward: 45000,
    lat: 40.7545,
    lon: -73.9792,
    color: "#ff6b35",
    icon: "💥",
    badge: "爆破合约",
  }),
  withLocalCoords({
    id: "wall_st_heist",
    title: "华尔街运钞突袭",
    titleEn: "Wall Street Bullion Heist",
    district: "Wall St & Broad St",
    districtZh: "华尔街 · 宽街",
    description: "潜入华尔街夺取黄金运钞箱（触发 3★ 通缉），随后撤离 600m 外或摆脱 NYPD 追捕！",
    reward: 75000,
    lat: 40.7069,
    lon: -74.0110,
    escapeHintLat: 40.7130,
    escapeHintLon: -74.0065,
    escapeDistM: 600,
    color: "#fbbf24",
    icon: "💰",
    badge: "高危劫案",
  }),
  withLocalCoords({
    id: "times_sq_boost",
    title: "时代广场极速盗车",
    titleEn: "Times Square Boost",
    district: "Times Square → Chelsea Piers",
    districtZh: "时代广场 → 切尔西码头",
    description: "在时代广场附近抢夺任意车辆，并在 120 秒内极速送达切尔西码头交车点！",
    reward: 35000,
    lat: 40.7580,
    lon: -73.9855,
    dropoffLat: 40.7465,
    dropoffLon: -74.0082,
    timeLimitSec: 120,
    color: "#38bdf8",
    icon: "🚗",
    badge: "极速盗车",
  }),
  withLocalCoords({
    id: "hudson_escape",
    title: "哈德逊河极速甩警",
    titleEn: "Hudson Waterfront Escape",
    district: "Hudson River · West Side Hwy",
    districtZh: "哈德逊河滨 · 西侧高速",
    description: "立即触发 3★ NYPD 追捕！沿哈德逊河岸或曼哈顿大道狂飙，甩掉通缉或极速周旋 35 秒！",
    reward: 55000,
    lat: 40.7575,
    lon: -74.0055,
    outrunRequiredSec: 35,
    color: "#60a5fa",
    icon: "🚓",
    badge: "警匪追逐",
  }),
  withLocalCoords({
    id: "soho_takedown",
    title: "苏豪街区火力清场",
    titleEn: "SoHo District Takedown",
    district: "Greene St & Broome St",
    districtZh: "苏豪区 · 格林街",
    description: "抵达苏豪区格林街与布鲁姆街，在街区内制造 8 次武器命中或爆破打击完成清场！",
    reward: 40000,
    lat: 40.7224,
    lon: -74.0014,
    targetHits: 8,
    color: "#f43f5e",
    icon: "🔫",
    badge: "街头火拼",
  }),
]);

export const PROPERTIES_CATALOG = Object.freeze([
  withLocalCoords({
    id: "soho_loft",
    name: "SoHo 铸铁阁楼",
    nameEn: "SoHo Cast-Iron Loft",
    district: "SoHo · Greene St",
    price: 45000,
    incomePerCycle: 4500,
    lat: 40.7232,
    lon: -74.0005,
    accent: "#f97316",
    icon: "🏢",
  }),
  withLocalCoords({
    id: "chelsea_garage",
    name: "切尔西码头车库",
    nameEn: "Chelsea Piers Garage",
    district: "Chelsea · Pier 60",
    price: 85000,
    incomePerCycle: 9000,
    lat: 40.7465,
    lon: -74.0082,
    accent: "#38bdf8",
    icon: "🔧",
  }),
  withLocalCoords({
    id: "times_sq_penthouse",
    name: "时代广场顶层豪宅",
    nameEn: "Times Square Penthouse",
    district: "Midtown · Broadway",
    price: 180000,
    incomePerCycle: 20000,
    lat: 40.7580,
    lon: -73.9855,
    accent: "#a855f7",
    icon: "🌆",
  }),
  withLocalCoords({
    id: "wall_st_brokerage",
    name: "华尔街金融券商",
    nameEn: "Wall Street Brokerage",
    district: "FiDi · Broad St",
    price: 350000,
    incomePerCycle: 42000,
    lat: 40.7069,
    lon: -74.0110,
    accent: "#fbbf24",
    icon: "🏛️",
  }),
  withLocalCoords({
    id: "fifth_ave_tower",
    name: "第五大道摩天总部",
    nameEn: "Fifth Avenue Tower HQ",
    district: "Midtown · 5th Ave",
    price: 750000,
    incomePerCycle: 95000,
    lat: 40.7615,
    lon: -73.9742,
    accent: "#34d399",
    icon: "🏙️",
  }),
]);

const MISSION_MAP = new Map(MISSIONS_CATALOG.map((m) => [m.id, m]));
const PROPERTY_MAP = new Map(PROPERTIES_CATALOG.map((p) => [p.id, p]));
const VEHICLE_MAP = new Map(VEHICLE_DELIVERY_CATALOG.map((v) => [v.id, v]));
const UPGRADE_MAP = new Map(SHOP_UPGRADES.map((u) => [u.id, u]));
const CRATE_MAP = new Map(SUPPLY_CRATES.map((c) => [c.id, c]));

// Heat thresholds mapped cleanly to 0★..5★
const STAR_HEAT_THRESHOLDS = [0, 10, 28, 52, 78, 96];
const STAR_DEFAULT_HEAT = [0, 16, 36, 62, 84, 100];

const BEACON_HEIGHT = 88.0;

const BEACON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BEACON_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  // vUv.y: 0.0 at street ground, 1.0 at sky top
  float baseFade = smoothstep(0.0, 0.035, vUv.y);
  float topFade = pow(max(0.0, 1.0 - vUv.y), 1.85);
  float coreBeam = baseFade * topFade * 0.42;

  // Rising glowing telemetry bands inside the same single cylinder draw call
  float bandPhase = fract(vUv.y * 5.0 - uTime * 0.72);
  float band = smoothstep(0.0, 0.14, bandPhase) * (1.0 - smoothstep(0.14, 0.46, bandPhase));
  float bands = band * topFade * 0.46;

  // Bright ground target halo band near street level
  float groundRing = exp(-vUv.y * 26.0) * (0.78 + 0.22 * sin(uTime * 5.2));

  // Subtle vertical energy flutes around circumference
  float flutes = 0.84 + 0.16 * sin(vUv.x * 37.69911 + uTime * 2.1);

  float alpha = (coreBeam + bands + groundRing * 0.85) * flutes * uOpacity;
  vec3 col = mix(uColor, vec3(1.0, 0.97, 0.88), clamp(groundRing * 0.55 + band * 0.25, 0.0, 1.0));
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function heatToStars(heat) {
  if (heat >= STAR_HEAT_THRESHOLDS[5]) return 5;
  if (heat >= STAR_HEAT_THRESHOLDS[4]) return 4;
  if (heat >= STAR_HEAT_THRESHOLDS[3]) return 3;
  if (heat >= STAR_HEAT_THRESHOLDS[2]) return 2;
  if (heat >= STAR_HEAT_THRESHOLDS[1]) return 1;
  return 0;
}

function readStorageSafe(storageObj, key) {
  try {
    if (!storageObj || typeof storageObj.getItem !== "function") return null;
    const raw = storageObj.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeStorageSafe(storageObj, key, data) {
  try {
    if (!storageObj || typeof storageObj.setItem !== "function") return false;
    storageObj.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function removeStorageSafe(storageObj, key) {
  try {
    if (!storageObj || typeof storageObj.removeItem !== "function") return false;
    storageObj.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function createMissionBeaconMesh() {
  const geo = new THREE.CylinderGeometry(2.5, 4.4, BEACON_HEIGHT, 24, 1, true);
  const mat = new THREE.ShaderMaterial({
    vertexShader: BEACON_VERT,
    fragmentShader: BEACON_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color("#fbbf24") },
      uTime: { value: 0.0 },
      uOpacity: { value: 0.88 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "GTA_Mission_Beacon";
  mesh.visible = false; // Strictly hidden when no mission active!
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 22;
  return mesh;
}

/**
 * Creates the complete GTA-5 NYC Gameplay Loop Engine.
 *
 * @param {Object} [options]
 * @param {Storage} [options.storage] Optional custom storage (defaults to window.localStorage)
 * @param {(x:number, z:number) => number} [options.sampleTerrainY] Ground height sampler for 3D mission beacon
 * @param {(vehicleId:string, meta:Object) => void} [options.onDeliverVehicle]
 * @param {() => void} [options.onRefillAmmoArmor]
 * @param {(info:Object) => void} [options.onAmmoRefillRequested]
 * @param {(upgradesState:Object) => void} [options.onUpgradesChanged]
 * @param {(reveal:Object) => void} [options.onCrateOpen]
 * @param {(kind:string, meta?:Object) => void} [options.onCrateOrUnlockAudio]
 * @param {() => void} [options.onRestoreBuildings]
 * @param {(stars:number, info:Object) => void} [options.onWantedChange]
 */
export function createGtaGameplay(options = {}) {
  const storage =
    options.storage !== undefined
      ? options.storage
      : typeof globalThis !== "undefined" && globalThis.localStorage
        ? globalThis.localStorage
        : null;

  const sampleTerrainY =
    typeof options.sampleTerrainY === "function"
      ? options.sampleTerrainY
      : typeof options.sampleTerrain === "function"
        ? options.sampleTerrain
        : () => 2.0;

  const hooks = {
    onDeliverVehicle:
      typeof options.onDeliverVehicle === "function" ? options.onDeliverVehicle : null,
    onRefillAmmoArmor:
      typeof options.onRefillAmmoArmor === "function" ? options.onRefillAmmoArmor : null,
    onAmmoRefillRequested:
      typeof options.onAmmoRefillRequested === "function" ? options.onAmmoRefillRequested : null,
    onUpgradesChanged:
      typeof options.onUpgradesChanged === "function" ? options.onUpgradesChanged : null,
    onCrateOpen:
      typeof options.onCrateOpen === "function" ? options.onCrateOpen : null,
    onCrateOrUnlockAudio:
      typeof options.onCrateOrUnlockAudio === "function" ? options.onCrateOrUnlockAudio : null,
    onRestoreBuildings:
      typeof options.onRestoreBuildings === "function" ? options.onRestoreBuildings : null,
    onWantedChange:
      typeof options.onWantedChange === "function" ? options.onWantedChange : null,
    onPositiveFeedback:
      typeof options.onPositiveFeedback === "function" ? options.onPositiveFeedback : null,
  };

  // Single-mesh <= 1 DC Mission Beacon group
  const group = new THREE.Group();
  group.name = "GTA_Gameplay_Root";
  const beaconMesh = createMissionBeaconMesh();
  group.add(beaconMesh);

  // Reusable scratch vector for zero-GC setWarmup()
  const _warmDir = new THREE.Vector3();

  // Persistent Economy & Progression State
  let cash = INITIAL_CASH;
  let ownedProperties = [];
  let completedMissions = [];
  let ownedUpgrades = [];
  let discountVoucher = false;
  let stats = {
    totalEarned: INITIAL_CASH,
    totalSpent: 0,
    missionsCompleted: 0,
    buildingsDestroyed: 0,
    buildingsToppled: 0,
    policeBounties: 0,
    cratesOpened: 0,
    carjacks: 0,
    combatHits: 0,
    eliminations: 0,
    shotsFired: 0,
    passiveIncomeEarned: 0,
  };

  // Passive Income Timer
  let totalIncomePerCycle = 0;
  let incomeCountdownSec = PASSIVE_INCOME_INTERVAL_SEC;

  // Dynamic NYPD Wanted Star State
  let wantedHeat = 0;
  let wantedStars = 0;
  let lastCrimePos = { x: 0, z: 0 };
  let hasCrimePos = false;
  let isEvading = false;
  let evadeTimerSec = 0;
  let evadeStartHeat = 0;
  let lastDischargeCrimeSec = -10;
  let lastMinorDamageCrimeSec = -10;

  // Active Mission Runtime State
  let activeMission = null;

  // Live Player Telemetry Cache (zero allocations)
  let elapsedSec = 0;
  let lastPlayerX = 0;
  let lastPlayerZ = 0;
  let hasPlayerPos = false;
  let lastDestroyedBin = -1;
  let lastDestroyedTime = -10;
  let lastBountyToppledBin = -1;
  let lastBountyToppledTime = -10;
  let isWarmupActive = false;

  // 5.5s Rolling Positive-Feedback Combo Streak Engine (zero per-frame allocations)
  let comboCount = 0;
  let comboTimerSec = 0.0;
  let comboMultiplier = 1.0;
  let comboTierLabel = "";

  function computeComboTier(n) {
    if (n <= 1) return { mult: 1.0, tierLabel: "" };
    if (n === 2) return { mult: 1.25, tierLabel: "连击!" };
    if (n === 3) return { mult: 1.5, tierLabel: "三连击!" };
    if (n <= 5) return { mult: 1.75, tierLabel: "街头霸主!" };
    return { mult: 2.0, tierLabel: "狂暴连击!" };
  }

  function registerComboAction(steps = 1) {
    const inc = Math.max(1, Math.round(Number(steps) || 1));
    if (comboTimerSec <= 0.0) {
      comboCount = 0;
    }
    comboCount += inc;
    comboTimerSec = COMBO_WINDOW_SEC;
    const tier = computeComboTier(comboCount);
    comboMultiplier = tier.mult;
    comboTierLabel = tier.tierLabel;
  }

  function resetCombo() {
    comboCount = 0;
    comboTimerSec = 0.0;
    comboMultiplier = 1.0;
    comboTierLabel = "";
  }

  function emitPositiveFeedback({ kind, label, baseReward, reward, intensity = 0.7, pos = null }) {
    const ev = {
      kind,
      label,
      reward,
      baseReward,
      combo: comboCount,
      multiplier: comboMultiplier,
      tierLabel: comboTierLabel,
      intensity: clamp(Number(intensity) || 0.7, 0.1, 1.5),
      cash,
      pos: pos && Number.isFinite(pos.x) && Number.isFinite(pos.z) ? pos : null,
    };
    if (hooks.onPositiveFeedback) {
      try {
        hooks.onPositiveFeedback(ev);
      } catch {
        // Isolate subscriber errors from gameplay engine
      }
    }
    emit("positive_feedback", ev);
    return ev;
  }

  // Reusable waypoint snapshot object (avoid per-frame allocations)
  const _waypointOut = {
    active: false,
    x: 0,
    z: 0,
    lat: 0,
    lon: 0,
    label: "",
    color: "#fbbf24",
    distM: 0,
    missionId: "",
    phase: "",
  };

  // Event listeners
  const listeners = new Set();

  function emit(type, payload = {}) {
    if (listeners.size === 0) return;
    const evt = { type, ...payload, timestamp: elapsedSec };
    for (const cb of listeners) {
      try {
        cb(evt);
      } catch {
        // Isolate subscriber errors from simulation loop
      }
    }
  }

  function recomputePassiveIncome() {
    let sum = 0;
    for (let i = 0; i < ownedProperties.length; i++) {
      const p = PROPERTY_MAP.get(ownedProperties[i]);
      if (p) sum += p.incomePerCycle;
    }
    totalIncomePerCycle = sum;
    if (ownedProperties.length === 0) {
      incomeCountdownSec = PASSIVE_INCOME_INTERVAL_SEC;
    }
  }

  function getUpgradesState() {
    const mk2_weapons = ownedUpgrades.includes("mk2_weapons");
    const nitro_mk2 = ownedUpgrades.includes("nitro_mk2");
    const armor_mk2 = ownedUpgrades.includes("armor_mk2");
    const vip_garage = ownedUpgrades.includes("vip_garage");
    return {
      mk2_weapons,
      nitro_mk2,
      armor_mk2,
      vip_garage,
      ownedUpgrades: ownedUpgrades.slice(),
      weaponDamageMult: mk2_weapons ? 1.45 : 1.0,
      weaponAmmoMult: mk2_weapons ? 1.6 : 1.0,
      explosionMult: mk2_weapons ? 1.35 : 1.0,
      nitroThrustMult: nitro_mk2 ? 1.35 : 1.0,
      nitroRegenMult: nitro_mk2 ? 2.0 : 1.0,
      plasmaNitroFlame: nitro_mk2,
      armorMaxMult: armor_mk2 ? 2.0 : 1.0,
      vehicleDurabilityMult: armor_mk2 ? 2.0 : 1.0,
      freeGarageDelivery: vip_garage || ownedProperties.length > 0,
      freeRepair: vip_garage,
    };
  }

  function saveNow() {
    return writeStorageSafe(storage, SAVE_STORAGE_KEY, {
      v: 1,
      cash: Math.round(cash),
      ownedProperties: ownedProperties.slice(),
      completedMissions: completedMissions.slice(),
      ownedUpgrades: ownedUpgrades.slice(),
      discountVoucher: Boolean(discountVoucher),
      stats: { ...stats },
    });
  }

  function loadFromStorage() {
    const saved = readStorageSafe(storage, SAVE_STORAGE_KEY);
    if (!saved) {
      recomputePassiveIncome();
      return;
    }
    if (Number.isFinite(saved.cash) && saved.cash >= 0) {
      cash = Math.round(saved.cash);
    }
    if (Array.isArray(saved.ownedProperties)) {
      const unique = [];
      for (let i = 0; i < saved.ownedProperties.length; i++) {
        const id = String(saved.ownedProperties[i]);
        if (PROPERTY_MAP.has(id) && !unique.includes(id)) unique.push(id);
      }
      ownedProperties = unique;
    }
    if (Array.isArray(saved.completedMissions)) {
      const uniqueM = [];
      for (let i = 0; i < saved.completedMissions.length; i++) {
        const id = String(saved.completedMissions[i]);
        if (MISSION_MAP.has(id) && !uniqueM.includes(id)) uniqueM.push(id);
      }
      completedMissions = uniqueM;
    }
    if (Array.isArray(saved.ownedUpgrades)) {
      const uniqueU = [];
      for (let i = 0; i < saved.ownedUpgrades.length; i++) {
        const id = String(saved.ownedUpgrades[i]);
        if (UPGRADE_MAP.has(id) && !uniqueU.includes(id)) uniqueU.push(id);
      }
      ownedUpgrades = uniqueU;
    }
    discountVoucher = Boolean(saved.discountVoucher);
    if (saved.stats && typeof saved.stats === "object") {
      for (const k of Object.keys(stats)) {
        if (Number.isFinite(saved.stats[k])) stats[k] = saved.stats[k];
      }
    }
    recomputePassiveIncome();
  }

  function resetSave() {
    removeStorageSafe(storage, SAVE_STORAGE_KEY);
    cash = INITIAL_CASH;
    ownedProperties = [];
    completedMissions = [];
    ownedUpgrades = [];
    discountVoucher = false;
    stats = {
      totalEarned: INITIAL_CASH,
      totalSpent: 0,
      missionsCompleted: 0,
      buildingsDestroyed: 0,
      buildingsToppled: 0,
      policeBounties: 0,
      cratesOpened: 0,
      carjacks: 0,
      combatHits: 0,
      eliminations: 0,
      shotsFired: 0,
      passiveIncomeEarned: 0,
    };
    totalIncomePerCycle = 0;
    incomeCountdownSec = PASSIVE_INCOME_INTERVAL_SEC;
    activeMission = null;
    lastDestroyedBin = -1;
    lastDestroyedTime = elapsedSec - 10.0;
    lastBountyToppledBin = -1;
    lastBountyToppledTime = elapsedSec - 10.0;
    lastDischargeCrimeSec = elapsedSec - 10.0;
    lastMinorDamageCrimeSec = elapsedSec - 10.0;
    resetCombo();
    setWantedLevel(0);
    syncBeaconTransform();
    saveNow();
    if (hooks.onUpgradesChanged) hooks.onUpgradesChanged(getUpgradesState());
    emit("save_reset", { cash });
    return getState();
  }

  // --------------------------------------------------------------------------
  // Economy
  // --------------------------------------------------------------------------

  function addCash(amount, reason = "") {
    const delta = Math.round(Number(amount) || 0);
    if (delta <= 0) return { ok: false, cash, delta: 0 };
    cash += delta;
    stats.totalEarned += delta;
    saveNow();
    emit("cash_changed", { delta, cash, reason });
    return { ok: true, cash, delta, reason };
  }

  function spendCash(amount, reason = "") {
    const cost = Math.round(Number(amount) || 0);
    if (cost <= 0) return { ok: true, cash, delta: 0 };
    if (cash < cost) {
      return { ok: false, reason: "insufficient_funds", cash, needed: cost - cash };
    }
    cash -= cost;
    stats.totalSpent += cost;
    saveNow();
    emit("cash_changed", { delta: -cost, cash, reason });
    return { ok: true, cash, delta: -cost, reason };
  }

  // --------------------------------------------------------------------------
  // Dynamic NYPD 1★–5★ Wanted Star System
  // --------------------------------------------------------------------------

  function applyWantedState(nextHeat, reason = "") {
    const prevStars = wantedStars;
    wantedHeat = clamp(nextHeat, 0, 100);
    wantedStars = heatToStars(wantedHeat);
    if (wantedStars === 0) {
      wantedHeat = 0;
      isEvading = false;
      evadeTimerSec = 0;
      evadeStartHeat = 0;
    }
    if (wantedStars !== prevStars) {
      if (hooks.onWantedChange) {
        hooks.onWantedChange(wantedStars, {
          prevStars,
          wantedHeat,
          isEvading,
          reason,
          lastCrimePos: { x: lastCrimePos.x, z: lastCrimePos.z },
        });
      }
      emit("wanted_changed", {
        stars: wantedStars,
        prevStars,
        wantedHeat,
        isEvading,
        reason,
      });
    }
  }

  function reportCrime(severity = 1, pos = null, reason = "") {
    const reasonKey = String(reason || "").toLowerCase();
    // Phase 13 policy: pedestrian hits & small-arms discharges NEVER trigger wanted stars
    if (
      reasonKey === "ped_combat" ||
      reasonKey === "combat_assault" ||
      reasonKey === "combat_elimination" ||
      reasonKey === "weapon_discharge"
    ) {
      return { wantedStars, wantedHeat };
    }
    // Cap direct heavy-explosive callbacks ("rpg"/"c4") to mild 1★ crime with >= 3.5s cooldown
    // so a single RPG fire + blast event NEVER spikes directly to 3★
    let effSeverity = severity;
    if (reasonKey === "rpg" || reasonKey === "c4") {
      if (elapsedSec - lastDischargeCrimeSec < 3.5) {
        return { wantedStars, wantedHeat };
      }
      lastDischargeCrimeSec = elapsedSec;
      effSeverity = 1;
    }

    const sev = clamp(Math.round(Number(effSeverity) || 1), 1, 5);
    const addMap = [0, 14, 22, 34, 46, 60];
    const minMap = [0, 14, 32, 58, 82, 100];

    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      lastCrimePos.x = pos.x;
      lastCrimePos.z = pos.z;
      hasCrimePos = true;
    } else if (hasPlayerPos) {
      lastCrimePos.x = lastPlayerX;
      lastCrimePos.z = lastPlayerZ;
      hasCrimePos = true;
    }

    isEvading = false;
    evadeTimerSec = 0;
    evadeStartHeat = 0;

    const nextHeat = Math.min(100, Math.max(wantedHeat + addMap[sev], minMap[sev]));
    applyWantedState(nextHeat, reason || `crime_sev_${sev}`);
    return { wantedStars, wantedHeat };
  }

  function setWantedLevel(stars, pos = null, reason = "set_wanted") {
    const s = clamp(Math.round(Number(stars) || 0), 0, 5);
    if (s > 0) {
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
        lastCrimePos.x = pos.x;
        lastCrimePos.z = pos.z;
        hasCrimePos = true;
      } else if (hasPlayerPos) {
        lastCrimePos.x = lastPlayerX;
        lastCrimePos.z = lastPlayerZ;
        hasCrimePos = true;
      }
      isEvading = false;
      evadeTimerSec = 0;
      evadeStartHeat = 0;
    }
    applyWantedState(STAR_DEFAULT_HEAT[s], reason);
    return { wantedStars, wantedHeat };
  }

  // --------------------------------------------------------------------------
  // 3D Mission Beacon Synchronization (<= 1 DC, visible = false when idle)
  // --------------------------------------------------------------------------

  function getCurrentTargetCoords() {
    if (!activeMission) return null;
    const def = MISSION_MAP.get(activeMission.id);
    if (!def) return null;

    if (activeMission.id === "times_sq_boost" && activeMission.phase === "deliver") {
      return {
        x: def.dropoffX,
        z: def.dropoffZ,
        lat: def.dropoffLat,
        lon: def.dropoffLon,
        label: "切尔西码头交车点",
        color: "#34d399",
      };
    }
    if (activeMission.id === "wall_st_heist" && activeMission.phase === "escape") {
      return {
        x: def.escapeHintX,
        z: def.escapeHintZ,
        lat: def.escapeHintLat,
        lon: def.escapeHintLon,
        label: "撤离 600m 安全区",
        color: "#fbbf24",
      };
    }
    return {
      x: def.x,
      z: def.z,
      lat: def.lat,
      lon: def.lon,
      label: def.title,
      color: def.color,
    };
  }

  function syncBeaconTransform() {
    if (isWarmupActive) return;
    const target = getCurrentTargetCoords();
    if (!target) {
      beaconMesh.visible = false;
      return;
    }
    const groundY = Number(sampleTerrainY(target.x, target.z));
    const safeGroundY = Number.isFinite(groundY) ? groundY : 2.0;
    beaconMesh.position.set(target.x, safeGroundY + 0.15 + BEACON_HEIGHT * 0.5, target.z);
    beaconMesh.material.uniforms.uColor.value.set(target.color);
    beaconMesh.material.uniforms.uOpacity.value = 0.88;
    beaconMesh.visible = true;
  }

  // --------------------------------------------------------------------------
  // 5 Playable Manhattan Missions ("差事任务")
  // --------------------------------------------------------------------------

  function buildMissionObjectiveText(m) {
    if (!m) return "";
    const def = MISSION_MAP.get(m.id);
    if (!def) return "";
    const dist = Math.round(m.distM || 0);

    if (m.id === "midtown_demolition") {
      if (m.arrived || dist <= 130) {
        return "使用 RPG-7 / C4 轰击并推倒第五大道目标建筑";
      }
      return `前往第五大道与东44街爆破点 (${dist}m)`;
    }

    if (m.id === "wall_st_heist") {
      if (m.phase === "approach") {
        return `前往华尔街与宽街夺取黄金运钞箱 (${dist}m)`;
      }
      const escaped = Math.round(m.escapeDistCurrent || 0);
      const remain = Math.max(0, 600 - escaped);
      return `携带黄金撤离华尔街 (${escaped}/600m · 距安全区 ${remain}m) 或甩掉通缉`;
    }

    if (m.id === "times_sq_boost") {
      if (m.phase === "hijack") {
        return `前往时代广场抢夺任意车辆 (${dist}m · 按 F 抢车)`;
      }
      const sec = Math.max(0, Math.ceil(m.timeLeftSec));
      return `限时 ${sec}s 将车辆送达切尔西码头交车点 (${dist}m)`;
    }

    if (m.id === "hudson_escape") {
      const done = Math.min(m.outrunRequiredSec, Math.floor(m.outrunElapsedSec));
      return `甩掉 3★ NYPD 通缉或沿哈德逊河极速周旋 (${done}/${m.outrunRequiredSec}s)`;
    }

    if (m.id === "soho_takedown") {
      if (!m.arrived && dist > 220 && m.progress === 0) {
        return `前往苏豪区格林街与布鲁姆街清场 (${dist}m)`;
      }
      return `在苏豪街区制造武器命中 / 爆破 (${m.progress}/${m.targetCount})`;
    }

    return def.description;
  }

  function completeActiveMission() {
    if (!activeMission) return;
    const def = MISSION_MAP.get(activeMission.id);
    const finished = activeMission;
    activeMission = null;
    syncBeaconTransform();

    if (!def) return;
    if (!completedMissions.includes(def.id)) {
      completedMissions.push(def.id);
    }
    stats.missionsCompleted += 1;
    addCash(def.reward, `mission:${def.id}`);

    // Cleanly celebrate completion on Hudson Escape by dropping heat if still chased
    if (def.id === "hudson_escape" && wantedStars > 0) {
      setWantedLevel(0, null, "hudson_escape_complete");
    }

    emit("mission_passed", {
      missionId: def.id,
      title: def.title,
      titleEn: def.titleEn,
      reward: def.reward,
      cash,
      elapsedSec: elapsedSec - finished.startedAt,
    });
  }

  function failActiveMission(reason = "任务失败") {
    if (!activeMission) return;
    const def = MISSION_MAP.get(activeMission.id);
    const id = activeMission.id;
    activeMission = null;
    syncBeaconTransform();

    emit("mission_failed", {
      missionId: id,
      title: def ? def.title : id,
      reason,
    });
  }

  function startMission(id) {
    const def = MISSION_MAP.get(String(id));
    if (!def) {
      return { ok: false, reason: "unknown_mission" };
    }

    const base = {
      id: def.id,
      title: def.title,
      titleEn: def.titleEn,
      reward: def.reward,
      color: def.color,
      icon: def.icon,
      startedAt: elapsedSec,
      elapsedSec: 0,
      phase: "approach",
      arrived: false,
      progress: 0,
      targetCount: def.targetHits || 1,
      timeLimitSec: def.timeLimitSec || 0,
      timeLeftSec: def.timeLimitSec || 0,
      outrunRequiredSec: def.outrunRequiredSec || 0,
      outrunElapsedSec: 0,
      escapeDistCurrent: 0,
      distM: hasPlayerPos ? Math.hypot(def.x - lastPlayerX, def.z - lastPlayerZ) : 0,
      objectiveText: "",
    };

    if (def.id === "times_sq_boost") {
      base.phase = "hijack";
    } else if (def.id === "hudson_escape") {
      base.phase = "escape";
      base.arrived = true;
    } else if (def.id === "soho_takedown") {
      base.phase = "takedown";
    } else if (def.id === "midtown_demolition") {
      base.phase = "demolish";
    }

    activeMission = base;
    activeMission.objectiveText = buildMissionObjectiveText(activeMission);

    // Hudson Escape triggers immediate 3★ NYPD pursuit
    if (def.id === "hudson_escape") {
      const crimePos = hasPlayerPos
        ? { x: lastPlayerX, z: lastPlayerZ }
        : { x: def.x, z: def.z };
      setWantedLevel(Math.max(wantedStars, 3), crimePos, "hudson_escape_start");
    }

    syncBeaconTransform();
    emit("mission_started", {
      mission: getActiveMissionSnapshot(),
      waypoint: { ...getActiveWaypoint() },
    });
    return { ok: true, mission: getActiveMissionSnapshot() };
  }

  function cancelMission() {
    if (!activeMission) return { ok: false, reason: "no_active_mission" };
    const prevId = activeMission.id;
    const def = MISSION_MAP.get(prevId);
    activeMission = null;
    syncBeaconTransform();
    emit("mission_cancelled", {
      missionId: prevId,
      title: def ? def.title : prevId,
    });
    return { ok: true, missionId: prevId };
  }

  function getActiveWaypoint() {
    const target = getCurrentTargetCoords();
    if (!target || !activeMission) {
      _waypointOut.active = false;
      _waypointOut.x = 0;
      _waypointOut.z = 0;
      _waypointOut.lat = 0;
      _waypointOut.lon = 0;
      _waypointOut.label = "";
      _waypointOut.color = "#fbbf24";
      _waypointOut.distM = 0;
      _waypointOut.missionId = "";
      _waypointOut.phase = "";
      return _waypointOut;
    }
    const dist = hasPlayerPos
      ? Math.hypot(target.x - lastPlayerX, target.z - lastPlayerZ)
      : activeMission.distM || 0;
    _waypointOut.active = true;
    _waypointOut.x = target.x;
    _waypointOut.z = target.z;
    _waypointOut.lat = target.lat;
    _waypointOut.lon = target.lon;
    _waypointOut.label = target.label;
    _waypointOut.color = target.color;
    _waypointOut.distM = dist;
    _waypointOut.missionId = activeMission.id;
    _waypointOut.phase = activeMission.phase;
    return _waypointOut;
  }

  // --------------------------------------------------------------------------
  // 5 Buyable Manhattan Properties ("买资产" — Dynasty 8 NYC)
  // --------------------------------------------------------------------------

  function buyProperty(id) {
    const prop = PROPERTY_MAP.get(String(id));
    if (!prop) return { ok: false, reason: "unknown_property" };
    if (ownedProperties.includes(prop.id)) {
      return { ok: false, reason: "already_owned", property: prop, cash };
    }
    const spend = spendCash(prop.price, `buy_property:${prop.id}`);
    if (!spend.ok) {
      emit("toast", {
        text: `资金不足：还差 $${spend.needed.toLocaleString("en-US")}`,
        tone: "warn",
      });
      return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
    }
    ownedProperties.push(prop.id);
    recomputePassiveIncome();
    saveNow();
    emit("property_bought", {
      property: prop,
      cash,
      ownedProperties: ownedProperties.slice(),
      totalIncomePerCycle,
    });
    return {
      ok: true,
      property: prop,
      cash,
      totalIncomePerCycle,
      ownedCount: ownedProperties.length,
    };
  }

  function hasAnyProperty() {
    return ownedProperties.length > 0;
  }

  function hasUpgrade(id) {
    return ownedUpgrades.includes(String(id));
  }

  function getDeliveryFee() {
    return ownedProperties.length > 0 || ownedUpgrades.includes("vip_garage") ? 0 : DELIVERY_FEE;
  }

  function getPropertyById(id) {
    return PROPERTY_MAP.get(String(id)) || null;
  }

  // --------------------------------------------------------------------------
  // Quick Ammo Refill, Permanent Cash Upgrade Shop, Supply Crates & Bounties
  // --------------------------------------------------------------------------

  function invokeAmmoRefill(meta) {
    if (hooks.onAmmoRefillRequested) {
      hooks.onAmmoRefillRequested(meta);
      return true;
    }
    if (hooks.onRefillAmmoArmor) {
      hooks.onRefillAmmoArmor(meta);
      return true;
    }
    return false;
  }

  function quickRefillAmmo() {
    const emergency = cash < QUICK_AMMO_COST;
    const cost = emergency ? 0 : QUICK_AMMO_COST;
    if (cost > 0) {
      const spend = spendCash(cost, "quick_ammo_refill");
      if (!spend.ok) {
        return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
      }
    }
    const meta = {
      quick: true,
      emergency,
      cost,
      cash,
      overcharge: false,
      freeAmmo: true,
      freeArmor: false,
    };
    const handledByGameplay = invokeAmmoRefill(meta);
    if (hooks.onCrateOrUnlockAudio) {
      hooks.onCrateOrUnlockAudio("ammo", meta);
    }
    const toastText = emergency
      ? "🎒 应急免费补弹已发放！全武器满弹药"
      : `🎒 快速补弹完成 (-$${cost}) · 全武器弹药已补满`;
    emit("ammo_refilled", {
      quick: true,
      emergency,
      cost,
      cash,
      text: toastText,
    });
    return { ok: true, quick: true, emergency, cost, cash, handledByGameplay };
  }

  function buyUpgrade(id) {
    const uid = String(id || "");
    const upgrade = UPGRADE_MAP.get(uid);
    if (!upgrade) return { ok: false, reason: "unknown_upgrade" };
    if (ownedUpgrades.includes(upgrade.id)) {
      emit("toast", { text: `✨ ${upgrade.name} 已永久解锁`, tone: "info" });
      return { ok: false, reason: "already_owned", upgrade, cash };
    }

    const usedVoucher = Boolean(discountVoucher);
    const effPrice = usedVoucher ? Math.round(upgrade.price * 0.5) : upgrade.price;
    const spend = spendCash(effPrice, `buy_upgrade:${upgrade.id}`);
    if (!spend.ok) {
      emit("toast", {
        text: `资金不足：解锁 ${upgrade.name} 还差 $${spend.needed.toLocaleString("en-US")}`,
        tone: "warn",
      });
      return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
    }

    if (usedVoucher) discountVoucher = false;
    ownedUpgrades.push(upgrade.id);
    saveNow();

    const upgradesState = getUpgradesState();
    if (upgrade.id === "armor_mk2") {
      invokeAmmoRefill({
        quick: false,
        emergency: false,
        cost: 0,
        cash,
        freeAmmo: false,
        freeArmor: true,
        fromUpgrade: upgrade.id,
      });
    }
    if (hooks.onUpgradesChanged) {
      hooks.onUpgradesChanged(upgradesState);
    }
    if (hooks.onCrateOrUnlockAudio) {
      hooks.onCrateOrUnlockAudio("unlock", { upgradeId: upgrade.id, upgrade, cost: effPrice });
    }
    emit("upgrade_unlocked", {
      upgradeId: upgrade.id,
      upgrade,
      cost: effPrice,
      usedVoucher,
      cash,
      upgradesState,
    });
    return {
      ok: true,
      upgradeId: upgrade.id,
      upgrade,
      cost: effPrice,
      usedVoucher,
      cash,
      upgradesState,
    };
  }

  function openSupplyCrate(crateId, opts = {}) {
    const cid = String(crateId || "");
    const crate = CRATE_MAP.get(cid);
    if (!crate) return { ok: false, reason: "unknown_crate" };

    const usedVoucher = Boolean(discountVoucher);
    const effPrice = usedVoucher ? Math.round(crate.price * 0.5) : crate.price;
    const spend = spendCash(effPrice, `open_crate:${crate.id}`);
    if (!spend.ok) {
      emit("toast", {
        text: `资金不足：开启 ${crate.name} 还差 $${spend.needed.toLocaleString("en-US")}`,
        tone: "warn",
      });
      return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
    }

    if (usedVoucher) discountVoucher = false;
    stats.cratesOpened += 1;

    const roll = Math.random();
    let csgoTier = "mil_spec";
    let rarity = "RARE";
    let wonId = "reward";
    let wonIcon = "🎁";
    let wonShortTitle = "";
    let rewardTitle = "";
    let rewardDetail = "";
    let cashBonus = 0;
    let freeAmmo = false;
    let freeArmor = false;
    let overchargeAmmo = false;
    let unlockedUpgradeId = null;
    let grantedVoucher = false;

    if (crate.id === "crate_street") {
      // 5-tier CS:GO distribution: mil_spec 36%, restricted 28%, classified 19%, covert 11%, gold 6%
      if (roll < 0.36) {
        csgoTier = "mil_spec";
        rarity = "RARE";
        const sub = Math.random();
        if (sub < 0.34) {
          wonId = "st_ammo";
          wonIcon = "🔫";
          wonShortTitle = "街头弹药补充包";
          freeAmmo = true;
          cashBonus = 1000;
          rewardTitle = "街头弹药补充包";
          rewardDetail = "全武器弹药瞬满，附赠 $1,000 补给津贴";
        } else if (sub < 0.67) {
          wonId = "st_armor";
          wonIcon = "🛡️";
          wonShortTitle = "凯夫拉防弹背心";
          freeArmor = true;
          cashBonus = 1200;
          rewardTitle = "凯夫拉防弹背心";
          rewardDetail = "生命与护甲瞬满，附赠 $1,200 街头返利";
        } else {
          wonId = "st_cash_s";
          wonIcon = "💵";
          wonShortTitle = "街头现金返利";
          cashBonus = 1800 + Math.floor(Math.random() * 7) * 100; // $1,800–$2,400
          rewardTitle = "街头现金返利";
          rewardDetail = `现金 +$${cashBonus.toLocaleString("en-US")} 已直接入账`;
        }
      } else if (roll < 0.64) {
        csgoTier = "restricted";
        rarity = "RARE";
        if (Math.random() < 0.55) {
          wonId = "st_overcharge";
          wonIcon = "🚀";
          wonShortTitle = "全弹药超载 + RPG/C4";
          freeAmmo = true;
          overchargeAmmo = true;
          cashBonus = 1500;
          rewardTitle = "全弹药超载 + 额外 RPG / C4";
          rewardDetail = "全部武器弹药超载装填 + 额外火箭弹/C4，附赠 $1,500 补贴";
        } else {
          wonId = "st_cash_m";
          wonIcon = "💰";
          wonShortTitle = "曼哈顿现金袋";
          cashBonus = 3000 + Math.floor(Math.random() * 13) * 100; // $3,000–$4,200
          rewardTitle = "曼哈顿现金袋";
          rewardDetail = `街头现金 +$${cashBonus.toLocaleString("en-US")} 已入账`;
        }
      } else if (roll < 0.83) {
        csgoTier = "classified";
        rarity = "EPIC";
        if (Math.random() < 0.5) {
          wonId = "st_combo";
          wonIcon = "⚡";
          wonShortTitle = "战术重装大礼包";
          freeAmmo = true;
          freeArmor = true;
          cashBonus = 3500;
          rewardTitle = "战术重装大礼包";
          rewardDetail = "全武器满弹 + 满甲满血 + $3,500 现金奖金！";
        } else {
          wonId = "st_cash_hi";
          wonIcon = "💎";
          wonShortTitle = "中城金库红包";
          cashBonus = 5000 + Math.floor(Math.random() * 19) * 100; // $5,000–$6,800
          rewardTitle = "中城金库红包";
          rewardDetail = `保密级奖金 +$${cashBonus.toLocaleString("en-US")} 已直接入账`;
        }
      } else if (roll < 0.94) {
        csgoTier = "covert";
        rarity = "EPIC";
        if (!discountVoucher && Math.random() < 0.55) {
          wonId = "st_voucher";
          wonIcon = "🎟️";
          wonShortTitle = "商城 5 折尊享券";
          grantedVoucher = true;
          cashBonus = 2000;
          rewardTitle = "曼哈顿商城 5 折尊享券";
          rewardDetail = "下次购买永久升级或开启黑金豪箱直接立减 50%，另赠 $2,000！";
        } else {
          wonId = "st_cash_red";
          wonIcon = "🔥";
          wonShortTitle = "隐秘现金大奖";
          cashBonus = 7500 + Math.floor(Math.random() * 24) * 100; // $7,500–$9,800
          rewardTitle = "隐秘红级现金大奖";
          rewardDetail = `高额现金 +$${cashBonus.toLocaleString("en-US")} 已汇入账户！`;
        }
      } else {
        // Rare ~6% gold jackpot for Street Crate!
        csgoTier = "gold";
        rarity = "LEGENDARY";
        wonId = "st_gold";
        wonIcon = "🏆";
        wonShortTitle = "街头黑金头奖";
        freeAmmo = true;
        freeArmor = true;
        overchargeAmmo = true;
        cashBonus = 15000 + Math.floor(Math.random() * 15) * 500; // $15,000–$22,000
        rewardTitle = "★ 街头黑金头奖";
        rewardDetail = `极其罕见！全域超载满弹满甲 + $${cashBonus.toLocaleString("en-US")} 现金头奖！`;
      }
    } else {
      // crate_blackgold ($10,000)
      // 5-tier CS:GO distribution: mil_spec 14%, restricted 18%, classified 18%, covert 16%, gold 34%
      const unowned = SHOP_UPGRADES.filter((u) => !ownedUpgrades.includes(u.id));
      if (roll < 0.14) {
        csgoTier = "mil_spec";
        rarity = "RARE";
        wonId = "bg_ammo";
        wonIcon = "🔫";
        wonShortTitle = "战术弹药补给";
        freeAmmo = true;
        cashBonus = 6500;
        rewardTitle = "战术弹药补给";
        rewardDetail = "全武器满弹药 + $6,500 现金回馈";
      } else if (roll < 0.32) {
        csgoTier = "restricted";
        rarity = "RARE";
        wonId = "bg_armor";
        wonIcon = "🛡️";
        wonShortTitle = "特勤重型防弹套装";
        freeArmor = true;
        cashBonus = 8500;
        rewardTitle = "特勤重型防弹套装";
        rewardDetail = "生命与护甲瞬满 + $8,500 现金回馈";
      } else if (roll < 0.50) {
        csgoTier = "classified";
        rarity = "EPIC";
        wonId = "bg_overcharge";
        wonIcon = "⚡";
        wonShortTitle = "全域战术超载大礼包";
        freeAmmo = true;
        freeArmor = true;
        overchargeAmmo = true;
        cashBonus = 12000;
        rewardTitle = "全域战术超载大礼包";
        rewardDetail = "全武器超载满弹 + 生命护甲满额 + $12,000 现金回馈！";
      } else if (roll < 0.66) {
        csgoTier = "covert";
        rarity = "EPIC";
        if (!discountVoucher && Math.random() < 0.4) {
          wonId = "bg_voucher";
          wonIcon = "🎟️";
          wonShortTitle = "商城 5 折黑金券";
          grantedVoucher = true;
          cashBonus = 12000;
          rewardTitle = "隐秘红级 · 5 折黑金尊享券";
          rewardDetail = "下次购买永久升级或黑金开箱直接立减 50%，另赠 $12,000！";
        } else {
          wonId = "bg_cash_red";
          wonIcon = "🔥";
          wonShortTitle = "华尔街黑金分红";
          cashBonus = 16000 + Math.floor(Math.random() * 13) * 500; // $16,000–$22,000
          rewardTitle = "隐秘红级 · 华尔街黑金分红";
          rewardDetail = `巨额现金 +$${cashBonus.toLocaleString("en-US")} 已汇入账户！`;
        }
      } else {
        // ~34% Gold tier: permanent upgrade unlock OR $25,000–$35,000 legend jackpot
        csgoTier = "gold";
        rarity = "LEGENDARY";
        if (unowned.length > 0 && Math.random() < 0.62) {
          const picked = unowned[Math.floor(Math.random() * unowned.length)];
          wonId = `bg_upg_${picked.id}`;
          wonIcon = picked.icon || "👑";
          wonShortTitle = picked.name;
          unlockedUpgradeId = picked.id;
          ownedUpgrades.push(picked.id);
          if (picked.id === "armor_mk2") freeArmor = true;
          rewardTitle = `★ 永久升级直解：${picked.name}`;
          rewardDetail = `${picked.description}（原价 $${picked.price.toLocaleString("en-US")}）`;
        } else {
          wonId = "bg_gold_jackpot";
          wonIcon = "🏆";
          wonShortTitle = "曼哈顿黑金传说巨奖";
          cashBonus = 25000 + Math.floor(Math.random() * 21) * 500; // $25,000–$35,000
          rewardTitle = "★ 曼哈顿黑金传说巨奖";
          rewardDetail = `极其罕见！巨额现金 +$${cashBonus.toLocaleString("en-US")} 已汇入账户！`;
        }
      }
    }

    if (grantedVoucher) discountVoucher = true;
    if (cashBonus > 0) {
      addCash(cashBonus, `crate_reward:${crate.id}`);
    }
    if (freeAmmo || freeArmor) {
      invokeAmmoRefill({
        quick: false,
        emergency: false,
        cost: 0,
        cash,
        freeAmmo,
        freeArmor,
        overcharge: overchargeAmmo,
        fromCrate: crate.id,
      });
    }

    saveNow();

    if (unlockedUpgradeId && hooks.onUpgradesChanged) {
      hooks.onUpgradesChanged(getUpgradesState());
    }

    // Build 52-card CS:GO roulette strip with winning card at exact index 42
    const pools = crate.id === "crate_street" ? STREET_REEL_POOLS : BLACKGOLD_REEL_POOLS;
    const reelItems = new Array(CSGO_REEL_LEN);
    for (let i = 0; i < CSGO_REEL_LEN; i++) {
      const decoyTier = pickReelDecoyTier(crate.id);
      const pool = pools[decoyTier] || pools.mil_spec;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      reelItems[i] = toCsgoReelCard(picked, i);
    }

    // Dramatic near-miss Gold ★ or Covert Red teaser adjacent to winIndex on ~55% of non-gold rolls
    if (csgoTier !== "gold" && Math.random() < 0.55) {
      const teaserIdx = Math.random() < 0.5 ? CSGO_WIN_INDEX - 1 : CSGO_WIN_INDEX + 1;
      const teaserTier = Math.random() < 0.65 ? "gold" : "covert";
      const tPool = pools[teaserTier] || pools.gold;
      const tPick = tPool[Math.floor(Math.random() * tPool.length)];
      reelItems[teaserIdx] = toCsgoReelCard(tPick, `teaser_${teaserIdx}`);
    }

    const tierObj = CSGO_RARITY_TIERS[csgoTier] || CSGO_RARITY_TIERS.mil_spec;
    reelItems[CSGO_WIN_INDEX] = toCsgoReelCard(
      { id: wonId, csgoTier: tierObj.id, icon: wonIcon, title: wonShortTitle || rewardTitle },
      `win_${CSGO_WIN_INDEX}`
    );

    const stopOffsetFrac = Math.random() * 0.68 - 0.34;
    const nextCost = discountVoucher ? Math.round(crate.price * 0.5) : crate.price;
    const canReopen = cash >= nextCost;

    const reveal = {
      crateId: crate.id,
      crateName: crate.name,
      rarity,
      rewardTitle,
      rewardDetail,
      cashBonus,
      freeAmmo,
      freeArmor,
      overchargeAmmo,
      unlockedUpgradeId,
      grantedVoucher,
      usedVoucher,
      cost: effPrice,
      cash,
      cratesOpened: stats.cratesOpened,
      // Phase-17 CS:GO Roulette fields
      csgoTier: tierObj.id,
      csgoColor: tierObj.color,
      csgoLabel: tierObj.label,
      itemIcon: wonIcon,
      winIndex: CSGO_WIN_INDEX,
      stopOffsetFrac,
      reelItems,
      nextCost,
      canReopen,
    };

    if (hooks.onCrateOpen) {
      hooks.onCrateOpen(reveal);
    }
    if (opts.deferAudio === false && hooks.onCrateOrUnlockAudio) {
      hooks.onCrateOrUnlockAudio("crate", reveal);
    }
    emit("crate_opened", reveal);
    return { ok: true, ...reveal };
  }

  function awardPedLaunch({ count = 1, intensity = 0.7, speedKmh = 40, pos = null } = {}) {
    const n = Math.max(1, Math.round(Number(count) || 1));
    const spd = Number.isFinite(speedKmh) ? speedKmh : 40;
    const isHomeRun = spd >= 60;
    const baseReward = n * PED_LAUNCH_BASE_REWARD + (isHomeRun ? PED_LAUNCH_HOMERUN_BONUS : 0);
    registerComboAction(n);
    const reward = Math.round(baseReward * comboMultiplier);
    addCash(reward, "ped_launch");
    const label = isHomeRun
      ? n > 1
        ? `全垒打! 撞飞路人 ×${n}`
        : "全垒打! 撞飞路人"
      : n > 1
        ? `撞飞路人 ×${n}`
        : "撞飞路人";
    const ev = emitPositiveFeedback({
      kind: "ped_launch",
      label,
      baseReward,
      reward,
      intensity: clamp(Number(intensity) || 0.7, 0.25, 1.35),
      pos,
    });
    return { ok: true, ...ev };
  }

  function awardCombatKill({ weaponId = "", dismembered = false, pos = null } = {}) {
    const wid = String(weaponId || "").toLowerCase();
    const isHeavy =
      wid === "rpg" ||
      wid === "c4" ||
      wid === "shotgun" ||
      wid === "explosion" ||
      Boolean(dismembered);
    const baseReward = COMBAT_KILL_BASE_REWARD + (isHeavy ? COMBAT_KILL_HEAVY_BONUS : 0);
    registerComboAction(1);
    const reward = Math.round(baseReward * comboMultiplier);
    addCash(reward, "combat_kill");
    const label = dismembered ? "碎裂绝杀!" : isHeavy ? "重火力击杀!" : "街头击杀";
    const ev = emitPositiveFeedback({
      kind: "kill",
      label,
      baseReward,
      reward,
      intensity: isHeavy ? 1.0 : 0.72,
      pos,
    });
    return { ok: true, ...ev };
  }

  function awardPoliceBounty(info = {}) {
    const baseReward =
      info && Number.isFinite(info.amount) && info.amount > 0
        ? Math.round(info.amount)
        : POLICE_BOUNTY_REWARD;
    registerComboAction(1);
    const reward = Math.round(baseReward * comboMultiplier);
    stats.policeBounties += 1;
    addCash(reward, "police_bounty");
    if (hooks.onCrateOrUnlockAudio) {
      hooks.onCrateOrUnlockAudio("bounty", { kind: "police", reward, baseReward, combo: comboCount, multiplier: comboMultiplier, info });
    }
    emit("police_bounty", {
      reward,
      baseReward,
      combo: comboCount,
      multiplier: comboMultiplier,
      tierLabel: comboTierLabel,
      cash,
      policeBounties: stats.policeBounties,
      label: `警车起飞击毁! +$${reward.toLocaleString("en-US")}`,
      info,
    });
    emitPositiveFeedback({
      kind: "police_launch",
      label: "警车起飞击毁!",
      baseReward,
      reward,
      intensity: 1.1,
      pos: info && info.pos ? info.pos : null,
    });
    return {
      ok: true,
      reward,
      baseReward,
      combo: comboCount,
      multiplier: comboMultiplier,
      tierLabel: comboTierLabel,
      cash,
      policeBounties: stats.policeBounties,
    };
  }

  function reportBuildingToppled(info = {}) {
    const bin = info && info.bin != null ? info.bin : null;
    if (bin != null && bin === lastBountyToppledBin && elapsedSec - lastBountyToppledTime <= 10.0) {
      return {
        ok: false,
        reason: "duplicate_bin",
        reward: 0,
        cash,
        buildingsToppled: stats.buildingsToppled,
      };
    }
    if (bin != null) {
      lastBountyToppledBin = bin;
      lastBountyToppledTime = elapsedSec;
    }
    const baseReward =
      info && Number.isFinite(info.amount) && info.amount > 0
        ? Math.round(info.amount)
        : BUILDING_TOPPLE_BOUNTY_REWARD;
    registerComboAction(1);
    const reward = Math.round(baseReward * comboMultiplier);
    stats.buildingsToppled += 1;
    addCash(reward, "building_toppled");
    if (hooks.onCrateOrUnlockAudio) {
      hooks.onCrateOrUnlockAudio("bounty", { kind: "building", reward, baseReward, combo: comboCount, multiplier: comboMultiplier, info });
    }
    emit("building_toppled_bounty", {
      reward,
      baseReward,
      combo: comboCount,
      multiplier: comboMultiplier,
      tierLabel: comboTierLabel,
      cash,
      buildingsToppled: stats.buildingsToppled,
      label: `拦腰爆楼! +$${reward.toLocaleString("en-US")}`,
      info,
    });
    emitPositiveFeedback({
      kind: "building_topple",
      label: "拦腰爆楼!",
      baseReward,
      reward,
      intensity: 1.25,
      pos: info && info.pos ? info.pos : null,
    });
    return {
      ok: true,
      reward,
      baseReward,
      combo: comboCount,
      multiplier: comboMultiplier,
      tierLabel: comboTierLabel,
      cash,
      buildingsToppled: stats.buildingsToppled,
    };
  }

  function getShopState() {
    return {
      cash,
      upgrades: SHOP_UPGRADES,
      ownedUpgrades: ownedUpgrades.slice(),
      upgradesState: getUpgradesState(),
      crates: SUPPLY_CRATES,
      discountVoucher,
      cratesOpened: stats.cratesOpened,
      policeBounties: stats.policeBounties,
      buildingsToppled: stats.buildingsToppled,
    };
  }

  // --------------------------------------------------------------------------
  // Smartphone Services (Mechanic Delivery, Ammu-Nation, Police Bribe, Restore)
  // --------------------------------------------------------------------------

  function requestVehicleDelivery(vehicleId) {
    const raw = String(vehicleId || "taxi").toLowerCase();
    const normId =
      raw === "sports"
        ? "supercar"
        : raw === "suv"
          ? "gwagon"
          : raw === "nypd"
            ? "police"
            : raw;
    const vehicle = VEHICLE_MAP.get(normId);
    if (!vehicle) return { ok: false, reason: "unknown_vehicle" };

    const fee = getDeliveryFee();
    if (fee > 0) {
      const spend = spendCash(fee, `deliver_vehicle:${normId}`);
      if (!spend.ok) {
        emit("toast", {
          text: `送车需 $${fee.toLocaleString("en-US")}（购置房产后永久免费）`,
          tone: "warn",
        });
        return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
      }
    }

    const handledByGameplay = Boolean(hooks.onDeliverVehicle);
    if (hooks.onDeliverVehicle) {
      hooks.onDeliverVehicle(normId, { vehicle, fee, cash });
    }
    emit("vehicle_delivered", { vehicleId: normId, vehicle, fee, cash });
    return { ok: true, vehicleId: normId, vehicle, fee, cash, handledByGameplay };
  }

  function buyAmmoAndArmor() {
    const spend = spendCash(AMMO_ARMOR_COST, "ammu_refill");
    if (!spend.ok) {
      emit("toast", {
        text: `补给需 $${AMMO_ARMOR_COST.toLocaleString("en-US")}，当前资金不足`,
        tone: "warn",
      });
      return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
    }
    const handledByGameplay = Boolean(hooks.onRefillAmmoArmor);
    if (hooks.onRefillAmmoArmor) hooks.onRefillAmmoArmor();
    emit("ammo_refilled", { cost: AMMO_ARMOR_COST, cash });
    return { ok: true, cost: AMMO_ARMOR_COST, cash, handledByGameplay };
  }

  function bribePolice() {
    if (wantedStars <= 0) {
      emit("toast", { text: "当前无 NYPD 通缉，无需贿赂", tone: "info" });
      return { ok: false, reason: "not_wanted", cash };
    }
    const spend = spendCash(BRIBE_COST, "police_bribe");
    if (!spend.ok) {
      emit("toast", {
        text: `贿赂 NYPD 需 $${BRIBE_COST.toLocaleString("en-US")}，当前资金不足`,
        tone: "warn",
      });
      return { ok: false, reason: "insufficient_funds", needed: spend.needed, cash };
    }
    setWantedLevel(0, null, "police_bribe");
    emit("bribe_success", { cost: BRIBE_COST, cash });
    return { ok: true, cost: BRIBE_COST, cash };
  }

  function requestRestoreBuildings() {
    const handledByGameplay = Boolean(hooks.onRestoreBuildings);
    if (hooks.onRestoreBuildings) hooks.onRestoreBuildings();
    emit("buildings_restored", { free: true });
    return { ok: true, handledByGameplay };
  }

  // --------------------------------------------------------------------------
  // World Action Hooks (Destruction, Carjack, Combat, Weapons)
  // --------------------------------------------------------------------------

  function isNearTarget(pos, targetX, targetZ, radius) {
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      if (Math.hypot(pos.x - targetX, pos.z - targetZ) <= radius) return true;
    }
    if (hasPlayerPos) {
      if (Math.hypot(lastPlayerX - targetX, lastPlayerZ - targetZ) <= radius) return true;
    }
    return false;
  }

  function advanceSoHoTakedown(pos, amount = 1) {
    if (!activeMission || activeMission.id !== "soho_takedown") return;
    const def = MISSION_MAP.get("soho_takedown");
    if (!def) return;
    if (!isNearTarget(pos, def.x, def.z, 260)) return;
    activeMission.arrived = true;
    activeMission.progress = Math.min(activeMission.targetCount, activeMission.progress + amount);
    activeMission.objectiveText = buildMissionObjectiveText(activeMission);
    emit("mission_progress", {
      missionId: activeMission.id,
      progress: activeMission.progress,
      targetCount: activeMission.targetCount,
    });
    if (activeMission.progress >= activeMission.targetCount) {
      completeActiveMission();
    }
  }

  function notifyBuildingDestroyed(bin, pos = null, stage = "collapsed") {
    const st = stage ? String(stage).toLowerCase() : "collapsed";
    const isMajorCollapse =
      st === "toppling" || st === "collapsed" || st === "destroyed" || st === "complete";

    if (isMajorCollapse) {
      // Deduplicate rapid toppling -> collapsed pair on the exact same BIN (up to 10s topple duration)
      // Phase 13: major collapse reports severity 2 (2★), scaling gradually to 3–5★ on multi-building rampages;
      // localized breaches (stage === "damaged") NEVER trigger wanted stars!
      const isNewBuilding =
        bin == null || bin !== lastDestroyedBin || elapsedSec - lastDestroyedTime > 10.0;
      if (isNewBuilding) {
        stats.buildingsDestroyed += 1;
        if (bin != null) {
          lastDestroyedBin = bin;
          lastDestroyedTime = elapsedSec;
        }
        saveNow();
        reportCrime(2, pos, "building_demolition");
      }
    }

    // Mission #1: Midtown Demolition
    if (activeMission && activeMission.id === "midtown_demolition") {
      const def = MISSION_MAP.get("midtown_demolition");
      if (def && isNearTarget(pos, def.x, def.z, 340)) {
        activeMission.arrived = true;
        if (isMajorCollapse) {
          completeActiveMission();
          return;
        }
        activeMission.objectiveText = "建筑外墙已破损！继续用 RPG-7 / C4 轰击底部使其倒塌";
      }
    }

    // Mission #5: SoHo Takedown also tracks building blasts
    advanceSoHoTakedown(pos, isMajorCollapse ? 2 : 1);
  }

  function notifyCarjack(pos = null, vehicleSpecId = "") {
    stats.carjacks += 1;
    // Phase 13: civilian carjacking triggers 0 stars; ONLY hijacking an NYPD cruiser triggers 2★!
    const specId = String(vehicleSpecId || "").toLowerCase();
    if (specId === "police" || specId === "nypd") {
      reportCrime(2, pos, "police_carjack");
    }

    // Mission #3: Times Square Boost — Phase 0 hijack near Times Square
    if (activeMission && activeMission.id === "times_sq_boost" && activeMission.phase === "hijack") {
      const def = MISSION_MAP.get("times_sq_boost");
      if (def && isNearTarget(pos, def.x, def.z, 280)) {
        activeMission.phase = "deliver";
        activeMission.arrived = true;
        activeMission.timeLeftSec = def.timeLimitSec;
        activeMission.objectiveText = buildMissionObjectiveText(activeMission);
        syncBeaconTransform();
        emit("mission_phase", {
          missionId: activeMission.id,
          phase: "deliver",
          text: "🚗 盗车成功！120 秒内极速开往切尔西码头交车点！",
          vehicleSpecId,
        });
      }
    }
  }

  function notifyCombatHit(pos = null, killed = false, weaponId = "") {
    stats.combatHits += 1;
    if (killed) stats.eliminations += 1;
    // Phase 13: hitting/bumping/shooting pedestrians NEVER triggers wanted stars!
    advanceSoHoTakedown(pos, 1);
  }

  function notifyWeaponFire(pos = null, weaponId = "") {
    const wid = String(weaponId || "").toLowerCase();
    stats.shotsFired += 1;

    // Phase 13: small arms (fists/pistol/rifle/shotgun) NEVER trigger wanted stars;
    // heavy explosives (rpg/c4) report mild 1★ crime with >= 3.5s cooldown (1 RPG = 1★ max!).
    if (wid === "rpg" || wid === "c4") {
      if (elapsedSec - lastDischargeCrimeSec >= 3.5) {
        lastDischargeCrimeSec = elapsedSec;
        reportCrime(1, pos, `heavy_weapon_${wid}`);
      }
    }

    advanceSoHoTakedown(pos, 1);
  }

  // --------------------------------------------------------------------------
  // Frame Update Loop (Zero Per-Frame GC Allocations)
  // --------------------------------------------------------------------------

  function update(dt, playerPos = null, isDriving = false) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1.0) : 0;
    elapsedSec += safeDt;

    let moveDist = 0;
    if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      if (hasPlayerPos) {
        moveDist = Math.hypot(playerPos.x - lastPlayerX, playerPos.z - lastPlayerZ);
      }
      lastPlayerX = playerPos.x;
      lastPlayerZ = playerPos.z;
      hasPlayerPos = true;
    }

    // 1. Animate 3D Mission Beacon shader uniform (zero allocations)
    if (beaconMesh.visible) {
      beaconMesh.material.uniforms.uTime.value = elapsedSec;
    }

    // 1b. Rolling 5.5s Positive-Feedback Combo Window
    if (comboCount > 0 && safeDt > 0) {
      comboTimerSec = Math.max(0.0, comboTimerSec - safeDt);
      if (comboTimerSec <= 0.0) {
        resetCombo();
      }
    }

    // 2. Passive Real Estate Income Cycle (every 30s)
    if (ownedProperties.length > 0 && totalIncomePerCycle > 0 && safeDt > 0) {
      incomeCountdownSec -= safeDt;
      while (incomeCountdownSec <= 0) {
        incomeCountdownSec += PASSIVE_INCOME_INTERVAL_SEC;
        stats.passiveIncomeEarned += totalIncomePerCycle;
        addCash(totalIncomePerCycle, "property_income");
        emit("property_income", {
          amount: totalIncomePerCycle,
          ownedCount: ownedProperties.length,
          cash,
        });
      }
    }

    // 3. Dynamic NYPD Wanted Star Smooth Cooldown (>= 100m from lastCrimePos for 7s)
    if (wantedStars > 0 && safeDt > 0) {
      const distCrime =
        hasPlayerPos && hasCrimePos
          ? Math.hypot(lastPlayerX - lastCrimePos.x, lastPlayerZ - lastCrimePos.z)
          : 0;

      if (distCrime >= WANTED_EVADE_DIST_M) {
        if (!isEvading) {
          isEvading = true;
          evadeStartHeat = Math.max(wantedHeat, STAR_DEFAULT_HEAT[wantedStars]);
        }
        evadeTimerSec += safeDt;
        const remainFrac = clamp(1.0 - evadeTimerSec / WANTED_EVADE_TIME_SEC, 0, 1);
        const cooledHeat =
          evadeTimerSec >= WANTED_EVADE_TIME_SEC - 1e-4 ? 0 : evadeStartHeat * remainFrac;
        applyWantedState(cooledHeat, "wanted_evaded");
      } else {
        isEvading = false;
        evadeTimerSec = Math.max(0, evadeTimerSec - safeDt * 1.5);
      }
    }

    // 4. Active Mission State Machine
    if (activeMission && safeDt >= 0) {
      const m = activeMission;
      const def = MISSION_MAP.get(m.id);
      m.elapsedSec += safeDt;

      if (def) {
        const target = getCurrentTargetCoords();
        if (target && hasPlayerPos) {
          m.distM = Math.hypot(target.x - lastPlayerX, target.z - lastPlayerZ);
        }

        if (m.id === "midtown_demolition") {
          if (hasPlayerPos && m.distM <= 125) {
            m.arrived = true;
          }
        } else if (m.id === "wall_st_heist") {
          if (m.phase === "approach") {
            if (hasPlayerPos && Math.hypot(def.x - lastPlayerX, def.z - lastPlayerZ) <= 38) {
              m.phase = "escape";
              m.arrived = true;
              m.escapeDistCurrent = 0;
              setWantedLevel(Math.max(wantedStars, 3), { x: def.x, z: def.z }, "wall_st_heist_grab");
              syncBeaconTransform();
              emit("mission_phase", {
                missionId: m.id,
                phase: "escape",
                text: "💰 夺得黄金运钞箱！触发 3★ 通缉 — 撤离 600m 外或甩掉 NYPD！",
              });
            }
          } else if (m.phase === "escape") {
            const distFromVault = hasPlayerPos
              ? Math.hypot(lastPlayerX - def.x, lastPlayerZ - def.z)
              : 0;
            m.escapeDistCurrent = distFromVault;
            if (distFromVault >= def.escapeDistM || wantedStars === 0) {
              completeActiveMission();
              return;
            }
          }
        } else if (m.id === "times_sq_boost") {
          if (m.phase === "hijack") {
            // Also allow driving directly into Times Square target zone with a vehicle
            if (isDriving && hasPlayerPos && Math.hypot(def.x - lastPlayerX, def.z - lastPlayerZ) <= 36) {
              m.phase = "deliver";
              m.arrived = true;
              m.timeLeftSec = def.timeLimitSec;
              syncBeaconTransform();
              emit("mission_phase", {
                missionId: m.id,
                phase: "deliver",
                text: "🚗 锁定车辆！120 秒内极速驶往切尔西码头交车点！",
              });
            }
          } else if (m.phase === "deliver") {
            m.timeLeftSec = Math.max(0, m.timeLeftSec - safeDt);
            const dropDist = hasPlayerPos
              ? Math.hypot(def.dropoffX - lastPlayerX, def.dropoffZ - lastPlayerZ)
              : Infinity;
            if (dropDist <= (isDriving ? 44 : 30)) {
              completeActiveMission();
              return;
            }
            if (m.timeLeftSec <= 0) {
              failActiveMission("交车超时（超过 120 秒）");
              return;
            }
          }
        } else if (m.id === "hudson_escape") {
          // Path A: Shook off all wanted stars (via evasion or bribe)
          if (wantedStars === 0 && m.elapsedSec > 0.25) {
            completeActiveMission();
            return;
          }
          // Path B: Outrun pursuit for 35s while driving or moving briskly
          const speedMps = safeDt > 1e-4 ? moveDist / safeDt : 0;
          if (isDriving || speedMps >= 5.5) {
            m.outrunElapsedSec += safeDt;
            if (m.outrunElapsedSec >= m.outrunRequiredSec) {
              completeActiveMission();
              return;
            }
          }
        } else if (m.id === "soho_takedown") {
          if (hasPlayerPos && Math.hypot(def.x - lastPlayerX, def.z - lastPlayerZ) <= 220) {
            m.arrived = true;
          }
        }

        m.objectiveText = buildMissionObjectiveText(m);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Boot HDR PSO Pre-Warm (Zero Cold Hitch on First Mission Start)
  // --------------------------------------------------------------------------

  function setWarmup(active, camera = null) {
    const on = Boolean(active);
    isWarmupActive = on;
    if (on) {
      let wx = 0;
      let wy = 12;
      let wz = -18;
      if (camera && camera.position) {
        if (typeof camera.getWorldDirection === "function") {
          camera.getWorldDirection(_warmDir);
        } else {
          _warmDir.set(0, 0, -1);
        }
        wx = camera.position.x + _warmDir.x * 18.0;
        wy = camera.position.y + _warmDir.y * 18.0;
        wz = camera.position.z + _warmDir.z * 18.0;
      }
      beaconMesh.position.set(wx, wy, wz);
      beaconMesh.material.uniforms.uOpacity.value = 0.004;
      beaconMesh.visible = true;
    } else {
      syncBeaconTransform();
    }
  }

  // --------------------------------------------------------------------------
  // Snapshots, Subscriptions & Disposal
  // --------------------------------------------------------------------------

  function getActiveMissionSnapshot() {
    if (!activeMission) return null;
    return {
      id: activeMission.id,
      title: activeMission.title,
      titleEn: activeMission.titleEn,
      reward: activeMission.reward,
      color: activeMission.color,
      icon: activeMission.icon,
      phase: activeMission.phase,
      arrived: activeMission.arrived,
      progress: activeMission.progress,
      targetCount: activeMission.targetCount,
      timeLimitSec: activeMission.timeLimitSec,
      timeLeftSec: activeMission.timeLeftSec,
      outrunRequiredSec: activeMission.outrunRequiredSec,
      outrunElapsedSec: activeMission.outrunElapsedSec,
      escapeDistCurrent: activeMission.escapeDistCurrent,
      distM: activeMission.distM,
      objectiveText: activeMission.objectiveText,
    };
  }

  function getState() {
    return {
      cash,
      wantedStars,
      wantedHeat,
      isEvading,
      evadeProgress01: wantedStars > 0 ? clamp(evadeTimerSec / WANTED_EVADE_TIME_SEC, 0, 1) : 0,
      activeMission: getActiveMissionSnapshot(),
      ownedProperties: ownedProperties.slice(),
      ownedUpgrades: ownedUpgrades.slice(),
      upgradesState: getUpgradesState(),
      discountVoucher,
      cratesOpened: stats.cratesOpened,
      policeBounties: stats.policeBounties,
      buildingsToppled: stats.buildingsToppled,
      combo: comboCount,
      comboTimer01: comboCount > 0 ? clamp(comboTimerSec / COMBO_WINDOW_SEC, 0, 1) : 0,
      comboMultiplier,
      comboTierLabel,
      totalIncomePerCycle,
      incomeCountdownSec,
      completedMissions: completedMissions.slice(),
      stats: { ...stats },
    };
  }

  function getStats() {
    return {
      drawCalls: beaconMesh.visible ? 1 : 0,
      activeMissionId: activeMission ? activeMission.id : null,
      ownedPropertyCount: ownedProperties.length,
      ownedUpgradeCount: ownedUpgrades.length,
      cratesOpened: stats.cratesOpened,
      policeBounties: stats.policeBounties,
      buildingsToppled: stats.buildingsToppled,
      combo: comboCount,
      comboMultiplier,
      cash,
      wantedStars,
      totalIncomePerCycle,
    };
  }

  function onEvent(cb) {
    if (typeof cb !== "function") return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function dispose() {
    listeners.clear();
    beaconMesh.visible = false;
    if (beaconMesh.geometry) beaconMesh.geometry.dispose();
    if (beaconMesh.material) beaconMesh.material.dispose();
  }

  // Initialize from localStorage on boot
  loadFromStorage();
  syncBeaconTransform();

  return {
    group,
    // Economy
    addCash,
    spendCash,
    saveNow,
    resetSave,
    // Missions
    getMissionsCatalog: () => MISSIONS_CATALOG,
    startMission,
    cancelMission,
    getActiveWaypoint,
    // Properties
    getPropertiesCatalog: () => PROPERTIES_CATALOG,
    buyProperty,
    hasAnyProperty,
    getDeliveryFee,
    getPropertyById,
    // Shop, Upgrades, Supply Crates & Bounties
    getShopUpgradesCatalog: () => SHOP_UPGRADES,
    getSupplyCratesCatalog: () => SUPPLY_CRATES,
    hasUpgrade,
    getUpgradesState,
    quickRefillAmmo,
    buyUpgrade,
    openSupplyCrate,
    awardPedLaunch,
    awardCombatKill,
    awardPoliceBounty,
    reportBuildingToppled,
    getShopState,
    // Smartphone Services
    getVehicleDeliveryCatalog: () => VEHICLE_DELIVERY_CATALOG,
    requestVehicleDelivery,
    buyAmmoAndArmor,
    bribePolice,
    requestRestoreBuildings,
    // Wanted System
    reportCrime,
    setWantedLevel,
    // World Action Hooks
    notifyBuildingDestroyed,
    notifyCarjack,
    notifyCombatHit,
    notifyWeaponFire,
    // Loop, State & Lifecycle
    update,
    getState,
    getStats,
    onEvent,
    setWarmup,
    dispose,
  };
}

export default createGtaGameplay;
