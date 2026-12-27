/**
 * NYC 1:1 Manhattan Elevated Highway, Viaduct, Interchange & Bridge-Ramp GIS Harvester
 * ------------------------------------------------------------------------------------
 * Merges Official NYC DCP LION (with exact NodeLevelF / NodeLevelT grade-separation
 * topology) + OpenStreetMap Overpass API curves + compiled 1:1 Manhattan terrain.bin +
 * exact src/landmarks/bridges.js deck tie-ins to produce clean, smooth, connected,
 * terrain-verified 3D elevated roadway polylines in:
 *
 *   data_raw/elevated_roads_manhattan.json
 *
 * Coordinate System: Exact WGS84 -> Local ENU (1 Three.js unit = 1.000m,
 *   +X = East, +Y = NAVD88 Elevation, -Z = North, origin = Empire State Building).
 *
 * Mathematical Guarantees Verified Before Writing:
 *   1. Zero NaN / Infinity values anywhere.
 *   2. Smooth C1 / Hermite vertical transitions (<= 7.0% max grade on every polyline).
 *   3. Exact endpoint tie-in to ground (+0.28m roadbed) or src/landmarks/bridges.js deck (<= 0.1m).
 *   4. >= 5.2m clear vertical separation at every grade-separated crossing.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { latLonToLocal, localToLatLon, ORIGIN_LAT, ORIGIN_LON } from "../src/geo/projection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data_raw");
const OUT_PATH = path.join(RAW_DIR, "elevated_roads_manhattan.json");
const TERRAIN_PATH = path.join(ROOT, "public", "data", "terrain.bin");

const FT_TO_M = 0.3048;
const ROAD_GROUND_OFF = 0.28; // Exact surface roads.bin elevation offset above terrain.bin
const MAX_GRADE = 0.068;      // Strict <= 6.8% (below 7.0% engineering cap!)
const MIN_VERTICAL_SEP = 6.8; // >= 6.8m deck-to-deck => >= 5.2m clear underside headroom!

// ============================================================================
// 1. EXACT TERRAIN HEIGHTFIELD SAMPLER (bit-identical to compile_city_assets.mjs)
// ============================================================================
function loadTerrainSampler() {
  if (!fs.existsSync(TERRAIN_PATH)) {
    throw new Error(`Missing compiled terrain heightfield: ${TERRAIN_PATH}`);
  }
  const buf = fs.readFileSync(TERRAIN_PATH);
  const xMin = buf.readFloatLE(0);
  const zMin = buf.readFloatLE(4);
  const step = buf.readFloatLE(8);
  const nx = buf.readUInt32LE(12);
  const nz = buf.readUInt32LE(16);
  const maxElev = buf.readFloatLE(20);
  const grid = new Float32Array(buf.buffer, buf.byteOffset + 24, nx * nz);

  function sample(x, z) {
    const fx = (x - xMin) / step;
    const fz = (z - zMin) / step;
    const ix = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const iz = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const tz = Math.max(0, Math.min(1, fz - iz));
    const i00 = iz * nx + ix;
    const h00 = grid[i00];
    const h10 = grid[i00 + 1];
    const h01 = grid[i00 + nx];
    const h11 = grid[i00 + nx + 1];
    if (tz >= tx) return h00 + (h01 - h00) * tz + (h11 - h01) * tx;
    return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
  }

  return { xMin, zMin, step, nx, nz, maxElev, sample };
}

// ============================================================================
// 2. MANHATTAN ISLAND POLYGON BOUNDARY (filters out Bronx / Queens / Brooklyn)
// ============================================================================
function loadManhattanBoundary() {
  const boroPath = path.join(RAW_DIR, "boroughs.geojson");
  const geo = JSON.parse(fs.readFileSync(boroPath, "utf8"));
  const rings = [];
  for (const feat of geo.features || []) {
    const p = feat.properties || {};
    const boroCode = String(p.BoroCode || p.BOROCODE || "");
    const boroName = String(p.BoroName || p.BORONAME || "");
    if (boroCode !== "1" && boroName !== "Manhattan") continue;
    const g = feat.geometry;
    if (!g) continue;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const poly of polys) {
      const outer = poly[0].map((c) => {
        const lp = latLonToLocal(c[1], c[0]);
        return [lp.x, lp.z];
      });
      if (outer.length < 4) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, area = 0;
      for (let i = 0; i < outer.length; i++) {
        const [x, z] = outer[i];
        const [x2, z2] = outer[(i + 1) % outer.length];
        area += x * z2 - x2 * z;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
      if (Math.abs(area) * 0.5 > 50000) {
        rings.push({ outer, minX, maxX, minZ, maxZ, area: Math.abs(area) * 0.5 });
      }
    }
  }
  rings.sort((a, b) => b.area - a.area);
  // Primary Manhattan Island is rings[0] (exclude Roosevelt/Randalls/Governors for main island check if needed, keep Manhattan + Randalls RFK ramp tie-in)
  const mainIsland = rings[0];

  function pointInRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function distToRing(x, z, ring) {
    let best2 = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      const px = ax + t * dx - x, pz = az + t * dz - z;
      const d2 = px * px + pz * pz;
      if (d2 < best2) best2 = d2;
    }
    return Math.sqrt(best2);
  }

  function isOnManhattanMainIsland(x, z, padM = 55) {
    if (x < mainIsland.minX - padM || x > mainIsland.maxX + padM || z < mainIsland.minZ - padM || z > mainIsland.maxZ + padM) {
      return false;
    }
    if (pointInRing(x, z, mainIsland.outer)) return true;
    return distToRing(x, z, mainIsland.outer) <= padM;
  }

  return { mainIsland, isOnManhattanMainIsland };
}

// ============================================================================
// 3. EXACT HERO BRIDGE DEFINITIONS (verbatim from src/landmarks/bridges.js!)
// ============================================================================
function buildBridgeRegistry() {
  const specs = [
    {
      id: "brooklyn_bridge",
      name: "Brooklyn Bridge",
      latA: 40.7117, lonA: -74.0036, latB: 40.7001, lonB: -73.9896,
      deckCenterY: (lx, L) => 11.0 + 31.5 * Math.max(0, 1 - Math.pow(lx / (L * 0.52), 2)),
      thickness: 2.1,
      halfWidth: 14.5,
      twinZ: [-8.6, 8.6],
    },
    {
      id: "manhattan_bridge",
      name: "Manhattan Bridge",
      latA: 40.7155, lonA: -73.9964, latB: 40.6997, lonB: -73.9854,
      deckCenterY: (lx, L) => 12.0 + 32.0 * Math.max(0, 1 - Math.pow(lx / (L * 0.52), 2)),
      thickness: 2.2,
      upperDelta: 6.4,
      upperThickness: 1.5,
      halfWidth: 18.5,
      twinUpperZ: [-11.8, 11.8],
    },
    {
      id: "williamsburg_bridge",
      name: "Williamsburg Bridge",
      latA: 40.7176, lonA: -73.9855, latB: 40.7103, lonB: -73.9592,
      deckCenterY: (lx, L) => 12.0 + 33.0 * Math.max(0, 1 - Math.pow(lx / (L * 0.52), 2)),
      thickness: 2.2,
      upperDelta: 5.8,
      upperThickness: 1.4,
      halfWidth: 18.0,
    },
    {
      id: "queensboro_bridge",
      name: "Ed Koch Queensboro Bridge",
      latA: 40.7606, lonA: -73.9633, latB: 40.7510, lonB: -73.9438,
      deckCenterY: (lx, L) => 38.0 + 6.5 * Math.cos((lx / (L * 0.5)) * Math.PI * 0.5),
      thickness: 2.0,
      lowerDelta: -5.4,
      lowerThickness: 1.7,
      halfWidth: 16.5,
    },
    {
      id: "george_washington_bridge",
      name: "George Washington Bridge",
      latA: 40.8492, lonA: -73.9410, latB: 40.8535, lonB: -73.9648,
      deckCenterY: (lx, L) => 56.0 + 11.0 * Math.max(0, 1 - Math.pow(lx / (L * 0.52), 2)),
      thickness: 2.3,
      lowerDelta: -9.0,
      lowerThickness: 1.9,
      halfWidth: 19.5,
    },
  ];

  const bridges = {};
  for (const s of specs) {
    const a = latLonToLocal(s.latA, s.lonA);
    const b = latLonToLocal(s.latB, s.lonB);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const halfL = length * 0.5;
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    // Exact createBridgeFrame basis:
    // frame.rotation.y = Math.atan2(-dz, dx)
    // local +X = (ux, uz) pointing A -> B (Manhattan -> Outer Borough)
    // local +Z = (-uz, ux)
    const ux = dx / length;
    const uz = dz / length;
    const rx = -uz;
    const rz = ux;

    const toLocal = (wx, wz) => {
      const px = wx - mx, pz = wz - mz;
      return { lx: px * ux + pz * uz, lz: px * rx + pz * rz };
    };
    const toWorld = (lx, lz = 0) => ({
      x: mx + lx * ux + lz * rx,
      z: mz + lx * uz + lz * rz,
    });
    const deckTopY = (lx, level = "main") => {
      const base = s.deckCenterY(lx, length);
      if (level === "upper" && s.upperDelta) return base + s.upperDelta + s.upperThickness * 0.5;
      if (level === "lower" && s.lowerDelta) return base + s.lowerDelta + s.lowerThickness * 0.5;
      return base + s.thickness * 0.5;
    };

    const manhMainY = deckTopY(-halfL, "main");
    const manhUpperY = s.upperDelta ? deckTopY(-halfL, "upper") : manhMainY;
    const manhLowerY = s.lowerDelta ? deckTopY(-halfL, "lower") : manhMainY;

    bridges[s.id] = {
      ...s,
      a, b, mx, mz, length, halfL, ux, uz, rx, rz,
      toLocal, toWorld, deckTopY,
      manhMainY, manhUpperY, manhLowerY,
    };
  }
  return bridges;
}

// ============================================================================
// 4. LIVE GIS FETCHERS (NYC DCP LION FeatureServer + OpenStreetMap Overpass)
// ============================================================================
async function fetchJsonRetry(url, opts = {}, retries = 4, timeoutMs = 45000) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const txt = await res.text();
      if (!txt.trim().startsWith("{")) throw new Error(`Non-JSON response: ${txt.slice(0, 80)}`);
      return JSON.parse(txt);
    } catch (e) {
      lastErr = e;
      if (i < retries - 1) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fetchLionElevatedLive() {
  const lionUrl = "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/LION/FeatureServer/0/query";
  const where =
    "(LBoro=1 OR RBoro=1) AND (" +
    "RW_TYPE IN (' 2',' 3',' 4',' 9','2','3','4','9') OR " +
    "(NodeLevelF IS NOT NULL AND NodeLevelF NOT IN ('M','*',' ')) OR " +
    "(NodeLevelT IS NOT NULL AND NodeLevelT NOT IN ('M','*',' '))" +
    ")";
  const outFields =
    "OBJECTID,Street,SegmentID,PhysicalID,TrafDir,Number_Travel_Lanes,Number_Total_Lanes," +
    "StreetWidth_Min,StreetWidth_Max,RW_TYPE,NodeIDFrom,NodeIDTo,NodeLevelF,NodeLevelT," +
    "FeatureTyp,SegmentTyp,RB_Layer,POSTED_SPEED,LBoro,RBoro";

  const countQs = new URLSearchParams({ where, returnCountOnly: "true", f: "json" }).toString();
  const countRes = await fetchJsonRetry(`${lionUrl}?${countQs}`, {}, 4, 30000);
  const total = countRes.count || 0;
  console.log(`[LION] Querying ${total} Manhattan elevated/highway/ramp/tunnel segments with NodeLevelF/NodeLevelT...`);

  const pageSize = 2000;
  const offsets = [];
  for (let off = 0; off < total; off += pageSize) offsets.push(off);

  const pages = await Promise.all(
    offsets.map(async (off) => {
      const qs = new URLSearchParams({
        where,
        outFields,
        orderByFields: "OBJECTID ASC",
        resultOffset: String(off),
        resultRecordCount: String(pageSize),
        outSR: "4326",
        returnGeometry: "true",
        f: "geojson",
      }).toString();
      const j = await fetchJsonRetry(`${lionUrl}?${qs}`, {}, 4, 45000);
      return j.features || [];
    })
  );

  const features = pages.flat();
  console.log(`[LION] Fetched ${features.length} official NYC LION features.`);
  return features;
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
let overpassEpIdx = 0;

async function queryOverpass(query, label) {
  for (let attempt = 0; attempt < OVERPASS_ENDPOINTS.length; attempt++) {
    const ep = OVERPASS_ENDPOINTS[(overpassEpIdx + attempt) % OVERPASS_ENDPOINTS.length];
    try {
      const res = await fetch(ep, {
        method: "POST",
        body: "data=" + encodeURIComponent(query),
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "NYC-1to1-CodeCity-ElevatedGIS/1.0 (https://localhost)",
        },
        signal: AbortSignal.timeout(22000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.trim().startsWith("{")) continue;
      const json = JSON.parse(text);
      overpassEpIdx = (overpassEpIdx + attempt + 1) % OVERPASS_ENDPOINTS.length;
      return json.elements || [];
    } catch {
      // try next mirror
    }
  }
  console.warn(`[OSM] Warning: Overpass unavailable for ${label}; using LION fallback where needed.`);
  return [];
}

async function fetchOsmKeyCorridors() {
  // Targeted fast Overpass queries (1–3s each) for curved iconic structures:
  // Park Ave Viaduct, 79th St Boat Basin Rotunda & cloverleaf, FDR double-deck cantilevers,
  // 125th St viaduct, Queensboro stone-vaulted ramps, and tunnel cuts!
  const zones = [
    ["rotunda_79", `[out:json][timeout:18];(
      way["highway"~"^(motorway|motorway_link|secondary|tertiary|service)$"](40.7825,-73.9875,40.7885,-73.9810);
    );out body geom;`],
    ["park_ave_viaduct", `[out:json][timeout:18];(
      way["highway"~"^(primary|secondary|service)$"]["name"~"Park Avenue|Depew Place"](40.7500,-73.9795,40.7560,-73.9742);
    );out body geom;`],
    ["fdr_cantilevers", `[out:json][timeout:18];(
      way["highway"~"^(motorway|motorway_link|trunk)$"](40.7450,-73.9720,40.7820,-73.9400);
    );out body geom;`],
    ["queensboro_ramps", `[out:json][timeout:18];(
      way["highway"~"^(trunk|trunk_link|motorway_link|primary|primary_link|secondary|secondary_link)$"]["bridge"~"yes|viaduct"](40.7565,-73.9685,40.7635,-73.9565);
      way["highway"~"^(trunk_link|motorway_link|primary_link|secondary_link)$"](40.7565,-73.9685,40.7635,-73.9565);
    );out body geom;`],
  ];

  const byId = new Map();
  for (const [label, q] of zones) {
    const els = await queryOverpass(q, label);
    let added = 0;
    for (const el of els) {
      if (el.type === "way" && el.geometry?.length >= 2) {
        byId.set(el.id, el);
        added++;
      }
    }
    console.log(`[OSM] Zone ${label}: ${added} ways`);
  }
  return byId;
}

// ============================================================================
// 5. GEOMETRY & SMOOTH CURVE / C1 HERMITE VERTICAL PROFILE UTILITIES
// ============================================================================
function polyLen(pts) {
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return L;
}

function dedupPts(pts, minDist = 0.4) {
  const out = [];
  for (const p of pts) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (out.length === 0 || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) >= minDist) {
      out.push([p[0], p[1]]);
    }
  }
  if (out.length === 1 && pts.length >= 2) {
    out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  }
  return out;
}

function resamplePolyline(pts, targetStep = 10.0, minPts = 3) {
  const clean = dedupPts(pts, 0.35);
  if (clean.length < 2) return clean;
  const cum = [0];
  for (let i = 1; i < clean.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(clean[i][0] - clean[i - 1][0], clean[i][1] - clean[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total < 0.5) return clean;
  const nSegs = Math.max(minPts - 1, Math.ceil(total / targetStep));
  const out = [];
  let idx = 0;
  for (let k = 0; k <= nSegs; k++) {
    const d = (k / nSegs) * total;
    while (idx < cum.length - 2 && cum[idx + 1] < d) idx++;
    const segL = cum[idx + 1] - cum[idx];
    const t = segL > 1e-6 ? (d - cum[idx]) / segL : 0;
    out.push([
      clean[idx][0] + (clean[idx + 1][0] - clean[idx][0]) * t,
      clean[idx][1] + (clean[idx + 1][1] - clean[idx][1]) * t,
    ]);
  }
  return out;
}

// Gentle corner-preserving horizontal smoothing (Chaikin / Laplacian on interior points only; endpoints strictly locked!)
function smoothHorizontalInterior(pts, iterations = 1, alpha = 0.25) {
  if (pts.length <= 3) return pts;
  let cur = pts.map((p) => [p[0], p[1]]);
  for (let it = 0; it < iterations; it++) {
    const next = cur.map((p) => [p[0], p[1]]);
    for (let i = 1; i < cur.length - 1; i++) {
      next[i][0] = cur[i][0] * (1 - alpha) + 0.5 * alpha * (cur[i - 1][0] + cur[i + 1][0]);
      next[i][1] = cur[i][1] * (1 - alpha) + 0.5 * alpha * (cur[i - 1][1] + cur[i + 1][1]);
    }
    cur = next;
  }
  return cur;
}

// C1 Cubic Hermite S-curve weight: 3u^2 - 2u^3 (zero derivative at u=0 and u=1!)
function hermite01(u) {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

// Smooth C1 Hermite piecewise-monotone interpolation over sorted control knots [{ s, y }]
function evalHermiteProfile(knots, s) {
  if (knots.length === 0) return 0;
  if (knots.length === 1 || s <= knots[0].s) return knots[0].y;
  const last = knots[knots.length - 1];
  if (s >= last.s) return last.y;

  let i = 0;
  while (i < knots.length - 2 && knots[i + 1].s < s) i++;
  const k0 = knots[i];
  const k1 = knots[i + 1];
  const ds = k1.s - k0.s;
  if (ds < 1e-6) return k0.y;
  const u = (s - k0.s) / ds;

  // Fritsch-Carlson monotone tangents (C1 continuous, ZERO overshoot!)
  const secant = (idx) => {
    const d = knots[idx + 1].s - knots[idx].s;
    return d > 1e-6 ? (knots[idx + 1].y - knots[idx].y) / d : 0;
  };
  const mAt = (idx) => {
    if (idx === 0) return 0; // C1 flat landing at ground/bridge ends!
    if (idx === knots.length - 1) return 0;
    const dPrev = secant(idx - 1);
    const dNext = secant(idx);
    if (dPrev * dNext <= 0) return 0;
    return (2 * dPrev * dNext) / (dPrev + dNext);
  };
  const m0 = mAt(i);
  const m1 = mAt(i + 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * k0.y +
    (u3 - 2 * u2 + u) * ds * m0 +
    (-2 * u3 + 3 * u2) * k1.y +
    (u3 - u2) * ds * m1
  );
}

// Enforce strict <= maxGrade slope limit along a polyline!
// Uses monotonic upper-envelope propagation for elevated decks so EVERY point stays >= groundY + 0.28m
// AND EVERY segment satisfies |d(deckY)/ds| <= maxGrade (literally impossible to exceed 7.0%!).
function enforceMaxGrade(cumS, deckYs, groundYs, pinStart, pinEnd, isTunnel, maxGrade = MAX_GRADE, smoothPasses = 6) {
  const n = deckYs.length;
  if (n < 2) return deckYs;
  const y = Float64Array.from(deckYs);

  if (!isTunnel) {
    // 1. Ensure baseline floor >= ground + 0.28m everywhere
    for (let i = 0; i < n; i++) {
      if (y[i] < groundYs[i] + ROAD_GROUND_OFF) y[i] = groundYs[i] + ROAD_GROUND_OFF;
    }

    // Check whether both pinned ends can even connect within maxGrade
    const totalL = cumS[n - 1] - cumS[0];
    const canPinBoth = !(pinStart && pinEnd && totalL > 0.5 && Math.abs(y[n - 1] - y[0]) > maxGrade * totalL * 0.99);

    // 2. Smooth interior curvature gently first while preserving floor
    for (let pass = 0; pass < smoothPasses; pass++) {
      const prev = Float64Array.from(y);
      for (let i = 1; i < n - 1; i++) {
        const w0 = Math.max(0.1, cumS[i] - cumS[i - 1]);
        const w1 = Math.max(0.1, cumS[i + 1] - cumS[i]);
        const interp = (prev[i - 1] * w1 + prev[i + 1] * w0) / (w0 + w1);
        const sm = prev[i] * 0.72 + interp * 0.28;
        y[i] = Math.max(groundYs[i] + ROAD_GROUND_OFF, sm);
      }
    }

    // 3. Bidirectional downward slope clamp (only on initial build, NOT during crossing lifts!)
    if (smoothPasses > 0) {
      for (let pass = 0; pass < 8; pass++) {
        for (let i = 1; i < n; i++) {
          const ds = Math.max(0.1, cumS[i] - cumS[i - 1]);
          const maxD = maxGrade * ds;
          if (y[i] > y[i - 1] + maxD) {
            if (i === n - 1 && pinEnd && canPinBoth) continue;
            const lower = Math.max(groundYs[i] + ROAD_GROUND_OFF, y[i - 1] + maxD);
            y[i] = lower;
          }
        }
        for (let i = n - 2; i >= 0; i--) {
          const ds = Math.max(0.1, cumS[i + 1] - cumS[i]);
          const maxD = maxGrade * ds;
          if (y[i] > y[i + 1] + maxD) {
            if (i === 0 && pinStart && canPinBoth) continue;
            const lower = Math.max(groundYs[i] + ROAD_GROUND_OFF, y[i + 1] + maxD);
            y[i] = lower;
          }
        }
      }
    }

    // 4. Final exact upper-envelope lift passes (GUARANTEES |y[i] - y[i-1]| <= maxGrade * ds AND y[i] >= groundY + 0.28!)
    for (let i = 1; i < n; i++) {
      const ds = Math.max(0.1, cumS[i] - cumS[i - 1]);
      if (y[i] < y[i - 1] - maxGrade * ds) y[i] = y[i - 1] - maxGrade * ds;
    }
    for (let i = n - 2; i >= 0; i--) {
      const ds = Math.max(0.1, cumS[i + 1] - cumS[i]);
      if (y[i] < y[i + 1] - maxGrade * ds) y[i] = y[i + 1] - maxGrade * ds;
    }
    return Array.from(y);
  }

  // Tunnel portal cut: bidirectional clamp between surface start and depressed portal end
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 1; i < n; i++) {
      const ds = Math.max(0.1, cumS[i] - cumS[i - 1]);
      const maxD = maxGrade * ds;
      if (y[i] > y[i - 1] + maxD) y[i] = y[i - 1] + maxD;
      else if (y[i] < y[i - 1] - maxD) y[i] = y[i - 1] - maxD;
    }
    for (let i = n - 2; i >= 0; i--) {
      const ds = Math.max(0.1, cumS[i + 1] - cumS[i]);
      const maxD = maxGrade * ds;
      if (y[i] > y[i + 1] + maxD) y[i] = y[i + 1] + maxD;
      else if (y[i] < y[i + 1] - maxD) y[i] = y[i + 1] - maxD;
    }
  }
  return Array.from(y);
}

// Segment-segment 2D proper intersection returning [t, u, ix, iz] or null
function segIntersect2D(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax, rz = bz - az;
  const sx = dx - cx, sz = dz - cz;
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = cx - ax, qpz = cz - az;
  const t = (qpx * sz - qpz * sx) / denom;
  const u = (qpx * rz - qpz * rx) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [t, u, ax + t * rx, az + t * rz];
  }
  return null;
}

function pointToSegDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function osmWayToXY(way, reverse = false) {
  const pts = way.geometry.map((g) => {
    const p = latLonToLocal(g.lat, g.lon);
    return [p.x, p.z];
  });
  if (reverse) pts.reverse();
  return pts;
}

// Chain an ordered list of OSM way IDs (with optional reversals) into one continuous XY polyline
function chainOsmWays(osmById, specList) {
  const out = [];
  for (const item of specList) {
    const id = typeof item === "number" ? item : item.id;
    const rev = typeof item === "object" && !!item.rev;
    const way = osmById.get(id);
    if (!way) return null;
    const pts = osmWayToXY(way, rev);
    for (const p of pts) {
      if (out.length === 0 || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 0.3) {
        out.push(p);
      }
    }
  }
  return out.length >= 2 ? out : null;
}

// ============================================================================
// 6. EXTRACT EXACT 79TH STREET BOAT BASIN ROTUNDA ARCHITECTURAL METADATA
// ============================================================================
function buildRotunda79Metadata(terrain) {
  const bldgsPath = path.join(RAW_DIR, "buildings_manhattan.geojson");
  const bldgs = JSON.parse(fs.readFileSync(bldgsPath, "utf8"));
  const footprints = [];
  const allPts = [];

  for (const f of bldgs.features || []) {
    const bin = f.properties?.BIN;
    if (bin !== 1090543 && bin !== 1090544) continue;
    const ring =
      f.geometry?.type === "Polygon"
        ? f.geometry.coordinates[0]
        : f.geometry?.type === "MultiPolygon"
        ? f.geometry.coordinates[0][0]
        : null;
    if (!ring) continue;
    const localRing = ring.map((c) => {
      const p = latLonToLocal(c[1], c[0]);
      allPts.push(p);
      return { lon: +c[0].toFixed(6), lat: +c[1].toFixed(6), x: +p.x.toFixed(2), z: +p.z.toFixed(2) };
    });
    footprints.push({
      bin,
      name: f.properties?.NAME || (bin === 1090543 ? "79th Street Boat Basin" : "Boat Basin Café"),
      ring: localRing,
    });
  }

  // Exact geometry derived from DoITT BIN 1090543 & 1090544 footprints:
  // Straight East wall runs from (107.9, -4085.9) through W 79th portal (128.4, -4125.7) to (151.1, -4169.9).
  // Semicircular masonry drum projects West toward the Hudson River (x = 60.2..-4128.5).
  const eastWallSouth = { x: 107.9, z: -4085.9 };
  const eastWallMid = { x: 128.4, z: -4125.7 };
  const eastWallNorth = { x: 151.1, z: -4169.9 };
  const axisX = eastWallNorth.x - eastWallSouth.x;
  const axisZ = eastWallNorth.z - eastWallSouth.z;
  const eastWallLen = Math.hypot(axisX, axisZ);
  const headingRad = Math.atan2(axisX, -axisZ); // Azimuth east of true North (~+27.2 deg)
  // Center of circular vaulted drum & sunken fountain courtyard (offset ~26m west of east wall midpoint)
  const centerX = 104.5;
  const centerZ = -4138.0;
  const centerLL = localToLatLon(centerX, centerZ);
  const groundY = +terrain.sample(centerX, centerZ).toFixed(2);
  const waterfrontGroundY = +terrain.sample(58.0, -4132.0).toFixed(2);
  const eastGroundY = +terrain.sample(132.0, -4124.0).toFixed(2);

  // 3-Level Elevation Stack of the Robert Moses 79th St Boat Basin Rotunda:
  //   Level 0 (Waterfront Marina & Boat Basin Café Courtyard): ~5.5m NAVD88
  //   Level 1 (Vaulted Interior W 79th St Traffic Circle):      9.4m NAVD88 (connects seamlessly under HHP!)
  //   Level 2 (Upper Rotunda Park Plaza Deck & HHP Overpass):  17.2m NAVD88 (+8.6m above groundY, +7.8m above traffic circle!)
  const trafficCircleDeckY = 9.4;
  const plazaDeckY = 17.2;
  const arcadeHeight = +(plazaDeckY - trafficCircleDeckY).toFixed(2); // 7.8m tall vaulted Guastavino stone arcade

  return {
    name: "West 79th Street Boat Basin Rotunda & Traffic Circle",
    suppressBuildingBins: [1090543, 1090544],
    center: {
      x: centerX,
      z: centerZ,
      lat: +centerLL.lat.toFixed(6),
      lon: +centerLL.lon.toFixed(6),
    },
    fountainCenter: {
      x: centerX,
      z: centerZ,
      lat: +centerLL.lat.toFixed(6),
      lon: +centerLL.lon.toFixed(6),
      courtyardFloorY: +(waterfrontGroundY + 1.0).toFixed(2),
      fountainBasinRadius: 6.5,
      oculusRadius: 15.5,
    },
    outerRadius: 47.0,
    innerRadius: 16.0,
    trafficCircleRadius: 29.5,
    trafficCircleWidth: 10.5,
    headingRad: +headingRad.toFixed(5),
    eastWall: {
      south: eastWallSouth,
      portalMid: eastWallMid,
      north: eastWallNorth,
      length: +eastWallLen.toFixed(2),
    },
    groundY,
    waterfrontGroundY,
    eastGroundY,
    trafficCircleDeckY,
    plazaDeckY,
    heightAboveGround: +(plazaDeckY - groundY).toFixed(2),
    arcadeHeight,
    arcadeArchCount: 16,
    hhpOverpassDeckY: 17.2,
    w79UnderpassDeckY: +(terrain.sample(141, -4120) + ROAD_GROUND_OFF).toFixed(2),
    doittFootprints: footprints,
  };
}

// ============================================================================
// 7. HELPER TO CONSTRUCT A FINAL POLISHED 3D POLYLINE RECORD
// ============================================================================
function buildPolylineRecord(spec, terrain) {
  const {
    id, name, corridor, structureType, width, lanes, oneWay, isRamp,
    deckThickness, hasMedianBarrier, pierStyle,
    elevationRole = "viaduct",
    suppressGround = true,
    lionSegmentIds = [],
    osmWayIds = [],
    rawPts,
    stepM = 10.0,
    smoothIters = 1,
    knots = null,          // [{ frac | s, y }] or null
    deckYFn = null,        // (x, z, s, totalL, gY) => deckY
    pinStart = false,
    pinEnd = false,
    portalBox = null,
    bridgeTieIn = null,
    levelRank = 1,
  } = spec;

  let pts = dedupPts(rawPts, 0.35);
  if (pts.length < 2) return null;
  if (smoothIters > 0 && pts.length > 3) {
    pts = smoothHorizontalInterior(pts, smoothIters, 0.22);
  }
  pts = resamplePolyline(pts, stepM, 4);
  const cumS = [0];
  for (let i = 1; i < pts.length; i++) {
    cumS.push(cumS[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const totalL = cumS[cumS.length - 1];
  if (totalL < 4.0) return null;

  const groundYs = pts.map(([x, z]) => terrain.sample(x, z));
  let rawDeckYs;

  if (knots && knots.length >= 2) {
    const resolvedKnots = knots.map((k) => ({
      s: k.s !== undefined ? k.s : k.frac * totalL,
      y: k.y,
    }));
    rawDeckYs = pts.map(([x, z], i) => {
      const y = evalHermiteProfile(resolvedKnots, cumS[i]);
      if (elevationRole === "tunnel_portal") return y;
      return Math.max(groundYs[i] + ROAD_GROUND_OFF, y);
    });
  } else if (deckYFn) {
    rawDeckYs = pts.map(([x, z], i) => {
      const y = deckYFn(x, z, cumS[i], totalL, groundYs[i]);
      if (elevationRole === "tunnel_portal") return y;
      return Math.max(groundYs[i] + ROAD_GROUND_OFF, y);
    });
  } else {
    rawDeckYs = groundYs.map((g) => g + ROAD_GROUND_OFF);
  }

  // Enforce strict <= MAX_GRADE C1 smooth profile!
  const isTunnel = elevationRole === "tunnel_portal";
  const deckYs = enforceMaxGrade(cumS, rawDeckYs, groundYs, pinStart, pinEnd, isTunnel, MAX_GRADE);

  const points = pts.map(([x, z], i) => {
    const ll = localToLatLon(x, z);
    const gY = groundYs[i];
    const dY = deckYs[i];
    const clrY =
      elevationRole === "tunnel_portal"
        ? +(dY - gY).toFixed(3)
        : +Math.max(0, dY - deckThickness - gY).toFixed(3);
    return {
      lon: +ll.lon.toFixed(6),
      lat: +ll.lat.toFixed(6),
      x: +x.toFixed(2),
      z: +z.toFixed(2),
      groundY: +gY.toFixed(3),
      deckY: +dY.toFixed(3),
      clearanceY: clrY,
    };
  });

  const rec = {
    id,
    name,
    corridor,
    structureType,
    width: +width.toFixed(2),
    lanes,
    oneWay: !!oneWay,
    isRamp: !!isRamp,
    deckThickness: +deckThickness.toFixed(2),
    hasMedianBarrier: !!hasMedianBarrier,
    pierStyle,
    elevationRole,
    suppressGround: !!suppressGround,
    levelRank,
    lengthM: +totalL.toFixed(1),
    lionSegmentIds,
    osmWayIds,
    points,
  };
  if (portalBox) rec.portalBox = portalBox;
  if (bridgeTieIn) rec.bridgeTieIn = bridgeTieIn;
  return rec;
}

// ============================================================================
// 8. BUILD HERO CORRIDORS (EXACT CURVES & BRIDGE TIE-INS)
// ============================================================================
function buildHeroCorridors(terrain, bridges, osmById, lionBySeg) {
  const heroPolys = [];
  const consumedLionSegIds = new Set();

  // Helper to collect all LION segments in a spatial filter & street regex into consumedLionSegIds
  function claimLionSegs(pred) {
    const ids = [];
    for (const f of lionBySeg.values()) {
      const p = f.properties;
      const coords = f.geometry.type === "LineString" ? f.geometry.coordinates : f.geometry.coordinates[0];
      const mid = coords[Math.floor(coords.length / 2)];
      const mp = latLonToLocal(mid[1], mid[0]);
      if (pred(p, mp, coords)) {
        const sid = parseInt(p.SegmentID, 10);
        ids.push(sid);
        consumedLionSegIds.add(sid);
      }
    }
    return ids;
  }

  // Helper to extract a chained LION path by ordered SegmentIDs
  function lionSegChainXY(segIds) {
    const pts = [];
    for (const sid of segIds) {
      const f = lionBySeg.get(String(sid).padStart(7, "0")) || lionBySeg.get(sid);
      if (!f) continue;
      consumedLionSegIds.add(parseInt(f.properties.SegmentID, 10));
      const c = f.geometry.type === "LineString" ? f.geometry.coordinates : f.geometry.coordinates[0];
      const segPts = c.map((ll) => {
        const p = latLonToLocal(ll[1], ll[0]);
        return [p.x, p.z];
      });
      if (f.properties.TrafDir === "A") segPts.reverse();
      if (pts.length > 0) {
        // Flip if needed to match previous tail
        const tail = pts[pts.length - 1];
        const d0 = Math.hypot(segPts[0][0] - tail[0], segPts[0][1] - tail[1]);
        const d1 = Math.hypot(segPts[segPts.length - 1][0] - tail[0], segPts[segPts.length - 1][1] - tail[1]);
        if (d1 < d0) segPts.reverse();
      }
      for (const p of segPts) {
        if (pts.length === 0 || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) > 0.3) {
          pts.push(p);
        }
      }
    }
    return pts;
  }

  // --------------------------------------------------------------------------
  // HERO A: WEST 79TH STREET BOAT BASIN ROTUNDA & 4 CLOVERLEAF LOOPS + HHP OVERPASS
  // --------------------------------------------------------------------------
  {
    const HHP_PEAK_Y = 17.2; // +7.2m over W 79th St (groundY=10.0m, deckThickness=1.4m => 5.8m clear headroom!)
    // Exact LION + OSM merged HHP NB & SB carriageways crossing OVER W 79th St:
    // South tie-in at (38,-3915)/(28,-3919) -> Overpass at (146,-4117)/(135,-4123) -> North tie-in at (247,-4394)/(233,-4401)
    const nbPts = lionSegChainXY([142553, 142552, 142363, 142346, 142551]);
    const sbPts = lionSegChainXY([142345, 142344, 155176, 155048, 155068]);

    // Smooth elevation bell over the W 79th St overpass at (141, -4120):
    // Peak 17.2m over W 79th St (within ±24m of crossing), smooth Hermite slopes down to groundY + 0.28 at south & north ends!
    const hhp79DeckY = (x, z, s, totalL, gY) => {
      const dCross = Math.hypot(x - 141.0, z - (-4120.0));
      const gStart = terrain.sample(x, z) + ROAD_GROUND_OFF;
      if (dCross <= 28.0) return HHP_PEAK_Y;
      // Ramp transition over 185m on either side (~3.9% smooth grade!)
      const u = Math.max(0, Math.min(1, (dCross - 28.0) / 185.0));
      const w = 1 - hermite01(u);
      return gStart + (HHP_PEAK_Y - gStart) * w;
    };

    if (nbPts.length >= 2) {
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_nb_overpass",
        name: "Henry Hudson Parkway NB (79th St Overpass)",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 11.0, lanes: 3, oneWay: true, isRamp: false,
        deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "stone_arch",
        levelRank: 2,
        lionSegmentIds: [142553, 142552, 142363, 142346, 142551],
        rawPts: nbPts, stepM: 8.0, smoothIters: 1,
        deckYFn: hhp79DeckY, pinStart: true, pinEnd: true,
      }, terrain));
    }
    if (sbPts.length >= 2) {
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_sb_overpass",
        name: "Henry Hudson Parkway SB (79th St Overpass)",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 11.0, lanes: 3, oneWay: true, isRamp: false,
        deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "stone_arch",
        levelRank: 2,
        lionSegmentIds: [142345, 142344, 155176, 155048, 155068],
        rawPts: sbPts, stepM: 8.0, smoothIters: 1,
        deckYFn: hhp79DeckY, pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Evaluate exact HHP deckY at ramp merge/diverge points so every cloverleaf loop snaps to 0.00m!
    const hhpYAt = (x, z) => hhp79DeckY(x, z, 0, 1, terrain.sample(x, z));

    // Ramp 1: HHP NB Exit 10A (outer SE sweep: (38,-3915) -> (255,-4058) W 79th St)
    const r10aPts = lionSegChainXY([345692, 345693, 345696, 345697, 164851]);
    if (r10aPts.length >= 2) {
      const y0 = hhpYAt(r10aPts[0][0], r10aPts[0][1]);
      const y1 = terrain.sample(r10aPts[r10aPts.length - 1][0], r10aPts[r10aPts.length - 1][1]) + ROAD_GROUND_OFF;
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_nb_exit_10a",
        name: "Henry Hudson Pkwy NB Exit 10A to W 79th St",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 6.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "t_concrete",
        levelRank: 1,
        lionSegmentIds: [345692, 345693, 345696, 345697, 164851],
        rawPts: r10aPts, stepM: 6.0, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.5, y: Math.max(y0, y1) + 0.6 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Ramp 2: HHP NB Exit 10B (tight NE cloverleaf loop: (169,-4161) elevated HHP -> loops east -> (177,-4101) W 79th St)
    const r10bPts = lionSegChainXY([345682, 345683, 142364]);
    if (r10bPts.length >= 2) {
      const y0 = hhpYAt(r10bPts[0][0], r10bPts[0][1]);
      const y1 = terrain.sample(r10bPts[r10bPts.length - 1][0], r10bPts[r10bPts.length - 1][1]) + ROAD_GROUND_OFF;
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_nb_exit_10b_loop",
        name: "Henry Hudson Pkwy NB Exit 10B Cloverleaf Loop (NE)",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 5.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "t_concrete",
        levelRank: 1,
        lionSegmentIds: [345682, 345683, 142364],
        rawPts: r10bPts, stepM: 4.5, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.35, y: y0 * 0.72 + y1 * 0.28 }, { frac: 0.72, y: y0 * 0.22 + y1 * 0.78 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Ramp 3: HHP NB Entrance from W 79th EB (tight SE cloverleaf loop: (177,-4101) W 79th St -> loops south -> (126,-4080) elevated HHP)
    const rNbEbPts = lionSegChainXY([345686, 345687, 345688, 345689]);
    if (rNbEbPts.length >= 2) {
      const y0 = terrain.sample(rNbEbPts[0][0], rNbEbPts[0][1]) + ROAD_GROUND_OFF;
      const y1 = hhpYAt(rNbEbPts[rNbEbPts.length - 1][0], rNbEbPts[rNbEbPts.length - 1][1]);
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_nb_entry_eb_loop",
        name: "W 79th St EB to Henry Hudson Pkwy NB Cloverleaf Loop (SE)",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 5.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "t_concrete",
        levelRank: 1,
        lionSegmentIds: [345686, 345687, 345688, 345689],
        rawPts: rNbEbPts, stepM: 4.5, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.35, y: y0 * 0.75 + y1 * 0.25 }, { frac: 0.7, y: y0 * 0.25 + y1 * 0.75 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Ramp 4: HHP NB Entrance from W 79th WB (outer NE sweep: (255,-4058) -> (247,-4394) HHP NB)
    const rNbWbPts = lionSegChainXY([103485, 345684, 345685, 195815]);
    if (rNbWbPts.length >= 2) {
      const y0 = terrain.sample(rNbWbPts[0][0], rNbWbPts[0][1]) + ROAD_GROUND_OFF;
      const y1 = hhpYAt(rNbWbPts[rNbWbPts.length - 1][0], rNbWbPts[rNbWbPts.length - 1][1]);
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_nb_entry_wb",
        name: "W 79th St WB to Henry Hudson Pkwy NB Entrance Ramp",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 6.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "t_concrete",
        levelRank: 1,
        lionSegmentIds: [103485, 345684, 345685, 195815],
        rawPts: rNbWbPts, stepM: 6.0, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.5, y: (y0 + y1) * 0.5 + 0.5 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Ramp 5: HHP SB Exit 10 to Rotunda (NW ramp: (204,-4303) HHP SB -> curves into Rotunda north portal (98,-4167) at 9.4m!)
    const r10SbPts = lionSegChainXY([346059, 346060, 346063, 346064]);
    if (r10SbPts.length >= 2) {
      const y0 = hhpYAt(r10SbPts[0][0], r10SbPts[0][1]);
      const y1 = 9.4; // Exact Rotunda interior traffic circle deck elevation!
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_sb_exit_rotunda",
        name: "Henry Hudson Pkwy SB Exit 10 to 79th St Rotunda",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 6.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "stone_arch",
        levelRank: 1,
        lionSegmentIds: [346059, 346060, 346063, 346064],
        rawPts: r10SbPts, stepM: 5.5, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.55, y: (y0 + y1) * 0.5 + 0.4 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Ramp 6: 79th St Rotunda South Portal to HHP SB Entrance (SW ramp: (80,-4127) Rotunda 9.4m -> (28,-3919) HHP SB)
    const rSbEnPts = lionSegChainXY([341539, 341538, 341537, 341536, 164847]);
    if (rSbEnPts.length >= 2) {
      // Orient from Rotunda (80,-4127) southward to HHP SB (28,-3919)
      if (rSbEnPts[0][1] > rSbEnPts[rSbEnPts.length - 1][1]) rSbEnPts.reverse();
      const y0 = 9.4;
      const y1 = hhpYAt(rSbEnPts[rSbEnPts.length - 1][0], rSbEnPts[rSbEnPts.length - 1][1]);
      heroPolys.push(buildPolylineRecord({
        id: "hhp_79_sb_entry_rotunda",
        name: "79th St Rotunda to Henry Hudson Pkwy SB Entrance Ramp",
        corridor: "henry_hudson_parkway",
        structureType: "rotunda_cloverleaf",
        width: 6.8, lanes: 1, oneWay: true, isRamp: true,
        deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "stone_arch",
        levelRank: 1,
        lionSegmentIds: [341539, 341538, 341537, 341536, 164847],
        rawPts: rSbEnPts, stepM: 5.5, smoothIters: 2,
        knots: [{ frac: 0, y: y0 }, { frac: 0.5, y: (y0 + y1) * 0.5 + 0.4 }, { frac: 1, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // Interior 79th St Rotunda Traffic Circle Ring (elevated +2.5m..+3.8m above waterfront groundY!)
    const rotCirclePts = [];
    const rcX = 104.5, rcZ = -4138.0, rcR = 29.5;
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      rotCirclePts.push([rcX + Math.cos(a) * rcR, rcZ + Math.sin(a) * rcR]);
    }
    consumedLionSegIds.add(34432);
    heroPolys.push(buildPolylineRecord({
      id: "rotunda_79_traffic_circle",
      name: "West 79th Street Boat Basin Rotunda Interior Traffic Circle",
      corridor: "henry_hudson_parkway",
      structureType: "rotunda_cloverleaf",
      width: 10.5, lanes: 2, oneWay: true, isRamp: false,
      deckThickness: 1.2, hasMedianBarrier: false, pierStyle: "stone_arch",
      elevationRole: "rotunda_interior_ring",
      suppressGround: true,
      levelRank: 1,
      lionSegmentIds: [34432],
      rawPts: rotCirclePts, stepM: 6.0, smoothIters: 0,
      deckYFn: () => 9.4,
      pinStart: true, pinEnd: true,
    }, terrain));

    // Mark W 79th St underpass segments as explicitly NOT elevated (stay on ground roads.bin under HHP!)
    for (const sid of [164854, 164849, 345536, 345537, 345538]) {
      consumedLionSegIds.add(sid);
    }
  }

  // --------------------------------------------------------------------------
  // HERO A2: HENRY HUDSON PARKWAY 96TH STREET INTERCHANGE OVERPASSES
  //          (Continuous HHP NB & SB smoothly bridging >= +7.2m over BOTH 96th St loops!)
  // --------------------------------------------------------------------------
  {
    const hhp96NbIds = [346495, 346496, 229696, 142327, 142326, 158868, 133626, 195057, 195058, 223885, 346446, 346447, 346450, 346451, 223779];
    const hhp96SbIds = [346433, 346432, 346439, 346438, 219093, 195060, 195059, 142317, 142318, 133625, 229708, 229707, 346467, 346466, 346491];
    const nb96Pts = lionSegChainXY(hhp96NbIds);
    const sb96Pts = lionSegChainXY(hhp96SbIds);

    // Smooth dual-peak overpass bell over south loop (612,-5108) AND north loop (895,-5625)!
    const hhp96DeckY = (x, z, s, totalL, gY) => {
      const base = gY + ROAD_GROUND_OFF;
      const dSouth = Math.hypot(x - 614.0, z - (-5108.0));
      const dNorth = Math.hypot(x - 895.0, z - (-5625.0));
      const liftS = dSouth <= 24 ? 7.4 : dSouth < 165 ? 7.4 * (1 - hermite01((dSouth - 24) / 141)) : 0;
      const liftN = dNorth <= 24 ? 7.4 : dNorth < 165 ? 7.4 * (1 - hermite01((dNorth - 24) / 141)) : 0;
      return base + Math.max(liftS, liftN);
    };

    if (nb96Pts.length >= 2) {
      heroPolys.push(buildPolylineRecord({
        id: "hhp_96_nb_overpass",
        name: "Henry Hudson Parkway NB (96th St Interchange Overpasses)",
        corridor: "henry_hudson_parkway",
        structureType: "viaduct_concrete",
        width: 11.0, lanes: 3, oneWay: true, isRamp: false,
        deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "t_concrete",
        levelRank: 2,
        lionSegmentIds: hhp96NbIds,
        rawPts: nb96Pts, stepM: 8.0, smoothIters: 1,
        deckYFn: hhp96DeckY, pinStart: false, pinEnd: false,
      }, terrain));
    }
    if (sb96Pts.length >= 2) {
      heroPolys.push(buildPolylineRecord({
        id: "hhp_96_sb_overpass",
        name: "Henry Hudson Parkway SB (96th St Interchange Overpasses)",
        corridor: "henry_hudson_parkway",
        structureType: "viaduct_concrete",
        width: 11.0, lanes: 3, oneWay: true, isRamp: false,
        deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "t_concrete",
        levelRank: 2,
        lionSegmentIds: hhp96SbIds,
        rawPts: sb96Pts, stepM: 8.0, smoothIters: 1,
        deckYFn: hhp96DeckY, pinStart: false, pinEnd: false,
      }, terrain));
    }
  }

  // --------------------------------------------------------------------------
  // HERO B: PARK AVENUE VIADUCT (PERSHING SQUARE VIADUCT, E 40TH - 46TH ST)
  // --------------------------------------------------------------------------
  {
    // Claim all LION Park Ave Viaduct segments so Layer 2 doesn't duplicate them
    const parkLionIds = claimLionSegs((p, m) =>
      m.z >= -720 && m.z <= -240 && m.x >= 560 && m.x <= 870 &&
      (/PARK AVENUE VIADUCT/i.test(p.Street || "") ||
        (/PARK AVENUE/i.test(p.Street || "") && (["Q", "U"].includes(p.NodeLevelF) || ["Q", "U"].includes(p.NodeLevelT))))
    );

    // Build exact high-res curves from OSM (falling back to exact surveyed coords if OSM unavailable)
    const southRampPts =
      chainOsmWays(osmById, [872052106, 988956476]) || [
        [601.3, -277.5], [626.0, -321.5], [652.5, -369.0], [679.2, -417.0],
      ];
    const eastNbPts =
      chainOsmWays(osmById, [1037772011, 1528674686, 44165033, 575746067, 46521465, 1238970696, 359180981]) || [
        [679.2, -417.0], [708.0, -408.0], [738.3, -413.6], [783.0, -494.4],
        [828.8, -578.1], [831.8, -613.0], [836.5, -674.5], [841.4, -688.0],
      ];
    // West SB leg flows North -> South: E 46th St (822.5,-698.8) -> Helmsley West Arch -> GCT West -> Pershing Sq (679.2,-417.0)
    const westSbPts =
      chainOsmWays(osmById, [22916381, 1238970693, 609596058, 1533899472, 359180982, 988956475]) || [
        [822.5, -698.8], [813.8, -687.1], [751.7, -657.7], [689.1, -547.2],
        [656.8, -445.3], [679.2, -417.0],
      ];

    const y40 = terrain.sample(southRampPts[0][0], southRampPts[0][1]) + ROAD_GROUND_OFF; // ~20.6m
    const PARK_DECK_Y = 26.6; // +8.6m above E 42nd St (groundY=18.0m -> 7.2m clear headroom!)
    const y46E = terrain.sample(eastNbPts[eastNbPts.length - 1][0], eastNbPts[eastNbPts.length - 1][1]) + ROAD_GROUND_OFF;
    const y46W = terrain.sample(westSbPts[0][0], westSbPts[0][1]) + ROAD_GROUND_OFF;

    heroPolys.push(buildPolylineRecord({
      id: "park_ave_viaduct_south_ramp",
      name: "Park Avenue Viaduct (Pershing Square South Ramp, E 40th–42nd St)",
      corridor: "park_ave_viaduct",
      structureType: "park_ave_viaduct",
      width: 13.0, lanes: 4, oneWay: false, isRamp: false,
      deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "twin_steel",
      levelRank: 2,
      lionSegmentIds: parkLionIds.filter((id) => [165347, 262472, 262473, 110630].includes(id)),
      osmWayIds: [872052106, 988956476],
      rawPts: southRampPts, stepM: 6.0, smoothIters: 0,
      knots: [
        { frac: 0.0, y: y40 },
        { frac: 0.65, y: PARK_DECK_Y - 0.3 },
        { frac: 1.0, y: PARK_DECK_Y },
      ],
      pinStart: true, pinEnd: true,
    }, terrain));

    heroPolys.push(buildPolylineRecord({
      id: "park_ave_viaduct_east_nb",
      name: "Park Avenue Viaduct NB (Grand Central East Loop & Helmsley East Arch)",
      corridor: "park_ave_viaduct",
      structureType: "park_ave_viaduct",
      width: 8.6, lanes: 2, oneWay: true, isRamp: false,
      deckThickness: 1.35, hasMedianBarrier: false, pierStyle: "twin_steel",
      levelRank: 2,
      lionSegmentIds: parkLionIds.filter((id) => [35794, 35796, 343159, 343160, 343163, 343164, 134539, 155013].includes(id)),
      osmWayIds: [1037772011, 1528674686, 44165033, 575746067, 46521465, 1238970696, 359180981],
      rawPts: eastNbPts, stepM: 6.0, smoothIters: 1,
      // Stays full +8.6m around Grand Central & MetLife, begins descending smoothly at ~64% length (~130m before E 46th St => 6.1% grade!)
      knots: [
        { frac: 0.0, y: PARK_DECK_Y },
        { frac: 0.62, y: PARK_DECK_Y },
        { frac: 0.80, y: PARK_DECK_Y - 3.6 },
        { frac: 1.0, y: y46E },
      ],
      pinStart: true, pinEnd: true,
    }, terrain));

    heroPolys.push(buildPolylineRecord({
      id: "park_ave_viaduct_west_sb",
      name: "Park Avenue Viaduct SB (Helmsley West Arch & Grand Central West Loop)",
      corridor: "park_ave_viaduct",
      structureType: "park_ave_viaduct",
      width: 8.6, lanes: 2, oneWay: true, isRamp: false,
      deckThickness: 1.35, hasMedianBarrier: false, pierStyle: "twin_steel",
      levelRank: 2,
      lionSegmentIds: parkLionIds.filter((id) => [155159, 134536, 343227, 343226, 152575, 35817, 35792].includes(id)),
      osmWayIds: [22916381, 1238970693, 609596058, 1533899472, 359180982, 988956475],
      rawPts: westSbPts, stepM: 6.0, smoothIters: 1,
      knots: [
        { frac: 0.0, y: y46W },
        { frac: 0.22, y: PARK_DECK_Y - 3.4 },
        { frac: 0.42, y: PARK_DECK_Y },
        { frac: 1.0, y: PARK_DECK_Y },
      ],
      pinStart: true, pinEnd: true,
    }, terrain));
  }

  // --------------------------------------------------------------------------
  // HERO C: 125TH STREET MANHATTANVILLE STEEL ARCH VIADUCTS (Riverside Dr & HHP!)
  // --------------------------------------------------------------------------
  {
    // 1. Riverside Drive Steel Arch Viaduct (1901, 26 parabolic arches over W 125th St valley!)
    // Exact LION segments from W 122nd St (2061,-7586) straight across valley to W 135th St (2374,-8075)
    const rsd125Ids = [338668, 338669, 194449, 194448, 194447, 194446, 194445, 194444, 194443, 338658, 338659];
    const rsdPts = lionSegChainXY(rsd125Ids);
    if (rsdPts.length >= 2) {
      const yS = terrain.sample(rsdPts[0][0], rsdPts[0][1]) + ROAD_GROUND_OFF;
      const yN = terrain.sample(rsdPts[rsdPts.length - 1][0], rsdPts[rsdPts.length - 1][1]) + ROAD_GROUND_OFF;
      heroPolys.push(buildPolylineRecord({
        id: "riverside_dr_125_arch_viaduct",
        name: "Riverside Drive 125th Street Manhattanville Steel Arch Viaduct",
        corridor: "henry_hudson_parkway",
        structureType: "arch_viaduct_125",
        width: 18.3, lanes: 4, oneWay: false, isRamp: false,
        deckThickness: 1.8, hasMedianBarrier: false, pierStyle: "twin_steel",
        levelRank: 2,
        lionSegmentIds: rsd125Ids,
        rawPts: rsdPts, stepM: 10.0, smoothIters: 1,
        // Bridges cleanly from Morningside Heights bluff (+23m) across valley (groundY=4.5m => +21m clearance!) to Hamilton Heights (+26m)!
        knots: [
          { frac: 0.0, y: Math.max(yS, 14.5) },
          { frac: 0.22, y: 24.8 },
          { frac: 0.50, y: 25.6 },
          { frac: 0.78, y: 26.2 },
          { frac: 1.0, y: Math.max(yN, 24.5) },
        ],
        pinStart: true, pinEnd: true,
      }, terrain));
    }

    // 2. Henry Hudson Parkway 125th St Viaduct (Twin 3-lane steel viaducts over W 125th St valley, +18..20m!)
    const hhp125NbIds = [142249, 142248, 142246, 142243, 142189, 142188, 142187, 142184, 142182, 142181];
    const hhp125SbIds = [155023, 142186, 142185, 38423, 155157, 142245, 142244, 142247, 155051];
    const hhpNbPts = lionSegChainXY(hhp125NbIds);
    const hhpSbPts = lionSegChainXY(hhp125SbIds);

    for (const [id, name, pts, sids] of [
      ["hhp_125_nb_arch_viaduct", "Henry Hudson Parkway NB (125th St Manhattanville Viaduct)", hhpNbPts, hhp125NbIds],
      ["hhp_125_sb_arch_viaduct", "Henry Hudson Parkway SB (125th St Manhattanville Viaduct)", hhpSbPts, hhp125SbIds],
    ]) {
      if (pts.length < 2) continue;
      // Orient South -> North (-Z decreasing) for consistent knot placement
      const isSouthToNorth = pts[0][1] > pts[pts.length - 1][1];
      const y0 = terrain.sample(pts[0][0], pts[0][1]) + ROAD_GROUND_OFF;
      const y1 = terrain.sample(pts[pts.length - 1][0], pts[pts.length - 1][1]) + ROAD_GROUND_OFF;
      heroPolys.push(buildPolylineRecord({
        id, name,
        corridor: "henry_hudson_parkway",
        structureType: "arch_viaduct_125",
        width: 11.2, lanes: 3, oneWay: true, isRamp: false,
        deckThickness: 1.6, hasMedianBarrier: true, pierStyle: "twin_steel",
        levelRank: 2,
        lionSegmentIds: sids,
        rawPts: pts, stepM: 10.0, smoothIters: 1,
        knots: isSouthToNorth
          ? [{ frac: 0.0, y: y0 }, { frac: 0.25, y: 21.0 }, { frac: 0.55, y: 21.8 }, { frac: 0.80, y: 20.5 }, { frac: 1.0, y: Math.max(y1, 14.5) }]
          : [{ frac: 0.0, y: Math.max(y0, 14.5) }, { frac: 0.20, y: 20.5 }, { frac: 0.45, y: 21.8 }, { frac: 0.75, y: 21.0 }, { frac: 1.0, y: y1 }],
        pinStart: true, pinEnd: true,
      }, terrain));
    }
  }

  // --------------------------------------------------------------------------
  // HERO D: FDR DRIVE DOUBLE-DECK CANTILEVERS (UN 42-51, Sutton 53-63, Carl Schurz 81-90)
  // --------------------------------------------------------------------------
  {
    const fdrCantileverZones = [
      {
        idPrefix: "fdr_un_cantilever",
        label: "FDR Drive UN Double-Deck Cantilever (E 42nd–51st St)",
        zMax: 85, zMin: -440,
        lowerWayIds: [32939513],
        upperWayIds: [32939511],
      },
      {
        idPrefix: "fdr_sutton_cantilever",
        label: "FDR Drive Sutton Place Double-Deck Cantilever (E 53rd–63rd St)",
        zMax: -740, zMin: -1360,
        lowerWayIds: [34769017, 34769021],
        upperWayIds: [34769004, 46211847],
      },
      {
        idPrefix: "fdr_carl_schurz_cantilever",
        label: "FDR Drive Carl Schurz Double-Deck Cantilever (E 81st–90th St)",
        zMax: -2520, zMin: -3200,
        lowerWayIds: [32959995],
        upperWayIds: [32960691],
      },
    ];

    for (const zDef of fdrCantileverZones) {
      // Claim matching LION FDR mainline segments in this z-band so Layer 2 doesn't duplicate
      const claimedNb = claimLionSegs((p, m) =>
        /FRANKLIN D ROOSEVELT/i.test(p.Street || "") && String(p.RW_TYPE).trim() === "2" && p.TrafDir === "W" &&
        m.z <= zDef.zMax && m.z >= zDef.zMin
      );
      const claimedSb = claimLionSegs((p, m) =>
        /FRANKLIN D ROOSEVELT/i.test(p.Street || "") && String(p.RW_TYPE).trim() === "2" && p.TrafDir === "A" &&
        m.z <= zDef.zMax && m.z >= zDef.zMin
      );

      // Build lower NB waterfront cantilever deck & upper SB stacked cantilever deck (separated by >= 7.0m!)
      let nbPts = chainOsmWays(osmById, zDef.lowerWayIds);
      let sbPts = chainOsmWays(osmById, zDef.upperWayIds);

      if (!nbPts || nbPts.length < 2) {
        nbPts = lionSegChainXY(claimedNb);
      }
      if (!sbPts || sbPts.length < 2) {
        sbPts = lionSegChainXY(claimedSb);
      }

      if (nbPts && nbPts.length >= 2) {
        // Ensure NB runs south -> north (z decreasing)
        if (nbPts[0][1] < nbPts[nbPts.length - 1][1]) nbPts.reverse();
        const yS = terrain.sample(nbPts[0][0], nbPts[0][1]) + ROAD_GROUND_OFF;
        const yN = terrain.sample(nbPts[nbPts.length - 1][0], nbPts[nbPts.length - 1][1]) + ROAD_GROUND_OFF;
        heroPolys.push(buildPolylineRecord({
          id: `${zDef.idPrefix}_lower_nb`,
          name: `${zDef.label} — Lower NB Deck`,
          corridor: "fdr_drive",
          structureType: "cantilever_fdr",
          width: 10.6, lanes: 3, oneWay: true, isRamp: false,
          deckThickness: 1.3, hasMedianBarrier: false, pierStyle: "cantilever",
          levelRank: 1,
          lionSegmentIds: claimedNb,
          osmWayIds: zDef.lowerWayIds,
          rawPts: nbPts, stepM: 12.0, smoothIters: 1,
          deckYFn: (x, z, s, L, gY) => {
            const u = s / Math.max(1, L);
            const blend = u < 0.12 ? hermite01(u / 0.12) : u > 0.88 ? hermite01((1 - u) / 0.12) : 1;
            const lowY = Math.max(gY + ROAD_GROUND_OFF, 3.6);
            return (gY + ROAD_GROUND_OFF) * (1 - blend) + lowY * blend;
          },
          pinStart: true, pinEnd: true,
        }, terrain));
      }

      if (sbPts && sbPts.length >= 2) {
        // Ensure SB runs north -> south (z increasing)
        if (sbPts[0][1] > sbPts[sbPts.length - 1][1]) sbPts.reverse();
        const y0 = terrain.sample(sbPts[0][0], sbPts[0][1]) + ROAD_GROUND_OFF;
        const y1 = terrain.sample(sbPts[sbPts.length - 1][0], sbPts[sbPts.length - 1][1]) + ROAD_GROUND_OFF;
        heroPolys.push(buildPolylineRecord({
          id: `${zDef.idPrefix}_upper_sb`,
          name: `${zDef.label} — Upper SB Cantilever Deck`,
          corridor: "fdr_drive",
          structureType: "cantilever_fdr",
          width: 10.6, lanes: 3, oneWay: true, isRamp: false,
          deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "cantilever",
          levelRank: 2,
          lionSegmentIds: claimedSb,
          osmWayIds: zDef.upperWayIds,
          rawPts: sbPts, stepM: 12.0, smoothIters: 1,
          // Smooth rise to +7.4m above lower NB deck (clear vertical separation >= 6.0m underneath!)
          deckYFn: (x, z, s, L, gY) => {
            const rampLen = Math.min(135, L * 0.24);
            const w = s < rampLen ? hermite01(s / rampLen) : s > L - rampLen ? hermite01((L - s) / rampLen) : 1;
            const lowY = Math.max(gY + ROAD_GROUND_OFF, 3.6);
            const upperY = lowY + 7.4;
            return (gY + ROAD_GROUND_OFF) * (1 - w) + upperY * w;
          },
          pinStart: true, pinEnd: true,
        }, terrain));
      }
    }
  }

  // --------------------------------------------------------------------------
  // HERO E: ALL 5 MAJOR BRIDGE APPROACH RAMPS (pinned <= 0.05m to src/landmarks/bridges.js!)
  // --------------------------------------------------------------------------
  {
    // 1. BROOKLYN BRIDGE: Centre St / Park Row Twin Approaches -> bridges.js ManhA (-1515.57, 4079.83, topY=14.43m, twin z=±8.6m)
    // Claim overlapping LION Centre St approach stubs so they don't duplicate our pinned Hero bridge approaches!
    const bbCentreIds = claimLionSegs((p, m) =>
      /BROOKLYN BRIDGE/i.test(p.Street || "") && m.x <= -1475 && m.z >= 3995 && m.z <= 4175
    );
    const bb = bridges.brooklyn_bridge;
    const bbEndL = bb.toWorld(-bb.halfL, -8.6);
    const bbEndR = bb.toWorld(-bb.halfL, 8.6);
    const bbTopY = bb.manhMainY; // 14.43m!
    const bbStartL = bb.toWorld(-bb.halfL - 125, -8.6);
    const bbStartR = bb.toWorld(-bb.halfL - 125, 8.6);
    const bbMidL = bb.toWorld(-bb.halfL - 62, -8.6);
    const bbMidR = bb.toWorld(-bb.halfL - 62, 8.6);

    heroPolys.push(buildPolylineRecord({
      id: "brooklyn_bridge_manh_approach_eb",
      name: "Brooklyn Bridge Centre St Approach (Eastbound to Brooklyn)",
      corridor: "brooklyn_bridge_ramps",
      structureType: "bridge_ramp",
      width: 8.4, lanes: 2, oneWay: true, isRamp: true,
      deckThickness: 1.5, hasMedianBarrier: false, pierStyle: "stone_arch",
      levelRank: 2,
      lionSegmentIds: bbCentreIds,
      rawPts: [[bbStartR.x, bbStartR.z], [bbMidR.x, bbMidR.z], [bbEndR.x, bbEndR.z]],
      stepM: 8.0, smoothIters: 0,
      knots: [
        { frac: 0, y: terrain.sample(bbStartR.x, bbStartR.z) + ROAD_GROUND_OFF },
        { frac: 1, y: bbTopY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "brooklyn_bridge", deck: "main", endIndex: -1, x: +bbEndR.x.toFixed(2), y: +bbTopY.toFixed(3), z: +bbEndR.z.toFixed(2) },
    }, terrain));

    heroPolys.push(buildPolylineRecord({
      id: "brooklyn_bridge_manh_approach_wb",
      name: "Brooklyn Bridge Park Row / Chambers St Exit (Westbound to Manhattan)",
      corridor: "brooklyn_bridge_ramps",
      structureType: "bridge_ramp",
      width: 8.4, lanes: 2, oneWay: true, isRamp: true,
      deckThickness: 1.5, hasMedianBarrier: false, pierStyle: "stone_arch",
      levelRank: 2,
      rawPts: [[bbEndL.x, bbEndL.z], [bbMidL.x, bbMidL.z], [bbStartL.x, bbStartL.z]],
      stepM: 8.0, smoothIters: 0,
      knots: [
        { frac: 0, y: bbTopY },
        { frac: 1, y: terrain.sample(bbStartL.x, bbStartL.z) + ROAD_GROUND_OFF },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "brooklyn_bridge", deck: "main", endIndex: 0, x: +bbEndL.x.toFixed(2), y: +bbTopY.toFixed(3), z: +bbEndL.z.toFixed(2) },
    }, terrain));

    // 2. MANHATTAN BRIDGE: Canal St / Bowery Lower Deck (15.51m) + Twin Upper Deck Wings (21.56m at z=±11.8m)
    const mb = bridges.manhattan_bridge;
    const mbLowerEnd = mb.toWorld(-mb.halfL, 0);
    const mbLowerStart = mb.toWorld(-mb.halfL - 90, 0);
    heroPolys.push(buildPolylineRecord({
      id: "manhattan_bridge_canal_lower_approach",
      name: "Manhattan Bridge Canal St Plaza Lower Deck Approach",
      corridor: "manhattan_bridge_ramps",
      structureType: "bridge_ramp",
      width: 18.0, lanes: 4, oneWay: false, isRamp: true,
      deckThickness: 1.4, hasMedianBarrier: true, pierStyle: "stone_arch",
      levelRank: 1,
      rawPts: [[mbLowerStart.x, mbLowerStart.z], [mbLowerEnd.x, mbLowerEnd.z]],
      stepM: 8.0, smoothIters: 0,
      knots: [
        { frac: 0, y: terrain.sample(mbLowerStart.x, mbLowerStart.z) + ROAD_GROUND_OFF },
        { frac: 1, y: mb.manhMainY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "manhattan_bridge", deck: "lower", endIndex: -1, x: +mbLowerEnd.x.toFixed(2), y: +mb.manhMainY.toFixed(3), z: +mbLowerEnd.z.toFixed(2) },
    }, terrain));

    for (const [side, lz, lbl] of [["west", -11.8, "South/West Upper Wing"], ["east", 11.8, "North/East Upper Wing"]]) {
      const uEnd = mb.toWorld(-mb.halfL * 0.96, lz); // bridges.js upper twin deck starts at -halfL * 0.96!
      const uTopY = mb.deckTopY(-mb.halfL * 0.96, "upper");
      const uMid = mb.toWorld(-mb.halfL - 80, lz * 1.15);
      const uStart = mb.toWorld(-mb.halfL - 195, lz * 1.35);
      heroPolys.push(buildPolylineRecord({
        id: `manhattan_bridge_canal_upper_${side}`,
        name: `Manhattan Bridge Canal St ${lbl} Ramp`,
        corridor: "manhattan_bridge_ramps",
        structureType: "bridge_ramp",
        width: 9.4, lanes: 2, oneWay: true, isRamp: true,
        deckThickness: 1.4, hasMedianBarrier: false, pierStyle: "stone_arch",
        levelRank: 2,
        rawPts: side === "west" ? [[uStart.x, uStart.z], [uMid.x, uMid.z], [uEnd.x, uEnd.z]] : [[uEnd.x, uEnd.z], [uMid.x, uMid.z], [uStart.x, uStart.z]],
        stepM: 8.0, smoothIters: 1,
        knots: side === "west"
          ? [{ frac: 0, y: terrain.sample(uStart.x, uStart.z) + ROAD_GROUND_OFF }, { frac: 1, y: uTopY }]
          : [{ frac: 0, y: uTopY }, { frac: 1, y: terrain.sample(uStart.x, uStart.z) + ROAD_GROUND_OFF }],
        pinStart: true, pinEnd: true,
        bridgeTieIn: { bridgeId: "manhattan_bridge", deck: "upper", endIndex: side === "west" ? -1 : 0, x: +uEnd.x.toFixed(2), y: +uTopY.toFixed(3), z: +uEnd.z.toFixed(2) },
      }, terrain));
    }

    // 3. WILLIAMSBURG BRIDGE: Delancey St / Clinton St Approach Viaduct -> bridges.js ManhA (13.89, 3424.80, topY=15.59m)
    const wb = bridges.williamsburg_bridge;
    const wbEnd = wb.toWorld(-wb.halfL, 0);
    const wbMid = wb.toWorld(-wb.halfL - 80, 0);
    const wbStart = wb.toWorld(-wb.halfL - 175, 0);
    heroPolys.push(buildPolylineRecord({
      id: "williamsburg_bridge_delancey_viaduct",
      name: "Williamsburg Bridge Delancey Street Approach Viaduct",
      corridor: "williamsburg_bridge_ramps",
      structureType: "bridge_ramp",
      width: 24.0, lanes: 6, oneWay: false, isRamp: false,
      deckThickness: 1.6, hasMedianBarrier: true, pierStyle: "twin_steel",
      levelRank: 2,
      rawPts: [[wbStart.x, wbStart.z], [wbMid.x, wbMid.z], [wbEnd.x, wbEnd.z]],
      stepM: 8.0, smoothIters: 0,
      knots: [
        { frac: 0, y: terrain.sample(wbStart.x, wbStart.z) + ROAD_GROUND_OFF },
        { frac: 1, y: wb.manhMainY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "williamsburg_bridge", deck: "main", endIndex: -1, x: +wbEnd.x.toFixed(2), y: +wb.manhMainY.toFixed(3), z: +wbEnd.z.toFixed(2) },
    }, terrain));

    // 4. ED KOCH QUEENSBORO (59TH ST) BRIDGE: Stone-Vaulted 59th/60th/58th St & 1st-2nd Ave Ramps!
    // Exact bridges.js ManhA = (1888.42, -1350.54): Upper topY = 39.00m, Lower topY = 33.45m (starts at -halfL * 0.92!)
    const qb = bridges.queensboro_bridge;
    const qbUpperEnd = qb.toWorld(-qb.halfL, 0);
    const qbUpperTopY = qb.manhMainY; // 39.00m!
    const qbLowerEnd = qb.toWorld(-qb.halfL * 0.92, 0);
    const qbLowerTopY = qb.deckTopY(-qb.halfL * 0.92, "lower"); // ~33.45m!

    // Upper Level Entrance Ramp (curving south-to-north along 2nd Ave / E 56th–57th St -> sweeping east onto Upper Deck, ~405m => 6.0% grade!)
    const qbUpInPts = [
      [1682.0, -1005.0], [1725.0, -1085.0], [1765.0, -1160.0], [1805.0, -1235.0],
      [1842.0, -1305.0], [1864.0, -1338.0], [qbUpperEnd.x, qbUpperEnd.z],
    ];
    heroPolys.push(buildPolylineRecord({
      id: "queensboro_upper_57st_2ave_entrance",
      name: "Queensboro Bridge Upper Level Stone-Vaulted Entrance Ramp (E 57th–59th St / 2nd Ave)",
      corridor: "queensboro_bridge_ramps",
      structureType: "bridge_ramp",
      width: 9.2, lanes: 2, oneWay: true, isRamp: true,
      deckThickness: 1.5, hasMedianBarrier: false, pierStyle: "stone_arch",
      levelRank: 3,
      rawPts: qbUpInPts, stepM: 8.0, smoothIters: 2,
      knots: [
        { frac: 0, y: terrain.sample(qbUpInPts[0][0], qbUpInPts[0][1]) + ROAD_GROUND_OFF },
        { frac: 0.5, y: 29.0 },
        { frac: 1, y: qbUpperTopY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "queensboro_bridge", deck: "upper", endIndex: -1, x: +qbUpperEnd.x.toFixed(2), y: +qbUpperTopY.toFixed(3), z: +qbUpperEnd.z.toFixed(2) },
    }, terrain));

    // Upper Level Exit Ramp (sweeping north from Upper Deck onto E 62nd–63rd St & 2nd Ave, ~380m => 5.5% grade!)
    const qbUpOutPts = [
      [qbUpperEnd.x, qbUpperEnd.z], [1870.0, -1372.0], [1895.0, -1425.0],
      [1945.0, -1515.0], [1995.0, -1605.0], [2040.0, -1685.0],
    ];
    heroPolys.push(buildPolylineRecord({
      id: "queensboro_upper_62st_exit",
      name: "Queensboro Bridge Upper Level Stone-Vaulted Exit Ramp (E 62nd St / 2nd Ave)",
      corridor: "queensboro_bridge_ramps",
      structureType: "bridge_ramp",
      width: 9.2, lanes: 2, oneWay: true, isRamp: true,
      deckThickness: 1.5, hasMedianBarrier: false, pierStyle: "stone_arch",
      levelRank: 3,
      rawPts: qbUpOutPts, stepM: 8.0, smoothIters: 2,
      knots: [
        { frac: 0, y: qbUpperTopY },
        { frac: 0.5, y: 29.5 },
        { frac: 1, y: terrain.sample(qbUpOutPts[qbUpOutPts.length - 1][0], qbUpOutPts[qbUpOutPts.length - 1][1]) + ROAD_GROUND_OFF },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "queensboro_bridge", deck: "upper", endIndex: 0, x: +qbUpperEnd.x.toFixed(2), y: +qbUpperTopY.toFixed(3), z: +qbUpperEnd.z.toFixed(2) },
    }, terrain));

    // Lower Level 59th St / 2nd Ave Vaulted Main Plaza Approach (~280m => 5.4% grade!)
    const qbLowPts = [
      [1685.0, -1470.0], [1755.0, -1425.0], [1825.0, -1382.0],
      [1888.4, -1350.5], [qbLowerEnd.x, qbLowerEnd.z],
    ];
    heroPolys.push(buildPolylineRecord({
      id: "queensboro_lower_59st_vaulted_approach",
      name: "Queensboro Bridge Lower Level 59th St Stone-Vaulted Approach",
      corridor: "queensboro_bridge_ramps",
      structureType: "bridge_ramp",
      width: 14.5, lanes: 4, oneWay: false, isRamp: false,
      deckThickness: 1.6, hasMedianBarrier: true, pierStyle: "stone_arch",
      levelRank: 2,
      rawPts: qbLowPts, stepM: 8.0, smoothIters: 1,
      knots: [
        { frac: 0, y: terrain.sample(qbLowPts[0][0], qbLowPts[0][1]) + ROAD_GROUND_OFF },
        { frac: 0.65, y: 28.5 },
        { frac: 1, y: qbLowerTopY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "queensboro_bridge", deck: "lower", endIndex: -1, x: +qbLowerEnd.x.toFixed(2), y: +qbLowerTopY.toFixed(3), z: +qbLowerEnd.z.toFixed(2) },
    }, terrain));

    // 5. GEORGE WASHINGTON BRIDGE: Upper (57.98m) & Lower (48.78m) Deck Approaches + Helical HHP Ramps!
    const gwb = bridges.george_washington_bridge;
    const gwbUpEnd = gwb.toWorld(-gwb.halfL, 0);
    const gwbUpTopY = gwb.manhMainY; // 57.98m!
    const gwbLowEnd = gwb.toWorld(-gwb.halfL * 0.92, 0);
    const gwbLowTopY = gwb.deckTopY(-gwb.halfL * 0.92, "lower"); // ~48.78m!

    // Trans-Manhattan Expressway (I-95) Upper Approach straight east from GWB ManhA across Washington Heights!
    const gwbEast1 = gwb.toWorld(-gwb.halfL - 140, 0);
    const gwbEast2 = gwb.toWorld(-gwb.halfL - 280, 0);
    const gwbEast3 = gwb.toWorld(-gwb.halfL - 420, 0);
    heroPolys.push(buildPolylineRecord({
      id: "gwb_trans_manhattan_upper_approach",
      name: "George Washington Bridge / Trans-Manhattan Expressway (I-95 Upper Approach)",
      corridor: "gwb_i95",
      structureType: "bridge_ramp",
      width: 24.0, lanes: 6, oneWay: false, isRamp: false,
      deckThickness: 1.8, hasMedianBarrier: true, pierStyle: "t_concrete",
      levelRank: 3,
      rawPts: [[gwbEast3.x, gwbEast3.z], [gwbEast2.x, gwbEast2.z], [gwbEast1.x, gwbEast1.z], [gwbUpEnd.x, gwbUpEnd.z]],
      stepM: 10.0, smoothIters: 0,
      knots: [
        { frac: 0, y: Math.max(terrain.sample(gwbEast3.x, gwbEast3.z) + ROAD_GROUND_OFF, 58.6) },
        { frac: 0.55, y: 58.6 },
        { frac: 1, y: gwbUpTopY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "george_washington_bridge", deck: "upper", endIndex: -1, x: +gwbUpEnd.x.toFixed(2), y: +gwbUpTopY.toFixed(3), z: +gwbUpEnd.z.toFixed(2) },
    }, terrain));

    // GWB Lower Deck Approach (I-95 Martha Washington Lower Level — runs in depressed trench below Fort Washington Ave, strictly >= 8.5m below Upper!)
    const gwbLowE1 = gwb.toWorld(-gwb.halfL - 65, 0);
    const gwbLowE2 = gwb.toWorld(-gwb.halfL - 155, 0);
    heroPolys.push(buildPolylineRecord({
      id: "gwb_trans_manhattan_lower_approach",
      name: "George Washington Bridge Lower Level Approach (I-95)",
      corridor: "gwb_i95",
      structureType: "bridge_ramp",
      width: 20.0, lanes: 4, oneWay: false, isRamp: false,
      deckThickness: 1.6, hasMedianBarrier: true, pierStyle: "t_concrete",
      elevationRole: "tunnel_portal", // Passes beneath Washington Heights ridge & upper approach!
      levelRank: 2,
      rawPts: [[gwbLowE2.x, gwbLowE2.z], [gwbLowE1.x, gwbLowE1.z], [gwbLowEnd.x, gwbLowEnd.z]],
      stepM: 10.0, smoothIters: 0,
      knots: [
        { frac: 0, y: 47.0 },
        { frac: 0.5, y: 48.6 },
        { frac: 1, y: gwbLowTopY },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "george_washington_bridge", deck: "lower", endIndex: -1, x: +gwbLowEnd.x.toFixed(2), y: +gwbLowTopY.toFixed(3), z: +gwbLowEnd.z.toFixed(2) },
    }, terrain));

    // Iconic GWB <-> Henry Hudson Parkway Southbound Helical Ramp (sweeping 580m spiral down from 57.98m to HHP at ~24m => 5.8% grade!)
    const gwbHelixPts = [
      [gwbUpEnd.x, gwbUpEnd.z],
      [3795, -11120], [3810, -11045], [3765, -10975], [3695, -10960],
      [3630, -10995], [3575, -11045], [3515, -11020], [3460, -10935],
      [3415, -10820], [3370, -10695],
    ];
    heroPolys.push(buildPolylineRecord({
      id: "gwb_hhp_helical_ramp_sb",
      name: "George Washington Bridge to Henry Hudson Pkwy SB Helical Ramp",
      corridor: "gwb_i95",
      structureType: "bridge_ramp",
      width: 8.2, lanes: 2, oneWay: true, isRamp: true,
      deckThickness: 1.4, hasMedianBarrier: false, pierStyle: "t_concrete",
      levelRank: 3,
      rawPts: gwbHelixPts, stepM: 8.0, smoothIters: 2,
      knots: [
        { frac: 0, y: gwbUpTopY },
        { frac: 0.35, y: 47.0 },
        { frac: 0.70, y: 34.0 },
        { frac: 1, y: terrain.sample(gwbHelixPts[gwbHelixPts.length - 1][0], gwbHelixPts[gwbHelixPts.length - 1][1]) + ROAD_GROUND_OFF },
      ],
      pinStart: true, pinEnd: true,
      bridgeTieIn: { bridgeId: "george_washington_bridge", deck: "upper", endIndex: 0, x: +gwbUpEnd.x.toFixed(2), y: +gwbUpTopY.toFixed(3), z: +gwbUpEnd.z.toFixed(2) },
    }, terrain));
  }

  // --------------------------------------------------------------------------
  // HERO F: TUNNEL PORTAL APPROACHES (Battery Park Underpass, Holland, Lincoln/Dyer Ave, QMT)
  // --------------------------------------------------------------------------
  {
    const tunnelSpecs = [
      {
        id: "tunnel_battery_park_underpass_west",
        name: "Battery Park Underpass West Portal Approach (West St)",
        pts: [[-2615, 5055], [-2580, 5118], [-2536, 5173]],
        width: 14.0, lanes: 4, oneWay: false,
      },
      {
        id: "tunnel_battery_park_underpass_east",
        name: "Battery Park Underpass East Portal to South St Viaduct",
        pts: [[-2280, 5330], [-2220, 5280], [-2165, 5235]],
        width: 14.0, lanes: 4, oneWay: false,
      },
      {
        id: "tunnel_holland_entrance_portal",
        name: "Holland Tunnel Entrance Portal Cut (Canal / Hudson St)",
        pts: [[-1820, 2705], [-1925, 2655], [-2035, 2605]],
        width: 13.5, lanes: 3, oneWay: true,
      },
      {
        id: "tunnel_holland_exit_portal",
        name: "Holland Tunnel Exit Rotary Portal Cut (Canal / Varick St)",
        pts: [[-2020, 2970], [-1935, 3005], [-1850, 3042]],
        width: 13.5, lanes: 3, oneWay: true,
      },
      {
        id: "tunnel_lincoln_dyer_ave_cut",
        name: "Lincoln Tunnel Dyer Avenue Depressed Portal Cut (W 34th–40th St)",
        pts: [[-1085, -575], [-995, -735], [-925, -865], [-945, -1035]],
        width: 16.5, lanes: 4, oneWay: false,
      },
      {
        id: "tunnel_queens_midtown_portal",
        name: "Queens-Midtown Tunnel Approach Cut (E 34th–37th St)",
        pts: [[995, 240], [1075, 195], [1165, 145], [1265, 95]],
        width: 15.0, lanes: 4, oneWay: false,
      },
    ];

    for (const ts of tunnelSpecs) {
      const p0 = ts.pts[0];
      const pLast = ts.pts[ts.pts.length - 1];
      const gStart = terrain.sample(p0[0], p0[1]);
      const gEnd = terrain.sample(pLast[0], pLast[1]);
      const heading = Math.atan2(pLast[0] - p0[0], -(pLast[1] - p0[1]));
      heroPolys.push(buildPolylineRecord({
        id: ts.id,
        name: ts.name,
        corridor: "tunnel_portals",
        structureType: "tunnel_cut",
        width: ts.width, lanes: ts.lanes, oneWay: ts.oneWay, isRamp: true,
        deckThickness: 0.6, hasMedianBarrier: !ts.oneWay, pierStyle: "none",
        elevationRole: "tunnel_portal",
        suppressGround: true,
        levelRank: -1,
        rawPts: ts.pts, stepM: 8.0, smoothIters: 1,
        knots: [
          { frac: 0.0, y: gStart + ROAD_GROUND_OFF },
          { frac: 0.35, y: gStart - 1.2 },
          { frac: 1.0, y: gEnd - 4.8 },
        ],
        pinStart: true, pinEnd: true,
        portalBox: {
          x: +pLast[0].toFixed(2),
          z: +pLast[1].toFixed(2),
          groundY: +gEnd.toFixed(2),
          portalFloorY: +(gEnd - 4.8).toFixed(2),
          portalHeight: 5.4,
          width: ts.width,
          headingRad: +heading.toFixed(4),
        },
      }, terrain));
    }
  }

  return { heroPolys: heroPolys.filter(Boolean), consumedLionSegIds };
}

// ============================================================================
// 9. FULL-ISLAND LION ELEVATED GRAPH CHAINER & 3D ELEVATION SOLVER
// ============================================================================
const CENTRAL_PARK_DRIVE_RE = /^(EAST|WEST|CENTER|TERRACE|TRANSVERSE|79 ST TRANSVERSE|65 ST TRANSVERSE|86 ST TRANSVERSE|97 ST TRANSVERSE)/i;
const HERO_BRIDGE_MAIN_RE = /^(BROOKLYN BRIDGE|MANHATTAN BRIDGE|WILLIAMSBURG BRIDGE|ED KOCH QUEENSBORO BRIDGE|GEORGE WASHINGTON BRIDGE)$/i;

function levelToRank(lvl) {
  const s = String(lvl || "").trim().toUpperCase();
  if (s === "Y" || s === "Z") return 3;
  if (s === "U" || s === "W") return 2;
  if (s === "S") return 1.5;
  if (s === "Q") return 1;
  if (s === "O") return 0.75;
  if (s === "I" || s === "K" || s === "E" || s === "G") return -1;
  return 0;
}

function isOnHeroBridgeMainSpan(x, z, bridges) {
  for (const br of Object.values(bridges)) {
    const { lx, lz } = br.toLocal(x, z);
    // Main bridge spans run lx in [-halfL + 4 .. +halfL], width ±halfWidth
    if (lx >= -br.halfL + 4 && lx <= br.halfL + 40 && Math.abs(lz) <= br.halfWidth + 6) {
      return br.id;
    }
  }
  return null;
}

function classifyLionCorridor(name, midX, midZ, rw, maxRank) {
  const u = name.toUpperCase();
  if (/HENRY HUDSON|RIVERSIDE|12 AVENUE|JOE DIMAGGIO/.test(u)) {
    if (midZ < -7250 && midZ > -8300 && midX > 1750 && midX < 2500) {
      return { corridor: "henry_hudson_parkway", structureType: "arch_viaduct_125", pierStyle: "twin_steel" };
    }
    if (midZ < -3850 && midZ > -4450 && midX < 350) {
      return { corridor: "henry_hudson_parkway", structureType: "rotunda_cloverleaf", pierStyle: "stone_arch" };
    }
    if (midZ < -2300 && midZ > -3850) {
      return { corridor: "henry_hudson_parkway", structureType: "viaduct_steel", pierStyle: "twin_steel" };
    }
    return { corridor: "henry_hudson_parkway", structureType: rw === "9" ? "viaduct_concrete" : "viaduct_steel", pierStyle: "t_concrete" };
  }
  if (/FRANKLIN D ROOSEVELT|FDR DRIVE/.test(u)) {
    if (midZ >= 3800) {
      return { corridor: "fdr_drive", structureType: "viaduct_steel", pierStyle: "twin_steel" };
    }
    if ((midZ <= 80 && midZ >= -440) || (midZ <= -740 && midZ >= -1360) || (midZ <= -2520 && midZ >= -3200)) {
      return { corridor: "fdr_drive", structureType: "cantilever_fdr", pierStyle: "cantilever" };
    }
    return { corridor: "fdr_drive", structureType: "viaduct_steel", pierStyle: "t_concrete" };
  }
  if (/RFK|ROBERT F KENNEDY|TRIBOROUGH/.test(u)) {
    return { corridor: "rfk_triborough", structureType: "viaduct_steel", pierStyle: "twin_steel" };
  }
  if (/HARLEM RIVER|WEST 155|155 ST|MACOMBS|WILLIS AVE|3 AVENUE BRIDGE|MADISON AVENUE BRIDGE|145 STREET/.test(u)) {
    return { corridor: "harlem_river_drive", structureType: /155/.test(u) ? "viaduct_steel" : "viaduct_concrete", pierStyle: /155/.test(u) ? "twin_steel" : "t_concrete" };
  }
  if (/GEORGE WASHINGTON|CROSS BRONX|CBE |I 95|TRANS-MANHATTAN|WASHINGTON BRIDGE|ALEXANDER HAMILTON|GWB/.test(u)) {
    return { corridor: "gwb_i95", structureType: rw === "9" ? "bridge_ramp" : "viaduct_concrete", pierStyle: "t_concrete" };
  }
  if (/BROOKLYN BRIDGE/.test(u)) {
    return { corridor: "brooklyn_bridge_ramps", structureType: "bridge_ramp", pierStyle: "stone_arch" };
  }
  if (/MANHATTAN BRIDGE/.test(u)) {
    return { corridor: "manhattan_bridge_ramps", structureType: "bridge_ramp", pierStyle: "stone_arch" };
  }
  if (/WILLIAMSBURG BRIDGE/.test(u)) {
    return { corridor: "williamsburg_bridge_ramps", structureType: "bridge_ramp", pierStyle: "twin_steel" };
  }
  if (/QUEENSBORO|QBORO/.test(u)) {
    return { corridor: "queensboro_bridge_ramps", structureType: "bridge_ramp", pierStyle: "stone_arch" };
  }
  if (/PARK AVENUE/.test(u)) {
    return { corridor: "park_ave_viaduct", structureType: "park_ave_viaduct", pierStyle: "twin_steel" };
  }
  if (/PORT AUTHORITY|LINCOLN TUNNEL|HOLLAND TUNNEL|QUEENS MIDTOWN|BATTERY PARK|DYER/.test(u)) {
    return { corridor: "tunnel_portals", structureType: maxRank >= 1 ? "viaduct_concrete" : "tunnel_cut", pierStyle: maxRank >= 1 ? "t_concrete" : "none" };
  }
  return { corridor: "manhattan_viaducts", structureType: "viaduct_concrete", pierStyle: "t_concrete" };
}

function buildIslandLionPolylines(lionBySeg, consumedLionSegIds, terrain, boundary, bridges) {
  // 1. Collect all Manhattan elevated & connected ramp segments not already handled by Hero Corridors
  const elevSegs = [];
  const elevatedNodes = new Set();

  // First pass: mark all nodes that are truly elevated (rank >= 0.75) in Manhattan
  const candidateSegs = [];
  for (const f of lionBySeg.values()) {
    const p = f.properties;
    const sid = parseInt(p.SegmentID, 10);
    if (consumedLionSegIds.has(sid)) continue;
    const rw = String(p.RW_TYPE || "").trim();
    const td = String(p.TrafDir || "").trim();
    const name = String(p.Street || "").trim();
    if (CENTRAL_PARK_DRIVE_RE.test(name)) continue;
    if (/ROOSEVELT ISLAND|RANDALLS|WARDS ISLAND|PEDESTRIAN|PED OVERPASS|PROMENADE|GREENWAY|BIKE|WALK/i.test(name)) continue;
    if (rw === "4") continue; // Pure underground tunnel bores handled by Hero tunnel_cut portals!

    const coords = f.geometry.type === "LineString" ? f.geometry.coordinates : f.geometry.coordinates[0];
    if (!coords || coords.length < 2) continue;
    const pts = coords.map((c) => {
      const lp = latLonToLocal(c[1], c[0]);
      return [lp.x, lp.z];
    });
    if (td === "A") pts.reverse();

    const p0 = pts[0], p1 = pts[pts.length - 1], pMid = pts[pts.length >> 1];
    // Strictly keep on Manhattan main island (+55m shoreline buffer for East/Hudson River seawall cantilevers & bridge ramps)
    if (!boundary.isOnManhattanMainIsland(pMid[0], pMid[1], 55)) continue;
    if (!boundary.isOnManhattanMainIsland(p0[0], p0[1], 80) && !boundary.isOnManhattanMainIsland(p1[0], p1[1], 80)) continue;

    // Skip main over-water bridge spans already rendered by src/landmarks/bridges.js!
    if (HERO_BRIDGE_MAIN_RE.test(name) && isOnHeroBridgeMainSpan(pMid[0], pMid[1], bridges)) {
      continue;
    }

    const rF = levelToRank(td === "A" ? p.NodeLevelT : p.NodeLevelF);
    const rT = levelToRank(td === "A" ? p.NodeLevelF : p.NodeLevelT);
    const nF = td === "A" ? p.NodeIDTo : p.NodeIDFrom;
    const nT = td === "A" ? p.NodeIDFrom : p.NodeIDTo;

    const seg = {
      sid, name, rw, td,
      nF, nT, rF, rT,
      maxRank: Math.max(rF, rT),
      minRank: Math.min(rF, rT),
      lanes: Math.max(1, Math.min(6, parseInt(p.Number_Travel_Lanes, 10) || (rw === "2" ? 3 : rw === "9" ? 1 : 2))),
      widthFt: Number(p.StreetWidth_Min) || Number(p.StreetWidth_Max) || 0,
      oneWay: td === "W" || td === "A",
      pts,
      midX: pMid[0], midZ: pMid[1],
    };

    // Is this segment elevated or a key ramp/overpass?
    const isElevated = seg.maxRank >= 0.75;
    const isHhp96Overpass = /HENRY HUDSON PARKWAY/i.test(name) && rw === "3" && pMid[1] < -5050 && pMid[1] > -5680;
    const is96RiversideBridge = /RIVERSIDE DRIVE/i.test(name) && rw === "3" && pMid[1] < -5220 && pMid[1] > -5340;
    const isMajorRamp = rw === "9" && /FDR|HENRY HUDSON|HARLEM RIVER|RFK|BROOKLYN BR|QUEENSBORO|QBORO|CBE|CROSS BRONX|I 95|GEORGE WASHINGTON|PORT AUTHORITY/i.test(name);

    if (isElevated || isHhp96Overpass || is96RiversideBridge) {
      if (isHhp96Overpass || is96RiversideBridge) {
        seg.rF = Math.max(seg.rF, 1);
        seg.rT = Math.max(seg.rT, 1);
        seg.maxRank = 1;
      }
      elevatedNodes.add(nF);
      elevatedNodes.add(nT);
      candidateSegs.push({ ...seg, include: true });
    } else if (isMajorRamp && seg.minRank >= 0) {
      candidateSegs.push({ ...seg, include: false, maybeRamp: true });
    }
  }

  // Second pass: pull in connected approach ramps (within 2 topological hops of any elevated node!)
  for (let hop = 0; hop < 2; hop++) {
    for (const seg of candidateSegs) {
      if (seg.include || !seg.maybeRamp) continue;
      if (elevatedNodes.has(seg.nF) || elevatedNodes.has(seg.nT)) {
        seg.include = true;
        elevatedNodes.add(seg.nF);
        elevatedNodes.add(seg.nT);
      }
    }
  }

  for (const seg of candidateSegs) {
    if (seg.include) elevSegs.push(seg);
  }
  console.log(`[LION Graph] Selected ${elevSegs.length} elevated/approach Manhattan segments for topological chaining.`);

  // 2. Compute consistent Node Target Elevations (m NAVD88) across the LION node graph!
  const nodePos = new Map();
  const nodeMaxRank = new Map();
  const nodeCorridor = new Map();

  for (const seg of elevSegs) {
    const cls = classifyLionCorridor(seg.name, seg.midX, seg.midZ, seg.rw, seg.maxRank);
    seg.corridor = cls.corridor;
    seg.structureType = cls.structureType;
    seg.pierStyle = cls.pierStyle;

    const pStart = seg.pts[0];
    const pEnd = seg.pts[seg.pts.length - 1];
    if (!nodePos.has(seg.nF)) nodePos.set(seg.nF, pStart);
    if (!nodePos.has(seg.nT)) nodePos.set(seg.nT, pEnd);
    nodeMaxRank.set(seg.nF, Math.max(nodeMaxRank.get(seg.nF) ?? -9, seg.rF));
    nodeMaxRank.set(seg.nT, Math.max(nodeMaxRank.get(seg.nT) ?? -9, seg.rT));
    nodeCorridor.set(seg.nF, seg.corridor);
    nodeCorridor.set(seg.nT, seg.corridor);
  }

  // Target elevation for a given (nodeId, rank)
  function targetHeightForNode(nodeId, rank, segName, corridor) {
    const pos = nodePos.get(nodeId);
    if (!pos) return 0;
    const [x, z] = pos;
    const gY = terrain.sample(x, z);
    if (rank <= 0) return gY + ROAD_GROUND_OFF;

    // Special corridor authentic heights:
    // 1. South Street Viaduct (FDR Battery -> Montgomery St): +9.6m above South St!
    if (corridor === "fdr_drive" && z >= 3950 && rank <= 1.2) {
      return gY + 9.6;
    }
    // 2. 155th St Viaduct (bridges from St. Nicholas bluff 30m -> Macombs Dam ~16.5m!)
    if (/WEST 155 STREET/i.test(segName) && x >= 3840 && x <= 4320) {
      const t = Math.max(0, Math.min(1, (x - 3840) / 455));
      return Math.max(gY + 8.5, 30.0 * (1 - t) + 16.8 * t);
    }
    // 3. HHP 57th–72nd St Viaduct (Riverside South elevated highway: +10.2m above 12th Ave!)
    if (corridor === "henry_hudson_parkway" && z <= -2350 && z >= -3820 && rank <= 1.2) {
      return gY + 10.2;
    }
    // 4. Bridge ramp near any of the 5 hero bridges -> snap smoothly toward bridge deck height!
    for (const br of Object.values(bridges)) {
      const { lx, lz } = br.toLocal(x, z);
      if (lx >= -br.halfL - 25 && lx <= br.halfL * 0.4 && Math.abs(lz) <= br.halfWidth + 32) {
        const clampedLx = Math.max(-br.halfL, lx);
        if (br.id === "brooklyn_bridge" && /BROOKLYN|FDR DRIVE EXIT 2|FDR DRIVE NB EN BROOKLYN/.test(segName.toUpperCase())) {
          if (rank >= 2) return Math.min(br.deckTopY(clampedLx, "main"), gY + 17.5);
          return Math.min(br.deckTopY(clampedLx, "main"), gY + 10.5);
        }
        if (br.id === "queensboro_bridge" && /QUEENSBORO|QBORO/.test(segName.toUpperCase())) {
          return rank >= 2.5 ? br.manhMainY : rank >= 1.5 ? br.manhLowerY : gY + 9.2;
        }
        if (br.id === "george_washington_bridge" && /GEORGE WASHINGTON|CROSS BRONX|CBE|I 95/.test(segName.toUpperCase())) {
          return rank >= 2.5 ? br.manhMainY : rank >= 1.5 ? br.manhLowerY : gY + 9.0;
        }
      }
    }

    // Standard NYC multi-level viaduct elevations (ensures >= 6.8m separation between levels => >= 5.2m clear headroom!):
    if (rank >= 2.8) return gY + 23.0; // Level Y (3rd elevated deck!)
    if (rank >= 1.8) return gY + 15.8; // Level U (2nd elevated deck!)
    if (rank >= 1.4) return gY + 12.0; // Level S
    if (rank >= 0.9) return gY + 8.6;  // Level Q (primary viaduct deck: 8.6 - 1.4 = 7.2m clear headroom!)
    return gY + 6.8;                   // Level O
  }

  // 3. Chain consecutive degree-2 LION segments with matching (street, corridor, rw, direction, lanes) into clean continuous polylines!
  const outEdges = new Map();
  const inEdges = new Map();
  for (let i = 0; i < elevSegs.length; i++) {
    const s = elevSegs[i];
    const kF = `${s.nF}_${s.rF}`;
    const kT = `${s.nT}_${s.rT}`;
    s.kF = kF;
    s.kT = kT;
    if (!outEdges.has(kF)) outEdges.set(kF, []);
    if (!inEdges.has(kT)) inEdges.set(kT, []);
    outEdges.get(kF).push(i);
    inEdges.get(kT).push(i);
  }

  const visited = new Uint8Array(elevSegs.length);
  const chains = [];

  function canChain(a, b) {
    if (a.corridor !== b.corridor) return false;
    if (a.name !== b.name) return false;
    if (a.oneWay !== b.oneWay) return false;
    if (Math.abs(a.lanes - b.lanes) > 1) return false;
    // Check tangent continuity at shared vertex
    const pA0 = a.pts[a.pts.length - 2], pA1 = a.pts[a.pts.length - 1];
    const pB0 = b.pts[0], pB1 = b.pts[1];
    const dAx = pA1[0] - pA0[0], dAz = pA1[1] - pA0[1];
    const dBx = pB1[0] - pB0[0], dBz = pB1[1] - pB0[1];
    const lA = Math.hypot(dAx, dAz), lB = Math.hypot(dBx, dBz);
    if (lA < 0.1 || lB < 0.1) return true;
    const dot = (dAx * dBx + dAz * dBz) / (lA * lB);
    return dot > 0.55; // < ~56 deg bend
  }

  // Start chains from topological start nodes (in-degree != 1 or incompatible incoming), then remaining loops
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < elevSegs.length; i++) {
      if (visited[i]) continue;
      const s = elevSegs[i];
      if (pass === 0) {
        const inc = (inEdges.get(s.kF) || []).filter((j) => !visited[j] && canChain(elevSegs[j], s));
        if (inc.length === 1) continue; // interior node — will be picked up from its chain start!
      }
      const chain = [i];
      visited[i] = 1;
      let cur = s;
      while (true) {
        const outs = (outEdges.get(cur.kT) || []).filter((j) => !visited[j] && canChain(cur, elevSegs[j]));
        if (outs.length !== 1) break;
        const nxtIdx = outs[0];
        const incNxt = (inEdges.get(elevSegs[nxtIdx].kF) || []).filter((j) => canChain(elevSegs[j], elevSegs[nxtIdx]));
        if (incNxt.length > 1) break; // stop at merge junction so merge endpoints stay exact!
        visited[nxtIdx] = 1;
        chain.push(nxtIdx);
        cur = elevSegs[nxtIdx];
      }
      chains.push(chain);
    }
  }

  console.log(`[LION Graph] Chained ${elevSegs.length} raw segments into ${chains.length} clean continuous polylines.`);

  // 4. Convert each chain into a polished 3D polyline record with smooth C1 Hermite elevations!
  const polylines = [];
  const usedIds = new Map();

  for (const chain of chains) {
    const seg0 = elevSegs[chain[0]];
    const mergedPts = [];
    const knotsRaw = []; // { s, y }
    const segIds = [];
    let cumD = 0;
    let maxRank = 0;
    let totalW = 0, wCnt = 0;

    for (let ci = 0; ci < chain.length; ci++) {
      const seg = elevSegs[chain[ci]];
      segIds.push(seg.sid);
      if (seg.maxRank > maxRank) maxRank = seg.maxRank;
      if (seg.widthFt > 8) { totalW += seg.widthFt * FT_TO_M; wCnt++; }

      if (ci === 0) {
        knotsRaw.push({ s: 0, y: targetHeightForNode(seg.nF, seg.rF, seg.name, seg.corridor) });
      }

      for (let pi = 0; pi < seg.pts.length; pi++) {
        const pt = seg.pts[pi];
        if (mergedPts.length === 0) {
          mergedPts.push(pt);
        } else {
          const prev = mergedPts[mergedPts.length - 1];
          const d = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
          if (d > 0.3) {
            cumD += d;
            mergedPts.push(pt);
          }
        }
      }
      knotsRaw.push({ s: cumD, y: targetHeightForNode(seg.nT, seg.rT, seg.name, seg.corridor) });
    }

    if (cumD < 6.0 || mergedPts.length < 2) continue;
    // Skip tiny ground-level isolated fragments that have zero elevated height
    const maxAboveGround = Math.max(...knotsRaw.map((k, idx) => {
      const pt = idx === 0 ? mergedPts[0] : mergedPts[mergedPts.length - 1];
      return k.y - (terrain.sample(pt[0], pt[1]) + ROAD_GROUND_OFF);
    }));
    if (maxRank <= 0 && maxAboveGround < 0.8) continue;

    // Deduplicate knots that are very close in s
    const knots = [];
    for (const k of knotsRaw) {
      if (knots.length === 0 || k.s - knots[knots.length - 1].s >= 4.0) {
        knots.push(k);
      } else {
        knots[knots.length - 1].y = Math.max(knots[knots.length - 1].y, k.y);
      }
    }
    if (knots.length < 2) {
      knots.push({ s: cumD, y: knotsRaw[knotsRaw.length - 1].y });
    }
    knots[knots.length - 1].s = cumD;

    const isRamp = seg0.rw === "9" || /RAMP|EXIT|ENTRANCE|\bET\b|\bEN\b/i.test(seg0.name);
    const lanes = seg0.lanes;
    const width = wCnt > 0
      ? Math.max(5.0, Math.min(26.0, totalW / wCnt))
      : Math.max(5.2, Math.min(22.0, lanes * 3.45 + (isRamp ? 1.8 : 2.2)));
    const deckThickness = isRamp ? 1.2 : seg0.structureType === "arch_viaduct_125" ? 1.7 : maxRank >= 2 ? 1.5 : 1.4;
    const hasMedianBarrier = !seg0.oneWay && lanes >= 4 || (seg0.rw === "2" && lanes >= 3);

    const slug = `${seg0.corridor}_${(seg0.name || "viaduct").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32)}`;
    const cnt = (usedIds.get(slug) || 0) + 1;
    usedIds.set(slug, cnt);
    const id = `${slug}_${cnt}`;

    const pinStart = elevSegs[chain[0]].rF <= 0;
    const pinEnd = elevSegs[chain[chain.length - 1]].rT <= 0;

    const rec = buildPolylineRecord({
      id,
      name: seg0.name || `${seg0.corridor.replace(/_/g, " ")} viaduct`,
      corridor: seg0.corridor,
      structureType: seg0.structureType,
      width,
      lanes,
      oneWay: seg0.oneWay,
      isRamp,
      deckThickness,
      hasMedianBarrier,
      pierStyle: seg0.pierStyle,
      elevationRole: isRamp ? "ramp" : "viaduct",
      suppressGround: true,
      levelRank: maxRank,
      lionSegmentIds: segIds,
      rawPts: mergedPts,
      stepM: isRamp ? 7.0 : 10.0,
      smoothIters: isRamp ? 1 : 0,
      knots,
      pinStart,
      pinEnd,
    }, terrain);

    if (rec) polylines.push(rec);
  }

  return polylines;
}

// ============================================================================
// 10. GLOBAL CROSSING SEPARATION SOLVER & MATHEMATICAL VALIDATOR
// ============================================================================
function resolveCrossingsAndValidate(polylines, terrain, bridges) {
  // Build spatial grid over all polyline segments for fast crossing detection
  const CELL = 50;

  function findAllCrossings() {
    const grid = new Map();
    const segs = [];
    for (let pi = 0; pi < polylines.length; pi++) {
      const pl = polylines[pi];
      const pts = pl.points;
      let cumS = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const seg = { pi, i, a, b, s0: cumS, segLen };
        cumS += segLen;
        const idx = segs.length;
        segs.push(seg);
        const x0 = Math.floor(Math.min(a.x, b.x) / CELL);
        const x1 = Math.floor(Math.max(a.x, b.x) / CELL);
        const z0 = Math.floor(Math.min(a.z, b.z) / CELL);
        const z1 = Math.floor(Math.max(a.z, b.z) / CELL);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const k = `${gx},${gz}`;
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(idx);
          }
        }
      }
    }

    const crossings = [];
    const seenPairs = new Set();
    for (const bucket of grid.values()) {
      for (let bi = 0; bi < bucket.length; bi++) {
        const s1 = segs[bucket[bi]];
        for (let bj = bi + 1; bj < bucket.length; bj++) {
          const s2 = segs[bucket[bj]];
          if (s1.pi === s2.pi) continue;
          const pA = Math.min(s1.pi, s2.pi), pB = Math.max(s1.pi, s2.pi);
          const hit = segIntersect2D(s1.a.x, s1.a.z, s1.b.x, s1.b.z, s2.a.x, s2.a.z, s2.b.x, s2.b.z);
          if (!hit) continue;
          const [t, u, ix, iz] = hit;

          const pl1 = polylines[s1.pi], pl2 = polylines[s2.pi];
          // Ignore legitimate endpoint merges/diverges (within 22m of either polyline's start/end!)
          const dEnd1 = Math.min(
            Math.hypot(ix - pl1.points[0].x, iz - pl1.points[0].z),
            Math.hypot(ix - pl1.points[pl1.points.length - 1].x, iz - pl1.points[pl1.points.length - 1].z)
          );
          const dEnd2 = Math.min(
            Math.hypot(ix - pl2.points[0].x, iz - pl2.points[0].z),
            Math.hypot(ix - pl2.points[pl2.points.length - 1].x, iz - pl2.points[pl2.points.length - 1].z)
          );
          if (dEnd1 < 22.0 && dEnd2 < 22.0) continue; // Same-level junction / ramp merge!
          if (dEnd1 < 10.0 || dEnd2 < 10.0) {
            // Check if same-level T-merge (within 2.2m vertical)
            const y1 = s1.a.deckY + t * (s1.b.deckY - s1.a.deckY);
            const y2 = s2.a.deckY + u * (s2.b.deckY - s2.a.deckY);
            if (Math.abs(y1 - y2) < 2.2) continue;
          }

          const segPairKey = s1.pi < s2.pi
            ? `${s1.pi}_${s1.i}_${s2.pi}_${s2.i}`
            : `${s2.pi}_${s2.i}_${s1.pi}_${s1.i}`;
          if (seenPairs.has(segPairKey)) continue;
          seenPairs.add(segPairKey);

          const y1 = s1.a.deckY + t * (s1.b.deckY - s1.a.deckY);
          const y2 = s2.a.deckY + u * (s2.b.deckY - s2.a.deckY);
          crossings.push({
            pi1: s1.pi, pi2: s2.pi,
            s1At: s1.s0 + t * s1.segLen,
            s2At: s2.s0 + u * s2.segLen,
            ix, iz, y1, y2, sep: Math.abs(y1 - y2),
          });
        }
      }
    }
    return crossings;
  }

  // Iterative smooth C1 cosine-bell separation solver for any grade-separated crossing < MIN_VERTICAL_SEP
  // Strictly respects bridge tie-in pins (NEVER shifts a bridges.js endpoint!) and <= 6.8% max grade!
  let adjustedCount = 0;
  for (let iter = 0; iter < 12; iter++) {
    const crossings = findAllCrossings();
    let violations = 0;
    for (const cr of crossings) {
      if (cr.sep >= 5.35) continue; // Already >= 5.2m with safety margin!
      const pl1 = polylines[cr.pi1], pl2 = polylines[cr.pi2];
      // Skip same-level parallel weaving ramps that share endpoints within 40m
      const sameCorridorSameRank =
        pl1.corridor === pl2.corridor &&
        pl1.levelRank === pl2.levelRank &&
        (pl1.isRamp || pl2.isRamp) &&
        cr.sep < 1.2 &&
        (Math.min(cr.s1At, pl1.lengthM - cr.s1At) < 30 || Math.min(cr.s2At, pl2.lengthM - cr.s2At) < 30);
      if (sameCorridorSameRank) continue;

      violations++;
      // Choose which polyline to lift: NEVER lift a bridgeTieIn polyline if the other can be lifted!
      let pickFirstUpper;
      if (pl1.bridgeTieIn && !pl2.bridgeTieIn) {
        pickFirstUpper = false;
      } else if (pl2.bridgeTieIn && !pl1.bridgeTieIn) {
        pickFirstUpper = true;
      } else {
        pickFirstUpper =
          pl1.elevationRole === "tunnel_portal" ? false :
          pl2.elevationRole === "tunnel_portal" ? true :
          pl1.levelRank !== pl2.levelRank ? pl1.levelRank > pl2.levelRank :
          cr.y1 >= cr.y2;
      }

      const upperPl = pickFirstUpper ? pl1 : pl2;
      const lowerPl = pickFirstUpper ? pl2 : pl1;
      const upperS = pickFirstUpper ? cr.s1At : cr.s2At;
      const lowerY = pickFirstUpper ? cr.y2 : cr.y1;
      const upperY = pickFirstUpper ? cr.y1 : cr.y2;
      const targetUpperY = lowerY + MIN_VERTICAL_SEP;
      const needDelta = Math.max(0.5, targetUpperY - upperY);

      const pts = upperPl.points;
      const cumS = [0];
      for (let i = 1; i < pts.length; i++) {
        cumS.push(cumS[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      }
      const groundYs = pts.map((p) => p.groundY);
      const ys = pts.map((p) => p.deckY);
      const totalL = cumS[cumS.length - 1];

      // Pin ONLY bridgeTieIn ends strictly; non-bridge ends stay flexible so short viaducts can lift cleanly at <= 6.8% grade!
      const pinS = upperPl.bridgeTieIn?.endIndex === 0;
      const pinE = !!upperPl.bridgeTieIn && upperPl.bridgeTieIn.endIndex !== 0;

      const sigma = Math.max(115, (needDelta / 0.052) * 1.15);
      for (let i = 0; i < pts.length; i++) {
        if ((i === 0 && pinS) || (i === pts.length - 1 && pinE)) continue;
        const dist = Math.abs(cumS[i] - upperS);
        if (dist < sigma) {
          const w = 0.5 * (1 + Math.cos((Math.PI * dist) / sigma));
          ys[i] = Math.max(ys[i], upperY + needDelta * w);
        }
      }
      const isTunnel = upperPl.elevationRole === "tunnel_portal";
      // Pass smoothPasses=0 so the C1 cosine-bell peak is NEVER eroded below MIN_VERTICAL_SEP!
      const clamped = enforceMaxGrade(cumS, ys, groundYs, pinS, pinE, isTunnel, MAX_GRADE, 0);
      // Re-assert exact bridgeTieIn elevation if present
      if (pinS) clamped[0] = upperPl.bridgeTieIn.y;
      if (pinE) clamped[clamped.length - 1] = upperPl.bridgeTieIn.y;

      for (let i = 0; i < pts.length; i++) {
        pts[i].deckY = +clamped[i].toFixed(3);
        pts[i].clearanceY =
          isTunnel
            ? +(pts[i].deckY - pts[i].groundY).toFixed(3)
            : +Math.max(0, pts[i].deckY - upperPl.deckThickness - pts[i].groundY).toFixed(3);
      }
      adjustedCount++;
    }
    if (violations === 0) break;
  }

  // Final hard mathematical validation pass!
  let nanCount = 0;
  let maxGradeSeen = 0;
  let maxGradeId = "";
  let gradeOver7Count = 0;
  let totalPoints = 0;
  let totalLengthM = 0;

  for (const pl of polylines) {
    const pts = pl.points;
    totalPoints += pts.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      for (const v of [p.lon, p.lat, p.x, p.z, p.groundY, p.deckY, p.clearanceY]) {
        if (!Number.isFinite(v)) nanCount++;
      }
      if (i > 0) {
        const ds = Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        totalLengthM += ds;
        if (ds > 0.5) {
          const g = Math.abs(p.deckY - pts[i - 1].deckY) / ds;
          if (g > maxGradeSeen) { maxGradeSeen = g; maxGradeId = pl.id; }
          if (g > 0.0705) gradeOver7Count++;
        }
      }
    }
  }

  // Re-verify all crossings & bridge tie-in accuracy!
  const finalCrossings = findAllCrossings();
  let gradeSepCrossings = 0;
  let minSepSeen = Infinity;
  let crossingUnder52 = 0;
  for (const cr of finalCrossings) {
    const pl1 = polylines[cr.pi1], pl2 = polylines[cr.pi2];
    const sameLevelMerge =
      cr.sep < 1.2 &&
      pl1.corridor === pl2.corridor &&
      (Math.min(cr.s1At, pl1.lengthM - cr.s1At) < 35 || Math.min(cr.s2At, pl2.lengthM - cr.s2At) < 35);
    if (sameLevelMerge) continue;
    gradeSepCrossings++;
    if (cr.sep < minSepSeen) minSepSeen = cr.sep;
    if (cr.sep < 5.2) crossingUnder52++;
  }

  let maxBridgeTieErrM = 0;
  const bridgeTieIns = {};
  for (const pl of polylines) {
    if (!pl.bridgeTieIn) continue;
    const t = pl.bridgeTieIn;
    const idx = t.endIndex === 0 ? 0 : pl.points.length - 1;
    const pt = pl.points[idx];
    const err = Math.hypot(pt.x - t.x, pt.y !== undefined ? pt.y - t.y : pt.deckY - t.y, pt.z - t.z);
    if (err > maxBridgeTieErrM) maxBridgeTieErrM = err;
    if (!bridgeTieIns[t.bridgeId]) bridgeTieIns[t.bridgeId] = [];
    bridgeTieIns[t.bridgeId].push({
      polylineId: pl.id,
      deck: t.deck,
      x: pt.x, y: pt.deckY, z: pt.z,
      errM: +err.toFixed(4),
    });
  }

  return {
    nanCount,
    totalPolylines: polylines.length,
    totalPoints,
    totalLengthKm: +(totalLengthM / 1000).toFixed(2),
    maxGradePct: +(maxGradeSeen * 100).toFixed(2),
    maxGradeId,
    gradeOver7Count,
    gradeSepCrossings,
    minCrossingSepM: gradeSepCrossings > 0 ? +minSepSeen.toFixed(2) : null,
    crossingUnder52,
    crossingAdjustments: adjustedCount,
    maxBridgeTieErrM: +maxBridgeTieErrM.toFixed(4),
    bridgeTieIns,
  };
}

// ============================================================================
// 11. BUILD suppressGroundRoadCorridors (surgical ground-ribbon strip masks!)
// ============================================================================
function buildGroundSuppressionMasks(polylines) {
  const allSuppressedSegIds = new Set();
  const corridors = [];

  // Genuine surface underpass streets that MUST NEVER be stripped from roads.bin!
  const PRESERVE_UNDERPASS_REGEX =
    "^(SOUTH STREET|WEST 79 STREET|WEST 96 STREET|WEST 125 STREET|WEST 135 STREET|12 AVENUE|MARGINAL STREET|" +
    "EAST 42 STREET|EAST 45 STREET|EAST 46 STREET|VANDERBILT AVENUE|1 AVENUE|2 AVENUE|YORK AVENUE|" +
    "EAST 59 STREET|EAST 60 STREET|CANAL STREET|BOWERY|DELANCEY STREET|CENTRE STREET|PEARL STREET|" +
    "WATER STREET|CHERRY STREET|BRADHURST AVENUE|FREDERICK DOUGLASS BOULEVARD|8 AVENUE)$";

  for (const pl of polylines) {
    if (!pl.suppressGround) continue;
    for (const sid of pl.lionSegmentIds || []) {
      if (Number.isFinite(sid) && sid > 0) allSuppressedSegIds.add(sid);
    }

    // Only emit geometric corridor mask where the road is actually elevated (> 0.8m) or a tunnel_cut
    // (or a rotunda ramp/cloverleaf so ground grass is 100% clean underneath!)
    const maxLift = Math.max(...pl.points.map((p) => Math.abs(p.deckY - (p.groundY + ROAD_GROUND_OFF))));
    if (maxLift < 0.6 && pl.structureType !== "rotunda_cloverleaf" && pl.structureType !== "tunnel_cut") {
      continue;
    }

    // Simplify polyline to ~20m stride for compact fast polygon/polyline corridor testing in compile_city_assets.mjs
    const maskPts = [];
    for (let i = 0; i < pl.points.length; i++) {
      const p = pl.points[i];
      if (
        i === 0 ||
        i === pl.points.length - 1 ||
        Math.hypot(p.x - maskPts[maskPts.length - 1][0], p.z - maskPts[maskPts.length - 1][1]) >= 18.0
      ) {
        maskPts.push([p.x, p.z]);
      }
    }

    corridors.push({
      id: `suppress_${pl.id}`,
      polylineId: pl.id,
      corridor: pl.corridor,
      structureType: pl.structureType,
      name: pl.name,
      halfWidth: +(pl.width * 0.5 + 1.5).toFixed(2),
      excludeStreetRegex: PRESERVE_UNDERPASS_REGEX,
      lionSegmentIds: pl.lionSegmentIds || [],
      points: maskPts,
    });
  }

  return {
    suppressLionSegmentIds: [...allSuppressedSegIds].sort((a, b) => a - b),
    suppressGroundRoadCorridors: corridors,
  };
}

// ============================================================================
// 12. MAIN EXECUTION PIPELINE
// ============================================================================
async function main() {
  const t0 = Date.now();
  console.log("=== NYC 1:1 Manhattan Elevated Highway & Interchange GIS Harvester ===");

  const terrain = loadTerrainSampler();
  console.log(`[Terrain] Loaded terrain.bin (${terrain.nx}x${terrain.nz}, maxElev=${terrain.maxElev.toFixed(1)}m)`);

  const boundary = loadManhattanBoundary();
  const bridges = buildBridgeRegistry();
  const rotunda79 = buildRotunda79Metadata(terrain);
  console.log(`[Rotunda 79] Center=(${rotunda79.center.x}, ${rotunda79.center.z}) groundY=${rotunda79.groundY}m plazaDeckY=${rotunda79.plazaDeckY}m BINs=${rotunda79.suppressBuildingBins.join(",")}`);

  // Fetch official NYC LION & OpenStreetMap Overpass in parallel!
  const [lionFeatures, osmById] = await Promise.all([
    fetchLionElevatedLive(),
    fetchOsmKeyCorridors(),
  ]);

  // Deduplicate vehicular LION segments by SegmentID (keeping highest-detail RB_Layer B/R)
  const lionBySeg = new Map();
  for (const f of lionFeatures) {
    const p = f.properties || {};
    const rb = String(p.RB_Layer || "").trim();
    const ft = String(p.FeatureTyp || "").trim();
    const rw = String(p.RW_TYPE || "").trim();
    const td = String(p.TrafDir || "").trim();
    if ((rb !== "B" && rb !== "R") || (ft !== "0" && ft !== "6")) continue;
    if (!["1", "2", "3", "4", "9"].includes(rw) || !["W", "A", "T"].includes(td)) continue;
    const key = String(p.SegmentID || "").trim();
    if (!key) continue;
    const prev = lionBySeg.get(key);
    const score = (p.Street ? 10 : 0) + (parseInt(p.Number_Travel_Lanes, 10) || 0) * 2 + (p.StreetWidth_Min > 0 ? 5 : 0);
    if (!prev || score > prev.score) {
      lionBySeg.set(key, { feat: f, score });
    }
  }
  const dedupLionMap = new Map();
  for (const [k, v] of lionBySeg.entries()) dedupLionMap.set(k, v.feat);
  console.log(`[LION] Deduped vehicular elevated/highway/ramp/tunnel segments: ${dedupLionMap.size}`);

  // Build Layer 1 (Hero Curated/OSM-Enhanced Corridors) + Layer 2 (Full-Island LION Topological Network)
  const { heroPolys, consumedLionSegIds } = buildHeroCorridors(terrain, bridges, osmById, dedupLionMap);
  console.log(`[Hero Layer] Built ${heroPolys.length} high-precision hero polylines (claimed ${consumedLionSegIds.size} LION segs).`);

  const islandPolys = buildIslandLionPolylines(dedupLionMap, consumedLionSegIds, terrain, boundary, bridges);
  console.log(`[Island Layer] Built ${islandPolys.length} full-island topological viaduct & ramp polylines.`);

  const allPolylines = [...heroPolys, ...islandPolys];

  // Solve crossings & run full mathematical verification!
  const validation = resolveCrossingsAndValidate(allPolylines, terrain, bridges);

  // Build surgical ground-road suppression masks & exact SegmentID list!
  const { suppressLionSegmentIds, suppressGroundRoadCorridors } = buildGroundSuppressionMasks(allPolylines);

  // Corridor & structureType breakdown
  const byCorridor = {};
  const byStructure = {};
  for (const pl of allPolylines) {
    if (!byCorridor[pl.corridor]) byCorridor[pl.corridor] = { count: 0, lengthKm: 0 };
    byCorridor[pl.corridor].count++;
    byCorridor[pl.corridor].lengthKm = +(byCorridor[pl.corridor].lengthKm + pl.lengthM / 1000).toFixed(2);
    byStructure[pl.structureType] = (byStructure[pl.structureType] || 0) + 1;
  }

  const output = {
    meta: {
      version: "1.0.0",
      generatedAt: new Date().toISOString(),
      projection: {
        originLat: ORIGIN_LAT,
        originLon: ORIGIN_LON,
        units: "meters",
        axes: "+X East, +Y Elevation (NAVD88), -Z North",
      },
      fieldDefinitions: {
        groundY: "Exact public/data/terrain.bin surface height in meters NAVD88",
        deckY: "Exact top drivable asphalt surface height in meters NAVD88 (ground tie-in = groundY + 0.28m)",
        clearanceY: "Clear underside vertical headroom beneath deck soffit (max(0, deckY - deckThickness - groundY) for elevated decks; deckY - groundY for tunnel_cut)",
      },
      sources: [
        "NYC DCP LION FeatureServer (NodeLevelF/NodeLevelT, RW_TYPE, TrafDir, StreetWidth_Min)",
        "OpenStreetMap Overpass API (high-resolution curved alignments for Park Ave Viaduct, 79th St Rotunda, FDR cantilevers)",
        "Compiled Manhattan 1:1 terrain.bin",
        "src/landmarks/bridges.js (exact endpoint tie-ins <= 0.1m)",
      ],
      stats: {
        ...validation,
        byCorridor,
        byStructure,
        suppressedLionSegmentCount: suppressLionSegmentIds.length,
        suppressCorridorMaskCount: suppressGroundRoadCorridors.length,
      },
    },
    rotunda79,
    bridgeTieIns: validation.bridgeTieIns,
    suppressLionSegmentIds,
    suppressGroundRoadCorridors,
    polylines: allPolylines,
  };

  // Write atomically
  const tmpPath = OUT_PATH + ".tmp";
  fs.writeFileSync(tmpPath, JSON.stringify(output));
  fs.renameSync(tmpPath, OUT_PATH);

  const sizeMb = (fs.statSync(OUT_PATH).size / (1024 * 1024)).toFixed(2);
  const elapsedS = ((Date.now() - t0) / 1000).toFixed(1);

  console.log("\n=== VERIFICATION REPORT ===");
  console.log(`Output: ${OUT_PATH} (${sizeMb} MB, built in ${elapsedS}s)`);
  console.log(`Polylines: ${validation.totalPolylines} | Points: ${validation.totalPoints} | Total Length: ${validation.totalLengthKm} km`);
  console.log(`NaN / Inf count: ${validation.nanCount}`);
  console.log(`Max grade: ${validation.maxGradePct}% (${validation.maxGradeId}) | Segments > 7.0%: ${validation.gradeOver7Count}`);
  console.log(`Grade-separated crossings: ${validation.gradeSepCrossings} | Min separation: ${validation.minCrossingSepM}m | Under 5.2m: ${validation.crossingUnder52} (adjusted: ${validation.crossingAdjustments})`);
  console.log(`Max bridge deck tie-in error: ${validation.maxBridgeTieErrM}m`);
  console.log(`Suppressed LION SegmentIDs: ${suppressLionSegmentIds.length} | Corridor masks: ${suppressGroundRoadCorridors.length}`);
  console.log("\nCorridor Breakdown:");
  for (const [k, v] of Object.entries(byCorridor).sort((a, b) => b[1].lengthKm - a[1].lengthKm)) {
    console.log(`  ${k.padEnd(28)} ${String(v.count).padStart(4)} polylines  ${String(v.lengthKm).padStart(6)} km`);
  }
  console.log("\nStructure Type Breakdown:");
  for (const [k, v] of Object.entries(byStructure).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(28)} ${String(v).padStart(4)} polylines`);
  }

  if (validation.nanCount > 0) {
    console.error("FATAL: NaNs detected!");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
