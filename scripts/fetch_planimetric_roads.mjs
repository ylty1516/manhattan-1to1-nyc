/**
 * NYC Official 2022 Planimetric Roadbed & Sidewalk GIS Harvester
 * --------------------------------------------------------------
 * Downloads 100% of Manhattan centimeter-surveyed (0.5ft GSD ASPRS Class 1)
 * 2D Planimetric Roadbed & Sidewalk polygons from NYC OTI official ArcGIS
 * FeatureServers (exact same 2022 flyover survey as Median_2022 & Plaza_2022!):
 *   - Roadbed_2022  (layer 20, ~20,846 Manhattan polygons)
 *   - Sidewalk_2022 (layer 22, ~10,040 Manhattan polygons)
 *
 * Uses deterministic `OBJECTID ASC` pagination with parallel worker concurrency,
 * zero-duplicate deduplication, retry logic, and full `SUB_FEATURE_CODE` /
 * `FEATURE_CODE` / `STATUS` audit.
 *
 * Outputs:
 *   - data_raw/roadbed_manhattan.geojson
 *   - data_raw/sidewalks_manhattan.geojson
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data_raw");

fs.mkdirSync(RAW_DIR, { recursive: true });

// Exact Manhattan bounding envelope (matches brief bbox: -74.025, 40.698, -73.905, 40.882)
const MANHATTAN_BBOX_ESRI = "-74.025,40.698,-73.905,40.882";
const PAGE_SIZE = 2000;
const CONCURRENCY = 6;
const MAX_RETRIES = 5;

const HEADERS = {
  "User-Agent": "NYC-1to1-CodeCity/2.0 (https://localhost)",
  Accept: "application/geo+json, application/json",
};

async function fetchJsonWithRetry(url, label) {
  let lastErr = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
      const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${res.statusText}: ${body.slice(0, 220)}`);
      }
      const data = await res.json();
      if (data && data.error) {
        throw new Error(`ArcGIS API error: ${JSON.stringify(data.error)}`);
      }
      return data;
    } catch (err) {
      lastErr = err;
      const waitMs = 1500 * attempt;
      console.warn(`[${label}] attempt ${attempt}/${MAX_RETRIES} failed: ${err.message} — retrying in ${waitMs}ms...`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

async function fetchArcGisDataset({ serviceName, layerId, name, outFile, outFields }) {
  const t0 = Date.now();
  const queryUrl = `https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/${serviceName}/FeatureServer/${layerId}/query`;

  const baseParams = {
    where: "1=1",
    geometry: MANHATTAN_BBOX_ESRI,
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
  };

  // 1. Query exact total feature count
  const countParams = new URLSearchParams({
    ...baseParams,
    returnCountOnly: "true",
    f: "json",
  });
  const countJson = await fetchJsonWithRetry(`${queryUrl}?${countParams}`, `${name}:count`);
  const expectedCount = Number(countJson.count) || 0;
  console.log(`\n=== Fetching ${name} (${serviceName}/${layerId}) — expectedCount=${expectedCount.toLocaleString()} ===`);

  // 2. Deterministic parallel paginated download ordered by OBJECTID ASC
  const offsets = [];
  for (let off = 0; off < expectedCount; off += PAGE_SIZE) offsets.push(off);

  const pageResults = new Array(offsets.length);
  let nextIdx = 0;
  let completed = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= offsets.length) break;
      const off = offsets[idx];
      const params = new URLSearchParams({
        ...baseParams,
        outFields,
        orderByFields: "OBJECTID ASC",
        resultOffset: String(off),
        resultRecordCount: String(PAGE_SIZE),
        outSR: "4326",
        geometryPrecision: "7",
        f: "geojson",
      });
      const fc = await fetchJsonWithRetry(`${queryUrl}?${params}`, `${name}:off=${off}`);
      const feats = Array.isArray(fc?.features) ? fc.features : [];
      pageResults[idx] = feats;
      completed++;
      console.log(`  [${name}] page ${completed}/${offsets.length} (offset=${off}): received=${feats.length}`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, offsets.length) }, () => worker()));

  // 3. Deterministic dedup by OBJECTID preserving exact order
  const allFeatures = [];
  const seenOids = new Set();
  let dupCount = 0;
  for (let pIdx = 0; pIdx < pageResults.length; pIdx++) {
    const feats = pageResults[pIdx] || [];
    for (const f of feats) {
      if (!f || !f.geometry) continue;
      const p = f.properties || {};
      const oid = p.OBJECTID ?? f.id;
      if (oid != null) {
        if (seenOids.has(oid)) {
          dupCount++;
          continue;
        }
        seenOids.add(oid);
      }
      // Normalize lowercase aliases alongside official uppercase keys for full compatibility
      if (p.SUB_FEATURE_CODE != null && p.sub_code == null) p.sub_code = p.SUB_FEATURE_CODE;
      if (p.FEATURE_CODE != null && p.feat_code == null) p.feat_code = p.FEATURE_CODE;
      if (p.STATUS != null && p.status == null) p.status = p.STATUS;
      allFeatures.push(f);
    }
  }

  // 4. Full attribute & geometry audit
  const geomTypes = new Map();
  const subCodeCounts = new Map();
  const featCodeCounts = new Map();
  const statusCounts = new Map();
  const comboCounts = new Map();
  let totalHoles = 0;
  let polysWithHoles = 0;

  for (const f of allFeatures) {
    const gt = f.geometry?.type || "null";
    geomTypes.set(gt, (geomTypes.get(gt) || 0) + 1);
    const polys = gt === "Polygon" ? [f.geometry.coordinates] : gt === "MultiPolygon" ? f.geometry.coordinates : [];
    for (const poly of polys) {
      if (poly.length > 1) {
        polysWithHoles++;
        totalHoles += poly.length - 1;
      }
    }
    const p = f.properties || {};
    const sc = String(p.SUB_FEATURE_CODE ?? "<null>");
    const fc = String(p.FEATURE_CODE ?? "<null>");
    const st = String(p.STATUS ?? "<null>");
    subCodeCounts.set(sc, (subCodeCounts.get(sc) || 0) + 1);
    featCodeCounts.set(fc, (featCodeCounts.get(fc) || 0) + 1);
    statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
    const combo = `FEATURE_CODE=${fc} | SUB_FEATURE_CODE=${sc} | STATUS=${st}`;
    comboCounts.set(combo, (comboCounts.get(combo) || 0) + 1);
  }

  const outGeo = {
    type: "FeatureCollection",
    name: `nyc_planimetric_${name}_2022_manhattan`,
    source: `NYC OTI ArcGIS FeatureServer ${serviceName}/${layerId}`,
    fetchedAt: new Date().toISOString(),
    bbox: MANHATTAN_BBOX_ESRI,
    features: allFeatures,
  };

  const outPath = path.join(RAW_DIR, outFile);
  fs.writeFileSync(outPath, JSON.stringify(outGeo));
  const bytes = fs.statSync(outPath).size;

  console.log(
    `Saved ${outFile}: ${allFeatures.length.toLocaleString()} features (${(bytes / 1048576).toFixed(2)} MB) ` +
    `in ${((Date.now() - t0) / 1000).toFixed(1)}s [expected=${expectedCount}, dups=${dupCount}]`
  );
  console.log(`  Geometry types: ${JSON.stringify(Object.fromEntries(geomTypes))} [polysWithHoles=${polysWithHoles}, totalHoles=${totalHoles}]`);
  console.log(`  FEATURE_CODE: ${JSON.stringify(Object.fromEntries([...featCodeCounts.entries()].sort()))}`);
  console.log(`  SUB_FEATURE_CODE: ${JSON.stringify(Object.fromEntries([...subCodeCounts.entries()].sort()))}`);
  console.log(`  STATUS: ${JSON.stringify(Object.fromEntries([...statusCounts.entries()].sort()))}`);
  console.log(`  Combinations:`);
  for (const [k, v] of [...comboCounts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k}: ${v.toLocaleString()}`);
  }

  if (Math.abs(allFeatures.length - expectedCount) > 5) {
    throw new Error(`[${name}] Feature count mismatch: fetched=${allFeatures.length}, expected=${expectedCount}`);
  }
}

async function main() {
  console.log("=== NYC Official 2022 Planimetric Roadbed & Sidewalk Harvester ===");
  await fetchArcGisDataset({
    serviceName: "Roadbed_2022",
    layerId: 20,
    name: "roadbed",
    outFile: "roadbed_manhattan.geojson",
    outFields: "OBJECTID,SOURCE_ID,FEATURE_CODE,SUB_FEATURE_CODE,STATUS,Shape__Area,Shape__Length",
  });
  await fetchArcGisDataset({
    serviceName: "Sidewalk_2022",
    layerId: 22,
    name: "sidewalks",
    outFile: "sidewalks_manhattan.geojson",
    outFields: "OBJECTID,SOURCE_ID,FEATURE_CODE,SUB_FEATURE_CODE,STATUS,Shape__Area,Shape__Length",
  });
  console.log("\n=== Planimetric fetch complete! ===");
}

main().catch((err) => {
  console.error("Planimetric fetch failed:", err);
  process.exit(1);
});
