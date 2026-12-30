import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * Tripo Studio HD PBR GLB Loader, 4-Wheel THREE.Bone Auto-Rigger,
 * Showroom Automotive Clearcoat Upgrader & Sculpted Procedural Vehicle Fallback
 * ----------------------------------------------------------------------------
 * Coordinate Convention (matching playerVehicle.js):
 *   Front = +Z, Rear = -Z, Up = +Y, Left = +X, Right = -X
 *   Tire bottoms rest strictly at y = 0.000m.
 *
 * Bone Hierarchy (identical for BOTH Tripo GLB rigs AND sculpted procedural fallbacks):
 *   RootBone (THREE.Bone)
 *    ├─ ChassisBone (THREE.Bone)         -> chassis pitch/roll/heave + anchored VFX sockets
 *    ├─ FL_SteerBone (THREE.Bone)        -> Y steering knuckle + Y suspension travel
 *    │   └─ FL_WheelBone (THREE.Bone)    -> X rolling spin + FL wheel mesh(es) + glowing rotor
 *    ├─ FR_SteerBone (THREE.Bone)        -> Y steering knuckle + Y suspension travel
 *    │   └─ FR_WheelBone (THREE.Bone)    -> X rolling spin + FR wheel mesh(es) + glowing rotor
 *    ├─ RL_WheelBone (THREE.Bone)        -> Y suspension travel + X rolling spin + RL mesh(es) + rotor
 *    └─ RR_WheelBone (THREE.Bone)        -> Y suspension travel + X rolling spin + RR mesh(es) + rotor
 */

// Exact per-car orientation & anchor calibration verified on all 6 real Tripo Studio HD v3.1 GLBs:
//   - taxi, police, supercar, porsche, gwagon have front along +X -> yawOffsetRad = -PI/2 maps +X -> +Z
//   - muscle.glb was exported rear-first (front along -X) -> yawOffsetRad = +PI/2 maps -X -> +Z!
// headlightFrac / taillightFrac specify [xFractionOfLocalBodyHalfWidth, yFractionOfHeight] and are
// automatically snapped flush onto the exact curved Tripo chassis surface vertices (ZERO protruding boxes!).
export const VEHICLE_RIG_CALIBRATION = {
  taxi: {
    yawOffsetRad: -Math.PI * 0.5,
    scaleMultiplier: 1.0,
    clearcoat: 0.96,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.42,
    headlightFrac: [0.76, 0.45],
    taillightFrac: [0.78, 0.44],
    headlightHaloSize: [0.34, 0.24],
    taillightHaloSize: [0.32, 0.22],
    taxiMedallionZ: -0.22,
    exhaustY: 0.30,
  },
  police: {
    yawOffsetRad: -Math.PI * 0.5,
    scaleMultiplier: 0.90,
    clearcoat: 0.98,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.45,
    headlightFrac: [0.76, 0.53],
    taillightFrac: [0.78, 0.55],
    headlightHaloSize: [0.36, 0.24],
    taillightHaloSize: [0.30, 0.26],
    exhaustY: 0.34,
  },
  supercar: {
    yawOffsetRad: -Math.PI * 0.5,
    scaleMultiplier: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
    headlightFrac: [0.74, 0.50],
    taillightFrac: [0.70, 0.62],
    headlightHaloSize: [0.34, 0.22],
    taillightHaloSize: [0.38, 0.16],
    exhaustY: 0.36,
  },
  porsche: {
    yawOffsetRad: -Math.PI * 0.5,
    scaleMultiplier: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.045,
    envMapIntensity: 1.52,
    headlightFrac: [0.72, 0.51],
    taillightFrac: [0.68, 0.54],
    headlightHaloSize: [0.30, 0.24],
    taillightHaloSize: [0.36, 0.14],
    exhaustY: 0.28,
  },
  muscle: {
    yawOffsetRad: +Math.PI * 0.5,
    scaleMultiplier: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.48,
    headlightFrac: [0.74, 0.47],
    taillightFrac: [0.58, 0.59],
    headlightHaloSize: [0.36, 0.20],
    taillightHaloSize: [0.38, 0.16],
    exhaustY: 0.33,
  },
  gwagon: {
    yawOffsetRad: -Math.PI * 0.5,
    scaleMultiplier: 0.94,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.45,
    headlightFrac: [0.72, 0.47],
    taillightFrac: [0.80, 0.37],
    headlightHaloSize: [0.32, 0.28],
    taillightHaloSize: [0.28, 0.18],
    exhaustY: 0.42,
  },
};

const WHEEL_NAME_RE = /(wheel|tire|tyre|rim|alloy|hubcap|hub_wheel|wheelhub)/i;
const STEERING_WHEEL_RE = /(steer|steering|cockpit|interior|dash|cabin)/i;
const GLASS_NAME_RE = /(glass|window|windshield|windscreen|visor|canopy|sunroof)/i;
const CHROME_NAME_RE = /(chrome|grille|grill|exhaust|muffler|pipe|mirror_glass|badge|emblem)/i;
const LIGHT_NAME_RE = /(light|lamp|headlight|taillight|brake|drl|led|signal|beacon|siren)/i;
const FRONT_NAME_RE = /(front|headlight|headlamp|grille|grill|hood|bonnet|bumper_f|f_bumper|windshield|pushbar)/i;
const REAR_NAME_RE = /(rear|back|taillight|taillamp|trunk|boot|spoiler|wing|diffuser|exhaust|muffler|tailpipe)/i;
const TAXI_ROOF_RE = /(taxi|medallion|topper|roof_sign|sign)/i;
const SIREN_ROOF_RE = /(siren|lightbar|beacon|strobe|police_light)/i;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// ============================================================================
// 1. SHARED AUTOMOTIVE VFX & LIGHTING SOCKET BUILDER
//    Works identically on Tripo GLB bounds AND sculpted procedural cars!
// ============================================================================

// Shared soft radial-gradient additive glow texture for flush Tripo light halos (zero solid box edges!)
let _sharedRadialHaloTex = null;
function getRadialHaloTexture() {
  if (_sharedRadialHaloTex) return _sharedRadialHaloTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) {
    const ny = ((py + 0.5) / size) * 2.0 - 1.0;
    for (let px = 0; px < size; px++) {
      const nx = ((px + 0.5) / size) * 2.0 - 1.0;
      const r = Math.hypot(nx, ny);
      const core = Math.exp(-r * r * 6.5);
      const bloom = Math.exp(-r * r * 2.2) * 0.42;
      const edge = r >= 0.96 ? 0.0 : clamp((0.96 - r) / 0.35, 0.0, 1.0);
      const a = clamp((core + bloom) * edge * edge, 0.0, 1.0);
      const idx = (py * size + px) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _sharedRadialHaloTex = tex;
  return tex;
}

export function createHeadlightBeamRig(spec, sharedTextures, bounds, cal = null, snappedFront = null) {
  const w = bounds ? bounds.maxX - bounds.minX : spec.width;
  const h = bounds ? bounds.maxY - bounds.minY : spec.height;
  const halfL = bounds ? 0.5 * (bounds.maxZ - bounds.minZ) : spec.halfLen;
  const hlX = snappedFront ? snappedFront.x : bounds ? clamp(w * 0.34, 0.55, w * 0.5 - 0.16) : spec.headlightX;
  const hlY = snappedFront ? snappedFront.y : bounds ? clamp(h * 0.48, 0.48, h * 0.64) : spec.headlightY;
  const frontZ = snappedFront ? snappedFront.z : bounds ? bounds.maxZ : spec.headlightZ;

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    emissive: 0xfff4d8,
    emissiveIntensity: 0.8,
    roughness: 0.1,
    metalness: 0.15,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef6ff,
    emissiveIntensity: 1.6,
    roughness: 0.08,
    metalness: 0.1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x6e0808,
    emissive: 0xff1418,
    emissiveIntensity: 0.22,
    roughness: 0.16,
    metalness: 0.12,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });
  const turnLeftMat = new THREE.MeshStandardMaterial({
    color: 0x995800,
    emissive: 0xff9d00,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  const turnRightMat = new THREE.MeshStandardMaterial({
    color: 0x995800,
    emissive: 0xff9d00,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  // Soft night feathered low fog beams (100% hidden in daylight!)
  const beamGroup = new THREE.Group();
  beamGroup.name = "HeadlightFogBeams";
  beamGroup.visible = false;

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    map: sharedTextures?.beamFade || null,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  beamMat.customProgramCacheKey = () => "nyc-headlight-fogbeam-v3";
  beamMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vBeamNrm;
        varying vec3 vBeamView;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vBeamNrm = normalize(normalMatrix * normal);
        vec4 beamMv = modelViewMatrix * vec4(transformed, 1.0);
        vBeamView = normalize(-beamMv.xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vBeamNrm;
        varying vec3 vBeamView;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float beamEdge = abs(dot(normalize(vBeamNrm), normalize(vBeamView)));
        float beamSoft = beamEdge * beamEdge * beamEdge;
        diffuseColor.a *= beamSoft;`
      );
  };

  // Compact downward-angled volumetric fog frustum strictly below hood & roof lightbar
  const beamLen = 7.8;
  const coneGeo = new THREE.CylinderGeometry(0.08, 0.50, beamLen, 16, 1, true);
  coneGeo.translate(0, -beamLen * 0.5, 0);
  coneGeo.rotateX(-Math.PI * 0.5 + 0.09);
  for (const sx of [-1, 1]) {
    const cone = new THREE.Mesh(coneGeo, beamMat);
    cone.position.set(sx * hlX, hlY - 0.02, frontZ + 0.03);
    cone.renderOrder = 4;
    beamGroup.add(cone);
  }

  return {
    headlightMat,
    drlMat,
    brakeLightMat,
    reverseLightMat,
    turnLeftMat,
    turnRightMat,
    beamGroup,
    beamMat,
    hlX,
    hlY,
    hlZ: frontZ,
  };
}

function createGlowingBrakeRotor(radius, width, sideSign, sharedRotorMat) {
  const group = new THREE.Group();
  group.name = "HeatedBrakeRotor";

  const rotorGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, Math.max(0.03, width * 0.22), 18);
  rotorGeo.rotateZ(Math.PI * 0.5);
  const disc = new THREE.Mesh(rotorGeo, sharedRotorMat);
  // Tucked cleanly inside wheel hub slightly inboard of spokes
  disc.position.x = sideSign * width * 0.08;
  group.add(disc);

  return group;
}

function attachExhaustFlameRig(chassisBone, spec, bounds, cal = null) {
  const minZ = bounds ? bounds.minZ : -spec.halfLen;
  const maxX = bounds ? bounds.maxX : spec.halfWidth;
  const height = bounds ? bounds.maxY - bounds.minY : spec.height;
  const exY = clamp(cal?.exhaustY ?? spec.exhaustY ?? height * 0.21, 0.22, 0.52);

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff6a14,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0x4cc9ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const flameGroup = new THREE.Group();
  flameGroup.name = "ExhaustBackfireFlames";
  flameGroup.visible = false;

  const outerGeo = new THREE.ConeGeometry(0.085, 0.62, 10, 1, true);
  outerGeo.translate(0, 0.31, 0);
  outerGeo.rotateX(-Math.PI * 0.5);

  const innerGeo = new THREE.ConeGeometry(0.048, 0.40, 8, 1, true);
  innerGeo.translate(0, 0.20, 0);
  innerGeo.rotateX(-Math.PI * 0.5);

  const layout = spec.exhaustLayout || "dual-rear";
  let tips;
  if (layout === "quad-center") {
    tips = [
      [-0.22, exY + 0.08, minZ - 0.03, 0],
      [-0.08, exY + 0.08, minZ - 0.03, 0],
      [0.08, exY + 0.08, minZ - 0.03, 0],
      [0.22, exY + 0.08, minZ - 0.03, 0],
    ];
  } else if (layout === "dual-center") {
    tips = [
      [-0.12, exY + 0.03, minZ - 0.03, 0],
      [0.12, exY + 0.03, minZ - 0.03, 0],
    ];
  } else if (layout === "quad-split") {
    tips = [
      [-0.64, exY, minZ - 0.03, 0],
      [-0.48, exY, minZ - 0.03, 0],
      [0.48, exY, minZ - 0.03, 0],
      [0.64, exY, minZ - 0.03, 0],
    ];
  } else if (layout === "side-dual") {
    // Mercedes-AMG G63 signature twin side-exit exhausts ahead of rear wheels!
    tips = [
      [maxX + 0.02, exY + 0.04, -0.58, Math.PI * 0.44],
      [maxX + 0.02, exY + 0.04, -0.78, Math.PI * 0.44],
      [-maxX - 0.02, exY + 0.04, -0.58, -Math.PI * 0.44],
      [-maxX - 0.02, exY + 0.04, -0.78, -Math.PI * 0.44],
    ];
  } else {
    tips = [
      [-0.56, exY, minZ - 0.03, 0],
      [0.56, exY, minZ - 0.03, 0],
    ];
  }

  for (let i = 0; i < tips.length; i++) {
    const [tx, ty, tz, ry] = tips[i];
    const holder = new THREE.Group();
    holder.position.set(tx, ty, tz);
    holder.rotation.y = ry;
    holder.add(new THREE.Mesh(outerGeo, flameOuterMat));
    holder.add(new THREE.Mesh(innerGeo, flameInnerMat));
    flameGroup.add(holder);
  }

  chassisBone.add(flameGroup);
  return { flameGroup, flameOuterMat, flameInnerMat };
}

function attachTaxiMedallion(chassisBone, bounds, sharedTextures, alreadyHasTopper = false, medallionZ = 0.04) {
  const roofY = bounds.maxY;
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.52, metalness: 0.35 });
  const taxiSignMat = new THREE.MeshStandardMaterial({
    map: sharedTextures?.taxiSign || null,
    color: 0xffd24c,
    emissive: 0xffbe22,
    emissiveMap: sharedTextures?.taxiSign || null,
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.08,
  });

  if (alreadyHasTopper) {
    // GLB already sculpted a rooftop TAXI light -> overlay subtle clean glowing front/rear fascia plates
    const plateY = roofY - 0.075;
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.11), taxiSignMat);
    frontFace.position.set(0, plateY, medallionZ + 0.10);
    const rearFace = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.11), taxiSignMat);
    rearFace.position.set(0, plateY, medallionZ - 0.10);
    rearFace.rotation.y = Math.PI;
    chassisBone.add(frontFace, rearFace);
    return taxiSignMat;
  }

  const group = new THREE.Group();
  group.name = "NYC_TaxiMedallion";
  // Seat base cleanly flush onto curved sedan roof crown (zero floating gap!)
  group.position.set(0, roofY - 0.025, medallionZ);

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.21), darkTrimMat);
  base.position.y = 0.025;
  group.add(base);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.165), taxiSignMat);
  housing.position.y = 0.115;
  group.add(housing);

  chassisBone.add(group);
  return taxiSignMat;
}

function attachNypdLedLightbar(chassisBone, bounds, alreadyHasBar = false, existingBarBox = null) {
  // Crisp sleek linear NYPD multi-pattern Red/White/Blue LED pod lightbar
  // Localized crisp LED lens glow sprites ONLY — NO translucent red dome ball!
  const barGroup = new THREE.Group();
  barGroup.name = "NYPD_LinearLedLightbar";

  let barW = 1.22;
  let barH = 0.075;
  let barD = 0.20;
  if (alreadyHasBar && existingBarBox) {
    // Anchor directly onto Tripo's sculpted Explorer rooftop lightbar (zero double-bar overlap!)
    const cx = 0.5 * (existingBarBox.min.x + existingBarBox.max.x);
    const cy = 0.5 * (existingBarBox.min.y + existingBarBox.max.y);
    const cz = 0.5 * (existingBarBox.min.z + existingBarBox.max.z);
    barW = clamp(existingBarBox.max.x - existingBarBox.min.x, 0.95, 1.55);
    barH = clamp((existingBarBox.max.y - existingBarBox.min.y) * 0.72, 0.055, 0.11);
    barD = clamp((existingBarBox.max.z - existingBarBox.min.z) + 0.025, 0.16, 0.28);
    barGroup.position.set(cx, cy, cz);
  } else {
    barGroup.position.set(0, alreadyHasBar ? bounds.maxY - 0.065 : bounds.maxY - 0.01, 0.08);
  }

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.42, metalness: 0.55 });
  const sirenRedMat = new THREE.MeshStandardMaterial({
    color: 0xd4181c,
    emissive: 0xff161e,
    emissiveIntensity: 0.3,
    roughness: 0.14,
    metalness: 0.12,
  });
  const sirenWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xecf3ff,
    emissive: 0xffffff,
    emissiveIntensity: 0.2,
    roughness: 0.12,
    metalness: 0.1,
  });
  const sirenBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1054e8,
    emissive: 0x1884ff,
    emissiveIntensity: 0.3,
    roughness: 0.14,
    metalness: 0.12,
  });

  const podY = alreadyHasBar && existingBarBox ? 0.008 : 0.082;
  if (!alreadyHasBar) {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.032, barD), frameMat);
    spine.position.y = 0.04;
    barGroup.add(spine);
    for (const sx of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, barD * 0.85), frameMat);
      foot.position.set(sx * barW * 0.44, 0.018, 0);
      barGroup.add(foot);
    }
  }

  // Segmented linear LED pods scaled cleanly to the exact lightbar width
  const podUnit = barW / 5.4;
  const redPodOuter = new THREE.Mesh(new THREE.BoxGeometry(podUnit * 1.05, barH, barD), sirenRedMat);
  redPodOuter.position.set(barW * 0.37, podY, 0);
  const redPodInner = new THREE.Mesh(new THREE.BoxGeometry(podUnit * 0.90, barH, barD), sirenRedMat);
  redPodInner.position.set(barW * 0.18, podY, 0);
  const whitePod = new THREE.Mesh(new THREE.BoxGeometry(podUnit * 0.80, barH * 0.96, barD * 0.98), sirenWhiteMat);
  whitePod.position.set(0.0, podY, 0);
  const bluePodInner = new THREE.Mesh(new THREE.BoxGeometry(podUnit * 0.90, barH, barD), sirenBlueMat);
  bluePodInner.position.set(-barW * 0.18, podY, 0);
  const bluePodOuter = new THREE.Mesh(new THREE.BoxGeometry(podUnit * 1.05, barH, barD), sirenBlueMat);
  bluePodOuter.position.set(-barW * 0.37, podY, 0);
  barGroup.add(redPodOuter, redPodInner, whitePod, bluePodInner, bluePodOuter);

  // Crisp localized flat-lens linear flare strips on front & rear faces (ZERO dome balls!)
  const flareRedMat = new THREE.MeshBasicMaterial({
    color: 0xff2228,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flareBlueMat = new THREE.MeshBasicMaterial({
    color: 0x2288ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lensGeo = new THREE.PlaneGeometry(barW * 0.40, barH * 1.65);
  const faceZ = barD * 0.5 + 0.014;
  for (const dz of [faceZ, -faceZ]) {
    const rLens = new THREE.Mesh(lensGeo, flareRedMat);
    rLens.position.set(barW * 0.28, podY, dz);
    barGroup.add(rLens);
    const bLens = new THREE.Mesh(lensGeo, flareBlueMat);
    bLens.position.set(-barW * 0.28, podY, dz);
    barGroup.add(bLens);
  }

  chassisBone.add(barGroup);
  return {
    sirenRedMat,
    sirenWhiteMat,
    sirenBlueMat,
    sirenHaloRed: flareRedMat,
    sirenHaloBlue: flareBlueMat,
  };
}

/**
 * Samples actual normalized Tripo chassis surface vertices near the front/rear light bands so
 * every additive light halo sits strictly INSIDE local body half-width (ignoring side mirrors!)
 * and FLUSH on the actual curved bumper/fender Z surface — ZERO floating/protruding boxes!
 */
function sampleTripoLightAnchor(chassisParts, bounds, isFront, fracX, fracY) {
  const carH = Math.max(0.5, bounds.maxY - bounds.minY);
  const halfL = 0.5 * (bounds.maxZ - bounds.minZ);
  const targetY = bounds.minY + carH * fracY;
  const zBandMin = isFront ? halfL * 0.62 : -halfL - 0.05;
  const zBandMax = isFront ? halfL + 0.05 : -halfL * 0.62;

  // Pass 1: Measure true local body half-width strictly inside the front/rear end-band (excludes wing mirrors!)
  let localHalfW = 0;
  for (let i = 0; i < chassisParts.length; i++) {
    const pos = chassisParts[i].geo?.getAttribute("position");
    if (!pos) continue;
    for (let k = 0; k < pos.count; k++) {
      const vz = pos.getZ(k);
      if (vz < zBandMin || vz > zBandMax) continue;
      const vy = pos.getY(k);
      if (Math.abs(vy - targetY) > 0.22) continue;
      const ax = Math.abs(pos.getX(k));
      if (ax > localHalfW) localHalfW = ax;
    }
  }
  if (localHalfW < 0.45) {
    localHalfW = Math.min(0.95, 0.44 * (bounds.maxX - bounds.minX));
  }

  // Clamp strictly inside local curved fender half-width (never protrudes past bodywork!)
  const clampedX = clamp(localHalfW * fracX, 0.32, Math.max(0.36, localHalfW - 0.14));

  // Pass 2: Find the exact outermost curved chassis surface Z at (|x| ~ clampedX, y ~ targetY)
  let bestZ = isFront ? -1e9 : 1e9;
  let found = 0;
  for (let i = 0; i < chassisParts.length; i++) {
    const pos = chassisParts[i].geo?.getAttribute("position");
    if (!pos) continue;
    for (let k = 0; k < pos.count; k++) {
      const vz = pos.getZ(k);
      if (vz < zBandMin || vz > zBandMax) continue;
      const ax = Math.abs(pos.getX(k));
      const vy = pos.getY(k);
      if (Math.abs(ax - clampedX) <= 0.15 && Math.abs(vy - targetY) <= 0.11) {
        if (isFront ? vz > bestZ : vz < bestZ) {
          bestZ = vz;
          found++;
        }
      }
    }
  }

  // Slightly wider fallback search if curved panel was sparse at exact band
  if (found === 0) {
    for (let i = 0; i < chassisParts.length; i++) {
      const pos = chassisParts[i].geo?.getAttribute("position");
      if (!pos) continue;
      for (let k = 0; k < pos.count; k++) {
        const vz = pos.getZ(k);
        if (vz < zBandMin || vz > zBandMax) continue;
        const ax = Math.abs(pos.getX(k));
        const vy = pos.getY(k);
        if (Math.abs(ax - clampedX) <= 0.28 && Math.abs(vy - targetY) <= 0.20) {
          if (isFront ? vz > bestZ : vz < bestZ) {
            bestZ = vz;
            found++;
          }
        }
      }
    }
  }

  const finalZ = found > 0 ? bestZ : isFront ? halfL * 0.90 : -halfL * 0.90;
  return { x: clampedX, y: targetY, z: finalZ, localHalfW };
}

/**
 * Attaches ultra-slim soft radial-gradient additive glow halos strictly flush on the real Tripo
 * curved light lenses (ZERO opaque BoxGeometry bricks!). Each group toggles `visible = false`
 * whenever OFF so zero grey/orange/red artifacts ever sit on clean Tripo paint!
 */
function attachSurfaceFlushTripoGlowHalos(chassisBone, lights, spec, bounds, cal, frontAnchor, rearAnchor) {
  const haloTex = getRadialHaloTexture();
  const hlSz = cal.headlightHaloSize || [0.34, 0.22];
  const tlSz = cal.taillightHaloSize || [0.32, 0.20];

  const mkHaloMat = (hex) =>
    new THREE.MeshBasicMaterial({
      color: hex,
      map: haloTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const hlHaloMat = mkHaloMat(0xfff4d6);
  const drlHaloMat = mkHaloMat(0xeef8ff);
  const brakeHaloMat = mkHaloMat(0xff1e1c);
  const reverseHaloMat = mkHaloMat(0xffffff);
  const turnLeftHaloMat = mkHaloMat(0xff9d08);
  const turnRightHaloMat = mkHaloMat(0xff9d08);

  const hlGroup = new THREE.Group();
  hlGroup.name = "TripoHeadlightHalos";
  hlGroup.visible = false;

  const drlGroup = new THREE.Group();
  drlGroup.name = "TripoDrlHalos";
  drlGroup.visible = false;

  const brakeGroup = new THREE.Group();
  brakeGroup.name = "TripoBrakeHalos";
  brakeGroup.visible = false;

  const reverseGroup = new THREE.Group();
  reverseGroup.name = "TripoReverseHalos";
  reverseGroup.visible = false;

  const turnLeftGroup = new THREE.Group();
  turnLeftGroup.name = "TripoTurnLeftHalos";
  turnLeftGroup.visible = false;

  const turnRightGroup = new THREE.Group();
  turnRightGroup.name = "TripoTurnRightHalos";
  turnRightGroup.visible = false;

  const hlGeo = new THREE.PlaneGeometry(hlSz[0], hlSz[1]);
  const drlGeo = new THREE.PlaneGeometry(hlSz[0] * 0.85, hlSz[1] * 0.45);
  const blGeo = new THREE.PlaneGeometry(tlSz[0], tlSz[1]);
  const revGeo = new THREE.PlaneGeometry(tlSz[0] * 0.50, tlSz[1] * 0.55);
  const turnGeo = new THREE.PlaneGeometry(0.18, 0.14);

  const fZ = frontAnchor.z + 0.014;
  const rZ = rearAnchor.z - 0.014;
  const fTurnX = Math.min(frontAnchor.x + 0.06, frontAnchor.localHalfW - 0.10);
  const rTurnX = Math.min(rearAnchor.x + 0.05, rearAnchor.localHalfW - 0.10);

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, hlHaloMat);
    hl.position.set(sx * frontAnchor.x, frontAnchor.y, fZ);
    hl.renderOrder = 5;
    hlGroup.add(hl);

    const drl = new THREE.Mesh(drlGeo, drlHaloMat);
    drl.position.set(sx * frontAnchor.x, frontAnchor.y + 0.02, fZ + 0.004);
    drl.renderOrder = 5;
    drlGroup.add(drl);

    const bl = new THREE.Mesh(blGeo, brakeHaloMat);
    bl.position.set(sx * rearAnchor.x, rearAnchor.y, rZ);
    bl.renderOrder = 5;
    brakeGroup.add(bl);

    const rev = new THREE.Mesh(revGeo, reverseHaloMat);
    rev.position.set(sx * Math.max(0.18, rearAnchor.x - 0.14), rearAnchor.y - 0.02, rZ - 0.003);
    rev.renderOrder = 5;
    reverseGroup.add(rev);

    const tGrp = sx > 0 ? turnLeftGroup : turnRightGroup;
    const tMat = sx > 0 ? turnLeftHaloMat : turnRightHaloMat;
    const ft = new THREE.Mesh(turnGeo, tMat);
    ft.position.set(sx * fTurnX, frontAnchor.y - 0.01, fZ - 0.002);
    ft.renderOrder = 5;
    tGrp.add(ft);

    const rt = new THREE.Mesh(turnGeo, tMat);
    rt.position.set(sx * rTurnX, rearAnchor.y, rZ - 0.002);
    rt.renderOrder = 5;
    tGrp.add(rt);
  }

  chassisBone.add(hlGroup, drlGroup, brakeGroup, reverseGroup, turnLeftGroup, turnRightGroup);

  lights.isTripoHalos = true;
  lights.hlHaloGroup = hlGroup;
  lights.hlHaloMat = hlHaloMat;
  lights.drlHaloGroup = drlGroup;
  lights.drlHaloMat = drlHaloMat;
  lights.brakeHaloGroup = brakeGroup;
  lights.brakeHaloMat = brakeHaloMat;
  lights.reverseHaloGroup = reverseGroup;
  lights.reverseHaloMat = reverseHaloMat;
  lights.turnLeftHaloGroup = turnLeftGroup;
  lights.turnLeftHaloMat = turnLeftHaloMat;
  lights.turnRightHaloGroup = turnRightGroup;
  lights.turnRightHaloMat = turnRightHaloMat;
  lights.frontAnchor = frontAnchor;
  lights.rearAnchor = rearAnchor;
}

function attachAnchoredLightLenses(chassisBone, lights, spec, bounds) {
  const cal = VEHICLE_RIG_CALIBRATION[spec.id] || {};
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const halfL = 0.5 * (bounds.maxZ - bounds.minZ);
  const hlF = cal.headlightFrac || [0.74, 0.48];
  const tlF = cal.taillightFrac || [0.74, 0.52];

  const hlX = 0.5 * w * hlF[0];
  const hlY = bounds.minY + h * hlF[1];
  const hlZ = 0.975 * halfL;
  const tlX = 0.5 * w * tlF[0];
  const tlY = bounds.minY + h * tlF[1];
  const tlZ = -0.975 * halfL;

  const lensGroup = new THREE.Group();
  lensGroup.name = "AnchoredLightLenses";

  const reverseGroup = new THREE.Group();
  reverseGroup.name = "ProceduralReverseLenses";
  reverseGroup.visible = false;

  const turnLeftGroup = new THREE.Group();
  turnLeftGroup.name = "ProceduralTurnLeftLenses";
  turnLeftGroup.visible = false;

  const turnRightGroup = new THREE.Group();
  turnRightGroup.name = "ProceduralTurnRightLenses";
  turnRightGroup.visible = false;

  for (const sx of [-1, 1]) {
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.038, 0.045), lights.drlMat);
    drl.position.set(sx * hlX, hlY + 0.038, hlZ);
    lensGroup.add(drl);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.042), lights.headlightMat);
    hl.position.set(sx * hlX, hlY - 0.01, hlZ - 0.005);
    lensGroup.add(hl);

    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.08, 0.045), lights.brakeLightMat);
    bl.position.set(sx * tlX, tlY, tlZ);
    lensGroup.add(bl);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.048), lights.reverseLightMat);
    rev.position.set(sx * (tlX - 0.15), tlY - 0.04, tlZ);
    reverseGroup.add(rev);

    const tGrp = sx > 0 ? turnLeftGroup : turnRightGroup;
    const tMat = sx > 0 ? lights.turnLeftMat : lights.turnRightMat;
    const ft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.045), tMat);
    ft.position.set(sx * Math.min(hlX + 0.12, w * 0.5 - 0.08), hlY - 0.01, hlZ - 0.04);
    tGrp.add(ft);

    const rt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.045), tMat);
    rt.position.set(sx * Math.min(tlX + 0.12, w * 0.5 - 0.08), tlY, tlZ + 0.03);
    tGrp.add(rt);
  }

  lensGroup.add(reverseGroup, turnLeftGroup, turnRightGroup);
  chassisBone.add(lensGroup);

  lights.reverseHaloGroup = reverseGroup;
  lights.turnLeftHaloGroup = turnLeftGroup;
  lights.turnRightHaloGroup = turnRightGroup;
}

// ============================================================================
// 2. TRUE 4-WHEEL THREE.BONE RIG FACTORY
// ============================================================================

function createFourWheelBoneRig(namePrefix, axles) {
  const root = new THREE.Group();
  root.name = `VehicleRig_${namePrefix}`;

  const rootBone = new THREE.Bone();
  rootBone.name = "RootBone";
  root.add(rootBone);

  const chassisBone = new THREE.Bone();
  chassisBone.name = "ChassisBone";
  rootBone.add(chassisBone);

  // Front-Left: FL_SteerBone (Y steer + Y suspension) -> FL_WheelBone (X spin)
  const flSteerBone = new THREE.Bone();
  flSteerBone.name = "FL_SteerBone";
  flSteerBone.position.set(axles.fl.x, axles.fl.y, axles.fl.z);
  const flWheelBone = new THREE.Bone();
  flWheelBone.name = "FL_WheelBone";
  flSteerBone.add(flWheelBone);
  rootBone.add(flSteerBone);

  // Front-Right: FR_SteerBone (Y steer + Y suspension) -> FR_WheelBone (X spin)
  const frSteerBone = new THREE.Bone();
  frSteerBone.name = "FR_SteerBone";
  frSteerBone.position.set(axles.fr.x, axles.fr.y, axles.fr.z);
  const frWheelBone = new THREE.Bone();
  frWheelBone.name = "FR_WheelBone";
  frSteerBone.add(frWheelBone);
  rootBone.add(frSteerBone);

  // Rear-Left: RL_WheelBone (Y suspension + X rolling spin)
  const rlWheelBone = new THREE.Bone();
  rlWheelBone.name = "RL_WheelBone";
  rlWheelBone.position.set(axles.rl.x, axles.rl.y, axles.rl.z);
  rootBone.add(rlWheelBone);

  // Rear-Right: RR_WheelBone (Y suspension + X rolling spin)
  const rrWheelBone = new THREE.Bone();
  rrWheelBone.name = "RR_WheelBone";
  rrWheelBone.position.set(axles.rr.x, axles.rr.y, axles.rr.z);
  rootBone.add(rrWheelBone);

  const bones = {
    root: rootBone,
    chassis: chassisBone,
    flSteer: flSteerBone,
    flWheel: flWheelBone,
    frSteer: frSteerBone,
    frWheel: frWheelBone,
    rlWheel: rlWheelBone,
    rrWheel: rrWheelBone,
  };

  const skeleton = new THREE.Skeleton([
    rootBone,
    chassisBone,
    flSteerBone,
    flWheelBone,
    frSteerBone,
    frWheelBone,
    rlWheelBone,
    rrWheelBone,
  ]);

  const wheelRestY = {
    fl: axles.fl.y,
    fr: axles.fr.y,
    rl: axles.rl.y,
    rr: axles.rr.y,
  };

  return { root, bones, skeleton, wheelRestY };
}

// ============================================================================
// 3. SCULPTED PROCEDURAL ALLOY WHEEL & LOFTED BODY BUILDER (SHOWROOM FALLBACK)
// ============================================================================

function buildSculptedAlloyWheel(radius, width, rimHex, caliperHex, spokeCount, sideSign, rotorMat, mountCaliperOn = null, isFront = true) {
  const wheelGroup = new THREE.Group();
  wheelGroup.name = "SculptedAlloyWheel";

  // Non-spinning 6-piston painted brake caliper (attached to steering knuckle if provided)
  if (mountCaliperOn) {
    const caliperMat = new THREE.MeshStandardMaterial({
      color: caliperHex,
      roughness: 0.28,
      metalness: 0.42,
    });
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.36, radius * 0.46, radius * 0.26),
      caliperMat
    );
    caliper.position.set(sideSign * width * 0.14, 0.02, isFront ? -radius * 0.36 : radius * 0.36);
    mountCaliperOn.add(caliper);
  }

  // Contoured low-profile performance rubber tire (beveled shoulder profile via LatheGeometry!)
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.86, metalness: 0.05 });
  const hw = width * 0.5;
  const rInner = radius * 0.67;
  const rMid = radius * 0.96;
  const lathePts = [
    new THREE.Vector2(rInner, -hw * 0.94),
    new THREE.Vector2(rMid, -hw),
    new THREE.Vector2(radius, -hw * 0.80),
    new THREE.Vector2(radius, hw * 0.80),
    new THREE.Vector2(rMid, hw),
    new THREE.Vector2(rInner, hw * 0.94),
  ];
  const tireGeo = new THREE.LatheGeometry(lathePts, 24);
  tireGeo.rotateZ(Math.PI * 0.5);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheelGroup.add(tire);

  // Dark inner alloy barrel
  const barrelGeo = new THREE.CylinderGeometry(rInner, rInner, width * 0.92, 20);
  barrelGeo.rotateZ(Math.PI * 0.5);
  const barrel = new THREE.Mesh(
    barrelGeo,
    new THREE.MeshStandardMaterial({ color: 0x1d2128, roughness: 0.48, metalness: 0.62 })
  );
  wheelGroup.add(barrel);

  // Glowing ventilated brake rotor inside barrel
  wheelGroup.add(createGlowingBrakeRotor(radius, width, sideSign, rotorMat));

  // Sculpted forged alloy outer lip & multi-spoke star face
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimHex,
    roughness: 0.18,
    metalness: 0.92,
  });
  const lipGeo = new THREE.TorusGeometry(radius * 0.67, radius * 0.055, 8, 24);
  lipGeo.rotateY(Math.PI * 0.5);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.x = sideSign * hw * 0.94;
  wheelGroup.add(lip);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.19, width * 0.18, 14);
  hubGeo.rotateZ(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = sideSign * hw * 0.88;
  wheelGroup.add(hub);

  // Split Y-spoke sculpted alloy design (clearly visible rolling spin!)
  const spokeLen = radius * 0.58;
  const spokeThick = radius * 0.068;
  const spokeGeo = new THREE.BoxGeometry(width * 0.09, spokeLen, spokeThick);
  for (let i = 0; i < spokeCount; i++) {
    const baseAng = (i / spokeCount) * Math.PI * 2;
    for (const fork of [-0.11, 0.11]) {
      const ang = baseAng + fork;
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(
        sideSign * hw * 0.90,
        Math.cos(ang) * spokeLen * 0.43,
        Math.sin(ang) * spokeLen * 0.43
      );
      sp.rotation.x = ang;
      wheelGroup.add(sp);
    }
  }

  return wheelGroup;
}

/**
 * Builds a smooth symmetric multi-station lofted automotive body shell with real curvature,
 * inward greenhouse tumblehome, crowned hood/roof, coke-bottle waist & sloped nose/tail!
 * stations: array of { z, wBot, wBelt, wRoof, yBot, yBelt, yRoof } ordered rear -> front
 */
function buildLoftedBodyGeometry(stations) {
  // 10 cross-section profile points around the symmetric hull (CCW looking from +Z):
  // 0: bottom-center, 1: bottom-right, 2: lower-rocker-right, 3: belt-right, 4: roof-right,
  // 5: roof-crown, 6: roof-left, 7: belt-left, 8: lower-rocker-left, 9: bottom-left
  const RING = 10;
  const nS = stations.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < nS; s++) {
    const st = stations[s];
    const z = st.z;
    const u = s / Math.max(1, nS - 1);
    const yMid = st.yBot + (st.yBelt - st.yBot) * 0.42;
    const wMid = Math.max(st.wBot, st.wBelt) * 1.03;
    const crownY = st.yRoof + (st.crown ?? 0.04);

    const ringPts = [
      [0, st.yBot, 0.0],
      [-st.wBot, st.yBot + 0.03, 0.12],
      [-wMid, yMid, 0.25],
      [-st.wBelt, st.yBelt, 0.38],
      [-st.wRoof, st.yRoof, 0.46],
      [0, crownY, 0.50],
      [st.wRoof, st.yRoof, 0.54],
      [st.wBelt, st.yBelt, 0.62],
      [wMid, yMid, 0.75],
      [st.wBot, st.yBot + 0.03, 0.88],
    ];
    for (let r = 0; r < RING; r++) {
      positions.push(ringPts[r][0], ringPts[r][1], z);
      uvs.push(u, ringPts[r][2]);
    }
  }

  for (let s = 0; s < nS - 1; s++) {
    const rowA = s * RING;
    const rowB = (s + 1) * RING;
    for (let r = 0; r < RING; r++) {
      const rNext = (r + 1) % RING;
      const a = rowA + r;
      const b = rowA + rNext;
      const c = rowB + rNext;
      const d = rowB + r;
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  // Front & rear end-caps
  const rearCenterIdx = positions.length / 3;
  const s0 = stations[0];
  positions.push(0, 0.5 * (s0.yBot + s0.yRoof), s0.z);
  uvs.push(0, 0.5);
  for (let r = 0; r < RING; r++) {
    const rNext = (r + 1) % RING;
    indices.push(rearCenterIdx, rNext, r);
  }

  const frontCenterIdx = positions.length / 3;
  const sLast = stations[nS - 1];
  const lastRow = (nS - 1) * RING;
  positions.push(0, 0.5 * (sLast.yBot + sLast.yRoof), sLast.z);
  uvs.push(1, 0.5);
  for (let r = 0; r < RING; r++) {
    const rNext = (r + 1) % RING;
    indices.push(frontCenterIdx, lastRow + r, lastRow + rNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addWheelArchFlares(parent, spec, flareMat, wellMat) {
  const halfWB = spec.wheelBase * 0.5;
  const r = spec.wheelRadius;
  const archR = r * 1.18;
  const archGeo = new THREE.TorusGeometry(archR, 0.048, 8, 18, Math.PI * 1.06);
  archGeo.rotateY(Math.PI * 0.5);
  const wellGeo = new THREE.CylinderGeometry(r * 1.13, r * 1.13, spec.wheelWidth * 1.25, 16, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI * 0.5);

  for (const sz of [1, -1]) {
    for (const sx of [1, -1]) {
      const flare = new THREE.Mesh(archGeo, flareMat);
      flare.position.set(sx * (spec.halfWidth - 0.03), r * 0.98, sz * halfWB);
      flare.rotation.x = -Math.PI * 0.03;
      parent.add(flare);

      const well = new THREE.Mesh(wellGeo, wellMat);
      well.position.set(sx * (spec.trackHalf - 0.02), r * 1.02, sz * halfWB);
      parent.add(well);
    }
  }
}

function addSculptedCabinInterior(parent, seatHex, cabinZ, floorY, cabinW, isCoupe) {
  const seatMat = new THREE.MeshStandardMaterial({ color: seatHex, roughness: 0.78, metalness: 0.06 });
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.65, metalness: 0.16 });
  const clusterMat = new THREE.MeshStandardMaterial({
    color: 0x102838,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.24, 0.44), dashMat);
  dash.position.set(0, floorY + 0.40, cabinZ + 0.66);
  parent.add(dash);

  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.04), clusterMat);
  cluster.position.set(cabinW * 0.24, floorY + 0.50, cabinZ + 0.52);
  parent.add(cluster);

  // Live rotating steering wheel (LHD +X = Left!)
  const steeringWheel = new THREE.Group();
  steeringWheel.name = "SteeringWheel";
  steeringWheel.position.set(cabinW * 0.24, floorY + 0.52, cabinZ + 0.42);
  steeringWheel.rotation.x = -0.36;
  const swRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 18), dashMat);
  const swSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.025), dashMat);
  steeringWheel.add(swRing, swSpoke);
  parent.add(steeringWheel);

  for (const sx of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.13, 0.46), seatMat);
    base.position.set(sx * cabinW * 0.24, floorY + 0.16, cabinZ + 0.04);
    parent.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.12), seatMat);
    back.position.set(sx * cabinW * 0.24, floorY + 0.44, cabinZ - 0.16);
    back.rotation.x = -0.20;
    parent.add(back);
  }

  if (!isCoupe) {
    const rearSeat = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.82, 0.15, 0.44), seatMat);
    rearSeat.position.set(0, floorY + 0.18, cabinZ - 0.64);
    parent.add(rearSeat);
  }

  return steeringWheel;
}

function getLoftedStationsForVehicle(id, spec) {
  const hl = spec.halfLen;
  const hw = spec.halfWidth;
  const h = spec.height;
  const g = Math.max(0.16, spec.wheelRadius * 0.52);

  if (id === "supercar") {
    // Razor-low Italian V12 wedge (Aventador SVJ / Revuelto silhouette)
    return [
      { z: -hl, wBot: hw * 0.84, wBelt: hw * 0.94, wRoof: hw * 0.62, yBot: g + 0.08, yBelt: 0.72, yRoof: 0.78, crown: 0.01 },
      { z: -hl * 0.76, wBot: hw * 0.96, wBelt: hw * 1.00, wRoof: hw * 0.68, yBot: g, yBelt: 0.82, yRoof: 0.94, crown: 0.02 },
      { z: -hl * 0.34, wBot: hw * 0.95, wBelt: hw * 0.98, wRoof: hw * 0.64, yBot: g, yBelt: 0.78, yRoof: h * 0.97, crown: 0.03 },
      { z: hl * 0.08, wBot: hw * 0.94, wBelt: hw * 0.96, wRoof: hw * 0.60, yBot: g, yBelt: 0.74, yRoof: h, crown: 0.03 },
      { z: hl * 0.42, wBot: hw * 0.96, wBelt: hw * 0.96, wRoof: hw * 0.66, yBot: g, yBelt: 0.68, yRoof: 0.74, crown: 0.02 },
      { z: hl * 0.82, wBot: hw * 0.90, wBelt: hw * 0.88, wRoof: hw * 0.56, yBot: g - 0.01, yBelt: 0.54, yRoof: 0.58, crown: 0.01 },
      { z: hl, wBot: hw * 0.74, wBelt: hw * 0.70, wRoof: hw * 0.46, yBot: g + 0.02, yBelt: 0.38, yRoof: 0.42, crown: 0.0 },
    ];
  }
  if (id === "porsche") {
    // Iconic 911 GT3 RS teardrop fastback & muscular rear haunches
    return [
      { z: -hl, wBot: hw * 0.84, wBelt: hw * 0.92, wRoof: hw * 0.58, yBot: g + 0.06, yBelt: 0.74, yRoof: 0.82, crown: 0.02 },
      { z: -hl * 0.72, wBot: hw * 0.96, wBelt: hw * 1.01, wRoof: hw * 0.66, yBot: g, yBelt: 0.84, yRoof: 1.04, crown: 0.04 },
      { z: -hl * 0.25, wBot: hw * 0.93, wBelt: hw * 0.95, wRoof: hw * 0.66, yBot: g, yBelt: 0.84, yRoof: h * 0.98, crown: 0.05 },
      { z: hl * 0.14, wBot: hw * 0.92, wBelt: hw * 0.94, wRoof: hw * 0.64, yBot: g, yBelt: 0.80, yRoof: h, crown: 0.04 },
      { z: hl * 0.46, wBot: hw * 0.94, wBelt: hw * 0.94, wRoof: hw * 0.68, yBot: g, yBelt: 0.76, yRoof: 0.80, crown: 0.02 },
      { z: hl * 0.82, wBot: hw * 0.88, wBelt: hw * 0.86, wRoof: hw * 0.60, yBot: g, yBelt: 0.62, yRoof: 0.66, crown: 0.02 },
      { z: hl, wBot: hw * 0.72, wBelt: hw * 0.68, wRoof: hw * 0.46, yBot: g + 0.03, yBelt: 0.46, yRoof: 0.50, crown: 0.01 },
    ];
  }
  if (id === "muscle") {
    // Widebody Challenger SRT Hellcat long sculpted hood + fastback deck
    return [
      { z: -hl, wBot: hw * 0.88, wBelt: hw * 0.96, wRoof: hw * 0.68, yBot: g + 0.05, yBelt: 0.92, yRoof: 0.98, crown: 0.02 },
      { z: -hl * 0.68, wBot: hw * 0.98, wBelt: hw * 1.01, wRoof: hw * 0.72, yBot: g, yBelt: 0.98, yRoof: 1.18, crown: 0.03 },
      { z: -hl * 0.26, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.70, yBot: g, yBelt: 0.98, yRoof: h * 0.99, crown: 0.04 },
      { z: hl * 0.16, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.68, yBot: g, yBelt: 0.96, yRoof: h, crown: 0.04 },
      { z: hl * 0.46, wBot: hw * 0.98, wBelt: hw * 0.99, wRoof: hw * 0.74, yBot: g, yBelt: 0.96, yRoof: 1.02, crown: 0.03 },
      { z: hl * 0.88, wBot: hw * 0.94, wBelt: hw * 0.95, wRoof: hw * 0.70, yBot: g, yBelt: 0.88, yRoof: 0.93, crown: 0.02 },
      { z: hl, wBot: hw * 0.84, wBelt: hw * 0.86, wRoof: hw * 0.62, yBot: g + 0.02, yBelt: 0.74, yRoof: 0.80, crown: 0.01 },
    ];
  }
  if (id === "gwagon") {
    // Iconic squared-off Mercedes-AMG G63 luxury G-Wagon
    return [
      { z: -hl, wBot: hw * 0.94, wBelt: hw * 0.98, wRoof: hw * 0.88, yBot: g + 0.08, yBelt: 1.24, yRoof: h - 0.04, crown: 0.03 },
      { z: -hl * 0.84, wBot: hw * 0.98, wBelt: hw * 1.00, wRoof: hw * 0.90, yBot: g + 0.04, yBelt: 1.26, yRoof: h, crown: 0.03 },
      { z: hl * 0.28, wBot: hw * 0.98, wBelt: hw * 1.00, wRoof: hw * 0.88, yBot: g + 0.04, yBelt: 1.24, yRoof: h, crown: 0.03 },
      { z: hl * 0.46, wBot: hw * 0.98, wBelt: hw * 0.99, wRoof: hw * 0.84, yBot: g + 0.04, yBelt: 1.20, yRoof: 1.28, crown: 0.02 },
      { z: hl * 0.90, wBot: hw * 0.95, wBelt: hw * 0.96, wRoof: hw * 0.80, yBot: g + 0.04, yBelt: 1.14, yRoof: 1.20, crown: 0.02 },
      { z: hl, wBot: hw * 0.88, wBelt: hw * 0.90, wRoof: hw * 0.72, yBot: g + 0.08, yBelt: 1.02, yRoof: 1.08, crown: 0.01 },
    ];
  }
  if (id === "police") {
    // Athletic Ford Explorer NYPD Interceptor Utility SUV
    return [
      { z: -hl, wBot: hw * 0.88, wBelt: hw * 0.94, wRoof: hw * 0.78, yBot: g + 0.06, yBelt: 1.08, yRoof: h - 0.14, crown: 0.03 },
      { z: -hl * 0.78, wBot: hw * 0.96, wBelt: hw * 0.99, wRoof: hw * 0.82, yBot: g, yBelt: 1.12, yRoof: h - 0.02, crown: 0.04 },
      { z: hl * 0.22, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.78, yBot: g, yBelt: 1.08, yRoof: h, crown: 0.04 },
      { z: hl * 0.48, wBot: hw * 0.97, wBelt: hw * 0.98, wRoof: hw * 0.78, yBot: g, yBelt: 1.04, yRoof: 1.12, crown: 0.03 },
      { z: hl * 0.88, wBot: hw * 0.92, wBelt: hw * 0.92, wRoof: hw * 0.70, yBot: g, yBelt: 0.94, yRoof: 1.00, crown: 0.02 },
      { z: hl, wBot: hw * 0.80, wBelt: hw * 0.80, wRoof: hw * 0.58, yBot: g + 0.04, yBelt: 0.78, yRoof: 0.84, crown: 0.01 },
    ];
  }
  // Default: taxi — Sculpted Crown Victoria / NYC Yellow Cab sedan
  return [
    { z: -hl, wBot: hw * 0.86, wBelt: hw * 0.92, wRoof: hw * 0.68, yBot: g + 0.06, yBelt: 0.88, yRoof: 0.95, crown: 0.02 },
    { z: -hl * 0.62, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.74, yBot: g, yBelt: 0.94, yRoof: 1.02, crown: 0.02 },
    { z: -hl * 0.36, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.72, yBot: g, yBelt: 0.96, yRoof: h * 0.98, crown: 0.04 },
    { z: hl * 0.20, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.70, yBot: g, yBelt: 0.94, yRoof: h, crown: 0.04 },
    { z: hl * 0.46, wBot: hw * 0.96, wBelt: hw * 0.97, wRoof: hw * 0.74, yBot: g, yBelt: 0.92, yRoof: 0.98, crown: 0.02 },
    { z: hl * 0.86, wBot: hw * 0.91, wBelt: hw * 0.91, wRoof: hw * 0.66, yBot: g, yBelt: 0.80, yRoof: 0.85, crown: 0.02 },
    { z: hl, wBot: hw * 0.78, wBelt: hw * 0.78, wRoof: hw * 0.54, yBot: g + 0.04, yBelt: 0.64, yRoof: 0.70, crown: 0.01 },
  ];
}

export function buildProceduralVehicleRig(spec, sharedTextures) {
  const id = spec.id;
  const halfWB = spec.wheelBase * 0.5;
  const wY = spec.wheelRadius;
  const axles = {
    fl: { x: +spec.trackHalf, y: wY, z: +halfWB },
    fr: { x: -spec.trackHalf, y: wY, z: +halfWB },
    rl: { x: +spec.trackHalf, y: wY, z: -halfWB },
    rr: { x: -spec.trackHalf, y: wY, z: -halfWB },
  };

  const { root, bones, skeleton, wheelRestY } = createFourWheelBoneRig(`${id}_proc`, axles);
  const chassis = bones.chassis;

  const bounds = {
    minX: -spec.halfWidth,
    maxX: spec.halfWidth,
    minY: 0,
    maxY: spec.height,
    minZ: -spec.halfLen,
    maxZ: spec.halfLen,
  };

  const lights = createHeadlightBeamRig(spec, sharedTextures, bounds);
  chassis.add(lights.beamGroup);

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    emissive: 0xff3c06,
    emissiveIntensity: 0.0,
    roughness: 0.34,
    metalness: 0.88,
  });

  // Dedicated military armored combat hulls (M1A2 Tank & M1151 Humvee — 0 external GLB required!)
  if (id === "tank" || id === "humvee") {
    const armorMat = new THREE.MeshStandardMaterial({
      color: id === "tank" ? 0x8e7c52 : 0x4c5c3e,
      roughness: 0.78,
      metalness: 0.24,
      envMapIntensity: 0.65,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: id === "tank" ? 0x26292c : 0x1d231b,
      roughness: 0.84,
      metalness: 0.34,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.45,
      metalness: 0.72,
    });
    const extra = {
      taxiSignMat: null, sirenRedMat: null, sirenWhiteMat: null, sirenBlueMat: null,
      sirenHaloRed: null, sirenHaloBlue: null, activeWing: null, steeringWheel: null,
      boostFlameGroup: null, boostFlameOuterMat: null, boostFlameInnerMat: null,
      turretGroup: null, barrelMesh: null,
    };
    if (id === "tank") {
      // Lower Chobham hull & sloped glacis
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 6.8), armorMat);
      hull.position.set(0, 0.96, 0);
      hull.castShadow = true;
      hull.receiveShadow = true;
      chassis.add(hull);
      // Heavy twin track sponsons + side reactive skirts
      for (const sx of [-1, 1]) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.84, 7.1), darkArmorMat);
        track.position.set(sx * 1.48, 0.48, 0);
        track.castShadow = true;
        chassis.add(track);
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 6.5), armorMat);
        skirt.position.set(sx * 1.80, 0.88, 0);
        chassis.add(skirt);
      }
      // Turret group (visible ahead of gunner cockpit hatch + rotating!)
      const turretGroup = new THREE.Group();
      turretGroup.name = "TankTurret";
      turretGroup.position.set(0, 1.42, -0.2);
      const turret = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.78, 3.6), armorMat);
      turret.position.set(0, 0.39, -0.2);
      turret.castShadow = true;
      turretGroup.add(turret);
      // Gunner optics / commander cupola + .50 cal MG silhouette
      const optics = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.55), darkArmorMat);
      optics.position.set(-0.62, 0.88, 1.15);
      turretGroup.add(optics);
      // 120mm L44 smoothbore cannon extending cleanly forward so 1st-person cockpit sees the barrel!
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.2, 12), barrelMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0.54, 4.1);
      turretGroup.add(barrel);
      const fume = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.95, 12), armorMat);
      fume.rotation.x = Math.PI * 0.5;
      fume.position.set(0, 0.54, 3.7);
      turretGroup.add(fume);
      const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.28, 12), darkArmorMat);
      muzzleTip.rotation.x = Math.PI * 0.5;
      muzzleTip.position.set(0, 0.54, 6.6);
      turretGroup.add(muzzleTip);
      chassis.add(turretGroup);
      extra.turretGroup = turretGroup;
      extra.barrelMesh = barrel;
    } else {
      // M1151 Armored Humvee
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 4.65), armorMat);
      body.position.set(0, 0.96, 0);
      body.castShadow = true;
      chassis.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.68, 2.75), armorMat);
      cab.position.set(0, 1.66, -0.28);
      cab.castShadow = true;
      chassis.add(cab);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.44, 0.08), darkArmorMat);
      glass.position.set(0, 1.66, 1.08);
      chassis.add(glass);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 6, 12), darkArmorMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, 2.02, -0.3);
      chassis.add(ring);
    }
    attachAnchoredLightLenses(chassis, lights, spec, bounds);
    bones.flWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, 0x222629, 0x33383e, 5, +1, rotorMat, bones.flSteer, true));
    bones.frWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, 0x222629, 0x33383e, 5, -1, rotorMat, bones.frSteer, true));
    bones.rlWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, 0x222629, 0x33383e, 5, +1, rotorMat, null, false));
    bones.rrWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, 0x222629, 0x33383e, 5, -1, rotorMat, null, false));
    return {
      source: "procedural",
      root,
      chassis: bones.chassis,
      bones,
      skeleton,
      wheelRestY,
      detectedWheelRadius: spec.wheelRadius,
      bounds,
      spec,
      lights,
      extra,
      _sharedTextures: collectSharedTextures(sharedTextures),
      wheels: {
        fl: { steerPivot: bones.flSteer, spinGroup: bones.flWheel },
        fr: { steerPivot: bones.frSteer, spinGroup: bones.frWheel },
        rl: { steerPivot: bones.rlWheel, spinGroup: bones.rlWheel },
        rr: { steerPivot: bones.rrWheel, spinGroup: bones.rrWheel },
      },
    };
  }

  // Paint & trim palette per curated vehicle
  const paintPalette = {
    taxi: { color: 0xf7b801, rough: 0.19, metal: 0.18, rim: 0xc2ccd8, cal: 0x6f7a88, spokes: 5 },
    police: { color: 0xf4f7fb, rough: 0.18, metal: 0.14, rim: 0x1d2129, cal: 0x4b5563, spokes: 5 },
    supercar: { color: 0xff5a00, rough: 0.14, metal: 0.52, rim: 0x262a32, cal: 0xffc400, spokes: 6 },
    porsche: { color: 0xdce6f2, rough: 0.14, metal: 0.42, rim: 0xc8a44d, cal: 0xef233c, spokes: 7 },
    muscle: { color: 0x7b1126, rough: 0.15, metal: 0.48, rim: 0x242830, cal: 0xe61c24, spokes: 5 },
    gwagon: { color: 0x11151c, rough: 0.14, metal: 0.40, rim: 0x2d323b, cal: 0xdc1e26, spokes: 6 },
  };
  const pal = paintPalette[id] || paintPalette.taxi;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: pal.color,
    roughness: pal.rough,
    metalness: pal.metal,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.45,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x171a21, roughness: 0.56, metalness: 0.30 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.38, metalness: 0.44 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe4ebf4, roughness: 0.12, metalness: 0.95 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1924,
    roughness: 0.06,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.68,
  });
  const wellMat = new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.92, metalness: 0.05 });

  // Sculpted lofted body shell!
  const bodyMesh = new THREE.Mesh(buildLoftedBodyGeometry(getLoftedStationsForVehicle(id, spec)), paintMat);
  bodyMesh.name = "SculptedBodyShell";
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassis.add(bodyMesh);

  addWheelArchFlares(chassis, spec, id === "gwagon" || id === "police" ? darkTrimMat : paintMat, wellMat);

  // Dark tinted wrap-around cabin glass overlays
  const isLowCoupe = id === "supercar" || id === "porsche";
  const isSuv = id === "police" || id === "gwagon";
  const glassZ = isLowCoupe ? 0.44 : isSuv ? 0.64 : 0.68;
  const glassY = isLowCoupe ? spec.height * 0.78 : spec.height * 0.79;
  const wsTilt = id === "gwagon" ? -0.24 : isLowCoupe ? -0.92 : -0.58;

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.72, isSuv ? 0.56 : 0.52, 0.045), glassMat);
  windshield.position.set(0, glassY, glassZ);
  windshield.rotation.x = wsTilt;
  chassis.add(windshield);

  for (const sx of [-1, 1]) {
    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, isSuv ? 0.48 : 0.34, isSuv ? 2.45 : isLowCoupe ? 1.48 : 1.88),
      glassMat
    );
    sideGlass.position.set(sx * (spec.halfWidth * 0.76), glassY, isSuv ? -0.44 : -0.14);
    sideGlass.rotation.z = sx * (id === "gwagon" ? 0.08 : 0.24);
    chassis.add(sideGlass);

    // Sculpted wing mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), isLowCoupe ? carbonMat : paintMat);
    mirror.position.set(sx * (spec.halfWidth + 0.05), spec.height * 0.64, 0.54);
    chassis.add(mirror);
  }

  // Interior cabin + rotating steering wheel
  const steeringWheel = addSculptedCabinInterior(
    chassis,
    id === "supercar" ? 0x1d1616 : 0x22262e,
    -0.12,
    isSuv ? 0.62 : isLowCoupe ? 0.34 : 0.48,
    spec.width * 0.72,
    isLowCoupe
  );

  // Bespoke iconic details per curated showroom model
  const extra = {
    taxiSignMat: null,
    sirenRedMat: null,
    sirenWhiteMat: null,
    sirenBlueMat: null,
    sirenHaloRed: null,
    sirenHaloBlue: null,
    activeWing: null,
    steeringWheel,
    rotorMat,
    boostFlameGroup: null,
    boostFlameOuterMat: null,
    boostFlameInnerMat: null,
  };

  if (id === "taxi") {
    // NYC checkerboard stripe + medallion roof light + chrome grille
    const checkerMat = new THREE.MeshStandardMaterial({
      map: sharedTextures?.checker || null,
      roughness: 0.35,
      metalness: 0.08,
    });
    for (const sx of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 3.60), checkerMat);
      stripe.position.set(sx * (spec.halfWidth + 0.005), 0.66, -0.02);
      chassis.add(stripe);
    }
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.08), darkTrimMat);
    grille.position.set(0, 0.66, spec.halfLen - 0.02);
    chassis.add(grille);
    extra.taxiSignMat = attachTaxiMedallion(chassis, bounds, sharedTextures, false);
  } else if (id === "police") {
    // NYPD blue stripe livery, wrap-around steel PIT pushbar, linear LED lightbar
    const nypdBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x0052b4,
      roughness: 0.22,
      metalness: 0.16,
      clearcoat: 0.9,
    });
    const band = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.02, 0.18, 4.35), nypdBlueMat);
    band.position.set(0, 0.78, 0.0);
    chassis.add(band);

    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.18), darkTrimMat);
      post.position.set(sx * 0.44, 0.64, spec.halfLen + 0.06);
      chassis.add(post);
    }
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.075, 0.10), darkTrimMat);
    barTop.position.set(0, 0.86, spec.halfLen + 0.10);
    const barMid = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.075, 0.10), darkTrimMat);
    barMid.position.set(0, 0.58, spec.halfLen + 0.10);
    chassis.add(barTop, barMid);

    Object.assign(extra, attachNypdLedLightbar(chassis, bounds, false));
  } else if (id === "supercar") {
    // Italian V12 splitter, rear carbon diffuser, active speed/airbrake GT wing
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.04, 0.055, 0.42), carbonMat);
    splitter.position.set(0, 0.20, spec.halfLen - 0.14);
    chassis.add(splitter);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.20, 0.30), carbonMat);
    diffuser.position.set(0, 0.28, -spec.halfLen + 0.08);
    chassis.add(diffuser);

    const wingPivot = new THREE.Group();
    wingPivot.position.set(0, 1.02, -spec.halfLen + 0.18);
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.05, 0.34), carbonMat);
    wingBlade.castShadow = true;
    wingPivot.add(wingBlade);
    for (const sx of [-1, 1]) {
      const endp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.38), paintMat);
      endp.position.set(sx * 1.01, 0, 0);
      wingPivot.add(endp);
    }
    chassis.add(wingPivot);
    extra.activeWing = wingPivot;
  } else if (id === "porsche") {
    // Swan-neck carbon GT3 RS track wing + full-width ruby rear lightbar
    const wingPivot = new THREE.Group();
    wingPivot.position.set(0, 1.24, -spec.halfLen + 0.22);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.055, 0.36), carbonMat);
    blade.castShadow = true;
    wingPivot.add(blade);
    for (const sx of [-1, 1]) {
      const swan = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.20), carbonMat);
      swan.position.set(sx * 0.44, -0.15, 0.06);
      wingPivot.add(swan);
    }
    chassis.add(wingPivot);
    extra.activeWing = wingPivot;

    const rubyBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.065, 0.05), lights.brakeLightMat);
    rubyBar.position.set(0, 0.78, -spec.halfLen + 0.02);
    chassis.add(rubyBar);
  } else if (id === "muscle") {
    // Widebody Hellcat hood air scoop + chin spoiler + matte rear deck lip
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.085, 0.92), carbonMat);
    scoop.position.set(0, 1.02, 1.24);
    chassis.add(scoop);
    const chin = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.08, 0.34), darkTrimMat);
    chin.position.set(0, 0.26, spec.halfLen - 0.08);
    chassis.add(chin);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.09, 0.22), darkTrimMat);
    lip.position.set(0, 1.01, -spec.halfLen + 0.14);
    chassis.add(lip);
  } else if (id === "gwagon") {
    // AMG Panamericana vertical-slat grille + iconic rear-mounted spare tire + side steps!
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 20), paintMat);
    spare.rotation.x = Math.PI * 0.5;
    spare.position.set(0, 1.08, -spec.halfLen - 0.10);
    spare.castShadow = true;
    chassis.add(spare);
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 22), chromeMat);
    spareRing.position.set(0, 1.08, -spec.halfLen - 0.22);
    chassis.add(spareRing);

    for (let g = -3; g <= 3; g++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.08), chromeMat);
      slat.position.set(g * 0.14, 1.00, spec.halfLen + 0.01);
      chassis.add(slat);
    }
    for (const sx of [-1, 1]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 2.38), chromeMat);
      step.position.set(sx * (spec.halfWidth + 0.06), 0.38, -0.05);
      chassis.add(step);
    }
  }

  // Attach anchored headlight DRLs, flaring brake/reverse lights & exhaust backfire flames
  attachAnchoredLightLenses(chassis, lights, spec, bounds);
  const flames = attachExhaustFlameRig(chassis, spec, bounds);
  extra.boostFlameGroup = flames.flameGroup;
  extra.boostFlameOuterMat = flames.flameOuterMat;
  extra.boostFlameInnerMat = flames.flameInnerMat;

  // Populate all 4 wheel bones with sculpted alloy wheels + calipers + glowing brake rotors
  bones.flWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, pal.rim, pal.cal, pal.spokes, +1, rotorMat, bones.flSteer, true));
  bones.frWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, pal.rim, pal.cal, pal.spokes, -1, rotorMat, bones.frSteer, true));
  bones.rlWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, pal.rim, pal.cal, pal.spokes, +1, rotorMat, null, false));
  bones.rrWheel.add(buildSculptedAlloyWheel(spec.wheelRadius, spec.wheelWidth, pal.rim, pal.cal, pal.spokes, -1, rotorMat, null, false));

  return {
    source: "procedural",
    root,
    chassis: bones.chassis,
    bones,
    skeleton,
    wheelRestY,
    detectedWheelRadius: spec.wheelRadius,
    bounds,
    spec,
    lights,
    extra,
    _sharedTextures: collectSharedTextures(sharedTextures),
    wheels: {
      fl: { steerPivot: bones.flSteer, spinGroup: bones.flWheel },
      fr: { steerPivot: bones.frSteer, spinGroup: bones.frWheel },
      rl: { steerPivot: bones.rlWheel, spinGroup: bones.rlWheel },
      rr: { steerPivot: bones.rrWheel, spinGroup: bones.rrWheel },
    },
  };
}

// ============================================================================
// 4. TRIPO STUDIO GLB NORMALIZATION, CLEARCOAT PBR UPGRADE & 4-WHEEL AUTO-RIGGER
// ============================================================================

function upgradeMaterialToShowroomPbr(mat, isWheelMesh, meshName, cal) {
  if (!mat || !mat.isMaterial) return mat;
  const mName = `${meshName || ""} ${mat.name || ""}`;

  // Ensure proper sRGB colorSpace & crisp anisotropy on diffuse maps
  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.anisotropy = 8;
  }

  if (isWheelMesh) {
    // Keep rubber tires matte/satin; give metallic rims crisp reflections
    const isMetal = (mat.metalness ?? 0) > 0.55 || /rim|alloy|chrome|spoke|hub/i.test(mName);
    if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
      mat.envMapIntensity = isMetal ? 1.55 : 0.65;
      if (!isMetal && (mat.roughness ?? 0.5) < 0.72 && !mat.roughnessMap) {
        mat.roughness = 0.84;
      }
    }
    return mat;
  }

  if (GLASS_NAME_RE.test(mName)) {
    const glass = new THREE.MeshPhysicalMaterial({
      name: mat.name || "TripoGlass",
      color: mat.color ? mat.color.clone().multiplyScalar(0.45) : new THREE.Color(0x0f1a26),
      map: mat.map || null,
      normalMap: mat.normalMap || null,
      roughness: 0.06,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: mat.transparent ? clamp(mat.opacity, 0.45, 0.82) : 0.72,
    });
    mat.dispose();
    return glass;
  }

  if (LIGHT_NAME_RE.test(mName)) {
    if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
      mat.envMapIntensity = 1.4;
    }
    return mat;
  }

  if (CHROME_NAME_RE.test(mName)) {
    if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
      mat.envMapIntensity = 1.6;
      if (!mat.roughnessMap) mat.roughness = Math.min(mat.roughness ?? 0.2, 0.22);
    }
    return mat;
  }

  // Showroom Automotive Clearcoat PBR upgrade preserving ALL Tripo 2K PBR maps!
  const phys = new THREE.MeshPhysicalMaterial({
    name: mat.name || "TripoAutomotivePaint",
    color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
    map: mat.map || null,
    normalMap: mat.normalMap || null,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: mat.roughnessMap || null,
    metalnessMap: mat.metalnessMap || null,
    aoMap: mat.aoMap || null,
    aoMapIntensity: mat.aoMapIntensity ?? 1.0,
    emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: mat.emissiveMap || null,
    emissiveIntensity: mat.emissiveIntensity ?? 1.0,
    roughness: mat.roughnessMap ? (mat.roughness ?? 1.0) : clamp(mat.roughness ?? 0.24, 0.12, 0.48),
    metalness: mat.metalnessMap ? (mat.metalness ?? 1.0) : clamp(mat.metalness ?? 0.22, 0.0, 0.95),
    clearcoat: cal.clearcoat ?? 1.0,
    clearcoatRoughness: cal.clearcoatRoughness ?? 0.05,
    envMapIntensity: cal.envMapIntensity ?? 1.45,
    vertexColors: Boolean(mat.vertexColors),
    side: mat.side ?? THREE.FrontSide,
    transparent: Boolean(mat.transparent),
    opacity: mat.opacity ?? 1.0,
    alphaTest: mat.alphaTest ?? 0.0,
  });
  mat.dispose();
  return phys;
}

/**
 * Splits a BufferGeometry's triangles according to a predicate(cx, cy, cz) -> bucketId (string | null).
 * Preserves all vertex attributes (position, normal, uv, tangent, color) cleanly.
 */
function splitGeometryByTriangleCentroid(geo, classifier) {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIndexed.getAttribute("position");
  if (!pos || pos.count < 3) return new Map();

  const triCount = Math.floor(pos.count / 3);
  const buckets = new Map();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const cx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
    const cy = (pos.getY(i0) + pos.getY(i1) + pos.getY(i2)) / 3;
    const cz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
    const key = classifier(cx, cy, cz);
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i0, i1, i2);
  }

  const attrNames = Object.keys(nonIndexed.attributes);
  const out = new Map();

  for (const [key, vertIndices] of buckets.entries()) {
    if (vertIndices.length < 3) continue;
    const subGeo = new THREE.BufferGeometry();
    const vCount = vertIndices.length;
    for (let a = 0; a < attrNames.length; a++) {
      const name = attrNames[a];
      const src = nonIndexed.attributes[name];
      const itemSize = src.itemSize;
      const dstArr = new Float32Array(vCount * itemSize);
      const srcArr = src.array;
      for (let v = 0; v < vCount; v++) {
        const si = vertIndices[v] * itemSize;
        const di = v * itemSize;
        for (let k = 0; k < itemSize; k++) {
          dstArr[di + k] = srcArr[si + k];
        }
      }
      subGeo.setAttribute(name, new THREE.BufferAttribute(dstArr, itemSize));
    }
    if (!subGeo.getAttribute("normal")) subGeo.computeVertexNormals();
    subGeo.computeBoundingBox();
    out.set(key, subGeo);
  }

  if (nonIndexed !== geo) nonIndexed.dispose();
  return out;
}

/**
 * Estimates whether the front of the car currently faces +Z or -Z after aligning the longest axis to Z.
 * Uses named parts first (headlight/hood/grille vs taillight/trunk/spoiler), then hood-vs-cabin profile!
 */
function detectFrontPolarityZ(meshes, rawBox) {
  let nameScore = 0;
  const centerZ = 0.5 * (rawBox.min.z + rawBox.max.z);
  const sizeZ = Math.max(0.01, rawBox.max.z - rawBox.min.z);
  const sizeY = Math.max(0.01, rawBox.max.y - rawBox.min.y);

  // Check explicit front/rear part names
  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    const fullName = `${m.name || ""} ${m.parent?.name || ""}`;
    const isF = FRONT_NAME_RE.test(fullName);
    const isR = REAR_NAME_RE.test(fullName);
    if (!isF && !isR) continue;
    tmpBox.setFromObject(m);
    if (tmpBox.isEmpty()) continue;
    tmpBox.getCenter(tmpCenter);
    const relZ = tmpCenter.z - centerZ;
    if (isF && !isR) nameScore += relZ > 0 ? 2 : -2;
    else if (isR && !isF) nameScore += relZ < 0 ? 2 : -2;
  }
  if (Math.abs(nameScore) >= 2) {
    return nameScore > 0 ? 1 : -1;
  }

  // Geometric profile fallback:
  // On nearly all cars/SUVs/supercars, the upper cabin/greenhouse (y > 68% height) sits slightly rear of center,
  // while the outer front 20% nose has a lower average height than the rear 20% tail/trunk/roof!
  let posTopWeight = 0;
  let negTopWeight = 0;
  let posEndYSum = 0;
  let posEndCount = 0;
  let negEndYSum = 0;
  let negEndCount = 0;
  const v = new THREE.Vector3();
  const topThreshY = rawBox.min.y + sizeY * 0.68;
  const endThreshZ = sizeZ * 0.28;

  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    const pos = m.geometry?.getAttribute("position");
    if (!pos) continue;
    const stride = Math.max(1, Math.floor(pos.count / 1200));
    for (let k = 0; k < pos.count; k += stride) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
      const rz = v.z - centerZ;
      if (v.y >= topThreshY) {
        if (rz > 0) posTopWeight += rz;
        else negTopWeight += -rz;
      }
      if (rz > endThreshZ) {
        posEndYSum += v.y - rawBox.min.y;
        posEndCount++;
      } else if (rz < -endThreshZ) {
        negEndYSum += v.y - rawBox.min.y;
        negEndCount++;
      }
    }
  }

  const posAvgY = posEndCount > 0 ? posEndYSum / posEndCount : 0;
  const negAvgY = negEndCount > 0 ? negEndYSum / negEndCount : 0;
  // Lower nose end is front; rear end has higher trunk/tailgate/wing -> if posAvgY < negAvgY, +Z is front!
  if (Math.abs(posAvgY - negAvgY) > sizeY * 0.025) {
    return posAvgY < negAvgY ? 1 : -1;
  }
  return negTopWeight >= posTopWeight ? 1 : -1;
}

/**
 * Full Tripo GLB Rigging Pipeline:
 *  - Normalizes scale (1:1 real metric length), rotates front -> +Z, seats tire bottoms at y = 0.000m
 *  - Detects & extracts all 4 wheels (part name OR corner quadrant OR merged-wheel split OR radial cylinder cut)
 *  - Re-centers each wheel mesh around its exact local geometric axle center inside true THREE.Bone hierarchy
 *  - Upgrades chassis paint to Showroom Clearcoat MeshPhysicalMaterial preserving Tripo 2K PBR maps
 *  - Attaches anchored GTA VFX sockets (DRLs, fog beams, brake/reverse lights, glowing rotors, exhaust flames,
 *    NYC TAXI rooftop medallion, NYPD linear LED pod bar)
 */
export function rigTripoGltfScene(gltfScene, spec, sharedTextures, calibrationOverride = null) {
  const id = spec.id;
  const cal = { ...(VEHICLE_RIG_CALIBRATION[id] || {}), ...(calibrationOverride || {}) };

  // 1. Collect source meshes in world space
  gltfScene.updateMatrixWorld(true);
  const srcMeshes = [];
  gltfScene.traverse((obj) => {
    if (obj.isMesh && obj.geometry && obj.geometry.getAttribute("position")?.count >= 3) {
      srcMeshes.push(obj);
    }
  });
  if (srcMeshes.length === 0) {
    throw new Error(`[vehicleRigLoader] Empty GLB scene for '${id}'`);
  }

  // 2. Measure raw bounding box & determine canonical rotation so car faces +Z
  const rawBox = new THREE.Box3();
  for (let i = 0; i < srcMeshes.length; i++) {
    rawBox.expandByObject(srcMeshes[i]);
  }
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  let yawRad = 0;
  if (Number.isFinite(cal.yawOffsetRad)) {
    yawRad = cal.yawOffsetRad;
  } else {
    // Align longest horizontal axis with Z
    if (rawSize.x > rawSize.z * 1.12) {
      yawRad = Math.PI * 0.5;
    }
    // Check front polarity after initial axis alignment
    const probeMat = new THREE.Matrix4().makeRotationY(yawRad);
    const probeGroup = new THREE.Group();
    // Apply temporary check via world rotation on gltfScene
    gltfScene.rotation.y += yawRad;
    gltfScene.updateMatrixWorld(true);
    const alignedBox = new THREE.Box3();
    for (let i = 0; i < srcMeshes.length; i++) alignedBox.expandByObject(srcMeshes[i]);
    const frontSign = detectFrontPolarityZ(srcMeshes, alignedBox);
    gltfScene.rotation.y -= yawRad;
    gltfScene.updateMatrixWorld(true);
    if (frontSign < 0) yawRad += Math.PI;
    void probeMat;
    void probeGroup;
  }

  // 3. Compute exact 1:1 uniform scale (keeps tires 100% circular!) and seating transform (tire bottoms at y = 0.000m)
  const rotMat = new THREE.Matrix4().makeRotationY(yawRad);
  const rotBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  for (let i = 0; i < srcMeshes.length; i++) {
    const m = srcMeshes[i];
    const pos = m.geometry.getAttribute("position");
    const mat = new THREE.Matrix4().multiplyMatrices(rotMat, m.matrixWorld);
    const stride = Math.max(1, Math.floor(pos.count / 4000));
    for (let k = 0; k < pos.count; k += stride) {
      tmpV.fromBufferAttribute(pos, k).applyMatrix4(mat);
      rotBox.expandByPoint(tmpV);
    }
    // Ensure exact extremes on low-poly meshes
    if (stride > 1) {
      const bb = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
      if (bb) {
        for (const cx of [bb.min.x, bb.max.x]) {
          for (const cy of [bb.min.y, bb.max.y]) {
            for (const cz of [bb.min.z, bb.max.z]) {
              tmpV.set(cx, cy, cz).applyMatrix4(mat);
              rotBox.expandByPoint(tmpV);
            }
          }
        }
      }
    }
  }

  const rotSize = new THREE.Vector3();
  const rotCenter = new THREE.Vector3();
  rotBox.getSize(rotSize);
  rotBox.getCenter(rotCenter);

  const uniformScale = (spec.length / Math.max(0.01, rotSize.z)) * (cal.scaleMultiplier ?? 1.0);
  const normMat = new THREE.Matrix4()
    .makeTranslation(-rotCenter.x * uniformScale, -rotBox.min.y * uniformScale, -rotCenter.z * uniformScale)
    .multiply(new THREE.Matrix4().makeScale(uniformScale, uniformScale, uniformScale))
    .multiply(rotMat);

  // Bake normalization into cloned BufferGeometries so every mesh sits directly in clean 1:1 metric car-space!
  const bakedParts = [];
  const normBounds = new THREE.Box3();
  let hasRoofTaxiPart = false;
  let hasRoofSirenPart = false;

  for (let i = 0; i < srcMeshes.length; i++) {
    const src = srcMeshes[i];
    const fullName = `${src.name || ""} ${src.parent?.name || ""}`;
    if (TAXI_ROOF_RE.test(fullName)) hasRoofTaxiPart = true;
    if (SIREN_ROOF_RE.test(fullName)) hasRoofSirenPart = true;

    const geo = src.geometry.clone();
    // Dequantize KHR_mesh_quantization (Int16/Int8/normalized/interleaved) attributes into Float32
    // BEFORE bakeMatrix applyMatrix4(), otherwise Three.js writes metric coords back into Int16 -> clamped/hollow shells!
    const deqNames = ["position", "normal", "tangent", "uv", "uv1"];
    for (let ai = 0; ai < deqNames.length; ai++) {
      const an = deqNames[ai];
      const attr = geo.getAttribute(an);
      if (!attr || (!attr.isInterleavedBufferAttribute && !attr.normalized && attr.array instanceof Float32Array)) {
        continue;
      }
      const itemSize = attr.itemSize;
      const count = attr.count;
      const out = new Float32Array(count * itemSize);
      for (let k = 0; k < count; k++) {
        const o = k * itemSize;
        if (itemSize >= 1) out[o] = attr.getX(k);
        if (itemSize >= 2) out[o + 1] = attr.getY(k);
        if (itemSize >= 3) out[o + 2] = attr.getZ(k);
        if (itemSize >= 4) out[o + 3] = attr.getW(k);
      }
      geo.setAttribute(an, new THREE.BufferAttribute(out, itemSize, false));
    }
    const bakeMatrix = new THREE.Matrix4().multiplyMatrices(normMat, src.matrixWorld);
    geo.applyMatrix4(bakeMatrix);
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    geo.computeBoundingBox();

    const bb = geo.boundingBox;
    if (!bb || bb.isEmpty()) {
      geo.dispose();
      continue;
    }
    normBounds.union(bb);

    const bSize = new THREE.Vector3();
    const bCenter = new THREE.Vector3();
    bb.getSize(bSize);
    bb.getCenter(bCenter);

    bakedParts.push({
      name: src.name || `Part_${i}`,
      fullName,
      geo,
      material: Array.isArray(src.material) ? src.material.map((m) => m.clone()) : src.material?.clone(),
      bb: bb.clone(),
      size: bSize,
      center: bCenter,
    });
  }

  // Exact normalized vehicle dimensions
  const carW = normBounds.max.x - normBounds.min.x;
  const carH = normBounds.max.y - normBounds.min.y;
  const carL = normBounds.max.z - normBounds.min.z;
  const halfW = carW * 0.5;
  const halfL = carL * 0.5;

  // Check for pre-existing rooftop lightbar / taxi topper geometry & capture exact bounding box!
  let existingRoofBarBox = null;
  if (id === "taxi" || id === "police") {
    const roofHighThresh = normBounds.max.y - 0.10;
    for (let i = 0; i < bakedParts.length; i++) {
      const p = bakedParts[i];
      if (p.bb.max.y < roofHighThresh) continue;
      // Ignore full-body shell (spans > 60% of car length)
      if (p.size.z > carL * 0.50) continue;
      if (id === "taxi" && p.size.x < 0.80 && p.size.z < 0.45 && Math.abs(p.center.x) < 0.25) {
        hasRoofTaxiPart = true;
      }
      if (
        id === "police" &&
        p.size.x >= carW * 0.42 &&
        p.size.x <= carW * 0.85 &&
        p.size.z <= 0.48 &&
        p.size.y <= 0.35 &&
        Math.abs(p.center.x) < 0.25
      ) {
        hasRoofSirenPart = true;
        existingRoofBarBox = p.bb.clone();
      }
    }
  }

  // 4. Identify & Assign ALL 4 Wheels (FL, FR, RL, RR) with Multi-Stage Real-Tripo Pipeline!
  const wheelBuckets = { fl: [], fr: [], rl: [], rr: [] };
  const chassisParts = [];
  const expR = spec.wheelRadius;

  function cornerKeyForPoint(x, z) {
    if (z >= 0) return x >= 0 ? "fl" : "fr";
    return x >= 0 ? "rl" : "rr";
  }

  // Stage 1a & 1b: Identify clean corner wheels, merged multi-wheels, AND wheel+axle assemblies (e.g. police.glb tripo_part_2!)
  for (let i = 0; i < bakedParts.length; i++) {
    const p = bakedParts[i];
    const isSteerWheel = STEERING_WHEEL_RE.test(p.fullName);
    const nameMatch = !isSteerWheel && WHEEL_NAME_RE.test(p.fullName);
    const touchesGround = p.bb.min.y <= expR * 0.45 && p.bb.max.y <= expR * 2.90;
    const isMainBody = p.size.z > carL * 0.50;
    const isCompactWheelShape =
      !isMainBody &&
      touchesGround &&
      Math.abs(p.center.x) >= halfW * 0.42 &&
      Math.abs(p.center.z) >= halfL * 0.26 &&
      Math.abs(p.center.z) <= halfL * 0.92 &&
      p.size.x <= carW * 0.42 &&
      p.size.y <= expR * 2.90 &&
      p.size.z <= expR * 2.90;

    // Wheel + horizontal axle bar attached together (ground-touching, wheel-sized in Y/Z, spans across X!)
    const isWheelWithAxleBar =
      !isMainBody &&
      !isCompactWheelShape &&
      touchesGround &&
      Math.abs(p.center.z) >= halfL * 0.26 &&
      Math.abs(p.center.z) <= halfL * 0.92 &&
      p.size.x > carW * 0.42 &&
      p.size.y <= expR * 2.90 &&
      p.size.z <= expR * 2.90;

    if (nameMatch || isCompactWheelShape || isWheelWithAxleBar) {
      const spansMultipleX = p.size.x > carW * 0.42;
      const spansMultipleZ = p.size.z > carL * 0.44;
      if (spansMultipleX || spansMultipleZ) {
        const innerAxleCutX = isWheelWithAxleBar ? halfW * 0.56 : 0.0;
        const splitMap = splitGeometryByTriangleCentroid(p.geo, (cx, cy, cz) => {
          if (cy > expR * 2.90) return "chassis";
          if (innerAxleCutX > 0 && Math.abs(cx) < innerAxleCutX) return "chassis";
          return cornerKeyForPoint(cx, cz);
        });
        p.geo.dispose();
        for (const [key, subGeo] of splitMap.entries()) {
          const subBB = subGeo.boundingBox;
          const subSize = new THREE.Vector3();
          const subCenter = new THREE.Vector3();
          subBB.getSize(subSize);
          subBB.getCenter(subCenter);
          const subPart = {
            name: `${p.name}_${key}`,
            fullName: p.fullName,
            geo: subGeo,
            material: Array.isArray(p.material) ? p.material.map((m) => m.clone()) : p.material?.clone(),
            bb: subBB.clone(),
            size: subSize,
            center: subCenter,
          };
          // Discard tiny stray axle-end fragments (< 100 tris) from the opposite side of an axle bar
          const vCnt = subGeo.getAttribute("position")?.count || 0;
          if (key === "chassis" || (isWheelWithAxleBar && vCnt < 300)) {
            chassisParts.push(subPart);
          } else {
            wheelBuckets[key].push(subPart);
          }
        }
      } else {
        const ck = cornerKeyForPoint(p.center.x, p.center.z);
        wheelBuckets[ck].push(p);
      }
    } else {
      chassisParts.push(p);
    }
  }

  // Stage 1c: Rim / Hub Sub-Part Harvester (grabs compact rim/hubcap/brake parts nestled inside any detected wheel,
  // e.g. porsche.glb tripo_part_7 & gwagon.glb tripo_part_12/27, so rims spin seamlessly with their tires!)
  const detectedWheelInfo = {};
  for (const ck of ["fl", "fr", "rl", "rr"]) {
    const list = wheelBuckets[ck];
    if (list.length === 0) continue;
    const comb = new THREE.Box3();
    for (let i = 0; i < list.length; i++) comb.union(list[i].bb);
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    comb.getCenter(c);
    comb.getSize(s);
    detectedWheelInfo[ck] = { x: c.x, y: c.y, z: c.z, r: 0.25 * (s.y + s.z), w: s.x };
  }
  if (Object.keys(detectedWheelInfo).length > 0) {
    const keptChassis = [];
    for (let i = 0; i < chassisParts.length; i++) {
      const p = chassisParts[i];
      let attachedTo = null;
      if (p.size.x <= carW * 0.26 && p.size.y <= expR * 2.2 && p.size.z <= expR * 2.2) {
        for (const ck of ["fl", "fr", "rl", "rr"]) {
          const info = detectedWheelInfo[ck];
          if (!info) continue;
          const dx = Math.abs(p.center.x - info.x);
          const radial = Math.hypot(p.center.y - info.y, p.center.z - info.z);
          if (dx <= Math.max(info.w * 0.85, 0.22) && radial <= info.r * 0.72) {
            attachedTo = ck;
            break;
          }
        }
      }
      if (attachedTo) wheelBuckets[attachedTo].push(p);
      else keptChassis.push(p);
    }
    chassisParts.length = 0;
    for (let i = 0; i < keptChassis.length; i++) chassisParts.push(keptChassis[i]);
  }

  // Stage 2 Fallback: If any wheel corner is still empty (wheels fused into main chassis body mesh,
  // e.g. taxi.glb RL/RR in tripo_part_0, porsche.glb RL in tripo_part_0), auto-locate the exact
  // fused axle center via symmetry mirror OR ground-contact vertices and run clean radial cylinder extraction!
  const missingCorners = ["fl", "fr", "rl", "rr"].filter((k) => wheelBuckets[k].length === 0);
  if (missingCorners.length > 0) {
    const halfWB = spec.wheelBase * 0.5;
    const mirrorPair = { fl: "fr", fr: "fl", rl: "rr", rr: "rl" };
    // Measure average radius & track width from any already-detected wheels on this same GLB!
    const detVals = Object.values(detectedWheelInfo);
    const refR = detVals.length > 0 ? detVals.reduce((a, b) => a + b.r, 0) / detVals.length : expR;
    const refW = detVals.length > 0 ? detVals.reduce((a, b) => a + b.w, 0) / detVals.length : spec.wheelWidth;
    const refAbsX = detVals.length > 0 ? detVals.reduce((a, b) => a + Math.abs(b.x), 0) / detVals.length : spec.trackHalf;

    const expectedAxles = {};
    for (let m = 0; m < missingCorners.length; m++) {
      const ck = missingCorners[m];
      const signX = ck === "fl" || ck === "rl" ? 1 : -1;
      const signZ = ck === "fl" || ck === "fr" ? 1 : -1;
      const opp = detectedWheelInfo[mirrorPair[ck]];
      if (opp) {
        // Exact mirror of opposite wheel on the same axle (e.g. Porsche RL mirrors RR to 0.001m!)
        expectedAxles[ck] = { x: -opp.x, y: opp.y, z: opp.z, r: opp.r, w: opp.w, signX, signZ };
      } else {
        // Auto-detect exact ground-contact tire centroid in this corner quadrant across chassis meshes!
        let sumX = 0, sumZ = 0, cnt = 0;
        const innerXMin = Math.max(halfW * 0.45, refAbsX - refW * 0.72);
        for (let i = 0; i < chassisParts.length; i++) {
          const pos = chassisParts[i].geo.getAttribute("position");
          if (!pos) continue;
          for (let k = 0; k < pos.count; k++) {
            const vx = pos.getX(k);
            const vy = pos.getY(k);
            const vz = pos.getZ(k);
            if (vy <= 0.16 && vx * signX >= innerXMin && vz * signZ >= halfL * 0.22) {
              sumX += vx;
              sumZ += vz;
              cnt++;
            }
          }
        }
        const axX = cnt >= 12 ? sumX / cnt : signX * refAbsX;
        const axZ = cnt >= 12 ? sumZ / cnt : signZ * halfWB;
        expectedAxles[ck] = { x: axX, y: refR, z: axZ, r: refR, w: refW, signX, signZ };
      }
    }

    const remainingChassis = [];
    for (let i = 0; i < chassisParts.length; i++) {
      const p = chassisParts[i];
      if (p.bb.min.y > refR * 1.35) {
        remainingChassis.push(p);
        continue;
      }
      const splitMap = splitGeometryByTriangleCentroid(p.geo, (cx, cy, cz) => {
        for (let m = 0; m < missingCorners.length; m++) {
          const k = missingCorners[m];
          const ax = expectedAxles[k];
          const innerCut = Math.max(halfW * 0.46, Math.abs(ax.x) - ax.w * 0.68);
          if (cx * ax.signX < innerCut) continue;
          const cutR = ax.r * 1.07;
          const dy = cy - ax.y;
          const dz = cz - ax.z;
          if (dy * dy + dz * dz <= cutR * cutR) return k;
        }
        return "chassis";
      });

      const hadExtraction = missingCorners.some((k) => (splitMap.get(k)?.getAttribute("position")?.count || 0) >= 36);
      if (!hadExtraction) {
        for (const subGeo of splitMap.values()) subGeo.dispose();
        remainingChassis.push(p);
      } else {
        p.geo.dispose();
        for (const [key, subGeo] of splitMap.entries()) {
          const subBB = subGeo.boundingBox;
          const subSize = new THREE.Vector3();
          const subCenter = new THREE.Vector3();
          subBB.getSize(subSize);
          subBB.getCenter(subCenter);
          const subPart = {
            name: `${p.name}_${key}`,
            fullName: p.fullName,
            geo: subGeo,
            material: Array.isArray(p.material) ? p.material.map((m) => m.clone()) : p.material?.clone(),
            bb: subBB.clone(),
            size: subSize,
            center: subCenter,
          };
          if (key === "chassis") remainingChassis.push(subPart);
          else wheelBuckets[key].push(subPart);
        }
      }
    }
    chassisParts.length = 0;
    for (let i = 0; i < remainingChassis.length; i++) chassisParts.push(remainingChassis[i]);
  }

  // 5. Compute Exact Geometric Axle Centers for FL, FR, RL, RR & Build TRUE THREE.Bone Hierarchy!
  const halfWB = spec.wheelBase * 0.5;
  const fallbackAxles = {
    fl: { x: +spec.trackHalf, y: expR, z: +halfWB },
    fr: { x: -spec.trackHalf, y: expR, z: +halfWB },
    rl: { x: +spec.trackHalf, y: expR, z: -halfWB },
    rr: { x: -spec.trackHalf, y: expR, z: -halfWB },
  };
  const axles = {};
  let detectedRadiusSum = 0;
  let detectedRadiusCount = 0;

  for (const ck of ["fl", "fr", "rl", "rr"]) {
    const list = wheelBuckets[ck];
    if (list.length > 0) {
      const comb = new THREE.Box3();
      for (let i = 0; i < list.length; i++) comb.union(list[i].bb);
      const c = new THREE.Vector3();
      const s = new THREE.Vector3();
      comb.getCenter(c);
      comb.getSize(s);
      axles[ck] = { x: c.x, y: c.y, z: c.z };
      const rEst = 0.25 * (s.y + s.z);
      if (rEst > 0.20 && rEst < 0.65) {
        detectedRadiusSum += rEst;
        detectedRadiusCount++;
      }
    } else {
      axles[ck] = fallbackAxles[ck];
    }
  }

  const detectedWheelRadius =
    detectedRadiusCount > 0 ? detectedRadiusSum / detectedRadiusCount : spec.wheelRadius;

  const { root, bones, skeleton, wheelRestY } = createFourWheelBoneRig(`${id}_glb`, axles);

  // Shared heated brake rotor material
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    emissive: 0xff3c06,
    emissiveIntensity: 0.0,
    roughness: 0.34,
    metalness: 0.88,
  });

  // 6. Populate ChassisBone with Clearcoat-Upgraded Body Meshes
  for (let i = 0; i < chassisParts.length; i++) {
    const p = chassisParts[i];
    const upgradedMat = Array.isArray(p.material)
      ? p.material.map((m) => upgradeMaterialToShowroomPbr(m, false, p.fullName, cal))
      : upgradeMaterialToShowroomPbr(p.material, false, p.fullName, cal);
    const mesh = new THREE.Mesh(p.geo, upgradedMat);
    mesh.name = p.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bones.chassis.add(mesh);
  }

  // 7. Re-center Each Wheel Mesh around Exact Local Axle Origin (0,0,0) inside its THREE.Bone!
  const wheelBoneMap = {
    fl: { spinBone: bones.flWheel, steerBone: bones.flSteer, sideSign: +1, isFront: true },
    fr: { spinBone: bones.frWheel, steerBone: bones.frSteer, sideSign: -1, isFront: true },
    rl: { spinBone: bones.rlWheel, steerBone: null, sideSign: +1, isFront: false },
    rr: { spinBone: bones.rrWheel, steerBone: null, sideSign: -1, isFront: false },
  };

  for (const ck of ["fl", "fr", "rl", "rr"]) {
    const wb = wheelBoneMap[ck];
    const ax = axles[ck];
    const list = wheelBuckets[ck];

    if (list.length > 0) {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        // Translate geometry strictly so geometric axle center sits at bone local (0, 0, 0)!
        p.geo.translate(-ax.x, -ax.y, -ax.z);
        p.geo.computeBoundingBox();
        const upgradedMat = Array.isArray(p.material)
          ? p.material.map((m) => upgradeMaterialToShowroomPbr(m, true, p.fullName, cal))
          : upgradeMaterialToShowroomPbr(p.material, true, p.fullName, cal);
        const mesh = new THREE.Mesh(p.geo, upgradedMat);
        mesh.name = p.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        wb.spinBone.add(mesh);
      }
      // Tuck glowing ventilated brake rotor cleanly inside the wheel hub!
      wb.spinBone.add(createGlowingBrakeRotor(detectedWheelRadius, spec.wheelWidth, wb.sideSign, rotorMat));
    } else {
      // Stage 3 Fallback: attach crisp sculpted alloy wheel cleanly into wheel well!
      wb.spinBone.add(
        buildSculptedAlloyWheel(
          spec.wheelRadius,
          spec.wheelWidth,
          0x2d333d,
          0xdc1e26,
          6,
          wb.sideSign,
          rotorMat,
          wb.steerBone,
          wb.isFront
        )
      );
    }
  }

  // 8. Anchor Showroom Driving VFX Sockets strictly flush onto actual curved Tripo surface vertices!
  // ZERO opaque BoxGeometry light bricks on Tripo GLBs!
  const bounds = {
    minX: normBounds.min.x,
    maxX: normBounds.max.x,
    minY: normBounds.min.y,
    maxY: normBounds.max.y,
    minZ: normBounds.min.z,
    maxZ: normBounds.max.z,
  };

  const hlF = cal.headlightFrac || [0.74, 0.48];
  const tlF = cal.taillightFrac || [0.74, 0.52];
  const frontAnchor = sampleTripoLightAnchor(chassisParts, bounds, true, hlF[0], hlF[1]);
  const rearAnchor = sampleTripoLightAnchor(chassisParts, bounds, false, tlF[0], tlF[1]);

  const lights = createHeadlightBeamRig(spec, sharedTextures, bounds, cal, frontAnchor);
  bones.chassis.add(lights.beamGroup);
  attachSurfaceFlushTripoGlowHalos(bones.chassis, lights, spec, bounds, cal, frontAnchor, rearAnchor);
  const flames = attachExhaustFlameRig(bones.chassis, spec, bounds, cal);

  const extra = {
    taxiSignMat: null,
    sirenRedMat: null,
    sirenWhiteMat: null,
    sirenBlueMat: null,
    sirenHaloRed: null,
    sirenHaloBlue: null,
    activeWing: null,
    steeringWheel: null,
    rotorMat,
    boostFlameGroup: flames.flameGroup,
    boostFlameOuterMat: flames.flameOuterMat,
    boostFlameInnerMat: flames.flameInnerMat,
  };

  if (id === "taxi") {
    extra.taxiSignMat = attachTaxiMedallion(
      bones.chassis,
      bounds,
      sharedTextures,
      hasRoofTaxiPart,
      cal.taxiMedallionZ ?? -0.22
    );
  } else if (id === "police") {
    Object.assign(extra, attachNypdLedLightbar(bones.chassis, bounds, hasRoofSirenPart, existingRoofBarBox));
  }

  return {
    source: "tripo-glb",
    root,
    chassis: bones.chassis,
    bones,
    skeleton,
    wheelRestY,
    detectedWheelRadius,
    axles,
    yawOffsetRad: yawRad,
    hasExistingRoofBar: hasRoofSirenPart,
    computedDimensions: { length: carL, width: carW, height: carH },
    wheelMeshCounts: {
      fl: wheelBuckets.fl.length,
      fr: wheelBuckets.fr.length,
      rl: wheelBuckets.rl.length,
      rr: wheelBuckets.rr.length,
    },
    bounds,
    spec,
    lights,
    extra,
    _sharedTextures: collectSharedTextures(sharedTextures),
    wheels: {
      fl: { steerPivot: bones.flSteer, spinGroup: bones.flWheel },
      fr: { steerPivot: bones.frSteer, spinGroup: bones.frWheel },
      rl: { steerPivot: bones.rlWheel, spinGroup: bones.rlWheel },
      rr: { steerPivot: bones.rrWheel, spinGroup: bones.rrWheel },
    },
  };
}

// ============================================================================
// 5. ASYNC GLTFLoader + MeshoptDecoder LOADER (BROWSER & NODE-SAFE!)
// ============================================================================

let _sharedGltfLoader = null;

function getConfiguredGltfLoader() {
  if (!_sharedGltfLoader) {
    _sharedGltfLoader = new GLTFLoader();
    _sharedGltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return _sharedGltfLoader;
}

const GLB_TEX_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"];

/**
 * DOM-safe texture downscaler for loaded Tripo GLB scenes.
 * Traverses single and array materials across standard PBR texture slots,
 * deduplicates shared textures via a Set and shared source images via a Map
 * (so shared ORM ImageBitmaps are never closed before sibling slots read them),
 * assigns high-quality downscaled canvases, marks needsUpdate = true, and
 * closes replaced ImageBitmaps once traversal completes.
 */
export function downscaleGlbTextures(root, maxDim = 1024, secondaryMaxDim = 512) {
  if (!root || typeof document === "undefined" || typeof document.createElement !== "function") {
    return 0;
  }
  const primaryLimit = Number.isFinite(maxDim) && maxDim > 0 ? Math.floor(maxDim) : 1024;
  const subLimit = Number.isFinite(secondaryMaxDim) && secondaryMaxDim > 0 ? Math.floor(secondaryMaxDim) : 512;
  const tinyLimit = Math.min(subLimit, 256);

  // Collect textured meshes and bounding-box diagonals so multi-part Tripo cars keep top-2 chassis parts at maxDim
  const meshEntries = [];
  let maxDiag = 0;
  root.traverse((obj) => {
    if (!obj || !obj.material) return;
    let diag = 0;
    const geo = obj.geometry;
    if (geo) {
      if (!geo.boundingBox && typeof geo.computeBoundingBox === "function") {
        geo.computeBoundingBox();
      }
      const bb = geo.boundingBox;
      if (bb) {
        const dx = bb.max.x - bb.min.x;
        const dy = bb.max.y - bb.min.y;
        const dz = bb.max.z - bb.min.z;
        diag = Math.hypot(dx, dy, dz);
      }
    }
    if (diag > maxDiag) maxDiag = diag;
    meshEntries.push({ obj, diag });
  });

  const isMultiPart = meshEntries.length > 6;
  const primaryMeshes = new Set();
  if (isMultiPart) {
    const sorted = meshEntries.slice().sort((a, b) => b.diag - a.diag);
    for (let i = 0; i < Math.min(2, sorted.length); i++) {
      primaryMeshes.add(sorted[i].obj);
    }
  }

  // Pass 1: determine the highest required resolution per unique source image
  const imgTargetLimit = new Map();
  const texturesToProcess = [];
  const seen = new Set();
  for (let m = 0; m < meshEntries.length; m++) {
    const { obj, diag } = meshEntries[m];
    const limit = !isMultiPart || primaryMeshes.has(obj)
      ? primaryLimit
      : diag < maxDiag * 0.18
        ? tinyLimit
        : subLimit;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      for (let s = 0; s < GLB_TEX_SLOTS.length; s++) {
        const tex = mat[GLB_TEX_SLOTS[s]];
        if (!tex || seen.has(tex)) continue;
        seen.add(tex);
        const img = tex.image;
        if (!img) continue;
        texturesToProcess.push(tex);
        const prev = imgTargetLimit.get(img) || 0;
        if (limit > prev) imgTargetLimit.set(img, limit);
      }
    }
  }

  // Pass 2: downscale each unique source image once to its highest needed limit
  const resizedImages = new Map();
  const toClose = new Set();
  let count = 0;

  for (let i = 0; i < texturesToProcess.length; i++) {
    const tex = texturesToProcess[i];
    const img = tex.image;
    if (!img) continue;
    if (resizedImages.has(img)) {
      tex.image = resizedImages.get(img);
      tex.needsUpdate = true;
      count++;
      continue;
    }
    const limit = imgTargetLimit.get(img) || primaryLimit;
    const w = img.width || img.naturalWidth || 0;
    const h = img.height || img.naturalHeight || 0;
    if (w <= 0 || h <= 0 || (w <= limit && h <= limit)) continue;
    const scale = limit / Math.max(w, h);
    const nw = Math.max(1, Math.round(w * scale));
    const nh = Math.max(1, Math.round(h * scale));
    try {
      const canvas = document.createElement("canvas");
      canvas.width = nw;
      canvas.height = nh;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, nw, nh);
      resizedImages.set(img, canvas);
      tex.image = canvas;
      tex.needsUpdate = true;
      if (typeof img.close === "function") {
        toClose.add(img);
      }
      count++;
    } catch {
      // Leave original texture intact if offscreen drawImage fails
    }
  }

  for (const img of toClose) {
    try {
      img.close();
    } catch {
      // Ignore already-closed ImageBitmap
    }
  }
  return count;
}

/**
 * Loads a Tripo Studio GLB from URL via GLTFLoader + MeshoptDecoder and auto-rigs it.
 * Never throws uncaught errors if a file is still downloading or running headless in Node.
 */
export async function loadTripoVehicleRig(spec, sharedTextures, calibrationOverride = null) {
  if (!spec || !spec.modelUrl) return null;
  // In headless Node (no window/location), skip relative HTTP fetches cleanly
  if (typeof window === "undefined" || typeof fetch !== "function") return null;

  try {
    if (MeshoptDecoder && MeshoptDecoder.ready) {
      await MeshoptDecoder.ready;
    }
    const loader = getConfiguredGltfLoader();
    const gltf = await new Promise((resolve, reject) => {
      loader.load(spec.modelUrl, resolve, undefined, reject);
    });
    if (!gltf || !gltf.scene) return null;
    downscaleGlbTextures(gltf.scene, 1024);
    return rigTripoGltfScene(gltf.scene, spec, sharedTextures, calibrationOverride);
  } catch {
    // Graceful silent fallback — procedural sculpted showroom rig remains active until GLB is ready
    return null;
  }
}

/**
 * Parses a raw GLB ArrayBuffer directly (ideal for offline Node.js real-GLB calibration & verification!).
 */
export async function parseTripoVehicleBuffer(arrayBuffer, spec, sharedTextures = null, calibrationOverride = null) {
  if (!arrayBuffer) return null;
  // Pure-Node safety shim for GLTFLoader embedded texture decoding (no-op in browser!)
  if (typeof window === "undefined") {
    if (typeof globalThis.self === "undefined") globalThis.self = globalThis;
    if (typeof globalThis.createImageBitmap === "undefined") {
      globalThis.createImageBitmap = async () => ({ width: 2048, height: 2048, close() {} });
    }
  }
  if (MeshoptDecoder && MeshoptDecoder.ready) {
    await MeshoptDecoder.ready;
  }
  const loader = getConfiguredGltfLoader();
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, "", resolve, reject);
  });
  if (!gltf || !gltf.scene) return null;
  downscaleGlbTextures(gltf.scene, 1024);
  return rigTripoGltfScene(gltf.scene, spec, sharedTextures, calibrationOverride);
}

const DISPOSE_TEX_SLOTS = [
  ...GLB_TEX_SLOTS,
  "alphaMap",
  "bumpMap",
  "displacementMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "specularMap",
  "specularColorMap",
  "specularIntensityMap",
  "sheenColorMap",
  "sheenRoughnessMap",
  "transmissionMap",
  "thicknessMap",
];

function collectSharedTextures(sharedTextures) {
  const set = new Set();
  if (_sharedRadialHaloTex) set.add(_sharedRadialHaloTex);
  if (sharedTextures && typeof sharedTextures === "object") {
    const vals = Object.values(sharedTextures);
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (v && (v.isTexture || typeof v.dispose === "function")) {
        set.add(v);
      }
    }
  }
  return set;
}

export function disposeVehicleRig(rig) {
  if (!rig || !rig.root) return;
  const protectedTexs = new Set();
  if (_sharedRadialHaloTex) protectedTexs.add(_sharedRadialHaloTex);
  if (rig._sharedTextures) {
    for (const tex of rig._sharedTextures) {
      if (tex) protectedTexs.add(tex);
    }
  }
  // Defensive guards for shared procedural textures passed via sharedTextures
  if (rig.lights?.beamMat?.map) protectedTexs.add(rig.lights.beamMat.map);
  if (rig.extra?.taxiSignMat?.map) protectedTexs.add(rig.extra.taxiSignMat.map);
  if (rig.extra?.taxiSignMat?.emissiveMap) protectedTexs.add(rig.extra.taxiSignMat.emissiveMap);

  const protectedImgs = new Set();
  for (const tex of protectedTexs) {
    if (tex && tex.image) protectedImgs.add(tex.image);
  }

  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTexs = new Set();
  const closedImgs = new Set();

  rig.root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            for (let s = 0; s < DISPOSE_TEX_SLOTS.length; s++) {
              const tex = m[DISPOSE_TEX_SLOTS[s]];
              if (!tex || protectedTexs.has(tex) || disposedTexs.has(tex)) continue;
              if (typeof tex.dispose === "function") {
                disposedTexs.add(tex);
                const img = tex.image;
                tex.dispose();
                if (
                  img &&
                  !protectedImgs.has(img) &&
                  !closedImgs.has(img) &&
                  typeof ImageBitmap !== "undefined" &&
                  img instanceof ImageBitmap
                ) {
                  closedImgs.add(img);
                  try {
                    img.close();
                  } catch {
                    // Ignore already-closed ImageBitmap
                  }
                }
              }
            }
            m.dispose();
          }
        }
      }
    }
  });
  rig._sharedTextures = null;
}

export default {
  VEHICLE_RIG_CALIBRATION,
  downscaleGlbTextures,
  buildProceduralVehicleRig,
  rigTripoGltfScene,
  loadTripoVehicleRig,
  parseTripoVehicleBuffer,
  disposeVehicleRig,
};
