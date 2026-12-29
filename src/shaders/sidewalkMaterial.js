import * as THREE from "three";

/**
 * Pure-Code GTA-7 NYC Zone-Aligned Poured Concrete Sidewalk, Beveled Granite Curb & Seawall PBR Material (v7)
 *
 * Renders `sidewalks.bin` (+0.44m raised 3D sidewalks + +16cm vertical granite curbs) AND `land.bin`
 * (Manhattan landmass + waterfront ashlar seawall + outer boroughs / NJ):
 * - **Geographic Zone-Adapted 5ft x 5ft (1.524m) Concrete Flagstones** (ZERO global 28.9° diagonal slicing!):
 *   * Midtown, Uptown, East Village, SoHo & FiDi Broadway: exact `+28.9°` Commissioners' Grid
 *     (`eX = (+0.8755, +0.4833)`, `eY = (-0.4833, +0.8755)` — fixed rotation sign so slabs & grates
 *     run DEAD PARALLEL to 5th Ave, 42nd St, and Greene St!).
 *   * West Village / Greenwich Village (`x < -1050, z in [1180..2480]`): local `-10°` Village grid!
 *   * Tribeca, West St, Battery Park City, Chinatown & LES (`z > 2420` outside SoHo): local `+14°` axis!
 *   * Clean distortion-free zone boundaries (zero swirl, zero double-grid ghosting!).
 * - **Zero Minecraft Pixel-Block Noise**: Replaced blocky `swHash(floor(vWorldPos.xz * 7.5))` sand grain
 *   with prime-rotated smooth value-noise concrete aggregate & fine broom finish (< 95m).
 * - **Distinct Beveled 1.20m Chiselled Manhattan Granite Curbs** (`abs(vWorldNrm.y) < 0.70`) with
 *   speckled smooth quartz/biotite grain, dark vertical mortar joints, sunlit top lip & splash grime.
 * - **AgX Cinematic Calibration**: Grounded weathered concrete albedo (`envMapIntensity: 0.88`), richer
 *   per-pour warmth, cleaner subtle wet rain sheen, unified world-space night lamp spill & live dual
 *   player-car headlights (`|dy| < 4.6m`).
 *
 * Strict GPU Safety: 0 conditional `fwidth()`, 0 unguarded `pow()`, 0 `atan()`, exactly 8 live
 * cross-chunk floats (0 D3D11 register spill), strict distance early-outs (< 165m)!
 */

const SIDEWALK_SHADOW_FADE_PARS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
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

function createSidewalkUniforms() {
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
  };
}

export function createSidewalkMaterial() {
  const uniforms = createSidewalkUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.03,
    envMapIntensity: 0.88,
  });

  mat.customProgramCacheKey = () => "nyc-gta-sidewalk-pbr-v12";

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

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSwUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSwUv = uv;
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
        varying vec2 vSwUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;

        float swHash(vec2 id) {
          vec2 q = floor(id + 0.5);
          vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float swSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = swHash(i);
          float b = swHash(i + vec2(1.0, 0.0));
          float c = swHash(i + vec2(0.0, 1.0));
          float d = swHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float swEvalCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
          vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
          float n = swSmoothNoise(cp) * 0.66 + swSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
          float c = clamp(cloudCover, 0.0, 1.0);
          float dapple = smoothstep(0.62 - c * 0.28, 0.90 - c * 0.16, n);
          return 1.0 - 0.16 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
        }

        // Exact bit-identical world-space rain puddle field shared with roadMaterial.js & parkGroundMaterial.js!
        float swEvalWetPuddle(vec2 worldXZ, float anisoFwW, float effWet) {
          if (effWet <= 0.005) return 0.0;
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 puv = worldXZ * 0.068;
          vec2 pWarp = vec2(
            swSmoothNoise(puv * 0.62 + vec2(11.3, 27.9)),
            swSmoothNoise((rotA * puv) * 0.62 + vec2(43.1, 17.7))
          ) - 0.5;
          vec2 puvW = puv + pWarp * 0.54;
          float pN1 = swSmoothNoise(puvW);
          float pN2 = swSmoothNoise((rotA * puvW) * 2.08 + vec2(31.7, 14.2));
          float pRaw = pN1 * 0.64 + pN2 * 0.36;
          float pFw = clamp(anisoFwW * 0.075, 0.055, 0.35);
          float pSharp = smoothstep(0.38 - pFw, 0.68 + pFw, pRaw);
          float pMask = mix(pSharp, 0.40, smoothstep(1.2, 4.5, anisoFwW));
          return pMask * effWet;
        }

        vec2 swEvalRainRippleBump(vec2 worldXZ, float t, float camDist, float maxFwW, float rainAmt, float wetPuddle) {
          if (rainAmt <= 0.05 || wetPuddle <= 0.08 || camDist >= 55.0) return vec2(0.0);
          float ripVis = (1.0 - smoothstep(22.0, 52.0, camDist))
                       * (1.0 - smoothstep(0.05, 0.20, maxFwW))
                       * clamp(rainAmt, 0.0, 1.0)
                       * smoothstep(0.08, 0.34, wetPuddle);
          if (ripVis <= 0.002) return vec2(0.0);
          vec2 rCell = floor(worldXZ * 1.45);
          vec2 rLocal = fract(worldXZ * 1.45) - 0.5;
          float rSeed = swHash(rCell);
          float rPhase = fract(t * 1.35 + rSeed * 7.3);
          float rRad = length(rLocal);
          float rDist = rRad - rPhase * 0.36;
          float cellEnv = smoothstep(0.48, 0.26, max(abs(rLocal.x), abs(rLocal.y)));
          float ring = sin(rDist * 42.0) * exp(-rDist * rDist * 105.0) * (1.0 - rPhase) * cellEnv * ripVis;
          vec2 rNorm = (rRad > 1e-4) ? (rLocal / rRad) : vec2(0.0);
          return rNorm * ring * 0.38;
        }

        vec4 swEvalNightLampPool(vec2 worldXZ, float anisoFwW) {
          vec2 lampUv = worldXZ / 28.0;
          vec2 baseCell = floor(lampUv - 0.5);
          vec2 lampF = lampUv - baseCell; // strictly in [0.5, 1.5]^2
          float lampSum = 0.0;
          for (int oy = 0; oy <= 1; oy++) {
            for (int ox = 0; ox <= 1; ox++) {
              vec2 nb = vec2(float(ox), float(oy));
              float ls = swHash(baseCell + nb + vec2(37.0, 91.0));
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
          float lampTone = swSmoothNoise(mGrid * 0.012);
          vec3 lampCol = mix(vec3(1.0, 0.70, 0.34), vec3(0.96, 0.85, 0.66), smoothstep(0.42, 0.76, lampTone));
          return vec4(lampCol, pool);
        }

        vec3 swEvalMidnightNeonCol(vec2 worldXZ, float t) {
          mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
          vec2 nUv = worldXZ * 0.038 + vec2(0.0, t * 0.014);
          float neonBand = swSmoothNoise(nUv) * 0.64
                         + swSmoothNoise((rotA * nUv) * 1.85 + vec2(17.3, 9.1)) * 0.36;
          vec2 mGrid = vec2(
             worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
            -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
          );
          float corridorNeon = swSmoothNoise(mGrid * vec2(0.028, 0.016) + vec2(5.7, 21.3));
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

        float swPulseIntegral(float x, float a, float w) {
          return floor(x) * w + clamp(fract(x) - a, 0.0, w);
        }

        float swFilteredPulse(float x, float fw, float a, float w) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float boxAvg = (swPulseIntegral(x + h, a, w) - swPulseIntegral(x - h, a, w)) / f;
          return mix(boxAvg, w, smoothstep(0.85, 2.0, f));
        }

        float swFilteredInterval(float x, float fw, float lo, float hi) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float a = clamp(x + h, lo, hi);
          float b = clamp(x - h, lo, hi);
          return max(0.0, a - b) / f;
        }

        vec3 swEvalCarHeadlights(
          vec3 worldPos,
          vec3 worldNrm,
          vec3 albedo,
          float rough,
          float wetPuddle,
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
          if (distFwd < -1.0 || distFwd > 54.0) return vec3(0.0);
          float distLat = dot(rel, right);
          if (abs(distLat) > 22.0) return vec3(0.0);

          float dFwdPos = max(distFwd, 0.05);
          float latL = distLat + 0.72;
          float latR = distLat - 0.72;
          float rL = sqrt(dFwdPos * dFwdPos + latL * latL);
          float rR = sqrt(dFwdPos * dFwdPos + latR * latR);
          float cosL = dFwdPos / max(rL, 0.1);
          float cosR = dFwdPos / max(rR, 0.1);

          float coneL = smoothstep(0.70, 0.94, cosL) * 0.60 + smoothstep(0.92, 0.992, cosL) * 0.72;
          float coneR = smoothstep(0.70, 0.94, cosR) * 0.60 + smoothstep(0.92, 0.992, cosR) * 0.72;
          float attL = 1.0 / (1.0 + 0.0055 * rL * rL + 0.045 * rL);
          float attR = 1.0 / (1.0 + 0.0055 * rR * rR + 0.045 * rR);
          float rangeFade = (1.0 - smoothstep(34.0, 52.0, distFwd)) * smoothstep(-0.6, 0.8, distFwd);
          float vertFade = 1.0 - smoothstep(1.8, 4.5, abs(dy));

          float beam = (coneL * attL + coneR * attR) * rangeFade * vertFade;
          if (beam <= 0.0005) return vec3(0.0);

          vec3 lDiff = vec3(carPos.x - worldPos.x, (carPos.y + 0.72) - worldPos.y, carPos.z - worldPos.z);
          vec3 toLight = lDiff / max(length(lDiff), 1e-4);
          float ndl = clamp(dot(worldNrm, toLight), 0.18, 1.0);

          vec3 vDiff = cameraPosition - worldPos;
          vec3 viewDir = vDiff / max(length(vDiff), 1e-4);
          vec3 hSum = toLight + viewDir;
          vec3 halfV = hSum / max(length(hSum), 1e-4);
          float clRough = clamp(rough, 0.05, 1.0);
          float specExp = mix(48.0, 6.0, clRough);
          float spec = pow(max(dot(worldNrm, halfV), 1e-5), specExp) * mix(0.60, 0.05, clRough);
          float wetBoost = 1.0 + wetPuddle * 1.45;

          float todGain = mix(0.30, 1.32, smoothstep(0.04, 0.55, nightFactor)) * clamp(carOn, 0.0, 2.0);
          return vec3(1.0, 0.94, 0.80) * beam * todGain * (albedo * (2.4 * ndl) + vec3(spec * 0.85 * wetBoost));
        }`
      )
      .replace("#include <shadowmap_pars_fragment>", SIDEWALK_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // =========================================================================
        // UNCONDITIONAL DERIVATIVES & GEOGRAPHIC ZONE-ADAPTED SIDEWALK GRID BASIS!
        // =========================================================================
        vec3 wallFw3 = min(fwidth(vWorldPos), vec3(10.0));
        vec2 swUvFw = min(fwidth(vSwUv), vec2(10.0));
        float swWorldFw = max(wallFw3.x, wallFw3.z);
        float swAnisoWorldFw = sqrt(max(min(wallFw3.x, wallFw3.z), 0.001) * swWorldFw);

        // Geographic district orientation selection (ZERO global 28.9-deg diagonal slicing!):
        //   Zone A (+28.9 deg): Midtown, Uptown, East Village, SoHo (Greene/Mercer/Bway), FiDi Broadway/Wall St
        //   Zone B (-10.0 deg): West Village / Greenwich Village (W 4th, Bleecker, Hudson, Perry)
        //   Zone C (+14.0 deg): Tribeca, West St, Battery Park City, Chinatown & Lower East Side
        float wWestVill = smoothstep(1120.0, 1340.0, vWorldPos.z)
                        * (1.0 - smoothstep(2320.0, 2540.0, vWorldPos.z))
                        * (1.0 - smoothstep(-1140.0, -940.0, vWorldPos.x));
        float inSohoCore = smoothstep(2440.0, 2660.0, vWorldPos.z)
                         * (1.0 - smoothstep(3220.0, 3440.0, vWorldPos.z))
                         * smoothstep(-1680.0, -1480.0, vWorldPos.x)
                         * (1.0 - smoothstep(-1060.0, -880.0, vWorldPos.x));
        float inFidiBway = smoothstep(3920.0, 4180.0, vWorldPos.z)
                         * (1.0 - smoothstep(4680.0, 4920.0, vWorldPos.z))
                         * smoothstep(-2340.0, -2140.0, vWorldPos.x)
                         * (1.0 - smoothstep(-1880.0, -1680.0, vWorldPos.x));
        float wLowerGrid = smoothstep(2400.0, 2640.0, vWorldPos.z)
                         * (1.0 - max(inSohoCore, inFidiBway));

        // Select undistorted constant orthonormal basis per geographic zone + clean boundary seam fade
        vec2 zoneEx = vec2(0.8755, 0.4833);  // +28.9 deg East crosstown
        vec2 zoneEy = vec2(-0.4833, 0.8755); // +28.9 deg South avenue
        float zoneEdgeFade = 1.0;

        if (wWestVill >= 0.5 && wWestVill >= wLowerGrid) {
          zoneEx = vec2(0.9848, -0.1736); // -10.0 deg West Village local axis
          zoneEy = vec2(0.1736,  0.9848);
          zoneEdgeFade = smoothstep(0.50, 0.64, wWestVill);
        } else if (wLowerGrid >= 0.5) {
          zoneEx = vec2(0.9703,  0.2419); // +14.0 deg Tribeca / Chinatown / LES / Battery local axis
          zoneEy = vec2(-0.2419, 0.9703);
          zoneEdgeFade = smoothstep(0.50, 0.64, wLowerGrid);
        } else {
          float nearAlt = max(wWestVill, wLowerGrid);
          zoneEdgeFade = 1.0 - smoothstep(0.36, 0.50, nearAlt);
        }

        // Exact local-zone meters & 5ft x 5ft (1.524m) NYC DOT poured concrete flagstone grid!
        vec2 zoneMeters = vec2(dot(vWorldPos.xz, zoneEx), dot(vWorldPos.xz, zoneEy));
        vec2 slabGrid = zoneMeters / 1.524;
        // Analytical unconditional projected filter widths (ZERO conditional fwidth!)
        vec2 zoneMeterFw = min(max(vec2(
          abs(zoneEx.x) * wallFw3.x + abs(zoneEx.y) * wallFw3.z,
          abs(zoneEy.x) * wallFw3.x + abs(zoneEy.y) * wallFw3.z
        ) * 1.15, vec2(0.002)), vec2(15.0));
        vec2 slabFw = min(max(zoneMeterFw / 1.524, vec2(0.0018)), vec2(10.0));
        float zoneMeterAnisoFw = sqrt(max(min(zoneMeterFw.x, zoneMeterFw.y), 0.001) * max(zoneMeterFw.x, zoneMeterFw.y));
        float slabAnisoFw = sqrt(max(min(slabFw.x, slabFw.y), 0.001) * max(slabFw.x, slabFw.y));

        mat2 swRotA = mat2(0.80, -0.60, 0.60, 0.80);
        vec3 nW = normalize(vWorldNrm);
        float camDist = length(cameraPosition - vWorldPos);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        // Lean cross-chunk state (EXACTLY 8 floats live past color_fragment -> 0 D3D11 register spill!)
        float swRough = 0.86;
        float swMetal = 0.03;
        vec3 swBumpW = vec3(0.0);
        vec3 swEmissive = vec3(0.0);

        bool inManhattanBounds = (
          vWorldPos.x > -3600.0 && vWorldPos.x < 6800.0 &&
          vWorldPos.z > -15800.0 && vWorldPos.z < 6400.0
        );
        bool isAdaYellow = inManhattanBounds && (diffuseColor.r > 0.55) && (diffuseColor.g > 0.38)
                        && (diffuseColor.b < 0.28) && ((diffuseColor.r - diffuseColor.b) > 0.26);
        // Strictly match sidewalks.bin (SW_TOP_COL [196,193,186]) & uncovered land.bin Manhattan concrete lots
        // (CONCRETE_COL [196,193,186]) identically while excluding dark sub-surface asphalt/park backing!
        bool isManhattanConcrete = inManhattanBounds && (diffuseColor.r > 0.25) && (isAdaYellow || (diffuseColor.r >= diffuseColor.g - 0.008));
        bool isSidewalkCurb = isManhattanConcrete && (diffuseColor.r > 0.60);

        float swWetPuddle = 0.0;
        float swMirrorScale = 0.0;
        bool isSubAsphaltBack = false;
        vec3 swSurfCol = diffuseColor.rgb;

        if (abs(nW.y) >= 0.70 && isManhattanConcrete) {
          // =========================================================================
          // RAISED +0.44m NYC POURED CONCRETE SIDEWALK TOP (5ft x 5ft = 1.524m Slabs!)
          // =========================================================================
          if (isAdaYellow) {
            vec3 adaBase = vec3(0.62, 0.40, 0.028);
            float domeFw = max(max(zoneMeterFw.x, zoneMeterFw.y) / 0.095, 0.015);
            float domeVis = (1.0 - smoothstep(32.0, 88.0, camDist)) * (1.0 - smoothstep(0.18, 0.52, domeFw));
            if (domeVis > 0.005) {
              vec2 dCell = fract(zoneMeters / 0.095) - 0.5;
              float dRad = length(dCell);
              float domeCap = (1.0 - smoothstep(0.24, 0.34, dRad)) * domeVis;
              float domeRim = smoothstep(0.24, 0.36, dRad) * (1.0 - smoothstep(0.36, 0.48, dRad)) * domeVis;
              adaBase *= mix(0.86, 1.18, domeCap) * mix(1.0, 0.74, domeRim);
              vec2 dGrad = dCell * (1.0 - smoothstep(0.10, 0.36, dRad)) * domeVis * 1.12;
              swBumpW = vec3(zoneEx.x, 0.0, zoneEx.y) * dGrad.x + vec3(zoneEy.x, 0.0, zoneEy.y) * dGrad.y;
            }
            swWetPuddle = swEvalWetPuddle(vWorldPos.xz, swAnisoWorldFw, effWet);
            swMirrorScale = 0.55;
            adaBase *= mix(1.0, 0.78, effWet) * mix(1.0, 0.88, swWetPuddle);
            swSurfCol = adaBase;
            swRough = mix(mix(0.62, 0.24, effWet), 0.08, swWetPuddle);
            swMetal = mix(mix(0.02, 0.08, effWet), 0.20, swWetPuddle);
            swBumpW *= (1.0 - swWetPuddle * 0.75);
          } else {
            // Grounded AgX-calibrated weathered NYC concrete (rich warm/cool pour variation + lot-scale slabs out to 260m aerial!)
            float macroPour = swSmoothNoise(vWorldPos.xz * 0.036) * 0.56
                            + swSmoothNoise((swRotA * vWorldPos.xz) * 0.12 + vec2(17.3, 41.9)) * 0.44;
            // Multi-slab concrete pour-lot variation (6.1m x 6.1m NYC storefront replacement pours visible from 120-260m aerial!)
            vec2 lotGrid = slabGrid * 0.25;
            vec2 lotId = floor(lotGrid);
            float lotSeed = swHash(lotId + vec2(31.0, 79.0));
            float lotVis = (1.0 - smoothstep(230.0, 380.0, camDist)) * zoneEdgeFade;
            vec2 lotFw = slabFw * 0.25;
            float lotSeam = clamp(
              swFilteredPulse(lotGrid.x, lotFw.x, 0.0, 0.018) + swFilteredPulse(lotGrid.y, lotFw.y, 0.0, 0.018),
              0.0, 1.0
            ) * (1.0 - smoothstep(0.18, 0.56, slabAnisoFw * 0.25)) * lotVis;

            vec3 concCool = vec3(0.220, 0.225, 0.233);
            vec3 concWarm = vec3(0.292, 0.278, 0.256);
            vec3 concBase = mix(concCool, concWarm, smoothstep(0.18, 0.82, macroPour));
            vec3 lotTint = mix(vec3(0.93, 0.96, 1.01), vec3(1.06, 1.01, 0.93), fract(lotSeed * 5.7));
            float lotTone = 0.90 + 0.20 * lotSeed;
            concBase *= mix(vec3(1.0), lotTint * lotTone, lotVis * 0.58);
            concBase *= mix(1.0, 0.78, lotSeam * 0.55);

            // Subtle pedestrian avenue-corridor wear polish & curb-edge urban patina
            float wearWave = swSmoothNoise(vec2(zoneMeters.x * 0.24, zoneMeters.y * 0.060));
            float wearMask = smoothstep(0.32, 0.76, wearWave);
            concBase *= mix(0.94, 1.06, wearMask);

            float slabRough = mix(0.90, 0.76, wearMask * 0.58);
            float hardwareMask = 0.0;

            // 5ft x 5ft (1.524m) Concrete Flagstones, Expansion Grooves & Smooth Aggregate — CRISP OUT TO 260m AERIAL & GRAZING DRIVING!
            if (camDist < 290.0) {
              float slabVis = (1.0 - smoothstep(190.0, 285.0, camDist))
                            * (1.0 - smoothstep(0.32, 0.78, slabAnisoFw))
                            * zoneEdgeFade;
              vec2 localBump = vec2(0.0);

              if (slabVis > 0.005) {
                // Distance-adaptive AA expansion groove width (4.8cm close -> 8.5cm at 140-260m aerial so grid stays crisp!)
                float jointW = mix(0.032, 0.056, smoothstep(0.04, 0.28, slabAnisoFw));
                float jx = swFilteredPulse(slabGrid.x, slabFw.x, 0.0, jointW);
                float jy = swFilteredPulse(slabGrid.y, slabFw.y, 0.0, jointW);
                float jointMask = clamp(jx + jy, 0.0, 1.0);

                float bx = swFilteredPulse(slabGrid.x, slabFw.x, jointW, 0.026);
                float by = swFilteredPulse(slabGrid.y, slabFw.y, jointW, 0.026);
                float bevelMask = clamp(bx + by, 0.0, 1.0) * (1.0 - jointMask);

                // Per-slab concrete pour tone, warm/cool hue variation & ~11% paler replacement flags
                vec2 flagId = floor(slabGrid);
                float flagRand = swHash(flagId);
                float batchRand = swHash(floor(slabGrid * 0.25) + vec2(13.0, 37.0));
                float isFreshSlab = step(0.89, flagRand);
                float slabTone = mix(0.85 + 0.26 * flagRand, 1.15, isFreshSlab * 0.72)
                               * (0.92 + 0.16 * batchRand);
                vec3 slabTint = mix(vec3(0.95, 0.98, 1.02), vec3(1.05, 1.00, 0.93), fract(flagRand * 7.3));

                concBase *= mix(vec3(1.0), slabTint * slabTone, slabVis * 0.92);
                concBase *= mix(1.0, 0.44, jointMask * slabVis);
                concBase *= mix(1.0, 1.11, bevelMask * slabVis * 0.82);
                slabRough = mix(slabRough, mix(0.76, 0.94, fract(flagRand * 13.7)), slabVis * 0.68);
                slabRough = mix(slabRough, 0.96, jointMask * slabVis);

                // Micro-normal relief along 5ft x 5ft expansion groove edges
                vec2 gf = fract(slabGrid);
                float grooveGradX = (swFilteredPulse(slabGrid.x, slabFw.x, 0.028, 0.040)
                                  - swFilteredPulse(slabGrid.x, slabFw.x, 0.960, 0.040));
                float grooveGradY = (swFilteredPulse(slabGrid.y, slabFw.y, 0.028, 0.040)
                                  - swFilteredPulse(slabGrid.y, slabFw.y, 0.960, 0.040));
                float bumpStrength = slabVis * (1.0 - smoothstep(75.0, 185.0, camDist)) * 0.40;
                localBump += vec2(grooveGradX, grooveGradY) * bumpStrength;

                // Hairline weathered concrete slab stress cracks on ~16% of slabs (< 85m)
                if (camDist < 85.0 * uStreetDetailScale && flagRand > 0.16 && flagRand < 0.32) {
                  float crackVis = (1.0 - smoothstep(42.0, 82.0, camDist))
                                 * (1.0 - smoothstep(0.08, 0.32, slabAnisoFw));
                  float diag = (fract(flagRand * 23.1) > 0.5)
                    ? (gf.x - gf.y * 0.85 - 0.12)
                    : (gf.x + gf.y * 0.75 - 0.88);
                  float wobble = (swSmoothNoise(zoneMeters * 2.2) - 0.5) * 0.14;
                  float cFw = max(slabAnisoFw * 1.4, 0.008);
                  float hCrack = (1.0 - smoothstep(0.005, 0.005 + cFw, abs(diag + wobble))) * crackVis;
                  concBase *= mix(1.0, 0.64, hCrack * 0.70);
                }

                // NYC Sidewalk Hardware (< 115m, core Manhattan): Subway Vent Grates + Cellar/Utility Plates!
                if (camDist < 115.0 * uStreetDetailScale && vWorldPos.z > -4800.0 && vWorldPos.z < 5200.0 && zoneEdgeFade > 0.65) {
                  float hwVis = (1.0 - smoothstep(52.0, 112.0, camDist))
                              * (1.0 - smoothstep(0.10, 0.42, zoneMeterAnisoFw));
                  if (hwVis > 0.005) {
                    // A. Flush Cast-Iron NYC Subway Sidewalk Ventilation Grates (aligned to local zone slabs!)
                    vec2 gCellSize = vec2(18.288, 24.384);
                    vec2 gCell = floor(zoneMeters / gCellSize);
                    float gSeed = swHash(gCell + vec2(71.0, 137.0));
                    if (gSeed > 0.84) {
                      vec2 gLocal = fract(zoneMeters / gCellSize) * gCellSize;
                      vec2 gCtr = vec2(
                        (floor(2.0 + 7.0 * fract(gSeed * 19.3)) + 0.5) * 1.524,
                        (floor(3.0 + 10.0 * fract(gSeed * 37.7)) + 0.5) * 1.524
                      );
                      vec2 gD = abs(gLocal - gCtr);
                      float gOpen = swFilteredInterval(gD.x, zoneMeterFw.x, 0.0, 0.62)
                                  * swFilteredInterval(gD.y, zoneMeterFw.y, 0.0, 2.05);
                      float gRim = clamp(
                        swFilteredInterval(gD.x, zoneMeterFw.x, 0.0, 0.72)
                        * swFilteredInterval(gD.y, zoneMeterFw.y, 0.0, 2.15) - gOpen,
                        0.0, 1.0
                      );
                      float ribFw = max((zoneMeterFw.y / 0.082) * 1.15, 0.015);
                      float ribVis = (1.0 - smoothstep(0.22, 0.62, ribFw)) * hwVis;
                      float ribs = swFilteredPulse(gLocal.y / 0.082, ribFw, 0.0, 0.42);
                      float crossFw = max((zoneMeterFw.x / 0.31) * 1.15, 0.015);
                      float crossBar = swFilteredPulse(gLocal.x / 0.31, crossFw, 0.0, 0.14)
                                     * (1.0 - smoothstep(0.24, 0.65, crossFw));
                      float grateBar = clamp(mix(0.42, clamp(ribs + crossBar, 0.0, 1.0), ribVis), 0.0, 1.0);
                      vec3 grateCol = mix(vec3(0.008, 0.010, 0.013), vec3(0.078, 0.084, 0.092), grateBar);
                      concBase = mix(concBase, vec3(0.122, 0.128, 0.135), gRim * hwVis * 0.94);
                      concBase = mix(concBase, grateCol, gOpen * hwVis * 0.96);
                      hardwareMask = max(hardwareMask, clamp(gOpen + gRim * 0.85, 0.0, 1.0) * hwVis);
                    }

                    // B. Diamond-Plate Metal Cellar Doors & Con Ed Sidewalk Utility Vault Plates
                    vec2 vCellSize = vec2(15.24, 15.24);
                    vec2 vCell = floor(zoneMeters / vCellSize);
                    float vSeed = swHash(vCell + vec2(211.0, 89.0));
                    if (vSeed > 0.83 && hardwareMask < 0.05) {
                      vec2 vLocal = fract(zoneMeters / vCellSize) * vCellSize;
                      vec2 vCtr = vec2(
                        (floor(2.0 + 6.0 * fract(vSeed * 17.1)) + 0.5) * 1.524,
                        (floor(2.0 + 6.0 * fract(vSeed * 43.3)) + 0.5) * 1.524
                      );
                      vec2 vD = vLocal - vCtr;
                      vec2 vAbs = abs(vD);
                      float plateHalfX = (vSeed > 0.91) ? 0.68 : 0.46;
                      float plateHalfY = (vSeed > 0.91) ? 0.84 : 0.46;
                      float inPlate = swFilteredInterval(vAbs.x, zoneMeterFw.x, 0.0, plateHalfX)
                                    * swFilteredInterval(vAbs.y, zoneMeterFw.y, 0.0, plateHalfY);
                      float plateRim = clamp(
                        swFilteredInterval(vAbs.x, zoneMeterFw.x, 0.0, plateHalfX + 0.07)
                        * swFilteredInterval(vAbs.y, zoneMeterFw.y, 0.0, plateHalfY + 0.07) - inPlate,
                        0.0, 1.0
                      );
                      if ((inPlate + plateRim) > 0.01) {
                        float centerSeam = swFilteredInterval(vAbs.x, zoneMeterFw.x, 0.0, 0.022) * inPlate * step(0.91, vSeed);
                        float diaFw = max((max(zoneMeterFw.x, zoneMeterFw.y) / 0.11) * 1.15, 0.02);
                        float diaVis = (1.0 - smoothstep(0.22, 0.62, diaFw)) * hwVis;
                        float dia = swFilteredPulse((vD.x + vD.y) / 0.11, diaFw, 0.0, 0.25)
                                  * swFilteredPulse((vD.x - vD.y) / 0.11, diaFw, 0.0, 0.25) * diaVis;
                        vec3 steelCol = mix(vec3(0.068, 0.074, 0.082), vec3(0.145, 0.152, 0.160), 0.35 + 0.65 * dia);
                        steelCol *= mix(1.0, 0.35, centerSeam);
                        concBase = mix(concBase, vec3(0.045, 0.048, 0.052), plateRim * hwVis * 0.92);
                        concBase = mix(concBase, steelCol, inPlate * hwVis * 0.94);
                        hardwareMask = max(hardwareMask, clamp(inPlate + plateRim * 0.7, 0.0, 1.0) * hwVis);
                      }
                    }
                  }
                }
              }

              // Fine broom-finished concrete sand aggregate & medium concrete stipple (silky smooth noise, grazing-crisp!)
              if (camDist < 190.0 * uStreetDetailScale) {
                float medGrainVis = (1.0 - smoothstep(95.0, 185.0, camDist))
                                  * (1.0 - smoothstep(0.18, 0.58, swAnisoWorldFw * 2.2));
                if (medGrainVis > 0.005) {
                  float speck = swSmoothNoise(vWorldPos.xz * 2.1 + vec2(3.7, 11.2));
                  float coarseAgg = swSmoothNoise((swRotA * vWorldPos.xz) * 0.85 + vec2(19.1, 7.3));
                  concBase *= mix(1.0, (0.91 + 0.18 * speck) * (0.94 + 0.12 * coarseAgg), medGrainVis * 0.64);
                  localBump += (vec2(speck, coarseAgg) - 0.5) * medGrainVis * 0.08;
                }
                if (camDist < 105.0) {
                  float grainVis = (1.0 - smoothstep(42.0, 105.0, camDist))
                                 * (1.0 - smoothstep(0.16, 0.54, swAnisoWorldFw * 5.0));
                  if (grainVis > 0.005) {
                    float sandFine = swSmoothNoise((swRotA * vWorldPos.xz) * 14.5 + vec2(5.1, 19.3));
                    float broomFw = max((zoneMeterFw.y / 0.075) * 1.15, 0.02);
                    float broom = swFilteredPulse(zoneMeters.y / 0.075, broomFw, 0.0, 0.45)
                                * (1.0 - smoothstep(0.22, 0.65, broomFw)) * zoneEdgeFade;
                    concBase *= mix(1.0, (0.90 + 0.20 * sandFine) * mix(0.97, 1.03, broom), grainVis * 0.58);
                    localBump += (vec2(sandFine, 1.0 - sandFine) - 0.5) * grainVis * 0.08;
                  }
                }
              }

              swBumpW = vec3(zoneEx.x, 0.0, zoneEx.y) * localBump.x + vec3(zoneEy.x, 0.0, zoneEy.y) * localBump.y;
            }

            swRough = mix(slabRough, 0.34, hardwareMask);
            swMetal = mix(0.03, 0.70, hardwareMask);

            // Exact bit-identical world-space wet puddles & seamless rain glazing (0.78x concrete mirror!)
            swMirrorScale = 0.78 * (1.0 - hardwareMask * 0.65);
            if (effWet > 0.005) {
              float rawSwPud = swEvalWetPuddle(vWorldPos.xz, swAnisoWorldFw, effWet);
              swWetPuddle = rawSwPud * (1.0 - hardwareMask * 0.75);
              concBase *= mix(1.0, 0.70, effWet * (1.0 - hardwareMask * 0.4));
              concBase *= mix(1.0, 0.84, swWetPuddle);
              swRough = mix(mix(swRough, 0.25, effWet), 0.055, swWetPuddle);
              float swDampMetal = mix(swMetal, max(swMetal, 0.10), effWet);
              swMetal = mix(swDampMetal, max(swDampMetal, 0.26), swWetPuddle);
              swBumpW *= (1.0 - swWetPuddle * 0.88);
              vec2 swRip = swEvalRainRippleBump(vWorldPos.xz, uTime, camDist, swWorldFw, uRain, swWetPuddle) * 0.80;
              swBumpW += vec3(swRip.x, 0.0, swRip.y);
            }

            swSurfCol = concBase;
          }
        } else if (abs(nW.y) < 0.70 && isSidewalkCurb) {
          // =========================================================================
          // DISTINCT BEVELED MANHATTAN GREY GRANITE CURBS (1.20m Chiselled Blocks!)
          // =========================================================================
          vec3 horizN = normalize(vec3(nW.x, 0.0, nW.z) + vec3(1e-5, 0.0, 0.0));
          vec3 curbT = vec3(-horizN.z, 0.0, horizN.x);
          float curbAlongM = dot(vWorldPos.xz, curbT.xz);
          float curbFwAlong = max(abs(horizN.z) * wallFw3.x + abs(horizN.x) * wallFw3.z, 0.002);

          float curbBlock = curbAlongM / 1.20;
          float curbFwX = max((curbFwAlong / 1.20) * 1.15, 0.003);
          float curbFracY = clamp(vSwUv.y / 0.20, 0.0, 1.0);
          float curbFwY = max((swUvFw.y / 0.20) * 1.15, 0.012);

          vec3 graniteCol = vec3(0.220, 0.217, 0.211);
          float curbBumpH = 0.0;
          float curbBumpV = 0.0;

          if (camDist < 240.0 * uStreetDetailScale) {
            float curbVis = (1.0 - smoothstep(140.0, 235.0, camDist))
                          * (1.0 - smoothstep(0.20, 0.60, curbFwX));
            if (curbVis > 0.005) {
              float curbJoint = swFilteredPulse(curbBlock, curbFwX, 0.0, 0.036);
              float curbLineId = floor(dot(vWorldPos.xz, horizN.xz) * 0.35 + 0.5);
              float blkSeed = swHash(vec2(floor(curbBlock), curbLineId));
              vec3 blkTint = mix(vec3(0.95, 0.96, 1.00), vec3(1.04, 1.01, 0.95), fract(blkSeed * 9.7));
              graniteCol *= mix(vec3(1.0), blkTint * (0.84 + 0.30 * blkSeed), curbVis * 0.92);
              graniteCol *= mix(1.0, 0.44, curbJoint * curbVis);

              curbBumpH = (swFilteredPulse(curbBlock, curbFwX, 0.030, 0.038)
                        - swFilteredPulse(curbBlock, curbFwX, 0.962, 0.038)) * curbVis * 0.46;

              // Smooth speckled Manhattan granite quartz/biotite grain (< 72m, zero blocky floor pixels!)
              if (camDist < 72.0) {
                float granVis = (1.0 - smoothstep(24.0, 70.0, camDist))
                              * (1.0 - smoothstep(0.16, 0.54, swAnisoWorldFw * 5.8));
                float qz = swSmoothNoise(vec2(curbAlongM * 18.0, curbFracY * 12.0));
                float mica = smoothstep(0.76, 0.94, qz);
                graniteCol *= mix(1.0, mix(0.84 + 0.30 * qz, 1.28, mica * 0.52), granVis * 0.65);
              }
            }
          }

          float topBevel = swFilteredInterval(curbFracY, curbFwY, 0.78, 1.02)
                         * (1.0 - smoothstep(165.0, 290.0, camDist));
          graniteCol *= mix(1.0, 1.32, topBevel);
          curbBumpV = topBevel * 0.54;

          float splashGrime = 1.0 - smoothstep(0.14, 0.46, curbFracY);
          float grimeMod = 0.84 + 0.32 * swSmoothNoise(vec2(curbAlongM * 0.55, 7.3));
          graniteCol *= mix(1.0, 0.50 * grimeMod, splashGrime * 0.92);

          graniteCol *= mix(1.0, 0.72, effWet * (0.72 + 0.28 * splashGrime));
          swSurfCol = graniteCol;
          swRough = mix(mix(0.76, 0.48, topBevel * 0.72), 0.22, effWet);
          swMetal = mix(0.06, 0.16, effWet * 0.65);
          swBumpW = curbT * curbBumpH + vec3(0.0, curbBumpV, 0.0);
        } else if (abs(nW.y) < 0.70) {
          // =========================================================================
          // WATERFRONT ASHLAR GRANITE SEAWALL (land.bin shoreline skirt)
          // =========================================================================
          vec3 horizN = normalize(vec3(nW.x, 0.0, nW.z) + vec3(1e-5, 0.0, 0.0));
          float wallAlongM = dot(vWorldPos.xz, vec2(-horizN.z, horizN.x));
          float wallFwAlong = max(abs(horizN.z) * wallFw3.x + abs(horizN.x) * wallFw3.z, 0.002);
          float courseY = vWorldPos.y / 0.65;
          float courseFwY = max((wallFw3.y / 0.65) * 1.15, 0.002);
          float rowIdx = floor(courseY);
          float blockX = (wallAlongM + mod(rowIdx, 2.0) * 0.90) / 1.80;
          float blockFwX = max((wallFwAlong / 1.80) * 1.15, 0.002);

          vec3 wallCol = diffuseColor.rgb * 0.46;
          if (camDist < 420.0) {
            float seawallVis = (1.0 - smoothstep(140.0, 400.0, camDist))
                             * (1.0 - smoothstep(0.20, 0.60, max(blockFwX, courseFwY)));
            float mortar = clamp(
              swFilteredPulse(courseY, courseFwY, 0.0, 0.055) + swFilteredPulse(blockX, blockFwX, 0.0, 0.032),
              0.0, 1.0
            );
            float blockTone = 0.90 + 0.20 * swHash(vec2(floor(blockX), rowIdx));
            wallCol *= mix(1.0, blockTone, seawallVis * 0.85) * mix(1.0, 0.64, mortar * seawallVis);
          }
          float tidalWet = 1.0 - smoothstep(-0.2, 0.95, vWorldPos.y);
          wallCol *= mix(1.0, 0.56, tidalWet) * mix(1.0, 0.80, effWet * 0.75);
          swSurfCol = wallCol;
          swRough = mix(0.84, 0.24, max(tidalWet * 0.85, effWet * 0.6));
        } else {
          // Liberty Island lush green park pedestal + dark sub-surface asphalt/park seam backing under roads/parks
          bool isGreenTurf = (diffuseColor.g > diffuseColor.r + 0.04) && (diffuseColor.g > 0.25);
          float bN = swSmoothNoise(vWorldPos.xz * 0.045) * 0.58 + swSmoothNoise((swRotA * vWorldPos.xz) * 0.16 + vec2(9.1, 21.4)) * 0.42;
          if (isGreenTurf) {
            float fineTurf = swSmoothNoise(vWorldPos.xz * 0.85 + vec2(3.7, 17.2));
            swSurfCol = diffuseColor.rgb * 0.52 * (0.86 + 0.24 * bN) * (0.94 + 0.12 * fineTurf) * mix(1.0, 0.78, effWet * 0.75);
            swRough = mix(0.92, 0.56, effWet);
          } else {
            // Sub-surface dark asphalt / park backing strictly beneath compiled roads.bin & parks.bin
            // Match roadMaterial.js wet puddle/reflection identically so sub-pixel curb/road slivers are 100% invisible!
            isSubAsphaltBack = inManhattanBounds;
            swSurfCol = diffuseColor.rgb * 0.48 * (0.92 + 0.16 * bN) * mix(1.0, 0.64, effWet);
            swRough = mix(0.88, 0.22, effWet);
            if (isSubAsphaltBack && effWet > 0.005) {
              swWetPuddle = swEvalWetPuddle(vWorldPos.xz, swAnisoWorldFw, effWet);
              swMirrorScale = 1.00;
              swSurfCol *= mix(1.0, 0.80, swWetPuddle);
              swRough = mix(swRough, 0.045, swWetPuddle);
              swMetal = mix(mix(0.04, 0.12, effWet), 0.30, swWetPuddle);
              vec2 bkRip = swEvalRainRippleBump(vWorldPos.xz, uTime, camDist, swWorldFw, uRain, swWetPuddle);
              swBumpW += vec3(bkRip.x, 0.0, bkRip.y);
            }
          }
        }

        diffuseColor.rgb = swSurfCol;

        // Unified world-space wet puddle sky/sun + night streetlamp pool + Midnight Neon reflections!
        // Flows 100% seamlessly across street -> crosswalk -> granite curb -> concrete sidewalk!
        vec3 swV = (cameraPosition - vWorldPos) / max(camDist, 0.001);
        float swFres = pow(max(1.0 - clamp(swV.y, 0.0, 1.0), 1e-5), 3.0);
        float swGrazing = smoothstep(0.62, 0.14, clamp(swV.y, 0.0, 1.0));
        float swWetRefl = (0.24 * effWet + 0.76 * swWetPuddle) * swMirrorScale;
        float swSkyRefl = (0.16 * effWet + 0.84 * swWetPuddle) * swMirrorScale;

        if (swSkyRefl > 0.005) {
          float swSunGlint = pow(max(dot(reflect(-swV, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 1e-5), 22.0);
          vec3 swSkyGlint = uSkyTint * (0.24 + 0.44 * swFres) * (1.0 - uNightFactor * 0.80);
          vec3 swSunCol = uSunColor * swSunGlint * 0.54 * (1.0 - uNightFactor);
          swEmissive += (swSkyGlint + swSunCol) * swSkyRefl * 0.54;
        }
        if (uNightFactor > 0.01 && (isManhattanConcrete || isSubAsphaltBack)) {
          vec4 lampInfo = swEvalNightLampPool(vWorldPos.xz, swAnisoWorldFw);
          vec3 streetLampCol = lampInfo.rgb;
          float swNightPool = lampInfo.a;
          vec3 swLampDiffuse = isSubAsphaltBack
            ? (mix(swSurfCol, vec3(0.14), 0.12) * 2.4 * (0.34 + 0.16 * effWet))
            : (swSurfCol * 1.15 * (0.34 + 0.16 * effWet));
          float swLampSpec = (0.10 * effWet + 0.34 * swWetPuddle) * (0.16 + 0.84 * swGrazing * (0.35 + 0.65 * swFres)) * swMirrorScale;
          swEmissive += streetLampCol * swNightPool * uNightFactor * (swLampDiffuse + vec3(swLampSpec));

          if (swWetRefl > 0.005) {
            vec3 reflCol = swEvalMidnightNeonCol(vWorldPos.xz, uTime);
            swEmissive += reflCol * swWetRefl * (0.04 + 0.62 * swGrazing * (0.28 + 0.72 * swFres)) * uNightFactor * 0.52;
          } else if (abs(nW.y) < 0.70 && isSidewalkCurb && effWet > 0.005) {
            // Subtle wet neon bounce on vertical granite curb face bridging street & sidewalk pools!
            vec3 curbNeon = swEvalMidnightNeonCol(vWorldPos.xz, uTime);
            swEmissive += curbNeon * effWet * 0.12 * uNightFactor;
          }
        }
        if (uCarLightOn > 0.005) {
          swEmissive += swEvalCarHeadlights(
            vWorldPos, nW, swSurfCol, swRough, swWetPuddle,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = swRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = swMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(swBumpW, swBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(swBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += swEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uStreetDetailScale > 0.01 && uNightFactor < 0.98 && uCloudCover > 0.02) {
          float swCld = swEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= swCld;
          reflectedLight.directSpecular *= mix(1.0, swCld, 0.85);
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `if (uMistDensity > 0.001) {
          float mDist = length(cameraPosition - vWorldPos);
          if (mDist > 180.0) {
            float mAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
            float mDrift = 0.88 + 0.12 * swSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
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

// Backwards-compatible alias for existing src/main.js imports
export const createSidewalkLandMaterial = createSidewalkMaterial;
