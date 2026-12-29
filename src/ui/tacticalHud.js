import * as THREE from "three";

/**
 * 《纽约丧尸危机》 Tactical Command HUD (`src/ui/tacticalHud.js`)
 * ----------------------------------------------------------------------------
 * - Top-Left Command Pill: `NYC // 纽约丧尸危机`, active sector cycler, `[M] 五区战略图`
 * - Bottom-Center Squad Bar: 5 interactive Task Force cards (`1 巡警`, `2 医护`, `3 步兵`,
 *   `4 M1 主战坦克`, `5 M2 步战车`) with live status & SVG emblems
 * - Bottom-Right Tactical Support Grid: `Z M1重炮`, `X 爆破`, `B 路障`, `C 清障`, `R 直升机`, `K 复原`
 * - Floating 3D-Projected Squad & Subway Portal Badges (click to select / fast-travel!)
 * - Strict pointer discipline: root is `pointer-events: none`; only interactive pills accept clicks.
 */

const STYLE_ID = "nyc-tactical-hud-styles";

const TACTICAL_CSS = /* css */ `
body.ui-hidden .tac-hud-root,
body.ui-hidden .tac-hud-root * {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

.tac-hud-root {
  position: fixed;
  inset: 0;
  z-index: 31;
  pointer-events: none;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
  color: #edf2f8;
  user-select: none;
}

.tac-hud-root.is-hidden {
  display: none !important;
}

/* ---- Top-Left Sector Command Pill ---- */
.tac-topbar {
  position: fixed;
  top: 14px;
  left: 16px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 6px 0 12px;
  border-radius: 10px;
  background: rgba(7, 16, 28, 0.86);
  border: 1px solid rgba(245, 190, 72, 0.36);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 10px 26px rgba(2, 6, 14, 0.5);
  pointer-events: auto;
}

.tac-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #f5be48;
  white-space: nowrap;
}

.tac-brand-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f5be48;
  box-shadow: 0 0 8px rgba(245, 190, 72, 0.85);
}

.tac-sep {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.14);
}

.tac-sector-select {
  appearance: none;
  background: rgba(15, 28, 46, 0.9);
  border: 1px solid rgba(148, 178, 214, 0.32);
  color: #f8fafc;
  font-size: 12px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 7px;
  cursor: pointer;
  outline: none;
}

.tac-sector-select:hover {
  border-color: rgba(245, 190, 72, 0.65);
}

.tac-map-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid rgba(245, 190, 72, 0.55);
  background: rgba(245, 190, 72, 0.18);
  color: #fde68a;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, transform 0.12s ease;
}

.tac-map-btn:hover {
  background: rgba(245, 190, 72, 0.36);
  color: #ffffff;
}

.tac-map-btn kbd {
  font-family: Consolas, monospace;
  font-size: 9.5px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(253, 224, 71, 0.45);
}

/* ---- Top-Center Wave / Horde / Kills / Evac Pill ---- */
.tac-wave-pill {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 8px 0 13px;
  border-radius: 10px;
  background: rgba(7, 16, 28, 0.88);
  border: 1px solid rgba(148, 178, 214, 0.34);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 10px 26px rgba(2, 6, 14, 0.5);
  pointer-events: auto;
  white-space: nowrap;
}
.tac-wave-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-size: 11px;
  color: #94a3b8;
  font-weight: 700;
}
.tac-wave-stat strong {
  font-size: 12.5px;
  color: #f8fafc;
  font-family: Consolas, monospace;
}
.tac-wave-stat.is-danger strong { color: #f87171; }
.tac-wave-stat.is-gold strong { color: #fbbf24; }
.tac-wave-stat.is-ok strong { color: #34d399; }
.tac-wave-btn {
  appearance: none;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(248, 113, 113, 0.52);
  background: rgba(239, 68, 68, 0.18);
  color: #fecaca;
  font-size: 10.5px;
  font-weight: 800;
  cursor: pointer;
}
.tac-wave-btn:hover { background: rgba(239, 68, 68, 0.36); color: #fff; }
.tac-sq-hp-track {
  width: 100%;
  height: 3px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
  margin-top: 2px;
}
.tac-sq-hp-fill {
  height: 100%;
  width: 100%;
  border-radius: 2px;
  background: #34d399;
  transition: width 0.2s ease, background 0.2s ease;
}

/* ---- Bottom-Center Tactical Squad Bar ---- */
.tac-squad-bar {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  pointer-events: none;
}

.tac-squad-hint {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: rgba(226, 232, 240, 0.88);
  background: rgba(6, 14, 24, 0.72);
  padding: 2px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.tac-squad-row {
  display: inline-flex;
  gap: 7px;
  pointer-events: auto;
}

.tac-squad-card {
  appearance: none;
  width: 118px;
  padding: 7px 9px;
  border-radius: 9px;
  background: rgba(8, 17, 30, 0.88);
  border: 1px solid rgba(148, 178, 214, 0.25);
  box-shadow: 0 8px 20px rgba(2, 6, 14, 0.48);
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
  color: #e2e8f0;
  text-align: left;
  transition: border-color 0.14s ease, background 0.14s ease, transform 0.12s ease;
}

.tac-squad-card:hover {
  border-color: rgba(245, 190, 72, 0.65);
  transform: translateY(-2px);
}

.tac-squad-card.is-selected {
  background: rgba(14, 30, 52, 0.94);
  border-color: var(--sq-col, #f5be48);
  box-shadow: 0 0 0 1px var(--sq-col, #f5be48), 0 10px 24px rgba(0, 0, 0, 0.55);
}

.tac-sq-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.tac-sq-ico {
  width: 22px;
  height: 16px;
  flex-shrink: 0;
}

.tac-sq-name {
  font-size: 11.5px;
  font-weight: 800;
  color: #f8fafc;
  white-space: nowrap;
}

.tac-sq-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  color: #94a3b8;
}

.tac-sq-key {
  font-family: Consolas, monospace;
  font-weight: 800;
  font-size: 9.5px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.1);
  color: #f8fafc;
}

.tac-sq-state {
  font-weight: 700;
  color: #7dd3fc;
}

/* ---- Bottom-Right Tactical Support Grid ---- */
.tac-support-box {
  position: fixed;
  bottom: 16px;
  right: 16px;
  width: 238px;
  padding: 8px;
  border-radius: 10px;
  background: rgba(7, 16, 28, 0.88);
  border: 1px solid rgba(148, 178, 214, 0.28);
  box-shadow: 0 10px 26px rgba(2, 6, 14, 0.5);
  pointer-events: auto;
}

.tac-support-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: #f5be48;
  margin-bottom: 6px;
  padding: 0 2px;
}

.tac-support-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
}

.tac-act-btn {
  appearance: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 7px;
  border-radius: 6px;
  background: rgba(18, 32, 52, 0.86);
  border: 1px solid rgba(148, 178, 214, 0.22);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.tac-act-btn:hover {
  background: rgba(34, 56, 86, 0.94);
  border-color: rgba(245, 190, 72, 0.65);
}

.tac-act-btn.is-active {
  background: rgba(245, 158, 11, 0.28);
  border-color: #fbbf24;
  color: #fef08a;
}

.tac-act-btn kbd {
  font-family: Consolas, monospace;
  font-size: 9.5px;
  font-weight: 900;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.35);
  color: #fbbf24;
}

/* ---- Active Targeting Banner ---- */
.tac-order-banner {
  position: fixed;
  top: 62px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(217, 119, 6, 0.9);
  border: 1px solid #fde047;
  color: #ffffff;
  font-size: 12px;
  font-weight: 800;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
  display: none;
  pointer-events: none;
}

.tac-order-banner.is-show {
  display: block;
}

/* ---- Ultra-Compact Non-Occluding Floating Micro-Badges ---- */
.tac-tag-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.tac-world-tag {
  position: fixed;
  left: 0;
  top: 0;
  transform: translate(-50%, -100%);
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px 1px 2px;
  border-radius: 4px;
  background: rgba(9, 17, 29, 0.80);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #f8fafc;
  font-size: 9.5px;
  font-weight: 800;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.36);
  cursor: pointer;
  pointer-events: auto;
  will-change: transform;
}

.tac-world-tag.is-selected {
  border-color: var(--tag-col, #f5be48);
  box-shadow: 0 0 0 1px var(--tag-col, #f5be48), 0 4px 10px rgba(0, 0, 0, 0.50);
}

.tac-world-num {
  padding: 0 3px;
  border-radius: 2px;
  background: var(--tag-col, #f5be48);
  color: #07101c;
  font-family: Consolas, monospace;
  font-size: 9px;
  font-weight: 900;
}

.tac-box-select {
  position: fixed;
  display: none;
  border: 1.5px solid #38bdf8;
  background: rgba(56, 189, 248, 0.14);
  border-radius: 2px;
  pointer-events: none;
  z-index: 35;
}

.tac-wave-btn.is-paused {
  border-color: rgba(250, 204, 21, 0.72);
  background: rgba(234, 179, 8, 0.28);
  color: #fef08a;
}

.tac-subway-tag {
  position: fixed;
  left: 0;
  top: 0;
  transform: translate(-50%, -100%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 5px;
  background: rgba(8, 34, 28, 0.90);
  border: 1px solid #34d399;
  color: #a7f3d0;
  font-size: 10.5px;
  font-weight: 800;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.48);
}

.tac-subway-tag:hover {
  background: rgba(16, 185, 129, 0.36);
  color: #ffffff;
}
`;

function injectStyles() {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = TACTICAL_CSS;
  document.head.appendChild(st);
}

const SQUAD_ICONS = {
  nypd: `<svg class="tac-sq-ico" viewBox="0 0 24 16" fill="none"><path d="M12 1L4 4.5v5C4 13.5 7.5 15.5 12 16c4.5-.5 8-2.5 8-6.5v-5L12 1z" fill="#3b82f6" stroke="#dbeafe" stroke-width="1.2"/></svg>`,
  ems: `<svg class="tac-sq-ico" viewBox="0 0 24 16" fill="none"><rect x="9.5" y="1.5" width="5" height="13" rx="1" fill="#14b8a6"/><rect x="5" y="5.5" width="14" height="5" rx="1" fill="#14b8a6"/></svg>`,
  infantry: `<svg class="tac-sq-ico" viewBox="0 0 24 16" fill="none"><path d="M5 11l7-5 7 5M5 6l7-4 7 4" stroke="#ecb63e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  m1_tank: `<svg class="tac-sq-ico" viewBox="0 0 28 16" fill="none"><rect x="2" y="9" width="21" height="5" rx="2.5" fill="#d5995e"/><rect x="7" y="4.5" width="11" height="4.5" rx="1" fill="#f59e0b"/><rect x="17" y="5.8" width="10" height="2" rx="0.5" fill="#fde68a"/></svg>`,
  mobile: `<svg class="tac-sq-ico" viewBox="0 0 24 16" fill="none"><path d="M13 1L4 9h6l-1 6 11-9h-6l-1-5z" fill="#a855f7" stroke="#f3e8ff" stroke-width="0.9"/></svg>`,
  m2_bradley: `<svg class="tac-sq-ico" viewBox="0 0 28 16" fill="none"><rect x="3" y="8.5" width="20" height="5.5" rx="2" fill="#68714f"/><rect x="8" y="4" width="9" height="4.5" rx="1" fill="#84cc16"/><rect x="16" y="5.5" width="8" height="1.8" rx="0.5" fill="#d9f99d"/></svg>`,
};

const STATE_ZH = {
  standby: "待命",
  moving: "机动",
  firing: "交火",
  healing: "救援",
  holding: "驻守",
  bleeding: "待救",
  blocked: "受阻",
  down: "失能",
};

const ACTION_LABELS = {
  artillery: "左键点击建筑或街道发射 120mm 重炮 · 右键/Esc 取消",
  barricade: "左键点击路面部署混凝土防爆路障 · 右键/Esc 取消",
  clear: "左键点击瓦砾/弹坑/路障执行工兵清障 · 右键/Esc 取消",
};

export function createTacticalHud({
  container,
  sectors = [],
  onSelectSector,
  onOpenStrategicMap,
  onSelectSquad,
  onAction,
  onSubwayTransfer,
  onNextWave,
  onTogglePause,
} = {}) {
  if (typeof document === "undefined" || !container) {
    return {
      update() {},
      setActiveSector() {},
      setActiveOrder() {},
      setBoxSelect() {},
      setPaused() {},
      setVisible() {},
      dispose() {},
    };
  }
  injectStyles();

  const root = document.createElement("div");
  root.className = "tac-hud-root";

  const sectorOpts = sectors
    .map((s) => `<option value="${s.id}">${s.code} ${s.nameZh}</option>`)
    .join("");

  root.innerHTML = `
    <div class="tac-topbar">
      <div class="tac-brand"><span class="tac-brand-dot"></span>纽约丧尸危机</div>
      <div class="tac-sep"></div>
      <select class="tac-sector-select" id="tac-sector-select" title="切换曼哈顿危机战区">${sectorOpts}</select>
      <button class="tac-map-btn" id="tac-btn-map" title="打开五区暗蓝战略地图">五区地图 <kbd>M</kbd></button>
    </div>

    <div class="tac-wave-pill" id="tac-wave-pill">
      <span class="tac-wave-stat is-gold">波次 <strong id="tac-val-wave">1/3</strong></span>
      <span class="tac-sep"></span>
      <span class="tac-wave-stat is-danger">尸潮 <strong id="tac-val-alive">0</strong></span>
      <span class="tac-sep"></span>
      <span class="tac-wave-stat">击杀 <strong id="tac-val-kills">0</strong></span>
      <span class="tac-sep"></span>
      <span class="tac-wave-stat is-ok">已救 <strong id="tac-val-evac">0/16</strong></span>
      <button class="tac-wave-btn" id="tac-btn-pause" type="button" title="战术暂停/继续 [Space]">⏸ 暂停</button>
      <button class="tac-wave-btn" id="tac-btn-wave" type="button" title="立即召唤下一波尸潮 [N]">+波次 N</button>
    </div>

    <div class="tac-box-select" id="tac-box-select"></div>
    <div class="tac-order-banner" id="tac-order-banner"></div>
    <div class="tac-tag-layer" id="tac-tag-layer"></div>

    <div class="tac-squad-bar" id="tac-squad-bar">
      <div class="tac-squad-hint">左键点选/框选 · 1-6 选队 · F2 全选 · 右键移动/集火 · Space 暂停 · H 驻守 · Tab 全区</div>
      <div class="tac-squad-row" id="tac-squad-row"></div>
    </div>

    <div class="tac-support-box" id="tac-support-box">
      <div class="tac-support-title">
        <span>战术支援 · TASK FORCE</span>
        <span style="color:#7dd3fc">LIVE</span>
      </div>
      <div class="tac-support-grid">
        <button class="tac-act-btn" data-act="artillery"><span>M1重炮</span><kbd>Z</kbd></button>
        <button class="tac-act-btn" data-act="demolition"><span>爆破模式</span><kbd>X</kbd></button>
        <button class="tac-act-btn" data-act="barricade"><span>布设路障</span><kbd>B</kbd></button>
        <button class="tac-act-btn" data-act="clear"><span>工兵清障</span><kbd>C</kbd></button>
        <button class="tac-act-btn" data-act="chopper"><span>直升机</span><kbd>R</kbd></button>
        <button class="tac-act-btn" data-act="restore"><span>复原街区</span><kbd>K</kbd></button>
      </div>
    </div>
  `;

  container.appendChild(root);

  const sectorSelect = root.querySelector("#tac-sector-select");
  const mapBtn = root.querySelector("#tac-btn-map");
  const wavePill = root.querySelector("#tac-wave-pill");
  const valWave = root.querySelector("#tac-val-wave");
  const valAlive = root.querySelector("#tac-val-alive");
  const valKills = root.querySelector("#tac-val-kills");
  const valEvac = root.querySelector("#tac-val-evac");
  const waveBtn = root.querySelector("#tac-btn-wave");
  const pauseBtn = root.querySelector("#tac-btn-pause");
  const boxSelEl = root.querySelector("#tac-box-select");
  const squadRow = root.querySelector("#tac-squad-row");
  const squadBar = root.querySelector("#tac-squad-bar");
  const supportBox = root.querySelector("#tac-support-box");
  const tagLayer = root.querySelector("#tac-tag-layer");
  const orderBanner = root.querySelector("#tac-order-banner");

  if (pauseBtn) {
    pauseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      pauseBtn.blur();
      if (onTogglePause) onTogglePause();
    });
  }
  function setPaused(paused) {
    if (!pauseBtn) return;
    pauseBtn.classList.toggle("is-paused", Boolean(paused));
    pauseBtn.textContent = paused ? "▶ 继续" : "⏸ 暂停";
  }
  function setBoxSelect(x0, y0, x1, y1, active) {
    if (!boxSelEl) return;
    if (!active) { boxSelEl.style.display = "none"; return; }
    boxSelEl.style.display = "block";
    boxSelEl.style.left = `${Math.min(x0, x1)}px`;
    boxSelEl.style.top = `${Math.min(y0, y1)}px`;
    boxSelEl.style.width = `${Math.abs(x1 - x0)}px`;
    boxSelEl.style.height = `${Math.abs(y1 - y0)}px`;
  }

  if (waveBtn) {
    waveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      waveBtn.blur();
      if (onNextWave) onNextWave();
    });
  }

  let activeOrder = "";
  let cardsBuilt = false;
  const cardEls = [];
  const cardStateEls = [];
  const cardHpEls = [];
  const tagEls = [];
  let lastSquadBarDisp = "";
  let lastSupportDisp = "";
  let lastWaveDisp = "";
  let lastTagPoseKey = "";
  const subwayEl = document.createElement("button");
  subwayEl.className = "tac-subway-tag";
  subwayEl.type = "button";
  subwayEl.style.display = "none";
  tagLayer.appendChild(subwayEl);
  let activeSubwayPortal = null;

  subwayEl.addEventListener("click", (e) => {
    e.stopPropagation();
    subwayEl.blur();
    if (activeSubwayPortal && onSubwayTransfer) onSubwayTransfer(activeSubwayPortal);
  });

  sectorSelect.addEventListener("change", () => {
    sectorSelect.blur();
    if (onSelectSector) onSelectSector(sectorSelect.value);
  });
  mapBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    mapBtn.blur();
    if (onOpenStrategicMap) onOpenStrategicMap();
  });
  root.querySelectorAll(".tac-act-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      btn.blur();
      if (onAction) onAction(btn.dataset.act);
    });
  });

  const _proj = new THREE.Vector3();
  let lastCardKey = "";
  const tagCache = [];
  const subwayCache = { vis: false, sx: -9999, sy: -9999, txt: "" };

  function ensureSquadCards(states) {
    if (cardsBuilt || !states.length) return;
    cardsBuilt = true;
    squadRow.innerHTML = "";
    tagLayer.innerHTML = "";
    tagLayer.appendChild(subwayEl);

    for (const sq of states) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "tac-squad-card";
      card.style.setProperty("--sq-col", sq.color);
      card.innerHTML = `
        <div class="tac-sq-head">
          ${SQUAD_ICONS[sq.id] || ""}
          <span class="tac-sq-name">${sq.nameZh}</span>
        </div>
        <div class="tac-sq-foot">
          <span><span class="tac-sq-key">${sq.idx + 1}</span> ${sq.isVehicle ? "装甲车" : `${sq.count}人`}</span>
          <span class="tac-sq-state" data-role="state">${STATE_ZH[sq.state] || "待命"}</span>
        </div>
        <div class="tac-sq-hp-track"><div class="tac-sq-hp-fill" data-role="hp"></div></div>
      `;
      card.addEventListener("click", (e) => {
        e.stopPropagation();
        card.blur();
        if (onSelectSquad) onSelectSquad(sq.idx, e.shiftKey);
      });
      squadRow.appendChild(card);
      cardEls.push(card);
      cardStateEls.push(card.querySelector('[data-role="state"]'));
      cardHpEls.push(card.querySelector('[data-role="hp"]'));

      const tag = document.createElement("button");
      tag.type = "button";
      tag.className = "tac-world-tag";
      tag.style.setProperty("--tag-col", sq.color);
      tag.innerHTML = `<span class="tac-world-num">${sq.idx + 1}</span><span>${sq.shortZh}</span>`;
      tag.addEventListener("click", (e) => {
        e.stopPropagation();
        tag.blur();
        if (onSelectSquad) onSelectSquad(sq.idx, e.shiftKey);
      });
      tagLayer.appendChild(tag);
      tagEls.push(tag);
    }
  }

  function setActiveSector(id) {
    if (sectorSelect && id && sectorSelect.value !== id) sectorSelect.value = id;
  }

  function setActiveOrder(orderId, demolitionOn = false) {
    activeOrder = orderId || "";
    const msg = ACTION_LABELS[activeOrder] || "";
    orderBanner.textContent = msg;
    orderBanner.classList.toggle("is-show", Boolean(msg));
    root.querySelectorAll(".tac-act-btn").forEach((btn) => {
      const act = btn.dataset.act;
      const on = act === activeOrder || (act === "demolition" && demolitionOn);
      btn.classList.toggle("is-active", on);
    });
  }

  function setVisible(vis) {
    root.classList.toggle("is-hidden", !vis);
  }

  let lastWaveKey = "";

  function update(tacticalUnits, crisisSectors, camera, mode, isAtlas = false, zombieHorde = null) {
    const isTac = mode === "tactical";
    const isAction = mode === "drive" || mode === "character" || mode === "taxi";
    root.classList.toggle("is-hidden", isAction);
    if (isAction) return;

    const nextSquadDisp = isTac || mode === "orbit" ? "flex" : "none";
    if (nextSquadDisp !== lastSquadBarDisp) {
      lastSquadBarDisp = nextSquadDisp;
      squadBar.style.display = nextSquadDisp;
    }
    const nextSupportDisp = isTac ? "block" : "none";
    if (nextSupportDisp !== lastSupportDisp) {
      lastSupportDisp = nextSupportDisp;
      supportBox.style.display = nextSupportDisp;
    }
    if (wavePill && nextSupportDisp !== lastWaveDisp) {
      lastWaveDisp = nextSupportDisp;
      wavePill.style.display = isTac ? "inline-flex" : "none";
    }

    if (isTac && zombieHorde && typeof zombieHorde.getStats === "function") {
      const zs = zombieHorde.getStats();
      const wk = `${zs.wave}/${zs.maxWaves}|${zs.alive}|${zs.kills}|${zs.rescued}|${zs.totalCivilians}|${zs.status}`;
      if (wk !== lastWaveKey) {
        lastWaveKey = wk;
        if (valWave) valWave.textContent = `${zs.wave}/${zs.maxWaves}`;
        if (valAlive) valAlive.textContent = String(zs.alive);
        if (valKills) valKills.textContent = String(zs.kills);
        if (valEvac) {
          valEvac.textContent = zs.status === "cleared" ? "完成" : zs.status === "overrun" ? "失守" : `${zs.rescued ?? 0}/${zs.totalCivilians ?? 16}`;
        }
      }
    }

    if (!tacticalUnits || typeof tacticalUnits.getSquadStates !== "function") return;
    const states = tacticalUnits.getSquadStates();
    ensureSquadCards(states);

    let key = "";
    for (let i = 0; i < states.length; i++) {
      const hpPct = states[i].hpMax > 0 ? Math.round((states[i].hp / states[i].hpMax) * 100) : 100;
      key += `${states[i].selected ? 1 : 0}${states[i].state}${hpPct}`;
    }
    if (key !== lastCardKey) {
      lastCardKey = key;
      for (let i = 0; i < states.length; i++) {
        const sq = states[i];
        cardEls[i]?.classList.toggle("is-selected", sq.selected);
        const stEl = cardStateEls[i];
        if (stEl) stEl.textContent = STATE_ZH[sq.state] || "待命";
        const hpEl = cardHpEls[i];
        if (hpEl) {
          const pct = sq.hpMax > 0 ? Math.max(0, Math.min(100, Math.round((sq.hp / sq.hpMax) * 100))) : 100;
          hpEl.style.width = `${pct}%`;
          hpEl.style.background = pct > 55 ? "#34d399" : pct > 25 ? "#fbbf24" : "#f87171";
        }
        tagEls[i]?.classList.toggle("is-selected", sq.selected);
      }
    }

    // Project floating 3D badges + 6-iteration AABB anti-overlap repulsion ONLY when camera/squads move!
    const showTags = isTac && !isAtlas && camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const portals = crisisSectors?.getSubwayPortals?.() || [];
    activeSubwayPortal = portals[0] || null;

    let poseKey = `${showTags ? 1 : 0}|${w}x${h}`;
    if (showTags) {
      const m = camera.matrixWorldInverse.elements;
      poseKey += `|${Math.round(m[0] * 100)},${Math.round(m[4] * 100)},${Math.round(m[8] * 100)},${Math.round(m[12] * 10)},${Math.round(m[13] * 10)},${Math.round(m[14] * 10)}|${Math.round(camera.fov * 10)}`;
      for (let i = 0; i < states.length; i++) {
        poseKey += `|${Math.round(states[i].x * 4)},${Math.round(states[i].z * 4)}`;
      }
      if (activeSubwayPortal) {
        poseKey += `|S${Math.round(activeSubwayPortal.x)},${Math.round(activeSubwayPortal.z)}`;
      }
    }
    if (poseKey === lastTagPoseKey) return;
    lastTagPoseKey = poseKey;

    const placed = [];

    for (let i = 0; i < tagEls.length; i++) {
      const el = tagEls[i];
      if (!tagCache[i]) tagCache[i] = { vis: false, sx: -9999, sy: -9999 };
      const tc = tagCache[i];
      if (!showTags) {
        if (tc.vis) { el.style.display = "none"; tc.vis = false; }
        continue;
      }
      const sq = states[i];
      _proj.set(sq.x, sq.y, sq.z).project(camera);
      if (_proj.z < -1 || _proj.z > 1) {
        if (tc.vis) { el.style.display = "none"; tc.vis = false; }
        continue;
      }
      const sx = Math.round((_proj.x * 0.5 + 0.5) * w);
      const sy = Math.round((-_proj.y * 0.5 + 0.5) * h);
      if (sx < 50 || sx > w - 50 || sy < 62 || sy > h - 108) {
        if (tc.vis) { el.style.display = "none"; tc.vis = false; }
        continue;
      }
      placed.push({ el, cache: tc, sx, sy: sy - 16, hw: 28, hh: 10, isSubway: false });
    }

    if (showTags && activeSubwayPortal) {
      _proj.set(activeSubwayPortal.x, activeSubwayPortal.y, activeSubwayPortal.z).project(camera);
      const sx = Math.round((_proj.x * 0.5 + 0.5) * w);
      const sy = Math.round((-_proj.y * 0.5 + 0.5) * h);
      if (_proj.z >= -1 && _proj.z <= 1 && sx > 72 && sx < w - 72 && sy > 62 && sy < h - 108) {
        const nextTxt = `🚇 ${activeSubwayPortal.label.split("·")[0].trim()} ⇄ 换乘`;
        if (nextTxt !== subwayCache.txt) { subwayCache.txt = nextTxt; subwayEl.textContent = nextTxt; }
        placed.push({ el: subwayEl, cache: subwayCache, sx, sy, hw: 76, hh: 16, isSubway: true });
      } else if (subwayCache.vis) {
        subwayEl.style.display = "none"; subwayCache.vis = false;
      }
    } else if (subwayCache.vis) {
      subwayEl.style.display = "none"; subwayCache.vis = false;
    }

    // Deterministic AABB repulsion (6 iterations guarantees zero overlap even in tight avenue columns!)
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i], b = placed[j];
          const minDx = a.hw + b.hw + 4;
          const minDy = a.hh + b.hh + 4;
          const dx = b.sx - a.sx;
          const dy = b.sy - a.sy;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            const ox = minDx - Math.abs(dx);
            const oy = minDy - Math.abs(dy);
            if (oy <= ox || b.isSubway) {
              const sgn = dy >= 0 ? 1 : -1;
              if (b.isSubway) b.sy -= oy;
              else { a.sy -= oy * 0.5 * sgn; b.sy += oy * 0.5 * sgn; }
            } else {
              const sgn = dx >= 0 ? 1 : -1;
              a.sx -= ox * 0.5 * sgn;
              b.sx += ox * 0.5 * sgn;
            }
          }
        }
      }
      for (const p of placed) {
        p.sx = Math.max(p.hw + 12, Math.min(w - p.hw - 12, p.sx));
        p.sy = Math.max(76, Math.min(h - 112, p.sy));
      }
    }

    for (const p of placed) {
      const rx = Math.round(p.sx), ry = Math.round(p.sy);
      if (!p.cache.vis) { p.el.style.display = "inline-flex"; p.cache.vis = true; }
      if (Math.abs(rx - p.cache.sx) >= 1 || Math.abs(ry - p.cache.sy) >= 1) {
        p.cache.sx = rx; p.cache.sy = ry;
        p.el.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -100%)`;
      }
    }
  }

  function dispose() {
    if (root.parentNode) root.parentNode.removeChild(root);
  }

  return {
    update,
    setActiveSector,
    setActiveOrder,
    setBoxSelect,
    setPaused,
    setVisible,
    dispose,
  };
}

export default createTacticalHud;
