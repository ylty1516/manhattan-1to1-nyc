import * as THREE from "three";
import {
  PEDESTRIAN_ARCHETYPES,
  loadPedestrianTemplate,
  createTripoActorSlot,
  restoreActorRestPose,
  downscaleGlbTextures,
} from "./pedestrianRigLoader.js";

/**
 * Phase 25 L4D-Style Realistic Close-Range Infected Actor Pool (`src/world/l4dInfectedPool.js`)
 * ----------------------------------------------------------------------------
 * - LAZY-LOADED only on first FPS Soldier entry (0 MB RAM/VRAM & 0 DCs at Commander boot!).
 * - Reuses our 6 Mixamo-rigged Tripo PBR human GLBs (downscaled <= 512px textures),
 *   creating a zero-GC pool of `16` unique infected SkinnedMeshes.
 * - Applies necrotic desaturated pallor + dried bloodtint PBR look per zombie kind:
 *     0 Walker  — hunched shambling stride, outstretched clutching arms, eerie head tilt
 *     1 Runner  — frantic +26° forward sprint lean, wild swinging arms
 *     2 Breaker — 1.24x hulking riot brute silhouette, heavy darkened armor tint
 *     3 Bomber  — pale toxic-lime hazmat bioluminescent pulse
 * - Strictly obeys Three.js r172 PropertyMixer non-cumulative bone reset invariant via `restoreActorRestPose`.
 */

export const MAX_L4D_ACTORS = 16;
const L4D_RIG_RADIUS = 48.0;

const _qDelta = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

function patchInfectedMaterial(mat, kindTintHex, emissiveHex = 0x000000, emissiveStr = 0.0) {
  if (!mat || !mat.isMaterial) return mat;
  const cloned = mat.clone();
  if (cloned.color) {
    // Necrotic desaturated flesh/clothing tint
    cloned.color.multiply(new THREE.Color(kindTintHex));
  }
  if (Number.isFinite(cloned.roughness)) {
    cloned.roughness = Math.min(1.0, Math.max(0.68, cloned.roughness + 0.16));
  }
  if (Number.isFinite(cloned.metalness)) {
    cloned.metalness = Math.min(0.18, cloned.metalness * 0.5);
  }
  if (cloned.emissive && emissiveStr > 0) {
    cloned.emissive.setHex(emissiveHex);
    cloned.emissiveIntensity = emissiveStr;
  }
  return cloned;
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

  // Spine hunch (Runner leans dramatically forward; Walker shambles asymmetrically)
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
  // Eerie tilted zombie head
  if (bones.head) {
    const tiltZ = (kind === 0 ? 0.26 : 0.10) + wobble2 * 0.08;
    const pitchX = hitFlash > 0 ? -0.32 : kind === 1 ? -0.18 : 0.12;
    _qDelta.setFromEuler(_euler.set(pitchX, wobble * 0.12, tiltZ));
    bones.head.quaternion.multiply(_qDelta);
  }
  // Outstretched clutching L4D zombie arms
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

export function createL4DInfectedPool({ sampleTerrain } = {}) {
  const group = new THREE.Group();
  group.name = "NYC_L4D_Infected_RigPool";
  group.visible = false;

  const actors = []; // { slot, root, zBones, zombieIdx, kind, baseMats, active, baseScale }
  const assignedMap = new Map(); // zombieIdx -> actorIndex
  const hiddenZombieSet = new Set();
  const nearBuf = [];
  let loadPromise = null;
  let loaded = false;
  let activeCount = 0;

  // Per-kind necrotic PBR tint palette
  const KIND_LOOK = [
    { tint: 0x9c8e86, em: 0x1a0404, emStr: 0.08, scale: 1.02 }, // 0 Walker: pale ash + faint dried blood
    { tint: 0xb8745e, em: 0x330806, emStr: 0.12, scale: 0.99 }, // 1 Runner: reddish frantic tone
    { tint: 0x626b6e, em: 0x140806, emStr: 0.10, scale: 1.24 }, // 2 Breaker: hulking brute
    { tint: 0x9cc058, em: 0x4b7010, emStr: 0.42, scale: 1.05 }, // 3 Bomber: toxic bioluminescent hazmat
  ];

  async function ensureLoaded() {
    if (loaded) return true;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        const specs = PEDESTRIAN_ARCHETYPES;
        const templates = [];
        for (let i = 0; i < specs.length; i++) {
          try {
            const tpl = await loadPedestrianTemplate(specs[i]);
            if (tpl && tpl.scene) {
              downscaleGlbTextures(tpl.scene, 512);
              templates.push({ tpl, specIdx: i });
            }
          } catch (err) {
            console.warn("[L4DPool] skipped archetype", specs[i].id, err?.message || err);
          }
        }
        if (templates.length === 0) return false;

        for (let i = 0; i < MAX_L4D_ACTORS; i++) {
          const pick = templates[i % templates.length];
          const slot = createTripoActorSlot(pick.tpl, pick.specIdx, i);
          const root = slot && (slot.outerRoot || slot.root);
          if (!slot || !root) continue;
          root.visible = false;
          root.frustumCulled = true;
          if (slot.skinnedMesh) slot.skinnedMesh.visible = false;
          const patchedMats = [];
          root.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = false;
              obj.receiveShadow = true;
              if (obj.material) {
                const clonePatch = (m) => {
                  const cm = patchInfectedMaterial(m, KIND_LOOK[0].tint, 0x1a0404, 0.08);
                  if (cm && cm.color) cm.userData._l4dBaseColor = m.color ? m.color.clone() : new THREE.Color(0xffffff);
                  patchedMats.push(cm);
                  return cm;
                };
                obj.material = Array.isArray(obj.material)
                  ? obj.material.map(clonePatch)
                  : clonePatch(obj.material);
              }
            }
          });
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
          });
        }
        loaded = actors.length > 0;
        console.info(`[L4DPool] loaded ${actors.length} Mixamo infected actors from ${templates.length} archetypes`);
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
    const tintCol = new THREE.Color(look.tint);
    for (let i = 0; i < actor.mats.length; i++) {
      const m = actor.mats[i];
      if (!m) continue;
      if (m.color && m.userData?._l4dBaseColor) {
        m.color.copy(m.userData._l4dBaseColor).multiply(tintCol);
      }
      if (m.emissive) {
        m.emissive.setHex(isFlashing ? 0xef4444 : look.em);
        m.emissiveIntensity = isFlashing ? 0.95 : look.emStr;
      }
    }
  }

  function clearAssignments() {
    hiddenZombieSet.clear();
    assignedMap.clear();
    for (let i = 0; i < actors.length; i++) {
      actors[i].active = false;
      actors[i].zombieIdx = -1;
      actors[i].root.visible = false;
      if (actors[i].slot?.skinnedMesh) actors[i].slot.skinnedMesh.visible = false;
    }
    activeCount = 0;
  }

  function update(dt, elapsed, cameraPos, _cameraFwd, zombieHorde, enabled = false) {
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

    group.visible = true;
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    nearBuf.length = 0;
    const nNear = typeof zombieHorde.getNearbyAliveForRig === "function"
      ? zombieHorde.getNearbyAliveForRig(cameraPos.x, cameraPos.z, L4D_RIG_RADIUS, actors.length, nearBuf, cameraPos.y)
      : 0;

    // Mark keep-set of zombie indices
    hiddenZombieSet.clear();
    const keepIdx = new Set();
    for (let i = 0; i < nNear; i++) keepIdx.add(nearBuf[i].idx);

    // Release actors whose zombies left radius or died
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.active && !keepIdx.has(a.zombieIdx)) {
        assignedMap.delete(a.zombieIdx);
        a.active = false;
        a.zombieIdx = -1;
        a.root.visible = false;
        if (a.slot?.skinnedMesh) a.slot.skinnedMesh.visible = false;
      }
    }

    // Bind nearby zombies to free actors
    let cnt = 0;
    for (let i = 0; i < nNear; i++) {
      const z = nearBuf[i];
      let aIdx = assignedMap.get(z.idx);
      if (aIdx === undefined) {
        for (let k = 0; k < actors.length; k++) {
          if (!actors[k].active) { aIdx = k; break; }
        }
        if (aIdx === undefined) continue;
        const a = actors[aIdx];
        a.active = true;
        a.zombieIdx = z.idx;
        assignedMap.set(z.idx, aIdx);
      }
      const actor = actors[aIdx];
      actor.root.visible = true;
      if (actor.slot?.skinnedMesh) actor.slot.skinnedMesh.visible = true;
      actor.root.position.set(z.x, z.y, z.z);
      actor.root.rotation.set(0, z.yaw, 0);
      applyKindAppearance(actor, z.kind, z.hitFlash > 0);

      // Obey Three.js r172 PropertyMixer non-cumulative bone reset invariant!
      restoreActorRestPose(actor.slot, false);
      if (actor.slot.mixer) {
        const animSpeed = z.kind === 1 ? 1.85 : z.kind === 2 ? 0.78 : 1.02;
        if (actor.slot.runAction && actor.slot.walkAction) {
          const isRun = z.kind === 1;
          actor.slot.runAction.setEffectiveWeight(isRun ? 1.0 : 0.0);
          actor.slot.walkAction.setEffectiveWeight(isRun ? 0.0 : 1.0);
        }
        actor.slot.mixer.update(safeDt * animSpeed);
      }
      applyZombiePose(actor, z.kind, elapsed || 0, z.phase || 0, z.hitFlash || 0);
      hiddenZombieSet.add(z.idx);
      cnt++;
    }

    activeCount = cnt;
    return hiddenZombieSet;
  }

  function getStats() {
    return {
      loaded,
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
      a.root.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of ms) m?.dispose?.();
        }
      });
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
