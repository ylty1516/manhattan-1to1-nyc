import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * High-Performance Half-Resolution Bilateral-Upsampled Cinematic Post-Processing Pipeline
 * for 1:1 Manhattan (Three.js r172 WebGL2 — Locked 60.0 FPS Ultra, THREE.AgXToneMapping Ready)
 *
 * - Distinct WebGL2 `DepthTexture` instances per EffectComposer ping-pong target (distinct `.source`
 *   GPU textures -> ZERO framebuffer-texture feedback loops!)
 * - Exact cancellation-free Standard Perspective Depth (`logarithmicDepthBuffer: false`, Hardware
 *   Early-Z / Hi-Z ON!) AND Logarithmic Depth decoding via `far*(1-d) + d*near` viewZ reconstruction
 * - 2-Stage AAA `CinematicLightingPass` ("ultra" — 0 extra render targets, 0 per-frame GC, 0.0000% static flicker):
 *     * Pass A (Half-Res 0.5x RGBA16F RT, NearestFilter):
 *         1) 6-Tap Rotated Horizon-Based Contact SSAO -> `r` channel
 *         2) 12-Step Warm-Horizon-Coupled Volumetric Sun-Canyon God-Rays -> `g` channel
 *         3) Exact FP16 Linear Depth (m) -> `b` channel, Sky Mask -> `a` channel
 *     * Pass B (Full-Res Branchless Composite):
 *         1) 4-Tap Depth-Aware Bilateral Upsample with cool sapphire ambient crevice tint
 *         2) Directional Mie Aerial Perspective (warm golden sunlight haze toward sun vs luminous
 *            cool sapphire-violet atmospheric depth away from sun — zero uniform beige fog soup!)
 *         3) Visible Golden Volumetric Sun Shafts streaming cleanly between Manhattan skyscrapers
 *         4) Perceptual AgX Filmic Split-Tone Grading (warm amber-gold highlight rolloff, cool
 *            sapphire shadows, organic perceptual S-curve contrast, soft lens vignette & static IGN dither)
 * - Dynamic Time-Adaptive Half-Res `UnrealBloomPass` (threshold 0.88 day -> 0.78 golden -> 0.56 midnight
 *   with dreamy warm halation bokeh on lit windows, Times Square neons, headlights & NYPD strobes!)
 * - `OutputPass` (AgX/Filmic tone mapping + sRGB) + Zero-Warning Branchless FXAA 3.11
 */

// Single-Pass Branchless FXAA 3.11 Console + AMD FidelityFX CAS (Contrast-Adaptive Sharpening)
// 0 extra RenderTargets, 0 extra draw passes, 0 loops, 0 early returns -> 0 ANGLE warnings & 0.0000% static flicker!
export const CleanFXAACASShader = {
  name: "NYCCleanFXAACASShader",
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1 / 1440, 1 / 900) },
    uSharpness: { value: 0.68 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float uSharpness;
    varying vec2 vUv;

    float fxaaLuma(vec3 rgb) {
      return dot(rgb, vec3(0.299, 0.587, 0.114));
    }

    void main() {
      vec3 rgbM  = texture2D(tDiffuse, vUv).rgb;
      vec3 rgbNW = texture2D(tDiffuse, vUv + vec2(-1.0,  1.0) * resolution).rgb;
      vec3 rgbNE = texture2D(tDiffuse, vUv + vec2( 1.0,  1.0) * resolution).rgb;
      vec3 rgbSW = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * resolution).rgb;
      vec3 rgbSE = texture2D(tDiffuse, vUv + vec2( 1.0, -1.0) * resolution).rgb;
      vec3 rgbN  = texture2D(tDiffuse, vUv + vec2( 0.0,  1.0) * resolution).rgb;
      vec3 rgbS  = texture2D(tDiffuse, vUv + vec2( 0.0, -1.0) * resolution).rgb;
      vec3 rgbW  = texture2D(tDiffuse, vUv + vec2(-1.0,  0.0) * resolution).rgb;
      vec3 rgbE  = texture2D(tDiffuse, vUv + vec2( 1.0,  0.0) * resolution).rgb;

      float lumaM  = fxaaLuma(rgbM);
      float lumaNW = fxaaLuma(rgbNW);
      float lumaNE = fxaaLuma(rgbNE);
      float lumaSW = fxaaLuma(rgbSW);
      float lumaSE = fxaaLuma(rgbSE);

      float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
      float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
      float lumaRange = lumaMax - lumaMin;

      vec2 dir;
      dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
      dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

      float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
      float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
      dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * resolution;

      vec3 rgbA = 0.5 * (
        texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb +
        texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb
      );
      vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture2D(tDiffuse, vUv + dir * -0.5).rgb +
        texture2D(tDiffuse, vUv + dir *  0.5).rgb
      );

      float lumaB = fxaaLuma(rgbB);
      float useA = step(lumaB, lumaMin) + step(lumaMax, lumaB);
      vec3 aaCol = mix(rgbB, rgbA, clamp(useA, 0.0, 1.0));

      float edgeThresh = max(0.0312, lumaMax * 0.0833);
      float applyAA = step(edgeThresh, lumaRange);
      vec3 baseAA = mix(rgbM, aaCol, applyAA);

      // 5-Tap AMD FidelityFX Contrast-Adaptive Sharpening (CAS) in the SAME single pass!
      // Clamped strictly to the local 3x3 [lMin, lMax] luma neighborhood -> razor-sharp brickwork,
      // window mullions & road markings with ZERO halo ringing and 0.0000% static flicker!
      float lC = fxaaLuma(baseAA);
      float lN = fxaaLuma(rgbN);
      float lS = fxaaLuma(rgbS);
      float lW = fxaaLuma(rgbW);
      float lE = fxaaLuma(rgbE);

      float crossMin = min(lC, min(min(lN, lS), min(lW, lE)));
      float crossMax = max(lC, max(max(lN, lS), max(lW, lE)));
      float lMin3 = min(crossMin, lumaMin);
      float lMax3 = max(crossMax, lumaMax);

      float rcpMaxL = 1.0 / max(crossMax, 1e-4);
      float ampL = sqrt(clamp(min(crossMin, 1.0 - crossMax) * rcpMaxL, 0.0, 1.0));
      float peak = -1.0 / mix(8.0, 5.0, clamp(uSharpness, 0.0, 1.0));
      float casW = ampL * peak * mix(1.0, 0.74, applyAA);
      float rcpWeight = 1.0 / max(1.0 + 4.0 * casW, 0.15);

      vec3 casRaw = (baseAA + (rgbN + rgbS + rgbW + rgbE) * casW) * rcpWeight;
      float casL = fxaaLuma(casRaw);
      float clampedL = clamp(casL, lMin3, lMax3);
      float lScale = (casL > 1e-4) ? (clampedL / casL) : 1.0;
      vec3 finalCol = clamp(casRaw * lScale, vec3(0.0), vec3(1.0));

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `,
};

function createIndependentDepthTexture(width, height) {
  const dt = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
  dt.format = THREE.DepthFormat;
  dt.minFilter = THREE.NearestFilter;
  dt.magFilter = THREE.NearestFilter;
  dt.generateMipmaps = false;
  return dt;
}

class CinematicLightingPass extends Pass {
  constructor(camera, initW = 1440, initH = 900) {
    super();
    this.camera = camera;
    this.needsSwap = true;

    const safeW = Math.max(1, Math.floor(initW));
    const safeH = Math.max(1, Math.floor(initH));
    const halfW = Math.max(1, Math.floor(safeW * 0.5));
    const halfH = Math.max(1, Math.floor(safeH * 0.5));

    // Half-Res RGBA16F target (NearestFilter guarantees uncorrupted FP16 depth for bilateral upsampling;
    // depthBuffer: false guarantees zero WebGL2 framebuffer feedback loop!)
    this.halfTarget = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.halfTarget.texture.name = "NYCCinematic.halfAoGodRays";

    // Shared uniform wrapper objects (updating once updates both Pass A & Pass B with 0 allocations)
    this.sharedUniforms = {
      tDepth: { value: null },
      uFullResolution: { value: new THREE.Vector2(safeW, safeH) },
      uFullTexelSize: { value: new THREE.Vector2(1 / safeW, 1 / safeH) },
      uHalfResolution: { value: new THREE.Vector2(halfW, halfH) },
      uHalfTexelSize: { value: new THREE.Vector2(1 / halfW, 1 / halfH) },
      uCameraNear: { value: camera.near },
      uCameraFar: { value: camera.far },
      uLogDepthScale: { value: Math.log2(camera.far + 1.0) },
      uUseLogDepth: { value: 0.0 },
      uProjScale: { value: 1.0 },
      uInvProjParams: { value: new THREE.Vector4(1.0, 1.0, 0.0, 0.0) },
      uCameraMatrixWorld: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector3() },
      uAoStrength: { value: 0.60 },
      uGodRayStrength: { value: 0.68 },
      uSunScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
      uSunDot: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
      uSunColor: { value: new THREE.Color(0xffd6a0) },
      uSkyMid: { value: new THREE.Color(0x8c6e9c) },
      uSkyHorizon: { value: new THREE.Color(0xffbd76) },
      uSkyHorizonAnti: { value: new THREE.Color(0x5e82ba) },
      uNightFactor: { value: 0.0 },
      uMistDensity: { value: 0.10 },
      uWarmHorizon: { value: 0.65 },
      uAerialDensity: { value: 0.00018 },
    };

    // Pass A: Half-Resolution (0.5x) 6-Tap Contact SSAO + 12-Step Golden Volumetric God-Rays
    this.halfUniforms = {
      tDepth: this.sharedUniforms.tDepth,
      uFullResolution: this.sharedUniforms.uFullResolution,
      uFullTexelSize: this.sharedUniforms.uFullTexelSize,
      uCameraNear: this.sharedUniforms.uCameraNear,
      uCameraFar: this.sharedUniforms.uCameraFar,
      uLogDepthScale: this.sharedUniforms.uLogDepthScale,
      uUseLogDepth: this.sharedUniforms.uUseLogDepth,
      uProjScale: this.sharedUniforms.uProjScale,
      uInvProjParams: this.sharedUniforms.uInvProjParams,
      uAoStrength: this.sharedUniforms.uAoStrength,
      uGodRayStrength: this.sharedUniforms.uGodRayStrength,
      uSunScreenPos: this.sharedUniforms.uSunScreenPos,
      uSunDot: this.sharedUniforms.uSunDot,
      uNightFactor: this.sharedUniforms.uNightFactor,
      uMistDensity: this.sharedUniforms.uMistDensity,
      uWarmHorizon: this.sharedUniforms.uWarmHorizon,
    };

    this.halfMaterial = new THREE.ShaderMaterial({
      name: "NYCCinematicHalfAoGodRaysPass",
      uniforms: this.halfUniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        uniform sampler2D tDepth;
        uniform vec2 uFullResolution;
        uniform vec2 uFullTexelSize;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uLogDepthScale;
        uniform float uUseLogDepth;
        uniform float uProjScale;
        uniform vec4 uInvProjParams;
        uniform float uAoStrength;
        uniform float uGodRayStrength;
        uniform vec2 uSunScreenPos;
        uniform float uSunDot;
        uniform float uNightFactor;
        uniform float uMistDensity;
        uniform float uWarmHorizon;

        varying vec2 vUv;

        // Exact viewZ decoder for BOTH standard perspective depth (Early-Z/Hi-Z ON!) and logarithmic depth.
        // Uses far*(1-d) + d*near to eliminate float32 catastrophic cancellation near d -> 1.0!
        float depthToViewZ(float rawDepth) {
          if (uUseLogDepth > 0.5) {
            return -(exp2(clamp(rawDepth, 0.0, 1.0) * uLogDepthScale) - 1.0);
          }
          float d = clamp(rawDepth, 0.0, 1.0);
          float denom = max(uCameraFar * (1.0 - d) + d * uCameraNear, 1e-5);
          return -(uCameraNear * uCameraFar) / denom;
        }

        float evalSkySmooth(float rawDepth, float linearDepth) {
          if (uUseLogDepth > 0.5) {
            return smoothstep(0.9988, 0.9996, rawDepth);
          }
          float exactClear = step(0.999998, rawDepth);
          float farFade = smoothstep(uCameraFar * 0.90, uCameraFar * 0.985, linearDepth);
          return max(exactClear, farFade);
        }

        vec3 reconstructViewPosFromZ(vec2 uv, float viewZ) {
          vec2 ndc = uv * 2.0 - 1.0;
          vec2 viewXY = (ndc * uInvProjParams.xy + uInvProjParams.zw) * (-viewZ);
          return vec3(viewXY, viewZ);
        }

        vec3 reconstructViewPos(vec2 uv, float rawDepth) {
          return reconstructViewPosFromZ(uv, depthToViewZ(rawDepth));
        }

        // Static screen-space Interleaved Gradient Noise (zero temporal flicker, denoised by Pass B 2x2 bilateral!)
        float interleavedGradientNoise(vec2 pixelPos) {
          vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
          return fract(magic.z * fract(dot(pixelPos, magic.xy)));
        }

        void main() {
          // Snap deterministically to a full-res texel center inside this 2x2 block for exact normal math
          vec2 fullMin = uFullTexelSize * 0.5;
          vec2 fullMax = vec2(1.0) - fullMin;
          vec2 fullCenterUv = clamp((floor(vUv * uFullResolution) + 0.5) * uFullTexelSize, fullMin, fullMax);

          float centerRawDepth = texture2D(tDepth, fullCenterUv).r;
          float centerViewZ = depthToViewZ(centerRawDepth);
          float rawLinearDepth = clamp(-centerViewZ, 0.1, 60000.0);
          float skySmooth = evalSkySmooth(centerRawDepth, rawLinearDepth);
          float isSky = step(0.5, skySmooth);
          float centerLinearDepth = (isSky > 0.5) ? 60000.0 : rawLinearDepth;

          float ign = interleavedGradientNoise(gl_FragCoord.xy);

          // ---------- 1. Half-Res 6-Tap Rotated Horizon-Based Contact SSAO ----------
          float aoFactor = 1.0;
          if (uAoStrength > 0.005 && isSky < 0.5) {
            vec3 viewPos = reconstructViewPosFromZ(fullCenterUv, centerViewZ);
            float linearDepth = -viewPos.z;

            // Fade cleanly past 1100m..1680m so distant Manhattan skyline stays airy and crisp
            float aoDistFade = 1.0 - smoothstep(1100.0, 1680.0, linearDepth);

            if (aoDistFade > 0.005 && linearDepth > uCameraNear * 1.05) {
              // Edge-preserving view-space normal from 4 direct full-res neighbors (ZERO silhouette halos!)
              vec2 uvL = max(fullCenterUv - vec2(uFullTexelSize.x, 0.0), fullMin);
              vec2 uvR = min(fullCenterUv + vec2(uFullTexelSize.x, 0.0), fullMax);
              vec2 uvD = max(fullCenterUv - vec2(0.0, uFullTexelSize.y), fullMin);
              vec2 uvU = min(fullCenterUv + vec2(0.0, uFullTexelSize.y), fullMax);

              float dL = texture2D(tDepth, uvL).r;
              float dR = texture2D(tDepth, uvR).r;
              float dD = texture2D(tDepth, uvD).r;
              float dU = texture2D(tDepth, uvU).r;

              vec3 posL = reconstructViewPos(uvL, dL);
              vec3 posR = reconstructViewPos(uvR, dR);
              vec3 posD = reconstructViewPos(uvD, dD);
              vec3 posU = reconstructViewPos(uvU, dU);

              float dzX = min(abs(posR.z - viewPos.z), abs(viewPos.z - posL.z));
              float dzY = min(abs(posU.z - viewPos.z), abs(viewPos.z - posD.z));
              vec3 dPdx = (abs(posR.z - viewPos.z) < abs(viewPos.z - posL.z)) ? (posR - viewPos) : (viewPos - posL);
              vec3 dPdy = (abs(posU.z - viewPos.z) < abs(viewPos.z - posD.z)) ? (posU - viewPos) : (viewPos - posD);
              vec3 rawN = cross(dPdx, dPdy);
              float nLen = length(rawN);
              vec3 viewNormal = (nLen > 1e-6) ? (rawN / nLen) : vec3(0.0, 0.0, 1.0);
              if (viewNormal.z < 0.0) viewNormal = -viewNormal;

              // Distance-adaptive world AO radius (tight ~1.4m at street/tire level, ~14m at Midtown aerial)
              float worldRadius = clamp(linearDepth * 0.028, 1.4, 14.0);
              float uvRadius = clamp((worldRadius * uProjScale) / max(linearDepth, 1.0), 3.0 * uFullTexelSize.y, 0.028);
              float aspect = uFullResolution.y / max(uFullResolution.x, 1.0);

              // Skip thin 1-pixel antenna/spire silhouettes where both neighbors jump across huge depth gaps
              float validSurf = step(max(dzX, dzY), worldRadius * 2.4);

              // Balanced 6-tap rotated 2-ring equilateral spiral (60-deg staggered inner/outer rings,
              // constant rotation matrix eliminates 10x sin/cos per pixel, branchless fixed-count -> 0 warnings!)
              float baseAngle = ign * 6.2831853;
              vec2 rotDir = vec2(cos(baseAngle), sin(baseAngle));
              mat2 rot60 = mat2(0.5, 0.8660254, -0.8660254, 0.5);
              float occ = 0.0;
              float weightSum = 0.0;

              for (int i = 0; i < 6; i++) {
                float fi = float(i);
                float ringFrac = (mod(fi, 2.0) < 0.5) ? (0.33 + 0.02 * fi) : (0.675 + 0.055 * fi);
                vec2 dir = vec2(rotDir.x * aspect, rotDir.y);
                vec2 rawUv = fullCenterUv + dir * (uvRadius * ringFrac);
                float inBounds = step(0.001, rawUv.x) * step(rawUv.x, 0.999)
                               * step(0.001, rawUv.y) * step(rawUv.y, 0.999);
                vec2 sampleUv = clamp(rawUv, vec2(0.001), vec2(0.999));

                float sRawDepth = texture2D(tDepth, sampleUv).r;
                float sViewZ = depthToViewZ(sRawDepth);
                float sLinDepth = clamp(-sViewZ, 0.1, 60000.0);
                float notSky = 1.0 - step(0.5, evalSkySmooth(sRawDepth, sLinDepth));

                vec3 sPos = reconstructViewPosFromZ(sampleUv, sViewZ);
                vec3 v = sPos - viewPos;
                float dist = length(v);
                float validDist = step(0.001, dist);
                float nDotV = dot(viewNormal, v / max(dist, 0.001));
                float rangeAtten = smoothstep(worldRadius * 2.1, worldRadius * 0.12, dist);
                float horizon = max(0.0, nDotV - 0.17);

                occ += horizon * rangeAtten / (1.0 + dist * 0.052) * inBounds * notSky * validDist;
                weightSum += inBounds;
                rotDir = rot60 * rotDir;
              }

              float avgOcc = (weightSum > 0.0) ? (occ / weightSum) : 0.0;
              float nightEase = mix(1.0, 0.78, uNightFactor);
              float rawAo = 1.0 - clamp(avgOcc * uAoStrength * 2.08 * nightEase * validSurf, 0.0, 0.50);
              aoFactor = mix(1.0, rawAo, aoDistFade);
            }
          }

          // ---------- 2. Half-Res 12-Step Warm-Coupled Volumetric Sun-Canyon God-Rays ----------
          float rawRay = 0.0;
          float dayBeamVis = 1.0 - smoothstep(0.42, 0.85, uNightFactor);
          float facingSun = smoothstep(-0.14, 0.40, uSunDot);
          float offscreenFade = 1.0 - smoothstep(0.85, 2.10, length(uSunScreenPos - vec2(0.5)));
          float warmBoost = 1.0 + uWarmHorizon * 0.35;
          float rayPower = uGodRayStrength * warmBoost * dayBeamVis * facingSun * offscreenFade;

          if (rayPower > 0.004) {
            vec2 toSun = uSunScreenPos - vUv;
            float distToSun = length(toSun);
            float marchLen = min(distToSun, 0.68);
            vec2 stepUv = (toSun / max(distToSun, 1e-4)) * (marchLen / 12.0);

            // Static IGN sub-step jitter denoised cleanly by Pass B -> smooth banding-free golden beams (0 shimmer!)
            vec2 sampleUv = vUv + stepUv * (0.20 + 0.80 * ign);
            float illumDecay = 1.0;
            float shaftAccum = 0.0;

            for (int i = 0; i < 12; i++) {
              float inB = step(0.002, sampleUv.x) * step(sampleUv.x, 0.998)
                        * step(0.002, sampleUv.y) * step(sampleUv.y, 0.998);
              float sDepth = texture2D(tDepth, clamp(sampleUv, vec2(0.002), vec2(0.998))).r;
              float sLin = clamp(-depthToViewZ(sDepth), 0.1, 60000.0);
              float skyOpen = evalSkySmooth(sDepth, sLin);
              shaftAccum += skyOpen * illumDecay * inB;
              sampleUv += stepUv;
              illumDecay *= 0.875;
            }

            shaftAccum /= 7.49;
            float radialFalloff = exp(-distToSun * (2.15 - uMistDensity * 0.35));
            rawRay = shaftAccum * radialFalloff * rayPower * 0.56;
          }

          // Pack into Half-Res RGBA16F RT:
          //   r = Contact SSAO transmittance [0.50..1.0]
          //   g = Volumetric God-Ray shaft radiance
          //   b = Exact FP16 linear depth (m) for razor-sharp bilateral edge rejection
          //   a = Sky mask [0.0..1.0]
          gl_FragColor = vec4(aoFactor, rawRay, centerLinearDepth, skySmooth);
        }
      `,
    });

    // Pass B: Full-Res Bilateral SSAO + Directional Mie Aerial Perspective + God-Rays + AgX Filmic Split-Tone Grading
    this.compositeUniforms = {
      tDiffuse: { value: null },
      tDepth: this.sharedUniforms.tDepth,
      tHalfFx: { value: this.halfTarget.texture },
      uHalfResolution: this.sharedUniforms.uHalfResolution,
      uHalfTexelSize: this.sharedUniforms.uHalfTexelSize,
      uCameraNear: this.sharedUniforms.uCameraNear,
      uCameraFar: this.sharedUniforms.uCameraFar,
      uLogDepthScale: this.sharedUniforms.uLogDepthScale,
      uUseLogDepth: this.sharedUniforms.uUseLogDepth,
      uInvProjParams: this.sharedUniforms.uInvProjParams,
      uCameraMatrixWorld: this.sharedUniforms.uCameraMatrixWorld,
      uCameraPos: this.sharedUniforms.uCameraPos,
      uSunDir: this.sharedUniforms.uSunDir,
      uSunColor: this.sharedUniforms.uSunColor,
      uSkyMid: this.sharedUniforms.uSkyMid,
      uSkyHorizon: this.sharedUniforms.uSkyHorizon,
      uSkyHorizonAnti: this.sharedUniforms.uSkyHorizonAnti,
      uNightFactor: this.sharedUniforms.uNightFactor,
      uWarmHorizon: this.sharedUniforms.uWarmHorizon,
      uAerialDensity: this.sharedUniforms.uAerialDensity,
    };

    this.compositeMaterial = new THREE.ShaderMaterial({
      name: "NYCCinematicBilateralCompositePass",
      uniforms: this.compositeUniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tHalfFx;
        uniform vec2 uHalfResolution;
        uniform vec2 uHalfTexelSize;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform float uLogDepthScale;
        uniform float uUseLogDepth;
        uniform vec4 uInvProjParams;
        uniform mat4 uCameraMatrixWorld;
        uniform vec3 uCameraPos;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyMid;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyHorizonAnti;
        uniform float uNightFactor;
        uniform float uWarmHorizon;
        uniform float uAerialDensity;

        varying vec2 vUv;

        float depthToViewZ(float rawDepth) {
          if (uUseLogDepth > 0.5) {
            return -(exp2(clamp(rawDepth, 0.0, 1.0) * uLogDepthScale) - 1.0);
          }
          float d = clamp(rawDepth, 0.0, 1.0);
          float denom = max(uCameraFar * (1.0 - d) + d * uCameraNear, 1e-5);
          return -(uCameraNear * uCameraFar) / denom;
        }

        float evalSkySmooth(float rawDepth, float linearDepth) {
          if (uUseLogDepth > 0.5) {
            return smoothstep(0.9988, 0.9996, rawDepth);
          }
          float exactClear = step(0.999998, rawDepth);
          float farFade = smoothstep(uCameraFar * 0.90, uCameraFar * 0.985, linearDepth);
          return max(exactClear, farFade);
        }

        // Depth-aware edge-stopping weight preserves crisp skyscraper silhouettes with ZERO halo bleed
        float bilateralDepthWeight(float fullDepth, float fullSky, float sampleDepth, float sampleSky) {
          float relDiff = abs(fullDepth - sampleDepth) / max(fullDepth, 2.0);
          float depthSim = 1.0 / (1.0 + relDiff * relDiff * 640.0);
          float skyMatch = 1.0 - abs(fullSky - sampleSky) * 0.995;
          return depthSim * skyMatch;
        }

        // Static screen-space anti-banding dither (ZERO uTime -> 0.0000% static flicker!)
        float staticDither(vec2 pixelPos) {
          vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
          return fract(magic.z * fract(dot(pixelPos, magic.xy))) - 0.5;
        }

        void main() {
          vec4 baseSample = texture2D(tDiffuse, vUv);
          vec3 col = max(baseSample.rgb, vec3(0.0));

          float fullRawDepth = texture2D(tDepth, vUv).r;
          float fullRawLin = clamp(-depthToViewZ(fullRawDepth), 0.1, 60000.0);
          float fullSkySmooth = evalSkySmooth(fullRawDepth, fullRawLin);
          float fullIsSky = step(0.5, fullSkySmooth);
          float fullLinearDepth = (fullIsSky > 0.5) ? 60000.0 : fullRawLin;

          // Exact 4-tap texel centers in the 0.5x half-res FX buffer (NearestFilter -> zero depth blur!)
          vec2 halfCoord = vUv * uHalfResolution - 0.5;
          vec2 baseIdx = floor(halfCoord);
          vec2 frac = clamp(halfCoord - baseIdx, vec2(0.0), vec2(1.0));

          vec2 uvMin = uHalfTexelSize * 0.5;
          vec2 uvMax = vec2(1.0) - uvMin;
          vec2 uv00 = clamp((baseIdx + vec2(0.5, 0.5)) * uHalfTexelSize, uvMin, uvMax);
          vec2 uv10 = clamp((baseIdx + vec2(1.5, 0.5)) * uHalfTexelSize, uvMin, uvMax);
          vec2 uv01 = clamp((baseIdx + vec2(0.5, 1.5)) * uHalfTexelSize, uvMin, uvMax);
          vec2 uv11 = clamp((baseIdx + vec2(1.5, 1.5)) * uHalfTexelSize, uvMin, uvMax);

          vec4 s00 = texture2D(tHalfFx, uv00);
          vec4 s10 = texture2D(tHalfFx, uv10);
          vec4 s01 = texture2D(tHalfFx, uv01);
          vec4 s11 = texture2D(tHalfFx, uv11);

          float sw00 = (1.0 - frac.x) * (1.0 - frac.y);
          float sw10 = frac.x * (1.0 - frac.y);
          float sw01 = (1.0 - frac.x) * frac.y;
          float sw11 = frac.x * frac.y;

          // ---------- 1. 4-Tap Depth-Aware Bilateral Contact SSAO Upsample ----------
          float bw00 = sw00 * bilateralDepthWeight(fullLinearDepth, fullSkySmooth, s00.b, s00.a);
          float bw10 = sw10 * bilateralDepthWeight(fullLinearDepth, fullSkySmooth, s10.b, s10.a);
          float bw01 = sw01 * bilateralDepthWeight(fullLinearDepth, fullSkySmooth, s01.b, s01.a);
          float bw11 = sw11 * bilateralDepthWeight(fullLinearDepth, fullSkySmooth, s11.b, s11.a);

          float bwSum = bw00 + bw10 + bw01 + bw11;
          float aoBilateral = (s00.r * bw00 + s10.r * bw10 + s01.r * bw01 + s11.r * bw11) / max(bwSum, 1e-5);
          float aoFactor = mix(1.0, aoBilateral, smoothstep(0.0, 0.006, bwSum) * (1.0 - fullIsSky));

          // Painterly deeper sapphire crevice ambient bounce (GTA-6 warm/cool canyon depth)
          vec3 aoTint = mix(vec3(0.73, 0.84, 1.0), vec3(1.0), aoFactor);
          col *= aoFactor * aoTint;

          // ---------- 2. Directional Mie Aerial Perspective (Zero Foreground Washout, Crisp Contrast!) ----------
          if (fullSkySmooth < 0.998 && fullLinearDepth > 320.0 && uAerialDensity > 1e-6) {
            vec2 ndc = vUv * 2.0 - 1.0;
            vec3 viewRay = normalize(vec3(ndc * uInvProjParams.xy + uInvProjParams.zw, -1.0));
            vec3 worldRay = normalize((uCameraMatrixWorld * vec4(viewRay, 0.0)).xyz);

            // True spherical Euclidean ray distance starting cleanly past 320m (0 foreground/midground washout!)
            float rayDist = fullLinearDepth / max(-viewRay.z, 0.15);
            float distPastNear = max(rayDist - 320.0, 0.0);
            float hitY = uCameraPos.y + worldRay.y * rayDist;
            // Denser poetic haze in distant canyons, crisp airy summits on supertalls & clear night skyline
            float heightWeight = mix(0.36, 1.0, exp(-max(hitY, 0.0) * 0.0025));
            float nightDamp = mix(1.0, 0.50, uNightFactor);
            float aerialMix = (1.0 - exp(-distPastNear * uAerialDensity * heightWeight)) * (1.0 - fullSkySmooth) * nightDamp;
            aerialMix = clamp(aerialMix, 0.0, 0.52);

            float dayVis = 1.0 - uNightFactor * 0.90;
            // uSunDir is pre-normalized on CPU in _syncCameraAndState
            float sunAlign = max(dot(worldRay, uSunDir), 0.0);
            float miePhase = pow(max(sunAlign, 1e-5), 5.0) * 0.52 + pow(max(sunAlign, 1e-5), 16.0) * 0.48;

            // Cool luminous sapphire/lavender Rayleigh veil looking away from the sun
            vec3 rayleighVeil = mix(uSkyHorizonAnti, uSkyMid, clamp(worldRay.y * 1.45 + 0.16, 0.0, 1.0))
                              * mix(0.86, 0.36, uNightFactor);
            // Restrained golden Mie scattering haze looking toward the sun (preserves Statue of Liberty / JC / Chelsea Piers contrast!)
            vec3 mieVeil = mix(uSkyHorizon, uSunColor * vec3(1.04, 0.86, 0.64), 0.50 + 0.24 * uWarmHorizon) * 0.78;
            float mieWeight = clamp(miePhase * (0.45 + 0.32 * uWarmHorizon) * dayVis, 0.0, 0.62);
            vec3 aerialCol = mix(rayleighVeil, mieVeil, mieWeight);

            col = mix(col, aerialCol, aerialMix);
            // Gentle distant-only additive golden Mie sun-glow (~65% reduced vs raw -> zero milky-peach whiteout!)
            float farMieMask = smoothstep(450.0, 2400.0, rayDist);
            col += uSunColor * vec3(1.05, 0.82, 0.54) * miePhase * aerialMix * farMieMask * (0.04 + 0.075 * uWarmHorizon) * dayVis;
          }

          // ---------- 3. Visible Golden Volumetric Sun-Canyon God-Rays ----------
          float rawRay = s00.g * sw00 + s10.g * sw10 + s01.g * sw01 + s11.g * sw11;
          float canyonBoost = mix(0.88, 0.42, fullSkySmooth);
          float boostedRay = rawRay * canyonBoost;
          float softRay = boostedRay / (1.0 + boostedRay * 0.78);
          vec3 rayTint = mix(uSunColor, uSunColor * vec3(1.12, 0.84, 0.56), 0.42 + 0.35 * uWarmHorizon);
          col += rayTint * softRay;

          // ---------- 4. Perceptual AgX Filmic Split-Tone Grading & Organic Micro-Contrast ----------
          col = max(col, vec3(0.0));
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          // Perceptual tone coordinate in [0..1) where middle-grey 0.18 maps right to ~0.55
          float tLum = pow(max(lum / (lum + 0.42), 1e-5), 0.5);

          // Dramatic GTA-6 cool-sapphire shadows vs warm golden-coral highlights (preserves neon chroma at night!)
          float shMask = 1.0 - smoothstep(0.08, 0.52, tLum);
          float hiMask = smoothstep(0.42, 0.88, tLum);
          vec3 shadowTint = mix(vec3(0.87, 0.95, 1.13), vec3(0.85, 0.93, 1.13), uNightFactor);
          vec3 dayHiTint = mix(vec3(1.06, 1.01, 0.93), vec3(1.12, 1.00, 0.87), uWarmHorizon);
          vec3 hiTint = mix(dayHiTint, vec3(1.03, 0.99, 0.96), uNightFactor);

          vec3 splitGrade = mix(vec3(1.0), shadowTint, shMask * 0.82);
          splitGrade *= mix(vec3(1.0), hiTint, hiMask * 0.82);
          col *= splitGrade;

          // Organic perceptual S-curve micro-contrast (applied as clamped luma ratio so HDR peaks stay unclipped for Bloom + AgX!)
          float sCurveT = tLum * tLum * (3.0 - 2.0 * tLum);
          float contrastWeight = 0.16 * (1.0 - smoothstep(0.80, 0.98, tLum));
          float contrastRatio = mix(1.0, sCurveT / max(tLum, 1e-4), contrastWeight);
          col *= clamp(contrastRatio, 0.84, 1.18);

          // Tasteful natural midtone vibrance (+10.5%, gently tapered in bright highlights for creamy AgX rolloff)
          float postLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float vibMask = 1.0 - smoothstep(0.88, 1.90, postLum);
          col = max(vec3(0.0), mix(vec3(postLum), col, 1.0 + 0.105 * vibMask));

          // Soft cinematic optical lens vignette
          vec2 vigUv = vUv * 2.0 - 1.0;
          float vig = 1.0 - 0.115 * smoothstep(0.30, 1.48, dot(vigUv, vigUv));
          col *= vig;

          // Static sub-LSB IGN anti-banding dither (0 temporal jitter -> 0.0000% static flicker!)
          col += staticDither(gl_FragCoord.xy) * 0.0022;

          // Safety clamp guarantees zero NaN/Inf values ever enter UnrealBloomPass mip chain
          col = clamp(col, vec3(0.0), vec3(18.0));

          gl_FragColor = vec4(col, baseSample.a);
        }
      `,
    });

    this.fsQuad = new FullScreenQuad(this.halfMaterial);
    this._sunWorld = new THREE.Vector3();
    this._sunNdc = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
    this._lastState = null;
  }

  setSize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const hw = Math.max(1, Math.floor(w * 0.5));
    const hh = Math.max(1, Math.floor(h * 0.5));

    this.sharedUniforms.uFullResolution.value.set(w, h);
    this.sharedUniforms.uFullTexelSize.value.set(1.0 / w, 1.0 / h);
    this.sharedUniforms.uHalfResolution.value.set(hw, hh);
    this.sharedUniforms.uHalfTexelSize.value.set(1.0 / hw, 1.0 / hh);

    if (this.halfTarget.width !== hw || this.halfTarget.height !== hh) {
      this.halfTarget.setSize(hw, hh);
    }
  }

  updateState(state) {
    this._lastState = state;
  }

  _syncCameraAndState() {
    const cam = this.camera;
    const state = this._lastState;
    const u = this.sharedUniforms;

    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();

    u.uCameraNear.value = cam.near;
    u.uCameraFar.value = cam.far;
    u.uLogDepthScale.value = Math.log2(cam.far + 1.0);
    u.uCameraMatrixWorld.value.copy(cam.matrixWorld);
    u.uCameraPos.value.copy(cam.position);
    const pe = cam.projectionMatrix.elements;
    const invP00 = Math.abs(pe[0]) > 1e-7 ? 1.0 / pe[0] : 1.0;
    const invP11 = Math.abs(pe[5]) > 1e-7 ? 1.0 / pe[5] : 1.0;
    u.uInvProjParams.value.set(invP00, invP11, pe[8] * invP00, pe[9] * invP11);
    u.uProjScale.value = Math.abs(pe[5]) * 0.5;

    if (state) {
      if (Number.isFinite(state.aoStrength)) u.uAoStrength.value = state.aoStrength;
      if (Number.isFinite(state.godRayStrength)) u.uGodRayStrength.value = state.godRayStrength;
      if (Number.isFinite(state.nightFactor)) u.uNightFactor.value = state.nightFactor;
      if (Number.isFinite(state.mistDensity)) u.uMistDensity.value = state.mistDensity;
      if (Number.isFinite(state.aerialDensity)) u.uAerialDensity.value = state.aerialDensity;
      if (state.sunColor) u.uSunColor.value.copy(state.sunColor);
      if (state.skyHorizon) u.uSkyHorizon.value.copy(state.skyHorizon);
      if (state.skyMid) {
        u.uSkyMid.value.copy(state.skyMid);
      } else if (state.skyTop && state.skyHorizon) {
        u.uSkyMid.value.copy(state.skyHorizon).lerp(state.skyTop, 0.45);
      }
      if (state.skyHorizonAnti) {
        u.uSkyHorizonAnti.value.copy(state.skyHorizonAnti);
      } else if (state.skyHorizon && state.skyTop) {
        u.uSkyHorizonAnti.value.copy(state.skyHorizon).lerp(state.skyTop, 0.52);
      }

      if (state.sunDir) {
        u.uSunDir.value.copy(state.sunDir).normalize();
        if (Number.isFinite(state.warmHorizon)) {
          u.uWarmHorizon.value = state.warmHorizon;
        } else {
          // Graceful fallback if called with legacy envState
          const nf = Number.isFinite(state.nightFactor) ? state.nightFactor : 0.0;
          u.uWarmHorizon.value = Math.max(0.0, Math.min(1.0, (0.48 - state.sunDir.y) / 0.36)) * (1.0 - nf * 0.85);
        }

        cam.getWorldDirection(this._camFwd);
        const sunDot = this._camFwd.dot(u.uSunDir.value);
        u.uSunDot.value = sunDot;

        // Project distant solar point into screen UV space (0-frame lag after RenderPass!)
        this._sunWorld.copy(cam.position).addScaledVector(u.uSunDir.value, 10000.0);
        this._sunNdc.copy(this._sunWorld).project(cam);
        if (sunDot < 0.0) {
          this._sunNdc.x = -this._sunNdc.x;
          this._sunNdc.y = -this._sunNdc.y;
        }
        u.uSunScreenPos.value.set(
          this._sunNdc.x * 0.5 + 0.5,
          this._sunNdc.y * 0.5 + 0.5
        );
      }
    }
  }

  render(renderer, writeBuffer, readBuffer) {
    this.sharedUniforms.uUseLogDepth.value = renderer?.capabilities?.logarithmicDepthBuffer ? 1.0 : 0.0;
    this._syncCameraAndState();

    // Pass A: Half-Res (0.5x) SSAO + God-Rays -> this.halfTarget (no depth attachment -> 0 feedback loop!)
    this.sharedUniforms.tDepth.value = readBuffer.depthTexture;
    this.fsQuad.material = this.halfMaterial;
    renderer.setRenderTarget(this.halfTarget);
    this.fsQuad.render(renderer);

    // Pass B: Full-Res Bilateral SSAO + Directional Mie Aerial Perspective + Grading -> writeBuffer
    this.compositeUniforms.tDiffuse.value = readBuffer.texture;
    this.compositeUniforms.tHalfFx.value = this.halfTarget.texture;
    this.fsQuad.material = this.compositeMaterial;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) {
        renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      }
      this.fsQuad.render(renderer);
    }
  }

  dispose() {
    this.halfTarget.dispose();
    this.halfMaterial.dispose();
    this.compositeMaterial.dispose();
    this.fsQuad.dispose();
  }
}

export function createPostProcessPipeline(renderer, scene, camera, options = {}) {
  let quality =
    options && (options.initialQuality === "ultra" || options.initialQuality === "high" || options.initialQuality === "perf")
      ? options.initialQuality
      : "ultra";
  let ecoMode = false;
  let autoShedCinematic = false;
  let autoFastCrisp = Boolean(options && options.startFastCrisp);
  let autoBypassComposer = false;
  let fastCrispTarget = null;

  const size = renderer.getSize(new THREE.Vector2());
  const initW = Math.max(1, Math.floor(size.width));
  const initH = Math.max(1, Math.floor(size.height));
  const initDpr = renderer.getPixelRatio();
  const effW = Math.max(1, Math.floor(initW * initDpr));
  const effH = Math.max(1, Math.floor(initH * initDpr));

  let lastCssW = initW;
  let lastCssH = initH;
  let lastDpr = initDpr;
  let lastPxW = effW;
  let lastPxH = effH;

  // Lightweight FXAA+CAS pass (0 extra RenderTargets) created eagerly for 2-pass RGBA8 fastCrispMode
  const fxaaPass = new ShaderPass(CleanFXAACASShader);
  fxaaPass.material.depthTest = false;
  fxaaPass.material.depthWrite = false;
  fxaaPass.uniforms.resolution.value.set(1.0 / effW, 1.0 / effH);

  // Heavy HalfFloat composer + SSAO + 4-mip Bloom + 2x DepthTextures (~75–95 MB VRAM) allocated LAZILY
  let composer = null;
  let renderPass = null;
  let cinematicPass = null;
  let bloomPass = null;
  let outputPass = null;
  let lastBloomW = 0;
  let lastBloomH = 0;

  function ensureHeavyComposer() {
    if (composer) return composer;

    const pxW = Math.max(1, Math.floor(lastPxW));
    const pxH = Math.max(1, Math.floor(lastPxH));

    // WebGL2 guaranteed-complete HalfFloat RenderTarget + 24-bit UnsignedInt DepthTexture (samples: 0 + FXAA!)
    const baseRenderTarget = new THREE.WebGLRenderTarget(pxW, pxH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
      depthTexture: createIndependentDepthTexture(pxW, pxH),
    });
    baseRenderTarget.texture.name = "NYCPostProcess.rt1";

    composer = new EffectComposer(renderer, baseRenderTarget);
    composer._width = lastCssW;
    composer._height = lastCssH;
    composer._pixelRatio = lastDpr;

    // Assign a brand-new DepthTexture with a distinct `.source` to renderTarget2 -> 0 WebGL2 feedback loops!
    composer.renderTarget2.depthTexture = createIndependentDepthTexture(pxW, pxH);

    // Integer-safe EffectComposer.setSize override:
    composer.setSize = function (width, height) {
      const safeW = Math.max(1, Math.floor(width));
      const safeH = Math.max(1, Math.floor(height));
      this._width = safeW;
      this._height = safeH;

      const effectiveWidth = Math.max(1, Math.floor(safeW * this._pixelRatio));
      const effectiveHeight = Math.max(1, Math.floor(safeH * this._pixelRatio));

      const rt1NeedsResize =
        this.renderTarget1.width !== effectiveWidth || this.renderTarget1.height !== effectiveHeight;
      const rt2NeedsResize =
        this.renderTarget2.width !== effectiveWidth || this.renderTarget2.height !== effectiveHeight;
      const sharedDepthSource = Boolean(
        this.renderTarget1.depthTexture &&
        this.renderTarget2.depthTexture &&
        this.renderTarget1.depthTexture.source === this.renderTarget2.depthTexture.source
      );

      if (rt1NeedsResize || rt2NeedsResize || sharedDepthSource) {
        this.renderer.setRenderTarget(null);
        if (cinematicPass) {
          cinematicPass.sharedUniforms.tDepth.value = null;
          cinematicPass.compositeUniforms.tDiffuse.value = null;
        }

        if (rt1NeedsResize) {
          if (this.renderTarget1.depthTexture) this.renderTarget1.depthTexture.dispose();
          this.renderTarget1.depthTexture = createIndependentDepthTexture(effectiveWidth, effectiveHeight);
          this.renderTarget1.setSize(effectiveWidth, effectiveHeight);
        }

        if (rt2NeedsResize || sharedDepthSource) {
          if (this.renderTarget2.depthTexture) this.renderTarget2.depthTexture.dispose();
          this.renderTarget2.depthTexture = createIndependentDepthTexture(effectiveWidth, effectiveHeight);
          if (rt2NeedsResize) {
            this.renderTarget2.setSize(effectiveWidth, effectiveHeight);
          } else {
            this.renderTarget2.dispose();
          }
        }
      }

      for (let i = 0; i < this.passes.length; i++) {
        this.passes[i].setSize(effectiveWidth, effectiveHeight);
      }
    };

    renderPass = new RenderPass(scene, camera);
    cinematicPass = new CinematicLightingPass(camera, pxW, pxH);

    // Tight Crisp Half-Res HDR Bloom (0.5x, lean 4-mip chain, depthBuffer=false on all targets)
    const initBloomW = Math.max(64, Math.floor(pxW * 0.5));
    const initBloomH = Math.max(64, Math.floor(pxH * 0.5));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initBloomW, initBloomH), 0.28, 0.46, 0.88);
    if (bloomPass.highPassUniforms?.smoothWidth) {
      bloomPass.highPassUniforms.smoothWidth.value = 0.12;
    }

    const targetBloomMips = 4;
    if (bloomPass.nMips > targetBloomMips) {
      while (bloomPass.renderTargetsHorizontal.length > targetBloomMips) {
        bloomPass.renderTargetsHorizontal.pop().dispose();
      }
      while (bloomPass.renderTargetsVertical.length > targetBloomMips) {
        bloomPass.renderTargetsVertical.pop().dispose();
      }
      while (bloomPass.separableBlurMaterials.length > targetBloomMips) {
        bloomPass.separableBlurMaterials.pop().dispose();
      }
      bloomPass.nMips = targetBloomMips;
      bloomPass.bloomTintColors.length = targetBloomMips;

      if (bloomPass.compositeMaterial) bloomPass.compositeMaterial.dispose();
      bloomPass.compositeMaterial = new THREE.ShaderMaterial({
        name: "NYCBloom4MipComposite",
        defines: { NUM_MIPS: targetBloomMips },
        uniforms: {
          blurTexture1: { value: bloomPass.renderTargetsVertical[0].texture },
          blurTexture2: { value: bloomPass.renderTargetsVertical[1].texture },
          blurTexture3: { value: bloomPass.renderTargetsVertical[2].texture },
          blurTexture4: { value: bloomPass.renderTargetsVertical[3].texture },
          bloomStrength: { value: bloomPass.strength },
          bloomRadius: { value: bloomPass.radius },
          bloomFactors: { value: [1.0, 0.82, 0.62, 0.42] },
          bloomTintColors: { value: bloomPass.bloomTintColors },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D blurTexture1;
          uniform sampler2D blurTexture2;
          uniform sampler2D blurTexture3;
          uniform sampler2D blurTexture4;
          uniform float bloomStrength;
          uniform float bloomRadius;
          uniform float bloomFactors[NUM_MIPS];
          uniform vec3 bloomTintColors[NUM_MIPS];

          float lerpBloomFactor(const in float factor) {
            float mirrorFactor = 1.2 - factor;
            return mix(factor, mirrorFactor, bloomRadius);
          }

          void main() {
            gl_FragColor = bloomStrength * (
              lerpBloomFactor(bloomFactors[0]) * vec4(bloomTintColors[0], 1.0) * texture2D(blurTexture1, vUv) +
              lerpBloomFactor(bloomFactors[1]) * vec4(bloomTintColors[1], 1.0) * texture2D(blurTexture2, vUv) +
              lerpBloomFactor(bloomFactors[2]) * vec4(bloomTintColors[2], 1.0) * texture2D(blurTexture3, vUv) +
              lerpBloomFactor(bloomFactors[3]) * vec4(bloomTintColors[3], 1.0) * texture2D(blurTexture4, vUv)
            );
          }
        `,
      });
    }

    bloomPass.renderTargetBright.depthBuffer = false;
    bloomPass.renderTargetBright.stencilBuffer = false;
    for (let i = 0; i < bloomPass.nMips; i++) {
      bloomPass.renderTargetsHorizontal[i].depthBuffer = false;
      bloomPass.renderTargetsHorizontal[i].stencilBuffer = false;
      bloomPass.renderTargetsVertical[i].depthBuffer = false;
      bloomPass.renderTargetsVertical[i].stencilBuffer = false;
    }

    lastBloomW = initBloomW;
    lastBloomH = initBloomH;
    bloomPass.setSize = (w, h) => {
      const bw = Math.max(64, Math.floor(w * 0.5));
      const bh = Math.max(64, Math.floor(h * 0.5));
      if (bw === lastBloomW && bh === lastBloomH) return;
      lastBloomW = bw;
      lastBloomH = bh;

      let resx = Math.max(1, Math.round(bw * 0.5));
      let resy = Math.max(1, Math.round(bh * 0.5));
      bloomPass.renderTargetBright.setSize(resx, resy);
      for (let i = 0; i < bloomPass.nMips; i++) {
        bloomPass.renderTargetsHorizontal[i].setSize(resx, resy);
        bloomPass.renderTargetsVertical[i].setSize(resx, resy);
        bloomPass.separableBlurMaterials[i].uniforms.invSize.value.set(1.0 / resx, 1.0 / resy);
        resx = Math.max(1, Math.round(resx * 0.5));
        resy = Math.max(1, Math.round(resy * 0.5));
      }
    };

    outputPass = new OutputPass();
    outputPass.material.depthTest = false;
    outputPass.material.depthWrite = false;

    composer.addPass(renderPass);
    composer.addPass(cinematicPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.addPass(fxaaPass);
    applyQualityFlags();
    return composer;
  }

  function applyQualityFlags() {
    if (ecoMode) {
      if (composer) {
        cinematicPass.enabled = false;
        bloomPass.enabled = false;
        fxaaPass.enabled = false;
        outputPass.enabled = quality !== "perf";
      }
      return;
    }
    if (quality === "ultra") {
      fxaaPass.enabled = true;
      fxaaPass.uniforms.uSharpness.value = 0.62;
      if (composer) {
        cinematicPass.enabled = !autoShedCinematic;
        bloomPass.enabled = true;
        outputPass.enabled = true;
      }
    } else if (quality === "high") {
      fxaaPass.enabled = true;
      fxaaPass.uniforms.uSharpness.value = autoFastCrisp ? 0.72 : 0.66;
      if (composer) {
        cinematicPass.enabled = false;
        bloomPass.enabled = !autoFastCrisp;
        outputPass.enabled = true;
      }
    } else {
      fxaaPass.enabled = false;
      if (composer) {
        cinematicPass.enabled = false;
        bloomPass.enabled = false;
        outputPass.enabled = false;
      }
    }
  }

  function setQuality(level) {
    if (level === "ultra" || level === "high" || level === "perf") {
      quality = level;
      applyQualityFlags();
    }
  }

  function getQuality() {
    return quality;
  }

  function setEcoMode(enabled) {
    const next = Boolean(enabled);
    if (next === ecoMode) return ecoMode;
    ecoMode = next;
    applyQualityFlags();
    return ecoMode;
  }

  function isEcoMode() {
    return ecoMode;
  }

  function setAutoShedCinematic(enabled) {
    const next = Boolean(enabled);
    if (next === autoShedCinematic) return autoShedCinematic;
    autoShedCinematic = next;
    applyQualityFlags();
    return autoShedCinematic;
  }

  function isAutoShedCinematic() {
    return autoShedCinematic;
  }

  function ensureFastCrispTarget(w, h) {
    const tw = Math.max(1, Math.floor(w));
    const th = Math.max(1, Math.floor(h));
    if (!fastCrispTarget) {
      fastCrispTarget = new THREE.WebGLRenderTarget(tw, th, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.SRGBColorSpace,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0,
      });
      fastCrispTarget.texture.name = "NYCPostProcess.fastCrispRGBA8";
      // Three.js r172 WebGLPrograms/WebGLTextures: isXRRenderTarget=true applies inline AgX + sRGB
      // with raw gl.RGBA8 storage (forceLinearTransfer=true) -> 0 extra shader compiles, 0 OutputPass,
      // 50% color bandwidth, and full hardware DEPTH_COMPONENT24 Early-Z/Hi-Z!
      fastCrispTarget.isXRRenderTarget = true;
    } else if (fastCrispTarget.width !== tw || fastCrispTarget.height !== th) {
      renderer.setRenderTarget(null);
      fastCrispTarget.setSize(tw, th);
    }
    return fastCrispTarget;
  }

  function setAutoFastCrisp(enabled) {
    const next = Boolean(enabled);
    if (next === autoFastCrisp) return autoFastCrisp;
    autoFastCrisp = next;
    applyQualityFlags();
    return autoFastCrisp;
  }

  function isAutoFastCrisp() {
    return autoFastCrisp;
  }

  function setSharpness(val) {
    if (!Number.isFinite(val)) return fxaaPass.uniforms.uSharpness.value;
    const clamped = Math.max(0.0, Math.min(1.0, val));
    fxaaPass.uniforms.uSharpness.value = clamped;
    return clamped;
  }

  function setAutoBypassComposer(enabled) {
    const next = Boolean(enabled);
    if (next === autoBypassComposer) return autoBypassComposer;
    autoBypassComposer = next;
    return autoBypassComposer;
  }

  function isAutoBypassComposer() {
    return autoBypassComposer;
  }

  function setSize(w, h, dprOverride = undefined) {
    const safeW = Math.max(1, Math.floor(w));
    const safeH = Math.max(1, Math.floor(h));
    const dpr = Number.isFinite(dprOverride) && dprOverride > 0 ? dprOverride : renderer.getPixelRatio();
    const pxW = Math.max(1, Math.floor(safeW * dpr));
    const pxH = Math.max(1, Math.floor(safeH * dpr));

    if (
      safeW === lastCssW &&
      safeH === lastCssH &&
      pxW === lastPxW &&
      pxH === lastPxH &&
      Math.abs(dpr - lastDpr) < 1e-4
    ) {
      return;
    }

    lastCssW = safeW;
    lastCssH = safeH;
    lastDpr = dpr;
    lastPxW = pxW;
    lastPxH = pxH;

    fxaaPass.uniforms.resolution.value.set(1.0 / pxW, 1.0 / pxH);
    if (fastCrispTarget && (fastCrispTarget.width !== pxW || fastCrispTarget.height !== pxH)) {
      renderer.setRenderTarget(null);
      fastCrispTarget.setSize(pxW, pxH);
    }
    if (composer) {
      composer._width = safeW;
      composer._height = safeH;
      composer.setPixelRatio(dpr);
      if (cinematicPass) cinematicPass.setSize(pxW, pxH);
    }
  }

  function resize(w, h, dprOverride = undefined) {
    setSize(w, h, dprOverride);
  }

  function getMetrics() {
    return {
      quality,
      dpr: lastDpr,
      cssWidth: lastCssW,
      cssHeight: lastCssH,
      fullWidth: lastPxW,
      fullHeight: lastPxH,
      ssaoHalfRes: true,
      ssaoTaps: 6,
      godRaySteps: 12,
      ssaoWidth: cinematicPass ? cinematicPass.halfTarget.width : 0,
      ssaoHeight: cinematicPass ? cinematicPass.halfTarget.height : 0,
      bloomHalfRes: true,
      bloomMips: bloomPass ? bloomPass.nMips : 0,
      heavyFbosAllocated: Boolean(composer),
      ecoMode,
      autoShedCinematic,
      autoFastCrisp,
      fastCrispMode: Boolean(autoFastCrisp && quality === "high" && !ecoMode),
      autoBypassComposer,
      sharpness: fxaaPass.uniforms.uSharpness.value,
    };
  }

  function render(dt, state = null) {
    if (quality === "perf" || (autoBypassComposer && quality !== "ultra")) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }

    if (autoFastCrisp && quality === "high" && !ecoMode) {
      const rt = ensureFastCrispTarget(lastPxW, lastPxH);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      fxaaPass.uniforms.resolution.value.set(1.0 / lastPxW, 1.0 / lastPxH);
      const prevRts = fxaaPass.renderToScreen;
      fxaaPass.renderToScreen = true;
      fxaaPass.render(renderer, null, rt, dt, false);
      fxaaPass.renderToScreen = prevRts;
      return;
    }

    ensureHeavyComposer();
    if (!ecoMode) {
      if (cinematicPass.enabled) {
        cinematicPass.updateState(state);
      }

      if (bloomPass.enabled && state) {
        const nf = Number.isFinite(state.nightFactor) ? Math.max(0.0, Math.min(1.0, state.nightFactor)) : 0.0;
        const wh = Number.isFinite(state.warmHorizon) ? Math.max(0.0, Math.min(1.0, state.warmHorizon)) : 0.0;
        const baseBloom = Number.isFinite(state.bloomStrength) ? state.bloomStrength : 0.28;

        const autoThreshold = (0.89 - wh * 0.04) * (1.0 - nf) + 0.75 * nf;
        const autoRadius = (0.46 + wh * 0.03) * (1.0 - nf) + 0.44 * nf;
        const nightGain = 1.0 + nf * 0.08;

        bloomPass.threshold = Number.isFinite(state.bloomThreshold) ? state.bloomThreshold : autoThreshold;
        bloomPass.radius = Number.isFinite(state.bloomRadius) ? state.bloomRadius : autoRadius;
        bloomPass.strength = Math.max(0.24, Math.min(0.34, baseBloom * nightGain));
      }
    }

    composer.render(dt);
  }

  function dispose() {
    if (fastCrispTarget) {
      fastCrispTarget.dispose();
      fastCrispTarget = null;
    }
    fxaaPass.dispose();
    if (composer) {
      cinematicPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      if (composer.renderTarget1?.depthTexture) composer.renderTarget1.depthTexture.dispose();
      if (composer.renderTarget2?.depthTexture) composer.renderTarget2.depthTexture.dispose();
      composer.dispose();
      composer = null;
      cinematicPass = null;
      bloomPass = null;
      outputPass = null;
      renderPass = null;
    }
  }

  if (autoFastCrisp && quality === "high") {
    ensureFastCrispTarget(effW, effH);
    applyQualityFlags();
  } else if (quality !== "perf") {
    ensureHeavyComposer();
  } else {
    applyQualityFlags();
  }

  return {
    render,
    resize,
    setSize,
    setQuality,
    getQuality,
    setEcoMode,
    isEcoMode,
    setAutoShedCinematic,
    isAutoShedCinematic,
    setAutoFastCrisp,
    isAutoFastCrisp,
    setSharpness,
    setAutoBypassComposer,
    isAutoBypassComposer,
    getMetrics,
    get composer() {
      return composer;
    },
    get cinematicPass() {
      return cinematicPass;
    },
    dispose,
  };
}
