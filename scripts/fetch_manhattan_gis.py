"""
NYC 1:1 Manhattan GIS Data Fetcher
Fetches 100% real official NYC GIS datasets (OTI/DoITT ArcGIS FeatureServers)
and OpenStreetMap 3D building:part / landmark metadata (Overpass API).
Caches raw files in ../data_raw/ for fast reproducible compilation.
"""

import os
import sys
import json
import gzip
import time
import socket
import urllib.request
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

socket.setdefaulttimeout(30)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, "data_raw")
os.makedirs(RAW_DIR, exist_ok=True)

HEADERS = {
    "User-Agent": "NYC-1to1-CodeCity/1.0 (https://localhost)",
    "Accept-Encoding": "gzip, deflate",
}
MANHATTAN_BBOX_ESRI = "-74.028,40.680,-73.900,40.886"


def fetch_json(url, data=None, timeout=35, retries=3):
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip" or raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                return json.loads(raw.decode("utf-8"))
        except Exception as e:
            last_err = e
            wait = 2.0 * (attempt + 1)
            print(f"  [retry {attempt+1}/{retries}] {e} — sleeping {wait:.1f}s...", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_arcgis_paginated(base_url, params, label, page_size=2000, max_workers=6):
    # First get total count
    count_params = dict(params)
    count_params["returnCountOnly"] = "true"
    count_params["f"] = "json"
    count_url = f"{base_url}?{urllib.parse.urlencode(count_params)}"
    total = fetch_json(count_url).get("count", 0)
    print(f"[{label}] Total records reported: {total}", flush=True)
    if total == 0:
        return {"type": "FeatureCollection", "features": []}

    offsets = list(range(0, total, page_size))

    def fetch_page(offset):
        p = dict(params)
        p["resultOffset"] = str(offset)
        p["resultRecordCount"] = str(page_size)
        p["outSR"] = "4326"
        p["f"] = "geojson"
        url = f"{base_url}?{urllib.parse.urlencode(p)}"
        res = fetch_json(url, timeout=60, retries=5)
        feats = res.get("features", [])
        return offset, feats

    all_features = []
    done = 0
    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futures = [ex.submit(fetch_page, off) for off in offsets]
        for fut in as_completed(futures):
            off, feats = fut.result()
            all_features.extend(feats)
            done += 1
            if done % 5 == 0 or done == len(offsets):
                print(f"  [{label}] {done}/{len(offsets)} pages fetched ({len(all_features)} features)", flush=True)

    return {"type": "FeatureCollection", "features": all_features}


def save_json(filename, obj):
    path = os.path.join(RAW_DIR, filename)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"))
    size_mb = os.path.getsize(path) / (1024 * 1024)
    print(f"  -> Saved {filename} ({size_mb:.2f} MB)", flush=True)


def fetch_buildings():
    out_path = os.path.join(RAW_DIR, "buildings_manhattan.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 5_000_000:
        print("[Buildings] Cached buildings_manhattan.geojson found, skipping download.", flush=True)
        return
    url = "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/BUILDING_view/FeatureServer/0/query"
    params = {
        "where": "BIN >= 1000000 AND BIN < 2000000",
        "outFields": "BIN,NAME,HEIGHT_ROOF,GROUND_ELEVATION,CONSTRUCTION_YEAR,FEATURE_CODE,BASE_BBL",
        "orderByFields": "OBJECTID ASC",
    }
    fc = fetch_arcgis_paginated(url, params, "Manhattan Buildings", page_size=2000, max_workers=6)
    save_json("buildings_manhattan.geojson", fc)


def fetch_boroughs():
    out_path = os.path.join(RAW_DIR, "boroughs.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1_000_000:
        print("[Boroughs] Cached clipped-to-shoreline boroughs.geojson found, skipping download.", flush=True)
        return
    # Official NYC Planning Clipped-to-Shoreline Borough Boundaries (nybb: exact rivers & islands!)
    url = "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/NYC_Borough_Boundary/FeatureServer/0/query"
    params = {
        "where": "1=1",
        "outFields": "BoroCode,BoroName",
        "outSR": "4326",
        "f": "geojson",
    }
    print("[Boroughs] Fetching NYC official clipped-to-shoreline borough boundaries...", flush=True)
    fc = fetch_json(f"{url}?{urllib.parse.urlencode(params)}", timeout=45)
    save_json("boroughs.geojson", fc)


def fetch_streets():
    out_path = os.path.join(RAW_DIR, "streets_manhattan.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500_000:
        print("[Streets] Cached streets_manhattan.geojson found, skipping download.", flush=True)
        return
    url = "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/DCM_Street_Center_Line/FeatureServer/0/query"
    params = {
        "where": "Borough='Manhattan'",
        "outFields": "Street_NM,Streetwidth,Feat_Type,RoadwayType",
        "orderByFields": "OBJECTID ASC",
    }
    fc = fetch_arcgis_paginated(url, params, "Manhattan Streets", page_size=2000, max_workers=4)
    save_json("streets_manhattan.geojson", fc)


def fetch_parks():
    out_path = os.path.join(RAW_DIR, "parks_manhattan.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500_000:
        print("[Parks] Cached parks_manhattan.geojson found, skipping download.", flush=True)
        return
    url = "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/2014_Planimetric_Survey___Open_Space_(Parks)/FeatureServer/0/query"
    params = {
        "geometry": MANHATTAN_BBOX_ESRI,
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "park_name,landuse,feat_code,sub_code",
        "orderByFields": "FID ASC",
    }
    fc = fetch_arcgis_paginated(url, params, "Manhattan Parks", page_size=2000, max_workers=4)
    save_json("parks_manhattan.geojson", fc)


def fetch_hydrography():
    out_path = os.path.join(RAW_DIR, "hydrography_manhattan.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 50_000:
        print("[Hydrography] Cached hydrography_manhattan.geojson found, skipping download.", flush=True)
        return
    url = "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/Hydrography_2022/FeatureServer/8/query"
    params = {
        "geometry": MANHATTAN_BBOX_ESRI,
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "NAME,FEATURE_CODE,SUB_FEATURE_CODE",
        "outSR": "4326",
        "f": "geojson",
    }
    print("[Hydrography] Fetching NYC inland waterbodies...", flush=True)
    fc = fetch_json(f"{url}?{urllib.parse.urlencode(params)}", timeout=45)
    save_json("hydrography_manhattan.geojson", fc)


def fetch_piers_arcgis():
    out_path = os.path.join(RAW_DIR, "piers_manhattan.geojson")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 50_000:
        print("[Piers] Cached piers_manhattan.geojson found, skipping download.", flush=True)
        return
    url = "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/Hydro_Structure_2022/FeatureServer/7/query"
    params = {
        "geometry": MANHATTAN_BBOX_ESRI,
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "OBJECTID,FEATURE_CODE,SUB_FEATURE_CODE",
        "orderByFields": "OBJECTID ASC",
    }
    fc = fetch_arcgis_paginated(url, params, "Manhattan Piers", page_size=2000, max_workers=3)
    save_json("piers_manhattan.geojson", fc)


def fetch_overpass_enrichment():
    out_path = os.path.join(RAW_DIR, "osm_enrichment.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 100_000:
        print("[OSM] Cached osm_enrichment.json found, skipping download.", flush=True)
        return

    ep = "https://overpass-api.de/api/interpreter"
    all_parts = []
    all_named = []

    def run_op(q, label):
        cache_file = os.path.join(RAW_DIR, f"osm_v2_{label}.json")
        if os.path.exists(cache_file) and os.path.getsize(cache_file) > 100:
            print(f"  [OSM {label}] Loaded cache.", flush=True)
            with open(cache_file, "r", encoding="utf-8") as f:
                return json.load(f)
        print(f"[OSM] Querying '{label}' (gzip)...", flush=True)
        data = urllib.parse.urlencode({"data": q}).encode("utf-8")
        try:
            res = fetch_json(ep, data=data, timeout=35, retries=2)
            with open(cache_file, "w", encoding="utf-8") as f:
                json.dump(res, f, separators=(",", ":"))
            return res
        except Exception as e:
            print(f"  [OSM {label}] skipped after error: {e}", flush=True)
            return {"elements": []}

    # 1. Fast full-Manhattan named buildings metadata (out center tags = tiny & super fast!)
    q_named = """[out:json][timeout:25];
way["building"]["name"](40.698,-74.022,40.880,-73.910);
out center tags;"""
    res_named = run_op(q_named, "named_all")
    for el in res_named.get("elements", []):
        c = el.get("center")
        tags = el.get("tags", {})
        if not c or "name" not in tags:
            continue
        all_named.append({
            "id": el["id"],
            "center": [c["lon"], c["lat"]],
            "tags": {k: tags[k] for k in (
                "name", "name:zh", "addr:housenumber", "addr:street",
                "height", "building:levels", "building:colour", "building:material",
                "building:architecture", "start_date", "architect", "nycdoitt:bin"
            ) if k in tags},
        })
    print(f"  [OSM named_all] collected {len(all_named)} named Manhattan buildings!", flush=True)
    time.sleep(1.5)

    # 2. 3D building:part multi-tier skyscrapers in Manhattan's iconic skyline cores
    skyline_zones = [
        ("parts_fidi",     40.701, -74.018, 40.718, -73.998),
        ("parts_mid_s",    40.742, -74.006, 40.755, -73.968),
        ("parts_mid_n",    40.755, -73.998, 40.768, -73.964),
    ]
    for label, s, w, n, e in skyline_zones:
        q_parts = f"""[out:json][timeout:25];
way["building:part"]["height"]({s},{w},{n},{e});
out tags geom;"""
        res_p = run_op(q_parts, label)
        cnt = 0
        for el in res_p.get("elements", []):
            if el.get("type") != "way":
                continue
            tags = el.get("tags", {})
            geom = el.get("geometry", [])
            coords = [(pt["lon"], pt["lat"]) for pt in geom if "lon" in pt and "lat" in pt]
            if len(coords) < 4:
                continue
            all_parts.append({
                "id": el["id"],
                "tags": {k: tags[k] for k in (
                    "height", "min_height", "building:colour", "building:material",
                    "roof:shape", "roof:colour"
                ) if k in tags},
                "coords": coords,
            })
            cnt += 1
        print(f"  [OSM {label}] collected {cnt} 3D building parts!", flush=True)
        time.sleep(1.5)

    def dedup(items):
        seen = set()
        out = []
        for it in items:
            if it["id"] not in seen:
                seen.add(it["id"])
                out.append(it)
        return out

    payload = {
        "building_parts": dedup(all_parts),
        "named_buildings": dedup(all_named),
        "piers": [],
        "highways_extra": [],
    }
    print(f"[OSM] Total deduped: parts={len(payload['building_parts'])}, named={len(payload['named_buildings'])}", flush=True)
    save_json("osm_enrichment.json", payload)


def main():
    t0 = time.time()
    print("=== NYC 1:1 Manhattan GIS Acquisition Pipeline ===", flush=True)
    fetch_boroughs()
    fetch_hydrography()
    fetch_streets()
    fetch_parks()
    fetch_piers_arcgis()
    fetch_buildings()
    fetch_overpass_enrichment()
    print(f"=== Done in {time.time() - t0:.1f}s ===", flush=True)


if __name__ == "__main__":
    main()
