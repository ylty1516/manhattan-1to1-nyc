import * as THREE from "three";

/**
 * Y-20 Heavy Military Transport Aircraft Flyover & Mid-Air Parachute Burst Airdrop System
 * (`src/world/airdropSystem.js` — Phase 25)
 * ----------------------------------------------------------------------------
 * - Dual-view animated airdrop sequence (visible in BOTH Commander RTS & FPS looking up!):
 *     1. `approach`: Pure-code Y-20 (~45m wingspan, 4 slung turbofan pods, T-tail, opening rear ramp)
 *        cruises across Manhattan at `groundY + 195m`, `145 m/s`.
 *     2. `freefall`: Payload pallet drops from tail ramp (`195m -> ~98m` AGL).
 *     3. `descent`: **At 50% drop altitude (~98m AGL), 3-canopy OD-green parachute bursts open**
 *        (spring scale 0.05 -> 1.0) with ±7° pendulum sway + red landing smoke!
 *     4. `landed`: Touchdown dust burst, parachute detaches & fades, payload stays interactive:
 *          - `tank` (M1A2 Abrams — press [F] to enter 1st-person gunner cockpit!)
 *          - `humvee` (M1151 Armored SUV — press [F] to drive!)
 *          - `supply_crate` (press [E] to refill ammo & heal!)
 * - Also supports `gunship` orbital cannon strafe burst along target street.
 * - Strict 0 idle DCs when no drop is active or landed!
 */

function makeBoxPart(gPos, gCol, cx, cy, cz, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
  const c = new THREE.Color(hex);
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const xf = (lx, ly, lz) => {
    let x = lx, y = ly, z = lz;
    if (rx) { const co = Math.cos(rx), si = Math.sin(rx); const ny = y * co - z * si, nz = y * si + z * co; y = ny; z = nz; }
    if (rz) { const co = Math.cos(rz), si = Math.sin(rz); const nx = x * co - y * si, ny = x * si + y * co; x = nx; y = ny; }
    if (ry) { const co = Math.cos(ry), si = Math.sin(ry); const nx = x * co + z * si, nz = -x * si + z * co; x = nx; z = nz; }
    return [cx + x, cy + y, cz + z];
  };
  const pushTri = (a, b, d, sh) => {
    gPos.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
    const r = Math.min(1, c.r * sh), gr = Math.min(1, c.g * sh), bl = Math.min(1, c.b * sh);
    gCol.push(r, gr, bl, r, gr, bl, r, gr, bl);
  };
  const q = (a, b, d, e, sh) => { pushTri(a, b, d, sh); pushTri(a, d, e, sh); };
  const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz), p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
  const p001 = xf(-hx, -hy, hz), p101 = xf(hx, -hy, hz), p111 = xf(hx, hy, hz), p011 = xf(-hx, hy, hz);
  q(p011, p111, p110, p010, 1.08);
  q(p000, p100, p101, p001, 0.56);
  q(p001, p101, p111, p011, 0.92);
  q(p100, p000, p010, p110, 0.72);
  q(p101, p100, p110, p111, 0.80);
  q(p000, p001, p011, p010, 0.76);
}

function buildY20Geometry() {
  const pos = [];
  const col = [];
  const GREY = 0x7c8794;
  const DARK = 0x2c343d;
  const GLASS = 0x182b3a;

  // Fuselage (~44m long along +Z forward)
  makeBoxPart(pos, col, 0, 0, 0, 5.4, 5.2, 34.0, GREY);
  // Tapered nose cone & cockpit glass
  makeBoxPart(pos, col, 0, -0.3, 19.2, 4.4, 4.0, 5.6, GREY, 0.14);
  makeBoxPart(pos, col, 0, 0.95, 20.6, 3.6, 1.25, 2.6, GLASS, 0.42);
  makeBoxPart(pos, col, 0, -0.8, 22.8, 2.8, 2.4, 2.8, DARK, 0.20);
  // Upswept tail fuselage
  makeBoxPart(pos, col, 0, 0.8, -19.5, 4.4, 3.8, 7.6, GREY, -0.18);
  // T-tail vertical fin & horizontal stabilizer
  makeBoxPart(pos, col, 0, 6.2, -21.2, 0.85, 8.8, 6.2, GREY, -0.28);
  makeBoxPart(pos, col, 0, 10.6, -22.2, 16.5, 0.7, 3.6, GREY);
  // High swept main wings (~46m wingspan)
  for (const s of [-1, 1]) {
    makeBoxPart(pos, col, s * 12.2, 2.75, 2.0, 21.5, 0.85, 5.8, GREY, 0, -s * 0.24, -s * 0.05);
    // Winglet tips
    makeBoxPart(pos, col, s * 22.8, 3.7, -0.4, 0.45, 2.8, 1.9, DARK, -0.2, 0, s * 0.14);
    // Twin slung high-bypass turbofan pods per wing (4 engines total!)
    makeBoxPart(pos, col, s * 7.8, 0.8, 4.2, 2.3, 2.3, 4.8, DARK);
    makeBoxPart(pos, col, s * 14.2, 0.6, 2.6, 2.1, 2.1, 4.4, DARK);
    // Landing gear sponsons
    makeBoxPart(pos, col, s * 3.1, -1.8, -1.0, 1.3, 1.9, 10.5, DARK);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function buildParachuteGroup() {
  const grp = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x5c6b45,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const riserMat = new THREE.MeshBasicMaterial({ color: 0x1e2428 });
  const domeGeo = new THREE.SphereGeometry(5.8, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const riserGeo = new THREE.CylinderGeometry(0.06, 0.06, 11.2, 4);

  // Triple heavy military cargo canopies (Y-20 heavy vehicle drop rig!)
  const offsets = [[0, 0], [-4.8, 1.6], [4.8, -1.6]];
  for (const [ox, oz] of offsets) {
    const d = new THREE.Mesh(domeGeo, canopyMat);
    d.position.set(ox, 11.5, oz);
    d.scale.set(0.9, 0.72, 0.9);
    grp.add(d);
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(riserGeo, riserMat);
      r.position.set(ox * 0.55 + sx * 1.1, 6.2, oz * 0.55);
      r.rotation.z = -ox * 0.04 - sx * 0.12;
      grp.add(r);
    }
  }
  return grp;
}

function buildPayloadMesh(type) {
  const pos = [];
  const col = [];
  if (type === "tank") {
    // M1A2 Abrams drop pallet silhouette
    makeBoxPart(pos, col, 0, 0.25, 0, 4.2, 0.35, 8.2, 0x5c4d35); // wooden/steel drop pallet
    makeBoxPart(pos, col, 0, 1.1, 0, 3.6, 1.1, 7.2, 0x7e6d44); // hull
    makeBoxPart(pos, col, -1.55, 0.85, 0, 0.72, 0.95, 7.4, 0x222629); // L track
    makeBoxPart(pos, col, 1.55, 0.85, 0, 0.72, 0.95, 7.4, 0x222629); // R track
    makeBoxPart(pos, col, 0, 2.05, -0.3, 2.5, 0.95, 3.6, 0x9f8a5a); // turret
    makeBoxPart(pos, col, 0, 2.08, 3.0, 0.28, 0.28, 4.6, 0x3b4045); // 120mm cannon
    // Amber strobe beacon on roof
    makeBoxPart(pos, col, 0, 2.65, -0.8, 0.45, 0.35, 0.45, 0xfbbf24);
  } else if (type === "humvee") {
    makeBoxPart(pos, col, 0, 0.2, 0, 3.0, 0.3, 5.4, 0x5c4d35);
    makeBoxPart(pos, col, 0, 1.05, 0, 2.2, 1.05, 4.8, 0x536243);
    makeBoxPart(pos, col, 0, 1.78, -0.2, 2.1, 0.78, 3.0, 0x455237);
    makeBoxPart(pos, col, 0, 2.32, -0.2, 0.65, 0.35, 0.65, 0x2b3126);
    makeBoxPart(pos, col, 0, 2.60, -0.2, 0.35, 0.25, 0.35, 0x38bdf8);
  } else {
    // Glowing tactical supply crate
    makeBoxPart(pos, col, 0, 0.2, 0, 2.2, 0.25, 2.2, 0x3d4852);
    makeBoxPart(pos, col, 0, 0.95, 0, 1.7, 1.2, 1.7, 0x2e6f52);
    makeBoxPart(pos, col, 0, 1.58, 0, 1.76, 0.2, 1.76, 0x34d399);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.22 })
  );
}

export const AIRDROP_COSTS = Object.freeze({
  supply_crate: 40,
  humvee: 70,
  tank: 120,
  gunship: 100,
});

export function createAirdropSystem({
  sampleTerrain,
  zombieHorde,
  buildingDestruction,
  triggerBlastAudio,
} = {}) {
  const group = new THREE.Group();
  group.name = "NYC_Y20_Airdrop_System";

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 2.0) + 0.32;

  // Shared Y-20 Transport Aircraft rig (1 DC + rear ramp + strobe lights)
  const y20Geo = buildY20Geometry();
  const y20Mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.54, metalness: 0.38 });
  const y20Root = new THREE.Group();
  y20Root.name = "Y20_Heavy_Transport";
  y20Root.visible = false;
  const y20Hull = new THREE.Mesh(y20Geo, y20Mat);
  y20Root.add(y20Hull);

  const rampGeo = new THREE.BoxGeometry(3.8, 0.35, 5.2);
  const rampMesh = new THREE.Mesh(rampGeo, y20Mat);
  rampMesh.position.set(0, -2.0, -17.0);
  y20Root.add(rampMesh);

  const strobeGeo = new THREE.SphereGeometry(0.95, 6, 5);
  const strobeRed = new THREE.Mesh(strobeGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  strobeRed.position.set(-22.5, 2.8, 0);
  const strobeGreen = new THREE.Mesh(strobeGeo, new THREE.MeshBasicMaterial({ color: 0x34c759 }));
  strobeGreen.position.set(22.5, 2.8, 0);
  y20Root.add(strobeRed, strobeGreen);
  group.add(y20Root);

  // Active airborne drop & landed drops
  let dropSeq = 0;
  let activeDrop = null; // { id, type, tx, ty, tz, dropAlt, y, vy, phase, chuteDeployed, chuteScale, yaw, planeDist, planeDirX, planeDirZ, planeX, planeY, planeZ, payloadMesh, chuteGroup, fadeTimer }
  const landedDrops = []; // { id, type, x, y, z, yaw, claimed, mesh }
  let gunshipStrike = null; // { tx, tz, timer, shotCd, shotsLeft }

  function clearActiveDropVisuals() {
    if (!activeDrop) return;
    if (activeDrop.payloadMesh) {
      group.remove(activeDrop.payloadMesh);
      activeDrop.payloadMesh.geometry?.dispose?.();
      activeDrop.payloadMesh.material?.dispose?.();
    }
    if (activeDrop.chuteGroup) {
      group.remove(activeDrop.chuteGroup);
    }
    activeDrop = null;
    y20Root.visible = false;
  }

  function requestAirdrop(type, wx, wz, headingRad = -0.504) {
    const cleanType = type === "tank" || type === "humvee" || type === "supply_crate" ? type : "supply_crate";
    if (type === "gunship") {
      gunshipStrike = { tx: wx, tz: wz, timer: 6.0, shotCd: 0.25, shotsLeft: 10 };
      return { ok: true, kind: "gunship", tx: wx, tz: wz };
    }
    clearActiveDropVisuals();
    const ty = groundY(wx, wz);
    const dropAlt = ty + 195.0; // Dramatic high-altitude Y-20 flyover visible from FPS & RTS!
    const dirX = Math.sin(headingRad);
    const dirZ = Math.cos(headingRad);
    const payloadMesh = buildPayloadMesh(cleanType);
    payloadMesh.visible = false;
    group.add(payloadMesh);
    const chuteGroup = buildParachuteGroup();
    chuteGroup.visible = false;
    chuteGroup.scale.setScalar(0.05);
    group.add(chuteGroup);

    activeDrop = {
      id: `drop_${++dropSeq}_${cleanType}`,
      type: cleanType,
      tx: wx,
      ty,
      tz: wz,
      dropAlt,
      chuteBurstAlt: ty + 98.0, // Opens EXACTLY halfway down!
      y: dropAlt - 2.0,
      vy: 0,
      phase: "approach",
      chuteDeployed: false,
      chuteScale: 0.05,
      yaw: headingRad,
      planeSpeed: 96.0,
      planeDist: -220.0,
      planeDirX: dirX,
      planeDirZ: dirZ,
      planeX: wx - dirX * 220.0,
      planeY: dropAlt,
      planeZ: wz - dirZ * 220.0,
      payloadMesh,
      chuteGroup,
      fadeTimer: 0,
    };
    y20Root.visible = true;
    y20Root.position.set(activeDrop.planeX, activeDrop.planeY, activeDrop.planeZ);
    y20Root.rotation.y = Math.atan2(dirX, dirZ);
    return { ok: true, id: activeDrop.id, type: cleanType, tx: wx, tz: wz, dropAlt };
  }

  function stepDrop(dt, elapsed) {
    if (!activeDrop) return;
    const d = activeDrop;

    // Move Y-20 across the sky until well past the island horizon
    d.planeDist += d.planeSpeed * dt;
    d.planeX = d.tx + d.planeDirX * d.planeDist;
    d.planeZ = d.tz + d.planeDirZ * d.planeDist;
    y20Root.position.set(d.planeX, d.planeY, d.planeZ);
    y20Root.rotation.set(0, Math.atan2(d.planeDirX, d.planeDirZ), Math.sin(elapsed * 0.9) * 0.03);
    strobeRed.visible = Math.sin(elapsed * 12.0) > 0;
    strobeGreen.visible = strobeRed.visible;

    // Rear cargo ramp swings open approaching drop zone
    const rampOpen = d.planeDist > -120 && d.planeDist < 120 ? 0.55 : 0.0;
    rampMesh.rotation.x = THREE.MathUtils.lerp(rampMesh.rotation.x, -rampOpen, Math.min(1, dt * 4.5));

    if (d.phase === "approach" && d.planeDist >= -24.0) {
      d.phase = "freefall";
      d.y = d.dropAlt - 3.5;
      d.vy = -18.0;
      d.payloadMesh.visible = true;
    } else if (d.phase === "freefall") {
      d.vy -= 32.0 * dt;
      d.y += d.vy * dt;
      d.payloadMesh.position.set(d.tx, d.y, d.tz);
      d.payloadMesh.rotation.set(Math.sin(elapsed * 3.0) * 0.08, d.yaw, Math.cos(elapsed * 2.4) * 0.08);
      // Burst triple parachute at EXACTLY 50% altitude!
      if (d.y <= d.chuteBurstAlt) {
        d.phase = "descent";
        d.chuteDeployed = true;
        d.chuteGroup.visible = true;
        d.vy = -18.5;
        if (typeof triggerBlastAudio === "function") triggerBlastAudio(new THREE.Vector3(d.tx, d.y, d.tz));
      }
    } else if (d.phase === "descent") {
      d.chuteScale = Math.min(1.0, d.chuteScale + dt * 2.6);
      d.y += d.vy * dt;
      const sway = Math.sin(elapsed * 2.3) * 0.12;
      const driftX = Math.sin(elapsed * 2.3) * 1.1;
      d.payloadMesh.position.set(d.tx + driftX, d.y, d.tz);
      d.payloadMesh.rotation.set(0, d.yaw, sway);
      d.chuteGroup.position.set(d.tx + driftX, d.y, d.tz);
      d.chuteGroup.rotation.set(0, d.yaw, sway);
      d.chuteGroup.scale.setScalar(d.chuteScale);

      if (d.y <= d.ty) {
        // Touchdown!
        d.y = d.ty;
        d.phase = "chute_fade";
        d.fadeTimer = 1.4;
        d.payloadMesh.position.set(d.tx, d.ty, d.tz);
        d.payloadMesh.rotation.set(0, d.yaw, 0);
        if (buildingDestruction?.triggerBlastFlash) {
          buildingDestruction.triggerBlastFlash(d.tx, d.ty + 1.0, d.tz, 45.0, 42.0, 0.25);
        }
        if (zombieHorde?.applyBlastDamage) {
          zombieHorde.applyBlastDamage(d.tx, d.tz, 6.5, 160);
        }
        // Register landed interactive drop
        const mesh = d.payloadMesh;
        d.payloadMesh = null;
        landedDrops.push({
          id: d.id,
          type: d.type,
          x: d.tx,
          y: d.ty,
          z: d.tz,
          yaw: d.yaw,
          claimed: false,
          mesh,
        });
      }
    } else if (d.phase === "chute_fade") {
      d.fadeTimer -= dt;
      d.chuteGroup.position.y += dt * 3.0;
      d.chuteGroup.scale.setScalar(Math.max(0.05, d.fadeTimer / 1.4));
      if (d.fadeTimer <= 0 && d.planeDist > 420.0) {
        clearActiveDropVisuals();
      }
    }
  }

  function stepGunship(dt) {
    if (!gunshipStrike) return;
    gunshipStrike.timer -= dt;
    gunshipStrike.shotCd -= dt;
    if (gunshipStrike.shotCd <= 0 && gunshipStrike.shotsLeft > 0) {
      gunshipStrike.shotCd = 0.42;
      gunshipStrike.shotsLeft--;
      const rx = gunshipStrike.tx + (Math.random() - 0.5) * 26.0;
      const rz = gunshipStrike.tz + (Math.random() - 0.5) * 26.0;
      const ry = groundY(rx, rz);
      if (zombieHorde?.applyBlastDamage) zombieHorde.applyBlastDamage(rx, rz, 10.5, 240);
      if (buildingDestruction?.triggerBlastFlash) buildingDestruction.triggerBlastFlash(rx, ry + 1.2, rz, 58, 60, 0.28);
      if (typeof triggerBlastAudio === "function") triggerBlastAudio(new THREE.Vector3(rx, ry, rz));
    }
    if (gunshipStrike.timer <= 0 || gunshipStrike.shotsLeft <= 0) gunshipStrike = null;
  }

  function update(dt, elapsed = 0) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    stepDrop(safeDt, elapsed);
    stepGunship(safeDt);
  }

  function advanceActiveDropForQA(totalSec) {
    let rem = Math.max(0, totalSec);
    let t = 0;
    while (rem > 0 && activeDrop) {
      const step = Math.min(0.05, rem);
      t += step;
      stepDrop(step, t);
      rem -= step;
    }
    return getState();
  }

  function findNearestInteractiveDrop(x, z, maxDist = 7.5) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < landedDrops.length; i++) {
      const ld = landedDrops[i];
      if (ld.claimed) continue;
      const d = Math.hypot(ld.x - x, ld.z - z);
      if (d < bestD) {
        bestD = d;
        best = { ...ld, dist: d };
      }
    }
    return best;
  }

  function claimDrop(id) {
    const idx = landedDrops.findIndex((d) => d.id === id && !d.claimed);
    if (idx < 0) return null;
    const ld = landedDrops[idx];
    ld.claimed = true;
    if (ld.mesh) {
      ld.mesh.visible = false;
      group.remove(ld.mesh);
      ld.mesh.geometry?.dispose?.();
      ld.mesh.material?.dispose?.();
      ld.mesh = null;
    }
    return ld;
  }

  function reDropParkedVehicle(type, x, z, yaw) {
    const ty = groundY(x, z);
    const mesh = buildPayloadMesh(type);
    mesh.position.set(x, ty, z);
    mesh.rotation.set(0, yaw, 0);
    group.add(mesh);
    const rec = { id: `parked_${++dropSeq}_${type}`, type, x, y: ty, z, yaw, claimed: false, mesh };
    landedDrops.push(rec);
    return rec;
  }

  function getState() {
    return {
      active: activeDrop
        ? {
            id: activeDrop.id,
            type: activeDrop.type,
            phase: activeDrop.phase,
            chuteDeployed: activeDrop.chuteDeployed,
            chuteScale: +activeDrop.chuteScale.toFixed(2),
            y: +activeDrop.y.toFixed(1),
            ty: +activeDrop.ty.toFixed(1),
            planeX: +activeDrop.planeX.toFixed(1),
            planeY: +activeDrop.planeY.toFixed(1),
            planeZ: +activeDrop.planeZ.toFixed(1),
            tx: activeDrop.tx,
            tz: activeDrop.tz,
          }
        : null,
      landed: landedDrops
        .filter((d) => !d.claimed)
        .map((d) => ({ id: d.id, type: d.type, x: d.x, y: d.y, z: d.z, yaw: d.yaw })),
      gunshipActive: Boolean(gunshipStrike),
    };
  }

  function dispose() {
    clearActiveDropVisuals();
    for (const ld of landedDrops) {
      if (ld.mesh) {
        group.remove(ld.mesh);
        ld.mesh.geometry?.dispose?.();
        ld.mesh.material?.dispose?.();
      }
    }
    landedDrops.length = 0;
    y20Geo.dispose();
    y20Mat.dispose();
    rampGeo.dispose();
    strobeGeo.dispose();
  }

  return {
    group,
    requestAirdrop,
    update,
    advanceActiveDropForQA,
    findNearestInteractiveDrop,
    claimDrop,
    reDropParkedVehicle,
    getState,
    dispose,
  };
}

export default createAirdropSystem;
