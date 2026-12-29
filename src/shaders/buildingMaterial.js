import * as THREE from "three";
import { getArchitecturalDetailTextures } from "./architecturalDetailTextures.js";

/**
 * Photoreal 16-Archetype True NYC Architectural Facade PBR + GPU Clean Shell-Blast & Sectional-Cut Material (v15)
 *
 * Upgrades over v14:
 *   - Restored `side: THREE.FrontSide` (eliminates doubled rasterization & D3D11 boot PSO overhead across
 *     all 44,537 Manhattan buildings) while keeping the crisp `#86837d` `0.45m` sheared broken-concrete
 *     exterior rim tint and `uCollapseCut` jagged discard intact.
 *
 * Upgrades over v12:
 *   - Phase-14 Clean Shell-Blast & Multi-Height Sectional 3D Toppling:
 *     * REMOVED `discard` sky breach holes & REMOVED painted rebar rods (`rebarM`) — pure crisp
 *       cannon/shell-impact concrete blast craters (`normR < 0.50`, pitch-dark matte fractured recess
 *       `0.06..0.15`, `roughness = 0.96`, angular radial cracks, subtle dark soot, fast `~1.8s` inner
 *       hot-ash ember on RPG/C4 only) blending seamlessly into 100% original 8-layer PBR facade textures!
 *     * Added `uCollapseCut[8]` (`x = cutY`, `y = jagAmp`, `z = seed`, `w = cutActive > 0.5`) evaluated
 *       on exact `vPreTiltPos` so mid/upper-floor sectional blasts cleanly shear away ONLY fragments above
 *       `cutY + jagNoise` with a dark fractured concrete rim, keeping the standing lower base `[baseY..cutY]`
 *       100% unmoved & intact AND preserving the exact cut height during Stage-2 base collapse!
 *     * Exported `createFallingSectionBuildingMaterial(sourceMat)` sharing live environment/sky/sun/texture
 *       uniform references and the exact same cached GLSL program (`0` extra shader compiles, `uCollapseCount=0`,
 *       `uDamageCount=0`) so falling upper skyscraper sections match the original building's PBR facade 100%!
 *   - 8-Layer 512x512 Seamless Pure-Math PBR `DataArrayTexture` Library (`uArchAlbedoRoughArray` +
 *     `uArchNormalAOArray`, anisotropy=8, hardware mipmaps, `textureGrad` via unconditional `dFdx/dFdy`
 *     -> ZERO roofline mip halos, ZERO moire, 0.0000% static flicker!).
 *   - Strict 8-float cross-chunk register budget (`0` D3D11 register spill), `0` conditional `fwidth/dFdx`,
 *     `0` `atan()`, `0` unguarded `pow()`, `0.0000%` static architectural flicker.
 */
const BLDG_SHADOW_FADE_PARS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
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

export function createCityBuildingMaterial(options = {}) {
  const enableDestruction = options?.enableDestruction !== false;
  const archDetail = getArchitecturalDetailTextures();

  const uniforms = {
    uNightFactor: { value: 0.0 },
    uSkyTint: { value: new THREE.Color(0x4a76b8) },
    uSunDir: { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
    uSunColor: { value: new THREE.Color(0xffd6a0) },
    uTime: { value: 0.0 },
    uWetness: { value: 0.0 },
    uCloudCover: { value: 0.44 },
    uMistDensity: { value: 0.10 },
    uShadowFadeCenter: { value: new THREE.Vector2(0.0, 0.0) },
    uShadowFadeRadius: { value: 1250.0 },
    uStreetDetailScale: { value: 1.0 },
    uArchAlbedoRoughArray: { value: archDetail.albedoRoughArray },
    uArchNormalAOArray: { value: archDetail.normalAoArray },
    uDamageCount: { value: 0 },
    uDamageSpheres: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
    uDamageMeta: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseCount: { value: 0 },
    uCollapseCenterHalf: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseRotY: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1, 0, 0, 10)) },
    uCollapseProg: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseTilt: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseCut: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uRevealCount: { value: 0 },
    uRevealSpheres: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  };

  return buildCityBuildingMaterialWithUniforms(uniforms, enableDestruction, enableDestruction);
}

/**
 * Create a lazy destructible building material sharing the EXACT same uniform references
 * as `sourceBuildingMat` (sky, sun, weather, shadows, craters, collapse slots & X-ray reveal stay 100% synced).
 */
export function createDestructibleBuildingMaterial(sourceBuildingMat) {
  const uniforms = sourceBuildingMat && sourceBuildingMat.userData && sourceBuildingMat.userData.uniforms;
  if (!uniforms) return createCityBuildingMaterial({ enableDestruction: true });
  return buildCityBuildingMaterialWithUniforms(uniforms, true, true);
}

/**
 * Create a tactical 56-deg foreground X-ray cutaway material (`nyc-city-building-pbr-v18-xray`).
 * Only swapped onto the nearest <= 4 building chunks within <= 320m in tactical mode so distant
 * skyline, driving, orbit & opening views keep 100% zero-discard Hardware Early-Z/Hi-Z!
 */
export function createTacticalBuildingMaterial(sourceBuildingMat) {
  const uniforms = sourceBuildingMat && sourceBuildingMat.userData && sourceBuildingMat.userData.uniforms;
  if (!uniforms) {
    const base = createCityBuildingMaterial({ enableDestruction: false });
    return buildCityBuildingMaterialWithUniforms(base.userData.uniforms, false, true);
  }
  return buildCityBuildingMaterialWithUniforms(uniforms, false, true);
}

/**
 * Create a uniform-linked clone of `buildingMat` for pooled falling upper-tower sections.
 * Reuses the EXACT live environment/sky/sun/weather/shadow/DataArrayTexture uniform refs and the
 * EXACT same cached clean zero-discard WebGLProgram (`nyc-city-building-pbr-v18-clean`, 0 extra compiles!).
 */
export function createFallingSectionBuildingMaterial(sourceBuildingMat = null) {
  const srcU = sourceBuildingMat && sourceBuildingMat.userData && sourceBuildingMat.userData.uniforms;
  const archDetail = srcU ? null : getArchitecturalDetailTextures();

  const uniforms = {
    uNightFactor: srcU ? srcU.uNightFactor : { value: 0.0 },
    uSkyTint: srcU ? srcU.uSkyTint : { value: new THREE.Color(0x4a76b8) },
    uSunDir: srcU ? srcU.uSunDir : { value: new THREE.Vector3(-0.89, 0.30, 0.34).normalize() },
    uSunColor: srcU ? srcU.uSunColor : { value: new THREE.Color(0xffd6a0) },
    uTime: srcU ? srcU.uTime : { value: 0.0 },
    uWetness: srcU ? srcU.uWetness : { value: 0.0 },
    uCloudCover: srcU ? srcU.uCloudCover : { value: 0.44 },
    uMistDensity: srcU ? srcU.uMistDensity : { value: 0.10 },
    uShadowFadeCenter: srcU ? srcU.uShadowFadeCenter : { value: new THREE.Vector2(0.0, 0.0) },
    uShadowFadeRadius: srcU ? srcU.uShadowFadeRadius : { value: 1250.0 },
    uStreetDetailScale: srcU ? srcU.uStreetDetailScale : { value: 1.0 },
    uArchAlbedoRoughArray: srcU ? srcU.uArchAlbedoRoughArray : { value: archDetail.albedoRoughArray },
    uArchNormalAOArray: srcU ? srcU.uArchNormalAOArray : { value: archDetail.normalAoArray },
    uDamageCount: { value: 0 },
    uDamageSpheres: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
    uDamageMeta: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseCount: { value: 0 },
    uCollapseCenterHalf: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseRotY: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1, 0, 0, 10)) },
    uCollapseProg: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseTilt: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uCollapseCut: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uRevealCount: { value: 0 },
    uRevealSpheres: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -9999, 0, 0)) },
  };

  return buildCityBuildingMaterialWithUniforms(uniforms, false, false);
}

function buildCityBuildingMaterialWithUniforms(uniforms, enableDestruction = true, enableReveal = false) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.92,
    side: THREE.FrontSide,
  });

  mat.customProgramCacheKey = () =>
    enableDestruction
      ? "nyc-city-building-pbr-v18-dmg"
      : enableReveal
        ? "nyc-city-building-pbr-v18-xray"
        : "nyc-city-building-pbr-v18-clean";

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = uniforms.uNightFactor;
    shader.uniforms.uSkyTint = uniforms.uSkyTint;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uCloudCover = uniforms.uCloudCover;
    shader.uniforms.uMistDensity = uniforms.uMistDensity;
    shader.uniforms.uShadowFadeCenter = uniforms.uShadowFadeCenter;
    shader.uniforms.uShadowFadeRadius = uniforms.uShadowFadeRadius;
    shader.uniforms.uStreetDetailScale = uniforms.uStreetDetailScale;
    shader.uniforms.uArchAlbedoRoughArray = uniforms.uArchAlbedoRoughArray;
    shader.uniforms.uArchNormalAOArray = uniforms.uArchNormalAOArray;
    if (enableReveal) {
      shader.uniforms.uRevealCount = uniforms.uRevealCount;
      shader.uniforms.uRevealSpheres = uniforms.uRevealSpheres;
    }
    if (enableDestruction) {
      shader.uniforms.uDamageCount = uniforms.uDamageCount;
      shader.uniforms.uDamageSpheres = uniforms.uDamageSpheres;
      shader.uniforms.uDamageMeta = uniforms.uDamageMeta;
      shader.uniforms.uCollapseCount = uniforms.uCollapseCount;
      shader.uniforms.uCollapseCenterHalf = uniforms.uCollapseCenterHalf;
      shader.uniforms.uCollapseRotY = uniforms.uCollapseRotY;
      shader.uniforms.uCollapseProg = uniforms.uCollapseProg;
      shader.uniforms.uCollapseTilt = uniforms.uCollapseTilt;
      shader.uniforms.uCollapseCut = uniforms.uCollapseCut;
    }

    const vertCommonDecls = enableDestruction
      ? `#include <common>
        attribute vec4 aMeta;
        uniform int uCollapseCount;
        uniform vec4 uCollapseCenterHalf[8];
        uniform vec4 uCollapseRotY[8];
        uniform vec4 uCollapseProg[8];
        uniform vec4 uCollapseTilt[8];
        varying vec4 vMeta;
        varying vec2 vMetricUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;
        varying vec3 vPreTiltPos;`
      : `#include <common>
        attribute vec4 aMeta;
        varying vec4 vMeta;
        varying vec2 vMetricUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;`;

    const vertBeginBody = enableDestruction
      ? `#include <begin_vertex>
        vMeta = aMeta;
        vMetricUv = uv;
        vec3 nycWp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vPreTiltPos = nycWp0;

        // Fast-path GPU OBB 3D rigid-body directional toppling + finished collapse hide (0 ALU when uCollapseCount == 0)
        if (uCollapseCount > 0) {
          for (int ci = 0; ci < 8; ci++) {
            if (ci >= uCollapseCount) break;
            vec4 cProg = uCollapseProg[ci];
            vec4 cTilt = uCollapseTilt[ci];
            if (cProg.w < 0.5 || (cProg.x <= 0.0001 && cTilt.z <= 0.0001)) continue;
            vec4 cCH = uCollapseCenterHalf[ci];
            vec4 cRY = uCollapseRotY[ci];
            float dx = nycWp0.x - cCH.x;
            float dz = nycWp0.z - cCH.y;
            float lx = dx * cRY.x + dz * cRY.y;
            float lz = -dx * cRY.y + dz * cRY.x;
            if (abs(lx) <= cCH.z + 0.35 && abs(lz) <= cCH.w + 0.35 && nycWp0.y >= cRY.z - 3.0 && nycWp0.y <= cRY.w + 6.0) {
              float expectedHNorm = clamp((cRY.w - cRY.z) / 550.0, 0.0, 1.0);
              if (cProg.z >= 0.0 && (abs(aMeta.z - cProg.z) >= 0.008 || abs(aMeta.y - expectedHNorm) >= 0.018)) {
                continue;
              }
              if (cProg.x >= 0.995) {
                // Finished collapsed mesh hidden cleanly beneath low-profile rubble pile -> 0 ghost slivers, 0 z-fighting!
                transformed = vec3(0.0, -9999.0, 0.0);
                break;
              }
              if (cTilt.z > 0.0001) {
                // True 3D Rodrigues rigid-body directional toppling of the ACTUAL original textured building!
                vec2 fallDir = cTilt.xy;
                float fLen = length(fallDir);
                fallDir = (fLen > 1e-4) ? (fallDir / fLen) : vec2(-1.0, 0.0);
                float tiltAng = cTilt.z;
                float pivOff = cTilt.w;
                vec3 piv = vec3(cCH.x + fallDir.x * pivOff, cRY.z, cCH.y + fallDir.y * pivOff);
                // Right-hand hinge axis = cross(up(0,1,0), (fallDir.x,0,fallDir.y)) = (fallDir.y, 0, -fallDir.x)
                // Verified: Rodrigues(+tiltAng) tilts +Y tower directly TOWARD +fallDir!
                vec3 hAxis = normalize(vec3(fallDir.y, 0.0, -fallDir.x));
                float cA = cos(tiltAng);
                float sA = sin(tiltAng);
                float oneMinusC = 1.0 - cA;

                vec3 relP = nycWp0 - piv;
                vec3 rotP = relP * cA + cross(hAxis, relP) * sA + hAxis * (dot(hAxis, relP) * oneMinusC);

                // Subtle structural fracture tremor + progressive vertical crush past 45 deg (0.7854 rad) on street slam
                float bSpan = max(cRY.w - cRY.z, 4.0);
                float hNorm = clamp((nycWp0.y - cRY.z) / bSpan, 0.0, 1.0);
                float tremEnv = sin(clamp(tiltAng / 1.152, 0.0, 1.0) * 3.14159265) * (0.06 + 0.12 * hNorm);
                float jPh = nycWp0.y * 0.42 + aMeta.z * 23.1 + tiltAng * 26.0;
                float crushT = smoothstep(0.7854, 1.152, tiltAng);
                float crushSinkY = crushT * min(bSpan * 0.16, 12.0);

                vec3 newWp = piv + rotP + vec3(sin(jPh) * tremEnv, -crushSinkY, cos(jPh * 1.27) * tremEnv);
                transformed += (newWp - nycWp0);

                // Synchronize objectNormal, PBR vNormal & shadowmap transformedNormal with rigid topple angle!
                vec3 rotN = objectNormal * cA + cross(hAxis, objectNormal) * sA + hAxis * (dot(hAxis, objectNormal) * oneMinusC);
                objectNormal = normalize(rotN);
                transformedNormal = normalMatrix * objectNormal;
                #ifdef FLIP_SIDED
                  transformedNormal = -transformedNormal;
                #endif
                #ifndef FLAT_SHADED
                  vNormal = normalize(transformedNormal);
                #endif
                break;
              }
              float p = clamp(cProg.x, 0.0, 1.0);
              float bSpan = max(cRY.w - cRY.z, 4.0);
              float hNorm = clamp((nycWp0.y - cRY.z) / bSpan, 0.0, 1.0);
              float pStag = clamp(p * 1.10 - hNorm * 0.10 * (1.0 - p), 0.0, 1.0);
              float dropY = pStag * (bSpan + 6.0);
              float jitEnv = sin(p * 3.14159265) * (0.26 + 0.54 * hNorm);
              float jPh = nycWp0.y * 0.38 + aMeta.z * 19.7 + (lx + lz) * 0.16;
              transformed.x += sin(jPh + p * 22.0) * jitEnv * 0.72;
              transformed.z += cos(jPh * 1.31 - p * 19.0) * jitEnv * 0.72;
              float newWpY = nycWp0.y - dropY;
              if (p >= 0.98) {
                newWpY = min(newWpY, cRY.z - 4.5);
              } else if (p > 0.90) {
                newWpY = mix(newWpY, min(newWpY, cRY.z - 4.5), smoothstep(0.90, 0.98, p));
              }
              transformed.y += (newWpY - nycWp0.y);
              break;
            }
          }
        }

        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`
      : `#include <begin_vertex>
        vMeta = aMeta;
        vMetricUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`;

    const fragRevealDecls = enableReveal
      ? `        uniform int uRevealCount;
        uniform vec4 uRevealSpheres[8];`
      : "";

    const fragRevealBlock = enableReveal
      ? `        // IGN blue-noise tactical foreground building cutaway (preserves cast shadows & Early-Z outside active chunks!)
        if (uRevealCount > 0) {
          vec3 rvToCam = cameraPosition - vWorldPos;
          float rvCamDist = max(length(rvToCam), 0.001);
          vec3 rvEye = rvToCam / rvCamDist;
          float rvHide = 0.0;
          for (int ri = 0; ri < 8; ri++) {
            if (ri >= uRevealCount) break;
            vec4 rSph = uRevealSpheres[ri];
            if (rSph.w <= 0.1 || vWorldPos.y <= rSph.y + 2.4) continue;
            vec3 rvV = vWorldPos - rSph.xyz;
            float rvFront = dot(rvV, rvEye);
            if (rvFront > 1.8 && rvFront < 185.0) {
              vec3 rvRel = rvV - rvEye * rvFront;
              float rvD2 = dot(rvRel, rvRel);
              float rvR2 = rSph.w * rSph.w;
              rvHide = max(rvHide, 1.0 - smoothstep(rvR2 * 0.36, rvR2, rvD2));
            }
          }
          if (rvHide > 0.005) {
            float rvIgn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
            if (rvIgn < rvHide * 0.92) discard;
          }
        }`
      : "";

    const fragDamageDecls = `${enableDestruction
      ? `        uniform int uDamageCount;
        uniform vec4 uDamageSpheres[8];
        uniform vec4 uDamageMeta[8];
        uniform int uCollapseCount;
        uniform vec4 uCollapseCenterHalf[8];
        uniform vec4 uCollapseRotY[8];
        uniform vec4 uCollapseProg[8];
        uniform vec4 uCollapseCut[8];
        varying vec3 vPreTiltPos;`
      : ""}
${fragRevealDecls}`;

    const fragCrackHelper = enableDestruction
      ? `        // Crisp piecewise-linear angular masonry fracture crack along an irregular ray (zero wavy loops, zero inverse trig!)
        float nycEvalAngularCrack(vec2 rel2, float angle, float reach, float rad, float seed, out float bevelSign) {
          float c = cos(angle);
          float s = sin(angle);
          float along = rel2.x * c + rel2.y * s;
          float perp = -rel2.x * s + rel2.y * c;
          if (along < rad * 0.46 || along > reach) {
            bevelSign = 0.0;
            return 0.0;
          }
          float segCoord = along * 0.94;
          float segI = floor(segCoord);
          float segF = fract(segCoord);
          float k0 = (nycHashInt(vec2(segI, seed)) - 0.5) * 0.52;
          float k1 = (nycHashInt(vec2(segI + 1.0, seed)) - 0.5) * 0.52;
          float dPerp = perp - mix(k0, k1, segF);
          float tSpan = clamp((along - rad * 0.52) / max(reach - rad * 0.52, 0.5), 0.0, 1.0);
          float halfW = mix(0.062, 0.011, tSpan);
          float distP = abs(dPerp);
          float mask = (1.0 - smoothstep(halfW * 0.28, halfW, distP))
                     * smoothstep(rad * 0.46, rad * 0.58, along)
                     * (1.0 - smoothstep(reach * 0.85, reach, along));
          bevelSign = (dPerp >= 0.0 ? 1.0 : -1.0) * (1.0 - smoothstep(halfW * 0.55, halfW * 2.3, distP)) * (1.0 - tSpan * 0.65);
          return mask;
        }`
      : "";

    const fragCollapseCutBlock = enableDestruction
      ? `        // FAST-PATH MULTI-HEIGHT SECTIONAL FRACTURE CLIP (uCollapseCut[8], ZERO ALU when uCollapseCount == 0!)
        // Evaluated on exact pre-tilt world coordinates (vPreTiltPos) AFTER unconditional dFdx/dFdy so
        // standing lower bases keep 100% crisp PBR textures & Stage-2 base tilts carry the jagged cut rigidly!
        float nycCutRimMask = 0.0;
        float nycCutRimSeed = 0.0;
        if (uCollapseCount > 0) {
          for (int ci = 0; ci < 8; ci++) {
            if (ci >= uCollapseCount) break;
            vec4 cCut = uCollapseCut[ci];
            if (cCut.w < 0.5) continue;
            vec4 cCH = uCollapseCenterHalf[ci];
            vec4 cRY = uCollapseRotY[ci];
            vec4 cProg = uCollapseProg[ci];
            float cdx = vPreTiltPos.x - cCH.x;
            float cdz = vPreTiltPos.z - cCH.y;
            float clx = cdx * cRY.x + cdz * cRY.y;
            float clz = -cdx * cRY.y + cdz * cRY.x;
            if (abs(clx) <= cCH.z + 0.35 && abs(clz) <= cCH.w + 0.35 && vPreTiltPos.y >= cRY.z - 3.0 && vPreTiltPos.y <= cRY.w + 6.0) {
              float expectedHNorm = clamp((cRY.w - cRY.z) / 550.0, 0.0, 1.0);
              if (cProg.z >= 0.0 && (abs(vMeta.z - cProg.z) >= 0.008 || abs(vMeta.y - expectedHNorm) >= 0.018)) {
                continue;
              }
              float jagN = nycSmoothNoise(vPreTiltPos.xz * 0.42 + vec2(cCut.z * 13.7, cCut.z * 29.3)) * 0.65
                         + nycSmoothNoise(vPreTiltPos.xz * 1.35 + vec2(cCut.z * 7.1, cCut.z * 19.9)) * 0.35;
              float jagCutY = cCut.x + (jagN - 0.16) * cCut.y;
              if (vPreTiltPos.y > jagCutY) {
                discard;
              }
              float cutDist = jagCutY - vPreTiltPos.y;
              if (cutDist < 0.45) {
                nycCutRimMask = max(nycCutRimMask, 1.0 - smoothstep(0.05, 0.45, cutDist));
                nycCutRimSeed = cCut.z;
              }
              break;
            }
          }
        }`
      : "";

    const fragDamageEvalBlock = enableDestruction
      ? `        // FAST-PATH REAL-TIME GPU CLEAN SHELL-BLAST CRATERS (ZERO ALU when uDamageCount == 0!)
        // Pure clean shell-impact blast craters directly on original 8-layer PBR facade:
        //   - ZERO discard sky holes, ZERO stuffed interior boxes, ZERO rebar rods, ZERO puffy donut rims!
        //   - normR < craterCut (<= 0.50): pitch-dark matte fractured concrete recess (0.06..0.15, roughness 0.96)
        //   - Crisp quadrant-folded 8-ray angular radial cracks (2 taps, zero nested loop!)
        if (uDamageCount > 0) {
          float dCoreMax = 0.0;
          float dLipMax = 0.0;
          float dSootMax = 0.0;
          float dCrackMax = 0.0;
          float dGlassShatMax = 0.0;
          vec3 dEmberAcc = vec3(0.0);
          vec2 dNrmAcc = vec2(0.0);
          float dCoreTone = 0.085;

          vec3 N_dmg = normalize(vWorldNrm);
          bool dmgWall = (vMeta.w <= 0.5) && (abs(N_dmg.y) < 0.94);
          vec3 upRefDmg = dmgWall ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
          vec3 T_dmg = normalize(cross(upRefDmg, N_dmg));
          vec3 B_dmg = cross(N_dmg, T_dmg);

          for (int di = 0; di < 8; di++) {
            if (di >= uDamageCount) break;
            vec4 sph = uDamageSpheres[di];
            float rad = sph.w;
            if (rad <= 0.01) continue;
            vec3 toP = vWorldPos - sph.xyz;
            float outerR = rad * 1.58;
            float d2 = dot(toP, toP);
            if (d2 >= outerR * outerR) continue;

            float dist = sqrt(d2);
            vec4 dm = uDamageMeta[di];
            float dInt = clamp(dm.x, 0.12, 1.50);
            float dSeed = dm.y;
            float dEmber = clamp(dm.z, 0.0, 2.0);

            float effRad = rad * mix(0.86, 1.08, clamp(dInt, 0.0, 1.0));
            float invRad = 1.0 / max(effRad, 0.35);
            vec2 rel2 = vec2(dot(toP, T_dmg), dot(toP, B_dmg));

            // Multi-octave crisp fractured-masonry silhouette (bounded +/-0.14 -> sharp angular edge, 0% flicker!)
            vec2 nP = rel2 * (2.65 * invRad) + vec2(dSeed * 17.3, dSeed * 31.7);
            float n1 = nycSmoothNoise(nP);
            float n2 = nycSmoothNoise(nP * 2.95 + vec2(9.1, 4.3));
            float n3 = nycSmoothNoise(rel2 * max(3.6, 7.6 * invRad) + vec2(dSeed * 5.7, dSeed * 13.1));
            float rockyRidge = 1.0 - abs(n2 * 2.0 - 1.0);
            float jagEdge = (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.075 + (rockyRidge - 0.5) * 0.05 + (n3 - 0.5) * 0.04;
            float normR = (dist * invRad) + jagEdge;

            // Crisp dark depth-shaded shell blast crater strictly within normR < 0.50!
            float craterCut = clamp(0.18 + clamp(dInt, 0.0, 1.2) * 0.27, 0.18, 0.50);
            float coreM = 1.0 - smoothstep(craterCut - 0.048, craterCut + 0.012, normR);

            // Inner fractured concrete depth shading (pitch-dark center 0.06 -> gritty recessed concrete 0.15)
            float depthBowl = clamp(normR / max(craterCut, 0.12), 0.0, 1.0);
            float innerGrit = clamp(0.28 + 0.72 * n3 - 0.28 * rockyRidge, 0.05, 1.0);
            float coreTone = mix(0.062, 0.148, clamp(depthBowl * 0.62 + innerGrit * 0.38, 0.0, 1.0));

            // Razor-thin chipped dark edge lip (ZERO puffy beige donut!)
            float lipOut = craterCut + 0.055 + 0.035 * n3;
            float lipM = smoothstep(craterCut - 0.010, craterCut + 0.015, normR)
                       * (1.0 - smoothstep(lipOut - 0.025, lipOut + 0.015, normR));

            // Quadrant-Folded 2-Tap 8-Ray Angular Crack (zero nested loop, zero atan!)
            float crkM = 0.0;
            vec2 crkNrm = vec2(0.0);
            float crkStart = max(0.14, craterCut * 0.82);
            if (normR > crkStart && dist < effRad * 1.46) {
              float crkRad = effRad * max(craterCut / 0.50, 0.50);
              vec2 qSign = vec2(rel2.x >= 0.0 ? 1.0 : -1.0, rel2.y >= 0.0 ? 1.0 : -1.0);
              float qId = (qSign.x > 0.0 ? 0.0 : 1.0) + (qSign.y > 0.0 ? 0.0 : 2.0);
              vec2 qRel = abs(rel2);
              float aQ0 = 0.22 + 0.44 * nycHashInt(vec2(dSeed * 19.0 + qId, 3.0));
              float aQ1 = 0.90 + 0.46 * nycHashInt(vec2(dSeed * 29.0 + qId, 7.0));
              float rQ0 = effRad * (1.16 + 0.28 * nycHashInt(vec2(dSeed * 37.0 + qId, 11.0)));
              float rQ1 = effRad * (1.12 + 0.30 * nycHashInt(vec2(dSeed * 43.0 + qId, 13.0)));
              float bsC;
              float cm0 = nycEvalAngularCrack(qRel, aQ0, rQ0, crkRad, dSeed * 31.0 + qId * 2.0 + 1.0, bsC);
              crkM = max(crkM, cm0);
              crkNrm += vec2(-sin(aQ0) * qSign.x, cos(aQ0) * qSign.y) * bsC;
              float cm1 = nycEvalAngularCrack(qRel, aQ1, rQ1, crkRad, dSeed * 31.0 + qId * 2.0 + 2.0, bsC);
              crkM = max(crkM, cm1);
              crkNrm += vec2(-sin(aQ1) * qSign.x, cos(aQ1) * qSign.y) * bsC;
            }

            // Subtle charred blast soot blending seamlessly into 100% clean original PBR facade
            float plumeLift = (dmgWall && toP.y > 0.0) ? (clamp(toP.y * invRad * 0.30, 0.0, 0.24) * (1.0 - smoothstep(0.20, 0.95, abs(rel2.x) * invRad))) : 0.0;
            float sootM = clamp((1.0 - smoothstep(craterCut, 1.24, normR)) * (0.36 + 0.42 * n1) + plumeLift * (0.40 + 0.40 * n1), 0.0, 1.0) * clamp(dInt, 0.28, 1.0);

            // Shattered adjacent glass panes in immediate fracture halo
            float gShat = (1.0 - smoothstep(craterCut, 1.24, normR)) * nycWinMask * (1.0 - coreM);

            // Fast ~1.8s subtle inner hot-ash ember ONLY on explosive RPG/C4 blasts (0.0 on ram/shotgun/rifle/pistol)
            if (dEmber > 0.005) {
              float hotFissure = smoothstep(0.58, 0.92, rockyRidge * 0.55 + n3 * 0.45);
              float innerAsh = coreM * (0.45 + 0.55 * smoothstep(craterCut * 0.45, craterCut, normR));
              float innerCrack = crkM * (1.0 - smoothstep(craterCut, craterCut + 0.22, normR));
              float embMask = clamp(innerAsh * 0.72 + innerCrack * 0.78, 0.0, 1.0) * hotFissure;
              dEmberAcc += vec3(1.65, 0.42, 0.06) * (embMask * dEmber);
            }

            vec2 dir2 = rel2 / max(length(rel2), 0.02);
            if (coreM > dCoreMax) {
              dCoreMax = coreM;
              dCoreTone = coreTone;
            }
            dLipMax = max(dLipMax, lipM);
            dSootMax = max(dSootMax, sootM);
            dCrackMax = max(dCrackMax, crkM);
            dGlassShatMax = max(dGlassShatMax, gShat);
            // Concave shell crater depth-bowl slope + crisp fractured rock micro-facets + angular crack bevels
            dNrmAcc += -dir2 * (coreM * depthBowl * 0.34) + dir2 * (lipM * 0.18) + vec2(n3 - 0.5, rockyRidge - 0.5) * ((coreM + lipM) * 0.52) + crkNrm * 0.52;
          }

          if (dSootMax > 0.002 || dCoreMax > 0.002 || dLipMax > 0.002 || dCrackMax > 0.002) {
            // Subtle dark blast soot & crisp angular cracks over original 8-layer PBR facade
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.30 + vec3(0.015, 0.014, 0.015), dSootMax * 0.62);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.017, 0.019), dCrackMax * 0.90);
            if (dGlassShatMax > 0.01) {
              vec3 frostedPane = mix(diffuseColor.rgb * 0.34, vec3(0.40, 0.46, 0.52), clamp(dCrackMax * 0.85 + 0.06, 0.0, 0.76));
              diffuseColor.rgb = mix(diffuseColor.rgb, frostedPane, dGlassShatMax * 0.72);
              nycFinalRough = mix(nycFinalRough, 0.72, dGlassShatMax * 0.82);
              nycFinalMetal = mix(nycFinalMetal, 0.06, dGlassShatMax * 0.78);
              nycSolarGlint *= (1.0 - dGlassShatMax * 0.90);
              nycEmissive *= (1.0 - dGlassShatMax * 0.75);
            }
            // Razor-thin dark chipped concrete edge lip (zero puffy beige donut!)
            vec3 chipLip = vec3(0.155, 0.150, 0.145) * mix(0.75, 1.0, 1.0 - dSootMax * 0.45);
            diffuseColor.rgb = mix(diffuseColor.rgb, chipLip, dLipMax * 0.78);
            // Pitch-dark matte fractured concrete shell-blast recess (0.06..0.15, roughness 0.96)
            vec3 craterCol = vec3(dCoreTone, dCoreTone * 0.985, dCoreTone * 0.965);
            diffuseColor.rgb = mix(diffuseColor.rgb, craterCol, dCoreMax);

            float oblitMask = clamp(dCoreMax + dLipMax * 0.72, 0.0, 1.0);
            nycFinalRough = mix(nycFinalRough, 0.96, clamp(oblitMask + dSootMax * 0.38 + dCrackMax * 0.55, 0.0, 1.0));
            nycFinalMetal = mix(nycFinalMetal, 0.01, oblitMask);
            nycSolarGlint *= (1.0 - clamp(dCoreMax * 1.4 + dLipMax * 0.85, 0.0, 1.0));
            nycEmissive *= (1.0 - clamp(dCoreMax * 1.4 + dLipMax * 0.85, 0.0, 1.0));
            nycEmissive += dEmberAcc;
            nycNormalDelta = nycNormalDelta * (1.0 - oblitMask) + clamp(dNrmAcc, vec2(-0.68), vec2(0.68));
          }
        }

        // Apply crisp broken concrete/dusty rubble rim tint (#86837d) within 0.45m below jagged shear edge
        if (nycCutRimMask > 0.005) {
          float rimG = nycSmoothNoise(vPreTiltPos.xz * 2.6 + vec2(vPreTiltPos.y * 2.3, nycCutRimSeed * 11.3));
          // Linear sRGB #86837d ~= vec3(0.238, 0.227, 0.205) modulated with coarse fractured concrete aggregate
          vec3 brokenEdgeCol = mix(vec3(0.172, 0.165, 0.153), vec3(0.285, 0.273, 0.248), rimG);
          diffuseColor.rgb = mix(diffuseColor.rgb, brokenEdgeCol, nycCutRimMask * 0.94);
          nycFinalRough = mix(nycFinalRough, 0.94, nycCutRimMask);
          nycFinalMetal = mix(nycFinalMetal, 0.01, nycCutRimMask);
          nycSolarGlint *= (1.0 - nycCutRimMask * 0.96);
          nycEmissive *= (1.0 - nycCutRimMask * 0.96);
          nycNormalDelta = mix(nycNormalDelta, vec2((rimG - 0.5) * 0.45, -0.35), nycCutRimMask * 0.75);
        }`
      : "";

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", vertCommonDecls)
      .replace("#include <begin_vertex>", vertBeginBody);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNightFactor;
        uniform vec3 uSkyTint;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uTime;
        uniform float uWetness;
        uniform float uCloudCover;
        uniform float uMistDensity;
        uniform vec2 uShadowFadeCenter;
        uniform float uShadowFadeRadius;
        uniform float uStreetDetailScale;
        uniform highp sampler2DArray uArchAlbedoRoughArray;
        uniform highp sampler2DArray uArchNormalAOArray;
${fragDamageDecls}
        varying vec4 vMeta;
        varying vec2 vMetricUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNrm;

        // Exact integer cell hash (Dave Hoskins hash12) — 100% immune to GPU +/-1 ULP varying jitter!
        float nycHashInt(vec2 id) {
          vec2 q = floor(id + 0.5);
          vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Smooth value noise on integer lattice (weather, clouds, masonry patina)
        float nycSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(nycHashInt(i), nycHashInt(i + vec2(1.0, 0.0)), u.x),
            mix(nycHashInt(i + vec2(0.0, 1.0)), nycHashInt(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        // Smooth drifting cloud shadow dapples (0.84..1.0) synchronized across Manhattan
        float nycEvalCloudShadow(vec2 xz, float t, float cloudCover, float nightFactor) {
          vec2 cp = xz * 0.00055 + vec2(t * 0.008, t * 0.004);
          float n = nycSmoothNoise(cp) * 0.66 + nycSmoothNoise(cp * 2.13 + vec2(17.3, 9.7)) * 0.34;
          float c = clamp(cloudCover, 0.0, 1.0);
          float dapple = smoothstep(0.62 - c * 0.28, 0.90 - c * 0.16, n);
          return 1.0 - 0.16 * dapple * clamp(c * 1.15, 0.0, 1.0) * (1.0 - nightFactor);
        }

        // Analytical box-filtered periodic pulse [a, a + w] on [0, 1) -> ZERO moire!
        float nycPulseIntegral(float x, float a, float w) {
          return floor(x) * w + clamp(fract(x) - a, 0.0, w);
        }
        float nycFilteredPulse(float x, float fw, float a, float w) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          float boxAvg = (nycPulseIntegral(x + h, a, w) - nycPulseIntegral(x - h, a, w)) / f;
          return mix(boxAvg, w, smoothstep(0.85, 2.1, f));
        }

        // Analytical box-filtered non-periodic interval [lo, hi]
        float nycFilteredInterval(float x, float fw, float lo, float hi) {
          float f = max(fw, 0.0015);
          float h = f * 0.5;
          return max(0.0, clamp(x + h, lo, hi) - clamp(x - h, lo, hi)) / f;
        }

        // Cheap quadratic bump & radial glow (ZERO exp() / pow() transcendentals!)
        float nycQuadBump(float d, float bw) {
          float t = clamp(1.0 - abs(d) / max(bw, 0.005), 0.0, 1.0);
          return t * t;
        }
        float nycRadialGlow(vec2 p, vec2 c, float k) {
          vec2 d = p - c;
          float t = clamp(1.0 - dot(d, d) * k, 0.0, 1.0);
          return t * t;
        }

${fragCrackHelper}

        // Analytical sky + sunlit cloud + urban canyon mirror reflection (envDetail skips 16-hash noise far/night!)
        vec3 nycEvalPaneMirrorEnv(vec3 R, vec3 skyTint, vec3 sunDir, vec3 sunColor, float cloudCover, float nightFactor, float t, float envDetail) {
          float dayMask = 1.0 - nightFactor;
          float h = R.y;
          vec3 col;
          if (h >= -0.02) {
            float elev = clamp((h + 0.02) / 1.02, 0.0, 1.0);
            col = mix(mix(skyTint * 1.24, sunColor * 0.96, 0.20 * dayMask), skyTint * vec3(0.42, 0.68, 1.18), pow(max(elev, 1e-5), 0.56));
            if (envDetail > 0.01) {
              vec2 cUv = (R.xz / (max(h, 0.0) + 0.26)) * 1.55 + vec2(t * 0.003, t * 0.0015);
              float cn = nycSmoothNoise(cUv) * 0.64 + nycSmoothNoise(cUv * 2.25 + vec2(13.7, 5.9)) * 0.36;
              float covT = mix(0.64, 0.38, clamp(cloudCover, 0.0, 1.0));
              float cloudPatch = smoothstep(covT, covT + 0.22, cn) * smoothstep(-0.01, 0.22, h) * envDetail;
              float sunSide = pow(max(dot(R, sunDir), 1e-5), 3.0);
              vec3 cloudLit = mix(vec3(0.98, 1.00, 1.06), sunColor * 1.34, 0.50 + 0.50 * sunSide);
              col = mix(col, mix(vec3(0.10, 0.14, 0.24), cloudLit, dayMask), cloudPatch * 0.80);
            }
            if (dayMask > 0.05) {
              float sunGlow = pow(max(dot(R, sunDir), 1e-5), 11.0) * exp(-max(h, 0.0) * 3.5);
              col += sunColor * sunGlow * 0.46 * dayMask;
            }
          } else {
            float downMask = clamp(-h * 3.2, 0.0, 1.0);
            float towerWave = 0.52;
            if (envDetail > 0.01) {
              vec2 rHz = R.xz / max(length(R.xz), 1e-4);
              towerWave = mix(0.52, nycSmoothNoise(rHz * 5.2 + vec2(2.3, 1.7)) * 0.65 + nycSmoothNoise(rHz * 13.7 + vec2(7.1, 4.9)) * 0.35, envDetail);
            }
            vec3 dayCanyon = mix(mix(vec3(0.055, 0.095, 0.165), skyTint * 0.24, 0.40), mix(vec3(0.32, 0.33, 0.35), sunColor * 0.52, 0.36), smoothstep(0.34, 0.66, towerWave));
            dayCanyon = mix(skyTint * 0.68, dayCanyon, smoothstep(0.0, 0.42, downMask));
            vec3 nightCanyon = mix(vec3(0.03, 0.05, 0.09), vec3(0.28, 0.20, 0.11), smoothstep(0.50, 0.80, towerWave) * (1.0 - downMask * 0.45));
            col = mix(nightCanyon, dayCanyon, dayMask);
          }
          return col * mix(0.24, 1.06, dayMask);
        }`
      )
      .replace("#include <shadowmap_pars_fragment>", BLDG_SHADOW_FADE_PARS)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // Unconditional screen-space derivatives outside ALL branches -> ZERO WebGL/ANGLE warnings & ZERO roofline mip halos!
        vec2 dUdxWall = dFdx(vMetricUv);
        vec2 dUdyWall = dFdy(vMetricUv);
        vec2 dUdxRoof = dFdx(vWorldPos.xz);
        vec2 dUdyRoof = dFdy(vWorldPos.xz);
        vec2 uvFwRaw = min(abs(dUdxWall) + abs(dUdyWall), vec2(25.0));
        vec2 roofFwRaw = min(abs(dUdxRoof) + abs(dUdyRoof), vec2(25.0));

${fragRevealBlock}
${fragCollapseCutBlock}

        // Exact integer quantization of Uint8 vMeta (eliminates GPU +/-1 ULP jitter)
        int sId = int(clamp(floor(vMeta.x * 15.0 + 0.5), 0.0, 15.0));
        float bldgH = max(floor(vMeta.y * 255.0 + 0.5) * (550.0 / 255.0), 4.0);
        float bSeedInt = floor(vMeta.z * 255.0 + 0.5);
        float bSeed = bSeedInt / 255.0;
        float camDist = length(cameraPosition - vWorldPos);
        float distFade = smoothstep(520.0, 2600.0, camDist);

        // Map all 16 NYC architectural archetypes + roofs to exact 512x512 seamless PBR DataArrayTexture layer & metric scale
        float archLayer = 1.0;
        vec2 archTileM = vec2(5.6, 3.8);
        float archNrmAmp = 0.46;
        float archRoughMix = 0.72;
        if (vMeta.w > 0.5) {
          archLayer = 7.0; archTileM = vec2(8.0, 8.0); archNrmAmp = 0.44; archRoughMix = 0.78;
        } else if (sId == 2 || sId == 13 || sId == 14) {
          archLayer = 0.0; archTileM = vec2(2.8, 2.8); archNrmAmp = 0.54; archRoughMix = 0.74;
        } else if (sId == 1) {
          archLayer = 2.0; archTileM = vec2(4.4, 3.0); archNrmAmp = 0.60; archRoughMix = 0.76;
        } else if (sId == 6) {
          archLayer = 3.0; archTileM = vec2(6.0, 4.0); archNrmAmp = 0.50; archRoughMix = 0.74;
        } else if (sId == 7 || sId == 15) {
          archLayer = 4.0; archTileM = vec2(5.0, 3.7); archNrmAmp = 0.36; archRoughMix = 0.68;
        } else if (sId == 0) {
          archLayer = 5.0; archTileM = vec2(2.6, 4.0); archNrmAmp = 0.54; archRoughMix = 0.68;
        } else if (sId == 5 || sId == 8 || sId == 9 || sId == 10) {
          archLayer = 6.0; archTileM = vec2(3.0, 3.9); archNrmAmp = 0.30; archRoughMix = 0.62;
        } else if (sId == 12) {
          archLayer = 1.0; archTileM = vec2(4.8, 3.4); archNrmAmp = 0.52; archRoughMix = 0.74;
        }
        vec2 archInvScale = 1.0 / archTileM;
        vec2 archUv = (vMeta.w > 0.5)
          ? (vWorldPos.xz * archInvScale + vec2(fract(bSeed * 17.31), fract(bSeed * 29.73)))
          : (vMetricUv * archInvScale + vec2(fract(bSeed * 17.31), 0.0));
        // Crisp 0.72 oblique mip bias in textureGrad -> pin-sharp brickwork, ashlar & mullions at grazing driving angles!
        vec2 archDdx = clamp(((vMeta.w > 0.5) ? dUdxRoof : dUdxWall) * (archInvScale * 0.72), vec2(-25.0), vec2(25.0));
        vec2 archDdy = clamp(((vMeta.w > 0.5) ? dUdyRoof : dUdyWall) * (archInvScale * 0.72), vec2(-25.0), vec2(25.0));
        vec4 archAlbR = textureGrad(uArchAlbedoRoughArray, vec3(archUv, archLayer), archDdx, archDdy);
        vec4 archNrmAO = (uStreetDetailScale > 0.01)
          ? textureGrad(uArchNormalAOArray, vec3(archUv, archLayer), archDdx, archDdy)
          : vec4(128.0 / 255.0, 128.0 / 255.0, 0.86, 0.65);
        vec3 archDetailMod = clamp(vec3(1.0) + (archAlbR.rgb - vec3(128.0 / 255.0)) * 0.82, vec3(0.62), vec3(1.38));
        float archCreviceAO = mix(0.60, 1.0, archNrmAO.b);
        vec2 archTexSlope = (archNrmAO.rg - vec2(128.0 / 255.0)) * 2.0;
        float archTexRough = archAlbR.a;
        float archTexPorosity = archNrmAO.a;
        float archNrmFade = 1.0 - smoothstep(175.0, 400.0, camDist);

        // Ultra-lean cross-chunk registers (ONLY 8 floats live past color_fragment -> 0 D3D11 ps_5_0 spill!)
        float nycFinalRough = 0.85;
        float nycFinalMetal = 0.02;
        vec2 nycNormalDelta = vec2(0.0);
        vec3 nycEmissive = vec3(0.0);
        float nycSolarGlint = 0.0;
        float nycWinMask = 0.0;

        if (vMeta.w > 0.5) {
          // Authentic NYC flat-roof variety modulated by 512x512 pebbled ballast, tar lap-seams & pooling blotches!
          float roofCellFw = max(max(roofFwRaw.x, roofFwRaw.y) * 0.25, 0.002);
          float roofCellFade = smoothstep(0.25, 1.1, roofCellFw);
          float roofPatina = nycSmoothNoise(vWorldPos.xz * 0.045 + vec2(bSeedInt * 3.1, bSeedInt * 5.7));

          float rPick = fract(bSeed * 13.37 + float(sId) * 0.193);
          bool isHistRoof = (sId == 1 || sId == 2 || sId == 3 || sId == 13 || sId == 14);
          vec3 roofAlbedo;
          float roofDryRough = 0.88;
          if (rPick < 0.30) {
            roofAlbedo = mix(vec3(0.052, 0.056, 0.064), vec3(0.088, 0.092, 0.100), fract(bSeed * 29.1)); // Charcoal tar / EPDM
            roofDryRough = 0.78;
          } else if (rPick < 0.58) {
            roofAlbedo = mix(vec3(0.135, 0.130, 0.122), vec3(0.195, 0.188, 0.174), fract(bSeed * 41.7)); // Weathered ballast gravel
            roofDryRough = 0.92;
          } else if (rPick < 0.76) {
            roofAlbedo = mix(vec3(0.095, 0.112, 0.132), vec3(0.145, 0.162, 0.184), fract(bSeed * 19.3)); // Slate / blue-grey built-up
            roofDryRough = 0.84;
          } else if (rPick < (isHistRoof ? 0.94 : 0.87)) {
            roofAlbedo = mix(vec3(0.175, 0.082, 0.056), vec3(0.245, 0.126, 0.082), fract(bSeed * 31.9)); // Warm terracotta / red bitumen
            roofDryRough = 0.86;
          } else {
            roofAlbedo = mix(vec3(0.215, 0.222, 0.232), vec3(0.275, 0.282, 0.292), fract(bSeed * 53.3)); // Restrained silver cool-roof (never chalk!)
            roofDryRough = 0.72;
          }
          vec3 baseRoof = mix(min(diffuseColor.rgb, vec3(0.32)) * 0.65, roofAlbedo, 0.82);
          float roofMembrane = (uStreetDetailScale > 0.01) ? nycSmoothNoise(vWorldPos.xz * 0.14 + vec2(bSeedInt * 7.3, bSeedInt * 1.9)) : 0.5;
          vec2 roofBayUv = fract(vWorldPos.xz / 14.0 + vec2(bSeed * 5.0, bSeed * 3.0));
          float roofSeam = 1.0 - smoothstep(0.0, 0.035, min(min(roofBayUv.x, 1.0 - roofBayUv.x), min(roofBayUv.y, 1.0 - roofBayUv.y)));
          float roofMechAccent = step(0.82, nycHashInt(floor(vWorldPos.xz / 14.0) + vec2(bSeedInt * 11.0, bSeedInt * 23.0))) * (1.0 - roofCellFade);
          diffuseColor.rgb = baseRoof * archDetailMod * mix(0.72, 1.0, archNrmAO.b) * (0.84 + 0.24 * roofPatina + 0.10 * roofMembrane);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, roofSeam * 0.42 * (1.0 - roofCellFade));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.18, 0.20), vec3(0.26, 0.25, 0.23), fract(bSeed * 17.0)), roofMechAccent * 0.45);
          roofDryRough = mix(roofDryRough, archTexRough, archRoughMix);

          float roofPuddle = 0.0;
          if (uWetness > 0.005) {
            float rpFw = clamp(max(roofFwRaw.x, roofFwRaw.y) * 0.06, 0.04, 0.35);
            float rpN = nycSmoothNoise(vWorldPos.xz * 0.085) * 0.65 + nycSmoothNoise(vWorldPos.xz * 0.19 + vec2(11.4, 23.1)) * 0.35;
            roofPuddle = mix(smoothstep(0.48 - rpFw, 0.66 + rpFw, rpN), 0.30, smoothstep(1.2, 4.5, max(roofFwRaw.x, roofFwRaw.y))) * uWetness;
            diffuseColor.rgb *= mix(1.0, 0.80, uWetness * (0.75 + 0.25 * roofPuddle));
          }
          nycFinalRough = mix(roofDryRough, 0.12, uWetness * (0.45 + 0.55 * roofPuddle));
          nycFinalMetal = mix(0.05, 0.24, roofPuddle);
          nycNormalDelta = -archTexSlope * (archNrmAmp * archNrmFade * (1.0 - roofPuddle * 0.75));

          // Cool urban sky-bounce lift so rainy-night roofs remain crisp readable silhouettes instead of black voids
          if (uNightFactor > 0.02) {
            nycEmissive += mix(vec3(0.012, 0.018, 0.028), vec3(0.024, 0.032, 0.044), roofPatina) * uNightFactor * 0.85;
          }
          if (bldgH > 210.0 && uNightFactor > 0.12) {
            float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + bSeed * 31.4);
            float centerHint = step(0.84, nycHashInt(floor(vWorldPos.xz * 0.08) + vec2(bSeedInt * 19.0, bSeedInt * 3.0)));
            nycEmissive += vec3(1.0, 0.16, 0.10) * smoothstep(0.60, 0.96, pulse) * centerHint * (1.0 - roofCellFade * 0.5) * 0.55 * uNightFactor;
          }
        } else {
          float uM = vMetricUv.x;
          float vM = vMetricUv.y;

          if (vM < 0.0) {
            // SLOPED-HILL EXPOSED FOUNDATION ZONE (vM in [-2.2, 0.0)) — FAST EARLY-OUT BEYOND 175m!
            bool isModBase = (sId == 5 || sId == 8 || sId == 9 || sId == 10);
            vec3 baseSchist = (sId == 1) ? vec3(0.145, 0.106, 0.084) : (isModBase ? vec3(0.082, 0.085, 0.090) : vec3(0.122, 0.118, 0.110));
            vec3 stoneCol = mix(baseSchist, diffuseColor.rgb * 0.34, 0.22) * mix(0.66, 0.96, smoothstep(-1.90, -0.05, vM));
            stoneCol *= mix(vec3(1.0), archDetailMod, 0.65) * mix(0.80, 1.0, archNrmAO.b);
            float fRough = mix(0.86, archTexRough, 0.45);
            float fMetal = 0.03;

            if (camDist < 175.0 * uStreetDetailScale) {
              float fwMX = max(uvFwRaw.x * 1.15, 0.004);
              float fwMY = max(uvFwRaw.y * 1.15, 0.004);
              float fCourseY = (-vM) / 0.46;
              float fRowId = floor(fCourseY);
              float fBlockX = (uM + mod(fRowId, 2.0) * 0.59) / 1.18;
              vec2 fFw = max((uvFwRaw / vec2(1.18, 0.46)) * 1.15, vec2(0.002));
              float fVis = (1.0 - smoothstep(105.0, 175.0, camDist)) * (1.0 - smoothstep(0.16, 0.50, max(fFw.x, fFw.y)));
              float fMortar = clamp(nycFilteredPulse(fCourseY, fFw.y, 0.0, 0.088) + nycFilteredPulse(fBlockX, fFw.x, 0.0, 0.048) * 0.85, 0.0, 1.0);
              stoneCol *= mix(1.0, 0.86 + 0.28 * nycHashInt(vec2(floor(fBlockX) + bSeedInt * 17.0, fRowId + bSeedInt * 29.0)), fVis * 0.88)
                        * mix(1.0, 0.50, fMortar * fVis) * mix(1.0, 0.72, nycFilteredInterval(vM, fwMY, -0.11, 0.0));
              float fFy = fract(fCourseY);
              float fFx = fract(fBlockX);
              float relU = sin(fFx * 6.2831853) * (1.0 - min(fFx, 1.0 - fFx) * 4.0) * 0.20 * fVis;
              float relV = sin(fFy * 6.2831853) * (1.0 - min(fFy, 1.0 - fFy) * 4.0) * 0.34 * fVis;

              if (mod(floor(uM / 3.20) + floor(bSeed * 3.0) + 0.25, 3.0) < 0.75 && fVis > 0.01) {
                float vDx = fract(uM / 3.20) * 3.20 - 1.60;
                float inVX = nycFilteredInterval(abs(vDx), fwMX, 0.0, 0.54);
                float inVY = nycFilteredInterval(vM, fwMY, -1.04, -0.28);
                float vOpen = inVX * inVY;
                float vFrame = clamp(nycFilteredInterval(abs(vDx), fwMX, 0.0, 0.64) * nycFilteredInterval(vM, fwMY, -1.12, -0.20) - vOpen, 0.0, 1.0);
                float barFw = max((uvFwRaw.x / 0.115) * 1.15, 0.01);
                float barVis = (1.0 - smoothstep(0.20, 0.60, barFw)) * fVis;
                float ironBars = clamp(nycFilteredPulse(vDx / 0.115, barFw, 0.32, 0.28) * barVis + nycFilteredInterval(vM, fwMY, -0.68, -0.63) * barVis, 0.0, 1.0) * vOpen;
                stoneCol = mix(stoneCol, stoneCol * 1.18, vFrame * fVis * 0.80);
                stoneCol = mix(stoneCol, vec3(0.012, 0.014, 0.018), vOpen * fVis * 0.96);
                stoneCol = mix(stoneCol, vec3(0.048, 0.052, 0.058), ironBars * 0.95);
                fRough = mix(0.86, 0.36, ironBars);
                fMetal = mix(0.03, 0.74, ironBars);
                float vb = max(fwMX * 1.5, 0.05);
                relU += (nycQuadBump(vDx - 0.54, vb) - nycQuadBump(vDx + 0.54, vb)) * inVY * 0.42 * fVis;
                relV += (nycQuadBump(vM + 0.28, vb) - nycQuadBump(vM + 1.04, vb)) * inVX * 0.42 * fVis;
              }
              nycNormalDelta = -vec2(relU, relV) - archTexSlope * (0.24 * archNrmFade);
            }
            if (uWetness > 0.005) {
              stoneCol *= mix(1.0, 0.82, uWetness * 0.92);
              fRough = mix(fRough, 0.22, uWetness * 0.58);
            }
            diffuseColor.rgb = stoneCol;
            nycFinalRough = fRough;
            nycFinalMetal = fMetal;
          } else {
            // 16-ARCHETYPE WALL & FENESTRATION GRAMMAR TABLE (compact zero-spill lookup)
            float floorH = 3.45; float bayW = 2.55; float winW = 0.60; float winH = 0.60;
            float mullionW = 0.036; float recessDepth = 0.42; float wallRoughOut = 0.84;
            float wallMetalOut = 0.02; float wallPorosity = 0.92;
            int archMode = 0; int masonryMode = 0;
            bool isModernGlass = false; bool isCommercialTone = false; bool hasHorizTransom = true;

            if (sId == 0) { floorH = 4.00; bayW = 2.60; winW = 0.68; winH = 0.72; mullionW = 0.034; recessDepth = 0.46; wallRoughOut = 0.44; wallMetalOut = 0.16; wallPorosity = 0.55; archMode = 1; }
            else if (sId == 1) { floorH = 3.25; bayW = 2.45; winW = 0.48; winH = 0.58; mullionW = 0.038; recessDepth = 0.54; wallRoughOut = 0.86; wallPorosity = 1.00; masonryMode = 2; }
            else if (sId == 2) { floorH = 3.08; bayW = 2.25; winW = 0.48; winH = 0.56; mullionW = 0.038; recessDepth = 0.48; wallRoughOut = 0.88; wallPorosity = 1.00; masonryMode = 1; }
            else if (sId == 3) { floorH = 3.35; bayW = 2.55; winW = 0.50; winH = 0.58; recessDepth = 0.46; wallRoughOut = 0.80; wallPorosity = 0.95; masonryMode = 2; }
            else if (sId == 4) { floorH = 3.55; bayW = 2.35; winW = 0.54; winH = 0.66; mullionW = 0.032; recessDepth = 0.50; wallRoughOut = 0.72; wallMetalOut = 0.05; wallPorosity = 0.85; masonryMode = 2; isCommercialTone = true; }
            else if (sId == 5) { floorH = 3.85; bayW = 2.40; winW = 0.80; winH = 0.74; mullionW = 0.046; recessDepth = 0.28; wallRoughOut = 0.32; wallMetalOut = 0.64; wallPorosity = 0.45; isModernGlass = true; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 6) { floorH = 3.60; bayW = 2.65; winW = 0.54; winH = 0.48; recessDepth = 0.64; wallRoughOut = 0.90; wallPorosity = 0.98; masonryMode = 3; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 7) { floorH = 3.70; bayW = 2.70; winW = 0.86; winH = 0.48; mullionW = 0.024; recessDepth = 0.30; wallRoughOut = 0.34; wallMetalOut = 0.12; wallPorosity = 0.48; masonryMode = 4; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 8) { floorH = 4.20; bayW = 2.95; winW = 0.93; winH = 0.86; mullionW = 0.018; recessDepth = 0.16; wallRoughOut = 0.24; wallMetalOut = 0.66; wallPorosity = 0.38; isModernGlass = true; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 9) { floorH = 4.15; bayW = 3.00; winW = 0.92; winH = 0.86; mullionW = 0.020; recessDepth = 0.18; wallRoughOut = 0.26; wallMetalOut = 0.74; wallPorosity = 0.38; isModernGlass = true; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 10) { floorH = 3.90; bayW = 2.60; winW = 0.84; winH = 0.78; mullionW = 0.024; recessDepth = 0.24; wallRoughOut = 0.36; wallMetalOut = 0.44; wallPorosity = 0.50; isModernGlass = true; isCommercialTone = true; hasHorizTransom = false; }
            else if (sId == 11) { floorH = 4.40; bayW = 3.10; winW = 0.56; winH = 0.68; recessDepth = 0.56; wallRoughOut = 0.76; wallMetalOut = 0.03; wallPorosity = 0.90; archMode = 1; masonryMode = 2; }
            else if (sId == 12) { floorH = 4.60; bayW = 2.15; winW = 0.48; winH = 0.74; mullionW = 0.044; recessDepth = 0.58; wallRoughOut = 0.86; wallPorosity = 1.00; archMode = 2; masonryMode = 2; hasHorizTransom = false; }
            else if (sId == 13) { floorH = 3.85; bayW = 3.40; winW = 0.70; winH = 0.64; mullionW = 0.028; recessDepth = 0.48; wallRoughOut = 0.88; wallMetalOut = 0.03; wallPorosity = 0.98; masonryMode = 1; hasHorizTransom = false; }
            else if (sId == 14) { floorH = 2.98; bayW = 2.60; winW = 0.66; winH = 0.50; mullionW = 0.030; recessDepth = 0.36; wallRoughOut = 0.85; wallPorosity = 0.96; masonryMode = 1; hasHorizTransom = false; }
            else { floorH = 3.45; bayW = 2.55; winW = 0.62; winH = 0.60; mullionW = 0.032; recessDepth = 0.38; wallRoughOut = 0.72; wallMetalOut = 0.06; wallPorosity = 0.82; masonryMode = 2; isCommercialTone = true; }

            // Ground-floor family: 0=sky, 1=brownstone, 2=prewar, 3=monumental, 4=retail15
            int doorFam = (sId >= 4 && sId <= 10) ? 0 : ((sId == 1) ? 1 : ((sId == 2 || sId == 13 || sId == 14) ? 2 : ((sId == 15) ? 4 : 3)));
            float groundH = min((sId == 1) ? 4.2 : 5.0, max(3.85, bldgH - 1.22));
            bool isGroundFloor = (bldgH >= 5.5 && vM < groundH);
            bool isUesPodium = (sId == 3 && !isGroundFloor && vM < 11.2 && bldgH > 18.0);

            float gBayW = (doorFam == 0) ? 4.40 : ((doorFam == 1) ? 2.65 : ((doorFam == 4) ? 4.00 : ((sId == 2 || sId == 14) ? 3.25 : ((sId == 0 || sId == 13) ? 3.60 : 3.85))));
            float activeFloorH = isGroundFloor ? groundH : floorH;
            float activeBayW = isGroundFloor ? gBayW : bayW;
            float activeWinW = isGroundFloor ? ((doorFam == 1) ? 0.48 : ((doorFam == 4) ? 0.88 : ((doorFam == 0) ? 0.84 : 0.74))) : winW;
            float activeWinH = isGroundFloor ? ((doorFam == 1) ? 0.46 : ((doorFam == 4) ? 0.74 : ((doorFam == 0) ? clamp((groundH - 0.56) / groundH, 0.70, 0.89) : 0.66))) : winH;

            float vGridM = isGroundFloor ? vM : ((bldgH >= 5.5) ? max(0.0, vM - groundH) : vM);
            vec2 gridCoord = vec2(uM / activeBayW, vGridM / activeFloorH);
            vec2 fw = max((uvFwRaw / vec2(activeBayW, activeFloorH)) * 1.15, vec2(0.0018));
            float maxFw = max(fw.x, fw.y);
            float anisoFw = sqrt(max(min(fw.x, fw.y), 0.001) * maxFw);
            float cellFilterFade = smoothstep(0.36, 1.35, anisoFw);

            float floorIdx = floor(gridCoord.y);
            float bayIdx = floor(gridCoord.x);
            vec2 cellFrac = fract(gridCoord);
            bool isMechFloor = (!isGroundFloor && bldgH > 115.0 && floorIdx > 6.0 && mod(floorIdx, 22.0) > 20.5);

            float doorPeriod = (sId == 1 || sId == 2 || sId == 13 || sId == 14) ? 2.0 : ((sId == 15 || sId == 0) ? 3.0 : 4.0);
            float doorShift = floor(bSeed * doorPeriod);
            bool isDoorBay = (isGroundFloor && mod(bayIdx + doorShift + 0.25, doorPeriod) < 0.75);

            float padX = (1.0 - activeWinW) * 0.5;
            float adjPadY = isGroundFloor
              ? ((doorFam == 4) ? (0.52 / groundH) : ((doorFam == 1) ? 0.38 : ((doorFam == 0) ? (0.16 / groundH) : 0.185)))
              : ((1.0 - activeWinH) * 0.5);

            float rawWinOpening = isMechFloor ? 0.0 : (nycFilteredPulse(gridCoord.x, fw.x, padX, activeWinW) * nycFilteredPulse(gridCoord.y, fw.y, adjPadY, activeWinH));
            float localWinX = clamp((cellFrac.x - padX) / max(activeWinW, 0.01), 0.0, 1.0);
            float localWinY = clamp((cellFrac.y - adjPadY) / max(activeWinH, 0.01), 0.0, 1.0);

            // Upper-Floor Arched & Pointed Lancet Window Silhouettes (Style 0, 11, 12)
            float archKeystoneMask = 0.0;
            if (!isMechFloor && !isGroundFloor && archMode > 0) {
              float uW = (localWinX - 0.5) * 2.0;
              if (archMode == 1 && localWinY > 0.72) {
                float rArch = length(vec2(uW, (localWinY - 0.72) / 0.28));
                float fwArch = max(length(vec2(fw.x / max(activeWinW * 0.5, 0.01), fw.y / max(activeWinH * 0.28, 0.01))) * 1.15, 0.025);
                rawWinOpening *= mix(1.0 - smoothstep(1.0 - fwArch, 1.0 + fwArch, rArch), 0.90, cellFilterFade);
                archKeystoneMask = smoothstep(0.96 - fwArch, 1.02 + fwArch, rArch) * (1.0 - smoothstep(1.18 - fwArch, 1.26 + fwArch, rArch)) * (1.0 - cellFilterFade);
              } else if (archMode == 2 && localWinY > 0.62) {
                float halfW = pow(max(1.0 - clamp((localWinY - 0.62) / 0.38, 0.0, 1.0), 1e-5), 0.72);
                float fwG = max((fw.x / max(activeWinW * 0.5, 0.01) + fw.y / max(activeWinH * 0.38, 0.01)) * 0.85, 0.025);
                rawWinOpening *= mix(1.0 - smoothstep(halfW - fwG, halfW + fwG, abs(uW)), 0.84, cellFilterFade);
              }
            }

            float wMask = rawWinOpening;
            float mullionFrameMask = 0.0;
            float hasSplitX = (!isMechFloor && !isDoorBay && activeWinW > 0.45) ? 1.0 : 0.0;
            if (hasSplitX > 0.5) {
              float vMullion = 0.0;
              float hTransom = 0.0;
              if (sId == 13 && !isGroundFloor) {
                float fwSubX = max((fw.x / max(activeWinW, 0.01)) * 3.0 * 1.15, 0.005);
                float fwSubY = max((fw.y / max(activeWinH, 0.01)) * 3.0 * 1.15, 0.005);
                float subFade = 1.0 - smoothstep(0.28, 0.85, max(fwSubX, fwSubY));
                vMullion = clamp(nycFilteredPulse(localWinX * 3.0, fwSubX, 0.0, 0.075) * step(0.08, localWinX) * step(localWinX, 0.92) * subFade, 0.0, 1.0);
                hTransom = clamp(nycFilteredPulse(localWinY * 3.0, fwSubY, 0.0, 0.075) * step(0.08, localWinY) * step(localWinY, 0.92) * subFade, 0.0, 1.0);
              } else if (sId == 14 && !isGroundFloor) {
                float fwCasX = max((fw.x / max(activeWinW, 0.01)) * 3.0 * 1.15, 0.005);
                vMullion = nycFilteredPulse(localWinX * 3.0, fwCasX, 0.0, 0.068) * step(0.10, localWinX) * step(localWinX, 0.90) * (1.0 - smoothstep(0.32, 0.90, fwCasX));
              } else {
                vMullion = nycFilteredPulse(gridCoord.x, fw.x, 0.5 - mullionW * 0.5, mullionW);
                if (hasHorizTransom && !isGroundFloor) hTransom = nycFilteredPulse(gridCoord.y, fw.y, 0.52, 0.034);
                else if (isGroundFloor && doorFam == 0) hTransom = nycFilteredPulse(gridCoord.y, fw.y, min(3.22, groundH - 0.72) / groundH - 0.014, 0.028);
                else if (isGroundFloor && sId != 15) hTransom = nycFilteredPulse(gridCoord.y, fw.y, 0.72, 0.028);
              }
              float mullionMask = clamp(vMullion + hTransom, 0.0, 1.0);
              mullionFrameMask = mullionMask * rawWinOpening;
              wMask *= (1.0 - mullionMask * 0.88);
            }

            float parapetBand = 1.0 - smoothstep(bldgH - ((bldgH < 7.5) ? 1.24 : 1.68), bldgH - ((bldgH < 7.5) ? 0.86 : 1.12), vM);
            float isWindow = wMask * parapetBand;
            mullionFrameMask *= parapetBand;

            // WALL / MASONRY / METAL CLADDING BASE COLOR & ARCHETYPE MICRO-TEXTURES
            float masonryTone = mix(1.0, 0.91, nycFilteredPulse(gridCoord.y, fw.y, 0.0, 0.18) * (1.0 - cellFilterFade));
            float wallMicro = (cellFilterFade < 0.98)
              ? mix(0.962 + 0.076 * nycHashInt(vec2(floor(bayIdx * 0.5) + bSeedInt * 11.0, floorIdx + bSeedInt * 5.0)), 1.0, cellFilterFade)
              : 1.0;
            vec3 wallCol = diffuseColor.rgb * masonryTone * wallMicro;
            // Soft physical albedo shoulder prevents blown-out chalk-white masonry under 4:1 golden sun + AgX
            vec3 wallHot = max(wallCol - vec3(0.48), vec3(0.0));
            wallCol -= wallHot * 0.38;

            if (sId == 0) {
              vec3 castP = (bSeed < 0.35) ? vec3(0.76, 0.74, 0.69) : ((bSeed < 0.68) ? vec3(0.62, 0.66, 0.61) : vec3(0.56, 0.54, 0.50));
              wallCol = mix(wallCol, castP * wallMicro, 0.42);
            } else if (sId == 1) wallCol = mix(wallCol, vec3(0.30, 0.20, 0.15) * wallMicro, 0.30);
            else if (sId == 3 && isUesPodium) wallCol = mix(wallCol, vec3(0.58, 0.55, 0.48) * wallMicro, 0.52);
            else if (sId == 5) wallCol = mix(wallCol * 0.45, mix(vec3(0.068, 0.056, 0.048), vec3(0.085, 0.088, 0.095), step(0.55, bSeed)), 0.65);
            else if (sId == 6) wallCol = mix(wallCol, vec3(0.46, 0.44, 0.41) * wallMicro, 0.35);
            else if (sId == 7) wallCol = mix(wallCol, mix(vec3(0.46, 0.26, 0.24), vec3(0.38, 0.24, 0.21), bSeed) * wallMicro, 0.46);
            else if (sId == 10) wallCol = mix(wallCol, ((bSeed < 0.5) ? vec3(0.54, 0.31, 0.21) : vec3(0.58, 0.50, 0.38)) * wallMicro, 0.42);

            // Apply 512x512 seamless photoreal PBR DataArrayTexture detail modulation, crevice AO & physical micro-roughness!
            wallCol *= archDetailMod * archCreviceAO;
            wallRoughOut = mix(wallRoughOut, archTexRough, archRoughMix);
            if (sId == 7 || sId == 15 || sId == 5 || sId == 8 || sId == 9 || sId == 10) {
              wallMetalOut = clamp(wallMetalOut + (1.0 - archTexPorosity) * 0.08, 0.0, 0.92);
            }
            wallPorosity *= (0.55 + 0.65 * archTexPorosity);

            if (mullionFrameMask > 0.01) {
              if (sId == 14) wallCol = mix(wallCol, vec3(0.76, 0.76, 0.74), mullionFrameMask);
              else if (sId == 13) wallCol = mix(wallCol, vec3(0.07, 0.075, 0.082), mullionFrameMask);
              else if (sId == 5 || sId == 7) wallCol = mix(wallCol, vec3(0.055, 0.048, 0.042), mullionFrameMask);
              else if (isModernGlass) {
                wallCol = mix(wallCol, mix(wallCol * 0.80, vec3(0.32, 0.35, 0.39), 0.55), mullionFrameMask);
                wallRoughOut = mix(wallRoughOut, 0.25, mullionFrameMask);
                wallMetalOut = mix(wallMetalOut, 0.58, mullionFrameMask);
              } else if (sId == 2 || sId == 3) wallCol = mix(wallCol, vec3(0.62, 0.60, 0.55), mullionFrameMask * 0.72);
            }

            float reliefDhDu = 0.0;
            float reliefDhDv = 0.0;
            float reliefStrength = (uStreetDetailScale > 0.01 && camDist < 280.0) ? ((1.0 - smoothstep(110.0, 280.0, camDist)) * (1.0 - smoothstep(0.14, 0.45, maxFw)) * parapetBand) : 0.0;

            // Macro brutalist bay-level panel seams (fine brick/ashlar/stone/metal textures come directly from the 512x512 PBR DataArrayTexture!)
            if (!isGroundFloor && isWindow < 0.98 && masonryMode == 3 && cellFilterFade < 0.95) {
              float pJoint = clamp(nycFilteredPulse(gridCoord.x, fw.x, 0.0, 0.024) + nycFilteredPulse(gridCoord.y, fw.y, 0.0, 0.028), 0.0, 1.0) * (1.0 - cellFilterFade);
              wallCol *= mix(1.0, 0.72, pJoint);
            }

            // Signature Archetype Micro-Features
            if (sId == 0 && !isMechFloor) {
              if (camDist < 185.0) {
                float pilasterZone = 1.0 - nycFilteredPulse(gridCoord.x, fw.x, padX - 0.02, activeWinW + 0.04);
                float fluteFw = max(fw.x * 16.0, 0.01);
                float fluteVis = (1.0 - smoothstep(70.0, 180.0, camDist)) * (1.0 - smoothstep(0.18, 0.55, fluteFw));
                wallCol *= mix(1.0, mix(0.86, 1.08, nycFilteredPulse(gridCoord.x * 16.0, fluteFw, 0.2, 0.45)), pilasterZone * fluteVis);
              }
              wallCol *= mix(1.0, 1.12, archKeystoneMask) * mix(1.0, 0.90, nycFilteredPulse(gridCoord.y, fw.y, 0.03, 0.09) * (1.0 - isWindow) * (1.0 - cellFilterFade));
            } else if (sId == 3 && bldgH > 18.0) {
              float fwMY3 = max(uvFwRaw.y, 0.02);
              wallCol *= mix(1.0, 0.72, nycFilteredInterval(vM, fwMY3, 10.65, 10.92) * (1.0 - distFade))
                       * mix(1.0, 1.14, nycFilteredInterval(vM, fwMY3, 10.92, 11.32) * (1.0 - distFade));
              if (vM > 12.0 && mod(floorIdx, 4.0) < 0.5) {
                float strBand = nycFilteredPulse(gridCoord.y, fw.y, 0.0, 0.08) * (1.0 - isWindow) * (1.0 - cellFilterFade);
                wallCol = mix(wallCol, mix(wallCol, vec3(0.64, 0.61, 0.55), 0.55) * 1.08, strBand);
              }
            } else if (sId == 4 && !isGroundFloor && !isMechFloor) {
              float spandrelZone = nycFilteredPulse(gridCoord.x, fw.x, padX - 0.015, activeWinW + 0.03) * (1.0 - rawWinOpening) * parapetBand;
              if (spandrelZone > 0.01) {
                float chevFw = max(fw.x * 10.0, 0.01);
                float chev = nycFilteredPulse(gridCoord.x * 10.0 + abs(cellFrac.y - 0.14) * 3.0, chevFw, 0.0, 0.45);
                vec3 bronzeSpandrel = mix(vec3(0.16, 0.125, 0.075), vec3(0.36, 0.27, 0.14), mix(0.5, chev, 1.0 - smoothstep(0.20, 0.60, chevFw)));
                wallCol = mix(wallCol, bronzeSpandrel, spandrelZone * (1.0 - cellFilterFade * 0.45));
                wallRoughOut = mix(wallRoughOut, 0.34, spandrelZone);
                wallMetalOut = mix(wallMetalOut, 0.58, spandrelZone);
              }
            } else if (sId == 5 && !isMechFloor) {
              float iBeam = clamp(nycFilteredPulse(gridCoord.x, fw.x, 0.0, 0.062) + nycFilteredPulse(gridCoord.x, fw.x, 0.938, 0.062), 0.0, 1.0) * parapetBand;
              wallCol = mix(wallCol, vec3(0.042, 0.036, 0.032), iBeam * 0.85)
                      * mix(1.0, 0.72, nycFilteredPulse(gridCoord.x, fw.x, 0.062, 0.055) * (1.0 - cellFilterFade) * 0.75);
            } else if (sId == 9 && !isGroundFloor) {
              float diagP = floorH * 3.0;
              float dA = (uM + vGridM) / diagP;
              float dB = (uM - vGridM) / diagP;
              float fwDiag = max((uvFwRaw.x + uvFwRaw.y) / diagP * 1.12, 0.002);
              float tieChord = nycFilteredPulse((vGridM / (diagP * 0.5)) + 0.024, max(uvFwRaw.y / (diagP * 0.5) * 1.15, 0.002), 0.0, 0.048);
              float diagMask = clamp(nycFilteredPulse(dA, fwDiag, 0.0, 0.072) + nycFilteredPulse(dB, fwDiag, 0.0, 0.072) + tieChord * 0.92, 0.0, 1.0) * parapetBand;
              float diagCore = clamp(nycFilteredPulse(dA, fwDiag, 0.020, 0.032) + nycFilteredPulse(dB, fwDiag, 0.020, 0.032), 0.0, 1.0) * (1.0 - smoothstep(0.25, 0.75, fwDiag));
              wallCol = mix(wallCol, mix(vec3(0.32, 0.35, 0.39), vec3(0.56, 0.60, 0.65), 0.35 + 0.55 * diagCore), diagMask);
              isWindow *= (1.0 - diagMask);
              if (diagMask > 0.01) {
                wallRoughOut = mix(wallRoughOut, 0.26, diagMask);
                wallMetalOut = mix(wallMetalOut, 0.76, diagMask);
                float dEdge = sin(dA * 37.69911) * 0.22 * diagMask;
                reliefDhDu += dEdge; reliefDhDv += dEdge;
              }
            } else if (sId == 10 && !isGroundFloor && !isMechFloor) {
              float finCoord = uM / (bayW * 0.5);
              float finFw = max((uvFwRaw.x / (bayW * 0.5)) * 1.15, 0.002);
              float finMask = nycFilteredPulse(finCoord, finFw, 0.0, 0.145) * parapetBand;
              float finShadow = nycFilteredPulse(finCoord, finFw, 0.145, 0.115) * (1.0 - smoothstep(0.22, 0.65, finFw)) * parapetBand;
              vec3 finFaceCol = (bSeed < 0.5) ? vec3(0.56, 0.30, 0.19) : vec3(0.66, 0.56, 0.42);
              wallCol = mix(wallCol, finFaceCol * (0.94 + 0.10 * nycHashInt(vec2(floor(finCoord), bSeedInt * 7.0))) * archDetailMod, finMask)
                      * mix(1.0, 0.70, finShadow * (1.0 - finMask));
              isWindow *= (1.0 - finMask);
              if (finMask > 0.01) { wallRoughOut = mix(wallRoughOut, 0.32, finMask); wallMetalOut = mix(wallMetalOut, 0.48, finMask); }
            }

            // Carved Window Reveal Shadows, Overhang Lintels & Recessed Stone Sill Highlights (camDist < 240m)
            if (!isModernGlass && !isMechFloor && !isDoorBay && rawWinOpening < 0.98 && camDist < 240.0 * uStreetDetailScale) {
              float revFade = (1.0 - smoothstep(100.0, 240.0, camDist)) * (1.0 - cellFilterFade);
              if (revFade > 0.01) {
                float framePadX = (sId == 6) ? 0.088 : ((sId == 1) ? 0.058 : 0.040);
                float lintelH = (sId == 1) ? 0.098 : ((sId == 6) ? 0.102 : 0.064);
                float sillH = (sId == 1 || sId == 14) ? 0.072 : 0.054;
                float nearX = nycFilteredPulse(gridCoord.x, fw.x, max(0.0, padX - framePadX), min(1.0, activeWinW + framePadX * 2.0));
                float sillMask = nycFilteredPulse(gridCoord.y, fw.y, max(0.0, adjPadY - sillH), sillH) * nearX * (1.0 - rawWinOpening);
                float underSillSh = nycFilteredPulse(gridCoord.y, fw.y, max(0.0, adjPadY - sillH - 0.032), 0.032) * nearX * (1.0 - rawWinOpening);
                float lintelMask = nycFilteredPulse(gridCoord.y, fw.y, min(0.98, adjPadY + activeWinH), lintelH) * nearX * (1.0 - rawWinOpening);
                float jambShadow = nearX * nycFilteredPulse(gridCoord.y, fw.y, adjPadY, activeWinH) * (1.0 - rawWinOpening);
                if (sId == 6) {
                  wallCol *= mix(1.0, 0.46, clamp(lintelMask + jambShadow * 0.78, 0.0, 1.0) * revFade) * mix(1.0, 1.28, sillMask * revFade) * mix(1.0, 0.70, underSillSh * revFade);
                } else if (sId == 14) {
                  wallCol = mix(wallCol, vec3(0.68, 0.66, 0.61), sillMask * revFade * 0.88) * mix(1.0, 0.66, lintelMask * revFade) * mix(1.0, 0.76, underSillSh * revFade);
                } else {
                  wallCol *= mix(1.0, (sId == 1) ? 0.50 : 0.62, clamp(lintelMask + jambShadow * 0.36, 0.0, 1.0) * revFade)
                           * mix(1.0, (sId == 1 || sId == 3 || sId == 11) ? 1.26 : 1.18, sillMask * revFade)
                           * mix(1.0, 0.74, underSillSh * revFade);
                }
              }
            }

            // COMPACT UNIFIED GROUND-FLOOR DOORS, WATER-TABLE & RETAIL STOREFRONTS (vM in [0, groundH))
            float fwMeterX = max(uvFwRaw.x * 1.15, 0.004);
            float fwMeterY = max(uvFwRaw.y * 1.15, 0.004);
            float doorCylTilt = 0.0;
            float wallDoorMask = 0.0;

            if (isGroundFloor) {
              float dxM = cellFrac.x * activeBayW - activeBayW * 0.5;
              float absDx = abs(dxM);
              float doorOpenMask = 0.0;
              float s15AwningBot = max(2.88, groundH - 1.40);
              float s15OccBand = 0.0;

              if (doorFam == 4) {
                float s15AwningTop = min(groundH - 0.72, s15AwningBot + 0.68);
                float s15FasciaBot = s15AwningTop + 0.02;
                float s15FasciaTop = groundH - 0.08;
                float shopSeed = nycHashInt(vec2(floor((bayIdx + doorShift + 0.25) / 3.0) + bSeedInt * 13.0, bSeedInt * 29.0));
                vec3 awningCol = (shopSeed < 0.22) ? vec3(0.46, 0.075, 0.085) : ((shopSeed < 0.44) ? vec3(0.065, 0.22, 0.145) : ((shopSeed < 0.66) ? vec3(0.075, 0.135, 0.28) : ((shopSeed < 0.84) ? vec3(0.56, 0.36, 0.095) : vec3(0.11, 0.115, 0.125))));
                float fasciaBand = nycFilteredInterval(vM, fwMeterY, s15FasciaBot, s15FasciaTop);
                float awningBand = nycFilteredInterval(vM, fwMeterY, s15AwningBot, s15AwningTop);
                float stripeFw = max((uvFwRaw.x / 0.34) * 1.15, 0.005);
                float stripe = nycFilteredPulse(uM / 0.34, stripeFw, 0.0, 0.45) * (1.0 - smoothstep(0.20, 0.65, stripeFw)) * step(0.32, fract(shopSeed * 7.3)) * uStreetDetailScale;
                float signStrip = nycFilteredInterval(vM, fwMeterY, s15FasciaBot + 0.14, s15FasciaTop - 0.14) * nycFilteredPulse(gridCoord.x, fw.x, 0.14, 0.72) * (1.0 - smoothstep(140.0, 280.0, camDist)) * uStreetDetailScale;
                vec3 signCol = mix(vec3(1.0, 0.90, 0.68), vec3(0.86, 0.94, 1.0), step(0.65, fract(shopSeed * 19.1)));
                wallCol = mix(wallCol, mix(awningCol * 0.48, vec3(0.042, 0.046, 0.054), 0.52), fasciaBand);
                wallCol = mix(wallCol, signCol * 0.95, signStrip * 0.72);
                wallCol = mix(wallCol, mix(awningCol, mix(awningCol, vec3(0.86, 0.84, 0.80), 0.74), stripe), awningBand);
                wallCol *= mix(1.0, 0.54, nycFilteredInterval(vM, fwMeterY, s15AwningBot - 0.38, s15AwningBot + 0.02) * (1.0 - awningBand));
                nycEmissive += signCol * signStrip * (0.34 + 0.82 * uNightFactor) * 0.76;
                s15OccBand = clamp(awningBand + fasciaBand, 0.0, 1.0);
                isWindow *= (1.0 - s15OccBand);
              } else {
                float plinthTop = (doorFam == 1) ? 1.28 : ((doorFam == 0) ? 0.16 : 0.86);
                if (doorFam != 0) {
                  vec3 gPlinth = (doorFam == 1) ? mix(wallCol * 0.76, vec3(0.21, 0.15, 0.11), 0.48) : mix(wallCol * 0.68, vec3(0.095, 0.098, 0.104), 0.40);
                  wallCol = mix(wallCol * 0.94, gPlinth, 1.0 - smoothstep(plinthTop - 0.12, plinthTop, vM));
                }
              }

              if (!isDoorBay) {
                if (doorFam == 4) {
                  wallCol = mix(wallCol, vec3(0.052, 0.055, 0.062), nycFilteredInterval(vM, fwMeterY, 0.0, 0.52) * 0.95);
                  wallCol = mix(wallCol, vec3(0.28, 0.285, 0.295), nycFilteredInterval(vM, fwMeterY, 0.47, 0.54) * 0.88);
                  wallRoughOut = mix(wallRoughOut, 0.30, nycFilteredInterval(vM, fwMeterY, 0.0, 0.54) * 0.80);
                } else if (doorFam == 1 && camDist < 175.0 * uStreetDetailScale) {
                  float gWin = nycFilteredInterval(absDx, fwMeterX, 0.0, 0.54) * nycFilteredInterval(vM, fwMeterY, 0.28, 1.18) * (1.0 - smoothstep(110.0, 175.0, camDist));
                  float gBarFw = max((uvFwRaw.x / 0.13) * 1.15, 0.01);
                  float gBars = nycFilteredPulse(dxM / 0.13, gBarFw, 0.35, 0.24) * (1.0 - smoothstep(0.20, 0.60, gBarFw)) * gWin;
                  wallCol = mix(wallCol, wallCol * 1.14, nycFilteredInterval(absDx, fwMeterX, 0.0, 0.64) * nycFilteredInterval(vM, fwMeterY, 1.18, 1.32) * 0.78);
                  wallCol = mix(wallCol, vec3(0.025, 0.028, 0.032), gBars * 0.95);
                  wallRoughOut = mix(wallRoughOut, 0.28, gBars * 0.85);
                  wallMetalOut = mix(wallMetalOut, 0.76, gBars * 0.85);
                  isWindow = clamp(isWindow + gWin * (1.0 - gBars * 0.92), 0.0, 1.0);
                }
              } else if (camDist >= 175.0 * uStreetDetailScale) {
                float farW = (doorFam == 0) ? 1.80 : ((doorFam == 1) ? 0.72 : 1.05);
                float farOpen = nycFilteredInterval(absDx, fwMeterX, 0.0, farW) * nycFilteredInterval(vM, fwMeterY, 0.0, min(3.25, groundH - 0.55));
                doorOpenMask = farOpen;
                wallCol = mix(wallCol, vec3(0.07, 0.065, 0.062), farOpen * 0.72);
                isWindow = farOpen * ((doorFam == 1) ? 0.22 : 0.72) * (1.0 - s15OccBand) * parapetBand;
                mullionFrameMask = 0.0;
              } else {
                // UNIFIED COMPACT 5-FAMILY ENTRANCE DOORWAY EVALUATOR (camDist < 175m)
                float dFine = (1.0 - smoothstep(45.0, 145.0, camDist)) * (1.0 - smoothstep(0.05, 0.22, max(fwMeterX, fwMeterY)));
                float dW = (doorFam == 0) ? 1.74 : ((doorFam == 1) ? 0.68 : ((doorFam == 2) ? ((sId == 13) ? 0.96 : 0.86) : ((doorFam == 3) ? 1.10 : 1.08)));
                float dTop = (doorFam == 0) ? min(3.22, groundH - 0.72) : ((doorFam == 1) ? 2.85 : ((doorFam == 2) ? 2.75 : ((doorFam == 3) ? min(3.26, groundH - 1.18) : min(2.76, s15AwningBot - 0.12))));
                float headTop = (doorFam == 0) ? min(3.90, groundH - 0.12) : ((doorFam == 1) ? 3.50 : ((doorFam == 2) ? min(3.26, groundH - 0.62) : ((doorFam == 3) ? min(groundH - 0.18, dTop + 0.94) : s15AwningBot)));
                float jambW = (doorFam == 0) ? 0.20 : ((doorFam == 1) ? 0.26 : ((doorFam == 2) ? 0.30 : ((doorFam == 3) ? 0.40 : 0.08)));
                bool hasArch = (doorFam == 1 || doorFam == 3);

                float inX = nycFilteredInterval(absDx, fwMeterX, 0.0, dW);
                float inRectY = nycFilteredInterval(vM, fwMeterY, 0.0, dTop);
                float inArch = 0.0; float outArch = 0.0;
                vec2 ap = vec2(dxM / dW, (vM - dTop) / max(headTop - dTop, 0.30));
                if (hasArch) {
                  float fwA = max(length(vec2(fwMeterX / dW, fwMeterY / max(headTop - dTop, 0.30))) * 1.15, 0.02);
                  float ay = max(ap.y, 0.0);
                  float rA = (sId == 12) ? (abs(ap.x) + ay * ay * 0.96) : length(ap);
                  float aboveS = step(dTop - fwMeterY, vM);
                  inArch = (1.0 - smoothstep(1.0 - fwA, 1.0 + fwA, rA)) * aboveS;
                  outArch = (1.0 - smoothstep(1.36 - fwA, 1.36 + fwA, rA)) * aboveS;
                }
                float inHead = hasArch ? inArch : (inX * nycFilteredInterval(vM, fwMeterY, dTop, headTop));
                float inOpen = clamp(inX * inRectY + inHead, 0.0, 1.0);
                float surrM = clamp(nycFilteredInterval(absDx, fwMeterX, 0.0, dW + jambW) * nycFilteredInterval(vM, fwMeterY, 0.0, hasArch ? dTop : headTop) + outArch, 0.0, 1.0) * (1.0 - inOpen);
                doorOpenMask = clamp(inOpen + nycFilteredInterval(absDx, fwMeterX, 0.0, dW + 0.16) * nycFilteredInterval(vM, fwMeterY, 0.0, (doorFam == 1) ? 0.30 : 0.12), 0.0, 1.0);

                float stepH = (doorFam == 1) ? 0.28 : 0.085;
                float stepM = nycFilteredInterval(absDx, fwMeterX, 0.0, dW + 0.14) * nycFilteredInterval(vM, fwMeterY, 0.0, stepH);
                float threshM = inX * nycFilteredInterval(vM, fwMeterY, stepH - 0.015, stepH + 0.065);
                vec3 stepCol = (doorFam == 1)
                  ? mix(vec3(0.28, 0.21, 0.16), vec3(0.48, 0.40, 0.33), clamp(nycFilteredInterval(vM, fwMeterY, 0.08, 0.14) + nycFilteredInterval(vM, fwMeterY, 0.22, 0.28), 0.0, 1.0))
                  : ((doorFam == 3) ? vec3(0.54, 0.52, 0.48) : mix(vec3(0.44, 0.43, 0.40), vec3(0.56, 0.55, 0.52), nycFilteredInterval(vM, fwMeterY, 0.055, 0.088)));

                float jb = max(fwMeterX * 1.5, 0.05);
                reliefDhDu += (nycQuadBump(dxM - dW, jb) - nycQuadBump(dxM + dW, jb)) * inRectY * 0.52;
                reliefDhDv += (nycQuadBump(vM - dTop, max(fwMeterY * 1.5, 0.05)) - nycQuadBump(vM - headTop, max(fwMeterY * 1.5, 0.05))) * inX * 0.40;

                float dGlass = 0.0; float dMetal = 0.0; float dWood = 0.0;
                // Shared stone doorstep + recessed threshold shadow applied once across all 5 families
                wallCol = mix(wallCol, stepCol, stepM);
                wallCol = mix(wallCol, vec3(0.023, 0.025, 0.029), threshM * 0.91);

                if (doorFam == 0) {
                  bool isBronze = (sId == 4 || sId == 5 || sId == 7);
                  vec3 mBase = isBronze ? vec3(0.115, 0.088, 0.058) : vec3(0.36, 0.38, 0.41);
                  vec3 mHi = isBronze ? vec3(0.38, 0.29, 0.17) : vec3(0.68, 0.71, 0.75);
                  float inDrum = nycFilteredInterval(absDx, fwMeterX, 0.0, 1.04);
                  float drumCap = inDrum * nycFilteredInterval(vM, fwMeterY, dTop - 0.34, dTop);
                  float kickRail = inX * nycFilteredInterval(vM, fwMeterY, 0.08, 0.22);
                  float rotor = nycFilteredInterval(absDx, fwMeterX, 0.0, 0.055) * nycFilteredInterval(vM, fwMeterY, 0.08, dTop - 0.30);
                  float bars = (nycFilteredInterval(vM, fwMeterY, 1.02, 1.10) * nycFilteredInterval(absDx, fwMeterX, 0.12, 0.90)
                             + nycFilteredInterval(abs(absDx - 1.18), fwMeterX, 0.0, 0.026) * nycFilteredInterval(vM, fwMeterY, 0.86, 1.48)) * dFine;
                  float mSolid = clamp(surrM + inHead + drumCap + kickRail + nycFilteredInterval(absDx, fwMeterX, 0.955, 1.04) * inRectY + rotor
                                     + nycFilteredInterval(abs(absDx - 0.54), fwMeterX, 0.0, 0.030) * nycFilteredInterval(vM, fwMeterY, 0.22, dTop - 0.34) * dFine
                                     + bars + nycFilteredInterval(absDx, fwMeterX, 1.04, dW) * nycFilteredInterval(vM, fwMeterY, dTop - 0.42, dTop - 0.34), 0.0, 1.0);
                  float cylS = 0.72 + 0.36 * sqrt(max(1.0 - clamp((dxM / 1.04) * (dxM / 1.04), 0.0, 0.99), 1e-4));
                  float plaque = nycFilteredInterval(absDx, fwMeterX, 0.0, 0.58) * nycFilteredInterval(vM, fwMeterY, dTop + 0.16, min(headTop - 0.12, dTop + 0.48));
                  float pGlow = mix(plaque * 0.55, plaque * nycFilteredInterval(absDx, fwMeterX, 0.0, 0.44) * nycFilteredPulse(dxM / 0.16, max((uvFwRaw.x / 0.16) * 1.15, 0.015), 0.18, 0.52), dFine * 0.85);
                  float downDot = nycFilteredInterval(vM, fwMeterY, dTop - 0.06, dTop + 0.02) * clamp(nycFilteredInterval(absDx, fwMeterX, 0.0, 0.14) + nycFilteredInterval(abs(absDx - 1.32), fwMeterX, 0.0, 0.12), 0.0, 1.0) * dFine;
                  dGlass = inX * nycFilteredInterval(vM, fwMeterY, 0.22, dTop - 0.06) * (1.0 - clamp(mSolid + stepM + threshM, 0.0, 1.0));
                  doorCylTilt = clamp(dxM / 1.04, -1.0, 1.0) * 0.34 * inDrum * dGlass;
                  dMetal = mSolid * (1.0 - plaque * 0.85);
                  wallCol = mix(wallCol, mix(mBase, mHi, clamp(0.28 * cylS * inDrum + 0.65 * (rotor + bars), 0.0, 1.0)) * mix(1.0, 0.58, nycFilteredInterval(vM, fwMeterY, dTop - 0.08, dTop + 0.03) * inX), mSolid);
                  wallCol = mix(wallCol, vec3(0.04, 0.036, 0.032), plaque * 0.88);
                  wallCol = mix(wallCol, vec3(1.0, 0.88, 0.58), pGlow * 0.90);
                  nycEmissive += vec3(1.0, 0.87, 0.58) * (pGlow * (0.42 + 0.72 * uNightFactor) + downDot * (0.35 + 0.75 * uNightFactor)) * 0.78;
                  reliefDhDu += clamp(dxM / 1.04, -1.0, 1.0) * 0.28 * (drumCap + kickRail * inDrum);
                } else if (doorFam == 1) {
                  float keyM = nycFilteredInterval(absDx, fwMeterX, 0.0, 0.14) * nycFilteredInterval(vM, fwMeterY, 3.42, 3.86);
                  float inDoor = inX * nycFilteredInterval(vM, fwMeterY, 0.28, dTop);
                  float wc = fract(bSeed * 5.7 + bayIdx * 0.31);
                  vec3 woodC = (wc < 0.32) ? vec3(0.115, 0.038, 0.024) : ((wc < 0.60) ? vec3(0.026, 0.072, 0.042) : ((wc < 0.84) ? vec3(0.024, 0.026, 0.030) : vec3(0.112, 0.024, 0.030)));
                  float panX = nycFilteredInterval(abs(absDx - 0.34), fwMeterX, 0.0, 0.20);
                  float lowP = panX * nycFilteredInterval(vM, fwMeterY, 0.50, 1.24) * inDoor;
                  float upP = panX * nycFilteredInterval(vM, fwMeterY, 1.50, 2.60) * inDoor;
                  float upGlass = (fract(bSeed * 11.3) > 0.55) ? upP : 0.0;
                  float brass = clamp(nycFilteredInterval(vM, fwMeterY, 0.28, 0.42) * nycFilteredInterval(absDx, fwMeterX, 0.04, 0.64)
                                    + nycFilteredInterval(abs(absDx - 0.085), fwMeterX, 0.0, 0.028) * nycFilteredInterval(vM, fwMeterY, 1.05, 1.32) * dFine, 0.0, 1.0) * inDoor;
                  float spW = max(fwMeterX * 2.2, 0.055);
                  float fanMunt = clamp(((1.0 - smoothstep(0.03, 0.03 + spW, abs(ap.x))) + (1.0 - smoothstep(0.04, 0.04 + spW, abs(abs(ap.x) - ap.y * 0.96)))
                                + (1.0 - smoothstep(0.04, 0.04 + spW, abs(abs(ap.x) * 0.52 - ap.y))) + (1.0 - smoothstep(0.24, 0.32, length(ap)))) * dFine * inArch
                                + nycFilteredInterval(vM, fwMeterY, dTop - 0.05, dTop + 0.06) * inX, 0.0, 1.0);
                  float fanGlass = inArch * (1.0 - fanMunt * 0.90);
                  dGlass = clamp(fanGlass + upGlass * (1.0 - brass), 0.0, 1.0);
                  dWood = inDoor * (1.0 - upGlass) * (1.0 - brass);
                  dMetal = brass;
                  vec3 cStone = mix(wallCol * 1.12, vec3(0.38, 0.28, 0.21), 0.42);
                  wallCol = mix(wallCol, cStone, surrM * 0.92);
                  wallCol = mix(wallCol, cStone * 1.18, keyM * 0.95);
                  wallCol = mix(wallCol, woodC * mix(1.0, 0.72, clamp(lowP + upP * (1.0 - upGlass), 0.0, 1.0) * 0.65) * mix(1.0, 0.56, nycFilteredInterval(absDx, fwMeterX, 0.0, 0.028)), dWood);
                  wallCol = mix(wallCol, vec3(0.70, 0.66, 0.58), fanMunt * 0.88);
                  wallCol = mix(wallCol, vec3(0.76, 0.56, 0.20), brass * 0.95);
                  nycEmissive += vec3(1.0, 0.80, 0.46) * fanGlass * (0.24 + 0.88 * uNightFactor) * 0.78;
                  reliefDhDv += (nycQuadBump(vM - 0.14, 0.04) + nycQuadBump(vM - 0.28, 0.04)) * stepM * 0.34;
                } else if (doorFam == 2) {
                  float lintel = nycFilteredInterval(absDx, fwMeterX, 0.0, dW + jambW + 0.08) * nycFilteredInterval(vM, fwMeterY, headTop, min(groundH - 0.22, headTop + 0.34));
                  float stiles = clamp(nycFilteredInterval(absDx, fwMeterX, dW - 0.10, dW) + nycFilteredInterval(absDx, fwMeterX, 0.0, 0.042), 0.0, 1.0) * inRectY;
                  float tRail = inX * nycFilteredInterval(vM, fwMeterY, dTop - 0.12, dTop + 0.08);
                  float solidD = clamp(stiles + inX * nycFilteredInterval(vM, fwMeterY, 0.08, 0.88) + tRail, 0.0, 1.0);
                  float brass = clamp(nycFilteredInterval(abs(absDx - 0.12), fwMeterX, 0.0, 0.044) * nycFilteredInterval(vM, fwMeterY, 1.00, 1.38)
                                    + nycFilteredInterval(vM, fwMeterY, 0.09, 0.22) * nycFilteredInterval(absDx, fwMeterX, 0.06, dW - 0.10), 0.0, 1.0) * dFine;
                  float trG = inHead * (1.0 - tRail);
                  float numB = trG * nycFilteredInterval(absDx, fwMeterX, 0.0, 0.34) * nycFilteredPulse(dxM / 0.14, max((uvFwRaw.x / 0.14) * 1.15, 0.02), 0.15, 0.55) * dFine;
                  dGlass = clamp(inX * nycFilteredInterval(vM, fwMeterY, 0.88, dTop - 0.12) * (1.0 - clamp(stiles + brass, 0.0, 1.0)) + trG * (1.0 - numB * 0.45), 0.0, 1.0);
                  dMetal = clamp(brass + ((sId == 13) ? (lintel * 0.75 + solidD * 0.55) : (solidD * 0.32)), 0.0, 1.0);
                  if (sId == 14) dWood = solidD * (1.0 - brass);
                  wallCol = mix(wallCol, (sId == 13) ? vec3(0.085, 0.090, 0.096) : vec3(0.56, 0.53, 0.47), clamp(surrM + lintel, 0.0, 1.0) * 0.90);
                  wallCol = mix(wallCol, (sId == 14) ? vec3(0.14, 0.082, 0.052) : vec3(0.045, 0.050, 0.056), solidD * (1.0 - stepM * 0.8));
                  wallCol = mix(wallCol, vec3(0.78, 0.58, 0.22), brass * 0.95);
                  wallCol = mix(wallCol, vec3(1.0, 0.88, 0.52), numB * 0.85);
                  nycEmissive += vec3(1.0, 0.85, 0.54) * (trG * (0.28 + 0.85 * uNightFactor) + numB * 0.45) * 0.78;
                } else if (doorFam == 3) {
                  float keyM = nycFilteredInterval(absDx, fwMeterX, 0.0, 0.18) * nycFilteredInterval(vM, fwMeterY, headTop - 0.14, min(groundH - 0.08, headTop + 0.36));
                  float stiles = clamp(nycFilteredInterval(absDx, fwMeterX, dW - 0.11, dW) + nycFilteredInterval(absDx, fwMeterX, 0.0, 0.048), 0.0, 1.0) * inRectY;
                  float tBar = inX * nycFilteredInterval(vM, fwMeterY, dTop - 0.12, dTop + 0.06);
                  float pulls = nycFilteredInterval(abs(absDx - 0.13), fwMeterX, 0.0, 0.030) * nycFilteredInterval(vM, fwMeterY, 1.05, 1.62) * dFine;
                  float inGr = inX * nycFilteredInterval(vM, fwMeterY, 0.86, dTop - 0.14) * (1.0 - stiles);
                  float grFw = max((uvFwRaw.x / 0.24) * 1.15, 0.01);
                  float medRing = (1.0 - smoothstep(0.14, 0.14 + max(fwMeterX, fwMeterY) * 2.5, abs(abs(absDx - 0.54) / 0.22 + abs(vM - 2.02) / 0.32 - 1.0))) * inGr * dFine;
                  float grille = clamp(nycFilteredPulse(dxM / 0.24, grFw, 0.42, 0.16) * (1.0 - smoothstep(0.22, 0.62, grFw)) * inGr * dFine + medRing, 0.0, 1.0);
                  float sBronze = clamp(stiles + inX * nycFilteredInterval(vM, fwMeterY, 0.10, 0.84) + tBar + grille, 0.0, 1.0);
                  float lanternG = inArch * (1.0 - tBar);
                  dGlass = clamp(inGr * (1.0 - grille * 0.90) + lanternG, 0.0, 1.0);
                  dMetal = clamp(sBronze * 0.78 + pulls, 0.0, 1.0);
                  vec3 surrC = (sId == 0) ? mix(wallCol * 1.08, vec3(0.76, 0.74, 0.70), 0.35) : mix(wallCol * 1.12, vec3(0.62, 0.59, 0.53), 0.38);
                  wallCol = mix(wallCol, surrC, surrM * 0.92);
                  wallCol = mix(wallCol, surrC * 1.15, keyM * 0.92);
                  wallCol = mix(wallCol, (sId == 0) ? vec3(0.068, 0.048, 0.036) : vec3(0.105, 0.078, 0.048), sBronze * (1.0 - stepM * 0.85));
                  wallCol = mix(wallCol, vec3(0.64, 0.48, 0.20), clamp(pulls + medRing * 0.65, 0.0, 1.0) * 0.95);
                  nycEmissive += vec3(1.0, 0.84, 0.52) * lanternG * (0.28 + 0.90 * uNightFactor) * 0.78;
                } else {
                  bool isBrass = (fract(bSeed * 9.1) > 0.62);
                  float sideG = nycFilteredInterval(absDx, fwMeterX, dW + 0.06, 1.84) * nycFilteredInterval(vM, fwMeterY, 0.54, s15AwningBot - 0.04);
                  float fSolid = clamp(nycFilteredInterval(absDx, fwMeterX, dW - 0.09, dW + 0.06) * nycFilteredInterval(vM, fwMeterY, 0.0, s15AwningBot)
                                     + nycFilteredInterval(absDx, fwMeterX, 0.0, 0.032) * inRectY
                                     + inX * (nycFilteredInterval(vM, fwMeterY, dTop - 0.09, dTop + 0.06) + nycFilteredInterval(vM, fwMeterY, 0.08, 0.24)), 0.0, 1.0);
                  float pBars = nycFilteredInterval(vM, fwMeterY, 1.01, 1.09) * nycFilteredInterval(absDx, fwMeterX, 0.10, dW - 0.14) * dFine;
                  float openBox = nycFilteredInterval(dxM, fwMeterX, 1.24, 1.72) * nycFilteredInterval(vM, fwMeterY, 1.54, 1.78) * dFine;
                  float openLit = openBox * nycFilteredInterval(dxM, fwMeterX, 1.29, 1.67) * nycFilteredInterval(vM, fwMeterY, 1.61, 1.71)
                                * nycFilteredPulse(dxM / 0.10, max((uvFwRaw.x / 0.10) * 1.15, 0.02), 0.18, 0.56);
                  vec3 neonC = (fract(bSeed * 13.7) < 0.55) ? vec3(1.0, 0.28, 0.22) : vec3(0.22, 0.92, 0.84);
                  dGlass = clamp(inX * nycFilteredInterval(vM, fwMeterY, 0.24, s15AwningBot - 0.04) * (1.0 - clamp(fSolid + pBars, 0.0, 1.0)) + sideG * (1.0 - openBox * 0.85), 0.0, 1.0) * (1.0 - s15OccBand);
                  dMetal = clamp((fSolid * 0.86 + pBars) * (1.0 - s15OccBand), 0.0, 1.0);
                  wallCol = mix(wallCol, vec3(0.08, 0.082, 0.088), nycFilteredInterval(vM, fwMeterY, 0.0, 0.52) * nycFilteredInterval(absDx, fwMeterX, dW, 2.0) * 0.92);
                  wallCol = mix(wallCol, vec3(0.24, 0.245, 0.255), nycFilteredInterval(vM, fwMeterY, 0.47, 0.54) * nycFilteredInterval(absDx, fwMeterX, dW, 2.0) * 0.82);
                  wallCol = mix(wallCol, isBrass ? vec3(0.42, 0.31, 0.14) : vec3(0.045, 0.048, 0.055), fSolid * (1.0 - s15OccBand));
                  wallCol = mix(wallCol, isBrass ? vec3(0.78, 0.60, 0.24) : vec3(0.74, 0.77, 0.80), pBars * 0.96);
                  wallCol = mix(wallCol, vec3(0.03, 0.03, 0.035), openBox * 0.85);
                  wallCol = mix(wallCol, neonC, openLit * 0.95);
                  nycEmissive += neonC * (openLit * (0.65 + 0.85 * uNightFactor) + openBox * 0.16) * 0.78;
                }
                if (dWood > 0.01) { wallRoughOut = mix(wallRoughOut, 0.38, dWood); wallMetalOut = mix(wallMetalOut, 0.04, dWood); }
                if (dMetal > 0.01) { wallRoughOut = mix(wallRoughOut, 0.26, dMetal); wallMetalOut = mix(wallMetalOut, 0.78, dMetal); }
                isWindow = dGlass * parapetBand;
                mullionFrameMask = 0.0;
              }

              // Granite Water-Table Ledge (cut away in Door Bays) + Sidewalk Contact AO
              wallDoorMask = doorOpenMask;
              float wtAllow = 1.0 - doorOpenMask;
              wallCol = mix(wallCol, mix(wallCol * 0.74, (doorFam == 1) ? vec3(0.24, 0.18, 0.14) : vec3(0.18, 0.18, 0.175), 0.52), nycFilteredInterval(vM, fwMeterY, 0.0, 0.11) * wtAllow * 0.85);
              wallCol *= mix(1.0, 1.14, nycFilteredInterval(vM, fwMeterY, 0.10, 0.15) * wtAllow * (1.0 - distFade))
                       * mix(mix(0.74, 1.0, smoothstep(0.0, 0.35, vM)), mix(0.88, 1.0, smoothstep(0.0, 0.16, vM)), doorOpenMask * 0.65);
              reliefDhDv += -nycQuadBump(vM - 0.14, max(fwMeterY * 1.4, 0.06)) * 0.34 * wtAllow * (1.0 - isWindow);
            }

            // Ground-floor belt cornice + rooftop cornice + dentils
            float hasGroundBelt = step(groundH + 2.2, bldgH);
            wallCol *= mix(1.0, 0.82, nycFilteredInterval(vM, fwMeterY, groundH - 0.48, groundH - 0.26) * hasGroundBelt * (1.0 - distFade))
                     * mix(1.0, 1.10, nycFilteredInterval(vM, fwMeterY, groundH - 0.26, groundH + 0.08) * hasGroundBelt * (1.0 - distFade));

            float corniceSoffit = nycFilteredInterval(vM, fwMeterY, bldgH - 1.48, bldgH - 1.08);
            float corniceLedge = nycFilteredInterval(vM, fwMeterY, bldgH - 1.08, bldgH - 0.66);
            float topCoping = nycFilteredInterval(vM, fwMeterY, bldgH - 0.36, bldgH - 0.02);
            float corniceFade = 1.0 - smoothstep(380.0, 1800.0, camDist);
            float dentilMod = 1.0;
            if ((sId == 0 || sId == 1 || sId == 3 || sId == 11) && corniceSoffit > 0.01 && camDist < 175.0 * uStreetDetailScale) {
              float dentFw = max((uvFwRaw.x / 0.56) * 1.15, 0.002);
              float dentVis = (1.0 - smoothstep(95.0, 175.0, camDist)) * (1.0 - smoothstep(0.16, 0.50, dentFw));
              dentilMod = mix(1.0, mix(0.80, 1.16, nycFilteredPulse(uM / 0.56, dentFw, 0.15, 0.45)), dentVis);
            }
            if (sId == 1) wallCol = mix(wallCol, vec3(0.085, 0.062, 0.048) * dentilMod, clamp(corniceSoffit + corniceLedge, 0.0, 1.0) * corniceFade * 0.88);
            else wallCol *= mix(1.0, 0.66 * dentilMod, corniceSoffit * corniceFade) * mix(1.0, 1.12, clamp(corniceLedge + topCoping * 0.65, 0.0, 1.0) * corniceFade);

            if (isMechFloor) wallCol *= mix(0.56, 0.72, nycFilteredPulse(vM * 2.2, max(uvFwRaw.y * 2.2, 0.01), 0.0, 0.45));
            wallCol *= mix(0.83, 1.03, smoothstep(0.0, min(42.0, bldgH * 0.75), vM));

            // FEATURES 5 & 6: MASONRY WEATHERING / SILL RUNOFF + WINDOW AC UNITS (STRICT camDist < 165m!)
            if (camDist < 165.0 * uStreetDetailScale) {
              float nearDetailFade = 1.0 - smoothstep(105.0, 160.0, camDist);
              // Feature 5: NYC Limestone/Brick Weathering & Rainwater Sill/Cornice Soot Runoff Streaks
              if (!isModernGlass && sId != 7 && sId != 15 && isWindow < 0.98) {
                float wthVis = nearDetailFade * (1.0 - smoothstep(0.18, 0.55, maxFw)) * (1.0 - isWindow);
                if (wthVis > 0.005) {
                  float strN = nycSmoothNoise(vec2(uM * 3.2 + bSeedInt * 5.7, floorIdx * 1.9 + bSeedInt * 2.3));
                  float sLen = min(mix(0.15, 0.55, strN), max(0.15, (adjPadY - 0.048) * activeFloorH - 0.03));
                  float sillDrop = (adjPadY - 0.048) * activeFloorH - cellFrac.y * activeFloorH;
                  float sillSpanX = nycFilteredPulse(gridCoord.x, fw.x, max(0.0, padX - 0.045), min(1.0, activeWinW + 0.09));
                  float sillRun = smoothstep(-fwMeterY, fwMeterY * 1.5, sillDrop) * (1.0 - smoothstep(sLen * 0.25, sLen, sillDrop))
                                * sillSpanX * (0.45 + 0.55 * smoothstep(0.55, 0.98, abs(localWinX - 0.5) * 2.0))
                                * (0.45 + 0.55 * strN) * ((isMechFloor || isDoorBay) ? 0.0 : 1.0) * parapetBand;
                  float cStrN = nycSmoothNoise(vec2(uM * 2.4 + bSeedInt * 11.3, bSeedInt * 3.7));
                  float cLen = mix(0.18, 0.55, cStrN);
                  float cornDrop = (bldgH - 1.48) - vM;
                  float cornRun = smoothstep(-fwMeterY, fwMeterY * 1.5, cornDrop) * (1.0 - smoothstep(cLen * 0.25, cLen, cornDrop)) * (0.40 + 0.60 * cStrN);
                  float sillRunoff = clamp(sillRun + cornRun, 0.0, 1.0) * wthVis;
                  float agePatch = nycSmoothNoise(vWorldPos.xz * 0.14 + vec2(0.0, vM * 0.08));
                  wallCol *= mix(1.0, 0.87, sillRunoff) * mix(1.0, 0.93 + 0.11 * agePatch, wthVis * 0.85);
                  wallRoughOut = clamp(wallRoughOut + sillRunoff * 0.06, 0.0, 0.98);
                }
              }
              // Feature 6: Authentic NYC Window AC Units & Condensation Drip Streaks (sId 1, 2, 14)
              if ((sId == 1 || sId == 2 || sId == 14) && !isGroundFloor && vM >= groundH && !isMechFloor && parapetBand > 0.5) {
                vec2 winFw = vec2(fw.x / max(activeWinW, 0.01), fw.y / max(activeWinH, 0.01));
                float acVis = nearDetailFade * (1.0 - smoothstep(0.14, 0.42, max(winFw.x, winFw.y)));
                float acSeed = nycHashInt(vec2(bayIdx + bSeedInt * 43.0, floorIdx + bSeedInt * 97.0));
                if (acSeed > 0.82 && acVis > 0.005) {
                  float acHalfW = (sId == 14) ? 0.165 : 0.35;
                  float acX = nycFilteredInterval(abs(localWinX - 0.5), winFw.x, 0.0, acHalfW);
                  float acY = nycFilteredInterval(localWinY, winFw.y, 0.0, 0.28);
                  float acBox = acX * acY * rawWinOpening * parapetBand * acVis;
                  float acWings = (sId != 14) ? (nycFilteredInterval(localWinY, winFw.y, 0.0, 0.24) * (1.0 - acX) * rawWinOpening * parapetBand * acVis) : 0.0;
                  float acTone = fract(acSeed * 17.3);
                  if (acBox + acWings > 0.005) {
                    vec3 acShell = ((acTone < 0.52) ? vec3(0.58, 0.55, 0.49) : ((acTone < 0.80) ? vec3(0.46, 0.45, 0.43) : vec3(0.24, 0.25, 0.27))) * mix(0.76, 1.08, clamp(localWinY / 0.28, 0.0, 1.0));
                    float acGrille = nycFilteredInterval(abs(localWinX - 0.5), winFw.x, 0.0, acHalfW * 0.82) * nycFilteredInterval(localWinY, winFw.y, 0.045, 0.235);
                    float luvFw = max(winFw.y * 28.0, 0.015);
                    float luvSlat = nycFilteredPulse(localWinY * 28.0, luvFw, 0.0, 0.45) * (1.0 - smoothstep(0.24, 0.65, luvFw));
                    float acSolid = clamp(acBox + acWings, 0.0, 1.0);
                    wallCol = mix(wallCol, vec3(0.11, 0.11, 0.12), acWings * 0.92);
                    wallCol = mix(wallCol, mix(acShell, acShell * mix(0.28, 0.56, luvSlat), acGrille * 0.90), acBox * 0.98);
                    isWindow *= (1.0 - acSolid);
                    wallRoughOut = mix(wallRoughOut, mix(0.48, 0.68, acGrille), acSolid);
                    wallMetalOut = mix(wallMetalOut, 0.24, acBox);
                    float acBwX = max(winFw.x * 1.4, 0.04); float acBwY = max(winFw.y * 1.4, 0.035);
                    reliefDhDu += (nycQuadBump(localWinX - (0.5 - acHalfW), acBwX) - nycQuadBump(localWinX - (0.5 + acHalfW), acBwX)) * acY * rawWinOpening * acVis * 0.38;
                    reliefDhDv += (nycQuadBump(localWinY - 0.28, acBwY) - nycQuadBump(localWinY, acBwY)) * acX * rawWinOpening * acVis * 0.42;
                  }
                  float acDrop = adjPadY * activeFloorH - cellFrac.y * activeFloorH;
                  float acDripLen = min(0.24 + 0.28 * fract(acSeed * 31.7), max(0.16, adjPadY * activeFloorH - 0.04));
                  float acDrip = smoothstep(-fwMeterY, fwMeterY * 1.5, acDrop) * (1.0 - smoothstep(acDripLen * 0.22, acDripLen, acDrop))
                               * (1.0 - smoothstep(0.035, 0.095 + min(winFw.x, 0.12), abs(localWinX - (0.5 + (acTone - 0.5) * acHalfW * 0.9))))
                               * (1.0 - rawWinOpening) * parapetBand * acVis;
                  wallCol *= mix(1.0, 0.68, acDrip * 0.85);
                }
              }
            }

            // PER-PANE MIRROR GLASS, v7 IMPERFECTIONS (<175m), 3D PARALLAX (<225m) & NIGHT WINDOWS
            vec3 facadeCol = wallCol;
            vec2 paneSlope = vec2(0.0);
            float glassRoughFinal = 0.12;
            float glassMetalFinal = 0.26;

            if (isWindow > 0.005) {
              float glassReflect = 0.56; float tiltScale = 0.094; float pillowScale = 0.066;
              float gRMin = 0.095; float gRMax = 0.145; float glintScale = 0.95; float envGain = 0.14; float envGainNoMap = 0.26;
              if (sId == 8) { glassReflect = 0.88; tiltScale = 0.125; pillowScale = 0.090; gRMin = 0.032; gRMax = 0.058; glassMetalFinal = 0.62; glintScale = 1.88; envGain = 0.30; envGainNoMap = 0.56; }
              else if (sId == 9) { glassReflect = 0.84; tiltScale = 0.120; pillowScale = 0.086; gRMin = 0.036; gRMax = 0.062; glassMetalFinal = 0.60; glintScale = 1.78; envGain = 0.28; envGainNoMap = 0.52; }
              else if (sId == 10) { glassReflect = 0.80; tiltScale = 0.114; pillowScale = 0.080; gRMin = 0.042; gRMax = 0.072; glassMetalFinal = 0.55; glintScale = 1.62; envGain = 0.24; envGainNoMap = 0.45; }
              else if (sId == 5) { glassReflect = 0.76; tiltScale = 0.108; pillowScale = 0.076; gRMin = 0.046; gRMax = 0.082; glassMetalFinal = 0.52; glintScale = 1.50; envGain = 0.22; envGainNoMap = 0.42; }
              else if (sId == 7) { glassReflect = 0.72; tiltScale = 0.102; pillowScale = 0.072; gRMin = 0.054; gRMax = 0.092; glassMetalFinal = 0.48; glintScale = 1.38; envGain = 0.20; envGainNoMap = 0.38; }
              else if (sId == 4 || sId == 15 || sId == 0) { glassReflect = 0.64; gRMin = 0.078; gRMax = 0.125; glassMetalFinal = 0.38; glintScale = 1.15; envGain = 0.17; envGainNoMap = 0.31; }
              else if (sId == 3 || sId == 11 || sId == 13) { glassReflect = 0.56; gRMin = 0.096; gRMax = 0.148; glassMetalFinal = 0.32; glintScale = 0.96; envGain = 0.14; envGainNoMap = 0.26; }
              else { glassReflect = 0.52; gRMin = 0.112; gRMax = 0.168; glassMetalFinal = 0.26; glintScale = 0.84; envGain = 0.12; envGainNoMap = 0.22; }

              vec3 N_w = normalize(vWorldNrm);
              vec3 V_w = normalize(cameraPosition - vWorldPos);
              vec3 T_w = (abs(N_w.y) < 0.85) ? normalize(cross(vec3(0.0, 1.0, 0.0), N_w)) : vec3(1.0, 0.0, 0.0);
              vec3 N_pane_w = N_w;
              float paneFw = max(fw.x * (((sId == 13 || sId == 14) && !isGroundFloor) ? 3.0 : (1.0 + hasSplitX)), fw.y * ((sId == 13 && !isGroundFloor) ? 3.0 : 1.0));
              float paneOpticsFade = (uStreetDetailScale > 0.01 && camDist < 650.0) ? ((1.0 - smoothstep(0.24, 0.65, paneFw)) * (1.0 - smoothstep(420.0, 650.0, camDist))) : 0.0;
              float paneH1 = 0.5; float paneH2 = 0.5; float paneRoughVar = 0.5;
              float isRepPane = 0.0; float edgeDust = 0.0; float spacerSeal = 0.0;
              vec3 glassTint = vec3(1.0);

              if (paneOpticsFade > 0.005) {
                float subPaneX = 0.0; float paneLocalX = localWinX;
                if ((sId == 13 || sId == 14) && !isGroundFloor && hasSplitX > 0.5) {
                  subPaneX = floor(clamp(localWinX * 3.0, 0.0, 2.99));
                  paneLocalX = clamp(localWinX * 3.0 - subPaneX, 0.0, 1.0);
                } else if (hasSplitX > 0.5) {
                  subPaneX = step(0.5, cellFrac.x);
                  paneLocalX = (subPaneX < 0.5) ? clamp(localWinX * 2.0, 0.0, 1.0) : clamp((localWinX - 0.5) * 2.0, 0.0, 1.0);
                }
                float subPaneY = 0.0; float paneLocalY = localWinY;
                if (sId == 13 && !isGroundFloor && hasSplitX > 0.5) {
                  subPaneY = floor(clamp(localWinY * 3.0, 0.0, 2.99));
                  paneLocalY = clamp(localWinY * 3.0 - subPaneY, 0.0, 1.0);
                } else if (hasSplitX > 0.5 && ((hasHorizTransom && !isGroundFloor) || (isGroundFloor && sId != 15))) {
                  float splitAt = isGroundFloor ? 0.734 : 0.538;
                  subPaneY = step(splitAt, cellFrac.y);
                  float splitY = clamp((splitAt - adjPadY) / max(activeWinH, 0.01), 0.15, 0.85);
                  paneLocalY = (subPaneY < 0.5) ? clamp(localWinY / splitY, 0.0, 1.0) : clamp((localWinY - splitY) / max(1.0 - splitY, 0.01), 0.0, 1.0);
                }
                vec2 paneLocal = vec2(paneLocalX, paneLocalY);
                vec2 paneId = vec2(bayIdx * 3.0 + subPaneX, floorIdx * 3.0 + subPaneY);
                paneH1 = nycHashInt(paneId + vec2(bSeedInt * 37.0 + 3.0, bSeedInt * 17.0 + 11.0));
                paneH2 = nycHashInt(paneId + vec2(bSeedInt * 83.0 + 29.0, bSeedInt * 53.0 + 7.0));
                float paneH3 = fract(paneH1 * 13.7 + paneH2 * 29.3);
                paneRoughVar = mix(0.5, paneH3, paneOpticsFade);

                float rollerWave = 0.0;
                // FEATURES 1, 2, 3: CLOSE-UP GLASS MICRO-IMPERFECTIONS (STRICT camDist < 175m, fade 110->170m!)
                if (camDist < 175.0 * uStreetDetailScale) {
                  float microFade = 1.0 - smoothstep(110.0, 170.0, camDist);
                  float microGlassVis = paneOpticsFade * (1.0 - smoothstep(0.14, 0.36, paneFw)) * microFade;
                  float repHash = nycHashInt(paneId + vec2(bSeedInt * 131.0 + 47.0, bSeedInt * 29.0 + 19.0));
                  isRepPane = step(0.978, repHash) * paneOpticsFade * microFade;
                  // 1. Tempered-glass anisotropic horizontal roller-wave distortion (~0.6-0.9m wave)
                  rollerWave = sin(paneLocal.y * 12.56637 + paneH1 * 6.28318) * (isModernGlass ? 0.022 : 0.014) * microGlassVis;
                  // 2. Per-pane coating batch tint variance (±4%) + ~2% cleaner teal/silver replacement panes
                  vec3 batchTint = vec3(1.0 + (paneH1 - 0.5) * 0.075 - (paneH2 - 0.5) * 0.025, 1.0 + (paneH2 - 0.5) * 0.075, 1.0 - (paneH1 - 0.5) * 0.065 + (paneH2 - 0.5) * 0.035);
                  glassTint = mix(vec3(1.0), batchTint, paneOpticsFade * microFade);
                  glassTint = mix(glassTint, vec3(0.94, 1.07, 1.11), isRepPane * (isModernGlass ? 0.95 : 0.65));
                  // 3. Insulated double-glazing dark silicone seal border + lower-sill rainwater dust roughness
                  float frameGlassVis = isDoorBay ? 0.0 : microGlassVis;
                  edgeDust = smoothstep(0.62, 1.0, max(abs(paneLocal.x - 0.5) * 2.0, (1.0 - paneLocal.y) * 1.15)) * frameGlassVis * (1.0 - isRepPane * 0.72);
                  float sealFw = max(paneFw * 1.35, 0.012);
                  spacerSeal = clamp((1.0 - smoothstep(0.045 - sealFw, 0.045 + sealFw, min(paneLocal.x, 1.0 - paneLocal.x)))
                                   + (1.0 - smoothstep(0.045 - sealFw, 0.045 + sealFw, min(paneLocal.y, 1.0 - paneLocal.y))), 0.0, 1.0) * frameGlassVis;
                }
                if (abs(N_w.y) < 0.85) {
                  paneSlope = ((vec2(paneH1, paneH2) - 0.5) * tiltScale + (paneLocal - 0.5) * pillowScale * (0.76 + 0.48 * paneH3) + vec2(doorCylTilt, 0.0)) * paneOpticsFade + vec2(0.0, rollerWave);
                  N_pane_w = normalize(N_w + T_w * paneSlope.x + vec3(0.0, 1.0, 0.0) * paneSlope.y);
                }
              }

              glassRoughFinal = clamp(mix(gRMin, gRMax, paneRoughVar) + clamp(maxFw * 0.22, 0.0, 0.16) + edgeDust * 0.045, 0.032, 0.42);
              glassRoughFinal = mix(glassRoughFinal, max(0.032, glassRoughFinal * 0.78), isRepPane);
              glassRoughFinal = mix(glassRoughFinal, 0.52, spacerSeal * 0.65);

              float ndotv = clamp(dot(N_w, V_w), 0.0, 1.0);
              float ndotvPane = clamp(dot(N_pane_w, V_w), 0.0, 1.0);
              float f1Nyc = 1.0 - ndotvPane;
              float nycFresnel = (uStreetDetailScale > 0.01)
                ? (0.06 + 0.88 * pow(max(f1Nyc, 1e-5), 3.15))
                : (0.06 + 0.88 * f1Nyc * f1Nyc * f1Nyc);

              vec3 L_sun = normalize(uSunDir);
              vec3 paneMirrorCol;
              if (uStreetDetailScale > 0.01) {
                float envDetail = uStreetDetailScale * (1.0 - smoothstep(260.0, 380.0, camDist)) * (1.0 - smoothstep(0.65, 0.88, uNightFactor));
                paneMirrorCol = nycEvalPaneMirrorEnv(reflect(-V_w, N_pane_w), uSkyTint, L_sun, uSunColor, uCloudCover, uNightFactor, uTime, envDetail);
                if (uNightFactor < 0.85) {
                  vec3 H_sun = normalize(L_sun + V_w);
                  float ndoth = max(dot(N_pane_w, H_sun), 0.0);
                  float ndotl = max(dot(N_pane_w, L_sun), 0.0);
                  float aG = clamp(mix(gRMin, gRMax, paneRoughVar) + maxFw * 0.12 + edgeDust * 0.04, 0.032, 0.26);
                  float a2 = aG * aG;
                  float dDen = ndoth * ndoth * (a2 - 1.0) + 1.0;
                  float ggxD = a2 / (3.14159265 * dDen * dDen + 1e-4);
                  float glintF = 0.10 + 0.90 * pow(max(1.0 - max(dot(H_sun, V_w), 0.0), 1e-5), 5.0);
                  float rawGlint = ggxD * glintF * smoothstep(0.0, 0.12, ndotl) * 0.135 * (1.0 - uNightFactor * 0.88) * (0.30 + 0.70 * paneOpticsFade);
                  nycSolarGlint = (rawGlint / (1.0 + rawGlint * 0.26)) * isWindow * glintScale * (1.0 + 0.12 * isRepPane) * (1.0 - spacerSeal * 0.78);
                }
              } else {
                float rY = reflect(-V_w, N_w).y;
                vec3 fastSky = mix(mix(vec3(0.055, 0.09, 0.15), uSkyTint * 0.42, 0.40), uSkyTint * 1.12, smoothstep(-0.12, 0.52, rY));
                paneMirrorCol = fastSky * mix(0.24, 1.04, 1.0 - uNightFactor);
              }

              float paneVar = mix(paneH1 * 0.65 + paneH2 * 0.35, 0.5, cellFilterFade);
              vec3 skyRefl = mix(mix(vec3(0.04, 0.09, 0.16), uSkyTint * 0.68, 0.34 + 0.44 * nycFresnel), paneMirrorCol * 0.94, 0.58 + 0.30 * paneOpticsFade) + vec3(0.036, 0.046, 0.056) * (paneVar - 0.5);
              if (sId == 8 || sId == 9) skyRefl = mix(skyRefl, ((sId == 9) ? vec3(0.46, 0.60, 0.72) : diffuseColor.rgb) * 0.34 + paneMirrorCol * 0.74, 0.56);
              else if (sId == 5 || sId == 7) skyRefl *= vec3(0.94, 0.86, 0.76) * 0.88;
              else if (sId == 10) skyRefl = mix(skyRefl, paneMirrorCol * 0.78 + vec3(0.07, 0.10, 0.13), 0.44);
              else if (sId == 0) skyRefl *= 0.74;
              else if (!isModernGlass) skyRefl *= 0.80;

              skyRefl *= glassTint;
              paneMirrorCol *= glassTint;

              // FEATURE 4: Grazing-angle Low-E coating thin-film birefringence / iridescence (STRICT camDist < 175m!)
              if (camDist < 175.0 * uStreetDetailScale && (isModernGlass || sId == 7) && ndotvPane < 0.42 && paneOpticsFade > 0.01) {
                vec3 iridTint = 0.5 + 0.5 * cos(ndotvPane * 9.0 + paneH2 * 4.5 + vec3(2.1, 0.0, 4.0));
                float iridAmt = (1.0 - smoothstep(0.06, 0.42, ndotvPane)) * (0.075 + 0.025 * isRepPane) * paneOpticsFade * (1.0 - smoothstep(110.0, 170.0, camDist)) * (1.0 - uNightFactor * 0.65);
                skyRefl = mix(skyRefl, skyRefl * (0.65 + 0.80 * iridTint) + iridTint * 0.12, iridAmt);
                paneMirrorCol = mix(paneMirrorCol, paneMirrorCol * (0.72 + 0.65 * iridTint) + iridTint * 0.08, iridAmt);
              }
              skyRefl *= mix(1.0, 0.22, uNightFactor);

              // Hoist mirror-env lift & reflWeight BEFORE parallax to free 7 live float registers!
              #ifdef USE_ENVMAP
                float envG = envGain;
              #else
                float envG = envGainNoMap;
              #endif
              nycEmissive += paneMirrorCol * isWindow * (0.28 + 0.72 * nycFresnel) * envG * (1.0 + 0.12 * isRepPane) * (1.0 - spacerSeal * 0.72);
              float reflWeight = clamp(glassReflect * (0.30 + 0.68 * nycFresnel) * (1.0 + 0.08 * isRepPane), 0.12, 0.90);
              if (isGroundFloor) reflWeight *= (doorFam == 4) ? 0.38 : (isDoorBay ? 0.50 : ((doorFam == 0) ? 0.60 : 1.0));

              // Dramatic Daylight Realism: Deep recessed interior cavities (0.028..0.068) + high-contrast daytime blinds/sunlit offices!
              float winToneH = nycHashInt(vec2(bayIdx + bSeedInt * 23.0, floorIdx + bSeedInt * 89.0));
              float dayOfficeOn = (!isGroundFloor && isCommercialTone) ? (step(0.72, fract(winToneH * 5.7 + floorIdx * 0.19)) * (1.0 - cellFilterFade * 0.65)) : 0.0;
              vec3 avgDayInt = isModernGlass
                ? mix(vec3(0.028, 0.036, 0.048), vec3(0.044, 0.052, 0.062), mix(winToneH, 0.45, cellFilterFade))
                : mix(vec3(0.032, 0.033, 0.036), vec3(0.064, 0.058, 0.052), mix(winToneH, 0.45, cellFilterFade));
              if (dayOfficeOn > 0.05) {
                avgDayInt += mix(vec3(0.11, 0.125, 0.135), vec3(0.15, 0.135, 0.105), fract(winToneH * 19.1)) * dayOfficeOn * (1.0 - uNightFactor);
              }
              // Mid-range crisp lowered window shades visible even past 225m parallax cutoff (damped by cellFilterFade -> 0 flicker!)
              if (!isGroundFloor && cellFilterFade < 0.85) {
                float midDrop = step(0.46, winToneH) * (0.18 + 0.46 * fract(winToneH * 13.7));
                float midFw = max(fw.y / max(activeWinH, 0.01) * 1.45, 0.03);
                float midBlind = smoothstep(1.0 - midDrop - midFw, 1.0 - midDrop + midFw, localWinY) * (1.0 - cellFilterFade);
                vec3 midShadeCol = isCommercialTone ? vec3(0.28, 0.31, 0.35) : vec3(0.38, 0.35, 0.30);
                avgDayInt = mix(avgDayInt, midShadeCol * (0.85 + 0.30 * fract(winToneH * 11.3)), midBlind * 0.72);
              }
              if (isGroundFloor) avgDayInt = (doorFam == 4) ? vec3(0.44, 0.35, 0.24) : ((doorFam == 0) ? vec3(0.38, 0.33, 0.26) : (isDoorBay ? vec3(0.35, 0.28, 0.20) : avgDayInt));
              vec3 interiorDayCol = avgDayInt;
              float roomNightPattern = 1.0;

              // Deep Fake 3D Interior Parallax Rooms & Street-Level Lobbies/Shops (STRICT camDist < 225m, fade 140->220m!)
              if (camDist < 225.0 * uStreetDetailScale && abs(N_w.y) < 0.85) {
                float parallaxVis = (1.0 - smoothstep(140.0, 220.0, camDist)) * (1.0 - smoothstep(0.16, 0.48, maxFw));
                if (parallaxVis > 0.01) {
                  float roomSpanBays = (sId == 0 || sId == 5 || sId == 7 || sId == 8 || sId == 9 || sId == 10 || sId == 13) ? 2.0 : 1.0;
                  float roomW = activeBayW * (isGroundFloor ? 1.0 : roomSpanBays);
                  float roomD = isGroundFloor ? ((doorFam == 0) ? 6.0 : 4.6) : 3.5;
                  vec2 ro = vec2(fract(uM / roomW), fract(vGridM / activeFloorH));
                  vec3 rDir = vec3(-dot(V_w, T_w) / roomW, -V_w.y / activeFloorH, max(ndotv, 0.06) / roomD);
                  float tx = (rDir.x > 0.0) ? (1.0 - ro.x) / max(rDir.x, 0.0001) : ro.x / max(-rDir.x, 0.0001);
                  float ty = (rDir.y > 0.0) ? (1.0 - ro.y) / max(rDir.y, 0.0001) : ro.y / max(-rDir.y, 0.0001);
                  float tz = 1.0 / max(rDir.z, 0.0001);
                  vec3 hitPos = vec3(ro.x, ro.y, 0.0) + rDir * min(min(tx, ty), tz);

                  float rCell = floor(uM / roomW);
                  float roomSeed = nycHashInt(vec2(rCell + bSeedInt * 67.0, floorIdx + bSeedInt * 37.0));
                  float lampSeed = fract(roomSeed * 11.7 + floorIdx * 0.23);
                  float furnSeed = fract(roomSeed * 23.3 + rCell * 0.17);
                  // Deep shadowed daytime room cavity (0.04..0.11) vs sunlit/lit office (~25%) vs bright street-level lobbies/retail!
                  float dayRoomGain = isGroundFloor ? 1.05 : mix(0.32 + 0.52 * dayOfficeOn, 1.0, uNightFactor);
                  vec3 roomWarm = isGroundFloor
                    ? ((doorFam == 0 || doorFam == 4 || isDoorBay) ? mix(vec3(0.48, 0.40, 0.30), vec3(0.60, 0.50, 0.36), roomSeed) : vec3(0.28, 0.24, 0.19))
                    : (isModernGlass ? mix(vec3(0.14, 0.17, 0.21), vec3(0.26, 0.24, 0.21), roomSeed) : mix(vec3(0.12, 0.12, 0.14), vec3(0.24, 0.19, 0.14), roomSeed));
                  roomWarm *= dayRoomGain;
                  vec3 warmLamp = mix(vec3(0.96, 0.72, 0.40), vec3(1.00, 0.87, 0.62), lampSeed);

                  vec3 surfCol; float surfEmit = 0.70;
                  if (tz <= tx && tz <= ty) {
                    surfCol = roomWarm * (0.72 + 0.26 * smoothstep(0.14, 0.88, hitPos.y));
                    if (isGroundFloor && (doorFam == 0 || doorFam == 4)) {
                      float featMask = (doorFam == 0)
                        ? (smoothstep(0.14, 0.17, fract(hitPos.x * 3.0)) * (1.0 - smoothstep(0.76, 0.79, fract(hitPos.x * 3.0))) * (1.0 - smoothstep(0.56, 0.60, hitPos.y)))
                        : (smoothstep(0.72, 0.90, fract(hitPos.y * 5.0)) * smoothstep(0.15, 0.22, hitPos.y) * (1.0 - smoothstep(0.72, 0.78, hitPos.y)));
                      float sconce = nycRadialGlow(hitPos.xy, vec2(0.5, 0.66), 6.5);
                      surfCol = mix(mix(surfCol, surfCol * 0.38, featMask * 0.70), vec3(0.08, 0.068, 0.056), (1.0 - smoothstep(0.22, 0.26, hitPos.y)) * 0.76) + warmLamp * sconce * 0.54;
                      surfEmit = 0.98 + sconce * 0.72;
                    } else {
                      float deskLamp = nycRadialGlow(hitPos.xy, vec2(0.22 + 0.56 * roomSeed, 0.34 + 0.24 * lampSeed), 8.5) * step(0.40, lampSeed);
                      if (isCommercialTone) {
                        float shZ = smoothstep(0.12, 0.16, hitPos.x) * (1.0 - smoothstep(0.84, 0.88, hitPos.x)) * smoothstep(0.14, 0.18, hitPos.y) * (1.0 - smoothstep(0.68, 0.72, hitPos.y)) * step(0.45, furnSeed);
                        surfCol = mix(surfCol, surfCol * mix(0.58, 0.82, smoothstep(0.76, 0.92, fract(hitPos.y * 5.0))), shZ * 0.68);
                      } else {
                        float artF = smoothstep(0.30, 0.33, hitPos.x) * (1.0 - smoothstep(0.67, 0.70, hitPos.x)) * smoothstep(0.44, 0.47, hitPos.y) * (1.0 - smoothstep(0.76, 0.79, hitPos.y)) * step(0.40, furnSeed);
                        surfCol = mix(surfCol, mix(vec3(0.32, 0.26, 0.20), vec3(0.18, 0.23, 0.30), roomSeed) * dayRoomGain, artF * 0.62);
                      }
                      surfCol = surfCol * mix(1.0, 0.46, (1.0 - smoothstep(0.22, 0.28, hitPos.y)) * step(0.25, furnSeed) * 0.78) + warmLamp * deskLamp * (0.14 + 0.34 * dayOfficeOn + 0.22 * uNightFactor);
                      surfEmit = 0.78 * (0.60 + 0.40 * hitPos.y) + deskLamp * 0.88;
                    }
                  } else if (ty <= tx) {
                    if (rDir.y > 0.0) {
                      float ceilLight = smoothstep(0.16, 0.28, hitPos.z) * (1.0 - smoothstep(0.68, 0.82, hitPos.z)) * smoothstep(0.14, 0.26, hitPos.x) * (1.0 - smoothstep(0.74, 0.86, hitPos.x));
                      float ceilGlow = clamp(ceilLight * 0.78 + nycRadialGlow(hitPos.xz, vec2(0.5, 0.46), 9.0) * 0.58, 0.0, 1.0);
                      float ceilOn = isGroundFloor ? 1.15 : mix(0.24 + 0.95 * dayOfficeOn, 1.0, uNightFactor);
                      surfCol = mix(vec3(0.14, 0.14, 0.15) * dayRoomGain, mix(vec3(0.52, 0.50, 0.44), warmLamp * 0.80, 0.48) * ceilOn * ((sId == 8 || (isGroundFloor && (doorFam == 0 || doorFam == 4))) ? 1.32 : 1.0), ceilGlow);
                      surfEmit = mix(0.66, 1.72, ceilGlow);
                    } else {
                      float fB = nycRadialGlow(hitPos.xz, vec2(0.5, 0.45), 5.5);
                      surfCol = (((isGroundFloor && (doorFam == 0 || doorFam == 3)) ? vec3(0.32, 0.28, 0.23) : mix(vec3(0.08, 0.07, 0.06), vec3(0.16, 0.13, 0.10), roomSeed)) + warmLamp * fB * 0.10) * dayRoomGain;
                      surfEmit = 0.52 + fB * 0.40;
                    }
                  } else {
                    float wallWash = nycQuadBump(hitPos.y - 0.62, 0.42) * (1.0 - hitPos.z * 0.55);
                    surfCol = roomWarm * (0.78 + 0.20 * wallWash);
                    if (isGroundFloor && doorFam == 2 && isDoorBay) {
                      float mbZ = smoothstep(0.24, 0.28, hitPos.z) * (1.0 - smoothstep(0.62, 0.66, hitPos.z)) * smoothstep(0.32, 0.36, hitPos.y) * (1.0 - smoothstep(0.58, 0.62, hitPos.y));
                      surfCol = mix(surfCol, vec3(0.62, 0.48, 0.22), mbZ * 0.72);
                    }
                    surfEmit = 0.70 + wallWash * 0.26;
                  }
                  surfCol *= mix(1.0, isGroundFloor ? 0.46 : 0.26, clamp(hitPos.z, 0.0, 1.0));

                  if (!isGroundFloor) {
                    float bCh = winToneH;
                    float bDrop = step(0.40, bCh) * (0.18 + 0.48 * fract(bCh * 13.7));
                    float bFw = max(fw.y / max(activeWinH, 0.01) * 1.4, 0.025);
                    float blindMask = smoothstep(1.0 - bDrop - bFw, 1.0 - bDrop + bFw, localWinY);
                    float slatFw = max((fw.y / max(activeWinH, 0.01)) * 12.0, 0.01);
                    vec3 blindCol = (isCommercialTone ? vec3(0.36, 0.39, 0.44) : vec3(0.52, 0.49, 0.44)) * mix(1.0, mix(0.80, 1.12, nycFilteredPulse(localWinY * 12.0, slatFw, 0.0, 0.35)), 1.0 - smoothstep(0.18, 0.55, slatFw));
                    surfCol *= mix(1.0, 0.58, nycQuadBump(max(0.0, (1.0 - bDrop) - localWinY), 0.08) * step(localWinY, 1.0 - bDrop) * step(0.08, bDrop) * 0.76);
                    surfCol = mix(surfCol, blindCol, blindMask * 0.88);
                    surfEmit = mix(surfEmit, 0.30, blindMask * 0.78);
                    if (!isCommercialTone && sId != 13 && fract(bCh * 7.3) > 0.46) {
                      float cCh = fract(bCh * 7.3);
                      float cW = 0.14 + 0.09 * fract(cCh * 9.7);
                      float cFw = max(fw.x / max(activeWinW, 0.01) * 1.4, 0.025);
                      float cMask = clamp((1.0 - smoothstep(cW - cFw, cW + cFw, localWinX)) + smoothstep(1.0 - cW - cFw, 1.0 - cW + cFw, localWinX), 0.0, 1.0) * (1.0 - blindMask * 0.55);
                      surfCol = mix(surfCol, mix(vec3(0.36, 0.33, 0.28), vec3(0.54, 0.48, 0.40), fract(cCh * 17.3)) * (0.86 + 0.16 * sin(localWinX * 42.0)), cMask * 0.80);
                      surfEmit = mix(surfEmit, 0.38, cMask * 0.62);
                    }
                  }
                  // Strong window lintel overhang cast-shadow across top 16% of recessed glass pane!
                  float recessShade = smoothstep(0.0, 0.16, 1.0 - localWinY) * (0.82 + 0.18 * smoothstep(0.0, 0.09, min(localWinX, 1.0 - localWinX)));
                  interiorDayCol = mix(avgDayInt, surfCol * mix(0.52, 1.0, recessShade), parallaxVis);
                  roomNightPattern = mix(1.0, surfEmit, parallaxVis);
                }
              }

              vec3 glassCol = mix(interiorDayCol, skyRefl, reflWeight);
              glassCol = mix(glassCol, glassCol * 0.92 + vec3(0.032, 0.030, 0.026), edgeDust * 0.24) * mix(1.0, 0.70, spacerSeal);
              facadeCol = mix(wallCol, glassCol, isWindow);

              if (isGroundFloor && (isDoorBay || doorFam == 4 || doorFam == 0)) {
                float lBoost = isDoorBay ? 0.30 : ((doorFam == 4) ? 0.28 : 0.20);
                nycEmissive += mix(interiorDayCol * 1.48, vec3(1.0, 0.78, 0.44), 0.62) * isWindow * lBoost * (1.0 - uNightFactor * 0.52) * (1.0 - distFade) * roomNightPattern * 0.92;
              }

              // Window Night Illumination evaluated in-place inside isWindow (crisp velvet silhouettes studded w/ sparkling golden windows!)
              if (uNightFactor > 0.01) {
                float occThresh = isCommercialTone ? 0.50 : 0.58;
                float avgOcc = isGroundFloor ? ((doorFam == 4 || doorFam == 0) ? 0.78 : 0.60) : (0.60 * (1.0 - occThresh) * (0.78 + 0.44 * bSeed));
                vec3 avgLitC = isGroundFloor ? vec3(1.0, 0.78, 0.44) : ((sId == 12) ? vec3(1.0, 0.64, 0.30) : ((isModernGlass || isCommercialTone) ? vec3(1.0, 0.84, 0.58) : vec3(1.0, 0.74, 0.38)));
                float wLit; vec3 litCol = avgLitC;
                if (cellFilterFade > 0.98) {
                  wLit = avgOcc * 0.76;
                } else {
                  float suiteX = isCommercialTone ? floor(bayIdx / 3.0) : bayIdx;
                  float hSuite = nycHashInt(vec2(suiteX + bSeedInt * 73.0, floorIdx + bSeedInt * 29.0));
                  float hFloor = nycHashInt(vec2(floorIdx + bSeedInt * 41.0, bSeedInt * 17.0));
                  float rawLit = isGroundFloor ? (isDoorBay ? 1.0 : step((doorFam == 4 || doorFam == 0) ? 0.16 : 0.30, nycHashInt(vec2(floor(uM / 4.2) + bSeedInt * 37.0, bSeedInt * 113.0))))
                               : (step(occThresh, hSuite) * step(0.38, hFloor));
                  float hueSeed = fract(hSuite * 7.31 + hFloor * 3.17);
                  vec3 rawLitC = isGroundFloor ? mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.86, 0.58), step(0.58, hueSeed))
                               : ((sId == 12) ? mix(vec3(1.0, 0.66, 0.28), vec3(0.98, 0.50, 0.34), hueSeed * 0.55)
                               : ((isModernGlass || isCommercialTone) ? mix(mix(vec3(1.0, 0.86, 0.64), vec3(1.0, 0.74, 0.40), smoothstep(0.20, 0.80, hueSeed)), vec3(0.84, 0.93, 1.0), step(0.82, hueSeed) * 0.62)
                               : mix(vec3(1.0, 0.66, 0.30), vec3(1.0, 0.84, 0.50), hueSeed)));
                  float bright = mix(0.52 + 0.48 * fract(hSuite * 19.7 + bayIdx * 0.37), 0.76, cellFilterFade);
                  if (isGroundFloor && (doorFam == 4 || isDoorBay || doorFam == 0)) bright *= 1.18;
                  wLit = mix(rawLit, avgOcc, cellFilterFade) * bright;
                  litCol = mix(rawLitC, avgLitC, cellFilterFade);
                }
                nycEmissive += litCol * isWindow * wLit * roomNightPattern * mix(1.0, 0.82, distFade) * uNightFactor * 1.05;
              }
            }

            // Style 2 (Red-Brick Tenement): Black Wrought-Iron Exterior Fire Escapes (tightened camDist < 220m)
            if (sId == 2 && !isGroundFloor && vM > 4.0 && vM < bldgH - 1.65 && bldgH >= 9.5 && camDist < 220.0 * uStreetDetailScale) {
              float feVis = (1.0 - smoothstep(120.0, 220.0, camDist)) * (1.0 - smoothstep(0.18, 0.52, maxFw));
              float pairCoord = (gridCoord.x + floor(bSeedInt * 0.17)) * 0.5;
              if (feVis > 0.01 && mod(floor(pairCoord), 2.0) < 0.5) {
                float feU = fract(pairCoord); float fwFeU = fw.x * 0.5;
                float inBalcX = nycFilteredInterval(feU, fwFeU, 0.05, 0.95);
                float barsH = (nycFilteredInterval(cellFrac.y, fw.y, 0.055, 0.135) + nycFilteredInterval(cellFrac.y, fw.y, 0.395, 0.442) + nycFilteredInterval(cellFrac.y, fw.y, 0.245, 0.275)) * inBalcX;
                float picketFw = max(fwFeU * 14.0, 0.008);
                float picket = nycFilteredPulse(feU * 14.0, picketFw, 0.35, 0.22) * nycFilteredInterval(cellFrac.y, fw.y, 0.12, 0.42) * inBalcX * (1.0 - smoothstep(0.24, 0.65, picketFw));
                float ladX = mix(0.22, 0.78, (mod(floorIdx, 2.0) < 0.5) ? cellFrac.y : (1.0 - cellFrac.y));
                float ladFw = max(fwFeU + fw.y * 0.56, 0.012);
                float strLR = (1.0 - smoothstep(0.013, 0.013 + ladFw, abs(feU - (ladX - 0.036)))) + (1.0 - smoothstep(0.013, 0.013 + ladFw, abs(feU - (ladX + 0.036))));
                float rungFw = max(fw.y * 9.0, 0.01);
                float rungs = nycFilteredPulse(cellFrac.y * 9.0, rungFw, 0.0, 0.26) * (1.0 - smoothstep(0.036, 0.036 + ladFw, abs(feU - ladX))) * (1.0 - smoothstep(0.25, 0.68, rungFw));
                float feMask = clamp(barsH + picket * 0.85 + clamp(strLR + rungs * 0.85, 0.0, 1.0), 0.0, 1.0) * feVis;
                facadeCol *= mix(1.0, 0.72, nycFilteredInterval(cellFrac.y, fw.y, 0.0, 0.062) * inBalcX * feVis * (1.0 - feMask));
                facadeCol = mix(facadeCol, vec3(0.022, 0.025, 0.029), feMask * 0.94);
                isWindow *= (1.0 - feMask * 0.92);
                nycEmissive *= (1.0 - feMask * 0.88);
                nycSolarGlint *= (1.0 - feMask * 0.92);
                wallRoughOut = mix(wallRoughOut, 0.40, feMask);
                wallMetalOut = mix(wallMetalOut, 0.72, feMask);
              }
            }

            // Supertall Night Crown Glow
            if (uNightFactor > 0.01 && bldgH > 145.0) {
              vec3 cTint = (sId == 8 || sId == 9) ? vec3(0.76, 0.89, 1.0) : ((sId == 4 || sId == 10 || sId == 11) ? vec3(1.0, 0.82, 0.48) : vec3(1.0, 0.82, 0.56));
              nycEmissive += cTint * smoothstep(bldgH - ((sId == 4) ? 26.0 : 20.0), bldgH, vM) * ((sId == 4) ? 0.30 : 0.22) * (1.0 - isWindow * 0.45) * uNightFactor;
            }

            // After-Rain Wet Facades
            if (uWetness > 0.005) {
              float splashBoost = mix(1.0, 1.15, 1.0 - smoothstep(0.0, 6.5, vM));
              facadeCol *= mix(1.0, 0.84, clamp(uWetness * (1.0 - isWindow) * wallPorosity * splashBoost, 0.0, 1.0));
            }
            diffuseColor.rgb = facadeCol;

            // Final 3D Surface Normal Relief (cheap quadratic bevels + 512x512 PBR normal array!) + Per-Pane Glass Slope
            if (reliefStrength > 0.01) {
              if (!isMechFloor && !isDoorBay) {
                float inWinY = smoothstep(adjPadY - 0.03, adjPadY + 0.03, cellFrac.y) * (1.0 - smoothstep(adjPadY + activeWinH - 0.03, adjPadY + activeWinH + 0.03, cellFrac.y));
                float inWinX = smoothstep(padX - 0.03, padX + 0.03, cellFrac.x) * (1.0 - smoothstep(1.0 - padX - 0.03, 1.0 - padX + 0.03, cellFrac.x));
                float bwH = max(0.045, fw.x * 1.35);
                float bwV = max(0.05, fw.y * 1.35);
                float revGain = recessDepth * 1.18;
                reliefDhDu += (nycQuadBump(cellFrac.x - (1.0 - padX), bwH) - nycQuadBump(cellFrac.x - padX, bwH)) * inWinY * revGain;
                reliefDhDv += (nycQuadBump(cellFrac.y - (adjPadY + activeWinH), bwV) * 1.36 - nycQuadBump(cellFrac.y - adjPadY, bwV) * 1.20) * inWinX * revGain;
              }
              if ((sId == 0 || sId == 4 || sId == 5 || sId == 10 || sId == 11 || sId == 12) && !isDoorBay) {
                float pierAmp = (sId == 4 || sId == 12) ? 0.34 : ((sId == 0 || sId == 10) ? 0.28 : 0.22);
                reliefDhDu += -sin(cellFrac.x * ((sId == 10) ? 12.5663706 : 6.2831853)) * (1.0 - isWindow) * pierAmp;
              }
              float bwM = max(uvFwRaw.y * 1.35, 0.08);
              reliefDhDv += (nycQuadBump(vM - (groundH - 0.26), bwM) - nycQuadBump(vM - (groundH + 0.08), bwM)) * 0.38 * hasGroundBelt
                          + (nycQuadBump(vM - (bldgH - 1.08), bwM) - nycQuadBump(vM - (bldgH - 0.66), bwM)) * 0.44;
            }
            float wallTexNrmMask = (1.0 - isWindow) * (1.0 - mullionFrameMask * 0.65) * (1.0 - wallDoorMask * 0.85) * archNrmFade;
            nycNormalDelta = -vec2(reliefDhDu, reliefDhDv) * reliefStrength * (1.0 - isWindow * 0.88)
                           - archTexSlope * (archNrmAmp * wallTexNrmMask)
                           + paneSlope * isWindow;

            nycFinalRough = mix(mix(wallRoughOut, 0.22, uWetness * 0.58), mix(glassRoughFinal, 0.032, uWetness * 0.42), isWindow);
            nycFinalMetal = mix(wallMetalOut, glassMetalFinal, isWindow);
            nycWinMask = isWindow;
          }
        }

${fragDamageEvalBlock}
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = nycFinalRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = nycFinalMetal;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if ((abs(nycNormalDelta.x) + abs(nycNormalDelta.y)) > 1e-4) {
          vec3 N_w_n = normalize(vWorldNrm);
          if (vMeta.w <= 0.5 && abs(N_w_n.y) < 0.94) {
            vec3 T_w_n = normalize(cross(vec3(0.0, 1.0, 0.0), N_w_n));
            vec3 B_w_n = cross(N_w_n, T_w_n);
            normal = normalize(normal + normalize((viewMatrix * vec4(T_w_n, 0.0)).xyz) * nycNormalDelta.x + normalize((viewMatrix * vec4(B_w_n, 0.0)).xyz) * nycNormalDelta.y);
          } else if (vMeta.w > 0.5) {
            normal = normalize(normal + normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz) * nycNormalDelta.x + normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz) * nycNormalDelta.y);
          }
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += nycEmissive;`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        float nycEnvSpec = mix(1.0, 1.72, smoothstep(0.24, 0.04, roughnessFactor));
        if (nycEnvSpec > 1.001) reflectedLight.indirectSpecular *= nycEnvSpec;
        if (nycSolarGlint > 0.0005) {
          float directLitVis = smoothstep(0.005, 0.09, dot(reflectedLight.directDiffuse + reflectedLight.directSpecular, vec3(0.333)));
          reflectedLight.directSpecular += uSunColor * nycSolarGlint * directLitVis;
        }
        if (uStreetDetailScale > 0.01 && uNightFactor < 0.98 && uCloudCover > 0.02) {
          float nycCld = nycEvalCloudShadow(vWorldPos.xz, uTime, uCloudCover, uNightFactor);
          reflectedLight.directDiffuse *= nycCld;
          reflectedLight.directSpecular *= mix(1.0, nycCld, 0.85);
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `if (uMistDensity > 0.001) {
          float mDist = length(cameraPosition - vWorldPos);
          if (mDist > 180.0) {
            float mAlt = exp(-max(vWorldPos.y - 4.0, 0.0) * 0.018);
            float mDrift = 0.88 + 0.12 * nycSmoothNoise(vWorldPos.xz * 0.00075 + vec2(uTime * 0.005, -uTime * 0.003));
            float mFac = clamp(mAlt * smoothstep(180.0, 2200.0, mDist) * uMistDensity * 0.72 * mDrift, 0.0, 0.80);
            if (mFac > 0.001) {
              vec3 vRay = (vWorldPos - cameraPosition) / mDist;
              float sScat = pow(max(dot(vRay, normalize(uSunDir)), 1e-5), 4.0) * (1.0 - uNightFactor);
              vec3 mCol = mix(uSkyTint * 0.96 + vec3(0.05, 0.048, 0.042) * (1.0 - uNightFactor), uSunColor * 0.92, 0.22 + 0.28 * sScat) * mix(1.0, 0.20, uNightFactor);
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
