"""
NYC 1:1 Manhattan Real GIS Enrichment Fetcher
Fetches and caches ALL official NYC GIS datasets (NYC Planning DCP & OTI/DoITT
ArcGIS FeatureServers) into ../data_raw/ for true 1:1 Manhattan compilation:
  1. lion_manhattan.geojson         (LION official street network, TrafDir, lanes, widths)
  2. mappluto_manhattan.json        (MapPLUTO tax-lot attributes keyed by 10-digit BBL)
  3. historic_districts.geojson     (NYC LPC Official Historic Districts)
  4. medians_manhattan.geojson      (NYC Planimetric Raised/Planted Medians 2022)
  5. plazas_manhattan.geojson       (NYC Planimetric Pedestrian Plazas 2022/2025)
  6. bus_lanes_manhattan.geojson    (NYC DOT Bus Lanes & Busways)
  7. bike_routes_manhattan.geojson  (NYC DOT Bike Lanes & Protected Routes)
  8. bus_shelters_manhattan.geojson (NYC DOT Bus Shelters)
  9. citibike_manhattan.geojson     (NYC Citi Bike Dock Locations)

Dynamically probes FeatureServer ?f=json metadata for layer IDs, OID fields,
and exact field casing; uses gzip, retries, parallel pagination, and cache skipping.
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

socket.setdefaulttimeout(45)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, "data_raw")
os.makedirs(RAW_DIR, exist_ok=True)

HEADERS = {
    "User-Agent": "NYC-1to1-CodeCity/2.0 (https://localhost)",
    "Accept-Encoding": "gzip, deflate",
}

MANHATTAN_BBOX_ESRI = "-74.028,40.695,-73.902,40.884"
SPATIAL_MANHATTAN = {
    "geometry": MANHATTAN_BBOX_ESRI,
    "geometryType": "esriGeometryEnvelope",
    "inSR": "4326",
    "spatialRel": "esriSpatialRelIntersects",
}


def fetch_json(url, data=None, timeout=45, retries=4):
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip" or raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                obj = json.loads(raw.decode("utf-8"))
                if isinstance(obj, dict) and "error" in obj:
                    raise RuntimeError(f"ArcGIS error: {obj['error']}")
                return obj
        except Exception as e:
            last_err = e
            wait = 1.5 * (attempt + 1)
            print(f"  [retry {attempt+1}/{retries}] {e} — sleeping {wait:.1f}s...", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def resolve_layer(service_urls, desired_fields=None, prefer_layer_id=None):
    """
    Dynamically probe candidate FeatureServer URLs via ?f=json to resolve:
      - working layer query URL
      - exact objectIdField
      - exact maxRecordCount
      - matched outFields list (preserving server casing)
    """
    last_err = None
    for base in service_urls:
        try:
            meta = fetch_json(f"{base}?f=json", timeout=25, retries=2)
            layers = meta.get("layers", [])
            if not layers:
                continue
            chosen = layers[0]
            if prefer_layer_id is not None:
                for lyr in layers:
                    if lyr.get("id") == prefer_layer_id:
                        chosen = lyr
                        break
            lid = chosen["id"]
            lmeta = fetch_json(f"{base}/{lid}?f=json", timeout=25, retries=2)
            server_fields = [f["name"] for f in lmeta.get("fields", [])]
            field_map_lower = {f.lower(): f for f in server_fields}
            oid_field = lmeta.get("objectIdField") or field_map_lower.get("objectid") or field_map_lower.get("fid") or "OBJECTID"
            max_rec = min(int(lmeta.get("maxRecordCount") or 2000), 2000)

            if desired_fields:
                matched = []
                for df in desired_fields:
                    actual = field_map_lower.get(df.lower())
                    if actual and actual not in matched:
                        matched.append(actual)
                if oid_field in server_fields and oid_field not in matched:
                    matched.insert(0, oid_field)
                out_fields = ",".join(matched) if matched else "*"
            else:
                out_fields = "*"

            return {
                "service_url": base,
                "layer_id": lid,
                "layer_name": lmeta.get("name", ""),
                "query_url": f"{base}/{lid}/query",
                "oid_field": oid_field,
                "max_rec": max_rec,
                "out_fields": out_fields,
                "all_fields": server_fields,
            }
        except Exception as e:
            last_err = e
            print(f"  [probe fallback] {base} failed: {e}", flush=True)
    raise RuntimeError(f"All candidate services failed: {last_err}")


def fetch_arcgis_paginated(layer_info, params, label, fmt="geojson", return_geometry=True, max_workers=6):
    query_url = layer_info["query_url"]
    oid_field = layer_info["oid_field"]
    page_size = layer_info["max_rec"]

    base_params = dict(params)
    if "where" not in base_params:
        base_params["where"] = "1=1"
    if "outFields" not in base_params:
        base_params["outFields"] = layer_info["out_fields"]

    # Query exact total count first
    count_params = dict(base_params)
    count_params["returnCountOnly"] = "true"
    count_params["f"] = "json"
    count_res = fetch_json(f"{query_url}?{urllib.parse.urlencode(count_params)}", timeout=35, retries=3)
    total = int(count_res.get("count", 0))
    print(f"[{label}] Layer={layer_info['layer_name']} (id={layer_info['layer_id']}), total={total}, page={page_size}", flush=True)
    if total == 0:
        return {"type": "FeatureCollection", "features": []} if fmt == "geojson" else []

    offsets = list(range(0, total, page_size))

    def fetch_page(offset):
        p = dict(base_params)
        p["resultOffset"] = str(offset)
        p["resultRecordCount"] = str(page_size)
        p["orderByFields"] = f"{oid_field} ASC"
        p["f"] = fmt
        if return_geometry:
            p["outSR"] = "4326"
            p["returnGeometry"] = "true"
        else:
            p["returnGeometry"] = "false"
        url = f"{query_url}?{urllib.parse.urlencode(p)}"
        res = fetch_json(url, timeout=60, retries=5)
        return offset, res.get("features", [])

    pages = {}
    done = 0
    with ThreadPoolExecutor(max_workers=max_workers) as ex:
        futures = [ex.submit(fetch_page, off) for off in offsets]
        for fut in as_completed(futures):
            off, feats = fut.result()
            pages[off] = feats
            done += 1
            if done % 5 == 0 or done == len(offsets):
                cur_total = sum(len(v) for v in pages.values())
                print(f"  [{label}] {done}/{len(offsets)} pages fetched ({cur_total} features)", flush=True)

    # Assemble deterministically in offset order and deduplicate by OID
    all_features = []
    seen_oids = set()
    for off in sorted(pages.keys()):
        for feat in pages[off]:
            if fmt == "geojson":
                props = feat.get("properties") or {}
                oid = props.get(oid_field, feat.get("id"))
            else:
                props = feat.get("attributes") or {}
                oid = props.get(oid_field)
            if oid is not None:
                if oid in seen_oids:
                    continue
                seen_oids.add(oid)
            all_features.append(feat)

    if fmt == "geojson":
        return {"type": "FeatureCollection", "features": all_features}
    return all_features


def save_json(filename, obj):
    path = os.path.join(RAW_DIR, filename)
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"))
    os.replace(tmp_path, path)
    size_mb = os.path.getsize(path) / (1024 * 1024)
    print(f"  -> Saved {filename} ({size_mb:.2f} MB)", flush=True)
    return path


def is_cached(filename, min_bytes):
    p = os.path.join(RAW_DIR, filename)
    if os.path.exists(p) and os.path.getsize(p) >= min_bytes:
        size_mb = os.path.getsize(p) / (1024 * 1024)
        print(f"[Cache HIT] {filename} ({size_mb:.2f} MB >= {min_bytes} B), skipping.", flush=True)
        return True
    return False


# -------------------- Individual Dataset Fetchers --------------------

def fetch_lion():
    fname = "lion_manhattan.geojson"
    if is_cached(fname, 2_000_000):
        return
    info = resolve_layer(
        ["https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/LION/FeatureServer"],
        desired_fields=[
            "OBJECTID", "Street", "SegmentID", "PhysicalID",
            "TrafDir", "Number_Travel_Lanes", "Number_Park_Lanes", "Number_Total_Lanes",
            "StreetWidth_Min", "StreetWidth_Max", "BikeLane", "BIKE_TRAFDIR",
            "RW_TYPE", "NodeIDFrom", "NodeIDTo", "FeatureTyp", "SegmentTyp",
            "RB_Layer", "POSTED_SPEED", "LBoro", "RBoro",
        ],
    )
    fc = fetch_arcgis_paginated(
        info,
        {"where": "LBoro=1 OR RBoro=1"},
        "LION Manhattan",
        fmt="geojson",
        return_geometry=True,
        max_workers=8,
    )
    save_json(fname, fc)


def fetch_mappluto():
    fname = "mappluto_manhattan.json"
    if is_cached(fname, 1_000_000):
        return
    desired = [
        "OBJECTID", "BBL", "APPBBL", "BldgClass", "LandUse", "YearBuilt", "NumFloors",
        "HistDist", "Landmark", "Address", "BldgArea", "ZoneDist1",
    ]
    info = resolve_layer(
        [
            "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/MapPLUTO_View/FeatureServer",
            "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/MAPPLUTO/FeatureServer",
        ],
        desired_fields=desired,
    )
    # returnGeometry=false for blazing speed (~42,061 Manhattan tax lots in seconds!)
    feats = fetch_arcgis_paginated(
        info,
        {"where": "Borough='MN' OR BoroCode=1"},
        "MapPLUTO Manhattan",
        fmt="json",
        return_geometry=False,
        max_workers=8,
    )
    keep_keys = ("BldgClass", "LandUse", "YearBuilt", "NumFloors", "HistDist", "Landmark", "Address", "BldgArea", "ZoneDist1")
    by_bbl = {}
    app_aliases = []

    def norm_bbl(val):
        if val is None:
            return ""
        try:
            n = int(round(float(val)))
            return str(n) if n > 0 else ""
        except (ValueError, TypeError):
            return str(val).strip()

    for feat in feats:
        attrs = feat.get("attributes") or {}
        bbl_key = norm_bbl(attrs.get("BBL"))
        if not bbl_key:
            continue
        rec = {}
        for k in keep_keys:
            v = attrs.get(k)
            if v is None:
                continue
            if isinstance(v, str):
                v = v.strip()
                if not v:
                    continue
            rec[k] = v
        by_bbl[bbl_key] = rec
        app_key = norm_bbl(attrs.get("APPBBL"))
        if app_key and app_key != bbl_key:
            app_aliases.append((app_key, rec))

    # Secondary O(1) aliases for condo lots (DoITT BASE_BBL often stores pre-condo APPBBL)
    alias_added = 0
    for app_key, rec in app_aliases:
        if app_key not in by_bbl:
            by_bbl[app_key] = rec
            alias_added += 1

    print(f"  [MapPLUTO Manhattan] Indexed {len(by_bbl)} BBL keys ({len(by_bbl) - alias_added} primary + {alias_added} condo APPBBL aliases).", flush=True)
    save_json(fname, by_bbl)


def fetch_historic_districts():
    fname = "historic_districts.geojson"
    if is_cached(fname, 50_000):
        return
    info = resolve_layer(
        [
            "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/HistoricDistrict_view/FeatureServer",
            "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/v_GFT_Historic_Districts/FeatureServer",
        ],
        desired_fields=["OBJECTID", "NAME", "LP_NUMBER", "BOROUGH", "EXTENSION", "DESIGNATED", "variable_id"],
    )
    fc = fetch_arcgis_paginated(
        info,
        {**SPATIAL_MANHATTAN, "where": "1=1"},
        "Historic Districts",
        fmt="geojson",
        return_geometry=True,
        max_workers=4,
    )
    save_json(fname, fc)


def fetch_medians():
    fname = "medians_manhattan.geojson"
    if is_cached(fname, 200_000):
        return
    info = resolve_layer(
        ["https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/Median_2022/FeatureServer"],
        desired_fields=["OBJECTID", "STREET_NAME", "FEATURE_CODE", "SUB_FEATURE_CODE", "STATUS"],
        prefer_layer_id=9,
    )
    fc = fetch_arcgis_paginated(
        info,
        {**SPATIAL_MANHATTAN, "where": "1=1"},
        "Medians 2022",
        fmt="geojson",
        return_geometry=True,
        max_workers=6,
    )
    save_json(fname, fc)


def fetch_plazas():
    fname = "plazas_manhattan.geojson"
    if is_cached(fname, 50_000):
        return
    info = resolve_layer(
        [
            "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/Plaza_2022/FeatureServer",
            "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/NYC_Planimetric_Database__Public_Plazas_20250630/FeatureServer",
        ],
        desired_fields=["OBJECTID", "FID", "FEATURE_CODE", "SUB_FEATURE_CODE", "STATUS", "Shape__Area"],
        prefer_layer_id=16,
    )
    fc = fetch_arcgis_paginated(
        info,
        {**SPATIAL_MANHATTAN, "where": "1=1"},
        "Pedestrian Plazas",
        fmt="geojson",
        return_geometry=True,
        max_workers=4,
    )
    save_json(fname, fc)


def fetch_bus_lanes():
    fname = "bus_lanes_manhattan.geojson"
    if is_cached(fname, 50_000):
        return
    info = resolve_layer(
        ["https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/Bus_Lanes_and_Bus_Ways_2/FeatureServer"],
        desired_fields=[
            "FID", "Street", "TrafDir", "SegmentID", "RW_TYPE", "BOR_",
            "Facility", "Hours", "Days", "Lane_Type", "Fac_Type1", "Fac_Type2",
            "SBS_Route1", "SBS_Concat", "Prim_Color",
        ],
    )
    fc = fetch_arcgis_paginated(
        info,
        {**SPATIAL_MANHATTAN, "where": "1=1"},
        "Bus Lanes & Busways",
        fmt="geojson",
        return_geometry=True,
        max_workers=4,
    )
    save_json(fname, fc)


def fetch_bike_routes():
    fname = "bike_routes_manhattan.geojson"
    if is_cached(fname, 200_000):
        return
    info = resolve_layer(
        [
            "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/New_York_City_Bike_Routes/FeatureServer",
            "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/Bike_Routes/FeatureServer",
        ],
        desired_fields=[
            "FID", "segmentid", "SegmentID", "street", "boro", "fromstreet", "tostreet",
            "onoffst", "allclasses", "bikedir", "facilitycl", "class", "lanecount",
            "ft_facilit", "tf_facilit", "ft2facilit", "tf2facilit",
        ],
    )
    # Use boro=1 when available, otherwise spatial Manhattan bbox
    has_boro = any(f.lower() == "boro" for f in info["all_fields"])
    params = {"where": "boro=1"} if has_boro else {**SPATIAL_MANHATTAN, "where": "1=1"}
    fc = fetch_arcgis_paginated(
        info,
        params,
        "Bike Routes Manhattan",
        fmt="geojson",
        return_geometry=True,
        max_workers=6,
    )
    save_json(fname, fc)


def fetch_bus_shelters():
    fname = "bus_shelters_manhattan.geojson"
    if is_cached(fname, 30_000):
        return
    info = resolve_layer(
        ["https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/Bus_Shelters/FeatureServer"],
        desired_fields=[
            "FID", "shelter_id", "boro_code", "boro_name", "on_street",
            "cross_stre", "corner", "latitude", "longitude", "ntaname",
        ],
    )
    fc = fetch_arcgis_paginated(
        info,
        {"where": "boro_code='1'"},
        "Bus Shelters Manhattan",
        fmt="geojson",
        return_geometry=True,
        max_workers=4,
    )
    save_json(fname, fc)


def fetch_citibike():
    fname = "citibike_manhattan.geojson"
    if is_cached(fname, 30_000):
        return
    info = resolve_layer(
        [
            "https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/CitiBikeDockLocationsNYC/FeatureServer",
            "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/Citi_Bike_Stations2/FeatureServer",
        ],
        desired_fields=["OBJECTID", "FID", "station_id", "name", "short_name", "capacity", "lat", "lon", "region_id"],
        prefer_layer_id=28,
    )
    fc = fetch_arcgis_paginated(
        info,
        {**SPATIAL_MANHATTAN, "where": "1=1"},
        "Citi Bike Docks",
        fmt="geojson",
        return_geometry=True,
        max_workers=4,
    )
    save_json(fname, fc)


def main():
    t0 = time.time()
    print("=== NYC 1:1 Real Official GIS Enrichment Pipeline ===", flush=True)
    tasks = [
        ("historic_districts", fetch_historic_districts),
        ("plazas", fetch_plazas),
        ("bus_lanes", fetch_bus_lanes),
        ("bus_shelters", fetch_bus_shelters),
        ("citibike", fetch_citibike),
        ("medians", fetch_medians),
        ("bike_routes", fetch_bike_routes),
        ("mappluto", fetch_mappluto),
        ("lion", fetch_lion),
    ]
    # Run multiple datasets concurrently for maximum throughput!
    failures = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(fn): name for name, fn in tasks}
        for fut in as_completed(futs):
            name = futs[fut]
            try:
                fut.result()
            except Exception as e:
                print(f"[ERROR] {name}: {e}", flush=True)
                failures.append((name, str(e)))

    print(f"=== Finished in {time.time() - t0:.1f}s (failures={len(failures)}) ===", flush=True)
    if failures:
        for n, err in failures:
            print(f"  FAILED {n}: {err}", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
