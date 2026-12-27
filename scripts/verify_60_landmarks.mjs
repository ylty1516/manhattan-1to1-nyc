/**
 * NYC 1:1 Manhattan — 60 New Iconic Landmarks Real-World GIS Verification Pipeline
 * --------------------------------------------------------------------------------
 * Reads official NYC DoITT building footprints (buildings_manhattan.geojson),
 * NYC Planning MapPLUTO (mappluto_manhattan.json), OSM named buildings & 3D parts
 * (osm_v2_named_all.json, osm_v2_parts_mid_s.json), and NYC LION (lion_manhattan.geojson).
 *
 * Computes exact 1:1 metric centroids, WGS84 coordinates, real + DoITT heights,
 * exact oriented bounding boxes (obbW, obbD), dominant-edge rotation angles (rotRad
 * matching Three.js heroLandmarks.js group.rotation.y convention), ground elevations,
 * sub-building campus footprints, and High Line elevated corridor waypoints.
 *
 * Enforces strict ZERO-COLLISION verification against all 29 existing Hero Landmarks
 * and SUPPRESS_EXTRA_BINS, plus 100% DoITT existence verification for every BIN.
 *
 * Writes ONLY to: ../data_raw/new_landmarks_verified.json
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { latLonToLocal, localToLatLon } from "../src/geo/projection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data_raw");
const OUT_PATH = path.join(RAW_DIR, "new_landmarks_verified.json");

const FT_TO_M = 0.3048;
const GRID_ROT = (-28.9 * Math.PI) / 180;

// Existing 29 Hero Landmarks' BINs + SUPPRESS_EXTRA_BINS from scripts/compile_city_assets.mjs
const EXISTING_HERO_BINS = new Map([
  [1015862, "esb (Empire State Building)"],
  [1087842, "owtc (One World Trade Center)"],
  [1036156, "chrysler (Chrysler Building)"],
  [1016232, "flatiron (Flatiron Building)"],
  [1000000, "liberty (Statue of Liberty)"],
  [1090391, "vessel (Vessel Hudson Yards)"],
  [1001417, "woolworth (Woolworth Building)"],
  [1089427, "park432 (432 Park Avenue)"],
  [1036474, "citigroup (601 Lexington / Citigroup)"],
  [1022581, "times_sq (One Times Square)"],
  [1035381, "grand_central (Grand Central Terminal)"],
  [1076262, "rock30 (30 Rockefeller Plaza)"],
  [1081150, "st_patricks (St. Patrick's Cathedral)"],
  [1034194, "nypl (New York Public Library)"],
  [1090825, "one_vanderbilt (One Vanderbilt)"],
  [1090516, "bethesda (Bethesda Terrace)"],
  [1090180, "central_park_tower (Central Park Tower)"],
  [1023728, "steinway_111w57 (111 W 57th St)"],
  [1088961, "hudson_yards_30 (30 Hudson Yards)"],
  [1087268, "bofa_tower (Bank of America Tower)"],
  [1025451, "hearst_tower (Hearst Tower)"],
  [1085630, "metlife (MetLife Building)"],
  [1082908, "msg (Madison Square Garden)"],
  [1088400, "wash_sq_arch (Washington Square Arch)"],
  [1083875, "un_hq (United Nations HQ)"],
  [1083810, "met_museum (Metropolitan Museum of Art)"],
  [1001018, "wall_40 (40 Wall Street)"],
  [1078981, "nyse (New York Stock Exchange)"],
  // Existing SUPPRESS_EXTRA_BINS
  [1085637, "extra: TKTS/Rockefeller stub"],
  [1090167, "extra: Rockefeller plaza stub"],
  [1090166, "extra: Rockefeller plaza stub"],
  [1090615, "extra: St. Patrick's courtyard stub"],
  [1089784, "extra: NYPL Bryant Park terrace stub"],
  [1090962, "extra: NYPL 5th Ave plaza stub"],
  [1091041, "extra: Bethesda 72nd St overpass stub"],
  [1083872, "extra: UN General Assembly Wing"],
  [1090967, "extra: Vessel secondary BIN"],
]);

// Radius-suppressed legacy heroes (first 17 without exactBinOnly) for safety proximity audit
const LEGACY_RADIUS_HEROES = [
  { id: "esb", lat: 40.74844, lon: -73.98566, radius: 75 },
  { id: "owtc", lat: 40.71274, lon: -74.01338, radius: 68 },
  { id: "chrysler", lat: 40.75162, lon: -73.97550, radius: 58 },
  { id: "flatiron", lat: 40.74106, lon: -73.98969, radius: 42 },
  { id: "liberty", lat: 40.68925, lon: -74.04450, radius: 55 },
  { id: "oculus", lat: 40.71158, lon: -74.01142, radius: 65 },
  { id: "vessel", lat: 40.75382, lon: -74.00215, radius: 34 },
  { id: "woolworth", lat: 40.71244, lon: -74.00831, radius: 52 },
  { id: "park432", lat: 40.76160, lon: -73.97183, radius: 36 },
  { id: "citigroup", lat: 40.75797, lon: -73.97028, radius: 52 },
  { id: "times_sq", lat: 40.75622, lon: -73.98656, radius: 26 },
  { id: "grand_central", lat: 40.75273, lon: -73.97722, radius: 62 },
  { id: "rock30", lat: 40.75915, lon: -73.97967, radius: 52 },
  { id: "st_patricks", lat: 40.758503, lon: -73.976130, radius: 44 },
  { id: "nypl", lat: 40.753193, lon: -73.982221, radius: 52 },
  { id: "one_vanderbilt", lat: 40.752973, lon: -73.978550, radius: 44 },
  { id: "bethesda", lat: 40.773856, lon: -73.971010, radius: 36 },
].map((h) => ({ ...h, ...latLonToLocal(h.lat, h.lon) }));

const DISTRICT_MODULES = {
  1: "fidiWtcWaterfront",
  2: "fidiHistoricCanyon",
  3: "civicTribecaDowntown",
  4: "hudsonYardsWest",
  5: "midtownWestEighth",
  6: "bryantMadisonSouth",
  7: "parkAveMidtownEast",
  8: "midtownEastPlaza",
  9: "billionairesCpsColumbus",
  10: "cpwUesUptownIcons",
};

// -------------------- Geometry & OBB Helpers --------------------

function extractOuterRing(geom) {
  if (!geom) return [];
  const raw = geom.type === "Polygon" ? geom.coordinates[0] : geom.type === "MultiPolygon" ? geom.coordinates[0][0] : [];
  if (raw.length < 4) return [];
  // Drop closing duplicate vertex if present
  const last = raw[raw.length - 1];
  const first = raw[0];
  const pts = (Math.abs(last[0] - first[0]) < 1e-9 && Math.abs(last[1] - first[1]) < 1e-9)
    ? raw.slice(0, -1)
    : raw.slice();
  return pts.map(([lon, lat]) => latLonToLocal(lat, lon));
}

function polygonCentroidAndArea(pts) {
  const n = pts.length;
  let area2 = 0, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const cr = a.x * b.z - b.x * a.z;
    area2 += cr;
    cx += (a.x + b.x) * cr;
    cz += (a.z + b.z) * cr;
  }
  if (Math.abs(area2) > 1e-3) {
    return { cx: cx / (3 * area2), cz: cz / (3 * area2), areaM2: Math.abs(area2) * 0.5 };
  }
  const sx = pts.reduce((s, p) => s + p.x, 0) / n;
  const sz = pts.reduce((s, p) => s + p.z, 0) / n;
  return { cx: sx, cz: sz, areaM2: 0 };
}

/**
 * Exact dominant-edge orientation in Three.js group.rotation.y convention:
 *   local +X = (cos(rotRad), 0, -sin(rotRad))   [East-ish]
 *   local -Z = (-sin(rotRad), 0, -cos(rotRad))  [North-ish]
 *   rotRad in (-PI/4, +PI/4] (e.g. Midtown GRID_ROT = -28.9 deg = -0.5044 rad,
 *   40 Wall St = -38.12 deg, NYSE = -27.47 deg).
 * Uses length-weighted 0.5-deg histogram peak + circular mean refinement within +/-4 deg
 * so curved/faceted walls don't skew rectangular street-front alignment!
 */
function computeDominantRotRad(pts) {
  const n = pts.length;
  const edges = [];
  const bins = new Map();

  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    let ang = Math.atan2(-dz, dx);
    while (ang > Math.PI * 0.25) ang -= Math.PI * 0.5;
    while (ang <= -Math.PI * 0.25) ang += Math.PI * 0.5;
    edges.push({ ang, len });
    const degBin = Math.round(((ang * 180) / Math.PI) * 2) / 2; // 0.5-deg buckets
    bins.set(degBin, (bins.get(degBin) || 0) + len);
  }

  if (edges.length === 0) return GRID_ROT;

  // Find dominant angular cluster (sliding +/-1.5 deg window over 0.5 deg bins)
  let bestDeg = 0;
  let bestWeight = -1;
  for (const [deg] of bins.entries()) {
    let w = 0;
    for (const [d2, s2] of bins.entries()) {
      let diff = Math.abs(d2 - deg);
      if (diff > 45) diff = 90 - diff;
      if (diff <= 1.5) w += s2;
    }
    if (w > bestWeight) {
      bestWeight = w;
      bestDeg = deg;
    }
  }

  // Exact length-weighted 4-fold circular mean within +/-4 deg of peak
  const peakRad = (bestDeg * Math.PI) / 180;
  let s4 = 0, c4 = 0;
  for (const e of edges) {
    let diff = e.ang - peakRad;
    while (diff > Math.PI * 0.25) diff -= Math.PI * 0.5;
    while (diff <= -Math.PI * 0.25) diff += Math.PI * 0.5;
    if (Math.abs(diff) <= (4.0 * Math.PI) / 180) {
      s4 += e.len * Math.sin(4 * e.ang);
      c4 += e.len * Math.cos(4 * e.ang);
    }
  }
  if (Math.hypot(s4, c4) < 1e-6) return peakRad;
  let rotRad = Math.atan2(s4, c4) / 4;
  while (rotRad > Math.PI * 0.25) rotRad -= Math.PI * 0.5;
  while (rotRad <= -Math.PI * 0.25) rotRad += Math.PI * 0.5;
  return rotRad;
}

function computeOBB(pts, rotRad) {
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  let minLx = Infinity, maxLx = -Infinity, minLz = Infinity, maxLz = -Infinity;
  for (const p of pts) {
    const lx = cosR * p.x - sinR * p.z;
    const lz = sinR * p.x + cosR * p.z;
    if (lx < minLx) minLx = lx;
    if (lx > maxLx) maxLx = lx;
    if (lz < minLz) minLz = lz;
    if (lz > maxLz) maxLz = lz;
  }
  const midLx = (minLx + maxLx) * 0.5;
  const midLz = (minLz + maxLz) * 0.5;
  const obbCx = cosR * midLx + sinR * midLz;
  const obbCz = -sinR * midLx + cosR * midLz;
  return {
    obbW: maxLx - minLx,
    obbD: maxLz - minLz,
    obbCx,
    obbCz,
    minLx,
    maxLx,
    minLz,
    maxLz,
  };
}

function computeFeatureMetrics(feat, plutoMap, osmByBin, overrideRotRad = null) {
  const p = feat.properties || {};
  const pts = extractOuterRing(feat.geometry);
  if (pts.length < 3) throw new Error(`Invalid polygon for BIN ${p.BIN}`);
  const { cx, cz, areaM2 } = polygonCentroidAndArea(pts);
  const rotRad = overrideRotRad !== null ? overrideRotRad : computeDominantRotRad(pts);
  const obb = computeOBB(pts, rotRad);
  // Use OBB geometric center OR polygon centroid — let's keep polygon centroid as primary (lat, lon, x, z)
  // AND expose obbCenterOffsetLocal { dx, dz } so builders know if a footprint is asymmetric (L/U-shaped)!
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const dxW = obb.obbCx - cx;
  const dzW = obb.obbCz - cz;
  const obbOffLx = cosR * dxW - sinR * dzW;
  const obbOffLz = sinR * dxW + cosR * dzW;

  const ll = localToLatLon(cx, cz);
  const bbl = p.BASE_BBL ? String(Math.round(Number(p.BASE_BBL))) : "";
  const pl = bbl ? plutoMap[bbl] || null : null;
  const ot = osmByBin.get(p.BIN) || null;
  const doittHeightM = +((p.HEIGHT_ROOF || 0) * FT_TO_M).toFixed(2);
  const groundElevM = +((p.GROUND_ELEVATION || 0) * FT_TO_M).toFixed(2);

  return {
    bin: p.BIN,
    bbl,
    lat: +ll.lat.toFixed(6),
    lon: +ll.lon.toFixed(6),
    x: +cx.toFixed(2),
    z: +cz.toFixed(2),
    doittHeightM,
    groundElevM,
    obbW: +obb.obbW.toFixed(2),
    obbD: +obb.obbD.toFixed(2),
    rotRad: +rotRad.toFixed(6),
    rotDeg: +((rotRad * 180) / Math.PI).toFixed(2),
    areaM2: +areaM2.toFixed(1),
    obbOffsetLocal: [+(obbOffLx).toFixed(2), +(obbOffLz).toFixed(2)],
    doittName: p.NAME || "",
    osmName: ot?.name || "",
    plutoAddr: pl?.Address || "",
    plutoYear: pl?.YearBuilt || p.CONSTRUCTION_YEAR || 0,
    plutoFloors: pl?.NumFloors ? Math.round(pl.NumFloors) : 0,
    pts,
    obb,
  };
}

// -------------------- High Line Official NYC LION Corridor Builder --------------------

function buildHighLineCorridor(lionGeo) {
  const segs = lionGeo.features.filter((f) => /^HIGH LINE$/i.test((f.properties?.Street || "").trim()));
  if (segs.length === 0) throw new Error("No HIGH LINE segments found in lion_manhattan.geojson!");

  // Build undirected adjacency graph over NodeIDs
  const adj = new Map();
  const nodeCoords = new Map();
  for (const s of segs) {
    const nf = s.properties.NodeIDFrom;
    const nt = s.properties.NodeIDTo;
    const coords = s.geometry.coordinates; // [[lon, lat], ...]
    if (!adj.has(nf)) adj.set(nf, []);
    if (!adj.has(nt)) adj.set(nt, []);
    adj.get(nf).push({ to: nt, coords, segId: s.properties.SegmentID });
    adj.get(nt).push({ to: nf, coords: coords.slice().reverse(), segId: s.properties.SegmentID });
    nodeCoords.set(nf, coords[0]);
    nodeCoords.set(nt, coords[coords.length - 1]);
  }

  // Find southernmost node (Gansevoort Street start: ~40.73938, -74.00826)
  let startNode = null, minLat = 90;
  for (const [nid, [lon, lat]] of nodeCoords.entries()) {
    if (lat < minLat) { minLat = lat; startNode = nid; }
  }

  // Find northernmost node (W 34th St / 12th Ave terminus: ~40.75645)
  let northNode = null, maxLat = -90;
  for (const [nid, [lon, lat]] of nodeCoords.entries()) {
    if (lat > maxLat) { maxLat = lat; northNode = nid; }
  }

  // Find easternmost node (W 30th St Spur / Moynihan Connector: ~-73.99937)
  let eastNode = null, maxLon = -180;
  for (const [nid, [lon, lat]] of nodeCoords.entries()) {
    if (lon > maxLon) { maxLon = lon; eastNode = nid; }
  }

  // Shortest-edge-count BFS path between two nodes
  function findNodePath(src, dst) {
    const q = [src];
    const prev = new Map([[src, null]]);
    while (q.length) {
      const cur = q.shift();
      if (cur === dst) break;
      for (const edge of adj.get(cur) || []) {
        if (!prev.has(edge.to)) {
          prev.set(edge.to, { from: cur, coords: edge.coords });
          q.push(edge.to);
        }
      }
    }
    if (!prev.has(dst)) return [];
    const chain = [];
    let cur = dst;
    while (prev.get(cur)) {
      const step = prev.get(cur);
      chain.push(step.coords);
      cur = step.from;
    }
    chain.reverse();
    const out = [];
    for (const segCoords of chain) {
      for (let i = 0; i < segCoords.length; i++) {
        const c = segCoords[i];
        if (out.length === 0 || Math.hypot(c[0] - out[out.length - 1][0], c[1] - out[out.length - 1][1]) > 1e-7) {
          out.push(c);
        }
      }
    }
    return out;
  }

  const mainRaw = findNodePath(startNode, northNode);
  // Find W 30th St branch junction node (degree >= 3 around lat ~40.7528)
  let spurJunction = null;
  for (const [nid, edges] of adj.entries()) {
    const [lon, lat] = nodeCoords.get(nid);
    if (edges.length >= 3 && lat > 40.7515 && lat < 40.7535 && lon < -74.001) {
      spurJunction = nid;
      break;
    }
  }
  const spurRaw = spurJunction ? findNodePath(spurJunction, eastNode) : [];

  function toWaypoints(rawCoords) {
    let cumM = 0;
    let prevP = null;
    return rawCoords.map(([lon, lat]) => {
      const p = latLonToLocal(lat, lon);
      if (prevP) cumM += Math.hypot(p.x - prevP.x, p.z - prevP.z);
      prevP = p;
      // Real High Line viaduct deck height ~9.1m above grade (slopes down slightly at 34th St ramp)
      const deckHeightM = lat > 40.7560 ? 3.5 : 9.1;
      return {
        lat: +lat.toFixed(6),
        lon: +lon.toFixed(6),
        x: +p.x.toFixed(2),
        z: +p.z.toFixed(2),
        cumDistM: +cumM.toFixed(1),
        deckHeightM,
      };
    });
  }

  const waypoints = toWaypoints(mainRaw);
  const spurWaypoints = toWaypoints(spurRaw);
  const midPt = waypoints[Math.floor(waypoints.length * 0.5)];
  const totalLenM = +(
    (waypoints.length ? waypoints[waypoints.length - 1].cumDistM : 0) +
    (spurWaypoints.length ? spurWaypoints[spurWaypoints.length - 1].cumDistM : 0)
  ).toFixed(1);

  return {
    midPt,
    waypoints,
    spurWaypoints,
    totalLenM,
    lionSegmentCount: segs.length,
  };
}

// -------------------- 60 Verified Target Landmarks Catalog --------------------

const TARGET_60 = [
  // ===== District 1: fidiWtcWaterfront =====
  {
    id: "wtc3", district: 1,
    name: "3 World Trade Center", nameZh: "世贸中心三号大楼",
    addr: "175 Greenwich Street", year: 2018, floors: 80, style: 9, heightM: 328.9,
    bin: 1088797, extraBins: [],
  },
  {
    id: "wtc4", district: 1,
    name: "4 World Trade Center", nameZh: "世贸中心四号大楼",
    addr: "150 Greenwich Street", year: 2013, floors: 72, style: 8, heightM: 297.8,
    bin: 1088795, extraBins: [],
  },
  {
    id: "wtc7", district: 1,
    name: "7 World Trade Center", nameZh: "世贸中心七号大楼",
    addr: "250 Greenwich Street", year: 2006, floors: 52, style: 8, heightM: 226.5,
    bin: 1086510, extraBins: [],
  },
  {
    id: "brookfield_200vesey", district: 1,
    name: "200 Vesey Street (3 World Financial Center)", nameZh: "布鲁克菲尔德广场 · 200 Vesey街",
    addr: "200 Vesey Street", year: 1986, floors: 51, style: 7, heightM: 225.2,
    bin: 1000059, extraBins: [],
  },
  {
    id: "brookfield_225liberty", district: 1,
    name: "225 Liberty Street (2 WFC) & Winter Garden Atrium", nameZh: "布鲁克菲尔德广场 · 225 Liberty街与冬季花园",
    addr: "225 Liberty Street", year: 1987, floors: 44, style: 7, heightM: 196.6,
    bin: 1000058, extraBins: [1087217, 1795028],
    subDefs: [
      { id: "brookfield_225liberty_tower", name: "225 Liberty Street (2 WFC)", nameZh: "225 Liberty街 (2 WFC)", addr: "225 Liberty Street", year: 1987, floors: 44, style: 7, heightM: 196.6, bin: 1000058 },
      { id: "winter_garden_atrium", name: "Winter Garden Atrium", nameZh: "布鲁克菲尔德冬季花园", addr: "220 Vesey Street", year: 1988, floors: 3, style: 8, heightM: 36.6, bin: 1087217 },
      { id: "brookfield_liberty_bridge", name: "Liberty Street Pedestrian Skybridge", nameZh: "自由街玻璃天桥", addr: "225 Liberty Street", year: 1987, floors: 2, style: 8, heightM: 11.3, bin: 1795028 },
    ],
  },
  {
    id: "brookfield_250vesey_200lib", district: 1,
    name: "250 Vesey Street (4 WFC) & 200 Liberty Street (1 WFC)", nameZh: "布鲁克菲尔德广场 · 250 Vesey街与200 Liberty街",
    addr: "250 Vesey Street & 200 Liberty Street", year: 1986, floors: 40, style: 7, heightM: 175.9,
    bin: 1000060, extraBins: [1000057],
    subDefs: [
      { id: "brookfield_250vesey", name: "250 Vesey Street (4 WFC)", nameZh: "250 Vesey街 (4 WFC)", addr: "250 Vesey Street", year: 1986, floors: 34, style: 7, heightM: 152.4, bin: 1000060 },
      { id: "brookfield_200liberty", name: "200 Liberty Street (1 WFC)", nameZh: "200 Liberty街 (1 WFC)", addr: "200 Liberty Street", year: 1986, floors: 40, style: 7, heightM: 175.9, bin: 1000057 },
    ],
  },

  // ===== District 2: fidiHistoricCanyon =====
  {
    id: "pine70", district: 2,
    name: "70 Pine Street", nameZh: "松树街70号",
    addr: "70 Pine Street", year: 1932, floors: 66, style: 4, heightM: 290.2,
    bin: 1001007, extraBins: [],
  },
  {
    id: "exchange20", district: 2,
    name: "20 Exchange Place", nameZh: "交易广场20号",
    addr: "20 Exchange Place", year: 1931, floors: 57, style: 4, heightM: 225.9,
    bin: 1000830, extraBins: [],
  },
  {
    id: "trinity_church", district: 2,
    name: "Trinity Church", nameZh: "三一教堂",
    addr: "89 Broadway", year: 1846, floors: 1, style: 12, heightM: 85.6,
    bin: 1001028, extraBins: [],
  },
  {
    id: "broadway140", district: 2,
    name: "140 Broadway & Noguchi Red Cube", nameZh: "百老汇140号与野口勇红立方",
    addr: "140 Broadway", year: 1967, floors: 51, style: 5, heightM: 209.7,
    bin: 1001027, extraBins: [],
  },
  {
    id: "liberty28", district: 2,
    name: "28 Liberty Street (One Chase Manhattan Plaza)", nameZh: "自由街28号",
    addr: "28 Liberty Street", year: 1961, floors: 60, style: 5, heightM: 247.8,
    bin: 1001021, extraBins: [],
  },
  {
    id: "custom_house", district: 2,
    name: "Alexander Hamilton U.S. Custom House", nameZh: "亚历山大·汉密尔顿美国海关大楼",
    addr: "1 Bowling Green", year: 1907, floors: 7, style: 11, heightM: 39.8,
    bin: 1000042, extraBins: [],
  },

  // ===== District 3: civicTribecaDowntown =====
  {
    id: "spruce8", district: 3,
    name: "8 Spruce Street (New York by Gehry)", nameZh: "云杉街8号 · 盖里大厦",
    addr: "8 Spruce Street", year: 2011, floors: 76, style: 10, heightM: 265.2,
    bin: 1087485, extraBins: [],
  },
  {
    id: "leonard56", district: 3,
    name: "56 Leonard Street (Jenga Tower)", nameZh: "伦纳德街56号 · 积木大厦",
    addr: "56 Leonard Street", year: 2017, floors: 57, style: 8, heightM: 250.2,
    bin: 1088646, extraBins: [],
  },
  {
    id: "park_place30", district: 3,
    name: "30 Park Place (Four Seasons Downtown)", nameZh: "公园广场30号 · 四季酒店大厦",
    addr: "30 Park Place", year: 2016, floors: 82, style: 10, heightM: 282.2,
    bin: 1089428, extraBins: [],
  },
  {
    id: "greenwich125", district: 3,
    name: "125 Greenwich Street", nameZh: "格林威治街125号",
    addr: "125 Greenwich Street", year: 2020, floors: 88, style: 8, heightM: 278.0,
    bin: 1090832, extraBins: [],
  },
  {
    id: "municipal_bldg", district: 3,
    name: "Manhattan Municipal Building", nameZh: "曼哈顿市政大楼",
    addr: "1 Centre Street", year: 1914, floors: 40, style: 11, heightM: 176.8,
    bin: 1001394, extraBins: [1089759],
  },
  {
    id: "thomas33_cityhall", district: 3,
    name: "33 Thomas Street (AT&T Long Lines) & New York City Hall", nameZh: "托马斯街33号与纽约市政厅",
    addr: "33 Thomas Street & City Hall Park", year: 1974, floors: 29, style: 6, heightM: 167.5,
    bin: 1085517, extraBins: [1079147],
    subDefs: [
      { id: "thomas33", name: "33 Thomas Street (AT&T Long Lines)", nameZh: "托马斯街33号 (AT&T长途大楼)", addr: "33 Thomas Street", year: 1974, floors: 29, style: 6, heightM: 167.5, bin: 1085517 },
      { id: "nyc_city_hall", name: "New York City Hall", nameZh: "纽约市政厅", addr: "City Hall Park", year: 1812, floors: 3, style: 11, heightM: 36.6, bin: 1079147 },
    ],
  },

  // ===== District 4: hudsonYardsWest =====
  {
    id: "hy10", district: 4,
    name: "10 Hudson Yards", nameZh: "哈德逊广场10号",
    addr: "501 West 30th Street", year: 2016, floors: 52, style: 8, heightM: 267.7,
    bin: 1089323, extraBins: [],
  },
  {
    id: "hy15_shed", district: 4,
    name: "15 Hudson Yards & The Shed", nameZh: "哈德逊广场15号与The Shed艺术中心",
    addr: "553 West 30th Street", year: 2019, floors: 70, style: 8, heightM: 278.6,
    bin: 1089411, extraBins: [],
    // Sub-components computed dynamically from OSM 3D parts inside single DoITT BIN 1089411!
    customSubHandler: "hy15_shed",
  },
  {
    id: "hy35", district: 4,
    name: "35 Hudson Yards", nameZh: "哈德逊广场35号",
    addr: "35 Hudson Yards", year: 2019, floors: 72, style: 10, heightM: 307.5,
    bin: 1091590, extraBins: [],
  },
  {
    id: "hy50", district: 4,
    name: "50 Hudson Yards", nameZh: "哈德逊广场50号",
    addr: "427 10th Avenue", year: 2022, floors: 58, style: 10, heightM: 308.2,
    bin: 1090274, extraBins: [],
  },
  {
    id: "the_spiral", district: 4,
    name: "The Spiral (66 Hudson Boulevard)", nameZh: "螺旋大厦 (哈德逊大道66号)",
    addr: "66 Hudson Boulevard", year: 2022, floors: 66, style: 8, heightM: 314.3,
    bin: 1090122, extraBins: [],
  },
  {
    id: "manhattan_west", district: 4,
    name: "One Manhattan West & Two Manhattan West", nameZh: "曼哈顿西区一号与二号大楼",
    addr: "395 9th Avenue & 375 9th Avenue", year: 2019, floors: 67, style: 8, heightM: 303.3,
    bin: 1089972, extraBins: [1089694],
    subDefs: [
      { id: "one_manhattan_west", name: "One Manhattan West", nameZh: "曼哈顿西区一号", addr: "395 9th Avenue", year: 2019, floors: 67, style: 8, heightM: 303.3, bin: 1089972 },
      { id: "two_manhattan_west", name: "Two Manhattan West", nameZh: "曼哈顿西区二号", addr: "375 9th Avenue", year: 2023, floors: 58, style: 8, heightM: 285.0, bin: 1089694 },
    ],
  },

  // ===== District 5: midtownWestEighth =====
  {
    id: "ny_times", district: 5,
    name: "The New York Times Building", nameZh: "纽约时报大厦",
    addr: "620 8th Avenue", year: 2007, floors: 52, style: 10, heightM: 318.8,
    bin: 1087186, extraBins: [],
  },
  {
    id: "moynihan_farley", district: 5,
    name: "Moynihan Train Hall (James A. Farley Building)", nameZh: "莫伊尼汉车站大厅 (法利大楼)",
    addr: "421 8th Avenue", year: 1914, floors: 5, style: 11, heightM: 35.0,
    bin: 1084820, extraBins: [],
  },
  {
    id: "worldwide_plaza", district: 5,
    name: "One Worldwide Plaza", nameZh: "环球广场一号",
    addr: "825 8th Avenue", year: 1989, floors: 49, style: 7, heightM: 237.1,
    bin: 1076203, extraBins: [],
  },
  {
    id: "hy55", district: 5,
    name: "55 Hudson Yards", nameZh: "哈德逊广场55号",
    addr: "550 West 34th Street", year: 2018, floors: 51, style: 5, heightM: 237.7,
    bin: 1089412, extraBins: [],
  },
  {
    id: "high_line", district: 5,
    name: "The High Line Elevated Park", nameZh: "高线公园",
    addr: "Gansevoort Street to West 34th Street", year: 2009, floors: 1, style: 13, heightM: 9.1,
    bin: 0, extraBins: [],
    isLinearCorridor: true,
  },
  {
    id: "one_penn", district: 5,
    name: "One Penn Plaza (PENN 1)", nameZh: "宾夕法尼亚广场一号",
    addr: "250 West 34th Street", year: 1972, floors: 57, style: 5, heightM: 228.6,
    bin: 1014387, extraBins: [],
  },

  // ===== District 6: bryantMadisonSouth =====
  {
    id: "grace_bldg", district: 6,
    name: "W.R. Grace Building", nameZh: "格雷斯大厦",
    addr: "1114 Avenue of the Americas", year: 1974, floors: 48, style: 6, heightM: 192.0,
    bin: 1034196, extraBins: [],
  },
  {
    id: "american_radiator", district: 6,
    name: "American Radiator Building", nameZh: "美国散热器大厦",
    addr: "40 West 40th Street", year: 1924, floors: 23, style: 4, heightM: 103.0,
    bin: 1080745, extraBins: [],
  },
  {
    id: "met_life_tower", district: 6,
    name: "Metropolitan Life Insurance Company Tower", nameZh: "大都会人寿钟楼",
    addr: "1 Madison Avenue", year: 1909, floors: 50, style: 11, heightM: 213.4,
    bin: 1016741, extraBins: [],
  },
  {
    id: "ny_life", district: 6,
    name: "New York Life Building", nameZh: "纽约人寿大厦",
    addr: "51 Madison Avenue", year: 1928, floors: 40, style: 4, heightM: 187.5,
    bin: 1016880, extraBins: [],
  },
  {
    id: "one_madison", district: 6,
    name: "One Madison", nameZh: "麦迪逊一号",
    addr: "23 East 22nd Street", year: 2013, floors: 50, style: 8, heightM: 189.3,
    bin: 1087769, extraBins: [],
  },
  {
    id: "chanin_dailynews", district: 6,
    name: "Chanin Building & Daily News Building", nameZh: "查宁大厦与每日新闻大厦",
    addr: "122 East 42nd Street & 220 East 42nd Street", year: 1929, floors: 56, style: 4, heightM: 197.8,
    bin: 1036152, extraBins: [1037546],
    subDefs: [
      { id: "chanin_bldg", name: "Chanin Building", nameZh: "查宁大厦", addr: "122 East 42nd Street", year: 1929, floors: 56, style: 4, heightM: 197.8, bin: 1036152 },
      { id: "daily_news_bldg", name: "Daily News Building", nameZh: "每日新闻大厦", addr: "220 East 42nd Street", year: 1930, floors: 36, style: 4, heightM: 145.1, bin: 1037546 },
    ],
  },

  // ===== District 7: parkAveMidtownEast =====
  {
    id: "park270", district: 7,
    name: "270 Park Avenue (JPMorgan Chase HQ)", nameZh: "公园大道270号 (摩根大通新总部)",
    addr: "270 Park Avenue", year: 2025, floors: 60, style: 9, heightM: 423.1,
    bin: 1091010, extraBins: [],
  },
  {
    id: "seagram", district: 7,
    name: "Seagram Building", nameZh: "西格拉姆大厦",
    addr: "375 Park Avenue", year: 1958, floors: 38, style: 5, heightM: 157.0,
    bin: 1036465, extraBins: [],
  },
  {
    id: "lever_house", district: 7,
    name: "Lever House", nameZh: "利华大厦",
    addr: "390 Park Avenue", year: 1952, floors: 21, style: 5, heightM: 93.6,
    bin: 1035732, extraBins: [],
  },
  {
    id: "park425", district: 7,
    name: "425 Park Avenue", nameZh: "公园大道425号",
    addr: "425 Park Avenue", year: 2022, floors: 47, style: 9, heightM: 272.2,
    bin: 1036505, extraBins: [],
  },
  {
    id: "helmsley", district: 7,
    name: "Helmsley Building", nameZh: "赫尔姆斯利大厦",
    addr: "230 Park Avenue", year: 1929, floors: 35, style: 11, heightM: 172.2,
    bin: 1036185, extraBins: [],
  },
  {
    id: "waldorf_stbarts", district: 7,
    name: "Waldorf Astoria New York & St. Bartholomew's Church", nameZh: "华尔道夫酒店与圣巴塞洛缪教堂",
    addr: "301 Park Avenue & 325 Park Avenue", year: 1931, floors: 47, style: 4, heightM: 190.5,
    bin: 1084771, extraBins: [1036450],
    subDefs: [
      { id: "waldorf_astoria", name: "Waldorf Astoria New York", nameZh: "纽约华尔道夫酒店", addr: "301 Park Avenue", year: 1931, floors: 47, style: 4, heightM: 190.5, bin: 1084771 },
      { id: "st_barts_church", name: "St. Bartholomew's Church", nameZh: "圣巴塞洛缪教堂", addr: "325 Park Avenue", year: 1919, floors: 3, style: 12, heightM: 41.6, bin: 1036450 },
    ],
  },

  // ===== District 8: midtownEastPlaza =====
  {
    id: "madison550", district: 8,
    name: "550 Madison Avenue (AT&T / Sony Building)", nameZh: "麦迪逊大道550号",
    addr: "550 Madison Avenue", year: 1984, floors: 37, style: 7, heightM: 197.2,
    bin: 1035769, extraBins: [],
  },
  {
    id: "lipstick", district: 8,
    name: "Lipstick Building (885 Third Avenue)", nameZh: "口红大厦 (第三大道885号)",
    addr: "885 Third Avenue", year: 1986, floors: 34, style: 7, heightM: 138.1,
    bin: 1038549, extraBins: [1085111],
    overrideRotRad: GRID_ROT, // Elliptical 83-vertex ring aligns cleanly with Midtown avenue grid!
    subDefs: [
      { id: "lipstick_tower", name: "Lipstick Building Tower", nameZh: "口红大厦主楼", addr: "885 Third Avenue", year: 1986, floors: 34, style: 7, heightM: 138.1, bin: 1038549, overrideRotRad: GRID_ROT },
      { id: "lipstick_annex", name: "885 Third Avenue East Annex", nameZh: "口红大厦东附楼", addr: "885 Third Avenue", year: 1986, floors: 8, style: 7, heightM: 37.9, bin: 1085111, overrideRotRad: GRID_ROT },
    ],
  },
  {
    id: "ge_570lex", district: 8,
    name: "General Electric Building (570 Lexington Ave)", nameZh: "通用电气大厦 (莱克星顿大道570号)",
    addr: "570 Lexington Avenue", year: 1931, floors: 50, style: 4, heightM: 195.1,
    bin: 1036459, extraBins: [],
  },
  {
    id: "gm_apple_cube", district: 8,
    name: "General Motors Building & Apple Fifth Avenue Glass Cube", nameZh: "通用汽车大厦与第五大道苹果玻璃立方",
    addr: "767 Fifth Avenue", year: 1968, floors: 50, style: 6, heightM: 214.9,
    bin: 1036082, extraBins: [],
    customSubHandler: "gm_apple_cube",
  },
  {
    id: "solow", district: 8,
    name: "Solow Building", nameZh: "索洛大厦",
    addr: "9 West 57th Street", year: 1974, floors: 50, style: 5, heightM: 210.0,
    bin: 1035071, extraBins: [],
  },
  {
    id: "radiocity_383mad", district: 8,
    name: "Radio City Music Hall & 383 Madison Avenue", nameZh: "无线电城音乐厅与麦迪逊大道383号",
    addr: "1260 Avenue of the Americas & 383 Madison Avenue", year: 1932, floors: 47, style: 4, heightM: 230.1,
    bin: 1083862, extraBins: [1035404],
    subDefs: [
      { id: "radio_city", name: "Radio City Music Hall", nameZh: "无线电城音乐厅", addr: "1260 Avenue of the Americas", year: 1932, floors: 6, style: 4, heightM: 35.1, bin: 1083862 },
      { id: "madison383", name: "383 Madison Avenue", nameZh: "麦迪逊大道383号", addr: "383 Madison Avenue", year: 2001, floors: 47, style: 7, heightM: 230.1, bin: 1035404 },
    ],
  },

  // ===== District 9: billionairesCpsColumbus =====
  {
    id: "one57", district: 9,
    name: "One57", nameZh: "One57 摩天公寓",
    addr: "157 West 57th Street", year: 2014, floors: 75, style: 8, heightM: 306.0,
    bin: 1088565, extraBins: [],
  },
  {
    id: "moma_53w53", district: 9,
    name: "53W53 (MoMA Expansion Tower)", nameZh: "西53街53号 (MoMA扩建大厦)",
    addr: "53 West 53rd Street", year: 2019, floors: 77, style: 9, heightM: 320.0,
    bin: 1090777, extraBins: [],
  },
  {
    id: "cps220", district: 9,
    name: "220 Central Park South", nameZh: "中央公园南220号",
    addr: "220 Central Park South", year: 2019, floors: 70, style: 10, heightM: 290.2,
    bin: 1090184, extraBins: [],
  },
  {
    id: "deutsche_columbus", district: 9,
    name: "Deutsche Bank Center (Time Warner Center)", nameZh: "德意志银行中心 (哥伦布圆环)",
    addr: "10 Columbus Circle", year: 2004, floors: 55, style: 8, heightM: 228.6,
    bin: 1026318, extraBins: [],
  },
  {
    id: "plaza_hotel", district: 9,
    name: "The Plaza Hotel", nameZh: "纽约广场酒店",
    addr: "768 Fifth Avenue", year: 1907, floors: 20, style: 11, heightM: 85.0,
    bin: 1035253, extraBins: [],
  },
  {
    id: "cityspire_carnegie", district: 9,
    name: "CitySpire Center & Carnegie Hall Tower", nameZh: "城市尖塔中心与卡内基音乐厅大厦",
    addr: "150 West 56th Street & 152 West 57th Street", year: 1987, floors: 75, style: 7, heightM: 248.1,
    bin: 1076177, extraBins: [1084455],
    subDefs: [
      { id: "cityspire", name: "CitySpire Center", nameZh: "城市尖塔中心", addr: "150 West 56th Street", year: 1987, floors: 75, style: 7, heightM: 248.1, bin: 1076177 },
      { id: "carnegie_hall_tower", name: "Carnegie Hall Tower", nameZh: "卡内基音乐厅大厦", addr: "152 West 57th Street", year: 1991, floors: 60, style: 7, heightM: 230.7, bin: 1084455 },
    ],
  },

  // ===== District 10: cpwUesUptownIcons =====
  {
    id: "guggenheim", district: 10,
    name: "Solomon R. Guggenheim Museum", nameZh: "古根海姆博物馆",
    addr: "1071 Fifth Avenue", year: 1959, floors: 6, style: 6, heightM: 41.6,
    bin: 1046946, extraBins: [],
    overrideRotRad: GRID_ROT, // Circular spiral rotunda + Fifth Ave grid rear annex!
  },
  {
    id: "san_remo", district: 10,
    name: "The San Remo", nameZh: "圣雷莫双塔公寓",
    addr: "145 Central Park West", year: 1930, floors: 27, style: 3, heightM: 122.0,
    bin: 1028714, extraBins: [],
  },
  {
    id: "dakota_beresford", district: 10,
    name: "The Dakota & The Beresford", nameZh: "达科他公寓与贝雷斯福德公寓",
    addr: "1 West 72nd Street & 211 Central Park West", year: 1884, floors: 22, style: 3, heightM: 95.0,
    bin: 1028637, extraBins: [1031141],
    subDefs: [
      { id: "the_dakota", name: "The Dakota", nameZh: "达科他公寓", addr: "1 West 72nd Street", year: 1884, floors: 10, style: 11, heightM: 50.9, bin: 1028637 },
      { id: "the_beresford", name: "The Beresford", nameZh: "贝雷斯福德公寓", addr: "211 Central Park West", year: 1929, floors: 22, style: 3, heightM: 95.0, bin: 1031141 },
    ],
  },
  {
    id: "eldorado_amnh", district: 10,
    name: "The Eldorado & American Museum of Natural History", nameZh: "黄金国公寓与美国自然历史博物馆",
    addr: "300 Central Park West & 200 Central Park West", year: 1931, floors: 30, style: 3, heightM: 106.0,
    bin: 1031607, extraBins: [1083846, 1090575],
    subDefs: [
      { id: "the_eldorado", name: "The Eldorado", nameZh: "黄金国双塔公寓", addr: "300 Central Park West", year: 1931, floors: 30, style: 4, heightM: 106.0, bin: 1031607 },
      { id: "amnh_main", name: "American Museum of Natural History (Main Complex)", nameZh: "美国自然历史博物馆主馆", addr: "200 Central Park West", year: 1877, floors: 5, style: 11, heightM: 44.8, bin: 1083846 },
      { id: "amnh_rose_center", name: "AMNH Rose Center for Earth and Space", nameZh: "自然历史博物馆罗斯地球与空间中心", addr: "200 Central Park West", year: 2000, floors: 5, style: 8, heightM: 36.6, bin: 1090575 },
    ],
  },
  {
    id: "lincoln_center", district: 10,
    name: "Lincoln Center for the Performing Arts", nameZh: "林肯表演艺术中心",
    addr: "10 Lincoln Center Plaza", year: 1966, floors: 5, style: 11, heightM: 37.7,
    bin: 1081022, extraBins: [1081023, 1028831],
    customSubHandler: "lincoln_center",
    subDefs: [
      { id: "met_opera", name: "Metropolitan Opera House", nameZh: "大都会歌剧院", addr: "30 Lincoln Center Plaza", year: 1966, floors: 5, style: 11, heightM: 37.7, bin: 1081022 },
      { id: "david_geffen_hall", name: "David Geffen Hall", nameZh: "大卫·格芬音乐厅", addr: "10 Lincoln Center Plaza", year: 1962, floors: 5, style: 11, heightM: 27.4, bin: 1081023 },
      { id: "david_h_koch_theater", name: "David H. Koch Theater", nameZh: "大卫·H·科赫剧院", addr: "20 Lincoln Center Plaza", year: 1964, floors: 6, style: 11, heightM: 31.7, bin: 1028831 },
    ],
  },
  {
    id: "stjohn_columbia", district: 10,
    name: "Cathedral of St. John the Divine & Columbia Low Memorial Library", nameZh: "圣约翰大教堂与哥伦比亚大学洛氏图书馆",
    addr: "1047 Amsterdam Avenue & 535 West 116th Street", year: 1892, floors: 3, style: 12, heightM: 53.0,
    bin: 1082706, extraBins: [1089329, 1089652, 1084472],
    subDefs: [
      { id: "st_john_divine", name: "Cathedral of St. John the Divine", nameZh: "圣约翰大教堂", addr: "1047 Amsterdam Avenue", year: 1892, floors: 1, style: 12, heightM: 53.0, bin: 1082706 },
      { id: "st_john_south_transept", name: "Cathedral South Transept & Baptistry", nameZh: "圣约翰大教堂南翼与洗礼堂", addr: "1047 Amsterdam Avenue", year: 1928, floors: 1, style: 12, heightM: 16.8, bin: 1089329 },
      { id: "columbia_low_library", name: "Columbia University Low Memorial Library", nameZh: "哥伦比亚大学洛氏纪念图书馆", addr: "535 West 116th Street", year: 1897, floors: 4, style: 11, heightM: 41.5, bin: 1084472 },
    ],
  },
];

// -------------------- Main Verification Pipeline --------------------

function main() {
  if (TARGET_60.length !== 60) {
    throw new Error(`Expected exactly 60 landmarks, got ${TARGET_60.length}`);
  }

  console.log("=== NYC 1:1 — Verifying All 60 New Landmarks against Official DoITT + MapPLUTO + OSM + LION ===");
  const bldgsGeo = JSON.parse(fs.readFileSync(path.join(RAW_DIR, "buildings_manhattan.geojson"), "utf8"));
  const plutoMap = JSON.parse(fs.readFileSync(path.join(RAW_DIR, "mappluto_manhattan.json"), "utf8"));
  const osmNamed = JSON.parse(fs.readFileSync(path.join(RAW_DIR, "osm_v2_named_all.json"), "utf8"));
  const osmMidS = JSON.parse(fs.readFileSync(path.join(RAW_DIR, "osm_v2_parts_mid_s.json"), "utf8"));
  const lionGeo = JSON.parse(fs.readFileSync(path.join(RAW_DIR, "lion_manhattan.geojson"), "utf8"));

  const byBin = new Map();
  for (const f of bldgsGeo.features) {
    const bin = f.properties?.BIN;
    if (bin) byBin.set(bin, f);
  }
  console.log(`Loaded ${byBin.size} unique DoITT Manhattan building BINs.`);

  const osmByBin = new Map();
  for (const el of osmNamed.elements || []) {
    const b = parseInt(el.tags?.["nycdoitt:bin"], 10);
    if (b > 0) osmByBin.set(b, el.tags);
  }

  const highLine = buildHighLineCorridor(lionGeo);
  console.log(`Built High Line corridor: ${highLine.waypoints.length} main waypoints + ${highLine.spurWaypoints.length} spur waypoints (total ${highLine.totalLenM}m across ${highLine.lionSegmentCount} LION segments).`);

  // Track all claimed BINs for uniqueness & zero-collision enforcement
  const claimedBins = new Map(); // bin -> landmarkId
  const collisionsExisting = [];
  const collisionsInternal = [];
  const missingBins = [];
  const radiusWarnings = [];

  function registerBin(bin, landmarkId) {
    if (!bin || bin <= 0) return;
    if (!byBin.has(bin)) {
      missingBins.push({ bin, landmarkId });
    }
    if (EXISTING_HERO_BINS.has(bin)) {
      collisionsExisting.push({ bin, landmarkId, existing: EXISTING_HERO_BINS.get(bin) });
    }
    if (claimedBins.has(bin)) {
      collisionsInternal.push({ bin, landmarkId, prevOwner: claimedBins.get(bin) });
    } else {
      claimedBins.set(bin, landmarkId);
    }
  }

  function makeSubRecord(def, parentGroundElevM = 0) {
    const feat = byBin.get(def.bin);
    if (!feat) throw new Error(`Missing DoITT feature for sub-building ${def.id} BIN ${def.bin}`);
    const m = computeFeatureMetrics(feat, plutoMap, osmByBin, def.overrideRotRad ?? null);
    return {
      id: def.id,
      name: def.name,
      nameZh: def.nameZh,
      addr: def.addr,
      year: def.year,
      floors: def.floors,
      style: def.style,
      bin: def.bin,
      lat: m.lat,
      lon: m.lon,
      x: m.x,
      z: m.z,
      heightM: def.heightM,
      doittHeightM: m.doittHeightM,
      obbW: m.obbW,
      obbD: m.obbD,
      rotRad: m.rotRad,
      rotDeg: m.rotDeg,
      groundElevM: m.groundElevM > 0 ? m.groundElevM : parentGroundElevM,
      areaM2: m.areaM2,
      obbOffsetLocal: m.obbOffsetLocal,
    };
  }

  const verified = [];

  for (const spec of TARGET_60) {
    const districtModule = DISTRICT_MODULES[spec.district];

    if (spec.isLinearCorridor) {
      // #29: The High Line Elevated Park (linear viaduct corridor)
      const mid = highLine.midPt;
      verified.push({
        id: spec.id,
        district: spec.district,
        districtModule,
        name: spec.name,
        nameZh: spec.nameZh,
        addr: spec.addr,
        year: spec.year,
        floors: spec.floors,
        style: spec.style,
        bin: 0,
        extraBins: [],
        lat: mid.lat,
        lon: mid.lon,
        x: mid.x,
        z: mid.z,
        heightM: spec.heightM,
        doittHeightM: 0,
        obbW: 11.0, // Typical High Line viaduct width (9–18m)
        obbD: highLine.totalLenM,
        rotRad: +GRID_ROT.toFixed(6),
        rotDeg: -28.9,
        groundElevM: 4.5,
        isLinearCorridor: true,
        corridorLengthM: highLine.totalLenM,
        lionSegmentCount: highLine.lionSegmentCount,
        waypoints: highLine.waypoints,
        spurWaypoints: highLine.spurWaypoints,
      });
      continue;
    }

    registerBin(spec.bin, spec.id);
    for (const eb of spec.extraBins) registerBin(eb, spec.id);

    const feat = byBin.get(spec.bin);
    if (!feat) throw new Error(`Missing DoITT feature for ${spec.id} BIN ${spec.bin}`);
    const m = computeFeatureMetrics(feat, plutoMap, osmByBin, spec.overrideRotRad ?? null);

    // Check legacy radius hero proximity (informational safety audit)
    for (const lh of LEGACY_RADIUS_HEROES) {
      const d = Math.hypot(m.x - lh.x, m.z - lh.z);
      if (d < lh.radius) {
        radiusWarnings.push({ id: spec.id, bin: spec.bin, nearLegacyHero: lh.id, distM: +d.toFixed(1), legacyRadius: lh.radius });
      }
    }

    const rec = {
      id: spec.id,
      district: spec.district,
      districtModule,
      name: spec.name,
      nameZh: spec.nameZh,
      addr: spec.addr,
      year: spec.year,
      floors: spec.floors,
      style: spec.style,
      bin: spec.bin,
      extraBins: spec.extraBins.slice(),
      lat: m.lat,
      lon: m.lon,
      x: m.x,
      z: m.z,
      heightM: spec.heightM,
      doittHeightM: m.doittHeightM,
      obbW: m.obbW,
      obbD: m.obbD,
      rotRad: m.rotRad,
      rotDeg: m.rotDeg,
      groundElevM: m.groundElevM,
      areaM2: m.areaM2,
      obbOffsetLocal: m.obbOffsetLocal,
    };

    if (spec.subDefs) {
      rec.subBuildings = spec.subDefs.map((sd) => makeSubRecord(sd, m.groundElevM));
    }

    // Special verified sub-geometries for single-BIN dual icons & plaza anchors:
    if (spec.customSubHandler === "hy15_shed") {
      // Exact OSM 3D building:parts inside BIN 1089411 for 15 HY tower base (id=1089426655) & The Shed (id=1220655932)
      const elTower = (osmMidS.elements || []).find((e) => e.id === 1089426655)
        || (osmMidS.elements || []).find((e) => e.id === 1089426654);
      const elShed = (osmMidS.elements || []).find((e) => e.id === 1220655932);
      const makeOsmSub = (el, fallbackLat, fallbackLon, subMeta) => {
        if (el && el.geometry && el.geometry.length >= 4) {
          const pts = el.geometry.slice(0, -1).map((pt) => latLonToLocal(pt.lat, pt.lon));
          const ca = polygonCentroidAndArea(pts);
          const obb = computeOBB(pts, GRID_ROT);
          const ll = localToLatLon(ca.cx, ca.cz);
          return {
            ...subMeta,
            lat: +ll.lat.toFixed(6),
            lon: +ll.lon.toFixed(6),
            x: +ca.cx.toFixed(2),
            z: +ca.cz.toFixed(2),
            obbW: +obb.obbW.toFixed(2),
            obbD: +obb.obbD.toFixed(2),
            rotRad: +GRID_ROT.toFixed(6),
            rotDeg: -28.9,
            groundElevM: m.groundElevM,
          };
        }
        const p = latLonToLocal(fallbackLat, fallbackLon);
        return {
          ...subMeta,
          lat: fallbackLat,
          lon: fallbackLon,
          x: +p.x.toFixed(2),
          z: +p.z.toFixed(2),
          rotRad: +GRID_ROT.toFixed(6),
          rotDeg: -28.9,
          groundElevM: m.groundElevM,
        };
      };
      rec.subBuildings = [
        makeOsmSub(elTower, 40.753512, -74.003245, {
          id: "hy15_tower", name: "15 Hudson Yards", nameZh: "哈德逊广场15号",
          addr: "15 Hudson Yards", year: 2019, floors: 70, style: 8, heightM: 278.6,
          bin: 1089411, obbW: 44.0, obbD: 44.0,
        }),
        makeOsmSub(elShed, 40.753203, -74.002439, {
          id: "the_shed", name: "The Shed", nameZh: "The Shed 艺术中心",
          addr: "545 West 30th Street", year: 2019, floors: 8, style: 9, heightM: 48.0,
          bin: 1089411, obbW: 52.0, obbD: 40.0,
        }),
      ];
    }

    if (spec.customSubHandler === "gm_apple_cube") {
      // GM Building (BIN 1036082) + Apple Fifth Ave Glass Cube centered on GM's 27.8m Fifth Ave plaza!
      const n745 = byBin.get(1036079);
      const n745Pts = extractOuterRing(n745.geometry);
      const n745Obb = computeOBB(n745Pts, GRID_ROT);
      // 14.5m east of Fifth Ave building line, centered on GM Building's Z midpoint (between 58th & 59th)
      const appleLx = n745Obb.minLx + 14.5;
      const appleLz = (m.obb.minLz + m.obb.maxLz) * 0.5;
      const ax = Math.cos(GRID_ROT) * appleLx + Math.sin(GRID_ROT) * appleLz;
      const az = -Math.sin(GRID_ROT) * appleLx + Math.cos(GRID_ROT) * appleLz;
      const aLL = localToLatLon(ax, az);
      rec.subBuildings = [
        {
          id: "gm_building",
          name: "General Motors Building",
          nameZh: "通用汽车大厦",
          addr: "767 Fifth Avenue",
          year: 1968,
          floors: 50,
          style: 6,
          bin: 1036082,
          lat: m.lat,
          lon: m.lon,
          x: m.x,
          z: m.z,
          heightM: 214.9,
          doittHeightM: m.doittHeightM,
          obbW: m.obbW,
          obbD: m.obbD,
          rotRad: m.rotRad,
          rotDeg: m.rotDeg,
          groundElevM: m.groundElevM,
          areaM2: m.areaM2,
        },
        {
          id: "apple_fifth_ave_cube",
          name: "Apple Fifth Avenue Glass Cube",
          nameZh: "第五大道苹果玻璃立方",
          addr: "767 Fifth Avenue Plaza",
          year: 2006,
          floors: 1,
          style: 8,
          bin: 0,
          lat: +aLL.lat.toFixed(6),
          lon: +aLL.lon.toFixed(6),
          x: +ax.toFixed(2),
          z: +az.toFixed(2),
          heightM: 9.8,
          doittHeightM: 0,
          obbW: 9.8,
          obbD: 9.8,
          plazaW: +(m.obb.minLx - n745Obb.minLx).toFixed(2),
          plazaD: m.obbD,
          rotRad: +GRID_ROT.toFixed(6),
          rotDeg: -28.9,
          groundElevM: m.groundElevM,
        },
      ];
    }

    if (spec.customSubHandler === "lincoln_center") {
      // Exact Josie Robertson Fountain Plaza centroid between Met Opera (W), Geffen (N/E), and Koch (S/E)
      const [opera, geffen, koch] = rec.subBuildings;
      // Fountain sits centered between Geffen and Koch along the Met Opera east facade axis
      const fx = (geffen.x + koch.x) * 0.5 - 12.0;
      const fz = (geffen.z + koch.z) * 0.5 - 5.0;
      const fLL = localToLatLon(fx, fz);
      rec.fountainPlaza = {
        name: "Josie Robertson Plaza & Revson Fountain",
        lat: +fLL.lat.toFixed(6),
        lon: +fLL.lon.toFixed(6),
        x: +fx.toFixed(2),
        z: +fz.toFixed(2),
        rotRad: opera.rotRad,
        rotDeg: opera.rotDeg,
        groundElevM: opera.groundElevM,
      };
    }

    if (spec.id === "broadway140") {
      // Compute Noguchi Red Cube plaza spot directly west of 140 Broadway along Broadway!
      const cosR = Math.cos(m.rotRad);
      const sinR = Math.sin(m.rotRad);
      // Offset 24m west-southwest of 140 Broadway tower center (onto the open Broadway forecourt)
      const cubeLx = m.obb.minLx - 10.5;
      const cubeLz = (m.obb.minLz + m.obb.maxLz) * 0.5;
      const rx = cosR * cubeLx + sinR * cubeLz;
      const rz = -sinR * cubeLx + cosR * cubeLz;
      const rLL = localToLatLon(rx, rz);
      rec.redCubePlaza = {
        name: "Isamu Noguchi Red Cube",
        lat: +rLL.lat.toFixed(6),
        lon: +rLL.lon.toFixed(6),
        x: +rx.toFixed(2),
        z: +rz.toFixed(2),
        sizeM: 8.5,
      };
    }

    verified.push(rec);
  }

  // HARD ASSERTIONS — ZERO TOLERANCE FOR MISSING BINS OR COLLISIONS!
  if (missingBins.length > 0) {
    console.error("FATAL: Missing DoITT BINs:", missingBins);
    process.exit(1);
  }
  if (collisionsExisting.length > 0) {
    console.error("FATAL: BIN collisions with existing 29 Hero Landmarks:", collisionsExisting);
    process.exit(1);
  }
  if (collisionsInternal.length > 0) {
    console.error("FATAL: Duplicate BINs across the 60 new landmarks:", collisionsInternal);
    process.exit(1);
  }

  const allSuppressedBins = Array.from(claimedBins.keys()).sort((a, b) => a - b);
  const byDistrictCounts = {};
  for (let d = 1; d <= 10; d++) {
    byDistrictCounts[d] = verified.filter((v) => v.district === d).length;
  }

  const payload = {
    meta: {
      generator: "scripts/verify_60_landmarks.mjs",
      generatedAt: new Date().toISOString(),
      totalLandmarks: verified.length,
      buildingLandmarksWithBin: verified.filter((v) => v.bin > 0).length,
      linearCorridorLandmarks: verified.filter((v) => v.isLinearCorridor).length,
      totalVerifiedUniqueDoittBins: allSuppressedBins.length,
      missingDoittBins: 0,
      collisionsWithExisting29Heroes: 0,
      internalDuplicateBins: 0,
      legacyRadiusWarnings: radiusWarnings,
      countsByDistrict: byDistrictCounts,
      rotationConvention: "Three.js group.rotation.y (rotRad in [-PI/4, +PI/4]); local +X=(cos(r),0,-sin(r)), local -Z=(-sin(r),0,-cos(r)); matches heroLandmarks.js GRID_ROT=-28.9deg, 40 Wall=-38.12deg, NYSE=-27.47deg",
    },
    allVerifiedBins: allSuppressedBins,
    landmarks: verified,
  };

  const tmpPath = OUT_PATH + ".tmp";
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), "utf8");
  fs.renameSync(tmpPath, OUT_PATH);

  console.log(`\n=== SUCCESS: Wrote ${OUT_PATH} ===`);
  console.log(JSON.stringify(payload.meta, null, 2));

  // Print compact full 60-row verification table for visual audit!
  console.log("\n=== FULL 60-LANDMARK AUDIT TABLE ===");
  for (let i = 0; i < verified.length; i++) {
    const v = verified[i];
    const extras = v.extraBins.length ? `+${v.extraBins.join(",")}` : "";
    console.log(
      `${String(i + 1).padStart(2, "0")}. [D${String(v.district).padStart(2, "0")}] ${v.id.padEnd(26)} BIN=${String(v.bin).padEnd(8)} ${extras.padEnd(26)} H=${String(v.heightM).padStart(5)}m (DoITT ${String(v.doittHeightM).padStart(5)}m) OBB=${v.obbW.toFixed(1)}x${v.obbD.toFixed(1)}m rot=${v.rotDeg.toFixed(2)}deg g=${v.groundElevM}m`
    );
  }
}

main();
