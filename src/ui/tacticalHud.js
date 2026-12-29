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

/* ---- Floating 3D-Projected Squad & Subway Badges ---- */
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
  gap: 5px;
  padding: 2px 7px 2px 3px;
  border-radius: 5px;
  background: rgba(9, 17, 29, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.25);
  color: #f8fafc;
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.46);
  cursor: pointer;
  pointer-events: auto;
  will-change: transform;
}

.tac-world-tag.is-selected {
  border-color: var(--tag-col, #f5be48);
  box-shadow: 0 0 0 1px var(--tag-col, #f5be48), 0 6px 16px rgba(0, 0, 0, 0.56);
}

.tac-world-num {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--tag-col, #f5be48);
  color: #07101c;
  font-family: Consolas, monospace;
  font-size: 10px;
  font-weight: 900;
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
  m2_bradley: `<svg class="tac-sq-ico" viewBox="0 0 28 16" fill="none"><rect x="3" y="8.5" width="20" height="5.5" rx="2" fill="#68714f"/><rect x="8" y="4" width="9" height="4.5" rx="1" fill="#84cc16"/><rect x="16" y="5.5" width="8" height="1.8" rx="0.5" fill="#d9f99d"/></svg>`,
};

const STATE_ZH = {
  standby: "待命",
  moving: "机动",
  firing: "炮击",
  blocked: "受阻",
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
} = {}) {
  if (typeof document === "undefined" || !container) {
    return {
      update() {},
      setActiveSector() {},
      setActiveOrder() {},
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

    <div class="tac-order-banner" id="tac-order-banner"></div>
    <div class="tac-tag-layer" id="tac-tag-layer"></div>

    <div class="tac-squad-bar" id="tac-squad-bar">
      <div class="tac-squad-hint">1-5 选队 · 右键拖动旋转 · 右键点街道机动 · Tab 全区总览 · G/V 单兵/载具</div>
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
  const squadRow = root.querySelector("#tac-squad-row");
  const squadBar = root.querySelector("#tac-squad-bar");
  const supportBox = root.querySelector("#tac-support-box");
  const tagLayer = root.querySelector("#tac-tag-layer");
  const orderBanner = root.querySelector("#tac-order-banner");

  let activeOrder = "";
  let cardsBuilt = false;
  const cardEls = [];
  const tagEls = [];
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
      `;
      card.addEventListener("click", (e) => {
        e.stopPropagation();
        card.blur();
        if (onSelectSquad) onSelectSquad(sq.idx, e.shiftKey);
      });
      squadRow.appendChild(card);
      cardEls.push(card);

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

  function update(tacticalUnits, crisisSectors, camera, mode, isAtlas = false) {
    const isTac = mode === "tactical";
    const isAction = mode === "drive" || mode === "character" || mode === "taxi";
    root.classList.toggle("is-hidden", isAction);
    if (isAction) return;

    squadBar.style.display = isTac || mode === "orbit" ? "flex" : "none";
    supportBox.style.display = isTac ? "block" : "none";

    if (!tacticalUnits || typeof tacticalUnits.getSquadStates !== "function") return;
    const states = tacticalUnits.getSquadStates();
    ensureSquadCards(states);

    let key = "";
    for (let i = 0; i < states.length; i++) {
      key += `${states[i].selected ? 1 : 0}${states[i].state}`;
    }
    if (key !== lastCardKey) {
      lastCardKey = key;
      for (let i = 0; i < states.length; i++) {
        const sq = states[i];
        cardEls[i]?.classList.toggle("is-selected", sq.selected);
        const stEl = cardEls[i]?.querySelector('[data-role="state"]');
        if (stEl) stEl.textContent = STATE_ZH[sq.state] || "待命";
        tagEls[i]?.classList.toggle("is-selected", sq.selected);
      }
    }

    // Project floating 3D badges cleanly in tactical mode (zero layout thrash via cached rounded px!)
    const showTags = isTac && !isAtlas && camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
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
      if (sx < 40 || sx > w - 40 || sy < 50 || sy > h - 90) {
        if (tc.vis) { el.style.display = "none"; tc.vis = false; }
        continue;
      }
      if (!tc.vis) { el.style.display = "inline-flex"; tc.vis = true; }
      if (Math.abs(sx - tc.sx) >= 1 || Math.abs(sy - tc.sy) >= 1) {
        tc.sx = sx; tc.sy = sy;
        el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      }
    }

    // Subway fast-travel portal badge (cached rounded px!)
    const portals = crisisSectors?.getSubwayPortals?.() || [];
    activeSubwayPortal = portals[0] || null;
    if (showTags && activeSubwayPortal) {
      _proj.set(activeSubwayPortal.x, activeSubwayPortal.y, activeSubwayPortal.z).project(camera);
      const sx = Math.round((_proj.x * 0.5 + 0.5) * w);
      const sy = Math.round((-_proj.y * 0.5 + 0.5) * h);
      if (_proj.z >= -1 && _proj.z <= 1 && sx > 60 && sx < w - 60 && sy > 60 && sy < h - 90) {
        const nextTxt = `🚇 ${activeSubwayPortal.label.split("·")[0].trim()} ⇄ 换乘`;
        if (nextTxt !== subwayCache.txt) { subwayCache.txt = nextTxt; subwayEl.textContent = nextTxt; }
        if (!subwayCache.vis) { subwayEl.style.display = "inline-flex"; subwayCache.vis = true; }
        if (Math.abs(sx - subwayCache.sx) >= 1 || Math.abs(sy - subwayCache.sy) >= 1) {
          subwayCache.sx = sx; subwayCache.sy = sy;
          subwayEl.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
        }
      } else if (subwayCache.vis) {
        subwayEl.style.display = "none"; subwayCache.vis = false;
      }
    } else if (subwayCache.vis) {
      subwayEl.style.display = "none"; subwayCache.vis = false;
    }
  }

  function dispose() {
    if (root.parentNode) root.parentNode.removeChild(root);
  }

  return {
    update,
    setActiveSector,
    setActiveOrder,
    setVisible,
    dispose,
  };
}

export default createTacticalHud;
