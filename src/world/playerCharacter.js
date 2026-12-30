import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  PEDESTRIAN_ARCHETYPES,
  loadPedestrianTemplate,
  parsePedestrianGlbBuffer,
} from "./pedestrianRigLoader.js";

/**
 * Playable 3rd-Person GTA-5 Mixamo-Rigged Manhattan Protagonist Controller
 * (`src/world/playerCharacter.js`)
 * ----------------------------------------------------------------------------
 * - Loads our existing 2K PBR Mixamo-rigged character GLB
 *   (`/models/pedestrians/ped_streetwear_hoodie.glb`) via `GLTFLoader` +
 *   `MeshoptDecoder` + `SkeletonUtils.clone` (native +X forward -> +Z via
 *   `yawOffsetRad = -Math.PI/2`, horizontal root motion stripped from `walk`/`run`).
 * - Strict GPU Budget: <= 2 Draw Calls when active (1 character SkinnedMesh +
 *   at most 1 merged PBR 3D weapon mesh attached to `mixamorigRightHand`;
 *   1 DC on fists; 0 DCs when inactive!), 0 per-frame GC allocations,
 *   and `setWarmup(active, camera)` support for zero cold-entry ANGLE PSO hitches.
 * - Full GTA-5 On-Foot Physics & Over-the-Shoulder 3rd-Person Camera:
 *   * `WASD` movement relative to camera yaw, `Shift` sprint (7.2 m/s, walk 3.6 m/s),
 *     `Space` jump (vY = 6.2 m/s, gravity = 18.0 m/s^2).
 *   * Smooth mouse-look camera yaw & pitch (PointerLock OR drag/free mouse aim).
 *   * Right-Click ADS over-the-shoulder zoom spring lerp:
 *       Hip: dist = 4.2m, shoulder = +0.55m, fov = 58
 *       ADS: dist = 2.1m, shoulder = +0.68m, fov = 44
 *   * `sweepCameraArm` facade wall clamp (plus resolveCollision fallback march)
 *     so the camera NEVER clips inside buildings.
 *   * Multi-level surface grounding (streets, sidewalks, elevated viaducts, tunnels,
 *     bridges, collapsed voxel rubble), building wall collision, and waterfront
 *     seawall clamping via `tunnelsSystem`.
 */

const PROTAGONIST_ARCHETYPE_ID = "streetwear_hoodie";
const PROTAGONIST_GLB_URL = "/models/pedestrians/ped_streetwear_hoodie.glb";
const PROTAGONIST_HEIGHT_M = 1.78;
const PROTAGONIST_RADIUS_M = 0.42;

const WALK_SPEED = 4.6;
const SPRINT_SPEED = 8.8;
const AIM_WALK_SPEED = 3.0;
const JUMP_VELOCITY = 6.2;
const GRAVITY = 18.0;
const GROUND_ACCEL = 50.0;
const GROUND_DECEL = 44.0;
const AIR_ACCEL = 11.0;

const HIP_CAM_DIST = 4.2;
const HIP_SHOULDER = 0.55;
const HIP_FOV = 58.0;
const HIP_PIVOT_Y = 1.56;

const ADS_CAM_DIST = 2.1;
const ADS_SHOULDER = 0.68;
const ADS_FOV = 44.0;
const ADS_PIVOT_Y = 1.52;

const MIN_PITCH = -1.08;
const MAX_PITCH = 1.12;
const DEFAULT_RESTORE_FOV = 48.0;
const DEFAULT_RESTORE_NEAR = 0.85;
const FPS_EYE_HEIGHT = 1.62;
const FPS_HIP_FOV = 72.0;
const FPS_ADS_FOV = 50.0;
const FPS_NEAR = 0.12;
const TPS_NEAR = 0.35;

const VALID_WEAPONS = Object.freeze(["fists", "pistol", "rifle", "shotgun", "rpg", "c4"]);

// Zero-GC shared math temporaries
const _up = new THREE.Vector3(0, 1, 0);
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpV4 = new THREE.Vector3();
const _tmpFwd = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();
const _tmpQ1 = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpQ3 = new THREE.Quaternion();
const _tmpQ4 = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
const _warmDir = new THREE.Vector3();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function wrapAnglePi(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2.0;
  while (r < -Math.PI) r += Math.PI * 2.0;
  return r;
}

function isTypingInField() {
  if (typeof document === "undefined" || !document.activeElement) return false;
  const tag = document.activeElement.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement.isContentEditable;
}

// ============================================================================
// 1. PROCEDURAL VERTEX-COLORED 3D WEAPON & FALLBACK PROTAGONIST BUILDERS
//    (All weapon parts merged into 1 geometry per weapon -> strictly <= 1 weapon DC!)
// ============================================================================

function colorGeo(geo, hex, yShadeMin = 0.90, yShadeMax = 1.06, y0 = -0.15, y1 = 0.15) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;
  for (let i = 0; i < count; i++) {
    let s = 1.0;
    if (invSpan > 0 && yShadeMin !== yShadeMax) {
      const t = clamp((pos.getY(i) - y0) * invSpan, 0, 1);
      s = yShadeMin + (yShadeMax - yShadeMin) * t;
    }
    colors[i * 3] = Math.min(1, col.r * s);
    colors[i * 3 + 1] = Math.min(1, col.g * s);
    colors[i * 3 + 2] = Math.min(1, col.b * s);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function mergeParts(parts) {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function makeBox(w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return colorGeo(g, hex, 0.88, 1.08, y - h * 0.5, y + h * 0.5);
}

function makeCylZ(rTop, rBot, len, segs, x, y, z, hex) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs);
  g.rotateX(Math.PI * 0.5); // align cylinder axis along +Z (muzzle forward!)
  g.translate(x, y, z);
  return colorGeo(g, hex, 0.86, 1.08, y - Math.max(rTop, rBot), y + Math.max(rTop, rBot));
}

function makeConeZ(r, len, segs, x, y, z, hex, flip = false) {
  const g = new THREE.ConeGeometry(r, len, segs);
  g.rotateX(flip ? -Math.PI * 0.5 : Math.PI * 0.5);
  g.translate(x, y, z);
  return colorGeo(g, hex, 0.88, 1.1, y - r, y + r);
}

/**
 * Builds crisp procedural 3D meshes for all 5 visible weapons (fists = empty).
 * Every weapon faces strictly +Z with grip at local origin (0, 0, 0) and returns
 * its exact local muzzle tip coordinate for tracers/flashes/rockets!
 */
function buildWeaponArsenal() {
  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.48,
    envMapIntensity: 0.95,
  });

  const c4LedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0.35,
    emissive: new THREE.Color(0x550808),
    emissiveIntensity: 0.35,
  });

  const geometries = [];
  const meshes = {};
  const muzzleOffsets = {
    fists: new THREE.Vector3(0.0, 0.0, 0.14),
    pistol: new THREE.Vector3(0.0, 0.055, 0.24),
    rifle: new THREE.Vector3(0.0, 0.065, 0.72),
    shotgun: new THREE.Vector3(0.0, 0.06, 0.80),
    rpg: new THREE.Vector3(0.0, 0.08, 0.88),
    c4: new THREE.Vector3(0.0, 0.04, 0.18),
  };

  // 1) 9mm Tactical Pistol (grip at origin, barrel along +Z)
  {
    const parts = [
      makeBox(0.032, 0.040, 0.21, 0, 0.055, 0.08, 0x22272f), // slide
      makeBox(0.029, 0.022, 0.17, 0, 0.028, 0.065, 0x181c22), // frame
      makeBox(0.028, 0.105, 0.046, 0, -0.028, -0.004, 0x16191e, 0.22, 0, 0), // grip
      makeCylZ(0.009, 0.009, 0.05, 6, 0, 0.056, 0.20, 0x7b8694), // steel barrel tip
      makeBox(0.012, 0.010, 0.012, 0, 0.078, 0.175, 0xd9f99d), // tritium front sight
      makeBox(0.024, 0.010, 0.012, 0, 0.078, -0.015, 0x3b424d), // rear sight
      makeBox(0.010, 0.026, 0.042, 0, 0.008, 0.045, 0x1d2229), // trigger guard
    ];
    const geo = mergeParts(parts);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = "Weapon_Pistol";
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.pistol = mesh;
  }

  // 2) M4A1 Tactical Carbine (detailed 1-DC receiver split, vented M-LOK handguard, Picatinny rail teeth, EOTech sight, angled grip, crane stock)
  {
    const parts = [
      // Upper & lower receiver split + dust cover & forward assist
      makeBox(0.044, 0.036, 0.255, 0, 0.072, 0.085, 0x2a3038), // upper receiver
      makeBox(0.048, 0.034, 0.215, 0, 0.041, 0.075, 0x1e232a), // lower receiver
      makeBox(0.012, 0.016, 0.082, 0.024, 0.072, 0.11, 0x161a20), // ejection port dust cover
      makeCylZ(0.008, 0.008, 0.028, 6, 0.027, 0.068, 0.025, 0x3b424d), // forward assist
      makeBox(0.036, 0.010, 0.022, 0, 0.095, -0.026, 0x454e59), // charging handle latch
      // Vented cylindrical M-LOK handguard + top Picatinny rail teeth
      makeCylZ(0.024, 0.026, 0.26, 8, 0, 0.066, 0.325, 0x252b33), // free-float M-LOK shroud
      makeBox(0.024, 0.008, 0.45, 0, 0.092, 0.23, 0x323942), // continuous top rail base
      makeBox(0.026, 0.007, 0.016, 0, 0.098, 0.24, 0x454d58), // Picatinny lug 1
      makeBox(0.026, 0.007, 0.016, 0, 0.098, 0.29, 0x454d58), // Picatinny lug 2
      makeBox(0.026, 0.007, 0.016, 0, 0.098, 0.34, 0x454d58), // Picatinny lug 3
      makeBox(0.026, 0.007, 0.016, 0, 0.098, 0.39, 0x454d58), // Picatinny lug 4
      // Angled foregrip + textured grip panel accents
      makeBox(0.024, 0.044, 0.095, 0, 0.032, 0.31, 0x1a1e24, 0.32, 0, 0), // angled foregrip
      makeBox(0.006, 0.016, 0.14, -0.025, 0.066, 0.32, 0x14171b), // M-LOK slot strip L
      makeBox(0.006, 0.016, 0.14, 0.025, 0.066, 0.32, 0x14171b), // M-LOK slot strip R
      // Chrome-lined barrel + slotted birdcage flash hider + gas block
      makeCylZ(0.011, 0.013, 0.25, 8, 0, 0.066, 0.545, 0x171b20), // barrel
      makeBox(0.020, 0.032, 0.024, 0, 0.072, 0.445, 0x2f3640), // low-profile gas block
      makeCylZ(0.016, 0.014, 0.062, 8, 0, 0.066, 0.692, 0x525b68), // birdcage flash hider
      // Pistol grip, trigger guard & curved segmented 30-rd magazine
      makeBox(0.026, 0.118, 0.044, 0, -0.034, -0.004, 0x161a20, 0.27, 0, 0), // pistol grip
      makeBox(0.012, 0.008, 0.056, 0, 0.010, 0.064, 0x2c323b), // trigger guard
      makeBox(0.029, 0.088, 0.054, 0, -0.016, 0.145, 0x383e46, -0.10, 0, 0), // mag upper segment
      makeBox(0.028, 0.080, 0.052, 0, -0.082, 0.172, 0x2d333a, -0.34, 0, 0), // mag curved lower segment
      // Buffer tube & ribbed SOPMOD crane buttstock
      makeCylZ(0.018, 0.018, 0.20, 8, 0, 0.062, -0.135, 0x272d36), // buffer tube
      makeBox(0.042, 0.052, 0.14, 0, 0.066, -0.225, 0x20252c), // cheek weld spine
      makeBox(0.036, 0.088, 0.11, 0, 0.024, -0.235, 0x1b1f25, -0.18, 0, 0), // angled lower brace
      makeBox(0.044, 0.118, 0.018, 0, 0.030, -0.292, 0x121519), // rubberized buttpad
      // Open-window EOTech holographic sight + glowing micro red-dot center
      makeBox(0.038, 0.014, 0.092, 0, 0.103, 0.095, 0x1c2128), // EOTech base hood
      makeBox(0.006, 0.036, 0.068, -0.019, 0.124, 0.095, 0x282e37), // hood wall L
      makeBox(0.006, 0.036, 0.068, 0.019, 0.124, 0.095, 0x282e37), // hood wall R
      makeBox(0.044, 0.006, 0.072, 0, 0.143, 0.095, 0x2d343e), // hood bridge top
      makeBox(0.005, 0.005, 0.005, 0, 0.124, 0.098, 0xff2e2e), // micro red-dot reticle!
      // Flip-up iron front sight post
      makeBox(0.014, 0.032, 0.018, 0, 0.108, 0.445, 0x353d47),
    ];
    const geo = mergeParts(parts);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = "Weapon_Rifle";
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.rifle = mesh;
  }

  // 3) 12-Gauge Pump Shotgun (steel barrel + under-tube + walnut pump forend + stock)
  {
    const parts = [
      makeBox(0.048, 0.064, 0.22, 0, 0.052, 0.09, 0x252a32), // receiver
      makeCylZ(0.015, 0.016, 0.58, 6, 0, 0.066, 0.49, 0x3a414c), // upper 12ga barrel
      makeCylZ(0.013, 0.013, 0.46, 6, 0, 0.036, 0.42, 0x2a3038), // under-barrel mag tube
      makeCylZ(0.025, 0.025, 0.21, 6, 0, 0.032, 0.36, 0x6b3e26), // walnut pump forend
      makeBox(0.038, 0.056, 0.16, 0, 0.022, -0.09, 0x633822, 0.24, 0, 0), // wooden stock wrist
      makeBox(0.042, 0.115, 0.17, 0, -0.008, -0.23, 0x5c331e), // stock butt
      makeBox(0.044, 0.118, 0.022, 0, -0.008, -0.32, 0x171a1f), // recoil pad
    ];
    const geo = mergeParts(parts);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = "Weapon_Shotgun";
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.shotgun = mesh;
  }

  // 4) RPG-7 Rocket Launcher with Olive-Drab PG-7V Warhead Cone!
  {
    const parts = [
      makeCylZ(0.032, 0.032, 1.02, 8, 0, 0.08, 0.04, 0x3b4440), // main launch tube
      makeCylZ(0.040, 0.040, 0.38, 8, 0, 0.08, 0.02, 0x7c4d2b), // wood heat-shield grip sleeve
      makeConeZ(0.058, 0.16, 8, 0, 0.08, -0.51, 0x2d3338, false), // rear venturi exhaust flare
      makeCylZ(0.046, 0.036, 0.07, 8, 0, 0.08, 0.56, 0x272d32), // muzzle collar
      // Iconic PG-7V olive-drab bulbous warhead protruding from muzzle!
      makeCylZ(0.026, 0.024, 0.14, 8, 0, 0.08, 0.64, 0x4c5d3a), // warhead neck
      makeConeZ(0.062, 0.11, 8, 0, 0.08, 0.72, 0x56693e, true), // warhead rear flare
      makeConeZ(0.062, 0.22, 8, 0, 0.08, 0.87, 0x5d7244, false), // warhead nose cone
      makeCylZ(0.011, 0.014, 0.06, 6, 0, 0.08, 0.99, 0xa8b2ba), // piezoelectric impact fuze tip
      // Dual pistol grips + iron/optical sight
      makeBox(0.028, 0.11, 0.044, 0, -0.005, 0.12, 0x2b231c, 0.20, 0, 0), // front firing grip
      makeBox(0.026, 0.10, 0.040, 0, -0.005, -0.08, 0x2b231c, 0.12, 0, 0), // rear support grip
      makeBox(0.026, 0.068, 0.075, -0.042, 0.125, 0.22, 0x252b31), // PGO-7 side optic
    ];
    const geo = mergeParts(parts);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, sharedMat);
    mesh.name = "Weapon_RPG7";
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.rpg = mesh;
  }

  // 5) Sticky C4 Remote Demolition Pack + Red LED Detonator
  {
    const parts = [
      makeBox(0.11, 0.055, 0.16, 0, 0.03, 0.06, 0x7a765a), // olive/tan C4 explosive brick
      makeBox(0.116, 0.016, 0.032, 0, 0.03, 0.02, 0x1e2228), // black strap 1
      makeBox(0.116, 0.016, 0.032, 0, 0.03, 0.10, 0x1e2228), // black strap 2
      makeBox(0.055, 0.018, 0.068, 0, 0.064, 0.06, 0x2b313a), // digital receiver module
      makeBox(0.022, 0.010, 0.022, 0.015, 0.074, 0.075, 0xff2b2b), // bright red armed LED
      makeCylZ(0.004, 0.004, 0.08, 5, -0.02, 0.07, 0.12, 0x9aa4b0), // mini antenna
    ];
    const geo = mergeParts(parts);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, c4LedMat);
    mesh.name = "Weapon_C4";
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    meshes.c4 = mesh;
  }

  return {
    meshes,
    muzzleOffsets,
    sharedMat,
    c4LedMat,
    geometries,
  };
}

/**
 * Lean 1-DC procedural streetwear hoodie fallback mesh (shown ONLY until the 2K PBR
 * Mixamo GLB resolves asynchronously, then permanently hidden -> 0 duplicate DCs!).
 */
function buildFallbackProtagonistMesh() {
  const parts = [
    // Sneakers + Jeans
    makeBox(0.12, 0.08, 0.24, -0.10, 0.04, 0.03, 0xd8dde4),
    makeBox(0.12, 0.08, 0.24, 0.10, 0.04, 0.03, 0xd8dde4),
    makeBox(0.14, 0.78, 0.16, -0.10, 0.47, 0.0, 0x222c3a),
    makeBox(0.14, 0.78, 0.16, 0.10, 0.47, 0.0, 0x222c3a),
    // Streetwear Hoodie Torso + Arms
    makeBox(0.42, 0.62, 0.24, 0.0, 1.15, 0.0, 0x3b4858),
    makeBox(0.12, 0.56, 0.12, -0.27, 1.13, 0.02, 0x364352),
    makeBox(0.12, 0.56, 0.12, 0.27, 1.13, 0.02, 0x364352),
    // Head + Hood Collar
    makeBox(0.22, 0.24, 0.22, 0.0, 1.60, 0.01, 0xc89a78),
    makeBox(0.25, 0.14, 0.24, 0.0, 1.67, -0.02, 0x282d35),
  ];
  const geo = mergeParts(parts);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "ProtagonistFallbackMesh";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return { mesh, geo, mat };
}

// ============================================================================
// 2. PLAYABLE 3RD-PERSON PROTAGONIST FACTORY
// ============================================================================

export function createPlayerCharacter(options = {}) {
  const scene = options.scene || null;
  const camera = options.camera || null;
  const domElement = options.domElement || null;

  let sampleSurfaceCb = typeof options.sampleSurface === "function" ? options.sampleSurface : null;
  let resolveCollisionCb = typeof options.resolveCollision === "function" ? options.resolveCollision : null;
  let sweepCameraArmCb = typeof options.sweepCameraArm === "function" ? options.sweepCameraArm : null;
  let tunnelsSystem = options.tunnelsSystem || null;
  let buildingDestruction = options.buildingDestruction || null;
  let onDamageCb = typeof options.onDamage === "function" ? options.onDamage : null;
  let onDeathCb = typeof options.onDeath === "function" ? options.onDeath : null;
  let onModeChangeCb = typeof options.onModeChange === "function" ? options.onModeChange : null;

  // Scene hierarchy
  const rootGroup = new THREE.Group();
  rootGroup.name = "GTA_PlayerCharacterRoot";
  rootGroup.visible = false;
  if (scene) scene.add(rootGroup);

  const actorPivot = new THREE.Group();
  actorPivot.name = "ProtagonistActorPivot";
  actorPivot.rotation.order = "YXZ";
  rootGroup.add(actorPivot);

  // Instant 1-DC fallback until GLB finishes loading
  const fallback = buildFallbackProtagonistMesh();
  actorPivot.add(fallback.mesh);

  // Attached 3D weapon mount (re-parented directly to mixamorigRightHand once GLB loads!)
  const weaponArsenal = buildWeaponArsenal();
  const weaponMount = new THREE.Group();
  weaponMount.name = "ProtagonistWeaponMount";
  weaponMount.position.set(-0.27, 1.05, 0.12);
  for (let i = 0; i < VALID_WEAPONS.length; i++) {
    const m = weaponArsenal.meshes[VALID_WEAPONS[i]];
    if (m) weaponMount.add(m);
  }
  actorPivot.add(weaponMount);

  // Camera-locked 1-DC FPS weapon viewmodel (shares exact geometry & materials from weaponArsenal!)
  const fpsWeaponRoot = new THREE.Group();
  fpsWeaponRoot.name = "ProtagonistFPSWeaponRoot";
  fpsWeaponRoot.visible = false;
  rootGroup.add(fpsWeaponRoot);
  const fpsWeaponMount = new THREE.Group();
  fpsWeaponMount.name = "ProtagonistFPSWeaponMount";
  fpsWeaponRoot.add(fpsWeaponMount);
  const fpsWeaponMeshes = {};
  for (let i = 0; i < VALID_WEAPONS.length; i++) {
    const id = VALID_WEAPONS[i];
    if (id === "fists") continue;
    const src = weaponArsenal.meshes[id];
    if (!src) continue;
    const fm = new THREE.Mesh(src.geometry, src.material);
    fm.name = `ProtagonistFPSWeapon_${id}`;
    fm.castShadow = false;
    fm.receiveShadow = false;
    fm.frustumCulled = false;
    fm.renderOrder = 50;
    fm.visible = false;
    fpsWeaponMount.add(fm);
    fpsWeaponMeshes[id] = fm;
  }

  // Mixamo rig state (populated asynchronously when GLB resolves)
  let rigLoaded = false;
  let rigPivot = null;
  let rigScene = null;
  let rigSkinnedMesh = null;
  let rigMaterial = null;
  let rigNormScale = 1.75;
  let rigWalkSpeed = 1.15;
  let rigRunSpeed = 4.15;
  let mixer = null;
  let walkAction = null;
  let runAction = null;
  let idlePoseBlend = 1.0;
  let airBlend = 0.0;
  let landAbsorb = 0.0;
  let poseSlots = [];
  let idleHipsPos = new THREE.Vector3();
  let locoHipsPos = new THREE.Vector3();
  const bones = {
    hips: null,
    spine: null,
    spine1: null,
    spine2: null,
    neck: null,
    head: null,
    rightShoulder: null,
    rightArm: null,
    rightForeArm: null,
    rightHand: null,
    leftShoulder: null,
    leftArm: null,
    leftForeArm: null,
    leftHand: null,
    leftUpLeg: null,
    rightUpLeg: null,
    leftLeg: null,
    rightLeg: null,
    leftFoot: null,
    rightFoot: null,
    leftToeBase: null,
    rightToeBase: null,
  };

  // Gameplay & physics state
  let active = false;
  let disposed = false;
  let isWarmupActive = false;

  let posX = Number.isFinite(options.startX) ? options.startX : 28.0;
  let posY = Number.isFinite(options.startY) ? options.startY : 12.0;
  let posZ = Number.isFinite(options.startZ) ? options.startZ : -10.0;
  let velX = 0.0;
  let velY = 0.0;
  let velZ = 0.0;

  let bodyYaw = Number.isFinite(options.startYaw) ? options.startYaw : 0.0;
  let camYaw = bodyYaw;
  let camPitch = -0.06;

  let isGrounded = true;
  let isSprinting = false;
  let coyoteTimer = 0.0;
  let jumpBufferTimer = 0.0;

  let onElevated = false;
  let inTunnel = false;
  let tunnelCeilingY = Infinity;
  let surfaceType = "sidewalk";

  // Health & Armor
  let hp = 100;
  let armor = 100;

  // Combat, Weapon & Camera Spring state
  let weaponId = "fists";
  let rmbHeld = false;
  let mmbDragHeld = false;
  let forcedAiming = false;
  let isAiming = false;
  let adsBlend = 0.0;
  let viewMode = options.viewMode === "fps" ? "fps" : "tps";
  let fpsBobPhase = 0.0;
  let fireStanceTimer = 0.0;
  let recoilKick = 0.0;
  let meleeTimer = 0.0;
  let camShake = 0.0;
  let camArmScale = 1.0;
  let camSnapped = false;
  let currentFov = HIP_FOV;
  let idleClock = 0.0;
  let animRunBlend = 0.0;

  // Mouse / PointerLock / Drag state
  let pointerLocked = false;
  let dragLookActive = false;
  let hasLastPointerPos = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Input flags (keyboard + programmatic override)
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    turnLeft: false,
    turnRight: false,
  };
  let progInputActive = false;
  const progInput = {
    moveForward: 0,
    moveRight: 0,
    sprint: false,
    jump: false,
    aiming: false,
  };

  // Pre-allocated zero-GC state & helper outputs
  const _forwardDir = new THREE.Vector3(0, 0, 1);
  const _aimOrigin = new THREE.Vector3();
  const _aimDir = new THREE.Vector3(0, 0, 1);
  const _muzzlePos = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _camLook = new THREE.Vector3();
  const _camPivot = new THREE.Vector3();
  const _camSmoothPivot = new THREE.Vector3();
  const _colScratch = {
    hit: false,
    x: 0,
    z: 0,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    maxPen: 0,
  };
  const _surfScratch = {
    y: 0,
    groundY: 0,
    onElevated: false,
    inTube: false,
    ceilingY: Infinity,
    type: "sidewalk",
  };

  const _state = {
    active: false,
    x: posX,
    y: posY,
    z: posZ,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: bodyYaw,
    pitch: camPitch,
    camYaw,
    camPitch,
    speed: 0,
    isSprinting: false,
    isAiming: false,
    isGrounded: true,
    hp: 100,
    armor: 100,
    weaponId: "fists",
    forwardDir: _forwardDir,
    aimOrigin: _aimOrigin,
    aimDir: _aimDir,
    muzzlePos: _muzzlePos,
    adsBlend: 0,
    viewMode,
    onElevated: false,
    inTunnel: false,
    surfaceType: "sidewalk",
  };

  // ==========================================================================
  // MIXAMO GLB INSTALLATION & ASYNC LOADING
  // ==========================================================================

  function installTemplate(tpl) {
    if (!tpl || !tpl.scene || disposed) return false;

    // Clean up any prior rig
    if (rigPivot && rigPivot.parent) {
      rigPivot.parent.remove(rigPivot);
    }

    rigNormScale = tpl.normScale || PROTAGONIST_HEIGHT_M / Math.max(0.1, tpl.rawHeight || 1.0);
    // Scale slightly to heroic 1.78m GTA protagonist stature
    const heightBoost = PROTAGONIST_HEIGHT_M / Math.max(1.5, tpl.baseHeightM || 1.75);
    rigNormScale *= heightBoost;
    rigWalkSpeed = Math.max(0.6, (tpl.walkSpeed1m || 0.658) * rigNormScale);
    rigRunSpeed = Math.max(2.0, (tpl.runSpeed1m || 2.367) * rigNormScale);

    rigPivot = new THREE.Group();
    rigPivot.name = "ProtagonistMixamoPivot";
    rigPivot.rotation.y = Number.isFinite(tpl.yawOffsetRad) ? tpl.yawOffsetRad : -Math.PI * 0.5;
    rigPivot.position.y = (-(tpl.rawMinY || 0) + (tpl.yFootOffset || 0.025)) * rigNormScale;
    rigPivot.scale.setScalar(rigNormScale);

    rigScene = SkeletonUtils.clone(tpl.scene);
    rigPivot.add(rigScene);

    // Clear bone references & pose caches before scanning
    for (const k of Object.keys(bones)) bones[k] = null;
    poseSlots = [];
    rigSkinnedMesh = null;
    rigMaterial = null;

    rigScene.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        rigSkinnedMesh = obj;
        if (obj.material && typeof obj.material.clone === "function") {
          rigMaterial = obj.material.clone();
          obj.material = rigMaterial;
        } else {
          rigMaterial = obj.material;
        }
        obj.castShadow = false;
        obj.receiveShadow = true;
        obj.frustumCulled = false; // Always visible when protagonist mode is active
        obj.visible = true;
      } else if (obj.isBone) {
        const n = obj.name;
        const isArmOrHand = /(shoulder|arm|hand)/i.test(n);
        // Cache clean bind/rest local quaternion BEFORE mixer runs:
        // Lower body, spine, neck & head start from upright level bind pose!
        poseSlots.push({
          bone: obj,
          isArmOrHand,
          idleQuat: obj.quaternion.clone(),
          locoQuat: obj.quaternion.clone(),
        });
        if (n === "mixamorigHips") bones.hips = obj;
        else if (n === "mixamorigSpine") bones.spine = obj;
        else if (n === "mixamorigSpine1") bones.spine1 = obj;
        else if (n === "mixamorigSpine2") bones.spine2 = obj;
        else if (n === "mixamorigNeck") bones.neck = obj;
        else if (n === "mixamorigHead") bones.head = obj;
        else if (n === "mixamorigRightShoulder") bones.rightShoulder = obj;
        else if (n === "mixamorigRightArm") bones.rightArm = obj;
        else if (n === "mixamorigRightForeArm") bones.rightForeArm = obj;
        else if (n === "mixamorigRightHand") bones.rightHand = obj;
        else if (n === "mixamorigLeftShoulder") bones.leftShoulder = obj;
        else if (n === "mixamorigLeftArm") bones.leftArm = obj;
        else if (n === "mixamorigLeftForeArm") bones.leftForeArm = obj;
        else if (n === "mixamorigLeftHand") bones.leftHand = obj;
        else if (n === "mixamorigLeftUpLeg") bones.leftUpLeg = obj;
        else if (n === "mixamorigRightUpLeg") bones.rightUpLeg = obj;
        else if (n === "mixamorigLeftLeg") bones.leftLeg = obj;
        else if (n === "mixamorigRightLeg") bones.rightLeg = obj;
        else if (n === "mixamorigLeftFoot") bones.leftFoot = obj;
        else if (n === "mixamorigRightFoot") bones.rightFoot = obj;
        else if (n === "mixamorigLeftToeBase") bones.leftToeBase = obj;
        else if (n === "mixamorigRightToeBase") bones.rightToeBase = obj;
      }
    });

    // Capture bind-pose hips position (level two-foot stance) before mixer touches it
    if (bones.hips) {
      idleHipsPos.copy(bones.hips.position);
      locoHipsPos.copy(bones.hips.position);
    }

    // Attach 3D weapon mount directly onto mixamorigRightHand (compensating for rigNormScale!)
    if (bones.rightHand) {
      const invScale = 1.0 / Math.max(0.1, rigNormScale);
      weaponMount.scale.setScalar(invScale);
      weaponMount.position.set(0.0, 0.045, 0.01);
      weaponMount.rotation.set(0, 0, 0);
      bones.rightHand.add(weaponMount);
    }

    mixer = new THREE.AnimationMixer(rigScene);
    walkAction = tpl.walkClip ? mixer.clipAction(tpl.walkClip) : null;
    runAction = tpl.runClip ? mixer.clipAction(tpl.runClip) : null;
    if (walkAction) {
      walkAction.setLoop(THREE.LoopRepeat, Infinity);
      walkAction.enabled = true;
      walkAction.setEffectiveWeight(1.0);
      walkAction.setEffectiveTimeScale(0.0);
      walkAction.play();
    }
    if (runAction) {
      runAction.setLoop(THREE.LoopRepeat, Infinity);
      runAction.enabled = true;
      runAction.setEffectiveWeight(0.0);
      runAction.setEffectiveTimeScale(1.0);
      runAction.play();
    }

    // Ensure full-speed runClip & blended walk/run toe-off frames clear the sidewalk cleanly
    // (yFootOffset only sampled 6 frames of walkClip!) BEFORE planting calibrated idleHipsPos at y = 0.000m.
    if (runAction && tpl.runClip && rigSkinnedMesh && rigSkinnedMesh.skeleton) {
      const posAttr = rigSkinnedMesh.geometry && rigSkinnedMesh.geometry.getAttribute("position");
      if (posAttr && posAttr.count > 0) {
        const dur = Math.max(0.05, tpl.runClip.duration || 1.0);
        if (walkAction) walkAction.setEffectiveWeight(0.25);
        runAction.setEffectiveWeight(0.75);
        runAction.setEffectiveTimeScale(1.0);
        let minRunShoeY = Infinity;
        const step = Math.max(1, Math.floor(posAttr.count / 360));
        for (let s = 0; s < 16; s++) {
          mixer.setTime((s / 16) * dur);
          rigPivot.updateMatrixWorld(true);
          rigSkinnedMesh.skeleton.update();
          for (let i = 0; i < posAttr.count; i += step) {
            _tmpV1.fromBufferAttribute(posAttr, i);
            if (_tmpV1.y > 0.25) continue;
            rigSkinnedMesh.applyBoneTransform(i, _tmpV1);
            _tmpV1.applyMatrix4(rigSkinnedMesh.matrixWorld);
            if (_tmpV1.y < minRunShoeY) minRunShoeY = _tmpV1.y;
          }
        }
        if (Number.isFinite(minRunShoeY) && minRunShoeY < -0.015) {
          rigPivot.position.y += clamp(-minRunShoeY - 0.012, 0.0, 0.07);
        }
        // Reset mixer cleanly back to walk frame 0
        runAction.setEffectiveWeight(0.0);
        if (walkAction) {
          walkAction.setEffectiveWeight(1.0);
          walkAction.setEffectiveTimeScale(0.0);
        }
        mixer.setTime(0.0);
      }
    }

    // Calibrate clean GTA standing idle pose BEFORE attaching rigPivot to actorPivot!
    // Unattached rigPivot world space IS exact 1:1 character-local space (+Z fwd, +Y up, +X left),
    // making calibration 100% immune to setWarmup(scale=0.02) or enterMode(pos,yaw) race timing!
    rigPivot.updateMatrixWorld(true);
    mixer.update(0.0);
    rigPivot.updateMatrixWorld(true);

    // Snapshot clean initial walk frame 0 into locoQuat / locoHipsPos (incl. all 30 constant finger tracks!)
    // and adopt relaxed walk frame 0 arms/hands into idleQuat while keeping upright bind torso/legs.
    for (let i = 0; i < poseSlots.length; i++) {
      const slot = poseSlots[i];
      slot.locoQuat.copy(slot.bone.quaternion);
      if (slot.isArmOrHand) {
        slot.idleQuat.copy(slot.bone.quaternion);
      }
      slot.bone.quaternion.copy(slot.idleQuat);
    }
    if (bones.hips) {
      locoHipsPos.copy(bones.hips.position);
      bones.hips.position.copy(idleHipsPos);
    }

    // Refine wide splayed A-pose bind legs into a natural narrow-stance GTA upright standing pose
    // (knees & toes aligned cleanly forward +Z, feet planted strictly level idleFootDiffY = 0.000m)
    // and balance the walk-frame-0 arms symmetrically at his sides.
    const setIdleLegPose = (upBone, legBone, sideSign, kneeFlexRad) => {
      if (!upBone || !legBone) return;
      const sinF = Math.sin(kneeFlexRad);
      const cosF = Math.cos(kneeFlexRad);
      _tmpV3.set(sideSign * 0.055, -0.996 * cosF, 0.055 + 0.996 * sinF).normalize();
      blendBoneAxisToward(upBone, _tmpV3, 1.0);
      _tmpV3.set(sideSign * 0.025, -0.996 * cosF, -0.075 - 0.996 * sinF).normalize();
      blendBoneAxisToward(legBone, _tmpV3, 1.0);
    };

    rigPivot.updateMatrixWorld(true);
    setIdleLegPose(bones.leftUpLeg, bones.leftLeg, 1.0, 0.0);
    setIdleLegPose(bones.rightUpLeg, bones.rightLeg, -1.0, 0.0);

    // Compensate tiny anatomical bone-length asymmetry between L/R thighs in the Tripo GLB
    // via an exact micro-knee-softening solve so BOTH feet sit strictly level (idleFootDiffY = 0.000m)!
    if (bones.leftFoot && bones.rightFoot && bones.leftUpLeg && bones.rightUpLeg && bones.leftLeg && bones.rightLeg) {
      rigPivot.updateMatrixWorld(true);
      bones.leftFoot.getWorldPosition(_tmpV1);
      bones.rightFoot.getWorldPosition(_tmpV2);
      const yDiff = _tmpV2.y - _tmpV1.y; // > 0 means left leg reaches lower (longer)
      if (Math.abs(yDiff) > 0.0005) {
        const lowerIsLeft = yDiff > 0;
        const targetY = lowerIsLeft ? _tmpV2.y : _tmpV1.y;
        const adjUp = lowerIsLeft ? bones.leftUpLeg : bones.rightUpLeg;
        const adjLeg = lowerIsLeft ? bones.leftLeg : bones.rightLeg;
        const adjFoot = lowerIsLeft ? bones.leftFoot : bones.rightFoot;
        const adjSign = lowerIsLeft ? 1.0 : -1.0;
        let lo = 0.0;
        let hi = 0.28;
        for (let iter = 0; iter < 10; iter++) {
          const mid = (lo + hi) * 0.5;
          setIdleLegPose(adjUp, adjLeg, adjSign, mid);
          rigPivot.updateMatrixWorld(true);
          adjFoot.getWorldPosition(_tmpV1);
          if (_tmpV1.y < targetY) lo = mid;
          else hi = mid;
        }
        setIdleLegPose(adjUp, adjLeg, adjSign, (lo + hi) * 0.5);
      }
    }

    // Align left & right feet to point naturally forward (~5 deg turnout) with identical level sole height
    const alignStandingFoot = (footBone, toeBone, sideSign) => {
      if (!footBone || !footBone.parent || !toeBone) return;
      rigPivot.updateMatrixWorld(true);
      footBone.getWorldPosition(_tmpV1);
      toeBone.getWorldPosition(_tmpV2);
      _tmpV2.sub(_tmpV1);
      const horizLen = Math.hypot(_tmpV2.x, _tmpV2.z);
      if (horizLen > 1e-4) {
        const curYaw = Math.atan2(_tmpV2.x, _tmpV2.z);
        const tgtYaw = sideSign * 0.09; // ~5.2 deg natural outward stance
        const dYaw = clamp(wrapAnglePi(tgtYaw - curYaw), -0.65, 0.65);
        applyWorldAxisRotation(footBone, _up, dYaw, true);
      }
      // Level foot pitch so both ankle->toe drops match identically (flat sneaker sole on sidewalk!)
      footBone.getWorldPosition(_tmpV1);
      toeBone.getWorldPosition(_tmpV2);
      _tmpV2.sub(_tmpV1);
      const len = _tmpV2.length();
      if (len > 1e-4) {
        const curPitch = Math.asin(clamp(_tmpV2.y / len, -0.95, 0.95));
        const targetPitch = -0.65; // matches natural Mixamo ankle-to-toe sole angle
        const dPitch = clamp(targetPitch - curPitch, -0.35, 0.35);
        _tmpRight.set(-1, 0, 0);
        applyWorldAxisRotation(footBone, _tmpRight, dPitch, true);
      }
    };
    alignStandingFoot(bones.leftFoot, bones.leftToeBase, 1.0);
    alignStandingFoot(bones.rightFoot, bones.rightToeBase, -1.0);

    // Symmetrically relax walk-frame-0 arms at the sides (eliminates frozen mid-stride arm swing in idle!)
    if (bones.leftArm) {
      _tmpV3.set(0.20, -0.978, 0.02).normalize();
      blendBoneAxisToward(bones.leftArm, _tmpV3, 0.78);
    }
    if (bones.leftForeArm) {
      _tmpV3.set(0.10, -0.985, 0.14).normalize();
      blendBoneAxisToward(bones.leftForeArm, _tmpV3, 0.72);
    }
    if (bones.rightArm) {
      _tmpV3.set(-0.20, -0.978, 0.02).normalize();
      blendBoneAxisToward(bones.rightArm, _tmpV3, 0.78);
    }
    if (bones.rightForeArm) {
      _tmpV3.set(-0.10, -0.985, 0.14).normalize();
      blendBoneAxisToward(bones.rightForeArm, _tmpV3, 0.72);
    }

    // Plant calibrated idle sneaker soles dead flush on y = 0.000m (zero floating, zero sinking!)
    rigPivot.updateMatrixWorld(true);
    if (bones.hips && rigSkinnedMesh && rigSkinnedMesh.skeleton) {
      rigSkinnedMesh.skeleton.update();
      const posAttr = rigSkinnedMesh.geometry && rigSkinnedMesh.geometry.getAttribute("position");
      if (posAttr && posAttr.count > 0) {
        let minShoeY = Infinity;
        const step = Math.max(1, Math.floor(posAttr.count / 900));
        for (let i = 0; i < posAttr.count; i += step) {
          _tmpV1.fromBufferAttribute(posAttr, i);
          if (_tmpV1.y > 0.25) continue;
          rigSkinnedMesh.applyBoneTransform(i, _tmpV1);
          _tmpV1.applyMatrix4(rigSkinnedMesh.matrixWorld);
          if (_tmpV1.y < minShoeY) minShoeY = _tmpV1.y;
        }
        if (Number.isFinite(minShoeY)) {
          const liftLocal = -minShoeY / Math.max(0.1, rigNormScale);
          idleHipsPos.y += clamp(liftLocal, -0.06, 0.06);
          bones.hips.position.copy(idleHipsPos);
        }
      }
    }

    // Freeze calibrated narrow-stance upright standing pose into idleQuat across ALL 65 bones!
    for (let i = 0; i < poseSlots.length; i++) {
      const slot = poseSlots[i];
      slot.idleQuat.copy(slot.bone.quaternion);
    }

    // Now safely attach calibrated rigPivot onto actorPivot
    actorPivot.add(rigPivot);
    idlePoseBlend = 1.0;
    airBlend = 0.0;
    landAbsorb = 0.0;

    // Hide fallback silhouette permanently once real 2K PBR Mixamo character is installed!
    fallback.mesh.visible = false;
    rigLoaded = true;
    syncWeaponVisibility();
    actorPivot.updateMatrixWorld(true);
    return true;
  }

  const baseSpec =
    PEDESTRIAN_ARCHETYPES.find((a) => a.id === PROTAGONIST_ARCHETYPE_ID) || {
      id: PROTAGONIST_ARCHETYPE_ID,
      url: PROTAGONIST_GLB_URL,
      baseHeightM: 1.75,
      yawOffsetRad: -Math.PI * 0.5,
      walkSpeed1m: 0.658,
      runSpeed1m: 2.367,
    };

  let loadStarted = false;
  let readyPromise = Promise.resolve(false);
  function ensureLoaded() {
    if (rigLoaded) return Promise.resolve(true);
    if (loadStarted) return readyPromise;
    if (typeof window === "undefined" || typeof fetch !== "function") return Promise.resolve(false);
    loadStarted = true;
    readyPromise = loadPedestrianTemplate({ ...baseSpec, url: options.modelUrl || PROTAGONIST_GLB_URL })
      .then((tpl) => (tpl ? installTemplate(tpl) : false))
      .catch(() => {
        loadStarted = false;
        return false;
      });
    return readyPromise;
  }
  if (options.autoLoad !== false) {
    ensureLoaded();
  }

  async function loadFromBuffer(arrayBuffer) {
    if (!arrayBuffer) return false;
    const tpl = await parsePedestrianGlbBuffer(arrayBuffer, baseSpec);
    return tpl ? installTemplate(tpl) : false;
  }

  // ==========================================================================
  // SURFACE, COLLISION & WATERFRONT QUERIES (ZERO GC!)
  // ==========================================================================

  function querySurface(x, z, curY, out) {
    let sy = 0.44;
    let gy = 0.0;
    let elev = false;
    let inTube = false;
    let ceilY = Infinity;
    let sType = "sidewalk";

    if (sampleSurfaceCb) {
      const res = sampleSurfaceCb(x, z, curY);
      if (typeof res === "number" && Number.isFinite(res)) {
        sy = res;
        gy = res;
      } else if (res && typeof res === "object") {
        const yVal = Number.isFinite(res.y)
          ? res.y
          : Number.isFinite(res.surfaceY)
          ? res.surfaceY
          : Number.isFinite(res.groundY)
          ? res.groundY
          : 0.44;
        sy = yVal;
        gy = Number.isFinite(res.groundY) ? res.groundY : yVal;
        elev = Boolean(res.onElevated || res.onElevatedDeck || res.isBridge);
        inTube = Boolean(res.inTube || res.inTunnel);
        ceilY = Number.isFinite(res.ceilingY) ? res.ceilingY : Infinity;
        sType = res.type || (res.isSidewalk ? "sidewalk" : elev ? "elevated" : "road");
      }
    }

    // Tunnel deck / sunken ramp override (when tunnelsSystem is attached directly)
    if (tunnelsSystem && typeof tunnelsSystem.sampleTunnelHeight === "function" && !elev) {
      const tRes = tunnelsSystem.sampleTunnelHeight(x, z, curY);
      if (tRes && tRes.onTunnel && Number.isFinite(tRes.y)) {
        sy = tRes.y;
        inTube = Boolean(tRes.inTube);
        ceilY = Number.isFinite(tRes.ceilingY) ? tRes.ceilingY : Infinity;
        sType = inTube ? "tunnel" : "tunnel_ramp";
      }
    }

    // Collapsed voxel rubble mound surface override!
    if (buildingDestruction && typeof buildingDestruction.sampleRubbleHeight === "function" && !elev) {
      const rub = buildingDestruction.sampleRubbleHeight(x, z);
      if (rub && rub.onRubble && Number.isFinite(rub.y) && rub.y > sy - 0.15) {
        sy = rub.y;
        sType = "rubble";
      }
    }

    out.y = Number.isFinite(sy) ? sy : 0.44;
    out.groundY = Number.isFinite(gy) ? gy : out.y;
    out.onElevated = elev;
    out.inTube = inTube;
    out.ceilingY = ceilY;
    out.type = sType;
    return out;
  }

  function applyWallAndWaterfrontCollisions() {
    // 1) Injected building / prop collision resolver (bypasses collapsed voxel lots!)
    if (resolveCollisionCb) {
      for (let iter = 0; iter < 2; iter++) {
        _colScratch.hit = false;
        _colScratch.x = posX;
        _colScratch.z = posZ;
        _colScratch.pushX = 0;
        _colScratch.pushZ = 0;
        _colScratch.nx = 0;
        _colScratch.nz = 0;

        const res = resolveCollisionCb(posX, posZ, PROTAGONIST_RADIUS_M, posY, _colScratch);
        let hit = false;
        let px = 0;
        let pz = 0;
        let nx = 0;
        let nz = 0;

        if (res && typeof res === "object") {
          hit = Boolean(res.hit);
          if (Number.isFinite(res.pushX) && Number.isFinite(res.pushZ)) {
            px = res.pushX;
            pz = res.pushZ;
          } else if (Number.isFinite(res.x) && Number.isFinite(res.z)) {
            px = res.x - posX;
            pz = res.z - posZ;
          }
          nx = Number.isFinite(res.nx) ? res.nx : px;
          nz = Number.isFinite(res.nz) ? res.nz : pz;
        } else if (res === true || _colScratch.hit) {
          hit = true;
          px = _colScratch.pushX;
          pz = _colScratch.pushZ;
          nx = _colScratch.nx || px;
          nz = _colScratch.nz || pz;
        }

        if (!hit && px * px + pz * pz <= 1e-8) break;

        // Double-check collapsed voxel lot bypass so protagonist can freely walk over demolished buildings!
        if (
          buildingDestruction &&
          typeof buildingDestruction.isPointInCollapsedFootprint === "function" &&
          buildingDestruction.isPointInCollapsedFootprint(posX, posZ, 0.8)
        ) {
          break;
        }

        posX += px;
        posZ += pz;
        const nLen = Math.hypot(nx, nz);
        if (nLen > 1e-5) {
          const ux = nx / nLen;
          const uz = nz / nLen;
          const vn = velX * ux + velZ * uz;
          if (vn < 0) {
            velX -= ux * vn;
            velZ -= uz * vn;
          }
        }
      }
    }

    // 2) Manhattan Waterfront Seawall Boundary via tunnelsSystem
    if (tunnelsSystem && !onElevated) {
      if (typeof tunnelsSystem.clampWaterfront === "function") {
        const wf = tunnelsSystem.clampWaterfront(posX, posZ, PROTAGONIST_RADIUS_M, velX, velZ);
        if (wf && wf.hit) {
          if (Number.isFinite(wf.x) && Number.isFinite(wf.z)) {
            posX = wf.x;
            posZ = wf.z;
          } else if (Number.isFinite(wf.pushX) && Number.isFinite(wf.pushZ)) {
            posX += wf.pushX;
            posZ += wf.pushZ;
          }
          if (Number.isFinite(wf.vx) && Number.isFinite(wf.vz)) {
            velX = wf.vx;
            velZ = wf.vz;
          }
        }
      } else if (typeof tunnelsSystem.resolveTunnelAndWaterfrontCollision === "function") {
        const wf = tunnelsSystem.resolveTunnelAndWaterfrontCollision(
          posX,
          posZ,
          posY,
          velX,
          velZ,
          PROTAGONIST_RADIUS_M + 0.12,
          onElevated
        );
        if (wf && wf.hit) {
          if (Number.isFinite(wf.x) && Number.isFinite(wf.z)) {
            posX = wf.x;
            posZ = wf.z;
          }
          if (Number.isFinite(wf.vx) && Number.isFinite(wf.vz)) {
            velX = wf.vx;
            velZ = wf.vz;
          }
        }
      }
    }
  }

  /**
   * Sweeps camera arm from shoulder pivot along (dx, dz) up to maxDist so the 3rd-person
   * camera NEVER clips inside a Manhattan storefront or building facade.
   */
  function computeSafeCameraDist(ox, oz, dx, dz, maxDist, camY) {
    if (maxDist <= 0.2) return maxDist;
    const margin = 0.52;
    if (sweepCameraArmCb) {
      const safe = sweepCameraArmCb(ox, oz, dx, dz, maxDist, camY, margin, buildingDestruction);
      if (Number.isFinite(safe)) {
        return clamp(safe, 0.55, maxDist);
      }
    }
    // Built-in zero-GC ray-march fallback using resolveCollisionCb when sweepCameraArmCb is absent
    if (resolveCollisionCb) {
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        const d = (maxDist * i) / steps;
        const tx = ox + dx * d;
        const tz = oz + dz * d;
        _colScratch.hit = false;
        _colScratch.pushX = 0;
        _colScratch.pushZ = 0;
        const r = resolveCollisionCb(tx, tz, margin, camY, _colScratch);
        const hit =
          (r && typeof r === "object" && Boolean(r.hit)) || r === true || _colScratch.hit;
        if (hit) {
          if (
            buildingDestruction &&
            typeof buildingDestruction.isPointInCollapsedFootprint === "function" &&
            buildingDestruction.isPointInCollapsedFootprint(tx, tz, 0.8)
          ) {
            continue;
          }
          return clamp((maxDist * (i - 1)) / steps, 0.55, maxDist);
        }
      }
    }
    return maxDist;
  }

  // ==========================================================================
  // PROCEDURAL MIXAMO UPPER-BODY AIMING & ATTACHED 3D WEAPON ALIGNMENT
  // ==========================================================================

  function syncWeaponVisibility() {
    for (let i = 0; i < VALID_WEAPONS.length; i++) {
      const id = VALID_WEAPONS[i];
      const m = weaponArsenal.meshes[id];
      if (m) m.visible = id === weaponId;
      const fm = fpsWeaponMeshes[id];
      if (fm) fm.visible = id === weaponId;
    }
    if (fpsWeaponRoot) {
      fpsWeaponRoot.visible = active && viewMode === "fps" && weaponId !== "fists";
    }
    if (actorPivot) {
      actorPivot.visible = !(active && viewMode === "fps");
    }
  }

  /**
   * Applies a bounded non-cumulative world-space axis-angle delta onto a bone's local quaternion,
   * refreshing its world matrix cleanly so child bones always inherit the updated orientation.
   */
  function applyWorldAxisRotation(bone, worldAxis, angleRad, updateChildren = true) {
    if (!bone || !bone.parent || Math.abs(angleRad) <= 1e-5) return;
    bone.updateWorldMatrix(true, false);
    _tmpQ2.setFromAxisAngle(worldAxis, angleRad);
    bone.getWorldQuaternion(_tmpQ1);
    bone.parent.getWorldQuaternion(_tmpQ4).invert();
    bone.quaternion.copy(_tmpQ4).multiply(_tmpQ2).multiply(_tmpQ1).normalize();
    if (updateChildren) bone.updateMatrixWorld(true);
  }

  /**
   * Rotates a bone's local +Y axis smoothly toward a desired character-space direction
   * (zero-GC, antiparallel-safe, and 100% immune to Mixamo bind-pose axis quirks!).
   */
  function blendBoneAxisToward(bone, desiredWorldDir, weight, fallbackAxis = null) {
    if (!bone || !bone.parent || weight <= 0.001) return;
    bone.updateWorldMatrix(true, false);
    bone.getWorldQuaternion(_tmpQ1);
    // Mixamo limb bones extend along their local +Y axis
    _tmpV1.set(0, 1, 0).applyQuaternion(_tmpQ1).normalize();
    _tmpV2.copy(desiredWorldDir).normalize();
    const dot = clamp(_tmpV1.dot(_tmpV2), -1.0, 1.0);
    if (dot > 0.9995) return;

    if (dot < -0.985) {
      // Antiparallel guard: rotate cleanly around anatomical axis instead of an arbitrary twist axis!
      const axis = fallbackAxis || _tmpRight;
      _tmpQ2.setFromAxisAngle(axis, Math.PI);
    } else {
      _tmpQ2.setFromUnitVectors(_tmpV1, _tmpV2);
    }
    // Slerp identity -> delta rotation by blend weight
    _tmpQ3.identity().slerp(_tmpQ2, clamp(weight, 0, 1));
    // Target world quat = _tmpQ3 * _tmpQ1
    _tmpQ4.copy(_tmpQ3).multiply(_tmpQ1);
    // Convert back into bone local frame: localQ = parentWorldQ^-1 * targetWorldQ
    bone.parent.getWorldQuaternion(_tmpQ2).invert();
    bone.quaternion.copy(_tmpQ2).multiply(_tmpQ4).normalize();
    bone.updateMatrixWorld(true);
  }

  function applyProceduralUpperBodyAndWeaponPose(horizSpeed, elapsed) {
    const hasGun = weaponId !== "fists";
    const isTwoHanded = weaponId === "rifle" || weaponId === "shotgun";
    const isRpg = weaponId === "rpg";
    const aimingStance = isAiming || fireStanceTimer > 0.01;
    const armRaise = hasGun ? (aimingStance ? 1.0 : isRpg ? 0.92 : isTwoHanded ? 0.68 : 0.42) : 0.0;

    // 1) Breathing sway + subtle spine aim pitch & yaw twist on Mixamo spine/head bones
    if (rigLoaded) {
      actorPivot.updateMatrixWorld(true);

      // Character right axis in world space = (-cos(bodyYaw), 0, sin(bodyYaw)).
      // Right-hand rule around (-1,0,0):
      //   +theta rotates forward (+Z) -> UP (+Y), and downward thigh (0,-1,0) -> FORWARD (+Z)!
      //   -theta rotates upright spine (0,+1,0) -> FORWARD (+Z), and downward shin (0,-1,0) -> BACKWARD (-Z)!
      _tmpRight.set(-Math.cos(bodyYaw), 0, Math.sin(bodyYaw));
      const breath = Math.sin(idleClock * 2.2) * (horizSpeed < 0.3 ? 0.014 : 0.005);
      const aimPitchRad = aimingStance || isRpg ? clamp(camPitch, -0.75, 0.80) : clamp(camPitch * 0.25, -0.25, 0.25);
      const rawYawDiff = wrapAnglePi(camYaw - bodyYaw);
      // Smoothly prevent neck/spine snapping when running backward toward camera (rawYawDiff near +-PI!)
      const yawFade =
        aimingStance || isRpg
          ? 1.0
          : clamp(1.0 - (Math.abs(rawYawDiff) - 1.15) / 0.55, 0.0, 1.0);
      const aimYawDiff = clamp(rawYawDiff, -0.58, 0.58) * yawFade;
      const recoilRad = recoilKick * (isRpg ? 0.22 : 0.16);

      // Subtle forward athletic lean in mid-air when not aiming (keeps silhouette dynamic & grounded)
      if (airBlend > 0.005 && !aimingStance && !isRpg && bones.spine) {
        applyWorldAxisRotation(bones.spine, _tmpRight, -0.07 * airBlend, true);
      }

      // Apply non-cumulative upward pitch & yaw turn to Spine2 and Head
      if (bones.spine2 && bones.spine2.parent) {
        _tmpQ2.setFromAxisAngle(_tmpRight, aimPitchRad * 0.42 + recoilRad * 0.35 + breath);
        _tmpQ3.setFromAxisAngle(_up, aimYawDiff * 0.35);
        _tmpQ2.premultiply(_tmpQ3);
        bones.spine2.getWorldQuaternion(_tmpQ1);
        bones.spine2.parent.getWorldQuaternion(_tmpQ4).invert();
        bones.spine2.quaternion.copy(_tmpQ4).multiply(_tmpQ2).multiply(_tmpQ1).normalize();
        bones.spine2.updateMatrixWorld(true);
      }

      if (bones.head && bones.head.parent) {
        _tmpQ2.setFromAxisAngle(_tmpRight, clamp(camPitch * 0.38, -0.45, 0.45));
        _tmpQ3.setFromAxisAngle(_up, aimYawDiff * 0.45);
        _tmpQ2.premultiply(_tmpQ3);
        bones.head.getWorldQuaternion(_tmpQ1);
        bones.head.parent.getWorldQuaternion(_tmpQ4).invert();
        bones.head.quaternion.copy(_tmpQ4).multiply(_tmpQ2).multiply(_tmpQ1).normalize();
        bones.head.updateMatrixWorld(true);
      }

      // 2) Raise Arms into authentic GTA weapon aiming / shoulder-RPG stance!
      //    ALWAYS clamp armYaw within +-30 deg of bodyYaw (or exact bodyYaw when hip-carrying)
      //    so arms NEVER bend 180 deg backward through the chest when running/jumping away from camYaw!
      const armYaw =
        aimingStance || isRpg
          ? wrapAnglePi(bodyYaw + clamp(rawYawDiff, -0.52, 0.52))
          : bodyYaw;

      if (armRaise > 0.02 && bones.rightArm) {
        const effPitch = isRpg ? clamp(aimPitchRad + recoilRad, -0.55, 0.58) : aimPitchRad + recoilRad;
        const cosP = Math.cos(effPitch);
        const sinP = Math.sin(effPitch);
        const fX = Math.sin(armYaw) * cosP;
        const fY = sinP;
        const fZ = Math.cos(armYaw) * cosP;
        const rX = -Math.cos(armYaw);
        const rZ = Math.sin(armYaw);

        if (isRpg) {
          // Right arm lifted cleanly beside right shoulder cradling RPG-7 grip (zero face/chest clip!)
          _tmpV3.set(fX * 0.78 + rX * 0.34, fY * 0.45 + 0.14, fZ * 0.78 + rZ * 0.34).normalize();
          blendBoneAxisToward(bones.rightArm, _tmpV3, armRaise * 0.90, _tmpRight);
          _tmpV3.set(fX * 0.90 + rX * 0.08, fY * 0.52 + 0.18, fZ * 0.90 + rZ * 0.08).normalize();
          blendBoneAxisToward(bones.rightForeArm, _tmpV3, armRaise * 0.86, _tmpRight);
          if (bones.leftArm) {
            _tmpV3.set(fX * 0.84 + rX * 0.34, fY * 0.42 + 0.10, fZ * 0.84 + rZ * 0.34).normalize();
            blendBoneAxisToward(bones.leftArm, _tmpV3, armRaise * 0.78, _tmpRight);
          }
          if (bones.leftForeArm) {
            _tmpV3.set(fX * 0.74 + rX * 0.52, fY * 0.46 + 0.14, fZ * 0.74 + rZ * 0.52).normalize();
            blendBoneAxisToward(bones.leftForeArm, _tmpV3, armRaise * 0.74, _tmpRight);
          }
        } else if (isTwoHanded) {
          // Two-handed carbine / shotgun combat stance
          const elevBias = aimingStance ? 0.02 : -0.24;
          _tmpV3.set(fX * 0.92 - rX * 0.06, fY + elevBias - 0.12, fZ * 0.92 - rZ * 0.06).normalize();
          blendBoneAxisToward(bones.rightArm, _tmpV3, armRaise * 0.88, _tmpRight);
          _tmpV3.set(fX * 0.98 - rX * 0.12, fY + elevBias + 0.06, fZ * 0.98 - rZ * 0.12).normalize();
          blendBoneAxisToward(bones.rightForeArm, _tmpV3, armRaise * 0.92, _tmpRight);
          if (bones.leftArm) {
            _tmpV3.set(fX * 0.86 + rX * 0.34, fY + elevBias - 0.10, fZ * 0.86 + rZ * 0.34).normalize();
            blendBoneAxisToward(bones.leftArm, _tmpV3, armRaise * 0.84, _tmpRight);
          }
          if (bones.leftForeArm) {
            _tmpV3.set(fX * 0.74 + rX * 0.54, fY + elevBias + 0.08, fZ * 0.74 + rZ * 0.54).normalize();
            blendBoneAxisToward(bones.leftForeArm, _tmpV3, armRaise * 0.82, _tmpRight);
          }
        } else {
          // One-handed pistol / C4 aiming arm raise
          const elevBias = aimingStance ? 0.02 : -0.34;
          _tmpV3.set(fX, fY + elevBias, fZ).normalize();
          blendBoneAxisToward(bones.rightArm, _tmpV3, armRaise * 0.90, _tmpRight);
          _tmpV3.set(fX, fY + elevBias + 0.06, fZ).normalize();
          blendBoneAxisToward(bones.rightForeArm, _tmpV3, armRaise * 0.94, _tmpRight);
        }
      } else if (meleeTimer > 0.001 && bones.rightArm) {
        // Snappy right-hook punch animation!
        const punchWave = Math.sin(clamp(meleeTimer / 0.28, 0, 1) * Math.PI);
        _tmpV3.set(Math.sin(bodyYaw), 0.10 * punchWave, Math.cos(bodyYaw)).normalize();
        blendBoneAxisToward(bones.rightArm, _tmpV3, punchWave * 0.95, _tmpRight);
        blendBoneAxisToward(bones.rightForeArm, _tmpV3, punchWave * 0.98, _tmpRight);
      } else if (airBlend > 0.01) {
        // Unarmed airborne arm balance: gentle athletic lift outward-forward, never twisting or clipping!
        const fX = Math.sin(bodyYaw);
        const fZ = Math.cos(bodyYaw);
        const rX = -fZ;
        const rZ = fX;
        const lift = clamp((velY + 3.0) / 9.2, 0.15, 1.0) * airBlend;
        if (bones.leftArm) {
          _tmpV3.set(fX * 0.24 - rX * 0.34, -0.88 + 0.16 * lift, fZ * 0.24 - rZ * 0.34).normalize();
          blendBoneAxisToward(bones.leftArm, _tmpV3, lift * 0.55, _tmpRight);
        }
        if (bones.leftForeArm) {
          _tmpV3.set(fX * 0.52 - rX * 0.22, -0.78 + 0.24 * lift, fZ * 0.52 - rZ * 0.22).normalize();
          blendBoneAxisToward(bones.leftForeArm, _tmpV3, lift * 0.50, _tmpRight);
        }
        if (bones.rightArm) {
          _tmpV3.set(fX * 0.18 + rX * 0.34, -0.90 + 0.14 * lift, fZ * 0.18 + rZ * 0.34).normalize();
          blendBoneAxisToward(bones.rightArm, _tmpV3, lift * 0.55, _tmpRight);
        }
        if (bones.rightForeArm) {
          _tmpV3.set(fX * 0.44 + rX * 0.22, -0.82 + 0.20 * lift, fZ * 0.44 + rZ * 0.22).normalize();
          blendBoneAxisToward(bones.rightForeArm, _tmpV3, lift * 0.50, _tmpRight);
        }
      }

      // 3) Smooth, Anatomically Clamped Airborne Jump Tuck & Landing Knee Absorb!
      //    Strictly sagittal-plane flexion around character right axis (_tmpRight) on top of the
      //    clean calibrated narrow-stance base pose — mathematically impossible to cross legs,
      //    invert hips, hyperextend knees, twist sideways, or fold feet upward!
      const landW = isGrounded ? landAbsorb * (0.18 + 0.82 * idlePoseBlend) : 0.0;
      if (airBlend > 0.002 || landW > 0.005) {
        const ascend = clamp((velY + 3.5) / 9.7, 0.0, 1.0);
        const airW = airBlend;
        const hipAbsorb = 0.24 * landW;

        // Exact kinematic hip drop matching symmetric knee flexion so soles stay dead flush on pavement!
        if (landW > 0.005 && bones.hips) {
          const dropM = 0.78 * (1.0 - Math.cos(hipAbsorb));
          bones.hips.position.y -= dropM / Math.max(0.1, rigNormScale);
          bones.hips.updateMatrixWorld(true);
        }

        const hipLeft = clamp((0.22 + 0.24 * ascend) * airW + hipAbsorb, 0.0, 0.56);
        const kneeLeft = clamp(-(0.32 + 0.36 * ascend) * airW - 2.0 * hipAbsorb, -0.82, 0.0);
        const footLeft = clamp(-0.14 * airW + hipAbsorb * 0.9, -0.25, 0.25);

        const hipRight = clamp((0.10 + 0.12 * ascend) * airW + hipAbsorb, 0.0, 0.46);
        const kneeRight = clamp(-(0.18 + 0.24 * ascend) * airW - 2.0 * hipAbsorb, -0.72, 0.0);
        const footRight = clamp(-0.12 * airW + hipAbsorb * 0.9, -0.25, 0.25);

        applyWorldAxisRotation(bones.leftUpLeg, _tmpRight, hipLeft, true);
        applyWorldAxisRotation(bones.leftLeg, _tmpRight, kneeLeft, true);
        applyWorldAxisRotation(bones.leftFoot, _tmpRight, footLeft, true);

        applyWorldAxisRotation(bones.rightUpLeg, _tmpRight, hipRight, true);
        applyWorldAxisRotation(bones.rightLeg, _tmpRight, kneeRight, true);
        applyWorldAxisRotation(bones.rightFoot, _tmpRight, footRight, true);
      }

      // Grounded sole-floor clearance guard (zero-GC, 0.002ms): prevents sneaker toe-off or
      // walk/run/landing blend transitions from ever dipping below the Manhattan sidewalk!
      if (isGrounded && bones.hips && (bones.leftToeBase || bones.rightToeBase)) {
        let minToeY = Infinity;
        if (bones.leftToeBase) {
          bones.leftToeBase.updateWorldMatrix(true, false);
          bones.leftToeBase.getWorldPosition(_tmpV1);
          if (_tmpV1.y < minToeY) minToeY = _tmpV1.y;
        }
        if (bones.rightToeBase) {
          bones.rightToeBase.updateWorldMatrix(true, false);
          bones.rightToeBase.getWorldPosition(_tmpV1);
          if (_tmpV1.y < minToeY) minToeY = _tmpV1.y;
        }
        const toeFloorY = posY + 0.030;
        if (Number.isFinite(minToeY) && minToeY < toeFloorY) {
          const liftWorld = clamp(toeFloorY - minToeY, 0.0, 0.12);
          bones.hips.position.y += liftWorld / Math.max(0.1, rigNormScale);
          bones.hips.updateMatrixWorld(true);
        }
      }

      // 4) Orient weaponMount directly in mixamorigRightHand so barrel ALWAYS points cleanly
      //    forward along clamped aimYaw / character forward (with upright sights and crisp recoil!)
      if (hasGun && bones.rightHand) {
        bones.rightHand.updateWorldMatrix(true, false);
        const wYaw = armYaw;
        const wPitch = (aimingStance || isRpg ? clamp(camPitch, -0.85, 0.85) : -0.14) + recoilKick * 0.32;
        const cp = Math.cos(wPitch);
        _tmpFwd.set(Math.sin(wYaw) * cp, Math.sin(wPitch), Math.cos(wYaw) * cp).normalize();
        _tmpRight.crossVectors(_tmpFwd, _up);
        if (_tmpRight.lengthSq() < 1e-6) _tmpRight.set(1, 0, 0);
        else _tmpRight.normalize();
        _tmpUp.crossVectors(_tmpRight, _tmpFwd).normalize();

        // Build right-handed weapon world basis: +X = left(-right), +Y = up, +Z = forward!
        _tmpV4.copy(_tmpRight).negate();
        _tmpMat4.makeBasis(_tmpV4, _tmpUp, _tmpFwd);
        _tmpQ1.setFromRotationMatrix(_tmpMat4);

        bones.rightHand.getWorldQuaternion(_tmpQ2).invert();
        weaponMount.quaternion.copy(_tmpQ2).multiply(_tmpQ1);

        // Rest RPG-7 slightly higher on right shoulder; apply sharp backward recoil kick on shot!
        const invS = 1.0 / Math.max(0.1, rigNormScale);
        if (isRpg) {
          weaponMount.position.set(0.0, 0.085, 0.02 - recoilKick * 0.12 * invS);
        } else {
          weaponMount.position.set(0.0, 0.048, 0.015 - recoilKick * 0.06 * invS);
        }
      }
    } else if (hasGun) {
      // Fallback silhouette weapon placement (before GLB loads)
      const wPitch = isAiming || fireStanceTimer > 0 ? clamp(camPitch, -0.85, 0.85) : -0.05;
      weaponMount.position.set(
        -0.28,
        weaponId === "rpg" ? 1.46 : 1.18,
        0.16 - recoilKick * 0.08
      );
      weaponMount.rotation.set(-wPitch - recoilKick * 0.25, wrapAnglePi(camYaw - bodyYaw) * 0.5, 0, "YXZ");
    }

    // Pulse C4 armed LED brightly when held in hand!
    if (weaponId === "c4") {
      const blink = Math.sin(elapsed * 14.0) > 0.0 ? 1.0 : 0.15;
      weaponArsenal.c4LedMat.emissiveIntensity = 0.25 + blink * 1.45;
    }

    // Compute exact world muzzle position for gtaWeapons tracer/rocket spawning
    const activeMesh = weaponArsenal.meshes[weaponId];
    const mOff = weaponArsenal.muzzleOffsets[weaponId] || weaponArsenal.muzzleOffsets.fists;
    if (activeMesh && activeMesh.visible) {
      weaponMount.updateWorldMatrix(true, false);
      _muzzlePos.copy(mOff).applyMatrix4(weaponMount.matrixWorld);
    } else {
      _muzzlePos.set(
        posX + Math.sin(bodyYaw) * 0.45 - Math.cos(bodyYaw) * 0.22,
        posY + 1.32,
        posZ + Math.cos(bodyYaw) * 0.45 + Math.sin(bodyYaw) * 0.22
      );
    }
  }

  // ==========================================================================
  // 3RD-PERSON OVER-THE-SHOULDER GTA-5 CAMERA (ADS SPRING + WALL CLAMP!)
  // ==========================================================================

  function updateCamera(dt) {
    const targetAds = isAiming ? 1.0 : 0.0;
    const adsAlpha = 1.0 - Math.exp(-dt * 13.5);
    adsBlend += (targetAds - adsBlend) * adsAlpha;
    if (Math.abs(adsBlend - targetAds) < 0.001) adsBlend = targetAds;

    // Camera look unit direction from (camYaw, camPitch)
    const cosP = Math.cos(camPitch);
    const sinP = Math.sin(camPitch);
    const lookX = Math.sin(camYaw) * cosP;
    const lookY = sinP;
    const lookZ = Math.cos(camYaw) * cosP;

    // Subtle organic camera shake impulse on weapon recoil / RPG / C4 explosions
    let shX = 0;
    let shY = 0;
    if (camShake > 0.001) {
      shX = Math.sin(idleClock * 61.0) * camShake * 0.22;
      shY = Math.cos(idleClock * 77.0) * camShake * 0.18;
      camShake = Math.max(0.0, camShake - dt * 2.2);
    }

    if (viewMode === "fps") {
      if (actorPivot.visible) actorPivot.visible = false;
      const targetFov = lerp(FPS_HIP_FOV, FPS_ADS_FOV, adsBlend);
      const ex = posX + shX * 0.45;
      const ey = posY + FPS_EYE_HEIGHT + shY * 0.45;
      const ez = posZ;
      _camPos.set(ex, ey, ez);
      _camLook.set(ex + lookX * 45.0, ey + lookY * 45.0, ez + lookZ * 45.0);
      _aimOrigin.copy(_camPos);
      _aimDir.set(lookX, lookY, lookZ).normalize();

      if (camera && active) {
        if (!camSnapped) {
          currentFov = targetFov;
          camSnapped = true;
        } else {
          currentFov += (targetFov - currentFov) * adsAlpha;
        }
        camera.position.copy(_camPos);
        let projDirty = false;
        if (Math.abs(camera.fov - currentFov) > 0.05) {
          camera.fov = currentFov;
          projDirty = true;
        }
        if (Number.isFinite(camera.near) && Math.abs(camera.near - FPS_NEAR) > 0.005) {
          camera.near = FPS_NEAR;
          projDirty = true;
        }
        if (projDirty) camera.updateProjectionMatrix();
        camera.lookAt(_camLook);
        camera.updateMatrixWorld();
        _aimOrigin.copy(camera.position);

        const showVm = weaponId !== "fists" && Boolean(fpsWeaponMeshes[weaponId]);
        fpsWeaponRoot.visible = showVm;
        if (showVm) {
          const horizSpd = Math.hypot(velX, velZ);
          const bobAmt = isGrounded && horizSpd > 0.35 ? clamp(horizSpd / 6.0, 0.0, 1.0) * (1.0 - adsBlend * 0.65) : 0.0;
          if (bobAmt > 0.001) fpsBobPhase += dt * (4.8 + horizSpd * 0.9);
          const bobX = Math.sin(fpsBobPhase) * 0.009 * bobAmt;
          const bobY = Math.abs(Math.cos(fpsBobPhase)) * 0.011 * bobAmt;
          fpsWeaponRoot.position.copy(camera.position);
          fpsWeaponRoot.quaternion.copy(camera.quaternion);
          fpsWeaponMount.position.set(
            lerp(0.19, 0.0, adsBlend) + bobX,
            lerp(-0.17, -0.14, adsBlend) + bobY - recoilKick * 0.016,
            lerp(-0.40, -0.32, adsBlend) + recoilKick * 0.048
          );
          fpsWeaponMount.rotation.set(recoilKick * 0.11, Math.PI, 0, "YXZ");
          fpsWeaponRoot.updateMatrixWorld(true);
          if (weaponId === "c4") {
            const blink = Math.sin(idleClock * 14.0) > 0.0 ? 1.0 : 0.15;
            weaponArsenal.c4LedMat.emissiveIntensity = 0.25 + blink * 1.45;
          }
          const fm = fpsWeaponMeshes[weaponId];
          const mOff = weaponArsenal.muzzleOffsets[weaponId] || weaponArsenal.muzzleOffsets.fists;
          _muzzlePos.copy(mOff).applyMatrix4(fm.matrixWorld);
        } else {
          _muzzlePos.set(ex + lookX * 0.45, ey - 0.12 + lookY * 0.45, ez + lookZ * 0.45);
        }
      }
      _state.viewMode = "fps";
      return;
    }

    if (!actorPivot.visible && active) actorPivot.visible = true;
    if (fpsWeaponRoot.visible) fpsWeaponRoot.visible = false;
    _state.viewMode = "tps";

    const desiredDist = lerp(HIP_CAM_DIST, ADS_CAM_DIST, adsBlend);
    const shoulder = lerp(HIP_SHOULDER, ADS_SHOULDER, adsBlend);
    const pivotY = lerp(HIP_PIVOT_Y, ADS_PIVOT_Y, adsBlend);
    const targetFov = lerp(HIP_FOV, ADS_FOV, adsBlend);

    // Right shoulder vector: fwd × up = (-cos(camYaw), 0, sin(camYaw))
    const rightX = -Math.cos(camYaw);
    const rightZ = Math.sin(camYaw);

    // Pivot sits at character chest + right shoulder offset
    const pivX = posX + rightX * shoulder;
    const pivY = posY + pivotY;
    const pivZ = posZ + rightZ * shoulder;
    _camPivot.set(pivX, pivY, pivZ);

    if (!camSnapped) {
      _camSmoothPivot.copy(_camPivot);
    } else {
      const pivAlpha = 1.0 - Math.exp(-dt * 26.0);
      _camSmoothPivot.lerp(_camPivot, pivAlpha);
    }

    // Sweep arm backward along -lookDir against Manhattan building facades!
    const armHorizLen = desiredDist * cosP;
    const backHorizX = -Math.sin(camYaw);
    const backHorizZ = -Math.cos(camYaw);
    const desiredCamY = _camSmoothPivot.y - lookY * desiredDist;

    const safeHoriz = computeSafeCameraDist(
      posX,
      posZ,
      backHorizX,
      backHorizZ,
      Math.max(0.55, armHorizLen),
      Math.max(posY + 1.0, desiredCamY)
    );
    const targetArmScale = armHorizLen > 0.25 ? clamp(safeHoriz / armHorizLen, 0.22, 1.0) : 1.0;

    if (!camSnapped || targetArmScale < camArmScale) {
      // Pull inward instantaneously on wall contact so facade NEVER clips!
      camArmScale = targetArmScale;
    } else {
      camArmScale += (targetArmScale - camArmScale) * (1.0 - Math.exp(-dt * 8.0));
    }

    const actualDist = desiredDist * camArmScale;

    let cx = _camSmoothPivot.x - lookX * actualDist + shX;
    let cy = _camSmoothPivot.y - lookY * actualDist + shY;
    let cz = _camSmoothPivot.z - lookZ * actualDist;

    // Ground & tunnel ceiling camera clearance guard
    const camSurf = querySurface(cx, cz, posY, _surfScratch);
    const minCamY = (onElevated ? posY - 0.5 : camSurf.groundY) + 0.38;
    if (cy < minCamY) cy = minCamY;
    if (inTunnel && Number.isFinite(tunnelCeilingY)) {
      const maxCamY = tunnelCeilingY - 0.35;
      if (cy > maxCamY) cy = maxCamY;
    }

    _camPos.set(cx, cy, cz);
    _camLook.set(cx + lookX * 45.0, cy + lookY * 45.0, cz + lookZ * 45.0);

    // Populate crosshair aim ray straight from camera eye along look direction
    _aimOrigin.copy(_camPos);
    _aimDir.set(lookX, lookY, lookZ).normalize();

    if (camera && active) {
      if (!camSnapped) {
        currentFov = targetFov;
        camSnapped = true;
      } else {
        currentFov += (targetFov - currentFov) * adsAlpha;
      }
      camera.position.copy(_camPos);
      let projDirty = false;
      if (Math.abs(camera.fov - currentFov) > 0.05) {
        camera.fov = currentFov;
        projDirty = true;
      }
      // Keep near plane tight for crisp close-up character & weapon Early-Z (restore from FPS 0.12m)!
      if (Number.isFinite(camera.near) && Math.abs(camera.near - TPS_NEAR) > 0.01) {
        camera.near = TPS_NEAR;
        projDirty = true;
      }
      if (projDirty) camera.updateProjectionMatrix();
      camera.lookAt(_camLook);
      camera.updateMatrixWorld();
      // Keep aimOrigin locked to rendered camera position for 0-parallax crosshair hits!
      _aimOrigin.copy(camera.position);
    }
  }

  // ==========================================================================
  // MAIN UPDATE LOOP (ZERO PER-FRAME GC ALLOCATIONS!)
  // ==========================================================================

  function update(rawDt = 1 / 60, elapsed = 0) {
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.05) : 1 / 60;
    idleClock += dt;

    if (!active) {
      _state.active = false;
      return _state;
    }

    if (fireStanceTimer > 0) fireStanceTimer = Math.max(0.0, fireStanceTimer - dt);
    if (recoilKick > 0) recoilKick = Math.max(0.0, recoilKick * Math.exp(-dt * 15.0) - dt * 0.05);
    if (meleeTimer > 0) meleeTimer = Math.max(0.0, meleeTimer - dt);
    if (jumpBufferTimer > 0) jumpBufferTimer = Math.max(0.0, jumpBufferTimer - dt);

    // 1) Gather normalized movement & aiming inputs
    let moveFwd = 0;
    let moveRight = 0;
    let wantSprint = false;
    let wantJump = false;

    if (progInputActive) {
      moveFwd = clamp(progInput.moveForward, -1, 1);
      moveRight = clamp(progInput.moveRight, -1, 1);
      wantSprint = Boolean(progInput.sprint);
      wantJump = Boolean(progInput.jump);
      if (wantJump) jumpBufferTimer = 0.12;
      progInput.jump = false;
    } else {
      moveFwd = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
      moveRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      wantSprint = keys.sprint;
      wantJump = keys.jump;
    }

    syncAimingState();

    // Smooth Q/E yaw turning + gentle GTA-5 strafe auto-follow camera
    const yawTurn = (keys.turnLeft ? 1 : 0) - (keys.turnRight ? 1 : 0);
    if (yawTurn !== 0) {
      camYaw = wrapAnglePi(camYaw + yawTurn * 2.1 * dt);
    } else if (Math.abs(moveRight) > 0.25 && !pointerLocked && !dragLookActive && !isAiming) {
      camYaw = wrapAnglePi(camYaw - moveRight * 0.95 * dt);
    }

    // 2) Compute camera-relative horizontal desired velocity
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);
    const rightX = -fwdZ; // fwd × up
    const rightZ = fwdX;

    let wishX = fwdX * moveFwd + rightX * moveRight;
    let wishZ = fwdZ * moveFwd + rightZ * moveRight;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1e-4) {
      wishX /= wishLen;
      wishZ /= wishLen;
    } else {
      wishX = 0;
      wishZ = 0;
    }

    const moving = wishLen > 0.05;
    isSprinting = moving && wantSprint && !isAiming;
    const targetSpeed = !moving
      ? 0.0
      : isAiming
      ? AIM_WALK_SPEED
      : isSprinting
      ? SPRINT_SPEED
      : WALK_SPEED;

    const tgtVx = wishX * targetSpeed;
    const tgtVz = wishZ * targetSpeed;
    const rate = isGrounded ? (moving ? GROUND_ACCEL : GROUND_DECEL) : AIR_ACCEL;
    const maxDeltaV = rate * dt;
    const dvx = tgtVx - velX;
    const dvz = tgtVz - velZ;
    const dvLen = Math.hypot(dvx, dvz);
    if (dvLen <= maxDeltaV || dvLen < 1e-6) {
      velX = tgtVx;
      velZ = tgtVz;
    } else {
      const s = maxDeltaV / dvLen;
      velX += dvx * s;
      velZ += dvz * s;
    }

    // 3) Jump with coyote time & jump buffering (vY = 6.2 m/s, gravity = 18.0 m/s^2)
    if (isGrounded) coyoteTimer = 0.10;
    else coyoteTimer = Math.max(0.0, coyoteTimer - dt);

    if ((wantJump || jumpBufferTimer > 0) && coyoteTimer > 0) {
      velY = JUMP_VELOCITY;
      isGrounded = false;
      coyoteTimer = 0.0;
      jumpBufferTimer = 0.0;
    }

    if (!isGrounded) {
      velY -= GRAVITY * dt;
    }

    // 4) Sub-step horizontal position & resolve building / seawall collisions
    const horizStep = Math.hypot(velX, velZ) * dt;
    const steps = horizStep > 0.25 ? Math.min(3, Math.ceil(horizStep / 0.25)) : 1;
    const subDt = dt / steps;
    for (let s = 0; s < steps; s++) {
      posX += velX * subDt;
      posZ += velZ * subDt;
      applyWallAndWaterfrontCollisions();
    }

    // 5) Vertical surface grounding (streets, sidewalks, viaducts, tunnels, bridges, voxel rubble!)
    const surf = querySurface(posX, posZ, posY, _surfScratch);
    const floorY = surf.y;
    onElevated = surf.onElevated;
    inTunnel = surf.inTube;
    tunnelCeilingY = surf.ceilingY;
    surfaceType = surf.type;

    if (!isGrounded) {
      const impactVy = velY;
      posY += velY * dt;
      if (posY <= floorY) {
        posY = floorY;
        velY = 0.0;
        isGrounded = true;
        // Trigger subtle natural landing knee absorb proportional to downward impact speed
        landAbsorb = Math.max(landAbsorb, clamp((-impactVy - 1.2) / 9.0, 0.16, 0.85));
      }
    } else {
      const dy = floorY - posY;
      if (dy < -0.58) {
        // Stepped off a ledge or rubble mound -> fall smoothly under gravity!
        isGrounded = false;
      } else if (dy <= 0.72) {
        // Smooth step-up over curbs, sidewalks, ramps & voxel rubble mounds
        posY += dy * (1.0 - Math.exp(-dt * 26.0));
        if (Math.abs(floorY - posY) < 0.008) posY = floorY;
        velY = 0.0;
      } else {
        // Vertical ledge too tall to step onto instantaneously
        posY = floorY;
        velY = 0.0;
      }
    }

    if (inTunnel && Number.isFinite(tunnelCeilingY)) {
      const maxHeadY = tunnelCeilingY - PROTAGONIST_HEIGHT_M - 0.1;
      if (posY > maxHeadY) {
        posY = maxHeadY;
        if (velY > 0) velY = 0;
      }
    }

    // NaN guard
    if (!Number.isFinite(posX) || !Number.isFinite(posY) || !Number.isFinite(posZ)) {
      posX = 28.0;
      posZ = -10.0;
      posY = querySurface(posX, posZ, 12.0, _surfScratch).y;
      velX = velY = velZ = 0;
      isGrounded = true;
    }

    // 6) Smooth GTA character body orientation
    const horizSpeed = Math.hypot(velX, velZ);
    const combatLock = isAiming || fireStanceTimer > 0.01 || weaponId === "rpg";
    if (combatLock) {
      const err = wrapAnglePi(camYaw - bodyYaw);
      bodyYaw = wrapAnglePi(bodyYaw + err * (1.0 - Math.exp(-dt * 18.0)));
    } else if (horizSpeed > 0.25) {
      const moveYaw = Math.atan2(velX, velZ);
      const err = wrapAnglePi(moveYaw - bodyYaw);
      bodyYaw = wrapAnglePi(bodyYaw + err * (1.0 - Math.exp(-dt * 12.5)));
    }

    // Sync world actor transform
    actorPivot.position.set(posX, posY, posZ);
    actorPivot.rotation.set(0, bodyYaw, 0, "YXZ");

    // 7) Bulletproof 65-Bone Base Pose Synthesis (ZERO 1-Frame Snap, ZERO PropertyMixer Cache-Skip,
    //    ZERO Cumulative Quaternion Drift!):
    //    - `locoQuat` / `locoHipsPos` are isolated strictly to AnimationMixer: before every
    //      `mixer.update(dt)`, ALL 65 bones are restored from `locoQuat` so even if Three.js r172
    //      `PropertyMixer.apply()` skips writing an unchanged/constant track (e.g. 30 finger tracks),
    //      the bone already holds its exact locomotion value — never a stale jump/idle/aim pose!
    //    - `airBlend` ramps smoothly 0 -> 1 (~0.08s takeoff) and 1 -> 0 (~0.10s landing) so
    //      jumping out of a full sprint or rapid bunny-hopping NEVER snaps in 1 frame.
    //    - ALL 65 bones are freshly assembled from immutable/isolated `{locoQuat, idleQuat}` caches
    //      EVERY SINGLE FRAME before procedural aiming/jump/landing deltas run!
    if (rigLoaded && mixer && walkAction && runAction) {
      const targetRunBlend = clamp((horizSpeed - 3.0) / 3.0, 0.0, 1.0);
      animRunBlend += (targetRunBlend - animRunBlend) * (1.0 - Math.exp(-dt * 10.0));

      // Smooth airborne blend (~0.08s takeoff, ~0.10s landing) & landing knee-absorb decay
      if (!isGrounded) {
        airBlend += (1.0 - airBlend) * (1.0 - Math.exp(-dt * 23.0));
        if (airBlend > 0.995) airBlend = 1.0;
        landAbsorb = Math.max(0.0, landAbsorb * Math.exp(-dt * 24.0) - dt * 2.0);
      } else {
        airBlend *= Math.exp(-dt * 19.0);
        if (airBlend < 0.005) airBlend = 0.0;
        landAbsorb *= Math.exp(-dt * 14.0);
        if (landAbsorb < 0.004) landAbsorb = 0.0;
      }

      const isLocomoting = isGrounded && horizSpeed >= 0.15;

      // 7a) Advance isolated Mixamo locomotion cache ONLY when grounded & locomoting
      if (isLocomoting) {
        for (let i = 0; i < poseSlots.length; i++) {
          const s = poseSlots[i];
          s.bone.quaternion.copy(s.locoQuat);
        }
        if (bones.hips) {
          bones.hips.position.copy(locoHipsPos);
        }

        const wWeight = 1.0 - animRunBlend;
        const rWeight = animRunBlend;
        const blendedStride = Math.max(0.5, rigWalkSpeed * wWeight + rigRunSpeed * rWeight);
        const speedScale = clamp(horizSpeed / blendedStride, 0.45, 2.35);
        const walkDur = Math.max(0.1, walkAction.getClip().duration || 1.0);
        const runDur = Math.max(0.1, runAction.getClip().duration || 1.0);
        // Phase-lock walk & run clips cleanly in both accel & decel so opposing legs never fight out-of-phase!
        if (wWeight > 0.02 && rWeight > 0.02) {
          const blendedDur = walkDur * wWeight + runDur * rWeight;
          const phaseRate = speedScale / Math.max(0.1, blendedDur);
          walkAction.setEffectiveTimeScale(phaseRate * walkDur);
          runAction.setEffectiveTimeScale(phaseRate * runDur);
          if (rWeight >= 0.5) {
            const normPhase = ((runAction.time / runDur) % 1 + 1) % 1;
            walkAction.time = normPhase * walkDur;
          } else {
            const normPhase = ((walkAction.time / walkDur) % 1 + 1) % 1;
            runAction.time = normPhase * runDur;
          }
        } else {
          walkAction.setEffectiveTimeScale(speedScale);
          runAction.setEffectiveTimeScale(speedScale);
          if (rWeight <= 0.02) {
            const normPhase = ((walkAction.time / walkDur) % 1 + 1) % 1;
            runAction.time = normPhase * runDur;
          } else {
            const normPhase = ((runAction.time / runDur) % 1 + 1) % 1;
            walkAction.time = normPhase * walkDur;
          }
        }
        walkAction.setEffectiveWeight(wWeight);
        runAction.setEffectiveWeight(rWeight);
        mixer.update(dt);

        for (let i = 0; i < poseSlots.length; i++) {
          const s = poseSlots[i];
          s.locoQuat.copy(s.bone.quaternion);
        }
        if (bones.hips) {
          locoHipsPos.copy(bones.hips.position);
        }

        // Smoothly ramp out of idle pose over ~0.12s when starting to walk/run
        idlePoseBlend *= Math.exp(-dt * 20.0);
        if (idlePoseBlend < 0.005) idlePoseBlend = 0.0;
      } else if (isGrounded) {
        // Grounded idle: smoothly settle from last stride onto calibrated standing pose
        idlePoseBlend += (1.0 - idlePoseBlend) * (1.0 - Math.exp(-dt * 18.0));
        if (idlePoseBlend > 0.995) idlePoseBlend = 1.0;
      } else {
        // Airborne: track intent so landing into stand settles cleanly and landing into sprint resumes smoothly
        const airIdleTarget = horizSpeed < 0.15 ? 1.0 : 0.0;
        idlePoseBlend += (airIdleTarget - idlePoseBlend) * (1.0 - Math.exp(-dt * 10.0));
      }

      // 7b) Assemble ALL 65 clean base-pose bones from isolated {locoQuat, idleQuat} caches!
      //     Effective idle weight blends smoothly through BOTH grounded idle and airborne jump:
      //     `effIdleW = 1 - (1 - idlePoseBlend) * (1 - airBlend)` -> 1.0 at full idle OR full mid-air,
      //     smoothly traversing 0 -> 1 over ~0.08s on sprint-takeoff and 1 -> 0 over ~0.10s on sprint-landing!
      const effIdleW = clamp(1.0 - (1.0 - idlePoseBlend) * (1.0 - airBlend), 0.0, 1.0);
      if (effIdleW >= 0.995) {
        for (let i = 0; i < poseSlots.length; i++) {
          const s = poseSlots[i];
          s.bone.quaternion.copy(s.idleQuat);
        }
        if (bones.hips) bones.hips.position.copy(idleHipsPos);
      } else if (effIdleW <= 0.005) {
        for (let i = 0; i < poseSlots.length; i++) {
          const s = poseSlots[i];
          s.bone.quaternion.copy(s.locoQuat);
        }
        if (bones.hips) bones.hips.position.copy(locoHipsPos);
      } else {
        for (let i = 0; i < poseSlots.length; i++) {
          const s = poseSlots[i];
          s.bone.quaternion.copy(s.locoQuat).slerp(s.idleQuat, effIdleW);
        }
        if (bones.hips) {
          const hipYBlend =
            idleHipsPos.y > locoHipsPos.y
              ? Math.pow(effIdleW, 0.55)
              : effIdleW;
          bones.hips.position.x = lerp(locoHipsPos.x, idleHipsPos.x, effIdleW);
          bones.hips.position.y = lerp(locoHipsPos.y, idleHipsPos.y, hipYBlend);
          bones.hips.position.z = lerp(locoHipsPos.z, idleHipsPos.z, effIdleW);
        }
      }
    }

    // 8) Update camera first so aimDir & camYaw are fresh, then layer Mixamo aiming + weapon pose!
    updateCamera(dt);
    applyProceduralUpperBodyAndWeaponPose(horizSpeed, elapsed || idleClock);

    // 9) Populate zero-GC state object
    _forwardDir.set(Math.sin(bodyYaw), 0, Math.cos(bodyYaw));
    _state.active = active;
    _state.x = posX;
    _state.y = posY;
    _state.z = posZ;
    _state.vx = velX;
    _state.vy = velY;
    _state.vz = velZ;
    _state.yaw = bodyYaw;
    _state.pitch = camPitch;
    _state.camYaw = camYaw;
    _state.camPitch = camPitch;
    _state.speed = horizSpeed;
    _state.isSprinting = isSprinting;
    _state.isAiming = isAiming;
    _state.isGrounded = isGrounded;
    _state.hp = hp;
    _state.armor = armor;
    _state.weaponId = weaponId;
    _state.adsBlend = adsBlend;
    _state.onElevated = onElevated;
    _state.inTunnel = inTunnel;
    _state.surfaceType = surfaceType;
    return _state;
  }

  // ==========================================================================
  // INPUT LISTENERS (POINTERLOCK + FREE/DRAG LOOK + RIGHT-CLICK ADS)
  // ==========================================================================

  function handleKeyDown(e) {
    if (!active || isTypingInField()) return;
    const code = e.code;
    if (code === "KeyW" || code === "ArrowUp") {
      keys.forward = true;
      e.preventDefault();
    } else if (code === "KeyS" || code === "ArrowDown") {
      keys.backward = true;
      e.preventDefault();
    } else if (code === "KeyA" || code === "ArrowLeft") {
      keys.left = true;
      e.preventDefault();
    } else if (code === "KeyD" || code === "ArrowRight") {
      keys.right = true;
      e.preventDefault();
    } else if (code === "ShiftLeft" || code === "ShiftRight") {
      keys.sprint = true;
    } else if (code === "Space") {
      if (!e.repeat) jumpBufferTimer = 0.12;
      keys.jump = true;
      e.preventDefault();
    } else if (code === "KeyQ") {
      keys.turnLeft = true;
    } else if (code === "KeyE") {
      keys.turnRight = true;
    }
  }

  function handleKeyUp(e) {
    const code = e.code;
    if (code === "KeyW" || code === "ArrowUp") keys.forward = false;
    else if (code === "KeyS" || code === "ArrowDown") keys.backward = false;
    else if (code === "KeyA" || code === "ArrowLeft") keys.left = false;
    else if (code === "KeyD" || code === "ArrowRight") keys.right = false;
    else if (code === "ShiftLeft" || code === "ShiftRight") keys.sprint = false;
    else if (code === "Space") keys.jump = false;
    else if (code === "KeyQ") keys.turnLeft = false;
    else if (code === "KeyE") keys.turnRight = false;
  }

  function syncAimingState() {
    const rmbAds = rmbHeld && weaponId !== "fists";
    isAiming = Boolean(rmbAds || forcedAiming || (progInputActive && progInput.aiming));
    _state.isAiming = isAiming;
  }

  // W3C Pointer Events suppress chorded `pointerdown`/`pointerup` while another mouse button
  // is already held (e.g. holding RMB ADS while clicking LMB to fire). Use `mousedown`/`mouseup`
  // for RMB ADS (plus `(e.buttons & 2)` safety sync in `pointermove`) and NEVER stopPropagation
  // or block LMB `mousedown` on `domElement`.
  function handleMouseDown(e) {
    if (!active) return;
    if (domElement && e.target != null && e.target !== domElement) return;
    if (e.button === 0) {
      if (e.isTrusted && !pointerLocked && domElement && e.target === domElement) {
        requestPointerLock();
      }
    } else if (e.button === 2) {
      rmbHeld = true;
      dragLookActive = true;
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        hasLastPointerPos = true;
      } else {
        hasLastPointerPos = false;
      }
      syncAimingState();
    } else if (e.button === 1) {
      mmbDragHeld = true;
      dragLookActive = true;
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        hasLastPointerPos = true;
      } else {
        hasLastPointerPos = false;
      }
    }
  }

  function handlePointerMove(e) {
    if (!active) return;
    // Safety sync against `(e.buttons & 2)` prevents stuck ADS if mouseup occurs off-window
    // while preserving chorded RMB+LMB (`buttons === 3`) ADS seamlessly.
    if (typeof e.buttons === "number") {
      const rmbBit = (e.buttons & 2) !== 0;
      const mmbBit = (e.buttons & 4) !== 0;
      if (rmbHeld && !rmbBit) {
        rmbHeld = false;
      } else if (
        !rmbHeld &&
        rmbBit &&
        (pointerLocked || !domElement || e.target == null || e.target === domElement)
      ) {
        rmbHeld = true;
        if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          hasLastPointerPos = true;
        }
      }
      if (mmbDragHeld && !mmbBit) {
        mmbDragHeld = false;
      }
      dragLookActive = rmbHeld || mmbDragHeld;
      if (!dragLookActive) hasLastPointerPos = false;
      syncAimingState();
    }

    const sens = isAiming ? 0.0022 : 0.0034;
    if (pointerLocked) {
      const dx = Number.isFinite(e.movementX) ? e.movementX : 0;
      const dy = Number.isFinite(e.movementY) ? e.movementY : 0;
      camYaw = wrapAnglePi(camYaw - dx * sens);
      camPitch = clamp(camPitch - dy * sens, MIN_PITCH, MAX_PITCH);
    } else if (dragLookActive) {
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        if (!hasLastPointerPos) {
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          hasLastPointerPos = true;
        } else {
          const dx = e.clientX - lastPointerX;
          const dy = e.clientY - lastPointerY;
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          camYaw = wrapAnglePi(camYaw - dx * (sens * 1.15));
          camPitch = clamp(camPitch - dy * (sens * 1.15), MIN_PITCH, MAX_PITCH);
        }
      }
    }
  }

  function handleMouseUp(e) {
    if (e.button === 2) {
      rmbHeld = false;
      dragLookActive = mmbDragHeld;
      if (!dragLookActive) hasLastPointerPos = false;
      syncAimingState();
    } else if (e.button === 1) {
      mmbDragHeld = false;
      dragLookActive = rmbHeld;
      if (!dragLookActive) hasLastPointerPos = false;
    }
  }

  function handleContextMenu(e) {
    if (!active) return;
    if (!domElement || e.target == null || e.target === domElement) {
      if (typeof e.preventDefault === "function") e.preventDefault();
    }
  }

  function handlePointerLockChange() {
    if (typeof document === "undefined") return;
    pointerLocked = Boolean(domElement && document.pointerLockElement === domElement);
    if (!pointerLocked) {
      hasLastPointerPos = false;
    }
  }

  function handleBlur() {
    clearInputs();
    rmbHeld = false;
    mmbDragHeld = false;
    dragLookActive = false;
    hasLastPointerPos = false;
    syncAimingState();
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("blur", handleBlur);
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("pointerlockchange", handlePointerLockChange);
  }
  if (domElement && typeof domElement.addEventListener === "function") {
    domElement.addEventListener("mousedown", handleMouseDown);
    domElement.addEventListener("contextmenu", handleContextMenu);
  }

  // ==========================================================================
  // PUBLIC API (SPAWN, ENTER/EXIT, HEALTH, WEAPONS, WARMUP, DISPOSAL)
  // ==========================================================================

  function clearInputs() {
    progInputActive = false;
    keys.forward = keys.backward = keys.left = keys.right = keys.sprint = keys.jump = false;
    keys.turnLeft = keys.turnRight = false;
    progInput.moveForward = 0;
    progInput.moveRight = 0;
    progInput.sprint = false;
    progInput.jump = false;
    progInput.aiming = false;
  }

  function setInput(inp) {
    if (!inp) {
      progInputActive = false;
      return;
    }
    progInputActive = true;
    progInput.moveForward = clamp(Number(inp.moveForward) || 0, -1, 1);
    progInput.moveRight = clamp(Number(inp.moveRight) || 0, -1, 1);
    progInput.sprint = Boolean(inp.sprint);
    if (inp.jump) progInput.jump = true;
    if (inp.aiming !== undefined) progInput.aiming = Boolean(inp.aiming);
  }

  function spawnAt(x, z, yaw = 0, yHint = null) {
    if (Number.isFinite(x)) posX = x;
    if (Number.isFinite(z)) posZ = z;
    if (Number.isFinite(yaw)) {
      bodyYaw = wrapAnglePi(yaw);
      camYaw = bodyYaw;
    }
    // Clear previous underground/tunnel ceiling clamp before querying the new spawn surface!
    inTunnel = false;
    tunnelCeilingY = Infinity;
    const surf = querySurface(posX, posZ, Number.isFinite(yHint) ? yHint : posY, _surfScratch);
    posY = Number.isFinite(yHint) ? Math.max(surf.y, yHint) : surf.y;
    inTunnel = Boolean(surf.inTube);
    tunnelCeilingY = Number.isFinite(surf.ceilingY) ? surf.ceilingY : Infinity;
    velX = velY = velZ = 0.0;
    isGrounded = true;
    coyoteTimer = 0.1;
    jumpBufferTimer = 0.0;
    camPitch = -0.05;
    camSnapped = false;
    _camSmoothPivot.set(posX, posY + HIP_PIVOT_Y, posZ);
    camArmScale = 1.0;
    idlePoseBlend = 1.0;
    airBlend = 0.0;
    landAbsorb = 0.0;
    animRunBlend = 0.0;
    fireStanceTimer = 0.0;
    recoilKick = 0.0;
    meleeTimer = 0.0;
    if (rigLoaded) {
      for (let i = 0; i < poseSlots.length; i++) {
        poseSlots[i].bone.quaternion.copy(poseSlots[i].idleQuat);
      }
      if (bones.hips) bones.hips.position.copy(idleHipsPos);
    }

    actorPivot.position.set(posX, posY, posZ);
    actorPivot.rotation.set(0, bodyYaw, 0, "YXZ");
    actorPivot.scale.set(1, 1, 1);
    _state.x = posX;
    _state.y = posY;
    _state.z = posZ;
    _state.yaw = bodyYaw;
    _state.camYaw = camYaw;
    _state.pitch = camPitch;
    _state.camPitch = camPitch;
    _state.isGrounded = true;
    return _state;
  }

  function enterMode(x, z, yaw, yHint = null) {
    ensureLoaded();
    if (isWarmupActive) {
      isWarmupActive = false;
      actorPivot.scale.set(1, 1, 1);
    }
    if (Number.isFinite(x) && Number.isFinite(z)) {
      spawnAt(x, z, Number.isFinite(yaw) ? yaw : bodyYaw, yHint);
    } else {
      const surf = querySurface(posX, posZ, posY, _surfScratch);
      posY = surf.y;
      velX = velY = velZ = 0;
      isGrounded = true;
      camSnapped = false;
      _camSmoothPivot.set(posX, posY + HIP_PIVOT_Y, posZ);
      idlePoseBlend = 1.0;
      airBlend = 0.0;
      landAbsorb = 0.0;
      animRunBlend = 0.0;
      jumpBufferTimer = 0.0;
      actorPivot.scale.set(1, 1, 1);
    }
    active = true;
    rootGroup.visible = true;
    syncWeaponVisibility();
    update(1 / 60, idleClock);
    if (onModeChangeCb) onModeChangeCb(true);
    return _state;
  }

  function exitMode() {
    if (!active) return false;
    active = false;
    rootGroup.visible = false;
    rmbHeld = false;
    mmbDragHeld = false;
    forcedAiming = false;
    isAiming = false;
    dragLookActive = false;
    hasLastPointerPos = false;
    adsBlend = 0.0;
    airBlend = 0.0;
    landAbsorb = 0.0;
    idlePoseBlend = 1.0;
    animRunBlend = 0.0;
    jumpBufferTimer = 0.0;
    fireStanceTimer = 0.0;
    recoilKick = 0.0;
    meleeTimer = 0.0;
    clearInputs();
    fpsWeaponRoot.visible = false;
    actorPivot.visible = true;
    exitPointerLock();
    if (camera) {
      let restoreProj = false;
      if (Number.isFinite(camera.fov) && Math.abs(camera.fov - DEFAULT_RESTORE_FOV) > 0.1) {
        camera.fov = DEFAULT_RESTORE_FOV;
        restoreProj = true;
      }
      if (Number.isFinite(camera.near) && camera.near < DEFAULT_RESTORE_NEAR - 0.01) {
        camera.near = DEFAULT_RESTORE_NEAR;
        restoreProj = true;
      }
      if (restoreProj) camera.updateProjectionMatrix();
    }
    _state.active = false;
    _state.isAiming = false;
    if (onModeChangeCb) onModeChangeCb(false);
    return true;
  }

  function setWeapon(id) {
    const clean = typeof id === "string" && VALID_WEAPONS.includes(id) ? id : "fists";
    if (weaponId !== clean) {
      weaponId = clean;
      _state.weaponId = weaponId;
      syncWeaponVisibility();
      syncAimingState();
    }
    return weaponId;
  }

  function triggerFireFeedback(firedWeaponId = weaponId, kickPitch = 0.03) {
    fireStanceTimer = 1.65;
    if (firedWeaponId === "fists") {
      meleeTimer = 0.28;
      recoilKick = Math.min(1.0, recoilKick + 0.35);
    } else {
      recoilKick = Math.min(1.2, recoilKick + clamp(kickPitch * 12.0, 0.22, 1.0));
      camPitch = clamp(camPitch + clamp(kickPitch, 0.0, 0.14), MIN_PITCH, MAX_PITCH);
    }
  }

  function triggerRecoil(pitchKick = 0.025, yawKick = 0.0) {
    fireStanceTimer = Math.max(fireStanceTimer, 1.4);
    recoilKick = Math.min(1.2, recoilKick + clamp(Math.abs(pitchKick) * 10.0, 0.18, 0.95));
    camPitch = clamp(camPitch + pitchKick, MIN_PITCH, MAX_PITCH);
    if (Number.isFinite(yawKick) && yawKick !== 0) {
      camYaw = wrapAnglePi(camYaw + yawKick);
    }
  }

  function addCameraShake(amount) {
    if (Number.isFinite(amount) && amount > 0) {
      camShake = Math.min(1.0, camShake + amount);
    }
    return camShake;
  }

  function takeDamage(amount) {
    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg <= 0) return { hp, armor, dead: hp <= 0 };
    let rem = dmg;
    if (armor > 0) {
      const absorbed = Math.min(armor, rem);
      armor = Math.max(0, Math.round((armor - absorbed) * 100) / 100);
      rem -= absorbed;
    }
    if (rem > 0) {
      hp = Math.max(0, Math.round((hp - rem) * 100) / 100);
    }
    _state.hp = hp;
    _state.armor = armor;
    camShake = Math.min(0.85, camShake + clamp(dmg / 45.0, 0.08, 0.45));
    if (onDamageCb) onDamageCb({ amount: dmg, hp, armor });
    if (hp <= 0 && onDeathCb) onDeathCb({ x: posX, y: posY, z: posZ });
    return { hp, armor, dead: hp <= 0 };
  }

  function healFull() {
    hp = 100;
    armor = 100;
    _state.hp = 100;
    _state.armor = 100;
    return { hp, armor };
  }

  function setLook(yaw, pitch) {
    if (Number.isFinite(yaw)) camYaw = wrapAnglePi(yaw);
    if (Number.isFinite(pitch)) camPitch = clamp(pitch, MIN_PITCH, MAX_PITCH);
  }

  function addLookDelta(dYaw, dPitch) {
    if (Number.isFinite(dYaw)) camYaw = wrapAnglePi(camYaw + dYaw);
    if (Number.isFinite(dPitch)) camPitch = clamp(camPitch + dPitch, MIN_PITCH, MAX_PITCH);
  }

  function setAiming(on) {
    forcedAiming = Boolean(on);
    syncAimingState();
    return isAiming;
  }

  function toggleAiming() {
    return setAiming(!forcedAiming);
  }

  function requestPointerLock() {
    if (domElement && typeof domElement.requestPointerLock === "function") {
      try {
        const ret = domElement.requestPointerLock();
        if (ret && typeof ret.catch === "function") ret.catch(() => {});
      } catch {
        // ignore browser gesture lock rejections
      }
    }
  }

  function exitPointerLock() {
    if (
      typeof document !== "undefined" &&
      domElement &&
      document.pointerLockElement === domElement &&
      typeof document.exitPointerLock === "function"
    ) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore pointer lock exit rejections
      }
    }
  }

  /**
   * Boot HDR PSO Pre-Warm Helper (zero cold ANGLE compile hitch on first enterMode!).
   */
  function setWarmup(on, cam = null) {
    const enable = Boolean(on);
    if (enable) {
      ensureLoaded();
      isWarmupActive = true;
      let wx = posX;
      let wy = posY;
      let wz = posZ;
      if (cam && cam.position) {
        if (typeof cam.getWorldDirection === "function") cam.getWorldDirection(_warmDir);
        else _warmDir.set(0, 0, -1);
        wx = cam.position.x + _warmDir.x * 14.0;
        wy = cam.position.y + _warmDir.y * 14.0;
        wz = cam.position.z + _warmDir.z * 14.0;
      }
      rootGroup.visible = true;
      actorPivot.position.set(wx, wy, wz);
      actorPivot.scale.set(0.02, 0.02, 0.02);
      // Warm both the character SkinnedMesh/fallback AND weapon PBR + C4 emissive materials!
      if (weaponArsenal.meshes.rpg) weaponArsenal.meshes.rpg.visible = true;
      if (weaponArsenal.meshes.c4) weaponArsenal.meshes.c4.visible = true;
    } else if (isWarmupActive) {
      isWarmupActive = false;
      actorPivot.scale.set(1, 1, 1);
      actorPivot.position.set(posX, posY, posZ);
      syncWeaponVisibility();
      rootGroup.visible = active;
    }
  }

  function setCallbacks(cbs = {}) {
    if (typeof cbs.sampleSurface === "function") sampleSurfaceCb = cbs.sampleSurface;
    if (typeof cbs.resolveCollision === "function") resolveCollisionCb = cbs.resolveCollision;
    if (typeof cbs.sweepCameraArm === "function") sweepCameraArmCb = cbs.sweepCameraArm;
    if (cbs.tunnelsSystem !== undefined) tunnelsSystem = cbs.tunnelsSystem || null;
    if (cbs.buildingDestruction !== undefined) buildingDestruction = cbs.buildingDestruction || null;
    if (typeof cbs.onDamage === "function") onDamageCb = cbs.onDamage;
    if (typeof cbs.onDeath === "function") onDeathCb = cbs.onDeath;
    if (typeof cbs.onModeChange === "function") onModeChangeCb = cbs.onModeChange;
  }

  function setViewMode(mode) {
    const clean = mode === "fps" ? "fps" : "tps";
    if (viewMode === clean) return viewMode;
    viewMode = clean;
    camSnapped = false;
    syncWeaponVisibility();
    if (active) updateCamera(1 / 60);
    _state.viewMode = viewMode;
    return viewMode;
  }

  function toggleViewMode() {
    return setViewMode(viewMode === "fps" ? "tps" : "fps");
  }

  function getViewMode() {
    return viewMode;
  }

  function getStats() {
    const weaponVisible = weaponId !== "fists" && Boolean(weaponArsenal.meshes[weaponId]);
    const activeDrawCalls = active ? (viewMode === "fps" ? (weaponVisible ? 1 : 0) : 1 + (weaponVisible ? 1 : 0)) : 0;
    return {
      active,
      viewMode,
      rigLoaded,
      weaponId,
      activeDrawCalls,
      maxDrawCalls: 2,
      hp,
      armor,
      isAiming,
      isGrounded,
      adsBlend,
      pointerLocked,
    };
  }

  function dispose() {
    disposed = true;
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("blur", handleBlur);
    }
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
    }
    if (domElement && typeof domElement.removeEventListener === "function") {
      domElement.removeEventListener("mousedown", handleMouseDown);
      domElement.removeEventListener("contextmenu", handleContextMenu);
    }
    if (mixer) mixer.stopAllAction();
    fallback.geo.dispose();
    fallback.mat.dispose();
    for (let i = 0; i < weaponArsenal.geometries.length; i++) {
      weaponArsenal.geometries[i].dispose();
    }
    weaponArsenal.sharedMat.dispose();
    weaponArsenal.c4LedMat.dispose();
    if (rigMaterial && typeof rigMaterial.dispose === "function") {
      rigMaterial.dispose();
    }
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  return {
    group: rootGroup,
    enterMode,
    exitMode,
    isActive: () => active,
    spawnAt,
    update,
    step: update,
    getState: () => _state,
    getMuzzleWorldPosition: (out = null) => {
      if (out && typeof out.copy === "function") return out.copy(_muzzlePos);
      return _muzzlePos;
    },
    setWeapon,
    getWeapon: () => weaponId,
    setViewMode,
    toggleViewMode,
    getViewMode,
    setAiming,
    toggleAiming,
    isAiming: () => isAiming,
    setLook,
    addLookDelta,
    setInput,
    clearInputs,
    requestPointerLock,
    exitPointerLock,
    triggerFireFeedback,
    triggerRecoil,
    addCameraShake,
    takeDamage,
    healFull,
    getHp: () => hp,
    getArmor: () => armor,
    setHp: (v) => {
      hp = clamp(Number(v) || 0, 0, 100);
      _state.hp = hp;
      return hp;
    },
    setArmor: (v) => {
      armor = clamp(Number(v) || 0, 0, 100);
      _state.armor = armor;
      return armor;
    },
    ensureLoaded,
    whenReady: () => readyPromise,
    loadFromBuffer,
    setWarmup,
    setCallbacks,
    getStats,
    dispose,
  };
}

export const PlayerCharacter = createPlayerCharacter;
export default createPlayerCharacter;
