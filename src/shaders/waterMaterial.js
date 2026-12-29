import * as THREE from "three";

/**
 * Pure-Code Animated 1:1 Photoreal New York Harbor Water Shader for Hudson River,
 * East River, Upper New York Bay, Harlem River, and Central Park Lakes.
 * - Deep authentic NY Harbor navy-teal absorption (0x071d2e -> 0x0e3a54)
 * - Crisp 6-octave Nyquist-filtered estuary swells + wind chops + fine capillary ripples (0 aliasing!)
 * - True physical Schlick Fresnel (F0 = 0.02) reflecting 3-band azimuth sky & backlit clouds
 * - Unclamped HDR golden sun-path micro-facet glitter (pairs naturally with AgX + selective Bloom!)
 * - Shimmering Manhattan waterfront skyline reflection bands at night + rain-ring ripples
 * - ZERO atan(), ZERO conditional fwidth(), ZERO unguarded pow()!
 */
const MAX_TRENCH_CUTOUTS = 16;

export function createNYCWaterMaterial(isLake = false) {
  const trenchCenterHalf = Array.from({ length: MAX_TRENCH_CUTOUTS }, () => new THREE.Vector4(0, 0, 0, 0));
  const trenchRot = Array.from({ length: MAX_TRENCH_CUTOUTS }, () => new THREE.Vector2(1, 0));

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
    uSunColor: { value: new THREE.Color(0xffd6a0) },
    uSkyTop: { value: new THREE.Color(0x143884) },
    uSkyMid: { value: new THREE.Color(0x8c6e9c) },
    uSkyHorizon: { value: new THREE.Color(0xffbd76) },
    uSkyHorizonAnti: { value: new THREE.Color(0x5e82ba) },
    uSkyTint: { value: new THREE.Color(0x4a76b8) },
    uDeepColor: { value: new THREE.Color(isLake ? 0x0a293c : 0x071d2e) },
    uShallowColor: { value: new THREE.Color(isLake ? 0x144e62 : 0x0e3a54) },
    uWaveScale: { value: isLake ? 0.64 : 1.0 },
    uWarmHorizon: { value: 0.65 },
    uNightFactor: { value: 0.0 },
    uWetness: { value: 0.0 },
    uCloudCover: { value: 0.44 },
    uMistDensity: { value: 0.10 },
    uFogColor: { value: new THREE.Color(0x8ca2c2) },
    uFogDensity: { value: 0.000012 },
    uTrenchCutoutCount: { value: 0 },
    uTrenchCutoutCenterHalf: { value: trenchCenterHalf },
    uTrenchCutoutRot: { value: trenchRot },
    // Outer cropped harbor_water.bin perimeter dissolve into sky horizon haze (0 harsh edges from any altitude!)
    uHarborBounds: { value: new THREE.Vector4(-8350, 11850, -19850, 10900) },
    uHarborFadeWidth: { value: 1800.0 },
    uHarborCornerR: { value: 2600.0 },
    uEnableHorizonFade: { value: isLake ? 0.0 : 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    toneMapped: true,
    transparent: !isLake,
    depthTest: true,
    depthWrite: isLake,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyHorizonAnti;
      uniform vec3 uSkyTint;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform float uWaveScale;
      uniform float uWarmHorizon;
      uniform float uNightFactor;
      uniform float uWetness;
      uniform float uCloudCover;
      uniform float uMistDensity;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform int uTrenchCutoutCount;
      uniform vec4 uTrenchCutoutCenterHalf[16];
      uniform vec2 uTrenchCutoutRot[16];
      uniform vec4 uHarborBounds;
      uniform float uHarborFadeWidth;
      uniform float uHarborCornerR;
      uniform float uEnableHorizonFade;
      varying vec3 vWorldPos;

      float waterHash(vec2 id) {
        vec2 q = floor(id + 0.5);
        vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float waterSmoothNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = waterHash(i);
        float b = waterHash(i + vec2(1.0, 0.0));
        float c = waterHash(i + vec2(0.0, 1.0));
        float d = waterHash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Synchronized drifting cloud shadow dapples across Hudson & East Rivers (0.80..1.0)
      float waterCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
        vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
        float n = waterSmoothNoise(cp) * 0.66 + waterSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
        float c = clamp(cloudCover, 0.0, 1.0);
        float dapple = smoothstep(0.60 - c * 0.28, 0.88 - c * 0.16, n);
        return 1.0 - 0.20 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
      }

      // Gentle Nyquist-filtered rain-ring ripple perturbation when uWetness > 0.5 (ZERO distant shimmer!)
      vec2 rainRippleSlope(vec2 p, float t, float vis) {
        if (vis <= 0.005) return vec2(0.0);
        vec2 totalSlope = vec2(0.0);
        for (int k = 0; k < 2; k++) {
          vec2 off = (k == 0) ? vec2(0.0) : vec2(7.35, 13.82);
          vec2 gp = p * 0.72 + off;
          vec2 cell = floor(gp);
          vec2 f = fract(gp);
          float h1 = waterHash(cell + float(k) * 41.0);
          float h2 = waterHash(cell + vec2(19.0, 37.0) + float(k) * 53.0);
          vec2 center = vec2(0.24 + 0.52 * h1, 0.24 + 0.52 * h2);
          float age = fract(t * 0.74 + h1 * 1.9 + h2 * 0.7);
          vec2 d = f - center;
          float r = length(d);
          float radius = 0.04 + age * 0.38;
          float ringDelta = r - radius;
          float env = exp(-ringDelta * ringDelta * 260.0) * sin(age * 3.14159265) * (1.0 - age * 0.75);
          float wave = sin(ringDelta * 36.0) * env;
          totalSlope += (d / max(r, 0.005)) * wave;
        }
        return totalSlope * vis * 0.16;
      }

      // 6-Octave Pixel-Footprint-Filtered Harbor Swell + Wind Chop + Capillary Wave Normal (ZERO aliasing or checkerboards!)
      vec3 filteredWaveNormal(vec2 p, float t, float pixelScale, float rainVis, float waveScale) {
        float a1 = 1.0 - smoothstep(5.5, 22.0, pixelScale);
        float a2 = 1.0 - smoothstep(5.5, 22.0, pixelScale);
        float a3 = 1.0 - smoothstep(2.6, 13.0, pixelScale);
        float a4 = 1.0 - smoothstep(1.2, 5.5, pixelScale);
        float a5 = 1.0 - smoothstep(0.55, 2.4, pixelScale);
        float a6 = 1.0 - smoothstep(0.26, 1.15, pixelScale);

        vec2 pw = p + vec2(
          waterSmoothNoise(p * 0.0085),
          waterSmoothNoise(p * 0.0085 + vec2(31.7, 14.3))
        ) * 18.0;

        float ph1 = pw.x * 0.059 + pw.y * 0.017 + t * 0.88;
        float ph2 = pw.x * 0.023 - pw.y * 0.094 + t * 0.71;
        float ph3 = pw.x * 0.19  - pw.y * 0.14  - t * 1.38;
        float ph4 = p.x * 0.39  + p.y * 0.33  + t * 1.78;
        float ph5 = p.x * 0.92  - p.y * 0.74  + t * 2.45;
        float ph6 = p.x * 1.85  + p.y * 1.48  - t * 3.10;

        float dx = (
          0.072 * cos(ph1) * a1
          - 0.048 * sin(ph2) * a2
          + 0.086 * cos(ph3) * a3
          - 0.078 * sin(ph4) * a4
          + 0.074 * cos(ph5) * a5
          - 0.058 * sin(ph6) * a6
        ) * 0.44 * waveScale;

        float dz = (
          0.036 * cos(ph1) * a1
          + 0.086 * sin(ph2) * a2
          - 0.066 * cos(ph3) * a3
          - 0.068 * sin(ph4) * a4
          - 0.060 * cos(ph5) * a5
          - 0.048 * sin(ph6) * a6
        ) * 0.44 * waveScale;

        if (rainVis > 0.005) {
          vec2 rs = rainRippleSlope(p, t, rainVis);
          dx += rs.x;
          dz += rs.y;
        }

        return normalize(vec3(-dx, 1.0, -dz));
      }

      void main() {
        #include <logdepthbuf_fragment>

        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.001);
        vec3 sunD = normalize(uSunDir);

        // True screen-space footprint on water plane (computed unconditionally BEFORE any discard!)
        float pixelScale = max(length(fwidth(vWorldPos.xz)), 0.04);

        // Discard inland oceanPlane pixels inside excavated below-sea-level Manhattan tunnel trenches (0 river impact!)
        if (uTrenchCutoutCount > 0) {
          for (int i = 0; i < 16; i++) {
            if (i >= uTrenchCutoutCount) break;
            vec4 ch = uTrenchCutoutCenterHalf[i];
            vec2 rt = uTrenchCutoutRot[i];
            float dx = vWorldPos.x - ch.x;
            float dz = vWorldPos.z - ch.y;
            float lx = dx * rt.x + dz * rt.y;
            float lz = -dx * rt.y + dz * rt.x;
            if (abs(lx) <= ch.z && abs(lz) <= ch.w) discard;
          }
        }

        float flatNdotV = clamp(V.y, 0.0, 1.0);

        // Smooth outer-harbor rounded-perimeter distance blend (dissolves cropped 3,200m harbor edge seamlessly!)
        float rimT = 0.0;
        if (uEnableHorizonFade > 0.5) {
          vec2 hCenter = vec2(
            0.5 * (uHarborBounds.x + uHarborBounds.y),
            0.5 * (uHarborBounds.z + uHarborBounds.w)
          );
          vec2 hHalf = max(
            vec2(
              0.5 * (uHarborBounds.y - uHarborBounds.x),
              0.5 * (uHarborBounds.w - uHarborBounds.z)
            ),
            vec2(100.0)
          );
          float rC = clamp(uHarborCornerR, 0.0, min(hHalf.x, hHalf.y) * 0.48);
          vec2 q = abs(vWorldPos.xz - hCenter) - (hHalf - vec2(rC));
          float sdRim = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - rC;
          float edgeDist = -sdRim;
          // Keep water immediately lapping Liberty Island (local -4964, +6574) 100% solid & crisp
          float libertyDist = length(vWorldPos.xz - vec2(-4964.0, 6574.0));
          float libertyProtect = 1.0 - smoothstep(260.0, 560.0, libertyDist);
          edgeDist = mix(edgeDist, max(edgeDist, uHarborFadeWidth * 1.15), libertyProtect);
          rimT = 1.0 - smoothstep(45.0, max(uHarborFadeWidth, 120.0), edgeDist);
        }

        float rainVis = smoothstep(0.50, 0.85, uWetness)
                      * (1.0 - smoothstep(0.10, 0.52, pixelScale))
                      * (1.0 - smoothstep(100.0, 280.0, dist));

        // Distance + grazing-angle + outer-rim wave smoothing prevents distant striping while keeping foreground crisp
        float detailFade = (1.0 - smoothstep(420.0, 4200.0, dist))
                         * smoothstep(0.04, 0.32, flatNdotV)
                         * (1.0 - rimT * 0.85);
        vec3 rawN = filteredWaveNormal(vWorldPos.xz, uTime, pixelScale, rainVis, uWaveScale);
        vec3 N = normalize(mix(vec3(0.0, 1.0, 0.0), rawN, 0.10 + 0.86 * detailFade));

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        // True physical Schlick Fresnel for water (F0 = 0.02 -> deep harbor absorption overhead, mirror sky at grazing!)
        float fresnel = 0.02 + 0.94 * pow(max(1.0 - ndotv, 1e-5), 5.0);

        // 3-Band Azimuth-Aware Sky Reflection matching upgraded Sky Dome
        vec3 R = reflect(-V, N);
        float rHzLen = length(R.xz);
        float sHzLen = length(sunD.xz);
        vec2 rHz = (rHzLen > 1e-4) ? (R.xz / rHzLen) : vec2(1.0, 0.0);
        vec2 sHz = (sHzLen > 1e-4) ? (sunD.xz / sHzLen) : vec2(1.0, 0.0);
        float reflSunSide = clamp(dot(rHz, sHz) * 0.5 + 0.5, 0.0, 1.0);
        vec3 horizRefl = mix(uSkyHorizonAnti, uSkyHorizon, pow(max(reflSunSide, 1e-5), 1.35));

        float rElev = max(R.y, 0.0);
        vec3 skyRefl = mix(horizRefl, uSkyMid, smoothstep(0.0, 0.30, rElev));
        skyRefl = mix(skyRefl, uSkyTop, pow(max(smoothstep(0.08, 1.0, rElev), 1e-5), 0.58));

        // Reflected sunlit cloud formations synced with uCloudCover
        if (uCloudCover > 0.05) {
          vec2 cloudReflUv = (vWorldPos.xz + R.xz * (2200.0 / max(R.y, 0.16))) * 0.00040 + vec2(uTime * 0.0055, uTime * 0.0028);
          float cReflNoise = waterSmoothNoise(cloudReflUv) * 0.64 + waterSmoothNoise(cloudReflUv * 2.15 + vec2(11.3, 5.7)) * 0.36;
          float cReflMask = smoothstep(0.60 - uCloudCover * 0.26, 0.86 - uCloudCover * 0.14, cReflNoise)
                          * smoothstep(0.04, 0.28, R.y) * clamp(uCloudCover * 1.12, 0.0, 1.0);
          float sunSideCloud = pow(max(dot(R, sunD), 1e-5), 3.0);
          vec3 cloudTint = mix(uSkyMid * 1.05, uSunColor * 1.32, 0.36 + 0.48 * sunSideCloud + 0.24 * uWarmHorizon)
                         * mix(1.0, 0.16, uNightFactor);
          skyRefl = mix(skyRefl, cloudTint, cReflMask * 0.50);
        }

        // Low-angle Golden Hour / Manhattanhenge warm solar horizon sheen in the water reflection
        float lowSun = smoothstep(0.52, 0.05, sunD.y) * smoothstep(-0.04, 0.08, sunD.y) * (1.0 - uNightFactor);
        float sunReflAlign = max(dot(R, sunD), 1e-5);
        skyRefl += uSunColor * pow(sunReflAlign, 5.5) * (0.20 + lowSun * 0.52 + uWarmHorizon * 0.20);

        // Synchronized drifting cloud shadow dapples across the water
        float cShadow = waterCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);

        // Deep New York Harbor navy-teal water body with subtle tidal depth current variation
        float depthWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.00028 + vWorldPos.z * 0.00022);
        vec3 baseWater = mix(uDeepColor, uShallowColor, 0.26 + 0.34 * depthWave);
        // Subtle subsurface emerald-teal scatter in sunlit wave crests
        float crestScatter = smoothstep(0.02, 0.18, length(N.xz)) * (1.0 - uNightFactor) * max(sunD.y, 0.0);
        baseWater += vec3(0.015, 0.075, 0.090) * crestScatter * 0.85;
        baseWater *= mix(1.0, 0.09, uNightFactor) * cShadow;

        // Blend deep navy-teal water body with physical Schlick Fresnel sky reflection
        float reflMix = clamp(fresnel * 0.86 + 0.04, 0.04, 0.88);
        vec3 col = mix(baseWater, skyRefl, reflMix);

        // Unclamped HDR Dual-Lobe Golden Sun-Path Water Glitter (sparkles naturally under AgX + Bloom!)
        vec3 H = normalize(sunD + V);
        float ndoth = max(dot(N, H), 1e-5);
        float roughnessFilter = smoothstep(0.45, 22.0, pixelScale);
        float sunVis = smoothstep(0.01, 0.18, sunD.y + 0.06);

        // Crisp HDR capillary micro-facet sparkles
        float rimSpecDamp = 1.0 - rimT * 0.78;
        float crispPow = mix(260.0, 40.0, roughnessFilter);
        float crispGain = mix(2.85, 0.44, roughnessFilter);
        float crispSpec = pow(ndoth, crispPow) * sunVis;
        col += uSunColor * crispSpec * crispGain * cShadow * rimSpecDamp * mix(1.0, 0.22, uNightFactor);

        // Focused liquid-gold sun-path river ribbon during Golden Late-Afternoon (16:45) & Manhattanhenge (18:10)
        float pathWeight = clamp(lowSun + uWarmHorizon * 0.45, 0.0, 1.10) * (1.0 - uNightFactor * 0.92) * rimSpecDamp;
        if (pathWeight > 0.01) {
          float moltenCore = pow(ndoth, mix(88.0, 18.0, roughnessFilter));
          float moltenBroad = pow(ndoth, mix(28.0, 10.0, roughnessFilter));
          vec3 moltenGold = mix(uSunColor, vec3(1.0, 0.62, 0.22), 0.40);
          col += moltenGold * (moltenCore * mix(1.35, 0.34, roughnessFilter) + moltenBroad * mix(0.36, 0.14, roughnessFilter)) * pathWeight * cShadow;
        }

        // Delicate rain-ring sky shimmer highlight when wet/raining
        if (rainVis > 0.01) {
          float rippleGlint = clamp(length(N.xz) * 2.4, 0.0, 1.0);
          col += mix(uSkyHorizon, uSunColor, 0.35) * rippleGlint * rainVis * 0.16 * mix(1.0, 0.30, uNightFactor);
        }

        // Crisp tight midnight shoreline wave-facet glints ONLY (deep midnight navy East/Hudson Rivers, ZERO flat tan/cyan band!)
        if (uNightFactor > 0.04) {
          float tightShore = exp(-abs(vWorldPos.x - 450.0) * 0.0014)
                           * smoothstep(7200.0, 1200.0, abs(vWorldPos.z + 1800.0));
          float skylinePulse = smoothstep(0.45, 0.88, waterSmoothNoise(vec2(vWorldPos.z * 0.0075, vWorldPos.x * 0.0025)));
          float facetGlint = pow(max(abs(N.x * 4.2 + N.z * 3.2), 1e-5), 2.8) * (0.20 + 0.80 * detailFade);
          col += vec3(0.95, 0.64, 0.28) * tightShore * skylinePulse * facetGlint * 0.18 * uNightFactor;
        }

        // Seamless low-altitude Morning Valley Mist across Hudson & East Rivers
        if (uMistDensity > 0.001) {
          float mistAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
          float mistDist = smoothstep(160.0, 2100.0, dist);
          float mistDrift = 0.88 + 0.12 * waterSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
          float mistFactor = clamp(mistAlt * mistDist * uMistDensity * 0.72 * mistDrift, 0.0, 0.80);
          vec3 viewRay = -V;
          float sunScatter = pow(max(dot(viewRay, sunD), 1e-5), 4.0) * (1.0 - uNightFactor);
          vec3 mistTint = mix(uSkyTint, uSkyHorizonAnti, 0.45);
          vec3 mistCol = mix(
            mistTint * 0.94 + vec3(0.04, 0.038, 0.034) * (1.0 - uNightFactor),
            uSunColor * 0.96,
            0.24 + 0.36 * sunScatter
          ) * mix(1.0, 0.18, uNightFactor);
          col = mix(col, mistCol, mistFactor);
        }

        // Exponential tie-in fog (kept light in Ultra so postProcess Directional Mie Aerial Perspective dominates!)
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        // Outer-harbor horizon haze blend + smooth C2 perimeter dissolve into exact 3-band sky dome
        float outAlpha = 1.0;
        if (uEnableHorizonFade > 0.5 && rimT > 0.001) {
          vec3 horizonHazeCol = mix(horizRefl, uFogColor, 0.20 + 0.28 * uNightFactor);
          float hazeMix = smoothstep(0.0, 0.88, rimT);
          col = mix(col, horizonHazeCol, hazeMix * 0.88);
          float aFade = 1.0 - smoothstep(0.28, 0.99, rimT);
          outAlpha = aFade * aFade * (3.0 - 2.0 * aFade);
        }

        // High HDR safety ceiling (8.0) keeps golden sparkles vivid for AgX + Bloom while preventing NaN/Inf
        col = clamp(col, vec3(0.0), vec3(8.0));

        gl_FragColor = vec4(col, outAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  function setTrenchCutouts(boxes) {
    let count = 0;
    if (Array.isArray(boxes)) {
      for (let i = 0; i < boxes.length && count < MAX_TRENCH_CUTOUTS; i++) {
        const b = boxes[i];
        if (!b) continue;
        const cx = Number(b.cx);
        const cz = Number(b.cz);
        const hx = Number(b.hx);
        const hz = Number(b.hz);
        let cosA = Number(b.cosA);
        let sinA = Number(b.sinA);
        if (!Number.isFinite(cx) || !Number.isFinite(cz) || !Number.isFinite(hx) || !Number.isFinite(hz) || hx <= 0 || hz <= 0) {
          continue;
        }
        if (!Number.isFinite(cosA) || !Number.isFinite(sinA)) {
          cosA = 1.0;
          sinA = 0.0;
        } else {
          const rLen = Math.hypot(cosA, sinA);
          if (rLen > 1e-6) {
            cosA /= rLen;
            sinA /= rLen;
          } else {
            cosA = 1.0;
            sinA = 0.0;
          }
        }
        trenchCenterHalf[count].set(cx, cz, hx, hz);
        trenchRot[count].set(cosA, sinA);
        count++;
      }
    }
    for (let i = count; i < MAX_TRENCH_CUTOUTS; i++) {
      trenchCenterHalf[i].set(0, 0, 0, 0);
      trenchRot[i].set(1, 0);
    }
    uniforms.uTrenchCutoutCount.value = count;
    return count;
  }

  function setHarborBounds(minX, maxX, minZ, maxZ, fadeWidth = 1800.0, cornerRadius = 2600.0) {
    if (
      Number.isFinite(minX) &&
      Number.isFinite(maxX) &&
      Number.isFinite(minZ) &&
      Number.isFinite(maxZ) &&
      maxX > minX + 100 &&
      maxZ > minZ + 100
    ) {
      uniforms.uHarborBounds.value.set(minX, maxX, minZ, maxZ);
    }
    if (Number.isFinite(fadeWidth) && fadeWidth > 60) {
      uniforms.uHarborFadeWidth.value = fadeWidth;
    }
    if (Number.isFinite(cornerRadius) && cornerRadius >= 0) {
      uniforms.uHarborCornerR.value = cornerRadius;
    }
  }

  function setHorizonFadeEnabled(enabled) {
    uniforms.uEnableHorizonFade.value = enabled ? 1.0 : 0.0;
  }

  mat.userData.uniforms = uniforms;
  mat.userData.setTrenchCutouts = setTrenchCutouts;
  mat.userData.getTrenchCutoutCount = () => uniforms.uTrenchCutoutCount.value;
  mat.userData.setHarborBounds = setHarborBounds;
  mat.userData.setHorizonFadeEnabled = setHorizonFadeEnabled;
  mat.setTrenchCutouts = setTrenchCutouts;
  mat.setHarborBounds = setHarborBounds;
  mat.setHorizonFadeEnabled = setHorizonFadeEnabled;
  return mat;
}
