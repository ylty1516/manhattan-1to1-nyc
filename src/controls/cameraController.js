import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { latLonToLocal } from "../geo/projection.js";

// Exact Manhattan surface avenue & crosstown street centerlines extracted from NYC DoITT
// `streets_manhattan.geojson` (simplified <=1.5m tolerance, strictly open roadways).
// Used by frameStreetLevel() so street-level entry always stands cleanly on open asphalt
// looking straight down the Manhattan skyline canyon rather than into a building wall.
const STREET_CORRIDORS = [
  // 5th Avenue (Washington Sq -> 112th St)
  [[40.73142, -73.99698], [40.79814, -73.94831]],
  // Park Avenue South (17th St -> 42nd St at Grand Central South)
  [[40.73657, -73.98902], [40.74581, -73.98228], [40.75233, -73.97753]],
  // Park Avenue North (46th St -> 110th St)
  [[40.75478, -73.97574], [40.78914, -73.95069], [40.79547, -73.94603]],
  // Madison Avenue (24th St -> 108th St)
  [[40.74088, -73.98798], [40.74154, -73.98753], [40.74215, -73.98706], [40.79492, -73.94856]],
  // Lexington Avenue (21st St -> 109th St)
  [[40.73823, -73.98568], [40.77043, -73.96221], [40.79481, -73.94441]],
  // Avenue of the Americas / 6th Avenue (Canal St -> Central Park South)
  [
    [40.71985, -74.00519], [40.72064, -74.00521], [40.72183, -74.00531],
    [40.72767, -74.00316], [40.72980, -74.00214], [40.73107, -74.00141],
    [40.74292, -73.99280], [40.74852, -73.98872], [40.74950, -73.98798],
    [40.75109, -73.98685], [40.76500, -73.97670], [40.76571, -73.97621],
  ],
  // 7th Avenue (11th St -> Central Park South via Times Square)
  [
    [40.73661, -74.00112], [40.75735, -73.98602], [40.75858, -73.98505],
    [40.75985, -73.98418], [40.76621, -73.97955], [40.76692, -73.97905],
  ],
  // 8th Avenue (12th St -> Columbus Circle)
  [
    [40.73756, -74.00483], [40.73909, -74.00308], [40.73940, -74.00279],
    [40.75917, -73.98839], [40.76769, -73.98215],
  ],
  // 10th Avenue (15th St -> 53rd St, Hudson Yards)
  [[40.74145, -74.00873], [40.76594, -73.99088]],
  // 11th Avenue (23rd St -> 50th St, Hudson Yards)
  [[40.74811, -74.00765], [40.74861, -74.00723], [40.76589, -73.99463]],
  // Broadway — Lower Manhattan (Bowling Green -> Union Square)
  [
    [40.70504, -74.01333], [40.70546, -74.01335], [40.70588, -74.01326],
    [40.70678, -74.01253], [40.71092, -74.00907], [40.71166, -74.00838],
    [40.71524, -74.00542], [40.72653, -73.99584], [40.73175, -73.99146],
    [40.73482, -73.99076],
  ],
  // Broadway — Flatiron to Herald Square
  [
    [40.73714, -73.99033], [40.73780, -73.99012], [40.74060, -73.98939],
    [40.74137, -73.98913], [40.74205, -73.98894], [40.74255, -73.98924],
    [40.74903, -73.98804],
  ],
  // Broadway — Herald Square -> Times Square -> Columbus Circle
  [
    [40.74932, -73.98800], [40.74986, -73.98794], [40.75217, -73.98749],
    [40.75290, -73.98731], [40.75582, -73.98641], [40.75798, -73.98554],
    [40.75870, -73.98534], [40.76011, -73.98481], [40.76078, -73.98446],
    [40.76272, -73.98322], [40.76337, -73.98282], [40.76404, -73.98247],
    [40.76547, -73.98199], [40.76765, -73.98164],
  ],
  // West Street / West Side Highway (Battery -> 14th St)
  [
    [40.70481, -74.01656], [40.70522, -74.01642], [40.70984, -74.01468],
    [40.71089, -74.01419], [40.71360, -74.01352], [40.71442, -74.01338],
    [40.71641, -74.01292], [40.71712, -74.01273], [40.72031, -74.01201],
    [40.72617, -74.01086], [40.73085, -74.01037], [40.73939, -74.00960],
  ],
  // 34th Street Crosstown (FDR -> 11th Ave, passes Empire State Building north side)
  [[40.74320, -73.97206], [40.74479, -73.97588], [40.75698, -74.00481]],
  // 33rd Street Crosstown (passes Empire State Building south side -> Hudson Yards)
  [[40.74311, -73.97401], [40.74407, -73.97634], [40.74903, -73.98804], [40.75033, -73.99111], [40.75632, -74.00529]],
  // 42nd Street Crosstown (1st Ave -> 11th Ave, passes Grand Central & Times Square)
  [[40.74805, -73.96805], [40.74983, -73.97221], [40.76198, -74.00104]],
  // 50th Street Crosstown (passes 30 Rockefeller Plaza)
  [[40.75317, -73.96444], [40.76589, -73.99463]],
  // 57th Street Crosstown (Billionaires' Row)
  [[40.75721, -73.96028], [40.77151, -73.99421]],
  // Central Park South (5th Ave -> Columbus Circle)
  [[40.76437, -73.97296], [40.76788, -73.98134]],
  // 23rd Street Crosstown (Flatiron District)
  [[40.73536, -73.97489], [40.74890, -74.00703]],
  // Church Street (Lower Manhattan / WTC East)
  [[40.70970, -74.01168], [40.71154, -74.01047], [40.71211, -74.01016], [40.72056, -74.00351]],
  // Water Street (Financial District)
  [[40.70242, -74.01283], [40.70331, -74.01020], [40.70411, -74.00896], [40.70686, -74.00500], [40.70745, -74.00406]],
].map((line) => line.map(([lat, lon]) => latLonToLocal(lat, lon)));

// Manhattan Commissioners' Plan avenue axis (28.9° East of True North -> +X East, -Z North)
const AVE_AXIS_X = Math.sin((28.9 * Math.PI) / 180);
const AVE_AXIS_Z = -Math.cos((28.9 * Math.PI) / 180);

function findNearestStreetPoint(x, z) {
  let best = null;
  let bestDistSq = Infinity;

  for (const line of STREET_CORRIDORS) {
    const lastSeg = line.length - 2;
    for (let i = 0; i <= lastSeg; i++) {
      const a = line[i];
      const b = line[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      if (lenSq < 1e-4) continue;

      const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dx = x - px;
      const dz = z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        const len = Math.sqrt(lenSq);
        best = {
          x: px,
          z: pz,
          dirX: abx / len,
          dirZ: abz / len,
          dist: Math.sqrt(dSq),
          a,
          b,
          t,
          segLen: len,
          atStart: i === 0 && t * len < 25,
          atEnd: i === lastSeg && (1 - t) * len < 25,
        };
      }
    }
  }
  return best;
}

/**
 * Multi-Mode 1:1 NYC Camera Controller
 * Supports:
 *  - 'orbit': buttery-damped OrbitControls (dampingFactor 0.145) + smooth exponential wheel zoom + ground clearance
 *  - 'fly': smooth 6-DOF drone flight (WASD + Q/E + Shift Boost + drag look)
 *  - 'street': exact 1.75m human eye-height Manhattan street-level walk framed cleanly along open avenues
 *  - 'tour': cinematic helicopter aerial loop across Lower & Midtown Manhattan
 *  - 'taxi': immersive NYC Yellow Cab street cruise with GTA chase/hood damping + free mouse look + cab switching
 */
export function createCameraController(camera, domElement, sampleTerrain) {
  // Unified 1:1 metric vertical stack relative to terrain.sample(x, z):
  //   roadbed asphalt = +0.28 m, raised 3D sidewalks = +0.44 m (+16 cm granite curb step)
  const SIDEWALK_ELEV_OFFSET = 0.44;
  const ROADBED_ELEV_OFFSET = 0.28;
  const STREET_EYE_ABOVE_SIDEWALK = 1.75; // exact 1.75 m human eye height above +0.44 m sidewalk (+2.19 m total)
  const MIN_CLEARANCE_ABOVE_SIDEWALK = 0.85; // > 0.8 m camera near plane so orbit/fly never clip raised sidewalks (+1.29 m total)
  const TAXI_MIN_CLEARANCE_ABOVE_ROAD = 1.05; // keeps Ride-Taxi hood/windshield cleanly above +0.28 m roadbed (+1.33 m total)

  const orbit = new OrbitControls(camera, domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.145;
  orbit.screenSpacePanning = false;
  orbit.maxPolarAngle = Math.PI * 0.492;
  orbit.minDistance = 12;
  orbit.maxDistance = 16000;
  orbit.zoomSpeed = 1.0;
  orbit.rotateSpeed = 0.85;
  orbit.panSpeed = 1.05;

  const DEFAULT_FOV = camera.fov || 50;
  const TACTICAL_FOV = 34;
  const TACTICAL_DEFAULT_YAW = -0.504; // -28.9 deg aligned to Manhattan grid
  const TACTICAL_DEFAULT_PITCH = (56 * Math.PI) / 180; // 0.977 rad
  const TACTICAL_ATLAS_PITCH = (74 * Math.PI) / 180; // 1.292 rad
  const TACTICAL_ATLAS_SPAN = 390;

  let mode = "orbit";
  let flyAnim = null;
  let tourTime = 0;
  let zoomVelocity = 0;
  let streetEyeHeight = STREET_EYE_ABOVE_SIDEWALK;
  let onModeChangeCb = null;
  let onTacticalRightClickCb = null;

  // 56 deg telephoto tactical RTS camera state (inspired by orbit.gd)
  const tacticalFocus = new THREE.Vector3(0, 0, -400);
  const tacticalTarget = new THREE.Vector3(0, 0, -400);
  let tacticalYaw = TACTICAL_DEFAULT_YAW;
  let tacticalPitch = TACTICAL_DEFAULT_PITCH;
  let tacticalSpan = 148;
  let tacticalZoom = 148;
  let tacticalAtlasSaved = null;
  let tacDragBtn = -1;
  let tacDownX = 0;
  let tacDownY = 0;
  let tacLastX = 0;
  let tacLastY = 0;
  let tacMoved = false;

  // Ride-Taxi provider & zero-allocation GTA damping scratch state
  let taxiProvider = null;
  let taxiSnapped = false;
  let taxiYawOffset = 0;
  let taxiPitchOffset = 0.05;
  let taxiLookIdle = 0;
  const _taxiRawPos = new THREE.Vector3();
  const _taxiRawLook = new THREE.Vector3();
  const _taxiSmoothedPos = new THREE.Vector3();
  const _taxiSmoothedLook = new THREE.Vector3();
  const _taxiLookDir = new THREE.Vector3();
  const _taxiOffsetDir = new THREE.Vector3();
  const _taxiInfo = {
    speedKmh: 0,
    isBraking: false,
    signalState: "green",
    ready: false,
  };

  // Keyboard & mouse look state for fly / street / taxi modes
  const keys = new Set();
  let isPointerLooking = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let yaw = 0;
  let pitch = -0.25;
  const tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");

  function syncAnglesFromCamera() {
    tmpEuler.setFromQuaternion(camera.quaternion, "YXZ");
    yaw = tmpEuler.y;
    pitch = THREE.MathUtils.clamp(tmpEuler.x, -1.42, 1.42);
  }

  window.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => {
    keys.clear();
    isPointerLooking = false;
  });

  // Smooth exponential damped wheel zoom in orbit & tactical modes
  domElement.addEventListener(
    "wheel",
    (e) => {
      if (e.target !== domElement) return;
      if (mode === "tactical") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (tacticalAtlasSaved) {
          if (e.deltaY < 0) toggleTacticalAtlas();
          return;
        }
        const dir = Math.sign(e.deltaY);
        if (dir !== 0) {
          tacticalZoom = THREE.MathUtils.clamp(tacticalZoom * Math.pow(1.11, dir), 36, 360);
        }
        return;
      }
      if (mode !== "orbit") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (flyAnim) flyAnim = null;
      const modeScale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 120 : 1;
      const raw = e.deltaY * modeScale;
      const clamped = Math.sign(raw) * Math.min(Math.abs(raw), 160);
      zoomVelocity = THREE.MathUtils.clamp(zoomVelocity + clamped * 0.00125, -0.75, 0.75);
    },
    { passive: false, capture: true }
  );

  domElement.addEventListener("contextmenu", (e) => {
    if (mode === "tactical") e.preventDefault();
  });

  domElement.addEventListener("pointerdown", (e) => {
    if (mode === "tactical") {
      tacDragBtn = e.button;
      tacDownX = e.clientX;
      tacDownY = e.clientY;
      tacLastX = e.clientX;
      tacLastY = e.clientY;
      tacMoved = false;
      if (flyAnim) flyAnim = null;
      return;
    }
    if (mode === "fly" || mode === "street" || mode === "taxi") {
      if (e.button === 0 || e.button === 2) {
        isPointerLooking = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        if (mode === "taxi") taxiLookIdle = 0;
      }
    }
    if (flyAnim) flyAnim = null; // User interaction cancels automated glide
  });
  window.addEventListener("pointerup", (e) => {
    if (mode === "tactical" && tacDragBtn !== -1) {
      const wasRight = tacDragBtn === 2;
      const distMoved = Math.hypot(e.clientX - tacDownX, e.clientY - tacDownY);
      const isTap = !tacMoved && distMoved < 6;
      tacDragBtn = -1;
      tacMoved = false;
      if (wasRight && isTap && e.target === domElement && onTacticalRightClickCb) {
        onTacticalRightClickCb(e.clientX, e.clientY);
      }
    }
    isPointerLooking = false;
  });
  window.addEventListener("pointermove", (e) => {
    if (mode === "tactical" && tacDragBtn !== -1) {
      const dx = e.clientX - tacLastX;
      const dy = e.clientY - tacLastY;
      tacLastX = e.clientX;
      tacLastY = e.clientY;
      if (!tacMoved && Math.hypot(e.clientX - tacDownX, e.clientY - tacDownY) >= 6) {
        tacMoved = true;
      }
      if (!tacMoved || tacticalAtlasSaved) return;
      if (tacDragBtn === 2) {
        tacticalYaw -= dx * 0.0042;
      } else if (tacDragBtn === 1 || (tacDragBtn === 0 && e.altKey)) {
        tacticalYaw -= dx * 0.0034;
        tacticalPitch = THREE.MathUtils.clamp(tacticalPitch + dy * 0.0032, 0.558, 1.396);
      }
      return;
    }
    if (!isPointerLooking) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (mode === "taxi") {
      taxiYawOffset = THREE.MathUtils.clamp(taxiYawOffset - dx * 0.0038, -1.55, 1.55);
      taxiPitchOffset = THREE.MathUtils.clamp(taxiPitchOffset - dy * 0.0032, -0.22, 0.92);
      taxiLookIdle = 0;
      return;
    }
    yaw -= dx * 0.0044;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.0038, -1.42, 1.45);
    tmpEuler.set(pitch, yaw, 0, "YXZ");
    camera.quaternion.setFromEuler(tmpEuler);
  });

  const tmpDir = new THREE.Vector3();
  const offsetVec = new THREE.Vector3();

  /**
   * Street-level start framing helper:
   * Places the 1.75m human-eye camera cleanly on the nearest open Manhattan avenue centerline,
   * looking straight along the avenue canyon (or diagonally up toward a specific landmark),
   * never embedded inside a building or staring straight into a wall.
   */
  function frameStreetLevel(nearX, nearZ, opts = {}) {
    const { lookAtX = null, lookAtZ = null, lookAtHeight = 85 } = opts;
    camera.getWorldDirection(tmpDir);
    const camDirLen = Math.hypot(tmpDir.x, tmpDir.z);
    const prefX = camDirLen > 0.05 ? tmpDir.x / camDirLen : AVE_AXIS_X;
    const prefZ = camDirLen > 0.05 ? tmpDir.z / camDirLen : AVE_AXIS_Z;

    const nearest = findNearestStreetPoint(nearX, nearZ);
    let sx = nearX;
    let sz = nearZ;
    let dirX = AVE_AXIS_X;
    let dirZ = AVE_AXIS_Z;

    if (nearest && nearest.dist <= 750) {
      sx = nearest.x;
      sz = nearest.z;
      dirX = nearest.dirX;
      dirZ = nearest.dirZ;

      if (lookAtX !== null && lookAtZ !== null) {
        // Step neatly along the open avenue so the inspected building is framed at ~75-115m distance
        const curDist = Math.hypot(lookAtX - sx, lookAtZ - sz);
        if (curDist < 68) {
          const slide = 74;
          const pPlusX = sx + dirX * slide;
          const pPlusZ = sz + dirZ * slide;
          const pMinusX = sx - dirX * slide;
          const pMinusZ = sz - dirZ * slide;
          // Pick the avenue side closer to the camera's prior viewing position
          const dPlus = Math.hypot(camera.position.x - pPlusX, camera.position.z - pPlusZ);
          const dMinus = Math.hypot(camera.position.x - pMinusX, camera.position.z - pMinusZ);
          if (dPlus <= dMinus) {
            sx = pPlusX;
            sz = pPlusZ;
          } else {
            sx = pMinusX;
            sz = pMinusZ;
          }
        }
      } else {
        // Never look into a corridor dead-end terminus (e.g., Grand Central or Washington Sq);
        // otherwise align cleanly down the avenue matching the current camera heading.
        if (nearest.atEnd) {
          dirX = -dirX;
          dirZ = -dirZ;
        } else if (!nearest.atStart && dirX * prefX + dirZ * prefZ < 0) {
          dirX = -dirX;
          dirZ = -dirZ;
        }
      }
    } else if (lookAtX !== null && lookAtZ !== null) {
      // Fallback outside core grid: step along open avenue axis away from target
      sx = lookAtX - AVE_AXIS_X * 85;
      sz = lookAtZ - AVE_AXIS_Z * 85;
    } else if (dirX * prefX + dirZ * prefZ < 0) {
      dirX = -dirX;
      dirZ = -dirZ;
    }

    const sidewalkY = Math.max(0.5, sampleTerrain(sx, sz)) + SIDEWALK_ELEV_OFFSET;
    const eyeY = sidewalkY + STREET_EYE_ABOVE_SIDEWALK;
    camera.position.set(sx, eyeY, sz);

    if (lookAtX !== null && lookAtZ !== null) {
      const targetSidewalkY = Math.max(0.5, sampleTerrain(lookAtX, lookAtZ)) + SIDEWALK_ELEV_OFFSET;
      const aimY = targetSidewalkY + THREE.MathUtils.clamp(lookAtHeight * 0.42, 16, 130);
      camera.lookAt(lookAtX, aimY, lookAtZ);
      orbit.target.set(lookAtX, aimY, lookAtZ);
    } else {
      // Look 140m down the open avenue with gentle ~7.5° upward framing to capture road + skyline
      const aimX = sx + dirX * 140;
      const aimZ = sz + dirZ * 140;
      const aimY = eyeY + 18.0;
      camera.lookAt(aimX, aimY, aimZ);
      orbit.target.set(sx + dirX * 80, eyeY + 10.0, sz + dirZ * 80);
    }
    syncAnglesFromCamera();
  }

  function applyTacticalTransform() {
    const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
    const dist = Math.max(92, (tacticalSpan * 0.5) / Math.tan(halfFovRad));
    const horiz = dist * Math.cos(tacticalPitch);
    const vert = dist * Math.sin(tacticalPitch);
    const baseY = Math.max(0.5, sampleTerrain(tacticalFocus.x, tacticalFocus.z)) + SIDEWALK_ELEV_OFFSET;
    tacticalFocus.y = baseY;
    orbit.target.set(tacticalFocus.x, baseY + 1.5, tacticalFocus.z);
    camera.position.set(
      tacticalFocus.x + Math.sin(tacticalYaw) * horiz,
      baseY + 1.5 + vert,
      tacticalFocus.z + Math.cos(tacticalYaw) * horiz
    );
    camera.lookAt(orbit.target);
  }

  function syncFovForMode(nextMode) {
    const targetFov = nextMode === "tactical" ? TACTICAL_FOV : DEFAULT_FOV;
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }

  function setTacticalPose(x, z, opts = {}) {
    mode = "tactical";
    flyAnim = null;
    zoomVelocity = 0;
    orbit.enabled = false;
    tacticalAtlasSaved = null;
    if (Number.isFinite(x)) tacticalFocus.x = x;
    if (Number.isFinite(z)) tacticalFocus.z = z;
    tacticalTarget.copy(tacticalFocus);
    tacticalYaw = Number.isFinite(opts.yaw) ? opts.yaw : TACTICAL_DEFAULT_YAW;
    tacticalPitch = THREE.MathUtils.clamp(
      Number.isFinite(opts.pitch) ? opts.pitch : TACTICAL_DEFAULT_PITCH,
      0.558,
      1.396
    );
    const nextSpan = THREE.MathUtils.clamp(
      Number.isFinite(opts.span) ? opts.span : 148,
      36,
      390
    );
    tacticalSpan = nextSpan;
    tacticalZoom = nextSpan;
    if (opts.atlas) {
      tacticalAtlasSaved = {
        x: tacticalFocus.x,
        z: tacticalFocus.z,
        yaw: tacticalYaw,
        pitch: tacticalPitch,
        span: tacticalSpan,
      };
      tacticalPitch = TACTICAL_ATLAS_PITCH;
      tacticalSpan = TACTICAL_ATLAS_SPAN;
      tacticalZoom = TACTICAL_ATLAS_SPAN;
    }
    syncFovForMode("tactical");
    applyTacticalTransform();
    if (onModeChangeCb) onModeChangeCb(mode);
  }

  function toggleTacticalAtlas() {
    if (mode !== "tactical") {
      setTacticalPose(orbit.target.x, orbit.target.z, { atlas: true });
      return true;
    }
    if (tacticalAtlasSaved) {
      const s = tacticalAtlasSaved;
      tacticalAtlasSaved = null;
      tacticalFocus.set(s.x, tacticalFocus.y, s.z);
      tacticalTarget.copy(tacticalFocus);
      tacticalYaw = s.yaw;
      tacticalPitch = s.pitch;
      tacticalSpan = s.span;
      tacticalZoom = s.span;
      applyTacticalTransform();
      if (onModeChangeCb) onModeChangeCb(mode);
      return false;
    }
    tacticalAtlasSaved = {
      x: tacticalFocus.x,
      z: tacticalFocus.z,
      yaw: tacticalYaw,
      pitch: tacticalPitch,
      span: tacticalSpan,
    };
    tacticalPitch = TACTICAL_ATLAS_PITCH;
    tacticalSpan = TACTICAL_ATLAS_SPAN;
    tacticalZoom = TACTICAL_ATLAS_SPAN;
    applyTacticalTransform();
    if (onModeChangeCb) onModeChangeCb(mode);
    return true;
  }

  function setMode(newMode) {
    const prevMode = mode;
    mode = newMode;
    flyAnim = null;
    zoomVelocity = 0;
    syncFovForMode(mode);
    if (mode !== "tactical") tacticalAtlasSaved = null;
    if (mode === "tactical") {
      orbit.enabled = false;
      if (prevMode !== "tactical") {
        tacticalFocus.set(orbit.target.x, 0, orbit.target.z);
        tacticalTarget.copy(tacticalFocus);
        tacticalPitch = TACTICAL_DEFAULT_PITCH;
        tacticalSpan = THREE.MathUtils.clamp(tacticalSpan, 80, 220);
        tacticalZoom = tacticalSpan;
      }
      applyTacticalTransform();
    } else if (mode === "orbit") {
      orbit.enabled = true;
      camera.getWorldDirection(tmpDir);
      const dist = THREE.MathUtils.clamp(camera.position.y * 1.6, 80, 900);
      orbit.target.copy(camera.position).addScaledVector(tmpDir, dist);
      orbit.target.y = Math.max(
        sampleTerrain(orbit.target.x, orbit.target.z) + SIDEWALK_ELEV_OFFSET,
        orbit.target.y * 0.4
      );
      orbit.update();
    } else if (mode === "fly") {
      orbit.enabled = false;
      syncAnglesFromCamera();
    } else if (mode === "street") {
      orbit.enabled = false;
      streetEyeHeight = STREET_EYE_ABOVE_SIDEWALK;
      frameStreetLevel(orbit.target.x, orbit.target.z);
    } else if (mode === "tour") {
      orbit.enabled = false;
    } else if (mode === "taxi") {
      orbit.enabled = false;
      taxiSnapped = false;
      taxiYawOffset = 0;
      taxiPitchOffset = 0.05;
      taxiLookIdle = 0;
      _taxiInfo.ready = false;
      if (!taxiProvider || typeof taxiProvider.getRideTaxiPose !== "function") {
        frameStreetLevel(orbit.target.x, orbit.target.z);
      }
    }
    if (onModeChangeCb) onModeChangeCb(mode);
  }

  function setTaxiProvider(provider) {
    taxiProvider = provider || null;
  }

  function nextTaxi() {
    if (taxiProvider && typeof taxiProvider.nextRideTaxi === "function") {
      taxiProvider.nextRideTaxi();
    }
    taxiSnapped = false;
    taxiYawOffset = 0;
    taxiPitchOffset = 0.05;
    taxiLookIdle = 0;
  }

  /**
   * Smooth cubic ease-in-out glide to any 1:1 world target
   */
  function flyTo(targetPos, camOffset, duration = 1.45) {
    if (mode === "tour" || mode === "taxi") setMode("orbit");
    zoomVelocity = 0;
    const endTarget = new THREE.Vector3(targetPos[0], targetPos[1], targetPos[2]);
    const endX = endTarget.x + camOffset[0];
    const endZ = endTarget.z + camOffset[2];
    const minEndY = Math.max(
      1.5,
      sampleTerrain(endX, endZ) + SIDEWALK_ELEV_OFFSET + MIN_CLEARANCE_ABOVE_SIDEWALK
    );
    const endPos = new THREE.Vector3(endX, Math.max(minEndY, endTarget.y + camOffset[1]), endZ);
    flyAnim = {
      t: 0,
      duration,
      startPos: camera.position.clone(),
      endPos,
      startTarget: orbit.target.clone(),
      endTarget,
    };
  }

  function jumpToStreetView(x, z, lookAtHeight = 95) {
    mode = "street";
    flyAnim = null;
    zoomVelocity = 0;
    tacticalAtlasSaved = null;
    syncFovForMode("street");
    orbit.enabled = false;
    streetEyeHeight = STREET_EYE_ABOVE_SIDEWALK;
    frameStreetLevel(x, z, { lookAtX: x, lookAtZ: z, lookAtHeight });
    if (onModeChangeCb) onModeChangeCb(mode);
  }

  function setStreetPose(x, z, lookX, lookY, lookZ, eyeAboveSidewalk = STREET_EYE_ABOVE_SIDEWALK) {
    mode = "street";
    flyAnim = null;
    zoomVelocity = 0;
    tacticalAtlasSaved = null;
    syncFovForMode("street");
    orbit.enabled = false;
    streetEyeHeight = Number.isFinite(eyeAboveSidewalk) ? eyeAboveSidewalk : STREET_EYE_ABOVE_SIDEWALK;
    const sidewalkY = Math.max(0.5, sampleTerrain(x, z)) + SIDEWALK_ELEV_OFFSET;
    const eyeY = sidewalkY + streetEyeHeight;
    camera.position.set(x, eyeY, z);
    camera.lookAt(lookX, lookY, lookZ);
    orbit.target.set(lookX, lookY, lookZ);
    syncAnglesFromCamera();
    if (onModeChangeCb) onModeChangeCb(mode);
  }

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const panDelta = new THREE.Vector3();
  const tourPos = new THREE.Vector3();
  const tourTarget = new THREE.Vector3();

  function update(dt) {
    const safeDt = Math.min(dt, 0.08);

    if (flyAnim) {
      flyAnim.t += safeDt / flyAnim.duration;
      const u = Math.min(1, flyAnim.t);
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      camera.position.lerpVectors(flyAnim.startPos, flyAnim.endPos, ease);
      const floorY = Math.max(
        1.5,
        sampleTerrain(camera.position.x, camera.position.z) + SIDEWALK_ELEV_OFFSET + MIN_CLEARANCE_ABOVE_SIDEWALK
      );
      if (camera.position.y < floorY) camera.position.y = floorY;
      orbit.target.lerpVectors(flyAnim.startTarget, flyAnim.endTarget, ease);
      camera.lookAt(orbit.target);
      if (u >= 1) {
        flyAnim = null;
        if (mode !== "orbit") syncAnglesFromCamera();
      }
      return;
    }

    if (mode === "tactical") {
      if (!tacticalAtlasSaved) {
        const fast = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1.8 : 1.0;
        let dx = 0;
        let dz = 0;
        if (keys.has("KeyD") || keys.has("ArrowRight")) dx += 1;
        if (keys.has("KeyA") || keys.has("ArrowLeft")) dx -= 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) dz += 1;
        if (keys.has("KeyW") || keys.has("ArrowUp")) dz -= 1;
        if (dx !== 0 || dz !== 0) {
          const inv = 1.0 / Math.hypot(dx, dz);
          dx *= inv;
          dz *= inv;
          const speed = Math.max(28, tacticalSpan * 0.55) * fast * safeDt;
          const cy = Math.cos(tacticalYaw);
          const sy = Math.sin(tacticalYaw);
          tacticalTarget.x = THREE.MathUtils.clamp(tacticalTarget.x + (dx * cy + dz * sy) * speed, -2400, 2600);
          tacticalTarget.z = THREE.MathUtils.clamp(tacticalTarget.z + (-dx * sy + dz * cy) * speed, -7500, 4800);
        }
        if (keys.has("KeyE")) tacticalYaw += 0.85 * fast * safeDt;
        if (keys.has("KeyQ")) tacticalYaw -= 0.85 * fast * safeDt;
        const blend = 1.0 - Math.exp(-safeDt * 12.0);
        tacticalFocus.x = THREE.MathUtils.lerp(tacticalFocus.x, tacticalTarget.x, blend);
        tacticalFocus.z = THREE.MathUtils.lerp(tacticalFocus.z, tacticalTarget.z, blend);
        tacticalSpan = THREE.MathUtils.lerp(tacticalSpan, tacticalZoom, blend);
      }
      applyTacticalTransform();
      return;
    }

    if (mode === "orbit") {
      // Smooth exponential wheel zoom with gentle altitude-aware precision
      if (Math.abs(zoomVelocity) > 1e-5) {
        offsetVec.copy(camera.position).sub(orbit.target);
        const curDist = Math.max(orbit.minDistance, offsetVec.length());
        const zoomScale = THREE.MathUtils.clamp(0.74 + Math.log10(curDist) * 0.14, 0.78, 1.22);
        const step = zoomVelocity * zoomScale * Math.min(1, safeDt * 13.0);
        zoomVelocity *= Math.exp(-safeDt * 11.5);
        const nextDist = THREE.MathUtils.clamp(curDist * Math.exp(step), orbit.minDistance, orbit.maxDistance);
        offsetVec.setLength(nextDist);
        camera.position.copy(orbit.target).add(offsetVec);
      } else {
        zoomVelocity = 0;
      }

      // Dynamically adjust pan responsiveness to camera height (silky at 20m AND 3000m!)
      const dist = camera.position.distanceTo(orbit.target);
      orbit.panSpeed = THREE.MathUtils.clamp(dist * 0.00115, 0.42, 2.15);
      orbit.update();

      // Clean ground clearance: keep orbit target and camera safely above raised +0.44m sidewalks & water
      const targetFloor = Math.max(0.5, sampleTerrain(orbit.target.x, orbit.target.z) + SIDEWALK_ELEV_OFFSET);
      if (orbit.target.y < targetFloor) orbit.target.y = targetFloor;
      const floorY = Math.max(
        1.5,
        sampleTerrain(camera.position.x, camera.position.z) + SIDEWALK_ELEV_OFFSET + MIN_CLEARANCE_ABOVE_SIDEWALK
      );
      if (camera.position.y < floorY) camera.position.y = floorY;

      // Keep WASD working smoothly even in orbit mode as gentle map panning!
      if (keys.size > 0) {
        camera.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() > 1e-6) fwd.normalize();
        right.crossVectors(fwd, up).normalize();
        const panStep = Math.max(42, dist * 0.62) * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 2.5 : 1.0) * safeDt;
        panDelta.set(0, 0, 0);
        if (keys.has("KeyW") || keys.has("ArrowUp")) panDelta.addScaledVector(fwd, panStep);
        if (keys.has("KeyS") || keys.has("ArrowDown")) panDelta.addScaledVector(fwd, -panStep);
        if (keys.has("KeyD") || keys.has("ArrowRight")) panDelta.addScaledVector(right, panStep);
        if (keys.has("KeyA") || keys.has("ArrowLeft")) panDelta.addScaledVector(right, -panStep);
        if (panDelta.lengthSq() > 0) {
          camera.position.add(panDelta);
          orbit.target.add(panDelta);
        }
      }
    } else if (mode === "fly") {
      camera.getWorldDirection(fwd);
      right.crossVectors(fwd, up).normalize();
      const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 3.5 : 1.0;
      const speed = THREE.MathUtils.clamp(camera.position.y * 0.7 + 45, 55, 680) * boost * safeDt;
      if (keys.has("KeyW") || keys.has("ArrowUp")) camera.position.addScaledVector(fwd, speed);
      if (keys.has("KeyS") || keys.has("ArrowDown")) camera.position.addScaledVector(fwd, -speed);
      if (keys.has("KeyD") || keys.has("ArrowRight")) camera.position.addScaledVector(right, speed);
      if (keys.has("KeyA") || keys.has("ArrowLeft")) camera.position.addScaledVector(right, -speed);
      if (keys.has("KeyE") || keys.has("Space")) camera.position.y += speed * 0.75;
      if (keys.has("KeyQ") || keys.has("ControlLeft")) camera.position.y -= speed * 0.75;

      const floorY = Math.max(
        1.5,
        sampleTerrain(camera.position.x, camera.position.z) + SIDEWALK_ELEV_OFFSET + MIN_CLEARANCE_ABOVE_SIDEWALK
      );
      if (camera.position.y < floorY) camera.position.y = floorY;
      orbit.target.copy(camera.position).addScaledVector(fwd, 180);
    } else if (mode === "street") {
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) fwd.normalize();
      right.crossVectors(fwd, up).normalize();
      const speed = (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 28.0 : 8.5) * safeDt; // 1:1 brisk walk / jog speed in m/s!
      if (keys.has("KeyW") || keys.has("ArrowUp")) camera.position.addScaledVector(fwd, speed);
      if (keys.has("KeyS") || keys.has("ArrowDown")) camera.position.addScaledVector(fwd, -speed);
      if (keys.has("KeyD") || keys.has("ArrowRight")) camera.position.addScaledVector(right, speed);
      if (keys.has("KeyA") || keys.has("ArrowLeft")) camera.position.addScaledVector(right, -speed);

      const sidewalkY = Math.max(0.5, sampleTerrain(camera.position.x, camera.position.z)) + SIDEWALK_ELEV_OFFSET;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, sidewalkY + streetEyeHeight, 0.25);
      orbit.target.copy(camera.position).addScaledVector(fwd, 80);
    } else if (mode === "tour") {
      tourTime += safeDt * 0.085;
      // Sweeping helicopter tour path weaving from Lower Manhattan -> Brooklyn Bridge -> Midtown -> Central Park
      const centerZ = 600 - Math.sin(tourTime * 0.5) * 3800;
      const centerX = -400 + Math.cos(tourTime * 0.5) * 850;
      const rad = 1150 + Math.sin(tourTime * 1.1) * 280;
      const camX = centerX + Math.cos(tourTime) * rad;
      const camZ = centerZ + Math.sin(tourTime) * rad;
      const camY = Math.max(sampleTerrain(camX, camZ) + 45, 360 + Math.sin(tourTime * 1.7) * 140);
      tourPos.set(camX, camY, camZ);
      tourTarget.set(centerX * 0.7, 130, centerZ);
      camera.position.lerp(tourPos, 0.04);
      orbit.target.lerp(tourTarget, 0.05);
      camera.lookAt(orbit.target);
    } else if (mode === "taxi") {
      if (taxiProvider && typeof taxiProvider.getRideTaxiPose === "function") {
        _taxiRawPos.set(NaN, NaN, NaN);
        _taxiRawLook.set(NaN, NaN, NaN);
        const ok = taxiProvider.getRideTaxiPose(_taxiRawPos, _taxiRawLook, _taxiInfo);
        if (ok !== false && Number.isFinite(_taxiRawPos.x) && Number.isFinite(_taxiRawLook.x)) {
          _taxiInfo.ready = true;
          if (!taxiSnapped || _taxiRawPos.distanceToSquared(_taxiSmoothedPos) > 1600) {
            _taxiSmoothedPos.copy(_taxiRawPos);
            _taxiSmoothedLook.copy(_taxiRawLook);
            taxiSnapped = true;
          } else {
            const posAlpha = 1.0 - Math.exp(-safeDt * 22.0);
            const lookAlpha = 1.0 - Math.exp(-safeDt * 14.0);
            _taxiSmoothedPos.lerp(_taxiRawPos, posAlpha);
            _taxiSmoothedLook.lerp(_taxiRawLook, lookAlpha);
          }
          const floorY = Math.max(
            ROADBED_ELEV_OFFSET + TAXI_MIN_CLEARANCE_ABOVE_ROAD,
            sampleTerrain(_taxiSmoothedPos.x, _taxiSmoothedPos.z) +
              ROADBED_ELEV_OFFSET +
              TAXI_MIN_CLEARANCE_ABOVE_ROAD
          );
          if (_taxiSmoothedPos.y < floorY) _taxiSmoothedPos.y = floorY;

          if (!isPointerLooking) {
            taxiLookIdle += safeDt;
            if (taxiLookIdle > 2.4) {
              const recenter = 1.0 - Math.exp(-safeDt * 1.4);
              taxiYawOffset = THREE.MathUtils.lerp(taxiYawOffset, 0, recenter);
              taxiPitchOffset = THREE.MathUtils.lerp(taxiPitchOffset, 0.05, recenter);
            }
          }

          _taxiLookDir.copy(_taxiSmoothedLook).sub(_taxiSmoothedPos);
          const horiz = Math.hypot(_taxiLookDir.x, _taxiLookDir.z);
          if (horiz > 1e-4) {
            const baseYaw = Math.atan2(_taxiLookDir.x, _taxiLookDir.z);
            const basePitch = Math.atan2(_taxiLookDir.y, horiz);
            const finalYaw = baseYaw + taxiYawOffset;
            const finalPitch = THREE.MathUtils.clamp(basePitch + taxiPitchOffset, -0.22, 0.98);
            const cosP = Math.cos(finalPitch);
            _taxiOffsetDir.set(
              Math.sin(finalYaw) * cosP,
              Math.sin(finalPitch),
              Math.cos(finalYaw) * cosP
            );
            camera.position.copy(_taxiSmoothedPos);
            orbit.target.copy(_taxiSmoothedPos).addScaledVector(_taxiOffsetDir, 45.0);
            camera.lookAt(orbit.target);
          }
        }
      }
    }
  }

  return {
    orbit,
    setMode,
    getMode: () => mode,
    onModeChange: (cb) => { onModeChangeCb = cb; },
    setTacticalPose,
    toggleTacticalAtlas,
    isTacticalAtlas: () => Boolean(tacticalAtlasSaved),
    getTacticalFocus: () => ({
      x: tacticalFocus.x,
      y: tacticalFocus.y,
      z: tacticalFocus.z,
      yaw: tacticalYaw,
      pitch: tacticalPitch,
      span: tacticalSpan,
    }),
    setOnTacticalRightClick: (cb) => { onTacticalRightClickCb = typeof cb === "function" ? cb : null; },
    setTaxiProvider,
    nextTaxi,
    getTaxiInfo: () => _taxiInfo,
    flyTo,
    jumpToStreetView,
    setStreetPose,
    frameStreetLevel,
    update,
  };
}
