import * as THREE from "three";

/**
 * Dynamic Sculpted Backlit Cumulus & High-Altitude Wispy Cirrus Cloud System for 1:1 Manhattan
 * - Elevated curved atmospheric canopy (zenith 1420m -> 500m at 32km edge) hovering cleanly
 *   above One WTC (541m) & Midtown supertalls without ever obscuring Manhattan landmarks!
 * - Single draw call combining:
 *     1) Sculpted multi-octave billowy cumulus formations with deep Beer-Lambert sun self-shadowing,
 *        cool cobalt/violet undersides, and unclamped HDR backlit silver-lining + coral-gold rims
 *     2) High-altitude wind-swept wispy cirrus veils catching glowing rose-coral & amber-gold rim
 *        light during Golden Late-Afternoon (16:45) and Manhattanhenge (18:10–18:45)
 * - World-space locked drifting coordinates (0 camera sliding, 0 horizon shimmer, 0 extra draw calls!)
 * - ZERO atan(), ZERO conditional fwidth(), ZERO unguarded pow()!
 */

function createCurvedCloudDomeGeometry(radius = 32000, baseAlt = 1420, dropAtEdge = 920, segsTheta = 64, segsRings = 28) {
  const positions = [];
  const uvs = [];
  const indices = [];

  positions.push(0, baseAlt, 0);
  uvs.push(0.5, 0.5);

  for (let rIdx = 1; rIdx <= segsRings; rIdx++) {
    const frac = rIdx / segsRings;
    const rFrac = Math.pow(frac, 1.25);
    const r = radius * rFrac;
    const y = baseAlt - dropAtEdge * rFrac * rFrac;

    for (let tIdx = 0; tIdx <= segsTheta; tIdx++) {
      const theta = (tIdx / segsTheta) * Math.PI * 2.0;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      positions.push(x, y, z);
      uvs.push(0.5 + 0.5 * (x / radius), 0.5 + 0.5 * (z / radius));
    }
  }

  const ringStride = segsTheta + 1;
  for (let tIdx = 0; tIdx < segsTheta; tIdx++) {
    indices.push(0, 1 + tIdx, 1 + tIdx + 1);
  }

  for (let rIdx = 1; rIdx < segsRings; rIdx++) {
    const rowA = 1 + (rIdx - 1) * ringStride;
    const rowB = 1 + rIdx * ringStride;
    for (let tIdx = 0; tIdx < segsTheta; tIdx++) {
      const a0 = rowA + tIdx;
      const a1 = rowA + tIdx + 1;
      const b0 = rowB + tIdx;
      const b1 = rowB + tIdx + 1;
      indices.push(a0, b0, a1);
      indices.push(a1, b0, b1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function createCloudSystem(scene) {
  const group = new THREE.Group();
  group.name = "Manhattan_Volumetric_Clouds";

  const uniforms = {
    uTime: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
    uSunStep: { value: new THREE.Vector2(-0.34, 0.13) },
    uSunColor: { value: new THREE.Color(0xffd6a0) },
    uSkyTop: { value: new THREE.Color(0x143884) },
    uSkyMid: { value: new THREE.Color(0x8c6e9c) },
    uSkyHorizon: { value: new THREE.Color(0xffbd76) },
    uWarmHorizon: { value: 0.65 },
    uNightFactor: { value: 0.0 },
    uCloudCover: { value: 0.44 },
  };

  const geo = createCurvedCloudDomeGeometry(32000, 1420, 920, 64, 28);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorldPos;
      varying vec2 vLocalXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vLocalXZ = position.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec2 uSunStep;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyHorizon;
      uniform float uWarmHorizon;
      uniform float uNightFactor;
      uniform float uCloudCover;

      varying vec3 vWorldPos;
      varying vec2 vLocalXZ;

      float cloudHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float cloudNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = cloudHash(i);
        float b = cloudHash(i + vec2(1.0, 0.0));
        float c = cloudHash(i + vec2(0.0, 1.0));
        float d = cloudHash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Smooth 4-octave drifting FBM with anti-aliased high-frequency attenuation (ZERO horizon shimmer!)
      float cloudFbm(vec2 p, float aaFade) {
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        float v = 0.0;
        float amp = 0.52;
        v += amp * cloudNoise(p);
        p = rot * p * 2.02 + vec2(17.3, 9.2);
        amp *= 0.50;
        v += amp * cloudNoise(p);
        p = rot * p * 2.04 + vec2(-11.7, 23.1);
        amp *= 0.50;
        v += amp * cloudNoise(p) * mix(1.0, 0.45, aaFade);
        p = rot * p * 2.03 + vec2(5.4, -19.8);
        amp *= 0.50;
        v += amp * cloudNoise(p) * (1.0 - aaFade);
        return v;
      }

      // Fast 3-octave FBM for crisp directional sun self-shadowing
      float cloudFbmShadow(vec2 p, float aaFade) {
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        float v = 0.0;
        float amp = 0.557;
        v += amp * cloudNoise(p);
        p = rot * p * 2.02 + vec2(17.3, 9.2);
        amp *= 0.50;
        v += amp * cloudNoise(p);
        p = rot * p * 2.04 + vec2(-11.7, 23.1);
        amp *= 0.50;
        v += amp * cloudNoise(p) * mix(1.0, 0.40, aaFade);
        return v;
      }

      void main() {
        #include <logdepthbuf_fragment>

        vec3 toCloud = vWorldPos - cameraPosition;
        float dist = length(toCloud);
        vec3 viewDir = toCloud / max(dist, 0.001);

        // Unconditional pixel footprint for horizon anti-aliasing (strictly BEFORE any discard or branch!)
        float footPrint = max(length(fwidth(vWorldPos.xz)), 1.0);
        float aaFade = smoothstep(95.0, 480.0, footPrint);

        // Smooth radial dome fade + crisp low-horizon fade (visible across Midtown & harbor skylines!)
        float radialDist = length(vLocalXZ);
        float radialFade = 1.0 - smoothstep(25500.0, 31500.0, radialDist);
        float elevFade = smoothstep(0.008, 0.062, viewDir.y);
        float edgeMask = radialFade * elevFade;
        if (edgeMask <= 0.002 || uCloudCover <= 0.01) discard;

        // World-space locked Atlantic breeze WSW -> ENE
        vec2 wind = vec2(uTime * 0.0036, uTime * 0.0015);
        vec2 baseUv = vWorldPos.xz * 0.00027 + wind;

        // Domain warp for sculpted billowy cumulus contours
        vec2 warp = vec2(
          cloudNoise(baseUv * 0.68 + vec2(3.1, 7.4)) - 0.5,
          cloudNoise(baseUv * 0.68 + vec2(-8.2, 4.9)) - 0.5
        ) * 0.48;
        vec2 cloudUv = baseUv + warp;

        // Layer 1: Sculpted Cumulus Density
        float rawDensity = cloudFbm(cloudUv, aaFade);
        float covLow = mix(0.56, 0.27, clamp(uCloudCover, 0.0, 1.0));
        float covHigh = covLow + mix(0.20, 0.24, uCloudCover);
        float cumulusRaw = smoothstep(covLow, covHigh, rawDensity);

        // Layer 2: High-Altitude Wind-Swept Wispy Cirrus Filaments (2 fast octaves)
        vec2 cirrusUv = vec2(baseUv.x * 2.15 + baseUv.y * 0.55, baseUv.y * 0.68 - baseUv.x * 0.22) + wind * 0.45;
        float cN1 = cloudNoise(cirrusUv + vec2(5.2, -3.8));
        float cN2 = cloudNoise(cirrusUv * 2.45 + vec2(-9.1, 11.4));
        float cirrusRidge = 1.0 - abs((cN1 * 0.66 + cN2 * 0.34) * 2.0 - 1.0);
        float cirrusMask = smoothstep(0.68, 0.94, cirrusRidge) * smoothstep(0.03, 0.16, viewDir.y) * (1.0 - aaFade * 0.55);
        float cirrusAlpha = cirrusMask * edgeMask * clamp(0.26 + uWarmHorizon * 0.24, 0.0, 0.48) * (1.0 - uNightFactor * 0.78);

        // Early discard clear blue sky when BOTH cumulus & cirrus are absent
        if (cumulusRaw <= 0.003 && cirrusAlpha <= 0.004) discard;

        vec3 sDir = normalize(uSunDir);
        float sunCos = max(dot(viewDir, sDir), 0.0);
        float lowSun = clamp((1.0 - smoothstep(0.06, 0.46, sDir.y)) * (1.0 - uNightFactor * 0.85) + uWarmHorizon * 0.35, 0.0, 1.0);

        // High-altitude cirrus shading (catches warm rose-coral & golden rim glow at 16:45–18:45!)
        vec3 cirrusDay = mix(
          vec3(1.15, 1.18, 1.24),
          mix(uSunColor * 1.48, vec3(1.0, 0.54, 0.36) * 1.42, 0.42),
          clamp(lowSun * 0.88 + pow(max(sunCos, 1e-5), 4.0) * 0.55, 0.0, 1.0)
        );
        vec3 cirrusNight = mix(uSkyMid * 0.95, vec3(0.32, 0.42, 0.64), 0.48);
        vec3 cirrusCol = mix(cirrusDay, cirrusNight, uNightFactor);

        vec3 finalCol = cirrusCol;
        float finalAlpha = cirrusAlpha;

        if (cumulusRaw > 0.003) {
          float density = pow(max(cumulusRaw, 1e-5), 0.74);
          float cumAlpha = density * edgeMask * mix(0.88, 0.96, clamp(uCloudCover, 0.0, 1.0));

          // Directional sun self-shadowing along CPU-precomputed horizontal sun step
          float sunSample = cloudFbmShadow(cloudUv + uSunStep, aaFade);
          float sunOcc = smoothstep(covLow - 0.07, covHigh + 0.03, sunSample);

          // Sculpted Beer-Lambert optical transmittance + powder multi-scattering contrast
          float lightTrans = exp(-sunOcc * 2.85);
          float powder = 1.0 - exp(-density * 3.4);
          float directLit = clamp(lightTrans * (0.42 + 0.86 * powder) + (1.0 - density) * 0.22, 0.0, 1.0);

          // Luminous backlit silver-lining & warm golden rim forward scattering
          float silverLining = pow(max(sunCos, 1e-5), 6.0) * 0.62 + pow(max(sunCos, 1e-5), 24.0) * 1.15;
          float rimMask = (1.0 - density * 0.56) * smoothstep(0.04, 0.42, density);

          // Sculpted daytime/golden cumulus palette: rich cool slate-cobalt/violet undersides vs HDR sunlit tops
          vec3 dayShadowCol = mix(uSkyTop * 0.58 + uSkyMid * 0.28, vec3(0.20, 0.28, 0.44), 0.40);
          vec3 dayLitCol = mix(vec3(1.24, 1.24, 1.26), uSunColor * 1.44, 0.48 + 0.46 * lowSun);
          vec3 sunsetCoral = mix(uSunColor * 1.38, vec3(1.0, 0.50, 0.28) * 1.45, 0.46);
          dayLitCol = mix(dayLitCol, sunsetCoral, lowSun * 0.70);
          dayShadowCol = mix(dayShadowCol, mix(uSkyTop * 0.54, vec3(0.38, 0.24, 0.42), 0.55), lowSun * 0.65);

          vec3 dayCloud = mix(dayShadowCol, dayLitCol, directLit);
          vec3 rimTint = mix(uSunColor * 1.25, vec3(1.0, 0.66, 0.34) * 1.45, lowSun * 0.68);
          dayCloud += rimTint * silverLining * rimMask * (0.78 + lowSun * 0.72);
          // Unclamped HDR up to 2.55 lets AgX + bloom craft silky photographic silver linings!
          dayCloud = min(dayCloud, vec3(2.55));

          // Velvet night clouds with cool silver-blue moonlit edges
          vec3 nightShadow = uSkyTop * 0.48 + vec3(0.010, 0.018, 0.036);
          vec3 nightLit = mix(uSkyMid * 0.80, vec3(0.26, 0.36, 0.56), 0.48);
          vec3 nightCloud = mix(nightShadow, nightLit, directLit * 0.72);
          nightCloud += vec3(0.58, 0.72, 0.96) * pow(max(sunCos, 1e-5), 10.0) * rimMask * 0.52;

          vec3 cumCol = mix(dayCloud, nightCloud, uNightFactor);

          // Composite sculpted cumulus over high-altitude cirrus veil
          float outA = cumAlpha + cirrusAlpha * (1.0 - cumAlpha);
          finalCol = (cumCol * cumAlpha + cirrusCol * cirrusAlpha * (1.0 - cumAlpha)) / max(outA, 1e-4);
          finalAlpha = outA;
        }

        // Gentle azimuth-aware horizon melt (max 0.22 preserves dramatic aerial cloud relief!)
        float horizonBlend = (1.0 - smoothstep(0.010, 0.088, viewDir.y)) * 0.22;
        vec3 horizonMeltCol = mix(uSkyMid, uSkyHorizon, clamp(sunCos * 0.5 + 0.5, 0.0, 1.0));
        finalCol = mix(finalCol, horizonMeltCol, horizonBlend);

        // Night alpha breathing room so starry sky gleams between cloud banks
        finalAlpha *= mix(1.0, 0.72, uNightFactor);
        if (finalAlpha <= 0.003) discard;

        gl_FragColor = vec4(finalCol, clamp(finalAlpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const cloudMesh = new THREE.Mesh(geo, mat);
  cloudMesh.name = "Manhattan_Cloud_Canopy";
  cloudMesh.frustumCulled = false;
  cloudMesh.castShadow = false;
  cloudMesh.receiveShadow = false;
  cloudMesh.renderOrder = -5;
  group.add(cloudMesh);
  scene.add(group);

  function update(
    time,
    sunDir,
    sunColor,
    skyTop,
    skyHorizon,
    nightFactor = 0.0,
    cloudCover = 0.44,
    skyMid = null,
    warmHorizon = null
  ) {
    uniforms.uTime.value = time;
    if (sunDir) {
      const uSun = uniforms.uSunDir.value;
      uSun.copy(sunDir).normalize();
      const sHzLen = Math.hypot(uSun.x, uSun.z);
      const stepScale = 0.30 + 0.18 * (1.0 - Math.max(0.0, Math.min(1.0, uSun.y)));
      if (sHzLen > 1e-3) {
        uniforms.uSunStep.value.set((uSun.x / sHzLen) * stepScale, (uSun.z / sHzLen) * stepScale);
      } else {
        uniforms.uSunStep.value.set(stepScale, 0.0);
      }
      if (Number.isFinite(warmHorizon)) {
        uniforms.uWarmHorizon.value = warmHorizon;
      } else {
        uniforms.uWarmHorizon.value =
          Math.max(0.0, Math.min(1.0, (0.48 - uSun.y) / 0.36)) * (1.0 - nightFactor * 0.85);
      }
    }
    if (sunColor) uniforms.uSunColor.value.copy(sunColor);
    if (skyTop) uniforms.uSkyTop.value.copy(skyTop);
    if (skyHorizon) uniforms.uSkyHorizon.value.copy(skyHorizon);
    if (skyMid) {
      uniforms.uSkyMid.value.copy(skyMid);
    } else if (skyTop && skyHorizon) {
      uniforms.uSkyMid.value.copy(skyHorizon).lerp(skyTop, 0.45);
    }
    uniforms.uNightFactor.value = nightFactor;
    uniforms.uCloudCover.value = cloudCover;
  }

  function keepCentered(cameraPos) {
    if (!cameraPos) return;
    group.position.set(cameraPos.x, Math.max(0, cameraPos.y - 720), cameraPos.z);
  }

  function setVisible(v) {
    group.visible = !!v;
  }

  function dispose() {
    geo.dispose();
    mat.dispose();
  }

  return { group, update, keepCentered, setVisible, dispose };
}
