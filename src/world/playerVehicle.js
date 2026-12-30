import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";
import {
  buildProceduralVehicleRig,
  loadTripoVehicleRig,
  parseTripoVehicleBuffer,
  disposeVehicleRig,
} from "./vehicleRigLoader.js";

/**
 * 1:1 GTA-6/7 Playable Manhattan 3D Vehicle Controller
 * ----------------------------------------------------------------------------
 * Features:
 *  - Curated 6-Car Showroom Tripo Studio HD PBR GLB Fleet (w/ instant sculpted lofted
 *    procedural fallback & zero-stutter async GLB hot-swap into true 4-wheel THREE.Bone rig):
 *      1. 'taxi'     — NYC Yellow Cab (Crown Victoria · City Sedan)          [Digit1]
 *      2. 'police'   — NYPD Interceptor Utility (Explorer Pursuit SUV)       [Digit2]
 *      3. 'supercar' — Italian V12 Hypercar (Aventador SVJ, alias 'sports')  [Digit3]
 *      4. 'porsche'  — German Flat-6 Track Icon (911 GT3 RS)                 [Digit4]
 *      5. 'muscle'   — American Widebody V8 Muscle (Challenger SRT Hellcat)  [Digit5]
 *      6. 'gwagon'   — Luxury Icon SUV (Mercedes-AMG G63, alias 'suv')       [Digit6]
 *  - Pacejka-Inspired Nonlinear Tire Physics (AWD/RWD drivetrains, progressive controllable
 *    drift slip angle, gentle counter-steer assist, per-car 6-speed gear ratios & torque curves)
 *  - Independent 4-Corner Vertical Wheel Suspension Travel driven by 4-corner road/curb/viaduct
 *    heights + body squat/dive/roll, animating true FL/FR/RL/RR THREE.Bone hierarchy!
 *  - Heated Glowing Brake Rotors, Dual/Quad Exhaust Backfire Blue-Orange Flames, Active Aero Wings,
 *    NYPD Multi-Pattern Linear LED Bar, Glowing NYC TAXI Medallion, & Street Headlight Uniform State
 *  - Chassis Integrity (`health01`, 0..1, resets on `R`), Dynamic Camera Shake Impulse,
 *    & Mass-Weighted `collideWorldProps(carState)` Hook for GTA World Destruction (`worldPhysics.js`)
 *  - Full 3D multi-level grounding (terrain, +16cm sidewalks, elevated viaducts, 5 NYC bridges
 *    preserving Brooklyn Bridge twin roadways |lz| in [4.5, 12.7] & real Manhattan Bridge centerline)
 *  - Solid zero-clipping 25m spatial hash collision + soft radial billboard tire smoke & skidmarks
 *  - ZERO per-frame GC allocations inside step(dt)!
 */

// ============================================================================
// 1. CONSTANTS, 6-CAR SHOWROOM SPECS & FALLBACK MANHATTAN GEOGRAPHY
// ============================================================================

const ROAD_SURFACE_OFFSET = 0.28;
const FIXED_DT = 1.0 / 120.0;
const MAX_FRAME_DT = 0.05;
const MAX_FIXED_SUBSTEPS = 5;
const CELL_SIZE = 25.0;
const INV_CELL_SIZE = 1.0 / CELL_SIZE;
const GEO_CELL_SIZE = 50.0;
const INV_GEO_CELL_SIZE = 1.0 / GEO_CELL_SIZE;
const TRAFFIC_CELL_SIZE = 60.0;
const INV_TRAFFIC_CELL_SIZE = 1.0 / TRAFFIC_CELL_SIZE;

// Manhattan Commissioners' Grid (28.9 deg East of True North)
const GRID_RAD = (28.9 * Math.PI) / 180;
const GRID_COS = Math.cos(GRID_RAD);
const GRID_SIN = Math.sin(GRID_RAD);

const CAMERA_MODES = ["chase", "hood", "cockpit", "topdown"];
const CAMERA_LABELS = {
  chase: "GTA 追尾视角",
  hood: "引擎盖视角",
  cockpit: "驾驶舱视角",
  topdown: "经典俯视角",
};

export const VEHICLE_ORDER = Object.freeze([
  "taxi",
  "police",
  "supercar",
  "porsche",
  "muscle",
  "gwagon",
]);

const VEHICLE_ALIASES = Object.freeze({
  sports: "supercar",
  suv: "gwagon",
  nypd: "police",
  cop: "police",
  cab: "taxi",
  sedan: "taxi",
  coupe: "porsche",
  van: "gwagon",
  truck: "gwagon",
  bus: "gwagon",
});

export const VEHICLE_SPECS = {
  taxi: {
    id: "taxi",
    hotkey: "1",
    label: "NYC 黄色出租车",
    labelEn: "NYC Yellow Cab",
    subtitle: "Crown Victoria · NYC Medallion",
    classLabel: "CITY SEDAN",
    accent: "#f7b801",
    modelUrl: "/models/vehicles/taxi.glb",
    drivetrain: "RWD",
    length: 4.88,
    width: 1.94,
    height: 1.52,
    wheelRadius: 0.35,
    wheelWidth: 0.24,
    wheelBase: 2.86,
    trackHalf: 0.87,
    halfLen: 2.44,
    halfWidth: 0.97,
    mass: 1680,
    topSpeed: 50.0,       // 180 km/h (~112 mph)
    reverseSpeed: 14.0,
    accel: 13.8,
    torquePeak: 1.14,
    brakeDecel: 27.5,
    coastDrag: 0.40,
    aeroDrag: 0.0044,
    gearRatios: [0.0, 0.17, 0.32, 0.49, 0.67, 0.85, 1.16],
    maxSteerLow: 0.60,
    maxSteerHigh: 0.17,
    steerRate: 7.8,
    pacejkaB: 7.2,
    pacejkaC: 1.48,
    pacejkaD: 11.4,
    pacejkaE: 0.35,
    driftGripScale: 0.30,
    driftYawBoost: 1.48,
    counterSteerAssist: 0.56,
    oversteerBias: 0.18,
    maxLatG: 12.2,
    boostAccelMult: 1.38,
    boostSpeedMult: 1.24,
    suspStiffPitch: 42.0,
    suspDampPitch: 9.4,
    suspStiffRoll: 38.0,
    suspDampRoll: 8.8,
    pitchScale: 0.0044,
    rollScale: 0.0064,
    chaseDist: 6.65,
    chaseHeight: 2.45,
    hoodPos: [0.0, 1.34, 0.52],
    cockpitPos: [0.0, 1.10, 1.92],
    headlightY: 0.72,
    headlightZ: 2.38,
    headlightX: 0.68,
    exhaustLayout: "dual-rear",
    exhaustY: 0.30,
    hasSiren: false,
    hasActiveWing: false,
    ratingSpeed: 56,
    ratingAccel: 58,
    ratingHandling: 70,
    ratingMass: 64,
  },
  police: {
    id: "police",
    hotkey: "2",
    label: "NYPD 警用拦截车",
    labelEn: "NYPD Interceptor Utility",
    subtitle: "Ford Explorer · NYPD Pursuit",
    classLabel: "PURSUIT SUV",
    accent: "#38bdf8",
    modelUrl: "/models/vehicles/police.glb",
    drivetrain: "AWD",
    length: 5.05,
    width: 2.00,
    height: 1.78,
    wheelRadius: 0.38,
    wheelWidth: 0.26,
    wheelBase: 3.02,
    trackHalf: 0.90,
    halfLen: 2.525,
    halfWidth: 1.00,
    mass: 2180,
    topSpeed: 63.3,       // 228 km/h (~142 mph)
    reverseSpeed: 15.0,
    accel: 16.8,
    torquePeak: 1.18,
    brakeDecel: 30.5,
    coastDrag: 0.39,
    aeroDrag: 0.0045,
    gearRatios: [0.0, 0.16, 0.31, 0.48, 0.66, 0.84, 1.16],
    maxSteerLow: 0.58,
    maxSteerHigh: 0.16,
    steerRate: 8.2,
    pacejkaB: 7.8,
    pacejkaC: 1.50,
    pacejkaD: 12.6,
    pacejkaE: 0.32,
    driftGripScale: 0.34,
    driftYawBoost: 1.46,
    counterSteerAssist: 0.64,
    oversteerBias: 0.12,
    maxLatG: 13.5,
    boostAccelMult: 1.42,
    boostSpeedMult: 1.24,
    suspStiffPitch: 48.0,
    suspDampPitch: 10.4,
    suspStiffRoll: 46.0,
    suspDampRoll: 9.8,
    pitchScale: 0.0040,
    rollScale: 0.0056,
    chaseDist: 7.05,
    chaseHeight: 2.62,
    hoodPos: [0.0, 1.54, 0.56],
    cockpitPos: [0.0, 1.28, 2.05],
    headlightY: 0.84,
    headlightZ: 2.46,
    headlightX: 0.72,
    exhaustLayout: "dual-rear",
    exhaustY: 0.34,
    hasSiren: true,
    hasActiveWing: false,
    ratingSpeed: 74,
    ratingAccel: 75,
    ratingHandling: 78,
    ratingMass: 84,
  },
  supercar: {
    id: "supercar",
    hotkey: "3",
    label: "意大利 V12 超跑",
    labelEn: "Italian V12 Hypercar",
    subtitle: "Aventador SVJ · V12 AWD",
    classLabel: "HYPERCAR",
    accent: "#ff5a1f",
    modelUrl: "/models/vehicles/supercar.glb",
    drivetrain: "AWD",
    length: 4.94,
    width: 2.10,
    height: 1.14,
    wheelRadius: 0.35,
    wheelWidth: 0.31,
    wheelBase: 2.74,
    trackHalf: 0.95,
    halfLen: 2.47,
    halfWidth: 1.05,
    mass: 1525,
    topSpeed: 93.9,       // 338 km/h (~210 mph)
    reverseSpeed: 18.0,
    accel: 23.6,
    torquePeak: 1.24,
    brakeDecel: 37.5,
    coastDrag: 0.34,
    aeroDrag: 0.0031,
    gearRatios: [0.0, 0.19, 0.34, 0.50, 0.67, 0.84, 1.18],
    maxSteerLow: 0.54,
    maxSteerHigh: 0.135,
    steerRate: 9.6,
    pacejkaB: 9.2,
    pacejkaC: 1.56,
    pacejkaD: 15.6,
    pacejkaE: 0.25,
    driftGripScale: 0.34,
    driftYawBoost: 1.55,
    counterSteerAssist: 0.62,
    oversteerBias: 0.22,
    maxLatG: 15.8,
    boostAccelMult: 1.44,
    boostSpeedMult: 1.20,
    suspStiffPitch: 70.0,
    suspDampPitch: 13.0,
    suspStiffRoll: 68.0,
    suspDampRoll: 12.6,
    pitchScale: 0.0024,
    rollScale: 0.0034,
    chaseDist: 6.50,
    chaseHeight: 2.12,
    hoodPos: [0.0, 1.04, 0.42],
    cockpitPos: [0.0, 0.86, 1.88],
    headlightY: 0.56,
    headlightZ: 2.38,
    headlightX: 0.74,
    exhaustLayout: "quad-center",
    exhaustY: 0.46,
    hasSiren: false,
    hasActiveWing: true,
    ratingSpeed: 99,
    ratingAccel: 98,
    ratingHandling: 94,
    ratingMass: 54,
  },
  porsche: {
    id: "porsche",
    hotkey: "4",
    label: "保时捷 911 GT3 RS",
    labelEn: "German Flat-6 Track Icon",
    subtitle: "Porsche 911 GT3 RS · Flat-6",
    classLabel: "TRACK GT",
    accent: "#a5f3fc",
    modelUrl: "/models/vehicles/porsche.glb",
    drivetrain: "RWD",
    length: 4.57,
    width: 1.90,
    height: 1.32,
    wheelRadius: 0.35,
    wheelWidth: 0.30,
    wheelBase: 2.46,
    trackHalf: 0.86,
    halfLen: 2.285,
    halfWidth: 0.95,
    mass: 1430,
    topSpeed: 86.7,       // 312 km/h (~194 mph)
    reverseSpeed: 17.0,
    accel: 21.8,
    torquePeak: 1.22,
    brakeDecel: 38.5,
    coastDrag: 0.35,
    aeroDrag: 0.0034,
    gearRatios: [0.0, 0.18, 0.33, 0.49, 0.66, 0.84, 1.18],
    maxSteerLow: 0.57,
    maxSteerHigh: 0.145,
    steerRate: 10.2,
    pacejkaB: 9.8,
    pacejkaC: 1.58,
    pacejkaD: 16.2,
    pacejkaE: 0.22,
    driftGripScale: 0.31,
    driftYawBoost: 1.58,
    counterSteerAssist: 0.60,
    oversteerBias: 0.28,
    maxLatG: 16.2,
    boostAccelMult: 1.42,
    boostSpeedMult: 1.22,
    suspStiffPitch: 74.0,
    suspDampPitch: 13.6,
    suspStiffRoll: 72.0,
    suspDampRoll: 13.0,
    pitchScale: 0.0022,
    rollScale: 0.0030,
    chaseDist: 6.15,
    chaseHeight: 2.18,
    hoodPos: [0.0, 1.14, 0.36],
    cockpitPos: [0.0, 0.94, 1.78],
    headlightY: 0.64,
    headlightZ: 2.18,
    headlightX: 0.68,
    exhaustLayout: "dual-center",
    exhaustY: 0.30,
    hasSiren: false,
    hasActiveWing: true,
    ratingSpeed: 93,
    ratingAccel: 94,
    ratingHandling: 99,
    ratingMass: 48,
  },
  muscle: {
    id: "muscle",
    hotkey: "5",
    label: "美式宽体 V8 肌肉车",
    labelEn: "American Widebody V8 Muscle",
    subtitle: "Challenger SRT Hellcat · V8",
    classLabel: "MUSCLE V8",
    accent: "#f43f5e",
    modelUrl: "/models/vehicles/muscle.glb",
    drivetrain: "RWD",
    length: 5.02,
    width: 1.99,
    height: 1.46,
    wheelRadius: 0.36,
    wheelWidth: 0.30,
    wheelBase: 2.95,
    trackHalf: 0.89,
    halfLen: 2.51,
    halfWidth: 0.995,
    mass: 2015,
    topSpeed: 84.7,       // 305 km/h (~190 mph)
    reverseSpeed: 15.5,
    accel: 20.6,
    torquePeak: 1.32,     // Huge low-end supercharged Hellcat torque!
    brakeDecel: 32.0,
    coastDrag: 0.38,
    aeroDrag: 0.0040,
    gearRatios: [0.0, 0.18, 0.33, 0.50, 0.68, 0.86, 1.18],
    maxSteerLow: 0.58,
    maxSteerHigh: 0.155,
    steerRate: 8.4,
    pacejkaB: 7.4,
    pacejkaC: 1.44,
    pacejkaD: 12.2,
    pacejkaE: 0.42,
    driftGripScale: 0.25, // Silky smoky tail-out muscle drifts!
    driftYawBoost: 1.66,
    counterSteerAssist: 0.64,
    oversteerBias: 0.44,
    maxLatG: 13.0,
    boostAccelMult: 1.46,
    boostSpeedMult: 1.22,
    suspStiffPitch: 44.0,
    suspDampPitch: 9.6,
    suspStiffRoll: 42.0,
    suspDampRoll: 9.2,
    pitchScale: 0.0046,
    rollScale: 0.0058,
    chaseDist: 6.85,
    chaseHeight: 2.38,
    hoodPos: [0.0, 1.28, 0.46],
    cockpitPos: [0.0, 1.04, 1.96],
    headlightY: 0.72,
    headlightZ: 2.44,
    headlightX: 0.72,
    exhaustLayout: "quad-split",
    exhaustY: 0.30,
    hasSiren: false,
    hasActiveWing: false,
    ratingSpeed: 91,
    ratingAccel: 92,
    ratingHandling: 76,
    ratingMass: 78,
  },
  gwagon: {
    id: "gwagon",
    hotkey: "6",
    label: "奔驰 AMG G63 大G",
    labelEn: "Luxury Icon SUV",
    subtitle: "Mercedes-AMG G63 · Biturbo V8",
    classLabel: "LUXURY SUV",
    accent: "#cbd5e1",
    modelUrl: "/models/vehicles/gwagon.glb",
    drivetrain: "AWD",
    length: 4.87,
    width: 1.98,
    height: 1.97,
    wheelRadius: 0.41,
    wheelWidth: 0.29,
    wheelBase: 2.89,
    trackHalf: 0.90,
    halfLen: 2.435,
    halfWidth: 0.99,
    mass: 2560,
    topSpeed: 66.7,       // 240 km/h (~149 mph)
    reverseSpeed: 14.0,
    accel: 16.4,
    torquePeak: 1.24,
    brakeDecel: 28.5,
    coastDrag: 0.43,
    aeroDrag: 0.0052,
    gearRatios: [0.0, 0.16, 0.31, 0.48, 0.66, 0.84, 1.16],
    maxSteerLow: 0.56,
    maxSteerHigh: 0.155,
    steerRate: 7.2,
    pacejkaB: 7.1,
    pacejkaC: 1.46,
    pacejkaD: 11.6,
    pacejkaE: 0.36,
    driftGripScale: 0.34,
    driftYawBoost: 1.40,
    counterSteerAssist: 0.65,
    oversteerBias: 0.14,
    maxLatG: 11.8,
    boostAccelMult: 1.38,
    boostSpeedMult: 1.20,
    suspStiffPitch: 34.0,
    suspDampPitch: 8.2,
    suspStiffRoll: 30.0,
    suspDampRoll: 7.8,
    pitchScale: 0.0054,
    rollScale: 0.0080,
    chaseDist: 7.35,
    chaseHeight: 2.85,
    hoodPos: [0.0, 1.70, 0.52],
    cockpitPos: [0.0, 1.42, 2.02],
    headlightY: 0.98,
    headlightZ: 2.38,
    headlightX: 0.74,
    exhaustLayout: "side-dual",
    exhaustY: 0.36,
    hasSiren: false,
    hasActiveWing: false,
    ratingSpeed: 76,
    ratingAccel: 76,
    ratingHandling: 72,
    ratingMass: 98,
  },
};

// Backward-compatible non-enumerable aliases so Object.keys(VEHICLE_SPECS) stays exact length 6!
Object.defineProperty(VEHICLE_SPECS, "sports", {
  value: VEHICLE_SPECS.supercar,
  enumerable: false,
  configurable: true,
});
Object.defineProperty(VEHICLE_SPECS, "suv", {
  value: VEHICLE_SPECS.gwagon,
  enumerable: false,
  configurable: true,
});

// Phase 25 Air-Dropped Military Combat Vehicles (non-enumerable so showroom Object.keys stays 6!)
const MILITARY_VEHICLES = Object.freeze(["tank", "humvee"]);
Object.defineProperty(VEHICLE_SPECS, "tank", {
  value: {
    id: "tank",
    hotkey: "T",
    label: "M1A2 主战坦克",
    labelEn: "M1A2 Abrams",
    subtitle: "120mm HE Cannon · Chobham Armor",
    classLabel: "MBT ARMOR",
    accent: "#f59e0b",
    modelUrl: "",
    drivetrain: "AWD",
    length: 7.4,
    width: 3.4,
    height: 2.45,
    wheelRadius: 0.45,
    wheelWidth: 0.55,
    wheelBase: 4.4,
    trackHalf: 1.48,
    halfLen: 3.7,
    halfWidth: 1.7,
    mass: 55000,
    topSpeed: 21.0,
    reverseSpeed: 9.5,
    accel: 9.2,
    torquePeak: 1.4,
    brakeDecel: 18.0,
    coastDrag: 0.65,
    aeroDrag: 0.008,
    gearRatios: [0.0, 0.25, 0.48, 0.72, 0.92, 1.15],
    maxSteerLow: 0.46,
    maxSteerHigh: 0.22,
    steerRate: 5.0,
    pacejkaB: 9.0,
    pacejkaC: 1.5,
    pacejkaD: 13.0,
    pacejkaE: 0.25,
    driftGripScale: 0.75,
    driftYawBoost: 1.1,
    counterSteerAssist: 0.8,
    oversteerBias: 0.05,
    maxLatG: 9.5,
    boostAccelMult: 1.22,
    boostSpeedMult: 1.15,
    suspStiffPitch: 48.0,
    suspDampPitch: 11.0,
    suspStiffRoll: 46.0,
    suspDampRoll: 10.5,
    pitchScale: 0.003,
    rollScale: 0.004,
    chaseDist: 11.2,
    chaseHeight: 4.5,
    hoodPos: [0.0, 2.38, 1.25],
    cockpitPos: [0.0, 2.66, 1.88],
    headlightY: 1.18,
    headlightZ: 3.45,
    headlightX: 1.12,
    exhaustLayout: "side-dual",
    exhaustY: 1.1,
    hasSiren: false,
    hasActiveWing: false,
    ratingSpeed: 40,
    ratingAccel: 45,
    ratingHandling: 52,
    ratingMass: 100,
  },
  enumerable: false,
  configurable: true,
});
Object.defineProperty(VEHICLE_SPECS, "humvee", {
  value: {
    id: "humvee",
    hotkey: "H",
    label: "M1151 装甲突击车",
    labelEn: "M1151 Humvee",
    subtitle: "Tactical Armored Utility · AWD",
    classLabel: "ARMORED SUV",
    accent: "#84cc16",
    modelUrl: "",
    drivetrain: "AWD",
    length: 4.85,
    width: 2.22,
    height: 1.98,
    wheelRadius: 0.44,
    wheelWidth: 0.34,
    wheelBase: 3.25,
    trackHalf: 0.98,
    halfLen: 2.42,
    halfWidth: 1.11,
    mass: 4800,
    topSpeed: 34.0,
    reverseSpeed: 12.0,
    accel: 12.5,
    torquePeak: 1.2,
    brakeDecel: 24.0,
    coastDrag: 0.45,
    aeroDrag: 0.006,
    gearRatios: [0.0, 0.20, 0.38, 0.56, 0.78, 1.10],
    maxSteerLow: 0.56,
    maxSteerHigh: 0.18,
    steerRate: 6.8,
    pacejkaB: 7.4,
    pacejkaC: 1.48,
    pacejkaD: 11.8,
    pacejkaE: 0.34,
    driftGripScale: 0.42,
    driftYawBoost: 1.25,
    counterSteerAssist: 0.7,
    oversteerBias: 0.12,
    maxLatG: 11.2,
    boostAccelMult: 1.32,
    boostSpeedMult: 1.18,
    suspStiffPitch: 36.0,
    suspDampPitch: 8.8,
    suspStiffRoll: 34.0,
    suspDampRoll: 8.4,
    pitchScale: 0.0046,
    rollScale: 0.0068,
    chaseDist: 7.6,
    chaseHeight: 2.95,
    hoodPos: [0.0, 1.62, 0.72],
    cockpitPos: [0.0, 1.54, 1.68],
    headlightY: 0.98,
    headlightZ: 2.34,
    headlightX: 0.80,
    exhaustLayout: "side-dual",
    exhaustY: 0.42,
    hasSiren: false,
    hasActiveWing: false,
    ratingSpeed: 64,
    ratingAccel: 68,
    ratingHandling: 70,
    ratingMass: 99,
  },
  enumerable: false,
  configurable: true,
});

export function resolveVehicleId(id) {
  if (!id || typeof id !== "string") return "taxi";
  const mapped = VEHICLE_ALIASES[id] || id;
  return Object.prototype.hasOwnProperty.call(VEHICLE_SPECS, mapped) &&
    (VEHICLE_ORDER.includes(mapped) || MILITARY_VEHICLES.includes(mapped))
    ? mapped
    : "taxi";
}

const _CACHED_VEHICLE_CATALOG = Object.freeze(
  VEHICLE_ORDER.map((id) => {
    const s = VEHICLE_SPECS[id];
    return Object.freeze({
      id: s.id,
      name: s.label,
      nameEn: s.labelEn,
      subtitle: s.subtitle,
      classLabel: s.classLabel,
      accent: s.accent,
      hotkey: s.hotkey,
      drivetrain: s.drivetrain,
      specs: Object.freeze({
        speed: s.ratingSpeed,
        accel: s.ratingAccel,
        handling: s.ratingHandling,
        mass: s.ratingMass,
        topSpeedKmh: Math.round(s.topSpeed * 3.6),
        massKg: s.mass,
      }),
      modelUrl: s.modelUrl,
    });
  })
);

export function getVehicleCatalog() {
  return _CACHED_VEHICLE_CATALOG;
}

// Built-in fallback Manhattan road corridors (for reset/spawn when trafficGraph isn't supplied)
const FALLBACK_MANHATTAN_ROADS = [
  { name: "FIFTH AVE", pts: [[40.73142, -73.99698], [40.74840, -73.98456], [40.76440, -73.97290], [40.79814, -73.94831]] },
  { name: "BROADWAY", pts: [[40.70504, -74.01333], [40.71524, -74.00542], [40.73482, -73.99076], [40.75582, -73.98641], [40.76765, -73.98164]] },
  { name: "PARK AVE", pts: [[40.73657, -73.98902], [40.75233, -73.97753], [40.75478, -73.97574], [40.79547, -73.94603]] },
  { name: "AVE OF THE AMERICAS", pts: [[40.72183, -74.00531], [40.74852, -73.98872], [40.76571, -73.97621]] },
  { name: "SEVENTH AVE", pts: [[40.73661, -74.00112], [40.75735, -73.98602], [40.76692, -73.97905]] },
  { name: "EIGHTH AVE", pts: [[40.73756, -74.00483], [40.75917, -73.98839], [40.76769, -73.98215]] },
  { name: "WEST 42ND ST", pts: [[40.74805, -73.96805], [40.75592, -73.98664], [40.76198, -74.00104]] },
  { name: "WEST 34TH ST", pts: [[40.74320, -73.97206], [40.74896, -73.98570], [40.75698, -74.00481]] },
  { name: "WEST 57TH ST", pts: [[40.75721, -73.96028], [40.76512, -73.97885], [40.77151, -73.99421]] },
  { name: "WEST 23RD ST", pts: [[40.73536, -73.97489], [40.74180, -73.99015], [40.74890, -74.00703]] },
  { name: "HENRY HUDSON PKWY", pts: [[40.7480, -74.0094], [40.7720, -73.9945], [40.7854, -73.9844], [40.8180, -73.9612], [40.8510, -73.9468]] },
  { name: "FDR DRIVE", pts: [[40.7030, -74.0105], [40.7115, -73.9785], [40.7380, -73.9735], [40.7565, -73.9610], [40.7860, -73.9430]] },
].map((r) => ({
  name: r.name,
  pts: r.pts.map(([lat, lon]) => latLonToLocal(lat, lon)),
}));

// Exact 5 Iconic NYC Bridge decks (matching src/landmarks/bridges.js) for seamless fallback driving & guardrails
// PRESERVED INVARIANTS:
//  - Brooklyn Bridge twin roadways |lz| in [4.5, 12.7], innerRail 4.35, outerRail 12.85
//  - Manhattan Bridge real centerline (40.7150, -73.9949) -> (40.6983, -73.9857)
const BUILTIN_BRIDGES = [
  {
    name: "BROOKLYN BRIDGE",
    a: latLonToLocal(40.7117, -74.0036),
    b: latLonToLocal(40.7001, -73.9896),
    halfW: 12.85,
    deckTopOffset: 1.08,
    twinLaneMinAbsZ: 4.5,
    twinLaneMaxAbsZ: 12.7,
    innerRailAbsZ: 4.35,
    outerRailAbsZ: 12.85,
    deckY: (lx, len) => 11.0 + 31.5 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  {
    name: "MANHATTAN BRIDGE",
    a: latLonToLocal(40.7150, -73.9949),
    b: latLonToLocal(40.6983, -73.9857),
    halfW: 16.0,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 12.0 + 32.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  {
    name: "WILLIAMSBURG BRIDGE",
    a: latLonToLocal(40.7176, -73.9855),
    b: latLonToLocal(40.7103, -73.9592),
    halfW: 15.2,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 12.0 + 33.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
  {
    name: "QUEENSBORO BRIDGE",
    a: latLonToLocal(40.7606, -73.9633),
    b: latLonToLocal(40.7510, -73.9438),
    halfW: 13.6,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 38.0 + 6.5 * Math.cos((lx / (len * 0.5)) * Math.PI * 0.5),
  },
  {
    name: "GEORGE WASHINGTON BRIDGE",
    a: latLonToLocal(40.8492, -73.9410),
    b: latLonToLocal(40.8535, -73.9648),
    halfW: 16.5,
    deckTopOffset: 0.95,
    deckY: (lx, len) => 56.0 + 11.0 * Math.max(0, 1 - Math.pow(lx / (len * 0.52), 2)),
  },
].map((br) => {
  const dx = br.b.x - br.a.x;
  const dz = br.b.z - br.a.z;
  const length = Math.hypot(dx, dz);
  const ux = dx / length;
  const uz = dz / length;
  const cx = 0.5 * (br.a.x + br.b.x);
  const cz = 0.5 * (br.a.z + br.b.z);
  return {
    name: br.name,
    cx,
    cz,
    ux,
    uz,
    rx: -uz,
    rz: ux,
    length,
    halfL: length * 0.5,
    halfW: br.halfW,
    deckTopOffset: br.deckTopOffset ?? 0.95,
    twinLaneMinAbsZ: br.twinLaneMinAbsZ ?? 0,
    twinLaneMaxAbsZ: br.twinLaneMaxAbsZ ?? br.halfW,
    innerRailAbsZ: br.innerRailAbsZ ?? 0,
    outerRailAbsZ: br.outerRailAbsZ ?? br.halfW,
    deckY: br.deckY,
  };
});

// Accurate Manhattan shoreline fallback polygon for water containment
const MANHATTAN_SHORELINE_POLY = [
  [40.7005, -74.0158],
  [40.7038, -74.0185],
  [40.7155, -74.0165],
  [40.7285, -74.0128],
  [40.7420, -74.0108],
  [40.7560, -74.0068],
  [40.7685, -73.9985],
  [40.7810, -73.9890],
  [40.7935, -73.9795],
  [40.8120, -73.9665],
  [40.8310, -73.9530],
  [40.8515, -73.9475],
  [40.8705, -73.9345],
  [40.8788, -73.9235],
  [40.8735, -73.9108],
  [40.8545, -73.9225],
  [40.8365, -73.9340],
  [40.8195, -73.9338],
  [40.8050, -73.9305],
  [40.7920, -73.9372],
  [40.7775, -73.9422],
  [40.7625, -73.9535],
  [40.7495, -73.9648],
  [40.7365, -73.9722],
  [40.7205, -73.9728],
  [40.7092, -73.9772],
  [40.7068, -73.9990],
  [40.7010, -74.0102],
].map(([lat, lon]) => latLonToLocal(lat, lon));

function cellKey(cx, cz) {
  // Fits strictly within 28-bit positive V8 Smi (< 268,435,456) -> ZERO HeapNumber GC allocations per Map lookup!
  return (cx + 8192) * 16384 + (cz + 8192);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAnglePi(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lookupNeighborhood(x, z) {
  if (z > 2400) return "Financial District";
  if (z > 1300) return x < -550 ? "Tribeca / SoHo" : "Chinatown / LES";
  if (z > 400) return x < -450 ? "Chelsea / West Village" : "East Village / Gramercy";
  if (z > -1500) {
    if (Math.abs(x) < 420 && z > -1050 && z < -480) return "Times Square / Midtown";
    return x < -950 ? "Hudson Yards / Hell's Kitchen" : "Midtown Manhattan";
  }
  if (z > -5400) {
    const gx = x * GRID_COS - z * GRID_SIN;
    if (gx > -260 && gx < 620 && z < -1750 && z > -5250) return "Central Park";
    return x < 400 ? "Upper West Side" : "Upper East Side";
  }
  if (z > -9000) return "Harlem / Morningside Heights";
  return "Washington Heights / Inwood";
}

function addOrdinalSuffix(numStr) {
  const n = parseInt(numStr, 10);
  if (!Number.isFinite(n) || n <= 0) return numStr;
  const mod100 = n % 100;
  const suf =
    mod100 >= 11 && mod100 <= 13
      ? "TH"
      : n % 10 === 1
      ? "ST"
      : n % 10 === 2
      ? "ND"
      : n % 10 === 3
      ? "RD"
      : "TH";
  return `${n}${suf}`;
}

function stripHouseNumber(addr) {
  if (!addr || typeof addr !== "string") return "";
  const cleaned = addr.trim().toUpperCase().replace(/^[0-9]+(?:-[0-9A-Z]+)?[A-Z]?\s+/, "");
  if (cleaned.length < 3 || /^[0-9]+$/.test(cleaned)) return "";
  return cleaned
    .replace(/\bAVENUE\b/g, "AVE")
    .replace(/\bSTREET\b/g, "ST")
    .replace(/\bBOULEVARD\b/g, "BLVD")
    .replace(/\bPARKWAY\b/g, "PKWY")
    .replace(/\bDRIVE\b/g, "DR")
    .replace(/\bPLACE\b/g, "PL")
    .replace(/\bSQUARE\b/g, "SQ")
    .replace(/\b([0-9]{1,3})\s+(ST|AVE)\b/g, (_, n, unit) => `${addOrdinalSuffix(n)} ${unit}`);
}

function estimateManhattanStreetAnalytical(x, z, headingRad) {
  const uEast = x * GRID_COS + z * GRID_SIN;
  const uNorth = x * GRID_SIN - z * GRID_COS;

  const hx = Math.sin(headingRad);
  const hz = Math.cos(headingRad);
  const aveAlign = Math.abs(hx * GRID_SIN - hz * GRID_COS);

  if (z > 2400) {
    return aveAlign > 0.65 ? "BROADWAY" : "WALL ST";
  }
  if (aveAlign >= 0.62) {
    if (uEast < -1300) return z < -1500 ? "HENRY HUDSON PKWY" : "WEST SIDE HWY";
    if (uEast < -1050) return "11TH AVE";
    if (uEast < -780) return "10TH AVE";
    if (uEast < -520) return "9TH AVE";
    if (uEast < -280) return z < -1600 ? "CENTRAL PARK WEST" : "8TH AVE";
    if (uEast < -75) return "7TH AVE";
    if (uEast < 110) return "AVE OF THE AMERICAS";
    if (uEast < 320) return "FIFTH AVE";
    if (uEast < 490) return "MADISON AVE";
    if (uEast < 670) return "PARK AVE";
    if (uEast < 850) return "LEXINGTON AVE";
    if (uEast < 1040) return "3RD AVE";
    if (uEast < 1260) return "2ND AVE";
    if (uEast < 1490) return "1ST AVE";
    return "FDR DRIVE";
  }
  const stNum = Math.round(34 + uNorth / 80.5);
  if (stNum >= 1 && stNum <= 220) {
    const side = uEast >= 220 ? "EAST" : "WEST";
    const mod100 = stNum % 100;
    const suffix =
      mod100 >= 11 && mod100 <= 13
        ? "TH"
        : stNum % 10 === 1
        ? "ST"
        : stNum % 10 === 2
        ? "ND"
        : stNum % 10 === 3
        ? "RD"
        : "TH";
    return `${side} ${stNum}${suffix} ST`;
  }
  return "CANAL ST";
}

// ============================================================================
// 2. PROCEDURAL TEXTURES (Works identically in WebGL2 browser AND Node.js!)
// ============================================================================

function makeCheckerboardTexture() {
  const w = 128;
  const h = 32;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = y < 16 ? 0 : 1;
    for (let x = 0; x < w; x++) {
      const col = Math.floor(x / 16) % 2;
      const isBlack = (row + col) % 2 === 0;
      const idx = (y * w + x) * 4;
      const v = isBlack ? 24 : 244;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = isBlack ? 28 : 238;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

function makeSoftSmokeTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) {
    const ny = ((py + 0.5) / size) * 2.0 - 1.0;
    for (let px = 0; px < size; px++) {
      const nx = ((px + 0.5) / size) * 2.0 - 1.0;
      const r = Math.hypot(nx, ny);
      const ang = Math.atan2(ny, nx);
      const wisp = 0.88 + 0.08 * Math.sin(ang * 3.0 + 0.7) + 0.04 * Math.cos(ang * 5.0 - 1.2);
      const rn = r / wisp;
      const gauss = Math.exp(-rn * rn * 3.9);
      const edgeMask = rn >= 0.96 ? 0.0 : clamp((0.96 - rn) / 0.34, 0.0, 1.0);
      const alpha = clamp(gauss * edgeMask * edgeMask, 0.0, 1.0);
      const shade = 210 + Math.round((1.0 - clamp(rn, 0, 1)) * 32);
      const idx = (py * size + px) * 4;
      data[idx] = shade;
      data[idx + 1] = shade + 2;
      data[idx + 2] = Math.min(255, shade + 6);
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeHeadlightBeamTexture() {
  const w = 16;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  for (let py = 0; py < h; py++) {
    const v = (py + 0.5) / h;
    const along = 1.0 - v;
    const nearFade = clamp(along / 0.10, 0.0, 1.0);
    const farFade = along >= 0.96 ? 0.0 : Math.pow(clamp((0.96 - along) / 0.96, 0.0, 1.0), 2.6);
    const a = nearFade * nearFade * farFade;
    const aByte = Math.round(clamp(a, 0.0, 1.0) * 255);
    for (let px = 0; px < w; px++) {
      const idx = (py * w + px) * 4;
      data[idx] = 255;
      data[idx + 1] = 244;
      data[idx + 2] = 214;
      data[idx + 3] = aByte;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeBadgeTexture(bgHex, fgHex, text, subText = "", w = 256, h = 96) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    try {
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d");
      if (ctx) {
        ctx.fillStyle = bgHex;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = fgHex;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (subText) {
          ctx.font = `900 ${Math.round(h * 0.48)}px "Arial Black", Impact, sans-serif`;
          ctx.fillText(text, w * 0.5, h * 0.38);
          ctx.font = `700 ${Math.round(h * 0.24)}px Arial, sans-serif`;
          ctx.fillText(subText, w * 0.5, h * 0.78);
        } else {
          ctx.font = `900 ${Math.round(h * 0.64)}px "Arial Black", Impact, sans-serif`;
          ctx.fillText(text, w * 0.5, h * 0.54);
        }
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    } catch {
      // Fallback to DataTexture below
    }
  }
  const c = new THREE.Color(bgHex);
  const f = new THREE.Color(fgHex);
  const data = new Uint8Array(64 * 32 * 4);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      const border = y < 4 || y > 27 || x < 4 || x > 59;
      const col = border ? f : c;
      const idx = (y * 64 + x) * 4;
      data[idx] = Math.round(col.r * 255);
      data[idx + 1] = Math.round(col.g * 255);
      data[idx + 2] = Math.round(col.b * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, 64, 32, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 3. ZERO-ALLOCATION POOLED TIRE SMOKE & ASPHALT SKIDMARK RIBBON
// ============================================================================

function createDriftVfx(smokeTex) {
  const group = new THREE.Group();
  group.name = "PlayerVehicle_DriftVFX";

  // Pooled Soft Radial-Gradient Tire-Smoke Billboards (96 puffs, per-instance alpha fade, 0 GC allocations)
  const MAX_SMOKE = 96;
  const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const smokeAlpha = new Float32Array(MAX_SMOKE);
  const smokeAlphaAttr = new THREE.InstancedBufferAttribute(smokeAlpha, 1);
  smokeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute("aSmokeAlpha", smokeAlphaAttr);

  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xe6ebf2,
    map: smokeTex,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  smokeMat.customProgramCacheKey = () => "nyc-tire-smoke-billboard-v2";
  smokeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aSmokeAlpha;
        varying float vSmokeAlpha;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSmokeAlpha = aSmokeAlpha;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vSmokeAlpha;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        diffuseColor.a *= vSmokeAlpha;
        if (diffuseColor.a < 0.004) discard;`
      );
  };

  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 3;
  smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const smokeX = new Float32Array(MAX_SMOKE);
  const smokeY = new Float32Array(MAX_SMOKE);
  const smokeZ = new Float32Array(MAX_SMOKE);
  const smokeVx = new Float32Array(MAX_SMOKE);
  const smokeVy = new Float32Array(MAX_SMOKE);
  const smokeVz = new Float32Array(MAX_SMOKE);
  const smokeRot = new Float32Array(MAX_SMOKE);
  const smokeSpin = new Float32Array(MAX_SMOKE);
  const smokeBaseAlpha = new Float32Array(MAX_SMOKE);
  const smokeAge = new Float32Array(MAX_SMOKE);
  const smokeLife = new Float32Array(MAX_SMOKE);
  let smokeHead = 0;

  const smArr = smokeMesh.instanceMatrix.array;
  for (let i = 0; i < MAX_SMOKE; i++) {
    smokeAge[i] = 999;
    smokeLife[i] = 1;
    smokeAlpha[i] = 0;
    const o = i * 16;
    smArr[o] = 0; smArr[o + 5] = 0; smArr[o + 10] = 0; smArr[o + 15] = 1;
  }
  smokeMesh.instanceMatrix.needsUpdate = true;
  smokeAlphaAttr.needsUpdate = true;
  group.add(smokeMesh);

  // Ring-Buffer Dark Asphalt Skidmark Ribbon (360 quads = 720 tris, 0 allocations)
  const MAX_SKIDS = 360;
  const skidPos = new Float32Array(MAX_SKIDS * 6 * 3);
  const skidCol = new Float32Array(MAX_SKIDS * 6 * 3);
  const skidGeo = new THREE.BufferGeometry();
  const skidPosAttr = new THREE.BufferAttribute(skidPos, 3);
  skidPosAttr.setUsage(THREE.DynamicDrawUsage);
  const skidColAttr = new THREE.BufferAttribute(skidCol, 3);
  skidColAttr.setUsage(THREE.DynamicDrawUsage);
  skidGeo.setAttribute("position", skidPosAttr);
  skidGeo.setAttribute("color", skidColAttr);

  const skidMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const skidMesh = new THREE.Mesh(skidGeo, skidMat);
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 2;
  group.add(skidMesh);

  let skidHead = 0;
  let skidDirty = false;
  let prevLeftValid = false;
  let prevRightValid = false;
  let prevLX = 0, prevLY = 0, prevLZ = 0;
  let prevRX = 0, prevRY = 0, prevRZ = 0;
  let smokeTimer = 0;
  let prng = 0x51a7c3;

  function nextRand() {
    prng ^= prng << 13;
    prng ^= prng >>> 17;
    prng ^= prng << 5;
    return (prng >>> 0) / 4294967296;
  }

  function spawnSmokePuff(x, y, z, vx, vz, intensity) {
    const idx = smokeHead;
    smokeHead = (smokeHead + 1) % MAX_SMOKE;
    smokeX[idx] = x + (nextRand() - 0.5) * 0.24;
    smokeY[idx] = y + 0.16;
    smokeZ[idx] = z + (nextRand() - 0.5) * 0.24;
    smokeVx[idx] = vx * 0.16 + (nextRand() - 0.5) * 1.1;
    smokeVy[idx] = 0.55 + nextRand() * 0.65 + intensity * 0.35;
    smokeVz[idx] = vz * 0.16 + (nextRand() - 0.5) * 1.1;
    smokeRot[idx] = nextRand() * Math.PI * 2.0;
    smokeSpin[idx] = (nextRand() - 0.5) * 1.8;
    smokeBaseAlpha[idx] = clamp(0.26 + intensity * 0.20, 0.18, 0.44);
    smokeAge[idx] = 0;
    smokeLife[idx] = 0.52 + nextRand() * 0.34;
    smokeAlpha[idx] = 0;
  }

  function stampSkidQuad(x0, y0, z0, x1, y1, z1, sideX, sideZ, halfW, shade) {
    const off = skidHead * 18;
    skidHead = (skidHead + 1) % MAX_SKIDS;

    const sx = sideX * halfW;
    const sz = sideZ * halfW;
    const ax = x0 - sx, az = z0 - sz;
    const bx = x0 + sx, bz = z0 + sz;
    const cx = x1 + sx, cz = z1 + sz;
    const dx = x1 - sx, dz = z1 - sz;
    const ay = y0 + 0.035;
    const by = y1 + 0.035;

    skidPos[off] = ax;     skidPos[off + 1] = ay;  skidPos[off + 2] = az;
    skidPos[off + 3] = bx; skidPos[off + 4] = ay;  skidPos[off + 5] = bz;
    skidPos[off + 6] = cx; skidPos[off + 7] = by;  skidPos[off + 8] = cz;
    skidPos[off + 9] = ax;  skidPos[off + 10] = ay; skidPos[off + 11] = az;
    skidPos[off + 12] = cx; skidPos[off + 13] = by; skidPos[off + 14] = cz;
    skidPos[off + 15] = dx; skidPos[off + 16] = by; skidPos[off + 17] = dz;

    const c = 0.05 + (1.0 - shade) * 0.08;
    for (let k = 0; k < 18; k++) skidCol[off + k] = c;
    skidDirty = true;
  }

  function clear() {
    prevLeftValid = false;
    prevRightValid = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      smokeAge[i] = 999;
      smokeAlpha[i] = 0;
      const o = i * 16;
      smArr[o] = 0; smArr[o + 5] = 0; smArr[o + 10] = 0;
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    smokeAlphaAttr.needsUpdate = true;
    skidPos.fill(0);
    skidPosAttr.needsUpdate = true;
  }

  function update(
    dt,
    emitSmoke,
    emitSkids,
    slipIntensity,
    rlX, rlY, rlZ,
    rrX, rrY, rrZ,
    leftX, leftZ,
    vx, vz,
    airborne,
    cam
  ) {
    if (emitSmoke && !airborne && slipIntensity > 0.14) {
      smokeTimer += dt;
      if (smokeTimer >= 0.044) {
        smokeTimer = 0;
        spawnSmokePuff(rlX, rlY, rlZ, vx, vz, slipIntensity);
        spawnSmokePuff(rrX, rrY, rrZ, vx, vz, slipIntensity);
      }
    }

    if (emitSkids && !airborne && slipIntensity > 0.12) {
      const dL = prevLeftValid ? Math.hypot(rlX - prevLX, rlZ - prevLZ) : 999;
      if (prevLeftValid && dL > 0.22 && dL < 4.5) {
        stampSkidQuad(prevLX, prevLY, prevLZ, rlX, rlY, rlZ, leftX, leftZ, 0.145, slipIntensity);
        prevLX = rlX; prevLY = rlY; prevLZ = rlZ;
      } else if (!prevLeftValid || dL >= 4.5) {
        prevLX = rlX; prevLY = rlY; prevLZ = rlZ;
        prevLeftValid = true;
      }

      const dR = prevRightValid ? Math.hypot(rrX - prevRX, rrZ - prevRZ) : 999;
      if (prevRightValid && dR > 0.22 && dR < 4.5) {
        stampSkidQuad(prevRX, prevRY, prevRZ, rrX, rrY, rrZ, leftX, leftZ, 0.145, slipIntensity);
        prevRX = rrX; prevRY = rrY; prevRZ = rrZ;
      } else if (!prevRightValid || dR >= 4.5) {
        prevRX = rrX; prevRY = rrY; prevRZ = rrZ;
        prevRightValid = true;
      }
    } else {
      prevLeftValid = false;
      prevRightValid = false;
    }

    if (skidDirty) {
      skidPosAttr.needsUpdate = true;
      skidColAttr.needsUpdate = true;
      skidDirty = false;
    }

    let rx = 1, ry = 0, rz = 0;
    let ux = 0, uy = 1, uz = 0;
    let fx = 0, fy = 0, fz = 1;
    if (cam && cam.matrixWorld && cam.matrixWorld.elements) {
      const e = cam.matrixWorld.elements;
      rx = e[0]; ry = e[1]; rz = e[2];
      ux = e[4]; uy = e[5]; uz = e[6];
      fx = e[8]; fy = e[9]; fz = e[10];
    }

    let anySmokeMoved = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const age = smokeAge[i];
      const life = smokeLife[i];
      if (age >= life) continue;
      const nextAge = age + dt;
      smokeAge[i] = nextAge;
      const o = i * 16;
      if (nextAge >= life) {
        smArr[o] = 0; smArr[o + 5] = 0; smArr[o + 10] = 0;
        smokeAlpha[i] = 0;
        anySmokeMoved = true;
        continue;
      }
      const u = nextAge / life;
      const drag = Math.max(0, 1.0 - dt * 2.6);
      smokeVx[i] *= drag;
      smokeVz[i] *= drag;
      smokeX[i] += smokeVx[i] * dt;
      smokeY[i] += smokeVy[i] * dt;
      smokeZ[i] += smokeVz[i] * dt;
      smokeRot[i] += smokeSpin[i] * dt;

      const diameter = 0.68 + Math.sqrt(u) * 1.32;
      const fadeIn = u < 0.14 ? u / 0.14 : 1.0;
      const fadeOut = Math.pow(1.0 - u, 1.85);
      smokeAlpha[i] = smokeBaseAlpha[i] * fadeIn * fadeOut;

      const c = Math.cos(smokeRot[i]) * diameter;
      const s = Math.sin(smokeRot[i]) * diameter;
      smArr[o] = rx * c + ux * s;
      smArr[o + 1] = ry * c + uy * s;
      smArr[o + 2] = rz * c + uz * s;
      smArr[o + 3] = 0;
      smArr[o + 4] = -rx * s + ux * c;
      smArr[o + 5] = -ry * s + uy * c;
      smArr[o + 6] = -rz * s + uz * c;
      smArr[o + 7] = 0;
      smArr[o + 8] = fx * diameter;
      smArr[o + 9] = fy * diameter;
      smArr[o + 10] = fz * diameter;
      smArr[o + 11] = 0;
      smArr[o + 12] = smokeX[i];
      smArr[o + 13] = smokeY[i];
      smArr[o + 14] = smokeZ[i];
      smArr[o + 15] = 1;
      anySmokeMoved = true;
    }
    if (anySmokeMoved) {
      smokeMesh.instanceMatrix.needsUpdate = true;
      smokeAlphaAttr.needsUpdate = true;
    }
  }

  function setWarmup(on, wx, wy, wz) {
    if (on) {
      smArr[0] = 0.04; smArr[1] = 0; smArr[2] = 0; smArr[3] = 0;
      smArr[4] = 0; smArr[5] = 0.04; smArr[6] = 0; smArr[7] = 0;
      smArr[8] = 0; smArr[9] = 0; smArr[10] = 0.04; smArr[11] = 0;
      smArr[12] = wx; smArr[13] = wy; smArr[14] = wz; smArr[15] = 1;
      smokeAlpha[0] = 0.25;
      smokeMesh.instanceMatrix.needsUpdate = true;
      smokeAlphaAttr.needsUpdate = true;
      stampSkidQuad(wx - 0.02, wy, wz - 0.02, wx + 0.02, wy, wz + 0.02, 1, 0, 0.02, 0.5);
      skidPosAttr.needsUpdate = true;
      skidColAttr.needsUpdate = true;
      skidDirty = false;
    } else {
      clear();
    }
  }

  function dispose() {
    smokeGeo.dispose();
    smokeMat.dispose();
    skidGeo.dispose();
    skidMat.dispose();
  }

  return { group, update, clear, setWarmup, dispose };
}

// ============================================================================
// 3B. AAA VOLUMETRIC GLSL AFTERBURNER EXHAUST FLAME & POOLED SPARK TRAIL VFX
// ============================================================================

const AFTERBURNER_PLUME_VERT = /* glsl */ `
  attribute vec3 aPipeOrigin;
  attribute vec3 aPipeDir;
  attribute vec2 aFlameUV;
  attribute vec2 aPipeMeta;

  uniform float uTime;
  uniform float uLengthScale;
  uniform float uMode;
  uniform float uMk2;

  varying vec2 vFlameUV;
  varying vec2 vPipeMeta;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  void main() {
    vFlameUV = aFlameUV;
    vPipeMeta = aPipeMeta;

    vec3 rel = position - aPipeOrigin;
    float ax = dot(rel, aPipeDir);
    vec3 rad = rel - aPipeDir * ax;
    float t = clamp(aFlameUV.x, 0.0, 1.0);
    float ph = aPipeMeta.x;

    // Supersonic jet high-frequency acoustic flutter + Mach expansion breathing
    float flutter =
      sin(uTime * 54.0 - t * 14.5 + ph) * 0.060 +
      cos(uTime * 39.0 - t * 9.8 + ph * 1.67) * 0.038;
    float radialSwell = mix(0.88, 1.15, uMode) * (1.0 + 0.16 * uMk2) * (1.0 + flutter * t);

    // Organic lateral micro-whip near trailing plasma tip
    vec3 sideAxis = normalize(cross(vec3(0.0, 1.0, 0.0), aPipeDir));
    float whipX = sin(uTime * 46.0 - t * 11.2 + ph * 2.13) * 0.024 * t * t;
    float whipY = cos(uTime * 41.0 - t * 10.4 + ph * 1.37) * 0.020 * t * t;

    vec3 displaced =
      aPipeOrigin +
      aPipeDir * (ax * uLengthScale) +
      rad * radialSwell +
      sideAxis * whipX +
      vec3(0.0, whipY, 0.0);

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDirW = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const AFTERBURNER_PLUME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uMode;
  uniform float uMk2;
  uniform float uNightBoost;

  varying vec2 vFlameUV;
  varying vec2 vPipeMeta;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  float abHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float abNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = abHash(i);
    float b = abHash(i + vec2(1.0, 0.0));
    float c = abHash(i + vec2(0.0, 1.0));
    float d = abHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float abFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 3; i++) {
      v += amp * abNoise(p);
      p = p * 2.12 + vec2(7.3, 13.7);
      amp *= 0.48;
    }
    return v;
  }

  void main() {
    if (uIntensity <= 0.004) discard;

    float t = clamp(vFlameUV.x, 0.0, 1.0);
    float ph = vPipeMeta.x;
    float isCore = vPipeMeta.y;

    // Fast downstream-scrolling supersonic plasma turbulence (smooth continuous FBM, zero blockiness!)
    float flowSpd = mix(17.0, 27.0, uMode) * (1.0 + 0.18 * uMk2);
    float coordV = isCore > 0.5 ? (vFlameUV.y * 2.4) : (vFlameUV.y * 5.2);
    float turb1 = abFbm(vec2(t * 5.4 - uTime * flowSpd * 0.42, coordV + ph));
    float turb2 = abFbm(vec2(t * 11.5 - uTime * flowSpd * 0.85, coordV * 1.9 - ph * 1.4));
    float turb = turb1 * 0.62 + turb2 * 0.38;

    // Quasi-stationary Mach shock compression diamonds shimmering along the supersonic jet axis
    float dCount = mix(2.8, 4.4, uMode) + uMk2 * 1.1;
    float dJitter = 0.025 * sin(uTime * 48.0 + ph);
    float dCos = max(0.0, cos(((t + dJitter) * dCount - 0.15) * 6.2831853));
    float machDiamonds = pow(dCos, 5.2) * smoothstep(0.015, 0.09, t) * smoothstep(0.86, 0.14, t);
    machDiamonds *= mix(0.32, 1.0, uMode) * (0.88 + 0.16 * sin(uTime * 72.0 + ph * 2.0));

    // Smooth axial nozzle ignition & turbulent flame-licked tip erosion
    float rootFade = smoothstep(0.0, 0.055, t);
    float tipErode = smoothstep(1.0, 0.18, t + (turb - 0.46) * 0.42);
    float nozzleHot = exp(-t * 8.2);

    // Physical plasma palette: Standard Nitro (cobalt-cyan core + orange-amber envelope)
    // vs Nitro Mk.II (white-violet / electric hyper-cyan core + intense hot plasma tail)
    // vs Gearshift Backfire Pop (fierce amber-gold fireball bark + tight blue base)
    vec3 coreBlue = mix(vec3(0.14, 0.64, 1.95), vec3(0.68, 0.34, 2.35), uMk2);
    vec3 diamondWhite = mix(vec3(2.35, 2.48, 2.85), vec3(2.75, 2.22, 3.15), uMk2);
    vec3 outerAmber = mix(vec3(2.10, 0.66, 0.10), vec3(1.85, 0.42, 0.88), uMk2 * 0.28);
    vec3 outerCrimson = vec3(1.20, 0.18, 0.02);

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (isCore < 0.5) {
      // Layer 0: Outer turbulent volumetric plasma sheath — smooth Fresnel silhouette melt!
      float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
      float fresnelSoft = pow(clamp(ndotv, 0.0, 1.0), 1.38);
      float outerEnv = fresnelSoft * rootFade * tipErode * (0.48 + 0.72 * turb);

      float blueZone = smoothstep(0.46, 0.04, t) * mix(0.35, 1.0, uMode);
      vec3 sheathCol = mix(outerCrimson, outerAmber, smoothstep(0.95, 0.12, t) * (0.65 + 0.55 * turb));
      sheathCol = mix(sheathCol, coreBlue * 0.92, blueZone * 0.72);
      sheathCol += diamondWhite * machDiamonds * 0.48 * fresnelSoft;
      sheathCol += diamondWhite * nozzleHot * 0.55;

      col = sheathCol * outerEnv * 0.92;
      alpha = clamp(outerEnv * 0.88, 0.0, 1.0);
    } else {
      // Layer 1: Crossed orthogonal volumetric Mach-diamond core cards — lush depth from all angles!
      float rAbs = abs(vFlameUV.y);
      float coreHalfW = mix(0.66, 0.26, t) * (0.84 + 0.32 * turb);
      float radialCore = exp(-(rAbs * rAbs) / max(0.035, coreHalfW * coreHalfW));
      radialCore *= smoothstep(1.0, 0.76, rAbs);

      // Gentle grazing weight so card cross-edges never pop sharply
      float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
      float cardWeight = 0.32 + 0.68 * pow(clamp(ndotv, 0.0, 1.0), 0.55);

      float coreTip = smoothstep(0.96, 0.10, t + (turb - 0.50) * 0.28);
      float coreMask = radialCore * rootFade * coreTip * cardWeight;

      float diamondNode = machDiamonds * exp(-(rAbs * rAbs) * 11.5);
      float jetBlueMask = smoothstep(0.66, 0.05, t) * mix(0.26, 1.0, uMode);

      vec3 innerCol = mix(outerAmber * 1.08, coreBlue * 1.18, jetBlueMask);
      innerCol = mix(innerCol, diamondWhite, clamp(nozzleHot * 0.88 + diamondNode * 1.25, 0.0, 1.0));
      innerCol += outerAmber * (turb2 * 0.42) * smoothstep(0.15, 0.75, t);

      col = innerCol * (coreMask * 1.18 + diamondNode * 0.85 * cardWeight);
      alpha = clamp((coreMask + diamondNode * 0.75) * 0.95, 0.0, 1.0);
    }

    float gain = uIntensity * uNightBoost * (1.0 + 0.22 * uMk2);
    gl_FragColor = vec4(col * gain, clamp(alpha * uIntensity, 0.0, 1.0));
  }
`;

const EXHAUST_GLOW_VERT = /* glsl */ `
  attribute vec2 aGlowUV;
  attribute float aPipePhase;
  varying vec2 vGlowUV;
  varying float vPipePhase;
  void main() {
    vGlowUV = aGlowUV;
    vPipePhase = aPipePhase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EXHAUST_GLOW_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uMode;
  uniform float uMk2;
  uniform float uNightBoost;

  varying vec2 vGlowUV;
  varying float vPipePhase;

  void main() {
    if (uIntensity <= 0.004) discard;
    float r2 = dot(vGlowUV, vGlowUV);
    if (r2 >= 1.0) discard;
    float r = sqrt(r2);
    float pulse = 0.88 + 0.14 * sin(uTime * 58.0 + vPipePhase);
    float core = exp(-r2 * 7.8);
    float halo = pow(clamp(1.0 - r, 0.0, 1.0), 2.4);

    vec3 nitroCore = mix(vec3(0.55, 0.88, 2.25), vec3(1.15, 0.65, 2.55), uMk2);
    vec3 popCore = vec3(2.15, 0.82, 0.22);
    vec3 baseCol = mix(popCore, nitroCore, uMode);
    vec3 col = mix(baseCol, vec3(2.35, 2.45, 2.75), core * 0.72);

    float mask = (core * 0.95 + halo * 0.52) * pulse;
    float gain = uIntensity * uNightBoost * (0.95 + 0.25 * uMk2);
    gl_FragColor = vec4(col * mask * gain, clamp(mask * uIntensity, 0.0, 1.0));
  }
`;

/**
 * Replaces the legacy static cones inside `rig.extra.boostFlameGroup` with a 2-draw-call
 * AAA volumetric GLSL afterburner (merged multi-layer turbulent plasma plume + Mach shock
 * diamonds + soft additive exhaust port glow halos), strictly preserving every vehicle's
 * calibrated tailpipe alignment across all 6 Tripo GLB & procedural vehicles!
 */
function upgradeRigExhaustVfx(rig, spec) {
  if (!rig || !rig.extra || !rig.extra.boostFlameGroup) return;
  const flameGroup = rig.extra.boostFlameGroup;
  if (rig.extra.afterburner && rig.extra.afterburner.upgraded) return;

  // 1. Read exact per-vehicle calibrated tailpipe sockets from vehicleRigLoader's holders
  const rawTips = [];
  const isSideDual = (spec?.exhaustLayout || "") === "side-dual";
  for (let i = 0; i < flameGroup.children.length; i++) {
    const holder = flameGroup.children[i];
    if (!holder) continue;
    const tx = holder.position.x;
    const ty = holder.position.y;
    const tz = holder.position.z;
    let ry = holder.rotation.y || 0;
    let dx = -Math.sin(ry);
    let dz = -Math.cos(ry);
    // Ensure G63 side-exit exhaust jets strictly fire OUTWARD away from chassis flanks!
    if (isSideDual && Math.abs(tx) > 0.5 && tx * dx < 0) {
      ry = -ry;
      dx = -Math.sin(ry);
      dz = -Math.cos(ry);
    }
    const len = Math.hypot(dx, dz) || 1.0;
    rawTips.push({
      x: tx,
      y: ty,
      z: tz,
      dx: dx / len,
      dy: 0,
      dz: dz / len,
      phase: i * 1.93 + (spec?.id?.charCodeAt(0) || 0) * 0.37,
    });
  }

  // Fallback if rig had no holders
  if (rawTips.length === 0) {
    const minZ = -(spec?.halfLen || 2.4);
    const exY = spec?.exhaustY || 0.32;
    rawTips.push(
      { x: -0.52, y: exY, z: minZ - 0.03, dx: 0, dy: 0, dz: -1, phase: 0.4 },
      { x: 0.52, y: exY, z: minZ - 0.03, dx: 0, dy: 0, dz: -1, phase: 2.3 }
    );
  }

  // 2. Cleanly remove & dispose legacy rigid cones and basic materials
  const disposedGeos = new Set();
  for (let i = flameGroup.children.length - 1; i >= 0; i--) {
    const child = flameGroup.children[i];
    child.traverse((o) => {
      if (o.isMesh && o.geometry && !disposedGeos.has(o.geometry)) {
        disposedGeos.add(o.geometry);
        o.geometry.dispose();
      }
    });
    flameGroup.remove(child);
  }
  if (rig.extra.boostFlameOuterMat && typeof rig.extra.boostFlameOuterMat.dispose === "function") {
    rig.extra.boostFlameOuterMat.dispose();
  }
  if (rig.extra.boostFlameInnerMat && typeof rig.extra.boostFlameInnerMat.dispose === "function") {
    rig.extra.boostFlameInnerMat.dispose();
  }
  rig.extra.boostFlameOuterMat = null;
  rig.extra.boostFlameInnerMat = null;

  // 3. Build ONE merged multi-layer volumetric plume BufferGeometry for ALL tailpipes (1 DC!)
  const layout = spec?.exhaustLayout || "dual-rear";
  const pipeRadiusBase =
    layout === "quad-center" ? 0.068 :
    layout === "quad-split" ? 0.072 :
    layout === "side-dual" ? 0.066 :
    layout === "dual-center" ? 0.078 : 0.076;
  const pipeLenBase =
    layout === "side-dual" ? 0.92 :
    layout === "quad-center" ? 1.24 :
    layout === "dual-center" ? 1.18 : 1.14;

  const positions = [];
  const normals = [];
  const pipeOrigins = [];
  const pipeDirs = [];
  const flameUVs = [];
  const pipeMetas = [];
  const indices = [];

  const RAD_SEGS = 14;
  const AX_SEGS = 10;
  const CARD_SEGS = 8;

  for (let p = 0; p < rawTips.length; p++) {
    const tip = rawTips[p];
    // Orthonormal pipe frame: dir = (dx, 0, dz), right = (-dz, 0, dx), up = (0, 1, 0)
    const rx = -tip.dz;
    const rz = tip.dx;

    // --- Layer 0: Smooth convergent-divergent volumetric nozzle plasma envelope ---
    const shellBaseVert = positions.length / 3;
    for (let j = 0; j <= AX_SEGS; j++) {
      const t = j / AX_SEGS;
      // Convergent-divergent supersonic bell profile (swells smoothly, then organically tapers)
      const swell = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const radScale = (0.76 * (1.0 - t) + 1.18 * swell) * (1.0 - 0.14 * t * t) + 0.06;
      const r = pipeRadiusBase * radScale;
      const axDist = t * pipeLenBase;

      for (let i = 0; i <= RAD_SEGS; i++) {
        const u = i / RAD_SEGS;
        const ang = u * Math.PI * 2.0;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const nx = rx * c;
        const ny = s;
        const nz = rz * c;

        positions.push(
          tip.x + tip.dx * axDist + nx * r,
          tip.y + ny * r,
          tip.z + tip.dz * axDist + nz * r
        );
        normals.push(nx, ny, nz);
        pipeOrigins.push(tip.x, tip.y, tip.z);
        pipeDirs.push(tip.dx, 0.0, tip.dz);
        flameUVs.push(t, u);
        pipeMetas.push(tip.phase, 0.0);
      }
    }
    const stride = RAD_SEGS + 1;
    for (let j = 0; j < AX_SEGS; j++) {
      for (let i = 0; i < RAD_SEGS; i++) {
        const a = shellBaseVert + j * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    // --- Layer 1: Two orthogonal crossed volumetric Mach-diamond core cards (0° & 90°) ---
    const cardPlanes = [
      // Horizontal plane (width along right, normal along up)
      { wx: rx, wy: 0, wz: rz, nx: 0, ny: 1, nz: 0 },
      // Vertical plane (width along up, normal along right)
      { wx: 0, wy: 1, wz: 0, nx: rx, ny: 0, nz: rz },
    ];
    const coreLen = pipeLenBase * 0.96;
    const coreHalfW0 = pipeRadiusBase * 1.12;

    for (let cIdx = 0; cIdx < cardPlanes.length; cIdx++) {
      const cp = cardPlanes[cIdx];
      const baseV = positions.length / 3;
      for (let j = 0; j <= CARD_SEGS; j++) {
        const t = j / CARD_SEGS;
        const axDist = t * coreLen;
        const hw = coreHalfW0 * (1.0 - 0.56 * Math.pow(t, 1.25));
        for (let side = -1; side <= 1; side += 2) {
          positions.push(
            tip.x + tip.dx * axDist + cp.wx * (side * hw),
            tip.y + cp.wy * (side * hw),
            tip.z + tip.dz * axDist + cp.wz * (side * hw)
          );
          normals.push(cp.nx, cp.ny, cp.nz);
          pipeOrigins.push(tip.x, tip.y, tip.z);
          pipeDirs.push(tip.dx, 0.0, tip.dz);
          flameUVs.push(t, side);
          pipeMetas.push(tip.phase + cIdx * 0.85, 1.0);
        }
      }
      for (let j = 0; j < CARD_SEGS; j++) {
        const a = baseV + j * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const plumeGeo = new THREE.BufferGeometry();
  plumeGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  plumeGeo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  plumeGeo.setAttribute("aPipeOrigin", new THREE.Float32BufferAttribute(pipeOrigins, 3));
  plumeGeo.setAttribute("aPipeDir", new THREE.Float32BufferAttribute(pipeDirs, 3));
  plumeGeo.setAttribute("aFlameUV", new THREE.Float32BufferAttribute(flameUVs, 2));
  plumeGeo.setAttribute("aPipeMeta", new THREE.Float32BufferAttribute(pipeMetas, 2));
  plumeGeo.setIndex(indices);

  const plumeMat = new THREE.ShaderMaterial({
    vertexShader: AFTERBURNER_PLUME_VERT,
    fragmentShader: AFTERBURNER_PLUME_FRAG,
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.0 },
      uMode: { value: 1.0 },
      uMk2: { value: 0.0 },
      uLengthScale: { value: 1.0 },
      uNightBoost: { value: 1.0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const plumeMesh = new THREE.Mesh(plumeGeo, plumeMat);
  plumeMesh.name = "AfterburnerVolumetricPlume";
  plumeMesh.frustumCulled = false;
  plumeMesh.castShadow = false;
  plumeMesh.receiveShadow = false;
  plumeMesh.renderOrder = 12;
  flameGroup.add(plumeMesh);

  // 4. Build ONE merged soft additive exhaust port glow halo geometry for ALL tailpipes (1 DC!)
  const glowPos = [];
  const glowUV = [];
  const glowPhase = [];
  const glowIdx = [];
  const glowR = pipeRadiusBase * 2.65;

  for (let p = 0; p < rawTips.length; p++) {
    const tip = rawTips[p];
    const rx = -tip.dz;
    const rz = tip.dx;
    const ox = tip.x + tip.dx * 0.045;
    const oy = tip.y;
    const oz = tip.z + tip.dz * 0.045;

    // Two soft intersecting nozzle halo planes (face-on nozzle glow + angled downward/rearward diffuser spill)
    const discs = [
      { ux: rx * glowR, uy: 0, uz: rz * glowR, vx: 0, vy: glowR, vz: 0, off: 0.0 },
      { ux: rx * glowR * 1.15, uy: 0, uz: rz * glowR * 1.15, vx: tip.dx * glowR * 0.85, vy: glowR * 0.52, vz: tip.dz * glowR * 0.85, off: 0.06 },
    ];
    for (let d = 0; d < discs.length; d++) {
      const dm = discs[d];
      const bv = glowPos.length / 3;
      const cx = ox + tip.dx * dm.off;
      const cz = oz + tip.dz * dm.off;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (let c = 0; c < 4; c++) {
        const su = corners[c][0];
        const sv = corners[c][1];
        glowPos.push(
          cx + dm.ux * su + dm.vx * sv,
          oy + dm.uy * su + dm.vy * sv,
          cz + dm.uz * su + dm.vz * sv
        );
        glowUV.push(su, sv);
        glowPhase.push(tip.phase + d * 1.1);
      }
      glowIdx.push(bv, bv + 1, bv + 2, bv, bv + 2, bv + 3);
    }
  }

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute("position", new THREE.Float32BufferAttribute(glowPos, 3));
  glowGeo.setAttribute("aGlowUV", new THREE.Float32BufferAttribute(glowUV, 2));
  glowGeo.setAttribute("aPipePhase", new THREE.Float32BufferAttribute(glowPhase, 1));
  glowGeo.setIndex(glowIdx);

  const glowMat = new THREE.ShaderMaterial({
    vertexShader: EXHAUST_GLOW_VERT,
    fragmentShader: EXHAUST_GLOW_FRAG,
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.0 },
      uMode: { value: 1.0 },
      uMk2: { value: 0.0 },
      uNightBoost: { value: 1.0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = "AfterburnerPortGlowHalos";
  glowMesh.frustumCulled = false;
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  glowMesh.renderOrder = 11;
  flameGroup.add(glowMesh);

  flameGroup.scale.set(1, 1, 1);
  flameGroup.visible = false;

  rig.extra.afterburner = {
    upgraded: true,
    plumeMesh,
    plumeMat,
    glowMesh,
    glowMat,
    tips: rawTips,
  };
}

/**
 * Pooled high-velocity exhaust spark & blue-amber ember trail (<= 48 instances, 1 DC active, 0 idle DCs!).
 * Velocity-stretched glowing streaks ejecting directly from calibrated tailpipes with ground-skitter physics.
 */
function createExhaustSparkVfx() {
  const MAX_SPARKS = 48;
  const geo = new THREE.PlaneGeometry(1.0, 1.0);
  const heatAttrArr = new Float32Array(MAX_SPARKS * 2); // [age01, isMk2]
  const heatAttr = new THREE.InstancedBufferAttribute(heatAttrArr, 2);
  heatAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aSparkParam", heatAttr);

  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec2 aSparkParam;
      varying vec2 vUvLocal;
      varying vec2 vSparkParam;
      varying vec3 vColor;
      void main() {
        vUvLocal = position.xy * 2.0;
        vSparkParam = aSparkParam;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.72, 0.25);
        #endif
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUvLocal;
      varying vec2 vSparkParam;
      varying vec3 vColor;
      void main() {
        float u = vUvLocal.x;
        float v = vUvLocal.y; // +1 = hot spark head, -1 = trailing tail
        float age01 = vSparkParam.x;
        float tailGrad = smoothstep(-1.0, 0.78, v);
        float headGlow = exp(-u * u * 10.5 - (v - 0.62) * (v - 0.62) * 18.0);
        float streak = exp(-u * u * (14.0 + 10.0 * (1.0 - tailGrad))) * tailGrad * smoothstep(1.0, 0.74, v);
        float alpha = clamp((streak * 0.88 + headGlow * 1.15) * (1.0 - age01 * age01), 0.0, 1.0);
        if (alpha <= 0.006) discard;
        vec3 col = mix(vColor, vec3(2.3, 2.45, 2.75), clamp(headGlow * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col * alpha * 1.45, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_SPARKS);
  mesh.name = "PlayerVehicle_ExhaustSparks";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  mesh.renderOrder = 13;

  const _initCol = new THREE.Color(1, 0.8, 0.4);
  mesh.setColorAt(0, _initCol);

  const sx = new Float32Array(MAX_SPARKS);
  const sy = new Float32Array(MAX_SPARKS);
  const sz = new Float32Array(MAX_SPARKS);
  const svx = new Float32Array(MAX_SPARKS);
  const svy = new Float32Array(MAX_SPARKS);
  const svz = new Float32Array(MAX_SPARKS);
  const sAge = new Float32Array(MAX_SPARKS);
  const sLife = new Float32Array(MAX_SPARKS);
  const sWidth = new Float32Array(MAX_SPARKS);
  const sLen = new Float32Array(MAX_SPARKS);
  const sGroundY = new Float32Array(MAX_SPARKS);
  const sNitro = new Float32Array(MAX_SPARKS);
  const sMk2 = new Float32Array(MAX_SPARKS);
  let activeCount = 0;
  let emitAccum = 0.0;
  let rngState = 0x731a9c4d;

  const _upV = new THREE.Vector3();
  const _fwdV = new THREE.Vector3();
  const _rightV = new THREE.Vector3();
  const _fallbackR = new THREE.Vector3(1, 0, 0);
  const _mat4 = new THREE.Matrix4();
  const _scl = new THREE.Vector3();
  const _col = new THREE.Color();
  const _wOrigin = new THREE.Vector3();
  const _wDir = new THREE.Vector3();

  function nextRand() {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function spawnSpark(x, y, z, vx, vy, vz, groundY, isNitro, isMk2) {
    let slot;
    if (activeCount < MAX_SPARKS) {
      slot = activeCount++;
    } else {
      // Recycle oldest spark slot (zero-GC scan across <= 48 items)
      slot = 0;
      let bestU = -1;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const u = sAge[i] / Math.max(0.01, sLife[i]);
        if (u > bestU) {
          bestU = u;
          slot = i;
        }
      }
    }
    sx[slot] = x;
    sy[slot] = y;
    sz[slot] = z;
    svx[slot] = vx;
    svy[slot] = vy;
    svz[slot] = vz;
    sAge[slot] = 0.0;
    sLife[slot] = (isNitro ? 0.19 : 0.16) + nextRand() * (isNitro ? 0.24 : 0.18);
    sWidth[slot] = (isMk2 ? 0.056 : 0.044) + nextRand() * 0.032;
    sLen[slot] = (isMk2 ? 0.48 : 0.36) + nextRand() * 0.34;
    sGroundY[slot] = groundY;
    sNitro[slot] = isNitro ? 1.0 : 0.0;
    sMk2[slot] = isMk2 ? 1.0 : 0.0;
  }

  function clear() {
    activeCount = 0;
    emitAccum = 0.0;
    mesh.count = 0;
    mesh.visible = false;
  }

  function update(dt, emitting, isNitro, isMk2, tips, chassisMatWorld, carVx, carVz, groundY, cam) {
    if (emitting && tips && tips.length > 0 && chassisMatWorld) {
      const rate = isNitro ? (isMk2 ? 128.0 : 96.0) : 110.0;
      emitAccum += dt * rate;
      let spawns = Math.min(6, Math.floor(emitAccum));
      if (spawns > 0) emitAccum -= spawns;

      for (let k = 0; k < spawns; k++) {
        const tip = tips[(k + Math.floor(nextRand() * tips.length)) % tips.length];
        _wOrigin.set(tip.x + tip.dx * 0.08, tip.y, tip.z + tip.dz * 0.08).applyMatrix4(chassisMatWorld);
        _wDir.set(tip.dx, 0.0, tip.dz).transformDirection(chassisMatWorld).normalize();

        const jetSpd = (isNitro ? (isMk2 ? 26.0 : 21.0) : 16.0) + nextRand() * 14.0;
        const spread = isNitro ? 2.8 : 4.2;
        const jx = (nextRand() - 0.5) * spread;
        const jy = (nextRand() - 0.36) * spread * 0.72 + 0.65;
        const jz = (nextRand() - 0.5) * spread;

        spawnSpark(
          _wOrigin.x,
          _wOrigin.y,
          _wOrigin.z,
          carVx * 0.45 + _wDir.x * jetSpd + jx,
          _wDir.y * jetSpd + jy,
          carVz * 0.45 + _wDir.z * jetSpd + jz,
          groundY + 0.035,
          isNitro,
          isMk2
        );
      }
    } else {
      emitAccum = 0.0;
    }

    if (activeCount === 0) {
      mesh.count = 0;
      mesh.visible = false;
      return;
    }

    const camX = cam && cam.position ? cam.position.x : 0;
    const camY = cam && cam.position ? cam.position.y : 20;
    const camZ = cam && cam.position ? cam.position.z : 20;
    const drag = Math.exp(-dt * 2.2);

    for (let i = activeCount - 1; i >= 0; i--) {
      sAge[i] += dt;
      if (sAge[i] >= sLife[i]) {
        const last = --activeCount;
        if (i !== last) {
          sx[i] = sx[last]; sy[i] = sy[last]; sz[i] = sz[last];
          svx[i] = svx[last]; svy[i] = svy[last]; svz[i] = svz[last];
          sAge[i] = sAge[last]; sLife[i] = sLife[last];
          sWidth[i] = sWidth[last]; sLen[i] = sLen[last];
          sGroundY[i] = sGroundY[last];
          sNitro[i] = sNitro[last]; sMk2[i] = sMk2[last];
        }
        continue;
      }

      svy[i] -= 13.5 * dt;
      svx[i] *= drag;
      svz[i] *= drag;
      sx[i] += svx[i] * dt;
      sy[i] += svy[i] * dt;
      sz[i] += svz[i] * dt;

      // Asphalt skitter bounce!
      if (sy[i] < sGroundY[i]) {
        sy[i] = sGroundY[i];
        svy[i] = Math.abs(svy[i]) * 0.42 + 0.85;
        svx[i] *= 0.82;
        svz[i] *= 0.82;
      }

      const u = clamp(sAge[i] / sLife[i], 0.0, 1.0);
      _upV.set(svx[i], svy[i], svz[i]);
      const spd = _upV.length();
      if (spd > 1e-3) _upV.multiplyScalar(1.0 / spd);
      else _upV.set(0, 1, 0);

      _fwdV.set(camX - sx[i], camY - sy[i], camZ - sz[i]);
      const fLen = _fwdV.length();
      if (fLen > 1e-4) _fwdV.multiplyScalar(1.0 / fLen);
      else _fwdV.set(0, 0, 1);

      _rightV.crossVectors(_upV, _fwdV);
      if (_rightV.lengthSq() < 1e-5) _rightV.copy(_fallbackR);
      else _rightV.normalize();
      _fwdV.crossVectors(_rightV, _upV).normalize();

      const fade = 1.0 - u * u;
      const w = sWidth[i] * (0.45 + 0.55 * fade);
      const len = clamp(sLen[i] * (0.35 + spd * 0.048) * (0.5 + 0.5 * fade), 0.14, 1.85);
      _mat4.makeBasis(_rightV, _upV, _fwdV);
      _mat4.scale(_scl.set(w, len, 1.0));
      _mat4.setPosition(sx[i], sy[i], sz[i]);
      mesh.setMatrixAt(i, _mat4);

      heatAttrArr[i * 2] = u;
      heatAttrArr[i * 2 + 1] = sMk2[i];

      // Blue-cyan / white-violet plasma spark cooling to fiery amber-orange ember!
      if (sNitro[i] > 0.5 && u < 0.46) {
        const coolT = u / 0.46;
        if (sMk2[i] > 0.5) {
          _col.setRGB(
            0.85 + 1.10 * coolT,
            0.55 + 0.30 * (1.0 - coolT),
            2.35 * (1.0 - coolT) + 0.28 * coolT
          );
        } else {
          _col.setRGB(
            0.30 + 1.65 * coolT,
            0.95 - 0.18 * coolT,
            2.10 * (1.0 - coolT) + 0.18 * coolT
          );
        }
      } else {
        const emberT = clamp((u - 0.35) / 0.65, 0.0, 1.0);
        _col.setRGB(
          1.95 * (1.0 - 0.25 * emberT),
          0.86 * (1.0 - 0.72 * emberT),
          0.22 * (1.0 - emberT)
        );
      }
      mesh.setColorAt(i, _col);
    }

    mesh.count = activeCount;
    mesh.visible = activeCount > 0;
    if (activeCount > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      heatAttr.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function setWarmup(on, wx, wy, wz) {
    if (on) {
      _mat4.makeScale(0.03, 0.08, 0.03);
      _mat4.setPosition(wx, wy, wz);
      mesh.setMatrixAt(0, _mat4);
      heatAttrArr[0] = 0.2;
      heatAttrArr[1] = 0.0;
      _col.setRGB(0.4, 0.85, 2.0);
      mesh.setColorAt(0, _col);
      mesh.count = 1;
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
      heatAttr.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    } else {
      clear();
    }
  }

  function dispose() {
    geo.dispose();
    mat.dispose();
    mesh.dispose();
  }

  return { mesh, update, clear, setWarmup, dispose };
}

// ============================================================================
// 4. 25M-CELL 2D SPATIAL HASH COLLISION WORLD (Walls + OBBs + Seawall)
// ============================================================================

function createCollisionWorld() {
  let wallCap = 4096;
  let wallCount = 0;
  let wallData = new Float32Array(wallCap * 8);
  let wallFlags = new Uint8Array(wallCap);
  const wallGrid = new Map();

  let obbCap = 1024;
  let obbCount = 0;
  let obbData = new Float32Array(obbCap * 8);
  const obbGrid = new Map();

  const registeredChunks = [];
  const indexedChunkSet = new WeakSet();
  const indexedChunkBboxes = [];
  const registeredHeroes = [];
  const indexedHeroSet = new WeakSet();
  let landSeawallIndexed = false;

  const _va = new THREE.Vector3();
  const _vb = new THREE.Vector3();
  const _vc = new THREE.Vector3();
  const _vna = new THREE.Vector3();
  const _nrmMat = new THREE.Matrix3();
  const _box3 = new THREE.Box3();

  function ensureWallCap(need) {
    if (need <= wallCap) return;
    while (wallCap < need) wallCap *= 2;
    const nd = new Float32Array(wallCap * 8);
    nd.set(wallData);
    wallData = nd;
    const nf = new Uint8Array(wallCap);
    nf.set(wallFlags);
    wallFlags = nf;
  }

  function ensureObbCap(need) {
    if (need <= obbCap) return;
    while (obbCap < need) obbCap *= 2;
    const nd = new Float32Array(obbCap * 8);
    nd.set(obbData);
    obbData = nd;
  }

  function insertWallSegment(ax, az, bx, bz, nx, nz, minY, maxY, flag = 0) {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.16) return;
    const nLen = Math.hypot(nx, nz);
    if (nLen < 1e-4) return;
    const inx = nx / nLen;
    const inz = nz / nLen;

    ensureWallCap(wallCount + 1);
    const id = wallCount++;
    const o = id * 8;
    wallData[o] = ax;
    wallData[o + 1] = az;
    wallData[o + 2] = bx;
    wallData[o + 3] = bz;
    wallData[o + 4] = inx;
    wallData[o + 5] = inz;
    wallData[o + 6] = minY;
    wallData[o + 7] = maxY;
    wallFlags[id] = flag;

    const minCX = Math.floor(Math.min(ax, bx) * INV_CELL_SIZE);
    const maxCX = Math.floor(Math.max(ax, bx) * INV_CELL_SIZE);
    const minCZ = Math.floor(Math.min(az, bz) * INV_CELL_SIZE);
    const maxCZ = Math.floor(Math.max(az, bz) * INV_CELL_SIZE);
    const spanX = maxCX - minCX;
    const spanZ = maxCZ - minCZ;

    if (spanX <= 1 && spanZ <= 1) {
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const k = cellKey(cx, cz);
          let list = wallGrid.get(k);
          if (!list) {
            list = [];
            wallGrid.set(k, list);
          }
          list.push(id);
        }
      }
    } else {
      const segLen = Math.sqrt(lenSq);
      const steps = Math.max(2, Math.ceil(segLen / (CELL_SIZE * 0.45)));
      let lastK = -1;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const sx = ax + dx * u;
        const sz = az + dz * u;
        const cx = Math.floor(sx * INV_CELL_SIZE);
        const cz = Math.floor(sz * INV_CELL_SIZE);
        const k = cellKey(cx, cz);
        if (k === lastK) continue;
        lastK = k;
        let list = wallGrid.get(k);
        if (!list) {
          list = [];
          wallGrid.set(k, list);
        }
        if (list[list.length - 1] !== id) list.push(id);
      }
    }
  }

  function addOBB(cx, cz, halfW, halfL, cosA, sinA, minY = -10, maxY = 600) {
    if (!(halfW > 0.25 && halfL > 0.25)) return;
    ensureObbCap(obbCount + 1);
    const id = obbCount++;
    const o = id * 8;
    obbData[o] = cx;
    obbData[o + 1] = cz;
    obbData[o + 2] = halfW;
    obbData[o + 3] = halfL;
    obbData[o + 4] = cosA;
    obbData[o + 5] = sinA;
    obbData[o + 6] = minY;
    obbData[o + 7] = maxY;

    const ex = Math.abs(cosA) * halfW + Math.abs(sinA) * halfL;
    const ez = Math.abs(sinA) * halfW + Math.abs(cosA) * halfL;
    const minCX = Math.floor((cx - ex) * INV_CELL_SIZE);
    const maxCX = Math.floor((cx + ex) * INV_CELL_SIZE);
    const minCZ = Math.floor((cz - ez) * INV_CELL_SIZE);
    const maxCZ = Math.floor((cz + ez) * INV_CELL_SIZE);
    for (let gx = minCX; gx <= maxCX; gx++) {
      for (let gz = minCZ; gz <= maxCZ; gz++) {
        const k = cellKey(gx, gz);
        let list = obbGrid.get(k);
        if (!list) {
          list = [];
          obbGrid.set(k, list);
        }
        list.push(id);
      }
    }
  }

  function addOBBList(obbs) {
    if (!Array.isArray(obbs)) return;
    for (let i = 0; i < obbs.length; i++) {
      const b = obbs[i];
      if (!b) continue;
      if (Number.isFinite(b.minX) && Number.isFinite(b.maxX) && Number.isFinite(b.minZ) && Number.isFinite(b.maxZ)) {
        const cx = 0.5 * (b.minX + b.maxX);
        const cz = 0.5 * (b.minZ + b.maxZ);
        addOBB(
          cx,
          cz,
          Math.abs(b.maxX - b.minX) * 0.5,
          Math.abs(b.maxZ - b.minZ) * 0.5,
          1.0,
          0.0,
          Number.isFinite(b.minY) ? b.minY : -10,
          Number.isFinite(b.maxY) ? b.maxY : 600
        );
      } else if (Number.isFinite(b.cx) && Number.isFinite(b.cz)) {
        const hw = Number.isFinite(b.halfW) ? b.halfW : Number.isFinite(b.rad) ? b.rad : 5;
        const hl = Number.isFinite(b.halfL) ? b.halfL : hw;
        let cosA = 1.0;
        let sinA = 0.0;
        if (Number.isFinite(b.cosA) && Number.isFinite(b.sinA)) {
          cosA = b.cosA;
          sinA = b.sinA;
        } else if (Number.isFinite(b.angle)) {
          cosA = Math.cos(b.angle);
          sinA = Math.sin(b.angle);
        }
        addOBB(
          b.cx,
          b.cz,
          hw,
          hl,
          cosA,
          sinA,
          Number.isFinite(b.minY) ? b.minY : Number.isFinite(b.baseY) ? b.baseY : -10,
          Number.isFinite(b.maxY) ? b.maxY : Number.isFinite(b.topY) ? b.topY : 600
        );
      }
    }
  }

  function extractWallsFromMesh(mesh, isSeawall = false, applyWorldMatrix = false) {
    if (!mesh || !mesh.geometry) return 0;
    const pos = mesh.geometry.getAttribute("position");
    const nrm = mesh.geometry.getAttribute("normal");
    if (!pos || !pos.array || pos.count < 3) return 0;

    if (applyWorldMatrix) {
      mesh.updateMatrixWorld(true);
      _nrmMat.getNormalMatrix(mesh.matrixWorld);
    }

    const index = mesh.geometry.index;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    let added = 0;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      _va.fromBufferAttribute(pos, i0);
      _vb.fromBufferAttribute(pos, i1);
      _vc.fromBufferAttribute(pos, i2);
      if (applyWorldMatrix) {
        _va.applyMatrix4(mesh.matrixWorld);
        _vb.applyMatrix4(mesh.matrixWorld);
        _vc.applyMatrix4(mesh.matrixWorld);
      }

      const y0 = _va.y;
      const y1 = _vb.y;
      const y2 = _vc.y;
      const minY = Math.min(y0, y1, y2);
      const maxY = Math.max(y0, y1, y2);
      if (minY > 92.0 || maxY - minY < (isSeawall ? 0.65 : 1.45)) continue;

      let nx = 0, ny = 0, nz = 0;
      if (nrm) {
        _vna.fromBufferAttribute(nrm, i0);
        if (applyWorldMatrix) _vna.applyMatrix3(_nrmMat).normalize();
        nx = _vna.x; ny = _vna.y; nz = _vna.z;
      } else {
        const e1x = _vb.x - _va.x, e1y = _vb.y - _va.y, e1z = _vb.z - _va.z;
        const e2x = _vc.x - _va.x, e2y = _vc.y - _va.y, e2z = _vc.z - _va.z;
        nx = e1y * e2z - e1z * e2y;
        ny = e1z * e2x - e1x * e2z;
        nz = e1x * e2y - e1y * e2x;
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-5) continue;
        nx /= nl; ny /= nl; nz /= nl;
      }
      if (Math.abs(ny) > 0.34) continue;

      const minH = isSeawall ? 0.65 : 1.25;
      const d01sq = (_va.x - _vb.x) ** 2 + (_va.z - _vb.z) ** 2;
      const d12sq = (_vb.x - _vc.x) ** 2 + (_vb.z - _vc.z) ** 2;
      const d20sq = (_vc.x - _va.x) ** 2 + (_vc.z - _va.z) ** 2;

      let ax, az, bx, bz;
      if (d01sq < 0.025 && Math.abs(y0 - y1) >= minH) {
        if (y2 > 0.5 * (y0 + y1)) continue;
        ax = _va.x; az = _va.z; bx = _vc.x; bz = _vc.z;
      } else if (d12sq < 0.025 && Math.abs(y1 - y2) >= minH) {
        if (y0 > 0.5 * (y1 + y2)) continue;
        ax = _vb.x; az = _vb.z; bx = _va.x; bz = _va.z;
      } else if (d20sq < 0.025 && Math.abs(y2 - y0) >= minH) {
        if (y1 > 0.5 * (y2 + y0)) continue;
        ax = _vc.x; az = _vc.z; bx = _vb.x; bz = _vb.z;
      } else if (Math.abs(y0 - y1) < 0.42 && y2 > y0 + minH) {
        ax = _va.x; az = _va.z; bx = _vb.x; bz = _vb.z;
      } else if (Math.abs(y1 - y2) < 0.42 && y0 > y1 + minH) {
        ax = _vb.x; az = _vb.z; bx = _vc.x; bz = _vc.z;
      } else if (Math.abs(y2 - y0) < 0.42 && y1 > y2 + minH) {
        ax = _vc.x; az = _vc.z; bx = _va.x; bz = _va.z;
      } else {
        continue;
      }

      const pushNx = isSeawall ? -nx : nx;
      const pushNz = isSeawall ? -nz : nz;
      const wMinY = isSeawall ? minY - 2.0 : minY - 0.5;
      const wMaxY = isSeawall ? maxY + 6.0 : maxY + 0.5;
      insertWallSegment(ax, az, bx, bz, pushNx, pushNz, wMinY, wMaxY, isSeawall ? 1 : 0);
      added++;
    }
    return added;
  }

  function registerBuildingChunk(mesh) {
    if (!mesh || indexedChunkSet.has(mesh)) return;
    if (registeredChunks.indexOf(mesh) === -1) registeredChunks.push(mesh);
  }

  function unregisterBuildingChunk(mesh) {
    if (!mesh) return;
    const idx = registeredChunks.indexOf(mesh);
    if (idx !== -1) registeredChunks.splice(idx, 1);
    indexedChunkSet.delete(mesh);
  }

  function registerHeroGroup(heroGroup) {
    if (!heroGroup || !heroGroup.children) return;
    for (let i = 0; i < heroGroup.children.length; i++) {
      const child = heroGroup.children[i];
      if (!child || indexedHeroSet.has(child)) continue;
      if (registeredHeroes.indexOf(child) === -1) registeredHeroes.push(child);
    }
  }

  function indexLandSeawall(landMesh) {
    if (!landMesh || landSeawallIndexed) return;
    landSeawallIndexed = true;
    extractWallsFromMesh(landMesh, true, false);
  }

  function ensureFallbackShorelineWalls() {
    if (landSeawallIndexed) return;
    landSeawallIndexed = true;
    const poly = MANHATTAN_SHORELINE_POLY;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      let nx = -dz / len;
      let nz = dx / len;
      const mx = 0.5 * (a.x + b.x);
      const mz = 0.5 * (a.z + b.z);
      if (nx * (0 - mx) + nz * (0 - mz) < 0) {
        nx = -nx;
        nz = -nz;
      }
      insertWallSegment(a.x, a.z, b.x, b.z, nx, nz, -5.0, 12.0, 1);
    }
  }

  function ensureLocalGeometryIndexed(x, z) {
    const MARGIN = 190.0;
    for (let i = 0; i < registeredChunks.length; i++) {
      const ch = registeredChunks[i];
      if (indexedChunkSet.has(ch)) continue;
      let b = ch.userData?.bboxXZ;
      if (!b && ch.geometry) {
        if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
        const bb = ch.geometry.boundingBox;
        if (bb) b = [bb.min.x, bb.max.x, bb.min.z, bb.max.z];
      }
      if (!b) continue;
      if (x >= b[0] - MARGIN && x <= b[1] + MARGIN && z >= b[2] - MARGIN && z <= b[3] + MARGIN) {
        indexedChunkSet.add(ch);
        extractWallsFromMesh(ch, false, false);
        indexedChunkBboxes.push(b);
      }
    }

    for (let i = 0; i < registeredHeroes.length; i++) {
      const h = registeredHeroes[i];
      if (indexedHeroSet.has(h)) continue;
      let cx = 0, cz = 0, rad = 95;
      if (h.userData?.boundsCenter) {
        cx = h.userData.boundsCenter.x;
        cz = h.userData.boundsCenter.z;
        rad = Math.max(40, h.userData.boundsRadius || 80);
      } else {
        cx = h.position.x;
        cz = h.position.z;
      }
      const d = rad + MARGIN;
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz <= d * d) {
        indexedHeroSet.add(h);
        let wallsAdded = 0;
        h.traverse((obj) => {
          if (obj.isMesh && obj.geometry) {
            wallsAdded += extractWallsFromMesh(obj, false, true);
          }
        });
        if (wallsAdded === 0) {
          h.updateMatrixWorld(true);
          _box3.setFromObject(h);
          if (!_box3.isEmpty()) {
            addOBB(
              0.5 * (_box3.min.x + _box3.max.x),
              0.5 * (_box3.min.z + _box3.max.z),
              Math.min(60, 0.45 * (_box3.max.x - _box3.min.x)),
              Math.min(60, 0.45 * (_box3.max.z - _box3.min.z)),
              GRID_COS,
              GRID_SIN,
              _box3.min.y,
              _box3.max.y
            );
          }
        }
      }
    }
  }

  function resolveCircle(cx, cz, y, radius, onElevatedDeck, out, buildingDestruction = null) {
    out.hit = false;
    out.pushX = 0;
    out.pushZ = 0;
    out.nx = 0;
    out.nz = 0;
    out.maxPen = 0;
    out.isBuildingWall = false;
    out.hitX = NaN;
    out.hitZ = NaN;

    const hasCollapsedCheck =
      buildingDestruction && typeof buildingDestruction.isPointInCollapsedFootprint === "function";

    let px = cx;
    let pz = cz;
    const minGX = Math.floor((px - radius - 1.0) * INV_CELL_SIZE);
    const maxGX = Math.floor((px + radius + 1.0) * INV_CELL_SIZE);
    const minGZ = Math.floor((pz - radius - 1.0) * INV_CELL_SIZE);
    const maxGZ = Math.floor((pz + radius + 1.0) * INV_CELL_SIZE);

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const list = wallGrid.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i];
          if (wallFlags[id] === 1 && onElevatedDeck) continue;

          const o = id * 8;
          if (y + 1.6 < wallData[o + 6] || y > wallData[o + 7]) continue;

          const ax = wallData[o], az = wallData[o + 1];
          const bx = wallData[o + 2], bz = wallData[o + 3];
          const wnx = wallData[o + 4], wnz = wallData[o + 5];

          const abx = bx - ax, abz = bz - az;
          const abLenSq = abx * abx + abz * abz;
          if (abLenSq < 1e-5) continue;

          const t = clamp(((px - ax) * abx + (pz - az) * abz) / abLenSq, 0.0, 1.0);
          const qx = ax + abx * t;
          const qz = az + abz * t;
          const dx = px - qx;
          const dz = pz - qz;
          const distSq = dx * dx + dz * dz;
          if (distSq >= radius * radius) continue;

          // Bypass old intact building walls once that building has collapsed into a drivable rubble lot!
          if (
            wallFlags[id] === 0 &&
            hasCollapsedCheck &&
            buildingDestruction.isPointInCollapsedFootprint(qx, qz, 1.0)
          ) {
            continue;
          }

          const signedPlane = dx * wnx + dz * wnz;
          if (signedPlane < -radius * 0.85) continue;

          let pushNx = wnx;
          let pushNz = wnz;
          let pen = 0;
          if (t > 0.001 && t < 0.999) {
            pen = radius - signedPlane;
          } else {
            const dist = Math.sqrt(distSq);
            if (dist > 1e-4) {
              const rx = dx / dist;
              const rz = dz / dist;
              if (rx * wnx + rz * wnz >= -0.15) {
                pushNx = rx;
                pushNz = rz;
                pen = radius - dist;
              } else {
                pen = radius - signedPlane;
              }
            } else {
              pen = radius;
            }
          }

          if (pen > 0.0005 && pen < radius * 2.2) {
            px += pushNx * pen;
            pz += pushNz * pen;
            out.pushX += pushNx * pen;
            out.pushZ += pushNz * pen;
            if (pen > out.maxPen) {
              out.maxPen = pen;
              out.nx = pushNx;
              out.nz = pushNz;
              out.isBuildingWall = wallFlags[id] === 0;
              out.hitX = qx;
              out.hitZ = qz;
            }
            out.hit = true;
          }
        }
      }
    }

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const list = obbGrid.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i] * 8;
          if (y + 1.6 < obbData[o + 6] || y > obbData[o + 7]) continue;

          const ocx = obbData[o], ocz = obbData[o + 1];
          const hw = obbData[o + 2], hl = obbData[o + 3];
          const cosA = obbData[o + 4], sinA = obbData[o + 5];

          if (hasCollapsedCheck && buildingDestruction.isPointInCollapsedFootprint(ocx, ocz, 1.0)) {
            continue;
          }

          const rdx = px - ocx;
          const rdz = pz - ocz;
          const lx = rdx * cosA + rdz * sinA;
          const lz = -rdx * sinA + rdz * cosA;

          const clx = clamp(lx, -hw, hw);
          const clz = clamp(lz, -hl, hl);
          const dlx = lx - clx;
          const dlz = lz - clz;
          const dSq = dlx * dlx + dlz * dlz;
          if (dSq >= radius * radius) continue;

          let lnx = 0, lnz = 0, pen = 0;
          if (dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            lnx = dlx / d;
            lnz = dlz / d;
            pen = radius - d;
          } else {
            const penX = hw - Math.abs(lx);
            const penZ = hl - Math.abs(lz);
            if (penX <= penZ) {
              lnx = lx >= 0 ? 1 : -1;
              pen = penX + radius;
            } else {
              lnz = lz >= 0 ? 1 : -1;
              pen = penZ + radius;
            }
          }

          const wnx = lnx * cosA - lnz * sinA;
          const wnz = lnx * sinA + lnz * cosA;
          const hitWorldX = ocx + clx * cosA - clz * sinA;
          const hitWorldZ = ocz + clx * sinA + clz * cosA;
          px += wnx * pen;
          pz += wnz * pen;
          out.pushX += wnx * pen;
          out.pushZ += wnz * pen;
          if (pen > out.maxPen) {
            out.maxPen = pen;
            out.nx = wnx;
            out.nz = wnz;
            out.isBuildingWall = true;
            out.hitX = hitWorldX;
            out.hitZ = hitWorldZ;
          }
          out.hit = true;
        }
      }
    }

    return out.hit;
  }

  /**
   * Zero-allocation swept 2D camera-arm raycast against building walls (`wallFlags === 0`) and OBBs.
   * Returns the maximum unobstructed distance along ray `O + dir * s` (`0..maxDist`) keeping
   * at least `margin` clearance outside every storefront facade so the chase camera NEVER clips a
   * building wall even for 1 frame during tight sidewalk maneuvers!
   */
  function sweepCameraArm(ox, oz, dx, dz, maxDist, y, margin, buildingDestruction = null) {
    let bestDist = maxDist;
    const hasCollapsedCheck =
      buildingDestruction && typeof buildingDestruction.isPointInCollapsedFootprint === "function";
    const ex = ox + dx * maxDist;
    const ez = oz + dz * maxDist;
    const pad = margin + 1.0;
    const minGX = Math.floor((Math.min(ox, ex) - pad) * INV_CELL_SIZE);
    const maxGX = Math.floor((Math.max(ox, ex) + pad) * INV_CELL_SIZE);
    const minGZ = Math.floor((Math.min(oz, ez) - pad) * INV_CELL_SIZE);
    const maxGZ = Math.floor((Math.max(oz, ez) + pad) * INV_CELL_SIZE);

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const list = wallGrid.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i];
          // Skip low seawall boundaries (wallFlags === 1) so waterfront driving camera stays open
          if (wallFlags[id] === 1) continue;

          const o = id * 8;
          if (y + 1.2 < wallData[o + 6] || y - 0.6 > wallData[o + 7]) continue;

          const ax = wallData[o], az = wallData[o + 1];
          const bx = wallData[o + 2], bz = wallData[o + 3];
          const wnx = wallData[o + 4], wnz = wallData[o + 5];

          // Only block rays moving INTO the exterior face of the facade
          const dDotN = dx * wnx + dz * wnz;
          if (dDotN >= -1e-4) continue;

          const distO = (ox - ax) * wnx + (oz - az) * wnz;
          if (distO < -margin * 0.5) continue;

          const s = (distO - margin) / (-dDotN);
          if (s >= bestDist) continue;
          const clampedS = s > 0 ? s : 0;

          const px = ox + dx * clampedS;
          const pz = oz + dz * clampedS;
          const abx = bx - ax, abz = bz - az;
          const abLenSq = abx * abx + abz * abz;
          if (abLenSq < 1e-5) continue;
          const u = ((px - ax) * abx + (pz - az) * abz) / abLenSq;
          const endPad = margin / Math.sqrt(abLenSq);
          if (u >= -endPad && u <= 1.0 + endPad) {
            if (hasCollapsedCheck && buildingDestruction.isPointInCollapsedFootprint(px, pz, 1.0)) {
              continue;
            }
            bestDist = clampedS;
          }
        }
      }
    }

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const list = obbGrid.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i] * 8;
          if (y + 1.2 < obbData[o + 6] || y - 0.6 > obbData[o + 7]) continue;

          const ocx = obbData[o], ocz = obbData[o + 1];
          if (hasCollapsedCheck && buildingDestruction.isPointInCollapsedFootprint(ocx, ocz, 1.0)) {
            continue;
          }
          const ehw = obbData[o + 2] + margin;
          const ehl = obbData[o + 3] + margin;
          const cosA = obbData[o + 4], sinA = obbData[o + 5];

          const rox = ox - ocx, roz = oz - ocz;
          const lox = rox * cosA + roz * sinA;
          const loz = -rox * sinA + roz * cosA;
          const ldx = dx * cosA + dz * sinA;
          const ldz = -dx * sinA + dz * cosA;

          let tMin = 0.0;
          let tMax = bestDist;
          if (Math.abs(ldx) < 1e-6) {
            if (lox < -ehw || lox > ehw) continue;
          } else {
            const invX = 1.0 / ldx;
            let t1 = (-ehw - lox) * invX;
            let t2 = (ehw - lox) * invX;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            if (t1 > tMin) tMin = t1;
            if (t2 < tMax) tMax = t2;
            if (tMin > tMax) continue;
          }

          if (Math.abs(ldz) < 1e-6) {
            if (loz < -ehl || loz > ehl) continue;
          } else {
            const invZ = 1.0 / ldz;
            let t1 = (-ehl - loz) * invZ;
            let t2 = (ehl - loz) * invZ;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            if (t1 > tMin) tMin = t1;
            if (t2 < tMax) tMax = t2;
            if (tMin > tMax) continue;
          }

          if (tMax >= 0.0 && tMin < bestDist) {
            bestDist = tMin > 0.0 ? tMin : 0.0;
          }
        }
      }
    }

    return bestDist;
  }

  return {
    addOBB,
    addOBBList,
    insertWallSegment,
    registerBuildingChunk,
    unregisterBuildingChunk,
    registerHeroGroup,
    indexLandSeawall,
    ensureFallbackShorelineWalls,
    ensureLocalGeometryIndexed,
    resolveCircle,
    sweepCameraArm,
    getStats: () => ({
      wallSegments: wallCount,
      obbs: obbCount,
      wallCells: wallGrid.size,
      obbCells: obbGrid.size,
      chunksIndexed: indexedChunkBboxes.length,
    }),
  };
}

// ============================================================================
// 5. MAIN FACTORY: createPlayerVehicle(options)
// ============================================================================

export function createPlayerVehicle(options = {}) {
  const scene = options.scene || null;
  const camera = options.camera || null;
  const domElement = options.domElement || null;
  let audio = options.audio || null;

  let sampleSurfaceCb = typeof options.sampleSurface === "function" ? options.sampleSurface : null;
  let sampleTerrainCb = typeof options.sampleTerrain === "function" ? options.sampleTerrain : null;
  let collideViaductCb = typeof options.collideViaductBarriers === "function" ? options.collideViaductBarriers : null;
  let resolveTrafficCb = typeof options.resolveTrafficCollisions === "function" ? options.resolveTrafficCollisions : null;
  let collideWorldPropsCb = typeof options.collideWorldProps === "function" ? options.collideWorldProps : null;
  let tunnelWaterfrontSys = options.tunnelAndWaterfrontSystem || null;
  let buildingDestructionSys = options.buildingDestruction || null;
  let roadCratersSys = options.roadCraters || null;
  let currentCraterSlowdown = 1.0;
  let currentInCrater = false;

  const onVehicleChangeCb = typeof options.onVehicleChange === "function" ? options.onVehicleChange : null;
  const onCameraModeChangeCb = typeof options.onCameraModeChange === "function" ? options.onCameraModeChange : null;
  const onModelLoadedCb = typeof options.onModelLoaded === "function" ? options.onModelLoaded : null;
  const onWorldEventCb = typeof options.onWorldEvent === "function" ? options.onWorldEvent : null;

  let disposed = false;

  // Root Three.js group (vehicle pivot + drift VFX)
  const rootGroup = new THREE.Group();
  rootGroup.name = "NYC_PlayerVehicle_System";

  const vehiclePivot = new THREE.Group();
  vehiclePivot.name = "PlayerVehicle_Pivot";
  rootGroup.add(vehiclePivot);

  // Shared procedural textures
  const sharedTextures = {
    checker: makeCheckerboardTexture(),
    softSmoke: makeSoftSmokeTexture(),
    beamFade: makeHeadlightBeamTexture(),
    taxiSign: makeBadgeTexture("#ffb703", "#111317", "TAXI", "NYC"),
    taxiDoor: makeBadgeTexture("#f7b801", "#111317", "NYC TAXI", "MEDALLION"),
    nypdDoor: makeBadgeTexture("#0052b4", "#f8fafc", "NYPD", "POLICE"),
    nycPlate: makeBadgeTexture("#f3be36", "#162a52", "NYC 8421", "EMPIRE STATE"),
  };

  // Lazy 6-Car Showroom Registry + Automatic Async Tripo GLB Hot-Swap + LRU VRAM Cap (max 2 Tripo rigs)
  const MAX_CACHED_TRIPO_RIGS = 2;
  const vehicleRigs = {};
  const glbLoadRequested = new Set();
  const rigLoadPromises = new Map();
  const tripoLruOrder = []; // oldest at 0, MRU at end

  function touchTripoLru(id) {
    const idx = tripoLruOrder.indexOf(id);
    if (idx !== -1) tripoLruOrder.splice(idx, 1);
    tripoLruOrder.push(id);
  }

  function evictTripoRigsIfNeeded() {
    while (tripoLruOrder.length > MAX_CACHED_TRIPO_RIGS) {
      let evictIdx = -1;
      for (let i = 0; i < tripoLruOrder.length; i++) {
        if (tripoLruOrder[i] !== vehicleType) {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx === -1) break;
      const evictId = tripoLruOrder.splice(evictIdx, 1)[0];
      const oldRig = vehicleRigs[evictId];
      if (oldRig) {
        if (oldRig.root && oldRig.root.parent) oldRig.root.parent.remove(oldRig.root);
        disposeVehicleRig(oldRig);
        delete vehicleRigs[evictId];
      }
      glbLoadRequested.delete(evictId);
      rigLoadPromises.delete(evictId);
    }
  }

  function ensureVehicleRig(rawId) {
    const id = resolveVehicleId(rawId);
    if (!vehicleRigs[id]) {
      const rig = buildProceduralVehicleRig(VEHICLE_SPECS[id], sharedTextures);
      upgradeRigExhaustVfx(rig, VEHICLE_SPECS[id]);
      rig.root.visible = false;
      vehiclePivot.add(rig.root);
      vehicleRigs[id] = rig;
    } else if (vehicleRigs[id].source === "tripo-glb") {
      touchTripoLru(id);
    }
    if (!glbLoadRequested.has(id) && VEHICLE_SPECS[id].modelUrl) {
      glbLoadRequested.add(id);
      const p = loadTripoVehicleRig(VEHICLE_SPECS[id], sharedTextures)
        .then((glbRig) => {
          if (!glbRig || disposed) {
            if (glbRig) disposeVehicleRig(glbRig);
            return null;
          }
          installSwappedRig(id, glbRig);
          return glbRig;
        })
        .catch(() => null);
      rigLoadPromises.set(id, p);
    }
    return vehicleRigs[id];
  }

  function installSwappedRig(id, newRig) {
    const oldRig = vehicleRigs[id];
    const wasCurrent = id === vehicleType;
    upgradeRigExhaustVfx(newRig, VEHICLE_SPECS[id]);
    newRig.root.visible = wasCurrent;
    vehiclePivot.add(newRig.root);
    vehicleRigs[id] = newRig;

    if (wasCurrent) {
      currentModel = newRig;
      syncVisualTransform(lastNightFactor);
    }
    if (oldRig && oldRig !== newRig) {
      if (oldRig.root && oldRig.root.parent) oldRig.root.parent.remove(oldRig.root);
      disposeVehicleRig(oldRig);
    }
    if (newRig.source === "tripo-glb") {
      touchTripoLru(id);
      evictTripoRigsIfNeeded();
    }
    if (onModelLoadedCb) onModelLoadedCb(id, newRig.source, newRig);
  }

  const driftVfx = createDriftVfx(sharedTextures.softSmoke);
  rootGroup.add(driftVfx.group);

  const exhaustSparkVfx = createExhaustSparkVfx();
  rootGroup.add(exhaustSparkVfx.mesh);

  if (scene) scene.add(rootGroup);

  // Collision world (25m spatial hash)
  const colWorld = createCollisionWorld();
  if (Array.isArray(options.buildingOBBs)) colWorld.addOBBList(options.buildingOBBs);
  if (Array.isArray(options.buildingChunkMeshes)) {
    for (let i = 0; i < options.buildingChunkMeshes.length; i++) {
      colWorld.registerBuildingChunk(options.buildingChunkMeshes[i]);
    }
  }
  if (options.heroGroup) colWorld.registerHeroGroup(options.heroGroup);
  if (options.landMesh) colWorld.indexLandSeawall(options.landMesh);
  else colWorld.ensureFallbackShorelineWalls();

  // Traffic graph road-edge spatial index (for R rescue & street names)
  let roadSegData = new Float32Array(0);
  let roadSegElevY = new Float32Array(0);
  let roadSegNames = [];
  let roadSegCount = 0;
  const roadSegGrid = new Map();
  const geoGrid = new Map();

  function indexTrafficGraph(rawGraph) {
    roadSegGrid.clear();
    roadSegNames = [];
    roadSegCount = 0;
    if (!rawGraph || !Array.isArray(rawGraph.edges) || rawGraph.edges.length === 0) return;

    const nodes = Array.isArray(rawGraph.nodes) ? rawGraph.nodes : null;
    const rawSegs = [];
    const rawElevY = [];
    for (let i = 0; i < rawGraph.edges.length; i++) {
      const e = rawGraph.edges[i];
      if (!Array.isArray(e) || e.length < 6) continue;
      const fromNode = e[0] | 0;
      const halfW = clamp(Number(e[2]) || 6.0, 3.0, 18.0);
      const axis = Number(e[4]) ? 1 : 0;
      const pts = e[5];
      const ptsY = Array.isArray(e[8]) ? e[8] : null;
      const rawName = typeof e[8] === "string" ? e[8] : typeof e[9] === "string" ? e[9] : "";
      const name = rawName.trim() ? rawName.trim().toUpperCase() : "";
      if (!Array.isArray(pts) || pts.length < 4) continue;

      let reversed = false;
      if (nodes && nodes[fromNode]) {
        const fn = nodes[fromNode];
        const d0 = (pts[0] - fn[0]) ** 2 + (pts[1] - fn[1]) ** 2;
        const d1 = (pts[pts.length - 2] - fn[0]) ** 2 + (pts[pts.length - 1] - fn[1]) ** 2;
        if (d1 + 1.0 < d0) reversed = true;
      }

      const nPts = Math.floor(pts.length / 2);
      for (let s = 0; s < nPts - 1; s++) {
        const pa = reversed ? nPts - 1 - s : s;
        const pb = reversed ? nPts - 2 - s : s + 1;
        const ia = pa * 2;
        const ib = pb * 2;
        const ax = Number(pts[ia]);
        const az = Number(pts[ia + 1]);
        const bx = Number(pts[ib]);
        const bz = Number(pts[ib + 1]);
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (!Number.isFinite(len) || len < 1.0) continue;
        rawSegs.push(ax, az, bx, bz, dx / len, dz / len, halfW, axis);
        let segY = NaN;
        if (ptsY && pa < ptsY.length && pb < ptsY.length) {
          const ya = Number(ptsY[pa]);
          const yb = Number(ptsY[pb]);
          if (Number.isFinite(ya) && Number.isFinite(yb)) segY = 0.5 * (ya + yb);
        }
        rawElevY.push(segY);
        roadSegNames.push(name);
      }
    }

    roadSegData = new Float32Array(rawSegs);
    roadSegElevY = new Float32Array(rawElevY);
    roadSegCount = Math.floor(roadSegData.length / 8);

    for (let id = 0; id < roadSegCount; id++) {
      const o = id * 8;
      const minX = Math.floor(Math.min(roadSegData[o], roadSegData[o + 2]) * INV_TRAFFIC_CELL_SIZE);
      const maxX = Math.floor(Math.max(roadSegData[o], roadSegData[o + 2]) * INV_TRAFFIC_CELL_SIZE);
      const minZ = Math.floor(Math.min(roadSegData[o + 1], roadSegData[o + 3]) * INV_TRAFFIC_CELL_SIZE);
      const maxZ = Math.floor(Math.max(roadSegData[o + 1], roadSegData[o + 3]) * INV_TRAFFIC_CELL_SIZE);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const k = cellKey(cx, cz);
          let arr = roadSegGrid.get(k);
          if (!arr) {
            arr = [];
            roadSegGrid.set(k, arr);
          }
          arr.push(id);
        }
      }
    }
  }

  function distanceToNearestRoadEdge(x, z) {
    if (roadSegCount === 0) return Infinity;
    const gx = Math.floor(x * INV_TRAFFIC_CELL_SIZE);
    const gz = Math.floor(z * INV_TRAFFIC_CELL_SIZE);
    let bestSq = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = roadSegGrid.get(cellKey(gx + dx, gz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i] * 8;
          const ax = roadSegData[o], az = roadSegData[o + 1];
          const bx = roadSegData[o + 2], bz = roadSegData[o + 3];
          const abx = bx - ax, abz = bz - az;
          const l2 = abx * abx + abz * abz;
          if (l2 < 1e-4) continue;
          const t = clamp(((x - ax) * abx + (z - az) * abz) / l2, 0, 1);
          const qx = ax + abx * t;
          const qz = az + abz * t;
          const d2 = (x - qx) ** 2 + (z - qz) ** 2;
          if (d2 < bestSq) bestSq = d2;
        }
      }
    }
    return Math.sqrt(bestSq);
  }

  function indexBuildingData(bldgIndex, bldgMeta, addFallbackOBBs = false) {
    if (!bldgIndex || !bldgMeta) return;
    const count = Math.floor(bldgIndex.length / 6);
    for (let i = 0; i < count; i++) {
      const cx = bldgIndex[i * 6];
      const cz = bldgIndex[i * 6 + 1];
      const rad = bldgIndex[i * 6 + 2];
      const baseY = bldgIndex[i * 6 + 3];
      const topY = bldgIndex[i * 6 + 4];
      const metaIdx = Math.round(bldgIndex[i * 6 + 5]);
      const m = bldgMeta[metaIdx];

      if (m) {
        const st = stripHouseNumber(m[3]);
        if (st) {
          const k = cellKey(Math.floor(cx * INV_GEO_CELL_SIZE), Math.floor(cz * INV_GEO_CELL_SIZE));
          let cell = geoGrid.get(k);
          if (!cell) {
            cell = [];
            geoGrid.set(k, cell);
          }
          if (cell.length < 6) {
            cell.push({ x: cx, z: cz, street: st, district: typeof m[9] === "string" ? m[9] : "" });
          }
        }
      }

      if (addFallbackOBBs && rad > 3.5) {
        let half = rad * 0.50;
        if (roadSegCount > 0) {
          const roadDist = distanceToNearestRoadEdge(cx, cz);
          if (roadDist < half + 5.5) half = Math.max(0, roadDist - 5.5);
        }
        if (half >= 2.5) colWorld.addOBB(cx, cz, half, half, GRID_COS, GRID_SIN, baseY, topY);
      }
    }
  }

  if (options.trafficGraph) indexTrafficGraph(options.trafficGraph);
  if (options.bldgIndex && options.bldgMeta) {
    const hasChunks = Array.isArray(options.buildingChunkMeshes) && options.buildingChunkMeshes.length > 0;
    indexBuildingData(options.bldgIndex, options.bldgMeta, !hasChunks);
  }
  if (Array.isArray(options.heroCatalog) && !options.heroGroup) {
    for (let i = 0; i < options.heroCatalog.length; i++) {
      const h = options.heroCatalog[i];
      if (!h || !Number.isFinite(h.cx) || !Number.isFinite(h.cz)) continue;
      const half = Math.max(6, (h.rad || 24) * 0.52);
      colWorld.addOBB(h.cx, h.cz, half, half, GRID_COS, GRID_SIN, h.baseY ?? 0, h.topY ?? 200);
    }
  }

  // ==========================================================================
  // VEHICLE RUNTIME STATE (Strictly primitive numbers -> 0 GC allocations!)
  // ==========================================================================
  let active = Boolean(options.active);
  let visible = active;
  let vehicleType = resolveVehicleId(options.vehicleType || "taxi");
  let currentModel = ensureVehicleRig(vehicleType);
  let currentSpec = VEHICLE_SPECS[vehicleType];
  currentModel.root.visible = true;
  rootGroup.visible = visible;

  let cameraMode = CAMERA_MODES.includes(options.cameraMode) ? options.cameraMode : "chase";

  // World pose & linear/angular velocity
  let posX = Number.isFinite(options.startX) ? options.startX : 28.0;
  let posZ = Number.isFinite(options.startZ) ? options.startZ : -10.0;
  let posY = 0.28;
  let velX = 0.0;
  let velY = 0.0;
  let velZ = 0.0;
  let headingRad = Number.isFinite(options.startHeading) ? options.startHeading : Math.atan2(GRID_SIN, -GRID_COS);
  let yawRate = 0.0;
  let steerAngle = 0.0;
  let wheelSpinRad = 0.0;
  let prevFwdSpeed = 0.0;
  let prevLatSpeed = 0.0;
  let isAirborne = false;

  // Surface pitch/roll, chassis suspension & 4-corner independent wheel suspension travel!
  let groundPitch = 0.0;
  let groundRoll = 0.0;
  let suspPitch = 0.0;
  let suspPitchVel = 0.0;
  let suspRoll = 0.0;
  let suspRollVel = 0.0;
  let suspBounceY = 0.0;
  let suspBounceVel = 0.0;

  let wheelSuspFL = 0.0;
  let wheelSuspFR = 0.0;
  let wheelSuspRL = 0.0;
  let wheelSuspRR = 0.0;

  let prevSurfaceY = 0.28;
  let prevOnSidewalk = false;
  let currentGroundY = 0.0;
  let currentOnElevated = false;
  let currentOnTunnel = false;
  let currentInTunnel = false;
  let currentTunnelCeilingY = Infinity;
  let currentDeckName = "";
  let currentSurfaceType = "road";

  // 120 Hz fixed-timestep accumulator & pre-allocated interpolation poses (ZERO GC!)
  let physAccum = 0.0;
  let lastInterpAlpha = 1.0;
  let lastSubstepCount = 0;
  const _prevPose = {
    x: posX, y: posY, z: posZ,
    heading: headingRad,
    groundPitch: 0.0, groundRoll: 0.0,
    suspPitch: 0.0, suspRoll: 0.0, suspBounceY: 0.0,
    steerAngle: 0.0, wheelRoll: 0.0,
    susp0: 0.0, susp1: 0.0, susp2: 0.0, susp3: 0.0,
  };
  const _currPose = {
    x: posX, y: posY, z: posZ,
    heading: headingRad,
    groundPitch: 0.0, groundRoll: 0.0,
    suspPitch: 0.0, suspRoll: 0.0, suspBounceY: 0.0,
    steerAngle: 0.0, wheelRoll: 0.0,
    susp0: 0.0, susp1: 0.0, susp2: 0.0, susp3: 0.0,
  };
  const _renderPose = {
    x: posX, y: posY, z: posZ,
    heading: headingRad,
    groundPitch: 0.0, groundRoll: 0.0,
    suspPitch: 0.0, suspRoll: 0.0, suspBounceY: 0.0,
    steerAngle: 0.0, wheelRoll: 0.0,
    susp0: 0.0, susp1: 0.0, susp2: 0.0, susp3: 0.0,
  };

  function snapshotPose(dst) {
    dst.x = posX;
    dst.y = posY;
    dst.z = posZ;
    dst.heading = headingRad;
    dst.groundPitch = groundPitch;
    dst.groundRoll = groundRoll;
    dst.suspPitch = suspPitch;
    dst.suspRoll = suspRoll;
    dst.suspBounceY = suspBounceY;
    dst.steerAngle = steerAngle;
    dst.wheelRoll = wheelSpinRad;
    dst.susp0 = wheelSuspFL;
    dst.susp1 = wheelSuspFR;
    dst.susp2 = wheelSuspRL;
    dst.susp3 = wheelSuspRR;
  }

  function resetInterpolationPose() {
    physAccum = 0.0;
    lastInterpAlpha = 1.0;
    lastSubstepCount = 0;
    snapshotPose(_prevPose);
    snapshotPose(_currPose);
    snapshotPose(_renderPose);
  }

  function interpolatePose(alpha) {
    const a = clamp(alpha, 0.0, 1.0);
    _renderPose.x = _prevPose.x + (_currPose.x - _prevPose.x) * a;
    _renderPose.y = _prevPose.y + (_currPose.y - _prevPose.y) * a;
    _renderPose.z = _prevPose.z + (_currPose.z - _prevPose.z) * a;
    _renderPose.heading = wrapAnglePi(_prevPose.heading + wrapAnglePi(_currPose.heading - _prevPose.heading) * a);
    _renderPose.groundPitch = _prevPose.groundPitch + (_currPose.groundPitch - _prevPose.groundPitch) * a;
    _renderPose.groundRoll = _prevPose.groundRoll + (_currPose.groundRoll - _prevPose.groundRoll) * a;
    _renderPose.suspPitch = _prevPose.suspPitch + (_currPose.suspPitch - _prevPose.suspPitch) * a;
    _renderPose.suspRoll = _prevPose.suspRoll + (_currPose.suspRoll - _prevPose.suspRoll) * a;
    _renderPose.suspBounceY = _prevPose.suspBounceY + (_currPose.suspBounceY - _prevPose.suspBounceY) * a;
    _renderPose.steerAngle = _prevPose.steerAngle + (_currPose.steerAngle - _prevPose.steerAngle) * a;
    _renderPose.wheelRoll = _prevPose.wheelRoll + (_currPose.wheelRoll - _prevPose.wheelRoll) * a;
    _renderPose.susp0 = _prevPose.susp0 + (_currPose.susp0 - _prevPose.susp0) * a;
    _renderPose.susp1 = _prevPose.susp1 + (_currPose.susp1 - _prevPose.susp1) * a;
    _renderPose.susp2 = _prevPose.susp2 + (_currPose.susp2 - _prevPose.susp2) * a;
    _renderPose.susp3 = _prevPose.susp3 + (_currPose.susp3 - _prevPose.susp3) * a;
  }

  // Gameplay, chassis integrity, brake heat, exhaust backfire & lighting state
  let health01 = 1.0;
  let boost01 = 1.0;
  let boosting = false;
  let boostVisual01 = 0.0;
  const vehicleUpgrades = {
    nitroMk2: false,
    armorMk2: false,
    vipTuning: false,
  };
  let drifting = false;
  let slipRatio = 0.0;
  let slipAngleRad = 0.0;
  let brakeHeat01 = 0.0;
  let backfireTimer = 0.0;
  let backfirePop = 0.0;
  let prevGearVal = 1;
  let prevThrottleIn = 0.0;
  let headlightsOn = true;
  let sirenOn = false;
  let hornActive = false;
  let turnSignal = 0;
  let blinkPhase = 0.0;
  let sirenClock = 0.0;
  let lastNightFactor = 0.0;
  let impactIntensity = 0.0;
  let impactSmokeCooldown = 0.0;
  let bldgRamCooldown = 0.0;
  let curbBumpIntensity = 0.0;
  let collisionCount = 0;
  let worldEventSeq = 0;
  let pedComboCount = 0;
  let pedComboTimer = 0.0;
  let pedToastHoldTimer = 0.0;
  let lastPedToastText = "";
  let cachedImpactToastEl = null;
  let gear = 1;
  let rpm01 = 0.16;

  // Chase camera critically-damped spring & mouse-drag orbit state (ZERO GC!)
  let camSnapped = false;
  let camOrbitYaw = 0.0;
  let camOrbitPitch = 0.0;
  let camOrbitIdle = 0.0;
  let camShake = 0.0;
  let camFollowYaw = headingRad;
  let camSmoothDt = 1 / 60;
  let camArmScale = 1.0;
  let camVelX = 0.0;
  let camVelY = 0.0;
  let camVelZ = 0.0;
  let camLookVelX = 0.0;
  let camLookVelY = 0.0;
  let camLookVelZ = 0.0;
  let isDraggingCam = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  const _camPos = new THREE.Vector3();
  const _camLook = new THREE.Vector3();
  const _camDesiredPos = new THREE.Vector3();
  const _camDesiredLook = new THREE.Vector3();
  let currentFov = 54.0;
  const FOV_PUNCH_DURATION = 0.11;
  let fovPunchAmp = 0.0;
  let fovPunchTimer = 0.0;

  let geoTimer = 99.0;
  let cachedStreetName = "FIFTH AVE";
  let cachedNeighborhood = "Midtown Manhattan";

  // Pre-allocated scratch structs (ZERO allocations inside step!)
  const _surfCenter = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _surfFront = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _surfRear = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _surfLeft = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _surfRight = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _surfCam = { y: 0.28, groundY: 0, onElevated: false, onTunnel: false, inTube: false, ceilingY: Infinity, wallClampX: NaN, wallClampZ: NaN, isSidewalk: false, isBridge: false, deckName: "", type: "road" };
  const _colOut = { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0, maxPen: 0, isBuildingWall: false, hitX: NaN, hitZ: NaN };
  const _bldgRamPos = new THREE.Vector3();
  const _pedHitScratch = {
    hit: false,
    count: 0,
    launchedCount: 0,
    intensity: 0,
    maxLaunchSpeed: 0,
    airborneCount: 0,
    x: 0,
    y: 0,
    z: 0,
  };
  const _pedAudioEvent = {
    type: "pedestrian",
    intensity: 0,
    count: 0,
    speedKmh: 0,
    x: 0,
    y: 0,
    z: 0,
  };
  const _carTrafficState = {
    x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0,
    dirX: 0, dirZ: 1, headingRad: 0,
    radius: 1.15, halfLen: 2.44, halfWidth: 0.97,
    mass: 1680, vehicleType: "taxi",
    isPlayer: true, active: true,
    _pedHit: _pedHitScratch,
  };
  const _lastWorldEvent = { type: "", intensity: 0, count: 0, comboCount: 0, speedKmh: 0, label: "", x: 0, y: 0, z: 0, seq: 0 };
  const _headlightState = {
    pos: new THREE.Vector3(),
    dir: new THREE.Vector3(0, -0.06, 1),
    leftPos: new THREE.Vector3(),
    rightPos: new THREE.Vector3(),
    active: false,
    intensity: 0.0,
  };
  const _telemetry = {
    active: false,
    mph: 0,
    kmh: 0,
    speedMs: 0,
    gear: 1,
    rpm01: 0.16,
    headingRad: 0,
    x: 0,
    y: 0,
    z: 0,
    elevationAboveGround: 0,
    onElevatedDeck: false,
    onTunnel: false,
    inTunnel: false,
    streetName: "FIFTH AVE",
    neighborhood: "Midtown Manhattan",
    vehicleType: "taxi",
    vehicleLabel: VEHICLE_SPECS.taxi.label,
    vehicleClass: VEHICLE_SPECS.taxi.classLabel,
    rigSource: "procedural",
    cameraMode: "chase",
    cameraModeLabel: CAMERA_LABELS.chase,
    drifting: false,
    slipRatio: 0,
    slipAngleRad: 0,
    health01: 1.0,
    brakeHeat01: 0.0,
    backfirePop: 0.0,
    boost01: 1.0,
    boosting: false,
    nitroMk2: false,
    armorMk2: false,
    vipTuning: false,
    headlightsOn: true,
    sirenOn: false,
    throttle: 0,
    brake: 0,
    steerAngle: 0,
    handbrake: false,
    reversing: false,
    hornActive: false,
    impactIntensity: 0,
    curbBump: 0,
    turnSignal: 0,
    surfaceType: "road",
    isAirborne: false,
    wheelSuspFL: 0,
    wheelSuspFR: 0,
    wheelSuspRL: 0,
    wheelSuspRR: 0,
    worldEventSeq: 0,
    lastWorldEvent: _lastWorldEvent,
  };

  // Keyboard & programmatic input state
  const keys = {
    up: false,
    down: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
    horn: false,
  };
  let progInputActive = false;
  const progInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    boost: false,
    horn: false,
  };

  // ==========================================================================
  // MULTI-LEVEL SURFACE SAMPLER (Terrain + Sidewalks + Viaducts + 5 Bridges!)
  // ==========================================================================
  function sampleTerrainFallback(x, z) {
    if (sampleTerrainCb) {
      const v = sampleTerrainCb(x, z);
      if (Number.isFinite(v)) return v;
    }
    return 0.0;
  }

  function sampleBuiltInBridges(x, z, currentY, out) {
    for (let i = 0; i < BUILTIN_BRIDGES.length; i++) {
      const br = BUILTIN_BRIDGES[i];
      const dx = x - br.cx;
      const dz = z - br.cz;
      const lx = dx * br.ux + dz * br.uz;
      if (Math.abs(lx) > br.halfL + 12.0) continue;
      const lz = dx * br.rx + dz * br.rz;
      const absLz = Math.abs(lz);

      if (br.twinLaneMinAbsZ > 0) {
        if (absLz < br.twinLaneMinAbsZ || absLz > br.twinLaneMaxAbsZ) continue;
      } else if (absLz > br.halfW + 1.5) {
        continue;
      }

      const clampedLx = clamp(lx, -br.halfL, br.halfL);
      const deckY = br.deckY(clampedLx, br.length) + br.deckTopOffset;
      if (Math.abs(currentY - deckY) < 6.5) {
        out.y = deckY;
        out.onElevated = true;
        out.isBridge = true;
        out.isSidewalk = false;
        out.deckName = br.name;
        out.type = "bridge";
        return true;
      }
    }
    return false;
  }

  function querySurface(x, z, hintY, out) {
    const baseTerrainY = sampleTerrainFallback(x, z);
    out.groundY = baseTerrainY;
    out.y = baseTerrainY + ROAD_SURFACE_OFFSET;
    out.onElevated = false;
    out.onTunnel = false;
    out.inTube = false;
    out.ceilingY = Infinity;
    out.wallClampX = NaN;
    out.wallClampZ = NaN;
    out.isSidewalk = false;
    out.isBridge = false;
    out.deckName = "";
    out.type = "road";

    // Check dedicated Manhattan tunnels & sunken underpasses first when registered
    if (tunnelWaterfrontSys && typeof tunnelWaterfrontSys.sampleTunnelHeight === "function") {
      const tRes = tunnelWaterfrontSys.sampleTunnelHeight(x, z, hintY);
      if (tRes && tRes.onTunnel && Number.isFinite(tRes.y)) {
        out.y = tRes.y;
        out.onTunnel = true;
        out.inTube = Boolean(tRes.inTube);
        out.ceilingY = Number.isFinite(tRes.ceilingY) ? tRes.ceilingY : Infinity;
        out.wallClampX = Number.isFinite(tRes.wallClampX) ? tRes.wallClampX : NaN;
        out.wallClampZ = Number.isFinite(tRes.wallClampZ) ? tRes.wallClampZ : NaN;
        out.onElevated = false;
        out.isBridge = false;
        out.isSidewalk = false;
        out.deckName = tRes.name || "TUNNEL";
        out.type = out.inTube ? "tunnel" : "tunnel_ramp";
        return out;
      }
    }

    if (sampleSurfaceCb) {
      const res = sampleSurfaceCb(x, z, hintY);
      if (typeof res === "number" && Number.isFinite(res)) {
        out.y = res;
        out.onElevated = res > baseTerrainY + 1.45;
        out.isSidewalk = !out.onElevated && res > baseTerrainY + 0.36;
        out.type = out.onElevated ? "viaduct" : out.isSidewalk ? "sidewalk" : "road";
      } else if (res && typeof res === "object") {
        const sy = Number.isFinite(res.y)
          ? res.y
          : Number.isFinite(res.surfaceY)
          ? res.surfaceY
          : out.y;
        const gy = Number.isFinite(res.groundY) ? res.groundY : baseTerrainY;
        out.y = sy;
        out.groundY = gy;
        out.onElevated = Boolean(
          res.onElevatedDeck || res.onElevated || res.isBridge || sy > gy + 1.45
        );
        out.isBridge = Boolean(res.isBridge || res.type === "bridge");
        out.isSidewalk = Boolean(res.isSidewalk || res.type === "sidewalk" || (!out.onElevated && sy > gy + 0.36));
        out.deckName = res.deckName || res.streetName || res.name || "";
        out.type = res.type || (out.isBridge ? "bridge" : out.onElevated ? "viaduct" : out.isSidewalk ? "sidewalk" : "road");
      }
    }

    if (!out.onElevated) {
      sampleBuiltInBridges(x, z, hintY, out);
    }

    // Blend drivable 3D collapsed-building rubble height into ground elevation!
    if (
      !out.onElevated &&
      !out.onTunnel &&
      buildingDestructionSys &&
      typeof buildingDestructionSys.sampleRubbleHeight === "function"
    ) {
      const rRes = buildingDestructionSys.sampleRubbleHeight(x, z);
      if (rRes && rRes.onRubble && Number.isFinite(rRes.y) && rRes.y > out.y) {
        const localH = rRes.y - out.y;
        // Tall tactical rubble cores block cars cleanly; skirts (< 1.05m) remain bumpy & driveable
        if (localH <= 1.05) {
          out.y = rRes.y;
          out.isSidewalk = false;
          out.type = "rubble";
        } else {
          out.type = "rubble_tall";
        }
      }
    }

    // Apply true 3D sunken road crater depth offset & rim bump (surface roads only)
    if (
      !out.onElevated &&
      !out.onTunnel &&
      roadCratersSys &&
      typeof roadCratersSys.sampleCraterAt === "function"
    ) {
      const cRes = roadCratersSys.sampleCraterAt(x, z);
      if (cRes && cRes.inCrater) {
        out.y += cRes.depthOffset + cRes.rimBump;
        out.craterSlowdown = cRes.slowdown;
        out.inCrater = true;
      } else {
        out.craterSlowdown = 1.0;
        out.inCrater = false;
      }
    } else {
      out.craterSlowdown = 1.0;
      out.inCrater = false;
    }
    return out;
  }

  function collideBuiltInBridgeGuardrails(x, z, y, radius, out) {
    out.hit = false;
    for (let i = 0; i < BUILTIN_BRIDGES.length; i++) {
      const br = BUILTIN_BRIDGES[i];
      const dx = x - br.cx;
      const dz = z - br.cz;
      const lx = dx * br.ux + dz * br.uz;
      if (Math.abs(lx) > br.halfL) continue;
      const lz = dx * br.rx + dz * br.rz;
      const absLz = Math.abs(lz);
      if (absLz > br.outerRailAbsZ + 4.0) continue;
      const deckY = br.deckY(lx, br.length) + br.deckTopOffset;
      if (Math.abs(y - deckY) > 5.5) continue;

      const outerLimit = br.outerRailAbsZ - radius;
      if (absLz > outerLimit) {
        const sign = lz >= 0 ? -1 : 1;
        const pen = absLz - outerLimit;
        out.hit = true;
        out.nx = br.rx * sign;
        out.nz = br.rz * sign;
        out.pushX = out.nx * pen;
        out.pushZ = out.nz * pen;
        out.maxPen = pen;
        return true;
      }

      if (br.innerRailAbsZ > 0) {
        const innerLimit = br.innerRailAbsZ + radius;
        if (absLz < innerLimit) {
          const sign = lz >= 0 ? 1 : -1;
          const pen = innerLimit - absLz;
          out.hit = true;
          out.nx = br.rx * sign;
          out.nz = br.rz * sign;
          out.pushX = out.nx * pen;
          out.pushZ = out.nz * pen;
          out.maxPen = pen;
          return true;
        }
      }
    }
    return false;
  }

  // ==========================================================================
  // LIVE REVERSE-GEOCODING
  // ==========================================================================
  function updateReverseGeocode() {
    cachedNeighborhood = lookupNeighborhood(posX, posZ);

    if ((currentOnElevated || currentOnTunnel) && currentDeckName) {
      cachedStreetName = currentDeckName.toUpperCase();
      return;
    }

    let edgeAxis = -1;
    if (roadSegCount > 0) {
      const gx = Math.floor(posX * INV_TRAFFIC_CELL_SIZE);
      const gz = Math.floor(posZ * INV_TRAFFIC_CELL_SIZE);
      let bestSq = 48 * 48;
      let bestId = -1;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = roadSegGrid.get(cellKey(gx + dx, gz + dz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const id = list[i];
            const o = id * 8;
            const ax = roadSegData[o], az = roadSegData[o + 1];
            const bx = roadSegData[o + 2], bz = roadSegData[o + 3];
            const abx = bx - ax, abz = bz - az;
            const l2 = abx * abx + abz * abz;
            if (l2 < 1e-4) continue;
            const t = clamp(((posX - ax) * abx + (posZ - az) * abz) / l2, 0, 1);
            const qx = ax + abx * t;
            const qz = az + abz * t;
            const d2 = (posX - qx) ** 2 + (posZ - qz) ** 2;
            if (d2 < bestSq) {
              bestSq = d2;
              bestId = id;
            }
          }
        }
      }
      if (bestId >= 0) {
        edgeAxis = roadSegData[bestId * 8 + 7];
        const edgeName = roadSegNames[bestId];
        if (edgeName) {
          cachedStreetName = edgeName;
          return;
        }
      }
    }

    if (geoGrid.size > 0) {
      const hx = Math.sin(headingRad);
      const hz = Math.cos(headingRad);
      const headingIsAve = edgeAxis >= 0 ? edgeAxis === 0 : Math.abs(hx * GRID_SIN - hz * GRID_COS) >= 0.62;
      const gx = Math.floor(posX * INV_GEO_CELL_SIZE);
      const gz = Math.floor(posZ * INV_GEO_CELL_SIZE);
      let bestScore = Infinity;
      let bestSt = "";
      let bestDist = "";
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const cell = geoGrid.get(cellKey(gx + dx, gz + dz));
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const rec = cell[i];
            const d = Math.hypot(posX - rec.x, posZ - rec.z);
            if (d > 85) continue;
            const looksAve =
              rec.street.includes("AVE") ||
              rec.street.includes("BROADWAY") ||
              rec.street.includes("PKWY") ||
              rec.street.includes("DR");
            const axisPenalty = looksAve === headingIsAve ? 0 : 28;
            const score = d + axisPenalty;
            if (score < bestScore) {
              bestScore = score;
              bestSt = rec.street;
              bestDist = rec.district;
            }
          }
        }
      }
      if (bestSt) {
        cachedStreetName = bestSt;
        if (bestDist) {
          const paren = bestDist.indexOf("(");
          cachedNeighborhood = (paren > 0 ? bestDist.slice(0, paren) : bestDist).trim();
        }
        return;
      }
    }

    cachedStreetName = estimateManhattanStreetAnalytical(posX, posZ, headingRad);
  }

  // ==========================================================================
  // INSTANT RESCUE / RESET ONTO NEAREST DRIVABLE ROAD LANE (`R` -> heals chassis!)
  // ==========================================================================
  function resetToNearestRoad(nearX = posX, nearZ = posZ) {
    let bestX = nearX;
    let bestZ = nearZ;
    let bestDx = GRID_SIN;
    let bestDz = -GRID_COS;
    let bestElevY = NaN;
    let bestDistSq = Infinity;

    if (roadSegCount > 0) {
      const gx = Math.floor(nearX * INV_TRAFFIC_CELL_SIZE);
      const gz = Math.floor(nearZ * INV_TRAFFIC_CELL_SIZE);
      for (let ring = 0; ring <= 4 && !Number.isFinite(bestDistSq); ring++) {
        const span = ring === 0 ? 1 : ring * 2 + 1;
        for (let dx = -span; dx <= span; dx++) {
          for (let dz = -span; dz <= span; dz++) {
            const list = roadSegGrid.get(cellKey(gx + dx, gz + dz));
            if (!list) continue;
            for (let i = 0; i < list.length; i++) {
              const id = list[i];
              const o = id * 8;
              const ax = roadSegData[o], az = roadSegData[o + 1];
              const bx = roadSegData[o + 2], bz = roadSegData[o + 3];
              const abx = bx - ax, abz = bz - az;
              const l2 = abx * abx + abz * abz;
              if (l2 < 1.0) continue;
              const t = clamp(((nearX - ax) * abx + (nearZ - az) * abz) / l2, 0.08, 0.92);
              const qx = ax + abx * t;
              const qz = az + abz * t;
              const segElev = roadSegElevY[id];
              const isSegElev = Number.isFinite(segElev);
              const layerPenalty = isSegElev !== currentOnElevated ? 144.0 : 0.0;
              const d2 = (nearX - qx) ** 2 + (nearZ - qz) ** 2 + layerPenalty;
              if (d2 < bestDistSq) {
                bestDistSq = d2;
                bestX = qx;
                bestZ = qz;
                bestDx = roadSegData[o + 4];
                bestDz = roadSegData[o + 5];
                bestElevY = segElev;
              }
            }
          }
        }
      }
      if (!Number.isFinite(bestDistSq)) {
        for (let id = 0; id < roadSegCount; id++) {
          const o = id * 8;
          const mx = 0.5 * (roadSegData[o] + roadSegData[o + 2]);
          const mz = 0.5 * (roadSegData[o + 1] + roadSegData[o + 3]);
          const d2 = (nearX - mx) ** 2 + (nearZ - mz) ** 2;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestX = mx;
            bestZ = mz;
            bestDx = roadSegData[o + 4];
            bestDz = roadSegData[o + 5];
            bestElevY = roadSegElevY[id];
          }
        }
      }
    }

    if (!Number.isFinite(bestDistSq)) {
      for (let r = 0; r < FALLBACK_MANHATTAN_ROADS.length; r++) {
        const pts = FALLBACK_MANHATTAN_ROADS[r].pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const l2 = abx * abx + abz * abz;
          if (l2 < 1.0) continue;
          const t = clamp(((nearX - a.x) * abx + (nearZ - a.z) * abz) / l2, 0.05, 0.95);
          const qx = a.x + abx * t;
          const qz = a.z + abz * t;
          const d2 = (nearX - qx) ** 2 + (nearZ - qz) ** 2;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            const len = Math.sqrt(l2);
            bestX = qx;
            bestZ = qz;
            bestDx = abx / len;
            bestDz = abz / len;
          }
        }
      }
    }

    posX = bestX;
    posZ = bestZ;
    headingRad = Math.atan2(bestDx, bestDz);
    velX = 0;
    velY = 0;
    velZ = 0;
    yawRate = 0;
    steerAngle = 0;
    prevFwdSpeed = 0;
    prevLatSpeed = 0;
    isAirborne = false;
    drifting = false;
    slipRatio = 0;
    slipAngleRad = 0;
    health01 = 1.0; // Reset chassis integrity cleanly on R rescue!
    brakeHeat01 = 0;
    backfireTimer = 0;
    suspPitch = 0; suspPitchVel = 0;
    suspRoll = 0; suspRollVel = 0;
    suspBounceY = 0; suspBounceVel = 0;
    wheelSuspFL = wheelSuspFR = wheelSuspRL = wheelSuspRR = 0;

    const hintY = Number.isFinite(bestElevY) ? bestElevY : sampleTerrainFallback(posX, posZ) + ROAD_SURFACE_OFFSET;
    querySurface(posX, posZ, hintY, _surfCenter);
    posY = _surfCenter.y;
    prevSurfaceY = posY;
    currentGroundY = _surfCenter.groundY;
    currentOnElevated = _surfCenter.onElevated;
    currentOnTunnel = _surfCenter.onTunnel;
    currentInTunnel = _surfCenter.inTube;
    currentTunnelCeilingY = _surfCenter.ceilingY;
    currentDeckName = _surfCenter.deckName;
    currentSurfaceType = _surfCenter.type;
    camSnapped = false;
    camOrbitYaw = 0;
    camOrbitPitch = 0;
    camFollowYaw = headingRad;
    camVelX = camVelY = camVelZ = 0;
    camLookVelX = camLookVelY = camLookVelZ = 0;
    resetInterpolationPose();
    _telemetry.x = posX;
    _telemetry.y = posY;
    _telemetry.z = posZ;
    _telemetry.headingRad = headingRad;
    _telemetry.onElevatedDeck = currentOnElevated;
    _telemetry.onTunnel = currentOnTunnel;
    _telemetry.inTunnel = currentInTunnel;
    _telemetry.health01 = health01;
    driftVfx.clear();
    exhaustSparkVfx.clear();
    syncVisualTransform(lastNightFactor);
    updateReverseGeocode();
    _telemetry.streetName = cachedStreetName;
    _telemetry.neighborhood = cachedNeighborhood;

    return { x: posX, y: posY, z: posZ, headingRad, streetName: cachedStreetName, health01 };
  }

  function teleport(x, z, heading = headingRad, yHint = null) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    posX = x;
    posZ = z;
    if (Number.isFinite(heading)) headingRad = wrapAnglePi(heading);
    velX = 0;
    velY = 0;
    velZ = 0;
    yawRate = 0;
    steerAngle = 0;
    prevFwdSpeed = 0;
    prevLatSpeed = 0;
    isAirborne = false;
    drifting = false;
    slipRatio = 0;
    slipAngleRad = 0;
    suspPitch = 0; suspPitchVel = 0;
    suspRoll = 0; suspRollVel = 0;
    suspBounceY = 0; suspBounceVel = 0;
    wheelSuspFL = wheelSuspFR = wheelSuspRL = wheelSuspRR = 0;

    const hint = Number.isFinite(yHint) ? yHint : sampleTerrainFallback(posX, posZ) + ROAD_SURFACE_OFFSET;
    querySurface(posX, posZ, hint, _surfCenter);
    posY = Number.isFinite(yHint) ? Math.max(yHint, _surfCenter.y) : _surfCenter.y;
    prevSurfaceY = posY;
    currentGroundY = _surfCenter.groundY;
    currentOnElevated = _surfCenter.onElevated;
    currentOnTunnel = _surfCenter.onTunnel;
    currentInTunnel = _surfCenter.inTube;
    currentTunnelCeilingY = _surfCenter.ceilingY;
    currentDeckName = _surfCenter.deckName;
    currentSurfaceType = _surfCenter.type;
    camSnapped = false;
    camOrbitYaw = 0;
    camOrbitPitch = 0;
    camFollowYaw = headingRad;
    camVelX = camVelY = camVelZ = 0;
    camLookVelX = camLookVelY = camLookVelZ = 0;
    resetInterpolationPose();
    _telemetry.x = posX;
    _telemetry.y = posY;
    _telemetry.z = posZ;
    _telemetry.headingRad = headingRad;
    _telemetry.onElevatedDeck = currentOnElevated;
    _telemetry.onTunnel = currentOnTunnel;
    _telemetry.inTunnel = currentInTunnel;
    driftVfx.clear();
    exhaustSparkVfx.clear();
    syncVisualTransform(lastNightFactor);
    updateReverseGeocode();
    _telemetry.streetName = cachedStreetName;
    _telemetry.neighborhood = cachedNeighborhood;
  }

  // ==========================================================================
  // 6-CAR SHOWROOM SWITCHING, CAMERA MODES, LIGHTS & CONTROLS
  // ==========================================================================
  function setVehicleType(rawId) {
    const id = resolveVehicleId(rawId);
    if (!VEHICLE_SPECS[id]) return vehicleType;
    if (id !== vehicleType) {
      currentModel.root.visible = false;
      vehicleType = id;
      currentModel = ensureVehicleRig(id);
      currentSpec = VEHICLE_SPECS[id];
      currentModel.root.visible = true;
      health01 = 1.0;
      brakeHeat01 = 0.0;
      backfireTimer = 0.0;
      if (!currentSpec.hasSiren) sirenOn = false;
      camSnapped = false;
      syncVisualTransform(lastNightFactor);
      if (onVehicleChangeCb) onVehicleChangeCb(vehicleType);
    }
    return vehicleType;
  }

  function preloadAllVehicles() {
    for (let i = 0; i < VEHICLE_ORDER.length; i++) {
      ensureVehicleRig(VEHICLE_ORDER[i]);
    }
  }

  async function swapRigFromBuffer(rawId, arrayBuffer, calibrationOverride = null) {
    const id = resolveVehicleId(rawId);
    const glbRig = await parseTripoVehicleBuffer(arrayBuffer, VEHICLE_SPECS[id], sharedTextures, calibrationOverride);
    if (glbRig && !disposed) {
      installSwappedRig(id, glbRig);
    }
    return glbRig;
  }

  function setCameraMode(mode) {
    if (!CAMERA_MODES.includes(mode)) return cameraMode;
    cameraMode = mode;
    camSnapped = false;
    camOrbitYaw = 0;
    camOrbitPitch = 0;
    if (onCameraModeChangeCb) onCameraModeChangeCb(cameraMode);
    return cameraMode;
  }

  function cycleCameraMode() {
    const idx = (CAMERA_MODES.indexOf(cameraMode) + 1) % CAMERA_MODES.length;
    return setCameraMode(CAMERA_MODES[idx]);
  }

  function setHeadlights(on) {
    headlightsOn = Boolean(on);
    return headlightsOn;
  }

  function toggleHeadlights() {
    headlightsOn = !headlightsOn;
    return headlightsOn;
  }

  function setSiren(on) {
    sirenOn = Boolean(on);
    return sirenOn;
  }

  function toggleSiren() {
    sirenOn = !sirenOn;
    return sirenOn;
  }

  function setActive(isActive) {
    active = Boolean(isActive);
    visible = active;
    rootGroup.visible = visible;
    if (!active) {
      keys.up = keys.down = keys.left = keys.right = keys.handbrake = keys.boost = keys.horn = false;
      isDraggingCam = false;
      hornActive = false;
      pedComboCount = 0;
      pedComboTimer = 0.0;
      pedToastHoldTimer = 0.0;
      fovPunchAmp = 0.0;
      fovPunchTimer = 0.0;
      if (camera && Number.isFinite(camera.fov) && Math.abs(camera.fov - 50) > 0.1) {
        camera.fov = 50;
        camera.updateProjectionMatrix();
      }
    } else {
      camSnapped = false;
      resetInterpolationPose();
      if (audio) audio.initOnGesture();
    }
    return active;
  }

  // Parks the player vehicle visibly RIGHT THERE on the street when exiting to On-Foot Character Mode (`F` key)!
  function parkOnStreet() {
    velX = 0;
    velY = 0;
    velZ = 0;
    yawRate = 0;
    steerAngle = 0;
    prevFwdSpeed = 0;
    prevLatSpeed = 0;
    drifting = false;
    boosting = false;
    boostVisual01 = 0.0;
    slipRatio = 0;
    slipAngleRad = 0;
    brakeHeat01 = 0;
    backfireTimer = 0;
    gear = "N";
    rpm01 = 0.14;
    turnSignal = 0;
    clearInputs();
    isDraggingCam = false;
    pedComboCount = 0;
    pedComboTimer = 0.0;
    pedToastHoldTimer = 0.0;
    fovPunchAmp = 0.0;
    fovPunchTimer = 0.0;

    active = false;
    visible = true;
    rootGroup.visible = true;
    if (currentModel && currentModel.root) currentModel.root.visible = true;

    resetInterpolationPose();
    _telemetry.active = false;
    _telemetry.kmh = 0;
    _telemetry.mph = 0;
    _telemetry.speedMs = 0;
    _telemetry.gear = "N";
    _telemetry.rpm01 = 0.14;
    _telemetry.brake = 0;
    _telemetry.throttle = 0;
    _telemetry.reversing = false;
    _telemetry.drifting = false;
    _telemetry.boosting = false;
    _telemetry.x = posX;
    _telemetry.y = posY;
    _telemetry.z = posZ;
    _telemetry.headingRad = headingRad;

    driftVfx.clear();
    exhaustSparkVfx.clear();
    syncVisualTransform(lastNightFactor);

    const dirX = Math.sin(headingRad);
    const dirZ = Math.cos(headingRad);
    const leftX = dirZ;
    const leftZ = -dirX;
    return {
      parked: true,
      x: posX,
      y: posY,
      z: posZ,
      headingRad,
      vehicleType,
      label: currentSpec.label,
      leftDoorX: posX + leftX * 2.1,
      leftDoorZ: posZ + leftZ * 2.1,
    };
  }

  function getParkedState() {
    return {
      parked: !active && visible,
      active,
      visible,
      x: posX,
      y: posY,
      z: posZ,
      headingRad,
      vehicleType,
      label: currentSpec.label,
    };
  }

  const _charColOut = { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0, maxPen: 0, isBuildingWall: false, hitX: 0, hitZ: 0 };
  function resolveCharacterCollision(x, z, y, radius = 0.48, out = _charColOut) {
    colWorld.ensureLocalGeometryIndexed(x, z);
    const dst = out || _charColOut;
    dst.hit = false;
    dst.pushX = 0;
    dst.pushZ = 0;
    dst.nx = 0;
    dst.nz = 0;
    dst.maxPen = 0;
    if (colWorld.resolveCircle(x, z, y, radius, false, dst, buildingDestructionSys)) {
      return dst;
    }
    return null;
  }

  function sweepCameraArm(rx, rz, dirX, dirZ, maxDist, camY, pad = 0.55) {
    colWorld.ensureLocalGeometryIndexed(rx, rz);
    return colWorld.sweepCameraArm(rx, rz, dirX, dirZ, maxDist, camY, pad, buildingDestructionSys);
  }

  function setInput(inp) {
    if (!inp) {
      progInputActive = false;
      return;
    }
    progInputActive = true;
    progInput.throttle = clamp(Number(inp.throttle) || 0, 0, 1);
    progInput.brake = clamp(Number(inp.brake) || 0, 0, 1);
    progInput.steer = clamp(Number(inp.steer) || 0, -1, 1);
    progInput.handbrake = Boolean(inp.handbrake);
    progInput.boost = Boolean(inp.boost);
    progInput.horn = Boolean(inp.horn);
  }

  function clearInputs() {
    progInputActive = false;
    keys.up = keys.down = keys.left = keys.right = keys.handbrake = keys.boost = keys.horn = false;
    progInput.throttle = 0;
    progInput.brake = 0;
    progInput.steer = 0;
    progInput.handbrake = false;
    progInput.boost = false;
    progInput.horn = false;
    hornActive = false;
  }

  function isTypingInField() {
    if (typeof document === "undefined" || !document.activeElement) return false;
    const tag = document.activeElement.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function handleKeyDown(e) {
    if (!active || isTypingInField()) return;
    if (audio) audio.initOnGesture();

    const code = e.code;
    if (code === "KeyW" || code === "ArrowUp") {
      keys.up = true;
      e.preventDefault();
    } else if (code === "KeyS" || code === "ArrowDown") {
      keys.down = true;
      e.preventDefault();
    } else if (code === "KeyA" || code === "ArrowLeft") {
      keys.left = true;
      e.preventDefault();
    } else if (code === "KeyD" || code === "ArrowRight") {
      keys.right = true;
      e.preventDefault();
    } else if (code === "Space") {
      keys.handbrake = true;
      e.preventDefault();
    } else if (code === "ShiftLeft" || code === "ShiftRight") {
      keys.boost = true;
    } else if (code === "KeyH") {
      keys.horn = true;
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if (code === "KeyC" && !e.repeat) {
      cycleCameraMode();
      e.preventDefault();
    } else if (code === "KeyL" && !e.repeat) {
      if (currentSpec.hasSiren) {
        sirenOn = !sirenOn;
        if (sirenOn) headlightsOn = true;
      } else {
        headlightsOn = !headlightsOn;
      }
      e.preventDefault();
    } else if (((code === "KeyR" && e.shiftKey) || code === "Backspace") && !e.repeat) {
      resetToNearestRoad();
      e.preventDefault();
    } else if (!e.repeat) {
      // Digit1..6 select the 6 curated Showroom Vehicles!
      if (code === "Digit1") setVehicleType("taxi");
      else if (code === "Digit2") setVehicleType("police");
      else if (code === "Digit3") setVehicleType("supercar");
      else if (code === "Digit4") setVehicleType("porsche");
      else if (code === "Digit5") setVehicleType("muscle");
      else if (code === "Digit6") setVehicleType("gwagon");
    }
  }

  function handleKeyUp(e) {
    const code = e.code;
    if (code === "KeyW" || code === "ArrowUp") keys.up = false;
    else if (code === "KeyS" || code === "ArrowDown") keys.down = false;
    else if (code === "KeyA" || code === "ArrowLeft") keys.left = false;
    else if (code === "KeyD" || code === "ArrowRight") keys.right = false;
    else if (code === "Space") keys.handbrake = false;
    else if (code === "ShiftLeft" || code === "ShiftRight") keys.boost = false;
    else if (code === "KeyH") keys.horn = false;
  }

  function handleBlur() {
    keys.up = keys.down = keys.left = keys.right = keys.handbrake = keys.boost = keys.horn = false;
    isDraggingCam = false;
  }

  function handlePointerDown(e) {
    if (!active || cameraMode !== "chase") return;
    if (domElement && e.target !== domElement) return;
    if (audio) audio.initOnGesture();
    if (e.button === 0 || e.button === 2) {
      isDraggingCam = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      camOrbitIdle = 0;
    }
  }

  function handlePointerMove(e) {
    if (!active || !isDraggingCam) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    camOrbitYaw = clamp(camOrbitYaw - dx * 0.0052, -Math.PI * 0.92, Math.PI * 0.92);
    camOrbitPitch = clamp(camOrbitPitch + dy * 0.0038, -0.22, 0.72);
    camOrbitIdle = 0;
  }

  function handlePointerUp() {
    isDraggingCam = false;
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }
  if (domElement && typeof domElement.addEventListener === "function") {
    domElement.addEventListener("pointerdown", handlePointerDown);
  }

  // ==========================================================================
  // MASS-WEIGHTED COLLISION RESPONSE & WORLD PHYSICS DESTRUCTION HOOK
  // ==========================================================================
  function applyChassisDamage(normImpact, scale = 1.0) {
    if (normImpact <= 0.16) return;
    // Heavy vehicles (2,560 kg G63) resist structural deformation better than light track coupes (1,430 kg GT3)
    // Armor Mk.II cash-shop upgrade halves incoming chassis damage (doubles hull durability!)
    const massArmor = clamp(1750.0 / currentSpec.mass, 0.58, 1.28);
    const armorUpgradeMult = vehicleUpgrades.armorMk2 ? 0.5 : 1.0;
    const dmg = (normImpact - 0.16) * 0.14 * massArmor * scale * armorUpgradeMult;
    health01 = clamp(health01 - dmg, 0.05, 1.0);
  }

  function applyElasticBounce(nx, nz, pushX, pushZ, otherSpeed = 0, isTraffic = false) {
    posX += pushX;
    posZ += pushZ;

    const nLen = Math.hypot(nx, nz);
    if (nLen < 1e-4) return;
    const ux = nx / nLen;
    const uz = nz / nLen;

    const vn = velX * ux + velZ * uz;
    if (vn < 0) {
      const impactSpeed = -vn;
      const massDamp = clamp(1750.0 / currentSpec.mass, 0.72, 1.18);
      const restitution = (isTraffic ? 0.22 : impactSpeed > 14 ? 0.10 : 0.06) * massDamp;
      const jn = -(1.0 + restitution) * vn;
      const newVn = vn + jn;

      const tx = -uz;
      const tz = ux;
      const vt = velX * tx + velZ * tz;
      const mu = isTraffic ? 0.20 : 0.09;
      const fric = Math.min(Math.abs(vt), jn * mu);
      const newVt = vt > 0 ? vt - fric : vt < 0 ? vt + fric : 0;

      velX = ux * newVn + tx * newVt;
      velZ = uz * newVn + tz * newVt;

      const fx = Math.sin(headingRad);
      const fz = Math.cos(headingRad);
      const fDotN = fx * ux + fz * uz;
      if (!isTraffic && !wallDeflectedThisStep && fDotN < -0.015) {
        const fDotT = fx * tx + fz * tz;
        const tSign = fDotT >= 0 ? 1.0 : -1.0;
        const targetAng = Math.atan2(tx * tSign, tz * tSign);
        const angErr = wrapAnglePi(targetAng - headingRad);
        if (Math.abs(angErr) < 1.15) {
          headingRad = wrapAnglePi(headingRad + clamp(angErr, -0.09, 0.09) * 0.35);
          wallDeflectedThisStep = true;
        }
      }

      yawRate *= 0.65;
      const normImpact = clamp((impactSpeed + Math.abs(otherSpeed) * 0.25) / 22.0, 0.0, 1.0);
      if (normImpact > impactIntensity) impactIntensity = normImpact;
      if (normImpact > 0.12) {
        camShake = Math.min(0.55, camShake + normImpact * 0.34 * massDamp);
        suspBounceVel -= normImpact * 1.65;
        suspPitchVel += normImpact * 1.4;
        applyChassisDamage(normImpact, isTraffic ? 0.75 : 1.0);
        collisionCount++;
      }
    }
  }

  function populateSharedCarState(dirX, dirZ) {
    const spd = Math.hypot(velX, velZ);
    _carTrafficState.x = posX;
    _carTrafficState.y = posY;
    _carTrafficState.z = posZ;
    _carTrafficState.vx = velX;
    _carTrafficState.vz = velZ;
    _carTrafficState.speed = spd;
    _carTrafficState.dirX = dirX;
    _carTrafficState.dirZ = dirZ;
    _carTrafficState.headingRad = headingRad;
    _carTrafficState.radius = currentSpec.halfWidth + 0.15;
    _carTrafficState.halfLen = currentSpec.halfLen;
    _carTrafficState.halfWidth = currentSpec.halfWidth;
    _carTrafficState.mass = currentSpec.mass;
    _carTrafficState.vehicleType = vehicleType;
    _carTrafficState.active = active;
    return _carTrafficState;
  }

  function resolveAllCollisions(dirX, dirZ) {
    const rad = currentSpec.halfWidth * 0.95;
    const offset = Math.max(0.65, currentSpec.halfLen - rad);

    for (let iter = 0; iter < 3; iter++) {
      let anyHit = false;

      for (let c = -1; c <= 1; c++) {
        const cx = posX + dirX * (c * offset);
        const cz = posZ + dirZ * (c * offset);

        if (colWorld.resolveCircle(cx, cz, posY, rad, currentOnElevated, _colOut, buildingDestructionSys)) {
          // High-speed building wall ramming -> trigger real-time glass shatter, concrete chunks & blast scar!
          if (
            _colOut.isBuildingWall &&
            !currentOnElevated &&
            bldgRamCooldown <= 0.0 &&
            buildingDestructionSys &&
            typeof buildingDestructionSys.damageAtPoint === "function"
          ) {
            const nLen = Math.hypot(_colOut.nx, _colOut.nz);
            if (nLen > 1e-4) {
              const impactSpeed = -(velX * (_colOut.nx / nLen) + velZ * (_colOut.nz / nLen));
              const ramThreshold = vehicleType === "gwagon" || vehicleType === "muscle" ? 22.0 : 28.0;
              if (impactSpeed > ramThreshold) {
                bldgRamCooldown = 0.55;
                const hitX = Number.isFinite(_colOut.hitX) ? _colOut.hitX : cx - (_colOut.nx / nLen) * rad;
                const hitZ = Number.isFinite(_colOut.hitZ) ? _colOut.hitZ : cz - (_colOut.nz / nLen) * rad;
                _bldgRamPos.set(hitX, posY + Math.min(2.2, currentSpec.height * 0.85), hitZ);
                const ramRes = buildingDestructionSys.damageAtPoint(_bldgRamPos, {
                  radius: 4.8,
                  force: 22,
                  type: "vehicle_ram",
                });
                if (ramRes && ramRes.hit) {
                  const collapsedNow = ramRes.stage === 3 || Boolean(ramRes.collapsed);
                  const speedKmh = Math.hypot(velX, velZ) * 3.6;
                  camShake = Math.min(0.68, camShake + (collapsedNow ? 0.45 : 0.28));
                  worldEventSeq++;
                  _lastWorldEvent.type = collapsedNow ? "building_collapse" : "building_ram";
                  _lastWorldEvent.intensity = clamp(impactSpeed / 36.0, 0.55, 1.0);
                  _lastWorldEvent.count = 1;
                  _lastWorldEvent.comboCount = 0;
                  _lastWorldEvent.speedKmh = speedKmh;
                  _lastWorldEvent.label = collapsedNow ? "🏚 撞塌建筑结构!" : "💥 高速撞碎建筑外墙!";
                  _lastWorldEvent.x = _bldgRamPos.x;
                  _lastWorldEvent.y = _bldgRamPos.y;
                  _lastWorldEvent.z = _bldgRamPos.z;
                  _lastWorldEvent.seq = worldEventSeq;
                  if (onWorldEventCb) onWorldEventCb(_lastWorldEvent);
                }
              }
            }
          }
          applyElasticBounce(_colOut.nx, _colOut.nz, _colOut.pushX, _colOut.pushZ, 0, false);
          anyHit = true;
        }

        if (collideViaductCb) {
          const vRes = collideViaductCb(cx, cz, posY, rad);
          if (vRes && (vRes.hit || Number.isFinite(vRes.pushX) || Number.isFinite(vRes.clampedX))) {
            let px = 0, pz = 0;
            if (Number.isFinite(vRes.pushX) && Number.isFinite(vRes.pushZ)) {
              px = vRes.pushX;
              pz = vRes.pushZ;
            } else if (Number.isFinite(vRes.clampedX) && Number.isFinite(vRes.clampedZ)) {
              px = vRes.clampedX - cx;
              pz = vRes.clampedZ - cz;
            } else if (Number.isFinite(vRes.nx) && Number.isFinite(vRes.nz) && Number.isFinite(vRes.penetration)) {
              px = vRes.nx * vRes.penetration;
              pz = vRes.nz * vRes.penetration;
            }
            const nx = Number.isFinite(vRes.nx) ? vRes.nx : Number.isFinite(vRes.normalX) ? vRes.normalX : px;
            const nz = Number.isFinite(vRes.nz) ? vRes.nz : Number.isFinite(vRes.normalZ) ? vRes.normalZ : pz;
            if (px * px + pz * pz > 1e-8) {
              applyElasticBounce(nx, nz, px, pz, 0, false);
              anyHit = true;
            }
          }
        }

        if ((currentOnElevated || posY > currentGroundY + 5.0) && collideBuiltInBridgeGuardrails(cx, cz, posY, rad, _colOut)) {
          applyElasticBounce(_colOut.nx, _colOut.nz, _colOut.pushX, _colOut.pushZ, 0, false);
          anyHit = true;
        }
      }

      // Tunnel retaining walls, portal bumpers & Manhattan waterfront seawall guardrails
      if (
        tunnelWaterfrontSys &&
        typeof tunnelWaterfrontSys.resolveTunnelAndWaterfrontCollision === "function"
      ) {
        const twRes = tunnelWaterfrontSys.resolveTunnelAndWaterfrontCollision(
          posX,
          posZ,
          posY,
          velX,
          velZ,
          currentSpec.halfWidth,
          currentSpec.halfLen
        );
        if (twRes && twRes.hit) {
          let px = 0;
          let pz = 0;
          if (Number.isFinite(twRes.pushX) && Number.isFinite(twRes.pushZ)) {
            px = twRes.pushX;
            pz = twRes.pushZ;
          } else if (Number.isFinite(twRes.clampedX) && Number.isFinite(twRes.clampedZ)) {
            px = twRes.clampedX - posX;
            pz = twRes.clampedZ - posZ;
          } else if (Number.isFinite(twRes.x) && Number.isFinite(twRes.z)) {
            px = twRes.x - posX;
            pz = twRes.z - posZ;
          } else if (Number.isFinite(twRes.nx) && Number.isFinite(twRes.nz) && Number.isFinite(twRes.penetration)) {
            px = twRes.nx * twRes.penetration;
            pz = twRes.nz * twRes.penetration;
          }
          const nx = Number.isFinite(twRes.nx) ? twRes.nx : Number.isFinite(twRes.normalX) ? twRes.normalX : px;
          const nz = Number.isFinite(twRes.nz) ? twRes.nz : Number.isFinite(twRes.normalZ) ? twRes.normalZ : pz;
          if (px * px + pz * pz > 1e-8 || nx * nx + nz * nz > 1e-8) {
            applyElasticBounce(nx, nz, px, pz, 0, false);
            anyHit = true;
          } else if (Number.isFinite(twRes.vx) && Number.isFinite(twRes.vz)) {
            velX = twRes.vx;
            velZ = twRes.vz;
            anyHit = true;
          }
        }
      }

      if (!anyHit) break;
    }

    // Injectable AI NPC Traffic & Pedestrian Bowling collision hook
    if (resolveTrafficCb) {
      _pedHitScratch.hit = false;
      _pedHitScratch.count = 0;
      _pedHitScratch.launchedCount = 0;
      _pedHitScratch.intensity = 0;
      _pedHitScratch.maxLaunchSpeed = 0;
      _pedHitScratch.airborneCount = 0;
      _pedHitScratch.x = posX;
      _pedHitScratch.y = posY;
      _pedHitScratch.z = posZ;

      const tRes = resolveTrafficCb(populateSharedCarState(dirX, dirZ));
      if (tRes && tRes.hit) {
        let px = Number.isFinite(tRes.pushX) ? tRes.pushX : 0;
        let pz = Number.isFinite(tRes.pushZ) ? tRes.pushZ : 0;
        if (px === 0 && pz === 0 && Number.isFinite(tRes.nx) && Number.isFinite(tRes.nz)) {
          const pen = Number.isFinite(tRes.penetration) ? tRes.penetration : 0.35;
          px = tRes.nx * pen;
          pz = tRes.nz * pen;
        }
        const nx = Number.isFinite(tRes.nx) ? tRes.nx : px;
        const nz = Number.isFinite(tRes.nz) ? tRes.nz : pz;
        const otherSpd = Number.isFinite(tRes.otherSpeed) ? tRes.otherSpeed : 0;
        if (px * px + pz * pz > 1e-8 || nx * nx + nz * nz > 1e-8) {
          applyElasticBounce(nx, nz, px, pz, otherSpd, true);
        }
      }

      // Phase-9 GTA-7 Pedestrian Launch Feedback: subtle camera impact punch, 1.5s bowling combo toast, rich audio event!
      const pedHit = _pedHitScratch.hit
        ? _pedHitScratch
        : tRes && tRes.pedHit && tRes.pedHit.hit
        ? tRes.pedHit
        : null;
      if (pedHit && pedHit.hit) {
        const hitCount = Math.max(1, pedHit.count | 0);
        const launchCount = Math.max(0, pedHit.launchedCount | 0);
        const speedKmh = _carTrafficState.speed * 3.6;
        const pedImp = clamp(
          Number.isFinite(pedHit.intensity) ? pedHit.intensity : clamp(_carTrafficState.speed / 20.0, 0.28, 1.0),
          0.18,
          1.0
        );
        const hx = Number.isFinite(pedHit.x) ? pedHit.x : posX;
        const hy = Number.isFinite(pedHit.y) ? pedHit.y : posY;
        const hz = Number.isFinite(pedHit.z) ? pedHit.z : posZ;

        // 1) Crisp camera impact punch + micro-FOV elastic kick on launches (lighter shake for nudges)
        if (launchCount > 0) {
          triggerHitKick(clamp(pedImp + Math.min(0.25, (launchCount - 1) * 0.08), 0.35, 1.15));
        } else {
          const punchShake = clamp(0.08 + pedImp * 0.08 + Math.min(0.04, (hitCount - 1) * 0.02), 0.08, 0.18);
          camShake = clamp(camShake + punchShake, punchShake, Math.max(camShake, 0.18));
        }
        const massRecoil = clamp(1800.0 / currentSpec.mass, 0.65, 1.25);
        suspBounceVel -= clamp(0.26 + pedImp * 0.40, 0.24, 0.68) * massRecoil;
        suspPitchVel += clamp(0.16 + pedImp * 0.28, 0.14, 0.46) * massRecoil;
        if (pedImp * 0.35 > impactIntensity) impactIntensity = pedImp * 0.35;

        // 2) Clean Chinese multi-hit combo toast ("💥 撞飞路人!" or "💥 连续撞飞 ×3!" with 1.5s combo window)
        let toastText = "";
        if (launchCount > 0) {
          pedComboCount = pedComboTimer > 0 ? pedComboCount + launchCount : launchCount;
          pedComboTimer = 1.5;
          toastText = pedComboCount >= 2 ? `💥 连续撞飞 ×${pedComboCount}!` : "💥 撞飞路人!";
          lastPedToastText = toastText;
          pedToastHoldTimer = 1.35;

          if (typeof document !== "undefined") {
            if (!cachedImpactToastEl || !cachedImpactToastEl.isConnected) {
              cachedImpactToastEl = document.querySelector('[data-el="impact-toast"]');
            }
            if (cachedImpactToastEl) {
              cachedImpactToastEl.textContent = toastText;
              cachedImpactToastEl.className = "nyc-dhud-impact-toast is-show is-warn";
            }
          }
        }

        // 3) Rich pedestrian world event -> drivingAudio.triggerWorldEvent(...) & telemetry (0 GC!)
        _pedAudioEvent.intensity = pedImp;
        _pedAudioEvent.count = hitCount;
        _pedAudioEvent.speedKmh = speedKmh;
        _pedAudioEvent.x = hx;
        _pedAudioEvent.y = hy;
        _pedAudioEvent.z = hz;
        if (audio && typeof audio.triggerWorldEvent === "function") {
          audio.triggerWorldEvent(_pedAudioEvent);
        }

        worldEventSeq++;
        _lastWorldEvent.type = "pedestrian";
        _lastWorldEvent.intensity = pedImp;
        _lastWorldEvent.count = hitCount;
        _lastWorldEvent.comboCount = pedComboCount;
        _lastWorldEvent.speedKmh = speedKmh;
        _lastWorldEvent.label = toastText;
        _lastWorldEvent.x = hx;
        _lastWorldEvent.y = hy;
        _lastWorldEvent.z = hz;
        _lastWorldEvent.seq = worldEventSeq;
        if (onWorldEventCb) onWorldEventCb(_lastWorldEvent);
      }
    }

    // Injectable GTA World Props / Hydrants / Streetlamps / Trees / Parked Cars Physics Hook!
    if (collideWorldPropsCb) {
      const wRes = collideWorldPropsCb(populateSharedCarState(dirX, dirZ));
      if (wRes && wRes.hit) {
        const massRecoil = clamp(1800.0 / currentSpec.mass, 0.65, 1.32);

        // 1) Mass-weighted linear speed retention when plowing through breakable props
        if (Number.isFinite(wRes.speedScale) && wRes.speedScale < 1.0 && wRes.speedScale >= 0.0) {
          const drop = (1.0 - wRes.speedScale) * massRecoil;
          const effScale = clamp(1.0 - drop, 0.15, 1.0);
          velX *= effScale;
          velZ *= effScale;
        }

        // 2) Solid Tier-2 / Tier-3 elastic deflection (tree trunks, subway stairs, piers, parked cars)
        const px = Number.isFinite(wRes.pushX) ? wRes.pushX : 0;
        const pz = Number.isFinite(wRes.pushZ) ? wRes.pushZ : 0;
        if (px * px + pz * pz > 1e-8) {
          const nx = Number.isFinite(wRes.nx) ? wRes.nx : px;
          const nz = Number.isFinite(wRes.nz) ? wRes.nz : pz;
          applyElasticBounce(nx, nz, px, pz, 0, false);
        }

        // 3) Camera shake, suspension jolt & chassis integrity update
        const wImp = clamp(Number.isFinite(wRes.impactIntensity) ? wRes.impactIntensity : 0.25, 0, 1);
        const wShake = Number.isFinite(wRes.shake)
          ? wRes.shake
          : Number.isFinite(wRes.shakeIntensity)
          ? wRes.shakeIntensity
          : wImp * 0.28;
        if (wImp > impactIntensity) impactIntensity = wImp;
        if (wShake > 0.01) {
          camShake = Math.min(0.62, camShake + wShake * massRecoil);
          suspBounceVel -= wImp * 1.15;
        }
        applyChassisDamage(wImp, 0.65);
        collisionCount++;

        // 4) Forward specialized world destruction events to drivingAudio.js & HUD telemetry (0 GC!)
        const evList = wRes.events;
        if (Array.isArray(evList) && evList.length > 0) {
          for (let i = 0; i < evList.length; i++) {
            const ev = evList[i];
            if (!ev) continue;
            if (audio && typeof audio.triggerWorldEvent === "function") {
              audio.triggerWorldEvent(ev);
            }
            worldEventSeq++;
            _lastWorldEvent.type = typeof ev === "string" ? ev : ev.type || "";
            _lastWorldEvent.intensity = typeof ev === "object" && Number.isFinite(ev.intensity) ? ev.intensity : wImp;
            _lastWorldEvent.x = typeof ev === "object" && Number.isFinite(ev.x) ? ev.x : posX;
            _lastWorldEvent.y = typeof ev === "object" && Number.isFinite(ev.y) ? ev.y : posY;
            _lastWorldEvent.z = typeof ev === "object" && Number.isFinite(ev.z) ? ev.z : posZ;
            _lastWorldEvent.seq = worldEventSeq;
            if (onWorldEventCb) onWorldEventCb(_lastWorldEvent);
          }
        } else if (wRes.hitEvent || wRes.materialType) {
          const evType = typeof wRes.hitEvent === "string" ? wRes.hitEvent : wRes.materialType || "trash";
          if (audio && typeof audio.triggerWorldEvent === "function") {
            audio.triggerWorldEvent(evType, wImp);
          }
          worldEventSeq++;
          _lastWorldEvent.type = evType;
          _lastWorldEvent.intensity = wImp;
          _lastWorldEvent.x = posX;
          _lastWorldEvent.y = posY;
          _lastWorldEvent.z = posZ;
          _lastWorldEvent.seq = worldEventSeq;
          if (onWorldEventCb) onWorldEventCb(_lastWorldEvent);
        }
      }
    }
  }

  // ==========================================================================
  // VISUAL SYNC (INTERPOLATED 4-WHEEL THREE.BONE RIG + VFX + LIGHTS, 0 GC!)
  // ==========================================================================
  function syncVisualTransform(nightFactor) {
    lastNightFactor = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);
    const nf = lastNightFactor;

    const rx = _renderPose.x;
    const ry = _renderPose.y;
    const rz = _renderPose.z;
    const rHeading = _renderPose.heading;
    const rGroundPitch = _renderPose.groundPitch;
    const rGroundRoll = _renderPose.groundRoll;
    const rSuspBounceY = _renderPose.suspBounceY;
    const rSuspPitch = _renderPose.suspPitch;
    const rSuspRoll = _renderPose.suspRoll;
    const rSteerAngle = _renderPose.steerAngle;
    const rWheelRoll = _renderPose.wheelRoll;

    vehiclePivot.position.set(rx, ry, rz);
    vehiclePivot.rotation.set(rGroundPitch, rHeading, rGroundRoll, "YXZ");

    // 1. Animate ChassisBone (squat/dive, cornering roll, curb heave!)
    const ch = currentModel.bones ? currentModel.bones.chassis : currentModel.chassis;
    ch.position.y = clamp(rSuspBounceY, -0.18, 0.24);
    ch.rotation.x = clamp(rSuspPitch, -0.09, 0.09);
    ch.rotation.z = clamp(rSuspRoll, -0.12, 0.12);

    // 2. Animate TRUE 4-Wheel THREE.Bone Hierarchy:
    //    FL_SteerBone / FR_SteerBone -> Y steering knuckle + Y vertical suspension travel
    //    FL_WheelBone / FR_WheelBone -> X rolling spin
    //    RL_WheelBone / RR_WheelBone -> Y vertical suspension travel + X rolling spin
    const b = currentModel.bones;
    const restY = currentModel.wheelRestY;
    if (b && restY) {
      b.flSteer.rotation.y = rSteerAngle;
      b.frSteer.rotation.y = rSteerAngle;
      b.flSteer.position.y = restY.fl + _renderPose.susp0;
      b.frSteer.position.y = restY.fr + _renderPose.susp1;
      b.flWheel.rotation.x = rWheelRoll;
      b.frWheel.rotation.x = rWheelRoll;

      b.rlWheel.position.y = restY.rl + _renderPose.susp2;
      b.rrWheel.position.y = restY.rr + _renderPose.susp3;
      b.rlWheel.rotation.x = rWheelRoll;
      b.rrWheel.rotation.x = rWheelRoll;
    } else if (currentModel.wheels) {
      const w = currentModel.wheels;
      w.fl.steerPivot.rotation.y = rSteerAngle;
      w.fr.steerPivot.rotation.y = rSteerAngle;
      w.fl.spinGroup.rotation.x = rWheelRoll;
      w.fr.spinGroup.rotation.x = rWheelRoll;
      w.rl.spinGroup.rotation.x = rWheelRoll;
      w.rr.spinGroup.rotation.x = rWheelRoll;
    }

    // 3. Headlights, DRLs, Dusk/Night Feathered Fog Beams, Brake Lights, Reverse & Signals
    const L = currentModel.lights;
    const beamActive = headlightsOn;
    const beamNightBoost = 0.22 + 0.78 * nf;

    L.headlightMat.emissiveIntensity = beamActive ? 1.5 + nf * 3.5 : 0.05;
    if (L.drlMat) {
      L.drlMat.emissiveIntensity = beamActive ? 2.2 + nf * 2.0 : 0.7;
    }
    const nightBeamT = nf < 0.15 ? 0.0 : clamp((nf - 0.15) / 0.55, 0.0, 1.0);
    const showVolumetricBeam =
      beamActive && nightBeamT > 0.005 && cameraMode !== "hood" && cameraMode !== "cockpit";
    L.beamGroup.visible = showVolumetricBeam;
    L.beamMat.opacity = showVolumetricBeam ? nightBeamT * nightBeamT * 0.16 : 0.0;

    const brakingNow = _telemetry.brake > 0.08 && !_telemetry.reversing;
    L.brakeLightMat.emissiveIntensity = brakingNow
      ? 4.2 + nf * 1.5
      : headlightsOn
      ? 0.55 + nf * 1.25
      : 0.14;
    L.reverseLightMat.emissiveIntensity = _telemetry.reversing ? 3.0 : 0.0;

    const blinkOn = Math.sin(blinkPhase * Math.PI * 2.0) > 0;
    const turnLeftOn = turnSignal > 0 && blinkOn;
    const turnRightOn = turnSignal < 0 && blinkOn;
    L.turnLeftMat.emissiveIntensity = turnLeftOn ? 3.4 : 0.0;
    L.turnRightMat.emissiveIntensity = turnRightOn ? 3.4 : 0.0;

    // Strict visibility gating for surface-flush additive Tripo light halos (ZERO idle bricks on clean Tripo paint!)
    if (L.isTripoHalos) {
      const hlOp = beamActive && nf > 0.14 ? clamp((nf - 0.14) * 1.15, 0.0, 0.90) : 0.0;
      L.hlHaloGroup.visible = hlOp > 0.02;
      L.hlHaloMat.opacity = hlOp;

      const drlOp = beamActive && nf > 0.10 ? clamp((nf - 0.10) * 0.85, 0.0, 0.62) : 0.0;
      L.drlHaloGroup.visible = drlOp > 0.02;
      L.drlHaloMat.opacity = drlOp;

      const brakeOp = brakingNow
        ? 0.92
        : beamActive && nf > 0.18
        ? clamp((nf - 0.18) * 0.68, 0.0, 0.52)
        : 0.0;
      L.brakeHaloGroup.visible = brakeOp > 0.02;
      L.brakeHaloMat.opacity = brakeOp;

      L.reverseHaloGroup.visible = Boolean(_telemetry.reversing);
      L.reverseHaloMat.opacity = _telemetry.reversing ? 0.86 : 0.0;

      L.turnLeftHaloGroup.visible = turnLeftOn;
      L.turnLeftHaloMat.opacity = turnLeftOn ? 0.85 : 0.0;

      L.turnRightHaloGroup.visible = turnRightOn;
      L.turnRightHaloMat.opacity = turnRightOn ? 0.85 : 0.0;
    } else {
      if (L.reverseHaloGroup) L.reverseHaloGroup.visible = Boolean(_telemetry.reversing);
      if (L.turnLeftHaloGroup) L.turnLeftHaloGroup.visible = turnLeftOn;
      if (L.turnRightHaloGroup) L.turnRightHaloGroup.visible = turnRightOn;
    }

    // 4. Heated Glowing Brake Rotors, Active Aero Wing, Interior Steering Wheel, Exhaust Flames, TAXI & NYPD Bar
    const ex = currentModel.extra;
    if (ex) {
      if (ex.rotorMat) {
        ex.rotorMat.emissiveIntensity = brakeHeat01 * brakeHeat01 * 4.4;
      }
      if (ex.steeringWheel) {
        ex.steeringWheel.rotation.z = -rSteerAngle * 2.8;
      }
      if (ex.activeWing) {
        // Active aero speed downforce + aggressive airbrake tilt under hard braking!
        const speedNorm = clamp(_telemetry.speedMs / currentSpec.topSpeed, 0, 1);
        const airbrakePitch = brakingNow && _telemetry.speedMs > 18 ? 0.52 : 0.06 + speedNorm * 0.18;
        ex.activeWing.rotation.x += (airbrakePitch - ex.activeWing.rotation.x) * 0.22;
      }
      if (ex.boostFlameGroup && ex.afterburner) {
        const ab = ex.afterburner;
        const popActive = backfireTimer > 0.001;
        const flameOn = (boosting || boostVisual01 > 0.015 || popActive) && !isWarmupActive;
        ex.boostFlameGroup.visible = flameOn;
        if (flameOn) {
          const popEnv = popActive ? Math.pow(clamp(backfireTimer / 0.15, 0.0, 1.0), 0.55) : 0.0;
          const nitroEnv = boostVisual01;
          const mk2 = vehicleUpgrades.nitroMk2 ? 1.0 : 0.0;
          const flicker = 0.86 + 0.18 * Math.sin(sirenClock * 74.0) + 0.09 * Math.cos(sirenClock * 119.0);
          const mode = nitroEnv >= popEnv * 0.72 ? clamp(nitroEnv / Math.max(0.08, nitroEnv + popEnv * 0.35), 0.0, 1.0) : 0.08;
          const intensity = clamp(Math.max(nitroEnv * (1.12 + 0.25 * mk2), popEnv * 1.18) * flicker, 0.0, 1.55);
          const lenScale = boosting || nitroEnv > popEnv
            ? (0.72 + 0.54 * nitroEnv + 0.36 * mk2) * (0.92 + 0.12 * flicker)
            : (0.48 + 0.62 * popEnv) * (0.90 + 0.16 * flicker);
          const nightBoost = 1.0 + nf * 0.38;

          ab.plumeMat.uniforms.uTime.value = sirenClock;
          ab.plumeMat.uniforms.uIntensity.value = intensity;
          ab.plumeMat.uniforms.uMode.value = mode;
          ab.plumeMat.uniforms.uMk2.value = mk2;
          ab.plumeMat.uniforms.uLengthScale.value = lenScale;
          ab.plumeMat.uniforms.uNightBoost.value = nightBoost;

          ab.glowMat.uniforms.uTime.value = sirenClock;
          ab.glowMat.uniforms.uIntensity.value = intensity * 0.92;
          ab.glowMat.uniforms.uMode.value = mode;
          ab.glowMat.uniforms.uMk2.value = mk2;
          ab.glowMat.uniforms.uNightBoost.value = nightBoost;
        }
      }
      if (ex.taxiSignMat) {
        ex.taxiSignMat.emissiveIntensity = 0.95 + nf * 2.45;
      }
      if (ex.sirenRedMat && ex.sirenBlueMat && ex.sirenWhiteMat) {
        if (sirenOn) {
          // Multi-pattern NYPD LED bar strobe (wail double-flash -> high-speed alternating wig-wag)
          const fastMode = _telemetry.kmh > 65 || boosting;
          const phase = sirenClock * (fastMode ? 11.5 : 7.5);
          const stepIdx = Math.floor(phase) % 4;
          const redOn = stepIdx === 0 || stepIdx === 1;
          const blueOn = stepIdx === 2 || stepIdx === 3;
          const flash = phase - Math.floor(phase) < 0.56 ? 1.0 : 0.14;
          ex.sirenRedMat.emissiveIntensity = redOn ? 5.2 * flash : 0.22;
          ex.sirenBlueMat.emissiveIntensity = blueOn ? 5.2 * flash : 0.22;
          ex.sirenWhiteMat.emissiveIntensity = stepIdx === 1 || stepIdx === 3 ? 4.0 * flash : 0.16;
          if (ex.sirenHaloRed) ex.sirenHaloRed.opacity = redOn ? (0.34 + nf * 0.44) * flash : 0.0;
          if (ex.sirenHaloBlue) ex.sirenHaloBlue.opacity = blueOn ? (0.34 + nf * 0.44) * flash : 0.0;
        } else {
          ex.sirenRedMat.emissiveIntensity = 0.24;
          ex.sirenBlueMat.emissiveIntensity = 0.24;
          ex.sirenWhiteMat.emissiveIntensity = 0.14;
          if (ex.sirenHaloRed) ex.sirenHaloRed.opacity = 0.0;
          if (ex.sirenHaloBlue) ex.sirenHaloBlue.opacity = 0.0;
        }
      }
    }

    // 5. Update exposed live headlight pool state for roadMaterial.js updateStreetHeadlights!
    const dirX = Math.sin(rHeading);
    const dirZ = Math.cos(rHeading);
    const leftX = dirZ;
    const leftZ = -dirX;
    const hlZ = L.hlZ ?? currentSpec.headlightZ;
    const hlY = L.hlY ?? currentSpec.headlightY;
    const hlX = L.hlX ?? currentSpec.headlightX;

    _headlightState.pos.set(rx + dirX * hlZ, ry + hlY, rz + dirZ * hlZ);
    _headlightState.leftPos.set(rx + dirX * hlZ + leftX * hlX, ry + hlY, rz + dirZ * hlZ + leftZ * hlX);
    _headlightState.rightPos.set(rx + dirX * hlZ - leftX * hlX, ry + hlY, rz + dirZ * hlZ - leftZ * hlX);
    _headlightState.dir.set(dirX, -0.075 - rGroundPitch, dirZ).normalize();
    _headlightState.active = active && beamActive;
    _headlightState.intensity = active && beamActive ? beamNightBoost : 0.0;
  }

  /**
   * Frame-rate-independent critically-damped Chase Camera tracking interpolated `_renderPose`
   * (zero steady-state lag jitter across uneven rAF intervals; intact mouse orbit, under-viaduct
   * floor guard & tunnel ceiling clearance guard; ZERO per-frame allocations!).
   */
  function updateChaseCamera(dt, smoothDt, rx, ry, rz, rHeading, rDirX, rDirZ, speedMs, speed01, shakeX, shakeY) {
    if (!isDraggingCam) {
      camOrbitIdle += dt;
      if (camOrbitIdle > 1.5 && speedMs > 1.2) {
        const recenter = 1.0 - Math.exp(-smoothDt * (2.6 + speed01 * 2.4));
        camOrbitYaw += (0 - camOrbitYaw) * recenter;
        camOrbitPitch += (0 - camOrbitPitch) * recenter;
      }
    }

    let targetFollowYaw = rHeading;
    if (speedMs > 5.0 && (velX * rDirX + velZ * rDirZ) > 0.0) {
      const velYaw = Math.atan2(velX, velZ);
      targetFollowYaw = wrapAnglePi(rHeading + wrapAnglePi(velYaw - rHeading) * 0.28);
    }

    if (!camSnapped) {
      camFollowYaw = targetFollowYaw;
    } else {
      const yawErr = wrapAnglePi(targetFollowYaw - camFollowYaw);
      const yawK = drifting ? 4.4 : 6.2;
      camFollowYaw = wrapAnglePi(camFollowYaw + yawErr * (1.0 - Math.exp(-yawK * dt)));
    }

    const driftLead = drifting ? clamp(yawRate * 0.16, -0.26, 0.26) : 0;
    const viewYaw = camFollowYaw + camOrbitYaw + driftLead;
    const backX = -Math.sin(viewYaw);
    const backZ = -Math.cos(viewYaw);

    const tunnelTighten = currentInTunnel ? 0.82 : 1.0;
    const dist = (currentSpec.chaseDist + speed01 * 1.15 + (boosting ? 0.55 : 0)) * tunnelTighten;
    const pitchAng = clamp(0.18 + camOrbitPitch, 0.05, 0.96);
    const fullHorizDist = dist * Math.cos(pitchAng);
    const fullVertDist = (currentSpec.chaseHeight + dist * Math.sin(pitchAng) - 1.15) * (currentInTunnel ? 0.78 : 1.0);

    // Sidewalk / storefront facade clearance sweep along the full camera arm:
    // Smoothly pulls chase camera slightly closer to car when near a Fifth Ave building facade
    // so the camera NEVER clips into a storefront even for 1 frame during tight sidewalk launches!
    const safeArmDist = colWorld.sweepCameraArm(
      rx,
      rz,
      backX,
      backZ,
      fullHorizDist,
      ry + fullVertDist * 0.85,
      1.0,
      buildingDestructionSys
    );
    const targetArmScale = fullHorizDist > 0.25 ? clamp(safeArmDist / fullHorizDist, 0.26, 1.0) : 1.0;
    if (!camSnapped) {
      camArmScale = targetArmScale;
    } else if (targetArmScale < camArmScale) {
      // Smooth tight pull-in on wall contact (hard post-spring sweepCameraArm guarantees zero clipping!)
      camArmScale += (targetArmScale - camArmScale) * (1.0 - Math.exp(-dt * 26.0));
    } else {
      // Ease smoothly back out to full chase distance once back on open avenue
      camArmScale += (targetArmScale - camArmScale) * (1.0 - Math.exp(-smoothDt * 5.5));
    }

    const horizDist = fullHorizDist * camArmScale;
    const vertDist = fullVertDist * (0.72 + 0.28 * camArmScale);

    _camDesiredPos.set(
      rx + backX * horizDist + shakeX,
      ry + vertDist + shakeY,
      rz + backZ * horizDist
    );

    // Smoothly pull look target onto exact car center when user orbits mouse around the vehicle!
    const orbitBlend = clamp(Math.abs(camOrbitYaw) / 0.45, 0.0, 1.0);
    const lookAhead = (6.5 + speed01 * 4.5) * (1.0 - orbitBlend);
    const lookY = currentSpec.height * (0.68 * (1.0 - orbitBlend) + 0.55 * orbitBlend);
    _camDesiredLook.set(
      rx + rDirX * lookAhead,
      ry + lookY,
      rz + rDirZ * lookAhead
    );

    // Under-viaduct low-clearance floor guard + tunnel ceiling guard:
    // When driving on street level underneath elevated viaducts/bridges, clamp chase camera floor
    // strictly to terrain + road offset so overhead decks NEVER snap the camera upward!
    let minCamY;
    if (!currentOnElevated && !currentInTunnel) {
      minCamY = sampleTerrainFallback(_camDesiredPos.x, _camDesiredPos.z) + ROAD_SURFACE_OFFSET + 0.95;
    } else if (currentInTunnel) {
      minCamY = ry + 0.95;
    } else {
      querySurface(_camDesiredPos.x, _camDesiredPos.z, _camDesiredPos.y, _surfCam);
      minCamY = _surfCam.y + 0.95;
    }
    if (_camDesiredPos.y < minCamY) _camDesiredPos.y = minCamY;

    if (currentInTunnel && Number.isFinite(currentTunnelCeilingY)) {
      const maxTunnelCamY = Math.max(minCamY, currentTunnelCeilingY - 0.55);
      if (_camDesiredPos.y > maxTunnelCamY) _camDesiredPos.y = maxTunnelCamY;
    }

    if (colWorld.resolveCircle(_camDesiredPos.x, _camDesiredPos.z, _camDesiredPos.y, 0.95, true, _colOut, buildingDestructionSys)) {
      _camDesiredPos.x += _colOut.pushX;
      _camDesiredPos.z += _colOut.pushZ;
    }

    if (!camSnapped) {
      _camPos.copy(_camDesiredPos);
      _camLook.copy(_camDesiredLook);
      camVelX = velX;
      camVelY = velY;
      camVelZ = velZ;
      camLookVelX = velX;
      camLookVelY = velY;
      camLookVelZ = velZ;
      camSnapped = true;
    } else {
      // Exact closed-form critically-damped spring with moving-target feedforward (zeta = 1.0):
      // Let g(t) = g0 + v*(t - t0), where g1 = _camDesiredPos is target at t0 + dt -> g0 = g1 - v*dt.
      // Then e0 = x(t0) - g0 = (_camPos - _camDesiredPos) + v*dt, giving EXACT 0.0000% lag jitter
      // across arbitrary uneven 6.1/12.2/18.3ms frame deltas AND zero overshoot during acceleration!
      const rVelX = (_currPose.x - _prevPose.x) / FIXED_DT;
      const rVelY = (_currPose.y - _prevPose.y) / FIXED_DT;
      const rVelZ = (_currPose.z - _prevPose.z) / FIXED_DT;

      const posOmega = 16.0 + speed01 * 5.0;
      const ePos = Math.exp(-posOmega * dt);

      const exX = (_camPos.x - _camDesiredPos.x) + rVelX * dt;
      const evX = camVelX - rVelX;
      const kX = evX + posOmega * exX;
      _camPos.x = _camDesiredPos.x + (exX + kX * dt) * ePos;
      camVelX = rVelX + (evX - posOmega * kX * dt) * ePos;

      const exY = (_camPos.y - _camDesiredPos.y) + rVelY * dt;
      const evY = camVelY - rVelY;
      const kY = evY + posOmega * exY;
      _camPos.y = _camDesiredPos.y + (exY + kY * dt) * ePos;
      camVelY = rVelY + (evY - posOmega * kY * dt) * ePos;

      const exZ = (_camPos.z - _camDesiredPos.z) + rVelZ * dt;
      const evZ = camVelZ - rVelZ;
      const kZ = evZ + posOmega * exZ;
      _camPos.z = _camDesiredPos.z + (exZ + kZ * dt) * ePos;
      camVelZ = rVelZ + (evZ - posOmega * kZ * dt) * ePos;

      const lookOmega = 24.0;
      const eLook = Math.exp(-lookOmega * dt);

      const lxX = (_camLook.x - _camDesiredLook.x) + rVelX * dt;
      const lvX = camLookVelX - rVelX;
      const klX = lvX + lookOmega * lxX;
      _camLook.x = _camDesiredLook.x + (lxX + klX * dt) * eLook;
      camLookVelX = rVelX + (lvX - lookOmega * klX * dt) * eLook;

      const lxY = (_camLook.y - _camDesiredLook.y) + rVelY * dt;
      const lvY = camLookVelY - rVelY;
      const klY = lvY + lookOmega * lxY;
      _camLook.y = _camDesiredLook.y + (lxY + klY * dt) * eLook;
      camLookVelY = rVelY + (lvY - lookOmega * klY * dt) * eLook;

      const lxZ = (_camLook.z - _camDesiredLook.z) + rVelZ * dt;
      const lvZ = camLookVelZ - rVelZ;
      const klZ = lvZ + lookOmega * lxZ;
      _camLook.z = _camDesiredLook.z + (lxZ + klZ * dt) * eLook;
      camLookVelZ = rVelZ + (lvZ - lookOmega * klZ * dt) * eLook;

      // Final post-spring hard facade guard: enforces ZERO 1-frame clipping on the actual rendered `_camPos`!
      const armDx = _camPos.x - rx;
      const armDz = _camPos.z - rz;
      const armLen = Math.hypot(armDx, armDz);
      if (armLen > 0.25) {
        const invArm = 1.0 / armLen;
        const clampedArm = colWorld.sweepCameraArm(
          rx,
          rz,
          armDx * invArm,
          armDz * invArm,
          armLen,
          _camPos.y,
          0.95,
          buildingDestructionSys
        );
        if (clampedArm < armLen - 1e-4) {
          _camPos.x = rx + armDx * invArm * clampedArm;
          _camPos.z = rz + armDz * invArm * clampedArm;
          camVelX = rVelX;
          camVelZ = rVelZ;
        }
      }
      if (colWorld.resolveCircle(_camPos.x, _camPos.z, _camPos.y, 0.95, true, _colOut, buildingDestructionSys)) {
        _camPos.x += _colOut.pushX;
        _camPos.z += _colOut.pushZ;
        const vn = camVelX * _colOut.nx + camVelZ * _colOut.nz;
        if (vn < 0) {
          camVelX -= _colOut.nx * vn;
          camVelZ -= _colOut.nz * vn;
        }
      }

      if (_camPos.y < minCamY) _camPos.y = minCamY;
      if (currentInTunnel && Number.isFinite(currentTunnelCeilingY)) {
        const maxTunnelCamY = Math.max(minCamY, currentTunnelCeilingY - 0.55);
        if (_camPos.y > maxTunnelCamY) _camPos.y = maxTunnelCamY;
      }
    }

    camera.position.copy(_camPos);
    camera.lookAt(_camLook);

    const targetFov = 54.0 + speed01 * 15.5 + (boosting ? 5.4 : 0.0);
    currentFov += (targetFov - currentFov) * (1.0 - Math.exp(-smoothDt * 7.5));
  }

  function updateCamera(dt, speedMs) {
    if (!camera || !active) return;

    const rx = _renderPose.x;
    const ry = _renderPose.y;
    const rz = _renderPose.z;
    const rHeading = _renderPose.heading;
    const rDirX = Math.sin(rHeading);
    const rDirZ = Math.cos(rHeading);
    const leftX = rDirZ;
    const leftZ = -rDirX;
    const speed01 = clamp(speedMs / currentSpec.topSpeed, 0, 1.25);

    if (!camSnapped) {
      camSmoothDt = dt;
    } else {
      camSmoothDt += (dt - camSmoothDt) * 0.25;
    }
    const smoothDt = clamp(camSmoothDt, 0.002, MAX_FRAME_DT);

    if (camShake > 0) camShake = Math.max(0, camShake - dt * 2.4);
    const shakeX = camShake > 0.004 ? Math.sin(sirenClock * 72.0) * camShake * 0.42 : 0;
    const shakeY = camShake > 0.004 ? Math.cos(sirenClock * 58.0) * camShake * 0.26 : 0;

    if (cameraMode === "chase") {
      updateChaseCamera(dt, smoothDt, rx, ry, rz, rHeading, rDirX, rDirZ, speedMs, speed01, shakeX, shakeY);
    } else if (cameraMode === "hood") {
      const hp = currentSpec.hoodPos;
      const hx = rx + rDirX * hp[2] + leftX * hp[0];
      const hy = ry + hp[1] + _renderPose.suspBounceY * 0.45;
      const hz = rz + rDirZ * hp[2] + leftZ * hp[0];
      camera.position.set(hx + shakeX * 0.4, hy + shakeY * 0.4, hz);
      _camLook.set(
        rx + rDirX * 36.0,
        ry + hp[1] - Math.sin(_renderPose.groundPitch + _renderPose.suspPitch * 0.45) * 36.0 - 0.55,
        rz + rDirZ * 36.0
      );
      camera.lookAt(_camLook);
      const targetFov = 62.0 + speed01 * 12.5 + (boosting ? 4.5 : 0.0);
      currentFov += (targetFov - currentFov) * (1.0 - Math.exp(-smoothDt * 8.0));
    } else if (cameraMode === "cockpit") {
      const cp = currentSpec.cockpitPos;
      const cx = rx + rDirX * cp[2] + leftX * cp[0];
      const cy = ry + cp[1] + _renderPose.suspBounceY * 0.35;
      const cz = rz + rDirZ * cp[2] + leftZ * cp[0];
      camera.position.set(cx + shakeX * 0.35, cy + shakeY * 0.35, cz);
      _camLook.set(
        rx + rDirX * 42.0,
        ry + cp[1] - Math.sin(_renderPose.groundPitch + _renderPose.suspPitch * 0.35) * 42.0 - 0.25,
        rz + rDirZ * 42.0
      );
      camera.lookAt(_camLook);
      const targetFov = 68.0 + speed01 * 11.5 + (boosting ? 4.8 : 0.0);
      currentFov += (targetFov - currentFov) * (1.0 - Math.exp(-smoothDt * 8.0));
    } else {
      const alt = 38.0 + speed01 * 32.0;
      const lead = 6.0 + speed01 * 12.0;
      _camDesiredPos.set(rx + rDirX * lead * 0.35, ry + alt, rz + rDirZ * lead * 0.35 + 9.5);
      _camDesiredLook.set(rx + rDirX * lead, ry + 1.0, rz + rDirZ * lead);
      if (!camSnapped) {
        _camPos.copy(_camDesiredPos);
        _camLook.copy(_camDesiredLook);
        camSnapped = true;
      } else {
        const a = 1.0 - Math.exp(-smoothDt * 9.0);
        _camPos.lerp(_camDesiredPos, a);
        _camLook.lerp(_camDesiredLook, a);
      }
      camera.position.copy(_camPos);
      camera.lookAt(_camLook);
      currentFov += (50.0 - currentFov) * (1.0 - Math.exp(-smoothDt * 7.0));
    }

    // Micro-FOV elastic punch (~110ms fast kick -> smooth spring return, zero persistent FOV drift!)
    let fovPunchOffset = 0.0;
    if (fovPunchTimer > 0.0) {
      fovPunchTimer = Math.max(0.0, fovPunchTimer - dt);
      const u = 1.0 - fovPunchTimer / FOV_PUNCH_DURATION;
      const env = u < 0.25 ? u / 0.25 : Math.pow(Math.max(0.0, 1.0 - (u - 0.25) / 0.75), 1.8);
      fovPunchOffset = fovPunchAmp * env;
      if (fovPunchTimer <= 0.0) {
        fovPunchAmp = 0.0;
        fovPunchOffset = 0.0;
      }
    }
    const finalFov = currentFov + fovPunchOffset;
    if (Number.isFinite(camera.fov) && Math.abs(camera.fov - finalFov) > 0.04) {
      camera.fov = finalFov;
      camera.updateProjectionMatrix();
    }
  }

  // ==========================================================================
  // DETERMINISTIC 120 HZ FIXED-STEP PHYSICS INTEGRATOR (ZERO ALLOCATIONS!)
  // ==========================================================================
  let lastReversing = false;
  let wallDeflectedThisStep = false;

  function stepPhysics(dt, throttleIn, brakeIn, steerIn, handbrakeIn, boostIn) {
    wallDeflectedThisStep = false;
    // 1. Decompose velocity into local car Forward (+dir) and Left (+left)
    const dirX = Math.sin(headingRad);
    const dirZ = Math.cos(headingRad);
    const leftX = dirZ;
    const leftZ = -dirX;

    let vFwd = velX * dirX + velZ * dirZ;
    let vLat = velX * leftX + velZ * leftZ;
    const absFwd = Math.abs(vFwd);

    // Nitro Boost resource management (Nitro Mk.II doubles recharge speed!)
    boosting = boostIn && throttleIn > 0.1 && boost01 > 0.04 && vFwd >= -0.5 && !handbrakeIn;
    if (boosting) {
      boost01 = Math.max(0.0, boost01 - dt * (vehicleUpgrades.nitroMk2 ? 0.24 : 0.28));
    } else {
      const driftBonus = drifting ? 0.16 : 0.0;
      const rechargeMult = vehicleUpgrades.nitroMk2 ? 2.0 : 1.0;
      boost01 = Math.min(1.0, boost01 + dt * (0.11 + driftBonus) * rechargeMult);
    }

    // 2. Speed-sensitive steering
    const sp = currentSpec;
    const speedRatio = clamp(absFwd / sp.topSpeed, 0, 1);
    const maxSteer = sp.maxSteerLow + (sp.maxSteerHigh - sp.maxSteerLow) * Math.pow(speedRatio, 0.72);
    const targetSteer = steerIn * maxSteer;
    const steerLerp = 1.0 - Math.exp(-dt * (Math.abs(steerIn) < 0.05 ? sp.steerRate * 1.9 : sp.steerRate));
    steerAngle += (targetSteer - steerAngle) * steerLerp;

    if (Math.abs(steerIn) > 0.4 && absFwd < 22.0) {
      turnSignal = steerIn > 0 ? 1 : -1;
    } else {
      turnSignal = 0;
    }

    // 3. Longitudinal acceleration, drivetrain torque curve, braking, reverse & aero drag
    let effAccel = 0;
    let reversing = false;
    const nitroSpeedMult = boosting ? sp.boostSpeedMult * (vehicleUpgrades.nitroMk2 ? 1.12 : 1.0) : 1.0;
    const nitroAccelMult = boosting ? sp.boostAccelMult * (vehicleUpgrades.nitroMk2 ? 1.35 : 1.0) : 1.0;
    const vipAccelMult = vehicleUpgrades.vipTuning ? 1.06 : 1.0;
    const maxSpd = sp.topSpeed * nitroSpeedMult;
    const isAwd = sp.drivetrain === "AWD";

    if (!isAirborne) {
      if (throttleIn > 0.01) {
        if (vFwd < -0.5) {
          effAccel = sp.brakeDecel * throttleIn;
        } else {
          // Per-car torque curve (AWD hooks hard off the line; Hellcat V8 peaks strong low-down!)
          const speedFrac = clamp(vFwd / maxSpd, 0, 1.05);
          const peakT = sp.torquePeak || 1.15;
          const torqueCurve = clamp(peakT - (peakT - 0.18) * Math.pow(speedFrac, 0.88), 0.16, peakT);
          const awdLaunch = isAwd && absFwd < 12.0 ? 1.12 : 1.0;
          effAccel = sp.accel * awdLaunch * vipAccelMult * nitroAccelMult * torqueCurve * throttleIn;
        }
      }

      if (brakeIn > 0.01) {
        if (vFwd >= 0.35) {
          effAccel -= sp.brakeDecel * brakeIn;
        } else {
          reversing = true;
          if (vFwd > -sp.reverseSpeed) {
            effAccel -= sp.accel * 0.68 * brakeIn;
          }
        }
      }

      if (handbrakeIn) {
        const hbDecel = absFwd > 6.0 ? 4.8 : 14.0;
        if (vFwd > 0.2) effAccel -= hbDecel;
        else if (vFwd < -0.2) effAccel += hbDecel;
        else vFwd = 0;
      }

      const dragSign = vFwd >= 0 ? 1 : -1;
      const rolling = throttleIn < 0.05 && brakeIn < 0.05 ? sp.coastDrag * 2.8 : sp.coastDrag;
      const dragDecel = rolling + sp.aeroDrag * vFwd * vFwd;
      if (absFwd > 0.05) {
        effAccel -= dragSign * dragDecel;
      } else if (throttleIn < 0.01 && brakeIn < 0.01) {
        vFwd = 0;
      }

      effAccel += Math.sin(groundPitch) * 9.81 * 0.55;

      vFwd += effAccel * dt;
      if (vFwd > maxSpd) vFwd = maxSpd;
      if (vFwd < -sp.reverseSpeed) vFwd = -sp.reverseSpeed;
      if (throttleIn < 0.01 && brakeIn < 0.01 && Math.abs(vFwd) < 0.08) vFwd = 0;
      if (vFwd < -0.15) reversing = true;

      // Apply longitudinal delta into world velocity in the CURRENT car frame before rotating
      velX = dirX * vFwd + leftX * vLat;
      velZ = dirZ * vFwd + leftZ * vLat;
    }
    lastReversing = reversing;

    // 4. Pacejka-Inspired Nonlinear Tire Physics + Momentum-Conserving Cornering + Controllable Drift
    const slipSpeedDenom = Math.max(2.6, absFwd);
    slipAngleRad = !isAirborne && absFwd > 0.8 ? Math.atan2(vLat, slipSpeedDenom) : 0.0;
    let absSlipAngle = Math.abs(slipAngleRad);

    // Progressive RWD throttle slip (smoothly scaled 6 -> 20 m/s, zero binary threshold snap!)
    const oversteerBias = sp.oversteerBias || 0.0;
    const rwdThrottleSlip =
      !isAwd && !isAirborne
        ? clamp((absFwd - 6.0) / 14.0, 0.0, 1.0) * throttleIn * Math.abs(steerIn) * oversteerBias
        : 0.0;

    const wantsDrift =
      !isAirborne &&
      absFwd > 5.8 &&
      (handbrakeIn || absSlipAngle > 0.16 || rwdThrottleSlip > 0.14);
    drifting = wantsDrift && (Math.abs(vLat) > 1.35 || (handbrakeIn && Math.abs(steerAngle) > 0.06));

    let newDirX = dirX;
    let newDirZ = dirZ;
    let newLeftX = leftX;
    let newLeftZ = leftZ;

    if (!isAirborne) {
      const steerDir = vFwd >= -0.05 ? 1.0 : -1.0;
      const rawYaw = (Math.tan(steerAngle) * vFwd) / sp.wheelBase;
      const maxSafeYaw = ((sp.maxLatG || 13.0) * (handbrakeIn ? 1.32 : 1.0)) / Math.max(absFwd, 6.5);
      const cappedYaw = maxSafeYaw * Math.tanh(rawYaw / Math.max(0.05, maxSafeYaw));

      const driftMult =
        handbrakeIn && absFwd > 4.5 ? sp.driftYawBoost : 1.0 + rwdThrottleSlip * 0.55;

      let counterAssist = 0.0;
      const releasingDrift = !handbrakeIn && Math.abs(steerIn) < 0.08;
      if (absSlipAngle > 0.12 && absFwd > 5.0) {
        const slideSign = vLat > 0 ? 1.0 : -1.0;
        const aligningInput = steerIn * slideSign > 0;
        const assistGain = sp.counterSteerAssist ?? 0.58;
        if (aligningInput) {
          counterAssist = slideSign * clamp(absSlipAngle * 1.45, 0, 0.85) * assistGain;
        } else if (releasingDrift && vFwd > 2.5) {
          // Gentle front-wheel caster self-alignment so releasing steer/handbrake catches the slide instead of crab-walking
          counterAssist =
            slideSign * clamp(absSlipAngle * 1.65, 0.0, 1.05) * clamp(absFwd / 8.0, 0.0, 1.0) * (0.65 + 0.55 * assistGain);
        } else {
          counterAssist = -yawRate * 0.22 * assistGain;
        }
      }

      const handbrakeKick = handbrakeIn
        ? steerIn * steerDir * 0.48 * clamp(absFwd / 18.0, 0.0, 1.0)
        : 0.0;
      const yawCap = maxSafeYaw * (handbrakeIn ? 1.45 : 1.25);
      const targetYaw = clamp(cappedYaw * driftMult + handbrakeKick + counterAssist, -yawCap, yawCap);

      // Gentle drift-exit damping when releasing steer/handbrake so cars never snap-spin
      const yawResp = handbrakeIn ? 8.2 : releasingDrift ? 14.0 : drifting ? 9.6 : 11.5;
      yawRate += (targetYaw - yawRate) * (1.0 - Math.exp(-dt * yawResp));
      if (releasingDrift && Math.abs(vLat) < 1.2 && Math.abs(steerIn) < 0.05) {
        yawRate *= Math.exp(-dt * 4.5);
      }

      // Advance heading FIRST, then re-project existing world momentum onto the rotated car frame
      headingRad = wrapAnglePi(headingRad + yawRate * dt);
      newDirX = Math.sin(headingRad);
      newDirZ = Math.cos(headingRad);
      newLeftX = newDirZ;
      newLeftZ = -newDirX;

      const prevSpeed = Math.hypot(velX, velZ);
      vFwd = velX * newDirX + velZ * newDirZ;
      vLat = velX * newLeftX + velZ * newLeftZ;
      const newAbsFwd = Math.abs(vFwd);

      slipAngleRad = newAbsFwd > 0.8 ? Math.atan2(vLat, Math.max(2.6, newAbsFwd)) : 0.0;
      absSlipAngle = Math.abs(slipAngleRad);

      const gripScale = handbrakeIn
        ? sp.driftGripScale
        : rwdThrottleSlip > 0.01
        ? clamp(1.0 - rwdThrottleSlip * 0.58, sp.driftGripScale, 1.0)
        : drifting
        ? 0.72
        : 1.0;

      if (handbrakeIn && Math.abs(steerIn) > 0.14 && newAbsFwd > 5.5) {
        vLat -= steerIn * clamp(newAbsFwd * 0.22, 0, 4.6) * dt * 2.8;
      } else if (rwdThrottleSlip > 0.02 && newAbsFwd > 6.0) {
        vLat -= steerIn * rwdThrottleSlip * clamp(newAbsFwd * 0.16, 0, 3.6) * dt * 2.2;
      }

      if (Math.abs(vLat) > 0.015) {
        const B = sp.pacejkaB || 7.5;
        const C = sp.pacejkaC || 1.5;
        const D = (sp.pacejkaD || 12.0) * gripScale * (isAwd ? 1.08 : 1.0);
        const E = sp.pacejkaE ?? 0.32;
        const ba = B * absSlipAngle;
        const magic = Math.sin(C * Math.atan(ba - E * (ba - Math.atan(ba))));
        const lowSpdBlend = clamp(newAbsFwd / 4.0, 0.25, 1.0);
        const latAccel = D * Math.abs(magic) * lowSpdBlend + 4.5 * (1.0 - lowSpdBlend) * Math.abs(vLat);
        const deltaV = Math.min(Math.abs(vLat), latAccel * dt);
        vLat -= (vLat > 0 ? 1 : -1) * deltaV;
      } else {
        vLat = 0;
      }

      // Transfer 78% of non-handbrake cornering speed loss back into vFwd (GTA-5 punchy grip feel!)
      if (!handbrakeIn && absSlipAngle < 0.30 && newAbsFwd > 0.5) {
        const postSpeed = Math.hypot(vFwd, vLat);
        const speedLoss = prevSpeed - postSpeed;
        if (speedLoss > 0.0) {
          vFwd += (vFwd >= 0 ? 1.0 : -1.0) * speedLoss * 0.78;
        }
      }

      // Reconstruct final world XZ velocity from updated car frame
      velX = newDirX * vFwd + newLeftX * vLat;
      velZ = newDirZ * vFwd + newLeftZ * vLat;
    } else {
      yawRate *= Math.exp(-dt * 1.5);
      headingRad = wrapAnglePi(headingRad + yawRate * dt);
      newDirX = Math.sin(headingRad);
      newDirZ = Math.cos(headingRad);
      newLeftX = newDirZ;
      newLeftZ = -newDirX;
    }

    // 5. Sub-stepped Position Integration + Solid Zero-Clipping + Tunnel/Waterfront + World Props Collisions
    const stepDist = Math.hypot(velX, velZ) * dt;
    const colSteps = stepDist > 0.45 ? Math.min(3, Math.ceil(stepDist / 0.45)) : 1;
    const colDt = dt / colSteps;

    for (let s = 0; s < colSteps; s++) {
      posX += velX * colDt;
      posZ += velZ * colDt;
      resolveAllCollisions(newDirX, newDirZ);
    }

    if (!Number.isFinite(posX) || !Number.isFinite(posZ) || !Number.isFinite(posY)) {
      resetToNearestRoad(0, 0);
    }

    // 6. Full 3D Multi-Level Elevation Grounding + Smooth Ramp-Height Tracking (`maxVertRate`) + Tunnel Clearance
    querySurface(posX, posZ, posY, _surfCenter);
    const targetY = _surfCenter.y;
    currentGroundY = _surfCenter.groundY;
    currentOnElevated = _surfCenter.onElevated;
    currentOnTunnel = _surfCenter.onTunnel;
    currentInTunnel = _surfCenter.inTube;
    currentTunnelCeilingY = _surfCenter.ceilingY;
    currentDeckName = _surfCenter.deckName;
    currentSurfaceType = _surfCenter.type;

    const surfaceStep = targetY - prevSurfaceY;
    const onSidewalkNow = _surfCenter.isSidewalk;
    const onRubbleNow = currentSurfaceType === "rubble";
    currentInCrater = Boolean(_surfCenter.inCrater);
    currentCraterSlowdown = Number.isFinite(_surfCenter.craterSlowdown) ? _surfCenter.craterSlowdown : 1.0;
    const onSmoothRamp =
      (_surfCenter.onElevated || _surfCenter.onTunnel || onRubbleNow || currentInCrater) && Math.abs(surfaceStep) < 1.35;

    if (posY > targetY + 0.52 && !onSmoothRamp) {
      isAirborne = true;
      velY -= 24.0 * dt;
      posY += velY * dt;
      if (posY <= targetY) {
        const landImpact = clamp(-velY / 14.0, 0.0, 1.0);
        posY = targetY;
        velY = 0;
        isAirborne = false;
        if (landImpact > 0.14) {
          suspBounceVel -= landImpact * 2.2;
          camShake = Math.min(0.45, camShake + landImpact * 0.20);
          curbBumpIntensity = Math.max(curbBumpIntensity, landImpact * 0.85);
        }
      }
    } else {
      isAirborne = false;
      const dy = targetY - posY;
      if ((onSidewalkNow !== prevOnSidewalk || (surfaceStep > 0.08 && surfaceStep < 0.35)) && absFwd > 1.2) {
        const curbStrength = clamp(Math.abs(surfaceStep) * 4.5 + absFwd * 0.025, 0.18, 0.85);
        suspBounceVel += (surfaceStep >= 0 ? 1.15 : -0.75) * curbStrength;
        suspPitchVel += (surfaceStep >= 0 ? -0.45 : 0.35) * curbStrength;
        camShake = Math.min(0.32, camShake + curbStrength * 0.09);
        curbBumpIntensity = Math.max(curbBumpIntensity, curbStrength * 0.72);
      }
      // Smooth rate-limited vertical ramp tracking (ZERO vertical snaps on tunnel/viaduct ramp transitions!)
      const horizSpd = Math.hypot(velX, velZ);
      const maxVertRate = clamp(3.2 + horizSpd * 0.14, 3.2, 14.0);
      const maxStepY = maxVertRate * dt;
      const desiredStepY = dy * (1.0 - Math.exp(-dt * 28.0));
      const clampedStepY = clamp(desiredStepY, -maxStepY, maxStepY);
      const prevY = posY;
      posY += clampedStepY;
      if (onRubbleNow && horizSpd > 1.5) {
        // Bumpy tactile rubble feedback across collapsed building masonry!
        const rubbleShake = clamp(horizSpd / 22.0, 0.08, 0.45);
        suspBounceVel += Math.sin(sirenClock * 38.0) * rubbleShake * 0.55;
        suspRollVel += Math.cos(sirenClock * 29.0) * rubbleShake * 0.35;
      }
      if (currentInCrater && horizSpd > 1.0) {
        // Tactile jolt + drag damping inside 3D sunken road craters
        const jolt = clamp(horizSpd / 18.0, 0.14, 0.65);
        suspBounceVel += Math.sin(sirenClock * 42.0) * jolt * 0.72;
        suspRollVel += Math.cos(sirenClock * 31.0) * jolt * 0.42;
        const damp = Math.pow(currentCraterSlowdown, dt * 3.0);
        velX *= damp;
        velZ *= damp;
      }
      // Guard against deep void-sink (> 1.5m below road) without causing 1-frame pops on normal seams/curbs!
      if (targetY - posY > 1.5) posY = targetY - 0.18;
      // Respect tunnel ceiling clearance when inside enclosed tube
      if (currentInTunnel && Number.isFinite(currentTunnelCeilingY)) {
        const maxCarY = currentTunnelCeilingY - sp.height - 0.15;
        if (posY > maxCarY) posY = maxCarY;
      }
      velY = (posY - prevY) / dt;
    }
    prevSurfaceY = targetY;
    prevOnSidewalk = onSidewalkNow;

    // 4-Corner surface heights -> slope alignment AND independent per-wheel vertical suspension travel!
    const halfWB = sp.wheelBase * 0.5;
    const halfTrk = sp.trackHalf;
    querySurface(posX + newDirX * halfWB, posZ + newDirZ * halfWB, posY, _surfFront);
    querySurface(posX - newDirX * halfWB, posZ - newDirZ * halfWB, posY, _surfRear);
    querySurface(posX + newLeftX * halfTrk, posZ + newLeftZ * halfTrk, posY, _surfLeft);
    querySurface(posX - newLeftX * halfTrk, posZ - newLeftZ * halfTrk, posY, _surfRight);

    let desiredPitch = 0;
    if (Math.abs(_surfFront.y - _surfRear.y) < 1.6) {
      desiredPitch = clamp(-Math.atan2(_surfFront.y - _surfRear.y, sp.wheelBase), -0.32, 0.32);
    }
    let desiredRoll = 0;
    if (Math.abs(_surfLeft.y - _surfRight.y) < 1.0) {
      desiredRoll = clamp(Math.atan2(_surfLeft.y - _surfRight.y, sp.trackHalf * 2.0), -0.20, 0.20);
    }
    const alignAlpha = 1.0 - Math.exp(-dt * 14.0);
    groundPitch += (desiredPitch - groundPitch) * alignAlpha;
    groundRoll += (desiredRoll - groundRoll) * alignAlpha;

    // 7. Chassis Suspension Spring-Damper + 4-Corner Independent Wheel Suspension Travel!
    const curFwd = velX * newDirX + velZ * newDirZ;
    const curLat = velX * newLeftX + velZ * newLeftZ;
    const longAccel = clamp((curFwd - prevFwdSpeed) / dt, -38, 32);
    const latG = clamp(curFwd * yawRate + ((curLat - prevLatSpeed) / dt) * 0.35, -26, 26);
    prevFwdSpeed = curFwd;
    prevLatSpeed = curLat;

    const targetSuspPitch = -longAccel * sp.pitchScale * 0.78;
    const targetSuspRoll = latG * sp.rollScale * 0.78;

    suspPitchVel += ((targetSuspPitch - suspPitch) * sp.suspStiffPitch - suspPitchVel * sp.suspDampPitch) * dt;
    suspPitch += suspPitchVel * dt;
    suspRollVel += ((targetSuspRoll - suspRoll) * sp.suspStiffRoll - suspRollVel * sp.suspDampRoll) * dt;
    suspRoll += suspRollVel * dt;
    suspBounceVel += (-suspBounceY * 72.0 - suspBounceVel * 11.5) * dt;
    suspBounceY += suspBounceVel * dt;

    const dFront = clamp(_surfFront.y - _surfCenter.y, -0.18, 0.18);
    const dRear = clamp(_surfRear.y - _surfCenter.y, -0.18, 0.18);
    const dLeft = clamp(_surfLeft.y - _surfCenter.y, -0.16, 0.16);
    const dRight = clamp(_surfRight.y - _surfCenter.y, -0.16, 0.16);
    const droopY = isAirborne ? -0.11 : 0.0;
    const pitchLoad = suspPitch * halfWB * 0.45;
    const rollLoad = suspRoll * halfTrk * 0.55;

    const tgtFL = clamp(0.5 * (dFront + dLeft) + droopY - pitchLoad - rollLoad - suspBounceY * 0.35, -0.14, 0.15);
    const tgtFR = clamp(0.5 * (dFront + dRight) + droopY - pitchLoad + rollLoad - suspBounceY * 0.35, -0.14, 0.15);
    const tgtRL = clamp(0.5 * (dRear + dLeft) + droopY + pitchLoad - rollLoad - suspBounceY * 0.35, -0.14, 0.15);
    const tgtRR = clamp(0.5 * (dRear + dRight) + droopY + pitchLoad + rollLoad - suspBounceY * 0.35, -0.14, 0.15);

    const wSuspAlpha = 1.0 - Math.exp(-dt * 22.0);
    wheelSuspFL += (tgtFL - wheelSuspFL) * wSuspAlpha;
    wheelSuspFR += (tgtFR - wheelSuspFR) * wSuspAlpha;
    wheelSuspRL += (tgtRL - wheelSuspRL) * wSuspAlpha;
    wheelSuspRR += (tgtRR - wheelSuspRR) * wSuspAlpha;

    // 8. Accurate Wheel Rolling Spin (wrap-safe with _prevPose.wheelRoll so alpha lerp never glitches!)
    const effWheelR = Math.max(0.24, currentModel.detectedWheelRadius || sp.wheelRadius);
    wheelSpinRad += (curFwd / effWheelR) * dt;
    if (wheelSpinRad > 6283.0 || wheelSpinRad < -6283.0) {
      const twoPi = Math.PI * 2.0;
      const wrapped = wheelSpinRad % twoPi;
      const shift = wrapped - wheelSpinRad;
      wheelSpinRad = wrapped;
      _prevPose.wheelRoll += shift;
    }

    // 9. Per-Car 6-Speed Automatic Transmission, RPM, Heated Brake Rotors & Exhaust Backfire Pops!
    const totalSpeedMs = Math.hypot(velX, velZ);
    const ratios = sp.gearRatios || [0.0, 0.17, 0.32, 0.49, 0.67, 0.85, 1.18];

    if (reversing && curFwd < -0.15) {
      gear = "R";
      rpm01 = clamp(0.22 + (Math.abs(curFwd) / sp.reverseSpeed) * 0.72, 0.16, 0.96);
    } else if (totalSpeedMs < 0.35 && throttleIn < 0.05) {
      gear = "N";
      rpm01 = 0.14;
    } else {
      const spNorm = clamp(totalSpeedMs / sp.topSpeed, 0, 1.15);
      let g = 1;
      for (let k = 1; k <= 6; k++) {
        if (spNorm >= ratios[k - 1]) g = k;
      }
      gear = g;
      const gLo = ratios[g - 1];
      const gHi = ratios[g];
      const inGear = clamp((spNorm - gLo) / Math.max(0.08, gHi - gLo), 0, 1);
      const revTarget = clamp(0.18 + inGear * 0.76 + throttleIn * 0.06 + (boosting ? 0.08 : 0), 0.14, 1.0);
      rpm01 += (revTarget - rpm01) * (1.0 - Math.exp(-dt * 14.0));

      if (typeof prevGearVal === "number" && g !== prevGearVal && totalSpeedMs > 12.0 && rpm01 > 0.48) {
        backfireTimer = Math.max(backfireTimer, 0.13);
        backfirePop = Math.max(backfirePop, g > prevGearVal ? 0.82 : 0.65);
      } else if (prevThrottleIn > 0.65 && throttleIn < 0.12 && rpm01 > 0.62 && totalSpeedMs > 16.0) {
        backfireTimer = Math.max(backfireTimer, 0.16);
        backfirePop = Math.max(backfirePop, 0.90);
      }
      prevGearVal = g;
    }
    prevThrottleIn = throttleIn;

    if (brakeIn > 0.15 && !reversing && totalSpeedMs > 7.5) {
      brakeHeat01 = clamp(brakeHeat01 + dt * brakeIn * (0.42 + speedRatio * 0.88), 0, 1);
    } else {
      brakeHeat01 = Math.max(0.0, brakeHeat01 - dt * (0.14 + speedRatio * 0.24));
    }

    // 10. Drift Slip Ratio
    const rawSlip =
      !isAirborne && totalSpeedMs > 4.0
        ? clamp(
            Math.abs(curLat) / 7.2 +
              (handbrakeIn && totalSpeedMs > 5.5 ? 0.55 : 0) +
              (boosting && totalSpeedMs < 14.0 && throttleIn > 0.5 ? 0.45 : 0),
            0,
            1
          )
        : 0;
    slipRatio += (rawSlip - slipRatio) * (1.0 - Math.exp(-dt * 12.0));
  }

  // ==========================================================================
  // MAIN 120 HZ FIXED-TIMESTEP ACCUMULATOR + ALPHA INTERPOLATION (ZERO GC!)
  // ==========================================================================
  function step(rawDt = 1 / 60, nightFactor = 0) {
    const safeDt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, MAX_FRAME_DT) : 1 / 60;
    impactIntensity = 0.0;
    curbBumpIntensity = 0.0;
    backfirePop = 0.0;
    sirenClock += safeDt;
    blinkPhase = (blinkPhase + safeDt * 1.9) % 1.0;
    if (backfireTimer > 0) backfireTimer = Math.max(0.0, backfireTimer - safeDt);
    if (bldgRamCooldown > 0) bldgRamCooldown = Math.max(0.0, bldgRamCooldown - safeDt);
    if (pedComboTimer > 0) {
      pedComboTimer = Math.max(0.0, pedComboTimer - safeDt);
      if (pedComboTimer <= 0) pedComboCount = 0;
    }
    if (pedToastHoldTimer > 0) {
      pedToastHoldTimer = Math.max(0.0, pedToastHoldTimer - safeDt);
      if (pedToastHoldTimer <= 0 && cachedImpactToastEl && cachedImpactToastEl.textContent === lastPedToastText) {
        cachedImpactToastEl.classList.remove("is-show");
      }
    }

    colWorld.ensureLocalGeometryIndexed(posX, posZ);

    // 1. Gather normalized controls
    let throttleIn = 0;
    let brakeIn = 0;
    let steerIn = 0;
    let handbrakeIn = false;
    let boostIn = false;
    let hornIn = false;

    if (progInputActive) {
      throttleIn = progInput.throttle;
      brakeIn = progInput.brake;
      steerIn = progInput.steer;
      handbrakeIn = progInput.handbrake;
      boostIn = progInput.boost;
      hornIn = progInput.horn;
    } else if (active) {
      throttleIn = keys.up ? 1.0 : 0.0;
      brakeIn = keys.down ? 1.0 : 0.0;
      steerIn = (keys.left ? 1.0 : 0.0) - (keys.right ? 1.0 : 0.0);
      handbrakeIn = keys.handbrake;
      boostIn = keys.boost;
      hornIn = keys.horn;
    }
    hornActive = hornIn;

    // 2. Run deterministic 120 Hz fixed-timestep physics substeps (max 5 substeps/frame)
    physAccum += safeDt;
    let substeps = 0;
    while (physAccum >= FIXED_DT && substeps < MAX_FIXED_SUBSTEPS) {
      snapshotPose(_prevPose);
      stepPhysics(FIXED_DT, throttleIn, brakeIn, steerIn, handbrakeIn, boostIn);
      snapshotPose(_currPose);
      physAccum -= FIXED_DT;
      substeps++;
    }
    if (physAccum > FIXED_DT) {
      physAccum = FIXED_DT;
    }
    lastSubstepCount = substeps;
    lastInterpAlpha = clamp(physAccum / FIXED_DT, 0.0, 1.0);
    interpolatePose(lastInterpAlpha);

    // 3. Periodic Reverse-Geocode Refresh (~5.5 Hz)
    geoTimer += safeDt;
    if (geoTimer >= 0.18) {
      geoTimer = 0;
      updateReverseGeocode();
    }

    // 4. Populate Reusable Zero-Allocation Telemetry Object (locked to interpolated _renderPose!)
    const totalSpeedMs = Math.hypot(velX, velZ);
    const speedKmh = totalSpeedMs * 3.6;
    const speedMph = totalSpeedMs * 2.2369363;

    _telemetry.active = active;
    _telemetry.mph = speedMph;
    _telemetry.kmh = speedKmh;
    _telemetry.speedMs = totalSpeedMs;
    _telemetry.gear = gear;
    _telemetry.rpm01 = rpm01;
    _telemetry.headingRad = _renderPose.heading;
    _telemetry.x = _renderPose.x;
    _telemetry.y = _renderPose.y;
    _telemetry.z = _renderPose.z;
    _telemetry.elevationAboveGround = Math.max(0, _renderPose.y - (currentGroundY + ROAD_SURFACE_OFFSET));
    _telemetry.onElevatedDeck = currentOnElevated;
    _telemetry.onTunnel = currentOnTunnel;
    _telemetry.inTunnel = currentInTunnel;
    _telemetry.streetName = cachedStreetName;
    _telemetry.neighborhood = cachedNeighborhood;
    _telemetry.vehicleType = vehicleType;
    _telemetry.vehicleLabel = currentSpec.label;
    _telemetry.vehicleClass = currentSpec.classLabel;
    _telemetry.rigSource = currentModel.source || "procedural";
    _telemetry.cameraMode = cameraMode;
    _telemetry.cameraModeLabel = CAMERA_LABELS[cameraMode];
    _telemetry.drifting = drifting;
    _telemetry.slipRatio = slipRatio;
    _telemetry.slipAngleRad = slipAngleRad;
    _telemetry.health01 = health01;
    _telemetry.brakeHeat01 = brakeHeat01;
    _telemetry.backfirePop = backfirePop;
    // Smooth visual envelope for sustained afterburner flame ignition & shutoff
    const targetBoostVis = boosting ? 1.0 : 0.0;
    boostVisual01 += (targetBoostVis - boostVisual01) * (1.0 - Math.exp(-safeDt * (boosting ? 18.0 : 12.5)));
    if (boostVisual01 < 0.004) boostVisual01 = 0.0;

    _telemetry.boost01 = boost01;
    _telemetry.boosting = boosting;
    _telemetry.nitroMk2 = vehicleUpgrades.nitroMk2;
    _telemetry.armorMk2 = vehicleUpgrades.armorMk2;
    _telemetry.vipTuning = vehicleUpgrades.vipTuning;
    _telemetry.headlightsOn = headlightsOn;
    _telemetry.sirenOn = sirenOn;
    _telemetry.throttle = throttleIn;
    _telemetry.brake = brakeIn;
    _telemetry.steerAngle = _renderPose.steerAngle;
    _telemetry.handbrake = handbrakeIn;
    _telemetry.reversing = lastReversing;
    _telemetry.hornActive = hornActive;
    _telemetry.impactIntensity = impactIntensity;
    _telemetry.curbBump = curbBumpIntensity;
    _telemetry.turnSignal = turnSignal;
    _telemetry.surfaceType = currentSurfaceType;
    _telemetry.isAirborne = isAirborne;
    _telemetry.wheelSuspFL = _renderPose.susp0;
    _telemetry.wheelSuspFR = _renderPose.susp1;
    _telemetry.wheelSuspRL = _renderPose.susp2;
    _telemetry.wheelSuspRR = _renderPose.susp3;
    _telemetry.worldEventSeq = worldEventSeq;

    // 5. Sync 3D Rig Bones, Lights, VFX, Critically-Damped Camera, Drift Smoke & Driving Audio
    syncVisualTransform(nightFactor);
    updateCamera(safeDt, totalSpeedMs);
    if (camera && active) camera.updateMatrixWorld();

    if (impactIntensity > 0.06) {
      impactSmokeCooldown = 0.42;
    } else if (impactSmokeCooldown > 0) {
      impactSmokeCooldown = Math.max(0.0, impactSmokeCooldown - safeDt);
    }

    const rDirX = Math.sin(_renderPose.heading);
    const rDirZ = Math.cos(_renderPose.heading);
    const rLeftX = rDirZ;
    const rLeftZ = -rDirX;
    const halfWB = currentSpec.wheelBase * 0.5;
    const halfTrk = currentSpec.trackHalf;
    const rearZ = -halfWB;
    const rlX = _renderPose.x + rDirX * rearZ + rLeftX * halfTrk;
    const rlZ = _renderPose.z + rDirZ * rearZ + rLeftZ * halfTrk;
    const rrX = _renderPose.x + rDirX * rearZ - rLeftX * halfTrk;
    const rrZ = _renderPose.z + rDirZ * rearZ - rLeftZ * halfTrk;
    const canEmitSkids = active && totalSpeedMs >= 4.0 && (drifting || slipRatio > 0.28);
    const canEmitSmoke = active && totalSpeedMs >= 4.0 && impactSmokeCooldown <= 0.0 && (drifting || slipRatio > 0.34);
    driftVfx.update(
      safeDt,
      canEmitSmoke,
      canEmitSkids,
      slipRatio,
      rlX, _renderPose.y, rlZ,
      rrX, _renderPose.y, rrZ,
      rLeftX, rLeftZ,
      velX, velZ,
      isAirborne,
      camera
    );

    const exAb = currentModel && currentModel.extra ? currentModel.extra.afterburner : null;
    const emitExhaustSparks = active && (boosting || backfireTimer > 0.001) && Boolean(exAb);
    if (emitExhaustSparks) {
      vehiclePivot.updateMatrixWorld(true);
    }
    const chassisMatW =
      emitExhaustSparks && currentModel && currentModel.bones && currentModel.bones.chassis
        ? currentModel.bones.chassis.matrixWorld
        : vehiclePivot.matrixWorld;
    exhaustSparkVfx.update(
      safeDt,
      emitExhaustSparks,
      boosting,
      vehicleUpgrades.nitroMk2,
      exAb ? exAb.tips : null,
      chassisMatW,
      velX,
      velZ,
      _renderPose.y,
      camera
    );

    if (audio && typeof audio.update === "function") {
      audio.update(_telemetry, safeDt);
    }

    return _telemetry;
  }

  // Initial spawn cleanly grounded on road
  if (Number.isFinite(options.startX) && Number.isFinite(options.startZ)) {
    teleport(options.startX, options.startZ, headingRad);
  } else {
    resetToNearestRoad(28.0, -10.0);
  }

  function setTunnelAndWaterfrontSystem(sys) {
    tunnelWaterfrontSys = sys || null;
  }

  function setBuildingDestructionSystem(sys) {
    buildingDestructionSys = sys || null;
  }

  function setRoadCratersSystem(sys) {
    roadCratersSys = sys || null;
  }

  function addCameraShake(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return camShake;
    camShake = Math.min(0.75, camShake + amount);
    return camShake;
  }

  function triggerHitKick(intensity = 0.65) {
    const k = clamp(Number.isFinite(intensity) ? intensity : 0.65, 0.1, 1.5);
    addCameraShake(0.24 * k);
    const kickDeg = clamp(2.4 * k, 0.0, 3.6);
    fovPunchAmp = Math.max(fovPunchAmp, kickDeg);
    fovPunchTimer = FOV_PUNCH_DURATION;
    return { camShake, fovKickDeg: fovPunchAmp, durationSec: FOV_PUNCH_DURATION };
  }

  // Boot HDR PSO pre-warm helper: eliminates cold ANGLE/D3D11 shader compile freeze on first enterDrivingMode()!
  const _warmDir = new THREE.Vector3();
  let isWarmupActive = false;

  function whenReady(rawId = vehicleType) {
    const id = resolveVehicleId(rawId);
    ensureVehicleRig(id);
    return rigLoadPromises.get(id) || Promise.resolve(null);
  }

  function prewarmCollisionAround(x, z) {
    if (Number.isFinite(x) && Number.isFinite(z)) {
      colWorld.ensureLocalGeometryIndexed(x, z);
    }
  }

  function setWarmup(on, cam = null) {
    const enable = Boolean(on);
    if (enable) {
      isWarmupActive = true;
      let wx = posX;
      let wy = posY;
      let wz = posZ;
      if (cam && cam.position) {
        if (typeof cam.getWorldDirection === "function") cam.getWorldDirection(_warmDir);
        else _warmDir.set(0, 0, -1);
        wx = cam.position.x + _warmDir.x * 15.0;
        wy = cam.position.y + _warmDir.y * 15.0;
        wz = cam.position.z + _warmDir.z * 15.0;
      }
      rootGroup.visible = true;
      vehiclePivot.position.set(wx, wy, wz);
      vehiclePivot.rotation.set(0, 0, 0);
      vehiclePivot.scale.set(0.02, 0.02, 0.02);
      if (currentModel) {
        currentModel.root.visible = true;
        const L = currentModel.lights;
        if (L) {
          if (L.beamGroup) L.beamGroup.visible = true;
          if (L.beamMat) L.beamMat.opacity = 0.08;
          if (L.hlHaloGroup) L.hlHaloGroup.visible = true;
          if (L.drlHaloGroup) L.drlHaloGroup.visible = true;
          if (L.brakeHaloGroup) L.brakeHaloGroup.visible = true;
          if (L.reverseHaloGroup) L.reverseHaloGroup.visible = true;
          if (L.turnLeftHaloGroup) L.turnLeftHaloGroup.visible = true;
          if (L.turnRightHaloGroup) L.turnRightHaloGroup.visible = true;
        }
        if (currentModel.extra && currentModel.extra.boostFlameGroup) {
          currentModel.extra.boostFlameGroup.visible = true;
          const ab = currentModel.extra.afterburner;
          if (ab && ab.plumeMat && ab.glowMat) {
            ab.plumeMat.uniforms.uIntensity.value = 0.45;
            ab.plumeMat.uniforms.uMode.value = 1.0;
            ab.glowMat.uniforms.uIntensity.value = 0.45;
            ab.glowMat.uniforms.uMode.value = 1.0;
          }
        }
      }
      if (typeof driftVfx.setWarmup === "function") {
        driftVfx.setWarmup(true, wx, wy, wz);
      }
      if (typeof exhaustSparkVfx.setWarmup === "function") {
        exhaustSparkVfx.setWarmup(true, wx, wy, wz);
      }
    } else if (isWarmupActive) {
      isWarmupActive = false;
      vehiclePivot.scale.set(1, 1, 1);
      if (typeof driftVfx.setWarmup === "function") {
        driftVfx.setWarmup(false, 0, 0, 0);
      }
      if (typeof exhaustSparkVfx.setWarmup === "function") {
        exhaustSparkVfx.setWarmup(false, 0, 0, 0);
      }
      rootGroup.visible = visible;
      syncVisualTransform(lastNightFactor);
    }
  }

  function setVehicleUpgrades(upgrades = {}) {
    if (!upgrades || typeof upgrades !== "object") return { ...vehicleUpgrades };
    const prevArmor = vehicleUpgrades.armorMk2;
    const prevNitro = vehicleUpgrades.nitroMk2;
    if ("nitroMk2" in upgrades || "nitro_mk2" in upgrades) {
      vehicleUpgrades.nitroMk2 = Boolean(upgrades.nitroMk2 ?? upgrades.nitro_mk2);
    }
    if ("armorMk2" in upgrades || "armor_mk2" in upgrades) {
      vehicleUpgrades.armorMk2 = Boolean(upgrades.armorMk2 ?? upgrades.armor_mk2);
    }
    if ("vipTuning" in upgrades || "vip_garage" in upgrades || "vipGarage" in upgrades) {
      vehicleUpgrades.vipTuning = Boolean(upgrades.vipTuning ?? upgrades.vip_garage ?? upgrades.vipGarage);
    }
    if (!prevArmor && vehicleUpgrades.armorMk2) {
      health01 = 1.0;
      impactIntensity = 0.0;
    }
    if (!prevNitro && vehicleUpgrades.nitroMk2) {
      boost01 = 1.0;
    }
    _telemetry.nitroMk2 = vehicleUpgrades.nitroMk2;
    _telemetry.armorMk2 = vehicleUpgrades.armorMk2;
    _telemetry.vipTuning = vehicleUpgrades.vipTuning;
    _telemetry.health01 = health01;
    _telemetry.boost01 = boost01;
    return { ...vehicleUpgrades };
  }

  function repairVehicle() {
    health01 = 1.0;
    impactIntensity = 0.0;
    _telemetry.health01 = health01;
    return health01;
  }

  function setCallbacks(cbs = {}) {
    if (typeof cbs.sampleSurface === "function") sampleSurfaceCb = cbs.sampleSurface;
    if (typeof cbs.sampleTerrain === "function") sampleTerrainCb = cbs.sampleTerrain;
    if (typeof cbs.collideViaductBarriers === "function") collideViaductCb = cbs.collideViaductBarriers;
    if (typeof cbs.resolveTrafficCollisions === "function") resolveTrafficCb = cbs.resolveTrafficCollisions;
    if (typeof cbs.collideWorldProps === "function") collideWorldPropsCb = cbs.collideWorldProps;
    if (cbs.tunnelAndWaterfrontSystem !== undefined) tunnelWaterfrontSys = cbs.tunnelAndWaterfrontSystem || null;
    if (cbs.buildingDestruction !== undefined) buildingDestructionSys = cbs.buildingDestruction || null;
    if (cbs.audio) audio = cbs.audio;
  }

  function dispose() {
    disposed = true;
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    }
    if (domElement && typeof domElement.removeEventListener === "function") {
      domElement.removeEventListener("pointerdown", handlePointerDown);
    }
    driftVfx.dispose();
    exhaustSparkVfx.dispose();
    for (const k of Object.keys(sharedTextures)) {
      if (sharedTextures[k] && typeof sharedTextures[k].dispose === "function") {
        sharedTextures[k].dispose();
      }
    }
    tripoLruOrder.length = 0;
    for (const id of Object.keys(vehicleRigs)) {
      disposeVehicleRig(vehicleRigs[id]);
    }
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    group: rootGroup,
    step,
    update: step,
    setActive,
    isActive: () => active,
    parkOnStreet,
    getParkedState,
    resolveCharacterCollision,
    sweepCameraArm,
    setVisible: (v) => {
      visible = Boolean(v);
      rootGroup.visible = visible;
    },
    setVehicleType,
    getVehicleType: () => vehicleType,
    getVehicleSpecs: () => VEHICLE_SPECS,
    getVehicleCatalog,
    getActiveRig: () => currentModel,
    getRigSource: (id = vehicleType) => vehicleRigs[resolveVehicleId(id)]?.source || "unloaded",
    preloadAllVehicles,
    swapRigFromBuffer,
    setCameraMode,
    cycleCameraMode,
    getCameraMode: () => cameraMode,
    setHeadlights,
    toggleHeadlights,
    setSiren,
    toggleSiren,
    setHorn: (on) => {
      keys.horn = Boolean(on);
      progInput.horn = Boolean(on);
    },
    setInput,
    clearInputs,
    resetToNearestRoad,
    teleport,
    getHealth: () => health01,
    setHealth: (v) => {
      health01 = clamp(Number.isFinite(v) ? v : health01, 0.05, 1.0);
      return health01;
    },
    repairVehicle,
    setVehicleUpgrades,
    getVehicleUpgrades: () => ({ ...vehicleUpgrades }),
    getTelemetry: () => _telemetry,
    getHeadlightState: () => _headlightState,
    toggleRadio: () => {
      if (audio && typeof audio.initOnGesture === "function") audio.initOnGesture();
      return audio && typeof audio.toggleRadio === "function" ? audio.toggleRadio() : false;
    },
    loadCustomRadioFile: (file, title) => {
      if (audio && typeof audio.initOnGesture === "function") audio.initOnGesture();
      if (audio && typeof audio.loadCustomRadioFile === "function") {
        return audio.loadCustomRadioFile(file, title);
      }
      return Promise.resolve({ ok: false, error: "Audio engine unavailable", title: "", durationSec: 0, isCustom: false });
    },
    getRadioInfo: () => (audio && typeof audio.getRadioInfo === "function" ? audio.getRadioInfo() : null),
    getAudioDebugState: () => (audio && typeof audio.getDebugState === "function" ? audio.getDebugState() : null),
    setCallbacks,
    setTunnelAndWaterfrontSystem,
    setBuildingDestructionSystem,
    setRoadCratersSystem,
    addCameraShake,
    triggerHitKick,
    whenReady,
    prewarmCollisionAround,
    setWarmup,
    getFixedStepStats: () => ({
      fixedDt: FIXED_DT,
      accum: physAccum,
      alpha: lastInterpAlpha,
      substeps: lastSubstepCount,
    }),
    registerBuildingChunk: (mesh) => colWorld.registerBuildingChunk(mesh),
    unregisterBuildingChunk: (mesh) => colWorld.unregisterBuildingChunk(mesh),
    addBuildingOBBs: (obbs) => colWorld.addOBBList(obbs),
    setHeroGroup: (grp) => colWorld.registerHeroGroup(grp),
    setLandMesh: (mesh) => colWorld.indexLandSeawall(mesh),
    setTrafficGraph: (rawGraph) => indexTrafficGraph(rawGraph),
    setBuildingData: (bldgIndex, bldgMeta, addFallbackOBBs = false) =>
      indexBuildingData(bldgIndex, bldgMeta, addFallbackOBBs),
    getCollisionStats: () => ({
      ...colWorld.getStats(),
      collisionsTotal: collisionCount,
      roadSegments: roadSegCount,
      geoCells: geoGrid.size,
    }),
    dispose,
  };
}

export const PlayerVehicle = createPlayerVehicle;
export default createPlayerVehicle;
