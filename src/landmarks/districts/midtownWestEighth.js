import * as THREE from "three";

// ============================================================================
// DISTRICT 5 — MIDTOWN WEST, PENN STATION & THE HIGH LINE
// 6 World-Famous 1:1 Pure-Code Architectural Landmarks (DoITT & LION Verified)
//   1. The New York Times Building          (BIN 1087186, 318.8m)
//   2. Moynihan Train Hall / Farley Bldg    (BIN 1084820,  35.0m)
//   3. One Worldwide Plaza                  (BIN 1076203, 237.1m)
//   4. 55 Hudson Yards                      (BIN 1089412, 237.7m)
//   5. The High Line Elevated Park          (2.67 km LION Corridor + 30th St Spur)
//   6. One Penn Plaza (PENN 1)              (BIN 1014387, 228.6m)
// ============================================================================

// Exact verified NYC LION High Line main corridor waypoints (Gansevoort North sidewalk -> W 34th St South sidewalk, 96 pts)
// Note: Starts 11m north of Gansevoort St centerline & stops at idx 95 (9.2m south of W 34th St curb) so neither
// terminus encroaches onto active Manhattan vehicular asphalt!
const HIGH_LINE_MAIN_LATLON = [
  [40.739483, -74.008247], [40.740382, -74.008135], [40.741155, -74.007969], [40.741979, -74.007793],
  [40.742384, -74.007739], [40.742739, -74.00746],  [40.743375, -74.006992], [40.743532, -74.006899],
  [40.743903, -74.006933], [40.744139, -74.006977], [40.744374, -74.006971], [40.744432, -74.007019],
  [40.744635, -74.006997], [40.744848, -74.006847], [40.74496, -74.006824],  [40.74546, -74.006482],
  [40.746056, -74.006086], [40.746638, -74.005643], [40.747269, -74.005222], [40.747937, -74.004738],
  [40.748598, -74.004243], [40.74922, -74.003797],  [40.749826, -74.003324], [40.75046, -74.002912],
  [40.751075, -74.002452], [40.751699, -74.002014], [40.751751, -74.001994], [40.751804, -74.001977],
  [40.751858, -74.001964], [40.751912, -74.001955], [40.751966, -74.001949], [40.752021, -74.001946],
  [40.752075, -74.001948], [40.75213, -74.001952],  [40.752184, -74.00196],  [40.752238, -74.001972],
  [40.752291, -74.001987], [40.752343, -74.002006], [40.752395, -74.002028], [40.752446, -74.002053],
  [40.752496, -74.002082], [40.752545, -74.002114], [40.752684, -74.002228], [40.752823, -74.00234],
  [40.753423, -74.003712], [40.754096, -74.005371], [40.754132, -74.005437], [40.754171, -74.005499],
  [40.754213, -74.005558], [40.754258, -74.005613], [40.754305, -74.005665], [40.754355, -74.005713],
  [40.754406, -74.005756], [40.75446, -74.005795],  [40.754516, -74.005829], [40.754573, -74.005859],
  [40.754631, -74.005884], [40.754691, -74.005904], [40.754751, -74.005919], [40.754812, -74.005929],
  [40.754874, -74.005934], [40.754935, -74.005933], [40.754978, -74.005925], [40.75502, -74.005914],
  [40.755063, -74.005902], [40.755105, -74.005889], [40.755146, -74.005873], [40.755187, -74.005856],
  [40.755228, -74.005837], [40.755269, -74.005817], [40.755501, -74.005649], [40.75585, -74.005397],
  [40.7559, -74.00536],    [40.75595, -74.005322],  [40.755998, -74.005281], [40.756046, -74.005238],
  [40.756093, -74.005194], [40.756139, -74.005148], [40.756183, -74.0051],   [40.756227, -74.005051],
  [40.75627, -74.004977],  [40.756309, -74.004899], [40.756343, -74.004818], [40.756372, -74.004733],
  [40.756396, -74.004646], [40.756415, -74.004556], [40.756428, -74.004465], [40.756437, -74.004373],
  [40.756439, -74.00428],  [40.756437, -74.004187], [40.756428, -74.004095], [40.756415, -74.004004],
  [40.756396, -74.003914], [40.756372, -74.003827], [40.756343, -74.003742], [40.756309, -74.00366],
];

// Exact LION vehicular street-crossing intervals (cumDistM along trimmed main & spur) so H-columns sit strictly off asphalt!
const HIGH_LINE_MAIN_ROAD_SPANS = [
  [90, 109], [178, 196], [266, 294], [362, 380], [442, 462], [490, 550], [613, 632], [688, 706],
  [763, 780], [837, 855], [916, 934], [997, 1021], [1084, 1104], [1163, 1183], [1241, 1261],
  [1319, 1339], [1399, 1417], [1478, 1496], [1570, 1599], [1738, 1768], [2174, 2196],
];
const HIGH_LINE_SPUR_ROAD_SPANS = [
  [128, 171], [260, 338],
];

// Exact verified NYC LION High Line W 30th St Spur / Moynihan Connector waypoints (9 pts)
const HIGH_LINE_SPUR_LATLON = [
  [40.752823, -74.00234],  [40.752354, -74.001265], [40.752067, -74.000983], [40.751991, -74.000795],
  [40.75208, -74.000728],  [40.75172, -73.999802],  [40.751844, -73.999707], [40.752223, -73.99942],
  [40.752292, -73.99937],
];

/**
 * Helper: build a watertight catenary-arched skylight vault (pillow-catenary glass dome shell)
 * plus dark structural steel arch ribs for Moynihan Train Hall.
 */
function addCatenarySkylightBay(
  parent,
  { cx, cz, spanX, spanZ, ySpring, archRise, segsX = 12, segsZ = 8, glassMat, steelMat, addRibStrut }
) {
  const halfX = spanX * 0.5;
  const halfZ = spanZ * 0.5;

  const evalPt = (u, v) => {
    // u in [-1, 1] along X, v in [-1, 1] along Z
    const x = cx + u * halfX;
    const z = cz + v * halfZ;
    // Authentic SOM Moynihan catenary parabolic vault profile (gentle crown across span)
    const archX = 1.0 - 0.86 * u * u;
    const archZ = 1.0 - 0.78 * v * v;
    const y = ySpring + archRise * Math.max(0.0, archX * archZ);
    return new THREE.Vector3(x, y, z);
  };

  // 1. Curved imperfect-glass catenary vault shell (outward +Y normals)
  const grid = [];
  for (let iz = 0; iz <= segsZ; iz++) {
    const v = -1.0 + (2.0 * iz) / segsZ;
    const row = [];
    for (let ix = 0; ix <= segsX; ix++) {
      const u = -1.0 + (2.0 * ix) / segsX;
      row.push(evalPt(u, v));
    }
    grid.push(row);
  }

  const pos = [];
  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const p00 = grid[iz][ix];
      const p10 = grid[iz][ix + 1];
      const p11 = grid[iz + 1][ix + 1];
      const p01 = grid[iz + 1][ix];
      // CCW from +Y: (p00, p01, p11) and (p00, p11, p10) -> outward +Y normal
      pos.push(
        p00.x, p00.y, p00.z,
        p01.x, p01.y, p01.z,
        p11.x, p11.y, p11.z,
        p00.x, p00.y, p00.z,
        p11.x, p11.y, p11.z,
        p10.x, p10.y, p10.z
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const shell = new THREE.Mesh(geo, glassMat);
  shell.castShadow = false;
  shell.receiveShadow = true;
  parent.add(shell);

  // 2. Sculpted dark-steel catenary arch ribs & transverse purlins sitting proud on the glass shell
  const ribStepX = 2;
  for (let ix = 0; ix <= segsX; ix += ribStepX) {
    const isEdge = ix === 0 || ix === segsX;
    const w = isEdge ? 0.42 : 0.24;
    const h = isEdge ? 0.50 : 0.30;
    for (let iz = 0; iz < segsZ; iz++) {
      const a = grid[iz][ix].clone().add(new THREE.Vector3(0, 0.10, 0));
      const b = grid[iz + 1][ix].clone().add(new THREE.Vector3(0, 0.10, 0));
      addRibStrut(parent, a, b, w, h, steelMat, true, 0x353a42);
    }
  }
  const ribStepZ = 2;
  for (let iz = 0; iz <= segsZ; iz += ribStepZ) {
    const isEdge = iz === 0 || iz === segsZ;
    const w = isEdge ? 0.44 : 0.26;
    const h = isEdge ? 0.52 : 0.34;
    for (let ix = 0; ix < segsX; ix++) {
      const a = grid[iz][ix].clone().add(new THREE.Vector3(0, 0.12, 0));
      const b = grid[iz][ix + 1].clone().add(new THREE.Vector3(0, 0.12, 0));
      addRibStrut(parent, a, b, w, h, steelMat, true, 0x353a42);
    }
  }
}

/**
 * Helper: build bevel-smoothed, terrain-following polyline stations for the High Line viaduct.
 */
function buildCorridorStations(rawLatLon, originXZ, latLonToLocal, sampleSidewalk, opts = {}) {
  const maxSegM = opts.maxSegM ?? 15.5;
  const bevelDist = opts.bevelDist ?? 2.2;
  const rampStartM = opts.rampStartM ?? Infinity;
  const deckHigh = opts.deckHigh ?? 8.8;
  const deckLow = opts.deckLow ?? 3.5;

  // 1. Convert raw lat/lon to local XZ relative to originXZ
  const raw = [];
  for (let i = 0; i < rawLatLon.length; i++) {
    const p = latLonToLocal(rawLatLon[i][0], rawLatLon[i][1]);
    const lx = p.x - originXZ.x;
    const lz = p.z - originXZ.z;
    if (raw.length === 0 || Math.hypot(lx - raw[raw.length - 1].lx, lz - raw[raw.length - 1].lz) > 0.25) {
      raw.push({ lx, lz, wx: p.x, wz: p.z });
    }
  }

  // 2. Bevel sharp turns (> 42 deg, e.g. 90-deg Moynihan Connector & W 34th St ramp) so ribbons never self-intersect!
  const beveled = [];
  for (let i = 0; i < raw.length; i++) {
    if (i === 0 || i === raw.length - 1) {
      beveled.push(raw[i]);
      continue;
    }
    const prev = raw[i - 1];
    const curr = raw[i];
    const next = raw[i + 1];
    const d1x = curr.lx - prev.lx, d1z = curr.lz - prev.lz;
    const d2x = next.lx - curr.lx, d2z = next.lz - curr.lz;
    const l1 = Math.hypot(d1x, d1z);
    const l2 = Math.hypot(d2x, d2z);
    if (l1 < 0.2 || l2 < 0.2) continue;
    const dot = Math.max(-1, Math.min(1, (d1x * d2x + d1z * d2z) / (l1 * l2)));
    const turnRad = Math.acos(dot);
    if (turnRad > 0.72) {
      const b1 = Math.min(bevelDist, l1 * 0.34);
      const b2 = Math.min(bevelDist, l2 * 0.34);
      beveled.push({
        lx: curr.lx - (d1x / l1) * b1,
        lz: curr.lz - (d1z / l1) * b1,
        wx: curr.wx - (d1x / l1) * b1,
        wz: curr.wz - (d1z / l1) * b1,
      });
      beveled.push({
        lx: curr.lx + (d2x / l2) * b2,
        lz: curr.lz + (d2z / l2) * b2,
        wx: curr.wx + (d2x / l2) * b2,
        wz: curr.wz + (d2z / l2) * b2,
      });
    } else {
      beveled.push(curr);
    }
  }

  // 3. Subdivide long straight spans so deck & columns hug Manhattan's real sidewalk grade smoothly
  const pts = [];
  let cumDist = 0;
  for (let i = 0; i < beveled.length; i++) {
    if (i === 0) {
      pts.push({ ...beveled[0], dist: 0 });
      continue;
    }
    const a = beveled[i - 1];
    const b = beveled[i];
    const segLen = Math.hypot(b.lx - a.lx, b.lz - a.lz);
    const subs = Math.max(1, Math.ceil(segLen / maxSegM));
    for (let s = 1; s <= subs; s++) {
      const t = s / subs;
      const lx = a.lx + (b.lx - a.lx) * t;
      const lz = a.lz + (b.lz - a.lz) * t;
      const wx = a.wx + (b.wx - a.wx) * t;
      const wz = a.wz + (b.wz - a.wz) * t;
      cumDist += segLen / subs;
      pts.push({ lx, lz, wx, wz, dist: cumDist });
    }
  }

  const totalDist = pts.length > 0 ? pts[pts.length - 1].dist : 1;

  // 4. Compute sidewalk-grounded deck elevations (smooth ramp down at W 34th St terminus)
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const swY = sampleSidewalk(p.wx, p.wz);
    let dh = deckHigh;
    if (p.dist > rampStartM && totalDist > rampStartM + 1) {
      const u = Math.max(0, Math.min(1, (p.dist - rampStartM) / (totalDist - rampStartM)));
      const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
      dh = deckHigh + (deckLow - deckHigh) * smooth;
    }
    p.swY = swY;
    p.deckY = swY + dh;
  }

  // Gentle 2-pass longitudinal elevation smoothing so the elevated steel viaduct rides like a real railway
  for (let pass = 0; pass < 2; pass++) {
    const nextY = pts.map((p) => p.deckY);
    for (let i = 1; i < pts.length - 1; i++) {
      nextY[i] = pts[i - 1].deckY * 0.22 + pts[i].deckY * 0.56 + pts[i + 1].deckY * 0.22;
    }
    for (let i = 1; i < pts.length - 1; i++) pts[i].deckY = nextY[i];
  }

  // 5. Compute smooth mitered unit tangent (tx, tz) & right-hand lateral normal (rx, rz) at every station
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let t1x = pts[i].lx - prev.lx, t1z = pts[i].lz - prev.lz;
    let l1 = Math.hypot(t1x, t1z);
    let t2x = next.lx - pts[i].lx, t2z = next.lz - pts[i].lz;
    let l2 = Math.hypot(t2x, t2z);

    if (l1 > 1e-4) { t1x /= l1; t1z /= l1; } else { t1x = t2x / Math.max(1e-4, l2); t1z = t2z / Math.max(1e-4, l2); }
    if (l2 > 1e-4) { t2x /= l2; t2z /= l2; } else { t2x = t1x; t2z = t1z; }

    // Right-hand perpendicular in XZ (+X right, +Z down): for forward (tx, tz), right is (-tz, tx)
    const r1x = -t1z, r1z = t1x;
    const r2x = -t2z, r2z = t2x;
    let rx = r1x + r2x;
    let rz = r1z + r2z;
    const rLen = Math.hypot(rx, rz);
    let miter = 1.0;
    if (rLen > 1e-4) {
      rx /= rLen;
      rz /= rLen;
      const cosHalf = rx * r1x + rz * r1z;
      miter = Math.min(1.36, 1.0 / Math.max(0.45, cosHalf));
    } else {
      rx = r1x;
      rz = r1z;
    }
    let tx = t1x + t2x, tz = t1z + t2z;
    const tLen = Math.hypot(tx, tz);
    if (tLen > 1e-4) { tx /= tLen; tz /= tLen; } else { tx = t1x; tz = t1z; }

    pts[i].tx = tx;
    pts[i].tz = tz;
    pts[i].rx = rx;
    pts[i].rz = rz;
    pts[i].miter = miter;
  }

  return pts;
}

/**
 * Helper: extrude a watertight rectangular cross-section ribbon along corridor stations.
 * `offLFn` / `offRFn` can be constant numbers or functions `(station) => lateralOffsetMeters`.
 */
function addCorridorRibbon(
  parent,
  stations,
  offLFn,
  offRFn,
  yBotRel,
  yTopRel,
  mat,
  castShadow = true,
  tintColor = null
) {
  const n = stations.length;
  if (n < 2) return null;

  const getL = typeof offLFn === "function" ? offLFn : () => offLFn;
  const getR = typeof offRFn === "function" ? offRFn : () => offRFn;

  const ring = [];
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const oL = getL(s) * s.miter;
    const oR = getR(s) * s.miter;
    const xL = s.lx + s.rx * oL;
    const zL = s.lz + s.rz * oL;
    const xR = s.lx + s.rx * oR;
    const zR = s.lz + s.rz * oR;
    const yB = s.deckY + yBotRel;
    const yT = s.deckY + yTopRel;
    ring.push({
      bl: [xL, yB, zL],
      br: [xR, yB, zR],
      tr: [xR, yT, zR],
      tl: [xL, yT, zL],
    });
  }

  const pos = [];
  const pushQuad = (a, b, c, d) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  };

  for (let i = 0; i < n - 1; i++) {
    const c0 = ring[i];
    const c1 = ring[i + 1];
    // Top face (+Y normal: left -> right -> next right -> next left? Check cross product!)
    // Forward = (0,0,-1) [North], Right = (+1,0,0) [East]:
    // tl0=(-1,1,0), tr0=(1,1,0), tr1=(1,1,-1), tl1=(-1,1,-1)
    // (tr0 - tl0) x (tr1 - tl0) = (2,0,0) x (2,0,-1) = (0, +2, 0) -> UP (+Y)!
    pushQuad(c0.tl, c0.tr, c1.tr, c1.tl);
    // Bottom face (-Y normal)
    pushQuad(c0.br, c0.bl, c1.bl, c1.br);
    // Right outer face (+Right normal): (br0, br1, tr1, tr0) -> (0,0,-1) x (0,1,0) = (+1,0,0)
    pushQuad(c0.br, c1.br, c1.tr, c0.tr);
    // Left outer face (-Right normal): (bl1, bl0, tl0, tl1) -> (0,0,+1) x (0,1,0) = (-1,0,0)
    pushQuad(c1.bl, c0.bl, c0.tl, c1.tl);
  }
  // Start & end caps
  pushQuad(ring[0].bl, ring[0].br, ring[0].tr, ring[0].tl);
  const last = ring[n - 1];
  pushQuad(last.br, last.bl, last.tl, last.tr);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (tintColor !== null && tintColor !== undefined) mesh.userData.tintColor = tintColor;
  parent.add(mesh);
  return mesh;
}

/**
 * Build all 6 District 5 (Midtown West, Penn Station & High Line) 1:1 Architectural Landmarks.
 * Plugs seamlessly into `buildHeroLandmarks(sampleTerrain, [buildMidtownWestEighth])`.
 */
export function buildMidtownWestEighth(ctx) {
  const {
    nightEmissives,
    mats,
    sharedWarmLobbyMat,
    sampleSidewalk,
    sampleLocalGroundY,
    latLonToLocal,
    placeAt,
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addLoftedPrism,
    addParapetRim,
    addRibStrut,
    makeSemicircularArchGeo,
    addFoundationApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addClassicalMonumentSteps,
    addDiagridPanel,
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
  } = ctx;

  // =========================================================================
  // 1. THE NEW YORK TIMES BUILDING (620 8th Avenue — Renzo Piano, 318.8m!)
  //    Verified BIN: 1087186 | Footprint X:[-62.48..+58.72] Z:[-29.44..+29.91]
  //    Target Budget: 4 DC (Glass+Ceramic Louvers, White Steel/Spire, Orange Glow, Courtyard Birch)
  // =========================================================================
  {
    const NYT_LAT = 40.755922;
    const NYT_LON = -73.989691;
    const NYT_ROT = -0.502541;
    const nyt = placeAt(NYT_LAT, NYT_LON, NYT_ROT);
    nyt.name = "New_York_Times_Building";
    nyt.userData = { heroBin: 1087186, heroName: "The New York Times Building" };

    const nytOrigin = latLonToLocal(NYT_LAT, NYT_LON);
    const nytGroundY = (lx, lz) => sampleLocalGroundY(nytOrigin, nyt.position.y, NYT_ROT, lx, lz, true);

    // Bespoke ultra-clear low-iron glass wrapped in Renzo Piano's airy horizontal white ceramic-rod veil
    const nytGlassTex = makeFacadeTexture({
      bg: "#dde6ee",
      win: "#82a8c8",
      winDeep: "#4d7496",
      mullion: "#f2f5f8",
      sill: "#f7f9fb",
      spandrelTint: "#eef2f6",
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      horizontalBands: true,
      glassVariance: 0.9,
      rainStreaks: 0.14,
      seedOffset: 51,
    });
    const nytGlassEm = makeFacadeTexture({
      lit: "#fff2d6",
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 51,
    });
    const nytGlassPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      matRough: 0.42,
      matMetal: 0.16,
      winRough: 0.06,
      winMetal: 0.62,
    });

    // DC 1: Exposed white architectural steel, ceramic-rod filigree screen, X-bracing, spire & roof deck
    const nytWhiteSteelMat = createPatinaMetalMaterial({
      color: 0xf4f6f9,
      roughness: 0.34,
      metalness: 0.46,
      patina: 0.0,
      envMapIntensity: 1.18,
      seed: 51.1,
      vertexColors: true,
    });

    // DC 2: Ultra-clear low-iron glass curtain wall with subtle real-world roller-wave optics
    const nytGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: nytGlassTex,
      emissive: 0xfff0d0,
      emissiveMap: nytGlassEm,
      roughnessMap: nytGlassPbr,
      metalnessMap: nytGlassPbr,
      roughness: 0.06,
      metalness: 0.56,
      envMapIntensity: 1.72,
      paneW: 2.3,
      paneH: 4.1,
      rollerWave: 0.92,
      iridescence: 0.36,
      metricTile: [23.0, 65.6],
      roofMat: nytWhiteSteelMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 51.2,
    });

    // DC 3: Piano's iconic burnt-orange / warm-white glowing lobby wall + rooftop spire beacon
    const nytOrangeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xff7433),
      emissiveIntensity: 0.48,
      roughness: 0.36,
      metalness: 0.10,
      envMapIntensity: 0.80,
      vertexColors: true,
    });
    nightEmissives.push({ mat: nytOrangeGlowMat, dayBase: 0.48, baseIntensity: 1.85 });

    // DC 4: Shared foliage material for Renzo Piano's famous open-air birch-tree interior garden courtyard!
    const nytBirchFoliageMat = mats.foliage;

    // 1. Foundation aprons strictly matching the cruciform tower & 4-story East newsroom podium
    addFoundationApron(nyt, 47.2, 39.6, -38.0, 0.0);
    addFoundationApron(nyt, 18.0, 57.4, -38.75, 0.0);
    addFoundationApron(nyt, 72.0, 56.8, 22.0, 0.2);

    // 2. 52-Story Cruciform Ultra-Clear Glass Tower (8th Ave -X half: x in [-61.6, -14.4], roof = 227.5m)
    const tCx = -38.0;
    const tCz = 0.0;
    const tNsCx = -38.75; // Exact DoITT N-S cruciform arm center (x in [-47.8, -29.7])
    const tRoofY = 227.5;
    // E–W cruciform arm (47.2m wide x 39.6m deep -> z in [-19.8, +19.8])
    addBox(nyt, 47.2, tRoofY + 2.4, 39.6, -2.4, nytGlassMat, tCx, tCz);
    // N–S cruciform arm (18.0m wide x 57.2m deep -> x in [-47.75, -29.75], z in [-28.6, +28.6])
    addBox(nyt, 18.0, tRoofY + 2.4, 57.2, -2.4, nytGlassMat, tNsCx, tCz);
    // Recessed central mechanical penthouse core rising inside the filigree screen (227.5m -> 233.0m)
    addBox(nyt, 17.6, 5.5, 29.0, tRoofY, nytWhiteSteelMat, tNsCx, tCz, 0, true, 0xcad2dc);

    // 3. Exposed Structural White Steel Corner Columns & Iconic Orthogonal Diagonal X-Bracing inside the 4 Corner Notches!
    for (const sx of [-1, 1]) {
      const ewX = tCx + sx * 23.6;
      const nsX = tNsCx + sx * 9.0;
      for (const sz of [-1, 1]) {
        const ewZ = tCz + sz * 19.8;
        const nsZ = tCz + sz * 28.6;
        addBox(nyt, 0.85, tRoofY + 2.4, 0.85, -2.4, nytWhiteSteelMat, ewX, ewZ, 0, true, 0xe8edf3);
        addBox(nyt, 0.85, tRoofY + 2.4, 0.85, -2.4, nytWhiteSteelMat, nsX, nsZ, 0, true, 0xe8edf3);

        // Authentic Renzo Piano orthogonal exposed steel X-bracing framing the glass walls inside each corner notch!
        addDiagridPanel(nyt, {
          pBL: [ewX, 26.0, ewZ],
          pBR: [nsX, 26.0, ewZ],
          pTL: [ewX, tRoofY, ewZ],
          pTR: [nsX, tRoofY, ewZ],
          baysX: 1,
          tiersY: 8,
          strutWidth: 0.38,
          strutDepth: 0.38,
          includeHorizBelts: true,
          beltEvery: 2,
          mat: nytWhiteSteelMat,
          castShadow: false,
          tintColor: 0xe6ecf2,
        });
        addDiagridPanel(nyt, {
          pBL: [nsX, 26.0, ewZ],
          pBR: [nsX, 26.0, nsZ],
          pTL: [nsX, tRoofY, ewZ],
          pTR: [nsX, tRoofY, nsZ],
          baysX: 1,
          tiersY: 8,
          strutWidth: 0.38,
          strutDepth: 0.38,
          includeHorizBelts: true,
          beltEvery: 2,
          mat: nytWhiteSteelMat,
          castShadow: false,
          tintColor: 0xe6ecf2,
        });
      }
    }

    // 4. RENZO PIANO'S FREESTANDING WHITE CERAMIC-ROD SUNSCREEN LATTICE SCREENS
    //    Projecting proud of all 4 primary cruciform walls & rising gracefully 21.5m ABOVE the 227.5m roof to 249.0m!
    const screenTopY = 249.0;
    const screenFaces = [
      // West (8th Ave) & East freestanding sunscreen curtains (width 39.8m along Z)
      { axis: "x", pos: tCx - 24.15, span: 39.8, cOther: tCz, yStart: 13.5 },
      { axis: "x", pos: tCx + 24.15, span: 39.8, cOther: tCz, yStart: 25.0 },
      // North (W 41st St) & South (W 40th St) freestanding sunscreen curtains (width 18.4m along X)
      { axis: "z", pos: tCz - 29.1, span: 18.4, cOther: tNsCx, yStart: 13.5 },
      { axis: "z", pos: tCz + 29.1, span: 18.4, cOther: tNsCx, yStart: 13.5 },
    ];

    for (const face of screenFaces) {
      const postCount = face.span > 30 ? 8 : 5;
      const postH = screenTopY - face.yStart;
      // Slim vertical white steel outrigger ladder frames rising straight past the roofline to 249m
      for (let i = 0; i <= postCount; i++) {
        const u = -0.5 + i / postCount;
        const off = face.cOther + u * face.span;
        if (face.axis === "x") {
          addBox(nyt, 0.34, postH, 0.24, face.yStart, nytWhiteSteelMat, face.pos, off, 0, true, 0xf2f5f9);
        } else {
          addBox(nyt, 0.24, postH, 0.34, face.yStart, nytWhiteSteelMat, off, face.pos, 0, true, 0xf2f5f9);
        }
      }
      // Rhythmic horizontal white ceramic-rod outrigger bands along the main shaft (every 16.4m / 4 stories)
      for (let y = Math.ceil(face.yStart / 16.4) * 16.4; y < tRoofY - 1; y += 16.4) {
        if (face.axis === "x") {
          addBox(nyt, 0.42, 0.26, face.span + 0.3, y, nytWhiteSteelMat, face.pos, face.cOther, 0, false, 0xf8fafc);
        } else {
          addBox(nyt, face.span + 0.3, 0.26, 0.42, y, nytWhiteSteelMat, face.cOther, face.pos, 0, false, 0xf8fafc);
        }
      }
      // ICONIC ABOVE-ROOF AIRY CERAMIC-ROD FILIGREE CROWN (227.5m -> 249.0m, progressively opening into the sky!)
      const crownRodsY = [
        228.0, 229.1, 230.2, 231.4, 232.6, 233.9, 235.3,
        236.8, 238.4, 240.1, 241.9, 243.8, 245.8, 247.5, 248.8,
      ];
      for (const cy of crownRodsY) {
        const thick = cy > 243 ? 0.24 : 0.32;
        if (face.axis === "x") {
          addBox(nyt, 0.38, thick, face.span + 0.4, cy, nytWhiteSteelMat, face.pos, face.cOther, 0, true, 0xffffff);
        } else {
          addBox(nyt, face.span + 0.4, thick, 0.38, cy, nytWhiteSteelMat, face.cOther, face.pos, 0, true, 0xffffff);
        }
      }
      // Subtle top white ceramic-screen architectural crown edge rim
      if (face.axis === "x") {
        addBox(nyt, 0.48, 0.42, face.span + 0.5, screenTopY, nytWhiteSteelMat, face.pos, face.cOther, 0, false, 0xffffff);
      } else {
        addBox(nyt, face.span + 0.5, 0.42, 0.48, screenTopY, nytWhiteSteelMat, face.cOther, face.pos, 0, false, 0xffffff);
      }
    }

    // 5. SLENDER WHITE STRUCTURAL STEEL SPIRE REACHING EXACT 318.8m!
    const spireX = -38.8;
    const spireZ = 1.8;
    // Mast base collar & 4 inclined structural steel stabilization guy-struts (233m -> 252m)
    addCyl(nyt, 1.35, 1.85, 19.0, 12, 233.0, nytWhiteSteelMat, spireX, spireZ, true, 0xf0f4f8);
    for (const [dx, dz] of [[-5.6, -5.6], [5.6, -5.6], [5.6, 5.6], [-5.6, 5.6]]) {
      addRibStrut(
        nyt,
        [spireX + dx, 232.8, spireZ + dz],
        [spireX, 250.5, spireZ],
        0.34,
        0.34,
        nytWhiteSteelMat,
        false,
        0xe8eef4
      );
    }
    // Lower tapered spire shaft (252m -> 284m), mid slender shaft (284m -> 306m), needle tip (306m -> 318.8m)
    addCyl(nyt, 0.78, 1.30, 32.0, 12, 252.0, nytWhiteSteelMat, spireX, spireZ, true, 0xf7f9fc);
    addCyl(nyt, 0.38, 0.76, 22.0, 10, 284.0, nytWhiteSteelMat, spireX, spireZ, true, 0xfbfcfd);
    addCyl(nyt, 0.12, 0.36, 12.2, 8, 306.0, nytWhiteSteelMat, spireX, spireZ, false, 0xffffff);
    // Crisp structural spire collar rings
    for (const [ry, rr] of [[254.0, 1.55], [272.0, 1.25], [292.0, 0.88]]) {
      addCyl(nyt, rr, rr, 0.65, 12, ry, nytWhiteSteelMat, spireX, spireZ, false, 0xffffff);
    }
    // Aviation warning beacon reaching exact 318.8m
    const nytBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), nytOrangeGlowMat);
    nytBeacon.position.set(spireX, 318.35, spireZ);
    nytBeacon.userData.tintColor = 0xff3b28;
    nyt.add(nytBeacon);

    // 6. 4-STORY EAST NEWSROOM PODIUM WING (x in [-14.4, +58.0], h = 24.5m) + INTERIOR BIRCH COURTYARD GARDEN
    // Perimeter glazed podium enclosing the central open-air birch garden courtyard (x in [+10..+32], z in [-11..+11])
    addBox(nyt, 25.0, 26.9, 57.2, -2.4, nytGlassMat, -2.0, 0.2);       // West connector wing
    addBox(nyt, 25.5, 26.9, 57.2, -2.4, nytGlassMat, 45.2, 0.2);       // East wing (towards 7th Ave)
    addBox(nyt, 24.0, 26.9, 17.6, -2.4, nytGlassMat, 21.6, -19.6);     // North 41st St wing
    addBox(nyt, 24.0, 26.9, 17.6, -2.4, nytGlassMat, 21.6, 20.0);      // South 40th St wing
    addParapetRim(nyt, 72.4, 57.4, 24.5, 1.4, 0.85, nytWhiteSteelMat, 21.8, 0.2, 0xf2f5f8);

    // White ceramic-rod horizontal sunscreen strips wrapping the East newsroom podium
    for (const py of [7.5, 13.5, 19.5, 24.2]) {
      addBox(nyt, 72.6, 0.30, 0.35, py, nytWhiteSteelMat, 21.8, -28.7, 0, false, 0xf6f8fb);
      addBox(nyt, 72.6, 0.30, 0.35, py, nytWhiteSteelMat, 21.8, 29.1, 0, false, 0xf6f8fb);
      addBox(nyt, 0.35, 0.30, 57.6, py, nytWhiteSteelMat, 58.15, 0.2, 0, false, 0xf6f8fb);
    }

    // Piano's Iconic Open-Air Moss & Paper-Birch Interior Garden Courtyard (x = +21.6, z = +0.2)
    addBox(nyt, 23.0, 2.2, 22.0, -1.6, nytBirchFoliageMat, 21.6, 0.2, 0, false, 0x3b6e35);
    const birchCoords = [
      [15.5, -5.0], [18.5, 3.8], [21.5, -1.8], [25.0, 5.2], [27.5, -4.5], [23.8, -6.4], [17.2, -0.5],
    ];
    for (let i = 0; i < birchCoords.length; i++) {
      const [bx, bz] = birchCoords[i];
      const bh = 9.5 + (i % 3) * 2.4;
      addCyl(nyt, 0.14, 0.20, bh, 6, 0.5, nytWhiteSteelMat, bx, bz, false, 0xf2f0eb);
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + (i % 2) * 0.6, 0), nytBirchFoliageMat);
      canopy.position.set(bx, bh + 1.0, bz);
      canopy.scale.set(1.1, 0.85, 1.1);
      canopy.userData.tintColor = i % 2 === 0 ? 0x6ba654 : 0x548f44;
      nyt.add(canopy);
    }

    // 7. RECESSED GLOWING ORANGE & WHITE 8TH AVENUE COURTYARD LOBBY & REVOLVING-DOOR MARQUEE!
    //    Mounted FLUSH onto the exact outer glass wall faces (x = -61.60 West, z = -28.60 North) so ZERO facade
    //    mullions slice through the lobby doorway and Renzo Piano's vibrant burnt-orange lobby wall gleams cleanly!
    const nyt8thGroundY = nytGroundY(-61.65, 0.0);
    const nytPortal = addGrandRevolvingPortal(nyt, -61.64, 0.0, -Math.PI * 0.5, 17.5, 11.8, {
      frameMat: nytWhiteSteelMat,
      frameTint: 0xebeff4,
      surroundMat: nytWhiteSteelMat,
      surroundTint: 0xe3e8ee,
      accentMat: nytWhiteSteelMat,
      accentTint: 0xd0d8e0,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.0,
      canopyY: 4.3,
    });
    nytPortal.position.y = nyt8thGroundY;
    // Iconic vibrant Piano burnt-orange glowing interior lobby wall recessed inside vestibule behind transom glass!
    addBox(nyt, 0.16, 10.4, 14.4, nyt8thGroundY + 0.12, nytOrangeGlowMat, -61.96, 0.0, 0, false, 0xf2642a);
    addBox(nyt, 0.18, 0.42, 14.8, nyt8thGroundY + 10.55, nytOrangeGlowMat, -62.02, 0.0, 0, false, 0xfff5e4);
    // Flanking proud burnt-orange Piano gallery glow panels framing the 8th Ave streetfront
    for (const sz of [-10.8, 10.8]) {
      addBox(nyt, 0.22, 10.6, 3.2, nyt8thGroundY + 0.15, nytOrangeGlowMat, -61.72, sz, 0, false, 0xe85a22);
    }

    // Secondary 41st Street Newsroom / Auditorium Portal (mounted FLUSH on z = -28.60!)
    const nyt41Portal = addGrandRevolvingPortal(nyt, tNsCx, -28.64, Math.PI, 10.4, 8.2, {
      frameMat: nytWhiteSteelMat,
      surroundMat: nytWhiteSteelMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.4,
      canopyY: 3.8,
    });
    nyt41Portal.position.y = nytGroundY(tNsCx, -28.65);
  }

  // =========================================================================
  // 2. MOYNIHAN TRAIN HALL / JAMES A. FARLEY BUILDING (421 8th Ave — 35.0m!)
  //    McKim, Mead & White (1914) + SOM Skylights (2021) | BIN: 1084820
  //    Verified Footprint X:[-114.22..+114.35] Z:[-59.39..+58.41] (8th Ave = +X!)
  //    Target Budget: 4 DC (Beaux-Arts Granite Facade, Granite Trim/20 Cols, Skylight Glass, Steel/Bronze)
  // =========================================================================
  {
    const MF_LAT = 40.751542;
    const MF_LON = -73.995891;
    const MF_ROT = -0.507958;
    const mf = placeAt(MF_LAT, MF_LON, MF_ROT);
    mf.name = "Moynihan_Train_Hall_Farley";
    mf.userData = { heroBin: 1084820, heroName: "Moynihan Train Hall (James A. Farley Building)" };

    const mfOrigin = latLonToLocal(MF_LAT, MF_LON);
    const mfGroundY = (lx, lz) => sampleLocalGroundY(mfOrigin, mf.position.y, MF_ROT, lx, lz, true);

    // DC 1: Carved Milford Pink-Grey Beaux-Arts Granite Trim, 20 Corinthian Columns, Cornice & Grand Steps
    const mfStoneMat = createWeatheredStoneMaterial({
      color: 0xe6ddd0,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.62,
      blockW: 1.85,
      blockH: 0.72,
      seed: 52.1,
      vertexColors: true,
    });

    // DC 2: Beaux-Arts Milford Granite & Tall Arched Window Facade Texture
    const mfFacadeTex = makeFacadeTexture({
      bg: "#ddd4c6",
      win: "#28394a",
      winDeep: "#16212d",
      mullion: "#cdc3b2",
      sill: "#eee7da",
      cols: 8,
      rows: 6,
      winW: 0.50,
      winH: 0.66,
      arched: "semicircular",
      verticalRibs: true,
      ribWidth: 0.16,
      seedOffset: 52,
    });
    const mfFacadeEm = makeFacadeTexture({
      lit: "#ffe09a",
      cols: 8,
      rows: 6,
      winW: 0.50,
      winH: 0.66,
      arched: "semicircular",
      isEmissive: true,
      seedOffset: 52,
    });
    const mfFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: mfFacadeTex,
      emissive: 0xffd990,
      emissiveMap: mfFacadeEm,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.64,
      metricTile: [28.0, 26.0],
      roofMat: mfStoneMat,
      nightEmissives,
      baseIntensity: 1.20,
      seed: 52.2,
    });

    // DC 3: Soaring SOM Catenary Skylight Glass with Warm Glowing Train Hall Interior
    const mfSkylightGlassMat = createImperfectGlassMaterial({
      color: 0xcde4f4,
      emissive: 0xffd584,
      roughness: 0.08,
      metalness: 0.54,
      envMapIntensity: 1.70,
      paneW: 2.2,
      paneH: 2.8,
      rollerWave: 0.80,
      iridescence: 0.34,
      nightEmissives,
      dayBase: 0.24,
      baseIntensity: 2.05,
      seed: 52.3,
      vertexColors: true,
    });

    // DC 4: Dark Architectural Steel Skylight Trusses & Classical Bronze Portal/Handrail Metalwork
    const mfSteelBronzeMat = createPatinaMetalMaterial({
      color: 0x565047,
      roughness: 0.32,
      metalness: 0.78,
      patina: 0.14,
      patinaColor: 0x4e7466,
      envMapIntensity: 1.24,
      seed: 52.4,
      vertexColors: true,
    });

    // Sample exact sloped 8th Avenue sidewalk across the full 84m Grand Staircase (zero floating cliff!)
    const sw8North = mfGroundY(112.8, -42.0);
    const sw8Center = mfGroundY(112.8, 0.0);
    const sw8South = mfGroundY(112.8, 42.0);
    const stepsBottomY = Math.min(sw8North, sw8Center, sw8South) - 0.12;
    const porticoY = Math.max(sw8North, sw8Center, sw8South) + 2.75;
    const mfNumSteps = Math.max(12, Math.round((porticoY - stepsBottomY) / 0.22));
    const mfStepRise = (porticoY - stepsBottomY) / mfNumSteps;

    // 1. Sub-foundation dark-granite aprons spanning full 228m x 114m superblock (-3.4m to handle 8th->9th Ave slope!)
    addFoundationApron(mf, 224.0, 111.8, -1.0, 0.2, -3.4, 0.10);

    // 2. EAST 1914 FARLEY PALACE PERIMETER WINGS ENCLOSING MOYNIHAN TRAIN HALL COURTYARD (x in [+14..+105])
    const palaceTopY = 26.8;
    // East 8th Ave recessed loggia headhouse behind the 20 Corinthian columns (x = +87.5 .. +104.5)
    addBox(mf, 17.0, palaceTopY + 3.4, 112.4, -3.4, mfFacadeMat, 96.0, 0.2);
    // North (W 33rd St) & South (W 31st St) East-Palace flanking wings framing the central Train Hall courtyard
    addBox(mf, 74.0, palaceTopY + 3.4, 21.0, -3.4, mfFacadeMat, 51.0, -45.5);
    addBox(mf, 74.0, palaceTopY + 3.4, 21.0, -3.4, mfFacadeMat, 51.0, 45.8);
    // West transverse dividing spine separating Moynihan Train Hall from the 1934 West Annex (x = +14..+37)
    addBox(mf, 23.0, palaceTopY + 3.4, 110.2, -3.4, mfFacadeMat, 25.5, 1.0);

    // Projecting Monumental 8th Ave North & South Corner Pavilions (x = +99.5..+113.0, z = ±43.5..±56.5)
    for (const pz of [-49.8, 49.6]) {
      addBox(mf, 13.6, palaceTopY + 3.4, 14.0, -3.4, mfFacadeMat, 105.8, pz);
      // Rusticated ground-level corner stone plinth & grand Beaux-Arts corner piers
      addBox(mf, 14.2, 5.2, 14.4, -1.2, mfStoneMat, 105.8, pz, 0, true, 0xd4cab9);
      // Iconic stepped classical granite pyramidal roof crowning each 8th Ave corner pavilion (to 31.2m!)
      addLoftedPrism(
        mf,
        [
          [99.2, palaceTopY + 0.6, pz - 6.8],
          [112.4, palaceTopY + 0.6, pz - 6.8],
          [112.4, palaceTopY + 0.6, pz + 6.8],
          [99.2, palaceTopY + 0.6, pz + 6.8],
        ],
        [
          [103.4, 31.2, pz - 2.6],
          [108.2, 31.2, pz - 2.6],
          [108.2, 31.2, pz + 2.6],
          [103.4, 31.2, pz + 2.6],
        ],
        mfStoneMat,
        true,
        0xdfd6c6
      );
    }

    // 3. TOWERING 20-COLUMN CORINTHIAN COLONNADE ALONG 8TH AVENUE (+X = 108.6, z in [-41.4 .. +40.8])!
    //    McKim, Mead & White's longest unbroken Corinthian colonnade in the world!
    const colCount = 20;
    const colZStart = -41.2;
    const colZEnd = 40.6;
    const colBaseY = porticoY;
    const colShaftH = 16.2;
    // Continuous stylobate platform supporting the 20 columns
    addBox(mf, 8.6, porticoY + 3.4, 85.4, -3.4, mfStoneMat, 106.2, -0.3, 0, true, 0xcfc5b5);

    // Warm recessed colonnade loggia glow bays behind the 20 columns
    for (let i = 0; i < 9; i++) {
      const gz = -36.0 + i * 9.0;
      addBox(mf, 0.5, 11.8, 4.4, porticoY + 5.8, mfSkylightGlassMat, 104.2, gz, 0, false, 0xf8e6c2);
      addBox(mf, 0.35, 12.2, 0.35, porticoY + 5.6, mfSteelBronzeMat, 104.45, gz, 0, false, 0x3b352e);
    }

    for (let i = 0; i < colCount; i++) {
      const cz = colZStart + (i / (colCount - 1)) * (colZEnd - colZStart);
      // Molded square Attic base plinth
      addBox(mf, 2.25, 1.15, 2.25, colBaseY, mfStoneMat, 108.6, cz, 0, true, 0xddd4c4);
      // Towering fluted Corinthian granite column shaft (16.2m tall!)
      addCyl(mf, 0.72, 0.86, colShaftH, 14, colBaseY + 1.15, mfStoneMat, 108.6, cz, true, 0xe8e0d2);
      // Sculpted Corinthian capital bell + square abacus block
      addCyl(mf, 1.06, 0.76, 0.85, 12, colBaseY + 1.15 + colShaftH, mfStoneMat, 108.6, cz, true, 0xeee7da);
      addBox(mf, 2.32, 0.55, 2.32, colBaseY + 2.0 + colShaftH, mfStoneMat, 108.6, cz, 0, true, 0xf0e9dc);
    }

    // Monumental Carved Architrave, Inscribed Postal Creed Frieze, Projecting Dentil Cornice & Roof Balustrade!
    const entabY = colBaseY + 2.55 + colShaftH;
    // Proud entablature crowning the 20-column 8th Ave portico
    addBox(mf, 10.6, 2.25, 113.8, entabY, mfStoneMat, 107.0, 0.0, 0, true, 0xe8e0d2);
    // Projecting overhanging classical dentil cornice
    addBox(mf, 11.8, 0.95, 114.8, entabY + 2.25, mfStoneMat, 107.2, 0.0, 0, true, 0xf2ece0);
    // Classical parapet attic crowning the 8th Ave frieze
    addBox(mf, 3.2, 2.4, 85.0, entabY + 3.2, mfStoneMat, 108.0, -0.3, 0, true, 0xe4dcd0);

    // 4. FULL-WIDTH MONUMENTAL 8TH AVENUE GRANITE GRAND STAIRCASE (`addClassicalMonumentSteps`, ZERO CLIFF!)
    //    Fits strictly inside DoITT edge (+114.35): starts at x=107.3, landing=0.8, steps run=4.6m -> newels at +113.7!
    const mfStepDepth = Math.min(0.40, Math.max(0.28, 4.5 / mfNumSteps));
    addClassicalMonumentSteps(mf, 107.3, -0.3, Math.PI * 0.5, 81.0, mfNumSteps, mfStepDepth, mfStepRise, {
      baseY: stepsBottomY,
      stoneMat: mfStoneMat,
      stoneTint: 0xd0c6b6,
      portalMat: mfStoneMat,
      portalTint: 0xe6ded0,
      bronzeMat: mfSteelBronzeMat,
      bronzeTint: 0x423a30,
      cheekWidth: 1.45,
      cheekMinHeightPos: Math.max(1.35, sw8North - stepsBottomY + 1.15),
      cheekMinHeightNeg: Math.max(1.35, sw8South - stepsBottomY + 1.15),
      sidewalkYAtLocalX: (rx) => mfGroundY(112.8, -0.3 - rx) - stepsBottomY,
      landingDepth: 0.80,
      portalZ: -3.2,
      portalCount: 5,
      portalSpacing: 16.0,
      portalWidth: 4.8,
      portalHeight: 5.2,
      archStyle: "semicircular",
    });

    // 5. SOARING CENTRAL MOYNIHAN TRAIN HALL CATENARY-ARCHED GLASS-AND-STEEL SKYLIGHT DOMES (SOM 2021!)
    //    Spans the vast central Farley postal courtyard (x in [+37..+87.5], z in [-35.8..+35.0])!
    // Warm glowing Train Hall concourse floor & luminous clerestory box directly beneath the 4 catenary vaults
    addBox(mf, 51.0, 22.8, 71.0, -2.0, mfStoneMat, 62.2, -0.4, 0, true, 0xc9beae);
    // Warm glowing train-hall interior chamber top & clerestory ribbon visible through the skylights
    addBox(mf, 49.4, 3.8, 69.2, 20.8, mfSkylightGlassMat, 62.2, -0.4, 0, false, 0xffe4aa);
    // Raised monumental dark-steel Pratt roof truss perimeter frame supporting the 4 catenary domes
    addParapetRim(mf, 50.8, 70.8, 24.4, 1.4, 1.1, mfSteelBronzeMat, 62.2, -0.4, 0x353a42);
    // 3 monumental transverse steel Pratt arch-trusses dividing the 4 catenary skylight bays
    for (const tz of [-17.8, -0.4, 17.0]) {
      addBox(mf, 50.4, 2.2, 1.25, 23.8, mfSteelBronzeMat, 62.2, tz, 0, true, 0x32373f);
    }
    // 4 Soaring Stepped Catenary-Arched Glass & Steel Skylight Domes (central bays soaring to EXACT 35.0m!)
    const vaultSpecs = [
      { cz: -26.5, spanZ: 16.6, rise: 7.4 },  // North bay -> 32.0m
      { cz: -9.1,  spanZ: 16.8, rise: 10.4 }, // Center-North grand catenary vault -> 35.0m EXACT!
      { cz: 8.3,   spanZ: 16.8, rise: 10.4 }, // Center-South grand catenary vault -> 35.0m EXACT!
      { cz: 25.7,  spanZ: 16.6, rise: 7.4 },  // South bay -> 32.0m
    ];
    for (const vs of vaultSpecs) {
      addCatenarySkylightBay(mf, {
        cx: 62.2,
        cz: vs.cz,
        spanX: 48.6,
        spanZ: vs.spanZ,
        ySpring: 24.6,
        archRise: vs.rise,
        segsX: 10,
        segsZ: 6,
        glassMat: mfSkylightGlassMat,
        steelMat: mfSteelBronzeMat,
        addRibStrut,
      });
    }

    // Sloped Beaux-Arts stone/terracotta cornice-hip roofs framing the East Palace courtyard perimeter (h -> 31.8m)
    addParapetRim(mf, 88.0, 112.0, palaceTopY, 2.4, 2.0, mfStoneMat, 60.0, 0.2, 0xe2d9ca);
    addBox(mf, 78.0, 3.8, 8.5, palaceTopY, mfStoneMat, 62.0, -44.5, 0, true, 0xc5bba8);
    addBox(mf, 78.0, 3.8, 8.5, palaceTopY, mfStoneMat, 62.0, 44.5, 0, true, 0xc5bba8);

    // 6. 1934 WESTERN ANNEX EXTENDING TO 9TH AVENUE (x in [-113.0..+14.0], honoring real W 33rd St service notch!)
    // Main West Annex block (x in [-113.0 .. -10.0], full depth z in [-56.0 .. +56.4])
    addBox(mf, 103.0, 26.2 + 3.4, 112.4, -3.4, mfFacadeMat, -61.5, 0.2);
    // Connecting bridge block between West Annex & East Palace (respecting real DoITT North notch at x = -10..+14!)
    addBox(mf, 24.4, 26.2 + 3.4, 108.6, -3.4, mfFacadeMat, 2.0, 2.1);
    addBox(mf, 103.8, 1.4, 113.2, 25.0, mfStoneMat, -61.5, 0.2, 0, true, 0xede6d9);
    addParapetRim(mf, 103.0, 112.4, 26.4, 2.2, 1.6, mfStoneMat, -61.5, 0.2, 0xe5ddd0);

    // West Annex stepped penthouse & glazed roof skylight clerestory matching real OSM massing (h = 33.8m)
    addBox(mf, 56.0, 7.2, 54.0, 26.2, mfStoneMat, -60.0, 0.0, 0, true, 0xd8cfc0);
    addBox(mf, 36.0, 4.2, 16.0, 29.8, mfSkylightGlassMat, -62.0, 0.0, 0, false, 0xd6eaf8);
    // Rhythmic classical Beaux-Arts engaged stone pilasters along 9th Avenue (-X = -113.1), W 33rd St (-Z), & W 31st St (+Z)
    for (let pz = -48.0; pz <= 48.0; pz += 8.0) {
      addBox(mf, 1.0, 18.2, 1.4, 6.8, mfStoneMat, -113.0, pz, 0, true, 0xe8e0d2);
    }
    for (let px = -102.0; px <= 96.0; px += 12.0) {
      const inSidePortalBay = px > 52.0 && px < 72.0;
      if (!inSidePortalBay) {
        if (px < -14 || px > 18) {
          addBox(mf, 1.4, 18.2, 1.0, 6.8, mfStoneMat, px, -56.1, 0, true, 0xe8e0d2);
        }
        addBox(mf, 1.4, 18.2, 1.0, 6.8, mfStoneMat, px, 56.4, 0, true, 0xe8e0d2);
      }
    }

    // Modern SOM Moynihan Train Hall Street-Level Entrances FLUSH on W 33rd St (-56.0) & W 31st St (+56.3)!
    const mf33Portal = addGrandRevolvingPortal(mf, 62.0, -56.04, Math.PI, 14.4, 9.6, {
      frameMat: mfSteelBronzeMat,
      frameTint: 0x3b3834,
      surroundMat: mfStoneMat,
      surroundTint: 0xe2d9ca,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.4,
      canopyY: 4.1,
    });
    mf33Portal.position.y = mfGroundY(62.0, -56.2);

    const mf31Portal = addGrandRevolvingPortal(mf, 62.0, 56.34, 0, 14.4, 9.6, {
      frameMat: mfSteelBronzeMat,
      frameTint: 0x3b3834,
      surroundMat: mfStoneMat,
      surroundTint: 0xe2d9ca,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.4,
      canopyY: 4.1,
    });
    mf31Portal.position.y = mfGroundY(62.0, 56.6);
  }

  // =========================================================================
  // 3. ONE WORLDWIDE PLAZA (825 8th Avenue — SOM / David Childs, 237.1m!)
  //    Verified BIN: 1076203 | Footprint X:[-44.40..+44.28] Z:[-30.68..+30.93]
  //    Target Budget: 4 DC (Salmon Brick Facade, Granite/Limestone, Verdigris Copper Pyramid, Diamond Lantern)
  // =========================================================================
  {
    const WWP_LAT = 40.762243;
    const WWP_LON = -73.986952;
    const WWP_ROT = -0.510355;
    const wwp = placeAt(WWP_LAT, WWP_LON, WWP_ROT);
    wwp.name = "One_Worldwide_Plaza";
    wwp.userData = { heroBin: 1076203, heroName: "One Worldwide Plaza" };

    const wwpOrigin = latLonToLocal(WWP_LAT, WWP_LON);
    const wwpGroundY = (lx, lz) => sampleLocalGroundY(wwpOrigin, wwp.position.y, WWP_ROT, lx, lz, true);

    // DC 1: Warm Pink-Buff Granite Base, Precast Limestone Trim & Postmodern Belt Courses
    const wwpGraniteMat = createWeatheredStoneMaterial({
      color: 0xe6d5c1,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.56,
      blockW: 1.6,
      blockH: 0.65,
      seed: 53.1,
      vertexColors: true,
    });

    // DC 2: Iconic Warm Salmon-Brick & Precast-Limestone Postmodern Punched-Window Shaft
    const wwpBrickTex = makeFacadeTexture({
      bg: "#c77d64",
      win: "#253e46",
      winDeep: "#15252b",
      mullion: "#d8c3ac",
      sill: "#ead9c4",
      cols: 8,
      rows: 14,
      winW: 0.52,
      winH: 0.58,
      verticalRibs: true,
      ribWidth: 0.14,
      horizontalBands: true,
      seedOffset: 53,
    });
    const wwpBrickEm = makeFacadeTexture({
      lit: "#ffe2a2",
      cols: 8,
      rows: 14,
      winW: 0.52,
      winH: 0.58,
      isEmissive: true,
      seedOffset: 53,
    });
    const wwpBrickMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: wwpBrickTex,
      emissive: 0xffd996,
      emissiveMap: wwpBrickEm,
      roughness: 0.82,
      metalness: 0.04,
      weathering: 0.62,
      blockW: 0.55,
      blockH: 0.25,
      metricTile: [22.0, 50.0],
      roofMat: wwpGraniteMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 53.2,
    });

    // DC 3: Iconic Verdigris-Patinated Green Copper Stepped Pyramid Roof!
    const wwpCopperMat = createPatinaMetalMaterial({
      color: 0x5ca88e,
      roughness: 0.38,
      metalness: 0.44,
      patina: 0.88,
      patinaColor: 0x48947b,
      envMapIntensity: 1.05,
      seed: 53.3,
      vertexColors: true,
    });

    // DC 4: Glowing White Frosted-Glass & Steel Rooftop Lantern ("David's Diamond") + Portal Glass!
    const wwpLanternMat = createImperfectGlassMaterial({
      color: 0xf7f5ee,
      emissive: 0xfff0cc,
      roughness: 0.12,
      metalness: 0.38,
      envMapIntensity: 1.48,
      paneW: 1.8,
      paneH: 2.4,
      rollerWave: 0.65,
      iridescence: 0.28,
      nightEmissives,
      dayBase: 0.26,
      baseIntensity: 2.40,
      seed: 53.4,
      vertexColors: true,
    });

    // 1. Sub-foundation apron strictly inside DoITT footprint (88.0m x 60.8m)
    addFoundationApron(wwp, 87.4, 60.4, 0, 0.1);

    // 2. RUSTICATED PINK-GRANITE BASE PODIUM (0m -> 30m) matching corner-notched DoITT plan!
    // Corner low podium wings (h = 21m, X:[-43.0..+43.0], Z:[-29.4..+29.6])
    addBox(wwp, 85.8, 23.4, 59.0, -2.4, wwpGraniteMat, 0, 0.1, 0, true, 0xcba892);
    // Molded granite podium cornice belt at y = 21m
    addBox(wwp, 86.6, 1.35, 59.8, 20.6, wwpGraniteMat, 0, 0.1, 0, true, 0xe4d2be);
    // Bowed central E–W & N–S granite base projections rising to 30.5m
    addBox(wwp, 86.2, 32.9, 26.0, -2.4, wwpGraniteMat, 0, 0.1, 0, true, 0xd8b8a2);
    addBox(wwp, 32.0, 32.9, 59.4, -2.4, wwpGraniteMat, 0, 0.1, 0, true, 0xd8b8a2);
    addParapetRim(wwp, 86.4, 26.4, 30.5, 1.5, 1.1, wwpGraniteMat, 0, 0.1, 0xe8d8c6);
    addParapetRim(wwp, 32.4, 59.6, 30.5, 1.5, 1.1, wwpGraniteMat, 0, 0.1, 0xe8d8c6);

    // 3. STEPPED WARM SALMON-BRICK POSTMODERN WINGS & MAIN SQUARE SHAFT (30m -> 192m)
    // Authentic SOM stepped East & West shoulders (matching OSM heights 55m, 68m, 76m!)
    addBox(wwp, 76.2, 25.0, 37.8, 30.5, wwpBrickMat, 0, 0.1);   // -> 55.5m
    addParapetRim(wwp, 76.6, 38.2, 55.3, 1.2, 1.0, wwpGraniteMat, 0, 0.1, 0xe5d4c0);
    addBox(wwp, 71.2, 13.0, 34.0, 55.5, wwpBrickMat, 0, 0.1);   // -> 68.5m
    addParapetRim(wwp, 71.6, 34.4, 68.3, 1.2, 1.0, wwpGraniteMat, 0, 0.1, 0xe5d4c0);
    addBox(wwp, 66.2, 8.0, 29.0, 68.5, wwpBrickMat, 0, 0.1);    // -> 76.5m
    addParapetRim(wwp, 66.6, 29.4, 76.3, 1.2, 1.0, wwpGraniteMat, 0, 0.1, 0xe5d4c0);

    // Main stately square salmon-brick shaft (52.4m x 52.4m, y = 30.5m -> 168.0m)
    addBox(wwp, 52.4, 137.5, 52.4, 30.5, wwpBrickMat, 0, 0.1);
    // Crisp projecting precast-limestone horizontal belt courses & notched corner stone piers!
    for (const by of [76.5, 118.0, 167.2]) {
      addBox(wwp, 53.6, 1.45, 53.6, by, wwpGraniteMat, 0, 0.1, 0, true, 0xe8d9c7);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(wwp, 4.2, 137.5, 4.2, 30.5, wwpGraniteMat, sx * 24.4, 0.1 + sz * 24.4, 0, true, 0xd8c2ac);
      }
    }

    // Upper setback postmodern belvedere shoulder (43.8m x 43.8m, y = 168.0m -> 192.5m)
    addBox(wwp, 43.8, 24.5, 43.8, 168.0, wwpBrickMat, 0, 0.1);
    // Deep recessed postmodern arched top attic windows & monumental granite cornice at 192.5m
    for (const side of [-1, 1]) {
      addBox(wwp, 1.0, 7.6, 16.0, 181.0, wwpLanternMat, side * 21.8, 0.1, 0, false, 0xb8d4e0);
      addBox(wwp, 16.0, 7.6, 1.0, 181.0, wwpLanternMat, 0, 0.1 + side * 21.8, 0, false, 0xb8d4e0);
    }
    addBox(wwp, 45.6, 2.2, 45.6, 191.2, wwpGraniteMat, 0, 0.1, 0, true, 0xeadbc9);
    addParapetRim(wwp, 44.8, 44.8, 193.4, 1.8, 1.2, wwpGraniteMat, 0, 0.1, 0xe4d4c0);

    // 4. ICONIC VERDIGRIS-PATINATED GREEN COPPER STEPPED PYRAMID ROOF (193.4m -> 223.8m)!
    //    3 dramatic stepped copper pyramid tiers with crisp vertical step reveals & corner hip seams
    const pyrTiers = [
      { y0: 193.4, y1: 204.2, r0: 21.8, r1: 15.8 },
      { y0: 204.2, y1: 205.6, r0: 15.8, r1: 15.8 }, // Crisp horizontal copper step reveal
      { y0: 205.6, y1: 215.2, r0: 15.4, r1: 10.6 },
      { y0: 215.2, y1: 216.4, r0: 10.6, r1: 10.6 }, // Second horizontal copper step reveal
      { y0: 216.4, y1: 223.8, r0: 10.2, r1: 6.5 },
    ];
    for (const pt of pyrTiers) {
      addLoftedPrism(
        wwp,
        [
          [-pt.r0, pt.y0, 0.1 - pt.r0],
          [pt.r0, pt.y0, 0.1 - pt.r0],
          [pt.r0, pt.y0, 0.1 + pt.r0],
          [-pt.r0, pt.y0, 0.1 + pt.r0],
        ],
        [
          [-pt.r1, pt.y1, 0.1 - pt.r1],
          [pt.r1, pt.y1, 0.1 - pt.r1],
          [pt.r1, pt.y1, 0.1 + pt.r1],
          [-pt.r1, pt.y1, 0.1 + pt.r1],
        ],
        wwpCopperMat,
        true,
        0x5ca88e
      );
    }
    // Crisp copper corner hip ribs accentuating the stepped green pyramid silhouette
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      addRibStrut(
        wwp,
        [sx * 21.8, 193.4, 0.1 + sz * 21.8],
        [sx * 6.5, 223.8, 0.1 + sz * 6.5],
        0.58,
        0.58,
        wwpCopperMat,
        false,
        0x4b8f77
      );
    }

    // 5. GLOWING WHITE GLASS-AND-STEEL ROOFTOP LANTERN — "DAVID'S DIAMOND" (223.8m -> 237.1m EXACT!)
    // Lantern glazed cubic drum (11.8m x 11.8m, 223.8m -> 229.6m)
    addBox(wwp, 11.6, 5.8, 11.6, 223.8, wwpLanternMat, 0, 0.1, 0, true, 0xfffaf0);
    // Glowing 4-sided crystal glass pyramid crowning David's Diamond to EXACT 237.1m!
    addLoftedPrism(
      wwp,
      [
        [-5.8, 229.6, 0.1 - 5.8],
        [5.8, 229.6, 0.1 - 5.8],
        [5.8, 229.6, 0.1 + 5.8],
        [-5.8, 229.6, 0.1 + 5.8],
      ],
      [
        [-0.25, 237.1, 0.1 - 0.25],
        [0.25, 237.1, 0.1 - 0.25],
        [0.25, 237.1, 0.1 + 0.25],
        [-0.25, 237.1, 0.1 + 0.25],
      ],
      wwpLanternMat,
      true,
      0xffffff
    );
    // Crisp white architectural lantern corner mullions & pyramid hip ribs
    addBox(wwp, 12.2, 0.48, 12.2, 229.4, wwpGraniteMat, 0, 0.1, 0, false, 0xf5f2ea);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      addBox(wwp, 0.55, 5.8, 0.55, 223.8, wwpGraniteMat, sx * 5.85, 0.1 + sz * 5.85, 0, false, 0xf2efe6);
      addRibStrut(
        wwp,
        [sx * 5.85, 229.6, 0.1 + sz * 5.85],
        [0, 236.85, 0.1],
        0.38,
        0.38,
        wwpGraniteMat,
        false,
        0xf5f2ea
      );
    }

    // 6. 8TH AVENUE (+X = +43.1) & WEST PLAZA (-X = -43.1) GRAND ARCHED POSTMODERN PORTALS!
    //    Mounted FLUSH onto the exact ±43.10 granite wall faces so the monumental granite archways, luminous arched
    //    fanlights, recessed lobbies, and revolving doors sit 100% proud & unobstructed!
    for (const [side, rotY] of [[1, Math.PI * 0.5], [-1, -Math.PI * 0.5]]) {
      const wallX = side * 43.14;
      const gY = wwpGroundY(wallX, 0.1);
      // Grand revolving-door lobby entrance mounted FLUSH onto the ±43.10 granite wall
      const wwpPortal = addGrandRevolvingPortal(wwp, wallX, 0.1, rotY, 13.0, 9.0, {
        frameMat: wwpGraniteMat,
        frameTint: 0x6e5a46,
        surroundMat: wwpGraniteMat,
        surroundTint: 0xd9c2ad,
        style: "deco",
        revolvingCount: 2,
        canopyDepth: 2.4,
        canopyY: 4.1,
      });
      wwpPortal.position.y = gY;

      // Towering monumental semicircular rusticated granite archway projecting cleanly from the ±43.10 wall
      const archMesh = new THREE.Mesh(makeSemicircularArchGeo(7.5, 5.7, 2.0), wwpGraniteMat);
      archMesh.rotation.y = rotY;
      archMesh.position.set(side * 44.08, gY + 8.85, 0.1);
      archMesh.userData.tintColor = 0xe4d2be;
      archMesh.castShadow = true;
      wwp.add(archMesh);

      // Luminous arched transom fanlight glazing tucked cleanly inside the projecting granite arch (proud of ±43.10 wall!)
      const fanMesh = new THREE.Mesh(makeSemicircularArchGeo(5.75, 0, 0.28), wwpLanternMat);
      fanMesh.rotation.y = rotY;
      fanMesh.position.set(side * 43.52, gY + 8.85, 0.1);
      fanMesh.userData.tintColor = 0xffe9bc;
      wwp.add(fanMesh);

      // Crisp radial bronze-tinted mullions across the arched fanlight
      for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
        addRibStrut(
          wwp,
          [side * 43.72, gY + 8.85, 0.1],
          [side * 43.72, gY + 8.85 + Math.sin(ang) * 5.7, 0.1 + Math.cos(ang) * 5.7],
          0.16,
          0.16,
          wwpGraniteMat,
          false,
          0x6b5642
        );
      }
    }
  }

  // =========================================================================
  // 4. 55 HUDSON YARDS (550 W 34th Street — Kohn Pedersen Fox, 237.7m!)
  //    Verified BIN: 1089412 | Exact 5-Vertex DoITT Trapezoid Footprint
  //    Target Budget: 4 DC (Oversized Loft Glass, Charcoal-Gunmetal Cast-Iron Grid, Bronze Marquee, Terrace Greens)
  // =========================================================================
  {
    const HY55_LAT = 40.755225;
    const HY55_LON = -74.001776;
    const HY55_ROT = -0.507142;
    const hy55 = placeAt(HY55_LAT, HY55_LON, HY55_ROT);
    hy55.name = "55_Hudson_Yards";
    hy55.userData = { heroBin: 1089412, heroName: "55 Hudson Yards" };

    const hy55Origin = latLonToLocal(HY55_LAT, HY55_LON);
    const hy55GroundY = (lx, lz) => sampleLocalGroundY(hy55Origin, hy55.position.y, HY55_ROT, lx, lz, true);

    // DC 1: KPF Signature Matte Charcoal-Gunmetal Cast-Iron-Inspired Architectural Steel Grid
    const hy55GunmetalMat = createPatinaMetalMaterial({
      color: 0x2c3138,
      roughness: 0.42,
      metalness: 0.72,
      patina: 0.0,
      envMapIntensity: 1.15,
      seed: 54.1,
      vertexColors: true,
    });

    // DC 2: Deep Recessed Oversized Floor-to-Ceiling Loft Glazing (Real-World Imperfect Glass!)
    const hy55GlassTex = makeFacadeTexture({
      bg: "#262b32",
      win: "#3f5f7a",
      winDeep: "#1e3244",
      mullion: "#30363f",
      sill: "#383f49",
      spandrelTint: "#23282e",
      cols: 6,
      rows: 10,
      winW: 0.80,
      winH: 0.78,
      verticalRibs: true,
      ribWidth: 0.13,
      horizontalBands: true,
      glassVariance: 1.05,
      rainStreaks: 0.20,
      seedOffset: 54,
    });
    const hy55GlassEm = makeFacadeTexture({
      lit: "#ffebbf",
      cols: 6,
      rows: 10,
      winW: 0.80,
      winH: 0.78,
      isEmissive: true,
      seedOffset: 54,
    });
    const hy55GlassPbr = makeFacadePbrMap({
      cols: 6,
      rows: 10,
      winW: 0.80,
      winH: 0.78,
      matRough: 0.44,
      matMetal: 0.70,
      winRough: 0.06,
      winMetal: 0.64,
    });
    const hy55GlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: hy55GlassTex,
      emissive: 0xffe8b8,
      emissiveMap: hy55GlassEm,
      roughnessMap: hy55GlassPbr,
      metalnessMap: hy55GlassPbr,
      roughness: 0.06,
      metalness: 0.62,
      envMapIntensity: 1.78,
      paneW: 3.1,
      paneH: 4.3,
      rollerWave: 1.10,
      iridescence: 0.44,
      metricTile: [18.6, 43.0],
      roofMat: hy55GunmetalMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 54.2,
    });

    // DC 3: Warm Architectural Bronze-Steel Marquee & Lobby Trim Accent (11th Ave Grand Marquee!)
    const hy55BronzeMat = createPatinaMetalMaterial({
      color: 0x765d42,
      roughness: 0.28,
      metalness: 0.82,
      patina: 0.06,
      envMapIntensity: 1.32,
      seed: 54.3,
      vertexColors: true,
    });

    // DC 4: Shared foliage material for the crisp 10th-floor landscaped setback terrace
    const hy55TerraceGreenMat = mats.foliage;

    // 1. Exact 5-vertex DoITT footprint polygon (inset 0.4m so 100% strictly inside DoITT boundary!)
    const hy55PodPts = [
      [-28.85, -27.75],
      [32.55, -28.18],
      [26.45, 16.45],
      [26.35, 29.05],
      [-29.20, 29.10],
    ];
    addFoundationShapeApron(hy55, hy55PodPts, 0.22, 0, 0, -2.4, 0.06);

    // 10-Story Sculpted Trapezoidal Podium Base (y = -2.4m -> 46.5m)
    addPolyExtrude(hy55, hy55PodPts, -2.4, 48.9, hy55GlassMat, true);

    // Proud 3D matte charcoal-gunmetal architectural steel columns & slab spandrels wrapping the 10-story podium!
    // Keeps BOTH the 11th Ave (-X, edge 4) & W 34th St (-Z, edge 0) double-height lobby bays 100% column-free!
    for (let i = 0; i < hy55PodPts.length; i++) {
      const a = hy55PodPts[i];
      const b = hy55PodPts[(i + 1) % hy55PodPts.length];
      const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const colsOnEdge = Math.max(4, Math.round(edgeLen / 7.2));
      for (let k = 0; k <= colsOnEdge; k++) {
        const t = k / colsOnEdge;
        const cx = a[0] + (b[0] - a[0]) * t;
        const cz = a[1] + (b[1] - a[1]) * t;
        const in11thLobby = i === 4 && cz > -8.6 && cz < 9.6;
        const in34thLobby = i === 0 && cx > -5.2 && cx < 8.2;
        const colYBot = in11thLobby ? 12.0 : in34thLobby ? 10.6 : -2.4;
        const colH = 46.5 - colYBot;
        addBox(hy55, 0.85, colH, 0.85, colYBot, hy55GunmetalMat, cx, cz, 0, true, 0x262b32);
      }
      // Crisp horizontal podium spandrel fascia ribs along each trapezoidal edge (above double-height lobby lintel!)
      for (const py of [12.0, 22.8, 34.0, 45.8]) {
        addRibStrut(hy55, [a[0], py, a[1]], [b[0], py, b[1]], 0.72, 0.72, hy55GunmetalMat, false, 0x2b3038);
      }
    }

    // 2. CRISP 10TH-FLOOR LANDSCAPED SETBACK TERRACE (y = 46.5m, overlooking Hudson Boulevard Park on +X!)
    // Terrace landscaped planter beds along the East (+X) & South (+Z) exposed setback roof
    addBox(hy55, 6.2, 1.35, 42.0, 46.5, hy55TerraceGreenMat, 22.8, -4.5, 0, false, 0x4b8544);
    addBox(hy55, 44.0, 1.35, 3.8, 46.5, hy55TerraceGreenMat, -3.5, 26.2, 0, false, 0x56914c);
    // Sleek dark gunmetal terrace parapet coping & edge rail
    addBox(hy55, 0.55, 1.5, 44.0, 46.5, hy55GunmetalMat, 26.4, -4.5, 0, false, 0x22272d);
    addBox(hy55, 55.0, 1.5, 0.55, 46.5, hy55GunmetalMat, -1.5, 28.8, 0, false, 0x22272d);

    // 3. KPF MATTE CHARCOAL-GUNMETAL CAST-IRON-INSPIRED TOWER SHAFT (46.5m -> 237.7m EXACT!)
    //    Exact OSM tower alignment: x in [-26.0 .. +18.8] (w = 44.8m), z in [-24.2 .. +24.2] (d = 48.4m)
    const tCx = -3.6;
    const tCz = 0.0;
    const tW = 44.8;
    const tD = 48.4;
    const tMainTop = 225.5;
    addBox(hy55, tW, tMainTop - 46.5, tD, 46.5, hy55GlassMat, tCx, tCz);

    // Proud 3D cast-iron-inspired matte charcoal-gunmetal exoskeleton grid (vertical rounded-profile piers & floor spandrels!)
    const colsX = 7; // 6 bold structural loft bays across 44.8m (~7.45m bays!)
    for (let i = 0; i <= colsX; i++) {
      const px = tCx - tW * 0.5 + (i / colsX) * tW;
      addBox(hy55, 0.92, 237.7 - 46.5, 0.85, 46.5, hy55GunmetalMat, px, tCz - tD * 0.5 - 0.15, 0, true, 0x242930);
      addBox(hy55, 0.92, 237.7 - 46.5, 0.85, 46.5, hy55GunmetalMat, px, tCz + tD * 0.5 + 0.15, 0, true, 0x242930);
    }
    const colsZ = 7;
    for (let i = 1; i < colsZ; i++) {
      const pz = tCz - tD * 0.5 + (i / colsZ) * tD;
      addBox(hy55, 0.85, 237.7 - 46.5, 0.92, 46.5, hy55GunmetalMat, tCx - tW * 0.5 - 0.15, pz, 0, true, 0x242930);
      addBox(hy55, 0.85, 237.7 - 46.5, 0.92, 46.5, hy55GunmetalMat, tCx + tW * 0.5 + 0.15, pz, 0, true, 0x242930);
    }

    // Crisp horizontal cast-iron-inspired structural steel spandrel rings every 3 floors + mid-shaft mechanical louver belt!
    for (let y = 59.0; y <= 224.0; y += 12.9) {
      addParapetRim(hy55, tW + 0.9, tD + 0.9, y, 0.68, 0.65, hy55GunmetalMat, tCx, tCz, 0x292e36);
    }
    // Double-height louvered mechanical floor transfer belt (y = 138m -> 145m)
    addBox(hy55, tW + 0.35, 6.8, tD + 0.35, 138.0, hy55GunmetalMat, tCx, tCz, 0, true, 0x1d2127);

    // 4. CRISP MECHANICAL CROWN SCREEN REACHING EXACT 237.7m!
    addBox(hy55, tW - 1.2, 11.2, tD - 1.2, tMainTop, hy55GunmetalMat, tCx, tCz, 0, true, 0x1c2026);
    // Continuing open steel crown perimeter screen & top fascia rim at exact 237.7m
    addParapetRim(hy55, tW + 1.0, tD + 1.0, 236.2, 1.5, 1.15, hy55GunmetalMat, tCx, tCz, 0x2e343c);
    // Subtle warm bronze architectural crown highlight fillet band
    addParapetRim(hy55, tW + 1.08, tD + 1.08, 225.2, 0.42, 0.45, hy55BronzeMat, tCx, tCz, 0x7c6447);

    // 5. 11TH AVENUE (-X = -29.02) GRAND BRONZE-STEEL MARQUEE & W 34TH STREET (-Z = -27.96) ENTRANCE!
    //    Mounted FLUSH onto exact outer facade faces with column-free double-height lobby bays!
    const hy55WestY = hy55GroundY(-29.1, 0.5);
    const hy55Portal11 = addGrandRevolvingPortal(hy55, -29.10, 0.5, -Math.PI * 0.5, 16.4, 11.4, {
      frameMat: hy55BronzeMat,
      frameTint: 0x7d6346,
      surroundMat: hy55GunmetalMat,
      surroundTint: 0x282d34,
      accentMat: hy55BronzeMat,
      accentTint: 0x997c58,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.4,
    });
    hy55Portal11.position.y = hy55WestY;

    // Hudson Blvd / W 34th St secondary grand bronze-steel lobby portal FLUSH on z = -27.96
    const hy55NorthY = hy55GroundY(1.5, -28.05);
    const hy55Portal34 = addGrandRevolvingPortal(hy55, 1.5, -28.04, Math.PI, 12.0, 9.6, {
      frameMat: hy55BronzeMat,
      frameTint: 0x7d6346,
      surroundMat: hy55GunmetalMat,
      surroundTint: 0x282d34,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.6,
      canopyY: 4.0,
    });
    hy55Portal34.position.y = hy55NorthY;
  }

  // =========================================================================
  // 5. THE HIGH LINE ELEVATED PARK (2.67 km Gansevoort St -> W 34th St + W 30th St Spur)
  //    Exact Verified NYC LION Waypoints (97 main + 9 spur) | y = sampleSidewalk(x,z) + 8.8m
  //    Target Budget: 4 DC (Dark Riveted Steel Viaduct/Cols/Rails, Concrete Planks, Native Plants, Weathered Wood)
  // =========================================================================
  {
    const HL_LAT = 40.754213;
    const HL_LON = -74.005558;
    // forcedY = 0 & rotY = 0 so local (lx, y, lz) maps 1:1 with exact world elevation y = sampleSidewalk + 8.8m!
    const hl = placeAt(HL_LAT, HL_LON, 0, 0);
    hl.name = "High_Line_Elevated_Park";
    hl.userData = { heroBin: 0, heroName: "The High Line Elevated Park" };

    const hlOrigin = latLonToLocal(HL_LAT, HL_LON);

    // DC 1: Dark Riveted NYC Rail-Viaduct Steel (Plate Girders, H-Columns, Knee Braces, Safety Railings, Tracks)
    const hlSteelMat = createPatinaMetalMaterial({
      color: 0x626972,
      roughness: 0.46,
      metalness: 0.76,
      patina: 0.14,
      patinaColor: 0x4b5854,
      envMapIntensity: 1.05,
      seed: 55.1,
      vertexColors: true,
    });

    // DC 2: Pale Precast Concrete Plank Walkways & Planter Curbs
    const hlConcreteMat = createWeatheredStoneMaterial({
      color: 0xded9cf,
      roughness: 0.84,
      metalness: 0.03,
      weathering: 0.48,
      blockW: 1.4,
      blockH: 0.45,
      seed: 55.2,
      vertexColors: true,
    });

    // DC 3: Authentic Lush Native Wildflower, Prairie Grass, Dark Soil & Birch/Sumac Planting Beds!
    const hlFoliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.48,
      vertexColors: true,
    });

    // DC 4: Weathered Ipe Hardwood Viewing Bleachers, Amphitheater Steps & Sun Loungers
    const hlWoodMat = createWeatheredStoneMaterial({
      color: 0xc2986d,
      roughness: 0.82,
      metalness: 0.02,
      weathering: 0.52,
      blockW: 0.35,
      blockH: 0.18,
      seed: 55.4,
      vertexColors: true,
    });

    // Build smooth terrain-following, bevel-safe station chains for BOTH Main Corridor & W 30th St Spur.
    // Northern ramp starts strictly AFTER W 33rd St (cumDist = 2202m -> 2310m) so ALL road-crossing spans stay >= 7.56m clear!
    const mainStations = buildCorridorStations(
      HIGH_LINE_MAIN_LATLON,
      hlOrigin,
      latLonToLocal,
      sampleSidewalk,
      { maxSegM: 18.0, bevelDist: 2.2, rampStartM: 2202.0, deckHigh: 8.8, deckLow: 2.5 }
    );
    const spurStations = buildCorridorStations(
      HIGH_LINE_SPUR_LATLON,
      hlOrigin,
      latLonToLocal,
      sampleSidewalk,
      { maxSegM: 18.0, bevelDist: 1.9, rampStartM: Infinity, deckHigh: 8.8, deckLow: 8.8 }
    );

    // Helper to populate a complete elevated High Line corridor branch (viaduct, H-columns, deck, gardens, rails, bleachers)
    function populateCorridorBranch(stations, halfW, isSpur, roadSpans) {
      const findRoadSpan = (d) => {
        for (let k = 0; k < roadSpans.length; k++) {
          if (d >= roadSpans[k][0] && d <= roadSpans[k][1]) return roadSpans[k];
        }
        return null;
      };
      // 1. Dark Riveted NYC Steel Rail Viaduct Side Plate Girders, Flanges & Underside Deck Pan
      addCorridorRibbon(hl, stations, -halfW, -halfW + 0.38, -1.24, 0.08, hlSteelMat, true, 0x2a3038);
      addCorridorRibbon(hl, stations, halfW - 0.38, halfW, -1.24, 0.08, hlSteelMat, true, 0x2a3038);
      // Projecting riveted top & bottom steel plate girder flange lips
      addCorridorRibbon(hl, stations, -halfW - 0.12, -halfW + 0.44, -1.26, -1.12, hlSteelMat, false, 0x22272e);
      addCorridorRibbon(hl, stations, halfW - 0.44, halfW + 0.12, -1.26, -1.12, hlSteelMat, false, 0x22272e);
      // Solid structural underside steel deck trough
      addCorridorRibbon(hl, stations, -halfW + 0.34, halfW - 0.34, -0.58, -0.02, hlSteelMat, true, 0x333942);

      // 2. Sleek Dark Steel Safety Railings along BOTH outer edges (top handrail + mid wire-rail)
      addCorridorRibbon(hl, stations, -halfW + 0.10, -halfW + 0.22, 1.06, 1.15, hlSteelMat, false, 0x252b32);
      addCorridorRibbon(hl, stations, halfW - 0.22, halfW - 0.10, 1.06, 1.15, hlSteelMat, false, 0x252b32);
      addCorridorRibbon(hl, stations, -halfW + 0.12, -halfW + 0.20, 0.56, 0.62, hlSteelMat, false, 0x353c46);
      addCorridorRibbon(hl, stations, halfW - 0.20, halfW - 0.12, 0.56, 0.62, hlSteelMat, false, 0x353c46);

      // 3. Weaving Pale Precast Concrete Plank Walkway & Flanking Dark-Soil Planting Beds!
      const weaveAmp = isSpur ? 0.65 : 1.05;
      const walkHalf = isSpur ? 1.85 : 2.15;
      const walkCenterFn = (s) => Math.sin(s.dist * 0.028 + (isSpur ? 1.4 : 0.0)) * weaveAmp;

      // Pale concrete plank promenade weaving organically across the viaduct deck
      addCorridorRibbon(
        hl,
        stations,
        (s) => walkCenterFn(s) - walkHalf,
        (s) => walkCenterFn(s) + walkHalf,
        -0.02,
        0.14,
        hlConcreteMat,
        true,
        0xdad4c9
      );
      // Flanking raised dark-mulch native garden beds between concrete plank walkway & outer steel girders
      addCorridorRibbon(
        hl,
        stations,
        -halfW + 0.42,
        (s) => walkCenterFn(s) - walkHalf - 0.06,
        -0.02,
        0.34,
        hlFoliageMat,
        false,
        0x3b3025
      );
      addCorridorRibbon(
        hl,
        stations,
        (s) => walkCenterFn(s) + walkHalf + 0.06,
        halfW - 0.42,
        -0.02,
        0.34,
        hlFoliageMat,
        false,
        0x3b3025
      );
      // Historic preserved rusted steel freight rail tracks embedded flush along walkway edge
      if (!isSpur) {
        addCorridorRibbon(
          hl,
          stations,
          (s) => walkCenterFn(s) - walkHalf + 0.26,
          (s) => walkCenterFn(s) - walkHalf + 0.36,
          0.12,
          0.18,
          hlSteelMat,
          false,
          0x5c3e30
        );
        addCorridorRibbon(
          hl,
          stations,
          (s) => walkCenterFn(s) - walkHalf + 1.12,
          (s) => walkCenterFn(s) - walkHalf + 1.22,
          0.12,
          0.18,
          hlSteelMat,
          false,
          0x5c3e30
        );
      }

      // 4. Rhythmic Pairs of Dark Riveted Steel H-Columns, Transverse Beams, Railing Posts, Native Wildflowers & Wood Bleachers!
      let nextBentDist = isSpur ? 14.0 : 8.0;
      let nextPostDist = 2.0;
      let nextPlantDist = 3.5;
      let nextBleacherDist = isSpur ? 75.0 : 185.0;
      let plantIdx = isSpur ? 500 : 0;

      const grassPalette = [0x4c8241, 0x62994c, 0x3b6e37, 0x7da04e, 0x558a47, 0x8ea356];
      const flowerPalette = [0xe0be48, 0x9b74bd, 0xd98a4a, 0xe8d98a, 0xc76b84];

      for (let i = 0; i < stations.length - 1; i++) {
        const a = stations[i];
        const b = stations[i + 1];
        const segLen = b.dist - a.dist;
        if (segLen < 0.2) continue;
        const yaw = Math.atan2(b.lx - a.lx, b.lz - a.lz);

        const sampleAtDist = (targetD) => {
          const t = Math.max(0, Math.min(1, (targetD - a.dist) / segLen));
          const lx = a.lx + (b.lx - a.lx) * t;
          const lz = a.lz + (b.lz - a.lz) * t;
          const wx = a.wx + (b.wx - a.wx) * t;
          const wz = a.wz + (b.wz - a.wz) * t;
          const deckY = a.deckY + (b.deckY - a.deckY) * t;
          const rx = a.rx + (b.rx - a.rx) * t;
          const rz = a.rz + (b.rz - a.rz) * t;
          const rl = Math.hypot(rx, rz) || 1;
          return { lx, lz, wx, wz, deckY, rx: rx / rl, rz: rz / rl, dist: targetD };
        };

        // A. Rhythmic Pairs of Dark Riveted Steel H-Columns anchored cleanly -2.4m into sidewalks below
        //    (strictly skipping active Manhattan cross-street asphalt intervals so ZERO columns stand in traffic lanes!)
        while (nextBentDist <= b.dist) {
          const blocked = findRoadSpan(nextBentDist);
          if (blocked) {
            // Jump cleanly past the cross-street asphalt onto the far sidewalk abutment!
            nextBentDist = blocked[1] + 2.5;
            continue;
          }
          const st = sampleAtDist(nextBentDist);
          const colOff = halfW - 1.15;
          // Transverse steel cross-girder connecting left & right girders
          addBox(hl, halfW * 2 - 0.5, 0.72, 0.48, st.deckY - 1.18, hlSteelMat, st.lx, st.lz, yaw + Math.PI * 0.5, true, 0x262c34);

          for (const side of [-1, 1]) {
            const cx = st.lx + st.rx * (side * colOff);
            const cz = st.lz + st.rz * (side * colOff);
            const cWx = st.wx + st.rx * (side * colOff);
            const cWz = st.wz + st.rz * (side * colOff);
            const groundY = sampleSidewalk(cWx, cWz);
            const colBot = groundY - 2.4;
            const colTop = st.deckY - 0.95;
            const colH = colTop - colBot;
            if (colH > 0.6) {
              // Riveted steel H-column shaft (flanged box profile)
              addBox(hl, 0.56, colH, 0.56, colBot, hlSteelMat, cx, cz, yaw, true, 0x282e36);
              // Sidewalk-level concrete/steel pedestal boot collar (flush with +0.44m sidewalk!)
              addBox(hl, 0.96, 1.35, 0.96, groundY - 0.65, hlConcreteMat, cx, cz, yaw, false, 0xb8b2a6);
              // Overhead angled steel knee-brace haunch connecting H-column to cross-girder
              if (colH > 3.5) {
                addRibStrut(
                  hl,
                  [cx, colTop - 1.45, cz],
                  [st.lx + st.rx * (side * (colOff - 1.45)), st.deckY - 0.92, st.lz + st.rz * (side * (colOff - 1.45))],
                  0.28,
                  0.32,
                  hlSteelMat,
                  false,
                  0x252b33
                );
              }
            }
          }
          nextBentDist += 18.0;
        }

        // B. Sleek Dark Steel Railing Stanchion Posts & Subtle Warm Under-Rail Pathway Lights
        while (nextPostDist <= b.dist) {
          const st = sampleAtDist(nextPostDist);
          for (const side of [-1, 1]) {
            const px = st.lx + st.rx * (side * (halfW - 0.16));
            const pz = st.lz + st.rz * (side * (halfW - 0.16));
            addBox(hl, 0.08, 1.12, 0.08, st.deckY + 0.02, hlSteelMat, px, pz, yaw, false, 0x262c34);
          }
          // Every 2nd post (~15.0m): subtle warm night pedestrian bollard glow strip (uses global bucket -> 0 extra DC!)
          if (Math.round(nextPostDist / 7.5) % 2 === 0) {
            const wc = walkCenterFn(st);
            const lx = st.lx + st.rx * (wc - walkHalf - 0.14);
            const lz = st.lz + st.rz * (wc - walkHalf - 0.14);
            addTintedBox(hl, 0.14, 0.42, 0.14, st.deckY + 0.12, sharedWarmLobbyMat, lx, lz, 0xffd68c, false);
          }
          nextPostDist += 7.5;
        }

        // C. Lush Native High Line Prairie Grasses, Wildflowers & Small Birch/Sumac Shrub Clusters
        while (nextPlantDist <= b.dist) {
          const st = sampleAtDist(nextPlantDist);
          const wc = walkCenterFn(st);
          plantIdx++;

          // Plant on the wider flanking bed (and occasionally both beds!) for lush asymmetrical Piet Oudolf rhythm
          for (const side of [-1, 1]) {
            const bedInner = side < 0 ? wc - walkHalf - 0.25 : wc + walkHalf + 0.25;
            const bedOuter = side * (halfW - 0.55);
            const bedW = Math.abs(bedOuter - bedInner);
            if (bedW < 0.7) continue;

            const midOff = (bedInner + bedOuter) * 0.5;
            const px = st.lx + st.rx * midOff;
            const pz = st.lz + st.rz * midOff;
            const gCol = grassPalette[(plantIdx * 3 + (side > 0 ? 2 : 0)) % grassPalette.length];

            // Layered native ornamental grass mound
            const moundH = 0.55 + ((plantIdx * 17) % 7) * 0.12;
            const moundW = Math.min(bedW * 0.92, 1.35 + ((plantIdx * 11) % 5) * 0.22);
            const moundL = 2.6 + ((plantIdx * 13) % 5) * 0.55;
            addBox(hl, moundW, moundH, moundL, st.deckY + 0.24, hlFoliageMat, px, pz, yaw, false, gCol);

            // Pops of iconic High Line native wildflowers (coneflower gold, salvia violet, sedge amber)
            if ((plantIdx + (side > 0 ? 1 : 0)) % 2 === 0) {
              const fCol = flowerPalette[(plantIdx * 7) % flowerPalette.length];
              addBox(
                hl,
                moundW * 0.48,
                0.36,
                moundL * 0.42,
                st.deckY + 0.24 + moundH * 0.78,
                hlFoliageMat,
                px + st.rx * (side * 0.15),
                pz + st.rz * (side * 0.15),
                yaw,
                false,
                fCol
              );
            }

            // Sculptural multi-stem sumac / birch / serviceberry small park trees every ~34m!
            if (bedW >= 1.55 && plantIdx % 5 === 0 && side === (plantIdx % 10 === 0 ? 1 : -1)) {
              const trH = 2.6 + (plantIdx % 3) * 0.7;
              addCyl(hl, 0.10, 0.14, trH, 5, st.deckY + 0.30, hlWoodMat, px, pz, false, 0x8f745c);
              const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45 + (plantIdx % 2) * 0.4, 0), hlFoliageMat);
              crown.position.set(px, st.deckY + 0.30 + trH + 0.7, pz);
              crown.scale.set(1.15, 0.76, 1.15);
              crown.userData.tintColor = plantIdx % 15 === 0 ? 0x6ea850 : 0x4b853e;
              crown.castShadow = true;
              hl.add(crown);
            }
          }
          nextPlantDist += 7.5;
        }

        // D. Weathered Ipe-Wood Viewing Bleachers, Amphitheater Steps & Sun Loungers along Signature Overlooks!
        while (nextBleacherDist <= b.dist) {
          const st = sampleAtDist(nextBleacherDist);
          const wc = walkCenterFn(st);
          const bSide = wc > 0 ? -1 : 1; // Place wooden bleachers on the wider viewing deck side!
          const bOff = bSide * (halfW - 1.65);
          const bx = st.lx + st.rx * bOff;
          const bz = st.lz + st.rz * bOff;

          // 4-tier stepped weathered ipe-wood viewing bleacher overlooking the avenue below!
          for (let tier = 0; tier < 4; tier++) {
            const tOff = bOff + bSide * ((tier - 1.5) * 0.44);
            const tx = st.lx + st.rx * tOff;
            const tz = st.lz + st.rz * tOff;
            const th = 0.42 + tier * 0.38;
            addBox(hl, 0.48, th, 11.5, st.deckY + 0.12, hlWoodMat, tx, tz, yaw, true, tier % 2 === 0 ? 0xb58b62 : 0xa37a53);
          }
          // Matching sleek wood sun-lounger bench directly opposite across the concrete promenade
          const lOff = -bSide * (halfW - 1.45);
          addBox(
            hl,
            1.15,
            0.46,
            6.8,
            st.deckY + 0.12,
            hlWoodMat,
            st.lx + st.rx * lOff,
            st.lz + st.rz * lOff,
            yaw,
            false,
            0xc2986e
          );

          nextBleacherDist += 210.0;
        }
      }
    }

    populateCorridorBranch(mainStations, 4.75, false, HIGH_LINE_MAIN_ROAD_SPANS);
    populateCorridorBranch(spurStations, 3.85, true, HIGH_LINE_SPUR_ROAD_SPANS);

    // 5. Iconic W 30th St Spur Junction "Plinth" Circular Overlook Plaza & Terminal Access Stairs!
    const spurJct = spurStations[0];
    if (spurJct) {
      // Widened circular steel & concrete overlook deck framing the High Line Plinth art plaza
      addCyl(hl, 7.6, 7.8, 1.05, 18, spurJct.deckY - 1.02, hlSteelMat, spurJct.lx, spurJct.lz, true, 0x2b3139);
      addCyl(hl, 7.1, 7.1, 0.18, 18, spurJct.deckY, hlConcreteMat, spurJct.lx, spurJct.lz, false, 0xddd7cc);
      addCyl(hl, 2.6, 2.8, 0.85, 14, spurJct.deckY + 0.16, hlConcreteMat, spurJct.lx, spurJct.lz, true, 0xcbc4b8);
      // Iconic circular weathered wood bench ring around the Plinth plaza perimeter
      addCyl(hl, 5.4, 5.4, 0.42, 16, spurJct.deckY + 0.16, hlWoodMat, spurJct.lx, spurJct.lz, false, 0xb88e64);
    }

    // Southern Gansevoort St Terminus Side Access Stairway (runs NORTHWARD along the wide East Gansevoort/Washington
    // sidewalk so ZERO steps touch Gansevoort St asphalt!)
    const gStart = mainStations[0];
    if (gStart) {
      const stairYaw = Math.atan2(gStart.tx, gStart.tz);
      const sideOff = 4.75 + 1.85; // Cleanly tucked alongside East viaduct flank (Washington St curb is 11.2m away!)
      const runLen = 15.0;
      const topX = gStart.lx + gStart.rx * sideOff;
      const topZ = gStart.lz + gStart.rz * sideOff;
      const botX = topX + gStart.tx * runLen;
      const botZ = topZ + gStart.tz * runLen;
      const botSwY = sampleSidewalk(hlOrigin.x + botX, hlOrigin.z + botZ);
      // Small bridge landing connecting viaduct deck to top of Gansevoort access stair
      addBox(hl, 3.6, 0.55, 3.4, gStart.deckY - 0.45, hlSteelMat, topX, topZ, stairYaw, true, 0x282e36);
      addBox(hl, 3.4, 0.16, 3.2, gStart.deckY + 0.02, hlConcreteMat, topX, topZ, stairYaw, false, 0xd8d2c7);
      // Angled riveted steel stair stringers descending cleanly north to sidewalk
      for (const sOff of [-1.45, 1.45]) {
        addRibStrut(
          hl,
          [topX + gStart.rx * sOff, gStart.deckY - 0.25, topZ + gStart.rz * sOff],
          [botX + gStart.rx * sOff, botSwY - 0.15, botZ + gStart.rz * sOff],
          0.38,
          0.70,
          hlSteelMat,
          true,
          0x282e36
        );
      }
      const stepsN = 12;
      for (let s = 0; s < stepsN; s++) {
        const f = (s + 0.5) / stepsN;
        const px = topX + gStart.tx * (f * runLen);
        const pz = topZ + gStart.tz * (f * runLen);
        const py = gStart.deckY * (1 - f) + botSwY * f;
        addBox(hl, 2.9, 0.30, runLen / stepsN + 0.15, py - 0.22, hlWoodMat, px, pz, stairYaw, false, 0xb58a60);
      }
      addBox(hl, 3.8, 2.5, 2.2, botSwY - 2.4, hlConcreteMat, botX + gStart.tx * 0.9, botZ + gStart.tz * 0.9, stairYaw, false, 0xcac3b7);
    }

    // Northern W 34th St South-Sidewalk Entry Steps & Plaza Landing!
    // Terminates strictly on the wide South sidewalk/plaza of W 34th St (>= 6.0m south of W 34th St asphalt curb!)
    const nEnd = mainStations[mainStations.length - 1];
    if (nEnd) {
      const endYaw = Math.atan2(nEnd.tx, nEnd.tz);
      const runLen = 7.0;
      const stepsN = 7;
      for (let s = 0; s < stepsN; s++) {
        const f = (s + 0.5) / stepsN;
        const px = nEnd.lx + nEnd.tx * (f * runLen);
        const pz = nEnd.lz + nEnd.tz * (f * runLen);
        const swLocal = sampleSidewalk(hlOrigin.x + px, hlOrigin.z + pz);
        const py = nEnd.deckY * (1 - f) + swLocal * f;
        const stepH = Math.max(0.45, py - swLocal + 0.25);
        addBox(hl, 6.0, stepH, runLen / stepsN + 0.18, swLocal - 0.25, hlConcreteMat, px, pz, endYaw, true, 0xd8d2c7);
      }
      const footX = nEnd.lx + nEnd.tx * (runLen + 1.0);
      const footZ = nEnd.lz + nEnd.tz * (runLen + 1.0);
      const footSwY = sampleSidewalk(hlOrigin.x + footX, hlOrigin.z + footZ);
      addBox(hl, 6.4, 2.48, 2.2, footSwY - 2.4, hlConcreteMat, footX, footZ, endYaw, false, 0xc5bfb3);
    }
  }

  // =========================================================================
  // 6. ONE PENN PLAZA / PENN 1 (250 W 34th Street — Kahn & Jacobs, 228.6m!)
  //    Verified BIN: 1014387 | Exact Terraced Footprint X:[-79.72..+58.34] Z:[-29.63..+29.87]
  //    Target Budget: 3 DC (Silver-Aluminum & Dark Glass, Brushed Aluminum Frame/Core, Dark Mechanical Louvers)
  // =========================================================================
  {
    const PENN_LAT = 40.751192;
    const PENN_LON = -73.992183;
    const PENN_ROT = -0.502402;
    const penn = placeAt(PENN_LAT, PENN_LON, PENN_ROT);
    penn.name = "One_Penn_Plaza";
    penn.userData = { heroBin: 1014387, heroName: "One Penn Plaza (PENN 1)" };

    const pennOrigin = latLonToLocal(PENN_LAT, PENN_LON);
    const pennGroundY = (lx, lz) => sampleLocalGroundY(pennOrigin, penn.position.y, PENN_ROT, lx, lz, true);

    // DC 1: Crisp Brushed Silver-Aluminum Structural Mullions, Core Stripe & Crown Fascia
    const pennAlumMat = createPatinaMetalMaterial({
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.40,
      seed: 56.1,
      vertexColors: true,
    });

    // DC 2: Classic 1972 Midtown Silver-Aluminum & Dark Smoked-Glass Modernist Curtain Wall!
    const pennGlassTex = makeFacadeTexture({
      bg: "#cbd5df",
      win: "#222d38",
      winDeep: "#121a22",
      mullion: "#dce4ed",
      sill: "#e7edf4",
      spandrelTint: "#2c3640",
      cols: 10,
      rows: 16,
      winW: 0.72,
      winH: 0.66,
      verticalRibs: true,
      ribWidth: 0.14,
      horizontalBands: true,
      glassVariance: 1.0,
      rainStreaks: 0.20,
      seedOffset: 56,
    });
    const pennGlassEm = makeFacadeTexture({
      lit: "#ffebb8",
      cols: 10,
      rows: 16,
      winW: 0.72,
      winH: 0.66,
      isEmissive: true,
      seedOffset: 56,
    });
    const pennGlassPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.72,
      winH: 0.66,
      matRough: 0.26,
      matMetal: 0.82,
      winRough: 0.06,
      winMetal: 0.66,
    });
    const pennGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: pennGlassTex,
      emissive: 0xffe6b0,
      emissiveMap: pennGlassEm,
      roughnessMap: pennGlassPbr,
      metalnessMap: pennGlassPbr,
      roughness: 0.06,
      metalness: 0.66,
      envMapIntensity: 1.76,
      paneW: 2.0,
      paneH: 3.7,
      rollerWave: 1.05,
      iridescence: 0.42,
      metricTile: [20.0, 59.2],
      roofMat: pennAlumMat,
      nightEmissives,
      baseIntensity: 1.22,
      seed: 56.2,
    });

    // DC 3: Dark Anodized Charcoal-Steel Mechanical Floor Louver Bands & Recessed Crown Core
    const pennLouverMat = createPatinaMetalMaterial({
      color: 0x262c34,
      roughness: 0.38,
      metalness: 0.74,
      patina: 0.0,
      envMapIntensity: 1.12,
      seed: 56.3,
      vertexColors: true,
    });

    // 1. Exact stepped foundation aprons matching One Penn Plaza's iconic West-to-East terraced DoITT footprint!
    //    Fits 100% strictly inside X:[-79.72..+58.34] Z:[-29.63..+29.87] with ZERO overhang!
    addFoundationApron(penn, 93.2, 22.0, -32.2, 0.0);   // Main 57-story tower slab base
    addFoundationApron(penn, 75.8, 30.2, -31.8, -0.1);  // Mid-stepped tower flanks
    addFoundationApron(penn, 73.6, 41.8, 4.0, 0.0);     // 12-story mid-podium wing
    addFoundationApron(penn, 54.4, 58.0, 30.6, 0.1);    // 7-story wide East podium wing

    // 2. STEPPED TWIN LOW-RISE MODERNIST PODIUM WINGS (strictly matching verified DoITT & OSM plan!)
    // Broad 7-story East podium wing (x in [+3.4 .. +57.8], z in [-28.9 .. +29.1], h = 30.2m)
    addBox(penn, 54.4, 32.6, 58.0, -2.4, pennGlassMat, 30.6, 0.1);
    addParapetRim(penn, 54.8, 58.4, 29.8, 1.4, 0.9, pennAlumMat, 30.6, 0.1, 0xe4eaf2);

    // Mid 12-story stepped podium wing (x in [-32.8 .. +40.8], z in [-20.9 .. +20.9], h = 50.2m)
    addBox(penn, 73.6, 52.6, 41.8, -2.4, pennGlassMat, 4.0, 0.0);
    addParapetRim(penn, 74.0, 42.2, 49.8, 1.5, 0.95, pennAlumMat, 4.0, 0.0, 0xe4eaf2);

    // 3. 57-STORY SILVER-ALUMINUM & DARK-GLASS MODERNIST OFFICE SLAB (228.6m EXACT!)
    // Stepped 53-story upper flank shoulder (x in [-69.7 .. +6.1], z in [-15.2 .. +15.0], h = 216.0m)
    addBox(penn, 75.8, 218.4, 30.2, -2.4, pennGlassMat, -31.8, -0.1);
    addParapetRim(penn, 76.2, 30.6, 215.6, 1.4, 0.95, pennAlumMat, -31.8, -0.1, 0xdce4ee);

    // Main 57-story elongated tower slab (x in [-78.8 .. +14.4], z in [-11.0 .. +11.0], h = 221.0m + 7.6m crown = 228.6m!)
    addBox(penn, 93.2, 223.4, 22.0, -2.4, pennGlassMat, -32.2, 0.0);

    // 4. BOLD VERTICAL SILVER-ALUMINUM MECHANICAL CORE STRIPE & STRUCTURAL CORNER FINS!
    // Signature vertical brushed-aluminum & dark-louvered core spine rising cleanly up North (34th St) & South (33rd St) faces
    for (const sz of [-1, 1]) {
      const fz = -0.1 + sz * 15.2;
      addBox(penn, 15.2, 218.4, 0.85, -2.4, pennAlumMat, -31.8, fz, 0, true, 0xe6ecf4);
      addBox(penn, 8.4, 216.0, 0.95, 0.0, pennLouverMat, -31.8, fz + sz * 0.12, 0, false, 0x262d36);
      // Flanking tall brushed-aluminum structural mullions framing the core stripe
      for (const mx of [-45.0, -39.2, -24.0, -18.2]) {
        addBox(penn, 0.72, 217.0, 0.65, 0.0, pennAlumMat, mx, fz, 0, false, 0xdde5ef);
      }
    }
    // Bold vertical aluminum corner structural piers on the elongated East & West slab ends
    // (Center West pier starts cleanly ABOVE the 9.2m 8th Ave lobby portal so ZERO column pierces the entrance!)
    for (const sx of [-78.8, 14.4]) {
      for (const sz of [-10.9, 0.0, 10.9]) {
        const isWestLobbyPier = sx < 0 && sz === 0.0;
        const yB = isWestLobbyPier ? 9.4 : -2.4;
        addBox(penn, 0.85, 226.6 - yB, 0.85, yB, pennAlumMat, sx, sz, 0, true, 0xe4ebf3);
      }
    }

    // 5. HORIZONTAL DARK LOUVERED MECHANICAL FLOOR BANDS & CRISP ROOF CROWN (EXACT 228.6m!)
    // Iconic horizontal dark-steel mechanical belt stories at Floors 14 (~56m) & 35 (~138m)
    for (const my of [56.0, 138.0]) {
      addBox(penn, 93.6, 5.2, 22.5, my, pennLouverMat, -32.2, 0.0, 0, true, 0x222830);
      addBox(penn, 76.2, 5.2, 30.6, my, pennLouverMat, -31.8, -0.1, 0, true, 0x222830);
      addParapetRim(penn, 93.8, 22.7, my + 5.1, 0.55, 0.55, pennAlumMat, -32.2, 0.0, 0xe8eff6);
    }

    // Crisp Recessed Dark Mechanical Crown & Bold Silver-Aluminum Roof Fascia reaching EXACT 228.6m!
    addBox(penn, 92.4, 7.6, 21.2, 221.0, pennLouverMat, -32.2, 0.0, 0, true, 0x1e242c);
    // Projecting brushed-aluminum top crown rim & vertical crown louvre mullions
    addParapetRim(penn, 93.6, 22.4, 226.4, 2.2, 1.15, pennAlumMat, -32.2, 0.0, 0xe8eff6);
    for (let cx = -72.0; cx <= 8.0; cx += 8.0) {
      addBox(penn, 0.55, 7.4, 22.0, 221.0, pennAlumMat, cx, 0.0, 0, false, 0xd8e1eb);
    }

    // 6. W 34TH STREET (-Z = -28.9) GRAND REVOLVING-DOOR LOBBY, W 33RD ST (+Z = +29.1) & 8TH AVE (-X = -78.8)!
    //    All 3 portals mounted FLUSH onto exact outer facade faces so lobbies & revolving doors are 100% unobstructed!
    const penn34Portal = addGrandRevolvingPortal(penn, 30.6, -28.94, Math.PI, 17.6, 10.6, {
      frameMat: pennAlumMat,
      frameTint: 0xe2e9f1,
      surroundMat: pennLouverMat,
      surroundTint: 0x2d343d,
      accentMat: pennAlumMat,
      accentTint: 0xf2f6fa,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.0,
      canopyY: 4.3,
    });
    penn34Portal.position.y = pennGroundY(30.6, -29.0);

    const penn33Portal = addGrandRevolvingPortal(penn, 30.6, 29.14, 0, 15.6, 10.0, {
      frameMat: pennAlumMat,
      frameTint: 0xe2e9f1,
      surroundMat: pennLouverMat,
      surroundTint: 0x2d343d,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.8,
      canopyY: 4.2,
    });
    penn33Portal.position.y = pennGroundY(30.6, 29.2);

    const penn8thPortal = addGrandRevolvingPortal(penn, -78.84, 0.0, -Math.PI * 0.5, 11.4, 9.2, {
      frameMat: pennAlumMat,
      frameTint: 0xe2e9f1,
      surroundMat: pennLouverMat,
      surroundTint: 0x2d343d,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.6,
      canopyY: 4.0,
    });
    penn8thPortal.position.y = pennGroundY(-78.85, 0.0);
  }
}
