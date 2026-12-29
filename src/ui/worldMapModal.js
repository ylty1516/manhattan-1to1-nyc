/**
 * GTA-6 / 7 Full-Screen Interactive Manhattan Tactical Map Modal (`M`)
 *
 * Features:
 *  - Reuses the exact pre-baked high-res vector Manhattan canvas from `gtaRadar.getMapCanvas()`
 *  - Smooth cursor-anchored pan & zoom (0.6x full island -> 11x street block detail)
 *  - Crisp category pins for all 89 Hero Landmarks, 5 Iconic Bridges & Key Interchanges
 *  - Integrated 45,169-Building + 89-Landmark Search Bar at Top-Left
 *  - Left-Click anywhere -> plots live A* GPS Waypoint onto the rotating radar + shows action card
 *  - Right-Click / Action Bar -> `🚗 在此开车` (instant car spawn on nearest road) or `✈ 飞往此处`
 */

import { latLonToLocal, localToLatLon } from "../geo/projection.js";
import { DEFAULT_RADAR_BOUNDS } from "./gtaRadar.js";
import { resolveCompassHeadingRad } from "./drivingHud.js";

const STYLE_ID = "nyc-gta-worldmap-styles";

export const MANHATTAN_BRIDGES = Object.freeze([
  { id: "brooklyn_bridge", name: "Brooklyn Bridge", nameZh: "布鲁克林大桥", lat: 40.7061, lon: -73.9969 },
  { id: "manhattan_bridge", name: "Manhattan Bridge", nameZh: "曼哈顿大桥", lat: 40.7072, lon: -73.9908 },
  { id: "williamsburg_bridge", name: "Williamsburg Bridge", nameZh: "威廉斯堡大桥", lat: 40.7135, lon: -73.9723 },
  { id: "queensboro_bridge", name: "Queensboro Bridge", nameZh: "昆斯伯勒大桥", lat: 40.7570, lon: -73.9546 },
  { id: "gw_bridge", name: "George Washington Bridge", nameZh: "乔治·华盛顿大桥", lat: 40.8517, lon: -73.9527 },
]);

export const KEY_INTERCHANGES = Object.freeze([
  { id: "rotunda_79", name: "79th St Boat Basin Rotunda", nameZh: "79 街环形立交", lat: 40.7854, lon: -73.9843 },
  { id: "park_viaduct", name: "Park Avenue Viaduct", nameZh: "公园大道高架桥", lat: 40.7524, lon: -73.9773 },
  { id: "fdr_south", name: "FDR Dr · South St Viaduct", nameZh: "FDR 南街高架", lat: 40.7076, lon: -74.0018 },
  { id: "hudson_tunnel", name: "Lincoln Tunnel Approach", nameZh: "林肯隧道枢纽", lat: 40.7580, lon: -73.9998 },
  { id: "battery_underpass", name: "Battery Park Underpass", nameZh: "炮台公园地下通道", lat: 40.7034, lon: -74.0155 },
  { id: "riverside_viaduct", name: "Riverside Dr Viaduct (125th)", nameZh: "125 街河滨高架", lat: 40.8167, lon: -73.9612 },
]);

const MAP_CSS = /* css */ `
.gta-map-modal {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: #06101c;
  opacity: 0;
  pointer-events: none;
  user-select: none;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  color: #f4f7fc;
  transition: opacity 0.2s ease;
}

.gta-map-modal.is-open {
  opacity: 1;
  pointer-events: auto;
}

/* Five-Borough Tactical Operations Sidebar */
.nyc-ops-sidebar {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 288px;
  background: rgba(6, 15, 27, 0.94);
  border-right: 1px solid rgba(245, 190, 72, 0.25);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  display: flex;
  flex-direction: column;
  padding: 18px 14px 16px;
  gap: 12px;
  z-index: 6;
  box-shadow: 12px 0 36px rgba(0, 0, 0, 0.45);
}

.nyc-ops-eyebrow {
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #f5be48;
}

.nyc-ops-title {
  font-size: 24px;
  font-weight: 900;
  letter-spacing: 0.04em;
  color: #f8fafc;
  line-height: 1.15;
  margin-top: -6px;
}

.nyc-ops-sub {
  font-size: 11px;
  color: #94a3b8;
  display: flex;
  justify-content: space-between;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  padding-bottom: 8px;
}

.nyc-ops-sectors {
  display: flex;
  flex-direction: column;
  gap: 7px;
  overflow-y: auto;
  flex: 1;
  padding-right: 2px;
}

.nyc-ops-card {
  appearance: none;
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  border-radius: 8px;
  background: rgba(13, 25, 42, 0.88);
  border: 1px solid rgba(148, 178, 214, 0.20);
  color: #e2e8f0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: border-color 0.14s ease, background 0.14s ease;
}

.nyc-ops-card:hover {
  background: rgba(20, 38, 64, 0.94);
  border-color: rgba(245, 190, 72, 0.55);
}

.nyc-ops-card.is-selected {
  background: rgba(22, 42, 68, 0.96);
  border-color: #f5be48;
  box-shadow: inset 3px 0 0 #f5be48;
}

.nyc-ops-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.nyc-ops-card-name {
  font-size: 12.5px;
  font-weight: 800;
  color: #ffffff;
}

.nyc-ops-card-tag {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  white-space: nowrap;
}

.nyc-ops-card-sub {
  font-size: 10.5px;
  color: #94a3b8;
}

.nyc-ops-brief {
  padding: 9px 10px;
  border-radius: 8px;
  background: rgba(10, 22, 38, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 11px;
  line-height: 1.48;
  color: #cbd5e1;
}

.nyc-ops-enter-btn {
  appearance: none;
  height: 44px;
  border-radius: 8px;
  border: none;
  background: linear-gradient(135deg, #f5be48 0%, #e5a324 100%);
  color: #07101c;
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 0.06em;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  box-shadow: 0 8px 22px rgba(245, 190, 72, 0.30);
  transition: transform 0.12s ease, filter 0.15s ease;
}

.nyc-ops-enter-btn:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.gta-map-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
}

.gta-map-canvas.is-panning {
  cursor: grabbing;
}

/* Top-Left Integrated 45,169-Building Search Bar (shifted right of Ops Sidebar) */
.gta-map-search-box {
  position: absolute;
  top: 18px;
  left: 304px;
  width: 320px;
  max-width: calc(100vw - 480px);
  z-index: 4;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gta-map-search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 12px;
  background: rgba(10, 16, 28, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
}

.gta-map-search-bar input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #ffffff;
  font-family: inherit;
  font-size: 12.5px;
  user-select: text;
}

.gta-map-search-bar input::placeholder {
  color: rgba(178, 198, 224, 0.62);
}

.gta-map-search-clear {
  appearance: none;
  border: none;
  background: rgba(255, 255, 255, 0.10);
  color: #d6e4f7;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 11px;
  display: none;
  align-items: center;
  justify-content: center;
}

.gta-map-search-clear.is-show {
  display: inline-flex;
}

.gta-map-search-results {
  max-height: 310px;
  overflow-y: auto;
  border-radius: 12px;
  background: rgba(10, 16, 28, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.56);
  padding: 5px;
  display: none;
  flex-direction: column;
  gap: 3px;
}

.gta-map-search-results.is-open {
  display: flex;
}

.gta-map-srow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.03);
  transition: background 0.12s ease;
}

.gta-map-srow:hover {
  background: rgba(76, 201, 255, 0.22);
}

.gta-map-srow-title {
  font-size: 12px;
  font-weight: 600;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-map-srow-sub {
  font-size: 10px;
  color: rgba(176, 196, 222, 0.78);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-map-srow-h {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 700;
  color: #f6c458;
  flex-shrink: 0;
}

/* Top-Right Header & Close */
.gta-map-top-right {
  position: absolute;
  top: 18px;
  right: 18px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 8px;
}

.gta-map-chip-group {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 16, 28, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.14);
}

.gta-map-chip {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(210, 224, 244, 0.80);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;
}

.gta-map-chip:hover {
  background: rgba(255, 255, 255, 0.10);
  color: #ffffff;
}

.gta-map-chip.is-active {
  background: rgba(76, 201, 255, 0.28);
  border-color: rgba(128, 214, 255, 0.62);
  color: #ffffff;
}

.gta-map-close-btn {
  appearance: none;
  height: 34px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(14, 22, 36, 0.88);
  color: #ffffff;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.gta-map-close-btn:hover {
  background: rgba(239, 68, 68, 0.34);
  border-color: rgba(255, 130, 144, 0.72);
}

/* Right Zoom Controls */
.gta-map-zoom-col {
  position: absolute;
  right: 18px;
  bottom: 78px;
  z-index: 4;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gta-map-icon-btn {
  appearance: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(10, 16, 28, 0.88);
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.gta-map-icon-btn:hover {
  background: rgba(76, 201, 255, 0.26);
  border-color: rgba(128, 214, 255, 0.68);
}

/* Bottom Action & Telemetry Bar (shifted cleanly right of 288px sidebar!) */
.gta-map-bottom-bar {
  position: absolute;
  left: 304px;
  right: 18px;
  bottom: 18px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
  border-radius: 14px;
  background: rgba(10, 16, 28, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.48);
}

.gta-map-status-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
}

.gta-map-coords {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11px;
  color: rgba(188, 208, 234, 0.86);
  font-variant-numeric: tabular-nums;
}

.gta-map-sel-label {
  font-size: 12px;
  font-weight: 700;
  color: #ffe09e;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-map-actions-right {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

.gta-map-act-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #f4f7fc;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 7px 13px;
  border-radius: 9px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.gta-map-act-btn:hover {
  background: rgba(76, 201, 255, 0.24);
  border-color: rgba(128, 214, 255, 0.66);
}

.gta-map-act-btn.is-drive {
  background: linear-gradient(135deg, rgba(246, 168, 48, 0.56), rgba(232, 92, 24, 0.62));
  border-color: rgba(255, 216, 128, 0.84);
  color: #ffffff;
  font-weight: 700;
}

.gta-map-act-btn.is-fly {
  background: linear-gradient(135deg, rgba(56, 168, 255, 0.44), rgba(37, 99, 235, 0.50));
  border-color: rgba(136, 214, 255, 0.78);
  color: #ffffff;
  font-weight: 700;
}

.gta-map-act-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

/* Right-Click Context Menu */
.gta-map-ctx {
  position: absolute;
  z-index: 8;
  min-width: 176px;
  padding: 5px;
  border-radius: 11px;
  background: rgba(11, 18, 31, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.62);
  display: none;
  flex-direction: column;
  gap: 2px;
}

.gta-map-ctx.is-open {
  display: flex;
}

.gta-map-ctx button {
  appearance: none;
  border: none;
  background: transparent;
  color: #eef4ff;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
  padding: 8px 10px;
  border-radius: 7px;
  cursor: pointer;
  white-space: nowrap;
}

.gta-map-ctx button:hover {
  background: rgba(76, 201, 255, 0.24);
  color: #ffffff;
}

/* Hover Pin Tooltip */
.gta-map-tooltip {
  position: absolute;
  z-index: 6;
  pointer-events: none;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(9, 15, 26, 0.94);
  border: 1px solid rgba(255, 206, 114, 0.46);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  display: none;
  white-space: nowrap;
}

.gta-map-tooltip.is-show {
  display: block;
}

.gta-map-tooltip-name {
  font-size: 11.5px;
  font-weight: 700;
  color: #ffffff;
}

.gta-map-tooltip-sub {
  font-size: 10px;
  color: #f6c458;
}
`;

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = MAP_CSS;
  document.head.appendChild(st);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function formatDist(m) {
  if (!Number.isFinite(m) || m <= 0) return "";
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

/**
 * Creates the Full-Screen Interactive Manhattan Tactical Map Modal (`M`).
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {() => HTMLCanvasElement|null} [options.getMapCanvas] Typically `() => gtaRadar.getMapCanvas()`
 * @param {() => {x0:number,x1:number,z0:number,z1:number}} [options.getMapBounds]
 * @param {() => Object|null} [options.getActiveRoute] Typically `() => gtaRadar.getActiveRoute()`
 * @param {(wx:number, wz:number, label?:string) => void} [options.onSetWaypoint]
 * @param {() => void} [options.onClearWaypoint]
 * @param {(pt: {x:number, z:number, label?:string}) => void} [options.onDriveHere]
 * @param {(pt: {x:number, z:number, heightM?:number, label?:string}) => void} [options.onFlyHere]
 * @param {(item: Object) => void} [options.onInspectBuilding]
 * @param {(isOpen: boolean) => void} [options.onOpenChange]
 */
export function createWorldMapModal(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);

  let getMapCanvasFn = typeof options.getMapCanvas === "function" ? options.getMapCanvas : () => null;
  let getMapBoundsFn = typeof options.getMapBounds === "function" ? options.getMapBounds : () => DEFAULT_RADAR_BOUNDS;
  let getActiveRouteFn = typeof options.getActiveRoute === "function" ? options.getActiveRoute : () => null;

  const callbacks = {
    onSetWaypoint: typeof options.onSetWaypoint === "function" ? options.onSetWaypoint : null,
    onClearWaypoint: typeof options.onClearWaypoint === "function" ? options.onClearWaypoint : null,
    onDriveHere: typeof options.onDriveHere === "function" ? options.onDriveHere : null,
    onFlyHere: typeof options.onFlyHere === "function" ? options.onFlyHere : null,
    onDeploySector: typeof options.onDeploySector === "function" ? options.onDeploySector : null,
    onInspectBuilding: typeof options.onInspectBuilding === "function" ? options.onInspectBuilding : null,
    onOpenChange: typeof options.onOpenChange === "function" ? options.onOpenChange : null,
  };

  const crisisSectors = Array.isArray(options.sectors) ? options.sectors : [];
  let selectedSectorId = crisisSectors[0]?.id || "";

  let isOpenFlag = false;
  let activeFilter = "all"; // 'all' | 'landmarks' | 'bridges' | 'interchanges'

  // Five-Borough Strategic Overview defaults (shows all 5 boroughs cleanly right of 288px sidebar!)
  let viewX = 400;
  let viewZ = 3200;
  let ppm = 0.020;

  // Live synced player & waypoint state
  let playerState = { x: 0, z: 0, headingRad: 0 };
  let selectedTarget = null; // { x, z, label, heightM? }
  let waypointState = null; // { x, z, label, distanceM? }
  let hoveredPin = null;

  // Map markers & 45,169-building search data
  let heroLandmarks = [];
  let bldgIndex = null;
  let bldgMeta = null;
  let bldgCount = 0;
  let heroSearchEntries = [];
  let heroBinSet = new Set();

  const bridgePins = MANHATTAN_BRIDGES.map((b) => {
    const lp = latLonToLocal(b.lat, b.lon);
    return { ...b, x: lp.x, z: lp.z, kind: "bridge" };
  });
  const interchangePins = KEY_INTERCHANGES.map((ic) => {
    const lp = latLonToLocal(ic.lat, ic.lon);
    return { ...ic, x: lp.x, z: lp.z, kind: "interchange" };
  });

  // Interaction state
  let dragging = false;
  let downX = 0;
  let downY = 0;
  let dragStartViewX = 0;
  let dragStartViewZ = 0;
  let ctxWorldPos = null;
  let rafDrawId = 0;
  let resizeHandler = null;

  // DOM refs
  let modalEl = null;
  let canvasEl = null;
  let ctx = null;
  let searchInputEl = null;
  let searchClearEl = null;
  let searchResultsEl = null;
  let coordsEl = null;
  let selLabelEl = null;
  let btnDriveHere = null;
  let btnFlyHere = null;
  let btnClearGps = null;
  let ctxMenuEl = null;
  let tooltipEl = null;
  let tooltipNameEl = null;
  let tooltipSubEl = null;

  function worldToScreen(wx, wz, w, h) {
    return [w * 0.5 + (wx - viewX) * ppm, h * 0.5 + (wz - viewZ) * ppm];
  }

  function screenToWorld(sx, sy, w, h) {
    return [viewX + (sx - w * 0.5) / ppm, viewZ + (sy - h * 0.5) / ppm];
  }

  function scheduleDraw() {
    if (!hasDom || !isOpenFlag || rafDrawId) return;
    rafDrawId = requestAnimationFrame(() => {
      rafDrawId = 0;
      draw();
    });
  }

  function syncActionButtons() {
    const pt = selectedTarget || waypointState;
    if (btnDriveHere) btnDriveHere.disabled = !pt;
    if (btnFlyHere) btnFlyHere.disabled = !pt;
    if (btnClearGps) btnClearGps.disabled = !waypointState;
    if (selLabelEl) {
      if (pt) {
        const liveDistM = Number.isFinite(waypointState?.distanceM) && waypointState.distanceM > 0
          ? waypointState.distanceM
          : (getActiveRouteFn()?.distanceM || 0);
        const distTag = waypointState && liveDistM > 0 ? ` · GPS ${formatDist(liveDistM)}` : "";
        selLabelEl.textContent = `📍 ${pt.label || "已选定位点"}${distTag}`;
      } else {
        selLabelEl.textContent = "左键任意位置设 A* GPS 导航 · 右键快捷驾驶/飞往";
      }
    }
  }

  function draw() {
    if (!hasDom || !isOpenFlag || !canvasEl || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvasEl.clientWidth || window.innerWidth;
    const h = canvasEl.clientHeight || window.innerHeight;
    if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
      canvasEl.width = Math.round(w * dpr);
      canvasEl.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Dark Navy Tactical Maritime Base + Nautical Grid
    ctx.fillStyle = "#06101c";
    ctx.fillRect(0, 0, w, h);

    // Subtle nautical grid
    const gridStepM = ppm > 0.35 ? 250 : ppm > 0.14 ? 1000 : 2500;
    const [wxMin, wzMin] = screenToWorld(0, 0, w, h);
    const [wxMax, wzMax] = screenToWorld(w, h, w, h);
    ctx.strokeStyle = "rgba(120, 165, 215, 0.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = Math.floor(wxMin / gridStepM) * gridStepM; gx <= wxMax; gx += gridStepM) {
      const sx = w * 0.5 + (gx - viewX) * ppm;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    for (let gz = Math.floor(wzMin / gridStepM) * gridStepM; gz <= wzMax; gz += gridStepM) {
      const sy = h * 0.5 + (gz - viewZ) * ppm;
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();

    // 1B. Five-Borough Smooth Real-GPS Coastline Vector Chart (NJ, Bronx, Queens, Brooklyn, Staten Island, Manhattan)
    const MANHATTAN_POLY = [
      [40.7005, -74.0145], [40.7080, -74.0185], [40.7200, -74.0125], [40.7395, -74.0102],
      [40.7525, -74.0075], [40.7660, -74.0002], [40.7810, -73.9875], [40.7995, -73.9742],
      [40.8225, -73.9585], [40.8485, -73.9465], [40.8695, -73.9345], [40.8780, -73.9265],
      [40.8745, -73.9110], [40.8620, -73.9165], [40.8410, -73.9295], [40.8210, -73.9350],
      [40.8065, -73.9295], [40.7925, -73.9325], [40.7795, -73.9415], [40.7645, -73.9535],
      [40.7475, -73.9675], [40.7315, -73.9725], [40.7135, -73.9765], [40.7085, -73.9895],
      [40.7025, -74.0055],
    ];
    const buildGeoPath = (coords) => {
      ctx.beginPath();
      for (let i = 0; i < coords.length; i++) {
        const lp = latLonToLocal(coords[i][0], coords[i][1]);
        const [sx, sy] = worldToScreen(lp.x, lp.z, w, h);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
    };
    const drawGeoPoly = (coords, fill, stroke, lineW = 1.4, glow = null) => {
      ctx.save();
      buildGeoPath(coords);
      if (glow) {
        ctx.shadowColor = glow;
        ctx.shadowBlur = 18;
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke();
      ctx.restore();
    };

    // NJ Mainland Context (Hudson River west bank)
    drawGeoPoly([
      [40.895, -74.03], [40.875, -73.962], [40.845, -73.974], [40.812, -73.988],
      [40.778, -74.012], [40.745, -74.026], [40.718, -74.034], [40.688, -74.048],
      [40.652, -74.095], [40.655, -74.16], [40.72, -74.19], [40.82, -74.12],
    ], "#0b1624", "rgba(96,142,188,0.28)", 1.1);
    // The Bronx
    drawGeoPoly([
      [40.808, -73.932], [40.835, -73.928], [40.865, -73.914], [40.885, -73.924],
      [40.914, -73.904], [40.908, -73.845], [40.878, -73.798], [40.842, -73.788],
      [40.818, -73.822], [40.804, -73.868], [40.799, -73.908],
    ], "#102033", "rgba(130,178,220,0.38)", 1.25);
    // Queens
    drawGeoPoly([
      [40.796, -73.855], [40.794, -73.785], [40.768, -73.732], [40.726, -73.715],
      [40.682, -73.742], [40.650, -73.788], [40.648, -73.856], [40.676, -73.898],
      [40.712, -73.928], [40.736, -73.956], [40.758, -73.946], [40.778, -73.925],
      [40.788, -73.895],
    ], "#102033", "rgba(130,178,220,0.38)", 1.25);
    // Brooklyn
    drawGeoPoly([
      [40.736, -73.958], [40.715, -73.968], [40.702, -73.992], [40.685, -74.008],
      [40.662, -74.022], [40.635, -74.036], [40.608, -74.038], [40.578, -74.010],
      [40.570, -73.962], [40.578, -73.912], [40.602, -73.878], [40.638, -73.856],
      [40.674, -73.876], [40.696, -73.912], [40.718, -73.932],
    ], "#102033", "rgba(130,178,220,0.38)", 1.25);
    // Staten Island
    drawGeoPoly([
      [40.648, -74.075], [40.642, -74.122], [40.638, -74.178], [40.606, -74.205],
      [40.558, -74.236], [40.506, -74.252], [40.496, -74.232], [40.518, -74.172],
      [40.546, -74.118], [40.578, -74.080], [40.606, -74.056], [40.632, -74.062],
    ], "#102033", "rgba(130,178,220,0.38)", 1.25);
    // Highlighted Manhattan base fill
    drawGeoPoly(MANHATTAN_POLY, "#15283f", "rgba(245,190,72,0.7)", 1.8);

    // Golden NYC Expressway Arteries & Bridges
    const arteries = [
      [[40.702, -74.012], [40.708, -73.980], [40.745, -73.970], [40.790, -73.930]], // FDR
      [[40.704, -74.016], [40.755, -74.004], [40.820, -73.960], [40.865, -73.930]], // West Side Hwy
      [[40.700, -73.991], [40.714, -73.961], [40.740, -73.946], [40.775, -73.900]], // BQE
      [[40.745, -73.948], [40.738, -73.850], [40.755, -73.750]], // LIE
      [[40.851, -73.952], [40.840, -73.890], [40.830, -73.820]], // Cross Bronx
      [[40.608, -74.038], [40.606, -74.056]], // Verrazzano Narrows Bridge
      [[40.708, -74.002], [40.702, -73.991]], // Brooklyn Bridge
      [[40.757, -73.960], [40.751, -73.942]], // Queensboro Bridge
      [[40.852, -73.968], [40.850, -73.945]], // GWB
    ];
    ctx.save();
    ctx.strokeStyle = "rgba(245, 190, 72, 0.58)";
    ctx.lineWidth = ppm < 0.06 ? 1.8 : 2.5;
    for (const line of arteries) {
      ctx.beginPath();
      line.forEach((pt, idx) => {
        const lp = latLonToLocal(pt[0], pt[1]);
        const [sx, sy] = worldToScreen(lp.x, lp.z, w, h);
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }
    ctx.restore();

    // 2. Clip & composite pre-baked high-res vector Manhattan canvas STRICTLY inside Manhattan shoreline!
    const mapCanvas = getMapCanvasFn();
    const bounds = getMapBoundsFn() || DEFAULT_RADAR_BOUNDS;
    if (mapCanvas) {
      const [bx0, by0] = worldToScreen(bounds.x0, bounds.z0, w, h);
      const bw = (bounds.x1 - bounds.x0) * ppm;
      const bh = (bounds.z1 - bounds.z0) * ppm;
      ctx.save();
      buildGeoPath(MANHATTAN_POLY);
      ctx.clip();
      ctx.drawImage(mapCanvas, bx0, by0, bw, bh);
      ctx.restore();
    }
    // Draw crisp glowing Manhattan golden border ABOVE clipped street canvas
    ctx.save();
    buildGeoPath(MANHATTAN_POLY);
    ctx.shadowColor = "rgba(245,190,72,0.62)";
    ctx.shadowBlur = 14;
    ctx.strokeStyle = "#f5be48";
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();

    // 3. Draw Active A* GPS Route Polyline
    const route = getActiveRouteFn();
    if (route && route.points && route.pointCount >= 2) {
      const pts = route.points;
      const nPts = route.pointCount;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      const [s0x, s0y] = worldToScreen(pts[0], pts[1], w, h);
      ctx.moveTo(s0x, s0y);
      for (let i = 1; i < nPts; i++) {
        const [sx, sy] = worldToScreen(pts[i * 2], pts[i * 2 + 1], w, h);
        ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = "rgba(255, 118, 56, 0.34)";
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = "#ff9642";
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = "#ffe596";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Category Pins (Fixed ppm thresholds so labels appear cleanly across ALL zooms!)
    // Pass 4A: Five-Borough Titles + 5 Selectable Crisis Sectors + Landmarks / Bridges / Interchanges
    const showLabels = ppm >= 0.085;
    const labelCandidates = [];

    if (ppm < 0.16) {
      const boroughs = [
        { zh: "曼哈顿", en: "MANHATTAN", lat: 40.768, lon: -74.028, col: "#f5be48" },
        { zh: "布朗克斯", en: "THE BRONX", lat: 40.855, lon: -73.855, col: "#e2e8f0" },
        { zh: "皇后区", en: "QUEENS", lat: 40.732, lon: -73.822, col: "#e2e8f0" },
        { zh: "布鲁克林", en: "BROOKLYN", lat: 40.642, lon: -73.942, col: "#e2e8f0" },
        { zh: "斯塔滕岛", en: "STATEN ISLAND", lat: 40.578, lon: -74.165, col: "#e2e8f0" },
      ];
      ctx.save();
      ctx.textAlign = "center";
      for (const b of boroughs) {
        const lp = latLonToLocal(b.lat, b.lon);
        const [sx, sy] = worldToScreen(lp.x, lp.z, w, h);
        ctx.font = "900 17px Inter, Microsoft YaHei, sans-serif";
        ctx.fillStyle = "rgba(4, 10, 20, 0.85)";
        ctx.fillText(b.zh, sx + 1, sy + 1);
        ctx.fillStyle = b.col;
        ctx.fillText(b.zh, sx, sy);
        ctx.font = "700 9.5px Consolas, monospace";
        ctx.fillStyle = "rgba(186, 206, 228, 0.72)";
        ctx.fillText(b.en, sx, sy + 14);
      }
      ctx.restore();
    }

    // Pulsing Crisis Sector Pins (always visible & clickable!)
    for (let i = 0; i < crisisSectors.length; i++) {
      const sec = crisisSectors[i];
      const [sx, sy] = worldToScreen(sec.x, sec.z, w, h);
      const isSel = sec.id === selectedSectorId;
      ctx.save();
      if (isSel) {
        ctx.fillStyle = "rgba(245, 190, 72, 0.24)";
        ctx.beginPath(); ctx.arc(sx, sy, 18, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = sec.missionTagColor || "#f5be48";
      ctx.strokeStyle = "#06101c";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(sx, sy, isSel ? 9 : 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#06101c";
      ctx.font = "900 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sec.code, sx, sy + 0.5);
      ctx.restore();
      labelCandidates.push({
        sx: sx + (isSel ? 13 : 10),
        sy,
        text: `${sec.code} ${sec.nameZh}`,
        color: isSel ? "#fde047" : "#f8fafc",
        font: isSel ? "800 12px Inter, Microsoft YaHei, sans-serif" : "700 11px Inter, Microsoft YaHei, sans-serif",
        priority: isSel ? 9e8 : 8e8 - i * 10,
        isHov: isSel,
      });
    }

    if (activeFilter === "all" || activeFilter === "landmarks") {
      for (let i = 0; i < heroLandmarks.length; i++) {
        const lm = heroLandmarks[i];
        const [sx, sy] = worldToScreen(lm.x, lm.z, w, h);
        if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;
        const isHov = hoveredPin === lm;
        const isMajor = (lm.heightM || 0) >= 240;
        const r = isHov ? 6.5 : isMajor ? 4.8 : 3.6;

        ctx.fillStyle = isHov ? "#ffffff" : isMajor ? "#ffd166" : "rgba(246, 184, 91, 0.86)";
        ctx.strokeStyle = "rgba(6, 11, 20, 0.92)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.lineTo(sx + r * 0.88, sy);
        ctx.lineTo(sx, sy + r);
        ctx.lineTo(sx - r * 0.88, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if ((showLabels && isMajor) || ppm >= 0.34 || isHov) {
          labelCandidates.push({
            sx: sx + r + 5,
            sy,
            text: lm.nameZh || lm.name,
            color: isHov ? "#ffffff" : "rgba(248, 232, 192, 0.94)",
            font: isHov ? "700 11px Inter, Microsoft YaHei, sans-serif" : "600 10px Inter, Microsoft YaHei, sans-serif",
            priority: isHov ? 1e9 : (lm.heightM || 0),
            isHov,
          });
        }
      }
    }

    if (activeFilter === "all" || activeFilter === "bridges") {
      for (let i = 0; i < bridgePins.length; i++) {
        const bp = bridgePins[i];
        const [sx, sy] = worldToScreen(bp.x, bp.z, w, h);
        if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
        const isHov = hoveredPin === bp;
        ctx.fillStyle = isHov ? "#ffffff" : "#ffb74d";
        ctx.strokeStyle = "#08101c";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, isHov ? 6.5 : 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        labelCandidates.push({
          sx: sx + 9,
          sy,
          text: bp.nameZh,
          color: isHov ? "#ffffff" : "#ffdca3",
          font: "700 10.5px Inter, Microsoft YaHei, sans-serif",
          priority: isHov ? 1e9 : 620,
          isHov,
        });
      }
    }

    if (activeFilter === "all" || activeFilter === "interchanges") {
      for (let i = 0; i < interchangePins.length; i++) {
        const ic = interchangePins[i];
        const [sx, sy] = worldToScreen(ic.x, ic.z, w, h);
        if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
        const isHov = hoveredPin === ic;
        ctx.fillStyle = isHov ? "#ffffff" : "#4cc9ff";
        ctx.strokeStyle = "#08101c";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.rect(sx - 4.5, sy - 4.5, 9, 9);
        ctx.fill();
        ctx.stroke();

        if (ppm >= 0.05 || isHov) {
          labelCandidates.push({
            sx: sx + 8,
            sy,
            text: ic.nameZh,
            color: isHov ? "#ffffff" : "#9be4ff",
            font: "600 10px Inter, Microsoft YaHei, sans-serif",
            priority: isHov ? 1e9 : 360,
            isHov,
          });
        }
      }
    }

    // Pass 4B: Screen-Space Label Collision Culling (Hovered first, then Bridges / Tallest Towers -> ZERO overlapping text!)
    if (labelCandidates.length > 0) {
      labelCandidates.sort((a, b) => b.priority - a.priority);
      const placedRects = [];
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const labelH = 15;
      const padX = 5;

      for (let i = 0; i < labelCandidates.length; i++) {
        const c = labelCandidates[i];
        if (!c.text) continue;
        ctx.font = c.font;
        const tw = typeof ctx.measureText === "function" ? ctx.measureText(c.text).width : c.text.length * 9;
        const x0 = c.sx - padX;
        const y0 = c.sy - labelH * 0.5;
        const x1 = c.sx + tw + padX;
        const y1 = c.sy + labelH * 0.5;

        // Avoid colliding with top-left search box or bottom bar unless hovered
        if (!c.isHov && ((x0 < 372 && y0 < 68) || y1 > h - 68 || x1 > w - 16)) {
          continue;
        }

        let overlaps = false;
        if (!c.isHov) {
          for (let j = 0; j < placedRects.length; j++) {
            const r = placedRects[j];
            if (x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y1 > r.y0) {
              overlaps = true;
              break;
            }
          }
        }
        if (overlaps) continue;
        placedRects.push({ x0, y0, x1, y1 });

        ctx.fillStyle = "rgba(6, 11, 20, 0.88)";
        ctx.fillText(c.text, c.sx + 1, c.sy + 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.sx, c.sy);
      }
    }

    // 5. Waypoint / Selected Target Pin
    const wp = waypointState || selectedTarget;
    if (wp && Number.isFinite(wp.x) && Number.isFinite(wp.z)) {
      const [wx, wy] = worldToScreen(wp.x, wp.z, w, h);
      ctx.fillStyle = "rgba(255, 134, 62, 0.25)";
      ctx.beginPath();
      ctx.arc(wx, wy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ff9642";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ff6d3f";
      ctx.strokeStyle = "#fff8e1";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(wx, wy, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6. Live Player Position & Heading Chevron
    if (Number.isFinite(playerState.x) && Number.isFinite(playerState.z)) {
      const [px, py] = worldToScreen(playerState.x, playerState.z, w, h);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(playerState.headingRad || 0);
      ctx.fillStyle = "rgba(76, 201, 255, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -8.5);
      ctx.lineTo(6.2, 6.0);
      ctx.lineTo(0, 2.8);
      ctx.lineTo(-6.2, 6.0);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "#060b14";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function findHoveredPin(sx, sy, w, h) {
    let best = null;
    let bestD2 = 14 * 14;
    const checkList = (arr) => {
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        const [px, py] = worldToScreen(item.x, item.z, w, h);
        const d2 = (px - sx) * (px - sx) + (py - sy) * (py - sy);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = item;
        }
      }
    };
    if (activeFilter === "all" || activeFilter === "bridges") checkList(bridgePins);
    if (activeFilter === "all" || activeFilter === "interchanges") checkList(interchangePins);
    if (activeFilter === "all" || activeFilter === "landmarks") checkList(heroLandmarks);
    return best;
  }

  function renderSearch(query) {
    if (!searchResultsEl) return;
    const q = String(query || "").trim().toLowerCase();
    if (searchClearEl) searchClearEl.classList.toggle("is-show", q.length > 0);
    if (!q) {
      searchResultsEl.classList.remove("is-open");
      searchResultsEl.innerHTML = "";
      return;
    }

    const matches = [];
    // 1. Bridges & interchanges
    for (const b of bridgePins) {
      if (`${b.name} ${b.nameZh}`.toLowerCase().includes(q)) {
        matches.push({ x: b.x, z: b.z, title: b.nameZh, sub: b.name, hText: "BRIDGE", item: b });
      }
    }
    for (const ic of interchangePins) {
      if (`${ic.name} ${ic.nameZh}`.toLowerCase().includes(q)) {
        matches.push({ x: ic.x, z: ic.z, title: ic.nameZh, sub: ic.name, hText: "VIADUCT", item: ic });
      }
    }
    // 2. 89 Hero Landmarks
    for (const h of heroSearchEntries) {
      if (h.hay.includes(q)) {
        matches.push({
          x: h.x,
          z: h.z,
          title: h.nameZh || h.name,
          sub: h.addr || h.name,
          hText: `${Math.round(h.heightM)} m`,
          heightM: h.heightM,
          heroRec: h.heroRec,
        });
      }
    }
    // 3. All 45,169 NYC real buildings (deduplicated against Hero Landmarks by BIN & <35m proximity!)
    if (bldgIndex && bldgMeta && matches.length < 36) {
      const heroMatchCoords = matches.filter((x) => x.heroRec).map((x) => [x.x, x.z]);
      for (let i = 0; i < bldgCount && matches.length < 36; i++) {
        const metaIdx = Math.round(bldgIndex[i * 6 + 5]);
        const m = bldgMeta[metaIdx];
        if (!m) continue;
        const bin = Number(m[0]) || 0;
        if (bin > 0 && heroBinSet.has(bin)) continue;
        const hay = `${m[1] || ""} ${m[2] || ""} ${m[3] || ""} ${m[0] || ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
        const bx = bldgIndex[i * 6];
        const bz = bldgIndex[i * 6 + 1];
        let nearHero = false;
        for (let k = 0; k < heroMatchCoords.length; k++) {
          const dx = bx - heroMatchCoords[k][0];
          const dz = bz - heroMatchCoords[k][1];
          if (dx * dx + dz * dz < 35 * 35) {
            nearHero = true;
            break;
          }
        }
        if (nearHero) continue;
        matches.push({
          x: bx,
          z: bz,
          title: m[2] || m[1] || m[3] || `BIN ${m[0]}`,
          sub: m[1] && m[2] ? m[1] : m[3] || `BIN ${m[0]}`,
          hText: `${Math.round(m[4] || 0)} m`,
          heightM: m[4] || 40,
          idx: i,
          bldgSlot: i,
        });
      }
    }

    searchResultsEl.innerHTML = "";
    searchResultsEl.classList.add("is-open");
    if (matches.length === 0) {
      searchResultsEl.innerHTML = `<div class="gta-map-srow-sub" style="padding:8px 10px;">未找到匹配的曼哈顿建筑或地标</div>`;
      return;
    }

    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const row = document.createElement("div");
      row.className = "gta-map-srow";
      row.innerHTML = `
        <div style="min-width:0;">
          <div class="gta-map-srow-title">${m.title}</div>
          <div class="gta-map-srow-sub">${m.sub}</div>
        </div>
        <span class="gta-map-srow-h">${m.hText}</span>
      `;
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedTarget = { x: m.x, z: m.z, label: m.title, heightM: m.heightM };
        focusWorldPos(m.x, m.z, Math.max(ppm, 0.36));
        if (callbacks.onSetWaypoint) callbacks.onSetWaypoint(m.x, m.z, m.title);
        if (callbacks.onInspectBuilding && (m.heroRec || m.bldgSlot !== undefined)) {
          callbacks.onInspectBuilding(m);
        }
        searchResultsEl.classList.remove("is-open");
        syncActionButtons();
        scheduleDraw();
      });
      searchResultsEl.appendChild(row);
    }
  }

  function hideCtxMenu() {
    if (ctxMenuEl) ctxMenuEl.classList.remove("is-open");
    ctxWorldPos = null;
  }

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    modalEl = document.createElement("div");
    modalEl.id = "gta-world-map-modal";
    modalEl.className = "gta-map-modal";
    modalEl.innerHTML = `
      <canvas class="gta-map-canvas" data-el="canvas"></canvas>

      <div class="nyc-ops-sidebar" data-el="ops-sidebar">
        <div class="nyc-ops-eyebrow">NEW YORK CITY // 1:1</div>
        <div class="nyc-ops-title">纽约丧尸危机</div>
        <div class="nyc-ops-sub">
          <span>五区行动地图</span>
          <span style="color:#f5be48;font-family:Consolas,monospace;">0${crisisSectors.length} 战区</span>
        </div>
        <div class="nyc-ops-sectors" data-el="sector-list"></div>
        <div class="nyc-ops-brief" data-el="sector-brief">选择曼哈顿 1:1 真实街区部署特遣队与 M1 主战坦克。</div>
        <button type="button" class="nyc-ops-enter-btn" id="btn-map-enter-sector" data-el="enter-sector">
          <span>进入战区</span>
          <span style="font-family:Consolas,monospace;font-size:12px;">ENTER</span>
        </button>
      </div>

      <div class="gta-map-search-box">
        <div class="gta-map-search-bar">
          <span style="opacity:0.75;">🔍</span>
          <input type="text" id="map-search-input" data-el="search-input" placeholder="搜索 45,169 栋曼哈顿建筑 · 89 座地标 · 街道 / BIN..." autocomplete="off" />
          <button type="button" class="gta-map-search-clear" data-el="search-clear" title="清空搜索">✕</button>
        </div>
        <div class="gta-map-search-results" data-el="search-results"></div>
      </div>

      <div class="gta-map-top-right">
        <div class="gta-map-chip-group" data-el="filters">
          <button type="button" class="gta-map-chip is-active" data-filter="all">全部图层</button>
          <button type="button" class="gta-map-chip" data-filter="landmarks">89 地标</button>
          <button type="button" class="gta-map-chip" data-filter="bridges">五大桥</button>
          <button type="button" class="gta-map-chip" data-filter="interchanges">立交枢纽</button>
        </div>
        <button type="button" class="gta-map-close-btn" data-el="close" title="关闭地图 (M / Esc)">✕ 关闭地图</button>
      </div>

      <div class="gta-map-zoom-col">
        <button type="button" class="gta-map-icon-btn" data-zoom="in" title="放大">+</button>
        <button type="button" class="gta-map-icon-btn" data-zoom="out" title="缩小">−</button>
        <button type="button" class="gta-map-icon-btn" data-zoom="center" title="居中当前玩家位置">◎</button>
      </div>

      <div class="gta-map-bottom-bar">
        <div class="gta-map-status-left">
          <span class="gta-map-coords" data-el="coords">40.7484°N, 73.9857°W</span>
          <span class="gta-map-sel-label" data-el="sel-label">左键任意位置设 A* GPS 导航 · 右键快捷驾驶/飞往</span>
        </div>
        <div class="gta-map-actions-right">
          <button type="button" class="gta-map-act-btn" data-act="clear-gps" disabled>✕ 清除 GPS</button>
          <button type="button" class="gta-map-act-btn is-fly" data-act="fly-here" disabled>✈ 飞往此处</button>
          <button type="button" class="gta-map-act-btn is-drive" data-act="drive-here" disabled>🚗 在此开车</button>
        </div>
      </div>

      <div class="gta-map-ctx" data-el="ctx-menu">
        <button type="button" data-ctx="drive">🚗 在此开车 (最近车道)</button>
        <button type="button" data-ctx="fly">✈ 飞往此处</button>
        <button type="button" data-ctx="gps">📍 设为 A* GPS 导航点</button>
        <button type="button" data-ctx="clear">✕ 清除当前 GPS 路线</button>
      </div>

      <div class="gta-map-tooltip" data-el="tooltip">
        <div class="gta-map-tooltip-name" data-el="tt-name"></div>
        <div class="gta-map-tooltip-sub" data-el="tt-sub"></div>
      </div>
    `;

    mountParent.appendChild(modalEl);

    canvasEl = modalEl.querySelector('[data-el="canvas"]');
    ctx = canvasEl.getContext("2d");
    searchInputEl = modalEl.querySelector('[data-el="search-input"]');
    searchClearEl = modalEl.querySelector('[data-el="search-clear"]');
    searchResultsEl = modalEl.querySelector('[data-el="search-results"]');
    coordsEl = modalEl.querySelector('[data-el="coords"]');
    selLabelEl = modalEl.querySelector('[data-el="sel-label"]');
    btnDriveHere = modalEl.querySelector('[data-act="drive-here"]');
    btnFlyHere = modalEl.querySelector('[data-act="fly-here"]');
    btnClearGps = modalEl.querySelector('[data-act="clear-gps"]');
    ctxMenuEl = modalEl.querySelector('[data-el="ctx-menu"]');
    tooltipEl = modalEl.querySelector('[data-el="tooltip"]');
    tooltipNameEl = modalEl.querySelector('[data-el="tt-name"]');
    tooltipSubEl = modalEl.querySelector('[data-el="tt-sub"]');

    const sectorListEl = modalEl.querySelector('[data-el="sector-list"]');
    const sectorBriefEl = modalEl.querySelector('[data-el="sector-brief"]');
    const enterSectorBtn = modalEl.querySelector('[data-el="enter-sector"]');
    const renderSectorCards = () => {
      if (!sectorListEl) return;
      sectorListEl.innerHTML = "";
      for (const sec of crisisSectors) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = `nyc-ops-card${sec.id === selectedSectorId ? " is-selected" : ""}`;
        card.innerHTML = `
          <div class="nyc-ops-card-top">
            <span class="nyc-ops-card-name">${sec.code} ${sec.nameZh}</span>
            <span class="nyc-ops-card-tag" style="color:${sec.missionTagColor || "#f5be48"}">${sec.threatZh || sec.missionTypeZh}</span>
          </div>
          <div class="nyc-ops-card-sub">${sec.subtitleZh}</div>
        `;
        card.addEventListener("click", () => {
          card.blur();
          selectedSectorId = sec.id;
          selectedTarget = { x: sec.x, z: sec.z, label: sec.nameZh };
          focusWorldPos(sec.x, sec.z, 0.14);
          renderSectorCards();
          syncActionButtons();
          scheduleDraw();
        });
        sectorListEl.appendChild(card);
        if (sec.id === selectedSectorId && sectorBriefEl) {
          sectorBriefEl.textContent = sec.briefZh;
        }
      }
    };
    renderSectorCards();
    if (enterSectorBtn) {
      enterSectorBtn.addEventListener("click", () => {
        enterSectorBtn.blur();
        const sid = selectedSectorId || crisisSectors[0]?.id;
        if (sid && callbacks.onDeploySector) callbacks.onDeploySector(sid);
        close();
      });
    }

    const stopProp = (e) => e.stopPropagation();
    modalEl.addEventListener("pointerdown", stopProp);
    modalEl.addEventListener("pointerup", stopProp);
    modalEl.addEventListener("click", stopProp);

    modalEl.querySelector('[data-el="close"]').addEventListener("click", (e) => {
      e.target.blur?.();
      close();
    });

    // Category filter chips
    modalEl.querySelectorAll(".gta-map-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        chip.blur();
        activeFilter = chip.dataset.filter;
        modalEl.querySelectorAll(".gta-map-chip").forEach((c) => c.classList.toggle("is-active", c === chip));
        scheduleDraw();
      });
    });

    // Zoom buttons
    modalEl.querySelectorAll("[data-zoom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const act = btn.dataset.zoom;
        if (act === "in") ppm = clamp(ppm * 1.45, 0.032, 1.4);
        else if (act === "out") ppm = clamp(ppm / 1.45, 0.032, 1.4);
        else if (act === "center") {
          viewX = playerState.x;
          viewZ = playerState.z;
          ppm = Math.max(ppm, 0.22);
        }
        scheduleDraw();
      });
    });

    // Bottom actions
    btnClearGps.addEventListener("click", () => {
      btnClearGps.blur();
      waypointState = null;
      if (callbacks.onClearWaypoint) callbacks.onClearWaypoint();
      syncActionButtons();
      scheduleDraw();
    });
    btnDriveHere.addEventListener("click", () => {
      btnDriveHere.blur();
      const pt = selectedTarget || waypointState;
      if (!pt) return;
      if (callbacks.onDriveHere) callbacks.onDriveHere({ ...pt });
      close();
    });
    btnFlyHere.addEventListener("click", () => {
      btnFlyHere.blur();
      const pt = selectedTarget || waypointState;
      if (!pt) return;
      if (callbacks.onFlyHere) callbacks.onFlyHere({ ...pt });
      close();
    });

    // Search bar events
    searchInputEl.addEventListener("input", (e) => renderSearch(e.target.value));
    searchClearEl.addEventListener("click", () => {
      searchInputEl.value = "";
      renderSearch("");
      searchInputEl.focus();
    });

    // Canvas pan, zoom, left-click GPS waypoint, right-click context menu
    canvasEl.addEventListener("wheel", (e) => {
      e.preventDefault();
      hideCtxMenu();
      const rect = canvasEl.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const [wxBefore, wzBefore] = screenToWorld(sx, sy, rect.width, rect.height);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      ppm = clamp(ppm * factor, 0.032, 1.4);
      const [wxAfter, wzAfter] = screenToWorld(sx, sy, rect.width, rect.height);
      viewX += wxBefore - wxAfter;
      viewZ += wzBefore - wzAfter;
      scheduleDraw();
    }, { passive: false });

    canvasEl.addEventListener("pointerdown", (e) => {
      hideCtxMenu();
      if (e.button !== 0) return;
      dragging = true;
      downX = e.clientX;
      downY = e.clientY;
      dragStartViewX = viewX;
      dragStartViewZ = viewZ;
      canvasEl.classList.add("is-panning");
      canvasEl.setPointerCapture?.(e.pointerId);
    });

    canvasEl.addEventListener("pointermove", (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (dragging) {
        viewX = dragStartViewX - (e.clientX - downX) / ppm;
        viewZ = dragStartViewZ - (e.clientY - downY) / ppm;
        scheduleDraw();
        return;
      }
      const [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
      const ll = localToLatLon(wx, wz);
      if (coordsEl) {
        coordsEl.textContent = `${ll.lat.toFixed(4)}°N, ${Math.abs(ll.lon).toFixed(4)}°W`;
      }
      const nextHov = findHoveredPin(sx, sy, rect.width, rect.height);
      if (nextHov !== hoveredPin) {
        hoveredPin = nextHov;
        scheduleDraw();
      }
      if (hoveredPin && tooltipEl) {
        tooltipEl.classList.add("is-show");
        tooltipEl.style.left = `${Math.min(rect.width - 200, sx + 14)}px`;
        tooltipEl.style.top = `${Math.max(12, sy - 18)}px`;
        tooltipNameEl.textContent = hoveredPin.nameZh || hoveredPin.name;
        tooltipSubEl.textContent = hoveredPin.heightM
          ? `${hoveredPin.name} · ${Math.round(hoveredPin.heightM)} m`
          : hoveredPin.name;
      } else if (tooltipEl) {
        tooltipEl.classList.remove("is-show");
      }
    });

    canvasEl.addEventListener("pointerup", (e) => {
      if (!dragging || e.button !== 0) return;
      dragging = false;
      canvasEl.classList.remove("is-panning");
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 5) {
        const rect = canvasEl.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const pin = findHoveredPin(sx, sy, rect.width, rect.height);
        let wx, wz, label, heightM;
        if (pin) {
          wx = pin.x;
          wz = pin.z;
          label = pin.nameZh || pin.name;
          heightM = pin.heightM;
        } else {
          [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
          const ll = localToLatLon(wx, wz);
          label = `${ll.lat.toFixed(4)}°N, ${Math.abs(ll.lon).toFixed(4)}°W`;
        }
        selectedTarget = { x: wx, z: wz, label, heightM };
        waypointState = { x: wx, z: wz, label };
        if (callbacks.onSetWaypoint) callbacks.onSetWaypoint(wx, wz, label);
        syncActionButtons();
        scheduleDraw();
      }
    });

    canvasEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const rect = canvasEl.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const pin = findHoveredPin(sx, sy, rect.width, rect.height);
      let wx, wz, label, heightM;
      if (pin) {
        wx = pin.x;
        wz = pin.z;
        label = pin.nameZh || pin.name;
        heightM = pin.heightM;
      } else {
        [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
        const ll = localToLatLon(wx, wz);
        label = `${ll.lat.toFixed(4)}°N, ${Math.abs(ll.lon).toFixed(4)}°W`;
      }
      ctxWorldPos = { x: wx, z: wz, label, heightM };
      selectedTarget = ctxWorldPos;
      syncActionButtons();
      ctxMenuEl.style.left = `${Math.min(rect.width - 196, sx)}px`;
      ctxMenuEl.style.top = `${Math.min(rect.height - 170, sy)}px`;
      ctxMenuEl.classList.add("is-open");
    });

    ctxMenuEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        btn.blur();
        const act = btn.dataset.ctx;
        const pt = ctxWorldPos;
        hideCtxMenu();
        if (act === "clear") {
          waypointState = null;
          if (callbacks.onClearWaypoint) callbacks.onClearWaypoint();
          syncActionButtons();
          scheduleDraw();
          return;
        }
        if (!pt) return;
        if (act === "gps") {
          waypointState = { ...pt };
          if (callbacks.onSetWaypoint) callbacks.onSetWaypoint(pt.x, pt.z, pt.label);
          syncActionButtons();
          scheduleDraw();
        } else if (act === "drive") {
          if (callbacks.onDriveHere) callbacks.onDriveHere({ ...pt });
          close();
        } else if (act === "fly") {
          if (callbacks.onFlyHere) callbacks.onFlyHere({ ...pt });
          close();
        }
      });
    });

    resizeHandler = () => {
      if (isOpenFlag) scheduleDraw();
    };
    window.addEventListener("resize", resizeHandler);
  }

  function setMapSource({ getMapCanvas, getMapBounds, getActiveRoute } = {}) {
    if (typeof getMapCanvas === "function") getMapCanvasFn = getMapCanvas;
    if (typeof getMapBounds === "function") getMapBoundsFn = getMapBounds;
    if (typeof getActiveRoute === "function") getActiveRouteFn = getActiveRoute;
    scheduleDraw();
  }

  function setSearchData({ heroCatalog, bldgIndex: bi, bldgMeta: bm } = {}) {
    if (Array.isArray(heroCatalog)) {
      heroBinSet = new Set();
      for (let i = 0; i < heroCatalog.length; i++) {
        const h = heroCatalog[i];
        if (!h) continue;
        if (Number(h.bin) > 0) heroBinSet.add(Number(h.bin));
        if (Array.isArray(h.extraBins)) {
          for (const eb of h.extraBins) {
            if (Number(eb) > 0) heroBinSet.add(Number(eb));
          }
        }
      }
      heroLandmarks = heroCatalog
        .filter((h) => h && Number.isFinite(h.cx ?? h.x) && Number.isFinite(h.cz ?? h.z))
        .map((h) => ({
          x: Number(h.cx ?? h.x),
          z: Number(h.cz ?? h.z),
          name: h.name || h.heroName || "",
          nameZh: h.nameZh || "",
          addr: h.addr || "",
          heightM: Number(h.heightM) || 0,
          heroRec: h,
          kind: "landmark",
        }));
      heroSearchEntries = heroLandmarks.map((lm) => ({
        ...lm,
        hay: `${lm.name} ${lm.nameZh} ${lm.addr} ${lm.heroRec?.district || ""} ${(lm.heroRec?.aliases || []).join(" ")}`.toLowerCase(),
      }));
    }
    if (bi) {
      bldgIndex = bi;
      bldgCount = Math.floor(bi.length / 6);
    }
    if (bm) bldgMeta = bm;
    scheduleDraw();
  }

  function focusWorldPos(wx, wz, nextPpm = null) {
    if (Number.isFinite(wx)) viewX = wx;
    if (Number.isFinite(wz)) viewZ = wz;
    if (Number.isFinite(nextPpm)) ppm = clamp(nextPpm, 0.032, 1.4);
    scheduleDraw();
  }

  function setPlayerState(st = {}) {
    if (Number.isFinite(st.x)) playerState.x = st.x;
    if (Number.isFinite(st.z)) playerState.z = st.z;
    if (
      Number.isFinite(st.headingRad) ||
      (Number.isFinite(st.forwardX) && Number.isFinite(st.forwardZ))
    ) {
      playerState.headingRad = resolveCompassHeadingRad(
        st.headingRad,
        st.headingConvention || "posZ_ccw",
        st.forwardX,
        st.forwardZ
      );
    }
    if (isOpenFlag) scheduleDraw();
  }

  function setWaypointState(wp) {
    waypointState = wp ? { ...wp } : null;
    syncActionButtons();
    if (isOpenFlag) scheduleDraw();
  }

  function open(focusSearch = false) {
    if (isOpenFlag) {
      if (focusSearch && searchInputEl) searchInputEl.focus();
      return;
    }
    isOpenFlag = true;
    hideCtxMenu();
    // Default to gorgeous Five-Borough Strategic Overview (all 5 boroughs cleanly framed above bottom bar!)
    viewX = 400;
    viewZ = 3200;
    ppm = 0.020;
    if (modalEl) modalEl.classList.add("is-open");
    syncActionButtons();
    scheduleDraw();
    if (focusSearch && searchInputEl) setTimeout(() => searchInputEl?.focus(), 60);
    if (callbacks.onOpenChange) callbacks.onOpenChange(true);
  }

  function close() {
    if (!isOpenFlag) return;
    isOpenFlag = false;
    hideCtxMenu();
    if (modalEl) modalEl.classList.remove("is-open");
    if (searchInputEl && document.activeElement === searchInputEl) searchInputEl.blur();
    if (callbacks.onOpenChange) callbacks.onOpenChange(false);
  }

  function toggle() {
    if (isOpenFlag) close();
    else open(false);
  }

  function destroy() {
    close();
    if (rafDrawId) cancelAnimationFrame(rafDrawId);
    if (resizeHandler && typeof window !== "undefined") {
      window.removeEventListener("resize", resizeHandler);
      resizeHandler = null;
    }
    if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);
    modalEl = null;
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpenFlag,
    setMapSource,
    setSearchData,
    setLandmarks: (list) => setSearchData({ heroCatalog: list }),
    setPlayerState,
    setWaypointState,
    focusWorldPos,
    destroy,
    dispose: destroy,
  };
}

export default createWorldMapModal;
