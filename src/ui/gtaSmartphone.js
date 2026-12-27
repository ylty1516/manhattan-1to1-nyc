/**
 * Sleek GTA-5 Interactive NYC iFruit Smartphone (`P` / `↑` key)
 * ----------------------------------------------------------------------------
 * Glassmorphic modern NYC smartphone sliding up in bottom-right (280x470px).
 *
 * CRITICAL UI INVARIANT (AGENTS.md):
 *  - When closed: strictly `visibility: hidden; pointer-events: none` so `#city-canvas`
 *    receives 100% of clicks!
 *  - When open: ONLY the 280x470 phone frame receives pointer events — NEVER a fullscreen
 *    backdrop blocking canvas interaction!
 *
 * 5 Interactive Apps (instant 1-click bottom tabs, bilingual Chinese/English GTA-5 UI):
 *  1. 🎁 商城 (Shop)        — Quick $500 Ammo Refill, Mystery Supply Crates (开箱), Permanent Cash Upgrades
 *  2. 📋 差事 (Jobs)        — 5 playable Manhattan missions (Accept / Cancel / Teleport-near)
 *  3. 🏢 资产 (Dynasty 8)   — 5 buyable NYC properties (Buy / Fast-Travel Safehouse / live 30s timer)
 *  4. 🚗 车库 (Mechanic)    — Deliver any of the 6 Tripo vehicles onto street (Free if own property or VIP Garage, $1,500 else)
 *  5. 🔫 军火 (Ammu-Nation) — Full Ammo+Armor ($2,000), Clear Wanted Bribe ($5,000), Restore Buildings (Free)
 */

import {
  MISSIONS_CATALOG,
  PROPERTIES_CATALOG,
  VEHICLE_DELIVERY_CATALOG,
  SHOP_UPGRADES,
  SUPPLY_CRATES,
  DELIVERY_FEE,
  AMMO_ARMOR_COST,
  QUICK_AMMO_COST,
  BRIBE_COST,
} from "../world/gtaGameplay.js";

const STYLE_ID = "nyc-gta-smartphone-styles";

export const SMARTPHONE_CSS = /* css */ `
body.ui-hidden .gta-phone-shell {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

.gta-phone-shell {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 46;
  width: 280px;
  height: 470px;
  border-radius: 30px;
  padding: 7px;
  background: linear-gradient(155deg, rgba(255, 255, 255, 0.28) 0%, rgba(110, 152, 210, 0.16) 45%, rgba(8, 12, 22, 0.88) 100%);
  box-shadow:
    0 24px 60px rgba(2, 6, 16, 0.72),
    0 4px 16px rgba(0, 0, 0, 0.48),
    inset 0 1px 0 rgba(255, 255, 255, 0.34);
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  color: #f4f7fc;
  user-select: none;
  /* STRICT CLOSED INVARIANT: never blocks #city-canvas when closed */
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transform: translate3d(0, 44px, 0) scale(0.95);
  transition:
    opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    visibility 0.24s ease;
}

.gta-phone-shell.is-open {
  visibility: visible;
  opacity: 1;
  pointer-events: auto;
  transform: translate3d(0, 0, 0) scale(1);
}

.gta-phone-screen {
  width: 100%;
  height: 100%;
  border-radius: 24px;
  background:
    radial-gradient(circle at 20% 0%, rgba(56, 189, 248, 0.18) 0%, transparent 48%),
    radial-gradient(circle at 86% 100%, rgba(251, 191, 36, 0.14) 0%, transparent 52%),
    rgba(9, 14, 24, 0.92);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.14);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

/* ---------- iFruit Status Bar & Dynamic Island ---------- */
.gta-phone-statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px 6px;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10px;
  font-weight: 700;
  color: rgba(236, 244, 255, 0.9);
  position: relative;
  flex-shrink: 0;
}

.gta-phone-island {
  position: absolute;
  left: 50%;
  top: 7px;
  transform: translateX(-50%);
  width: 68px;
  height: 14px;
  border-radius: 999px;
  background: #04070e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 6px;
}

.gta-phone-camdot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: radial-gradient(circle, #38bdf8 0%, #0f172a 75%);
}

.gta-phone-carrier {
  letter-spacing: 0.04em;
  color: #7dd3fc;
}

.gta-phone-status-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* ---------- App Header + Live Cash Strip ---------- */
.gta-phone-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  flex-shrink: 0;
}

.gta-phone-app-title {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.gta-phone-app-title strong {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: #ffffff;
  white-space: nowrap;
}

.gta-phone-app-title span {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(168, 192, 224, 0.78);
  white-space: nowrap;
}

.gta-phone-header-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.gta-phone-cash {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.18);
  border: 1px solid rgba(52, 211, 153, 0.48);
  color: #6ee7b7;
  white-space: nowrap;
}

.gta-phone-close {
  appearance: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.gta-phone-close:hover {
  background: rgba(244, 63, 94, 0.42);
  border-color: rgba(251, 113, 133, 0.72);
  color: #ffffff;
}

/* ---------- Inline Phone Feedback Toast ---------- */
.gta-phone-feedback {
  position: absolute;
  left: 10px;
  right: 10px;
  top: 72px;
  z-index: 6;
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(12, 20, 34, 0.96);
  border: 1px solid rgba(52, 211, 153, 0.65);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
  font-size: 11px;
  font-weight: 700;
  color: #d1fae5;
  text-align: center;
  opacity: 0;
  pointer-events: none;
  transform: translate3d(0, -6px, 0);
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.gta-phone-feedback.is-show {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}

.gta-phone-feedback.is-warn {
  border-color: rgba(251, 191, 36, 0.72);
  color: #fef3c7;
}

.gta-phone-feedback.is-info {
  border-color: rgba(56, 189, 248, 0.68);
  color: #e0f2fe;
}

/* ---------- Scrollable App Body ---------- */
.gta-phone-body {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 8px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 184, 226, 0.34) transparent;
}

.gta-phone-body::-webkit-scrollbar {
  width: 4px;
}

.gta-phone-body::-webkit-scrollbar-thumb {
  background: rgba(148, 184, 226, 0.32);
  border-radius: 999px;
}

/* ---------- Summary Banner Strip ---------- */
.gta-phone-banner {
  padding: 7px 9px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.11);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
  color: rgba(226, 236, 248, 0.9);
}

.gta-phone-banner.is-perk {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.42);
  color: #a7f3d0;
}

.gta-phone-banner strong {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  color: #ffffff;
}

/* ---------- App Cards ---------- */
.gta-phone-card {
  border-radius: 11px;
  padding: 8px 9px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.10);
  display: flex;
  flex-direction: column;
  gap: 5px;
  position: relative;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.gta-phone-card:hover {
  background: rgba(255, 255, 255, 0.085);
  border-color: rgba(148, 210, 255, 0.28);
}

.gta-phone-card.is-active {
  background: rgba(251, 191, 36, 0.12);
  border-color: rgba(251, 191, 36, 0.62);
}

.gta-phone-card.is-owned {
  background: rgba(16, 185, 129, 0.10);
  border-color: rgba(52, 211, 153, 0.44);
}

.gta-phone-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}

.gta-phone-card-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.25;
}

.gta-phone-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.gta-phone-payout {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #4ade80;
  white-space: nowrap;
  flex-shrink: 0;
}

.gta-phone-payout.is-price {
  color: #fbbf24;
}

.gta-phone-card-sub {
  font-size: 10px;
  color: rgba(176, 198, 226, 0.84);
  line-height: 1.32;
}

.gta-phone-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 9.5px;
  color: rgba(166, 192, 222, 0.8);
}

.gta-phone-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.03em;
  background: rgba(255, 255, 255, 0.09);
  color: #dce9f8;
  white-space: nowrap;
}

.gta-phone-tag.is-done {
  background: rgba(16, 185, 129, 0.22);
  color: #6ee7b7;
}

.gta-phone-tag.is-live {
  background: rgba(251, 191, 36, 0.26);
  color: #fde68a;
}

.gta-phone-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
}

.gta-phone-btn {
  appearance: none;
  flex: 1 1 auto;
  height: 25px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.08);
  color: #f1f5f9;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
}

.gta-phone-btn:hover {
  background: rgba(56, 189, 248, 0.24);
  border-color: rgba(125, 211, 252, 0.62);
  color: #ffffff;
}

.gta-phone-btn:active {
  transform: scale(0.97);
}

.gta-phone-btn:focus {
  outline: none;
}

.gta-phone-btn.is-primary {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.44), rgba(5, 150, 105, 0.56));
  border-color: rgba(110, 231, 183, 0.62);
  color: #ecfdf5;
}

.gta-phone-btn.is-primary:hover {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.68), rgba(5, 150, 105, 0.78));
  border-color: rgba(167, 243, 208, 0.9);
}

.gta-phone-btn.is-gold {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.44), rgba(217, 119, 6, 0.56));
  border-color: rgba(253, 224, 71, 0.62);
  color: #fefce8;
}

.gta-phone-btn.is-gold:hover {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.68), rgba(217, 119, 6, 0.78));
}

.gta-phone-btn.is-danger {
  background: rgba(244, 63, 94, 0.22);
  border-color: rgba(251, 113, 133, 0.56);
  color: #ffe4e6;
}

.gta-phone-btn.is-danger:hover {
  background: rgba(244, 63, 94, 0.44);
}

.gta-phone-btn.is-muted {
  opacity: 0.56;
}

.gta-phone-btn.is-compact {
  flex: 0 0 auto;
  padding: 0 8px;
}

/* ---------- Shop Section Headers & Crate Hero Cards ---------- */
.gta-phone-section-hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 2px 0;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(253, 224, 71, 0.88);
}

.gta-phone-card.is-ammo-hero {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.16) 0%, rgba(16, 185, 129, 0.12) 100%);
  border-color: rgba(251, 191, 36, 0.56);
}

.gta-phone-card.is-crate-gold {
  background: linear-gradient(145deg, rgba(245, 158, 11, 0.18) 0%, rgba(28, 22, 10, 0.72) 100%);
  border-color: rgba(250, 204, 21, 0.56);
}

.gta-phone-card.is-crate-street {
  background: linear-gradient(145deg, rgba(56, 189, 248, 0.15) 0%, rgba(12, 22, 38, 0.70) 100%);
  border-color: rgba(56, 189, 248, 0.46);
}

.gta-phone-btn.is-crate-btn {
  height: 28px;
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.56), rgba(217, 119, 6, 0.72));
  border-color: rgba(254, 240, 138, 0.84);
  color: #fffbeb;
  font-size: 11px;
  font-weight: 800;
  box-shadow: 0 4px 14px rgba(245, 158, 11, 0.26);
}

.gta-phone-btn.is-crate-btn:hover {
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.82), rgba(234, 88, 12, 0.86));
  border-color: #ffffff;
  color: #ffffff;
}

/* ---------- Bottom 5-App iFruit Dock ---------- */
.gta-phone-dock {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 3px;
  padding: 6px 6px 8px;
  background: rgba(5, 9, 17, 0.88);
  border-top: 1px solid rgba(255, 255, 255, 0.10);
  flex-shrink: 0;
}

.gta-phone-tab {
  appearance: none;
  height: 44px;
  padding: 0 2px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.04);
  color: rgba(186, 206, 232, 0.8);
  font-family: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.gta-phone-tab:hover {
  background: rgba(255, 255, 255, 0.10);
  color: #ffffff;
}

.gta-phone-tab:focus {
  outline: none;
}

.gta-phone-tab.is-active {
  background: rgba(56, 189, 248, 0.20);
  border-color: rgba(125, 211, 252, 0.58);
  color: #ffffff;
}

.gta-phone-tab[data-tab="shop"].is-active {
  background: rgba(250, 204, 21, 0.22);
  border-color: rgba(253, 224, 71, 0.72);
  color: #fef08a;
}

.gta-phone-tab-ico {
  font-size: 14px;
  line-height: 1;
}

.gta-phone-tab-lbl {
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}
`;

const APP_TABS = Object.freeze([
  { id: "shop", icon: "🎁", label: "商城", title: "曼哈顿商城 · 开箱", sub: "SHOP & SUPPLY CRATES" },
  { id: "jobs", icon: "📋", label: "差事", title: "NYC 差事任务", sub: "MANHATTAN JOBS" },
  { id: "dynasty8", icon: "🏢", label: "资产", title: "Dynasty 8 地产", sub: "NYC REAL ESTATE" },
  { id: "mechanic", icon: "🚗", label: "车库", title: "极速车库派送", sub: "TRIPO MECHANIC" },
  { id: "ammu", icon: "🔫", label: "军火", title: "军火与地下服务", sub: "AMMU-NATION NYC" },
]);

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = SMARTPHONE_CSS;
  document.head.appendChild(style);
}

function fmtMoney(n) {
  return `$${Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US")}`;
}

function fmtClock(hour) {
  const h = Number.isFinite(hour) ? hour : 16.75;
  const mins = Math.round((((h % 24) + 24) % 24) * 60);
  const hh = Math.floor(mins / 60) % 24;
  const mm = mins % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Creates the GTA-5 Interactive NYC Smartphone UI.
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {Object} [options.gameplay] Optional `createGtaGameplay()` instance
 * @param {Array} [options.vehicles] Optional custom 6-car catalog
 * @param {boolean} [options.bindKeys=false] Attach standalone P / ArrowUp / Escape handler
 * @param {(isOpen:boolean) => void} [options.onOpenChange]
 * @param {(missionId:string, result?:Object) => void} [options.onStartMission]
 * @param {() => void} [options.onCancelMission]
 * @param {(target:{x:number,z:number,lat:number,lon:number,label:string,type:string,id:string}) => void} [options.onTeleportTo]
 * @param {(propertyId:string, result?:Object) => void} [options.onBuyProperty]
 * @param {(vehicleId:string, result?:Object) => void} [options.onDeliverVehicle]
 * @param {() => void} [options.onQuickAmmoRefill]
 * @param {(upgradeId:string, result?:Object) => void} [options.onBuyUpgrade]
 * @param {(crateId:string, result?:Object) => void} [options.onOpenCrate]
 * @param {() => void} [options.onRefillAmmoArmor]
 * @param {() => void} [options.onBribePolice]
 * @param {() => void} [options.onRestoreBuildings]
 */
export function createGtaSmartphone(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);
  const gameplay = options.gameplay || null;
  const missions = gameplay ? gameplay.getMissionsCatalog() : MISSIONS_CATALOG;
  const properties = gameplay ? gameplay.getPropertiesCatalog() : PROPERTIES_CATALOG;
  const upgrades =
    gameplay && typeof gameplay.getShopUpgradesCatalog === "function"
      ? gameplay.getShopUpgradesCatalog()
      : SHOP_UPGRADES;
  const crates =
    gameplay && typeof gameplay.getSupplyCratesCatalog === "function"
      ? gameplay.getSupplyCratesCatalog()
      : SUPPLY_CRATES;
  const vehicles = Array.isArray(options.vehicles) && options.vehicles.length
    ? options.vehicles
    : gameplay
      ? gameplay.getVehicleDeliveryCatalog()
      : VEHICLE_DELIVERY_CATALOG;

  const callbacks = {
    onOpenChange: typeof options.onOpenChange === "function" ? options.onOpenChange : null,
    onStartMission: typeof options.onStartMission === "function" ? options.onStartMission : null,
    onCancelMission: typeof options.onCancelMission === "function" ? options.onCancelMission : null,
    onTeleportTo: typeof options.onTeleportTo === "function" ? options.onTeleportTo : null,
    onBuyProperty: typeof options.onBuyProperty === "function" ? options.onBuyProperty : null,
    onDeliverVehicle: typeof options.onDeliverVehicle === "function" ? options.onDeliverVehicle : null,
    onQuickAmmoRefill: typeof options.onQuickAmmoRefill === "function" ? options.onQuickAmmoRefill : null,
    onBuyUpgrade: typeof options.onBuyUpgrade === "function" ? options.onBuyUpgrade : null,
    onOpenCrate: typeof options.onOpenCrate === "function" ? options.onOpenCrate : null,
    onRefillAmmoArmor: typeof options.onRefillAmmoArmor === "function" ? options.onRefillAmmoArmor : null,
    onBribePolice: typeof options.onBribePolice === "function" ? options.onBribePolice : null,
    onRestoreBuildings: typeof options.onRestoreBuildings === "function" ? options.onRestoreBuildings : null,
  };

  let opened = false;
  let activeTab = "jobs";
  let currentHour = 16.75;
  let lastState = gameplay
    ? gameplay.getState()
    : {
        cash: 25000,
        wantedStars: 0,
        activeMission: null,
        ownedProperties: [],
        ownedUpgrades: [],
        discountVoucher: false,
        cratesOpened: 0,
        totalIncomePerCycle: 0,
        incomeCountdownSec: 30,
        completedMissions: [],
      };

  let shellEl = null;
  let clockEl = null;
  let appTitleEl = null;
  let appSubEl = null;
  let cashEl = null;
  let feedbackEl = null;
  let bodyEl = null;
  let tabEls = new Map();
  let feedbackTimer = null;
  let lastRenderSig = "";
  let unsubscribeGameplay = null;

  function showFeedback(text, tone = "ok") {
    if (!feedbackEl) return;
    feedbackEl.textContent = text;
    feedbackEl.className = `gta-phone-feedback is-show${tone === "warn" ? " is-warn" : tone === "info" ? " is-info" : ""}`;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      if (feedbackEl) feedbackEl.classList.remove("is-show");
      feedbackTimer = null;
    }, 2200);
  }

  function renderShopTab(state) {
    const cash = state.cash || 0;
    const ownedUpgSet = new Set(state.ownedUpgrades || []);
    const hasVoucher = Boolean(state.discountVoucher);
    const emergencyAmmo = cash < QUICK_AMMO_COST;
    const cratesOpened = state.cratesOpened || 0;

    let html = `
      <div class="gta-phone-card is-ammo-hero">
        <div class="gta-phone-card-top">
          <div class="gta-phone-card-title"><span>⚡</span><span>一键满弹药补给</span></div>
          <span class="gta-phone-payout${emergencyAmmo ? "" : " is-price"}">${
            emergencyAmmo ? "$0 应急免费" : fmtMoney(QUICK_AMMO_COST)
          }</span>
        </div>
        <div class="gta-phone-card-sub">瞬间补满手枪 / 步枪 / 霰弹 / RPG-7 / C4 全武器弹药（快捷键 K 随时补弹）。</div>
        <div class="gta-phone-actions">
          <button type="button" class="gta-phone-btn is-primary" data-act="quick-ammo">
            🔫 一键满弹药补给 (${emergencyAmmo ? "免费 · K" : `${fmtMoney(QUICK_AMMO_COST)} · K`})
          </button>
        </div>
      </div>
    `;

    if (hasVoucher) {
      html += `
        <div class="gta-phone-banner is-perk">
          <span>🎟️ 5 折优惠券生效中</span>
          <strong>下次半价</strong>
        </div>
      `;
    }

    html += `
      <div class="gta-phone-section-hdr">
        <span>🎁 神秘补给箱开箱</span>
        <span>已开 ${cratesOpened} 箱</span>
      </div>
    `;

    for (let i = 0; i < crates.length; i++) {
      const c = crates[i];
      const effPrice = hasVoucher ? Math.round(c.price * 0.5) : c.price;
      const canAfford = cash >= effPrice;
      const cardCls = c.id === "crate_blackgold" ? "is-crate-gold" : "is-crate-street";
      html += `
        <div class="gta-phone-card ${cardCls}">
          <div class="gta-phone-card-top">
            <div class="gta-phone-card-title">
              <span>${c.icon}</span>
              <span>${c.name}</span>
            </div>
            <span class="gta-phone-payout is-price">${
              hasVoucher ? `${fmtMoney(effPrice)} (5折)` : fmtMoney(c.price)
            }</span>
          </div>
          <div class="gta-phone-card-sub">${c.description}</div>
          <div class="gta-phone-actions">
            <button type="button" class="gta-phone-btn is-crate-btn${canAfford ? "" : " is-muted"}" data-act="open-crate" data-id="${c.id}">
              ${c.icon} 开启补给箱 (${fmtMoney(effPrice)})
            </button>
          </div>
        </div>
      `;
    }

    html += `
      <div class="gta-phone-section-hdr">
        <span>⭐ 永久现金解锁升级</span>
        <span>${ownedUpgSet.size}/${upgrades.length}</span>
      </div>
    `;

    for (let i = 0; i < upgrades.length; i++) {
      const u = upgrades[i];
      const isOwned = ownedUpgSet.has(u.id);
      const effPrice = hasVoucher ? Math.round(u.price * 0.5) : u.price;
      const canAfford = cash >= effPrice;
      html += `
        <div class="gta-phone-card${isOwned ? " is-owned" : ""}">
          <div class="gta-phone-card-top">
            <div class="gta-phone-card-title">
              <span>${u.icon}</span>
              <span>${u.name}</span>
            </div>
            <span class="gta-phone-payout${isOwned ? "" : " is-price"}">${
              isOwned ? "已解锁" : hasVoucher ? `${fmtMoney(effPrice)} (5折)` : fmtMoney(u.price)
            }</span>
          </div>
          <div class="gta-phone-meta-row">
            <span>${u.badge}</span>
            ${
              isOwned
                ? `<span class="gta-phone-tag is-done">✓ 永久生效</span>`
                : `<span class="gta-phone-tag">永久升级</span>`
            }
          </div>
          <div class="gta-phone-card-sub">${u.description}</div>
          <div class="gta-phone-actions">
            ${
              isOwned
                ? `<button type="button" class="gta-phone-btn is-muted" disabled>✓ 已永久拥有</button>`
                : `<button type="button" class="gta-phone-btn is-gold${canAfford ? "" : " is-muted"}" data-act="buy-upgrade" data-id="${u.id}">💳 购买解锁 (${fmtMoney(effPrice)})</button>`
            }
          </div>
        </div>
      `;
    }

    return html;
  }

  function renderJobsTab(state) {
    const activeId = state.activeMission ? state.activeMission.id : "";
    const doneSet = new Set(state.completedMissions || []);
    let html = "";

    for (let i = 0; i < missions.length; i++) {
      const m = missions[i];
      const isActive = activeId === m.id;
      const isDone = doneSet.has(m.id);
      html += `
        <div class="gta-phone-card${isActive ? " is-active" : ""}">
          <div class="gta-phone-card-top">
            <div class="gta-phone-card-title">
              <span>${m.icon}</span>
              <span>${m.title}</span>
            </div>
            <span class="gta-phone-payout">+${fmtMoney(m.reward)}</span>
          </div>
          <div class="gta-phone-meta-row">
            <span>${m.districtZh}</span>
            ${
              isActive
                ? `<span class="gta-phone-tag is-live">进行中</span>`
                : isDone
                  ? `<span class="gta-phone-tag is-done">✓ 已完成</span>`
                  : `<span class="gta-phone-tag">${m.badge}</span>`
            }
          </div>
          <div class="gta-phone-card-sub">${m.description}</div>
          <div class="gta-phone-actions">
            ${
              isActive
                ? `<button type="button" class="gta-phone-btn is-danger" data-act="cancel-mission">✕ 取消任务</button>`
                : `<button type="button" class="gta-phone-btn is-primary" data-act="start-mission" data-id="${m.id}">▶ 接取差事</button>`
            }
            <button type="button" class="gta-phone-btn is-compact" data-act="tp-mission" data-id="${m.id}" title="传送到任务点附近">📍 传送</button>
          </div>
        </div>
      `;
    }
    return html;
  }

  function renderDynastyTab(state) {
    const ownedSet = new Set(state.ownedProperties || []);
    const income = state.totalIncomePerCycle || 0;
    const countdown = Math.max(0, Math.ceil(state.incomeCountdownSec || 30));
    const cash = state.cash || 0;

    let html = `
      <div class="gta-phone-banner${ownedSet.size > 0 ? " is-perk" : ""}">
        <span>已持房产 <strong>${ownedSet.size}/${properties.length}</strong></span>
        <span data-el="dynasty-countdown">${income > 0 ? `+${fmtMoney(income)} / ${countdown}s` : "每 30s 自动分红"}</span>
      </div>
    `;

    for (let i = 0; i < properties.length; i++) {
      const p = properties[i];
      const isOwned = ownedSet.has(p.id);
      const canAfford = cash >= p.price;
      html += `
        <div class="gta-phone-card${isOwned ? " is-owned" : ""}">
          <div class="gta-phone-card-top">
            <div class="gta-phone-card-title">
              <span>${p.icon}</span>
              <span>${p.name}</span>
            </div>
            <span class="gta-phone-payout${isOwned ? "" : " is-price"}">${
              isOwned ? `+${fmtMoney(p.incomePerCycle)}/30s` : fmtMoney(p.price)
            }</span>
          </div>
          <div class="gta-phone-meta-row">
            <span>${p.district}</span>
            ${
              isOwned
                ? `<span class="gta-phone-tag is-done">✓ 已拥有</span>`
                : `<span class="gta-phone-tag">+${fmtMoney(p.incomePerCycle)} / 30s</span>`
            }
          </div>
          <div class="gta-phone-actions">
            ${
              isOwned
                ? `<button type="button" class="gta-phone-btn is-primary" data-act="tp-property" data-id="${p.id}">🏠 传送安全屋</button>`
                : `<button type="button" class="gta-phone-btn is-gold${canAfford ? "" : " is-muted"}" data-act="buy-property" data-id="${p.id}">💳 购置资产 (${fmtMoney(p.price)})</button>`
            }
          </div>
        </div>
      `;
    }
    return html;
  }

  function renderMechanicTab(state) {
    const ownedCount = Array.isArray(state.ownedProperties) ? state.ownedProperties.length : 0;
    const hasVip = Array.isArray(state.ownedUpgrades) && state.ownedUpgrades.includes("vip_garage");
    const isFree = ownedCount > 0 || hasVip;
    const feeLabel = isFree ? "免费" : fmtMoney(DELIVERY_FEE);

    let html = `
      <div class="gta-phone-banner${isFree ? " is-perk" : ""}">
        <span>${
          hasVip
            ? "👑 VIP 车库特权：全车免费召唤+免费修车"
            : isFree
              ? "✨ 地产特权：极速免费送车"
              : `极速派送费 ${fmtMoney(DELIVERY_FEE)}`
        }</span>
        <strong>${isFree ? "FREE" : "购产/VIP免费"}</strong>
      </div>
    `;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      html += `
        <div class="gta-phone-card">
          <div class="gta-phone-card-top">
            <div class="gta-phone-card-title">
              <span class="gta-phone-dot" style="background:${v.accent || "#38bdf8"}"></span>
              <span>${v.nameZh || v.name}</span>
            </div>
            <span class="gta-phone-tag">${v.classLabel || "NYC"}</span>
          </div>
          <div class="gta-phone-meta-row">
            <span>${v.name}</span>
            <span class="gta-phone-payout">${feeLabel}</span>
          </div>
          <div class="gta-phone-actions">
            <button type="button" class="gta-phone-btn is-primary" data-act="deliver-vehicle" data-id="${v.id}">🚗 呼叫送车至身旁</button>
          </div>
        </div>
      `;
    }
    return html;
  }

  function renderAmmuTab(state) {
    const stars = state.wantedStars || 0;
    const cash = state.cash || 0;
    return `
      <div class="gta-phone-banner">
        <span>当前通缉等级</span>
        <strong>${stars > 0 ? "★".repeat(stars) + "☆".repeat(5 - stars) : "安全 (0★)"}</strong>
      </div>

      <div class="gta-phone-card">
        <div class="gta-phone-card-top">
          <div class="gta-phone-card-title"><span>🎒</span><span>满弹药 + 满护甲补给</span></div>
          <span class="gta-phone-payout is-price">${fmtMoney(AMMO_ARMOR_COST)}</span>
        </div>
        <div class="gta-phone-card-sub">立即补满全 6 把武器弹药（含 RPG-7 / C4）并恢复 100 HP + 100 护甲。</div>
        <div class="gta-phone-actions">
          <button type="button" class="gta-phone-btn is-gold${cash >= AMMO_ARMOR_COST ? "" : " is-muted"}" data-act="buy-ammo">🔫 立即补给 (${fmtMoney(AMMO_ARMOR_COST)})</button>
        </div>
      </div>

      <div class="gta-phone-card">
        <div class="gta-phone-card-top">
          <div class="gta-phone-card-title"><span>⭐</span><span>贿赂 NYPD 消除通缉</span></div>
          <span class="gta-phone-payout is-price">${fmtMoney(BRIBE_COST)}</span>
        </div>
        <div class="gta-phone-card-sub">立即清除全部 1★–5★ 警星，撤回所有正在追捕的 NYPD 警车。</div>
        <div class="gta-phone-actions">
          <button type="button" class="gta-phone-btn is-primary${stars > 0 && cash >= BRIBE_COST ? "" : " is-muted"}" data-act="bribe-police">
            ${stars > 0 ? `🛡 消除 ${stars}★ 通缉 (${fmtMoney(BRIBE_COST)})` : "当前无通缉"}
          </button>
        </div>
      </div>

      <div class="gta-phone-card">
        <div class="gta-phone-card-top">
          <div class="gta-phone-card-title"><span>🏗️</span><span>复原全部损毁建筑</span></div>
          <span class="gta-phone-payout">免费</span>
        </div>
        <div class="gta-phone-card-sub">一键修复曼哈顿所有被 RPG-7 / C4 / 车辆摧毁与坍塌的体素建筑。</div>
        <div class="gta-phone-actions">
          <button type="button" class="gta-phone-btn" data-act="restore-buildings">↺ 立即复原城市建筑</button>
        </div>
      </div>
    `;
  }

  function computeRenderSignature(state) {
    const am = state.activeMission;
    return [
      activeTab,
      Math.round(state.cash || 0),
      state.wantedStars || 0,
      am ? `${am.id}:${am.phase}` : "",
      (state.ownedProperties || []).join(","),
      (state.ownedUpgrades || []).join(","),
      state.discountVoucher ? 1 : 0,
      state.cratesOpened || 0,
      (state.completedMissions || []).join(","),
    ].join("|");
  }

  function renderBody(force = false) {
    if (!hasDom || !bodyEl) return;
    const state = lastState;
    const tabMeta = APP_TABS.find((t) => t.id === activeTab) || APP_TABS[0];

    if (appTitleEl) appTitleEl.textContent = tabMeta.title;
    if (appSubEl) appSubEl.textContent = tabMeta.sub;
    if (cashEl) cashEl.textContent = fmtMoney(state.cash);

    for (const [id, el] of tabEls) {
      el.classList.toggle("is-active", id === activeTab);
    }

    const sig = computeRenderSignature(state);
    if (!force && sig === lastRenderSig) {
      if (activeTab === "dynasty8") {
        const cdEl = bodyEl.querySelector('[data-el="dynasty-countdown"]');
        if (cdEl) {
          const inc = state.totalIncomePerCycle || 0;
          const cd = Math.max(0, Math.ceil(state.incomeCountdownSec || 30));
          const txt = inc > 0 ? `+${fmtMoney(inc)} / ${cd}s` : "每 30s 自动分红";
          if (cdEl.textContent !== txt) cdEl.textContent = txt;
        }
      }
      return;
    }
    lastRenderSig = sig;

    const prevScroll = bodyEl.scrollTop;
    if (activeTab === "shop") {
      bodyEl.innerHTML = renderShopTab(state);
    } else if (activeTab === "jobs") {
      bodyEl.innerHTML = renderJobsTab(state);
    } else if (activeTab === "dynasty8") {
      bodyEl.innerHTML = renderDynastyTab(state);
    } else if (activeTab === "mechanic") {
      bodyEl.innerHTML = renderMechanicTab(state);
    } else {
      bodyEl.innerHTML = renderAmmuTab(state);
    }
    bodyEl.scrollTop = prevScroll;
  }

  function handleAction(act, id) {
    if (act === "quick-ammo") {
      if (gameplay && typeof gameplay.quickRefillAmmo === "function") {
        const res = gameplay.quickRefillAmmo();
        lastState = gameplay.getState();
        if (res.ok) {
          if (!res.handledByGameplay && callbacks.onQuickAmmoRefill) {
            callbacks.onQuickAmmoRefill(res);
          } else if (!res.handledByGameplay && callbacks.onRefillAmmoArmor) {
            callbacks.onRefillAmmoArmor();
          }
          showFeedback(
            res.emergency ? "🎒 应急免费补弹完成！全武器满弹" : `🎒 已补满全武器弹药 (-${fmtMoney(res.cost)})`,
            "ok"
          );
        }
      } else if (callbacks.onQuickAmmoRefill) {
        callbacks.onQuickAmmoRefill();
        showFeedback("🎒 已补满全武器弹药！", "ok");
      } else if (callbacks.onRefillAmmoArmor) {
        callbacks.onRefillAmmoArmor();
        showFeedback("🎒 已补满全武器弹药！", "ok");
      }
      renderBody(true);
      return;
    }

    if (act === "buy-upgrade" && id) {
      if (gameplay && typeof gameplay.buyUpgrade === "function") {
        const res = gameplay.buyUpgrade(id);
        lastState = gameplay.getState();
        if (callbacks.onBuyUpgrade) callbacks.onBuyUpgrade(id, res);
        if (res.ok) {
          showFeedback(`✨ 已永久解锁：${res.upgrade.name}`, "ok");
        } else if (res.reason === "insufficient_funds") {
          showFeedback(`资金不足，还差 ${fmtMoney(res.needed)}`, "warn");
        } else if (res.reason === "already_owned") {
          showFeedback("该永久升级已解锁", "info");
        }
      } else if (callbacks.onBuyUpgrade) {
        callbacks.onBuyUpgrade(id);
      }
      renderBody(true);
      return;
    }

    if (act === "open-crate" && id) {
      if (gameplay && typeof gameplay.openSupplyCrate === "function") {
        const res = gameplay.openSupplyCrate(id);
        lastState = gameplay.getState();
        if (callbacks.onOpenCrate) callbacks.onOpenCrate(id, res);
        if (res && res.ok) {
          // Close phone immediately without reward-spoiler toast so the centered CS:GO roulette modal owns the spotlight
          setOpen(false);
          return;
        }
        if (res && res.reason === "insufficient_funds") {
          showFeedback(`资金不足，开箱还差 ${fmtMoney(res.needed)}`, "warn");
        }
      } else if (callbacks.onOpenCrate) {
        callbacks.onOpenCrate(id);
      }
      renderBody(true);
      return;
    }
    if (act === "start-mission" && id) {
      let res = null;
      if (gameplay) res = gameplay.startMission(id);
      if (callbacks.onStartMission) callbacks.onStartMission(id, res);
      if (gameplay) lastState = gameplay.getState();
      const def = missions.find((m) => m.id === id);
      showFeedback(`已接取：${def ? def.title : id}`, "ok");
      renderBody(true);
      return;
    }

    if (act === "cancel-mission") {
      if (gameplay) gameplay.cancelMission();
      if (callbacks.onCancelMission) callbacks.onCancelMission();
      if (gameplay) lastState = gameplay.getState();
      showFeedback("已取消当前差事任务", "info");
      renderBody(true);
      return;
    }

    if (act === "tp-mission" && id) {
      const m = missions.find((item) => item.id === id);
      if (m && callbacks.onTeleportTo) {
        callbacks.onTeleportTo({
          x: m.x,
          z: m.z,
          lat: m.lat,
          lon: m.lon,
          label: m.title,
          type: "mission",
          id: m.id,
        });
        showFeedback(`正在前往 ${m.districtZh}`, "info");
      }
      return;
    }

    if (act === "buy-property" && id) {
      if (gameplay) {
        const res = gameplay.buyProperty(id);
        lastState = gameplay.getState();
        if (callbacks.onBuyProperty) callbacks.onBuyProperty(id, res);
        if (res.ok) {
          showFeedback(`购置成功！+${fmtMoney(res.property.incomePerCycle)} / 30s`, "ok");
        } else if (res.reason === "insufficient_funds") {
          showFeedback(`资金不足，还差 ${fmtMoney(res.needed)}`, "warn");
        }
      } else if (callbacks.onBuyProperty) {
        callbacks.onBuyProperty(id);
      }
      renderBody(true);
      return;
    }

    if (act === "tp-property" && id) {
      const p = properties.find((item) => item.id === id);
      if (p && callbacks.onTeleportTo) {
        callbacks.onTeleportTo({
          x: p.x,
          z: p.z,
          lat: p.lat,
          lon: p.lon,
          label: p.name,
          type: "property",
          id: p.id,
        });
        showFeedback(`已传送至安全屋：${p.name}`, "ok");
      }
      return;
    }

    if (act === "deliver-vehicle" && id) {
      if (gameplay) {
        const res = gameplay.requestVehicleDelivery(id);
        lastState = gameplay.getState();
        if (res.ok) {
          if (!res.handledByGameplay && callbacks.onDeliverVehicle) {
            callbacks.onDeliverVehicle(res.vehicleId, res);
          }
          showFeedback(
            `🚗 ${res.vehicle.nameZh} 已派送至身旁街道${res.fee === 0 ? "（免费）" : ` (-${fmtMoney(res.fee)})`}`,
            "ok"
          );
        } else if (res.reason === "insufficient_funds") {
          showFeedback(`送车需 ${fmtMoney(DELIVERY_FEE)}，资金不足`, "warn");
        }
      } else if (callbacks.onDeliverVehicle) {
        callbacks.onDeliverVehicle(id);
        showFeedback("🚗 已呼叫车库派送车辆", "ok");
      }
      renderBody(true);
      return;
    }

    if (act === "buy-ammo") {
      if (gameplay) {
        const res = gameplay.buyAmmoAndArmor();
        lastState = gameplay.getState();
        if (res.ok) {
          if (!res.handledByGameplay && callbacks.onRefillAmmoArmor) {
            callbacks.onRefillAmmoArmor();
          }
          showFeedback("🎒 弹药、生命与护甲已全部补满！", "ok");
        } else {
          showFeedback(`资金不足，补给需 ${fmtMoney(AMMO_ARMOR_COST)}`, "warn");
        }
      } else if (callbacks.onRefillAmmoArmor) {
        callbacks.onRefillAmmoArmor();
        showFeedback("🎒 弹药与护甲已补满！", "ok");
      }
      renderBody(true);
      return;
    }

    if (act === "bribe-police") {
      if (gameplay) {
        const res = gameplay.bribePolice();
        lastState = gameplay.getState();
        if (res.ok) {
          if (callbacks.onBribePolice) callbacks.onBribePolice();
          showFeedback("⭐ 已疏通关系，NYPD 通缉全部消除！", "ok");
        } else if (res.reason === "not_wanted") {
          showFeedback("当前无通缉，无需贿赂", "info");
        } else {
          showFeedback(`资金不足，贿赂需 ${fmtMoney(BRIBE_COST)}`, "warn");
        }
      } else if (callbacks.onBribePolice) {
        callbacks.onBribePolice();
      }
      renderBody(true);
      return;
    }

    if (act === "restore-buildings") {
      if (gameplay) {
        const res = gameplay.requestRestoreBuildings();
        if (!res.handledByGameplay && callbacks.onRestoreBuildings) {
          callbacks.onRestoreBuildings();
        }
      } else if (callbacks.onRestoreBuildings) {
        callbacks.onRestoreBuildings();
      }
      showFeedback("🏗️ 曼哈顿损毁建筑已全部复原！", "ok");
    }
  }

  function setOpen(nextOpen) {
    const target = Boolean(nextOpen);
    if (target === opened) return opened;
    opened = target;
    if (shellEl) {
      shellEl.classList.toggle("is-open", opened);
      shellEl.setAttribute("aria-hidden", opened ? "false" : "true");
    }
    if (opened) {
      if (gameplay) lastState = gameplay.getState();
      renderBody(true);
    }
    if (callbacks.onOpenChange) callbacks.onOpenChange(opened);
    return opened;
  }

  function open() {
    return setOpen(true);
  }

  function close() {
    return setOpen(false);
  }

  function toggle(forceOpen) {
    if (typeof forceOpen === "boolean") return setOpen(forceOpen);
    return setOpen(!opened);
  }

  function openShop() {
    activeTab = "shop";
    if (!opened) {
      return setOpen(true);
    }
    if (gameplay) lastState = gameplay.getState();
    renderBody(true);
    return true;
  }

  function toggleShop() {
    if (opened && activeTab === "shop") {
      return setOpen(false);
    }
    return openShop();
  }

  function setActiveTab(tabId) {
    const found = APP_TABS.some((t) => t.id === tabId);
    if (!found) return;
    activeTab = tabId;
    renderBody(true);
  }

  function update(stateOrOpts = null) {
    if (stateOrOpts && typeof stateOrOpts === "object") {
      if (Number.isFinite(stateOrOpts.hour)) {
        currentHour = stateOrOpts.hour;
        if (clockEl) clockEl.textContent = fmtClock(currentHour);
      }
      if (stateOrOpts.gameplayState) {
        lastState = stateOrOpts.gameplayState;
      } else if (Number.isFinite(stateOrOpts.cash)) {
        lastState = stateOrOpts;
      } else if (gameplay) {
        lastState = gameplay.getState();
      }
    } else if (gameplay) {
      lastState = gameplay.getState();
    }

    if (opened) {
      renderBody(false);
    }
  }

  function refresh() {
    if (gameplay) lastState = gameplay.getState();
    renderBody(true);
  }

  let keyHandler = null;

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    shellEl = document.createElement("aside");
    shellEl.id = "gta-smartphone";
    shellEl.className = "gta-phone-shell";
    shellEl.setAttribute("aria-hidden", "true");
    shellEl.innerHTML = `
      <div class="gta-phone-screen">
        <div class="gta-phone-statusbar">
          <span class="gta-phone-carrier">NYC 5G</span>
          <div class="gta-phone-island"><span class="gta-phone-camdot"></span></div>
          <div class="gta-phone-status-right">
            <span data-el="clock">${fmtClock(currentHour)}</span>
            <span>🔋</span>
          </div>
        </div>

        <div class="gta-phone-header">
          <div class="gta-phone-app-title">
            <strong data-el="app-title">NYC 差事任务</strong>
            <span data-el="app-sub">MANHATTAN JOBS</span>
          </div>
          <div class="gta-phone-header-right">
            <span class="gta-phone-cash" data-el="cash">${fmtMoney(lastState.cash)}</span>
            <button type="button" class="gta-phone-close" data-el="btn-close" title="收起手机 (P / Esc)">✕</button>
          </div>
        </div>

        <div class="gta-phone-feedback" data-el="feedback"></div>
        <div class="gta-phone-body" data-el="body"></div>

        <nav class="gta-phone-dock" aria-label="iFruit Apps">
          ${APP_TABS.map(
            (t) => `
              <button type="button" class="gta-phone-tab${t.id === activeTab ? " is-active" : ""}" data-tab="${t.id}">
                <span class="gta-phone-tab-ico">${t.icon}</span>
                <span class="gta-phone-tab-lbl">${t.label}</span>
              </button>
            `
          ).join("")}
        </nav>
      </div>
    `;
    mountParent.appendChild(shellEl);

    clockEl = shellEl.querySelector('[data-el="clock"]');
    appTitleEl = shellEl.querySelector('[data-el="app-title"]');
    appSubEl = shellEl.querySelector('[data-el="app-sub"]');
    cashEl = shellEl.querySelector('[data-el="cash"]');
    feedbackEl = shellEl.querySelector('[data-el="feedback"]');
    bodyEl = shellEl.querySelector('[data-el="body"]');

    for (const btn of shellEl.querySelectorAll(".gta-phone-tab")) {
      tabEls.set(btn.dataset.tab, btn);
      btn.addEventListener("click", () => {
        btn.blur();
        setActiveTab(btn.dataset.tab);
      });
    }

    const closeBtn = shellEl.querySelector('[data-el="btn-close"]');
    closeBtn.addEventListener("click", () => {
      closeBtn.blur();
      close();
    });

    // Keep pointer / wheel interaction isolated inside the phone frame when open
    const stopProp = (e) => e.stopPropagation();
    shellEl.addEventListener("pointerdown", stopProp);
    shellEl.addEventListener("pointerup", stopProp);
    shellEl.addEventListener("click", stopProp);
    shellEl.addEventListener("wheel", stopProp, { passive: true });

    bodyEl.addEventListener("click", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!btn) return;
      btn.blur();
      handleAction(btn.dataset.act, btn.dataset.id || "");
    });

    if (options.bindKeys === true && typeof window !== "undefined") {
      keyHandler = (e) => {
        const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        if (e.code === "KeyP" || e.code === "ArrowUp") {
          e.preventDefault();
          toggle();
        } else if (e.code === "Escape" && opened) {
          e.preventDefault();
          close();
        }
      };
      window.addEventListener("keydown", keyHandler);
    }

    renderBody(true);
  }

  if (gameplay && typeof gameplay.onEvent === "function") {
    unsubscribeGameplay = gameplay.onEvent(() => {
      lastState = gameplay.getState();
      if (opened) renderBody(false);
    });
  }

  function dispose() {
    if (unsubscribeGameplay) {
      unsubscribeGameplay();
      unsubscribeGameplay = null;
    }
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (keyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", keyHandler);
      keyHandler = null;
    }
    if (shellEl && shellEl.parentNode) {
      shellEl.parentNode.removeChild(shellEl);
    }
    shellEl = null;
  }

  return {
    open,
    close,
    toggle,
    openShop,
    toggleShop,
    isOpen: () => opened,
    setActiveTab,
    getActiveTab: () => activeTab,
    update,
    refresh,
    showFeedback,
    dispose,
  };
}

export default createGtaSmartphone;
