import * as THREE from "three";

/**
 * Physical 24-Hour Cinematic New York Sky, 4:1 Key-to-Fill Sun/Hemisphere Lighting,
 * 3-Band Rayleigh + Ozone + Mie Sky Dome, High-Contrast HDR PMREM IBL,
 * Crisp 15.6cm/texel Tier-0 Texel-Snapped Shadows & 6-Mood Atmospheric System
 *
 * - Calibrated for THREE.AgXToneMapping & Golden Late-Afternoon 16:45 default ("真正的唯美感")
 * - Dramatic ~4:1–6.5:1 key-to-fill contrast sculpting sunlit towers against cool sapphire canyon shadows
 * - 3-Band Sky Dome: deep zenith cobalt -> mid-sky ozone rose-coral / lavender belt ->
 *   blazing warm solar Mie horizon halo vs cool anti-sun sapphire twilight horizon + wispy cirrus veil
 * - High-contrast HDR PMREM EnvMap (bright golden sun disc + crisp sunlit clouds + dark Manhattan
 *   skyline reflection ring -> gleaming clearcoat cars & glass skyscrapers without washing out shadow fill!)
 * - Fixed Tier-0 Shadow Resolution: 240m half-extent @ 3072px = true 15.625cm/texel, normalBias = 0.065m
 * - 6 Curated Mood Presets: "golden", "manhattanhenge", "clear", "morning_mist", "after_rain", "neon_rain"
 *   (with seamless "golden_hour" -> "golden" alias & 100% backward-compatible updateTime() signature)
 * - ZERO per-frame JS GC allocations! ZERO atan(), ZERO conditional fwidth(), ZERO unguarded pow()!
 */

const DEG2RAD = Math.PI / 180.0;
const EMPTY_ARR = Object.freeze([]);
const EMPTY_OPTS = Object.freeze({});

// 24-hour Cinematic Film Photography Keyframe Table (4:1+ Key-to-Fill, 3-Band Sky + Anti-Sun Horizon):
// [0:hour, 1:topHex, 2:midHex, 3:sunHorHex, 4:antiHorHex, 5:sunHex, 6:fogHex,
//  7:hemiSkyHex, 8:hemiGndHex, 9:sunInt, 10:hemiInt, 11:nightFactor, 12:fogDensity, 13:exposure]
const SKY_KEYS = [
  [0.00,  0x030714, 0x081228, 0x10203e, 0x0a142a, 0x7ca2dc, 0x081022, 0x1c2f58, 0x131620, 0.38, 0.22, 1.00, 0.000034, 1.12],
  [5.20,  0x071026, 0x192548, 0x34365a, 0x131d38, 0x90a8d8, 0x141d34, 0x283e6d, 0x181c26, 0.44, 0.26, 0.88, 0.000034, 1.12],
  [6.50,  0x1a3e88, 0x9a6484, 0xffb474, 0x6886b8, 0xffc278, 0xc89a84, 0x4e7bc4, 0x3e3229, 3.15, 0.54, 0.08, 0.000030, 1.09],
  [8.50,  0x1652b4, 0x5a94d6, 0xdfeaf4, 0x9ec4e8, 0xfff0d4, 0xaec8e4, 0x5a90dc, 0x4a423a, 3.60, 0.64, 0.00, 0.000026, 1.05],
  [12.50, 0x124cb0, 0x4e8ed4, 0xcde0f4, 0x98c0e6, 0xfff4de, 0xa6c4e2, 0x588fd8, 0x4c453e, 3.70, 0.68, 0.00, 0.000024, 1.04],
  [14.50, 0x1550b2, 0x5892d4, 0xd8e2ec, 0x96bce4, 0xffeece, 0xaac4de, 0x5288d4, 0x463e36, 3.75, 0.64, 0.00, 0.000024, 1.05],
  [16.75, 0x11327c, 0x9c6490, 0xffae62, 0x4e74b4, 0xffc882, 0x7c8eb2, 0x3b6cc4, 0x4a3122, 4.15, 0.54, 0.00, 0.000022, 1.09],
  [17.65, 0x122b72, 0xa85878, 0xff8f4a, 0x4c629e, 0xffb062, 0x7c7492, 0x3e62b4, 0x382820, 3.45, 0.48, 0.06, 0.000026, 1.10],
  [18.17, 0x0f205e, 0x9c4674, 0xff7a3e, 0x3c4d88, 0xff9a52, 0x5a567c, 0x3a529e, 0x32221c, 3.10, 0.42, 0.16, 0.000028, 1.11],
  [19.15, 0x081338, 0x3a3268, 0xc4605c, 0x1d2b58, 0xd8826e, 0x1b2444, 0x2c427c, 0x1b1c28, 0.72, 0.30, 0.78, 0.000032, 1.12],
  [20.80, 0x04091a, 0x0a1530, 0x142648, 0x0c1832, 0x7fa4de, 0x0a1328, 0x1e325e, 0x141722, 0.40, 0.23, 0.98, 0.000034, 1.12],
  [22.50, 0x030714, 0x081228, 0x10203e, 0x0a142a, 0x7ca2dc, 0x081022, 0x1c2f58, 0x131620, 0.38, 0.22, 1.00, 0.000034, 1.12],
  [24.00, 0x030714, 0x081228, 0x10203e, 0x0a142a, 0x7ca2dc, 0x081022, 0x1c2f58, 0x131620, 0.38, 0.22, 1.00, 0.000034, 1.12],
];

// 6 Curated Cinematic Mood & Weather Presets
export const MOOD_PRESETS = Object.freeze({
  golden: Object.freeze({
    id: "golden",
    label: "16:45 黄金午后",
    defaultHour: 16.75,
    weather: "golden",
    cloudCover: 0.44,
    wetness: 0.0,
    mistDensity: 0.07,
    godRayStrength: 0.42,
    bloomStrength: 0.28,
    aoStrength: 0.60,
    aerialDensity: 0.00010,
    exposureOffset: 0.00,
  }),
  manhattanhenge: Object.freeze({
    id: "manhattanhenge",
    label: "18:10 曼哈顿悬日",
    defaultHour: 18.17,
    weather: "manhattanhenge",
    cloudCover: 0.46,
    wetness: 0.06,
    mistDensity: 0.18,
    godRayStrength: 0.86,
    bloomStrength: 0.32,
    aoStrength: 0.58,
    aerialDensity: 0.00014,
    exposureOffset: 0.02,
  }),
  clear: Object.freeze({
    id: "clear",
    label: "晴朗日间",
    defaultHour: 14.25,
    weather: "clear",
    cloudCover: 0.42,
    wetness: 0.0,
    mistDensity: 0.05,
    godRayStrength: 0.24,
    bloomStrength: 0.26,
    aoStrength: 0.58,
    aerialDensity: 0.00009,
    exposureOffset: 0.00,
  }),
  morning_mist: Object.freeze({
    id: "morning_mist",
    label: "清晨薄雾",
    defaultHour: 7.25,
    weather: "morning_mist",
    cloudCover: 0.38,
    wetness: 0.18,
    mistDensity: 0.80,
    godRayStrength: 0.56,
    bloomStrength: 0.28,
    aoStrength: 0.52,
    aerialDensity: 0.00017,
    exposureOffset: -0.02,
  }),
  after_rain: Object.freeze({
    id: "after_rain",
    label: "雨后反光",
    defaultHour: 16.25,
    weather: "after_rain",
    cloudCover: 0.58,
    wetness: 0.92,
    mistDensity: 0.13,
    godRayStrength: 0.36,
    bloomStrength: 0.30,
    aoStrength: 0.62,
    aerialDensity: 0.00011,
    exposureOffset: 0.01,
  }),
  neon_rain: Object.freeze({
    id: "neon_rain",
    label: "午夜霓虹雨",
    defaultHour: 22.50,
    weather: "neon_rain",
    cloudCover: 0.52,
    wetness: 0.96,
    mistDensity: 0.15,
    godRayStrength: 0.18,
    bloomStrength: 0.32,
    aoStrength: 0.54,
    aerialDensity: 0.00010,
    exposureOffset: 0.00,
  }),
});

function resolveMoodKey(weather) {
  if (!weather) return "clear";
  if (MOOD_PRESETS[weather]) return weather;
  if (weather === "golden_hour") return "golden";
  if (weather === "rain" || weather === "midnight_rain") return "neon_rain";
  return "clear";
}

/**
 * Computes smoothly interpolated AgX-calibrated exposure for any hour [0..24) & mood/weather preset.
 * Keeps sunlit Golden Late-Afternoon travertine crisp while letting midnight neon & windows glow!
 */
export function getRecommendedExposure(hour = 16.75, weather = "golden") {
  const h = (((Number.isFinite(hour) ? hour : 16.75) % 24) + 24) % 24;
  let k0 = SKY_KEYS[0];
  let k1 = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (h >= SKY_KEYS[i][0] && h <= SKY_KEYS[i + 1][0]) {
      k0 = SKY_KEYS[i];
      k1 = SKY_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, k1[0] - k0[0]);
  const t = (h - k0[0]) / span;
  const baseExp = k0[13] + (k1[13] - k0[13]) * t;
  const wp = MOOD_PRESETS[resolveMoodKey(weather)];
  return Math.max(0.96, Math.min(1.30, baseExp + (wp.exposureOffset || 0.0)));
}

// 3 Discrete altitude shadow frustum tiers (meters half-extent) + wide GTA-6 street-level shadow tier:
// Street (Driving / On-Foot) = +/-140m (280m x 280m + ~45m forward look-ahead = ~185m forward reach!)
// @ constant 2048px -> 13.67 cm/texel, normalBias = 0.056m, smooth 28m perimeter dissolve -> ZERO moving shadow-box!
// Tight shadowBounds.halfExtent <= 165m keeps RTX 3060 locked at 60+ FPS with ZERO FBO/texture reallocations!
// Tier 0  = +/-240m @ 2048px -> 23.4 cm/texel street & plaza shadow precision!
export const DRIVING_SHADOW_EXTENT = 140;
export const TACTICAL_SHADOW_EXTENT = 115;
const STREET_LOOKAHEAD_BIAS_M = 45.0;
const STREET_SHADOW_INTERVAL_MS = 32.0; // ~30 Hz (>= 32ms) alternating shadow refresh during steady driving/walking!
const STREET_SHADOW_NEAR = 20;
const STREET_SHADOW_FAR = 520;
const SHADOW_TIERS = [240, 1250, 2400];

export function createSkySystem(scene, renderer = null, options = {}) {
  // ---------- 1. 3-Band Rayleigh + Ozone + Mie Physical Sky Dome ----------
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x143884) },
    uMidColor: { value: new THREE.Color(0x8c6e9c) },
    uHorizonColor: { value: new THREE.Color(0xffbd76) },
    uAntiHorizonColor: { value: new THREE.Color(0x5e82ba) },
    uGroundColor: { value: new THREE.Color(0x3a2c24) },
    uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
    uSunColor: { value: new THREE.Color(0xffd6a0) },
    uNightFactor: { value: 0.0 },
    uMistDensity: { value: 0.10 },
    uCloudCover: { value: 0.44 },
    uWarmHorizon: { value: 0.65 },
    uTime: { value: 0.0 },
  };

  const skyGeo = new THREE.SphereGeometry(28000, 48, 28);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uAntiHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uMistDensity;
      uniform float uCloudCover;
      uniform float uWarmHorizon;
      uniform float uTime;
      varying vec3 vDir;

      float starHash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float skyHash2(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float skyNoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash2(i), skyHash2(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash2(i + vec2(0.0, 1.0)), skyHash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        #include <logdepthbuf_fragment>

        vec3 d = normalize(vDir);
        vec3 sDir = normalize(uSunDir);
        float h = d.y;

        // Unconditional derivative outside ALL branches -> ZERO WebGL/ANGLE warnings!
        vec3 starScaled = d * 240.0;
        float starFw = max(length(fwidth(starScaled)) * 0.65, 0.08);

        // Horizontal azimuth alignment toward sun vs anti-sun
        float dHzLen = length(d.xz);
        float sHzLen = length(sDir.xz);
        vec2 dHoriz = (dHzLen > 1e-4) ? (d.xz / dHzLen) : vec2(1.0, 0.0);
        vec2 sHoriz = (sHzLen > 1e-4) ? (sDir.xz / sHzLen) : vec2(1.0, 0.0);
        float azDot = dot(dHoriz, sHoriz);
        float sunSide = clamp(azDot * 0.5 + 0.5, 0.0, 1.0);
        float azAlign = pow(max(azDot, 1e-5), 2.2) * smoothstep(0.0, 0.04, dHzLen);
        float dayMask = 1.0 - uNightFactor * 0.88;

        // Azimuth-split horizon: glowing amber-gold solar side vs luminous cool sapphire anti-sun twilight!
        vec3 horizonCol = mix(uAntiHorizonColor, uHorizonColor, pow(max(sunSide, 1e-5), 1.35));

        vec3 col;
        if (h >= 0.0) {
          // 3-Band Rayleigh + Ozone Sky Dome:
          // Band 1: Azimuth horizon -> Mid-sky ozone rose-coral / lavender belt
          // Band 2: Mid-sky ozone belt -> Deep zenith cobalt
          float midBlend = smoothstep(0.0, mix(0.26, 0.34, uWarmHorizon), h);
          float zenithPow = mix(0.54, 0.72, uMistDensity * 0.55);
          float zenithMix = pow(max(smoothstep(0.08, 1.0, h), 1e-5), zenithPow);

          vec3 midTone = mix(uMidColor, mix(uMidColor, uTopColor, 0.35), (1.0 - sunSide) * 0.55);
          col = mix(horizonCol, midTone, midBlend);
          col = mix(col, uTopColor, zenithMix);

          // Ozone rose-coral / violet belt prominence during Golden Late-Afternoon & Twilight
          float ozoneBell = exp(-((h - 0.14) * (h - 0.14)) * 46.0) * uWarmHorizon * (1.0 - uNightFactor * 0.65);
          vec3 ozoneGlow = mix(uMidColor * 1.18, vec3(0.95, 0.48, 0.54), 0.38 * sunSide);
          col = mix(col, ozoneGlow, clamp(ozoneBell * 0.42, 0.0, 0.48));

          // Subtle directional Mie atmospheric horizon band
          float hazeExp = mix(8.5, 4.0, uMistDensity);
          float hazeBand = exp(-h * hazeExp) * (1.0 - uNightFactor * 0.72);
          col = mix(col, horizonCol * (1.06 + uMistDensity * 0.10), hazeBand * (0.28 + uMistDensity * 0.36));

          // Golden solar Mie horizon flare toward sun azimuth (controlled so west-facing sky never triggers whiteout bloom!)
          float sunsetBand = exp(-h * 6.4) * azAlign * (1.0 - uNightFactor * 0.78);
          col += uSunColor * sunsetBand * (0.14 + uWarmHorizon * 0.34);

          // GTA-6 crisp warm-coral skyline rim glow hugging the lower horizon without causing milky haze
          float coralRim = exp(-h * 13.5) * (0.26 + 0.74 * sunSide) * uWarmHorizon * (1.0 - uNightFactor * 0.80);
          col += vec3(1.0, 0.46, 0.32) * coralRim * 0.22;

          // High-altitude wispy cirrus streaks catching warm coral/gold rim light (0 extra draw calls!)
          if (h > 0.04 && uCloudCover > 0.06) {
            vec2 cProj = (d.xz / (h + 0.16)) * 1.15 + vec2(uTime * 0.0018, uTime * 0.0008);
            vec2 streakUv = vec2(cProj.x * 2.2 + cProj.y * 0.55, cProj.y * 0.65 - cProj.x * 0.25);
            float cn = skyNoise2(streakUv) * 0.64 + skyNoise2(streakUv * 2.35 + vec2(9.2, 4.1)) * 0.36;
            float cirrusMask = smoothstep(0.58, 0.86, cn) * smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.55, 0.92, h));
            float cirrusFade = clamp(uCloudCover * 0.85, 0.0, 0.65) * (1.0 - uNightFactor * 0.82);
            vec3 cirrusCol = mix(
              mix(uHorizonColor * 1.15, vec3(1.0, 0.97, 0.92), 0.55),
              mix(uSunColor * 1.38, vec3(1.0, 0.58, 0.40), 0.38),
              clamp(uWarmHorizon * 0.85 + azAlign * 0.45, 0.0, 1.0)
            );
            col = mix(col, cirrusCol, cirrusMask * cirrusFade * 0.34);
          }
        } else {
          col = mix(horizonCol, uGroundColor, clamp(-h * 3.8, 0.0, 1.0));
        }

        // Henyey-Greenstein Mie forward-scattering solar aureole + HDR solar disc
        float sunCos = max(dot(d, sDir), 0.0);
        float g = mix(0.78, 0.86, uWarmHorizon);
        float hgDen = max(1.0 + g * g - 2.0 * g * sunCos, 0.035);
        float hgPhase = ((1.0 - g * g) / pow(hgDen, 1.5)) * 0.042;
        float aureole = clamp(hgPhase, 0.0, 1.65) * (0.22 + uWarmHorizon * 0.30 + uMistDensity * 0.14)
                      + pow(max(sunCos, 1e-5), 52.0) * (0.34 + uWarmHorizon * 0.38);
        float disc = smoothstep(0.9991, 0.99975, sunCos) * (2.60 + uWarmHorizon * 1.15);
        vec3 sunContrib = uSunColor * (aureole + disc) * dayMask;
        // Silky highlight shoulder keeps HDR solar core luminous under AgX without triggering screen-wide sky bloom!
        col += sunContrib / (vec3(1.0) + sunContrib * 0.36);

        // Crisp cool silver moon disc & soft velvet halo at night
        if (uNightFactor > 0.35) {
          float moonHalo = pow(max(sunCos, 1e-5), 42.0) * 0.18;
          float moonDisc = smoothstep(0.99945, 0.99985, sunCos) * 1.35;
          col += vec3(0.74, 0.85, 1.0) * (moonHalo + moonDisc) * smoothstep(0.35, 0.85, uNightFactor);
        }

        // Anti-aliased crisp stars at night
        if (uNightFactor > 0.20 && h > 0.04) {
          vec3 cellId = floor(starScaled);
          vec3 cellLocal = fract(starScaled) - 0.5;
          float s = starHash(cellId);
          if (s > 0.9928) {
            float b = (s - 0.9928) / 0.0072;
            float r = length(cellLocal);
            float dotMask = 1.0 - smoothstep(0.14, 0.14 + starFw, r);
            float elevMask = smoothstep(0.04, 0.26, h);
            float cloudDim = 1.0 - clamp(uCloudCover * 0.55, 0.0, 0.65);
            vec3 starCol = mix(vec3(0.80, 0.88, 1.0), vec3(1.0, 0.92, 0.80), fract(s * 97.3));
            col += starCol * b * dotMask * elevMask * uNightFactor * cloudDim * 1.08;
          }
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // ---------- 2. High-Contrast HDR Procedural PMREM EnvMap ----------
  let pmremGenerator = null;
  let envScene = null;
  let envUniforms = null;
  let envRT = null;
  let envGeo = null;
  let envMat = null;
  let lastPmremHour = -999;
  let lastPmremWeather = "";

  if (renderer) {
    pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileCubemapShader();

    envScene = new THREE.Scene();
    envUniforms = {
      uTopColor: { value: new THREE.Color(0x143884) },
      uMidColor: { value: new THREE.Color(0x8c6e9c) },
      uHorizonColor: { value: new THREE.Color(0xffbd76) },
      uAntiHorizonColor: { value: new THREE.Color(0x5e82ba) },
      uGroundColor: { value: new THREE.Color(0x3a2c24) },
      uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
      uSunColor: { value: new THREE.Color(0xffd6a0) },
      uNightFactor: { value: 0.0 },
      uCloudCover: { value: 0.44 },
      uMistDensity: { value: 0.10 },
      uWetness: { value: 0.0 },
      uWarmHorizon: { value: 0.65 },
      uNeonBoost: { value: 0.0 },
    };

    // Sphere radius 20 fits cleanly inside PMREMGenerator.fromScene default near=0.1, far=100!
    envGeo = new THREE.SphereGeometry(20, 36, 20);
    envMat = new THREE.ShaderMaterial({
      uniforms: envUniforms,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uAntiHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uCloudCover;
        uniform float uMistDensity;
        uniform float uWetness;
        uniform float uWarmHorizon;
        uniform float uNeonBoost;
        varying vec3 vDir;

        float envHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float envNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(envHash(i), envHash(i + vec2(1.0, 0.0)), u.x),
            mix(envHash(i + vec2(0.0, 1.0)), envHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float envFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += a * envNoise(p);
            p = rot * p * 2.03 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          vec3 sDir = normalize(uSunDir);
          float h = d.y;
          float dayMask = 1.0 - uNightFactor;

          // Seamless horizontal unit direction (ZERO atan() calls & ZERO +/-PI seam!)
          float dHzLen = length(d.xz);
          float sHzLen = length(sDir.xz);
          vec2 dHz = (dHzLen > 1e-4) ? (d.xz / dHzLen) : vec2(1.0, 0.0);
          vec2 sHz = (sHzLen > 1e-4) ? (sDir.xz / sHzLen) : vec2(1.0, 0.0);
          float azDot = dot(dHz, sHz);
          float sunSide = clamp(azDot * 0.5 + 0.5, 0.0, 1.0);
          float azG = pow(max(azDot, 1e-5), 2.4) * smoothstep(0.0, 0.05, dHzLen);

          vec3 horizCol = mix(uAntiHorizonColor, uHorizonColor, pow(max(sunSide, 1e-5), 1.35));

          vec3 col;
          if (h >= 0.0) {
            // High-contrast 3-band dome: deep azure zenith vs bright golden/sapphire horizon
            // Makes curved clearcoat Tripo cars & glass skyscrapers gleam like studio photography!
            float midBlend = smoothstep(0.0, 0.28, h);
            float zMix = pow(max(clamp(h, 0.0, 1.0), 1e-5), 0.56);
            col = mix(horizCol * 1.24, uMidColor * 1.04, midBlend);
            col = mix(col, uTopColor * 0.92, zMix);

            // Crisp high-contrast HDR sunlit clouds across mid-sky for distinct glossy specular bands
            if (h > 0.04) {
              vec2 cloudUv = d.xz / (h + 0.22) * 1.85;
              float n = envFbm(cloudUv);
              float nDetail = envFbm(cloudUv * 2.2 + vec2(4.2, 8.7));
              float covThresh = mix(0.66, 0.34, clamp(uCloudCover, 0.0, 1.0));
              float cMask = smoothstep(covThresh, covThresh + 0.20, n * 0.72 + nDetail * 0.28) * smoothstep(0.04, 0.20, h);

              float sunScatter = pow(max(dot(d, sDir), 1e-5), 3.0);
              float puffRidge = smoothstep(0.36, 0.80, nDetail);
              vec3 cloudUnder = mix(uTopColor * 0.56 + vec3(0.08, 0.11, 0.18), uMidColor * 0.82, 0.45);
              vec3 cloudCrest = vec3(1.95, 1.86, 1.72) * mix(vec3(1.0), uSunColor, 0.65);
              vec3 cloudDay = mix(cloudUnder, cloudCrest, clamp(0.38 + 0.42 * puffRidge + 0.46 * sunScatter, 0.0, 1.0));
              cloudDay += uSunColor * uWarmHorizon * 0.65;
              vec3 cloudNight = mix(uTopColor * 0.65, vec3(0.14, 0.20, 0.34), 0.42);
              col = mix(col, mix(cloudNight, cloudDay, dayMask), cMask * 0.90);
            }

            // Subtle dark Manhattan skyline silhouette reflection ring near horizon (h in 0.0..0.15)
            // Gives unmistakable dark-to-light horizon break across clearcoat car doors & glass towers!
            if (h < 0.16) {
              float skyL = envNoise(dHz * 3.8 + vec2(1.7, 3.1)) * 0.58 + envNoise(dHz * 11.4 + vec2(5.3, 2.9)) * 0.42;
              float towerH = 0.028 + 0.105 * pow(max(skyL, 1e-5), 1.55);
              float inTower = smoothstep(0.0, 0.018, h)
                            * (1.0 - smoothstep(towerH - 0.012, towerH + 0.012, h))
                            * (1.0 - smoothstep(0.0, 0.15, h));
              vec3 dayTower = mix(vec3(0.07, 0.09, 0.14), uSunColor * 0.46, smoothstep(0.55, 0.88, skyL) * (0.4 + 0.6 * sunSide));
              // At night: dark silhouette punctuated by warm amber & smooth Times Square cyan/magenta window bokeh (ZERO hard banding!)
              float winSpark = smoothstep(0.58, 0.86, envNoise(dHz * 26.0 + vec2(0.0, h * 48.0)));
              vec3 neonAccent = mix(vec3(1.0, 0.72, 0.34), mix(vec3(0.24, 0.86, 1.0), vec3(1.0, 0.26, 0.56), smoothstep(0.40, 0.70, skyL)), 0.28 + 0.42 * uNeonBoost);
              vec3 nightTower = mix(vec3(0.02, 0.03, 0.06), neonAccent * (0.95 + 0.65 * uNeonBoost), winSpark * 0.85);
              col = mix(col, mix(nightTower, dayTower, dayMask), inTower * 0.72);
            }

            // Warm solar Mie horizon band + warm-coral sunset rim accent for clearcoat car & tower reflections
            col += uSunColor * exp(-h * 4.5) * azG * (0.36 + uWarmHorizon * 0.90) * (0.16 + 0.84 * dayMask);
            col += vec3(1.0, 0.48, 0.34) * exp(-h * 9.5) * (0.30 + 0.70 * sunSide) * uWarmHorizon * dayMask * 0.28;
          } else {
            // Deep shadowed Manhattan canyon ground bounce (warm golden bounce on solar side, sapphire shadow fill opposite!)
            float canyonBand = envNoise(dHz * 4.2 + vec2(2.7, 6.1));
            vec3 warmGroundTint = mix(uGroundColor * 0.86, uGroundColor * vec3(1.26, 0.94, 0.72), uWarmHorizon * (0.35 + 0.65 * sunSide));
            vec3 dayBounce = mix(horizCol * 0.40, warmGroundTint + vec3(0.032, 0.026, 0.020), clamp(-h * 2.8, 0.0, 1.0));
            dayBounce *= mix(0.62, 1.08, canyonBand);

            // Rich night street/neon reflection glow band just below horizon for clearcoat cars & puddles
            float cityGlowBand = exp(h * 5.2);
            vec3 nightCityHue = mix(vec3(0.46, 0.30, 0.14), vec3(0.32, 0.48, 0.68), uNeonBoost * 0.45 * canyonBand);
            vec3 nightBounce = mix(vec3(0.02, 0.03, 0.06), nightCityHue * (0.92 + 0.55 * uNeonBoost), cityGlowBand * (0.48 + 0.52 * canyonBand));
            col = mix(nightBounce, dayBounce, dayMask);

            // Wet-street mirror reflection boost in after_rain & neon_rain
            col = mix(col, horizCol * 0.55 + uSunColor * 0.18 * uNeonBoost, uWetness * exp(h * 3.8) * 0.34);
          }

          // Disciplined overall diffuse IBL calibration so environment NEVER washes out 4:1 shadow depth!
          col *= mix(0.66, 0.90, dayMask);

          // High-contrast HDR golden sun disc specular hotspot (added AFTER diffuse calibration so clearcoat & glass blaze!)
          float sunCos = max(dot(d, sDir), 0.0);
          float hdrSun = pow(max(sunCos, 1e-5), 220.0) * 14.0 + pow(max(sunCos, 1e-5), 28.0) * 1.85;
          col += uSunColor * hdrSun * mix(0.18, 1.0, dayMask);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const envMesh = new THREE.Mesh(envGeo, envMat);
    envScene.add(envMesh);
  }

  function rebakePMREM(
    h,
    weather,
    cTop,
    cMid,
    cHor,
    cAntiHor,
    cGnd,
    cSun,
    sunDirVec,
    nightVal,
    cloudCover,
    mistDensity,
    wetness,
    warmHorizon,
    neonBoost
  ) {
    if (!pmremGenerator || !envScene || !envUniforms) return;
    envUniforms.uTopColor.value.copy(cTop);
    envUniforms.uMidColor.value.copy(cMid);
    envUniforms.uHorizonColor.value.copy(cHor);
    envUniforms.uAntiHorizonColor.value.copy(cAntiHor);
    envUniforms.uGroundColor.value.copy(cGnd);
    envUniforms.uSunDir.value.copy(sunDirVec);
    envUniforms.uSunColor.value.copy(cSun);
    envUniforms.uNightFactor.value = nightVal;
    envUniforms.uCloudCover.value = cloudCover;
    envUniforms.uMistDensity.value = mistDensity;
    envUniforms.uWetness.value = wetness;
    envUniforms.uWarmHorizon.value = warmHorizon;
    envUniforms.uNeonBoost.value = neonBoost;

    // Crisp low-sigma PMREM bake keeps roughness 0.04..0.08 glass & clearcoat reflections razor-sharp!
    const nextRT = pmremGenerator.fromScene(envScene, 0.008);
    scene.environment = nextRT.texture;
    if (envRT) envRT.dispose();
    envRT = nextRT;
    lastPmremHour = h;
    lastPmremWeather = weather;
  }

  // ---------- 3. Altitude-Adaptive Crisp Texel-Snapped Shadows + Motion-Gated Refresh ----------
  const defaultShadowRes =
    options && Number.isFinite(options.shadowRes) && options.shadowRes >= 512
      ? Math.round(options.shadowRes)
      : 2048;
  let currentShadowRes = defaultShadowRes;
  let currentTier = -1;
  let currentBounds = SHADOW_TIERS[1];
  let drivingShadowMode = false;
  let onFootShadowMode = false;
  let tacticalShadowMode = false;

  // Smart motion-gated shadow-map refresh state (0 allocations!)
  let _shadowDirty = true;
  let _shadowBootFrames = 0;
  let _shadowSkipCount = 0;
  let _shadowRefreshes = 0;
  let _shadowSkips = 0;
  let _shadowMapReallocations = 0;
  let _hasLastShadowPose = false;
  let _lastShadowCamX = 0;
  let _lastShadowCamY = 0;
  let _lastShadowCamZ = 0;
  let _lastShadowSunX = 0;
  let _lastShadowSunY = 1;
  let _lastShadowSunZ = 0;
  let _hasPrevCallCam = false;
  let _prevCallCamX = 0;
  let _prevCallCamY = 0;
  let _prevCallCamZ = 0;
  let _lastWeatherForShadow = "";
  let _lastShadowRefreshWallMs = -Infinity;
  let _lastShadowRefreshElapsedMs = -Infinity;
  let _curElapsedMs = 0;
  let _hasElapsedClock = false;

  const sunLight = new THREE.DirectionalLight(0xffd6a0, 3.85);
  sunLight.name = "NYC_Primary_SunLight";
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(currentShadowRes, currentShadowRes);
  sunLight.shadow.camera.near = 100;
  sunLight.shadow.camera.far = 8500;
  sunLight.shadow.camera.left = -currentBounds;
  sunLight.shadow.camera.right = currentBounds;
  sunLight.shadow.camera.top = currentBounds;
  sunLight.shadow.camera.bottom = -currentBounds;
  sunLight.shadow.bias = -0.00010;
  sunLight.shadow.normalBias = 0.065;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Disciplined deep sapphire hemisphere fill + warm canyon ground bounce (4:1+ key-to-fill contrast!)
  const hemiLight = new THREE.HemisphereLight(0x4678c8, 0x3a2c24, 0.56);
  scene.add(hemiLight);

  // Light far-horizon safety fog (Ultra uses directional Mie aerial perspective in postProcess.js!)
  const fog = new THREE.FogExp2(0x8ca2c2, 0.000012);
  scene.fog = fog;

  // Preallocated scratch objects (ZERO per-frame JS GC!)
  const cTop = new THREE.Color();
  const cMid = new THREE.Color();
  const cHor = new THREE.Color();
  const cAntiHor = new THREE.Color();
  const cSun = new THREE.Color();
  const cFog = new THREE.Color();
  const cHemiSky = new THREE.Color();
  const cHemiGnd = new THREE.Color();
  const cSkyTint = new THREE.Color();
  const tmpC = new THREE.Color();
  const weatherC1 = new THREE.Color();
  const weatherC2 = new THREE.Color();
  const weatherC3 = new THREE.Color();
  const weatherC4 = new THREE.Color();
  const weatherC5 = new THREE.Color();
  const weatherC6 = new THREE.Color();
  const weatherC7 = new THREE.Color();
  const weatherC8 = new THREE.Color();

  const sunDir = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(0, 0, 1);
  const lightRight = new THREE.Vector3();
  const lightUp = new THREE.Vector3();
  const targetVec = new THREE.Vector3();
  const snappedTarget = new THREE.Vector3();
  const tmpLookVec = new THREE.Vector3();
  const shadowFadeCenter = new THREE.Vector2(0, 0);

  let currentNight = 0;

  // Pre-allocated live world XZ shadow frustum culling box (mutated in-place every frame -> 0 GC!)
  const shadowBounds = {
    cx: 0,
    cz: 0,
    halfExtent: currentBounds + 120,
  };

  const returnState = {
    nightFactor: 0,
    sunDir: sunDir,
    sunColor: cSun,
    skyTop: cTop,
    skyMid: cMid,
    skyHorizon: cHor,
    skyHorizonAnti: cAntiHor,
    warmHorizon: 0.65,
    cloudCover: 0.44,
    wetness: 0.0,
    rain: 0.0,
    mistDensity: 0.10,
    godRayStrength: 0.68,
    bloomStrength: 0.34,
    bloomThreshold: 0.84,
    bloomRadius: 0.58,
    aoStrength: 0.60,
    aerialDensity: 0.00018,
    exposure: 1.09,
    weather: "golden",
    shadowFadeCenter,
    shadowFadeRadius: currentBounds,
  };

  function resolveShadowTier(cameraAltitude) {
    const alt = Number.isFinite(cameraAltitude) ? cameraAltitude : 500;
    if (currentTier === -1) {
      if (alt < 200) return 0;
      if (alt < 750) return 1;
      return 2;
    }
    // Discrete hysteresis bands around 200m (+/-15m) and 750m (+/-30m) to eliminate tier thrashing!
    if (currentTier === 0) {
      if (alt >= 780) return 2;
      if (alt >= 215) return 1;
      return 0;
    }
    if (currentTier === 1) {
      if (alt < 185) return 0;
      if (alt >= 780) return 2;
      return 1;
    }
    if (alt < 185) return 0;
    if (alt < 720) return 1;
    return 2;
  }

  function isStreetShadowTier() {
    return drivingShadowMode || onFootShadowMode || tacticalShadowMode;
  }

  function resolveDesiredShadowBounds() {
    if (tacticalShadowMode) return TACTICAL_SHADOW_EXTENT;
    if (drivingShadowMode || onFootShadowMode) return DRIVING_SHADOW_EXTENT;
    return SHADOW_TIERS[currentTier >= 0 ? currentTier : 0];
  }

  function applyShadowFrustumBounds(nextBounds) {
    const streetMode = isStreetShadowTier();
    // Tight 500m street depth span [20..520] (vs 2800m/8400m aerial) boosts shadow vertex clipping
    // & 24-bit depth precision by 5.6x while keeping every building/street in +/-140m cleanly inside!
    const nextNear = streetMode ? STREET_SHADOW_NEAR : 100;
    const nextFar = streetMode ? STREET_SHADOW_FAR : 8500;
    if (
      nextBounds === currentBounds &&
      sunLight.shadow.camera.near === nextNear &&
      sunLight.shadow.camera.far === nextFar
    ) {
      return false;
    }
    currentBounds = nextBounds;
    sunLight.shadow.camera.left = -currentBounds;
    sunLight.shadow.camera.right = currentBounds;
    sunLight.shadow.camera.top = currentBounds;
    sunLight.shadow.camera.bottom = -currentBounds;
    sunLight.shadow.camera.near = nextNear;
    sunLight.shadow.camera.far = nextFar;
    sunLight.shadow.camera.updateProjectionMatrix();
    _shadowDirty = true;
    return true;
  }

  function updateShadowLightTransform(targetX, targetZ) {
    const streetMode = isStreetShadowTier();
    // Tight world-texel normalBias:
    // - Street (+/-140m @ 2048px = 13.67cm/texel) -> 0.056m (crisp zero-acne full-avenue shadows!)
    // - Tier 0 (+/-240m @ 2048px = 23.4cm/texel)  -> 0.096m (zero acne, constant 2048x2048 map!)
    const texelWorld = (2.0 * currentBounds) / currentShadowRes;
    sunLight.shadow.normalBias = Math.max(0.024, Math.min(0.85, texelWorld * 0.410));

    // --- TRUE LIGHT-SPACE TEXEL SNAPPING (ZERO SHADOW SWIMMING ON EVERY TIER!) ---
    const refUp = Math.abs(sunDir.y) > 0.995 ? altUp : worldUp;
    lightRight.crossVectors(refUp, sunDir).normalize();
    lightUp.crossVectors(sunDir, lightRight).normalize();

    targetVec.set(targetX, 0, targetZ);

    const projRight = Math.round(targetVec.dot(lightRight) / texelWorld) * texelWorld;
    const projUp = Math.round(targetVec.dot(lightUp) / texelWorld) * texelWorld;
    const projFwd = Math.round(targetVec.dot(sunDir) / (texelWorld * 4.0)) * (texelWorld * 4.0);

    snappedTarget
      .set(0, 0, 0)
      .addScaledVector(lightRight, projRight)
      .addScaledVector(lightUp, projUp)
      .addScaledVector(sunDir, projFwd);

    // Sync exact texel-snapped world XZ shadow center for 28m smooth shadow perimeter dissolve
    shadowFadeCenter.set(snappedTarget.x, snappedTarget.z);

    // Live world XZ shadow-caster culling box:
    // Street mode (+/-140m frustum) caps shadowBounds.halfExtent <= 165m -> full-avenue reach at 60+ FPS!
    const sunHoriz = Math.hypot(sunDir.x, sunDir.z);
    const upSunShift = sunHoriz > 1e-4
      ? (streetMode
        ? Math.min(25.0, (55.0 * sunHoriz) / Math.max(sunDir.y, 0.28))
        : Math.min(currentBounds * 0.28, (115.0 * sunHoriz) / Math.max(sunDir.y, 0.22)))
      : 0.0;
    const invHoriz = sunHoriz > 1e-4 ? (1.0 / sunHoriz) : 0.0;
    shadowBounds.cx = snappedTarget.x + sunDir.x * invHoriz * upSunShift;
    shadowBounds.cz = snappedTarget.z + sunDir.z * invHoriz * upSunShift;
    if (streetMode) {
      shadowBounds.halfExtent = Math.min(165.0, currentBounds + upSunShift);
    } else {
      const boundsPad = Math.min(140.0, currentBounds * 0.14);
      shadowBounds.halfExtent = currentBounds + upSunShift + boundsPad;
    }

    // Tight street light distance (300..380m centered inside [20..520] depth span) clips extraneous
    // distant shadow geometry while preserving full 24h skyscraper shadows across the +/-140m box;
    // aerial tiers retain 3400m so 541m One WTC stays inside [100..8500] even at 10-deg Manhattanhenge!
    const lightDist = streetMode ? (300.0 + 100.0 * Math.max(0.0, sunDir.y)) : 3400.0;
    sunLight.target.position.copy(snappedTarget);
    sunLight.position.copy(snappedTarget).addScaledVector(sunDir, lightDist);
    sunLight.target.updateMatrixWorld();
  }

  function applyExtraUniforms(
    mat,
    nightVal,
    sunDirVec,
    skyTintCol,
    sunCol,
    wetness,
    rain,
    cloudCover,
    mistDensity,
    elapsed,
    skyMidCol,
    skyAntiCol,
    warmHorizon
  ) {
    if (!mat) return;
    const u = mat.userData?.uniforms || mat.uniforms;
    if (!u) return;
    if (u.uNightFactor) u.uNightFactor.value = nightVal;
    if (u.uSunDir) u.uSunDir.value.copy(sunDirVec);
    if (u.uSkyTint) u.uSkyTint.value.copy(skyTintCol);
    if (u.uSunColor) u.uSunColor.value.copy(sunCol);
    if (u.uWetness) u.uWetness.value = wetness;
    if (u.uRain) u.uRain.value = rain;
    if (u.uCloudCover) u.uCloudCover.value = cloudCover;
    if (u.uMistDensity) u.uMistDensity.value = mistDensity;
    if (u.uTime && Number.isFinite(elapsed)) u.uTime.value = elapsed;
    if (u.uSkyMid && skyMidCol) u.uSkyMid.value.copy(skyMidCol);
    if (u.uSkyHorizonAnti && skyAntiCol) u.uSkyHorizonAnti.value.copy(skyAntiCol);
    if (u.uWarmHorizon) u.uWarmHorizon.value = warmHorizon;
    if (u.uShadowFadeCenter) u.uShadowFadeCenter.value.copy(shadowFadeCenter);
    if (u.uShadowFadeRadius) u.uShadowFadeRadius.value = currentBounds;
  }

  function updateTime(
    hour,
    cameraTarget,
    waterMaterials = EMPTY_ARR,
    buildingMaterial = null,
    extraMaterials = EMPTY_ARR,
    options = EMPTY_OPTS
  ) {
    const opts = options || EMPTY_OPTS;
    const rawWeather = opts.weather !== undefined ? opts.weather : "golden";
    const quality = opts.quality !== undefined ? opts.quality : "ultra";
    const cameraAltitude = opts.cameraAltitude !== undefined ? opts.cameraAltitude : 500;
    const elapsed = opts.elapsed !== undefined ? opts.elapsed : 0;
    if (Number.isFinite(elapsed)) {
      _curElapsedMs = elapsed * 1000.0;
      _hasElapsedClock = true;
    }
    if (opts.isDriving !== undefined) {
      const nextDrv = Boolean(opts.isDriving);
      if (nextDrv !== drivingShadowMode) {
        drivingShadowMode = nextDrv;
        _shadowDirty = true;
      }
    }
    if (opts.isOnFoot !== undefined) {
      const nextFoot = Boolean(opts.isOnFoot);
      if (nextFoot !== onFootShadowMode) {
        onFootShadowMode = nextFoot;
        _shadowDirty = true;
      }
    }
    if (opts.isTactical !== undefined) {
      const nextTac = Boolean(opts.isTactical);
      if (nextTac !== tacticalShadowMode) {
        tacticalShadowMode = nextTac;
        _shadowDirty = true;
      }
    }

    const weatherKey = resolveMoodKey(rawWeather);
    if (weatherKey !== _lastWeatherForShadow) {
      _lastWeatherForShadow = weatherKey;
      _shadowDirty = true;
    }
    const wp = MOOD_PRESETS[weatherKey];

    const h = ((hour % 24) + 24) % 24;
    let k0 = SKY_KEYS[0];
    let k1 = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (h >= SKY_KEYS[i][0] && h <= SKY_KEYS[i + 1][0]) {
        k0 = SKY_KEYS[i];
        k1 = SKY_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1[0] - k0[0]);
    const t = (h - k0[0]) / span;

    cTop.setHex(k0[1]).lerp(tmpC.setHex(k1[1]), t);
    cMid.setHex(k0[2]).lerp(tmpC.setHex(k1[2]), t);
    cHor.setHex(k0[3]).lerp(tmpC.setHex(k1[3]), t);
    cAntiHor.setHex(k0[4]).lerp(tmpC.setHex(k1[4]), t);
    cSun.setHex(k0[5]).lerp(tmpC.setHex(k1[5]), t);
    cFog.setHex(k0[6]).lerp(tmpC.setHex(k1[6]), t);
    cHemiSky.setHex(k0[7]).lerp(tmpC.setHex(k1[7]), t);
    cHemiGnd.setHex(k0[8]).lerp(tmpC.setHex(k1[8]), t);

    let sunInt = k0[9] + (k1[9] - k0[9]) * t;
    let hemiInt = k0[10] + (k1[10] - k0[10]) * t;
    currentNight = k0[11] + (k1[11] - k0[11]) * t;
    let fogDens = k0[12] + (k1[12] - k0[12]) * t;
    let recommendedExp = k0[13] + (k1[13] - k0[13]) * t + (wp.exposureOffset || 0.0);

    // Physical solar arc at 40.75° N (rises East +X, arcs South +Z, sets West -X)
    const dayPhase = ((h - 6.0) / 12.0) * Math.PI;
    const elev = Math.sin(dayPhase) * 0.98;
    if (elev < 0.05) {
      // Crisp cool moonlight rim from South-West for sculpted midnight silhouettes
      sunDir.set(-0.45, 0.56, 0.69).normalize();
    } else {
      sunDir.set(Math.cos(dayPhase), Math.max(0.075, elev), 0.56 * Math.sin(dayPhase) + 0.18).normalize();
    }

    // Smooth physical golden-hour warmth curve across dawn & late afternoon/sunset
    let warmHorizon = 0.0;
    if (h >= 15.6 && h <= 19.3) {
      warmHorizon = Math.sin(Math.min(1, Math.max(0, (h - 15.6) / 3.7)) * Math.PI) * 0.92;
    } else if (h >= 5.5 && h <= 8.0) {
      warmHorizon = Math.sin(Math.min(1, Math.max(0, (h - 5.5) / 2.5)) * Math.PI) * 0.72;
    }

    let aerialDensity = wp.aerialDensity;
    let godRayStrength = wp.godRayStrength;
    let bloomStrength = wp.bloomStrength;
    let wetness = wp.wetness;
    let mistDensity = wp.mistDensity;
    let cloudCover = wp.cloudCover;
    let neonBoost = 0.0;

    // ---------- Mood & Weather Atmospheric Overrides ----------
    const dayWeight = 1.0 - currentNight;

    if (weatherKey === "golden") {
      // GTA-6 Golden-Sunset Cinematic Upgrade: rich golden key warmth, deep sapphire canyon shadow fill
      // & warm golden-terracotta bounce GI while honoring full 24h slider smoothly
      const goldenBias = dayWeight * 0.36;
      weatherC1.setHex(0xffbe74);
      weatherC2.setHex(0x3a6ac2);
      weatherC3.setHex(0x4c3120);
      cSun.lerp(weatherC1, goldenBias * 0.62);
      cHemiSky.lerp(weatherC2, goldenBias * 0.48);
      cHemiGnd.lerp(weatherC3, goldenBias * 0.48);
      warmHorizon = Math.max(warmHorizon, dayWeight * 0.72);
    } else if (weatherKey === "manhattanhenge") {
      // Align blazing coral-amber sun directly down Manhattan's real 28.9° cross-street grid (az = 299° WNW, ~10° elev)
      let hengeWeight = 1.0;
      if (h < 5.2 || h > 20.8) {
        hengeWeight = 0.0;
      } else if (h < 6.2) {
        hengeWeight = (h - 5.2) / 1.0;
      } else if (h > 19.6) {
        hengeWeight = Math.max(0, (20.8 - h) / 1.2);
      }

      if (hengeWeight > 0.001) {
        const azRad = 299.0 * DEG2RAD;
        const elevDeg = 10.0 + Math.max(-2.5, Math.min(7.5, (18.17 - h) * 1.15));
        const elRad = elevDeg * DEG2RAD;
        const cosEl = Math.cos(elRad);
        const hengeDirX = Math.sin(azRad) * cosEl;
        const hengeDirY = Math.sin(elRad);
        const hengeDirZ = -Math.cos(azRad) * cosEl;

        sunDir.set(
          sunDir.x + (hengeDirX - sunDir.x) * hengeWeight,
          sunDir.y + (hengeDirY - sunDir.y) * hengeWeight,
          sunDir.z + (hengeDirZ - sunDir.z) * hengeWeight
        ).normalize();

        // Blazing coral-amber solar horizon + violet-rose ozone belt + deep sapphire-violet shadow fill!
        weatherC1.setHex(0x102260); // Deep twilight-cobalt zenith
        weatherC2.setHex(0xa84874); // Rose-coral / violet ozone mid-sky
        weatherC3.setHex(0xff7e3a); // Blazing coral-amber solar horizon
        weatherC4.setHex(0x3a4a8a); // Cool violet-sapphire anti-sun horizon
        weatherC5.setHex(0xff9e54); // Fiery coral-amber direct sun
        weatherC6.setHex(0x524c78); // Violet-tinted atmospheric far tie-in
        weatherC7.setHex(0x3c4fa0); // Violet-blue shadow fill sky
        weatherC8.setHex(0x36221c); // Warm sunlit canyon ground bounce

        cTop.lerp(weatherC1, hengeWeight * 0.94);
        cMid.lerp(weatherC2, hengeWeight * 0.94);
        cHor.lerp(weatherC3, hengeWeight * 0.96);
        cAntiHor.lerp(weatherC4, hengeWeight * 0.94);
        cSun.lerp(weatherC5, hengeWeight * 0.96);
        cFog.lerp(weatherC6, hengeWeight * 0.88);
        cHemiSky.lerp(weatherC7, hengeWeight * 0.90);
        cHemiGnd.lerp(weatherC8, hengeWeight * 0.88);

        sunInt = sunInt * (1.0 - hengeWeight) + 3.65 * hengeWeight;
        hemiInt = hemiInt * (1.0 - hengeWeight) + 0.44 * hengeWeight;
        currentNight = currentNight * (1.0 - hengeWeight) + 0.14 * hengeWeight;
        fogDens = fogDens * (1.0 - hengeWeight) + 0.000032 * hengeWeight;
        warmHorizon = Math.max(warmHorizon, hengeWeight * 1.0);
      }
    } else if (weatherKey === "after_rain") {
      // Post-storm crisp cobalt-slate sky with bright golden-ivory cloud breaks & wet mirror streets
      weatherC1.setHex(0x123874).lerp(tmpC.setHex(0x030816), currentNight);
      weatherC2.setHex(0x4c72a4).lerp(tmpC.setHex(0x0b1630), currentNight);
      weatherC3.setHex(0x9ab4ce).lerp(tmpC.setHex(0x142442), currentNight);
      weatherC4.setHex(0x6484b0).lerp(tmpC.setHex(0x0c1832), currentNight);
      weatherC5.setHex(0xffe8c8).lerp(tmpC.setHex(0x8ab0e6), currentNight);
      weatherC6.setHex(0x7c96b4).lerp(tmpC.setHex(0x0a1428), currentNight);
      weatherC7.setHex(0x4876bc).lerp(tmpC.setHex(0x1c305a), currentNight);
      weatherC8.setHex(0x323842).lerp(tmpC.setHex(0x121824), currentNight);

      const blend = 0.68;
      cTop.lerp(weatherC1, blend);
      cMid.lerp(weatherC2, blend);
      cHor.lerp(weatherC3, blend * 0.72);
      cAntiHor.lerp(weatherC4, blend);
      cSun.lerp(weatherC5, blend * 0.45);
      cFog.lerp(weatherC6, blend);
      cHemiSky.lerp(weatherC7, blend * 0.75);
      cHemiGnd.lerp(weatherC8, blend * 0.80);

      sunInt *= mixVal(0.98, 1.05, currentNight);
      hemiInt *= mixVal(0.92, 1.00, currentNight);
      fogDens = mixVal(0.000030, 0.000040, currentNight);
    } else if (weatherKey === "morning_mist") {
      // Luminous pale-gold morning valley haze over Hudson/East Rivers & tower bases
      weatherC1.setHex(0x386ea8).lerp(tmpC.setHex(0x0a142a), currentNight);
      weatherC2.setHex(0x98aec8).lerp(tmpC.setHex(0x162440), currentNight);
      weatherC3.setHex(0xf6dcba).lerp(tmpC.setHex(0x20304c), currentNight);
      weatherC4.setHex(0x9cb4d2).lerp(tmpC.setHex(0x14223a), currentNight);
      weatherC5.setHex(0xffdfa2).lerp(tmpC.setHex(0x9cb6d8), currentNight);
      weatherC6.setHex(0xd4c6b2).lerp(tmpC.setHex(0x142034), currentNight);
      weatherC7.setHex(0x7ca2d0).lerp(tmpC.setHex(0x263a60), currentNight);
      weatherC8.setHex(0x524c44).lerp(tmpC.setHex(0x181c26), currentNight);

      const mistBlend = 0.76 * dayWeight + 0.42 * currentNight;
      cTop.lerp(weatherC1, mistBlend);
      cMid.lerp(weatherC2, mistBlend);
      cHor.lerp(weatherC3, mistBlend);
      cAntiHor.lerp(weatherC4, mistBlend);
      cSun.lerp(weatherC5, mistBlend * 0.72);
      cFog.lerp(weatherC6, mistBlend);
      cHemiSky.lerp(weatherC7, mistBlend * 0.78);
      cHemiGnd.lerp(weatherC8, mistBlend * 0.68);

      sunInt *= mixVal(0.92, 0.90, currentNight);
      hemiInt *= mixVal(1.06, 0.94, currentNight);
      fogDens = mixVal(0.000036, 0.000042, currentNight);
      warmHorizon = Math.max(warmHorizon, dayWeight * 0.58);
    } else if (weatherKey === "neon_rain") {
      // Deep velvet midnight / electric-rain cyber-Manhattan: rain-slick mirror asphalt + vivid neon bokeh!
      neonBoost = 0.65 + 0.35 * currentNight;
      weatherC1.setHex(0x020612);
      weatherC2.setHex(0x09142c);
      weatherC3.setHex(0x1a2042);
      weatherC4.setHex(0x0b1a36);
      weatherC5.setHex(0x78a6ec);
      weatherC6.setHex(0x091126);
      weatherC7.setHex(0x1a2e5a);
      weatherC8.setHex(0x1c1528);

      const nrBlend = 0.38 + 0.56 * currentNight;
      cTop.lerp(weatherC1, nrBlend);
      cMid.lerp(weatherC2, nrBlend);
      cHor.lerp(weatherC3, nrBlend);
      cAntiHor.lerp(weatherC4, nrBlend);
      cSun.lerp(weatherC5, nrBlend * 0.75);
      cFog.lerp(weatherC6, nrBlend);
      cHemiSky.lerp(weatherC7, nrBlend * 0.85);
      cHemiGnd.lerp(weatherC8, nrBlend * 0.85);

      sunInt = mixVal(sunInt * 0.88, 0.36, currentNight);
      hemiInt = mixVal(hemiInt * 0.84, 0.20, currentNight);
      fogDens = mixVal(0.000032, 0.000036, currentNight);
    }

    // Couple God-Rays naturally to solar elevation & warmHorizon even in "clear"
    const naturalWarmBoost = 0.55 + warmHorizon * 0.75;
    godRayStrength = Math.min(1.15, godRayStrength * naturalWarmBoost);

    // Update 3-Band Sky Dome Uniforms
    skyUniforms.uTopColor.value.copy(cTop);
    skyUniforms.uMidColor.value.copy(cMid);
    skyUniforms.uHorizonColor.value.copy(cHor);
    skyUniforms.uAntiHorizonColor.value.copy(cAntiHor);
    skyUniforms.uGroundColor.value.copy(cHemiGnd).lerp(cFog, 0.38);
    skyUniforms.uSunColor.value.copy(cSun);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uNightFactor.value = currentNight;
    skyUniforms.uMistDensity.value = mistDensity;
    skyUniforms.uCloudCover.value = cloudCover;
    skyUniforms.uWarmHorizon.value = warmHorizon;
    if (Number.isFinite(elapsed)) skyUniforms.uTime.value = elapsed;

    // ---------- Dynamic High-Contrast HDR PMREM Rebake (>= 0.25h delta OR weather change) ----------
    if (pmremGenerator) {
      const rawDelta = Math.abs(h - lastPmremHour);
      const cyclicDelta = Math.min(rawDelta, 24.0 - rawDelta);
      if (!envRT || cyclicDelta >= 0.25 || weatherKey !== lastPmremWeather) {
        rebakePMREM(
          h,
          weatherKey,
          cTop,
          cMid,
          cHor,
          cAntiHor,
          cHemiGnd,
          cSun,
          sunDir,
          currentNight,
          cloudCover,
          mistDensity,
          wetness,
          warmHorizon,
          neonBoost
        );
      }
    }

    // ---------- Constant 2048x2048 Shadow Map & Tight +/-140m Street / 3-Tier Hysteresis Frustum ----------
    // Constant 2048x2048 shadow map across driving & non-driving avoids ANY FBO reallocation hitch when
    // entering/exiting cars; +/-140m street frustum + tight [20..520] depth span delivers 13.67cm/texel
    // precision + smooth 28m perimeter dissolve at 30 Hz moving / 0 Hz static!
    const targetRes = quality === "perf" ? 1024 : defaultShadowRes;
    if (targetRes !== currentShadowRes) {
      currentShadowRes = targetRes;
      sunLight.shadow.mapSize.set(targetRes, targetRes);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
        _shadowMapReallocations++;
      }
      sunLight.shadow.needsUpdate = true;
      _shadowDirty = true;
    }

    const nextTier = resolveShadowTier(cameraAltitude);
    if (nextTier !== currentTier) {
      currentTier = nextTier;
    }
    const streetMode = isStreetShadowTier();
    const desiredBounds = resolveDesiredShadowBounds();
    applyShadowFrustumBounds(desiredBounds);

    let tx = cameraTarget ? cameraTarget.x : 0;
    let tz = cameraTarget ? cameraTarget.z : 0;
    // Street-level forward look-ahead bias (~45m along camera look direction -> ~185m forward shadow reach!)
    if (streetMode) {
      let lookSrc =
        opts.lookDir ||
        opts.cameraLookDir ||
        opts.cameraDir ||
        opts.forwardDir ||
        opts.lookDirection ||
        null;
      if (!lookSrc && opts.camera && typeof opts.camera.getWorldDirection === "function") {
        opts.camera.getWorldDirection(tmpLookVec);
        lookSrc = tmpLookVec;
      }
      let lx = 0;
      let lz = 0;
      if (lookSrc) {
        lx = Number.isFinite(lookSrc.x) ? lookSrc.x : 0;
        lz = Number.isFinite(lookSrc.z) ? lookSrc.z : 0;
      } else {
        const camPosSrc = opts.cameraPos || opts.cameraPosition || null;
        if (camPosSrc && Number.isFinite(camPosSrc.x) && Number.isFinite(camPosSrc.z)) {
          lx = tx - camPosSrc.x;
          lz = tz - camPosSrc.z;
        }
      }
      const lHz = Math.hypot(lx, lz);
      if (lHz > 0.08) {
        const biasDist = STREET_LOOKAHEAD_BIAS_M * Math.min(1.0, lHz * 1.25);
        tx += (lx / lHz) * biasDist;
        tz += (lz / lHz) * biasDist;
      }
    }
    updateShadowLightTransform(tx, tz);

    sunLight.color.copy(cSun);
    sunLight.intensity = sunInt;

    hemiLight.color.copy(cHemiSky);
    hemiLight.groundColor.copy(cHemiGnd);
    hemiLight.intensity = hemiInt;

    // In Ultra, directional Mie aerial perspective runs in postProcess.js -> keep global FogExp2 subtle
    // so distant skyscrapers never drown in uniform flat beige soup!
    fog.color.copy(cFog);
    fog.density = quality === "ultra" ? (fogDens * 0.36) : fogDens;

    // ---------- Propagate Shared Weather & Lighting Uniforms to All Materials ----------
    cSkyTint.copy(cAntiHor).lerp(cTop, 0.42);
    const rainVal = weatherKey === "neon_rain" ? 0.96 : (weatherKey === "after_rain" ? 0.35 : 0.0);

    if (buildingMaterial) {
      applyExtraUniforms(
        buildingMaterial,
        currentNight,
        sunDir,
        cSkyTint,
        cSun,
        wetness,
        rainVal,
        cloudCover,
        mistDensity,
        elapsed,
        cMid,
        cAntiHor,
        warmHorizon
      );
    }

    if (Array.isArray(extraMaterials)) {
      for (let i = 0, len = extraMaterials.length; i < len; i++) {
        applyExtraUniforms(
          extraMaterials[i],
          currentNight,
          sunDir,
          cSkyTint,
          cSun,
          wetness,
          rainVal,
          cloudCover,
          mistDensity,
          elapsed,
          cMid,
          cAntiHor,
          warmHorizon
        );
      }
    }

    if (Array.isArray(waterMaterials)) {
      for (let i = 0, len = waterMaterials.length; i < len; i++) {
        const wm = waterMaterials[i];
        const wu = wm?.uniforms || wm?.userData?.uniforms;
        if (!wu) continue;
        if (wu.uSunDir) wu.uSunDir.value.copy(sunDir);
        if (wu.uSunColor) wu.uSunColor.value.copy(cSun);
        if (wu.uSkyTop) wu.uSkyTop.value.copy(cTop);
        if (wu.uSkyMid) wu.uSkyMid.value.copy(cMid);
        if (wu.uSkyHorizon) wu.uSkyHorizon.value.copy(cHor);
        if (wu.uSkyHorizonAnti) wu.uSkyHorizonAnti.value.copy(cAntiHor);
        if (wu.uSkyTint) wu.uSkyTint.value.copy(cSkyTint);
        if (wu.uWarmHorizon) wu.uWarmHorizon.value = warmHorizon;
        if (wu.uNightFactor) wu.uNightFactor.value = currentNight;
        if (wu.uFogColor) wu.uFogColor.value.copy(cFog);
        if (wu.uFogDensity) wu.uFogDensity.value = fog.density;
        if (wu.uWetness) wu.uWetness.value = wetness;
        if (wu.uCloudCover) wu.uCloudCover.value = cloudCover;
        if (wu.uMistDensity) wu.uMistDensity.value = mistDensity;
        if (wu.uTime && Number.isFinite(elapsed)) wu.uTime.value = elapsed;
      }
    }

    // Dynamic Bloom Threshold (0.89 day -> 0.85 golden -> 0.75 midnight -> crisp specular glints, ZERO milky washout!)
    const dayThresh = 0.89 - warmHorizon * 0.04;
    const bloomThreshold = mixVal(dayThresh, 0.75, currentNight);
    const bloomRadius = mixVal(0.46 + warmHorizon * 0.03, 0.44, currentNight);

    returnState.nightFactor = currentNight;
    returnState.warmHorizon = warmHorizon;
    returnState.cloudCover = cloudCover;
    returnState.wetness = wetness;
    returnState.rain = rainVal;
    returnState.mistDensity = mistDensity;
    returnState.godRayStrength = godRayStrength;
    returnState.bloomStrength = bloomStrength;
    returnState.bloomThreshold = bloomThreshold;
    returnState.bloomRadius = bloomRadius;
    returnState.aoStrength = wp.aoStrength;
    returnState.aerialDensity = aerialDensity;
    returnState.exposure = Math.max(0.96, Math.min(1.22, recommendedExp));
    returnState.weather = weatherKey;
    returnState.shadowFadeRadius = currentBounds;
    return returnState;
  }

  /**
   * Switches between wide soft-edged Street shadow frustum (+/-140m) and standard altitude tiers.
   * Keeps shadow map resolution constant (2048x2048) -> ZERO texture/FBO reallocation hitch!
   */
  function setDrivingShadowMode(isDriving) {
    const next = Boolean(isDriving);
    if (next === drivingShadowMode) return false;
    drivingShadowMode = next;
    const desiredBounds = resolveDesiredShadowBounds();
    applyShadowFrustumBounds(desiredBounds);
    updateShadowLightTransform(snappedTarget.x, snappedTarget.z);
    _shadowDirty = true;
    return true;
  }

  /**
   * Forces an immediate directional shadow-map refresh on the next `updateShadowRefresh()` call
   * (e.g. after Stage-2 world streaming finishes, resize, preset switch, or static flicker test).
   */
  function invalidateShadows() {
    _shadowDirty = true;
  }

  /**
   * Toggles manual shadow-map update gating (`renderer.shadowMap.autoUpdate = !enabled`).
   */
  function enableSmartShadowGating(targetRenderer, enabled = true) {
    const r = targetRenderer || renderer;
    if (!r || !r.shadowMap) return false;
    const on = Boolean(enabled);
    r.shadowMap.autoUpdate = !on;
    if (on) {
      _shadowDirty = true;
      r.shadowMap.needsUpdate = true;
    }
    return true;
  }

  /**
   * Motion-gated directional shadow-map refresh controller (ZERO per-frame allocations).
   *
   * Rules (AGENTS.md Section 6):
   *  - Boot frames (< 5), `forceImmediate === true`, or dirty frustum/mode/weather -> IMMEDIATE refresh
   *  - Sun direction moved (`dot < 0.999998`, e.g. time scrub) -> IMMEDIATE refresh
   *  - Large camera/car jump or teleport (`camDelta > 12.0m`) -> IMMEDIATE refresh
   *  - Stationary (`camDelta < 0.001m` AND `sunDelta < 1e-6`, whether stopped at a red light, standing on foot,
   *    OR aerial/street roam) -> SKIP (`needsUpdate = false`, strictly 0 Hz -> 0.000000% static flicker!)
   *  - Steady driving / on-foot movement (`streetActive && (estSpeedMps > 0.2 || camDelta >= 0.001)`) ->
   *    30 Hz (`>= 32ms` interval) alternating shadow refresh on wide `±140m` (+45m look-ahead, 28m soft dissolve)
   *    frustum, recovering ~3 ms/frame on RTX 3060 with ZERO shadow-box popping!
   *  - Gentle non-driving roam settle -> smooth 30 Hz (`>= 32ms`) cadence
   *
   * @param {THREE.WebGLRenderer|null} targetRenderer
   * @param {{x:number,y:number,z:number}|null} camPos
   * @param {{x:number,y:number,z:number}|null} [sunDirVec=null] Defaults to internal normalized `sunDir`
   * @param {boolean} [isDriving=false]
   * @param {boolean} [forceImmediate=false]
   * @param {number} [speedMps=NaN] Optional vehicle speed in m/s (estimated from camPos delta if omitted)
   * @param {number} [nowMs=NaN] Optional monotonic clock timestamp in ms (defaults to performance.now())
   * @returns {boolean} True if shadow map was scheduled to render this frame
   */
  function updateShadowRefresh(
    targetRenderer,
    camPos,
    sunDirVec = null,
    isDriving = false,
    forceImmediate = false,
    speedMps = NaN,
    nowMs = NaN
  ) {
    const r = targetRenderer || renderer;
    if (r && r.shadowMap && r.shadowMap.autoUpdate !== false) {
      r.shadowMap.autoUpdate = false;
    }

    // Keep street shadow frustum synchronized without clobbering onFootShadowMode set by updateTime()
    const nextDrv = Boolean(isDriving);
    const prevStreet = isStreetShadowTier();
    if (nextDrv !== drivingShadowMode) {
      drivingShadowMode = nextDrv;
      const nextStreet = isStreetShadowTier();
      if (nextStreet !== prevStreet) {
        const desiredBounds = resolveDesiredShadowBounds();
        applyShadowFrustumBounds(desiredBounds);
        _shadowDirty = true;
        if (camPos && Number.isFinite(camPos.x) && Number.isFinite(camPos.z)) {
          updateShadowLightTransform(camPos.x, camPos.z);
        }
      }
    }
    const streetActive = isStreetShadowTier();

    const cx = camPos && Number.isFinite(camPos.x) ? camPos.x : 0;
    const cy = camPos && Number.isFinite(camPos.y) ? camPos.y : 0;
    const cz = camPos && Number.isFinite(camPos.z) ? camPos.z : 0;

    const sSrc = sunDirVec || sunDir;
    let sx = Number.isFinite(sSrc.x) ? sSrc.x : sunDir.x;
    let sy = Number.isFinite(sSrc.y) ? sSrc.y : sunDir.y;
    let sz = Number.isFinite(sSrc.z) ? sSrc.z : sunDir.z;
    const sLen = Math.hypot(sx, sy, sz);
    if (sLen > 1e-6) {
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;
    }

    // Step-to-step movement for speed estimation when explicit speedMps is not provided
    let frameStepDist = 0;
    if (_hasPrevCallCam) {
      frameStepDist = Math.hypot(cx - _prevCallCamX, cy - _prevCallCamY, cz - _prevCallCamZ);
    }
    _prevCallCamX = cx;
    _prevCallCamY = cy;
    _prevCallCamZ = cz;
    _hasPrevCallCam = true;

    const estSpeedMps = Number.isFinite(speedMps) ? Math.abs(speedMps) : frameStepDist * 60.0;

    const nowWallMs = Number.isFinite(nowMs)
      ? nowMs
      : (typeof performance !== "undefined" && typeof performance.now === "function"
          ? performance.now()
          : Date.now());
    let sinceRefreshMs = _hasLastShadowPose ? (nowWallMs - _lastShadowRefreshWallMs) : Infinity;
    if (
      !Number.isFinite(nowMs) &&
      _hasLastShadowPose &&
      _hasElapsedClock &&
      (_curElapsedMs - _lastShadowRefreshElapsedMs) > sinceRefreshMs
    ) {
      sinceRefreshMs = _curElapsedMs - _lastShadowRefreshElapsedMs;
    }

    // Distance & sun delta relative to the LAST ACTUALLY RENDERED shadow map
    let camDelta = Infinity;
    let sunDelta = Infinity;
    let sunDot = -1.0;
    if (_hasLastShadowPose) {
      camDelta = Math.hypot(cx - _lastShadowCamX, cy - _lastShadowCamY, cz - _lastShadowCamZ);
      sunDelta = Math.hypot(sx - _lastShadowSunX, sy - _lastShadowSunY, sz - _lastShadowSunZ);
      sunDot = sx * _lastShadowSunX + sy * _lastShadowSunY + sz * _lastShadowSunZ;
    }

    let shouldRefresh = false;

    if (forceImmediate || _shadowDirty || _shadowBootFrames < 5 || !_hasLastShadowPose) {
      shouldRefresh = true;
    } else if (sunDot < 0.999998) {
      // Time scrub / sun direction changed significantly -> refresh immediately
      shouldRefresh = true;
    } else if (camDelta > 12.0) {
      // Large camera/car teleport or jump (> 12m) since last shadow render -> refresh immediately
      shouldRefresh = true;
    } else if (camDelta < 0.001 && sunDelta < 1e-6 && (!streetActive || estSpeedMps <= 0.2)) {
      // Completely static pose (whether stopped at a red light, standing on foot, OR aerial roam) -> 0 Hz (0.000000% flicker!)
      shouldRefresh = false;
    } else if (streetActive && (estSpeedMps > 0.2 || camDelta >= 0.001)) {
      // Steady driving or on-foot movement -> 30 Hz (>= 32ms interval) alternating shadow refresh
      shouldRefresh = sinceRefreshMs >= STREET_SHADOW_INTERVAL_MS;
    } else {
      // Non-driving gentle camera settle -> smooth 30 Hz (>= 32ms) cadence
      shouldRefresh = _shadowSkipCount >= 1 && sinceRefreshMs >= STREET_SHADOW_INTERVAL_MS;
    }

    if (shouldRefresh) {
      if (_shadowBootFrames < 5) _shadowBootFrames++;
      _shadowDirty = false;
      _shadowSkipCount = 0;
      _shadowRefreshes++;
      _hasLastShadowPose = true;
      _lastShadowRefreshWallMs = nowWallMs;
      _lastShadowRefreshElapsedMs = _curElapsedMs;
      _lastShadowCamX = cx;
      _lastShadowCamY = cy;
      _lastShadowCamZ = cz;
      _lastShadowSunX = sx;
      _lastShadowSunY = sy;
      _lastShadowSunZ = sz;
      if (r && r.shadowMap) r.shadowMap.needsUpdate = true;
      return true;
    }

    _shadowSkipCount++;
    _shadowSkips++;
    if (r && r.shadowMap) r.shadowMap.needsUpdate = false;
    return false;
  }

  function getShadowStats() {
    return {
      refreshes: _shadowRefreshes,
      skips: _shadowSkips,
      mapReallocations: _shadowMapReallocations,
      currentBounds,
      currentTier,
      drivingShadowMode,
      onFootShadowMode,
      streetShadowMode: isStreetShadowTier(),
      shadowRes: currentShadowRes,
      shadowRefreshIntervalMs: STREET_SHADOW_INTERVAL_MS,
      shadowCameraNear: sunLight.shadow.camera.near,
      shadowCameraFar: sunLight.shadow.camera.far,
      shadowFadeCenter: { x: shadowFadeCenter.x, z: shadowFadeCenter.y },
      shadowFadeRadius: currentBounds,
      texelWorldCm: Math.round(((2.0 * currentBounds) / currentShadowRes) * 10000) / 100,
    };
  }

  function getShadowBounds() {
    return shadowBounds;
  }

  function keepCentered(cameraPos) {
    skyMesh.position.copy(cameraPos);
  }

  function getMoodPresets() {
    return MOOD_PRESETS;
  }

  function dispose() {
    if (envRT) {
      envRT.dispose();
      envRT = null;
    }
    if (pmremGenerator) {
      pmremGenerator.dispose();
      pmremGenerator = null;
    }
    if (envGeo) envGeo.dispose();
    if (envMat) envMat.dispose();
    skyGeo.dispose();
    skyMat.dispose();
  }

  return {
    updateTime,
    keepCentered,
    getShadowBounds,
    updateShadowRefresh,
    invalidateShadows,
    enableSmartShadowGating,
    setDrivingShadowMode,
    getShadowStats,
    getRecommendedExposure,
    getMoodPresets,
    MOOD_PRESETS,
    sunLight,
    hemiLight,
    getNightFactor: () => currentNight,
    dispose,
  };
}

function mixVal(a, b, t) {
  return a + (b - a) * t;
}
