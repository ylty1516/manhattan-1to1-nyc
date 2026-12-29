import * as THREE from "three";
import { createSidewalkMaterial, createSidewalkLandMaterial } from "./sidewalkMaterial.js";
import {
  createParkGroundMaterial,
  createPlazaMaterial,
  createMedianMaterial,
} from "./parkGroundMaterial.js";

/**
 * Pure-Code GTA-7 1:1 NYC Seamless Roadbed, Belgian-Block, Park-Drive & Markings PBR Material (v7)
 *
 * Exact `roads.bin` & `elevatedHighways.js` `aMeta` (`Uint8x4` normalized) v7 Bitfield Contract:
 *   - `aMeta.x` (per-vertex smooth): Emitted asphalt ribbon width (`0..32.0m`, no `floor()` step):
 *       `roadWidthM = max(vMeta.x * 32.0, 3.2)`
 *       `surfType=1` ribbons emit exact pure-asphalt curb-to-curb width (`0.88 * rawRoadW`, `u=0..1`).
 *   - `aMeta.y` (constant per-tri): `roadFlags = int(floor(vMeta.y * 255.0 + 0.5))`:
 *       * bits `0..2` (`& 7`): `lanes` (1..6 real travel lanes)
 *       * bit `3` (`8`):  `isOneWay` (one-way avenue/street/ramp)
 *       * bit `4` (`16`): `hasParking` (`surfType=1`); optional fallback `suppressLeftShoulder` (`surfType=2`)
 *       * bit `5` (`32`): `hasBikeLane` (`surfType=1`); optional fallback `suppressRightShoulder` (`surfType=2`)
 *       * bit `6` (`64`): `hasBusLane` (`surfType=1`)
 *       * bit `7` (`128`): `isBoxHatch` (`surfType=0`), `hasCrosswalk` (`surfType=1`), `suppressCenterLine` (`surfType=2`)
 *   - `aMeta.z` (constant per-tri): `surfMeta = int(floor(vMeta.z * 255.0 + 0.5))`:
 *       * bits `0..1` (`& 3`): `surfType` (`0` = Unified Apron, `1` = Trimmed Street, `2` = Expressway / Elevated)
 *       * bits `2..4` (`(surfMeta >> 2) & 7`): `paveStyle` (shared identically across `surfType=0` & `surfType=1`!):
 *           `0` = Standard Weathered NYC Asphalt
 *           `1` = Historic Belgian-Block / Granite Cobblestone (SoHo, Stone St, Tribeca, Meatpacking, Wall St, Doyers St)
 *           `2` = Scenic Park Drive / Promenade (Central Park & Riverside Park drives)
 *       * bit `5` (`32`): `suppressLeftShoulder` (elevated merge/Y-split gore or open left edge)
 *       * bit `6` (`64`): `suppressRightShoulder` (elevated merge/Y-split gore or open right edge)
 *       * bit `7` (`128`): `isPedestrian` (pedestrianized historic street / park promenade — zero traffic paint/ruts!)
 *   - `aMeta.w` (per-vertex interpolated): Continuous distance to apron/gore mouth (`0..6.0m`):
 *       `distFromEnd = vMeta.w * 6.0` (0 at shared mouth edge -> 6.0m mid-block / normal elevated deck)
 *       `vRoadUv.y` is strictly monotonic arc-length along merged chains (0 UV resets, 0 `fwidth` tears!).
 *
 * GTA-7 Photorealism & Seamlessness Upgrades (v7):
 *   - 0 Minecraft pixel-block noise: prime-rotated 3-octave smooth value noise (`0.85m`, `0.22m`, `0.045m`)
 *     with Nyquist `fwidth` rolloff for silky fine-grain NYC basalt/quartz mineral asphalt.
 *   - 100% seamless apron <-> street blending day & night: zero `surfType` albedo step, no `sin()` plaid
 *     waffle, continuous `smoothstep(0.0, 2.2, distFromEnd)` mouth feathering on wheel ruts, oil center,
 *     gutter grime, bike/bus paint & box-hatch, plus ONE unified world-space streetlamp pool grid across
 *     `surfType 0/1/2` (100% eliminates glowing night apron cutouts!).
 *   - Deleted redundant flat painted curbs & ADA strips on `surfType=1/2` (3D sidewalks & NJ barriers own curbs).
 *   - Ribbon-aligned Con Ed utility trench patches & micro-bump via unconditional screen-space UV Jacobian.
 *   - Authentic staggered weathered Belgian-block cobblestone (< 95m) & scenic Central/Riverside Park drives.
 *   - One-way lane arrows strictly restricted to `>= 2`-lane urban avenues (`roadWidthM >= 8.2m`).
 *   - Dry asphalt crack roughness >= 0.64 & world width <= 2.5cm (`AGENTS.md`); AgX-calibrated `envMapIntensity`.
 *
 * Strict GPU Safety: 0 conditional `fwidth()`/`dFdx()`/`dFdy()`, 0 unguarded `pow()`, 0 `atan()`,
 * exactly 8 live cross-chunk floats (0 D3D11 register spill), strict distance early-outs!
 */

const ROAD_SHADOW_FADE_PARS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  "return mix( 1.0, shadow, shadowIntensity );",
  `if ( uShadowFadeRadius > 1.0 ) {
    vec2 sfD = abs( vWorldPos.xz - uShadowFadeCenter );
    float sfEdgeXZ = smoothstep( max( uShadowFadeRadius - 28.0, 2.0 ), max( uShadowFadeRadius - 2.0, 4.0 ), max( sfD.x, sfD.y ) );
    float sfUvDist = max( abs( shadowCoord.x - 0.5 ), abs( shadowCoord.y - 0.5 ) ) * 2.0;
    float sfUvSpan = clamp( 28.0 / max( uShadowFadeRadius, 32.0 ), 0.05, 0.28 );
    float sfEdgeUv = smoothstep( 1.0 - sfUvSpan, 0.986, sfUvDist );
    shadow = mix( shadow, 1.0, max( sfEdgeXZ, sfEdgeUv ) );
  }
  return mix( 1.0, shadow, shadowIntensity );`
);

function createRoadUniforms() {
  return {
    uNightFactor: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(-0.52, 0.67, 0.53).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uSkyTint: { value: new THREE.Color(0x88bce8) },
    uWetness: { value: 0.0 },
    uRain: { value: 0.0 },
    uCloudCover: { value: 0.48 },
    uMistDensity: { value: 0.06 },
    uShadowFadeCenter: { value: new THREE.Vector2(0.0, 0.0) },
    uShadowFadeRadius: { value: 1250.0 },
    uStreetDetailScale: { value: 1.0 },
    uCarLightPos: { value: new THREE.Vector3(0.0, -1000.0, 0.0) },
    uCarLightDir: { value: new THREE.Vector3(0.0, 0.0, -1.0) },
    uCarLightOn: { value: 0.0 },
    uRoadCraterCount: { value: 0 },
    uRoadCraters: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  };
}

/**
 * Zero-allocation helper to push live player-car headlight cone uniforms across
 * `[roadMat, sidewalkMat, parkMat, plazaMat, medianMat]` in a single call!
 */
export function updateStreetHeadlights(materials, pos, dir, active = 0.0) {
  if (!Array.isArray(materials)) return;
  const onVal = active ? (typeof active === "number" ? active : 1.0) : 0.0;
  for (let i = 0, n = materials.length; i < n; i++) {
    const u = materials[i]?.userData?.uniforms;
    if (!u) continue;
    if (u.uCarLightOn) u.uCarLightOn.value = onVal;
    if (onVal > 0.0) {
      if (pos && u.uCarLightPos) u.uCarLightPos.value.set(pos.x, pos.y, pos.z);
      if (dir && u.uCarLightDir) u.uCarLightDir.value.set(dir.x, dir.y, dir.z);
    }
  }
}

export function createRoadMaterial() {
  const uniforms = createRoadUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 1.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  mat.customProgramCacheKey = () => "nyc-gta-road-pbr-v13";

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = uniforms.uNightFactor;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uSkyTint = uniforms.uSkyTint;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRain = uniforms.uRain;
    shader.uniforms.uCloudCover = uniforms.uCloudCover;
    shader.uniforms.uMistDensity = uniforms.uMistDensity;
    shader.uniforms.uShadowFadeCenter = uniforms.uShadowFadeCenter;
    shader.uniforms.uShadowFadeRadius = uniforms.uShadowFadeRadius;
    shader.uniforms.uStreetDetailScale = uniforms.uStreetDetailScale;
    shader.uniforms.uCarLightPos = uniforms.uCarLightPos;
    shader.uniforms.uCarLightDir = uniforms.uCarLightDir;
    shader.uniforms.uCarLightOn = uniforms.uCarLightOn;
    shader.uniforms.uRoadCraterCount = uniforms.uRoadCraterCount;
    shader.uniforms.uRoadCraters = uniforms.uRoadCraters;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aMeta;
        varying vec4 vMeta;
        varying vec2 vRoadUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vMeta = aMeta;
        vRoadUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNightFactor;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyTint;
        uniform float uWetness;
        uniform float uRain;
        uniform float uCloudCover;
        uniform float uMistDensity;
        uniform vec2 uShadowFadeCenter;
        uniform float uShadowFadeRadius;
        uniform float uStreetDetailScale;
        uniform vec3 uCarLightPos;
        uniform vec3 uCarLightDir;
        uniform float uCarLightOn;
        uniform int uRoadCraterCount;
        uniform vec4 uRoadCraters[24];
        varying vec4 vMeta;
        varying vec2 vRoadUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;

        float roadHash(vec2 id) {
          vec2 q = floor(id + 0.5);
          vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float roadSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = roadHash(i);
          float b = roadHash(i + vec2(1.0, 0.0));
          float c = roadHash(i + vec2(0.0, 1.0));
          float d = roadHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        // Smooth value noise + exact analytical XZ gradient for silky mineral grain micro-normals!
        vec3 roadSmoothNoiseGrad(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          vec2 du = 6.0 * f * (1.0 - f);
          float a = roadHash(i);
          float b = roadHash(i + vec2(1.0, 0.0));
          float c = roadHash(i + vec2(0.0, 1.0));
          float d = roadHash(i + vec2(1.0, 1.0));
          float k1 = b - a;
          float k2 = c - a;
          float k3 = a - b - c + d;
          float val = a + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
          vec2 grad = du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
          return vec3(val, grad);
        }

        float roadEvalCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
          vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
          float n = roadSmoothNoise(cp) * 0.66 + roadSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
          float c = clamp(cloudCover, 0.0, 1.0);
          float dapple = smoothstep(0.62 - c * 0.28, 0.90 - c * 0.16, n);
          return 1.0 - 0.16 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
        }

        // Exact unified C-infinity continuous world-space rain puddle field (bit-identical across
        // roads.bin, elevatedHighways, tunnels, road_markings.bin, sidewalks.bin, land.bin, plazas, medians & parks!)
        float roadEvalWetPuddle(vec2 worldXZ, float anisoFwW, float effWet) {
          if (effWet <= 0.005) return 0.0;
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 puv = worldXZ * 0.068;
          vec2 pWarp = vec2(
            roadSmoothNoise(puv * 0.62 + vec2(11.3, 27.9)),
            roadSmoothNoise((rotA * puv) * 0.62 + vec2(43.1, 17.7))
          ) - 0.5;
          vec2 puvW = puv + pWarp * 0.54;
          float pN1 = roadSmoothNoise(puvW);
          float pN2 = roadSmoothNoise((rotA * puvW) * 2.08 + vec2(31.7, 14.2));
          float pRaw = pN1 * 0.64 + pN2 * 0.36;
          float pFw = clamp(anisoFwW * 0.075, 0.055, 0.35);
          float pSharp = smoothstep(0.38 - pFw, 0.68 + pFw, pRaw);
          float pMask = mix(pSharp, 0.40, smoothstep(1.2, 4.5, anisoFwW));
          return pMask * effWet;
        }

        // Cell-edge-feathered world-space concentric raindrop ripples (ZERO square-grid clip or threshold jump!)
        vec2 roadEvalRainRippleBump(vec2 worldXZ, float t, float camDist, float maxFwW, float rainAmt, float wetPuddle) {
          if (rainAmt <= 0.05 || wetPuddle <= 0.08 || camDist >= 55.0) return vec2(0.0);
          float ripVis = (1.0 - smoothstep(22.0, 52.0, camDist))
                       * (1.0 - smoothstep(0.05, 0.20, maxFwW))
                       * clamp(rainAmt, 0.0, 1.0)
                       * smoothstep(0.08, 0.34, wetPuddle);
          if (ripVis <= 0.002) return vec2(0.0);
          vec2 rCell = floor(worldXZ * 1.45);
          vec2 rLocal = fract(worldXZ * 1.45) - 0.5;
          float rSeed = roadHash(rCell);
          float rPhase = fract(t * 1.35 + rSeed * 7.3);
          float rRad = length(rLocal);
          float rDist = rRad - rPhase * 0.36;
          float cellEnv = smoothstep(0.48, 0.26, max(abs(rLocal.x), abs(rLocal.y)));
          float ring = sin(rDist * 42.0) * exp(-rDist * rDist * 105.0) * (1.0 - rPhase) * cellEnv * ripVis;
          vec2 rNorm = (rRad > 1e-4) ? (rLocal / rRad) : vec2(0.0);
          return rNorm * ring * 0.38;
        }

        // Unified C-infinity continuous world-space 28m NYC streetlamp pool (fast 2x2 4-tap, zero seams!)
        vec4 roadEvalNightLampPool(vec2 worldXZ, float anisoFwW) {
          vec2 lampUv = worldXZ / 28.0;
          vec2 baseCell = floor(lampUv - 0.5);
          vec2 lampF = lampUv - baseCell; // strictly in [0.5, 1.5]^2
          float lampSum = 0.0;
          for (int oy = 0; oy <= 1; oy++) {
            for (int ox = 0; ox <= 1; ox++) {
              vec2 nb = vec2(float(ox), float(oy));
              float ls = roadHash(baseCell + nb + vec2(37.0, 91.0));
              vec2 lp = nb + vec2(0.26 + 0.48 * fract(ls * 17.3), 0.26 + 0.48 * fract(ls * 43.1));
              vec2 ld = lp - lampF;
              float d2 = dot(ld, ld);
              // Nearest omitted cell is >= 0.76 away (d2 >= 0.5776); smoothstep hits 0.0 before boundary -> 0 seams!
              lampSum += exp(-d2 * 11.0) * smoothstep(0.56, 0.30, d2);
            }
          }
          float rawLamp = clamp(lampSum * 0.44, 0.0, 0.65) + 0.010;
          float pool = mix(rawLamp, 0.095, smoothstep(0.18, 0.85, anisoFwW / 28.0));
          vec2 mGrid = vec2(
             worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
            -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
          );
          float lampTone = roadSmoothNoise(mGrid * 0.012);
          vec3 lampCol = mix(vec3(1.0, 0.70, 0.34), vec3(0.96, 0.85, 0.66), smoothstep(0.42, 0.76, lampTone));
          return vec4(lampCol, pool);
        }

        // Unified C-infinity continuous world-space Midnight Neon Rain reflection palette
        vec3 roadEvalMidnightNeonCol(vec2 worldXZ, float t) {
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 nUv = worldXZ * 0.038 + vec2(0.0, t * 0.014);
          float neonBand = roadSmoothNoise(nUv) * 0.64
                         + roadSmoothNoise((rotA * nUv) * 1.85 + vec2(17.3, 9.1)) * 0.36;
          vec2 mGrid = vec2(
             worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
            -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
          );
          float corridorNeon = roadSmoothNoise(mGrid * vec2(0.028, 0.016) + vec2(5.7, 21.3));
          vec2 dTs = worldXZ - vec2(-30.0, -965.0);
          float tsProx = exp(-dot(dTs, dTs) * 0.0000042);

          vec3 warmAmber = vec3(0.98, 0.70, 0.34);
          vec3 coolCyan = vec3(0.42, 0.82, 1.00);
          vec3 softMagenta = vec3(0.94, 0.28, 0.72);
          vec3 cityGlowCol = mix(warmAmber, mix(vec3(0.68, 0.84, 1.0), coolCyan, 0.38), smoothstep(0.36, 0.72, neonBand));
          cityGlowCol = mix(cityGlowCol, softMagenta, smoothstep(0.64, 0.88, corridorNeon) * 0.26);

          vec3 tsNeonCol = mix(vec3(0.96, 0.24, 0.72), vec3(0.18, 0.84, 1.0), smoothstep(0.32, 0.68, neonBand));
          return mix(cityGlowCol, tsNeonCol, tsProx * 0.82);
        }

        float roadPulseIntegral(float x, float a, float w) {
          return floor(x) * w + clamp(fract(x) - a, 0.0, w);
        }

        float roadFilteredPulse(float x, float fw, float a, float w) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float boxAvg = (roadPulseIntegral(x + h, a, w) - roadPulseIntegral(x - h, a, w)) / f;
          return mix(boxAvg, w, smoothstep(0.85, 2.0, f));
        }

        float roadFilteredInterval(float x, float fw, float lo, float hi) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float a = clamp(x + h, lo, hi);
          float b = clamp(x - h, lo, hi);
          return max(0.0, a - b) / f;
        }

        // Analytically anti-aliased straight / optional left-turn lane arrow in local meters (lx, ly)
        float roadLaneArrow(float lx, float ly, float fwX, float fwY, float addLeftTurn) {
          float shaft = roadFilteredInterval(lx, fwX, -0.13, 0.13)
                      * roadFilteredInterval(ly, fwY, -1.95, 0.68);
          float headY = roadFilteredInterval(ly, fwY, 0.60, 2.10);
          float headW = clamp((2.10 - ly) / 1.50, 0.0, 1.0) * 0.52;
          float headX = 1.0 - smoothstep(headW - fwX * 0.75, headW + fwX * 0.75, abs(lx));
          float arrow = max(shaft, headY * headX);

          if (addLeftTurn > 0.5) {
            float armY = roadFilteredInterval(ly, fwY, -0.24, 0.08);
            float armX = roadFilteredInterval(lx, fwX, -0.90, 0.0);
            float lHeadX = roadFilteredInterval(lx, fwX, -1.48, -0.78);
            float lHeadH = clamp((lx + 1.48) / 0.70, 0.0, 1.0) * 0.40;
            float lHeadY = 1.0 - smoothstep(lHeadH - fwY * 0.75, lHeadH + fwY * 0.75, abs(ly + 0.08));
            arrow = max(arrow, max(armX * armY, lHeadX * lHeadY));
          }
          return clamp(arrow, 0.0, 1.0);
        }

        // Compact NYC DOT green bike-lane directional chevron + twin-wheel bike icon in local meters
        float roadBikeSymbol(float lx, float ly, float fwX, float fwY) {
          float stem = roadFilteredInterval(lx, fwX, -0.07, 0.07)
                     * roadFilteredInterval(ly, fwY, 0.35, 1.10);
          float tipY = roadFilteredInterval(ly, fwY, 1.02, 1.72);
          float tipW = clamp((1.72 - ly) / 0.70, 0.0, 1.0) * 0.32;
          float tipX = 1.0 - smoothstep(tipW - fwX * 0.85, tipW + fwX * 0.85, abs(lx));
          float rFw = max(max(fwX, fwY) * 1.15, 0.03);
          float dFront = abs(length(vec2(lx, ly + 0.18)) - 0.24);
          float dRear  = abs(length(vec2(lx, ly + 0.92)) - 0.24);
          float wFront = 1.0 - smoothstep(0.055 - rFw * 0.5, 0.055 + rFw * 0.5, dFront);
          float wRear  = 1.0 - smoothstep(0.055 - rFw * 0.5, 0.055 + rFw * 0.5, dRear);
          float frame  = roadFilteredInterval(lx, fwX, -0.055, 0.055)
                       * roadFilteredInterval(ly, fwY, -0.92, -0.18);
          float bar    = roadFilteredInterval(lx, fwX, -0.24, 0.24)
                       * roadFilteredInterval(ly, fwY, -0.24, -0.12);
          return clamp(max(max(stem, tipY * tipX), max(max(wFront, wRear), max(frame, bar))), 0.0, 1.0);
        }

        // Physical dual-projector car headlight cone (0 ALU when uCarLightOn <= 0.005!)
        vec3 roadEvalCarHeadlights(
          vec3 worldPos,
          vec3 worldNrm,
          vec3 albedo,
          float rough,
          float wetPuddle,
          float paintMask,
          vec3 carPos,
          vec3 carDir,
          float carOn,
          float nightFactor
        ) {
          if (carOn <= 0.005) return vec3(0.0);
          float dy = worldPos.y - carPos.y;
          if (abs(dy) > 4.6) return vec3(0.0);

          vec2 fwd = carDir.xz;
          float fwdLen = length(fwd);
          fwd = (fwdLen > 1e-4) ? (fwd / fwdLen) : vec2(0.0, -1.0);
          vec2 right = vec2(-fwd.y, fwd.x);

          vec2 rel = worldPos.xz - carPos.xz;
          float distFwd = dot(rel, fwd);
          if (distFwd < -1.0 || distFwd > 56.0) return vec3(0.0);
          float distLat = dot(rel, right);
          if (abs(distLat) > 22.0) return vec3(0.0);

          float dFwdPos = max(distFwd, 0.05);
          float latL = distLat + 0.72;
          float latR = distLat - 0.72;
          float rL = sqrt(dFwdPos * dFwdPos + latL * latL);
          float rR = sqrt(dFwdPos * dFwdPos + latR * latR);
          float cosL = dFwdPos / max(rL, 0.1);
          float cosR = dFwdPos / max(rR, 0.1);

          float coneL = smoothstep(0.70, 0.94, cosL) * 0.62 + smoothstep(0.92, 0.992, cosL) * 0.78;
          float coneR = smoothstep(0.70, 0.94, cosR) * 0.62 + smoothstep(0.92, 0.992, cosR) * 0.78;
          float attL = 1.0 / (1.0 + 0.0050 * rL * rL + 0.042 * rL);
          float attR = 1.0 / (1.0 + 0.0050 * rR * rR + 0.042 * rR);
          float rangeFade = (1.0 - smoothstep(36.0, 55.0, distFwd)) * smoothstep(-0.6, 0.8, distFwd);
          float vertFade = 1.0 - smoothstep(1.8, 4.5, abs(dy));

          float beam = (coneL * attL + coneR * attR) * rangeFade * vertFade;
          if (beam <= 0.0005) return vec3(0.0);

          vec3 lDiff = vec3(carPos.x - worldPos.x, (carPos.y + 0.72) - worldPos.y, carPos.z - worldPos.z);
          vec3 toLight = lDiff / max(length(lDiff), 1e-4);
          float ndl = clamp(dot(worldNrm, toLight), 0.20, 1.0);

          vec3 vDiff = cameraPosition - worldPos;
          vec3 viewDir = vDiff / max(length(vDiff), 1e-4);
          vec3 hSum = toLight + viewDir;
          vec3 halfV = hSum / max(length(hSum), 1e-4);
          float clRough = clamp(rough, 0.05, 1.0);
          float specExp = mix(54.0, 7.0, clRough);
          float spec = pow(max(dot(worldNrm, halfV), 1e-5), specExp) * mix(0.85, 0.08, clRough);
          float retroPaint = 1.0 + paintMask * 0.95;
          float wetBoost = 1.0 + wetPuddle * 1.65;

          float todGain = mix(0.32, 1.45, smoothstep(0.04, 0.55, nightFactor)) * clamp(carOn, 0.0, 2.0);
          return vec3(1.0, 0.94, 0.80) * beam * todGain * (albedo * (2.7 * ndl * retroPaint) + vec3(spec * 0.95 * wetBoost));
        }`
      )
      .replace("#include <shadowmap_pars_fragment>", ROAD_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // =========================================================================
        // UNCONDITIONAL SCREEN-SPACE DERIVATIVES (0 conditional fwidth/dFdx/dFdy!)
        // =========================================================================
        vec2 roadUvFw = min(fwidth(vRoadUv), vec2(20.0));
        vec2 worldFw = min(fwidth(vWorldPos.xz), vec2(20.0));
        float maxFwWorld = max(worldFw.x, worldFw.y);
        float anisoFwWorld = sqrt(max(min(worldFw.x, worldFw.y), 0.001) * maxFwWorld);
        float distFromEnd = vMeta.w * 6.0;
        float fwMouth = max(min(fwidth(distFromEnd), 10.0) * 1.15, 0.018);

        // Exact ribbon world-space basis from screen-space UV Jacobian (unconditional!)
        vec3 dPosDx = dFdx(vWorldPos);
        vec3 dPosDy = dFdy(vWorldPos);
        vec2 dUvDx = dFdx(vRoadUv);
        vec2 dUvDy = dFdy(vRoadUv);
        float uvDet = dUvDx.x * dUvDy.y - dUvDx.y * dUvDy.x;
        float detSign = (uvDet >= 0.0) ? 1.0 : -1.0;
        vec2 rawRibR = (dPosDx.xz * dUvDy.y - dPosDy.xz * dUvDx.y) * detSign;
        vec2 rawRibF = (dPosDy.xz * dUvDx.x - dPosDx.xz * dUvDy.x) * detSign;
        float ribRLen = length(rawRibR);
        float ribFLen = length(rawRibF);
        bool hasRibbonBasis = (abs(uvDet) > 1e-8) && (ribRLen > 1e-6) && (ribFLen > 1e-6);
        vec2 ribRightXZ = hasRibbonBasis ? (rawRibR / ribRLen) : vec2(0.8755, 0.4833);
        vec2 ribFwdXZ   = hasRibbonBasis ? (rawRibF / ribFLen) : vec2(-0.4833, 0.8755);

        float roadCamDist = length(cameraPosition - vWorldPos);
        vec3 nW = normalize(vWorldNrm);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        // 3D sunken road crater cutouts & scorch rim (vertical band preserves elevated viaducts overhead!)
        float craterScorch = 0.0;
        if (uRoadCraterCount > 0) {
          for (int ci = 0; ci < 24; ci++) {
            if (ci >= uRoadCraterCount) break;
            vec4 rc = uRoadCraters[ci];
            if (rc.w <= 0.1 || abs(vWorldPos.y - rc.y) > 3.5) continue;
            vec2 rOff = vWorldPos.xz - rc.xz;
            float rD2 = dot(rOff, rOff);
            float cutR = rc.w * 0.85;
            if (rD2 < cutR * cutR) discard;
            float outerR = rc.w * 1.55;
            if (rD2 < outerR * outerR) {
              float rd = sqrt(rD2);
              craterScorch = max(craterScorch, 1.0 - smoothstep(cutR, outerR, rd));
            }
          }
        }

        // =========================================================================
        // EXACT Uint8x4 v7 BITFIELD DECODING (#298 Contract)
        // =========================================================================
        float roadWidthM = max(vMeta.x * 32.0, 3.2);
        int roadFlags = int(floor(vMeta.y * 255.0 + 0.5));
        int lanes = max(1, roadFlags & 7);
        bool isOneWay = ((roadFlags >> 3) & 1) == 1;
        bool hasParking = ((roadFlags >> 4) & 1) == 1;
        bool hasBikeLane = ((roadFlags >> 5) & 1) == 1;
        bool hasBusLane = ((roadFlags >> 6) & 1) == 1;
        bool flagBit7 = ((roadFlags >> 7) & 1) == 1;

        int surfMeta = int(floor(vMeta.z * 255.0 + 0.5));
        int surfType = surfMeta & 3;
        int paveStyle = (surfMeta >> 2) & 7;
        bool suppressLeftEdge = (((surfMeta >> 5) & 1) == 1) || ((surfType == 2) && hasParking);
        bool suppressRightEdge = (((surfMeta >> 6) & 1) == 1) || ((surfType == 2) && hasBikeLane);
        bool isPedestrian = ((surfMeta >> 7) & 1) == 1;

        bool isBoxHatch = (surfType == 0) && flagBit7 && (paveStyle == 0);
        bool hasCrosswalk = (surfType == 1) && flagBit7 && (paveStyle != 2) && !isPedestrian;
        bool suppressCenterLine = (surfType == 2) && flagBit7;
        bool isBelgianBlock = (paveStyle == 1);
        bool isParkDrive = (paveStyle == 2);

        // True +28.9-deg Manhattan grid coordinates (East crosstown = +0.8755,+0.4833; South ave = -0.4833,+0.8755)
        vec2 mGridW = vec2(
           vWorldPos.x * 0.8755 + vWorldPos.z * 0.4833,
          -vWorldPos.x * 0.4833 + vWorldPos.z * 0.8755
        );
        // Prime-rotated orthonormal bases for isotropic 3-octave mineral aggregate noise (0 pixel blocks!)
        mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
        mat2 rotB = mat2(0.28, -0.96, 0.96, 0.28);

        // Lean cross-chunk state (EXACTLY 8 floats live past color_fragment -> 0 D3D11 register spill!)
        float roadAsphaltRough = 0.86;
        float roadMetal = 0.04;
        vec3 roadBumpW = vec3(0.0);
        vec3 roadEmissive = vec3(0.0);

        // =========================================================================
        // 1. UNIFIED SEAMLESS BASE PAVING (IDENTICAL ACROSS surfType 0, 1, 2!)
        //    ZERO surfType albedo step, ZERO Minecraft floor() pixel noise!
        // =========================================================================
        vec3 baseCol = isBelgianBlock
          ? vec3(0.104, 0.101, 0.098)
          : (isParkDrive ? vec3(0.066, 0.070, 0.075) : vec3(0.075, 0.078, 0.083));

        // Macro resurfacing & sun-bleached aggregate tonal patches (continuous world-space!)
        float macroPave = roadSmoothNoise(vWorldPos.xz * 0.048) * 0.58
                        + roadSmoothNoise((rotA * vWorldPos.xz) * 0.18 + vec2(19.3, 7.1)) * 0.42;
        baseCol *= mix(0.87, 1.14, macroPave);

        // Continuous mouth feathering (0.0 at shared apron mouth -> 1.0 at 2.2m inward!)
        float mouthFeather = smoothstep(0.0, 2.2, distFromEnd);

        // Silky Prime-Rotated 3-Octave Smooth Mineral Aggregate (0.85m / 0.22m / 0.045m) w/ Nyquist rolloff!
        float aggregateVal = 0.5;
        float utilityPatchMask = 0.0;
        float tarCrackMask = 0.0;
        float cobbleMortarMask = 0.0;
        float cobbleCrownMask = 0.0;
        vec2 worldBumpXZ = vec2(0.0);

        if (roadCamDist < 170.0 * uStreetDetailScale) {
          float vis1 = (1.0 - smoothstep(95.0, 165.0, roadCamDist))
                     * (1.0 - smoothstep(0.20, 0.62, anisoFwWorld * 1.176));
          if (vis1 > 0.005) {
            float g1 = roadSmoothNoise(vWorldPos.xz * 1.176); // 0.85m smooth asphalt mottling
            aggregateVal = mix(0.5, g1, vis1 * 0.62);

            float vis2 = (1.0 - smoothstep(55.0, 115.0, roadCamDist))
                       * (1.0 - smoothstep(0.20, 0.62, anisoFwWorld * 4.545));
            if (vis2 > 0.005) {
              vec3 g2 = roadSmoothNoiseGrad((rotA * vWorldPos.xz) * 4.545 + vec2(13.7, 29.3)); // 0.22m aggregate
              aggregateVal = mix(aggregateVal, g1 * 0.42 + g2.x * 0.58, vis2 * 0.78);
              // Rotate analytical gradient back from rotA into world XZ
              vec2 g2World = vec2(0.80 * g2.y + 0.60 * g2.z, -0.60 * g2.y + 0.80 * g2.z);
              worldBumpXZ += g2World * vis2 * 0.095;

              float vis3 = (1.0 - smoothstep(20.0, 52.0, roadCamDist))
                         * (1.0 - smoothstep(0.18, 0.56, anisoFwWorld * 22.222));
              if (vis3 > 0.005) {
                vec3 g3 = roadSmoothNoiseGrad((rotB * vWorldPos.xz) * 22.222 + vec2(41.9, 17.1)); // 0.045m fine stone
                aggregateVal = mix(aggregateVal, g1 * 0.22 + g2.x * 0.34 + g3.x * 0.44, vis3 * 0.72);
                vec2 g3World = vec2(0.28 * g3.y + 0.96 * g3.z, -0.96 * g3.y + 0.28 * g3.z);
                worldBumpXZ += g3World * vis3 * 0.14;
                float quartzGlint = smoothstep(0.76, 0.95, g3.x);
                if (!isBelgianBlock) {
                  baseCol *= mix(1.0, 1.24, quartzGlint * vis3 * 0.38);
                }
              }
            }

            if (!isBelgianBlock) {
              baseCol *= mix(0.88, 1.13, aggregateVal);
            }
          }

          // =========================================================================
          // 1B. HISTORIC BELGIAN-BLOCK / GRANITE COBBLESTONE PAVING (Macro -> 140m + Fine -> 95m)
          //     Two-octave weathered granite cobbles: macro 46x27cm stone-course weave visible
          //     cleanly out to 85-135m oblique/aerial + crisp 23x13.5cm domed cobbles up close!
          // =========================================================================
          if (isBelgianBlock && roadCamDist < 148.0) {
            bool useRibbonCobble = (surfType == 1) && hasRibbonBasis;
            vec2 cobbleBaseM = useRibbonCobble
              ? vec2(vRoadUv.x * roadWidthM, vRoadUv.y)
              : mGridW;

            // Macro Belgian-block granite stone-course octave (stays crisp & woven at 38-90m oblique!)
            float macroCobFwU = max((anisoFwWorld / 0.46) * 1.10, 0.012);
            float macroCobFwV = max((anisoFwWorld / 0.27) * 1.10, 0.015);
            float macroCobVis = (1.0 - smoothstep(85.0, 145.0, roadCamDist))
                              * (1.0 - smoothstep(0.32, 0.90, macroCobFwV));
            if (macroCobVis > 0.005) {
              vec2 mc = vec2(cobbleBaseM.x / 0.46, cobbleBaseM.y / 0.27);
              float mRow = floor(mc.y);
              float mCol = floor(mc.x + mod(mRow, 2.0) * 0.5);
              float mSeed1 = roadHash(vec2(mCol, mRow));
              float mSeed2 = roadHash(vec2(mCol * 1.3 + 7.1, mRow * 1.9 + 13.7));
              float mRowGroove = roadFilteredPulse(mc.y, macroCobFwV, 0.0, 0.16);
              float mColGroove = roadFilteredPulse(mc.x + mod(mRow, 2.0) * 0.5, macroCobFwU, 0.0, 0.12);
              float mGroove = clamp(max(mRowGroove, mColGroove * 0.80), 0.0, 1.0);
              float mGrain = roadSmoothNoise(cobbleBaseM * 1.35 + vec2(5.2, 19.7));

              vec3 mgDark = vec3(0.068, 0.071, 0.079);
              vec3 mgCool = vec3(0.114, 0.118, 0.126);
              vec3 mgWarm = vec3(0.146, 0.128, 0.110);
              vec3 mStone = mix(mix(mgDark, mgCool, mSeed1), mgWarm, smoothstep(0.48, 0.90, mSeed2) * 0.68);
              mStone *= mix(0.86, 1.14, mGrain);
              vec3 mCobCol = mix(mStone, vec3(0.030, 0.030, 0.032), mGroove * 0.72);
              if (isPedestrian) mCobCol *= mix(0.95, 1.06, macroPave);
              baseCol = mix(baseCol, mCobCol, macroCobVis * 0.92);
              cobbleMortarMask = max(cobbleMortarMask, mGroove * macroCobVis * 0.55);
              cobbleCrownMask = max(cobbleCrownMask, (1.0 - mGroove) * 0.55 * macroCobVis);
            }

            // Fine staggered 23cm x 13.5cm individual Belgian-block cobbles & domed specular crowns (< 105m)
            float cobbleFwU = max((anisoFwWorld / 0.23) * 1.15, 0.014);
            float cobbleFwV = max((anisoFwWorld / 0.135) * 1.15, 0.018);
            float cobbleVis = (1.0 - smoothstep(52.0, 105.0, roadCamDist))
                            * (1.0 - smoothstep(0.28, 0.78, cobbleFwV));
            if (cobbleVis > 0.005) {
              vec2 cCoord = vec2(cobbleBaseM.x / 0.23, cobbleBaseM.y / 0.135);
              float rowIdx = floor(cCoord.y);
              float rowFrac = fract(cCoord.y);
              float rowStagger = mod(rowIdx, 2.0) * 0.5 + (roadHash(vec2(rowIdx, 19.3)) - 0.5) * 0.18;
              float colPos = cCoord.x + rowStagger;
              float colIdx = floor(colPos);
              float colFrac = fract(colPos);

              float blkSeed = roadHash(vec2(colIdx, rowIdx));
              float blkSeed2 = roadHash(vec2(colIdx * 1.7 + 11.3, rowIdx * 2.3 + 5.7));

              float edgeX = min(colFrac, 1.0 - colFrac);
              float edgeY = min(rowFrac, 1.0 - rowFrac);
              float mX = 1.0 - smoothstep(0.055, 0.115 + cobbleFwU * 0.45, edgeX);
              float mY = 1.0 - smoothstep(0.075, 0.145 + cobbleFwV * 0.45, edgeY);
              float mortar = clamp(max(mX, mY), 0.0, 1.0);

              vec2 domeSlope = vec2(colFrac - 0.5, rowFrac - 0.5) * (1.0 - mortar) * 2.0;
              float domeCrown = clamp(1.0 - dot(domeSlope * 0.62, domeSlope * 0.62), 0.36, 1.0);

              vec3 gDark = vec3(0.072, 0.075, 0.082);
              vec3 gCool = vec3(0.118, 0.121, 0.128);
              vec3 gWarm = vec3(0.152, 0.134, 0.116);
              vec3 stoneCol = mix(mix(gDark, gCool, blkSeed), gWarm, smoothstep(0.54, 0.92, blkSeed2) * 0.72);
              stoneCol *= mix(0.88, 1.12, aggregateVal) * (0.76 + 0.32 * domeCrown);
              vec3 mortarCol = vec3(0.026, 0.025, 0.024);
              vec3 cobbleCol = mix(stoneCol, mortarCol, mortar);

              // Subtle worn-stone footpath sheen on center of pedestrian historic alleys
              if (isPedestrian) {
                cobbleCol *= mix(0.95, 1.06, macroPave);
              }
              baseCol = mix(baseCol, cobbleCol, cobbleVis);
              cobbleMortarMask = mix(cobbleMortarMask, mortar, cobbleVis);
              cobbleCrownMask = mix(cobbleCrownMask, (1.0 - mortar) * domeCrown, cobbleVis);

              vec2 cBump = domeSlope * 0.42 * cobbleVis;
              if (useRibbonCobble) {
                worldBumpXZ += ribRightXZ * cBump.x + ribFwdXZ * cBump.y;
              } else {
                worldBumpXZ += vec2(0.8755, 0.4833) * cBump.x + vec2(-0.4833, 0.8755) * cBump.y;
              }
            }
          }

          // =========================================================================
          // 1C. RIBBON-ALIGNED CON ED UTILITY PATCHES & SHORT STRESS FRACTURES
          //     Strictly asphalt only (skipped on Belgian-block & scenic park drives!)
          //     Crack dry roughness >= 0.64, world width <= 2.5cm (AGENTS.md)!
          // =========================================================================
          float microVis = (1.0 - smoothstep(88.0, 155.0, roadCamDist))
                         * (1.0 - smoothstep(0.10, 0.42, anisoFwWorld));
          if (microVis > 0.005 && paveStyle == 0 && !isPedestrian) {
            // Ribbon-aligned Con Ed saw-cut patches on streets/expressways (feathered smoothly away from ALL mesh/mouth seams!)
            bool ribbonPatch = (surfType != 0) && hasRibbonBasis;
            vec2 patchCoord = ribbonPatch
              ? vec2(vRoadUv.x * roadWidthM, vRoadUv.y)
              : mGridW;
            // Smoothly feather Con Ed utility patches away from ALL tunnel mouths, apron edges & ramp seams across surfType 0/1/2!
            float patchMaskGate = smoothstep(0.8, 3.2, distFromEnd);
            if (patchMaskGate > 0.01) {
              vec2 uCell = floor(patchCoord / 14.0);
              vec2 uLocal = fract(patchCoord / 14.0) * 14.0;
              // World-center of this exact 14m ribbon cell -> unique per street with ZERO world-grid slicing!
              vec2 cellCenterXZ = vWorldPos.xz
                - ribRightXZ * (uLocal.x - min(roadWidthM * 0.5, 7.0))
                - ribFwdXZ * (uLocal.y - 7.0);
              vec2 cellId = ribbonPatch ? floor(cellCenterXZ / 14.0 + 0.5) : uCell;
              float uSeed = roadHash(cellId + vec2(11.0, 59.0));
              if (uSeed > 0.68) {
                vec2 pCtr = vec2(
                  ribbonPatch ? clamp(roadWidthM * (0.25 + 0.50 * fract(uSeed * 17.3)), 1.6, max(roadWidthM - 1.6, 1.6))
                              : (3.0 + 8.0 * fract(uSeed * 17.3)),
                  3.0 + 8.0 * fract(uSeed * 31.1)
                );
                vec2 pHalf = vec2(
                  min(1.0 + 0.9 * fract(uSeed * 43.7), max(roadWidthM * 0.28, 0.8)),
                  1.4 + 1.8 * fract(uSeed * 67.3)
                );
                vec2 pd = abs(uLocal - pCtr) - pHalf;
                float pDist = max(pd.x, pd.y);
                float pFw = max(anisoFwWorld * 1.15, 0.045);
                float inPatch = (1.0 - smoothstep(-pFw, pFw, pDist)) * microVis * patchMaskGate;
                float seamAa = clamp(anisoFwWorld * 0.85, 0.006, 0.016);
                float seamFade = (1.0 - smoothstep(0.030, 0.110, anisoFwWorld))
                               * (1.0 - smoothstep(38.0, 88.0, roadCamDist));
                float seamBorder = (1.0 - smoothstep(0.010, 0.010 + seamAa, abs(pDist))) * seamFade * patchMaskGate;
                utilityPatchMask = inPatch;
                tarCrackMask = max(tarCrackMask, seamBorder * 0.78);
                baseCol *= mix(1.0, 0.76, inPatch * 0.72);

                vec2 pSign = sign(uLocal - pCtr);
                vec2 edgeLocal = (pd.x > pd.y ? vec2(pSign.x, 0.0) : vec2(0.0, pSign.y)) * (seamBorder * 0.18);
                if (ribbonPatch) {
                  worldBumpXZ += ribRightXZ * edgeLocal.x + ribFwdXZ * edgeLocal.y;
                } else {
                  worldBumpXZ += vec2(0.8755, 0.4833) * edgeLocal.x + vec2(-0.4833, 0.8755) * edgeLocal.y;
                }
              }
            }

            // Sparse, short discontinuous asphalt stress fractures (strictly <= 2.2cm total width!)
            if (roadCamDist < 72.0 && anisoFwWorld < 0.085) {
              float crackFade = (1.0 - smoothstep(26.0, 68.0, roadCamDist))
                              * (1.0 - smoothstep(0.022, 0.078, anisoFwWorld));
              if (crackFade > 0.005) {
                vec2 cCell = floor(mGridW / 6.5);
                vec2 cLocal = fract(mGridW / 6.5) * 6.5;
                float cSeed = roadHash(cCell + vec2(83.0, 29.0));
                if (cSeed > 0.64) {
                  bool isTrans = fract(cSeed * 13.7) > 0.52;
                  float along = isTrans ? cLocal.x : cLocal.y;
                  float across = isTrans ? cLocal.y : cLocal.x;
                  float ctrAlong = 2.0 + 2.5 * fract(cSeed * 23.3);
                  float ctrAcross = 1.6 + 3.3 * fract(cSeed * 41.9);
                  float halfLen = 0.75 + 1.10 * fract(cSeed * 59.1);
                  float tilt = (fract(cSeed * 71.3) - 0.5) * 0.36;
                  float dAlong = along - ctrAlong;
                  float jag = (roadSmoothNoise(vec2(along * 1.15, cSeed * 37.0)) - 0.5) * 0.32
                            + (roadSmoothNoise(vec2(along * 3.10, cSeed * 91.0)) - 0.5) * 0.10;
                  float perpM = abs(across - (ctrAcross + dAlong * tilt + jag));
                  float tipTaper = 1.0 - smoothstep(halfLen * 0.68, halfLen, abs(dAlong));
                  // Strictly clamped <= 1.05cm half-width (~2.1cm total width <= 2.5cm AGENTS.md!)
                  float cAa = clamp(maxFwWorld * 0.65, 0.003, 0.011);
                  float cHalfW = 0.010 * (0.55 + 0.45 * tipTaper);
                  float mainFrac = (1.0 - smoothstep(cHalfW, cHalfW + cAa, perpM)) * tipTaper;

                  float branchFrac = 0.0;
                  if (fract(cSeed * 97.7) > 0.60) {
                    float bSign = (fract(cSeed * 113.1) > 0.5) ? 1.0 : -1.0;
                    float bAlong = dAlong - (fract(cSeed * 67.3) - 0.5) * 0.65;
                    float bAcross = (across - (ctrAcross + dAlong * tilt + jag)) * bSign;
                    float bJag = (roadSmoothNoise(vec2(bAcross * 2.4, cSeed * 53.0)) - 0.5) * 0.11;
                    float bPerp = abs(bAlong - bAcross * 0.85 - bJag);
                    float bSpan = smoothstep(-0.02, 0.06, bAcross) * (1.0 - smoothstep(0.42, 0.82, bAcross));
                    branchFrac = (1.0 - smoothstep(0.0075, 0.0075 + cAa, bPerp)) * bSpan * 0.80;
                  }

                  float shortCrack = clamp(max(mainFrac, branchFrac), 0.0, 1.0) * crackFade * 0.82;
                  tarCrackMask = max(tarCrackMask, shortCrack);
                }
              }
            }
            baseCol = mix(baseCol, vec3(0.022, 0.023, 0.026), tarCrackMask * 0.74);
          }
        }

        vec3 roadCol = baseCol;
        float gutterMask = 0.0;
        float wheelTrack = 0.0;
        float oilCenter = 0.0;
        float castIronMask = 0.0;
        float anyPaint = 0.0;
        float paintDistFade = 1.0 - smoothstep(1.3, 4.2, anisoFwWorld);

        // Unified continuous world-space ambient tire-wear field shared identically across
        // surfType=0 (roads.bin), surfType=1 (tunnelsAndPortals.js ramps) & surfType=2 (elevatedHighways/bridges)!
        // At distFromEnd == 0 (every mesh/tunnel/viaduct mouth seam), ALL surfTypes evaluate to the
        // EXACT same baseWorldWear, albedo, roughness & wetness -> pixel-indistinguishable seams!
        float baseWorldWear = 0.0;
        if (!isPedestrian && !isBelgianBlock) {
          float wearLo = roadSmoothNoise(vWorldPos.xz * 0.075) * 0.62
                       + roadSmoothNoise((rotA * vWorldPos.xz) * 0.16 + vec2(7.3, 19.1)) * 0.38;
          float apronWear = smoothstep(0.32, 0.78, wearLo) * (1.0 - smoothstep(0.45, 2.4, anisoFwWorld));
          baseWorldWear = apronWear * 0.62 * (isParkDrive ? 0.32 : 1.0);
        }

        // Authentic weathered NYC DOT traffic paint colors (AgX-calibrated linear RGB)
        vec3 yellowPaint = vec3(0.78, 0.47, 0.045);
        vec3 whitePaint  = vec3(0.74, 0.75, 0.73);

        if (surfType == 0) {
          // =========================================================================
          // UNIFIED PLANIMETRIC ROADBED & APRONS (surfType == 0)
          // Continuous world-space wear (ZERO mouth step!), box-hatching & manholes!
          // =========================================================================
          if (!isPedestrian && !isBelgianBlock) {
            wheelTrack = baseWorldWear;
            roadCol *= mix(1.0, 0.86, wheelTrack * 0.56);
          }

          // NYC Yellow Hatched "DON'T BLOCK THE BOX" Midtown Intersection Grid (feathered inward from mouths!)
          if (isBoxHatch) {
            float hatchP = 2.35;
            float hFw = max(maxFwWorld * 1.414 / hatchP * 1.15, 0.004);
            float hA = roadFilteredPulse((mGridW.x + mGridW.y) / hatchP, hFw, 0.0, 0.088);
            float hB = roadFilteredPulse((mGridW.x - mGridW.y) / hatchP, hFw, 0.0, 0.088);
            float boxInnerFeather = smoothstep(0.30, 1.80, distFromEnd);
            float hatchWear = mix(0.86, 0.56, wheelTrack * 0.75) * mix(0.90, 1.05, aggregateVal);
            float boxHatchMask = clamp(hA + hB, 0.0, 1.0) * paintDistFade * hatchWear * boxInnerFeather;
            roadCol = mix(roadCol, yellowPaint * mix(0.90, 1.04, aggregateVal), boxHatchMask * 0.84);
            anyPaint = max(anyPaint, boxHatchMask * 0.85);
          }

          // Cast-iron Con Ed / DEP circular NYC manhole covers inside intersections (< 110m strict gate!)
          if (roadCamDist < 110.0 * uStreetDetailScale && !isParkDrive) {
            float mhVis = (1.0 - smoothstep(70.0, 108.0, roadCamDist))
                        * (1.0 - smoothstep(0.10, 0.42, anisoFwWorld))
                        * smoothstep(0.45, 1.60, distFromEnd);
            if (mhVis > 0.005) {
              vec2 mhGrid = vWorldPos.xz / 15.5;
              vec2 mhCell = floor(mhGrid);
              float mhSeed = roadHash(mhCell + vec2(41.0, 73.0));
              if (mhSeed > 0.48) {
                vec2 mhCenter = vec2(0.25 + 0.50 * fract(mhSeed * 17.3), 0.25 + 0.50 * fract(mhSeed * 31.7));
                vec2 mhDelta = (fract(mhGrid) - mhCenter) * 15.5;
                float mhDist = length(mhDelta);
                float mhFw = max(maxFwWorld * 1.2, 0.018);
                float mhDisc = (1.0 - smoothstep(0.42 - mhFw, 0.42 + mhFw, mhDist)) * mhVis;
                float mhRim = smoothstep(0.34 - mhFw, 0.34 + mhFw, mhDist)
                            * (1.0 - smoothstep(0.45 - mhFw, 0.45 + mhFw, mhDist)) * mhVis;
                if ((mhDisc + mhRim) > 0.005) {
                  float wafVis = (1.0 - smoothstep(24.0, 54.0, roadCamDist)) * mhVis;
                  float wafFw = max((maxFwWorld / 0.11) * 1.15, 0.02);
                  float waffle = clamp(
                    roadFilteredPulse(mhDelta.x / 0.11, wafFw, 0.0, 0.28)
                    + roadFilteredPulse(mhDelta.y / 0.11, wafFw, 0.0, 0.28),
                    0.0, 1.0
                  ) * wafVis;
                  vec3 rustTint = mix(vec3(0.032, 0.034, 0.038), vec3(0.056, 0.044, 0.036), fract(mhSeed * 19.7));
                  vec3 ironCol = mix(rustTint, vec3(0.118, 0.122, 0.128), clamp(mhRim * 0.90 + waffle * 0.42, 0.0, 1.0));
                  roadCol = mix(roadCol, ironCol, clamp(mhDisc + mhRim, 0.0, 1.0));
                  castIronMask = max(castIronMask, clamp(mhDisc + mhRim * 0.8, 0.0, 1.0));
                  worldBumpXZ += (mhDelta / max(mhDist, 0.02)) * mhRim * 0.46;
                }
              }
            }
          }
        } else {
          // =========================================================================
          // PURE-ASPHALT STREET RIBBON (surfType == 1) & EXPRESSWAY (surfType == 2)
          // u in [0..1] is 100% curb-to-curb roadbed (ZERO flat painted road curbs!).
          // vRoadUv.y is strictly monotonic arc-length; distFromEnd = vMeta.w * 6.0!
          // =========================================================================
          bool isExpressway = (surfType == 2);
          float roadU = vRoadUv.x;
          float vM = vRoadUv.y;
          float xMeters = roadU * roadWidthM;
          float xCenter = (roadU - 0.5) * roadWidthM;

          float fwU = max(roadUvFw.x * 1.15, 0.0008);
          float fwX = max(roadUvFw.x * roadWidthM * 1.15, 0.018);
          float fwV = max(roadUvFw.y * 1.15, 0.018);
          float anisoSegFw = sqrt(max(min(fwX, fwV), 0.001) * max(fwX, fwV));
          float segPaintFade = 1.0 - smoothstep(1.3, 4.2, anisoSegFw);

          float microFade = (1.0 - smoothstep(115.0, 190.0, roadCamDist))
                          * (1.0 - smoothstep(0.14, 0.48, anisoSegFw));
          float hwFade = (roadCamDist < 110.0)
            ? ((1.0 - smoothstep(70.0, 108.0, roadCamDist)) * (1.0 - smoothstep(0.10, 0.42, anisoSegFw)))
            : 0.0;

          // 1. Curb-Edge Gutter Contact Shadow & Dust Grime (respects open gore edges & feathers smoothly at mouths!)
          float distCurbL = suppressLeftEdge ? 100.0 : xMeters;
          float distCurbR = suppressRightEdge ? 100.0 : (roadWidthM - xMeters);
          float distCurb = min(distCurbL, distCurbR);

          float gutterChannel = (1.0 - smoothstep(0.0, 0.30, max(distCurb, 0.0))) * mouthFeather;
          float edgeGrime = (1.0 - smoothstep(0.14, 0.90, max(distCurb, 0.0))) * mouthFeather;
          float gritNoise = roadSmoothNoise(vec2(vM * 0.45, xMeters * 2.2));
          float gritStrength = isParkDrive ? 0.55 : (isPedestrian ? 0.50 : 1.0);
          gutterMask = clamp(gutterChannel + edgeGrime * 0.45, 0.0, 1.0) * gritStrength;

          vec3 gritCol = mix(roadCol * 0.62, vec3(0.110, 0.108, 0.100), 0.26 * gritNoise);
          roadCol = mix(roadCol, gritCol, edgeGrime * 0.42 * gritStrength);
          roadCol = mix(roadCol, roadCol * 0.62, gutterChannel * 0.66 * gritStrength);

          // 2. Active Lane Layout (pure curb-to-curb asphalt u in [0..1] per #298 contract!)
          bool allowUrbanPaint = !isPedestrian && !isParkDrive && !isBelgianBlock;
          bool activeBike = (!isExpressway && allowUrbanPaint && hasBikeLane && roadWidthM >= 7.2);
          bool activeBus = (!isExpressway && allowUrbanPaint && hasBusLane && roadWidthM >= 7.9);
          bool hasLeftPark = (!isExpressway && allowUrbanPaint && hasParking && !activeBike && roadWidthM >= 9.6);
          bool hasRightPark = (!isExpressway && allowUrbanPaint && hasParking && !activeBus && roadWidthM >= 7.6);

          float parkSpanU = min(2.25 / roadWidthM, 0.175);
          float uParkL = parkSpanU;
          float uParkR = 1.0 - parkSpanU;
          float uTrafficL = activeBike ? 0.188 : (hasLeftPark ? uParkL : clamp(0.24 / roadWidthM, 0.015, 0.045));
          float uTrafficR = activeBus ? 0.796 : (hasRightPark ? uParkR : (1.0 - clamp(0.24 / roadWidthM, 0.015, 0.045)));
          float travelW = max((uTrafficR - uTrafficL) * roadWidthM, 2.6);
          int effLanes = max(1, min(lanes, int(floor(travelW / 2.25 + 0.35))));

          // Per-lane twin polished tire-wear wheel tracks + subtle oil center strip (feathered smoothly via mouthFeather!)
          float laneStepU = (uTrafficR - uTrafficL) / float(effLanes);
          float lanePosRaw = (roadU - uTrafficL) / max(laneStepU, 0.01);
          float inTravelBand = step(0.0, lanePosRaw) * step(lanePosRaw, float(effLanes));
          float laneFrac = fract(lanePosRaw);
          float trackFade = 1.0 - smoothstep(0.45, 2.5, fwX);

          if (!isPedestrian && !isBelgianBlock) {
            float rutL = abs(laneFrac - 0.24);
            float rutR = abs(laneFrac - 0.76);
            float rutD = min(rutL, rutR);
            float trackMod = 0.78 + 0.22 * roadSmoothNoise(vec2(vM * 0.08, lanePosRaw * 1.7));
            float trackGain = isParkDrive ? 0.36 : 1.0;
            float ribbonTrack = exp(-rutD * rutD * 44.0) * inTravelBand * trackMod * trackFade * trackGain;
            // Smoothly morph from exact world-space baseWorldWear at distFromEnd=0 -> lane tire tracks inward!
            wheelTrack = mix(baseWorldWear, ribbonTrack, mouthFeather);

            if (!isParkDrive) {
              float oilD = laneFrac - 0.50;
              oilCenter = exp(-oilD * oilD * 58.0) * inTravelBand
                        * (0.45 + 0.55 * roadSmoothNoise(vec2(vM * 0.22, floor(lanePosRaw) * 7.3)))
                        * trackFade * mouthFeather;
            }
            roadCol *= mix(1.0, 0.86, wheelTrack * 0.56);
            roadCol *= mix(1.0, 0.86, oilCenter * 0.40);
          }

          // 3. Seamless Crosswalk Mouth Zone via continuous distFromEnd = vMeta.w * 6.0 (0 UV jumps!)
          float crosswalkMask = 0.0;
          float stopBarMask = 0.0;
          float midSegClear = hasCrosswalk ? smoothstep(5.05, 5.48, distFromEnd) : mouthFeather;
          float lanePaintClear = hasCrosswalk ? smoothstep(3.92, 4.35, distFromEnd) : mouthFeather;

          float paintAbrasion = mix(1.0, 0.74, wheelTrack * 0.85)
                              * mix(0.88, 1.02, roadSmoothNoise(vWorldPos.xz * 0.85));

          if (!isExpressway && hasCrosswalk && distFromEnd < 5.95) {
            float cwEdgeClip = roadFilteredInterval(roadU, fwU, 0.015, 0.985);
            float inCrosswalkBand = roadFilteredInterval(distFromEnd, fwMouth, 0.45, 3.85);
            float zebraBars = roadFilteredPulse(xMeters / 1.24, fwX / 1.24, 0.24, 0.52);
            float cobbleFade = isBelgianBlock ? 0.65 : 1.0;
            crosswalkMask = inCrosswalkBand * zebraBars * cwEdgeClip * segPaintFade * paintAbrasion * cobbleFade;

            float stopBarBand = roadFilteredInterval(distFromEnd, fwMouth, 4.42, 5.05);
            stopBarMask = stopBarBand * cwEdgeClip * segPaintFade * mix(1.0, 0.82, wheelTrack * 0.65) * cobbleFade;
          }

          // 4. Official NYC DOT Green Protected Bike Lane (u in [0.005, 0.145] + diagonal buffer [0.145, 0.185])
          float bikeWhiteMask = 0.0;
          if (activeBike) {
            float bikeGreenMask = roadFilteredInterval(roadU, fwU, 0.005, 0.145) * lanePaintClear * mouthFeather * segPaintFade;
            vec3 bikeGreen = vec3(0.024, 0.162, 0.078) * mix(0.88, 1.08, aggregateVal)
                           * mix(1.0, 0.74, gutterChannel * 0.70) * mix(1.0, 0.88, edgeGrime * 0.38);
            roadCol = mix(roadCol, bikeGreen, bikeGreenMask * 0.88 * mix(0.92, 1.0, macroPave));

            float bufBorderL = roadFilteredInterval(roadU, fwU, 0.141, 0.151);
            float bufBorderR = roadFilteredInterval(roadU, fwU, 0.178, 0.188);
            float inBuf = roadFilteredInterval(roadU, fwU, 0.151, 0.178);
            float bufDiagFw = max((fwX + fwV) / 1.45 * 1.15, 0.01);
            float bufDiag = roadFilteredPulse((xMeters + vM) / 1.45, bufDiagFw, 0.0, 0.24) * inBuf;
            bikeWhiteMask = clamp(bufBorderL + bufBorderR + bufDiag * 0.88, 0.0, 1.0)
                          * midSegClear * segPaintFade * mix(0.92, 1.0, aggregateVal);

            if (microFade > 0.01 && distFromEnd > 5.5) {
              float bikeCenterX = 0.075 * roadWidthM;
              float bLocalY = (fract(vM / 26.0) - 0.5) * 26.0;
              if (abs(bLocalY) < 2.2) {
                float bSym = roadBikeSymbol(xMeters - bikeCenterX, bLocalY, fwX, fwV) * bikeGreenMask * microFade;
                bikeWhiteMask = max(bikeWhiteMask, bSym * 0.90);
              }
            }
          }

          // 5. Official NYC DOT Red BUS ONLY Lane (u in [0.805, 0.995] + MTA diamond)
          float busWhiteMask = 0.0;
          if (activeBus) {
            float busRedMask = roadFilteredInterval(roadU, fwU, 0.805, 0.995) * lanePaintClear * mouthFeather * segPaintFade;
            float busFrac = clamp((roadU - 0.805) / 0.190, 0.0, 1.0);
            float busRutD = min(abs(busFrac - 0.25), abs(busFrac - 0.75));
            float busWear = exp(-busRutD * busRutD * 38.0) * busRedMask * trackFade;
            wheelTrack = max(wheelTrack, busWear * 0.88);
            vec3 busRed = vec3(0.275, 0.040, 0.034) * mix(0.88, 1.06, aggregateVal)
                        * mix(1.0, 0.76, busWear * 0.65) * mix(1.0, 0.74, gutterChannel * 0.65);
            roadCol = mix(roadCol, busRed, busRedMask * 0.86 * mix(1.0, 0.78, busWear * 0.55));

            float busBorderW = roadFilteredInterval(roadU, fwU, 0.794, 0.807) * midSegClear * segPaintFade;
            busWhiteMask = busBorderW * mix(0.90, 1.0, aggregateVal);

            if (microFade > 0.01 && busRedMask > 0.05 && distFromEnd > 5.5) {
              float busCenterX = 0.900 * roadWidthM;
              float localBusV = (fract(vM / 28.0) - 0.5) * 28.0;
              float dX = abs(xMeters - busCenterX) / 0.52;
              float dY = abs(localBusV) / 1.45;
              float diamSdf = dX + dY;
              float dFw = max(max(fwX / 0.52, fwV / 1.45) * 1.2, 0.03);
              float outerD = 1.0 - smoothstep(1.0 - dFw, 1.0 + dFw, diamSdf);
              float innerD = 1.0 - smoothstep(0.68 - dFw, 0.68 + dFw, diamSdf);
              float busDiam = max(0.0, outerD - innerD) * busRedMask * midSegClear * microFade;
              busWhiteMask = max(busWhiteMask, busDiam);
            }
          }

          // 6. Curb Parking Lanes (dashed white parking lines on wide urban asphalt streets)
          float parkDashMask = 0.0;
          if (hasLeftPark || hasRightPark) {
            float pDashLong = roadFilteredPulse(vM / 4.0, fwV / 4.0, 0.0, 1.55 / 4.0);
            if (hasLeftPark) {
              parkDashMask = max(parkDashMask, roadFilteredInterval(abs(xMeters - uParkL * roadWidthM), fwX, 0.0, 0.065) * pDashLong);
            }
            if (hasRightPark) {
              parkDashMask = max(parkDashMask, roadFilteredInterval(abs(xMeters - uParkR * roadWidthM), fwX, 0.0, 0.065) * pDashLong);
            }
            parkDashMask *= midSegClear * segPaintFade * 0.80;
          }

          // 7. Active Travel Lane Markings (Urban Streets, Expressways w/ Gore Suppression & Scenic Park Drives!)
          float yellowMask = 0.0;
          float whiteDashMask = 0.0;
          float expressEdgeMask = 0.0;
          float laneArrowMask = 0.0;

          if (isParkDrive) {
            // Scenic Central Park & Riverside Park Drives: subtle off-white runner/bike shoulder edge line ONLY!
            if (!isPedestrian && roadWidthM >= 5.0) {
              float runnerOff = clamp(1.35, 0.85, roadWidthM * 0.22);
              float recLineR = suppressRightEdge ? 0.0 : roadFilteredInterval(abs((roadWidthM - xMeters) - runnerOff), fwX, 0.0, 0.055);
              float recLineL = (suppressLeftEdge || roadWidthM < 7.8) ? 0.0 : roadFilteredInterval(abs(xMeters - 0.45), fwX, 0.0, 0.048);
              float recDash = 0.0;
              if (roadWidthM >= 8.5) {
                float pDash = roadFilteredPulse(vM / 8.0, fwV / 8.0, 0.0, 2.2 / 8.0);
                recDash = roadFilteredInterval(abs((roadWidthM - xMeters) - 2.75), fwX, 0.0, 0.048) * pDash * 0.72;
              }
              expressEdgeMask = clamp(recLineR + recLineL * 0.72 + recDash, 0.0, 1.0) * mouthFeather * segPaintFade * 0.74;
            }
          } else if (isExpressway || allowUrbanPaint) {
            if (isExpressway) {
              float shOff = clamp(0.36, 0.22, roadWidthM * 0.075);
              float shL = suppressLeftEdge ? 0.0 : roadFilteredInterval(abs(xMeters - shOff), fwX, 0.0, 0.085);
              float shR = suppressRightEdge ? 0.0 : roadFilteredInterval(abs((roadWidthM - xMeters) - shOff), fwX, 0.0, 0.085);
              expressEdgeMask = clamp(shL + shR, 0.0, 1.0) * mouthFeather * segPaintFade;
            }

            float dashPeriod = isExpressway ? 12.2 : 9.0;
            float dashDuty = isExpressway ? (3.2 / 12.2) : (3.0 / 9.0);
            float dashLong = roadFilteredPulse(vM / dashPeriod, fwV / dashPeriod, 0.0, dashDuty);

            if (!isOneWay) {
              float uCenter = 0.5 * (uTrafficL + uTrafficR);
              float xRelC = (roadU - uCenter) * roadWidthM;
              if (!suppressCenterLine && (effLanes >= 2 || roadWidthM >= 7.6)) {
                float yL = roadFilteredInterval(xRelC, fwX, -0.20, -0.065);
                float yR = roadFilteredInterval(xRelC, fwX,  0.065,  0.20);
                yellowMask = clamp(yL + yR, 0.0, 1.0) * midSegClear * segPaintFade;
              }
              int halfLanes = effLanes / 2;
              if (!suppressCenterLine && halfLanes >= 2) {
                for (int k = 1; k < 3; k++) {
                  if (k < halfLanes) {
                    float frac = float(k) / float(halfLanes);
                    float uDivL = mix(uTrafficL, uCenter, frac);
                    float uDivR = mix(uCenter, uTrafficR, frac);
                    float dL = roadFilteredInterval(abs(xMeters - uDivL * roadWidthM), fwX, 0.0, 0.075);
                    float dR = roadFilteredInterval(abs(xMeters - uDivR * roadWidthM), fwX, 0.0, 0.075);
                    whiteDashMask = max(whiteDashMask, max(dL, dR));
                  }
                }
                whiteDashMask *= dashLong * midSegClear * segPaintFade;
              }
              // Arrows strictly on wide >= 4-lane two-way avenues (never narrow side streets!)
              if (microFade > 0.01 && !isExpressway && halfLanes >= 2 && roadWidthM >= 11.0 && distFromEnd > 5.5) {
                float arrV = (fract(vM / 44.0) - 0.5) * 44.0;
                if (abs(arrV) < 2.6) {
                  float uLaneR = mix(uCenter, uTrafficR, 0.5);
                  float uLaneL = mix(uTrafficL, uCenter, 0.5);
                  float aR = roadLaneArrow(xMeters - uLaneR * roadWidthM,  arrV, fwX, fwV, 0.0);
                  float aL = roadLaneArrow(xMeters - uLaneL * roadWidthM, -arrV, fwX, fwV, 0.0);
                  laneArrowMask = max(aR, aL) * microFade * 0.86 * paintAbrasion * smoothstep(5.4, 5.95, distFromEnd);
                }
              }
            } else {
              if (!suppressCenterLine) {
                for (int k = 1; k < 6; k++) {
                  if (k < effLanes) {
                    float uDiv = mix(uTrafficL, uTrafficR, float(k) / float(effLanes));
                    whiteDashMask = max(whiteDashMask, roadFilteredInterval(abs(xMeters - uDiv * roadWidthM), fwX, 0.0, 0.075));
                  }
                }
                whiteDashMask *= dashLong * midSegClear * segPaintFade;
              }

              // Giant white one-way arrows STRICTLY on >= 2-lane avenues (NEVER narrow alleys, SoHo, Chinatown, Wall St!)
              if (microFade > 0.01 && !isExpressway && effLanes >= 2 && roadWidthM >= 8.2 && distFromEnd > 5.5) {
                float arrV = (fract((vM + 10.0) / 40.0) - 0.5) * 40.0;
                if (abs(arrV) < 2.6) {
                  float laneW = laneStepU * roadWidthM;
                  float lxArrow = (laneFrac - 0.5) * laneW;
                  float isLeftmost = step(lanePosRaw, 1.0) * step(3.0, float(effLanes)) * step(3.05, laneW);
                  laneArrowMask = roadLaneArrow(lxArrow, arrV, fwX, fwV, isLeftmost)
                                * inTravelBand * microFade * 0.86 * paintAbrasion * smoothstep(5.4, 5.95, distFromEnd);
                }
              }
            }
          }

          // 8. Procedural Street Hardware (< 110m strict gate, ribbon-aligned micro-bump!):
          if (hwFade > 0.005 && !isExpressway && !isParkDrive) {
            // A. Circular Cast-Iron NYC Con Ed / Sewer Manhole Covers
            float mhCell = floor(vM / 24.0);
            float mhSeed = roadHash(vec2(mhCell, floor(roadWidthM * 7.0) + float(lanes) * 19.0));
            if (mhSeed > 0.34) {
              float mhLocalV = (fract(vM / 24.0) - (0.26 + 0.48 * fract(mhSeed * 13.7))) * 24.0;
              float mhOffX = (fract(mhSeed * 29.3) < 0.5 ? -1.0 : 1.0) * clamp(roadWidthM * 0.16, 0.7, 2.8);
              vec2 mhDelta = vec2(xCenter - mhOffX, mhLocalV);
              float mhDist = length(mhDelta);
              float mhFw = max(max(fwX, fwV), 0.018);
              float mhDisc = (1.0 - smoothstep(0.41 - mhFw, 0.41 + mhFw, mhDist)) * midSegClear * hwFade;
              float mhRim = smoothstep(0.33 - mhFw, 0.33 + mhFw, mhDist)
                          * (1.0 - smoothstep(0.44 - mhFw, 0.44 + mhFw, mhDist)) * midSegClear * hwFade;
              if ((mhDisc + mhRim) > 0.005) {
                float wafVis = (1.0 - smoothstep(24.0, 54.0, roadCamDist)) * hwFade;
                float wafFw = max((max(fwX, fwV) / 0.11) * 1.15, 0.02);
                float waffle = clamp(
                  roadFilteredPulse(mhDelta.x / 0.11, wafFw, 0.0, 0.28)
                  + roadFilteredPulse(mhDelta.y / 0.11, wafFw, 0.0, 0.28),
                  0.0, 1.0
                ) * wafVis;
                vec3 rustIron = mix(vec3(0.030, 0.032, 0.036), vec3(0.058, 0.044, 0.034), fract(mhSeed * 23.1));
                vec3 ironCol = mix(rustIron, vec3(0.115, 0.120, 0.128), clamp(mhRim * 0.90 + waffle * 0.44, 0.0, 1.0));
                roadCol = mix(roadCol, ironCol, clamp(mhDisc + mhRim, 0.0, 1.0));
                castIronMask = max(castIronMask, clamp(mhDisc + mhRim * 0.85, 0.0, 1.0));
                vec2 mhDir = (mhDelta / max(mhDist, 0.02)) * (mhRim * 0.44);
                worldBumpXZ += ribRightXZ * mhDir.x + ribFwdXZ * mhDir.y;
              }
            }

            // B. Rectangular Curbside Storm-Drain Catch Basin Grates (flush against 3D granite curb!)
            float grateX = roadFilteredInterval(distCurb, fwX, 0.05, 0.58);
            if (grateX > 0.01 && !isPedestrian) {
              float grateLocalV = fract((vM + 7.5) / 30.0) * 30.0;
              float grateV = roadFilteredInterval(grateLocalV, fwV, 1.00, 2.08);
              float grateApron = roadFilteredInterval(distCurb, fwX, 0.0, 0.66)
                               * roadFilteredInterval(grateLocalV, fwV, 0.90, 2.18) * midSegClear * hwFade;
              float grateMask = grateX * grateV * midSegClear * hwFade;
              if (grateApron > 0.01) {
                roadCol = mix(roadCol, vec3(0.115, 0.118, 0.120), clamp(grateApron - grateMask, 0.0, 1.0) * 0.72);
              }
              if (grateMask > 0.01) {
                float bars = roadFilteredPulse(grateLocalV / 0.105, max(fwV / 0.105, 0.02), 0.0, 0.44);
                float midRib = roadFilteredInterval(distCurb, fwX, 0.28, 0.34);
                float ironBar = clamp(bars + midRib, 0.0, 1.0);
                vec3 grateCol = mix(vec3(0.007, 0.009, 0.012), vec3(0.086, 0.092, 0.100), ironBar);
                roadCol = mix(roadCol, grateCol, grateMask * 0.94);
                castIronMask = max(castIronMask, grateMask * ironBar * 0.85);
              }
            }
          }

          // Composite weathered thermoplastic road paint with fine mineral aggregate bleed-through
          float totalWhite = clamp(
            crosswalkMask + stopBarMask + whiteDashMask + parkDashMask + bikeWhiteMask + busWhiteMask + expressEdgeMask + laneArrowMask,
            0.0, 1.0
          );
          float paintGrain = mix(0.88, 1.04, aggregateVal);
          float effYellow = yellowMask * mix(0.88, 0.96, macroPave) * (1.0 - castIronMask * 0.65);
          float effWhite = totalWhite * mix(0.84, 0.94, paintAbrasion) * (1.0 - castIronMask * 0.65);
          anyPaint = clamp(effYellow + effWhite, 0.0, 1.0);

          roadCol = mix(roadCol, yellowPaint * paintGrain, effYellow);
          roadCol = mix(roadCol, whitePaint * paintGrain, effWhite);
        }

        // =========================================================================
        // 9. PHOTOREAL WET / RAIN PUDDLES (100% PURE WORLD-SPACE CONTINUOUS!)
        //    ZERO gutterMask / wheelTrack / cobbleMortarMask jumps across surfType 0/1/2!
        // =========================================================================
        float roadWetPuddle = roadEvalWetPuddle(vWorldPos.xz, anisoFwWorld, effWet);
        float roadWetRefl = 0.24 * effWet + 0.76 * roadWetPuddle;
        float roadSkyRefl = 0.16 * effWet + 0.84 * roadWetPuddle;
        if (effWet > 0.005) {
          float asphaltDark = mix(1.0, 0.64, effWet);
          float paintDark = mix(1.0, 0.94, effWet);
          roadCol *= mix(asphaltDark, paintDark, anyPaint * 0.84);
          roadCol *= mix(1.0, 0.80, roadWetPuddle * (1.0 - anyPaint * 0.62));

          // Smoothly flatten dry aggregate micro-bump inside puddles + seamless raindrop ripples (< 55m)
          worldBumpXZ *= (1.0 - roadWetPuddle * 0.88);
          worldBumpXZ += roadEvalRainRippleBump(vWorldPos.xz, uTime, roadCamDist, maxFwWorld, uRain, roadWetPuddle);
        }

        if (craterScorch > 0.005) {
          roadCol = mix(roadCol, vec3(0.022, 0.020, 0.018), craterScorch * 0.72);
        }

        diffuseColor.rgb = roadCol;

        // =========================================================================
        // 10. PHYSICALLY-CALIBRATED PBR ROUGHNESS & METALNESS (AGENTS.md SAFE!)
        // =========================================================================
        roadAsphaltRough = isBelgianBlock
          ? mix(0.76, 0.44, cobbleCrownMask * 0.78)
          : mix(0.88, 0.48, wheelTrack * (0.55 + 0.45 * uNightFactor * (1.0 - effWet)));
        roadAsphaltRough = mix(roadAsphaltRough, 0.94, cobbleMortarMask);
        roadAsphaltRough = mix(roadAsphaltRough, 0.56, oilCenter * 0.55);
        roadAsphaltRough = mix(roadAsphaltRough, 0.58, utilityPatchMask * 0.65);
        roadAsphaltRough = mix(roadAsphaltRough, 0.60, anyPaint * 0.72);
        // Dry asphalt crack roughness strictly >= 0.66 >= 0.64 (AGENTS.md invariant!)
        roadAsphaltRough = mix(roadAsphaltRough, mix(max(roadAsphaltRough, 0.66), 0.28, effWet), tarCrackMask * 0.80);
        roadAsphaltRough = mix(roadAsphaltRough, 0.34, castIronMask);
        float dampRough = mix(roadAsphaltRough, 0.22, effWet);
        roadAsphaltRough = mix(dampRough, 0.045, roadWetPuddle);

        roadMetal = mix(0.04, 0.72, castIronMask);
        float dampMetal = mix(roadMetal, max(roadMetal, 0.12), effWet);
        roadMetal = mix(dampMetal, max(dampMetal, 0.30), roadWetPuddle);

        // World-space XZ normal perturbation (exact for ribbons, cobbles, manholes & puddles!)
        roadBumpW = vec3(worldBumpXZ.x, 0.0, worldBumpXZ.y);

        // =========================================================================
        // 11. UNIFIED CONTINUOUS WORLD-SPACE NIGHT STREETLAMP & MIDNIGHT NEON RAIN!
        //     Bit-identical across surfType 0/1/2, road_markings, sidewalks & plazas!
        // =========================================================================
        vec3 roadV = (cameraPosition - vWorldPos) / max(roadCamDist, 0.001);
        float roadFresnel = pow(max(1.0 - clamp(roadV.y, 0.0, 1.0), 1e-5), 3.0);
        // Steep overhead tactical camera attenuates blurred neon reflections so crosswalks & lanes stay razor-sharp!
        float grazingAngle = smoothstep(0.62, 0.14, clamp(roadV.y, 0.0, 1.0));

        if (roadSkyRefl > 0.005) {
          float sunAlign = pow(max(dot(reflect(-roadV, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 1e-5), 22.0);
          vec3 puddleSky = uSkyTint * (0.24 + 0.44 * roadFresnel) * (1.0 - uNightFactor * 0.80);
          vec3 puddleSun = uSunColor * sunAlign * 0.54 * (1.0 - uNightFactor);
          roadEmissive += (puddleSky + puddleSun) * roadSkyRefl * 0.54;
        }

        if (uNightFactor > 0.01) {
          vec4 lampInfo = roadEvalNightLampPool(vWorldPos.xz, anisoFwWorld);
          vec3 streetLampCol = lampInfo.rgb;
          float roadNightPool = lampInfo.a * (isParkDrive ? 0.64 : 1.0);

          // Albedo-modulated diffuse lamp pool + retro-reflective markings + grazing-safe wet spec
          vec3 lampDiffuse = mix(roadCol, vec3(0.14), 0.12) * 2.4 * (0.34 + 0.16 * effWet) + vec3(0.18, 0.17, 0.15) * anyPaint;
          float lampSpec = cobbleCrownMask * 0.06 * (1.0 - effWet) * roadFresnel
                         + (0.10 * effWet + 0.34 * roadWetPuddle) * (0.16 + 0.84 * grazingAngle * (0.35 + 0.65 * roadFresnel));
          roadEmissive += streetLampCol * roadNightPool * uNightFactor * (lampDiffuse + vec3(lampSpec));

          if (roadWetRefl > 0.005) {
            vec3 reflCol = roadEvalMidnightNeonCol(vWorldPos.xz, uTime);
            roadEmissive += reflCol * roadWetRefl * (0.04 + 0.62 * grazingAngle * (0.28 + 0.72 * roadFresnel)) * uNightFactor * 0.56;
          }
        }

        if (uCarLightOn > 0.005) {
          roadEmissive += roadEvalCarHeadlights(
            vWorldPos, nW, roadCol, roadAsphaltRough, roadWetPuddle, anyPaint,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = roadAsphaltRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = roadMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(roadBumpW, roadBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(roadBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += roadEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uStreetDetailScale > 0.01 && uNightFactor < 0.98 && uCloudCover > 0.02) {
          float roadCld = roadEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= roadCld;
          reflectedLight.directSpecular *= mix(1.0, roadCld, 0.85);
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `if (uMistDensity > 0.001) {
          float mDist = length(cameraPosition - vWorldPos);
          if (mDist > 180.0) {
            float mAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
            float mDrift = 0.88 + 0.12 * roadSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
            float mFac = clamp(mAlt * smoothstep(180.0, 2200.0, mDist) * uMistDensity * 0.72 * mDrift, 0.0, 0.80);
            if (mFac > 0.001) {
              vec3 vRay = (vWorldPos - cameraPosition) / mDist;
              float sScat = pow(max(dot(vRay, normalize(uSunDir)), 1e-5), 4.0) * (1.0 - uNightFactor);
              vec3 mCol = mix(
                uSkyTint * 0.96 + vec3(0.05, 0.048, 0.042) * (1.0 - uNightFactor),
                uSunColor * 0.92,
                0.22 + 0.28 * sScat
              ) * mix(1.0, 0.20, uNightFactor);
              outgoingLight = mix(outgoingLight, mCol, mFac);
            }
          }
        }
        #include <opaque_fragment>`
      );
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

/**
 * Phase-10 Decoupled Zero-Distortion NYC Road Markings Decal PBR Material (`road_markings.bin`)
 *
 * Renders ONLY crisp anti-aliased traffic markings over the continuous surveyed Planimetric
 * `Roadbed_2022` asphalt layer (`roads.bin` at +0.280m) with ZERO asphalt double-darkening:
 * - Floating strictly at +0.288m (`polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false`).
 * - Smooth `fwidth` analytically anti-aliased lane dashes, double-yellows, zebra crosswalks,
 *   stop bars, directional arrows, NYC DOT green protected bike lanes, red BUS ONLY lanes,
 *   scenic park-drive runner/bike lines, and orthogonal Midtown/Canal "Don't Block the Box" grids.
 * - Unconditional screen-space derivatives computed before early `discard` -> 0 WebGL warnings,
 *   0 overdraw darkening between paint lines!
 * - Identical `createRoadUniforms()` contract (sun/sky/cloud shadows, rain wetness, unified
 *   world-space night streetlamp pools, retro-reflective player car headlights, aerial mist).
 *
 * `aMeta` (`Uint8x4` normalized) Markings Contract:
 *   - `aMeta.x`: Clean LION curb-to-curb asphalt width (`0..32.0m`, no Step 5C2 crushing!)
 *   - `aMeta.y`: `roadFlags` (bits 0..2 lanes, 3 oneWay, 4 parking, 5 bike, 6 bus, 7 boxHatch/crosswalk)
 *   - `aMeta.z`: `surfMeta` (bits 0..1 surfType [0=boxHatch, 1=urbanStreet, 2=expressway],
 *                bits 2..4 paveStyle [0=asphalt, 1=cobble, 2=parkDrive],
 *                bit 5 suppressArrows [surfType=1] / suppressLeftShoulder [surfType=2],
 *                bit 6 suppressRightShoulder [surfType=2], bit 7 isPedestrian)
 *   - `aMeta.w`: Continuous distance to intersection mouth (`0..6.0m`)
 */
export function createRoadMarkingsMaterial() {
  const uniforms = createRoadUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: false,
    transparent: true,
    depthWrite: false,
    roughness: 0.62,
    metalness: 0.02,
    envMapIntensity: 1.05,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  mat.customProgramCacheKey = () => "nyc-gta-road-markings-pbr-v15";

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = uniforms.uNightFactor;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uSkyTint = uniforms.uSkyTint;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRain = uniforms.uRain;
    shader.uniforms.uCloudCover = uniforms.uCloudCover;
    shader.uniforms.uMistDensity = uniforms.uMistDensity;
    shader.uniforms.uShadowFadeCenter = uniforms.uShadowFadeCenter;
    shader.uniforms.uShadowFadeRadius = uniforms.uShadowFadeRadius;
    shader.uniforms.uStreetDetailScale = uniforms.uStreetDetailScale;
    shader.uniforms.uCarLightPos = uniforms.uCarLightPos;
    shader.uniforms.uCarLightDir = uniforms.uCarLightDir;
    shader.uniforms.uCarLightOn = uniforms.uCarLightOn;
    shader.uniforms.uRoadCraterCount = uniforms.uRoadCraterCount;
    shader.uniforms.uRoadCraters = uniforms.uRoadCraters;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aMeta;
        varying vec4 vMeta;
        varying vec2 vRoadUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vMeta = aMeta;
        vRoadUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNightFactor;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyTint;
        uniform float uWetness;
        uniform float uRain;
        uniform float uCloudCover;
        uniform float uMistDensity;
        uniform vec2 uShadowFadeCenter;
        uniform float uShadowFadeRadius;
        uniform float uStreetDetailScale;
        uniform vec3 uCarLightPos;
        uniform vec3 uCarLightDir;
        uniform float uCarLightOn;
        uniform int uRoadCraterCount;
        uniform vec4 uRoadCraters[24];
        varying vec4 vMeta;
        varying vec2 vRoadUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;

        float mkHash(vec2 id) {
          vec2 q = floor(id + 0.5);
          vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float mkSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = mkHash(i);
          float b = mkHash(i + vec2(1.0, 0.0));
          float c = mkHash(i + vec2(0.0, 1.0));
          float d = mkHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float mkEvalCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
          vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
          float n = mkSmoothNoise(cp) * 0.66 + mkSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
          float c = clamp(cloudCover, 0.0, 1.0);
          float dapple = smoothstep(0.62 - c * 0.28, 0.90 - c * 0.16, n);
          return 1.0 - 0.16 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
        }

        // Exact bit-identical world-space rain puddle field shared with createRoadMaterial()
        float mkEvalWetPuddle(vec2 worldXZ, float anisoFwW, float effWet) {
          if (effWet <= 0.005) return 0.0;
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 puv = worldXZ * 0.068;
          vec2 pWarp = vec2(
            mkSmoothNoise(puv * 0.62 + vec2(11.3, 27.9)),
            mkSmoothNoise((rotA * puv) * 0.62 + vec2(43.1, 17.7))
          ) - 0.5;
          vec2 puvW = puv + pWarp * 0.54;
          float pN1 = mkSmoothNoise(puvW);
          float pN2 = mkSmoothNoise((rotA * puvW) * 2.08 + vec2(31.7, 14.2));
          float pRaw = pN1 * 0.64 + pN2 * 0.36;
          float pFw = clamp(anisoFwW * 0.075, 0.055, 0.35);
          float pSharp = smoothstep(0.38 - pFw, 0.68 + pFw, pRaw);
          float pMask = mix(pSharp, 0.40, smoothstep(1.2, 4.5, anisoFwW));
          return pMask * effWet;
        }

        vec2 mkEvalRainRippleBump(vec2 worldXZ, float t, float camDist, float maxFwW, float rainAmt, float wetPuddle) {
          if (rainAmt <= 0.05 || wetPuddle <= 0.08 || camDist >= 55.0) return vec2(0.0);
          float ripVis = (1.0 - smoothstep(22.0, 52.0, camDist))
                       * (1.0 - smoothstep(0.05, 0.20, maxFwW))
                       * clamp(rainAmt, 0.0, 1.0)
                       * smoothstep(0.08, 0.34, wetPuddle);
          if (ripVis <= 0.002) return vec2(0.0);
          vec2 rCell = floor(worldXZ * 1.45);
          vec2 rLocal = fract(worldXZ * 1.45) - 0.5;
          float rSeed = mkHash(rCell);
          float rPhase = fract(t * 1.35 + rSeed * 7.3);
          float rRad = length(rLocal);
          float rDist = rRad - rPhase * 0.36;
          float cellEnv = smoothstep(0.48, 0.26, max(abs(rLocal.x), abs(rLocal.y)));
          float ring = sin(rDist * 42.0) * exp(-rDist * rDist * 105.0) * (1.0 - rPhase) * cellEnv * ripVis;
          vec2 rNorm = (rRad > 1e-4) ? (rLocal / rRad) : vec2(0.0);
          return rNorm * ring * 0.38;
        }

        vec4 mkEvalNightLampPool(vec2 worldXZ, float anisoFwW) {
          vec2 lampUv = worldXZ / 28.0;
          vec2 baseCell = floor(lampUv - 0.5);
          vec2 lampF = lampUv - baseCell; // strictly in [0.5, 1.5]^2
          float lampSum = 0.0;
          for (int oy = 0; oy <= 1; oy++) {
            for (int ox = 0; ox <= 1; ox++) {
              vec2 nb = vec2(float(ox), float(oy));
              float ls = mkHash(baseCell + nb + vec2(37.0, 91.0));
              vec2 lp = nb + vec2(0.26 + 0.48 * fract(ls * 17.3), 0.26 + 0.48 * fract(ls * 43.1));
              vec2 ld = lp - lampF;
              float d2 = dot(ld, ld);
              lampSum += exp(-d2 * 11.0) * smoothstep(0.56, 0.30, d2);
            }
          }
          float rawLamp = clamp(lampSum * 0.44, 0.0, 0.65) + 0.010;
          float pool = mix(rawLamp, 0.095, smoothstep(0.18, 0.85, anisoFwW / 28.0));
          vec2 mGrid = vec2(
             worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
            -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
          );
          float lampTone = mkSmoothNoise(mGrid * 0.012);
          vec3 lampCol = mix(vec3(1.0, 0.70, 0.34), vec3(0.96, 0.85, 0.66), smoothstep(0.42, 0.76, lampTone));
          return vec4(lampCol, pool);
        }

        vec3 mkEvalMidnightNeonCol(vec2 worldXZ, float t) {
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 nUv = worldXZ * 0.038 + vec2(0.0, t * 0.014);
          float neonBand = mkSmoothNoise(nUv) * 0.64
                         + mkSmoothNoise((rotA * nUv) * 1.85 + vec2(17.3, 9.1)) * 0.36;
          vec2 mGrid = vec2(
             worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
            -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
          );
          float corridorNeon = mkSmoothNoise(mGrid * vec2(0.028, 0.016) + vec2(5.7, 21.3));
          vec2 dTs = worldXZ - vec2(-30.0, -965.0);
          float tsProx = exp(-dot(dTs, dTs) * 0.0000042);

          vec3 warmAmber = vec3(0.98, 0.70, 0.34);
          vec3 coolCyan = vec3(0.42, 0.82, 1.00);
          vec3 softMagenta = vec3(0.94, 0.28, 0.72);
          vec3 cityGlowCol = mix(warmAmber, mix(vec3(0.68, 0.84, 1.0), coolCyan, 0.38), smoothstep(0.36, 0.72, neonBand));
          cityGlowCol = mix(cityGlowCol, softMagenta, smoothstep(0.64, 0.88, corridorNeon) * 0.26);

          vec3 tsNeonCol = mix(vec3(0.96, 0.24, 0.72), vec3(0.18, 0.84, 1.0), smoothstep(0.32, 0.68, neonBand));
          return mix(cityGlowCol, tsNeonCol, tsProx * 0.82);
        }

        float mkPulseIntegral(float x, float a, float w) {
          return floor(x) * w + clamp(fract(x) - a, 0.0, w);
        }

        float mkFilteredPulse(float x, float fw, float a, float w) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float boxAvg = (mkPulseIntegral(x + h, a, w) - mkPulseIntegral(x - h, a, w)) / f;
          return mix(boxAvg, w, smoothstep(0.85, 2.0, f));
        }

        float mkFilteredInterval(float x, float fw, float lo, float hi) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float a = clamp(x + h, lo, hi);
          float b = clamp(x - h, lo, hi);
          return max(0.0, a - b) / f;
        }

        float mkLaneArrow(float lx, float ly, float fwX, float fwY, float addLeftTurn) {
          float shaft = mkFilteredInterval(lx, fwX, -0.13, 0.13)
                      * mkFilteredInterval(ly, fwY, -1.95, 0.68);
          float headY = mkFilteredInterval(ly, fwY, 0.60, 2.10);
          float headW = clamp((2.10 - ly) / 1.50, 0.0, 1.0) * 0.52;
          float headX = 1.0 - smoothstep(headW - fwX * 0.75, headW + fwX * 0.75, abs(lx));
          float arrow = max(shaft, headY * headX);

          if (addLeftTurn > 0.5) {
            float armY = mkFilteredInterval(ly, fwY, -0.24, 0.08);
            float armX = mkFilteredInterval(lx, fwX, -0.90, 0.0);
            float lHeadX = mkFilteredInterval(lx, fwX, -1.48, -0.78);
            float lHeadH = clamp((lx + 1.48) / 0.70, 0.0, 1.0) * 0.40;
            float lHeadY = 1.0 - smoothstep(lHeadH - fwY * 0.75, lHeadH + fwY * 0.75, abs(ly + 0.08));
            arrow = max(arrow, max(armX * armY, lHeadX * lHeadY));
          }
          return clamp(arrow, 0.0, 1.0);
        }

        float mkBikeSymbol(float lx, float ly, float fwX, float fwY) {
          float stem = mkFilteredInterval(lx, fwX, -0.07, 0.07)
                     * mkFilteredInterval(ly, fwY, 0.35, 1.10);
          float tipY = mkFilteredInterval(ly, fwY, 1.02, 1.72);
          float tipW = clamp((1.72 - ly) / 0.70, 0.0, 1.0) * 0.32;
          float tipX = 1.0 - smoothstep(tipW - fwX * 0.85, tipW + fwX * 0.85, abs(lx));
          float rFw = max(max(fwX, fwY) * 1.15, 0.03);
          float dFront = abs(length(vec2(lx, ly + 0.18)) - 0.24);
          float dRear  = abs(length(vec2(lx, ly + 0.92)) - 0.24);
          float wFront = 1.0 - smoothstep(0.055 - rFw * 0.5, 0.055 + rFw * 0.5, dFront);
          float wRear  = 1.0 - smoothstep(0.055 - rFw * 0.5, 0.055 + rFw * 0.5, dRear);
          float frame  = mkFilteredInterval(lx, fwX, -0.055, 0.055)
                       * mkFilteredInterval(ly, fwY, -0.92, -0.18);
          float bar    = mkFilteredInterval(lx, fwX, -0.24, 0.24)
                       * mkFilteredInterval(ly, fwY, -0.24, -0.12);
          return clamp(max(max(stem, tipY * tipX), max(max(wFront, wRear), max(frame, bar))), 0.0, 1.0);
        }

        vec3 mkEvalCarHeadlights(
          vec3 worldPos,
          vec3 worldNrm,
          vec3 albedo,
          float rough,
          float wetPuddle,
          float paintMask,
          vec3 carPos,
          vec3 carDir,
          float carOn,
          float nightFactor
        ) {
          if (carOn <= 0.005) return vec3(0.0);
          float dy = worldPos.y - carPos.y;
          if (abs(dy) > 4.6) return vec3(0.0);

          vec2 fwd = carDir.xz;
          float fwdLen = length(fwd);
          fwd = (fwdLen > 1e-4) ? (fwd / fwdLen) : vec2(0.0, -1.0);
          vec2 right = vec2(-fwd.y, fwd.x);

          vec2 rel = worldPos.xz - carPos.xz;
          float distFwd = dot(rel, fwd);
          if (distFwd < -1.0 || distFwd > 56.0) return vec3(0.0);
          float distLat = dot(rel, right);
          if (abs(distLat) > 22.0) return vec3(0.0);

          float dFwdPos = max(distFwd, 0.05);
          float latL = distLat + 0.72;
          float latR = distLat - 0.72;
          float rL = sqrt(dFwdPos * dFwdPos + latL * latL);
          float rR = sqrt(dFwdPos * dFwdPos + latR * latR);
          float cosL = dFwdPos / max(rL, 0.1);
          float cosR = dFwdPos / max(rR, 0.1);

          float coneL = smoothstep(0.70, 0.94, cosL) * 0.62 + smoothstep(0.92, 0.992, cosL) * 0.78;
          float coneR = smoothstep(0.70, 0.94, cosR) * 0.62 + smoothstep(0.92, 0.992, cosR) * 0.78;
          float attL = 1.0 / (1.0 + 0.0050 * rL * rL + 0.042 * rL);
          float attR = 1.0 / (1.0 + 0.0050 * rR * rR + 0.042 * rR);
          float rangeFade = (1.0 - smoothstep(36.0, 55.0, distFwd)) * smoothstep(-0.6, 0.8, distFwd);
          float vertFade = 1.0 - smoothstep(1.8, 4.5, abs(dy));

          float beam = (coneL * attL + coneR * attR) * rangeFade * vertFade;
          if (beam <= 0.0005) return vec3(0.0);

          vec3 lDiff = vec3(carPos.x - worldPos.x, (carPos.y + 0.72) - worldPos.y, carPos.z - worldPos.z);
          vec3 toLight = lDiff / max(length(lDiff), 1e-4);
          float ndl = clamp(dot(worldNrm, toLight), 0.20, 1.0);

          vec3 vDiff = cameraPosition - worldPos;
          vec3 viewDir = vDiff / max(length(vDiff), 1e-4);
          vec3 hSum = toLight + viewDir;
          vec3 halfV = hSum / max(length(hSum), 1e-4);
          float clRough = clamp(rough, 0.05, 1.0);
          float specExp = mix(54.0, 7.0, clRough);
          float spec = pow(max(dot(worldNrm, halfV), 1e-5), specExp) * mix(0.85, 0.08, clRough);
          float retroPaint = 1.0 + paintMask * 1.05;
          float wetBoost = 1.0 + wetPuddle * 1.55;

          float todGain = mix(0.32, 1.45, smoothstep(0.04, 0.55, nightFactor)) * clamp(carOn, 0.0, 2.0);
          return vec3(1.0, 0.94, 0.80) * beam * todGain * (albedo * (2.7 * ndl * retroPaint) + vec3(spec * 0.90 * wetBoost));
        }`
      )
      .replace("#include <shadowmap_pars_fragment>", ROAD_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // UNCONDITIONAL SCREEN-SPACE DERIVATIVES (computed BEFORE any branch or discard!)
        vec2 mkUvFw = min(fwidth(vRoadUv), vec2(20.0));
        vec2 mkWorldFw = min(fwidth(vWorldPos.xz), vec2(20.0));
        float mkMaxFwW = max(mkWorldFw.x, mkWorldFw.y);
        float mkAnisoFwW = sqrt(max(min(mkWorldFw.x, mkWorldFw.y), 0.001) * mkMaxFwW);
        float distFromEnd = vMeta.w * 6.0;
        float fwMouth = max(min(fwidth(distFromEnd), 10.0) * 1.15, 0.018);

        float mkCamDist = length(cameraPosition - vWorldPos);
        vec3 nW = normalize(vWorldNrm);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        // Cut road markings inside 3D craters (same band as road surface)
        if (uRoadCraterCount > 0) {
          for (int ci = 0; ci < 24; ci++) {
            if (ci >= uRoadCraterCount) break;
            vec4 rc = uRoadCraters[ci];
            if (rc.w <= 0.1 || abs(vWorldPos.y - rc.y) > 3.5) continue;
            vec2 rOff = vWorldPos.xz - rc.xz;
            float cutR = rc.w * 0.85;
            if (dot(rOff, rOff) < cutR * cutR) discard;
          }
        }

        float roadWidthM = max(vMeta.x * 32.0, 3.2);
        int roadFlags = int(floor(vMeta.y * 255.0 + 0.5));
        int lanes = max(1, roadFlags & 7);
        bool isOneWay = ((roadFlags >> 3) & 1) == 1;
        bool hasParking = ((roadFlags >> 4) & 1) == 1;
        bool hasBikeLane = ((roadFlags >> 5) & 1) == 1;
        bool hasBusLane = ((roadFlags >> 6) & 1) == 1;
        bool flagBit7 = ((roadFlags >> 7) & 1) == 1;

        int surfMeta = int(floor(vMeta.z * 255.0 + 0.5));
        int surfType = surfMeta & 3;
        int paveStyle = (surfMeta >> 2) & 7;
        bool suppressArrows = (surfType == 1) && (((surfMeta >> 5) & 1) == 1);
        bool suppressLeftEdge = (surfType == 2) && ((((surfMeta >> 5) & 1) == 1) || hasParking);
        bool suppressRightEdge = (surfType == 2) && ((((surfMeta >> 6) & 1) == 1) || hasBikeLane);
        bool isPedestrian = ((surfMeta >> 7) & 1) == 1;

        bool isBoxHatch = (surfType == 0) && flagBit7 && (paveStyle == 0) && !isPedestrian;
        bool hasCrosswalk = (surfType == 1) && flagBit7 && (paveStyle != 2) && !isPedestrian;
        bool isBelgianBlock = (paveStyle == 1);
        bool isParkDrive = (paveStyle == 2);

        // True +28.9-deg Manhattan grid coordinates for orthogonal Midtown/Canal box-hatch
        vec2 mGridW = vec2(
           vWorldPos.x * 0.8755 + vWorldPos.z * 0.4833,
          -vWorldPos.x * 0.4833 + vWorldPos.z * 0.8755
        );

        vec3 yellowPaint = vec3(0.80, 0.49, 0.048);
        vec3 whitePaint  = vec3(0.76, 0.77, 0.75);
        vec3 bikeGreen   = vec3(0.028, 0.175, 0.084);
        vec3 busRed      = vec3(0.290, 0.044, 0.038);

        float grain = mkSmoothNoise(vWorldPos.xz * 0.85);
        float paintGrain = mix(0.89, 1.04, grain);
        float paintAbrasion = mix(0.86, 1.00, grain);
        float paintDistFade = 1.0 - smoothstep(1.3, 4.2, mkAnisoFwW);

        vec3 markCol = vec3(0.0);
        float markAlpha = 0.0;
        float solidPaintWeight = 0.0;

        if (isBoxHatch) {
          // Clean Orthogonal Midtown/Canal "DON'T BLOCK THE BOX" Yellow Cross-Hatch + Perimeter Frame
          float hatchP = 2.35;
          float hFw = max(mkMaxFwW * 1.414 / hatchP * 1.15, 0.004);
          float hA = mkFilteredPulse((mGridW.x + mGridW.y) / hatchP, hFw, 0.0, 0.086);
          float hB = mkFilteredPulse((mGridW.x - mGridW.y) / hatchP, hFw, 0.0, 0.086);
          // Crisp outer perimeter box line from vRoadUv in [0..1] x [0..1]
          float bFwU = max(mkUvFw.x * 1.15, 0.004);
          float bFwV = max(mkUvFw.y * 1.15, 0.004);
          float boxBorder = max(
            max(mkFilteredInterval(vRoadUv.x, bFwU, 0.0, 0.028), mkFilteredInterval(vRoadUv.x, bFwU, 0.972, 1.0)),
            max(mkFilteredInterval(vRoadUv.y, bFwV, 0.0, 0.028), mkFilteredInterval(vRoadUv.y, bFwV, 0.972, 1.0))
          );
          float boxInnerFeather = smoothstep(0.15, 0.90, distFromEnd);
          float hatchMask = clamp(max(clamp(hA + hB, 0.0, 1.0) * boxInnerFeather, boxBorder * 0.95), 0.0, 1.0)
                          * paintDistFade * paintAbrasion;
          markCol = yellowPaint * paintGrain;
          markAlpha = hatchMask * 0.86;
          solidPaintWeight = hatchMask;
        } else if (surfType == 1 || surfType == 2) {
          bool isExpressway = (surfType == 2);
          float roadU = vRoadUv.x;
          float vM = vRoadUv.y;
          float xMeters = roadU * roadWidthM;

          float fwU = max(mkUvFw.x * 1.15, 0.0008);
          float fwX = max(mkUvFw.x * roadWidthM * 1.15, 0.018);
          float fwV = max(mkUvFw.y * 1.15, 0.018);
          float mkAnisoSegFw = sqrt(max(min(fwX, fwV), 0.001) * max(fwX, fwV));
          float segPaintFade = 1.0 - smoothstep(1.3, 4.2, mkAnisoSegFw);
          float microFade = (1.0 - smoothstep(120.0, 200.0, mkCamDist))
                          * (1.0 - smoothstep(0.14, 0.48, mkAnisoSegFw));

          float mouthFeather = smoothstep(0.0, 1.8, distFromEnd);
          bool allowUrbanPaint = !isPedestrian && !isParkDrive && !isBelgianBlock;
          bool activeBike = (!isExpressway && allowUrbanPaint && hasBikeLane && roadWidthM >= 7.2);
          bool activeBus  = (!isExpressway && allowUrbanPaint && hasBusLane  && roadWidthM >= 7.9);
          bool hasLeftPark  = (!isExpressway && allowUrbanPaint && hasParking && !activeBike && roadWidthM >= 9.6);
          bool hasRightPark = (!isExpressway && allowUrbanPaint && hasParking && !activeBus  && roadWidthM >= 7.6);

          float parkSpanU = min(2.25 / roadWidthM, 0.175);
          float uParkL = parkSpanU;
          float uParkR = 1.0 - parkSpanU;
          float uTrafficL = activeBike ? 0.188 : (hasLeftPark ? uParkL : clamp(0.24 / roadWidthM, 0.015, 0.045));
          float uTrafficR = activeBus  ? 0.796 : (hasRightPark ? uParkR : (1.0 - clamp(0.24 / roadWidthM, 0.015, 0.045)));
          float travelW = max((uTrafficR - uTrafficL) * roadWidthM, 2.6);
          // Real NYC DOT lane width (~3.05m) prevents 6-7 shoulder-to-shoulder crammed arrows!
          int effLanes = max(1, min(lanes, int(floor(travelW / 3.05 + 0.35))));

          float laneStepU = (uTrafficR - uTrafficL) / float(effLanes);
          float lanePosRaw = (roadU - uTrafficL) / max(laneStepU, 0.01);
          float inTravelBand = step(0.0, lanePosRaw) * step(lanePosRaw, float(effLanes));
          float laneFrac = fract(lanePosRaw);

          // Subtle tire-wear paint abrasion inside active wheel ruts
          float rutD = min(abs(laneFrac - 0.24), abs(laneFrac - 0.76));
          float rutWear = exp(-rutD * rutD * 40.0) * inTravelBand * 0.22;
          float effAbrasion = paintAbrasion * (1.0 - rutWear);

          float midSegClear = hasCrosswalk ? smoothstep(5.05, 5.48, distFromEnd) : mouthFeather;
          // Crisp square end for colored bike/bus paint strictly behind crosswalk/mouth (zero flare spikes!)
          float lanePaintClear = hasCrosswalk ? smoothstep(4.22, 4.95, distFromEnd) : smoothstep(0.85, 2.35, distFromEnd);

          // 1. Crosswalks & Stop Bars (strictly emitted ONLY on chains >= 26.0m!)
          float crosswalkMask = 0.0;
          float stopBarMask = 0.0;
          if (!isExpressway && hasCrosswalk && distFromEnd < 5.95) {
            float cwEdgeClip = mkFilteredInterval(roadU, fwU, 0.02, 0.98);
            float inCrosswalkBand = mkFilteredInterval(distFromEnd, fwMouth, 0.45, 3.85);
            float zebraBars = mkFilteredPulse(xMeters / 1.24, fwX / 1.24, 0.24, 0.52);
            float cobbleFade = isBelgianBlock ? 0.65 : 1.0;
            crosswalkMask = inCrosswalkBand * zebraBars * cwEdgeClip * segPaintFade * effAbrasion * cobbleFade;

            float stopBarBand = mkFilteredInterval(distFromEnd, fwMouth, 4.42, 5.05);
            stopBarMask = stopBarBand * cwEdgeClip * segPaintFade * effAbrasion * cobbleFade;
          }

          // 2. NYC DOT Green Protected Bike Lane + Buffer + Bike Icon
          float bikeGreenAlpha = 0.0;
          float bikeWhiteMask = 0.0;
          if (activeBike) {
            bikeGreenAlpha = mkFilteredInterval(roadU, fwU, 0.008, 0.145) * lanePaintClear * mouthFeather * segPaintFade * 0.84;
            float bufBorderL = mkFilteredInterval(roadU, fwU, 0.141, 0.151);
            float bufBorderR = mkFilteredInterval(roadU, fwU, 0.178, 0.188);
            float inBuf = mkFilteredInterval(roadU, fwU, 0.151, 0.178);
            float bufDiagFw = max((fwX + fwV) / 1.45 * 1.15, 0.01);
            float bufDiag = mkFilteredPulse((xMeters + vM) / 1.45, bufDiagFw, 0.0, 0.24) * inBuf;
            bikeWhiteMask = clamp(bufBorderL + bufBorderR + bufDiag * 0.88, 0.0, 1.0) * midSegClear * segPaintFade;

            if (microFade > 0.01 && distFromEnd > 5.5) {
              float bikeCenterX = 0.075 * roadWidthM;
              float bLocalY = (fract(vM / 26.0) - 0.5) * 26.0;
              if (abs(bLocalY) < 2.2) {
                float bSym = mkBikeSymbol(xMeters - bikeCenterX, bLocalY, fwX, fwV) * step(0.05, bikeGreenAlpha) * microFade;
                bikeWhiteMask = max(bikeWhiteMask, bSym * 0.92);
              }
            }
          }

          // 3. NYC DOT Red BUS ONLY Lane + White Border + MTA Diamond
          float busRedAlpha = 0.0;
          float busWhiteMask = 0.0;
          if (activeBus) {
            busRedAlpha = mkFilteredInterval(roadU, fwU, 0.805, 0.992) * lanePaintClear * mouthFeather * segPaintFade * 0.84;
            busWhiteMask = mkFilteredInterval(roadU, fwU, 0.794, 0.807) * midSegClear * segPaintFade;

            if (microFade > 0.01 && busRedAlpha > 0.05 && distFromEnd > 5.5) {
              float busCenterX = 0.900 * roadWidthM;
              float localBusV = (fract(vM / 28.0) - 0.5) * 28.0;
              float dX = abs(xMeters - busCenterX) / 0.52;
              float dY = abs(localBusV) / 1.45;
              float diamSdf = dX + dY;
              float dFw = max(max(fwX / 0.52, fwV / 1.45) * 1.2, 0.03);
              float outerD = 1.0 - smoothstep(1.0 - dFw, 1.0 + dFw, diamSdf);
              float innerD = 1.0 - smoothstep(0.68 - dFw, 0.68 + dFw, diamSdf);
              float busDiam = max(0.0, outerD - innerD) * midSegClear * microFade;
              busWhiteMask = max(busWhiteMask, busDiam);
            }
          }

          // 4. Curb Parking Dashes
          float parkDashMask = 0.0;
          if (hasLeftPark || hasRightPark) {
            float pDashLong = mkFilteredPulse(vM / 4.0, fwV / 4.0, 0.0, 1.55 / 4.0);
            if (hasLeftPark) {
              parkDashMask = max(parkDashMask, mkFilteredInterval(abs(xMeters - uParkL * roadWidthM), fwX, 0.0, 0.065) * pDashLong);
            }
            if (hasRightPark) {
              parkDashMask = max(parkDashMask, mkFilteredInterval(abs(xMeters - uParkR * roadWidthM), fwX, 0.0, 0.065) * pDashLong);
            }
            parkDashMask *= midSegClear * segPaintFade * 0.82;
          }

          // 5. Travel Lane Lines, Double Yellows, Park-Drive Lines & Strict >=22m / >=8.5m Arrows
          float yellowMask = 0.0;
          float whiteDashMask = 0.0;
          float expressEdgeMask = 0.0;
          float laneArrowMask = 0.0;

          if (isParkDrive) {
            if (!isPedestrian && roadWidthM >= 5.0) {
              float runnerOff = clamp(1.35, 0.85, roadWidthM * 0.22);
              float recLineR = mkFilteredInterval(abs((roadWidthM - xMeters) - runnerOff), fwX, 0.0, 0.055);
              float recLineL = (roadWidthM < 7.8) ? 0.0 : mkFilteredInterval(abs(xMeters - 0.45), fwX, 0.0, 0.048);
              float recDash = 0.0;
              if (roadWidthM >= 8.5) {
                float pDash = mkFilteredPulse(vM / 8.0, fwV / 8.0, 0.0, 2.2 / 8.0);
                recDash = mkFilteredInterval(abs((roadWidthM - xMeters) - 2.75), fwX, 0.0, 0.048) * pDash * 0.72;
              }
              expressEdgeMask = clamp(recLineR + recLineL * 0.72 + recDash, 0.0, 1.0) * mouthFeather * segPaintFade * 0.74;
            }
          } else if (isExpressway || allowUrbanPaint) {
            if (isExpressway) {
              float shOff = clamp(0.36, 0.22, roadWidthM * 0.075);
              float shL = suppressLeftEdge  ? 0.0 : mkFilteredInterval(abs(xMeters - shOff), fwX, 0.0, 0.085);
              float shR = suppressRightEdge ? 0.0 : mkFilteredInterval(abs((roadWidthM - xMeters) - shOff), fwX, 0.0, 0.085);
              expressEdgeMask = clamp(shL + shR, 0.0, 1.0) * mouthFeather * segPaintFade;
            }

            float dashPeriod = isExpressway ? 12.2 : 9.0;
            float dashDuty = isExpressway ? (3.2 / 12.2) : (3.0 / 9.0);
            float dashLong = mkFilteredPulse(vM / dashPeriod, fwV / dashPeriod, 0.0, dashDuty);

            if (!isOneWay) {
              float uCenter = 0.5 * (uTrafficL + uTrafficR);
              float xRelC = (roadU - uCenter) * roadWidthM;
              if (effLanes >= 2 || roadWidthM >= 7.6) {
                float yL = mkFilteredInterval(xRelC, fwX, -0.20, -0.065);
                float yR = mkFilteredInterval(xRelC, fwX,  0.065,  0.20);
                yellowMask = clamp(yL + yR, 0.0, 1.0) * midSegClear * segPaintFade;
              }
              int halfLanes = effLanes / 2;
              if (halfLanes >= 2) {
                for (int k = 1; k < 3; k++) {
                  if (k < halfLanes) {
                    float frac = float(k) / float(halfLanes);
                    float uDivL = mix(uTrafficL, uCenter, frac);
                    float uDivR = mix(uCenter, uTrafficR, frac);
                    float dL = mkFilteredInterval(abs(xMeters - uDivL * roadWidthM), fwX, 0.0, 0.075);
                    float dR = mkFilteredInterval(abs(xMeters - uDivR * roadWidthM), fwX, 0.0, 0.075);
                    whiteDashMask = max(whiteDashMask, max(dL, dR));
                  }
                }
                whiteDashMask *= dashLong * midSegClear * segPaintFade;
              }
              if (microFade > 0.01 && !isExpressway && !suppressArrows && halfLanes >= 2 && roadWidthM >= 11.0 && distFromEnd > 5.5) {
                float arrV = (fract(vM / 44.0) - 0.5) * 44.0;
                if (abs(arrV) < 2.6) {
                  float uLaneR = mix(uCenter, uTrafficR, 0.5);
                  float uLaneL = mix(uTrafficL, uCenter, 0.5);
                  float aR = mkLaneArrow(xMeters - uLaneR * roadWidthM,  arrV, fwX, fwV, 0.0);
                  float aL = mkLaneArrow(xMeters - uLaneL * roadWidthM, -arrV, fwX, fwV, 0.0);
                  laneArrowMask = max(aR, aL) * microFade * 0.86 * effAbrasion * smoothstep(5.4, 5.95, distFromEnd);
                }
              }
            } else {
              for (int k = 1; k < 6; k++) {
                if (k < effLanes) {
                  float uDiv = mix(uTrafficL, uTrafficR, float(k) / float(effLanes));
                  whiteDashMask = max(whiteDashMask, mkFilteredInterval(abs(xMeters - uDiv * roadWidthM), fwX, 0.0, 0.075));
                }
              }
              whiteDashMask *= dashLong * midSegClear * segPaintFade;

              if (microFade > 0.01 && !isExpressway && !suppressArrows && effLanes >= 2 && roadWidthM >= 8.5 && distFromEnd > 5.5) {
                float arrV = (fract((vM + 10.0) / 40.0) - 0.5) * 40.0;
                if (abs(arrV) < 2.6) {
                  float laneW_m = laneStepU * roadWidthM;
                  float lxArrow = (laneFrac - 0.5) * laneW_m;
                  float edgeSafe = step(0.08, laneFrac) * step(laneFrac, 0.92);
                  float isLeftmost = step(lanePosRaw, 1.0) * step(3.0, float(effLanes)) * step(2.85, laneW_m);
                  laneArrowMask = mkLaneArrow(lxArrow, arrV, fwX, fwV, isLeftmost)
                                * inTravelBand * edgeSafe * microFade * 0.86 * effAbrasion * smoothstep(5.4, 5.95, distFromEnd);
                }
              }
            }
          }

          // Composite markings cleanly (colored lane paint base -> yellow lines -> white lines/crosswalks/arrows)
          float baseLaneAlpha = max(bikeGreenAlpha, busRedAlpha);
          vec3 baseLaneCol = (bikeGreenAlpha >= busRedAlpha ? bikeGreen : busRed) * paintGrain;

          float effYellow = yellowMask * effAbrasion * 0.92;
          float totalWhite = clamp(
            crosswalkMask + stopBarMask + whiteDashMask + parkDashMask + bikeWhiteMask + busWhiteMask + expressEdgeMask + laneArrowMask,
            0.0, 1.0
          );
          float effWhite = totalWhite * effAbrasion * 0.90;

          markCol = baseLaneCol;
          markAlpha = baseLaneAlpha;
          if (effYellow > 0.004) {
            float newA = clamp(effYellow + markAlpha * (1.0 - effYellow), 0.0, 1.0);
            markCol = (yellowPaint * paintGrain * effYellow + markCol * markAlpha * (1.0 - effYellow)) / max(newA, 1e-4);
            markAlpha = newA;
          }
          if (effWhite > 0.004) {
            float newA = clamp(effWhite + markAlpha * (1.0 - effWhite), 0.0, 1.0);
            markCol = (whitePaint * paintGrain * effWhite + markCol * markAlpha * (1.0 - effWhite)) / max(newA, 1e-4);
            markAlpha = newA;
          }
          solidPaintWeight = clamp(effYellow + effWhite, 0.0, 1.0);
        }

        // Discard 100% of transparent asphalt gaps -> ZERO asphalt double-darkening!
        if (markAlpha < 0.008) discard;

        // Exact bit-identical world-space wet puddle & rain glazing so crosswalks, bike/bus lanes & dashes
        // NEVER slice through wet midnight neon reflections on roads.bin beneath them!
        float mkWetPuddle = mkEvalWetPuddle(vWorldPos.xz, mkAnisoFwW, effWet);
        float mkWetRefl = 0.24 * effWet + 0.76 * mkWetPuddle;
        float mkSkyRefl = 0.16 * effWet + 0.84 * mkWetPuddle;
        float mkMirrorScale = mix(0.92, 0.78, solidPaintWeight);

        markCol *= mix(1.0, mix(0.74, 0.94, solidPaintWeight), effWet);
        markCol *= mix(1.0, mix(0.82, 0.94, solidPaintWeight), mkWetPuddle);
        diffuseColor.rgb = markCol;
        diffuseColor.a = markAlpha;

        // Lean cross-chunk state (EXACTLY 8 floats -> 0 D3D11 register spill!)
        float mkDampRough = mix(mix(0.74, 0.58, solidPaintWeight), 0.20, effWet);
        float mkRough = mix(mkDampRough, 0.052, mkWetPuddle);
        float mkDampMetal = mix(0.03, 0.11, effWet);
        float mkMetal = mix(mkDampMetal, 0.28, mkWetPuddle);
        vec2 mkRip = mkEvalRainRippleBump(vWorldPos.xz, uTime, mkCamDist, mkMaxFwW, uRain, mkWetPuddle);
        vec3 mkBumpW = vec3(mkRip.x, 0.0, mkRip.y);
        vec3 mkEmissive = vec3(0.0);

        vec3 mkV = (cameraPosition - vWorldPos) / max(mkCamDist, 0.001);
        float mkFresnel = pow(max(1.0 - clamp(mkV.y, 0.0, 1.0), 1e-5), 3.0);
        float mkGrazing = smoothstep(0.62, 0.14, clamp(mkV.y, 0.0, 1.0));

        if (mkSkyRefl > 0.005) {
          float sunAlign = pow(max(dot(reflect(-mkV, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 1e-5), 22.0);
          vec3 puddleSky = uSkyTint * (0.24 + 0.44 * mkFresnel) * (1.0 - uNightFactor * 0.80);
          vec3 puddleSun = uSunColor * sunAlign * 0.54 * (1.0 - uNightFactor);
          mkEmissive += (puddleSky + puddleSun) * mkSkyRefl * 0.54 * mkMirrorScale;
        }

        // Unified continuous world-space night streetlamp pool + grazing-clamped neon reflections
        if (uNightFactor > 0.01) {
          vec4 lampInfo = mkEvalNightLampPool(vWorldPos.xz, mkAnisoFwW);
          vec3 streetLampCol = lampInfo.rgb;
          float roadNightPool = lampInfo.a * (isParkDrive ? 0.64 : 1.0);

          vec3 lampDiffuse = markCol * 2.1 * (0.34 + 0.16 * effWet) + vec3(0.20, 0.19, 0.16) * solidPaintWeight;
          float lampSpec = (0.10 * effWet + 0.34 * mkWetPuddle) * (0.16 + 0.84 * mkGrazing * (0.35 + 0.65 * mkFresnel)) * mkMirrorScale;
          mkEmissive += streetLampCol * roadNightPool * uNightFactor * (lampDiffuse + vec3(lampSpec));

          if (mkWetRefl > 0.005) {
            vec3 reflCol = mkEvalMidnightNeonCol(vWorldPos.xz, uTime);
            mkEmissive += reflCol * mkWetRefl * (0.04 + 0.62 * mkGrazing * (0.28 + 0.72 * mkFresnel)) * uNightFactor * 0.56 * mkMirrorScale;
          }
        }

        if (uCarLightOn > 0.005) {
          mkEmissive += mkEvalCarHeadlights(
            vWorldPos, nW, markCol, mkRough, mkWetPuddle, solidPaintWeight,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mkRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = mkMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(mkBumpW, mkBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(mkBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += mkEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uStreetDetailScale > 0.01 && uNightFactor < 0.98 && uCloudCover > 0.02) {
          float mkCld = mkEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= mkCld;
          reflectedLight.directSpecular *= mix(1.0, mkCld, 0.85);
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `if (uMistDensity > 0.001) {
          float mDist = length(cameraPosition - vWorldPos);
          if (mDist > 180.0) {
            float mAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
            float mDrift = 0.88 + 0.12 * mkSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
            float mFac = clamp(mAlt * smoothstep(180.0, 2200.0, mDist) * uMistDensity * 0.72 * mDrift, 0.0, 0.80);
            if (mFac > 0.001) {
              vec3 vRay = (vWorldPos - cameraPosition) / mDist;
              float sScat = pow(max(dot(vRay, normalize(uSunDir)), 1e-5), 4.0) * (1.0 - uNightFactor);
              vec3 mCol = mix(
                uSkyTint * 0.96 + vec3(0.05, 0.048, 0.042) * (1.0 - uNightFactor),
                uSunColor * 0.92,
                0.22 + 0.28 * sScat
              ) * mix(1.0, 0.20, uNightFactor);
              outgoingLight = mix(outgoingLight, mCol, mFac);
            }
          }
        }
        #include <opaque_fragment>`
      );
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

// Re-export modular sidewalk & park/plaza/median materials so existing imports remain 100% compatible!
export {
  createSidewalkMaterial,
  createSidewalkLandMaterial,
  createParkGroundMaterial,
  createPlazaMaterial,
  createMedianMaterial,
};
