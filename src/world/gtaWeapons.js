import * as THREE from "three";

/**
 * Full 6-Weapon GTA-5 Ballistics, Physical RPG-7 Rocket & Sticky C4 System
 * (`src/world/gtaWeapons.js`) — Phase-14 Clean Shell-Blast & Multi-Height Sectional Sync
 * ----------------------------------------------------------------------------
 * 6 Playable Weapons (`WEAPON_ORDER = ["fists", "pistol", "rifle", "shotgun", "rpg", "c4"]`):
 *   1. `fists`   — Melee punch/kick (2.4m reach, 0.38s cooldown, infinite ammo)
 *   2. `pistol`  — 9mm Tactical (0.22s, 15/120, localized concrete chip radius 0.65m, bldgDmg 8)
 *   3. `rifle`   — M4A1 Carbine full-auto (0.095s, 30/240, concrete spall radius 0.85m, bldgDmg 12)
 *   4. `shotgun` — 12-Gauge Pump (0.72s, 8/64, 8 pellets, aggregated masonry crater radius 1.55m, bldgDmg 28)
 *   5. `rpg`     — RPG-7 Rocket Launcher (1.35s, 1/12, physical 72 m/s 3D rocket + blazing
 *                  exhaust cone + dense white smoke trail, shell-blast radius 6.8m, bldgDmg 95)
 *   6. `c4`      — Sticky C4 Remote Charge (0.55s, 8 charges, blinking red-LED brick sticking
 *                  to ANY surface/building/car; press G / detonateC4() for chain-reaction
 *                  demolition blast radius 7.6m, bldgDmg 115!)
 *
 * Phase-14 Sectional Ballistics Invariants:
 *   - Routes building ballistics through fast zero-GC `buildingDestruction.raycastBuildings` (`< 0.05ms`)
 *     which clips each building's hit height to live `currentTopY`: shots above a sheared mid-floor
 *     `fractureY` pass freely over the standing lower stump to strike buildings behind, while shots
 *     into the standing lower stump `[baseY .. fractureY]` damage and can trigger Stage-2 base collapse.
 *   - `isPointInCollapsedFootprint` skips ONLY fully base-collapsed buildings (`baseIntact === false`);
 *     standing lower stumps (`state === "section_collapsed"`) remain 100% solid and hittable.
 *   - Finite-segment cached bounding-sphere culling on `heroGroup` (`0` hero raycasts on `1.65m` RPG steps),
 *     Phase-13 wanted policy (`0★` on ped hits / small arms), `<= 3` active VFX DCs (`0` idle DCs), `0` NaNs.
 *
 * Ultra-Lean GPU VFX (STRICTLY <= 3 Draw Calls TOTAL, 0 idle DCs, 0 per-frame GC):
 *   DC #1 (`InstancedMesh`,  64): Glowing bullet tracers + 3D RPG-7 rockets + blinking C4 bricks
 *   DC #2 (`InstancedMesh`, 128): Additive muzzle flashes + RPG exhaust flame + sparks + fireballs
 *   DC #3 (`InstancedMesh`, 160): Soft RPG rocket smoke-trail puffs + impact dust + blast plumes
 * Supports `setWarmup(active, camera)` for zero cold-fire ANGLE/D3D11 PSO hitches!
 */

export const WEAPON_ORDER = Object.freeze(["fists", "pistol", "rifle", "shotgun", "rpg", "c4"]);

export const WEAPON_SPECS = Object.freeze({
  fists: Object.freeze({
    id: "fists",
    index: 0,
    hotkey: "1",
    name: "徒手格斗",
    nameEn: "Fists",
    icon: "👊",
    automatic: false,
    melee: true,
    infinite: true,
    projectile: null,
    reach: 2.4,
    range: 2.4,
    cooldown: 0.38,
    magSize: 0,
    reserveMax: 0,
    reloadTime: 0.0,
    pellets: 1,
    spread: 0.0,
    adsSpread: 0.0,
    radius: 0.45,
    force: 6,
    buildingDamage: 4,
    damage: 45,
    recoilPitch: 0.015,
    cameraShake: 0.09,
    crimeSeverity: 0,
    sound: "hit_impact",
    blastSound: null,
  }),
  pistol: Object.freeze({
    id: "pistol",
    index: 1,
    hotkey: "2",
    name: "9mm 战术手枪",
    nameEn: "9mm Tactical",
    icon: "🔫",
    automatic: false,
    melee: false,
    infinite: false,
    projectile: null,
    range: 135.0,
    cooldown: 0.22,
    magSize: 15,
    reserveMax: 120,
    reloadTime: 1.15,
    pellets: 1,
    spread: 0.011,
    adsSpread: 0.0025,
    radius: 0.65,
    force: 8,
    buildingDamage: 8,
    damage: 42,
    recoilPitch: 0.024,
    cameraShake: 0.07,
    crimeSeverity: 0,
    sound: "pistol",
    blastSound: null,
  }),
  rifle: Object.freeze({
    id: "rifle",
    index: 2,
    hotkey: "3",
    name: "M4A1 卡宾步枪",
    nameEn: "M4A1 Carbine",
    icon: "🪖",
    automatic: true,
    melee: false,
    infinite: false,
    projectile: null,
    range: 185.0,
    cooldown: 0.095,
    magSize: 30,
    reserveMax: 240,
    reloadTime: 1.65,
    pellets: 1,
    spread: 0.016,
    adsSpread: 0.0045,
    radius: 0.85,
    force: 12,
    buildingDamage: 12,
    damage: 34,
    recoilPitch: 0.015,
    cameraShake: 0.055,
    crimeSeverity: 0,
    sound: "rifle",
    blastSound: null,
  }),
  shotgun: Object.freeze({
    id: "shotgun",
    index: 3,
    hotkey: "4",
    name: "12号泵动霰弹枪",
    nameEn: "12-Gauge Pump",
    icon: "💥",
    automatic: false,
    melee: false,
    infinite: false,
    projectile: null,
    range: 68.0,
    cooldown: 0.72,
    magSize: 8,
    reserveMax: 64,
    reloadTime: 1.80,
    pellets: 8,
    spread: 0.068,
    adsSpread: 0.044,
    radius: 1.55,
    force: 28,
    buildingDamage: 28,
    damage: 28,
    recoilPitch: 0.056,
    cameraShake: 0.22,
    crimeSeverity: 0,
    sound: "shotgun",
    blastSound: null,
  }),
  rpg: Object.freeze({
    id: "rpg",
    index: 4,
    hotkey: "5",
    name: "RPG-7 火箭筒",
    nameEn: "RPG-7 Rocket Launcher",
    icon: "🚀",
    automatic: false,
    melee: false,
    infinite: false,
    projectile: "rocket",
    speed: 72.0,
    range: 320.0,
    maxLifetime: 5.5,
    cooldown: 1.35,
    magSize: 1,
    reserveMax: 12,
    reloadTime: 1.35,
    pellets: 1,
    spread: 0.004,
    adsSpread: 0.001,
    radius: 6.8,
    force: 95,
    buildingDamage: 95,
    damage: 280,
    recoilPitch: 0.082,
    cameraShake: 0.58,
    crimeSeverity: 1,
    sound: "rpg_fire",
    blastSound: "rpg_boom",
  }),
  c4: Object.freeze({
    id: "c4",
    index: 5,
    hotkey: "6",
    name: "C4 遥控炸药",
    nameEn: "Sticky C4",
    icon: "💣",
    automatic: false,
    melee: false,
    infinite: false,
    projectile: "c4",
    speed: 19.0,
    gravity: 17.5,
    range: 38.0,
    cooldown: 0.55,
    magSize: 8,
    reserveMax: 0,
    reloadTime: 0.0,
    pellets: 1,
    spread: 0.0,
    adsSpread: 0.0,
    radius: 7.6,
    force: 115,
    buildingDamage: 115,
    damage: 340,
    recoilPitch: 0.018,
    cameraShake: 0.68,
    crimeSeverity: 1,
    sound: "c4_beep",
    blastSound: "rpg_boom",
  }),
});

const MAX_SOLID_INSTANCES = 64;   // DC #1: Tracers + RPG rockets + C4 bricks
const MAX_FLASH_INSTANCES = 224;  // DC #2: Muzzle flashes + Volumetric plasma fireballs + Shockwaves + Velocity spark trails
const MAX_SMOKE_INSTANCES = 224;  // DC #3: RPG smoke trail + Impact concrete dust + Pyroclastic blast clouds

const MAX_TRACERS = 40;
const MAX_ROCKETS = 8;
const MAX_C4_CHARGES = 16;

// Zero-GC shared math scratch
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _rightFallback = new THREE.Vector3(1, 0, 0);
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpV4 = new THREE.Vector3();
const _tmpV5 = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpFwd = new THREE.Vector3();
const _tmpQ1 = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpCol = new THREE.Color();
const _warmDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function parseVec3(input, out, fallbackX = 0, fallbackY = 0, fallbackZ = 0) {
  if (!input) {
    out.set(fallbackX, fallbackY, fallbackZ);
    return false;
  }
  if (Array.isArray(input) && input.length >= 3) {
    const x = Number(input[0]);
    const y = Number(input[1]);
    const z = Number(input[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      out.set(x, y, z);
      return true;
    }
  } else if (typeof input === "object") {
    const x = Number(input.x);
    const y = Number(input.y);
    const z = Number(input.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      out.set(x, y, z);
      return true;
    }
  }
  out.set(fallbackX, fallbackY, fallbackZ);
  return false;
}

// ============================================================================
// 1. PURE-MATH PROCEDURAL VFX DATATEXTURES (0 DOM / 100% HEADLESS NODE SAFE!)
// ============================================================================

/** Starburst radial incandescent glow for muzzle flashes, RPG exhaust, sparks & fireballs */
function createAdditiveFlashDataTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  const inv = 2.0 / (size - 1);
  for (let y = 0; y < size; y++) {
    const ny = y * inv - 1.0;
    for (let x = 0; x < size; x++) {
      const nx = x * inv - 1.0;
      const r2 = nx * nx + ny * ny;
      const r = Math.sqrt(r2);
      const edge = clamp01(1.0 - r);
      const softHalo = edge * edge * edge;
      const hotCore = Math.exp(-r2 * 9.5);
      // Subtle 4-ray muzzle-star glint near core
      const star = Math.exp(-Math.min(Math.abs(nx), Math.abs(ny)) * 9.0) * edge * edge * 0.24;
      const intensity = clamp01(softHalo * 0.72 + hotCore * 0.96 + star);
      const coreTint = clamp01(hotCore * 1.15);
      const o = (y * size + x) * 4;
      data[o] = Math.round(clamp01(intensity * 1.08) * 255);
      data[o + 1] = Math.round(clamp01(intensity * (0.74 + 0.26 * coreTint)) * 255);
      data[o + 2] = Math.round(clamp01(intensity * (0.34 + 0.66 * coreTint)) * 255);
      data[o + 3] = Math.round(intensity * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function hash2D(ix, iy) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Soft billowing cloud puff DataTexture for RPG smoke trails & bullet concrete dust */
function createSmokePuffDataTexture(size = 96) {
  const data = new Uint8Array(size * size * 4);
  const inv = 2.0 / (size - 1);
  const lobes = [
    [0.0, 0.0, 0.60, 1.0],
    [-0.25, 0.14, 0.42, 0.85],
    [0.27, 0.08, 0.40, 0.82],
    [-0.14, -0.20, 0.43, 0.78],
    [0.19, -0.17, 0.38, 0.76],
  ];
  for (let y = 0; y < size; y++) {
    const ny = y * inv - 1.0;
    for (let x = 0; x < size; x++) {
      const nx = x * inv - 1.0;
      const r = Math.hypot(nx, ny);
      const edge = clamp01(1.0 - r);
      const smoothEdge = edge * edge * (3.0 - 2.0 * edge);
      let density = 0.0;
      for (let k = 0; k < lobes.length; k++) {
        const d = Math.hypot(nx - lobes[k][0], ny - lobes[k][1]) / lobes[k][2];
        const f = clamp01(1.0 - d);
        density = Math.max(density, f * f * (3.0 - 2.0 * f) * lobes[k][3]);
      }
      const px = (nx + 1.0) * 3.1;
      const py = (ny + 1.0) * 3.1;
      const fbm =
        smoothNoise2D(px, py) * 0.58 +
        smoothNoise2D(px * 2.13 + 7.4, py * 2.13 + 3.9) * 0.28 +
        smoothNoise2D(px * 4.31 + 19.2, py * 4.31 + 13.7) * 0.14;
      const alpha = clamp01(density * smoothEdge * (0.60 + 0.56 * fbm));
      const lit = clamp01(0.76 + 0.18 * (ny * 0.5 + 0.5) + 0.14 * (fbm - 0.5));
      const c = Math.round(lit * 255);
      const o = (y * size + x) * 4;
      data[o] = c;
      data[o + 1] = c;
      data[o + 2] = c;
      data[o + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 2. GTA-5 6-WEAPON BALLISTICS, RPG-7, STICKY C4 & VFX ENGINE FACTORY
// ============================================================================

export function createGtaWeapons(options = {}) {
  const scene = options.scene || null;
  const camera = options.camera || null;

  let hitTestWorldCb = typeof options.hitTestWorld === "function" ? options.hitTestWorld : null;
  let raycastStaticBuildingsCb =
    typeof options.raycastStaticBuildings === "function" ? options.raycastStaticBuildings : null;
  let buildingChunkMeshes = Array.isArray(options.buildingChunkMeshes) ? options.buildingChunkMeshes : null;
  let heroGroup = options.heroGroup || null;
  let buildingDestruction = options.buildingDestruction || null;
  let pedSystem = options.pedSystem || null;
  let zombieHorde = options.zombieHorde || null;
  let natureSystem = options.natureSystem || null;
  let sampleSurfaceCb = typeof options.sampleSurface === "function" ? options.sampleSurface : null;
  let audio = options.audio || null;
  let onCameraShakeCb = typeof options.onCameraShake === "function" ? options.onCameraShake : null;
  let onCrimeCommittedCb = typeof options.onCrimeCommitted === "function" ? options.onCrimeCommitted : null;
  let onHitMarkerCb = typeof options.onHitMarker === "function" ? options.onHitMarker : null;
  let onWeaponChangeCb = typeof options.onWeaponChange === "function" ? options.onWeaponChange : null;
  let onWeaponFireCb = typeof options.onWeaponFire === "function" ? options.onWeaponFire : null;
  let onExplosionCb = typeof options.onExplosion === "function" ? options.onExplosion : null;
  let onExplosionDamageCb =
    typeof options.onExplosionDamage === "function" ? options.onExplosionDamage : null;

  const group = new THREE.Group();
  group.name = "GTA_WeaponsVfxGroup";
  if (scene) scene.add(group);

  // --------------------------------------------------------------------------
  // ULTRA-LEAN 3-DRAW-CALL INSTANCED VFX SYSTEM (0 IDLE DCs, 0 PER-FRAME GC!)
  // --------------------------------------------------------------------------

  // DC #1: Solid Tracers + RPG-7 3D Rockets + Blinking Sticky C4 Bricks (64 slots)
  const solidGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 6);
  solidGeo.rotateX(Math.PI * 0.5); // Unit prism aligned along +Z
  const solidMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const solidMesh = new THREE.InstancedMesh(solidGeo, solidMat, MAX_SOLID_INSTANCES);
  solidMesh.name = "GTAWeapons_TracersRocketsC4_DC1";
  solidMesh.count = 0;
  solidMesh.visible = false;
  solidMesh.frustumCulled = false;
  solidMesh.castShadow = false;
  solidMesh.receiveShadow = false;
  solidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(solidMesh);

  // DC #2: Additive Muzzle Flashes + Volumetric Plasma Fireballs + Dual Shockwaves + Velocity Spark Streaks (224 slots, 1 DC!)
  const flashTex = createAdditiveFlashDataTexture(64);
  const flashGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const flashParamArr = new Float32Array(MAX_FLASH_INSTANCES * 4); // [kind, age01, seed, heatScale]
  const flashParamAttr = new THREE.InstancedBufferAttribute(flashParamArr, 4);
  flashParamAttr.setUsage(THREE.DynamicDrawUsage);
  flashGeo.setAttribute("aFxParam", flashParamAttr);

  const fxShaderUniforms = {
    uFxTime: { value: 0.0 },
  };

  const flashMat = new THREE.MeshBasicMaterial({
    map: flashTex,
    color: 0xffffff,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  flashMat.customProgramCacheKey = () => "nyc-gta-weapons-fx-v3-plasma-noatan";
  flashMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFxTime = fxShaderUniforms.uFxTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aFxParam;
        varying vec4 vFxParam;
        varying vec2 vFxLocal;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFxParam = aFxParam;
        vFxLocal = position.xy * 2.0;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uFxTime;
        varying vec4 vFxParam;
        varying vec2 vFxLocal;

        float wFxHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float wFxNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wFxHash(i), wFxHash(i + vec2(1.0, 0.0)), u.x),
            mix(wFxHash(i + vec2(0.0, 1.0)), wFxHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float wFxFbm(vec2 p) {
          float v = 0.0;
          float a = 0.54;
          for (int k = 0; k < 3; k++) {
            v += a * wFxNoise(p);
            p = p * 2.13 + vec2(5.7, 11.3);
            a *= 0.48;
          }
          return v;
        }`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float fxKind = vFxParam.x;
        float fxAge = clamp(vFxParam.y, 0.0, 1.0);
        float fxSeed = vFxParam.z;
        float fxHeat = max(0.35, vFxParam.w);

        if (fxKind >= 0.5) {
          vec2 pFx = vFxLocal;
          float r2Fx = dot(pFx, pFx);
          float rFx = sqrt(r2Fx);
          if (fxKind < 1.5) {
            // Kind 1: Volumetric Turbulent Blackbody Plasma Fireball
            if (rFx >= 1.0) discard;
            vec2 dirFx = pFx / max(rFx, 1e-4);
            vec2 billowUv = pFx * (2.3 + fxAge * 0.95) + vec2(sin(fxSeed * 6.283) * 1.4, -uFxTime * 1.75 - fxAge * 1.25);
            float n1 = wFxFbm(billowUv + vec2(fxSeed * 11.0, fxSeed * 7.0));
            float n2 = wFxFbm(billowUv * 2.15 - dirFx * 0.45 + vec2(0.0, -uFxTime * 1.35));
            float turb = n1 * 0.62 + n2 * 0.38;

            float rWarped = rFx + (turb - 0.48) * (0.34 + 0.36 * fxAge);
            float density = smoothstep(1.0, 0.22 + fxAge * 0.46, rWarped) * smoothstep(1.0, 0.72, rFx);
            if (density <= 0.005) discard;

            float core = clamp(1.0 - rWarped * 0.82, 0.0, 1.0);
            float temp = clamp(core * (1.38 - fxAge * 1.02) + (n2 - 0.36) * 0.78, 0.0, 1.55);

            vec3 cSoot = vec3(0.18, 0.04, 0.01);
            vec3 cCrimson = vec3(1.38, 0.20, 0.03);
            vec3 cOrange = vec3(2.48, 0.88, 0.12);
            vec3 cWhite = vec3(3.15, 2.75, 1.65);

            vec3 pCol = mix(cSoot, cCrimson, smoothstep(0.08, 0.38, temp));
            pCol = mix(pCol, cOrange, smoothstep(0.36, 0.74, temp));
            pCol = mix(pCol, cWhite, smoothstep(0.72, 1.18, temp));

            float fade = pow(1.0 - fxAge, 1.28);
            float mask = density * fade * (0.68 + 0.62 * turb);
            diffuseColor.rgb = pCol * mask * fxHeat;
            diffuseColor.a = clamp(mask, 0.0, 1.0);
          } else if (fxKind < 2.5) {
            // Kind 2: High-Velocity Elongated Glowing Spark Streak (white-hot tip + tapered tail)
            float ux = pFx.x;
            float vy = pFx.y;
            float tailGrad = smoothstep(-1.0, 0.72, vy);
            float headHot = exp(-ux * ux * 11.0 - (vy - 0.64) * (vy - 0.64) * 20.0);
            float streak = exp(-ux * ux * (14.0 + 12.0 * (1.0 - tailGrad))) * tailGrad * smoothstep(1.0, 0.72, vy);
            float mask = clamp(streak * 0.90 + headHot * 1.25, 0.0, 1.0);
            if (mask <= 0.004) discard;
            vec3 spCol = mix(vec3(1.0, 0.68, 0.22), vec3(2.55, 2.40, 1.85), clamp(headHot * 0.85, 0.0, 1.0));
            diffuseColor.rgb = spCol * mask * fxHeat;
            diffuseColor.a = mask;
          } else {
            // Kind 3: Dual Expanding Supersonic Shockwave Ring & Ground Pressure Wave
            if (rFx >= 1.0) discard;
            vec2 dirFx = pFx / max(rFx, 1e-4);
            float ringNoise = wFxNoise(dirFx * 3.2 + vec2(fxSeed * 19.0, rFx * 7.0 - fxAge * 5.0));
            float frontD = (rFx - 0.84) * 18.5;
            float sharpFront = exp(-frontD * frontD);
            float innerD = (rFx - 0.70) * 8.5;
            float vaporTrail = exp(-innerD * innerD) * (0.35 + 0.65 * ringNoise) * 0.45;
            float innerGlow = clamp(1.0 - rFx, 0.0, 1.0) * 0.10 * (1.0 - fxAge);
            float mask = clamp((sharpFront * 1.15 + vaporTrail + innerGlow) * smoothstep(1.0, 0.90, rFx), 0.0, 1.0);
            if (mask <= 0.004) discard;
            vec3 ringCol = mix(vec3(1.0, 0.78, 0.42), vec3(2.45, 2.30, 1.90), sharpFront * 0.65);
            diffuseColor.rgb = ringCol * mask * fxHeat;
            diffuseColor.a = mask;
          }
        }`
      );
  };
  const flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, MAX_FLASH_INSTANCES);
  flashMesh.name = "GTAWeapons_FlashesSparks_DC2";
  flashMesh.count = 0;
  flashMesh.visible = false;
  flashMesh.frustumCulled = false;
  flashMesh.castShadow = false;
  flashMesh.receiveShadow = false;
  flashMesh.renderOrder = 8;
  flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(flashMesh);

  // DC #3: Soft RPG Smoke Trail Puffs + Impact Concrete Dust + Pyroclastic Ember-Lit Blast Plumes (224 slots, 1 DC!)
  const smokeTex = createSmokePuffDataTexture(96);
  const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const smokeParamArr = new Float32Array(MAX_SMOKE_INSTANCES * 2); // [alpha, emberHot]
  const smokeParamAttr = new THREE.InstancedBufferAttribute(smokeParamArr, 2);
  smokeParamAttr.setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute("aSmokeParam", smokeParamAttr);

  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  smokeMat.customProgramCacheKey = () => "nyc-gta-weapons-smoke-v2-pyro";
  smokeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aSmokeParam;
        varying vec2 vSmokeParam;
        varying vec2 vSmokeLocal;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSmokeParam = aSmokeParam;
        vSmokeLocal = position.xy * 2.0;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSmokeParam;
        varying vec2 vSmokeLocal;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (vSmokeParam.y > 0.01) {
          float rSm = length(vSmokeLocal);
          float coreFire = exp(-rSm * rSm * 3.1) * diffuseColor.a * vSmokeParam.y;
          vec3 pyroGlow = mix(vec3(1.18, 0.24, 0.02), vec3(2.20, 0.88, 0.16), clamp(coreFire * 1.4, 0.0, 1.0));
          diffuseColor.rgb += pyroGlow * coreFire * 0.95;
        }
        diffuseColor.a *= vSmokeParam.x;`
      );
  };
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE_INSTANCES);
  smokeMesh.name = "GTAWeapons_SmokeDust_DC3";
  smokeMesh.count = 0;
  smokeMesh.visible = false;
  smokeMesh.frustumCulled = false;
  smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false;
  smokeMesh.renderOrder = 7;
  smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(smokeMesh);

  // Single Pooled Transient Explosion Flash PointLight (0 draw calls, castShadow = false -> 0 shadow cost!)
  // Keep `.visible = true` permanently (intensity = 0 when idle) so explosions never change NUM_POINT_LIGHTS and trigger full-scene shader recompiles!
  const blastFlashLight = new THREE.PointLight(0xffaa44, 0.0, 56.0, 1.65);
  blastFlashLight.name = "GTAWeapons_BlastFlashLight";
  blastFlashLight.castShadow = false;
  blastFlashLight.visible = true;
  group.add(blastFlashLight);
  let blastFlashActive = false;
  let blastFlashAge = 1.0;
  let blastFlashDur = 0.28;
  let blastFlashPeak = 0.0;

  function triggerBlastFlash(x, y, z, peakIntensity = 50.0, distance = 56.0, duration = 0.28) {
    const curRemaining =
      blastFlashAge < blastFlashDur
        ? blastFlashPeak * Math.pow(1.0 - blastFlashAge / Math.max(0.02, blastFlashDur), 2.1)
        : 0.0;
    if (peakIntensity < curRemaining * 0.65) return;
    blastFlashLight.position.set(x, y + 1.35, z);
    blastFlashLight.distance = distance;
    blastFlashLight.color.setRGB(1.0, 0.94, 0.78);
    blastFlashLight.intensity = peakIntensity;
    blastFlashActive = true;
    blastFlashPeak = peakIntensity;
    blastFlashDur = Math.max(0.10, duration);
    blastFlashAge = 0.0;
  }

  // Initialize instance color buffers up front so WebGL2 buffer exists from frame 0
  _tmpCol.setRGB(1, 1, 1);
  solidMesh.setColorAt(0, _tmpCol);
  flashMesh.setColorAt(0, _tmpCol);
  smokeMesh.setColorAt(0, _tmpCol);

  // --------------------------------------------------------------------------
  // PRE-ALLOCATED ZERO-GC OBJECT POOLS (TRACERS, ROCKETS, C4, FLASHES, SMOKE)
  // --------------------------------------------------------------------------

  const tracers = new Array(MAX_TRACERS);
  for (let i = 0; i < MAX_TRACERS; i++) {
    tracers[i] = {
      active: false,
      age: 0,
      life: 0.08,
      x: 0,
      y: 0,
      z: 0,
      dx: 0,
      dy: 0,
      dz: 1,
      length: 10,
      thickness: 0.036,
      r: 1.0,
      g: 0.86,
      b: 0.42,
    };
  }
  let tracerCursor = 0;

  const rockets = new Array(MAX_ROCKETS);
  for (let i = 0; i < MAX_ROCKETS; i++) {
    rockets[i] = {
      active: false,
      age: 0,
      maxLife: 5.5,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      dx: 0,
      dy: 0,
      dz: 1,
      smokeTimer: 0,
      radius: WEAPON_SPECS.rpg.radius,
      force: WEAPON_SPECS.rpg.force,
      buildingDamage: WEAPON_SPECS.rpg.buildingDamage,
      damage: WEAPON_SPECS.rpg.damage,
    };
  }

  const c4Charges = new Array(MAX_C4_CHARGES);
  for (let i = 0; i < MAX_C4_CHARGES; i++) {
    c4Charges[i] = {
      active: false,
      stuck: false,
      armedDelay: -1.0, // >= 0 when queued in chain-reaction detonation!
      age: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      bin: -1,
      vehicleId: -1,
    };
  }

  const flashes = new Array(MAX_FLASH_INSTANCES);
  for (let i = 0; i < MAX_FLASH_INSTANCES; i++) {
    flashes[i] = {
      active: false,
      kind: 0, // 0=starburst muzzle/exhaust, 1=volumetric plasma fireball, 2=velocity spark streak, 3=shockwave ring
      age: 0,
      life: 0.1,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      groundY: -100,
      gravity: 0,
      drag: 0,
      sizeStart: 0.5,
      sizeEnd: 1.0,
      stretch: 1.0, // > 1 stretches along velocity for hot sparks!
      seed: 0.5,
      heat: 1.0,
      r: 1.0,
      g: 0.85,
      b: 0.4,
    };
  }
  let flashCursor = 0;

  const smokes = new Array(MAX_SMOKE_INSTANCES);
  for (let i = 0; i < MAX_SMOKE_INSTANCES; i++) {
    smokes[i] = {
      active: false,
      age: 0,
      life: 1.2,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      sizeStart: 0.4,
      sizeEnd: 2.4,
      spin: 0,
      rot: 0,
      peakAlpha: 0.78,
      emberHot: 0.0,
      r: 0.9,
      g: 0.9,
      b: 0.88,
    };
  }
  let smokeCursor = 0;

  // Deterministic fast PRNG (zero Math.random GC / reproducible tests!)
  let prngState = 0x9e3779b9;
  function rand01() {
    prngState = (prngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(prngState ^ (prngState >>> 15), 1 | prngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Weapon upgrade state (Mk.II 武器精通: +45% damage, +28% RPG/C4 blast punch, +60% max ammo reserve caps!)
  const weaponUpgrades = {
    mk2: false,
  };

  function getEffectiveDamageMult() {
    return weaponUpgrades.mk2 ? 1.45 : 1.0;
  }
  function getEffectiveBlastMult() {
    return weaponUpgrades.mk2 ? 1.28 : 1.0;
  }
  function getEffectiveMagSize(sp) {
    if (!sp || sp.infinite) return 0;
    // Sticky C4 stores all charges directly in magSize (reserveMax = 0) -> scale C4 cap +60% too!
    if (sp.id === "c4" && weaponUpgrades.mk2) return Math.round(sp.magSize * 1.6);
    return sp.magSize;
  }
  function getEffectiveReserveMax(sp) {
    if (!sp || sp.infinite || sp.reserveMax <= 0) return 0;
    return weaponUpgrades.mk2 ? Math.round(sp.reserveMax * 1.6) : sp.reserveMax;
  }

  // Weapon ammo & per-weapon cooldown state (fixed zero-GC typed array!)
  const ammoState = {};
  const weaponCooldowns = new Float32Array(WEAPON_ORDER.length);
  for (let i = 0; i < WEAPON_ORDER.length; i++) {
    const id = WEAPON_ORDER[i];
    const sp = WEAPON_SPECS[id];
    ammoState[id] = {
      mag: sp.magSize,
      reserve: sp.reserveMax,
    };
  }

  let currentWeaponId = "pistol";
  let reloadTimer = 0.0;
  let reloadDuration = 0.0;
  let localElapsed = 0.0;
  let lastExplosionCrimeSec = -10.0;
  let isWarmupActive = false;

  // Lifetime stats
  let totalShotsFired = 0;
  let totalHits = 0;
  let totalExplosions = 0;
  let activeSolidCount = 0;
  let activeFlashCount = 0;
  let activeSmokeCount = 0;

  // Pre-allocated hit-test & state scratch objects (0 GC!)
  const _hitOut = {
    hit: false,
    dist: Infinity,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    kind: "none",
    bin: null,
    pedIdx: -1,
    hitZone: "torso",
    vehicleId: -1,
  };
  const _subHitPos = new THREE.Vector3();
  const _subHitNorm = new THREE.Vector3();
  const _rayOrigin = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const _htOrigin = new THREE.Vector3();
  const _htDir = new THREE.Vector3();
  const _pelletDir = new THREE.Vector3();
  const _muzzleOrigin = new THREE.Vector3();
  const _stepOrigin = new THREE.Vector3();
  const _cbHitPt = new THREE.Vector3();
  const _cbHitNorm = new THREE.Vector3();
  const _shotgunGroups = [
    { bin: null, hits: 0, pos: new THREE.Vector3(), norm: new THREE.Vector3() },
    { bin: null, hits: 0, pos: new THREE.Vector3(), norm: new THREE.Vector3() },
  ];
  const _worldSphereTmp = new THREE.Sphere();
  const _meshRayHits = [];
  const _bldgRayOut = {
    hit: false,
    dist: Infinity,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    bin: 0,
    isHero: false,
  };
  let heroSphereCache = null;
  let heroSphereCacheGroup = null;
  let heroSphereCacheChildLen = -1;
  let chunkSphereCache = null;
  let chunkSphereCacheRef = null;
  let chunkSphereCacheLen = -1;
  const _explosionPos = { x: 0, y: 0, z: 0 };
  const _explosionEvt = {
    x: 0,
    y: 0,
    z: 0,
    pos: _explosionPos,
    radius: 0,
    force: 0,
    damage: 0,
    weaponId: "",
    weaponType: "",
    buildingHit: false,
  };

  const _weaponStateOut = {
    id: currentWeaponId,
    index: WEAPON_SPECS[currentWeaponId].index,
    hotkey: WEAPON_SPECS[currentWeaponId].hotkey,
    name: WEAPON_SPECS[currentWeaponId].name,
    nameEn: WEAPON_SPECS[currentWeaponId].nameEn,
    icon: WEAPON_SPECS[currentWeaponId].icon,
    ammo: ammoState[currentWeaponId].mag,
    magSize: WEAPON_SPECS[currentWeaponId].magSize,
    reserve: ammoState[currentWeaponId].reserve,
    reserveMax: WEAPON_SPECS[currentWeaponId].reserveMax,
    mk2: false,
    infinite: WEAPON_SPECS[currentWeaponId].infinite,
    automatic: WEAPON_SPECS[currentWeaponId].automatic,
    reloading: false,
    reloadProgress: 0,
    cooldown: 0,
    plantedC4Count: 0,
    activeRockets: 0,
  };

  // ==========================================================================
  // VFX SPAWNERS (RING-BUFFERED, ZERO GC!)
  // ==========================================================================

  function spawnTracer(ax, ay, az, bx, by, bz, r = 1.0, g = 0.88, b = 0.45, thickness = 0.036, life = 0.075) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.25) return;
    const t = tracers[tracerCursor];
    tracerCursor = (tracerCursor + 1) % MAX_TRACERS;
    const segLen = Math.min(dist, 28.0);
    // Position streak cleanly between muzzle and impact point
    const midFrac = dist > 28.0 ? 0.55 : 0.5;
    t.active = true;
    t.age = 0;
    t.life = life;
    t.x = ax + dx * midFrac;
    t.y = ay + dy * midFrac;
    t.z = az + dz * midFrac;
    t.dx = dx / dist;
    t.dy = dy / dist;
    t.dz = dz / dist;
    t.length = segLen;
    t.thickness = thickness;
    t.r = r;
    t.g = g;
    t.b = b;
  }

  function spawnFlash(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    sizeStart,
    sizeEnd,
    life,
    r,
    g,
    b,
    gravity = 0,
    drag = 1.5,
    stretch = 1.0,
    kind = 0,
    nx = 0,
    ny = 1,
    nz = 0,
    groundY = -100,
    heat = 1.0
  ) {
    const f = flashes[flashCursor];
    flashCursor = (flashCursor + 1) % MAX_FLASH_INSTANCES;
    f.active = true;
    f.kind = kind;
    f.age = 0;
    f.life = Math.max(0.02, life);
    f.x = x;
    f.y = y;
    f.z = z;
    f.vx = vx;
    f.vy = vy;
    f.vz = vz;
    f.nx = nx;
    f.ny = ny;
    f.nz = nz;
    f.groundY = groundY;
    f.sizeStart = sizeStart;
    f.sizeEnd = sizeEnd;
    f.r = r;
    f.g = g;
    f.b = b;
    f.gravity = gravity;
    f.drag = drag;
    f.stretch = stretch;
    f.seed = rand01();
    f.heat = heat;
  }

  function spawnSmoke(x, y, z, vx, vy, vz, sizeStart, sizeEnd, life, r, g, b, peakAlpha = 0.78, emberHot = 0.0) {
    const s = smokes[smokeCursor];
    smokeCursor = (smokeCursor + 1) % MAX_SMOKE_INSTANCES;
    s.active = true;
    s.age = 0;
    s.life = Math.max(0.15, life);
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.sizeStart = sizeStart;
    s.sizeEnd = sizeEnd;
    s.rot = rand01() * Math.PI * 2.0;
    s.spin = (rand01() - 0.5) * 2.4;
    s.peakAlpha = peakAlpha;
    s.emberHot = emberHot;
    s.r = r;
    s.g = g;
    s.b = b;
  }

  function spawnMuzzleFlash(mx, my, mz, dx, dy, dz, scale = 1.0) {
    spawnFlash(
      mx + dx * 0.10,
      my + dy * 0.10,
      mz + dz * 0.10,
      dx * 1.2,
      dy * 1.2,
      dz * 1.2,
      0.34 * scale,
      0.62 * scale,
      0.048,
      1.0,
      0.86,
      0.48,
      0,
      0,
      1.0
    );
    // Tiny gunsmoke wisp from barrel
    spawnSmoke(
      mx + dx * 0.18,
      my + dy * 0.18,
      mz + dz * 0.18,
      dx * 1.8 + (rand01() - 0.5) * 0.6,
      0.7 + rand01() * 0.5,
      dz * 1.8 + (rand01() - 0.5) * 0.6,
      0.16 * scale,
      0.72 * scale,
      0.55,
      0.86,
      0.86,
      0.84
    );
  }

  function spawnBulletImpactVfx(px, py, pz, nx, ny, nz, isMetal = false, countScale = 1.0) {
    const groundSurf = sampleSurfaceHeight(px, pz, py);
    const groundY = groundSurf !== null ? groundSurf : py - 10.0;
    const sparkCount = Math.max(2, Math.round((isMetal ? 9 : 5) * countScale));
    for (let i = 0; i < sparkCount; i++) {
      const spd = (isMetal ? 9.5 : 6.0) + rand01() * 8.5;
      const sx = nx * 0.65 + (rand01() - 0.5) * 1.15;
      const sy = ny * 0.65 + rand01() * 0.85;
      const sz = nz * 0.65 + (rand01() - 0.5) * 1.15;
      spawnFlash(
        px + nx * 0.06,
        py + ny * 0.06,
        pz + nz * 0.06,
        sx * spd,
        sy * spd,
        sz * spd,
        0.13,
        0.05,
        0.20 + rand01() * 0.18,
        1.0,
        isMetal ? 0.86 : 0.74,
        isMetal ? 0.40 : 0.28,
        16.0,
        2.0,
        4.2,
        2,
        0,
        1,
        0,
        groundY,
        1.35
      );
    }
    const dustCount = Math.max(1, Math.round(2 * countScale));
    for (let i = 0; i < dustCount; i++) {
      spawnSmoke(
        px + nx * 0.12,
        py + ny * 0.12,
        pz + nz * 0.12,
        nx * (1.2 + rand01() * 1.8) + (rand01() - 0.5) * 1.4,
        0.8 + rand01() * 1.5,
        nz * (1.2 + rand01() * 1.8) + (rand01() - 0.5) * 1.4,
        0.38,
        1.75 + rand01() * 0.9,
        0.75 + rand01() * 0.55,
        0.74,
        0.71,
        0.67,
        0.66,
        0.0
      );
    }
  }

  function spawnMassiveExplosionVfx(px, py, pz, radius, nx = 0, ny = 1, nz = 0) {
    const sc = clamp(radius / 9.2, 0.72, 1.65);
    const surfY = sampleSurfaceHeight(px, pz, py);
    const groundY = surfY !== null ? surfY : Math.max(0.0, py - 1.5);

    // 0) Pooled Transient Local Warm Explosion Light Flash (0.28s rapid decay, castShadow = false -> 0 shadow cost!)
    triggerBlastFlash(px + nx * 0.8, Math.max(py, groundY + 1.0), pz + nz * 0.8, 54.0 * sc, 54.0 * sc, 0.28);

    // 1) Volumetric Turbulent Blackbody Plasma Fireball (white-yellow core -> fierce orange -> crimson -> soot dissolve!)
    spawnFlash(
      px + nx * 0.4,
      py + 0.65,
      pz + nz * 0.4,
      nx * 1.8,
      2.4,
      nz * 1.8,
      3.0 * sc,
      12.8 * sc,
      0.42,
      1.0,
      0.96,
      0.82,
      -2.2,
      2.2,
      1.0,
      1,
      nx,
      ny,
      nz,
      groundY,
      1.45
    );
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2.0 + rand01() * 0.45;
      const dist = (0.7 + rand01() * 2.3) * sc;
      spawnFlash(
        px + Math.cos(ang) * dist + nx * 0.45,
        py + 0.55 + rand01() * 2.5 * sc,
        pz + Math.sin(ang) * dist + nz * 0.45,
        Math.cos(ang) * (3.8 + rand01() * 3.4) * sc + nx * 2.2,
        3.2 + rand01() * 5.2,
        Math.sin(ang) * (3.8 + rand01() * 3.4) * sc + nz * 2.2,
        2.2 * sc,
        9.8 * sc,
        0.48 + rand01() * 0.34,
        1.0,
        0.65 + rand01() * 0.25,
        0.18,
        -1.9,
        2.4,
        1.0,
        1,
        nx,
        ny,
        nz,
        groundY,
        1.25
      );
    }

    // 2) Dual Expanding Supersonic Shockwave Rings (Impact-Normal Blast Ring + Street-Level Ground Dust Wave!)
    const ringMax = Math.max(14.5, radius * 2.45);
    spawnFlash(
      px + nx * 0.55,
      py + ny * 0.35,
      pz + nz * 0.55,
      0,
      0,
      0,
      2.0 * sc,
      ringMax,
      0.29,
      1.0,
      0.88,
      0.56,
      0,
      0,
      1.0,
      3,
      nx,
      ny,
      nz,
      groundY,
      1.55
    );
    spawnFlash(
      px,
      Math.min(py, groundY + 2.2) + 0.32,
      pz,
      0,
      0.25,
      0,
      2.6 * sc,
      ringMax * 1.28,
      0.48,
      1.0,
      0.70,
      0.28,
      0,
      0,
      1.0,
      3,
      0,
      1,
      0,
      groundY,
      1.25
    );

    // 3) High-Velocity Curved Velocity-Aligned Glowing Spark Trails (arcing + asphalt skitter bounce!)
    for (let i = 0; i < 36; i++) {
      const th = rand01() * Math.PI * 2.0;
      const el = 0.20 + rand01() * 1.02;
      const spd = (16.0 + rand01() * 26.0) * sc;
      spawnFlash(
        px + (rand01() - 0.5) * 1.2 * sc,
        py + 0.65 + rand01() * 0.9,
        pz + (rand01() - 0.5) * 1.2 * sc,
        Math.cos(th) * Math.cos(el) * spd + nx * 4.5,
        Math.sin(el) * spd,
        Math.sin(th) * Math.cos(el) * spd + nz * 4.5,
        0.22 * sc,
        0.09,
        0.46 + rand01() * 0.52,
        1.0,
        0.74 + rand01() * 0.24,
        0.24,
        16.5,
        1.15,
        6.2,
        2,
        0,
        1,
        0,
        groundY,
        1.75
      );
    }

    // 4) Towering Multi-Scale Rolling Pyroclastic Smoke & Warm Sunlit Street Dust Plumes
    for (let i = 0; i < 24; i++) {
      const th = rand01() * Math.PI * 2.0;
      const rad = rand01() * 3.4 * sc;
      const isPyroSoot = i < 12;
      const shade = isPyroSoot ? 0.18 + rand01() * 0.16 : 0.44 + rand01() * 0.30;
      spawnSmoke(
        px + Math.cos(th) * rad,
        Math.max(groundY + 0.6, py + 0.4 + rand01() * 2.4 * sc),
        pz + Math.sin(th) * rad,
        Math.cos(th) * (3.2 + rand01() * 6.5) * sc,
        3.2 + rand01() * 7.2 * sc,
        Math.sin(th) * (3.2 + rand01() * 6.5) * sc,
        2.2 * sc,
        10.5 * sc,
        2.1 + rand01() * 1.8,
        shade * 1.05,
        shade * 0.99,
        shade * 0.94,
        isPyroSoot ? 0.86 : 0.68,
        isPyroSoot ? 0.92 : 0.22
      );
    }
  }

  // ==========================================================================
  // UNIFIED WORLD HIT-TEST PIPELINE (ZERO CIRCULAR DEPS!)
  // ==========================================================================

  function sampleSurfaceHeight(x, z, yHint) {
    if (!sampleSurfaceCb) return null;
    const res = sampleSurfaceCb(x, z, yHint);
    if (typeof res === "number" && Number.isFinite(res)) return res;
    if (res && typeof res === "object") {
      if (Number.isFinite(res.y)) return res.y;
      if (Number.isFinite(res.surfaceY)) return res.surfaceY;
      if (Number.isFinite(res.groundY)) return res.groundY;
    }
    return null;
  }

  function buildMeshSphereCache(rootOrList, isList) {
    const entries = [];
    const visit = (obj) => {
      if (!obj) return;
      if (obj.isMesh && obj.geometry) {
        if (!obj.geometry.boundingSphere) {
          obj.geometry.computeBoundingSphere();
        }
        const bs = obj.geometry.boundingSphere;
        if (bs && Number.isFinite(bs.radius) && bs.radius > 0) {
          obj.updateWorldMatrix(true, false);
          _worldSphereTmp.copy(bs).applyMatrix4(obj.matrixWorld);
          if (
            Number.isFinite(_worldSphereTmp.center.x) &&
            Number.isFinite(_worldSphereTmp.center.y) &&
            Number.isFinite(_worldSphereTmp.center.z) &&
            Number.isFinite(_worldSphereTmp.radius) &&
            _worldSphereTmp.radius > 0
          ) {
            let bin = obj.userData?.heroBin ?? obj.userData?.bin ?? null;
            if (bin == null) {
              let p = obj.parent;
              while (p) {
                if (p.userData?.heroBin != null) {
                  bin = p.userData.heroBin;
                  break;
                }
                if (p.userData?.bin != null) {
                  bin = p.userData.bin;
                  break;
                }
                p = p.parent;
              }
            }
            entries.push({
              mesh: obj,
              cx: _worldSphereTmp.center.x,
              cy: _worldSphereTmp.center.y,
              cz: _worldSphereTmp.center.z,
              r: _worldSphereTmp.radius,
              rSq: _worldSphereTmp.radius * _worldSphereTmp.radius,
              bin,
            });
          }
        }
      }
      if (!isList && obj.children && obj.children.length > 0) {
        for (let i = 0; i < obj.children.length; i++) visit(obj.children[i]);
      }
    };
    if (isList) {
      for (let i = 0; i < rootOrList.length; i++) visit(rootOrList[i]);
    } else if (rootOrList) {
      rootOrList.updateWorldMatrix(true, true);
      visit(rootOrList);
    }
    return entries;
  }

  function getHeroSphereCache() {
    if (!heroGroup) return null;
    const childLen = heroGroup.children ? heroGroup.children.length : 0;
    if (heroSphereCache && heroSphereCacheGroup === heroGroup && heroSphereCacheChildLen === childLen) {
      return heroSphereCache;
    }
    heroSphereCacheGroup = heroGroup;
    heroSphereCacheChildLen = childLen;
    heroSphereCache = buildMeshSphereCache(heroGroup, false);
    return heroSphereCache;
  }

  function getChunkSphereCache() {
    if (!buildingChunkMeshes || buildingChunkMeshes.length === 0) return null;
    const len = buildingChunkMeshes.length;
    if (chunkSphereCache && chunkSphereCacheRef === buildingChunkMeshes && chunkSphereCacheLen === len) {
      return chunkSphereCache;
    }
    chunkSphereCacheRef = buildingChunkMeshes;
    chunkSphereCacheLen = len;
    chunkSphereCache = buildMeshSphereCache(buildingChunkMeshes, true);
    return chunkSphereCache;
  }

  function isObjectVisibleInHierarchy(obj, stopAt) {
    let cur = obj;
    while (cur && cur !== stopAt) {
      if (cur.visible === false) return false;
      cur = cur.parent;
    }
    return true;
  }

  /**
   * Exact finite ray-segment [0, maxDist] vs world bounding-sphere test (0 GC!).
   * Rejects spheres strictly behind origin OR strictly beyond maxDist before touching Raycaster.
   */
  function raySegmentIntersectsSphere(ox, oy, oz, dx, dy, dz, maxDist, cx, cy, cz, r, rSq) {
    const vx = cx - ox;
    const vy = cy - oy;
    const vz = cz - oz;
    const proj = vx * dx + vy * dy + vz * dz;
    if (proj < -r || proj > maxDist + r) return false;
    const t = proj <= 0.0 ? 0.0 : proj >= maxDist ? maxDist : proj;
    const ex = vx - dx * t;
    const ey = vy - dy * t;
    const ez = vz - dz * t;
    return ex * ex + ey * ey + ez * ez <= rSq;
  }

  /**
   * Skips ONLY fully base-collapsed buildings (`baseIntact === false` in `isPointInCollapsedFootprint`),
   * plus legacy breach/voxel checks. Standing lower stumps (`state === "section_collapsed"`, `baseIntact === true`)
   * return `false` from `isPointInCollapsedFootprint` and remain 100% solid and hittable.
   * For exact-OBB hits (`exactObb && normal`), nudges 0.05m inward along `-normal` with `pad = 0.0` so
   * an intact wall or standing lower stump sharing a 0.0m Manhattan party wall with a collapsed neighbor
   * is never falsely skipped by mesh tolerance padding.
   */
  function shouldSkipStaticBuildingHit(point, normal = null, exactObb = false) {
    if (!buildingDestruction || !point) return false;
    if (
      typeof buildingDestruction.isPointInBreachHole === "function" &&
      buildingDestruction.isPointInBreachHole(point)
    ) {
      return true;
    }
    if (typeof buildingDestruction.isPointInCollapsedFootprint === "function") {
      if (exactObb && normal) {
        const ix = point.x - normal.x * 0.05;
        const iz = point.z - normal.z * 0.05;
        if (buildingDestruction.isPointInCollapsedFootprint(ix, iz, 0.0)) {
          return true;
        }
      } else if (buildingDestruction.isPointInCollapsedFootprint(point.x, point.z, 0.35)) {
        return true;
      }
    }
    if (
      typeof buildingDestruction.isPointInVoxelizedFootprint === "function" &&
      buildingDestruction.isPointInVoxelizedFootprint(point.x, point.z, exactObb ? 0.0 : 0.35)
    ) {
      return true;
    }
    return false;
  }

  function hitTestWorld(origin, dir, maxDist, out = _hitOut) {
    out.hit = false;
    out.dist = 0;
    out.point.set(0, 0, 0);
    out.normal.set(0, 1, 0);
    out.kind = "none";
    out.bin = null;
    out.pedIdx = -1;
    out.hitZone = "torso";
    out.vehicleId = -1;

    if (!Number.isFinite(maxDist) || maxDist <= 0) {
      return out;
    }
    if (!parseVec3(origin, _htOrigin) || !parseVec3(dir, _htDir)) {
      return out;
    }
    const dirLenSq = _htDir.lengthSq();
    if (!Number.isFinite(dirLenSq) || dirLenSq < 1e-12) {
      return out;
    }
    if (Math.abs(dirLenSq - 1.0) > 1e-5) {
      _htDir.multiplyScalar(1.0 / Math.sqrt(dirLenSq));
    }
    out.dist = maxDist;

    // 1) If main.js provided a unified hitTestWorld callback, query it first (skipping base-collapsed footprints!)
    if (hitTestWorldCb) {
      let offsetDist = 0.0;
      for (let pass = 0; pass < 8; pass++) {
        const remDist = maxDist - offsetDist;
        if (remDist <= 0.05) break;
        _stepOrigin.copy(_htOrigin).addScaledVector(_htDir, offsetDist);
        const res = hitTestWorldCb(_stepOrigin, _htDir, remDist);
        if (!res || !res.hit || !Number.isFinite(res.dist) || res.dist < 0 || res.dist > remDist) {
          break;
        }
        if (res.point) parseVec3(res.point, _cbHitPt);
        else _cbHitPt.copy(_stepOrigin).addScaledVector(_htDir, res.dist);
        const hasNorm = Boolean(res.normal && parseVec3(res.normal, _cbHitNorm, 0, 1, 0));
        const kind = res.kind || (res.pedIdx >= 0 ? "ped" : res.vehicleId >= 0 ? "vehicle" : "building");
        if (kind === "building" && shouldSkipStaticBuildingHit(_cbHitPt, hasNorm ? _cbHitNorm : null, res.bin != null)) {
          offsetDist += res.dist + 0.12;
          continue;
        }
        out.hit = true;
        out.dist = offsetDist + res.dist;
        out.point.copy(_cbHitPt);
        if (hasNorm) out.normal.copy(_cbHitNorm);
        else out.normal.copy(_htDir).negate();
        out.kind = kind;
        out.bin = res.bin ?? null;
        out.pedIdx = Number.isFinite(res.pedIdx) ? res.pedIdx : -1;
        out.hitZone = res.hitZone || "torso";
        out.vehicleId = Number.isFinite(res.vehicleId) ? res.vehicleId : -1;
        return out;
      }
      return out;
    }

    // 2) Built-in composed hit-testing across all injected NYC world systems (picks strictly closest!)
    let bestDist = maxDist;

    // 2a) Legacy Live 3D Voxelized Buildings (`buildingDestruction.raycastVoxelBuildings`, if active)
    if (buildingDestruction && typeof buildingDestruction.raycastVoxelBuildings === "function") {
      const vr = buildingDestruction.raycastVoxelBuildings(_htOrigin, _htDir, bestDist);
      if (vr && vr.hit && Number.isFinite(vr.dist) && vr.dist < bestDist) {
        bestDist = vr.dist;
        out.hit = true;
        out.dist = vr.dist;
        if (vr.point) parseVec3(vr.point, out.point);
        else out.point.copy(_htOrigin).addScaledVector(_htDir, vr.dist);
        if (vr.normal) parseVec3(vr.normal, out.normal, 0, 1, 0);
        else out.normal.copy(_htDir).negate();
        out.kind = "voxel";
        out.bin = vr.bin ?? null;
        out.pedIdx = -1;
        out.vehicleId = -1;
      }
    }

    // 2b) Static Buildings & Hero Landmarks (live `currentTopY` clipping + base-collapsed filtering!)
    if (raycastStaticBuildingsCb) {
      let offsetDist = 0.0;
      for (let pass = 0; pass < 8; pass++) {
        const remDist = bestDist - offsetDist;
        if (remDist <= 0.05) break;
        _stepOrigin.copy(_htOrigin).addScaledVector(_htDir, offsetDist);
        const br = raycastStaticBuildingsCb(_stepOrigin, _htDir, remDist);
        if (!br || !br.hit || !Number.isFinite(br.dist) || br.dist < 0 || br.dist >= remDist) {
          break;
        }
        if (br.point) parseVec3(br.point, _cbHitPt);
        else _cbHitPt.copy(_stepOrigin).addScaledVector(_htDir, br.dist);
        const hasNorm = Boolean(br.normal && parseVec3(br.normal, _cbHitNorm, 0, 1, 0));
        const kind = br.kind || "building";
        if (kind === "building" && shouldSkipStaticBuildingHit(_cbHitPt, hasNorm ? _cbHitNorm : null, br.bin != null)) {
          offsetDist += br.dist + 0.12;
          continue;
        }
        const totalDist = offsetDist + br.dist;
        if (totalDist < bestDist) {
          bestDist = totalDist;
          out.hit = true;
          out.dist = totalDist;
          out.point.copy(_cbHitPt);
          if (hasNorm) out.normal.copy(_cbHitNorm);
          else out.normal.copy(_htDir).negate();
          out.kind = kind;
          out.bin = br.bin ?? null;
          out.pedIdx = -1;
          out.vehicleId = -1;
        }
        break;
      }
    } else {
      // FAST PATH (< 0.05ms): 2D spatial-grid DDA + exact 3D Ray-vs-OBB via buildingDestruction.raycastBuildings
      // automatically clips each building's hit height to live `currentTopY` (shots above sheared `fractureY`
      // fly cleanly over the standing lower stump to strike buildings behind, while shots into `[baseY..fractureY]`
      // strike the standing lower stump directly — 0 brute-force buildingChunkMeshes raycasts!).
      if (buildingDestruction && typeof buildingDestruction.raycastBuildings === "function") {
        let offsetDist = 0.0;
        for (let pass = 0; pass < 8; pass++) {
          const remDist = bestDist - offsetDist;
          if (remDist <= 0.05) break;
          _stepOrigin.copy(_htOrigin).addScaledVector(_htDir, offsetDist);
          _bldgRayOut.hit = false;
          _bldgRayOut.dist = Infinity;
          const br = buildingDestruction.raycastBuildings(_stepOrigin, _htDir, remDist, _bldgRayOut);
          if (!br || !br.hit || !Number.isFinite(br.dist) || br.dist < 0 || br.dist >= remDist) {
            break;
          }
          if (br.point) parseVec3(br.point, _cbHitPt);
          else _cbHitPt.copy(_stepOrigin).addScaledVector(_htDir, br.dist);
          const hasNorm = Boolean(br.normal && parseVec3(br.normal, _cbHitNorm, 0, 1, 0));
          const isHeroHit = Boolean(br.isHero);
          if (!isHeroHit && shouldSkipStaticBuildingHit(_cbHitPt, hasNorm ? _cbHitNorm : null, true)) {
            offsetDist += br.dist + 0.12;
            continue;
          }
          const totalDist = offsetDist + br.dist;
          if (totalDist < bestDist) {
            bestDist = totalDist;
            out.hit = true;
            out.dist = totalDist;
            out.point.copy(_cbHitPt);
            if (hasNorm) out.normal.copy(_cbHitNorm);
            else out.normal.copy(_htDir).negate();
            out.kind = isHeroHit ? "hero" : "building";
            out.bin = br.bin ?? null;
            out.pedIdx = -1;
            out.vehicleId = -1;
          }
          break;
        }
      } else if (buildingChunkMeshes && buildingChunkMeshes.length > 0) {
        // Legacy fallback ONLY when buildingDestruction.raycastBuildings is unavailable:
        // finite ray-segment [0, bestDist] bounding-sphere culled chunk raycast!
        const chunkEntries = getChunkSphereCache();
        if (chunkEntries && chunkEntries.length > 0) {
          _raycaster.set(_htOrigin, _htDir);
          _raycaster.near = 0.05;
          for (let ci = 0; ci < chunkEntries.length; ci++) {
            const ce = chunkEntries[ci];
            if (!ce.mesh.visible) continue;
            if (
              !raySegmentIntersectsSphere(
                _htOrigin.x,
                _htOrigin.y,
                _htOrigin.z,
                _htDir.x,
                _htDir.y,
                _htDir.z,
                bestDist,
                ce.cx,
                ce.cy,
                ce.cz,
                ce.r,
                ce.rSq
              )
            ) {
              continue;
            }
            _raycaster.far = bestDist;
            _meshRayHits.length = 0;
            _raycaster.intersectObject(ce.mesh, false, _meshRayHits);
            for (let hi = 0; hi < _meshRayHits.length; hi++) {
              const h = _meshRayHits[hi];
              if (h.distance >= bestDist) break;
              if (shouldSkipStaticBuildingHit(h.point)) continue;
              bestDist = h.distance;
              out.hit = true;
              out.dist = h.distance;
              out.point.copy(h.point);
              if (h.face && h.face.normal) out.normal.copy(h.face.normal);
              else out.normal.copy(_htDir).negate();
              out.kind = "building";
              out.bin = ce.bin ?? null;
              out.pedIdx = -1;
              out.vehicleId = -1;
              break;
            }
          }
        }
      }

      // Hero Landmarks: finite ray-segment [0, bestDist] vs cached world bounding-sphere cull!
      // Tests 0 hero meshes on short RPG flight steps (1.65m) or shots not crossing any hero sphere.
      if (heroGroup && heroGroup.visible !== false) {
        const heroEntries = getHeroSphereCache();
        if (heroEntries && heroEntries.length > 0) {
          _raycaster.set(_htOrigin, _htDir);
          _raycaster.near = 0.05;
          for (let i = 0; i < heroEntries.length; i++) {
            const he = heroEntries[i];
            if (!isObjectVisibleInHierarchy(he.mesh, heroGroup)) continue;
            if (
              !raySegmentIntersectsSphere(
                _htOrigin.x,
                _htOrigin.y,
                _htOrigin.z,
                _htDir.x,
                _htDir.y,
                _htDir.z,
                bestDist,
                he.cx,
                he.cy,
                he.cz,
                he.r,
                he.rSq
              )
            ) {
              continue;
            }
            _raycaster.far = bestDist;
            _meshRayHits.length = 0;
            _raycaster.intersectObject(he.mesh, false, _meshRayHits);
            for (let hi = 0; hi < _meshRayHits.length; hi++) {
              const h = _meshRayHits[hi];
              if (h.distance >= bestDist) break;
              if (shouldSkipStaticBuildingHit(h.point)) continue;
              bestDist = h.distance;
              out.hit = true;
              out.dist = h.distance;
              out.point.copy(h.point);
              if (h.face && h.face.normal) out.normal.copy(h.face.normal);
              else out.normal.copy(_htDir).negate();
              out.kind = "hero";
              out.bin = he.bin ?? null;
              out.pedIdx = -1;
              out.vehicleId = -1;
              break;
            }
          }
        }
      }
    }

    // 2c-z) Crisis Zombies (`zombieHorde.raycastZombies`)
    if (zombieHorde && typeof zombieHorde.raycastZombies === "function") {
      const zr = zombieHorde.raycastZombies(_htOrigin, _htDir, bestDist);
      if (zr && zr.hit && Number.isFinite(zr.dist) && zr.dist < bestDist) {
        bestDist = zr.dist;
        out.hit = true;
        out.dist = zr.dist;
        if (zr.point) parseVec3(zr.point, out.point);
        else out.point.copy(_htOrigin).addScaledVector(_htDir, zr.dist);
        out.normal.copy(_htDir).negate();
        out.kind = "zombie";
        out.zombieIdx = Number.isFinite(zr.idx) ? zr.idx : -1;
        out.hitZone = zr.headshot ? "head" : "torso";
        out.pedIdx = -1;
        out.bin = null;
        out.vehicleId = -1;
      }
    }

    // 2c) Pedestrians (`pedSystem.hitTestRay`)
    if (pedSystem && typeof pedSystem.hitTestRay === "function") {
      const pr = pedSystem.hitTestRay(_htOrigin, _htDir, bestDist);
      if (pr && pr.hit && Number.isFinite(pr.dist) && pr.dist < bestDist) {
        bestDist = pr.dist;
        out.hit = true;
        out.dist = pr.dist;
        if (pr.point) parseVec3(pr.point, out.point);
        else out.point.copy(_htOrigin).addScaledVector(_htDir, pr.dist);
        out.normal.copy(_htDir).negate();
        out.kind = "ped";
        out.pedIdx = Number.isFinite(pr.pedIdx) ? pr.pedIdx : -1;
        out.hitZone = pr.hitZone || "torso";
        out.bin = null;
        out.vehicleId = -1;
      }
    }

    // 2d) AI Traffic Vehicles (`natureSystem.hitTestVehicleRay`)
    if (natureSystem && typeof natureSystem.hitTestVehicleRay === "function") {
      const tr = natureSystem.hitTestVehicleRay(_htOrigin, _htDir, bestDist);
      if (tr && tr.hit && Number.isFinite(tr.dist) && tr.dist < bestDist) {
        bestDist = tr.dist;
        out.hit = true;
        out.dist = tr.dist;
        if (tr.point) parseVec3(tr.point, out.point);
        else out.point.copy(_htOrigin).addScaledVector(_htDir, tr.dist);
        out.normal.copy(_htDir).negate();
        out.kind = "vehicle";
        out.vehicleId = Number.isFinite(tr.id) ? tr.id : Number.isFinite(tr.vehicleId) ? tr.vehicleId : -1;
        out.pedIdx = -1;
        out.bin = null;
      }
    }

    // 2e) Ground / Road / Elevated Deck / Rubble Surface intersection via fast ray march
    if (sampleSurfaceCb && _htDir.y < 0.15) {
      const stepDist = Math.min(4.0, Math.max(0.5, bestDist / 24.0));
      let prevT = 0.0;
      let prevClear = _htOrigin.y - (sampleSurfaceHeight(_htOrigin.x, _htOrigin.z, _htOrigin.y) ?? 0.0);
      for (let t = stepDist; t <= bestDist; t += stepDist) {
        const sx = _htOrigin.x + _htDir.x * t;
        const sy = _htOrigin.y + _htDir.y * t;
        const sz = _htOrigin.z + _htDir.z * t;
        const gy = sampleSurfaceHeight(sx, sz, sy);
        if (gy === null) continue;
        const clear = sy - gy;
        if (clear <= 0.0 && prevClear >= -0.05) {
          const frac = prevClear / Math.max(1e-4, prevClear - clear);
          const hitT = prevT + (t - prevT) * clamp01(frac);
          if (hitT < bestDist) {
            bestDist = hitT;
            out.hit = true;
            out.dist = hitT;
            out.point.set(_htOrigin.x + _htDir.x * hitT, gy, _htOrigin.z + _htDir.z * hitT);
            out.normal.set(0, 1, 0);
            out.kind = "ground";
            out.bin = null;
            out.pedIdx = -1;
            out.vehicleId = -1;
          }
          break;
        }
        prevT = t;
        prevClear = clear;
      }
    }

    return out;
  }

  // ==========================================================================
  // IMPACT & EXPLOSION DISPATCHERS
  // ==========================================================================

  function triggerAudio(soundType, distM = 5, intensity = 1.0) {
    if (!soundType || !audio) return;
    if (typeof audio.playWeaponSound === "function") {
      audio.playWeaponSound(soundType, distM, intensity);
    } else if (soundType === "rpg_boom" || soundType === "car_explode") {
      if (typeof audio.triggerWorldEvent === "function") {
        audio.triggerWorldEvent("building_blast", intensity);
      }
    }
  }

  function triggerShake(baseAmt, impactPos) {
    if (!onCameraShakeCb || baseAmt <= 0) return;
    let atten = 1.0;
    if (camera && camera.position && impactPos) {
      const d = camera.position.distanceTo(impactPos);
      atten = clamp(1.0 - d / 110.0, 0.14, 1.0);
    }
    onCameraShakeCb(baseAmt * atten);
  }

  function detonateExplosion(
    pos,
    normal,
    radius,
    force,
    damage,
    weaponType,
    directVehicleId = -1,
    buildingDamage = force,
    directBin = null
  ) {
    totalExplosions++;
    const distToCam = camera && camera.position ? camera.position.distanceTo(pos) : 12.0;

    // 1) Clean Shell-Blast Crater + Facade-Tinted Debris + Multi-Height Sectional / Base Toppling!
    let bldgRes = null;
    if (buildingDestruction && typeof buildingDestruction.damageAtPoint === "function") {
      const dmgOpts = {
        radius,
        force,
        damage: Number.isFinite(buildingDamage) ? buildingDamage : force,
        type: weaponType,
        hitNormal: normal,
      };
      if (directBin != null && Number.isFinite(directBin) && directBin > 0) {
        dmgOpts.bin = directBin;
      }
      bldgRes = buildingDestruction.damageAtPoint(pos, dmgOpts);
    }

    // 2) Blast Pedestrians with Ragdoll + Arcade Limb Pop!
    let pedRes = null;
    if (pedSystem && typeof pedSystem.applyBlastDamage === "function") {
      pedRes = pedSystem.applyBlastDamage(pos, radius * 1.15, force, weaponType);
    }
    if (zombieHorde && typeof zombieHorde.applyBlastDamage === "function") {
      zombieHorde.applyBlastDamage(pos.x, pos.z, radius * 1.2, damage);
    }

    // 3) Blow Up Direct-Hit AND Blast-Radius AI Traffic Vehicles!
    if (natureSystem) {
      if (directVehicleId >= 0 && typeof natureSystem.damageTrafficVehicle === "function") {
        natureSystem.damageTrafficVehicle(directVehicleId, damage, true);
      }
      if (typeof natureSystem.applyBlastDamageToVehicles === "function") {
        natureSystem.applyBlastDamageToVehicles(pos, radius, force);
      } else if (
        directVehicleId < 0 &&
        typeof natureSystem.damageTrafficVehicle === "function" &&
        typeof natureSystem.findNearestCarjackTarget === "function"
      ) {
        const nearCar = natureSystem.findNearestCarjackTarget(pos.x, pos.z, radius * 0.9);
        if (nearCar && Number.isFinite(nearCar.id)) {
          natureSystem.damageTrafficVehicle(nearCar.id, damage, true);
        }
      }
    }

    // 4) AAA Volumetric Explosion Fireball, Dual Shockwave Rings, Curved Sparks, Rolling Smoke, Flash Light & Shake!
    const nx = normal && Number.isFinite(normal.x) ? normal.x : 0;
    const ny = normal && Number.isFinite(normal.y) ? normal.y : 1;
    const nz = normal && Number.isFinite(normal.z) ? normal.z : 0;
    spawnMassiveExplosionVfx(pos.x, pos.y, pos.z, radius, nx, ny, nz);
    const snd = weaponType === "car_explode" ? "car_explode" : "rpg_boom";
    triggerAudio(snd, distToCam, 1.0);
    triggerShake(weaponType === "c4" ? 0.68 : weaponType === "rpg" ? 0.58 : 0.45, pos);

    // Route explosion damage to external systems (e.g. NYPD pursuit cruisers in main.js for $2,500 bounty!)
    if (onExplosionDamageCb) {
      try {
        onExplosionDamageCb(pos, radius, damage, weaponType);
      } catch (_) {}
    }

    // Phase-13 wanted policy: ONLY report serious explosive / vehicle-explosion crimes
    // (mild severity=1 with >= 3.5s cooldown so 1 RPG/C4 never jumps straight to 3★).
    if (onCrimeCommittedCb) {
      const isSeriousBlast =
        weaponType === "rpg" ||
        weaponType === "c4" ||
        weaponType === "car_explode" ||
        weaponType === "explosion";
      if (isSeriousBlast && localElapsed - lastExplosionCrimeSec >= 3.5) {
        lastExplosionCrimeSec = localElapsed;
        onCrimeCommittedCb(1, pos, weaponType);
      }
    }
    if (onHitMarkerCb && ((bldgRes && bldgRes.hit) || (pedRes && pedRes.hitCount > 0))) {
      onHitMarkerCb({
        kind: pedRes && pedRes.killedCount > 0 ? "kill" : "blast",
        weaponId: weaponType,
        killed: Boolean(pedRes && pedRes.killedCount > 0),
        point: pos,
      });
    }
    if (onExplosionCb) {
      _explosionPos.x = pos.x;
      _explosionPos.y = pos.y;
      _explosionPos.z = pos.z;
      _explosionEvt.x = pos.x;
      _explosionEvt.y = pos.y;
      _explosionEvt.z = pos.z;
      _explosionEvt.radius = radius;
      _explosionEvt.force = force;
      _explosionEvt.damage = damage;
      _explosionEvt.weaponId = weaponType;
      _explosionEvt.weaponType = weaponType;
      _explosionEvt.buildingHit = Boolean(bldgRes && bldgRes.hit);
      onExplosionCb(_explosionEvt);
    }
    return { bldgRes, pedRes };
  }

  function applyDirectHit(hit, rayDir, spec) {
    if (!hit || !hit.hit) return false;
    totalHits++;
    _subHitPos.copy(hit.point);
    _subHitNorm.copy(hit.normal);
    const dmgMult = getEffectiveDamageMult();

    if (hit.kind === "zombie") {
      const dmg = (hit.hitZone === "head" ? spec.damage * 2.4 : spec.damage) * dmgMult;
      let zRes = null;
      if (zombieHorde && typeof zombieHorde.applyPlayerDamageToZombie === "function") {
        zRes = zombieHorde.applyPlayerDamageToZombie(hit.zombieIdx, dmg, hit.hitZone === "head");
      }
      spawnBulletImpactVfx(
        _subHitPos.x,
        _subHitPos.y,
        _subHitPos.z,
        _subHitNorm.x,
        _subHitNorm.y,
        _subHitNorm.z,
        false,
        0.9
      );
      triggerAudio("hit_impact", hit.dist, 1.0);
      if (onHitMarkerCb) {
        onHitMarkerCb({
          kind: "zombie",
          weaponId: spec.id,
          killed: Boolean(zRes && zRes.killed),
          headshot: hit.hitZone === "head",
          point: _subHitPos,
        });
      }
      return true;
    }

    if (hit.kind === "ped") {
      const dmg = (hit.hitZone === "head" ? spec.damage * 2.2 : spec.damage) * dmgMult;
      let res = null;
      if (pedSystem && typeof pedSystem.applyCombatDamage === "function") {
        res = pedSystem.applyCombatDamage(hit.pedIdx, _subHitPos, rayDir, dmg, spec.id, hit.hitZone);
      }
      triggerAudio("hit_impact", hit.dist, 0.95);
      if (onHitMarkerCb) {
        onHitMarkerCb({
          kind: "ped",
          weaponId: spec.id,
          killed: Boolean(res && res.killedCount > 0),
          headshot: hit.hitZone === "head",
          point: _subHitPos,
        });
      }
      // Phase-13 wanted policy: NEVER call onCrimeCommitted on pedestrian hits!
      return true;
    }

    if (hit.kind === "vehicle") {
      spawnBulletImpactVfx(
        _subHitPos.x,
        _subHitPos.y,
        _subHitPos.z,
        _subHitNorm.x,
        _subHitNorm.y,
        _subHitNorm.z,
        true,
        1.0
      );
      let vRes = null;
      if (natureSystem && typeof natureSystem.damageTrafficVehicle === "function") {
        vRes = natureSystem.damageTrafficVehicle(hit.vehicleId, spec.damage * dmgMult, false);
      }
      if (onHitMarkerCb) {
        onHitMarkerCb({
          kind: "vehicle",
          weaponId: spec.id,
          killed: Boolean(vRes && vRes.exploded),
          point: _subHitPos,
        });
      }
      if (vRes && vRes.exploded) {
        _tmpV4.set(
          Number.isFinite(vRes.x) ? vRes.x : _subHitPos.x,
          Number.isFinite(vRes.y) ? vRes.y : _subHitPos.y,
          Number.isFinite(vRes.z) ? vRes.z : _subHitPos.z
        );
        detonateExplosion(_tmpV4, _up, 7.2, 80, 200, "car_explode", -1, 80);
      }
      // Phase-13 wanted policy: non-explosive small-arms vehicle hits do NOT trigger wanted stars.
      return true;
    }

    if (hit.kind === "voxel" || hit.kind === "building" || hit.kind === "hero") {
      spawnBulletImpactVfx(
        _subHitPos.x,
        _subHitPos.y,
        _subHitPos.z,
        _subHitNorm.x,
        _subHitNorm.y,
        _subHitNorm.z,
        false,
        spec.id === "shotgun" ? 0.55 : 1.0
      );
      if (buildingDestruction && typeof buildingDestruction.damageAtPoint === "function") {
        buildingDestruction.damageAtPoint(_subHitPos, {
          radius: spec.radius,
          force: spec.force * getEffectiveBlastMult(),
          damage: (spec.buildingDamage ?? spec.force) * dmgMult,
          type: spec.id,
          hitNormal: _subHitNorm,
          bin: hit.bin,
        });
      }
      if (onHitMarkerCb) {
        onHitMarkerCb({ kind: "building", weaponId: spec.id, killed: false, point: _subHitPos });
      }
      return true;
    }

    // Ground / street / sidewalk hit
    spawnBulletImpactVfx(
      _subHitPos.x,
      _subHitPos.y,
      _subHitPos.z,
      _subHitNorm.x,
      _subHitNorm.y,
      _subHitNorm.z,
      false,
      spec.id === "shotgun" ? 0.45 : 0.85
    );
    return true;
  }

  // ==========================================================================
  // PROJECTILE LAUNCHERS (PHYSICAL RPG-7 ROCKET & STICKY C4 BRICK)
  // ==========================================================================

  function launchRocket(origin, dir, spec) {
    let slot = null;
    for (let i = 0; i < MAX_ROCKETS; i++) {
      if (!rockets[i].active) {
        slot = rockets[i];
        break;
      }
    }
    if (!slot) slot = rockets[0];
    slot.active = true;
    slot.age = 0.0;
    slot.maxLife = spec.maxLifetime || 5.5;
    slot.x = origin.x + dir.x * 0.45;
    slot.y = origin.y + dir.y * 0.45;
    slot.z = origin.z + dir.z * 0.45;
    slot.dx = dir.x;
    slot.dy = dir.y;
    slot.dz = dir.z;
    slot.vx = dir.x * spec.speed;
    slot.vy = dir.y * spec.speed;
    slot.vz = dir.z * spec.speed;
    slot.smokeTimer = 0.0;
    const blastMult = getEffectiveBlastMult();
    const dmgMult = getEffectiveDamageMult();
    slot.radius = spec.radius * blastMult;
    slot.force = spec.force * blastMult;
    slot.buildingDamage = (spec.buildingDamage ?? spec.force) * blastMult;
    slot.damage = spec.damage * dmgMult;

    // Backblast + ignition flash & puff at launcher muzzle!
    spawnMuzzleFlash(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 2.2);
    spawnSmoke(
      origin.x - dir.x * 0.65,
      origin.y - dir.y * 0.65,
      origin.z - dir.z * 0.65,
      -dir.x * 4.5,
      1.2,
      -dir.z * 4.5,
      0.55,
      2.6,
      1.1,
      0.92,
      0.90,
      0.86
    );
    return slot;
  }

  function throwStickyC4(origin, dir, spec) {
    let slot = null;
    for (let i = 0; i < MAX_C4_CHARGES; i++) {
      if (!c4Charges[i].active) {
        slot = c4Charges[i];
        break;
      }
    }
    if (!slot) slot = c4Charges[0];

    slot.active = true;
    slot.age = 0.0;
    slot.armedDelay = -1.0;
    slot.bin = -1;
    slot.vehicleId = -1;

    // If right next to a building facade / car / voxel (< 4.5m), plant directly flush on the wall!
    const nearHit = hitTestWorld(origin, dir, 4.5, _hitOut);
    if (nearHit.hit) {
      slot.stuck = true;
      slot.x = nearHit.point.x + nearHit.normal.x * 0.06;
      slot.y = nearHit.point.y + nearHit.normal.y * 0.06;
      slot.z = nearHit.point.z + nearHit.normal.z * 0.06;
      slot.vx = slot.vy = slot.vz = 0.0;
      slot.nx = nearHit.normal.x;
      slot.ny = nearHit.normal.y;
      slot.nz = nearHit.normal.z;
      slot.bin = nearHit.bin ?? -1;
      slot.vehicleId = nearHit.vehicleId ?? -1;
      return { slot, stuckImmediately: true };
    }

    // Otherwise arc cleanly through the air until sticking onto any facade, voxel, ground or car!
    slot.stuck = false;
    slot.x = origin.x + dir.x * 0.45;
    slot.y = origin.y + dir.y * 0.45;
    slot.z = origin.z + dir.z * 0.45;
    slot.vx = dir.x * spec.speed;
    slot.vy = dir.y * spec.speed + 2.8;
    slot.vz = dir.z * spec.speed;
    slot.nx = 0;
    slot.ny = 1;
    slot.nz = 0;
    return { slot, stuckImmediately: false };
  }

  // ==========================================================================
  // PUBLIC WEAPON ACTIONS (SELECT, CYCLE, FIRE, RELOAD, DETONATE C4, REFILL)
  // ==========================================================================

  function resolveWeaponId(idOrIndex) {
    if (typeof idOrIndex === "number" && Number.isFinite(idOrIndex)) {
      const idx = Math.floor(idOrIndex);
      if (idx >= 0 && idx < WEAPON_ORDER.length) return WEAPON_ORDER[idx];
      return null;
    }
    if (typeof idOrIndex === "string") {
      const k = idOrIndex.trim().toLowerCase();
      if (WEAPON_SPECS[k]) return k;
      const num = Number(k);
      if (Number.isInteger(num) && num >= 1 && num <= WEAPON_ORDER.length) {
        return WEAPON_ORDER[num - 1];
      }
    }
    return null;
  }

  function selectWeapon(idOrIndex) {
    const nextId = resolveWeaponId(idOrIndex);
    if (!nextId) return currentWeaponId;
    if (nextId !== currentWeaponId) {
      currentWeaponId = nextId;
      reloadTimer = 0.0;
      reloadDuration = 0.0;
      if (onWeaponChangeCb) onWeaponChangeCb(currentWeaponId, getWeaponState());
    }
    return currentWeaponId;
  }

  function cycleWeapon(delta = 1) {
    const step = delta >= 0 ? 1 : -1;
    const curIdx = WEAPON_SPECS[currentWeaponId].index;
    const nextIdx = (curIdx + step + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    return selectWeapon(nextIdx);
  }

  function reload() {
    const spec = WEAPON_SPECS[currentWeaponId];
    const inv = ammoState[currentWeaponId];
    const effMag = getEffectiveMagSize(spec);
    if (spec.infinite || effMag <= 0 || spec.reloadTime <= 0) return false;
    if (reloadTimer > 0) return false;
    if (inv.mag >= effMag || inv.reserve <= 0) return false;
    reloadTimer = spec.reloadTime;
    reloadDuration = spec.reloadTime;
    return true;
  }

  function refillAllAmmo(opts = null) {
    const bonusRpg = opts && Number.isFinite(opts.bonusRpg) ? Math.max(0, Math.round(opts.bonusRpg)) : 0;
    const bonusC4 = opts && Number.isFinite(opts.bonusC4) ? Math.max(0, Math.round(opts.bonusC4)) : 0;
    let totalAdded = 0;
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const sp = WEAPON_SPECS[id];
      if (sp.infinite) continue;
      const targetMag = getEffectiveMagSize(sp) + (id === "c4" ? bonusC4 : 0);
      const targetReserve = getEffectiveReserveMax(sp) + (id === "rpg" ? bonusRpg : 0);
      const curMag = ammoState[id].mag;
      const curRes = ammoState[id].reserve;
      const nextMag = Math.max(curMag, targetMag);
      const nextRes = Math.max(curRes, targetReserve);
      totalAdded += (nextMag - curMag) + (nextRes - curRes);
      ammoState[id].mag = nextMag;
      ammoState[id].reserve = nextRes;
    }
    reloadTimer = 0.0;
    reloadDuration = 0.0;
    return {
      refilled: true,
      totalAdded,
      weaponState: getWeaponState(),
    };
  }

  function setWeaponUpgrades(upgrades = {}) {
    if (!upgrades || typeof upgrades !== "object") return { ...weaponUpgrades };
    const prevMk2 = weaponUpgrades.mk2;
    if ("mk2" in upgrades || "mk2_weapons" in upgrades || "mk2Weapons" in upgrades) {
      weaponUpgrades.mk2 = Boolean(upgrades.mk2 ?? upgrades.mk2_weapons ?? upgrades.mk2Weapons);
    }
    // Grant newly unlocked +60% reserve / C4 capacity bonus immediately upon unlocking Mk.II!
    if (!prevMk2 && weaponUpgrades.mk2) {
      for (let i = 0; i < WEAPON_ORDER.length; i++) {
        const id = WEAPON_ORDER[i];
        const sp = WEAPON_SPECS[id];
        if (sp.infinite) continue;
        if (sp.id === "c4") {
          const bonus = getEffectiveMagSize(sp) - sp.magSize;
          ammoState[id].mag = Math.min(getEffectiveMagSize(sp), ammoState[id].mag + bonus);
        } else if (sp.reserveMax > 0) {
          const bonus = getEffectiveReserveMax(sp) - sp.reserveMax;
          ammoState[id].reserve = Math.min(getEffectiveReserveMax(sp), ammoState[id].reserve + bonus);
        }
      }
    } else if (prevMk2 && !weaponUpgrades.mk2) {
      for (let i = 0; i < WEAPON_ORDER.length; i++) {
        const id = WEAPON_ORDER[i];
        const sp = WEAPON_SPECS[id];
        if (sp.infinite) continue;
        ammoState[id].mag = Math.min(ammoState[id].mag, getEffectiveMagSize(sp));
        ammoState[id].reserve = Math.min(ammoState[id].reserve, getEffectiveReserveMax(sp));
      }
    }
    return { ...weaponUpgrades };
  }

  function getAmmoSummary() {
    let totalCurrent = 0;
    let totalMax = 0;
    const weapons = {};
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const sp = WEAPON_SPECS[id];
      const inv = ammoState[id];
      const magSize = getEffectiveMagSize(sp);
      const reserveMax = getEffectiveReserveMax(sp);
      const cur = sp.infinite ? 0 : inv.mag + inv.reserve;
      const max = sp.infinite ? 0 : magSize + reserveMax;
      totalCurrent += cur;
      totalMax += max;
      weapons[id] = {
        mag: inv.mag,
        magSize,
        reserve: inv.reserve,
        reserveMax,
        infinite: sp.infinite,
        ratio: sp.infinite || max <= 0 ? 1.0 : clamp01(cur / max),
      };
    }
    const activeInfo = weapons[currentWeaponId];
    return {
      activeWeaponId: currentWeaponId,
      activeAmmo: activeInfo.mag,
      activeMagSize: activeInfo.magSize,
      activeReserve: activeInfo.reserve,
      activeReserveMax: activeInfo.reserveMax,
      activeTotal: activeInfo.mag + activeInfo.reserve,
      activeMax: activeInfo.magSize + activeInfo.reserveMax,
      activeRatio: activeInfo.ratio,
      lowAmmo: !activeInfo.infinite && activeInfo.ratio < 0.35,
      needsRefill: totalCurrent < totalMax,
      totalCurrent,
      totalMax,
      mk2: weaponUpgrades.mk2,
      weapons,
    };
  }

  function firePrimary(origin, dir, isHolding = false, opts = null) {
    const spec = WEAPON_SPECS[currentWeaponId];
    const inv = ammoState[currentWeaponId];

    // Semi-auto weapons ignore sustained hold clicks (only full-auto M4A1 auto-fires on hold!)
    if (isHolding && !spec.automatic) {
      return { fired: false, reason: "semi_auto", weaponId: currentWeaponId };
    }
    if (weaponCooldowns[spec.index] > 0.0001) {
      return { fired: false, reason: "cooldown", weaponId: currentWeaponId };
    }
    if (reloadTimer > 0.0001) {
      return { fired: false, reason: "reloading", weaponId: currentWeaponId };
    }
    if (!spec.infinite && inv.mag <= 0) {
      if (inv.reserve > 0 && spec.reloadTime > 0) {
        reload();
        return { fired: false, reason: "reloading", weaponId: currentWeaponId };
      }
      return { fired: false, reason: "empty", weaponId: currentWeaponId };
    }

    parseVec3(origin, _rayOrigin, 0, 1.5, 0);
    parseVec3(dir, _rayDir, 0, 0, 1);
    if (_rayDir.lengthSq() < 1e-8) _rayDir.set(0, 0, 1);
    else _rayDir.normalize();

    const hasMuzzle = opts && opts.muzzlePos && parseVec3(opts.muzzlePos, _muzzleOrigin);
    if (!hasMuzzle) {
      _muzzleOrigin.copy(_rayOrigin).addScaledVector(_rayDir, 0.45);
    }
    const isAiming = Boolean(opts && opts.isAiming);

    // Consume 1 round / charge & arm per-weapon cooldown
    if (!spec.infinite) {
      inv.mag = Math.max(0, inv.mag - 1);
    }
    weaponCooldowns[spec.index] = spec.cooldown;
    totalShotsFired++;

    // Auto-reload 1-shot RPG launcher immediately when reserve remains
    if (spec.id === "rpg" && inv.mag === 0 && inv.reserve > 0) {
      reloadTimer = spec.reloadTime;
      reloadDuration = spec.reloadTime;
    }

    let hitSomething = false;

    if (spec.melee) {
      // Melee Fists: test center ray + slight +/- 0.14 rad sweep up to 2.4m for snappy 3rd-person hits
      let h = hitTestWorld(_rayOrigin, _rayDir, spec.reach, _hitOut);
      if (!h.hit) {
        _tmpRight.crossVectors(_rayDir, _up);
        if (_tmpRight.lengthSq() > 1e-6) {
          _tmpRight.normalize();
          for (const side of [-0.14, 0.14]) {
            _pelletDir.copy(_rayDir).addScaledVector(_tmpRight, side).normalize();
            h = hitTestWorld(_rayOrigin, _pelletDir, spec.reach, _hitOut);
            if (h.hit) break;
          }
        }
      }
      if (h.hit) {
        hitSomething = applyDirectHit(h, _rayDir, spec);
      } else {
        triggerAudio("hit_impact", 2, 0.45);
      }
    } else if (spec.projectile === "rocket") {
      // Physical RPG-7 Rocket Launcher: converge from muzzle toward crosshair target!
      const aimHit = hitTestWorld(_rayOrigin, _rayDir, spec.range, _hitOut);
      if (aimHit.hit && aimHit.dist > 3.5) {
        _tmpV1.copy(aimHit.point).sub(_muzzleOrigin);
        if (_tmpV1.lengthSq() > 1e-6) _tmpV1.normalize();
        else _tmpV1.copy(_rayDir);
      } else {
        _tmpV1.copy(_rayDir);
      }
      launchRocket(_muzzleOrigin, _tmpV1, spec);
      triggerAudio(spec.sound, 2, 1.0);
      triggerShake(0.18, _muzzleOrigin);
    } else if (spec.projectile === "c4") {
      // Sticky C4 brick throw / plant
      const res = throwStickyC4(_rayOrigin, _rayDir, spec);
      hitSomething = res.stuckImmediately;
      triggerAudio(spec.sound, 2, 0.85);
    } else {
      // Instant-Ballistics Firearms (9mm Pistol, M4A1 Rifle, 12-Gauge 8-Pellet Shotgun)
      triggerAudio(spec.sound, 2, 1.0);
      spawnMuzzleFlash(
        _muzzleOrigin.x,
        _muzzleOrigin.y,
        _muzzleOrigin.z,
        _rayDir.x,
        _rayDir.y,
        _rayDir.z,
        spec.id === "shotgun" ? 1.55 : spec.id === "rifle" ? 1.15 : 0.88
      );
      triggerShake(spec.cameraShake, _muzzleOrigin);

      // Build tangent basis around aim ray for realistic cone spread
      _tmpRight.crossVectors(_rayDir, _up);
      if (_tmpRight.lengthSq() < 1e-6) _tmpRight.set(1, 0, 0);
      else _tmpRight.normalize();
      _tmpUp.crossVectors(_tmpRight, _rayDir).normalize();

      const spread = isAiming ? spec.adsSpread : spec.spread;
      const pellets = spec.pellets || 1;
      let shotgunGroupCount = 0;
      if (pellets > 1) {
        for (let gi = 0; gi < _shotgunGroups.length; gi++) {
          _shotgunGroups[gi].bin = null;
          _shotgunGroups[gi].hits = 0;
          _shotgunGroups[gi].pos.set(0, 0, 0);
          _shotgunGroups[gi].norm.set(0, 0, 0);
        }
      }

      for (let p = 0; p < pellets; p++) {
        if (spread > 0) {
          const ang = rand01() * Math.PI * 2.0;
          const rad = Math.sqrt(rand01()) * spread;
          _pelletDir
            .copy(_rayDir)
            .addScaledVector(_tmpRight, Math.cos(ang) * rad)
            .addScaledVector(_tmpUp, Math.sin(ang) * rad)
            .normalize();
        } else {
          _pelletDir.copy(_rayDir);
        }

        const h = hitTestWorld(_rayOrigin, _pelletDir, spec.range, _hitOut);
        const endX = h.hit ? h.point.x : _rayOrigin.x + _pelletDir.x * Math.min(spec.range, 85.0);
        const endY = h.hit ? h.point.y : _rayOrigin.y + _pelletDir.y * Math.min(spec.range, 85.0);
        const endZ = h.hit ? h.point.z : _rayOrigin.z + _pelletDir.z * Math.min(spec.range, 85.0);

        spawnTracer(
          _muzzleOrigin.x,
          _muzzleOrigin.y,
          _muzzleOrigin.z,
          endX,
          endY,
          endZ,
          1.0,
          spec.id === "shotgun" ? 0.78 : 0.90,
          spec.id === "shotgun" ? 0.34 : 0.48,
          spec.id === "shotgun" ? 0.026 : 0.036,
          spec.id === "shotgun" ? 0.065 : 0.085
        );

        if (h.hit) {
          // Aggregate multi-pellet shotgun building hits per struck building (0 GC, 2 buckets)
          // so all pellets on one facade create 1 crisp masonry crater AND blasts straddling a
          // sheared lower stump edge + rear tower land cleanly on BOTH struck facades!
          if (pellets > 1 && (h.kind === "building" || h.kind === "voxel" || h.kind === "hero")) {
            totalHits++;
            hitSomething = true;
            const hitBin = h.bin ?? null;
            let grp = null;
            for (let gi = 0; gi < shotgunGroupCount; gi++) {
              if (_shotgunGroups[gi].bin === hitBin) {
                grp = _shotgunGroups[gi];
                break;
              }
            }
            if (!grp && shotgunGroupCount < _shotgunGroups.length) {
              grp = _shotgunGroups[shotgunGroupCount++];
              grp.bin = hitBin;
            }
            if (grp) {
              grp.hits++;
              grp.pos.add(h.point);
              grp.norm.add(h.normal);
            }
            spawnBulletImpactVfx(
              h.point.x,
              h.point.y,
              h.point.z,
              h.normal.x,
              h.normal.y,
              h.normal.z,
              false,
              0.35
            );
          } else if (applyDirectHit(h, _pelletDir, spec)) {
            hitSomething = true;
          }
        }
      }

      for (let gi = 0; gi < shotgunGroupCount; gi++) {
        const grp = _shotgunGroups[gi];
        if (grp.hits <= 0) continue;
        grp.pos.multiplyScalar(1.0 / grp.hits);
        if (grp.norm.lengthSq() > 1e-6) grp.norm.normalize();
        else grp.norm.copy(_rayDir).negate();
        const hitFrac = clamp01(grp.hits / pellets);
        const effRadius = spec.radius * (0.65 + 0.35 * hitFrac);
        const effForce = spec.force * (0.4 + 0.6 * hitFrac) * getEffectiveBlastMult();
        const effDamage = (spec.buildingDamage ?? spec.force) * (0.4 + 0.6 * hitFrac) * getEffectiveDamageMult();
        if (buildingDestruction && typeof buildingDestruction.damageAtPoint === "function") {
          buildingDestruction.damageAtPoint(grp.pos, {
            radius: effRadius,
            force: effForce,
            damage: effDamage,
            type: spec.id,
            hitNormal: grp.norm,
            bin: grp.bin,
          });
        }
        if (onHitMarkerCb) {
          onHitMarkerCb({
            kind: "building",
            weaponId: spec.id,
            killed: false,
            point: grp.pos,
          });
        }
      }
    }

    if (onWeaponFireCb) {
      onWeaponFireCb({
        weaponId: spec.id,
        origin: _rayOrigin,
        dir: _rayDir,
        recoilPitch: spec.recoilPitch,
        hit: hitSomething,
      });
    }
    // Phase-13 wanted policy: NEVER call onCrimeCommitted on small-arms fire (`fists`/`pistol`/
    // `rifle`/`shotgun`); serious explosions report cleanly in `detonateExplosion`.

    return {
      fired: true,
      weaponId: spec.id,
      hit: hitSomething,
      ammo: inv.mag,
      reserve: inv.reserve,
      recoilPitch: spec.recoilPitch,
    };
  }

  /**
   * Detonates ALL planted/flying C4 charges in a chain-reaction demolition
   * (`radius = 7.6m, buildingDamage = 115`). First charge blasts immediately; additional
   * charges cascade 0.085s apart (or all immediately if `opts.immediate === true`).
   */
  function detonateC4(opts = null) {
    const immediateAll = Boolean(opts && opts.immediate);
    const sp = WEAPON_SPECS.c4;
    const blastMult = getEffectiveBlastMult();
    const dmgMult = getEffectiveDamageMult();
    let total = 0;
    let detonatedNow = 0;
    let queued = 0;

    for (let i = 0; i < MAX_C4_CHARGES; i++) {
      const c = c4Charges[i];
      if (!c.active) continue;
      total++;
      if (detonatedNow === 0 || immediateAll) {
        c.active = false;
        c.armedDelay = -1.0;
        _tmpV1.set(c.x, c.y, c.z);
        _tmpV2.set(c.nx, c.ny, c.nz);
        detonateExplosion(
          _tmpV1,
          _tmpV2,
          sp.radius * blastMult,
          sp.force * blastMult,
          sp.damage * dmgMult,
          "c4",
          c.vehicleId,
          sp.buildingDamage * blastMult,
          c.bin > 0 ? c.bin : null
        );
        detonatedNow++;
      } else {
        // Staggered chain-reaction blast wave!
        c.armedDelay = queued * 0.085 + 0.085;
        queued++;
      }
    }

    return { ok: total > 0, count: total, detonatedNow, queued };
  }

  // ==========================================================================
  // PER-FRAME SIMULATION & ZERO-GC INSTANCED VFX UPLOAD (`<= 3` DCs!)
  // ==========================================================================

  function update(rawDt = 1 / 60, elapsed = null) {
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.05) : 1 / 60;
    localElapsed = Number.isFinite(elapsed) ? elapsed : localElapsed + dt;

    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      if (weaponCooldowns[i] > 0) {
        weaponCooldowns[i] = Math.max(0.0, weaponCooldowns[i] - dt);
      }
    }

    // Finish active reload cleanly
    if (reloadTimer > 0) {
      reloadTimer = Math.max(0.0, reloadTimer - dt);
      if (reloadTimer <= 0.0) {
        const sp = WEAPON_SPECS[currentWeaponId];
        const inv = ammoState[currentWeaponId];
        const effMag = getEffectiveMagSize(sp);
        if (!sp.infinite && effMag > 0 && inv.reserve > 0) {
          const needed = effMag - inv.mag;
          const transfer = Math.min(needed, inv.reserve);
          inv.mag += transfer;
          inv.reserve -= transfer;
        }
        reloadDuration = 0.0;
      }
    }

    // Step transient explosion flash PointLight (0.28s rapid warm decay -> 0 idle cost!)
    fxShaderUniforms.uFxTime.value = localElapsed;
    if (blastFlashActive) {
      blastFlashAge += dt;
      if (blastFlashAge >= blastFlashDur) {
        blastFlashLight.intensity = 0.0;
        blastFlashActive = false;
      } else {
        const lt = clamp01(blastFlashAge / blastFlashDur);
        const lFade = Math.pow(1.0 - lt, 2.2);
        blastFlashLight.intensity = blastFlashPeak * lFade;
        blastFlashLight.color.setRGB(
          1.0,
          0.94 - 0.60 * lt,
          Math.max(0.04, 0.76 - 0.72 * Math.min(1.0, lt * 1.45))
        );
      }
    }

    // 1) Simulate Physical RPG-7 Rockets (72 m/s + blazing exhaust + dense white smoke trail!)
    for (let i = 0; i < MAX_ROCKETS; i++) {
      const r = rockets[i];
      if (!r.active) continue;
      r.age += dt;
      const stepLen = Math.hypot(r.vx, r.vy, r.vz) * dt;
      _tmpV1.set(r.x, r.y, r.z);
      _tmpV2.set(r.dx, r.dy, r.dz);

      // Swept ray hit check along exact step segment so high-speed 72 m/s rocket NEVER tunnels!
      const h = hitTestWorld(_tmpV1, _tmpV2, stepLen + 0.45, _hitOut);
      if (h.hit) {
        r.active = false;
        _subHitPos.copy(h.point);
        _subHitNorm.copy(h.normal);
        const hitBin =
          h.kind === "building" || h.kind === "voxel" || h.kind === "hero" ? h.bin : null;
        detonateExplosion(
          _subHitPos,
          _subHitNorm,
          r.radius,
          r.force,
          r.damage,
          "rpg",
          h.vehicleId,
          r.buildingDamage,
          hitBin
        );
        continue;
      }

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;

      // Ground clearance failsafe
      const gy = sampleSurfaceHeight(r.x, r.z, r.y);
      if (gy !== null && r.y <= gy + 0.12) {
        r.active = false;
        _tmpV3.set(r.x, gy, r.z);
        detonateExplosion(_tmpV3, _up, r.radius, r.force, r.damage, "rpg", -1, r.buildingDamage);
        continue;
      }

      if (r.age >= r.maxLife) {
        r.active = false;
        _tmpV3.set(r.x, r.y, r.z);
        detonateExplosion(_tmpV3, _up, r.radius, r.force, r.damage, "rpg", -1, r.buildingDamage);
        continue;
      }

      // Blazing additive exhaust cone right behind the rocket motor!
      spawnFlash(
        r.x - r.dx * 0.62,
        r.y - r.dy * 0.62,
        r.z - r.dz * 0.62,
        -r.dx * 5.0,
        -r.dy * 5.0,
        -r.dz * 5.0,
        0.58 + rand01() * 0.24,
        0.22,
        0.055,
        1.0,
        0.72 + rand01() * 0.22,
        0.24,
        0,
        0,
        1.0
      );

      // Dense billowing white RPG rocket smoke trail!
      r.smokeTimer -= dt;
      if (r.smokeTimer <= 0.0) {
        r.smokeTimer = 0.016;
        spawnSmoke(
          r.x - r.dx * 0.85,
          r.y - r.dy * 0.85,
          r.z - r.dz * 0.85,
          (rand01() - 0.5) * 1.1,
          0.65 + rand01() * 0.85,
          (rand01() - 0.5) * 1.1,
          0.42,
          2.65,
          1.25 + rand01() * 0.45,
          0.95,
          0.94,
          0.91
        );
      }
    }

    // 2) Simulate Sticky C4 Bricks (arcing throw -> surface stick -> chain-reaction detonation!)
    const c4Spec = WEAPON_SPECS.c4;
    for (let i = 0; i < MAX_C4_CHARGES; i++) {
      const c = c4Charges[i];
      if (!c.active) continue;
      c.age += dt;

      if (c.armedDelay >= 0.0) {
        c.armedDelay -= dt;
        if (c.armedDelay <= 0.0) {
          c.active = false;
          c.armedDelay = -1.0;
          _tmpV1.set(c.x, c.y, c.z);
          _tmpV2.set(c.nx, c.ny, c.nz);
          const blastMult = getEffectiveBlastMult();
          const dmgMult = getEffectiveDamageMult();
          detonateExplosion(
            _tmpV1,
            _tmpV2,
            c4Spec.radius * blastMult,
            c4Spec.force * blastMult,
            c4Spec.damage * dmgMult,
            "c4",
            c.vehicleId,
            c4Spec.buildingDamage * blastMult,
            c.bin > 0 ? c.bin : null
          );
          continue;
        }
      }

      if (!c.stuck) {
        c.vy -= c4Spec.gravity * dt;
        const speed = Math.hypot(c.vx, c.vy, c.vz);
        const stepLen = speed * dt;
        if (speed > 1e-4) {
          _tmpV1.set(c.x, c.y, c.z);
          _tmpV2.set(c.vx / speed, c.vy / speed, c.vz / speed);
          const h = hitTestWorld(_tmpV1, _tmpV2, stepLen + 0.18, _hitOut);
          if (h.hit) {
            c.stuck = true;
            c.x = h.point.x + h.normal.x * 0.06;
            c.y = h.point.y + h.normal.y * 0.06;
            c.z = h.point.z + h.normal.z * 0.06;
            c.vx = c.vy = c.vz = 0.0;
            c.nx = h.normal.x;
            c.ny = h.normal.y;
            c.nz = h.normal.z;
            c.bin = h.bin ?? -1;
            c.vehicleId = h.vehicleId ?? -1;
            continue;
          }
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        const gy = sampleSurfaceHeight(c.x, c.z, c.y);
        if (gy !== null && c.y <= gy + 0.06) {
          c.stuck = true;
          c.y = gy + 0.06;
          c.vx = c.vy = c.vz = 0.0;
          c.nx = 0;
          c.ny = 1;
          c.nz = 0;
        }
      }
    }

    // 3) Advance Bullet Tracers, Additive Flashes/Sparks & Smoke Puffs
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = tracers[i];
      if (!t.active) continue;
      t.age += dt;
      if (t.age >= t.life) t.active = false;
    }

    for (let i = 0; i < MAX_FLASH_INSTANCES; i++) {
      const f = flashes[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        continue;
      }
      if (f.gravity !== 0) f.vy -= f.gravity * dt;
      if (f.drag > 0) {
        const damp = Math.exp(-f.drag * dt);
        f.vx *= damp;
        f.vy *= damp;
        f.vz *= damp;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      // Street-surface spark skitter bounce for curved velocity spark trails!
      if (f.kind === 2 && f.y < f.groundY + 0.06) {
        f.y = f.groundY + 0.06;
        f.vy = Math.abs(f.vy) * 0.42 + 0.75;
        f.vx *= 0.76;
        f.vz *= 0.76;
      }
    }

    for (let i = 0; i < MAX_SMOKE_INSTANCES; i++) {
      const s = smokes[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      const damp = Math.exp(-1.15 * dt);
      s.vx *= damp;
      s.vz *= damp;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += s.spin * dt;
    }

    // 4) Upload Packed Instance Buffers to GPU (`0` active DCs when idle!)
    if (!isWarmupActive) {
      uploadGpuInstances();
    }
  }

  function uploadGpuInstances() {
    // Camera orientation quaternion for crisp billboards
    if (camera && camera.quaternion) {
      _tmpQ1.copy(camera.quaternion);
    } else {
      _tmpQ1.identity();
    }

    // --- DC #1: Tracers + RPG Rockets + Blinking C4 Bricks ---
    let sCount = 0;
    for (let i = 0; i < MAX_ROCKETS && sCount < MAX_SOLID_INSTANCES; i++) {
      const r = rockets[i];
      if (!r.active) continue;
      _tmpV1.set(r.x, r.y, r.z);
      _tmpV2.set(r.dx, r.dy, r.dz).normalize();
      _tmpQ2.setFromUnitVectors(_zAxis, _tmpV2);
      _tmpScale.set(0.14, 0.14, 0.96);
      _tmpMat4.compose(_tmpV1, _tmpQ2, _tmpScale);
      solidMesh.setMatrixAt(sCount, _tmpMat4);
      _tmpCol.setRGB(0.42, 0.52, 0.34); // Olive PG-7V warhead body
      solidMesh.setColorAt(sCount, _tmpCol);
      sCount++;
    }

    for (let i = 0; i < MAX_C4_CHARGES && sCount < MAX_SOLID_INSTANCES; i++) {
      const c = c4Charges[i];
      if (!c.active) continue;
      _tmpV1.set(c.x, c.y, c.z);
      _tmpV2.set(c.nx, c.ny, c.nz);
      if (_tmpV2.lengthSq() < 1e-6) _tmpV2.set(0, 1, 0);
      else _tmpV2.normalize();
      _tmpQ2.setFromUnitVectors(_up, _tmpV2);
      _tmpScale.set(0.24, 0.09, 0.17);
      _tmpMat4.compose(_tmpV1, _tmpQ2, _tmpScale);
      solidMesh.setMatrixAt(sCount, _tmpMat4);
      // Blinking bright red armed LED <-> tactical olive explosive brick!
      const fastBlink = c.armedDelay >= 0.0 ? 28.0 : 12.0;
      const ledOn = Math.sin(localElapsed * fastBlink + i * 1.7) > 0.25;
      if (ledOn) _tmpCol.setRGB(1.8, 0.12, 0.10);
      else _tmpCol.setRGB(0.45, 0.44, 0.34);
      solidMesh.setColorAt(sCount, _tmpCol);
      sCount++;
    }

    for (let i = 0; i < MAX_TRACERS && sCount < MAX_SOLID_INSTANCES; i++) {
      const t = tracers[i];
      if (!t.active) continue;
      const fade = clamp01(1.0 - t.age / t.life);
      _tmpV1.set(t.x, t.y, t.z);
      _tmpV2.set(t.dx, t.dy, t.dz);
      _tmpQ2.setFromUnitVectors(_zAxis, _tmpV2);
      const thick = t.thickness * (0.65 + 0.55 * fade);
      _tmpScale.set(thick, thick, t.length);
      _tmpMat4.compose(_tmpV1, _tmpQ2, _tmpScale);
      solidMesh.setMatrixAt(sCount, _tmpMat4);
      _tmpCol.setRGB(t.r * fade * 1.5, t.g * fade * 1.5, t.b * fade * 1.5);
      solidMesh.setColorAt(sCount, _tmpCol);
      sCount++;
    }

    activeSolidCount = sCount;
    solidMesh.count = sCount;
    solidMesh.visible = sCount > 0;
    if (sCount > 0) {
      solidMesh.instanceMatrix.needsUpdate = true;
      if (solidMesh.instanceColor) solidMesh.instanceColor.needsUpdate = true;
    }

    // --- DC #2: Additive Muzzle Flashes + Volumetric Plasma Fireballs + Velocity Spark Trails + Shockwave Rings ---
    const camX = camera && camera.position ? camera.position.x : 0;
    const camY = camera && camera.position ? camera.position.y : 20;
    const camZ = camera && camera.position ? camera.position.z : 20;

    let fCount = 0;
    for (let i = 0; i < MAX_FLASH_INSTANCES && fCount < MAX_FLASH_INSTANCES; i++) {
      const f = flashes[i];
      if (!f.active) continue;
      const u = clamp01(f.age / f.life);
      const o4 = fCount * 4;
      flashParamArr[o4] = f.kind;
      flashParamArr[o4 + 1] = u;
      flashParamArr[o4 + 2] = f.seed;

      if (f.kind === 1) {
        // Volumetric Turbulent Blackbody Plasma Fireball (billboard)
        const sz = f.sizeStart + (f.sizeEnd - f.sizeStart) * Math.pow(u, 0.52);
        _tmpV1.set(f.x, f.y, f.z);
        _tmpScale.set(sz, sz, 1.0);
        _tmpMat4.compose(_tmpV1, _tmpQ1, _tmpScale);
        flashMesh.setMatrixAt(fCount, _tmpMat4);
        flashParamArr[o4 + 3] = f.heat;
        _tmpCol.setRGB(1.0, 1.0, 1.0);
        flashMesh.setColorAt(fCount, _tmpCol);
      } else if (f.kind === 2) {
        // Velocity-Aligned Glowing Incandescent Spark Streak!
        _tmpUp.set(f.vx, f.vy, f.vz);
        const spd = _tmpUp.length();
        if (spd > 1e-3) _tmpUp.multiplyScalar(1.0 / spd);
        else _tmpUp.set(0, 1, 0);

        _tmpFwd.set(camX - f.x, camY - f.y, camZ - f.z);
        const fLen = _tmpFwd.length();
        if (fLen > 1e-4) _tmpFwd.multiplyScalar(1.0 / fLen);
        else _tmpFwd.set(0, 0, 1);

        _tmpRight.crossVectors(_tmpUp, _tmpFwd);
        if (_tmpRight.lengthSq() < 1e-5) _tmpRight.copy(_rightFallback);
        else _tmpRight.normalize();
        _tmpFwd.crossVectors(_tmpRight, _tmpUp).normalize();

        const fade = 1.0 - u * u;
        const w = (f.sizeStart + (f.sizeEnd - f.sizeStart) * u) * (0.55 + 0.45 * fade);
        const len = clamp(w * f.stretch * (0.45 + spd * 0.068), 0.22, 4.2);
        _tmpMat4.makeBasis(_tmpRight, _tmpUp, _tmpFwd);
        _tmpMat4.scale(_tmpScale.set(w, len, 1.0));
        _tmpMat4.setPosition(f.x, f.y, f.z);
        flashMesh.setMatrixAt(fCount, _tmpMat4);
        flashParamArr[o4 + 3] = f.heat * fade;
        _tmpCol.setRGB(f.r, f.g * (1.1 - 0.55 * u), f.b * Math.max(0.0, 1.0 - 1.2 * u));
        flashMesh.setColorAt(fCount, _tmpCol);
      } else if (f.kind === 3) {
        // Dual Expanding Supersonic Shockwave Ring / Ground Dust Wave oriented to surface normal!
        const expandT = 1.0 - Math.pow(1.0 - u, 2.6);
        const sz = f.sizeStart + (f.sizeEnd - f.sizeStart) * expandT;
        const fade = Math.pow(1.0 - u, 1.5);
        _tmpFwd.set(f.nx, f.ny, f.nz);
        if (_tmpFwd.lengthSq() < 1e-5) _tmpFwd.set(0, 1, 0);
        else _tmpFwd.normalize();
        if (Math.abs(_tmpFwd.y) > 0.92) _tmpRight.set(1, 0, 0);
        else _tmpRight.crossVectors(_up, _tmpFwd).normalize();
        _tmpUp.crossVectors(_tmpFwd, _tmpRight).normalize();

        _tmpMat4.makeBasis(_tmpRight, _tmpUp, _tmpFwd);
        _tmpMat4.scale(_tmpScale.set(sz, sz, 1.0));
        _tmpMat4.setPosition(f.x, f.y, f.z);
        flashMesh.setMatrixAt(fCount, _tmpMat4);
        flashParamArr[o4 + 3] = f.heat * fade;
        _tmpCol.setRGB(f.r, f.g, f.b);
        flashMesh.setColorAt(fCount, _tmpCol);
      } else {
        // Kind 0: Starburst Muzzle Flash / RPG Rocket Exhaust
        const fade = (1.0 - u) * (1.0 - u * 0.45);
        const sz = f.sizeStart + (f.sizeEnd - f.sizeStart) * u;
        _tmpV1.set(f.x, f.y, f.z);
        _tmpScale.set(sz, sz * (f.stretch > 1.0 ? f.stretch : 1.0), sz);
        _tmpMat4.compose(_tmpV1, _tmpQ1, _tmpScale);
        flashMesh.setMatrixAt(fCount, _tmpMat4);
        flashParamArr[o4 + 3] = 1.0;
        const br = fade * 1.35;
        _tmpCol.setRGB(f.r * br, f.g * br, f.b * br);
        flashMesh.setColorAt(fCount, _tmpCol);
      }
      fCount++;
    }
    activeFlashCount = fCount;
    flashMesh.count = fCount;
    flashMesh.visible = fCount > 0;
    if (fCount > 0) {
      flashMesh.instanceMatrix.needsUpdate = true;
      flashParamAttr.needsUpdate = true;
      if (flashMesh.instanceColor) flashMesh.instanceColor.needsUpdate = true;
    }

    // --- DC #3: RPG Smoke Trail Puffs + Impact Concrete Dust + Pyroclastic Ember-Lit Blast Plumes ---
    let kCount = 0;
    for (let i = 0; i < MAX_SMOKE_INSTANCES && kCount < MAX_SMOKE_INSTANCES; i++) {
      const s = smokes[i];
      if (!s.active) continue;
      const u = clamp01(s.age / s.life);
      const fadeIn = Math.min(1.0, u * 6.5 + 0.18);
      const fadeOut = Math.pow(clamp01(1.0 - u), 1.45);
      const fade = fadeIn * fadeOut;
      const sz = s.sizeStart + (s.sizeEnd - s.sizeStart) * Math.sqrt(u);
      _tmpV1.set(s.x, s.y, s.z);
      _tmpQ2.setFromAxisAngle(_zAxis, s.rot).premultiply(_tmpQ1);
      _tmpScale.set(sz, sz, 1.0);
      _tmpMat4.compose(_tmpV1, _tmpQ2, _tmpScale);
      smokeMesh.setMatrixAt(kCount, _tmpMat4);
      smokeParamArr[kCount * 2] = s.peakAlpha * fade;
      smokeParamArr[kCount * 2 + 1] = s.emberHot * clamp01(1.0 - s.age / 0.85);
      const shade = 0.42 + 0.58 * (1.0 - u * 0.4);
      _tmpCol.setRGB(s.r * shade, s.g * shade, s.b * shade);
      smokeMesh.setColorAt(kCount, _tmpCol);
      kCount++;
    }
    activeSmokeCount = kCount;
    smokeMesh.count = kCount;
    smokeMesh.visible = kCount > 0;
    if (kCount > 0) {
      smokeMesh.instanceMatrix.needsUpdate = true;
      smokeParamAttr.needsUpdate = true;
      if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    }
  }

  // ==========================================================================
  // STATE QUERIES, BOOT HDR PSO WARMUP (`setWarmup`), STATS & DISPOSAL
  // ==========================================================================

  function countPlantedC4() {
    let n = 0;
    for (let i = 0; i < MAX_C4_CHARGES; i++) if (c4Charges[i].active) n++;
    return n;
  }

  function countActiveRockets() {
    let n = 0;
    for (let i = 0; i < MAX_ROCKETS; i++) if (rockets[i].active) n++;
    return n;
  }

  function getWeaponState() {
    const sp = WEAPON_SPECS[currentWeaponId];
    const inv = ammoState[currentWeaponId];
    _weaponStateOut.id = sp.id;
    _weaponStateOut.index = sp.index;
    _weaponStateOut.hotkey = sp.hotkey;
    _weaponStateOut.name = sp.name;
    _weaponStateOut.nameEn = sp.nameEn;
    _weaponStateOut.icon = sp.icon;
    _weaponStateOut.ammo = inv.mag;
    _weaponStateOut.magSize = getEffectiveMagSize(sp);
    _weaponStateOut.reserve = inv.reserve;
    _weaponStateOut.reserveMax = getEffectiveReserveMax(sp);
    _weaponStateOut.mk2 = weaponUpgrades.mk2;
    _weaponStateOut.infinite = sp.infinite;
    _weaponStateOut.automatic = sp.automatic;
    _weaponStateOut.reloading = reloadTimer > 0.0001;
    _weaponStateOut.reloadProgress =
      reloadDuration > 0 ? clamp01(1.0 - reloadTimer / reloadDuration) : 0.0;
    _weaponStateOut.cooldown = weaponCooldowns[sp.index];
    _weaponStateOut.plantedC4Count = countPlantedC4();
    _weaponStateOut.activeRockets = countActiveRockets();
    return _weaponStateOut;
  }

  function getCatalog() {
    return WEAPON_ORDER.map((id) => {
      const sp = WEAPON_SPECS[id];
      const inv = ammoState[id];
      return {
        ...sp,
        magSize: getEffectiveMagSize(sp),
        reserveMax: getEffectiveReserveMax(sp),
        ammo: inv.mag,
        reserve: inv.reserve,
        mk2: weaponUpgrades.mk2,
      };
    });
  }

  function setWarmup(on, cam = null) {
    const enable = Boolean(on);
    if (enable) {
      isWarmupActive = true;
      let wx = 0;
      let wy = 15;
      let wz = 0;
      if (cam && cam.position) {
        if (typeof cam.getWorldDirection === "function") cam.getWorldDirection(_warmDir);
        else _warmDir.set(0, 0, -1);
        wx = cam.position.x + _warmDir.x * 14.0;
        wy = cam.position.y + _warmDir.y * 14.0;
        wz = cam.position.z + _warmDir.z * 14.0;
      }
      _tmpV1.set(wx, wy, wz);
      _tmpQ1.identity();
      _tmpScale.set(0.05, 0.05, 0.05);
      _tmpMat4.compose(_tmpV1, _tmpQ1, _tmpScale);
      _tmpCol.setRGB(1, 0.85, 0.4);

      solidMesh.setMatrixAt(0, _tmpMat4);
      solidMesh.setColorAt(0, _tmpCol);
      solidMesh.count = 1;
      solidMesh.visible = true;
      solidMesh.instanceMatrix.needsUpdate = true;
      if (solidMesh.instanceColor) solidMesh.instanceColor.needsUpdate = true;

      flashParamArr[0] = 1.0;
      flashParamArr[1] = 0.2;
      flashParamArr[2] = 0.5;
      flashParamArr[3] = 1.0;
      flashMesh.setMatrixAt(0, _tmpMat4);
      flashMesh.setColorAt(0, _tmpCol);
      flashMesh.count = 1;
      flashMesh.visible = true;
      flashMesh.instanceMatrix.needsUpdate = true;
      flashParamAttr.needsUpdate = true;
      if (flashMesh.instanceColor) flashMesh.instanceColor.needsUpdate = true;

      smokeParamArr[0] = 0.5;
      smokeParamArr[1] = 0.4;
      smokeMesh.setMatrixAt(0, _tmpMat4);
      smokeMesh.setColorAt(0, _tmpCol);
      smokeMesh.count = 1;
      smokeMesh.visible = true;
      smokeMesh.instanceMatrix.needsUpdate = true;
      smokeParamAttr.needsUpdate = true;
      if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    } else if (isWarmupActive) {
      isWarmupActive = false;
      uploadGpuInstances();
    }
  }

  function setCallbacks(cbs = {}) {
    if (typeof cbs.hitTestWorld === "function") hitTestWorldCb = cbs.hitTestWorld;
    if (typeof cbs.raycastStaticBuildings === "function") raycastStaticBuildingsCb = cbs.raycastStaticBuildings;
    if (Array.isArray(cbs.buildingChunkMeshes)) {
      buildingChunkMeshes = cbs.buildingChunkMeshes;
      chunkSphereCache = null;
      chunkSphereCacheRef = null;
      chunkSphereCacheLen = -1;
    }
    if (cbs.heroGroup !== undefined) {
      heroGroup = cbs.heroGroup || null;
      heroSphereCache = null;
      heroSphereCacheGroup = null;
      heroSphereCacheChildLen = -1;
    }
    if (cbs.buildingDestruction !== undefined) buildingDestruction = cbs.buildingDestruction || null;
    if (cbs.pedSystem !== undefined) pedSystem = cbs.pedSystem || null;
    if (cbs.zombieHorde !== undefined) zombieHorde = cbs.zombieHorde || null;
    if (cbs.natureSystem !== undefined) natureSystem = cbs.natureSystem || null;
    if (typeof cbs.sampleSurface === "function") sampleSurfaceCb = cbs.sampleSurface;
    if (cbs.audio !== undefined) audio = cbs.audio || null;
    if (typeof cbs.onCameraShake === "function") onCameraShakeCb = cbs.onCameraShake;
    if (typeof cbs.onCrimeCommitted === "function") onCrimeCommittedCb = cbs.onCrimeCommitted;
    if (typeof cbs.onHitMarker === "function") onHitMarkerCb = cbs.onHitMarker;
    if (typeof cbs.onWeaponChange === "function") onWeaponChangeCb = cbs.onWeaponChange;
    if (typeof cbs.onWeaponFire === "function") onWeaponFireCb = cbs.onWeaponFire;
    if (typeof cbs.onExplosion === "function") onExplosionCb = cbs.onExplosion;
    if (typeof cbs.onExplosionDamage === "function") onExplosionDamageCb = cbs.onExplosionDamage;
  }

  function setOnExplosionDamage(fn) {
    onExplosionDamageCb = typeof fn === "function" ? fn : null;
  }

  function triggerExplosionVfx(pos, radius = 8.0, normal = null) {
    if (!pos) return;
    parseVec3(pos, _tmpV5, 0, 1, 0);
    const nx = normal && Number.isFinite(normal.x) ? normal.x : 0;
    const ny = normal && Number.isFinite(normal.y) ? normal.y : 1;
    const nz = normal && Number.isFinite(normal.z) ? normal.z : 0;
    spawnMassiveExplosionVfx(_tmpV5.x, _tmpV5.y, _tmpV5.z, radius, nx, ny, nz);
    const distToCam = camera && camera.position ? camera.position.distanceTo(_tmpV5) : 14.0;
    triggerAudio("car_explode", distToCam, 1.0);
    triggerShake(0.54, _tmpV5);
  }

  function getStats() {
    const activeDrawCalls =
      (solidMesh.visible ? 1 : 0) + (flashMesh.visible ? 1 : 0) + (smokeMesh.visible ? 1 : 0);
    return {
      weaponId: currentWeaponId,
      activeDrawCalls,
      maxDrawCalls: 3,
      solidInstances: activeSolidCount,
      flashInstances: activeFlashCount,
      smokeInstances: activeSmokeCount,
      activeRockets: countActiveRockets(),
      plantedC4: countPlantedC4(),
      totalShotsFired,
      totalHits,
      totalExplosions,
    };
  }

  function dispose() {
    blastFlashActive = false;
    blastFlashLight.intensity = 0.0;
    solidGeo.dispose();
    solidMat.dispose();
    flashGeo.dispose();
    flashMat.dispose();
    flashTex.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    smokeTex.dispose();
    if (group.parent) group.parent.remove(group);
  }

  return {
    group,
    selectWeapon,
    cycleWeapon,
    firePrimary,
    detonateC4,
    reload,
    refillAllAmmo,
    getAmmoSummary,
    setWeaponUpgrades,
    getWeaponUpgrades: () => ({ ...weaponUpgrades }),
    setOnExplosionDamage,
    triggerExplosionVfx,
    hitTestWorld,
    getWeaponState,
    getCatalog,
    update,
    setWarmup,
    setCallbacks,
    getStats,
    dispose,
  };
}

export const GtaWeapons = createGtaWeapons;
export default createGtaWeapons;
