/**
 * AAA Real-Sample Multi-RPM Vehicle, Foley Destruction & NYC Cruise Radio Engine
 * ----------------------------------------------------------------------------
 * ZERO robotic oscillators (no sawtooth/square waves, no 5.8 kHz sine turbo whine,
 * no high-Q resonant white-noise tire screech).
 *
 * 100% genuine mastered studio recordings served from `public/audio/*.mp3`:
 *  - 4 Multi-RPM Real Engine Sample Banks (seamless equal-power cos/sin crossfade):
 *      1. 'supercar' (alias 'sports') — Italian V12 (`eng_v12_idle/mid/high.mp3`)
 *      2. 'porsche'                   — 911 GT3 RS Flat-6 (`eng_flat6_mid/high.mp3`)
 *      3. 'muscle' & 'gwagon' ('suv') — Deep American/AMG V8 (`eng_v8_idle/mid/high.mp3`)
 *      4. 'taxi' & 'police'           — Warm Crown Vic / NYPD V6 (`eng_v6_idle/mid/high.mp3`)
 *  - Real Driving & Destruction Foley SFX:
 *      `tire_drift_loop.mp3`, `exhaust_pop.mp3`, `horn_nyc.mp3`, `siren_nypd_loop.mp3`,
 *      `sfx_crash_heavy.mp3`, `sfx_hydrant_water.mp3`, `sfx_glass_shatter.mp3`,
 *      `sfx_metal_clatter.mp3`, `sfx_ped_launch.mp3`, `ambience_nyc_loop.mp3`
 *  - Dual-Deck Seamless NYC Cruise Stereo Radio + Flow Music Custom Import:
 *      Built-in `radio_nyc_cruise.mp3` + `loadCustomRadioFile(fileOrBlob, title)`
 *      with 0.85s equal-power A/B crossfade and automatic siren/impact ducking.
 *
 * Strictly zero per-frame GC allocations in `update()`, lazy non-blocking decode
 * on first user gesture (`initOnGesture()`), and 100% headless/Node-safe with zero
 * console errors if `AudioContext` or `fetch` is unavailable.
 */

const HALF_PI = Math.PI * 0.5;

const VEHICLE_AUDIO_ALIASES = Object.freeze({
  sports: "supercar",
  suv: "gwagon",
});

export const AUDIO_MANIFEST = Object.freeze({
  // Multi-RPM real engine loops
  eng_v12_idle: "eng_v12_idle.mp3",
  eng_v12_mid: "eng_v12_mid.mp3",
  eng_v12_high: "eng_v12_high.mp3",
  eng_flat6_mid: "eng_flat6_mid.mp3",
  eng_flat6_high: "eng_flat6_high.mp3",
  eng_v8_idle: "eng_v8_idle.mp3",
  eng_v8_mid: "eng_v8_mid.mp3",
  eng_v8_high: "eng_v8_high.mp3",
  eng_v6_idle: "eng_v6_idle.mp3",
  eng_v6_mid: "eng_v6_mid.mp3",
  eng_v6_high: "eng_v6_high.mp3",
  // Driving loops & Foley SFX
  tire_drift_loop: "tire_drift_loop.mp3",
  exhaust_pop: "exhaust_pop.mp3",
  horn_nyc: "horn_nyc.mp3",
  siren_nypd_loop: "siren_nypd_loop.mp3",
  sfx_crash_heavy: "sfx_crash_heavy.mp3",
  sfx_hydrant_water: "sfx_hydrant_water.mp3",
  sfx_glass_shatter: "sfx_glass_shatter.mp3",
  sfx_metal_clatter: "sfx_metal_clatter.mp3",
  sfx_ped_launch: "sfx_ped_launch.mp3",
  // Phase-11 Building Destruction Foley SFX
  sfx_bldg_blast: "sfx_bldg_blast.mp3",
  sfx_bldg_glass: "sfx_bldg_glass.mp3",
  sfx_bldg_collapse: "sfx_bldg_collapse.mp3",
  sfx_bldg_rubble: "sfx_bldg_rubble.mp3",
  // Phase-12 GTA Weapon & Explosion Foley SFX (zero-oscillator mastered samples)
  sfx_gta_pistol: "sfx_gta_pistol.mp3",
  sfx_gta_rifle: "sfx_gta_rifle.mp3",
  sfx_gta_shotgun: "sfx_gta_shotgun.mp3",
  sfx_gta_rpg_fire: "sfx_gta_rpg_fire.mp3",
  sfx_gta_rpg_boom: "sfx_gta_rpg_boom.mp3",
  sfx_gta_hit_impact: "sfx_gta_hit_impact.mp3",
  ambience_nyc_loop: "ambience_nyc_loop.mp3",
  radio_nyc_cruise: "radio_nyc_cruise.mp3",
  // Phase-15/16 Dynamic World BGM (streamed via <audio>, NEVER decoded to PCM) & Positive-Feedback SFX
  bgm_day_roam: "bgm_day_roam.mp3",
  bgm_midnight_rain: "bgm_midnight_rain.mp3",
  sfx_crate_open: "sfx_crate_open.mp3",
  sfx_crate_tick: "sfx_crate_tick.mp3",
  sfx_ped_smack: "sfx_ped_smack.mp3",
  sfx_kill_confirm: "sfx_kill_confirm.mp3",
});

// Multi-minute tracks that MUST stream via HTMLAudioElement (<audio> + MediaElementAudioSourceNode)
// and MUST NEVER enter AudioContext.decodeAudioData() / PCM `buffers` heap RAM.
const STREAMING_BGM_KEYS = new Set(["bgm_day_roam", "bgm_midnight_rain"]);
const STREAMING_RADIO_KEY = "radio_nyc_cruise";

const ENGINE_BANKS = Object.freeze({
  v12: Object.freeze({
    idle: "eng_v12_idle",
    mid: "eng_v12_mid",
    high: "eng_v12_high",
  }),
  flat6: Object.freeze({
    // Seamless timbral continuity: low-pitched flat6_mid for warm boxer idle
    idle: "eng_flat6_mid",
    mid: "eng_flat6_mid",
    high: "eng_flat6_high",
  }),
  v8: Object.freeze({
    idle: "eng_v8_idle",
    mid: "eng_v8_mid",
    high: "eng_v8_high",
  }),
  v6: Object.freeze({
    idle: "eng_v6_idle",
    mid: "eng_v6_mid",
    high: "eng_v6_high",
  }),
});

export const VEHICLE_AUDIO_PROFILES = Object.freeze({
  taxi: Object.freeze({
    id: "taxi",
    label: "NYC Yellow Cab V6",
    bank: "v6",
    engineGain: 0.56,
    filterMin: 420,
    filterMax: 2350,
    filterQ: 0.65,
    bassBoostDb: 2.0,
    rateIdleMin: 0.80,
    rateIdleMax: 1.24,
    rateMidMin: 0.76,
    rateMidMax: 1.30,
    rateHighMin: 0.76,
    rateHighMax: 1.28,
    hornPitch: 1.00,
    backfireBias: 0.14,
    shiftDipAmt: 0.16,
  }),
  police: Object.freeze({
    id: "police",
    label: "NYPD Interceptor EcoBoost V6",
    bank: "v6",
    engineGain: 0.60,
    filterMin: 460,
    filterMax: 2800,
    filterQ: 0.70,
    bassBoostDb: 2.2,
    rateIdleMin: 0.86,
    rateIdleMax: 1.32,
    rateMidMin: 0.80,
    rateMidMax: 1.38,
    rateHighMin: 0.80,
    rateHighMax: 1.40,
    hornPitch: 0.94,
    backfireBias: 0.34,
    shiftDipAmt: 0.18,
  }),
  supercar: Object.freeze({
    id: "supercar",
    label: "Italian V12 Hypercar",
    bank: "v12",
    engineGain: 0.64,
    filterMin: 520,
    filterMax: 3400,
    filterQ: 0.72,
    bassBoostDb: 1.5,
    rateIdleMin: 0.84,
    rateIdleMax: 1.38,
    rateMidMin: 0.75,
    rateMidMax: 1.42,
    rateHighMin: 0.76,
    rateHighMax: 1.44,
    hornPitch: 1.12,
    backfireBias: 1.0,
    shiftDipAmt: 0.24,
  }),
  porsche: Object.freeze({
    id: "porsche",
    label: "911 GT3 RS Flat-6 Boxer",
    bank: "flat6",
    engineGain: 0.62,
    filterMin: 480,
    filterMax: 3300,
    filterQ: 0.72,
    bassBoostDb: 1.8,
    // Idle layer uses eng_flat6_mid gently pitched down inside [0.72..0.96]
    rateIdleMin: 0.72,
    rateIdleMax: 0.96,
    rateMidMin: 0.84,
    rateMidMax: 1.36,
    rateHighMin: 0.78,
    rateHighMax: 1.42,
    hornPitch: 1.06,
    backfireBias: 0.85,
    shiftDipAmt: 0.22,
  }),
  muscle: Object.freeze({
    id: "muscle",
    label: "Hellcat V8 Muscle",
    bank: "v8",
    engineGain: 0.68,
    filterMin: 420,
    filterMax: 2750,
    filterQ: 0.68,
    bassBoostDb: 3.0,
    rateIdleMin: 0.78,
    rateIdleMax: 1.28,
    rateMidMin: 0.74,
    rateMidMax: 1.34,
    rateHighMin: 0.75,
    rateHighMax: 1.32,
    hornPitch: 0.88,
    backfireBias: 0.78,
    shiftDipAmt: 0.20,
  }),
  gwagon: Object.freeze({
    id: "gwagon",
    label: "Mercedes-AMG G63 V8",
    bank: "v8",
    engineGain: 0.64,
    filterMin: 400,
    filterMax: 2350,
    filterQ: 0.65,
    bassBoostDb: 3.2,
    rateIdleMin: 0.74,
    rateIdleMax: 1.18,
    rateMidMin: 0.72,
    rateMidMax: 1.24,
    rateHighMin: 0.74,
    rateHighMax: 1.22,
    hornPitch: 0.92,
    backfireBias: 0.55,
    shiftDipAmt: 0.17,
  }),
});

const DEFAULT_RADIO_TITLE = "Flow · Golden Hour Cruise";

const DEFAULT_RADIO_PLAYLIST = Object.freeze([
  Object.freeze({
    id: "flow_golden_hour_cruise",
    title: "Flow · Golden Hour Cruise",
    url: "audio/bgm_day_roam.mp3",
    manifestKey: "bgm_day_roam",
    artist: "Google Flow Music (Lyria 4)",
  }),
  Object.freeze({
    id: "flow_midnight_rain",
    title: "Flow · Midnight Rain",
    url: "audio/bgm_midnight_rain.mp3",
    manifestKey: "bgm_midnight_rain",
    artist: "Google Flow Music (Lyria 4)",
  }),
  Object.freeze({
    id: "nyc_golden_cruise",
    title: "NYC Golden Cruise FM",
    url: "audio/radio_nyc_cruise.mp3",
    manifestKey: "radio_nyc_cruise",
    artist: "Manhattan Lo-Fi Collective",
  }),
]);

const MANIFEST_FILENAME_TO_KEY = Object.freeze(
  Object.fromEntries(Object.entries(AUDIO_MANIFEST).map(([k, fn]) => [fn.toLowerCase(), k]))
);

const AUDIO_FILE_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;
const BGM_CURVE_STEPS = 33;

function resolveAudioProfileId(vType) {
  if (!vType) return "taxi";
  const key = String(vType).toLowerCase();
  const mapped = VEHICLE_AUDIO_ALIASES[key] || key;
  return VEHICLE_AUDIO_PROFILES[mapped] ? mapped : "taxi";
}

function clamp(v, lo, hi) {
  return v <= lo ? lo : v >= hi ? hi : v;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeBaseUrl(raw) {
  if (typeof raw !== "string" || !raw.length) return "./audio/";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

function getAudioCtor() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function canFetch() {
  return typeof globalThis !== "undefined" && typeof globalThis.fetch === "function";
}

function getHtmlAudioCtor() {
  if (typeof globalThis === "undefined") return null;
  return typeof globalThis.Audio === "function" ? globalThis.Audio : null;
}

function canCreateObjectUrl() {
  return (
    typeof globalThis !== "undefined" &&
    globalThis.URL &&
    typeof globalThis.URL.createObjectURL === "function" &&
    typeof globalThis.URL.revokeObjectURL === "function"
  );
}

function safePauseMediaElement(el) {
  if (!el || typeof el.pause !== "function") return;
  try {
    el.pause();
  } catch {
    // Ignore pause failures in headless mocks
  }
}

function safeStopDisconnect(node) {
  if (!node) return;
  try {
    if (typeof node.stop === "function") node.stop();
  } catch {
    // Already stopped or unstarted
  }
  try {
    if (typeof node.disconnect === "function") node.disconnect();
  } catch {
    // Ignore disconnect errors
  }
}

export function createDrivingAudio(options = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  let ctx = null;
  let initialized = false;
  let disposed = false;
  let loadingStarted = false;

  let muted = Boolean(options.muted);
  let masterVolume = Number.isFinite(options.volume) ? clamp01(options.volume) : 0.72;
  let radioEnabled = options.radioEnabled !== undefined ? Boolean(options.radioEnabled) : true;
  let radioVolume = Number.isFinite(options.radioVolume) ? clamp(options.radioVolume, 0, 1) : 0.18;
  let bgmEnabled = options.bgmEnabled !== undefined ? Boolean(options.bgmEnabled) : true;
  let bgmVolume = Number.isFinite(options.bgmVolume) ? clamp(options.bgmVolume, 0, 1) : 0.21;

  // Decoded real studio AudioBuffers keyed by AUDIO_MANIFEST key
  const buffers = new Map();
  const inFlightLoads = new Set();
  const failedLoads = new Set();
  const totalAssetCount = Object.keys(AUDIO_MANIFEST).length;

  // Master mastering bus nodes
  let compressor = null;
  let masterGain = null;

  // Engine bus (warm lowpass + bass shelf + ear-comfort presence dip)
  let engLowpass = null;
  let engBassShelf = null;
  let engComfortDip = null;
  let engMasterGain = null;
  let engIdleGain = null;
  let engMidGain = null;
  let engHighGain = null;
  let engIdleSrc = null;
  let engMidSrc = null;
  let engHighSrc = null;
  let mountedBank = "";
  let bankFadeOutUntil = 0;

  // Real recorded continuous loop channels
  let tireSrc = null;
  let tireFilter = null;
  let tireGain = null;

  let hornSrc = null;
  let hornFilter = null;
  let hornGain = null;

  let sirenSrc = null;
  let sirenFilter = null;
  let sirenGain = null;

  let ambienceSrc = null;
  let ambienceFilter = null;
  let ambienceGain = null;

  // Dual-deck A/B stereo radio (playlist.json + custom drop-in tracks)
  let radioBusGain = null;
  let radioFilter = null;
  let radioDeckA = null;
  let radioDeckAGain = null;
  let radioDeckB = null;
  let radioDeckBGain = null;
  let activeRadioDeck = 0; // 0 = A, 1 = B
  let customRadioBuffer = null;
  let customRadioTitle = "";
  let radioUsingCustom = false;
  let radioLoadingCustom = false;
  let radioPreviewUntil = 0; // Allows immediate preview when user drops/plays music outside driving mode
  let playlistLoaded = false;
  let playlistLoading = false;
  let radioTrackIndex = 0;
  let radioSwitchSeq = 0;
  let customTrackSeq = 0;
  let radioTracks = DEFAULT_RADIO_PLAYLIST.map((t) => ({
    id: t.id,
    title: t.title,
    url: t.url,
    manifestKey: t.manifestKey,
    isCustom: false,
    buffer: null,
    loading: false,
    failed: false,
  }));

  // Dynamic Multi-Scene World BGM bus (Daytime Roam <-> Midnight Neon Rain)
  let bgmFilter = null;
  let bgmBusGain = null;
  let bgmDayGain = null;
  let bgmNightGain = null;
  let bgmDaySrc = null;
  let bgmNightSrc = null;
  let bgmIsNight = false;
  let bgmIsRaining = false;
  let bgmInCar = false;
  let bgmActiveTrack = "day"; // "day" | "midnight_rain"
  let bgmAppliedTrack = "";
  let bgmDuckedByRadio = false;
  let lastBgmBusTarget = -1;
  let lastRadioBusTarget = -1;
  let dbgBgmGain = 0;
  const bgmCurveDayScratch = new Float32Array(BGM_CURVE_STEPS);
  const bgmCurveNightScratch = new Float32Array(BGM_CURVE_STEPS);

  // Hot-loop primitive state (0 GC in update())
  let activeVehicle = resolveAudioProfileId(options.vehicleType || "taxi");
  let lastGear = 1;
  let lastThrottle = 0;
  let shiftDip = 0;
  let smoothedRpm = 0.12;
  let internalTime = 0;
  let drivingActive = false;
  let sirenOnState = false;
  let hornOnState = false;
  let impactDuckUntil = 0;

  // Debug telemetry mirrors (primitive numbers -> 0 GC)
  let dbgWeightIdle = 1;
  let dbgWeightMid = 0;
  let dbgWeightHigh = 0;
  let dbgFilterHz = 420;
  let dbgRateIdle = 0.85;
  let dbgRateMid = 0.85;
  let dbgRateHigh = 0.85;
  let dbgTireGain = 0;
  let dbgSirenGain = 0;
  let dbgRadioGain = 0;

  // Streaming zero-PCM-RAM HTMLAudioElement decks (created strictly ONCE per deck)
  let streamingSupported = false;
  let bgmDayDeck = null;   // { el, srcNode, gainNode, currentUrl, playing, wantsPlay, pauseTimer, pausedForBackground }
  let bgmNightDeck = null;
  let radioStreamDeck = null;
  let radioStreamSwapTimer = null;
  const createdObjectUrls = new Set();

  // Background suspend / resume guard
  let backgroundSuspended = false;
  let resumeInFlight = null;

  // Cooldown timestamps (primitive fields -> 0 GC)
  let lastImpactTime = -10;
  let lastCurbTime = -10;
  let lastBackfireTime = -10;
  let cdHydrant = -10;
  let cdLamp = -10;
  let cdGlass = -10;
  let cdTrash = -10;
  let cdParked = -10;
  let cdTree = -10;
  let cdPed = -10;
  let cdCrateTick = -10;
  let cdPedSmack = -10;
  let cdKillConfirm = -10;
  let cdBldgBlast = -10;
  let cdBldgGlass = -10;
  let cdBldgCollapse = -10;
  let cdBldgRubble = -10;
  let cdBldgRam = -10;
  let cdWpnPistol = -10;
  let cdWpnRifle = -10;
  let cdWpnShotgun = -10;
  let cdWpnRpgFire = -10;
  let cdWpnRpgBoom = -10;
  let cdWpnC4Beep = -10;
  let cdWpnHit = -10;
  let cdWpnCarExplode = -10;
  let activeBldgVoices = 0;
  const MAX_BLDG_VOICES = 6;
  let activeWeaponVoices = 0;
  const MAX_WEAPON_VOICES = 8;
  let worldEventsTriggered = 0;
  let pitchJitterIdx = 0;
  let smackPitchIdx = 0;

  // Deterministic gentle pitch-variation ring (0 GC, no Math.random spikes)
  const PITCH_VARIATIONS = [1.0, 0.95, 1.05, 0.92, 1.03, 0.97, 1.06, 0.94];
  const SMACK_PITCH_RING = [1.0, 1.07, 0.95, 1.04, 0.98, 1.10, 0.94, 1.02];
  function nextPitchVar(scale = 1.0) {
    const v = PITCH_VARIATIONS[pitchJitterIdx & 7];
    pitchJitterIdx = (pitchJitterIdx + 1) & 7;
    return 1.0 + (v - 1.0) * scale;
  }
  function nextSmackPitch() {
    const v = SMACK_PITCH_RING[smackPitchIdx & 7];
    smackPitchIdx = (smackPitchIdx + 1) & 7;
    return clamp(v, 0.94, 1.10);
  }

  function revokeTrackedObjectUrl(url) {
    if (!url || !createdObjectUrls.has(url)) return;
    createdObjectUrls.delete(url);
    if (canCreateObjectUrl()) {
      try {
        globalThis.URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors
      }
    }
  }

  function clearDeckPauseTimer(deck) {
    if (deck && deck.pauseTimer !== null) {
      try {
        clearTimeout(deck.pauseTimer);
      } catch {}
      deck.pauseTimer = null;
    }
  }

  function createStreamingDeck(destGainNode, initialGain = 1.0) {
    const HtmlAudio = getHtmlAudioCtor();
    if (!HtmlAudio || !ctx || typeof ctx.createMediaElementSource !== "function" || !destGainNode) {
      return null;
    }
    let el = null;
    let srcNode = null;
    let gainNode = null;
    try {
      el = new HtmlAudio();
      el.preload = "none";
      el.loop = true;
      el.crossOrigin = "anonymous";
      srcNode = ctx.createMediaElementSource(el);
      gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(initialGain, ctx.currentTime || 0);
      srcNode.connect(gainNode);
      gainNode.connect(destGainNode);
      return {
        el,
        srcNode,
        gainNode,
        currentUrl: "",
        playing: false,
        wantsPlay: false,
        pauseTimer: null,
        pausedForBackground: false,
      };
    } catch {
      safeStopDisconnect(srcNode);
      safeStopDisconnect(gainNode);
      safePauseMediaElement(el);
      return null;
    }
  }

  function startStreamingDeck(deck, url) {
    if (!deck || !deck.el || !url || disposed || backgroundSuspended) return false;
    clearDeckPauseTimer(deck);
    deck.wantsPlay = true;
    if (deck.currentUrl !== url) {
      try {
        deck.el.src = url;
        deck.el.loop = true;
      } catch {
        return false;
      }
      deck.currentUrl = url;
    }
    if (deck.playing && deck.el.paused === false) return true;
    deck.playing = true;
    try {
      const p = typeof deck.el.play === "function" ? deck.el.play() : null;
      if (p && typeof p.then === "function") {
        p.then(
          () => {
            if (disposed || backgroundSuspended || !deck.wantsPlay) {
              safePauseMediaElement(deck.el);
              deck.playing = false;
            }
          },
          () => {
            deck.playing = false;
          }
        );
      }
      return true;
    } catch {
      deck.playing = false;
      return false;
    }
  }

  function pauseStreamingDeck(deck, immediate = false, delayMs = 0) {
    if (!deck || !deck.el) return;
    deck.wantsPlay = false;
    clearDeckPauseTimer(deck);
    if (immediate || delayMs <= 0) {
      safePauseMediaElement(deck.el);
      deck.playing = false;
      return;
    }
    if (!deck.playing && deck.el.paused !== false) return;
    deck.pauseTimer = setTimeout(() => {
      deck.pauseTimer = null;
      if (!disposed && !deck.wantsPlay) {
        safePauseMediaElement(deck.el);
        deck.playing = false;
      }
    }, delayMs);
  }

  function destroyStreamingDeck(deck) {
    if (!deck) return;
    clearDeckPauseTimer(deck);
    deck.wantsPlay = false;
    deck.playing = false;
    deck.pausedForBackground = false;
    if (deck.el) {
      safePauseMediaElement(deck.el);
      try {
        if (typeof deck.el.removeAttribute === "function") deck.el.removeAttribute("src");
        else deck.el.src = "";
        if (typeof deck.el.load === "function") deck.el.load();
      } catch {}
    }
    deck.currentUrl = "";
    safeStopDisconnect(deck.srcNode);
    safeStopDisconnect(deck.gainNode);
    deck.srcNode = null;
    deck.gainNode = null;
    deck.el = null;
  }

  function countActiveStreamingElements() {
    let count = 0;
    if (bgmDayDeck && bgmDayDeck.playing) count++;
    if (bgmNightDeck && bgmNightDeck.playing) count++;
    if (radioStreamDeck && radioStreamDeck.playing) count++;
    return count;
  }

  function resumeContextSafe(onResumed) {
    if (!ctx || disposed) return null;
    if (ctx.state === "running") {
      if (typeof onResumed === "function") onResumed();
      return Promise.resolve();
    }
    if (ctx.state !== "suspended" || typeof ctx.resume !== "function") return null;
    if (resumeInFlight) {
      if (typeof onResumed === "function") {
        resumeInFlight.then(() => {
          if (!disposed) onResumed();
        }, () => {});
      }
      return resumeInFlight;
    }
    try {
      const p = ctx.resume();
      if (p && typeof p.then === "function") {
        resumeInFlight = p.then(
          () => {
            resumeInFlight = null;
            if (!disposed && typeof onResumed === "function") onResumed();
          },
          () => {
            resumeInFlight = null;
          }
        );
        return resumeInFlight;
      }
      if (typeof onResumed === "function") onResumed();
      return Promise.resolve();
    } catch {
      resumeInFlight = null;
      return null;
    }
  }

  function decodeBufferCompat(audioCtx, arrayBuf) {
    return new Promise((resolve, reject) => {
      try {
        const ret = audioCtx.decodeAudioData(
          arrayBuf,
          (decoded) => resolve(decoded),
          (err) => reject(err || new Error("decodeAudioData failed"))
        );
        if (ret && typeof ret.then === "function") {
          ret.then(resolve, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  function buildGraph() {
    if (initialized || disposed) return false;
    const AudioCtor = getAudioCtor();
    if (!AudioCtor) return false;

    try {
      ctx = new AudioCtor();
    } catch {
      return false;
    }

    const now = ctx.currentTime || 0;

    // Soft studio bus dynamics compressor + master gain
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(4.0, now);
    compressor.attack.setValueAtTime(0.005, now);
    compressor.release.setValueAtTime(0.14, now);

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(muted ? 0.0 : masterVolume, now);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // 1. Engine Multi-Layer Crossfade Bus
    engIdleGain = ctx.createGain();
    engIdleGain.gain.setValueAtTime(1.0, now);

    engMidGain = ctx.createGain();
    engMidGain.gain.setValueAtTime(0.0, now);

    engHighGain = ctx.createGain();
    engHighGain.gain.setValueAtTime(0.0, now);

    engBassShelf = ctx.createBiquadFilter();
    engBassShelf.type = "lowshelf";
    engBassShelf.frequency.setValueAtTime(100, now);
    engBassShelf.gain.setValueAtTime(2.0, now);

    engComfortDip = ctx.createBiquadFilter();
    engComfortDip.type = "peaking";
    engComfortDip.frequency.setValueAtTime(4200, now);
    engComfortDip.Q.setValueAtTime(0.9, now);
    engComfortDip.gain.setValueAtTime(-3.0, now);

    engLowpass = ctx.createBiquadFilter();
    engLowpass.type = "lowpass";
    engLowpass.frequency.setValueAtTime(460, now);
    engLowpass.Q.setValueAtTime(0.68, now);

    engMasterGain = ctx.createGain();
    engMasterGain.gain.setValueAtTime(0.0, now);

    engIdleGain.connect(engBassShelf);
    engMidGain.connect(engBassShelf);
    engHighGain.connect(engBassShelf);
    engBassShelf.connect(engComfortDip);
    engComfortDip.connect(engLowpass);
    engLowpass.connect(engMasterGain);
    engMasterGain.connect(compressor);

    // 2. Tire Drift Loop Bus (warm lowpass prevents any ear harshness)
    tireFilter = ctx.createBiquadFilter();
    tireFilter.type = "lowpass";
    tireFilter.frequency.setValueAtTime(2400, now);
    tireFilter.Q.setValueAtTime(0.7, now);
    tireGain = ctx.createGain();
    tireGain.gain.setValueAtTime(0.0, now);
    tireFilter.connect(tireGain);
    tireGain.connect(compressor);

    // 3. NYC Horn Bus
    hornFilter = ctx.createBiquadFilter();
    hornFilter.type = "lowpass";
    hornFilter.frequency.setValueAtTime(3200, now);
    hornFilter.Q.setValueAtTime(0.7, now);
    hornGain = ctx.createGain();
    hornGain.gain.setValueAtTime(0.0, now);
    hornFilter.connect(hornGain);
    hornGain.connect(compressor);

    // 4. NYPD Siren Bus
    sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = "lowpass";
    sirenFilter.frequency.setValueAtTime(3100, now);
    sirenFilter.Q.setValueAtTime(0.7, now);
    sirenGain = ctx.createGain();
    sirenGain.gain.setValueAtTime(0.0, now);
    sirenFilter.connect(sirenGain);
    sirenGain.connect(compressor);

    // 5. NYC Ambience Bed Bus
    ambienceFilter = ctx.createBiquadFilter();
    ambienceFilter.type = "lowpass";
    ambienceFilter.frequency.setValueAtTime(2600, now);
    ambienceFilter.Q.setValueAtTime(0.6, now);
    ambienceGain = ctx.createGain();
    ambienceGain.gain.setValueAtTime(0.0, now);
    ambienceFilter.connect(ambienceGain);
    ambienceGain.connect(compressor);

    // 6. Dual-Deck A/B NYC Cruise Radio Bus (gentle warm car-cabin contour)
    radioFilter = ctx.createBiquadFilter();
    radioFilter.type = "lowpass";
    radioFilter.frequency.setValueAtTime(9500, now);
    radioFilter.Q.setValueAtTime(0.6, now);

    radioBusGain = ctx.createGain();
    radioBusGain.gain.setValueAtTime(0.0, now);

    radioDeckAGain = ctx.createGain();
    radioDeckAGain.gain.setValueAtTime(1.0, now);
    radioDeckBGain = ctx.createGain();
    radioDeckBGain.gain.setValueAtTime(0.0, now);

    radioDeckAGain.connect(radioFilter);
    radioDeckBGain.connect(radioFilter);
    radioFilter.connect(radioBusGain);
    radioBusGain.connect(compressor);

    // 7. Dynamic Multi-Scene World BGM Bus (Daytime Roam <-> Midnight Neon Rain equal-power decks)
    bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = "lowpass";
    bgmFilter.frequency.setValueAtTime(11500, now);
    bgmFilter.Q.setValueAtTime(0.6, now);

    bgmBusGain = ctx.createGain();
    bgmBusGain.gain.setValueAtTime(0.0, now);

    bgmDayGain = ctx.createGain();
    bgmDayGain.gain.setValueAtTime(bgmActiveTrack === "midnight_rain" ? 0.0 : 1.0, now);

    bgmNightGain = ctx.createGain();
    bgmNightGain.gain.setValueAtTime(bgmActiveTrack === "midnight_rain" ? 1.0 : 0.0, now);

    bgmDayGain.connect(bgmFilter);
    bgmNightGain.connect(bgmFilter);
    bgmFilter.connect(bgmBusGain);
    bgmBusGain.connect(compressor);

    bgmAppliedTrack = bgmActiveTrack;

    // Zero-PCM-RAM streaming <audio> decks (created strictly ONCE per deck — never decodeAudioData!)
    bgmDayDeck = createStreamingDeck(bgmDayGain, 1.0);
    bgmNightDeck = createStreamingDeck(bgmNightGain, 1.0);
    radioStreamDeck = createStreamingDeck(radioFilter, 0.0);
    streamingSupported = Boolean(bgmDayDeck && bgmNightDeck && radioStreamDeck);
    if (!streamingSupported) {
      // Partial mock support: clean up any half-created deck cleanly and keep fallback intact
      if (bgmDayDeck) { destroyStreamingDeck(bgmDayDeck); bgmDayDeck = null; }
      if (bgmNightDeck) { destroyStreamingDeck(bgmNightDeck); bgmNightDeck = null; }
      if (radioStreamDeck) { destroyStreamingDeck(radioStreamDeck); radioStreamDeck = null; }
    }

    initialized = true;
    return true;
  }

  function startLoopSource(buffer, destNode, offsetSec = 0) {
    if (!ctx || !buffer || !destNode || disposed) return null;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(destNode);
      const dur = Number.isFinite(buffer.duration) && buffer.duration > 0.05 ? buffer.duration : 1.0;
      src.start(ctx.currentTime || 0, offsetSec % dur);
      return src;
    } catch {
      return null;
    }
  }

  function mountEngineBankIfReady(bankId) {
    if (!initialized || !ctx || disposed) return false;
    const bank = ENGINE_BANKS[bankId];
    if (!bank) return false;
    const bIdle = buffers.get(bank.idle);
    const bMid = buffers.get(bank.mid);
    const bHigh = buffers.get(bank.high);
    if (!bIdle || !bMid || !bHigh) return false;
    if (mountedBank === bankId && engIdleSrc && engMidSrc && engHighSrc) return true;

    const now = ctx.currentTime || 0;
    // Brief dip so bank swaps are completely click-free
    if (engMasterGain) {
      engMasterGain.gain.setTargetAtTime(0.0, now, 0.015);
    }
    bankFadeOutUntil = now + 0.032;

    safeStopDisconnect(engIdleSrc);
    safeStopDisconnect(engMidSrc);
    safeStopDisconnect(engHighSrc);

    // Stagger start offsets slightly so flat6 idle & mid (which share eng_flat6_mid) never phase-comb!
    engIdleSrc = startLoopSource(bIdle, engIdleGain, 0.0);
    engMidSrc = startLoopSource(bMid, engMidGain, 0.43);
    engHighSrc = startLoopSource(bHigh, engHighGain, 0.19);
    mountedBank = bankId;
    return true;
  }

  function getCurrentRadioTrack() {
    if (!radioTracks.length) return null;
    const idx = ((radioTrackIndex % radioTracks.length) + radioTracks.length) % radioTracks.length;
    radioTrackIndex = idx;
    return radioTracks[idx];
  }

  function getTrackBufferSync(track) {
    if (!track) return null;
    if (track.buffer) return track.buffer;
    if (track.manifestKey && buffers.has(track.manifestKey)) {
      return buffers.get(track.manifestKey);
    }
    return null;
  }

  function resolvePlaylistTrackUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";
    if (/^(https?:\/\/|blob:|data:|\/)/i.test(trimmed)) return trimmed;
    if (/^\.?\/?audio\//i.test(trimmed)) {
      return `${baseUrl}${trimmed.replace(/^\.?\/?audio\//i, "")}`;
    }
    if (/^radio\//i.test(trimmed)) {
      return `${baseUrl}${trimmed}`;
    }
    return `${baseUrl}radio/${trimmed}`;
  }

  function detectManifestKeyForUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl.length) return null;
    const clean = rawUrl.split("?")[0].split("#")[0];
    const parts = clean.split("/");
    const fname = (parts[parts.length - 1] || "").toLowerCase();
    return MANIFEST_FILENAME_TO_KEY[fname] || null;
  }

  function getRadioTrackStreamUrl(track) {
    if (!track) return "";
    if (track.objectUrl) return track.objectUrl;
    if (track.url) return resolvePlaylistTrackUrl(track.url);
    return "";
  }

  function crossfadeRadioStreamToUrl(url, fadeSec = 0.75) {
    if (!initialized || !ctx || !radioStreamDeck || !url || disposed) return false;
    const now = ctx.currentTime || 0;
    const dur = Math.max(0.08, fadeSec);
    if (radioStreamSwapTimer !== null) {
      try {
        clearTimeout(radioStreamSwapTimer);
      } catch {}
      radioStreamSwapTimer = null;
    }

    // Same URL already loaded: resume & ramp smoothly to full gain
    if (radioStreamDeck.currentUrl === url) {
      if (!backgroundSuspended) startStreamingDeck(radioStreamDeck, url);
      if (radioStreamDeck.gainNode) {
        radioStreamDeck.gainNode.gain.cancelScheduledValues(now);
        radioStreamDeck.gainNode.gain.setTargetAtTime(1.0, now, Math.min(0.18, dur * 0.35));
      }
      return true;
    }

    const wasPlaying = radioStreamDeck.playing && !backgroundSuspended;
    if (wasPlaying && radioStreamDeck.gainNode) {
      const fadeOutSec = Math.min(0.22, dur * 0.45);
      radioStreamDeck.gainNode.gain.cancelScheduledValues(now);
      radioStreamDeck.gainNode.gain.setTargetAtTime(0.0, now, Math.max(0.025, fadeOutSec * 0.35));
      const seq = radioSwitchSeq;
      radioStreamSwapTimer = setTimeout(() => {
        radioStreamSwapTimer = null;
        if (disposed || seq !== radioSwitchSeq || !radioStreamDeck || !ctx) return;
        const t = ctx.currentTime || 0;
        if (!backgroundSuspended && isRadioActivelyAudible(t)) {
          startStreamingDeck(radioStreamDeck, url);
        } else {
          radioStreamDeck.currentUrl = "";
          try {
            radioStreamDeck.el.src = url;
            radioStreamDeck.el.loop = true;
            radioStreamDeck.currentUrl = url;
          } catch {}
        }
        if (radioStreamDeck.gainNode) {
          radioStreamDeck.gainNode.gain.cancelScheduledValues(t);
          radioStreamDeck.gainNode.gain.setValueAtTime(0.0001, t);
          radioStreamDeck.gainNode.gain.setTargetAtTime(1.0, t, Math.max(0.04, dur * 0.30));
        }
      }, Math.round(fadeOutSec * 1000));
      return true;
    }

    if (!backgroundSuspended) {
      startStreamingDeck(radioStreamDeck, url);
    } else {
      try {
        radioStreamDeck.el.src = url;
        radioStreamDeck.el.loop = true;
        radioStreamDeck.currentUrl = url;
      } catch {}
    }
    if (radioStreamDeck.gainNode) {
      radioStreamDeck.gainNode.gain.cancelScheduledValues(now);
      radioStreamDeck.gainNode.gain.setValueAtTime(0.0001, now);
      radioStreamDeck.gainNode.gain.setTargetAtTime(1.0, now, Math.max(0.04, dur * 0.30));
    }
    return true;
  }

  function syncStreamingBgmDecks(immediate = false) {
    if (!streamingSupported || !bgmDayDeck || !bgmNightDeck || disposed) return;
    if (backgroundSuspended) {
      pauseStreamingDeck(bgmDayDeck, true, 0);
      pauseStreamingDeck(bgmNightDeck, true, 0);
      return;
    }
    const now = ctx ? ctx.currentTime || 0 : 0;
    const bgmAudible = Boolean(initialized && !muted && bgmEnabled && !bgmDuckedByRadio && ctx && ctx.state === "running");
    if (!bgmAudible) {
      pauseStreamingDeck(bgmDayDeck, immediate || muted, immediate ? 0 : 950);
      pauseStreamingDeck(bgmNightDeck, immediate || muted, immediate ? 0 : 950);
      return;
    }
    const dayUrl = `${baseUrl}${AUDIO_MANIFEST.bgm_day_roam}`;
    const nightUrl = `${baseUrl}${AUDIO_MANIFEST.bgm_midnight_rain}`;
    if (bgmActiveTrack === "midnight_rain") {
      startStreamingDeck(bgmNightDeck, nightUrl);
      pauseStreamingDeck(bgmDayDeck, immediate, immediate ? 0 : 2150);
    } else {
      startStreamingDeck(bgmDayDeck, dayUrl);
      pauseStreamingDeck(bgmNightDeck, immediate, immediate ? 0 : 2150);
    }
    void now;
  }

  function syncStreamingRadioDeck(immediate = false) {
    if (!streamingSupported || !radioStreamDeck || disposed) return;
    if (backgroundSuspended) {
      pauseStreamingDeck(radioStreamDeck, true, 0);
      return;
    }
    const now = ctx ? ctx.currentTime || 0 : 0;
    const allowPlay = Boolean(
      initialized && !muted && radioEnabled && (drivingActive || bgmInCar || now < radioPreviewUntil) && ctx && ctx.state === "running"
    );
    const curTrack = getCurrentRadioTrack();
    const url = getRadioTrackStreamUrl(curTrack);
    if (allowPlay && url) {
      if (radioStreamDeck.currentUrl !== url) {
        crossfadeRadioStreamToUrl(url, 0.45);
      } else {
        startStreamingDeck(radioStreamDeck, url);
        if (radioStreamDeck.gainNode) {
          radioStreamDeck.gainNode.gain.setTargetAtTime(1.0, now, immediate ? 0.03 : 0.14);
        }
      }
    } else {
      pauseStreamingDeck(radioStreamDeck, immediate || muted, immediate ? 0 : 650);
    }
  }

  function mountAuxLoopsIfReady() {
    if (!initialized || !ctx || disposed) return;
    if (!tireSrc && buffers.has("tire_drift_loop")) {
      tireSrc = startLoopSource(buffers.get("tire_drift_loop"), tireFilter, 0.0);
    }
    if (!hornSrc && buffers.has("horn_nyc")) {
      hornSrc = startLoopSource(buffers.get("horn_nyc"), hornFilter, 0.0);
    }
    if (!sirenSrc && buffers.has("siren_nypd_loop")) {
      sirenSrc = startLoopSource(buffers.get("siren_nypd_loop"), sirenFilter, 0.0);
    }
    if (!ambienceSrc && buffers.has("ambience_nyc_loop")) {
      ambienceSrc = startLoopSource(buffers.get("ambience_nyc_loop"), ambienceFilter, 0.0);
    }
    // World BGM & Car Radio stream via <audio> elements (ZERO decodeAudioData / ZERO PCM RAM!)
    if (streamingSupported) {
      applyRadioBusTarget(false);
      applyBgmBusTarget(false);
      return;
    }
    // Fallback mode (headless/mock lacking MediaElementAudioSourceNode):
    // NEVER decode multi-minute bgm_day_roam/bgm_midnight_rain into PCM `buffers`!
    if (!radioDeckA && !radioDeckB) {
      const curTrack = getCurrentRadioTrack();
      const curBuf = getTrackBufferSync(curTrack) || (!radioUsingCustom ? buffers.get("radio_nyc_cruise") : null);
      if (curBuf) {
        radioDeckA = startLoopSource(curBuf, radioDeckAGain, 0.0);
        activeRadioDeck = 0;
        const now = ctx.currentTime || 0;
        radioDeckAGain.gain.setValueAtTime(1.0, now);
        radioDeckBGain.gain.setValueAtTime(0.0, now);
        applyRadioBusTarget(false);
        applyBgmBusTarget(false);
      }
    }
  }

  function crossfadeRadioToBuffer(newBuffer, fadeSec = 0.85) {
    if (!initialized || !ctx || !newBuffer || disposed) return false;
    const now = ctx.currentTime || 0;
    const dur = Math.max(0.08, fadeSec);
    const nextDeck = activeRadioDeck === 0 ? 1 : 0;

    if (nextDeck === 1) {
      safeStopDisconnect(radioDeckB);
      radioDeckB = startLoopSource(newBuffer, radioDeckBGain, 0.0);
      radioDeckBGain.gain.cancelScheduledValues(now);
      radioDeckAGain.gain.cancelScheduledValues(now);
      radioDeckBGain.gain.setValueAtTime(0.0001, now);
      radioDeckBGain.gain.linearRampToValueAtTime(1.0, now + dur);
      radioDeckAGain.gain.setValueAtTime(radioDeckAGain.gain.value || 1.0, now);
      radioDeckAGain.gain.linearRampToValueAtTime(0.0, now + dur);
      const oldA = radioDeckA;
      radioDeckA = null;
      if (oldA) {
        try {
          oldA.stop(now + dur + 0.08);
        } catch {}
      }
    } else {
      safeStopDisconnect(radioDeckA);
      radioDeckA = startLoopSource(newBuffer, radioDeckAGain, 0.0);
      radioDeckAGain.gain.cancelScheduledValues(now);
      radioDeckBGain.gain.cancelScheduledValues(now);
      radioDeckAGain.gain.setValueAtTime(0.0001, now);
      radioDeckAGain.gain.linearRampToValueAtTime(1.0, now + dur);
      radioDeckBGain.gain.setValueAtTime(radioDeckBGain.gain.value || 1.0, now);
      radioDeckBGain.gain.linearRampToValueAtTime(0.0, now + dur);
      const oldB = radioDeckB;
      radioDeckB = null;
      if (oldB) {
        try {
          oldB.stop(now + dur + 0.08);
        } catch {}
      }
    }

    activeRadioDeck = nextDeck;
    return true;
  }

  async function loadAssetKey(key) {
    if (disposed || !ctx || !canFetch()) return false;
    // HARD INVARIANT: never decodeAudioData multi-minute BGM or streaming radio into PCM RAM!
    if (STREAMING_BGM_KEYS.has(key)) return false;
    if (streamingSupported && key === STREAMING_RADIO_KEY) return false;
    if (buffers.has(key) || inFlightLoads.has(key)) return buffers.has(key);
    const filename = AUDIO_MANIFEST[key];
    if (!filename) return false;
    inFlightLoads.add(key);

    try {
      const resp = await globalThis.fetch(`${baseUrl}${filename}`);
      if (!resp || !resp.ok) {
        failedLoads.add(key);
        return false;
      }
      const arr = await resp.arrayBuffer();
      if (disposed || !ctx) return false;
      const decoded = await decodeBufferCompat(ctx, arr);
      if (disposed || !ctx || !decoded) return false;
      buffers.set(key, decoded);
      failedLoads.delete(key);

      // Mount loops immediately as soon as their buffers finish decoding
      const activeProf = VEHICLE_AUDIO_PROFILES[activeVehicle];
      if (activeProf) {
        mountEngineBankIfReady(activeProf.bank);
      }
      mountAuxLoopsIfReady();
      return true;
    } catch {
      failedLoads.add(key);
      return false;
    } finally {
      inFlightLoads.delete(key);
    }
  }

  function kickLazyAssetPreload() {
    if (loadingStarted || disposed || !ctx || !canFetch()) return;
    loadingStarted = true;

    // Priority order: active vehicle bank -> crisp positive-feedback & crate SFX -> essential driving loops -> remaining compact SFX banks
    // (bgm_day_roam / bgm_midnight_rain / radio_nyc_cruise stream via <audio> — NEVER decoded to PCM!)
    const activeBank = VEHICLE_AUDIO_PROFILES[activeVehicle]?.bank || "v6";
    const bankObj = ENGINE_BANKS[activeBank];
    const priorityKeys = [
      bankObj.idle,
      bankObj.mid,
      bankObj.high,
      "sfx_crate_open",
      "sfx_crate_tick",
      "sfx_ped_smack",
      "sfx_kill_confirm",
      "tire_drift_loop",
      "horn_nyc",
      "exhaust_pop",
      "siren_nypd_loop",
      "sfx_crash_heavy",
      "sfx_ped_launch",
      "sfx_bldg_blast",
      "sfx_bldg_glass",
      "sfx_bldg_collapse",
      "sfx_bldg_rubble",
      "sfx_gta_pistol",
      "sfx_gta_rifle",
      "sfx_gta_shotgun",
      "sfx_gta_rpg_fire",
      "sfx_gta_rpg_boom",
      "sfx_gta_hit_impact",
      "ambience_nyc_loop",
    ];
    if (!streamingSupported) {
      priorityKeys.push(STREAMING_RADIO_KEY);
    }
    const allKeys = Object.keys(AUDIO_MANIFEST);
    const ordered = [];
    for (let i = 0; i < priorityKeys.length; i++) {
      const k = priorityKeys[i];
      if (!STREAMING_BGM_KEYS.has(k) && !(streamingSupported && k === STREAMING_RADIO_KEY) && !ordered.includes(k)) {
        ordered.push(k);
      }
    }
    for (let i = 0; i < allKeys.length; i++) {
      const k = allKeys[i];
      if (!STREAMING_BGM_KEYS.has(k) && !(streamingSupported && k === STREAMING_RADIO_KEY) && !ordered.includes(k)) {
        ordered.push(k);
      }
    }

    // Load Car Radio playlist.json asynchronously (non-blocking)
    loadRadioPlaylistJson();

    // Stagger concurrency (max 4 in-flight fetches) so page rendering stays locked at 60 FPS
    let cursor = 0;
    const pump = () => {
      if (disposed || !ctx) return;
      while (cursor < ordered.length && inFlightLoads.size < 4) {
        const key = ordered[cursor++];
        loadAssetKey(key).then(pump, pump);
      }
    };
    pump();
  }

  async function loadRadioPlaylistJson() {
    if (playlistLoaded || playlistLoading || disposed || !canFetch()) return false;
    playlistLoading = true;
    try {
      const resp = await globalThis.fetch(`${baseUrl}radio/playlist.json`);
      if (!resp || !resp.ok) return false;
      const raw = await resp.json();
      if (disposed) return false;
      const list = Array.isArray(raw)
        ? raw
        : raw && Array.isArray(raw.tracks)
        ? raw.tracks
        : raw && Array.isArray(raw.playlist)
        ? raw.playlist
        : null;
      if (!list || !list.length) return false;

      const parsed = [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item) continue;
        const url = typeof item === "string" ? item : item.url || item.file || item.src || "";
        if (!url) continue;
        const cleanUrl = String(url).trim();
        const fallbackTitle = cleanUrl.split("/").pop().replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
        const title =
          typeof item === "object" && typeof item.title === "string" && item.title.trim()
            ? item.title.trim()
            : fallbackTitle || `Radio Track ${i + 1}`;
        const id =
          typeof item === "object" && typeof item.id === "string" && item.id.trim()
            ? item.id.trim()
            : `pl_${i}_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        parsed.push({
          id,
          title,
          url: cleanUrl,
          artist: typeof item === "object" && typeof item.artist === "string" ? item.artist.trim() : "",
          manifestKey: detectManifestKeyForUrl(cleanUrl),
          isCustom: false,
          buffer: null,
          loading: false,
          failed: false,
        });
      }
      if (!parsed.length) return false;

      // Preserve currently selected track & any user-imported custom tracks
      const prevTrack = getCurrentRadioTrack();
      const customTracks = radioTracks.filter((t) => t.isCustom);
      radioTracks = [...parsed, ...customTracks];

      if (prevTrack) {
        const sameIdx = radioTracks.findIndex(
          (t) =>
            (prevTrack.isCustom && t === prevTrack) ||
            (!prevTrack.isCustom && (t.id === prevTrack.id || t.url === prevTrack.url))
        );
        radioTrackIndex = sameIdx >= 0 ? sameIdx : 0;
      } else {
        radioTrackIndex = 0;
      }
      playlistLoaded = true;
      return true;
    } catch {
      return false;
    } finally {
      playlistLoading = false;
    }
  }

  async function ensureRadioTrackBuffer(track) {
    if (!track || disposed || !ctx) return null;
    // Never decode multi-minute streaming BGM/Flow tracks into PCM buffers
    if (track.manifestKey && STREAMING_BGM_KEYS.has(track.manifestKey)) return null;
    if (streamingSupported) return null;
    const syncBuf = getTrackBufferSync(track);
    if (syncBuf) return syncBuf;
    if (track.manifestKey) {
      await loadAssetKey(track.manifestKey);
      return buffers.get(track.manifestKey) || null;
    }
    if (!track.url || !canFetch()) return null;
    track.loading = true;
    try {
      const resolvedUrl = resolvePlaylistTrackUrl(track.url);
      const resp = await globalThis.fetch(resolvedUrl);
      if (!resp || !resp.ok) {
        track.failed = true;
        return null;
      }
      const arr = await resp.arrayBuffer();
      if (disposed || !ctx) return null;
      const decoded = await decodeBufferCompat(ctx, arr);
      if (disposed || !ctx || !decoded) return null;
      track.buffer = decoded;
      track.failed = false;
      return decoded;
    } catch {
      track.failed = true;
      return null;
    } finally {
      track.loading = false;
    }
  }

  function initOnGesture() {
    if (disposed) return false;
    if (!initialized) {
      if (!buildGraph()) return false;
    }
    if (!backgroundSuspended) {
      resumeContextSafe(() => {
        mountAuxLoopsIfReady();
        scheduleBgmCrossfade(bgmActiveTrack, false);
        applyRadioBusTarget(false);
      });
    }
    kickLazyAssetPreload();
    return initialized;
  }

  function playOneShot(key, opts = {}) {
    if (!initialized || disposed || muted || !ctx || ctx.state !== "running") return false;
    const buf = buffers.get(key);
    if (!buf) return false;
    try {
      const now = (ctx.currentTime || 0) + (opts.delaySec || 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(clamp(opts.rate || 1.0, 0.55, 1.65), now);

      const g = ctx.createGain();
      const gainPeak = clamp(opts.gain ?? 0.55, 0.001, 1.25);
      g.gain.setValueAtTime(gainPeak, now);

      if (opts.maxDurationSec && opts.maxDurationSec > 0.03) {
        const endT = now + opts.maxDurationSec;
        const fadeStart = Math.max(now + 0.015, endT - 0.045);
        g.gain.setValueAtTime(gainPeak, fadeStart);
        g.gain.exponentialRampToValueAtTime(0.0008, endT);
      }

      if (opts.lowpassHz && opts.lowpassHz > 80) {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(opts.lowpassHz, now);
        lp.Q.setValueAtTime(0.7, now);
        src.connect(lp);
        lp.connect(g);
      } else {
        src.connect(g);
      }
      g.connect(compressor);

      const startOffset = opts.offsetSec || 0;
      if (typeof opts.onEnded === "function") {
        src.onended = opts.onEnded;
      }
      if (opts.maxDurationSec && opts.maxDurationSec > 0.03) {
        src.start(now, startOffset, opts.maxDurationSec + 0.02);
      } else {
        src.start(now, startOffset);
      }
      return true;
    } catch {
      return false;
    }
  }

  // Real exhaust decel crackle / upshift pop
  function triggerBackfirePop(intensity = 0.65, doublePop = false) {
    if (!initialized || disposed || muted || !ctx || ctx.state !== "running") return;
    const clamped = clamp01(intensity);
    if (clamped < 0.08) return;
    const now = ctx.currentTime || 0;
    if (now - lastBackfireTime < 0.085) return;
    lastBackfireTime = now;

    playOneShot("exhaust_pop", {
      gain: 0.42 * clamped,
      rate: 0.96 * nextPitchVar(1.0),
      lowpassHz: 3200,
    });
    if (doublePop) {
      playOneShot("exhaust_pop", {
        delaySec: 0.082,
        gain: 0.30 * clamped,
        rate: 1.04 * nextPitchVar(1.0),
        lowpassHz: 2900,
      });
      playOneShot("exhaust_pop", {
        delaySec: 0.165,
        gain: 0.21 * clamped,
        rate: 0.92 * nextPitchVar(1.0),
        lowpassHz: 2600,
      });
    }
  }

  function triggerImpact(intensity = 0.5) {
    if (!initialized || disposed || muted || !ctx || ctx.state !== "running") return;
    const clamped = clamp01(intensity);
    if (clamped < 0.04) return;
    const now = ctx.currentTime || 0;
    if (now - lastImpactTime < 0.095) return;
    lastImpactTime = now;
    impactDuckUntil = Math.max(impactDuckUntil, now + 0.65);

    playOneShot("sfx_crash_heavy", {
      gain: (0.28 + clamped * 0.52),
      rate: lerp(0.88, 1.08, clamped) * nextPitchVar(0.8),
      lowpassHz: lerp(1400, 3800, clamped),
    });
  }

  function triggerCurbThump(intensity = 0.35) {
    if (!initialized || disposed || muted || !ctx || ctx.state !== "running") return;
    const clamped = clamp01(intensity);
    if (clamped < 0.05) return;
    const now = ctx.currentTime || 0;
    if (now - lastCurbTime < 0.12) return;
    lastCurbTime = now;

    // Warm low-passed suspension rubber thump from real chassis impact sample
    playOneShot("sfx_crash_heavy", {
      gain: 0.28 * clamped,
      rate: 0.74 * nextPitchVar(0.6),
      lowpassHz: 280,
      maxDurationSec: 0.16,
    });
  }

  /**
   * Distance-attenuated, concurrency-capped Phase-11 Building Destruction Foley SFX.
   * Supported `type`: `"blast" | "glass" | "collapse" | "rubble" | "vehicle_ram"`.
   * Cleanly silenced (returns `false`) when audio is muted, disposed, or uninitialized.
   */
  function playBuildingDestructionSound(type = "blast", distanceM = 20, intensity = 1.0) {
    if (disposed || muted || !initialized || !ctx || ctx.state !== "running") return false;
    const kind = String(type || "blast").toLowerCase();
    const dist = Math.max(0, Number.isFinite(distanceM) ? distanceM : 20);
    const inten = clamp(Number.isFinite(intensity) ? intensity : 1.0, 0.05, 1.35);

    const maxAudibleDist = kind === "collapse" ? 850.0 : kind === "blast" ? 600.0 : 420.0;
    if (dist > maxAudibleDist) return false;

    const now = ctx.currentTime || 0;
    if (activeBldgVoices >= MAX_BLDG_VOICES && kind !== "collapse") return false;

    // Per-type anti-stacking cooldowns
    if (kind === "blast") {
      if (now - cdBldgBlast < 0.085) return false;
      cdBldgBlast = now;
    } else if (kind === "glass") {
      if (now - cdBldgGlass < 0.11) return false;
      cdBldgGlass = now;
    } else if (kind === "collapse") {
      if (now - cdBldgCollapse < 0.42) return false;
      cdBldgCollapse = now;
    } else if (kind === "rubble") {
      if (now - cdBldgRubble < 0.13) return false;
      cdBldgRubble = now;
    } else if (kind === "vehicle_ram") {
      if (now - cdBldgRam < 0.15) return false;
      cdBldgRam = now;
    }

    // Physical Manhattan canyon inverse-distance rolloff + air-absorption lowpass
    const refDist = kind === "collapse" ? 42.0 : kind === "blast" ? 28.0 : 20.0;
    const atten = 1.0 / (1.0 + Math.pow(dist / refDist, 1.32));
    const gainScaled = clamp(atten * inten, 0.0, 1.15);
    if (gainScaled < 0.015) return false;

    const dist01 = clamp01(dist / maxAudibleDist);
    const airLowpass = lerp(5600, 920, dist01);

    const playTracked = (key, opts) => {
      if (activeBldgVoices >= MAX_BLDG_VOICES && kind !== "collapse") return false;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        activeBldgVoices = Math.max(0, activeBldgVoices - 1);
      };
      activeBldgVoices++;
      const ok = playOneShot(key, { ...opts, onEnded: release });
      if (!ok) {
        release();
      }
      return ok;
    };

    let played = false;
    worldEventsTriggered++;

    if (kind === "collapse") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 2.6);
      played = playTracked("sfx_bldg_collapse", {
        gain: clamp(0.92 * gainScaled, 0.02, 1.05),
        rate: lerp(0.94, 1.04, clamp01(inten)) * nextPitchVar(0.5),
        lowpassHz: Math.min(airLowpass, 5200),
      });
    } else if (kind === "glass") {
      played = playTracked("sfx_bldg_glass", {
        gain: clamp(0.76 * gainScaled, 0.02, 0.92),
        rate: nextPitchVar(0.9),
        lowpassHz: Math.min(airLowpass, 5600),
      });
    } else if (kind === "rubble") {
      played = playTracked("sfx_bldg_rubble", {
        gain: clamp(0.78 * gainScaled, 0.02, 0.94),
        rate: nextPitchVar(0.85),
        lowpassHz: Math.min(airLowpass, 4800),
      });
    } else if (kind === "vehicle_ram") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 0.9);
      const p1 = playTracked("sfx_bldg_rubble", {
        gain: clamp(0.76 * gainScaled, 0.02, 0.92),
        rate: 0.92 * nextPitchVar(0.7),
        lowpassHz: Math.min(airLowpass, 3800),
      });
      const p2 = playTracked("sfx_bldg_glass", {
        delaySec: 0.035,
        gain: clamp(0.58 * gainScaled, 0.02, 0.78),
        rate: 1.04 * nextPitchVar(0.8),
        lowpassHz: Math.min(airLowpass, 5200),
        maxDurationSec: 0.95,
      });
      played = p1 || p2;
    } else {
      // Default: "blast"
      impactDuckUntil = Math.max(impactDuckUntil, now + 1.1);
      played = playTracked("sfx_bldg_blast", {
        gain: clamp(0.90 * gainScaled, 0.02, 1.05),
        rate: lerp(0.92, 1.06, clamp01(inten)) * nextPitchVar(0.7),
        lowpassHz: Math.min(airLowpass, 5400),
      });
    }
    return played;
  }

  /**
   * Distance-attenuated, concurrency-capped Phase-12 GTA Weapon & Explosion Foley SFX.
   * Supported `type`:
   *   `"pistol" | "rifle" | "shotgun" | "rpg_fire" | "rpg_boom" | "c4_beep" | "hit_impact" | "car_explode"`
   *   (plus aliases `"fists"`, `"melee"`, `"rpg"`, `"c4"`, `"c4_detonate"`).
   * 100% mastered real-sample / zero-oscillator playback. Returns `false` when muted/disposed/headless.
   */
  function playWeaponSound(type = "pistol", distM = 5, intensity = 1.0) {
    if (disposed || muted || !initialized || !ctx || ctx.state !== "running") return false;
    const rawKind = String(type || "pistol").toLowerCase();
    const kind =
      rawKind === "fists" || rawKind === "melee"
        ? "hit_impact"
        : rawKind === "rpg"
        ? "rpg_fire"
        : rawKind === "c4" || rawKind === "c4_detonate" || rawKind === "explosion"
        ? "rpg_boom"
        : rawKind;

    const dist = Math.max(0, Number.isFinite(distM) ? distM : 5);
    const inten = clamp(Number.isFinite(intensity) ? intensity : 1.0, 0.05, 1.35);

    const isBigBoom = kind === "rpg_boom" || kind === "car_explode";
    const maxAudibleDist = isBigBoom ? 780.0 : kind === "c4_beep" ? 65.0 : 380.0;
    if (dist > maxAudibleDist) return false;

    const now = ctx.currentTime || 0;
    if (activeWeaponVoices >= MAX_WEAPON_VOICES && !isBigBoom) return false;

    if (kind === "pistol") {
      if (now - cdWpnPistol < 0.055) return false;
      cdWpnPistol = now;
    } else if (kind === "rifle") {
      if (now - cdWpnRifle < 0.045) return false;
      cdWpnRifle = now;
    } else if (kind === "shotgun") {
      if (now - cdWpnShotgun < 0.14) return false;
      cdWpnShotgun = now;
    } else if (kind === "rpg_fire") {
      if (now - cdWpnRpgFire < 0.18) return false;
      cdWpnRpgFire = now;
    } else if (kind === "rpg_boom") {
      if (now - cdWpnRpgBoom < 0.09) return false;
      cdWpnRpgBoom = now;
    } else if (kind === "c4_beep") {
      if (now - cdWpnC4Beep < 0.08) return false;
      cdWpnC4Beep = now;
    } else if (kind === "hit_impact") {
      if (now - cdWpnHit < 0.045) return false;
      cdWpnHit = now;
    } else if (kind === "car_explode") {
      if (now - cdWpnCarExplode < 0.14) return false;
      cdWpnCarExplode = now;
    }

    const refDist = isBigBoom ? 38.0 : kind === "c4_beep" ? 12.0 : 24.0;
    const atten = 1.0 / (1.0 + Math.pow(dist / refDist, 1.28));
    const gainScaled = clamp(atten * inten, 0.0, 1.18);
    if (gainScaled < 0.015) return false;

    const dist01 = clamp01(dist / maxAudibleDist);
    const airLowpass = lerp(5800, 980, dist01);

    const playTrackedWpn = (key, opts) => {
      if (activeWeaponVoices >= MAX_WEAPON_VOICES && !isBigBoom) return false;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        activeWeaponVoices = Math.max(0, activeWeaponVoices - 1);
      };
      activeWeaponVoices++;
      const ok = playOneShot(key, { ...opts, onEnded: release });
      if (!ok) release();
      return ok;
    };

    worldEventsTriggered++;

    if (kind === "pistol") {
      return playTrackedWpn("sfx_gta_pistol", {
        gain: clamp(0.84 * gainScaled, 0.02, 1.02),
        rate: nextPitchVar(0.65),
        lowpassHz: Math.min(airLowpass, 5600),
      });
    }
    if (kind === "rifle") {
      return playTrackedWpn("sfx_gta_rifle", {
        gain: clamp(0.86 * gainScaled, 0.02, 1.04),
        rate: nextPitchVar(0.75),
        lowpassHz: Math.min(airLowpass, 5600),
      });
    }
    if (kind === "shotgun") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 0.55);
      return playTrackedWpn("sfx_gta_shotgun", {
        gain: clamp(0.95 * gainScaled, 0.02, 1.12),
        rate: nextPitchVar(0.5),
        lowpassHz: Math.min(airLowpass, 5400),
      });
    }
    if (kind === "rpg_fire") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 0.9);
      return playTrackedWpn("sfx_gta_rpg_fire", {
        gain: clamp(0.92 * gainScaled, 0.02, 1.08),
        rate: nextPitchVar(0.45),
        lowpassHz: Math.min(airLowpass, 5200),
      });
    }
    if (kind === "rpg_boom") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 1.85);
      return playTrackedWpn("sfx_gta_rpg_boom", {
        gain: clamp(1.02 * gainScaled, 0.02, 1.18),
        rate: lerp(0.93, 1.05, clamp01(inten)) * nextPitchVar(0.55),
        lowpassHz: Math.min(airLowpass, 5400),
      });
    }
    if (kind === "c4_beep") {
      // Zero-oscillator sample chirp: crisp short high-pitched sample pulse from real horn_nyc
      return playTrackedWpn("horn_nyc", {
        gain: clamp(0.32 * gainScaled, 0.02, 0.45),
        rate: 1.58,
        lowpassHz: Math.min(airLowpass, 2800),
        maxDurationSec: 0.085,
      });
    }
    if (kind === "car_explode") {
      impactDuckUntil = Math.max(impactDuckUntil, now + 2.0);
      const p1 = playTrackedWpn("sfx_gta_rpg_boom", {
        gain: clamp(0.98 * gainScaled, 0.02, 1.15),
        rate: 0.96 * nextPitchVar(0.5),
        lowpassHz: Math.min(airLowpass, 5200),
      });
      const p2 = playTrackedWpn("sfx_crash_heavy", {
        delaySec: 0.025,
        gain: clamp(0.68 * gainScaled, 0.02, 0.88),
        rate: 0.88 * nextPitchVar(0.6),
        lowpassHz: Math.min(airLowpass, 3800),
      });
      const p3 = playTrackedWpn("sfx_glass_shatter", {
        delaySec: 0.06,
        gain: clamp(0.48 * gainScaled, 0.02, 0.68),
        rate: 1.04 * nextPitchVar(0.7),
        lowpassHz: Math.min(airLowpass, 4800),
      });
      return p1 || p2 || p3;
    }
    // Default / "hit_impact"
    return playTrackedWpn("sfx_gta_hit_impact", {
      gain: clamp(0.82 * gainScaled, 0.02, 0.98),
      rate: nextPitchVar(0.85),
      lowpassHz: Math.min(airLowpass, 5000),
    });
  }

  function triggerPedestrianLaunch(intensity = 0.75) {
    if (disposed) return false;
    const clamped = clamp01(Number.isFinite(intensity) ? intensity : 0.75);
    worldEventsTriggered++;
    if (!initialized || muted || !ctx || ctx.state !== "running") return true;
    const now = ctx.currentTime || 0;
    if (now - cdPed < 0.16) return true;
    cdPed = now;
    impactDuckUntil = Math.max(impactDuckUntil, now + 0.75);

    playOneShot("sfx_ped_launch", {
      gain: 0.48 + clamped * 0.38,
      rate: lerp(0.95, 1.06, clamped) * nextPitchVar(0.6),
      lowpassHz: 4800,
    });
    return true;
  }

  /**
   * Real-Sample Material-Specific World Destruction Foley SFX!
   * Accepts `{ type, intensity }` or `(typeString, intensity)`.
   * Supported types: 'hydrant', 'lamp', 'pole', 'signal', 'glass', 'shelter',
   * 'trash', 'bin', 'mailbox', 'meter', 'cafe', 'cone', 'kiosk',
   * 'parked', 'vehicle', 'car', 'tree', 'pier', 'wall', 'solid', 'pedestrian', 'ped'
   */
  function triggerWorldEvent(evt, fallbackIntensity = 0.65) {
    if (disposed || !evt) return false;
    const rawType = typeof evt === "string" ? evt : evt.type || evt.materialType || "";
    const type = String(rawType).toLowerCase();
    if (!type) return false;

    const intensity = clamp01(
      typeof evt === "object" && Number.isFinite(evt.intensity) ? evt.intensity : fallbackIntensity
    );

    if (type === "pedestrian" || type === "ped" || type === "ped_launch") {
      return triggerPedestrianLaunch(Math.max(0.45, intensity));
    }

    worldEventsTriggered++;
    if (!initialized || muted || !ctx || ctx.state !== "running") return true;
    const now = ctx.currentTime || 0;

    try {
      if (type === "hydrant" || type === "fire_hydrant") {
        if (now - cdHydrant < 0.26) return true;
        cdHydrant = now;
        impactDuckUntil = Math.max(impactDuckUntil, now + 1.0);
        playOneShot("sfx_metal_clatter", {
          gain: 0.42 * Math.max(0.45, intensity),
          rate: 0.84,
          lowpassHz: 2600,
          maxDurationSec: 0.35,
        });
        playOneShot("sfx_hydrant_water", {
          delaySec: 0.04,
          gain: 0.56 * Math.max(0.55, intensity),
          rate: nextPitchVar(0.5),
          lowpassHz: 4200,
        });
        return true;
      }

      if (type === "lamp" || type === "pole" || type === "signal" || type === "streetlamp") {
        if (now - cdLamp < 0.15) return true;
        cdLamp = now;
        playOneShot("sfx_metal_clatter", {
          gain: 0.54 * Math.max(0.45, intensity),
          rate: 0.90 * nextPitchVar(0.8),
          lowpassHz: 3600,
        });
        playOneShot("sfx_crash_heavy", {
          gain: 0.32 * Math.max(0.4, intensity),
          rate: 1.08,
          lowpassHz: 1800,
          maxDurationSec: 0.35,
        });
        return true;
      }

      if (type === "glass" || type === "shelter" || type === "window") {
        if (now - cdGlass < 0.14) return true;
        cdGlass = now;
        playOneShot("sfx_glass_shatter", {
          gain: 0.52 * Math.max(0.45, intensity),
          rate: nextPitchVar(0.8),
          lowpassHz: 5400,
        });
        return true;
      }

      if (
        type === "trash" ||
        type === "bin" ||
        type === "mailbox" ||
        type === "meter" ||
        type === "cafe" ||
        type === "cone" ||
        type === "kiosk"
      ) {
        if (now - cdTrash < 0.11) return true;
        cdTrash = now;
        playOneShot("sfx_metal_clatter", {
          gain: 0.48 * Math.max(0.45, intensity),
          rate: 1.06 * nextPitchVar(1.0),
          lowpassHz: 3800,
        });
        return true;
      }

      if (type === "parked" || type === "vehicle" || type === "car") {
        if (now - cdParked < 0.18) return true;
        cdParked = now;
        triggerImpact(Math.max(0.58, intensity));
        // Brief NYC parked-car alarm chirp from real horn recording
        playOneShot("horn_nyc", {
          delaySec: 0.15,
          gain: 0.22,
          rate: 1.24,
          lowpassHz: 2600,
          maxDurationSec: 0.16,
        });
        playOneShot("horn_nyc", {
          delaySec: 0.36,
          gain: 0.18,
          rate: 1.24,
          lowpassHz: 2600,
          maxDurationSec: 0.15,
        });
        return true;
      }

      if (type === "tree" || type === "pier" || type === "wall" || type === "solid") {
        if (now - cdTree < 0.14) return true;
        cdTree = now;
        playOneShot("sfx_crash_heavy", {
          gain: 0.62 * Math.max(0.48, intensity),
          rate: 0.78 * nextPitchVar(0.6),
          lowpassHz: 850,
        });
        return true;
      }

      triggerImpact(intensity);
      return true;
    } catch {
      return false;
    }
  }

  function setVehicleType(vType) {
    const resolved = resolveAudioProfileId(vType);
    activeVehicle = resolved;
    const prof = VEHICLE_AUDIO_PROFILES[activeVehicle];
    if (initialized && ctx && !disposed) {
      mountEngineBankIfReady(prof.bank);
      const now = ctx.currentTime || 0;
      if (engBassShelf) engBassShelf.gain.setTargetAtTime(prof.bassBoostDb, now, 0.05);
      if (engLowpass) engLowpass.Q.setTargetAtTime(prof.filterQ, now, 0.05);
    }
    return activeVehicle;
  }

  function setMuted(isMuted) {
    muted = Boolean(isMuted);
    if (initialized && masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0.0 : masterVolume, ctx.currentTime || 0, 0.03);
      applyRadioBusTarget(false);
    }
  }

  function setVolume(vol) {
    masterVolume = clamp01(Number.isFinite(vol) ? vol : masterVolume);
    if (initialized && masterGain && ctx && !muted) {
      masterGain.gain.setTargetAtTime(masterVolume, ctx.currentTime || 0, 0.03);
    }
  }

  function isRadioActivelyAudible(now) {
    if (disposed || muted || backgroundSuspended || !radioEnabled) return false;
    const inCarOrPreview = drivingActive || bgmInCar || now < radioPreviewUntil;
    if (!inCarOrPreview) return false;
    const curTrack = getCurrentRadioTrack();
    if (streamingSupported) {
      return Boolean(curTrack && (curTrack.objectUrl || curTrack.url || getTrackBufferSync(curTrack)));
    }
    const hasBuf = Boolean(getTrackBufferSync(curTrack) || buffers.has("radio_nyc_cruise"));
    const isLoadingTrack = Boolean(
      radioLoadingCustom ||
        (curTrack && curTrack.loading) ||
        (curTrack && curTrack.manifestKey && inFlightLoads.has(curTrack.manifestKey))
    );
    return hasBuf || isLoadingTrack;
  }

  function scheduleBgmCrossfade(nextTrack, immediate = false) {
    if (!initialized || !ctx || !bgmDayGain || !bgmNightGain || disposed) return;
    if (!immediate && bgmAppliedTrack === nextTrack) return;
    const now = ctx.currentTime || 0;
    const toNight = nextTrack === "midnight_rain";
    const targetDay = toNight ? 0.0 : 1.0;
    const targetNight = toNight ? 1.0 : 0.0;
    bgmAppliedTrack = nextTrack;

    if (immediate) {
      try {
        bgmDayGain.gain.cancelScheduledValues(now);
        bgmNightGain.gain.cancelScheduledValues(now);
        bgmDayGain.gain.setValueAtTime(targetDay, now);
        bgmNightGain.gain.setValueAtTime(targetNight, now);
      } catch {
        bgmDayGain.gain.setTargetAtTime(targetDay, now, 0.02);
        bgmNightGain.gain.setTargetAtTime(targetNight, now, 0.02);
      }
      return;
    }

    // Smooth ~2.0s equal-power cos/sin crossfade (0 GC using pre-allocated Float32Arrays)
    const fadeDur = 2.0;
    const curDay = clamp01(Number.isFinite(bgmDayGain.gain.value) ? bgmDayGain.gain.value : toNight ? 1.0 : 0.0);
    const curNight = clamp01(Number.isFinite(bgmNightGain.gain.value) ? bgmNightGain.gain.value : toNight ? 0.0 : 1.0);
    for (let i = 0; i < BGM_CURVE_STEPS; i++) {
      const u = i / (BGM_CURVE_STEPS - 1);
      const wIn = Math.sin(u * HALF_PI);
      const wOut = Math.cos(u * HALF_PI);
      bgmCurveDayScratch[i] = toNight ? curDay * wOut : lerp(curDay, 1.0, wIn);
      bgmCurveNightScratch[i] = toNight ? lerp(curNight, 1.0, wIn) : curNight * wOut;
    }

    try {
      bgmDayGain.gain.cancelScheduledValues(now);
      bgmNightGain.gain.cancelScheduledValues(now);
      bgmDayGain.gain.setValueAtTime(curDay, now);
      bgmNightGain.gain.setValueAtTime(curNight, now);
      if (typeof bgmDayGain.gain.setValueCurveAtTime === "function") {
        bgmDayGain.gain.setValueCurveAtTime(bgmCurveDayScratch, now + 0.002, fadeDur);
        bgmNightGain.gain.setValueCurveAtTime(bgmCurveNightScratch, now + 0.002, fadeDur);
      } else {
        bgmDayGain.gain.setTargetAtTime(targetDay, now, fadeDur / 3.0);
        bgmNightGain.gain.setTargetAtTime(targetNight, now, fadeDur / 3.0);
      }
    } catch {
      bgmDayGain.gain.setTargetAtTime(targetDay, now, fadeDur / 3.0);
      bgmNightGain.gain.setTargetAtTime(targetNight, now, fadeDur / 3.0);
    }
  }

  function applyBgmBusTarget(immediate = false) {
    const now = ctx ? ctx.currentTime || 0 : 0;
    bgmDuckedByRadio = isRadioActivelyAudible(now);
    if (!initialized || !bgmBusGain || !ctx || disposed) return;

    const hasAnyBgm = streamingSupported ? Boolean(bgmDayDeck && bgmNightDeck) : Boolean(bgmDaySrc || bgmNightSrc);
    let target = 0.0;
    if (bgmEnabled && !muted && !backgroundSuspended && !bgmDuckedByRadio && hasAnyBgm) {
      const impactDucked = sirenOnState || now < impactDuckUntil;
      target = impactDucked ? bgmVolume * 0.52 : bgmVolume;
    }
    dbgBgmGain = target;
    if (immediate || Math.abs(target - lastBgmBusTarget) >= 0.0005) {
      lastBgmBusTarget = target;
      const tau = immediate ? 0.04 : target <= 0.0005 ? 0.24 : 0.52;
      bgmBusGain.gain.setTargetAtTime(target, now, tau);
    }
    syncStreamingBgmDecks(immediate);
  }

  function applyRadioBusTarget(immediate = false) {
    if (!initialized || !radioBusGain || !ctx || disposed) return;
    const now = ctx.currentTime || 0;
    const allowPlay = radioEnabled && !muted && !backgroundSuspended && (drivingActive || bgmInCar || now < radioPreviewUntil);
    const ducked = sirenOnState || now < impactDuckUntil;
    const target = allowPlay ? (ducked ? radioVolume * 0.56 : radioVolume) : 0.0;
    dbgRadioGain = target;
    if (immediate || Math.abs(target - lastRadioBusTarget) >= 0.0005) {
      lastRadioBusTarget = target;
      radioBusGain.gain.setTargetAtTime(target, now, immediate ? 0.04 : 0.18);
    }
    syncStreamingRadioDeck(immediate);
    applyBgmBusTarget(immediate);
  }

  /**
   * Dynamic Multi-Scene World BGM Context Updater (0-GC hot-loop safe!).
   * Smoothly crossfades (~2.0s equal-power) between Daytime Roam BGM (Golden Hour Cruise)
   * and Midnight Neon Rain BGM (Midnight Rain) whenever `isNight || isRaining`, pauses
   * inactive <audio> decoders after fade-out (0% CPU), and cleanly ducks World BGM to 0.0
   * whenever Car Radio is actively playing.
   */
  function updateBgmContext(context = {}) {
    if (disposed) return getBgmState();
    const prevInCar = bgmInCar;
    if (context && typeof context === "object") {
      if (context.isNight !== undefined) bgmIsNight = Boolean(context.isNight);
      else if (Number.isFinite(context.nightFactor)) bgmIsNight = context.nightFactor >= 0.45;
      if (context.isRaining !== undefined) bgmIsRaining = Boolean(context.isRaining);
      if (context.inCar !== undefined) bgmInCar = Boolean(context.inCar);
      if (context.bgmEnabled !== undefined) bgmEnabled = Boolean(context.bgmEnabled);
    }

    // When exiting vehicle, stop any car radio preview so World BGM fades cleanly back in
    if (prevInCar && !bgmInCar) {
      radioPreviewUntil = 0;
      if (!drivingActive) {
        applyRadioBusTarget(false);
      }
    }

    const nextTrack = bgmIsNight || bgmIsRaining ? "midnight_rain" : "day";
    bgmActiveTrack = nextTrack;

    if (initialized && ctx && ctx.state === "running" && !backgroundSuspended) {
      if (!streamingSupported && (!bgmDaySrc || !bgmNightSrc)) {
        mountAuxLoopsIfReady();
      }
      scheduleBgmCrossfade(nextTrack, false);
      if (prevInCar !== bgmInCar) {
        applyRadioBusTarget(false);
      } else {
        applyBgmBusTarget(false);
      }
    }
    return getBgmState();
  }

  function setBgmEnabled(enabled) {
    bgmEnabled = Boolean(enabled);
    if (bgmEnabled && !initialized) {
      initOnGesture();
    }
    applyBgmBusTarget(false);
    return bgmEnabled;
  }

  function toggleBgm() {
    return setBgmEnabled(!bgmEnabled);
  }

  function getBgmState() {
    const activeDeck = bgmActiveTrack === "midnight_rain" ? bgmNightDeck : bgmDayDeck;
    const playing = streamingSupported
      ? Boolean(
          initialized &&
            !disposed &&
            !muted &&
            !backgroundSuspended &&
            bgmEnabled &&
            !bgmDuckedByRadio &&
            activeDeck &&
            (activeDeck.playing || activeDeck.wantsPlay)
        )
      : false;
    return {
      enabled: bgmEnabled,
      activeTrack: bgmActiveTrack,
      activeTrackTitle: bgmActiveTrack === "midnight_rain" ? "Midnight Rain" : "Golden Hour Cruise",
      isMuted: Boolean(muted || !bgmEnabled || bgmDuckedByRadio || backgroundSuspended),
      duckedByRadio: bgmDuckedByRadio,
      playing,
      ready: Boolean(streamingSupported),
      bgmStreamingMode: "media-element",
      isNight: bgmIsNight,
      isRaining: bgmIsRaining,
      inCar: bgmInCar,
      volume: bgmVolume,
    };
  }

  /**
   * Celebratory Loot-Crate Open / Reward Fanfare SFX (`sfx_crate_open.mp3`)
   * with subtle harmonic pitch shimmer for Legendary/Exotic vs Standard drops.
   */
  function playCrateOpenSfx(rarity = "standard") {
    if (disposed || muted) return false;
    if (!initialized) {
      initOnGesture();
    }
    if (!initialized || !ctx || ctx.state !== "running") return false;
    if (!buffers.has("sfx_crate_open")) {
      loadAssetKey("sfx_crate_open");
      return false;
    }

    const tier = String(rarity || "standard").toLowerCase();
    const now = ctx.currentTime || 0;
    impactDuckUntil = Math.max(impactDuckUntil, now + 2.2);
    applyBgmBusTarget(false);
    worldEventsTriggered++;

    if (tier === "legendary" || tier === "mythic" || tier === "gold" || tier === "exotic" || tier === "ultra") {
      const p1 = playOneShot("sfx_crate_open", {
        gain: 0.94,
        rate: 1.05,
        lowpassHz: 11000,
      });
      // Lush harmonic unison shimmer layer for Legendary / Gold reward reveal (zero dissonance!)
      playOneShot("sfx_crate_open", {
        delaySec: 0.026,
        gain: 0.24,
        rate: 1.058,
        lowpassHz: 6200,
      });
      return p1;
    }
    if (tier === "covert") {
      const p1 = playOneShot("sfx_crate_open", {
        gain: 0.92,
        rate: 1.035,
        lowpassHz: 10600,
      });
      playOneShot("sfx_crate_open", {
        delaySec: 0.024,
        gain: 0.18,
        rate: 1.042,
        lowpassHz: 5800,
      });
      return p1;
    }
    if (tier === "epic" || tier === "rare" || tier === "purple" || tier === "blue" || tier === "classified" || tier === "restricted") {
      return playOneShot("sfx_crate_open", {
        gain: 0.88,
        rate: 1.02,
        lowpassHz: 9600,
      });
    }
    return playOneShot("sfx_crate_open", {
      gain: 0.80,
      rate: 0.98,
      lowpassHz: 8400,
    });
  }

  /**
   * Crisp zero-oscillator mechanical ratchet tick SFX (`sfx_crate_tick.mp3`)
   * for CS:GO horizontal case-opening roulette cards crossing the center needle.
   * Rate-limited (>= 24ms cooldown), pitch subtly tracks roulette speed01.
   */
  function playCrateTickSfx(speed01 = 0.5) {
    if (disposed || muted || backgroundSuspended || !initialized || !ctx || ctx.state !== "running") return false;
    if (!buffers.has("sfx_crate_tick")) {
      loadAssetKey("sfx_crate_tick");
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - cdCrateTick < 0.024) return false;
    cdCrateTick = now;
    const s = clamp(Number.isFinite(speed01) ? speed01 : 0.5, 0, 1);
    worldEventsTriggered++;
    return playOneShot("sfx_crate_tick", {
      gain: 0.42,
      rate: 0.94 + s * 0.14,
      lowpassHz: 3200,
    });
  }

  function playUnlockSfx(rarity = "rare") {
    return playCrateOpenSfx(rarity);
  }

  /**
   * Punchy kinetic pedestrian-launch impact SFX (`sfx_ped_smack.mp3`)
   * with subtle pitch variance in [0.94 .. 1.10].
   */
  function playPedSmackSfx(intensity = 0.8) {
    if (disposed || muted || backgroundSuspended || !initialized || !ctx || ctx.state !== "running") return false;
    if (!buffers.has("sfx_ped_smack")) {
      loadAssetKey("sfx_ped_smack");
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - cdPedSmack < 0.045) return false;
    cdPedSmack = now;
    const clamped = clamp(Number.isFinite(intensity) ? intensity : 0.8, 0.1, 1.35);
    worldEventsTriggered++;
    return playOneShot("sfx_ped_smack", {
      gain: clamp(0.45 + clamped * 0.42, 0.1, 1.05),
      rate: nextSmackPitch(),
      lowpassHz: 7400,
    });
  }

  /**
   * Crisp warm golden tactile kill/combo/takedown/bounty confirmation double-chime (`sfx_kill_confirm.mp3`)
   * with subtle ascending harmonic pitch: 1.0 + min(comboCount - 1, 6) * 0.045.
   */
  function playKillConfirmSfx(comboCount = 1) {
    if (disposed || muted || backgroundSuspended || !initialized || !ctx || ctx.state !== "running") return false;
    if (!buffers.has("sfx_kill_confirm")) {
      loadAssetKey("sfx_kill_confirm");
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - cdKillConfirm < 0.06) return false;
    cdKillConfirm = now;
    const combo = Number.isFinite(comboCount) ? Math.max(1, comboCount) : 1;
    const rate = 1.0 + Math.min(combo - 1, 6) * 0.045;
    worldEventsTriggered++;
    return playOneShot("sfx_kill_confirm", {
      gain: clamp(0.76 + Math.min(combo - 1, 6) * 0.03, 0.5, 0.98),
      rate,
      lowpassHz: 9200,
    });
  }

  /**
   * Suspend AudioContext and immediately pause all active <audio> streaming elements
   * for 0% background CPU consumption (safe against repeated calls).
   */
  function suspendForBackground() {
    if (disposed) return false;
    const wasAlreadySuspended = backgroundSuspended;
    backgroundSuspended = true;

    if (radioStreamSwapTimer !== null) {
      try {
        clearTimeout(radioStreamSwapTimer);
      } catch {}
      radioStreamSwapTimer = null;
    }

    const decks = [bgmDayDeck, bgmNightDeck, radioStreamDeck];
    for (let i = 0; i < decks.length; i++) {
      const d = decks[i];
      if (!d) continue;
      if (!wasAlreadySuspended) {
        d.pausedForBackground = Boolean(d.wantsPlay || d.playing);
      }
      clearDeckPauseTimer(d);
      safePauseMediaElement(d.el);
      d.playing = false;
    }

    if (ctx && ctx.state === "running" && typeof ctx.suspend === "function") {
      try {
        const p = ctx.suspend();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        // Ignore suspend errors in headless mocks
      }
    }
    return true;
  }

  /**
   * Resume AudioContext and cleanly restore streaming <audio> elements that were
   * active before suspendForBackground() (respecting current mute/duck/enable flags).
   */
  function resumeFromBackground() {
    if (disposed) return false;
    backgroundSuspended = false;

    const restore = () => {
      if (disposed || backgroundSuspended) return;
      if (streamingSupported) {
        const now = ctx ? ctx.currentTime || 0 : 0;
        const radioAllowed = Boolean(radioEnabled && !muted && (drivingActive || bgmInCar || now < radioPreviewUntil));
        if (radioStreamDeck && radioStreamDeck.pausedForBackground) {
          radioStreamDeck.pausedForBackground = false;
          if (radioAllowed && radioStreamDeck.currentUrl) {
            startStreamingDeck(radioStreamDeck, radioStreamDeck.currentUrl);
          }
        }
        const ducked = isRadioActivelyAudible(now);
        const bgmAllowed = Boolean(bgmEnabled && !muted && !ducked);
        const bgmDecks = [bgmDayDeck, bgmNightDeck];
        for (let i = 0; i < bgmDecks.length; i++) {
          const d = bgmDecks[i];
          if (!d || !d.pausedForBackground) continue;
          d.pausedForBackground = false;
          if (bgmAllowed && d.currentUrl) {
            startStreamingDeck(d, d.currentUrl);
          }
        }
      }
      applyRadioBusTarget(false);
    };

    if (ctx) {
      resumeContextSafe(restore);
    }
    return true;
  }

  function getAudioMemoryStats() {
    return {
      bufferedAssetCount: buffers.size,
      streamingElementsActive: countActiveStreamingElements(),
      bgmStreamingMode: "media-element",
      suspended: Boolean(backgroundSuspended || (ctx && ctx.state === "suspended")),
    };
  }

  function setRadioEnabled(enabled) {
    radioEnabled = Boolean(enabled);
    if (!radioEnabled) radioPreviewUntil = 0;
    if (radioEnabled && !initialized) {
      initOnGesture();
    }
    if (initialized && radioEnabled && !drivingActive && !bgmInCar && ctx) {
      // Gentle studio preview if user toggles radio on before entering vehicle
      radioPreviewUntil = (ctx.currentTime || 0) + 60.0;
    }
    applyRadioBusTarget(false);
    return radioEnabled;
  }

  function toggleRadio() {
    return setRadioEnabled(!radioEnabled);
  }

  function syncLegacyCustomMirrors(track) {
    if (track && track.isCustom) {
      radioUsingCustom = true;
      customRadioTitle = track.title || "Custom Track";
      customRadioBuffer = track.buffer || null;
    } else {
      radioUsingCustom = false;
      customRadioTitle = "";
    }
  }

  function selectRadioTrack(index, opts = {}) {
    if (disposed || !radioTracks.length) return getRadioState();
    const len = radioTracks.length;
    radioTrackIndex = ((index % len) + len) % len;
    const track = radioTracks[radioTrackIndex];
    syncLegacyCustomMirrors(track);

    const autoplay = opts.autoplay !== false;
    const fadeSec = Number.isFinite(opts.fadeSec) ? opts.fadeSec : 0.75;
    if (autoplay) {
      if (!initialized) initOnGesture();
      radioEnabled = true;
      if (ctx && !drivingActive && !bgmInCar) {
        radioPreviewUntil = (ctx.currentTime || 0) + 3600.0;
      }
    }

    const seq = ++radioSwitchSeq;
    if (streamingSupported && radioStreamDeck) {
      const streamUrl = getRadioTrackStreamUrl(track);
      if (initialized && ctx && streamUrl) {
        crossfadeRadioStreamToUrl(streamUrl, fadeSec);
        applyRadioBusTarget(false);
      }
      return getRadioState();
    }
    const syncBuf = getTrackBufferSync(track);
    if (syncBuf && initialized && ctx) {
      crossfadeRadioToBuffer(syncBuf, fadeSec);
      applyRadioBusTarget(false);
    } else if (initialized && ctx) {
      applyRadioBusTarget(false);
      ensureRadioTrackBuffer(track).then((buf) => {
        if (disposed || !ctx || seq !== radioSwitchSeq || !buf) return;
        crossfadeRadioToBuffer(buf, fadeSec);
        applyRadioBusTarget(false);
      });
    }
    return getRadioState();
  }

  function nextRadioTrack() {
    if (!radioTracks.length) return getRadioState();
    return selectRadioTrack(radioTrackIndex + 1, { autoplay: true, fadeSec: 0.7 });
  }

  function prevRadioTrack() {
    if (!radioTracks.length) return getRadioState();
    return selectRadioTrack(radioTrackIndex - 1, { autoplay: true, fadeSec: 0.7 });
  }

  function resetRadioToDefault() {
    if (!radioTracks.length) return false;
    const idx = radioTracks.findIndex((t) => !t.isCustom);
    selectRadioTrack(idx >= 0 ? idx : 0, { autoplay: radioEnabled, fadeSec: 0.75 });
    return Boolean(getTrackBufferSync(getCurrentRadioTrack()));
  }

  function deriveTitleFromInput(fileOrBlob, explicitTitle) {
    if (typeof explicitTitle === "string" && explicitTitle.trim().length > 0) {
      return explicitTitle.trim();
    }
    if (fileOrBlob && typeof fileOrBlob.name === "string" && fileOrBlob.name.trim().length > 0) {
      return fileOrBlob.name.replace(/\.[^/.]+$/, "").trim() || "Custom Track";
    }
    return "Custom Flow Music Track";
  }

  async function decodeInputToAudioBuffer(fileOrBlob) {
    let arrBuf = null;
    if (fileOrBlob instanceof ArrayBuffer) {
      arrBuf = fileOrBlob.slice(0);
    } else if (ArrayBuffer.isView(fileOrBlob)) {
      arrBuf = fileOrBlob.buffer.slice(fileOrBlob.byteOffset, fileOrBlob.byteOffset + fileOrBlob.byteLength);
    } else if (typeof fileOrBlob.arrayBuffer === "function") {
      arrBuf = await fileOrBlob.arrayBuffer();
    } else {
      throw new Error("Unsupported fileOrBlob input");
    }

    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        await ctx.resume();
      } catch {}
    }
    return decodeBufferCompat(ctx, arrBuf);
  }

  function tryCreateStreamObjectUrl(fileOrBlob) {
    if (!streamingSupported || !canCreateObjectUrl() || !fileOrBlob) return null;
    if (fileOrBlob instanceof ArrayBuffer || ArrayBuffer.isView(fileOrBlob)) return null;
    if (typeof Blob !== "undefined" && !(fileOrBlob instanceof Blob)) return null;
    try {
      const objUrl = globalThis.URL.createObjectURL(fileOrBlob);
      if (typeof objUrl === "string" && objUrl.startsWith("blob:")) {
        createdObjectUrls.add(objUrl);
        return objUrl;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Accepts 1 or MANY local audio Files (.mp3/.wav/.ogg/.m4a), appends them to
   * the live Car Radio playlist, and immediately plays the first newly-added song!
   * Uses zero-PCM-RAM blob: URL streaming via <audio> when supported.
   */
  async function addCustomRadioFiles(fileList) {
    if (disposed) {
      return {
        ok: false,
        addedCount: 0,
        failedCount: 0,
        titles: [],
        title: "",
        durationSec: 0,
        isCustom: false,
        error: "Audio engine disposed",
        state: getRadioState(),
      };
    }

    let rawItems = [];
    if (!fileList) {
      rawItems = [];
    } else if (Array.isArray(fileList)) {
      rawItems = fileList;
    } else if (typeof fileList.length === "number" && !(fileList instanceof ArrayBuffer) && !ArrayBuffer.isView(fileList)) {
      rawItems = Array.from(fileList);
    } else {
      rawItems = [fileList];
    }

    // Filter out obvious non-audio files when user drags mixed files onto the window
    const items = rawItems.filter((item) => {
      if (!item) return false;
      if (item instanceof ArrayBuffer || ArrayBuffer.isView(item)) return true;
      const hasName = typeof item.name === "string" && item.name.length > 0;
      const hasType = typeof item.type === "string" && item.type.length > 0;
      if (!hasName && !hasType) return typeof item.arrayBuffer === "function";
      if (hasType && item.type.toLowerCase().startsWith("audio/")) return true;
      if (hasName && AUDIO_FILE_EXT_RE.test(item.name)) return true;
      // Allow generic blobs without extension/mime (e.g. unit-test blobs)
      return !hasName && !hasType;
    });

    if (!items.length) {
      return {
        ok: false,
        addedCount: 0,
        failedCount: 0,
        titles: [],
        title: "",
        durationSec: 0,
        isCustom: radioUsingCustom,
        error: "No valid audio files provided",
        state: getRadioState(),
      };
    }

    if (!initialized) {
      initOnGesture();
    }
    if (!ctx) {
      return {
        ok: false,
        addedCount: 0,
        failedCount: items.length,
        titles: [],
        title: deriveTitleFromInput(items[0]),
        durationSec: 0,
        isCustom: radioUsingCustom,
        error: "WebAudio AudioContext unavailable",
        state: getRadioState(),
      };
    }

    radioLoadingCustom = true;
    const addedTitles = [];
    let firstAddedIdx = -1;
    let firstDuration = 0;
    let failedCount = 0;
    let lastError = "";

    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const title = deriveTitleFromInput(item);
        try {
          const objUrl = tryCreateStreamObjectUrl(item);
          let newTrack = null;
          let durSec = 0;
          if (objUrl) {
            newTrack = {
              id: `custom_${++customTrackSeq}`,
              title,
              url: objUrl,
              objectUrl: objUrl,
              manifestKey: null,
              isCustom: true,
              buffer: null,
              loading: false,
              failed: false,
            };
          } else {
            const decoded = await decodeInputToAudioBuffer(item);
            if (disposed || !ctx) {
              return {
                ok: false,
                addedCount: addedTitles.length,
                failedCount: items.length - addedTitles.length,
                titles: addedTitles,
                title: addedTitles[0] || title,
                durationSec: firstDuration,
                isCustom: radioUsingCustom,
                error: "Audio engine disposed during decode",
                state: getRadioState(),
              };
            }
            durSec = Number.isFinite(decoded.duration) ? decoded.duration : 0;
            newTrack = {
              id: `custom_${++customTrackSeq}`,
              title,
              url: null,
              objectUrl: null,
              manifestKey: null,
              isCustom: true,
              buffer: decoded,
              loading: false,
              failed: false,
            };
          }
          radioTracks.push(newTrack);
          addedTitles.push(title);

          // Immediately start playing the FIRST newly-added song!
          if (firstAddedIdx < 0) {
            firstAddedIdx = radioTracks.length - 1;
            firstDuration = durSec;
            radioTrackIndex = firstAddedIdx;
            syncLegacyCustomMirrors(newTrack);
            radioEnabled = true;
            radioPreviewUntil = (ctx.currentTime || 0) + 3600.0;
            radioSwitchSeq++;
            if (newTrack.objectUrl && streamingSupported && radioStreamDeck) {
              crossfadeRadioStreamToUrl(newTrack.objectUrl, 0.85);
            } else if (newTrack.buffer) {
              crossfadeRadioToBuffer(newTrack.buffer, 0.85);
            }
            applyRadioBusTarget(true);
          }
        } catch (err) {
          failedCount++;
          lastError = err && err.message ? err.message : "Failed to decode audio file";
        }
      }

      const st = getRadioState();
      return {
        ok: addedTitles.length > 0,
        addedCount: addedTitles.length,
        failedCount,
        titles: addedTitles,
        title: addedTitles[0] || deriveTitleFromInput(items[0]),
        durationSec: firstDuration,
        isCustom: addedTitles.length > 0 ? true : radioUsingCustom,
        trackIndex: st.trackIndex,
        trackCount: st.trackCount,
        customCount: st.customCount,
        error: addedTitles.length > 0 ? "" : lastError || "Failed to decode audio files",
        state: st,
      };
    } finally {
      radioLoadingCustom = false;
    }
  }

  /**
   * Backwards-compatible single-file custom music drop-in (appends to playlist & plays immediately!).
   */
  async function loadCustomRadioFile(fileOrBlob, title) {
    if (disposed) {
      return { ok: false, error: "Audio engine disposed", title: "", durationSec: 0, isCustom: false };
    }
    if (!fileOrBlob) {
      return { ok: false, error: "No audio file provided", title: "", durationSec: 0, isCustom: false };
    }

    const derivedTitle = deriveTitleFromInput(fileOrBlob, title);
    if (!initialized) {
      initOnGesture();
    }
    if (!ctx) {
      return { ok: false, error: "WebAudio AudioContext unavailable", title: derivedTitle, durationSec: 0, isCustom: false };
    }

    radioLoadingCustom = true;
    try {
      const objUrl = tryCreateStreamObjectUrl(fileOrBlob);
      let newTrack = null;
      let durSec = 0;
      if (objUrl) {
        newTrack = {
          id: `custom_${++customTrackSeq}`,
          title: derivedTitle,
          url: objUrl,
          objectUrl: objUrl,
          manifestKey: null,
          isCustom: true,
          buffer: null,
          loading: false,
          failed: false,
        };
      } else {
        const decoded = await decodeInputToAudioBuffer(fileOrBlob);
        if (disposed || !ctx) {
          return { ok: false, error: "Audio engine disposed during decode", title: derivedTitle, durationSec: 0, isCustom: false };
        }
        durSec = Number.isFinite(decoded.duration) ? decoded.duration : 0;
        newTrack = {
          id: `custom_${++customTrackSeq}`,
          title: derivedTitle,
          url: null,
          objectUrl: null,
          manifestKey: null,
          isCustom: true,
          buffer: decoded,
          loading: false,
          failed: false,
        };
      }
      radioTracks.push(newTrack);
      radioTrackIndex = radioTracks.length - 1;
      syncLegacyCustomMirrors(newTrack);
      radioEnabled = true;
      radioPreviewUntil = (ctx.currentTime || 0) + 3600.0;
      radioSwitchSeq++;

      if (newTrack.objectUrl && streamingSupported && radioStreamDeck) {
        crossfadeRadioStreamToUrl(newTrack.objectUrl, 0.85);
      } else if (newTrack.buffer) {
        crossfadeRadioToBuffer(newTrack.buffer, 0.85);
      }
      applyRadioBusTarget(true);

      const st = getRadioState();
      return {
        ok: true,
        title: derivedTitle,
        durationSec: durSec,
        isCustom: true,
        trackIndex: st.trackIndex,
        trackCount: st.trackCount,
        customCount: st.customCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : "Failed to decode audio file",
        title: derivedTitle,
        durationSec: 0,
        isCustom: radioUsingCustom,
      };
    } finally {
      radioLoadingCustom = false;
    }
  }

  function getRadioState() {
    const curTrack = getCurrentRadioTrack();
    const activeBuf = getTrackBufferSync(curTrack) || (!radioUsingCustom ? buffers.get("radio_nyc_cruise") : null);
    const hasStream = Boolean(streamingSupported && curTrack && (curTrack.objectUrl || curTrack.url));
    const now = ctx ? ctx.currentTime || 0 : 0;
    const playing = Boolean(
      initialized &&
        !disposed &&
        !muted &&
        !backgroundSuspended &&
        radioEnabled &&
        (hasStream || activeBuf) &&
        (drivingActive || bgmInCar || now < radioPreviewUntil)
    );
    let customCount = 0;
    for (let i = 0; i < radioTracks.length; i++) {
      if (radioTracks[i].isCustom) customCount++;
    }
    const trackTitle = curTrack ? curTrack.title : radioUsingCustom ? customRadioTitle || "Custom Flow Music" : DEFAULT_RADIO_TITLE;
    const elDur =
      hasStream && radioStreamDeck && radioStreamDeck.el && Number.isFinite(radioStreamDeck.el.duration)
        ? radioStreamDeck.el.duration
        : 0;
    return {
      playing,
      enabled: radioEnabled,
      trackTitle,
      title: trackTitle,
      trackIndex: radioTrackIndex,
      trackCount: radioTracks.length,
      customCount,
      isCustom: Boolean(curTrack ? curTrack.isCustom : radioUsingCustom),
      durationSec: elDur > 0 ? elDur : activeBuf && Number.isFinite(activeBuf.duration) ? activeBuf.duration : 0,
      loading: Boolean(
        radioLoadingCustom ||
          (curTrack && curTrack.loading) ||
          (!streamingSupported && curTrack && curTrack.manifestKey && inFlightLoads.has(curTrack.manifestKey))
      ),
      ready: Boolean(hasStream || activeBuf),
      builtinReady: Boolean(streamingSupported || buffers.has("radio_nyc_cruise")),
      streamingMode: "media-element",
      volume: radioVolume,
    };
  }

  function getRadioInfo() {
    return getRadioState();
  }

  function update(telemetry, dt = 1 / 60) {
    if (disposed || !telemetry) return;

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    internalTime += safeDt;

    if (telemetry.vehicleType) {
      activeVehicle = resolveAudioProfileId(telemetry.vehicleType);
    }
    const prof = VEHICLE_AUDIO_PROFILES[activeVehicle];

    const rpm01 = clamp01(Number.isFinite(telemetry.rpm01) ? telemetry.rpm01 : 0.14);
    const throttle = clamp01(Number.isFinite(telemetry.throttle) ? telemetry.throttle : 0);
    const speedKmh = Math.max(0, Number.isFinite(telemetry.kmh) ? telemetry.kmh : 0);
    const speed01 = clamp01(speedKmh / 240);
    const boosting = Boolean(telemetry.boosting);

    // Gear shifts & high-RPM throttle lift-off -> authentic decel exhaust crackle/pops
    const gear = telemetry.gear ?? 1;
    let upshiftNow = false;
    if (typeof gear === "number" && typeof lastGear === "number" && gear !== lastGear && gear >= 2) {
      if (gear > lastGear) {
        shiftDip = prof.shiftDipAmt;
        upshiftNow = true;
      }
    }
    const liftOffPop = lastThrottle > 0.65 && throttle < 0.12 && rpm01 > 0.60 && prof.backfireBias > 0.45;
    lastGear = gear;
    lastThrottle = throttle;
    if (shiftDip > 0) {
      shiftDip = Math.max(0, shiftDip - safeDt * 1.65);
    }

    sirenOnState = Boolean(telemetry.sirenOn);
    hornOnState = Boolean(telemetry.hornActive);
    const prevDrivingActive = drivingActive;
    drivingActive = telemetry.active !== false;
    if (prevDrivingActive && !drivingActive) {
      bgmInCar = false;
      radioPreviewUntil = 0;
    }

    if (!initialized || !ctx || ctx.state !== "running" || backgroundSuspended) return;

    const now = ctx.currentTime || 0;

    if (!drivingActive) {
      engMasterGain.gain.setTargetAtTime(0.0, now, 0.06);
      tireGain.gain.setTargetAtTime(0.0, now, 0.04);
      hornGain.gain.setTargetAtTime(0.0, now, 0.025);
      sirenGain.gain.setTargetAtTime(0.0, now, 0.05);
      ambienceGain.gain.setTargetAtTime(0.0, now, 0.08);
      applyRadioBusTarget(false);
      dbgTireGain = 0;
      dbgSirenGain = 0;
      return;
    }

    // Ensure current vehicle's real multi-RPM bank & auxiliary loops are mounted once decoded
    if (mountedBank !== prof.bank) {
      mountEngineBankIfReady(prof.bank);
      engBassShelf.gain.setTargetAtTime(prof.bassBoostDb, now, 0.06);
      engLowpass.Q.setTargetAtTime(prof.filterQ, now, 0.06);
    }
    if (!tireSrc || !hornSrc || !sirenSrc || !ambienceSrc || (!streamingSupported && !radioDeckA && !radioDeckB)) {
      mountAuxLoopsIfReady();
    }

    // 1. Multi-Layer Real-Sample RPM Crossfade (equal-power cos/sin curves, zero harshness!)
    const targetRpm = clamp01(rpm01 * (1.0 - shiftDip * 0.38) + (boosting ? 0.09 : 0));
    const smoothAlpha = 1.0 - Math.exp(-safeDt * 18.0);
    smoothedRpm += (targetRpm - smoothedRpm) * smoothAlpha;
    const effRpm = smoothedRpm;

    // Equal-power cos/sin blend across Idle [0..0.48], Mid [0.16..0.84], High [0.48..1.0]
    const uLow = clamp01((effRpm - 0.16) / 0.34);
    const uHigh = clamp01((effRpm - 0.48) / 0.36);
    const wIdle = Math.cos(uLow * HALF_PI);
    const wMid = Math.sin(uLow * HALF_PI) * Math.cos(uHigh * HALF_PI);
    const wHigh = Math.sin(uHigh * HALF_PI);

    dbgWeightIdle = wIdle;
    dbgWeightMid = wMid;
    dbgWeightHigh = wHigh;

    // Gentle, natural playbackRate shifts strictly inside [0.72x .. 1.48x] (NEVER chipmunk!)
    const tIdlePitch = clamp01(effRpm / 0.50);
    const tMidPitch = clamp01((effRpm - 0.14) / 0.72);
    const tHighPitch = clamp01((effRpm - 0.44) / 0.56);

    const rateIdle = clamp(lerp(prof.rateIdleMin, prof.rateIdleMax, tIdlePitch), 0.72, 1.48);
    const rateMid = clamp(lerp(prof.rateMidMin, prof.rateMidMax, tMidPitch), 0.72, 1.48);
    const rateHigh = clamp(lerp(prof.rateHighMin, prof.rateHighMax, tHighPitch), 0.72, 1.48);

    dbgRateIdle = rateIdle;
    dbgRateMid = rateMid;
    dbgRateHigh = rateHigh;

    if (engIdleSrc) engIdleSrc.playbackRate.setTargetAtTime(rateIdle, now, 0.035);
    if (engMidSrc) engMidSrc.playbackRate.setTargetAtTime(rateMid, now, 0.035);
    if (engHighSrc) engHighSrc.playbackRate.setTargetAtTime(rateHigh, now, 0.035);

    engIdleGain.gain.setTargetAtTime(wIdle, now, 0.032);
    engMidGain.gain.setTargetAtTime(wMid, now, 0.032);
    engHighGain.gain.setTargetAtTime(wHigh, now, 0.032);

    // Warm dynamic lowpass filter opens smoothly with throttle & RPM (gentle Q ~ 0.65..0.72)
    const open01 = clamp01(effRpm * 0.68 + throttle * 0.36 + (boosting ? 0.12 : 0));
    const cutoff = lerp(prof.filterMin, prof.filterMax, open01);
    dbgFilterHz = cutoff;
    engLowpass.frequency.setTargetAtTime(cutoff, now, 0.045);

    const loadFactor = 0.54 + throttle * 0.36 + (boosting ? 0.12 : 0) - shiftDip * 0.28;
    if (now >= bankFadeOutUntil) {
      engMasterGain.gain.setTargetAtTime(prof.engineGain * clamp(loadFactor, 0.32, 1.05), now, 0.045);
    }

    // 1b. Real Exhaust Backfire Pops & Exotic Decel Crackles
    if (telemetry.backfirePop > 0.15) {
      triggerBackfirePop(telemetry.backfirePop * Math.max(0.45, prof.backfireBias), activeVehicle === "supercar");
    } else if ((upshiftNow && prof.backfireBias > 0.5 && rpm01 > 0.55) || liftOffPop) {
      triggerBackfirePop(0.55 * prof.backfireBias, liftOffPop && activeVehicle === "supercar");
    }

    // 2. Real Recorded Tire Drift Loop (warmly lowpassed — zero screech!)
    const driftSlip = Number.isFinite(telemetry.slipRatio)
      ? clamp01(telemetry.slipRatio)
      : telemetry.drifting
      ? clamp01(speedKmh / 48)
      : 0;
    const tireTarget = speedKmh > 9 && driftSlip > 0.08 ? clamp01(driftSlip * 0.95) * 0.34 : 0.0;
    dbgTireGain = tireTarget;
    if (tireSrc) {
      const tireRate = clamp(0.84 + speed01 * 0.32 + Math.sin(internalTime * 6.5) * 0.025, 0.78, 1.24);
      tireSrc.playbackRate.setTargetAtTime(tireRate, now, 0.05);
    }
    tireFilter.frequency.setTargetAtTime(lerp(1450, 2650, speed01), now, 0.05);
    tireGain.gain.setTargetAtTime(tireTarget, now, 0.045);

    // 3. Real NYC Car Horn Loop
    if (hornSrc) {
      hornSrc.playbackRate.setTargetAtTime(prof.hornPitch, now, 0.02);
    }
    hornGain.gain.setTargetAtTime(hornOnState ? 0.42 : 0.0, now, hornOnState ? 0.015 : 0.035);

    // 4. Real NYPD Patrol Siren Loop (subtle wail / yelp / pursuit speed modulation)
    if (sirenOnState) {
      const sirenRate = speedKmh > 115 || boosting ? 1.22 : speedKmh > 62 ? 1.10 : 0.98;
      if (sirenSrc) sirenSrc.playbackRate.setTargetAtTime(sirenRate, now, 0.08);
      sirenGain.gain.setTargetAtTime(0.32, now, 0.05);
      dbgSirenGain = 0.32;
    } else {
      sirenGain.gain.setTargetAtTime(0.0, now, 0.05);
      dbgSirenGain = 0.0;
    }

    // 5. Subtle Warm Manhattan City Ambience Bed (gently opens at highway speeds)
    const ambTarget = lerp(0.11, 0.21, speed01);
    ambienceFilter.frequency.setTargetAtTime(lerp(1800, 3400, speed01), now, 0.12);
    ambienceGain.gain.setTargetAtTime(ambTarget, now, 0.10);

    // 6. NYC Cruise Stereo Radio (ducked softly under siren/impacts)
    applyRadioBusTarget(false);

    // 7. Real Chassis Impact & Curb Thump Impulses
    if (telemetry.impactIntensity > 0.05) {
      triggerImpact(telemetry.impactIntensity);
    }
    if (telemetry.curbBump > 0.05) {
      triggerCurbThump(telemetry.curbBump);
    }
  }

  function getDebugState() {
    return {
      sampleBased: true,
      zeroOscillators: true,
      initialized,
      disposed,
      contextState: ctx ? ctx.state : "none",
      muted,
      volume: masterVolume,
      drivingActive,
      activeVehicle,
      activeBank: VEHICLE_AUDIO_PROFILES[activeVehicle]?.bank || "v6",
      mountedBank,
      loadedAssets: buffers.size,
      totalAssets: totalAssetCount,
      failedAssets: failedLoads.size,
      rpm01: smoothedRpm,
      weights: {
        idle: dbgWeightIdle,
        mid: dbgWeightMid,
        high: dbgWeightHigh,
      },
      rates: {
        idle: dbgRateIdle,
        mid: dbgRateMid,
        high: dbgRateHigh,
      },
      filterHz: dbgFilterHz,
      tireGain: dbgTireGain,
      sirenGain: dbgSirenGain,
      radioGain: dbgRadioGain,
      bgmGain: dbgBgmGain,
      worldEventsTriggered,
      bgmStreamingMode: "media-element",
      streamingElementsActive: countActiveStreamingElements(),
      backgroundSuspended,
      memory: getAudioMemoryStats(),
      radio: getRadioState(),
      bgm: getBgmState(),
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    backgroundSuspended = false;
    resumeInFlight = null;
    if (radioStreamSwapTimer !== null) {
      try {
        clearTimeout(radioStreamSwapTimer);
      } catch {}
      radioStreamSwapTimer = null;
    }
    destroyStreamingDeck(bgmDayDeck);
    destroyStreamingDeck(bgmNightDeck);
    destroyStreamingDeck(radioStreamDeck);
    bgmDayDeck = null;
    bgmNightDeck = null;
    radioStreamDeck = null;
    streamingSupported = false;

    for (const url of Array.from(createdObjectUrls)) {
      revokeTrackedObjectUrl(url);
    }

    safeStopDisconnect(engIdleSrc);
    safeStopDisconnect(engMidSrc);
    safeStopDisconnect(engHighSrc);
    safeStopDisconnect(tireSrc);
    safeStopDisconnect(hornSrc);
    safeStopDisconnect(sirenSrc);
    safeStopDisconnect(ambienceSrc);
    safeStopDisconnect(radioDeckA);
    safeStopDisconnect(radioDeckB);
    safeStopDisconnect(bgmDaySrc);
    safeStopDisconnect(bgmNightSrc);
    engIdleSrc = null;
    engMidSrc = null;
    engHighSrc = null;
    tireSrc = null;
    hornSrc = null;
    sirenSrc = null;
    ambienceSrc = null;
    radioDeckA = null;
    radioDeckB = null;
    bgmDaySrc = null;
    bgmNightSrc = null;

    if (masterGain) {
      try {
        masterGain.disconnect();
      } catch {}
    }
    if (ctx && typeof ctx.close === "function") {
      try {
        const p = ctx.close();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {}
    }
    buffers.clear();
    for (let i = 0; i < radioTracks.length; i++) {
      radioTracks[i].buffer = null;
      radioTracks[i].objectUrl = null;
    }
    customRadioBuffer = null;
    ctx = null;
    initialized = false;
  }

  return {
    initOnGesture,
    update,
    setVehicleType,
    setMuted,
    isMuted: () => muted,
    setVolume,
    getVolume: () => masterVolume,
    isInitialized: () => initialized,
    getActiveProfileId: () => activeVehicle,
    getWorldEventCount: () => worldEventsTriggered,
    triggerImpact,
    triggerCurbBump: triggerCurbThump,
    triggerCurbThump,
    triggerBackfirePop,
    triggerWorldEvent,
    triggerPedestrianLaunch,
    playBuildingDestructionSound,
    playWeaponSound,
    // Phase-15/16 Dynamic Multi-Scene World BGM & Positive-Feedback SFX
    updateBgmContext,
    toggleBgm,
    setBgmEnabled,
    isBgmEnabled: () => bgmEnabled,
    getBgmState,
    playCrateOpenSfx,
    playCrateTickSfx,
    playUnlockSfx,
    playPedSmackSfx,
    playKillConfirmSfx,
    // Background zero-CPU suspend/resume & memory telemetry
    suspendForBackground,
    resumeFromBackground,
    getAudioMemoryStats,
    // Upgraded Multi-Track Car Radio + Custom Drop-In
    toggleRadio,
    setRadioEnabled,
    isRadioEnabled: () => radioEnabled,
    nextRadioTrack,
    prevRadioTrack,
    selectRadioTrack,
    addCustomRadioFiles,
    loadCustomRadioFile,
    resetRadioToDefault,
    getRadioState,
    getRadioInfo,
    dispose,
    getDebugState,
  };
}

export const DrivingAudio = createDrivingAudio;
export default createDrivingAudio;
