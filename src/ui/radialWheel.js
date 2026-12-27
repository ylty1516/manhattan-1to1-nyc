/**
 * GTA-6 / 7 Interactive 4-Tab SVG Radial Wheel
 *
 * Triggered by holding or toggling `Tab` (or clicking `[TAB] 轮盘`).
 * Switch tabs seamlessly with `Q` / `E` or clicking tab pills:
 *  1. 车库 GARAGE     — Dynamically populated from `playerVehicle.getVehicleCatalog()`
 *                       (6 curated Tripo Showroom vehicles w/ bespoke SVG silhouettes & 4-bar stats)
 *  2. 视角 CAMERA     — Driving Chase/Hood/Cockpit/Top-Down + Orbit/Fly/Street/Tour/Taxi
 *  3. 光影 ATMOSPHERE — Interactive circular 24h Sun/Moon dial + 6 cinematic mood wedges
 *  4. 瞬移 FAST TRAVEL — 8 iconic Manhattan zones (drive-here or fly-here)
 *
 * Zero external UI libraries. Crisp geometric SVG, GPU-composited transitions, `btn.blur()`.
 */

import { latLonToLocal } from "../geo/projection.js";

const STYLE_ID = "nyc-gta-radial-wheel-styles";

export const DEFAULT_VEHICLE_CATALOG = Object.freeze([
  {
    id: "taxi",
    name: "NYC Yellow Cab",
    nameZh: "纽约黄出租",
    subtitle: "Crown Victoria · Medallion Taxi",
    classLabel: "NYC SEDAN",
    accent: "#f6c438",
    specs: { speed: 62, accel: 60, handling: 76, mass: 56 },
    modelUrl: "/models/vehicles/taxi.glb",
  },
  {
    id: "police",
    name: "NYPD Interceptor",
    nameZh: "NYPD 警用追击车",
    subtitle: "Explorer Police Utility · AWD",
    classLabel: "PURSUIT AWD",
    accent: "#4cc9ff",
    specs: { speed: 78, accel: 76, handling: 82, mass: 78 },
    modelUrl: "/models/vehicles/police.glb",
  },
  {
    id: "supercar",
    name: "V12 Hypercar",
    nameZh: "意式 V12 超跑",
    subtitle: "Aventador SVJ · Mid-Engine AWD",
    classLabel: "HYPER AWD",
    accent: "#ff5c6c",
    specs: { speed: 100, accel: 98, handling: 94, mass: 48 },
    modelUrl: "/models/vehicles/supercar.glb",
  },
  {
    id: "porsche",
    name: "Porsche 911 GT3 RS",
    nameZh: "保时捷 911 GT3 RS",
    subtitle: "Flat-6 Track Coupe · 9,000 RPM",
    classLabel: "TRACK RWD",
    accent: "#f59e0b",
    specs: { speed: 94, accel: 92, handling: 100, mass: 42 },
    modelUrl: "/models/vehicles/porsche.glb",
  },
  {
    id: "muscle",
    name: "V8 Widebody Muscle",
    nameZh: "美式 V8 肌肉车",
    subtitle: "Challenger SRT Hellcat · Supercharged",
    classLabel: "MUSCLE RWD",
    accent: "#fb7185",
    specs: { speed: 92, accel: 90, handling: 72, mass: 72 },
    modelUrl: "/models/vehicles/muscle.glb",
  },
  {
    id: "gwagon",
    name: "Mercedes-AMG G63",
    nameZh: "奔驰 AMG G63",
    subtitle: "Twin-Turbo V8 Luxury Icon SUV",
    classLabel: "LUXURY SUV",
    accent: "#cbd5e1",
    specs: { speed: 76, accel: 78, handling: 70, mass: 96 },
    modelUrl: "/models/vehicles/gwagon.glb",
  },
]);

export const CAMERA_WHEEL_ITEMS = Object.freeze([
  { id: "drive_chase", label: "追尾驾驶", sub: "Driving · Chase", tag: "DRIVE", mode: "drive", drivingCameraMode: "chase" },
  { id: "drive_hood", label: "引擎盖", sub: "Driving · Hood", tag: "DRIVE", mode: "drive", drivingCameraMode: "hood" },
  { id: "drive_cockpit", label: "驾驶舱", sub: "Driving · Cockpit", tag: "DRIVE", mode: "drive", drivingCameraMode: "cockpit" },
  { id: "drive_topdown", label: "经典俯视", sub: "Driving · Top-Down", tag: "DRIVE", mode: "drive", drivingCameraMode: "topdown" },
  { id: "orbit", label: "鸟瞰轨道", sub: "Aerial · Orbit", tag: "EXPLORE", mode: "orbit" },
  { id: "fly", label: "自由飞行", sub: "Free Fly · WASD", tag: "EXPLORE", mode: "fly" },
  { id: "street", label: "街道漫步", sub: "1.75m Street Walk", tag: "EXPLORE", mode: "street" },
  { id: "tour", label: "自动航拍", sub: "Heli Skyline Tour", tag: "CINEMA", mode: "tour" },
  { id: "taxi", label: "乘车巡游", sub: "Ride NYC Yellow Cab", tag: "CINEMA", mode: "taxi" },
]);

export const ATMOSPHERE_MOODS = Object.freeze([
  { id: "golden", label: "16:45 黄金午后", sub: "Golden Hour · AgX 4:1", hour: 16.75, weather: "golden", accent: "#f6b85b" },
  { id: "manhattanhenge", label: "18:10 曼哈顿悬日", sub: "299° Canyon Sunset", hour: 18.17, weather: "manhattanhenge", accent: "#ff7e47" },
  { id: "clear", label: "晴朗日间", sub: "Crisp Clear Daylight", hour: 13.5, weather: "clear", accent: "#62c6ff" },
  { id: "morning_mist", label: "清晨薄雾", sub: "Hudson Dawn Mist", hour: 7.4, weather: "morning_mist", accent: "#b8d6f0" },
  { id: "after_rain", label: "雨后反光", sub: "Wet Asphalt Reflections", hour: 17.4, weather: "after_rain", accent: "#60a5fa" },
  { id: "neon_rain", label: "午夜霓虹雨", sub: "Midnight Neon Bokeh", hour: 22.5, weather: "neon_rain", accent: "#e879f9" },
]);

export const FAST_TRAVEL_ZONES = Object.freeze([
  {
    id: "midtown",
    label: "中城 · 帝国大厦",
    sub: "Midtown · 5th Ave & 34th",
    lat: 40.7484405,
    lon: -73.9856644,
    camOffset: [520, 380, 620],
    lookElev: 140,
  },
  {
    id: "fidi",
    label: "下城金融区 · 华尔街",
    sub: "FiDi · One WTC & NYSE",
    lat: 40.7082,
    lon: -74.0110,
    camOffset: [420, 310, 520],
    lookElev: 110,
  },
  {
    id: "times_square",
    label: "时代广场",
    sub: "Times Square · Broadway",
    lat: 40.75622,
    lon: -73.98656,
    camOffset: [165, 138, -235],
    lookElev: 55,
  },
  {
    id: "central_park",
    label: "中央公园",
    sub: "Bethesda Terrace & Lake",
    lat: 40.773856,
    lon: -73.97101,
    camOffset: [260, 175, 290],
    lookElev: 25,
  },
  {
    id: "brooklyn_bridge",
    label: "布鲁克林大桥",
    sub: "Brooklyn Bridge Span",
    lat: 40.7061,
    lon: -73.9969,
    camOffset: [340, 180, 390],
    lookElev: 42,
  },
  {
    id: "hudson_yards",
    label: "哈德逊广场",
    sub: "30 Hudson Yards · The Edge",
    lat: 40.753949,
    lon: -74.000555,
    camOffset: [-420, 230, 340],
    lookElev: 185,
  },
  {
    id: "rotunda_79",
    label: "79 街环形立交",
    sub: "79th St Boat Basin Rotunda",
    lat: 40.7854,
    lon: -73.9843,
    camOffset: [-260, 155, 220],
    lookElev: 18,
  },
  {
    id: "soho",
    label: "SoHo · 西村",
    sub: "Cast-Iron Historic Cobbles",
    lat: 40.7233,
    lon: -74.0012,
    camOffset: [210, 130, 250],
    lookElev: 28,
  },
]);

const TABS = [
  { id: "garage", label: "车库", en: "GARAGE" },
  { id: "camera", label: "视角", en: "CAMERA" },
  { id: "atmosphere", label: "光影", en: "ATMOSPHERE" },
  { id: "travel", label: "瞬移", en: "FAST TRAVEL" },
];

const WHEEL_CSS = /* css */ `
.gta-wheel-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  background: radial-gradient(circle at 50% 50%, rgba(10, 16, 28, 0.36) 0%, rgba(4, 8, 16, 0.68) 100%);
  backdrop-filter: blur(8px) saturate(135%);
  -webkit-backdrop-filter: blur(8px) saturate(135%);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  user-select: none;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  transition: opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0.16s;
}

.gta-wheel-backdrop:not(.is-open),
.gta-wheel-backdrop:not(.is-open) * {
  pointer-events: none !important;
}

.gta-wheel-backdrop.is-open {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0s;
}

/* Top 4-Tab Bar */
.gta-wheel-tabs {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 6px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.84);
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  transform: translateY(-6px);
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-wheel-backdrop.is-open .gta-wheel-tabs {
  transform: translateY(0);
}

.gta-wheel-qekey {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10px;
  font-weight: 700;
  color: rgba(186, 204, 228, 0.78);
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.gta-wheel-tab-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(212, 224, 242, 0.82);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 14px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.gta-wheel-tab-btn span.en {
  font-size: 9.5px;
  letter-spacing: 0.1em;
  opacity: 0.62;
  font-weight: 700;
}

.gta-wheel-tab-btn:hover {
  background: rgba(255, 255, 255, 0.09);
  color: #ffffff;
}

.gta-wheel-tab-btn.is-active {
  background: linear-gradient(135deg, rgba(246, 178, 66, 0.36), rgba(76, 201, 255, 0.34));
  border-color: rgba(255, 212, 128, 0.64);
  color: #ffffff;
}

.gta-wheel-tab-btn:focus {
  outline: none;
}

/* Central Radial Ring Stage */
.gta-wheel-stage {
  position: relative;
  width: 472px;
  height: 472px;
  transform: scale(0.92);
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-wheel-backdrop.is-open .gta-wheel-stage {
  transform: scale(1);
}

.gta-wheel-svg {
  width: 472px;
  height: 472px;
  display: block;
  overflow: visible;
}

.gta-wedge-group {
  cursor: pointer;
}

.gta-wedge-path {
  fill: rgba(11, 17, 29, 0.80);
  stroke: rgba(255, 255, 255, 0.14);
  stroke-width: 1.2;
  transition: fill 0.12s ease, stroke 0.12s ease;
}

.gta-wedge-group.is-hovered .gta-wedge-path {
  fill: rgba(28, 46, 74, 0.92);
  stroke: rgba(255, 206, 114, 0.92);
  stroke-width: 2;
}

.gta-wedge-group.is-selected .gta-wedge-path {
  fill: rgba(22, 42, 68, 0.90);
  stroke: rgba(82, 210, 255, 0.88);
  stroke-width: 1.8;
}

.gta-wedge-accent {
  fill: none;
  stroke-width: 3.5;
  stroke-linecap: round;
  opacity: 0.45;
  transition: opacity 0.12s ease;
}

.gta-wedge-group.is-hovered .gta-wedge-accent,
.gta-wedge-group.is-selected .gta-wedge-accent {
  opacity: 1;
}

.gta-wedge-label {
  fill: #f4f7fc;
  font-size: 11.5px;
  font-weight: 700;
  text-anchor: middle;
  pointer-events: none;
}

.gta-wedge-sub {
  fill: rgba(178, 198, 224, 0.78);
  font-size: 8.8px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-anchor: middle;
  pointer-events: none;
}

/* Center Telemetry Hub */
.gta-wheel-hub {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 184px;
  height: 184px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(circle at 50% 30%, rgba(20, 30, 48, 0.94) 0%, rgba(8, 13, 22, 0.96) 100%);
  border: 1.5px solid rgba(255, 255, 255, 0.18);
  box-shadow:
    0 12px 34px rgba(0, 0, 0, 0.58),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16px 14px;
  text-align: center;
  color: #f4f7fc;
  pointer-events: none;
}

.gta-wheel-backdrop.is-open .gta-wheel-hub {
  pointer-events: auto;
}

.gta-hub-kicker {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #f6c458;
  margin-bottom: 2px;
  white-space: nowrap;
}

.gta-hub-title {
  font-size: 14px;
  font-weight: 800;
  line-height: 1.2;
  color: #ffffff;
  max-width: 154px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gta-hub-sub {
  font-size: 10px;
  color: rgba(182, 200, 226, 0.80);
  margin-top: 2px;
  max-width: 152px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 4-Bar Vehicle Perf Stats inside Center Hub */
.gta-hub-stats {
  width: 134px;
  margin-top: 9px;
  display: flex;
  flex-direction: column;
  gap: 4.5px;
}

.gta-stat-row {
  display: grid;
  grid-template-columns: 28px 1fr;
  align-items: center;
  gap: 6px;
}

.gta-stat-lbl {
  font-size: 9.5px;
  font-weight: 600;
  color: rgba(186, 204, 228, 0.86);
  text-align: right;
  white-space: nowrap;
}

.gta-stat-track {
  height: 4.5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.gta-stat-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #4cc9ff, #f6c458);
  transition: width 0.16s ease;
}

/* Interactive 24h Circular Sun/Moon Dial (Atmosphere Tab) — r=113px covers 100% of thumb at dialR=102px */
.gta-time-dial-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 226px;
  height: 226px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  cursor: grab;
  pointer-events: none;
}

.gta-wheel-backdrop.is-open .gta-time-dial-ring {
  pointer-events: auto;
}

.gta-time-dial-ring:active {
  cursor: grabbing;
}

.gta-hub-time-big {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
  margin: 2px 0;
}

/* Fast Travel Mode Switch inside Hub */
.gta-travel-mode-row {
  display: inline-flex;
  gap: 4px;
  margin-top: 10px;
}

.gta-travel-pill {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(226, 236, 250, 0.86);
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}

.gta-travel-pill.is-active {
  background: rgba(246, 178, 66, 0.34);
  border-color: rgba(255, 212, 128, 0.82);
  color: #ffffff;
}

.gta-travel-pill:focus {
  outline: none;
}

.gta-wheel-footer-hint {
  font-size: 11px;
  color: rgba(214, 228, 248, 0.78);
  padding: 5px 14px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.12);
  white-space: nowrap;
}

.gta-wheel-footer-hint kbd {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10px;
  padding: 0.5px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}
`;

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = WHEEL_CSS;
  document.head.appendChild(st);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function formatHour(h) {
  const safe = Number.isFinite(h) ? h : 16.75;
  const totalMins = Math.round((((safe % 24) + 24) % 24) * 60);
  const hh = Math.floor(totalMins / 60) % 24;
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Normalizes arbitrary vehicle catalog specs (either 0..1, 0..100, or physical units) into 0..100% bars.
 */
function normalizePerfValue(val, key) {
  if (!Number.isFinite(val)) return 65;
  if (val >= 0 && val <= 1.05) return clamp(Math.round(val * 100), 10, 100);
  if (key === "mass" && val > 150) {
    // Physical kg (1300kg -> 35%, 2700kg -> 98%)
    return clamp(Math.round(((val - 1100) / 1600) * 100), 18, 100);
  }
  if (key === "speed" && val > 120) {
    // Physical km/h (160 -> 48%, 340 -> 100%)
    return clamp(Math.round((val / 340) * 100), 20, 100);
  }
  return clamp(Math.round(val), 10, 100);
}

function normalizeVehicleEntry(raw, idx) {
  const id = String(raw?.id || `car_${idx}`).toLowerCase();
  const fallback = DEFAULT_VEHICLE_CATALOG.find((d) => d.id === id) || DEFAULT_VEHICLE_CATALOG[idx % DEFAULT_VEHICLE_CATALOG.length];
  const sp = raw?.specs || {};
  const primaryZh = raw?.nameZh || raw?.labelZh || (/[\u4e00-\u9fff]/.test(String(raw?.name || "")) ? raw.name : fallback.nameZh);
  const primaryEn = raw?.nameEn || (!/[\u4e00-\u9fff]/.test(String(raw?.name || "")) && raw?.name ? raw.name : fallback.name);
  return {
    id,
    name: primaryEn,
    nameZh: primaryZh || primaryEn,
    subtitle: raw?.subtitle || fallback.subtitle,
    classLabel: raw?.classLabel || fallback.classLabel,
    accent: raw?.accent || fallback.accent,
    modelUrl: raw?.modelUrl || fallback.modelUrl,
    specs: {
      speed: normalizePerfValue(sp.speed ?? raw?.speed, "speed"),
      accel: normalizePerfValue(sp.accel ?? raw?.accel, "accel"),
      handling: normalizePerfValue(sp.handling ?? raw?.handling, "handling"),
      mass: normalizePerfValue(sp.mass ?? raw?.mass, "mass"),
    },
  };
}

/**
 * Clean custom SVG side-profile vehicle silhouettes for each of the 6 curated showroom vehicles.
 */
function getVehicleSilhouetteSvg(id, color = "#e2eeff") {
  switch (id) {
    case "taxi":
      // Classic NYC Sedan + rooftop TAXI medallion
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-20 4 L-19 -1 L-11 -2 L-6 -8 L7 -8 L13 -2 L20 -1 L20 4 Z" fill="rgba(246,196,56,0.16)"/>
        <rect x="-3" y="-11" width="6" height="2.6" rx="1" fill="#f6c438" stroke="none"/>
        <circle cx="-12" cy="5" r="3.4" fill="#0b1220"/><circle cx="12" cy="5" r="3.4" fill="#0b1220"/>
      </g>`;
    case "police":
      // NYPD Explorer Interceptor SUV + roof lightbar + pushbar
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-20 4 L-20 -3 L-16 -9 L5 -9 L12 -3 L20 -2 L20 4 Z" fill="rgba(76,201,255,0.16)"/>
        <path d="M-9 -11.4 L-2 -11.4" stroke="#ff4d63" stroke-width="2.4"/><path d="M-2 -11.4 L5 -11.4" stroke="#4cc9ff" stroke-width="2.4"/>
        <path d="M21 -1 L21 4" stroke="#e2eeff" stroke-width="2"/>
        <circle cx="-12" cy="5" r="3.8" fill="#0b1220"/><circle cx="12" cy="5" r="3.8" fill="#0b1220"/>
      </g>`;
    case "supercar":
    case "sports":
      // Low cab-forward Italian V12 razor wedge + rear aero wing
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-21 4 L-20 -1 L-15 -3 L-6 -8 L5 -7.5 L15 -2 L22 1 L21 4 Z" fill="rgba(255,92,108,0.18)"/>
        <path d="M-22 -5.5 L-17 -5.5 L-18 -2" stroke="#ff5c6c" stroke-width="1.7"/>
        <circle cx="-12.5" cy="5" r="3.5" fill="#0b1220"/><circle cx="12.5" cy="5" r="3.5" fill="#0b1220"/>
      </g>`;
    case "porsche":
      // Iconic 911 GT3 RS teardrop fastback + swan-neck GT3 wing
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-20 4 L-19 -2 L-13 -3.5 C-7 -9.5 3 -9.5 10 -3 L19 -1.5 L20 4 Z" fill="rgba(245,158,11,0.18)"/>
        <path d="M-22 -8 L-14.5 -8 M-17 -8 L-16 -3" stroke="#f59e0b" stroke-width="1.7"/>
        <circle cx="-12" cy="5" r="3.5" fill="#0b1220"/><circle cx="12" cy="5" r="3.5" fill="#0b1220"/>
      </g>`;
    case "muscle":
      // Long hood American Widebody V8 Muscle coupe
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-21 4 L-20 -3 L-13 -4 L-7 -8.5 L4 -8.5 L9 -3.5 L21 -2.5 L21 4 Z" fill="rgba(251,113,133,0.16)"/>
        <path d="M10 -5.2 L16 -5.2" stroke="#fb7185" stroke-width="1.8"/>
        <circle cx="-12.5" cy="5" r="3.7" fill="#0b1220"/><circle cx="12.5" cy="5" r="3.7" fill="#0b1220"/>
      </g>`;
    case "gwagon":
    case "suv":
    default:
      // Boxy iconic Mercedes-AMG G63 G-Wagon + rear spare tire
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-17 4 L-17 -10 L6 -10 L10 -3.5 L19 -3 L19 4 Z" fill="rgba(203,213,225,0.16)"/>
        <rect x="-21" y="-6.5" width="3.5" height="8" rx="1.4" fill="rgba(203,213,225,0.35)"/>
        <circle cx="-10.5" cy="5.2" r="4.0" fill="#0b1220"/><circle cx="11.5" cy="5.2" r="4.0" fill="#0b1220"/>
      </g>`;
  }
}

function describeAnnularWedge(cx, cy, rIn, rOut, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const x0o = cx + Math.cos(a0) * rOut;
  const y0o = cy + Math.sin(a0) * rOut;
  const x1o = cx + Math.cos(a1) * rOut;
  const y1o = cy + Math.sin(a1) * rOut;
  const x1i = cx + Math.cos(a1) * rIn;
  const y1i = cy + Math.sin(a1) * rIn;
  const x0i = cx + Math.cos(a0) * rIn;
  const y0i = cy + Math.sin(a0) * rIn;
  return `M ${x0o.toFixed(2)} ${y0o.toFixed(2)} A ${rOut} ${rOut} 0 ${large} 1 ${x1o.toFixed(2)} ${y1o.toFixed(2)} L ${x1i.toFixed(2)} ${y1i.toFixed(2)} A ${rIn} ${rIn} 0 ${large} 0 ${x0i.toFixed(2)} ${y0i.toFixed(2)} Z`;
}

function describeArc(cx, cy, r, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const x0 = cx + Math.cos(a0) * r;
  const y0 = cy + Math.sin(a0) * r;
  const x1 = cx + Math.cos(a1) * r;
  const y1 = cy + Math.sin(a1) * r;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * Creates the interactive GTA-6 4-Tab Radial Wheel.
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {Array} [options.vehicleCatalog] Dynamic catalog from `playerVehicle.getVehicleCatalog()`
 * @param {string} [options.initialVehicle="taxi"]
 * @param {string} [options.initialMode="orbit"]
 * @param {string} [options.initialDrivingCamera="chase"]
 * @param {number} [options.initialHour=16.75]
 * @param {string} [options.initialWeather="golden"]
 * @param {(vehicleId: string, entry: Object) => void} [options.onSelectVehicle]
 * @param {(sel: {mode: string, drivingCameraMode?: string}) => void} [options.onSelectCamera]
 * @param {(mood: {id: string, hour: number, weather: string}) => void} [options.onSelectMood]
 * @param {(hour: number) => void} [options.onSetTime]
 * @param {(zone: {id:string, x:number, z:number, lat:number, lon:number, driveHere:boolean, camOffset:number[], lookElev:number}) => void} [options.onFastTravel]
 * @param {(isOpen: boolean) => void} [options.onOpenChange]
 */
export function createRadialWheel(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);

  const callbacks = {
    onSelectVehicle: typeof options.onSelectVehicle === "function" ? options.onSelectVehicle : null,
    onSelectCamera: typeof options.onSelectCamera === "function" ? options.onSelectCamera : null,
    onSelectMood: typeof options.onSelectMood === "function" ? options.onSelectMood : null,
    onSetTime: typeof options.onSetTime === "function" ? options.onSetTime : null,
    onFastTravel: typeof options.onFastTravel === "function" ? options.onFastTravel : null,
    onOpenChange: typeof options.onOpenChange === "function" ? options.onOpenChange : null,
  };

  let vehicleCatalog = Array.isArray(options.vehicleCatalog) && options.vehicleCatalog.length > 0
    ? options.vehicleCatalog.map(normalizeVehicleEntry)
    : DEFAULT_VEHICLE_CATALOG.map(normalizeVehicleEntry);

  let isOpenFlag = false;
  let activeTab = "garage";
  let hoveredIdx = 0;

  // Live synced state
  let currentVehicleId = String(options.initialVehicle || "taxi").toLowerCase();
  let currentMode = String(options.initialMode || "orbit").toLowerCase();
  let currentDrivingCam = String(options.initialDrivingCamera || "chase").toLowerCase();
  let currentHour = Number.isFinite(options.initialHour) ? options.initialHour : 16.75;
  let currentWeather = String(options.initialWeather || "golden");
  let travelByDrive = currentMode === "drive";

  // Hold-Tab quick release tracking
  let tabDownAt = 0;
  let tabHolding = false;
  let pointerMovedOnWheel = false;
  let draggingTimeDial = false;

  // DOM refs
  let backdropEl = null;
  let tabsEl = null;
  let stageEl = null;
  let svgEl = null;
  let hubEl = null;
  let dialRingEl = null;

  function getActiveItems() {
    if (activeTab === "garage") return vehicleCatalog;
    if (activeTab === "camera") return CAMERA_WHEEL_ITEMS;
    if (activeTab === "atmosphere") return ATMOSPHERE_MOODS;
    return FAST_TRAVEL_ZONES;
  }

  function isItemSelected(item) {
    if (activeTab === "garage") return item.id === currentVehicleId;
    if (activeTab === "camera") {
      if (item.mode === "drive") return currentMode === "drive" && item.drivingCameraMode === currentDrivingCam;
      return currentMode === item.mode;
    }
    if (activeTab === "atmosphere") return item.weather === currentWeather || item.id === currentWeather;
    return false;
  }

  function commitIndex(idx) {
    const items = getActiveItems();
    const item = items[idx];
    if (!item) return;

    if (activeTab === "garage") {
      currentVehicleId = item.id;
      if (callbacks.onSelectVehicle) callbacks.onSelectVehicle(item.id, item);
      close();
    } else if (activeTab === "camera") {
      currentMode = item.mode;
      if (item.drivingCameraMode) currentDrivingCam = item.drivingCameraMode;
      if (callbacks.onSelectCamera) {
        callbacks.onSelectCamera({ mode: item.mode, drivingCameraMode: item.drivingCameraMode });
      }
      close();
    } else if (activeTab === "atmosphere") {
      currentHour = item.hour;
      currentWeather = item.weather;
      if (callbacks.onSelectMood) callbacks.onSelectMood({ id: item.id, hour: item.hour, weather: item.weather });
      renderHub();
      renderSvg();
    } else if (activeTab === "travel") {
      const lp = latLonToLocal(item.lat, item.lon);
      if (callbacks.onFastTravel) {
        callbacks.onFastTravel({
          id: item.id,
          label: item.label,
          x: lp.x,
          z: lp.z,
          lat: item.lat,
          lon: item.lon,
          driveHere: travelByDrive,
          camOffset: item.camOffset,
          lookElev: item.lookElev,
        });
      }
      close();
    }
  }

  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.querySelectorAll(".gta-wheel-tab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === activeTab);
    });
  }

  function renderHub() {
    if (!hubEl) return;
    const items = getActiveItems();
    const item = items[clamp(hoveredIdx, 0, Math.max(0, items.length - 1))];

    if (activeTab === "garage" && item) {
      const sp = item.specs || {};
      hubEl.innerHTML = `
        <div class="gta-hub-kicker">${item.classLabel}</div>
        <div class="gta-hub-title">${item.nameZh || item.name}</div>
        <div class="gta-hub-sub">${item.name}</div>
        <div class="gta-hub-stats">
          <div class="gta-stat-row"><span class="gta-stat-lbl">极速</span><div class="gta-stat-track"><div class="gta-stat-fill" style="width:${sp.speed ?? 70}%"></div></div></div>
          <div class="gta-stat-row"><span class="gta-stat-lbl">加速</span><div class="gta-stat-track"><div class="gta-stat-fill" style="width:${sp.accel ?? 70}%"></div></div></div>
          <div class="gta-stat-row"><span class="gta-stat-lbl">操控</span><div class="gta-stat-track"><div class="gta-stat-fill" style="width:${sp.handling ?? 75}%"></div></div></div>
          <div class="gta-stat-row"><span class="gta-stat-lbl">车重</span><div class="gta-stat-track"><div class="gta-stat-fill" style="width:${sp.mass ?? 60}%"></div></div></div>
        </div>
      `;
    } else if (activeTab === "camera" && item) {
      hubEl.innerHTML = `
        <div class="gta-hub-kicker">${item.tag}</div>
        <div class="gta-hub-title">${item.label}</div>
        <div class="gta-hub-sub">${item.sub}</div>
        <div class="gta-hub-sub" style="margin-top:10px;color:#8ad8ff;">点击或松开 Tab 切换</div>
      `;
    } else if (activeTab === "atmosphere") {
      const isNight = currentHour >= 20 || currentHour < 5.5;
      hubEl.innerHTML = `
        <div class="gta-hub-kicker">${isNight ? "🌙 NYC NIGHT" : "☀ NYC TIME DIAL"}</div>
        <div class="gta-hub-time-big">${formatHour(currentHour)}</div>
        <div class="gta-hub-title" style="font-size:12px;">${item ? item.label : "拖动外环调时间"}</div>
        <div class="gta-hub-sub">拖动圆环微调 24h 光照</div>
      `;
    } else if (activeTab === "travel" && item) {
      hubEl.innerHTML = `
        <div class="gta-hub-kicker">FAST TRAVEL</div>
        <div class="gta-hub-title">${item.label}</div>
        <div class="gta-hub-sub">${item.sub}</div>
        <div class="gta-travel-mode-row">
          <button type="button" class="gta-travel-pill${travelByDrive ? " is-active" : ""}" data-travel-mode="drive">🚗 开车抵达</button>
          <button type="button" class="gta-travel-pill${!travelByDrive ? " is-active" : ""}" data-travel-mode="fly">✈ 航拍飞抵</button>
        </div>
      `;
      hubEl.querySelectorAll(".gta-travel-pill").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          b.blur();
          travelByDrive = b.dataset.travelMode === "drive";
          renderHub();
        });
      });
    }

    if (dialRingEl) {
      dialRingEl.style.display = activeTab === "atmosphere" ? "block" : "none";
    }
  }

  function renderSvg() {
    if (!svgEl) return;
    const items = getActiveItems();
    const count = items.length;
    if (count === 0) {
      svgEl.innerHTML = "";
      return;
    }

    const cx = 236;
    const cy = 236;
    const rIn = activeTab === "atmosphere" ? 114 : 104;
    const rOut = 224;
    const gapRad = 0.032;
    const step = (Math.PI * 2) / count;
    const startOffset = -Math.PI * 0.5 - step * 0.5;

    let markup = "";

    // Subtle outer tactical ring ticks
    markup += `<circle cx="${cx}" cy="${cy}" r="${rOut + 7}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="3 7" />`;

    for (let i = 0; i < count; i++) {
      const item = items[i];
      const a0 = startOffset + i * step + gapRad * 0.5;
      const a1 = startOffset + (i + 1) * step - gapRad * 0.5;
      const mid = (a0 + a1) * 0.5;
      const isHov = i === hoveredIdx;
      const isSel = isItemSelected(item);
      const accent = item.accent || (isSel ? "#52d8ff" : "#f6c458");

      const pathD = describeAnnularWedge(cx, cy, rIn, rOut, a0, a1);
      const arcD = describeArc(cx, cy, rOut - 3.5, a0 + 0.03, a1 - 0.03);

      const rMid = (rIn + rOut) * 0.5;
      const lx = cx + Math.cos(mid) * rMid;
      const ly = cy + Math.sin(mid) * rMid;

      let innerMarkup = "";
      if (activeTab === "garage") {
        innerMarkup = `
          <g transform="translate(${lx.toFixed(1)}, ${(ly - 11).toFixed(1)})">${getVehicleSilhouetteSvg(item.id, isHov ? "#ffffff" : "#d6e4f7")}</g>
          <text class="gta-wedge-label" x="${lx.toFixed(1)}" y="${(ly + 11).toFixed(1)}">${item.nameZh || item.name}</text>
          <text class="gta-wedge-sub" x="${lx.toFixed(1)}" y="${(ly + 23).toFixed(1)}">${item.classLabel}</text>
        `;
      } else if (activeTab === "camera") {
        innerMarkup = `
          <text class="gta-wedge-label" x="${lx.toFixed(1)}" y="${(ly + 1).toFixed(1)}">${item.label}</text>
          <text class="gta-wedge-sub" x="${lx.toFixed(1)}" y="${(ly + 14).toFixed(1)}">${item.tag}</text>
        `;
      } else if (activeTab === "atmosphere") {
        innerMarkup = `
          <circle cx="${lx.toFixed(1)}" cy="${(ly - 13).toFixed(1)}" r="4.5" fill="${accent}" />
          <text class="gta-wedge-label" x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}">${item.label}</text>
          <text class="gta-wedge-sub" x="${lx.toFixed(1)}" y="${(ly + 18).toFixed(1)}">${formatHour(item.hour)}</text>
        `;
      } else {
        innerMarkup = `
          <text class="gta-wedge-label" x="${lx.toFixed(1)}" y="${(ly + 1).toFixed(1)}">${item.label}</text>
          <text class="gta-wedge-sub" x="${lx.toFixed(1)}" y="${(ly + 14).toFixed(1)}">${item.id.toUpperCase()}</text>
        `;
      }

      markup += `
        <g class="gta-wedge-group${isHov ? " is-hovered" : ""}${isSel ? " is-selected" : ""}" data-idx="${i}">
          <path class="gta-wedge-path" d="${pathD}" />
          <path class="gta-wedge-accent" d="${arcD}" stroke="${accent}" />
          ${innerMarkup}
        </g>
      `;
    }

    // Atmosphere Interactive 24h Circular Sun/Moon Dial track & draggable thumb
    if (activeTab === "atmosphere") {
      const dialR = 102;
      const hourAngle = ((currentHour / 24) * Math.PI * 2) - Math.PI * 0.5;
      const tx = cx + Math.cos(hourAngle) * dialR;
      const ty = cy + Math.sin(hourAngle) * dialR;
      const isNight = currentHour >= 20 || currentHour < 5.5;
      markup += `
        <circle cx="${cx}" cy="${cy}" r="${dialR}" fill="none" stroke="rgba(255,255,255,0.20)" stroke-width="5" />
        <circle cx="${cx}" cy="${cy}" r="${dialR}" fill="none" stroke="rgba(246,196,88,0.55)" stroke-width="5" stroke-dasharray="160 480" stroke-dashoffset="-100" />
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="8.5" fill="${isNight ? "#7dd3fc" : "#ffd166"}" stroke="#0b1220" stroke-width="2.4" />
      `;
    }

    svgEl.innerHTML = markup;
  }

  function updateHoveredFromPointer(clientX, clientY) {
    if (!stageEl || draggingTimeDial) return;
    const rect = stageEl.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width * 0.5);
    const dy = clientY - (rect.top + rect.height * 0.5);
    const dist = Math.hypot(dx, dy);
    const minR = activeTab === "atmosphere" ? 110 : 88;
    if (dist < minR) return;

    const items = getActiveItems();
    const count = items.length;
    if (count === 0) return;
    const step = (Math.PI * 2) / count;
    const startOffset = -Math.PI * 0.5 - step * 0.5;
    let ang = Math.atan2(dy, dx) - startOffset;
    ang = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const nextIdx = Math.floor(ang / step) % count;
    pointerMovedOnWheel = true;
    if (nextIdx !== hoveredIdx) {
      hoveredIdx = nextIdx;
      renderSvg();
      renderHub();
    }
  }

  function scrubTimeFromPointer(clientX, clientY) {
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width * 0.5);
    const dy = clientY - (rect.top + rect.height * 0.5);
    let ang = Math.atan2(dy, dx) + Math.PI * 0.5;
    ang = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const nextHour = Math.round(((ang / (Math.PI * 2)) * 24) * 20) / 20;
    currentHour = clamp(nextHour, 0, 23.95);
    if (callbacks.onSetTime) callbacks.onSetTime(currentHour);
    renderSvg();
    renderHub();
  }

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    backdropEl = document.createElement("div");
    backdropEl.id = "gta-radial-wheel";
    backdropEl.className = "gta-wheel-backdrop";
    backdropEl.innerHTML = `
      <div class="gta-wheel-tabs" data-el="tabs">
        <span class="gta-wheel-qekey">Q</span>
        ${TABS.map(
          (t) => `<button type="button" class="gta-wheel-tab-btn${t.id === activeTab ? " is-active" : ""}" data-tab="${t.id}"><span>${t.label}</span><span class="en">${t.en}</span></button>`
        ).join("")}
        <span class="gta-wheel-qekey">E</span>
      </div>
      <div class="gta-wheel-stage" data-el="stage">
        <svg class="gta-wheel-svg" data-el="svg" viewBox="0 0 472 472"></svg>
        <div class="gta-time-dial-ring" data-el="dial" style="display:none;" title="拖动圆环实时调节 24 小时曼哈顿日照与夜景"></div>
        <div class="gta-wheel-hub" data-el="hub"></div>
      </div>
      <div class="gta-wheel-footer-hint">
        <kbd>Q</kbd> / <kbd>E</kbd> 切换分页 · 移动鼠标指向或点击确认 · <kbd>Tab</kbd> / <kbd>Esc</kbd> 关闭
      </div>
    `;
    mountParent.appendChild(backdropEl);

    tabsEl = backdropEl.querySelector('[data-el="tabs"]');
    stageEl = backdropEl.querySelector('[data-el="stage"]');
    svgEl = backdropEl.querySelector('[data-el="svg"]');
    hubEl = backdropEl.querySelector('[data-el="hub"]');
    dialRingEl = backdropEl.querySelector('[data-el="dial"]');

    const stopProp = (e) => e.stopPropagation();
    backdropEl.addEventListener("pointerdown", stopProp);
    backdropEl.addEventListener("pointerup", stopProp);

    backdropEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target === backdropEl) close();
    });

    tabsEl.querySelectorAll(".gta-wheel-tab-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        btn.blur();
        setActiveTab(btn.dataset.tab);
      });
    });

    stageEl.addEventListener("pointermove", (e) => {
      if (!isOpenFlag) return;
      if (draggingTimeDial) {
        scrubTimeFromPointer(e.clientX, e.clientY);
        return;
      }
      updateHoveredFromPointer(e.clientX, e.clientY);
    });

    svgEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const g = e.target.closest(".gta-wedge-group");
      if (g && g.dataset.idx !== undefined) {
        commitIndex(Number(g.dataset.idx));
      }
    });

    dialRingEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      draggingTimeDial = true;
      dialRingEl.setPointerCapture?.(e.pointerId);
      scrubTimeFromPointer(e.clientX, e.clientY);
    });
    dialRingEl.addEventListener("pointerup", (e) => {
      e.stopPropagation();
      draggingTimeDial = false;
    });
    dialRingEl.addEventListener("pointercancel", () => {
      draggingTimeDial = false;
    });

    renderTabs();
    renderSvg();
    renderHub();
  }

  function setActiveTab(tabId) {
    if (!TABS.some((t) => t.id === tabId)) return;
    activeTab = tabId;
    const items = getActiveItems();
    const selIdx = items.findIndex(isItemSelected);
    hoveredIdx = selIdx >= 0 ? selIdx : 0;
    pointerMovedOnWheel = false;
    renderTabs();
    renderSvg();
    renderHub();
  }

  function stepTab(delta) {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    const next = (idx + delta + TABS.length) % TABS.length;
    setActiveTab(TABS[next].id);
  }

  function open(tabId = null) {
    if (tabId) setActiveTab(tabId);
    else {
      const items = getActiveItems();
      const selIdx = items.findIndex(isItemSelected);
      hoveredIdx = selIdx >= 0 ? selIdx : 0;
      renderTabs();
      renderSvg();
      renderHub();
    }
    if (isOpenFlag) return;
    isOpenFlag = true;
    pointerMovedOnWheel = false;
    if (backdropEl) backdropEl.classList.add("is-open");
    if (callbacks.onOpenChange) callbacks.onOpenChange(true);
  }

  function close() {
    if (!isOpenFlag) return;
    isOpenFlag = false;
    tabHolding = false;
    draggingTimeDial = false;
    if (backdropEl) backdropEl.classList.remove("is-open");
    if (callbacks.onOpenChange) callbacks.onOpenChange(false);
  }

  function toggle(tabId = null) {
    if (isOpenFlag) close();
    else open(tabId);
  }

  function setVehicleCatalog(list) {
    if (!Array.isArray(list) || list.length === 0) return vehicleCatalog;
    vehicleCatalog = list.map(normalizeVehicleEntry);
    if (activeTab === "garage") {
      hoveredIdx = clamp(hoveredIdx, 0, vehicleCatalog.length - 1);
      renderSvg();
      renderHub();
    }
    return vehicleCatalog;
  }

  function setState(st = {}) {
    if (st.vehicleType) currentVehicleId = String(st.vehicleType).toLowerCase();
    if (st.mode) {
      currentMode = String(st.mode).toLowerCase();
      if (currentMode === "drive") travelByDrive = true;
    }
    if (st.drivingCameraMode) currentDrivingCam = String(st.drivingCameraMode).toLowerCase();
    if (Number.isFinite(st.hour)) currentHour = st.hour;
    if (st.weather) currentWeather = String(st.weather);
    if (isOpenFlag) {
      renderSvg();
      renderHub();
    }
  }

  /**
   * Optional centralized keyboard handler (`Tab` hold-or-toggle, `Q`/`E` tabs, `Esc` close).
   * Returns `true` if the event was consumed.
   */
  function handleKeyDown(e) {
    if (!e) return false;
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.repeat) return true;
      if (!isOpenFlag) {
        tabDownAt = performance.now();
        tabHolding = true;
        open();
      } else {
        close();
      }
      return true;
    }
    if (!isOpenFlag) return false;
    if (e.key === "q" || e.key === "Q") {
      e.preventDefault();
      stepTab(-1);
      return true;
    }
    if (e.key === "e" || e.key === "E") {
      e.preventDefault();
      stepTab(1);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return true;
    }
    return false;
  }

  function handleKeyUp(e) {
    if (!e || e.key !== "Tab") return false;
    if (tabHolding && isOpenFlag) {
      const heldMs = performance.now() - tabDownAt;
      tabHolding = false;
      if (heldMs >= 220) {
        if (pointerMovedOnWheel && activeTab !== "atmosphere") {
          commitIndex(hoveredIdx);
        } else {
          close();
        }
        return true;
      }
    }
    return false;
  }

  function destroy() {
    close();
    if (backdropEl && backdropEl.parentNode) backdropEl.parentNode.removeChild(backdropEl);
    backdropEl = null;
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpenFlag,
    setActiveTab,
    getActiveTab: () => activeTab,
    setVehicleCatalog,
    getVehicleCatalog: () => vehicleCatalog.slice(),
    setState,
    handleKeyDown,
    handleKeyUp,
    destroy,
    dispose: destroy,
  };
}

export default createRadialWheel;
