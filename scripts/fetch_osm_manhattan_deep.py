"""
NYC 1:1 Manhattan Deep OSM 3D Building Parts, Roof Shapes & Materials Harvester
-------------------------------------------------------------------------------
Consolidates existing cached OSM files (osm_v2_parts_fidi.json, osm_v2_parts_mid_s.json,
osm_v2_parts_mid_n.json, osm_v2_named_all.json, osm_enrichment.json) and expands full-island
coverage across ALL missing Manhattan zones (Battery, SoHo/Tribeca/LES, Village/NoHo,
Chelsea/Flatiron/Gramercy, Midtown West/East fringes, UWS, UES, Morningside/Columbia,
Harlem, Washington Heights/Inwood) via Overpass API with polite endpoint rotation & retries.

Writes ONLY to: ../data_raw/osm_manhattan_3d_deep.json
"""

import os
import sys
import json
import gzip
import time
import socket
import urllib.request
import urllib.parse
from collections import Counter

socket.setdefaulttimeout(45)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, "data_raw")
OUT_PATH = os.path.join(RAW_DIR, "osm_manhattan_3d_deep.json")

HEADERS = {
    "User-Agent": "NYC-1to1-CodeCity-DeepOSM/2.1 (https://localhost)",
    "Accept-Encoding": "gzip, deflate",
}

OVERPASS_ENDPOINTS = [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

PART_KEEP_TAGS = (
    "building:part",
    "height",
    "min_height",
    "building:levels",
    "building:min_level",
    "building:colour",
    "building:material",
    "building:facade:colour",
    "building:facade:material",
    "building:cladding",
    "building:architecture",
    "roof:shape",
    "roof:height",
    "roof:levels",
    "roof:colour",
    "roof:material",
    "roof:orientation",
    "roof:direction",
    "roof:angle",
    "nycdoitt:bin",
    "name",
)

NAMED_KEEP_TAGS = (
    "name",
    "name:zh",
    "addr:housenumber",
    "addr:street",
    "height",
    "building:levels",
    "building:colour",
    "building:material",
    "building:facade:colour",
    "building:facade:material",
    "building:cladding",
    "building:architecture",
    "roof:shape",
    "roof:height",
    "roof:levels",
    "roof:colour",
    "roof:material",
    "roof:orientation",
    "roof:direction",
    "start_date",
    "architect",
    "nycdoitt:bin",
    "amenity",
    "tourism",
    "historic",
    "religion",
)

ENRICH_KEEP_TAGS = (
    "nycdoitt:bin",
    "name",
    "height",
    "building:levels",
    "building:colour",
    "building:material",
    "building:facade:colour",
    "building:cladding",
    "building:architecture",
    "roof:shape",
    "roof:height",
    "roof:levels",
    "roof:colour",
    "roof:material",
    "roof:orientation",
    "roof:direction",
    "start_date",
)

# Missing / expansion Manhattan bounding boxes (south, west, north, east)
# Existing caches already cover FiDi (40.701..40.718, -74.018..-73.998),
# Mid-S (40.742..40.755, -74.006..-73.968), Mid-N (40.755..40.768, -73.998..-73.964).
EXPANSION_PART_ZONES = [
    ("battery_east_fidi",       40.698, -74.022, 40.718, -73.976),
    ("soho_tribeca_civic_les",  40.718, -74.015, 40.728, -73.972),
    ("village_noho_ev",         40.728, -74.013, 40.737, -73.970),
    ("chelsea_flatiron_gram",   40.737, -74.013, 40.743, -73.968),
    ("midtown_west_fringe",     40.742, -74.013, 40.768, -73.997),
    ("midtown_east_fringe",     40.742, -73.969, 40.768, -73.954),
    ("uws_lincoln_amnh",        40.768, -73.997, 40.786, -73.966),
    ("ues_museum_mile",         40.768, -73.966, 40.786, -73.940),
    ("uws_north_86_110",        40.786, -73.987, 40.804, -73.956),
    ("ues_north_carnegie_eh",   40.786, -73.956, 40.804, -73.930),
    ("morningside_columbia_h",  40.804, -73.975, 40.824, -73.928),
    ("harlem_hamilton_heights", 40.824, -73.964, 40.846, -73.925),
    ("wash_heights_inwood",     40.846, -73.954, 40.882, -73.908),
]

# Full-island building-level roof:shape (non-flat) + material + colour metadata bands (tiny center+tags!)
ENRICH_BANDS = [
    ("bldg_meta_lower",   40.698, -74.022, 40.743, -73.968),
    ("bldg_meta_midtown", 40.743, -74.013, 40.772, -73.942),
    ("bldg_meta_uptown",  40.772, -73.995, 40.882, -73.908),
]

_ep_idx = 0


def query_overpass(query, label, timeout=45, max_attempts=5):
    global _ep_idx
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err = None
    # Alternate politely between the top 2 fast healthy endpoints first, then fall back to remaining mirrors
    start_fast = _ep_idx % 2
    order = [start_fast, 1 - start_fast] + list(range(2, len(OVERPASS_ENDPOINTS)))
    for attempt in range(min(max_attempts, len(order))):
        ep = OVERPASS_ENDPOINTS[order[attempt]]
        req_timeout = timeout if attempt < 2 else 22
        try:
            req = urllib.request.Request(ep, data=data, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip" or raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                obj = json.loads(raw.decode("utf-8"))
                if "elements" not in obj:
                    raise RuntimeError(f"Unexpected payload keys: {list(obj.keys())}")
                _ep_idx = (_ep_idx + 1) % 2
                return obj, ep
        except Exception as e:
            last_err = e
            wait = min(6.0, 1.5 * (attempt + 1))
            print(f"  [{label}] attempt {attempt+1}/{max_attempts} via {ep.split('/')[2]} failed: {e} (sleep {wait:.1f}s)", flush=True)
            time.sleep(wait)
    print(f"  [WARN] [{label}] skipped after {max_attempts} attempts: {last_err}", flush=True)
    return None, None


def clean_tags(tags, keep_keys):
    out = {}
    for k in keep_keys:
        v = tags.get(k)
        if v is not None and v != "":
            out[k] = v
    return out


def extract_part_from_overpass_element(el):
    if el.get("type") != "way":
        return None
    tags = el.get("tags") or {}
    # Must have at least height, building:levels, or roof:shape to be useful 3D geometry
    if not (tags.get("height") or tags.get("building:levels") or tags.get("roof:shape")):
        return None
    geom = el.get("geometry") or []
    coords = [[round(pt["lon"], 7), round(pt["lat"], 7)] for pt in geom if "lon" in pt and "lat" in pt]
    if len(coords) < 4:
        return None
    ctags = clean_tags(tags, PART_KEEP_TAGS)
    return {
        "id": el["id"],
        "tags": ctags,
        "coords": coords,
    }


def merge_part(parts_by_id, part):
    pid = part["id"]
    prev = parts_by_id.get(pid)
    if prev is None:
        parts_by_id[pid] = part
        return True
    # Merge any richer tags without losing existing tags
    merged_tags = dict(prev["tags"])
    for k, v in part["tags"].items():
        if k not in merged_tags or not merged_tags[k]:
            merged_tags[k] = v
    prev["tags"] = merged_tags
    if len(part["coords"]) > len(prev["coords"]):
        prev["coords"] = part["coords"]
    return False


def load_existing_caches():
    parts_by_id = {}
    named_by_id = {}

    # 1. Load full raw cached building:part files (preserving roof:height, roof:material, levels, etc.!)
    for fname in ("osm_v2_parts_fidi.json", "osm_v2_parts_mid_s.json", "osm_v2_parts_mid_n.json"):
        p = os.path.join(RAW_DIR, fname)
        if not os.path.exists(p):
            print(f"[Cache MISS] {fname}", flush=True)
            continue
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
        added = 0
        for el in data.get("elements", []):
            rec = extract_part_from_overpass_element(el)
            if rec and merge_part(parts_by_id, rec):
                added += 1
        print(f"[Cache LOAD] {fname}: +{added} parts (running total {len(parts_by_id)})", flush=True)

    # 2. Also union any parts from osm_enrichment.json just in case
    enr_path = os.path.join(RAW_DIR, "osm_enrichment.json")
    if os.path.exists(enr_path):
        with open(enr_path, "r", encoding="utf-8") as f:
            enr = json.load(f)
        added = 0
        for bp in enr.get("building_parts", []):
            if not bp.get("coords") or len(bp["coords"]) < 4:
                continue
            rec = {
                "id": bp["id"],
                "tags": clean_tags(bp.get("tags") or {}, PART_KEEP_TAGS),
                "coords": [[round(c[0], 7), round(c[1], 7)] for c in bp["coords"]],
            }
            if merge_part(parts_by_id, rec):
                added += 1
        if added:
            print(f"[Cache LOAD] osm_enrichment.json extra parts: +{added}", flush=True)

    # 3. Load full raw cached osm_v2_named_all.json (keeping roof:shape, roof:height, materials, etc.!)
    named_path = os.path.join(RAW_DIR, "osm_v2_named_all.json")
    if os.path.exists(named_path):
        with open(named_path, "r", encoding="utf-8") as f:
            ndata = json.load(f)
        for el in ndata.get("elements", []):
            c = el.get("center")
            tags = el.get("tags") or {}
            if not c or "name" not in tags:
                continue
            named_by_id[el["id"]] = {
                "id": el["id"],
                "center": [round(c["lon"], 7), round(c["lat"], 7)],
                "tags": clean_tags(tags, NAMED_KEEP_TAGS),
            }
        print(f"[Cache LOAD] osm_v2_named_all.json: {len(named_by_id)} named buildings", flush=True)

    return parts_by_id, named_by_id


def fetch_missing_zones(parts_by_id):
    zones_ok = []
    zones_failed = []
    for label, s, w, n, e in EXPANSION_PART_ZONES:
        # Query all building:part ways with height, levels, or roof:shape
        q = (
            f"[out:json][timeout:35];\n"
            f"(\n"
            f'  way["building:part"]["height"]({s},{w},{n},{e});\n'
            f'  way["building:part"]["roof:shape"]({s},{w},{n},{e});\n'
            f'  way["building:part"]["building:levels"]({s},{w},{n},{e});\n'
            f");\n"
            f"out tags geom;"
        )
        t0 = time.time()
        res, ep = query_overpass(q, label, timeout=45, max_attempts=4)
        if res is None:
            zones_failed.append(label)
            continue
        els = res.get("elements", [])
        added = 0
        updated = 0
        for el in els:
            rec = extract_part_from_overpass_element(el)
            if not rec:
                continue
            if merge_part(parts_by_id, rec):
                added += 1
            else:
                updated += 1
        zones_ok.append({"zone": label, "raw_elements": len(els), "new_parts": added, "merged_existing": updated})
        print(f"  [OK {label}] {len(els)} els -> +{added} new ({updated} merged) in {time.time()-t0:.1f}s via {ep.split('/')[2]} (total={len(parts_by_id)})", flush=True)
        time.sleep(1.2)
    return zones_ok, zones_failed


def fetch_building_roof_and_material_enrichment():
    enrich_by_id = {}
    bands_ok = []
    bands_failed = []
    for label, s, w, n, e in ENRICH_BANDS:
        q = (
            f"[out:json][timeout:35];\n"
            f"(\n"
            f'  way["building"]["roof:shape"]["roof:shape"!="flat"]({s},{w},{n},{e});\n'
            f'  way["building"]["building:material"]({s},{w},{n},{e});\n'
            f'  way["building"]["building:colour"]({s},{w},{n},{e});\n'
            f'  way["building"]["roof:height"]({s},{w},{n},{e});\n'
            f");\n"
            f"out center tags;"
        )
        t0 = time.time()
        res, ep = query_overpass(q, label, timeout=45, max_attempts=4)
        if res is None:
            bands_failed.append(label)
            continue
        els = res.get("elements", [])
        added = 0
        for el in els:
            c = el.get("center")
            tags = el.get("tags") or {}
            if not c:
                continue
            eid = el["id"]
            if eid not in enrich_by_id:
                enrich_by_id[eid] = {
                    "id": eid,
                    "center": [round(c["lon"], 7), round(c["lat"], 7)],
                    "tags": clean_tags(tags, ENRICH_KEEP_TAGS),
                }
                added += 1
        bands_ok.append({"band": label, "raw_elements": len(els), "new_buildings": added})
        print(f"  [OK {label}] {len(els)} els -> +{added} enriched buildings in {time.time()-t0:.1f}s via {ep.split('/')[2]}", flush=True)
        time.sleep(1.2)
    return enrich_by_id, bands_ok, bands_failed


def compute_stats(parts_list, named_list, enrich_list, zones_ok, zones_failed, bands_ok, bands_failed):
    roof_shapes = Counter()
    materials = Counter()
    parts_with_roof_shape = 0
    parts_with_nonflat_roof = 0
    parts_with_roof_height = 0
    parts_with_colour = 0
    parts_with_material = 0
    parts_with_min_height = 0

    for p in parts_list:
        t = p["tags"]
        rs = (t.get("roof:shape") or "").strip().lower()
        if rs:
            parts_with_roof_shape += 1
            roof_shapes[rs] += 1
            if rs != "flat":
                parts_with_nonflat_roof += 1
        if t.get("roof:height"):
            parts_with_roof_height += 1
        if t.get("building:colour") or t.get("building:facade:colour"):
            parts_with_colour += 1
        mat = (t.get("building:material") or t.get("building:facade:material") or t.get("building:cladding") or "").strip().lower()
        if mat:
            parts_with_material += 1
            materials[mat] += 1
        if t.get("min_height") or t.get("building:min_level"):
            parts_with_min_height += 1

    bldg_roof_shapes = Counter()
    bldg_materials = Counter()
    bldg_with_colour = 0
    bldg_with_material = 0
    bldg_with_nonflat_roof = 0
    bldg_with_bin = 0
    for b in enrich_list:
        t = b["tags"]
        rs = (t.get("roof:shape") or "").strip().lower()
        if rs and rs != "flat":
            bldg_with_nonflat_roof += 1
            bldg_roof_shapes[rs] += 1
        if t.get("building:colour") or t.get("building:facade:colour"):
            bldg_with_colour += 1
        mat = (t.get("building:material") or t.get("building:cladding") or "").strip().lower()
        if mat:
            bldg_with_material += 1
            bldg_materials[mat] += 1
        if t.get("nycdoitt:bin"):
            bldg_with_bin += 1

    return {
        "total_parts": len(parts_list),
        "parts_with_roof_shape": parts_with_roof_shape,
        "parts_with_nonflat_roof": parts_with_nonflat_roof,
        "parts_with_roof_height": parts_with_roof_height,
        "parts_with_colour": parts_with_colour,
        "parts_with_material": parts_with_material,
        "parts_with_min_height": parts_with_min_height,
        "top_part_roof_shapes": dict(roof_shapes.most_common(15)),
        "top_part_materials": dict(materials.most_common(15)),
        "named_buildings_count": len(named_list),
        "building_enrichment_count": len(enrich_list),
        "building_enrichment_with_bin": bldg_with_bin,
        "building_enrichment_with_nonflat_roof": bldg_with_nonflat_roof,
        "building_enrichment_with_colour": bldg_with_colour,
        "building_enrichment_with_material": bldg_with_material,
        "top_building_roof_shapes": dict(bldg_roof_shapes.most_common(15)),
        "top_building_materials": dict(bldg_materials.most_common(15)),
        "zones_fetched": len(zones_ok),
        "zones_failed": zones_failed,
        "enrich_bands_fetched": len(bands_ok),
        "enrich_bands_failed": bands_failed,
    }


def main():
    t0 = time.time()
    print("=== NYC 1:1 Deep Full-Island OSM 3D Harvester ===", flush=True)
    parts_by_id, named_by_id = load_existing_caches()
    baseline_parts = len(parts_by_id)

    print(f"\n[Step 2] Fetching {len(EXPANSION_PART_ZONES)} Manhattan expansion zones for 3D building:parts...", flush=True)
    zones_ok, zones_failed = fetch_missing_zones(parts_by_id)

    print(f"\n[Step 3] Fetching {len(ENRICH_BANDS)} Manhattan full-island roof:shape/material/colour building bands...", flush=True)
    enrich_by_id, bands_ok, bands_failed = fetch_building_roof_and_material_enrichment()

    # Deterministic ordering by OSM way id
    parts_list = [parts_by_id[k] for k in sorted(parts_by_id.keys())]
    named_list = [named_by_id[k] for k in sorted(named_by_id.keys())]
    enrich_list = [enrich_by_id[k] for k in sorted(enrich_by_id.keys())]

    stats = compute_stats(parts_list, named_list, enrich_list, zones_ok, zones_failed, bands_ok, bands_failed)
    stats["baseline_cached_parts"] = baseline_parts
    stats["net_new_parts_added"] = len(parts_list) - baseline_parts

    payload = {
        "meta": {
            "generator": "scripts/fetch_osm_manhattan_deep.py",
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "stats": stats,
        },
        "building_parts": parts_list,
        "named_buildings": named_list,
        "building_enrichment": enrich_list,
    }

    tmp_path = OUT_PATH + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    os.replace(tmp_path, OUT_PATH)

    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"\n=== Saved {OUT_PATH} ({size_mb:.2f} MB) in {time.time() - t0:.1f}s ===", flush=True)
    print(json.dumps(stats, indent=2), flush=True)


if __name__ == "__main__":
    main()
