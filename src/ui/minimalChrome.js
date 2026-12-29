/**
 * Pure GTA-6 Minimalist Floating Chrome + Cinematic Neighborhood Arrival Cards
 *
 * Viewport discipline:
 *  - Top-Left & Bottom-Center: 100% CLEAR during normal play
 *  - Top-Right: Ultra-slim floating pill (~280x34px) with live NYC clock, weather SVG,
 *    exact `#tel-fps` 60 FPS badge, mode pill, quick `[V] 开车` button, and 3 micro triggers
 *    (`[TAB] 轮盘`, `[M] 地图`, `[⚙]` Studio Drawer)
 *  - Upper-Center (transient): Cinematic GTA Neighborhood & Viaduct Arrival Card (2.6s)
 *  - Bottom-Right micro-hint: slim 1-line hint auto-fading cleanly to 0.28 opacity after 5s
 */

const STYLE_ID = "nyc-minimal-chrome-styles";

const MODE_LABELS = {
  tactical: "战术俯视",
  orbit: "鸟瞰",
  fly: "飞行",
  street: "漫步",
  tour: "航拍",
  taxi: "乘车",
  drive: "驾驶",
  character: "主角",
};

const CHROME_CSS = /* css */ `
body.ui-hidden .gta-chrome-pill,
body.ui-hidden .gta-arrival-card,
body.ui-hidden .gta-micro-hint,
body.ui-hidden .gta-demo-toast,
body.ui-hidden .gta-demo-crosshair {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

body.nyc-crisis-mode #btn-character,
body.nyc-crisis-mode #btn-quick-drive {
  display: none !important;
}

/* ---------- Top-Right Ultra-Slim Floating Pill ---------- */
.gta-chrome-pill {
  position: fixed;
  top: 16px;
  right: 18px;
  z-index: 32;
  height: 34px;
  padding: 0 5px 0 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(9, 14, 24, 0.74);
  backdrop-filter: blur(18px) saturate(155%);
  -webkit-backdrop-filter: blur(18px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow:
    0 10px 28px rgba(4, 9, 18, 0.42),
    inset 0 1px 0 rgba(255, 255, 255, 0.11);
  color: #f4f7fc;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  user-select: none;
  pointer-events: auto;
  white-space: nowrap;
  transition: opacity 0.24s ease, border-color 0.2s ease;
}

.gta-chrome-pill.is-hidden {
  display: none !important;
}

.gta-pill-clock-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.gta-pill-weather-ico {
  width: 15px;
  height: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #f6c458;
  flex-shrink: 0;
}

.gta-pill-clock {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  color: #ffffff;
}

.gta-pill-sep {
  width: 1px;
  height: 13px;
  background: rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
}

.gta-pill-fps {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #7bf0b2;
  white-space: nowrap;
}

.gta-pill-fps-dot {
  width: 5.5px;
  height: 5.5px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.85);
  flex-shrink: 0;
}

.gta-pill-fps.is-warn {
  color: #fbbf24;
}

.gta-pill-fps.is-warn .gta-pill-fps-dot {
  background: #fbbf24;
  box-shadow: 0 0 8px rgba(251, 191, 36, 0.8);
}

.gta-pill-mode {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(82, 196, 255, 0.14);
  border: 1px solid rgba(82, 196, 255, 0.28);
  color: #9be0ff;
  white-space: nowrap;
}

.gta-pill-mode.is-driving {
  background: rgba(246, 176, 62, 0.22);
  border-color: rgba(255, 204, 102, 0.56);
  color: #ffe39c;
}

.gta-pill-mode.is-character {
  background: rgba(16, 185, 129, 0.24);
  border-color: rgba(110, 231, 183, 0.62);
  color: #b7ffdf;
}

.gta-pill-actions {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.gta-pill-btn {
  appearance: none;
  height: 24px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.07);
  color: rgba(238, 244, 255, 0.94);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}

.gta-pill-btn:hover {
  background: rgba(82, 196, 255, 0.22);
  border-color: rgba(130, 212, 255, 0.54);
  color: #ffffff;
}

.gta-pill-btn:focus {
  outline: none;
}

.gta-pill-btn:focus-visible {
  outline: 2px solid rgba(120, 210, 255, 0.8);
  outline-offset: 1px;
}

.gta-pill-btn.is-active {
  background: rgba(82, 196, 255, 0.30);
  border-color: rgba(140, 216, 255, 0.72);
  color: #ffffff;
}

.gta-pill-btn.is-char-cta {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.34), rgba(14, 165, 233, 0.36));
  border-color: rgba(110, 231, 183, 0.58);
  color: #e6fff5;
  font-weight: 700;
}

.gta-pill-btn.is-char-cta:hover {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.56), rgba(14, 165, 233, 0.56));
  border-color: rgba(167, 243, 208, 0.90);
  color: #ffffff;
}

.gta-pill-btn.is-char-cta.is-active {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.72), rgba(6, 182, 212, 0.72));
  border-color: rgba(167, 243, 208, 0.95);
  color: #ffffff;
  box-shadow: 0 0 12px rgba(16, 185, 129, 0.48);
}

.gta-pill-btn.is-drive-cta {
  background: linear-gradient(135deg, rgba(246, 168, 48, 0.44), rgba(232, 98, 28, 0.48));
  border-color: rgba(255, 210, 118, 0.72);
  color: #fff8e6;
  font-weight: 700;
}

.gta-pill-btn.is-drive-cta:hover {
  background: linear-gradient(135deg, rgba(255, 184, 58, 0.64), rgba(242, 112, 34, 0.68));
  border-color: rgba(255, 232, 154, 0.92);
  color: #ffffff;
}

.gta-pill-btn.is-phone-btn:hover {
  background: rgba(99, 102, 241, 0.32);
  border-color: rgba(165, 180, 252, 0.70);
  color: #ffffff;
}

.gta-pill-btn.is-phone-btn.is-active {
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.62), rgba(56, 189, 248, 0.62));
  border-color: rgba(199, 210, 254, 0.92);
  color: #ffffff;
  box-shadow: 0 0 12px rgba(99, 102, 241, 0.46);
}

.gta-pill-btn.is-demo-btn:hover {
  background: rgba(255, 96, 56, 0.28);
  border-color: rgba(255, 146, 98, 0.68);
  color: #fff6f0;
}

.gta-pill-btn.is-demo-btn.is-active {
  background: linear-gradient(135deg, rgba(244, 63, 94, 0.62), rgba(234, 88, 12, 0.66));
  border-color: rgba(255, 186, 128, 0.92);
  color: #ffffff;
  box-shadow: 0 0 14px rgba(244, 63, 94, 0.48);
}

.gta-pill-btn.is-restore-btn {
  background: rgba(16, 185, 129, 0.24);
  border-color: rgba(110, 231, 183, 0.62);
  color: #d8ffef;
}

.gta-pill-btn.is-restore-btn:hover {
  background: rgba(16, 185, 129, 0.42);
  border-color: rgba(167, 243, 208, 0.90);
  color: #ffffff;
}

.gta-pill-btn.is-restore-btn.is-hidden-btn {
  display: none !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* ---------- Demolition Mode Subtle Crosshair & Non-Blocking Status Toast ---------- */
.gta-demo-toast {
  position: fixed;
  top: 62px;
  left: 50%;
  z-index: 29;
  transform: translate3d(-50%, -8px, 0);
  padding: 5px 15px;
  border-radius: 999px;
  background: rgba(18, 10, 14, 0.78);
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  border: 1px solid rgba(255, 126, 74, 0.58);
  box-shadow: 0 8px 24px rgba(10, 4, 8, 0.52), 0 0 18px rgba(244, 63, 94, 0.24);
  color: #ffe9dc;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  white-space: nowrap;
  user-select: none;
  visibility: hidden;
  opacity: 0;
  pointer-events: none !important;
  transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.2s ease;
}

.gta-demo-toast.is-visible {
  visibility: visible;
  opacity: 1;
  transform: translate3d(-50%, 0, 0);
}

.gta-demo-crosshair {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 28px;
  height: 28px;
  margin-left: -14px;
  margin-top: -14px;
  z-index: 27;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 138, 86, 0.90);
  filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.85));
  user-select: none;
  visibility: hidden;
  opacity: 0;
  pointer-events: none !important;
  transition: opacity 0.16s ease, visibility 0.16s ease;
}

.gta-demo-crosshair.is-visible {
  visibility: visible;
  opacity: 0.88;
}

.gta-pill-btn.is-icon {
  width: 26px;
  padding: 0;
  justify-content: center;
}

.gta-pill-kbd {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9px;
  font-weight: 700;
  opacity: 0.78;
}

/* ---------- Cinematic GTA Neighborhood & Viaduct Arrival Card ---------- */
.gta-arrival-card {
  position: fixed;
  top: 64px;
  left: 50%;
  z-index: 28;
  transform: translate3d(-50%, -14px, 0);
  opacity: 0;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 3px;
  padding: 6px 22px;
  user-select: none;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  transition: opacity 0.46s cubic-bezier(0.22, 1, 0.36, 1), transform 0.46s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-arrival-card.is-visible {
  opacity: 1;
  transform: translate3d(-50%, 0, 0);
}

.gta-arrival-eyebrow {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: rgba(255, 214, 138, 0.95);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.72);
  white-space: nowrap;
}

.gta-arrival-rule {
  width: 84px;
  height: 1.5px;
  border-radius: 999px;
  background: linear-gradient(90deg, transparent 0%, rgba(255, 206, 114, 0.92) 50%, transparent 100%);
  margin: 1px 0 2px;
}

.gta-arrival-card.is-elevated .gta-arrival-rule {
  background: linear-gradient(90deg, transparent 0%, rgba(82, 216, 255, 0.95) 50%, transparent 100%);
}

.gta-arrival-title {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #ffffff;
  text-shadow:
    0 3px 18px rgba(4, 10, 22, 0.88),
    0 1px 4px rgba(0, 0, 0, 0.78);
  white-space: nowrap;
}

/* ---------- Auto-Fading Contextual Micro-Hint ---------- */
.gta-micro-hint {
  position: fixed;
  right: 18px;
  bottom: 16px;
  z-index: 20;
  padding: 4px 11px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.56);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.11);
  color: rgba(235, 243, 255, 0.90);
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  font-size: 10.5px;
  letter-spacing: 0.02em;
  white-space: nowrap;
  opacity: 0.88;
  transition: opacity 0.65s ease, bottom 0.25s ease;
  pointer-events: auto;
  user-select: none;
}

.gta-micro-hint.is-faded {
  opacity: 0.28;
}

.gta-micro-hint:hover {
  opacity: 0.92;
}

body.nyc-driving-active .gta-micro-hint {
  left: 274px;
  right: auto;
  bottom: 18px;
}

body.nyc-phone-open .gta-micro-hint {
  right: 312px;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

.gta-micro-hint kbd {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9.5px;
  font-weight: 700;
  padding: 0.5px 4px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.13);
  border: 1px solid rgba(255, 255, 255, 0.18);
  color: #ffffff;
}
`;

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = CHROME_CSS;
  document.head.appendChild(st);
}

function formatHour(h) {
  const safe = Number.isFinite(h) ? h : 16.75;
  const totalMins = Math.round((((safe % 24) + 24) % 24) * 60);
  const hh = Math.floor(totalMins / 60) % 24;
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function getWeatherSvg(weather, hour) {
  const isNight = hour >= 20.0 || hour < 5.5;
  if (weather === "neon_rain" || weather === "rain" || weather === "after_rain") {
    return `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5h9a3.2 3.2 0 0 0 .5-6.35A4.8 4.8 0 0 0 5.7 5.2 3.4 3.4 0 0 0 5.5 12.5Z"/><path d="M7 15.2l-1 2.2M10.5 15.2l-1 2.2M14 15.2l-1 2.2" stroke="#62d2ff"/></svg>`;
  }
  if (weather === "morning_mist") {
    return `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 11.5h12M3 14.5h14M6 17.2h8" stroke="#c8dcf2"/><path d="M6.5 9.5a3.5 3.5 0 0 1 7 0" stroke="#ffd28a"/></svg>`;
  }
  if (weather === "manhattanhenge" || weather === "golden") {
    return `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 14.5h14" stroke="#ff9a5c"/><path d="M6 14.5a4 4 0 0 1 8 0" fill="rgba(255,184,84,0.35)" stroke="#ffba5a"/><path d="M10 4v2.2M5.2 6.8l1.5 1.5M14.8 6.8l-1.5 1.5" stroke="#ffd17a"/></svg>`;
  }
  if (isNight) {
    return `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="#9cc8ff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.4 12.6A5.8 5.8 0 0 1 7.4 4.6a5.8 5.8 0 1 0 8 8Z" fill="rgba(140,196,255,0.22)"/></svg>`;
  }
  return `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="10" r="3.6" fill="rgba(255,209,102,0.3)"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>`;
}

/**
 * Creates the Pure GTA-6 Minimalist Floating Chrome (Top-Right Pill + Arrival Card + Auto-Fading Hint).
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {number} [options.initialHour=16.75]
 * @param {string} [options.initialWeather="golden"]
 * @param {string} [options.initialMode="orbit"]
 * @param {() => void} [options.onOpenWheel]
 * @param {() => void} [options.onOpenMap]
 * @param {() => void} [options.onToggleStudio]
 * @param {() => void} [options.onEnterDrive]
 * @param {() => void} [options.onToggleDemolition]
 * @param {() => void} [options.onRestoreBuildings]
 */
export function createMinimalChrome(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);

  const callbacks = {
    onOpenWheel: typeof options.onOpenWheel === "function" ? options.onOpenWheel : null,
    onOpenMap: typeof options.onOpenMap === "function" ? options.onOpenMap : null,
    onToggleStudio: typeof options.onToggleStudio === "function" ? options.onToggleStudio : null,
    onToggleCharacter:
      typeof options.onToggleCharacter === "function"
        ? options.onToggleCharacter
        : typeof options.onEnterCharacter === "function"
          ? options.onEnterCharacter
          : null,
    onToggleTactical: typeof options.onToggleTactical === "function" ? options.onToggleTactical : null,
    onEnterDrive: typeof options.onEnterDrive === "function" ? options.onEnterDrive : null,
    onToggleSmartphone: typeof options.onToggleSmartphone === "function" ? options.onToggleSmartphone : null,
    onToggleDemolition: typeof options.onToggleDemolition === "function" ? options.onToggleDemolition : null,
    onRestoreBuildings: typeof options.onRestoreBuildings === "function" ? options.onRestoreBuildings : null,
  };

  let currentHour = Number.isFinite(options.initialHour) ? options.initialHour : 16.75;
  let currentWeather = options.initialWeather || "golden";
  let currentMode = options.initialMode || "orbit";
  let driving = currentMode === "drive";
  let characterActive = currentMode === "character";
  let smartphoneOpen = false;
  let demolitionActive = false;
  let damagedBuildingCount = 0;

  let pillEl = null;
  let weatherIcoEl = null;
  let clockEl = null;
  let fpsWrapEl = null;
  let fpsValEl = null;
  let modeEl = null;
  let charBtn = null;
  let driveCtaBtn = null;
  let phoneBtn = null;
  let demoBtn = null;
  let restoreBtn = null;
  let wheelBtn = null;
  let mapBtn = null;
  let studioBtn = null;
  let demoToastEl = null;
  let demoCrosshairEl = null;

  let arrivalEl = null;
  let arrivalEyebrowEl = null;
  let arrivalTitleEl = null;
  let arrivalTimer = null;

  let hintEl = null;
  let hintTimer = null;

  const cache = {
    clockStr: "",
    weatherKey: "",
    fpsInt: -1,
    fpsWarn: false,
    fpsTitle: "",
    mode: "",
    lastArrivalKey: "",
    activeArrivalKey: "",
    lastArrivalAt: 0,
  };

  function pokeHint() {
    if (!hintEl) return;
    hintEl.classList.remove("is-faded");
    if (hintTimer) clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      if (hintEl) hintEl.classList.add("is-faded");
      hintTimer = null;
    }, 5000);
  }

  function refreshHintMarkup() {
    if (!hintEl) return;
    if (driving) {
      hintEl.innerHTML = `<kbd>WASD</kbd> 驾驶 · <kbd>F</kbd> 下车 · <kbd>Shift</kbd> 氮气 · <kbd>T</kbd> 返回战术俯视 · <kbd>Esc</kbd> 退出`;
    } else if (characterActive) {
      hintEl.innerHTML = `<kbd>WASD</kbd> 移动 · <kbd>1-6</kbd> 切枪 · <kbd>左键</kbd> 射击 · <kbd>F</kbd> 上车 · <kbd>T</kbd> 返回战术俯视`;
    } else if (demolitionActive) {
      hintEl.innerHTML = `<kbd>左键</kbd> 爆破建筑 · <kbd>Shift+左键</kbd> 整栋坍塌 · <kbd>X</kbd>/<kbd>Esc</kbd> 退出爆破`;
    } else if (currentMode === "tactical") {
      hintEl.innerHTML = `<kbd>WASD</kbd> 平移 · <kbd>右键拖动</kbd> 旋转 · <kbd>1-5</kbd> 选队 · <kbd>Z</kbd> M1重炮 · <kbd>Tab</kbd> 全区总览 · <kbd>M</kbd> 五区地图`;
    } else {
      hintEl.innerHTML = `<kbd>T</kbd> 战术俯视 · <kbd>G</kbd> 单兵 · <kbd>V</kbd> 载具 · <kbd>M</kbd> 五区地图 · <kbd>⚙</kbd> 设置`;
    }
    pokeHint();
  }

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    // 1. Top-Right Ultra-Slim Floating Pill
    pillEl = document.createElement("header");
    pillEl.id = "gta-minimal-pill";
    pillEl.className = "gta-chrome-pill";
    pillEl.innerHTML = `
      <div class="gta-pill-clock-wrap">
        <span class="gta-pill-weather-ico" data-el="weather-ico"></span>
        <span class="gta-pill-clock" data-el="clock">${formatHour(currentHour)}</span>
      </div>
      <span class="gta-pill-sep"></span>
      <span class="gta-pill-fps" data-el="fps-wrap">
        <span class="gta-pill-fps-dot"></span>
        <span id="tel-fps" data-el="fps-val">60 FPS</span>
      </span>
      <span class="gta-pill-mode" data-el="mode">${MODE_LABELS[currentMode] || "鸟瞰"}</span>
      <span class="gta-pill-sep"></span>
      <div class="gta-pill-actions">
        <button type="button" id="btn-tactical-view" class="gta-pill-btn" data-action="tactical" title="56° 长焦战术俯视视角 (快捷键 T)">🎯 战术 <span class="gta-pill-kbd">(T)</span></button>
        <button type="button" id="btn-character" class="gta-pill-btn is-char-cta" data-action="character" title="进入第三人称单兵直控模式 (快捷键 G)">🚶 单兵 <span class="gta-pill-kbd">(G)</span></button>
        <button type="button" id="btn-quick-drive" class="gta-pill-btn is-drive-cta" data-action="drive" title="进入载具驾驶模式 (快捷键 V)">🚗 载具 <span class="gta-pill-kbd">(V)</span></button>
        <button type="button" id="btn-smartphone" class="gta-pill-btn is-phone-btn" data-action="smartphone" style="display:none" title="经典 GTA 智能手机 (P)">📱 手机</button>
        <button type="button" id="btn-demolition" class="gta-pill-btn is-demo-btn" data-action="demolition" style="display:none" title="爆破模式 (X / B)">💥 爆破</button>
        <button type="button" id="btn-restore-buildings" class="gta-pill-btn is-restore-btn is-hidden-btn" data-action="restore" title="复原全部受损/坍塌建筑">↺ 复原</button>
        <button type="button" id="btn-open-wheel" class="gta-pill-btn" data-action="wheel" title="战术全区总览 (Tab) / 轮盘"><span class="gta-pill-kbd">TAB</span> 总览</button>
        <button type="button" id="btn-open-map" class="gta-pill-btn" data-action="map" style="display:none" title="五区战略地图 (M)"><span class="gta-pill-kbd">M</span> 地图</button>
        <button type="button" id="btn-open-studio" class="gta-pill-btn is-icon" data-action="studio" title="工作室 / 画质 / QA 抽屉 (快捷键 F2)">
          <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="2.8"/><path d="M16.2 12.1a1.3 1.3 0 0 0 .26 1.43l.05.05a1.55 1.55 0 1 1-2.2 2.2l-.05-.05a1.3 1.3 0 0 0-1.43-.26 1.3 1.3 0 0 0-.78 1.19v.14a1.55 1.55 0 1 1-3.1 0v-.07a1.3 1.3 0 0 0-.85-1.19 1.3 1.3 0 0 0-1.43.26l-.05.05a1.55 1.55 0 1 1-2.2-2.2l.05-.05a1.3 1.3 0 0 0 .26-1.43 1.3 1.3 0 0 0-1.19-.78h-.14a1.55 1.55 0 1 1 0-3.1h.07a1.3 1.3 0 0 0 1.19-.85 1.3 1.3 0 0 0-.26-1.43l-.05-.05a1.55 1.55 0 1 1 2.2-2.2l.05.05a1.3 1.3 0 0 0 1.43.26h.06a1.3 1.3 0 0 0 .78-1.19v-.14a1.55 1.55 0 1 1 3.1 0v.07a1.3 1.3 0 0 0 .78 1.19 1.3 1.3 0 0 0 1.43-.26l.05-.05a1.55 1.55 0 1 1 2.2 2.2l-.05.05a1.3 1.3 0 0 0-.26 1.43v.06a1.3 1.3 0 0 0 1.19.78h.14a1.55 1.55 0 1 1 0 3.1h-.07a1.3 1.3 0 0 0-1.19.78Z"/></svg>
        </button>
      </div>
    `;
    mountParent.appendChild(pillEl);

    weatherIcoEl = pillEl.querySelector('[data-el="weather-ico"]');
    clockEl = pillEl.querySelector('[data-el="clock"]');
    fpsWrapEl = pillEl.querySelector('[data-el="fps-wrap"]');
    fpsValEl = pillEl.querySelector('[data-el="fps-val"]');
    modeEl = pillEl.querySelector('[data-el="mode"]');
    const tacBtn = pillEl.querySelector('[data-action="tactical"]');
    if (tacBtn) {
      tacBtn.addEventListener("click", () => {
        tacBtn.blur();
        if (callbacks.onToggleTactical) callbacks.onToggleTactical();
      });
    }
    charBtn = pillEl.querySelector('[data-action="character"]');
    driveCtaBtn = pillEl.querySelector('[data-action="drive"]');
    phoneBtn = pillEl.querySelector('[data-action="smartphone"]');
    demoBtn = pillEl.querySelector('[data-action="demolition"]');
    restoreBtn = pillEl.querySelector('[data-action="restore"]');
    wheelBtn = pillEl.querySelector('[data-action="wheel"]');
    mapBtn = pillEl.querySelector('[data-action="map"]');
    studioBtn = pillEl.querySelector('[data-action="studio"]');

    const stopProp = (e) => e.stopPropagation();
    pillEl.addEventListener("pointerdown", stopProp);
    pillEl.addEventListener("pointerup", stopProp);
    pillEl.addEventListener("click", stopProp);

    charBtn.addEventListener("click", () => {
      charBtn.blur();
      if (callbacks.onToggleCharacter) callbacks.onToggleCharacter();
    });
    driveCtaBtn.addEventListener("click", () => {
      driveCtaBtn.blur();
      if (callbacks.onEnterDrive) callbacks.onEnterDrive();
    });
    phoneBtn.addEventListener("click", () => {
      phoneBtn.blur();
      if (callbacks.onToggleSmartphone) callbacks.onToggleSmartphone();
    });
    demoBtn.addEventListener("click", () => {
      demoBtn.blur();
      if (callbacks.onToggleDemolition) callbacks.onToggleDemolition();
    });
    restoreBtn.addEventListener("click", () => {
      restoreBtn.blur();
      if (callbacks.onRestoreBuildings) callbacks.onRestoreBuildings();
    });
    wheelBtn.addEventListener("click", () => {
      wheelBtn.blur();
      if (callbacks.onOpenWheel) callbacks.onOpenWheel();
    });
    mapBtn.addEventListener("click", () => {
      mapBtn.blur();
      if (callbacks.onOpenMap) callbacks.onOpenMap();
    });
    studioBtn.addEventListener("click", () => {
      studioBtn.blur();
      if (callbacks.onToggleStudio) callbacks.onToggleStudio();
    });

    // 1b. Non-Blocking Demolition Mode Toast & Center Crosshair (pointer-events: none always!)
    demoToastEl = document.createElement("div");
    demoToastEl.id = "gta-demolition-toast";
    demoToastEl.className = "gta-demo-toast";
    demoToastEl.textContent = "💥 爆破模式：左键炸毁外墙 · Shift+左键 整栋坍塌 · B 退出";
    mountParent.appendChild(demoToastEl);

    demoCrosshairEl = document.createElement("div");
    demoCrosshairEl.id = "gta-demolition-crosshair";
    demoCrosshairEl.className = "gta-demo-crosshair";
    demoCrosshairEl.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="14" cy="14" r="7.5" stroke-opacity="0.72"/><circle cx="14" cy="14" r="1.4" fill="currentColor" stroke="none"/><path d="M14 2.5v4M14 21.5v4M2.5 14h4M21.5 14h4"/></svg>`;
    mountParent.appendChild(demoCrosshairEl);

    // 2. Cinematic GTA Neighborhood & Viaduct Arrival Card
    arrivalEl = document.createElement("div");
    arrivalEl.id = "gta-arrival-card";
    arrivalEl.className = "gta-arrival-card";
    arrivalEl.innerHTML = `
      <div class="gta-arrival-eyebrow" data-el="eyebrow">MIDTOWN MANHATTAN</div>
      <div class="gta-arrival-rule"></div>
      <div class="gta-arrival-title" data-el="title">FIFTH AVENUE</div>
    `;
    mountParent.appendChild(arrivalEl);
    arrivalEyebrowEl = arrivalEl.querySelector('[data-el="eyebrow"]');
    arrivalTitleEl = arrivalEl.querySelector('[data-el="title"]');

    // 3. Auto-Fading Contextual Micro-Hint
    hintEl = document.createElement("div");
    hintEl.id = "gta-micro-hint";
    hintEl.className = "gta-micro-hint";
    mountParent.appendChild(hintEl);
    refreshHintMarkup();

    setTime(currentHour);
    setWeather(currentWeather);
    setMode(currentMode);
  }

  function setTime(hour) {
    if (!Number.isFinite(hour)) return;
    currentHour = hour;
    const str = formatHour(hour);
    if (str !== cache.clockStr && clockEl) {
      cache.clockStr = str;
      clockEl.textContent = str;
    }
    const wKey = `${currentWeather}:${hour >= 20 || hour < 5.5 ? "n" : "d"}`;
    if (wKey !== cache.weatherKey && weatherIcoEl) {
      cache.weatherKey = wKey;
      weatherIcoEl.innerHTML = getWeatherSvg(currentWeather, hour);
    }
  }

  function setWeather(weather) {
    if (!weather) return;
    currentWeather = String(weather);
    const wKey = `${currentWeather}:${currentHour >= 20 || currentHour < 5.5 ? "n" : "d"}`;
    if (wKey !== cache.weatherKey && weatherIcoEl) {
      cache.weatherKey = wKey;
      weatherIcoEl.innerHTML = getWeatherSvg(currentWeather, currentHour);
    }
  }

  function setFps(fps, targetFps = null, syncMode = null) {
    if (!Number.isFinite(fps) || fps <= 0) return;
    const fInt = Math.round(fps);
    const hasTarget = Number.isFinite(targetFps) && targetFps > 0;
    const warnThresh =
      syncMode === "unlocked" || !hasTarget
        ? 55
        : Math.max(30, Math.round(targetFps * 0.91));
    const isWarn = fInt < warnThresh;

    if (fInt !== cache.fpsInt) {
      cache.fpsInt = fInt;
      if (fpsValEl) fpsValEl.textContent = `${fInt} FPS`;
    }
    if (isWarn !== cache.fpsWarn && fpsWrapEl) {
      cache.fpsWarn = isWarn;
      fpsWrapEl.classList.toggle("is-warn", isWarn);
    }
    if (fpsWrapEl && syncMode) {
      const targetRounded = hasTarget ? Math.round(targetFps) : 60;
      const nextTitle =
        syncMode === "harmonic"
          ? `丝滑同步 · 目标 ${targetRounded} FPS`
          : syncMode === "lock60"
            ? "严格 60.000 FPS 锁帧"
            : "原生 VSync 解锁";
      if (nextTitle !== cache.fpsTitle) {
        cache.fpsTitle = nextTitle;
        fpsWrapEl.title = nextTitle;
      }
    }
  }

  function setLegacyGtaVisible(vis) {
    const show = Boolean(vis);
    if (phoneBtn) phoneBtn.style.display = show ? "" : "none";
    if (demoBtn) demoBtn.style.display = show ? "" : "none";
    if (mapBtn) mapBtn.style.display = show ? "" : "none";
    if (hintEl) hintEl.style.display = show || currentMode !== "tactical" ? "" : "none";
  }

  function setMode(mode) {
    const m = String(mode || "orbit").toLowerCase();
    const isDrv = m === "drive";
    const isChar = m === "character";
    const isTac = m === "tactical";
    const changed = m !== cache.mode;
    currentMode = m;
    driving = isDrv;
    characterActive = isChar;
    cache.mode = m;

    if (modeEl) {
      modeEl.textContent = MODE_LABELS[m] || m.toUpperCase();
      modeEl.classList.toggle("is-driving", isDrv);
      modeEl.classList.toggle("is-character", isChar);
    }
    if (charBtn) {
      charBtn.classList.toggle("is-active", isChar);
    }
    if (driveCtaBtn) {
      driveCtaBtn.style.display = isDrv ? "none" : "";
    }
    if (demoCrosshairEl) {
      demoCrosshairEl.classList.toggle("is-visible", demolitionActive && !isDrv && !isChar);
    }
    if (hintEl) {
      hintEl.style.display = isTac ? "none" : "";
    }
    if (changed) {
      refreshHintMarkup();
    }
  }

  function setCharacterActive(active) {
    const next = Boolean(active);
    if (next) {
      setMode("character");
    } else if (characterActive) {
      setMode(driving ? "drive" : "orbit");
    } else if (charBtn) {
      charBtn.classList.remove("is-active");
    }
  }

  function setSmartphoneOpen(isOpen) {
    smartphoneOpen = Boolean(isOpen);
    if (phoneBtn) phoneBtn.classList.toggle("is-active", smartphoneOpen);
  }

  function setStudioOpen(isOpen) {
    if (studioBtn) studioBtn.classList.toggle("is-active", Boolean(isOpen));
  }

  function setDemolitionMode(enabled) {
    const next = Boolean(enabled);
    const changed = next !== demolitionActive;
    demolitionActive = next;
    if (demoBtn) demoBtn.classList.toggle("is-active", demolitionActive);
    if (demoToastEl) demoToastEl.classList.toggle("is-visible", demolitionActive);
    if (demoCrosshairEl) demoCrosshairEl.classList.toggle("is-visible", demolitionActive && !driving && !characterActive);
    if (changed) refreshHintMarkup();
  }

  function setDamagedBuildingCount(count) {
    const n = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
    if (n === damagedBuildingCount && restoreBtn) return;
    damagedBuildingCount = n;
    if (restoreBtn) {
      restoreBtn.classList.toggle("is-hidden-btn", n <= 0);
      restoreBtn.title = n > 0 ? `一键复原 ${n} 栋受损/坍塌建筑` : "复原全部受损/坍塌建筑";
    }
  }

  function hideArrivalCard() {
    if (arrivalTimer) {
      clearTimeout(arrivalTimer);
      arrivalTimer = null;
    }
    cache.activeArrivalKey = "";
    if (arrivalEl) arrivalEl.classList.remove("is-visible");
  }

  function showArrivalCard({ title, eyebrow = "MANHATTAN · NYC", elevated = false, durationMs = 2600, arrivalKey = "" } = {}) {
    if (!arrivalEl || !title) return;
    arrivalEyebrowEl.textContent = eyebrow;
    arrivalTitleEl.textContent = title;
    arrivalEl.classList.toggle("is-elevated", Boolean(elevated));
    arrivalEl.classList.add("is-visible");
    cache.activeArrivalKey = arrivalKey || `manual:${title}`;

    if (arrivalTimer) clearTimeout(arrivalTimer);
    arrivalTimer = setTimeout(() => {
      if (arrivalEl) arrivalEl.classList.remove("is-visible");
      cache.activeArrivalKey = "";
      arrivalTimer = null;
    }, durationMs);
  }

  /**
   * Throttled live update helper (accepts clock, weather, fps, mode, and optional location fields
   * to automatically trigger smooth GTA arrival cards when entering a new district, viaduct, or bridge).
   */
  function update(state = {}) {
    if (!state) return;
    if (Number.isFinite(state.hour)) setTime(state.hour);
    if (state.weather) setWeather(state.weather);
    if (Number.isFinite(state.fps)) setFps(state.fps, state.targetFps, state.syncMode);
    if (state.mode) setMode(state.mode);

    // Auto-detect neighborhood / viaduct / bridge arrival transitions
    const viaduct = (state.viaductName && String(state.viaductName).trim()) || "";
    const hood = (state.neighborhood && String(state.neighborhood).trim()) || "";
    const onElev = Boolean(state.onElevatedDeck) || (Number(state.elevationAboveGround) || 0) >= 2.4;
    const key = viaduct ? `v:${viaduct}` : hood ? `h:${hood}` : "";
    if (key && key !== cache.lastArrivalKey) {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const firstInit = cache.lastArrivalKey === "";
      cache.lastArrivalKey = key;
      if (!firstInit && now - cache.lastArrivalAt > 3600) {
        cache.lastArrivalAt = now;
        if (viaduct) {
          const elevM = Number.isFinite(state.elevationAboveGround) ? state.elevationAboveGround : 0;
          const elevTag = elevM >= 1.2 ? ` · +${elevM.toFixed(1)}M` : "";
          showArrivalCard({
            eyebrow: `${hood ? hood.replace(/\s*\(.*?\)\s*/g, "") : "MANHATTAN"}${elevTag}`,
            title: viaduct,
            elevated: onElev,
            arrivalKey: key,
          });
        } else if (hood) {
          showArrivalCard({
            eyebrow: "MANHATTAN · NEW YORK",
            title: hood.replace(/\s*\(.*?\)\s*/g, ""),
            elevated: false,
            arrivalKey: key,
          });
        }
      } else if (cache.activeArrivalKey && !cache.activeArrivalKey.startsWith("manual:") && cache.activeArrivalKey !== key) {
        // Immediately dismiss any stale previous-neighborhood card after a rapid teleport/jump!
        hideArrivalCard();
      }
    }
  }

  function setVisible(isVis) {
    const show = Boolean(isVis);
    if (pillEl) pillEl.classList.toggle("is-hidden", !show);
    if (hintEl) hintEl.style.display = show ? "" : "none";
  }

  function destroy() {
    if (arrivalTimer) clearTimeout(arrivalTimer);
    if (hintTimer) clearTimeout(hintTimer);
    if (pillEl && pillEl.parentNode) pillEl.parentNode.removeChild(pillEl);
    if (arrivalEl && arrivalEl.parentNode) arrivalEl.parentNode.removeChild(arrivalEl);
    if (hintEl && hintEl.parentNode) hintEl.parentNode.removeChild(hintEl);
    if (demoToastEl && demoToastEl.parentNode) demoToastEl.parentNode.removeChild(demoToastEl);
    if (demoCrosshairEl && demoCrosshairEl.parentNode) demoCrosshairEl.parentNode.removeChild(demoCrosshairEl);
    pillEl = null;
    arrivalEl = null;
    hintEl = null;
    demoToastEl = null;
    demoCrosshairEl = null;
  }

  return {
    update,
    showArrivalCard,
    hideArrivalCard,
    setTime,
    setWeather,
    setFps,
    setMode,
    setDriving: (isDrv) => setMode(isDrv ? "drive" : currentMode === "drive" ? "orbit" : currentMode),
    setLegacyGtaVisible,
    setCharacterActive,
    setSmartphoneOpen,
    setStudioOpen,
    setDemolitionMode,
    setDamagedBuildingCount,
    setVisible,
    destroy,
    dispose: destroy,
  };
}

export default createMinimalChrome;
