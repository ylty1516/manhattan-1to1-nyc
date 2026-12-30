import * as THREE from "three";
import { latLonToLocal } from "../geo/projection.js";

/**
 * Phase 25 Asymmetric Fog-of-War, 300m Tactical Grid, Radio Intel & Capture Corridor System
 * ----------------------------------------------------------------------------
 * - Covers Manhattan tactical world [-2400..2600] x [-7500..4800] in 300m x 300m cells.
 * - Commander sees map & grid, NOT fogged enemies or exact soldier coords inside fog!
 * - Inside fog, Commander sees ONLY the entire 300m grid cell highlight where the soldier is.
 * - Soldier transmits Radio Intel Pings ([Q], 25s echo) & Green Smoke Flares ([J], 45s).
 * - Capturing any Strongpoint lifts fog across BOTH the strongpoint (190m radius) AND the
 *   entire 140m-wide supply corridor back to HQ, awarding Respawn Tickets, SP & AI Cap buffs!
 *
 * Draw-call budget: <= 4 lightweight DCs total (1 canopy, 1 capture rings, 1 radio pings, 1 smoke flares).
 */

export const GRID_MIN_X = -2400;
export const GRID_MAX_X = 2600;
export const GRID_MIN_Z = -7500;
export const GRID_MAX_Z = 4800;
export const GRID_CELL_SIZE = 300;
const GRID_COLS = Math.ceil((GRID_MAX_X - GRID_MIN_X) / GRID_CELL_SIZE); // 17
const GRID_ROWS = Math.ceil((GRID_MAX_Z - GRID_MIN_Z) / GRID_CELL_SIZE); // 41
const MASK_W = 64;
const MASK_H = 128;

const STRONGPOINT_DEFS = [
  {
    id: "hq_bridgehead",
    code: "01",
    nameZh: "HQ 桥头堡",
    lat: 40.71246,
    lon: -74.00486,
    captured: true,
    buffZh: "初始指挥部",
    rewardTickets: 0,
    rewardSP: 0,
    rewardAiCap: 0,
    unlockGunship: false,
  },
  {
    id: "chinatown_alley",
    code: "02",
    nameZh: "唐人街暗巷",
    lat: 40.71550,
    lon: -73.99850,
    captured: false,
    buffZh: "+4 复活 · +80 SP",
    rewardTickets: 4,
    rewardSP: 80,
    rewardAiCap: 0,
    unlockGunship: false,
  },
  {
    id: "soho_subway",
    code: "03",
    nameZh: "苏豪地铁枢纽",
    lat: 40.72180,
    lon: -73.99985,
    captured: false,
    buffZh: "+1 AI上限 · +90 SP",
    rewardTickets: 2,
    rewardSP: 90,
    rewardAiCap: 1,
    unlockGunship: false,
  },
  {
    id: "midtown_hospital",
    code: "04",
    nameZh: "中城医疗枢纽",
    lat: 40.75349,
    lon: -73.98089,
    captured: false,
    buffZh: "+6 复活 · +100 SP",
    rewardTickets: 6,
    rewardSP: 100,
    rewardAiCap: 0,
    unlockGunship: false,
  },
  {
    id: "times_sq_beacon",
    code: "05",
    nameZh: "时代广场信标",
    lat: 40.75800,
    lon: -73.98550,
    captured: false,
    buffZh: "解锁炮艇 · +120 SP",
    rewardTickets: 2,
    rewardSP: 120,
    rewardAiCap: 1,
    unlockGunship: true,
  },
  {
    id: "harlem_viaduct",
    code: "06",
    nameZh: "哈莱姆高架",
    lat: 40.819487,
    lon: -73.959030,
    captured: false,
    buffZh: "+2 AI上限 · +150 SP",
    rewardTickets: 4,
    rewardSP: 150,
    rewardAiCap: 2,
    unlockGunship: false,
  },
];

function colToLetters(c) {
  const n = Math.max(0, c | 0);
  return String.fromCharCode(65 + (n % 26));
}

export function worldToGridCell(x, z) {
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((x - GRID_MIN_X) / GRID_CELL_SIZE)));
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((z - GRID_MIN_Z) / GRID_CELL_SIZE)));
  const minX = GRID_MIN_X + col * GRID_CELL_SIZE;
  const minZ = GRID_MIN_Z + row * GRID_CELL_SIZE;
  const maxX = minX + GRID_CELL_SIZE;
  const maxZ = minZ + GRID_CELL_SIZE;
  return {
    col,
    row,
    code: `${colToLetters(col)}${row + 1}`,
    minX,
    maxX,
    minZ,
    maxZ,
    cx: minX + GRID_CELL_SIZE * 0.5,
    cz: minZ + GRID_CELL_SIZE * 0.5,
  };
}

function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-4) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export function createFogOfWarSystem({ sampleTerrain, onRadioMessage, onCaptureBuff } = {}) {
  const group = new THREE.Group();
  group.name = "NYC_FogOfWar_System";

  const groundY = (x, z) => (typeof sampleTerrain === "function" ? sampleTerrain(x, z) : 2.0) + 0.35;

  const strongpoints = STRONGPOINT_DEFS.map((d) => {
    const p = latLonToLocal(d.lat, d.lon);
    return {
      ...d,
      x: p.x,
      z: p.z,
      y: groundY(p.x, p.z),
      progress: d.captured ? 1.0 : 0.0,
      blockingZombies: 0,
      clearRadius: 190.0,
      captureRadius: 32.0,
      gridCode: worldToGridCell(p.x, p.z).code,
    };
  });
  const hqPoint = strongpoints[0];

  // Economy & global buffs
  let strategicPoints = 140;
  let respawnTickets = 8;
  let aiDeployCap = 4;
  let gunshipUnlocked = false;
  let spIncomeAccum = 0;

  // Radio Intel Pings (25s echo revealing enemies to Commander) & Smoke Flares (45s)
  const radioPings = []; // { x, z, radius, ttl, maxTtl, count, gridCode }
  const smokeFlares = []; // { x, y, z, ttl, maxTtl, gridCode }
  const radioLog = []; // { ts, sender, text, gridCode }
  let radioSeq = 0;

  function sendRadioMessage(sender, text, gridCode = "") {
    const entry = {
      id: ++radioSeq,
      ts: new Date().toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      sender: sender || "前线步兵",
      text,
      gridCode,
    };
    radioLog.unshift(entry);
    if (radioLog.length > 8) radioLog.length = 8;
    if (typeof onRadioMessage === "function") {
      try { onRadioMessage(entry); } catch (_) {}
    }
    return entry;
  }

  sendRadioMessage("指挥部", "桥头堡防线已建立。前线区域处于战争迷雾中，请步兵 [Q] 无线电报敌或占领据点开启补给走廊。", hqPoint.gridCode);

  function isWorldPointCleared(x, z) {
    // Always clear inside HQ & captured strongpoints + 140m-wide supply corridors to HQ
    for (let i = 0; i < strongpoints.length; i++) {
      const sp = strongpoints[i];
      if (!sp.captured) continue;
      const dx = x - sp.x;
      const dz = z - sp.z;
      if (dx * dx + dz * dz <= sp.clearRadius * sp.clearRadius) return true;
      if (i > 0) {
        const dSegSq = distToSegmentSq(x, z, hqPoint.x, hqPoint.z, sp.x, sp.z);
        if (dSegSq <= 70.0 * 70.0) return true; // 140m wide corridor
      }
    }
    return false;
  }

  function isEnemyVisibleToCommander(x, z) {
    if (isWorldPointCleared(x, z)) return true;
    for (let i = 0; i < radioPings.length; i++) {
      const rp = radioPings[i];
      const dx = x - rp.x;
      const dz = z - rp.z;
      if (dx * dx + dz * dz <= rp.radius * rp.radius) return true;
    }
    return false;
  }

  function isPlayerExactVisibleToCommander(x, z) {
    return isWorldPointCleared(x, z);
  }

  // ---------- 1-DC Fog-of-War Shader Canopy (strictly visible ONLY in Commander view!) ----------
  const maskData = new Uint8Array(MASK_W * MASK_H * 4);
  const maskTex = new THREE.DataTexture(maskData, MASK_W, MASK_H, THREE.RGBAFormat);
  maskTex.minFilter = THREE.LinearFilter;
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.wrapS = THREE.ClampToEdgeWrapping;
  maskTex.wrapT = THREE.ClampToEdgeWrapping;
  maskTex.needsUpdate = true;

  const spanW = GRID_MAX_X - GRID_MIN_X;
  const spanH = GRID_MAX_Z - GRID_MIN_Z;
  const canopyGeo = new THREE.PlaneGeometry(spanW, spanH, 1, 1);
  canopyGeo.rotateX(-Math.PI * 0.5);
  const canopyMat = new THREE.ShaderMaterial({
    name: "NYC_FogOfWar_CanopyShader",
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: {
      uMask: { value: maskTex },
      uTime: { value: 0 },
      uBounds: { value: new THREE.Vector4(GRID_MIN_X, GRID_MIN_Z, spanW, spanH) },
      uCellSize: { value: GRID_CELL_SIZE },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uMask;
      uniform float uTime;
      uniform vec4 uBounds;
      uniform float uCellSize;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 mUv = vec2(
          (vWorldPos.x - uBounds.x) / uBounds.z,
          (vWorldPos.z - uBounds.y) / uBounds.w
        );
        vec4 m = texture2D(uMask, clamp(mUv, 0.0, 1.0));
        float cleared = smoothstep(0.32, 0.68, m.r);
        float playerCell = smoothstep(0.25, 0.65, m.g);
        float corridor = smoothstep(0.20, 0.72, m.b);
        float radioPing = smoothstep(0.20, 0.75, m.a);

        // Crisp 300m tactical grid lines across Manhattan
        vec2 cellPos = (vWorldPos.xz - uBounds.xy) / uCellSize;
        vec2 gridFrac = fract(cellPos);
        vec2 edgeDist = min(gridFrac, 1.0 - gridFrac) * uCellSize;
        float line = 1.0 - smoothstep(1.2, 3.6, min(edgeDist.x, edgeDist.y));

        // Base dark slate-blue fog over uncleared territory (map roads stay faintly legible!)
        vec3 fogCol = vec3(0.02, 0.06, 0.14);
        float fogAlpha = (1.0 - cleared) * 0.64;

        // Subtle emerald/cyan glow along captured HQ supply corridors
        vec3 col = mix(fogCol, vec3(0.08, 0.72, 0.52), corridor * 0.42);
        float alpha = max(fogAlpha, corridor * 0.18);

        // Soft glowing amber/violet border on the 300m cell containing a fogged FPS soldier
        float pulse = 0.55 + 0.45 * sin(uTime * 3.8);
        vec3 cellCol = vec3(0.75, 0.42, 0.98);
        col = mix(col, cellCol, playerCell * (0.28 + 0.22 * pulse));
        alpha = max(alpha, playerCell * (0.22 + 0.14 * pulse));

        // Red pulsing radio intel ring tint inside fog
        col = mix(col, vec3(0.95, 0.26, 0.26), radioPing * (0.35 + 0.28 * pulse));
        alpha = max(alpha, radioPing * 0.30);

        // Grid hairline overlay
        vec3 gridCol = mix(vec3(0.32, 0.56, 0.82), vec3(0.18, 0.88, 0.62), cleared);
        col = mix(col, gridCol, line * (0.48 + 0.15 * playerCell));
        alpha = max(alpha, line * mix(0.34, 0.18, cleared));

        // Thin bright seam marking exact fog edge border
        float border = smoothstep(0.05, 0.45, cleared) * (1.0 - smoothstep(0.55, 0.95, cleared));
        col = mix(col, vec3(0.22, 0.92, 0.68), border * 0.85);
        alpha = max(alpha, border * 0.45);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.74));
      }
    `,
  });
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.name = "FogOfWar_CommanderCanopy";
  canopyMesh.position.set((GRID_MIN_X + GRID_MAX_X) * 0.5, 14.0, (GRID_MIN_Z + GRID_MAX_Z) * 0.5);
  canopyMesh.renderOrder = 12;
  canopyMesh.frustumCulled = false;
  group.add(canopyMesh);

  // ---------- 1-DC Instanced Strongpoint Capture Rings ----------
  const ringGeo = new THREE.RingGeometry(15.5, 17.5, 40);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ringInst = new THREE.InstancedMesh(ringGeo, ringMat, strongpoints.length);
  ringInst.name = "FogOfWar_StrongpointRings";
  ringInst.frustumCulled = false;
  ringInst.renderOrder = 11;
  group.add(ringInst);

  // ---------- 1-DC Instanced Radio Intel Echo Pings (max 12) ----------
  const MAX_PINGS = 12;
  const pingGeo = new THREE.RingGeometry(14.0, 17.5, 28);
  pingGeo.rotateX(-Math.PI * 0.5);
  const pingMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pingInst = new THREE.InstancedMesh(pingGeo, pingMat, MAX_PINGS);
  pingInst.name = "FogOfWar_RadioIntelPings";
  pingInst.count = 0;
  pingInst.visible = false;
  pingInst.frustumCulled = false;
  pingInst.renderOrder = 13;
  group.add(pingInst);

  // ---------- 1-DC Instanced Soft Billboard Green Tactical Smoke Flares (max 40 puffs) ----------
  const smokeTex = (() => {
    const S = 64;
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const ny = (y / (S - 1)) * 2 - 1;
      for (let x = 0; x < S; x++) {
        const nx = (x / (S - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const wisp = 0.80 + 0.14 * Math.sin(nx * 4.8 + ny * 3.9) * Math.cos(nx * 3.4 - ny * 4.5);
        const edge = Math.max(0, 1.0 - r / Math.max(0.55, wisp));
        const a = Math.min(1, edge * edge * (1.2 - 0.2 * edge));
        const idx = (y * S + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(a * 255);
      }
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  })();
  const MAX_SMOKE = 40;
  const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    color: 0x34d399,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeInst.name = "FogOfWar_GreenSmokeFlares";
  smokeInst.count = 0;
  smokeInst.visible = false;
  smokeInst.frustumCulled = false;
  smokeInst.renderOrder = 11;
  group.add(smokeInst);

  let lastMaskUpdate = -99;
  let maskDirty = true;
  let lastPlayerCellKey = "";
  let isCommanderVisible = true;
  const _mat = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scl = new THREE.Vector3(1, 1, 1);
  const _col = new THREE.Color();

  function bakeMaskTexture(playerPos, isSoldierActive) {
    const foggedPlayerCell =
      isSoldierActive && playerPos && Number.isFinite(playerPos.x) && !isWorldPointCleared(playerPos.x, playerPos.z)
        ? worldToGridCell(playerPos.x, playerPos.z)
        : null;

    for (let r = 0; r < MASK_H; r++) {
      const wz = GRID_MIN_Z + ((r + 0.5) / MASK_H) * spanH;
      for (let c = 0; c < MASK_W; c++) {
        const wx = GRID_MIN_X + ((c + 0.5) / MASK_W) * spanW;
        let cleared = 0;
        let corridor = 0;
        for (let i = 0; i < strongpoints.length; i++) {
          const sp = strongpoints[i];
          if (!sp.captured) continue;
          const d2 = (wx - sp.x) * (wx - sp.x) + (wz - sp.z) * (wz - sp.z);
          if (d2 <= sp.clearRadius * sp.clearRadius) {
            cleared = 255;
          }
          if (i > 0) {
            const ds2 = distToSegmentSq(wx, wz, hqPoint.x, hqPoint.z, sp.x, sp.z);
            if (ds2 <= 70.0 * 70.0) {
              cleared = 255;
              if (ds2 <= 28.0 * 28.0) corridor = 220;
            }
          }
        }
        let pCell = 0;
        if (
          foggedPlayerCell &&
          wx >= foggedPlayerCell.minX &&
          wx <= foggedPlayerCell.maxX &&
          wz >= foggedPlayerCell.minZ &&
          wz <= foggedPlayerCell.maxZ
        ) {
          pCell = 255;
        }
        let pingVal = 0;
        for (let i = 0; i < radioPings.length; i++) {
          const rp = radioPings[i];
          const d2 = (wx - rp.x) * (wx - rp.x) + (wz - rp.z) * (wz - rp.z);
          if (d2 <= rp.radius * rp.radius) {
            pingVal = Math.max(pingVal, Math.round(255 * Math.min(1, rp.ttl / 8.0)));
          }
        }
        const off = (r * MASK_W + c) * 4;
        maskData[off] = cleared;
        maskData[off + 1] = pCell;
        maskData[off + 2] = corridor;
        maskData[off + 3] = pingVal;
      }
    }
    maskTex.needsUpdate = true;
    maskDirty = false;
  }

  function applyCaptureRewards(sp) {
    strategicPoints += sp.rewardSP;
    respawnTickets += sp.rewardTickets;
    aiDeployCap += sp.rewardAiCap;
    if (sp.unlockGunship) gunshipUnlocked = true;
    maskDirty = true;
    sendRadioMessage("指挥部", `战略据点【${sp.nameZh}】已光复！迷雾补给走廊已开启，全军获得：${sp.buffZh}。`, sp.gridCode);
    if (typeof onCaptureBuff === "function") {
      try { onCaptureBuff(sp, getEconomyState()); } catch (_) {}
    }
  }

  function forceCaptureStrongpoint(id) {
    const sp = strongpoints.find((s) => s.id === id);
    if (!sp || sp.captured) return false;
    sp.captured = true;
    sp.progress = 1.0;
    applyCaptureRewards(sp);
    return true;
  }

  function transmitRadioSpot(px, pz, _yaw = 0, zombieHorde = null) {
    const cell = worldToGridCell(px, pz);
    const count = zombieHorde?.countZombiesNear ? zombieHorde.countZombiesNear(px, pz, 55.0) : 0;
    const ping = {
      x: px,
      z: pz,
      radius: 48.0,
      ttl: 25.0,
      maxTtl: 25.0,
      count,
      gridCode: cell.code,
    };
    radioPings.unshift(ping);
    if (radioPings.length > MAX_PINGS) radioPings.length = MAX_PINGS;
    maskDirty = true;
    const text = count > 0
      ? `方格 ${cell.code} 发现 ${count} 只感染者逼近！请求空中侦察或火力支援。`
      : `方格 ${cell.code} 暂未发现大规模尸潮，继续推进侦察。`;
    sendRadioMessage("前线步兵 01", text, cell.code);
    return { count, gridCode: cell.code, ping };
  }

  function deploySmokeFlare(x, z) {
    const cell = worldToGridCell(x, z);
    const flare = { x, y: groundY(x, z), z, ttl: 45.0, maxTtl: 45.0, gridCode: cell.code };
    smokeFlares.push(flare);
    if (smokeFlares.length > 4) smokeFlares.shift();
    sendRadioMessage("前线步兵 01", `已在方格 ${cell.code} 投掷绿色空投烟雾弹，请求运-20 空投支援！`, cell.code);
    return flare;
  }

  function spendSP(cost) {
    const c = Math.max(0, Math.round(cost));
    if (strategicPoints < c) return false;
    strategicPoints -= c;
    return true;
  }

  function addSP(amount) {
    strategicPoints = Math.max(0, strategicPoints + Math.round(amount));
    return strategicPoints;
  }

  function consumeRespawnTicket() {
    if (respawnTickets <= 0) return false;
    respawnTickets--;
    return true;
  }

  function getEconomyState() {
    const capturedCount = strongpoints.filter((s) => s.captured).length;
    return {
      strategicPoints: Math.floor(strategicPoints),
      respawnTickets,
      aiDeployCap,
      gunshipUnlocked,
      capturedCount,
      totalStrongpoints: strongpoints.length,
    };
  }

  function setCommanderView(on) {
    isCommanderVisible = Boolean(on);
    canopyMesh.visible = isCommanderVisible;
    pingInst.visible = isCommanderVisible && radioPings.length > 0;
  }

  function update(dt, elapsed, playerPos, isSoldierActive, squads = [], zombieHorde = null, isCommanderView = true, camera = null) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    setCommanderView(isCommanderView);
    canopyMat.uniforms.uTime.value = elapsed || 0;

    // Passive SP trickle per captured corridor (+2 SP/s per extra captured strongpoint)
    const capturedExtra = Math.max(0, strongpoints.filter((s) => s.captured).length - 1);
    if (capturedExtra > 0 && safeDt > 0) {
      spIncomeAccum += safeDt * capturedExtra * 2.0;
      if (spIncomeAccum >= 1.0) {
        const gain = Math.floor(spIncomeAccum);
        strategicPoints += gain;
        spIncomeAccum -= gain;
      }
    }

    // Decay Radio Intel Pings
    for (let i = radioPings.length - 1; i >= 0; i--) {
      radioPings[i].ttl -= safeDt;
      if (radioPings[i].ttl <= 0) {
        radioPings.splice(i, 1);
        maskDirty = true;
      }
    }

    // Decay Smoke Flares
    for (let i = smokeFlares.length - 1; i >= 0; i--) {
      smokeFlares[i].ttl -= safeDt;
      if (smokeFlares[i].ttl <= 0) smokeFlares.splice(i, 1);
    }

    // Update Strongpoint Capture Progress (player inside 32m accelerates capture; >=10 zombies inside 18m blocks!)
    for (let i = 0; i < strongpoints.length; i++) {
      const sp = strongpoints[i];
      if (sp.captured) continue;
      let hasPlayer = false;
      if (isSoldierActive && playerPos && Number.isFinite(playerPos.x)) {
        if (Math.hypot(playerPos.x - sp.x, playerPos.z - sp.z) <= sp.captureRadius) {
          hasPlayer = true;
        }
      }
      let hasAlly = false;
      if (Array.isArray(squads)) {
        for (let s = 0; s < squads.length; s++) {
          const sq = squads[s];
          if ((sq.hp ?? 0) > 0 && Math.hypot(sq.x - sp.x, sq.z - sp.z) <= sp.captureRadius) {
            hasAlly = true;
            break;
          }
        }
      }
      const zBlock = zombieHorde?.countZombiesNear ? zombieHorde.countZombiesNear(sp.x, sp.z, 18.0) : 0;
      sp.blockingZombies = zBlock;
      if ((hasPlayer || hasAlly) && zBlock < 10 && safeDt > 0) {
        const rate = hasPlayer ? (hasAlly ? 0.28 : 0.20) : 0.04; // Player spearheads capture!
        sp.progress = Math.min(1.0, sp.progress + rate * safeDt);
        if (sp.progress >= 1.0) {
          sp.captured = true;
          applyCaptureRewards(sp);
        }
      }
    }

    // Detect player cell change for Commander fuzzy highlight
    const pCellKey =
      isSoldierActive && playerPos && Number.isFinite(playerPos.x)
        ? worldToGridCell(playerPos.x, playerPos.z).code
        : "";
    if (pCellKey !== lastPlayerCellKey) {
      lastPlayerCellKey = pCellKey;
      maskDirty = true;
    }

    if (maskDirty || elapsed - lastMaskUpdate >= 0.65) {
      lastMaskUpdate = elapsed;
      bakeMaskTexture(playerPos, isSoldierActive);
    }

    // Sync Strongpoint ground rings
    for (let i = 0; i < strongpoints.length; i++) {
      const sp = strongpoints[i];
      _pos.set(sp.x, sp.y + 0.14, sp.z);
      _quat.identity();
      const pulse = sp.captured ? 1.0 : 1.0 + 0.04 * Math.sin(elapsed * 4.0 + i);
      _scl.set(pulse, 1, pulse);
      ringInst.setMatrixAt(i, _mat.compose(_pos, _quat, _scl));
      _col.setHex(sp.captured ? 0x10b981 : sp.progress > 0.02 ? 0x38bdf8 : 0xf59e0b);
      ringInst.setColorAt(i, _col);
    }
    ringInst.instanceMatrix.needsUpdate = true;
    if (ringInst.instanceColor) ringInst.instanceColor.needsUpdate = true;

    // Sync Radio Intel Ping rings (Commander view only)
    const showPings = isCommanderVisible && radioPings.length > 0;
    pingInst.visible = showPings;
    if (showPings) {
      const cnt = Math.min(MAX_PINGS, radioPings.length);
      pingInst.count = cnt;
      for (let i = 0; i < cnt; i++) {
        const rp = radioPings[i];
        const wave = 1.0 + 0.35 * ((elapsed * 1.4 + i * 0.37) % 1.0);
        _pos.set(rp.x, groundY(rp.x, rp.z) + 0.6, rp.z);
        _quat.identity();
        _scl.set(wave, 1, wave);
        pingInst.setMatrixAt(i, _mat.compose(_pos, _quat, _scl));
      }
      pingInst.instanceMatrix.needsUpdate = true;
    }

    // Sync Green Tactical Smoke Flares (soft camera-facing billboards, proximity culled)
    const hasCamS = Boolean(camera && camera.position);
    let sCount = 0;
    for (let fi = 0; fi < smokeFlares.length; fi++) {
      const fl = smokeFlares[fi];
      for (let k = 0; k < 10 && sCount < MAX_SMOKE; k++) {
        const ph = ((elapsed * 0.85 + k * 0.1 + fi * 0.33) % 1.0);
        const sx = fl.x + Math.sin(elapsed * 1.5 + k * 1.7) * (0.4 + ph * 2.8);
        const sz = fl.z + Math.cos(elapsed * 1.3 + k * 2.1) * (0.4 + ph * 2.8);
        const sy = fl.y + 0.6 + ph * 24.0;
        if (hasCamS && Math.hypot(sx - camera.position.x, sy - camera.position.y, sz - camera.position.z) < 2.8) continue;
        const sc = 0.85 + ph * 1.95;
        _pos.set(sx, sy, sz);
        if (camera && camera.quaternion) _quat.copy(camera.quaternion);
        else _quat.identity();
        _scl.setScalar(sc);
        smokeInst.setMatrixAt(sCount, _mat.compose(_pos, _quat, _scl));
        sCount++;
      }
    }
    smokeInst.count = sCount;
    smokeInst.visible = sCount > 0;
    if (sCount > 0) smokeInst.instanceMatrix.needsUpdate = true;
  }

  function getMinimapOverlay() {
    return {
      bounds: { minX: GRID_MIN_X, maxX: GRID_MAX_X, minZ: GRID_MIN_Z, maxZ: GRID_MAX_Z, cellSize: GRID_CELL_SIZE },
      strongpoints: strongpoints.map((s) => ({ id: s.id, x: s.x, z: s.z, captured: s.captured, progress: s.progress, clearRadius: s.clearRadius, code: s.code })),
      hq: { x: hqPoint.x, z: hqPoint.z },
      radioPings: radioPings.map((r) => ({ x: r.x, z: r.z, radius: r.radius, alpha: Math.min(1, r.ttl / 8.0) })),
      smokeFlares: smokeFlares.map((f) => ({ x: f.x, z: f.z })),
    };
  }

  function dispose() {
    canopyGeo.dispose();
    canopyMat.dispose();
    maskTex.dispose();
    ringGeo.dispose();
    ringMat.dispose();
    pingGeo.dispose();
    pingMat.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    smokeTex.dispose();
  }

  return {
    group,
    worldToGridCell,
    isWorldPointCleared,
    isEnemyVisibleToCommander,
    isPlayerExactVisibleToCommander,
    transmitRadioSpot,
    deploySmokeFlare,
    sendRadioMessage,
    forceCaptureStrongpoint,
    spendSP,
    addSP,
    consumeRespawnTicket,
    getEconomyState,
    getStrongpoints: () => strongpoints,
    getRadioLog: () => radioLog,
    getRadioPings: () => radioPings,
    getSmokeFlares: () => smokeFlares,
    getMinimapOverlay,
    setCommanderView,
    update,
    dispose,
  };
}

export default createFogOfWarSystem;
