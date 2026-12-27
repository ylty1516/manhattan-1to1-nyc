/**
 * AAA Frameless GTA-6 / 7 Driving HUD (Bottom-Right Motorsport Speedometer Cluster)
 *
 * Pure minimalist architecture:
 *  - ZERO bulky left-dock, ZERO top-center street banner, ZERO keybind strip, ZERO heavy rectangle card!
 *  - Frameless floating Curved Segmented LED Tachometer (28 individual SVG LED bars)
 *  - Bold Italic Digital `KM/H` & `MPH` + Crisp Single-Line Gear Badge (`R / N / 1–6`)
 *  - Micro SVG Headlight / NYPD Siren / Live Drift-Score + Animated Audio Equalizer Mute Pill
 *  - Subtle brief Impact / World Destruction Toast (`💧 消防栓爆裂` / `⚡ 路灯撞断` — fades in 1.2s)
 *  - Zero per-frame GC allocations, change-gated DOM writes, `btn.blur()` & `white-space: nowrap`!
 */

export const VEHICLE_PRESETS = Object.freeze([
  { id: "taxi", label: "纽约黄出租", accent: "#f6c438" },
  { id: "police", label: "NYPD警车", accent: "#4cc9ff" },
  { id: "supercar", label: "V12超跑", accent: "#ff5c6c" },
  { id: "porsche", label: "911 GT3 RS", accent: "#f59e0b" },
  { id: "muscle", label: "V8肌肉车", accent: "#fb7185" },
  { id: "gwagon", label: "AMG G63", accent: "#cbd5e1" },
]);

export const CAMERA_MODES = Object.freeze([
  { id: "chase", label: "追尾", aliases: ["chase", "third", "thirdperson", "follow", "0"] },
  { id: "hood", label: "引擎盖", aliases: ["hood", "bonnet", "1"] },
  { id: "cockpit", label: "驾驶舱", aliases: ["cockpit", "bumper", "firstperson", "fpv", "interior", "2"] },
  { id: "topdown", label: "俯视", aliases: ["topdown", "top", "overhead", "classic", "3"] },
]);

export const DEFAULT_MINIMAP_BOUNDS = Object.freeze({
  x0: -4500,
  x1: 6800,
  z0: -15600,
  z1: 7200,
});

const IMPACT_LABELS = Object.freeze({
  hydrant: { icon: "💧", text: "消防栓爆裂", cls: "is-water" },
  lamp: { icon: "⚡", text: "路灯撞断", cls: "is-electric" },
  pole: { icon: "⚡", text: "信号灯杆折断", cls: "is-electric" },
  glass: { icon: "💥", text: "候车亭玻璃粉碎", cls: "is-glass" },
  trash: { icon: "🗑", text: "街边设施撞飞", cls: "is-debris" },
  parked: { icon: "🚗", text: "路边泊车撞移", cls: "is-heavy" },
  tree: { icon: "🌳", text: "撞击行道树", cls: "is-heavy" },
  pier: { icon: "🧱", text: "撞击高架桥墩", cls: "is-heavy" },
  building_ram: { icon: "💥", text: "高速撞碎建筑外墙", cls: "is-heavy" },
  building_collapse: { icon: "🏚", text: "撞塌建筑结构", cls: "is-heavy" },
  rubble: { icon: "🧱", text: "驶入建筑废墟", cls: "is-debris" },
  pedestrian: { icon: "🏃", text: "行人惊险闪避", cls: "is-warn" },
  carjack: { icon: "🚗", text: "强行征用车辆", cls: "is-warn" },
  nypd_ram: { icon: "🚔", text: "NYPD 警车拦截!", cls: "is-heavy" },
  vehicle_parked: { icon: "🅿️", text: "车辆已停靠路边", cls: "is-radio" },
  radio: { icon: "📻", text: "纽约巡航电台", cls: "is-radio" },
  music: { icon: "🎵", text: "Flow Music 已载入", cls: "is-radio" },
});

const STYLE_ELEMENT_ID = "nyc-driving-hud-styles";
const LED_SEGMENTS = 28;

const SCOPED_CSS = /* css */ `
body.nyc-driving-active #taxi-banner {
  opacity: 0 !important;
  pointer-events: none !important;
}

body.ui-hidden .nyc-dhud-root {
  opacity: 0 !important;
  pointer-events: none !important;
}

.nyc-dhud-root {
  position: fixed;
  right: 22px;
  bottom: 20px;
  z-index: 31;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  color: #f4f7fc;
  user-select: none;
  transition: opacity 0.22s ease, right 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

body.nyc-phone-open .nyc-dhud-root {
  right: 312px;
}

.nyc-dhud-root.nyc-dhud-hidden {
  display: none !important;
}

/* ---------- Subtle Brief World-Destruction / Impact Toast (Fades in 1.2s) ---------- */
.nyc-dhud-impact-toast {
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.72);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.18);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #ffffff;
  white-space: nowrap;
  opacity: 0;
  transform: translate3d(0, 8px, 0);
  transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.75);
}

.nyc-dhud-impact-toast.is-show {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}

.nyc-dhud-impact-toast.is-water {
  border-color: rgba(82, 224, 255, 0.72);
  color: #b8f3ff;
}

.nyc-dhud-impact-toast.is-electric {
  border-color: rgba(251, 191, 36, 0.78);
  color: #ffe8a3;
}

.nyc-dhud-impact-toast.is-glass {
  border-color: rgba(165, 216, 255, 0.72);
  color: #e6f4ff;
}

.nyc-dhud-impact-toast.is-heavy {
  border-color: rgba(255, 114, 114, 0.72);
  color: #ffd4d8;
}

.nyc-dhud-impact-toast.is-warn {
  border-color: rgba(251, 146, 60, 0.78);
  color: #ffedd5;
}

.nyc-dhud-impact-toast.is-radio {
  border-color: rgba(110, 231, 183, 0.76);
  color: #d1fae5;
}

/* ---------- Live Drift Score Micro-Badge ---------- */
.nyc-dhud-drift-badge {
  padding: 3px 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(252, 152, 42, 0.78), rgba(232, 72, 34, 0.78));
  border: 1px solid rgba(255, 220, 140, 0.86);
  box-shadow: 0 4px 16px rgba(246, 130, 32, 0.45);
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11px;
  font-weight: 800;
  font-style: italic;
  letter-spacing: 0.04em;
  color: #fff9e6;
  white-space: nowrap;
  opacity: 0;
  transform: translate3d(0, 6px, 0) scale(0.95);
  transition: opacity 0.18s ease, transform 0.18s ease;
  pointer-events: none;
}

.nyc-dhud-drift-badge.is-show {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
}

/* ---------- Frameless Curved Segmented LED Tachometer + Digital Speedometer ---------- */
.nyc-dhud-frameless {
  position: relative;
  width: 248px;
  height: 152px;
  pointer-events: none;
  filter: drop-shadow(0 6px 18px rgba(4, 9, 18, 0.72));
}

.nyc-dhud-tach-svg {
  position: absolute;
  inset: 0;
  width: 248px;
  height: 152px;
  overflow: visible;
}

.nyc-dhud-led-seg {
  fill: rgba(255, 255, 255, 0.14);
  transition: fill 45ms linear, opacity 45ms linear;
}

.nyc-dhud-led-seg.is-lit-cool {
  fill: #e8f6ff;
}

.nyc-dhud-led-seg.is-lit-cyan {
  fill: #4cd4ff;
}

.nyc-dhud-led-seg.is-lit-gold {
  fill: #fbbf24;
}

.nyc-dhud-led-seg.is-lit-red {
  fill: #ff3b5c;
}

@keyframes nycRedlinePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.52; }
}

.nyc-dhud-frameless.is-redline .nyc-dhud-led-seg.is-lit-red {
  animation: nycRedlinePulse 0.24s linear infinite;
}

/* Bold Italic Digital Speed & Crisp Single-Line Gear Badge */
.nyc-dhud-speed-readout {
  position: absolute;
  right: 18px;
  bottom: 34px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  pointer-events: none;
}

.nyc-dhud-speed-main-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.nyc-dhud-kmh {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 54px;
  font-weight: 900;
  font-style: italic;
  line-height: 0.92;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
  text-shadow:
    0 4px 18px rgba(4, 10, 22, 0.86),
    0 0 22px rgba(76, 201, 255, 0.22);
  transform: skewX(-4deg);
}

.nyc-dhud-frameless.is-boosting .nyc-dhud-kmh {
  color: #fff6d4;
  text-shadow:
    0 4px 18px rgba(4, 10, 22, 0.86),
    0 0 24px rgba(251, 191, 36, 0.65);
}

.nyc-dhud-gear-pill {
  min-width: 30px;
  height: 30px;
  padding: 0 7px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 18px;
  font-weight: 900;
  font-style: italic;
  white-space: nowrap;
  color: #09111e;
  background: linear-gradient(135deg, #ffffff 0%, #8ee0ff 100%);
  box-shadow: 0 3px 12px rgba(76, 201, 255, 0.45);
  transition: transform 0.1s ease, background 0.14s ease;
}

.nyc-dhud-gear-pill.is-reverse {
  background: linear-gradient(135deg, #ff7086 0%, #e11d48 100%);
  color: #ffffff;
  box-shadow: 0 3px 12px rgba(239, 68, 68, 0.55);
}

.nyc-dhud-gear-pill.is-neutral {
  background: rgba(255, 255, 255, 0.20);
  border: 1px solid rgba(255, 255, 255, 0.34);
  color: #eef5ff;
  box-shadow: none;
}

.nyc-dhud-units-row {
  margin-top: 3px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.nyc-dhud-unit-kmh {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #7cd8ff;
}

.nyc-dhud-unit-mph {
  font-size: 10.5px;
  font-weight: 700;
  color: rgba(214, 228, 246, 0.84);
}

/* ---------- Bottom Frameless Micro-Icon Row (Headlight / Siren / Radio / Flow Music / Equalizer Mute) ---------- */
.nyc-dhud-micro-row {
  position: absolute;
  right: 10px;
  bottom: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  pointer-events: auto;
}

.nyc-dhud-micro-btn {
  appearance: none;
  height: 24px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(9, 14, 24, 0.56);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: rgba(206, 220, 240, 0.78);
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}

.nyc-dhud-micro-btn:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.nyc-dhud-micro-btn:focus {
  outline: none;
}

.nyc-dhud-micro-btn:focus-visible {
  outline: 2px solid rgba(128, 214, 255, 0.84);
  outline-offset: 1px;
}

.nyc-dhud-micro-btn.is-lights-on {
  background: rgba(56, 189, 248, 0.24);
  border-color: rgba(125, 211, 252, 0.72);
  color: #e0f6ff;
  box-shadow: 0 0 10px rgba(56, 189, 248, 0.34);
}

@keyframes nycSirenPillFlash {
  0%, 49% {
    background: rgba(239, 68, 68, 0.44);
    border-color: rgba(255, 130, 142, 0.88);
    color: #fff1f2;
    box-shadow: 0 0 10px rgba(239, 68, 68, 0.55);
  }
  50%, 100% {
    background: rgba(56, 152, 255, 0.46);
    border-color: rgba(134, 204, 255, 0.90);
    color: #eff8ff;
    box-shadow: 0 0 10px rgba(56, 152, 255, 0.55);
  }
}

.nyc-dhud-micro-btn.is-siren-on {
  animation: nycSirenPillFlash 0.58s linear infinite;
}

.nyc-dhud-micro-btn.is-radio-on {
  background: rgba(16, 185, 129, 0.24);
  border-color: rgba(110, 231, 183, 0.72);
  color: #e6fff5;
  box-shadow: 0 0 10px rgba(16, 185, 129, 0.34);
}

.nyc-dhud-micro-btn.is-flow-custom {
  background: rgba(246, 184, 91, 0.22);
  border-color: rgba(255, 214, 128, 0.74);
  color: #fff3d1;
  box-shadow: 0 0 10px rgba(246, 184, 91, 0.30);
}

.nyc-dhud-micro-btn.is-bgm-on {
  background: rgba(129, 140, 248, 0.24);
  border-color: rgba(165, 180, 252, 0.72);
  color: #eef2ff;
  box-shadow: 0 0 10px rgba(129, 140, 248, 0.32);
}

/* ---------- Sleek Compact Car Radio Widget (Zero Overlap @ 1440x900) ---------- */
.nyc-dhud-radio-bar {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 292px;
  height: 28px;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.68);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow: 0 4px 16px rgba(4, 9, 18, 0.56);
  pointer-events: auto;
}

.nyc-dhud-radio-btn {
  appearance: none;
  height: 22px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(226, 236, 250, 0.88);
  font-family: inherit;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}

.nyc-dhud-radio-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  color: #ffffff;
}

.nyc-dhud-radio-btn:focus {
  outline: none;
}

.nyc-dhud-radio-btn:focus-visible {
  outline: 2px solid rgba(128, 214, 255, 0.84);
  outline-offset: 1px;
}

.nyc-dhud-radio-btn.is-radio-on {
  background: rgba(16, 185, 129, 0.28);
  border-color: rgba(110, 231, 183, 0.74);
  color: #e6fff5;
  box-shadow: 0 0 10px rgba(16, 185, 129, 0.34);
}

.nyc-dhud-radio-btn.is-import-btn {
  background: rgba(246, 184, 91, 0.16);
  border-color: rgba(255, 214, 128, 0.44);
  color: #ffe8b3;
}

.nyc-dhud-radio-btn.is-import-btn:hover,
.nyc-dhud-radio-btn.is-import-btn.is-flow-custom {
  background: rgba(246, 184, 91, 0.28);
  border-color: rgba(255, 214, 128, 0.78);
  color: #fff6dc;
  box-shadow: 0 0 10px rgba(246, 184, 91, 0.30);
}

.nyc-dhud-radio-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 132px;
  padding: 0 2px;
}

.nyc-dhud-radio-title {
  font-size: 10.5px;
  font-weight: 700;
  color: #eef5ff;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nyc-dhud-radio-bar.is-radio-off .nyc-dhud-radio-title {
  color: rgba(188, 204, 226, 0.62);
}

.nyc-dhud-radio-idx {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9px;
  font-weight: 700;
  color: rgba(125, 211, 252, 0.88);
  white-space: nowrap;
  flex-shrink: 0;
}

/* ---------- Full-Window Drag-and-Drop Audio Import Overlay (Strictly Hidden When Inactive!) ---------- */
.nyc-dhud-drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 62;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(7, 13, 24, 0.56);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.16s ease, visibility 0.16s ease;
}

.nyc-dhud-drop-overlay.is-active {
  visibility: visible;
  opacity: 1;
}

.nyc-dhud-drop-card {
  padding: 18px 28px;
  border-radius: 16px;
  border: 1.5px dashed rgba(110, 231, 183, 0.85);
  background: rgba(9, 16, 28, 0.88);
  box-shadow: 0 12px 38px rgba(0, 0, 0, 0.65);
  text-align: center;
  color: #ecfdf5;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
}

.nyc-dhud-drop-title {
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.03em;
  margin-bottom: 4px;
}

.nyc-dhud-drop-sub {
  font-size: 11.5px;
  color: rgba(186, 230, 253, 0.86);
}

.nyc-dhud-file-input {
  display: none;
}

/* Live Audio Equalizer Bars */
.nyc-dhud-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 1.8px;
  height: 11px;
  width: 13px;
}

.nyc-dhud-eq i {
  display: block;
  width: 2px;
  border-radius: 1px;
  background: #6ee7b7;
  height: 35%;
  transition: height 90ms linear, background-color 0.16s ease;
}

.nyc-dhud-micro-btn.is-muted {
  background: rgba(246, 184, 91, 0.18);
  border-color: rgba(246, 184, 91, 0.52);
  color: #ffe09e;
}

.nyc-dhud-micro-btn.is-muted .nyc-dhud-eq i {
  background: #f6b85b;
  height: 18% !important;
}
`;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeCameraMode(mode) {
  if (mode === null || mode === undefined) return CAMERA_MODES[0];
  const raw = String(mode).trim().toLowerCase();
  for (let i = 0; i < CAMERA_MODES.length; i++) {
    const cm = CAMERA_MODES[i];
    if (cm.id === raw || cm.label === mode || cm.aliases.includes(raw)) return cm;
  }
  return CAMERA_MODES[0];
}

function normalizeVehicleId(id) {
  if (!id) return "taxi";
  const raw = String(id).trim().toLowerCase();
  if (raw === "sports") return "supercar";
  if (raw === "suv") return "gwagon";
  for (let i = 0; i < VEHICLE_PRESETS.length; i++) {
    if (VEHICLE_PRESETS[i].id === raw) return raw;
  }
  return raw;
}

function formatGear(gear, kmh) {
  if (gear === -1 || gear === "R" || gear === "r") return "R";
  if (gear === 0 || gear === "N" || gear === "n") return "N";
  if (typeof gear === "number" && Number.isFinite(gear)) return String(clamp(Math.round(gear), 1, 6));
  if (typeof gear === "string" && gear.trim()) return gear.trim().toUpperCase().slice(0, 2);
  return kmh < 0.5 ? "N" : "1";
}

export function resolveCompassHeadingRad(headingRad, convention = "compass", forwardX = null, forwardZ = null) {
  if (Number.isFinite(forwardX) && Number.isFinite(forwardZ) && forwardX * forwardX + forwardZ * forwardZ > 1e-6) {
    return Math.atan2(forwardX, -forwardZ);
  }
  const h = Number.isFinite(headingRad) ? headingRad : 0;
  if (convention === "negZ_ccw") return -h;
  if (convention === "posZ_ccw") return Math.PI - h;
  return h;
}

export function worldToMinimap(x, z, width = 136, height = 230, bounds = DEFAULT_MINIMAP_BOUNDS) {
  const b = bounds || DEFAULT_MINIMAP_BOUNDS;
  return [((x - b.x0) / (b.x1 - b.x0)) * width, ((z - b.z0) / (b.z1 - b.z0)) * height];
}

export function drawMinimapGtaArrow(ctx, mx, my, headingRad = 0, opts = {}) {
  if (!ctx || !Number.isFinite(mx) || !Number.isFinite(my)) return;
  const scale = Number.isFinite(opts.scale) ? opts.scale : 1.0;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(headingRad);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -7.8);
  ctx.lineTo(5.6, 5.4);
  ctx.lineTo(0, 2.4);
  ctx.lineTo(-5.6, 5.4);
  ctx.closePath();
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(8, 14, 24, 0.92)";
  ctx.stroke();
  ctx.fillStyle = opts.fillColor || "#ffffff";
  ctx.fill();
  ctx.restore();
}

function injectScopedStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = SCOPED_CSS;
  document.head.appendChild(style);
}

/**
 * Generates 28 crisp curved radial LED tachometer bars sweeping an ergonomic motorsport arc
 * around the bold italic digital speedometer (top-left sweeping up and over to right!).
 */
function buildSegmentedLedArcSvg() {
  // Sweeping curve from lower-left (168 deg) over top-left up to upper-right (348 deg) — 180 deg sweep
  const cx = 134;
  const cy = 114;
  const rInner = 86;
  const rOuter = 102;
  const startDeg = 172;
  const endDeg = 352;
  const stepDeg = (endDeg - startDeg) / LED_SEGMENTS;
  const gapDeg = 2.1;

  let paths = "";
  for (let i = 0; i < LED_SEGMENTS; i++) {
    const a0 = ((startDeg + i * stepDeg + gapDeg * 0.5) * Math.PI) / 180;
    const a1 = ((startDeg + (i + 1) * stepDeg - gapDeg * 0.5) * Math.PI) / 180;
    // Slight progressive outer thickness toward redline for AAA motorsport flair
    const rOutI = rOuter + (i / LED_SEGMENTS) * 4.5;
    const x0o = (cx + Math.cos(a0) * rOutI).toFixed(2);
    const y0o = (cy + Math.sin(a0) * rOutI).toFixed(2);
    const x1o = (cx + Math.cos(a1) * rOutI).toFixed(2);
    const y1o = (cy + Math.sin(a1) * rOutI).toFixed(2);
    const x1i = (cx + Math.cos(a1) * rInner).toFixed(2);
    const y1i = (cy + Math.sin(a1) * rInner).toFixed(2);
    const x0i = (cx + Math.cos(a0) * rInner).toFixed(2);
    const y0i = (cy + Math.sin(a0) * rInner).toFixed(2);
    paths += `<path class="nyc-dhud-led-seg" data-seg="${i}" d="M ${x0o} ${y0o} L ${x1o} ${y1o} L ${x1i} ${y1i} L ${x0i} ${y0i} Z" />`;
  }
  return paths;
}

/**
 * Creates the AAA Frameless Bottom-Right Driving HUD.
 */
export function createDrivingHud(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);
  const headingConvention = options.headingConvention || "posZ_ccw";
  let minimapBounds = options.minimapBounds || DEFAULT_MINIMAP_BOUNDS;

  let visible = false;
  let activeVehicle = normalizeVehicleId(options.initialVehicle || "taxi");
  let activeCameraMode = normalizeCameraMode(options.initialCameraMode || "chase");
  let muted = Boolean(options.initialMuted);
  let radioEnabled = options.initialRadioEnabled !== undefined ? Boolean(options.initialRadioEnabled) : true;
  let bgmEnabled = options.initialBgmEnabled !== undefined ? Boolean(options.initialBgmEnabled) : true;
  let radioTrackTitle = "NYC Golden Cruise FM";
  let radioTrackIndex = 0;
  let radioTrackCount = 3;
  let radioCustomCount = 0;
  let radioCustomTitle = "";

  const callbacks = {
    onVehicleSelect: typeof options.onVehicleSelect === "function" ? options.onVehicleSelect : null,
    onCameraCycle: typeof options.onCameraCycle === "function" ? options.onCameraCycle : null,
    onMuteToggle: typeof options.onMuteToggle === "function" ? options.onMuteToggle : null,
    onResetToRoad: typeof options.onResetToRoad === "function" ? options.onResetToRoad : null,
    onExitDriving: typeof options.onExitDriving === "function" ? options.onExitDriving : null,
    onHeadlightsToggle: typeof options.onHeadlightsToggle === "function" ? options.onHeadlightsToggle : null,
    onSirenToggle: typeof options.onSirenToggle === "function" ? options.onSirenToggle : null,
    onRadioToggle: typeof options.onRadioToggle === "function" ? options.onRadioToggle : null,
    onRadioNext: typeof options.onRadioNext === "function" ? options.onRadioNext : null,
    onRadioImportFiles: typeof options.onRadioImportFiles === "function" ? options.onRadioImportFiles : null,
    onBgmToggle: typeof options.onBgmToggle === "function" ? options.onBgmToggle : null,
    onImportFlowMusic: typeof options.onImportFlowMusic === "function" ? options.onImportFlowMusic : null,
  };

  // Cached values for zero-allocation, change-gated 60 FPS DOM updates
  const cache = {
    kmh: -1,
    mph: -1,
    gear: "",
    litCount: -1,
    redline: false,
    boosting: false,
    lights: false,
    siren: false,
    driftScoreInt: -1,
    driftShown: false,
    eqTick: 0,
    worldEventSeq: -1,
  };

  let driftPoints = 0;
  let driftFadeHold = 0;
  let toastTimer = null;
  let lastToastAt = 0;

  let rootEl = null;
  let toastEl = null;
  let driftBadgeEl = null;
  let framelessEl = null;
  let ledSegEls = [];
  let kmhEl = null;
  let mphEl = null;
  let gearEl = null;
  let lightsBtnEl = null;
  let sirenBtnEl = null;
  let bgmBtnEl = null;
  let radioBarEl = null;
  let radioBtnEl = null;
  let radioTitleEl = null;
  let radioIdxEl = null;
  let radioNextBtnEl = null;
  let flowBtnEl = null;
  let flowFileInputEl = null;
  let muteBtnEl = null;
  let eqBars = [];
  let dropOverlayEl = null;
  let dragDepth = 0;
  let dndCleanup = null;

  const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;

  function extractAudioFiles(fileList) {
    if (!fileList || !fileList.length) return [];
    const out = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (!f) continue;
      const mimeOk = typeof f.type === "string" && f.type.toLowerCase().startsWith("audio/");
      const extOk = typeof f.name === "string" && AUDIO_EXT_RE.test(f.name);
      if (mimeOk || extOk) out.push(f);
    }
    return out;
  }

  function dispatchImportedFiles(rawFileList) {
    const audioFiles = extractAudioFiles(rawFileList);
    if (!audioFiles.length) return false;
    if (callbacks.onRadioImportFiles) {
      callbacks.onRadioImportFiles(audioFiles);
      return true;
    }
    if (callbacks.onImportFlowMusic) {
      callbacks.onImportFlowMusic(audioFiles[0]);
      return true;
    }
    return false;
  }

  if (hasDom) {
    injectScopedStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    rootEl = document.createElement("div");
    rootEl.id = "nyc-driving-hud";
    rootEl.className = "nyc-dhud-root nyc-dhud-hidden";
    rootEl.innerHTML = `
      <div class="nyc-dhud-impact-toast" data-el="impact-toast"></div>
      <div class="nyc-dhud-drift-badge" data-el="drift-badge">DRIFT +0</div>

      <div class="nyc-dhud-frameless" data-el="frameless">
        <svg class="nyc-dhud-tach-svg" viewBox="0 0 248 152" aria-hidden="true">
          ${buildSegmentedLedArcSvg()}
        </svg>

        <div class="nyc-dhud-speed-readout">
          <div class="nyc-dhud-speed-main-row">
            <span class="nyc-dhud-kmh" data-el="kmh">0</span>
            <span class="nyc-dhud-gear-pill is-neutral" data-el="gear">N</span>
          </div>
          <div class="nyc-dhud-units-row">
            <span class="nyc-dhud-unit-kmh">KM/H</span>
            <span class="nyc-dhud-unit-mph" data-el="mph">0 MPH</span>
          </div>
        </div>

        <div class="nyc-dhud-micro-row">
          <button type="button" class="nyc-dhud-micro-btn" data-el="btn-lights" title="切换车灯 (L)">
            <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5C6.5 5 4.5 7.2 4.5 10s2 5 5 5h1.5V5H9.5Z"/><path d="M13.5 6.8l3.5-1M13.5 10h4M13.5 13.2l3.5 1"/></svg>
          </button>
          <button type="button" class="nyc-dhud-micro-btn" data-el="btn-siren" title="切换 NYPD 警笛 (L)">
            <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14v-3.5a4 4 0 0 1 8 0V14"/><path d="M4.5 14h11"/><path d="M10 3.2v1.6M4.2 6.8l1.2 1.1M15.8 6.8l-1.2 1.1"/></svg>
          </button>
          <button type="button" class="nyc-dhud-micro-btn" data-el="btn-bgm" title="场景背景音乐 BGM 开关">♫ BGM</button>
          <button type="button" class="nyc-dhud-micro-btn" data-el="btn-mute" title="引擎与环境音效开关">
            <span class="nyc-dhud-eq" data-el="eq"><i></i><i></i><i></i><i></i></span>
            <span data-el="mute-lbl">${muted ? "静音" : "音效"}</span>
          </button>
        </div>
      </div>

      <div class="nyc-dhud-radio-bar" data-el="radio-bar">
        <button type="button" class="nyc-dhud-radio-btn" data-el="btn-radio" title="车载电台播放/暂停 (R)">▶</button>
        <div class="nyc-dhud-radio-meta">
          <span class="nyc-dhud-radio-title" data-el="radio-title">NYC Golden Cruise FM</span>
          <span class="nyc-dhud-radio-idx" data-el="radio-idx">1/3</span>
        </div>
        <button type="button" class="nyc-dhud-radio-btn" data-el="btn-radio-next" title="下一首车载电台曲目">⏭</button>
        <button type="button" class="nyc-dhud-radio-btn is-import-btn" data-el="btn-flow" title="导入本地歌曲到车载电台（支持多选或直接拖入窗口）">+ 导入歌曲</button>
        <input type="file" class="nyc-dhud-file-input" data-el="flow-file" accept="audio/*" multiple />
      </div>
    `;

    mountParent.appendChild(rootEl);

    dropOverlayEl = document.createElement("div");
    dropOverlayEl.className = "nyc-dhud-drop-overlay";
    dropOverlayEl.setAttribute("aria-hidden", "true");
    dropOverlayEl.innerHTML = `
      <div class="nyc-dhud-drop-card">
        <div class="nyc-dhud-drop-title">🎵 松开即可导入车载电台歌单</div>
        <div class="nyc-dhud-drop-sub">支持多首 MP3 / WAV / OGG / M4A，导入后立即开始播放</div>
      </div>
    `;
    document.body.appendChild(dropOverlayEl);

    toastEl = rootEl.querySelector('[data-el="impact-toast"]');
    driftBadgeEl = rootEl.querySelector('[data-el="drift-badge"]');
    framelessEl = rootEl.querySelector('[data-el="frameless"]');
    ledSegEls = Array.from(rootEl.querySelectorAll(".nyc-dhud-led-seg"));
    kmhEl = rootEl.querySelector('[data-el="kmh"]');
    mphEl = rootEl.querySelector('[data-el="mph"]');
    gearEl = rootEl.querySelector('[data-el="gear"]');
    lightsBtnEl = rootEl.querySelector('[data-el="btn-lights"]');
    sirenBtnEl = rootEl.querySelector('[data-el="btn-siren"]');
    bgmBtnEl = rootEl.querySelector('[data-el="btn-bgm"]');
    radioBarEl = rootEl.querySelector('[data-el="radio-bar"]');
    radioBtnEl = rootEl.querySelector('[data-el="btn-radio"]');
    radioTitleEl = rootEl.querySelector('[data-el="radio-title"]');
    radioIdxEl = rootEl.querySelector('[data-el="radio-idx"]');
    radioNextBtnEl = rootEl.querySelector('[data-el="btn-radio-next"]');
    flowBtnEl = rootEl.querySelector('[data-el="btn-flow"]');
    flowFileInputEl = rootEl.querySelector('[data-el="flow-file"]');
    muteBtnEl = rootEl.querySelector('[data-el="btn-mute"]');
    eqBars = Array.from(rootEl.querySelectorAll('[data-el="eq"] i'));

    const microRow = rootEl.querySelector(".nyc-dhud-micro-row");
    const stopProp = (e) => e.stopPropagation();
    microRow.addEventListener("pointerdown", stopProp);
    microRow.addEventListener("pointerup", stopProp);
    microRow.addEventListener("click", stopProp);
    radioBarEl.addEventListener("pointerdown", stopProp);
    radioBarEl.addEventListener("pointerup", stopProp);
    radioBarEl.addEventListener("click", stopProp);

    lightsBtnEl.addEventListener("click", () => {
      lightsBtnEl.blur();
      if (callbacks.onHeadlightsToggle) callbacks.onHeadlightsToggle();
    });
    sirenBtnEl.addEventListener("click", () => {
      sirenBtnEl.blur();
      if (callbacks.onSirenToggle) callbacks.onSirenToggle();
    });
    bgmBtnEl.addEventListener("click", () => {
      bgmBtnEl.blur();
      if (callbacks.onBgmToggle) {
        const res = callbacks.onBgmToggle();
        if (typeof res === "boolean") applyBgmUi({ enabled: res });
      }
    });
    radioBtnEl.addEventListener("click", () => {
      radioBtnEl.blur();
      if (callbacks.onRadioToggle) callbacks.onRadioToggle();
    });
    radioNextBtnEl.addEventListener("click", () => {
      radioNextBtnEl.blur();
      if (callbacks.onRadioNext) callbacks.onRadioNext();
    });
    flowBtnEl.addEventListener("click", () => {
      flowBtnEl.blur();
      if (flowFileInputEl) flowFileInputEl.click();
    });
    flowFileInputEl.addEventListener("change", () => {
      const files = flowFileInputEl.files ? Array.from(flowFileInputEl.files) : [];
      flowFileInputEl.value = "";
      if (files.length) {
        dispatchImportedFiles(files);
      }
    });
    muteBtnEl.addEventListener("click", () => {
      muteBtnEl.blur();
      applyMutedUi(!muted);
      if (callbacks.onMuteToggle) callbacks.onMuteToggle(muted);
    });

    // Full-window drag-and-drop audio import support
    const hasDraggedFiles = (e) => {
      const dt = e && e.dataTransfer;
      if (!dt) return false;
      const types = dt.types;
      if (!types) return false;
      for (let i = 0; i < types.length; i++) {
        if (types[i] === "Files") return true;
      }
      return false;
    };
    const setDropOverlayActive = (active) => {
      if (dropOverlayEl) dropOverlayEl.classList.toggle("is-active", Boolean(active));
    };
    const onWinDragEnter = (e) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      setDropOverlayActive(true);
    };
    const onWinDragOver = (e) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onWinDragLeave = (e) => {
      if (dragDepth <= 0) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDropOverlayActive(false);
    };
    const onWinDrop = (e) => {
      const wasActive = dragDepth > 0 || hasDraggedFiles(e);
      dragDepth = 0;
      setDropOverlayActive(false);
      if (!wasActive) return;
      const files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      const audioFiles = extractAudioFiles(files);
      if (audioFiles.length) {
        e.preventDefault();
        e.stopPropagation();
        dispatchImportedFiles(audioFiles);
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("dragenter", onWinDragEnter);
      window.addEventListener("dragover", onWinDragOver);
      window.addEventListener("dragleave", onWinDragLeave);
      window.addEventListener("drop", onWinDrop);
      dndCleanup = () => {
        window.removeEventListener("dragenter", onWinDragEnter);
        window.removeEventListener("dragover", onWinDragOver);
        window.removeEventListener("dragleave", onWinDragLeave);
        window.removeEventListener("drop", onWinDrop);
      };
    }

    applyMutedUi(muted);
    applyBgmUi({ enabled: bgmEnabled, activeTrack: "day" });
    applyRadioUi({
      enabled: radioEnabled,
      playing: radioEnabled,
      isCustom: false,
      trackTitle: radioTrackTitle,
      trackIndex: 0,
      trackCount: 3,
      customCount: 0,
    });
  }

  function applyVehicleUi(id) {
    activeVehicle = normalizeVehicleId(id);
  }

  function applyCameraModeUi(mode) {
    activeCameraMode = normalizeCameraMode(mode);
  }

  function applyMutedUi(isMuted) {
    muted = Boolean(isMuted);
    if (!muteBtnEl) return;
    muteBtnEl.classList.toggle("is-muted", muted);
    const lbl = muteBtnEl.querySelector('[data-el="mute-lbl"]');
    if (lbl) lbl.textContent = muted ? "静音" : "音效";
  }

  function applyBgmUi(info) {
    if (!info) return;
    if (info.enabled !== undefined) bgmEnabled = Boolean(info.enabled);
    if (!bgmBtnEl) return;
    bgmBtnEl.classList.toggle("is-bgm-on", bgmEnabled && !info.isMuted);
    const sceneLbl = info.activeTrack === "midnight_rain" ? "午夜霓虹雨" : "日间漫步";
    bgmBtnEl.title = bgmEnabled
      ? `场景 BGM: ${sceneLbl}${info.duckedByRadio ? " (车载电台播放中已自动避让)" : ""} · 点击关闭`
      : "场景 BGM 已关闭 · 点击开启";
  }

  function applyRadioUi(info) {
    if (!info) return;
    if (info.enabled !== undefined) radioEnabled = Boolean(info.enabled);
    else if (info.playing !== undefined) radioEnabled = Boolean(info.playing);

    const nextTitle = String(info.trackTitle || info.title || radioTrackTitle || "NYC Golden Cruise FM");
    radioTrackTitle = nextTitle;
    if (Number.isFinite(info.trackIndex)) radioTrackIndex = Math.max(0, Math.floor(info.trackIndex));
    if (Number.isFinite(info.trackCount) && info.trackCount > 0) radioTrackCount = Math.floor(info.trackCount);
    if (Number.isFinite(info.customCount)) radioCustomCount = Math.max(0, Math.floor(info.customCount));
    radioCustomTitle = info.isCustom && nextTitle ? nextTitle : "";

    const isPlaying = info.playing !== undefined ? Boolean(info.playing) : radioEnabled;
    if (radioBarEl) {
      radioBarEl.classList.toggle("is-radio-off", !radioEnabled);
    }
    if (radioBtnEl) {
      radioBtnEl.classList.toggle("is-radio-on", radioEnabled);
      radioBtnEl.textContent = radioEnabled ? "⏸" : "▶";
      radioBtnEl.title = `车载电台${radioEnabled ? (isPlaying ? " (播放中)" : " (待机)") : " (已暂停)"} · ${nextTitle} [R]`;
    }
    if (radioTitleEl) {
      radioTitleEl.textContent = nextTitle;
      radioTitleEl.title = nextTitle;
    }
    if (radioIdxEl) {
      radioIdxEl.textContent = radioTrackCount > 1 ? `${Math.min(radioTrackIndex + 1, radioTrackCount)}/${radioTrackCount}` : "";
    }
    if (flowBtnEl) {
      const hasCustom = Boolean(info.isCustom || radioCustomCount > 0);
      flowBtnEl.classList.toggle("is-flow-custom", hasCustom);
      flowBtnEl.title = radioCustomCount > 0
        ? `已导入 ${radioCustomCount} 首自定义歌曲（支持多选或直接拖入音频文件）`
        : "导入本地歌曲到车载电台（支持多选或直接拖入 MP3/WAV/OGG/M4A）";
    }
  }

  /**
   * Displays a subtle 1.2s impact/destruction toast right above the frameless speedometer.
   * Accepts `{ type: 'hydrant'|'lamp'|'glass'|'trash'|'parked'|'tree'|'pier'|'pedestrian', label?: string }` or string.
   */
  function triggerImpactToast(evt) {
    if (!hasDom || !toastEl || !visible || !evt) return;
    const now = performance.now();
    if (now - lastToastAt < 180) return;
    lastToastAt = now;

    let icon = "⚡";
    let text = "";
    let cls = "";
    let hasExplicitLabel = false;
    if (typeof evt === "string") {
      const def = IMPACT_LABELS[evt];
      if (def) {
        icon = def.icon;
        text = def.text;
        cls = def.cls;
      } else {
        text = evt;
        hasExplicitLabel = true;
      }
    } else {
      const def = IMPACT_LABELS[evt.type];
      if (def) {
        icon = def.icon;
        text = evt.label || def.text;
        cls = evt.cls || def.cls;
        hasExplicitLabel = Boolean(evt.label);
      } else if (evt.label) {
        text = evt.label;
        cls = evt.cls || "";
        hasExplicitLabel = true;
      } else {
        return;
      }
    }

    const startsWithIcon = hasExplicitLabel && /^[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(text);
    toastEl.textContent = startsWithIcon ? text : `${icon} ${text}`;
    toastEl.className = `nyc-dhud-impact-toast is-show${cls ? ` ${cls}` : ""}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.classList.remove("is-show");
      toastTimer = null;
    }, evt && evt.durationMs ? evt.durationMs : 1200);
  }

  function setVisible(isVisible) {
    const next = Boolean(isVisible);
    if (visible === next) return;
    visible = next;
    if (!hasDom) return;
    if (rootEl) rootEl.classList.toggle("nyc-dhud-hidden", !visible);
    document.body.classList.toggle("nyc-driving-active", visible);
    if (!visible) {
      driftPoints = 0;
      driftFadeHold = 0;
      if (driftBadgeEl) driftBadgeEl.classList.remove("is-show");
      if (toastEl) toastEl.classList.remove("is-show");
    }
  }

  function update(telemetry) {
    if (!telemetry || !hasDom || !visible) return;

    // 1. Speed (KM/H & MPH)
    const rawKmh = Number.isFinite(telemetry.kmh)
      ? Math.abs(telemetry.kmh)
      : Number.isFinite(telemetry.speedKmh)
        ? Math.abs(telemetry.speedKmh)
        : Number.isFinite(telemetry.mph)
          ? Math.abs(telemetry.mph) * 1.609344
          : 0;
    const rawMph = Number.isFinite(telemetry.mph)
      ? Math.abs(telemetry.mph)
      : Number.isFinite(telemetry.speedMph)
        ? Math.abs(telemetry.speedMph)
        : rawKmh * 0.621371;

    const kmhInt = Math.round(rawKmh);
    const mphInt = Math.round(rawMph);
    if (kmhInt !== cache.kmh) {
      cache.kmh = kmhInt;
      kmhEl.textContent = String(kmhInt);
    }
    if (mphInt !== cache.mph) {
      cache.mph = mphInt;
      mphEl.textContent = `${mphInt} MPH`;
    }

    // 2. Curved Segmented LED Tachometer (28 discrete LEDs)
    const rpm01 = clamp(Number.isFinite(telemetry.rpm01) ? telemetry.rpm01 : 0.12, 0, 1);
    const litCount = clamp(Math.round(rpm01 * LED_SEGMENTS), 1, LED_SEGMENTS);
    if (litCount !== cache.litCount) {
      cache.litCount = litCount;
      for (let i = 0; i < LED_SEGMENTS; i++) {
        const seg = ledSegEls[i];
        if (!seg) continue;
        if (i < litCount) {
          const frac = i / LED_SEGMENTS;
          const cls =
            frac >= 0.84
              ? "nyc-dhud-led-seg is-lit-red"
              : frac >= 0.66
                ? "nyc-dhud-led-seg is-lit-gold"
                : frac >= 0.36
                  ? "nyc-dhud-led-seg is-lit-cyan"
                  : "nyc-dhud-led-seg is-lit-cool";
          seg.setAttribute("class", cls);
        } else {
          seg.setAttribute("class", "nyc-dhud-led-seg");
        }
      }
    }
    const isRedline = rpm01 >= 0.86;
    if (isRedline !== cache.redline) {
      cache.redline = isRedline;
      framelessEl.classList.toggle("is-redline", isRedline);
    }
    const isBoosting = Boolean(telemetry.boosting);
    if (isBoosting !== cache.boosting) {
      cache.boosting = isBoosting;
      framelessEl.classList.toggle("is-boosting", isBoosting);
    }

    // 3. Crisp Single-Line Gear Badge
    const gearStr = formatGear(telemetry.gear, rawKmh);
    if (gearStr !== cache.gear) {
      cache.gear = gearStr;
      gearEl.textContent = gearStr;
      gearEl.classList.toggle("is-reverse", gearStr === "R");
      gearEl.classList.toggle("is-neutral", gearStr === "N");
    }

    // 4. Micro SVG Headlights / Siren
    const lightsOn = Boolean(telemetry.headlightsOn);
    if (lightsOn !== cache.lights) {
      cache.lights = lightsOn;
      lightsBtnEl.classList.toggle("is-lights-on", lightsOn);
    }
    const sirenOn = Boolean(telemetry.sirenOn);
    if (sirenOn !== cache.siren) {
      cache.siren = sirenOn;
      sirenBtnEl.classList.toggle("is-siren-on", sirenOn);
    }

    // 5. Live Drift Score Pill
    const drifting = Boolean(telemetry.drifting) && rawKmh > 18;
    if (drifting) {
      driftPoints += rawKmh * 0.14;
      driftFadeHold = 1.1;
    } else if (driftFadeHold > 0) {
      driftFadeHold -= 1 / 60;
      if (driftFadeHold <= 0) driftPoints = 0;
    }
    const showDrift = driftPoints >= 35;
    if (showDrift !== cache.driftShown) {
      cache.driftShown = showDrift;
      driftBadgeEl.classList.toggle("is-show", showDrift);
    }
    if (showDrift) {
      const scoreInt = Math.round(driftPoints / 10) * 10;
      if (scoreInt !== cache.driftScoreInt) {
        cache.driftScoreInt = scoreInt;
        const mult = scoreInt >= 1200 ? " ×3" : scoreInt >= 500 ? " ×2" : "";
        driftBadgeEl.textContent = `DRIFT +${scoreInt}${mult}`;
      }
    }

    // 6. Live Audio Equalizer Pulse (~15 Hz lightweight update)
    if (!muted) {
      cache.eqTick++;
      if ((cache.eqTick & 3) === 0) {
        const energy = 0.25 + rpm01 * 0.75;
        const phase = cache.eqTick * 0.55;
        for (let i = 0; i < eqBars.length; i++) {
          const hPct = clamp(Math.round((0.26 + Math.abs(Math.sin(phase + i * 1.45)) * energy * 0.74) * 100), 20, 100);
          eqBars[i].style.height = `${hPct}%`;
        }
      }
    }

    // 7. Auto-forward any world destruction events embedded in telemetry
    if (
      telemetry.lastWorldEvent &&
      Number.isFinite(telemetry.worldEventSeq) &&
      telemetry.worldEventSeq !== cache.worldEventSeq
    ) {
      cache.worldEventSeq = telemetry.worldEventSeq;
      triggerImpactToast(telemetry.lastWorldEvent);
    } else if (Array.isArray(telemetry.worldEvents) && telemetry.worldEvents.length > 0) {
      triggerImpactToast(telemetry.worldEvents[0]);
    } else if (telemetry.lastImpactEvent) {
      triggerImpactToast(telemetry.lastImpactEvent);
    }

    // 8. Keep vehicle/camera/mute state synced
    if (telemetry.vehicleType) applyVehicleUi(telemetry.vehicleType);
    if (telemetry.cameraMode !== undefined && telemetry.cameraMode !== null) applyCameraModeUi(telemetry.cameraMode);
    if (typeof telemetry.muted === "boolean" && telemetry.muted !== muted) applyMutedUi(telemetry.muted);
  }

  function drawMinimapArrow(ctx, worldX, worldZ, headingRad = 0, opts = {}) {
    if (!ctx || !ctx.canvas) return;
    const w = ctx.canvas.width || 136;
    const h = ctx.canvas.height || 230;
    const [mx, my] = worldToMinimap(worldX, worldZ, w, h, opts.bounds || minimapBounds);
    const compassRad = resolveCompassHeadingRad(headingRad, opts.headingConvention || headingConvention, opts.forwardX, opts.forwardZ);
    drawMinimapGtaArrow(ctx, mx, my, compassRad, opts);
  }

  function setCallbacks(nextCallbacks = {}) {
    if (!nextCallbacks || typeof nextCallbacks !== "object") return;
    for (const key of Object.keys(callbacks)) {
      if (typeof nextCallbacks[key] === "function") {
        callbacks[key] = nextCallbacks[key];
      }
    }
  }

  function destroy() {
    setVisible(false);
    if (toastTimer) clearTimeout(toastTimer);
    if (dndCleanup) {
      dndCleanup();
      dndCleanup = null;
    }
    if (dropOverlayEl && dropOverlayEl.parentNode) dropOverlayEl.parentNode.removeChild(dropOverlayEl);
    dropOverlayEl = null;
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    rootEl = null;
  }

  return {
    setVisible,
    isVisible: () => visible,
    update,
    triggerImpactToast,
    setVehicleType: applyVehicleUi,
    setCameraMode: applyCameraModeUi,
    setMuted: applyMutedUi,
    setRadioState: applyRadioUi,
    setBgmState: applyBgmUi,
    setCallbacks,
    getVehicleType: () => activeVehicle,
    getCameraMode: () => activeCameraMode.id,
    isMuted: () => muted,
    isRadioEnabled: () => radioEnabled,
    isBgmEnabled: () => bgmEnabled,
    // Backward-compatible no-op hooks (replaced cleanly by `gtaRadar.js`)
    attachMinimapOverlay: () => {},
    syncMinimapOverlayRect: () => {},
    drawMinimapArrow,
    destroy,
    dispose: destroy,
  };
}

export default createDrivingHud;
