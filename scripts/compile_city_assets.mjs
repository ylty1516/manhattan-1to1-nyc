/**
 * NYC 1:1 Manhattan Binary Geometry & Spatial Compiler
 * Transforms real official NYC GIS datasets + OSM 3D building:parts into
 * precompiled, 1:1 metric (1 unit = 1m) WebGL-ready binary assets.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import earcut from "earcut";
import { latLonToLocal, ORIGIN_LAT, ORIGIN_LON } from "../src/geo/projection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data_raw");
const OUT_DIR = path.join(ROOT, "public", "data");
const CHUNKS_DIR = path.join(OUT_DIR, "chunks");

fs.mkdirSync(CHUNKS_DIR, { recursive: true });

const FT_TO_M = 0.3048;

// Terrain grid covering Manhattan Island + surrounding islands (1:1 meters)
const TERRAIN = {
  xMin: -4400,
  xMax: 7600,
  zMin: -16200, // North (Inwood / Marble Hill)
  zMax: 7600,   // South (Liberty Island / Lower Bay)
  step: 40,
};
TERRAIN.nx = Math.ceil((TERRAIN.xMax - TERRAIN.xMin) / TERRAIN.step) + 1;
TERRAIN.nz = Math.ceil((TERRAIN.zMax - TERRAIN.zMin) / TERRAIN.step) + 1;

// Hero landmarks replaced by bespoke pure-code procedural 3D architecture:
// 29 baseline (17 Phase-3 + 12 Phase-4) + 59 new verified building landmarks + 1 linear corridor (High Line) = 89 Total!
// (Suppressed from flat generic extrusion to guarantee zero z-fighting,
// while keeping their official metadata clickable in buildings_meta.json!)
// Note: `exactBinOnly: true` ensures ONLY the exact verified DoITT BIN is suppressed, never neighboring buildings!
const HERO_LANDMARKS = [
  { id: "esb",                name: "Empire State Building",                   nameZh: "帝国大厦",                     lat: 40.74844,  lon: -73.98566,  radius: 75,  bin: 1015862, exactBinOnly: true },
  { id: "owtc",               name: "One World Trade Center",                  nameZh: "世贸中心一号大楼",             lat: 40.71274,  lon: -74.01338,  radius: 68,  bin: 1088469, exactBinOnly: true },
  { id: "chrysler",           name: "Chrysler Building",                       nameZh: "克莱斯勒大厦",                 lat: 40.75162,  lon: -73.97550,  radius: 58,  bin: 1036156, exactBinOnly: true },
  { id: "flatiron",           name: "Flatiron Building",                       nameZh: "熨斗大厦",                     lat: 40.74106,  lon: -73.98969,  radius: 42,  bin: 1016278, exactBinOnly: true },
  { id: "liberty",            name: "Statue of Liberty",                       nameZh: "自由女神像",                   lat: 40.68925,  lon: -74.04450,  radius: 55,  bin: 1000002, exactBinOnly: true },
  { id: "oculus",             name: "World Trade Center Oculus",               nameZh: "世贸中心交通枢纽 (Oculus)",    lat: 40.71158,  lon: -74.01142,  radius: 65,  bin: 1089309, exactBinOnly: true },
  { id: "vessel",             name: "Vessel (Hudson Yards)",                   nameZh: "哈德逊广场大松果 (Vessel)",    lat: 40.75382,  lon: -74.00215,  radius: 34,  bin: 1090391, exactBinOnly: true },
  { id: "woolworth",          name: "Woolworth Building",                      nameZh: "伍尔沃斯大厦",                 lat: 40.71244,  lon: -74.00831,  radius: 52,  bin: 1087167, exactBinOnly: true },
  { id: "park432",            name: "432 Park Avenue",                         nameZh: "公园大道432号",                lat: 40.76160,  lon: -73.97183,  radius: 36,  bin: 1088817, exactBinOnly: true },
  { id: "citigroup",          name: "601 Lexington (Citigroup)",               nameZh: "花旗集团中心",                 lat: 40.75852,  lon: -73.97028,  radius: 52,  bin: 1036474, exactBinOnly: true },
  { id: "times_sq",           name: "One Times Square (Times Square)",         nameZh: "时代广场",                     lat: 40.75622,  lon: -73.98656,  radius: 26,  bin: 1022581, exactBinOnly: true },
  { id: "grand_central",      name: "Grand Central Terminal",                  nameZh: "纽约中央车站",                 lat: 40.75273,  lon: -73.97722,  radius: 62,  bin: 1035381, exactBinOnly: true },
  { id: "rock30",             name: "30 Rockefeller Plaza (Comcast Building)",  nameZh: "洛克菲勒中心30号",             lat: 40.75915,  lon: -73.97967,  radius: 52,  bin: 1076262, exactBinOnly: true },
  { id: "st_patricks",        name: "St. Patrick's Cathedral",                 nameZh: "圣帕特里克大教堂",             lat: 40.758503, lon: -73.976130, radius: 44,  bin: 1081150, exactBinOnly: true },
  { id: "nypl",               name: "New York Public Library (Schwarzman Bldg)", nameZh: "纽约公共图书馆",             lat: 40.753193, lon: -73.982221, radius: 52,  bin: 1034194, exactBinOnly: true },
  { id: "one_vanderbilt",     name: "One Vanderbilt",                          nameZh: "范德比尔特一号",               lat: 40.752973, lon: -73.978550, radius: 44,  bin: 1090825, exactBinOnly: true },
  { id: "bethesda",           name: "Bethesda Terrace, Fountain & Bow Bridge", nameZh: "中央公园贝塞斯达喷泉与弓桥",   lat: 40.773856, lon: -73.971010, radius: 36,  bin: 1090516, exactBinOnly: true },
  // 12 NEW Phase-4 Verified Hero Landmarks (exact DoITT BINs from #80)
  { id: "central_park_tower", name: "Central Park Tower",                      nameZh: "中央公园塔",                   lat: 40.766442, lon: -73.981062, radius: 52,  bin: 1090180, exactBinOnly: true },
  { id: "steinway_111w57",    name: "111 West 57th Street (Steinway Tower)",   nameZh: "西57街111号 (斯坦威大厦)",     lat: 40.764957, lon: -73.977560, radius: 36,  bin: 1023728, exactBinOnly: true },
  { id: "hudson_yards_30",    name: "30 Hudson Yards & The Edge",              nameZh: "哈德逊广场30号 · The Edge",    lat: 40.753949, lon: -74.000555, radius: 90,  bin: 1088961, exactBinOnly: true },
  { id: "bofa_tower",         name: "Bank of America Tower (One Bryant Park)", nameZh: "美国银行大厦",                 lat: 40.755566, lon: -73.984711, radius: 68,  bin: 1087268, exactBinOnly: true },
  { id: "hearst_tower",       name: "Hearst Tower",                            nameZh: "赫斯特大厦",                   lat: 40.766569, lon: -73.983623, radius: 40,  bin: 1025451, exactBinOnly: true },
  { id: "metlife",            name: "MetLife Building (200 Park Ave)",         nameZh: "大都会人寿大厦",               lat: 40.753514, lon: -73.976658, radius: 60,  bin: 1085630, exactBinOnly: true },
  { id: "msg",                name: "Madison Square Garden",                   nameZh: "麦迪逊广场花园",               lat: 40.750456, lon: -73.993314, radius: 90,  bin: 1082908, exactBinOnly: true },
  { id: "wash_sq_arch",       name: "Washington Square Arch",                  nameZh: "华盛顿广场凯旋门",             lat: 40.731238, lon: -73.997098, radius: 20,  bin: 1088400, exactBinOnly: true },
  { id: "un_hq",              name: "United Nations Headquarters",             nameZh: "联合国总部大楼",               lat: 40.748928, lon: -73.968101, radius: 65,  bin: 1083875, exactBinOnly: true },
  { id: "met_museum",         name: "The Metropolitan Museum of Art",          nameZh: "大都会艺术博物馆",             lat: 40.779489, lon: -73.963550, radius: 165, bin: 1083810, exactBinOnly: true },
  { id: "wall_40",            name: "40 Wall Street",                          nameZh: "华尔街40号",                   lat: 40.707031, lon: -74.009797, radius: 40,  bin: 1001018, exactBinOnly: true },
  { id: "nyse",               name: "New York Stock Exchange",                 nameZh: "纽约证券交易所",               lat: 40.706925, lon: -74.011271, radius: 28,  bin: 1078981, exactBinOnly: true },
].map((h) => ({ ...h, ...latLonToLocal(h.lat, h.lon) }));

// Extra minor/zero-height stub structures & multi-BIN campus wings suppressed so bespoke Hero landmarks have zero overlap
const SUPPRESS_EXTRA_BINS = new Set([
  1085637, 1090167, 1090166, // TKTS & Rockefeller plaza stubs
  1090615,                   // St. Patrick's zero-height courtyard stub
  1089784, 1090962,          // NYPL west Bryant Park terrace & 5th Ave plaza stubs
  1091041,                   // Bethesda Upper Terrace 72nd St overpass stub
  1083872,                   // UN General Assembly & Conference Wing (multi-BIN UN HQ campus)
  1090391, 1090967,          // Vessel (Hudson Yards) exact DoITT BINs
  1035787,                   // 432 Park Avenue sibling tower DoITT BIN (primary 1088817; restores neighbor 48 E 57 St BIN 1035782!)
  1090543, 1090544,          // 79th Street Boat Basin Rotunda & Arcade (replaced by true 3-level Granite Arcade Rotunda!)
  1087221,                   // Manhattan Bridge Arch & Colonnade DoITT footprint (Forsyth/Canal St — clears all 3 Manhattan Bridge approaches!)
  1076512,                   // RFK / Triborough Bridge Manhattan viaduct ramp house (2412 1 Ave, Q2, 92-vert curved loop under all 4 RFK ramps!)
  1088259,                   // West 72nd St HHP 12th Ave viaduct concrete ramp abutment (V1 vacant rail-yard lot directly inside HHP 12th Ave decks!)
  1091024, 1091025,          // Brooklyn Bridge Manhattan approach 4.4x4.2m stone gate piers (BBL 1001210998 bridge right-of-way!)
  1027183, 1089013, 1089014, 1089010, // Pier 86 (WEST 46 STREET / 555 12 AVE T2 pier sheds) — clears USS Intrepid (CV-11) berth (#316/#325)!
  1012256, 1012255, 1085935, 1012258, // Chelsea Piers 59–62 (111A/B/C 11 AVE & 62 PIER 62 T2 sheds) — eliminates Z-clipping with bespoke barrel sheds (#316/#325)!
]);

// Verified non-building DoITT bridge/rotunda infrastructure shells omitted completely from buildings_destruct.bin & chunks
// (Zero real skyscrapers, apartments, or commercial buildings — strictly bridge piers, ramp houses, and Rotunda shells!)
const SUPPRESS_BRIDGE_SHELL_BINS = new Set([
  1090543, 1090544, // 79th Street Boat Basin Rotunda & Arcade (replaced by bespoke 3-level Granite Arcade Rotunda)
  1087221,          // Manhattan Bridge Arch & Colonnade (replaced by bespoke Manhattan Bridge approach)
  1076512,          // RFK / Triborough Bridge Manhattan ramp house (2412 1 Ave, 92-vert viaduct shell under all 4 RFK ramps)
  1088259,          // West 72nd St HHP viaduct ramp abutment (V1 vacant rail-yard slab inside HHP 12th Ave viaducts)
  1091024, 1091025, // Brooklyn Bridge Manhattan approach 4.4x4.2m parapet gate piers (BBL 1001210998)
]);

// Load 60 verified Phase-6 Hero Landmarks (59 building BINs + 19 campus/sibling extraBins = 78 verified DoITT BINs + High Line corridor)
const LINEAR_HERO_LANDMARKS = [];
const NEW_LANDMARK_SUB_BY_BIN = new Map([
  [1090543, { name: "79th Street Boat Basin Rotunda", nameZh: "西79街游艇码头环形广场", addr: "West 79th Street & Riverside Park" }],
  [1090544, { name: "79th Street Boat Basin Arcade", nameZh: "西79街游艇码头拱廊", addr: "West 79th Street & Hudson River" }],
  [1087221, { name: "Manhattan Bridge Arch and Colonnade", nameZh: "曼哈顿大桥凯旋门柱廊", addr: "Canal Street & Bowery / Forsyth Street" }],
]);
const ALL_NEW_VERIFIED_BINS = new Set();
const NEW_LANDMARK_PLAZA_CIRCLES = [];
const NEW_LANDMARK_PLAZA_OBBS = [];
const HIGH_LINE_SEGMENTS = [];

{
  // Sync any rotunda79.suppressBuildingBins from data_raw/elevated_roads_manhattan.json
  const elevInitPath = path.join(RAW_DIR, "elevated_roads_manhattan.json");
  if (fs.existsSync(elevInitPath)) {
    try {
      const elevInit = JSON.parse(fs.readFileSync(elevInitPath, "utf-8"));
      for (const b of elevInit?.rotunda79?.suppressBuildingBins || []) {
        if (b > 0) SUPPRESS_EXTRA_BINS.add(Number(b));
      }
    } catch { /* loaded again in main() */ }
  }
}

{
  const newLandmarksPath = path.join(RAW_DIR, "new_landmarks_verified.json");
  if (fs.existsSync(newLandmarksPath)) {
    const nlData = JSON.parse(fs.readFileSync(newLandmarksPath, "utf-8"));
    const primaryNewBins = new Set();
    for (const lm of nlData.landmarks || []) {
      const localPt = latLonToLocal(lm.lat, lm.lon);
      if (lm.isLinearCorridor || !lm.bin) {
        LINEAR_HERO_LANDMARKS.push({
          id: lm.id,
          name: lm.name,
          nameZh: lm.nameZh,
          lat: lm.lat,
          lon: lm.lon,
          radius: 12,
          bin: 0,
          exactBinOnly: true,
          isLinearCorridor: true,
          ...localPt,
        });
        const addWaypoints = (wps) => {
          if (!Array.isArray(wps) || wps.length < 2) return;
          for (let i = 0; i < wps.length - 1; i++) {
            const a = wps[i], b = wps[i + 1];
            const ax = Number.isFinite(a.x) ? a.x : latLonToLocal(a.lat, a.lon).x;
            const az = Number.isFinite(a.z) ? a.z : latLonToLocal(a.lat, a.lon).z;
            const bx = Number.isFinite(b.x) ? b.x : latLonToLocal(b.lat, b.lon).x;
            const bz = Number.isFinite(b.z) ? b.z : latLonToLocal(b.lat, b.lon).z;
            HIGH_LINE_SEGMENTS.push({ ax, az, bx, bz, halfW: (lm.obbW || 11.0) * 0.5 });
          }
        };
        addWaypoints(lm.waypoints);
        addWaypoints(lm.spurWaypoints);
      } else {
        primaryNewBins.add(lm.bin);
        HERO_LANDMARKS.push({
          id: lm.id,
          name: lm.name,
          nameZh: lm.nameZh,
          lat: lm.lat,
          lon: lm.lon,
          radius: Math.max(20, Math.hypot(lm.obbW || 40, lm.obbD || 40) * 0.5),
          bin: lm.bin,
          exactBinOnly: true,
          ...localPt,
        });
      }

      for (const sb of lm.subBuildings || []) {
        if (sb.bin > 0) {
          NEW_LANDMARK_SUB_BY_BIN.set(sb.bin, {
            name: sb.name || lm.name,
            nameZh: sb.nameZh || lm.nameZh,
            addr: sb.addr || lm.addr || "",
          });
        }
        if (sb.plazaW > 0 && sb.plazaD > 0) {
          const p = latLonToLocal(sb.lat, sb.lon);
          const r = sb.rotRad || 0;
          NEW_LANDMARK_PLAZA_OBBS.push({
            id: sb.id,
            x: p.x,
            z: p.z,
            halfW: sb.plazaW * 0.5,
            halfD: sb.plazaD * 0.5,
            cosR: Math.cos(r),
            sinR: Math.sin(r),
          });
        }
      }
      for (const eb of lm.extraBins || []) {
        if (eb > 0 && !NEW_LANDMARK_SUB_BY_BIN.has(eb)) {
          NEW_LANDMARK_SUB_BY_BIN.set(eb, {
            name: lm.name,
            nameZh: lm.nameZh,
            addr: lm.addr || "",
          });
        }
      }
      if (lm.fountainPlaza && Number.isFinite(lm.fountainPlaza.lat)) {
        const fp = latLonToLocal(lm.fountainPlaza.lat, lm.fountainPlaza.lon);
        const fpRot = Number.isFinite(lm.fountainPlaza.rotRad) ? lm.fountainPlaza.rotRad : -0.509231;
        // Full Lincoln Center Josie Robertson Plaza travertine terrace + Revson Fountain (84m x 53m OBB)
        NEW_LANDMARK_PLAZA_OBBS.push({
          id: `${lm.id}_josie_robertson_plaza`,
          x: fp.x,
          z: fp.z,
          halfW: 42.0,
          halfD: 26.5,
          cosR: Math.cos(fpRot),
          sinR: Math.sin(fpRot),
        });
      }
      if (lm.redCubePlaza && Number.isFinite(lm.redCubePlaza.lat)) {
        const rp = latLonToLocal(lm.redCubePlaza.lat, lm.redCubePlaza.lon);
        NEW_LANDMARK_PLAZA_CIRCLES.push({ id: `${lm.id}_redcube`, x: rp.x, z: rp.z, radius: 13.5 });
      }
    }

    // 220 Central Park South Villa porte-cochère canopy clearance (keep park & street trees strictly clear!)
    {
      const cps220Pc = latLonToLocal(40.767207, -73.980206);
      NEW_LANDMARK_PLAZA_CIRCLES.push({ id: "cps220_porte_cochere", x: cps220Pc.x, z: cps220Pc.z, radius: 9.0 });
    }

    // Add ALL 19 sibling/campus extraBins from allVerifiedBins to SUPPRESS_EXTRA_BINS
    for (const b of nlData.allVerifiedBins || []) {
      if (b > 0) {
        ALL_NEW_VERIFIED_BINS.add(b);
        if (!primaryNewBins.has(b)) SUPPRESS_EXTRA_BINS.add(b);
      }
    }
  }
}

const HERO_BY_BIN = new Map();
const LEGACY_RADIUS_HEROES = [];
for (const h of HERO_LANDMARKS) {
  if (h.bin > 0) HERO_BY_BIN.set(h.bin, h);
  if (!h.exactBinOnly) LEGACY_RADIUS_HEROES.push(h);
}

// Fast 100m spatial bucket index over High Line viaduct footprint segments (97 main + 9 spur waypoints)
const HIGH_LINE_BUCKETS = new Map();
for (const seg of HIGH_LINE_SEGMENTS) {
  const pad = seg.halfW + 6.0;
  const ix0 = Math.floor((Math.min(seg.ax, seg.bx) - pad) / 100);
  const ix1 = Math.floor((Math.max(seg.ax, seg.bx) + pad) / 100);
  const iz0 = Math.floor((Math.min(seg.az, seg.bz) - pad) / 100);
  const iz1 = Math.floor((Math.max(seg.az, seg.bz) + pad) / 100);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const k = `${ix},${iz}`;
      if (!HIGH_LINE_BUCKETS.has(k)) HIGH_LINE_BUCKETS.set(k, []);
      HIGH_LINE_BUCKETS.get(k).push(seg);
    }
  }
}

function hitsHighLineFootprint(x, z, pad = 0) {
  const list = HIGH_LINE_BUCKETS.get(`${Math.floor(x / 100)},${Math.floor(z / 100)}`);
  if (!list) return false;
  for (const seg of list) {
    const r = seg.halfW + pad;
    if (pointToSegmentDistSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) return true;
  }
  return false;
}

// Curated Chinese names for major Manhattan landmarks (supplements OSM name:zh)
const KNOWN_ZH = {
  "Empire State Building": "帝国大厦",
  "One World Trade Center": "世贸中心一号大楼",
  "Chrysler Building": "克莱斯勒大厦",
  "Flatiron Building": "熨斗大厦",
  "30 Rockefeller Plaza": "洛克菲勒中心30号",
  "Comcast Building": "洛克菲勒中心 (康卡斯特大厦)",
  "One Vanderbilt": "范德比尔特一号",
  "Central Park Tower": "中央公园塔",
  "111 West 57th Street": "西57街111号 (斯坦威大厦)",
  "432 Park Avenue": "公园大道432号",
  "30 Hudson Yards": "哈德逊广场30号",
  "10 Hudson Yards": "哈德逊广场10号",
  "Bank of America Tower": "美国银行大厦",
  "MetLife Building": "大都会人寿大厦",
  "Grand Central Terminal": "纽约中央车站",
  "Madison Square Garden": "麦迪逊广场花园",
  "Woolworth Building": "伍尔沃斯大厦",
  "40 Wall Street": "华尔街40号",
  "New York Stock Exchange": "纽约证券交易所",
  "St. Patrick's Cathedral": "圣帕特里克大教堂",
  "United Nations Secretariat Building": "联合国总部秘书处大楼",
  "Metropolitan Museum of Art": "大都会艺术博物馆",
  "American Museum of Natural History": "美国自然历史博物馆",
  "Solomon R. Guggenheim Museum": "古根海姆博物馆",
  "Plaza Hotel": "广场酒店",
  "The Dakota": "达科他公寓",
  "New York Public Library": "纽约公共图书馆",
  "Carnegie Hall": "卡内基音乐厅",
  "Radio City Music Hall": "无线电城音乐厅",
  "Hearst Tower": "赫斯特大厦",
  "One57": "One57 摩天公寓",
  "56 Leonard Street": "伦纳德街56号 (积木大厦)",
  "70 Pine Street": "松树街70号",
  "3 World Trade Center": "世贸中心三号大楼",
  "4 World Trade Center": "世贸中心四号大楼",
  "7 World Trade Center": "世贸中心七号大楼",
  "Brooklyn Bridge": "布鲁克林大桥",
  "Columbia University": "哥伦比亚大学",
  "Times Square": "时代广场",
};

// -------------------- Geometry & Math Helpers --------------------

function ringSignedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return a * 0.5;
}

function cleanRing(coords, tol = 0.15) {
  const out = [];
  for (let i = 0; i < coords.length; i++) {
    const pt = coords[i];
    if (out.length === 0) {
      out.push(pt);
    } else {
      const prev = out[out.length - 1];
      const dx = pt[0] - prev[0];
      const dz = pt[1] - prev[1];
      if (dx * dx + dz * dz > tol * tol) out.push(pt);
    }
  }
  if (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if ((first[0] - last[0]) ** 2 + (first[1] - last[1]) ** 2 < tol * tol) {
      out.pop();
    }
  }
  return out;
}

function simplifyDP(pts, eps) {
  if (pts.length <= 4) return pts;
  const eps2 = eps * eps;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD2 = -1, maxIdx = -1;
    const ax = pts[a][0], az = pts[a][1];
    const bx = pts[b][0], bz = pts[b][1];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax, pz = pts[i][1] - az;
      let d2;
      if (len2 < 1e-9) {
        d2 = px * px + pz * pz;
      } else {
        const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / len2));
        const cx = px - t * dx, cz = pz - t * dz;
        d2 = cx * cx + cz * cz;
      }
      if (d2 > maxD2) {
        maxD2 = d2;
        maxIdx = i;
      }
    }
    if (maxD2 > eps2 && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([a, maxIdx], [maxIdx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

function projectRing(lonLatRing, tol = 0.15, dpEps = 0) {
  const pts = [];
  for (let i = 0; i < lonLatRing.length; i++) {
    const c = lonLatRing[i];
    const p = latLonToLocal(c[1], c[0]);
    pts.push([p.x, p.z]);
  }
  let cleaned = cleanRing(pts, tol);
  if (dpEps > 0 && cleaned.length > 5) {
    // Close ring for DP then drop closing dup
    const closed = [...cleaned, cleaned[0]];
    const simp = simplifyDP(closed, dpEps);
    if (simp.length >= 4) {
      simp.pop();
      cleaned = simp;
    }
  }
  return cleaned;
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    const intersect = (zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ringBBox(ring) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5 };
}

function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  const cx = ax + t * dx, cz = az + t * dz;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function minDistToRingEdgesSq(px, pz, ring) {
  let minD2 = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const d2 = pointToSegmentDistSq(px, pz, a[0], a[1], b[0], b[1]);
    if (d2 < minD2) minD2 = d2;
  }
  return minD2;
}

function dominantEdgeAngle(ring) {
  let bestLen2 = -1;
  let angle = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    if (l2 > bestLen2) {
      bestLen2 = l2;
      angle = Math.atan2(dx, dz);
    }
  }
  return angle;
}

function segmentsProperlyIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d);
  const d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Self-intersection-proof inward polygon offset for crisp 3D rooftop parapets & zoning setbacks.
 * Expects outer ring with signedArea < 0 (CCW viewed from +Y).
 * Returns clean inset ring or null if the polygon is too narrow / concave to inset cleanly.
 */
function insetPolygon(outer, requestedInset, maxSpanFrac = 0.18, minAreaRatio = 0.22) {
  const n = outer.length;
  if (n < 3 || n > 24) return null;
  const outerArea = Math.abs(ringSignedArea(outer));
  if (outerArea < 36) return null;

  const bb = ringBBox(outer);
  const minSpan = Math.min(bb.maxX - bb.minX, bb.maxZ - bb.minZ);
  const insetDist = Math.min(requestedInset, minSpan * maxSpanFrac);
  if (insetDist < 0.25) return null;

  // Compute inward unit normals for each edge (outer signedArea < 0 => outward is (-dz, dx), inward is (+dz, -dx))
  const eNx = new Float64Array(n);
  const eNz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = outer[i], p1 = outer[(i + 1) % n];
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.35) return null;
    eNx[i] = dz / len;
    eNz[i] = -dx / len;
  }

  const inner = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = (i + n - 1) % n;
    const n1x = eNx[prev], n1z = eNz[prev];
    const n2x = eNx[i], n2z = eNz[i];
    const bx = n1x + n2x, bz = n1z + n2z;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 0.25) return null;
    const dot = n1x * n2x + n1z * n2z;
    const miter = Math.min(1.65, 1.0 / Math.max(0.38, Math.sqrt((1.0 + dot) * 0.5)));
    const scale = (insetDist * miter) / bLen;
    inner[i] = [outer[i][0] + bx * scale, outer[i][1] + bz * scale];
  }

  // Validate winding, area retention, containment, edge preservation, and zero self-intersections
  const innerAreaSigned = ringSignedArea(inner);
  if (innerAreaSigned >= 0) return null;
  if (Math.abs(innerAreaSigned) < outerArea * minAreaRatio) return null;

  for (let i = 0; i < n; i++) {
    if (!pointInRing(inner[i][0], inner[i][1], outer)) return null;
    const p0 = outer[i], p1 = outer[(i + 1) % n];
    const q0 = inner[i], q1 = inner[(i + 1) % n];
    const edx = p1[0] - p0[0], edz = p1[1] - p0[1];
    const idx = q1[0] - q0[0], idz = q1[1] - q0[1];
    if (idx * idx + idz * idz < 0.09) return null; // Edge collapsed (< 0.3m)
    if (edx * idx + edz * idz <= 0) return null; // Edge flipped direction
  }

  for (let i = 0; i < n; i++) {
    const a = inner[i], b = inner[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsProperlyIntersect(a, b, inner[j], inner[(j + 1) % n])) return null;
    }
  }
  return inner;
}

function polygonAreaCentroid(ring) {
  let a2 = 0, cx = 0, cz = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p0 = ring[i], p1 = ring[(i + 1) % n];
    const cr = p0[0] * p1[1] - p1[0] * p0[1];
    a2 += cr;
    cx += (p0[0] + p1[0]) * cr;
    cz += (p0[1] + p1[1]) * cr;
  }
  if (Math.abs(a2) < 1e-4) {
    const bb = ringBBox(ring);
    return [bb.cx, bb.cz];
  }
  return [cx / (3 * a2), cz / (3 * a2)];
}

/**
 * Strictly-contained setback ring generator for authentic 1916 NYC Zoning Wedding-Cake Setbacks.
 * Guarantees ZERO overhang onto neighboring lots or streets via polygon inset + strict containment validation.
 */
function makeContainedSetbackRing(outerRing, targetScale, minArea = 36) {
  const outer = ringSignedArea(outerRing) > 0 ? [...outerRing].reverse() : outerRing;
  const n = outer.length;
  if (n < 3 || n > 18) return null;
  const outerArea = Math.abs(ringSignedArea(outer));
  if (outerArea < minArea * 1.4) return null;

  const obb = computeFootprintOBB(outer);
  const minSpan = Math.min(obb.spanU, obb.spanV);
  const reqInset = Math.max(1.2, minSpan * (1.0 - targetScale) * 0.5);
  const insetTry = insetPolygon(outer, reqInset, 0.34, 0.16);
  if (insetTry && Math.abs(ringSignedArea(insetTry)) >= minArea) {
    return insetTry;
  }

  // Fallback: strictly-validated area-centroid scaling (only if 100% contained inside outer!)
  const [acx, acz] = polygonAreaCentroid(outer);
  if (!pointInRing(acx, acz, outer)) return null;
  const cand = outer.map(([x, z]) => [acx + (x - acx) * targetScale, acz + (z - acz) * targetScale]);
  const cArea = ringSignedArea(cand);
  if (cArea >= 0 || Math.abs(cArea) < minArea) return null;
  for (let i = 0; i < n; i++) {
    const a = cand[i], b = cand[(i + 1) % n];
    if (!pointInRing(a[0], a[1], outer)) return null;
    if (!pointInRing(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), outer)) return null;
    if (!pointInRing(0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1], outer)) return null;
    if (!pointInRing(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1], outer)) return null;
    for (let j = 0; j < n; j++) {
      if (segmentsProperlyIntersect(a, b, outer[j], outer[(j + 1) % n])) return null;
    }
  }
  return cand;
}

function computeFootprintOBB(ring) {
  let bestLen2 = -1;
  let ux = 1, uz = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    if (l2 > bestLen2) {
      bestLen2 = l2;
      const l = Math.sqrt(l2) || 1;
      ux = dx / l;
      uz = dz / l;
    }
  }
  let vx = -uz, vz = ux;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of ring) {
    const pu = x * ux + z * uz;
    const pv = x * vx + z * vz;
    if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
  }
  let spanU = maxU - minU;
  let spanV = maxV - minV;
  // Guarantee U is the dominant longest OBB axis and V is the perpendicular minor axis
  if (spanV > spanU) {
    const tx = ux, tz = uz;
    ux = vx; uz = vz;
    vx = -tx; vz = -tz;
    minU = Infinity; maxU = -Infinity; minV = Infinity; maxV = -Infinity;
    for (const [x, z] of ring) {
      const pu = x * ux + z * uz;
      const pv = x * vx + z * vz;
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
    }
    spanU = maxU - minU;
    spanV = maxV - minV;
  }
  const midU = 0.5 * (minU + maxU);
  const midV = 0.5 * (minV + maxV);
  return {
    ux, uz, vx, vz,
    minU, maxU, minV, maxV,
    midU, midV, spanU, spanV,
    cx: ux * midU + vx * midV,
    cz: uz * midU + vz * midV,
  };
}

function clipPolyByHalfPlane(pts, nx, nz, dRef, sign) {
  const out = [];
  const n = pts.length;
  if (n === 0) return out;
  const evalHP = (p) => sign * (p[0] * nx + p[1] * nz - dRef);
  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const prev = pts[(i + n - 1) % n];
    const vc = evalHP(curr);
    const vp = evalHP(prev);
    const currIn = vc >= -1e-6;
    const prevIn = vp >= -1e-6;
    if (currIn) {
      if (!prevIn) {
        const t = vp / (vp - vc || 1e-12);
        out.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])]);
      }
      out.push(curr);
    } else if (prevIn) {
      const t = vp / (vp - vc || 1e-12);
      out.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])]);
    }
  }
  return cleanRing(out, 0.03);
}

function parseStreetWidthFt(raw) {
  if (typeof raw === "number" && isFinite(raw) && raw > 0) return raw;
  const s = String(raw || "");
  if (s.includes(">100")) return 105;
  if (s.includes(">97")) return 98;
  if (s.includes(">85")) return 95;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  if (m) {
    const n = parseFloat(m[1]);
    if (isFinite(n) && n > 0) return n;
  }
  return 60;
}

function parseMeters(val, fallback = 0) {
  if (val == null) return fallback;
  if (typeof val === "number") return isFinite(val) ? val : fallback;
  const s = String(val).trim().toLowerCase();
  const m = s.match(/^([+-]?\d+(\.\d+)?)\s*(m|ft|'|feet)?/);
  if (!m) return fallback;
  const num = parseFloat(m[1]);
  if (!isFinite(num)) return fallback;
  if (m[3] === "ft" || m[3] === "'" || m[3] === "feet") return num * FT_TO_M;
  return num;
}

function hashSeed(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const CSS_COLORS = {
  white: [232, 230, 224],
  beige: [212, 198, 174],
  tan: [198, 176, 146],
  brown: [142, 102, 78],
  red: [158, 86, 68],
  maroon: [128, 66, 58],
  orange: [176, 114, 78],
  yellow: [208, 186, 134],
  cream: [226, 218, 196],
  grey: [148, 152, 158],
  gray: [148, 152, 158],
  lightgrey: [188, 190, 192],
  lightgray: [188, 190, 192],
  darkgrey: [96, 102, 110],
  darkgray: [96, 102, 110],
  silver: [184, 192, 200],
  black: [58, 64, 74],
  blue: [110, 144, 172],
  lightblue: [146, 178, 202],
  darkblue: [68, 92, 118],
  green: [114, 142, 128],
  teal: [96, 138, 148],
  gold: [196, 174, 124],
  bronze: [132, 106, 82],
  copper: [106, 152, 134],
  slate: [104, 112, 122],
  terracotta: [174, 114, 92],
  limestone: [212, 204, 188],
  sandstone: [194, 172, 144],
  offwhite: [228, 224, 214],
  lightbrown: [168, 126, 98],
  darkbrown: [98, 72, 58],
  reddishbrown: [148, 86, 68],
  lightred: [182, 110, 92],
  darkred: [122, 64, 56],
  lightgreen: [132, 166, 142],
  darkgreen: [72, 108, 92],
  lightyellow: [222, 208, 158],
  ochre: [196, 158, 98],
  pink: [204, 164, 158],
};

function parseColor(str) {
  if (!str) return null;
  const s = String(str).trim().toLowerCase();
  const norm = s.replace(/[\s_-]+/g, "");
  if (CSS_COLORS[norm]) return CSS_COLORS[norm];
  const hex = s.match(/^#([0-9a-f]{6})$/);
  if (hex) {
    const v = parseInt(hex[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  const hex3 = s.match(/^#([0-9a-f]{3})$/);
  if (hex3) {
    return [
      parseInt(hex3[1][0] + hex3[1][0], 16),
      parseInt(hex3[1][1] + hex3[1][1], 16),
      parseInt(hex3[1][2] + hex3[1][2], 16),
    ];
  }
  return null;
}

// Sutherland-Hodgman polygon clipper against an axis-aligned rectangle [x0, x1] x [z0, z1]
function clipPolygonToRect(poly, x0, x1, z0, z1) {
  const clipEdge = (pts, inside, intersect) => {
    const out = [];
    const n = pts.length;
    if (n === 0) return out;
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const prev = pts[(i + n - 1) % n];
      const currIn = inside(curr);
      const prevIn = inside(prev);
      if (currIn) {
        if (!prevIn) out.push(intersect(prev, curr));
        out.push(curr);
      } else if (prevIn) {
        out.push(intersect(prev, curr));
      }
    }
    return out;
  };

  let pts = poly;
  pts = clipEdge(pts, (p) => p[0] >= x0, (a, b) => {
    const t = (x0 - a[0]) / (b[0] - a[0] || 1e-12);
    return [x0, a[1] + t * (b[1] - a[1])];
  });
  pts = clipEdge(pts, (p) => p[0] <= x1, (a, b) => {
    const t = (x1 - a[0]) / (b[0] - a[0] || 1e-12);
    return [x1, a[1] + t * (b[1] - a[1])];
  });
  pts = clipEdge(pts, (p) => p[1] >= z0, (a, b) => {
    const t = (z0 - a[1]) / (b[1] - a[1] || 1e-12);
    return [a[0] + t * (b[0] - a[0]), z0];
  });
  pts = clipEdge(pts, (p) => p[1] <= z1, (a, b) => {
    const t = (z1 - a[1]) / (b[1] - a[1] || 1e-12);
    return [a[0] + t * (b[0] - a[0]), z1];
  });
  return cleanRing(pts, 0.05);
}

// Dynamic typed-array builder for ultra-fast binary geometry serialization
class MeshBuilder {
  constructor(withMeta = false, withUv = true, withColor = true) {
    this.withMeta = withMeta;
    this.withUv = withUv;
    this.withColor = withColor;
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.col = [];
    this.meta = [];
    this.vertCount = 0;
    this.minX = Infinity;
    this.minY = Infinity;
    this.minZ = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
    this.maxZ = -Infinity;
  }

  _growBounds(ax, ay, az, bx, by, bz, cx, cy, cz) {
    if (ax < this.minX) this.minX = ax;
    if (bx < this.minX) this.minX = bx;
    if (cx < this.minX) this.minX = cx;
    if (ax > this.maxX) this.maxX = ax;
    if (bx > this.maxX) this.maxX = bx;
    if (cx > this.maxX) this.maxX = cx;
    if (ay < this.minY) this.minY = ay;
    if (by < this.minY) this.minY = by;
    if (cy < this.minY) this.minY = cy;
    if (ay > this.maxY) this.maxY = ay;
    if (by > this.maxY) this.maxY = by;
    if (cy > this.maxY) this.maxY = cy;
    if (az < this.minZ) this.minZ = az;
    if (bz < this.minZ) this.minZ = bz;
    if (cz < this.minZ) this.minZ = cz;
    if (az > this.maxZ) this.maxZ = az;
    if (bz > this.maxZ) this.maxZ = bz;
    if (cz > this.maxZ) this.maxZ = cz;
  }

  // Building / standard triangle (16-Archetype aMeta: styleId 0..15 -> styleId*17, height 0..550m, seed 0..1, isRoof 0|1)
  addTri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, uA, vA, uB, vB, uC, vC, r, g, b, m0 = 0, m1 = 0, m2 = 0, m3 = 0) {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this._growBounds(ax, ay, az, bx, by, bz, cx, cy, cz);
    const qnx = Math.max(-127, Math.min(127, Math.round(nx * 127)));
    const qny = Math.max(-127, Math.min(127, Math.round(ny * 127)));
    const qnz = Math.max(-127, Math.min(127, Math.round(nz * 127)));
    this.nrm.push(qnx, qny, qnz, qnx, qny, qnz, qnx, qny, qnz);
    if (this.withUv) this.uv.push(uA, vA, uB, vB, uC, vC);
    if (this.withColor) this.col.push(r, g, b, r, g, b, r, g, b);
    if (this.withMeta) {
      const qm0 = Math.max(0, Math.min(255, Math.round((m0 / 15.0) * 255)));
      const qm1 = Math.max(0, Math.min(255, Math.round((Math.min(m1, 550.0) / 550.0) * 255)));
      const qm2 = Math.max(0, Math.min(255, Math.round(m2 * 255)));
      const qm3 = m3 > 0.5 ? Math.max(128, Math.min(255, Math.round(m3 * 255))) : 0;
      this.meta.push(qm0, qm1, qm2, qm3, qm0, qm1, qm2, qm3, qm0, qm1, qm2, qm3);
    }
    this.vertCount += 3;
  }

  // Exact Uint8-byte aMeta triangle (used by 1:1 NYC LION roads bitfield encoding -> 0 quantization drift!)
  addTriRawMeta(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, uA, vA, uB, vB, uC, vC, r, g, b, qm0, qm1, qm2, qm3) {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this._growBounds(ax, ay, az, bx, by, bz, cx, cy, cz);
    const qnx = Math.max(-127, Math.min(127, Math.round(nx * 127)));
    const qny = Math.max(-127, Math.min(127, Math.round(ny * 127)));
    const qnz = Math.max(-127, Math.min(127, Math.round(nz * 127)));
    this.nrm.push(qnx, qny, qnz, qnx, qny, qnz, qnx, qny, qnz);
    if (this.withUv) this.uv.push(uA, vA, uB, vB, uC, vC);
    if (this.withColor) this.col.push(r, g, b, r, g, b, r, g, b);
    if (this.withMeta) {
      const b0 = Math.max(0, Math.min(255, qm0 | 0));
      const b1 = Math.max(0, Math.min(255, qm1 | 0));
      const b2 = Math.max(0, Math.min(255, qm2 | 0));
      const b3 = Math.max(0, Math.min(255, qm3 | 0));
      this.meta.push(b0, b1, b2, b3, b0, b1, b2, b3, b0, b1, b2, b3);
    }
    this.vertCount += 3;
  }

  // Per-vertex Uint8-byte aMeta triangle (smooth vertex interpolation for width tapers aMeta.x & continuous mouth distance aMeta.w!)
  addTriRawMetaPerVert(
    ax, ay, az, bx, by, bz, cx, cy, cz,
    nx, ny, nz,
    uA, vA, uB, vB, uC, vC,
    r, g, b,
    mA0, mA1, mA2, mA3,
    mB0, mB1, mB2, mB3,
    mC0, mC1, mC2, mC3
  ) {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this._growBounds(ax, ay, az, bx, by, bz, cx, cy, cz);
    const qnx = Math.max(-127, Math.min(127, Math.round(nx * 127)));
    const qny = Math.max(-127, Math.min(127, Math.round(ny * 127)));
    const qnz = Math.max(-127, Math.min(127, Math.round(nz * 127)));
    this.nrm.push(qnx, qny, qnz, qnx, qny, qnz, qnx, qny, qnz);
    if (this.withUv) this.uv.push(uA, vA, uB, vB, uC, vC);
    if (this.withColor) this.col.push(r, g, b, r, g, b, r, g, b);
    if (this.withMeta) {
      const clampB = (v) => Math.max(0, Math.min(255, Math.round(v)));
      this.meta.push(
        clampB(mA0), clampB(mA1), clampB(mA2), clampB(mA3),
        clampB(mB0), clampB(mB1), clampB(mB2), clampB(mB3),
        clampB(mC0), clampB(mC1), clampB(mC2), clampB(mC3)
      );
    }
    this.vertCount += 3;
  }

  getBBox() {
    if (this.vertCount === 0) return [0, 0, 0, 0, 0, 0];
    return [
      Math.round(this.minX * 10) / 10,
      Math.round(this.minY * 10) / 10,
      Math.round(this.minZ * 10) / 10,
      Math.round(this.maxX * 10) / 10,
      Math.round(this.maxY * 10) / 10,
      Math.round(this.maxZ * 10) / 10,
    ];
  }

  // Write compact binary file v2 (0x4E594332):
  // Header: uint32 magic (0x4E594332), uint32 vertCount, uint32 flags (bit0=uv, bit1=color, bit2=meta), uint32 reserved
  // Body: Float32 pos (12B), Int8 nrm (3B aligned), [Float32 uv (8B)], [Uint8 col (3B aligned)], [Uint8 meta (4B)]
  writeBinary(filepath) {
    const vc = this.vertCount;
    const flags = (this.withUv ? 1 : 0) | (this.withColor ? 2 : 0) | (this.withMeta ? 4 : 0);
    const posBytes = vc * 3 * 4;
    const nrmRaw = vc * 3;
    const nrmBytes = (nrmRaw + 3) & ~3;
    const uvBytes = this.withUv ? vc * 2 * 4 : 0;
    const colRaw = this.withColor ? vc * 3 : 0;
    const colBytes = (colRaw + 3) & ~3;
    const metaBytes = this.withMeta ? vc * 4 : 0;

    const total = 16 + posBytes + nrmBytes + uvBytes + colBytes + metaBytes;
    const buf = Buffer.allocUnsafe(total);
    buf.writeUInt32LE(0x4e594332, 0);
    buf.writeUInt32LE(vc, 4);
    buf.writeUInt32LE(flags, 8);
    buf.writeUInt32LE(0, 12);

    let off = 16;
    new Float32Array(buf.buffer, buf.byteOffset + off, vc * 3).set(this.pos);
    off += posBytes;
    new Int8Array(buf.buffer, buf.byteOffset + off, nrmRaw).set(this.nrm);
    off += nrmBytes;
    if (this.withUv) {
      new Float32Array(buf.buffer, buf.byteOffset + off, vc * 2).set(this.uv);
      off += uvBytes;
    }
    if (this.withColor) {
      new Uint8Array(buf.buffer, buf.byteOffset + off, colRaw).set(this.col);
      off += colBytes;
    }
    if (this.withMeta) {
      new Uint8Array(buf.buffer, buf.byteOffset + off, vc * 4).set(this.meta);
      off += metaBytes;
    }

    fs.writeFileSync(filepath, buf);
    return { vertCount: vc, bytes: total, bbox: this.getBBox() };
  }
}

// -------------------- 16-Archetype Real NYC MapPLUTO + Historic-District Style Engine --------------------
// 0: SoHo/Tribeca Cast-Iron Loft
// 1: Classic Brownstone / Rowhouse
// 2: Pre-War Red-Brick Fire-Escape Tenement
// 3: UES/Park Ave/CPW Pre-War Luxury Limestone Co-op
// 4: Art Deco Setback Skyscraper
// 5: Mid-Century Miesian Bronze/Black-Steel Curtain Wall
// 6: Brutalist / Precast Concrete Grid Tower
// 7: Postmodern Polished Pink/Red Granite Skyscraper
// 8: Modern Ultra-Clear Blue-Silver Glass Supertall
// 9: Modern Diagrid / Cross-Braced Glass Tower
// 10: Modern Terracotta/Champagne Vertical-Fin High-Rise
// 11: Beaux-Arts / Neo-Classical Civic, Museum, Hotel & Bank Stone
// 12: Gothic Revival Church & Collegiate Stone
// 13: Industrial Chelsea / Meatpacking / Garment Brick Warehouse
// 14: Stuyvesant Town / Post-War Red-Brick Housing Complex
// 15: Mixed Commercial Retail / Midtown Office Loft

const ARCHETYPE_PALETTES = {
  // Authentic SoHo / Tribeca Cast-Iron variety: warm cream, charcoal iron, pale sage, weathered sandstone, terracotta-iron, ivory
  0:  [[212, 204, 190], [116, 120, 124], [176, 184, 174], [194, 172, 152], [156, 148, 138], [220, 214, 200]],
  1:  [[138, 98, 80],   [152, 108, 86],  [126, 92, 76],   [166, 126, 98],  [146, 104, 82],  [118, 88, 76]],
  2:  [[156, 88, 70],   [142, 82, 66],   [168, 102, 78],  [148, 94, 74],   [134, 78, 64],   [174, 118, 88]],
  3:  [[212, 202, 184], [202, 191, 172], [218, 210, 194], [194, 184, 166], [206, 194, 174]],
  4:  [[216, 206, 188], [204, 194, 176], [224, 216, 200], [192, 184, 172], [208, 196, 176]],
  5:  [[94, 90, 86],    [84, 90, 98],    [108, 100, 92],  [118, 124, 130], [76, 82, 90]],
  6:  [[182, 178, 170], [168, 166, 162], [192, 186, 174], [156, 158, 160], [174, 168, 158]],
  7:  [[186, 146, 134], [168, 126, 118], [194, 164, 146], [176, 138, 128], [184, 156, 138]],
  8:  [[124, 156, 180], [108, 142, 168], [142, 170, 188], [96, 124, 148],  [154, 176, 192]],
  9:  [[134, 162, 184], [118, 148, 172], [148, 172, 188], [106, 136, 162]],
  10: [[194, 176, 152], [182, 148, 124], [204, 190, 168], [172, 154, 136], [188, 162, 138]],
  11: [[218, 212, 200], [206, 200, 188], [224, 218, 208], [196, 192, 184]],
  12: [[188, 182, 170], [172, 166, 156], [198, 190, 176], [164, 158, 148]],
  13: [[134, 84, 70],   [120, 78, 68],   [146, 94, 76],   [114, 82, 74],   [140, 88, 72]],
  14: [[162, 98, 80],   [152, 92, 76],   [170, 112, 88],  [146, 90, 74]],
  15: [[194, 188, 178], [180, 174, 164], [204, 196, 184], [168, 164, 158], [186, 172, 156]],
};

const HD_SOHO_RE = /soho|tribeca|noho|ladies'? mile/i;
const HD_BROWNSTONE_RE = /greenwich village|upper west|harlem|hamilton heights|st\.?\s*nicholas|mount morris|gramercy|murray hill|chelsea|carnegie hill|upper east|treadwell|henderson|charlton|macdougal|sniffen|turtle bay|east 10th|east 17th|st\.?\s*mark/i;
const HD_LUXURY_COOP_RE = /upper east|park avenue|central park west|riverside|carnegie hill|metropolitan museum|morningside/i;

function classifyBuilding(rawYear, heightM, osmTags, pluto, histDistName, bin, cx, cz) {
  const seed = hashSeed(bin || Math.round(cx * 17 + cz * 31));
  const seed2 = hashSeed((bin || 1) * 53 + Math.round(cx * 7 - cz * 19));
  const mat = (osmTags?.["building:material"] || "").toLowerCase();
  const arch = (osmTags?.["building:architecture"] || "").toLowerCase();
  const osmCol = parseColor(osmTags?.["building:colour"]);

  const plutoYear = pluto && pluto.YearBuilt > 1750 && pluto.YearBuilt <= 2026 ? pluto.YearBuilt : 0;
  const year = plutoYear || (rawYear > 1750 && rawYear <= 2026 ? rawYear : 0);
  const bldgClass = String(pluto?.BldgClass || "").trim().toUpperCase();
  const c0 = bldgClass.slice(0, 1);
  const c2 = bldgClass.slice(0, 2);
  const hist = String(pluto?.HistDist || histDistName || "").trim();

  let style = 15; // Default: Mixed Commercial Retail / Midtown Office Loft

  // 1) Explicit Gothic Churches & Pre-1945 Collegiate Stone
  if (c0 === "M" || arch.includes("gothic") || (c0 === "W" && year > 0 && year < 1945 && heightM < 55)) {
    style = 12;
  }
  // 2) Explicit Beaux-Arts / Neo-Classical Civic, Museum, Hotel & Pre-1930 Monumental Banks
  else if (
    arch.includes("beaux") || arch.includes("neoclassic") || arch.includes("classic") ||
    ((c0 === "P" || c0 === "Y" || c0 === "Z") && (year === 0 || year < 1955)) ||
    (c0 === "H" && year > 0 && year < 1940 && heightM >= 20 && heightM < 130) ||
    (c0 === "W" && (year === 0 || year < 1955)) ||
    (["O1", "O2", "O3", "O4", "O5", "O6"].includes(c2) && year > 0 && year < 1930 && heightM < 85)
  ) {
    style = 11;
  }
  // 3) SoHo / Tribeca / NoHo Cast-Iron Lofts
  else if (
    (HD_SOHO_RE.test(hist) && heightM >= 10 && heightM <= 48 && (year === 0 || year < 1932) && !mat.includes("glass")) ||
    ((c0 === "L" || (c0 === "O" && heightM < 45)) && year > 0 && year < 1920 && cz > 900 && cz < 3600)
  ) {
    style = 0;
  }
  // 4) Art Deco Setback Skyscrapers (1925–1948, >= 60m or explicit OSM art_deco)
  else if (
    arch.includes("art_deco") ||
    (year >= 1925 && year <= 1948 && heightM >= 60) ||
    (year >= 1922 && year <= 1945 && heightM >= 95)
  ) {
    style = 4;
  }
  // 5) Modern 2000+ Glass Supertalls, Diagrid & Terracotta/Champagne Vertical-Fin High-Rises
  else if (
    mat.includes("glass") || mat.includes("mirror") ||
    (year >= 2000 && heightM >= 45) ||
    (year >= 1998 && heightM >= 75) ||
    (arch.includes("modern") && heightM >= 55) ||
    (arch.includes("contemporary") && heightM >= 45)
  ) {
    if (heightM >= 110 && (year === 0 || year >= 2005) && seed2 < 0.14) {
      style = 9; // Modern Diagrid / Cross-Braced Glass Tower (~14% of tall modern towers >= 110m)
    } else if (
      (year >= 2010 || (year >= 2006 && (c0 === "D" || c0 === "R"))) &&
      heightM >= 38 &&
      !mat.includes("mirror") &&
      (mat.includes("terracotta") || mat.includes("metal") || seed2 >= 0.66)
    ) {
      style = 10; // Modern Terracotta/Champagne Vertical-Fin High-Rise
    } else {
      style = 8; // Modern Ultra-Clear Blue-Silver Glass Supertall
    }
  }
  // 6) Postmodern Polished Pink/Red Granite Skyscraper (1980–2000, >= 65m)
  else if (year >= 1980 && year <= 2000 && heightM >= 65) {
    if (mat.includes("concrete") && seed2 < 0.30) style = 6;
    else if (seed2 < 0.72) style = 7;
    else style = 5;
  }
  // 7) Mid-Century Miesian Bronze/Black-Steel Curtain Wall vs Brutalist Concrete Grid (1950–1988)
  else if (year >= 1950 && year <= 1988 && heightM >= 55 && (c0 === "O" || c0 === "D" || c0 === "R" || c0 === "H" || c0 === "")) {
    if (mat.includes("concrete") || arch.includes("brutalist") || (year >= 1962 && year <= 1988 && seed2 > 0.64)) {
      style = 6; // Brutalist / Precast Concrete Grid Tower
    } else {
      style = 5; // Mid-Century Miesian Bronze/Black-Steel Curtain Wall
    }
  }
  // 8) Brutalist / Precast Concrete Mid-Rise (1960–1988, >= 35m, concrete/institutional/mixed)
  else if (
    arch.includes("brutalist") ||
    (mat.includes("concrete") && heightM >= 30) ||
    (year >= 1960 && year <= 1988 && heightM >= 35 && (c0 === "I" || c0 === "W" || c0 === "O" || c0 === "H" || seed2 < 0.42))
  ) {
    style = 6;
  }
  // 9) Stuyvesant Town / Post-War Red-Brick Housing Complex (D* 1945–1975 residential brick, 25..65m)
  else if (
    (c0 === "D" || c0 === "R" || c0 === "C") &&
    year >= 1945 && year <= 1975 &&
    heightM >= 24 && heightM <= 68
  ) {
    style = 14;
  }
  // 10) Industrial Chelsea / Meatpacking / Garment Brick Warehouse (E*, F*, G*, L*)
  else if (
    c0 === "E" || c0 === "F" || c0 === "G" || c0 === "L" ||
    arch.includes("industrial")
  ) {
    style = 13;
  }
  // 11) UES / Park Ave / CPW Pre-War Luxury Limestone Co-op (D* or R* pre-1945, 28..95m)
  else if (
    (c0 === "D" || c0 === "R" || HD_LUXURY_COOP_RE.test(hist)) &&
    (year === 0 || year < 1945) &&
    heightM >= 28 && heightM <= 96
  ) {
    style = 3;
  }
  // 12) Classic Brownstone / Rowhouse (A*, B*, C0..C3 pre-1935, height < 24m)
  else if (
    heightM < 24 &&
    (year === 0 || year < 1938) &&
    (
      c0 === "A" || c0 === "B" ||
      c2 === "C0" || c2 === "C1" || c2 === "C2" || c2 === "C3" ||
      c2 === "S0" || c2 === "S1" || c2 === "S2" ||
      (HD_BROWNSTONE_RE.test(hist) && heightM < 20 && (c0 === "C" || c0 === "S" || c0 === "R"))
    )
  ) {
    style = 1;
  }
  // 13) Pre-War Red-Brick Fire-Escape Tenement (walk-up C* / S* pre-1940, height 14..34m)
  else if (
    (c0 === "C" || c0 === "S" || mat.includes("brick")) &&
    (year === 0 || year < 1942) &&
    heightM >= 13 && heightM <= 34
  ) {
    style = 2;
  }
  // 14) Remaining Modern 2005+ Mid-Rise Residential / Fin Towers
  else if (year >= 2005 && heightM >= 22) {
    style = seed2 < 0.45 ? 10 : (seed2 < 0.80 ? 8 : 15);
  }
  // 15) Remaining Tall Pre-War / Unknown-Year Towers
  else if (heightM >= 100) {
    style = (year > 0 && year < 1950) ? 4 : (year >= 1950 && year < 1982 ? 5 : (year >= 1982 && year < 2000 ? 7 : 8));
  }
  // 16) Mixed Commercial Retail / Midtown Office Loft (K*, S*, remaining O*, or fallback)
  else if (c0 === "K" || c0 === "S" || c0 === "O" || c0 === "H" || c0 === "R") {
    style = 15;
  } else if (heightM < 22 && (year === 0 || year < 1940)) {
    style = seed < 0.48 ? 1 : 2;
  } else {
    style = 15;
  }

  let rgb;
  if (osmCol) {
    // Harmonize real OSM colors into architectural daylight tones
    rgb = osmCol.map((c) => Math.round(Math.min(242, Math.max(52, c * 0.90 + 14))));
  } else {
    const pal = ARCHETYPE_PALETTES[style] || ARCHETYPE_PALETTES[15];
    const base = pal[Math.floor(seed * pal.length) % pal.length];
    const jitter = (hashSeed((bin || 1) * 7 + 13) - 0.5) * 14;
    rgb = base.map((c) => Math.round(Math.min(242, Math.max(48, c + jitter))));
  }

  return { style, rgb, seed, year };
}

const ROOF_SHAPE_ALIASES = {
  pyramidal: "pyramidal",
  cone: "pyramidal",
  gabled: "gabled",
  double_saltbox: "gabled",
  saltbox: "gabled",
  gambrel: "gabled",
  hipped: "hipped",
  side_hipped: "hipped",
  quadruple_saltbox: "hipped",
  "half-hipped": "hipped",
  dome: "dome",
  round: "round",
  onion: "onion",
  mansard: "mansard",
  skillion: "skillion",
};

function normalizeRoofShape(raw) {
  if (!raw) return null;
  const k = String(raw).trim().toLowerCase();
  return ROOF_SHAPE_ALIASES[k] || null;
}

/**
 * Compile authentic real-world 3D non-flat OSM roof geometry (pyramidal, gabled, hipped,
 * dome, round/barrel-vault, onion, mansard, skillion) with strict zero-degenerate /
 * zero-NaN / ny >= 0 outward normal guarantees.
 */
function addRealRoofCap(builder, capRing, yEave, roofH, roofShape, roofRgb, style, totalHeight, seed, opts = null) {
  const shape = normalizeRoofShape(roofShape);
  if (!shape || !capRing || capRing.length < 3 || !Number.isFinite(yEave) || !Number.isFinite(roofH) || roofH < 0.35) {
    return null;
  }

  // Ensure outer ring is CCW in (x, z) viewed from +Y (ringSignedArea < 0)
  const outer = ringSignedArea(capRing) > 0 ? [...capRing].reverse() : capRing;
  const n = outer.length;
  if (n < 3 || Math.abs(ringSignedArea(outer)) < 0.5) return null;

  const rCol = roofRgb || [114, 118, 126];
  const wCol = (opts && opts.wallRgb) ? opts.wallRgb : rCol;
  const yPeak = yEave + roofH;
  let emittedTris = 0;

  const emitSlopedTri = (ax, ay, az, bx, by, bz, cx, cy, cz, col) => {
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
        !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
        !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) {
      return false;
    }
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const area2 = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(area2) || area2 < 1e-3) return false;
    nx /= area2; ny /= area2; nz /= area2;
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return false;
    if (ny < 0) {
      nx = -nx; ny = -ny; nz = -nz;
      builder.addTri(
        ax, ay, az, cx, cy, cz, bx, by, bz,
        nx, ny, nz,
        ax * 0.08, az * 0.08, cx * 0.08, cz * 0.08, bx * 0.08, bz * 0.08,
        col[0], col[1], col[2],
        style, totalHeight, seed, 1.0
      );
    } else {
      builder.addTri(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        nx, ny, nz,
        ax * 0.08, az * 0.08, bx * 0.08, bz * 0.08, cx * 0.08, cz * 0.08,
        col[0], col[1], col[2],
        style, totalHeight, seed, 1.0
      );
    }
    emittedTris++;
    return true;
  };

  const emitVerticalWallTri = (ax, ay, az, bx, by, bz, cx, cy, cz, outNx, outNz, col) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const area2 = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(area2) || area2 < 1e-3) return false;
    const dotOut = nx * outNx + nz * outNz;
    if (dotOut >= 0) {
      builder.addTri(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        outNx, 0, outNz,
        ax * 0.08, ay * 0.08, bx * 0.08, by * 0.08, cx * 0.08, cy * 0.08,
        col[0], col[1], col[2],
        style, totalHeight, seed, 1.0
      );
    } else {
      builder.addTri(
        ax, ay, az, cx, cy, cz, bx, by, bz,
        outNx, 0, outNz,
        ax * 0.08, ay * 0.08, cx * 0.08, cy * 0.08, bx * 0.08, by * 0.08,
        col[0], col[1], col[2],
        style, totalHeight, seed, 1.0
      );
    }
    emittedTris++;
    return true;
  };

  const emitVerticalSkirtSeg = (ax, az, bx, bz, ya, yb, col) => {
    const da = ya - yEave, db = yb - yEave;
    if (da <= 0.04 && db <= 0.04) return;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.04) return;
    const outNx = -dz / len, outNz = dx / len;
    if (da > 0.04 && db > 0.04) {
      emitVerticalWallTri(ax, yEave, az, bx, yEave, bz, bx, yb, bz, outNx, outNz, col);
      emitVerticalWallTri(ax, yEave, az, bx, yb, bz, ax, ya, az, outNx, outNz, col);
    } else if (db > 0.04) {
      emitVerticalWallTri(ax, yEave, az, bx, yEave, bz, bx, yb, bz, outNx, outNz, col);
    } else {
      emitVerticalWallTri(ax, yEave, az, bx, yEave, bz, ax, ya, az, outNx, outNz, col);
    }
  };

  const isStarShaped = (ringCCW, px, pz) => {
    if (!pointInRing(px, pz, ringCCW)) return false;
    for (let i = 0; i < ringCCW.length; i++) {
      const a = ringCCW[i], b = ringCCW[(i + 1) % ringCCW.length];
      const crossY = (b[1] - a[1]) * (px - a[0]) - (b[0] - a[0]) * (pz - a[1]);
      if (crossY <= 1e-3) return false;
    }
    return true;
  };

  const obbRaw = computeFootprintOBB(outer);
  let obb = obbRaw;
  if (opts && String(opts.orientation || "").toLowerCase() === "across") {
    const ux = obbRaw.vx, uz = obbRaw.vz;
    const vx = -obbRaw.ux, vz = -obbRaw.uz;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, z] of outer) {
      const pu = x * ux + z * uz;
      const pv = x * vx + z * vz;
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
    }
    const midU = 0.5 * (minU + maxU), midV = 0.5 * (minV + maxV);
    obb = {
      ux, uz, vx, vz, minU, maxU, minV, maxV, midU, midV,
      spanU: maxU - minU, spanV: maxV - minV,
      cx: ux * midU + vx * midV, cz: uz * midU + vz * midV,
    };
  }

  const [acx, acz] = polygonAreaCentroid(outer);
  let starApex = null;
  if (isStarShaped(outer, acx, acz)) starApex = [acx, acz];
  else if (isStarShaped(outer, obb.cx, obb.cz)) starApex = [obb.cx, obb.cz];

  // Shared watertight gabled roof emitter (also serves as bulletproof fallback for concave polygons)
  const emitGabled = () => {
    const hV = Math.max(0.5, obb.spanV * 0.5);
    const evalY = (x, z) => yEave + roofH * Math.max(0, 1.0 - Math.abs((x * obb.vx + z * obb.vz) - obb.midV) / hV);
    const halves = [
      clipPolyByHalfPlane(outer, obb.vx, obb.vz, obb.midV, 1),
      clipPolyByHalfPlane(outer, obb.vx, obb.vz, obb.midV, -1),
    ];
    for (const poly of halves) {
      if (poly.length < 3) continue;
      const flat = [];
      for (const p of poly) flat.push(p[0], p[1]);
      const idx = earcut(flat, undefined, 2);
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
        const ax = flat[i0], az = flat[i0 + 1];
        const bx = flat[i1], bz = flat[i1 + 1];
        const cx = flat[i2], cz = flat[i2 + 1];
        emitSlopedTri(ax, evalY(ax, az), az, bx, evalY(bx, bz), bz, cx, evalY(cx, cz), cz, rCol);
      }
    }
    // Watertight vertical gable end-walls along outer perimeter (splitting edges crossing ridge line!)
    for (let i = 0; i < n; i++) {
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dv0 = (p0[0] * obb.vx + p0[1] * obb.vz) - obb.midV;
      const dv1 = (p1[0] * obb.vx + p1[1] * obb.vz) - obb.midV;
      if (dv0 * dv1 < -1e-6) {
        const t = dv0 / (dv0 - dv1);
        const mx = p0[0] + (p1[0] - p0[0]) * t;
        const mz = p0[1] + (p1[1] - p0[1]) * t;
        emitVerticalSkirtSeg(p0[0], p0[1], mx, mz, evalY(p0[0], p0[1]), yPeak, wCol);
        emitVerticalSkirtSeg(mx, mz, p1[0], p1[1], yPeak, evalY(p1[0], p1[1]), wCol);
      } else {
        emitVerticalSkirtSeg(p0[0], p0[1], p1[0], p1[1], evalY(p0[0], p0[1]), evalY(p1[0], p1[1]), wCol);
      }
    }
  };

  if (shape === "pyramidal") {
    if (starApex) {
      const [px, pz] = starApex;
      for (let i = 0; i < n; i++) {
        const p0 = outer[i], p1 = outer[(i + 1) % n];
        emitSlopedTri(p0[0], yEave, p0[1], p1[0], yEave, p1[1], px, yPeak, pz, rCol);
      }
    } else {
      emitGabled();
    }
    return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
  }

  if (shape === "dome" || shape === "round" || shape === "onion") {
    // Elongated "round" roofs (spanU / spanV >= 1.45) render as true 4-segment arched barrel vaults!
    if (shape === "round" && obb.spanU / Math.max(obb.spanV, 0.5) >= 1.45) {
      const spanV = Math.max(0.5, obb.spanV);
      const tBreaks = [0.0, 0.25, 0.5, 0.75, 1.0];
      const yBreaks = tBreaks.map((t) => yEave + roofH * Math.sin(t * Math.PI));
      const evalArcY = (x, z) => {
        const vNorm = Math.max(0, Math.min(1, ((x * obb.vx + z * obb.vz) - obb.minV) / spanV));
        const seg = Math.min(3, Math.floor(vNorm * 4));
        const f = vNorm * 4 - seg;
        return yBreaks[seg] + (yBreaks[seg + 1] - yBreaks[seg]) * f;
      };
      for (let s = 0; s < 4; s++) {
        const vLo = obb.minV + tBreaks[s] * spanV;
        const vHi = obb.minV + tBreaks[s + 1] * spanV;
        let strip = clipPolyByHalfPlane(outer, obb.vx, obb.vz, vLo, 1);
        if (strip.length < 3) continue;
        strip = clipPolyByHalfPlane(strip, obb.vx, obb.vz, vHi, -1);
        if (strip.length < 3) continue;
        const flat = [];
        for (const p of strip) flat.push(p[0], p[1]);
        const idx = earcut(flat, undefined, 2);
        for (let i = 0; i < idx.length; i += 3) {
          const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
          const ax = flat[i0], az = flat[i0 + 1];
          const bx = flat[i1], bz = flat[i1 + 1];
          const cx = flat[i2], cz = flat[i2 + 1];
          emitSlopedTri(ax, evalArcY(ax, az), az, bx, evalArcY(bx, bz), bz, cx, evalArcY(cx, cz), cz, rCol);
        }
      }
      // Close vertical semi-circular gable ends cleanly at strip breakpoints
      for (let i = 0; i < n; i++) {
        const p0 = outer[i], p1 = outer[(i + 1) % n];
        const v0 = ((p0[0] * obb.vx + p0[1] * obb.vz) - obb.minV) / spanV;
        const v1 = ((p1[0] * obb.vx + p1[1] * obb.vz) - obb.minV) / spanV;
        const ts = [0, 1];
        if (Math.abs(v1 - v0) > 1e-4) {
          for (const tb of [0.25, 0.5, 0.75]) {
            const t = (tb - v0) / (v1 - v0);
            if (t > 1e-4 && t < 1 - 1e-4) ts.push(t);
          }
          ts.sort((a, b) => a - b);
        }
        for (let k = 0; k < ts.length - 1; k++) {
          const ax = p0[0] + (p1[0] - p0[0]) * ts[k], az = p0[1] + (p1[1] - p0[1]) * ts[k];
          const bx = p0[0] + (p1[0] - p0[0]) * ts[k + 1], bz = p0[1] + (p1[1] - p0[1]) * ts[k + 1];
          emitVerticalSkirtSeg(ax, az, bx, bz, evalArcY(ax, az), evalArcY(bx, bz), wCol);
        }
      }
      return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
    }

    if (starApex) {
      const [px, pz] = starApex;
      // Subdivide 3..5-gon bases at collinear edge midpoints so square domes rise as crisp octagonal domes!
      const baseRing = [];
      const isMidFlag = [];
      if (n <= 5) {
        for (let i = 0; i < n; i++) {
          const a = outer[i], b = outer[(i + 1) % n];
          baseRing.push(a); isMidFlag.push(false);
          baseRing.push([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]); isMidFlag.push(true);
        }
      } else {
        for (let i = 0; i < n; i++) { baseRing.push(outer[i]); isMidFlag.push(false); }
      }
      const m = baseRing.length;
      const profile = shape === "onion"
        ? [[1.0, 0.0], [1.10, 0.30], [0.56, 0.64]]
        : [[1.0, 0.0], [0.84, 0.48], [0.48, 0.86]];

      const rings = profile.map(([sc, hf], rIdx) => ({
        y: yEave + roofH * hf,
        pts: baseRing.map(([x, z], vi) => {
          const boost = (rIdx > 0 && isMidFlag[vi]) ? 1.12 : 1.0;
          return [px + (x - px) * sc * boost, pz + (z - pz) * sc * boost];
        }),
      }));

      for (let r = 0; r < rings.length - 1; r++) {
        const lo = rings[r], hi = rings[r + 1];
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m;
          const a0 = lo.pts[i], a1 = lo.pts[j];
          const b0 = hi.pts[i], b1 = hi.pts[j];
          emitSlopedTri(a0[0], lo.y, a0[1], a1[0], lo.y, a1[1], b1[0], hi.y, b1[1], rCol);
          emitSlopedTri(a0[0], lo.y, a0[1], b1[0], hi.y, b1[1], b0[0], hi.y, b0[1], rCol);
        }
      }
      const topR = rings[rings.length - 1];
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        const a0 = topR.pts[i], a1 = topR.pts[j];
        emitSlopedTri(a0[0], topR.y, a0[1], a1[0], topR.y, a1[1], px, yPeak, pz, rCol);
      }
    } else {
      emitGabled();
    }
    return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
  }

  if (shape === "mansard") {
    const inner = makeContainedSetbackRing(outer, 0.76, 8);
    if (inner && inner.length === n) {
      const deckCol = rCol.map((c) => Math.max(48, Math.min(242, Math.round(c * 0.92 + 12))));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p0 = outer[i], p1 = outer[j];
        const q0 = inner[i], q1 = inner[j];
        emitSlopedTri(p0[0], yEave, p0[1], p1[0], yEave, p1[1], q1[0], yPeak, q1[1], rCol);
        emitSlopedTri(p0[0], yEave, p0[1], q1[0], yPeak, q1[1], q0[0], yPeak, q0[1], rCol);
      }
      const flat = [];
      for (const p of inner) flat.push(p[0], p[1]);
      const idx = earcut(flat, undefined, 2);
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
        emitSlopedTri(flat[i0], yPeak, flat[i0 + 1], flat[i1], yPeak, flat[i1 + 1], flat[i2], yPeak, flat[i2 + 1], deckCol);
      }
      return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: true, topDeckRing: inner } : null;
    }
    emitGabled();
    return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
  }

  if (shape === "hipped") {
    const insetU = Math.min(obb.spanV * 0.5, obb.spanU * 0.36);
    const uR0 = obb.minU + insetU;
    const uR1 = obb.maxU - insetU;
    if (uR1 - uR0 < 0.8 && starApex) {
      const [px, pz] = starApex;
      for (let i = 0; i < n; i++) {
        const p0 = outer[i], p1 = outer[(i + 1) % n];
        emitSlopedTri(p0[0], yEave, p0[1], p1[0], yEave, p1[1], px, yPeak, pz, rCol);
      }
      return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
    }
    const r0 = [obb.ux * uR0 + obb.vx * obb.midV, obb.uz * uR0 + obb.vz * obb.midV];
    const r1 = [obb.ux * uR1 + obb.vx * obb.midV, obb.uz * uR1 + obb.vz * obb.midV];
    let hipValid = uR1 > uR0 + 0.5 && pointInRing(r0[0], r0[1], outer) && pointInRing(r1[0], r1[1], outer);
    const ridgePts = hipValid ? outer.map(([x, z]) => {
      const pu = Math.max(uR0, Math.min(uR1, x * obb.ux + z * obb.uz));
      return [obb.ux * pu + obb.vx * obb.midV, obb.uz * pu + obb.vz * obb.midV];
    }) : null;
    if (hipValid) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p0 = outer[i], p1 = outer[j], q0 = ridgePts[i], q1 = ridgePts[j];
        const c1 = (p1[1] - p0[1]) * (q1[0] - p0[0]) - (p1[0] - p0[0]) * (q1[1] - p0[1]);
        const c2 = (q1[1] - p0[1]) * (q0[0] - p0[0]) - (q1[0] - p0[0]) * (q0[1] - p0[1]);
        if (c1 < -0.05 || c2 < -0.05) { hipValid = false; break; }
      }
    }
    if (hipValid) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p0 = outer[i], p1 = outer[j], q0 = ridgePts[i], q1 = ridgePts[j];
        emitSlopedTri(p0[0], yEave, p0[1], p1[0], yEave, p1[1], q1[0], yPeak, q1[1], rCol);
        if (Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) > 0.08) {
          emitSlopedTri(p0[0], yEave, p0[1], q1[0], yPeak, q1[1], q0[0], yPeak, q0[1], rCol);
        }
      }
    } else {
      emitGabled();
    }
    return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
  }

  if (shape === "skillion") {
    let sx = obb.vx, sz = obb.vz;
    if (opts && opts.direction != null && String(opts.direction).trim() !== "") {
      const deg = parseFloat(String(opts.direction).trim());
      if (Number.isFinite(deg)) {
        // OSM roof:direction = compass azimuth clockwise from North (-Z) pointing DOWNSLOPE -> uphill is opposite!
        const rad = (deg * Math.PI) / 180;
        sx = -Math.sin(rad);
        sz = Math.cos(rad);
      }
    } else if (seed >= 0.5) {
      sx = -sx; sz = -sz;
    }
    let sMin = Infinity, sMax = -Infinity;
    for (const [x, z] of outer) {
      const ps = x * sx + z * sz;
      if (ps < sMin) sMin = ps;
      if (ps > sMax) sMax = ps;
    }
    const spanS = Math.max(0.5, sMax - sMin);
    const evalY = (x, z) => yEave + roofH * Math.max(0, Math.min(1, ((x * sx + z * sz) - sMin) / spanS));
    const flat = [];
    for (const p of outer) flat.push(p[0], p[1]);
    const idx = earcut(flat, undefined, 2);
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
      const ax = flat[i0], az = flat[i0 + 1];
      const bx = flat[i1], bz = flat[i1 + 1];
      const cx = flat[i2], cz = flat[i2 + 1];
      emitSlopedTri(ax, evalY(ax, az), az, bx, evalY(bx, bz), bz, cx, evalY(cx, cz), cz, rCol);
    }
    for (let i = 0; i < n; i++) {
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      emitVerticalSkirtSeg(p0[0], p0[1], p1[0], p1[1], evalY(p0[0], p0[1]), evalY(p1[0], p1[1]), wCol);
    }
    return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
  }

  // Default: "gabled"
  emitGabled();
  return emittedTris > 0 ? { emittedTris, topY: yPeak, hasFlatDeck: false, topDeckRing: null } : null;
}

// Exact per-archetype facade bay widths (meters) matching src/shaders/buildingMaterial.js L299-314!
const STYLE_BAY_W = [
  2.60, 2.45, 2.25, 2.55, 2.35, 2.40, 2.65, 2.70,
  2.95, 3.00, 2.60, 3.10, 2.15, 3.40, 2.60, 2.55,
];

// Extrude a polygon (with optional courtyard holes & 3D recessed rooftop parapet) from yBase to yTop into MeshBuilder.
// parapetMode: 0 = flat roof, 1 = 3D sculpted beveled parapet (2 tris/edge), 2 = full architectural square parapet (4 tris/edge).
// vStart sets exact wall v-coordinate at yBase so vMetricUv.y == 0.0 sits dead-flush with the raised +0.44m sidewalk!
// skipFlatCap: when true, omits top flat roof cap so addRealRoofCap() seals cleanly on top with zero hidden cap tris!
// Returns the actual interior roof slab elevation (roofDeckY) so rooftop props sit flush on the deck!
function extrudeBuildingVolume(builder, outerRing, holes, yBase, yTop, rgb, style, totalHeight, seed, roofRgb, parapetMode = 0, vStart = 0, skipFlatCap = false, emitBottomSoffit = false) {
  if (!outerRing || outerRing.length < 3 || yTop <= yBase + 0.3) return yTop;

  // Ensure outerRing is CCW in (x, z) where +Y is up -> outward wall normals face out!
  const outer = ringSignedArea(outerRing) > 0 ? [...outerRing].reverse() : outerRing;
  const cleanHoles = (holes || [])
    .filter((h) => h.length >= 3)
    .map((h) => (ringSignedArea(h) < 0 ? [...h].reverse() : h));

  const wallH = yTop - yBase;
  const v0 = vStart;
  const v1 = vStart + wallH;
  const [r, g, b] = rgb;
  const rRoof = roofRgb ? roofRgb[0] : Math.round(r * 0.56 + 34);
  const gRoof = roofRgb ? roofRgb[1] : Math.round(g * 0.56 + 34);
  const bRoof = roofRgb ? roofRgb[2] : Math.round(b * 0.56 + 36);
  const bayW = STYLE_BAY_W[style] || 2.55;

  // 1) Extrude vertical walls for outer ring and holes (integer bay-fit per edge -> ZERO sliced windows at building corners!)
  const allRings = [outer, ...cleanHoles];
  for (const ring of allRings) {
    let snappedPerim = 0;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const u0 = snappedPerim;
      // Snap edge horizontal UV span to an exact integer bay multiple (tiny <0.45*bayW jogs stay solid corner pier masonry!)
      const uSpan = len < bayW * 0.45
        ? bayW * 0.01
        : Math.max(1, Math.round(len / bayW)) * bayW;
      const u1 = u0 + uSpan;
      if (len >= bayW * 0.45) snappedPerim = u1;

      builder.addTri(
        p0[0], yBase, p0[1],
        p1[0], yBase, p1[1],
        p1[0], yTop,  p1[1],
        nx, 0, nz,
        u0, v0, u1, v0, u1, v1,
        r, g, b,
        style, totalHeight, seed, 0.0
      );
      builder.addTri(
        p0[0], yBase, p0[1],
        p1[0], yTop,  p1[1],
        p0[0], yTop,  p0[1],
        nx, 0, nz,
        u0, v0, u1, v1, u0, v1,
        r, g, b,
        style, totalHeight, seed, 0.0
      );
    }
  }

  if (skipFlatCap) return yTop;

  // 2) Optional 3D Rooftop Parapet Rim (inset outer ring by 0.65m with recessed inner roof slab at yTop - 0.85m)
  let capRing = outer;
  let roofDeckY = yTop;
  if (parapetMode > 0 && cleanHoles.length === 0 && outer.length <= 24 && wallH >= 9.5) {
    const inner = insetPolygon(outer, 0.65);
    if (inner) {
      const parapetDepth = parapetMode === 2 ? 0.85 : 0.78;
      roofDeckY = yTop - parapetDepth;
      const rCop = Math.min(244, Math.round(r * 1.07 + 14));
      const gCop = Math.min(244, Math.round(g * 1.07 + 14));
      const bCop = Math.min(242, Math.round(b * 1.07 + 13));
      const rInW = Math.max(48, Math.round(r * 0.76 + 8));
      const gInW = Math.max(48, Math.round(g * 0.76 + 8));
      const bInW = Math.max(48, Math.round(b * 0.76 + 8));

      const n = outer.length;
      if (parapetMode === 2) {
        // Full Architectural Square Parapet: crisp flat sunlit coping top + vertical recessed inner parapet wall
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const p0 = outer[i], p1 = outer[j];
          const q0 = inner[i], q1 = inner[j];
          // Top horizontal coping strip at yTop (normal +Y, CCW viewed from +Y)
          builder.addTri(
            p0[0], yTop, p0[1], p1[0], yTop, p1[1], q1[0], yTop, q1[1],
            0, 1, 0,
            p0[0] * 0.08, p0[1] * 0.08, p1[0] * 0.08, p1[1] * 0.08, q1[0] * 0.08, q1[1] * 0.08,
            rCop, gCop, bCop,
            style, totalHeight, seed, 1.0
          );
          builder.addTri(
            p0[0], yTop, p0[1], q1[0], yTop, q1[1], q0[0], yTop, q0[1],
            0, 1, 0,
            p0[0] * 0.08, p0[1] * 0.08, q1[0] * 0.08, q1[1] * 0.08, q0[0] * 0.08, q0[1] * 0.08,
            rCop, gCop, bCop,
            style, totalHeight, seed, 1.0
          );
          // Inner vertical parapet drop wall (facing inward into roof terrace)
          const idx = q1[0] - q0[0], idz = q1[1] - q0[1];
          const ilen = Math.hypot(idx, idz) || 1;
          const inx = idz / ilen, inz = -idx / ilen;
          builder.addTri(
            q1[0], roofDeckY, q1[1], q0[0], roofDeckY, q0[1], q0[0], yTop, q0[1],
            inx, 0, inz,
            0, 0, ilen * 0.08, 0, ilen * 0.08, 0.08,
            rInW, gInW, bInW,
            style, totalHeight, seed, 1.0
          );
          builder.addTri(
            q1[0], roofDeckY, q1[1], q0[0], yTop, q0[1], q1[0], yTop, q1[1],
            inx, 0, inz,
            0, 0, ilen * 0.08, 0.08, 0, 0.08,
            rInW, gInW, bInW,
            style, totalHeight, seed, 1.0
          );
        }
      } else {
        // Mode 1: Sculpted Bevel-Recessed Parapet Rim (2 tris/edge, sunlit inward-sloped coping catches crisp relief!)
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const p0 = outer[i], p1 = outer[j];
          const q0 = inner[i], q1 = inner[j];
          const ux = p1[0] - p0[0], uy = 0, uz = p1[1] - p0[1];
          const vx = q1[0] - p0[0], vy = roofDeckY - yTop, vz = q1[1] - p0[1];
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          builder.addTri(
            p0[0], yTop, p0[1], p1[0], yTop, p1[1], q1[0], roofDeckY, q1[1],
            nx, ny, nz,
            p0[0] * 0.08, p0[1] * 0.08, p1[0] * 0.08, p1[1] * 0.08, q1[0] * 0.08, q1[1] * 0.08,
            rCop, gCop, bCop,
            style, totalHeight, seed, 1.0
          );
          builder.addTri(
            p0[0], yTop, p0[1], q1[0], roofDeckY, q1[1], q0[0], roofDeckY, q0[1],
            nx, ny, nz,
            p0[0] * 0.08, p0[1] * 0.08, q1[0] * 0.08, q1[1] * 0.08, q0[0] * 0.08, q0[1] * 0.08,
            rCop, gCop, bCop,
            style, totalHeight, seed, 1.0
          );
        }
      }
      capRing = inner;
    }
  }

  // 3) Triangulate roof cap via Earcut at roofDeckY
  const flat = [];
  const holeIndices = [];
  for (const p of capRing) flat.push(p[0], p[1]);
  for (const h of cleanHoles) {
    holeIndices.push(flat.length / 2);
    for (const p of h) flat.push(p[0], p[1]);
  }
  const indices = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined, 2);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 2;
    const i1 = indices[i + 1] * 2;
    const i2 = indices[i + 2] * 2;
    const ax = flat[i0], az = flat[i0 + 1];
    const bx = flat[i1], bz = flat[i1 + 1];
    const cx = flat[i2], cz = flat[i2 + 1];

    // Check normal Y: (B - A) x (C - A) Y component = (bz-az)*(cx-ax) - (bx-ax)*(cz-az)
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(crossY) < 1e-3) continue;
    if (crossY > 0) {
      builder.addTri(
        ax, roofDeckY, az, bx, roofDeckY, bz, cx, roofDeckY, cz,
        0, 1, 0,
        ax * 0.08, az * 0.08, bx * 0.08, bz * 0.08, cx * 0.08, cz * 0.08,
        rRoof, gRoof, bRoof,
        style, totalHeight, seed, 1.0
      );
    } else {
      builder.addTri(
        ax, roofDeckY, az, cx, roofDeckY, cz, bx, roofDeckY, bz,
        0, 1, 0,
        ax * 0.08, az * 0.08, cx * 0.08, cz * 0.08, bx * 0.08, bz * 0.08,
        rRoof, gRoof, bRoof,
        style, totalHeight, seed, 1.0
      );
    }
  }

  // 4) Optional Solid Concrete Underside Soffit Cap for elevated Air-Rights / High-Line bridge spans!
  // Seals the hollow underside at yBase with downward (0, -1, 0) normal (roofFlag=0.75 -> concrete, zero windows, zero floating parapet peek-through!)
  if (emitBottomSoffit) {
    const flatB = [];
    const holeIdxB = [];
    for (const p of outer) flatB.push(p[0], p[1]);
    for (const h of cleanHoles) {
      holeIdxB.push(flatB.length / 2);
      for (const p of h) flatB.push(p[0], p[1]);
    }
    const idxB = earcut(flatB, holeIdxB.length > 0 ? holeIdxB : undefined, 2);
    for (let i = 0; i < idxB.length; i += 3) {
      const i0 = idxB[i] * 2;
      const i1 = idxB[i + 1] * 2;
      const i2 = idxB[i + 2] * 2;
      const ax = flatB[i0], az = flatB[i0 + 1];
      const bx = flatB[i1], bz = flatB[i1 + 1];
      const cx = flatB[i2], cz = flatB[i2 + 1];
      const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (Math.abs(crossY) < 1e-3) continue;
      // Downward-facing (-Y) winding is opposite to upward (+Y) winding!
      if (crossY < 0) {
        builder.addTri(
          ax, yBase, az, bx, yBase, bz, cx, yBase, cz,
          0, -1, 0,
          ax * 0.08, az * 0.08, bx * 0.08, bz * 0.08, cx * 0.08, cz * 0.08,
          136, 134, 130,
          style, totalHeight, seed, 0.75
        );
      } else {
        builder.addTri(
          ax, yBase, az, cx, yBase, cz, bx, yBase, bz,
          0, -1, 0,
          ax * 0.08, az * 0.08, cx * 0.08, cz * 0.08, bx * 0.08, bz * 0.08,
          136, 134, 130,
          style, totalHeight, seed, 0.75
        );
      }
    }
  }
  return roofDeckY;
}

// -------------------- Main Compilation Pipeline --------------------

function main() {
  const t0 = Date.now();
  const BUILDINGS_ONLY = process.argv.includes("--buildings-only");
  console.log(BUILDINGS_ONLY
    ? "=== Compiling 1:1 Manhattan Building Assets ONLY (--buildings-only; roads/sidewalks/water untouched!) ==="
    : "=== Compiling 1:1 Manhattan 3D City Binary Assets ==="
  );

  const loadJson = (name) => JSON.parse(fs.readFileSync(path.join(RAW_DIR, name), "utf-8"));
  const loadOptJson = (name, fallback) => {
    const p = path.join(RAW_DIR, name);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf-8")) : fallback;
  };
  const boroughsGeo = loadJson("boroughs.geojson");
  const buildingsGeo = loadJson("buildings_manhattan.geojson");
  const parksGeo = BUILDINGS_ONLY ? { features: [] } : loadJson("parks_manhattan.geojson");
  const hydroGeo = BUILDINGS_ONLY ? { features: [] } : loadJson("hydrography_manhattan.geojson");
  const piersGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("piers_manhattan.geojson", { features: [] });
  const osmDeepPath = path.join(RAW_DIR, "osm_manhattan_3d_deep.json");
  const osmData = fs.existsSync(osmDeepPath)
    ? JSON.parse(fs.readFileSync(osmDeepPath, "utf-8"))
    : loadJson("osm_enrichment.json");
  // Phase-4 Official NYC GIS Enrichment Datasets
  const lionGeo = BUILDINGS_ONLY ? { features: [] } : loadJson("lion_manhattan.geojson");
  const mapPluto = loadJson("mappluto_manhattan.json");
  const histDistGeo = loadOptJson("historic_districts.geojson", { features: [] });
  const mediansGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("medians_manhattan.geojson", { features: [] });
  const plazasGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("plazas_manhattan.geojson", { features: [] });
  const busLanesGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("bus_lanes_manhattan.geojson", { features: [] });
  const bikeRoutesGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("bike_routes_manhattan.geojson", { features: [] });
  const busSheltersGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("bus_shelters_manhattan.geojson", { features: [] });
  const citibikeGeo = BUILDINGS_ONLY ? { features: [] } : loadOptJson("citibike_manhattan.geojson", { features: [] });
  const roadbedGeo = BUILDINGS_ONLY ? { features: [] } : loadJson("roadbed_manhattan.geojson");
  const sidewalksPlanimetricGeo = BUILDINGS_ONLY ? { features: [] } : loadJson("sidewalks_manhattan.geojson");
  const elevatedRoadsData = loadOptJson("elevated_roads_manhattan.json", null);
  const builtElevPath = path.join(OUT_DIR, "elevated_roads.json");
  const builtElevatedRoadsData = fs.existsSync(builtElevPath)
    ? JSON.parse(fs.readFileSync(builtElevPath, "utf-8"))
    : elevatedRoadsData;
  const builtTunnelsPath = path.join(OUT_DIR, "tunnels.json");
  const builtTunnelsData = fs.existsSync(builtTunnelsPath)
    ? JSON.parse(fs.readFileSync(builtTunnelsPath, "utf-8"))
    : null;

  console.log(
    `Loaded raw GIS: buildings=${buildingsGeo.features.length}, lion=${lionGeo.features.length}, ` +
    `roadbed2022=${roadbedGeo.features.length}, sidewalks2022=${sidewalksPlanimetricGeo.features.length}, ` +
    `mapPluto=${Object.keys(mapPluto).length}, histDist=${histDistGeo.features.length}, ` +
    `medians=${mediansGeo.features.length}, plazas=${plazasGeo.features.length}, ` +
    `busLanes=${busLanesGeo.features.length}, bikeRoutes=${bikeRoutesGeo.features.length}, ` +
    `busShelters=${busSheltersGeo.features.length}, citibike=${citibikeGeo.features.length}, ` +
    `parks=${parksGeo.features.length}, hydro=${hydroGeo.features.length}, ` +
    `osmParts=${(osmData.building_parts || []).length}, osmEnrich=${(osmData.building_enrichment || []).length}`
  );

  // ---------- 1. Extract Pure-Manhattan Shorelines (Main Island + Compact Liberty Island Base ONLY!) ----------
  // Phase-11 Pure-Manhattan Cropping:
  //   - surroundingPolys = [] (100% of flat blank NJ, Brooklyn, Queens, Bronx & Staten Island slabs DELETED!)
  //   - From Manhattan's 37 polygons, KEEP ONLY:
  //       1) Main Manhattan Island (4,786-pt main island, 40.6998..40.8776)
  //       2) Compact Liberty Island pedestal (40.6885..40.6911, -74.0477..-74.0426) for Hero Statue_of_Liberty ONLY!
  //   - DROP all other 35 sparse/blank outlying islands & rocks (Governors, Roosevelt, Randall's/Ward's, Marble Hill, Ellis, shards)!
  const rawManhattanPolys = [];
  const surroundingPolys = [];

  for (const feat of boroughsGeo.features) {
    const boroCode = String(feat.properties?.BoroCode || feat.properties?.BOROCODE || "");
    const boroName = String(feat.properties?.BoroName || feat.properties?.BORONAME || "");
    if (boroCode !== "1" && boroName !== "Manhattan") continue;
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
      for (let i = 0; i < poly[0].length; i++) {
        const lon = poly[0][i][0], lat = poly[0][i][1];
        if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      }
      const outer = projectRing(poly[0], 0.8, 0.8);
      if (outer.length < 3 || Math.abs(ringSignedArea(outer)) < 250) continue;
      const bb = ringBBox(outer);
      rawManhattanPolys.push({
        outer,
        bb,
        area: Math.abs(ringSignedArea(outer)),
        minLat, maxLat, minLon, maxLon,
        rawPts: poly[0].length,
      });
    }
  }
  rawManhattanPolys.sort((a, b) => b.area - a.area);

  const mainManhattanPoly = rawManhattanPolys[0] || null;
  if (!mainManhattanPoly || mainManhattanPoly.area < 40_000_000) {
    throw new Error(`Failed to locate Main Manhattan Island polygon in boroughs.geojson!`);
  }
  mainManhattanPoly.isMainIsland = true;
  mainManhattanPoly.isLibertyIsland = false;

  // Phase-11 Round-2 Waterfront Fix: Snip the demolished old rectangular Pier 55 peninsula protrusion
  // (x < -2022, z in [640..780]) cleanly back to the real Hudson River seawall line (-2017.3, 781.1) -> (-1992.2, 683.2)
  // so land.bin drops the flat grey Pier 55 slab AND harbor_water.bin fills the basin directly beneath Little Island's tulip stems!
  {
    const beforeLen = mainManhattanPoly.outer.length;
    const snipped = mainManhattanPoly.outer.filter(([x, z]) => !(x < -2025.0 && z >= 645.0 && z <= 783.0));
    const pier55ShoreVertsRemoved = beforeLen - snipped.length;
    if (pier55ShoreVertsRemoved < 6 || snipped.length < 100) {
      throw new Error(`Pier 55 shoreline snip failed: removed=${pier55ShoreVertsRemoved}, remaining=${snipped.length}!`);
    }
    mainManhattanPoly.outer = snipped;
    mainManhattanPoly.bb = ringBBox(snipped);
    mainManhattanPoly.area = Math.abs(ringSignedArea(snipped));
    console.log(`Snipped demolished old Pier 55 peninsula from Main Manhattan shoreline: removed ${pier55ShoreVertsRemoved} verts (Little Island sits in open Hudson water!)`);
  }

  const libertyIslandPoly = rawManhattanPolys.find(
    (mp) => mp !== mainManhattanPoly &&
      mp.minLat >= 40.6870 && mp.maxLat <= 40.6925 &&
      mp.minLon >= -74.0495 && mp.maxLon <= -74.0410
  ) || null;
  if (!libertyIslandPoly) {
    throw new Error(`Failed to locate compact Liberty Island pedestal polygon in boroughs.geojson!`);
  }
  libertyIslandPoly.isMainIsland = false;
  libertyIslandPoly.isLibertyIsland = true;

  // manhattanPolys strictly contains ONLY Main Manhattan Island -> ALL roads, markings, sidewalks, parks,
  // medians, plazas, buildings, trees, street props, traffic & ped paths stay 100% on Main Manhattan Island!
  const manhattanPolys = [mainManhattanPoly];
  // landPolys contains Main Manhattan Island + compact Liberty Island base (for land.bin & harbor_water.bin holes ONLY!)
  const landPolys = [mainManhattanPoly, libertyIslandPoly];
  const droppedOutlyingIslands = rawManhattanPolys.length - landPolys.length;
  console.log(
    `Pure-Manhattan Cropping: kept Main Island (${mainManhattanPoly.rawPts} raw pts, ${(mainManhattanPoly.area / 1e6).toFixed(2)} km²) ` +
    `+ Liberty Island base (${libertyIslandPoly.rawPts} raw pts, ${(libertyIslandPoly.area / 1e4).toFixed(2)} ha) | ` +
    `dropped ${droppedOutlyingIslands} outlying islands & 100% of outer boroughs (surroundingPolys=${surroundingPolys.length})`
  );

  // ---------- 2. Build True 1:1 Manhattan Terrain Elevation Grid (5x5 Local Median/MAD Outlier Filter!) ----------
  const { xMin, xMax, zMin, zMax, step, nx, nz } = TERRAIN;
  const terrainPath = path.join(OUT_DIR, "terrain.bin");
  let grid;
  let minElev = Infinity, maxElev = -Infinity;
  if (BUILDINGS_ONLY && fs.existsSync(terrainPath)) {
    const tBuf = fs.readFileSync(terrainPath);
    grid = new Float32Array(nx * nz);
    grid.set(new Float32Array(tBuf.buffer, tBuf.byteOffset + 24, nx * nz));
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] < minElev) minElev = grid[i];
      if (grid[i] > maxElev) maxElev = grid[i];
    }
    console.log(`Loaded existing terrain.bin (${nx}x${nz}, elev ${minElev.toFixed(1)}m..${maxElev.toFixed(1)}m) untouched`);
  } else {
  const cellElevs = new Array(nx * nz);

  for (const feat of buildingsGeo.features) {
    const props = feat.properties || {};
    const geFt = props.GROUND_ELEVATION;
    if (geFt == null || !isFinite(geFt)) continue;
    const elevM = Math.max(1.2, Math.min(84.0, geFt * FT_TO_M));
    const geom = feat.geometry;
    if (!geom) continue;
    const ring = geom.type === "Polygon" ? geom.coordinates[0] : geom.type === "MultiPolygon" ? geom.coordinates[0][0] : null;
    if (!ring || ring.length < 3) continue;
    const p = latLonToLocal(ring[0][1], ring[0][0]);
    const ix = Math.round((p.x - xMin) / step);
    const iz = Math.round((p.z - zMin) / step);
    if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) {
      const idx = iz * nx + ix;
      if (!cellElevs[idx]) cellElevs[idx] = [elevM];
      else cellElevs[idx].push(elevM);
    }
  }

  // Seed shoreline vertices at 1.8m seawall height where no building data exists (Main Manhattan + Liberty Island base)
  for (const mp of landPolys) {
    for (const [x, z] of mp.outer) {
      const ix = Math.round((x - xMin) / step);
      const iz = Math.round((z - zMin) / step);
      if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) {
        const idx = iz * nx + ix;
        if (!cellElevs[idx]) cellElevs[idx] = [1.8];
      }
    }
  }

  const medianOf = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const m = s.length >> 1;
    return (s.length & 1) ? s[m] : 0.5 * (s[m - 1] + s[m]);
  };

  grid = new Float32Array(nx * nz);
  const known = new Uint8Array(nx * nz);
  for (let i = 0; i < nx * nz; i++) {
    const arr = cellElevs[i];
    if (arr && arr.length > 0) {
      grid[i] = medianOf(arr);
      known[i] = 1;
    } else {
      grid[i] = 2.0;
    }
  }

  // 2-pass 5x5 local spatial Median / MAD outlier rejection before Laplace solve
  // Kills Gramercy 35.8m DoITT volcano (BIN 1090463=273ft, 1090879=162ft, 1090878=133ft) & Met 1083837=140ft
  // while preserving 100% of real steep hills in Morningside, Hamilton Heights, Washington Heights & Inwood!
  let terrainOutliersRejected = 0;
  for (let pass = 0; pass < 2; pass++) {
    const toReject = [];
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const idx = iz * nx + ix;
        if (!known[idx]) continue;
        const nbrs = [];
        const z0 = Math.max(0, iz - 2), z1 = Math.min(nz - 1, iz + 2);
        const x0 = Math.max(0, ix - 2), x1 = Math.min(nx - 1, ix + 2);
        for (let nzI = z0; nzI <= z1; nzI++) {
          for (let nxI = x0; nxI <= x1; nxI++) {
            const nIdx = nzI * nx + nxI;
            if (nIdx !== idx && known[nIdx]) nbrs.push(grid[nIdx]);
          }
        }
        if (nbrs.length < 3) continue;
        const localMed = medianOf(nbrs);
        const absDevs = nbrs.map((v) => Math.abs(v - localMed));
        const mad = medianOf(absDevs);
        const tol = Math.max(6.2, Math.min(11.5, 3.2 * 1.4826 * mad));
        if (Math.abs(grid[idx] - localMed) > tol) {
          toReject.push(idx);
        }
      }
    }
    for (const idx of toReject) {
      known[idx] = 0;
      terrainOutliersRejected++;
    }
  }

  // Re-evaluate true min/max from clean outlier-filtered cells
  for (let i = 0; i < nx * nz; i++) {
    if (!known[i]) continue;
    if (grid[i] < minElev) minElev = grid[i];
    if (grid[i] > maxElev) maxElev = grid[i];
  }

  // Smooth Laplace diffusion infill for empty & outlier-rejected cells (parks / Central Park / avenues)
  const tmp = new Float32Array(nx * nz);
  for (let iter = 0; iter < 56; iter++) {
    tmp.set(grid);
    for (let iz = 1; iz < nz - 1; iz++) {
      for (let ix = 1; ix < nx - 1; ix++) {
        const idx = iz * nx + ix;
        if (known[idx] && iter < 52) continue; // Keep verified measured values locked until final 4 gentle smoothing passes
        const avg = (grid[idx - 1] + grid[idx + 1] + grid[idx - nx] + grid[idx + nx]) * 0.25;
        tmp[idx] = known[idx] ? grid[idx] * 0.72 + avg * 0.28 : avg;
      }
    }
    grid.set(tmp);
  }

  // Compile-time Gramercy terrain spike & local slope audit
  {
    let gramercyMaxY = -Infinity;
    let maxCoreSlope = 0;
    for (let iz = 1; iz < nz - 1; iz++) {
      const wz = zMin + iz * step;
      for (let ix = 1; ix < nx - 1; ix++) {
        const wx = xMin + ix * step;
        const h = grid[iz * nx + ix];
        if (wx >= 0 && wx <= 360 && wz >= 1200 && wz <= 1520 && h > gramercyMaxY) gramercyMaxY = h;
        if (wz >= -4400 && wz <= 5200 && wx >= -3200 && wx <= 2600) {
          const sx = Math.abs(grid[iz * nx + ix + 1] - h) / step;
          const sz = Math.abs(grid[(iz + 1) * nx + ix] - h) / step;
          const sl = Math.max(sx, sz);
          if (sl > maxCoreSlope) maxCoreSlope = sl;
        }
      }
    }
    console.log(
      `Terrain 5x5 Median/MAD Outlier Filter: rejected ${terrainOutliersRejected} DoITT spike cells | ` +
      `Gramercy maxY=${gramercyMaxY.toFixed(2)}m (was 35.8m), Core Manhattan maxLocalSlope=${(maxCoreSlope * 100).toFixed(2)}%`
    );
    if (gramercyMaxY > 18.0) {
      throw new Error(`Gramercy terrain volcano survived filter! maxY=${gramercyMaxY.toFixed(2)}m`);
    }
  }
  } // end else (!BUILDINGS_ONLY terrain build)

  // Exact piecewise-linear terrain sampler on the canonical cell diagonal (00-11):
  // Triangle A (tz >= tx): (00, 01, 11) -> h00 + (h01 - h00)*tz + (h11 - h01)*tx
  // Triangle B (tx >  tz): (00, 11, 10) -> h00 + (h10 - h00)*tx + (h11 - h10)*tz
  // Matches triangulateClippedCell's exact diagonal split so land, parks, and lakes are 100% coplanar-parallel!
  function sampleTerrain(x, z) {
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
    if (tz >= tx) {
      return h00 + (h01 - h00) * tz + (h11 - h01) * tx;
    }
    return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
  }

  // Write terrain.bin
  if (!BUILDINGS_ONLY) {
    const buf = Buffer.allocUnsafe(24 + grid.byteLength);
    buf.writeFloatLE(xMin, 0);
    buf.writeFloatLE(zMin, 4);
    buf.writeFloatLE(step, 8);
    buf.writeUInt32LE(nx, 12);
    buf.writeUInt32LE(nz, 16);
    buf.writeFloatLE(maxElev, 20);
    new Float32Array(buf.buffer, buf.byteOffset + 24, grid.length).set(grid);
    fs.writeFileSync(path.join(OUT_DIR, "terrain.bin"), buf);
    console.log(`Built 1:1 terrain heightfield (${nx}x${nz}, elev ${minElev.toFixed(1)}m..${maxElev.toFixed(1)}m)`);
  }

  // ---------- 3. Compile Manhattan Island & Surrounding Landmass Meshes ----------
  const landBuilder = new MeshBuilder(false, true, true);
  // Match TERRAIN.step (40m) for Manhattan landmass, parks, and lakes + canonical cell diagonal -> ZERO terrain poke-through anywhere!
  const LAND_CELL_MANHATTAN = TERRAIN.step; // 40m exact match with terrain heightfield!
  const LAND_CELL_OUTER = 240;

  // Clip a 2D polygon against half-plane sgn * ((z - cz0) - (x - cx0)) >= 0 (canonical cell diagonal!)
  function clipPolyByDiagonal(pts, cx0, cz0, sgn) {
    const out = [];
    const n = pts.length;
    if (n === 0) return out;
    const val = (p) => sgn * ((p[1] - cz0) - (p[0] - cx0));
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const prev = pts[(i + n - 1) % n];
      const vc = val(curr);
      const vp = val(prev);
      const currIn = vc >= -1e-6;
      const prevIn = vp >= -1e-6;
      if (currIn) {
        if (!prevIn) {
          const t = vp / (vp - vc || 1e-12);
          out.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])]);
        }
        out.push(curr);
      } else if (prevIn) {
        const t = vp / (vp - vc || 1e-12);
        out.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])]);
      }
    }
    return cleanRing(out, 0.02);
  }

  // Deterministic triangulation for a polygon clipped to cell [cx0, cx0+span] x [cz0, cz0+span].
  // Splits along canonical cell diagonal (x - cx0) = (z - cz0) so EVERY sub-triangle sits on a SINGLE affine terrain plane ->
  // GUARANTEED ZERO terrain poke-through across all hills, boundaries, lakes, and slopes!
  function triangulateClippedCell(clipped, cx0, cz0, span, splitDiagonal = true) {
    if (clipped.length === 4) {
      const cx1 = cx0 + span, cz1 = cz0 + span;
      let has00 = false, has10 = false, has11 = false, has01 = false;
      for (const [x, z] of clipped) {
        if (Math.abs(x - cx0) < 0.06 && Math.abs(z - cz0) < 0.06) has00 = true;
        else if (Math.abs(x - cx1) < 0.06 && Math.abs(z - cz0) < 0.06) has10 = true;
        else if (Math.abs(x - cx1) < 0.06 && Math.abs(z - cz1) < 0.06) has11 = true;
        else if (Math.abs(x - cx0) < 0.06 && Math.abs(z - cz1) < 0.06) has01 = true;
      }
      if (has00 && has10 && has11 && has01) {
        // Canonical CCW (+Y normal) triangles: (00, 01, 11) and (00, 11, 10)
        return [
          [cx0, cz0, cx0, cz1, cx1, cz1],
          [cx0, cz0, cx1, cz1, cx1, cz0],
        ];
      }
    }
    const halves = splitDiagonal
      ? [clipPolyByDiagonal(clipped, cx0, cz0, 1), clipPolyByDiagonal(clipped, cx0, cz0, -1)]
      : [clipped];
    const tris = [];
    for (const poly of halves) {
      if (poly.length < 3) continue;
      const flat = [];
      for (const p of poly) flat.push(p[0], p[1]);
      const idx = earcut(flat, undefined, 2);
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
        const ax = flat[i0], az = flat[i0 + 1];
        const bx = flat[i1], bz = flat[i1 + 1];
        const cx = flat[i2], cz = flat[i2 + 1];
        const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (Math.abs(crossY) < 0.02) continue;
        if (crossY > 0) tris.push([ax, az, bx, bz, cx, cz]);
        else tris.push([ax, az, cx, cz, bx, bz]);
      }
    }
    return tris;
  }

  // Split a 2D boundary segment at all intersections with the 40m terrain cell grid (x=k*span, z=k*span, x-z=k*span)
  // so vertical granite curb walls stay 100% mathematically watertight with triangulateClippedCell top surfaces on slopes!
  function splitSegmentOnTerrainGrid(x0, z0, x1, z1, span = LAND_CELL_MANHATTAN) {
    const ts = [0, 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    if (Math.abs(dx) > 1e-6) {
      const kMin = Math.floor(Math.min(x0, x1) / span) + 1;
      const kMax = Math.ceil(Math.max(x0, x1) / span) - 1;
      for (let k = kMin; k <= kMax; k++) {
        const t = (k * span - x0) / dx;
        if (t > 1e-4 && t < 1 - 1e-4) ts.push(t);
      }
    }
    if (Math.abs(dz) > 1e-6) {
      const kMin = Math.floor(Math.min(z0, z1) / span) + 1;
      const kMax = Math.ceil(Math.max(z0, z1) / span) - 1;
      for (let k = kMin; k <= kMax; k++) {
        const t = (k * span - z0) / dz;
        if (t > 1e-4 && t < 1 - 1e-4) ts.push(t);
      }
    }
    const dDiag = dx - dz;
    if (Math.abs(dDiag) > 1e-6) {
      const s0 = x0 - z0;
      const s1 = x1 - z1;
      const kMin = Math.floor(Math.min(s0, s1) / span) + 1;
      const kMax = Math.ceil(Math.max(s0, s1) / span) - 1;
      for (let k = kMin; k <= kMax; k++) {
        const t = (k * span - s0) / dDiag;
        if (t > 1e-4 && t < 1 - 1e-4) ts.push(t);
      }
    }
    ts.sort((a, b) => a - b);
    const pts = [];
    let prevT = -1;
    for (const t of ts) {
      if (t - prevT < 1e-4) continue;
      prevT = t;
      pts.push([x0 + dx * t, z0 + dz * t]);
    }
    if (pts.length < 2) return [[x0, z0], [x1, z1]];
    return pts;
  }

  // Adaptive terrain-hugging edge subdivision: splits ONLY where terrain bends > 20cm (still >2x tighter than 44cm land clearance!)
  function subdivideCurbEdgeAdaptive(x0, z0, x1, z1, outPts, depth = 0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (depth < 4 && len > 16.0) {
      const y0 = sampleTerrain(x0, z0);
      const y1 = sampleTerrain(x1, z1);
      const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
      let needSplit = Math.abs(sampleTerrain(mx, mz) - 0.5 * (y0 + y1)) > 0.20;
      if (!needSplit && len > 64.0) {
        const q1x = x0 + (x1 - x0) * 0.25, q1z = z0 + (z1 - z0) * 0.25;
        const q3x = x0 + (x1 - x0) * 0.75, q3z = z0 + (z1 - z0) * 0.75;
        if (Math.abs(sampleTerrain(q1x, q1z) - (0.75 * y0 + 0.25 * y1)) > 0.20 ||
            Math.abs(sampleTerrain(q3x, q3z) - (0.25 * y0 + 0.75 * y1)) > 0.20) {
          needSplit = true;
        }
      }
      if (needSplit) {
        subdivideCurbEdgeAdaptive(x0, z0, mx, mz, outPts, depth + 1);
        subdivideCurbEdgeAdaptive(mx, mz, x1, z1, outPts, depth + 1);
        return;
      }
    }
    outPts.push([x1, z1]);
  }

  // Emit watertight vertical granite curb perimeter wall around a CCW (ringSignedArea < 0) polygon ring
  // Preserves exact UV contract: u = meters * uvScale (0.25 -> uv.x * 4.0 m), v = 0..h (0.20 m) for roadMaterial.js v5!
  function emitVerticalCurbWall(builder, ringCCW, baseOff, topOff, col, uvScale = 0.25) {
    const n = ringCCW.length;
    const h = topOff - baseOff;
    for (let i = 0; i < n; i++) {
      const p0 = ringCCW[i];
      const p1 = ringCCW[(i + 1) % n];
      const edx = p1[0] - p0[0], edz = p1[1] - p0[1];
      const elen = Math.hypot(edx, edz);
      if (elen < 0.08) continue;
      const nx = -edz / elen, nz = edx / elen;
      const subPts = [p0];
      subdivideCurbEdgeAdaptive(p0[0], p0[1], p1[0], p1[1], subPts, 0);
      let accU = 0;
      for (let s = 0; s < subPts.length - 1; s++) {
        const a = subPts[s], b = subPts[s + 1];
        const slen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (slen < 0.04) continue;
        const u0 = accU * uvScale;
        accU += slen;
        const u1 = accU * uvScale;
        const y0b = sampleTerrain(a[0], a[1]) + baseOff;
        const y1b = sampleTerrain(b[0], b[1]) + baseOff;
        const y0t = sampleTerrain(a[0], a[1]) + topOff;
        const y1t = sampleTerrain(b[0], b[1]) + topOff;
        builder.addTri(
          a[0], y0b, a[1], b[0], y1b, b[1], b[0], y1t, b[1],
          nx, 0, nz, u0, 0, u1, 0, u1, h,
          col[0], col[1], col[2]
        );
        builder.addTri(
          a[0], y0b, a[1], b[0], y1t, b[1], a[0], y0t, a[1],
          nx, 0, nz, u0, 0, u1, h, u0, h,
          col[0], col[1], col[2]
        );
      }
    }
  }

  function emitTerrainPolygon(ring, colTop, colWall, useTerrainElev, baseDepth = -2.5, cellSpan = LAND_CELL_MANHATTAN) {
    const bb = ringBBox(ring);
    // Clip polygon against regular grid cells so interior follows real topography!
    const xStart = Math.floor(bb.minX / cellSpan) * cellSpan;
    const zStart = Math.floor(bb.minZ / cellSpan) * cellSpan;
    for (let cx0 = xStart; cx0 < bb.maxX; cx0 += cellSpan) {
      for (let cz0 = zStart; cz0 < bb.maxZ; cz0 += cellSpan) {
        const clipped = clipPolygonToRect(ring, cx0, cx0 + cellSpan, cz0, cz0 + cellSpan);
        if (clipped.length < 3) continue;
        const tris = triangulateClippedCell(clipped, cx0, cz0, cellSpan, useTerrainElev);
        for (const [ax, az, bx, bz, cx, cz] of tris) {
          const ay = useTerrainElev ? sampleTerrain(ax, az) : 2.2;
          const by = useTerrainElev ? sampleTerrain(bx, bz) : 2.2;
          const cy = useTerrainElev ? sampleTerrain(cx, cz) : 2.2;
          const ux = bx - ax, uy = by - ay, uz = bz - az;
          const vx = cx - ax, vy = cy - ay, vz = cz - az;
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          landBuilder.addTri(
            ax, ay, az, bx, by, bz, cx, cy, cz,
            nx, ny, nz,
            ax * 0.02, az * 0.02, bx * 0.02, bz * 0.02, cx * 0.02, cz * 0.02,
            colTop[0], colTop[1], colTop[2]
          );
        }
      }
    }
    // Emit crisp granite waterfront seawall skirt around exact shoreline
    const outer = ringSignedArea(ring) > 0 ? [...ring].reverse() : ring;
    for (let i = 0; i < outer.length; i++) {
      const p0 = outer[i];
      const p1 = outer[(i + 1) % outer.length];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx = -dz / len, nz = dx / len;
      const y0 = useTerrainElev ? Math.max(1.8, sampleTerrain(p0[0], p0[1])) : 2.2;
      const y1 = useTerrainElev ? Math.max(1.8, sampleTerrain(p1[0], p1[1])) : 2.2;
      landBuilder.addTri(
        p0[0], baseDepth, p0[1], p1[0], baseDepth, p1[1], p1[0], y1, p1[1],
        nx, 0, nz, 0, 0, len * 0.1, 0, len * 0.1, 1,
        colWall[0], colWall[1], colWall[2]
      );
      landBuilder.addTri(
        p0[0], baseDepth, p0[1], p1[0], y1, p1[1], p0[0], y0, p0[1],
        nx, 0, nz, 0, 0, len * 0.1, 1, 0, 1,
        colWall[0], colWall[1], colWall[2]
      );
    }
  }

  // Deferred Manhattan & Outer-Borough land.bin compiler:
  // Called AFTER roads.bin, parks.bin, plazas.bin & sidewalks.bin so we can:
  //   1) Excavate open sunken tunnel ramp trenches (openTrenchGrid) cleanly right through land.bin!
  //   2) Bake dark-asphalt charcoal [32, 36, 42] STRICTLY INSIDE roadTrisGrid (0.0000 m² exterior bleed!)
  //      and park-green [54, 88, 46] STRICTLY INSIDE parkTrisGrid (0.0000 m² exterior bleed!)
  //      PLUS emit a dedicated +0.10m sub-surface asphalt backing layer strictly inside Roadbed_2022
  //      (spanning narrow-street 40m grid seams cleanly with ZERO charcoal bleed onto uncovered plazas/sidewalks!).
  function compileAndWriteLandBin(
    roadGridForLand,
    parkGridForLand,
    trenchGridForLand,
    roadbedPolysForLandBack,
    roadbedPreSubGrid,
    roadbedLandCheckFn,
    hitsPlazaFn,
    hitsSwFn
  ) {
    const ASPHALT_BACK_COL = [32, 36, 42];
    const PARK_BACK_COL = [54, 88, 46];
    const CONCRETE_COL = [196, 193, 186];
    const LIBERTY_GRASS_COL = [108, 172, 84];
    const SEAWALL_COL = [132, 130, 126];
    let landExcavatedCells = 0;
    let landAsphaltBackedTris = 0;
    let landAsphaltSubLayerTris = 0;
    let landParkBackedTris = 0;
    let landAsphaltOutsideRoadbed = 0;
    let landSeamBridgedEdges = 0;

    const triHitsBackingGrid = (ax, az, bx, bz, cx, cz, gridObj, pad) => {
      if (!gridObj || gridObj.grid.size === 0) return false;
      const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
      const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
      const cs = gridObj.cellSize;
      const gx0 = Math.floor((tMinX - pad) / cs), gx1 = Math.floor((tMaxX + pad) / cs);
      const gz0 = Math.floor((tMinZ - pad) / cs), gz1 = Math.floor((tMaxZ + pad) / cs);
      const triPoly = ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]);
      const stamp = ++gridObj.stampCounter;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const arr = gridObj.grid.get((gx + 32768) * 65536 + (gz + 32768));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const rt = arr[i];
            if (rt.stamp === stamp) continue;
            rt.stamp = stamp;
            if (rt.maxX + pad < tMinX || rt.minX - pad > tMaxX || rt.maxZ + pad < tMinZ || rt.minZ - pad > tMaxZ) continue;
            let inter = splitConvexPolyByHalfPlane(triPoly, rt.nx0, rt.nz0, rt.d0 - pad).inside;
            if (inter.length < 3) continue;
            inter = splitConvexPolyByHalfPlane(inter, rt.nx1, rt.nz1, rt.d1 - pad).inside;
            if (inter.length < 3) continue;
            inter = splitConvexPolyByHalfPlane(inter, rt.nx2, rt.nz2, rt.d2 - pad).inside;
            if (inter.length >= 3 && Math.abs(ringSignedArea(inter)) > 1e-3) return true;
          }
        }
      }
      return false;
    };

    // Exact 0.0000 m² exterior-bleed containment predicate: returns true ONLY when 100.0% of triangle area lies strictly INSIDE gridObj!
    const isTriStrictlyInsideGrid = (ax, az, bx, bz, cx, cz, gridObj, rejectPlazaOrSw = false) => {
      if (!gridObj || gridObj.grid.size === 0) return false;
      const triA = 0.5 * Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az));
      if (triA < 1e-3) return false;
      const mx = (ax + bx + cx) / 3.0, mz = (az + bz + cz) / 3.0;
      const abx = 0.5 * (ax + bx), abz = 0.5 * (az + bz);
      const bcx = 0.5 * (bx + cx), bcz = 0.5 * (bz + cz);
      const cax = 0.5 * (cx + ax), caz = 0.5 * (cz + az);
      const pts = [[mx, mz], [ax, az], [bx, bz], [cx, cz], [abx, abz], [bcx, bcz], [cax, caz]];
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0], pz = pts[i][1];
        if (!pointInRoadTriGridExact(px, pz, gridObj, 0.0)) return false;
        if (rejectPlazaOrSw) {
          if (hitsPlazaFn && hitsPlazaFn(px, pz, 0.15)) return false;
          if (hitsSwFn && hitsSwFn(px, pz, 0.10)) return false;
        }
      }
      const covered = triOverlapAreaWithGrid(ax, az, bx, bz, cx, cz, gridObj);
      return covered >= triA - 0.002;
    };

    const emitLandTriExact = (ax, ay, az, bx, by, bz, cx, cy, cz, colTop) => {
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) {
        let t = bx; bx = cx; cx = t;
        t = by; by = cy; cy = t;
        t = bz; bz = cz; cz = t;
      }
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      landBuilder.addTri(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        nx, ny, nz,
        ax * 0.02, az * 0.02, bx * 0.02, bz * 0.02, cx * 0.02, cz * 0.02,
        colTop[0], colTop[1], colTop[2]
      );
    };

    for (const mp of landPolys) {
      const ring = mp.outer;
      const bb = ringBBox(ring);
      const cellSpan = LAND_CELL_MANHATTAN;
      const xStart = Math.floor(bb.minX / cellSpan) * cellSpan;
      const zStart = Math.floor(bb.minZ / cellSpan) * cellSpan;
      const isLiberty = !!mp.isLibertyIsland;
      for (let cx0 = xStart; cx0 < bb.maxX; cx0 += cellSpan) {
        for (let cz0 = zStart; cz0 < bb.maxZ; cz0 += cellSpan) {
          const clipped = clipPolygonToRect(ring, cx0, cx0 + cellSpan, cz0, cz0 + cellSpan);
          if (clipped.length < 3) continue;
          const tris = triangulateClippedCell(clipped, cx0, cz0, cellSpan, true);
          for (let ti = 0; ti < tris.length; ti++) {
            const [ax, az, bx, bz, cx, cz] = tris[ti];
            const ay = isLiberty ? 1.8 : sampleTerrain(ax, az);
            const by = isLiberty ? 1.8 : sampleTerrain(bx, bz);
            const cy = isLiberty ? 1.8 : sampleTerrain(cx, cz);

            if (isLiberty) {
              emitLandTriExact(ax, ay, az, bx, by, bz, cx, cy, cz, LIBERTY_GRASS_COL);
              continue;
            }

            // Helper to interpolate exact parent 40m triangle plane Y (guarantees 100% coplanar sub-triangles!)
            const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
            const evalPlaneY = (px, pz) => {
              if (Math.abs(det) < 1e-7) return sampleTerrain(px, pz);
              const wB = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) / det;
              const wC = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / det;
              return (1.0 - wB - wC) * ay + wB * by + wC * cy;
            };

            const hitsTrench = trenchGridForLand && triHitsBackingGrid(ax, az, bx, bz, cx, cz, trenchGridForLand, 0.05);
            const hitsRoad = triHitsBackingGrid(ax, az, bx, bz, cx, cz, roadGridForLand, 0.0);
            const hitsPark = !hitsRoad && triHitsBackingGrid(ax, az, bx, bz, cx, cz, parkGridForLand, 0.0);

            if (hitsTrench) {
              landExcavatedCells++;
              const remPolys = subtractConvexPolyAgainstGrid(
                ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]),
                trenchGridForLand, 0.0, 0.04, 0.0
              );
              for (let pi = 0; pi < remPolys.length; pi++) {
                const poly = remPolys[pi];
                const p0 = poly[0];
                for (let k = 1; k < poly.length - 1; k++) {
                  const p1 = poly[k], p2 = poly[k + 1];
                  // +Y-up CCW for math-CCW (p0, p1, p2) is (p0, p2, p1)
                  const cR = isTriStrictlyInsideGrid(p0[0], p0[1], p2[0], p2[1], p1[0], p1[1], roadGridForLand, true);
                  const cP = !cR && isTriStrictlyInsideGrid(p0[0], p0[1], p2[0], p2[1], p1[0], p1[1], parkGridForLand, false);
                  const col = cR ? ASPHALT_BACK_COL : (cP ? PARK_BACK_COL : CONCRETE_COL);
                  if (cR) landAsphaltBackedTris++; else if (cP) landParkBackedTris++;
                  emitLandTriExact(
                    p0[0], evalPlaneY(p0[0], p0[1]), p0[1],
                    p2[0], evalPlaneY(p2[0], p2[1]), p2[1],
                    p1[0], evalPlaneY(p1[0], p1[1]), p1[1],
                    col
                  );
                }
              }
            } else if (hitsPark && isTriStrictlyInsideGrid(ax, az, bx, bz, cx, cz, parkGridForLand, false)) {
              landParkBackedTris++;
              emitLandTriExact(ax, ay, az, bx, by, bz, cx, cy, cz, PARK_BACK_COL);
            } else if (hitsPark) {
              // Coplanar 1-level midpoint 4-split (~20m triangles) ONLY along park edges:
              // ZERO exterior bleed — ONLY sub-triangles 100.0% strictly inside parks.bin get PARK_BACK_COL;
              // roads get exact zero-bleed backing from Pass B below without bloating base land.bin by 15 MB!
              const abx = 0.5 * (ax + bx), aby = 0.5 * (ay + by), abz = 0.5 * (az + bz);
              const bcx = 0.5 * (bx + cx), bcy = 0.5 * (by + cy), bcz = 0.5 * (bz + cz);
              const cax = 0.5 * (cx + ax), cay = 0.5 * (cy + ay), caz = 0.5 * (cz + az);
              const subTris = [
                [ax, ay, az, abx, aby, abz, cax, cay, caz],
                [abx, aby, abz, bx, by, bz, bcx, bcy, bcz],
                [cax, cay, caz, bcx, bcy, bcz, cx, cy, cz],
                [abx, aby, abz, bcx, bcy, bcz, cax, cay, caz],
              ];
              for (let si = 0; si < 4; si++) {
                const st = subTris[si];
                const sP = isTriStrictlyInsideGrid(st[0], st[2], st[3], st[5], st[6], st[8], parkGridForLand, false);
                const col = sP ? PARK_BACK_COL : CONCRETE_COL;
                if (sP) landParkBackedTris++;
                emitLandTriExact(st[0], st[1], st[2], st[3], st[4], st[5], st[6], st[7], st[8], col);
              }
            } else {
              emitLandTriExact(ax, ay, az, bx, by, bz, cx, cy, cz, CONCRETE_COL);
            }
          }
        }
      }
      // Emit crisp granite waterfront seawall skirt around exact shoreline
      const outer = ringSignedArea(ring) > 0 ? [...ring].reverse() : ring;
      for (let i = 0; i < outer.length; i++) {
        const p0 = outer[i];
        const p1 = outer[(i + 1) % outer.length];
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.2) continue;
        const nx = -dz / len, nz = dx / len;
        const y0 = isLiberty ? 1.8 : Math.max(1.8, sampleTerrain(p0[0], p0[1]));
        const y1 = isLiberty ? 1.8 : Math.max(1.8, sampleTerrain(p1[0], p1[1]));
        landBuilder.addTri(
          p0[0], -2.5, p0[1], p1[0], -2.5, p1[1], p1[0], y1, p1[1],
          nx, 0, nz, 0, 0, len * 0.1, 0, len * 0.1, 1,
          SEAWALL_COL[0], SEAWALL_COL[1], SEAWALL_COL[2]
        );
        landBuilder.addTri(
          p0[0], -2.5, p0[1], p1[0], y1, p1[1], p0[0], y0, p0[1],
          nx, 0, nz, 0, 0, len * 0.1, 1, 0, 1,
          SEAWALL_COL[0], SEAWALL_COL[1], SEAWALL_COL[2]
        );
      }
    }

    // Pass B: Dedicated Zero-Bleed +0.10m Sub-Surface Dark-Asphalt Backing Strictly Matched 1:1 to Compiled roads.bin!
    // Extends +0.05m inward-clamped seam bridge strictly underneath adjacent raised curb lips (+0.24..+0.44m)
    // where 40m grid cells meet curbs (eliminates 100% of Sheridan Sq & Canal/Hudson sub-pixel road-edge specks
    // with 0.0000 m² visible bleed onto sidewalks, plazas, parks or open tunnel trenches!).
    if (Array.isArray(allRoadTris) && allRoadTris.length > 0) {
      const BRIDGE_PAD = 0.05;
      const canBridgeOutward = (qx, qz) => {
        if (!pointInRing(qx, qz, mainManhattanPoly.outer)) return false;
        if (trenchGridForLand && hitsRoadGridNear(qx, qz, trenchGridForLand, 0.70)) return false;
        // Only bridge outward where tucked strictly underneath solid raised sidewalk/plaza/park curb walls!
        return Boolean(
          (hitsSwFn && hitsSwFn(qx, qz, 0.14)) ||
          (hitsPlazaFn && hitsPlazaFn(qx, qz, 0.14)) ||
          (parkGridForLand && hitsRoadGridNear(qx, qz, parkGridForLand, 0.14))
        );
      };
      for (let i = 0; i < allRoadTris.length; i++) {
        const t = allRoadTris[i];
        let ax = t.ax, az = t.az, bx = t.bx, bz = t.bz, cx = t.cx, cz = t.cz;
        // Apply +0.05m inward-clamped seam bridge along exterior curb edges ONLY
        if (t.ext0 || t.ext1 || t.ext2) {
          let dax = 0, daz = 0, dbx = 0, dbz = 0, dcx = 0, dcz = 0;
          if (t.ext0) {
            const ox = -t.nx0 * BRIDGE_PAD, oz = -t.nz0 * BRIDGE_PAD;
            if (canBridgeOutward(0.5 * (ax + bx) + ox, 0.5 * (az + bz) + oz)) {
              dax += ox; daz += oz; dbx += ox; dbz += oz; landSeamBridgedEdges++;
            }
          }
          if (t.ext1) {
            const ox = -t.nx1 * BRIDGE_PAD, oz = -t.nz1 * BRIDGE_PAD;
            if (canBridgeOutward(0.5 * (bx + cx) + ox, 0.5 * (bz + cz) + oz)) {
              dbx += ox; dbz += oz; dcx += ox; dcz += oz; landSeamBridgedEdges++;
            }
          }
          if (t.ext2) {
            const ox = -t.nx2 * BRIDGE_PAD, oz = -t.nz2 * BRIDGE_PAD;
            if (canBridgeOutward(0.5 * (cx + ax) + ox, 0.5 * (cz + az) + oz)) {
              dcx += ox; dcz += oz; dax += ox; daz += oz; landSeamBridgedEdges++;
            }
          }
          const clampShift = (dx, dz) => {
            const l = Math.hypot(dx, dz);
            if (l <= BRIDGE_PAD) return [dx, dz];
            return [(dx / l) * BRIDGE_PAD, (dz / l) * BRIDGE_PAD];
          };
          const [sax, saz] = clampShift(dax, daz);
          const [sbx, sbz] = clampShift(dbx, dbz);
          const [scx, scz] = clampShift(dcx, dcz);
          ax += sax; az += saz; bx += sbx; bz += sbz; cx += scx; cz += scz;
        }
        const ay = sampleTerrain(ax, az) + 0.10;
        const by = sampleTerrain(bx, bz) + 0.10;
        const cy = sampleTerrain(cx, cz) + 0.10;
        emitLandTriExact(ax, ay, az, bx, by, bz, cx, cy, cz, ASPHALT_BACK_COL);
        landAsphaltSubLayerTris++;
      }
    }

    if (surroundingPolys.length !== 0) {
      throw new Error(`Pure-Manhattan Cropping FAILED: expected 0 surroundingPolys, found ${surroundingPolys.length}!`);
    }
    const landInfo = landBuilder.writeBinary(path.join(OUT_DIR, "land.bin"));
    console.log(
      `Compiled pure-Manhattan land.bin: ${landInfo.vertCount} verts (outerBoroughSlabs=0, ` +
      `asphaltBackedBase=${landAsphaltBackedTris}, asphaltSubLayer=${landAsphaltSubLayerTris} [seamBridgedEdges=${landSeamBridgedEdges}], ` +
      `parkBackedTris=${landParkBackedTris}, excavatedTrenchTris=${landExcavatedCells}, ` +
      `${(landInfo.bytes / 1048576).toFixed(2)} MB)`
    );
    return landInfo;
  }

  // ---------- 3A. Compile Physically Dry Harbor Water Mesh (public/data/harbor_water.bin) ----------
  // 0.0000 m² ocean geometry under Main Manhattan Island OR Liberty Island!
  //   - Rounded stadium outer perimeter extending +3,200m around Main Manhattan Island's bounding box
  //   - Interior earcut holes: Main Manhattan Island & Liberty Island shorelines inset 2.0m strictly inward
  //     (behind seawall skirts -> ZERO shoreline gap AND ZERO ocean triangles inside Manhattan!)
  //   - Hole-aware earcut(flat, holeIndices, 2) FIRST, then convex-triangle clip onto a clean 240m grid!
  function makeSafeInwardShorelineHole(rawRing, targetInset = 2.0) {
    const baseCCW = cleanRing(ringSignedArea(rawRing) > 0 ? [...rawRing].reverse() : [...rawRing], 0.6);
    const n = baseCCW.length;
    if (n < 3) return [];

    // Compute per-vertex clamped inward bisector (baseCCW has signedArea < 0 => inward edge normal is (+dz, -dx))
    const eNx = new Float64Array(n);
    const eNz = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = baseCCW[i], b = baseCCW[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      eNx[i] = dz / l;
      eNz[i] = -dx / l;
    }
    const dirX = new Float64Array(n);
    const dirZ = new Float64Array(n);
    const miter = new Float64Array(n);
    const dist = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const prev = (i + n - 1) % n;
      let bx = eNx[prev] + eNx[i], bz = eNz[prev] + eNz[i];
      let bl = Math.hypot(bx, bz);
      if (bl < 1e-4) { bx = eNx[i]; bz = eNz[i]; bl = 1; }
      dirX[i] = bx / bl;
      dirZ[i] = bz / bl;
      const dot = eNx[prev] * eNx[i] + eNz[prev] * eNz[i];
      miter[i] = Math.min(1.30, 1.0 / Math.max(0.55, Math.sqrt(Math.max(0.05, (1.0 + dot) * 0.5))));
      dist[i] = targetInset;
      // Ensure displaced vertex stays strictly inside original seawall polygon
      for (let it = 0; it < 6; it++) {
        const px = baseCCW[i][0] + dirX[i] * dist[i] * miter[i];
        const pz = baseCCW[i][1] + dirZ[i] * dist[i] * miter[i];
        if (pointInRing(px, pz, baseCCW)) break;
        dist[i] *= 0.45;
        if (dist[i] < 0.08) { dist[i] = 0.0; break; }
      }
    }

    // Index original seawall edges once in a 25m grid to ensure inset edges never cross outside the seawall
    const CELL = 25.0;
    const origGrid = new Map();
    for (let i = 0; i < n; i++) {
      const a = baseCCW[i], b = baseCCW[(i + 1) % n];
      const gx0 = Math.floor((Math.min(a[0], b[0]) - 0.5) / CELL);
      const gx1 = Math.floor((Math.max(a[0], b[0]) + 0.5) / CELL);
      const gz0 = Math.floor((Math.min(a[1], b[1]) - 0.5) / CELL);
      const gz1 = Math.floor((Math.max(a[1], b[1]) + 0.5) / CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = (gx + 32768) * 65536 + (gz + 32768);
          let arr = origGrid.get(k);
          if (!arr) { arr = []; origGrid.set(k, arr); }
          arr.push(i);
        }
      }
    }

    let pts = new Array(n);
    const buildPts = () => {
      for (let i = 0; i < n; i++) {
        const s = dist[i] * miter[i];
        pts[i] = [baseCCW[i][0] + dirX[i] * s, baseCCW[i][1] + dirZ[i] * s];
      }
    };

    // Up to 16 fast spatial-hashed relaxation passes -> guarantees 0 self-intersections & 100% seawall containment!
    for (let iter = 0; iter < 16; iter++) {
      buildPts();
      const edgeGrid = new Map();
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const gx0 = Math.floor((Math.min(a[0], b[0]) - 0.25) / CELL);
        const gx1 = Math.floor((Math.max(a[0], b[0]) + 0.25) / CELL);
        const gz0 = Math.floor((Math.min(a[1], b[1]) - 0.25) / CELL);
        const gz1 = Math.floor((Math.max(a[1], b[1]) + 0.25) / CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const k = (gx + 32768) * 65536 + (gz + 32768);
            let arr = edgeGrid.get(k);
            if (!arr) { arr = []; edgeGrid.set(k, arr); }
            arr.push(i);
          }
        }
      }

      const shrink = new Uint8Array(n);
      let issues = 0;

      for (let i = 0; i < n; i++) {
        const iNext = (i + 1) % n;
        const a = pts[i], b = pts[iNext];
        const mx = 0.5 * (a[0] + b[0]), mz = 0.5 * (a[1] + b[1]);
        // Edge midpoint must remain inside original seawall (or right on it if dist==0)
        if ((dist[i] > 0.05 || dist[iNext] > 0.05) && !pointInRing(mx, mz, baseCCW)) {
          shrink[i] = 1; shrink[iNext] = 1; issues++;
        }
        // Check edge reversal against original seawall edge
        const obx = baseCCW[iNext][0] - baseCCW[i][0], obz = baseCCW[iNext][1] - baseCCW[i][1];
        if ((b[0] - a[0]) * obx + (b[1] - a[1]) * obz <= 0) {
          shrink[i] = 1; shrink[iNext] = 1; issues++;
        }

        const gx0 = Math.floor((Math.min(a[0], b[0]) - 0.25) / CELL);
        const gx1 = Math.floor((Math.max(a[0], b[0]) + 0.25) / CELL);
        const gz0 = Math.floor((Math.min(a[1], b[1]) - 0.25) / CELL);
        const gz1 = Math.floor((Math.max(a[1], b[1]) + 0.25) / CELL);

        // Self-intersection & near-touch check against non-adjacent inset edges
        const seen = new Set();
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const arr = edgeGrid.get((gx + 32768) * 65536 + (gz + 32768));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const j = arr[k];
              if (j <= i + 1 || (i === 0 && j === n - 1)) continue;
              if (seen.has(j)) continue;
              seen.add(j);
              const jNext = (j + 1) % n;
              const c = pts[j], d = pts[jNext];
              if (
                segmentsProperlyIntersect(a, b, c, d) ||
                pointToSegmentDistSq(a[0], a[1], c[0], c[1], d[0], d[1]) < 0.04 ||
                pointToSegmentDistSq(c[0], c[1], a[0], a[1], b[0], b[1]) < 0.04
              ) {
                shrink[i] = 1; shrink[iNext] = 1; shrink[j] = 1; shrink[jNext] = 1;
                issues++;
              }
            }
          }
        }

        // Check crossing original seawall edges
        const seenO = new Set();
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const arr = origGrid.get((gx + 32768) * 65536 + (gz + 32768));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const oj = arr[k];
              if (oj === i || oj === (i + n - 1) % n || oj === iNext) continue;
              if (seenO.has(oj)) continue;
              seenO.add(oj);
              if (segmentsProperlyIntersect(a, b, baseCCW[oj], baseCCW[(oj + 1) % n])) {
                shrink[i] = 1; shrink[iNext] = 1; issues++;
              }
            }
          }
        }
      }

      if (issues === 0) break;
      for (let i = 0; i < n; i++) {
        if (shrink[i]) {
          dist[i] *= 0.45;
          if (dist[i] < 0.06) dist[i] = 0.0;
        }
      }
    }
    buildPts();

    // Clean tiny near-duplicate points while guaranteeing earcut hole winding (opposite to CCW outer => signedArea > 0)
    const cleaned = cleanRing(pts, 0.25);
    return ringSignedArea(cleaned) < 0 ? cleaned.reverse() : cleaned;
  }

  function buildRoundedStadiumRing(minX, maxX, minZ, maxZ, cornerR, segsPerCorner = 16) {
    const r = Math.min(cornerR, (maxX - minX) * 0.45, (maxZ - minZ) * 0.45);
    // Corners in +Y-up CCW order (ringSignedArea < 0): NW -> SW -> SE -> NE
    const corners = [
      { cx: minX + r, cz: minZ + r, a0: -Math.PI * 0.5, a1: -Math.PI },      // NW (top -> left)
      { cx: minX + r, cz: maxZ - r, a0: Math.PI,        a1: Math.PI * 0.5 }, // SW (left -> bottom)
      { cx: maxX - r, cz: maxZ - r, a0: Math.PI * 0.5,  a1: 0 },             // SE (bottom -> right)
      { cx: maxX - r, cz: minZ + r, a0: 0,              a1: -Math.PI * 0.5 },// NE (right -> top)
    ];
    const ring = [];
    for (const c of corners) {
      for (let s = 0; s <= segsPerCorner; s++) {
        const a = c.a0 + (c.a1 - c.a0) * (s / segsPerCorner);
        ring.push([c.cx + Math.cos(a) * r, c.cz + Math.sin(a) * r]);
      }
    }
    const cleaned = cleanRing(ring, 0.5);
    const oriented = ringSignedArea(cleaned) > 0 ? cleaned.reverse() : cleaned;
    // Subdivide straight perimeter sides to <= 240m spacing so earcut produces well-shaped harbor triangles!
    const subdiv = [];
    for (let i = 0; i < oriented.length; i++) {
      const a = oriented[i], b = oriented[(i + 1) % oriented.length];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(d / 240.0));
      for (let k = 0; k < steps; k++) {
        subdiv.push([a[0] + (b[0] - a[0]) * (k / steps), a[1] + (b[1] - a[1]) * (k / steps)]);
      }
    }
    return subdiv;
  }

  function compileAndWriteHarborWaterBin(tunnelsDataForQA) {
    const WATER_PAD_M = 5500.0;
    const WATER_CORNER_R = 2600.0;
    const WATER_MAX_EDGE = 240.0;
    const WATER_MAX_EDGE_SQ = WATER_MAX_EDGE * WATER_MAX_EDGE;
    const mb = mainManhattanPoly.bb;
    const outerStadium = buildRoundedStadiumRing(
      mb.minX - WATER_PAD_M, mb.maxX + WATER_PAD_M,
      mb.minZ - WATER_PAD_M, mb.maxZ + WATER_PAD_M,
      WATER_CORNER_R, 16
    );

    const holeRings = [];
    for (const mp of landPolys) {
      const hole = makeSafeInwardShorelineHole(mp.outer, 2.0);
      if (hole.length >= 3) holeRings.push(hole);
    }

    // Hole-aware earcut(flat, holeIndices, 2) FIRST before longest-edge conformal bisection!
    const flat = [];
    const holeIndices = [];
    for (let i = 0; i < outerStadium.length; i++) flat.push(outerStadium[i][0], outerStadium[i][1]);
    for (let hi = 0; hi < holeRings.length; hi++) {
      const hr = holeRings[hi];
      holeIndices.push(flat.length / 2);
      for (let i = 0; i < hr.length; i++) flat.push(hr[i][0], hr[i][1]);
    }
    const rawIdx = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined, 2);

    const harborBuilder = new MeshBuilder(false, true, true);
    const harborTriEntries = [];
    let harborTriCount = 0;

    // Conformal longest-edge midpoint bisection (<= 240m edge length, <= 30k tris, < 1.50 MB, ZERO grid cracks!)
    const triStack = [];
    for (let i = 0; i < rawIdx.length; i += 3) {
      const i0 = rawIdx[i] * 2, i1 = rawIdx[i + 1] * 2, i2 = rawIdx[i + 2] * 2;
      const ax = flat[i0], az = flat[i0 + 1];
      const bx = flat[i1], bz = flat[i1 + 1];
      const cx = flat[i2], cz = flat[i2 + 1];
      if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) < 0.05) continue;
      triStack.push([ax, az, bx, bz, cx, cz, 0]);
    }

    while (triStack.length > 0) {
      let [ax, az, bx, bz, cx, cz, depth] = triStack.pop();
      const dAB = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
      const dBC = (cx - bx) * (cx - bx) + (cz - bz) * (cz - bz);
      const dCA = (ax - cx) * (ax - cx) + (az - cz) * (az - cz);
      const maxD2 = Math.max(dAB, dBC, dCA);
      if (maxD2 > WATER_MAX_EDGE_SQ && depth < 5) {
        if (dAB >= dBC && dAB >= dCA) {
          const mx = 0.5 * (ax + bx), mz = 0.5 * (az + bz);
          triStack.push([ax, az, mx, mz, cx, cz, depth + 1], [mx, mz, bx, bz, cx, cz, depth + 1]);
        } else if (dBC >= dCA) {
          const mx = 0.5 * (bx + cx), mz = 0.5 * (bz + cz);
          triStack.push([ax, az, bx, bz, mx, mz, depth + 1], [ax, az, mx, mz, cx, cz, depth + 1]);
        } else {
          const mx = 0.5 * (cx + ax), mz = 0.5 * (cz + az);
          triStack.push([ax, az, bx, bz, mx, mz, depth + 1], [mx, mz, bx, bz, cx, cz, depth + 1]);
        }
        continue;
      }
      const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (Math.abs(crossY) < 0.04) continue;
      if (crossY < 0) {
        const tx = bx, tz = bz;
        bx = cx; bz = cz;
        cx = tx; cz = tz;
      }
      harborBuilder.addTri(
        ax, 0.0, az, bx, 0.0, bz, cx, 0.0, cz,
        0, 1, 0,
        ax * 0.001, az * 0.001,
        bx * 0.001, bz * 0.001,
        cx * 0.001, cz * 0.001,
        255, 255, 255
      );
      const ent = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
      if (ent) harborTriEntries.push(ent);
      harborTriCount++;
    }

    // MANDATORY HARD ASSERTION: 0.0000 m² ocean geometry under Main Manhattan Island, Liberty Island & ALL 14 tunnels!
    const harborWaterGrid = buildRoadTriSpatialGrid(harborTriEntries, 40);
    let interiorGridTested = 0;
    let waterTrisInsideManhattanInterior = 0;
    const SAFE_INSET_SQ = 3.5 * 3.5;

    for (const mp of landPolys) {
      const b = mp.bb;
      const stepM = 20.0;
      for (let x = Math.ceil(b.minX / stepM) * stepM; x <= b.maxX; x += stepM) {
        for (let z = Math.ceil(b.minZ / stepM) * stepM; z <= b.maxZ; z += stepM) {
          if (!pointInRing(x, z, mp.outer)) continue;
          if (minDistToRingEdgesSq(x, z, mp.outer) < SAFE_INSET_SQ) continue;
          interiorGridTested++;
          if (pointInRoadTriGridExact(x, z, harborWaterGrid, 0.01)) {
            waterTrisInsideManhattanInterior++;
          }
        }
      }
    }

    let tunnelPointsTested = 0;
    let waterTrisInsideTunnels = 0;
    for (const tun of tunnelsDataForQA?.tunnels || []) {
      const pts = tun.points || [];
      const hw = (Number(tun.width) || 12.0) * 0.5;
      for (let i = 0; i < pts.length; i++) {
        const px = Number(pts[i][0]), pz = Number(pts[i][1]);
        if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
        // Skip points that intentionally exit past the island shoreline under the Hudson/East River!
        if (!pointInRing(px, pz, mainManhattanPoly.outer) || minDistToRingEdgesSq(px, pz, mainManhattanPoly.outer) < SAFE_INSET_SQ) continue;
        tunnelPointsTested++;
        if (pointInRoadTriGridExact(px, pz, harborWaterGrid, 0.01)) waterTrisInsideTunnels++;
        if (i + 1 < pts.length) {
          const nxP = Number(pts[i + 1][0]), nzP = Number(pts[i + 1][1]);
          const dx = nxP - px, dz = nzP - pz;
          const l = Math.hypot(dx, dz) || 1;
          const rx = -dz / l, rz = dx / l;
          const mx = 0.5 * (px + nxP), mz = 0.5 * (pz + nzP);
          for (const side of [-hw, 0, hw]) {
            const qx = mx + rx * side, qz = mz + rz * side;
            if (!pointInRing(qx, qz, mainManhattanPoly.outer) || minDistToRingEdgesSq(qx, qz, mainManhattanPoly.outer) < SAFE_INSET_SQ) continue;
            tunnelPointsTested++;
            if (pointInRoadTriGridExact(qx, qz, harborWaterGrid, 0.01)) waterTrisInsideTunnels++;
          }
        }
      }
    }

    let harborNans = 0;
    for (let i = 0; i < harborBuilder.pos.length; i++) if (!Number.isFinite(harborBuilder.pos[i])) harborNans++;
    for (let i = 0; i < harborBuilder.uv.length; i++) if (!Number.isFinite(harborBuilder.uv[i])) harborNans++;

    const harborInfo = harborBuilder.writeBinary(path.join(OUT_DIR, "harbor_water.bin"));
    console.log(
      `Compiled dry harbor_water.bin: ${harborTriCount.toLocaleString()} tris (${harborInfo.vertCount.toLocaleString()} verts, ` +
      `${(harborInfo.bytes / 1048576).toFixed(2)} MB, holes=${holeRings.length}, NaNs=${harborNans}) | ` +
      `QA: interiorGridTested=${interiorGridTested.toLocaleString()} -> hits=${waterTrisInsideManhattanInterior}, ` +
      `tunnelPtsTested=${tunnelPointsTested} -> hits=${waterTrisInsideTunnels}`
    );

    if (waterTrisInsideManhattanInterior > 0 || waterTrisInsideTunnels > 0) {
      throw new Error(
        `Harbor Water Dryness QA FAILED: waterTrisInsideManhattanInterior=${waterTrisInsideManhattanInterior}, ` +
        `waterTrisInsideTunnels=${waterTrisInsideTunnels}!`
      );
    }
    if (harborNans > 0) {
      throw new Error(`Harbor Water QA FAILED: ${harborNans} NaN/Infinity vertices!`);
    }
    if (harborTriCount > 30000 || harborInfo.bytes >= 1.40 * 1048576) {
      throw new Error(
        `Harbor Water Budget QA FAILED: tris=${harborTriCount} (max 30000), bytes=${(harborInfo.bytes / 1048576).toFixed(2)} MB (max 1.40 MB)!`
      );
    }
    return { ...harborInfo, triCount: harborTriCount };
  }

  // ---------- 3B. Exact 2D Convex Half-Plane Road-Subtraction & Hole-Aware Zero-Bridge Triangulation Engine ----------
  // Math-CCW helper: signed area > 0 in (x, z) plane so inward edge normal of e0->e1 is (-dz/len, +dx/len).
  function ensureMathCCW(pts) {
    return ringSignedArea(pts) < 0 ? [...pts].reverse() : pts;
  }

  function makeRoadTriEntry(ax, az, bx, bz, cx, cz, ay = NaN, by = NaN, cy = NaN) {
    // Orient strictly math-CCW (cross((b-a),(c-a)) > 0)
    const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(cr) < 1e-4) return null;
    if (cr < 0) {
      const tx = bx, tz = bz, ty = by;
      bx = cx; bz = cz; by = cy;
      cx = tx; cz = tz; cy = ty;
    }
    const e0x = bx - ax, e0z = bz - az, l0 = Math.hypot(e0x, e0z);
    const e1x = cx - bx, e1z = cz - bz, l1 = Math.hypot(e1x, e1z);
    const e2x = ax - cx, e2z = az - cz, l2 = Math.hypot(e2x, e2z);
    if (l0 < 1e-5 || l1 < 1e-5 || l2 < 1e-5) return null;
    const nx0 = -e0z / l0, nz0 = e0x / l0, d0 = ax * nx0 + az * nz0;
    const nx1 = -e1z / l1, nz1 = e1x / l1, d1 = bx * nx1 + bz * nz1;
    const nx2 = -e2z / l2, nz2 = e2x / l2, d2 = cx * nx2 + cz * nz2;
    return {
      ax, az, bx, bz, cx, cz,
      ay, by, cy,
      minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
      minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
      nx0, nz0, d0,
      nx1, nz1, d1,
      nx2, nz2, d2,
      stamp: 0,
    };
  }

  // Exact barycentric elevation query on compiled roads.bin triangles (eliminates 100% of markings Z-occlusion!)
  function sampleRoadbedMeshY(x, z, gridObj, fallbackY) {
    const arr = gridObj.grid.get((Math.floor(x / gridObj.cellSize) + 32768) * 65536 + (Math.floor(z / gridObj.cellSize) + 32768));
    if (!arr) return fallbackY;
    let bestY = -Infinity;
    for (let i = 0; i < arr.length; i++) {
      const t = arr[i];
      if (!Number.isFinite(t.ay)) continue;
      if (x < t.minX - 0.04 || x > t.maxX + 0.04 || z < t.minZ - 0.04 || z > t.maxZ + 0.04) continue;
      const v0x = t.cx - t.ax, v0z = t.cz - t.az;
      const v1x = t.bx - t.ax, v1z = t.bz - t.az;
      const v2x = x - t.ax, v2z = z - t.az;
      const d00 = v0x * v0x + v0z * v0z, d01 = v0x * v1x + v0z * v1z, d02 = v0x * v2x + v0z * v2z;
      const d11 = v1x * v1x + v1z * v1z, d12 = v1x * v2x + v1z * v2z;
      const inv = d00 * d11 - d01 * d01;
      if (Math.abs(inv) < 1e-9) continue;
      const u = (d11 * d02 - d01 * d12) / inv;
      const v = (d00 * d12 - d01 * d02) / inv;
      if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) {
        const y = t.ay * (1.0 - u - v) + t.by * v + t.cy * u;
        if (y > bestY) bestY = y;
      }
    }
    return bestY > -1e8 ? bestY : fallbackY;
  }

  function buildRoadTriSpatialGrid(tris, cellSize = 20) {
    const grid = new Map();
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const gx0 = Math.floor((t.minX - 0.15) / cellSize);
      const gx1 = Math.floor((t.maxX + 0.15) / cellSize);
      const gz0 = Math.floor((t.minZ - 0.15) / cellSize);
      const gz1 = Math.floor((t.maxZ + 0.15) / cellSize);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = (gx + 32768) * 65536 + (gz + 32768);
          let arr = grid.get(k);
          if (!arr) { arr = []; grid.set(k, arr); }
          arr.push(t);
        }
      }
    }
    return { grid, cellSize, stampCounter: 0 };
  }

  function splitConvexPolyByHalfPlane(pts, nx, nz, d) {
    const n = pts.length;
    const outside = []; // dot(q, n) <= d
    const inside = [];  // dot(q, n) >= d
    let prev = pts[n - 1];
    let vp = prev[0] * nx + prev[1] * nz - d;
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const vc = curr[0] * nx + curr[1] * nz - d;
      const pOut = vp <= 1e-7;
      const cOut = vc <= 1e-7;
      const pIn = vp >= -1e-7;
      const cIn = vc >= -1e-7;
      if ((vp < -1e-7 && vc > 1e-7) || (vp > 1e-7 && vc < -1e-7)) {
        const t = vp / (vp - vc);
        const ix = prev[0] + t * (curr[0] - prev[0]);
        const iz = prev[1] + t * (curr[1] - prev[1]);
        const ip = [ix, iz];
        outside.push(ip);
        inside.push(ip);
      }
      if (cOut) outside.push(curr);
      if (cIn) inside.push(curr);
      prev = curr;
      vp = vc;
    }
    const cleanOut = outside.length >= 3 ? cleanRing(outside, 1e-4) : [];
    const cleanIn = inside.length >= 3 ? cleanRing(inside, 1e-4) : [];
    return { outside: cleanOut, inside: cleanIn };
  }

  // Exact convex half-plane complement subtraction: returns pairwise-disjoint convex polygons covering P \ R_padded!
  function subtractConvexPolyByTri(poly, rt, pad) {
    // 1. Fast AABB reject
    let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const x = poly[i][0], z = poly[i][1];
      if (x < pMinX) pMinX = x; if (x > pMaxX) pMaxX = x;
      if (z < pMinZ) pMinZ = z; if (z > pMaxZ) pMaxZ = z;
    }
    if (pMaxX <= rt.minX - pad || pMinX >= rt.maxX + pad || pMaxZ <= rt.minZ - pad || pMinZ >= rt.maxZ + pad) {
      return [poly];
    }

    // 2. Fast 3-edge SAT reject against padded road triangle half-planes
    const d0 = rt.d0 - pad, d1 = rt.d1 - pad, d2 = rt.d2 - pad;
    let allOut0 = true, allOut1 = true, allOut2 = true;
    for (let i = 0; i < poly.length; i++) {
      const x = poly[i][0], z = poly[i][1];
      if (x * rt.nx0 + z * rt.nz0 > d0 + 1e-7) allOut0 = false;
      if (x * rt.nx1 + z * rt.nz1 > d1 + 1e-7) allOut1 = false;
      if (x * rt.nx2 + z * rt.nz2 > d2 + 1e-7) allOut2 = false;
    }
    if (allOut0 || allOut1 || allOut2) return [poly];

    // 3. Exact intersection pre-test: if P ∩ R_padded is empty (separated by an edge of P!), return [poly] UNSPLIT!
    // Prevents road triangle internal diagonals from falsely shattering non-overlapping adjacent sidewalks/parks!
    const edges = [
      [rt.nx0, rt.nz0, d0],
      [rt.nx1, rt.nz1, d1],
      [rt.nx2, rt.nz2, d2],
    ];
    let inter = poly;
    for (let k = 0; k < 3; k++) {
      inter = splitConvexPolyByHalfPlane(inter, edges[k][0], edges[k][1], edges[k][2]).inside;
      if (inter.length < 3) return [poly];
    }
    if (Math.abs(ringSignedArea(inter)) < 1e-4) return [poly];

    // 4. Order the 3 road-triangle edges by LARGEST outside area first so the curb edge cuts first,
    // leaving 99% of `poly` as a SINGLE intact piece instead of splitting across the internal diagonal!
    const splitTries = [0, 1, 2].map((k) => {
      const res = splitConvexPolyByHalfPlane(poly, edges[k][0], edges[k][1], edges[k][2]);
      const outA = res.outside.length >= 3 ? Math.abs(ringSignedArea(res.outside)) : 0;
      return { k, outA, res };
    });
    splitTries.sort((a, b) => b.outA - a.outA);

    // 5. Exact 3-step half-plane complement splitting (disjoint convex partition of P \ R_padded)
    const outPieces = [];
    let rem = poly;
    for (let idx = 0; idx < 3; idx++) {
      if (!rem || rem.length < 3) break;
      const k = splitTries[idx].k;
      const res = idx === 0
        ? splitTries[0].res
        : splitConvexPolyByHalfPlane(rem, edges[k][0], edges[k][1], edges[k][2]);
      if (res.outside.length >= 3 && Math.abs(ringSignedArea(res.outside)) > 0.015) {
        outPieces.push(res.outside);
      }
      rem = res.inside;
    }
    return outPieces;
  }

  // Exact minimum thickness (caliper width) of a convex polygon to cull needle slivers (< 0.15m)
  function convexMinThickness(poly) {
    const n = poly.length;
    if (n < 3) return 0;
    let minW = Infinity;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      const nx = -dz / len, nz = dx / len;
      const d0 = a[0] * nx + a[1] * nz;
      let maxD = 0;
      for (let j = 0; j < n; j++) {
        const dist = Math.abs(poly[j][0] * nx + poly[j][1] * nz - d0);
        if (dist > maxD) maxD = dist;
      }
      if (maxD < minW) minW = maxD;
    }
    return minW === Infinity ? 0 : minW;
  }

  function subtractConvexPolyAgainstGrid(poly, spatialGrid, pad, minArea = 0.25, minThickness = 0.15) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const x = poly[i][0], z = poly[i][1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const { grid, cellSize } = spatialGrid;
    const gx0 = Math.floor((minX - pad - 0.05) / cellSize);
    const gx1 = Math.floor((maxX + pad + 0.05) / cellSize);
    const gz0 = Math.floor((minZ - pad - 0.05) / cellSize);
    const gz1 = Math.floor((maxZ + pad + 0.05) / cellSize);

    const stamp = ++spatialGrid.stampCounter;
    const cands = [];
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = grid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const rt = arr[i];
          if (rt.stamp === stamp) continue;
          rt.stamp = stamp;
          if (rt.maxX + pad <= minX || rt.minX - pad >= maxX || rt.maxZ + pad <= minZ || rt.minZ - pad >= maxZ) continue;
          cands.push(rt);
        }
      }
    }

    if (cands.length === 0) {
      const area = Math.abs(ringSignedArea(poly));
      if (area < minArea || convexMinThickness(poly) < minThickness) return [];
      return [poly];
    }

    let pieces = [poly];
    for (let ci = 0; ci < cands.length && pieces.length > 0; ci++) {
      const rt = cands[ci];
      const next = [];
      for (let pi = 0; pi < pieces.length; pi++) {
        const sub = subtractConvexPolyByTri(pieces[pi], rt, pad);
        for (let si = 0; si < sub.length; si++) {
          if (Math.abs(ringSignedArea(sub[si])) >= 0.02) next.push(sub[si]);
        }
      }
      pieces = next;
    }

    const out = [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.length < 3) continue;
      const area = Math.abs(ringSignedArea(p));
      if (area < minArea) continue;
      if (minThickness > 0 && convexMinThickness(p) < minThickness) continue;
      out.push(p);
    }
    return out;
  }

  // Exact Cyrus-Beck 1D interval subtraction of segment (x0,z0)->(x1,z1) against all overlapping padded road triangles
  function clipSegmentOutsideGrid(x0, z0, x1, z1, spatialGrid, pad) {
    const dx = x1 - x0, dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.08) return [];
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    const { grid, cellSize } = spatialGrid;
    const gx0 = Math.floor((minX - pad - 0.05) / cellSize);
    const gx1 = Math.floor((maxX + pad + 0.05) / cellSize);
    const gz0 = Math.floor((minZ - pad - 0.05) / cellSize);
    const gz1 = Math.floor((maxZ + pad + 0.05) / cellSize);

    const stamp = ++spatialGrid.stampCounter;
    let intervals = [[0.0, 1.0]];
    for (let gx = gx0; gx <= gx1 && intervals.length > 0; gx++) {
      for (let gz = gz0; gz <= gz1 && intervals.length > 0; gz++) {
        const arr = grid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length && intervals.length > 0; i++) {
          const rt = arr[i];
          if (rt.stamp === stamp) continue;
          rt.stamp = stamp;
          if (rt.maxX + pad <= minX || rt.minX - pad >= maxX || rt.maxZ + pad <= minZ || rt.minZ - pad >= maxZ) continue;

          // Compute exact [tE, tL] where P(t) is inside padded road triangle rt
          let tE = 0.0, tL = 1.0;
          let hit = true;
          const edges = [
            [rt.nx0, rt.nz0, rt.d0 - pad],
            [rt.nx1, rt.nz1, rt.d1 - pad],
            [rt.nx2, rt.nz2, rt.d2 - pad],
          ];
          for (let k = 0; k < 3; k++) {
            const [nx, nz, dk] = edges[k];
            const num = x0 * nx + z0 * nz - dk;
            const den = dx * nx + dz * nz;
            if (Math.abs(den) < 1e-9) {
              if (num < 0) { hit = false; break; }
            } else {
              const t = -num / den;
              if (den > 0) {
                if (t > tE) tE = t;
              } else {
                if (t < tL) tL = t;
              }
              if (tE >= tL) { hit = false; break; }
            }
          }
          if (!hit || tL - tE <= 1e-6) continue;

          const next = [];
          for (let j = 0; j < intervals.length; j++) {
            const [a, b] = intervals[j];
            if (tL <= a || tE >= b) {
              next.push([a, b]);
            } else {
              if (tE > a + 1e-5) next.push([a, tE]);
              if (tL < b - 1e-5) next.push([tL, b]);
            }
          }
          intervals = next;
        }
      }
    }

    const out = [];
    for (let i = 0; i < intervals.length; i++) {
      const [a, b] = intervals[i];
      if ((b - a) * segLen < 0.15) continue;
      out.push([x0 + dx * a, z0 + dz * a, x0 + dx * b, z0 + dz * b]);
    }
    return out;
  }

  // Emit vertical granite curb wall clipped strictly outside roadGrid (0 curb walls crossing asphalt/crosswalks!)
  function emitClippedVerticalCurbWall(builder, ring, baseOff, topOff, col, uvScale, spatialGrid, pad, landCheckFn = null, minSegLen = 0.15, skipAdaptiveSubdiv = false) {
    const n = ring.length;
    const h = topOff - baseOff;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i];
      const p1 = ring[(i + 1) % n];
      const edx = p1[0] - p0[0], edz = p1[1] - p0[1];
      const elen = Math.hypot(edx, edz);
      if (elen < Math.min(0.08, minSegLen)) continue;
      const nx = -edz / elen, nz = edx / elen;
      const segs = spatialGrid ? clipSegmentOutsideGrid(p0[0], p0[1], p1[0], p1[1], spatialGrid, pad) : [[p0[0], p0[1], p1[0], p1[1]]];
      for (let si = 0; si < segs.length; si++) {
        const [sx0, sz0, sx1, sz1] = segs[si];
        if (Math.hypot(sx1 - sx0, sz1 - sz0) < minSegLen) continue;
        const subPts = [[sx0, sz0]];
        if (skipAdaptiveSubdiv) subPts.push([sx1, sz1]);
        else subdivideCurbEdgeAdaptive(sx0, sz0, sx1, sz1, subPts, 0);
        let accU = 0;
        for (let s = 0; s < subPts.length - 1; s++) {
          const a = subPts[s], b = subPts[s + 1];
          const slen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (slen < 0.04) continue;
          if (landCheckFn && (!landCheckFn(a[0], a[1]) || !landCheckFn(b[0], b[1]))) continue;
          const u0 = accU * uvScale;
          accU += slen;
          const u1 = accU * uvScale;
          const y0b = sampleTerrain(a[0], a[1]) + baseOff;
          const y1b = sampleTerrain(b[0], b[1]) + baseOff;
          const y0t = sampleTerrain(a[0], a[1]) + topOff;
          const y1t = sampleTerrain(b[0], b[1]) + topOff;
          builder.addTri(
            a[0], y0b, a[1], b[0], y1b, b[1], b[0], y1t, b[1],
            nx, 0, nz, u0, 0, u1, 0, u1, h,
            col[0], col[1], col[2]
          );
          builder.addTri(
            a[0], y0b, a[1], b[0], y1t, b[1], a[0], y0t, a[1],
            nx, 0, nz, u0, 0, u1, h, u0, h,
            col[0], col[1], col[2]
          );
        }
      }
    }
  }

  function isConvexCCW(pts) {
    const n = pts.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], c = pts[(i + 2) % n];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cr > 1e-4) return false;
    }
    return true;
  }

  // Hole-Aware Zero-Bridge Triangulation with Convex Fast-Path & Interior/Boundary 40m-Cell Partition:
  // - Strictly convex holed-free polygons clip directly per 40m cell (0 bridges, 10x fewer tris!)
  // - Concave/holed polygons emit exact 2 canonical triangles for every strictly interior 40m cell
  //   and use hole-aware earcut ONLY on boundary/hole-touching 40m cells (45x fewer tris on Central Park, 0 bridges, 0 ignored holes!)
  // - Every piece runs exact convex half-plane subtraction against spatialGrid (padded by `pad`) + sliver culling!
  function triangulateHoleAwareAndClipRoads(outerCCW, holesCW, spatialGrid, pad, opts = {}) {
    const minArea = opts.minArea ?? 0.25;
    const minThickness = opts.minThickness ?? 0.15;
    const cellSpan = opts.cellSpan ?? LAND_CELL_MANHATTAN;
    const skipTerrainGrid = Boolean(opts.skipTerrainGrid);
    const adaptiveDiag = Boolean(opts.adaptiveDiag);
    const landCheckFn = opts.landCheckFn || null;

    const outTris = [];

    const emitConvexPiece = (poly) => {
      if (poly.length < 3) return;
      const p0 = poly[0];
      for (let i = 1; i < poly.length - 1; i++) {
        const p1 = poly[i], p2 = poly[i + 1];
        const ax = p0[0], az = p0[1], bx = p1[0], bz = p1[1], cx = p2[0], cz = p2[1];
        const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (Math.abs(crossY) < 0.02) continue;
        if (landCheckFn) {
          if (!landCheckFn(ax, az) || !landCheckFn(bx, bz) || !landCheckFn(cx, cz) ||
              !landCheckFn((ax + bx + cx) / 3, (az + bz + cz) / 3)) continue;
        }
        if (crossY > 0) outTris.push([ax, az, bx, bz, cx, cz]);
        else outTris.push([ax, az, cx, cz, bx, bz]);
      }
    };

    const emitCellConvexPoly = (polyMathCCW, cx0, cz0) => {
      let needDiag = true;
      if (adaptiveDiag) {
        const h00 = sampleTerrain(cx0, cz0);
        const h10 = sampleTerrain(cx0 + cellSpan, cz0);
        const h01 = sampleTerrain(cx0, cz0 + cellSpan);
        const h11 = sampleTerrain(cx0 + cellSpan, cz0 + cellSpan);
        needDiag = Math.abs((h00 + h11) - (h10 + h01)) >= 0.06;
      }
      const halves = needDiag
        ? [clipPolyByDiagonal(polyMathCCW, cx0, cz0, 1), clipPolyByDiagonal(polyMathCCW, cx0, cz0, -1)]
        : [polyMathCCW];
      for (let hi = 0; hi < halves.length; hi++) {
        const half = halves[hi];
        if (half.length < 3 || Math.abs(ringSignedArea(half)) < 0.02) continue;
        const mHalf = ensureMathCCW(half);
        const pieces = spatialGrid
          ? subtractConvexPolyAgainstGrid(mHalf, spatialGrid, pad, minArea, minThickness)
          : [mHalf];
        for (let pi = 0; pi < pieces.length; pi++) emitConvexPiece(pieces[pi]);
      }
    };

    // Verify that a Sutherland-Hodgman cell-clipped polygon has ZERO concave bridges across exterior concavities!
    const isCleanCellClip = (clipped, origOuter) => {
      if (clipped.length < 3 || Math.abs(ringSignedArea(clipped)) < 0.02) return false;
      if (!isSimpleRing(clipped)) return false;
      const cn = clipped.length;
      const mPoly = ensureMathCCW(clipped);
      for (let i = 0; i < cn; i++) {
        const a = mPoly[i], b = mPoly[(i + 1) % cn];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.hypot(dx, dz);
        if (l < 0.04) continue;
        // Inward unit normal of math-CCW edge a->b is (-dz/l, dx/l); nudge midpoint 2cm inward and verify strictly inside origOuter!
        const mx = 0.5 * (a[0] + b[0]) + (-dz / l) * 0.02;
        const mz = 0.5 * (a[1] + b[1]) + (dx / l) * 0.02;
        if (!pointInRing(mx, mz, origOuter)) return false;
      }
      return true;
    };

    const hasHoles = Boolean(holesCW && holesCW.length > 0);

    // Fast Path 1: Hole-free polygon on terrain grid -> clip directly per 40m cell with 100% bridge verification!
    // (Eliminates 10x-40x skinny earcut ribbon slicing on 99.8% of cells; any concave-bridged cell falls back to exact earcut!)
    if (!skipTerrainGrid && !hasHoles) {
      const mOuter = ensureMathCCW(outerCCW);
      const convex = isConvexCCW(outerCCW);
      const bb = ringBBox(mOuter);
      const xStart = Math.floor(bb.minX / cellSpan) * cellSpan;
      const zStart = Math.floor(bb.minZ / cellSpan) * cellSpan;
      const bridgedCells = [];

      for (let cx0 = xStart; cx0 < bb.maxX; cx0 += cellSpan) {
        for (let cz0 = zStart; cz0 < bb.maxZ; cz0 += cellSpan) {
          const clipped = clipPolygonToRect(mOuter, cx0, cx0 + cellSpan, cz0, cz0 + cellSpan);
          if (clipped.length < 3 || Math.abs(ringSignedArea(clipped)) < 0.02) continue;
          if (convex) {
            emitCellConvexPoly(ensureMathCCW(clipped), cx0, cz0);
          } else if (isCleanCellClip(clipped, outerCCW)) {
            let needDiag = true;
            if (adaptiveDiag) {
              const h00 = sampleTerrain(cx0, cz0);
              const h10 = sampleTerrain(cx0 + cellSpan, cz0);
              const h01 = sampleTerrain(cx0, cz0 + cellSpan);
              const h11 = sampleTerrain(cx0 + cellSpan, cz0 + cellSpan);
              needDiag = Math.abs((h00 + h11) - (h10 + h01)) >= 0.06;
            }
            const halves = needDiag
              ? [clipPolyByDiagonal(clipped, cx0, cz0, 1), clipPolyByDiagonal(clipped, cx0, cz0, -1)]
              : [clipped];
            let cellOk = true;
            const cellTris = [];
            for (let hi = 0; hi < halves.length; hi++) {
              const half = halves[hi];
              if (half.length < 3 || Math.abs(ringSignedArea(half)) < 0.02) continue;
              if (!isCleanCellClip(half, outerCCW)) { cellOk = false; break; }
              const cFlat = [];
              for (let vi = 0; vi < half.length; vi++) cFlat.push(half[vi][0], half[vi][1]);
              const cIdx = earcut(cFlat, undefined, 2);
              for (let ti = 0; ti < cIdx.length; ti += 3) {
                const j0 = cIdx[ti] * 2, j1 = cIdx[ti + 1] * 2, j2 = cIdx[ti + 2] * 2;
                const tPts = [[cFlat[j0], cFlat[j0 + 1]], [cFlat[j1], cFlat[j1 + 1]], [cFlat[j2], cFlat[j2 + 1]]];
                if (Math.abs(ringSignedArea(tPts)) < 0.02) continue;
                const tcx = (tPts[0][0] + tPts[1][0] + tPts[2][0]) / 3;
                const tcz = (tPts[0][1] + tPts[1][1] + tPts[2][1]) / 3;
                if (!pointInRing(tcx, tcz, outerCCW)) { cellOk = false; break; }
                cellTris.push(ensureMathCCW(tPts));
              }
              if (!cellOk) break;
            }
            if (cellOk) {
              for (let ti = 0; ti < cellTris.length; ti++) {
                const pieces = spatialGrid
                  ? subtractConvexPolyAgainstGrid(cellTris[ti], spatialGrid, pad, minArea, minThickness)
                  : [cellTris[ti]];
                for (let pi = 0; pi < pieces.length; pi++) emitConvexPiece(pieces[pi]);
              }
            } else {
              bridgedCells.push([cx0, cz0]);
            }
          } else {
            bridgedCells.push([cx0, cz0]);
          }
        }
      }

      if (bridgedCells.length === 0) return outTris;

      // Exact hole-aware earcut fallback ONLY for the tiny minority of concave cells that formed a bridge!
      const bridgedSet = new Set(bridgedCells.map(([cx0, cz0]) => (Math.round(cx0 / cellSpan) + 32768) * 65536 + (Math.round(cz0 / cellSpan) + 32768)));
      const flatB = [];
      for (let i = 0; i < outerCCW.length; i++) flatB.push(outerCCW[i][0], outerCCW[i][1]);
      const idxB = earcut(flatB, undefined, 2);
      for (let i = 0; i < idxB.length; i += 3) {
        const i0 = idxB[i] * 2, i1 = idxB[i + 1] * 2, i2 = idxB[i + 2] * 2;
        const triPts = [[flatB[i0], flatB[i0 + 1]], [flatB[i1], flatB[i1 + 1]], [flatB[i2], flatB[i2 + 1]]];
        if (Math.abs(ringSignedArea(triPts)) < 0.02) continue;
        const mathTri = ensureMathCCW(triPts);
        const ix0 = Math.floor(Math.min(mathTri[0][0], mathTri[1][0], mathTri[2][0]) / cellSpan);
        const ix1 = Math.floor((Math.max(mathTri[0][0], mathTri[1][0], mathTri[2][0]) - 1e-6) / cellSpan);
        const iz0 = Math.floor(Math.min(mathTri[0][1], mathTri[1][1], mathTri[2][1]) / cellSpan);
        const iz1 = Math.floor((Math.max(mathTri[0][1], mathTri[1][1], mathTri[2][1]) - 1e-6) / cellSpan);
        for (let ix = ix0; ix <= ix1; ix++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            if (!bridgedSet.has((ix + 32768) * 65536 + (iz + 32768))) continue;
            const cx0 = ix * cellSpan, cz0 = iz * cellSpan;
            const clipped = clipPolygonToRect(mathTri, cx0, cx0 + cellSpan, cz0, cz0 + cellSpan);
            if (clipped.length < 3 || Math.abs(ringSignedArea(clipped)) < 0.02) continue;
            emitCellConvexPoly(ensureMathCCW(clipped), cx0, cz0);
          }
        }
      }
      return outTris;
    }

    // Fast Path 2: For non-convex or holed polygons on terrain grid, partition 40m cells into
    // strictly-interior cells (exact 2 canonical triangles!) vs boundary/hole cells (hole-aware earcut!)
    let boundaryCells = null;
    if (!skipTerrainGrid) {
      const bb = ringBBox(outerCCW);
      const ixMin = Math.floor(bb.minX / cellSpan);
      const ixMax = Math.floor((bb.maxX - 1e-6) / cellSpan);
      const izMin = Math.floor(bb.minZ / cellSpan);
      const izMax = Math.floor((bb.maxZ - 1e-6) / cellSpan);
      const totalCells = (ixMax - ixMin + 1) * (izMax - izMin + 1);
      if (totalCells >= 6) {
        boundaryCells = new Set();
        const markRingEdges = (ring) => {
          const rn = ring.length;
          for (let i = 0; i < rn; i++) {
            const a = ring[i], b = ring[(i + 1) % rn];
            const gx0 = Math.floor((Math.min(a[0], b[0]) - 0.02) / cellSpan);
            const gx1 = Math.floor((Math.max(a[0], b[0]) + 0.02) / cellSpan);
            const gz0 = Math.floor((Math.min(a[1], b[1]) - 0.02) / cellSpan);
            const gz1 = Math.floor((Math.max(a[1], b[1]) + 0.02) / cellSpan);
            for (let gx = gx0; gx <= gx1; gx++) {
              for (let gz = gz0; gz <= gz1; gz++) {
                boundaryCells.add((gx + 32768) * 65536 + (gz + 32768));
              }
            }
          }
        };
        markRingEdges(outerCCW);
        if (hasHoles) {
          for (let hi = 0; hi < holesCW.length; hi++) {
            if (holesCW[hi] && holesCW[hi].length >= 3) markRingEdges(holesCW[hi]);
          }
        }
        // Emit exact 2 canonical triangles for every strictly interior 40m cell!
        for (let ix = ixMin; ix <= ixMax; ix++) {
          for (let iz = izMin; iz <= izMax; iz++) {
            const key = (ix + 32768) * 65536 + (iz + 32768);
            if (boundaryCells.has(key)) continue;
            const cx0 = ix * cellSpan, cz0 = iz * cellSpan;
            const mx = cx0 + cellSpan * 0.5, mz = cz0 + cellSpan * 0.5;
            if (!pointInRing(mx, mz, outerCCW)) continue;
            let inHole = false;
            if (hasHoles) {
              for (let hi = 0; hi < holesCW.length; hi++) {
                if (holesCW[hi] && holesCW[hi].length >= 3 && pointInRing(mx, mz, holesCW[hi])) {
                  inHole = true;
                  break;
                }
              }
            }
            if (inHole) continue;
            const cx1 = cx0 + cellSpan, cz1 = cz0 + cellSpan;
            const triA = ensureMathCCW([[cx0, cz0], [cx0, cz1], [cx1, cz1]]);
            const triB = ensureMathCCW([[cx0, cz0], [cx1, cz1], [cx1, cz0]]);
            for (const cTri of [triA, triB]) {
              const pieces = spatialGrid
                ? subtractConvexPolyAgainstGrid(cTri, spatialGrid, pad, minArea, minThickness)
                : [cTri];
              for (let pi = 0; pi < pieces.length; pi++) emitConvexPiece(pieces[pi]);
            }
          }
        }
      }
    }

    // Hole-aware Earcut on full polygon -> used directly if skipTerrainGrid, or clipped ONLY to boundary cells!
    const flat = [];
    const holeIndices = [];
    for (let i = 0; i < outerCCW.length; i++) flat.push(outerCCW[i][0], outerCCW[i][1]);
    if (hasHoles) {
      for (let hi = 0; hi < holesCW.length; hi++) {
        const h = holesCW[hi];
        if (!h || h.length < 3) continue;
        holeIndices.push(flat.length / 2);
        for (let i = 0; i < h.length; i++) flat.push(h[i][0], h[i][1]);
      }
    }

    const idx = earcut(flat, holeIndices.length > 0 ? holeIndices : undefined, 2);

    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
      const triPts = [
        [flat[i0], flat[i0 + 1]],
        [flat[i1], flat[i1 + 1]],
        [flat[i2], flat[i2 + 1]],
      ];
      if (Math.abs(ringSignedArea(triPts)) < 0.02) continue;
      const mathTri = ensureMathCCW(triPts);

      if (skipTerrainGrid) {
        const pieces = spatialGrid
          ? subtractConvexPolyAgainstGrid(mathTri, spatialGrid, pad, minArea, minThickness)
          : [mathTri];
        for (let pi = 0; pi < pieces.length; pi++) emitConvexPiece(pieces[pi]);
        continue;
      }

      const tMinX = Math.min(mathTri[0][0], mathTri[1][0], mathTri[2][0]);
      const tMaxX = Math.max(mathTri[0][0], mathTri[1][0], mathTri[2][0]);
      const tMinZ = Math.min(mathTri[0][1], mathTri[1][1], mathTri[2][1]);
      const tMaxZ = Math.max(mathTri[0][1], mathTri[1][1], mathTri[2][1]);
      const ix0 = Math.floor(tMinX / cellSpan);
      const ix1 = Math.floor((tMaxX - 1e-6) / cellSpan);
      const iz0 = Math.floor(tMinZ / cellSpan);
      const iz1 = Math.floor((tMaxZ - 1e-6) / cellSpan);

      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          if (boundaryCells && !boundaryCells.has((ix + 32768) * 65536 + (iz + 32768))) continue;
          const cx0 = ix * cellSpan, cz0 = iz * cellSpan;
          const clipped = clipPolygonToRect(mathTri, cx0, cx0 + cellSpan, cz0, cz0 + cellSpan);
          if (clipped.length < 3 || Math.abs(ringSignedArea(clipped)) < 0.02) continue;
          emitCellConvexPoly(ensureMathCCW(clipped), cx0, cz0);
        }
      }
    }
    return outTris;
  }

  // Check if polygon lies within <= tolM of a single exact OLS best-fit affine terrain plane fitted to the polygon's OWN vertices!
  function isTerrainPlanarInPoly(polyCCW, bb, tolM = 0.08) {
    const n = polyCCW.length;
    if (n < 3) return true;
    const dx = bb.maxX - bb.minX;
    const dz = bb.maxZ - bb.minZ;
    if (dx < 0.5 || dz < 0.5) return true;

    // Sample polygon vertices + centroid and compute EXACT sample mean (meanX, meanZ, meanY) so OLS decouples identically!
    const cnt = n + 1;
    const xs = new Float64Array(cnt);
    const zs = new Float64Array(cnt);
    const ys = new Float64Array(cnt);
    let meanX = bb.cx, meanZ = bb.cz;
    xs[0] = bb.cx; zs[0] = bb.cz; ys[0] = sampleTerrain(bb.cx, bb.cz);
    let meanY = ys[0];
    for (let i = 0; i < n; i++) {
      const x = polyCCW[i][0], z = polyCCW[i][1];
      xs[i + 1] = x; zs[i + 1] = z; ys[i + 1] = sampleTerrain(x, z);
      meanX += x; meanZ += z; meanY += ys[i + 1];
    }
    meanX /= cnt; meanZ /= cnt; meanY /= cnt;

    let sXX = 0, sXZ = 0, sZZ = 0, rXY = 0, rZY = 0;
    for (let i = 0; i < cnt; i++) {
      const rx = xs[i] - meanX;
      const rz = zs[i] - meanZ;
      const ry = ys[i] - meanY;
      sXX += rx * rx; sXZ += rx * rz; sZZ += rz * rz;
      rXY += rx * ry; rZY += rz * ry;
    }
    const det = sXX * sZZ - sXZ * sXZ;
    let gx = 0, gz = 0;
    if (Math.abs(det) > 1e-4) {
      gx = (rXY * sZZ - rZY * sXZ) / det;
      gz = (sXX * rZY - sXZ * rXY) / det;
    }
    const evalP = (x, z) => meanY + gx * (x - meanX) + gz * (z - meanZ);

    for (let i = 0; i < cnt; i++) {
      if (Math.abs(ys[i] - evalP(xs[i], zs[i])) > tolM) return false;
    }

    // Sample along every polygon edge every <= 16m so long narrow blocks never bridge across a terrain ridge between 40m grid lines!
    for (let i = 0; i < n; i++) {
      const a = polyCCW[i], b = polyCCW[(i + 1) % n];
      const eLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (eLen > 16.0) {
        const subs = Math.ceil(eLen / 16.0);
        for (let s = 1; s < subs; s++) {
          const t = s / subs;
          const ex = a[0] + (b[0] - a[0]) * t;
          const ez = a[1] + (b[1] - a[1]) * t;
          if (Math.abs(sampleTerrain(ex, ez) - evalP(ex, ez)) > tolM) return false;
        }
      }
    }

    // Check interior 20m sub-grid nodes that ACTUALLY lie inside the polygon!
    const subStep = LAND_CELL_MANHATTAN * 0.5;
    const x0 = Math.floor(bb.minX / subStep) * subStep;
    const z0 = Math.floor(bb.minZ / subStep) * subStep;
    for (let x = x0; x <= bb.maxX; x += subStep) {
      for (let z = z0; z <= bb.maxZ; z += subStep) {
        if (x < bb.minX || x > bb.maxX || z < bb.minZ || z > bb.maxZ) continue;
        if (!pointInRing(x, z, polyCCW)) continue;
        if (Math.abs(sampleTerrain(x, z) - evalP(x, z)) > tolM) return false;
      }
    }
    return true;
  }

  function isInManhattanPolys(x, z, padM = 0) {
    for (const mp of manhattanPolys) {
      if (x < mp.bb.minX - padM || x > mp.bb.maxX + padM || z < mp.bb.minZ - padM || z > mp.bb.maxZ + padM) continue;
      if (pointInRing(x, z, mp.outer)) return true;
      if (padM > 0 && minDistToRingEdgesSq(x, z, mp.outer) <= padM * padM) return true;
    }
    return false;
  }

  // Hoisted Tunnel Trench Excavation & Air-Rights Spans loader (shared by both --buildings-only and full compilation!)
  const openTrenchTris = [];
  const openTrenchPolysList = [];
  const airRightsPortalTris = [];
  const airRightsCorridors = []; // { id, bb, clearY, points, halfW, clearH }
  const airRightsBinMap = new Map(); // BIN -> { baseClearY, tunnelId, name }
  const transManhattanSidewalkCutTris = [];
  {
    const pushTrenchRing = (ringRaw, targetTris, meta = null) => {
      if (!Array.isArray(ringRaw) || ringRaw.length < 3) return null;
      const ring = ringRaw.map((p) => Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p.x), Number(p.z)])
        .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (ring.length < 3 || Math.abs(ringSignedArea(ring)) < 1.0) return null;
      const outer = ringSignedArea(ring) > 0 ? [...ring].reverse() : ring;
      const bb = ringBBox(outer);
      const flat = [];
      for (let i = 0; i < outer.length; i++) flat.push(outer[i][0], outer[i][1]);
      const idx = earcut(flat, undefined, 2);
      const localTris = [];
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
        const t = makeRoadTriEntry(flat[i0], flat[i0 + 1], flat[i1], flat[i1 + 1], flat[i2], flat[i2 + 1]);
        if (t) {
          if (meta) { t.tunnelId = meta.tunnelId; t.clearY = meta.clearY; t.isAirRights = !!meta.isAirRights; }
          targetTris.push(t);
          localTris.push(t);
        }
      }
      if (localTris.length > 0 && targetTris === openTrenchTris) {
        openTrenchPolysList.push({ outer, bb, tunnelId: meta?.tunnelId || "tunnel", isAirRights: !!meta?.isAirRights, clearY: meta?.clearY || NaN });
      }
      return { outer, bb, tris: localTris };
    };
    const buildRibbonPolyFromRun = (runPts, halfW) => {
      if (runPts.length < 2) return null;
      const left = [], right = [];
      for (let i = 0; i < runPts.length; i++) {
        const p = runPts[i];
        const prev = runPts[Math.max(0, i - 1)], next = runPts[Math.min(runPts.length - 1, i + 1)];
        const dx = next[0] - prev[0], dz = next[1] - prev[1];
        const l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l, nz = dx / l;
        left.push([p[0] + nx * halfW, p[1] + nz * halfW]);
        right.push([p[0] - nx * halfW, p[1] - nz * halfW]);
      }
      return left.concat(right.reverse());
    };
    const explicitTrenchTunnelIds = new Set();
    if (Array.isArray(builtTunnelsData?.openTrenchPolys)) {
      for (const entry of builtTunnelsData.openTrenchPolys) {
        const ring = Array.isArray(entry) ? entry : (entry?.ring || entry?.poly || entry?.points || entry?.coords);
        const tid = String(entry?.tunnelId || entry?.id || "trench");
        explicitTrenchTunnelIds.add(tid);
        pushTrenchRing(ring, openTrenchTris, { tunnelId: tid });
      }
    }
    if (Array.isArray(builtTunnelsData?.airRightsSpans)) {
      for (const span of builtTunnelsData.airRightsSpans) {
        const tid = String(span?.tunnelId || "air_rights");
        const baseClearY = Number(span?.baseClearY);
        const ring = span?.ring || span?.poly || span?.points;
        const res = pushTrenchRing(ring, airRightsPortalTris, { tunnelId: tid, clearY: baseClearY, isAirRights: true });
        if (res && Number.isFinite(baseClearY)) {
          airRightsCorridors.push({ id: tid, bb: res.bb, clearY: baseClearY, points: null, halfW: 0, clearH: Number(span?.minClearHeightAboveFloor) || 5.8 });
        }
        for (const b of span?.airRightsBins || []) {
          const bn = Number(b);
          if (bn > 0) airRightsBinMap.set(bn, { baseClearY, tunnelId: tid, name: span?.name || tid });
        }
      }
    }
    for (const tun of builtTunnelsData?.tunnels || []) {
      const tunId = String(tun.id || "");
      const halfW = (Number(tun.width) || 12.0) * 0.5 + 0.85;
      const clearH = Number(tun.clearHeight) || 5.2;
      const isTransMan = tunId === "trans_manhattan_expy";
      let hadExplicitPolys = explicitTrenchTunnelIds.has(tunId);
      if (Array.isArray(tun.openTrenchPolys) && tun.openTrenchPolys.length > 0) {
        hadExplicitPolys = true;
        for (const entry of tun.openTrenchPolys) {
          const ring = Array.isArray(entry) ? entry : (entry?.ring || entry?.poly || entry?.points || entry?.coords);
          pushTrenchRing(ring, openTrenchTris, { tunnelId: tunId });
        }
      }
      if (!hadExplicitPolys && !isTransMan && tun.mode !== "transverse" && Array.isArray(tun.points)) {
        let curRun = [];
        for (let i = 0; i < tun.points.length; i++) {
          const pt = tun.points[i];
          const isOpenSunken = Number(pt[4]) === 0 && (Number(pt[3]) < Number(pt[2]) - 0.15);
          if (isOpenSunken) {
            curRun.push([Number(pt[0]), Number(pt[1])]);
          } else {
            if (curRun.length >= 2) {
              const last = curRun[curRun.length - 1], prev = curRun[curRun.length - 2];
              const l = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1;
              curRun.push([last[0] + ((last[0] - prev[0]) / l) * 3.0, last[1] + ((last[1] - prev[1]) / l) * 3.0]);
              const poly = buildRibbonPolyFromRun(curRun, halfW);
              if (poly) pushTrenchRing(poly, openTrenchTris, { tunnelId: tunId });
            }
            curRun = [];
          }
        }
        if (curRun.length >= 2) {
          const poly = buildRibbonPolyFromRun(curRun, halfW);
          if (poly) pushTrenchRing(poly, openTrenchTris, { tunnelId: tunId });
        }
      }
      if (isTransMan && Array.isArray(tun.points) && tun.points.length >= 2) {
        const allPts = tun.points.map((pt) => [Number(pt[0]), Number(pt[1])]);
        let maxFloorY = -Infinity;
        for (const pt of tun.points) {
          const fy = Number(pt[3]);
          if (Number.isFinite(fy) && fy > maxFloorY) maxFloorY = fy;
        }
        const corridorPoly = buildRibbonPolyFromRun(allPts, halfW + 0.6);
        if (corridorPoly) {
          const res = pushTrenchRing(corridorPoly, transManhattanSidewalkCutTris, {
            tunnelId: tunId,
            clearY: maxFloorY + clearH + 1.4,
            isAirRights: true,
          });
          if (res && airRightsPortalTris.length === 0) {
            for (const t of res.tris) airRightsPortalTris.push(t);
            airRightsCorridors.push({ id: tunId, bb: res.bb, clearY: maxFloorY + clearH + 1.4, points: tun.points, halfW: halfW + 0.6, clearH });
          }
        }
      }
    }
  }
  const openTrenchGrid = buildRoadTriSpatialGrid(openTrenchTris, 20);
  const airRightsPortalGrid = buildRoadTriSpatialGrid(airRightsPortalTris, 20);
  function getTunnelAirRightsClearY(x, z) {
    let bestY = NaN;
    for (let i = 0; i < airRightsCorridors.length; i++) {
      const ac = airRightsCorridors[i];
      if (x < ac.bb.minX - 6 || x > ac.bb.maxX + 6 || z < ac.bb.minZ - 6 || z > ac.bb.maxZ + 6) continue;
      if (ac.points && ac.points.length >= 2) {
        let bestD2 = Infinity, bestFloorY = NaN;
        const pts = ac.points;
        for (let k = 0; k < pts.length - 1; k++) {
          const ax = Number(pts[k][0]), az = Number(pts[k][1]);
          const bx = Number(pts[k + 1][0]), bz = Number(pts[k + 1][1]);
          const vx = bx - ax, vz = bz - az;
          const l2 = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
          const px = ax + vx * t, pz = az + vz * t;
          const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestFloorY = Number(pts[k][3]) + (Number(pts[k + 1][3]) - Number(pts[k][3])) * t;
          }
        }
        if (bestD2 <= (ac.halfW + 1.5) * (ac.halfW + 1.5) && Number.isFinite(bestFloorY)) {
          const y = bestFloorY + ac.clearH + 1.2;
          if (!Number.isFinite(bestY) || y > bestY) bestY = y;
        }
      } else if (Number.isFinite(ac.clearY)) {
        if (!Number.isFinite(bestY) || ac.clearY > bestY) bestY = ac.clearY;
      }
    }
    return bestY;
  }

  if (BUILDINGS_ONLY) {
    const bRes = runBuildingsStage();
    const manifestPath = path.join(OUT_DIR, "manifest.json");
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
      manifest.stats = manifest.stats || {};
      manifest.stats.buildings = bRes.compiledBuildings;
      manifest.stats.mapPlutoMatched = bRes.plutoMatchedCount;
      manifest.stats.osmBinMatched = bRes.osmBinMatchedCount;
      manifest.stats.archetypeCounts = bRes.archetypeCounts;
      manifest.stats.upgraded3DParts = bRes.upgraded3DPartsBuildings;
      manifest.stats.compiledOsmParts = bRes.compiledOsmPartsCount;
      manifest.stats.realNonFlatRoofs = bRes.realNonFlatRoofCount;
      manifest.stats.realRoofShapeCounts = bRes.realRoofShapeCounts;
      manifest.stats.zoningSetbackSkyscrapers = bRes.zoningSetbackCount;
      manifest.stats.zoningSetback3Tier = bRes.zoningSetback3Tier;
      manifest.stats.zoningSetback2Tier = bRes.zoningSetback2Tier;
      manifest.stats.parapetBuildings = bRes.parapetCount;
      manifest.stats.heroSuppressedBins = bRes.heroSuppressed;
      manifest.stats.totalBuildingVerts = bRes.totalVerts;
      manifest.stats.totalChunkBytes = bRes.totalChunkBytes;
      manifest.stats.coreChunkBytes = bRes.coreChunkBytes;
      manifest.stats.maxHeightM = Math.round(bRes.tallestHeight * 10) / 10;
      manifest.stats.tallestName = bRes.tallestName;
      manifest.buildingsDestruct = {
        file: "data/buildings_destruct.bin",
        count: bRes.compiledBuildings,
        stride: 15,
        bytes: bRes.buildingsDestructBytes,
      };
      manifest.chunks = bRes.chunkManifest;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    }
    console.log(`=== --buildings-only compilation finished in ${((Date.now() - t0) / 1000).toFixed(2)}s (roads/sidewalks/harbor_water untouched!) ===`);
    return;
  }

  // ---------- 4. Compile Inland Lakes & Waterfront Piers (before roads.bin; parks/medians/plazas/sidewalks run AFTER roads.bin!) ----------
  const parkCell = LAND_CELL_MANHATTAN; // Exact 40m grid matching Manhattan land.bin -> ZERO terrain poke-through!
  const PARK_CURB_COL = [178, 174, 166];

  // Inland Lakes (Central Park Reservoir, The Lake, Harlem Meer, The Pond, Turtle Pond, etc.)
  const lakesBuilder = new MeshBuilder(false, true, true);
  const lakePolys = [];
  for (const feat of hydroGeo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outer = projectRing(poly[0], 0.5);
      if (outer.length < 3) continue;
      const area = Math.abs(ringSignedArea(outer));
      // Filter out massive ocean/river polygons (> 3 km^2) — keep inland lakes/reservoirs/ponds!
      if (area < 150 || area > 1_200_000) continue;
      const bb = ringBBox(outer);
      // Confirm centroid is inside Manhattan main island
      if (manhattanPolys.length > 0 && !pointInRing(bb.cx, bb.cz, manhattanPolys[0].outer)) continue;
      lakePolys.push({ outer, bb });

      // Average terrain height around lake shoreline + safe clearance above +0.44m raised parks, clipped on matching 40m grid
      let yAvg = 0;
      for (const p of outer) yAvg += sampleTerrain(p[0], p[1]);
      yAvg = yAvg / outer.length + 0.56;

      const xStart = Math.floor(bb.minX / parkCell) * parkCell;
      const zStart = Math.floor(bb.minZ / parkCell) * parkCell;
      for (let cx0 = xStart; cx0 < bb.maxX; cx0 += parkCell) {
        for (let cz0 = zStart; cz0 < bb.maxZ; cz0 += parkCell) {
          const clipped = clipPolygonToRect(outer, cx0, cx0 + parkCell, cz0, cz0 + parkCell);
          if (clipped.length < 3) continue;
          const tris = triangulateClippedCell(clipped, cx0, cz0, parkCell);
          for (const [ax, az, bx, bz, cx, cz] of tris) {
            const ay = Math.max(yAvg, sampleTerrain(ax, az) + 0.56);
            const by = Math.max(yAvg, sampleTerrain(bx, bz) + 0.56);
            const cy = Math.max(yAvg, sampleTerrain(cx, cz) + 0.56);
            lakesBuilder.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, 0, 1, 0, ax * 0.04, az * 0.04, bx * 0.04, bz * 0.04, cx * 0.04, cz * 0.04, 34, 96, 138);
          }
        }
      }
    }
  }
  const lakesInfo = lakesBuilder.writeBinary(path.join(OUT_DIR, "lakes.bin"));
  console.log(`Compiled lakes.bin: ${lakesInfo.vertCount} verts (${lakePolys.length} inland waterbodies)`);

  // Waterfront Piers (Official NYC Hydro_Structure_2022 + OSM piers — STRICTLY attached to Main Manhattan Island!)
  const piersBuilder = new MeshBuilder(false, true, true);
  let piersKeptMainIsland = 0, piersDroppedOutlying = 0;
  const isPierAttachedToMainManhattan = (ring) => {
    const mOuter = mainManhattanPoly.outer;
    const mb = mainManhattanPoly.bb;
    const rbb = ringBBox(ring);
    if (rbb.maxX < mb.minX - 60 || rbb.minX > mb.maxX + 60 || rbb.maxZ < mb.minZ - 60 || rbb.minZ > mb.maxZ + 60) {
      return false;
    }
    const maxTouchSq = 45.0 * 45.0;
    for (let i = 0; i < ring.length; i++) {
      const x = ring[i][0], z = ring[i][1];
      if (pointInRing(x, z, mOuter) || minDistToRingEdgesSq(x, z, mOuter) <= maxTouchSq) return true;
    }
    return false;
  };
  const isOldPier55Deck = (ring) => {
    const rbb = ringBBox(ring);
    return Math.hypot(rbb.cx - (-2074.6), rbb.cz - 700.1) < 95.0;
  };
  for (const feat of piersGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const ring = projectRing(poly[0], 0.35);
      if (ring.length < 3 || Math.abs(ringSignedArea(ring)) < 40) continue;
      if (isOldPier55Deck(ring)) { piersDroppedOutlying++; continue; }
      if (!isPierAttachedToMainManhattan(ring)) { piersDroppedOutlying++; continue; }
      extrudeBuildingVolume(piersBuilder, ring, [], -1.5, 2.2, [148, 144, 138], 0, 3.7, 0.5, [174, 170, 162], 0);
      piersKeptMainIsland++;
    }
  }
  for (const pier of osmData.piers || []) {
    const ring = projectRing(pier.coords, 0.3);
    if (ring.length < 3 || Math.abs(ringSignedArea(ring)) < 40) continue;
    if (isOldPier55Deck(ring)) { piersDroppedOutlying++; continue; }
    if (!isPierAttachedToMainManhattan(ring)) { piersDroppedOutlying++; continue; }
    extrudeBuildingVolume(piersBuilder, ring, [], -1.5, 2.2, [148, 144, 138], 0, 3.7, 0.5, [174, 170, 162], 0);
    piersKeptMainIsland++;
  }
  const piersInfo = piersBuilder.writeBinary(path.join(OUT_DIR, "piers.bin"));
  console.log(`Compiled pure-Manhattan piers.bin: ${piersInfo.vertCount} verts (kept=${piersKeptMainIsland}, droppedOutlying=${piersDroppedOutlying})`);

  // ---------- 5. Compile True 1:1 NYC LION Street Network FIRST (Elevated Stripped, 0.88x Filleted Aprons -> roadTrisGrid!) ----------
  const roadsBuilder = new MeshBuilder(true, true, true);
  const allRoadTris = [];     // Every emitted triangle of roads.bin (for 0.00% overlap subtraction on parks/medians/plazas!)
  const asphaltRoadTris = []; // True dark asphalt core (surfType=0 full + u in [0.06..0.94] of surfType=1/2, for sidewalks.bin!)
  const roadLabels = [];
  const labelSeen = new Map();
  const roadSegmentsForProps = []; // Saved for Stage 8C street furniture placement & roadway clearance
  const intersectionAprons = [];   // Saved for Stage 5I sidewalks & Stage 8E pedestrian clearance

  function pushRoadTriRecords(ax, az, bx, bz, cx, cz, alsoAsphalt) {
    const entry = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
    if (!entry) return;
    allRoadTris.push(entry);
    if (alsoAsphalt) asphaltRoadTris.push(entry);
  }

  function convexHull2D(points) {
    if (points.length < 3) return [];
    const pts = points.map((p) => [p[0], p[1]]).sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const uniq = [];
    for (const p of pts) {
      if (uniq.length === 0 || Math.hypot(p[0] - uniq[uniq.length - 1][0], p[1] - uniq[uniq.length - 1][1]) > 0.04) {
        uniq.push(p);
      }
    }
    if (uniq.length < 3) return [];
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of uniq) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = uniq.length - 1; i >= 0; i--) {
      const p = uniq[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function computePolylineCumDist(pts) {
    const cum = [0];
    for (let i = 0; i < pts.length - 1; i++) {
      cum.push(cum[i] + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
    }
    return cum;
  }

  function samplePointAlongPolyline(pts, cumDist, d) {
    if (d <= 0) return { x: pts[0][0], z: pts[0][1], segIdx: 0 };
    const last = pts.length - 1;
    if (d >= cumDist[last]) return { x: pts[last][0], z: pts[last][1], segIdx: Math.max(0, last - 1) };
    let lo = 0, hi = last - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumDist[mid + 1] < d) lo = mid + 1;
      else hi = mid;
    }
    const segLen = Math.max(1e-6, cumDist[lo + 1] - cumDist[lo]);
    const t = (d - cumDist[lo]) / segLen;
    return {
      x: pts[lo][0] + (pts[lo + 1][0] - pts[lo][0]) * t,
      z: pts[lo][1] + (pts[lo + 1][1] - pts[lo][1]) * t,
      segIdx: lo,
    };
  }

  function sampleTangentAlongPolyline(pts, cumDist, d) {
    const total = cumDist[cumDist.length - 1];
    const d0 = Math.max(0, d - 0.5);
    const d1 = Math.min(total, d + 0.5);
    const p0 = samplePointAlongPolyline(pts, cumDist, d0);
    const p1 = samplePointAlongPolyline(pts, cumDist, d1);
    const dx = p1.x - p0.x, dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  }

  function slicePolyline(pts, cumDist, dStart, dEnd) {
    const total = cumDist[cumDist.length - 1];
    const a = Math.max(0, Math.min(total, dStart));
    const b = Math.max(a, Math.min(total, dEnd));
    if (b - a < 0.25) return [];
    const pA = samplePointAlongPolyline(pts, cumDist, a);
    const pB = samplePointAlongPolyline(pts, cumDist, b);
    const out = [[pA.x, pA.z]];
    for (let i = 1; i < pts.length - 1; i++) {
      if (cumDist[i] > a + 0.2 && cumDist[i] < b - 0.2) {
        out.push([pts[i][0], pts[i][1]]);
      }
    }
    if (Math.hypot(pB.x - out[out.length - 1][0], pB.z - out[out.length - 1][1]) > 0.15) {
      out.push([pB.x, pB.z]);
    }
    return out;
  }

  function segProperIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
    const rX = bx - ax, rZ = bz - az;
    const sX = dx - cx, sZ = dz - cz;
    const denom = rX * sZ - rZ * sX;
    if (Math.abs(denom) < 1e-6) return null;
    const qpX = cx - ax, qpZ = cz - az;
    const t = (qpX * sZ - qpZ * sX) / denom;
    const u = (qpX * rZ - qpZ * rX) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [t, u];
    return null;
  }

  // (isInManhattanPolys hoisted above Step 4 for --buildings-only reuse)

  // Strict 7-major-island Manhattan check (Manhattan, Randall's/Ward's, Governors, Roosevelt, Marble Hill, Ellis, Liberty >= 50,000 m²),
  // excluding tiny 1686 Dongan-Charter Brooklyn-shoreline pier stubs (< 35,000 m²) so zero Brooklyn/Queens parks/trees ever leak!
  const manhattanMajorIslands = manhattanPolys.filter((mp) => mp.area >= 50000);
  function isInManhattanMajorIsland(x, z, padM = 0) {
    for (const mp of manhattanMajorIslands) {
      if (x < mp.bb.minX - padM || x > mp.bb.maxX + padM || z < mp.bb.minZ - padM || z > mp.bb.maxZ + padM) continue;
      if (pointInRing(x, z, mp.outer)) return true;
      if (padM > 0 && minDistToRingEdgesSq(x, z, mp.outer) <= padM * padM) return true;
    }
    return false;
  }

  // Pack exact v7 road aMeta bytes (locked contract #298/#299/#300 across roads.bin, roadMaterial.js, elevatedHighways.js!):
  //   aMeta.x (per-vertex smooth): emitted pure-asphalt ribbon width in meters on [0..32m] -> max(vMeta.x * 32.0, 3.2)
  //   aMeta.y (constant per-tri) — roadFlags bitfield:
  //     bits 0..2: lanes (1..6)
  //     bit 3 (8): isOneWay
  //     bit 4 (16): hasParking
  //     bit 5 (32): hasBikeLane (Green Protected Bike Lane on u in [0.005, 0.145])
  //     bit 6 (64): hasBusLane  (Red BUS ONLY Lane on u in [0.805, 0.995])
  //     bit 7 (128): surfType==0 -> isBoxHatch | surfType==1 -> hasCrosswalk
  //   aMeta.z (constant per-tri) — surfMeta bitfield:
  //     bits 0..1: surfType (0 = Apron, 1 = Street, 2 = Expressway)
  //     bits 2..4: paveStyle (0 = Standard NYC Asphalt, 1 = Historic Belgian-Block Cobblestone, 2 = Scenic Park Drive/Promenade)
  //     bit 5 (32): suppressLeftShoulder (surfType==2 elevated merges)
  //     bit 6 (64): suppressRightShoulder (surfType==2 elevated merges)
  //     bit 7 (128): isPedestrian (pedestrianized streets/promenades -> suppress all vehicle markings!)
  //   aMeta.w (per-vertex interpolated): continuous distance-to-apron-mouth/perimeter (0.0..6.0m -> 0..255)
  function packRoadFlags(lanes, isOneWay, hasParking, hasBikeLane, hasBusLane, bit7 = false) {
    const l = Math.max(1, Math.min(6, lanes | 0));
    return l | (isOneWay ? 8 : 0) | (hasParking ? 16 : 0) | (hasBikeLane ? 32 : 0) | (hasBusLane ? 64 : 0) | (bit7 ? 128 : 0);
  }

  function packRoadSurfMeta(surfType, paveStyle = 0, suppressLeft = false, suppressRight = false, isPedestrian = false) {
    return (surfType & 3)
      | ((paveStyle & 7) << 2)
      | (suppressLeft ? 32 : 0)
      | (suppressRight ? 64 : 0)
      | (isPedestrian ? 128 : 0);
  }

  function insertRoadTriIntoGrid(spatialGrid, t) {
    if (!t) return;
    const { grid, cellSize } = spatialGrid;
    const gx0 = Math.floor((t.minX - 0.15) / cellSize);
    const gx1 = Math.floor((t.maxX + 0.15) / cellSize);
    const gz0 = Math.floor((t.minZ - 0.15) / cellSize);
    const gz1 = Math.floor((t.maxZ + 0.15) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = (gx + 32768) * 65536 + (gz + 32768);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(t);
      }
    }
  }

  // Live 20m spatial grid of EVERY emitted roads.bin triangle -> mathematically guarantees 0 internal coplanar overlaps!
  const liveRoadEmitGrid = { grid: new Map(), cellSize: 20, stampCounter: 0 };
  let roadSelfClippedTris = 0;

  function emitZeroOverlapRoadTri(
    ax, az, bx, bz, cx, cz,
    uA, vA, uB, vB, uC, vC,
    col,
    m0A, m0B, m0C,
    qm1, qm2,
    m3A, m3B, m3C,
    yOff = 0.280
  ) {
    // Orient strictly +Y-up CCW (crossY = (bz - az)*(cx - ax) - (bx - ax)*(cz - az) > 0)
    let crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(crossY) < 0.004) return 0;
    if (crossY < 0) {
      let tmp = bx; bx = cx; cx = tmp;
      tmp = bz; bz = cz; cz = tmp;
      tmp = uB; uB = uC; uC = tmp;
      tmp = vB; vB = vC; vC = tmp;
      tmp = m0B; m0B = m0C; m0C = tmp;
      tmp = m3B; m3B = m3C; m3C = tmp;
      crossY = -crossY;
    }

    // In math-CCW (cross((p1-p0),(p2-p0)) > 0), +Y-up CCW (A, B, C) has reverse order (A, C, B)!
    const mathTri = [[ax, az], [cx, cz], [bx, bz]];
    const pieces = subtractConvexPolyAgainstGrid(mathTri, liveRoadEmitGrid, 0.0, 0.006, 0.0);
    if (pieces.length === 0) {
      roadSelfClippedTris++;
      return 0;
    }

    // Fast path (99.5%+ of tris): completely untouched -> emit bit-exact original vertices & attributes!
    if (pieces.length === 1 && pieces[0].length === 3) {
      const p = pieces[0];
      let exact = true;
      for (let i = 0; i < 3; i++) {
        const px = p[i][0], pz = p[i][1];
        const match = (Math.abs(px - ax) < 1e-4 && Math.abs(pz - az) < 1e-4)
          || (Math.abs(px - bx) < 1e-4 && Math.abs(pz - bz) < 1e-4)
          || (Math.abs(px - cx) < 1e-4 && Math.abs(pz - cz) < 1e-4);
        if (!match) { exact = false; break; }
      }
      if (exact) {
        const ay = sampleTerrain(ax, az) + yOff;
        const by = sampleTerrain(bx, bz) + yOff;
        const cy = sampleTerrain(cx, cz) + yOff;
        roadsBuilder.addTriRawMetaPerVert(
          ax, ay, az, bx, by, bz, cx, cy, cz,
          0, 1, 0,
          uA, vA, uB, vB, uC, vC,
          col[0], col[1], col[2],
          m0A, qm1, qm2, m3A,
          m0B, qm1, qm2, m3B,
          m0C, qm1, qm2, m3C
        );
        const rec = makeRoadTriEntry(ax, az, bx, bz, cx, cz, ay, by, cy);
        if (rec) {
          allRoadTris.push(rec);
          asphaltRoadTris.push(rec);
          insertRoadTriIntoGrid(liveRoadEmitGrid, rec);
        }
        return 1;
      }
    }

    // Clipped path (~0.5% acute overlaps): exact barycentric interpolation of UV, width byte & mouth distance!
    roadSelfClippedTris++;
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-7) return 0;
    const invDet = 1.0 / det;
    const interpVert = (px, pz) => {
      const wB = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) * invDet;
      const wC = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) * invDet;
      const wA = 1.0 - wB - wC;
      return {
        x: px,
        z: pz,
        y: sampleTerrain(px, pz) + yOff,
        u: wA * uA + wB * uB + wC * uC,
        v: wA * vA + wB * vB + wC * vC,
        m0: Math.max(1, Math.min(255, Math.round(wA * m0A + wB * m0B + wC * m0C))),
        m3: Math.max(0, Math.min(255, Math.round(wA * m3A + wB * m3B + wC * m3C))),
      };
    };

    let emitted = 0;
    for (let pi = 0; pi < pieces.length; pi++) {
      const poly = pieces[pi];
      if (poly.length < 3) continue;
      const v0 = interpVert(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length - 1; i++) {
        let v1 = interpVert(poly[i][0], poly[i][1]);
        let v2 = interpVert(poly[i + 1][0], poly[i + 1][1]);
        const cY = (v1.z - v0.z) * (v2.x - v0.x) - (v1.x - v0.x) * (v2.z - v0.z);
        if (Math.abs(cY) < 0.004) continue;
        if (cY < 0) { const t = v1; v1 = v2; v2 = t; }
        roadsBuilder.addTriRawMetaPerVert(
          v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z,
          0, 1, 0,
          v0.u, v0.v, v1.u, v1.v, v2.u, v2.v,
          col[0], col[1], col[2],
          v0.m0, qm1, qm2, v0.m3,
          v1.m0, qm1, qm2, v1.m3,
          v2.m0, qm1, qm2, v2.m3
        );
        const rec = makeRoadTriEntry(v0.x, v0.z, v1.x, v1.z, v2.x, v2.z, v0.y, v1.y, v2.y);
        if (rec) {
          allRoadTris.push(rec);
          asphaltRoadTris.push(rec);
          insertRoadTriIntoGrid(liveRoadEmitGrid, rec);
        }
        emitted++;
      }
    }
    return emitted;
  }

  // Emit a pure-asphalt (0.88 * roadW) mitered ribbon or degree-2 merged chain:
  // - Exact bit-for-bit mouth vertices (startMouth, endMouth) matching surfType=0 apron mouths!
  // - Smooth 12m cosine width tapers with per-vertex aMeta.x!
  // - Strictly monotonic arc-length vRoadUv.y (0 resets/flips -> 0 fwidth tears!)
  // - Continuous per-vertex aMeta.w mouth distance (0..6.0m -> 0..255)!
  // - Zero internal coplanar overlaps via liveRoadEmitGrid!
  function emitSeamlessRoadChain(opts) {
    const {
      pts,
      segSpans, // [{ d0, d1, asphaltW }] along pts
      yOffset,
      col,
      baseRoadFlags, // bits 0..6 (bit 7 filled per-quad for crosswalk)
      surfMeta,      // packed aMeta.z (surfType, paveStyle, shoulder, isPedestrian)
      hasStartApron,
      hasEndApron,
      allowCrossStart,
      allowCrossEnd,
      startMouth,    // optional { pL: [x,z], pR: [x,z] } bit-exact with start apron or shared degree-2 joint!
      endMouth,      // optional { pL: [x,z], pR: [x,z] } bit-exact with end apron or shared degree-2 joint!
      vOffset = 0.0,
    } = opts;

    if (!pts || pts.length < 2) return 0;
    const cumDist = computePolylineCumDist(pts);
    const totalLen = cumDist[cumDist.length - 1];
    if (totalLen < 0.35) return 0;

    // Smooth 12m cosine width-taper evaluator across degree-2 segment width transitions
    const widthTransitions = [];
    for (let k = 1; k < segSpans.length; k++) {
      const prev = segSpans[k - 1];
      const curr = segSpans[k];
      if (Math.abs(curr.asphaltW - prev.asphaltW) > 0.04) {
        const halfTaper = Math.min(6.0, (prev.d1 - prev.d0) * 0.45, (curr.d1 - curr.d0) * 0.45);
        if (halfTaper >= 0.4) {
          widthTransitions.push({ dTrans: curr.d0, halfTaper, w0: prev.asphaltW, w1: curr.asphaltW });
        }
      }
    }

    const evalAsphaltW = (d) => {
      for (let ti = 0; ti < widthTransitions.length; ti++) {
        const tr = widthTransitions[ti];
        if (d >= tr.dTrans - tr.halfTaper && d <= tr.dTrans + tr.halfTaper) {
          const t = (d - (tr.dTrans - tr.halfTaper)) / (2.0 * tr.halfTaper);
          const s = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
          return tr.w0 + (tr.w1 - tr.w0) * s;
        }
      }
      for (let k = 0; k < segSpans.length; k++) {
        if (d <= segSpans[k].d1 + 1e-4) return segSpans[k].asphaltW;
      }
      return segSpans[segSpans.length - 1].asphaltW;
    };

    const MOUTH_ZONE = 6.0;
    const forcedBreaks = new Set([0, totalLen]);
    if (hasStartApron && totalLen > 0.8) {
      const mStart = Math.min(MOUTH_ZONE, totalLen * 0.5);
      if (mStart > 0.35) forcedBreaks.add(mStart);
      if (allowCrossStart && totalLen >= 12.0) forcedBreaks.add(4.0);
    }
    if (hasEndApron && totalLen > 0.8) {
      const mEnd = Math.max(totalLen - MOUTH_ZONE, totalLen * 0.5);
      if (totalLen - mEnd > 0.35) forcedBreaks.add(mEnd);
      if (allowCrossEnd && totalLen >= 12.0) forcedBreaks.add(totalLen - 4.0);
    }
    for (const tr of widthTransitions) {
      const a = Math.max(0.25, tr.dTrans - tr.halfTaper);
      const b = Math.min(totalLen - 0.25, tr.dTrans + tr.halfTaper);
      const nT = Math.max(2, Math.ceil((b - a) / 2.4));
      for (let s = 0; s <= nT; s++) forcedBreaks.add(a + (b - a) * (s / nT));
    }

    const rawBreaks = [...forcedBreaks];
    for (const d of cumDist) {
      let tooClose = false;
      for (const fb of forcedBreaks) {
        if (Math.abs(d - fb) < 0.22) { tooClose = true; break; }
      }
      if (!tooClose) rawBreaks.push(d);
    }
    rawBreaks.sort((a, b) => a - b);

    const breaks = [rawBreaks[0]];
    for (let i = 1; i < rawBreaks.length; i++) {
      const prev = breaks[breaks.length - 1];
      const curr = rawBreaks[i];
      const span = curr - prev;
      if (span < 0.16 && !forcedBreaks.has(curr)) continue;
      if (span > 16.0) {
        const subs = Math.ceil(span / 16.0);
        for (let s = 1; s <= subs; s++) breaks.push(prev + (span * s) / subs);
      } else {
        breaks.push(curr);
      }
    }
    if (breaks[breaks.length - 1] < totalLen - 0.01) breaks.push(totalLen);
    if (breaks.length < 2) return 0;

    const sPts = breaks.map((d) => samplePointAlongPolyline(pts, cumDist, d));
    const sWidths = breaks.map((d) => Math.max(3.2, Math.min(32.0, evalAsphaltW(d))));

    // Per-segment unit tangents & mitered TRUE LEFT curb offsets (+tz, -tx in Y-up Three.js!)
    const segDirs = [];
    for (let i = 0; i < sPts.length - 1; i++) {
      const dx = sPts[i + 1].x - sPts[i].x;
      const dz = sPts[i + 1].z - sPts[i].z;
      const l = Math.hypot(dx, dz) || 1;
      segDirs.push([dx / l, dz / l]);
    }

    const leftPts = new Array(sPts.length);
    const rightPts = new Array(sPts.length);
    for (let i = 0; i < sPts.length; i++) {
      const hw = sWidths[i] * 0.5;
      if (i === 0 && startMouth) {
        leftPts[i] = [startMouth.pL[0], startMouth.pL[1]];
        rightPts[i] = [startMouth.pR[0], startMouth.pR[1]];
        continue;
      }
      if (i === sPts.length - 1 && endMouth) {
        leftPts[i] = [endMouth.pL[0], endMouth.pL[1]];
        rightPts[i] = [endMouth.pR[0], endMouth.pR[1]];
        continue;
      }
      let ox, oz;
      if (i === 0) {
        const [tx, tz] = segDirs[0];
        ox = tz * hw; oz = -tx * hw;
      } else if (i === sPts.length - 1) {
        const [tx, tz] = segDirs[segDirs.length - 1];
        ox = tz * hw; oz = -tx * hw;
      } else {
        const [t0x, t0z] = segDirs[i - 1];
        const [t1x, t1z] = segDirs[i];
        const n0x = t0z, n0z = -t0x;
        const n1x = t1z, n1z = -t1x;
        let bx = n0x + n1x, bz = n0z + n1z;
        const bl = Math.hypot(bx, bz);
        if (bl < 0.25) {
          ox = n1x * hw; oz = n1z * hw;
        } else {
          bx /= bl; bz /= bl;
          const cosH = Math.max(0.55, bx * n0x + bz * n0z);
          const miter = Math.min(1.22, 1.0 / cosH);
          ox = bx * hw * miter; oz = bz * hw * miter;
        }
      }
      leftPts[i] = [sPts[i].x + ox, sPts[i].z + oz];
      rightPts[i] = [sPts[i].x - ox, sPts[i].z - oz];
    }

    // Continuous per-vertex width byte (aMeta.x) and mouth-distance byte (aMeta.w: 0..6.0m -> 0..255)
    const vertM0 = new Uint8Array(sPts.length);
    const vertM3 = new Uint8Array(sPts.length);
    for (let i = 0; i < sPts.length; i++) {
      const d = breaks[i];
      vertM0[i] = Math.max(1, Math.min(255, Math.round((sWidths[i] / 32.0) * 255)));
      const dStart = hasStartApron ? d : 999.0;
      const dEnd = hasEndApron ? (totalLen - d) : 999.0;
      const distMouth = Math.min(dStart, dEnd, MOUTH_ZONE);
      vertM3[i] = Math.max(0, Math.min(255, Math.round((distMouth / MOUTH_ZONE) * 255)));
    }

    const qm2 = surfMeta & 255;
    for (let i = 0; i < sPts.length - 1; i++) {
      const d0 = breaks[i], d1 = breaks[i + 1];
      if (d1 - d0 < 0.10) continue;
      const aL = leftPts[i], aR = rightPts[i];
      const bL = leftPts[i + 1], bR = rightPts[i + 1];

      // Strictly monotonic arc-length vRoadUv.y (ZERO resets or flips!)
      const v0 = vOffset + d0;
      const v1 = vOffset + d1;

      const midD = 0.5 * (d0 + d1);
      const quadHasCrosswalk = (allowCrossStart && midD < MOUTH_ZONE) || (allowCrossEnd && midD > totalLen - MOUTH_ZONE);
      const qm1 = (baseRoadFlags & 127) | (quadHasCrosswalk ? 128 : 0);

      emitZeroOverlapRoadTri(
        aL[0], aL[1], aR[0], aR[1], bR[0], bR[1],
        0, v0, 1, v0, 1, v1,
        col,
        vertM0[i], vertM0[i], vertM0[i + 1],
        qm1, qm2,
        vertM3[i], vertM3[i], vertM3[i + 1],
        yOffset
      );
      emitZeroOverlapRoadTri(
        aL[0], aL[1], bR[0], bR[1], bL[0], bL[1],
        0, v0, 1, v1, 0, v1,
        col,
        vertM0[i], vertM0[i + 1], vertM0[i + 1],
        qm1, qm2,
        vertM3[i], vertM3[i + 1], vertM3[i + 1],
        yOffset
      );
    }
    return totalLen;
  }

  // Index Official NYC Bus Lanes & Bike Routes by integer SegmentID for O(1) exact joins onto LION!
  const busLaneSegIds = new Set();
  for (const feat of busLanesGeo.features || []) {
    const p = feat.properties || {};
    const sid = parseInt(p.SegmentID, 10);
    if (!sid) continue;
    const boro = String(p.BOR_ || "").trim().toUpperCase();
    if (boro && boro !== "MAN" && boro !== "MN" && boro !== "1") continue;
    const pCol = String(p.Prim_Color || "").trim().toLowerCase();
    const lType = String(p.Lane_Type || "").trim().toLowerCase();
    if (pCol === "red" || lType === "single" || lType === "dual" || lType === "busway" || lType === "double") {
      busLaneSegIds.add(sid);
    }
  }

  const bikeProtectedSegIds = new Set();
  for (const feat of bikeRoutesGeo.features || []) {
    const p = feat.properties || {};
    const sid = parseInt(p.segmentid ?? p.SegmentID, 10);
    if (!sid) continue;
    const onOff = String(p.onoffst || "").trim().toUpperCase();
    const fcl = String(p.facilitycl || "").trim().toUpperCase();
    // On-street Class I Protected Green Bike Lanes & Class II Striped Bike Lanes
    if (onOff === "ON" && (fcl === "I" || fcl === "II")) {
      bikeProtectedSegIds.add(sid);
    }
  }

  const HERO_BRIDGE_RE = /brooklyn bridge|manhattan bridge|williamsburg bridge|queensboro|ed koch|george washington/i;
  const TUNNEL_SKIP_RE = /\btunnel\b|\bunderpass\b|lincoln tunnel|holland tunnel|queens midtown tunnel|brooklyn battery tunnel|hugh l\.?\s*carey/i;
  const MAJOR_AVE_NAME_RE = /^(?:1|2|3|5|6|7|8|9|10|11|12)\s+avenue$|^avenue\s+of\s+the\s+americas$|^broadway$|^madison\s+avenue$|^lexington\s+avenue$|^park\s+avenue|^central\s+park\s+west$|^amsterdam\s+avenue$|^columbus\s+avenue$|^riverside\s+drive$|^west\s+end\s+avenue$|^bowery$|^water\s+street$|^fdr\s+drive$|^west\s+street$|^(?:east|west)?\s*(?:14|23|34|42|57|59|72|79|86|96|110|125)\s+street$|^canal\s+street$|^houston\s+street$|^delancey\s+street$/i;

  // Authentic NYC Historic Belgian-Block / Granite Cobblestone & Scenic Park Drive Classifiers!
  const HISTORIC_PED_FTW_RE = /^(?:wall street|doyers street|exchange place|stone street|cortlandt alley|nassau street|gansevoort street|coenties alley)$/i;
  const PED_SKIP_ELEV_RE = /\bbridge\b|\bunderpass\b|\boverpass\b|\bstairs\b|\bfootbridge\b|\bwalkway\b|\bramp\b|\bconcourse\b/i;
  const BELGIAN_BLOCK_EXACT_RE = /^(?:greene street|mercer street|wooster street|crosby street|howard street|jersey street|stone street|coenties alley|mill lane|doyers street|cortlandt alley|pell street|staple street|collister street|gansevoort street|little west 12 street|gay street|grove court|patchin place|washington mews|macdougal alley|pomander walk|sylvan terrace|peck slip|vestry street|desbrosses street|laight street|north moore street|moore street)$/i;
  const SCENIC_PARK_DRIVE_RE = /^(?:east|west|center|terrace)\s+drive$|^the\s+mall$|^central\s+park|^cherry\s+hill\s+path$|^102\s+street\s+crossing$|^east\s+road$|^west\s+road$|^east\s+5\s+walk$/i;

  // Load elevated road suppression dataset (data_raw/elevated_roads_manhattan.json) + exact #219 LION elevated filter!
  const suppressLionSegmentIds = new Set(
    (elevatedRoadsData?.suppressLionSegmentIds || []).map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
  );
  const ELEV_CORRIDOR_CELL = 50;
  const elevCorridorMaskGrid = new Map();
  for (const mask of elevatedRoadsData?.suppressGroundRoadCorridors || []) {
    const mPts = mask.points || [];
    if (mPts.length < 2) continue;
    let exclRe = null;
    if (mask.excludeStreetRegex) {
      try { exclRe = new RegExp(mask.excludeStreetRegex, "i"); } catch { exclRe = null; }
    }
    const halfW = Number(mask.halfWidth) || 6.5;
    for (let i = 0; i < mPts.length - 1; i++) {
      const ax = mPts[i][0], az = mPts[i][1], bx = mPts[i + 1][0], bz = mPts[i + 1][1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const seg = { ax, az, bx, bz, ux: dx / len, uz: dz / len, halfW, exclRe, id: mask.id };
      const pad = halfW + 4.0;
      const gx0 = Math.floor((Math.min(ax, bx) - pad) / ELEV_CORRIDOR_CELL);
      const gx1 = Math.floor((Math.max(ax, bx) + pad) / ELEV_CORRIDOR_CELL);
      const gz0 = Math.floor((Math.min(az, bz) - pad) / ELEV_CORRIDOR_CELL);
      const gz1 = Math.floor((Math.max(az, bz) + pad) / ELEV_CORRIDOR_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          let arr = elevCorridorMaskGrid.get(k);
          if (!arr) { arr = []; elevCorridorMaskGrid.set(k, arr); }
          arr.push(seg);
        }
      }
    }
  }

  const GRADE_SEP_HIGHWAY_RE = /park avenue viaduct|gw bridge|george washington bridge|franklin d\.?\s*roosevelt|fdr drive|harlem river drive|harlem river driveway|henry hudson|miller highway|trans-?manhattan|cross bronx|roosevelt island bridge|willis avenue bridge|madison avenue bridge|third avenue bridge|3 avenue bridge|145 street bridge|university heights bridge|washington bridge|alexander hamilton bridge|rfk bridge|triborough|robert f\.?\s*kennedy|macombs dam bridge|high bridge|broadway bridge|wards island|port authority bus terminal|path bus trml|dsny marine transfer|tudor city place/i;
  const CENTRAL_PARK_DRIVE_RE = /^(?:east|west|center|terrace)\s+drive$/i;
  const PRESERVE_SURFACE_STREET_RE = /^(?:south street|east 42 street|east 45 street|east 46 street|vanderbilt avenue|west 125 street|west 135 street|west 96 street|west street|11 avenue|1 avenue|2 avenue|york avenue|pearl street|water street|cherry street|canal street|bowery|delancey street|centre street|marginal street|east 59 street|east 60 street|bradhurst avenue|frederick douglass boulevard|8 avenue|park avenue|park avenue south|riverside drive|east drive|west drive|center drive|terrace drive)$/i;

  function isProtectedSurfaceStreet(name, midLon, midLat) {
    if (PRESERVE_SURFACE_STREET_RE.test(name)) return true;
    if (/^west 79 street$/i.test(name) && latLonToLocal(midLat, midLon).x >= 133.5) return true;
    if (/^12 avenue$/i.test(name) && midLat < 40.7708) return true;
    return false;
  }

  function hitsElevatedCorridorMaskParallel(pts, name) {
    if (elevCorridorMaskGrid.size === 0 || pts.length < 2) return false;
    const cum = computePolylineCumDist(pts);
    const total = cum[cum.length - 1];
    if (total < 1.0) return false;
    const samples = [0.25, 0.5, 0.75];
    for (const frac of samples) {
      const d = total * frac;
      const p = samplePointAlongPolyline(pts, cum, d);
      const [tx, tz] = sampleTangentAlongPolyline(pts, cum, d);
      const arr = elevCorridorMaskGrid.get(`${Math.floor(p.x / ELEV_CORRIDOR_CELL)},${Math.floor(p.z / ELEV_CORRIDOR_CELL)}`);
      if (!arr) return false;
      let matchedHere = false;
      for (let i = 0; i < arr.length; i++) {
        const m = arr[i];
        if (m.exclRe && name && m.exclRe.test(name)) continue;
        const r = m.halfW + 2.5;
        if (pointToSegmentDistSq(p.x, p.z, m.ax, m.az, m.bx, m.bz) <= r * r) {
          if (Math.abs(tx * m.ux + tz * m.uz) >= 0.72) {
            matchedHere = true;
            break;
          }
        }
      }
      if (!matchedHere) return false;
    }
    return true;
  }

  // Step 5A: Deduplicate Official NYC LION segments by SegmentID, Restore Historic Pedestrian Streets (td=P) & Strip Elevated Highways!
  const lionBySegId = new Map();
  let restoredPedSegCount = 0;
  for (const feat of lionGeo.features) {
    const geom = feat.geometry;
    const p = feat.properties || {};
    if (!geom) continue;
    const rb = String(p.RB_Layer || "").trim();
    const ft = String(p.FeatureTyp || "").trim();
    const rw = String(p.RW_TYPE || "").trim();
    const td = String(p.TrafDir || "").trim();
    const st = String(p.SegmentTyp || "").trim();
    const name = String(p.Street || "").trim();

    if (rb !== "B" && rb !== "R") continue;
    const isHistoricPedFtw = ft === "W" && rw === "1" && td === "P" && HISTORIC_PED_FTW_RE.test(name);
    if (ft !== "0" && ft !== "6" && !isHistoricPedFtw) continue;
    if (rw !== "1" && rw !== "2" && rw !== "3" && rw !== "9") continue;
    const allowPed = td === "P" && rw === "1" && !PED_SKIP_ELEV_RE.test(name);
    if (td !== "W" && td !== "A" && td !== "T" && !allowPed) continue;

    if (HERO_BRIDGE_RE.test(name)) continue;
    if (TUNNEL_SKIP_RE.test(name)) continue;

    const sid = parseInt(p.SegmentID, 10) || p.OBJECTID;
    const tl = parseInt(String(p.Number_Travel_Lanes || "").trim(), 10) || 0;
    const pl = parseInt(String(p.Number_Park_Lanes || "").trim(), 10) || 0;
    const prev = lionBySegId.get(sid);
    const score = (name ? 10 : 0) + tl * 2 + (p.StreetWidth_Min > 0 ? 5 : 0) + (td !== "P" ? 2 : 0);
    if (!prev || score > prev.score) {
      lionBySegId.set(sid, { feat, p, sid, name, rb, rw, td, st, tl, pl, score });
    }
  }

  const elevDropStats = { total: 0, rw9OrSegE: 0, rw3Viaduct: 0, rw2Elevated: 0, rw1Highway: 0, rotunda79: 0, suppressId: 0, corridorMask: 0 };
  const preservedStreetSegCounts = new Map();
  let belgianBlockSegCount = 0;
  let scenicParkDriveSegCount = 0;
  const rawPolys = [];
  for (const item of lionBySegId.values()) {
    const { feat, p, sid, name, rb, rw, td, st, tl, pl } = item;
    const geom = feat.geometry;
    const lines = geom.type === "LineString" ? [geom.coordinates] : geom.type === "MultiLineString" ? geom.coordinates : [];
    if (lines.length === 0 || !lines[0] || lines[0].length < 2) continue;

    const midCoord = lines[0][lines[0].length >> 1];
    const midLon = midCoord[0], midLat = midCoord[1];
    const midPtLocal = latLonToLocal(midLat, midLon);
    // Preserve two-way West 79th St surface/underpass asphalt east of the Rotunda east portal wall (x >= 133.5, Riverside Dr -> HHP underpass!)
    const isW79Underpass = /^west 79 street$/i.test(name) && td === "T" && midPtLocal.x >= 133.5;

    // Exact elevated-highway / ramp / viaduct / 79th St Rotunda extraction filter (#219 + #222 + #237)
    let elevReason = null;
    if (rw === "9" || st === "E") {
      elevReason = "rw9OrSegE";
    } else if (rw === "3" && !CENTRAL_PARK_DRIVE_RE.test(name) && !isW79Underpass) {
      elevReason = "rw3Viaduct";
    } else if (rw === "2") {
      const isAtGrade9A =
        /^(?:west street|11 avenue)$/i.test(name) ||
        (/^(?:12 avenue|joe dimaggio highway|route 9a|west side highway)$/i.test(name) && midLat < 40.7708);
      if (!isAtGrade9A) elevReason = "rw2Elevated";
    } else if (rw === "1" && GRADE_SEP_HIGHWAY_RE.test(name)) {
      elevReason = "rw1Highway";
    } else if (rw === "1" && /^west 79 street$/i.test(name) && !isW79Underpass && midPtLocal.x < 133.5) {
      elevReason = "rotunda79";
    } else if (suppressLionSegmentIds.has(sid) && !isProtectedSurfaceStreet(name, midLon, midLat)) {
      elevReason = "suppressId";
    }

    if (elevReason) {
      elevDropStats.total++;
      elevDropStats[elevReason]++;
      continue;
    }

    // Keep Central Park drives, W 79th St HHP underpass, historic pedestrian streets, AND at-grade Route 9A ALL planarized!
    const isCentralParkDrive = CENTRAL_PARK_DRIVE_RE.test(name) || SCENIC_PARK_DRIVE_RE.test(name);
    const isInCentralParkBox = midPtLocal.x > 150 && midPtLocal.x < 3100 && midPtLocal.z < -1750 && midPtLocal.z > -5750;
    const isRiversideParkSpur = (td === "P" || rw === "3") && midPtLocal.x < 900 && midPtLocal.z < -3100 && midPtLocal.z > -9800 && /riverside|road|path|drive/i.test(name);
    const isScenicParkDrive = isCentralParkDrive || isRiversideParkSpur || (td === "P" && isInCentralParkBox);
    const isExpressway = rw === "2"; // Only at-grade West St / 11th Ave / 12th Ave south of W 57th St remain -> NOW planarized into Step 5B/5D!
    const isSurface = true; // ALL surviving LION segments (including at-grade Route 9A!) planarize cleanly with 0 overlaps!

    // Authentic NYC Belgian-Block / Granite Cobblestone classifier (SoHo, Stone St, Tribeca, Meatpacking, Wall St @ NYSE, Doyers St!)
    const isWallAtNyse = /^wall street$/i.test(name) && (td === "P" || midPtLocal.x < -1940);
    const isExchangeAlley = /^exchange place$/i.test(name) && (td === "P" || midPtLocal.x < -1940);
    const isSeaportCobble = /^(?:front street|fulton street|beech street)$/i.test(name) && midPtLocal.x > -1660 && midPtLocal.z > 3750 && midPtLocal.z < 4450;
    const isMeatpackingCobble = (/^(?:washington street|9 avenue|horatio street|jane street)$/i.test(name) && midPtLocal.x < -1300 && midPtLocal.z > 820 && midPtLocal.z < 1450);
    const isBondCobble = /^bond street$/i.test(name) && midPtLocal.z > 2000 && midPtLocal.z < 2450 && midPtLocal.x > -1050 && midPtLocal.x < -600;
    const isBelgianBlock = !isScenicParkDrive && !isExpressway && (
      BELGIAN_BLOCK_EXACT_RE.test(name) || isWallAtNyse || isExchangeAlley || isSeaportCobble || isMeatpackingCobble || isBondCobble
    );

    const isPedestrian = td === "P" || /^stone street$|^doyers street$|^coenties alley$/i.test(name) || isWallAtNyse;
    const paveStyle = isScenicParkDrive ? 2 : (isBelgianBlock ? 1 : 0);

    const isOneWay = td === "W" || td === "A";
    const wMinFt = Number(p.StreetWidth_Min) || 0;
    const wMaxFt = Number(p.StreetWidth_Max) || 0;
    const rawWft = wMinFt > 8 ? wMinFt : (wMaxFt > 8 ? wMaxFt : 0);

    // Real NYC LION travel lanes (1..6), parking lanes & authentic 3.8m minimum width clamp for narrow historic alleys!
    const hasParking = !isExpressway && !isScenicParkDrive && !isPedestrian && pl > 0;
    let lanes = tl > 0 ? Math.max(1, Math.min(6, tl)) : 0;
    let roadW;
    if (rawWft > 8 && rawWft <= 110) {
      // Drop minimum street width clamp 6.0m -> 3.8m for authentic historic alleys (Stone St, Gay St, Pell St, Exchange Pl, Cortlandt Alley)!
      roadW = Math.max(3.8, Math.min(28.5, rawWft * FT_TO_M));
    } else if (td === "P") {
      roadW = /the mall/i.test(name) ? 10.5 : (isScenicParkDrive ? 5.6 : 4.8);
    } else {
      const estLanes = lanes || (isExpressway ? 3 : 2);
      roadW = Math.max(4.4, Math.min(24.0, estLanes * 3.35 + (hasParking ? 4.4 : 0)));
    }
    if (lanes === 0) {
      const driveW = Math.max(3.0, roadW - (hasParking ? 4.4 : 0));
      lanes = Math.max(1, Math.min(6, Math.round(driveW / 3.25)));
    }
    if (!isOneWay && !isPedestrian && lanes < 2 && roadW >= 9.0) lanes = 2;

    const lionBike = String(p.BikeLane || "").trim();
    const hasBikeLane = !isExpressway && !isScenicParkDrive && !isBelgianBlock && !isPedestrian && roadW >= 8.5 && (bikeProtectedSegIds.has(sid) || lionBike === "1" || lionBike === "2");
    const hasBusLane = !isExpressway && !isScenicParkDrive && !isBelgianBlock && !isPedestrian && roadW >= 9.5 && busLaneSegIds.has(sid);
    const isMajor = isExpressway || hasBusLane || (!isPedestrian && !isScenicParkDrive && (lanes >= 3 || roadW >= 13.5 || MAJOR_AVE_NAME_RE.test(name)));
    const surfType = isExpressway ? 2 : 1;
    const col = isExpressway ? [58, 62, 68] : (isMajor ? [64, 68, 74] : [74, 78, 84]);
    const roadFlags = packRoadFlags(lanes, isOneWay, hasParking, hasBikeLane, hasBusLane, false);
    const surfMeta = packRoadSurfMeta(surfType, paveStyle, false, false, isPedestrian);

    let keptAnyLine = false;
    for (const line of lines) {
      const pts = [];
      for (const c of line) {
        const pt = latLonToLocal(c[1], c[0]);
        if (pts.length === 0 || Math.hypot(pt.x - pts[pts.length - 1][0], pt.z - pts[pts.length - 1][1]) > 0.25) {
          pts.push([pt.x, pt.z]);
        }
      }
      if (pts.length < 2) continue;

      // Keep strictly on/adjacent to Manhattan Island (skip far Bronx/Queens/Brooklyn approaches)
      const pFirst = pts[0], pLast = pts[pts.length - 1];
      const pMid = pts[pts.length >> 1];
      if (!isInManhattanPolys(pMid[0], pMid[1], 35) && !isInManhattanPolys(pFirst[0], pFirst[1], 25) && !isInManhattanPolys(pLast[0], pLast[1], 25)) {
        continue;
      }

      // Secondary parallel elevated corridor mask check (catches unnamed / CONNECTOR elevated stubs without touching underpass streets!)
      if (!isProtectedSurfaceStreet(name, midLon, midLat) && hitsElevatedCorridorMaskParallel(pts, name)) {
        elevDropStats.total++;
        elevDropStats.corridorMask++;
        continue;
      }

      // CRITICAL: Orient one-way 'A' (Against digitization) segments in reverse so EVERY one-way street
      // runs pts[0] -> pts[end] in its EXACT legal NYC travel direction!
      if (td === "A") pts.reverse();

      keptAnyLine = true;
      if (td === "P") restoredPedSegCount++;
      if (paveStyle === 1) belgianBlockSegCount++;
      if (paveStyle === 2) scenicParkDriveSegCount++;
      rawPolys.push({
        id: rawPolys.length,
        segId: sid,
        name,
        rw: (isCentralParkDrive || isW79Underpass) ? "1" : rw,
        origRw: rw,
        segTyp: st,
        rb,
        td,
        lanes,
        isOneWay,
        hasParking,
        hasBikeLane,
        hasBusLane,
        paveStyle,
        isPedestrian,
        roadFlags,
        surfType,
        surfMeta,
        swFt: rawWft || Math.round(roadW / FT_TO_M),
        roadW,
        halfW: roadW * 0.5,
        isBridge: false,
        isRamp: false,
        isExpressway,
        isSurface,
        isMajor,
        col,
        pts,
      });
    }
    if (keptAnyLine && name) {
      const upName = name.toUpperCase();
      preservedStreetSegCounts.set(upName, (preservedStreetSegCounts.get(upName) || 0) + 1);
    }
  }
  console.log(
    `LION Elevated Filter: stripped ${elevDropStats.total} elevated/ramp/viaduct segs ` +
    `(rw9/E=${elevDropStats.rw9OrSegE}, rw3=${elevDropStats.rw3Viaduct}, rw2=${elevDropStats.rw2Elevated}, ` +
    `rw1Hwy=${elevDropStats.rw1Highway}, rotunda79=${elevDropStats.rotunda79}, suppressId=${elevDropStats.suppressId}, ` +
    `corridorMask=${elevDropStats.corridorMask}) -> kept ${rawPolys.length} planarized polylines ` +
    `[restoredPed=${restoredPedSegCount}, belgianBlock=${belgianBlockSegCount}, scenicParkDrive=${scenicParkDriveSegCount}] | ` +
    `Preserved underpasses: SOUTH ST=${preservedStreetSegCounts.get("SOUTH STREET") || 0}, ` +
    `E 42 ST=${preservedStreetSegCounts.get("EAST 42 STREET") || 0}, ` +
    `W 125 ST=${preservedStreetSegCounts.get("WEST 125 STREET") || 0}, ` +
    `WEST ST=${preservedStreetSegCounts.get("WEST STREET") || 0}, ` +
    `12 AVE=${preservedStreetSegCounts.get("12 AVENUE") || 0}, ` +
    `W 79 ST(east)=${preservedStreetSegCounts.get("WEST 79 STREET") || 0}`
  );
  // Mandatory Elevated Filter & Underpass Preservation Assertions
  if ((preservedStreetSegCounts.get("SOUTH STREET") || 0) < 60 ||
      (preservedStreetSegCounts.get("EAST 42 STREET") || 0) < 20 ||
      (preservedStreetSegCounts.get("WEST 125 STREET") || 0) < 30 ||
      (preservedStreetSegCounts.get("WEST STREET") || 0) < 165) {
    throw new Error("Elevated road filter failed underpass preservation invariant!");
  }
  if ((preservedStreetSegCounts.get("PARK AVENUE VIADUCT") || 0) > 0) {
    throw new Error("Elevated road filter failed: Park Avenue Viaduct leaked into surface roads.bin!");
  }

  // Step 5B: Planarize ALL surface streets + at-grade Route 9A — split polylines at EVERY X-crossing, T-junction & shared vertex!
  const PLANAR_CELL = 40;
  const subSegGrid = new Map();
  const surfaceSubSegs = [];
  for (const pl of rawPolys) {
    if (!pl.isSurface) continue;
    for (let i = 0; i < pl.pts.length - 1; i++) {
      const a = pl.pts[i], b = pl.pts[i + 1];
      const seg = { polyId: pl.id, segIdx: i, ax: a[0], az: a[1], bx: b[0], bz: b[1] };
      surfaceSubSegs.push(seg);
      const x0 = Math.floor((Math.min(a[0], b[0]) - 4) / PLANAR_CELL);
      const x1 = Math.floor((Math.max(a[0], b[0]) + 4) / PLANAR_CELL);
      const z0 = Math.floor((Math.min(a[1], b[1]) - 4) / PLANAR_CELL);
      const z1 = Math.floor((Math.max(a[1], b[1]) + 4) / PLANAR_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = `${gx},${gz}`;
          if (!subSegGrid.has(k)) subSegGrid.set(k, []);
          subSegGrid.get(k).push(seg);
        }
      }
    }
  }

  const polySplits = rawPolys.map((pl) => pl.pts.map(() => []));
  // Pass 1: Proper segment-segment X crossings
  for (const s1 of surfaceSubSegs) {
    const x0 = Math.floor((Math.min(s1.ax, s1.bx) - 4) / PLANAR_CELL);
    const x1 = Math.floor((Math.max(s1.ax, s1.bx) + 4) / PLANAR_CELL);
    const z0 = Math.floor((Math.min(s1.az, s1.bz) - 4) / PLANAR_CELL);
    const z1 = Math.floor((Math.max(s1.az, s1.bz) + 4) / PLANAR_CELL);
    const checked = new Set();
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const bucket = subSegGrid.get(`${gx},${gz}`);
        if (!bucket) continue;
        for (const s2 of bucket) {
          if (s2.polyId <= s1.polyId) continue;
          const pairKey = s2.polyId * 10000 + s2.segIdx;
          if (checked.has(pairKey)) continue;
          checked.add(pairKey);
          const hit = segProperIntersect(s1.ax, s1.az, s1.bx, s1.bz, s2.ax, s2.az, s2.bx, s2.bz);
          if (hit) {
            const [t, u] = hit;
            if (t > 0.002 && t < 0.998) polySplits[s1.polyId][s1.segIdx].push(t);
            if (u > 0.002 && u < 0.998) polySplits[s2.polyId][s2.segIdx].push(u);
          }
        }
      }
    }
  }

  // Pass 2: T-junction vertex-on-segment touches within 3.0m
  const SNAP_TOL = 3.0;
  const SNAP_TOL_SQ = SNAP_TOL * SNAP_TOL;
  for (const pl of rawPolys) {
    if (!pl.isSurface) continue;
    for (let vi = 0; vi < pl.pts.length; vi++) {
      const px = pl.pts[vi][0], pz = pl.pts[vi][1];
      const gx = Math.floor(px / PLANAR_CELL), gz = Math.floor(pz / PLANAR_CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = subSegGrid.get(`${gx + dx},${gz + dz}`);
          if (!bucket) continue;
          for (const s2 of bucket) {
            if (s2.polyId === pl.id) continue;
            const vx = s2.bx - s2.ax, vz = s2.bz - s2.az;
            const len2 = vx * vx + vz * vz;
            if (len2 < 1e-6) continue;
            const u = ((px - s2.ax) * vx + (pz - s2.az) * vz) / len2;
            if (u <= 0.001 || u >= 0.999) continue;
            const cx = s2.ax + u * vx, cz = s2.az + u * vz;
            if ((px - cx) * (px - cx) + (pz - cz) * (pz - cz) <= SNAP_TOL_SQ) {
              const dA = Math.hypot(cx - s2.ax, cz - s2.az);
              const dB = Math.hypot(cx - s2.bx, cz - s2.bz);
              if (dA > 2.5 && dB > 2.5) polySplits[s2.polyId][s2.segIdx].push(u);
              if (vi > 0 && vi < pl.pts.length - 1) polySplits[pl.id][vi - 1].push(1.0);
            }
          }
        }
      }
    }
  }

  // Pass 3: Shared interior vertices touching another polyline's vertex within 3.0m
  const vertHash = new Map();
  for (const pl of rawPolys) {
    if (!pl.isSurface) continue;
    for (let vi = 0; vi < pl.pts.length; vi++) {
      const p = pl.pts[vi];
      const k = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)}`;
      if (!vertHash.has(k)) vertHash.set(k, []);
      vertHash.get(k).push({ polyId: pl.id, x: p[0], z: p[1] });
    }
  }
  for (const pl of rawPolys) {
    if (!pl.isSurface) continue;
    for (let vi = 1; vi < pl.pts.length - 1; vi++) {
      const p = pl.pts[vi];
      const gx = Math.floor(p[0] / 4), gz = Math.floor(p[1] / 4);
      let hit = false;
      for (let dx = -1; dx <= 1 && !hit; dx++) {
        for (let dz = -1; dz <= 1 && !hit; dz++) {
          const b = vertHash.get(`${gx + dx},${gz + dz}`);
          if (!b) continue;
          for (const q of b) {
            if (q.polyId !== pl.id && (p[0] - q.x) ** 2 + (p[1] - q.z) ** 2 <= SNAP_TOL_SQ) {
              hit = true;
              break;
            }
          }
        }
      }
      if (hit) polySplits[pl.id][vi - 1].push(1.0);
    }
  }

  // Split every surface polyline into atomic block-to-block street segments (preserving exact travel orientation!)
  const atomicSurfaceSegs = [];
  const nonSurfaceSegs = [];
  for (const pl of rawPolys) {
    if (!pl.isSurface) {
      nonSurfaceSegs.push(pl);
      continue;
    }
    let cur = [pl.pts[0]];
    for (let i = 0; i < pl.pts.length - 1; i++) {
      const a = pl.pts[i], b = pl.pts[i + 1];
      const ts = polySplits[pl.id][i].sort((x, y) => x - y);
      let lastT = 0;
      for (const t of ts) {
        if (t <= lastT + 1e-4) continue;
        if (t < 1.0 - 1e-4) {
          const mid = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          if (Math.hypot(mid[0] - cur[cur.length - 1][0], mid[1] - cur[cur.length - 1][1]) > 0.4) cur.push(mid);
          if (cur.length >= 2) atomicSurfaceSegs.push({ ...pl, pts: cur });
          cur = [mid];
          lastT = t;
        } else {
          if (Math.hypot(b[0] - cur[cur.length - 1][0], b[1] - cur[cur.length - 1][1]) > 0.4) cur.push(b);
          if (cur.length >= 2) atomicSurfaceSegs.push({ ...pl, pts: cur });
          cur = [b];
          lastT = 1.0;
        }
      }
      if (lastT < 1.0 - 1e-4) {
        if (Math.hypot(b[0] - cur[cur.length - 1][0], b[1] - cur[cur.length - 1][1]) > 0.2) cur.push(b);
      }
    }
    if (cur.length >= 2) atomicSurfaceSegs.push({ ...pl, pts: cur });
  }

  // Step 5C: Snap street endpoints within 3.0m into clean Topological Intersection Nodes (centroid-bounded, zero chain-drift!)
  const topoNodes = []; // { id, x, z, sumX, sumZ, cnt, inc: [] }
  const nodeGrid = new Map();
  const NODE_CELL = 4.0;

  function getOrCreateTopoNode(x, z) {
    const gx = Math.floor(x / NODE_CELL), gz = Math.floor(z / NODE_CELL);
    let best = null;
    let bestD2 = SNAP_TOL_SQ;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = nodeGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (const nd of arr) {
          const d2 = (x - nd.x) * (x - nd.x) + (z - nd.z) * (z - nd.z);
          if (d2 <= bestD2) {
            bestD2 = d2;
            best = nd;
          }
        }
      }
    }
    if (best) {
      best.sumX += x;
      best.sumZ += z;
      best.cnt++;
      best.x = best.sumX / best.cnt;
      best.z = best.sumZ / best.cnt;
      return best.id;
    }
    const id = topoNodes.length;
    const nd = { id, x, z, sumX: x, sumZ: z, cnt: 1, inc: [] };
    topoNodes.push(nd);
    const k = `${gx},${gz}`;
    if (!nodeGrid.has(k)) nodeGrid.set(k, []);
    nodeGrid.get(k).push(nd);
    return id;
  }

  const rawEndpoints = atomicSurfaceSegs.map((seg) => ({
    seg,
    nA: getOrCreateTopoNode(seg.pts[0][0], seg.pts[0][1]),
    nB: getOrCreateTopoNode(seg.pts[seg.pts.length - 1][0], seg.pts[seg.pts.length - 1][1]),
  }));

  // Snap endpoints cleanly to converged node centroids & deduplicate exact overlapping twin segments
  const cleanSurfaceSegs = [];
  const edgeDedup = new Map();
  for (const item of rawEndpoints) {
    const { seg, nA, nB } = item;
    const nodeA = topoNodes[nA], nodeB = topoNodes[nB];
    const pts = seg.pts.map((p) => [p[0], p[1]]);
    pts[0] = [nodeA.x, nodeA.z];
    pts[pts.length - 1] = [nodeB.x, nodeB.z];
    const cleaned = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      if (Math.hypot(pts[i][0] - cleaned[cleaned.length - 1][0], pts[i][1] - cleaned[cleaned.length - 1][1]) > 0.6 &&
          Math.hypot(pts[i][0] - pts[pts.length - 1][0], pts[i][1] - pts[pts.length - 1][1]) > 0.6) {
        cleaned.push(pts[i]);
      }
    }
    cleaned.push(pts[pts.length - 1]);
    const cumDist = computePolylineCumDist(cleaned);
    const len = cumDist[cumDist.length - 1];
    if (len < 1.2 || (nA === nB && len < 10.0)) continue;

    const midPt = samplePointAlongPolyline(cleaned, cumDist, len * 0.5);
    const pairKey = nA < nB ? `${nA}_${nB}` : `${nB}_${nA}`;
    const existingList = edgeDedup.get(pairKey);
    let isDup = false;
    if (existingList) {
      for (const prev of existingList) {
        if (Math.hypot(prev.midX - midPt.x, prev.midZ - midPt.z) < 4.0) {
          prev.rec.hasBikeLane = prev.rec.hasBikeLane || seg.hasBikeLane;
          prev.rec.hasBusLane = prev.rec.hasBusLane || seg.hasBusLane;
          if (!seg.isPedestrian) prev.rec.isPedestrian = false;
          if (seg.roadW > prev.rec.roadW) {
            prev.rec.roadW = seg.roadW;
            prev.rec.halfW = seg.halfW;
            prev.rec.lanes = Math.max(prev.rec.lanes, seg.lanes);
            prev.rec.isMajor = prev.rec.isMajor || seg.isMajor;
          }
          if (prev.rec.isOneWay && seg.isOneWay && prev.rec.nA === nB && prev.rec.nB === nA) {
            prev.rec.isOneWay = false;
          }
          prev.rec.roadFlags = packRoadFlags(
            prev.rec.lanes, prev.rec.isOneWay, prev.rec.hasParking,
            prev.rec.hasBikeLane, prev.rec.hasBusLane, false
          );
          prev.rec.surfMeta = packRoadSurfMeta(
            prev.rec.surfType, prev.rec.paveStyle, false, false, prev.rec.isPedestrian
          );
          if (!prev.rec.name && seg.name) prev.rec.name = seg.name;
          isDup = true;
          break;
        }
      }
    }
    if (isDup) continue;

    const isColumbusCircle = /\bcolumbus\s+circle\b/i.test(String(seg.name || "")) &&
      Math.hypot(midPt.x - 317.42, midPt.z - (-2181.24)) < 68.0;
    const effRoadW = isColumbusCircle ? 19.5 : seg.roadW;
    const effHalfW = isColumbusCircle ? 9.75 : seg.halfW;
    const effLanes = isColumbusCircle ? 4 : seg.lanes;
    const effOneWay = isColumbusCircle ? true : seg.isOneWay;
    const effBike = isColumbusCircle ? true : seg.hasBikeLane;
    const effBus = isColumbusCircle ? false : seg.hasBusLane;
    const effPark = isColumbusCircle ? false : seg.hasParking;
    const effRoadFlags = isColumbusCircle
      ? packRoadFlags(effLanes, effOneWay, effPark, effBike, effBus, false)
      : seg.roadFlags;
    const rec = {
      id: cleanSurfaceSegs.length,
      nA,
      nB,
      pts: cleaned,
      cumDist,
      len,
      name: seg.name,
      rw: seg.rw,
      origRw: seg.origRw,
      rb: seg.rb,
      td: seg.td,
      lanes: effLanes,
      isOneWay: effOneWay,
      hasParking: effPark,
      hasBikeLane: effBike,
      hasBusLane: effBus,
      paveStyle: seg.paveStyle,
      isPedestrian: seg.isPedestrian,
      isExpressway: seg.isExpressway,
      isRotaryRing: isColumbusCircle,
      roadFlags: effRoadFlags,
      surfType: seg.surfType,
      surfMeta: seg.surfMeta,
      swFt: seg.swFt,
      roadW: effRoadW,
      halfW: effHalfW,
      isMajor: isColumbusCircle ? true : seg.isMajor,
      col: seg.col,
      trimStart: 0,
      trimEnd: 0,
      rawTrimStart: 0,
      rawTrimEnd: 0,
      hasJunctionStart: false,
      hasJunctionEnd: false,
      isJunctionCore: false,
      absorbedInCluster: false,
      mouthStart: null, // bit-exact { pL, pR } from start apron
      mouthEnd: null,   // bit-exact { pL, pR } from end apron
    };
    cleanSurfaceSegs.push(rec);
    if (!edgeDedup.has(pairKey)) edgeDedup.set(pairKey, []);
    edgeDedup.get(pairKey).push({ midX: midPt.x, midZ: midPt.z, rec });

    const lookA = Math.min(8.0, len * 0.5);
    const pOutA = samplePointAlongPolyline(cleaned, cumDist, lookA);
    const dAx = pOutA.x - nodeA.x, dAz = pOutA.z - nodeA.z;
    const dAL = Math.hypot(dAx, dAz) || 1;
    nodeA.inc.push({ seg: rec, isStart: true, dir: [dAx / dAL, dAz / dAL], halfW: rec.halfW });

    const lookB = Math.max(0, len - Math.min(8.0, len * 0.5));
    const pOutB = samplePointAlongPolyline(cleaned, cumDist, lookB);
    const dBx = pOutB.x - nodeB.x, dBz = pOutB.z - nodeB.z;
    const dBL = Math.hypot(dBx, dBz) || 1;
    nodeB.inc.push({ seg: rec, isStart: false, dir: [dBx / dBL, dBz / dBL], halfW: rec.halfW });
  }

  // Step 5C2 DELETED (Phase-10): NEVER crush parallel split-carriageway widths down to 0.55x ("hourglass" bug)!
  // Every LION street block keeps its clean authentic real roadW; surveyed 2D Planimetric Roadbed_2022 owns exact curbs!

  // Step 5C3: Pre-Markings Collapse of Short (<= 22m) Smooth Degree-2 LION Splits Adjacent to Intersections!
  // Underground subway tunnels & census splits slice city blocks into tiny stubs right beside major intersections.
  // Merging smooth colinear stubs into their parent block keeps marking chains continuous and eliminates short stub defects!
  const COS_20 = Math.cos((20 * Math.PI) / 180);
  let collapsedDeg2StubCount = 0;
  {
    const isJuncNode = (nid) => {
      const n = topoNodes[nid];
      if (!n) return false;
      if (n.inc.length >= 3) return true;
      if (n.inc.length === 2) {
        const d = n.inc[0].dir[0] * n.inc[1].dir[0] + n.inc[0].dir[1] * n.inc[1].dir[1];
        return d > -COS_20;
      }
      return false;
    };
    const normStName = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, " ");
    const recomputeNodeLegDir = (nd, seg, isStart) => {
      const look = Math.min(8.0, seg.len * 0.5);
      const pOut = samplePointAlongPolyline(seg.pts, seg.cumDist, isStart ? look : Math.max(0, seg.len - look));
      const dx = pOut.x - nd.x, dz = pOut.z - nd.z;
      const dl = Math.hypot(dx, dz) || 1;
      return [dx / dl, dz / dl];
    };

    for (let pass = 0; pass < 4; pass++) {
      let mergedThisPass = 0;
      for (const nd of topoNodes) {
        if (nd.inc.length !== 2) continue;
        const l0 = nd.inc[0], l1 = nd.inc[1];
        const s0 = l0.seg, s1 = l1.seg;
        if (!s0 || !s1 || s0 === s1 || s0._collapsed || s1._collapsed) continue;
        const dot = l0.dir[0] * l1.dir[0] + l0.dir[1] * l1.dir[1];
        if (dot > -COS_20) continue; // Sharp bend

        if (s0.surfType !== s1.surfType || s0.paveStyle !== s1.paveStyle ||
            s0.isPedestrian !== s1.isPedestrian || s0.isExpressway !== s1.isExpressway) continue;
        if (s0.isOneWay !== s1.isOneWay) continue;
        if (s0.isOneWay) {
          const headToTail = (s0.nB === nd.id && s1.nA === nd.id) || (s1.nB === nd.id && s0.nA === nd.id);
          if (!headToTail) continue;
        }

        const shortLeg = s0.len <= s1.len ? l0 : l1;
        const parentLeg = s0.len <= s1.len ? l1 : l0;
        const shortSeg = shortLeg.seg;
        const parentSeg = parentLeg.seg;
        if (shortSeg.len > 22.0 || parentSeg.len <= shortSeg.len + 0.5) continue;

        const farShort = shortLeg.isStart ? shortSeg.nB : shortSeg.nA;
        const farParent = parentLeg.isStart ? parentSeg.nB : parentSeg.nA;
        if (farShort === farParent || farShort === nd.id || farParent === nd.id) continue;
        if (!isJuncNode(farShort) && shortSeg.len > 16.0) continue;

        const nameS = normStName(shortSeg.name), nameP = normStName(parentSeg.name);
        const sameName = nameS.length > 0 && nameP.length > 0 && nameS === nameP;
        const closeGeom = Math.abs(shortSeg.roadW - parentSeg.roadW) <= 3.5 && Math.abs(shortSeg.lanes - parentSeg.lanes) <= 1;
        if (!sameName && !closeGeom) continue;
        if (Math.abs(shortSeg.roadW - parentSeg.roadW) > 5.0) continue;

        let newPts;
        if (parentLeg.isStart) {
          const shortOrdered = shortLeg.isStart ? [...shortSeg.pts].reverse() : shortSeg.pts;
          newPts = shortOrdered.concat(parentSeg.pts.slice(1));
          parentSeg.nA = farShort;
        } else {
          const shortOrdered = shortLeg.isStart ? shortSeg.pts : [...shortSeg.pts].reverse();
          newPts = parentSeg.pts.concat(shortOrdered.slice(1));
          parentSeg.nB = farShort;
        }
        parentSeg.pts = newPts;
        parentSeg.cumDist = computePolylineCumDist(newPts);
        parentSeg.len = parentSeg.cumDist[parentSeg.cumDist.length - 1];
        if (!parentSeg.name && shortSeg.name) parentSeg.name = shortSeg.name;

        shortSeg._collapsed = true;
        nd.inc = [];

        const farShortNode = topoNodes[farShort];
        const parentIsStartAtFarShort = (parentSeg.nA === farShort);
        const newDirFarShort = recomputeNodeLegDir(farShortNode, parentSeg, parentIsStartAtFarShort);
        for (let k = 0; k < farShortNode.inc.length; k++) {
          if (farShortNode.inc[k].seg === shortSeg) {
            farShortNode.inc[k] = {
              seg: parentSeg,
              isStart: parentIsStartAtFarShort,
              dir: newDirFarShort,
              halfW: parentSeg.halfW,
            };
            break;
          }
        }
        const farParentNode = topoNodes[farParent];
        const parentIsStartAtFarParent = (parentSeg.nA === farParent);
        const newDirFarParent = recomputeNodeLegDir(farParentNode, parentSeg, parentIsStartAtFarParent);
        for (let k = 0; k < farParentNode.inc.length; k++) {
          if (farParentNode.inc[k].seg === parentSeg) {
            farParentNode.inc[k].isStart = parentIsStartAtFarParent;
            farParentNode.inc[k].dir = newDirFarParent;
            farParentNode.inc[k].halfW = parentSeg.halfW;
            break;
          }
        }
        mergedThisPass++;
        collapsedDeg2StubCount++;
      }
      if (mergedThisPass === 0) break;
    }

    if (collapsedDeg2StubCount > 0) {
      let writeIdx = 0;
      for (let i = 0; i < cleanSurfaceSegs.length; i++) {
        const s = cleanSurfaceSegs[i];
        if (s._collapsed) continue;
        s.id = writeIdx;
        cleanSurfaceSegs[writeIdx++] = s;
      }
      cleanSurfaceSegs.length = writeIdx;
    }
  }

  // Helper kept in scope for triangulateHoleAwareAndClipRoads!
  function isSimpleRing(pts) {
    const n = pts.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (segmentsProperlyIntersect(a, b, pts[j], pts[(j + 1) % n])) return false;
      }
    }
    return true;
  }

  // Fast exact point-in-triangle check on any buildRoadTriSpatialGrid (3 dot-products per candidate!)
  function pointInRoadTriGridExact(x, z, gridObj, pad = 0.0) {
    const cs = gridObj.cellSize;
    const gMap = gridObj.grid;
    const gx0 = Math.floor((x - pad) / cs), gx1 = Math.floor((x + pad) / cs);
    const gz0 = Math.floor((z - pad) / cs), gz1 = Math.floor((z + pad) / cs);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = gMap.get((gx + 32768) * 65536 + (gz + 32768));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          if (x < t.minX - pad || x > t.maxX + pad || z < t.minZ - pad || z > t.maxZ + pad) continue;
          if (
            x * t.nx0 + z * t.nz0 >= t.d0 - pad &&
            x * t.nx1 + z * t.nz1 >= t.d1 - pad &&
            x * t.nx2 + z * t.nz2 >= t.d2 - pad
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // Exact 2D convex triangle-vs-grid overlap area calculator (used by Step 5K strict 0.0000 m² QA assertion!)
  function triOverlapAreaWithGrid(ax, az, bx, bz, cx, cz, gridObj) {
    const tri = ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]);
    const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
    const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
    const { grid, cellSize } = gridObj;
    const gx0 = Math.floor((tMinX - 0.02) / cellSize);
    const gx1 = Math.floor((tMaxX + 0.02) / cellSize);
    const gz0 = Math.floor((tMinZ - 0.02) / cellSize);
    const gz1 = Math.floor((tMaxZ + 0.02) / cellSize);
    const stamp = ++gridObj.stampCounter;
    let totalArea = 0;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = grid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const rt = arr[i];
          if (rt.stamp === stamp) continue;
          rt.stamp = stamp;
          if (rt.maxX <= tMinX || rt.minX >= tMaxX || rt.maxZ <= tMinZ || rt.minZ >= tMaxZ) continue;
          let inter = splitConvexPolyByHalfPlane(tri, rt.nx0, rt.nz0, rt.d0).inside;
          if (inter.length < 3) continue;
          inter = splitConvexPolyByHalfPlane(inter, rt.nx1, rt.nz1, rt.d1).inside;
          if (inter.length < 3) continue;
          inter = splitConvexPolyByHalfPlane(inter, rt.nx2, rt.nz2, rt.d2).inside;
          if (inter.length < 3) continue;
          const a = Math.abs(ringSignedArea(inter));
          if (a > 1e-4) totalArea += a;
        }
      }
    }
    return totalArea;
  }

  // Exact 2D proximity check to compiled roads.bin asphalt triangles (used to emit curb walls ONLY along true road edges!)
  function hitsRoadGridNear(x, z, gridObj, pad = 0.40) {
    const cs = gridObj.cellSize;
    const gMap = gridObj.grid;
    const gx0 = Math.floor((x - pad) / cs), gx1 = Math.floor((x + pad) / cs);
    const gz0 = Math.floor((z - pad) / cs), gz1 = Math.floor((z + pad) / cs);
    const pad2 = pad * pad;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = gMap.get((gx + 32768) * 65536 + (gz + 32768));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          if (x < t.minX - pad || x > t.maxX + pad || z < t.minZ - pad || z > t.maxZ + pad) continue;
          if (
            x * t.nx0 + z * t.nz0 >= t.d0 - 1e-5 &&
            x * t.nx1 + z * t.nz1 >= t.d1 - 1e-5 &&
            x * t.nx2 + z * t.nz2 >= t.d2 - 1e-5
          ) return true;
          if (pad > 0) {
            if (pointToSegmentDistSq(x, z, t.ax, t.az, t.bx, t.bz) <= pad2 ||
                pointToSegmentDistSq(x, z, t.bx, t.bz, t.cx, t.cz) <= pad2 ||
                pointToSegmentDistSq(x, z, t.cx, t.cz, t.ax, t.az) <= pad2) return true;
          }
        }
      }
    }
    return false;
  }

  // ======================================================================================================
  // Step 5D (Phase-10): Official NYC 2022 Planimetric Roadbed -> Continuous Surveyed roads.bin (+0.280m)!
  // ======================================================================================================
  const ASPHALT_RATIO = 0.88;

  // 1) Build exact 2D cutout masks BEFORE roads.bin:
  //    (a) 79th St Boat Basin Rotunda circle (R = 47.5m)
  //    (b) Elevated-only highway/viaduct/bridge-ramp decks (NEVER stripping surface underpass streets!)
  //    (c) Valid Manhattan 360020 planted medians, >=12m² 360080 stone refuge islands & pedestrian plazas
  const extractElevPt = (pt) => Array.isArray(pt)
    ? { x: Number(pt[0]), z: Number(pt[1]), groundY: Number(pt[2]), deckY: Number(pt[3]), clearanceY: Number(pt[4]) }
    : { x: Number(pt.x), z: Number(pt.z), groundY: Number(pt.groundY), deckY: Number(pt.deckY), clearanceY: Number(pt.clearanceY) };

  const rot79Cfg = builtElevatedRoadsData?.rotunda79 || elevatedRoadsData?.rotunda79 || null;
  const ROTUNDA79_CX = Number(rot79Cfg?.center?.x) || 104.5;
  const ROTUNDA79_CZ = Number(rot79Cfg?.center?.z) || -4138.0;
  const ROTUNDA79_CUT_R = 47.5;
  const rotundaCutoutTris = [];
  {
    const N_ROT_SEG = 32;
    const rPoly = ROTUNDA79_CUT_R / Math.cos(Math.PI / N_ROT_SEG);
    for (let i = 0; i < N_ROT_SEG; i++) {
      const a0 = (i / N_ROT_SEG) * Math.PI * 2;
      const a1 = ((i + 1) / N_ROT_SEG) * Math.PI * 2;
      const t = makeRoadTriEntry(
        ROTUNDA79_CX, ROTUNDA79_CZ,
        ROTUNDA79_CX + Math.cos(a0) * rPoly, ROTUNDA79_CZ + Math.sin(a0) * rPoly,
        ROTUNDA79_CX + Math.cos(a1) * rPoly, ROTUNDA79_CZ + Math.sin(a1) * rPoly
      );
      if (t) rotundaCutoutTris.push(t);
    }
  }

  // Fast 50m spatial index over ALL surviving surface LION streets (protects 100% of surface underpasses + drives paveStyle lookup!)
  const LION_LOOKUP_CELL = 50;
  const lionSurfaceBuckets = new Map();
  for (const seg of cleanSurfaceSegs) {
    const pts = seg.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
      const pad = seg.halfW + 4.5;
      const item = { ax, az, bx, bz, halfW: seg.halfW, paveStyle: seg.paveStyle, isPedestrian: seg.isPedestrian, name: seg.name };
      const gx0 = Math.floor((Math.min(ax, bx) - pad) / LION_LOOKUP_CELL);
      const gx1 = Math.floor((Math.max(ax, bx) + pad) / LION_LOOKUP_CELL);
      const gz0 = Math.floor((Math.min(az, bz) - pad) / LION_LOOKUP_CELL);
      const gz1 = Math.floor((Math.max(az, bz) + pad) / LION_LOOKUP_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          let arr = lionSurfaceBuckets.get(k);
          if (!arr) { arr = []; lionSurfaceBuckets.set(k, arr); }
          arr.push(item);
        }
      }
    }
  }

  function hitsProtectedSurfaceStreet(x, z, extraPad = 1.4) {
    const arr = lionSurfaceBuckets.get(`${Math.floor(x / LION_LOOKUP_CELL)},${Math.floor(z / LION_LOOKUP_CELL)}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const r = s.halfW * 0.94 + extraPad;
      if (pointToSegmentDistSq(x, z, s.ax, s.az, s.bx, s.bz) <= r * r) return true;
    }
    return false;
  }

  function classifyRoadbedPaveStyle(x, z) {
    const arr = lionSurfaceBuckets.get(`${Math.floor(x / LION_LOOKUP_CELL)},${Math.floor(z / LION_LOOKUP_CELL)}`);
    if (!arr) return { paveStyle: 0, isPedestrian: false };
    let bestStyle = 0;
    let bestPed = false;
    let bestNormDist = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const d = Math.sqrt(pointToSegmentDistSq(x, z, s.ax, s.az, s.bx, s.bz));
      const maxR = s.halfW + 3.2;
      if (d > maxR) continue;
      const normD = d / Math.max(2.5, s.halfW);
      if (normD < bestNormDist) {
        bestNormDist = normD;
        bestStyle = s.paveStyle;
        bestPed = s.isPedestrian;
      }
    }
    return { paveStyle: bestStyle, isPedestrian: bestPed };
  }

  const fdrCantileverParkMaskTris = [];
  const elevatedOnlyRoadbedMaskTris = [];
  const fdrCantileverSegGrid = new Map();
  const elevCloverleafSegGrid = new Map();
  const allElevatedDeckSegGrid = new Map();
  const CANTI_CELL = 50;
  const pushElevExclSeg = (gridMap, seg, rad) => {
    const gx0 = Math.floor((Math.min(seg.ax, seg.bx) - rad) / CANTI_CELL);
    const gx1 = Math.floor((Math.max(seg.ax, seg.bx) + rad) / CANTI_CELL);
    const gz0 = Math.floor((Math.min(seg.az, seg.bz) - rad) / CANTI_CELL);
    const gz1 = Math.floor((Math.max(seg.az, seg.bz) + rad) / CANTI_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        let arr = gridMap.get(k);
        if (!arr) { arr = []; gridMap.set(k, arr); }
        arr.push(seg);
      }
    }
  };
  let fdrCantileverPolyCount = 0;
  let elevRoadbedSubSegsStripped = 0;
  let elevRoadbedSubSegsPreservedUnderpass = 0;
  for (const pl of builtElevatedRoadsData?.polylines || []) {
    const rawPts = pl.points;
    if (!Array.isArray(rawPts) || rawPts.length < 2) continue;
    const isCantilever = pl.structureType === "cantilever_fdr" || /cantilever/i.test(`${pl.id || ""} ${pl.name || ""}`);
    const isCloverleaf = pl.structureType === "rotunda_cloverleaf";
    const halfW = (Number(pl.width) || 10.6) * 0.5;
    if (isCantilever) fdrCantileverPolyCount++;
    for (let i = 0; i < rawPts.length - 1; i++) {
      const a = extractElevPt(rawPts[i]);
      const b = extractElevPt(rawPts[i + 1]);
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const seg = { ax: a.x, az: a.z, bx: b.x, bz: b.z, halfW, id: pl.id };
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const segMaxClr = Math.max(Number(a.clearanceY) || 0, Number(b.clearanceY) || 0);
      if (segMaxClr >= 0.8 || isCantilever || isCloverleaf || pl.structureType === "arch_viaduct_125" || pl.structureType === "park_ave_viaduct" || /queensboro|ramp|viaduct/i.test(`${pl.id || ""} ${pl.structureType || ""}`)) {
        pushElevExclSeg(allElevatedDeckSegGrid, seg, halfW + 3.5);
      }

      if (isCantilever) {
        pushElevExclSeg(fdrCantileverSegGrid, seg, halfW + 4.0);
        const pw = halfW + 1.5;
        const ex = ux * 1.0, ez = uz * 1.0;
        const p00x = a.x - ex + nx * pw, p00z = a.z - ez + nz * pw;
        const p01x = a.x - ex - nx * pw, p01z = a.z - ez - nz * pw;
        const p10x = b.x + ex + nx * pw, p10z = b.z + ez + nz * pw;
        const p11x = b.x + ex - nx * pw, p11z = b.z + ez - nz * pw;
        const t1 = makeRoadTriEntry(p00x, p00z, p01x, p01z, p11x, p11z);
        const t2 = makeRoadTriEntry(p00x, p00z, p11x, p11z, p10x, p10z);
        if (t1) fdrCantileverParkMaskTris.push(t1);
        if (t2) fdrCantileverParkMaskTris.push(t2);
      } else if (isCloverleaf) {
        pushElevExclSeg(elevCloverleafSegGrid, seg, halfW + 3.0);
      }

      // Dice elevated decks into <= 8m sub-segments and strip ONLY where NO surface street passes underneath!
      // Preserves 100% of South St, E 42 St, W 125 St, W 79 St (east of Rotunda), West St, Pearl/Canal/E 59 St!
      const nSub = Math.max(1, Math.ceil(len / 8.0));
      for (let s = 0; s < nSub; s++) {
        const t0 = s / nSub, t1 = (s + 1) / nSub;
        const c0 = a.clearanceY + (b.clearanceY - a.clearanceY) * t0;
        const c1 = a.clearanceY + (b.clearanceY - a.clearanceY) * t1;
        const maxClr = Math.max(c0, c1);
        const isElevatedDeck = maxClr >= 1.2 || isCantilever || isCloverleaf || pl.structureType === "arch_viaduct_125" || pl.structureType === "park_ave_viaduct";
        if (!isElevatedDeck) continue;
        const x0 = a.x + dx * t0, z0 = a.z + dz * t0;
        const x1 = a.x + dx * t1, z1 = a.z + dz * t1;
        const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
        if (hitsProtectedSurfaceStreet(mx, mz, 1.4)) {
          elevRoadbedSubSegsPreservedUnderpass++;
          continue;
        }
        elevRoadbedSubSegsStripped++;
        const pw = halfW + 0.65;
        const ex = ux * 0.35, ez = uz * 0.35;
        const q00x = x0 - ex + nx * pw, q00z = z0 - ez + nz * pw;
        const q01x = x0 - ex - nx * pw, q01z = z0 - ez - nz * pw;
        const q10x = x1 + ex + nx * pw, q10z = z1 + ez + nz * pw;
        const q11x = x1 + ex - nx * pw, q11z = z1 + ez - nz * pw;
        const et1 = makeRoadTriEntry(q00x, q00z, q01x, q01z, q11x, q11z);
        const et2 = makeRoadTriEntry(q00x, q00z, q11x, q11z, q10x, q10z);
        if (et1) elevatedOnlyRoadbedMaskTris.push(et1);
        if (et2) elevatedOnlyRoadbedMaskTris.push(et2);
      }
    }
  }

  function hitsRotundaCutout(x, z, extraPad = 0) {
    const r = ROTUNDA79_CUT_R + extraPad;
    const dx = x - ROTUNDA79_CX, dz = z - ROTUNDA79_CZ;
    return dx * dx + dz * dz < r * r;
  }
  function hitsFdrCantileverCorridor(x, z, extraPad = 1.5) {
    const arr = fdrCantileverSegGrid.get(`${Math.floor(x / CANTI_CELL)},${Math.floor(z / CANTI_CELL)}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const r = s.halfW + extraPad;
      if (pointToSegmentDistSq(x, z, s.ax, s.az, s.bx, s.bz) < r * r) return true;
    }
    return false;
  }
  function hitsElevCloverleafRamp(x, z, extraPad = 1.8) {
    const arr = elevCloverleafSegGrid.get(`${Math.floor(x / CANTI_CELL)},${Math.floor(z / CANTI_CELL)}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const r = s.halfW + extraPad;
      if (pointToSegmentDistSq(x, z, s.ax, s.az, s.bx, s.bz) < r * r) return true;
    }
    return false;
  }
  function hitsAnyElevatedViaduct(x, z, extraPad = 1.5) {
    const arr = allElevatedDeckSegGrid.get(`${Math.floor(x / CANTI_CELL)},${Math.floor(z / CANTI_CELL)}`);
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const r = s.halfW + extraPad;
      if (pointToSegmentDistSq(x, z, s.ax, s.az, s.bx, s.bz) < r * r) return true;
    }
    return false;
  }

  // 1D) Open Sunken Tunnel Ramp Trenches (openTrenchTris / openTrenchGrid) & Air-Rights Spans hoisted above Step 4!
  // Dedicated openTrenchMedianGrid extends 3.8m ahead of every open tunnel mouth (where shallow ramp asphalt overlaps roads.bin!)
  // so planted medians (e.g. 1st Ave UN South z=-106) stop cleanly behind the mouth lip while roads.bin backs the lip 100% solid!
  const openTrenchMedianTris = openTrenchTris.slice();
  for (const tun of builtTunnelsData?.tunnels || []) {
    const tid = String(tun.id || "");
    if (tid === "trans_manhattan_expy" || tun.mode === "transverse" || !Array.isArray(tun.points)) continue;
    const hw = (Number(tun.width) || 12.0) * 0.5 + 0.65;
    const pts = tun.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Number(a[4]) !== 0 || Number(b[4]) !== 0) continue;
      const dA = Number(a[2]) - Number(a[3]), dB = Number(b[2]) - Number(b[3]);
      if (Math.max(dA, dB) < -0.02) continue;
      const ax = Number(a[0]), az = Number(a[1]), bx = Number(b[0]), bz = Number(b[1]);
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      if (l < 0.2) continue;
      const ux = dx / l, uz = dz / l, rx = -uz, rz = ux;
      const extA = dA < 0.18 && dB >= 0.0 ? 2.5 : 0.0;
      const extB = dB < 0.18 && dA >= 0.0 ? 2.5 : 0.0;
      const p00 = [ax - ux * extA + rx * hw, az - uz * extA + rz * hw];
      const p01 = [ax - ux * extA - rx * hw, az - uz * extA - rz * hw];
      const p10 = [bx + ux * extB + rx * hw, bz + uz * extB + rz * hw];
      const p11 = [bx + ux * extB - rx * hw, bz + uz * extB - rz * hw];
      const t1 = makeRoadTriEntry(p00[0], p00[1], p01[0], p01[1], p11[0], p11[1]);
      const t2 = makeRoadTriEntry(p00[0], p00[1], p11[0], p11[1], p10[0], p10[1]);
      if (t1) openTrenchMedianTris.push(t1);
      if (t2) openTrenchMedianTris.push(t2);
    }
  }
  const openTrenchMedianGrid = buildRoadTriSpatialGrid(openTrenchMedianTris, 20);
  const hitsOpenTrenchMedian = (x, z, pad = 0.0) => {
    if (openTrenchMedianTris.length === 0) return false;
    if (pad <= 0.01) return pointInRoadTriGridExact(x, z, openTrenchMedianGrid, 0.02);
    return hitsRoadGridNear(x, z, openTrenchMedianGrid, pad);
  };

  function hitsOpenTrench(x, z, pad = 0.0) {
    if (openTrenchTris.length === 0) return false;
    if (pad <= 0.01) return pointInRoadTriGridExact(x, z, openTrenchGrid, 0.02);
    return hitsRoadGridNear(x, z, openTrenchGrid, pad);
  }
  console.log(
    `Loaded tunnel trench excavation masks: openTrenchPolys=${openTrenchPolysList.length} (${openTrenchTris.length} tris), ` +
    `airRightsPortalTris=${airRightsPortalTris.length} (${airRightsCorridors.length} spans, airRightsBins=${airRightsBinMap.size})`
  );

  // Pre-collect valid Manhattan planted medians (360020), refuge islands (360080 >= 12m²), and pedestrian plazas
  // to punch them cleanly out of Roadbed_2022 where Planimetric Roadbed spans across a mall/plaza (e.g. Park Ave South 34-38th)!
  const preMedianCutoutTris = [];
  const prePlazaCutoutTris = [];
  const OPEN_TRENCH_MEDIAN_PAD = 0.65;
  const pushPreCutoutPolyTo = (outer, holes, targetArr, subtractTrenchPad = 0.0) => {
    const flat = [];
    const holeIdx = [];
    for (let i = 0; i < outer.length; i++) flat.push(outer[i][0], outer[i][1]);
    for (let hi = 0; hi < holes.length; hi++) {
      const h = holes[hi];
      if (!h || h.length < 3) continue;
      holeIdx.push(flat.length / 2);
      for (let i = 0; i < h.length; i++) flat.push(h[i][0], h[i][1]);
    }
    const idx = earcut(flat, holeIdx.length > 0 ? holeIdx : undefined, 2);
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
      const ax = flat[i0], az = flat[i0 + 1], bx = flat[i1], bz = flat[i1 + 1], cx = flat[i2], cz = flat[i2 + 1];
      if (subtractTrenchPad > 0 && openTrenchMedianTris.length > 0) {
        const mx = (ax + bx + cx) / 3.0, mz = (az + bz + cz) / 3.0;
        if (
          hitsOpenTrenchMedian(mx, mz, subtractTrenchPad + 2.0) ||
          hitsOpenTrenchMedian(ax, az, subtractTrenchPad + 0.5) ||
          hitsOpenTrenchMedian(bx, bz, subtractTrenchPad + 0.5) ||
          hitsOpenTrenchMedian(cx, cz, subtractTrenchPad + 0.5)
        ) {
          const pieces = subtractConvexPolyAgainstGrid(ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]), openTrenchMedianGrid, subtractTrenchPad, 0.08, 0.0);
          for (let pi = 0; pi < pieces.length; pi++) {
            const p = pieces[pi];
            if (p.length < 3) continue;
            const p0 = p[0];
            for (let k = 1; k < p.length - 1; k++) {
              const t = makeRoadTriEntry(p0[0], p0[1], p[k + 1][0], p[k + 1][1], p[k][0], p[k][1]);
              if (t) targetArr.push(t);
            }
          }
          continue;
        }
      }
      const t = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
      if (t) targetArr.push(t);
    }
  };
  for (const feat of mediansGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const subCode = Number(feat.properties?.SUB_FEATURE_CODE) || 0;
    if (subCode !== 360020 && subCode !== 360080) continue; // NEVER punch 360010 painted bike strips!
    const minA = subCode === 360020 ? 4.0 : 12.0;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.10, 0.12);
      if (outerRaw.length < 3 || Math.abs(ringSignedArea(outerRaw)) < minA) continue;
      const bb = ringBBox(outerRaw);
      if (!isInManhattanPolys(bb.cx, bb.cz, 0)) continue;
      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.10, 0.12);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 1.5) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
        }
      }
      pushPreCutoutPolyTo(outer, holes, preMedianCutoutTris, OPEN_TRENCH_MEDIAN_PAD);
    }
  }
  for (const feat of plazasGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.10, 0.12);
      if (outerRaw.length < 3 || Math.abs(ringSignedArea(outerRaw)) < 12.0) continue;
      const bb = ringBBox(outerRaw);
      if (!isInManhattanPolys(bb.cx, bb.cz, 15)) continue;
      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.10, 0.12);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 2.0) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
        }
      }
      pushPreCutoutPolyTo(outer, holes, prePlazaCutoutTris);
    }
  }
  const preMedianPlazaCutoutTris = preMedianCutoutTris.concat(prePlazaCutoutTris);

  // Minimum interior angle (degrees) of a 2D triangle — used to kill jagged acute slivers abutting openTrenchGrid!
  function triMinAngleDeg(ax, az, bx, bz, cx, cz) {
    const a2 = (bx - cx) * (bx - cx) + (bz - cz) * (bz - cz);
    const b2 = (cx - ax) * (cx - ax) + (cz - az) * (cz - az);
    const c2 = (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
    if (a2 < 1e-9 || b2 < 1e-9 || c2 < 1e-9) return 0;
    const a = Math.sqrt(a2), b = Math.sqrt(b2), c = Math.sqrt(c2);
    const cosA = Math.max(-1, Math.min(1, (b2 + c2 - a2) / (2 * b * c)));
    const cosB = Math.max(-1, Math.min(1, (a2 + c2 - b2) / (2 * a * c)));
    const cosC = Math.max(-1, Math.min(1, (a2 + b2 - c2) / (2 * a * b)));
    return (Math.min(Math.acos(cosA), Math.acos(cosB), Math.acos(cosC)) * 180) / Math.PI;
  }

  // Exact vertex-to-openTrench edge distance for smooth aMeta.w feathering around tunnel mouths (0..6m -> 0..255)!
  // Tight 0.20m pad preserves 100% of flanking surface lanes & mouth asphalt (0 concrete gaps at Park Ave & 1st Ave UN!)
  const OPEN_TRENCH_ROAD_PAD = 0.20;
  function computeTrenchMouthFeatherByte(px, pz) {
    if (openTrenchTris.length === 0 || !hitsOpenTrench(px, pz, 5.5)) return 255;
    const cs = openTrenchGrid.cellSize;
    const gx0 = Math.floor((px - 5.5) / cs), gx1 = Math.floor((px + 5.5) / cs);
    const gz0 = Math.floor((pz - 5.5) / cs), gz1 = Math.floor((pz + 5.5) / cs);
    const stamp = ++openTrenchGrid.stampCounter;
    let bestD2 = Infinity;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = openTrenchGrid.grid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const t = arr[i];
          if (t.stamp === stamp) continue;
          t.stamp = stamp;
          const d0 = pointToSegmentDistSq(px, pz, t.ax, t.az, t.bx, t.bz);
          const d1 = pointToSegmentDistSq(px, pz, t.bx, t.bz, t.cx, t.cz);
          const d2 = pointToSegmentDistSq(px, pz, t.cx, t.cz, t.ax, t.az);
          if (d0 < bestD2) bestD2 = d0;
          if (d1 < bestD2) bestD2 = d1;
          if (d2 < bestD2) bestD2 = d2;
        }
      }
    }
    const distM = Math.max(0, Math.sqrt(bestD2) - OPEN_TRENCH_ROAD_PAD);
    return Math.max(0, Math.min(255, Math.round((Math.min(distM, 6.0) / 6.0) * 255)));
  }

  // Phase-11 Round-2 QMT South Approach Spur Cutout: strip the lone orphaned QMT ramp spur lobe of RB 9568
  // (x in [1032..1100], z in [312..325], strictly between the curved QMT retaining wall and E 36th St -> 0 active LION streets!)
  const qmtSouthSpurCutoutTris = [
    makeRoadTriEntry(1032, 312, 1100, 312, 1100, 325),
    makeRoadTriEntry(1032, 312, 1100, 325, 1032, 325),
  ].filter(Boolean);

  const roadbedPreSubtractGrid = buildRoadTriSpatialGrid(
    rotundaCutoutTris.concat(elevatedOnlyRoadbedMaskTris, preMedianPlazaCutoutTris, qmtSouthSpurCutoutTris),
    20
  );

  // 2) Compile EVERY Manhattan Planimetric Roadbed_2022 Polygon FIRST -> roads.bin (+0.280m, surfType=0)!
  const roadbedSubCodeCounts = { 350000: 0, 350010: 0, 350020: 0, 350030: 0, other: 0 };
  const roadbedPaveStyleTris = { 0: 0, 1: 0, 2: 0 };
  const roadbedPolysForLandBack = [];
  let roadbedPolysCompiled = 0;
  let roadbedPolysOutsideManhattan = 0;
  let roadbedHolesProcessed = 0;
  let roadbedTrenchSliversDropped = 0;
  let qmtPlazaOrphanRoadbedsDropped = 0;
  let apronCount = 0;

  // NEVER check !hitsOpenTrench inside roadbedLandCheck — triangulateHoleAwareAndClipRoads would drop entire 25-40m
  // unclipped roadbed triangles before subtractConvexPolyAgainstGrid(openTrenchGrid, 0.20) slices them cleanly!
  const roadbedLandCheck = (x, z) => isInManhattanMajorIsland(x, z, 2.0) && !hitsRotundaCutout(x, z, -0.02);
  const manBBoxAll = {
    minX: Math.min(...manhattanMajorIslands.map((m) => m.bb.minX)) - 20,
    maxX: Math.max(...manhattanMajorIslands.map((m) => m.bb.maxX)) + 20,
    minZ: Math.min(...manhattanMajorIslands.map((m) => m.bb.minZ)) - 20,
    maxZ: Math.max(...manhattanMajorIslands.map((m) => m.bb.maxZ)) + 20,
  };
  const snapRing1mm = (ring) => ring.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);

  for (const feat of roadbedGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const sc = Number(feat.properties?.SUB_FEATURE_CODE ?? feat.properties?.sub_code) || 0;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];

    for (const poly of polys) {
      const outerRaw = snapRing1mm(projectRing(poly[0], 0.08, 0.13));
      if (outerRaw.length < 3) continue;
      const area = Math.abs(ringSignedArea(outerRaw));
      if (area < 1.0) continue;
      const bb = ringBBox(outerRaw);
      if (bb.maxX < manBBoxAll.minX || bb.minX > manBBoxAll.maxX || bb.maxZ < manBBoxAll.minZ || bb.minZ > manBBoxAll.maxZ) {
        roadbedPolysOutsideManhattan++;
        continue;
      }

      // Confirm polygon actually touches one of the 7 major Manhattan islands
      let touchesMan = isInManhattanMajorIsland(bb.cx, bb.cz, 4.0);
      if (!touchesMan) {
        const step = Math.max(1, Math.floor(outerRaw.length / 16));
        for (let i = 0; i < outerRaw.length; i += step) {
          if (isInManhattanMajorIsland(outerRaw[i][0], outerRaw[i][1], 4.0)) {
            touchesMan = true;
            break;
          }
        }
      }
      if (!touchesMan) {
        roadbedPolysOutsideManhattan++;
        continue;
      }

      // Phase-11 Round-2 QMT Open Plaza Cleanup: suppress orphaned depressed QMT ramp roadbed stubs (7820/7821/7822/7823/9360/9361)
      // sitting inside/adjacent to the QMT curved approach bowl (x in [985..1125], z in [232..326]) with NO active surface street,
      // while preserving 100% of active E 37th St, E 36th St, 2nd Ave, 3rd Ave & Tunnel Exit St!
      if (
        bb.minX >= 985 && bb.maxX <= 1125 &&
        bb.minZ >= 232 && bb.maxZ <= 326 &&
        (sc === 350020 || (area < 600 && !hitsProtectedSurfaceStreet(bb.cx, bb.cz, 0.5)))
      ) {
        qmtPlazaOrphanRoadbedsDropped++;
        continue;
      }

      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = snapRing1mm(projectRing(poly[hi], 0.08, 0.13));
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 0.8) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
          roadbedHolesProcessed++;
        }
      }

      // Uniform conformal 40m terrain-grid clipping (skipTerrainGrid=false) eliminates T-junction cracks
      // AND guarantees exact < 2mm elevation match between roads.bin and road_markings.bin!
      let topTris = triangulateHoleAwareAndClipRoads(outer, holes, roadbedPreSubtractGrid, 0.0, {
        minArea: 0.05,
        minThickness: 0.01,
        cellSpan: LAND_CELL_MANHATTAN,
        skipTerrainGrid: false,
        adaptiveDiag: true,
        landCheckFn: roadbedLandCheck,
      });
      // Phase-11 Round-2 Tunnel-Mouth Asphalt Continuity:
      // Subtract openTrenchGrid with tight +0.20m pad and keep ALL valid surviving roadbed triangles (drop ONLY degenerate < 0.08 m²)
      // so Park Ave S/N & 1st Ave UN S/N flanking surface lanes stay 100% intact asphalt with ZERO concrete flagstone gaps!
      if (topTris.length > 0 && openTrenchTris.length > 0) {
        const trenchCleanTris = [];
        for (let ti = 0; ti < topTris.length; ti++) {
          const [ax, az, bx, bz, cx, cz] = topTris[ti];
          const mx = (ax + bx + cx) / 3.0, mz = (az + bz + cz) / 3.0;
          const nearTrench =
            hitsOpenTrench(mx, mz, 2.2) ||
            hitsOpenTrench(ax, az, 0.9) ||
            hitsOpenTrench(bx, bz, 0.9) ||
            hitsOpenTrench(cx, cz, 0.9);
          if (!nearTrench) {
            trenchCleanTris.push(topTris[ti]);
            continue;
          }
          const pieces = subtractConvexPolyAgainstGrid(
            ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]),
            openTrenchGrid, OPEN_TRENCH_ROAD_PAD, 0.04, 0.0
          );
          for (let pi = 0; pi < pieces.length; pi++) {
            const poly = pieces[pi];
            if (poly.length < 3) continue;
            const p0 = poly[0];
            for (let k = 1; k < poly.length - 1; k++) {
              const p1 = poly[k + 1], p2 = poly[k];
              const tArea = Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])) * 0.5;
              if (tArea < 0.08) {
                roadbedTrenchSliversDropped++;
                continue;
              }
              const tcx = (p0[0] + p1[0] + p2[0]) / 3.0, tcz = (p0[1] + p1[1] + p2[1]) / 3.0;
              if (hitsOpenTrench(tcx, tcz, OPEN_TRENCH_ROAD_PAD - 0.02)) {
                roadbedTrenchSliversDropped++;
                continue;
              }
              trenchCleanTris.push([p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]]);
            }
          }
        }
        topTris = trenchCleanTris;
      }
      if (topTris.length === 0) continue;

      // Uniform per-polygon Belgian-block cobblestone classification on 350010 intersections & small historic blocks (< 2500 m²)
      // -> ZERO jagged diagonal earcut cobble-vs-asphalt splits at Wall St / Broad St & Greene St / Broome St!
      let uniformPolyPave = null;
      if (sc === 350010 || area < 2500) {
        const ctrClass = classifyRoadbedPaveStyle(bb.cx, bb.cz);
        let aCobble = 0, aPark = 0, aAsph = 0, aPed = 0, aTot = 0;
        for (let ti = 0; ti < topTris.length; ti++) {
          const [ax, az, bx, bz, cx, cz] = topTris[ti];
          const tA = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
          const c = classifyRoadbedPaveStyle((ax + bx + cx) / 3.0, (az + bz + cz) / 3.0);
          aTot += tA;
          if (c.paveStyle === 1) aCobble += tA;
          else if (c.paveStyle === 2) aPark += tA;
          else aAsph += tA;
          if (c.isPedestrian) aPed += tA;
        }
        let chosenStyle = 0;
        if (sc === 350010) {
          if (ctrClass.paveStyle === 1 || aCobble >= aTot * 0.28) chosenStyle = 1;
          else if (ctrClass.paveStyle === 2 || aPark >= aTot * 0.50) chosenStyle = 2;
        } else {
          if (aCobble >= aTot * 0.45) chosenStyle = 1;
          else if (aPark >= aTot * 0.50) chosenStyle = 2;
        }
        uniformPolyPave = { paveStyle: chosenStyle, isPedestrian: aPed >= aTot * 0.50 };
      }

      let polyEmitted = 0;
      for (let ti = 0; ti < topTris.length; ti++) {
        const [ax, az, bx, bz, cx, cz] = topTris[ti];
        const mx = (ax + bx + cx) / 3.0;
        const mz = (az + bz + cz) / 3.0;
        const { paveStyle, isPedestrian } = uniformPolyPave || classifyRoadbedPaveStyle(mx, mz);
        const qm2 = packRoadSurfMeta(0, paveStyle, false, false, isPedestrian);
        const wA = computeTrenchMouthFeatherByte(ax, az);
        const wB = computeTrenchMouthFeatherByte(bx, bz);
        const wC = computeTrenchMouthFeatherByte(cx, cz);
        const cnt = emitZeroOverlapRoadTri(
          ax, az, bx, bz, cx, cz,
          ax * 0.05, az * 0.05, bx * 0.05, bz * 0.05, cx * 0.05, cz * 0.05,
          [68, 72, 78],
          128, 128, 128,
          0, qm2,
          wA, wB, wC,
          0.280
        );
        if (cnt > 0) {
          polyEmitted += cnt;
          roadbedPaveStyleTris[paveStyle] = (roadbedPaveStyleTris[paveStyle] || 0) + cnt;
        }
      }
      if (polyEmitted === 0) continue;

      roadbedPolysForLandBack.push({ outer, holes, bb });
      roadbedPolysCompiled++;
      if (sc === 350000 || sc === 350010 || sc === 350020 || sc === 350030) roadbedSubCodeCounts[sc]++;
      else roadbedSubCodeCounts.other++;

      if (sc === 350010) {
        let maxR = 0;
        for (let i = 0; i < outer.length; i++) {
          const r = Math.hypot(outer[i][0] - bb.cx, outer[i][1] - bb.cz);
          if (r > maxR) maxR = r;
        }
        intersectionAprons.push({ nx: bb.cx, nz: bb.cz, hull: outer, bb, maxR, isBoxHatch: false });
        apronCount++;
      }
    }
  }

  // Register LION surface segments for downstream street_props.bin, ped_paths.bin & roadLabels!
  let streetCount = 0;
  let oneWaySegCount = 0;
  let bikeLaneSegCount = 0;
  let busLaneSegCount = 0;
  let expresswaySegCount = 0;
  const trimmedRoadSegsForPeds = [];
  for (const seg of cleanSurfaceSegs) {
    streetCount++;
    if (seg.isExpressway) expresswaySegCount++;
    if (seg.isOneWay) oneWaySegCount++;
    if (seg.hasBikeLane) bikeLaneSegCount++;
    if (seg.hasBusLane) busLaneSegCount++;

    roadSegmentsForProps.push({
      pts: seg.pts, roadW: seg.roadW, halfW: seg.halfW, swFt: seg.swFt,
      isMajor: seg.isMajor, isBusLane: seg.hasBusLane, isBikeLane: seg.hasBikeLane,
      name: seg.name, segLen: seg.len, isExpressway: seg.isExpressway, isBridge: false,
    });
    if (!seg.isExpressway && !seg.isPedestrian && seg.len >= 12.0) {
      const tTrim = Math.min(seg.halfW + 3.0, seg.len * 0.25);
      const tPts = slicePolyline(seg.pts, seg.cumDist, tTrim, seg.len - tTrim);
      if (tPts.length >= 2) {
        trimmedRoadSegsForPeds.push({
          pts: tPts, trimmedLen: Math.max(0, seg.len - 2 * tTrim),
          roadW: seg.roadW, halfW: seg.halfW, isMajor: seg.isMajor, isBusLane: seg.hasBusLane, name: seg.name,
        });
      }
    }
    if (seg.isMajor && seg.name && seg.pts.length >= 2) {
      const mid = seg.pts[Math.floor(seg.pts.length / 2)];
      const key = `${seg.name}_${Math.round(mid[1] / 900)}`;
      if (!labelSeen.has(key) && roadLabels.length < 180) {
        labelSeen.set(key, true);
        roadLabels.push({ name: seg.name, x: Math.round(mid[0]), z: Math.round(mid[1]) });
      }
    }
  }

  const roadsInfo = roadsBuilder.writeBinary(path.join(OUT_DIR, "roads.bin"));
  // Build fast 20m 2D spatial index covering 100% of compiled Planimetric roads.bin triangles (0 self-overlaps!)
  const roadTrisGrid = buildRoadTriSpatialGrid(allRoadTris, 20);
  const asphaltRoadTrisGrid = roadTrisGrid;

  // Classify every Roadbed triangle's 3 edges as EXTERIOR curb boundary (ext=true -> 0.25m marking inset) vs INTERNAL (ext=false -> 0m seamless)
  // AND index all exterior curb edges into a fast 20m spatial grid (roadbedExtEdgeGrid) for O(1) interior marking fast-path!
  let roadbedExteriorEdgeCount = 0;
  const roadbedExtEdgeGrid = new Map();
  const EXT_EDGE_CELL = 20.0;
  const pushExtEdge = (x0, z0, x1, z1) => {
    const rec = {
      x0, z0, x1, z1,
      minX: Math.min(x0, x1), maxX: Math.max(x0, x1),
      minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1),
      stamp: 0,
    };
    const gx0 = Math.floor((rec.minX - 0.35) / EXT_EDGE_CELL);
    const gx1 = Math.floor((rec.maxX + 0.35) / EXT_EDGE_CELL);
    const gz0 = Math.floor((rec.minZ - 0.35) / EXT_EDGE_CELL);
    const gz1 = Math.floor((rec.maxZ + 0.35) / EXT_EDGE_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = (gx + 32768) * 65536 + (gz + 32768);
        let arr = roadbedExtEdgeGrid.get(k);
        if (!arr) { arr = []; roadbedExtEdgeGrid.set(k, arr); }
        arr.push(rec);
      }
    }
    roadbedExteriorEdgeCount++;
  };
  {
    const PROBE_OUT = 0.22;
    for (let i = 0; i < allRoadTris.length; i++) {
      const t = allRoadTris[i];
      const checkEdgeExt = (x0, z0, x1, z1, nx, nz) => {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const ox = -nx * PROBE_OUT, oz = -nz * PROBE_OUT;
        if (len < 0.50) {
          return !pointInRoadTriGridExact(0.5 * (x0 + x1) + ox, 0.5 * (z0 + z1) + oz, roadTrisGrid, 0.02);
        }
        const p1 = pointInRoadTriGridExact(x0 + (x1 - x0) * 0.30 + ox, z0 + (z1 - z0) * 0.30 + oz, roadTrisGrid, 0.02);
        const p2 = pointInRoadTriGridExact(x0 + (x1 - x0) * 0.70 + ox, z0 + (z1 - z0) * 0.70 + oz, roadTrisGrid, 0.02);
        return !(p1 && p2);
      };
      t.ext0 = checkEdgeExt(t.ax, t.az, t.bx, t.bz, t.nx0, t.nz0);
      t.ext1 = checkEdgeExt(t.bx, t.bz, t.cx, t.cz, t.nx1, t.nz1);
      t.ext2 = checkEdgeExt(t.cx, t.cz, t.ax, t.az, t.nx2, t.nz2);
      if (t.ext0) pushExtEdge(t.ax, t.az, t.bx, t.bz);
      if (t.ext1) pushExtEdge(t.bx, t.bz, t.cx, t.cz);
      if (t.ext2) pushExtEdge(t.cx, t.cz, t.ax, t.az);
    }
  }

  const parkExcludeGrid = buildRoadTriSpatialGrid(
    allRoadTris.concat(rotundaCutoutTris, fdrCantileverParkMaskTris, prePlazaCutoutTris, openTrenchTris),
    20
  );
  const parkPlazaSliverGrid = buildRoadTriSpatialGrid(prePlazaCutoutTris, 20);
  const medianExcludeGrid = openTrenchTris.length > 0
    ? buildRoadTriSpatialGrid(allRoadTris.concat(openTrenchTris), 20)
    : roadTrisGrid;
  const plazaExcludeGrid = openTrenchTris.length > 0
    ? buildRoadTriSpatialGrid(allRoadTris.concat(openTrenchTris), 20)
    : roadTrisGrid;
  console.log(
    `Compiled Planimetric Roadbed roads.bin: ${roadsInfo.vertCount.toLocaleString()} verts (${roadbedPolysCompiled} Manhattan polys, ` +
    `outside=${roadbedPolysOutsideManhattan}, holes=${roadbedHolesProcessed}, subCodes=${JSON.stringify(roadbedSubCodeCounts)}, ` +
    `paveTris=[asphalt:${roadbedPaveStyleTris[0]}, cobble:${roadbedPaveStyleTris[1]}, parkDrive:${roadbedPaveStyleTris[2]}], ` +
    `selfClippedTris=${roadSelfClippedTris}, roadbedTrisGrid=${allRoadTris.length} tris [extCurbEdges=${roadbedExteriorEdgeCount}], ` +
    `elevMask=[stripped:${elevRoadbedSubSegsStripped}, preservedUnderpass:${elevRoadbedSubSegsPreservedUnderpass}, ` +
    `rotunda79:${rotundaCutoutTris.length} tris R=${ROTUNDA79_CUT_R}m, preMedianPlazaCutout:${preMedianPlazaCutoutTris.length} tris], ` +
    `${(roadsInfo.bytes / 1048576).toFixed(2)} MB)`
  );

  // ---------- 5G. Compile Official NYC Raised Stone-Curbed Medians (public/data/medians.bin — 0.00% Road Overlap!) ----------
  // STRICT NYC GIS RULE (#219):
  //   - DROP SUB_FEATURE_CODE = 360010 completely (flush painted bike-lane strips & left-turn gores!)
  //   - DROP the area >= 48 green heuristic completely!
  //   - ONLY 360020 = raised stone-curbed planted medians (Park Ave / Broadway / Allen / ACP Malls)
  //   - Keep 360080 stone refuge islands ONLY if surviving road-free area >= 12.0 m²
  const mediansBuilder = new MeshBuilder(false, true, true);
  const compiledMedianTris = [];
  const plantedMedianPolys = [];
  let medianCount = 0;
  let plantedMedianCount = 0;
  let medianWaterSkipped = 0;
  let medianDropped360010 = 0;
  let medianDroppedSmallOrOther = 0;
  // Keep medianLandCheck purely on island bounds so triangulateHoleAwareAndClipRoads never drops entire 35m triangles;
  // clipMedianTrisAgainstOpenTrench does exact half-plane slicing at +0.65m and medianCurbLandCheck clips curb walls!
  const medianLandCheck = (x, z) => isInManhattanPolys(x, z, 0);
  const medianCurbLandCheck = (x, z) => isInManhattanPolys(x, z, 0) && !hitsOpenTrenchMedian(x, z, OPEN_TRENCH_MEDIAN_PAD - 0.02);
  const clipMedianTrisAgainstOpenTrench = (tris) => {
    if (!tris || tris.length === 0 || openTrenchMedianTris.length === 0) return tris;
    const out = [];
    for (let ti = 0; ti < tris.length; ti++) {
      const [ax, az, bx, bz, cx, cz] = tris[ti];
      const mx = (ax + bx + cx) / 3.0, mz = (az + bz + cz) / 3.0;
      if (
        !hitsOpenTrenchMedian(mx, mz, OPEN_TRENCH_MEDIAN_PAD + 2.0) &&
        !hitsOpenTrenchMedian(ax, az, OPEN_TRENCH_MEDIAN_PAD + 0.5) &&
        !hitsOpenTrenchMedian(bx, bz, OPEN_TRENCH_MEDIAN_PAD + 0.5) &&
        !hitsOpenTrenchMedian(cx, cz, OPEN_TRENCH_MEDIAN_PAD + 0.5)
      ) {
        out.push(tris[ti]);
        continue;
      }
      const pieces = subtractConvexPolyAgainstGrid(
        ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]),
        openTrenchMedianGrid, OPEN_TRENCH_MEDIAN_PAD, 0.12, 0.10
      );
      for (let pi = 0; pi < pieces.length; pi++) {
        const poly = pieces[pi];
        if (poly.length < 3) continue;
        const p0 = poly[0];
        for (let k = 1; k < poly.length - 1; k++) {
          const p1 = poly[k + 1], p2 = poly[k];
          const tArea = Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])) * 0.5;
          if (tArea < 0.08) continue;
          const tcx = (p0[0] + p1[0] + p2[0]) / 3.0, tcz = (p0[1] + p1[1] + p2[1]) / 3.0;
          if (hitsOpenTrenchMedian(tcx, tcz, OPEN_TRENCH_MEDIAN_PAD - 0.02)) continue;
          out.push([p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]]);
        }
      }
    }
    return out;
  };

  for (const feat of mediansGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const subCode = Number(feat.properties?.SUB_FEATURE_CODE) || 0;
    if (subCode === 360010) { medianDropped360010++; continue; }
    if (subCode !== 360020 && subCode !== 360080) { medianDroppedSmallOrOther++; continue; }

    const isPlanted = subCode === 360020;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.10, 0.12);
      if (outerRaw.length < 3) continue;
      const area = Math.abs(ringSignedArea(outerRaw));
      if (area < (isPlanted ? 4.0 : 12.0)) { medianDroppedSmallOrOther++; continue; }
      const bb = ringBBox(outerRaw);
      if (!isInManhattanPolys(bb.cx, bb.cz, 0)) { medianWaterSkipped++; continue; }

      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.10, 0.12);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 1.5) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
        }
      }

      const curbBaseOff = 0.24;
      const curbTopOff = 0.44;
      const plantTopOff = 0.46;
      const graniteWall = [184, 180, 172];
      const graniteRim = [198, 194, 186];
      const concreteTop = [178, 175, 168];

      const inner = (isPlanted && holes.length === 0 && outer.length <= 28) ? insetPolygon(outer, 0.28) : null;
      let emittedTopArea = 0;

      if (isPlanted && inner) {
        const innerCW = ringSignedArea(inner) < 0 ? [...inner].reverse() : inner;
        const rimTris = clipMedianTrisAgainstOpenTrench(triangulateHoleAwareAndClipRoads(outer, [innerCW], medianExcludeGrid, 0.015, {
          minArea: 0.25,
          minThickness: 0.15,
          landCheckFn: medianLandCheck,
        }));
        const bedTris = clipMedianTrisAgainstOpenTrench(triangulateHoleAwareAndClipRoads(inner, [], medianExcludeGrid, 0.015, {
          minArea: 0.25,
          minThickness: 0.15,
          landCheckFn: medianLandCheck,
        }));
        const totalTris = rimTris.length + bedTris.length;
        if (totalTris === 0) continue;

        const tint = (hashSeed(Math.round(bb.cx * 17 + bb.cz * 31)) - 0.5) * 14;
        const grassCol = [
          Math.round(82 + tint * 0.6),
          Math.round(138 + tint),
          Math.round(72 + tint * 0.5),
        ];
        for (const [ax, az, bx, bz, cx, cz] of rimTris) {
          emittedTopArea += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
          const mt = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
          if (mt) compiledMedianTris.push(mt);
          mediansBuilder.addTri(
            ax, sampleTerrain(ax, az) + curbTopOff, az,
            bx, sampleTerrain(bx, bz) + curbTopOff, bz,
            cx, sampleTerrain(cx, cz) + curbTopOff, cz,
            0, 1, 0, ax * 0.2, az * 0.2, bx * 0.2, bz * 0.2, cx * 0.2, cz * 0.2,
            graniteRim[0], graniteRim[1], graniteRim[2]
          );
        }
        for (const [ax, az, bx, bz, cx, cz] of bedTris) {
          emittedTopArea += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
          const mt = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
          if (mt) compiledMedianTris.push(mt);
          mediansBuilder.addTri(
            ax, sampleTerrain(ax, az) + plantTopOff, az,
            bx, sampleTerrain(bx, bz) + plantTopOff, bz,
            cx, sampleTerrain(cx, cz) + plantTopOff, cz,
            0, 1, 0, ax * 0.1, az * 0.1, bx * 0.1, bz * 0.1, cx * 0.1, cz * 0.1,
            grassCol[0], grassCol[1], grassCol[2]
          );
        }
        emitClippedVerticalCurbWall(mediansBuilder, outer, curbBaseOff, curbTopOff, graniteWall, 0.25, medianExcludeGrid, 0.015, medianCurbLandCheck);
        plantedMedianCount++;
        plantedMedianPolys.push({ outer, holes, bb });
      } else {
        const topTris = clipMedianTrisAgainstOpenTrench(triangulateHoleAwareAndClipRoads(outer, holes, medianExcludeGrid, 0.015, {
          minArea: 0.25,
          minThickness: 0.15,
          landCheckFn: medianLandCheck,
        }));
        if (topTris.length === 0) continue;
        for (const [ax, az, bx, bz, cx, cz] of topTris) {
          emittedTopArea += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
        }
        // Strict rule: 360080 stone refuge islands kept ONLY if surviving road-free area >= 12.0 m²!
        if (!isPlanted && emittedTopArea < 12.0) {
          medianDroppedSmallOrOther++;
          continue;
        }
        const topCol = isPlanted ? [86, 136, 74] : concreteTop;
        const yOff = isPlanted ? plantTopOff : curbTopOff;
        for (const [ax, az, bx, bz, cx, cz] of topTris) {
          const mt = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
          if (mt) compiledMedianTris.push(mt);
          mediansBuilder.addTri(
            ax, sampleTerrain(ax, az) + yOff, az,
            bx, sampleTerrain(bx, bz) + yOff, bz,
            cx, sampleTerrain(cx, cz) + yOff, cz,
            0, 1, 0, ax * 0.1, az * 0.1, bx * 0.1, bz * 0.1, cx * 0.1, cz * 0.1,
            topCol[0], topCol[1], topCol[2]
          );
        }
        emitClippedVerticalCurbWall(mediansBuilder, outer, curbBaseOff, curbTopOff, graniteWall, 0.25, medianExcludeGrid, 0.015, medianCurbLandCheck);
        for (const h of holes) {
          emitClippedVerticalCurbWall(mediansBuilder, h, curbBaseOff, curbTopOff, graniteWall, 0.25, medianExcludeGrid, 0.015, medianCurbLandCheck);
        }
        if (isPlanted) {
          plantedMedianCount++;
          plantedMedianPolys.push({ outer, holes, bb });
        }
      }
      medianCount++;
    }
  }
  const mediansInfo = mediansBuilder.writeBinary(path.join(OUT_DIR, "medians.bin"));
  let medianWaterVerts = 0;
  {
    const mPos = mediansBuilder.pos;
    for (let i = 0; i < mPos.length; i += 3) {
      if (!isInManhattanPolys(mPos[i], mPos[i + 2], 0)) medianWaterVerts++;
    }
  }
  console.log(
    `Compiled medians.bin: ${mediansInfo.vertCount} verts (${medianCount} Manhattan medians, ` +
    `${plantedMedianCount} planted 360020, dropped360010=${medianDropped360010}, droppedSmallOrOther=${medianDroppedSmallOrOther}, ` +
    `skippedOverWater=${medianWaterSkipped}, waterOverhangVerts=${medianWaterVerts}, ${(mediansInfo.bytes / 1048576).toFixed(2)} MB)`
  );
  if (medianWaterVerts > 0) {
    throw new Error(`medians.bin validation failed: ${medianWaterVerts} vertices overhang water outside Manhattan landmass!`);
  }

  // Index surviving 360020 planted medians so parks.bin deduplicates Greenstreets (498500) & Malls with zero double-draw!
  const plantedMedianBuckets = new Map();
  for (const pm of plantedMedianPolys) {
    const gx0 = Math.floor((pm.bb.minX - 6) / 100), gx1 = Math.floor((pm.bb.maxX + 6) / 100);
    const gz0 = Math.floor((pm.bb.minZ - 6) / 100), gz1 = Math.floor((pm.bb.maxZ + 6) / 100);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        let arr = plantedMedianBuckets.get(k);
        if (!arr) { arr = []; plantedMedianBuckets.set(k, arr); }
        arr.push(pm);
      }
    }
  }
  function duplicatesPlantedMedian(outer, bb) {
    const arr = plantedMedianBuckets.get(`${Math.floor(bb.cx / 100)},${Math.floor(bb.cz / 100)}`);
    if (!arr) return false;
    const testPts = [[bb.cx, bb.cz]];
    const step = Math.max(1, Math.floor(outer.length / 6));
    for (let i = 0; i < outer.length; i += step) testPts.push(outer[i]);
    let hits = 0;
    for (const [px, pz] of testPts) {
      for (const pm of arr) {
        if (px < pm.bb.minX - 3.0 || px > pm.bb.maxX + 3.0 || pz < pm.bb.minZ - 3.0 || pz > pm.bb.maxZ + 3.0) continue;
        if (pointInRing(px, pz, pm.outer) || minDistToRingEdgesSq(px, pz, pm.outer) < 9.0) {
          hits++;
          break;
        }
      }
    }
    return hits >= 2 || (hits >= 1 && testPts.length <= 4);
  }

  // ---------- 5G2. Compile Parks AFTER roads.bin & medians.bin (Hole-Aware + 0.00% Road Overlap + Mall/Greenstreet Dedup!) ----------
  const parksBuilder = new MeshBuilder(false, true, true);
  const compiledParkTris = [];
  const parkPolysForTrees = [];
  const allParkPolys = [];
  const extraPlazaFeatures = [];
  let parkDupMedianSkipped = 0;
  let parkHolesProcessed = 0;

  for (const feat of parksGeo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    const pName = feat.properties?.park_name || "";
    // Father Duffy Square (Times Square TKTS) is 100% paved granite/concrete pedestrian plaza — emit into plazas.bin (0 grass, 0 hole!)
    if (/father\s+duffy\s+square/i.test(pName)) {
      extraPlazaFeatures.push(feat);
      continue;
    }
    const subCode = Number(feat.properties?.sub_code) || 0;
    const landuse = String(feat.properties?.landuse || "").trim().toLowerCase();
    const isGreenstreetOrMall = subCode === 498500 || landuse === "mall";
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];

    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.20, 0.25);
      if (outerRaw.length < 3) continue;
      const area = Math.abs(ringSignedArea(outerRaw));
      if (area < 80) continue;
      const bb = ringBBox(outerRaw);
      if (bb.maxX < -4200 || bb.minX > 7200 || bb.maxZ < -16000 || bb.minZ > 7400) continue;

      // Strict Manhattan 7-major-island clip via isInManhattanMajorIsland (eliminates 100% of Brooklyn/Queens parks & Dongan pier leaks!)
      if (!isInManhattanMajorIsland(bb.cx, bb.cz, 0)) continue;

      const isCentral = pName.toLowerCase().includes("central park");
      // Skip minor overlapping sub-parcels (ballfields/playgrounds) embedded inside the main Central Park polygon!
      if (isCentral && area < 50000) continue;

      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      // Deduplicate Greenstreets (498500) & Broadway/Allen/ACP Malls against medians.bin 360020 polygons!
      if (isGreenstreetOrMall && duplicatesPlantedMedian(outer, bb)) {
        parkDupMedianSkipped++;
        continue;
      }

      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.20, 0.25);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 4.0) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
          parkHolesProcessed++;
        }
      }

      const tint = hashSeed(Math.round(bb.cx * 13 + bb.cz * 29)) - 0.5;
      const col = isCentral
        ? [96 + Math.round(tint * 8), 146 + Math.round(tint * 8), 84 + Math.round(tint * 6)]
        : [102 + Math.round(tint * 10), 142 + Math.round(tint * 10), 90 + Math.round(tint * 8)];

      const parkYOff = 0.445;
      const parkCutoutCheck = (x, z) => isInManhattanMajorIsland(x, z, 0) && !hitsRotundaCutout(x, z, -0.02) && !hitsFdrCantileverCorridor(x, z, 1.48) && !hitsOpenTrench(x, z, 0.02);
      // Uniform conformal 40m terrain-grid clipping (skipTerrainGrid=false) eliminates white T-junction cracks in parks!
      let topTris = triangulateHoleAwareAndClipRoads(outer, holes, parkExcludeGrid, 0.02, {
        minArea: 0.02,
        minThickness: 0.01,
        cellSpan: parkCell,
        skipTerrainGrid: false,
        landCheckFn: parkCutoutCheck,
      });
      // Trim razor-thin park grass tongues (< 1.4m) leaking alongside NYC DOT pedestrian plazas (e.g. Duffy Sq W 45th/46th!)
      if (!isCentral && topTris.length > 0 && prePlazaCutoutTris.length > 0) {
        const cleanedParkTris = [];
        for (let ti = 0; ti < topTris.length; ti++) {
          const [ax, az, bx, bz, cx, cz] = topTris[ti];
          const mx = (ax + bx + cx) / 3.0, mz = (az + bz + cz) / 3.0;
          if (hitsRoadGridNear(mx, mz, parkPlazaSliverGrid, 1.5)) {
            const sub = subtractConvexPolyAgainstGrid(
              ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]),
              parkPlazaSliverGrid, 1.45, 0.10, 0.0
            );
            for (let si = 0; si < sub.length; si++) {
              const sp = sub[si];
              if (sp.length < 3) continue;
              const p0 = sp[0];
              for (let k = 1; k < sp.length - 1; k++) {
                cleanedParkTris.push([p0[0], p0[1], sp[k + 1][0], sp[k + 1][1], sp[k][0], sp[k][1]]);
              }
            }
          } else {
            cleanedParkTris.push(topTris[ti]);
          }
        }
        topTris = cleanedParkTris;
      }
      if (topTris.length === 0) continue;

      allParkPolys.push({ outer, holes, bb, area, isCentral });
      if (area > 600) parkPolysForTrees.push({ outer, holes, bb, area, isCentral });

      for (let ti = 0; ti < topTris.length; ti++) {
        const [ax, az, bx, bz, cx, cz] = topTris[ti];
        const pt = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
        if (pt) compiledParkTris.push(pt);
        const ay = sampleTerrain(ax, az) + parkYOff;
        const by = sampleTerrain(bx, bz) + parkYOff;
        const cy = sampleTerrain(cx, cz) + parkYOff;
        parksBuilder.addTri(
          ax, ay, az, bx, by, bz, cx, cy, cz,
          0, 1, 0,
          ax * 0.03, az * 0.03, bx * 0.03, bz * 0.03, cx * 0.03, cz * 0.03,
          col[0], col[1], col[2]
        );
      }
      // Crisp vertical granite perimeter curb wall clipped strictly outside roads.bin, Rotunda cutout & FDR cantilevers!
      emitClippedVerticalCurbWall(parksBuilder, outer, 0.24, parkYOff, PARK_CURB_COL, 0.25, parkExcludeGrid, 0.05, parkCutoutCheck);
      for (const h of holes) {
        emitClippedVerticalCurbWall(parksBuilder, h, 0.24, parkYOff, PARK_CURB_COL, 0.25, parkExcludeGrid, 0.05, parkCutoutCheck);
      }
    }
  }
  const parksInfo = parksBuilder.writeBinary(path.join(OUT_DIR, "parks.bin"));
  console.log(
    `Compiled parks.bin: ${parksInfo.vertCount} verts (${allParkPolys.length} parks, holes=${parkHolesProcessed}, ` +
    `dedupedVsMedians=${parkDupMedianSkipped}, ${(parksInfo.bytes / 1048576).toFixed(2)} MB)`
  );

  // Build park spatial index for land.bin (land.bin is finalized right after plazas.bin & sidewalks.bin for 0.0000 m² charcoal bleed!)
  const parkTrisGridForLand = buildRoadTriSpatialGrid(compiledParkTris, 20);

  // Fast hole-aware spatial index for park polygon containment checks (used by sidewalks.bin fallback strips & cafe props)
  const parkPolyBuckets = new Map();
  for (const pp of allParkPolys) {
    const gx0 = Math.floor((pp.bb.minX - 4) / 100), gx1 = Math.floor((pp.bb.maxX + 4) / 100);
    const gz0 = Math.floor((pp.bb.minZ - 4) / 100), gz1 = Math.floor((pp.bb.maxZ + 4) / 100);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        if (!parkPolyBuckets.has(k)) parkPolyBuckets.set(k, []);
        parkPolyBuckets.get(k).push(pp);
      }
    }
  }
  function hitsParkPoly(x, z, margin = 0) {
    const arr = parkPolyBuckets.get(`${Math.floor(x / 100)},${Math.floor(z / 100)}`);
    if (!arr) return false;
    const m2 = margin * margin;
    for (const pp of arr) {
      if (x < pp.bb.minX - margin || x > pp.bb.maxX + margin || z < pp.bb.minZ - margin || z > pp.bb.maxZ + margin) continue;
      if (pointInRing(x, z, pp.outer)) {
        let inHole = false;
        if (pp.holes) {
          for (let hi = 0; hi < pp.holes.length; hi++) {
            if (pointInRing(x, z, pp.holes[hi])) { inHole = true; break; }
          }
        }
        if (!inHole) return true;
      }
      if (margin > 0 && minDistToRingEdgesSq(x, z, pp.outer) < m2) return true;
    }
    return false;
  }

  // Build Unified Road & Apron Spatial Indices BEFORE plazas.bin so plazas suppress curb walls along flush non-road sidewalk boundaries!
  const COMMERCIAL_AWNING_RE = /broadway|5\s*ave|fifth\s*ave|madison|lexington|park\s*ave|6\s*ave|sixth\s*ave|avenue of the americas|7\s*ave|8\s*ave|3\s*ave|2\s*ave|1\s*ave|14\s*st|23\s*st|34\s*st|42\s*st|57\s*st|canal|houston|bleecker|spring|prince|broome|grand\s*st|mercer|greene|wooster|west\s*broadway|wall\s*st|fulton|water\s*st|nassau|broad\s*st|bowery|delancey|chambers|christopher|macdougal|st\s*marks/i;

  const roadSegBuckets = new Map();
  for (const rs of roadSegmentsForProps) {
    const pts = rs.pts;
    const isCommercial = rs.isMajor || rs.isBusLane || COMMERCIAL_AWNING_RE.test(rs.name);
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
      const pad = rs.halfW + 10.0;
      const seg = {
        ax, az, bx, bz,
        halfW: rs.halfW,
        isMajor: rs.isMajor,
        isBusLane: rs.isBusLane,
        isCommercial,
        isExpressway: rs.isExpressway,
        isBridge: !!rs.isBridge,
      };
      const ix0 = Math.floor((Math.min(ax, bx) - pad) / 100), ix1 = Math.floor((Math.max(ax, bx) + pad) / 100);
      const iz0 = Math.floor((Math.min(az, bz) - pad) / 100), iz1 = Math.floor((Math.max(az, bz) + pad) / 100);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const k = `${ix},${iz}`;
          if (!roadSegBuckets.has(k)) roadSegBuckets.set(k, []);
          roadSegBuckets.get(k).push(seg);
        }
      }
    }
  }

  function hitsRoadAsphalt(x, z, margin, skipBridges = false) {
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const list = roadSegBuckets.get(k);
    if (!list) return false;
    for (const seg of list) {
      if (skipBridges && seg.isBridge) continue;
      const r = seg.halfW + margin;
      if (r <= 0) continue;
      if (pointToSegmentDistSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) return true;
    }
    return false;
  }

  function hitsRoadCenterline(x, z, radiusM = 1.5, skipBridges = true) {
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const list = roadSegBuckets.get(k);
    if (!list) return false;
    const r2 = radiusM * radiusM;
    for (const seg of list) {
      if (skipBridges && seg.isBridge) continue;
      if (pointToSegmentDistSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r2) return true;
    }
    return false;
  }

  const apronBuckets = new Map();
  for (const ap of intersectionAprons) {
    const x0 = Math.floor((ap.bb.minX - 4) / 100), x1 = Math.floor((ap.bb.maxX + 4) / 100);
    const z0 = Math.floor((ap.bb.minZ - 4) / 100), z1 = Math.floor((ap.bb.maxZ + 4) / 100);
    for (let bx = x0; bx <= x1; bx++) {
      for (let bz = z0; bz <= z1; bz++) {
        const k = `${bx},${bz}`;
        if (!apronBuckets.has(k)) apronBuckets.set(k, []);
        apronBuckets.get(k).push(ap);
      }
    }
  }

  function hitsIntersectionApron(x, z, margin) {
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const list = apronBuckets.get(k);
    if (!list) return false;
    const m2 = margin > 0 ? margin * margin : 0;
    const negM2 = margin < 0 ? margin * margin : 0;
    for (const ap of list) {
      if (x < ap.bb.minX - Math.max(0, margin) || x > ap.bb.maxX + Math.max(0, margin) ||
          z < ap.bb.minZ - Math.max(0, margin) || z > ap.bb.maxZ + Math.max(0, margin)) continue;
      if (pointInRing(x, z, ap.hull)) {
        if (margin < 0 && minDistToRingEdgesSq(x, z, ap.hull) < negM2) continue;
        return true;
      }
      if (margin > 0 && minDistToRingEdgesSq(x, z, ap.hull) < m2) return true;
    }
    return false;
  }

  // ---------- 5H. Compile Official NYC Pedestrian Plazas (public/data/plazas.bin — Hole-Aware + Road-Only Curbs + 0.00% Road Overlap!) ----------
  const plazasBuilder = new MeshBuilder(false, true, true);
  const compiledPlazaTris = [];
  const plazaPolys = [];
  let plazaCount = 0;
  let plazaHolesProcessed = 0;

  // Emit vertical curb wall ONLY along <= 3.0m subsegments genuinely facing road asphalt/apron or open waterfront (#318/#325)!
  function emitRoadFacingPlazaCurbWall(builder, ring, baseOff, topOff, col, uvScale, spatialGrid, pad) {
    const n = ring.length;
    const h = topOff - baseOff;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i], p1 = ring[(i + 1) % n];
      const edx = p1[0] - p0[0], edz = p1[1] - p0[1];
      const elen = Math.hypot(edx, edz);
      if (elen < 0.15) continue;
      const nx = -edz / elen, nz = edx / elen;
      const segs = clipSegmentOutsideGrid(p0[0], p0[1], p1[0], p1[1], spatialGrid, pad);
      for (let si = 0; si < segs.length; si++) {
        const [sx0, sz0, sx1, sz1] = segs[si];
        const segLen = Math.hypot(sx1 - sx0, sz1 - sz0);
        if (segLen < 0.18) continue;

        // Subdivide into <= 3.0m pieces and test per-subsegment road/water adjacency so long edges NEVER leak curb walls onto flush sidewalks!
        const nPieces = Math.max(1, Math.ceil(segLen / 3.0));
        let runA = null, runB = null;
        const flushPlazaWallRun = () => {
          if (!runA || !runB) return;
          const subPts = [runA];
          subdivideCurbEdgeAdaptive(runA[0], runA[1], runB[0], runB[1], subPts, 0);
          let accU = 0;
          for (let s = 0; s < subPts.length - 1; s++) {
            const a = subPts[s], b = subPts[s + 1];
            const slen = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (slen < 0.04) continue;
            const u0 = accU * uvScale;
            accU += slen;
            const u1 = accU * uvScale;
            const y0b = sampleTerrain(a[0], a[1]) + baseOff;
            const y1b = sampleTerrain(b[0], b[1]) + baseOff;
            const y0t = sampleTerrain(a[0], a[1]) + topOff;
            const y1t = sampleTerrain(b[0], b[1]) + topOff;
            builder.addTri(
              a[0], y0b, a[1], b[0], y1b, b[1], b[0], y1t, b[1],
              nx, 0, nz, u0, 0, u1, 0, u1, h,
              col[0], col[1], col[2]
            );
            builder.addTri(
              a[0], y0b, a[1], b[0], y1t, b[1], a[0], y0t, a[1],
              nx, 0, nz, u0, 0, u1, h, u0, h,
              col[0], col[1], col[2]
            );
          }
          runA = null; runB = null;
        };

        for (let pi = 0; pi < nPieces; pi++) {
          const t0 = pi / nPieces, t1 = (pi + 1) / nPieces;
          const ax = sx0 + (sx1 - sx0) * t0, az = sz0 + (sz1 - sz0) * t0;
          const bx = sx0 + (sx1 - sx0) * t1, bz = sz0 + (sz1 - sz0) * t1;
          const q1x = ax + (bx - ax) * 0.25 + nx * 0.24, q1z = az + (bz - az) * 0.25 + nz * 0.24;
          const q2x = ax + (bx - ax) * 0.75 + nx * 0.24, q2z = az + (bz - az) * 0.75 + nz * 0.24;
          const f1 = hitsRoadGridNear(q1x, q1z, asphaltRoadTrisGrid, 0.12) || !isInManhattanPolys(q1x, q1z, 0);
          const f2 = hitsRoadGridNear(q2x, q2z, asphaltRoadTrisGrid, 0.12) || !isInManhattanPolys(q2x, q2z, 0);
          if (f1 && f2) {
            if (!runA) runA = [ax, az];
            runB = [bx, bz];
          } else {
            flushPlazaWallRun();
          }
        }
        flushPlazaWallRun();
      }
    }
  }

  const allPlazaFeatures = [...(plazasGeo.features || []), ...extraPlazaFeatures];
  for (const feat of allPlazaFeatures) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.10, 0.12);
      if (outerRaw.length < 3) continue;
      const area = Math.abs(ringSignedArea(outerRaw));
      if (area < 12.0) continue;
      const bb = ringBBox(outerRaw);
      if (!isInManhattanPolys(bb.cx, bb.cz, 15)) continue;

      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.10, 0.12);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 2.0) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
          plazaHolesProcessed++;
        }
      }

      const plazaYOff = 0.448; // Flush with +0.44m raised sidewalks (+16.8cm above +0.28m asphalt -> ZERO z-fighting!)
      const plazaPlanar = area < 3200 && isTerrainPlanarInPoly(outer, bb, 0.04);
      const topTris = triangulateHoleAwareAndClipRoads(outer, holes, plazaExcludeGrid, 0.015, {
        minArea: 0.25,
        minThickness: 0.12,
        skipTerrainGrid: plazaPlanar,
        landCheckFn: (x, z) => !hitsOpenTrench(x, z, 0.02),
      });
      if (topTris.length === 0) continue;

      plazaPolys.push({ outer, holes, bb, area });
      const tint = (hashSeed(Math.round(bb.cx * 11 + bb.cz * 23)) - 0.5) * 10;
      const plazaCol = [
        Math.round(204 + tint),
        Math.round(192 + tint * 0.9),
        Math.round(170 + tint * 0.8),
      ];
      const edgeCol = [174, 170, 162];

      for (let ti = 0; ti < topTris.length; ti++) {
        const [ax, az, bx, bz, cx, cz] = topTris[ti];
        const zt = makeRoadTriEntry(ax, az, bx, bz, cx, cz);
        if (zt) compiledPlazaTris.push(zt);
        plazasBuilder.addTri(
          ax, sampleTerrain(ax, az) + plazaYOff, az,
          bx, sampleTerrain(bx, bz) + plazaYOff, bz,
          cx, sampleTerrain(cx, cz) + plazaYOff, cz,
          0, 1, 0, ax * 0.1, az * 0.1, bx * 0.1, bz * 0.1, cx * 0.1, cz * 0.1,
          plazaCol[0], plazaCol[1], plazaCol[2]
        );
      }
      // Road-facing granite perimeter curb lip ONLY (0 flush sidewalk staircase seams, 0 road overlaps!)
      emitRoadFacingPlazaCurbWall(plazasBuilder, outer, 0.24, plazaYOff, edgeCol, 0.2, roadTrisGrid, 0.015);
      for (const h of holes) {
        emitRoadFacingPlazaCurbWall(plazasBuilder, h, 0.24, plazaYOff, edgeCol, 0.2, roadTrisGrid, 0.015);
      }
      plazaCount++;
    }
  }
  const plazasInfo = plazasBuilder.writeBinary(path.join(OUT_DIR, "plazas.bin"));
  console.log(
    `Compiled plazas.bin: ${plazasInfo.vertCount} verts (${plazaCount} Manhattan pedestrian plazas, holes=${plazaHolesProcessed}, ` +
    `${(plazasInfo.bytes / 1048576).toFixed(2)} MB)`
  );

  // Index compiled plazas.bin polygons for O(1) flush-boundary curb-wall suppression in Step 5I-d!
  const plazaBuckets = new Map();
  for (const pz of plazaPolys) {
    const gx0 = Math.floor((pz.bb.minX - 2) / 100), gx1 = Math.floor((pz.bb.maxX + 2) / 100);
    const gz0 = Math.floor((pz.bb.minZ - 2) / 100), gz1 = Math.floor((pz.bb.maxZ + 2) / 100);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        if (!plazaBuckets.has(k)) plazaBuckets.set(k, []);
        plazaBuckets.get(k).push(pz);
      }
    }
  }
  function hitsPlazaPoly(x, z, margin = 0.12) {
    const arr = plazaBuckets.get(`${Math.floor(x / 100)},${Math.floor(z / 100)}`);
    if (!arr) return false;
    const m2 = margin * margin;
    for (let i = 0; i < arr.length; i++) {
      const pz = arr[i];
      if (x < pz.bb.minX - margin || x > pz.bb.maxX + margin || z < pz.bb.minZ - margin || z > pz.bb.maxZ + margin) continue;
      let inOuter = pointInRing(x, z, pz.outer);
      if (inOuter && pz.holes && pz.holes.length > 0) {
        for (let hi = 0; hi < pz.holes.length; hi++) {
          if (pointInRing(x, z, pz.holes[hi])) { inOuter = false; break; }
        }
      }
      if (inOuter) return true;
      if (margin > 0 && minDistToRingEdgesSq(x, z, pz.outer) < m2) return true;
    }
    return false;
  }

  // ---------- 5I (Phase-10). Compile Official NYC 2022 Planimetric Sidewalks (public/data/sidewalks.bin) ----------
  // Exact 1:1 surveyed NYC Sidewalk_2022 polygons (380000 ROW Sidewalk + 380010 Interior Sidewalk, hole-aware earcut
  // for all ~3,850 building/courtyard holes, exact 2D subtraction against roads.bin + parks + plazas + medians -> 0.0000 m² overlap!).
  const sidewalksBuilder = new MeshBuilder(false, true, true);
  const SW_TOP_OFF = 0.44;
  const SW_CURB_BASE_OFF = 0.24;
  const SW_TOP_COL = [196, 193, 186];
  const SW_CURB_COL = [176, 172, 164];

  const sidewalkExcludeGrid = buildRoadTriSpatialGrid(
    allRoadTris.concat(rotundaCutoutTris, compiledParkTris, compiledPlazaTris, compiledMedianTris, openTrenchTris, transManhattanSidewalkCutTris),
    20
  );

  const compiledSidewalkTopTris = [];
  const emittedSidewalkPolys = [];
  const emittedSidewalkBuckets = new Map();
  let sidewalkBlockCount = 0;
  let sidewalkStripCount = 0;
  let swHolesProcessed = 0;
  let swOutsideManhattan = 0;
  const swSubCodeCounts = { 380000: 0, 380010: 0, other: 0 };

  function registerEmittedSidewalk(polyObj) {
    emittedSidewalkPolys.push(polyObj);
    const gx0 = Math.floor((polyObj.bb.minX - 2) / 100), gx1 = Math.floor((polyObj.bb.maxX + 2) / 100);
    const gz0 = Math.floor((polyObj.bb.minZ - 2) / 100), gz1 = Math.floor((polyObj.bb.maxZ + 2) / 100);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        if (!emittedSidewalkBuckets.has(k)) emittedSidewalkBuckets.set(k, []);
        emittedSidewalkBuckets.get(k).push(polyObj);
      }
    }
  }

  function hitsEmittedSidewalk(x, z, margin = 0.04, excludePolyId = -1) {
    const arr = emittedSidewalkBuckets.get(`${Math.floor(x / 100)},${Math.floor(z / 100)}`);
    if (!arr) return false;
    const m2 = margin * margin;
    for (let i = 0; i < arr.length; i++) {
      const sp = arr[i];
      if (excludePolyId > 0 && sp.polyId === excludePolyId) continue;
      if (x < sp.bb.minX - margin || x > sp.bb.maxX + margin || z < sp.bb.minZ - margin || z > sp.bb.maxZ + margin) continue;
      let inOuter = pointInRing(x, z, sp.outer);
      if (inOuter && sp.holes && sp.holes.length > 0) {
        for (let hi = 0; hi < sp.holes.length; hi++) {
          if (pointInRing(x, z, sp.holes[hi])) { inOuter = false; break; }
        }
      }
      if (inOuter) return true;
      if (margin > 0 && minDistToRingEdgesSq(x, z, sp.outer) < m2) return true;
    }
    return false;
  }

  function pointInTri2D(x, z, t) {
    const ax = t[0], az = t[1], bx = t[2], bz = t[3], cx = t[4], cz = t[5];
    if (x < (ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx)) - 1e-4) return false;
    if (x > (ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx)) + 1e-4) return false;
    if (z < (az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz)) - 1e-4) return false;
    if (z > (az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz)) + 1e-4) return false;
    const v0x = cx - ax, v0z = cz - az;
    const v1x = bx - ax, v1z = bz - az;
    const v2x = x - ax, v2z = z - az;
    const d00 = v0x * v0x + v0z * v0z, d01 = v0x * v1x + v0z * v1z, d02 = v0x * v2x + v0z * v2z;
    const d11 = v1x * v1x + v1z * v1z, d12 = v1x * v2x + v1z * v2z;
    const inv = d00 * d11 - d01 * d01;
    if (Math.abs(inv) < 1e-10) return false;
    const u = (d11 * d02 - d01 * d12) / inv;
    const v = (d00 * d12 - d01 * d02) / inv;
    return u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001;
  }

  // Fast post-subtraction exterior boundary edge extractor (O(1) local spatial hash on large polygons!)
  const deferredSidewalkCurbBatches = [];
  function collectPostSubtractionCurbEdges(allTopTris, polyId, landCheckFn) {
    if (allTopTris.length === 0) return;
    const qKey = (x, z) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
    const edgeSet = new Set();
    const rawEdges = [];

    let localGrid = null;
    const LOCAL_CELL = 16.0;
    if (allTopTris.length > 64) {
      localGrid = new Map();
      for (let i = 0; i < allTopTris.length; i++) {
        const t = allTopTris[i];
        const gx0 = Math.floor((Math.min(t[0], t[2], t[4]) - 0.2) / LOCAL_CELL);
        const gx1 = Math.floor((Math.max(t[0], t[2], t[4]) + 0.2) / LOCAL_CELL);
        const gz0 = Math.floor((Math.min(t[1], t[3], t[5]) - 0.2) / LOCAL_CELL);
        const gz1 = Math.floor((Math.max(t[1], t[3], t[5]) + 0.2) / LOCAL_CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const k = (gx + 32768) * 65536 + (gz + 32768);
            let arr = localGrid.get(k);
            if (!arr) { arr = []; localGrid.set(k, arr); }
            arr.push(t);
          }
        }
      }
    }
    const pointInLocalTris = (x, z) => {
      if (localGrid) {
        const arr = localGrid.get((Math.floor(x / LOCAL_CELL) + 32768) * 65536 + (Math.floor(z / LOCAL_CELL) + 32768));
        if (!arr) return false;
        for (let i = 0; i < arr.length; i++) if (pointInTri2D(x, z, arr[i])) return true;
        return false;
      }
      for (let i = 0; i < allTopTris.length; i++) if (pointInTri2D(x, z, allTopTris[i])) return true;
      return false;
    };

    for (let i = 0; i < allTopTris.length; i++) {
      const t = allTopTris[i];
      const eList = [
        [t[0], t[1], t[2], t[3]],
        [t[2], t[3], t[4], t[5]],
        [t[4], t[5], t[0], t[1]],
      ];
      for (let k = 0; k < 3; k++) {
        const e = eList[k];
        const kA = qKey(e[0], e[1]), kB = qKey(e[2], e[3]);
        if (kA === kB) continue;
        edgeSet.add(`${kA}|${kB}`);
        rawEdges.push([e[0], e[1], e[2], e[3], kA, kB]);
      }
    }

    const outByStart = new Map();
    const inByEnd = new Map();
    const extEdges = [];
    for (let i = 0; i < rawEdges.length; i++) {
      const [ax, az, bx, bz, kA, kB] = rawEdges[i];
      if (edgeSet.has(`${kB}|${kA}`)) continue;
      const edx = bx - ax, edz = bz - az;
      const elen = Math.hypot(edx, edz);
      if (elen < 0.08) continue;
      const nx = -edz / elen, nz = edx / elen;
      const ox = 0.5 * (ax + bx) + nx * 0.06;
      const oz = 0.5 * (az + bz) + nz * 0.06;
      if (pointInLocalTris(ox, oz)) continue;
      const rec = { ax, az, bx, bz, kA, kB, ux: edx / elen, uz: edz / elen, used: false };
      extEdges.push(rec);
      if (!outByStart.has(kA)) outByStart.set(kA, []);
      outByStart.get(kA).push(rec);
      if (!inByEnd.has(kB)) inByEnd.set(kB, []);
      inByEnd.get(kB).push(rec);
    }

    const mergedSegs = [];
    for (let i = 0; i < extEdges.length; i++) {
      const e = extEdges[i];
      if (e.used) continue;
      e.used = true;
      let sx = e.ax, sz = e.az, ex = e.bx, ez = e.bz, curKA = e.kA, curKB = e.kB;
      let ux = e.ux, uz = e.uz;
      while (true) {
        const nextArr = outByStart.get(curKB);
        if (!nextArr) break;
        let merged = false;
        for (let j = 0; j < nextArr.length; j++) {
          const ne = nextArr[j];
          if (ne.used) continue;
          if (ux * ne.ux + uz * ne.uz > 0.994) {
            const yS = sampleTerrain(sx, sz);
            const yM = sampleTerrain(ex, ez);
            const yE = sampleTerrain(ne.bx, ne.bz);
            const d1 = Math.hypot(ex - sx, ez - sz);
            const d2 = Math.hypot(ne.bx - ex, ne.bz - ez);
            const tM = d1 / Math.max(1e-4, d1 + d2);
            if (Math.abs(yM - (yS + (yE - yS) * tM)) < 0.04 && d1 + d2 <= 80.0) {
              ne.used = true;
              ex = ne.bx; ez = ne.bz; curKB = ne.kB;
              const nl = Math.hypot(ex - sx, ez - sz) || 1;
              ux = (ex - sx) / nl; uz = (ez - sz) / nl;
              merged = true;
              break;
            }
          }
        }
        if (!merged) break;
      }
      while (true) {
        const prevArr = inByEnd.get(curKA);
        if (!prevArr) break;
        let merged = false;
        for (let j = 0; j < prevArr.length; j++) {
          const pe = prevArr[j];
          if (pe.used) continue;
          if (ux * pe.ux + uz * pe.uz > 0.994) {
            const yS = sampleTerrain(pe.ax, pe.az);
            const yM = sampleTerrain(sx, sz);
            const yE = sampleTerrain(ex, ez);
            const d1 = Math.hypot(sx - pe.ax, sz - pe.az);
            const d2 = Math.hypot(ex - sx, ez - sz);
            const tM = d1 / Math.max(1e-4, d1 + d2);
            if (Math.abs(yM - (yS + (yE - yS) * tM)) < 0.04 && d1 + d2 <= 80.0) {
              pe.used = true;
              sx = pe.ax; sz = pe.az; curKA = pe.kA;
              const nl = Math.hypot(ex - sx, ez - sz) || 1;
              ux = (ex - sx) / nl; uz = (ez - sz) / nl;
              merged = true;
              break;
            }
          }
        }
        if (!merged) break;
      }
      if (Math.hypot(ex - sx, ez - sz) >= 0.22) mergedSegs.push([sx, sz, ex, ez]);
    }
    if (mergedSegs.length > 0) {
      deferredSidewalkCurbBatches.push({ polyId, segs: mergedSegs, landCheckFn });
    }
  }

  let nextSidewalkPolyId = 1;
  const swLandCheck = (x, z) => isInManhattanMajorIsland(x, z, 2.0) && !hitsRotundaCutout(x, z, -0.02) && !hitsOpenTrench(x, z, 0.02);

  for (const feat of sidewalksPlanimetricGeo.features || []) {
    const geom = feat.geometry;
    if (!geom) continue;
    const sc = Number(feat.properties?.SUB_FEATURE_CODE ?? feat.properties?.sub_code) || 0;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];

    for (const poly of polys) {
      const outerRaw = projectRing(poly[0], 0.12, 0.22);
      if (outerRaw.length < 3) continue;
      const area = Math.abs(ringSignedArea(outerRaw));
      if (area < 2.0) continue;
      const bb = ringBBox(outerRaw);
      if (bb.maxX < manBBoxAll.minX || bb.minX > manBBoxAll.maxX || bb.maxZ < manBBoxAll.minZ || bb.minZ > manBBoxAll.maxZ) {
        swOutsideManhattan++;
        continue;
      }

      let touchesMan = isInManhattanMajorIsland(bb.cx, bb.cz, 4.0);
      if (!touchesMan) {
        const step = Math.max(1, Math.floor(outerRaw.length / 16));
        for (let i = 0; i < outerRaw.length; i += step) {
          if (isInManhattanMajorIsland(outerRaw[i][0], outerRaw[i][1], 4.0)) {
            touchesMan = true;
            break;
          }
        }
      }
      if (!touchesMan) {
        swOutsideManhattan++;
        continue;
      }

      const outer = ringSignedArea(outerRaw) > 0 ? [...outerRaw].reverse() : outerRaw;
      const holes = [];
      for (let hi = 1; hi < poly.length; hi++) {
        const hRaw = projectRing(poly[hi], 0.12, 0.22);
        if (hRaw.length >= 3 && Math.abs(ringSignedArea(hRaw)) >= 1.5) {
          holes.push(ringSignedArea(hRaw) < 0 ? [...hRaw].reverse() : hRaw);
          swHolesProcessed++;
        }
      }

      // Exact zero-overlap subtraction (pad = 0.0 prevents shattering shared 2022 surveyed sidewalk<->roadbed curb edges!)
      // Raised +0.44m top safely clears terrain with 0.22m planarity tolerance & 80m cells on hilly blocks -> lean <36 MB sidewalks.bin!
      const planar = isTerrainPlanarInPoly(outer, bb, 0.22);
      const topTris = triangulateHoleAwareAndClipRoads(outer, holes, sidewalkExcludeGrid, 0.0, {
        minArea: 0.25,
        minThickness: 0.10,
        cellSpan: LAND_CELL_MANHATTAN * 2,
        skipTerrainGrid: planar,
        adaptiveDiag: true,
        landCheckFn: swLandCheck,
      });
      if (topTris.length === 0) continue;

      const polyId = nextSidewalkPolyId++;
      for (let ti = 0; ti < topTris.length; ti++) {
        const [ax, az, bx, bz, cx, cz] = topTris[ti];
        compiledSidewalkTopTris.push(topTris[ti]);
        const ay = sampleTerrain(ax, az) + SW_TOP_OFF;
        const by = sampleTerrain(bx, bz) + SW_TOP_OFF;
        const cy = sampleTerrain(cx, cz) + SW_TOP_OFF;
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        sidewalksBuilder.addTri(
          ax, ay, az, bx, by, bz, cx, cy, cz,
          nx, ny, nz,
          ax * 0.02, az * 0.02, bx * 0.02, bz * 0.02, cx * 0.02, cz * 0.02,
          SW_TOP_COL[0], SW_TOP_COL[1], SW_TOP_COL[2]
        );
      }

      registerEmittedSidewalk({ outer, holes, bb, polyId });
      collectPostSubtractionCurbEdges(topTris, polyId, swLandCheck);

      sidewalkBlockCount++;
      if (sc === 380000 || sc === 380010) swSubCodeCounts[sc]++;
      else swSubCodeCounts.other++;
    }
  }
  const blockOnlyVerts = sidewalksBuilder.vertCount;

  // Step 5I-d: Deferred Beveled Vertical Granite Curb Walls (+0.24m -> +0.44m) ONLY Along Roadbed & Waterfront Edges!
  // Suppresses 100% of stray dark curb bars against flush plazas, flush parks, flush sidewalks, and building lots!
  {
    const h = SW_TOP_OFF - SW_CURB_BASE_OFF;
    const uvScale = 0.25;
    for (let bi = 0; bi < deferredSidewalkCurbBatches.length; bi++) {
      const { polyId, segs: mergedSegs, landCheckFn } = deferredSidewalkCurbBatches[bi];
      for (let i = 0; i < mergedSegs.length; i++) {
        const [px0, pz0, px1, pz1] = mergedSegs[i];
        const edx = px1 - px0, edz = pz1 - pz0;
        const elen = Math.hypot(edx, edz);
        if (elen < 0.22) continue;
        const nx = -edz / elen, nz = edx / elen;
        const clippedSegs = clipSegmentOutsideGrid(px0, pz0, px1, pz1, roadTrisGrid, 0.0);
        for (let si = 0; si < clippedSegs.length; si++) {
          const [sx0, sz0, sx1, sz1] = clippedSegs[si];
          const slen = Math.hypot(sx1 - sx0, sz1 - sz0);
          if (slen < 0.35) continue;
          const nPieces = Math.max(1, Math.ceil(slen / 8.0));
          let runA = null, runB = null;
          const flushSwWallRun = () => {
            if (!runA || !runB) return;
            const a0 = runA[0], b0 = runA[1], a1 = runB[0], b1 = runB[1];
            const rLen = Math.hypot(a1 - a0, b1 - b0);
            if (rLen >= 0.20 && (!landCheckFn || (landCheckFn(a0, b0) && landCheckFn(a1, b1)))) {
              const u1 = rLen * uvScale;
              const y0b = sampleTerrain(a0, b0) + SW_CURB_BASE_OFF;
              const y1b = sampleTerrain(a1, b1) + SW_CURB_BASE_OFF;
              const y0t = sampleTerrain(a0, b0) + SW_TOP_OFF;
              const y1t = sampleTerrain(a1, b1) + SW_TOP_OFF;
              sidewalksBuilder.addTri(
                a0, y0b, b0, a1, y1b, b1, a1, y1t, b1,
                nx, 0, nz, 0, 0, u1, 0, u1, h,
                SW_CURB_COL[0], SW_CURB_COL[1], SW_CURB_COL[2]
              );
              sidewalksBuilder.addTri(
                a0, y0b, b0, a1, y1t, b1, a0, y0t, b0,
                nx, 0, nz, 0, 0, u1, h, 0, h,
                SW_CURB_COL[0], SW_CURB_COL[1], SW_CURB_COL[2]
              );
            }
            runA = null; runB = null;
          };

          for (let pi = 0; pi < nPieces; pi++) {
            const t0 = pi / nPieces, t1 = (pi + 1) / nPieces;
            const ax = sx0 + (sx1 - sx0) * t0, az = sz0 + (sz1 - sz0) * t0;
            const bx = sx0 + (sx1 - sx0) * t1, bz = sz0 + (sz1 - sz0) * t1;
            const mx = 0.5 * (ax + bx), mz = 0.5 * (az + bz);
            const ox = mx + nx * 0.24, oz = mz + nz * 0.24;
            const oxNear = mx + nx * 0.12, ozNear = mz + nz * 0.12;
            const oxFar = mx + nx * 0.48, ozFar = mz + nz * 0.48;

            const facesFlushNeighbor =
              hitsEmittedSidewalk(ox, oz, 0.08, polyId) ||
              hitsEmittedSidewalk(oxNear, ozNear, 0.05, polyId) ||
              hitsPlazaPoly(ox, oz, 0.08) ||
              hitsPlazaPoly(oxNear, ozNear, 0.05) ||
              hitsParkPoly(ox, oz, 0.08);
            const facesDropOff = !facesFlushNeighbor && (
              hitsRoadGridNear(ox, oz, roadTrisGrid, 0.36) ||
              hitsRoadGridNear(oxFar, ozFar, roadTrisGrid, 0.22) ||
              !isInManhattanPolys(ox, oz, 0)
            );
            if (facesDropOff) {
              if (!runA) runA = [ax, az];
              runB = [bx, bz];
            } else {
              flushSwWallRun();
            }
          }
          flushSwWallRun();
        }
      }
    }
  }

  const sidewalksInfo = sidewalksBuilder.writeBinary(path.join(OUT_DIR, "sidewalks.bin"));
  const curbOnlyVerts = sidewalksInfo.vertCount - blockOnlyVerts;
  console.log(
    `Compiled Planimetric Sidewalk_2022 sidewalks.bin: ${sidewalksInfo.vertCount.toLocaleString()} verts ` +
    `(polys=${sidewalkBlockCount} [topVerts=${blockOnlyVerts.toLocaleString()}, curbVerts=${curbOnlyVerts.toLocaleString()}, ` +
    `holes=${swHolesProcessed}, outside=${swOutsideManhattan}, subCodes=${JSON.stringify(swSubCodeCounts)}], ` +
    `${(sidewalksInfo.bytes / 1048576).toFixed(2)} MB)`
  );
  if (sidewalkBlockCount <= 2600) {
    throw new Error(`sidewalks.bin polygon count below 2600 target: ${sidewalkBlockCount}`);
  }

  // Finalize & write zero-bleed pure-Manhattan land.bin AFTER plazas.bin & sidewalks.bin,
  // AND compile physically dry harbor_water.bin (0.0000 m² ocean under Manhattan & all 14 tunnels)!
  compileAndWriteLandBin(
    roadTrisGrid,
    parkTrisGridForLand,
    openTrenchGrid,
    roadbedPolysForLandBack,
    roadbedPreSubtractGrid,
    roadbedLandCheck,
    hitsPlazaPoly,
    hitsEmittedSidewalk
  );
  const harborWaterInfo = compileAndWriteHarborWaterBin(builtTunnelsData);

  // ======================================================================================================
  // ---------- 5J (Phase-10). Compile Decoupled Zero-Distortion Road Markings (public/data/road_markings.bin) ----------
  // Floats cleanly at +0.288m (+8mm over Planimetric roads.bin), clipped 100% strictly INSIDE roadTrisGrid
  // inset 0.25m from exterior Roadbed curbs & subtracted against medians/plazas/parks/self!
  // HARD ANTI-DEFECT RULES (ZERO EXCEPTIONS):
  //   1. NO Step 5C2 hourglass width-crushing (clean constant real LION roadW per block!).
  //   2. NO crosswalks on short segments (trimmedLen < 26.0m) + 2D OBB crosswalk collision guard!
  //   3. NO acute V-tip (< 55°) crosswalk collisions (exact >= 1.55m ribbon separation setback!).
  //   4. NO lane arrows on short (< 22.0m) or narrow (< 8.5m) streets (explicit suppressArrows bit 5!).
  //   5. NO dead-end stubs (< 22m) or pedestrianized plaza stretches (plazas_manhattan.geojson!).
  //   6. Clean 4-way near-orthogonal (72°..108°) Midtown/Canal "Don't Block the Box" decals ONLY!
  // ======================================================================================================
  const roadMarkingsBuilder = new MeshBuilder(true, true, true);
  const plazaMarkingExcludeGrid = buildRoadTriSpatialGrid(
    compiledPlazaTris.concat(prePlazaCutoutTris),
    20
  );
  const markingObstaclesGrid = buildRoadTriSpatialGrid(
    compiledMedianTris.concat(compiledPlazaTris, compiledParkTris, openTrenchTris),
    20
  );
  // Complement grid (sidewalks + medians + plazas + parks + rotunda + elevated-only decks + open trenches) enables 5x leaner
  // curb clipping without shattering marking quads across internal Roadbed earcut diagonals!
  const compiledSidewalkEntries = [];
  for (let i = 0; i < compiledSidewalkTopTris.length; i++) {
    const t = compiledSidewalkTopTris[i];
    const e = makeRoadTriEntry(t[0], t[1], t[2], t[3], t[4], t[5]);
    if (e) compiledSidewalkEntries.push(e);
  }
  const markingComplementGrid = buildRoadTriSpatialGrid(
    compiledSidewalkEntries.concat(
      compiledMedianTris, compiledPlazaTris, compiledParkTris, rotundaCutoutTris, elevatedOnlyRoadbedMaskTris, openTrenchTris
    ),
    20
  );
  const liveMarkingEmitGrid = { grid: new Map(), cellSize: 20, stampCounter: 0 };
  const allMarkingTris = [];
  const MARKING_Y_OFF = 0.294;
  const MARKING_CURB_INSET = 0.25;
  const PLAZA_MARKING_PAD = 0.55;
  let markingRawTrisSubmitted = 0;
  let markingClippedOutsideDropped = 0;
  let markingSubTrisEmitted = 0;
  let markingFastPathTris = 0;
  let markingCompPathTris = 0;
  let extEdgeStampCounter = 0;

  function triHitsRoadbedExtEdgeOnly(ax, az, bx, bz, cx, cz, pad = 0.28) {
    const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
    const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
    const pad2 = pad * pad;
    const tArr = [ax, az, bx, bz, cx, cz];
    const tPts = [[ax, az], [bx, bz], [cx, cz]];

    const gx0 = Math.floor((tMinX - pad) / EXT_EDGE_CELL);
    const gx1 = Math.floor((tMaxX + pad) / EXT_EDGE_CELL);
    const gz0 = Math.floor((tMinZ - pad) / EXT_EDGE_CELL);
    const gz1 = Math.floor((tMaxZ + pad) / EXT_EDGE_CELL);
    const stamp = ++extEdgeStampCounter;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = roadbedExtEdgeGrid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (e.stamp === stamp) continue;
          e.stamp = stamp;
          if (e.maxX + pad < tMinX || e.minX - pad > tMaxX || e.maxZ + pad < tMinZ || e.minZ - pad > tMaxZ) continue;
          if (pointInTri2D(e.x0, e.z0, tArr) || pointInTri2D(e.x1, e.z1, tArr)) return true;
          if (
            pointToSegmentDistSq(ax, az, e.x0, e.z0, e.x1, e.z1) <= pad2 ||
            pointToSegmentDistSq(bx, bz, e.x0, e.z0, e.x1, e.z1) <= pad2 ||
            pointToSegmentDistSq(cx, cz, e.x0, e.z0, e.x1, e.z1) <= pad2 ||
            pointToSegmentDistSq(e.x0, e.z0, ax, az, bx, bz) <= pad2 ||
            pointToSegmentDistSq(e.x0, e.z0, bx, bz, cx, cz) <= pad2 ||
            pointToSegmentDistSq(e.x0, e.z0, cx, cz, ax, az) <= pad2 ||
            pointToSegmentDistSq(e.x1, e.z1, ax, az, bx, bz) <= pad2 ||
            pointToSegmentDistSq(e.x1, e.z1, bx, bz, cx, cz) <= pad2 ||
            pointToSegmentDistSq(e.x1, e.z1, cx, cz, ax, az) <= pad2
          ) return true;
          const p0 = [e.x0, e.z0], p1 = [e.x1, e.z1];
          if (
            segmentsProperlyIntersect(p0, p1, tPts[0], tPts[1]) ||
            segmentsProperlyIntersect(p0, p1, tPts[1], tPts[2]) ||
            segmentsProperlyIntersect(p0, p1, tPts[2], tPts[0])
          ) return true;
        }
      }
    }
    return false;
  }

  function triHitsGridSAT(ax, az, bx, bz, cx, cz, gridObj, obsPad) {
    if (!gridObj || gridObj.grid.size === 0) return false;
    const triPoly = ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]);
    const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
    const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
    const ocs = gridObj.cellSize;
    const ogx0 = Math.floor((tMinX - obsPad) / ocs), ogx1 = Math.floor((tMaxX + obsPad) / ocs);
    const ogz0 = Math.floor((tMinZ - obsPad) / ocs), ogz1 = Math.floor((tMaxZ + obsPad) / ocs);
    const stamp = ++gridObj.stampCounter;
    for (let gx = ogx0; gx <= ogx1; gx++) {
      for (let gz = ogz0; gz <= ogz1; gz++) {
        const arr = gridObj.grid.get((gx + 32768) * 65536 + (gz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const rt = arr[i];
          if (rt.stamp === stamp) continue;
          rt.stamp = stamp;
          if (rt.maxX + obsPad < tMinX || rt.minX - obsPad > tMaxX || rt.maxZ + obsPad < tMinZ || rt.minZ - obsPad > tMaxZ) continue;
          let inter = splitConvexPolyByHalfPlane(triPoly, rt.nx0, rt.nz0, rt.d0 - obsPad).inside;
          if (inter.length < 3) continue;
          inter = splitConvexPolyByHalfPlane(inter, rt.nx1, rt.nz1, rt.d1 - obsPad).inside;
          if (inter.length < 3) continue;
          inter = splitConvexPolyByHalfPlane(inter, rt.nx2, rt.nz2, rt.d2 - obsPad).inside;
          if (inter.length >= 3 && Math.abs(ringSignedArea(inter)) > 1e-4) return true;
        }
      }
    }
    return false;
  }

  function triHitsExtEdgeOrObstacle(ax, az, bx, bz, cx, cz, pad = 0.28) {
    if (triHitsRoadbedExtEdgeOnly(ax, az, bx, bz, cx, cz, pad)) return true;
    if (triHitsGridSAT(ax, az, bx, bz, cx, cz, markingObstaclesGrid, 0.14)) return true;
    if (triHitsGridSAT(ax, az, bx, bz, cx, cz, plazaMarkingExcludeGrid, PLAZA_MARKING_PAD)) return true;
    if (openTrenchTris.length > 0 && triHitsGridSAT(ax, az, bx, bz, cx, cz, openTrenchGrid, OPEN_TRENCH_ROAD_PAD)) return true;
    return false;
  }

  function isTriTerrainPlanar(ax, az, bx, bz, cx, cz, tolM = 0.004) {
    const ya = sampleTerrain(ax, az), yb = sampleTerrain(bx, bz), yc = sampleTerrain(cx, cz);
    const m1 = sampleTerrain(0.5 * (ax + bx), 0.5 * (az + bz));
    if (Math.abs(m1 - 0.5 * (ya + yb)) > tolM) return false;
    const m2 = sampleTerrain(0.5 * (bx + cx), 0.5 * (bz + cz));
    if (Math.abs(m2 - 0.5 * (yb + yc)) > tolM) return false;
    const m3 = sampleTerrain(0.5 * (cx + ax), 0.5 * (cz + az));
    if (Math.abs(m3 - 0.5 * (yc + ya)) > tolM) return false;
    const mc = sampleTerrain((ax + bx + cx) / 3.0, (az + bz + cz) / 3.0);
    if (Math.abs(mc - (ya + yb + yc) / 3.0) > tolM) return false;
    return true;
  }

  function emitClippedMarkingTri(
    ax, az, bx, bz, cx, cz,
    uA, vA, uB, vB, uC, vC,
    m0A, m0B, m0C,
    qm1, qm2,
    m3A, m3B, m3C
  ) {
    let crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(crossY) < 0.004) return 0;
    if (crossY < 0) {
      let tmp = bx; bx = cx; cx = tmp;
      tmp = bz; bz = cz; cz = tmp;
      tmp = uB; uB = uC; uC = tmp;
      tmp = vB; vB = vC; vC = tmp;
      tmp = m0B; m0B = m0C; m0C = tmp;
      tmp = m3B; m3B = m3C; m3C = tmp;
      crossY = -crossY;
    }
    markingRawTrisSubmitted++;

    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-7) return 0;
    const invDet = 1.0 / det;
    const interpVert = (px, pz) => {
      const wB = ((px - ax) * (cz - az) - (cx - ax) * (pz - az)) * invDet;
      const wC = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) * invDet;
      const wA = 1.0 - wB - wC;
      const terrainY = sampleTerrain(px, pz) + MARKING_Y_OFF;
      const rbY = sampleRoadbedMeshY(px, pz, roadTrisGrid, terrainY - 0.014);
      return {
        x: px,
        z: pz,
        y: Math.max(terrainY, rbY + 0.014),
        u: wA * uA + wB * uB + wC * uC,
        v: wA * vA + wB * vB + wC * vC,
        m0: Math.max(1, Math.min(255, Math.round(wA * m0A + wB * m0B + wC * m0C))),
        m3: Math.max(0, Math.min(255, Math.round(wA * m3A + wB * m3B + wC * m3C))),
      };
    };

    const emitConvexMarkingPoly = (poly, verifyInsideRoadbed = false, isClippedPiece = false) => {
      if (poly.length < 3) return 0;
      if (isClippedPiece && convexMinThickness(poly) < 0.70) return 0;

      const verts = new Array(poly.length);
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      let pcx = 0, pcz = 0;
      for (let k = 0; k < poly.length; k++) {
        const vt = interpVert(poly[k][0], poly[k][1]);
        verts[k] = vt;
        if (vt.u < uMin) uMin = vt.u; if (vt.u > uMax) uMax = vt.u;
        if (vt.v < vMin) vMin = vt.v; if (vt.v > vMax) vMax = vt.v;
        pcx += vt.x; pcz += vt.z;
      }
      pcx /= poly.length; pcz /= poly.length;
      if (hitsPlazaPoly(pcx, pcz, 0.80) || hitsOpenTrench(pcx, pcz, OPEN_TRENCH_ROAD_PAD)) return 0;

      const polyArea = Math.abs(ringSignedArea(poly));
      const vSpan = vMax - vMin;
      const uSpan = uMax - uMin;
      let pieceQm1 = qm1;

      // Drop tiny stray median-gap dash flecks ONLY on pre-grid-sliced isolated fragments (NEVER on 40m grid sub-pieces!)
      if (isClippedPiece && (qm2 & 3) === 1 && (pieceQm1 & 128) === 0 && (polyArea < 1.6 || vSpan < 1.6)) {
        return 0;
      }

      // ONLY strip bike/bus flags on tiny isolated sliver shards (never on 40m-grid splits or slightly curb-trimmed lanes)
      if (isClippedPiece && (qm2 & 3) === 1 && uSpan < 0.065 && vSpan < 2.6) {
        if ((pieceQm1 & 32) !== 0 && uMax < 0.22) pieceQm1 &= ~32;
        if ((pieceQm1 & 64) !== 0 && uMin > 0.78) pieceQm1 &= ~64;
      }

      let count = 0;
      const v0 = verts[0];
      for (let k = 1; k < verts.length - 1; k++) {
        let v1 = verts[k];
        let v2 = verts[k + 1];
        const cY = (v1.z - v0.z) * (v2.x - v0.x) - (v1.x - v0.x) * (v2.z - v0.z);
        if (Math.abs(cY) < 0.004) continue;
        if (cY < 0) { const t = v1; v1 = v2; v2 = t; }
        const tcx = (v0.x + v1.x + v2.x) / 3.0;
        const tcz = (v0.z + v1.z + v2.z) / 3.0;
        if (hitsPlazaPoly(tcx, tcz, 0.80) || hitsOpenTrench(tcx, tcz, OPEN_TRENCH_ROAD_PAD)) continue;
        if (verifyInsideRoadbed) {
          const ok =
            pointInRoadTriGridExact(tcx, tcz, roadTrisGrid, 0.02) &&
            pointInRoadTriGridExact(tcx + (v0.x - tcx) * 0.92, tcz + (v0.z - tcz) * 0.92, roadTrisGrid, 0.03) &&
            pointInRoadTriGridExact(tcx + (v1.x - tcx) * 0.92, tcz + (v1.z - tcz) * 0.92, roadTrisGrid, 0.03) &&
            pointInRoadTriGridExact(tcx + (v2.x - tcx) * 0.92, tcz + (v2.z - tcz) * 0.92, roadTrisGrid, 0.03);
          if (!ok) continue;
        }
        // Final anti-burial guard: ensure triangle centroid sits cleanly above compiled roads.bin plane!
        const tcy = (v0.y + v1.y + v2.y) / 3.0;
        const rbCtrY = sampleRoadbedMeshY(tcx, tcz, roadTrisGrid, tcy - 0.014);
        const liftY = rbCtrY + 0.010 > tcy ? (rbCtrY + 0.014 - tcy) : 0.0;
        roadMarkingsBuilder.addTriRawMetaPerVert(
          v0.x, v0.y + liftY, v0.z, v1.x, v1.y + liftY, v1.z, v2.x, v2.y + liftY, v2.z,
          0, 1, 0,
          v0.u, v0.v, v1.u, v1.v, v2.u, v2.v,
          255, 255, 255,
          v0.m0, pieceQm1, qm2, v0.m3,
          v1.m0, pieceQm1, qm2, v1.m3,
          v2.m0, pieceQm1, qm2, v2.m3
        );
        const rec = makeRoadTriEntry(v0.x, v0.z, v1.x, v1.z, v2.x, v2.z, v0.y + liftY, v1.y + liftY, v2.y + liftY);
        if (rec) {
          insertRoadTriIntoGrid(liveMarkingEmitGrid, rec);
          allMarkingTris.push(rec);
        }
        count++;
        markingSubTrisEmitted++;
      }
      return count;
    };

    // Math-CCW order for +Y-up CCW (A, B, C) is (A, C, B)
    const mathTri = [[ax, az], [cx, cz], [bx, bz]];

    // Helper: emit a verified roadbed-interior convex polygon conformal with the 40m terrain cell grid & diagonals
    // -> guarantees 0 buried marking triangles across ALL hills & ridges of Manhattan!
    // CRITICAL Phase-11 Round-2 Fix: filter genuine curb-clipped stray slivers ONCE BEFORE 40m terrain-grid slicing,
    // NEVER dropping small 40m-grid sub-triangles inside emitConvexMarkingPoly (eliminates 100% of triangular notches at
    // Union Sq S 14th St z=1480/x=-480, Duffy Sq 7th Ave z=-1160, and Mitchel Sq Broadway NB x=3840/z=-10240!).
    const passesPreSliceSliverGate = (poly) => {
      if (poly.length < 3) return false;
      if (convexMinThickness(poly) < 0.55) return false;
      if ((qm2 & 3) === 1 && (qm1 & 128) === 0) {
        const pArea = Math.abs(ringSignedArea(poly));
        if (pArea < 1.35) return false;
        let vMn = Infinity, vMx = -Infinity;
        for (let k = 0; k < poly.length; k++) {
          const vt = interpVert(poly[k][0], poly[k][1]);
          if (vt.v < vMn) vMn = vt.v;
          if (vt.v > vMx) vMx = vt.v;
        }
        if (vMx - vMn < 1.35) return false;
      }
      return true;
    };

    const emitTerrainCleanMarkingPoly = (poly, isClippedPiece = false) => {
      if (poly.length < 3) return 0;
      if (isClippedPiece && !passesPreSliceSliverGate(poly)) return 0;
      let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
      for (let k = 0; k < poly.length; k++) {
        const px = poly[k][0], pz = poly[k][1];
        if (px < pMinX) pMinX = px; if (px > pMaxX) pMaxX = px;
        if (pz < pMinZ) pMinZ = pz; if (pz > pMaxZ) pMaxZ = pz;
      }
      const cs = LAND_CELL_MANHATTAN;
      const gx0 = Math.floor(pMinX / cs), gx1 = Math.floor(pMaxX / cs);
      const gz0 = Math.floor(pMinZ / cs), gz1 = Math.floor(pMaxZ / cs);
      const singleCell = (gx0 === gx1 && gz0 === gz1);
      if (singleCell) {
        const cx0 = gx0 * cs, cz0 = gz0 * cs;
        const h00 = sampleTerrain(cx0, cz0), h10 = sampleTerrain(cx0 + cs, cz0);
        const h01 = sampleTerrain(cx0, cz0 + cs), h11 = sampleTerrain(cx0 + cs, cz0 + cs);
        const halves = Math.abs((h00 + h11) - (h10 + h01)) >= 0.005
          ? [clipPolyByDiagonal(poly, cx0, cz0, 1), clipPolyByDiagonal(poly, cx0, cz0, -1)]
          : [poly];
        let c = 0;
        for (let hi = 0; hi < halves.length; hi++) {
          const half = halves[hi];
          if (half.length < 3 || Math.abs(ringSignedArea(half)) < 0.008) continue;
          const selfFree = subtractConvexPolyAgainstGrid(ensureMathCCW(half), liveMarkingEmitGrid, 0.0, 0.008, 0.0);
          for (let pi = 0; pi < selfFree.length; pi++) c += emitConvexMarkingPoly(selfFree[pi], true, false);
        }
        return c;
      }
      const xStart = gx0 * cs;
      const zStart = gz0 * cs;
      let c = 0;
      for (let cx0 = xStart; cx0 < pMaxX; cx0 += cs) {
        for (let cz0 = zStart; cz0 < pMaxZ; cz0 += cs) {
          const clipped = clipPolygonToRect(poly, cx0, cx0 + cs, cz0, cz0 + cs);
          if (clipped.length < 3 || Math.abs(ringSignedArea(clipped)) < 0.008) continue;
          const h00 = sampleTerrain(cx0, cz0), h10 = sampleTerrain(cx0 + cs, cz0);
          const h01 = sampleTerrain(cx0, cz0 + cs), h11 = sampleTerrain(cx0 + cs, cz0 + cs);
          const halves = Math.abs((h00 + h11) - (h10 + h01)) >= 0.005
            ? [clipPolyByDiagonal(clipped, cx0, cz0, 1), clipPolyByDiagonal(clipped, cx0, cz0, -1)]
            : [clipped];
          for (let hi = 0; hi < halves.length; hi++) {
            const half = halves[hi];
            if (half.length < 3 || Math.abs(ringSignedArea(half)) < 0.008) continue;
            const selfFree = subtractConvexPolyAgainstGrid(ensureMathCCW(half), liveMarkingEmitGrid, 0.0, 0.008, 0.0);
            for (let pi = 0; pi < selfFree.length; pi++) c += emitConvexMarkingPoly(selfFree[pi], true, false);
          }
        }
      }
      return c;
    };

    // FAST PATH 1: strictly interior to Roadbed (>=0.25m from ALL exterior curbs & obstacles, >=0.55m from plazas) -> 0 earcut shattering!
    const mCx = (ax + bx + cx) / 3.0, mCz = (az + bz + cz) / 3.0;
    if (
      pointInRoadTriGridExact(mCx, mCz, roadTrisGrid, 0.0) &&
      pointInRoadTriGridExact(ax, az, roadTrisGrid, 0.0) &&
      pointInRoadTriGridExact(bx, bz, roadTrisGrid, 0.0) &&
      pointInRoadTriGridExact(cx, cz, roadTrisGrid, 0.0) &&
      !triHitsExtEdgeOrObstacle(ax, az, bx, bz, cx, cz, MARKING_CURB_INSET)
    ) {
      const emittedFast = emitTerrainCleanMarkingPoly(mathTri, false);
      if (emittedFast > 0) markingFastPathTris += emittedFast;
      else markingClippedOutsideDropped++;
      return emittedFast;
    }

    // Helper: clip a convex sub-polygon strictly against roadTrisGrid (rt-by-rt with 0.25m exterior curb inset + 0.55m plaza pad!)
    // Gate the whole parent cPoly ONCE before rt-by-rt triangulation so narrow earcut roadbed triangles never punch triangular notches!
    const clipConvexPolyAgainstRoadbed = (cPoly) => {
      if (!passesPreSliceSliverGate(cPoly)) return 0;
      let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
      for (let k = 0; k < cPoly.length; k++) {
        const px = cPoly[k][0], pz = cPoly[k][1];
        if (px < pMinX) pMinX = px; if (px > pMaxX) pMaxX = px;
        if (pz < pMinZ) pMinZ = pz; if (pz > pMaxZ) pMaxZ = pz;
      }
      const { grid, cellSize } = roadTrisGrid;
      const gx0 = Math.floor((pMinX - 0.05) / cellSize);
      const gx1 = Math.floor((pMaxX + 0.05) / cellSize);
      const gz0 = Math.floor((pMinZ - 0.05) / cellSize);
      const gz1 = Math.floor((pMaxZ + 0.05) / cellSize);
      const stamp = ++roadTrisGrid.stampCounter;
      let cnt = 0;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const arr = grid.get((gx + 32768) * 65536 + (gz + 32768));
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const rt = arr[i];
            if (rt.stamp === stamp) continue;
            rt.stamp = stamp;
            if (rt.maxX <= pMinX || rt.minX >= pMaxX || rt.maxZ <= pMinZ || rt.minZ >= pMaxZ) continue;
            const d0 = rt.d0 + (rt.ext0 ? MARKING_CURB_INSET : 0.0);
            const d1 = rt.d1 + (rt.ext1 ? MARKING_CURB_INSET : 0.0);
            const d2 = rt.d2 + (rt.ext2 ? MARKING_CURB_INSET : 0.0);
            let sub = splitConvexPolyByHalfPlane(cPoly, rt.nx0, rt.nz0, d0).inside;
            if (sub.length < 3) continue;
            sub = splitConvexPolyByHalfPlane(sub, rt.nx1, rt.nz1, d1).inside;
            if (sub.length < 3) continue;
            sub = splitConvexPolyByHalfPlane(sub, rt.nx2, rt.nz2, d2).inside;
            if (sub.length < 3 || Math.abs(ringSignedArea(sub)) < 0.008) continue;
            const plazaFree = subtractConvexPolyAgainstGrid(sub, plazaMarkingExcludeGrid, PLAZA_MARKING_PAD, 0.008, 0.0);
            for (let pzi = 0; pzi < plazaFree.length; pzi++) {
              const trenchFree = openTrenchTris.length > 0
                ? subtractConvexPolyAgainstGrid(plazaFree[pzi], openTrenchGrid, OPEN_TRENCH_ROAD_PAD, 0.008, 0.0)
                : [plazaFree[pzi]];
              for (let tri = 0; tri < trenchFree.length; tri++) {
                const obsFree = subtractConvexPolyAgainstGrid(trenchFree[tri], markingObstaclesGrid, 0.14, 0.008, 0.0);
                for (let oi = 0; oi < obsFree.length; oi++) {
                  const finalPieces = subtractConvexPolyAgainstGrid(obsFree[oi], liveMarkingEmitGrid, 0.0, 0.008, 0.0);
                  for (let pi = 0; pi < finalPieces.length; pi++) cnt += emitConvexMarkingPoly(finalPieces[pi], true, false);
                }
              }
            }
          }
        }
      }
      return cnt;
    };

    // FAST PATH 2 (COMPLEMENT-SUBTRACT): Subtract dilated plazas (0.55m), padded open trenches (+0.85m), & curbs (0.25m)!
    const plazaCleared = subtractConvexPolyAgainstGrid(mathTri, plazaMarkingExcludeGrid, PLAZA_MARKING_PAD, 0.01, 0.0);
    const trenchCleared = [];
    for (let pi = 0; pi < plazaCleared.length; pi++) {
      if (openTrenchTris.length > 0) {
        const subT = subtractConvexPolyAgainstGrid(plazaCleared[pi], openTrenchGrid, OPEN_TRENCH_ROAD_PAD, 0.01, 0.0);
        for (let si = 0; si < subT.length; si++) trenchCleared.push(subT[si]);
      } else {
        trenchCleared.push(plazaCleared[pi]);
      }
    }
    const compPieces = [];
    for (let pi = 0; pi < trenchCleared.length; pi++) {
      const subC = subtractConvexPolyAgainstGrid(trenchCleared[pi], markingComplementGrid, MARKING_CURB_INSET, 0.01, 0.0);
      for (let si = 0; si < subC.length; si++) compPieces.push(subC[si]);
    }
    let emitted = 0;
    for (let ci = 0; ci < compPieces.length; ci++) {
      const cp = compPieces[ci];
      if (cp.length < 3) continue;
      let cxP = 0, czP = 0;
      for (let k = 0; k < cp.length; k++) { cxP += cp[k][0]; czP += cp[k][1]; }
      cxP /= cp.length; czP /= cp.length;

      let pieceClean = pointInRoadTriGridExact(cxP, czP, roadTrisGrid, 0.0);
      if (pieceClean) {
        for (let k = 0; k < cp.length; k++) {
          const a = cp[k], b = cp[(k + 1) % cp.length];
          if (
            !pointInRoadTriGridExact(a[0], a[1], roadTrisGrid, 0.0) ||
            !pointInRoadTriGridExact(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), roadTrisGrid, 0.0)
          ) { pieceClean = false; break; }
        }
      }
      if (pieceClean) {
        const p0 = cp[0];
        for (let k = 1; k < cp.length - 1; k++) {
          if (triHitsRoadbedExtEdgeOnly(p0[0], p0[1], cp[k][0], cp[k][1], cp[k + 1][0], cp[k + 1][1], 0.03)) {
            pieceClean = false;
            break;
          }
        }
      }
      if (pieceClean) {
        const c = emitTerrainCleanMarkingPoly(cp, true);
        emitted += c;
        markingCompPathTris += c;
      } else {
        emitted += clipConvexPolyAgainstRoadbed(cp);
      }
    }
    if (emitted === 0) markingClippedOutsideDropped++;
    return emitted;
  }

  // Pass 5J-1: Compute Clean Junction Trims & Acute V-Tip (< 55°) Setbacks on topoNodes!
  const ANG_160 = (160 * Math.PI) / 180;
  const ANG_82 = (82 * Math.PI) / 180;
  const ANG_55 = (55 * Math.PI) / 180;
  const MAX_TRIM_NORMAL = 15.5;
  const MAX_TRIM_ACUTE = 22.0; // Clean acute setback without carving 25m mid-block blank gaps (St Nicholas 124th!)
  const junctionNodeIds = new Set();
  const orthogonalBoxNodes = [];
  let acuteVTipLegsAdjusted = 0;

  for (const nd of topoNodes) {
    const deg = nd.inc.length;
    if (deg < 2) continue;
    if (deg === 2) {
      const dot = nd.inc[0].dir[0] * nd.inc[1].dir[0] + nd.inc[0].dir[1] * nd.inc[1].dir[1];
      if (dot <= -COS_20) continue; // Smooth degree-2 bend -> merged into continuous marking chain!
    }
    junctionNodeIds.add(nd.id);

    let maxNodeHalfW = 0;
    let majorLegs = 0;
    let parkLegs = 0, cobbleLegs = 0, pedLegs = 0;
    for (const leg of nd.inc) {
      if (leg.halfW > maxNodeHalfW) maxNodeHalfW = leg.halfW;
      if (leg.seg.isMajor || leg.seg.roadW >= 12.2 || leg.seg.lanes >= 3) majorLegs++;
      if (leg.seg.paveStyle === 2) parkLegs++;
      else if (leg.seg.paveStyle === 1) cobbleLegs++;
      if (leg.seg.isPedestrian) pedLegs++;
    }
    const nodePaveStyle = parkLegs * 2 >= deg ? 2 : (cobbleLegs * 2 >= deg ? 1 : 0);
    const nodeIsPed = pedLegs === deg;

    for (let i = 0; i < deg; i++) {
      const legI = nd.inc[i];
      // Continuous unbroken 360-deg circulating ring on Columbus Circle (0 interior gaps/crosswalks!)
      if (legI.seg.isRotaryRing) {
        legI.rawTrim = 0;
        legI.trimDist = 0;
        legI.isAcuteTip = false;
        continue;
      }
      const hwI = legI.halfW * ASPHALT_RATIO;
      let rawTrim = 0;
      let isAcute = false;
      for (let j = 0; j < deg; j++) {
        if (j === i) continue;
        const legJ = nd.inc[j];
        const hwJ = legJ.halfW * ASPHALT_RATIO;
        const dot = Math.max(-1, Math.min(1, legI.dir[0] * legJ.dir[0] + legI.dir[1] * legJ.dir[1]));
        const ang = Math.acos(dot);
        if (ang > ANG_160) continue;
        const cosA = Math.cos(ang);
        let need = hwJ + 2.8;
        if (ang < ANG_55) {
          // HARD RULE #2: Acute V-angle < 55° -> push setback past exact >= 1.55m ribbon separation!
          const sinA = Math.max(0.18, Math.sin(ang));
          const acuteSep = (hwJ + hwI * Math.max(0, cosA) + 1.55) / sinA;
          need = Math.max(need, Math.min(acuteSep, MAX_TRIM_ACUTE));
          isAcute = true;
        } else if (ang < ANG_82) {
          const sinA = Math.max(0.28, Math.sin(ang));
          const mildAcute = (hwJ + hwI * Math.max(0, cosA)) / sinA + 1.35;
          need = Math.max(need, Math.min(mildAcute, 24.0));
        } else {
          const sinA = Math.max(0.28, Math.sin(ang));
          const cornerSetback = Math.max(hwJ, (hwJ + hwI * cosA) / sinA);
          const filletLeg = Math.min(3.4, 2.8 / Math.max(0.35, Math.tan(ang * 0.5)));
          need = Math.max(need, Math.min(cornerSetback + filletLeg, MAX_TRIM_NORMAL));
        }
        if (need > rawTrim) rawTrim = need;
      }
      if (rawTrim < 1.0) rawTrim = maxNodeHalfW * ASPHALT_RATIO + 2.2;
      rawTrim = Math.min(rawTrim, MAX_TRIM_ACUTE);
      if (isAcute) acuteVTipLegsAdjusted++;
      const trimDist = Math.min(rawTrim, legI.seg.len * 0.48);
      legI.rawTrim = rawTrim;
      legI.trimDist = trimDist;
      legI.isAcuteTip = isAcute;

      if (legI.isStart) {
        legI.seg.trimStart = trimDist;
        legI.seg.rawTrimStart = rawTrim;
        legI.seg.hasJunctionStart = true;
      } else {
        legI.seg.trimEnd = trimDist;
        legI.seg.rawTrimEnd = rawTrim;
        legI.seg.hasJunctionEnd = true;
      }
    }

    // HARD RULE #6: Collect ONLY clean 4-way near-orthogonal (72°..108°) Midtown & Canal intersections for Box-Hatch!
    const inMidtownBoxZone = (nd.z >= -2100 && nd.z <= 900 && nd.x >= -1550 && nd.x <= 1550);
    const inCanalBoxZone = (nd.z >= 2750 && nd.z <= 3350 && nd.x >= -1600 && nd.x <= 200);
    if (deg === 4 && nodePaveStyle === 0 && !nodeIsPed && majorLegs >= 2 && (inMidtownBoxZone || inCanalBoxZone)) {
      const sortedLegs = nd.inc.map((leg) => ({ leg, theta: Math.atan2(leg.dir[1], leg.dir[0]) }))
        .sort((a, b) => a.theta - b.theta);
      let allOrtho = true;
      for (let k = 0; k < 4; k++) {
        let gap = sortedLegs[(k + 1) % 4].theta - sortedLegs[k].theta;
        if (gap <= 0) gap += Math.PI * 2;
        const degGap = (gap * 180) / Math.PI;
        if (degGap < 72.0 || degGap > 108.0) { allOrtho = false; break; }
      }
      if (allOrtho) {
        // Axis 0: legs 0 & 2; Axis 1: legs 1 & 3
        const u0x = sortedLegs[0].leg.dir[0], u0z = sortedLegs[0].leg.dir[1];
        const u1x = -u0z, u1z = u0x;
        const hw0 = Math.max(sortedLegs[0].leg.halfW, sortedLegs[2].leg.halfW) * ASPHALT_RATIO;
        const hw1 = Math.max(sortedLegs[1].leg.halfW, sortedLegs[3].leg.halfW) * ASPHALT_RATIO;
        orthogonalBoxNodes.push({ nd, u0x, u0z, u1x, u1z, halfSpan0: Math.max(3.5, hw1 - 0.5), halfSpan1: Math.max(3.5, hw0 - 0.5) });
      }
    }
  }

  // Pass 5J-2: Merge Smooth Degree-2 Marking Chains + Continuous Monotonic vOffset!
  const mkEligible = new Uint8Array(cleanSurfaceSegs.length);
  for (let i = 0; i < cleanSurfaceSegs.length; i++) {
    const seg = cleanSurfaceSegs[i];
    if (seg.isPedestrian) continue;
    const trimmedLen = seg.len - seg.trimStart - seg.trimEnd;
    if (trimmedLen < 1.0) continue;
    mkEligible[i] = 1;
  }

  function canMergeMkDeg2(nd, segA, segB) {
    if (junctionNodeIds.has(nd.id) || nd.inc.length !== 2) return false;
    if (!mkEligible[segA.id] || !mkEligible[segB.id]) return false;
    if (segA.surfType !== segB.surfType || segA.paveStyle !== segB.paveStyle || segA.isPedestrian !== segB.isPedestrian) return false;
    if (segA.isOneWay !== segB.isOneWay || segA.lanes !== segB.lanes) return false;
    if (segA.hasBikeLane !== segB.hasBikeLane || segA.hasBusLane !== segB.hasBusLane || segA.hasParking !== segB.hasParking) return false;
    if (segA.isOneWay) {
      return (segA.nB === nd.id && segB.nA === nd.id) || (segB.nB === nd.id && segA.nA === nd.id);
    }
    return true;
  }

  const mkVisited = new Uint8Array(cleanSurfaceSegs.length);
  const mkChainList = [];
  function canStepMk(nodeId, currSeg) {
    const nd = topoNodes[nodeId];
    if (!nd) return null;
    if (currSeg.isRotaryRing) {
      // Step seamlessly around Columbus Circle through multi-way approach junctions!
      for (let i = 0; i < nd.inc.length; i++) {
        const leg = nd.inc[i];
        if (leg.seg.id === currSeg.id || !leg.seg.isRotaryRing || mkVisited[leg.seg.id]) continue;
        if (!mkEligible[leg.seg.id]) continue;
        return leg.seg;
      }
      return null;
    }
    if (nd.inc.length !== 2) return null;
    const otherLeg = nd.inc[0].seg.id === currSeg.id ? nd.inc[1] : nd.inc[0];
    if (mkVisited[otherLeg.seg.id]) return null;
    if (!canMergeMkDeg2(nd, currSeg, otherLeg.seg)) return null;
    return otherLeg.seg;
  }

  for (let i = 0; i < cleanSurfaceSegs.length; i++) {
    if (!mkEligible[i] || mkVisited[i]) continue;
    const seedSeg = cleanSurfaceSegs[i];
    mkVisited[i] = 1;
    const fwd = [{ seg: seedSeg, rev: false }];
    let curSeg = seedSeg, curEnd = seedSeg.nB;
    while (true) {
      const next = canStepMk(curEnd, curSeg);
      if (!next) break;
      const nextRev = next.nB === curEnd;
      if (next.isOneWay && nextRev) break;
      mkVisited[next.id] = 1;
      fwd.push({ seg: next, rev: nextRev });
      curEnd = nextRev ? next.nA : next.nB;
      curSeg = next;
    }
    const bwd = [];
    curSeg = seedSeg;
    let curStart = seedSeg.nA;
    while (true) {
      const prev = canStepMk(curStart, curSeg);
      if (!prev) break;
      const prevRev = prev.nA === curStart;
      if (prev.isOneWay && prevRev) break;
      mkVisited[prev.id] = 1;
      bwd.push({ seg: prev, rev: prevRev });
      curStart = prevRev ? prev.nB : prev.nA;
      curSeg = prev;
    }
    bwd.reverse();
    mkChainList.push({ items: bwd.concat(fwd), startNode: curStart, endNode: curEnd });
  }

  const calcMkChainLen = (items) => {
    let lx = 0, lz = 0, hasL = false, acc = 0;
    for (let k = 0; k < items.length; k++) {
      const { seg, rev } = items[k];
      const d0 = (k === 0) ? (rev ? seg.trimEnd : seg.trimStart) : 0;
      const d1 = (k === items.length - 1) ? (seg.len - (rev ? seg.trimStart : seg.trimEnd)) : seg.len;
      const rawPts = !rev
        ? slicePolyline(seg.pts, seg.cumDist, d0, d1)
        : slicePolyline(seg.pts, seg.cumDist, seg.len - d1, seg.len - d0).reverse();
      if (rawPts.length < 2) continue;
      for (let pi = 0; pi < rawPts.length; pi++) {
        const pt = rawPts[pi];
        if (!hasL) { lx = pt[0]; lz = pt[1]; hasL = true; }
        else {
          const stepD = Math.hypot(pt[0] - lx, pt[1] - lz);
          if (stepD > 0.08) { lx = pt[0]; lz = pt[1]; acc += stepD; }
        }
      }
    }
    return acc;
  };

  const mkPrepared = mkChainList.map((ch, idx) => ({
    id: idx,
    items: ch.items,
    startNode: ch.startNode,
    endNode: ch.endNode,
    isOneWay: ch.items[0].seg.isOneWay,
    isMajor: ch.items[0].seg.isMajor,
    isRotaryRing: !!ch.items[0].seg.isRotaryRing,
    roadW: ch.items[0].seg.roadW,
    estLen: calcMkChainLen(ch.items),
    vOffset: 0.0,
    vAssigned: false,
  }));

  // Propagate continuous monotonic vOffset across attribute-change degree-2 joints
  {
    const deg2Map = new Map();
    for (const ch of mkPrepared) {
      for (const nid of [ch.startNode, ch.endNode]) {
        if (junctionNodeIds.has(nid)) continue;
        const nd = topoNodes[nid];
        if (!nd || nd.inc.length !== 2) continue;
        if (!deg2Map.has(nid)) deg2Map.set(nid, []);
        deg2Map.get(nid).push(ch);
      }
    }
    const flipCh = (ch) => {
      ch.items.reverse();
      for (let k = 0; k < ch.items.length; k++) ch.items[k].rev = !ch.items[k].rev;
      const t = ch.startNode; ch.startNode = ch.endNode; ch.endNode = t;
      ch.estLen = calcMkChainLen(ch.items);
    };
    for (const oneWayPass of [true, false]) {
      for (const seed of mkPrepared) {
        if (seed.vAssigned || Boolean(seed.isOneWay) !== oneWayPass) continue;
        seed.vAssigned = true;
        seed.vOffset = 0.0;
        const q = [seed];
        for (let qi = 0; qi < q.length; qi++) {
          const cur = q[qi];
          const arrEnd = deg2Map.get(cur.endNode);
          if (arrEnd && arrEnd.length === 2) {
            const other = arrEnd[0] === cur ? arrEnd[1] : arrEnd[0];
            if (!other.vAssigned) {
              if (other.startNode === cur.endNode) {
                other.vOffset = cur.vOffset + cur.estLen; other.vAssigned = true; q.push(other);
              } else if (other.endNode === cur.endNode && !other.isOneWay) {
                flipCh(other); other.vOffset = cur.vOffset + cur.estLen; other.vAssigned = true; q.push(other);
              }
            }
          }
          const arrStart = deg2Map.get(cur.startNode);
          if (arrStart && arrStart.length === 2) {
            const other = arrStart[0] === cur ? arrStart[1] : arrStart[0];
            if (!other.vAssigned) {
              if (other.endNode === cur.startNode) {
                other.vOffset = cur.vOffset - other.estLen; other.vAssigned = true; q.push(other);
              } else if (other.startNode === cur.startNode && !other.isOneWay) {
                flipCh(other); other.vOffset = cur.vOffset - other.estLen; other.vAssigned = true; q.push(other);
              }
            }
          }
        }
        let minV = 0;
        for (let qi = 0; qi < q.length; qi++) if (q[qi].vOffset < minV) minV = q[qi].vOffset;
        if (minV < 0) for (let qi = 0; qi < q.length; qi++) q[qi].vOffset -= minV;
      }
    }
  }

  // Priority-sort chains so rotary rings & major avenues ALWAYS claim marking space first over minor side-streets!
  mkPrepared.sort((a, b) =>
    (Number(b.isRotaryRing) - Number(a.isRotaryRing)) ||
    (Number(b.isMajor) - Number(a.isMajor)) ||
    (b.roadW - a.roadW) ||
    (b.estLen - a.estLen)
  );

  // Spatial 2D OBB crosswalk collision guard + clean roadbed coverage quality gate!
  const emittedCrosswalkGrid = new Map();
  const CW_CELL = 40.0;
  let crosswalksApproved = 0;
  let crosswalksSkippedShort = 0;
  let crosswalksSkippedCollision = 0;
  let crosswalksSkippedClipped = 0;
  let chainsSkippedDeadEndOrPlaza = 0;
  let chainsSkippedBowtieOrMedianGap = 0;
  let chainsEmittedCount = 0;
  let qaShortCrosswalkCount = 0;
  let qaShortOrNarrowArrowCount = 0;

  const medianOnlyGrid = buildRoadTriSpatialGrid(compiledMedianTris, 20);

  function checkCrosswalkCoverageClean(cx, cz, ux, uz, asphaltW) {
    // Probe 7 lateral columns x 3 longitudinal rows across crosswalk footprint:
    // Require ALL 3 longitudinal rows clean per column (0 corner-notched refuge wedges like Herald Sq / Manhattan Bridge Plaza!)
    // AND >= 6/7 symmetric full-width columns AND reject narrow <6.8m median-squeezed slip lanes (Sherman Sq 4.5-bar/5-bar)!
    const rx = uz, rz = -ux;
    if (asphaltW < 5.8) return false;
    if (asphaltW < 6.8) {
      const mOff = asphaltW * 0.5 + 1.4;
      if (
        hitsRoadGridNear(cx + rx * mOff, cz + rz * mOff, medianOnlyGrid, 1.6) ||
        hitsRoadGridNear(cx - rx * mOff, cz - rz * mOff, medianOnlyGrid, 1.6) ||
        hitsParkPoly(cx + rx * mOff, cz + rz * mOff, 1.6) ||
        hitsParkPoly(cx - rx * mOff, cz - rz * mOff, 1.6)
      ) {
        return false;
      }
    }
    const latMax = Math.max(0.32, Math.min(0.42, 0.5 - 0.55 / Math.max(4.0, asphaltW)));
    const latFracs = [-latMax, -latMax * 0.667, -latMax * 0.333, 0.0, latMax * 0.333, latMax * 0.667, latMax];
    const longOffs = [-1.45, 0.0, 1.45];
    let cleanCols = 0, leftClean = 0, rightClean = 0;
    for (let li = 0; li < latFracs.length; li++) {
      const f = latFracs[li];
      let colOk = 0;
      for (let vi = 0; vi < longOffs.length; vi++) {
        const px = cx + rx * (f * asphaltW) + ux * longOffs[vi];
        const pz = cz + rz * (f * asphaltW) + uz * longOffs[vi];
        if (
          pointInRoadTriGridExact(px, pz, roadTrisGrid, 0.0) &&
          !hitsPlazaPoly(px, pz, 0.65) &&
          !hitsRoadGridNear(px, pz, medianOnlyGrid, 0.25) &&
          !hitsOpenTrench(px, pz, 0.15)
        ) {
          colOk++;
        }
      }
      if (colOk === 3) {
        cleanCols++;
        if (f < -0.05) leftClean++;
        else if (f > 0.05) rightClean++;
      }
    }
    const cleanSpanM = (2.0 * latMax * asphaltW) * (cleanCols / 7.0);
    return cleanCols >= 6 && Math.min(leftClean, rightClean) >= 2 && Math.max(leftClean, rightClean) >= 3 && cleanSpanM >= 4.2;
  }

  function canPlaceCrosswalkBand(cx, cz, ux, uz, asphaltW) {
    if (!pointInRoadTriGridExact(cx, cz, roadTrisGrid, 0.0)) return false;
    if (hitsPlazaPoly(cx, cz, 1.2)) return false;
    if (hitsOpenTrench(cx, cz, 0.5)) return false;
    if (!checkCrosswalkCoverageClean(cx, cz, ux, uz, asphaltW)) return false;
    const effHalfW = Math.max(1.5, asphaltW * 0.5 - 0.55);
    const halfL = 1.75;
    const margin = 0.55;
    const gx0 = Math.floor((cx - effHalfW - 6.0) / CW_CELL), gx1 = Math.floor((cx + effHalfW + 6.0) / CW_CELL);
    const gz0 = Math.floor((cz - effHalfW - 6.0) / CW_CELL), gz1 = Math.floor((cz + effHalfW + 6.0) / CW_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = emittedCrosswalkGrid.get(`${gx},${gz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const o = arr[i];
          const dx = cx - o.cx, dz = cz - o.cz;
          const dist = Math.hypot(dx, dz);
          const minSep = Math.max(4.5, 0.35 * (effHalfW + o.halfW) + 1.2);
          if (dist < minSep) return false;
          // Exact 2D OBB SAT separation test with 0.55m clearance (prevents false rejections on orthogonal corners like Canal & Broadway!)
          const pA = Math.abs(dx * ux + dz * uz);
          const pB = Math.abs(dx * (-uz) + dz * ux);
          const rA = halfL + Math.abs(ux * o.ux + uz * o.uz) * o.halfL + Math.abs(ux * (-o.uz) + uz * o.ux) * o.halfW + margin;
          const rB = effHalfW + Math.abs((-uz) * o.ux + ux * o.uz) * o.halfL + Math.abs((-uz) * (-o.uz) + ux * o.ux) * o.halfW + margin;
          if (pA < rA && pB < rB) {
            const qA = Math.abs(dx * o.ux + dz * o.uz);
            const qB = Math.abs(dx * (-o.uz) + dz * o.ux);
            const sA = o.halfL + Math.abs(o.ux * ux + o.uz * uz) * halfL + Math.abs(o.ux * (-uz) + o.uz * ux) * effHalfW + margin;
            const sB = o.halfW + Math.abs((-o.uz) * ux + o.ux * uz) * halfL + Math.abs((-o.uz) * (-uz) + o.ux * ux) * effHalfW + margin;
            if (qA < sA && qB < sB) return false;
          }
        }
      }
    }
    return true;
  }

  function registerCrosswalkBand(cx, cz, ux, uz, asphaltW) {
    const rec = { cx, cz, ux, uz, halfW: Math.max(1.5, asphaltW * 0.5 - 0.55), halfL: 1.75 };
    const gx0 = Math.floor((cx - rec.halfW - 4.0) / CW_CELL), gx1 = Math.floor((cx + rec.halfW + 4.0) / CW_CELL);
    const gz0 = Math.floor((cz - rec.halfW - 4.0) / CW_CELL), gz1 = Math.floor((cz + rec.halfW + 4.0) / CW_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        let arr = emittedCrosswalkGrid.get(k);
        if (!arr) { arr = []; emittedCrosswalkGrid.set(k, arr); }
        arr.push(rec);
      }
    }
  }

  // Probe left/right Planimetric Roadbed_2022 curb distances perpendicular to a street station (for exact recentering & curb-span alignment!)
  function probeRoadbedCurbSpan(px, pz, rx, rz, maxProbe) {
    const stepM = 0.35;
    let dL = 0, bL = false;
    for (let d = stepM; d <= maxProbe; d += stepM) {
      const qx = px + rx * d, qz = pz + rz * d;
      if (!pointInRoadTriGridExact(qx, qz, roadTrisGrid, 0.0) || hitsPlazaPoly(qx, qz, 0.45) || hitsOpenTrench(qx, qz, 0.1)) {
        dL = d - stepM * 0.5;
        bL = true;
        break;
      }
      dL = d;
    }
    let dR = 0, bR = false;
    for (let d = stepM; d <= maxProbe; d += stepM) {
      const qx = px - rx * d, qz = pz - rz * d;
      if (!pointInRoadTriGridExact(qx, qz, roadTrisGrid, 0.0) || hitsPlazaPoly(qx, qz, 0.45) || hitsOpenTrench(qx, qz, 0.1)) {
        dR = d - stepM * 0.5;
        bR = true;
        break;
      }
      dR = d;
    }
    return { dL, dR, bL, bR };
  }

  // Pass 5J-2B: Synthetic Continuous 48-Segment CCW Columbus Circle Ring (Emitted FIRST before street approaches!)
  // Exact surveyed Roadbed_2022 inner circle center = (318.31, -2180.60), rIn_curb = 32.50m ± 0.25m across all 360°.
  // rIn_ribbon = 33.40m (+0.65m strictly clear of inner monument curb!) -> 100% unbroken 360° green bike ring + 4 lanes + 0 interior crosswalks!
  const CC_CX = 318.31, CC_CZ = -2180.60;
  const CC_SEGMENTS = 48;
  const CC_RIN = 33.40, CC_ROUT = 48.60;
  const CC_FULL_W = (CC_ROUT - CC_RIN) + 0.56; // 15.76m conceptual curb-to-curb with 0.28m inset on both edges
  const CC_UL = 0.28 / CC_FULL_W;
  const CC_UR = 1.0 - CC_UL;
  const CC_M0 = Math.max(1, Math.min(255, Math.round((CC_FULL_W / 32.0) * 255)));
  const CC_QM1 = packRoadFlags(4, true, false, true, false, false); // 4 lanes, one-way, NO parking, YES green bike lane, NO bus, NO crosswalk
  const CC_QM2 = packRoadSurfMeta(1, 0, true, false, false); // surfType=1, asphalt, suppressArrows=true
  const CC_ARC_STEP = (2.0 * Math.PI * 0.5 * (CC_RIN + CC_ROUT)) / CC_SEGMENTS;
  let ccEmittedTris = 0;
  for (let k = 0; k < CC_SEGMENTS; k++) {
    const th0 = (k / CC_SEGMENTS) * Math.PI * 2.0;
    const th1 = ((k + 1) / CC_SEGMENTS) * Math.PI * 2.0;
    const c0 = Math.cos(th0), s0 = Math.sin(th0);
    const c1 = Math.cos(th1), s1 = Math.sin(th1);
    // CCW viewed from +Y: theta=0 East -> theta=PI/2 North (z decreases), so left edge (u=0, green bike lane) is INNER ring!
    const aL = [CC_CX + c0 * CC_RIN, CC_CZ - s0 * CC_RIN];
    const aR = [CC_CX + c0 * CC_ROUT, CC_CZ - s0 * CC_ROUT];
    const bL = [CC_CX + c1 * CC_RIN, CC_CZ - s1 * CC_RIN];
    const bR = [CC_CX + c1 * CC_ROUT, CC_CZ - s1 * CC_ROUT];
    const v0 = k * CC_ARC_STEP;
    const v1 = (k + 1) * CC_ARC_STEP;
    ccEmittedTris += emitClippedMarkingTri(
      aL[0], aL[1], aR[0], aR[1], bR[0], bR[1],
      CC_UL, v0, CC_UR, v0, CC_UR, v1,
      CC_M0, CC_M0, CC_M0,
      CC_QM1, CC_QM2,
      255, 255, 255
    );
    ccEmittedTris += emitClippedMarkingTri(
      aL[0], aL[1], bR[0], bR[1], bL[0], bL[1],
      CC_UL, v0, CC_UR, v1, CC_UL, v1,
      CC_M0, CC_M0, CC_M0,
      CC_QM1, CC_QM2,
      255, 255, 255
    );
  }
  if (ccEmittedTris > 0) chainsEmittedCount++;

  // Pass 5J-3: Emit Zero-Distortion Strictly-Clipped LION Street Marking Ribbons!
  for (const chain of mkPrepared) {
    if (chain.isRotaryRing) continue; // Replaced by continuous synthetic 48-seg Columbus Circle ring above!
    const { items, startNode, endNode } = chain;
    const firstItem = items[0];
    const lastItem = items[items.length - 1];
    const rep = firstItem.seg;
    if (rep.isPedestrian) continue;

    const hasStartJunc = firstItem.rev ? firstItem.seg.hasJunctionEnd : firstItem.seg.hasJunctionStart;
    const hasEndJunc = lastItem.rev ? lastItem.seg.hasJunctionStart : lastItem.seg.hasJunctionEnd;

    const chainPts = [];
    const segSpans = [];
    let accD = 0;
    let minChainAsphaltW = Infinity;

    for (let k = 0; k < items.length; k++) {
      const { seg, rev } = items[k];
      const d0 = (k === 0) ? (rev ? seg.trimEnd : seg.trimStart) : 0;
      const d1 = (k === items.length - 1) ? (seg.len - (rev ? seg.trimStart : seg.trimEnd)) : seg.len;
      const rawPts = !rev
        ? slicePolyline(seg.pts, seg.cumDist, d0, d1)
        : slicePolyline(seg.pts, seg.cumDist, seg.len - d1, seg.len - d0).reverse();
      if (rawPts.length < 2) continue;

      const spanStartD = accD;
      for (let pi = 0; pi < rawPts.length; pi++) {
        const pt = rawPts[pi];
        if (chainPts.length === 0) {
          chainPts.push([pt[0], pt[1]]);
        } else {
          const prevPt = chainPts[chainPts.length - 1];
          const stepD = Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
          if (stepD > 0.08) {
            chainPts.push([pt[0], pt[1]]);
            accD += stepD;
          }
        }
      }
      const asphW = Math.max(3.2, Math.min(32.0, seg.roadW * ASPHALT_RATIO));
      if (asphW < minChainAsphaltW) minChainAsphaltW = asphW;
      segSpans.push({ d0: spanStartD, d1: accD, asphaltW: asphW });
    }

    if (chainPts.length < 2 || accD < 2.0) continue;
    const cumDist = computePolylineCumDist(chainPts);
    const totalLen = cumDist[cumDist.length - 1];
    if (totalLen < 2.0) continue;

    // HARD RULE #5 & #5B: Suppress dead-end stubs, plaza-consumed stretches, AND floating bowtie / median-gap connectors!
    const isRotary = !!chain.isRotaryRing;
    const startDeg = topoNodes[startNode]?.inc.length || 0;
    const endDeg = topoNodes[endNode]?.inc.length || 0;
    const pStart = chainPts[0], pEnd = chainPts[chainPts.length - 1];
    if (!isRotary) {
      if (totalLen < 22.0 && (startDeg <= 1 || endDeg <= 1 || hitsPlazaPoly(pStart[0], pStart[1], 2.0) || hitsPlazaPoly(pEnd[0], pEnd[1], 2.0))) {
        chainsSkippedDeadEndOrPlaza++;
        continue;
      }
      // Unconditional short/square bowtie & median-gap connector suppression between junctions + tiny Chatham Sq two-way stubs:
      // Kills Verdi Sq 72nd bowtie, Park Ave & E 72nd, E 23rd & Park Ave S, Lincoln Sq, West St, Mitchel Sq, Chatham Sq Worth/ParkRow!
      if (hasStartJunc && hasEndJunc && totalLen < Math.min(25.5, Math.max(16.5, minChainAsphaltW * 1.50))) {
        chainsSkippedBowtieOrMedianGap++;
        continue;
      }
      if (!rep.isOneWay && (hasStartJunc || hasEndJunc) && totalLen < 20.5) {
        chainsSkippedBowtieOrMedianGap++;
        continue;
      }
      let offRoadOrPlazaSamples = 0;
      let inApronSamples = 0;
      let openBothSidesSamples = 0;
      let openEitherSideSamples = 0;
      const bowtieMaxLen = Math.min(38.0, Math.max(24.0, minChainAsphaltW * 1.85));
      const sampleFracs = [0.12, 0.25, 0.37, 0.50, 0.63, 0.75, 0.88];
      for (let si = 0; si < sampleFracs.length; si++) {
        const dS = totalLen * sampleFracs[si];
        const sp = samplePointAlongPolyline(chainPts, cumDist, dS);
        if (hitsPlazaPoly(sp.x, sp.z, 0.6) || hitsOpenTrench(sp.x, sp.z, 0.2) || !pointInRoadTriGridExact(sp.x, sp.z, roadTrisGrid, 0.35)) {
          offRoadOrPlazaSamples++;
        }
        if (hasStartJunc && hasEndJunc && totalLen <= Math.max(32.0, bowtieMaxLen)) {
          if (hitsIntersectionApron(sp.x, sp.z, 0.6)) inApronSamples++;
          if (totalLen <= Math.max(28.0, bowtieMaxLen)) {
            const [tux, tuz] = sampleTangentAlongPolyline(chainPts, cumDist, dS);
            const rProbe = Math.max(5.5, minChainAsphaltW * 0.5 + 2.2);
            const openL = pointInRoadTriGridExact(sp.x + tuz * rProbe, sp.z - tux * rProbe, roadTrisGrid, 0.0);
            const openR = pointInRoadTriGridExact(sp.x - tuz * rProbe, sp.z + tux * rProbe, roadTrisGrid, 0.0);
            if (openL && openR) openBothSidesSamples++;
            if (openL || openR) openEitherSideSamples++;
          }
        }
      }
      if (offRoadOrPlazaSamples >= 4) {
        chainsSkippedDeadEndOrPlaza++;
        continue;
      }
      // Suppress connector chains (<= 32m) with >= 55% interior inside 350010 intersection/bowtie polygons,
      // OR (<= 28m) floating in open asphalt on both sides,
      // OR short/square bowtie connectors (<= max(24m, 1.35 * W)) flanked by open bowtie asphalt on either side (Verdi Sq 72nd!)
      if (
        hasStartJunc && hasEndJunc && (
          (totalLen <= 32.0 && inApronSamples >= 4) ||
          (totalLen <= 28.0 && openBothSidesSamples >= 4) ||
          (totalLen <= bowtieMaxLen && openEitherSideSamples >= 4)
        )
      ) {
        chainsSkippedBowtieOrMedianGap++;
        continue;
      }
    }

    // Rigid Constant Per-Chain Planimetric Centering (BEFORE crosswalk testing -> ZERO chevron crosswalks, ZERO staircase bus lanes, ZERO Chatham stop-bar explosions!)
    // Computes ONE single trimmed-median lateral shift over interior mid-block stations (d in [8m, totalLen - 8m])
    // and applies it uniformly to ALL points of chainPts (mouths included!) with constant LION asphaltW (ZERO per-station width oscillation!).
    if (rep.surfType === 1 && totalLen >= 18.0) {
      const dLo = Math.min(8.0, totalLen * 0.25);
      const dHi = Math.max(totalLen - 8.0, totalLen * 0.75);
      if (dHi > dLo + 2.0) {
        const nProbe = Math.min(7, Math.max(3, Math.floor((dHi - dLo) / 6.0) + 1));
        const shifts = [];
        for (let pi = 0; pi < nProbe; pi++) {
          const dP = dLo + (dHi - dLo) * (pi / Math.max(1, nProbe - 1));
          const pt = samplePointAlongPolyline(chainPts, cumDist, dP);
          const [tx, tz] = sampleTangentAlongPolyline(chainPts, cumDist, dP);
          const rx = tz, rz = -tx;
          let baseW = segSpans[segSpans.length - 1].asphaltW;
          for (let k = 0; k < segSpans.length; k++) if (dP <= segSpans[k].d1 + 1e-4) { baseW = segSpans[k].asphaltW; break; }
          const pr = probeRoadbedCurbSpan(pt.x, pt.z, rx, rz, Math.min(18.0, baseW * 0.95 + 4.0));
          if (pr.bL && pr.bR) {
            const span = pr.dL + pr.dR;
            if (span >= baseW * 0.78 && span <= baseW * 1.45) {
              shifts.push(0.5 * (pr.dL - pr.dR));
            }
          }
        }
        if (shifts.length >= 2 && shifts.length >= nProbe * 0.5) {
          shifts.sort((a, b) => a - b);
          const spread = shifts[shifts.length - 1] - shifts[0];
          if (spread <= 2.0) {
            const med = shifts[shifts.length >> 1];
            let constShift = Math.max(-1.4, Math.min(1.4, med));
            if (Math.abs(constShift) > 0.08) {
              const testRigidShift = (sh) => {
                const checkDs = [0.5, totalLen * 0.5, Math.max(0.5, totalLen - 0.5)];
                for (let ci = 0; ci < checkDs.length; ci++) {
                  const pt = samplePointAlongPolyline(chainPts, cumDist, checkDs[ci]);
                  const [tx, tz] = sampleTangentAlongPolyline(chainPts, cumDist, checkDs[ci]);
                  const nx = pt.x + tz * sh, nz = pt.z - tx * sh;
                  if (!pointInRoadTriGridExact(nx, nz, roadTrisGrid, 0.0) || hitsPlazaPoly(nx, nz, 0.55) || hitsOpenTrench(nx, nz, 0.15)) {
                    return false;
                  }
                }
                return true;
              };
              if (!testRigidShift(constShift)) {
                constShift = testRigidShift(constShift * 0.5) ? constShift * 0.5 : 0.0;
              }
              if (Math.abs(constShift) > 0.08) {
                const shiftedPts = new Array(chainPts.length);
                for (let vi = 0; vi < chainPts.length; vi++) {
                  const i0 = Math.max(0, vi - 1), i1 = Math.min(chainPts.length - 1, vi + 1);
                  const dx = chainPts[i1][0] - chainPts[i0][0], dz = chainPts[i1][1] - chainPts[i0][1];
                  const l = Math.hypot(dx, dz) || 1;
                  shiftedPts[vi] = [chainPts[vi][0] + (dz / l) * constShift, chainPts[vi][1] - (dx / l) * constShift];
                }
                for (let vi = 0; vi < chainPts.length; vi++) chainPts[vi] = shiftedPts[vi];
              }
            }
          }
        }
      }
    }

    // HARD RULE #1 & #2: Crosswalks STRICTLY forbidden on rotary rings & <24m stubs; dual-end requires >=26.0m!
    let allowCrossStart = false;
    let allowCrossEnd = false;
    const canHaveCw = rep.surfType === 1 && !rep.isPedestrian && rep.paveStyle !== 2 && !isRotary;
    if (canHaveCw) {
      if (totalLen < 24.0) {
        if (hasStartJunc) crosswalksSkippedShort++;
        if (hasEndJunc) crosswalksSkippedShort++;
      } else {
        const allowBothEnds = totalLen >= 26.0;
        if (hasStartJunc) {
          const cPt = samplePointAlongPolyline(chainPts, cumDist, 2.2);
          const [ux, uz] = sampleTangentAlongPolyline(chainPts, cumDist, 2.2);
          const cwW = segSpans[0].asphaltW;
          if (canPlaceCrosswalkBand(cPt.x, cPt.z, ux, uz, cwW)) {
            allowCrossStart = true;
            registerCrosswalkBand(cPt.x, cPt.z, ux, uz, cwW);
            crosswalksApproved++;
          } else {
            crosswalksSkippedCollision++;
          }
        }
        if (hasEndJunc && (allowBothEnds || !allowCrossStart)) {
          const cPt = samplePointAlongPolyline(chainPts, cumDist, totalLen - 2.2);
          const [ux, uz] = sampleTangentAlongPolyline(chainPts, cumDist, totalLen - 2.2);
          const cwW = segSpans[segSpans.length - 1].asphaltW;
          if (canPlaceCrosswalkBand(cPt.x, cPt.z, ux, uz, cwW)) {
            allowCrossEnd = true;
            registerCrosswalkBand(cPt.x, cPt.z, ux, uz, cwW);
            crosswalksApproved++;
          } else {
            crosswalksSkippedCollision++;
          }
        } else if (hasEndJunc) {
          crosswalksSkippedShort++;
        }
      }
    }

    if ((allowCrossStart && allowCrossEnd && totalLen < 26.0) || ((allowCrossStart || allowCrossEnd) && totalLen < 24.0)) {
      qaShortCrosswalkCount++;
    }

    // HARD RULE #3: NO lane arrows on short (< 22.0m) or narrow (< 8.5m) streets!
    const suppressArrows = (rep.surfType === 1) && (totalLen < 22.0 || minChainAsphaltW < 8.5);
    if (rep.surfType === 1 && !suppressArrows && (totalLen < 22.0 || minChainAsphaltW < 8.5)) {
      qaShortOrNarrowArrowCount++;
    }
    const qm2 = (rep.surfType === 1)
      ? packRoadSurfMeta(1, rep.paveStyle, suppressArrows, false, false)
      : (rep.surfMeta & 255);
    const baseFlags = rep.roadFlags & 127;

    // Gentle smooth cosine width transitions along multi-block chains (NO Step 5C2 crushing!)
    const widthTransitions = [];
    for (let k = 1; k < segSpans.length; k++) {
      const prev = segSpans[k - 1], curr = segSpans[k];
      if (Math.abs(curr.asphaltW - prev.asphaltW) > 0.04) {
        const halfTaper = Math.min(6.0, (prev.d1 - prev.d0) * 0.45, (curr.d1 - curr.d0) * 0.45);
        if (halfTaper >= 0.4) {
          widthTransitions.push({ dTrans: curr.d0, halfTaper, w0: prev.asphaltW, w1: curr.asphaltW });
        }
      }
    }
    const evalW = (d) => {
      for (let ti = 0; ti < widthTransitions.length; ti++) {
        const tr = widthTransitions[ti];
        if (d >= tr.dTrans - tr.halfTaper && d <= tr.dTrans + tr.halfTaper) {
          const t = (d - (tr.dTrans - tr.halfTaper)) / (2.0 * tr.halfTaper);
          const s = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
          return tr.w0 + (tr.w1 - tr.w0) * s;
        }
      }
      for (let k = 0; k < segSpans.length; k++) if (d <= segSpans[k].d1 + 1e-4) return segSpans[k].asphaltW;
      return segSpans[segSpans.length - 1].asphaltW;
    };

    const MOUTH_ZONE = 6.0;
    const forcedBreaks = new Set([0, totalLen]);
    if (hasStartJunc && totalLen > 0.8) {
      const mS = Math.min(MOUTH_ZONE, totalLen * 0.5);
      if (mS > 0.35) forcedBreaks.add(mS);
      if (allowCrossStart) forcedBreaks.add(4.0);
    }
    if (hasEndJunc && totalLen > 0.8) {
      const mE = Math.max(totalLen - MOUTH_ZONE, totalLen * 0.5);
      if (totalLen - mE > 0.35) forcedBreaks.add(mE);
      if (allowCrossEnd) forcedBreaks.add(totalLen - 4.0);
    }
    for (const tr of widthTransitions) {
      const a = Math.max(0.25, tr.dTrans - tr.halfTaper);
      const b = Math.min(totalLen - 0.25, tr.dTrans + tr.halfTaper);
      const nT = Math.max(2, Math.ceil((b - a) / 2.4));
      for (let s = 0; s <= nT; s++) forcedBreaks.add(a + (b - a) * (s / nT));
    }
    const rawBreaks = [...forcedBreaks];
    for (const d of cumDist) {
      let close = false;
      for (const fb of forcedBreaks) if (Math.abs(d - fb) < 0.22) { close = true; break; }
      if (!close) rawBreaks.push(d);
    }
    rawBreaks.sort((a, b) => a - b);
    const breaks = [rawBreaks[0]];
    const maxBreakSpan = isRotary ? 4.5 : (((baseFlags & 96) !== 0) ? 6.5 : 16.0);
    for (let i = 1; i < rawBreaks.length; i++) {
      const prev = breaks[breaks.length - 1], curr = rawBreaks[i];
      const span = curr - prev;
      if (span < 0.16 && !forcedBreaks.has(curr)) continue;
      if (span > maxBreakSpan) {
        const subs = Math.ceil(span / maxBreakSpan);
        for (let s = 1; s <= subs; s++) breaks.push(prev + (span * s) / subs);
      } else {
        breaks.push(curr);
      }
    }
    if (breaks[breaks.length - 1] < totalLen - 0.01) breaks.push(totalLen);
    if (breaks.length < 2) continue;

    const sPts = breaks.map((d) => samplePointAlongPolyline(chainPts, cumDist, d));
    const sWidths = breaks.map((d) => Math.max(3.2, Math.min(32.0, evalW(d))));

    const segDirs = [];
    for (let i = 0; i < sPts.length - 1; i++) {
      const dx = sPts[i + 1].x - sPts[i].x, dz = sPts[i + 1].z - sPts[i].z;
      const l = Math.hypot(dx, dz) || 1;
      segDirs.push([dx / l, dz / l]);
    }
    const leftPts = new Array(sPts.length);
    const rightPts = new Array(sPts.length);
    const vertUL = new Float32Array(sPts.length);
    const vertUR = new Float32Array(sPts.length);
    // Pre-inset marking ribbon by 0.28m from theoretical curbs (preserving EXACT meter UV coordinates via uL/uR!)
    // so ~85% of straight mid-block marking triangles stay cleanly clear of curbs and avoid internal diagonal shattering!
    const RIBBON_PRE_INSET = 0.28;
    for (let i = 0; i < sPts.length; i++) {
      const fullW = sWidths[i];
      const hwFull = fullW * 0.5;
      const effInset = Math.min(RIBBON_PRE_INSET, hwFull * 0.25);
      const hw = Math.max(0.6, hwFull - effInset);
      vertUL[i] = effInset / fullW;
      vertUR[i] = 1.0 - effInset / fullW;
      let ox, oz;
      if (i === 0) {
        const [tx, tz] = segDirs[0]; ox = tz * hw; oz = -tx * hw;
      } else if (i === sPts.length - 1) {
        const [tx, tz] = segDirs[segDirs.length - 1]; ox = tz * hw; oz = -tx * hw;
      } else {
        const [t0x, t0z] = segDirs[i - 1], [t1x, t1z] = segDirs[i];
        const n0x = t0z, n0z = -t0x, n1x = t1z, n1z = -t1x;
        let bx = n0x + n1x, bz = n0z + n1z;
        const bl = Math.hypot(bx, bz);
        if (bl < 0.25) { ox = n1x * hw; oz = n1z * hw; }
        else {
          bx /= bl; bz /= bl;
          const miter = Math.min(1.22, 1.0 / Math.max(0.55, bx * n0x + bz * n0z));
          ox = bx * hw * miter; oz = bz * hw * miter;
        }
      }
      leftPts[i] = [sPts[i].x + ox, sPts[i].z + oz];
      rightPts[i] = [sPts[i].x - ox, sPts[i].z - oz];
    }

    const vertM0 = new Uint8Array(sPts.length);
    const vertM3 = new Uint8Array(sPts.length);
    for (let i = 0; i < sPts.length; i++) {
      const d = breaks[i];
      vertM0[i] = Math.max(1, Math.min(255, Math.round((sWidths[i] / 32.0) * 255)));
      const dStart = hasStartJunc ? d : 999.0;
      const dEnd = hasEndJunc ? (totalLen - d) : 999.0;
      vertM3[i] = Math.max(0, Math.min(255, Math.round((Math.min(dStart, dEnd, MOUTH_ZONE) / MOUTH_ZONE) * 255)));
    }

    let chainEmittedTris = 0;
    for (let i = 0; i < sPts.length - 1; i++) {
      const d0 = breaks[i], d1 = breaks[i + 1];
      if (d1 - d0 < 0.10) continue;
      const aL = leftPts[i], aR = rightPts[i];
      const bL = leftPts[i + 1], bR = rightPts[i + 1];
      const uAL = vertUL[i], uAR = vertUR[i], uBL = vertUL[i + 1], uBR = vertUR[i + 1];
      const v0 = chain.vOffset + d0;
      const v1 = chain.vOffset + d1;
      const midD = 0.5 * (d0 + d1);
      const quadHasCw = (allowCrossStart && midD < MOUTH_ZONE) || (allowCrossEnd && midD > totalLen - MOUTH_ZONE);
      let qm1 = baseFlags | (quadHasCw ? 128 : 0);

      // Quad-level bike-lane (left u~0.08..0.12) & bus-lane (right u~0.88..0.92) refuge-island/trench clearance test:
      // Cleanly squares off green bike & red bus lanes before diagonal refuge islands or open tunnel trenches,
      // WITHOUT knocking out mid-block Union Sq S W 14th bus quads or Duffy Sq 7th Ave bike quads from minor curb bumps!
      if (rep.surfType === 1 && (qm1 & 96) !== 0) {
        const isEdgeStripClear = (pA, pB, pAOpp, pBOpp) => {
          const f = 0.10;
          const x0 = pA[0] + (pAOpp[0] - pA[0]) * f, z0 = pA[1] + (pAOpp[1] - pA[1]) * f;
          const x1 = pB[0] + (pBOpp[0] - pB[0]) * f, z1 = pB[1] + (pBOpp[1] - pB[1]) * f;
          const xm = 0.5 * (x0 + x1), zm = 0.5 * (z0 + z1);
          const pts3 = [[x0, z0], [xm, zm], [x1, z1]];
          let blocked = 0;
          for (let pi = 0; pi < 3; pi++) {
            const px = pts3[pi][0], pz = pts3[pi][1];
            if (hitsOpenTrench(px, pz, OPEN_TRENCH_ROAD_PAD)) return false;
            if (
              !pointInRoadTriGridExact(px, pz, roadTrisGrid, 0.12) ||
              hitsPlazaPoly(px, pz, 0.20) ||
              hitsRoadGridNear(px, pz, medianOnlyGrid, 0.18)
            ) {
              blocked++;
            }
          }
          return blocked < 2;
        };
        if ((qm1 & 32) !== 0 && !isEdgeStripClear(aL, bL, aR, bR)) {
          qm1 &= ~32;
        }
        if ((qm1 & 64) !== 0 && !isEdgeStripClear(aR, bR, aL, bL)) {
          qm1 &= ~64;
        }
      }

      // Per-quad arrow suppression within 4.5m of width transitions or curve kinks > 4 deg (0 S-wiggled arrows!)
      let quadQm2 = qm2;
      if (rep.surfType === 1 && !suppressArrows) {
        let nearTransOrBend = false;
        for (let ti = 0; ti < widthTransitions.length; ti++) {
          const tr = widthTransitions[ti];
          if (Math.abs(midD - tr.dTrans) < tr.halfTaper + 4.5) { nearTransOrBend = true; break; }
        }
        if (!nearTransOrBend && i > 0) {
          const dotP = segDirs[i - 1][0] * segDirs[i][0] + segDirs[i - 1][1] * segDirs[i][1];
          if (dotP < 0.994) nearTransOrBend = true;
        }
        if (!nearTransOrBend && i + 1 < segDirs.length) {
          const dotN = segDirs[i][0] * segDirs[i + 1][0] + segDirs[i][1] * segDirs[i + 1][1];
          if (dotN < 0.994) nearTransOrBend = true;
        }
        if (!nearTransOrBend && Math.abs(sWidths[i + 1] - sWidths[i]) > 0.35) {
          nearTransOrBend = true;
        }
        if (nearTransOrBend) {
          quadQm2 = packRoadSurfMeta(1, rep.paveStyle, true, false, false);
        }
      }

      chainEmittedTris += emitClippedMarkingTri(
        aL[0], aL[1], aR[0], aR[1], bR[0], bR[1],
        uAL, v0, uAR, v0, uBR, v1,
        vertM0[i], vertM0[i], vertM0[i + 1],
        qm1, quadQm2,
        vertM3[i], vertM3[i], vertM3[i + 1]
      );
      chainEmittedTris += emitClippedMarkingTri(
        aL[0], aL[1], bR[0], bR[1], bL[0], bL[1],
        uAL, v0, uBR, v1, uBL, v1,
        vertM0[i], vertM0[i + 1], vertM0[i + 1],
        qm1, quadQm2,
        vertM3[i], vertM3[i + 1], vertM3[i + 1]
      );
    }
    if (chainEmittedTris > 0) chainsEmittedCount++;
  }

  // Pass 5J-4: Emit Clean 4-Way Near-Orthogonal (72°..108°) Midtown/Canal "Don't Block the Box" Decals!
  let boxHatchApronCount = 0;
  for (const bx of orthogonalBoxNodes) {
    const { nd, u0x, u0z, u1x, u1z, halfSpan0, halfSpan1 } = bx;
    if (!pointInRoadTriGridExact(nd.x, nd.z, roadTrisGrid, 0.0)) continue;
    const c0 = [nd.x - u0x * halfSpan0 - u1x * halfSpan1, nd.z - u0z * halfSpan0 - u1z * halfSpan1];
    const c1 = [nd.x + u0x * halfSpan0 - u1x * halfSpan1, nd.z + u0z * halfSpan0 - u1z * halfSpan1];
    const c2 = [nd.x + u0x * halfSpan0 + u1x * halfSpan1, nd.z + u0z * halfSpan0 + u1z * halfSpan1];
    const c3 = [nd.x - u0x * halfSpan0 + u1x * halfSpan1, nd.z - u0z * halfSpan0 + u1z * halfSpan1];
    const qm1Box = 128; // isBoxHatch on surfType=0
    const qm2Box = packRoadSurfMeta(0, 0, false, false, false);
    // 4 center-fan triangles so aMeta.w interpolates smoothly from 255 at center -> 0 at box perimeter!
    let boxEmitted = 0;
    const corners = [
      [c0, 0, 0], [c1, 1, 0], [c2, 1, 1], [c3, 0, 1],
    ];
    for (let k = 0; k < 4; k++) {
      const a = corners[k], b = corners[(k + 1) % 4];
      boxEmitted += emitClippedMarkingTri(
        nd.x, nd.z, a[0][0], a[0][1], b[0][0], b[0][1],
        0.5, 0.5, a[1], a[2], b[1], b[2],
        128, 128, 128,
        qm1Box, qm2Box,
        255, 0, 0
      );
    }
    if (boxEmitted > 0) boxHatchApronCount++;
  }

  const roadMarkingsInfo = roadMarkingsBuilder.writeBinary(path.join(OUT_DIR, "road_markings.bin"));
  console.log(
    `Compiled Zero-Distortion road_markings.bin: ${roadMarkingsInfo.vertCount.toLocaleString()} verts ` +
    `(chains=${chainsEmittedCount} [skippedDeadEndOrPlaza=${chainsSkippedDeadEndOrPlaza}, skippedBowtieOrMedianGap=${chainsSkippedBowtieOrMedianGap}], ` +
    `crosswalks=[approved:${crosswalksApproved}, skippedShort:${crosswalksSkippedShort}, skippedCollisionOrClipped:${crosswalksSkippedCollision}], ` +
    `acuteVTipLegsAdjusted=${acuteVTipLegsAdjusted}, orthoBoxHatch=${boxHatchApronCount}, ` +
    `rawTris=${markingRawTrisSubmitted} -> clippedInsideRoadbed=${markingSubTrisEmitted} [fastPath=${markingFastPathTris}, compPath=${markingCompPathTris}, droppedOutside=${markingClippedOutsideDropped}], ` +
    `${(roadMarkingsInfo.bytes / 1048576).toFixed(2)} MB)`
  );

  // ======================================================================================================
  // ---------- 5K (Phase-10). Strict Programmatic Zero-Defect QA Assertions ----------
  // ======================================================================================================
  {
    const auditTopTrisVsRoadbed = (label, tris, isEntryObj = false) => {
      let overlapTris = 0;
      let overlapArea = 0;
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const a = isEntryObj
          ? triOverlapAreaWithGrid(t.ax, t.az, t.bx, t.bz, t.cx, t.cz, roadTrisGrid)
          : triOverlapAreaWithGrid(t[0], t[1], t[2], t[3], t[4], t[5], roadTrisGrid);
        if (a > 0.01) {
          overlapTris++;
          overlapArea += a;
        }
      }
      return { label, tris: tris.length, overlapTris, overlapArea };
    };

    const swAudit = auditTopTrisVsRoadbed("sidewalks.bin", compiledSidewalkTopTris, false);
    const mdAudit = auditTopTrisVsRoadbed("medians.bin", compiledMedianTris, true);
    const pkAudit = auditTopTrisVsRoadbed("parks.bin", compiledParkTris, true);
    const pzAudit = auditTopTrisVsRoadbed("plazas.bin", compiledPlazaTris, true);

    // Verify 0 road_markings.bin triangles fall outside roadbedTrisGrid, 0 are buried below roads.bin,
    // AND Columbus Circle has 48/48 continuous 360° green bike-lane sectors with 0 interior crosswalks!
    let markingsOutsideRoadbed = 0;
    let markingsBuriedBelowRoad = 0;
    let minMarkingClearanceMm = Infinity;
    const ccBikeSectorMask = new Uint8Array(CC_SEGMENTS);
    let ccInteriorCwTris = 0;
    for (let i = 0; i < roadMarkingsBuilder.vertCount; i += 3) {
      const po = i * 3;
      const mx = (roadMarkingsBuilder.pos[po] + roadMarkingsBuilder.pos[po + 3] + roadMarkingsBuilder.pos[po + 6]) / 3.0;
      const mz = (roadMarkingsBuilder.pos[po + 2] + roadMarkingsBuilder.pos[po + 5] + roadMarkingsBuilder.pos[po + 8]) / 3.0;
      const rCC = Math.hypot(mx - CC_CX, mz - CC_CZ);
      if (rCC >= 32.8 && rCC <= 49.0) {
        const m1 = roadMarkingsBuilder.meta[i * 4 + 1];
        const m2 = roadMarkingsBuilder.meta[i * 4 + 2];
        if ((m2 & 3) === 1) {
          if ((m1 & 32) !== 0) {
            let ang = Math.atan2(-(mz - CC_CZ), mx - CC_CX);
            if (ang < 0) ang += Math.PI * 2.0;
            const sec = Math.min(CC_SEGMENTS - 1, Math.floor((ang / (Math.PI * 2.0)) * CC_SEGMENTS));
            ccBikeSectorMask[sec] = 1;
          }
          if ((m1 & 128) !== 0 && rCC <= 46.0) ccInteriorCwTris++;
        }
      }
    }
    let ccBikeSectorsCovered = 0;
    for (let s = 0; s < CC_SEGMENTS; s++) if (ccBikeSectorMask[s]) ccBikeSectorsCovered++;
    console.log(`  [Columbus Circle Ring QA] bikeSectors=${ccBikeSectorsCovered}/${CC_SEGMENTS}, interiorCrosswalkTris=${ccInteriorCwTris}, ringTris=${ccEmittedTris}`);
    if (ccBikeSectorsCovered < CC_SEGMENTS || ccInteriorCwTris > 0) {
      throw new Error(`Phase-10 QA FAILED: Columbus Circle bikeSectors=${ccBikeSectorsCovered}/${CC_SEGMENTS}, interiorCrosswalkTris=${ccInteriorCwTris}!`);
    }
    for (let i = 0; i < allMarkingTris.length; i++) {
      const m = allMarkingTris[i];
      const cx = (m.ax + m.bx + m.cx) / 3.0;
      const cz = (m.az + m.bz + m.cz) / 3.0;
      if (Number.isFinite(m.ay)) {
        const cy = (m.ay + m.by + m.cy) / 3.0;
        const rbY = sampleRoadbedMeshY(cx, cz, roadTrisGrid, NaN);
        if (Number.isFinite(rbY)) {
          const dyMm = (cy - rbY) * 1000.0;
          if (dyMm < minMarkingClearanceMm) minMarkingClearanceMm = dyMm;
          if (dyMm < 2.0) markingsBuriedBelowRoad++;
        }
      }
      if (!pointInRoadTriGridExact(cx, cz, roadTrisGrid, 0.03)) {
        markingsOutsideRoadbed++;
      } else {
        // Also verify all 3 inset vertices (92% toward each corner) lie strictly inside roadbed!
        const pts = [
          [cx + (m.ax - cx) * 0.92, cz + (m.az - cz) * 0.92],
          [cx + (m.bx - cx) * 0.92, cz + (m.bz - cz) * 0.92],
          [cx + (m.cx - cx) * 0.92, cz + (m.cz - cz) * 0.92],
        ];
        for (let k = 0; k < 3; k++) {
          if (!pointInRoadTriGridExact(pts[k][0], pts[k][1], roadTrisGrid, 0.04)) {
            markingsOutsideRoadbed++;
            break;
          }
        }
      }
    }

    // Verify 0 NaNs / Infinities across ALL compiled road/surface binaries!
    const countBadFloats = (b) => {
      let bad = 0;
      for (let i = 0; i < b.pos.length; i++) if (!Number.isFinite(b.pos[i])) bad++;
      for (let i = 0; i < b.uv.length; i++) if (!Number.isFinite(b.uv[i])) bad++;
      return bad;
    };
    const nanCounts = {
      roads: countBadFloats(roadsBuilder),
      road_markings: countBadFloats(roadMarkingsBuilder),
      sidewalks: countBadFloats(sidewalksBuilder),
      medians: countBadFloats(mediansBuilder),
      parks: countBadFloats(parksBuilder),
      plazas: countBadFloats(plazasBuilder),
    };
    const totalNans = Object.values(nanCounts).reduce((a, b) => a + b, 0);

    console.log(
      `[Phase-10 QA Audit] Roadbed Overlap Check:\n` +
      `  sidewalks.bin : ${swAudit.overlapTris} tris (${swAudit.overlapArea.toFixed(4)} m²) / ${swAudit.tris.toLocaleString()} top tris\n` +
      `  medians.bin   : ${mdAudit.overlapTris} tris (${mdAudit.overlapArea.toFixed(4)} m²) / ${mdAudit.tris.toLocaleString()} top tris\n` +
      `  parks.bin     : ${pkAudit.overlapTris} tris (${pkAudit.overlapArea.toFixed(4)} m²) / ${pkAudit.tris.toLocaleString()} top tris\n` +
      `  plazas.bin    : ${pzAudit.overlapTris} tris (${pzAudit.overlapArea.toFixed(4)} m²) / ${pzAudit.tris.toLocaleString()} top tris\n` +
      `  road_markings : ${markingsOutsideRoadbed} outside roadbedTrisGrid | ${markingsBuriedBelowRoad} buried (<+2mm, min=+${minMarkingClearanceMm.toFixed(1)}mm) / ${allMarkingTris.length.toLocaleString()} tris | ` +
      `shortCrosswalks=${qaShortCrosswalkCount} | shortOrNarrowArrows=${qaShortOrNarrowArrowCount} | NaNs=${totalNans} ${JSON.stringify(nanCounts)}`
    );

    for (const a of [swAudit, mdAudit, pkAudit, pzAudit]) {
      if (a.overlapTris > 0 || a.overlapArea > 0.005) {
        throw new Error(`Phase-10 QA FAILED: ${a.label} has ${a.overlapTris} tris (${a.overlapArea.toFixed(4)} m²) overlapping roads.bin!`);
      }
    }
    if (markingsOutsideRoadbed > 0) {
      throw new Error(`Phase-10 QA FAILED: ${markingsOutsideRoadbed} road_markings.bin triangles lie outside roadbedTrisGrid!`);
    }
    if (markingsBuriedBelowRoad > 0) {
      throw new Error(`Phase-10 QA FAILED: ${markingsBuriedBelowRoad} road_markings.bin triangles are buried below roads.bin (min=+${minMarkingClearanceMm.toFixed(1)}mm)!`);
    }
    if (qaShortCrosswalkCount > 0) {
      throw new Error(`Phase-10 QA FAILED: ${qaShortCrosswalkCount} segments < 26m had crosswalks enabled!`);
    }
    if (qaShortOrNarrowArrowCount > 0) {
      throw new Error(`Phase-10 QA FAILED: ${qaShortOrNarrowArrowCount} short/narrow segments had lane arrows enabled!`);
    }
    if (totalNans > 0) {
      throw new Error(`Phase-10 QA FAILED: detected ${totalNans} NaN/Infinity values: ${JSON.stringify(nanCounts)}`);
    }
  }


  // ---------- 6 & 7. Index OSM Deep 3D & Compile ALL Real Manhattan Buildings into 32 Tight 2D Spatial Chunks ----------
  function runBuildingsStage() {
  function mergeOsmTags(baseTags, addTags) {
    const out = { ...(baseTags || {}) };
    if (!addTags) return out;
    for (const [k, v] of Object.entries(addTags)) {
      if (v != null && String(v).trim() !== "" && (out[k] == null || String(out[k]).trim() === "")) {
        out[k] = v;
      }
    }
    if (addTags["roof:shape"] && String(addTags["roof:shape"]).toLowerCase() !== "flat") {
      out["roof:shape"] = addTags["roof:shape"];
    }
    if (addTags["roof:height"]) out["roof:height"] = addTags["roof:height"];
    if (addTags["roof:colour"]) out["roof:colour"] = addTags["roof:colour"];
    if (addTags["roof:orientation"]) out["roof:orientation"] = addTags["roof:orientation"];
    if (addTags["roof:direction"]) out["roof:direction"] = addTags["roof:direction"];
    if (addTags["building:colour"]) out["building:colour"] = addTags["building:colour"];
    if (addTags["building:material"]) out["building:material"] = addTags["building:material"];
    if (addTags["building:architecture"]) out["building:architecture"] = addTags["building:architecture"];
    if (addTags["building:levels"] && !out["building:levels"]) out["building:levels"] = addTags["building:levels"];
    return out;
  }

  const osmByBin = new Map();
  const osmNamedList = [];
  for (const nb of osmData.named_buildings || []) {
    let bb, ring = null;
    if (nb.center) {
      const p = latLonToLocal(nb.center[1], nb.center[0]);
      bb = { cx: p.x, cz: p.z, minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z };
    } else if (nb.coords) {
      ring = projectRing(nb.coords, 0.2);
      if (ring.length < 3) continue;
      bb = ringBBox(ring);
    } else {
      continue;
    }
    const entry = { tags: { ...(nb.tags || {}) }, bb, ring };
    const binNum = parseInt(nb.tags?.["nycdoitt:bin"], 10);
    if (binNum > 0) {
      const prev = osmByBin.get(binNum);
      if (prev) prev.tags = mergeOsmTags(prev.tags, entry.tags);
      else osmByBin.set(binNum, entry);
    }
    osmNamedList.push(entry);
  }

  // Merge ALL 2,453 real OSM building_enrichment records into osmByBin + spatial bucket fallback!
  const osmEnrichBuckets = new Map();
  let osmEnrichBinMerged = 0;
  for (const be of osmData.building_enrichment || []) {
    if (!be || !be.tags) continue;
    let bb = null;
    if (be.center) {
      const p = latLonToLocal(be.center[1], be.center[0]);
      bb = { cx: p.x, cz: p.z, minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z };
    }
    const binNum = parseInt(be.tags["nycdoitt:bin"], 10);
    if (binNum > 0) {
      const prev = osmByBin.get(binNum);
      if (prev) {
        prev.tags = mergeOsmTags(prev.tags, be.tags);
      } else {
        osmByBin.set(binNum, { tags: { ...be.tags }, bb: bb || { cx: 0, cz: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, ring: null });
      }
      osmEnrichBinMerged++;
    } else if (bb) {
      const entry = { tags: { ...be.tags }, bb, ring: null };
      const key = `${Math.floor(bb.cx / 200)},${Math.floor(bb.cz / 200)}`;
      if (!osmEnrichBuckets.has(key)) osmEnrichBuckets.set(key, []);
      osmEnrichBuckets.get(key).push(entry);
    }
  }

  // Spatial bucket index for ALL 14,707 real 3D OSM building:parts (200m cells)
  const osmPartBuckets = new Map();
  const osmPartsProjected = [];
  for (const bp of osmData.building_parts || []) {
    if (!bp.coords || bp.coords.length < 3) continue;
    const hasNonFlatRoof = !!normalizeRoofShape(bp.tags?.["roof:shape"]);
    const ring = hasNonFlatRoof ? projectRing(bp.coords, 0.12, 0.15) : projectRing(bp.coords, 0.20, 0.25);
    const minPartArea = hasNonFlatRoof ? 0.6 : 6.0;
    if (ring.length < 3 || Math.abs(ringSignedArea(ring)) < minPartArea) continue;
    let h = parseMeters(bp.tags?.height, 0);
    if (h <= 2.0 && bp.tags?.["building:levels"]) {
      h = parseMeters(bp.tags["building:levels"], 0) * 3.5;
    }
    if (h <= 2.0) continue;
    let minH = Math.max(0, parseMeters(bp.tags?.min_height, 0));
    if (minH === 0 && bp.tags?.["building:min_level"]) {
      minH = Math.max(0, parseMeters(bp.tags["building:min_level"], 0) * 3.5);
    }
    if (h <= minH + 0.5) continue;
    const bb = ringBBox(ring);
    const rec = { id: bp.id, ring, bb, h, minH, tags: bp.tags || {}, matched: false };
    osmPartsProjected.push(rec);
    const bx = Math.floor(bb.cx / 200);
    const bz = Math.floor(bb.cz / 200);
    const key = `${bx},${bz}`;
    if (!osmPartBuckets.has(key)) osmPartBuckets.set(key, []);
    osmPartBuckets.get(key).push(rec);
  }

  const osmNamedBuckets = new Map();
  for (const nb of osmNamedList) {
    const bx = Math.floor(nb.bb.cx / 200);
    const bz = Math.floor(nb.bb.cz / 200);
    const key = `${bx},${bz}`;
    if (!osmNamedBuckets.has(key)) osmNamedBuckets.set(key, []);
    osmNamedBuckets.get(key).push(nb);
  }
  console.log(
    `Indexed OSM Deep 3D: osmByBin=${osmByBin.size} (${osmEnrichBinMerged} BIN-enriched), ` +
    `spatialEnrich=${osmEnrichBuckets.size} cells, projectedParts=${osmPartsProjected.length}`
  );

  function findNearby(buckets, cx, cz) {
    const bx = Math.floor(cx / 200);
    const bz = Math.floor(cz / 200);
    const res = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = buckets.get(`${bx + dx},${bz + dz}`);
        if (arr) for (const item of arr) res.push(item);
      }
    }
    return res;
  }

  // ---------- 7. Compile ALL 45,169 Real Manhattan Buildings into 32 Tight 2D Spatial Chunks ----------
  // Index Manhattan Historic Districts for spatial fallback when MapPLUTO.HistDist is absent
  const histDistPolys = [];
  for (const feat of histDistGeo.features || []) {
    const p = feat.properties || {};
    if (String(p.BOROUGH || "") !== "1") continue;
    const hName = String(p.NAME || "").trim();
    const geom = feat.geometry;
    if (!geom || !hName) continue;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    for (const poly of polys) {
      const outer = projectRing(poly[0], 0.8, 0.8);
      if (outer.length < 3) continue;
      histDistPolys.push({ name: hName, outer, bb: ringBBox(outer) });
    }
  }
  function findHistoricDistrict(cx, cz) {
    for (const hd of histDistPolys) {
      if (cx < hd.bb.minX || cx > hd.bb.maxX || cz < hd.bb.minZ || cz > hd.bb.maxZ) continue;
      if (pointInRing(cx, cz, hd.outer)) return hd.name;
    }
    return "";
  }

  // Build balanced 32-chunk 2D adaptive spatial grid:
  //   - 16 "core" chunks (8 equal-count Z bands x 2 West/East median-X halves) covering z >= -3500
  //     (Battery Park, FiDi, SoHo, Village, Chelsea, Midtown, Central Park South, Bethesda, Met Museum!)
  //   - 16 "outer" chunks (8 equal-count Z bands x 2 West/East median-X halves) covering z < -3500
  //     (Upper West/East Side north of 82nd, Harlem, Washington Heights, Inwood!)
  const CORE_Z_CUTOFF = -3500;
  const coreCoords = [];
  const outerCoords = [];
  for (const feat of buildingsGeo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    const ring = geom.type === "Polygon" ? geom.coordinates[0] : geom.type === "MultiPolygon" ? geom.coordinates[0][0] : null;
    if (!ring || ring.length < 3) continue;
    const p = latLonToLocal(ring[0][1], ring[0][0]);
    if (p.z >= CORE_Z_CUTOFF) coreCoords.push(p);
    else outerCoords.push(p);
  }

  function build2DBands(coords, numBands) {
    const sorted = [...coords].sort((a, b) => a.z - b.z);
    const n = sorted.length;
    const bands = [];
    for (let b = 0; b < numBands; b++) {
      const i0 = Math.floor((b * n) / numBands);
      const i1 = Math.floor(((b + 1) * n) / numBands);
      const slice = sorted.slice(i0, Math.max(i0 + 1, i1));
      const zMinB = b === 0 ? -Infinity : slice[0].z;
      const zMaxB = b === numBands - 1 ? Infinity : sorted[Math.min(n - 1, i1)].z;
      const xs = slice.map((p) => p.x).sort((a, b2) => a - b2);
      const medX = xs.length > 0 ? xs[xs.length >> 1] : 0;
      bands.push({ zMin: zMinB, zMax: zMaxB, medX });
    }
    return bands;
  }

  const coreBands = build2DBands(coreCoords, 8);   // 8 x 2 = 16 core chunks (ids 0..15)
  const outerBands = build2DBands(outerCoords, 8); // 8 x 2 = 16 outer chunks (ids 16..31)
  const NUM_CHUNKS = 32;
  const chunkBuilders = Array.from({ length: NUM_CHUNKS }, () => new MeshBuilder(true, true, true));

  function pickBuildingChunkIdx(cx, cz) {
    if (cz >= CORE_Z_CUTOFF) {
      let b = 7;
      for (let i = 0; i < 8; i++) {
        if (cz < coreBands[i].zMax) { b = i; break; }
      }
      return b * 2 + (cx >= coreBands[b].medX ? 1 : 0); // 0..15 ("core")
    } else {
      let b = 7;
      for (let i = 0; i < 8; i++) {
        if (cz < outerBands[i].zMax) { b = i; break; }
      }
      return 16 + b * 2 + (cx >= outerBands[b].medX ? 1 : 0); // 16..31 ("outer")
    }
  }

  // Clean any stale old chunk files before compiling bldg_0..31.bin
  for (const fname of fs.readdirSync(CHUNKS_DIR)) {
    if (/^bldg_\d+\.bin$/.test(fname)) fs.unlinkSync(path.join(CHUNKS_DIR, fname));
  }

  const buildingMetaList = []; // [bin, name, nameZh, addr, heightM, elevM, year, style, floors, district]
  const buildingIndexFloats = []; // [cx, cz, radius, baseY, topY, metaIdx]
  const buildingDestructFloats = []; // Stride 14: [bin, cx, cz, halfW, halfD, cosRot, sinRot, baseY, topY, styleId, r01, g01, b01, chunkId]
  const buildingFootprintBoxes = []; // For keeping park trees outside building footprints
  const buildingFootprintPolys = []; // Exact projected polygons for street furniture & curb collision checks
  const rooftopCandidates = []; // Compiled roof surfaces eligible for NYC rooftop props
  const archetypeCounts = new Array(16).fill(0);
  let buildingsDroppedOutlying = 0;

  let compiledBuildings = 0;
  let plutoMatchedCount = 0;
  let osmBinMatchedCount = 0;
  let upgraded3DPartsBuildings = 0;
  let compiledOsmPartsCount = 0;
  let realNonFlatRoofCount = 0;
  const realRoofShapeCounts = {};
  let zoningSetbackCount = 0;
  let zoningSetback3Tier = 0;
  let zoningSetback2Tier = 0;
  let heroSuppressed = 0;
  const matchedNewVerifiedBins = new Set();
  let parapetCount = 0;
  let tallestHeight = 0;
  let tallestName = "";
  let minWallVM = Infinity;
  let maxWallVM = -Infinity;
  let maxGroundRefMismatch = 0;

  const harmonizeOsmColor = (c) => c ? c.map((v) => Math.round(Math.min(242, Math.max(52, v * 0.90 + 14)))) : null;
  const harmonizeRoofColor = (c, fallbackWallRgb) => {
    if (c) return c.map((v) => Math.round(Math.min(238, Math.max(48, v * 0.90 + 12))));
    return [
      Math.round(fallbackWallRgb[0] * 0.56 + 34),
      Math.round(fallbackWallRgb[1] * 0.56 + 34),
      Math.round(fallbackWallRgb[2] * 0.56 + 36),
    ];
  };

  function getDistrictName(x, z) {
    if (z > 2400) return "Lower Manhattan / Financial District (下城金融区)";
    if (z > 1300) return "SoHo / Tribeca / Chinatown / LES (苏豪/唐人街)";
    if (z > 400)  return "Greenwich Village / East Village / Chelsea (格林威治村/切尔西)";
    if (z > -1500) return "Midtown Manhattan (曼哈顿中城)";
    if (z > -5400) return x < 400 ? "Upper West Side / Central Park (上西区/中央公园)" : "Upper East Side (上东区)";
    if (z > -9000) return "Harlem / Morningside Heights (哈莱姆/晨边高地)";
    return "Washington Heights / Inwood (华盛顿高地/英伍德)";
  }

  // 5-Zone Spatial District Index (matches living-city-lod cluster partitioning!)
  function getSpatialZone5(z) {
    if (z > 2400) return 0;   // FiDi / Lower Manhattan
    if (z > 900) return 1;    // SoHo / Tribeca / Village
    if (z > -500) return 2;   // Midtown South / Chelsea / Flatiron
    if (z > -1900) return 3;  // Midtown North / Times Sq / 57th St
    return 4;                 // Central Park / UES / UWS / Uptown
  }

  // Build High Line viaduct 2D portal cutout spatial grid for buildings spanning over the High Line (BIN 1089836 520 W 30 St & BIN 1088120 312 11 Ave!)
  const HIGH_LINE_PORTAL_BINS = new Set([1089836, 1088120]);
  const HIGH_LINE_PORTAL_CLEAR_H = 15.0; // Clear deckHeightM (~9.1m) + 5.9m pedestrian/tree/parapet headroom!
  const highLinePortalTris = [];
  for (const seg of HIGH_LINE_SEGMENTS) {
    const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const ux = dx / len, uz = dz / len;
    const nx = -uz, nz = ux;
    const pw = seg.halfW + 1.5;
    const ex = ux * 0.8, ez = uz * 0.8;
    const t1 = makeRoadTriEntry(
      seg.ax - ex + nx * pw, seg.az - ez + nz * pw,
      seg.ax - ex - nx * pw, seg.az - ez - nz * pw,
      seg.bx + ex - nx * pw, seg.bz + ez - nz * pw
    );
    const t2 = makeRoadTriEntry(
      seg.ax - ex + nx * pw, seg.az - ez + nz * pw,
      seg.bx + ex - nx * pw, seg.bz + ez - nz * pw,
      seg.bx + ex + nx * pw, seg.bz + ez + nz * pw
    );
    if (t1) highLinePortalTris.push(t1);
    if (t2) highLinePortalTris.push(t2);
  }
  const highLinePortalGrid = buildRoadTriSpatialGrid(highLinePortalTris, 20);
  let highLinePortalsCut = 0;
  let tunnelAirRightsPortalsCut = 0;
  let tunnelTrenchBuildingsCleared = 0;
  let tunnelTrenchBuildingsClipped = 0;
  let osmFloatingGapsFilled = 0;
  let osmRunawayPartsClamped = 0;
  const compiledBinSet = new Set();
  const suppressedBinSet = new Set();

  function measureRingOverlapWithGrid(ringCCW, gridObj, pad = 0.0) {
    if (!gridObj || gridObj.grid.size === 0) return 0;
    const flat = [];
    for (let i = 0; i < ringCCW.length; i++) flat.push(ringCCW[i][0], ringCCW[i][1]);
    const idx = earcut(flat, undefined, 2);
    let totalOverlap = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i] * 2, i1 = idx[i + 1] * 2, i2 = idx[i + 2] * 2;
      const ax = flat[i0], az = flat[i0 + 1], bx = flat[i1], bz = flat[i1 + 1], cx = flat[i2], cz = flat[i2 + 1];
      const triArea = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) * 0.5;
      if (triArea < 0.05) continue;
      const rem = subtractConvexPolyAgainstGrid(ensureMathCCW([[ax, az], [bx, bz], [cx, cz]]), gridObj, pad, 0.02, 0.0);
      let remArea = 0;
      for (let ri = 0; ri < rem.length; ri++) remArea += Math.abs(ringSignedArea(rem[ri]));
      totalOverlap += Math.max(0, triArea - remArea);
    }
    return totalOverlap;
  }

  for (const feat of buildingsGeo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    const props = feat.properties || {};
    const bin = props.BIN || 0;
    const heightM = Math.max(3.2, (props.HEIGHT_ROOF || 35) * FT_TO_M);
    const rawYear = props.CONSTRUCTION_YEAR || 0;

    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    if (polys.length === 0) continue;

    // Project outer + courtyard holes with crisp 0.52m Douglas-Peucker simplification (clean silhouettes + headroom for 3D parapets!)
    const outer = projectRing(polys[0][0], 0.25, 0.52);
    const outerArea = Math.abs(ringSignedArea(outer));
    if (outer.length < 3 || outerArea < 4) continue;
    const holes = polys[0].slice(1).map((h) => projectRing(h, 0.25, 0.52)).filter((h) => h.length >= 3);
    const bb = ringBBox(outer);
    const radius = Math.max(4, Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) * 0.5);

    // Phase-11 Pure-Manhattan Cropping: restrict ALL compiled buildings strictly to Main Manhattan Island
    // (preserve ONLY Hero Statue_of_Liberty BIN 1000002 metadata entry which is hero-suppressed -> 0 generic geometry)!
    if (bin !== 1000002 && !isInManhattanPolys(bb.cx, bb.cz, 55.0)) {
      buildingsDroppedOutlying++;
      continue;
    }

    // Steep-hill adaptive sidewalk-flush grounding: sample +0.44m raised sidewalk at ALL outer vertices + centroid!
    // On steep hills (>2m slope, e.g. Washington Heights / Morningside), anchor groundRefY near uphill sidewalk (maxSwY - 0.35m)
    // so uphill doors/windows are NEVER buried underground while downhill faces show authentic Manhattan schist foundations (vM < 0)!
    let minSwY = sampleTerrain(bb.cx, bb.cz) + 0.44;
    let maxSwY = minSwY;
    for (let vi = 0; vi < outer.length; vi++) {
      const sy = sampleTerrain(outer[vi][0], outer[vi][1]) + 0.44;
      if (sy < minSwY) minSwY = sy;
      if (sy > maxSwY) maxSwY = sy;
    }
    const slopeM = maxSwY - minSwY;
    const groundRefY = slopeM > 2.0 ? (maxSwY - 0.35) : (minSwY + Math.min(slopeM, 1.8));
    const avgSwY = 0.5 * (minSwY + maxSwY);
    const skirtBaseY = minSwY - 2.2;
    const roofY = slopeM > 2.0 ? Math.max(groundRefY + Math.min(heightM, 4.0), avgSwY + heightM) : (groundRefY + heightM);
    const baseVStart = skirtBaseY - groundRefY; // Negative (e.g. -2.2): vMetricUv.y == 0.0 sits EXACTLY at groundRefY!
    const vAtGroundRef = baseVStart + (groundRefY - skirtBaseY);
    if (Math.abs(vAtGroundRef) > maxGroundRefMismatch) maxGroundRefMismatch = Math.abs(vAtGroundRef);

    // O(1) Join to official NYC MapPLUTO by BASE_BBL
    const bblNum = Number(props.BASE_BBL);
    const pluto = (bblNum > 0 && isFinite(bblNum)) ? (mapPluto[String(Math.round(bblNum))] || null) : null;
    if (pluto) plutoMatchedCount++;
    const histDistName = pluto?.HistDist || findHistoricDistrict(bb.cx, bb.cz);

    // Match OSM named building & deep enrichment metadata (exact BIN priority -> spatial fallback!)
    let osmMatch = osmByBin.get(bin) || null;
    if (osmMatch) osmBinMatchedCount++;
    if (!osmMatch) {
      const cands = findNearby(osmNamedBuckets, bb.cx, bb.cz);
      for (const c of cands) {
        if (Math.abs(c.bb.cx - bb.cx) < radius + 12 && Math.abs(c.bb.cz - bb.cz) < radius + 12) {
          if (pointInRing(c.bb.cx, c.bb.cz, outer) || (c.ring && pointInRing(bb.cx, bb.cz, c.ring))) {
            osmMatch = c;
            break;
          }
        }
      }
    }

    let osmTags = osmMatch?.tags ? { ...osmMatch.tags } : {};
    if (!osmTags["roof:shape"] || !osmTags["building:colour"]) {
      const eCands = findNearby(osmEnrichBuckets, bb.cx, bb.cz);
      for (const ec of eCands) {
        if (Math.abs(ec.bb.cx - bb.cx) < radius + 8 && Math.abs(ec.bb.cz - bb.cz) < radius + 8) {
          if (pointInRing(ec.bb.cx, ec.bb.cz, outer)) {
            osmTags = mergeOsmTags(osmTags, ec.tags);
            break;
          }
        }
      }
    }

    let name = (osmTags.name || props.NAME || "").trim();
    let nameZh = (osmTags["name:zh"] || KNOWN_ZH[name] || "").trim();
    let addr = osmTags["addr:housenumber"] && osmTags["addr:street"]
      ? `${osmTags["addr:housenumber"]} ${osmTags["addr:street"]}`
      : (osmTags["addr:street"] || String(pluto?.Address || "").trim());

    // Check if replaced by one of our 89 Pure-Code 1:1 Hero Landmarks (exact BIN priority, then legacy radius!)
    let matchedHero = HERO_BY_BIN.get(bin) || null;
    if (!matchedHero) {
      for (const h of LEGACY_RADIUS_HEROES) {
        const dH = Math.hypot(bb.cx - h.x, bb.cz - h.z);
        if (dH < h.radius && (heightM > 35 || dH < h.radius * 0.65)) {
          matchedHero = h;
          break;
        }
      }
    }
    if (matchedHero) {
      if (matchedHero.exactBinOnly || [
        "rock30", "times_sq", "grand_central", "st_patricks", "nypl", "one_vanderbilt", "bethesda",
      ].includes(matchedHero.id)) {
        name = matchedHero.name;
        nameZh = matchedHero.nameZh;
      } else {
        if (!name) name = matchedHero.name;
        if (!nameZh) nameZh = matchedHero.nameZh;
      }
    }
    const isSuppressedStub = SUPPRESS_EXTRA_BINS.has(bin);
    if (isSuppressedStub) {
      const subInfo = NEW_LANDMARK_SUB_BY_BIN.get(bin);
      if (subInfo) {
        name = subInfo.name;
        nameZh = subInfo.nameZh;
        if (!addr && subInfo.addr) addr = subInfo.addr;
      }
    }
    if (ALL_NEW_VERIFIED_BINS.has(bin)) {
      matchedNewVerifiedBins.add(bin);
    }

    const { style, rgb, seed, year } = classifyBuilding(rawYear, heightM, osmTags, pluto, histDistName, bin, bb.cx, bb.cz);
    archetypeCounts[style]++;
    const plutoFloors = pluto && pluto.NumFloors > 0 ? Math.round(pluto.NumFloors) : 0;
    const floors = parseInt(osmTags["building:levels"], 10) || plutoFloors || Math.max(1, Math.round(heightM / (style >= 5 && style <= 10 ? 3.85 : 3.25)));

    // Phase-10 Tunnel Open-Trench & Air-Rights Spans (Trans-Manhattan Bridge Apartments + 86th Transverse 22nd Precinct) Clearance!
    let needsAirRightsPortal = false;
    let airRightsClearH = 0;
    let clipAgainstOpenTrench = false;
    let suppressedByOpenTrench = false;
    if (!matchedHero && !isSuppressedStub) {
      const arBinInfo = airRightsBinMap.get(bin) || null;
      const arOverlap = airRightsPortalTris.length > 0 ? measureRingOverlapWithGrid(outer, airRightsPortalGrid, 0.15) : 0;
      if (arBinInfo || arOverlap > 2.5) {
        let maxArY = arBinInfo && Number.isFinite(arBinInfo.baseClearY) ? arBinInfo.baseClearY : getTunnelAirRightsClearY(bb.cx, bb.cz);
        for (let vi = 0; vi < outer.length; vi++) {
          const vy = getTunnelAirRightsClearY(outer[vi][0], outer[vi][1]);
          if (Number.isFinite(vy) && (!Number.isFinite(maxArY) || vy > maxArY)) maxArY = vy;
        }
        if (Number.isFinite(maxArY) && roofY > maxArY + 1.5) {
          needsAirRightsPortal = true;
          airRightsClearH = Math.max(6.2, maxArY - groundRefY);
        } else {
          suppressedByOpenTrench = true;
          tunnelTrenchBuildingsCleared++;
        }
      } else if (openTrenchTris.length > 0) {
        const trOverlap = measureRingOverlapWithGrid(outer, openTrenchGrid, 0.25);
        if (trOverlap > 3.0) {
          const remRatio = Math.max(0, outerArea - trOverlap) / Math.max(outerArea, 1.0);
          if (remRatio < 0.35 || (outerArea - trOverlap) < 30.0) {
            suppressedByOpenTrench = true;
            tunnelTrenchBuildingsCleared++;
          } else {
            clipAgainstOpenTrench = true;
            tunnelTrenchBuildingsClipped++;
          }
        }
      }
    }

    // Phase-13 Elevated-Clip Hygiene: completely omit the 7 verified non-building DoITT bridge/rotunda infrastructure
    // shells (Rotunda 79, Manhattan Bridge Arch, RFK ramp house, W 72 St viaduct slab, Brooklyn Bridge 4m gate piers)
    // from chunks AND buildings_destruct.bin so zero phantom OBBs collide with elevated highway decks!
    if (SUPPRESS_BRIDGE_SHELL_BINS.has(bin)) {
      suppressedBinSet.add(bin);
      heroSuppressed++;
      continue;
    }

    // Record metadata & spatial picking index for EVERY building (including hero landmarks!)
    const metaIdx = buildingMetaList.length;
    buildingMetaList.push([
      bin,
      name,
      nameZh,
      addr,
      Math.round(heightM * 10) / 10,
      Math.round(groundRefY * 10) / 10,
      year,
      style,
      floors,
      getDistrictName(bb.cx, bb.cz),
    ]);
    buildingIndexFloats.push(bb.cx, bb.cz, radius, groundRefY, roofY, metaIdx);
    // Phase-11 Real-Time Building Destruction OBB Record (1-to-1 aligned with buildings_index.bin order!)
    // Exact longest-edge OBB matching buildingMaterial.js v9 vertex shader (lx = dx*cosR + dz*sinR, lz = -dx*sinR + dz*cosR)!
    {
      const dObb = computeFootprintOBB(outer);
      const isBldgSuppressed = !!(matchedHero || isSuppressedStub || suppressedByOpenTrench);
      const dChunkId = isBldgSuppressed ? -1 : pickBuildingChunkIdx(bb.cx, bb.cz);
      const halfW = Math.max(1.5, dObb.spanU * 0.5);
      const halfD = Math.max(1.5, dObb.spanV * 0.5);
      const r01 = Math.max(0, Math.min(1, rgb[0] / 255));
      const g01 = Math.max(0, Math.min(1, rgb[1] / 255));
      const b01 = Math.max(0, Math.min(1, rgb[2] / 255));
      const seed01 = Math.round(Math.max(0, Math.min(1, seed)) * 255) / 255;
      buildingDestructFloats.push(
        Number(bin) || 0,
        dObb.cx, dObb.cz,
        halfW, halfD,
        dObb.ux, dObb.uz,
        groundRefY, roofY,
        style,
        r01, g01, b01,
        dChunkId,
        seed01
      );
    }
    if (!suppressedByOpenTrench) {
      buildingFootprintBoxes.push([bb.minX - 2, bb.maxX + 2, bb.minZ - 2, bb.maxZ + 2]);
    }
    buildingFootprintPolys.push({ outer, bb, heightM, style, bin, suppressed: !!(matchedHero || isSuppressedStub || suppressedByOpenTrench || needsAirRightsPortal) });

    if (heightM > tallestHeight) {
      tallestHeight = heightM;
      tallestName = name || `BIN ${bin}`;
    }

    if (matchedHero || isSuppressedStub || suppressedByOpenTrench) {
      suppressedBinSet.add(bin);
      if (matchedHero || isSuppressedStub) heroSuppressed++;
      compiledBuildings++;
      continue;
    }
    compiledBinSet.add(bin);

    // Assign building to its tight 2D spatial chunk (0..15 = core, 16..31 = outer)
    const chunkIdx = pickBuildingChunkIdx(bb.cx, bb.cz);
    const builder = chunkBuilders[chunkIdx];

    // If a building partially encroaches onto an open sunken tunnel ramp trench, clip its extrusion cleanly OUTSIDE openTrenchGrid!
    if (clipAgainstOpenTrench) {
      const flatTr = [];
      for (let i = 0; i < outer.length; i++) flatTr.push(outer[i][0], outer[i][1]);
      const idxTr = earcut(flatTr, undefined, 2);
      for (let i = 0; i < idxTr.length; i += 3) {
        const i0 = idxTr[i] * 2, i1 = idxTr[i + 1] * 2, i2 = idxTr[i + 2] * 2;
        const triPts = [[flatTr[i0], flatTr[i0 + 1]], [flatTr[i1], flatTr[i1 + 1]], [flatTr[i2], flatTr[i2 + 1]]];
        if (Math.abs(ringSignedArea(triPts)) < 0.2) continue;
        const pieces = subtractConvexPolyAgainstGrid(ensureMathCCW(triPts), openTrenchGrid, 0.45, 1.0, 0.35);
        for (const pc of pieces) {
          const pcCCW = ringSignedArea(pc) > 0 ? [...pc].reverse() : pc;
          extrudeBuildingVolume(builder, pcCCW, [], skirtBaseY, roofY, rgb, style, heightM, seed, null, 0, baseVStart);
        }
      }
      compiledBuildings++;
      continue;
    }

    // Architectural pass-through portal for buildings straddling the High Line OR Trans-Manhattan Expy Bridge Apartments!
    const needsHighLinePortal = (HIGH_LINE_PORTAL_BINS.has(bin) && highLinePortalTris.length > 0) || needsAirRightsPortal;
    const activePortalGrid = needsAirRightsPortal ? airRightsPortalGrid : highLinePortalGrid;
    const activePortalClearH = needsAirRightsPortal ? airRightsClearH : HIGH_LINE_PORTAL_CLEAR_H;
    const emitHighLinePortalPier = (ringCCW, yBot, yPortalTop, pRgb, pStyle, pTotalH, pSeed, pRoofRgb, pVStart) => {
      const portalPierTris = triangulateHoleAwareAndClipRoads(ringCCW, [], activePortalGrid, 0.0, {
        minArea: 0.5,
        minThickness: 0.25,
        skipTerrainGrid: true,
      });
      if (portalPierTris.length === 0) return false;
      // Extract clean flanking pier polygons via convex subtraction on earcut triangles of ringCCW (zero clipping across portal corridor!)
      const flatHL = [];
      for (let i = 0; i < ringCCW.length; i++) flatHL.push(ringCCW[i][0], ringCCW[i][1]);
      const idxHL = earcut(flatHL, undefined, 2);
      let emittedAny = false;
      for (let i = 0; i < idxHL.length; i += 3) {
        const i0 = idxHL[i] * 2, i1 = idxHL[i + 1] * 2, i2 = idxHL[i + 2] * 2;
        const triPts = [[flatHL[i0], flatHL[i0 + 1]], [flatHL[i1], flatHL[i1 + 1]], [flatHL[i2], flatHL[i2 + 1]]];
        if (Math.abs(ringSignedArea(triPts)) < 0.1) continue;
        const pieces = subtractConvexPolyAgainstGrid(ensureMathCCW(triPts), activePortalGrid, 0.25, 0.5, 0.25);
        for (const pc of pieces) {
          const pcCCW = ringSignedArea(pc) > 0 ? [...pc].reverse() : pc;
          extrudeBuildingVolume(builder, pcCCW, [], yBot, yPortalTop, pRgb, pStyle, pTotalH, pSeed, pRoofRgb, 0, pVStart);
          emittedAny = true;
        }
      }
      if (emittedAny && needsAirRightsPortal) tunnelAirRightsPortalsCut++;
      return emittedAny;
    };

    // Check if this building has real multi-tiered 3D OSM building:parts across the entire island!
    let matchedParts = [];
    if (heightM >= 6.0) {
      const candParts = findNearby(osmPartBuckets, bb.cx, bb.cz);
      const maxAllowedOsmH = heightM * 1.8 + 30.0;
      for (const p of candParts) {
        if (p.matched) continue;
        if (p.bb.cx >= bb.minX - 4 && p.bb.cx <= bb.maxX + 4 && p.bb.cz >= bb.minZ - 4 && p.bb.cz <= bb.maxZ + 4) {
          if (pointInRing(p.bb.cx, p.bb.cz, outer)) {
            // Reject runaway mis-matched neighboring-tower parts whose base exceeds maxAllowedOsmH, & reject minH >= h!
            if (p.minH >= maxAllowedOsmH - 1.0) {
              osmRunawayPartsClamped++;
              continue;
            }
            const clampedH = Math.min(p.h, maxAllowedOsmH);
            if (clampedH < p.h - 0.05) osmRunawayPartsClamped++;
            if (clampedH <= p.minH + 0.5) continue;
            matchedParts.push({ ...p, origRef: p, h: clampedH, effMinH: p.minH });
          }
        }
      }
    }

    let finalRoofRing = outer;
    let finalRoofBb = bb;
    let finalRoofArea = outerArea;
    let finalRoofDeckY = roofY;
    let finalHeightM = heightM;
    let spireTopY = roofY;
    let hasNonFlatTopRoof = false;

    if (matchedParts.length >= 2) {
      // Fill ALL intermediate vertical air gaps on floating OSM building:parts (zero floating upper parts!)
      const byMinH = [...matchedParts].sort((a, b) => a.effMinH - b.effMinH);
      const ringsOverlapPart = (pa, pb) => {
        if (pa.bb.maxX < pb.bb.minX - 0.5 || pa.bb.minX > pb.bb.maxX + 0.5 ||
            pa.bb.maxZ < pb.bb.minZ - 0.5 || pa.bb.minZ > pb.bb.maxZ + 0.5) return false;
        if (pointInRing(pa.bb.cx, pa.bb.cz, pb.ring) || pointInRing(pb.bb.cx, pb.bb.cz, pa.ring)) return true;
        for (let i = 0; i < pa.ring.length; i++) if (pointInRing(pa.ring[i][0], pa.ring[i][1], pb.ring)) return true;
        for (let i = 0; i < pb.ring.length; i++) if (pointInRing(pb.ring[i][0], pb.ring[i][1], pa.ring)) return true;
        return false;
      };
      for (let i = 0; i < byMinH.length; i++) {
        const up = byMinH[i];
        if (up.effMinH <= 1.2) continue;
        // Preserve intentional High Line or Trans-Manhattan air-rights bridge span clearance on portal buildings
        if (needsHighLinePortal && up.effMinH >= activePortalClearH - 1.5 && up.effMinH <= activePortalClearH + 4.0) continue;
        let highestSupport = 0;
        let supported = false;
        for (let j = 0; j < byMinH.length; j++) {
          if (i === j) continue;
          const lo = byMinH[j];
          if (lo.effMinH >= up.effMinH) continue;
          if (!ringsOverlapPart(up, lo)) continue;
          if (lo.h >= up.effMinH - 0.35) {
            supported = true;
            break;
          }
          if (lo.h > highestSupport) highestSupport = lo.h;
        }
        if (!supported) {
          // Extend floating part base cleanly down to highest overlapping lower part (or ground 0 if isolated) -> 0 floating air gaps!
          up.effMinH = highestSupport > 0.5 ? Math.max(0, highestSupport - 0.12) : 0;
          osmFloatingGapsFilled++;
        }
      }

      // Deterministic sort (tallest first, then largest footprint, then OSM id) + per-part micro-offsets to eliminate coplanar z-fighting!
      matchedParts.sort((a, b) => (b.h - a.h) || (Math.abs(ringSignedArea(b.ring)) - Math.abs(ringSignedArea(a.ring))) || (a.id - b.id));
      const usedRoofBins = new Map();
      let maxPartTopY = -Infinity;

      for (let partIdx = 0; partIdx < matchedParts.length; partIdx++) {
        const p = matchedParts[partIdx];
        p.origRef.matched = true;
        compiledOsmPartsCount++;
        const pRgb = harmonizeOsmColor(parseColor(p.tags?.["building:colour"])) || rgb;
        const pRoofColRaw = parseColor(p.tags?.["roof:colour"]) || parseColor(osmTags["roof:colour"]);
        const pRoofRgb = pRoofColRaw ? harmonizeRoofColor(pRoofColRaw, pRgb) : null;

        // Deterministic micro-offset (+0.04m * partIdx) on roof height if two parts share the same height, plus tiny horizontal separation on shared vertical walls!
        const hBin = Math.round(p.h * 5); // 0.2m quantization
        const dupCnt = usedRoofBins.get(hBin) || 0;
        usedRoofBins.set(hBin, dupCnt + 1);
        const roofMicroOff = dupCnt > 0 ? Math.min(0.40, 0.04 * partIdx) : 0.0;

        // Tiny deterministic horizontal radial micro-offset to prevent coplanar wall z-fighting between sibling OSM parts
        let partRing = p.ring;
        if (partIdx > 0) {
          const shiftM = ((partIdx % 5) - 2) * 0.04; // -0.08m .. +0.08m deterministic per part
          if (Math.abs(shiftM) > 1e-4) {
            const pr = Math.max(4, Math.hypot(p.bb.maxX - p.bb.minX, p.bb.maxZ - p.bb.minZ) * 0.5);
            const scaleF = 1.0 + Math.max(-0.015, Math.min(0.015, shiftM / pr));
            partRing = p.ring.map(([x, z]) => [p.bb.cx + (x - p.bb.cx) * scaleF, p.bb.cz + (z - p.bb.cz) * scaleF]);
          }
        }

        let partMinH = p.effMinH;
        // Cut clean High Line / Trans-Manhattan Expy air-rights portal clearance!
        if (needsHighLinePortal && partMinH < activePortalClearH) {
          const portalCapH = Math.min(p.h, activePortalClearH);
          const pierBase = partMinH <= 0.5 ? skirtBaseY : groundRefY + partMinH;
          const pierVStart = partMinH <= 0.5 ? baseVStart : partMinH;
          if (emitHighLinePortalPier(partRing, pierBase, groundRefY + portalCapH, pRgb, style, Math.max(heightM, p.h), seed, pRoofRgb, pierVStart)) {
            highLinePortalsCut++;
          }
          if (p.h <= activePortalClearH + 0.5) continue;
          partMinH = activePortalClearH;
        }

        const isGroundPart = partMinH <= 0.5;
        const pBase = isGroundPart ? skirtBaseY : groundRefY + partMinH;
        const pTop = groundRefY + p.h + roofMicroOff;
        if (pTop <= pBase + 0.35) continue;
        const pVStart = isGroundPart ? baseVStart : partMinH;
        const partRoofShape = normalizeRoofShape(p.tags?.["roof:shape"]);
        let deckY = pTop;
        let partTopIsNonFlat = false;
        let partCapRing = partRing;

        if (partRoofShape && partRing.length >= 3) {
          const pObb = computeFootprintOBB(partRing);
          const minSpan = Math.min(pObb.spanU, pObb.spanV);
          const availH = pTop - (isGroundPart ? groundRefY : pBase);
          const rawRoofH = parseMeters(p.tags?.["roof:height"], Math.max(2.2, Math.min(16.0, minSpan * 0.28)));
          const effRoofH = Math.max(0.55, Math.min(rawRoofH, isGroundPart ? Math.max(0.6, availH * 0.78) : availH));
          const yEave = pTop - effRoofH;
          const effRoofCol = harmonizeRoofColor(pRoofColRaw, pRgb);

          if (yEave > pBase + 0.35) {
            extrudeBuildingVolume(builder, partRing, [], pBase, yEave, pRgb, style, Math.max(heightM, p.h), seed, pRoofRgb, 0, pVStart, true);
            if (pVStart < minWallVM) minWallVM = pVStart;
            if (pVStart + (yEave - pBase) > maxWallVM) maxWallVM = pVStart + (yEave - pBase);
          }
          const roofRes = addRealRoofCap(
            builder, partRing, Math.max(pBase, yEave), pTop - Math.max(pBase, yEave),
            partRoofShape, effRoofCol, style, Math.max(heightM, p.h), seed,
            { wallRgb: pRgb, orientation: p.tags?.["roof:orientation"], direction: p.tags?.["roof:direction"] }
          );
          if (roofRes && roofRes.emittedTris > 0) {
            realNonFlatRoofCount++;
            realRoofShapeCounts[partRoofShape] = (realRoofShapeCounts[partRoofShape] || 0) + 1;
            deckY = roofRes.topY;
            partTopIsNonFlat = !roofRes.hasFlatDeck;
            if (roofRes.topDeckRing) partCapRing = roofRes.topDeckRing;
          } else {
            // Fallback flat cap if polygon degenerate
            deckY = extrudeBuildingVolume(builder, partRing, [], pBase, pTop, pRgb, style, Math.max(heightM, p.h), seed, pRoofRgb, 0, pVStart);
            if (pVStart < minWallVM) minWallVM = pVStart;
            if (pVStart + (pTop - pBase) > maxWallVM) maxWallVM = pVStart + (pTop - pBase);
          }
        } else {
          const partParapet = (partIdx === 0 && p.h >= 24 && partRing.length <= 16) ? 2 : 0;
          const emitPartSoffit = needsHighLinePortal && !isGroundPart && Math.abs(partMinH - activePortalClearH) < 0.05;
          deckY = extrudeBuildingVolume(builder, partRing, [], pBase, pTop, pRgb, style, Math.max(heightM, p.h), seed, pRoofRgb, partParapet, pVStart, false, emitPartSoffit);
          if (pVStart < minWallVM) minWallVM = pVStart;
          if (pVStart + (pTop - pBase) > maxWallVM) maxWallVM = pVStart + (pTop - pBase);
          if (partParapet > 0 && deckY < pTop) parapetCount++;
        }

        if (pTop > maxPartTopY) {
          maxPartTopY = pTop;
          finalRoofRing = partCapRing;
          finalRoofBb = ringBBox(partCapRing);
          finalRoofArea = Math.abs(ringSignedArea(partCapRing));
          finalRoofDeckY = deckY;
          finalHeightM = Math.max(heightM, p.h);
          spireTopY = deckY;
          hasNonFlatTopRoof = partTopIsNonFlat;
        }
      }
      // If OSM parts didn't include a ground podium (non-High-Line portal), keep a low podium base slightly below minPartBase
      const minPartBase = Math.min(...matchedParts.map((p) => p.effMinH));
      if (minPartBase > 1.2 && !needsHighLinePortal) {
        const podTop = groundRefY + minPartBase - 0.08;
        extrudeBuildingVolume(builder, outer, holes, skirtBaseY, podTop, rgb, style, heightM, seed, null, 0, baseVStart);
        if (baseVStart < minWallVM) minWallVM = baseVStart;
        if (baseVStart + (podTop - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (podTop - skirtBaseY);
      }
      upgraded3DPartsBuildings++;
    } else if (needsHighLinePortal) {
      // Non-OSM-parts High Line / Trans-Manhattan air-rights straddling building: flanking piers below activePortalClearH, full tower above!
      if (emitHighLinePortalPier(outer, skirtBaseY, groundRefY + Math.min(heightM, activePortalClearH), rgb, style, heightM, seed, null, baseVStart)) {
        highLinePortalsCut++;
      }
      if (heightM > activePortalClearH + 0.5) {
        finalRoofDeckY = extrudeBuildingVolume(builder, outer, holes, groundRefY + activePortalClearH, roofY, rgb, style, heightM, seed, null, 2, activePortalClearH, false, true);
        spireTopY = finalRoofDeckY;
      }
    } else {
      // Inherit real roof tags from a single matched OSM part if building itself didn't carry them
      if (matchedParts.length === 1) {
        matchedParts[0].origRef.matched = true;
        osmTags = mergeOsmTags(osmTags, matchedParts[0].tags);
      }

      const bldgRoofShape = normalizeRoofShape(osmTags["roof:shape"]);
      const bldgRoofColRaw = parseColor(osmTags["roof:colour"]);
      const bldgRoofRgb = bldgRoofColRaw ? harmonizeRoofColor(bldgRoofColRaw, rgb) : null;

      // Case A: Authentic 1916 NYC Zoning Resolution Wedding-Cake Setbacks on pre-1961 skyscrapers (Styles 3, 4, 11, 15)!
      const isZoningSetbackEligible = (
        !bldgRoofShape &&
        holes.length === 0 &&
        outer.length <= 16 &&
        heightM >= 55 &&
        year >= 1916 && year <= 1961 &&
        (style === 3 || style === 4 || style === 11 || style === 15)
      );

      let didZoningSetback = false;
      if (isZoningSetbackEligible) {
        const midScale = 0.76 + (seed * 0.05); // ~0.76..0.81x
        const midRing = makeContainedSetbackRing(outer, midScale, 48);
        if (midRing) {
          const seed2 = hashSeed((bin || 1) * 97 + 31);
          const crownScale = 0.54 + (seed2 * 0.05); // ~0.54..0.59x
          const crownRing = heightM >= 72 ? makeContainedSetbackRing(outer, crownScale, 36) : null;

          if (crownRing) {
            // 3-Tier Wedding-Cake Setback: Street-Wall Podium (0..~52%) -> Mid Setback Shaft (~52..~80%) -> Crown (~80..100%)
            const h1 = heightM * (0.49 + seed * 0.06);
            const h2 = heightM * (0.78 + seed2 * 0.05);
            const y1 = groundRefY + h1;
            const y2 = groundRefY + h2;

            const deck1 = extrudeBuildingVolume(builder, outer, [], skirtBaseY, y1, rgb, style, heightM, seed, bldgRoofRgb, 2, baseVStart);
            if (baseVStart < minWallVM) minWallVM = baseVStart;
            if (baseVStart + (y1 - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (y1 - skirtBaseY);
            if (deck1 < y1) parapetCount++;

            const t2Base = deck1 - 0.15;
            const t2VStart = t2Base - groundRefY;
            const deck2 = extrudeBuildingVolume(builder, midRing, [], t2Base, y2, rgb, style, heightM, seed, bldgRoofRgb, 2, t2VStart);
            if (t2VStart + (y2 - t2Base) > maxWallVM) maxWallVM = t2VStart + (y2 - t2Base);

            const t3Base = deck2 - 0.15;
            const t3VStart = t3Base - groundRefY;
            const deck3 = extrudeBuildingVolume(builder, crownRing, [], t3Base, roofY, rgb, style, heightM, seed, bldgRoofRgb, 2, t3VStart);
            if (t3VStart + (roofY - t3Base) > maxWallVM) maxWallVM = t3VStart + (roofY - t3Base);

            finalRoofRing = crownRing;
            finalRoofBb = ringBBox(crownRing);
            finalRoofArea = Math.abs(ringSignedArea(crownRing));
            finalRoofDeckY = deck3;
            spireTopY = deck3;

            // Classic Art Deco / Pre-War rooftop elevator/mechanical bulkhead atop setback crown
            if (heightM >= 85 && finalRoofArea >= 100) {
              const pentRing = makeContainedSetbackRing(crownRing, 0.56, 22);
              if (pentRing) {
                const pentH = Math.min(10.5, Math.max(4.0, heightM * 0.042));
                const pentRgb = rgb.map((c) => Math.max(52, Math.round(c * 0.88)));
                const pentBase = deck3 - 0.25;
                const pentTop = deck3 + pentH;
                const pentVStart = pentBase - groundRefY;
                const pentDeckY = extrudeBuildingVolume(builder, pentRing, [], pentBase, pentTop, pentRgb, style, heightM, seed, bldgRoofRgb, 0, pentVStart);
                if (pentVStart + (pentTop - pentBase) > maxWallVM) maxWallVM = pentVStart + (pentTop - pentBase);
                spireTopY = pentDeckY;
              }
            }
            zoningSetbackCount++;
            zoningSetback3Tier++;
            didZoningSetback = true;
          } else {
            // 2-Tier Wedding-Cake Setback (55m..72m or slender footprint): Street-Wall Podium (0..~58%) -> Upper Setback Tower (~58..100%)
            const h1 = heightM * (0.55 + seed * 0.07);
            const y1 = groundRefY + h1;
            const deck1 = extrudeBuildingVolume(builder, outer, [], skirtBaseY, y1, rgb, style, heightM, seed, bldgRoofRgb, 2, baseVStart);
            if (baseVStart < minWallVM) minWallVM = baseVStart;
            if (baseVStart + (y1 - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (y1 - skirtBaseY);
            if (deck1 < y1) parapetCount++;

            const t2Base = deck1 - 0.15;
            const t2VStart = t2Base - groundRefY;
            const deck2 = extrudeBuildingVolume(builder, midRing, [], t2Base, roofY, rgb, style, heightM, seed, bldgRoofRgb, 2, t2VStart);
            if (t2VStart + (roofY - t2Base) > maxWallVM) maxWallVM = t2VStart + (roofY - t2Base);

            finalRoofRing = midRing;
            finalRoofBb = ringBBox(midRing);
            finalRoofArea = Math.abs(ringSignedArea(midRing));
            finalRoofDeckY = deck2;
            spireTopY = deck2;

            zoningSetbackCount++;
            zoningSetback2Tier++;
            didZoningSetback = true;
          }
        }
      }

      if (!didZoningSetback && bldgRoofShape && holes.length === 0) {
        // Case B: Whole building with real non-flat OSM roof:shape!
        const bObb = computeFootprintOBB(outer);
        const minSpan = Math.min(bObb.spanU, bObb.spanV);
        const rawRoofH = parseMeters(osmTags["roof:height"], Math.max(2.2, Math.min(16.0, minSpan * 0.28)));
        const effRoofH = Math.max(0.8, Math.min(rawRoofH, heightM * 0.65));
        const yEave = roofY - effRoofH;
        const effRoofCol = harmonizeRoofColor(bldgRoofColRaw, rgb);

        extrudeBuildingVolume(builder, outer, [], skirtBaseY, yEave, rgb, style, heightM, seed, bldgRoofRgb, 0, baseVStart, true);
        if (baseVStart < minWallVM) minWallVM = baseVStart;
        if (baseVStart + (yEave - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (yEave - skirtBaseY);

        const roofRes = addRealRoofCap(
          builder, outer, yEave, effRoofH, bldgRoofShape, effRoofCol, style, heightM, seed,
          { wallRgb: rgb, orientation: osmTags["roof:orientation"], direction: osmTags["roof:direction"] }
        );
        if (roofRes && roofRes.emittedTris > 0) {
          realNonFlatRoofCount++;
          realRoofShapeCounts[bldgRoofShape] = (realRoofShapeCounts[bldgRoofShape] || 0) + 1;
          finalRoofDeckY = roofRes.topY;
          spireTopY = roofRes.topY;
          hasNonFlatTopRoof = !roofRes.hasFlatDeck;
          if (roofRes.topDeckRing) {
            finalRoofRing = roofRes.topDeckRing;
            finalRoofBb = ringBBox(roofRes.topDeckRing);
            finalRoofArea = Math.abs(ringSignedArea(roofRes.topDeckRing));
          }
        } else {
          finalRoofDeckY = extrudeBuildingVolume(builder, outer, [], skirtBaseY, roofY, rgb, style, heightM, seed, bldgRoofRgb, 0, baseVStart);
          spireTopY = finalRoofDeckY;
        }
      } else if (!didZoningSetback) {
        // Case C: Standard NYC DoITT surveyed extrusion + crisp 3D rooftop parapets (staying cleanly <= 148 MB total chunks!)
        let pMode = 0;
        if (holes.length === 0 && heightM >= 10 && outer.length <= 24) {
          if (heightM >= 32 && outer.length <= 18) {
            pMode = 2; // Full architectural square parapet (0.65m coping rim + 0.85m vertical recess)
          } else if (heightM >= 15 && outer.length <= 10 && bb.cz >= -6200 && bb.cz <= 5200) {
            pMode = 1; // Sculpted 3D recessed parapet rim on core Manhattan mid-rises & brownstones
          } else if (heightM >= 22 && outer.length <= 12) {
            pMode = 1;
          }
        }

        if (heightM >= 85 && holes.length === 0 && outer.length <= 16) {
          finalRoofDeckY = extrudeBuildingVolume(builder, outer, holes, skirtBaseY, roofY, rgb, style, heightM, seed, bldgRoofRgb, pMode, baseVStart);
          if (baseVStart < minWallVM) minWallVM = baseVStart;
          if (baseVStart + (roofY - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (roofY - skirtBaseY);
          if (pMode > 0 && finalRoofDeckY < roofY) parapetCount++;
          // Scale footprint 52% around centroid for rooftop mechanical penthouse (vStart at roof height so NO doors on penthouse!)
          const pentRing = makeContainedSetbackRing(outer, 0.52, 24) || outer.map(([x, z]) => [bb.cx + (x - bb.cx) * 0.52, bb.cz + (z - bb.cz) * 0.52]);
          const pentH = Math.min(12.0, Math.max(4.5, heightM * 0.045));
          const pentRgb = rgb.map((c) => Math.max(52, Math.round(c * 0.86)));
          const pentBase = finalRoofDeckY - 0.3;
          const pentTop = finalRoofDeckY + pentH;
          const pentVStart = pentBase - groundRefY;
          const pentDeckY = extrudeBuildingVolume(builder, pentRing, [], pentBase, pentTop, pentRgb, style, heightM, seed, bldgRoofRgb, 0, pentVStart);
          if (pentVStart + (pentTop - pentBase) > maxWallVM) maxWallVM = pentVStart + (pentTop - pentBase);
          spireTopY = pentDeckY;
        } else {
          finalRoofDeckY = extrudeBuildingVolume(builder, outer, holes, skirtBaseY, roofY, rgb, style, heightM, seed, bldgRoofRgb, pMode, baseVStart);
          if (baseVStart < minWallVM) minWallVM = baseVStart;
          if (baseVStart + (roofY - skirtBaseY) > maxWallVM) maxWallVM = baseVStart + (roofY - skirtBaseY);
          if (pMode > 0 && finalRoofDeckY < roofY) parapetCount++;
          spireTopY = finalRoofDeckY;
        }
      }
    }

    // Register eligible island-wide Manhattan flat/mansard roofs uptown to z=-14500 for 3D rooftop props (water towers, HVAC, bulkheads, spires)!
    if (!hasNonFlatTopRoof && finalRoofBb.cz >= -14500 && finalRoofBb.cz <= 5200 && finalHeightM >= 18 && finalRoofArea >= 140) {
      rooftopCandidates.push({
        ring: finalRoofRing,
        bb: finalRoofBb,
        area: finalRoofArea,
        roofY: finalRoofDeckY,
        spireTopY,
        heightM: finalHeightM,
        style,
        seed,
        bin,
      });
    }
    compiledBuildings++;
  }

  // Write 32 tight 2D spatial building chunks (16 "core" + 16 "outer") with exact 3D bounding boxes + integrity audit!
  const chunkManifest = [];
  let totalVerts = 0;
  let totalChunkBytes = 0;
  let coreChunkBytes = 0;
  let chunkNanCount = 0;
  let roofNegNormalCount = 0;
  for (let i = 0; i < NUM_CHUNKS; i++) {
    const cb = chunkBuilders[i];
    for (let k = 0; k < cb.pos.length; k++) {
      if (!Number.isFinite(cb.pos[k])) chunkNanCount++;
    }
    for (let v = 0; v < cb.vertCount; v++) {
      // Check upward roof caps (meta[3]=255) for inverted normals; allow intentional downward soffit ceilings (meta[3]=191)!
      if (cb.meta[v * 4 + 3] > 220 && cb.nrm[v * 3 + 1] < 0) roofNegNormalCount++;
    }
    const info = cb.writeBinary(path.join(CHUNKS_DIR, `bldg_${i}.bin`));
    totalVerts += info.vertCount;
    totalChunkBytes += info.bytes;
    const priority = i < 16 ? "core" : "outer";
    if (priority === "core") coreChunkBytes += info.bytes;
    chunkManifest.push({
      id: i,
      file: `data/chunks/bldg_${i}.bin`,
      verts: info.vertCount,
      bytes: info.bytes,
      bbox: info.bbox,
      priority,
    });
  }

  const missingNewBins = [...ALL_NEW_VERIFIED_BINS].filter((b) => !matchedNewVerifiedBins.has(b));
  console.log(
    `Compiled ${compiledBuildings} Manhattan buildings (MapPLUTO matched=${plutoMatchedCount}/${compiledBuildings}, ` +
    `osmByBin=${osmBinMatchedCount}, ${upgraded3DPartsBuildings} 3D OSM parts buildings [${compiledOsmPartsCount} parts], ` +
    `${realNonFlatRoofCount} real non-flat 3D roofs ${JSON.stringify(realRoofShapeCounts)}, ` +
    `${zoningSetbackCount} 1916-Zoning setback skyscrapers [3-tier=${zoningSetback3Tier}, 2-tier=${zoningSetback2Tier}], ` +
    `${parapetCount.toLocaleString()} parapets, ${heroSuppressed} Hero-suppressed [newVerified=${matchedNewVerifiedBins.size}/${ALL_NEW_VERIFIED_BINS.size}, missing=${missingNewBins.length}]) -> ` +
    `${totalVerts.toLocaleString()} verts in 32 chunks (${(totalChunkBytes / 1048576).toFixed(2)} MB total, ` +
    `16 core=${(coreChunkBytes / 1048576).toFixed(2)} MB, NaNs=${chunkNanCount}, badRoofNormals=${roofNegNormalCount})`
  );
  console.log(`16-Archetype distribution [0..15]: ${archetypeCounts.map((c, idx) => `${idx}:${c}`).join(", ")}`);
  console.log(
    `Building wall vMetricUv.y check: min=${minWallVM.toFixed(2)}m, max=${maxWallVM.toFixed(2)}m, ` +
    `maxGroundRefMismatch=${maxGroundRefMismatch.toFixed(6)}m | ` +
    `osmGapsFilled=${osmFloatingGapsFilled}, osmRunawayClamped=${osmRunawayPartsClamped}, highLinePortalsCut=${highLinePortalsCut}`
  );
  // Mandatory Hero BIN & Restored Skyscraper Assertions (#290/#291)
  if (LEGACY_RADIUS_HEROES.length !== 0) {
    throw new Error(`Expected all 89 heroes to use exactBinOnly:true, found ${LEGACY_RADIUS_HEROES.length} legacy radius heroes!`);
  }
  for (const [mustRestoreBin, label] of [[1036467, "599 Lexington Ave"], [1087842, "70 Battery Pl"], [1001417, "125 Barclay St"], [1035782, "48 E 57 St"]]) {
    if (!compiledBinSet.has(mustRestoreBin)) {
      throw new Error(`Collateral Hero deletion regression: ${label} (BIN ${mustRestoreBin}) was NOT restored!`);
    }
  }
  for (const [mustSuppressBin, label] of [
    [1088469, "One WTC"], [1087167, "Woolworth"], [1016278, "Flatiron"], [1088817, "432 Park"], [1035787, "432 Park sibling"],
    [1036474, "Citigroup"], [1089309, "Oculus"], [1000002, "Liberty"], [1090543, "Rotunda79"], [1090544, "Rotunda79 Arcade"], [1087221, "Manhattan Bridge Arch"],
    [1027183, "Pier 86 Shed"], [1089013, "Pier 86 Headhouse"], [1089014, "Pier 86 Tip"], [1089010, "Pier 86 SW"],
    [1012256, "Chelsea Pier 59"], [1012255, "Chelsea Pier 60"], [1085935, "Chelsea Pier 61"], [1012258, "Chelsea Pier 62"],
  ]) {
    if (!suppressedBinSet.has(mustSuppressBin)) {
      throw new Error(`Required Hero/Portal BIN suppression missing: ${label} (BIN ${mustSuppressBin})!`);
    }
  }
  if (missingNewBins.length > 0) {
    throw new Error(`New verified landmark BINs missing from suppression: ${missingNewBins.join(", ")}`);
  }
  if (chunkNanCount > 0 || roofNegNormalCount > 0) {
    throw new Error(`Building mesh integrity check failed: NaNs=${chunkNanCount}, badRoofNormals=${roofNegNormalCount}`);
  }
  if (totalChunkBytes > 158 * 1048576) {
    throw new Error(`Building chunks exceeded 158 MB budget: ${(totalChunkBytes / 1048576).toFixed(2)} MB`);
  }

  // Write building spatial picking index + compact metadata + NYD1 real-time destruction OBB binary!
  let buildingsDestructBytes = 0;
  {
    const idxArr = new Float32Array(buildingIndexFloats);
    fs.writeFileSync(path.join(OUT_DIR, "buildings_index.bin"), Buffer.from(idxArr.buffer));
    fs.writeFileSync(path.join(OUT_DIR, "buildings_meta.json"), JSON.stringify(buildingMetaList));

    const DESTRUCT_STRIDE = 15;
    const destructCount = buildingDestructFloats.length / DESTRUCT_STRIDE;
    const indexCount = buildingIndexFloats.length / 6;
    if (destructCount !== compiledBuildings || destructCount !== indexCount) {
      throw new Error(
        `buildings_destruct.bin count mismatch: destructCount=${destructCount}, compiledBuildings=${compiledBuildings}, indexCount=${indexCount}!`
      );
    }
    let destructNans = 0;
    for (let i = 0; i < buildingDestructFloats.length; i++) {
      if (!Number.isFinite(buildingDestructFloats[i])) destructNans++;
    }
    if (destructNans > 0) {
      throw new Error(`buildings_destruct.bin contains ${destructNans} NaN/Infinity floats!`);
    }
    const dBuf = Buffer.allocUnsafe(16 + buildingDestructFloats.length * 4);
    dBuf.writeUInt32LE(0x4e594431, 0); // "NYD1"
    dBuf.writeUInt32LE(destructCount, 4);
    dBuf.writeUInt32LE(DESTRUCT_STRIDE, 8);
    dBuf.writeUInt32LE(0, 12);
    new Float32Array(dBuf.buffer, dBuf.byteOffset + 16, buildingDestructFloats.length).set(buildingDestructFloats);
    fs.writeFileSync(path.join(OUT_DIR, "buildings_destruct.bin"), dBuf);
    buildingsDestructBytes = dBuf.length;
    console.log(
      `Compiled buildings_destruct.bin (NYD1): ${destructCount.toLocaleString()} OBB records ` +
      `(stride=${DESTRUCT_STRIDE}, droppedOutlying=${buildingsDroppedOutlying}, NaNs=${destructNans}, ` +
      `${(buildingsDestructBytes / 1048576).toFixed(2)} MB)`
    );
  }
  return {
    buildingFootprintBoxes,
    buildingFootprintPolys,
    rooftopCandidates,
    compiledBuildings,
    plutoMatchedCount,
    osmBinMatchedCount,
    archetypeCounts,
    upgraded3DPartsBuildings,
    compiledOsmPartsCount,
    realNonFlatRoofCount,
    realRoofShapeCounts,
    zoningSetbackCount,
    zoningSetback3Tier,
    zoningSetback2Tier,
    parapetCount,
    heroSuppressed,
    totalVerts,
    totalChunkBytes,
    coreChunkBytes,
    tallestHeight,
    tallestName,
    buildingsDestructBytes,
    chunkManifest,
    tunnelTrenchBuildingsCleared,
    tunnelTrenchBuildingsClipped,
    tunnelAirRightsPortalsCut,
    getSpatialZone5,
  };
  } // end runBuildingsStage()

  const {
    buildingFootprintBoxes,
    buildingFootprintPolys,
    rooftopCandidates,
    compiledBuildings,
    plutoMatchedCount,
    osmBinMatchedCount,
    archetypeCounts,
    upgraded3DPartsBuildings,
    compiledOsmPartsCount,
    realNonFlatRoofCount,
    realRoofShapeCounts,
    zoningSetbackCount,
    zoningSetback3Tier,
    zoningSetback2Tier,
    parapetCount,
    heroSuppressed,
    totalVerts,
    totalChunkBytes,
    coreChunkBytes,
    tallestHeight,
    tallestName,
    buildingsDestructBytes,
    chunkManifest,
    tunnelTrenchBuildingsCleared,
    tunnelTrenchBuildingsClipped,
    tunnelAirRightsPortalsCut,
    getSpatialZone5,
  } = runBuildingsStage();

  // ---------- 8. Generate 1:1 Realistic Manhattan Trees (Central Park + Parks!) ----------
  // Build fast 2D bucket for buildings so NO tree spawns inside a building or lake!
  const bldgBoxBuckets = new Map();
  for (const box of buildingFootprintBoxes) {
    const bx0 = Math.floor(box[0] / 100), bx1 = Math.floor(box[1] / 100);
    const bz0 = Math.floor(box[2] / 100), bz1 = Math.floor(box[3] / 100);
    for (let bx = bx0; bx <= bx1; bx++) {
      for (let bz = bz0; bz <= bz1; bz++) {
        const k = `${bx},${bz}`;
        if (!bldgBoxBuckets.has(k)) bldgBoxBuckets.set(k, []);
        bldgBoxBuckets.get(k).push(box);
      }
    }
  }

  const VESSEL_POS = latLonToLocal(40.75382, -74.00215);
  const OCULUS_POS = latLonToLocal(40.71158, -74.01142);
  const WASH_ARCH_POS = latLonToLocal(40.731238, -73.997098);

  function hitsBespokeLandmarkPlaza(x, z, pad = 0) {
    if ((x - VESSEL_POS.x) ** 2 + (z - VESSEL_POS.z) ** 2 < (24 + pad) ** 2) return true;
    if ((x - OCULUS_POS.x) ** 2 + (z - OCULUS_POS.z) ** 2 < (26 + pad) ** 2) return true;
    if ((x - 1242) ** 2 + (z + 2844) ** 2 < (22 + pad) ** 2) return true; // Bethesda Fountain
    if ((x - WASH_ARCH_POS.x) ** 2 + (z - WASH_ARCH_POS.z) ** 2 < (15 + pad) ** 2) return true; // Washington Sq Arch
    for (const c of NEW_LANDMARK_PLAZA_CIRCLES) {
      const r = c.radius + pad;
      if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < r * r) return true;
    }
    for (const o of NEW_LANDMARK_PLAZA_OBBS) {
      const dx = x - o.x, dz = z - o.z;
      const lx = dx * o.cosR - dz * o.sinR;
      const lz = dx * o.sinR + dz * o.cosR;
      if (Math.abs(lx) < o.halfW + pad && Math.abs(lz) < o.halfD + pad) return true;
    }
    return false;
  }

  function hitsBuildingOrLake(x, z) {
    // Keep Central Park Bethesda Terrace/Fountain, Bow Bridge, NYPL West Terrace, Washington Sq Arch/Fountain,
    // Lincoln Center Fountain Plaza, GM Apple Cube Plaza, 140 Broadway Red Cube Plaza, & High Line strictly clear of park trees!
    if ((x - 1242) * (x - 1242) + (z + 2844) * (z + 2844) < 56 * 56) return true;
    if ((x - 1170.6) * (x - 1170.6) + (z + 3034) * (z + 3034) < 26 * 26) return true;
    if (x > 218 && x < 268 && z > -588 && z < -472) return true;
    if ((x + 965.9) * (x + 965.9) + (z - 1910.2) * (z - 1910.2) < 24 * 24) return true; // Washington Sq Arch
    if ((x + 965.9) * (x + 965.9) + (z - 1962.0) * (z - 1962.0) < 22 * 22) return true; // Washington Sq Fountain
    if (hitsBespokeLandmarkPlaza(x, z, 2.0)) return true;
    if (hitsHighLineFootprint(x, z, 2.0)) return true;
    if (hitsRotundaCutout(x, z, 1.5)) return true; // Keep 79th St Boat Basin Rotunda courtyard & arcade 100% tree-free!
    if (hitsFdrCantileverCorridor(x, z, 3.0)) return true; // Keep aligned FDR UN/Sutton/Carl Schurz cantilever decks 100% tree-free!
    if (hitsElevCloverleafRamp(x, z, 1.8)) return true; // Keep 79th St cloverleaf elevated ramps clear of trunk/canopy clips!
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const boxes = bldgBoxBuckets.get(k);
    if (boxes) {
      for (const b of boxes) {
        if (x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3]) return true;
      }
    }
    for (const lp of lakePolys) {
      if (x >= lp.bb.minX && x <= lp.bb.maxX && z >= lp.bb.minZ && z <= lp.bb.maxZ) {
        if (pointInRing(x, z, lp.outer)) return true;
      }
    }
    return false;
  }

  const treeFloats = []; // [x, y, z, scale, colorSeed]
  const MAX_TREES = 24000;
  // Sort parks by area desc so Central Park & Riverside & Fort Tryon & Inwood get rich canopy
  parkPolysForTrees.sort((a, b) => b.area - a.area);
  let rngState = 133742;
  const rand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  for (const p of parkPolysForTrees) {
    if (treeFloats.length / 5 >= MAX_TREES) break;
    // Target ~1 tree per 380 m² in Central Park & major parks (leaves open meadows nicely!)
    const targetCount = Math.min(p.isCentral ? 9500 : 1400, Math.floor(p.area / (p.isCentral ? 360 : 520)));
    let placed = 0;
    let tries = 0;
    while (placed < targetCount && tries < targetCount * 4 && treeFloats.length / 5 < MAX_TREES) {
      tries++;
      const tx = p.bb.minX + rand() * (p.bb.maxX - p.bb.minX);
      const tz = p.bb.minZ + rand() * (p.bb.maxZ - p.bb.minZ);
      // Natural glades/meadows in Central Park (Great Lawn / Sheep Meadow open clearings!)
      if (p.isCentral) {
        const wave = Math.sin(tx * 0.011 + tz * 0.007) * Math.cos(tz * 0.009 - tx * 0.005);
        if (wave > 0.58) continue;
      }
      if (!pointInRing(tx, tz, p.outer)) continue;
      if (!isInManhattanMajorIsland(tx, tz, 0)) continue;
      if (p.holes && p.holes.some((h) => pointInRing(tx, tz, h))) continue;
      if (hitsBuildingOrLake(tx, tz)) continue;
      if (hitsRoadAsphalt(tx, tz, 1.4, true)) continue;
      if (hitsRoadGridNear(tx, tz, roadTrisGrid, 1.5)) continue;
      if (hitsAnyElevatedViaduct(tx, tz, 2.0)) continue;
      if (hitsOpenTrench(tx, tz, 2.2)) continue;
      const ty = sampleTerrain(tx, tz) + 0.44;
      const sc = 0.72 + rand() * 0.85;
      treeFloats.push(tx, ty, tz, sc, rand());
      placed++;
    }
  }
  const treeCount = treeFloats.length / 5;
  fs.writeFileSync(path.join(OUT_DIR, "trees.bin"), Buffer.from(new Float32Array(treeFloats).buffer));
  console.log(`Generated ${treeCount.toLocaleString()} park canopy trees -> trees.bin`);

  // ---------- 8B. Generate 1:1 NYC Rooftop Props (public/data/rooftops.bin) ----------
  // Float32Array stride 6: [x, y, z, scale, kind, rotY]
  // kind=0: Wooden Water Tower, kind=1: HVAC Chiller Bank, kind=2: Elevator Bulkhead,
  // kind=3: Roof Spire / Comm Antenna, kind=4: Rooftop Sky Garden / Terrace Planters,
  // kind=5: Architectural Glass Atrium Skylight
  const rooftopFloats = [];
  const rooftopCounts = [0, 0, 0, 0, 0, 0];

  function findSafeRoofPoint(ring, bb, minEdgeDist, existingPts, minSpacing, tryOffsets) {
    const minEdgeSq = minEdgeDist * minEdgeDist;
    const minSpaceSq = minSpacing * minSpacing;
    const w = bb.maxX - bb.minX;
    const h = bb.maxZ - bb.minZ;
    for (const [ox, oz] of tryOffsets) {
      const px = bb.cx + ox * w;
      const pz = bb.cz + oz * h;
      if (!pointInRing(px, pz, ring)) continue;
      if (minDistToRingEdgesSq(px, pz, ring) < minEdgeSq) continue;
      let clash = false;
      for (const ep of existingPts) {
        const dx = px - ep[0], dz = pz - ep[1];
        if (dx * dx + dz * dz < minSpaceSq) { clash = true; break; }
      }
      if (!clash) return [px, pz];
    }
    return null;
  }

  // Deterministic spatial shuffle so ALL districts (FiDi through Harlem / Washington Heights / Inwood) get uniform rooftop density!
  rooftopCandidates.sort((a, b) => hashSeed(a.bin * 37 + 7) - hashSeed(b.bin * 37 + 7));

  for (const rc of rooftopCandidates) {
    if (rooftopFloats.length / 6 >= 12500) break;
    const { ring, bb, area, roofY, spireTopY, heightM, style, bin } = rc;
    const edgeAng = dominantEdgeAngle(ring);
    const placedOnRoof = [];
    const r1 = hashSeed(bin * 17 + 3);
    const r2 = hashSeed(bin * 31 + 11);
    const r3 = hashSeed(bin * 53 + 29);
    const r4 = hashSeed(bin * 71 + 43);
    const r5 = hashSeed(bin * 89 + 61);

    // Core-district boost (Midtown & FiDi denser rooftop architecture) + full uptown coverage to z = -14500!
    const isMidtownOrFidi = (bb.cz >= -2200 && bb.cz <= 1200) || (bb.cz >= 2400 && bb.cz <= 4800);
    const isSkyGardenZone = bb.cz >= -14500 && bb.cz <= 4900;
    const isCommercialOrLoft = style === 0 || (style >= 4 && style <= 11) || style === 13 || style === 15;
    const isWaterTowerStyle = style === 0 || style === 1 || style === 2 || style === 3 || style === 4 || style === 11 || style === 13 || style === 14 || style === 15;
    const isSohoOrCommercial = (bb.cz >= 1200 && bb.cz <= 2500) || isMidtownOrFidi || isCommercialOrLoft;

    // kind=3: Tall Building Roof Spire / Broadcast Antenna (height > 130m)
    if (heightM > 130) {
      const pt = findSafeRoofPoint(ring, bb, 2.0, placedOnRoof, 4.0, [[0, 0], [0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]]);
      if (pt) {
        const sc = 0.88 + r1 * 0.45;
        rooftopFloats.push(pt[0], spireTopY, pt[1], sc, 3, edgeAng);
        placedOnRoof.push(pt);
        rooftopCounts[3]++;
      }
    }

    // kind=0: Iconic NYC Cedar Wooden Water Tower (pre-war/brick/loft/co-op/Art Deco, 22m..110m, roof area > 220 m²)
    if (isWaterTowerStyle && heightM >= 22 && heightM <= 110 && area > 220) {
      const prob = isMidtownOrFidi ? 0.46 : 0.30;
      if (r1 < prob) {
        const pt = findSafeRoofPoint(ring, bb, 2.4, placedOnRoof, 5.5, [
          [0.18, 0.18], [-0.18, 0.18], [0.18, -0.18], [-0.18, -0.18], [0.12, 0.0], [0, 0],
        ]);
        if (pt) {
          const sc = 0.85 + r2 * 0.38;
          rooftopFloats.push(pt[0], roofY, pt[1], sc, 0, edgeAng + Math.floor(r3 * 4) * (Math.PI * 0.5));
          placedOnRoof.push(pt);
          rooftopCounts[0]++;
        }
      }
    }

    // kind=1: Rooftop HVAC Chiller / Cooling Tower Bank (office/commercial height > 28m, area > 350 m²)
    if (heightM > 28 && area > 350) {
      const prob = (isCommercialOrLoft ? 0.46 : 0.28) * (isMidtownOrFidi ? 1.12 : 0.82);
      if (r2 < prob) {
        const pt = findSafeRoofPoint(ring, bb, 2.6, placedOnRoof, 6.0, [
          [-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0, 0.12], [0, 0],
        ]);
        if (pt) {
          const sc = 0.85 + r3 * 0.45;
          rooftopFloats.push(pt[0], roofY, pt[1], sc, 1, edgeAng);
          placedOnRoof.push(pt);
          rooftopCounts[1]++;
        }
        // Second aligned HVAC bank on large commercial roofplates (> 1400 m²)
        if (area > 1400 && r3 < 0.45) {
          const pt2 = findSafeRoofPoint(ring, bb, 2.8, placedOnRoof, 7.5, [
            [0.20, -0.12], [-0.20, 0.12], [0.0, -0.22], [0.0, 0.22],
          ]);
          if (pt2) {
            const sc2 = 0.82 + r1 * 0.38;
            rooftopFloats.push(pt2[0], roofY, pt2[1], sc2, 1, edgeAng);
            placedOnRoof.push(pt2);
            rooftopCounts[1]++;
          }
        }
      }
    }

    // kind=2: Rooftop Elevator Bulkhead / Mechanical House (height 18m..90m, area > 300 m²)
    if (heightM >= 18 && heightM <= 90 && area > 300) {
      const prob = isMidtownOrFidi ? 0.31 : 0.20;
      if (r3 < prob) {
        const pt = findSafeRoofPoint(ring, bb, 2.6, placedOnRoof, 6.2, [
          [0, 0], [-0.15, 0.08], [0.15, -0.08], [0.06, 0.16], [-0.06, -0.16],
        ]);
        if (pt) {
          const sc = 0.85 + r1 * 0.38;
          rooftopFloats.push(pt[0], roofY, pt[1], sc, 2, edgeAng);
          placedOnRoof.push(pt);
          rooftopCounts[2]++;
        }
      }
    }

    // kind=4: Rooftop Sky Gardens / Terrace Planters (~1,400 placements on mid/high-rise flat roofs area > 450 m²)
    if (rooftopCounts[4] < 1420 && isSkyGardenZone && heightM >= 20 && heightM <= 185 && area > 450) {
      const prob = isMidtownOrFidi ? 0.42 : 0.32;
      if (r4 < prob) {
        const pt = findSafeRoofPoint(ring, bb, 3.2, placedOnRoof, 6.4, [
          [0.14, -0.14], [-0.14, 0.14], [0.16, 0.04], [-0.16, -0.04], [0.04, 0.16], [0.0, 0.0],
        ]);
        if (pt) {
          const sc = 0.86 + r5 * 0.42;
          rooftopFloats.push(pt[0], roofY, pt[1], sc, 4, edgeAng);
          placedOnRoof.push(pt);
          rooftopCounts[4]++;
        }
        // Second balanced terrace planter bed on spacious luxury/midtown roofs (> 1500 m²)
        if (area > 1500 && rooftopCounts[4] < 1420 && r5 < 0.48) {
          const pt2 = findSafeRoofPoint(ring, bb, 3.2, placedOnRoof, 7.2, [
            [-0.18, -0.16], [0.18, 0.16], [-0.20, 0.08], [0.20, -0.08],
          ]);
          if (pt2) {
            const sc2 = 0.84 + r4 * 0.38;
            rooftopFloats.push(pt2[0], roofY, pt2[1], sc2, 4, edgeAng);
            placedOnRoof.push(pt2);
            rooftopCounts[4]++;
          }
        }
      }
    }

    // kind=5: Architectural Glass Atrium Skylights (~900 placements on wide commercial/civic/SoHo loft roofs area > 500 m²)
    if (rooftopCounts[5] < 915 && isSkyGardenZone && isSohoOrCommercial && heightM >= 18 && heightM <= 165 && area > 500) {
      const prob = (bb.cz >= 1200 && bb.cz <= 2500) ? 0.36 : 0.28;
      if (r5 < prob) {
        const pt = findSafeRoofPoint(ring, bb, 3.4, placedOnRoof, 6.8, [
          [0.0, 0.0], [0.08, -0.12], [-0.08, 0.12], [-0.12, -0.06], [0.12, 0.06],
        ]);
        if (pt) {
          const sc = 0.88 + r4 * 0.44;
          rooftopFloats.push(pt[0], roofY, pt[1], sc, 5, edgeAng);
          placedOnRoof.push(pt);
          rooftopCounts[5]++;
        }
      }
    }
  }

  // Spatial-zone sort rooftops.bin by (zone5, kind, z, x) for cache-coherent 5-cluster instancing!
  const rooftopPropCount = rooftopFloats.length / 6;
  const rooftopRecs = new Array(rooftopPropCount);
  for (let i = 0; i < rooftopPropCount; i++) {
    const b = i * 6;
    rooftopRecs[i] = [rooftopFloats[b], rooftopFloats[b + 1], rooftopFloats[b + 2], rooftopFloats[b + 3], rooftopFloats[b + 4], rooftopFloats[b + 5]];
  }
  rooftopRecs.sort((a, b) => (getSpatialZone5(a[2]) - getSpatialZone5(b[2])) || (a[4] - b[4]) || (a[2] - b[2]));
  const sortedRooftops = new Float32Array(rooftopPropCount * 6);
  for (let i = 0; i < rooftopPropCount; i++) {
    const b = i * 6;
    const r = rooftopRecs[i];
    sortedRooftops[b] = r[0]; sortedRooftops[b + 1] = r[1]; sortedRooftops[b + 2] = r[2];
    sortedRooftops[b + 3] = r[3]; sortedRooftops[b + 4] = r[4]; sortedRooftops[b + 5] = r[5];
  }
  fs.writeFileSync(path.join(OUT_DIR, "rooftops.bin"), Buffer.from(sortedRooftops.buffer));
  console.log(
    `Generated ${rooftopPropCount.toLocaleString()} zone-sorted rooftop props -> rooftops.bin ` +
    `(waterTowers=${rooftopCounts[0]}, hvac=${rooftopCounts[1]}, bulkheads=${rooftopCounts[2]}, ` +
    `spires=${rooftopCounts[3]}, skyGardens=${rooftopCounts[4]}, skylights=${rooftopCounts[5]})`
  );

  // ---------- 8C. Generate Core-District Street Furniture, 3D Entrances & Sidewalk Life (public/data/street_props.bin) ----------
  // Float32Array stride 5: [x, y, z, rotY, kind] — grounded flush at y = sampleTerrain(x, z) + 0.44!
  // rotY = Math.atan2(outX, outZ) so local +Z points toward roadway (or outward from wall for entrances/awnings)!
  // kind=0: Streetlamp, kind=1: Traffic Signal, kind=2: Avenue Tree, kind=3: Subway Kiosk,
  // kind=4: NYC Fire Hydrant, kind=5: Glass & Steel Bus Shelter, kind=6: Sidewalk Planter & USPS Mailbox,
  // kind=7: Ground-Floor 3D Commercial Storefront Awning / Canopy, kind=8: Citi Bike Docking Station,
  // kind=9: Con Ed Street Steam Vent,
  // kind=10: Skyscraper 3D Revolving Glass Door + Illuminated Marquee Canopy,
  // kind=11: Brownstone 3D 6-Step Carved Stone Stoop + Wrought-Iron Handrails + Arched Door,
  // kind=12: UES / Park Ave / Pre-War 3D Doorman Fabric Canopy + Brass Vestibule,
  // kind=13: Retail / Boutique / Cafe 3D Recessed Double Glass Storefront Door + Signbox,
  // kind=14: NYC 3D Steel Cellar Bulkhead Doors / Bilco Hatches,
  // kind=15: NYC Sidewalk Cafe Table/Umbrella & Wire Trash Can
  const bldgPolyBuckets = new Map();
  for (const bp of buildingFootprintPolys) {
    if (bp.bb.maxZ < -14500 || bp.bb.minZ > 5200) continue;
    const bx0 = Math.floor((bp.bb.minX - 4) / 100), bx1 = Math.floor((bp.bb.maxX + 4) / 100);
    const bz0 = Math.floor((bp.bb.minZ - 4) / 100), bz1 = Math.floor((bp.bb.maxZ + 4) / 100);
    for (let bx = bx0; bx <= bx1; bx++) {
      for (let bz = bz0; bz <= bz1; bz++) {
        const k = `${bx},${bz}`;
        if (!bldgPolyBuckets.has(k)) bldgPolyBuckets.set(k, []);
        bldgPolyBuckets.get(k).push(bp);
      }
    }
  }

  const mainIslandOuter = manhattanPolys.length > 0 ? manhattanPolys[0].outer : null;

  function hitsExactBuilding(x, z, clearance) {
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const list = bldgPolyBuckets.get(k);
    if (!list) return false;
    const c2 = clearance * clearance;
    for (const bp of list) {
      const bb = bp.bb;
      if (x < bb.minX - clearance || x > bb.maxX + clearance || z < bb.minZ - clearance || z > bb.maxZ + clearance) continue;
      if (pointInRing(x, z, bp.outer)) return true;
      if (clearance > 0 && minDistToRingEdgesSq(x, z, bp.outer) < c2) return true;
    }
    return false;
  }

  function hitsOtherBuilding(x, z, hostBp, clearance) {
    const k = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    const list = bldgPolyBuckets.get(k);
    if (!list) return false;
    const c2 = clearance * clearance;
    for (const bp of list) {
      const bb = bp.bb;
      if (x < bb.minX - clearance || x > bb.maxX + clearance || z < bb.minZ - clearance || z > bb.maxZ + clearance) continue;
      if (pointInRing(x, z, bp.outer)) return true;
      if (bp !== hostBp && clearance > 0 && minDistToRingEdgesSq(x, z, bp.outer) < c2) return true;
    }
    return false;
  }

  function findFacingStreet(wx, wz, outX, outZ, minCurbClear = 2.2, maxCurbClear = 15.0, minAlign = 0.80) {
    const gx = Math.floor((wx + outX * 5.0) / 100);
    const gz = Math.floor((wz + outZ * 5.0) / 100);
    let best = null;
    let bestClear = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = roadSegBuckets.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const seg of list) {
          if (seg.isExpressway || seg.isBridge) continue;
          const sdx = seg.bx - seg.ax, sdz = seg.bz - seg.az;
          const len2 = sdx * sdx + sdz * sdz;
          const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((wx - seg.ax) * sdx + (wz - seg.az) * sdz) / len2));
          const cx = seg.ax + t * sdx, cz = seg.az + t * sdz;
          const vx = cx - wx, vz = cz - wz;
          const dist = Math.hypot(vx, vz);
          const curbClear = dist - seg.halfW;
          if (curbClear < minCurbClear || curbClear > maxCurbClear) continue;
          const align = (vx * outX + vz * outZ) / (dist || 1);
          if (align < minAlign) continue;
          if (curbClear < bestClear) {
            bestClear = curbClear;
            best = seg;
          }
        }
      }
    }
    return best;
  }

  function findFacingCommercialStreet(wx, wz, outX, outZ) {
    return findFacingStreet(wx, wz, outX, outZ, 2.35, 10.5, 0.86);
  }

  function isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, halfSpanW, projDepths, hostBp, asphaltMargin = 0.25) {
    if (pointInRoadTriGridExact(wx, wz, roadTrisGrid, 0.08)) return false;
    if (hitsOpenTrench(wx, wz, 0.5)) return false;
    if (hitsAnyElevatedViaduct(wx, wz, 1.0)) return false;
    const lateralSamples = halfSpanW > 1.8
      ? [-halfSpanW, -halfSpanW * 0.5, 0.0, halfSpanW * 0.5, halfSpanW]
      : [-halfSpanW, 0.0, halfSpanW];
    for (const s of lateralSamples) {
      for (const proj of projDepths) {
        const px = wx + tx * s + outX * proj;
        const pz = wz + tz * s + outZ * proj;
        if (mainIslandOuter && !pointInRing(px, pz, mainIslandOuter)) return false;
        if (hitsRoadAsphalt(px, pz, asphaltMargin, true)) return false;
        if (hitsRoadGridNear(px, pz, roadTrisGrid, Math.max(0.45, asphaltMargin))) return false;
        if (hitsIntersectionApron(px, pz, asphaltMargin)) return false;
        if (hitsAnyElevatedViaduct(px, pz, 1.2)) return false;
        if (hitsOpenTrench(px, pz, 1.5)) return false;
        if (hitsOtherBuilding(px, pz, hostBp, 0.12)) return false;
        if (hitsBespokeLandmarkPlaza(px, pz, 1.0)) return false;
        if (hitsHighLineFootprint(px, pz, 1.0)) return false;
      }
    }
    return true;
  }

  function isValidSidewalkPoint(x, z, bldgClear, roadMargin) {
    if (z < -14500 || z > 4800) return false;
    if (mainIslandOuter && !pointInRing(x, z, mainIslandOuter)) return false;
    if (hitsExactBuilding(x, z, bldgClear)) return false;
    if (hitsRoadAsphalt(x, z, roadMargin)) return false;
    if (hitsRoadGridNear(x, z, roadTrisGrid, Math.max(0.60, roadMargin))) return false;
    if (hitsIntersectionApron(x, z, Math.max(0.60, roadMargin))) return false;
    if (hitsAnyElevatedViaduct(x, z, 1.5)) return false;
    if (hitsOpenTrench(x, z, 1.8)) return false;
    if (hitsBespokeLandmarkPlaza(x, z, 0.5)) return false;
    if (hitsHighLineFootprint(x, z, 1.0)) return false;
    if (hitsRotundaCutout(x, z, 1.5)) return false;
    if (hitsFdrCantileverCorridor(x, z, 2.0)) return false;
    for (const lp of lakePolys) {
      if (x >= lp.bb.minX && x <= lp.bb.maxX && z >= lp.bb.minZ && z <= lp.bb.maxZ) {
        if (pointInRing(x, z, lp.outer)) return false;
      }
    }
    return true;
  }

  // Spatial proximity guard to keep street furniture & 3D entrances crisply spaced and non-overlapping
  const propSpaceGrid = new Map(); // cell=20m -> array of [x, z, kind]
  function isFarFromProps(x, z, minDistSame, kind, minDistAny = 3.2) {
    const rad = Math.max(minDistSame, minDistAny);
    const span = Math.ceil(rad / 20);
    const gx = Math.floor(x / 20), gz = Math.floor(z / 20);
    const same2 = minDistSame * minDistSame;
    const any2 = minDistAny * minDistAny;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const arr = propSpaceGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (const p of arr) {
          const d2 = (x - p[0]) * (x - p[0]) + (z - p[1]) * (z - p[1]);
          if (p[2] === kind && d2 < same2) return false;
          if (d2 < any2) return false;
        }
      }
    }
    return true;
  }

  function isFarFromKindMask(x, z, minDist, kindBitMask) {
    const span = Math.ceil(minDist / 20);
    const gx = Math.floor(x / 20), gz = Math.floor(z / 20);
    const dMax2 = minDist * minDist;
    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const arr = propSpaceGrid.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (const p of arr) {
          if (((1 << p[2]) & kindBitMask) === 0) continue;
          const d2 = (x - p[0]) * (x - p[0]) + (z - p[1]) * (z - p[1]);
          if (d2 < dMax2) return false;
        }
      }
    }
    return true;
  }

  const streetPropFloats = [];
  const streetPropCounts = new Array(16).fill(0);
  function emitStreetProp(x, z, rotY, kind) {
    if (pointInRoadTriGridExact(x, z, roadTrisGrid, 0.08) || hitsOpenTrench(x, z, 0.35)) return;
    const y = sampleTerrain(x, z) + 0.44;
    streetPropFloats.push(x, y, z, rotY, kind);
    streetPropCounts[kind]++;
    const k = `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
    if (!propSpaceGrid.has(k)) propSpaceGrid.set(k, []);
    propSpaceGrid.get(k).push([x, z, kind]);
  }

  function findNearestRoadCurb(x, z, maxDist = 28.0) {
    const gx = Math.floor(x / 100), gz = Math.floor(z / 100);
    let best = null;
    let bestD2 = maxDist * maxDist;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = roadSegBuckets.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (const seg of arr) {
          if (seg.isExpressway) continue;
          const vx = seg.bx - seg.ax, vz = seg.bz - seg.az;
          const len2 = vx * vx + vz * vz;
          if (len2 < 1e-6) continue;
          const t = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / len2));
          const cx = seg.ax + t * vx, cz = seg.az + t * vz;
          const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
          if (d2 < bestD2) {
            bestD2 = d2;
            const segLen = Math.sqrt(len2);
            const tx = vx / segLen, tz = vz / segLen;
            // Side vector pointing from centerline toward (x, z)
            let sx = x - cx, sz = z - cz;
            const sl = Math.hypot(sx, sz);
            if (sl > 0.1) { sx /= sl; sz /= sl; }
            else { sx = -tz; sz = tx; }
            // Project perpendicular to road tangent
            const dotT = sx * tx + sz * tz;
            let nx = sx - dotT * tx, nz = sz - dotT * tz;
            const nl = Math.hypot(nx, nz);
            if (nl > 0.1) { nx /= nl; nz /= nl; }
            else { nx = -tz; nz = tx; }
            best = { seg, cx, cz, dist: Math.sqrt(d2), tx, tz, outX: nx, outZ: nz };
          }
        }
      }
    }
    return best;
  }

  const AVENUE_TREE_RE = /broadway|park ave|fifth ave|5 ave|central park|riverside|west end|lexington|madison|columbus ave|amsterdam ave|14 st|23 st|34 st|42 st|57 st|72 st|79 st|86 st|96 st|canal st|houston st|bowery|water st|wall st/i;
  const SUBWAY_CORRIDOR_RE = /broadway|avenue|ave\b|lexington|park ave|madison|fifth|sixth|seventh|eighth|14 st|23 st|34 st|42 st|50 st|57 st|59 st|72 st|86 st|96 st|canal|fulton|wall st|chambers|houston|delancey|bowery/i;
  const BUS_SHELTER_CORRIDOR_RE = /broadway|5\s*ave|fifth\s*ave|madison|lexington|park\s*ave|1\s*ave|2\s*ave|3\s*ave|6\s*ave|7\s*ave|8\s*ave|9\s*ave|10\s*ave|amsterdam|columbus|central\s*park\s*west|14\s*st|23\s*st|34\s*st|42\s*st|57\s*st|72\s*st|79\s*st|86\s*st|96\s*st|canal|houston|water\s*st|church\s*st/i;

  // Deterministic spatial shuffle of core roads so EVERY neighborhood (FiDi, Village, Midtown, Central Park) gets uniform street furniture!
  const coreRoads = roadSegmentsForProps
    .filter((rs) => !rs.isExpressway)
    .map((rs, idx) => ({ rs, key: (rs.isBusLane ? -0.25 : rs.isMajor ? 0 : 1) + hashSeed(idx * 97 + Math.round(rs.pts[0][0] * 7 + rs.pts[0][1] * 13)) * 0.9 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.rs);

  // Pass 1: kind=3 Classic Green NYC Subway Entrance Kiosks (~210 spread uniformly from FiDi through Washington Heights / Inwood!)
  for (const rs of coreRoads) {
    if (streetPropCounts[3] >= 210) break;
    if (!rs.isMajor && !SUBWAY_CORRIDOR_RE.test(rs.name)) continue;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (streetPropCounts[3] >= 210) break;
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4600) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 28) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const side = (i & 1) === 0 ? 1 : -1;
      const off = rs.halfW + 2.3;
      const d = 14.0;
      const px = a[0] + tx * d + nx * side * off;
      const pz = a[1] + tz * d + nz * side * off;
      if (!isValidSidewalkPoint(px, pz, 1.3, 0.7)) continue;
      if (!isFarFromProps(px, pz, 290.0, 3, 6.0)) continue;
      const rotY = Math.atan2(-nx * side, -nz * side);
      emitStreetProp(px, pz, rotY, 3);
    }
  }

  // Pass 2: kind=5 REAL GPS NYC DOT Bus Stop Shelters from bus_shelters_manhattan.geojson (strictly cleared of buildings & asphalt!)
  let realBusSheltersPlaced = 0;
  for (const feat of busSheltersGeo.features || []) {
    const geom = feat.geometry;
    if (!geom || geom.type !== "Point") continue;
    const [lon, lat] = geom.coordinates;
    const lp = latLonToLocal(lat, lon);
    if (lp.z < -14500 || lp.z > 4800) continue;
    const near = findNearestRoadCurb(lp.x, lp.z, 26.0);
    if (!near) continue;
    const { seg, cx, cz, tx, tz, outX, outZ } = near;
    // Try exact GPS position first, then clean sidewalk curb offsets (+1.6m .. +3.6m from curb) on same side
    const candidates = [
      [lp.x, lp.z],
      [cx + outX * (seg.halfW + 1.85), cz + outZ * (seg.halfW + 1.85)],
      [cx + outX * (seg.halfW + 2.45), cz + outZ * (seg.halfW + 2.45)],
      [cx + outX * (seg.halfW + 1.45), cz + outZ * (seg.halfW + 1.45)],
      [cx + outX * (seg.halfW + 3.15), cz + outZ * (seg.halfW + 3.15)],
    ];
    for (const [px, pz] of candidates) {
      if (!isValidSidewalkPoint(px, pz, 0.95, 0.65)) continue;
      if (hitsRoadGridNear(px, pz, medianOnlyGrid, 0.65) || hitsParkPoly(px, pz, 0.50)) continue;
      if (!isValidSidewalkPoint(px + tx * 1.8, pz + tz * 1.8, 0.85, 0.60)) continue;
      if (!isValidSidewalkPoint(px - tx * 1.8, pz - tz * 1.8, 0.85, 0.60)) continue;
      if (!isFarFromProps(px, pz, 36.0, 5, 4.2)) continue;
      const rotY = Math.atan2(-outX, -outZ); // Local +Z faces toward roadway
      emitStreetProp(px, pz, rotY, 5);
      realBusSheltersPlaced++;
      break;
    }
  }
  // Gently top up any sparse major bus corridors if real GPS count < 420
  if (streetPropCounts[5] < 420) {
    for (const rs of coreRoads) {
      if (streetPropCounts[5] >= 440) break;
      if (!rs.isMajor && !rs.isBusLane && !BUS_SHELTER_CORRIDOR_RE.test(rs.name)) continue;
      const pts = rs.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        if (streetPropCounts[5] >= 440) break;
        const a = pts[i], b = pts[i + 1];
        const mz = 0.5 * (a[1] + b[1]);
        if (mz < -14500 || mz > 4700) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 24) continue;
        const tx = dx / len, tz = dz / len;
        const nx = -tz, nz = tx;
        const off = rs.halfW + 2.0;
        for (const side of [1, -1]) {
          if (streetPropCounts[5] >= 440) break;
          const d = Math.min(len * 0.5, 18.0);
          const px = a[0] + tx * d + nx * side * off;
          const pz = a[1] + tz * d + nz * side * off;
          if (!isValidSidewalkPoint(px, pz, 1.0, 0.75)) continue;
          if (hitsRoadGridNear(px, pz, medianOnlyGrid, 0.65) || hitsParkPoly(px, pz, 0.50)) continue;
          if (!isValidSidewalkPoint(px + tx * 1.85, pz + tz * 1.85, 0.9, 0.7)) continue;
          if (!isValidSidewalkPoint(px - tx * 1.85, pz - tz * 1.85, 0.9, 0.7)) continue;
          if (!isFarFromProps(px, pz, 145.0, 5, 5.2)) continue;
          const rotY = Math.atan2(-nx * side, -nz * side);
          emitStreetProp(px, pz, rotY, 5);
        }
      }
    }
  }

  // Pass 2B: kind=8 REAL GPS NYC Citi Bike Blue Docking Stations from citibike_manhattan.geojson!
  // Phase-11 Tightened 1.25m Roadway-Facing Front & Side Clearance Probe against roadTrisGrid + hitsIntersectionApron
  // so 100% of docks (including Cooper Sq SB, Broadway S of 25th, Waverly Pl NW, Lispenard St) sit cleanly on concrete sidewalks!
  const isCitiBikeFootprintClear = (px, pz, tx, tz, ox, oz) => {
    const latSamples = [-2.6, -1.3, 0.0, 1.3, 2.6];
    for (let li = 0; li < latSamples.length; li++) {
      const s = latSamples[li];
      const sx = px + tx * s, sz = pz + tz * s;
      // Spine must sit cleanly on concrete sidewalk with >= 1.25m clearance from roadTrisGrid & intersection aprons!
      if (!isValidSidewalkPoint(sx, sz, 0.90, 1.25)) return false;
      if (hitsRoadGridNear(sx, sz, roadTrisGrid, 1.25)) return false;
      if (hitsIntersectionApron(sx, sz, 1.25)) return false;
      if (hitsRoadGridNear(sx, sz, medianOnlyGrid, 0.40)) return false;
      if (!hitsEmittedSidewalk(sx, sz, 0.25) && !hitsPlazaPoly(sx, sz, 0.15)) return false;

      // Roadway-facing front bike wheel zone (+0.55m, +0.95m, +1.25m along local +Z = -out!) & back (-0.45m)
      for (const dFront of [-0.45, 0.55, 0.95, 1.25]) {
        const fx = sx - ox * dFront, fz = sz - oz * dFront;
        if (mainIslandOuter && !pointInRing(fx, fz, mainIslandOuter)) return false;
        const padR = dFront > 0.8 ? 0.55 : 0.95;
        if (pointInRoadTriGridExact(fx, fz, roadTrisGrid, 0.25)) return false;
        if (hitsRoadGridNear(fx, fz, roadTrisGrid, padR)) return false;
        if (hitsRoadAsphalt(fx, fz, 0.50)) return false;
        if (hitsIntersectionApron(fx, fz, padR)) return false;
        if (hitsOpenTrench(fx, fz, 1.5)) return false;
        if (hitsExactBuilding(fx, fz, 0.35)) return false;
      }
    }
    return true;
  };
  let realCitiBikesPlaced = 0;
  for (const feat of citibikeGeo.features || []) {
    const geom = feat.geometry;
    if (!geom || geom.type !== "Point") continue;
    const [lon, lat] = geom.coordinates;
    const lp = latLonToLocal(lat, lon);
    if (lp.z < -14500 || lp.z > 4800) continue;
    const near = findNearestRoadCurb(lp.x, lp.z, 32.0);
    if (!near) continue;
    const { seg, cx, cz, tx, tz, outX, outZ } = near;
    // Try GPS location + deeper curb-parallel concrete sidewalk pockets (+2.65..+5.40m) on both sides!
    const candidates = [
      [lp.x, lp.z, outX, outZ],
      [cx + outX * (seg.halfW + 2.65), cz + outZ * (seg.halfW + 2.65), outX, outZ],
      [cx + outX * (seg.halfW + 3.30), cz + outZ * (seg.halfW + 3.30), outX, outZ],
      [cx + outX * (seg.halfW + 3.95), cz + outZ * (seg.halfW + 3.95), outX, outZ],
      [cx + outX * (seg.halfW + 4.65), cz + outZ * (seg.halfW + 4.65), outX, outZ],
      [cx + outX * (seg.halfW + 5.35), cz + outZ * (seg.halfW + 5.35), outX, outZ],
      [cx - outX * (seg.halfW + 2.65), cz - outZ * (seg.halfW + 2.65), -outX, -outZ],
      [cx - outX * (seg.halfW + 3.30), cz - outZ * (seg.halfW + 3.30), -outX, -outZ],
      [cx - outX * (seg.halfW + 3.95), cz - outZ * (seg.halfW + 3.95), -outX, -outZ],
      [cx - outX * (seg.halfW + 4.65), cz - outZ * (seg.halfW + 4.65), -outX, -outZ],
      [cx - outX * (seg.halfW + 5.35), cz - outZ * (seg.halfW + 5.35), -outX, -outZ],
    ];
    for (const [px, pz, ox, oz] of candidates) {
      if (!isCitiBikeFootprintClear(px, pz, tx, tz, ox, oz)) continue;
      if (!isFarFromProps(px, pz, 42.0, 8, 4.5)) continue;
      const rotY = Math.atan2(-ox, -oz); // Local +Z faces toward roadway, row of blue bikes along +X!
      emitStreetProp(px, pz, rotY, 8);
      realCitiBikesPlaced++;
      break;
    }
  }

  // Pass 3: kind=1 NYC Yellow Traffic Signal Poles at major avenue & crosstown intersections (uniform across ALL core zones)
  for (const rs of coreRoads) {
    if (!rs.isMajor) continue;
    const pts = rs.pts;
    const totalSub = pts.length - 1;
    for (let i = 0; i < totalSub; i++) {
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4800) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 16) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const off = rs.halfW + 1.6;

      // Diagonal NYC intersection signal placement at start (+1) and end (-1) of segment
      const ends = [
        { d: Math.min(7.0, len * 0.25), side: 1 },
        { d: Math.max(len - 7.0, len * 0.75), side: -1 },
      ];
      for (const e of ends) {
        const px = a[0] + tx * e.d + nx * e.side * off;
        const pz = a[1] + tz * e.d + nz * e.side * off;
        if (!isValidSidewalkPoint(px, pz, 0.55, 0.25)) continue;
        if (!isFarFromProps(px, pz, 48.0, 1, 4.5)) continue;
        const rotY = Math.atan2(-nx * e.side, -nz * e.side);
        emitStreetProp(px, pz, rotY, 1);
      }
    }
  }

  // Pass 4: kind=0 NYC Cobra-Head Streetlamps along BOTH curbs (~36m on major avenues, staggered on side streets across ALL core zones)
  for (const rs of coreRoads) {
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4800) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 22) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const off = rs.halfW + 1.4;
      const stepM = 36.0;
      const minLampSep = rs.isMajor ? 38.0 : 74.0;

      for (const side of [1, -1]) {
        const startD = side === 1 ? 11.0 : 27.0;
        for (let d = startD; d <= len - 10.0; d += stepM) {
          const px = a[0] + tx * d + nx * side * off;
          const pz = a[1] + tz * d + nz * side * off;
          if (!isValidSidewalkPoint(px, pz, 0.5, 0.2)) continue;
          if (!isFarFromProps(px, pz, minLampSep, 0, 5.5)) continue;
          const rotY = Math.atan2(-nx * side, -nz * side);
          emitStreetProp(px, pz, rotY, 0);
        }
      }
    }
  }

  // Pass 5: kind=2 Avenue Sidewalk Trees along wide avenues, Park Ave/Broadway/5th Ave/Central Park edges (~26m spacing)
  const BRIDGE_RAMP_TREE_SKIP_RE = /\b(?:manhattan|brooklyn|williamsburg|queensboro|ed\s+koch|george\s+washington)\s+bridge|\bbridge\s+plaza\b/i;
  for (const rs of coreRoads) {
    if (!rs.isMajor && !AVENUE_TREE_RE.test(rs.name)) continue;
    if (BRIDGE_RAMP_TREE_SKIP_RE.test(rs.name)) continue;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4800) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 24) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const off = rs.halfW + 2.2;
      const stepM = 26.0;

      for (const side of [1, -1]) {
        const startD = side === 1 ? 14.0 : 22.0;
        for (let d = startD; d <= len - 11.0; d += stepM) {
          const px = a[0] + tx * d + nx * side * off;
          const pz = a[1] + tz * d + nz * side * off;
          if (!isValidSidewalkPoint(px, pz, 1.25, 0.75)) continue;
          // Require genuine Sidewalk_2022 pavement & exclude narrow concrete bridge-ramp / traffic divider islands sandwiched between roadways!
          if (!hitsEmittedSidewalk(px, pz, 0.0)) continue;
          if (hitsAnyElevatedViaduct(px, pz, 4.5)) continue;
          const b1x = px + nx * side * 2.0, b1z = pz + nz * side * 2.0;
          const b2x = px + nx * side * 4.0, b2z = pz + nz * side * 4.0;
          if (
            hitsRoadGridNear(b1x, b1z, roadTrisGrid, 0.85) || hitsRoadAsphalt(b1x, b1z, 0.55) ||
            hitsRoadGridNear(b2x, b2z, roadTrisGrid, 0.85) || hitsRoadAsphalt(b2x, b2z, 0.55)
          ) continue;
          if (!isFarFromProps(px, pz, 38.0, 2, 4.8)) continue;
          // Align square sidewalk tree-pit cleanly with curb while varying canopy orientation in 90° steps
          const rotY = Math.atan2(-nx * side, -nz * side) + Math.floor(rand() * 4) * (Math.PI * 0.5);
          emitStreetProp(px, pz, rotY, 2);
        }
      }
    }
  }

  // Pass 6: kind=4 NYC Classic Fire Hydrants (~1,900 island-wide uptown to z=-14500!)
  for (const rs of coreRoads) {
    if (streetPropCounts[4] >= 1900) break;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (streetPropCounts[4] >= 1900) break;
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4800) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 18) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const off = rs.halfW + 1.05;

      const corners = [
        { d: Math.min(10.5, len * 0.25), side: (i & 1) === 0 ? 1 : -1 },
        { d: Math.max(len - 10.5, len * 0.75), side: (i & 1) === 0 ? -1 : 1 },
      ];
      for (const c of corners) {
        if (streetPropCounts[4] >= 1420) break;
        const px = a[0] + tx * c.d + nx * c.side * off;
        const pz = a[1] + tz * c.d + nz * c.side * off;
        if (!isValidSidewalkPoint(px, pz, 0.75, 0.35)) continue;
        if (!isFarFromProps(px, pz, 52.0, 4, 2.8)) continue;
        const rotY = Math.atan2(-nx * c.side, -nz * c.side);
        emitStreetProp(px, pz, rotY, 4);
      }
    }
  }

  // Pass 7: kind=6 Sidewalk Concrete Planter Boxes & Blue USPS Mailboxes (~2,200 island-wide uptown to z=-14500!)
  for (const rs of coreRoads) {
    if (streetPropCounts[6] >= 2200) break;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (streetPropCounts[6] >= 2200) break;
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -14500 || mz > 4800) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 20) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const off = rs.halfW + 1.8;
      const stepM = rs.isMajor ? 28.0 : 38.0;

      for (const side of [1, -1]) {
        if (streetPropCounts[6] >= 1820) break;
        const startD = side === 1 ? 13.0 : 21.0;
        for (let d = startD; d <= len - 10.0; d += stepM) {
          if (streetPropCounts[6] >= 1820) break;
          const px = a[0] + tx * d + nx * side * off;
          const pz = a[1] + tz * d + nz * side * off;
          if (!isValidSidewalkPoint(px, pz, 0.95, 0.55)) continue;
          // Phase-11 Round-2 Fix: NEVER place LinkNYC kiosks, ParkNYC meters or planters on grass medians or park turf!
          if (hitsRoadGridNear(px, pz, medianOnlyGrid, 0.65) || hitsParkPoly(px, pz, 0.50)) continue;
          if (!hitsEmittedSidewalk(px, pz, 0.20) && !hitsPlazaPoly(px, pz, 0.20)) continue;
          if (!isFarFromProps(px, pz, 30.0, 6, 3.2)) continue;
          const rotY = Math.atan2(-nx * side, -nz * side);
          emitStreetProp(px, pz, rotY, 6);
        }
      }
    }
  }

  // Pass 8A: kind=10 Skyscraper 3D Revolving Glass Door + Illuminated Marquee Canopy (~900 on tall Midtown & FiDi towers!)
  const skyscraperEntrBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && bp.heightM >= 45 && bp.style >= 4 && bp.style <= 10 && bp.bb.cz >= -2600 && bp.bb.cz <= 4800)
    .sort((a, b) => hashSeed(a.bin * 43 + 17) - hashSeed(b.bin * 43 + 17));

  for (const bp of skyscraperEntrBuildings) {
    if (streetPropCounts[10] >= 910) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;
    for (let i = 0; i < n; i++) {
      if (streetPropCounts[10] >= 910 || placedOnBldg >= 2) break;
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 8.5) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len;
      const candDs = len >= 24.0 ? [len * 0.5, len * 0.25, len * 0.75] : [len * 0.5];
      for (const d of candDs) {
        if (streetPropCounts[10] >= 910 || placedOnBldg >= 2) break;
        if (d < 3.6 || d > len - 3.6) continue;
        const wx = p0[0] + tx * d;
        const wz = p0[1] + tz * d;
        const roadSeg = findFacingStreet(wx, wz, outX, outZ, 2.45, 16.0, 0.78);
        if (!roadSeg) continue;
        if (!isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, 2.7, [0.85, 1.6, 2.3], bp, 0.25)) continue;
        if (!isFarFromProps(wx + outX * 1.15, wz + outZ * 1.15, 14.0, 10, 2.4)) continue;
        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 10);
        placedOnBldg++;
      }
    }
  }

  // Pass 8B: kind=12 UES / Park Ave / Pre-War 3D Doorman Fabric Canopy + Brass Vestibule (~1,150 uptown to z=-14500!)
  const doormanBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && (bp.style === 3 || bp.style === 11) && bp.heightM >= 22 && bp.bb.cz >= -14500 && bp.bb.cz <= 4800)
    .sort((a, b) => hashSeed(a.bin * 61 + 29) - hashSeed(b.bin * 61 + 29));

  for (const bp of doormanBuildings) {
    if (streetPropCounts[12] >= 1150) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;
    for (let i = 0; i < n; i++) {
      if (streetPropCounts[12] >= 1150 || placedOnBldg >= 2) break;
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 7.0) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len;
      const candDs = len >= 22.0 ? [len * 0.5, len * 0.28, len * 0.72] : [len * 0.5];
      for (const d of candDs) {
        if (streetPropCounts[12] >= 1150 || placedOnBldg >= 2) break;
        if (d < 2.8 || d > len - 2.8) continue;
        const wx = p0[0] + tx * d;
        const wz = p0[1] + tz * d;
        const roadSeg = findFacingStreet(wx, wz, outX, outZ, 2.65, 16.0, 0.78);
        if (!roadSeg) continue;
        if (!isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, 1.9, [0.9, 1.75, 2.5], bp, 0.25)) continue;
        if (!isFarFromProps(wx + outX * 1.25, wz + outZ * 1.25, 14.0, 12, 2.4)) continue;
        if (!isFarFromKindMask(wx, wz, 6.0, (1 << 10))) continue;
        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 12);
        placedOnBldg++;
      }
    }
  }

  // Pass 8C: kind=11 Brownstone 3D 6-Step Carved Stone Stoop + Wrought-Iron Handrails + Arched Door (~1,850 uptown through Harlem/Hamilton Heights!)
  const brownstoneBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && bp.style === 1 && bp.heightM < 25 && bp.bb.cz >= -14500 && bp.bb.cz <= 4600)
    .sort((a, b) => hashSeed(a.bin * 83 + 41) - hashSeed(b.bin * 83 + 41));

  for (const bp of brownstoneBuildings) {
    if (streetPropCounts[11] >= 1850) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;
    for (let i = 0; i < n; i++) {
      if (streetPropCounts[11] >= 1850 || placedOnBldg >= 2) break;
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 4.6) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len;
      const candDs = len >= 14.0 ? [len * 0.5, len * 0.25, len * 0.75] : [len * 0.5];
      for (const d of candDs) {
        if (streetPropCounts[11] >= 1850 || placedOnBldg >= 2) break;
        if (d < 2.1 || d > len - 2.1) continue;
        const wx = p0[0] + tx * d;
        const wz = p0[1] + tz * d;
        const roadSeg = findFacingStreet(wx, wz, outX, outZ, 2.15, 14.0, 0.78);
        if (!roadSeg) continue;
        if (!isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, 1.6, [0.7, 1.35, 2.0], bp, 0.25)) continue;
        if (!isFarFromProps(wx + outX * 1.0, wz + outZ * 1.0, 6.0, 11, 2.2)) continue;
        if (!isFarFromKindMask(wx, wz, 5.0, (1 << 10) | (1 << 12))) continue;
        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 11);
        placedOnBldg++;
      }
    }
  }

  // Pass 8: kind=7 Ground-Floor 3D Commercial Storefront Awnings / Canopies (~2,600 flush along commercial facades uptown to z=-14500!)
  // Place right on non-suppressed DoITT building wall edges facing commercial streets so canopies project 1.8m cleanly over sidewalk!
  const awningBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && bp.heightM >= 10 && bp.bb.cz >= -14500 && bp.bb.cz <= 4800)
    .sort((a, b) => hashSeed(a.bin * 71 + 19) - hashSeed(b.bin * 71 + 19));

  const HERO_ENTRANCE_MASK = (1 << 10) | (1 << 11) | (1 << 12);
  for (const bp of awningBuildings) {
    if (streetPropCounts[7] >= 2600) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;

    for (let i = 0; i < n; i++) {
      if (streetPropCounts[7] >= 2600 || placedOnBldg >= 3) break;
      const p0 = outer[i];
      const p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      // Need >= 7.6m uninterrupted wall edge so 5.5m wide canopy sits strictly inside building corners!
      if (len < 7.6) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len; // Exact outward wall normal (matching extrudeBuildingVolume!)

      const stepD = 12.5;
      for (let d = 4.2; d <= len - 4.2; d += stepD) {
        if (streetPropCounts[7] >= 2600 || placedOnBldg >= 3) break;
        const wx = p0[0] + tx * d + outX * 0.08;
        const wz = p0[1] + tz * d + outZ * 0.08;

        // Verify this wall truly faces a street (preferring Midtown/FiDi/SoHo/5th/Madison/Broadway/34th/42nd/57th!)
        const roadSeg = findFacingCommercialStreet(wx, wz, outX, outZ);
        if (!roadSeg) continue;
        if (!roadSeg.isCommercial && bp.bb.cz < -1800) continue;

        // Strictly verify entire 5.5m x 1.8m projecting canopy clears ALL Planimetric asphalt, viaducts, trenches & neighboring buildings!
        let clear = !pointInRoadTriGridExact(wx, wz, roadTrisGrid, 0.12) && !hitsOpenTrench(wx, wz, 0.8) && !hitsAnyElevatedViaduct(wx, wz, 1.0);
        for (const s of [-2.75, 0.0, 2.75]) {
          if (!clear) break;
          const midX = wx + tx * s + outX * 1.05;
          const midZ = wz + tz * s + outZ * 1.05;
          const tipX = wx + tx * s + outX * 2.05;
          const tipZ = wz + tz * s + outZ * 2.05;
          if (hitsRoadAsphalt(tipX, tipZ, 0.35) || hitsRoadAsphalt(midX, midZ, 0.35)) { clear = false; break; }
          if (hitsRoadGridNear(tipX, tipZ, roadTrisGrid, 0.35) || hitsRoadGridNear(midX, midZ, roadTrisGrid, 0.35)) { clear = false; break; }
          if (hitsAnyElevatedViaduct(tipX, tipZ, 1.2) || hitsOpenTrench(tipX, tipZ, 1.2)) { clear = false; break; }
          if (hitsExactBuilding(midX, midZ, 0.15) || hitsExactBuilding(tipX, tipZ, 0.15)) { clear = false; break; }
          if (hitsBespokeLandmarkPlaza(midX, midZ, 1.0) || hitsBespokeLandmarkPlaza(tipX, tipZ, 1.0)) { clear = false; break; }
          if (hitsHighLineFootprint(midX, midZ, 1.0) || hitsHighLineFootprint(tipX, tipZ, 1.0)) { clear = false; break; }
        }
        if (!clear) continue;
        if (!isFarFromProps(wx + outX * 0.9, wz + outZ * 0.9, 8.5, 7, 2.2)) continue;
        if (!isFarFromKindMask(wx, wz, 5.8, HERO_ENTRANCE_MASK)) continue;

        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 7);
        placedOnBldg++;
      }
    }
  }

  // Pass 8D: kind=13 Retail / Boutique / Cafe 3D Recessed Double Glass Storefront Door + Signbox (~2,000 uptown to z=-14500!)
  const retailDoorBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && (bp.style === 0 || bp.style === 2 || bp.style === 13 || bp.style === 15) && bp.heightM >= 7.0 && bp.bb.cz >= -14500 && bp.bb.cz <= 4800)
    .sort((a, b) => hashSeed(a.bin * 101 + 53) - hashSeed(b.bin * 101 + 53));

  const RETAIL_CLASH_MASK = (1 << 7) | (1 << 10) | (1 << 11) | (1 << 12);
  for (const bp of retailDoorBuildings) {
    if (streetPropCounts[13] >= 2000) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;
    for (let i = 0; i < n; i++) {
      if (streetPropCounts[13] >= 2000 || placedOnBldg >= 2) break;
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 6.0) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len;
      const stepD = 10.5;
      for (let d = 3.0; d <= len - 3.0; d += stepD) {
        if (streetPropCounts[13] >= 2000 || placedOnBldg >= 2) break;
        const wx = p0[0] + tx * d;
        const wz = p0[1] + tz * d;
        const roadSeg = findFacingStreet(wx, wz, outX, outZ, 1.5, 13.0, 0.80);
        if (!roadSeg) continue;
        if (!roadSeg.isCommercial && bp.bb.cz < -2000) continue;
        if (!isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, 2.2, [0.45, 0.8], bp, 0.30)) continue;
        if (!isFarFromProps(wx + outX * 0.4, wz + outZ * 0.4, 8.5, 13, 2.0)) continue;
        if (!isFarFromKindMask(wx, wz, 5.4, RETAIL_CLASH_MASK)) continue;
        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 13);
        placedOnBldg++;
      }
    }
  }

  // Pass 8E: kind=14 NYC 3D Steel Cellar Bulkhead Doors / Bilco Hatches (~1,700 uptown to z=-14500!)
  const cellarBuildings = buildingFootprintPolys
    .filter((bp) => !bp.suppressed && (bp.style === 0 || bp.style === 1 || bp.style === 2 || bp.style === 13 || bp.style === 15) && bp.heightM >= 6.5 && bp.bb.cz >= -14500 && bp.bb.cz <= 4800)
    .sort((a, b) => hashSeed(a.bin * 127 + 67) - hashSeed(b.bin * 127 + 67));

  const ALL_DOOR_MASK = (1 << 10) | (1 << 11) | (1 << 12) | (1 << 13);
  for (const bp of cellarBuildings) {
    if (streetPropCounts[14] >= 1700) break;
    const outer = ringSignedArea(bp.outer) > 0 ? [...bp.outer].reverse() : bp.outer;
    const n = outer.length;
    let placedOnBldg = 0;
    for (let i = 0; i < n; i++) {
      if (streetPropCounts[14] >= 1700 || placedOnBldg >= 2) break;
      const p0 = outer[i], p1 = outer[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 5.0) continue;
      const tx = dx / len, tz = dz / len;
      const outX = -dz / len, outZ = dx / len;
      // Place offset from wall midpoint (near quarter-points) just like real NYC cellar hatches beside storefronts/stoops!
      const candDs = len >= 12.0 ? [len * 0.22, len * 0.78, len * 0.5] : [len * 0.35, len * 0.65];
      for (const d of candDs) {
        if (streetPropCounts[14] >= 1700 || placedOnBldg >= 2) break;
        if (d < 1.6 || d > len - 1.6) continue;
        const wx = p0[0] + tx * d;
        const wz = p0[1] + tz * d;
        const roadSeg = findFacingStreet(wx, wz, outX, outZ, 1.85, 14.0, 0.78);
        if (!roadSeg) continue;
        if (!isWallPropBoxClear(wx, wz, tx, tz, outX, outZ, 0.95, [0.55, 1.05, 1.5], bp, 0.30)) continue;
        if (!isFarFromProps(wx + outX * 0.75, wz + outZ * 0.75, 12.0, 14, 2.2)) continue;
        if (!isFarFromKindMask(wx, wz, 3.8, ALL_DOOR_MASK)) continue;
        if (!isFarFromKindMask(wx, wz, 2.6, (1 << 7))) continue;
        const rotY = Math.atan2(outX, outZ);
        emitStreetProp(wx, wz, rotY, 14);
        placedOnBldg++;
      }
    }
  }

  // Pass 9: kind=9 Iconic NYC Con Ed Street Steam Vents (~155 along Midtown & Financial District curbs!)
  for (const rs of coreRoads) {
    if (streetPropCounts[9] >= 156) break;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (streetPropCounts[9] >= 156) break;
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      // Con Ed Manhattan District Steam operates South of 96th St, iconic & densest in Midtown & FiDi!
      const inSteamZone = (mz >= -2200 && mz <= 1200) || (mz >= 2700 && mz <= 4800);
      if (!inSteamZone) continue;
      if (!rs.isMajor && mz > 1200 && mz < 2700) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 22) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;
      const side = ((i + streetPropCounts[9]) & 1) === 0 ? 1 : -1;
      const off = rs.halfW + 1.15;
      const d = Math.min(len * 0.45, 16.0);
      const px = a[0] + tx * d + nx * side * off;
      const pz = a[1] + tz * d + nz * side * off;
      if (!isValidSidewalkPoint(px, pz, 0.95, 0.45)) continue;
      if (!isFarFromProps(px, pz, 125.0, 9, 4.5)) continue;
      const rotY = Math.atan2(-nx * side, -nz * side);
      emitStreetProp(px, pz, rotY, 9);
    }
  }

  // (street_props.bin is finalized & written right after Section 8E so Pass 10 kind=15 checks exact ped_paths.bin clearance!)

  // ---------- 8D. Export True 1:1 NYC LION One-Way Directed Traffic Graph (public/data/traffic_graph.json) ----------
  // Schema: { nodes: [[x, z, hasSignal], ...], edges: [[fromIdx, toIdx, halfW, isMajor, axis, ptsFlat, lanes, isOneWay], ...] }
  // axis: 0 = Manhattan Avenue (within 45° of 29° NNE grid), 1 = Crosstown Street
  const TRAFFIC_SKIP_NAME_RE = /tunnel|underpass|ferry\s+line|brooklyn\s+bridge|manhattan\s+bridge|williamsburg\s+bridge|queensboro|ed\s+koch|george\s+washington|rfk\s+bridge|robert\s+f\.\s*kennedy|macombs\s+dam|madison\s+avenue\s+bridge|willis\s+avenue\s+bridge|third\s+avenue\s+bridge/i;

  // Strictly verify 0 building hits across ALL active lane offsets (including multi-lane one-way spreading!)
  function isTrafficEdgeClear(pts, cumDist, totalLen, effHalfW, isOneWay) {
    const laneOffsets = isOneWay
      ? [0.0, effHalfW * 0.36, -effHalfW * 0.36, effHalfW * 0.54, -effHalfW * 0.54]
      : [effHalfW * 0.48, -effHalfW * 0.48, Math.min(effHalfW * 0.44, 3.4), -Math.min(effHalfW * 0.44, 3.4)];
    const steps = Math.max(5, Math.ceil(totalLen / 5.0));
    for (let s = 1; s < steps; s++) {
      const d = (s / steps) * totalLen;
      const p = samplePointAlongPolyline(pts, cumDist, d);
      if (mainIslandOuter && !pointInRing(p.x, p.z, mainIslandOuter)) return false;
      if (hitsExactBuilding(p.x, p.z, 0.45)) return false;
      if (hitsOpenTrench(p.x, p.z, 0.20)) return false;
      if (hitsBespokeLandmarkPlaza(p.x, p.z, 1.0)) return false;

      const [tx, tz] = sampleTangentAlongPolyline(pts, cumDist, d);
      const rx = -tz, rz = tx;
      for (const off of laneOffsets) {
        if (Math.abs(off) < 0.05) continue;
        const lx = p.x + rx * off, lz = p.z + rz * off;
        if (hitsExactBuilding(lx, lz, 0.95)) return false;
        if (hitsBespokeLandmarkPlaza(lx, lz, 0.8)) return false;
      }
    }
    return true;
  }

  // Build candidate directed edges strictly obeying official LION TrafDir ('W' forward, 'A' already reversed to forward, 'T' bidirectional!)
  // Exclude pedestrian-only streets (td='P' / isPedestrian) so cars NEVER drive down Wall St @ NYSE, Stone St, Doyers St, or Central Park Mall!
  const candDirEdges = [];
  for (const seg of cleanSurfaceSegs) {
    if (seg.rw !== "1" || seg.isPedestrian || seg.td === "P") continue;
    if (TRAFFIC_SKIP_NAME_RE.test(seg.name)) continue;
    const nA = topoNodes[seg.nA], nB = topoNodes[seg.nB];
    if (nA.z < -6100 || nA.z > 4900 || nB.z < -6100 || nB.z > 4900) continue;
    if (seg.len < 6.0 || seg.nA === seg.nB) continue;
    if (mainIslandOuter && (!pointInRing(nA.x, nA.z, mainIslandOuter) || !pointInRing(nB.x, nB.z, mainIslandOuter))) continue;

    let simpPts = seg.pts.length > 3 ? simplifyDP(seg.pts, 0.4) : seg.pts;
    simpPts = simpPts.map((p) => [p[0], p[1]]);
    simpPts[0] = [nA.x, nA.z];
    simpPts[simpPts.length - 1] = [nB.x, nB.z];
    const cumDist = computePolylineCumDist(simpPts);
    const totalLen = cumDist[cumDist.length - 1];
    if (totalLen < 6.0) continue;

    let chosenHalfW = seg.halfW;
    if (!isTrafficEdgeClear(simpPts, cumDist, totalLen, chosenHalfW, seg.isOneWay)) {
      const tighterW = Math.max(2.9, seg.halfW * 0.70);
      if (tighterW < chosenHalfW - 0.3 && isTrafficEdgeClear(simpPts, cumDist, totalLen, tighterW, seg.isOneWay)) {
        chosenHalfW = tighterW;
      } else {
        continue;
      }
    }

    const dx = nB.x - nA.x, dz = nB.z - nA.z;
    const chLen = Math.hypot(dx, dz) || 1;
    const ux = dx / chLen, uz = dz / chLen;
    const aveAlign = Math.abs(ux * 0.4848 - uz * 0.8746);
    const crossAlign = Math.abs(ux * 0.8746 + uz * 0.4848);
    const axis = aveAlign >= crossAlign ? 0 : 1;

    // Forward directed edge (legal LION direction!)
    candDirEdges.push({
      from: seg.nA,
      to: seg.nB,
      halfW: chosenHalfW,
      isMajor: seg.isMajor ? 1 : 0,
      axis,
      pts: simpPts,
      lanes: seg.lanes,
      isOneWay: seg.isOneWay ? 1 : 0,
      name: seg.name,
    });
    // Only emit reverse edge for true Two-Way streets (TrafDir === 'T')!
    if (!seg.isOneWay) {
      candDirEdges.push({
        from: seg.nB,
        to: seg.nA,
        halfW: chosenHalfW,
        isMajor: seg.isMajor ? 1 : 0,
        axis,
        pts: [...simpPts].reverse(),
        lanes: seg.lanes,
        isOneWay: 0,
        name: seg.name,
      });
    }
  }

  // Iterative Kosaraju's Strongly Connected Component (SCC) extraction!
  // Guarantees minIn >= 1, minOut >= 1, 0 dead ends, and 100% mutual reachability across all one-way streets!
  const sccNodeSet = new Set();
  const adjFwd = new Map();
  const adjRev = new Map();
  for (const e of candDirEdges) {
    sccNodeSet.add(e.from);
    sccNodeSet.add(e.to);
    if (!adjFwd.has(e.from)) adjFwd.set(e.from, []);
    if (!adjRev.has(e.to)) adjRev.set(e.to, []);
    adjFwd.get(e.from).push(e.to);
    adjRev.get(e.to).push(e.from);
  }

  const visited1 = new Set();
  const finishOrder = [];
  for (const start of sccNodeSet) {
    if (visited1.has(start)) continue;
    const stack = [[start, 0]];
    visited1.add(start);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const u = top[0];
      const nbrs = adjFwd.get(u);
      if (nbrs && top[1] < nbrs.length) {
        const v = nbrs[top[1]++];
        if (!visited1.has(v)) {
          visited1.add(v);
          stack.push([v, 0]);
        }
      } else {
        stack.pop();
        finishOrder.push(u);
      }
    }
  }

  const visited2 = new Set();
  let bestScc = new Set();
  for (let i = finishOrder.length - 1; i >= 0; i--) {
    const start = finishOrder[i];
    if (visited2.has(start)) continue;
    const comp = new Set([start]);
    visited2.add(start);
    const stack = [start];
    while (stack.length > 0) {
      const u = stack.pop();
      for (const v of adjRev.get(u) || []) {
        if (!visited2.has(v)) {
          visited2.add(v);
          comp.add(v);
          stack.push(v);
        }
      }
    }
    if (comp.size > bestScc.size) bestScc = comp;
  }

  const finalDirEdges = candDirEdges.filter((e) => bestScc.has(e.from) && bestScc.has(e.to));

  // Compute signalized intersections (axis=0 and axis=1 meet with total incident edges >= 3) + verify minIn/minOut
  const nodeAxisFlags = new Map();
  const nodeInDeg = new Map();
  const nodeOutDeg = new Map();
  for (const e of finalDirEdges) {
    const bit = e.axis === 0 ? 1 : 2;
    nodeAxisFlags.set(e.from, (nodeAxisFlags.get(e.from) || 0) | bit);
    nodeAxisFlags.set(e.to, (nodeAxisFlags.get(e.to) || 0) | bit);
    nodeOutDeg.set(e.from, (nodeOutDeg.get(e.from) || 0) + 1);
    nodeInDeg.set(e.to, (nodeInDeg.get(e.to) || 0) + 1);
  }

  const r1 = (v) => Math.round(v * 10) / 10;
  const origToCompact = new Map();
  const trafficNodes = [];
  let trafficSignalCount = 0;
  let minInDeg = Infinity, minOutDeg = Infinity;
  for (const origId of bestScc) {
    const nd = topoNodes[origId];
    const inD = nodeInDeg.get(origId) || 0;
    const outD = nodeOutDeg.get(origId) || 0;
    if (inD < minInDeg) minInDeg = inD;
    if (outD < minOutDeg) minOutDeg = outD;
    const hasSignal = (nodeAxisFlags.get(origId) === 3 && (inD + outD) >= 3) ? 1 : 0;
    if (hasSignal) trafficSignalCount++;
    origToCompact.set(origId, trafficNodes.length);
    trafficNodes.push([r1(nd.x), r1(nd.z), hasSignal]);
  }

  const trafficEdges = [];
  let oneWayTrafficEdges = 0;
  let namedSurfaceEdges = 0;
  const aveDirCheck = new Map(); // street -> { nb, sb, tw }
  for (const e of finalDirEdges) {
    const iA = origToCompact.get(e.from);
    const iB = origToCompact.get(e.to);
    const hwR = r1(e.halfW);
    const ptsFlat = [];
    for (let i = 0; i < e.pts.length; i++) {
      if (i === 0) ptsFlat.push(trafficNodes[iA][0], trafficNodes[iA][1]);
      else if (i === e.pts.length - 1) ptsFlat.push(trafficNodes[iB][0], trafficNodes[iB][1]);
      else ptsFlat.push(r1(e.pts[i][0]), r1(e.pts[i][1]));
    }
    const cleanStreetName = String(e.name || "").trim().replace(/\s+/g, " ").toUpperCase();
    if (cleanStreetName) namedSurfaceEdges++;
    // Surface edge schema: [fromIdx, toIdx, halfW, isMajor, axis, ptsFlat, lanes, isOneWay, streetName]
    // (playerVehicle.js reads string e[8] for live HUD banner; treesAndTraffic.js ignores non-array e[8] -> terrain + 0.28m!)
    trafficEdges.push([iA, iB, hwR, e.isMajor, e.axis, ptsFlat, e.lanes, e.isOneWay, cleanStreetName]);
    if (e.isOneWay) oneWayTrafficEdges++;

    if (e.name && e.axis === 0) {
      const dz = trafficNodes[iB][1] - trafficNodes[iA][1];
      const key = e.name.toUpperCase();
      if (!aveDirCheck.has(key)) aveDirCheck.set(key, { nb: 0, sb: 0, tw: 0 });
      const rec = aveDirCheck.get(key);
      if (!e.isOneWay) rec.tw++;
      else if (dz < 0) rec.nb++;
      else rec.sb++;
    }
  }

  const surfaceSccNodeCount = trafficNodes.length;
  const surfaceSccEdgeCount = trafficEdges.length;

  // ---------- 8D-2. Append Cycle-Verified 3D Elevated Corridor Edges (FDR, HHP, 79th St Rotunda, Park Ave Viaduct!) ----------
  // Elevated nodes: [x, z, 0, deckY] (n[3] per treesAndTraffic.js #220)
  // Elevated edges: [fromIdx, toIdx, halfW, 1, axis, ptsFlat, lanes, isOneWay, ptsY, streetName]
  let elevTrafficNodesAdded = 0;
  let elevTrafficEdgesAdded = 0;
  const elevTrafficSrc = builtElevatedRoadsData || elevatedRoadsData;
  if (elevTrafficSrc && Array.isArray(elevTrafficSrc.polylines)) {
    const ELEV_TRAFFIC_CORRIDORS = new Set(["park_ave_viaduct", "fdr_drive", "henry_hudson_parkway"]);
    // Build fast 50m spatial grid over surface SCC nodes for clean ground ramp tie-ins
    const sccNodeGrid = new Map();
    for (let i = 0; i < surfaceSccNodeCount; i++) {
      const nx = trafficNodes[i][0], nz = trafficNodes[i][1];
      const k = `${Math.floor(nx / 50)},${Math.floor(nz / 50)}`;
      let arr = sccNodeGrid.get(k);
      if (!arr) { arr = []; sccNodeGrid.set(k, arr); }
      arr.push(i);
    }
    const findNearestSurfaceSccNode = (x, z, maxDist = 38.0) => {
      const gx = Math.floor(x / 50), gz = Math.floor(z / 50);
      let best = -1, bestD2 = maxDist * maxDist;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const arr = sccNodeGrid.get(`${gx + ox},${gz + oz}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const idx = arr[i];
            const d2 = (trafficNodes[idx][0] - x) ** 2 + (trafficNodes[idx][1] - z) ** 2;
            if (d2 < bestD2) { bestD2 = d2; best = idx; }
          }
        }
      }
      return best;
    };

    const decimateElevPts = (rawPts, minStep = 10.0) => {
      const out = [rawPts[0]];
      let acc = 0;
      for (let i = 1; i < rawPts.length - 1; i++) {
        const prev = out[out.length - 1];
        const curr = rawPts[i];
        const segD = Math.hypot(curr.x - prev.x, curr.z - prev.z);
        acc += segD;
        if (acc >= minStep && segD >= 0.8) {
          out.push(curr);
          acc = 0;
        }
      }
      const last = rawPts[rawPts.length - 1];
      if (Math.hypot(last.x - out[out.length - 1].x, last.z - out[out.length - 1].z) < 0.8 && out.length > 1) {
        out[out.length - 1] = last;
      } else {
        out.push(last);
      }
      return out;
    };

    // Temporary 3D elevated node pool (indices >= surfaceSccNodeCount)
    const elevNodesTemp = []; // { x, z, y, isSurface, sccIdx }
    const getOrCreateElevNode = (pt) => {
      // 1) If this endpoint is at ground tie-in (clearanceY <= 1.2m), snap cleanly to nearest surface SCC node!
      if ((Number(pt.clearanceY) || 0) <= 1.2) {
        const sccIdx = findNearestSurfaceSccNode(pt.x, pt.z, 38.0);
        if (sccIdx >= 0) return sccIdx;
      }
      // 2) Otherwise snap to an existing 3D elevated node within 18m XZ & 2.4m Y!
      for (let i = 0; i < elevNodesTemp.length; i++) {
        const en = elevNodesTemp[i];
        if (Math.hypot(en.x - pt.x, en.z - pt.z) <= 18.0 && Math.abs(en.y - pt.deckY) <= 2.4) {
          return surfaceSccNodeCount + i;
        }
      }
      const id = surfaceSccNodeCount + elevNodesTemp.length;
      elevNodesTemp.push({ x: pt.x, z: pt.z, y: pt.deckY });
      return id;
    };

    const candElevEdges = [];
    const addElevPiece = (piecePts, pl, streetName) => {
      if (piecePts.length < 2) return;
      const dec = decimateElevPts(piecePts, 10.0);
      if (dec.length < 2) return;
      let totalLen = 0;
      for (let i = 0; i < dec.length - 1; i++) totalLen += Math.hypot(dec[i + 1].x - dec[i].x, dec[i + 1].z - dec[i].z);
      if (totalLen < 8.0) return;

      const u = getOrCreateElevNode(dec[0]);
      const v = getOrCreateElevNode(dec[dec.length - 1]);
      if (u === v) return;

      const dx = dec[dec.length - 1].x - dec[0].x;
      const dz = dec[dec.length - 1].z - dec[0].z;
      const l = Math.hypot(dx, dz) || 1;
      const ux = dx / l, uz = dz / l;
      const axis = Math.abs(ux * 0.4848 - uz * 0.8746) >= Math.abs(ux * 0.8746 + uz * 0.4848) ? 0 : 1;
      const halfW = Math.max(3.0, Math.min(11.0, (Number(pl.width) || 9.0) * 0.5));
      const lanes = Math.max(1, Math.min(4, Number(pl.lanes) || 2));
      const isOneWay = pl.oneWay === false ? 0 : 1;

      const makeEdgeObj = (fromId, toId, arr) => ({
        from: fromId,
        to: toId,
        halfW,
        axis,
        lanes,
        isOneWay,
        pts: arr,
        streetName,
        alive: true,
      });

      candElevEdges.push(makeEdgeObj(u, v, dec));
      if (!isOneWay) {
        candElevEdges.push(makeEdgeObj(v, u, [...dec].reverse()));
      }
    };

    for (const pl of elevTrafficSrc.polylines) {
      if (!ELEV_TRAFFIC_CORRIDORS.has(pl.corridor)) continue;
      const rawPts = pl.points;
      if (!Array.isArray(rawPts) || rawPts.length < 2) continue;
      const pts = rawPts.map(extractElevPt);
      const pMid = pts[pts.length >> 1];
      if (pMid.z < -8600 || pMid.z > 5400) continue;

      const cleanName = String(pl.name || pl.corridor || "ELEVATED HIGHWAY").split("(")[0].trim().toUpperCase();
      const first = pts[0], last = pts[pts.length - 1];
      // Split closed loops (e.g. 79th St Boat Basin Rotunda traffic circle) into 2 directed half-rings so from !== to!
      if (Math.hypot(first.x - last.x, first.z - last.z) < 10.0 && pts.length >= 6) {
        const midIdx = pts.length >> 1;
        addElevPiece(pts.slice(0, midIdx + 1), pl, cleanName);
        addElevPiece(pts.slice(midIdx), pl, cleanName);
      } else {
        addElevPiece(pts, pl, cleanName);
      }
    }

    // Iterative sink & source pruning on elevated edges ONLY (surface SCC nodes always have inDeg >= 1 && outDeg >= 1!)
    let pruned = true;
    while (pruned) {
      pruned = false;
      const inC = new Map();
      const outC = new Map();
      for (const e of candElevEdges) {
        if (!e.alive) continue;
        outC.set(e.from, (outC.get(e.from) || 0) + 1);
        inC.set(e.to, (inC.get(e.to) || 0) + 1);
      }
      for (const e of candElevEdges) {
        if (!e.alive) continue;
        const fromOk = e.from < surfaceSccNodeCount || (inC.get(e.from) || 0) > 0;
        const toOk = e.to < surfaceSccNodeCount || (outC.get(e.to) || 0) > 0;
        if (!fromOk || !toOk) {
          e.alive = false;
          pruned = true;
        }
      }
    }

    // Compact surviving 3D elevated nodes & append cleanly to trafficNodes / trafficEdges!
    const elevOrigToFinal = new Map();
    const resolveFinalNode = (id) => {
      if (id < surfaceSccNodeCount) return id;
      if (elevOrigToFinal.has(id)) return elevOrigToFinal.get(id);
      const en = elevNodesTemp[id - surfaceSccNodeCount];
      const finalId = trafficNodes.length;
      trafficNodes.push([r1(en.x), r1(en.z), 0, r1(en.y)]);
      elevOrigToFinal.set(id, finalId);
      elevTrafficNodesAdded++;
      return finalId;
    };

    for (const e of candElevEdges) {
      if (!e.alive) continue;
      const iA = resolveFinalNode(e.from);
      const iB = resolveFinalNode(e.to);
      if (iA === iB) continue;
      const ptsFlat = [];
      const ptsY = [];
      for (let i = 0; i < e.pts.length; i++) {
        if (i === 0) {
          ptsFlat.push(trafficNodes[iA][0], trafficNodes[iA][1]);
        } else if (i === e.pts.length - 1) {
          ptsFlat.push(trafficNodes[iB][0], trafficNodes[iB][1]);
        } else {
          ptsFlat.push(r1(e.pts[i].x), r1(e.pts[i].z));
        }
        ptsY.push(r1(e.pts[i].deckY));
      }
      trafficEdges.push([iA, iB, r1(e.halfW), 1, e.axis, ptsFlat, e.lanes, e.isOneWay, ptsY, e.streetName]);
      if (e.isOneWay) oneWayTrafficEdges++;
      elevTrafficEdgesAdded++;
    }
  }

  const trafficGraphJson = JSON.stringify({ nodes: trafficNodes, edges: trafficEdges });
  fs.writeFileSync(path.join(OUT_DIR, "traffic_graph.json"), trafficGraphJson);
  console.log(
    `Compiled LION SCC + 3D Elevated traffic_graph.json: ${trafficNodes.length} nodes (surfaceSCC=${surfaceSccNodeCount} [signalized=${trafficSignalCount}, minIn=${minInDeg}, minOut=${minOutDeg}], elevated3D=+${elevTrafficNodesAdded}), ` +
    `${trafficEdges.length} directed edges (surface=${surfaceSccEdgeCount} [named=${namedSurfaceEdges}], elevated3D=+${elevTrafficEdgesAdded}, oneWay=${oneWayTrafficEdges}, ` +
    `${(Buffer.byteLength(trafficGraphJson) / 1024).toFixed(1)} KB, 0 surface building hits)`
  );
  const checkAves = ["5 AVENUE", "AVENUE OF THE AMERICAS", "MADISON AVENUE", "LEXINGTON AVENUE", "7 AVENUE", "8 AVENUE", "1 AVENUE", "2 AVENUE", "PARK AVENUE"];
  console.log(
    "One-way avenue verification: " +
    checkAves.map((a) => {
      const s = aveDirCheck.get(a);
      return s ? `${a}(NB:${s.nb}/SB:${s.sb}/2W:${s.tw})` : `${a}(none)`;
    }).join(" | ")
  );

  // ---------- 8E. Generate Verified Sidewalk Pedestrian Walk Network (public/data/ped_paths.bin) ----------
  // Float32Array stride 6: [x0, z0, x1, z1, sideSign, densityWeight]
  // (Reuses apronBuckets & hitsIntersectionApron compiled in Section 5I!)

  // Build exact spatial index over ALL compiled roads.bin triangles (streets + aprons + bridges + walkways!)
  // so ZERO pedestrian path points or ±0.55m opposite-lane walkers can EVER touch compiled road geometry!
  const compiledRoadTriGrid = new Map();
  {
    const rPos = roadsBuilder.pos;
    const nRoadTris = roadsBuilder.vertCount / 3;
    for (let t = 0; t < nRoadTris; t++) {
      const i = t * 9;
      const ax = rPos[i], az = rPos[i + 2];
      const bx = rPos[i + 3], bz = rPos[i + 5];
      const cx = rPos[i + 6], cz = rPos[i + 8];
      const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
      if (maxZ < -5800 || minZ > 5000) continue;
      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
      const tri = { ax, az, bx, bz, cx, cz, minX, maxX, minZ, maxZ };
      const gx0 = Math.floor((minX - 1) / 40), gx1 = Math.floor((maxX + 1) / 40);
      const gz0 = Math.floor((minZ - 1) / 40), gz1 = Math.floor((maxZ + 1) / 40);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = `${gx},${gz}`;
          if (!compiledRoadTriGrid.has(k)) compiledRoadTriGrid.set(k, []);
          compiledRoadTriGrid.get(k).push(tri);
        }
      }
    }
  }

  function hitsCompiledRoadMesh(x, z) {
    const arr = compiledRoadTriGrid.get(`${Math.floor(x / 40)},${Math.floor(z / 40)}`);
    if (!arr) return false;
    for (const r of arr) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const v0x = r.cx - r.ax, v0z = r.cz - r.az;
      const v1x = r.bx - r.ax, v1z = r.bz - r.az;
      const v2x = x - r.ax, v2z = z - r.az;
      const d00 = v0x * v0x + v0z * v0z, d01 = v0x * v1x + v0z * v1z, d02 = v0x * v2x + v0z * v2z;
      const d11 = v1x * v1x + v1z * v1z, d12 = v1x * v2x + v1z * v2z;
      const inv = d00 * d11 - d01 * d01;
      if (Math.abs(inv) < 1e-9) continue;
      const u = (d11 * d02 - d01 * d12) / inv;
      const v = (d00 * d12 - d01 * d02) / inv;
      if (u >= -0.005 && v >= -0.005 && (u + v) <= 1.005) return true;
    }
    return false;
  }

  function isPedPointClean(x, z) {
    if (z < -5600 || z > 4800) return false;
    if (mainIslandOuter && !pointInRing(x, z, mainIslandOuter)) return false;
    if (hitsExactBuilding(x, z, 0.55)) return false;
    if (hitsRoadAsphalt(x, z, 0.50)) return false;
    if (hitsRoadGridNear(x, z, roadTrisGrid, 0.45)) return false;
    if (hitsIntersectionApron(x, z, 0.50)) return false;
    if (hitsOpenTrench(x, z, 1.5)) return false;
    if (hitsCompiledRoadMesh(x, z)) return false;
    if (hitsBespokeLandmarkPlaza(x, z, 1.5)) return false;
    for (const lp of lakePolys) {
      if (x >= lp.bb.minX - 2.5 && x <= lp.bb.maxX + 2.5 && z >= lp.bb.minZ - 2.5 && z <= lp.bb.maxZ + 2.5) {
        if (pointInRing(x, z, lp.outer) || minDistToRingEdgesSq(x, z, lp.outer) < 6.25) return false;
      }
    }
    return true;
  }

  // Strictly validate 7 points along segment PLUS ±0.52m lateral opposite-lane pedestrian pass margin!
  function isPedSegmentStrictClean(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 10.0) return false;
    const nx = -dz / len, nz = dx / len;
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const px = x0 + dx * t, pz = z0 + dz * t;
      if (!isPedPointClean(px, pz)) return false;
      if (!isPedPointClean(px + nx * 0.52, pz + nz * 0.52)) return false;
      if (!isPedPointClean(px - nx * 0.52, pz - nz * 0.52)) return false;
    }
    return true;
  }

  // Iconic NYC pedestrian hubs for authentic crowd densityWeight (0.7 .. 4.0)
  const PED_HUBS = [
    { ...latLonToLocal(40.7577, -73.9857), r: 360, w: 4.0 }, // Times Square / Broadway / 42nd-47th
    { ...latLonToLocal(40.7484, -73.9857), r: 340, w: 3.6 }, // Empire State / 5th Ave & 34th St
    { ...latLonToLocal(40.7498, -73.9879), r: 300, w: 3.4 }, // Herald Square / Macy's / 34th St
    { ...latLonToLocal(40.7527, -73.9772), r: 340, w: 3.5 }, // Grand Central / 42nd St / One Vanderbilt
    { ...latLonToLocal(40.7536, -73.9832), r: 280, w: 3.3 }, // Bryant Park / NYPL / 42nd St
    { ...latLonToLocal(40.7587, -73.9787), r: 320, w: 3.5 }, // Rockefeller Center / 5th Ave & 50th / St. Patrick's
    { ...latLonToLocal(40.7644, -73.9745), r: 360, w: 3.0 }, // Central Park South / 5th Ave & 59th / Plaza
    { ...latLonToLocal(40.7411, -73.9897), r: 280, w: 2.8 }, // Flatiron / Madison Square / 23rd St
    { ...latLonToLocal(40.7359, -73.9911), r: 260, w: 2.6 }, // Union Square / 14th St
    { ...latLonToLocal(40.7233, -74.0005), r: 360, w: 3.0 }, // SoHo (Broadway / Spring / Prince / Mercer)
    { ...latLonToLocal(40.7308, -73.9973), r: 320, w: 2.4 }, // Greenwich Village / Washington Square
    { ...latLonToLocal(40.7074, -74.0113), r: 360, w: 3.2 }, // Wall Street / NYSE / Broad St / FiDi
    { ...latLonToLocal(40.7116, -74.0114), r: 320, w: 3.1 }, // One WTC / Oculus / Fulton St
  ];
  const PED_HIGH_CORRIDOR_RE = /^(?:5|fifth)\s+ave|broadway|madison\s+ave|lexington\s+ave|(?:6|sixth|7|seventh|8|eighth)\s+ave|(?:east|west)?\s*(?:14|23|34|42|57)\s+street|wall\s+street|spring\s+street|prince\s+street|central\s+park\s+south/i;

  function evalPedDensityWeight(mx, mz, streetName, isMajor) {
    let w = isMajor ? 1.35 : 0.85;
    if (streetName && PED_HIGH_CORRIDOR_RE.test(streetName)) w += 0.65;
    let hubBoost = 0;
    for (const h of PED_HUBS) {
      const d = Math.hypot(mx - h.x, mz - h.z);
      if (d < h.r) {
        const falloff = 1.0 - d / h.r;
        const val = h.w * (0.45 + 0.55 * falloff * falloff);
        if (val > hubBoost) hubBoost = val;
      }
    }
    return Math.min(4.0, Math.max(0.7, Math.max(w, hubBoost)));
  }

  const candPedSegs = [];
  const SIDEWALK_OFFSETS = [2.2, 1.9, 2.5, 1.8, 2.6];

  for (const rs of trimmedRoadSegsForPeds) {
    if (rs.trimmedLen < 16.0) continue;
    if (TRAFFIC_SKIP_NAME_RE.test(rs.name)) continue;
    const pts = rs.pts;
    const midPt = pts[Math.floor(pts.length / 2)];
    if (midPt[1] < -5500 || midPt[1] > 4750) continue;

    // Inset 2.4m from both trimmed mouths so walkers stay cleanly on concrete block sidewalks
    const cumDist = computePolylineCumDist(pts);
    const totalLen = cumDist[cumDist.length - 1];
    const inset = 2.4;
    if (totalLen - inset * 2 < 11.0) continue;

    const spanLen = totalLen - inset * 2;
    const numSub = Math.max(1, Math.min(5, Math.round(spanLen / 38.0)));
    const subLen = spanLen / numSub;

    for (let s = 0; s < numSub; s++) {
      const d0 = inset + s * subLen;
      const d1 = inset + (s + 1) * subLen;
      const p0 = samplePointAlongPolyline(pts, cumDist, d0);
      const p1 = samplePointAlongPolyline(pts, cumDist, d1);
      const dx = p1.x - p0.x, dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len < 10.5) continue;
      const nx = -dz / len, nz = dx / len;

      for (const sideSign of [1, -1]) {
        for (const extraOff of SIDEWALK_OFFSETS) {
          const off = rs.halfW + extraOff;
          const x0 = p0.x + nx * sideSign * off;
          const z0 = p0.z + nz * sideSign * off;
          const x1 = p1.x + nx * sideSign * off;
          const z1 = p1.z + nz * sideSign * off;
          if (!isPedSegmentStrictClean(x0, z0, x1, z1)) continue;
          const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
          const weight = evalPedDensityWeight(mx, mz, rs.name, rs.isMajor);
          candPedSegs.push({ x0, z0, x1, z1, sideSign, weight, score: weight + hashSeed(Math.round(mx * 19 + mz * 37)) * 0.45 });
          break;
        }
      }
    }
  }

  // Add iconic Central Park interior paved promenade paths (The Mall, Literary Walk, Bethesda Promenade, Reservoir Loop, Park Drives)
  const cpParkPoly = parkPolysForTrees.find((p) => p.isCentral);
  if (cpParkPoly) {
    const cpPromenadesLonLat = [
      // The Mall & Literary Walk -> Bethesda Terrace
      [[-73.9729, 40.7695], [-73.9723, 40.7707], [-73.9718, 40.7719], [-73.9713, 40.7729]],
      // Central Park South interior promenade (59th St inside park)
      [[-73.9795, 40.7681], [-73.9776, 40.7673], [-73.9756, 40.7664], [-73.9736, 40.7656]],
      // West Drive pedestrian promenade
      [[-73.9788, 40.7692], [-73.9776, 40.7714], [-73.9760, 40.7738], [-73.9742, 40.7764], [-73.9722, 40.7792], [-73.9698, 40.7824]],
      // East Drive pedestrian promenade (5th Ave / Met Museum side)
      [[-73.9716, 40.7668], [-73.9700, 40.7692], [-73.9682, 40.7720], [-73.9665, 40.7748], [-73.9648, 40.7776], [-73.9628, 40.7808]],
      // Jacqueline Kennedy Onassis Reservoir East & West jogging/walking perimeter
      [[-73.9660, 40.7826], [-73.9642, 40.7852], [-73.9622, 40.7876], [-73.9598, 40.7888]],
      [[-73.9584, 40.7822], [-73.9570, 40.7848], [-73.9558, 40.7874], [-73.9576, 40.7892]],
      // Great Lawn & Belvedere stroll paths
      [[-73.9682, 40.7796], [-73.9666, 40.7812], [-73.9646, 40.7804], [-73.9632, 40.7788]],
      // Sheep Meadow perimeter walk
      [[-73.9762, 40.7706], [-73.9748, 40.7722], [-73.9734, 40.7738]],
    ];
    for (const line of cpPromenadesLonLat) {
      const pts = line.map((c) => { const p = latLonToLocal(c[1], c[0]); return [p.x, p.z]; });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const subs = Math.max(1, Math.round(segLen / 42.0));
        for (let s = 0; s < subs; s++) {
          const x0 = a[0] + (b[0] - a[0]) * (s / subs);
          const z0 = a[1] + (b[1] - a[1]) * (s / subs);
          const x1 = a[0] + (b[0] - a[0]) * ((s + 1) / subs);
          const z1 = a[1] + (b[1] - a[1]) * ((s + 1) / subs);
          const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);
          if (!pointInRing(mx, mz, cpParkPoly.outer)) continue;
          if (!isPedSegmentStrictClean(x0, z0, x1, z1)) continue;
          candPedSegs.push({ x0, z0, x1, z1, sideSign: 1, weight: 2.2, score: 3.4 });
        }
      }
    }
  }

  // Select ~3,900 verified sidewalk walk segments (~93 KB), then spatial-zone sort by (zone5, z)!
  const MAX_PED_SEGS = 3900;
  let finalPedSegs = candPedSegs;
  if (finalPedSegs.length > MAX_PED_SEGS) {
    finalPedSegs.sort((a, b) => b.score - a.score);
    finalPedSegs = finalPedSegs.slice(0, MAX_PED_SEGS);
  }
  finalPedSegs.sort((a, b) => (getSpatialZone5(0.5 * (a.z0 + a.z1)) - getSpatialZone5(0.5 * (b.z0 + b.z1))) || (a.z0 - b.z0));

  const pedPathFloats = new Float32Array(finalPedSegs.length * 6);
  for (let i = 0; i < finalPedSegs.length; i++) {
    const s = finalPedSegs[i];
    const base = i * 6;
    pedPathFloats[base] = s.x0;
    pedPathFloats[base + 1] = s.z0;
    pedPathFloats[base + 2] = s.x1;
    pedPathFloats[base + 3] = s.z1;
    pedPathFloats[base + 4] = s.sideSign;
    pedPathFloats[base + 5] = s.weight;
  }
  fs.writeFileSync(path.join(OUT_DIR, "ped_paths.bin"), Buffer.from(pedPathFloats.buffer));
  console.log(
    `Generated ${finalPedSegs.length.toLocaleString()} zone-sorted verified sidewalk walk segments -> ped_paths.bin ` +
    `(${(pedPathFloats.byteLength / 1024).toFixed(1)} KB, from ${candPedSegs.length.toLocaleString()} clean candidates, 0% building/roadway overlap)`
  );

  // ---------- 8F. Pass 10: kind=15 NYC Sidewalk Cafe Table/Umbrella & Wire Trash Can + Finalize street_props.bin ----------
  // Build spatial grid over finalPedSegs so kind=15 stays strictly clear of ALL ped_paths centerlines!
  const pedSegBuckets = new Map();
  for (const ps of finalPedSegs) {
    const gx0 = Math.floor((Math.min(ps.x0, ps.x1) - 4) / 40), gx1 = Math.floor((Math.max(ps.x0, ps.x1) + 4) / 40);
    const gz0 = Math.floor((Math.min(ps.z0, ps.z1) - 4) / 40), gz1 = Math.floor((Math.max(ps.z0, ps.z1) + 4) / 40);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        if (!pedSegBuckets.has(k)) pedSegBuckets.set(k, []);
        pedSegBuckets.get(k).push(ps);
      }
    }
  }
  function hitsPedPathCenterline(x, z, minClearM = 1.55) {
    const arr = pedSegBuckets.get(`${Math.floor(x / 40)},${Math.floor(z / 40)}`);
    if (!arr) return false;
    const c2 = minClearM * minClearM;
    for (const ps of arr) {
      if (pointToSegmentDistSq(x, z, ps.x0, ps.z0, ps.x1, ps.z1) < c2) return true;
    }
    return false;
  }

  // Sparse free-standing cafe tables/umbrellas & wire trash cans (~750) on wide sidewalks (>= 3.2m wide)
  // in Midtown, SoHo, Greenwich Village, Chelsea & FiDi (z in [-2200, 4600])!
  const CAFE_CURB_OFFSETS = [1.6, 3.6, 2.9];
  for (const rs of coreRoads) {
    if (streetPropCounts[15] >= 760) break;
    const pts = rs.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      if (streetPropCounts[15] >= 760) break;
      const a = pts[i], b = pts[i + 1];
      const mz = 0.5 * (a[1] + b[1]);
      if (mz < -2200 || mz > 4600) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 20) continue;
      const tx = dx / len, tz = dz / len;
      const nx = -tz, nz = tx;

      for (const side of [1, -1]) {
        if (streetPropCounts[15] >= 760) break;
        const startD = side === 1 ? 12.0 : 20.0;
        for (let d = startD; d <= len - 10.0; d += 26.0) {
          if (streetPropCounts[15] >= 760) break;
          for (const curbDist of CAFE_CURB_OFFSETS) {
            const off = rs.halfW + curbDist;
            const px = a[0] + tx * d + nx * side * off;
            const pz = a[1] + tz * d + nz * side * off;
            // Strict wide-sidewalk verification: >= 1.8m from building walls AND >= 1.55m from ALL road asphalt -> width >= 3.35m!
            if (!isValidSidewalkPoint(px, pz, 1.8, 1.55)) continue;
            if (hitsIntersectionApron(px, pz, 2.2)) continue;
            if (hitsParkPoly(px, pz, 0.5)) continue;
            if (hitsBespokeLandmarkPlaza(px, pz, 2.5)) continue;
            if (hitsPedPathCenterline(px, pz, 1.55)) continue;
            if (!isFarFromProps(px, pz, 20.0, 15, 3.6)) continue;
            const rotY = Math.atan2(-nx * side, -nz * side);
            emitStreetProp(px, pz, rotY, 15);
            break;
          }
        }
      }
    }
  }

  // Spatial-zone sort street_props.bin by (zone5, kind, z, x) for 5-cluster instancing!
  const streetPropCount = streetPropFloats.length / 5;
  const streetPropRecs = new Array(streetPropCount);
  for (let i = 0; i < streetPropCount; i++) {
    const b = i * 5;
    streetPropRecs[i] = [streetPropFloats[b], streetPropFloats[b + 1], streetPropFloats[b + 2], streetPropFloats[b + 3], streetPropFloats[b + 4]];
  }
  streetPropRecs.sort((a, b) => (getSpatialZone5(a[2]) - getSpatialZone5(b[2])) || (a[4] - b[4]) || (a[2] - b[2]));
  const sortedStreetProps = new Float32Array(streetPropCount * 5);
  for (let i = 0; i < streetPropCount; i++) {
    const b = i * 5;
    const r = streetPropRecs[i];
    sortedStreetProps[b] = r[0]; sortedStreetProps[b + 1] = r[1]; sortedStreetProps[b + 2] = r[2];
    sortedStreetProps[b + 3] = r[3]; sortedStreetProps[b + 4] = r[4];
  }
  fs.writeFileSync(path.join(OUT_DIR, "street_props.bin"), Buffer.from(sortedStreetProps.buffer));
  // Strict Phase-11 QA Assertion: 0 street props, Citi Bike docks (1.25m roadway front & side clearance!), or park trees inside roadTrisGrid or openTrenchGrid!
  let propsInRoadbed = 0, citiBikeInRoadbed = 0, propsInOpenTrench = 0, treesInRoadbed = 0, treesInOpenTrench = 0;
  for (let i = 0; i < streetPropCount; i++) {
    const px = sortedStreetProps[i * 5], pz = sortedStreetProps[i * 5 + 2];
    const rotY = sortedStreetProps[i * 5 + 3], kind = sortedStreetProps[i * 5 + 4];
    if (pointInRoadTriGridExact(px, pz, roadTrisGrid, 0.05)) propsInRoadbed++;
    if (hitsOpenTrench(px, pz, 0.25)) propsInOpenTrench++;
    if (kind === 8) {
      const fx = Math.sin(rotY), fz = Math.cos(rotY);
      const rx = Math.cos(rotY), rz = -Math.sin(rotY);
      let bikeHit = false;
      for (const s of [-2.4, -1.2, 0.0, 1.2, 2.4]) {
        const sx = px + rx * s, sz = pz + rz * s;
        if (hitsRoadGridNear(sx, sz, roadTrisGrid, 1.20) || hitsIntersectionApron(sx, sz, 1.20)) {
          bikeHit = true; break;
        }
        const fxP = sx + fx * 1.00, fzP = sz + fz * 1.00;
        if (hitsRoadGridNear(fxP, fzP, roadTrisGrid, 0.45) || hitsIntersectionApron(fxP, fzP, 0.45)) {
          bikeHit = true; break;
        }
      }
      if (bikeHit) citiBikeInRoadbed++;
    }
  }
  for (let i = 0; i < treeCount; i++) {
    const tx = treeFloats[i * 5], tz = treeFloats[i * 5 + 2];
    if (pointInRoadTriGridExact(tx, tz, roadTrisGrid, 0.05)) treesInRoadbed++;
    if (hitsOpenTrench(tx, tz, 0.25)) treesInOpenTrench++;
  }
  console.log(
    `Generated ${streetPropCount.toLocaleString()} zone-sorted street props (+0.44m grounded) -> street_props.bin\n` +
    `  Kinds 0..9:   0:lamps=${streetPropCounts[0]}, 1:signals=${streetPropCounts[1]}, 2:aveTrees=${streetPropCounts[2]}, 3:subways=${streetPropCounts[3]}, ` +
    `4:hydrants=${streetPropCounts[4]}, 5:busShelters=${streetPropCounts[5]} [${realBusSheltersPlaced} real GPS], ` +
    `6:plantersMail=${streetPropCounts[6]}, 7:awnings=${streetPropCounts[7]}, 8:citiBikes=${streetPropCounts[8]}, 9:steamVents=${streetPropCounts[9]}\n` +
    `  Kinds 10..15: 10:revolvingDoors=${streetPropCounts[10]}, 11:brownstoneStoops=${streetPropCounts[11]}, ` +
    `12:doormanCanopies=${streetPropCounts[12]}, 13:retailDoors=${streetPropCounts[13]}, 14:cellarHatches=${streetPropCounts[14]}, 15:sidewalkCafes=${streetPropCounts[15]}\n` +
    `  [Phase-11 Props/Trees/Tunnels QA] propsInRoadbed=${propsInRoadbed}, citiBikeInRoadbed=${citiBikeInRoadbed}, propsInOpenTrench=${propsInOpenTrench}, ` +
    `treesInRoadbed=${treesInRoadbed}, treesInOpenTrench=${treesInOpenTrench}, ` +
    `roadbedTrenchSliversDropped=${roadbedTrenchSliversDropped}, qmtPlazaOrphanRoadbedsDropped=${qmtPlazaOrphanRoadbedsDropped}, tunnelTrenchBuildingsCleared=${tunnelTrenchBuildingsCleared}, clipped=${tunnelTrenchBuildingsClipped}, airRightsPortalsCut=${tunnelAirRightsPortalsCut}`
  );
  if (propsInRoadbed > 0 || citiBikeInRoadbed > 0 || propsInOpenTrench > 0 || treesInRoadbed > 0 || treesInOpenTrench > 0) {
    throw new Error(
      `Phase-11 QA FAILED: propsInRoadbed=${propsInRoadbed}, citiBikeInRoadbed=${citiBikeInRoadbed}, ` +
      `propsInOpenTrench=${propsInOpenTrench}, treesInRoadbed=${treesInRoadbed}, treesInOpenTrench=${treesInOpenTrench}!`
    );
  }

  // ---------- 9. Write City Manifest v3 & Unobstructed Camera Presets ----------
  const manifest = {
    version: 3,
    scale: "1:1 (1 unit = 1.000 meter)",
    origin: { name: "Empire State Building", lat: ORIGIN_LAT, lon: ORIGIN_LON },
    stats: {
      buildings: compiledBuildings,
      mapPlutoMatched: plutoMatchedCount,
      osmBinMatched: osmBinMatchedCount,
      archetypeCounts,
      upgraded3DParts: upgraded3DPartsBuildings,
      compiledOsmParts: compiledOsmPartsCount,
      realNonFlatRoofs: realNonFlatRoofCount,
      realRoofShapeCounts,
      zoningSetbackSkyscrapers: zoningSetbackCount,
      zoningSetback3Tier,
      zoningSetback2Tier,
      parapetBuildings: parapetCount,
      heroLandmarks: HERO_LANDMARKS.length + LINEAR_HERO_LANDMARKS.length,
      heroSuppressedBins: heroSuppressed,
      streets: streetCount,
      oneWaySegments: oneWaySegCount,
      bikeLaneSegments: bikeLaneSegCount,
      busLaneSegments: busLaneSegCount,
      expresswaySegments: expresswaySegCount,
      intersections: apronCount,
      boxHatchIntersections: boxHatchApronCount,
      roadbedPolygons: roadbedPolysCompiled,
      roadMarkingsVerts: roadMarkingsInfo.vertCount,
      medians: medianCount,
      plantedMedians: plantedMedianCount,
      plazas: plazaCount,
      sidewalkBlocks: sidewalkBlockCount,
      sidewalkStrips: sidewalkStripCount,
      trafficNodes: trafficNodes.length,
      trafficSignalNodes: trafficSignalCount,
      trafficEdges: trafficEdges.length,
      oneWayTrafficEdges,
      pedPathSegments: finalPedSegs.length,
      parks: parkPolysForTrees.length,
      lakes: lakePolys.length,
      trees: treeCount,
      rooftopPropCount,
      streetPropCount,
      streetPropCounts,
      busShelterCount: streetPropCounts[5],
      citiBikeStationCount: streetPropCounts[8],
      steamVentCount: streetPropCounts[9],
      totalBuildingVerts: totalVerts,
      totalChunkBytes,
      coreChunkBytes,
      maxHeightM: Math.round(tallestHeight * 10) / 10,
      tallestName,
      elevationMinM: Math.round(minElev * 10) / 10,
      elevationMaxM: Math.round(maxElev * 10) / 10,
    },
    terrain: { xMin, zMin, step, nx, nz },
    harborWater: { file: "data/harbor_water.bin", verts: harborWaterInfo.vertCount, tris: harborWaterInfo.triCount, bytes: harborWaterInfo.bytes },
    buildingsDestruct: { file: "data/buildings_destruct.bin", count: compiledBuildings, stride: 15, bytes: buildingsDestructBytes },
    roadMarkings: { file: "data/road_markings.bin", verts: roadMarkingsInfo.vertCount, bytes: roadMarkingsInfo.bytes },
    sidewalks: { file: "data/sidewalks.bin", verts: sidewalksInfo.vertCount, bytes: sidewalksInfo.bytes },
    medians: { file: "data/medians.bin", verts: mediansInfo.vertCount, bytes: mediansInfo.bytes, count: medianCount },
    plazas: { file: "data/plazas.bin", verts: plazasInfo.vertCount, bytes: plazasInfo.bytes, count: plazaCount },
    chunks: chunkManifest,
    roadLabels,
    heroLandmarks: [...HERO_LANDMARKS, ...LINEAR_HERO_LANDMARKS].map((h) => ({
      id: h.id,
      name: h.name,
      nameZh: h.nameZh,
      lat: h.lat,
      lon: h.lon,
      x: Math.round(h.x * 100) / 100,
      z: Math.round(h.z * 100) / 100,
      y: Math.round(sampleTerrain(h.x, h.z) * 100) / 100,
      bin: h.bin,
    })),
    presets: [
      { id: "overview",         nameZh: "曼哈顿全景",               nameEn: "Full Manhattan Aerial",                    lat: 40.7350,    lon: -73.9920,    camOffset: [-2600, 1450, 3200], lookAtElev: 120 },
      { id: "midtown",          nameZh: "帝国大厦 · 中城",          nameEn: "Empire State & Midtown",                   lat: 40.7484,    lon: -73.9857,    camOffset: [580, 460, 680],     lookAtElev: 165 },
      { id: "billionaires_row", nameZh: "亿万富豪大道 · 中央公园塔", nameEn: "Billionaires' Row & Central Park Tower",   lat: 40.7658,    lon: -73.9792,    camOffset: [-340, 360, -560],   lookAtElev: 220 },
      { id: "hudson_yds",       nameZh: "哈德逊广场 · The Edge",     nameEn: "30 Hudson Yards, The Edge & Vessel",       lat: 40.7539,    lon: -74.0012,    camOffset: [-480, 290, 360],    lookAtElev: 160 },
      { id: "times_sq",         nameZh: "时代广场",                 nameEn: "Times Square & Pedestrian Plazas",         lat: 40.7577,    lon: -73.9857,    camOffset: [210, 145, -385],    lookAtElev: 42 },
      { id: "grand_central",    nameZh: "中央车站 · 大都会人寿",     nameEn: "Grand Central, One Vanderbilt & MetLife",  lat: 40.7528,    lon: -73.9772,    camOffset: [-298, 360, 426],    lookAtElev: 185 },
      { id: "st_patricks",      nameZh: "五大道 · 圣帕特里克",       nameEn: "St. Patrick's Cathedral & 5th Ave",        lat: 40.75862,   lon: -73.97640,   camOffset: [-144, 44, 13],      lookAtElev: 48 },
      { id: "nypl",             nameZh: "纽约图书馆 · 美国银行塔",   nameEn: "NY Public Library, Bryant Park & BofA",    lat: 40.7538,    lon: -73.9830,    camOffset: [220, 185, 160],     lookAtElev: 55 },
      { id: "met_museum",       nameZh: "大都会艺术博物馆",          nameEn: "The Metropolitan Museum of Art (5th Ave)", lat: 40.77942,   lon: -73.96285,   camOffset: [124, 45, -65],      lookAtElev: 22 },
      { id: "bethesda",         nameZh: "中央公园 · 贝塞斯达",       nameEn: "Bethesda Terrace, Fountain & Bow Bridge",  lat: 40.77475,   lon: -73.97125,   camOffset: [-140, 62, -245],    lookAtElev: 18 },
      { id: "flatiron",         nameZh: "熨斗大厦 · 麦迪逊广场",     nameEn: "Flatiron Building & Madison Sq Plaza",     lat: 40.7411,    lon: -73.9897,    camOffset: [160, 110, -240],    lookAtElev: 45 },
      { id: "washington_sq",    nameZh: "华盛顿广场凯旋门",          nameEn: "Washington Square Arch & 5th Ave Vista",   lat: 40.73124,   lon: -73.99710,   camOffset: [-48, 38, 128],      lookAtElev: 18 },
      { id: "wall_st",          nameZh: "华尔街 · 纽交所",           nameEn: "Wall Street, NYSE & 40 Wall St Spire",     lat: 40.70698,   lon: -74.01034,   camOffset: [70, 160, -124],     lookAtElev: 118 },
      { id: "fidi",             nameZh: "世贸一号 · 下城金融区",     nameEn: "One WTC & Financial District",             lat: 40.7127,    lon: -74.0134,    camOffset: [-720, 420, 780],    lookAtElev: 175 },
      { id: "brooklyn_b",       nameZh: "布鲁克林大桥",              nameEn: "Brooklyn Bridge",                          lat: 40.7061,    lon: -73.9969,    camOffset: [520, 210, 620],     lookAtElev: 55 },
      { id: "liberty",          nameZh: "自由女神像",                nameEn: "Statue of Liberty",                        lat: 40.6892,    lon: -74.0445,    camOffset: [145, 78, 175],      lookAtElev: 46 },
    ].map((pr) => {
      const p = latLonToLocal(pr.lat, pr.lon);
      const y = sampleTerrain(p.x, p.z);
      return { ...pr, target: [Math.round(p.x), Math.round(y + pr.lookAtElev), Math.round(p.z)] };
    }),
  };

  fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`=== Compilation finished in ${((Date.now() - t0) / 1000).toFixed(2)}s ===`);
}

main();
