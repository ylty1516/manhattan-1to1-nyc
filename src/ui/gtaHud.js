/**
 * Crisp Minimalist GTA-5 Combat, Economy, Shop & Mission HUD
 * ----------------------------------------------------------------------------
 * STRICT UI INVARIANT:
 *  - Root & passive HUD elements enforce `pointer-events: none` (zero `#city-canvas` hit interference!)
 *  - ONLY the two compact action pills (`[K] 补弹 $500` & `[U] 商城 / 开箱`) accept pointer clicks
 *    with `stopPropagation()` + `blur()`; Crate Reveal card strictly `visibility: hidden; pointer-events: none`!
 *  - Zero per-frame GC allocations, change-gated DOM writes for locked 60+ FPS
 *
 * Layout (100% overlap-free at 1440×900 with minimalChrome, gtaRadar, drivingHud & gtaSmartphone):
 *  - Top-Right (`top: 56px, right: 18px`):
 *      1. Classic GTA-5 Green Cash Readout (`$25,000`) + left-anchored delta (`+$45,000`) + clickable `[U] 商城 / 开箱` pill
 *      2. NYPD Wanted Stars (`★ ★ ★ ☆ ☆`, flashes red/blue when pursued, hidden when 0★)
 *      3. Active Weapon Pill (On-Foot Mode) + always-visible clickable `[K] 补弹 $500` pill (pulses amber-gold when ammo < 35%)
 *      4. Sleek transient income / bounty / gameplay toast (`+$2,500 击毁警车赏金`)
 *  - Upper-Center (`top: 18%`):
 *      Animated Supply Crate Reveal Card (`0.8s` suspense shimmer -> RARE/EPIC/LEGENDARY reveal, auto-dismisses ~3.6s)
 *  - Center (`50% / 50%`):
 *      Dynamic Weapon Crosshair (On-Foot Mode only)
 *  - Bottom-Left (`left: 18px, bottom: 232px` — cleanly tucked right above `gtaRadar`):
 *      Active Mission Objective Banner + Slim Emerald HP & Cyan Armor Bars
 *  - Bottom-Center (`bottom: 24px`):
 *      Sleek Context Prompt Pill
 *  - Upper-Center (`top: 22%`):
 *      Cinematic Golden `MISSION PASSED! +$45,000` Splash
 */

const STYLE_ID = "nyc-gta-hud-styles";

export const WEAPON_META = Object.freeze({
  fists: {
    id: "fists",
    hotkey: "1",
    icon: "👊",
    nameZh: "徒手格斗",
    nameEn: "Fists",
    infinite: true,
    maxTotal: 0,
    reticle: "dot",
  },
  pistol: {
    id: "pistol",
    hotkey: "2",
    icon: "🔫",
    nameZh: "9mm 战术手枪",
    nameEn: "9mm Tactical",
    infinite: false,
    maxTotal: 135,
    reticle: "cross",
  },
  rifle: {
    id: "rifle",
    hotkey: "3",
    icon: "🔥",
    nameZh: "M4A1 卡宾枪",
    nameEn: "M4A1 Carbine",
    infinite: false,
    maxTotal: 270,
    reticle: "cross",
  },
  shotgun: {
    id: "shotgun",
    hotkey: "4",
    icon: "💥",
    nameZh: "12号 泵动霰弹",
    nameEn: "Pump Shotgun",
    infinite: false,
    maxTotal: 72,
    reticle: "wide",
  },
  rpg: {
    id: "rpg",
    hotkey: "5",
    icon: "🚀",
    nameZh: "RPG-7 火箭筒",
    nameEn: "RPG-7 Launcher",
    infinite: false,
    maxTotal: 13,
    reticle: "heavy",
  },
  c4: {
    id: "c4",
    hotkey: "6",
    icon: "💣",
    nameZh: "C4 遥控炸药",
    nameEn: "Sticky C4",
    infinite: false,
    maxTotal: 8,
    reticle: "dot",
  },
});

export const GTA_HUD_CSS = /* css */ `
body.ui-hidden .gta-hud-root,
body.ui-hidden .gta-hud-root * {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* Serious 《纽约丧尸危机》 mode hides arcade GTA economy/shop/wanted/combo chrome */
body.nyc-crisis-mode .gta-hud-cash-row,
body.nyc-crisis-mode .gta-hud-wanted,
body.nyc-crisis-mode .gta-hud-combo,
body.nyc-crisis-mode #btn-hud-quick-ammo,
body.nyc-crisis-mode #btn-hud-shop {
  display: none !important;
}

.gta-hud-root,
.gta-hud-root * {
  pointer-events: none;
  user-select: none;
}

.gta-hud-root {
  position: fixed;
  inset: 0;
  z-index: 30;
  font-family: var(--sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  color: #f4f7fc;
  transition: opacity 0.22s ease;
}

/* ---------- Top-Right Economy, Shop/Ammo Pills, Wanted & Weapon Stack (Below top bar @ 56px) ---------- */
.gta-hud-topright {
  position: fixed;
  top: 56px;
  right: 18px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.gta-hud-cash-row {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.gta-hud-weapon-row {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

@keyframes gtaAmmoUrgentPulse {
  0%, 100% {
    box-shadow:
      0 6px 18px rgba(245, 158, 11, 0.34),
      0 0 0 1px rgba(251, 191, 36, 0.82);
    transform: translate3d(0, 0, 0) scale(1);
  }
  50% {
    box-shadow:
      0 6px 26px rgba(245, 158, 11, 0.72),
      0 0 0 2px rgba(253, 224, 71, 0.96);
    transform: translate3d(0, 0, 0) scale(1.035);
  }
}

.gta-hud-action-pill {
  pointer-events: auto;
  appearance: none;
  height: 30px;
  padding: 0 10px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.02em;
  white-space: nowrap;
  cursor: pointer;
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.12s ease, box-shadow 0.16s ease;
}

.gta-hud-action-pill * {
  pointer-events: none;
}

.gta-hud-action-pill:focus {
  outline: none;
}

.gta-hud-action-pill:active {
  transform: scale(0.96);
}

.gta-hud-action-pill kbd {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9.5px;
  font-weight: 900;
  padding: 1px 4.5px;
  border-radius: 4px;
  line-height: 1.25;
}

.gta-hud-action-pill.is-shop {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.30) 0%, rgba(180, 83, 9, 0.42) 100%);
  border: 1px solid rgba(251, 191, 36, 0.68);
  color: #fef3c7;
  box-shadow: 0 8px 20px rgba(3, 8, 18, 0.44), 0 0 12px rgba(251, 191, 36, 0.16);
}

.gta-hud-action-pill.is-shop kbd {
  background: rgba(251, 191, 36, 0.28);
  border: 1px solid rgba(253, 224, 71, 0.72);
  color: #fef08a;
}

.gta-hud-action-pill.is-shop:hover {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.56) 0%, rgba(217, 119, 6, 0.66) 100%);
  border-color: rgba(253, 224, 71, 0.96);
  color: #ffffff;
  box-shadow: 0 10px 24px rgba(3, 8, 18, 0.52), 0 0 18px rgba(250, 204, 21, 0.34);
}

.gta-hud-action-pill.is-ammo {
  background: rgba(9, 15, 26, 0.76);
  border: 1px solid rgba(125, 211, 252, 0.44);
  color: #e0f2fe;
  box-shadow: 0 8px 20px rgba(3, 8, 18, 0.44);
}

.gta-hud-action-pill.is-ammo kbd {
  background: rgba(56, 189, 248, 0.24);
  border: 1px solid rgba(125, 211, 252, 0.60);
  color: #bae6fd;
}

.gta-hud-action-pill.is-ammo:hover {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.46) 0%, rgba(217, 119, 6, 0.56) 100%);
  border-color: rgba(253, 224, 71, 0.92);
  color: #ffffff;
}

.gta-hud-action-pill.is-ammo.is-urgent {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.54) 0%, rgba(234, 88, 12, 0.64) 100%);
  border-color: rgba(253, 224, 71, 0.94);
  color: #fffbeb;
  animation: gtaAmmoUrgentPulse 0.92s ease-in-out infinite;
}

.gta-hud-action-pill.is-ammo.is-urgent kbd {
  background: rgba(254, 240, 138, 0.28);
  border-color: rgba(254, 240, 138, 0.85);
  color: #ffffff;
}

.gta-hud-ammo-cost {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10px;
  font-weight: 800;
  color: #fde68a;
}

.gta-hud-cash-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 11px;
  border-radius: 10px;
  background: rgba(8, 14, 24, 0.68);
  backdrop-filter: blur(14px) saturate(145%);
  -webkit-backdrop-filter: blur(14px) saturate(145%);
  border: 1px solid rgba(52, 211, 153, 0.34);
  box-shadow: 0 8px 22px rgba(3, 8, 18, 0.42);
}

.gta-hud-cash-val {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 20px;
  font-weight: 900;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: #4ade80;
  text-shadow:
    0 2px 10px rgba(16, 185, 129, 0.45),
    0 1px 2px rgba(0, 0, 0, 0.85);
  white-space: nowrap;
}

.gta-hud-cash-income {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9.5px;
  font-weight: 700;
  color: rgba(167, 243, 208, 0.86);
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.16);
  white-space: nowrap;
}

.gta-hud-cash-income.is-hidden {
  display: none;
}

.gta-hud-cash-delta {
  position: absolute;
  right: calc(100% + 10px);
  top: 50%;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 13px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: #6ee7b7;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
  opacity: 0;
  transform: translate3d(8px, -50%, 0);
  transition: opacity 0.22s ease, transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-hud-cash-delta.is-show {
  opacity: 1;
  transform: translate3d(0, -50%, 0);
}

.gta-hud-cash-delta.is-spend {
  color: #fda4af;
}

.gta-hud-cash-delta.is-gold {
  color: #fde047;
  text-shadow: 0 0 12px rgba(250, 204, 21, 0.72), 0 2px 10px rgba(0, 0, 0, 0.92);
}

/* ---------- NYPD Wanted Stars ---------- */
@keyframes gtaWantedFlash {
  0%, 49% {
    color: #ff3b5c;
    text-shadow: 0 0 12px rgba(255, 59, 92, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95);
  }
  50%, 100% {
    color: #38bdf8;
    text-shadow: 0 0 12px rgba(56, 189, 248, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95);
  }
}

@keyframes gtaWantedEvadePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

.gta-hud-wanted {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  padding: 4px 10px;
  border-radius: 9px;
  background: rgba(8, 13, 24, 0.72);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  opacity: 0;
  visibility: hidden;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-width: 0;
  overflow: hidden;
  transition: opacity 0.2s ease, visibility 0.2s ease;
}

.gta-hud-wanted.is-active {
  opacity: 1;
  visibility: visible;
  max-height: 54px;
  padding: 4px 10px;
  border-width: 1px;
}

.gta-hud-stars-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 16px;
  line-height: 1;
  letter-spacing: 0.04em;
}

.gta-hud-star {
  color: rgba(148, 163, 184, 0.34);
}

.gta-hud-star.is-lit {
  animation: gtaWantedFlash 0.56s linear infinite;
}

.gta-hud-wanted.is-evading .gta-hud-star.is-lit {
  animation: gtaWantedEvadePulse 0.75s ease-in-out infinite;
  color: #f8fafc;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.75);
}

.gta-hud-wanted-sub {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #93c5fd;
  white-space: nowrap;
}

/* ---------- Active Weapon Pill (On-Foot Character Mode Only) ---------- */
.gta-hud-weapon {
  display: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  padding: 7px 11px;
  border-radius: 11px;
  background: rgba(9, 14, 24, 0.76);
  backdrop-filter: blur(16px) saturate(145%);
  -webkit-backdrop-filter: blur(16px) saturate(145%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 10px 26px rgba(3, 8, 18, 0.45);
  max-width: 310px;
}

.gta-hud-weapon.is-visible {
  display: flex;
}

.gta-hud-weapon-top {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.gta-hud-weapon-ico {
  font-size: 16px;
  line-height: 1;
}

.gta-hud-weapon-name {
  font-size: 12.5px;
  font-weight: 800;
  color: #ffffff;
}

.gta-hud-weapon-ammo {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #7dd3fc;
  padding: 1px 7px;
  border-radius: 6px;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(125, 211, 252, 0.34);
}

.gta-hud-weapon-ammo.is-low {
  color: #fda4af;
  background: rgba(244, 63, 94, 0.20);
  border-color: rgba(251, 113, 133, 0.48);
}

.gta-hud-weapon-hint {
  font-size: 9.5px;
  font-weight: 600;
  color: rgba(190, 210, 236, 0.82);
  white-space: nowrap;
}

/* ---------- Sleek Gameplay / Income Toast ---------- */
.gta-hud-toast {
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(9, 15, 26, 0.84);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(52, 211, 153, 0.56);
  box-shadow: 0 8px 20px rgba(3, 8, 18, 0.46);
  font-size: 11px;
  font-weight: 700;
  color: #d1fae5;
  white-space: nowrap;
  opacity: 0;
  transform: translate3d(12px, 0, 0);
  transition: opacity 0.22s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-hud-toast.is-show {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}

.gta-hud-toast.is-warn {
  border-color: rgba(251, 191, 36, 0.68);
  color: #fef3c7;
}

.gta-hud-toast.is-info {
  border-color: rgba(56, 189, 248, 0.64);
  color: #e0f2fe;
}

.gta-hud-toast.is-gold {
  border-color: rgba(250, 204, 21, 0.78);
  color: #fef08a;
}

/* ---------- Center Dynamic Weapon Crosshair (On-Foot Mode Only) ---------- */
.gta-hud-crosshair {
  position: fixed;
  left: 50%;
  top: 50%;
  width: 48px;
  height: 48px;
  margin-left: -24px;
  margin-top: -24px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.14s ease, visibility 0.14s ease;
  --ch-gap: 7px;
}

.gta-hud-crosshair.is-visible {
  opacity: 0.94;
  visibility: visible;
}

.gta-hud-ch-dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.92);
}

.gta-hud-ch-tick {
  position: absolute;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 0 3px rgba(0, 0, 0, 0.9);
  border-radius: 1px;
  transition: transform 65ms ease-out, background-color 80ms ease;
}

.gta-hud-ch-top {
  width: 2px;
  height: 7px;
  transform: translate3d(0, calc(-1 * var(--ch-gap) - 3.5px), 0);
}

.gta-hud-ch-bottom {
  width: 2px;
  height: 7px;
  transform: translate3d(0, calc(var(--ch-gap) + 3.5px), 0);
}

.gta-hud-ch-left {
  width: 7px;
  height: 2px;
  transform: translate3d(calc(-1 * var(--ch-gap) - 3.5px), 0, 0);
}

.gta-hud-ch-right {
  width: 7px;
  height: 2px;
  transform: translate3d(calc(var(--ch-gap) + 3.5px), 0, 0);
}

.gta-hud-crosshair.is-ads .gta-hud-ch-dot {
  background: #38bdf8;
}

.gta-hud-crosshair.is-hit .gta-hud-ch-dot,
.gta-hud-crosshair.is-hit .gta-hud-ch-tick {
  background: #ff3b5c;
  box-shadow: 0 0 8px rgba(255, 59, 92, 0.95);
}

.gta-hud-hit-x {
  position: absolute;
  width: 22px;
  height: 22px;
  opacity: 0;
  transform: scale(0.7);
  transition: opacity 70ms ease, transform 70ms ease;
}

.gta-hud-crosshair.is-hit .gta-hud-hit-x {
  opacity: 1;
  transform: scale(1.06);
}

/* ---------- Bottom-Left Mission Banner + Slim HP & Armor Bars (Above gtaRadar) ---------- */
.gta-hud-bottomleft {
  position: fixed;
  left: 18px;
  bottom: 232px;
  width: 244px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gta-hud-mission {
  display: none;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(9, 14, 24, 0.82);
  backdrop-filter: blur(14px) saturate(145%);
  -webkit-backdrop-filter: blur(14px) saturate(145%);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-left: 3px solid #fbbf24;
  box-shadow: 0 10px 24px rgba(3, 8, 18, 0.48);
}

.gta-hud-mission.is-active {
  display: flex;
}

.gta-hud-mission-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.gta-hud-mission-title {
  font-size: 11px;
  font-weight: 800;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-hud-mission-reward {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10px;
  font-weight: 800;
  color: #4ade80;
  white-space: nowrap;
  flex-shrink: 0;
}

.gta-hud-mission-obj {
  font-size: 10.5px;
  font-weight: 600;
  color: rgba(232, 241, 252, 0.92);
  line-height: 1.35;
}

.gta-hud-vitals {
  display: none;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  padding: 5px 7px;
  border-radius: 8px;
  background: rgba(8, 13, 22, 0.84);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 6px 18px rgba(3, 8, 18, 0.42);
}

.gta-hud-vitals.is-visible {
  display: grid;
}

.gta-hud-vital-col {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.gta-hud-vital-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9px;
  font-weight: 700;
  color: rgba(206, 224, 244, 0.86);
}

.gta-hud-vital-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.gta-hud-vital-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  transform: scaleX(1);
  transition: transform 90ms linear, background-color 0.2s ease;
}

.gta-hud-vital-hp {
  background: linear-gradient(90deg, #10b981 0%, #34d399 100%);
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.55);
}

.gta-hud-vital-hp.is-warn {
  background: linear-gradient(90deg, #d97706 0%, #fbbf24 100%);
}

.gta-hud-vital-hp.is-crit {
  background: linear-gradient(90deg, #dc2626 0%, #ff3b5c 100%);
}

.gta-hud-vital-armor {
  background: linear-gradient(90deg, #0284c7 0%, #38bdf8 100%);
  box-shadow: 0 0 8px rgba(56, 189, 248, 0.55);
}

/* ---------- Bottom-Center Sleek Context Prompt Pill ---------- */
.gta-hud-prompt {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translate3d(-50%, 10px, 0);
  padding: 6px 15px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.78);
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 10px 26px rgba(3, 8, 18, 0.52);
  font-size: 12px;
  font-weight: 700;
  color: #f8fafc;
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.2s ease;
}

.gta-hud-prompt.is-visible {
  opacity: 1;
  visibility: visible;
  transform: translate3d(-50%, 0, 0);
}

.gta-hud-prompt.is-carjack {
  border-color: rgba(251, 191, 36, 0.72);
  color: #fef3c7;
  box-shadow: 0 10px 28px rgba(3, 8, 18, 0.58), 0 0 16px rgba(251, 191, 36, 0.24);
}

.gta-hud-prompt kbd {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 800;
  padding: 1px 6px;
  margin: 0 3px;
  border-radius: 5px;
  background: rgba(251, 191, 36, 0.24);
  border: 1px solid rgba(253, 224, 71, 0.65);
  color: #fef08a;
}

/* ---------- Cinematic Golden MISSION PASSED! Splash ---------- */
.gta-hud-splash {
  position: fixed;
  left: 50%;
  top: 22%;
  transform: translate3d(-50%, -18px, 0) scale(0.92);
  padding: 18px 42px;
  border-radius: 16px;
  background: radial-gradient(ellipse at center, rgba(28, 20, 8, 0.90) 0%, rgba(10, 12, 20, 0.86) 100%);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  border: 1px solid rgba(250, 204, 21, 0.68);
  box-shadow:
    0 24px 64px rgba(0, 0, 0, 0.68),
    0 0 42px rgba(250, 204, 21, 0.28);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 5px;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.32s ease, transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.32s ease;
}

.gta-hud-splash.is-show {
  opacity: 1;
  visibility: visible;
  transform: translate3d(-50%, 0, 0) scale(1);
}

.gta-hud-splash.is-failed {
  border-color: rgba(244, 63, 94, 0.68);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.68), 0 0 36px rgba(244, 63, 94, 0.24);
}

.gta-hud-splash-headline {
  font-size: 32px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  background: linear-gradient(180deg, #fffbeb 0%, #facc15 55%, #d97706 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 12px rgba(250, 204, 21, 0.42));
  white-space: nowrap;
}

.gta-hud-splash.is-failed .gta-hud-splash-headline {
  background: linear-gradient(180deg, #fff1f2 0%, #fb7185 55%, #e11d48 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 12px rgba(244, 63, 94, 0.42));
}

.gta-hud-splash-sub {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: rgba(244, 248, 255, 0.94);
  white-space: nowrap;
}

.gta-hud-splash-reward {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 24px;
  font-weight: 900;
  color: #4ade80;
  text-shadow: 0 0 18px rgba(74, 222, 128, 0.56);
  white-space: nowrap;
}

/* ---------- Authentic CS:GO Horizontal Scrolling Case-Opening Modal ---------- */
@keyframes gtaCsgoNeedlePulseA {
  0% {
    filter: drop-shadow(0 0 14px rgba(255, 224, 90, 1)) drop-shadow(0 0 28px rgba(250, 204, 21, 0.85));
    transform: translateX(-50%) scaleY(1.03);
  }
  100% {
    filter: drop-shadow(0 0 6px rgba(250, 204, 21, 0.58));
    transform: translateX(-50%) scaleY(1);
  }
}

@keyframes gtaCsgoNeedlePulseB {
  0% {
    filter: drop-shadow(0 0 14px rgba(255, 224, 90, 1)) drop-shadow(0 0 28px rgba(250, 204, 21, 0.85));
    transform: translateX(-50%) scaleY(1.03);
  }
  100% {
    filter: drop-shadow(0 0 6px rgba(250, 204, 21, 0.58));
    transform: translateX(-50%) scaleY(1);
  }
}

@keyframes gtaCsgoWinnerPop {
  0% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.92); }
  62% { opacity: 1; transform: translate3d(0, -2px, 0) scale(1.025); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}

@keyframes gtaCsgoIconFloat {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
  50% { transform: translate3d(0, -5px, 0) scale(1.04); }
}

.gta-csgo-modal {
  position: fixed;
  inset: 0;
  z-index: 64;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(3, 6, 14, 0.74);
  backdrop-filter: blur(11px) saturate(140%);
  -webkit-backdrop-filter: blur(11px) saturate(140%);
  visibility: hidden;
  opacity: 0;
  pointer-events: none !important;
  transition: opacity 0.18s ease;
}

.gta-csgo-modal:not(.is-open) * {
  pointer-events: none !important;
}

.gta-csgo-modal.is-open {
  visibility: visible;
  opacity: 1;
  pointer-events: auto !important;
}

.gta-csgo-modal.is-open .gta-csgo-panel,
.gta-csgo-modal.is-open .gta-csgo-btn,
.gta-csgo-modal.is-open .gta-csgo-close {
  pointer-events: auto !important;
}

.gta-csgo-panel {
  position: relative;
  width: min(840px, 94vw);
  border-radius: 18px;
  padding: 18px 20px 20px;
  background:
    repeating-linear-gradient(
      135deg,
      rgba(255, 255, 255, 0.018) 0px,
      rgba(255, 255, 255, 0.018) 2px,
      transparent 2px,
      transparent 7px
    ),
    radial-gradient(ellipse at 50% 0%, rgba(44, 58, 86, 0.56) 0%, rgba(10, 14, 24, 0.96) 62%, rgba(6, 9, 16, 0.98) 100%);
  backdrop-filter: blur(22px) saturate(165%);
  -webkit-backdrop-filter: blur(22px) saturate(165%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow:
    0 32px 90px rgba(0, 0, 0, 0.82),
    0 0 0 1px rgba(250, 204, 21, 0.14),
    inset 0 1px 0 rgba(255, 255, 255, 0.20);
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow: hidden;
  transform: translate3d(0, 12px, 0) scale(0.96);
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.24s ease, box-shadow 0.24s ease;
}

.gta-csgo-modal.is-open .gta-csgo-panel {
  transform: translate3d(0, 0, 0) scale(1);
}

.gta-csgo-modal.is-revealed .gta-csgo-panel {
  border-color: var(--csgo-accent, rgba(250, 204, 21, 0.72));
  box-shadow:
    0 34px 96px rgba(0, 0, 0, 0.86),
    0 0 48px var(--csgo-glow, rgba(250, 204, 21, 0.28)),
    inset 0 1px 0 rgba(255, 255, 255, 0.24);
}

.gta-csgo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.10);
}

.gta-csgo-head-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.gta-csgo-crate-ico {
  font-size: 24px;
  line-height: 1;
  filter: drop-shadow(0 2px 10px rgba(250, 204, 21, 0.36));
}

.gta-csgo-head-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gta-csgo-crate-name {
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.03em;
  color: #f8fafc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-csgo-sub {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(253, 224, 71, 0.82);
}

.gta-csgo-head-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.gta-csgo-cash-pill {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 13px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  padding: 4px 11px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(52, 211, 153, 0.50);
  color: #6ee7b7;
  white-space: nowrap;
}

.gta-csgo-close {
  appearance: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.07);
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.gta-csgo-close:hover {
  background: rgba(244, 63, 94, 0.44);
  border-color: rgba(251, 113, 133, 0.78);
  color: #ffffff;
}

.gta-csgo-close:focus {
  outline: none;
}

/* ---------- Roulette Track Viewport ---------- */
.gta-csgo-stage {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gta-csgo-modal.is-revealed .gta-csgo-stage {
  display: none;
}

.gta-csgo-viewport {
  position: relative;
  height: 158px;
  width: 100%;
  overflow: hidden;
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(5, 8, 15, 0.96) 0%, rgba(11, 16, 28, 0.94) 50%, rgba(5, 8, 15, 0.96) 100%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow:
    inset 0 12px 26px rgba(0, 0, 0, 0.65),
    inset 0 -12px 26px rgba(0, 0, 0, 0.65);
}

.gta-csgo-track {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 100%;
  will-change: transform;
  transform: translate3d(0, 0, 0);
}

.gta-csgo-card {
  position: relative;
  flex: 0 0 142px;
  width: 142px;
  height: 132px;
  border-radius: 8px;
  background:
    radial-gradient(ellipse at 50% 0%, var(--card-glow, rgba(75, 105, 255, 0.30)) 0%, transparent 66%),
    linear-gradient(180deg, rgba(24, 30, 44, 0.96) 0%, rgba(12, 16, 26, 0.98) 100%);
  border: 1px solid rgba(255, 255, 255, 0.10);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 12px 8px 14px;
  overflow: hidden;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.gta-csgo-card::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  background: var(--card-color, #4b69ff);
  box-shadow: 0 -2px 12px var(--card-glow, rgba(75, 105, 255, 0.48));
}

.gta-csgo-card.is-special {
  background:
    radial-gradient(ellipse at 50% 24%, rgba(255, 215, 0, 0.36) 0%, rgba(180, 125, 12, 0.18) 46%, transparent 74%),
    linear-gradient(180deg, rgba(48, 36, 12, 0.96) 0%, rgba(18, 14, 6, 0.98) 100%);
  border-color: rgba(255, 215, 0, 0.48);
}

.gta-csgo-card-tier {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.05em;
  color: var(--card-color, #93c5fd);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-csgo-card-ico {
  font-size: 38px;
  line-height: 1;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.72));
}

.gta-csgo-card.is-special .gta-csgo-card-ico {
  color: #ffd700;
  font-size: 44px;
  text-shadow: 0 0 18px rgba(255, 215, 0, 0.85), 0 0 32px rgba(250, 204, 21, 0.45);
}

.gta-csgo-card-title {
  font-size: 11px;
  font-weight: 700;
  color: rgba(241, 245, 249, 0.94);
  text-align: center;
  line-height: 1.25;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gta-csgo-vignette-l,
.gta-csgo-vignette-r {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 132px;
  pointer-events: none !important;
  z-index: 3;
}

.gta-csgo-vignette-l {
  left: 0;
  background: linear-gradient(90deg, rgba(6, 9, 16, 0.98) 0%, rgba(6, 9, 16, 0.72) 42%, transparent 100%);
}

.gta-csgo-vignette-r {
  right: 0;
  background: linear-gradient(270deg, rgba(6, 9, 16, 0.98) 0%, rgba(6, 9, 16, 0.72) 42%, transparent 100%);
}

/* ---------- Glowing Golden Center Needle ---------- */
.gta-csgo-needle {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 24px;
  transform: translateX(-50%);
  pointer-events: none !important;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  filter: drop-shadow(0 0 6px rgba(250, 204, 21, 0.58));
}

.gta-csgo-needle.is-tick-a {
  animation: gtaCsgoNeedlePulseA 140ms ease-out;
}

.gta-csgo-needle.is-tick-b {
  animation: gtaCsgoNeedlePulseB 140ms ease-out;
}

.gta-csgo-needle-line {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 50%;
  width: 2.5px;
  margin-left: -1.25px;
  border-radius: 999px;
  background: linear-gradient(180deg, #fffbeb 0%, #ffd700 45%, #f59e0b 55%, #fffbeb 100%);
  box-shadow: 0 0 12px rgba(255, 215, 0, 0.92), 0 0 22px rgba(250, 204, 21, 0.52);
}

.gta-csgo-needle-tri-top {
  width: 0;
  height: 0;
  border-left: 9px solid transparent;
  border-right: 9px solid transparent;
  border-top: 12px solid #ffd700;
  z-index: 2;
}

.gta-csgo-needle-tri-bot {
  width: 0;
  height: 0;
  border-left: 9px solid transparent;
  border-right: 9px solid transparent;
  border-bottom: 12px solid #ffd700;
  z-index: 2;
}

.gta-csgo-spin-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.gta-csgo-legend {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 10.5px;
  font-weight: 700;
  color: rgba(203, 213, 225, 0.84);
}

.gta-csgo-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.gta-csgo-legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

/* ---------- Winning Spotlight Reveal Card ---------- */
.gta-csgo-spotlight {
  position: relative;
  display: none;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding: 24px 20px 10px;
  border-radius: 14px;
  background:
    radial-gradient(ellipse at 50% 28%, var(--csgo-glow, rgba(250, 204, 21, 0.28)) 0%, transparent 66%),
    rgba(9, 13, 22, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.10);
  overflow: hidden;
}

.gta-csgo-modal.is-revealed .gta-csgo-spotlight {
  display: flex;
  animation: gtaCsgoWinnerPop 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.gta-csgo-win-tier {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.14em;
  padding: 3px 13px;
  border-radius: 999px;
  color: #ffffff;
  background: rgba(15, 23, 42, 0.72);
  border: 1.5px solid var(--csgo-accent, #ffd700);
  box-shadow: 0 0 18px var(--csgo-glow, rgba(255, 215, 0, 0.36));
}

.gta-csgo-win-ico {
  font-size: 62px;
  line-height: 1.05;
  margin: 4px 0 2px;
  filter: drop-shadow(0 6px 24px var(--csgo-glow, rgba(255, 215, 0, 0.56)));
  animation: gtaCsgoIconFloat 2.4s ease-in-out infinite;
}

.gta-csgo-win-title {
  font-size: 24px;
  font-weight: 900;
  letter-spacing: 0.03em;
  color: #ffffff;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.85), 0 0 24px var(--csgo-glow, rgba(255, 215, 0, 0.28));
}

.gta-csgo-win-detail {
  font-size: 13px;
  font-weight: 600;
  color: rgba(226, 236, 250, 0.90);
  max-width: 560px;
  line-height: 1.48;
}

.gta-csgo-win-bonus {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 22px;
  font-weight: 900;
  color: #4ade80;
  padding: 4px 16px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(52, 211, 153, 0.48);
  text-shadow: 0 0 14px rgba(74, 222, 128, 0.50);
}

.gta-csgo-win-bonus.is-empty {
  display: none;
}

.gta-csgo-win-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 8px;
  padding-bottom: 6px;
  flex-wrap: wrap;
}

.gta-csgo-btn {
  appearance: none;
  height: 36px;
  padding: 0 18px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #f8fafc;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.02em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.16s ease, border-color 0.16s ease, transform 0.12s ease, box-shadow 0.16s ease;
}

.gta-csgo-btn:hover {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.36);
}

.gta-csgo-btn:active {
  transform: scale(0.97);
}

.gta-csgo-btn:focus {
  outline: none;
}

.gta-csgo-btn.is-skip {
  height: 32px;
  padding: 0 14px;
  font-size: 11.5px;
  border-color: rgba(251, 191, 36, 0.45);
  color: #fef3c7;
}

.gta-csgo-btn.is-skip:hover {
  background: rgba(245, 158, 11, 0.24);
  border-color: rgba(253, 224, 71, 0.85);
}

.gta-csgo-btn.is-reopen {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.62) 0%, rgba(217, 119, 6, 0.78) 100%);
  border-color: rgba(254, 240, 138, 0.86);
  color: #fffbeb;
  box-shadow: 0 8px 22px rgba(245, 158, 11, 0.28);
}

.gta-csgo-btn.is-reopen:hover {
  background: linear-gradient(135deg, rgba(250, 204, 21, 0.84) 0%, rgba(234, 88, 12, 0.90) 100%);
  border-color: #ffffff;
  color: #ffffff;
}

.gta-csgo-btn.is-reopen.is-disabled {
  opacity: 0.48;
  filter: grayscale(0.45);
  box-shadow: none;
}

.gta-csgo-btn.is-accept {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.56) 0%, rgba(5, 150, 105, 0.72) 100%);
  border-color: rgba(110, 231, 183, 0.82);
  color: #ecfdf5;
  box-shadow: 0 8px 22px rgba(16, 185, 129, 0.24);
}

.gta-csgo-btn.is-accept:hover {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.80) 0%, rgba(5, 150, 105, 0.92) 100%);
  border-color: #d1fae5;
  color: #ffffff;
}

/* ---------- Dynamic Combo Streak Badge (Below [K] 补弹 in Top-Right Stack) ---------- */
@keyframes gtaComboPop {
  0% { transform: translate3d(0, 0, 0) scale(0.9); }
  55% { transform: translate3d(0, 0, 0) scale(1.06); }
  100% { transform: translate3d(0, 0, 0) scale(1); }
}

.gta-hud-combo {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  min-width: 176px;
  max-height: 0;
  padding: 0 11px;
  border-radius: 10px;
  background: linear-gradient(135deg, rgba(28, 19, 6, 0.88) 0%, rgba(14, 16, 26, 0.86) 100%);
  backdrop-filter: blur(14px) saturate(155%);
  -webkit-backdrop-filter: blur(14px) saturate(155%);
  border: 0 solid rgba(250, 204, 21, 0.72);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.50), 0 0 18px rgba(250, 204, 21, 0.24);
  overflow: hidden;
  opacity: 0;
  visibility: hidden;
  pointer-events: none !important;
  transform: translate3d(8px, 0, 0);
  transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.16s ease;
}

.gta-hud-combo.is-active {
  max-height: 62px;
  padding: 6px 11px 7px;
  border-width: 1px;
  opacity: 1;
  visibility: visible;
  transform: translate3d(0, 0, 0);
}

.gta-hud-combo.is-pop {
  animation: gtaComboPop 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.gta-hud-combo-head {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  white-space: nowrap;
}

.gta-hud-combo-count {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 0.04em;
  color: #fde047;
  text-shadow: 0 0 12px rgba(250, 204, 21, 0.65), 0 1px 2px rgba(0, 0, 0, 0.9);
}

.gta-hud-combo-mult {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 10.5px;
  font-weight: 800;
  color: #fef3c7;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(245, 158, 11, 0.28);
  border: 1px solid rgba(251, 191, 36, 0.56);
}

.gta-hud-combo-tier {
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.05em;
  color: #fbbf24;
  white-space: nowrap;
}

.gta-hud-combo-tier.is-empty {
  display: none;
}

.gta-hud-combo-bar {
  width: 100%;
  height: 3.5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}

.gta-hud-combo-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #f59e0b 0%, #fde047 65%, #fffbeb 100%);
  box-shadow: 0 0 10px rgba(250, 204, 21, 0.72);
  transform-origin: left center;
  transform: scaleX(0);
}

/* ---------- Screen-Center Hit-Confirm X-Reticle Flash (Works Driving & On-Foot!) ---------- */
@keyframes gtaHitFlashGold {
  0% { opacity: 1; transform: scale(0.72); }
  22% { opacity: 1; transform: scale(1.12); }
  100% { opacity: 0; transform: scale(1.32); }
}

@keyframes gtaHitFlashKill {
  0% { opacity: 1; transform: scale(0.68); }
  20% { opacity: 1; transform: scale(1.22); }
  100% { opacity: 0; transform: scale(1.48); }
}

.gta-hud-hitflash {
  position: fixed;
  left: 50%;
  top: 50%;
  width: 52px;
  height: 52px;
  margin-left: -26px;
  margin-top: -26px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  visibility: hidden;
  pointer-events: none !important;
}

.gta-hud-hitflash svg {
  width: 36px;
  height: 36px;
  filter: drop-shadow(0 0 8px rgba(254, 240, 138, 0.92));
}

.gta-hud-hitflash-ring {
  position: absolute;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2px solid rgba(255, 210, 96, 0.0);
}

.gta-hud-hitflash.is-gold {
  visibility: visible;
  animation: gtaHitFlashGold 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.gta-hud-hitflash.is-gold svg {
  stroke: #fef08a;
  filter: drop-shadow(0 0 10px rgba(250, 204, 21, 0.95));
}

.gta-hud-hitflash.is-kill {
  visibility: visible;
  animation: gtaHitFlashKill 230ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.gta-hud-hitflash.is-kill svg {
  stroke: #ff4769;
  filter: drop-shadow(0 0 12px rgba(255, 71, 105, 0.95)) drop-shadow(0 0 6px rgba(250, 204, 21, 0.95));
}

.gta-hud-hitflash.is-kill .gta-hud-hitflash-ring {
  border-color: rgba(253, 224, 71, 0.76);
  box-shadow: 0 0 14px rgba(255, 59, 92, 0.72);
}

/* ---------- Mid-Left Stacked Golden Positive-Feedback Action Feed (Max 3 Pills) ---------- */
@keyframes gtaFeedPillIn {
  0% { opacity: 0; transform: translate3d(-18px, 6px, 0) scale(0.94); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}

.gta-hud-feed {
  position: fixed;
  left: 18px;
  top: 158px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: 310px;
  visibility: hidden;
  pointer-events: none !important;
}

.gta-hud-feed.is-has-items {
  visibility: visible;
}

.gta-hud-feed-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(24, 18, 8, 0.86) 0%, rgba(10, 14, 24, 0.82) 100%);
  backdrop-filter: blur(12px) saturate(150%);
  -webkit-backdrop-filter: blur(12px) saturate(150%);
  border: 1px solid rgba(250, 204, 21, 0.62);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.46), 0 0 14px rgba(250, 204, 21, 0.16);
  font-size: 11.5px;
  font-weight: 800;
  color: #fef9c3;
  white-space: nowrap;
  pointer-events: none !important;
  animation: gtaFeedPillIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  transition: opacity 220ms ease, transform 220ms ease;
}

.gta-hud-feed-pill.is-heavy {
  border-color: rgba(251, 146, 60, 0.85);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.52), 0 0 18px rgba(251, 146, 60, 0.32);
}

.gta-hud-feed-pill.is-fade {
  opacity: 0;
  transform: translate3d(-12px, -4px, 0) scale(0.96);
}

.gta-hud-feed-reward {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 12px;
  font-weight: 900;
  color: #4ade80;
  text-shadow: 0 0 10px rgba(74, 222, 128, 0.55);
}

.gta-hud-feed-mult {
  font-family: var(--mono, "JetBrains Mono", Consolas, monospace);
  font-size: 9.5px;
  font-weight: 900;
  color: #fde047;
  padding: 0.5px 4.5px;
  border-radius: 4px;
  background: rgba(250, 204, 21, 0.22);
}
`;

function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = GTA_HUD_CSS;
  document.head.appendChild(st);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtMoney(n) {
  return `$${Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US")}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPromptText(raw) {
  const escaped = escapeHtml(raw.trim());
  return escaped.replace(/按\s*([A-Z0-9–-]+)\s*/g, "按 <kbd>$1</kbd> ");
}

const CSGO_CARD_W = 142;
const CSGO_CARD_GAP = 8;
const CSGO_CARD_STRIDE = CSGO_CARD_W + CSGO_CARD_GAP; // exact 150px
const CSGO_SPIN_DURATION_MS = 4800;
const CSGO_FALLBACK_TIERS = Object.freeze({
  mil_spec: { id: "mil_spec", color: "#4b69ff", label: "军规级 · MIL-SPEC", shortLabel: "军规级" },
  restricted: { id: "restricted", color: "#8847ff", label: "受限级 · RESTRICTED", shortLabel: "受限级" },
  classified: { id: "classified", color: "#d32ce6", label: "保密级 · CLASSIFIED", shortLabel: "保密级" },
  covert: { id: "covert", color: "#eb4b4b", label: "隐秘级 · COVERT", shortLabel: "隐秘级" },
  gold: { id: "gold", color: "#ffd700", label: "★ 极其罕见 · RARE SPECIAL", shortLabel: "★ 极其罕见" },
});

function hexToRgba(hex, alpha) {
  const h = String(hex || "#4b69ff").replace("#", "");
  if (h.length !== 6) return `rgba(75, 105, 255, ${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(75, 105, 255, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveCsgoTierMeta(reveal) {
  const raw = String((reveal && reveal.csgoTier) || "").toLowerCase();
  if (CSGO_FALLBACK_TIERS[raw]) return CSGO_FALLBACK_TIERS[raw];
  const leg = String((reveal && reveal.rarity) || "RARE").toUpperCase();
  if (leg === "LEGENDARY" || leg === "GOLD") return CSGO_FALLBACK_TIERS.gold;
  if (leg === "EPIC") return CSGO_FALLBACK_TIERS.classified;
  return CSGO_FALLBACK_TIERS.restricted;
}

function getTierShortLabel(tierId) {
  const t = CSGO_FALLBACK_TIERS[String(tierId || "").toLowerCase()];
  return t ? t.shortLabel : "军规级";
}

function synthesizeFallbackReel(reveal, tierMeta) {
  const pool = [
    { tier: CSGO_FALLBACK_TIERS.mil_spec, icon: "🔫", title: "街头弹药补充包" },
    { tier: CSGO_FALLBACK_TIERS.mil_spec, icon: "🛡️", title: "凯夫拉防弹背心" },
    { tier: CSGO_FALLBACK_TIERS.restricted, icon: "💰", title: "曼哈顿现金袋" },
    { tier: CSGO_FALLBACK_TIERS.classified, icon: "⚡", title: "战术重装大礼包" },
    { tier: CSGO_FALLBACK_TIERS.covert, icon: "🔥", title: "隐秘红级现金大奖" },
    { tier: CSGO_FALLBACK_TIERS.gold, icon: "★", title: "★ 极其罕见特殊物品" },
  ];
  const len = 52;
  const winIdx = 42;
  const items = new Array(len);
  for (let i = 0; i < len; i++) {
    const p = pool[(i * 7 + 3) % (i % 11 === 0 ? pool.length : pool.length - 1)];
    const isSpec = p.tier.id === "gold";
    items[i] = {
      id: `fb_${i}`,
      csgoTier: p.tier.id,
      csgoColor: p.tier.color,
      csgoLabel: p.tier.label,
      icon: p.icon,
      title: p.title,
      reelDisplayTitle: isSpec ? "★ 极其罕见特殊物品" : p.title,
      reelIcon: isSpec ? "★" : p.icon,
      isSpecial: isSpec,
    };
  }
  const winIcon = reveal.itemIcon || (tierMeta.id === "gold" ? "🏆" : "🎁");
  const isWinSpec = tierMeta.id === "gold";
  items[winIdx] = {
    id: `fb_win_${winIdx}`,
    csgoTier: tierMeta.id,
    csgoColor: tierMeta.color,
    csgoLabel: tierMeta.label,
    icon: winIcon,
    title: reveal.rewardTitle || "神秘补给奖励",
    reelDisplayTitle: isWinSpec ? "★ 极其罕见特殊物品" : reveal.rewardTitle || "神秘补给奖励",
    reelIcon: isWinSpec ? "★" : winIcon,
    isSpecial: isWinSpec,
  };
  return { items, winIndex: winIdx };
}

/**
 * Creates the Minimalist GTA-5 Combat, Economy & Mission HUD.
 *
 * @param {Object} [options]
 * @param {HTMLElement} [options.container]
 * @param {Object} [options.gameplay] Optional `createGtaGameplay()` instance for auto-wired toasts/splashes
 * @param {() => void} [options.onQuickAmmoRefill] Click handler for `[K] 补弹 $500` HUD pill
 * @param {() => void} [options.onToggleShop] Click handler for `[U] 商城 / 开箱` HUD pill
 * @param {(speed01:number, cardIdx:number) => void} [options.onCrateTick] Tick SFX hook per card crossing center needle
 * @param {(reveal:Object) => void} [options.onCrateLanded] Fanfare hook once roulette settles on winner
 * @param {(crateId:string) => (Object|void)} [options.onReopenCrate] Re-open crate handler
 * @param {(open:boolean, phase:string) => void} [options.onCrateModalOpenChange] Modal visibility/phase hook
 */
export function createGtaHud(options = {}) {
  const hasDom = typeof document !== "undefined" && Boolean(document.body);
  const gameplay = options.gameplay || null;
  const callbacks = {
    onQuickAmmoRefill: typeof options.onQuickAmmoRefill === "function" ? options.onQuickAmmoRefill : null,
    onToggleShop: typeof options.onToggleShop === "function" ? options.onToggleShop : null,
    onCrateTick: typeof options.onCrateTick === "function" ? options.onCrateTick : null,
    onCrateLanded: typeof options.onCrateLanded === "function" ? options.onCrateLanded : null,
    onReopenCrate: typeof options.onReopenCrate === "function" ? options.onReopenCrate : null,
    onCrateModalOpenChange: typeof options.onCrateModalOpenChange === "function" ? options.onCrateModalOpenChange : null,
  };

  let rootEl = null;
  let cashValEl = null;
  let cashIncomeEl = null;
  let cashDeltaEl = null;
  let shopBtnEl = null;
  let ammoBtnEl = null;
  let ammoCostEl = null;
  let wantedEl = null;
  let starEls = [];
  let wantedSubEl = null;
  let weaponEl = null;
  let weaponIcoEl = null;
  let weaponNameEl = null;
  let weaponAmmoEl = null;
  let weaponHintEl = null;
  let toastEl = null;
  let comboEl = null;
  let comboCountEl = null;
  let comboMultEl = null;
  let comboTierEl = null;
  let comboFillEl = null;
  let hitFlashEl = null;
  let feedEl = null;
  let crosshairEl = null;
  let missionEl = null;
  let missionTitleEl = null;
  let missionRewardEl = null;
  let missionObjEl = null;
  let vitalsEl = null;
  let hpValEl = null;
  let hpFillEl = null;
  let armorValEl = null;
  let armorFillEl = null;
  let promptEl = null;
  let splashEl = null;
  let splashHeadlineEl = null;
  let splashSubEl = null;
  let splashRewardEl = null;
  let crateModalEl = null;
  let cratePanelEl = null;
  let crateHeaderIcoEl = null;
  let crateHeaderNameEl = null;
  let crateHeaderCashEl = null;
  let crateCloseBtnEl = null;
  let crateViewportEl = null;
  let crateTrackEl = null;
  let crateNeedleEl = null;
  let crateSkipBtnEl = null;
  let crateWinTierEl = null;
  let crateWinIcoEl = null;
  let crateWinTitleEl = null;
  let crateWinDetailEl = null;
  let crateWinBonusEl = null;
  let crateReopenBtnEl = null;
  let crateAcceptBtnEl = null;

  let cashDeltaTimer = null;
  let toastTimer = null;
  let hitMarkerTimer = null;
  let hitFlashTimer = null;
  let comboPopTimer = null;
  let splashTimer = null;
  let crateSpinRaf = 0;
  let crateNeedlePulseParity = false;
  let crateLandedFired = false;
  let activeCrateReveal = null;
  let crateModalKeyHandler = null;
  const crateModalState = {
    open: false,
    phase: "closed", // "closed" | "spinning" | "revealed"
    crateId: "",
    winIndex: 0,
    tickCount: 0,
    currentCardIdx: -1,
    csgoTier: "",
    rewardTitle: "",
    cashBonus: 0,
  };
  let crateSpinStartMs = 0;
  let crateSpinStartX = 0;
  let crateSpinEndX = 0;
  let crateSpinViewportW = 780;
  let crateSpinItemsLen = 0;
  const feedPillTimers = new Set();
  let lastCrateSig = "";
  let lastCrateAt = 0;
  let recoilBoostPx = 0;
  let unsubscribeGameplay = null;

  // Change-gated DOM cache (zero per-frame allocations)
  const cache = {
    cash: -1,
    ammoEmergency: false,
    ammoUrgent: false,
    incomePerCycle: -1,
    wantedStars: -1,
    isEvading: false,
    evadePct: -1,
    characterActive: false,
    weaponKey: "",
    ammoStr: "",
    ammoLow: false,
    hintStr: "",
    crosshairVisible: false,
    isAds: false,
    gapPx: -1,
    missionKey: "",
    missionObj: "",
    vitalsVisible: false,
    hp: -1,
    armor: -1,
    promptKey: "",
    comboCount: -1,
    comboMult: -1,
    comboTier: "",
    comboPct: -1,
  };

  if (hasDom) {
    injectStyles();
    const mountParent = options.container || document.getElementById("hud-root") || document.body;

    rootEl = document.createElement("div");
    rootEl.id = "nyc-gta-hud";
    rootEl.className = "gta-hud-root";
    rootEl.innerHTML = `
      <div class="gta-hud-topright">
        <div class="gta-hud-cash-row">
          <div class="gta-hud-cash-wrap">
            <span class="gta-hud-cash-val" data-el="cash-val">$25,000</span>
            <span class="gta-hud-cash-income is-hidden" data-el="cash-income">+$0/30s</span>
            <span class="gta-hud-cash-delta" data-el="cash-delta">+$0</span>
          </div>
          <button type="button" id="btn-hud-shop" class="gta-hud-action-pill is-shop" data-el="btn-shop" title="打开曼哈顿商城与补给箱开箱 (快捷键 U)">
            <kbd>U</kbd> <span>商城 / 开箱</span>
          </button>
        </div>

        <div class="gta-hud-wanted" data-el="wanted">
          <div class="gta-hud-stars-row">
            <span class="gta-hud-star" data-star="1">★</span>
            <span class="gta-hud-star" data-star="2">★</span>
            <span class="gta-hud-star" data-star="3">★</span>
            <span class="gta-hud-star" data-star="4">★</span>
            <span class="gta-hud-star" data-star="5">★</span>
          </div>
          <span class="gta-hud-wanted-sub" data-el="wanted-sub">NYPD 追捕中</span>
        </div>

        <div class="gta-hud-weapon-row">
          <div class="gta-hud-weapon" data-el="weapon">
            <div class="gta-hud-weapon-top">
              <span class="gta-hud-weapon-ico" data-el="weapon-ico">🔫</span>
              <span class="gta-hud-weapon-name" data-el="weapon-name">9mm 战术手枪</span>
              <span class="gta-hud-weapon-ammo" data-el="weapon-ammo">15 / 120</span>
            </div>
            <span class="gta-hud-weapon-hint" data-el="weapon-hint">1–6 切枪 · 右键瞄准 · 左键开火 · K 补弹</span>
          </div>
          <button type="button" id="btn-hud-quick-ammo" class="gta-hud-action-pill is-ammo" data-el="btn-ammo" title="一键补满全部武器弹药（含 RPG-7 / C4，现金不足 $500 免费应急补弹 · 快捷键 K）">
            <kbd>K</kbd> <span>补弹</span> <span class="gta-hud-ammo-cost" data-el="ammo-cost">$500</span>
          </button>
        </div>

        <div class="gta-hud-combo" data-el="combo" aria-hidden="true">
          <div class="gta-hud-combo-head">
            <span class="gta-hud-combo-count" data-el="combo-count">COMBO ×0</span>
            <span class="gta-hud-combo-mult" data-el="combo-mult">1.0x 赏金</span>
          </div>
          <span class="gta-hud-combo-tier is-empty" data-el="combo-tier"></span>
          <div class="gta-hud-combo-bar"><div class="gta-hud-combo-fill" data-el="combo-fill"></div></div>
        </div>

        <div class="gta-hud-toast" data-el="toast"></div>
      </div>

      <div class="gta-hud-feed" data-el="feed" aria-hidden="true"></div>

      <div class="gta-hud-hitflash" data-el="hitflash" aria-hidden="true">
        <span class="gta-hud-hitflash-ring"></span>
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2.6" stroke-linecap="round">
          <path d="M4.5 4.5l5 5M19.5 4.5l-5 5M4.5 19.5l5-5M19.5 19.5l-5-5"/>
        </svg>
      </div>

      <div class="gta-hud-crosshair" data-el="crosshair">
        <span class="gta-hud-ch-dot"></span>
        <span class="gta-hud-ch-tick gta-hud-ch-top"></span>
        <span class="gta-hud-ch-tick gta-hud-ch-bottom"></span>
        <span class="gta-hud-ch-tick gta-hud-ch-left"></span>
        <span class="gta-hud-ch-tick gta-hud-ch-right"></span>
        <svg class="gta-hud-hit-x" viewBox="0 0 24 24" fill="none" stroke="#ff3b5c" stroke-width="2.4" stroke-linecap="round">
          <path d="M5 5l4.5 4.5M19 5l-4.5 4.5M5 19l4.5-4.5M19 19l-4.5-4.5"/>
        </svg>
      </div>

      <div class="gta-hud-bottomleft">
        <div class="gta-hud-mission" data-el="mission">
          <div class="gta-hud-mission-head">
            <span class="gta-hud-mission-title" data-el="mission-title"></span>
            <span class="gta-hud-mission-reward" data-el="mission-reward"></span>
          </div>
          <div class="gta-hud-mission-obj" data-el="mission-obj"></div>
        </div>

        <div class="gta-hud-vitals" data-el="vitals">
          <div class="gta-hud-vital-col">
            <div class="gta-hud-vital-head"><span>HP</span><span data-el="hp-val">100</span></div>
            <div class="gta-hud-vital-track"><div class="gta-hud-vital-fill gta-hud-vital-hp" data-el="hp-fill"></div></div>
          </div>
          <div class="gta-hud-vital-col">
            <div class="gta-hud-vital-head"><span>ARMOR</span><span data-el="armor-val">100</span></div>
            <div class="gta-hud-vital-track"><div class="gta-hud-vital-fill gta-hud-vital-armor" data-el="armor-fill"></div></div>
          </div>
        </div>
      </div>

      <div class="gta-hud-prompt" data-el="prompt"></div>

      <div class="gta-hud-splash" data-el="splash">
        <div class="gta-hud-splash-headline" data-el="splash-headline">MISSION PASSED!</div>
        <div class="gta-hud-splash-sub" data-el="splash-sub"></div>
        <div class="gta-hud-splash-reward" data-el="splash-reward"></div>
      </div>

      <div id="nyc-csgo-modal" class="gta-csgo-modal" data-el="crate-modal" aria-hidden="true" role="dialog" aria-modal="true" aria-label="补给箱轮盘开箱">
        <div class="gta-csgo-panel" data-el="csgo-panel">
          <div class="gta-csgo-header">
            <div class="gta-csgo-head-left">
              <span class="gta-csgo-crate-ico" data-el="csgo-crate-ico">🎁</span>
              <div class="gta-csgo-head-text">
                <div class="gta-csgo-crate-name" data-el="csgo-crate-name">曼哈顿神秘补给箱</div>
                <div class="gta-csgo-sub">CASE ROULETTE · 开箱轮盘</div>
              </div>
            </div>
            <div class="gta-csgo-head-right">
              <span class="gta-csgo-cash-pill" data-el="csgo-cash">$25,000</span>
              <button type="button" class="gta-csgo-close" data-el="csgo-close" title="关闭开箱界面 (ESC)">✕</button>
            </div>
          </div>

          <div class="gta-csgo-stage">
            <div class="gta-csgo-viewport" data-el="csgo-viewport">
              <div class="gta-csgo-vignette-l"></div>
              <div class="gta-csgo-vignette-r"></div>
              <div class="gta-csgo-needle" data-el="csgo-needle">
                <span class="gta-csgo-needle-tri-top"></span>
                <span class="gta-csgo-needle-line"></span>
                <span class="gta-csgo-needle-tri-bot"></span>
              </div>
              <div class="gta-csgo-track" data-el="csgo-track"></div>
            </div>
            <div class="gta-csgo-spin-footer">
              <div class="gta-csgo-legend">
                <span class="gta-csgo-legend-item"><span class="gta-csgo-legend-dot" style="background:#4b69ff"></span>军规级</span>
                <span class="gta-csgo-legend-item"><span class="gta-csgo-legend-dot" style="background:#8847ff"></span>受限级</span>
                <span class="gta-csgo-legend-item"><span class="gta-csgo-legend-dot" style="background:#d32ce6"></span>保密级</span>
                <span class="gta-csgo-legend-item"><span class="gta-csgo-legend-dot" style="background:#eb4b4b"></span>隐秘级</span>
                <span class="gta-csgo-legend-item" style="color:#ffd700"><span class="gta-csgo-legend-dot" style="background:#ffd700;box-shadow:0 0 6px #ffd700"></span>★ 极其罕见</span>
              </div>
              <button type="button" class="gta-csgo-btn is-skip" data-el="csgo-skip" title="跳过轮盘动画 (Space / Enter)">⏭ 跳过动画</button>
            </div>
          </div>

          <div class="gta-csgo-spotlight" data-el="csgo-spotlight">
            <div class="gta-csgo-win-tier" data-el="csgo-win-tier">军规级 · MIL-SPEC</div>
            <div class="gta-csgo-win-ico" data-el="csgo-win-ico">🎁</div>
            <div class="gta-csgo-win-title" data-el="csgo-win-title">战术补给奖励</div>
            <div class="gta-csgo-win-detail" data-el="csgo-win-detail"></div>
            <div class="gta-csgo-win-bonus is-empty" data-el="csgo-win-bonus"></div>
            <div class="gta-csgo-win-actions">
              <button type="button" class="gta-csgo-btn is-reopen" data-el="csgo-reopen">🎁 再开一箱</button>
              <button type="button" class="gta-csgo-btn is-accept" data-el="csgo-accept">✓ 收下奖励 (ESC)</button>
            </div>
          </div>
        </div>
      </div>
    `;
    mountParent.appendChild(rootEl);

    cashValEl = rootEl.querySelector('[data-el="cash-val"]');
    cashIncomeEl = rootEl.querySelector('[data-el="cash-income"]');
    cashDeltaEl = rootEl.querySelector('[data-el="cash-delta"]');
    shopBtnEl = rootEl.querySelector('[data-el="btn-shop"]');
    ammoBtnEl = rootEl.querySelector('[data-el="btn-ammo"]');
    ammoCostEl = rootEl.querySelector('[data-el="ammo-cost"]');
    wantedEl = rootEl.querySelector('[data-el="wanted"]');
    starEls = Array.from(rootEl.querySelectorAll(".gta-hud-star"));
    wantedSubEl = rootEl.querySelector('[data-el="wanted-sub"]');
    weaponEl = rootEl.querySelector('[data-el="weapon"]');
    weaponIcoEl = rootEl.querySelector('[data-el="weapon-ico"]');
    weaponNameEl = rootEl.querySelector('[data-el="weapon-name"]');
    weaponAmmoEl = rootEl.querySelector('[data-el="weapon-ammo"]');
    weaponHintEl = rootEl.querySelector('[data-el="weapon-hint"]');
    toastEl = rootEl.querySelector('[data-el="toast"]');
    comboEl = rootEl.querySelector('[data-el="combo"]');
    comboCountEl = rootEl.querySelector('[data-el="combo-count"]');
    comboMultEl = rootEl.querySelector('[data-el="combo-mult"]');
    comboTierEl = rootEl.querySelector('[data-el="combo-tier"]');
    comboFillEl = rootEl.querySelector('[data-el="combo-fill"]');
    hitFlashEl = rootEl.querySelector('[data-el="hitflash"]');
    feedEl = rootEl.querySelector('[data-el="feed"]');
    crosshairEl = rootEl.querySelector('[data-el="crosshair"]');
    missionEl = rootEl.querySelector('[data-el="mission"]');
    missionTitleEl = rootEl.querySelector('[data-el="mission-title"]');
    missionRewardEl = rootEl.querySelector('[data-el="mission-reward"]');
    missionObjEl = rootEl.querySelector('[data-el="mission-obj"]');
    vitalsEl = rootEl.querySelector('[data-el="vitals"]');
    hpValEl = rootEl.querySelector('[data-el="hp-val"]');
    hpFillEl = rootEl.querySelector('[data-el="hp-fill"]');
    armorValEl = rootEl.querySelector('[data-el="armor-val"]');
    armorFillEl = rootEl.querySelector('[data-el="armor-fill"]');
    promptEl = rootEl.querySelector('[data-el="prompt"]');
    splashEl = rootEl.querySelector('[data-el="splash"]');
    splashHeadlineEl = rootEl.querySelector('[data-el="splash-headline"]');
    splashSubEl = rootEl.querySelector('[data-el="splash-sub"]');
    splashRewardEl = rootEl.querySelector('[data-el="splash-reward"]');
    crateModalEl = rootEl.querySelector('[data-el="crate-modal"]');
    cratePanelEl = rootEl.querySelector('[data-el="csgo-panel"]');
    crateHeaderIcoEl = rootEl.querySelector('[data-el="csgo-crate-ico"]');
    crateHeaderNameEl = rootEl.querySelector('[data-el="csgo-crate-name"]');
    crateHeaderCashEl = rootEl.querySelector('[data-el="csgo-cash"]');
    crateCloseBtnEl = rootEl.querySelector('[data-el="csgo-close"]');
    crateViewportEl = rootEl.querySelector('[data-el="csgo-viewport"]');
    crateTrackEl = rootEl.querySelector('[data-el="csgo-track"]');
    crateNeedleEl = rootEl.querySelector('[data-el="csgo-needle"]');
    crateSkipBtnEl = rootEl.querySelector('[data-el="csgo-skip"]');
    crateWinTierEl = rootEl.querySelector('[data-el="csgo-win-tier"]');
    crateWinIcoEl = rootEl.querySelector('[data-el="csgo-win-ico"]');
    crateWinTitleEl = rootEl.querySelector('[data-el="csgo-win-title"]');
    crateWinDetailEl = rootEl.querySelector('[data-el="csgo-win-detail"]');
    crateWinBonusEl = rootEl.querySelector('[data-el="csgo-win-bonus"]');
    crateReopenBtnEl = rootEl.querySelector('[data-el="csgo-reopen"]');
    crateAcceptBtnEl = rootEl.querySelector('[data-el="csgo-accept"]');

    const stopBtnProp = (e) => e.stopPropagation();
    for (const btn of [shopBtnEl, ammoBtnEl]) {
      if (!btn) continue;
      btn.addEventListener("pointerdown", stopBtnProp);
      btn.addEventListener("pointerup", stopBtnProp);
      btn.addEventListener("click", stopBtnProp);
    }
    if (crateModalEl) {
      for (const evtName of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "wheel"]) {
        crateModalEl.addEventListener(evtName, stopBtnProp, evtName === "wheel" ? { passive: true } : false);
      }
    }
    if (crateCloseBtnEl) {
      crateCloseBtnEl.addEventListener("click", () => {
        crateCloseBtnEl.blur();
        closeCrateModal();
      });
    }
    if (crateSkipBtnEl) {
      crateSkipBtnEl.addEventListener("click", () => {
        crateSkipBtnEl.blur();
        skipCrateAnimation();
      });
    }
    if (crateAcceptBtnEl) {
      crateAcceptBtnEl.addEventListener("click", () => {
        crateAcceptBtnEl.blur();
        closeCrateModal();
      });
    }
    if (crateReopenBtnEl) {
      crateReopenBtnEl.addEventListener("click", () => {
        crateReopenBtnEl.blur();
        if (!activeCrateReveal) return;
        const cid = activeCrateReveal.crateId || "crate_street";
        const nextCost = Number.isFinite(activeCrateReveal.nextCost)
          ? activeCrateReveal.nextCost
          : Number.isFinite(activeCrateReveal.cost)
            ? activeCrateReveal.cost
            : 2500;
        const liveCash = gameplay && typeof gameplay.getState === "function"
          ? gameplay.getState().cash
          : cache.cash >= 0
            ? cache.cash
            : activeCrateReveal.cash || 0;
        if (liveCash < nextCost) {
          showToast(`资金不足：再开一箱还差 ${fmtMoney(nextCost - liveCash)}`, "warn", 2600);
          return;
        }
        if (callbacks.onReopenCrate) {
          const res = callbacks.onReopenCrate(cid);
          if (res && res.ok === false && res.reason === "insufficient_funds") {
            showToast(`资金不足：再开一箱还差 ${fmtMoney(res.needed || 0)}`, "warn", 2600);
          }
        } else if (gameplay && typeof gameplay.openSupplyCrate === "function") {
          const res = gameplay.openSupplyCrate(cid);
          if (res && res.ok === false && res.reason === "insufficient_funds") {
            showToast(`资金不足：再开一箱还差 ${fmtMoney(res.needed || 0)}`, "warn", 2600);
          }
        }
      });
    }
    if (typeof window !== "undefined") {
      crateModalKeyHandler = (e) => {
        if (!crateModalState.open) return;
        if (e.code === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeCrateModal();
        } else if (crateModalState.phase === "spinning" && (e.code === "Space" || e.code === "Enter")) {
          e.preventDefault();
          e.stopPropagation();
          skipCrateAnimation();
        }
      };
      window.addEventListener("keydown", crateModalKeyHandler, true);
    }
    if (ammoBtnEl) {
      ammoBtnEl.addEventListener("click", () => {
        ammoBtnEl.blur();
        if (callbacks.onQuickAmmoRefill) {
          callbacks.onQuickAmmoRefill();
        } else if (gameplay && typeof gameplay.quickRefillAmmo === "function") {
          gameplay.quickRefillAmmo();
        }
      });
    }
    if (shopBtnEl) {
      shopBtnEl.addEventListener("click", () => {
        shopBtnEl.blur();
        if (callbacks.onToggleShop) {
          callbacks.onToggleShop();
        }
      });
    }
  }

  function showCashDelta(delta, tone = "") {
    if (typeof document !== "undefined" && document.body?.classList.contains("nyc-crisis-mode")) return;
    if (!cashDeltaEl || !Number.isFinite(delta) || delta === 0) return;
    const isPos = delta > 0;
    cashDeltaEl.textContent = `${isPos ? "+" : "-"}${fmtMoney(Math.abs(delta))}`;
    cashDeltaEl.classList.toggle("is-spend", !isPos);
    cashDeltaEl.classList.toggle("is-gold", isPos && tone === "gold");
    cashDeltaEl.classList.add("is-show");
    if (cashDeltaTimer) clearTimeout(cashDeltaTimer);
    cashDeltaTimer = setTimeout(() => {
      if (cashDeltaEl) {
        cashDeltaEl.classList.remove("is-show");
        cashDeltaEl.classList.remove("is-gold");
      }
      cashDeltaTimer = null;
    }, 2200);
  }

  function stopCrateSpinRaf() {
    if (crateSpinRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(crateSpinRaf);
    }
    crateSpinRaf = 0;
  }

  function updateCrateReopenButton(liveCash) {
    if (!crateReopenBtnEl || !activeCrateReveal) return;
    const nextCost = Number.isFinite(activeCrateReveal.nextCost)
      ? activeCrateReveal.nextCost
      : Number.isFinite(activeCrateReveal.cost)
        ? activeCrateReveal.cost
        : 2500;
    const cashNum = Number.isFinite(liveCash)
      ? liveCash
      : gameplay && typeof gameplay.getState === "function"
        ? gameplay.getState().cash
        : cache.cash >= 0
          ? cache.cash
          : activeCrateReveal.cash || 0;
    const canAfford =
      activeCrateReveal.canReopen !== undefined && !Number.isFinite(liveCash) && !(gameplay && typeof gameplay.getState === "function")
        ? Boolean(activeCrateReveal.canReopen)
        : cashNum >= nextCost;
    crateReopenBtnEl.textContent = `🎁 再开一箱 (${fmtMoney(nextCost)})`;
    crateReopenBtnEl.classList.toggle("is-disabled", !canAfford);
    crateReopenBtnEl.setAttribute("aria-disabled", canAfford ? "false" : "true");
  }

  function pulseCrateNeedle() {
    if (!crateNeedleEl) return;
    crateNeedlePulseParity = !crateNeedlePulseParity;
    crateNeedleEl.classList.remove("is-tick-a", "is-tick-b");
    crateNeedleEl.classList.add(crateNeedlePulseParity ? "is-tick-a" : "is-tick-b");
  }

  function completeCrateRevealSpotlight() {
    stopCrateSpinRaf();
    if (!activeCrateReveal || !crateModalEl) return;
    const reveal = activeCrateReveal;
    const tierMeta = resolveCsgoTierMeta(reveal);
    const accent = reveal.csgoColor || tierMeta.color;

    if (crateTrackEl) {
      crateTrackEl.style.transform = `translate3d(${(-crateSpinEndX).toFixed(2)}px, 0, 0)`;
    }

    crateModalState.phase = "revealed";
    crateModalState.currentCardIdx = crateModalState.winIndex;
    crateModalEl.style.setProperty("--csgo-accent", accent);
    crateModalEl.style.setProperty("--csgo-glow", hexToRgba(accent, tierMeta.id === "gold" ? 0.44 : 0.34));
    crateModalEl.classList.add("is-open", "is-revealed");
    crateModalEl.classList.remove("is-spinning");
    crateModalEl.setAttribute("aria-hidden", "false");

    if (crateWinTierEl) crateWinTierEl.textContent = reveal.csgoLabel || tierMeta.label;
    if (crateWinIcoEl) crateWinIcoEl.textContent = reveal.itemIcon || (tierMeta.id === "gold" ? "🏆" : "🎁");
    if (crateWinTitleEl) crateWinTitleEl.textContent = reveal.rewardTitle || "战术补给已到账";
    if (crateWinDetailEl) crateWinDetailEl.textContent = reveal.rewardDetail || "";
    if (crateWinBonusEl) {
      const bonusNum = Math.round(Number(reveal.cashBonus) || 0);
      if (bonusNum > 0) {
        crateWinBonusEl.textContent = `+${fmtMoney(bonusNum)}`;
        crateWinBonusEl.classList.remove("is-empty");
      } else {
        crateWinBonusEl.textContent = "";
        crateWinBonusEl.classList.add("is-empty");
      }
    }
    if (crateHeaderCashEl) {
      const displayCash = gameplay && typeof gameplay.getState === "function"
        ? gameplay.getState().cash
        : Number.isFinite(reveal.cash)
          ? reveal.cash
          : cache.cash >= 0
            ? cache.cash
            : 0;
      crateHeaderCashEl.textContent = fmtMoney(displayCash);
      updateCrateReopenButton(displayCash);
    } else {
      updateCrateReopenButton();
    }

    if (!crateLandedFired) {
      crateLandedFired = true;
      if (callbacks.onCrateLanded) {
        try {
          callbacks.onCrateLanded(reveal);
        } catch {
          // Isolate audio/UI subscriber errors
        }
      }
    }
  }

  function skipCrateAnimation() {
    if (!crateModalState.open || crateModalState.phase !== "spinning") return false;
    completeCrateRevealSpotlight();
    return true;
  }

  function closeCrateModal() {
    const wasOpen = crateModalState.open;
    stopCrateSpinRaf();
    crateModalState.open = false;
    crateModalState.phase = "closed";
    crateModalState.crateId = "";
    crateModalState.winIndex = 0;
    crateModalState.tickCount = 0;
    crateModalState.currentCardIdx = -1;
    crateModalState.csgoTier = "";
    crateModalState.rewardTitle = "";
    crateModalState.cashBonus = 0;
    activeCrateReveal = null;
    crateLandedFired = false;

    if (crateModalEl) {
      crateModalEl.className = "gta-csgo-modal";
      crateModalEl.setAttribute("aria-hidden", "true");
    }
    if (wasOpen && callbacks.onCrateModalOpenChange) {
      try {
        callbacks.onCrateModalOpenChange(false, "closed");
      } catch {
        // Ignore subscriber errors
      }
    }
    return wasOpen;
  }

  function isCrateModalOpen() {
    return Boolean(crateModalState.open);
  }

  function getCrateModalState() {
    return {
      open: crateModalState.open,
      phase: crateModalState.phase,
      crateId: crateModalState.crateId,
      winIndex: crateModalState.winIndex,
      tickCount: crateModalState.tickCount,
      currentCardIdx: crateModalState.currentCardIdx,
      csgoTier: crateModalState.csgoTier,
      rewardTitle: crateModalState.rewardTitle,
      cashBonus: crateModalState.cashBonus,
    };
  }

  function showCrateReveal(rawReveal = {}) {
    if (!crateModalEl || !rawReveal) return;
    const reveal = rawReveal && typeof rawReveal === "object" ? rawReveal : {};
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const sig = `${reveal.crateId || ""}|${reveal.cratesOpened || ""}|${reveal.csgoTier || reveal.rarity || ""}|${reveal.rewardTitle || ""}|${reveal.cashBonus || 0}|${reveal.stopOffsetFrac ?? ""}`;
    if (sig === lastCrateSig && nowMs - lastCrateAt < 200) return;
    lastCrateSig = sig;
    lastCrateAt = nowMs;

    stopCrateSpinRaf();

    const wasOpen = crateModalState.open;
    const tierMeta = resolveCsgoTierMeta(reveal);
    const hasReel = Array.isArray(reveal.reelItems) && reveal.reelItems.length >= 10;
    let items = hasReel ? reveal.reelItems : null;
    let winIndex = hasReel && Number.isFinite(reveal.winIndex)
      ? clamp(Math.round(reveal.winIndex), 0, reveal.reelItems.length - 1)
      : 42;
    if (!items) {
      const fb = synthesizeFallbackReel(reveal, tierMeta);
      items = fb.items;
      winIndex = fb.winIndex;
    }

    const stopOffsetFrac = Number.isFinite(reveal.stopOffsetFrac)
      ? clamp(reveal.stopOffsetFrac, -0.34, 0.34)
      : 0;
    const crateId = String(reveal.crateId || "crate_street");
    const crateName = String(reveal.crateName || (crateId === "crate_blackgold" ? "曼哈顿黑金豪箱" : "街头战术补给箱"));
    const crateIco = crateId === "crate_blackgold" ? "🏆" : "📦";
    const accent = reveal.csgoColor || tierMeta.color;

    activeCrateReveal = { ...reveal, crateId, crateName, csgoTier: tierMeta.id, csgoColor: accent, csgoLabel: reveal.csgoLabel || tierMeta.label };
    crateLandedFired = false;

    crateModalState.open = true;
    crateModalState.phase = "spinning";
    crateModalState.crateId = crateId;
    crateModalState.winIndex = winIndex;
    crateModalState.tickCount = 0;
    crateModalState.currentCardIdx = -1;
    crateModalState.csgoTier = tierMeta.id;
    crateModalState.rewardTitle = String(reveal.rewardTitle || "");
    crateModalState.cashBonus = Math.round(Number(reveal.cashBonus) || 0);

    if (crateHeaderIcoEl) crateHeaderIcoEl.textContent = crateIco;
    if (crateHeaderNameEl) crateHeaderNameEl.textContent = crateName;
    if (crateHeaderCashEl) {
      const cashNum = Number.isFinite(reveal.cash) ? reveal.cash : cache.cash >= 0 ? cache.cash : 0;
      crateHeaderCashEl.textContent = fmtMoney(cashNum);
    }

    // Build 52-card CS:GO roulette strip DOM once per spin
    if (crateTrackEl) {
      let html = "";
      for (let i = 0; i < items.length; i++) {
        const it = items[i] || {};
        const cardColor = it.csgoColor || "#4b69ff";
        const cardGlow = hexToRgba(cardColor, it.isSpecial ? 0.42 : 0.30);
        const cardIcon = it.reelIcon || it.icon || "🎁";
        const cardTitle = it.reelDisplayTitle || it.title || "神秘奖励";
        const tierShort = getTierShortLabel(it.csgoTier);
        html += `<div class="gta-csgo-card${it.isSpecial ? " is-special" : ""}" style="--card-color:${escapeHtml(cardColor)};--card-glow:${cardGlow}"><span class="gta-csgo-card-tier">${escapeHtml(tierShort)}</span><span class="gta-csgo-card-ico">${escapeHtml(cardIcon)}</span><span class="gta-csgo-card-title">${escapeHtml(cardTitle)}</span></div>`;
      }
      crateTrackEl.innerHTML = html;
      crateTrackEl.style.transform = "translate3d(0, 0, 0)";
    }

    crateModalEl.style.setProperty("--csgo-accent", accent);
    crateModalEl.style.setProperty("--csgo-glow", hexToRgba(accent, 0.32));
    crateModalEl.className = "gta-csgo-modal is-open is-spinning";
    crateModalEl.setAttribute("aria-hidden", "false");

    if (!wasOpen && callbacks.onCrateModalOpenChange) {
      try {
        callbacks.onCrateModalOpenChange(true, "spinning");
      } catch {
        // Ignore subscriber errors
      }
    }

    // Compute exact GPU translate3d endpoints (with viewportW === 0 fallback guard)
    const rawW = crateViewportEl
      ? crateViewportEl.clientWidth || (crateViewportEl.getBoundingClientRect ? crateViewportEl.getBoundingClientRect().width : 0)
      : 0;
    const winW = typeof window !== "undefined" && Number.isFinite(window.innerWidth) ? window.innerWidth : 1280;
    crateSpinViewportW = rawW > 0 ? rawW : Math.min(780, winW * 0.9);
    crateSpinItemsLen = items.length;
    crateSpinStartX = Math.max(0, 2 * CSGO_CARD_STRIDE + 71 - crateSpinViewportW * 0.5);
    crateSpinEndX = winIndex * CSGO_CARD_STRIDE + 71 + stopOffsetFrac * CSGO_CARD_W - crateSpinViewportW * 0.5;
    crateSpinStartMs = nowMs;

    if (reveal.skipAnimation === true || reveal.instant === true) {
      completeCrateRevealSpotlight();
      return;
    }

    const stepSpin = (frameNow) => {
      if (!crateModalState.open || crateModalState.phase !== "spinning") return;
      const elapsed = Math.max(0, frameNow - crateSpinStartMs);
      const t = clamp(elapsed / CSGO_SPIN_DURATION_MS, 0, 1);
      const ease = 1 - Math.pow(1 - t, 4);
      const curX = crateSpinStartX + (crateSpinEndX - crateSpinStartX) * ease;
      if (crateTrackEl) {
        crateTrackEl.style.transform = `translate3d(${(-curX).toFixed(2)}px, 0, 0)`;
      }

      const centerTrackX = curX + crateSpinViewportW * 0.5;
      const cardIdx = clamp(
        Math.floor((centerTrackX + CSGO_CARD_GAP * 0.5) / CSGO_CARD_STRIDE),
        0,
        Math.max(0, crateSpinItemsLen - 1)
      );
      if (cardIdx !== crateModalState.currentCardIdx) {
        crateModalState.currentCardIdx = cardIdx;
        crateModalState.tickCount += 1;
        pulseCrateNeedle();
        const speed01 = clamp(Math.pow(1 - t, 3), 0, 1);
        if (callbacks.onCrateTick) {
          try {
            callbacks.onCrateTick(speed01, cardIdx);
          } catch {
            // Isolate tick SFX errors from animation loop
          }
        }
      }

      if (t >= 1) {
        completeCrateRevealSpotlight();
        return;
      }
      crateSpinRaf = requestAnimationFrame(stepSpin);
    };

    if (crateTrackEl) {
      crateTrackEl.style.transform = `translate3d(${(-crateSpinStartX).toFixed(2)}px, 0, 0)`;
    }
    if (typeof requestAnimationFrame === "function") {
      crateSpinRaf = requestAnimationFrame(stepSpin);
    } else {
      completeCrateRevealSpotlight();
    }
  }

  function showToast(text, tone = "ok", durationMs = 2800) {
    if (!toastEl || !text) return;
    toastEl.textContent = String(text);
    toastEl.className = `gta-hud-toast is-show${
      tone === "warn" ? " is-warn" : tone === "info" ? " is-info" : tone === "gold" ? " is-gold" : ""
    }`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.classList.remove("is-show");
      toastTimer = null;
    }, durationMs);
  }

  function showMissionPassed({ title = "", reward = 0, subtitle = "" } = {}) {
    if (!splashEl) return;
    splashEl.classList.remove("is-failed");
    if (splashHeadlineEl) splashHeadlineEl.textContent = "MISSION PASSED!";
    if (splashSubEl) splashSubEl.textContent = subtitle || (title ? `《${title}》已完成` : "差事完成");
    if (splashRewardEl) splashRewardEl.textContent = reward > 0 ? `+${fmtMoney(reward)}` : "";
    splashEl.classList.add("is-show");
    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(() => {
      if (splashEl) splashEl.classList.remove("is-show");
      splashTimer = null;
    }, 3800);
  }

  function showMissionFailed({ title = "", reason = "" } = {}) {
    if (!splashEl) return;
    splashEl.classList.add("is-failed");
    if (splashHeadlineEl) splashHeadlineEl.textContent = "MISSION FAILED";
    if (splashSubEl) splashSubEl.textContent = title ? `《${title}》` : "任务失败";
    if (splashRewardEl) splashRewardEl.textContent = reason || "";
    splashEl.classList.add("is-show");
    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(() => {
      if (splashEl) splashEl.classList.remove("is-show");
      splashTimer = null;
    }, 3200);
  }

  function triggerHitMarker(killed = false) {
    if (!crosshairEl) return;
    crosshairEl.classList.add("is-hit");
    recoilBoostPx = Math.min(12, recoilBoostPx + (killed ? 4.5 : 2.5));
    if (hitMarkerTimer) clearTimeout(hitMarkerTimer);
    hitMarkerTimer = setTimeout(() => {
      if (crosshairEl) crosshairEl.classList.remove("is-hit");
      hitMarkerTimer = null;
    }, killed ? 220 : 150);
  }

  function triggerHitFlash(kind = "hit") {
    if (!hitFlashEl) return;
    const k = String(kind || "hit").toLowerCase();
    const isKill =
      k === "kill" ||
      k === "police_launch" ||
      k === "building_topple" ||
      k === "explosion";
    hitFlashEl.className = "gta-hud-hitflash";
    // Force reflow so rapid consecutive hits restart the 220ms burst crisply
    void hitFlashEl.offsetWidth;
    hitFlashEl.classList.add(isKill ? "is-kill" : "is-gold");
    if (hitFlashTimer) clearTimeout(hitFlashTimer);
    hitFlashTimer = setTimeout(() => {
      if (hitFlashEl) hitFlashEl.className = "gta-hud-hitflash";
      hitFlashTimer = null;
    }, 240);
  }

  function showPositiveFeedback(ev = {}) {
    if (typeof document !== "undefined" && document.body?.classList.contains("nyc-crisis-mode")) return;
    if (!ev) return;
    const kind = String(ev.kind || "ped_launch").toLowerCase();
    const reward = Math.max(0, Math.round(Number(ev.reward) || 0));
    const mult = Number.isFinite(ev.multiplier) && ev.multiplier > 1.0 ? ev.multiplier : 1.0;
    const label = String(ev.label || (kind === "police_launch" ? "警车起飞击毁!" : kind === "building_topple" ? "拦腰爆楼!" : kind === "kill" ? "街头击杀" : "撞飞路人"));

    triggerHitFlash(kind);
    if (reward > 0) {
      showCashDelta(reward, "gold");
    }

    if (!feedEl || typeof document === "undefined") return;

    const icon =
      kind === "police_launch"
        ? "💥"
        : kind === "building_topple"
          ? "🏗️"
          : kind === "kill"
            ? "🎯"
            : "⚡";
    const isHeavy = kind === "police_launch" || kind === "building_topple";

    const pill = document.createElement("div");
    pill.className = `gta-hud-feed-pill${isHeavy ? " is-heavy" : ""}`;
    const multBadge = mult > 1.01 ? `<span class="gta-hud-feed-mult">${mult % 1 === 0 ? mult.toFixed(1) : mult.toFixed(2).replace(/0$/, "")}x</span>` : "";
    const rewardHtml = reward > 0 ? `<span class="gta-hud-feed-reward">+${fmtMoney(reward)}</span>` : "";
    pill.innerHTML = `<span>${icon}</span><span>${escapeHtml(label)}</span>${multBadge}${rewardHtml}`;

    feedEl.insertBefore(pill, feedEl.firstChild);
    while (feedEl.children.length > 3) {
      feedEl.removeChild(feedEl.lastChild);
    }
    feedEl.classList.add("is-has-items");

    const fadeTimer = setTimeout(() => {
      feedPillTimers.delete(fadeTimer);
      pill.classList.add("is-fade");
      const removeTimer = setTimeout(() => {
        feedPillTimers.delete(removeTimer);
        if (pill.parentNode) pill.parentNode.removeChild(pill);
        if (feedEl && feedEl.children.length === 0) {
          feedEl.classList.remove("is-has-items");
        }
      }, 240);
      feedPillTimers.add(removeTimer);
    }, isHeavy ? 2800 : 2100);
    feedPillTimers.add(fadeTimer);
  }

  function triggerRecoil(amountPx = 4.5) {
    recoilBoostPx = clamp(recoilBoostPx + (Number(amountPx) || 3.5), 0, 14);
  }

  function update(state = {}) {
    if (!hasDom || !state) return;

    const dt = Number.isFinite(state.dt) && state.dt > 0 ? Math.min(state.dt, 0.1) : 0.016;
    if (recoilBoostPx > 0.01) {
      recoilBoostPx = Math.max(0, recoilBoostPx - dt * 28.0);
    }

    // 1. Cash Readout & Passive Income Pill
    if (Number.isFinite(state.cash)) {
      const nextCash = Math.max(0, Math.round(state.cash));
      if (cache.cash >= 0 && nextCash !== cache.cash && !state.suppressCashDelta) {
        showCashDelta(nextCash - cache.cash);
      }
      if (nextCash !== cache.cash) {
        cache.cash = nextCash;
        if (cashValEl) cashValEl.textContent = fmtMoney(nextCash);
        if (crateHeaderCashEl && crateModalState.open) {
          crateHeaderCashEl.textContent = fmtMoney(nextCash);
          if (crateModalState.phase === "revealed") updateCrateReopenButton(nextCash);
        }
        const emergency = nextCash < 500;
        if (emergency !== cache.ammoEmergency) {
          cache.ammoEmergency = emergency;
          if (ammoCostEl) ammoCostEl.textContent = emergency ? "免费" : "$500";
        }
      }
    }

    if (Number.isFinite(state.totalIncomePerCycle)) {
      const inc = Math.max(0, Math.round(state.totalIncomePerCycle));
      if (inc !== cache.incomePerCycle) {
        cache.incomePerCycle = inc;
        if (cashIncomeEl) {
          cashIncomeEl.classList.toggle("is-hidden", inc <= 0);
          if (inc > 0) cashIncomeEl.textContent = `+${fmtMoney(inc)}/30s`;
        }
      }
    }

    // 2. NYPD Wanted Stars
    if (Number.isFinite(state.wantedStars)) {
      const stars = clamp(Math.round(state.wantedStars), 0, 5);
      const evading = Boolean(state.isEvading) && stars > 0;
      const evadePct = evading ? Math.round(clamp(state.evadeProgress01 || 0, 0, 1) * 100) : 0;

      if (stars !== cache.wantedStars || evading !== cache.isEvading) {
        cache.wantedStars = stars;
        cache.isEvading = evading;
        if (wantedEl) {
          wantedEl.classList.toggle("is-active", stars > 0);
          wantedEl.classList.toggle("is-evading", evading);
        }
        for (let i = 0; i < starEls.length; i++) {
          starEls[i].classList.toggle("is-lit", i < stars);
        }
        if (wantedSubEl && !evading && stars > 0) {
          wantedSubEl.textContent = `NYPD ${stars}★ 追捕中`;
        }
      }
      if (evading && evadePct !== cache.evadePct && wantedSubEl) {
        cache.evadePct = evadePct;
        wantedSubEl.textContent = `摆脱通缉中 ${evadePct}%`;
      }
    }

    // 3. On-Foot Mode Weapon Pill & Dynamic Crosshair
    const charActive = Boolean(state.characterActive);
    const phoneOpen = Boolean(state.phoneOpen);
    if (charActive !== cache.characterActive) {
      cache.characterActive = charActive;
      if (weaponEl) weaponEl.classList.toggle("is-visible", charActive);
    }

    let ammoUrgent = false;
    if (state.weapon) {
      const wObj = typeof state.weapon === "string" ? { id: state.weapon } : state.weapon;
      const wid = String(wObj.id || "pistol").toLowerCase();
      const meta = WEAPON_META[wid] || WEAPON_META.pistol;

      if (!meta.infinite) {
        const mag = Number.isFinite(wObj.ammoInMag) ? wObj.ammoInMag : Number.isFinite(wObj.ammo) ? wObj.ammo : 0;
        const res = Number.isFinite(wObj.reserveAmmo) ? wObj.reserveAmmo : Number.isFinite(wObj.reserve) ? wObj.reserve : 0;
        const curTotal = wid === "c4" ? mag : mag + res;
        const dynMax =
          (Number.isFinite(wObj.magSize) ? wObj.magSize : 0) +
          (Number.isFinite(wObj.reserveMax) ? wObj.reserveMax : 0);
        const maxTotal =
          Number.isFinite(wObj.maxTotal) && wObj.maxTotal > 0
            ? wObj.maxTotal
            : dynMax > 0
              ? dynMax
              : meta.maxTotal || 1;
        ammoUrgent = curTotal <= 0 || curTotal / maxTotal < 0.35;
      }

      if (charActive) {
        if (wid !== cache.weaponKey) {
          cache.weaponKey = wid;
          if (weaponIcoEl) weaponIcoEl.textContent = meta.icon;
          if (weaponNameEl) weaponNameEl.textContent = wObj.nameZh || meta.nameZh;
        }

        let ammoStr = "∞";
        let ammoLow = false;
        if (!meta.infinite) {
          const mag = Number.isFinite(wObj.ammoInMag) ? wObj.ammoInMag : Number.isFinite(wObj.ammo) ? wObj.ammo : 0;
          const res = Number.isFinite(wObj.reserveAmmo) ? wObj.reserveAmmo : Number.isFinite(wObj.reserve) ? wObj.reserve : 0;
          if (wObj.isReloading) {
            ammoStr = "换弹中...";
          } else if (wid === "c4") {
            const planted = Number.isFinite(wObj.plantedC4Count) ? wObj.plantedC4Count : 0;
            ammoStr = planted > 0 ? `${mag} 剩余 · ${planted} 已埋设` : `${mag} 枚`;
            ammoLow = mag === 0 && planted === 0;
          } else {
            ammoStr = `${mag} / ${res}`;
            ammoLow = ammoUrgent || (mag === 0 && res === 0);
          }
        }
        if (ammoStr !== cache.ammoStr || ammoLow !== cache.ammoLow) {
          cache.ammoStr = ammoStr;
          cache.ammoLow = ammoLow;
          if (weaponAmmoEl) {
            weaponAmmoEl.textContent = ammoStr;
            weaponAmmoEl.classList.toggle("is-low", ammoLow);
          }
        }

        const hintStr =
          wid === "c4"
            ? "左键投掷粘性C4 · G 引爆 · K 补弹 · U 商城"
            : "1–6 切枪 · 右键瞄准 · 左键开火 · K 补弹";
        if (hintStr !== cache.hintStr) {
          cache.hintStr = hintStr;
          if (weaponHintEl) weaponHintEl.textContent = hintStr;
        }
      }
    }

    if (ammoUrgent !== cache.ammoUrgent) {
      cache.ammoUrgent = ammoUrgent;
      if (ammoBtnEl) ammoBtnEl.classList.toggle("is-urgent", ammoUrgent);
    }

    const showCrosshair = charActive && !phoneOpen;
    if (showCrosshair !== cache.crosshairVisible) {
      cache.crosshairVisible = showCrosshair;
      if (crosshairEl) crosshairEl.classList.toggle("is-visible", showCrosshair);
    }

    if (showCrosshair && crosshairEl) {
      const isAds = Boolean(state.isAiming);
      const isSprint = Boolean(state.isSprinting);
      if (isAds !== cache.isAds) {
        cache.isAds = isAds;
        crosshairEl.classList.toggle("is-ads", isAds);
      }
      const baseGap = isAds ? 3.5 : isSprint ? 11.5 : 7.0;
      const gap = Math.round((baseGap + recoilBoostPx) * 2) * 0.5;
      if (gap !== cache.gapPx) {
        cache.gapPx = gap;
        crosshairEl.style.setProperty("--ch-gap", `${gap}px`);
      }
    }

    // 4. Active Mission Objective Banner
    const m = state.activeMission || null;
    const mKey = m ? `${m.id}|${m.color || ""}|${m.reward || 0}` : "";
    if (mKey !== cache.missionKey) {
      cache.missionKey = mKey;
      if (missionEl) {
        missionEl.classList.toggle("is-active", Boolean(m));
        if (m) {
          missionEl.style.borderLeftColor = m.color || "#fbbf24";
          if (missionTitleEl) missionTitleEl.textContent = `${m.icon || "📋"} ${m.title}`;
          if (missionRewardEl) missionRewardEl.textContent = `+${fmtMoney(m.reward)}`;
        }
      }
    }
    const mObj = m ? String(m.objectiveText || "") : "";
    if (mObj !== cache.missionObj) {
      cache.missionObj = mObj;
      if (missionObjEl) missionObjEl.textContent = mObj;
    }

    // 5. Slim Emerald HP & Cyan Armor Bars (Bottom-Left above gtaRadar)
    const hp = Number.isFinite(state.hp) ? clamp(Math.round(state.hp), 0, 100) : 100;
    const armor = Number.isFinite(state.armor) ? clamp(Math.round(state.armor), 0, 100) : 100;
    const showVitals = charActive || Boolean(state.showVitals) || hp < 100 || armor < 100;
    if (showVitals !== cache.vitalsVisible) {
      cache.vitalsVisible = showVitals;
      if (vitalsEl) vitalsEl.classList.toggle("is-visible", showVitals);
    }
    if (showVitals) {
      if (hp !== cache.hp) {
        cache.hp = hp;
        if (hpValEl) hpValEl.textContent = String(hp);
        if (hpFillEl) {
          hpFillEl.style.transform = `scaleX(${(hp / 100).toFixed(3)})`;
          hpFillEl.classList.toggle("is-warn", hp < 45 && hp >= 20);
          hpFillEl.classList.toggle("is-crit", hp < 20);
        }
      }
      if (armor !== cache.armor) {
        cache.armor = armor;
        if (armorValEl) armorValEl.textContent = String(armor);
        if (armorFillEl) {
          armorFillEl.style.transform = `scaleX(${(armor / 100).toFixed(3)})`;
        }
      }
    }

    // 5b. Dynamic 5.5s Combo Streak Badge (Strictly visibility: hidden when combo === 0)
    const comboN = Number.isFinite(state.combo) ? Math.max(0, Math.round(state.combo)) : 0;
    const comboMult = Number.isFinite(state.comboMultiplier) && state.comboMultiplier >= 1.0 ? state.comboMultiplier : 1.0;
    const comboTier = comboN > 0 && typeof state.comboTierLabel === "string" ? state.comboTierLabel : "";
    const comboTimer01 = comboN > 0 ? clamp(Number(state.comboTimer01) || 0, 0, 1) : 0;
    const comboPct = Math.round(comboTimer01 * 1000) / 1000;

    if (comboEl) {
      const increased = comboN > cache.comboCount && comboN > 0;
      if (comboN !== cache.comboCount || comboMult !== cache.comboMult || comboTier !== cache.comboTier) {
        cache.comboCount = comboN;
        cache.comboMult = comboMult;
        cache.comboTier = comboTier;
        comboEl.classList.toggle("is-active", comboN > 0);
        if (comboN > 0) {
          if (comboCountEl) comboCountEl.textContent = `COMBO ×${comboN}`;
          if (comboMultEl) {
            const mStr = comboMult % 1 === 0 ? comboMult.toFixed(1) : comboMult.toFixed(2).replace(/0$/, "");
            comboMultEl.textContent = `${mStr}x 赏金`;
          }
          if (comboTierEl) {
            comboTierEl.textContent = comboTier;
            comboTierEl.classList.toggle("is-empty", !comboTier);
          }
          if (increased) {
            comboEl.classList.remove("is-pop");
            void comboEl.offsetWidth;
            comboEl.classList.add("is-pop");
            if (comboPopTimer) clearTimeout(comboPopTimer);
            comboPopTimer = setTimeout(() => {
              if (comboEl) comboEl.classList.remove("is-pop");
              comboPopTimer = null;
            }, 220);
          }
        }
      }
      if (comboPct !== cache.comboPct) {
        cache.comboPct = comboPct;
        if (comboFillEl) comboFillEl.style.transform = `scaleX(${comboPct.toFixed(3)})`;
      }
    }

    // 6. Bottom-Center Sleek Context Prompt Pill
    let promptHtml = "";
    let isCarjack = false;
    if (typeof state.contextPrompt === "string" && state.contextPrompt.trim()) {
      const rawPrompt = state.contextPrompt.trim();
      promptHtml = formatPromptText(rawPrompt);
      isCarjack = rawPrompt.includes("抢车") || rawPrompt.includes("上车") || rawPrompt.includes("驾驶");
    } else if (charActive && !phoneOpen) {
      if (state.nearCar && state.nearCar.label) {
        const verb = state.nearCar.isOwnCar ? "上车 / 驾驶" : "抢车 / 驾驶";
        promptHtml = `按 <kbd>F</kbd> ${verb} [${escapeHtml(state.nearCar.label)}]`;
        isCarjack = true;
      } else {
        promptHtml = `按 <kbd>P</kbd> 打开手机 · 按 <kbd>F</kbd> 抢车`;
      }
    }

    const promptKey = `${promptHtml}|${isCarjack ? 1 : 0}`;
    if (promptKey !== cache.promptKey) {
      cache.promptKey = promptKey;
      if (promptEl) {
        promptEl.classList.toggle("is-visible", Boolean(promptHtml));
        promptEl.classList.toggle("is-carjack", isCarjack);
        if (promptHtml) promptEl.innerHTML = promptHtml;
      }
    }
  }

  // Auto-subscribe to gameplay events if gameplay instance passed in
  if (gameplay && typeof gameplay.onEvent === "function") {
    unsubscribeGameplay = gameplay.onEvent((evt) => {
      if (!evt) return;
      if (evt.type === "mission_passed") {
        showMissionPassed({ title: evt.title, reward: evt.reward });
      } else if (evt.type === "mission_failed") {
        showMissionFailed({ title: evt.title, reason: evt.reason });
      } else if (evt.type === "property_income") {
        showToast(`+${fmtMoney(evt.amount)} 资产收益`, "ok", 3000);
      } else if (evt.type === "property_bought" && evt.property) {
        showToast(`🏢 已购置 ${evt.property.name} (+${fmtMoney(evt.property.incomePerCycle)}/30s)`, "gold", 3200);
      } else if (evt.type === "mission_phase" && evt.text) {
        showToast(evt.text, "gold", 3400);
      } else if (evt.type === "bribe_success") {
        showToast("⭐ 已贿赂 NYPD，通缉全部消除", "info", 2600);
      } else if (evt.type === "vehicle_delivered" && evt.vehicle) {
        showToast(`🚗 ${evt.vehicle.nameZh} 已送达身旁`, "info", 2600);
      } else if (evt.type === "ammo_refilled") {
        showToast(evt.text || "🎒 弹药、生命与护甲已全部补满", "ok", 2500);
      } else if (evt.type === "upgrade_unlocked" && evt.upgrade) {
        showToast(`✨ 已解锁永久升级：${evt.upgrade.name}`, "gold", 3400);
      } else if (evt.type === "crate_opened") {
        showCrateReveal(evt);
      } else if (evt.type === "positive_feedback") {
        showPositiveFeedback(evt);
      } else if (evt.type === "toast" && evt.text) {
        showToast(evt.text, evt.tone || "info", 2600);
      }
    });
  }

  function dispose() {
    if (unsubscribeGameplay) {
      unsubscribeGameplay();
      unsubscribeGameplay = null;
    }
    if (cashDeltaTimer) clearTimeout(cashDeltaTimer);
    if (toastTimer) clearTimeout(toastTimer);
    if (hitMarkerTimer) clearTimeout(hitMarkerTimer);
    if (hitFlashTimer) clearTimeout(hitFlashTimer);
    if (comboPopTimer) clearTimeout(comboPopTimer);
    if (splashTimer) clearTimeout(splashTimer);
    stopCrateSpinRaf();
    if (crateModalKeyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", crateModalKeyHandler, true);
      crateModalKeyHandler = null;
    }
    for (const t of feedPillTimers) clearTimeout(t);
    feedPillTimers.clear();
    if (rootEl && rootEl.parentNode) {
      rootEl.parentNode.removeChild(rootEl);
    }
    rootEl = null;
  }

  function setCrisisMode(enabled) {
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("nyc-crisis-mode", Boolean(enabled));
    }
  }

  return {
    update,
    setCrisisMode,
    showCashDelta,
    showToast,
    showCrateReveal,
    isCrateModalOpen,
    skipCrateAnimation,
    closeCrateModal,
    getCrateModalState,
    showMissionPassed,
    showMissionFailed,
    triggerHitMarker,
    triggerHitFlash,
    showPositiveFeedback,
    triggerRecoil,
    dispose,
  };
}

export default createGtaHud;
