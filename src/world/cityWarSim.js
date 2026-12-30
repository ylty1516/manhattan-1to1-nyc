import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

/**
 * City-Wide Live Maneuver Warfare Simulation (`src/world/cityWarSim.js`)
 * ----------------------------------------------------------------------------
 * - Maintains persistent macro warfare state across ALL 5 Manhattan sectors simultaneously
 *   (aidBuilt, evacOpened, rescued, barricades, mines, zombiePressure).
 * - Steps 8 live roaming horde columns along real Manhattan avenues + 4 allied supply convoys
 *   patrolling between sector hubs (`< 0.15ms` CPU, strictly `2` instanced 3D marker DCs!).
 * - When a horde column reaches the active sector, injects a flanking mini-wave (+6 zombies)
 *   straight into `zombieHorde` from the column's approach bearing!
 */

function toXZ(lat, lon) {
  const p = latLonToLocal(lat, lon);
  return { x: p.x, z: p.z };
}

// Real Manhattan north-south & cross-town avenue corridors (ENU via latLonToLocal)
const HORDE_AVENUES = [
  // 1. West Side / 10th-11th Ave corridor (Harlem -> Midtown -> Chelsea -> FiDi)
  [toXZ(40.822, -73.956), toXZ(40.785, -73.980), toXZ(40.758, -73.997), toXZ(40.722, -74.008), toXZ(40.708, -74.012)],
  // 2. Broadway corridor (125th -> Times Sq -> SoHo -> FiDi)
  [toXZ(40.8195, -73.959), toXZ(40.790, -73.972), toXZ(40.758, -73.9855), toXZ(40.7218, -73.9998), toXZ(40.7125, -74.0049)],
  // 3. 5th Avenue spine (Harlem -> Central Pk E -> Midtown Hospital -> Wash Sq)
  [toXZ(40.809, -73.944), toXZ(40.780, -73.963), toXZ(40.7535, -73.9809), toXZ(40.731, -73.997)],
  // 4. Lexington / Park Ave East (East Harlem -> Grand Central -> Lower East)
  [toXZ(40.805, -73.939), toXZ(40.768, -73.964), toXZ(40.752, -73.977), toXZ(40.719, -73.988)],
  // 5. FDR East River flank (116th -> 42nd -> Brooklyn Bridgehead)
  [toXZ(40.796, -73.931), toXZ(40.752, -73.964), toXZ(40.728, -73.974), toXZ(40.711, -73.998)],
  // 6. 42nd St Crosstown assault (Hudson -> Times Sq -> Midtown Hospital -> East River)
  [toXZ(40.761, -74.000), toXZ(40.7565, -73.9865), toXZ(40.7535, -73.9809), toXZ(40.749, -73.968)],
  // 7. Canal / Broome Crosstown (West St -> SoHo -> Bridgehead)
  [toXZ(40.726, -74.010), toXZ(40.7218, -73.9998), toXZ(40.716, -73.991), toXZ(40.7125, -74.0049)],
  // 8. 125th St Harlem Crosstown
  [toXZ(40.820, -73.959), toXZ(40.812, -73.947), toXZ(40.805, -73.935), toXZ(40.8195, -73.959)],
];

const CONVOY_ROUTES = [
  // FiDi <-> SoHo
  [toXZ(40.7125, -74.0049), toXZ(40.717, -74.002), toXZ(40.7218, -73.9998)],
  // SoHo <-> Midtown Hospital
  [toXZ(40.7218, -73.9998), toXZ(40.737, -73.990), toXZ(40.7535, -73.9809)],
  // Midtown Hospital <-> Times Square
  [toXZ(40.7535, -73.9809), toXZ(40.756, -73.9835), toXZ(40.758, -73.9855)],
  // Times Square <-> Harlem Viaduct
  [toXZ(40.758, -73.9855), toXZ(40.785, -73.972), toXZ(40.8195, -73.959)],
];

const HORDE_TARGET_SECTOR = [
  "soho_broadway",
  "times_square",
  "midtown_hospital",
  "midtown_hospital",
  "fidi_bridge",
  "midtown_hospital",
  "soho_broadway",
  "harlem_viaduct",
];

function createChevronGeo(scale = 1.0) {
  const g = new THREE.ConeGeometry(4.2 * scale, 11.5 * scale, 4);
  g.rotateX(Math.PI * 0.5);
  return g;
}

export function createCityWarSim({ sectors = [], sampleTerrain } = {}) {
  const group = new THREE.Group();
  group.name = "Manhattan_CityWar_LiveSim";

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 2.0) + 18.0;

  // Strictly 2 instanced 3D marker DCs across the entire city!
  const hordeGeo = createChevronGeo(1.15);
  const hordeMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.85,
  });
  const hordeInst = new THREE.InstancedMesh(hordeGeo, hordeMat, HORDE_AVENUES.length);
  hordeInst.name = "CityWar_HordeColumns_8";
  hordeInst.frustumCulled = false;
  hordeInst.renderOrder = 14;
  group.add(hordeInst);

  const convoyGeo = createChevronGeo(0.95);
  const convoyMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
  });
  const convoyInst = new THREE.InstancedMesh(convoyGeo, convoyMat, CONVOY_ROUTES.length);
  convoyInst.name = "CityWar_SupplyConvoys_4";
  convoyInst.frustumCulled = false;
  convoyInst.renderOrder = 14;
  group.add(convoyInst);

  // Persistent macro state for ALL 5 Crisis Sectors
  const sectorStates = new Map();
  for (const s of sectors) {
    sectorStates.set(s.id, {
      id: s.id,
      code: s.code,
      nameZh: s.nameZh,
      x: s.x,
      z: s.z,
      threat: s.threatZh || "警戒",
      zombiePressure: s.id === "times_square" || s.id === "harlem_viaduct" ? 68 : s.id === "midtown_hospital" ? 56 : 42,
      aidBuilt: false,
      evacOpened: false,
      rescued: 0,
      totalCivilians: 16,
      constructs: { barricades: [], mines: [], aidBuilt: false, evacOpened: false },
    });
  }

  // 8 Live Roaming Horde Columns
  const columns = HORDE_AVENUES.map((pts, i) => ({
    id: `horde_${i}`,
    pts,
    segIdx: i % Math.max(1, pts.length - 1),
    segT: (i * 0.23) % 0.85,
    dir: i % 2 === 0 ? 1 : -1,
    x: pts[0].x,
    z: pts[0].z,
    initX: pts[0].x,
    initZ: pts[0].z,
    yaw: 0,
    speed: 22 + (i % 4) * 5.5,
    strength: 14 + (i % 3) * 6,
    targetSectorId: HORDE_TARGET_SECTOR[i % HORDE_TARGET_SECTOR.length],
    cooldown: 0,
    movedDist: 0,
  }));

  // 4 Live Allied Supply Convoys
  const convoys = CONVOY_ROUTES.map((pts, i) => ({
    id: `convoy_${i}`,
    pts,
    segIdx: 0,
    segT: (i * 0.31) % 0.9,
    dir: 1,
    x: pts[0].x,
    z: pts[0].z,
    yaw: 0,
    speed: 28 + (i % 2) * 6,
    cargo: "弹药/医疗",
    movedDist: 0,
  }));

  // Pre-seed exact starting world coords
  const stepEntity = (ent, dt) => {
    const pts = ent.pts;
    const nSeg = pts.length - 1;
    if (nSeg <= 0) return;
    const a = pts[ent.dir > 0 ? ent.segIdx : ent.segIdx + 1];
    const b = pts[ent.dir > 0 ? ent.segIdx + 1 : ent.segIdx];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.max(1, Math.hypot(dx, dz));
    const dMove = ent.speed * dt;
    ent.segT += dMove / segLen;
    ent.movedDist += dMove;
    while (ent.segT >= 1.0) {
      ent.segT -= 1.0;
      if (ent.dir > 0) {
        if (ent.segIdx + 1 < nSeg) ent.segIdx++;
        else { ent.dir = -1; }
      } else {
        if (ent.segIdx > 0) ent.segIdx--;
        else { ent.dir = 1; }
      }
    }
    const p0 = pts[ent.dir > 0 ? ent.segIdx : ent.segIdx + 1];
    const p1 = pts[ent.dir > 0 ? ent.segIdx + 1 : ent.segIdx];
    const nx = p0.x + (p1.x - p0.x) * ent.segT;
    const nz = p0.z + (p1.z - p0.z) * ent.segT;
    ent.yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    ent.x = nx;
    ent.z = nz;
  };

  for (const c of columns) {
    stepEntity(c, 0);
    c.initX = c.x;
    c.initZ = c.z;
    c.movedDist = 0;
  }
  for (const v of convoys) {
    stepEntity(v, 0);
    v.movedDist = 0;
  }

  let totalFlankWaves = 0;
  let commanderFogFilter = null;
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler(0, 0, 0, "YXZ");
  const _scl = new THREE.Vector3(1, 1, 1);
  const _radarBlips = new Array(columns.length + convoys.length);
  for (let i = 0; i < _radarBlips.length; i++) {
    _radarBlips[i] = { x: 0, z: 0, kind: i < columns.length ? "horde" : "convoy" };
  }

  function syncFromActiveSector(sectorId, zombieStats, tacticalUnits) {
    const st = sectorStates.get(sectorId);
    if (!st) return;
    if (zombieStats) {
      if (Number.isFinite(zombieStats.rescued)) st.rescued = zombieStats.rescued;
      if (Number.isFinite(zombieStats.totalCivilians)) st.totalCivilians = zombieStats.totalCivilians;
      if (Number.isFinite(zombieStats.alive)) {
        st.zombiePressure = Math.max(0, Math.min(100, Math.round((zombieStats.alive / 45) * 65 + (st.evacOpened ? -15 : 15))));
      }
    }
    if (tacticalUnits && typeof tacticalUnits.exportSectorConstructs === "function") {
      const c = tacticalUnits.exportSectorConstructs();
      st.constructs = c;
      st.aidBuilt = Boolean(c.aidBuilt);
      st.evacOpened = Boolean(c.evacOpened);
    }
  }

  function getActiveSectorConstructs(sectorId) {
    const st = sectorStates.get(sectorId);
    return st ? st.constructs : null;
  }

  function update(dt, elapsed, activeSectorId, activeSector, zombieHorde, tacticalUnits, camera = null) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    const showMarkers = !camera || camera.position.y >= 18;
    hordeInst.visible = showMarkers;
    convoyInst.visible = showMarkers;

    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      stepEntity(c, safeDt);
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - safeDt);

      // Flanking mini-wave injection when a roaming horde column reaches the active sector!
      if (activeSector && zombieHorde && c.cooldown <= 0) {
        const d = Math.hypot(c.x - activeSector.x, c.z - activeSector.z);
        if (d <= 115.0) {
          c.cooldown = 36.0;
          if (typeof zombieHorde.injectFlankingWave === "function") {
            const spawned = zombieHorde.injectFlankingWave(6, c.x, c.z, activeSector);
            if (spawned > 0) totalFlankWaves++;
          }
        }
      }

      // Passive macro pressure nudge on non-active sectors
      for (const st of sectorStates.values()) {
        if (st.id === activeSectorId) continue;
        const d = Math.hypot(c.x - st.x, c.z - st.z);
        if (d <= 120.0) {
          st.zombiePressure = Math.min(100, st.zombiePressure + safeDt * 1.4);
        }
      }

      if (showMarkers) {
        const visibleToCmd = !commanderFogFilter || commanderFogFilter(c.x, c.z);
        const bob = Math.sin(elapsed * 3.5 + i) * 1.5;
        _pos.set(c.x, visibleToCmd ? groundY(c.x, c.z) + bob : -9999, c.z);
        _euler.set(0, c.yaw, 0);
        _quat.setFromEuler(_euler);
        _scl.setScalar(visibleToCmd ? 1 : 0);
        hordeInst.setMatrixAt(i, _mat.compose(_pos, _quat, _scl));
      }
      _radarBlips[i].x = c.x;
      _radarBlips[i].z = c.z;
    }

    for (let i = 0; i < convoys.length; i++) {
      const v = convoys[i];
      stepEntity(v, safeDt);

      for (const st of sectorStates.values()) {
        if (st.id === activeSectorId) continue;
        if (Math.hypot(v.x - st.x, v.z - st.z) <= 130.0) {
          st.zombiePressure = Math.max(12, st.zombiePressure - safeDt * 1.8);
        }
      }

      if (showMarkers) {
        _pos.set(v.x, groundY(v.x, v.z) + 2.0, v.z);
        _euler.set(0, v.yaw, 0);
        _quat.setFromEuler(_euler);
        _scl.set(1, 1, 1);
        convoyInst.setMatrixAt(i, _mat.compose(_pos, _quat, _scl));
      }
      const bi = columns.length + i;
      _radarBlips[bi].x = v.x;
      _radarBlips[bi].z = v.z;
    }

    if (showMarkers) {
      hordeInst.instanceMatrix.needsUpdate = true;
      convoyInst.instanceMatrix.needsUpdate = true;
    }

    if (activeSectorId && zombieHorde) {
      syncFromActiveSector(activeSectorId, zombieHorde.getStats(), tacticalUnits);
    }
  }

  function getSectorStates() {
    return Array.from(sectorStates.values()).map((s) => ({
      id: s.id,
      code: s.code,
      nameZh: s.nameZh,
      threat: s.threat,
      zombiePressure: Math.round(s.zombiePressure),
      aidBuilt: s.aidBuilt,
      evacOpened: s.evacOpened,
      rescued: s.rescued,
      totalCivilians: s.totalCivilians,
      barricadeCount: s.constructs?.barricades?.length || 0,
      mineCount: s.constructs?.mines?.length || 0,
    }));
  }

  function getStats() {
    let movedCols = 0;
    for (const c of columns) {
      if (Math.hypot(c.x - c.initX, c.z - c.initZ) > 0.5 || c.movedDist > 0.5) movedCols++;
    }
    return {
      movedCols,
      hordeCount: columns.length,
      convoyCount: convoys.length,
      totalFlankWaves,
    };
  }

  function dispose() {
    group.remove(hordeInst, convoyInst);
    hordeGeo.dispose();
    hordeMat.dispose();
    convoyGeo.dispose();
    convoyMat.dispose();
  }

  return {
    group,
    update,
    syncFromActiveSector,
    getActiveSectorConstructs,
    getSectorStates,
    getColumns: () => columns,
    getConvoys: () => convoys,
    getRadarBlips: () =>
      commanderFogFilter
        ? _radarBlips.filter((b) => b.kind !== "horde" || commanderFogFilter(b.x, b.z))
        : _radarBlips,
    setCommanderFogFilter: (fn) => {
      commanderFogFilter = typeof fn === "function" ? fn : null;
    },
    getStats,
    dispose,
  };
}

export default createCityWarSim;
