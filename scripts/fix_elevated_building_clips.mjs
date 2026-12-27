#!/usr/bin/env node
/**
 * Phase 13 Elevated Highway / Viaduct vs Building OBB Clip Fixer & Strict Verifier
 *
 * Usage:
 *   node scripts/fix_elevated_building_clips.mjs            # Applies fixes to public/data/elevated_roads.json & runs --verify
 *   node scripts/fix_elevated_building_clips.mjs --verify   # Read-only strict verification (0/139 clips, 0 NaNs, 0 stubs, <=14 DCs)
 *
 * Architectural Guardrails:
 *   1. NEVER deletes real Midtown/Uptown/Sutton/Residential skyscrapers.
 *   2. Real NYC viaduct-into-building facades (Park Ave Viaduct -> Helmsley BIN 1036185;
 *      GWB I-95 -> GWB Bus Station BIN 1064259) are cleanly trimmed >= 0.85m outside the building OBB
 *      and fitted with flush architectural `buildingPortals` rendered in elevatedHighways.js (0 extra DCs!).
 *   3. Misaligned ramps/viaducts (GWB Helical, Port Authority en_3, FDR Sutton/UN/Carl Schurz/E 63 St,
 *      125th St Arch Viaduct, HHP North River WWTP & Exit 14, Manhattan Bridge Canal ramps, Pearl St,
 *      FDR South St, HRD Exit 18, Municipal Bldg approach, Holland/Battery Park portals) are smoothly
 *      rerouted onto clear NYC right-of-way preserving <= 7% grade, <= 0.001m deck connectivity & 0 stubs.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "public", "data");
const ELEV_PATH = path.join(DATA_DIR, "elevated_roads.json");
const DESTRUCT_PATH = path.join(DATA_DIR, "buildings_destruct.bin");
const META_PATH = path.join(DATA_DIR, "buildings_meta.json");
const TERRAIN_PATH = path.join(DATA_DIR, "terrain.bin");

const VERIFY_ONLY = process.argv.includes("--verify");

// ============================================================================
// 1. LOADERS: terrain.bin, buildings_destruct.bin (NYD1), buildings_meta.json
// ============================================================================

function loadTerrainSampler(p) {
  const buf = fs.readFileSync(p);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const xMin = dv.getFloat32(0, true);
  const zMin = dv.getFloat32(4, true);
  const step = dv.getFloat32(8, true);
  const nx = dv.getUint32(12, true);
  const nz = dv.getUint32(16, true);
  const grid = new Float32Array(buf.buffer, buf.byteOffset + 24, nx * nz);
  return function sampleTerrain(x, z) {
    const fx = (x - xMin) / step;
    const fz = (z - zMin) / step;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 1.8;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const i00 = iz * nx + ix;
    const h00 = grid[i00];
    const h10 = grid[i00 + 1];
    const h01 = grid[i00 + nx];
    const h11 = grid[i00 + nx + 1];
    if (tz >= tx) return h00 + (h01 - h00) * tz + (h11 - h01) * tx;
    return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
  };
}

function loadBuildingsOBB(destructPath, metaPath) {
  const buf = fs.readFileSync(destructPath);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = dv.getUint32(4, true);
  const stride = dv.getUint32(8, true);
  const hdrBytes = buf.byteLength - count * stride * 4;
  const floats = new Float32Array(buf.buffer, buf.byteOffset + hdrBytes, count * stride);
  const metaList = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : [];

  const CELL = 50.0;
  const grid = new Map();
  const list = new Array(count);
  const byBin = new Map();

  for (let i = 0; i < count; i++) {
    const o = i * stride;
    const bin = Math.round(floats[o]);
    const cx = floats[o + 1];
    const cz = floats[o + 2];
    const hx = floats[o + 3];
    const hz = floats[o + 4];
    const ux = floats[o + 5];
    const uz = floats[o + 6];
    const baseY = floats[o + 7];
    const topY = floats[o + 8];
    const chunkId = floats[o + 13];
    const rad = Math.hypot(hx, hz);
    const m = metaList[i] || [];
    const b = {
      idx: i, bin, cx, cz, hx, hz, ux, uz, baseY, topY, chunkId, rad,
      name: m[1] || "", addr: m[3] || "",
    };
    list[i] = b;
    byBin.set(bin, b);
    const x0 = Math.floor((cx - rad) / CELL);
    const x1 = Math.floor((cx + rad) / CELL);
    const z0 = Math.floor((cz - rad) / CELL);
    const z1 = Math.floor((cz + rad) / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = `${gx},${gz}`;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(b);
      }
    }
  }
  return { list, byBin, grid, CELL };
}

// ============================================================================
// 2. GEOMETRY & OBB COLLISION HELPERS
// ============================================================================

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(t) { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); }
function roundN(v, d = 2) { const f = 10 ** d; return Math.round(v * f) / f; }

/** Computes maximum interior polyline vertex turn angle in degrees (0° = straight, 180° = fold-back spike). */
function computeMaxTurnAngleDeg(pts) {
  let maxDeg = 0;
  let maxIdx = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const ax = Array.isArray(a) ? a[0] : a.x, az = Array.isArray(a) ? a[1] : a.z;
    const bx = Array.isArray(b) ? b[0] : b.x, bz = Array.isArray(b) ? b[1] : b.z;
    const cx = Array.isArray(c) ? c[0] : c.x, cz = Array.isArray(c) ? c[1] : c.z;
    const ux = bx - ax, uz = bz - az, l1 = Math.hypot(ux, uz);
    const vx = cx - bx, vz = cz - bz, l2 = Math.hypot(vx, vz);
    if (l1 < 0.05 || l2 < 0.05) continue;
    const dot = clamp((ux * vx + uz * vz) / (l1 * l2), -1.0, 1.0);
    const deg = (Math.acos(dot) * 180.0) / Math.PI;
    if (deg > maxDeg) {
      maxDeg = deg;
      maxIdx = i;
    }
  }
  return { maxDeg, maxIdx };
}

/** Finds index of vertex closest to target (tx, tz) within maxDistM (returns -1 if none). */
function findClosestVertexIdx(pts, tx, tz, maxDistM = 12.0) {
  let best = -1, bestD = maxDistM;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - tx, pts[i][1] - tz);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// All 25 Phase-13 modified polylines enforced under strict <= 45° maxTurnAngleDeg & <= 7.0% maxGrade gates
const PHASE13_MODIFIED_POLY_IDS = new Set([
  "park_ave_viaduct_west_sb",
  "park_ave_viaduct_east_nb",
  "gwb_trans_manhattan_upper_approach",
  "gwb_trans_manhattan_lower_approach",
  "gwb_hhp_helical_ramp_sb",
  "tunnel_portals_port_authority_bus_terminal_en_3",
  "fdr_drive_fdr_drive_sb_entrance_e_63_st_1",
  "fdr_sutton_cantilever_upper_sb",
  "fdr_un_cantilever_upper_sb",
  "fdr_carl_schurz_cantilever_upper_sb",
  "riverside_dr_125_arch_viaduct",
  "henry_hudson_parkway_henry_hudson_parkway_2",
  "henry_hudson_parkway_henry_hudson_parkway_et_12_sb_1",
  "henry_hudson_parkway_henry_hudson_parkway_5",
  "henry_hudson_parkway_henry_hudson_parkway_entrance_nb_1",
  "henry_hudson_parkway_henry_hudson_parkway_et_14_nb_1",
  "fdr_drive_fdr_drive_nb_en_brooklyn_brdg_1",
  "manhattan_bridge_canal_upper_west",
  "manhattan_bridge_canal_upper_east",
  "fdr_drive_fdr_drive_sb_entrance_pearl_st_1",
  "fdr_drive_franklin_d_roosevelt_drive_7",
  "harlem_river_drive_harlem_river_drive_exit_18_nb_1",
  "tunnel_battery_park_underpass_east",
  "tunnel_holland_entrance_portal",
  "tunnel_holland_exit_portal",
]);

/** Signed penetration depth into building OBB (> 0 means inside OBB + margin). */
function obbPenetration2D(px, pz, b, margin = 0.0) {
  const dx = px - b.cx;
  const dz = pz - b.cz;
  const lx = dx * b.ux + dz * b.uz;
  const lz = -dx * b.uz + dz * b.ux;
  const penX = (b.hx + margin) - Math.abs(lx);
  const penZ = (b.hz + margin) - Math.abs(lz);
  if (penX > 0 && penZ > 0) return Math.min(penX, penZ);
  return Math.max(-Math.max(0, -penX), -Math.max(0, -penZ));
}

function pointHitsObb3D(px, pz, pyBot, pyTop, b, margin = 0.0) {
  if (pyTop < b.baseY - 0.1 || pyBot > b.topY + 0.1) return -999;
  const dx = px - b.cx;
  const dz = pz - b.cz;
  const lx = dx * b.ux + dz * b.uz;
  const lz = -dx * b.uz + dz * b.ux;
  const penX = (b.hx + margin) - Math.abs(lx);
  const penZ = (b.hz + margin) - Math.abs(lz);
  if (penX > 0 && penZ > 0) return Math.min(penX, penZ);
  return -999;
}

/**
 * Checks a full polyline (subsampled every 2.0m across full width: center, +-0.5*halfW, +-halfW)
 * against all building OBBs in buildings_destruct.bin.
 */
function scanPolylineClips(pl, bldgIndex, margin = 0.0, stepM = 2.0) {
  const pts = pl.points;
  const width = clamp(Number(pl.width) || 9.0, 4.5, 28.0);
  const halfW = width * 0.5;
  const thick = clamp(Number(pl.deckThickness) || 1.4, 0.6, 2.0);
  const offsets = [0, -halfW, halfW, -halfW * 0.5, halfW * 0.5];
  const hits = new Map();

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], bPt = pts[i + 1];
    const ax = Array.isArray(a) ? a[0] : a.x;
    const az = Array.isArray(a) ? a[1] : a.z;
    const ady = Array.isArray(a) ? a[3] : a.deckY;
    const bx = Array.isArray(bPt) ? bPt[0] : bPt.x;
    const bz = Array.isArray(bPt) ? bPt[1] : bPt.z;
    const bdy = Array.isArray(bPt) ? bPt[3] : bPt.deckY;
    const dx = bx - ax, dz = bz - az;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1e-4) continue;
    const rx = -dz / segLen, rz = dx / segLen;
    const steps = Math.max(1, Math.ceil(segLen / stepM));

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = ax + dx * t;
      const cz = az + dz * t;
      const dy = ady + (bdy - ady) * t;
      const pyBot = dy - thick;
      const pyTop = dy + 1.0;

      const pad = halfW + margin + 2.0;
      const gx0 = Math.floor((cx - pad) / bldgIndex.CELL);
      const gx1 = Math.floor((cx + pad) / bldgIndex.CELL);
      const gz0 = Math.floor((cz - pad) / bldgIndex.CELL);
      const gz1 = Math.floor((cz + pad) / bldgIndex.CELL);
      const seen = new Set();

      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const arr = bldgIndex.grid.get(`${gx},${gz}`);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const bldg = arr[k];
            if (seen.has(bldg.idx)) continue;
            seen.add(bldg.idx);
            if (pyTop < bldg.baseY - 0.1 || pyBot > bldg.topY + 0.1) continue;
            let bestPen = -999;
            for (let oi = 0; oi < offsets.length; oi++) {
              const pen = pointHitsObb3D(cx + rx * offsets[oi], cz + rz * offsets[oi], pyBot, pyTop, bldg, margin);
              if (pen > bestPen) bestPen = pen;
            }
            if (bestPen > 0) {
              let rec = hits.get(bldg.bin);
              if (!rec) {
                rec = { bin: bldg.bin, bldg, maxPen: 0, segMin: i, segMax: i };
                hits.set(bldg.bin, rec);
              }
              if (bestPen > rec.maxPen) rec.maxPen = bestPen;
              if (i < rec.segMin) rec.segMin = i;
              if (i > rec.segMax) rec.segMax = i;
            }
          }
        }
      }
    }
  }
  return Array.from(hits.values());
}

/** Resamples a 2D polyline at uniform ~stepM spacing using Catmull-Rom smoothing on control points. */
function buildSmoothCurve2D(ctrlPts, stepM = 7.0, catmullSub = 8) {
  if (ctrlPts.length < 2) return ctrlPts.slice();
  // Dense Catmull-Rom evaluation
  const dense = [];
  const n = ctrlPts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrlPts[Math.max(0, i - 1)];
    const p1 = ctrlPts[i];
    const p2 = ctrlPts[i + 1];
    const p3 = ctrlPts[Math.min(n - 1, i + 2)];
    const sub = i === n - 2 ? catmullSub : catmullSub;
    for (let k = 0; k < sub; k++) {
      const t = k / sub;
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      dense.push([x, z]);
    }
  }
  dense.push([ctrlPts[n - 1][0], ctrlPts[n - 1][1]]);

  // Arc-length resample at ~stepM
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const nSegs = Math.max(2, Math.round(total / stepM));
  const out = [];
  let cursor = 0;
  for (let k = 0; k <= nSegs; k++) {
    const target = (k / nSegs) * total;
    while (cursor < cum.length - 2 && cum[cursor + 1] < target) cursor++;
    const span = Math.max(1e-6, cum[cursor + 1] - cum[cursor]);
    const f = clamp((target - cum[cursor]) / span, 0, 1);
    out.push([
      dense[cursor][0] + (dense[cursor + 1][0] - dense[cursor][0]) * f,
      dense[cursor][1] + (dense[cursor + 1][1] - dense[cursor][1]) * f,
    ]);
  }
  // Keep exact endpoints
  out[0] = [ctrlPts[0][0], ctrlPts[0][1]];
  out[out.length - 1] = [ctrlPts[n - 1][0], ctrlPts[n - 1][1]];
  return out;
}

/** Rebuilds [x, z, groundY, deckY, clr] array from 2D points + deckY sampler/interpolator. */
function packPoints(xyPts, deckYArr, sampleTerrain, deckThickness, isTunnelCut = false) {
  const out = new Array(xyPts.length);
  for (let i = 0; i < xyPts.length; i++) {
    const x = xyPts[i][0];
    const z = xyPts[i][1];
    const gy = sampleTerrain(x, z);
    const dy = isTunnelCut ? deckYArr[i] : Math.max(gy + 0.28, deckYArr[i]);
    const clr = isTunnelCut ? (dy - gy) : Math.max(0.0, dy - deckThickness - gy);
    out[i] = [roundN(x, 2), roundN(z, 2), roundN(gy, 2), roundN(dy, 2), roundN(clr, 2)];
  }
  return out;
}

/** Recomputes groundY & clr after moving XY of existing points, preserving smooth <= maxGrade deckY. */
function resyncTerrainAndGrades(pl, sampleTerrain, opts = {}) {
  const pts = pl.points;
  const thick = clamp(Number(pl.deckThickness) || 1.4, 0.6, 2.0);
  const isTunnelCut = pl.structureType === "tunnel_cut" || pl.elevationRole === "tunnel_portal";
  const maxGrade = opts.maxGrade || 0.068;
  const pinStart = opts.pinStart !== false;
  const pinEnd = opts.pinEnd !== false;

  for (let i = 0; i < pts.length; i++) {
    const gy = sampleTerrain(pts[i][0], pts[i][1]);
    pts[i][2] = roundN(gy, 2);
    if (!isTunnelCut && pts[i][3] < gy + 0.28) {
      pts[i][3] = roundN(gy + 0.28, 2);
    }
  }

  if (!isTunnelCut && pts.length >= 3) {
    const n = pts.length;
    const cumS = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      cumS[i] = cumS[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    const y0 = pts[0][3], yN = pts[n - 1][3];
    for (let iter = 0; iter < 180; iter++) {
      for (let i = 0; i < n - 1; i++) {
        const ds = Math.max(0.15, cumS[i + 1] - cumS[i]);
        const maxDy = maxGrade * ds;
        const dy = pts[i + 1][3] - pts[i][3];
        if (Math.abs(dy) > maxDy) {
          const excess = (Math.abs(dy) - maxDy) * Math.sign(dy);
          const lockA = pinStart && i === 0;
          const lockB = pinEnd && i + 1 === n - 1;
          if (lockA && !lockB) pts[i + 1][3] -= excess;
          else if (lockB && !lockA) pts[i][3] += excess;
          else if (!lockA && !lockB) {
            pts[i][3] += excess * 0.5;
            pts[i + 1][3] -= excess * 0.5;
          }
        }
      }
      for (let i = 1; i < n - 1; i++) {
        const minY = pts[i][2] + 0.28;
        if (pts[i][3] < minY) pts[i][3] = minY;
      }
      if (pinStart) pts[0][3] = y0;
      if (pinEnd) pts[n - 1][3] = yN;
    }
  }

  for (let i = 0; i < pts.length; i++) {
    const gy = pts[i][2];
    const dy = pts[i][3];
    pts[i][0] = roundN(pts[i][0], 2);
    pts[i][1] = roundN(pts[i][1], 2);
    pts[i][3] = roundN(dy, 2);
    pts[i][4] = roundN(isTunnelCut ? (dy - gy) : Math.max(0.0, dy - thick - gy), 2);
  }
}

/**
 * Smoothly shifts vertices in index window [iA..iB] laterally along each vertex's local right vector
 * using a C1 raised-cosine envelope peaking at `shiftM` over [peakA..peakB].
 */
function smoothLateralShift(pl, iA, peakA, peakB, iB, shiftM, sampleTerrain, opts = {}) {
  const pts = pl.points;
  const n = pts.length;
  const rxArr = new Float64Array(n);
  const rzArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const pPrev = pts[Math.max(0, i - 1)];
    const pNext = pts[Math.min(n - 1, i + 1)];
    const dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1];
    const l = Math.hypot(dx, dz) || 1;
    rxArr[i] = -dz / l;
    rzArr[i] = dx / l;
  }
  const lo = Math.max(0, iA);
  const hi = Math.min(n - 1, iB);
  for (let i = lo; i <= hi; i++) {
    let w = 1.0;
    if (i < peakA) {
      w = peakA > iA ? smoothstep((i - iA) / (peakA - iA)) : 1.0;
    } else if (i > peakB) {
      w = iB > peakB ? smoothstep((iB - i) / (iB - peakB)) : 1.0;
    }
    pts[i][0] += rxArr[i] * shiftM * w;
    pts[i][1] += rzArr[i] * shiftM * w;
  }
  resyncTerrainAndGrades(pl, sampleTerrain, opts);
}

/**
 * Trims a polyline strictly outside target building OBB `b` (including full +-halfW corners + minClearance)
 * from either the start (`trimFromStart=true`) or end (`trimFromStart=false`), inserting an exact
 * interpolated cut point right at `clearance = minClearance`, and attaches a flush `buildingPortal`!
 */
function trimOutsideBuildingWithPortal(pl, b, trimFromStart, opts, sampleTerrain) {
  const pts = pl.points;
  const halfW = clamp(Number(pl.width) || 9.0, 4.5, 28.0) * 0.5;
  const minClear = opts.minClear ?? 0.95;

  const isPointAndWidthClear = (x, z, rx, rz, clearM) => {
    for (const off of [0, -halfW, halfW, -halfW * 0.5, halfW * 0.5]) {
      const pen = obbPenetration2D(x + rx * off, z + rz * off, b, clearM);
      if (pen > 0) return false;
    }
    return true;
  };

  // Find the last index (from cut end) that still violates clearance against target building `b`
  // (allow 0.05m rounding epsilon so re-running is 100% idempotent!)
  const checkClear = Math.max(0.1, minClear - 0.05);
  let cutIdx = -1;
  if (trimFromStart) {
    // Walk from end toward start to find where it enters `b`
    for (let i = pts.length - 1; i >= 1; i--) {
      const a = pts[i - 1], c = pts[i];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const rx = -dz / l, rz = dx / l;
      if (!isPointAndWidthClear(a[0], a[1], rx, rz, checkClear)) {
        cutIdx = i - 1; // pts[cutIdx] is inside/too close, pts[cutIdx + 1] is clear!
        break;
      }
    }
    if (cutIdx < 0) return false; // already trimmed & clear!
    const pIn = pts[cutIdx];
    const pOut = pts[cutIdx + 1];
    const dx = pOut[0] - pIn[0], dz = pOut[1] - pIn[1], l = Math.hypot(dx, dz) || 1;
    const rx = -dz / l, rz = dx / l;
    // Binary search exact t in [0..1] along pIn -> pOut where full width clears OBB by minClear
    let lo = 0.0, hi = 1.0;
    for (let it = 0; it < 28; it++) {
      const mid = 0.5 * (lo + hi);
      const mx = pIn[0] + dx * mid, mz = pIn[1] + dz * mid;
      if (isPointAndWidthClear(mx, mz, rx, rz, minClear)) hi = mid;
      else lo = mid;
    }
    const cutPt = [
      pIn[0] + dx * hi,
      pIn[1] + dz * hi,
      0,
      pIn[3] + (pOut[3] - pIn[3]) * hi,
      0,
    ];
    const remaining = pts.slice(cutIdx + 1);
    if (Math.hypot(cutPt[0] - remaining[0][0], cutPt[1] - remaining[0][1]) > 0.35) {
      remaining.unshift(cutPt);
    }
    pl.points = remaining;
  } else {
    // Walk from start toward end to find where it enters `b`
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], c = pts[i + 1];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const rx = -dz / l, rz = dx / l;
      if (!isPointAndWidthClear(c[0], c[1], rx, rz, checkClear)) {
        cutIdx = i + 1; // pts[cutIdx] is inside/too close, pts[cutIdx - 1] is clear!
        break;
      }
    }
    if (cutIdx < 0) return false;
    const pOut = pts[cutIdx - 1];
    const pIn = pts[cutIdx];
    const dx = pIn[0] - pOut[0], dz = pIn[1] - pOut[1], l = Math.hypot(dx, dz) || 1;
    const rx = -dz / l, rz = dx / l;
    let lo = 0.0, hi = 1.0;
    for (let it = 0; it < 28; it++) {
      const mid = 0.5 * (lo + hi);
      const mx = pOut[0] + dx * mid, mz = pOut[1] + dz * mid;
      if (isPointAndWidthClear(mx, mz, rx, rz, minClear)) lo = mid;
      else hi = mid;
    }
    const cutPt = [
      pOut[0] + dx * lo,
      pOut[1] + dz * lo,
      0,
      pOut[3] + (pIn[3] - pOut[3]) * lo,
      0,
    ];
    const remaining = pts.slice(0, cutIdx);
    if (Math.hypot(cutPt[0] - remaining[remaining.length - 1][0], cutPt[1] - remaining[remaining.length - 1][1]) > 0.35) {
      remaining.push(cutPt);
    }
    pl.points = remaining;
  }

  resyncTerrainAndGrades(pl, sampleTerrain, { pinStart: true, pinEnd: true });

  // Compute outward vector pointing straight INTO building wall from trimmed endpoint
  const n = pl.points.length;
  const ep = trimFromStart ? pl.points[0] : pl.points[n - 1];
  const adj = trimFromStart ? pl.points[1] : pl.points[n - 2];
  const dx = ep[0] - adj[0], dz = ep[1] - adj[1];
  const dl = Math.hypot(dx, dz) || 1;
  const inX = dx / dl, inZ = dz / dl;

  // Ray-march from ep along (inX, inZ) to find exact distance to building OBB facade!
  let wallDist = minClear;
  for (let d = 0.1; d <= 8.0; d += 0.05) {
    if (obbPenetration2D(ep[0] + inX * d, ep[1] + inZ * d, b, 0.0) > 0) {
      wallDist = d;
      break;
    }
  }

  const portalRec = {
    endIndex: trimFromStart ? 0 : -1,
    targetBin: b.bin,
    label: opts.label || `${b.name || "Building"} Portal`,
    style: opts.style || "beaux_arts_granite",
    wallX: roundN(ep[0] + inX * wallDist, 2),
    wallZ: roundN(ep[1] + inZ * wallDist, 2),
    inwardX: roundN(inX, 5),
    inwardZ: roundN(inZ, 5),
    wallGap: roundN(clamp(wallDist, 0.85, 3.2), 2),
    clearHeight: opts.clearHeight || 5.6,
    twinArch: Boolean(opts.twinArch),
  };

  pl.buildingPortals = (pl.buildingPortals || []).filter((p) => p.endIndex !== portalRec.endIndex);
  pl.buildingPortals.push(portalRec);
  return true;
}

// ============================================================================
// 3. APPLY SURGICAL ARCHITECTURAL FIXES (ALL 22 REMAINING POLYLINES!)
// ============================================================================

function applyAllFixes(dataset, bldgIndex, sampleTerrain) {
  const byId = new Map(dataset.polylines.map((p) => [p.id, p]));
  const log = [];

  const getPoly = (id) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Missing expected polyline: ${id}`);
    return p;
  };

  // --- 1 & 2. MIDTOWN PARK AVE VIADUCT vs HELMSLEY BUILDING (BIN 1036185, 163m Hero Skyscraper!) ---
  // Cleanly trim BOTH East NB and West SB viaduct arms >= 0.95m outside Helmsley South facade
  // and mount flush Beaux-Arts dressed granite vaulted portal arches!
  {
    const helmsley = bldgIndex.byBin.get(1036185);
    const pW = getPoly("park_ave_viaduct_west_sb");
    const pE = getPoly("park_ave_viaduct_east_nb");
    if (helmsley) {
      if (trimOutsideBuildingWithPortal(pW, helmsley, true, {
        minClear: 1.0,
        label: "Helmsley Building West Arch (Park Ave SB)",
        style: "beaux_arts_granite",
        clearHeight: 5.5,
      }, sampleTerrain)) {
        log.push(`park_ave_viaduct_west_sb: trimmed outside Helmsley BIN 1036185 + Beaux-Arts granite portal (${pW.points.length} pts)`);
      }
      if (trimOutsideBuildingWithPortal(pE, helmsley, false, {
        minClear: 1.0,
        label: "Helmsley Building East Arch (Park Ave NB)",
        style: "beaux_arts_granite",
        clearHeight: 5.5,
      }, sampleTerrain)) {
        log.push(`park_ave_viaduct_east_nb: trimmed outside Helmsley BIN 1036185 + Beaux-Arts granite portal (${pE.points.length} pts)`);
      }
    }
  }

  // --- 3 & 3B. GWB / TRANS-MANHATTAN UPPER & LOWER APPROACHES vs GWB BUS STATION & BRIDGE APTS ---
  // tunnels.json `trans_manhattan_expy` already renders the depressed highway beneath Bridge Apts
  // (1079920/1079921) & GWB Bus Station (1085811/1064259). Trim both upper & lower approaches
  // cleanly >= 1.0m outside the West facade of GWB Bus Station (BIN 1064259) + Twin-Arch portals!
  {
    const busSta = bldgIndex.byBin.get(1064259);
    const gwbUp = getPoly("gwb_trans_manhattan_upper_approach");
    if (busSta) {
      if (trimOutsideBuildingWithPortal(gwbUp, busSta, true, {
        minClear: 1.05,
        label: "George Washington Bridge Bus Station West Upper Twin-Arch Portal (I-95)",
        style: "concrete_highway",
        clearHeight: 6.2,
        twinArch: true,
      }, sampleTerrain)) {
        if (gwbUp.bridgeTieIn) gwbUp.bridgeTieIn.endIndex = -1;
        log.push(`gwb_trans_manhattan_upper_approach: trimmed outside GWB Bus Station BIN 1064259 + Twin-Arch highway portal (${gwbUp.points.length} pts)`);
      }

      const gwbLo = byId.get("gwb_trans_manhattan_lower_approach");
      if (gwbLo) {
        if (trimOutsideBuildingWithPortal(gwbLo, busSta, true, {
          minClear: 1.05,
          label: "George Washington Bridge Bus Station West Lower Twin-Arch Portal (I-95)",
          style: "concrete_highway",
          clearHeight: 5.6,
          twinArch: true,
        }, sampleTerrain)) {
          if (gwbLo.bridgeTieIn) gwbLo.bridgeTieIn.endIndex = -1;
          log.push(`gwb_trans_manhattan_lower_approach: trimmed outside GWB Bus Station BIN 1064259 + Lower Twin-Arch portal (${gwbLo.points.length} pts)`);
        }
      }
    }
  }

  // --- 4. GWB -> HENRY HUDSON PARKWAY SB HELICAL RAMP (9 Washington Heights apartment buildings!) ---
  // Reroute upper half West-Southwest over wide-open Fort Washington Park bluff instead of cutting
  // East through Pinehurst Ave / Cabrini Blvd apartments, joining tangentially into SW-heading
  // tail vertex (3505.1, -10991.0, dir=(-0.57, +0.82)) so dot(inDir, outDir) > 0.98 and 0 hairpin spike!
  {
    const helix = getPoly("gwb_hhp_helical_ramp_sb");
    const preHits = scanPolylineClips(helix, bldgIndex, 0.25);
    const preTurn = computeMaxTurnAngleDeg(helix.points);
    if (preHits.length > 0 || preTurn.maxDeg > 25.0) {
      const startPt = helix.points[0]; // Exact GWB Upper Deck tie-in (3766.4, -11190.3, d=57.98)
      // Locate clean SW-heading tail anchor (orig[63] = (3505.1, -10991.0, d=43.2), dir=(-0.57, +0.82))
      let joinIdx = findClosestVertexIdx(helix.points, 3505.1, -10991.0, 10.0);
      if (joinIdx < 0) joinIdx = Math.min(63, helix.points.length - 10);
      const tail = helix.points.slice(joinIdx);
      const j0 = tail[0];
      const j1 = tail[Math.min(1, tail.length - 1)];
      const tdx = j1[0] - j0[0], tdz = j1[1] - j0[1], tdl = Math.hypot(tdx, tdz) || 1;
      const tux = tdx / tdl, tuz = tdz / tdl; // (-0.57, +0.82)
      // Lead-in point 26m upstream along exact tail tangent so Catmull-Rom meets tail with C1 continuity (dot > 0.99)!
      const leadX = j0[0] - tux * 26.0;
      const leadZ = j0[1] - tuz * 26.0;
      const ctrl = [
        [startPt[0], startPt[1]],
        [3712.0, -11196.0],
        [3648.0, -11184.0],
        [3592.0, -11146.0],
        [3552.0, -11088.0],
        [leadX, leadZ],
        [j0[0], j0[1]],
      ];
      const curvedXY = buildSmoothCurve2D(ctrl, 7.5, 12);
      // Smooth elevation profile from GWB 57.98m down to tail[0].deckY (~43.2m -> ~4.3% grade!)
      const cum = [0];
      for (let i = 1; i < curvedXY.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(curvedXY[i][0] - curvedXY[i - 1][0], curvedXY[i][1] - curvedXY[i - 1][1]));
      }
      const tot = cum[cum.length - 1] || 1;
      const yStart = startPt[3];
      const yJoin = j0[3];
      const yArr = curvedXY.map((_, idx) => yStart + (yJoin - yStart) * (cum[idx] / tot));
      const newHead = packPoints(curvedXY, yArr, sampleTerrain, helix.deckThickness || 1.4, false);
      newHead.pop(); // avoid duplicate join vertex
      helix.points = newHead.concat(tail);
      resyncTerrainAndGrades(helix, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.066 });
      const postTurn = computeMaxTurnAngleDeg(helix.points);
      log.push(`gwb_hhp_helical_ramp_sb: smooth C1 West park sweep into SW tail (${helix.points.length} pts, maxTurn=${postTurn.maxDeg.toFixed(1)}°)`);
    }
  }

  // --- 5. PORT AUTHORITY BUS TERMINAL RAMP `en_3` (4 buildings: 1083741, 1013004, 1013005, 1012993) ---
  // Reroute cleanly along the wide-open Port Authority / Lincoln Tunnel elevated ramp plaza (z = -1052..-1042)
  // connecting 9th Ave / W 41st St cleanly up to (-804.6, -1018.5, d=21.7m) with 0 building clips!
  {
    const pa3 = getPoly("tunnel_portals_port_authority_bus_terminal_en_3");
    const preHits = scanPolylineClips(pa3, bldgIndex, 0.25);
    if (preHits.length > 0) {
      const endPt = pa3.points[pa3.points.length - 1]; // Exact (-804.6, -1018.5, d=21.7)
      const ctrl = [
        [-622.0, -1039.5],
        [-652.0, -1049.5],
        [-702.0, -1052.5],
        [-756.0, -1048.0],
        [-792.0, -1036.0],
        [endPt[0], endPt[1]],
      ];
      const xy = buildSmoothCurve2D(ctrl, 6.0, 8);
      const cum = [0];
      for (let i = 1; i < xy.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
      }
      const tot = cum[cum.length - 1] || 1;
      const yStart = sampleTerrain(ctrl[0][0], ctrl[0][1]) + 0.28;
      const yEnd = endPt[3];
      const yArr = xy.map((_, idx) => yStart + (yEnd - yStart) * (cum[idx] / tot));
      pa3.points = packPoints(xy, yArr, sampleTerrain, pa3.deckThickness || 1.2, false);
      resyncTerrainAndGrades(pa3, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.066 });
      log.push(`tunnel_portals_port_authority_bus_terminal_en_3: rerouted along open Port Authority ramp plaza (${pa3.points.length} pts)`);
    }
  }

  // --- 6. FDR DRIVE E 63RD ST SB ENTRANCE (500 E 63 St BIN 1090711, 124m tower!) ---
  // Route upper approach East through the wide-open 35m Manhattan waterfront FDR Drive corridor
  // between BIN 1090711 (maxX=2443) and East River shoreline (x=2481), joining tangentially
  // into orig[18] (2351.8, -1282.1, dir=(-0.62, +0.79)) so maxTurnAngleDeg <= 22°!
  {
    const e63 = getPoly("fdr_drive_fdr_drive_sb_entrance_e_63_st_1");
    const preHits = scanPolylineClips(e63, bldgIndex, 0.25);
    const preTurn = computeMaxTurnAngleDeg(e63.points);
    if (preHits.length > 0 || preTurn.maxDeg > 25.0) {
      let joinIdx = findClosestVertexIdx(e63.points, 2351.8, -1282.1, 8.0);
      if (joinIdx < 0) joinIdx = Math.min(18, e63.points.length - 10);
      const tail = e63.points.slice(joinIdx);
      const j0 = tail[0]; // (2351.8, -1282.1, d=12.7)
      const j1 = tail[Math.min(1, tail.length - 1)];
      const tdx = j1[0] - j0[0], tdz = j1[1] - j0[1], tdl = Math.hypot(tdx, tdz) || 1;
      const tux = tdx / tdl, tuz = tdz / tdl; // (-0.62, +0.79)
      const leadX = j0[0] - tux * 24.0; // ~(2366.7, -1301.0)
      const leadZ = j0[1] - tuz * 24.0;
      const ctrl = [
        [2445.0, -1382.0],
        [2457.0, -1356.0],
        [2452.0, -1329.0],
        [2431.0, -1310.0],
        [2396.0, -1307.0],
        [leadX, leadZ],
        [j0[0], j0[1]],
      ];
      const xy = buildSmoothCurve2D(ctrl, 6.5, 10);
      const cum = [0];
      for (let i = 1; i < xy.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
      }
      const tot = cum[cum.length - 1] || 1;
      const yStart = sampleTerrain(ctrl[0][0], ctrl[0][1]) + 0.28;
      const yJoin = j0[3];
      const yArr = xy.map((_, idx) => yStart + (yJoin - yStart) * (cum[idx] / tot));
      const head = packPoints(xy, yArr, sampleTerrain, e63.deckThickness || 1.2, false);
      head.pop();
      e63.points = head.concat(tail);
      resyncTerrainAndGrades(e63, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.066 });
      const postTurn = computeMaxTurnAngleDeg(e63.points);
      log.push(`fdr_drive_fdr_drive_sb_entrance_e_63_st_1: smooth C1 East waterfront sweep (${e63.points.length} pts, maxTurn=${postTurn.maxDeg.toFixed(1)}°)`);
    }
  }

  // --- 7, 8, 9. FDR DOUBLE-DECK CANTILEVERS (Sutton Place, UN HQ, Carl Schurz) ---
  // Note: SB decks run North -> South-West, so NEGATIVE right-vector points EAST toward East River seawall!
  {
    const sutton = getPoly("fdr_sutton_cantilever_upper_sb");
    if (scanPolylineClips(sutton, bldgIndex, 0.25).length > 0) {
      // Smoothly bow segs 36..64 East onto the outboard East River seawall promenade outside 25 & 45 Sutton Pl S
      smoothLateralShift(sutton, 35, 44, 57, 65, -24.5, sampleTerrain, { pinStart: true, pinEnd: true });
      log.push(`fdr_sutton_cantilever_upper_sb: bowed East onto outboard East River cantilever clearing 25 & 45 Sutton Pl S`);
    }

    const un = getPoly("fdr_un_cantilever_upper_sb");
    if (scanPolylineClips(un, bldgIndex, 0.25).length > 0) {
      smoothLateralShift(un, 8, 14, 38, 46, -5.0, sampleTerrain, { pinStart: true, pinEnd: true });
      log.push(`fdr_un_cantilever_upper_sb: nudged 5.0m East clearing UN HQ & South Annex`);
    }

    const carl = getPoly("fdr_carl_schurz_cantilever_upper_sb");
    if (scanPolylineClips(carl, bldgIndex, 0.25).length > 0) {
      smoothLateralShift(carl, 38, 44, 50, 54, -5.5, sampleTerrain, { pinStart: true, pinEnd: true });
      log.push(`fdr_carl_schurz_cantilever_upper_sb: nudged 5.5m East clearing 10 Gracie Sq & 610 E 83 St`);
    }
  }

  // --- 10. 125TH STREET MANHATTANVILLE STEEL ARCH VIADUCT (4 Riverside Dr buildings!) ---
  // Runs South -> North-East, so NEGATIVE right-vector points WEST toward Riverside Park!
  {
    const rsd = getPoly("riverside_dr_125_arch_viaduct");
    if (scanPolylineClips(rsd, bldgIndex, 0.25).length > 0) {
      smoothLateralShift(rsd, 8, 13, 16, 22, -4.0, sampleTerrain, { pinStart: true, pinEnd: true });
      smoothLateralShift(rsd, 54, 69, 80, 80, -19.0, sampleTerrain, { pinStart: true, pinEnd: false });
      // Keep north touchdown flush with surface terrain
      const last = rsd.points[rsd.points.length - 1];
      last[3] = roundN(last[2] + 0.28, 2);
      last[4] = 0.0;
      resyncTerrainAndGrades(rsd, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.062 });
      log.push(`riverside_dr_125_arch_viaduct: shifted West onto clear Riverside Dr / Park corridor clearing 4 buildings`);
    }
  }

  // --- 11. HHP NORTH RIVER WWTP CONNECTORS (`hhp_2`, `hhp_5`, `et_12_sb_1`, `entrance_nb_1`) ---
  // Curve north ends East away from WWTP BIN 1084789 while keeping south junctions pinned 0.000m to hhp_125_sb/nb!
  {
    const wwtp = bldgIndex.byBin.get(1084789);
    const h2 = getPoly("henry_hudson_parkway_henry_hudson_parkway_2");
    if (scanPolylineClips(h2, bldgIndex, 0.25).length > 0) {
      // h2 runs North(0) -> South(9, welded to hhp_125_sb_arch_viaduct)! Negative right = East!
      smoothLateralShift(h2, 0, 0, 5, 8, -26.0, sampleTerrain, { pinStart: false, pinEnd: true });
      h2.points[0][3] = roundN(h2.points[0][2] + 0.28, 2);
      h2.points[0][4] = 0.0;
      resyncTerrainAndGrades(h2, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.068 });
      log.push(`henry_hudson_parkway_henry_hudson_parkway_2: shifted north end East clear of North River WWTP (south pin preserved)`);
    }

    // Also shift `henry_hudson_parkway_henry_hudson_parkway_et_12_sb_1` north takeoff East off WWTP 2D footprint
    // so runtime Pass 4B junction welding to hhp_2 never elevates it into BIN 1084789!
    const et12 = byId.get("henry_hudson_parkway_henry_hudson_parkway_et_12_sb_1");
    if (et12 && wwtp && obbPenetration2D(et12.points[0][0], et12.points[0][1], wwtp, 4.0) > 0) {
      // et12 runs North(0) -> South(39)! Negative right = East!
      smoothLateralShift(et12, 0, 0, 6, 15, -22.0, sampleTerrain, { pinStart: false, pinEnd: true });
      et12.points[0][3] = roundN(et12.points[0][2] + 0.28, 2);
      et12.points[0][4] = 0.0;
      resyncTerrainAndGrades(et12, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.068 });
      log.push(`henry_hudson_parkway_henry_hudson_parkway_et_12_sb_1: shifted north takeoff East clear of North River WWTP`);
    }

    const h5 = getPoly("henry_hudson_parkway_henry_hudson_parkway_5");
    if (scanPolylineClips(h5, bldgIndex, 0.25).length > 0) {
      // h5 runs South(0, welded to hhp_125_nb_arch_viaduct) -> North(9)! Positive right = East!
      smoothLateralShift(h5, 1, 5, 9, 9, +13.0, sampleTerrain, { pinStart: true, pinEnd: false });
      const nLast = h5.points[h5.points.length - 1];
      nLast[3] = roundN(nLast[2] + 0.28, 2);
      nLast[4] = 0.0;
      resyncTerrainAndGrades(h5, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.068 });
      // Also smoothly pull welded `henry_hudson_parkway_henry_hudson_parkway_entrance_nb_1` north tip to stay 0.000m connected to h5!
      const entNb = byId.get("henry_hudson_parkway_henry_hudson_parkway_entrance_nb_1");
      if (entNb && entNb.points.length >= 10) {
        const eN = entNb.points.length;
        const oldTip = entNb.points[eN - 1];
        const ddx = nLast[0] - oldTip[0], ddz = nLast[1] - oldTip[1];
        if (Math.hypot(ddx, ddz) > 0.5 && Math.hypot(ddx, ddz) < 25.0) {
          const blendStart = Math.max(1, eN - 14);
          for (let i = blendStart; i < eN; i++) {
            const w = smoothstep((i - blendStart) / (eN - 1 - blendStart));
            entNb.points[i][0] += ddx * w;
            entNb.points[i][1] += ddz * w;
          }
          entNb.points[eN - 1][0] = nLast[0];
          entNb.points[eN - 1][1] = nLast[1];
          entNb.points[eN - 1][3] = nLast[3];
          resyncTerrainAndGrades(entNb, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.068 });
        }
      }
      log.push(`henry_hudson_parkway_henry_hudson_parkway_5: shifted north end East clear of North River WWTP (welded junctions preserved)`);
    }
  }

  // --- 12. HHP EXIT 14 NB vs NYS PSYCHIATRIC INSTITUTE (BIN 1085495) ---
  {
    const et14 = getPoly("henry_hudson_parkway_henry_hudson_parkway_et_14_nb_1");
    if (scanPolylineClips(et14, bldgIndex, 0.25).length > 0) {
      // Runs South -> North, negative right = West into Riverside/Fort Washington Park!
      smoothLateralShift(et14, 16, 26, 38, 48, -20.5, sampleTerrain, { pinStart: true, pinEnd: true });
      log.push(`henry_hudson_parkway_henry_hudson_parkway_et_14_nb_1: bowed West into park clearing NYS Psychiatric Inst`);
    }
  }

  // --- 13. FDR DRIVE NB BROOKLYN BRIDGE APPROACH vs MUNICIPAL BUILDING (BIN 1001394, 178m Hero!) ---
  // Segs 0..3 graze corner of Municipal Building at ground level (clr=0.0). Trim/start cleanly 2m outside OBB!
  {
    const bbNb = getPoly("fdr_drive_fdr_drive_nb_en_brooklyn_brdg_1");
    const muni = bldgIndex.byBin.get(1001394);
    if (muni && scanPolylineClips(bbNb, bldgIndex, 0.25).length > 0) {
      // Drop first 4 ground-level vertices inside Municipal Bldg corner -> starts cleanly on open Park Row plaza at clr=0.0!
      let firstClear = 0;
      const hw = (Number(bbNb.width) || 7.72) * 0.5;
      for (let i = 0; i < Math.min(12, bbNb.points.length - 2); i++) {
        const a = bbNb.points[i], c = bbNb.points[i + 1];
        const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        let bad = false;
        for (const off of [0, -hw, hw]) {
          if (obbPenetration2D(a[0] + rx * off, a[1] + rz * off, muni, 1.2) > 0) { bad = true; break; }
        }
        if (bad) firstClear = i + 1;
      }
      if (firstClear > 0) {
        bbNb.points = bbNb.points.slice(firstClear);
        bbNb.points[0][3] = roundN(sampleTerrain(bbNb.points[0][0], bbNb.points[0][1]) + 0.28, 2);
        bbNb.points[0][4] = 0.0;
        resyncTerrainAndGrades(bbNb, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.068 });
        log.push(`fdr_drive_fdr_drive_nb_en_brooklyn_brdg_1: trimmed ${firstClear} start ground verts outside Municipal Bldg BIN 1001394`);
      }
    }
  }

  // --- 14 & 15. MANHATTAN BRIDGE CANAL ST UPPER RAMPS (West vs 1003902/1003918; East vs 1075787) ---
  {
    const mbW = getPoly("manhattan_bridge_canal_upper_west");
    if (scanPolylineClips(mbW, bldgIndex, 0.25).length > 0) {
      // Bridge tie-in is at endIndex -1 (end); nudge start/approach segs 0..13 by +5.8m (into open Canal St plaza!)
      smoothLateralShift(mbW, 0, 0, 7, 15, +5.8, sampleTerrain, { pinStart: false, pinEnd: true });
      mbW.points[0][3] = roundN(mbW.points[0][2] + 0.28, 2);
      mbW.points[0][4] = 0.0;
      resyncTerrainAndGrades(mbW, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.065 });
      log.push(`manhattan_bridge_canal_upper_west: shifted approach +5.8m clearing 133 & 145 Canal St`);
    }

    const mbE = getPoly("manhattan_bridge_canal_upper_east");
    if (scanPolylineClips(mbE, bldgIndex, 0.25).length > 0) {
      // Bridge tie-in is at endIndex 0 (start); nudge segs 3..14 by +4.2m (away from Confucius Plaza 1075787!)
      smoothLateralShift(mbE, 2, 6, 9, 16, +4.2, sampleTerrain, { pinStart: true, pinEnd: true });
      log.push(`manhattan_bridge_canal_upper_east: nudged +4.2m clearing Confucius Plaza BIN 1075787`);
    }
  }

  // --- 16, 17, 18. MINOR CURBSIDE GRAZES (Pearl St kiosk, FDR 7 shed, HRD Exit 18 booth) ---
  {
    const pearl = getPoly("fdr_drive_fdr_drive_sb_entrance_pearl_st_1");
    if (scanPolylineClips(pearl, bldgIndex, 0.25).length > 0) {
      // Seg 0 sits right on tiny 4m kiosk BIN 1089814 at clr=0.0 -> trim first point cleanly onto open South St
      const k = bldgIndex.byBin.get(1089814);
      if (k && pearl.points.length > 5) {
        // Advance start along seg 0->1 until clear of kiosk by >= 1.2m
        const p0 = pearl.points[0], p1 = pearl.points[1];
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l;
        let adv = 0;
        while (adv < 12.0 && obbPenetration2D(p0[0] + ux * adv, p0[1] + uz * adv, k, 3.8) > 0) adv += 0.5;
        if (adv >= l) pearl.points.shift();
        else {
          pearl.points[0][0] = p0[0] + ux * adv;
          pearl.points[0][1] = p0[1] + uz * adv;
        }
        pearl.points[0][3] = roundN(sampleTerrain(pearl.points[0][0], pearl.points[0][1]) + 0.28, 2);
        pearl.points[0][4] = 0.0;
        resyncTerrainAndGrades(pearl, sampleTerrain, { pinStart: true, pinEnd: true, maxGrade: 0.066 });
        log.push(`fdr_drive_fdr_drive_sb_entrance_pearl_st_1: shifted ground touchdown clear of kiosk BIN 1089814`);
      }
    }

    const fdr7 = getPoly("fdr_drive_franklin_d_roosevelt_drive_7");
    if (scanPolylineClips(fdr7, bldgIndex, 0.25).length > 0) {
      // Determine which lateral sign moves away from BIN 1087761
      const sh = bldgIndex.byBin.get(1087761);
      if (sh) {
        const p = fdr7.points[46], pNext = fdr7.points[47];
        const dx = pNext[0] - p[0], dz = pNext[1] - p[1], l = Math.hypot(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        const dot = (sh.cx - p[0]) * rx + (sh.cz - p[1]) * rz;
        const sign = dot >= 0 ? -1 : 1;
        smoothLateralShift(fdr7, 40, 44, 48, 53, sign * 2.5, sampleTerrain, { pinStart: true, pinEnd: true });
        log.push(`fdr_drive_franklin_d_roosevelt_drive_7: nudged ${sign * 2.5}m clearing shed BIN 1087761`);
      }
    }

    const hrd18 = getPoly("harlem_river_drive_harlem_river_drive_exit_18_nb_1");
    if (scanPolylineClips(hrd18, bldgIndex, 0.25).length > 0) {
      const sh = bldgIndex.byBin.get(1089088);
      if (sh) {
        const p = hrd18.points[21], pNext = hrd18.points[22];
        const dx = pNext[0] - p[0], dz = pNext[1] - p[1], l = Math.hypot(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        const dot = (sh.cx - p[0]) * rx + (sh.cz - p[1]) * rz;
        const sign = dot >= 0 ? -1 : 1;
        smoothLateralShift(hrd18, 16, 20, 23, 28, sign * 2.5, sampleTerrain, { pinStart: true, pinEnd: true });
        log.push(`harlem_river_drive_harlem_river_drive_exit_18_nb_1: nudged ${sign * 2.5}m clearing booth BIN 1089088`);
      }
    }
  }

  // --- 19, 20, 21. LEGACY `tunnel_cut` PORTAL APPROACHES (Holland Entrance/Exit, Battery Park East) ---
  // Realign cleanly onto open street/plaza corridors so ALL 139/139 polylines in elevated_roads.json have 0 clips!
  {
    const syncTunnelPortal = (pl, ctrlXY) => {
      const xy = buildSmoothCurve2D(ctrlXY, 7.0, 6);
      const n = xy.length;
      const yStart = sampleTerrain(xy[0][0], xy[0][1]) + 0.28;
      const yEnd = sampleTerrain(xy[n - 1][0], xy[n - 1][1]) - 4.8;
      const yArr = xy.map((_, i) => yStart + (yEnd - yStart) * (i / Math.max(1, n - 1)));
      pl.points = packPoints(xy, yArr, sampleTerrain, pl.deckThickness || 0.6, true);
      if (pl.portalBox) {
        const last = pl.points[n - 1], prev = pl.points[n - 2];
        pl.portalBox.x = last[0];
        pl.portalBox.z = last[1];
        pl.portalBox.groundY = last[2];
        pl.portalBox.portalFloorY = last[3];
        pl.portalBox.headingRad = roundN(Math.atan2(last[0] - prev[0], last[1] - prev[1]), 4);
      }
    };

    const bpEast = getPoly("tunnel_battery_park_underpass_east");
    if (scanPolylineClips(bpEast, bldgIndex, 0.25).length > 0) {
      // Shift cleanly SE onto open South St / Whitehall Plaza outside Staten Island Ferry Terminal BIN 1085792!
      syncTunnelPortal(bpEast, [[-2242.0, 5342.0], [-2192.0, 5304.0], [-2142.0, 5266.0]]);
      log.push(`tunnel_battery_park_underpass_east: realigned onto open South St plaza outside Whitehall Terminal`);
    }

    const holIn = getPoly("tunnel_holland_entrance_portal");
    if (scanPolylineClips(holIn, bldgIndex, 0.25).length > 0) {
      // Align cleanly along open Canal St / Hudson St rotary plaza (~82m span -> <= 6.5% grade, 0 building hits!)
      syncTunnelPortal(holIn, [[-1826.0, 2690.0], [-1840.0, 2655.0], [-1854.0, 2616.0]]);
      log.push(`tunnel_holland_entrance_portal: realigned onto open Canal/Hudson rotary plaza`);
    }

    const holOut = getPoly("tunnel_holland_exit_portal");
    if (scanPolylineClips(holOut, bldgIndex, 0.25).length > 0) {
      // Start cleanly east of 415 Greenwich St & 10 Hubert St on open Laight St / Holland Exit Plaza!
      syncTunnelPortal(holOut, [[-1936.0, 3008.0], [-1893.0, 3025.0], [-1850.0, 3042.0]]);
      log.push(`tunnel_holland_exit_portal: trimmed start cleanly outside 415 Greenwich St onto open exit plaza`);
    }
  }

  return log;
}

// ============================================================================
// 4. STRICT VERIFICATION SUITE (--verify)
// ============================================================================

async function runStrictVerification(dataset, bldgIndex, sampleTerrain) {
  console.log(`\n=== Running Strict Elevated-Road Verification (${dataset.polylines.length} polylines vs ${bldgIndex.list.length.toLocaleString()} OBBs) ===`);

  let totalClipPairs = 0;
  let clippedPolys = 0;
  let nanCount = 0;
  let floatingStubs = 0;
  let badGrades = 0;
  let badTurns = 0;
  let maxModifiedTurnDeg = 0;
  let maxModifiedTurnId = "";
  let maxModifiedGradePct = 0;
  const clipReport = [];
  const stubReport = [];
  const gradeReport = [];
  const turnReport = [];

  const rot = dataset.rotunda79 || null;
  const rotCx = rot ? rot.center.x : 104.5;
  const rotCz = rot ? rot.center.z : -4138.0;

  // Build quick endpoint/segment adjacency check for floating stub verification
  function hasConnectedDeck(x, z, y, selfIdx) {
    for (let j = 0; j < dataset.polylines.length; j++) {
      if (j === selfIdx) continue;
      const op = dataset.polylines[j];
      const hw = clamp(Number(op.width) || 9.0, 4.5, 28.0) * 0.5;
      const pts = op.points;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
        if (l2 < 1e-4) continue;
        const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
        const qx = a[0] + dx * t, qz = a[1] + dz * t;
        const d = Math.hypot(x - qx, z - qz);
        if (d > hw + 5.5) continue;
        const qy = a[3] + (b[3] - a[3]) * t;
        if (Math.abs(y - qy) <= 3.6) return true;
      }
    }
    return false;
  }

  for (let pi = 0; pi < dataset.polylines.length; pi++) {
    const pl = dataset.polylines[pi];
    const pts = pl.points || [];
    for (let i = 0; i < pts.length; i++) {
      for (let c = 0; c < 5; c++) {
        if (!Number.isFinite(pts[i][c])) nanCount++;
      }
    }

    // 1. Building OBB Penetration Check (2.0m subsampling across full width: center, +-0.5*halfW, +-halfW!)
    const hits = scanPolylineClips(pl, bldgIndex, 0.0, 2.0);
    if (hits.length > 0) {
      clippedPolys++;
      totalClipPairs += hits.length;
      for (const h of hits) {
        clipReport.push(`  CLIP: ${pl.id} <-> BIN ${h.bin} ("${h.bldg.name || h.bldg.addr}") maxPen=${h.maxPen.toFixed(2)}m segs=${h.segMin}..${h.segMax}`);
      }
    }

    // 2. Floating Stub Check (elevated endpoint clr >= 1.5m must have bridgeTieIn, terminalAnchorage, buildingPortal, Rotunda, or connected deck!)
    if (pl.structureType !== "tunnel_cut" && pl.id !== "rotunda_79_traffic_circle" && pts.length >= 2) {
      for (const isStart of [true, false]) {
        const ep = isStart ? pts[0] : pts[pts.length - 1];
        const clr = ep[4];
        if (clr < 1.5) continue;
        const hasBP = Array.isArray(pl.buildingPortals) && pl.buildingPortals.some((bp) => (isStart ? bp.endIndex === 0 : bp.endIndex !== 0));
        const hasTA = pl.terminalAnchorage && (isStart ? pl.terminalAnchorage.endIndex === 0 : pl.terminalAnchorage.endIndex > 0);
        const hasBT = pl.bridgeTieIn && Math.hypot(ep[0] - pl.bridgeTieIn.x, ep[1] - pl.bridgeTieIn.z) < 26.0;
        const inRot = rot && Math.hypot(ep[0] - rotCx, ep[1] - rotCz) < 58.0;
        if (hasBP || hasTA || hasBT || inRot) continue;
        if (!hasConnectedDeck(ep[0], ep[1], ep[3], pi)) {
          floatingStubs++;
          stubReport.push(`  STUB: ${pl.id}.${isStart ? "start" : "end"} (${ep[0].toFixed(1)}, ${ep[1].toFixed(1)}, clr=${clr.toFixed(1)}m)`);
        }
      }
    }

    // 3. Grade & Smooth Turn-Angle Check on Phase-13 modified polylines (hard <= 7.0% grade & <= 45° turn angle!)
    if (pts.length >= 2) {
      let maxSegG = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const ds = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (ds < 0.5) continue;
        const g = Math.abs(pts[i + 1][3] - pts[i][3]) / ds;
        if (g > maxSegG) maxSegG = g;
      }
      const isMod = PHASE13_MODIFIED_POLY_IDS.has(pl.id);
      if (isMod) {
        if (maxSegG * 100 > maxModifiedGradePct) maxModifiedGradePct = maxSegG * 100;
        if (maxSegG > 0.0705) {
          badGrades++;
          gradeReport.push(`  GRADE: ${pl.id} maxSegGrade=${(maxSegG * 100).toFixed(2)}% (> 7.0%)`);
        }
        const turn = computeMaxTurnAngleDeg(pts);
        if (turn.maxDeg > maxModifiedTurnDeg) {
          maxModifiedTurnDeg = turn.maxDeg;
          maxModifiedTurnId = `${pl.id}@v${turn.maxIdx}`;
        }
        if (turn.maxDeg > 45.0) {
          badTurns++;
          turnReport.push(`  TURN: ${pl.id} maxTurnAngleDeg=${turn.maxDeg.toFixed(1)}° @v${turn.maxIdx} (> 45°)`);
        }
      } else if (pl.structureType !== "tunnel_cut" && maxSegG > 0.12) {
        gradeReport.push(`  WARN_GRADE: ${pl.id} maxSegGrade=${(maxSegG * 100).toFixed(2)}%`);
      }
    }
  }

  // 4. Live Runtime Headless Build Verification via src/world/elevatedHighways.js!
  const elevModUrl = pathToFileURL(path.join(ROOT_DIR, "src", "world", "elevatedHighways.js")).href;
  const { buildElevatedHighways } = await import(elevModUrl);
  const built = await buildElevatedHighways(null, {
    data: dataset,
    sampleTerrain,
    loadTerrainFallback: false,
  });
  const stats = built.getStats();
  const runtimePolys = built.getUnpackedPolylines();
  let runtimeClipPairs = 0;
  const runtimeClipReport = [];
  for (let i = 0; i < runtimePolys.length; i++) {
    const rp = runtimePolys[i];
    const rHits = scanPolylineClips({
      id: rp.meta.id,
      width: rp.meta.width,
      deckThickness: rp.meta.deckThickness,
      points: rp.pts,
    }, bldgIndex, 0.0, 2.0);
    if (rHits.length > 0) {
      runtimeClipPairs += rHits.length;
      for (const h of rHits) {
        runtimeClipReport.push(`  RUNTIME_CLIP: ${rp.meta.id} <-> BIN ${h.bin} maxPen=${h.maxPen.toFixed(2)}m`);
      }
    }
  }
  let gpuMeshNans = 0;
  built.group.traverse((obj) => {
    if (obj.isMesh && obj.geometry?.attributes?.position) {
      const arr = obj.geometry.attributes.position.array;
      for (let k = 0; k < arr.length; k++) if (!Number.isFinite(arr[k])) gpuMeshNans++;
    }
  });
  built.dispose();

  // Print summary
  console.log(`  [Dataset]  Polylines: ${dataset.polylines.length}, Building Penetrations: ${totalClipPairs} (${clippedPolys} / ${dataset.polylines.length} polylines), NaNs: ${nanCount}, Floating Stubs: ${floatingStubs}`);
  console.log(`  [Smooth]   Modified Polylines (${PHASE13_MODIFIED_POLY_IDS.size}): maxTurnAngle=${maxModifiedTurnDeg.toFixed(1)}° (${maxModifiedTurnId}, gate <= 45°), maxGrade=${maxModifiedGradePct.toFixed(2)}% (gate <= 7.0%)`);
  console.log(`  [Runtime]  Draw Calls: ${stats.drawCalls} (max 14), Triangles: ${stats.triangles.toLocaleString()}, Building Portals: ${stats.buildingPortals}, GPU Mesh NaNs: ${gpuMeshNans}, Runtime Clips: ${runtimeClipPairs}`);
  if (clipReport.length) console.log(clipReport.join("\n"));
  if (runtimeClipReport.length) console.log(runtimeClipReport.join("\n"));
  if (stubReport.length) console.log(stubReport.join("\n"));
  if (turnReport.length) console.log(turnReport.join("\n"));
  if (gradeReport.length) console.log(gradeReport.join("\n"));

  const ok =
    totalClipPairs === 0 &&
    clippedPolys === 0 &&
    runtimeClipPairs === 0 &&
    nanCount === 0 &&
    gpuMeshNans === 0 &&
    floatingStubs === 0 &&
    badTurns === 0 &&
    badGrades === 0 &&
    stats.drawCalls <= 14;

  if (!ok) {
    console.error("\nFAIL: Elevated road building-clip / smoothness verification FAILED!");
    process.exitCode = 1;
    return false;
  }
  console.log("\nPASS: 0 / 139 building penetrations, 0 runtime clips, 0 NaNs, 0 floating stubs, maxTurnAngle <= 45°, maxGrade <= 7%, drawCalls <= 14!");
  return true;
}

// ============================================================================
// 5. ENTRYPOINT
// ============================================================================

async function main() {
  const sampleTerrain = loadTerrainSampler(TERRAIN_PATH);
  const bldgIndex = loadBuildingsOBB(DESTRUCT_PATH, META_PATH);
  const dataset = JSON.parse(fs.readFileSync(ELEV_PATH, "utf8"));

  if (!VERIFY_ONLY) {
    const changes = applyAllFixes(dataset, bldgIndex, sampleTerrain);
    dataset.meta = dataset.meta || {};
    dataset.meta.phase13BuildingClipsFixed = true;
    fs.writeFileSync(ELEV_PATH, JSON.stringify(dataset, null, 2));
    console.log(`Applied ${changes.length} architectural clip fixes to ${path.relative(ROOT_DIR, ELEV_PATH)}:`);
    for (const c of changes) console.log(`  - ${c}`);
  }

  await runStrictVerification(dataset, bldgIndex, sampleTerrain);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
