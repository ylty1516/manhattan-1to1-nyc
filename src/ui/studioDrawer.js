/**
 * Hidden-by-Default Slide-Out Studio & QA Drawer (`F2` or `[⚙]`)
 *
 * Preserves 100% of existing power-user & QA controls with exact preserved DOM IDs so
 * zero existing tests, automation scripts, or keyboard shortcuts break:
 *  - `#btn-fps-lock` (`🎯 60 FPS 锁帧`, ON by default)
 *  - `#quality-group`, `#quality-hint` (Ultra / High / Perf)
 *  - `#cam-mode-group`, `#btn-mode-drive`
 *  - `#time-slider`, `#time-display`, `#time-presets`
 *  - `#weather-group`, `#weather-hint` (Golden / Manhattanhenge / Clear / Morning Mist / After Rain / Neon Rain)
 *  - `#btn-search`, `#btn-ruler`, `#btn-export`, `#btn-details`, `#btn-traffic`, `#btn-reset-props`
 *  - `#tel-gps`, `#tel-alt`, `#tel-draws`, `#city-stats-line`
 */

const STYLE_ID = "nyc-studio-drawer-styles";

export const STUDIO_WEATHER_HINTS = Object.freeze({
  golden: "16:45 黄金斜阳 4:1",
  manhattanhenge: "299° 悬日峡谷",
  clear: "晴朗蓝天微云",
  morning_mist: "河谷清晨薄雾",
  after_rain: "雨后镜面反光",
  neon_rain: "午夜霓虹雨幕",
});

export const STUDIO_QUALITY_HINTS = Object.freeze({
  ultra: "3K · SSAO · 丁达尔光束",
  high: "默认推荐 · HDR Bloom + AgX + FXAA·CAS · 稳 60 帧",
  perf: "2K · 原生 MSAA",
});

export const STUDIO_SYNC_HINTS = Object.freeze({
  harmonic: "整数分频零顿挫 (82/72/60)",
  lock60: "严格 60.000 FPS 锁帧",
  unlocked: "原生 VSync 满刷输出",
});

const DRAWER_CSS = /* css */ `
body.ui-hidden .gta-studio-drawer {
  opacity: 0 !important;
  pointer-events: none !important;
}

.gta-studio-drawer {
  position: fixed;
  top: 58px;
  right: 18px;
  bottom: 22px;
  width: 326px;
  max-height: calc(100vh - 80px);
  z-index: 44;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(10, 15, 26, 0.88);
  backdrop-filter: blur(22px) saturate(155%);
  -webkit-backdrop-filter: blur(22px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow:
    0 20px 54px rgba(3, 8, 18, 0.62),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  color: #f4f7fc;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif);
  transform: translate3d(calc(100% + 26px), 0, 0);
  opacity: 0;
  pointer-events: none;
  user-select: none;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
  overflow: hidden;
}

.gta-studio-drawer.is-open {
  transform: translate3d(0, 0, 0);
  opacity: 1;
  pointer-events: auto;
}

.gta-studio-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 11px 14px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.10);
  flex-shrink: 0;
}

.gta-studio-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gta-studio-title {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #ffffff;
  white-space: nowrap;
}

.gta-studio-title span {
  color: #f6c458;
}

.gta-studio-sub {
  font-size: 9.5px;
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: rgba(176, 196, 222, 0.80);
  white-space: normal;
  word-break: break-word;
}

.gta-studio-close {
  appearance: none;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: #d6e4f7;
  cursor: pointer;
  flex-shrink: 0;
  font-size: 12px;
}

.gta-studio-close:hover {
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.gta-studio-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 11px 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  scrollbar-width: thin;
  scrollbar-color: rgba(140, 180, 220, 0.30) transparent;
}

.gta-studio-sec {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.gta-studio-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.gta-studio-sec-lbl {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(176, 196, 222, 0.84);
  white-space: nowrap;
}

.gta-studio-hint {
  font-size: 9.5px;
  color: rgba(196, 214, 238, 0.78);
  white-space: nowrap;
}

.gta-studio-mono {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(76, 201, 255, 0.16);
  border: 1px solid rgba(76, 201, 255, 0.28);
  color: #8ee0ff;
  font-variant-numeric: tabular-nums;
}

/* Telemetry Readout Grid (2-Row Layout: Row 1 full-width WGS84, Row 2 Altitude + Draw Calls -> ZERO truncation!) */
.gta-studio-tel-grid {
  display: grid;
  grid-template-columns: 0.78fr 1.22fr;
  gap: 7px 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.09);
}

.gta-studio-tel-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gta-studio-tel-item.is-full {
  grid-column: 1 / -1;
  padding-bottom: 5px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.gta-studio-tel-k {
  font-size: 9px;
  color: rgba(164, 184, 212, 0.76);
  white-space: nowrap;
}

.gta-studio-tel-v {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11px;
  font-weight: 600;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* Segmented Pills & Button Grids */
.gta-studio-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4.5px;
}

.gta-studio-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4.5px;
}

.gta-studio-grid-5 {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
}

.gta-studio-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: #edf4ff;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  padding: 5.5px 4px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.gta-studio-btn:hover {
  background: rgba(76, 201, 255, 0.22);
  border-color: rgba(124, 210, 255, 0.56);
  color: #ffffff;
}

.gta-studio-btn:focus {
  outline: none;
}

.gta-studio-btn.active {
  background: linear-gradient(135deg, rgba(64, 178, 255, 0.44), rgba(37, 112, 238, 0.48));
  border-color: rgba(132, 214, 255, 0.80);
  color: #ffffff;
}

.gta-studio-btn[data-mode="drive"].active {
  background: linear-gradient(135deg, rgba(246, 168, 48, 0.66), rgba(232, 88, 16, 0.70));
  border-color: rgba(255, 224, 128, 0.90);
}

.gta-studio-btn[data-weather="golden"].active,
.gta-studio-btn[data-weather="manhattanhenge"].active {
  background: linear-gradient(135deg, rgba(246, 166, 66, 0.52), rgba(226, 98, 48, 0.54));
  border-color: rgba(255, 212, 134, 0.82);
}

.gta-studio-btn[data-weather="neon_rain"].active {
  background: linear-gradient(135deg, rgba(168, 85, 247, 0.52), rgba(56, 152, 255, 0.52));
  border-color: rgba(216, 164, 255, 0.80);
}

#btn-fps-lock.active {
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.40), rgba(16, 162, 128, 0.46));
  border-color: rgba(110, 238, 168, 0.78);
  color: #ecfff5;
}

#time-slider.gta-studio-slider {
  width: 100%;
  accent-color: #f6b85b;
  cursor: pointer;
  height: 4px;
  margin: 2px 0;
}

.gta-studio-pill-track {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: 999px;
  background: rgba(5, 10, 18, 0.52);
  border: 1px solid rgba(255, 255, 255, 0.11);
}

.gta-studio-pill-track button {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(214, 228, 246, 0.86);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  padding: 4.5px 4px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.gta-studio-pill-track button:hover {
  background: rgba(255, 255, 255, 0.10);
  color: #ffffff;
}

.gta-studio-pill-track button.active {
  background: linear-gradient(135deg, rgba(66, 182, 255, 0.50), rgba(44, 122, 242, 0.54));
  border-color: rgba(146, 216, 255, 0.74);
  color: #ffffff;
}

.gta-studio-pill-track button:focus {
  outline: none;
}

.gta-studio-pill-track.is-sync {
  grid-template-columns: 1.44fr 0.96fr 0.78fr;
}

.gta-studio-pill-track.is-sync button {
  font-size: 9.8px;
  padding: 4.5px 3px;
}

.gta-studio-pill-track.is-sync button[data-sync-mode="harmonic"].active,
.gta-studio-pill-track.is-sync button[data-sync-mode="lock60"].active {
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.44), rgba(16, 162, 128, 0.50));
  border-color: rgba(110, 238, 168, 0.80);
  color: #ecfff5;
}
`;

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = DRAWER_CSS;
  document.head.appendChild(st);
}

function formatHour(h) {
  const safe = Number.isFinite(h) ? h : 16.75;
  const totalMins = Math.round((((safe % 24) + 24) % 24) * 60);
  const hh = Math.floor(totalMins / 60) % 24;
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Creates the Hidden-by-Default Slide-Out Studio & QA Drawer (`F2` / `[⚙]`).
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {number} [options.initialHour=16.75]
 * @param {string} [options.initialWeather="golden"]
 * @param {string} [options.initialQuality="ultra"]
 * @param {string} [options.initialMode="orbit"]
 * @param {boolean} [options.initialFpsLocked=true]
 * @param {boolean} [options.initialDetailsOn=true]
 * @param {boolean} [options.initialTrafficOn=true]
 * @param {(mode: string) => void} [options.onCameraModeChange]
 * @param {(hour: number) => void} [options.onTimeChange]
 * @param {(weather: string) => void} [options.onWeatherChange]
 * @param {(quality: string) => void} [options.onQualityChange]
 * @param {(locked: boolean) => void} [options.onFpsLockToggle]
 * @param {() => void} [options.onOpenSearch]
 * @param {() => void} [options.onToggleRuler]
 * @param {() => void} [options.onOpenExport]
 * @param {(on: boolean) => void} [options.onDetailsToggle]
 * @param {(on: boolean) => void} [options.onTrafficToggle]
 * @param {() => void} [options.onResetDestroyed]
 * @param {(isOpen: boolean) => void} [options.onOpenChange]
 */
export function createStudioDrawer(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);

  const callbacks = {
    onCameraModeChange: typeof options.onCameraModeChange === "function" ? options.onCameraModeChange : null,
    onTimeChange: typeof options.onTimeChange === "function" ? options.onTimeChange : null,
    onWeatherChange: typeof options.onWeatherChange === "function" ? options.onWeatherChange : null,
    onQualityChange: typeof options.onQualityChange === "function" ? options.onQualityChange : null,
    onSyncModeChange: typeof options.onSyncModeChange === "function" ? options.onSyncModeChange : null,
    onFpsLockToggle: typeof options.onFpsLockToggle === "function" ? options.onFpsLockToggle : null,
    onOpenSearch: typeof options.onOpenSearch === "function" ? options.onOpenSearch : null,
    onToggleRuler: typeof options.onToggleRuler === "function" ? options.onToggleRuler : null,
    onOpenExport: typeof options.onOpenExport === "function" ? options.onOpenExport : null,
    onDetailsToggle: typeof options.onDetailsToggle === "function" ? options.onDetailsToggle : null,
    onTrafficToggle: typeof options.onTrafficToggle === "function" ? options.onTrafficToggle : null,
    onResetDestroyed: typeof options.onResetDestroyed === "function" ? options.onResetDestroyed : null,
    onRadioToggle: typeof options.onRadioToggle === "function" ? options.onRadioToggle : null,
    onImportFlowMusic: typeof options.onImportFlowMusic === "function" ? options.onImportFlowMusic : null,
    onToggleLegacyGta: typeof options.onToggleLegacyGta === "function" ? options.onToggleLegacyGta : null,
    onOpenChange: typeof options.onOpenChange === "function" ? options.onOpenChange : null,
  };
  let legacyGtaOn = Boolean(options.initialLegacyGtaOn);

  let isOpenFlag = false;
  let currentHour = Number.isFinite(options.initialHour) ? options.initialHour : 16.75;
  let currentWeather = options.initialWeather || "golden";
  let currentQuality = options.initialQuality || "ultra";
  let currentMode = options.initialMode || "orbit";
  let currentSyncMode =
    options.initialSyncMode === "harmonic" ||
    options.initialSyncMode === "lock60" ||
    options.initialSyncMode === "unlocked"
      ? options.initialSyncMode
      : options.initialFpsLocked === false
        ? "unlocked"
        : "harmonic";
  let fpsLocked = currentSyncMode !== "unlocked";
  let detailsOn = options.initialDetailsOn !== false;
  let trafficOn = options.initialTrafficOn !== false;
  let rulerOn = false;

  function formatFpsLockBtnLabel(mode) {
    if (mode === "harmonic") return "✨ 丝滑同步";
    if (mode === "lock60") return "🎯 60 FPS 锁帧";
    return "⚡ 自由帧率";
  }

  function formatSyncHint(mode, targetFps, displayHz, harmonicDivisor) {
    if (mode === "harmonic" && Number.isFinite(targetFps) && targetFps > 0) {
      const hzPart =
        Number.isFinite(displayHz) && displayHz > 0 && Number.isFinite(harmonicDivisor) && harmonicDivisor >= 1
          ? ` · ${Math.round(displayHz)}Hz÷${harmonicDivisor}`
          : "";
      return `${Math.round(targetFps)} FPS${hzPart}`;
    }
    return STUDIO_SYNC_HINTS[mode] || "";
  }

  let drawerEl = null;
  let els = {};

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    drawerEl = document.createElement("aside");
    drawerEl.id = "gta-studio-drawer";
    drawerEl.className = "gta-studio-drawer";
    drawerEl.innerHTML = `
      <div class="gta-studio-head">
        <div class="gta-studio-brand">
          <div class="gta-studio-title">MANHATTAN <span>1:1</span> STUDIO · QA</div>
          <div class="gta-studio-sub" id="city-stats-line">正在读取 1:1 实测地理统计...</div>
        </div>
        <button type="button" class="gta-studio-close" data-el="close" title="收起工作室抽屉 (F2 / Esc)">✕</button>
      </div>

      <div class="gta-studio-scroll">
        <!-- Live WGS84 / Altitude / Draw-Call Telemetry (2-Row Zero-Truncation Layout) -->
        <div class="gta-studio-tel-grid">
          <div class="gta-studio-tel-item is-full">
            <span class="gta-studio-tel-k">WGS84 坐标</span>
            <span class="gta-studio-tel-v" id="tel-gps">40.7484°N, 73.9857°W</span>
          </div>
          <div class="gta-studio-tel-item">
            <span class="gta-studio-tel-k">相机海拔</span>
            <span class="gta-studio-tel-v" id="tel-alt">460 m</span>
          </div>
          <div class="gta-studio-tel-item">
            <span class="gta-studio-tel-k">渲染网格</span>
            <span class="gta-studio-tel-v" id="tel-draws">0 DC</span>
          </div>
        </div>

        <!-- Quality & Display-Harmonic Sync Mode -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">光影画质</span>
            <span class="gta-studio-hint" id="quality-hint">${STUDIO_QUALITY_HINTS[currentQuality] || ""}</span>
          </div>
          <div class="gta-studio-pill-track" id="quality-group">
            <button type="button" data-quality="ultra" class="${currentQuality === "ultra" ? "active" : ""}">极致 Ultra</button>
            <button type="button" data-quality="high" class="${currentQuality === "high" ? "active" : ""}">均衡 High</button>
            <button type="button" data-quality="perf" class="${currentQuality === "perf" ? "active" : ""}">流畅 Perf</button>
          </div>
        </div>

        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">帧率同步模式</span>
            <span class="gta-studio-hint" id="sync-mode-hint">${STUDIO_SYNC_HINTS[currentSyncMode] || ""}</span>
          </div>
          <div class="gta-studio-pill-track is-sync" id="sync-mode-group">
            <button type="button" data-sync-mode="harmonic" class="${currentSyncMode === "harmonic" ? "active" : ""}" title="自动匹配屏幕刷新率整数分频 (82/72/60 FPS)，彻底消除高刷 2:3 顿挫感">丝滑同步 (82/72/60)</button>
            <button type="button" data-sync-mode="lock60" class="${currentSyncMode === "lock60" ? "active" : ""}" title="经典严格 60.000 FPS 锁帧">严格 60 帧锁</button>
            <button type="button" data-sync-mode="unlocked" class="${currentSyncMode === "unlocked" ? "active" : ""}" title="原生不锁帧 VSync 满刷输出">原生解锁</button>
          </div>
        </div>

        <!-- Camera Modes -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-lbl">视角模式</div>
          <div class="gta-studio-grid-3" id="cam-mode-group">
            <button type="button" class="gta-studio-btn${currentMode === "orbit" ? " active" : ""}" data-mode="orbit">鸟瞰轨道</button>
            <button type="button" class="gta-studio-btn${currentMode === "fly" ? " active" : ""}" data-mode="fly">自由飞行</button>
            <button type="button" class="gta-studio-btn${currentMode === "street" ? " active" : ""}" data-mode="street">街道漫步</button>
            <button type="button" class="gta-studio-btn${currentMode === "tour" ? " active" : ""}" data-mode="tour">自动航拍</button>
            <button type="button" class="gta-studio-btn${currentMode === "taxi" ? " active" : ""}" data-mode="taxi">🚕 乘车巡游</button>
            <button type="button" class="gta-studio-btn${currentMode === "drive" ? " active" : ""}" data-mode="drive" id="btn-mode-drive">🚗 驾驶 (V)</button>
          </div>
        </div>

        <!-- Fine 24h Time Slider -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">纽约 24h 日照微调</span>
            <span class="gta-studio-mono" id="time-display">${formatHour(currentHour)}</span>
          </div>
          <input type="range" id="time-slider" class="gta-studio-slider" min="0" max="24" step="0.05" value="${currentHour}" />
          <div class="gta-studio-grid-5" id="time-presets">
            <button type="button" class="gta-studio-btn" data-hour="7.4">清晨</button>
            <button type="button" class="gta-studio-btn" data-hour="13.5">正午</button>
            <button type="button" class="gta-studio-btn active" data-hour="16.75">黄金</button>
            <button type="button" class="gta-studio-btn" data-hour="18.17">悬日</button>
            <button type="button" class="gta-studio-btn" data-hour="22.5">午夜</button>
          </div>
        </div>

        <!-- 6 Cinematic Weather / Atmosphere Moods -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">电影级光影氛围</span>
            <span class="gta-studio-hint" id="weather-hint">${STUDIO_WEATHER_HINTS[currentWeather] || ""}</span>
          </div>
          <div class="gta-studio-grid-3" id="weather-group">
            <button type="button" class="gta-studio-btn${currentWeather === "golden" ? " active" : ""}" data-weather="golden">黄金午后</button>
            <button type="button" class="gta-studio-btn${currentWeather === "manhattanhenge" ? " active" : ""}" data-weather="manhattanhenge">曼哈顿悬日</button>
            <button type="button" class="gta-studio-btn${currentWeather === "clear" ? " active" : ""}" data-weather="clear">晴朗日间</button>
            <button type="button" class="gta-studio-btn${currentWeather === "morning_mist" ? " active" : ""}" data-weather="morning_mist">清晨薄雾</button>
            <button type="button" class="gta-studio-btn${currentWeather === "after_rain" ? " active" : ""}" data-weather="after_rain">雨后反光</button>
            <button type="button" class="gta-studio-btn${currentWeather === "neon_rain" ? " active" : ""}" data-weather="neon_rain">午夜霓虹雨</button>
          </div>
        </div>

        <!-- Tools, Layers & QA Controls (Exact preserved DOM IDs!) -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-lbl">测绘工具 · 图层 · QA</div>
          <div class="gta-studio-grid-3" id="tools-group">
            <button type="button" class="gta-studio-btn${fpsLocked ? " active" : ""}" id="btn-fps-lock" title="一键切换帧率锁定 (丝滑同步 / 严格 60 帧锁 / 原生解锁)">${formatFpsLockBtnLabel(currentSyncMode)}</button>
            <button type="button" class="gta-studio-btn" id="btn-ruler" title="在 1:1 曼哈顿模型中点击两点测量真实米制距离">📏 1:1 测距</button>
            <button type="button" class="gta-studio-btn" id="btn-export" title="导出标准 .glb 三维模型文件">📦 导出 GLB</button>
            <button type="button" class="gta-studio-btn${detailsOn ? " active" : ""}" id="btn-details" title="切换屋顶水塔与街景精模">🏙️ 精模街景</button>
            <button type="button" class="gta-studio-btn${trafficOn ? " active" : ""}" id="btn-traffic" title="切换实景单行路网车流与人行道行人">🚶 车流与行人</button>
            <button type="button" class="gta-studio-btn" id="btn-search" title="打开地图 45,169 栋建筑搜索 (M)">🔍 搜建筑</button>
          </div>
          <button type="button" class="gta-studio-btn" id="btn-reset-props" style="margin-top:3px;" title="一键复原所有被撞飞的消防栓、路灯、垃圾桶与泊车">↺ 复原被破坏街景设施</button>
        </div>

        <!-- NYC Cruise Radio & Flow Music Custom Track Importer -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">车载电台 & Flow Music</span>
            <span class="gta-studio-hint" id="studio-radio-hint">NYC Cruise FM (R)</span>
          </div>
          <div class="gta-studio-grid-2">
            <button type="button" class="gta-studio-btn" id="btn-studio-radio" title="切换车载立体声电台 (驾驶模式按 R)">📻 巡航电台</button>
            <button type="button" class="gta-studio-btn" id="btn-studio-flow-music" title="导入本地 .mp3/.m4a/.wav 音轨到车载音响">🎵 导入 Flow MP3</button>
          </div>
          <input type="file" id="studio-flow-file" accept="audio/*,.mp3,.m4a,.wav,.ogg" style="display:none" />
        </div>

        <!-- Optional Legacy GTA Sandbox Extras (tucked cleanly inside Settings!) -->
        <div class="gta-studio-sec">
          <div class="gta-studio-sec-head">
            <span class="gta-studio-sec-lbl">经典 GTA 沙盒扩展</span>
            <span class="gta-studio-hint" id="studio-legacy-hint">默认隐藏</span>
          </div>
          <button type="button" class="gta-studio-btn" id="btn-studio-legacy-gta" style="width:100%" title="显示经典 GTA 商城开箱 / 手机 / 通缉 HUD">📱 切换经典 GTA 扩展 (开箱/手机/通缉)</button>
        </div>
      </div>
    `;

    mountParent.appendChild(drawerEl);

    const stopProp = (e) => e.stopPropagation();
    drawerEl.addEventListener("pointerdown", stopProp);
    drawerEl.addEventListener("pointerup", stopProp);
    drawerEl.addEventListener("click", stopProp);

    els = {
      close: drawerEl.querySelector('[data-el="close"]'),
      cityStats: drawerEl.querySelector("#city-stats-line"),
      telGps: drawerEl.querySelector("#tel-gps"),
      telAlt: drawerEl.querySelector("#tel-alt"),
      telDraws: drawerEl.querySelector("#tel-draws"),
      qualityGroup: drawerEl.querySelector("#quality-group"),
      qualityHint: drawerEl.querySelector("#quality-hint"),
      syncModeGroup: drawerEl.querySelector("#sync-mode-group"),
      syncModeHint: drawerEl.querySelector("#sync-mode-hint"),
      camModeGroup: drawerEl.querySelector("#cam-mode-group"),
      timeSlider: drawerEl.querySelector("#time-slider"),
      timeDisplay: drawerEl.querySelector("#time-display"),
      timePresets: drawerEl.querySelector("#time-presets"),
      weatherGroup: drawerEl.querySelector("#weather-group"),
      weatherHint: drawerEl.querySelector("#weather-hint"),
      btnFpsLock: drawerEl.querySelector("#btn-fps-lock"),
      btnRuler: drawerEl.querySelector("#btn-ruler"),
      btnExport: drawerEl.querySelector("#btn-export"),
      btnDetails: drawerEl.querySelector("#btn-details"),
      btnTraffic: drawerEl.querySelector("#btn-traffic"),
      btnSearch: drawerEl.querySelector("#btn-search"),
      btnResetProps: drawerEl.querySelector("#btn-reset-props"),
      btnRadio: drawerEl.querySelector("#btn-studio-radio"),
      btnFlowMusic: drawerEl.querySelector("#btn-studio-flow-music"),
      flowFileInput: drawerEl.querySelector("#studio-flow-file"),
      radioHint: drawerEl.querySelector("#studio-radio-hint"),
      btnLegacyGta: drawerEl.querySelector("#btn-studio-legacy-gta"),
      legacyHint: drawerEl.querySelector("#studio-legacy-hint"),
    };

    if (els.btnLegacyGta) {
      els.btnLegacyGta.addEventListener("click", () => {
        els.btnLegacyGta.blur();
        legacyGtaOn = !legacyGtaOn;
        els.btnLegacyGta.classList.toggle("is-active", legacyGtaOn);
        if (els.legacyHint) els.legacyHint.textContent = legacyGtaOn ? "已显示" : "默认隐藏";
        if (callbacks.onToggleLegacyGta) callbacks.onToggleLegacyGta(legacyGtaOn);
      });
    }

    els.close.addEventListener("click", () => {
      els.close.blur();
      close();
    });

    els.qualityGroup.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const q = btn.dataset.quality;
        setState({ quality: q });
        if (callbacks.onQualityChange) callbacks.onQualityChange(q);
      });
    });

    if (els.syncModeGroup) {
      els.syncModeGroup.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
          btn.blur();
          const m = btn.dataset.syncMode;
          setState({ syncMode: m });
          if (callbacks.onSyncModeChange) {
            callbacks.onSyncModeChange(m);
          } else if (callbacks.onFpsLockToggle) {
            callbacks.onFpsLockToggle(m !== "unlocked");
          }
        });
      });
    }

    els.camModeGroup.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const m = btn.dataset.mode;
        setState({ mode: m });
        if (callbacks.onCameraModeChange) callbacks.onCameraModeChange(m);
      });
    });

    els.timeSlider.addEventListener("input", (e) => {
      const h = parseFloat(e.target.value);
      setState({ hour: h });
      if (callbacks.onTimeChange) callbacks.onTimeChange(h);
    });

    els.timePresets.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const h = parseFloat(btn.dataset.hour);
        setState({ hour: h });
        if (callbacks.onTimeChange) callbacks.onTimeChange(h);
      });
    });

    els.weatherGroup.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const w = btn.dataset.weather;
        setState({ weather: w });
        if (callbacks.onWeatherChange) callbacks.onWeatherChange(w);
      });
    });

    els.btnFpsLock.addEventListener("click", () => {
      els.btnFpsLock.blur();
      const nextLocked = currentSyncMode === "unlocked";
      const nextMode = nextLocked ? "lock60" : "unlocked";
      setState({ syncMode: nextMode, fpsLocked: nextLocked });
      if (callbacks.onFpsLockToggle) {
        callbacks.onFpsLockToggle(nextLocked);
      } else if (callbacks.onSyncModeChange) {
        callbacks.onSyncModeChange(nextMode);
      }
    });

    els.btnRuler.addEventListener("click", () => {
      els.btnRuler.blur();
      if (callbacks.onToggleRuler) callbacks.onToggleRuler();
    });

    els.btnExport.addEventListener("click", () => {
      els.btnExport.blur();
      if (callbacks.onOpenExport) callbacks.onOpenExport();
    });

    els.btnDetails.addEventListener("click", () => {
      els.btnDetails.blur();
      detailsOn = !detailsOn;
      setState({ detailsOn });
      if (callbacks.onDetailsToggle) callbacks.onDetailsToggle(detailsOn);
    });

    els.btnTraffic.addEventListener("click", () => {
      els.btnTraffic.blur();
      trafficOn = !trafficOn;
      setState({ trafficOn });
      if (callbacks.onTrafficToggle) callbacks.onTrafficToggle(trafficOn);
    });

    els.btnSearch.addEventListener("click", () => {
      els.btnSearch.blur();
      if (callbacks.onOpenSearch) callbacks.onOpenSearch();
    });

    els.btnResetProps.addEventListener("click", () => {
      els.btnResetProps.blur();
      if (callbacks.onResetDestroyed) callbacks.onResetDestroyed();
    });

    if (els.btnRadio) {
      els.btnRadio.addEventListener("click", () => {
        els.btnRadio.blur();
        if (callbacks.onRadioToggle) callbacks.onRadioToggle();
      });
    }

    if (els.btnFlowMusic && els.flowFileInput) {
      els.btnFlowMusic.addEventListener("click", () => {
        els.btnFlowMusic.blur();
        els.flowFileInput.click();
      });
      els.flowFileInput.addEventListener("change", () => {
        const file = els.flowFileInput.files && els.flowFileInput.files[0];
        els.flowFileInput.value = "";
        if (file && callbacks.onImportFlowMusic) {
          callbacks.onImportFlowMusic(file);
        }
      });
    }
  }

  function setState(st = {}) {
    if (!hasDom) return;
    if (st.mode) {
      currentMode = String(st.mode);
      els.camModeGroup.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === currentMode);
      });
    }
    if (Number.isFinite(st.hour)) {
      currentHour = st.hour;
      els.timeSlider.value = String(currentHour);
      els.timeDisplay.textContent = formatHour(currentHour);
      els.timePresets.querySelectorAll("button").forEach((b) => {
        const bh = parseFloat(b.dataset.hour);
        b.classList.toggle("active", Math.abs(bh - currentHour) < 0.08);
      });
    }
    if (st.weather) {
      currentWeather = String(st.weather);
      els.weatherGroup.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b.dataset.weather === currentWeather);
      });
      if (els.weatherHint) els.weatherHint.textContent = STUDIO_WEATHER_HINTS[currentWeather] || "";
    }
    if (st.quality) {
      currentQuality = String(st.quality);
      els.qualityGroup.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", b.dataset.quality === currentQuality);
      });
      if (els.qualityHint) els.qualityHint.textContent = STUDIO_QUALITY_HINTS[currentQuality] || "";
    }
    if (
      st.syncMode === "harmonic" ||
      st.syncMode === "lock60" ||
      st.syncMode === "unlocked"
    ) {
      currentSyncMode = st.syncMode;
      fpsLocked = currentSyncMode !== "unlocked";
      if (els.syncModeGroup) {
        els.syncModeGroup.querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", b.dataset.syncMode === currentSyncMode);
        });
      }
      if (els.syncModeHint) {
        els.syncModeHint.textContent = formatSyncHint(
          currentSyncMode,
          st.targetFps,
          st.displayHz,
          st.harmonicDivisor
        );
      }
      els.btnFpsLock.classList.toggle("active", fpsLocked);
      els.btnFpsLock.textContent = formatFpsLockBtnLabel(currentSyncMode);
    } else if (typeof st.fpsLocked === "boolean") {
      fpsLocked = st.fpsLocked;
      currentSyncMode = fpsLocked ? (currentSyncMode === "harmonic" ? "harmonic" : "lock60") : "unlocked";
      if (els.syncModeGroup) {
        els.syncModeGroup.querySelectorAll("button").forEach((b) => {
          b.classList.toggle("active", b.dataset.syncMode === currentSyncMode);
        });
      }
      if (els.syncModeHint) {
        els.syncModeHint.textContent = formatSyncHint(
          currentSyncMode,
          st.targetFps,
          st.displayHz,
          st.harmonicDivisor
        );
      }
      els.btnFpsLock.classList.toggle("active", fpsLocked);
      els.btnFpsLock.textContent = formatFpsLockBtnLabel(currentSyncMode);
    } else if (Number.isFinite(st.targetFps) && els.syncModeHint) {
      els.syncModeHint.textContent = formatSyncHint(
        currentSyncMode,
        st.targetFps,
        st.displayHz,
        st.harmonicDivisor
      );
    }
    if (typeof st.detailsOn === "boolean") {
      detailsOn = st.detailsOn;
      els.btnDetails.classList.toggle("active", detailsOn);
    }
    if (typeof st.trafficOn === "boolean") {
      trafficOn = st.trafficOn;
      els.btnTraffic.classList.toggle("active", trafficOn);
    }
    if (typeof st.rulerOn === "boolean") {
      rulerOn = st.rulerOn;
      els.btnRuler.classList.toggle("active", rulerOn);
    }
  }

  function updateTelemetry({ lat, lon, altM, drawCalls, triangles } = {}) {
    if (!hasDom) return;
    if (Number.isFinite(lat) && Number.isFinite(lon) && els.telGps) {
      els.telGps.textContent = `${lat.toFixed(4)}°N, ${Math.abs(lon).toFixed(4)}°W`;
    }
    if (Number.isFinite(altM) && els.telAlt) {
      els.telAlt.textContent = `${Math.max(1, Math.round(altM))} m`;
    }
    if (Number.isFinite(drawCalls) && els.telDraws) {
      const trisK = Number.isFinite(triangles) ? ` · ${(triangles / 1000).toFixed(0)}k` : "";
      els.telDraws.textContent = `${drawCalls} DC${trisK}`;
    }
  }

  function setCityStats(text) {
    if (els.cityStats && typeof text === "string") {
      els.cityStats.textContent = text;
    }
  }

  function setRadioInfo(info) {
    if (!hasDom || !info) return;
    if (els.btnRadio) {
      els.btnRadio.classList.toggle("active", Boolean(info.enabled));
      els.btnRadio.textContent = info.enabled ? "📻 电台开启" : "📻 巡航电台";
    }
    if (els.radioHint) {
      const title = info.title ? String(info.title) : "NYC Cruise FM";
      els.radioHint.textContent = title.length > 22 ? `${title.slice(0, 21)}…` : title;
    }
  }

  function open() {
    if (isOpenFlag) return;
    isOpenFlag = true;
    if (drawerEl) drawerEl.classList.add("is-open");
    if (callbacks.onOpenChange) callbacks.onOpenChange(true);
  }

  function close() {
    if (!isOpenFlag) return;
    isOpenFlag = false;
    if (drawerEl) drawerEl.classList.remove("is-open");
    if (callbacks.onOpenChange) callbacks.onOpenChange(false);
  }

  function toggle() {
    if (isOpenFlag) close();
    else open();
  }

  function destroy() {
    close();
    if (drawerEl && drawerEl.parentNode) drawerEl.parentNode.removeChild(drawerEl);
    drawerEl = null;
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpenFlag,
    setState,
    updateTelemetry,
    setCityStats,
    setRadioInfo,
    getElements: () => ({ ...els }),
    destroy,
    dispose: destroy,
  };
}

export default createStudioDrawer;
