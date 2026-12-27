/**
 * Precision Display-Harmonic Smooth Sync & 60.000 FPS Frame Pacer
 * + Adaptive GPU Headroom Governor for 1:1 Manhattan WebGL2 City
 *
 * Eliminates high-refresh-rate 2:3 pulldown judder (e.g. 12.2ms / 18.3ms alternating swings
 * when forcing 60 FPS on 163.9 Hz displays) while preserving classic strict 60.000 FPS lock:
 *  1) `"lock60"` (DEFAULT): Drift-compensated strict 60.000 FPS `[60..60]` hard lock with
 *     proactive adaptive `renderScale` governor (`1.0 -> 0.85` crisp floor, `0.78` safety net)
 *     that trims fill-rate BEFORE visible FPS dips below 60 and recovers smoothly with zero oscillation.
 *  2) `"harmonic"`: Auto-detects host display refresh rate `displayHz` from native rAF tick intervals
 *     and picks the cleanest exact integer VSync divisor `k = Math.max(1, Math.round(displayHz / 75))`
 *     placing `targetHz = displayHz / k` in `[60..90]` (with `>= 59.5 FPS` renderScale-first guard).
 *  3) `"unlocked"`: Native uncapped VSync.
 *
 * Pure ES module with zero DOM/Three.js dependencies and zero per-frame JS allocations.
 */

export const DEFAULT_SCALE_STEPS = Object.freeze([1.0, 0.94, 0.88, 0.85, 0.78]);
const MAX_SUSTAINED_CAP_MS = 120.0;
const RING_CAPACITY = 512;
const INTERVAL_RING_CAPACITY = 240;
const TICK_WINDOW = 15;
const VALID_SYNC_MODES = Object.freeze(["harmonic", "lock60", "unlocked"]);

export const PIXEL_BUDGETS = Object.freeze({
  ultra: 1_380_000,
  high: 1_100_000,
  balanced: 960_000,
  perf: 850_000,
});

const HARD_MAX_DPR = 1.5;
const HARD_MIN_DPR = 0.5;

/**
 * Computes a razor-sharp, GPU-safe maximum devicePixelRatio cap for any CSS viewport
 * and Windows/macOS DPI scaling factor (`1.0`, `1.25`, `1.5`, `2.0`).
 *
 * Prevents high-DPI displays (`1920x1080@150%`, `2560x1600@150%`, 4K) from exploding
 * native HalfFloat HDR framebuffer pixels to 4x-7x while keeping `1440x900@1.0` locked at `1.00`.
 *
 * @param {number} cssWidth Logical viewport width in CSS pixels
 * @param {number} cssHeight Logical viewport height in CSS pixels
 * @param {number} [rawDpr=1] Hardware `window.devicePixelRatio`
 * @param {string} [quality="ultra"] Quality tier: "ultra" | "high" | "balanced" | "perf"
 * @returns {number} Clamped optimal DPR in `[0.5, min(rawDpr, 1.5)]`
 */
export function computeOptimalMaxDpr(cssWidth, cssHeight, rawDpr = 1, quality = "ultra") {
  const w = Math.max(1, Number.isFinite(cssWidth) ? cssWidth : 1440);
  const h = Math.max(1, Number.isFinite(cssHeight) ? cssHeight : 900);
  const dprIn = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  const qKey = typeof quality === "string" ? quality.toLowerCase() : "ultra";
  const maxPixels = PIXEL_BUDGETS[qKey] || PIXEL_BUDGETS.ultra;

  const dprCeil = Math.min(dprIn, HARD_MAX_DPR);
  const budgetDpr = Math.sqrt(maxPixels / (w * h));
  const rawOptimal = Math.min(dprCeil, budgetDpr);

  // Floor to 3 decimal places so `w * h * dpr^2` strictly respects the pixel budget
  const quantized = Math.floor(rawOptimal * 1000 + 1e-9) / 1000;
  return Math.max(HARD_MIN_DPR, Math.min(dprCeil, quantized));
}

function defaultNow() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function medianOf(buffer, scratch, count) {
  if (count <= 0) return 0;
  for (let i = 0; i < count; i++) {
    const val = buffer[i];
    let j = i - 1;
    while (j >= 0 && scratch[j] > val) {
      scratch[j + 1] = scratch[j];
      j--;
    }
    scratch[j + 1] = val;
  }
  const mid = count >> 1;
  return (count & 1) === 1 ? scratch[mid] : 0.5 * (scratch[mid - 1] + scratch[mid]);
}

/**
 * Zero-allocation in-place Shellsort on `arr[0..n-1]` for rolling frame-time percentiles.
 */
function sortFloat64Prefix(arr, n) {
  for (let gap = n >> 1; gap > 0; gap >>= 1) {
    for (let i = gap; i < n; i++) {
      const temp = arr[i];
      let j = i;
      while (j >= gap && arr[j - gap] > temp) {
        arr[j] = arr[j - gap];
        j -= gap;
      }
      arr[j] = temp;
    }
  }
}

function percentileSorted(sorted, n, p) {
  if (n <= 0) return 0;
  if (n === 1) return sorted[0];
  const idx = p * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(n - 1, lo + 1);
  const frac = idx - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

/**
 * Computes the cleanest integer VSync divisor `k` such that `displayHz / k` sits in `[60..90]`:
 *  - 58..65 Hz  -> k=1 (60.0 FPS)
 *  - 115..125 Hz -> k=2 (60.0 FPS)
 *  - 140..150 Hz -> k=2 (72.0 FPS)
 *  - 160..170 Hz -> k=2 (82.0 FPS @ 164 Hz, exact 12.20ms dead-even!)
 *  - 235..245 Hz -> k=3 (80.0 FPS)
 */
export function computeBaseHarmonicDivisor(displayHz) {
  if (!Number.isFinite(displayHz) || displayHz <= 1) return 1;
  let k = Math.max(1, Math.round(displayHz / 75));
  if (displayHz / k > 90.5 && displayHz / (k + 1) >= 59.5) {
    k++;
  } else if (k > 1 && displayHz / k < 59.5 && displayHz / (k - 1) <= 90.5) {
    k--;
  }
  return k;
}

function normalizeSyncMode(mode) {
  if (typeof mode !== "string") return null;
  const m = mode.trim().toLowerCase();
  if (m === "harmonic" || m === "smooth" || m === "auto") return "harmonic";
  if (m === "lock60" || m === "60" || m === "locked60") return "lock60";
  if (m === "unlocked" || m === "uncapped" || m === "free" || m === "vsync") return "unlocked";
  return null;
}

export class FramePacer {
  /**
   * @param {Object} [options]
   * @param {number} [options.targetFps=60] Target framerate when locked (default 60.000)
   * @param {boolean} [options.locked=true] Whether 60 FPS lock is active (default true)
   * @param {boolean} [options.adaptiveScale=true] Enable adaptive GPU headroom governor
   * @param {number[]} [options.scaleSteps=[1.0, 0.92, 0.85, 0.78]] Render-scale ladder (descending)
   * @param {number} [options.leadFactor=0.48] Fraction of hostTickMs used as pre-deadline snap window
   * @param {number} [options.nativeRatio=0.90] hostTickMs >= targetFrameMs * nativeRatio renders every tick (15.0ms @ 60fps)
   * @param {number} [options.backgroundThresholdMs=100] Gap above which phase re-anchors without catch-up burst
   * @param {number} [options.workBudgetDownMs=13.5] EMA work ms threshold to step renderScale down
   * @param {number} [options.cadenceDownMs=17.2] EMA rendered interval ms threshold to step renderScale down
   * @param {number} [options.workBudgetUpMs=9.5] EMA work ms threshold to step renderScale back up
   * @param {number} [options.cadenceUpSlackMs=0.25] Allowed cadence slack above targetFrameMs when climbing up
   * @param {number} [options.scaleDownHoldMs=450] Sustained pressure duration before scaling down
   * @param {number} [options.scaleUpHoldMs=2000] Sustained headroom duration before scaling back up
   * @param {number} [options.scaleCooldownMs=1200] Minimum cooldown between renderScale changes
   * @param {number} [options.emaAlpha=0.12] Smoothing factor for work/cadence EMAs
   * @param {(newScale: number, prevScale: number, direction: "down" | "up" | "reset") => void} [options.onRenderScaleChange]
   */
  constructor(options = {}) {
    const rawTarget = Number(options.targetFps);
    this._lock60TargetFps = Number.isFinite(rawTarget) && rawTarget >= 10 && rawTarget <= 240 ? rawTarget : 60;
    this._targetFps = this._lock60TargetFps;
    this._targetFrameMs = 1000 / this._targetFps;
    this._fixedDt = 1 / this._targetFps;

    // Explicit 3-mode sync selector: "lock60" (DEFAULT) | "harmonic" | "unlocked"
    const explicitMode = normalizeSyncMode(options.syncMode);
    if (explicitMode) {
      this._syncMode = explicitMode;
    } else if (options.locked === false) {
      this._syncMode = "unlocked";
    } else {
      this._syncMode = "lock60";
    }
    this._locked = this._syncMode !== "unlocked";
    this._harmonicBaseDivisor = 1;
    this._harmonicDivisorOffset = 0;
    this._harmonicTargetSynced = false;

    this._adaptiveScale = options.adaptiveScale !== undefined ? Boolean(options.adaptiveScale) : true;
    const rawSteps = Array.isArray(options.scaleSteps) && options.scaleSteps.length > 0
      ? options.scaleSteps.map(Number).filter((v) => Number.isFinite(v) && v > 0.2 && v <= 1.0)
      : DEFAULT_SCALE_STEPS;
    this._scaleSteps = rawSteps.length > 0 ? rawSteps.slice().sort((a, b) => b - a) : Array.from(DEFAULT_SCALE_STEPS);
    this._minScaleBeforeSub60 = Number.isFinite(options.minRenderScale)
      ? Math.max(0.5, Math.min(1.0, options.minRenderScale))
      : 0.85;

    this._leadFactor = Number.isFinite(options.leadFactor) ? Math.max(0.1, Math.min(0.495, options.leadFactor)) : 0.48;
    this._nativeRatio = Number.isFinite(options.nativeRatio) ? Math.max(0.75, Math.min(0.98, options.nativeRatio)) : 0.90;
    this._backgroundThresholdMs = Number.isFinite(options.backgroundThresholdMs) ? Math.max(40, options.backgroundThresholdMs) : 100;
    this._catchupClampRatio = Number.isFinite(options.catchupClampRatio)
      ? Math.max(0.45, Math.min(0.95, options.catchupClampRatio))
      : 0.75;
    this._fpsWindowMs = Number.isFinite(options.fpsWindowMs)
      ? Math.max(500, Math.min(2000, options.fpsWindowMs))
      : 1250;

    // Adaptive GPU headroom governor thresholds (proactive 60.0 FPS protection + clean hysteresis!)
    // - In lock60: step down proactively when smoothed work EMA > 13.6ms (or cadence > 17.4ms for ~0.45s),
    //   and recover smoothly back toward 1.0 once work EMA stays < 10.0ms for 2.5s (3.6ms deadband -> 0 oscillation!).
    this._baseWorkSafeLockMs = Number.isFinite(options.workSafeLockMs) ? options.workSafeLockMs : 12.2;
    this._baseWorkBudgetDownMs = Number.isFinite(options.workBudgetDownMs) ? options.workBudgetDownMs : 13.6;
    this._baseWorkBudgetUpMs = Number.isFinite(options.workBudgetUpMs) ? options.workBudgetUpMs : 10.0;
    this._workSafeLockMs = this._baseWorkSafeLockMs;
    this._workBudgetDownMs = this._baseWorkBudgetDownMs;
    this._cadenceDownMs = Number.isFinite(options.cadenceDownMs)
      ? options.cadenceDownMs
      : this._targetFrameMs * (17.4 / (1000 / 60));
    this._cadenceHardSlipMs = Number.isFinite(options.cadenceHardSlipMs)
      ? options.cadenceHardSlipMs
      : this._targetFrameMs * (18.4 / (1000 / 60));
    this._explicitCadenceDownMs = Number.isFinite(options.cadenceDownMs) ? options.cadenceDownMs : null;
    this._explicitCadenceHardSlipMs = Number.isFinite(options.cadenceHardSlipMs) ? options.cadenceHardSlipMs : null;
    this._workBudgetUpMs = this._baseWorkBudgetUpMs;
    this._cadenceUpSlackMs = Number.isFinite(options.cadenceUpSlackMs) ? options.cadenceUpSlackMs : 0.30;
    this._scaleDownHoldMs = Number.isFinite(options.scaleDownHoldMs) ? options.scaleDownHoldMs : 450;
    this._scaleDownMinFrames = Number.isFinite(options.scaleDownMinFrames)
      ? Math.max(1, Math.floor(options.scaleDownMinFrames))
      : 25;
    this._scaleUpHoldMs = Number.isFinite(options.scaleUpHoldMs) ? options.scaleUpHoldMs : 2500;
    this._scaleUpMinFrames = Number.isFinite(options.scaleUpMinFrames)
      ? Math.max(1, Math.floor(options.scaleUpMinFrames))
      : 140;
    this._scaleCooldownMs = Number.isFinite(options.scaleCooldownMs) ? options.scaleCooldownMs : 1500;
    this._maxEmaIntervalMs = Number.isFinite(options.maxEmaIntervalMs) ? options.maxEmaIntervalMs : 28.0;
    this._hitchIgnoreMs = Number.isFinite(options.hitchIgnoreMs) ? options.hitchIgnoreMs : 42.0;
    this._emaAlpha = Number.isFinite(options.emaAlpha) ? Math.max(0.02, Math.min(0.5, options.emaAlpha)) : 0.12;
    this._cadenceEmaAlpha = Number.isFinite(options.cadenceEmaAlpha)
      ? Math.max(0.01, Math.min(0.25, options.cadenceEmaAlpha))
      : 0.09;
    this._onRenderScaleChange = typeof options.onRenderScaleChange === "function" ? options.onRenderScaleChange : null;

    // Pre-allocated typed buffers (zero per-frame GC allocations)
    this._allDeltas = new Float64Array(TICK_WINDOW);
    this._idleDeltas = new Float64Array(TICK_WINDOW);
    this._idleDeltaTimes = new Float64Array(TICK_WINDOW);
    this._fastDeltas = new Float64Array(TICK_WINDOW);
    this._scratch = new Float64Array(TICK_WINDOW);
    this._renderRing = new Float64Array(RING_CAPACITY);
    this._intervalRing = new Float64Array(INTERVAL_RING_CAPACITY);
    this._intervalScratch = new Float64Array(INTERVAL_RING_CAPACITY);

    // Reusable result object for beginFrame() (zero allocations)
    this._frameResult = {
      shouldRender: false,
      dt: this._fixedDt,
      fixedDt: this._fixedDt,
      actualDt: this._fixedDt,
      renderScale: this._scaleSteps[0],
      scaleChanged: false,
      frameIndex: 0,
    };

    // Cached renderer DPR state for applyScaleToRenderer()
    this._lastAppliedDpr = -1;
    this._lastAppliedW = -1;
    this._lastAppliedH = -1;

    this.reset();
  }

  /**
   * Resets pacing phase, rolling FPS ring buffer, and adaptive governor state.
   */
  reset() {
    this._initialized = false;
    this._hasLastRaf = false;
    this._lastRafMs = 0;
    this._prevTickRendered = false;

    // Host tick estimation buffers
    this._allDeltaHead = 0;
    this._allDeltaCount = 0;
    this._idleDeltaHead = 0;
    this._idleDeltaCount = 0;
    this._fastDeltaHead = 0;
    this._fastDeltaCount = 0;
    this._hostTickMs = 1000 / this._lock60TargetFps; // conservative default until rAF deltas arrive
    this._hasHostTickSample = false;
    this._highHzConfirmed = false;

    // Harmonic divisor state
    this._harmonicBaseDivisor = 1;
    this._harmonicDivisorOffset = 0;
    this._harmonicTargetSynced = false;
    this._applyTargetFpsInternal(this._lock60TargetFps);

    // Phase-locked deadline state
    this._nextDeadlineMs = 0;
    this._lastRenderedMs = 0;
    this._frameStartMs = 0;
    this._hasLastRendered = false;
    this._actualDt = this._fixedDt;

    // Rendered-frame timestamp & interval ring buffers
    this._ringHead = 0;
    this._ringCount = 0;
    this._intervalHead = 0;
    this._intervalCount = 0;
    this._renderedFramesTotal = 0;
    this._skippedTicksTotal = 0;

    // Governor state
    this._scaleIdx = 0;
    this._renderScale = this._scaleSteps[0];
    this._scaleChangedThisTick = false;
    this._emaWorkMs = 0;
    this._hasWorkSample = false;
    this._emaRenderedMs = this._targetFrameMs;
    this._overBudgetMs = 0;
    this._consecutiveSlowFrames = 0;
    this._underBudgetMs = 0;
    this._consecutiveHealthyFrames = 0;
    this._lastScaleChangeMs = -Infinity;
    this._lastScaleUpMs = -Infinity;
    this._upHoldMultiplier = 1.0;
    this._scaleAdjustments = 0;
    this._harmonicDivisorAdjustments = 0;
    this._postSpikeIgnoreFrames = 0;
    this._consecutiveOver30Intervals = 0;
    this._consecutiveOver30Work = 0;
    this._pendingGovernorEval = false;
    this._lastRenderedIntervalMs = this._targetFrameMs;

    // Eco idle throttle state (unfocused/blurred power-save without mutating syncMode or renderScale)
    this._ecoIdleFps = 0;
    this._ecoFrameMs = 0;
    this._ecoNextDeadlineMs = 0;
    this._hasEcoDeadline = false;
  }

  /**
   * Softly throttles frame cadence to `fps` when unfocused/blurred without disturbing
   * `renderScale`, `syncMode`, or learned host display refresh rate.
   * Pass `0` (or falsy) to disable eco mode and resume normal pacing cleanly.
   *
   * @param {number} fps Target idle cap (e.g. 15) or 0 to disable
   * @returns {number} Active eco target FPS (0 when disabled)
   */
  setEcoIdleFps(fps) {
    const raw = Number(fps);
    const next = Number.isFinite(raw) && raw > 0 ? Math.max(1, Math.min(60, raw)) : 0;
    if (next === this._ecoIdleFps) return this._ecoIdleFps;

    const wasEco = this._ecoIdleFps > 0;
    this._ecoIdleFps = next;
    this._ecoFrameMs = next > 0 ? 1000 / next : 0;
    this._ecoNextDeadlineMs = 0;
    this._hasEcoDeadline = false;

    // Reset transient overload/phase timers so eco intervals never trigger renderScale drops
    this._pendingGovernorEval = false;
    this._overBudgetMs = 0;
    this._consecutiveSlowFrames = 0;
    this._underBudgetMs = 0;
    this._consecutiveHealthyFrames = 0;
    this._consecutiveOver30Intervals = 0;
    this._consecutiveOver30Work = 0;
    this._postSpikeIgnoreFrames = 8;

    if (wasEco && next === 0) {
      // Clean resume to normal syncMode without stale eco timestamps, dt jump, or lost hostTickMs
      this._initialized = false;
      this._hasLastRaf = false;
      this._lastRafMs = 0;
      this._prevTickRendered = false;
      this._allDeltaHead = 0;
      this._allDeltaCount = 0;
      this._fastDeltaHead = 0;
      this._fastDeltaCount = 0;
      this._hasLastRendered = false;
      this._actualDt = this._fixedDt;
      this._lastRenderedIntervalMs = this._targetFrameMs;
      this._emaRenderedMs = this._targetFrameMs;
      this._ringHead = 0;
      this._ringCount = 0;
      this._intervalHead = 0;
      this._intervalCount = 0;
    }
    return this._ecoIdleFps;
  }

  isEcoMode() {
    return this._ecoIdleFps > 0;
  }

  getEcoTargetFps() {
    return this._ecoIdleFps;
  }

  /**
   * Re-anchors frame deadline phase cleanly after returning from a hidden tab or long pause.
   * Clears stale `lastTickMs` gap history, resets governor pressure timers, and prevents ANY
   * `dt` jump, catch-up burst, or spurious `renderScale` drop while keeping learned displayHz.
   *
   * @param {number} [now=performance.now()] Current high-resolution timestamp in ms
   */
  resetPhase(now = defaultNow()) {
    const tNow = Number.isFinite(now) ? now : defaultNow();
    const activeFrameMs = this._ecoIdleFps > 0 ? this._ecoFrameMs : this._targetFrameMs;

    this._initialized = false;
    this._hasLastRaf = false;
    this._lastRafMs = 0;
    this._prevTickRendered = false;
    this._allDeltaHead = 0;
    this._allDeltaCount = 0;
    this._fastDeltaHead = 0;
    this._fastDeltaCount = 0;

    this._nextDeadlineMs = tNow + activeFrameMs;
    this._ecoNextDeadlineMs = tNow + (this._ecoFrameMs > 0 ? this._ecoFrameMs : this._targetFrameMs);
    this._hasEcoDeadline = false;
    this._lastRenderedMs = tNow;
    this._frameStartMs = tNow;
    this._hasLastRendered = false;
    this._actualDt = this._fixedDt;
    this._lastRenderedIntervalMs = this._targetFrameMs;
    this._emaRenderedMs = this._targetFrameMs;

    this._ringHead = 0;
    this._ringCount = 0;
    this._intervalHead = 0;
    this._intervalCount = 0;

    this._overBudgetMs = 0;
    this._consecutiveSlowFrames = 0;
    this._underBudgetMs = 0;
    this._consecutiveHealthyFrames = 0;
    this._consecutiveOver30Intervals = 0;
    this._consecutiveOver30Work = 0;
    this._postSpikeIgnoreFrames = 8;
    this._pendingGovernorEval = false;
    this._scaleChangedThisTick = false;
  }

  /**
   * Updates target FPS, targetFrameMs, fixedDt, and proportional governor budgets (0 GC).
   */
  _applyTargetFpsInternal(fps) {
    const safeFps = Number.isFinite(fps) && fps >= 10 && fps <= 360 ? fps : 60;
    this._targetFps = safeFps;
    this._targetFrameMs = 1000 / safeFps;
    this._fixedDt = 1 / safeFps;

    // Keep exact calibrated 60 FPS thresholds when targetFrameMs >= 16.0ms;
    // for high-Hz harmonic modes (e.g. 82 FPS = 12.195ms @ 164 Hz), tune budgets cleanly:
    //  - safe < 10.2ms (0.836x), step down > 11.4ms (0.935x), recover < 9.6ms (0.787x)!
    const ref60Ms = 1000 / 60;
    if (this._syncMode === "harmonic" && this._targetFrameMs < 16.0) {
      this._workSafeLockMs = this._targetFrameMs * 0.836;
      this._workBudgetDownMs = this._targetFrameMs * 0.935;
      this._workBudgetUpMs = this._targetFrameMs * 0.787;
      this._cadenceDownMs = this._explicitCadenceDownMs !== null
        ? this._explicitCadenceDownMs
        : this._targetFrameMs * (17.8 / ref60Ms);
      this._cadenceHardSlipMs = this._explicitCadenceHardSlipMs !== null
        ? this._explicitCadenceHardSlipMs
        : this._targetFrameMs * (18.8 / ref60Ms);
    } else {
      const budgetRatio = this._targetFrameMs < 16.0 ? (this._targetFrameMs / ref60Ms) : 1.0;
      this._workSafeLockMs = this._baseWorkSafeLockMs * budgetRatio;
      this._workBudgetDownMs = this._baseWorkBudgetDownMs * budgetRatio;
      this._workBudgetUpMs = this._baseWorkBudgetUpMs * budgetRatio;
      this._cadenceDownMs = this._explicitCadenceDownMs !== null
        ? this._explicitCadenceDownMs
        : this._targetFrameMs * (17.4 / ref60Ms);
      this._cadenceHardSlipMs = this._explicitCadenceHardSlipMs !== null
        ? this._explicitCadenceHardSlipMs
        : this._targetFrameMs * (18.4 / ref60Ms);
    }
  }

  /**
   * Recomputes active harmonic target FPS = displayHz / (baseK + offset) from detected hostTickMs.
   */
  _syncHarmonicTarget() {
    if (!this._hasHostTickSample || this._hostTickMs <= 0.5) return;
    const displayHz = 1000 / this._hostTickMs;
    if (this._syncMode === "unlocked") {
      this._harmonicBaseDivisor = 1;
      this._harmonicDivisorOffset = 0;
      this._applyTargetFpsInternal(displayHz);
      return;
    }
    if (this._syncMode !== "harmonic") return;

    const prevBase = this._harmonicBaseDivisor;
    const prevTargetMs = this._targetFrameMs;
    const baseK = computeBaseHarmonicDivisor(displayHz);
    this._harmonicBaseDivisor = baseK;

    // Clamp offset so target never drops below ~30 FPS
    const maxOffset = Math.max(0, Math.floor(displayHz / 29.5) - baseK);
    if (this._harmonicDivisorOffset > maxOffset) this._harmonicDivisorOffset = maxOffset;

    const effK = baseK + this._harmonicDivisorOffset;
    const nextTargetFrameMs = this._hostTickMs * effK;
    if (this._harmonicTargetSynced && prevBase === baseK && Math.abs(nextTargetFrameMs - prevTargetMs) <= 1e-4) {
      return;
    }
    const nextTargetFps = 1000 / nextTargetFrameMs;
    this._applyTargetFpsInternal(nextTargetFps);

    // On initial displayHz detection OR base divisor change (e.g. recovering from slow boot stall
    // ticks into true 163.93 Hz k=2!), re-anchor deadline immediately for dead-even harmonic beats!
    if (!this._harmonicTargetSynced || prevBase !== baseK) {
      this._harmonicTargetSynced = true;
      if (this._hasLastRendered && Math.abs(nextTargetFrameMs - prevTargetMs) > 0.25) {
        this._nextDeadlineMs = this._lastRenderedMs + this._targetFrameMs;
        this._emaRenderedMs = this._targetFrameMs;
        this._consecutiveSlowFrames = 0;
        this._overBudgetMs = 0;
      }
    }
  }

  /**
   * Records a rAF tick delta and maintains an accurate median estimate of hardware `hostTickMs`.
   * Distinguishes pure idle (post-skip) ticks from post-render ticks so high-Hz monitors
   * (e.g. 164 Hz = 6.098 ms) stay accurately locked even when GPU work spans 2 VSync ticks,
   * while NEVER deadlocking if slow boot/stall frames initially seeded `_hostTickMs > 15ms`!
   */
  _recordRafTick(now) {
    if (!this._hasLastRaf) {
      this._hasLastRaf = true;
      this._lastRafMs = now;
      return;
    }

    const delta = now - this._lastRafMs;
    this._lastRafMs = now;

    if (delta <= 0.5 || delta > this._backgroundThresholdMs) {
      return;
    }

    this._allDeltas[this._allDeltaHead] = delta;
    this._allDeltaHead = (this._allDeltaHead + 1) % TICK_WINDOW;
    if (this._allDeltaCount < TICK_WINDOW) this._allDeltaCount++;

    const ref60FrameMs = 1000 / this._lock60TargetFps;
    const instantHighHzThresh = ref60FrameMs * 0.66; // ~11.0 ms (impossible on 60 Hz!)

    // Fast-tick recovery & high-Hz detector:
    // NEVER reject a faster valid hardware VSync tick (3.5..13.5ms)!
    // - If no host tick yet and delta < 11.0ms (and >= 3.5ms), adopt immediately as high-Hz.
    // - If slow boot/stall deltas seeded `_hostTickMs > 15ms` (or double-VSync seeded `_hostTickMs`
    //   above the true VSync period), collect genuine fast ticks (`3.5 <= delta < hostTickMs * 0.78`);
    //   once >= 6 fast ticks arrive, immediately re-seed `_hostTickMs` to their median, purge stale
    //   slow idle deltas, lock `_highHzConfirmed = (_hostTickMs < 13.5)`, and recompute `k` cleanly!
    const isValidFastTick = delta >= 3.5 && delta <= 13.5;
    if (!this._hasHostTickSample && delta >= 3.5 && delta < instantHighHzThresh) {
      this._hostTickMs = delta;
      this._hasHostTickSample = true;
      this._highHzConfirmed = true;
    } else if (
      this._hasHostTickSample &&
      delta >= 3.5 &&
      delta < this._hostTickMs * 0.78 &&
      (this._hostTickMs > 15.0 || isValidFastTick)
    ) {
      this._fastDeltas[this._fastDeltaHead] = delta;
      this._fastDeltaHead = (this._fastDeltaHead + 1) % TICK_WINDOW;
      if (this._fastDeltaCount < TICK_WINDOW) this._fastDeltaCount++;

      if (this._fastDeltaCount >= 6) {
        const fastMed = medianOf(this._fastDeltas, this._scratch, this._fastDeltaCount);
        if (fastMed >= 3.5 && fastMed < this._hostTickMs * 0.85) {
          this._hostTickMs = fastMed;
          this._hasHostTickSample = true;
          this._highHzConfirmed = fastMed < 13.5;
          // Purge stale slow boot/stall idle samples so they cannot pull `_hostTickMs` back up
          this._idleDeltaHead = 0;
          this._idleDeltaCount = 0;
          this._fastDeltaHead = 0;
          this._fastDeltaCount = 0;
          if (this._syncMode === "harmonic" || this._syncMode === "unlocked") {
            this._syncHarmonicTarget();
          }
          return;
        }
      }
    } else if (this._highHzConfirmed && this._hostTickMs < 13.5 && delta >= 3.5 && delta < this._hostTickMs) {
      // Gently track slight genuine faster tick convergence within confirmed high-Hz band
      if (delta >= this._hostTickMs * 0.78) {
        this._fastDeltaCount = 0;
      }
    }

    // Strictly guard `_idleDeltas` against slow double-VSync / browser stall / GPU-busy outliers
    // ONLY once high-Hz hardware VSync is genuinely confirmed (`_highHzConfirmed && _hostTickMs < 13.5`).
    // Never reject faster valid hardware ticks (>= 3.5ms); only reject slow outliers (> hostTickMs * 1.45)
    // and implausible sub-3.5ms jitter glitches!
    if (!this._prevTickRendered) {
      let acceptIdleSample = delta >= 3.5;
      if (acceptIdleSample && this._highHzConfirmed && this._hostTickMs < 13.5) {
        const maxCleanIdleMs = Math.min(20.0, this._hostTickMs * 1.45);
        if (delta > maxCleanIdleMs) {
          acceptIdleSample = false;
        }
      }
      if (acceptIdleSample) {
        this._idleDeltas[this._idleDeltaHead] = delta;
        this._idleDeltaTimes[this._idleDeltaHead] = now;
        this._idleDeltaHead = (this._idleDeltaHead + 1) % TICK_WINDOW;
        if (this._idleDeltaCount < TICK_WINDOW) this._idleDeltaCount++;
      }
    }

    // Prefer clean idle (post-skip) deltas for exact hardware VSync tick interval; keep them persistent
    // across heavy GPU stretches (only cleared on reset() or fast-tick recovery).
    if (this._idleDeltaCount >= 2) {
      const idleMed = medianOf(this._idleDeltas, this._scratch, this._idleDeltaCount);
      const confirmedHighHz = this._highHzConfirmed && this._hostTickMs < 13.5;
      if (
        !confirmedHighHz ||
        (idleMed >= 3.5 && idleMed <= Math.min(20.0, this._hostTickMs * 1.45))
      ) {
        this._hostTickMs = idleMed;
        this._hasHostTickSample = true;
        if (this._hostTickMs >= 3.5 && this._hostTickMs < 13.5) {
          this._highHzConfirmed = true;
        }
      }
    } else if (this._allDeltaCount > 0) {
      const med = medianOf(this._allDeltas, this._scratch, this._allDeltaCount);
      const confirmedHighHz = this._highHzConfirmed && this._hostTickMs < 13.5;
      if (confirmedHighHz) {
        if (med >= 3.5 && med < this._hostTickMs) {
          this._hostTickMs = med;
        }
      } else {
        this._hostTickMs = med;
        if (this._allDeltaCount >= 3 && med >= 3.5 && med < 13.5) {
          this._highHzConfirmed = true;
        }
      }
      this._hasHostTickSample = true;
    }

    if (this._syncMode === "harmonic" || this._syncMode === "unlocked") {
      this._syncHarmonicTarget();
    }
  }

  /**
   * Commits a rendered frame timestamp into the rolling 1.0s ring buffer and updates cadence EMA.
   */
  _commitRender(now) {
    if (this._hasLastRendered) {
      const interval = now - this._lastRenderedMs;
      const backgroundPauseCutoff = Math.max(250.0, this._backgroundThresholdMs * 2.5);
      if (interval > 30.0 && interval <= backgroundPauseCutoff) {
        this._consecutiveOver30Intervals++;
        if (this._consecutiveOver30Intervals === 1) {
          // Single isolated >30ms frame: guard next 8 frames against 1-frame OS/teleport hiccup
          this._postSpikeIgnoreFrames = Math.max(this._postSpikeIgnoreFrames, 8);
          this._consecutiveSlowFrames = 0;
          this._overBudgetMs = 0;
        } else {
          // 2+ consecutive >30ms frames: real sustained slowness (NOT a 1-frame OS blip!)
          this._postSpikeIgnoreFrames = 0;
        }
      } else {
        this._consecutiveOver30Intervals = 0;
      }

      const sustainedSlowInterval = this._consecutiveOver30Intervals >= 2;
      if (
        interval > 0.5 &&
        (interval <= this._backgroundThresholdMs || (sustainedSlowInterval && interval <= backgroundPauseCutoff))
      ) {
        const cappedInterval = Math.min(interval, MAX_SUSTAINED_CAP_MS);
        this._actualDt = cappedInterval * 0.001;
        this._lastRenderedIntervalMs = cappedInterval;
        // Record honest frame interval (capped <= 120ms for sustained slow frames) for rolling p50/p95/p99 telemetry
        this._intervalRing[this._intervalHead] = cappedInterval;
        this._intervalHead = (this._intervalHead + 1) % INTERVAL_RING_CAPACITY;
        if (this._intervalCount < INTERVAL_RING_CAPACITY) this._intervalCount++;

        // Reject ONLY single isolated OS / screenshot stalls (> min(42ms, 2.4x targetFrameMs));
        // on 2+ consecutive >30ms frames, feed capped intervals (<= 120ms) honestly into `_emaRenderedMs`!
        const effHitchIgnoreMs = Math.min(this._hitchIgnoreMs, this._targetFrameMs * 2.4);
        const effMaxEmaMs = Math.min(this._maxEmaIntervalMs, this._targetFrameMs * 1.68);
        if (sustainedSlowInterval || interval <= effHitchIgnoreMs) {
          const emaSample = sustainedSlowInterval ? cappedInterval : Math.min(interval, effMaxEmaMs);
          if (this._renderedFramesTotal <= 1) {
            this._emaRenderedMs = emaSample;
          } else {
            this._emaRenderedMs += (emaSample - this._emaRenderedMs) * this._cadenceEmaAlpha;
          }
        }
      } else {
        this._actualDt = this._fixedDt;
        this._lastRenderedIntervalMs = this._targetFrameMs;
      }
    } else {
      this._actualDt = this._fixedDt;
      this._lastRenderedIntervalMs = this._targetFrameMs;
    }

    this._hasLastRendered = true;
    this._lastRenderedMs = now;
    this._frameStartMs = now;

    this._renderRing[this._ringHead] = now;
    this._ringHead = (this._ringHead + 1) % RING_CAPACITY;
    if (this._ringCount < RING_CAPACITY) this._ringCount++;

    this._renderedFramesTotal++;
    this._prevTickRendered = true;
    this._pendingGovernorEval = true;
  }

  /**
   * Evaluates adaptive GPU headroom governor (and harmonic divisor k -> k+1 fallback)
   * with asymmetric hold timers & cooldown hysteresis.
   */
  _evaluateGovernor(now, intervalMs) {
    this._scaleChangedThisTick = false;
    if (this._ecoIdleFps > 0) {
      return false;
    }
    const isHarmonic = this._syncMode === "harmonic";
    const canScale = this._adaptiveScale && this._scaleSteps.length > 1;
    if (!this._locked || (!canScale && !isHarmonic)) {
      return false;
    }
    // Wait a brief warm-up of 12 rendered frames so startup shader compile doesn't thrash DPR/divisor
    if (this._renderedFramesTotal < 12) {
      return false;
    }

    const maxGovIntervalMs = Math.max(this._backgroundThresholdMs, MAX_SUSTAINED_CAP_MS);
    const dtMs = intervalMs > 0 && intervalMs <= maxGovIntervalMs
      ? intervalMs
      : this._targetFrameMs;

    // Proactive 60.0 FPS protection:
    // - In lock60: trigger pressure whenever smoothed work EMA > 13.6ms OR sustained rolling cadence EMA > 17.4ms
    //   (catches BOTH CPU/draw-call pressure AND async GPU queue backpressure before visible FPS drops!).
    // - In harmonic: retain anti-jitter workSafe lock zone for high-Hz beat tolerance.
    const workSafe = this._hasWorkSample && this._emaWorkMs < this._workSafeLockMs;
    const workHigh = this._hasWorkSample && this._emaWorkMs > this._workBudgetDownMs;
    const cadenceSlip = isHarmonic
      ? (workSafe
          ? (this._emaRenderedMs > this._cadenceHardSlipMs && dtMs > this._targetFrameMs * 1.18)
          : this._emaRenderedMs > this._cadenceDownMs)
      : this._emaRenderedMs > this._cadenceDownMs;
    const ignoreSpikeOverload = this._postSpikeIgnoreFrames > 0;
    if (ignoreSpikeOverload) {
      this._postSpikeIgnoreFrames--;
    }
    const underPressure = !ignoreSpikeOverload && (workHigh || cadenceSlip);

    // When stepped down in harmonic mode (k+1), require GPU work below 0.787x of the faster
    // harmonic frame budget (< 9.6ms @ 82 FPS) before accumulating upward recovery headroom!
    const fasterHarmonicWorkUpMs =
      isHarmonic && this._harmonicDivisorOffset > 0 && this._hasHostTickSample
        ? this._hostTickMs * (this._harmonicBaseDivisor + this._harmonicDivisorOffset - 1) * 0.787
        : this._workBudgetUpMs;
    const workHealthy = !this._hasWorkSample || this._emaWorkMs < Math.min(this._workBudgetUpMs, fasterHarmonicWorkUpMs);
    const cadenceHealthy = this._emaRenderedMs <= this._targetFrameMs + this._cadenceUpSlackMs;
    const canClimbUp = this._scaleIdx > 0 || (isHarmonic && this._harmonicDivisorOffset > 0);
    const hasHeadroom = workHealthy && cadenceHealthy;

    if (underPressure) {
      this._consecutiveSlowFrames++;
      this._overBudgetMs += dtMs;
      this._underBudgetMs = 0;
      this._consecutiveHealthyFrames = 0;
    } else {
      this._consecutiveSlowFrames = 0;
      this._overBudgetMs = Math.max(0, this._overBudgetMs - dtMs * 0.5);
      if (hasHeadroom && canClimbUp) {
        this._underBudgetMs += dtMs;
        this._consecutiveHealthyFrames++;
      } else {
        this._underBudgetMs = 0;
        this._consecutiveHealthyFrames = 0;
      }
    }

    const sinceLastChangeMs = now - this._lastScaleChangeMs;

    // Harmonic divisor recovery (k+1 -> k): smoothly recover after >= 40 clean frames (< 9.6ms @ 82 FPS)
    // scaled by ping-pong backoff `_upHoldMultiplier`, preventing both stuck k=3 and rapid hunting!
    if (
      isHarmonic &&
      this._harmonicDivisorOffset > 0 &&
      this._hasHostTickSample &&
      sinceLastChangeMs >= 1200
    ) {
      const requiredHarmonicUpFrames = Math.round(40 * this._upHoldMultiplier);
      if (this._consecutiveHealthyFrames >= requiredHarmonicUpFrames) {
        const fasterFrameMs = this._hostTickMs * (this._harmonicBaseDivisor + this._harmonicDivisorOffset - 1);
        if (!this._hasWorkSample || this._emaWorkMs < fasterFrameMs * 0.787) {
          this._harmonicDivisorOffset--;
          this._syncHarmonicTarget();
          this._nextDeadlineMs = now + this._targetFrameMs;
          this._lastScaleChangeMs = now;
          this._lastScaleUpMs = now;
          this._overBudgetMs = 0;
          this._consecutiveSlowFrames = 0;
          this._underBudgetMs = 0;
          this._consecutiveHealthyFrames = 0;
          this._harmonicDivisorAdjustments++;
          return false;
        }
      }
    }

    const cooldownElapsed = sinceLastChangeMs >= this._scaleCooldownMs;
    if (!cooldownElapsed) {
      return false;
    }

    // Step DOWN ONLY after sustained pressure (>= 450ms AND >= 30 frames in harmonic / >= 25 in lock60;
    // when 2+ consecutive frames exceed 30ms, scale frame count floor to actual slow frame rate so ~450ms
    // of real sustained slow frames e.g. 10-12x 45ms immediately triggers protective renderScale step-down!)
    const baseMinSlowFrames = isHarmonic ? Math.max(this._scaleDownMinFrames, 30) : this._scaleDownMinFrames;
    const sustainedSlow = this._consecutiveOver30Intervals >= 2 || this._consecutiveOver30Work >= 2;
    const minSlowFrames = sustainedSlow
      ? Math.max(4, Math.min(baseMinSlowFrames, Math.floor(this._scaleDownHoldMs / Math.max(this._emaRenderedMs, dtMs, this._targetFrameMs))))
      : baseMinSlowFrames;
    if (
      this._consecutiveSlowFrames >= minSlowFrames &&
      this._overBudgetMs >= this._scaleDownHoldMs
    ) {
      const displayHz = this._hasHostTickSample && this._hostTickMs > 0.5 ? (1000 / this._hostTickMs) : this._targetFps;
      const nextHarmonicK = this._harmonicBaseDivisor + this._harmonicDivisorOffset + 1;
      const nextHarmonicFps = displayHz / nextHarmonicK;
      const dropsBelow60 = nextHarmonicFps < 59.5;
      const scaleFloor = Math.max(this._minScaleBeforeSub60, this._scaleSteps[this._scaleSteps.length - 1]);
      // Protect >= 60 FPS: whenever stepping harmonicK would drop below 59.5 FPS (e.g. 166.67 / 3 = 55.56 FPS),
      // require adaptive renderScale to step down FIRST (down to minRenderScale <= 0.85) before allowing
      // harmonicK to drop below 60 FPS!
      const mustScaleDownFirst =
        dropsBelow60 &&
        canScale &&
        this._scaleIdx < this._scaleSteps.length - 1 &&
        this._renderScale > scaleFloor + 1e-4;
      const canStepHarmonicDown =
        isHarmonic &&
        this._hasHostTickSample &&
        nextHarmonicFps >= 29.5 &&
        !mustScaleDownFirst;
      const severeHarmonicOverrun =
        isHarmonic &&
        ((this._hasWorkSample && this._emaWorkMs > this._targetFrameMs * 0.935) ||
          this._emaRenderedMs > this._targetFrameMs * 1.15);

      // Prefer stepping harmonic divisor k -> k+1 only when staying >= 60 FPS OR after adaptive renderScale
      // has already stepped down to protect >= 60 FPS (or when adaptive renderScale is disabled/exhausted).
      if (canStepHarmonicDown && (severeHarmonicOverrun || !canScale || this._scaleIdx >= this._scaleSteps.length - 1)) {
        if ((now - this._lastScaleUpMs) < 15000) {
          this._upHoldMultiplier = Math.min(3.0, this._upHoldMultiplier * 1.75);
        }
        this._harmonicDivisorOffset++;
        this._syncHarmonicTarget();
        this._nextDeadlineMs = now + this._targetFrameMs;
        this._lastScaleChangeMs = now;
        this._overBudgetMs = 0;
        this._consecutiveSlowFrames = 0;
        this._underBudgetMs = 0;
        this._consecutiveHealthyFrames = 0;
        this._harmonicDivisorAdjustments++;
        return false;
      }

      if (canScale && this._scaleIdx < this._scaleSteps.length - 1) {
        // Hold crisp 0.85 minimum floor for standard proactive protection; only drop into the
        // extreme safety net (< 0.85, e.g. 0.78) under genuine severe overload (> 15.6ms work or > 18.4ms cadence).
        const nextScale = this._scaleSteps[this._scaleIdx + 1];
        const isExtremeSafetyNetStep = nextScale < this._minScaleBeforeSub60 - 1e-4;
        const extremeOverload =
          (this._hasWorkSample && this._emaWorkMs > this._targetFrameMs * 0.935) ||
          this._emaRenderedMs > this._cadenceHardSlipMs;
        if (isExtremeSafetyNetStep && !extremeOverload) {
          return false;
        }
        // Ping-pong dampener: if we climbed up within the last 15s and immediately dropped again,
        // extend upward hold time (up to 3x) so renderScale locks steadily without hunting!
        if ((now - this._lastScaleUpMs) < 15000) {
          this._upHoldMultiplier = Math.min(3.0, this._upHoldMultiplier * 1.75);
        }
        const prevScale = this._renderScale;
        this._scaleIdx++;
        this._renderScale = this._scaleSteps[this._scaleIdx];
        this._lastScaleChangeMs = now;
        this._overBudgetMs = 0;
        this._consecutiveSlowFrames = 0;
        this._underBudgetMs = 0;
        this._consecutiveHealthyFrames = 0;
        this._scaleAdjustments++;
        this._scaleChangedThisTick = true;
        if (this._onRenderScaleChange) {
          this._onRenderScaleChange(this._renderScale, prevScale, "down");
        }
        return true;
      }
    }

    // Step UP renderScale smoothly ONLY after sustained headroom (>= 2.5s * backoff & >= 140 healthy frames)
    const requiredUpHoldMs = this._scaleUpHoldMs * this._upHoldMultiplier;
    const requiredUpFrames = Math.round(this._scaleUpMinFrames * this._upHoldMultiplier);
    if (
      this._underBudgetMs >= requiredUpHoldMs &&
      this._consecutiveHealthyFrames >= requiredUpFrames
    ) {
      if (canScale && this._scaleIdx > 0) {
        const prevScale = this._renderScale;
        this._scaleIdx--;
        this._renderScale = this._scaleSteps[this._scaleIdx];
        this._lastScaleChangeMs = now;
        this._lastScaleUpMs = now;
        this._overBudgetMs = 0;
        this._consecutiveSlowFrames = 0;
        this._underBudgetMs = 0;
        this._consecutiveHealthyFrames = 0;
        this._scaleAdjustments++;
        this._scaleChangedThisTick = true;
        if (this._onRenderScaleChange) {
          this._onRenderScaleChange(this._renderScale, prevScale, "up");
        }
        return true;
      }
    }

    return false;
  }

  /**
   * Decides whether the current `requestAnimationFrame(now)` callback should render a frame.
   * Call once at the top of the rAF loop. Zero allocations.
   *
   * @param {number} [now=performance.now()] High-resolution rAF timestamp in milliseconds
   * @returns {boolean} True to simulate & render this frame, false to skip cleanly
   */
  shouldRender(now = defaultNow()) {
    // Eco idle throttle path: softly caps unfocused cadence to 1000/ecoIdleFps ms
    // without disturbing syncMode, renderScale, governor pressure, or learned hostTickMs.
    if (this._ecoIdleFps > 0) {
      this._pendingGovernorEval = false;
      this._scaleChangedThisTick = false;
      const ecoFrameMs = this._ecoFrameMs;
      const ecoLeadMs = Math.min(this._hostTickMs * 0.45, ecoFrameMs * 0.25);
      const staleGapMs = Math.max(this._backgroundThresholdMs, ecoFrameMs * 2.5);

      if (
        !this._hasEcoDeadline ||
        (now - this._lastRenderedMs) > staleGapMs ||
        (now - this._lastRenderedMs) < -this._backgroundThresholdMs
      ) {
        this._hasEcoDeadline = true;
        this._ecoNextDeadlineMs = now + ecoFrameMs;
        this._nextDeadlineMs = this._ecoNextDeadlineMs;
        this._actualDt = this._fixedDt;
        this._lastRenderedIntervalMs = ecoFrameMs;
        this._hasLastRendered = true;
        this._lastRenderedMs = now;
        this._frameStartMs = now;
        this._renderRing[this._ringHead] = now;
        this._ringHead = (this._ringHead + 1) % RING_CAPACITY;
        if (this._ringCount < RING_CAPACITY) this._ringCount++;
        this._renderedFramesTotal++;
        this._prevTickRendered = true;
        return true;
      }

      if (now < this._ecoNextDeadlineMs - ecoLeadMs) {
        this._prevTickRendered = false;
        this._skippedTicksTotal++;
        return false;
      }

      if ((now - this._ecoNextDeadlineMs) > ecoFrameMs * 0.5) {
        this._ecoNextDeadlineMs = now + ecoFrameMs;
      } else {
        this._ecoNextDeadlineMs += ecoFrameMs;
      }
      this._nextDeadlineMs = this._ecoNextDeadlineMs;
      const ecoInterval = now - this._lastRenderedMs;
      this._actualDt = ecoInterval > 0.5 && ecoInterval <= staleGapMs ? ecoInterval * 0.001 : this._fixedDt;
      this._lastRenderedIntervalMs = ecoInterval > 0.5 && ecoInterval <= staleGapMs ? ecoInterval : ecoFrameMs;
      this._hasLastRendered = true;
      this._lastRenderedMs = now;
      this._frameStartMs = now;
      this._renderRing[this._ringHead] = now;
      this._ringHead = (this._ringHead + 1) % RING_CAPACITY;
      if (this._ringCount < RING_CAPACITY) this._ringCount++;
      this._renderedFramesTotal++;
      this._prevTickRendered = true;
      return true;
    }

    // If caller didn't invoke endFrame() on the previous rendered frame, still evaluate cadence governor
    if (this._pendingGovernorEval && this._hasLastRendered) {
      this._evaluateGovernor(this._lastRenderedMs, this._lastRenderedIntervalMs);
      this._pendingGovernorEval = false;
    }

    this._recordRafTick(now);

    if (this._syncMode === "unlocked" || !this._locked) {
      this._initialized = true;
      this._nextDeadlineMs = now + this._targetFrameMs;
      this._commitRender(now);
      return true;
    }

    // Very first frame: render immediately and anchor deadline phase
    if (!this._initialized) {
      this._initialized = true;
      this._nextDeadlineMs = now + this._targetFrameMs;
      this._commitRender(now);
      return true;
    }

    // Tab backgrounded, clock jump, or major teleport/OS stall (> 100 ms): re-anchor cleanly with zero catch-up burst.
    // If 2+ consecutive >30ms frames are already underway (real sustained slowness <= 250ms, e.g. 105ms/f),
    // preserve overload counters so the governor & p99Ms telemetry stay truthful!
    const sinceLastRendered = now - this._lastRenderedMs;
    if (sinceLastRendered > this._backgroundThresholdMs ||
        sinceLastRendered < -this._backgroundThresholdMs ||
        (now - this._nextDeadlineMs) > this._backgroundThresholdMs ||
        (this._nextDeadlineMs - now) > this._backgroundThresholdMs * 2) {
      const backgroundPauseCutoff = Math.max(250.0, this._backgroundThresholdMs * 2.5);
      const isSustainedSlowOverBg =
        sinceLastRendered <= backgroundPauseCutoff &&
        (this._consecutiveOver30Intervals >= 1 || this._consecutiveOver30Work >= 1);
      if (!isSustainedSlowOverBg) {
        this._postSpikeIgnoreFrames = Math.max(this._postSpikeIgnoreFrames, 8);
        this._consecutiveSlowFrames = 0;
        this._overBudgetMs = 0;
      }
      this._nextDeadlineMs = now + this._targetFrameMs;
      this._commitRender(now);
      return true;
    }

    // --- MODE A: DISPLAY-HARMONIC SMOOTH SYNC (Exact integer VSync divisor k -> ZERO 2:3 judder!) ---
    if (this._syncMode === "harmonic") {
      const effK = this._harmonicBaseDivisor + this._harmonicDivisorOffset;
      if (effK <= 1) {
        // Native 60 / 75 / 90 Hz display -> render every single VSync tick cleanly!
        this._nextDeadlineMs = now + this._targetFrameMs;
        this._commitRender(now);
        return true;
      }

      const effectiveTickMs = this._hasHostTickSample ? this._hostTickMs : this._targetFrameMs / effK;
      const harmonicFrameMs = effectiveTickMs * effK;
      const leadMs = effectiveTickMs * 0.45;
      const minIntervalMs = Math.max(effectiveTickMs * 1.25, harmonicFrameMs - effectiveTickMs * 0.48);

      if (this._hasLastRendered && (now - this._lastRenderedMs) < minIntervalMs) {
        this._prevTickRendered = false;
        this._skippedTicksTotal++;
        return false;
      }

      if (now < this._nextDeadlineMs - leadMs) {
        this._prevTickRendered = false;
        this._skippedTicksTotal++;
        return false;
      }

      // Soft PLL harmonic phase lock: immune to sub-millisecond hostTickMs estimation error over
      // millions of frames while rejecting ±1.5ms OS rAF jitter cleanly!
      if ((now - this._nextDeadlineMs) > harmonicFrameMs * this._catchupClampRatio) {
        this._nextDeadlineMs = now + harmonicFrameMs;
      } else {
        const phaseErr = now - this._nextDeadlineMs;
        this._nextDeadlineMs = this._nextDeadlineMs + harmonicFrameMs + phaseErr * 0.25;
        const minNext = now + harmonicFrameMs - effectiveTickMs * 0.45;
        if (this._nextDeadlineMs < minNext) {
          this._nextDeadlineMs = minNext;
        }
      }

      this._commitRender(now);
      return true;
    }

    // --- MODE B: CLASSIC STRICT 60.000 FPS HARD LOCK (`"lock60"`) ---
    // Native 60 Hz (or slower) display: hostTickMs >= 15.0 ms (@ 60 FPS) -> render every rAF tick,
    // EXCEPT if high-Hz was confirmed or a short sub-11.3ms tick just arrived (e.g. 120/164 Hz
    // waking from 2-tick backpressure), which immediately routes into phase-locked pacing.
    const nativeThresholdMs = this._targetFrameMs * this._nativeRatio;
    const sinceLastRender = this._hasLastRendered ? (now - this._lastRenderedMs) : this._targetFrameMs;
    if (
      !this._highHzConfirmed &&
      this._hasHostTickSample &&
      this._hostTickMs >= nativeThresholdMs &&
      sinceLastRender >= this._targetFrameMs * 0.68
    ) {
      this._nextDeadlineMs = now + this._targetFrameMs;
      this._commitRender(now);
      return true;
    }

    // High-refresh-rate display (120 / 144 / 164 / 165 / 240 Hz):
    // Phase-locked zero-drift deadline snap (`now >= nextDeadlineMs - hostTickMs * 0.48`)
    const effectiveTickMs = this._hasHostTickSample ? this._hostTickMs : this._targetFrameMs * 0.5;
    const leadMs = effectiveTickMs * this._leadFactor;

    // Hard minimum inter-frame spacing blocks 1-tick bursts (e.g. 6.1ms @ 164Hz, 8.3ms @ 120Hz)
    // while leaving generous ±2.5ms jitter headroom for every legitimate 60.0 FPS beat interval.
    const minIntervalMs = Math.min(
      this._targetFrameMs * 0.58,
      Math.max(this._targetFrameMs * 0.50, effectiveTickMs * 1.25)
    );
    if (this._hasLastRendered && (now - this._lastRenderedMs) < minIntervalMs) {
      this._prevTickRendered = false;
      this._skippedTicksTotal++;
      return false;
    }

    if (now < this._nextDeadlineMs - leadMs) {
      this._prevTickRendered = false;
      this._skippedTicksTotal++;
      return false;
    }

    // Tight late-frame catch-up clamp:
    //  1) If a major hitch pushed `now` > 0.75 * targetFrameMs (12.5 ms @ 60 FPS) past deadline,
    //     re-anchor cleanly from `now` (zero 82/164 FPS catch-up bursts!).
    //  2) Otherwise advance by exact targetFrameMs, saturating residual phase debt to
    //     `maxCarryDebtMs = max(0.88 * hostTickMs, 0.32 * targetFrameMs)` (~5.3-6.1 ms @ 60 FPS):
    //     - Zero-jitter & normal ±2.5ms jitter never lose phase -> 0.000ms drift & ~100% steady 60!
    //     - Moderate 20-28ms hitches saturate excess debt so FPS never overshoots to 61!
    if ((now - this._nextDeadlineMs) > this._targetFrameMs * this._catchupClampRatio) {
      this._nextDeadlineMs = now + this._targetFrameMs;
    } else {
      this._nextDeadlineMs += this._targetFrameMs;
      const maxCarryDebtMs = Math.max(effectiveTickMs * 0.88, this._targetFrameMs * 0.32);
      const minNextDeadline = now + this._targetFrameMs - maxCarryDebtMs;
      if (this._nextDeadlineMs < minNextDeadline) {
        this._nextDeadlineMs = minNextDeadline;
      }
    }

    this._commitRender(now);
    return true;
  }

  /**
   * Richer zero-allocation entry point returning pacing decision, fixed simulation dt, and renderScale.
   *
   * @param {number} [now=performance.now()]
   * @returns {{shouldRender: boolean, dt: number, fixedDt: number, actualDt: number, renderScale: number, scaleChanged: boolean, frameIndex: number}}
   */
  beginFrame(now = defaultNow()) {
    const render = this.shouldRender(now);
    const out = this._frameResult;
    out.shouldRender = render;
    out.fixedDt = this._fixedDt;
    out.actualDt = Math.min(0.05, Math.max(0.0005, this._actualDt));
    out.dt = this._locked ? this._fixedDt : out.actualDt;
    out.renderScale = this._renderScale;
    out.scaleChanged = this._scaleChangedThisTick;
    out.frameIndex = this._renderedFramesTotal;
    return out;
  }

  /**
   * Call immediately after rendering a frame (`postProcess.render` / `renderer.render`).
   * Updates `emaWorkMs` and runs the adaptive GPU headroom governor.
   *
   * @param {number} [endNow=performance.now()] Timestamp right after render finishes (ms)
   * @param {number|null} [explicitWorkMs=null] Optional explicit GPU/frame work time (ms)
   * @returns {boolean} True if `renderScale` changed on this frame
   */
  endFrame(endNow = defaultNow(), explicitWorkMs = null) {
    if (!this._hasLastRendered || this._ecoIdleFps > 0) return false;

    const rawWorkMs = explicitWorkMs !== null && Number.isFinite(explicitWorkMs)
      ? Math.max(0, explicitWorkMs)
      : Math.max(0, endNow - this._frameStartMs);

    if (rawWorkMs > 30.0) {
      this._consecutiveOver30Work++;
      if (this._consecutiveOver30Work === 1 && this._consecutiveOver30Intervals < 2) {
        // Ignore the first 8 frames after a SINGLE ISOLATED teleport / >30ms work spike
        this._postSpikeIgnoreFrames = Math.max(this._postSpikeIgnoreFrames, 8);
        this._consecutiveSlowFrames = 0;
        this._overBudgetMs = 0;
      } else {
        // 2+ consecutive slow frames: real sustained overload -> never blind the governor!
        this._postSpikeIgnoreFrames = 0;
      }
    } else {
      this._consecutiveOver30Work = 0;
    }

    // Reject ONLY single isolated OS/screenshot work spikes (> 30ms in harmonic, > 42ms in lock60);
    // on 2+ consecutive slow frames, feed capped work (<= 120ms) honestly into `_emaWorkMs`!
    const sustainedSlowWork = this._consecutiveOver30Work >= 2 || this._consecutiveOver30Intervals >= 2;
    const workHitchCutoff = this._syncMode === "harmonic" ? Math.min(this._hitchIgnoreMs, 30.0) : this._hitchIgnoreMs;
    if (sustainedSlowWork || rawWorkMs <= workHitchCutoff) {
      const clampedWork = sustainedSlowWork
        ? Math.min(rawWorkMs, MAX_SUSTAINED_CAP_MS)
        : Math.min(rawWorkMs, this._maxEmaIntervalMs);
      if (!this._hasWorkSample) {
        this._emaWorkMs = clampedWork;
        this._hasWorkSample = true;
      } else {
        this._emaWorkMs += (clampedWork - this._emaWorkMs) * this._emaAlpha;
      }
    }

    this._pendingGovernorEval = false;
    return this._evaluateGovernor(endNow, this._lastRenderedIntervalMs);
  }

  /**
   * Applies current `renderScale` + smart High-DPI pixel-budget cap cleanly to a Three.js renderer
   * + postProcess pipeline, resizing render targets ONLY when effective pixel ratio or viewport changes.
   *
   * @param {Object} renderer Three.js WebGLRenderer
   * @param {Object|null} postProcess Optional post-process pipeline exposing `.setSize(w, h, dpr)` or `.resize(w, h)`
   * @param {number} width Logical viewport width
   * @param {number} height Logical viewport height
   * @param {number} [maxBaseDpr=2] Caller DPR cap (always further bounded by `computeOptimalMaxDpr`)
   * @param {string|null} [quality=null] Optional quality tier ("ultra"|"high"|"balanced"|"perf"); falls back to `postProcess.getQuality()`
   * @returns {boolean} True if pixelRatio/targets were updated
   */
  applyScaleToRenderer(renderer, postProcess, width, height, maxBaseDpr = 2, quality = null) {
    if (!renderer || typeof renderer.setPixelRatio !== "function") return false;
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const rawDpr = typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
    const resolvedQuality =
      typeof quality === "string" && quality
        ? quality
        : typeof postProcess?.getQuality === "function"
          ? postProcess.getQuality()
          : "ultra";
    const optimalDpr = computeOptimalMaxDpr(safeW, safeH, rawDpr, resolvedQuality);
    const callerCap = Number.isFinite(maxBaseDpr) && maxBaseDpr > 0 ? maxBaseDpr : HARD_MAX_DPR;
    const baseDpr = Math.min(optimalDpr, callerCap);
    const targetDpr = Math.max(HARD_MIN_DPR, Math.round(baseDpr * this._renderScale * 1000) / 1000);

    if (
      Math.abs(targetDpr - this._lastAppliedDpr) < 1e-4 &&
      safeW === this._lastAppliedW &&
      safeH === this._lastAppliedH
    ) {
      return false;
    }

    this._lastAppliedDpr = targetDpr;
    this._lastAppliedW = safeW;
    this._lastAppliedH = safeH;

    renderer.setPixelRatio(targetDpr);
    renderer.setSize(safeW, safeH, false);
    if (postProcess) {
      if (typeof postProcess.setSize === "function") {
        postProcess.setSize(safeW, safeH, targetDpr);
      } else if (typeof postProcess.resize === "function") {
        postProcess.resize(safeW, safeH);
      }
    }
    return true;
  }

  /**
   * Zero-allocation spike-guarded k-point endpoint average span helper for `getMeasuredFps()`.
   */
  _tryEndpointAvgSpan(newestIdx, newest, bestIdx, bestIntervals, count, k, maxSmoothGap) {
    if (bestIntervals < k * 3 || count < bestIntervals + k) return 0;
    let sumN = newest;
    let prevN = newest;
    for (let i = 1; i < k; i++) {
      const ts = this._renderRing[(newestIdx - i + RING_CAPACITY) % RING_CAPACITY];
      const gap = prevN - ts;
      if (gap <= 0.5 || gap > maxSmoothGap) return 0;
      sumN += ts;
      prevN = ts;
    }
    const o0 = this._renderRing[bestIdx];
    let sumO = o0;
    let prevO = o0;
    for (let i = 1; i < k; i++) {
      const ts = this._renderRing[(bestIdx - i + RING_CAPACITY) % RING_CAPACITY];
      const gap = prevO - ts;
      if (gap <= 0.5 || gap > maxSmoothGap) return 0;
      sumO += ts;
      prevO = ts;
    }
    const spanAvg = (sumN - sumO) / k;
    return spanAvg > 0 ? spanAvg : 0;
  }

  /**
   * Honest exact rolling FPS measurement from the ring buffer of ACTUALLY rendered frames.
   * Evaluates `(intervals * 1000) / spanMs` over a clean ~1.25 s harmonic-aligned window
   * (exact 75-frame beat period on 60/120/144/164/240 Hz), with nearest-span selection and
   * spike-guarded 3-point endpoint smoothing so 164 Hz 12.2/18.3 ms beats + ±2.5 ms jitter
   * never alias to 61 FPS while faithfully reporting genuine drops or stalls.
   *
   * @param {number} [now] Optional reference timestamp for staleness check
   * @returns {number} Measured rendered FPS (float, 0 before 2 frames)
   */
  getMeasuredFps(now = undefined) {
    const count = this._ringCount;
    if (count < 2) return 0;

    const newestIdx = (this._ringHead - 1 + RING_CAPACITY) % RING_CAPACITY;
    const newest = this._renderRing[newestIdx];
    const targetSpanMs = this._fpsWindowMs;

    // Walk backward to find the rendered-frame interval count closest to `targetSpanMs` (~1250 ms)
    let bestIdx = newestIdx;
    let bestIntervals = 0;
    let bestSpan = 0;

    for (let step = 1; step < count; step++) {
      const idx = (newestIdx - step + RING_CAPACITY) % RING_CAPACITY;
      const ts = this._renderRing[idx];
      const span = newest - ts;
      if (span <= 0) break;

      if (span >= targetSpanMs) {
        if (step > 1) {
          const prevIdx = (newestIdx - (step - 1) + RING_CAPACITY) % RING_CAPACITY;
          const prevSpan = newest - this._renderRing[prevIdx];
          // Choose whichever bracket (step or step-1) is closer to targetSpanMs (zero asymmetric bias!),
          // and never cross a huge background-pause gap when >= 250 ms of fresh frames exist.
          const isHugeGap = span > targetSpanMs + 150 && prevSpan >= 250;
          const prevCloser = prevSpan >= 900 && Math.abs(targetSpanMs - prevSpan) < Math.abs(span - targetSpanMs);
          if (isHugeGap || prevCloser) {
            bestIdx = prevIdx;
            bestIntervals = step - 1;
            bestSpan = prevSpan;
          } else {
            bestIdx = idx;
            bestIntervals = step;
            bestSpan = span;
          }
        } else {
          bestIdx = idx;
          bestIntervals = step;
          bestSpan = span;
        }
        break;
      }

      bestIdx = idx;
      bestIntervals = step;
      bestSpan = span;
    }

    if (bestIntervals <= 0 || bestSpan <= 0) return 0;

    // Spike-guarded 5-point endpoint smoothing cancels ±2.5ms rAF jitter AND exact 144 Hz 5-frame /
    // 164 Hz 15-frame beat ripple without introducing any bias (exact on uniform rates; falls back
    // cleanly to 3-point or 2-point near stalls/spikes; zero allocations).
    let effectiveSpan = bestSpan;
    const maxSmoothGap = this._targetFrameMs * 1.48;
    const avg5 = this._tryEndpointAvgSpan(newestIdx, newest, bestIdx, bestIntervals, count, 5, maxSmoothGap);
    if (avg5 > 0) {
      effectiveSpan = avg5;
    } else {
      const avg3 = this._tryEndpointAvgSpan(newestIdx, newest, bestIdx, bestIntervals, count, 3, maxSmoothGap);
      if (avg3 > 0) effectiveSpan = avg3;
    }

    // Honest staleness adjustment if caller queries FPS while renderer is mid-stall
    if (typeof now === "number" && Number.isFinite(now)) {
      const sinceLast = now - newest;
      if (sinceLast > this._targetFrameMs * 2.5) {
        effectiveSpan = now - this._renderRing[bestIdx];
      }
    }

    return effectiveSpan > 0 ? (bestIntervals * 1000) / effectiveSpan : 0;
  }

  /**
   * Returns rounded integer FPS for HUD display (`Math.round(getMeasuredFps())`).
   * @param {number} [now]
   * @returns {number}
   */
  getDisplayFps(now = undefined) {
    return Math.round(this.getMeasuredFps(now));
  }

  getFixedDt() {
    return this._locked ? this._fixedDt : Math.min(0.05, Math.max(0.0005, this._actualDt));
  }

  getRenderScale() {
    return this._renderScale;
  }

  getHostTickMs() {
    return this._hostTickMs;
  }

  getHostHz() {
    return this._hostTickMs > 0 ? 1000 / this._hostTickMs : this._targetFps;
  }

  getDisplayHz() {
    return this.getHostHz();
  }

  getSyncMode() {
    return this._syncMode;
  }

  getHarmonicDivisor() {
    if (this._syncMode === "unlocked") return 1;
    if (this._syncMode === "harmonic") return this._harmonicBaseDivisor + this._harmonicDivisorOffset;
    return this._hostTickMs > 0 ? Math.max(1, Math.round(this._targetFrameMs / this._hostTickMs)) : 1;
  }

  /**
   * Switches between `"harmonic"` (exact display integer divisor -> zero 2:3 judder),
   * `"lock60"` (strict 60.000 FPS lock), and `"unlocked"` (native uncapped VSync).
   * Preserves learned display refresh rate (`_hostTickMs`) cleanly across switches!
   *
   * @param {"harmonic" | "lock60" | "unlocked"} mode
   * @returns {"harmonic" | "lock60" | "unlocked"}
   */
  setSyncMode(mode) {
    const next = normalizeSyncMode(mode);
    if (!next || VALID_SYNC_MODES.indexOf(next) === -1) return this._syncMode;
    if (this._syncMode === next) return this._syncMode;

    this._syncMode = next;
    this._locked = next !== "unlocked";
    this._harmonicDivisorOffset = 0;
    this._harmonicTargetSynced = false;

    if (next === "lock60") {
      this._applyTargetFpsInternal(this._lock60TargetFps);
    } else if (next === "harmonic") {
      if (this._hasHostTickSample) {
        this._syncHarmonicTarget();
      } else {
        this._applyTargetFpsInternal(this._lock60TargetFps);
      }
    } else {
      // unlocked
      if (this._hasHostTickSample) {
        this._syncHarmonicTarget();
      }
    }

    // Re-anchor phase & reset rolling frame-time interval window so new mode telemetry is pure
    this._initialized = false;
    this._intervalHead = 0;
    this._intervalCount = 0;
    this._emaRenderedMs = this._targetFrameMs;
    this._overBudgetMs = 0;
    this._consecutiveSlowFrames = 0;
    this._underBudgetMs = 0;
    this._consecutiveHealthyFrames = 0;
    this._postSpikeIgnoreFrames = 0;
    this._consecutiveOver30Intervals = 0;
    this._consecutiveOver30Work = 0;
    return this._syncMode;
  }

  isLocked() {
    return this._locked;
  }

  /**
   * Backwards-compatible lock toggle:
   *  - `setLocked(true)` activates classic strict `"lock60"` mode (`60.000 FPS`)
   *  - `setLocked(false)` activates `"unlocked"` mode (native uncapped VSync)
   */
  setLocked(locked) {
    return this.setSyncMode(Boolean(locked) ? "lock60" : "unlocked");
  }

  getTargetFps() {
    return this._targetFps;
  }

  setTargetFps(fps) {
    const val = Number(fps);
    if (!Number.isFinite(val) || val < 10 || val > 240) return;
    this._lock60TargetFps = val;
    this._applyTargetFpsInternal(val);
    this._initialized = false;
  }

  /**
   * Returns rolling rendered frame-time percentiles & pacing jitter telemetry (zero heap churn).
   * Proves butter-smooth pacing (`p99Ms - p50Ms < 1.5ms`) in `"harmonic"` mode.
   */
  getFrameTimeStats() {
    const n = this._intervalCount;
    const displayHz = Math.round(this.getHostHz() * 100) / 100;
    const targetFps = Math.round(this._targetFps * 100) / 100;
    const harmonicDivisor = this.getHarmonicDivisor();

    if (n <= 0) {
      return {
        p50Ms: 0,
        p95Ms: 0,
        p99Ms: 0,
        jitterMs: 0,
        targetFps,
        displayHz,
        syncMode: this._syncMode,
        harmonicDivisor,
        sampleCount: 0,
      };
    }

    for (let i = 0; i < n; i++) {
      this._intervalScratch[i] = this._intervalRing[i];
    }
    sortFloat64Prefix(this._intervalScratch, n);

    const p50 = percentileSorted(this._intervalScratch, n, 0.50);
    const p95 = percentileSorted(this._intervalScratch, n, 0.95);
    const p99 = percentileSorted(this._intervalScratch, n, 0.99);
    const jitter = Math.max(0, p99 - p50);

    return {
      p50Ms: Math.round(p50 * 1000) / 1000,
      p95Ms: Math.round(p95 * 1000) / 1000,
      p99Ms: Math.round(p99 * 1000) / 1000,
      jitterMs: Math.round(jitter * 1000) / 1000,
      targetFps,
      displayHz,
      syncMode: this._syncMode,
      harmonicDivisor,
      sampleCount: n,
    };
  }

  setAdaptiveScale(enabled) {
    this._adaptiveScale = Boolean(enabled);
    if (!this._adaptiveScale && this._scaleIdx !== 0) {
      this.resetRenderScale();
    }
  }

  resetRenderScale() {
    this._upHoldMultiplier = 1.0;
    this._lastScaleUpMs = -Infinity;
    if (this._scaleIdx === 0) return;
    const prev = this._renderScale;
    this._scaleIdx = 0;
    this._renderScale = this._scaleSteps[0];
    this._overBudgetMs = 0;
    this._consecutiveSlowFrames = 0;
    this._underBudgetMs = 0;
    this._consecutiveHealthyFrames = 0;
    this._scaleChangedThisTick = true;
    if (this._onRenderScaleChange) {
      this._onRenderScaleChange(this._renderScale, prev, "reset");
    }
  }

  /**
   * Returns complete telemetry snapshot for `window.__NYC_DEBUG__` and HUD inspection.
   * @param {number} [now]
   */
  getStats(now = undefined) {
    const measuredFps = this.getMeasuredFps(now);
    const hostHz = this.getHostHz();
    const ft = this.getFrameTimeStats();
    return {
      syncMode: this._syncMode,
      locked60: this._syncMode === "lock60" && Math.abs(this._targetFps - 60) < 0.01,
      locked: this._locked,
      targetFps: Math.round(this._targetFps * 100) / 100,
      measuredFps: Math.round(measuredFps * 100) / 100,
      roundedFps: Math.round(measuredFps),
      displayHz: Math.round(hostHz * 100) / 100,
      hostHz: Math.round(hostHz * 10) / 10,
      hostTickMs: Math.round(this._hostTickMs * 100) / 100,
      harmonicDivisor: this.getHarmonicDivisor(),
      p50Ms: ft.p50Ms,
      p95Ms: ft.p95Ms,
      p99Ms: ft.p99Ms,
      jitterMs: ft.jitterMs,
      renderScale: this._renderScale,
      appliedDpr: this._lastAppliedDpr > 0 ? this._lastAppliedDpr : null,
      emaWorkMs: Math.round(this._emaWorkMs * 100) / 100,
      emaRenderedMs: Math.round(this._emaRenderedMs * 100) / 100,
      fixedDt: this._fixedDt,
      renderedFramesTotal: this._renderedFramesTotal,
      skippedTicksTotal: this._skippedTicksTotal,
      scaleAdjustments: this._scaleAdjustments,
      harmonicDivisorAdjustments: this._harmonicDivisorAdjustments,
      ecoMode: this._ecoIdleFps > 0,
      ecoTargetFps: this._ecoIdleFps,
    };
  }
}

/**
 * Factory creating a Precision 60.000 FPS FramePacer instance.
 * @param {Object} [options]
 * @returns {FramePacer}
 */
export function createFramePacer(options = {}) {
  return new FramePacer(options);
}

export default createFramePacer;
