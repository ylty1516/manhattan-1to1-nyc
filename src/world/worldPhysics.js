import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Unified GTA-6/7 Manhattan World Physics, Destruction & VFX Engine (`src/world/worldPhysics.js`)
 *
 * Strict WebGL2 / 60.0 FPS Budgets:
 *   - Spatial Hash: 16,384-bucket flat Int32Array linked-list (25m cells, ~44,800+ colliders, ~0.03ms query, 0 GC)
 *   - Multi-Level Isolation: |obj.y - car.y| < 2.8m (and [yMin, yMax] for viaduct piers -> viaduct decks isolated from street!)
 *   - Total Draw Calls: STRICTLY <= +5 DCs (0 active DCs when idle!):
 *       DC #1: THREE.BatchedMesh — Dynamic Knocked Street Props Rigid-Body Pool (max 48 live bodies, 13 NYC geometries)
 *       DC #2: THREE.BatchedMesh — Dynamic Sliding Curbside Parked Cars Pool (max 8 live sliding/spinning cars)
 *       DC #3: THREE.InstancedMesh — Pressurized 10.5m Fire-Hydrant GPU Water Geysers (max 8 active, 0.002ms CPU)
 *       DC #4: THREE.InstancedMesh — Electric Pole Arcs & Metal Impact Sparks (192 velocity-stretched additive streaks)
 *       DC #5: THREE.InstancedMesh — Shattered Bus-Shelter Glass, Tree Leaves & Cafe/Trash Debris (128 tumbling shards)
 *   - Per-Frame GC Allocations: STRICT 0 (all matrices, vectors, colors, and event slots pre-allocated!)
 */

const CELL_SIZE = 25.0;
const INV_CELL = 1.0 / CELL_SIZE;
const HASH_BUCKETS = 16384;
const HASH_MASK = HASH_BUCKETS - 1;
const VERT_ISOLATION_M = 2.8;
const GRAVITY = 19.6;

// Collider bitflags (Uint8Array)
const FLAG_OBB = 1 << 0;
const FLAG_TIER1_BREAKABLE = 1 << 1;
const FLAG_TIER2_SOLID = 1 << 2;
const FLAG_TIER3_PARKED = 1 << 3;
const FLAG_SHATTER_GLASS = 1 << 4;
const FLAG_GROUND_BUMP = 1 << 5;
const FLAG_BROKEN = 1 << 6;
const FLAG_GLASS_BROKEN = 1 << 7;

// Semantic collider kind IDs (Uint8Array)
const CK_LAMP = 0;
const CK_SIGNAL = 1;
const CK_AVENUE_TREE = 2;
const CK_SUBWAY = 3;
const CK_HYDRANT = 4;
const CK_BUS_SHELTER = 5;
const CK_MAILBOX = 6;
const CK_LINKNYC = 7;
const CK_PARKNYC = 8;
const CK_CITIBIKE = 9;
const CK_STEAMVENT = 10;
const CK_CAFE = 11;
const CK_SOLID_ENTRANCE = 12;
const CK_CELLAR = 13;
const CK_PARKED_CAR = 14;
const CK_PARK_TREE = 15;
const CK_PIER = 16;

// Dynamic BatchedMesh prop geometry IDs (13 authentic NYC breakable geometries)
const GEO_HYDRANT = 0;
const GEO_LAMP = 1;
const GEO_SIGNAL = 2;
const GEO_TRASH = 3;
const GEO_MAILBOX = 4;
const GEO_PLANTER = 5;
const GEO_LINKNYC = 6;
const GEO_PARKNYC = 7;
const GEO_CAFE_TABLE = 8;
const GEO_CAFE_CHAIR = 9;
const GEO_CAFE_UMBRELLA = 10;
const GEO_CITIBIKE = 11;
const GEO_STEAM_CHIMNEY = 12;

// ============================================================================
// 1. PURE-CODE PROCEDURAL GEOMETRY HELPERS (NON-INDEXED VERTEX-COLORED PBR)
// ============================================================================

function colorGeo(geo, hex, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.getAttribute("uv")) g.deleteAttribute("uv");
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const pos = g.getAttribute("position");
  const count = pos.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  const invSpan = Math.abs(y1 - y0) > 1e-4 ? 1.0 / (y1 - y0) : 0.0;
  for (let i = 0; i < count; i++) {
    let s = 1.0;
    if (yShadeMin !== yShadeMax && invSpan > 0) {
      const t = THREE.MathUtils.clamp((pos.getY(i) - y0) * invSpan, 0, 1);
      s = yShadeMin + (yShadeMax - yShadeMin) * t;
    }
    colors[i * 3] = Math.min(1, col.r * s);
    colors[i * 3 + 1] = Math.min(1, col.g * s);
    colors[i * 3 + 2] = Math.min(1, col.b * s);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function colorCarPart(geo, hex, paintMask, yShadeMin = 1.0, yShadeMax = 1.0, y0 = 0, y1 = 1) {
  const g = colorGeo(geo, hex, yShadeMin, yShadeMax, y0, y1);
  const count = g.getAttribute("position").count;
  const mask = new Float32Array(count);
  mask.fill(paintMask);
  g.setAttribute("aPaintMask", new THREE.BufferAttribute(mask, 1));
  return g;
}

function mergeAndDispose(parts) {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function makeSegment(ax, ay, az, bx, by, bz, rBot, rTop, segs = 4) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(dx / len, dy / len, dz / len)
  );
  geo.applyQuaternion(q);
  geo.translate(0.5 * (ax + bx), 0.5 * (ay + by), 0.5 * (az + bz));
  return geo;
}

/** Builds all 13 breakable NYC street-prop geometries centered around their center-of-mass for crisp tumbling! */
function buildBreakablePropGeometries() {
  const geos = new Array(13);

  // 0: NYC Classic Cast-Iron Fire Hydrant (COM ~ y=0.42m)
  {
    const parts = [];
    const barrel = new THREE.CylinderGeometry(0.128, 0.156, 0.62, 6);
    barrel.translate(0, -0.07, 0);
    parts.push(colorGeo(barrel, 0x242b33, 0.85, 1.08, -0.38, 0.24));
    const bonnet = new THREE.SphereGeometry(0.148, 6, 3, 0, Math.PI * 2, 0, Math.PI * 0.55);
    bonnet.scale(1, 1.15, 1);
    bonnet.translate(0, 0.24, 0);
    parts.push(colorGeo(bonnet, 0xd6dee6));
    const side = new THREE.CylinderGeometry(0.048, 0.048, 0.41, 5);
    side.rotateZ(Math.PI * 0.5);
    side.translate(0, 0.07, 0);
    parts.push(colorGeo(side, 0xd6dee6));
    const front = new THREE.CylinderGeometry(0.068, 0.072, 0.14, 5);
    front.rotateX(Math.PI * 0.5);
    front.translate(0, 0.01, 0.16);
    parts.push(colorGeo(front, 0xd6dee6));
    geos[GEO_HYDRANT] = mergeAndDispose(parts);
  }

  // 1: Breakaway NYC Cobra-Head Streetlamp (COM ~ y=4.0m)
  {
    const parts = [];
    const base = new THREE.CylinderGeometry(0.15, 0.22, 1.2, 4);
    base.translate(0, -3.4, 0);
    parts.push(colorGeo(base, 0x2b3036));
    const shaft = new THREE.CylinderGeometry(0.075, 0.135, 7.1, 4);
    shaft.translate(0, 0.75, 0);
    parts.push(colorGeo(shaft, 0x333940));
    parts.push(colorGeo(makeSegment(0, 3.75, 0.04, 0, 4.52, 1.12, 0.064, 0.054, 4), 0x3c434c));
    parts.push(colorGeo(makeSegment(0, 4.52, 1.12, 0, 4.56, 2.34, 0.054, 0.046, 4), 0x3c434c));
    const hood = new THREE.BoxGeometry(0.44, 0.16, 0.78);
    hood.translate(0, 4.56, 2.50);
    parts.push(colorGeo(hood, 0xa2abb6));
    geos[GEO_LAMP] = mergeAndDispose(parts);
  }

  // 2: Breakaway NYC Traffic Signal Mast Pole + Yellow 3-Lens Head + Green Blade (COM ~ y=3.3m)
  {
    const parts = [];
    const shaft = new THREE.CylinderGeometry(0.10, 0.16, 6.4, 5);
    shaft.translate(0, -0.1, 0);
    parts.push(colorGeo(shaft, 0x2e353d));
    parts.push(colorGeo(makeSegment(0, 2.9, 0.02, 0, 3.06, 3.9, 0.095, 0.06, 4), 0x353d46));
    const blade = new THREE.BoxGeometry(0.06, 0.30, 1.40);
    blade.translate(0, 3.06, 2.5);
    parts.push(colorGeo(blade, 0x0d5c34));
    const sig1 = new THREE.BoxGeometry(0.36, 1.06, 0.36);
    sig1.translate(0, 2.26, 3.35);
    parts.push(colorGeo(sig1, 0xf4ba16));
    const sig2 = new THREE.BoxGeometry(0.34, 1.00, 0.34);
    sig2.translate(0, 2.18, 1.75);
    parts.push(colorGeo(sig2, 0xf4ba16));
    const pedBox = new THREE.BoxGeometry(0.40, 0.44, 0.28);
    pedBox.translate(0, -0.48, 0.28);
    parts.push(colorGeo(pedBox, 0x1b2026));
    geos[GEO_SIGNAL] = mergeAndDispose(parts);
  }

  // 3: NYC Cylindrical Wire Litter Basket / Trash Can (COM ~ y=0.40m)
  {
    const parts = [];
    const body = new THREE.CylinderGeometry(0.23, 0.18, 0.80, 6);
    parts.push(colorGeo(body, 0x1e4c36, 0.78, 1.08, -0.40, 0.40));
    const rim = new THREE.CylinderGeometry(0.245, 0.245, 0.07, 6);
    rim.translate(0, 0.37, 0);
    parts.push(colorGeo(rim, 0xb6c0cc));
    const band = new THREE.CylinderGeometry(0.215, 0.215, 0.04, 6);
    parts.push(colorGeo(band, 0xb6c0cc));
    geos[GEO_TRASH] = mergeAndDispose(parts);
  }

  // 4: Classic USPS Navy-Blue Mailbox (COM ~ y=0.60m)
  {
    const parts = [];
    const body = new THREE.BoxGeometry(0.54, 1.00, 0.54);
    body.translate(0, -0.10, 0);
    parts.push(colorGeo(body, 0x183c73, 0.80, 1.06, -0.60, 0.40));
    const vault = new THREE.CylinderGeometry(0.27, 0.27, 0.54, 5, 1, false, 0, Math.PI);
    vault.rotateZ(Math.PI * 0.5);
    vault.translate(0, 0.40, 0);
    parts.push(colorGeo(vault, 0x183c73));
    const emblem = new THREE.BoxGeometry(0.32, 0.14, 0.56);
    emblem.translate(0, 0.16, 0);
    parts.push(colorGeo(emblem, 0xecf1f7));
    geos[GEO_MAILBOX] = mergeAndDispose(parts);
  }

  // 5: Granite Sidewalk Planter Box w/ Shrub (COM ~ y=0.48m)
  {
    const parts = [];
    const box = new THREE.BoxGeometry(1.14, 0.64, 0.74);
    box.translate(0, -0.16, 0);
    parts.push(colorGeo(box, 0xc8c3b9, 0.88, 1.04, -0.48, 0.16));
    const coping = new THREE.BoxGeometry(1.24, 0.10, 0.82);
    coping.translate(0, 0.18, 0);
    parts.push(colorGeo(coping, 0xddd8ce));
    const shrub = new THREE.IcosahedronGeometry(0.34, 0);
    shrub.scale(1.35, 0.92, 1.05);
    shrub.translate(0, 0.46, 0);
    parts.push(colorGeo(shrub, 0x457c3b));
    geos[GEO_PLANTER] = mergeAndDispose(parts);
  }

  // 6: Slim Brushed-Aluminum LinkNYC Wi-Fi Kiosk (COM ~ y=1.42m)
  {
    const parts = [];
    const body = new THREE.BoxGeometry(0.90, 2.74, 0.24);
    parts.push(colorGeo(body, 0xcfd6df, 0.88, 1.08, -1.37, 1.37));
    const bezel = new THREE.BoxGeometry(0.76, 1.62, 0.26);
    bezel.translate(0, 0.25, 0);
    parts.push(colorGeo(bezel, 0x1d222a));
    const screen = new THREE.BoxGeometry(0.68, 1.46, 0.27);
    screen.translate(0, 0.25, 0);
    parts.push(colorGeo(screen, 0x3b4d63));
    geos[GEO_LINKNYC] = mergeAndDispose(parts);
  }

  // 7: ParkNYC Solar Muni-Meter Pay Station (COM ~ y=0.80m)
  {
    const parts = [];
    const body = new THREE.BoxGeometry(0.36, 1.54, 0.28);
    parts.push(colorGeo(body, 0x2b313a));
    const crown = new THREE.BoxGeometry(0.38, 0.26, 0.30);
    crown.translate(0, 0.65, 0);
    parts.push(colorGeo(crown, 0x008b74));
    const solar = new THREE.BoxGeometry(0.38, 0.06, 0.32);
    solar.rotateX(0.24);
    solar.translate(0, 0.82, -0.01);
    parts.push(colorGeo(solar, 0x1a2c48));
    const face = new THREE.BoxGeometry(0.26, 0.56, 0.04);
    face.translate(0, 0.18, 0.14);
    parts.push(colorGeo(face, 0xbac3ce));
    geos[GEO_PARKNYC] = mergeAndDispose(parts);
  }

  // 8: Sidewalk Cafe Bistro Table (COM ~ y=0.45m)
  {
    const parts = [];
    const top = new THREE.CylinderGeometry(0.45, 0.45, 0.045, 6);
    top.translate(0, 0.29, 0);
    parts.push(colorGeo(top, 0xe8e2d6));
    const ped = new THREE.CylinderGeometry(0.032, 0.038, 0.72, 4);
    ped.translate(0, -0.08, 0);
    parts.push(colorGeo(ped, 0x262b32));
    const base = new THREE.CylinderGeometry(0.22, 0.26, 0.08, 6);
    base.translate(0, -0.41, 0);
    parts.push(colorGeo(base, 0x262b32));
    geos[GEO_CAFE_TABLE] = mergeAndDispose(parts);
  }

  // 9: Sidewalk Cafe Bistro Chair (COM ~ y=0.40m)
  {
    const parts = [];
    const seat = new THREE.BoxGeometry(0.38, 0.045, 0.38);
    seat.translate(0, 0.05, 0);
    parts.push(colorGeo(seat, 0x7a5438));
    const back = new THREE.BoxGeometry(0.04, 0.36, 0.36);
    back.translate(0.17, 0.26, 0);
    parts.push(colorGeo(back, 0x262b32));
    const legA = new THREE.BoxGeometry(0.34, 0.44, 0.04);
    legA.translate(0, -0.18, 0.16);
    parts.push(colorGeo(legA, 0x262b32));
    const legB = new THREE.BoxGeometry(0.34, 0.44, 0.04);
    legB.translate(0, -0.18, -0.16);
    parts.push(colorGeo(legB, 0x262b32));
    geos[GEO_CAFE_CHAIR] = mergeAndDispose(parts);
  }

  // 10: Sidewalk Cafe Umbrella (COM ~ y=1.35m, white canopy takes batchColor!)
  {
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.022, 0.024, 1.72, 4);
    pole.translate(0, -0.22, 0);
    parts.push(colorGeo(pole, 0x483a2e));
    const canopy = new THREE.ConeGeometry(1.05, 0.38, 6, 1, true);
    canopy.translate(0, 0.68, 0);
    parts.push(colorGeo(canopy, 0xffffff, 0.85, 1.06, 0.49, 0.87));
    geos[GEO_CAFE_UMBRELLA] = mergeAndDispose(parts);
  }

  // 11: Royal-Blue NYC Citi Bike (COM ~ y=0.46m)
  {
    const parts = [];
    for (const wz of [-0.44, 0.44]) {
      const wheel = new THREE.CylinderGeometry(0.29, 0.29, 0.07, 6);
      wheel.rotateZ(Math.PI * 0.5);
      wheel.translate(0, -0.16, wz);
      parts.push(colorGeo(wheel, 0x1e222a));
    }
    const frame = new THREE.BoxGeometry(0.10, 0.44, 0.92);
    frame.translate(0, 0.08, 0.02);
    parts.push(colorGeo(frame, 0x0058c4));
    const basket = new THREE.BoxGeometry(0.36, 0.18, 0.26);
    basket.translate(0, 0.36, -0.42);
    parts.push(colorGeo(basket, 0xd4e4f7));
    const bar = new THREE.BoxGeometry(0.56, 0.05, 0.05);
    bar.translate(0, 0.48, -0.32);
    parts.push(colorGeo(bar, 0x0c74e8));
    geos[GEO_CITIBIKE] = mergeAndDispose(parts);
  }

  // 12: Con Ed Striped Orange/White Steam Chimney (COM ~ y=1.48m)
  {
    const parts = [];
    const bands = [
      { y: -1.12, hex: 0xf05a1a },
      { y: -0.56, hex: 0xf4f6f8 },
      { y: 0.0, hex: 0xf05a1a },
      { y: 0.56, hex: 0xf4f6f8 },
      { y: 1.12, hex: 0xf05a1a },
    ];
    for (let i = 0; i < bands.length; i++) {
      const seg = new THREE.CylinderGeometry(0.185, 0.21, 0.56, 6);
      seg.translate(0, bands[i].y, 0);
      parts.push(colorGeo(seg, bands[i].hex));
    }
    geos[GEO_STEAM_CHIMNEY] = mergeAndDispose(parts);
  }

  return geos;
}

/**
 * Builds Sedan & Compact-SUV geometries for the Sliding Parked Car BatchedMesh (DC #2)
 * with `aPaintMask`: 1.0 = body paint (takes exact parked paint color), 0.0 = glass/tires/rims, 2.0 = hazard alarm lamps!
 */
function buildSlidingParkedCarGeometries() {
  function buildCar(isSuv) {
    const parts = [];
    if (!isSuv) {
      const lower = new THREE.BoxGeometry(1.82, 0.58, 4.34);
      lower.translate(0, 0.62, 0);
      parts.push(colorCarPart(lower, 0xffffff, 1.0, 0.86, 1.06, 0.33, 0.91));
      const hood = new THREE.BoxGeometry(1.72, 0.15, 1.26);
      hood.translate(0, 0.98, 1.38);
      parts.push(colorCarPart(hood, 0xffffff, 1.0));
      const trunk = new THREE.BoxGeometry(1.72, 0.14, 0.88);
      trunk.translate(0, 0.98, -1.58);
      parts.push(colorCarPart(trunk, 0xffffff, 1.0));
      const roof = new THREE.BoxGeometry(1.48, 0.08, 2.04);
      roof.translate(0, 1.46, -0.10);
      parts.push(colorCarPart(roof, 0xffffff, 1.0));

      const glass = new THREE.CylinderGeometry(0.98, 1.18, 0.48, 4);
      glass.rotateY(Math.PI * 0.25);
      glass.scale(1.02, 1.0, 1.42);
      glass.translate(0, 1.18, -0.10);
      parts.push(colorCarPart(glass, 0x162436, 0.0, 0.85, 1.16, 0.94, 1.42));

      const fBump = new THREE.BoxGeometry(1.86, 0.20, 0.14);
      fBump.translate(0, 0.38, 2.16);
      parts.push(colorCarPart(fBump, 0x1e2228, 0.0));
      const rBump = new THREE.BoxGeometry(1.86, 0.20, 0.14);
      rBump.translate(0, 0.38, -2.16);
      parts.push(colorCarPart(rBump, 0x1e2228, 0.0));

      for (const sx of [-0.66, 0.66]) {
        const hl = new THREE.BoxGeometry(0.32, 0.14, 0.06);
        hl.translate(sx, 0.74, 2.17);
        parts.push(colorCarPart(hl, 0xffd27a, 2.0));
        const tl = new THREE.BoxGeometry(0.34, 0.13, 0.06);
        tl.translate(sx, 0.76, -2.17);
        parts.push(colorCarPart(tl, 0xff3020, 2.0));
      }
      for (const wx of [-0.84, 0.84]) {
        for (const wz of [-1.30, 1.30]) {
          const tire = new THREE.CylinderGeometry(0.30, 0.30, 0.22, 6);
          tire.rotateZ(Math.PI * 0.5);
          tire.translate(wx, 0.30, wz);
          parts.push(colorCarPart(tire, 0x181b20, 0.0));
          const rim = new THREE.CylinderGeometry(0.165, 0.165, 0.24, 6);
          rim.rotateZ(Math.PI * 0.5);
          rim.translate(wx, 0.30, wz);
          parts.push(colorCarPart(rim, 0xb8c2ce, 0.0));
        }
      }
    } else {
      const lower = new THREE.BoxGeometry(1.86, 0.70, 4.48);
      lower.translate(0, 0.72, 0);
      parts.push(colorCarPart(lower, 0xffffff, 1.0, 0.86, 1.06, 0.37, 1.07));
      const hood = new THREE.BoxGeometry(1.78, 0.18, 1.24);
      hood.translate(0, 1.14, 1.50);
      parts.push(colorCarPart(hood, 0xffffff, 1.0));
      const roof = new THREE.BoxGeometry(1.68, 0.09, 2.76);
      roof.translate(0, 1.70, -0.54);
      parts.push(colorCarPart(roof, 0xffffff, 1.0));
      const rear = new THREE.BoxGeometry(1.76, 0.54, 0.22);
      rear.translate(0, 1.40, -2.12);
      parts.push(colorCarPart(rear, 0xffffff, 1.0));

      const glass = new THREE.BoxGeometry(1.70, 0.52, 2.54);
      glass.translate(0, 1.40, -0.48);
      parts.push(colorCarPart(glass, 0x131f2e, 0.0, 0.86, 1.16, 1.14, 1.66));
      const wind = new THREE.BoxGeometry(1.66, 0.56, 0.14);
      wind.rotateX(-0.34);
      wind.translate(0, 1.38, 0.84);
      parts.push(colorCarPart(wind, 0x18293d, 0.0));

      const fBump = new THREE.BoxGeometry(1.90, 0.24, 0.16);
      fBump.translate(0, 0.42, 2.24);
      parts.push(colorCarPart(fBump, 0x1c2026, 0.0));
      const rBump = new THREE.BoxGeometry(1.90, 0.24, 0.16);
      rBump.translate(0, 0.42, -2.24);
      parts.push(colorCarPart(rBump, 0x1c2026, 0.0));

      for (const sx of [-0.68, 0.68]) {
        const hl = new THREE.BoxGeometry(0.30, 0.16, 0.06);
        hl.translate(sx, 0.88, 2.25);
        parts.push(colorCarPart(hl, 0xffd27a, 2.0));
        const tl = new THREE.BoxGeometry(0.28, 0.22, 0.06);
        tl.translate(sx, 0.94, -2.25);
        parts.push(colorCarPart(tl, 0xff3020, 2.0));
      }
      for (const wx of [-0.88, 0.88]) {
        for (const wz of [-1.38, 1.38]) {
          const tire = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 6);
          tire.rotateZ(Math.PI * 0.5);
          tire.translate(wx, 0.35, wz);
          parts.push(colorCarPart(tire, 0x171a20, 0.0));
          const rim = new THREE.CylinderGeometry(0.20, 0.20, 0.26, 6);
          rim.rotateZ(Math.PI * 0.5);
          rim.translate(wx, 0.35, wz);
          parts.push(colorCarPart(rim, 0xbec8d4, 0.0));
        }
      }
    }
    return mergeAndDispose(parts);
  }

  return {
    sedanGeo: buildCar(false),
    suvGeo: buildCar(true),
  };
}

/**
 * Builds the 100% GPU-Animated 10.5m Pressurized Fire-Hydrant Water Geyser Geometry (DC #3):
 *   aPart = 0 -> 3 crossed pressurized vertical foaming water-column ribbons (0..10.5m)
 *   aPart = 1 -> 6 radial cascading parabolic spray sheets arching outward from peak to ground
 *   aPart = 2 -> Ground foaming splash ring & puddle (r = 0.35..3.5m at y = +0.08m)
 */
function createHydrantGeyserGeometry() {
  const posList = [];
  const uvList = [];
  const partList = [];

  function pushVert(x, y, z, u, v, part) {
    posList.push(x, y, z);
    uvList.push(u, v);
    partList.push(part);
  }

  // Part 0: 3 crossed vertical water column ribbons (60 deg apart, 8 vertical segments for surge curve)
  const COL_SEGS = 8;
  for (let p = 0; p < 3; p++) {
    const ang = (p * Math.PI) / 3.0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let s = 0; s < COL_SEGS; s++) {
      const v0 = s / COL_SEGS;
      const v1 = (s + 1) / COL_SEGS;
      const y0 = v0 * 10.5;
      const y1 = v1 * 10.5;
      const r0 = 0.16 + Math.pow(v0, 0.75) * 0.62;
      const r1 = 0.16 + Math.pow(v1, 0.75) * 0.62;
      pushVert(-r0 * ca, y0, -r0 * sa, 0, v0, 0);
      pushVert(r0 * ca, y0, r0 * sa, 1, v0, 0);
      pushVert(r1 * ca, y1, r1 * sa, 1, v1, 0);
      pushVert(-r0 * ca, y0, -r0 * sa, 0, v0, 0);
      pushVert(r1 * ca, y1, r1 * sa, 1, v1, 0);
      pushVert(-r1 * ca, y1, -r1 * sa, 0, v1, 0);
    }
  }

  // Part 1: 6 radial cascading parabolic spray curtains arching from (0, 10.4m) outward to r = 3.2m
  const ARC_SEGS = 6;
  for (let p = 0; p < 6; p++) {
    const ang = (p * Math.PI * 2.0) / 6.0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const tx = -sa, tz = ca;
    for (let s = 0; s < ARC_SEGS; s++) {
      const t0 = s / ARC_SEGS;
      const t1 = (s + 1) / ARC_SEGS;
      const r0 = 0.25 + t0 * 3.15;
      const r1 = 0.25 + t1 * 3.15;
      const y0 = Math.max(0.05, 10.4 * (1.0 - t0 * t0) + 1.15 * t0 * (1.0 - t0));
      const y1 = Math.max(0.05, 10.4 * (1.0 - t1 * t1) + 1.15 * t1 * (1.0 - t1));
      const w0 = 0.35 + t0 * 0.95;
      const w1 = 0.35 + t1 * 0.95;
      const cx0 = r0 * ca, cz0 = r0 * sa;
      const cx1 = r1 * ca, cz1 = r1 * sa;
      pushVert(cx0 - tx * w0, y0, cz0 - tz * w0, 0, t0, 1);
      pushVert(cx0 + tx * w0, y0, cz0 + tz * w0, 1, t0, 1);
      pushVert(cx1 + tx * w1, y1, cz1 + tz * w1, 1, t1, 1);
      pushVert(cx0 - tx * w0, y0, cz0 - tz * w0, 0, t0, 1);
      pushVert(cx1 + tx * w1, y1, cz1 + tz * w1, 1, t1, 1);
      pushVert(cx1 - tx * w1, y1, cz1 - tz * w1, 0, t1, 1);
    }
  }

  // Part 2: Foaming ground splash disc (y = 0.08m, r = 3.5m)
  const splashR = 3.5;
  pushVert(-splashR, 0.08, -splashR, 0, 0, 2);
  pushVert(splashR, 0.08, -splashR, 1, 0, 2);
  pushVert(splashR, 0.08, splashR, 1, 1, 2);
  pushVert(-splashR, 0.08, -splashR, 0, 0, 2);
  pushVert(splashR, 0.08, splashR, 1, 1, 2);
  pushVert(-splashR, 0.08, splashR, 0, 1, 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(posList, 3));
  geo.setAttribute("aGeyUv", new THREE.Float32BufferAttribute(uvList, 2));
  geo.setAttribute("aGeyPart", new THREE.Float32BufferAttribute(partList, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createHydrantGeyserMaterial(sharedUniforms) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => "nyc-hydrant-geyser-gpu-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        attribute vec2 aGeyUv;
        attribute float aGeyPart;
        attribute vec4 aGeyserInfo;
        varying vec2 vGeyUv;
        varying float vGeyPart;
        varying float vGeyLife;
        varying float vGeySeed;
        varying float vGeyIntensity;`
      )
      .replace(
        "#include <project_vertex>",
        `float gAge = max( uTime - aGeyserInfo.x, 0.0 );
        float gHeightScale = aGeyserInfo.y;
        float gInt = aGeyserInfo.z;
        float gSeed = aGeyserInfo.w;
        float gSurge = smoothstep( 0.0, 0.28, gAge );
        float gFade = 1.0 - smoothstep( 11.5, 14.0, gAge );
        float gPulse = 0.92 + 0.08 * sin( uTime * 11.5 + gSeed * 19.0 );
        vGeyUv = aGeyUv;
        vGeyPart = aGeyPart;
        vGeyLife = gSurge * gFade * gInt;
        vGeySeed = gSeed;
        vGeyIntensity = gInt;

        vec3 gPos = transformed;
        if ( aGeyPart < 0.5 ) {
          // Pressurized rising column + lively sway & foam expansion
          float yFrac = clamp( aGeyUv.y, 0.0, 1.0 );
          gPos.y *= gSurge * gHeightScale * gPulse;
          float sway = sin( uTime * 6.5 - yFrac * 7.0 + gSeed * 12.0 ) * ( 0.06 + yFrac * 0.24 );
          float swayZ = cos( uTime * 5.8 - yFrac * 6.2 + gSeed * 9.0 ) * ( 0.06 + yFrac * 0.24 );
          gPos.x += sway;
          gPos.z += swayZ;
        } else if ( aGeyPart < 1.5 ) {
          // Cascading parabolic fountain spray arcs
          float arcFrac = clamp( aGeyUv.y, 0.0, 1.0 );
          float spread = gSurge * ( 0.55 + 0.45 * gFade );
          gPos.x *= spread;
          gPos.z *= spread;
          gPos.y *= gSurge * gHeightScale * gPulse;
          gPos.x += sin( uTime * 5.2 - arcFrac * 6.0 + gSeed * 7.0 ) * 0.14 * arcFrac;
        } else {
          // Ground splash puddle & foam ring
          float ringGrow = smoothstep( 0.08, 0.65, gAge );
          gPos.xz *= ringGrow * ( 0.88 + 0.12 * sin( uTime * 8.0 + gSeed * 5.0 ) );
        }

        vec4 mvPosition = vec4( gPos, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        varying vec2 vGeyUv;
        varying float vGeyPart;
        varying float vGeyLife;
        varying float vGeySeed;
        varying float vGeyIntensity;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if ( vGeyLife <= 0.005 ) discard;
        float alpha = 0.0;
        vec3 col = vec3( 0.86, 0.96, 1.0 );

        if ( vGeyPart < 0.5 ) {
          // High-pressure roaring vertical water column
          float edgeX = abs( vGeyUv.x * 2.0 - 1.0 );
          float core = smoothstep( 1.0, 0.12, edgeX );
          float scroll = vGeyUv.y * 9.0 - uTime * 16.5 + vGeySeed * 10.0;
          float streak = 0.68 + 0.32 * sin( scroll + sin( vGeyUv.x * 12.56 ) * 1.4 );
          float foam = 0.65 + 0.35 * cos( vGeyUv.y * 18.0 - uTime * 24.0 );
          float topFade = 1.0 - smoothstep( 0.78, 1.0, vGeyUv.y );
          float botFade = smoothstep( 0.0, 0.04, vGeyUv.y );
          alpha = pow( max( core, 1e-4 ), 1.15 ) * streak * topFade * botFade * 0.88;
          col = mix( vec3( 0.66, 0.89, 0.98 ), vec3( 0.98, 0.995, 1.0 ), clamp( foam * core, 0.0, 1.0 ) );
        } else if ( vGeyPart < 1.5 ) {
          // Cascading parabolic spray sheets
          float edgeX = abs( vGeyUv.x * 2.0 - 1.0 );
          float archFade = smoothstep( 1.0, 0.18, edgeX ) * smoothstep( 0.0, 0.15, vGeyUv.y ) * ( 1.0 - smoothstep( 0.75, 1.0, vGeyUv.y ) );
          float drops = 0.55 + 0.45 * sin( vGeyUv.y * 16.0 - uTime * 14.0 + vGeyUv.x * 8.0 + vGeySeed * 15.0 );
          alpha = archFade * drops * 0.52;
          col = mix( vec3( 0.72, 0.91, 0.99 ), vec3( 0.96, 0.99, 1.0 ), drops );
        } else {
          // Expanding foaming ground splash ring
          vec2 d = vGeyUv * 2.0 - 1.0;
          float r = length( d );
          if ( r >= 1.0 ) discard;
          float ring = smoothstep( 1.0, 0.25, r );
          float ripple = 0.60 + 0.40 * sin( r * 18.0 - uTime * 14.0 + vGeySeed * 6.0 );
          alpha = ring * ripple * 0.48;
          col = mix( vec3( 0.68, 0.88, 0.98 ), vec3( 0.97, 0.995, 1.0 ), ripple );
        }

        alpha = clamp( alpha * vGeyLife, 0.0, 0.92 );
        if ( alpha < 0.01 ) discard;
        diffuseColor.rgb = col;
        diffuseColor.a = alpha;`
      );
  };
  return mat;
}

/**
 * Exact zero-allocation 4-axis SAT 2D OBB overlap + Minimum Translation Vector (MTV).
 * Pushes box A (car) out of box B (collider) along minimum penetration axis.
 */
function obbOverlapMTV2D(ax, az, adx, adz, aHL, aHW, bx, bz, bdx, bdz, bHL, bHW, pad, out) {
  const dx = ax - bx;
  const dz = az - bz;
  const aL = aHL + pad;
  const aW = aHW + pad;
  const bL = bHL + pad;
  const bW = bHW + pad;

  const maxR = aL + aW + bL + bW;
  if (dx * dx + dz * dz >= maxR * maxR) {
    out.hit = false;
    return false;
  }

  const arx = -adz, arz = adx;
  const brx = -bdz, brz = bdx;
  const cFF = Math.abs(adx * bdx + adz * bdz);
  const cFR = Math.abs(adx * brx + adz * brz);
  const cRF = Math.abs(arx * bdx + arz * bdz);
  const cRR = Math.abs(arx * brx + arz * brz);

  let minOverlap = Infinity;
  let mtvX = 0, mtvZ = 0;

  let dist = dx * adx + dz * adz;
  let ov = aL + bL * cFF + bW * cFR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = adx * s; mtvZ = adz * s; }

  dist = dx * arx + dz * arz;
  ov = aW + bL * cRF + bW * cRR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = arx * s; mtvZ = arz * s; }

  dist = dx * bdx + dz * bdz;
  ov = bL + aL * cFF + aW * cRF - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = bdx * s; mtvZ = bdz * s; }

  dist = dx * brx + dz * brz;
  ov = bW + aL * cFR + aW * cRR - Math.abs(dist);
  if (ov <= 0) { out.hit = false; return false; }
  if (ov < minOverlap) { minOverlap = ov; const s = dist >= 0 ? 1 : -1; mtvX = brx * s; mtvZ = brz * s; }

  out.hit = true;
  out.nx = mtvX;
  out.nz = mtvZ;
  out.depth = minOverlap;
  return true;
}

/**
 * Exact zero-allocation 2D OBB vs Circle MTV test.
 * Pushes OBB A (car) out of Circle B (tree trunk, lamp pole, hydrant, pier).
 */
function obbCircleMTV2D(ax, az, adx, adz, aHL, aHW, cx, cz, radius, out) {
  const relX = cx - ax;
  const relZ = cz - az;
  const arx = -adz, arz = adx;
  const locFwd = relX * adx + relZ * adz;
  const locRight = relX * arx + relZ * arz;

  const clampFwd = locFwd < -aHL ? -aHL : locFwd > aHL ? aHL : locFwd;
  const clampRight = locRight < -aHW ? -aHW : locRight > aHW ? aHW : locRight;

  const dFwd = locFwd - clampFwd;
  const dRight = locRight - clampRight;
  const distSq = dFwd * dFwd + dRight * dRight;
  if (distSq >= radius * radius) {
    out.hit = false;
    return false;
  }

  let lnx = 0, lnz = 0, pen = 0;
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    // Push car AWAY from circle center (negative of vector from box to circle)
    lnx = -dRight / dist;
    lnz = -dFwd / dist;
    pen = radius - dist;
  } else {
    // Circle center is inside car OBB -> push along shortest local axis
    const penFwd = aHL - Math.abs(locFwd) + radius;
    const penRight = aHW - Math.abs(locRight) + radius;
    if (penRight <= penFwd) {
      lnx = locRight >= 0 ? -1 : 1;
      lnz = 0;
      pen = penRight;
    } else {
      lnx = 0;
      lnz = locFwd >= 0 ? -1 : 1;
      pen = penFwd;
    }
  }

  // Convert local (right, fwd) push normal to world XZ
  out.hit = true;
  out.nx = arx * lnx + adx * lnz;
  out.nz = arz * lnx + adz * lnz;
  out.depth = pen;
  return true;
}

// ============================================================================
// 2. MAIN WORLD PHYSICS ENGINE FACTORY
// ============================================================================

export function createWorldPhysics(options = {}) {
  const MAX_DYN_PROPS = Math.max(8, Math.min(64, options.maxDynamicProps || 48));
  const MAX_SLIDING_CARS = Math.max(2, Math.min(16, options.maxSlidingCars || 8));
  const MAX_GEYSERS = Math.max(2, Math.min(16, options.maxGeysers || 8));
  const MAX_SPARKS = Math.max(32, Math.min(384, options.maxSparks || 192));
  const MAX_DEBRIS = Math.max(32, Math.min(256, options.maxDebris || 128));

  const sampleTerrainFn = typeof options.sampleTerrain === "function" ? options.sampleTerrain : null;
  const enableProfile = !!options.profile;
  function sampleGroundY(x, z, fallbackY) {
    if (sampleTerrainFn) {
      const ty = sampleTerrainFn(x, z);
      if (Number.isFinite(ty)) return ty + 0.28;
    }
    return Number.isFinite(fallbackY) ? fallbackY : 2.5;
  }

  const group = new THREE.Group();
  group.name = "NYC_WorldPhysics";

  const sharedUniforms = { uTime: { value: 0.0 } };

  // --------------------------------------------------------------------------
  // A. UNIFIED 16,384-BUCKET FLAT INT32ARRAY SPATIAL HASH (~44,800+ COLLIDERS)
  // --------------------------------------------------------------------------
  let colCap = 52428;
  let colCount = 0;
  let colX = new Float32Array(colCap);
  let colY = new Float32Array(colCap);
  let colYTop = new Float32Array(colCap);
  let colZ = new Float32Array(colCap);
  let colDirX = new Float32Array(colCap);
  let colDirZ = new Float32Array(colCap);
  let colHalfW = new Float32Array(colCap);
  let colHalfL = new Float32Array(colCap);
  let colMass = new Float32Array(colCap);
  let colKind = new Uint8Array(colCap);
  let colFlags = new Uint8Array(colCap);
  let colColor = new Uint32Array(colCap);
  let colMetaIdx = new Int32Array(colCap);
  let colVisitStamp = new Uint32Array(colCap);

  let entryCap = 65536;
  let entryCount = 0;
  let entryColIdx = new Int32Array(entryCap);
  let entryNext = new Int32Array(entryCap);
  const cellHead = new Int32Array(HASH_BUCKETS);
  cellHead.fill(-1);

  // Compact side-table ONLY for props that have static meshes/ranges to hide (Tier 1, Bus Glass, Tier 3 Parked)
  const propRefs = [];
  const registeredFurnitureSystems = new Set();

  let tier1Count = 0;
  let tier2Count = 0;
  let tier3Count = 0;
  let brokenCount = 0;
  let queryStamp = 1;

  function growColliders(minNeeded) {
    let nextCap = colCap;
    while (nextCap < minNeeded) nextCap = Math.floor(nextCap * 1.5) + 4096;
    const growF = (old) => { const n = new Float32Array(nextCap); n.set(old); return n; };
    const growU8 = (old) => { const n = new Uint8Array(nextCap); n.set(old); return n; };
    const growU32 = (old) => { const n = new Uint32Array(nextCap); n.set(old); return n; };
    const growI32 = (old) => { const n = new Int32Array(nextCap); n.set(old); return n; };
    colX = growF(colX);
    colY = growF(colY);
    colYTop = growF(colYTop);
    colZ = growF(colZ);
    colDirX = growF(colDirX);
    colDirZ = growF(colDirZ);
    colHalfW = growF(colHalfW);
    colHalfL = growF(colHalfL);
    colMass = growF(colMass);
    colKind = growU8(colKind);
    colFlags = growU8(colFlags);
    colColor = growU32(colColor);
    colMetaIdx = growI32(colMetaIdx);
    colVisitStamp = growU32(colVisitStamp);
    colCap = nextCap;
  }

  function growEntries(minNeeded) {
    let nextCap = entryCap;
    while (nextCap < minNeeded) nextCap = Math.floor(nextCap * 1.5) + 4096;
    const nIdx = new Int32Array(nextCap); nIdx.set(entryColIdx);
    const nNext = new Int32Array(nextCap); nNext.set(entryNext);
    entryColIdx = nIdx;
    entryNext = nNext;
    entryCap = nextCap;
  }

  function hashCell(cx, cz) {
    return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & HASH_MASK;
  }

  function insertCellEntry(cx, cz, ci) {
    if (entryCount >= entryCap) growEntries(entryCount + 1);
    const h = hashCell(cx, cz);
    const e = entryCount++;
    entryColIdx[e] = ci;
    entryNext[e] = cellHead[h];
    cellHead[h] = e;
  }

  function addCollider(x, y, yTop, z, dirX, dirZ, halfW, halfL, mass, kind, flags, colorHex, metaIdx) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return -1;
    if (colCount >= colCap) growColliders(colCount + 1);
    const ci = colCount++;
    colX[ci] = x;
    colY[ci] = y;
    colYTop[ci] = Number.isFinite(yTop) ? yTop : y;
    colZ[ci] = z;
    colDirX[ci] = dirX;
    colDirZ[ci] = dirZ;
    colHalfW[ci] = halfW;
    colHalfL[ci] = halfL;
    colMass[ci] = mass;
    colKind[ci] = kind;
    colFlags[ci] = flags;
    colColor[ci] = colorHex >>> 0;
    colMetaIdx[ci] = metaIdx;
    colVisitStamp[ci] = 0;

    // Insert into center 25m cell; if large footprint (extent > 9m, e.g. bridge anchorage), cover all overlapping cells!
    const maxExt = halfW > halfL ? halfW : halfL;
    if (maxExt <= 9.0) {
      insertCellEntry(Math.floor(x * INV_CELL), Math.floor(z * INV_CELL), ci);
    } else {
      const gx0 = Math.floor((x - maxExt) * INV_CELL);
      const gx1 = Math.floor((x + maxExt) * INV_CELL);
      const gz0 = Math.floor((z - maxExt) * INV_CELL);
      const gz1 = Math.floor((z + maxExt) * INV_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          insertCellEntry(gx, gz, ci);
        }
      }
    }

    if (flags & FLAG_TIER1_BREAKABLE) tier1Count++;
    else if (flags & FLAG_TIER3_PARKED) tier3Count++;
    else if (flags & FLAG_TIER2_SOLID) tier2Count++;
    return ci;
  }

  // --------------------------------------------------------------------------
  // B. 5 PRE-ALLOCATED GPU POOLS (STRICTLY <= +5 DRAW CALLS!)
  // --------------------------------------------------------------------------

  // --- DC #1: Dynamic Knocked Street Props BatchedMesh (max 48 live bodies) ---
  const propGeos = buildBreakablePropGeometries();
  let totalPropVerts = 0;
  for (let i = 0; i < propGeos.length; i++) {
    totalPropVerts += propGeos[i].getAttribute("position").count;
  }
  const propBatchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.36,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide,
  });
  const propBatchMesh = new THREE.BatchedMesh(MAX_DYN_PROPS, totalPropVerts + 64, 0, propBatchMat);
  propBatchMesh.name = "WorldPhysics_DynamicProps";
  propBatchMesh.castShadow = false;
  propBatchMesh.receiveShadow = true;
  propBatchMesh.frustumCulled = false;
  propBatchMesh.perObjectFrustumCulled = false;
  propBatchMesh.sortObjects = false;
  propBatchMesh.visible = false;

  const propGeoIds = new Int32Array(propGeos.length);
  for (let i = 0; i < propGeos.length; i++) {
    propGeoIds[i] = propBatchMesh.addGeometry(propGeos[i]);
    propGeos[i].dispose();
  }
  const propInstIds = new Int32Array(MAX_DYN_PROPS);
  const _whiteCol = new THREE.Color(0xffffff);
  for (let i = 0; i < MAX_DYN_PROPS; i++) {
    const id = propBatchMesh.addInstance(propGeoIds[0]);
    propBatchMesh.setColorAt(id, _whiteCol);
    propBatchMesh.setVisibleAt(id, false);
    propInstIds[i] = id;
  }
  group.add(propBatchMesh);

  // Flat SoA rigid-body state for the 48 tumbling props (0 GC!)
  const dpActive = new Uint8Array(MAX_DYN_PROPS);
  const dpSettled = new Uint8Array(MAX_DYN_PROPS);
  const dpGeoKind = new Uint8Array(MAX_DYN_PROPS);
  const dpAge = new Float32Array(MAX_DYN_PROPS);
  const dpX = new Float32Array(MAX_DYN_PROPS);
  const dpY = new Float32Array(MAX_DYN_PROPS);
  const dpZ = new Float32Array(MAX_DYN_PROPS);
  const dpVx = new Float32Array(MAX_DYN_PROPS);
  const dpVy = new Float32Array(MAX_DYN_PROPS);
  const dpVz = new Float32Array(MAX_DYN_PROPS);
  const dpRx = new Float32Array(MAX_DYN_PROPS);
  const dpRy = new Float32Array(MAX_DYN_PROPS);
  const dpRz = new Float32Array(MAX_DYN_PROPS);
  const dpAvx = new Float32Array(MAX_DYN_PROPS);
  const dpAvy = new Float32Array(MAX_DYN_PROPS);
  const dpAvz = new Float32Array(MAX_DYN_PROPS);
  const dpRestH = new Float32Array(MAX_DYN_PROPS);
  let activeDynamicProps = 0;

  // --- DC #2: Dynamic Sliding Curbside Parked Cars BatchedMesh (max 8 slots) ---
  const { sedanGeo, suvGeo } = buildSlidingParkedCarGeometries();
  const totalCarVerts =
    sedanGeo.getAttribute("position").count + suvGeo.getAttribute("position").count;
  const slidingCarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.42,
    envMapIntensity: 1.35,
  });
  slidingCarMat.customProgramCacheKey = () => "nyc-sliding-parked-car-pbr-v1";
  slidingCarMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        attribute float aPaintMask;
        varying float vAlarmGlow;`
      )
      .replace(
        "#include <color_vertex>",
        `vAlarmGlow = 0.0;
        #if defined( USE_COLOR_ALPHA )
          vColor = vec4( 1.0 );
        #elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
          vColor = vec3( 1.0 );
        #endif
        #ifdef USE_COLOR
          vColor *= color;
        #endif
        #ifdef USE_BATCHING_COLOR
          vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
          if ( aPaintMask > 1.5 ) {
            vAlarmGlow = step( 0.0, sin( uTime * 12.56637 ) ) * 2.2;
          } else if ( aPaintMask > 0.5 ) {
            vColor.xyz *= batchingColor.xyz;
          }
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vAlarmGlow;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vAlarmGlow;`
      );
  };

  const carBatchMesh = new THREE.BatchedMesh(MAX_SLIDING_CARS, totalCarVerts + 64, 0, slidingCarMat);
  carBatchMesh.name = "WorldPhysics_SlidingParkedCars";
  carBatchMesh.castShadow = false;
  carBatchMesh.receiveShadow = true;
  carBatchMesh.frustumCulled = false;
  carBatchMesh.perObjectFrustumCulled = false;
  carBatchMesh.sortObjects = false;
  carBatchMesh.visible = false;

  const carGeoSedanId = carBatchMesh.addGeometry(sedanGeo);
  const carGeoSuvId = carBatchMesh.addGeometry(suvGeo);
  sedanGeo.dispose();
  suvGeo.dispose();

  const carInstIds = new Int32Array(MAX_SLIDING_CARS);
  for (let i = 0; i < MAX_SLIDING_CARS; i++) {
    const id = carBatchMesh.addInstance(carGeoSedanId);
    carBatchMesh.setColorAt(id, _whiteCol);
    carBatchMesh.setVisibleAt(id, false);
    carInstIds[i] = id;
  }
  group.add(carBatchMesh);

  const scActive = new Uint8Array(MAX_SLIDING_CARS);
  const scSettled = new Uint8Array(MAX_SLIDING_CARS);
  const scIsSuv = new Uint8Array(MAX_SLIDING_CARS);
  const scAge = new Float32Array(MAX_SLIDING_CARS);
  const scX = new Float32Array(MAX_SLIDING_CARS);
  const scY = new Float32Array(MAX_SLIDING_CARS);
  const scZ = new Float32Array(MAX_SLIDING_CARS);
  const scVx = new Float32Array(MAX_SLIDING_CARS);
  const scVz = new Float32Array(MAX_SLIDING_CARS);
  const scYaw = new Float32Array(MAX_SLIDING_CARS);
  const scYawVel = new Float32Array(MAX_SLIDING_CARS);
  const scPitch = new Float32Array(MAX_SLIDING_CARS);
  const scRoll = new Float32Array(MAX_SLIDING_CARS);
  const scRollVel = new Float32Array(MAX_SLIDING_CARS);
  const scHalfLen = new Float32Array(MAX_SLIDING_CARS);
  const scHalfW = new Float32Array(MAX_SLIDING_CARS);
  const scMass = new Float32Array(MAX_SLIDING_CARS);
  let activeSlidingCars = 0;

  // --- DC #3: Pressurized 10.5m Fire-Hydrant Water Geysers InstancedMesh (max 8 active) ---
  const geyserGeo = createHydrantGeyserGeometry();
  const geyserInfoArr = new Float32Array(MAX_GEYSERS * 4);
  const geyserInfoAttr = new THREE.InstancedBufferAttribute(geyserInfoArr, 4);
  geyserGeo.setAttribute("aGeyserInfo", geyserInfoAttr);
  const geyserMat = createHydrantGeyserMaterial(sharedUniforms);
  const geyserMesh = new THREE.InstancedMesh(geyserGeo, geyserMat, MAX_GEYSERS);
  geyserMesh.name = "WorldPhysics_HydrantGeysers";
  geyserMesh.castShadow = false;
  geyserMesh.receiveShadow = false;
  geyserMesh.frustumCulled = false;
  geyserMesh.renderOrder = 8;
  geyserMesh.visible = false;

  const geyserActive = new Uint8Array(MAX_GEYSERS);
  const geyserSpawnTime = new Float32Array(MAX_GEYSERS);
  const geyserArr = geyserMesh.instanceMatrix.array;
  for (let i = 0; i < MAX_GEYSERS; i++) {
    const o = i * 16;
    geyserArr[o] = 0; geyserArr[o + 5] = 0; geyserArr[o + 10] = 0; geyserArr[o + 15] = 1;
    geyserArr[o + 13] = -500;
  }
  geyserMesh.instanceMatrix.needsUpdate = true;
  group.add(geyserMesh);
  let activeGeysers = 0;

  // --- DC #4: Electric Pole Arcs & Metal Impact Sparks (192 velocity-stretched streak quads) ---
  const sparkGeo = new THREE.PlaneGeometry(0.065, 1.0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.name = "WorldPhysics_ImpactSparksAndArcs";
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 9;
  sparkMesh.visible = false;

  const spLife = new Float32Array(MAX_SPARKS);
  const spMaxLife = new Float32Array(MAX_SPARKS);
  const spX = new Float32Array(MAX_SPARKS);
  const spY = new Float32Array(MAX_SPARKS);
  const spZ = new Float32Array(MAX_SPARKS);
  const spVx = new Float32Array(MAX_SPARKS);
  const spVy = new Float32Array(MAX_SPARKS);
  const spVz = new Float32Array(MAX_SPARKS);
  const spElectric = new Uint8Array(MAX_SPARKS);
  const spFloorY = new Float32Array(MAX_SPARKS);
  const sparkMatArr = sparkMesh.instanceMatrix.array;
  for (let i = 0; i < MAX_SPARKS; i++) {
    const o = i * 16;
    sparkMatArr[o] = 0; sparkMatArr[o + 5] = 0; sparkMatArr[o + 10] = 0; sparkMatArr[o + 15] = 1;
    sparkMatArr[o + 13] = -500;
    sparkMesh.setColorAt(i, _whiteCol);
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  group.add(sparkMesh);
  let sparkCursor = 0;
  let activeSparks = 0;

  // --- DC #5: Shattered Bus-Shelter Glass, Tree Leaves & Cafe/Trash Debris (128 tumbling shards) ---
  const debrisGeo = new THREE.BufferGeometry();
  debrisGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        -0.13, -0.09, 0.0,
         0.15, -0.04, 0.0,
         0.02,  0.14, 0.0,
        -0.13, -0.09, 0.0,
         0.02,  0.14, 0.0,
        -0.11,  0.08, 0.015,
      ],
      3
    )
  );
  debrisGeo.computeVertexNormals();
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.34,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide,
  });
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  debrisMesh.name = "WorldPhysics_GlassAndDebrisShards";
  debrisMesh.castShadow = false;
  debrisMesh.receiveShadow = false;
  debrisMesh.frustumCulled = false;
  debrisMesh.visible = false;

  const dbLife = new Float32Array(MAX_DEBRIS);
  const dbMaxLife = new Float32Array(MAX_DEBRIS);
  const dbX = new Float32Array(MAX_DEBRIS);
  const dbY = new Float32Array(MAX_DEBRIS);
  const dbZ = new Float32Array(MAX_DEBRIS);
  const dbVx = new Float32Array(MAX_DEBRIS);
  const dbVy = new Float32Array(MAX_DEBRIS);
  const dbVz = new Float32Array(MAX_DEBRIS);
  const dbRx = new Float32Array(MAX_DEBRIS);
  const dbRy = new Float32Array(MAX_DEBRIS);
  const dbRz = new Float32Array(MAX_DEBRIS);
  const dbAvx = new Float32Array(MAX_DEBRIS);
  const dbAvy = new Float32Array(MAX_DEBRIS);
  const dbAvz = new Float32Array(MAX_DEBRIS);
  const dbScale = new Float32Array(MAX_DEBRIS);
  const dbLeaf = new Uint8Array(MAX_DEBRIS);
  const dbFloorY = new Float32Array(MAX_DEBRIS);
  const debrisMatArr = debrisMesh.instanceMatrix.array;
  for (let i = 0; i < MAX_DEBRIS; i++) {
    const o = i * 16;
    debrisMatArr[o] = 0; debrisMatArr[o + 5] = 0; debrisMatArr[o + 10] = 0; debrisMatArr[o + 15] = 1;
    debrisMatArr[o + 13] = -500;
    debrisMesh.setColorAt(i, _whiteCol);
  }
  debrisMesh.instanceMatrix.needsUpdate = true;
  if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  group.add(debrisMesh);
  let debrisCursor = 0;
  let activeDebris = 0;

  // --------------------------------------------------------------------------
  // C. FAST DETERMINISTIC PRNG & ZERO-ALLOC SCRATCH BUFFERS
  // --------------------------------------------------------------------------
  let rngState = 0x2f6e2b1;
  function rand01() {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) / 4294967296;
  }

  const _tmpMat = new THREE.Matrix4();
  const _tmpPos = new THREE.Vector3();
  const _tmpQuat = new THREE.Quaternion();
  const _tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const _tmpScale = new THREE.Vector3(1, 1, 1);
  const _tmpCol = new THREE.Color();
  const _warmDir = new THREE.Vector3(0, 0, -1);
  const _mtv = { hit: false, nx: 0, nz: 0, depth: 0 };

  const MAX_EVENTS_PER_STEP = 8;
  const _eventPool = Array.from({ length: MAX_EVENTS_PER_STEP }, () => ({
    type: "",
    intensity: 0,
    x: 0,
    y: 0,
    z: 0,
  }));
  const _collideOut = {
    hit: false,
    pushX: 0,
    pushZ: 0,
    nx: 0,
    nz: 0,
    speedScale: 1.0,
    impactIntensity: 0,
    shake: 0,
    shakeIntensity: 0,
    materialType: "",
    eventCount: 0,
    events: [],
    hitEvent: null,
  };

  let simTime = 0;
  let lastStepMs = 0;
  let lastCollideMs = 0;

  function recordEvent(type, intensity, x, y, z) {
    const cnt = _collideOut.eventCount;
    if (cnt >= MAX_EVENTS_PER_STEP) return;
    const ev = _eventPool[cnt];
    ev.type = type;
    ev.intensity = intensity;
    ev.x = x;
    ev.y = y;
    ev.z = z;
    _collideOut.events[cnt] = ev;
    _collideOut.eventCount = cnt + 1;
    if (!_collideOut.hitEvent || intensity > _collideOut.hitEvent.intensity) {
      _collideOut.hitEvent = ev;
      _collideOut.materialType = type;
    }
  }

  // --------------------------------------------------------------------------
  // D. VFX & DYNAMIC BODY SPAWNERS (0 GC!)
  // --------------------------------------------------------------------------

  function allocDynamicPropSlot() {
    let bestSettled = -1;
    let maxSettledAge = -1;
    let oldestAny = 0;
    let maxAnyAge = -1;
    for (let i = 0; i < MAX_DYN_PROPS; i++) {
      if (!dpActive[i]) return i;
      if (dpSettled[i] && dpAge[i] > maxSettledAge) {
        maxSettledAge = dpAge[i];
        bestSettled = i;
      }
      if (dpAge[i] > maxAnyAge) {
        maxAnyAge = dpAge[i];
        oldestAny = i;
      }
    }
    return bestSettled >= 0 ? bestSettled : oldestAny;
  }

  function spawnDynamicProp(geoKind, x, y, z, rotY, vx, vy, vz, avx, avy, avz, restH, tintHex = 0xffffff) {
    const slot = allocDynamicPropSlot();
    const wasActive = dpActive[slot] !== 0;
    dpActive[slot] = 1;
    dpSettled[slot] = 0;
    dpGeoKind[slot] = geoKind;
    dpAge[slot] = 0;
    dpX[slot] = x;
    dpY[slot] = y;
    dpZ[slot] = z;
    dpVx[slot] = vx;
    dpVy[slot] = vy;
    dpVz[slot] = vz;
    dpRx[slot] = 0;
    dpRy[slot] = rotY;
    dpRz[slot] = 0;
    dpAvx[slot] = avx;
    dpAvy[slot] = avy;
    dpAvz[slot] = avz;
    dpRestH[slot] = restH;
    if (!wasActive) activeDynamicProps++;

    const instId = propInstIds[slot];
    propBatchMesh.setGeometryIdAt(instId, propGeoIds[geoKind]);
    _tmpCol.setHex(tintHex);
    propBatchMesh.setColorAt(instId, _tmpCol);
    propBatchMesh.setVisibleAt(instId, true);
    propBatchMesh.visible = true;

    _tmpEuler.set(0, rotY, 0, "YXZ");
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpPos.set(x, y, z);
    _tmpScale.set(1, 1, 1);
    _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
    propBatchMesh.setMatrixAt(instId, _tmpMat);
    return slot;
  }

  function spawnGeyser(x, y, z, intensity = 1.0) {
    let slot = -1;
    let oldestSlot = 0;
    let oldestTime = Infinity;
    for (let i = 0; i < MAX_GEYSERS; i++) {
      if (!geyserActive[i]) {
        slot = i;
        break;
      }
      if (geyserSpawnTime[i] < oldestTime) {
        oldestTime = geyserSpawnTime[i];
        oldestSlot = i;
      }
    }
    if (slot < 0) slot = oldestSlot;
    const wasActive = geyserActive[slot] !== 0;
    geyserActive[slot] = 1;
    geyserSpawnTime[slot] = simTime;
    if (!wasActive) activeGeysers++;

    const o = slot * 16;
    geyserArr[o] = 1; geyserArr[o + 1] = 0; geyserArr[o + 2] = 0; geyserArr[o + 3] = 0;
    geyserArr[o + 4] = 0; geyserArr[o + 5] = 1; geyserArr[o + 6] = 0; geyserArr[o + 7] = 0;
    geyserArr[o + 8] = 0; geyserArr[o + 9] = 0; geyserArr[o + 10] = 1; geyserArr[o + 11] = 0;
    geyserArr[o + 12] = x; geyserArr[o + 13] = y; geyserArr[o + 14] = z; geyserArr[o + 15] = 1;
    geyserMesh.instanceMatrix.needsUpdate = true;

    const g4 = slot * 4;
    geyserInfoArr[g4] = simTime;
    geyserInfoArr[g4 + 1] = 0.92 + rand01() * 0.22;
    geyserInfoArr[g4 + 2] = Math.max(0.7, Math.min(1.15, intensity));
    geyserInfoArr[g4 + 3] = rand01();
    geyserInfoAttr.needsUpdate = true;
    geyserMesh.visible = true;
  }

  function triggerSparks(x, y, z, nx, nz, intensity = 0.7, isElectric = false, count = 16) {
    const n = Math.max(4, Math.min(36, count | 0));
    const floorY = sampleGroundY(x, z, y - 0.3);
    const baseSpd = 4.5 + intensity * 12.0;
    for (let k = 0; k < n; k++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      if (spLife[idx] <= 0) activeSparks++;

      const spreadA = (rand01() - 0.5) * 2.4;
      const ca = Math.cos(spreadA), sa = Math.sin(spreadA);
      const dirX = nx * ca - nz * sa;
      const dirZ = nx * sa + nz * ca;
      const spd = baseSpd * (0.35 + rand01() * 0.95);

      spX[idx] = x + (rand01() - 0.5) * 0.35;
      spY[idx] = y + rand01() * (isElectric ? 1.8 : 0.65);
      spZ[idx] = z + (rand01() - 0.5) * 0.35;
      spVx[idx] = dirX * spd + (rand01() - 0.5) * 3.5;
      spVy[idx] = (isElectric ? 2.5 : 1.8) + rand01() * (4.5 + intensity * 5.0);
      spVz[idx] = dirZ * spd + (rand01() - 0.5) * 3.5;
      spMaxLife[idx] = (isElectric ? 0.22 : 0.32) + rand01() * 0.36;
      spLife[idx] = spMaxLife[idx];
      spElectric[idx] = isElectric ? 1 : 0;
      spFloorY[idx] = floorY;

      if (isElectric) {
        if (rand01() < 0.65) _tmpCol.setRGB(0.62, 0.94, 1.0);
        else _tmpCol.setRGB(0.95, 0.98, 1.0);
      } else {
        const hot = rand01();
        _tmpCol.setRGB(1.0, 0.52 + hot * 0.44, 0.14 + hot * 0.25);
      }
      sparkMesh.setColorAt(idx, _tmpCol);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    sparkMesh.visible = true;
  }

  function spawnDebrisBurst(x, y, z, vxBase, vzBase, count, mode, tintHex = 0xaee8ff) {
    const n = Math.max(4, Math.min(28, count | 0));
    const floorY = sampleGroundY(x, z, y - 0.4);
    const isLeaf = mode === "leaf";
    const isGlass = mode === "glass";
    for (let k = 0; k < n; k++) {
      const idx = debrisCursor;
      debrisCursor = (debrisCursor + 1) % MAX_DEBRIS;
      if (dbLife[idx] <= 0) activeDebris++;

      const ang = rand01() * Math.PI * 2.0;
      const radial = (isLeaf ? 1.5 : 2.8) + rand01() * (isGlass ? 7.5 : 4.5);
      dbX[idx] = x + (rand01() - 0.5) * (isLeaf ? 2.2 : 0.9);
      dbY[idx] = y + (isLeaf ? 2.8 + rand01() * 2.4 : 0.4 + rand01() * 1.4);
      dbZ[idx] = z + (rand01() - 0.5) * (isLeaf ? 2.2 : 0.9);
      dbVx[idx] = vxBase * (isLeaf ? 0.18 : 0.45) + Math.cos(ang) * radial;
      dbVy[idx] = isLeaf ? 0.6 + rand01() * 2.2 : 2.4 + rand01() * 5.2;
      dbVz[idx] = vzBase * (isLeaf ? 0.18 : 0.45) + Math.sin(ang) * radial;
      dbRx[idx] = rand01() * 6.28;
      dbRy[idx] = rand01() * 6.28;
      dbRz[idx] = rand01() * 6.28;
      dbAvx[idx] = (rand01() - 0.5) * (isLeaf ? 5.0 : 14.0);
      dbAvy[idx] = (rand01() - 0.5) * (isLeaf ? 5.0 : 14.0);
      dbAvz[idx] = (rand01() - 0.5) * (isLeaf ? 5.0 : 14.0);
      dbScale[idx] = isGlass ? 0.75 + rand01() * 1.15 : isLeaf ? 0.85 + rand01() * 0.7 : 0.65 + rand01() * 0.85;
      dbMaxLife[idx] = isLeaf ? 2.2 + rand01() * 1.6 : 1.6 + rand01() * 1.4;
      dbLife[idx] = dbMaxLife[idx];
      dbLeaf[idx] = isLeaf ? 1 : 0;
      dbFloorY[idx] = floorY;

      if (isGlass) {
        const s = 0.78 + rand01() * 0.22;
        _tmpCol.setRGB(0.68 * s, 0.90 * s, 1.0 * s);
      } else if (isLeaf) {
        const rL = rand01();
        if (rL < 0.55) _tmpCol.setHex(0x3f7834);
        else if (rL < 0.85) _tmpCol.setHex(0x5d8f3d);
        else _tmpCol.setHex(0x88a03c);
      } else {
        _tmpCol.setHex(tintHex);
        _tmpCol.multiplyScalar(0.75 + rand01() * 0.45);
      }
      debrisMesh.setColorAt(idx, _tmpCol);
    }
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
    debrisMesh.visible = true;
  }

  function allocSlidingCarSlot() {
    let bestSettled = -1;
    let maxSettledAge = -1;
    let oldestAny = 0;
    let maxAnyAge = -1;
    for (let i = 0; i < MAX_SLIDING_CARS; i++) {
      if (!scActive[i]) return i;
      if (scSettled[i] && scAge[i] > maxSettledAge) {
        maxSettledAge = scAge[i];
        bestSettled = i;
      }
      if (scAge[i] > maxAnyAge) {
        maxAnyAge = scAge[i];
        oldestAny = i;
      }
    }
    return bestSettled >= 0 ? bestSettled : oldestAny;
  }

  function hideStaticRef(metaIdx) {
    if (metaIdx < 0 || metaIdx >= propRefs.length) return;
    const ref = propRefs[metaIdx];
    const fs = ref.furnitureSys;
    if (!fs) return;
    if (ref.meshes) {
      for (let m = 0; m < ref.meshes.length; m++) {
        fs.hideInstancedProp(ref.meshes[m], ref.instanceId);
      }
    }
    if (ref.mesh && ref.vCount > 0) {
      fs.collapseBakedRange(ref.mesh, ref.vStart, ref.vCount);
    }
    if (ref.glowMesh && ref.gCount > 0) {
      fs.collapseBakedRange(ref.glowMesh, ref.gStart, ref.gCount);
    }
    if (ref.parkedIdx >= 0 && typeof fs.markParkedCarHidden === "function") {
      fs.markParkedCarHidden(ref.parkedIdx, true);
    }
  }

  function promoteStaticParkedCar(ci, impactVx, impactVz, hitX, hitZ, hitterMass) {
    if (colFlags[ci] & FLAG_BROKEN) return -1;
    colFlags[ci] |= FLAG_BROKEN;
    brokenCount++;

    const metaIdx = colMetaIdx[ci];
    hideStaticRef(metaIdx);
    const ref = metaIdx >= 0 ? propRefs[metaIdx] : null;
    const isSuv = ref ? !!ref.isSuv : false;
    const carMass = colMass[ci] || (isSuv ? 2200 : 1600);
    const mRatio = Math.max(0.18, Math.min(0.85, hitterMass / (hitterMass + carMass)));

    const slot = allocSlidingCarSlot();
    const wasActive = scActive[slot] !== 0;
    scActive[slot] = 1;
    scSettled[slot] = 0;
    scIsSuv[slot] = isSuv ? 1 : 0;
    scAge[slot] = 0;
    scX[slot] = colX[ci];
    scY[slot] = colY[ci];
    scZ[slot] = colZ[ci];
    scHalfLen[slot] = colHalfL[ci];
    scHalfW[slot] = colHalfW[ci];
    scMass[slot] = carMass;
    scYaw[slot] = Math.atan2(colDirX[ci], colDirZ[ci]);
    scPitch[slot] = ref && Number.isFinite(ref.pitch) ? ref.pitch : 0;

    let vx = impactVx * mRatio * 1.15;
    let vz = impactVz * mRatio * 1.15;
    const spd = Math.hypot(vx, vz);
    if (spd > 20.0) {
      const s = 20.0 / spd;
      vx *= s;
      vz *= s;
    }
    scVx[slot] = vx;
    scVz[slot] = vz;

    // Lever-arm torque -> realistic corner-hit spin!
    const rX = hitX - scX[slot];
    const rZ = hitZ - scZ[slot];
    const torque = rZ * vx - rX * vz;
    scYawVel[slot] = Math.max(-5.5, Math.min(5.5, torque * 0.24));
    scRoll[slot] = 0;
    scRollVel[slot] = Math.max(-2.6, Math.min(2.6, (rand01() < 0.5 ? 1 : -1) * Math.min(2.4, spd * 0.22)));

    if (!wasActive) activeSlidingCars++;

    const instId = carInstIds[slot];
    carBatchMesh.setGeometryIdAt(instId, isSuv ? carGeoSuvId : carGeoSedanId);
    if (ref && Number.isFinite(ref.colorR)) {
      _tmpCol.setRGB(ref.colorR, ref.colorG, ref.colorB);
    } else {
      _tmpCol.setHex(colColor[ci] || 0x222730);
    }
    carBatchMesh.setColorAt(instId, _tmpCol);
    carBatchMesh.setVisibleAt(instId, true);
    carBatchMesh.visible = true;

    _tmpEuler.set(scPitch[slot], scYaw[slot], 0, "YXZ");
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpPos.set(scX[slot], scY[slot], scZ[slot]);
    _tmpScale.set(1, 1, 1);
    _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
    carBatchMesh.setMatrixAt(instId, _tmpMat);
    return slot;
  }

  function destroyTier1Prop(ci, impVx, impVz, impSpeed, emitEvents) {
    if (colFlags[ci] & FLAG_BROKEN) return;
    colFlags[ci] |= FLAG_BROKEN;
    brokenCount++;

    const x = colX[ci];
    const y = colY[ci];
    const z = colZ[ci];
    const kind = colKind[ci];
    const colorHex = colColor[ci] || 0xffffff;
    const rotY = Math.atan2(colDirX[ci], colDirZ[ci]);

    hideStaticRef(colMetaIdx[ci]);

    const fwdLen = Math.hypot(impVx, impVz) || 1.0;
    const fx = impVx / fwdLen;
    const fz = impVz / fwdLen;
    const rx = -fz;
    const rz = fx;
    const launch = Math.max(4.5, Math.min(22.0, impSpeed * 0.92 + 2.8));
    const imp01 = Math.max(0.22, Math.min(1.0, impSpeed / 22.0));

    if (kind === CK_HYDRANT) {
      spawnDynamicProp(
        GEO_HYDRANT, x, y + 0.45, z, rotY,
        fx * launch * 0.95 + rx * (rand01() - 0.5) * 4.5,
        4.8 + imp01 * 5.2,
        fz * launch * 0.95 + rz * (rand01() - 0.5) * 4.5,
        (rand01() - 0.5) * 14, (rand01() - 0.5) * 10, (rand01() - 0.5) * 14,
        0.16, 0xffffff
      );
      spawnGeyser(x, y + 0.04, z, 0.85 + imp01 * 0.3);
      triggerSparks(x, y + 0.35, z, -fx, -fz, imp01 * 0.7, false, 10);
      if (emitEvents) recordEvent("hydrant", imp01, x, y, z);
    } else if (kind === CK_LAMP) {
      spawnDynamicProp(
        GEO_LAMP, x, y + 4.0, z, rotY,
        fx * launch * 0.78 + rx * (rand01() - 0.5) * 3.0,
        2.6 + imp01 * 3.2,
        fz * launch * 0.78 + rz * (rand01() - 0.5) * 3.0,
        fz * (3.2 + imp01 * 3.8), (rand01() - 0.5) * 2.5, -fx * (3.2 + imp01 * 3.8),
        0.18, 0xffffff
      );
      triggerSparks(x, y + 0.4, z, -fx, -fz, imp01, true, 24);
      triggerSparks(x, y + 0.8, z, fx, fz, imp01 * 0.8, false, 10);
      if (emitEvents) recordEvent("lamp", imp01, x, y, z);
    } else if (kind === CK_SIGNAL) {
      spawnDynamicProp(
        GEO_SIGNAL, x, y + 3.3, z, rotY,
        fx * launch * 0.65 + rx * (rand01() - 0.5) * 2.4,
        2.2 + imp01 * 2.6,
        fz * launch * 0.65 + rz * (rand01() - 0.5) * 2.4,
        fz * (2.6 + imp01 * 3.2), (rand01() - 0.5) * 2.0, -fx * (2.6 + imp01 * 3.2),
        0.22, 0xffffff
      );
      triggerSparks(x, y + 0.5, z, -fx, -fz, Math.min(1.0, imp01 + 0.15), true, 28);
      if (emitEvents) recordEvent("lamp", Math.min(1.0, imp01 + 0.12), x, y, z);
    } else if (kind === CK_LINKNYC) {
      spawnDynamicProp(
        GEO_LINKNYC, x, y + 1.42, z, rotY,
        fx * launch * 0.72 + rx * (rand01() - 0.5) * 2.5,
        2.8 + imp01 * 3.0,
        fz * launch * 0.72 + rz * (rand01() - 0.5) * 2.5,
        (rand01() - 0.5) * 7, (rand01() - 0.5) * 6, (rand01() - 0.5) * 7,
        0.18, 0xffffff
      );
      triggerSparks(x, y + 1.2, z, -fx, -fz, imp01, true, 22);
      spawnDebrisBurst(x, y + 1.4, z, impVx, impVz, 12, "glass", 0xaee8ff);
      if (emitEvents) recordEvent("lamp", imp01, x, y, z);
    } else if (kind === CK_MAILBOX) {
      // Split granite planter + USPS mailbox flying apart!
      spawnDynamicProp(
        GEO_MAILBOX, x + rx * 0.45, y + 0.62, z + rz * 0.45, rotY,
        fx * launch * 0.88 + rx * 2.8,
        3.6 + imp01 * 3.8,
        fz * launch * 0.88 + rz * 2.8,
        (rand01() - 0.5) * 11, (rand01() - 0.5) * 9, (rand01() - 0.5) * 11,
        0.28, 0xffffff
      );
      spawnDynamicProp(
        GEO_PLANTER, x - rx * 0.35, y + 0.48, z - rz * 0.35, rotY,
        fx * launch * 0.55 - rx * 2.2,
        2.2 + imp01 * 2.2,
        fz * launch * 0.55 - rz * 2.2,
        (rand01() - 0.5) * 6, (rand01() - 0.5) * 5, (rand01() - 0.5) * 6,
        0.34, 0xffffff
      );
      spawnDebrisBurst(x, y + 0.8, z, impVx, impVz, 10, "leaf", 0x4b823f);
      if (emitEvents) recordEvent("trash", imp01, x, y, z);
    } else if (kind === CK_PARKNYC) {
      spawnDynamicProp(
        GEO_PARKNYC, x - rx * 0.25, y + 0.80, z - rz * 0.25, rotY,
        fx * launch * 0.85 - rx * 2.0,
        3.4 + imp01 * 3.5,
        fz * launch * 0.85 - rz * 2.0,
        (rand01() - 0.5) * 10, (rand01() - 0.5) * 8, (rand01() - 0.5) * 10,
        0.20, 0xffffff
      );
      spawnDynamicProp(
        GEO_TRASH, x + rx * 0.42, y + 0.42, z + rz * 0.42, rotY,
        fx * launch * 1.05 + rx * 3.4,
        4.2 + imp01 * 4.5,
        fz * launch * 1.05 + rz * 3.4,
        (rand01() - 0.5) * 15, (rand01() - 0.5) * 12, (rand01() - 0.5) * 15,
        0.22, 0xffffff
      );
      triggerSparks(x, y + 0.7, z, -fx, -fz, imp01 * 0.65, false, 10);
      if (emitEvents) recordEvent("trash", imp01, x, y, z);
    } else if (kind === CK_CITIBIKE) {
      // Scatter 3 royal-blue Citi Bikes radially!
      for (let b = -1; b <= 1; b++) {
        const bx = x + rx * (b * 1.25);
        const bz = z + rz * (b * 1.25);
        spawnDynamicProp(
          GEO_CITIBIKE, bx, y + 0.52, bz, rotY + b * 0.3,
          fx * launch * (0.85 + rand01() * 0.35) + rx * (b * 3.2 + (rand01() - 0.5) * 2.0),
          3.5 + rand01() * 4.2,
          fz * launch * (0.85 + rand01() * 0.35) + rz * (b * 3.2 + (rand01() - 0.5) * 2.0),
          (rand01() - 0.5) * 12, (rand01() - 0.5) * 10, (rand01() - 0.5) * 12,
          0.16, 0xffffff
        );
      }
      triggerSparks(x, y + 0.5, z, -fx, -fz, imp01 * 0.85, false, 16);
      if (emitEvents) recordEvent("trash", imp01, x, y, z);
    } else if (kind === CK_STEAMVENT) {
      spawnDynamicProp(
        GEO_STEAM_CHIMNEY, x, y + 1.50, z, rotY,
        fx * launch * 0.90 + rx * (rand01() - 0.5) * 3.0,
        4.0 + imp01 * 4.5,
        fz * launch * 0.90 + rz * (rand01() - 0.5) * 3.0,
        (rand01() - 0.5) * 10, (rand01() - 0.5) * 8, (rand01() - 0.5) * 10,
        0.22, 0xffffff
      );
      triggerSparks(x, y + 0.6, z, -fx, -fz, imp01 * 0.7, false, 12);
      if (emitEvents) recordEvent("trash", imp01, x, y, z);
    } else if (kind === CK_CAFE) {
      // Explosive 4-piece sidewalk cafe scatter: table + chair + spinning colored umbrella + trash basket!
      spawnDynamicProp(
        GEO_CAFE_TABLE, x, y + 0.45, z, rotY,
        fx * launch * 0.95 + rx * 1.8, 3.6 + imp01 * 3.4, fz * launch * 0.95 + rz * 1.8,
        (rand01() - 0.5) * 12, (rand01() - 0.5) * 9, (rand01() - 0.5) * 12,
        0.24, 0xffffff
      );
      spawnDynamicProp(
        GEO_CAFE_CHAIR, x - rx * 0.6, y + 0.42, z - rz * 0.6, rotY,
        fx * launch * 1.12 - rx * 3.4, 4.4 + imp01 * 4.2, fz * launch * 1.12 - rz * 3.4,
        (rand01() - 0.5) * 15, (rand01() - 0.5) * 12, (rand01() - 0.5) * 15,
        0.22, 0xffffff
      );
      spawnDynamicProp(
        GEO_CAFE_UMBRELLA, x, y + 1.40, z, rotY,
        fx * launch * 0.75 + rx * (rand01() - 0.5) * 3.5, 5.4 + imp01 * 4.8, fz * launch * 0.75 + rz * (rand01() - 0.5) * 3.5,
        (rand01() - 0.5) * 9, 8.5, (rand01() - 0.5) * 9,
        0.28, colorHex
      );
      spawnDynamicProp(
        GEO_TRASH, x + rx * 0.5, y + 0.42, z + rz * 0.5, rotY,
        fx * launch * 1.08 + rx * 2.8, 4.1 + imp01 * 3.8, fz * launch * 1.08 + rz * 2.8,
        (rand01() - 0.5) * 14, (rand01() - 0.5) * 12, (rand01() - 0.5) * 14,
        0.22, 0xffffff
      );
      spawnDebrisBurst(x, y + 0.85, z, impVx, impVz, 12, "debris", colorHex);
      if (emitEvents) recordEvent("trash", imp01, x, y, z);
    }
  }

  // --------------------------------------------------------------------------
  // E. PUBLIC COLLIDER REGISTRATION API
  // --------------------------------------------------------------------------

  function registerStreetProps(propData, furnitureSys = null) {
    if (furnitureSys) registeredFurnitureSystems.add(furnitureSys);
    if (!Array.isArray(propData) || propData.length === 0) return 0;

    let added = 0;
    for (let i = 0; i < propData.length; i++) {
      const p = propData[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      const rotY = Number.isFinite(p.rotY) ? p.rotY : 0;
      const dirX = Math.sin(rotY);
      const dirZ = Math.cos(rotY);
      const sub = p.subKind || "";
      const colorHex = Number.isFinite(p.colorHex) ? p.colorHex : 0xffffff;

      let ck = CK_SOLID_ENTRANCE;
      let flags = 0;
      let mass = Number.isFinite(p.mass) ? p.mass : 120;
      let halfW = Number.isFinite(p.halfW) ? p.halfW : Number.isFinite(p.radius) ? p.radius : 0.4;
      let halfL = Number.isFinite(p.halfL) ? p.halfL : halfW;

      if (p.isObb) flags |= FLAG_OBB;

      if (sub === "lamp" || p.kind === 0) {
        ck = CK_LAMP; flags |= FLAG_TIER1_BREAKABLE;
      } else if (sub === "signal" || p.kind === 1) {
        ck = CK_SIGNAL; flags |= FLAG_TIER1_BREAKABLE;
      } else if (sub === "avenue_tree" || p.kind === 2) {
        ck = CK_AVENUE_TREE; flags |= FLAG_TIER2_SOLID; mass = 90000;
      } else if (sub === "subway" || p.kind === 3) {
        ck = CK_SUBWAY; flags |= FLAG_TIER2_SOLID | FLAG_OBB; mass = 90000;
      } else if (sub === "hydrant" || p.kind === 4) {
        ck = CK_HYDRANT; flags |= FLAG_TIER1_BREAKABLE;
      } else if (sub === "bus_shelter" || p.kind === 5) {
        ck = CK_BUS_SHELTER; flags |= FLAG_TIER2_SOLID | FLAG_OBB;
        if (p.shatterGlass || (p.meshes && p.meshes.length > 0)) flags |= FLAG_SHATTER_GLASS;
        mass = 90000;
      } else if (sub === "mailbox") {
        ck = CK_MAILBOX; flags |= FLAG_TIER1_BREAKABLE | FLAG_OBB;
      } else if (sub === "linknyc") {
        ck = CK_LINKNYC; flags |= FLAG_TIER1_BREAKABLE | FLAG_OBB;
      } else if (sub === "parknyc") {
        ck = CK_PARKNYC; flags |= FLAG_TIER1_BREAKABLE | FLAG_OBB;
      } else if (sub === "citibike" || p.kind === 8) {
        ck = CK_CITIBIKE; flags |= FLAG_TIER1_BREAKABLE | FLAG_OBB;
      } else if (sub === "steamvent" || p.kind === 9) {
        ck = CK_STEAMVENT; flags |= FLAG_TIER1_BREAKABLE;
      } else if (sub === "cafe" || p.kind === 15) {
        ck = CK_CAFE; flags |= FLAG_TIER1_BREAKABLE | FLAG_OBB;
      } else if (sub === "cellar" || p.kind === 14) {
        ck = CK_CELLAR; flags |= FLAG_GROUND_BUMP | FLAG_OBB;
      } else {
        // Tier 2 solid entrances (revolving doors, brownstone stoops, doorman stanchions)
        ck = CK_SOLID_ENTRANCE;
        flags |= FLAG_TIER2_SOLID;
        mass = 90000;
      }

      let metaIdx = -1;
      if (
        (flags & (FLAG_TIER1_BREAKABLE | FLAG_SHATTER_GLASS)) &&
        (p.meshes || p.mesh)
      ) {
        metaIdx = propRefs.length;
        propRefs.push({
          furnitureSys,
          meshes: p.meshes || null,
          instanceId: Number.isFinite(p.instanceId) ? p.instanceId : -1,
          mesh: p.mesh || null,
          vStart: p.vStart | 0,
          vCount: p.vCount | 0,
          glowMesh: p.glowMesh || null,
          gStart: p.gStart | 0,
          gCount: p.gCount | 0,
          parkedIdx: -1,
          isSuv: false,
          pitch: 0,
          colorR: NaN,
          colorG: NaN,
          colorB: NaN,
        });
      }

      if (addCollider(p.x, p.y, p.y, p.z, dirX, dirZ, halfW, halfL, mass, ck, flags, colorHex, metaIdx) >= 0) {
        added++;
      }
    }
    return added;
  }

  function registerParkedCars(parkedData, furnitureSys = null) {
    if (furnitureSys) registeredFurnitureSystems.add(furnitureSys);
    if (!Array.isArray(parkedData) || parkedData.length === 0) return 0;

    let added = 0;
    for (let i = 0; i < parkedData.length; i++) {
      const pc = parkedData[i];
      if (!pc || !Number.isFinite(pc.x) || !Number.isFinite(pc.y) || !Number.isFinite(pc.z)) continue;
      const dirX = Number.isFinite(pc.dirX) ? pc.dirX : Math.sin(pc.rotY || 0);
      const dirZ = Number.isFinite(pc.dirZ) ? pc.dirZ : Math.cos(pc.rotY || 0);
      const halfL = Number.isFinite(pc.halfLen) ? pc.halfLen : pc.isSuv ? 2.28 : 2.20;
      const halfW = Number.isFinite(pc.halfWidth) ? pc.halfWidth : pc.isSuv ? 0.96 : 0.93;
      const mass = pc.isSuv ? 2250 : 1620;
      const colorHex = Number.isFinite(pc.colorHex) ? pc.colorHex : 0x222730;

      const metaIdx = propRefs.length;
      propRefs.push({
        furnitureSys,
        meshes: null,
        instanceId: -1,
        mesh: pc.mesh || null,
        vStart: pc.vStart | 0,
        vCount: pc.vCount | 0,
        glowMesh: null,
        gStart: 0,
        gCount: 0,
        parkedIdx: Number.isFinite(pc.id) ? pc.id : i,
        isSuv: !!pc.isSuv,
        pitch: Number.isFinite(pc.pitch) ? pc.pitch : 0,
        colorR: Number.isFinite(pc.colorR) ? pc.colorR : NaN,
        colorG: Number.isFinite(pc.colorG) ? pc.colorG : NaN,
        colorB: Number.isFinite(pc.colorB) ? pc.colorB : NaN,
      });

      if (
        addCollider(
          pc.x, pc.y, pc.y, pc.z,
          dirX, dirZ, halfW, halfL, mass,
          CK_PARKED_CAR, FLAG_OBB | FLAG_TIER3_PARKED, colorHex, metaIdx
        ) >= 0
      ) {
        added++;
      }
    }
    return added;
  }

  function registerTreeTrunks(trunkCoords) {
    if (!trunkCoords) return 0;
    let added = 0;

    if (ArrayBuffer.isView(trunkCoords)) {
      const n = Math.floor(trunkCoords.length / 4);
      if (colCount + n > colCap) growColliders(colCount + n);
      if (entryCount + n > entryCap) growEntries(entryCount + n);
      for (let i = 0; i < n; i++) {
        const b = i * 4;
        const x = trunkCoords[b];
        const y = trunkCoords[b + 1];
        const z = trunkCoords[b + 2];
        const r = trunkCoords[b + 3];
        const rad = Number.isFinite(r) && r > 0.15 ? r : 0.45;
        if (addCollider(x, y, y, z, 0, 1, rad, rad, 90000, CK_PARK_TREE, FLAG_TIER2_SOLID, 0x3f7834, -1) >= 0) {
          added++;
        }
      }
      return added;
    }

    if (Array.isArray(trunkCoords)) {
      for (let i = 0; i < trunkCoords.length; i++) {
        const t = trunkCoords[i];
        if (!t) continue;
        const rad = Number.isFinite(t.r) ? t.r : Number.isFinite(t.radius) ? t.radius : 0.45;
        if (addCollider(t.x, t.y, t.y, t.z, 0, 1, rad, rad, 90000, CK_PARK_TREE, FLAG_TIER2_SOLID, 0x3f7834, -1) >= 0) {
          added++;
        }
      }
    }
    return added;
  }

  function registerSolidPiers(pierList) {
    if (!Array.isArray(pierList) || pierList.length === 0) return 0;
    let added = 0;
    for (let i = 0; i < pierList.length; i++) {
      const p = pierList[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const yMin = Number.isFinite(p.yMin) ? p.yMin : Number.isFinite(p.y) ? p.y : -5.0;
      const yMax = Number.isFinite(p.yMax) ? p.yMax : yMin + 12.0;
      const isObb = Number.isFinite(p.halfW) && Number.isFinite(p.halfL) && p.halfW > 0 && p.halfL > 0;
      const hw = isObb ? p.halfW : Number.isFinite(p.radius) && p.radius > 0 ? p.radius : 0.85;
      const hl = isObb ? p.halfL : hw;
      let dX = Number.isFinite(p.dirX) ? p.dirX : 0;
      let dZ = Number.isFinite(p.dirZ) ? p.dirZ : 1;
      const dl = Math.hypot(dX, dZ);
      if (dl > 1e-4) { dX /= dl; dZ /= dl; } else { dX = 0; dZ = 1; }
      const flags = FLAG_TIER2_SOLID | (isObb ? FLAG_OBB : 0);
      if (addCollider(p.x, yMin, yMax, p.z, dX, dZ, hw, hl, 500000, CK_PIER, flags, 0x777777, -1) >= 0) {
        added++;
      }
    }
    return added;
  }

  // --------------------------------------------------------------------------
  // F. ZERO-ALLOCATION PLAYER CAR COLLISION (`collidePlayerCar(carState)`)
  // --------------------------------------------------------------------------

  function collidePlayerCar(carState) {
    const t0 = enableProfile && typeof performance !== "undefined" ? performance.now() : 0;

    _collideOut.hit = false;
    _collideOut.pushX = 0;
    _collideOut.pushZ = 0;
    _collideOut.nx = 0;
    _collideOut.nz = 0;
    _collideOut.speedScale = 1.0;
    _collideOut.impactIntensity = 0;
    _collideOut.shake = 0;
    _collideOut.shakeIntensity = 0;
    _collideOut.materialType = "";
    _collideOut.eventCount = 0;
    if (_collideOut.events.length !== 0) _collideOut.events.length = 0;
    _collideOut.hitEvent = null;

    if (!carState || carState.active === false) return _collideOut;

    const px = Number.isFinite(carState.x) ? carState.x : carState.pos && Number.isFinite(carState.pos.x) ? carState.pos.x : NaN;
    const py = Number.isFinite(carState.y) ? carState.y : carState.pos && Number.isFinite(carState.pos.y) ? carState.pos.y : NaN;
    const pz = Number.isFinite(carState.z) ? carState.z : carState.pos && Number.isFinite(carState.pos.z) ? carState.pos.z : NaN;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return _collideOut;

    const carY = Number.isFinite(py) ? py : sampleGroundY(px, pz, 2.5);
    let dX = 0, dZ = 1;
    if (Number.isFinite(carState.dirX) && Number.isFinite(carState.dirZ)) {
      const dl = Math.hypot(carState.dirX, carState.dirZ);
      if (dl > 1e-4) { dX = carState.dirX / dl; dZ = carState.dirZ / dl; }
    } else if (Number.isFinite(carState.headingRad)) {
      dX = Math.sin(carState.headingRad);
      dZ = Math.cos(carState.headingRad);
    } else if (Number.isFinite(carState.yaw)) {
      dX = Math.sin(carState.yaw);
      dZ = Math.cos(carState.yaw);
    }

    const carSpd = Number.isFinite(carState.speed)
      ? Math.abs(carState.speed)
      : Number.isFinite(carState.vx) && Number.isFinite(carState.vz)
      ? Math.hypot(carState.vx, carState.vz)
      : 0;
    const carVx = Number.isFinite(carState.vx) ? carState.vx : dX * carSpd;
    const carVz = Number.isFinite(carState.vz) ? carState.vz : dZ * carSpd;
    const carHL = Number.isFinite(carState.halfLen) ? carState.halfLen : 2.35;
    const carHW = Number.isFinite(carState.halfWidth) ? carState.halfWidth : 0.98;
    const carMass = Number.isFinite(carState.mass) && carState.mass > 200 ? carState.mass : 1750;

    queryStamp++;
    if (queryStamp >= 0xfffffff0) {
      colVisitStamp.fill(0);
      queryStamp = 1;
    }

    let totalPushX = 0;
    let totalPushZ = 0;
    let minSpeedScale = 1.0;
    let maxImpact = 0;
    let maxShake = 0;
    let solidHitAny = false;

    // 1) Fast 3x3 cell scan over unified 16,384-bucket static spatial hash (~0.03ms, 0 GC!)
    const gcx = Math.floor(px * INV_CELL);
    const gcz = Math.floor(pz * INV_CELL);

    for (let ox = -1; ox <= 1; ox++) {
      const hx = Math.imul(gcx + ox, 73856093);
      for (let oz = -1; oz <= 1; oz++) {
        let eIdx = cellHead[(hx ^ Math.imul(gcz + oz, 19349663)) & HASH_MASK];
        while (eIdx !== -1) {
          const ci = entryColIdx[eIdx];
          eIdx = entryNext[eIdx];

          if (colVisitStamp[ci] === queryStamp) continue;
          colVisitStamp[ci] = queryStamp;

          const flags = colFlags[ci];
          if (flags & FLAG_BROKEN) continue;

          // Strict Multi-Level Vertical Isolation Guard (Agents.md Guardrail #2!)
          const yBot = colY[ci];
          const yTop = colYTop[ci];
          if (yTop > yBot + 0.2) {
            // Tall viaduct pier / bridge tower: only collide if car is underneath/along the pier shaft, NEVER above deck!
            if (carY < yBot - 1.5 || carY > yTop - 0.5) continue;
          } else {
            const dy = yBot - carY;
            if (dy > VERT_ISOLATION_M || dy < -VERT_ISOLATION_M) continue;
          }

          const oxPos = colX[ci];
          const ozPos = colZ[ci];
          const hw = colHalfW[ci];
          const hl = colHalfL[ci];

          // Broad-phase circle reject before exact SAT OBB / Circle MTV
          const reach = carHL + (hw > hl ? hw : hl) + 0.55;
          const bdx = px - oxPos;
          const bdz = pz - ozPos;
          if (bdx * bdx + bdz * bdz > reach * reach) continue;

          let overlapped = false;
          if (flags & FLAG_OBB) {
            overlapped = obbOverlapMTV2D(
              px, pz, dX, dZ, carHL, carHW,
              oxPos, ozPos, colDirX[ci], colDirZ[ci], hl, hw,
              0.04, _mtv
            );
          } else {
            overlapped = obbCircleMTV2D(
              px, pz, dX, dZ, carHL, carHW,
              oxPos, ozPos, hw, _mtv
            );
          }
          if (!overlapped) continue;

          const kind = colKind[ci];
          const mtvNx = _mtv.nx;
          const mtvNz = _mtv.nz;
          const depth = _mtv.depth;

          // --- Tier 4 Low Ground Bump (Bilco Steel Cellar Hatch) ---
          if (flags & FLAG_GROUND_BUMP) {
            if (carSpd > 2.2) {
              const rattle = Math.min(0.45, carSpd * 0.02);
              if (rattle > maxShake) maxShake = rattle;
              if (rattle * 0.6 > maxImpact) maxImpact = rattle * 0.6;
              recordEvent("cellar", rattle, oxPos, yBot, ozPos);
            }
            continue;
          }

          // --- Tier 1 Breakable / Knockable Street Props ---
          if (flags & FLAG_TIER1_BREAKABLE) {
            const propMass = colMass[ci] || 120;
            const breakThreshold = propMass >= 220 ? 3.8 : propMass >= 150 ? 2.6 : 1.6;
            const momentumFactor = carSpd * (carMass / 1600.0);
            if (momentumFactor >= breakThreshold) {
              destroyTier1Prop(ci, carVx, carVz, carSpd, true);
              const recoilRatio = Math.min(0.28, propMass / (carMass + propMass));
              const spScale = Math.max(0.76, 1.0 - recoilRatio * 1.15);
              if (spScale < minSpeedScale) minSpeedScale = spScale;
              const imp01 = Math.max(0.20, Math.min(0.85, (carSpd / 20.0) * (0.45 + recoilRatio * 2.2)));
              if (imp01 > maxImpact) maxImpact = imp01;
              const shk = Math.min(0.65, imp01 * 0.72);
              if (shk > maxShake) maxShake = shk;
            } else {
              // Gentle bump below breakaway threshold -> solid nudge!
              totalPushX += mtvNx * depth;
              totalPushZ += mtvNz * depth;
              solidHitAny = true;
              const imp01 = Math.max(0.10, Math.min(0.35, carSpd / 12.0));
              if (imp01 > maxImpact) maxImpact = imp01;
              if (0.82 < minSpeedScale) minSpeedScale = 0.82;
              if (imp01 * 0.4 > maxShake) maxShake = imp01 * 0.4;
              recordEvent(kind === CK_LAMP || kind === CK_SIGNAL || kind === CK_LINKNYC ? "lamp" : "trash", imp01, oxPos, yBot, ozPos);
            }
            continue;
          }

          // --- Tier 3 Knockable Sliding Curbside Parked Cars ---
          if (flags & FLAG_TIER3_PARKED) {
            const parkedMass = colMass[ci] || 1620;
            const mRatio = Math.max(0.18, Math.min(0.82, carMass / (carMass + parkedMass)));
            if (carSpd >= 2.2) {
              promoteStaticParkedCar(ci, carVx, carVz, px, pz, carMass);
              totalPushX += mtvNx * depth * (1.0 - mRatio * 0.55);
              totalPushZ += mtvNz * depth * (1.0 - mRatio * 0.55);
              solidHitAny = true;
              const spScale = Math.max(0.45, 0.92 - (1.0 - mRatio) * 0.55);
              if (spScale < minSpeedScale) minSpeedScale = spScale;
              const imp01 = Math.max(0.28, Math.min(1.0, carSpd / 18.0));
              if (imp01 > maxImpact) maxImpact = imp01;
              const shk = Math.min(0.88, imp01 * 0.82);
              if (shk > maxShake) maxShake = shk;
              triggerSparks(0.5 * (px + oxPos), yBot + 0.55, 0.5 * (pz + ozPos), mtvNx, mtvNz, imp01, false, 18);
              recordEvent("parked", imp01, oxPos, yBot, ozPos);
            } else {
              totalPushX += mtvNx * depth;
              totalPushZ += mtvNz * depth;
              solidHitAny = true;
              if (0.72 < minSpeedScale) minSpeedScale = 0.72;
              const imp01 = Math.max(0.12, carSpd / 10.0);
              if (imp01 > maxImpact) maxImpact = imp01;
              recordEvent("parked", imp01, oxPos, yBot, ozPos);
            }
            continue;
          }

          // --- Tier 2 Solid Immovable Colliders (Trees, Bus Shelter Frames, Subway Stairs, Piers, Bridges) ---
          if (flags & FLAG_TIER2_SOLID) {
            totalPushX += mtvNx * depth;
            totalPushZ += mtvNz * depth;
            solidHitAny = true;

            const closing = -(carVx * mtvNx + carVz * mtvNz);
            const effSpd = closing > 0.5 ? closing : carSpd * 0.45;
            const imp01 = Math.max(0.14, Math.min(1.0, effSpd / 18.0));
            const spScale = Math.max(0.32, 0.88 - imp01 * 0.52);
            if (spScale < minSpeedScale) minSpeedScale = spScale;
            if (imp01 > maxImpact) maxImpact = imp01;
            const shk = Math.min(1.0, imp01 * 0.95);
            if (shk > maxShake) maxShake = shk;

            // Bus-shelter hybrid: shatter tempered glass panels on impact while steel frame stays solid!
            if ((flags & FLAG_SHATTER_GLASS) && !(flags & FLAG_GLASS_BROKEN) && carSpd >= 2.4) {
              colFlags[ci] |= FLAG_GLASS_BROKEN;
              hideStaticRef(colMetaIdx[ci]);
              spawnDebrisBurst(oxPos, yBot + 1.25, ozPos, carVx, carVz, 22, "glass", 0xaee8ff);
              triggerSparks(0.5 * (px + oxPos), yBot + 0.8, 0.5 * (pz + ozPos), mtvNx, mtvNz, imp01 * 0.8, false, 12);
              recordEvent("glass", Math.min(1.0, imp01 + 0.15), oxPos, yBot, ozPos);
            } else if (kind === CK_BUS_SHELTER) {
              // Post-shatter or low-speed contact with bus-shelter steel frame: keep solid bounce + sparks without emitting 'pier'!
              if (carSpd >= 3.2) {
                triggerSparks(0.5 * (px + oxPos), yBot + 0.65, 0.5 * (pz + ozPos), mtvNx, mtvNz, imp01 * 0.75, false, 12);
              }
            } else if (kind === CK_PARK_TREE || kind === CK_AVENUE_TREE) {
              if (carSpd >= 3.0) {
                spawnDebrisBurst(oxPos, yBot + 0.6, ozPos, carVx, carVz, 16, "leaf", colColor[ci] || 0x447838);
              }
              if (carSpd >= 5.0) {
                triggerSparks(0.5 * (px + oxPos), yBot + 0.65, 0.5 * (pz + ozPos), mtvNx, mtvNz, imp01 * 0.55, false, 8);
              }
              recordEvent("tree", imp01, oxPos, yBot, ozPos);
            } else {
              if (carSpd >= 3.2) {
                triggerSparks(0.5 * (px + oxPos), yBot + 0.65, 0.5 * (pz + ozPos), mtvNx, mtvNz, imp01, false, 16);
              }
              recordEvent("pier", imp01, oxPos, yBot, ozPos);
            }
          }
        }
      }
    }

    // 2) Player car <-> Active Dynamic Sliding Parked Cars (can keep ramming / chaining them!)
    if (activeSlidingCars > 0) {
      for (let i = 0; i < MAX_SLIDING_CARS; i++) {
        if (!scActive[i]) continue;
        const dy = scY[i] - carY;
        if (dy > VERT_ISOLATION_M || dy < -VERT_ISOLATION_M) continue;
        const sDirX = Math.sin(scYaw[i]);
        const sDirZ = Math.cos(scYaw[i]);
        if (
          obbOverlapMTV2D(
            px, pz, dX, dZ, carHL, carHW,
            scX[i], scZ[i], sDirX, sDirZ, scHalfLen[i], scHalfW[i],
            0.05, _mtv
          )
        ) {
          const mtvNx = _mtv.nx;
          const mtvNz = _mtv.nz;
          const depth = _mtv.depth;
          const mRatio = Math.max(0.18, Math.min(0.82, carMass / (carMass + scMass[i])));

          totalPushX += mtvNx * depth * (1.0 - mRatio * 0.55);
          totalPushZ += mtvNz * depth * (1.0 - mRatio * 0.55);
          scX[i] -= mtvNx * depth * mRatio * 0.85;
          scZ[i] -= mtvNz * depth * mRatio * 0.85;

          const relVx = carVx - scVx[i];
          const relVz = carVz - scVz[i];
          const closing = -(relVx * mtvNx + relVz * mtvNz);
          if (closing > 0.4 || carSpd > 2.0) {
            const kick = Math.max(closing, carSpd * 0.55) * mRatio * 1.05;
            scVx[i] -= mtvNx * kick;
            scVz[i] -= mtvNz * kick;
            const nSpd = Math.hypot(scVx[i], scVz[i]);
            if (nSpd > 20.0) {
              const s = 20.0 / nSpd;
              scVx[i] *= s;
              scVz[i] *= s;
            }
            const rX = px - scX[i];
            const rZ = pz - scZ[i];
            scYawVel[i] = Math.max(-5.5, Math.min(5.5, scYawVel[i] + (rZ * (-mtvNx) - rX * (-mtvNz)) * kick * 0.16));
            scSettled[i] = 0;
          }

          solidHitAny = true;
          const imp01 = Math.max(0.18, Math.min(0.95, Math.max(closing, carSpd * 0.5) / 18.0));
          if (imp01 > maxImpact) maxImpact = imp01;
          if (imp01 * 0.72 > maxShake) maxShake = imp01 * 0.72;
          const spScale = Math.max(0.55, 0.94 - (1.0 - mRatio) * 0.40);
          if (spScale < minSpeedScale) minSpeedScale = spScale;
          if (imp01 > 0.25) {
            triggerSparks(0.5 * (px + scX[i]), carY + 0.55, 0.5 * (pz + scZ[i]), mtvNx, mtvNz, imp01 * 0.8, false, 12);
            recordEvent("parked", imp01, scX[i], scY[i], scZ[i]);
          }
        }
      }
    }

    if (solidHitAny || _collideOut.eventCount > 0) {
      const pushLen = Math.hypot(totalPushX, totalPushZ);
      _collideOut.hit = true;
      _collideOut.pushX = totalPushX;
      _collideOut.pushZ = totalPushZ;
      _collideOut.nx = pushLen > 1e-5 ? totalPushX / pushLen : 0;
      _collideOut.nz = pushLen > 1e-5 ? totalPushZ / pushLen : 0;
      _collideOut.speedScale = minSpeedScale;
      _collideOut.impactIntensity = maxImpact;
      _collideOut.shake = maxShake;
      _collideOut.shakeIntensity = maxShake;
    }

    if (_collideOut.events.length !== _collideOut.eventCount) {
      _collideOut.events.length = _collideOut.eventCount;
    }
    if (enableProfile && typeof performance !== "undefined") {
      lastCollideMs = performance.now() - t0;
    }
    return _collideOut;
  }

  // --------------------------------------------------------------------------
  // G. FIXED-TIMESTEP SIMULATION UPDATE (`step(dt, elapsed)`, ZERO GC!)
  // --------------------------------------------------------------------------

  function stepSlidingCarChainCollisions(i, sDirX, sDirZ) {
    const cx = scX[i];
    const cy = scY[i];
    const cz = scZ[i];
    const spd = Math.hypot(scVx[i], scVz[i]);
    if (spd < 1.2) return;

    // Chain collision vs other active sliding parked cars
    for (let j = i + 1; j < MAX_SLIDING_CARS; j++) {
      if (!scActive[j]) continue;
      if (Math.abs(scY[j] - cy) > VERT_ISOLATION_M) continue;
      const oDirX = Math.sin(scYaw[j]);
      const oDirZ = Math.cos(scYaw[j]);
      if (
        obbOverlapMTV2D(
          cx, cz, sDirX, sDirZ, scHalfLen[i], scHalfW[i],
          scX[j], scZ[j], oDirX, oDirZ, scHalfLen[j], scHalfW[j],
          0.02, _mtv
        )
      ) {
        const halfD = _mtv.depth * 0.52;
        scX[i] += _mtv.nx * halfD;
        scZ[i] += _mtv.nz * halfD;
        scX[j] -= _mtv.nx * halfD;
        scZ[j] -= _mtv.nz * halfD;
        const rvx = scVx[i] - scVx[j];
        const rvz = scVz[i] - scVz[j];
        const vn = rvx * _mtv.nx + rvz * _mtv.nz;
        if (vn < 0) {
          const jImp = -0.82 * vn;
          scVx[i] += _mtv.nx * jImp;
          scVz[i] += _mtv.nz * jImp;
          scVx[j] -= _mtv.nx * jImp;
          scVz[j] -= _mtv.nz * jImp;
          scSettled[j] = 0;
        }
      }
    }

    // Chain collision vs static spatial hash (knocking over nearby hydrants/lamps/neighbor parked cars or bouncing off trees/piers!)
    queryStamp++;
    if (queryStamp >= 0xfffffff0) {
      colVisitStamp.fill(0);
      queryStamp = 1;
    }
    const gcx = Math.floor(cx * INV_CELL);
    const gcz = Math.floor(cz * INV_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      const hx = Math.imul(gcx + ox, 73856093);
      for (let oz = -1; oz <= 1; oz++) {
        let eIdx = cellHead[(hx ^ Math.imul(gcz + oz, 19349663)) & HASH_MASK];
        while (eIdx !== -1) {
          const ci = entryColIdx[eIdx];
          eIdx = entryNext[eIdx];
          if (colVisitStamp[ci] === queryStamp) continue;
          colVisitStamp[ci] = queryStamp;
          const flags = colFlags[ci];
          if (flags & (FLAG_BROKEN | FLAG_GROUND_BUMP)) continue;
          if (Math.abs(colY[ci] - cy) > VERT_ISOLATION_M) continue;

          const hw = colHalfW[ci];
          const hl = colHalfL[ci];
          const reach = scHalfLen[i] + (hw > hl ? hw : hl) + 0.35;
          const bdx = cx - colX[ci];
          const bdz = cz - colZ[ci];
          if (bdx * bdx + bdz * bdz > reach * reach) continue;

          const hit = (flags & FLAG_OBB)
            ? obbOverlapMTV2D(cx, cz, sDirX, sDirZ, scHalfLen[i], scHalfW[i], colX[ci], colZ[ci], colDirX[ci], colDirZ[ci], hl, hw, 0.02, _mtv)
            : obbCircleMTV2D(cx, cz, sDirX, sDirZ, scHalfLen[i], scHalfW[i], colX[ci], colZ[ci], hw, _mtv);
          if (!hit) continue;

          if (flags & FLAG_TIER1_BREAKABLE) {
            if (spd > 2.6) {
              destroyTier1Prop(ci, scVx[i], scVz[i], spd, false);
              scVx[i] *= 0.88;
              scVz[i] *= 0.88;
            }
          } else if (flags & FLAG_TIER3_PARKED) {
            if (spd > 3.2) {
              promoteStaticParkedCar(ci, scVx[i] * 0.85, scVz[i] * 0.85, cx, cz, scMass[i]);
              scX[i] += _mtv.nx * _mtv.depth * 0.6;
              scZ[i] += _mtv.nz * _mtv.depth * 0.6;
              scVx[i] *= 0.45;
              scVz[i] *= 0.45;
            } else {
              scX[i] += _mtv.nx * _mtv.depth;
              scZ[i] += _mtv.nz * _mtv.depth;
              scVx[i] *= -0.25;
              scVz[i] *= -0.25;
            }
          } else if (flags & FLAG_TIER2_SOLID) {
            scX[i] += _mtv.nx * _mtv.depth;
            scZ[i] += _mtv.nz * _mtv.depth;
            const vn = scVx[i] * _mtv.nx + scVz[i] * _mtv.nz;
            if (vn < 0) {
              scVx[i] -= 1.32 * vn * _mtv.nx;
              scVz[i] -= 1.32 * vn * _mtv.nz;
              scVx[i] *= 0.65;
              scVz[i] *= 0.65;
              scYawVel[i] *= 0.55;
            }
          }
        }
      }
    }
  }

  function step(dt = 1 / 60, elapsed = undefined) {
    const t0 = enableProfile && typeof performance !== "undefined" ? performance.now() : 0;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    if (Number.isFinite(elapsed) && elapsed >= 0) {
      simTime = elapsed;
    } else {
      simTime += safeDt;
    }
    sharedUniforms.uTime.value = simTime;

    // 1) Step dynamic knocked props rigid bodies (DC #1)
    if (activeDynamicProps > 0) {
      let liveCount = 0;
      for (let i = 0; i < MAX_DYN_PROPS; i++) {
        if (!dpActive[i]) continue;
        liveCount++;
        dpAge[i] += safeDt;
        if (dpSettled[i]) continue;

        dpVy[i] -= GRAVITY * safeDt;
        dpX[i] += dpVx[i] * safeDt;
        dpY[i] += dpVy[i] * safeDt;
        dpZ[i] += dpVz[i] * safeDt;
        dpRx[i] += dpAvx[i] * safeDt;
        dpRy[i] += dpAvy[i] * safeDt;
        dpRz[i] += dpAvz[i] * safeDt;

        const floorY = sampleGroundY(dpX[i], dpZ[i], dpY[i] - 0.5) + dpRestH[i];
        if (dpY[i] <= floorY) {
          dpY[i] = floorY;
          if (dpVy[i] < -1.4) {
            dpVy[i] = -dpVy[i] * 0.36;
            dpVx[i] *= 0.72;
            dpVz[i] *= 0.72;
            dpAvx[i] *= 0.65;
            dpAvy[i] *= 0.65;
            dpAvz[i] *= 0.65;
          } else {
            dpVy[i] = 0;
            const slideDrag = Math.exp(-safeDt * 6.5);
            dpVx[i] *= slideDrag;
            dpVz[i] *= slideDrag;
            dpAvx[i] *= slideDrag;
            dpAvy[i] *= slideDrag;
            dpAvz[i] *= slideDrag;
            // Tall poles lie flat when settled
            const gk = dpGeoKind[i];
            if (gk === GEO_LAMP || gk === GEO_SIGNAL || gk === GEO_LINKNYC || gk === GEO_STEAM_CHIMNEY) {
              const targetPitch = dpRx[i] >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
              dpRx[i] += (targetPitch - dpRx[i]) * Math.min(1.0, safeDt * 9.0);
              dpRz[i] *= Math.exp(-safeDt * 6.0);
            }
            if (
              dpVx[i] * dpVx[i] + dpVz[i] * dpVz[i] < 0.04 &&
              dpAvx[i] * dpAvx[i] + dpAvy[i] * dpAvy[i] + dpAvz[i] * dpAvz[i] < 0.06 &&
              dpAge[i] > 0.65
            ) {
              dpSettled[i] = 1;
              dpVx[i] = 0; dpVy[i] = 0; dpVz[i] = 0;
              dpAvx[i] = 0; dpAvy[i] = 0; dpAvz[i] = 0;
            }
          }
        }

        _tmpEuler.set(dpRx[i], dpRy[i], dpRz[i], "YXZ");
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpPos.set(dpX[i], dpY[i], dpZ[i]);
        _tmpScale.set(1, 1, 1);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        propBatchMesh.setMatrixAt(propInstIds[i], _tmpMat);
      }
      activeDynamicProps = liveCount;
      propBatchMesh.visible = liveCount > 0;
    }

    // 2) Step sliding curbside parked cars (DC #2)
    if (activeSlidingCars > 0) {
      let liveCars = 0;
      for (let i = 0; i < MAX_SLIDING_CARS; i++) {
        if (!scActive[i]) continue;
        liveCars++;
        scAge[i] += safeDt;
        if (scSettled[i]) continue;

        scX[i] += scVx[i] * safeDt;
        scZ[i] += scVz[i] * safeDt;
        scYaw[i] += scYawVel[i] * safeDt;

        // Anisotropic tire friction: sliding sideways scrubs speed faster than rolling straight!
        const sDirX = Math.sin(scYaw[i]);
        const sDirZ = Math.cos(scYaw[i]);
        const sRightX = -sDirZ;
        const sRightZ = sDirX;
        let vFwd = scVx[i] * sDirX + scVz[i] * sDirZ;
        let vLat = scVx[i] * sRightX + scVz[i] * sRightZ;
        vFwd *= Math.exp(-safeDt * 2.15);
        vLat *= Math.exp(-safeDt * 4.45);
        scVx[i] = sDirX * vFwd + sRightX * vLat;
        scVz[i] = sDirZ * vFwd + sRightZ * vLat;
        scYawVel[i] *= Math.exp(-safeDt * 3.1);

        // Chassis roll wobble spring-damper
        scRollVel[i] += (-scRoll[i] * 55.0 - scRollVel[i] * 9.0) * safeDt;
        scRoll[i] += scRollVel[i] * safeDt;

        // Chain collisions vs buildings/trees/props/other cars
        stepSlidingCarChainCollisions(i, sDirX, sDirZ);

        // Ground accurately on terrain + 0.28m
        scY[i] = sampleGroundY(scX[i], scZ[i], scY[i]);

        if (
          scVx[i] * scVx[i] + scVz[i] * scVz[i] < 0.03 &&
          Math.abs(scYawVel[i]) < 0.04 &&
          Math.abs(scRoll[i]) < 0.006 &&
          scAge[i] > 0.5
        ) {
          scSettled[i] = 1;
          scVx[i] = 0;
          scVz[i] = 0;
          scYawVel[i] = 0;
          scRoll[i] = 0;
          scRollVel[i] = 0;
        }

        _tmpEuler.set(scPitch[i], scYaw[i], scRoll[i], "YXZ");
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpPos.set(scX[i], scY[i], scZ[i]);
        _tmpScale.set(1, 1, 1);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        carBatchMesh.setMatrixAt(carInstIds[i], _tmpMat);
      }
      activeSlidingCars = liveCars;
      carBatchMesh.visible = liveCars > 0;
    }

    // 3) Expire finished 14s fire-hydrant water geysers (DC #3, 100% GPU animated!)
    if (activeGeysers > 0) {
      let liveG = 0;
      let dirtyG = false;
      for (let i = 0; i < MAX_GEYSERS; i++) {
        if (!geyserActive[i]) continue;
        if (simTime - geyserSpawnTime[i] >= 14.2) {
          geyserActive[i] = 0;
          const o = i * 16;
          geyserArr[o] = 0; geyserArr[o + 5] = 0; geyserArr[o + 10] = 0;
          geyserArr[o + 13] = -500;
          geyserInfoArr[i * 4 + 2] = 0;
          dirtyG = true;
        } else {
          liveG++;
        }
      }
      activeGeysers = liveG;
      if (dirtyG) {
        geyserMesh.instanceMatrix.needsUpdate = true;
        geyserInfoAttr.needsUpdate = true;
      }
      geyserMesh.visible = liveG > 0;
    }

    // 4) Step electric pole arcs & metal impact sparks (DC #4, 192 additive streaks, 0 GC!)
    if (activeSparks > 0) {
      let liveS = 0;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const life = spLife[i];
        if (life <= 0) continue;
        const nextLife = life - safeDt;
        spLife[i] = nextLife;
        const o = i * 16;
        if (nextLife <= 0) {
          sparkMatArr[o] = 0; sparkMatArr[o + 5] = 0; sparkMatArr[o + 10] = 0;
          sparkMatArr[o + 13] = -500;
          continue;
        }
        liveS++;
        const isElec = spElectric[i] !== 0;
        spVy[i] -= (isElec ? 6.5 : 18.5) * safeDt;
        if (isElec) {
          spVx[i] += (rand01() - 0.5) * 18.0 * safeDt;
          spVz[i] += (rand01() - 0.5) * 18.0 * safeDt;
        }
        spX[i] += spVx[i] * safeDt;
        spY[i] += spVy[i] * safeDt;
        spZ[i] += spVz[i] * safeDt;

        if (spY[i] < spFloorY[i]) {
          spY[i] = spFloorY[i];
          spVy[i] = -spVy[i] * 0.42;
          spVx[i] *= 0.72;
          spVz[i] *= 0.72;
        }

        // Velocity-stretched streak orientation directly into column-major Matrix4 (0 GC!)
        const vx = spVx[i], vy = spVy[i], vz = spVz[i];
        const vLen = Math.hypot(vx, vy, vz) || 1.0;
        const ux = vx / vLen, uy = vy / vLen, uz = vz / vLen;
        // Orthonormal side axis perpendicular to velocity
        let sx, sy, sz;
        if (Math.abs(uy) < 0.92) {
          sx = uz; sy = 0; sz = -ux;
        } else {
          sx = 1; sy = 0; sz = 0;
        }
        const sLen = Math.hypot(sx, sy, sz) || 1.0;
        sx /= sLen; sy /= sLen; sz /= sLen;
        const fx = uy * sz - uz * sy;
        const fy = uz * sx - ux * sz;
        const fz = ux * sy - uy * sx;

        const frac = nextLife / (spMaxLife[i] || 0.3);
        const streakLen = Math.min(1.65, (isElec ? 0.48 : 0.24) + vLen * (isElec ? 0.08 : 0.05)) * (0.4 + 0.6 * frac);
        const widthScale = (isElec ? 1.55 : 1.0) * (0.45 + 0.55 * frac);

        sparkMatArr[o] = sx * widthScale;     sparkMatArr[o + 1] = sy * widthScale;     sparkMatArr[o + 2] = sz * widthScale;     sparkMatArr[o + 3] = 0;
        sparkMatArr[o + 4] = ux * streakLen;  sparkMatArr[o + 5] = uy * streakLen;      sparkMatArr[o + 6] = uz * streakLen;      sparkMatArr[o + 7] = 0;
        sparkMatArr[o + 8] = fx;              sparkMatArr[o + 9] = fy;                  sparkMatArr[o + 10] = fz;                   sparkMatArr[o + 11] = 0;
        sparkMatArr[o + 12] = spX[i];         sparkMatArr[o + 13] = spY[i];             sparkMatArr[o + 14] = spZ[i];               sparkMatArr[o + 15] = 1;
      }
      activeSparks = liveS;
      sparkMesh.instanceMatrix.needsUpdate = true;
      sparkMesh.visible = liveS > 0;
    }

    // 5) Step shattered glass, fluttering tree leaves & cafe/trash debris shards (DC #5, 128 shards, 0 GC!)
    if (activeDebris > 0) {
      let liveD = 0;
      for (let i = 0; i < MAX_DEBRIS; i++) {
        const life = dbLife[i];
        if (life <= 0) continue;
        const nextLife = life - safeDt;
        dbLife[i] = nextLife;
        const o = i * 16;
        if (nextLife <= 0) {
          debrisMatArr[o] = 0; debrisMatArr[o + 5] = 0; debrisMatArr[o + 10] = 0;
          debrisMatArr[o + 13] = -500;
          continue;
        }
        liveD++;
        const isLeaf = dbLeaf[i] !== 0;
        if (isLeaf) {
          dbVy[i] = Math.max(-2.1, dbVy[i] - 4.2 * safeDt);
          const drag = Math.exp(-safeDt * 1.9);
          dbVx[i] = dbVx[i] * drag + Math.sin(simTime * 5.2 + i) * 1.4 * safeDt;
          dbVz[i] = dbVz[i] * drag + Math.cos(simTime * 4.7 + i * 1.3) * 1.4 * safeDt;
        } else {
          dbVy[i] -= GRAVITY * safeDt;
        }

        dbX[i] += dbVx[i] * safeDt;
        dbY[i] += dbVy[i] * safeDt;
        dbZ[i] += dbVz[i] * safeDt;
        dbRx[i] += dbAvx[i] * safeDt;
        dbRy[i] += dbAvy[i] * safeDt;
        dbRz[i] += dbAvz[i] * safeDt;

        if (dbY[i] <= dbFloorY[i] + 0.04) {
          dbY[i] = dbFloorY[i] + 0.04;
          if (!isLeaf && dbVy[i] < -1.2) {
            dbVy[i] = -dbVy[i] * 0.34;
            dbVx[i] *= 0.58;
            dbVz[i] *= 0.58;
          } else {
            dbVy[i] = 0;
            dbVx[i] *= Math.exp(-safeDt * 7.0);
            dbVz[i] *= Math.exp(-safeDt * 7.0);
            dbAvx[i] *= 0.82;
            dbAvy[i] *= 0.82;
            dbAvz[i] *= 0.82;
          }
        }

        const fadeOut = nextLife < 0.35 ? nextLife / 0.35 : 1.0;
        const sc = dbScale[i] * fadeOut;
        const cy = Math.cos(dbRy[i]), sy = Math.sin(dbRy[i]);
        const cx = Math.cos(dbRx[i]), sx = Math.sin(dbRx[i]);
        const cz = Math.cos(dbRz[i]), sz = Math.sin(dbRz[i]);

        debrisMatArr[o] = (cy * cz + sy * sx * sz) * sc;
        debrisMatArr[o + 1] = cx * sz * sc;
        debrisMatArr[o + 2] = (-sy * cz + cy * sx * sz) * sc;
        debrisMatArr[o + 3] = 0;
        debrisMatArr[o + 4] = (-cy * sz + sy * sx * cz) * sc;
        debrisMatArr[o + 5] = cx * cz * sc;
        debrisMatArr[o + 6] = (sy * sz + cy * sx * cz) * sc;
        debrisMatArr[o + 7] = 0;
        debrisMatArr[o + 8] = sy * cx * sc;
        debrisMatArr[o + 9] = -sx * sc;
        debrisMatArr[o + 10] = cy * cx * sc;
        debrisMatArr[o + 11] = 0;
        debrisMatArr[o + 12] = dbX[i];
        debrisMatArr[o + 13] = dbY[i];
        debrisMatArr[o + 14] = dbZ[i];
        debrisMatArr[o + 15] = 1;
      }
      activeDebris = liveD;
      debrisMesh.instanceMatrix.needsUpdate = true;
      debrisMesh.visible = liveD > 0;
    }

    if (enableProfile && typeof performance !== "undefined") {
      lastStepMs = performance.now() - t0;
    }
  }

  // --------------------------------------------------------------------------
  // H. RESET & CLEANUP
  // --------------------------------------------------------------------------

  function resetAllDestroyed() {
    for (let i = 0; i < colCount; i++) {
      colFlags[i] &= ~(FLAG_BROKEN | FLAG_GLASS_BROKEN);
    }
    brokenCount = 0;

    for (const fs of registeredFurnitureSystems) {
      if (fs && typeof fs.restoreAllHidden === "function") {
        fs.restoreAllHidden();
      }
    }

    for (let i = 0; i < MAX_DYN_PROPS; i++) {
      dpActive[i] = 0;
      dpSettled[i] = 0;
      dpAge[i] = 0;
      propBatchMesh.setVisibleAt(propInstIds[i], false);
    }
    activeDynamicProps = 0;
    propBatchMesh.visible = false;

    for (let i = 0; i < MAX_SLIDING_CARS; i++) {
      scActive[i] = 0;
      scSettled[i] = 0;
      scAge[i] = 0;
      carBatchMesh.setVisibleAt(carInstIds[i], false);
    }
    activeSlidingCars = 0;
    carBatchMesh.visible = false;

    for (let i = 0; i < MAX_GEYSERS; i++) {
      geyserActive[i] = 0;
      const o = i * 16;
      geyserArr[o] = 0; geyserArr[o + 5] = 0; geyserArr[o + 10] = 0;
      geyserArr[o + 13] = -500;
      geyserInfoArr[i * 4 + 2] = 0;
    }
    activeGeysers = 0;
    geyserMesh.instanceMatrix.needsUpdate = true;
    geyserInfoAttr.needsUpdate = true;
    geyserMesh.visible = false;

    for (let i = 0; i < MAX_SPARKS; i++) {
      spLife[i] = 0;
      const o = i * 16;
      sparkMatArr[o] = 0; sparkMatArr[o + 5] = 0; sparkMatArr[o + 10] = 0;
      sparkMatArr[o + 13] = -500;
    }
    activeSparks = 0;
    sparkMesh.instanceMatrix.needsUpdate = true;
    sparkMesh.visible = false;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      dbLife[i] = 0;
      const o = i * 16;
      debrisMatArr[o] = 0; debrisMatArr[o + 5] = 0; debrisMatArr[o + 10] = 0;
      debrisMatArr[o + 13] = -500;
    }
    activeDebris = 0;
    debrisMesh.instanceMatrix.needsUpdate = true;
    debrisMesh.visible = false;
  }

  let isWarmupActive = false;

  /**
   * Boot GPU Shader/PSO Pre-Warm Helper (Eliminates cold D3D11 ANGLE first-impact compile hitch!):
   *   - `setWarmup(true, camera)`: temporarily enables all 5 GPU meshes (`propBatchMesh`, `carBatchMesh`,
   *     `geyserMesh`, `sparkMesh`, `debrisMesh`) with 1 sub-pixel tiny (`0.002m`) active instance 15m
   *     in front of `camera` so both vertex + fragment stages execute against the live postProcess target.
   *   - `setWarmup(false)`: immediately restores clean idle state (`visible = false`, 0 active draw calls,
   *     zero leftover particles/geysers/broken props).
   */
  function setWarmup(active, camera = null) {
    const on = !!active;
    if (on) {
      isWarmupActive = true;
      let wx = 0, wy = 10, wz = -15;
      if (camera && camera.position) {
        if (typeof camera.getWorldDirection === "function") {
          camera.getWorldDirection(_warmDir);
        } else {
          _warmDir.set(0, 0, -1);
        }
        wx = camera.position.x + _warmDir.x * 15.0;
        wy = camera.position.y + _warmDir.y * 15.0;
        wz = camera.position.z + _warmDir.z * 15.0;
      }

      // Ensure geyser shader passes gAge > 0.28 -> vGeyLife > 0.005 so fragment shader genuinely runs!
      sharedUniforms.uTime.value = simTime;
      _tmpPos.set(wx, wy, wz);
      _tmpQuat.identity();
      _tmpScale.set(0.02, 0.02, 0.02);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);

      // 1) Dynamic props BatchedMesh
      propBatchMesh.frustumCulled = false;
      propBatchMesh.visible = true;
      propBatchMesh.setGeometryIdAt(propInstIds[0], propGeoIds[GEO_HYDRANT]);
      propBatchMesh.setColorAt(propInstIds[0], _whiteCol);
      propBatchMesh.setMatrixAt(propInstIds[0], _tmpMat);
      propBatchMesh.setVisibleAt(propInstIds[0], true);

      // 2) Sliding parked cars BatchedMesh (custom nyc-sliding-parked-car-pbr-v1)
      carBatchMesh.frustumCulled = false;
      carBatchMesh.visible = true;
      carBatchMesh.setGeometryIdAt(carInstIds[0], carGeoSedanId);
      carBatchMesh.setColorAt(carInstIds[0], _whiteCol);
      carBatchMesh.setMatrixAt(carInstIds[0], _tmpMat);
      carBatchMesh.setVisibleAt(carInstIds[0], true);

      // 3) Fire-hydrant 10.5m GPU water geyser InstancedMesh (custom nyc-hydrant-geyser-gpu-v1)
      geyserMesh.frustumCulled = false;
      geyserMesh.visible = true;
      geyserArr[0] = 0.02; geyserArr[1] = 0; geyserArr[2] = 0; geyserArr[3] = 0;
      geyserArr[4] = 0; geyserArr[5] = 0.02; geyserArr[6] = 0; geyserArr[7] = 0;
      geyserArr[8] = 0; geyserArr[9] = 0; geyserArr[10] = 0.02; geyserArr[11] = 0;
      geyserArr[12] = wx; geyserArr[13] = wy; geyserArr[14] = wz; geyserArr[15] = 1;
      geyserInfoArr[0] = simTime - 1.0; // gAge = 1.0s -> full surge & non-discarded fragment pass
      geyserInfoArr[1] = 1.0;
      geyserInfoArr[2] = 1.0;
      geyserInfoArr[3] = 0.5;
      geyserMesh.instanceMatrix.needsUpdate = true;
      geyserInfoAttr.needsUpdate = true;

      // 4) Additive electric arcs & metal sparks InstancedMesh
      sparkMesh.frustumCulled = false;
      sparkMesh.visible = true;
      sparkMatArr[0] = 0.08; sparkMatArr[1] = 0; sparkMatArr[2] = 0; sparkMatArr[3] = 0;
      sparkMatArr[4] = 0; sparkMatArr[5] = 0.05; sparkMatArr[6] = 0; sparkMatArr[7] = 0;
      sparkMatArr[8] = 0; sparkMatArr[9] = 0; sparkMatArr[10] = 0.05; sparkMatArr[11] = 0;
      sparkMatArr[12] = wx; sparkMatArr[13] = wy; sparkMatArr[14] = wz; sparkMatArr[15] = 1;
      sparkMesh.setColorAt(0, _whiteCol);
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

      // 5) Shattered glass & debris shards InstancedMesh
      debrisMesh.frustumCulled = false;
      debrisMesh.visible = true;
      debrisMatArr[0] = 0.05; debrisMatArr[1] = 0; debrisMatArr[2] = 0; debrisMatArr[3] = 0;
      debrisMatArr[4] = 0; debrisMatArr[5] = 0.05; debrisMatArr[6] = 0; debrisMatArr[7] = 0;
      debrisMatArr[8] = 0; debrisMatArr[9] = 0; debrisMatArr[10] = 0.05; debrisMatArr[11] = 0;
      debrisMatArr[12] = wx; debrisMatArr[13] = wy; debrisMatArr[14] = wz; debrisMatArr[15] = 1;
      debrisMesh.setColorAt(0, _whiteCol);
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;

      group.visible = true;
    } else {
      isWarmupActive = false;

      if (!dpActive[0]) {
        propBatchMesh.setVisibleAt(propInstIds[0], false);
      }
      propBatchMesh.visible = activeDynamicProps > 0;

      if (!scActive[0]) {
        carBatchMesh.setVisibleAt(carInstIds[0], false);
      }
      carBatchMesh.visible = activeSlidingCars > 0;

      if (!geyserActive[0]) {
        geyserArr[0] = 0; geyserArr[5] = 0; geyserArr[10] = 0;
        geyserArr[12] = 0; geyserArr[13] = -500; geyserArr[14] = 0; geyserArr[15] = 1;
        geyserInfoArr[0] = 0; geyserInfoArr[1] = 0; geyserInfoArr[2] = 0; geyserInfoArr[3] = 0;
        geyserMesh.instanceMatrix.needsUpdate = true;
        geyserInfoAttr.needsUpdate = true;
      }
      geyserMesh.visible = activeGeysers > 0;

      if (spLife[0] <= 0) {
        sparkMatArr[0] = 0; sparkMatArr[5] = 0; sparkMatArr[10] = 0;
        sparkMatArr[12] = 0; sparkMatArr[13] = -500; sparkMatArr[14] = 0; sparkMatArr[15] = 1;
        sparkMesh.instanceMatrix.needsUpdate = true;
      }
      sparkMesh.visible = activeSparks > 0;

      if (dbLife[0] <= 0) {
        debrisMatArr[0] = 0; debrisMatArr[5] = 0; debrisMatArr[10] = 0;
        debrisMatArr[12] = 0; debrisMatArr[13] = -500; debrisMatArr[14] = 0; debrisMatArr[15] = 1;
        debrisMesh.instanceMatrix.needsUpdate = true;
      }
      debrisMesh.visible = activeDebris > 0;
    }
  }

  function beginWarmup(camera = null) {
    setWarmup(true, camera);
  }

  function endWarmup() {
    setWarmup(false);
  }

  function getStats() {
    const activeDrawCalls =
      (propBatchMesh.visible ? 1 : 0) +
      (carBatchMesh.visible ? 1 : 0) +
      (geyserMesh.visible ? 1 : 0) +
      (sparkMesh.visible ? 1 : 0) +
      (debrisMesh.visible ? 1 : 0);
    return {
      totalColliders: colCount,
      hashBuckets: HASH_BUCKETS,
      hashEntries: entryCount,
      tier1Count,
      tier2Count,
      tier3Count,
      brokenCount,
      activeDynamicProps,
      activeSlidingCars,
      activeGeysers,
      activeSparks,
      activeDebris,
      drawCalls: group.children.length,
      activeDrawCalls,
      lastStepMs,
      lastCollideMs,
    };
  }

  function dispose() {
    propBatchMesh.dispose();
    propBatchMat.dispose();
    carBatchMesh.dispose();
    slidingCarMat.dispose();
    geyserGeo.dispose();
    geyserMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
    propRefs.length = 0;
    registeredFurnitureSystems.clear();
  }

  return {
    group,
    registerStreetProps,
    registerParkedCars,
    registerTreeTrunks,
    registerSolidPiers,
    step,
    collidePlayerCar,
    triggerSparks,
    setWarmup,
    beginWarmup,
    endWarmup,
    getStats,
    resetAllDestroyed,
    dispose,
  };
}
