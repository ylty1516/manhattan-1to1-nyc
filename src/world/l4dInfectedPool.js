import * as THREE from "three";
import {
  PEDESTRIAN_ARCHETYPES,
  loadPedestrianTemplate,
  createTripoActorSlot,
  restoreActorRestPose,
} from "./pedestrianRigLoader.js";

/**
 * Phase 27 Optimized L4D-Style Close-Range Infected Actor Pool (`src/world/l4dInfectedPool.js`)
 * ----------------------------------------------------------------------------
 * - LAZY-LOADED only on first FPS Soldier / Crisis Tank entry (0 MB RAM/VRAM & 0 DCs at boot!).
 * - Reuses 6 Mixamo-rigged Tripo PBR human GLBs (already WebP+meshopt compressed & downscaled in loadPedestrianTemplate).
 * - Zero double material clones: patches `slot.material` directly with necrotic pallor + dried bloodtint.
 * - Camera-Frustum Priority: prioritizes infected inside camera forward cone (`dot > -0.15` or `< 10m`).
 * - Half-Rate Staggered Skinning LOD: actors `> 16m` from camera update bones at 30 Hz on alternating parity.
 * - Adaptive pool cap: `10` actors on integrated GPUs (Iris Xe), `16` on discrete GPUs (RTX 3060).
 */

export const MAX_L4D_ACTORS = 16;
const L4D_RIG_RADIUS = 38.0;

const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _tintCol = new THREE.Color();

function patchInfectedMaterialInPlace(mat, kindTintHex, emissiveHex = 0x000000, emissiveStr = 0.0) {
  if (!mat || !mat.isMaterial) return mat;
  if (mat.color) {
    mat.userData = mat.userData || {};
    mat.userData._l4dBaseColor = mat.color.clone();
    _tintCol.setHex(kindTintHex);
    mat.color.multiply(_tintCol);
  }
  if (Number.isFinite(mat.roughness)) {
    mat.roughness = Math.min(1.0, Math.max(0.68, mat.roughness + 0.16));
  }
  if (Number.isFinite(mat.metalness)) {
    mat.metalness = Math.min(0.18, mat.metalness * 0.5);
  }
  if (mat.emissive && emissiveStr > 0) {
    mat.emissive.setHex(emissiveHex);
    mat.emissiveIntensity = emissiveStr;
  }
  return mat;
}

function cacheBones(root) {
  const map = { spine: null, spine1: null, head: null, leftArm: null, rightArm: null, leftForeArm: null, rightForeArm: null };
  if (!root) return map;
  root.traverse((obj) => {
    if (!obj.isBone) return;
    const n = (obj.name || "").toLowerCase();
    if (!map.spine && n.includes("spine") && !n.includes("spine1") && !n.includes("spine2")) map.spine = obj;
    else if (!map.spine1 && n.includes("spine1")) map.spine1 = obj;
    else if (!map.head && n.endsWith("head")) map.head = obj;
    else if (!map.leftArm && n.includes("leftarm") && !n.includes("fore")) map.leftArm = obj;
    else if (!map.rightArm && n.includes("rightarm") && !n.includes("fore")) map.rightArm = obj;
    else if (!map.leftForeArm && n.includes("leftforearm")) map.leftForeArm = obj;
    else if (!map.rightForeArm && n.includes("rightforearm")) map.rightForeArm = obj;
  });
  return map;
}

function applyZombiePose(actor, kind, elapsed, phase, hitFlash) {
  const bones = actor.zBones;
  if (!bones) return;
  const wobble = Math.sin(elapsed * (kind === 1 ? 11.5 : 4.2) + phase);
  const wobble2 = Math.cos(elapsed * (kind === 1 ? 9.8 : 3.6) + phase * 1.3);

  if (bones.spine) {
    const pitch = kind === 1 ? 0.44 : kind === 2 ? 0.24 : 0.28 + wobble * 0.05;
    const roll = kind === 0 ? 0.10 + wobble2 * 0.05 : wobble2 * 0.04;
    _qDelta.setFromEuler(_euler.set(pitch, 0, roll));
    bones.spine.quaternion.multiply(_qDelta);
  }
  if (bones.spine1) {
    const pitch = kind === 1 ? 0.18 : 0.14;
    _qDelta.setFromAxisAngle(_axisX, pitch);
    bones.spine1.quaternion.multiply(_qDelta);
  }
  if (bones.head) {
    const tiltZ = (kind === 0 ? 0.26 : 0.10) + wobble2 * 0.08;
    const pitchX = hitFlash > 0 ? -0.32 : kind === 1 ? -0.18 : 0.12;
    _qDelta.setFromEuler(_euler.set(pitchX, wobble * 0.12, tiltZ));
    bones.head.quaternion.multiply(_qDelta);
  }
  const reachL = kind === 1 ? -0.95 + wobble * 0.35 : -1.25 + wobble * 0.14;
  const reachR = kind === 1 ? -0.95 - wobble * 0.35 : -1.18 - wobble2 * 0.14;
  if (bones.leftArm) {
    _qDelta.setFromAxisAngle(_axisX, reachL);
    bones.leftArm.quaternion.multiply(_qDelta);
    _qDelta.setFromAxisAngle(_axisZ, -0.12);
    bones.leftArm.quaternion.multiply(_qDelta);
  }
  if (bones.rightArm) {
    _qDelta.setFromAxisAngle(_axisX, reachR);
    bones.rightArm.quaternion.multiply(_qDelta);
    _qDelta.setFromAxisAngle(_axisZ, 0.12);
    bones.rightArm.quaternion.multiply(_qDelta);
  }
  if (bones.leftForeArm) {
    _qDelta.setFromAxisAngle(_axisX, -0.38 + wobble * 0.12);
    bones.leftForeArm.quaternion.multiply(_qDelta);
  }
  if (bones.rightForeArm) {
    _qDelta.setFromAxisAngle(_axisX, -0.32 - wobble * 0.12);
    bones.rightForeArm.quaternion.multiply(_qDelta);
  }
}

export function createL4DInfectedPool({ sampleTerrain, maxActors = MAX_L4D_ACTORS } = {}) {
  const poolCap = Math.max(4, Math.min(MAX_L4D_ACTORS, maxActors | 0));
  const group = new THREE.Group();
  group.name = "NYC_L4D_Infected_RigPool";
  group.visible = false;

  const actors = [];
  const assignedMap = new Map();
  const hiddenZombieSet = new Set();
  const keepIdx = new Set();
  const nearBuf = [];
  let loadPromise = null;
  let loaded = false;
  let activeCount = 0;
  let frameCounter = 0;

  const KIND_LOOK = [
    { tint: 0x9c8e86, em: 0x1a0404, emStr: 0.08, scale: 1.02 },
    { tint: 0xb8745e, em: 0x330806, emStr: 0.12, scale: 0.99 },
    { tint: 0x626b6e, em: 0x140806, emStr: 0.10, scale: 1.24 },
    { tint: 0x9cc058, em: 0x4b7010, emStr: 0.42, scale: 1.05 },
  ];

  async function ensureLoaded() {
    if (loaded) return true;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        const specs = PEDESTRIAN_ARCHETYPES;
        const templates = [];
        const loadedAll = await Promise.all(
          specs.map(async (sp, i) => {
            try {
              const tpl = await loadPedestrianTemplate(sp);
              return tpl && tpl.scene ? { tpl, specIdx: i } : null;
            } catch (err) {
              console.warn("[L4DPool] skipped archetype", sp.id, err?.message || err);
              return null;
            }
          })
        );
        for (const item of loadedAll) {
          if (item) templates.push(item);
        }
        if (templates.length === 0) return false;

        for (let i = 0; i < poolCap; i++) {
          const pick = templates[i % templates.length];
          const slot = createTripoActorSlot(pick.tpl, pick.specIdx, i);
          const root = slot && (slot.outerRoot || slot.root);
          if (!slot || !root) continue;
          root.visible = false;
          root.frustumCulled = true;
          if (slot.skinnedMesh) slot.skinnedMesh.visible = false;
          // Reuse `slot.material` cloned once inside `createTripoActorSlot` (ZERO double clone!)
          const patchedMats = [];
          if (slot.material) {
            patchInfectedMaterialInPlace(slot.material, KIND_LOOK[0].tint, 0x1a0404, 0.08);
            patchedMats.push(slot.material);
          } else {
            root.traverse((obj) => {
              if (obj.isMesh && obj.material) {
                const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
                for (let mIdx = 0; mIdx < ms.length; mIdx++) {
                  patchInfectedMaterialInPlace(ms[mIdx], KIND_LOOK[0].tint, 0x1a0404, 0.08);
                  patchedMats.push(ms[mIdx]);
                }
              }
            });
          }
          group.add(root);
          actors.push({
            slot,
            root,
            mats: patchedMats,
            zBones: cacheBones(root),
            zombieIdx: -1,
            kind: -1,
            active: false,
            lastFlash: false,
            accumDt: 0,
          });
        }
        loaded = actors.length > 0;
        console.info(`[L4DPool] loaded ${actors.length}/${poolCap} Mixamo infected actors from ${templates.length} archetypes`);
        return loaded;
      } catch (err) {
        console.warn("[L4DPool] load failed:", err);
        return false;
      } finally {
        loadPromise = null;
      }
    })();
    return loadPromise;
  }

  function applyKindAppearance(actor, kind, isFlashing) {
    if (actor.kind === kind && actor.lastFlash === isFlashing) return;
    const look = KIND_LOOK[kind] || KIND_LOOK[0];
    actor.kind = kind;
    actor.lastFlash = isFlashing;
    actor.root.scale.setScalar(look.scale);
    _tintCol.setHex(look.tint);
    for (let i = 0; i < actor.mats.length; i++) {
      const m = actor.mats[i];
      if (!m) continue;
      if (m.color && m.userData?._l4dBaseColor) {
        m.color.copy(m.userData._l4dBaseColor).multiply(_tintCol);
      }
      if (m.emissive) {
        m.emissive.setHex(isFlashing ? 0x7a1212 : look.em);
        m.emissiveIntensity = isFlashing ? 0.28 : look.emStr;
      }
    }
  }

  function clearAssignments() {
    hiddenZombieSet.clear();
    assignedMap.clear();
    for (let i = 0; i < actors.length; i++) {
      actors[i].active = false;
      actors[i].zombieIdx = -1;
      actors[i].accumDt = 0;
      actors[i].root.visible = false;
      if (actors[i].slot?.skinnedMesh) actors[i].slot.skinnedMesh.visible = false;
    }
    activeCount = 0;
  }

  function update(dt, elapsed, cameraPos, cameraFwd, zombieHorde, enabled = false) {
    if (!enabled || !zombieHorde || !cameraPos) {
      if (group.visible) group.visible = false;
      if (activeCount > 0 || hiddenZombieSet.size > 0) clearAssignments();
      return hiddenZombieSet;
    }

    if (!loaded) {
      ensureLoaded();
      group.visible = false;
      return hiddenZombieSet;
    }

    frameCounter++;
    group.visible = true;
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    const fx = cameraFwd ? cameraFwd.x : 0;
    const fz = cameraFwd ? cameraFwd.z : 1;
    const fLen = Math.hypot(fx, fz) || 1;
    const fnx = fx / fLen;
    const fnz = fz / fLen;

    nearBuf.length = 0;
    // Fetch slightly more candidates so frustum priority selects visible forward zombies first!
    const nCand = typeof zombieHorde.getNearbyAliveForRig === "function"
      ? zombieHorde.getNearbyAliveForRig(cameraPos.x, cameraPos.z, L4D_RIG_RADIUS, actors.length * 2, nearBuf, cameraPos.y)
      : 0;

    if (nCand > actors.length) {
      for (let i = 0; i < nCand; i++) {
        const z = nearBuf[i];
        const dx = z.x - cameraPos.x;
        const dz = z.z - cameraPos.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const dot = (dx * fnx + dz * fnz) / dist;
        z._score = (dot > -0.15 || dist < 10.0 ? 0.0 : 40.0) + dist;
      }
      nearBuf.sort((a, b) => a._score - b._score);
    }
    const nNear = Math.min(actors.length, nCand);

    hiddenZombieSet.clear();
    keepIdx.clear();
    for (let i = 0; i < nNear; i++) keepIdx.add(nearBuf[i].idx);

    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.active && !keepIdx.has(a.zombieIdx)) {
        assignedMap.delete(a.zombieIdx);
        a.active = false;
        a.zombieIdx = -1;
        a.accumDt = 0;
        a.root.visible = false;
        if (a.slot?.skinnedMesh) a.slot.skinnedMesh.visible = false;
      }
    }

    let cnt = 0;
    for (let i = 0; i < nNear; i++) {
      const z = nearBuf[i];
      let aIdx = assignedMap.get(z.idx);
      let freshlyBound = false;
      if (aIdx === undefined) {
        for (let k = 0; k < actors.length; k++) {
          if (!actors[k].active) { aIdx = k; break; }
        }
        if (aIdx === undefined) continue;
        const a = actors[aIdx];
        a.active = true;
        a.zombieIdx = z.idx;
        a.accumDt = 0;
        assignedMap.set(z.idx, aIdx);
        freshlyBound = true;
      }
      const actor = actors[aIdx];
      actor.root.visible = true;
      if (actor.slot?.skinnedMesh) actor.slot.skinnedMesh.visible = true;
      actor.root.position.set(z.x, z.y, z.z);
      actor.root.rotation.set(0, z.yaw, 0);
      applyKindAppearance(actor, z.kind, z.hitFlash > 0);

      // Half-rate staggered 30 Hz skinning LOD for actors > 16m away (halves CPU/GPU boneTexture cost!)
      const dx = z.x - cameraPos.x;
      const dz = z.z - cameraPos.z;
      const farSkin = dx * dx + dz * dz > 16.0 * 16.0;
      actor.accumDt += safeDt;
      const shouldStepBones = freshlyBound || !farSkin || ((frameCounter + aIdx) & 1) === 0;
      if (shouldStepBones) {
        const stepDt = Math.min(0.1, actor.accumDt);
        actor.accumDt = 0;
        restoreActorRestPose(actor.slot, false);
        if (actor.slot.mixer) {
          const animSpeed = z.kind === 1 ? 1.85 : z.kind === 2 ? 0.78 : 1.02;
          if (actor.slot.runAction && actor.slot.walkAction) {
            const isRun = z.kind === 1;
            actor.slot.runAction.setEffectiveWeight(isRun ? 1.0 : 0.0);
            actor.slot.walkAction.setEffectiveWeight(isRun ? 0.0 : 1.0);
          }
          actor.slot.mixer.update(stepDt * animSpeed);
        }
        applyZombiePose(actor, z.kind, elapsed || 0, z.phase || 0, z.hitFlash || 0);
      }
      hiddenZombieSet.add(z.idx);
      cnt++;
    }

    activeCount = cnt;
    return hiddenZombieSet;
  }

  function getStats() {
    return {
      loaded,
      poolCap,
      poolSize: actors.length,
      activeCount,
      drawCallsApprox: group.visible ? activeCount : 0,
      hasSampleTerrain: typeof sampleTerrain === "function",
    };
  }

  function dispose() {
    clearAssignments();
    for (const a of actors) {
      if (a.slot?.mixer) a.slot.mixer.stopAllAction();
      if (a.slot?.material) a.slot.material.dispose?.();
    }
    actors.length = 0;
  }

  return {
    group,
    ensureLoaded,
    update,
    getHiddenIndices: () => hiddenZombieSet,
    getStats,
    dispose,
  };
}

export default createL4DInfectedPool;
