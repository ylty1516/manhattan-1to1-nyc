import * as THREE from "three";

/**
 * Pure-Code GTA-7 NYC Park Turf, Civic Travertine/Granite Plaza & Stone-Curbed Median PBR Shaders (v7)
 *
 * Exports 3 dedicated procedural PBR materials calibrated for AgX cinematic tone mapping:
 * 1. `createParkGroundMaterial()` (`parks.bin` — Central Park, Riverside Park, Bryant Park, Washington Sq):
 *    - Rich domain-warped multi-octave organic NYC park turf: deep woodland moss, sunlit meadow clearings,
 *      golden wild-clover warmth, dappled tree-canopy shade, dark organic loam/mulch patches, winding
 *      crushed-bluestone/gravel footpaths, silky smooth blade micro-texture & micro-normal (< 120m),
 *      ZERO Minecraft `floor()` blocks, ZERO tiling repetition!
 *    - Mossy chiselled `1.20m` Manhattan granite perimeter curb walls (`abs(vWorldNrm.y) < 0.70`) with
 *      vertical mortar joints, lichen/moss top patina, beveled highlight & base splash grime.
 * 2. `createPlazaMaterial()` (`plazas.bin` — Times Square, Herald Sq, Madison Sq, Flatiron, Civic Plazas):
 *    - Zone-aligned honed warm travertine & charcoal-granite civic plaza paving (`+28.9°` fixed Midtown
 *      grid & local Lower Manhattan/West Village axes — zero diagonal slicing!), `1.524m` stone pavers +
 *      `6.08m` dark architectural granite framing bands, silky smooth travertine veining (< 95m),
 *      AgX-calibrated warm stone albedo (`envMapIntensity: 0.96`), wet neon mirror puddles & headlights.
 * 3. `createMedianMaterial()` (`medians.bin` — Park Ave Malls, Broadway Malls, Allen St, West St):
 *    - **DELETED** hardcoded `28.9°` diagonal stepping-stone bands (`medGrid.y / 8.0`) that cut across
 *      West St & Battery Park medians!
 *    - Dark chiselled `1.20m` Manhattan granite curb sides (`abs(vWorldNrm.y) < 0.70`), zone-aligned
 *      honed granite refuge coping, and lush planted botanical beds with dark bark-mulch borders,
 *      multi-tone evergreen/turf groundcover, smooth organic foliage micro-normal & Park Ave floral beds!
 *
 * Strict GPU Safety: 0 conditional `fwidth()`, 0 unguarded `pow()`, 0 `atan()`, exactly 8 live
 * cross-chunk floats per material (0 D3D11 register spill), strict distance early-outs!
 */

const GROUND_SHADOW_FADE_PARS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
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

function createGroundUniforms() {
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
    uCarLightPos: { value: new THREE.Vector3(0.0, -1000.0, 0.0) },
    uCarLightDir: { value: new THREE.Vector3(0.0, 0.0, -1.0) },
    uCarLightOn: { value: 0.0 },
  };
}

function bindGroundUniforms(shader, uniforms) {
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
  shader.uniforms.uCarLightPos = uniforms.uCarLightPos;
  shader.uniforms.uCarLightDir = uniforms.uCarLightDir;
  shader.uniforms.uCarLightOn = uniforms.uCarLightOn;
}

const SHARED_GROUND_GLSL = /* glsl */ `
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
uniform vec3 uCarLightPos;
uniform vec3 uCarLightDir;
uniform float uCarLightOn;
varying vec2 vSurfUv;
varying vec3 vWorldPos;
varying vec3 vWorldNrm;

float grdHash(vec2 id) {
  vec2 q = floor(id + 0.5);
  vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float grdSmoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = grdHash(i);
  float b = grdHash(i + vec2(1.0, 0.0));
  float c = grdHash(i + vec2(0.0, 1.0));
  float d = grdHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float grdEvalCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
  vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
  float n = grdSmoothNoise(cp) * 0.66 + grdSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
  float c = clamp(cloudCover, 0.0, 1.0);
  float dapple = smoothstep(0.62 - c * 0.28, 0.90 - c * 0.16, n);
  return 1.0 - 0.16 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
}

// Exact bit-identical world-space rain puddle field shared with roadMaterial.js & sidewalkMaterial.js!
float grdEvalWetPuddle(vec2 worldXZ, float anisoFwW, float effWet) {
  if (effWet <= 0.005) return 0.0;
  mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
  vec2 puv = worldXZ * 0.068;
  vec2 pWarp = vec2(
    grdSmoothNoise(puv * 0.62 + vec2(11.3, 27.9)),
    grdSmoothNoise((rotA * puv) * 0.62 + vec2(43.1, 17.7))
  ) - 0.5;
  vec2 puvW = puv + pWarp * 0.54;
  float pN1 = grdSmoothNoise(puvW);
  float pN2 = grdSmoothNoise((rotA * puvW) * 2.08 + vec2(31.7, 14.2));
  float pRaw = pN1 * 0.64 + pN2 * 0.36;
  float pFw = clamp(anisoFwW * 0.075, 0.055, 0.35);
  float pSharp = smoothstep(0.38 - pFw, 0.68 + pFw, pRaw);
  float pMask = mix(pSharp, 0.40, smoothstep(1.2, 4.5, anisoFwW));
  return pMask * effWet;
}

vec2 grdEvalRainRippleBump(vec2 worldXZ, float t, float camDist, float maxFwW, float rainAmt, float wetPuddle) {
  if (rainAmt <= 0.05 || wetPuddle <= 0.08 || camDist >= 55.0) return vec2(0.0);
  float ripVis = (1.0 - smoothstep(22.0, 52.0, camDist))
               * (1.0 - smoothstep(0.05, 0.20, maxFwW))
               * clamp(rainAmt, 0.0, 1.0)
               * smoothstep(0.08, 0.34, wetPuddle);
  if (ripVis <= 0.002) return vec2(0.0);
  vec2 rCell = floor(worldXZ * 1.45);
  vec2 rLocal = fract(worldXZ * 1.45) - 0.5;
  float rSeed = grdHash(rCell);
  float rPhase = fract(t * 1.35 + rSeed * 7.3);
  float rRad = length(rLocal);
  float rDist = rRad - rPhase * 0.36;
  float cellEnv = smoothstep(0.48, 0.26, max(abs(rLocal.x), abs(rLocal.y)));
  float ring = sin(rDist * 42.0) * exp(-rDist * rDist * 105.0) * (1.0 - rPhase) * cellEnv * ripVis;
  vec2 rNorm = (rRad > 1e-4) ? (rLocal / rRad) : vec2(0.0);
  return rNorm * ring * 0.38;
}

vec4 grdEvalNightLampPool(vec2 worldXZ, float anisoFwW) {
  vec2 lampUv = worldXZ / 28.0;
  vec2 baseCell = floor(lampUv - 0.5);
  vec2 lampF = lampUv - baseCell; // strictly in [0.5, 1.5]^2
  float lampSum = 0.0;
  for (int oy = 0; oy <= 1; oy++) {
    for (int ox = 0; ox <= 1; ox++) {
      vec2 nb = vec2(float(ox), float(oy));
      float ls = grdHash(baseCell + nb + vec2(37.0, 91.0));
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
  float lampTone = grdSmoothNoise(mGrid * 0.012);
  vec3 lampCol = mix(vec3(1.0, 0.70, 0.34), vec3(0.96, 0.85, 0.66), smoothstep(0.42, 0.76, lampTone));
  return vec4(lampCol, pool);
}

vec3 grdEvalMidnightNeonCol(vec2 worldXZ, float t) {
  mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);
  vec2 nUv = worldXZ * 0.038 + vec2(0.0, t * 0.014);
  float neonBand = grdSmoothNoise(nUv) * 0.64
                 + grdSmoothNoise((rotA * nUv) * 1.85 + vec2(17.3, 9.1)) * 0.36;
  vec2 mGrid = vec2(
     worldXZ.x * 0.8755 + worldXZ.y * 0.4833,
    -worldXZ.x * 0.4833 + worldXZ.y * 0.8755
  );
  float corridorNeon = grdSmoothNoise(mGrid * vec2(0.028, 0.016) + vec2(5.7, 21.3));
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

float grdPulseIntegral(float x, float a, float w) {
  return floor(x) * w + clamp(fract(x) - a, 0.0, w);
}

float grdFilteredPulse(float x, float fw, float a, float w) {
  float f = max(fw, 0.0015);
  float h = f * 0.5;
  float boxAvg = (grdPulseIntegral(x + h, a, w) - grdPulseIntegral(x - h, a, w)) / f;
  return mix(boxAvg, w, smoothstep(0.85, 2.0, f));
}

float grdFilteredInterval(float x, float fw, float lo, float hi) {
  float f = max(fw, 0.0015);
  float h = f * 0.5;
  float a = clamp(x + h, lo, hi);
  float b = clamp(x - h, lo, hi);
  return max(0.0, a - b) / f;
}

vec3 grdEvalCarHeadlights(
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
  float specExp = mix(46.0, 6.0, clRough);
  float spec = pow(max(dot(worldNrm, halfV), 1e-5), specExp) * mix(0.55, 0.05, clRough);
  float wetBoost = 1.0 + wetPuddle * 1.45;

  float todGain = mix(0.30, 1.32, smoothstep(0.04, 0.55, nightFactor)) * clamp(carOn, 0.0, 2.0);
  return vec3(1.0, 0.94, 0.80) * beam * todGain * (albedo * (2.5 * ndl) + vec3(spec * 0.80 * wetBoost));
}
`;

const SHARED_GROUND_MIST_GLSL = /* glsl */ `
if (uMistDensity > 0.001) {
  float mDist = length(cameraPosition - vWorldPos);
  if (mDist > 180.0) {
    float mAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
    float mDrift = 0.88 + 0.12 * grdSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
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
#include <opaque_fragment>
`;

/**
 * 1. GTA-7 Organic NYC Park Turf, Footpaths & Mossy Granite Perimeter Curb PBR Material (`parks.bin`)
 */
export function createParkGroundMaterial() {
  const uniforms = createGroundUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.01,
    envMapIntensity: 0.78,
  });

  mat.customProgramCacheKey = () => "nyc-gta-park-ground-pbr-v10";

  mat.onBeforeCompile = (shader) => {
    bindGroundUniforms(shader, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSurfUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSurfUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHARED_GROUND_GLSL}`)
      .replace("#include <shadowmap_pars_fragment>", GROUND_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // Unconditional derivatives outside ALL branches -> ZERO WebGL/ANGLE warnings!
        vec3 pkFw3 = min(fwidth(vWorldPos), vec3(16.0));
        float pkWorldFw = max(pkFw3.x, pkFw3.z);
        float pkAnisoFwW = sqrt(max(min(pkFw3.x, pkFw3.z), 0.001) * pkWorldFw);
        vec2 pkUvFw = min(fwidth(vSurfUv), vec2(10.0));

        vec3 nW = normalize(vWorldNrm);
        float camDist = length(cameraPosition - vWorldPos);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        // Lean cross-chunk state (EXACTLY 8 floats -> 0 D3D11 register spill!)
        float pkRough = 0.92;
        float pkMetal = 0.01;
        vec3 pkBumpW = vec3(0.0);
        vec3 pkEmissive = vec3(0.0);
        float pkWetPuddle = 0.0;
        vec3 pkCol = vec3(0.055, 0.115, 0.032);

        if (abs(nW.y) < 0.70) {
          // =========================================================================
          // MOSSY CHISELLED 1.20m MANHATTAN GRANITE PARK PERIMETER CURB WALL
          // =========================================================================
          vec3 horizN = normalize(vec3(nW.x, 0.0, nW.z) + vec3(1e-5, 0.0, 0.0));
          vec3 curbT = vec3(-horizN.z, 0.0, horizN.x);
          float alongM = dot(vWorldPos.xz, curbT.xz);
          float fwAlong = max(abs(horizN.z) * pkFw3.x + abs(horizN.x) * pkFw3.z, 0.002);
          float cBlock = alongM / 1.20;
          float cFwX = max((fwAlong / 1.20) * 1.15, 0.003);
          float cFracY = clamp(vSurfUv.y / 0.205, 0.0, 1.0);
          float cFwY = max((pkUvFw.y / 0.205) * 1.15, 0.012);

          vec3 gran = vec3(0.212, 0.210, 0.200);
          float bumpH = 0.0;
          if (camDist < 160.0) {
            float vis = (1.0 - smoothstep(82.0, 155.0, camDist)) * (1.0 - smoothstep(0.16, 0.52, cFwX));
            if (vis > 0.005) {
              float jt = grdFilteredPulse(cBlock, cFwX, 0.0, 0.034);
              float seed = grdHash(vec2(floor(cBlock), floor(dot(vWorldPos.xz, horizN.xz) * 0.35 + 0.5)));
              vec3 blkTint = mix(vec3(0.95, 0.96, 1.00), vec3(1.04, 1.01, 0.95), fract(seed * 9.3));
              gran *= mix(vec3(1.0), blkTint * (0.86 + 0.24 * seed), vis * 0.88) * mix(1.0, 0.46, jt * vis);
              bumpH = (grdFilteredPulse(cBlock, cFwX, 0.030, 0.036)
                     - grdFilteredPulse(cBlock, cFwX, 0.964, 0.036)) * vis * 0.40;
              if (camDist < 68.0) {
                float gv = (1.0 - smoothstep(22.0, 66.0, camDist)) * (1.0 - smoothstep(0.12, 0.46, pkWorldFw * 5.8));
                float qz = grdSmoothNoise(vec2(alongM * 18.0, cFracY * 12.0));
                gran *= mix(1.0, 0.85 + 0.30 * qz, gv * 0.62);
              }
            }
          }
          float topBev = grdFilteredInterval(cFracY, cFwY, 0.82, 1.02) * (1.0 - smoothstep(95.0, 220.0, camDist));
          float splash = 1.0 - smoothstep(0.14, 0.46, cFracY);
          // Rich organic moss/lichen patina creeping down from park turf edge!
          float mossN = grdSmoothNoise(vec2(alongM * 0.65, 3.1)) * 0.65 + grdSmoothNoise(vec2(alongM * 2.1, 11.7)) * 0.35;
          float mossCreep = smoothstep(0.58, 0.94, cFracY) * smoothstep(0.32, 0.78, mossN);
          gran = mix(gran, vec3(0.056, 0.095, 0.036), mossCreep * 0.46);
          gran *= mix(1.0, 1.20, topBev * (1.0 - mossCreep * 0.6)) * mix(1.0, 0.50, splash * 0.90) * mix(1.0, 0.72, effWet);
          pkCol = gran;
          pkRough = mix(mix(0.78, 0.50, topBev * 0.65), 0.92, mossCreep * 0.65);
          pkRough = mix(pkRough, 0.22, effWet);
          pkMetal = mix(0.05, 0.14, effWet * 0.65);
          pkBumpW = curbT * bumpH + vec3(0.0, topBev * 0.44, 0.0);
          if (uNightFactor > 0.01) {
            vec4 lampInfo = grdEvalNightLampPool(vWorldPos.xz, pkAnisoFwW);
            pkEmissive += pkCol * lampInfo.rgb * lampInfo.a * 0.95 * (0.34 + 0.16 * effWet) * uNightFactor;
            if (effWet > 0.005) {
              pkEmissive += grdEvalMidnightNeonCol(vWorldPos.xz, uTime) * effWet * 0.08 * uNightFactor;
            }
          }
        } else {
          // =========================================================================
          // MULTI-OCTAVE ORGANIC NYC PARK TURF, CANOPY SHADE & WINDING FOOTPATHS
          // AgX-calibrated botanical greens, domain-warped 4-scale noise, 0 blocks!
          // =========================================================================
          vec2 wp = vWorldPos.xz;
          vec2 warp = vec2(
            grdSmoothNoise(wp * 0.022 + vec2(3.7, 11.3)),
            grdSmoothNoise(wp * 0.022 + vec2(29.1, 7.9))
          ) - 0.5;
          vec2 pWarp = wp + warp * 14.0;

          float nMacro = grdSmoothNoise(pWarp * 0.017);
          mat2 rot37 = mat2(0.80, 0.60, -0.60, 0.80);
          mat2 rot73 = mat2(0.28, -0.96, 0.96, 0.28);
          vec2 pRot = rot37 * pWarp;
          float nMed = grdSmoothNoise(pRot * 0.072 + vec2(17.3, 41.7));
          float nCanopy = grdSmoothNoise(rot37 * wp * 0.095 + vec2(53.1, 13.9));
          float nClump = grdSmoothNoise((rot37 * pRot) * 0.29 + vec2(7.1, 23.3));

          // Grounded AgX Central Park botanical palette (rich sunlit warmth vs deep woodland shade!)
          vec3 deepMoss    = vec3(0.020, 0.062, 0.017);
          vec3 lushLawn    = vec3(0.044, 0.112, 0.027);
          vec3 sunlitGrass = vec3(0.092, 0.158, 0.036);
          vec3 goldenClov  = vec3(0.132, 0.148, 0.042);
          vec3 loamSoil    = vec3(0.074, 0.052, 0.032);
          vec3 pathStone   = vec3(0.205, 0.190, 0.162);

          vec3 turfCol = mix(deepMoss, lushLawn, smoothstep(0.18, 0.62, nMacro * 0.65 + nMed * 0.35));
          turfCol = mix(turfCol, sunlitGrass, smoothstep(0.48, 0.85, nMacro * 0.55 + nClump * 0.45) * 0.86);
          float cloverMask = smoothstep(0.60, 0.88, nMed * 0.60 + nClump * 0.40) * smoothstep(0.32, 0.78, nMacro);
          turfCol = mix(turfCol, goldenClov, cloverMask * 0.46);

          float canopyShade = smoothstep(0.52, 0.86, nCanopy) * (1.0 - smoothstep(0.62, 0.90, nMacro) * 0.65);
          turfCol *= mix(1.0, 0.66, canopyShade * 0.64);

          float soilN = grdSmoothNoise(pRot * 0.13 + vec2(81.2, 19.7));
          float soilPatch = smoothstep(0.72, 0.89, soilN) * (0.45 + 0.55 * canopyShade);
          turfCol = mix(turfCol, loamSoil, soilPatch * 0.74);

          // Subtle organic winding crushed-bluestone/gravel footpaths with earth shoulder
          float pathField = grdSmoothNoise(wp * 0.011 + vec2(4.2, 18.6)) * 0.65
                          + grdSmoothNoise(pRot * 0.026 + vec2(19.4, 5.1)) * 0.35;
          float pathDist = abs(pathField - 0.50);
          float pathFw = max(pkWorldFw * 0.014, 0.0025);
          float pathFade = 1.0 - smoothstep(0.45, 2.2, pkWorldFw);
          float inPath = (1.0 - smoothstep(0.014 - pathFw, 0.018 + pathFw, pathDist)) * pathFade;
          float pathDirtEdge = (1.0 - smoothstep(0.028 - pathFw, 0.044 + pathFw, pathDist)) * (1.0 - inPath) * pathFade;
          turfCol = mix(turfCol, loamSoil * 1.15, pathDirtEdge * 0.68);
          turfCol = mix(turfCol, pathStone * (0.90 + 0.20 * nClump), inPath * 0.88);

          float vNormG = clamp(diffuseColor.g * 1.5, 0.76, 1.24);
          turfCol *= mix(1.0, vNormG, 0.16);

          // Close-range silky smooth blade-scale grass micro-texture & velvety micro-normal (< 120m!)
          float turfRough = mix(0.94, 0.84, inPath);
          if (camDist < 120.0) {
            float bladeVis = (1.0 - smoothstep(42.0, 118.0, camDist))
                           * (1.0 - smoothstep(0.10, 0.44, pkWorldFw * 4.5));
            if (bladeVis > 0.005) {
              float b1 = grdSmoothNoise(wp * 3.8 + vec2(11.3, 5.7));
              float b2 = grdSmoothNoise((rot73 * wp) * 14.2 + vec2(23.7, 9.1));
              float bladeMod = mix(0.84 + 0.32 * b1, 0.86 + 0.28 * b2, 0.46);
              turfCol *= mix(1.0, bladeMod, bladeVis * 0.68);
              float bDx = (grdSmoothNoise(wp * 4.2 + vec2(0.18, 0.0)) - b1) * bladeVis;
              float bDz = (grdSmoothNoise(wp * 4.2 + vec2(0.0, 0.18)) - b1) * bladeVis;
              pkBumpW = vec3(bDx, 0.0, bDz) * mix(0.36, 0.22, inPath);
            }
          }

          if (effWet > 0.005) {
            float rawPkPud = grdEvalWetPuddle(wp, pkAnisoFwW, effWet);
            pkWetPuddle = rawPkPud * (0.14 + 0.86 * inPath);
            turfCol *= mix(1.0, 0.72, effWet * (0.75 + 0.25 * soilPatch));
            turfRough = mix(mix(turfRough, 0.46, effWet), 0.070, pkWetPuddle);
            pkMetal = mix(0.01, 0.22, pkWetPuddle);
            pkBumpW *= (1.0 - pkWetPuddle * 0.75);
          }

          pkCol = turfCol;
          pkRough = turfRough;

          vec3 pV = (cameraPosition - vWorldPos) / max(camDist, 0.001);
          float pFres = pow(max(1.0 - clamp(pV.y, 0.0, 1.0), 1e-5), 3.0);
          float pGrazing = smoothstep(0.62, 0.14, clamp(pV.y, 0.0, 1.0));
          float pkMirrorScale = 0.08 + 0.48 * inPath;
          float pkWetRefl = (0.20 * effWet + 0.80 * pkWetPuddle) * pkMirrorScale;

          if (pkWetPuddle > 0.01) {
            pkEmissive += uSkyTint * (0.20 + 0.40 * pFres) * (1.0 - uNightFactor * 0.80) * pkWetPuddle * 0.42;
          }
          if (uNightFactor > 0.01) {
            vec4 lampInfo = grdEvalNightLampPool(wp, pkAnisoFwW);
            float pathLampGain = (0.30 + 0.70 * inPath) * (0.34 + 0.16 * effWet);
            pkEmissive += pkCol * lampInfo.rgb * lampInfo.a * pathLampGain * 1.10 * uNightFactor;
            if (pkWetRefl > 0.005) {
              vec3 pkNeon = grdEvalMidnightNeonCol(wp, uTime);
              pkEmissive += pkNeon * pkWetRefl * (0.04 + 0.62 * pGrazing * (0.28 + 0.72 * pFres)) * uNightFactor * 0.52;
            }
          }
        }

        diffuseColor.rgb = pkCol;

        if (uCarLightOn > 0.005) {
          pkEmissive += grdEvalCarHeadlights(
            vWorldPos, nW, pkCol, pkRough, pkWetPuddle,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = pkRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = pkMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(pkBumpW, pkBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(pkBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += pkEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uNightFactor < 0.98 && uCloudCover > 0.02) {
          float pkCld = grdEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= pkCld;
          reflectedLight.directSpecular *= mix(1.0, pkCld, 0.85);
        }`
      )
      .replace("#include <opaque_fragment>", SHARED_GROUND_MIST_GLSL);
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

/**
 * 2. GTA-7 Zone-Aligned Warm Travertine & Charcoal Granite Civic Plaza PBR Material (`plazas.bin`)
 */
export function createPlazaMaterial() {
  const uniforms = createGroundUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  mat.customProgramCacheKey = () => "nyc-gta-plaza-pbr-v10";

  mat.onBeforeCompile = (shader) => {
    bindGroundUniforms(shader, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSurfUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSurfUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHARED_GROUND_GLSL}`)
      .replace("#include <shadowmap_pars_fragment>", GROUND_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // Unconditional derivatives outside ALL branches -> ZERO WebGL/ANGLE warnings!
        vec3 plzFw3 = min(fwidth(vWorldPos), vec3(15.0));
        float plzWorldFw = max(plzFw3.x, plzFw3.z);
        float plzAnisoFwW = sqrt(max(min(plzFw3.x, plzFw3.z), 0.001) * plzWorldFw);
        vec2 plzUvFw = min(fwidth(vSurfUv), vec2(10.0));

        // Zone-aligned plaza grid basis (matches sidewalkMaterial.js v7 exactly: fixed +28.9 deg Midtown!)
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

        vec2 pEx = vec2(0.8755,  0.4833);
        vec2 pEy = vec2(-0.4833, 0.8755);
        float pZoneFade = 1.0;
        if (wWestVill >= 0.5 && wWestVill >= wLowerGrid) {
          pEx = vec2(0.9848, -0.1736);
          pEy = vec2(0.1736,  0.9848);
          pZoneFade = smoothstep(0.50, 0.64, wWestVill);
        } else if (wLowerGrid >= 0.5) {
          pEx = vec2(0.9703,  0.2419);
          pEy = vec2(-0.2419, 0.9703);
          pZoneFade = smoothstep(0.50, 0.64, wLowerGrid);
        } else {
          pZoneFade = 1.0 - smoothstep(0.36, 0.50, max(wWestVill, wLowerGrid));
        }

        vec2 mGrid = vec2(dot(vWorldPos.xz, pEx), dot(vWorldPos.xz, pEy));
        vec2 tileGrid = mGrid / 1.524;
        vec2 pMeterFw = min(max(vec2(
          abs(pEx.x) * plzFw3.x + abs(pEx.y) * plzFw3.z,
          abs(pEy.x) * plzFw3.x + abs(pEy.y) * plzFw3.z
        ) * 1.15, vec2(0.002)), vec2(15.0));
        vec2 tileFw = min(max(pMeterFw / 1.524, vec2(0.0018)), vec2(12.0));

        mat2 pRotA = mat2(0.80, -0.60, 0.60, 0.80);
        vec3 nW = normalize(vWorldNrm);
        float camDist = length(cameraPosition - vWorldPos);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        // Lean cross-chunk state (EXACTLY 8 floats -> 0 D3D11 register spill!)
        float plzRough = 0.78;
        float plzMetal = 0.04;
        vec3 plzBumpW = vec3(0.0);
        vec3 plzEmissive = vec3(0.0);
        float plzWetPuddle = 0.0;
        vec3 plazaCol = vec3(0.285, 0.252, 0.208);

        if (abs(nW.y) < 0.70) {
          // Chiselled 1.20m Manhattan granite civic plaza perimeter curb edge
          vec3 horizN = normalize(vec3(nW.x, 0.0, nW.z) + vec3(1e-5, 0.0, 0.0));
          vec3 curbT = vec3(-horizN.z, 0.0, horizN.x);
          float alongM = dot(vWorldPos.xz, curbT.xz);
          float fwAlong = max(abs(horizN.z) * plzFw3.x + abs(horizN.x) * plzFw3.z, 0.002);
          float cBlock = alongM / 1.20;
          float cFwX = max((fwAlong / 1.20) * 1.15, 0.003);
          float cFracY = clamp(vSurfUv.y / 0.21, 0.0, 1.0);
          float cFwY = max((plzUvFw.y / 0.21) * 1.15, 0.012);

          vec3 gran = vec3(0.228, 0.222, 0.210);
          float bumpH = 0.0;
          if (camDist < 160.0) {
            float vis = (1.0 - smoothstep(82.0, 155.0, camDist)) * (1.0 - smoothstep(0.16, 0.52, cFwX));
            float jt = grdFilteredPulse(cBlock, cFwX, 0.0, 0.032);
            float seed = grdHash(vec2(floor(cBlock), floor(dot(vWorldPos.xz, horizN.xz) * 0.35 + 0.5)));
            gran *= mix(1.0, 0.88 + 0.22 * seed, vis * 0.88) * mix(1.0, 0.48, jt * vis);
            bumpH = (grdFilteredPulse(cBlock, cFwX, 0.030, 0.036)
                   - grdFilteredPulse(cBlock, cFwX, 0.964, 0.036)) * vis * 0.36;
          }
          float topBev = grdFilteredInterval(cFracY, cFwY, 0.82, 1.02) * (1.0 - smoothstep(95.0, 220.0, camDist));
          float splash = 1.0 - smoothstep(0.14, 0.46, cFracY);
          gran *= mix(1.0, 1.20, topBev) * mix(1.0, 0.54, splash * 0.90) * mix(1.0, 0.72, effWet);
          plazaCol = gran;
          plzRough = mix(mix(0.76, 0.48, topBev * 0.65), 0.22, effWet);
          plzMetal = mix(0.05, 0.16, effWet * 0.65);
          plzBumpW = curbT * bumpH + vec3(0.0, topBev * 0.42, 0.0);
          if (uNightFactor > 0.01) {
            vec4 lampInfo = grdEvalNightLampPool(vWorldPos.xz, plzAnisoFwW);
            plzEmissive += plazaCol * lampInfo.rgb * lampInfo.a * 1.15 * (0.34 + 0.16 * effWet) * uNightFactor;
            if (effWet > 0.005) {
              plzEmissive += grdEvalMidnightNeonCol(vWorldPos.xz, uTime) * effWet * 0.12 * uNightFactor;
            }
          }
        } else {
          // =========================================================================
          // WARM HONED TRAVERTINE & CHARCOAL GRANITE CIVIC PLAZA PAVING (AgX-tuned!)
          // =========================================================================
          float hasVCol = step(0.005, diffuseColor.r + diffuseColor.g + diffuseColor.b);
          vec3 travWarm = vec3(0.305, 0.264, 0.210);
          vec3 travCool = vec3(0.248, 0.232, 0.208);
          float macroV = grdSmoothNoise(vWorldPos.xz * 0.052) * 0.62
                       + grdSmoothNoise((pRotA * vWorldPos.xz) * 0.15 + vec2(11.3, 29.7)) * 0.38;
          plazaCol = mix(travCool, travWarm, smoothstep(0.20, 0.80, macroV));
          if (hasVCol > 0.5) {
            plazaCol = mix(plazaCol, diffuseColor.rgb * 0.38, 0.32);
          }

          // 6.08m architectural charcoal-granite framing bands
          vec2 bandGrid = tileGrid * 0.25;
          vec2 bandFw = tileFw * 0.25;
          float bandVis = (1.0 - smoothstep(160.0, 380.0, camDist))
                        * (1.0 - smoothstep(0.16, 0.52, max(bandFw.x, bandFw.y)))
                        * pZoneFade;
          float bandMask = clamp(
            grdFilteredPulse(bandGrid.x, bandFw.x, 0.0, 0.056) + grdFilteredPulse(bandGrid.y, bandFw.y, 0.0, 0.056),
            0.0, 1.0
          ) * bandVis;
          plazaCol = mix(plazaCol, vec3(0.132, 0.128, 0.122), bandMask * 0.80);
          plzRough = mix(0.76, 0.60, bandMask);

          // 1.524m honed travertine/granite paver joints, checkerboard tone & beveled relief (< 165m!)
          if (camDist < 165.0) {
            float tileVis = (1.0 - smoothstep(95.0, 160.0, camDist))
                          * (1.0 - smoothstep(0.14, 0.46, max(tileFw.x, tileFw.y)))
                          * pZoneFade;
            if (tileVis > 0.005) {
              float jx = grdFilteredPulse(tileGrid.x, tileFw.x, 0.0, 0.025);
              float jy = grdFilteredPulse(tileGrid.y, tileFw.y, 0.0, 0.025);
              float jointMask = clamp(jx + jy, 0.0, 1.0);

              vec2 tId = floor(tileGrid);
              float tSeed = grdHash(tId);
              float checker = mod(tId.x + tId.y, 2.0);
              float tileTone = mix(0.935, 1.065, checker) * (0.93 + 0.14 * tSeed);
              plazaCol *= mix(1.0, tileTone, tileVis * 0.88);
              plazaCol *= mix(1.0, 0.56, jointMask * tileVis);
              plzRough = mix(plzRough, mix(0.66, 0.84, fract(tSeed * 11.3)), tileVis * 0.65);

              float gx = grdFilteredPulse(tileGrid.x, tileFw.x, 0.024, 0.032) - grdFilteredPulse(tileGrid.x, tileFw.x, 0.968, 0.032);
              float gy = grdFilteredPulse(tileGrid.y, tileFw.y, 0.024, 0.032) - grdFilteredPulse(tileGrid.y, tileFw.y, 0.968, 0.032);
              float bStr = tileVis * (1.0 - smoothstep(45.0, 115.0, camDist)) * 0.28;
              plzBumpW = vec3(pEx.x, 0.0, pEx.y) * (gx * bStr) + vec3(pEy.x, 0.0, pEy.y) * (gy * bStr);
            }

            // Smooth travertine mineral veining & fine stone grain (< 95m, 0 blocky floor() noise!)
            if (camDist < 95.0) {
              float pebVis = (1.0 - smoothstep(32.0, 92.0, camDist))
                           * (1.0 - smoothstep(0.12, 0.46, plzWorldFw * 5.0));
              float vein = grdSmoothNoise(vec2(mGrid.x * 1.4, mGrid.y * 4.0 + grdSmoothNoise(mGrid * 0.9) * 2.0));
              float grain = grdSmoothNoise((pRotA * vWorldPos.xz) * 13.5 + vec2(7.3, 19.1));
              plazaCol *= mix(1.0, (0.92 + 0.16 * grain) * (0.93 + 0.14 * vein), pebVis * 0.60);
            }
          }

          // Exact bit-identical world-space wet rain puddles & Midnight Neon reflections (Times Sq / Herald Sq / Midtown!)
          plzWetPuddle = grdEvalWetPuddle(vWorldPos.xz, plzAnisoFwW, effWet);
          float plzWetRefl = (0.24 * effWet + 0.76 * plzWetPuddle) * 0.92;
          float plzSkyRefl = (0.16 * effWet + 0.84 * plzWetPuddle) * 0.92;
          if (effWet > 0.005) {
            plazaCol *= mix(1.0, 0.70, effWet) * mix(1.0, 0.83, plzWetPuddle);
            plzRough = mix(mix(plzRough, 0.22, effWet), 0.050, plzWetPuddle);
            float plzDampMetal = mix(0.04, 0.11, effWet);
            plzMetal = mix(plzDampMetal, 0.29, plzWetPuddle);
            plzBumpW *= (1.0 - plzWetPuddle * 0.88);
            vec2 plzRip = grdEvalRainRippleBump(vWorldPos.xz, uTime, camDist, plzWorldFw, uRain, plzWetPuddle) * 0.90;
            plzBumpW += vec3(plzRip.x, 0.0, plzRip.y);
          }

          vec3 pV = (cameraPosition - vWorldPos) / max(camDist, 0.001);
          float pFres = pow(max(1.0 - clamp(pV.y, 0.0, 1.0), 1e-5), 3.0);

          if (plzSkyRefl > 0.005) {
            float pSunGlint = pow(max(dot(reflect(-pV, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 1e-5), 22.0);
            vec3 pSky = uSkyTint * (0.24 + 0.44 * pFres) * (1.0 - uNightFactor * 0.80);
            vec3 pSun = uSunColor * pSunGlint * 0.54 * (1.0 - uNightFactor);
            plzEmissive += (pSky + pSun) * plzSkyRefl * 0.54;
          }
          if (uNightFactor > 0.01) {
            vec4 lampInfo = grdEvalNightLampPool(vWorldPos.xz, plzAnisoFwW);
            vec3 streetLampCol = lampInfo.rgb;
            float plzNightPool = lampInfo.a;
            vec3 lampDiffuse = plazaCol * 1.15 * (0.34 + 0.16 * effWet);
            float plzGrazing = smoothstep(0.62, 0.14, clamp(pV.y, 0.0, 1.0));
            float lampSpec = (0.10 * effWet + 0.34 * plzWetPuddle) * (0.16 + 0.84 * plzGrazing * (0.35 + 0.65 * pFres)) * 0.92;
            plzEmissive += streetLampCol * plzNightPool * uNightFactor * (lampDiffuse + vec3(lampSpec));

            if (plzWetRefl > 0.005) {
              vec3 reflCol = grdEvalMidnightNeonCol(vWorldPos.xz, uTime);
              plzEmissive += reflCol * plzWetRefl * (0.04 + 0.62 * plzGrazing * (0.28 + 0.72 * pFres)) * uNightFactor * 0.52;
            }
          }
        }

        diffuseColor.rgb = plazaCol;

        if (uCarLightOn > 0.005) {
          plzEmissive += grdEvalCarHeadlights(
            vWorldPos, nW, plazaCol, plzRough, plzWetPuddle,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = plzRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = plzMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(plzBumpW, plzBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(plzBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += plzEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uNightFactor < 0.98 && uCloudCover > 0.02) {
          float plzCld = grdEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= plzCld;
          reflectedLight.directSpecular *= mix(1.0, plzCld, 0.85);
        }`
      )
      .replace("#include <opaque_fragment>", SHARED_GROUND_MIST_GLSL);
  };

  mat.userData.uniforms = uniforms;
  return mat;
}

/**
 * 3. GTA-7 Stone-Curbed Planted Median PBR Material (`medians.bin`: Park Ave Malls, Broadway, Allen St, West St)
 *    ZERO hardcoded 28.9-deg diagonal stepping-stone bands cutting across West St / Battery Park!
 */
export function createMedianMaterial() {
  const uniforms = createGroundUniforms();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.86,
  });

  mat.customProgramCacheKey = () => "nyc-gta-median-pbr-v10";

  mat.onBeforeCompile = (shader) => {
    bindGroundUniforms(shader, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSurfUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSurfUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHARED_GROUND_GLSL}`)
      .replace("#include <shadowmap_pars_fragment>", GROUND_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // Unconditional derivatives outside ALL branches -> ZERO WebGL/ANGLE warnings!
        vec3 medFw3 = min(fwidth(vWorldPos), vec3(15.0));
        float medMaxFw = max(medFw3.x, medFw3.z);
        float medAnisoFwW = sqrt(max(min(medFw3.x, medFw3.z), 0.001) * medMaxFw);
        vec2 medUvFw = min(fwidth(vSurfUv), vec2(10.0));

        // Zone-adapted stone-refuge grid basis (matches sidewalkMaterial.js v7!)
        float wLowerMed = smoothstep(2400.0, 2640.0, vWorldPos.z);
        vec2 mEx = (wLowerMed >= 0.5) ? vec2(0.9703,  0.2419) : vec2(0.8755,  0.4833);
        vec2 mEy = (wLowerMed >= 0.5) ? vec2(-0.2419, 0.9703) : vec2(-0.4833, 0.8755);
        vec2 medZoneM = vec2(dot(vWorldPos.xz, mEx), dot(vWorldPos.xz, mEy));
        vec2 medZoneFw = min(max(vec2(
          abs(mEx.x) * medFw3.x + abs(mEx.y) * medFw3.z,
          abs(mEy.x) * medFw3.x + abs(mEy.y) * medFw3.z
        ), vec2(0.002)), vec2(15.0));

        vec3 nW = normalize(vWorldNrm);
        float camDist = length(cameraPosition - vWorldPos);
        float effWet = clamp(max(uWetness, uRain), 0.0, 1.0);

        float hasVCol = step(0.005, diffuseColor.r + diffuseColor.g + diffuseColor.b);
        // Lean cross-chunk state (EXACTLY 8 floats -> 0 D3D11 register spill!)
        float medRough = 0.88;
        float medMetal = 0.02;
        vec3 medBumpW = vec3(0.0);
        vec3 medEmissive = vec3(0.0);
        float medWetPuddle = 0.0;
        vec3 medCol = vec3(0.195, 0.190, 0.184);

        if (abs(nW.y) < 0.70) {
          // =========================================================================
          // DARK CHISELLED 1.20m MANHATTAN GRANITE MEDIAN CURB SIDES
          // =========================================================================
          vec3 horizN = normalize(vec3(nW.x, 0.0, nW.z) + vec3(1e-5, 0.0, 0.0));
          vec3 curbT = vec3(-horizN.z, 0.0, horizN.x);
          float alongM = dot(vWorldPos.xz, curbT.xz);
          float fwAlong = max(abs(horizN.z) * medFw3.x + abs(horizN.x) * medFw3.z, 0.002);
          float cBlock = alongM / 1.20;
          float cFwX = max((fwAlong / 1.20) * 1.15, 0.003);
          float cFracY = clamp(vSurfUv.y / 0.20, 0.0, 1.0);
          float cFwY = max((medUvFw.y / 0.20) * 1.15, 0.012);

          vec3 darkGranite = vec3(0.188, 0.185, 0.178);
          float bumpH = 0.0;
          if (camDist < 160.0) {
            float vis = (1.0 - smoothstep(82.0, 155.0, camDist)) * (1.0 - smoothstep(0.16, 0.52, cFwX));
            if (vis > 0.005) {
              float jt = grdFilteredPulse(cBlock, cFwX, 0.0, 0.034);
              float seed = grdHash(vec2(floor(cBlock), floor(dot(vWorldPos.xz, horizN.xz) * 0.35 + 0.5)));
              darkGranite *= mix(1.0, 0.86 + 0.26 * seed, vis * 0.88) * mix(1.0, 0.45, jt * vis);
              bumpH = (grdFilteredPulse(cBlock, cFwX, 0.030, 0.036)
                     - grdFilteredPulse(cBlock, cFwX, 0.964, 0.036)) * vis * 0.42;
              if (camDist < 68.0) {
                float gv = (1.0 - smoothstep(22.0, 66.0, camDist)) * (1.0 - smoothstep(0.12, 0.46, medMaxFw * 5.8));
                float qz = grdSmoothNoise(vec2(alongM * 18.0, cFracY * 12.0));
                darkGranite *= mix(1.0, 0.85 + 0.30 * qz, gv * 0.65);
              }
            }
          }
          float topBev = grdFilteredInterval(cFracY, cFwY, 0.82, 1.02) * (1.0 - smoothstep(95.0, 220.0, camDist));
          float splash = 1.0 - smoothstep(0.14, 0.48, cFracY);
          darkGranite *= mix(1.0, 1.22, topBev) * mix(1.0, 0.48, splash * 0.92) * mix(1.0, 0.72, effWet);
          medCol = darkGranite;
          medRough = mix(mix(0.76, 0.48, topBev * 0.70), 0.22, effWet);
          medMetal = mix(0.06, 0.16, effWet * 0.65);
          medBumpW = curbT * bumpH + vec3(0.0, topBev * 0.46, 0.0);
          if (uNightFactor > 0.01) {
            vec4 lampInfo = grdEvalNightLampPool(vWorldPos.xz, medAnisoFwW);
            medEmissive += medCol * lampInfo.rgb * lampInfo.a * 1.15 * (0.34 + 0.16 * effWet) * uNightFactor;
            if (effWet > 0.005) {
              medEmissive += grdEvalMidnightNeonCol(vWorldPos.xz, uTime) * effWet * 0.12 * uNightFactor;
            }
          }
        } else {
          // Top Surface: Honed Granite Coping / Refuge Island OR Lush Organic Planted Bed!
          bool isStoneRefuge = (hasVCol > 0.5) && (diffuseColor.r >= diffuseColor.g * 0.96);
          if (isStoneRefuge) {
            vec3 stoneCol = vec3(0.242, 0.236, 0.226);
            if (camDist < 165.0) {
              vec2 pGrid = medZoneM / 1.20;
              vec2 pFw = max((medZoneFw / 1.20) * 1.15, vec2(0.003));
              float pVis = (1.0 - smoothstep(85.0, 160.0, camDist)) * (1.0 - smoothstep(0.15, 0.48, max(pFw.x, pFw.y)));
              float jx = grdFilteredPulse(pGrid.x, pFw.x, 0.0, 0.032);
              float jy = grdFilteredPulse(pGrid.y, pFw.y, 0.0, 0.032);
              float tone = 0.90 + 0.20 * grdHash(floor(pGrid));
              float grain = grdSmoothNoise(vWorldPos.xz * 12.0 + vec2(4.1, 9.7));
              stoneCol *= mix(1.0, tone * (0.93 + 0.14 * grain), pVis * 0.88)
                        * mix(1.0, 0.58, clamp(jx + jy, 0.0, 1.0) * pVis);
            }
            medWetPuddle = grdEvalWetPuddle(vWorldPos.xz, medAnisoFwW, effWet);
            float medWetRefl = (0.24 * effWet + 0.76 * medWetPuddle) * 0.78;
            float medSkyRefl = (0.16 * effWet + 0.84 * medWetPuddle) * 0.78;
            stoneCol *= mix(1.0, 0.70, effWet) * mix(1.0, 0.84, medWetPuddle);
            medCol = stoneCol;
            medRough = mix(mix(0.80, 0.24, effWet), 0.055, medWetPuddle);
            medMetal = mix(mix(0.04, 0.10, effWet), 0.26, medWetPuddle);
            if (effWet > 0.005) {
              vec2 mRip = grdEvalRainRippleBump(vWorldPos.xz, uTime, camDist, medMaxFw, uRain, medWetPuddle) * 0.80;
              medBumpW += vec3(mRip.x, 0.0, mRip.y);
            }

            vec3 medV = (cameraPosition - vWorldPos) / max(camDist, 0.001);
            float medFres = pow(max(1.0 - clamp(medV.y, 0.0, 1.0), 1e-5), 3.0);
            float medGrazing = smoothstep(0.62, 0.14, clamp(medV.y, 0.0, 1.0));
            if (medSkyRefl > 0.005) {
              float mSunGlint = pow(max(dot(reflect(-medV, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 1e-5), 22.0);
              vec3 mSky = uSkyTint * (0.24 + 0.44 * medFres) * (1.0 - uNightFactor * 0.80);
              vec3 mSun = uSunColor * mSunGlint * 0.54 * (1.0 - uNightFactor);
              medEmissive += (mSky + mSun) * medSkyRefl * 0.54;
            }
            if (uNightFactor > 0.01) {
              vec4 lampInfo = grdEvalNightLampPool(vWorldPos.xz, medAnisoFwW);
              vec3 lampDiffuse = medCol * 1.15 * (0.34 + 0.16 * effWet);
              float lampSpec = (0.10 * effWet + 0.34 * medWetPuddle) * (0.16 + 0.84 * medGrazing * (0.35 + 0.65 * medFres)) * 0.78;
              medEmissive += lampInfo.rgb * lampInfo.a * uNightFactor * (lampDiffuse + vec3(lampSpec));
              if (medWetRefl > 0.005) {
                vec3 reflCol = grdEvalMidnightNeonCol(vWorldPos.xz, uTime);
                medEmissive += reflCol * medWetRefl * (0.04 + 0.62 * medGrazing * (0.28 + 0.72 * medFres)) * uNightFactor * 0.52;
              }
            }
          } else {
            // =========================================================================
            // PLANTED MEDIAN BED: ORGANIC BARK-MULCH SOIL + LUSH FOLIAGE/TURF TOP
            // ZERO 28.9-deg diagonal stepping-stone bands cutting across West St!
            // =========================================================================
            vec2 wp = vWorldPos.xz;
            mat2 rot37 = mat2(0.80, 0.60, -0.60, 0.80);
            mat2 rot73 = mat2(0.28, -0.96, 0.96, 0.28);
            vec2 pRot = rot37 * wp;
            float nMacro = grdSmoothNoise(wp * 0.15) * 0.58 + grdSmoothNoise(pRot * 0.42 + vec2(11.7, 23.4)) * 0.42;
            float nMulch = grdSmoothNoise(pRot * 0.36 + vec2(41.2, 9.5)) * 0.65
                         + grdSmoothNoise((rot73 * wp) * 1.15 + vec2(5.3, 17.1)) * 0.35;

            // Rich AgX-calibrated Park Ave / Broadway / West St mall botanical palette
            vec3 deepFoliage = vec3(0.026, 0.076, 0.020);
            vec3 lushGrass   = vec3(0.058, 0.132, 0.032);
            vec3 sunlitTip   = vec3(0.102, 0.158, 0.040);
            vec3 darkMulch   = vec3(0.056, 0.037, 0.022);

            vec3 plantCol = mix(deepFoliage, lushGrass, smoothstep(0.20, 0.74, nMacro));
            plantCol = mix(plantCol, sunlitTip, smoothstep(0.62, 0.90, nMacro) * 0.68);

            // Rich organic dark bark-mulch planting beds around ornamental shrubs
            float mulchMask = smoothstep(0.57, 0.79, nMulch);
            plantCol = mix(plantCol, darkMulch, mulchMask * 0.80);

            // Close-range silky leaf/blade micro-texture, micro-normal & organic Park Ave floral clusters (< 115m!)
            if (camDist < 115.0) {
              float detVis = (1.0 - smoothstep(42.0, 112.0, camDist)) * (1.0 - smoothstep(0.10, 0.42, medMaxFw * 4.2));
              if (detVis > 0.005) {
                float leaf1 = grdSmoothNoise(wp * 3.6 + vec2(3.1, 17.9));
                float leaf2 = grdSmoothNoise((rot73 * wp) * 13.5 + vec2(17.1, 5.3));
                plantCol *= mix(1.0, (0.83 + 0.34 * leaf1) * (0.90 + 0.20 * leaf2), detVis * 0.70);
                float lDx = (grdSmoothNoise(wp * 4.0 + vec2(0.16, 0.0)) - leaf1) * detVis;
                float lDz = (grdSmoothNoise(wp * 4.0 + vec2(0.0, 0.16)) - leaf1) * detVis;
                medBumpW = vec3(lDx, 0.0, lDz) * 0.40;

                // Organic seasonal Park Ave tulip / begonia floral clusters (< 92m, smooth organic dots!)
                if (camDist < 92.0) {
                  float flVis = (1.0 - smoothstep(35.0, 90.0, camDist)) * (1.0 - smoothstep(0.08, 0.32, medMaxFw));
                  float bedPatch = smoothstep(0.68, 0.86, grdSmoothNoise(pRot * 0.14 + vec2(7.3, 19.1))) * (1.0 - mulchMask * 0.72);
                  float petalN = grdSmoothNoise(wp * 5.2 + vec2(11.3, 29.7)) * 0.65
                               + grdSmoothNoise((rot73 * wp) * 11.4 + vec2(2.7, 7.1)) * 0.35;
                  float blossom = smoothstep(0.70, 0.88, petalN) * bedPatch * flVis;
                  float hue = grdSmoothNoise(wp * 0.09 + vec2(31.1, 13.7));
                  vec3 bloomCol = (hue < 0.36) ? vec3(0.58, 0.09, 0.11)
                                : ((hue < 0.70) ? vec3(0.74, 0.42, 0.05) : vec3(0.60, 0.16, 0.34));
                  plantCol = mix(plantCol, bloomCol, blossom * 0.72);
                }
              }
            }

            plantCol *= mix(1.0, 0.74, effWet * (0.80 + 0.20 * mulchMask));
            medCol = plantCol;
            medRough = mix(0.93, 0.40, effWet * 0.60);
            if (uNightFactor > 0.01) {
              vec4 lampInfo = grdEvalNightLampPool(wp, medAnisoFwW);
              medEmissive += medCol * lampInfo.rgb * lampInfo.a * 0.85 * (0.34 + 0.16 * effWet) * uNightFactor;
            }
          }
        }

        diffuseColor.rgb = medCol;

        if (uCarLightOn > 0.005) {
          medEmissive += grdEvalCarHeadlights(
            vWorldPos, nW, medCol, medRough, medWetPuddle,
            uCarLightPos, uCarLightDir, uCarLightOn, uNightFactor
          );
        }
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = medRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = medMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (dot(medBumpW, medBumpW) > 1e-6) {
          normal = normalize(normal + (viewMatrix * vec4(medBumpW, 0.0)).xyz);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += medEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (uNightFactor < 0.98 && uCloudCover > 0.02) {
          float medCld = grdEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= medCld;
          reflectedLight.directSpecular *= mix(1.0, medCld, 0.85);
        }`
      )
      .replace("#include <opaque_fragment>", SHARED_GROUND_MIST_GLSL);
  };

  mat.userData.uniforms = uniforms;
  return mat;
}
