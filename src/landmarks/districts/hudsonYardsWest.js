import * as THREE from "three";

/**
 * District 4 — Hudson Yards & Manhattan West 1:1 Pure-Code Architectural Landmarks
 * --------------------------------------------------------------------------------
 * Exact verified NYC DoITT footprints, centroids, dominant-edge orientations,
 * +0.44m slope-aware Manhattan sidewalk grounding, -2.4m dark-granite foundation
 * aprons, photoreal imperfect curtain-wall glass / weathered limestone / brushed
 * steel materials via shared `landmarkKit.js`, and ultra-lean draw-call budgets:
 *
 *   1. 10 Hudson Yards                (BIN 1089323, 267.7m) — 3 DC
 *   2. 15 Hudson Yards & The Shed     (BIN 1089411, 278.6m / 48.0m) — 4 DC
 *   3. 35 Hudson Yards                (BIN 1091590, 307.5m) — 4 DC
 *   4. 50 Hudson Yards                (BIN 1090274, 308.2m) — 4 DC
 *   5. The Spiral (66 Hudson Blvd)    (BIN 1090122, 314.3m) — 4 DC
 *   6. One & Two Manhattan West       (BINs 1089972 / 1089694, 303.3m / 285.0m) — 6 DC (3+3)
 *
 * Total added Draw Calls: 25 DC (<= 30 DC budget; 3–4 DC per landmark).
 * Strictly clear of existing Hero Landmarks 30 Hudson Yards (1088961) & Vessel (1090391).
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Headless-safe procedural 512x512 translucent quilted ETFE air-cushion texture
 * for The Shed's iconic telescoping movable shell (Diller Scofidio + Renfro).
 */
function makeEtfeQuiltTexture(isEmissive = false) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    const data = new Uint8Array(16);
    const rgba = isEmissive ? [180, 172, 156, 255] : [236, 240, 246, 255];
    for (let i = 0; i < 4; i++) {
      data[i * 4 + 0] = rgba[0];
      data[i * 4 + 1] = rgba[1];
      data[i * 4 + 2] = rgba[2];
      data[i * 4 + 3] = rgba[3];
    }
    const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.fillStyle = isEmissive ? "#0c0f14" : "#dfe6ef";
  ctx.fillRect(0, 0, 512, 512);

  // 4x6 inflated pneumatic ETFE rectangular pillow bays framed by crisp silver-grey aluminum extrusions
  const cols = 4;
  const rows = 6;
  const cw = c.width / cols;
  const ch = c.height / rows;

  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw;
      const y = r * ch;
      const pad = 4.5;
      const pw = cw - pad * 2;
      const ph = ch - pad * 2;
      const cx = x + cw * 0.5;
      const cy = y + ch * 0.5;

      const rg = ctx.createRadialGradient(cx, cy - ph * 0.08, 4, cx, cy, Math.max(pw, ph) * 0.68);
      if (isEmissive) {
        rg.addColorStop(0.0, "#fff2d4");
        rg.addColorStop(0.62, "#d8ccb2");
        rg.addColorStop(0.92, "#6c6a64");
        rg.addColorStop(1.0, "#12161c");
      } else {
        rg.addColorStop(0.0, "#fbfdff");
        rg.addColorStop(0.58, "#eef3f9");
        rg.addColorStop(0.86, "#d2dde8");
        rg.addColorStop(1.0, "#a7b5c4");
      }
      ctx.fillStyle = rg;
      ctx.fillRect(x + pad, y + pad, pw, ph);

      // Subtle translucent pneumatic weld seam & upper specular pillow highlight
      if (!isEmissive) {
        ctx.strokeStyle = "rgba(116,132,148,0.42)";
        ctx.lineWidth = 2.0;
        ctx.strokeRect(x + pad + 1, y + pad + 1, pw - 2, ph - 2);
        ctx.fillStyle = "rgba(255,255,255,0.44)";
        ctx.fillRect(x + pad + 8, y + pad + 6, pw - 16, ph * 0.18);
      } else {
        ctx.strokeStyle = "#14181e";
        ctx.lineWidth = 5.0;
        ctx.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
      }
    }
  }

  // Subtle translucent shadow hint of interior structural diagrid framing behind pillows
  ctx.save();
  ctx.strokeStyle = isEmissive ? "rgba(12,15,20,0.68)" : "rgba(74,88,104,0.22)";
  ctx.lineWidth = 7.0;
  for (let i = -1; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 256, 0);
    ctx.lineTo((i + 2) * 256, 512);
    ctx.moveTo((i + 2) * 256, 0);
    ctx.lineTo(i * 256, 512);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates CCW perimeter points [x, z] for a sleek rounded-corner rectangle
 * with optional subtle parallelogram shear (SOM One & Two Manhattan West).
 */
function sampleRoundedRectPoint(uNorm, halfW, halfD, cornerR, skewX = 0) {
  const R = Math.min(cornerR, halfW * 0.48, halfD * 0.48);
  const hx = halfW - R;
  const hz = halfD - R;
  const sX = hx * 2;
  const sZ = hz * 2;
  const arcLen = Math.PI * 0.5 * R;
  const perim = 2 * sX + 2 * sZ + 4 * arcLen;

  let d = (((uNorm % 1) + 1) % 1) * perim;
  let px = 0;
  let pz = 0;

  // Trace CCW looking from +Y (+X right, -Z up):
  // 1) East straight (+X): z from +hz to -hz
  if (d <= sZ) {
    px = halfW;
    pz = hz - d;
  } else if ((d -= sZ) <= arcLen) {
    // 2) NE corner arc: a from 0 -> PI/2
    const a = (d / arcLen) * Math.PI * 0.5;
    px = hx + Math.cos(a) * R;
    pz = -hz - Math.sin(a) * R;
  } else if ((d -= arcLen) <= sX) {
    // 3) North straight (-Z): x from +hx to -hx
    px = hx - d;
    pz = -halfD;
  } else if ((d -= sX) <= arcLen) {
    // 4) NW corner arc: a from PI/2 -> PI
    const a = Math.PI * 0.5 + (d / arcLen) * Math.PI * 0.5;
    px = -hx + Math.cos(a) * R;
    pz = -hz - Math.sin(a) * R;
  } else if ((d -= arcLen) <= sZ) {
    // 5) West straight (-X): z from -hz to +hz
    px = -halfW;
    pz = -hz + d;
  } else if ((d -= sZ) <= arcLen) {
    // 6) SW corner arc: a from PI -> 3PI/2
    const a = Math.PI + (d / arcLen) * Math.PI * 0.5;
    px = -hx + Math.cos(a) * R;
    pz = hz - Math.sin(a) * R;
  } else if ((d -= arcLen) <= sX) {
    // 7) South straight (+Z): x from -hx to +hx
    px = -hx + d;
    pz = halfD;
  } else {
    // 8) SE corner arc: a from 3PI/2 -> 2PI
    d -= sX;
    const a = Math.PI * 1.5 + clamp(d / arcLen, 0, 1) * Math.PI * 0.5;
    px = hx + Math.cos(a) * R;
    pz = hz - Math.sin(a) * R;
  }

  if (skewX !== 0 && halfD > 1e-3) {
    px += skewX * (pz / halfD);
  }
  return [px, pz];
}

function makeRoundedRectRing(halfW, halfD, cornerR, skewX = 0, segs = 48) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    pts.push(sampleRoundedRectPoint(i / segs, halfW, halfD, cornerR, skewX));
  }
  return pts;
}

/**
 * Helper: samples minimum local ground delta across key corners of a footprint
 * so sloped Hudson Yards / West Side sites NEVER expose floating corners.
 */
function computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, corners) {
  let minY = 0;
  for (const [lx, lz] of corners) {
    const gy = ctx.sampleLocalGroundY(originXZ, baseY, rotRad, lx, lz, true);
    if (gy < minY) minY = gy;
  }
  return clamp(minY, -4.5, 0.0);
}

/**
 * Helper: places a grand modern/deco revolving portal grounded cleanly to the
 * exact local sidewalk elevation at (lx, lz).
 */
function placeGroundedPortal(ctx, parent, originXZ, baseY, rotRad, lx, lz, portalRotY, width, height, opts) {
  const portal = ctx.addGrandRevolvingPortal(parent, lx, lz, portalRotY, width, height, opts);
  const gy = clamp(ctx.sampleLocalGroundY(originXZ, baseY, rotRad, lx, lz, true), -3.2, 3.2);
  portal.position.y = gy;
  return portal;
}

export function buildHudsonYardsWest(ctx) {
  const {
    nightEmissives,
    latLonToLocal,
    sampleSidewalk,
    placeAt,
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addLoftedPrism,
    addParapetRim,
    addRibStrut,
    addFoundationApron,
    addFoundationShapeApron,
    addCurvedGlassWall,
    addDiagridPanel,
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
  } = ctx;

  // =========================================================================
  // 1. 10 HUDSON YARDS (501 W 30th St — Exact 267.7m KPF Southward-Leaning Tower)
  //    BIN 1089323 | Verified OBB 88.77m x 53.45m | rotRad -0.513359 (-29.41°)
  //    Materials: 3 DC (hy10GlassMat, hy10AlumMat, hy10GlowMat)
  // =========================================================================
  {
    const lat = 40.752686;
    const lon = -74.001525;
    const rotRad = -0.513359;
    const originXZ = latLonToLocal(lat, lon);
    const baseY = sampleSidewalk(originXZ.x, originXZ.z);
    const hy10 = placeAt(lat, lon, rotRad, baseY);
    hy10.name = "Hudson_Yards_10";
    hy10.userData = { heroBin: 1089323, heroName: "10 Hudson Yards" };

    const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
      [-35, -25],
      [39, -25],
      [39, 25],
      [-35, 25],
      [-48, -1],
    ]);

    // Crisp silver-aluminum horizontal spandrel ribbon curtain-wall textures
    const hy10Tex = makeFacadeTexture({
      bg: "#aebfcc",
      win: "#557c9c",
      winDeep: "#2c4c68",
      mullion: "#dce6f0",
      sill: "#e4edf5",
      spandrelTint: "#c4d2de",
      cols: 10,
      rows: 16,
      winH: 0.66,
      horizontalRibbon: true,
      seedOffset: 41,
    });
    const hy10Em = makeFacadeTexture({
      lit: "#fff0d2",
      cols: 10,
      rows: 16,
      winH: 0.66,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 41,
    });
    const hy10Pbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winH: 0.66,
      horizontalRibbon: true,
      matRough: 0.25,
      matMetal: 0.80,
      winRough: 0.07,
      winMetal: 0.66,
    });

    const hy10AlumMat = createPatinaMetalMaterial({
      color: 0xdbe5ef,
      roughness: 0.22,
      metalness: 0.85,
      patina: 0.0,
      envMapIntensity: 1.44,
      seed: 41.1,
    });
    const hy10GlassMat = createImperfectGlassMaterial({
      color: 0xc2daf0,
      map: hy10Tex,
      roughnessMap: hy10Pbr,
      metalnessMap: hy10Pbr,
      emissive: 0xffe8c2,
      emissiveMap: hy10Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 26 / 10,
      paneH: 48 / 16,
      rollerWave: 1.15,
      iridescence: 0.44,
      metricTile: [26, 48],
      roofMat: hy10AlumMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 41.2,
    });
    const hy10GlowMat = createImperfectGlassMaterial({
      color: 0xeaf4ff,
      emissive: 0xffe6b8,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.55,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.72,
      iridescence: 0.30,
      nightEmissives,
      dayBase: 0.15,
      baseIntensity: 2.10,
      seed: 41.3,
    });

    // 1. Ground Podium + Iconic Pointed West High Line Prow (strictly inside DoITT polygon!)
    const podBot = minGroundY - 2.2;
    const podH = 26.5 - podBot;
    // Main base block: x in [-34.6, +39.0] (W=73.6), z in [-25.8, +25.0] (D=50.8)
    addBox(hy10, 73.6, podH, 50.8, podBot, hy10GlassMat, 2.2, -0.4);
    addFoundationApron(hy10, 73.6, 50.8, 2.2, -0.4, minGroundY - 2.4, 0.05);
    addParapetRim(hy10, 74.2, 51.4, 26.2, 1.5, 1.2, hy10AlumMat, 2.2, -0.4);

    // Sculpted Western High Line Prow Pavilion matching exact DoITT western wedge [-48.2, -1.2]
    const prowPts = [
      [-34.6, -5.6],
      [-48.0, -1.2],
      [-34.6, 24.4],
      [-32.0, 24.4],
      [-32.0, -5.6],
    ];
    addPolyExtrude(hy10, prowPts, podBot, 19.5 - podBot, hy10GlassMat);
    addFoundationShapeApron(hy10, prowPts, 0.2, 0, 0, minGroundY - 2.4, 0.05);
    // Crisp brushed aluminum horizontal canopy cornice crowning the High Line prow
    addPolyExtrude(hy10, prowPts, 19.2, 1.1, hy10AlumMat);

    // Double-height structural aluminum arcade fins along 10th Ave (+X) and 30th St (+Z)
    for (let pz = -21; pz <= 21; pz += 7.0) {
      if (Math.abs(pz) < 8.5) continue; // Clear 10th Ave grand lobby entrance
      addBox(hy10, 1.1, 26.8, 0.8, 0.0, hy10AlumMat, 39.2, pz);
    }
    for (let px = -30; px <= 34; px += 8.0) {
      if (Math.abs(px - 8.0) < 7.5) continue; // Clear 30th St lobby entrance
      addBox(hy10, 0.8, 26.8, 1.1, 0.0, hy10AlumMat, px, 25.2);
    }

    // Recessed mid-podium transfer collar & silver mechanical louver belt (26.5m -> 41.0m)
    addBox(hy10, 65.0, 14.5, 44.0, 26.5, hy10GlassMat, 2.5, -1.8);
    addBox(hy10, 66.2, 2.8, 45.2, 38.6, hy10AlumMat, 2.5, -1.8);

    // 2. Iconic KPF Southward-Leaning Parallelogram Glass Supertall Shaft (41m -> 267.7m EXACT!)
    // Shifted slightly North at y=41m so leaning +7.2m Southward (+Z) stays strictly inside DoITT z <= +25.8m!
    const sCx = 3.0;
    const sCz = -2.8;
    const leanZ = 7.4; // Dramatic southward lean toward W 30th St & Chelsea!
    const leanX = -1.6;

    // 6-sided sleek chamfered parallelogram plan (CCW in XZ looking from +Y)
    const rawPlan = [
      [-31.0, 20.4], // 0: SW corner
      [25.5, 20.4],  // 1: S edge before SE chamfer
      [31.5, 14.4],  // 2: SE chamfered corner
      [31.5, -20.6], // 3: NE corner
      [-25.0, -20.6],// 4: N edge before NW chamfer
      [-31.0, -14.6],// 5: NW chamfered corner
    ];

    const yShaftBot = 41.0;
    const yRoofNorth = 266.5; // High peak along North face (-Z)
    const yRoofSouth = 231.0; // Dramatic 35.5m steep southward roof slant (+Z)!

    const botRing = rawPlan.map(([px, pz]) => new THREE.Vector3(sCx + px, yShaftBot, sCz + pz));
    const topRing = rawPlan.map(([px, pz]) => {
      // Slope linearly from North (-20.6) -> South (+20.4)
      const vSouth = (pz + 20.6) / 41.0;
      const yt = yRoofNorth + vSouth * (yRoofSouth - yRoofNorth);
      return new THREE.Vector3(sCx + px * 0.94 + leanX, yt, sCz + pz * 0.96 + leanZ);
    });

    // Watertight leaning parallelogram glass tower (tilted roof ny > 0.65 auto-routes to hy10AlumMat!)
    addLoftedPrism(hy10, botRing, topRing, hy10GlassMat, true, null, true);

    // Crisp silver-aluminum corner arris fins, dramatic tilted roof parapet rim & glowing crown soffit strip
    const nPts = botRing.length;
    for (let i = 0; i < nPts; i++) {
      const j = (i + 1) % nPts;
      addRibStrut(hy10, botRing[i], topRing[i], 1.15, 1.15, hy10AlumMat, false);
      // Raised crisp aluminum parapet crown rim reaching EXACT 267.7m at North peak!
      const pTopA = topRing[i].clone().add(new THREE.Vector3(0, 0.45, 0));
      const pTopB = topRing[j].clone().add(new THREE.Vector3(0, 0.45, 0));
      addRibStrut(hy10, pTopA, pTopB, 1.35, 1.05, hy10AlumMat, true);
      // Glowing architectural crown light strip tucked directly below the slanted roof rim
      const gA = topRing[i].clone().add(new THREE.Vector3(0, -1.6, 0));
      const gB = topRing[j].clone().add(new THREE.Vector3(0, -1.6, 0));
      addRibStrut(hy10, gA, gB, 0.75, 0.75, hy10GlowMat, false);
    }

    // Crisp silver-aluminum horizontal spandrel ribbon belts wrapping the leaning shaft cleanly
    const beltHeights = [78, 114, 150, 186, 222];
    for (const by of beltHeights) {
      const f = (by - yShaftBot) / (yRoofSouth - yShaftBot);
      const scaleX = 1.0 - 0.06 * f;
      const scaleZ = 1.0 - 0.04 * f;
      const bx = sCx + leanX * f;
      const bz = sCz + leanZ * f;
      const beltPts = rawPlan.map(([px, pz]) => [bx + px * scaleX * 1.008, bz + pz * scaleZ * 1.008]);
      const isMech = by === 114 || by === 186;
      addPolyExtrude(hy10, beltPts, by, isMech ? 3.2 : 1.15, hy10AlumMat, false);
    }

    // Subtle recessed rooftop mechanical penthouse tucked cleanly beneath the north sloped peak
    const mechBot = [
      [sCx - 16 + leanX, 240, sCz - 15 + leanZ],
      [sCx + 18 + leanX, 240, sCz - 15 + leanZ],
      [sCx + 18 + leanX, 240, sCz + 4 + leanZ],
      [sCx - 16 + leanX, 240, sCz + 4 + leanZ],
    ];
    const mechTop = [
      [sCx - 16 + leanX, 265.2, sCz - 15 + leanZ],
      [sCx + 18 + leanX, 265.2, sCz - 15 + leanZ],
      [sCx + 18 + leanX, 250.0, sCz + 4 + leanZ],
      [sCx - 16 + leanX, 250.0, sCz + 4 + leanZ],
    ];
    addLoftedPrism(hy10, mechBot, mechTop, hy10AlumMat, true, null, true);

    // 3. Street-Level Grand Double-Height Glass Lobby Entrances (10th Ave, 30th St & HY Plaza!)
    placeGroundedPortal(ctx, hy10, originXZ, baseY, rotRad, 39.0, 0.0, Math.PI * 0.5, 16.0, 11.4, {
      frameMat: hy10AlumMat,
      surroundMat: hy10AlumMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.6,
      canopyY: 4.3,
    });
    placeGroundedPortal(ctx, hy10, originXZ, baseY, rotRad, 8.0, 25.0, 0, 13.0, 9.6, {
      frameMat: hy10AlumMat,
      surroundMat: hy10AlumMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.0,
    });
    placeGroundedPortal(ctx, hy10, originXZ, baseY, rotRad, -34.6, -15.2, -Math.PI * 0.5, 11.2, 9.0, {
      frameMat: hy10AlumMat,
      surroundMat: hy10AlumMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 2. 15 HUDSON YARDS (278.6m 4-Lobed Cloverleaf "Corset" Tower)
  //    + THE SHED (48.0m Telescoping Diagrid & Quilted ETFE Cultural Shell)
  //    BIN 1089411 | Verified OBB 113.51m x 47.39m | rotRad -0.501848 (-28.75°)
  //    Materials: 4 DC (hy15GlassMat, hy15SteelMat, shedEtfeMat, hy15GlowMat)
  // =========================================================================
  {
    const lat = 40.753341;
    const lon = -74.002784;
    const rotRad = -0.501848;
    const originXZ = latLonToLocal(lat, lon);
    const baseY = sampleSidewalk(originXZ.x, originXZ.z);
    const hy15Shed = placeAt(lat, lon, rotRad, baseY);
    hy15Shed.name = "Hudson_Yards_15_And_The_Shed";
    hy15Shed.userData = { heroBin: 1089411, heroName: "15 Hudson Yards & The Shed" };

    // Exact subBuilding offsets transformed into parent local space:
    //   hy15_tower: rel ~ [-43.01, +1.3], clamped cleanly inside DoITT x in [-55.8..-26.8], z in [-23.8..+23.3]
    //   the_shed:   rel ~ [+29.92, +1.1], DoITT east cultural wing x in [-26.8..+57.5], z in [-21.8..+21.9]
    const cx15 = -41.6;
    const cz15 = 0.0;
    const shedFixedMinX = -27.2;
    const shedFixedMaxX = 12.2;
    const shedShellMinX = 6.2; // Telescoping shell overlaps east bay of Bloomberg Bldg & rolls out onto plaza!
    const shedShellMaxX = 55.6;

    const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
      [-55.5, -23.0],
      [-55.5, 23.0],
      [0.0, -21.5],
      [0.0, 21.5],
      [56.0, -21.5],
      [56.0, 21.5],
    ]);
    const podBot = minGroundY - 2.2;

    const hy15Tex = makeFacadeTexture({
      bg: "#88a4be",
      win: "#497396",
      winDeep: "#24405c",
      mullion: "#d0dce8",
      sill: "#dce6f0",
      spandrelTint: "#748ea8",
      cols: 10,
      rows: 18,
      winW: 0.86,
      winH: 0.76,
      horizontalBands: true,
      seedOffset: 42,
    });
    const hy15Em = makeFacadeTexture({
      lit: "#ffe8b4",
      cols: 10,
      rows: 18,
      winW: 0.86,
      winH: 0.76,
      isEmissive: true,
      seedOffset: 42,
    });
    const hy15Pbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.86,
      winH: 0.76,
      matRough: 0.24,
      matMetal: 0.80,
      winRough: 0.07,
      winMetal: 0.64,
    });

    const etfeTex = makeEtfeQuiltTexture(false);
    const etfeEm = makeEtfeQuiltTexture(true);

    const hy15SteelMat = createPatinaMetalMaterial({
      color: 0xdde5ef,
      roughness: 0.22,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.44,
      vertexColors: true,
      seed: 42.1,
    });
    const hy15GlassMat = createImperfectGlassMaterial({
      color: 0xc0daf0,
      map: hy15Tex,
      roughnessMap: hy15Pbr,
      metalnessMap: hy15Pbr,
      emissive: 0xffe4ae,
      emissiveMap: hy15Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 22 / 10,
      paneH: 48 / 18,
      rollerWave: 1.15,
      iridescence: 0.44,
      metricTile: [22, 48],
      roofMat: hy15SteelMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 42.2,
    });
    const shedEtfeMat = createImperfectGlassMaterial({
      color: 0xf4f8fc,
      map: etfeTex,
      emissive: 0xfff0d4,
      emissiveMap: etfeEm,
      roughness: 0.26,
      metalness: 0.14,
      envMapIntensity: 1.28,
      paneW: 4.5,
      paneH: 3.0,
      rollerWave: 0.30,
      iridescence: 0.24,
      metricTile: [18, 18],
      nightEmissives,
      dayBase: 0.08,
      baseIntensity: 1.15,
      seed: 42.3,
    });
    const hy15GlowMat = createImperfectGlassMaterial({
      color: 0xfaf0dc,
      emissive: 0xffda8c,
      roughness: 0.11,
      metalness: 0.42,
      envMapIntensity: 1.48,
      paneW: 2.2,
      paneH: 3.2,
      rollerWave: 0.70,
      iridescence: 0.24,
      nightEmissives,
      dayBase: 0.15,
      baseIntensity: 2.05,
      seed: 42.4,
    });

    // --- PART A: 15 HUDSON YARDS (278.6m Iconic 4-Lobed Cloverleaf "Corset" Tower) ---
    // Rectangular podium base (x in [-55.4..-27.8], z in [-22.4..+22.4], height -> 32m)
    const pod15W = 27.6;
    const pod15D = 44.8;
    addBox(hy15Shed, pod15W, 32.0 - podBot, pod15D, podBot, hy15GlassMat, cx15, cz15);
    addFoundationApron(hy15Shed, pod15W, pod15D, cx15, cz15, minGroundY - 2.4, 0.05);
    addParapetRim(hy15Shed, pod15W + 0.5, pod15D + 0.5, 31.6, 1.3, 0.9, hy15SteelMat, cx15, cz15);

    // Parametric 4-lobed cloverleaf corset cross-section (rectangular podium -> cinched waist -> 4 billowing lobes!)
    function hy15CloverPoint(theta, t) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Base superellipse rectangle at podium transition (t = 0)
      const ac = Math.abs(cosT);
      const as = Math.abs(sinT);
      const sqNorm = Math.pow(Math.pow(ac, 6) + Math.pow(as, 6), 1 / 6);
      const rectX = (cosT / Math.max(sqNorm, 1e-4)) * 13.7;
      const rectZ = (-sinT / Math.max(sqNorm, 1e-4)) * 22.0;

      // Iconic DS+R 4-lobed quatrefoil / cloverleaf cylindrical lobes (peaks at 0, 90, 180, 270 deg; sharp creases at 45 deg!)
      const lobe = Math.pow(0.5 + 0.5 * Math.cos(4 * theta), 0.62);
      const waistPinch = 1.0 - 0.085 * Math.sin(Math.PI * clamp(t * 2.2, 0, 1)) * (1.0 - smoothstep(0.42, 0.62, t));
      const topTaper = 1.0 - 0.04 * smoothstep(0.65, 1.0, t);

      const lobeRX = (9.6 + 4.35 * lobe) * waistPinch * topTaper;
      const lobeRZ = (14.4 + 6.45 * lobe) * waistPinch * topTaper;
      const cloverX = cosT * lobeRX;
      const cloverZ = -sinT * lobeRZ;

      // Smooth architectural corset morph from rectangular base (t=0) into 4 billowing cylindrical lobes (t>=0.32)!
      const morph = smoothstep(0.0, 0.34, t);
      return [rectX + (cloverX - rectX) * morph, rectZ + (cloverZ - rectZ) * morph];
    }

    // Continuous sculpted 4-lobed curved glass corset shaft (31.5m -> 265.5m) with arc-length UVs!
    addCurvedGlassWall(hy15Shed, {
      yBot: 31.5,
      yTop: 265.5,
      heightSegs: 22,
      radialSegs: 64,
      cx: cx15,
      cz: cz15,
      radiusFn: hy15CloverPoint,
      mat: hy15GlassMat,
      capTop: true,
      capMat: hy15SteelMat,
      castShadow: true,
    });

    // Crisp silver-steel horizontal corset bands & mechanical shadow rings hugging the 4-lobed geometry
    for (const bandY of [68, 124, 184, 240, 265.0]) {
      const tBand = clamp((bandY - 31.5) / (265.5 - 31.5), 0, 1);
      const bandH = bandY === 124 || bandY === 240 ? 2.6 : 1.15;
      addCurvedGlassWall(hy15Shed, {
        yBot: bandY,
        yTop: bandY + bandH,
        heightSegs: 1,
        radialSegs: 64,
        cx: cx15,
        cz: cz15,
        radiusFn: (theta) => {
          const [px, pz] = hy15CloverPoint(theta, tBand);
          return [px * 1.012, pz * 1.012];
        },
        mat: hy15SteelMat,
        castShadow: false,
      });
    }

    // Iconic Undulating 4-Lobed Glass Sky-Terrace Crown Parapet peaking at EXACT 278.6m!
    {
      const segs = 64;
      const pos = [];
      const uv = [];
      let accumU = 0;
      const ringBot = [];
      const ringTop = [];
      const uArr = [];
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const [px, pz] = hy15CloverPoint(theta, 1.0);
        const lobe = Math.pow(0.5 + 0.5 * Math.cos(4 * theta), 0.72);
        const yCrown = 272.2 + 6.08 * lobe; // Undulates 272.2m (creases) <-> EXACT 278.6m (4 lobe peaks incl. cap rail!)
        const pB = new THREE.Vector3(cx15 + px, 265.2, cz15 + pz);
        const pT = new THREE.Vector3(cx15 + px * 0.99, yCrown, cz15 + pz * 0.99);
        if (i > 0) {
          accumU += Math.hypot(pB.x - ringBot[i - 1].x, pB.z - ringBot[i - 1].z);
        }
        ringBot.push(pB);
        ringTop.push(pT);
        uArr.push(accumU);
      }
      const pushQ = (a, b, c, d, ua, va, ub, vb, uc, vc, ud, vd) => {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        uv.push(ua, va, ub, vb, uc, vc);
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
        uv.push(ua, va, uc, vc, ud, vd);
        // Double-sided so undulating open sky-terrace glass rim reads from inside & outside!
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        uv.push(ua, va, uc, vc, ub, vb);
        pos.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
        uv.push(ua, va, ud, vd, uc, vc);
      };
      for (let i = 0; i < segs; i++) {
        pushQ(
          ringBot[i],
          ringBot[i + 1],
          ringTop[i + 1],
          ringTop[i],
          uArr[i],
          ringBot[i].y,
          uArr[i + 1],
          ringBot[i + 1].y,
          uArr[i + 1],
          ringTop[i + 1].y,
          uArr[i],
          ringTop[i].y
        );
        // Sculpted brushed-silver undulating parapet cap railing along the sky-terrace wave!
        if (i % 2 === 0 && i + 2 <= segs) {
          addRibStrut(hy15Shed, ringTop[i], ringTop[i + 2], 0.65, 0.65, hy15SteelMat, false);
        }
      }
      const crownGeo = new THREE.BufferGeometry();
      crownGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      crownGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      crownGeo.computeVertexNormals();
      const crownMesh = new THREE.Mesh(crownGeo, hy15GlassMat);
      crownMesh.castShadow = true;
      crownMesh.receiveShadow = true;
      crownMesh.userData.preserveMetricUv = true;
      hy15Shed.add(crownMesh);

      // Glowing recessed penthouse sky-lounge lantern nested inside the undulating cloverleaf terrace
      addCurvedGlassWall(hy15Shed, {
        yBot: 265.4,
        yTop: 273.8,
        heightSegs: 2,
        radialSegs: 36,
        cx: cx15,
        cz: cz15,
        rX: 7.4,
        rZ: 11.2,
        mat: hy15GlowMat,
        capTop: true,
        capMat: hy15SteelMat,
        castShadow: false,
      });
    }

    // --- PART B: THE SHED (Fixed Bloomberg Base Building + Iconic Telescoping ETFE Diagrid Shell!) ---
    // 1. Fixed 8-Story Bloomberg Gallery Building (x in [-27.2..+12.2], W=39.4m, D=38.0m, H=37.0m)
    const fixedW = shedFixedMaxX - shedFixedMinX;
    const fixedCx = (shedFixedMinX + shedFixedMaxX) * 0.5;
    const fixedD = 38.0;
    addBox(hy15Shed, fixedW, 37.0 - podBot, fixedD, podBot, hy15GlassMat, fixedCx, 0.0);
    addFoundationApron(hy15Shed, fixedW, fixedD, fixedCx, 0.0, minGroundY - 2.4, 0.05);
    addParapetRim(hy15Shed, fixedW + 0.4, fixedD + 0.4, 36.6, 1.4, 1.0, hy15SteelMat, fixedCx, 0.0, 0x3b444f);
    // Crisp dark architectural steel vertical framing ribs along Bloomberg Building gallery walls
    for (let sx = shedFixedMinX + 3.0; sx <= shedFixedMaxX - 2.0; sx += 6.2) {
      addBox(hy15Shed, 0.55, 37.2, 0.9, 0.0, hy15SteelMat, sx, -fixedD * 0.5 - 0.25, 0, false, 0x38414c);
      addBox(hy15Shed, 0.55, 37.2, 0.9, 0.0, hy15SteelMat, sx, fixedD * 0.5 + 0.25, 0, false, 0x38414c);
    }

    // 2. Iconic Telescoping Movable Vaulted ETFE Cushion Shell (McCourt: x in [+6.2..+55.6], W=49.4m, D=42.8m, H=48.0m!)
    const shellW = shedShellMaxX - shedShellMinX;
    const shellCx = (shedShellMinX + shedShellMaxX) * 0.5;
    const shellHalfD = 21.4; // z in [-21.4..+21.4], strictly inside DoITT [-21.8..+21.9]!
    const shellYWall = 30.0; // Vertical sides rise to 30m, then arch over a crisp barrel vault to 47.6m!
    const shellYPeak = 47.6; // Steel diagrid spine reaches EXACT 48.0m!

    // Low concrete/granite McCourt plaza foundation deck & parallel heavy railway tracks
    addFoundationApron(hy15Shed, shellW + 1.0, shellHalfD * 2 + 0.6, shellCx, 0.0, minGroundY - 2.4, 0.05);
    for (const railZ of [-shellHalfD - 0.1, shellHalfD + 0.1]) {
      addBox(hy15Shed, 84.0, 0.42, 1.15, 0.0, hy15SteelMat, 14.5, railZ, 0, false, 0x5c6670);
      addBox(hy15Shed, 84.0, 0.16, 0.26, 0.42, hy15SteelMat, 14.5, railZ - 0.28, 0, false);
      addBox(hy15Shed, 84.0, 0.16, 0.26, 0.42, hy15SteelMat, 14.5, railZ + 0.28, 0, false);
    }

    // Build smooth vaulted rounded-shoulder profile along Z (North -21.4 -> Arch -> South +21.4)
    const archPts = [];
    const cornerRad = 12.2;
    const flatSpanHalfZ = shellHalfD - cornerRad;
    // South base -> South vertical wall -> South vaulted shoulder -> Flat crown -> North vaulted shoulder -> North wall
    archPts.push([shellHalfD, 2.4]);
    archPts.push([shellHalfD, shellYWall]);
    const arcSteps = 7;
    for (let i = 1; i <= arcSteps; i++) {
      const a = (i / arcSteps) * Math.PI * 0.5;
      archPts.push([flatSpanHalfZ + Math.cos(a) * cornerRad, shellYWall + Math.sin(a) * (shellYPeak - shellYWall)]);
    }
    for (let i = 1; i <= arcSteps; i++) {
      const a = Math.PI * 0.5 + (i / arcSteps) * Math.PI * 0.5;
      archPts.push([-flatSpanHalfZ + Math.cos(a) * cornerRad, shellYWall + Math.sin(a) * (shellYPeak - shellYWall)]);
    }
    archPts.push([-shellHalfD, 2.4]);

    // Watertight quilted translucent white ETFE vaulted shell (extruded along X from shedShellMinX -> shedShellMaxX)
    // Assigns exact continuous metric (xMeters, archArcMeters) UVs with preserveMetricUv = true!
    {
      const archArc = [0];
      for (let i = 1; i < archPts.length; i++) {
        archArc.push(
          archArc[i - 1] + Math.hypot(archPts[i][0] - archPts[i - 1][0], archPts[i][1] - archPts[i - 1][1])
        );
      }
      const etfePos = [];
      const etfeUv = [];
      const pushEtfeQuad = (a, b, c, d, ua, va, ub, vb, uc, vc, ud, vd) => {
        etfePos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        etfeUv.push(ua, va, ub, vb, uc, vc);
        etfePos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        etfeUv.push(ua, va, uc, vc, ud, vd);
      };

      const xSegs = 6;
      for (let ix = 0; ix < xSegs; ix++) {
        const x0 = shedShellMinX + (ix / xSegs) * shellW;
        const x1 = shedShellMinX + ((ix + 1) / xSegs) * shellW;
        for (let k = 0; k < archPts.length - 1; k++) {
          const [z0, y0] = archPts[k];
          const [z1, y1] = archPts[k + 1];
          // Outward normal: going +X and decreasing Z on top -> (x0,y0,z0)->(x1,y0,z0)->(x1,y1,z1)->(x0,y1,z1)
          pushEtfeQuad(
            [x0, y0, z0],
            [x1, y0, z0],
            [x1, y1, z1],
            [x0, y1, z1],
            x0 - shedShellMinX,
            archArc[k],
            x1 - shedShellMinX,
            archArc[k],
            x1 - shedShellMinX,
            archArc[k + 1],
            x0 - shedShellMinX,
            archArc[k + 1]
          );
        }
      }

      // East & West quilted ETFE gable end walls enclosing the vaulted performance hall (verified outward normals!)
      const centerZ = 0;
      const centerY = 20.0;
      for (let k = 0; k < archPts.length - 1; k++) {
        const [z0, y0] = archPts[k];
        const [z1, y1] = archPts[k + 1];
        // East (+X) face outward normal (+1, 0, 0)
        etfePos.push(shedShellMaxX, centerY, centerZ, shedShellMaxX, y1, z1, shedShellMaxX, y0, z0);
        etfeUv.push(centerZ + shellHalfD, centerY, z1 + shellHalfD, y1, z0 + shellHalfD, y0);
        // West (-X) closure cap outward normal (-1, 0, 0) where shell meets Bloomberg Building
        etfePos.push(shedShellMinX, centerY, centerZ, shedShellMinX, y0, z0, shedShellMinX, y1, z1);
        etfeUv.push(centerZ + shellHalfD, centerY, z0 + shellHalfD, y0, z1 + shellHalfD, y1);
      }
      // East (+X) & West (-X) lower base triangles closing cleanly down to y = 2.4m
      etfePos.push(
        shedShellMaxX, centerY, centerZ,
        shedShellMaxX, 2.4, shellHalfD,
        shedShellMaxX, 2.4, -shellHalfD
      );
      etfeUv.push(shellHalfD, centerY, shellHalfD * 2, 2.4, 0, 2.4);
      etfePos.push(
        shedShellMinX, centerY, centerZ,
        shedShellMinX, 2.4, -shellHalfD,
        shedShellMinX, 2.4, shellHalfD
      );
      etfeUv.push(shellHalfD, centerY, 0, 2.4, shellHalfD * 2, 2.4);

      const etfeGeo = new THREE.BufferGeometry();
      etfeGeo.setAttribute("position", new THREE.Float32BufferAttribute(etfePos, 3));
      etfeGeo.setAttribute("uv", new THREE.Float32BufferAttribute(etfeUv, 2));
      etfeGeo.computeVertexNormals();
      const etfeMesh = new THREE.Mesh(etfeGeo, shedEtfeMat);
      etfeMesh.castShadow = true;
      etfeMesh.receiveShadow = true;
      etfeMesh.userData.preserveMetricUv = true;
      hy15Shed.add(etfeMesh);
    }

    // Glowing translucent interior lobby/performance-hall light band tucked inside The Shed's base & east glazed facade!
    addBox(hy15Shed, 0.8, 12.0, shellHalfD * 1.72, 2.6, hy15GlowMat, shedShellMaxX + 0.12, 0.0, 0, false);
    addBox(hy15Shed, shellW - 6.0, 5.2, 0.6, 2.6, hy15GlowMat, shellCx, -shellHalfD - 0.08, 0, false);

    // 3. Exposed 3D Silver-Steel Diagrid Exoskeleton wrapping The Shed's N/S/E walls & Vaulted Arch!
    // North (-Z) & South (+Z) vertical diagrid walls
    addDiagridPanel(hy15Shed, {
      pBL: [shedShellMinX, 2.6, -shellHalfD - 0.35],
      pBR: [shedShellMaxX, 2.6, -shellHalfD - 0.35],
      pTL: [shedShellMinX, shellYWall, -shellHalfD - 0.35],
      pTR: [shedShellMaxX, shellYWall, -shellHalfD - 0.35],
      baysX: 4,
      tiersY: 3,
      strutWidth: 0.62,
      strutDepth: 0.68,
      mat: hy15SteelMat,
    });
    addDiagridPanel(hy15Shed, {
      pBL: [shedShellMinX, 2.6, shellHalfD + 0.35],
      pBR: [shedShellMaxX, 2.6, shellHalfD + 0.35],
      pTL: [shedShellMinX, shellYWall, shellHalfD + 0.35],
      pTR: [shedShellMaxX, shellYWall, shellHalfD + 0.35],
      baysX: 4,
      tiersY: 3,
      strutWidth: 0.62,
      strutDepth: 0.68,
      mat: hy15SteelMat,
    });
    // East (+X) monumental diagrid gable wall facing 30 HY Plaza!
    addDiagridPanel(hy15Shed, {
      pBL: [shedShellMaxX + 0.38, 2.6, -shellHalfD + 1.5],
      pBR: [shedShellMaxX + 0.38, 2.6, shellHalfD - 1.5],
      pTL: [shedShellMaxX + 0.38, shellYWall + 4.0, -shellHalfD + 5.5],
      pTR: [shedShellMaxX + 0.38, shellYWall + 4.0, shellHalfD - 5.5],
      baysX: 3,
      tiersY: 3,
      strutWidth: 0.62,
      strutDepth: 0.68,
      mat: hy15SteelMat,
    });

    // Sculpted 3D Steel Arch Ribs & Diagonal Roof Cross-Bracing across the Vaulted ETFE Crown!
    const portalXs = [shedShellMinX, shedShellMinX + shellW * 0.25, shellCx, shedShellMinX + shellW * 0.75, shedShellMaxX];
    for (const px of portalXs) {
      for (let k = 1; k < archPts.length - 2; k++) {
        const [z0, y0] = archPts[k];
        const [z1, y1] = archPts[k + 1];
        addRibStrut(hy15Shed, [px, y0 + 0.32, z0 * 1.014], [px, y1 + 0.32, z1 * 1.014], 0.68, 0.78, hy15SteelMat, true);
      }
    }
    // Crisp longitudinal ridge & shoulder purlins + diagonal roof X-trusses
    for (let ix = 0; ix < portalXs.length - 1; ix++) {
      const xa = portalXs[ix];
      const xb = portalXs[ix + 1];
      for (const idx of [2, 5, 8, 11, 14]) {
        const [zA, yA] = archPts[idx];
        addRibStrut(hy15Shed, [xa, yA + 0.34, zA * 1.014], [xb, yA + 0.34, zA * 1.014], 0.52, 0.56, hy15SteelMat, false);
      }
      // Roof diagonal diagrid V-struts across crown
      for (const [k0, k1] of [[2, 5], [5, 8], [8, 11], [11, 14]]) {
        const [za, ya] = archPts[k0];
        const [zb, yb] = archPts[k1];
        addRibStrut(hy15Shed, [xa, ya + 0.34, za * 1.014], [xb, yb + 0.34, zb * 1.014], 0.46, 0.50, hy15SteelMat, false);
        addRibStrut(hy15Shed, [xb, ya + 0.34, za * 1.014], [xa, yb + 0.34, zb * 1.014], 0.46, 0.50, hy15SteelMat, false);
      }
    }

    // 4. Iconic Giant Industrial Rolling Steel Bogie Wheels (6 ft / 1.9m diameter!) along North & South Tracks!
    const bogieXs = [shedShellMinX + 4.5, shellCx, shedShellMaxX - 4.5];
    for (const sideZ of [-1, 1]) {
      const bz = sideZ * (shellHalfD + 0.1);
      // Continuous steel bottom truss transfer beam resting atop bogie trucks
      addBox(hy15Shed, shellW + 1.2, 1.3, 1.4, 2.2, hy15SteelMat, shellCx, bz, 0, true);
      for (const bx of bogieXs) {
        // Heavy double-wheel bogie housing
        addBox(hy15Shed, 5.4, 1.4, 1.75, 1.2, hy15SteelMat, bx, bz, 0, true, 0x454f5a);
        for (const wx of [-1.55, 1.55]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.92, 16), hy15SteelMat);
          wheel.rotation.x = Math.PI * 0.5;
          wheel.position.set(bx + wx, 1.38, bz);
          wheel.castShadow = true;
          wheel.userData.tintColor = 0x5c6672;
          hy15Shed.add(wheel);
        }
      }
    }

    // --- PART C: Street-Level Grand Portals (15 HY 11th Ave/30th St + The Shed Plaza Entrance!) ---
    placeGroundedPortal(ctx, hy15Shed, originXZ, baseY, rotRad, cx15 - pod15W * 0.5, 0.0, -Math.PI * 0.5, 13.0, 9.8, {
      frameMat: hy15SteelMat,
      surroundMat: hy15SteelMat,
      surroundTint: 0x3b444f,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
    placeGroundedPortal(ctx, hy15Shed, originXZ, baseY, rotRad, cx15, pod15D * 0.5 - 0.8, 0, 11.2, 8.4, {
      frameMat: hy15SteelMat,
      surroundMat: hy15SteelMat,
      surroundTint: 0x3b444f,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.3,
      canopyY: 3.85,
    });
    // The Shed grand cultural box-office entrance facing Vessel & Hudson Yards Plaza (-Z North!)
    placeGroundedPortal(ctx, hy15Shed, originXZ, baseY, rotRad, -7.5, -fixedD * 0.5, Math.PI, 16.0, 9.6, {
      frameMat: hy15SteelMat,
      surroundMat: hy15SteelMat,
      surroundTint: 0x3b444f,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.1,
    });
  }

  // =========================================================================
  // 3. 35 HUDSON YARDS (Exact 307.5m SOM Bavarian Limestone & Setback Supertall)
  //    BIN 1091590 | Verified OBB 52.13m x 57.87m | rotRad -0.512945 (-29.39°)
  //    Materials: 4 DC (hy35StoneMat, hy35GlassMat, hy35BronzeMat, hy35CrownGlowMat)
  // =========================================================================
  {
    const lat = 40.754644;
    const lon = -74.002258;
    const rotRad = -0.512945;
    const originXZ = latLonToLocal(lat, lon);
    const baseY = sampleSidewalk(originXZ.x, originXZ.z);
    const hy35 = placeAt(lat, lon, rotRad, baseY);
    hy35.name = "Hudson_Yards_35";
    hy35.userData = { heroBin: 1091590, heroName: "35 Hudson Yards" };

    // Verified DoITT local rectangle: x in [-24.8..+24.8] (NE flare +27.3), z in [-28.5..+29.3]
    const cx = 0.2;
    const cz = 0.4;
    const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
      [-24.2, -28.0],
      [24.6, -28.0],
      [24.6, 28.6],
      [-24.2, 28.6],
    ]);
    const podBot = minGroundY - 2.2;

    const hy35Tex = makeFacadeTexture({
      bg: "#d8ccb8",
      win: "#2e4256",
      winDeep: "#182636",
      mullion: "#6b5a46",
      sill: "#ede3d2",
      spandrelTint: "#cfc2ac",
      cols: 8,
      rows: 16,
      winW: 0.72,
      winH: 0.74,
      horizontalBands: true,
      seedOffset: 43,
    });
    const hy35Em = makeFacadeTexture({
      lit: "#ffe3a2",
      cols: 8,
      rows: 16,
      winW: 0.72,
      winH: 0.74,
      isEmissive: true,
      seedOffset: 43,
    });
    const hy35Pbr = makeFacadePbrMap({
      cols: 8,
      rows: 16,
      winW: 0.72,
      winH: 0.74,
      matRough: 0.76,
      matMetal: 0.08,
      winRough: 0.08,
      winMetal: 0.62,
    });

    const hy35StoneMat = createWeatheredStoneMaterial({
      color: 0xf0e7d6, // Warm pale Bavarian Jura limestone
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.44,
      blockW: 1.8,
      blockH: 0.84,
      envMapIntensity: 0.62,
      seed: 43.1,
    });
    const hy35GlassMat = createImperfectGlassMaterial({
      color: 0xadc2d6,
      map: hy35Tex,
      roughnessMap: hy35Pbr,
      metalnessMap: hy35Pbr,
      emissive: 0xffe09c,
      emissiveMap: hy35Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.68,
      paneW: 20 / 8,
      paneH: 46 / 16,
      rollerWave: 1.08,
      iridescence: 0.36,
      metricTile: [20, 46],
      roofMat: hy35StoneMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 43.2,
    });
    const hy35BronzeMat = createPatinaMetalMaterial({
      color: 0x705940, // Warm burnished SOM luxury bronze
      roughness: 0.26,
      metalness: 0.82,
      patina: 0.06,
      patinaColor: 0x4f7868,
      envMapIntensity: 1.32,
      seed: 43.3,
    });
    const hy35CrownGlowMat = createImperfectGlassMaterial({
      color: 0xfaf0d8,
      emissive: 0xffd782,
      roughness: 0.12,
      metalness: 0.38,
      envMapIntensity: 1.45,
      paneW: 2.0,
      paneH: 3.2,
      rollerWave: 0.72,
      iridescence: 0.24,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 2.25,
      seed: 43.4,
    });

    // Helper: mounts bold projecting 3D Bavarian limestone vertical framing piers + horizontal stone bands around a tier!
    function wrapLimestonePiers(w, d, yBot, yTop, tx, tz, baysX, baysZ, clearEastLobby = false, clearSouthLobby = false) {
      const h = yTop - yBot;
      // Monumental limestone corner piers
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(hy35, 2.3, h, 2.3, yBot, hy35StoneMat, tx + sx * (w * 0.5 - 0.55), tz + sz * (d * 0.5 - 0.55));
        }
      }
      // Intermediate vertical Bavarian limestone framing fins on N/S facades
      for (let i = 1; i < baysX; i++) {
        const px = tx - w * 0.5 + (i / baysX) * w;
        addBox(hy35, 1.35, h, 1.55, yBot, hy35StoneMat, px, tz - d * 0.5 - 0.18);
        const sBot = clearSouthLobby && Math.abs(px - tx) < 8.0 ? 11.2 : yBot;
        if (yTop - sBot > 0.5) {
          addBox(hy35, 1.35, yTop - sBot, 1.55, sBot, hy35StoneMat, px, tz + d * 0.5 + 0.18);
        }
      }
      // Intermediate vertical Bavarian limestone framing fins on E/W facades
      for (let i = 1; i < baysZ; i++) {
        const pz = tz - d * 0.5 + (i / baysZ) * d;
        addBox(hy35, 1.55, h, 1.35, yBot, hy35StoneMat, tx - w * 0.5 - 0.18, pz);
        const eBot = clearEastLobby && Math.abs(pz - tz) < 9.2 ? 12.0 : yBot;
        if (yTop - eBot > 0.5) {
          addBox(hy35, 1.55, yTop - eBot, 1.35, eBot, hy35StoneMat, tx + w * 0.5 + 0.18, pz);
        }
      }
      // Crisp projecting limestone cornice belt & parapet rim crowning each setback terrace
      addBox(hy35, w + 1.3, 1.35, d + 1.3, yTop - 1.1, hy35StoneMat, tx, tz);
      addParapetRim(hy35, w + 0.9, d + 0.9, yTop, 1.4, 0.85, hy35StoneMat, tx, tz);
      // Warm glowing terrace reveal liner tucked behind each setback parapet
      addParapetRim(hy35, w - 0.8, d - 0.8, yTop + 0.1, 0.55, 0.35, hy35CrownGlowMat, tx, tz);
    }

    // 1. Grand Limestone Base Podium (-2.2m -> 46m, 48.2m x 56.0m strictly inside DoITT!)
    addBox(hy35, 48.2, 46.0 - podBot, 56.0, podBot, hy35GlassMat, cx, cz);
    addFoundationApron(hy35, 48.2, 56.0, cx, cz, minGroundY - 2.4, 0.05);
    wrapLimestonePiers(48.2, 56.0, Math.max(0, minGroundY), 46.0, cx, cz, 6, 7, true, true);
    // Warm bronze mid-podium cornice accent belt
    addBox(hy35, 49.0, 1.0, 56.8, 12.2, hy35BronzeMat, cx, cz, 0, false);

    // 2. Stepped Lower-Mid Equinox Hotel & Office Shaft (46m -> 114m, stepped inward on West/South!)
    const t1x = cx + 1.2;
    const t1z = cz - 1.4;
    addBox(hy35, 43.2, 68.0, 48.8, 46.0, hy35GlassMat, t1x, t1z);
    wrapLimestonePiers(43.2, 48.8, 46.0, 114.0, t1x, t1z, 5, 6);
    // Recessed dark bronze mechanical louver shadow reveal (114m -> 120m)
    addBox(hy35, 39.2, 6.2, 44.4, 114.0, hy35BronzeMat, t1x, t1z);

    // 3. Mid-Upper Luxury Residential Setback Tier (120m -> 196m) with deep Equinox Sky Terraces!
    const t2x = cx + 2.6;
    const t2z = cz - 3.0;
    addBox(hy35, 36.8, 76.0, 41.2, 120.0, hy35GlassMat, t2x, t2z);
    wrapLimestonePiers(36.8, 41.2, 120.0, 196.0, t2x, t2z, 5, 5);
    // Subtle limestone horizontal banding halfway up the shaft
    addBox(hy35, 37.8, 1.2, 42.2, 158.0, hy35StoneMat, t2x, t2z, 0, false);

    // 4. Upper Slender Limestone Pier Tower (196m -> 268m)
    const t3x = cx + 3.6;
    const t3z = cz - 4.2;
    addBox(hy35, 30.0, 72.0, 33.4, 196.0, hy35GlassMat, t3x, t3z);
    wrapLimestonePiers(30.0, 33.4, 196.0, 268.0, t3x, t3z, 4, 4);
    // Recessed bronze upper transition collar (268m -> 272.5m)
    addBox(hy35, 26.8, 4.6, 29.8, 268.0, hy35BronzeMat, t3x, t3z);

    // 5. Luminous Warm Hotel/Residential Crown Colonnade reaching EXACT 307.5m!
    const crW = 24.4;
    const crD = 27.2;
    // Glowing champagne-warm backlit crown core (272.5m -> 298.5m)
    addBox(hy35, crW - 1.2, 26.0, crD - 1.2, 272.5, hy35CrownGlowMat, t3x, t3z);
    // Tall monumental Bavarian limestone crown colonnade fins framing the glowing lantern
    wrapLimestonePiers(crW, crD, 272.5, 298.5, t3x, t3z, 4, 4);
    // Final stepped glowing bronze-and-limestone roof crown parapet reaching EXACT 307.5m!
    addBox(hy35, 19.6, 8.6, 21.8, 298.5, hy35CrownGlowMat, t3x, t3z);
    addParapetRim(hy35, 20.6, 22.8, 298.5, 9.0, 1.2, hy35StoneMat, t3x, t3z); // 298.5 + 9.0 = EXACT 307.5m!
    for (const sx of [-6.0, 0, 6.0]) {
      addBox(hy35, 0.9, 9.0, 23.0, 298.5, hy35StoneMat, t3x + sx, t3z, 0, false);
    }
    for (const sz of [-6.8, 0, 6.8]) {
      addBox(hy35, 20.8, 9.0, 0.9, 298.5, hy35StoneMat, t3x, t3z + sz, 0, false);
    }

    // 6. Grand Hudson Blvd Bronze Marquee Portal & Plaza Entrances!
    placeGroundedPortal(ctx, hy35, originXZ, baseY, rotRad, cx + 24.1, cz, Math.PI * 0.5, 16.4, 11.4, {
      frameMat: hy35BronzeMat,
      surroundMat: hy35StoneMat,
      accentMat: hy35BronzeMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.8,
      canopyY: 4.35,
    });
    placeGroundedPortal(ctx, hy35, originXZ, baseY, rotRad, cx, cz + 28.0, 0, 14.0, 10.2, {
      frameMat: hy35BronzeMat,
      surroundMat: hy35StoneMat,
      accentMat: hy35BronzeMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.3,
      canopyY: 4.15,
    });
    placeGroundedPortal(ctx, hy35, originXZ, baseY, rotRad, cx, cz - 28.0, Math.PI, 11.2, 9.0, {
      frameMat: hy35BronzeMat,
      surroundMat: hy35StoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 4. 50 HUDSON YARDS (427 10th Ave — Exact 308.2m Foster + Partners Monolith)
  //    BIN 1090274 | Verified OBB 93.54m x 46.78m | rotRad -0.501711 (-28.75°)
  //    Materials: 4 DC (hy50StoneMat, hy50GlassMat, hy50BlackSteelMat, hy50GlowMat)
  // =========================================================================
  {
    const lat = 40.75453;
    const lon = -74.000108;
    const rotRad = -0.501711;
    const originXZ = latLonToLocal(lat, lon);
    const baseY = sampleSidewalk(originXZ.x, originXZ.z);
    const hy50 = placeAt(lat, lon, rotRad, baseY);
    hy50.name = "Hudson_Yards_50";
    hy50.userData = { heroBin: 1090274, heroName: "50 Hudson Yards" };

    // Razor-sharp verified rectangle: 93.4m E-W (x in [-46.7..+46.7]) x 46.6m N-S (z in [-23.3..+23.3])
    const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
      [-46.2, -23.0],
      [46.2, -23.0],
      [46.2, 23.0],
      [-46.2, 23.0],
    ]);
    const podBot = minGroundY - 2.2;

    const hy50Tex = makeFacadeTexture({
      bg: "#dfe5ec",
      win: "#527c9e",
      winDeep: "#24425e",
      mullion: "#eef2f6",
      sill: "#f4f6f8",
      spandrelTint: "#cfd8e2",
      cols: 12,
      rows: 16,
      winW: 0.82,
      winH: 0.78,
      verticalRibs: true,
      ribWidth: 0.11,
      horizontalBands: true,
      seedOffset: 44,
    });
    const hy50Em = makeFacadeTexture({
      lit: "#f6f0de",
      cols: 12,
      rows: 16,
      winW: 0.82,
      winH: 0.78,
      isEmissive: true,
      seedOffset: 44,
    });
    const hy50Pbr = makeFacadePbrMap({
      cols: 12,
      rows: 16,
      winW: 0.82,
      winH: 0.78,
      matRough: 0.68,
      matMetal: 0.08,
      winRough: 0.06,
      winMetal: 0.68,
    });

    const hy50StoneMat = createWeatheredStoneMaterial({
      color: 0xf1efe9, // Foster pale Viscont white-grey granite
      roughness: 0.72,
      metalness: 0.05,
      weathering: 0.34,
      blockW: 2.0,
      blockH: 0.9,
      envMapIntensity: 0.66,
      seed: 44.1,
    });
    const hy50GlassMat = createImperfectGlassMaterial({
      color: 0xc8e0f4,
      map: hy50Tex,
      roughnessMap: hy50Pbr,
      metalnessMap: hy50Pbr,
      emissive: 0xfff0d4,
      emissiveMap: hy50Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.82,
      paneW: 26 / 12,
      paneH: 48 / 16,
      rollerWave: 1.18,
      iridescence: 0.44,
      metricTile: [26, 48],
      roofMat: hy50StoneMat,
      nightEmissives,
      baseIntensity: 1.18,
      seed: 44.2,
    });
    const hy50BlackSteelMat = createPatinaMetalMaterial({
      color: 0x242a32, // Deep charcoal-black structural reveal steel
      roughness: 0.34,
      metalness: 0.76,
      patina: 0.0,
      envMapIntensity: 1.15,
      seed: 44.3,
    });
    const hy50GlowMat = createImperfectGlassMaterial({
      color: 0xfbf6ec,
      emissive: 0xffe8b8,
      roughness: 0.10,
      metalness: 0.38,
      envMapIntensity: 1.50,
      paneW: 2.4,
      paneH: 3.6,
      rollerWave: 0.65,
      iridescence: 0.22,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.15,
      seed: 44.4,
    });

    // Helper: wraps each stacked Foster monolith block in monumental 3D white-stone structural exoskeleton grid!
    function buildFosterBlock(w, d, yBot, yTop, baysX, baysZ, spandrelStep, isBaseBlock = false) {
      const h = yTop - yBot;
      const bodyBot = isBaseBlock ? 15.0 : yBot;
      // Core mirror-glass volume
      addBox(hy50, w, yTop - bodyBot, d, bodyBot, hy50GlassMat, 0, 0);

      // Triple-height recessed glowing museum-scale 10th Ave & Hudson Blvd lobby under Block 1!
      if (isBaseBlock) {
        addBox(hy50, w - 5.2, 15.2 - podBot, d - 3.6, podBot, hy50GlowMat, 0, 0);
        addBox(hy50, w + 0.4, 1.6, d + 0.4, 14.4, hy50StoneMat, 0, 0);
        addFoundationApron(hy50, w, d, 0, 0, minGroundY - 2.4, 0.05);
      }

      // Monumental 3D white-stone corner piers
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(hy50, 2.8, h, 2.8, yBot, hy50StoneMat, sx * (w * 0.5 - 0.7), sz * (d * 0.5 - 0.7));
        }
      }
      // Vertical white-stone structural mega-mullions along North (-Z) & South (+Z) faces
      for (let i = 1; i < baysX; i++) {
        const px = -w * 0.5 + (i / baysX) * w;
        const pW = i % 2 === 0 ? 1.55 : 0.95;
        addBox(hy50, pW, h, 1.35, yBot, hy50StoneMat, px, -d * 0.5 - 0.12);
        addBox(hy50, pW, h, 1.35, yBot, hy50StoneMat, px, d * 0.5 + 0.12);
      }
      // Vertical white-stone structural mega-mullions along East (+X 10th Ave) & West (-X Hudson Blvd) faces
      for (let i = 1; i < baysZ; i++) {
        const pz = -d * 0.5 + (i / baysZ) * d;
        const pD = i % 2 === 0 ? 1.55 : 0.95;
        const lobbyClear = isBaseBlock && Math.abs(pz) < 11.0;
        const colBot = lobbyClear ? 15.0 : yBot;
        addBox(hy50, 1.35, yTop - colBot, pD, colBot, hy50StoneMat, w * 0.5 + 0.12, pz);
        addBox(hy50, 1.35, yTop - colBot, pD, colBot, hy50StoneMat, -w * 0.5 - 0.12, pz);
      }
      // Crisp horizontal white-stone mega-spandrel grid bands
      for (let sy = (isBaseBlock ? 34.0 : yBot + spandrelStep); sy < yTop - 4.0; sy += spandrelStep) {
        addBox(hy50, w + 1.0, 1.45, d + 1.0, sy, hy50StoneMat, 0, 0, 0, false);
      }
      // Crisp white-stone perimeter roof parapet crowning the stacked block
      addBox(hy50, w + 1.3, 1.6, d + 1.3, yTop - 1.3, hy50StoneMat, 0, 0);
      addParapetRim(hy50, w + 0.8, d + 0.8, yTop, 1.5, 1.0, hy50StoneMat, 0, 0);
    }

    // Block 1 (Colossal Base Block: 92.2m x 45.8m, 0 -> 108m)
    buildFosterBlock(92.2, 45.8, Math.max(0, minGroundY), 108.0, 10, 6, 24.0, true);

    // Deep Black Structural Reveal Band #1 (108m -> 117.5m, deeply recessed shadow gap!)
    addBox(hy50, 85.4, 9.8, 39.8, 108.0, hy50BlackSteelMat, 0, 0);
    for (let lx = -38; lx <= 38; lx += 7.6) {
      addBox(hy50, 0.75, 9.6, 40.6, 108.1, hy50BlackSteelMat, lx, 0, 0, false);
    }

    // Block 2 (Recessed Middle Block: 80.4m x 42.2m, 117.5m -> 208m)
    buildFosterBlock(80.4, 42.2, 117.5, 208.0, 8, 5, 22.5, false);

    // Deep Black Structural Reveal Band #2 (208m -> 217.5m, deeply recessed shadow gap!)
    addBox(hy50, 73.2, 9.8, 36.2, 208.0, hy50BlackSteelMat, 0, 0);
    for (let lx = -32; lx <= 32; lx += 8.0) {
      addBox(hy50, 0.75, 9.6, 37.0, 208.1, hy50BlackSteelMat, lx, 0, 0, false);
    }

    // Block 3 (Recessed Upper Crown Block: 68.4m x 38.4m, 217.5m -> 296.0m)
    buildFosterBlock(68.4, 38.4, 217.5, 296.0, 8, 5, 20.0, false);

    // Monolithic Foster Crown Screen & Luminous White-Gold Halo reaching EXACT 308.2m!
    addBox(hy50, 63.6, 11.4, 33.8, 296.0, hy50BlackSteelMat, 0, 0);
    addParapetRim(hy50, 68.8, 38.8, 296.0, 12.2, 1.4, hy50StoneMat, 0, 0); // 296.0 + 12.2 = EXACT 308.2m!
    // Vertical white-stone crown screen fins + glowing luminous halo recessed inside top parapet!
    for (let fx = -28; fx <= 28; fx += 7.0) {
      addBox(hy50, 1.0, 12.0, 39.0, 296.0, hy50StoneMat, fx, 0, 0, false);
    }
    for (let fz = -12; fz <= 12; fz += 8.0) {
      addBox(hy50, 69.0, 12.0, 1.0, 296.0, hy50StoneMat, 0, fz, 0, false);
    }
    addParapetRim(hy50, 66.2, 36.2, 304.2, 2.8, 0.65, hy50GlowMat, 0, 0);

    // Grand Triple-Height 10th Ave (+X) & Hudson Blvd (-X) Monumental Portals!
    placeGroundedPortal(ctx, hy50, originXZ, baseY, rotRad, 46.1, 0.0, Math.PI * 0.5, 18.0, 13.6, {
      frameMat: hy50BlackSteelMat,
      surroundMat: hy50StoneMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.8,
      canopyY: 4.5,
    });
    placeGroundedPortal(ctx, hy50, originXZ, baseY, rotRad, -46.1, 0.0, -Math.PI * 0.5, 18.0, 13.6, {
      frameMat: hy50BlackSteelMat,
      surroundMat: hy50StoneMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.8,
      canopyY: 4.5,
    });
    placeGroundedPortal(ctx, hy50, originXZ, baseY, rotRad, 0.0, 22.9, 0, 13.4, 10.6, {
      frameMat: hy50BlackSteelMat,
      surroundMat: hy50StoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.1,
    });
  }

  // =========================================================================
  // 5. THE SPIRAL / 66 HUDSON BOULEVARD (Exact 314.3m BIG Cascading Sky-Garden Tower)
  //    BIN 1090122 | Verified OBB 94.22m x 55.06m | rotRad -0.506614 (-29.03°)
  //    Materials: 4 DC (spiralGlassMat, spiralSteelMat, spiralFoliageMat, spiralGlowMat)
  // =========================================================================
  {
    const lat = 40.755238;
    const lon = -73.999527;
    const rotRad = -0.506614;
    const originXZ = latLonToLocal(lat, lon);
    const baseY = sampleSidewalk(originXZ.x, originXZ.z);
    const spiral = placeAt(lat, lon, rotRad, baseY);
    spiral.name = "The_Spiral_66_Hudson_Blvd";
    spiral.userData = { heroBin: 1090122, heroName: "The Spiral (66 Hudson Boulevard)" };

    // Verified DoITT local rectangle: x in [-47.2..+46.5], z in [-26.9..+26.8]
    const cx = -0.4;
    const cz = -0.1;
    const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
      [-46.2, -26.0],
      [45.8, -26.0],
      [45.8, 26.0],
      [-46.2, 26.0],
    ]);
    const podBot = minGroundY - 2.2;

    const spiralTex = makeFacadeTexture({
      bg: "#bcd2e4",
      win: "#5582a8",
      winDeep: "#2b4e6e",
      mullion: "#e2ecf5",
      sill: "#eaf2f9",
      spandrelTint: "#b2c6d8",
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.78,
      horizontalBands: true,
      seedOffset: 45,
    });
    const spiralEm = makeFacadeTexture({
      lit: "#fff0cc",
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.78,
      isEmissive: true,
      seedOffset: 45,
    });
    const spiralPbr = makeFacadePbrMap({
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.78,
      matRough: 0.24,
      matMetal: 0.82,
      winRough: 0.06,
      winMetal: 0.66,
    });

    const spiralSteelMat = createPatinaMetalMaterial({
      color: 0xe0e8f0, // Crisp BIG brushed silver aluminum parapets & mullions
      roughness: 0.21,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.44,
      seed: 45.1,
    });
    const spiralGlassMat = createImperfectGlassMaterial({
      color: 0xc6e2f6,
      map: spiralTex,
      roughnessMap: spiralPbr,
      metalnessMap: spiralPbr,
      emissive: 0xffeac2,
      emissiveMap: spiralEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 24 / 12,
      paneH: 48 / 18,
      rollerWave: 1.15,
      iridescence: 0.44,
      metricTile: [24, 48],
      roofMat: spiralSteelMat,
      nightEmissives,
      baseIntensity: 1.18,
      seed: 45.2,
    });
    const spiralFoliageMat = new THREE.MeshStandardMaterial({
      color: 0x62a456, // Lush multi-tone sky-terrace greenery (vertexColors tinted!)
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.46,
      vertexColors: true,
    });
    const spiralGlowMat = createImperfectGlassMaterial({
      color: 0xfcf0d6,
      emissive: 0xffd278,
      roughness: 0.12,
      metalness: 0.36,
      envMapIntensity: 1.45,
      paneW: 2.0,
      paneH: 3.0,
      rollerWave: 0.65,
      iridescence: 0.22,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.30,
      seed: 45.3,
    });

    // 1. Full-Block Grand Podium & Double-Height Crystal Lobby Base (-2.2m -> 36m)
    const baseW = 91.6;
    const baseD = 51.8;
    addBox(spiral, baseW, 36.0 - podBot, baseD, podBot, spiralGlassMat, cx, cz);
    addFoundationApron(spiral, baseW, baseD, cx, cz, minGroundY - 2.4, 0.05);
    addParapetRim(spiral, baseW + 0.6, baseD + 0.6, 35.6, 1.5, 0.9, spiralSteelMat, cx, cz);
    // Crisp brushed silver vertical ground-floor lobby columns wrapping Hudson Blvd (-X) & 10th Ave (+X)
    for (let pz = -22; pz <= 22; pz += 6.2) {
      if (Math.abs(pz) < 9.0) continue;
      addBox(spiral, 0.95, 13.0, 0.95, 0.0, spiralSteelMat, cx - baseW * 0.5 - 0.15, cz + pz);
      addBox(spiral, 0.95, 13.0, 0.95, 0.0, spiralSteelMat, cx + baseW * 0.5 + 0.15, cz + pz);
    }

    // Helper: plants lush multi-tiered green terrace foliage beds & sculptural ornamental trees along a terrace ledge!
    const foliagePalette = [0x3b6e38, 0x4f8b46, 0x5ea150, 0x72b05c, 0x437c41];
    function addTerraceGarden(x0, z0, x1, z1, yDeck, depthW, seedIdx) {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 2.0) return;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const rot = Math.atan2(dx, dz); // aligns box local Z along segment
      // Continuous dense lush planter hedge bed
      addBox(
        spiral,
        Math.max(1.8, depthW * 0.72),
        1.55,
        Math.max(1.5, len - 0.8),
        yDeck + 0.1,
        spiralFoliageMat,
        mx,
        mz,
        rot,
        true,
        foliagePalette[seedIdx % foliagePalette.length]
      );
      // Sculpted organic rounded terrace shrub/tree canopies rising proudly above the silver parapet!
      const treeCount = Math.max(2, Math.floor(len / 5.4));
      for (let t = 0; t < treeCount; t++) {
        const f = (t + 0.5) / treeCount;
        const tx = x0 + dx * f;
        const tz = z0 + dz * f;
        const rCrown = 1.45 + ((seedIdx + t * 3) % 3) * 0.38;
        const treeH = 2.6 + ((seedIdx + t * 5) % 3) * 0.85;
        const col = foliagePalette[(seedIdx + t) % foliagePalette.length];
        addCyl(spiral, rCrown * 0.72, rCrown * 0.95, treeH, 7, yDeck + 0.8, spiralFoliageMat, tx, tz, false, col);
      }
    }

    // 2. Iconic Ascending Cascading Ribbon of Landscaped Sky-Terraces (18 Stepped Tiers: 36m -> 298m!)
    // Winds continuously around all 4 facades (~2.25 full spirals from podium to crown!) with:
    //   - progressively tapering Manhattan ziggurat glass shaft,
    //   - projecting cascading landscaped outdoor sky-terrace steps wrapping corner-to-corner,
    //   - warm glowing soffit bands under every cantilevered overhang,
    //   - crisp brushed-silver metal terrace fascia parapets,
    //   - lush 3D green foliage planter beds & ornamental terrace trees!
    const numTiers = 18;
    const yStart = 36.0;
    const yEnd = 298.0;
    const tierH = (yEnd - yStart) / numTiers;

    // Podium launch garden terrace on SW corner overlooking Hudson Blvd Park (connects park -> spiral!)
    addTerraceGarden(cx - 43.0, cz + 23.8, cx - 12.0, cz + 23.8, 36.0, 4.2, 0);
    addTerraceGarden(cx - 43.5, cz + 4.0, cx - 43.5, cz + 23.0, 36.0, 4.2, 1);

    for (let k = 0; k < numTiers; k++) {
      const f = k / (numTiers - 1);
      const yBot = yStart + k * tierH;
      const yTop = yBot + tierH;

      // Graceful ziggurat taper from 82m x 44m -> 34m x 27m (keeps every cascading terrace strictly inside DoITT!)
      const w = 82.0 - 48.0 * Math.pow(f, 0.92);
      const d = 44.0 - 17.0 * Math.pow(f, 0.92);
      // Slight gentle spiral center drift keeping tower centered & balanced
      const phase = k * 0.785398; // 45 deg per tier -> 8 tiers per full 360 deg revolution!
      const tx = cx + Math.cos(phase) * (2.0 * (1 - f * 0.65));
      const tz = cz + Math.sin(phase) * (1.4 * (1 - f * 0.65));

      // Main stepped glass floorplate volume for tier k
      addBox(spiral, w, tierH + 0.15, d, yBot, spiralGlassMat, tx, tz);
      // Crisp brushed-silver floor-slab architectural fascia ring around each stepped tier
      addBox(spiral, w + 0.65, 0.72, d + 0.65, yBot, spiralSteelMat, tx, tz, 0, false);

      // Continuous Ascending Cascading Sky-Terrace Ledge winding around the active side & corner!
      // Cycles cleanly South (+Z) -> East (+X) -> North (-Z) -> West (-X) across every 8 tiers (2.25 revolutions!)
      const edgeIdx = k % 4;
      const ledgeDepth = 4.6 - 1.3 * f; // Generous 4.6m lower terraces tapering to 3.3m sky terraces!
      let lx = tx;
      let lz = tz;
      let lw = 0;
      let ld = 0;
      let gX0 = 0,
        gZ0 = 0,
        gX1 = 0,
        gZ1 = 0;

      if (edgeIdx === 0) {
        // South (+Z) cascading terrace ribbon sweeping West -> East
        lw = w * 0.78;
        ld = ledgeDepth;
        lx = tx + w * 0.11;
        lz = tz + d * 0.5 + ld * 0.5 - 0.4;
        gX0 = lx - lw * 0.46;
        gZ0 = lz;
        gX1 = lx + lw * 0.46;
        gZ1 = lz;
      } else if (edgeIdx === 1) {
        // East (+X) cascading terrace ribbon sweeping South -> North
        lw = ledgeDepth;
        ld = d * 0.82;
        lx = tx + w * 0.5 + lw * 0.5 - 0.4;
        lz = tz - d * 0.08;
        gX0 = lx;
        gZ0 = lz + ld * 0.46;
        gX1 = lx;
        gZ1 = lz - ld * 0.46;
      } else if (edgeIdx === 2) {
        // North (-Z) cascading terrace ribbon sweeping East -> West
        lw = w * 0.78;
        ld = ledgeDepth;
        lx = tx - w * 0.11;
        lz = tz - d * 0.5 - ld * 0.5 + 0.4;
        gX0 = lx + lw * 0.46;
        gZ0 = lz;
        gX1 = lx - lw * 0.46;
        gZ1 = lz;
      } else {
        // West (-X) cascading terrace ribbon sweeping North -> South (facing Hudson Blvd Park!)
        lw = ledgeDepth;
        ld = d * 0.82;
        lx = tx - w * 0.5 - lw * 0.5 + 0.4;
        lz = tz + d * 0.08;
        gX0 = lx;
        gZ0 = lz - ld * 0.46;
        gX1 = lx;
        gZ1 = lz + ld * 0.46;
      }

      // Solid cantilevered terrace slab + crisp silver parapet railing enclosing the landscaped terrace!
      addBox(spiral, lw, 1.35, ld, yBot - 0.25, spiralSteelMat, lx, lz);
      addParapetRim(spiral, lw + 0.25, ld + 0.25, yBot + 1.1, 1.35, 0.36, spiralSteelMat, lx, lz);

      // Iconic warm-glowing BIG architectural ceiling soffit panel illuminating the terrace overhang!
      addBox(spiral, lw - 0.5, 0.38, ld - 0.5, yBot - 0.46, spiralGlowMat, lx, lz, 0, false);
      // Warm backlit recessed double-height terrace loggia wall opening out onto the green garden!
      const logW = edgeIdx % 2 === 0 ? lw * 0.82 : 0.45;
      const logD = edgeIdx % 2 === 0 ? 0.45 : ld * 0.82;
      const logX =
        edgeIdx === 1 ? tx + w * 0.5 + 0.15 : edgeIdx === 3 ? tx - w * 0.5 - 0.15 : lx;
      const logZ =
        edgeIdx === 0 ? tz + d * 0.5 + 0.15 : edgeIdx === 2 ? tz - d * 0.5 - 0.15 : lz;
      addBox(spiral, logW, tierH * 0.58, logD, yBot + 1.1, spiralGlowMat, logX, logZ, 0, false);

      // Lush 3D green sky-garden foliage beds & sculpted terrace trees cascading up the entire tower!
      addTerraceGarden(gX0, gZ0, gX1, gZ1, yBot + 1.1, ledgeDepth, k + 2);

      // Diagonal silver-steel terrace stair/parapet linking corner seamlessly to next ascending tier!
      const cornerX =
        edgeIdx === 0
          ? lx + lw * 0.46
          : edgeIdx === 1
            ? lx
            : edgeIdx === 2
              ? lx - lw * 0.46
              : lx;
      const cornerZ =
        edgeIdx === 0
          ? lz
          : edgeIdx === 1
            ? lz - ld * 0.46
            : edgeIdx === 2
              ? lz
              : lz + ld * 0.46;
      addBox(spiral, 3.6, 1.4, 3.6, yBot + tierH * 0.45, spiralSteelMat, cornerX, cornerZ, 0, false);
      addCyl(spiral, 1.35, 1.65, 2.5, 7, yBot + tierH * 0.45 + 1.4, spiralFoliageMat, cornerX, cornerZ, false, foliagePalette[(k + 1) % foliagePalette.length]);
    }

    // 3. Crowning Sky-Garden Terrace & Brushed-Silver Lantern Screen reaching EXACT 314.3m!
    const topW = 31.0;
    const topD = 26.2;
    addBox(spiral, topW, 12.2, topD, 298.0, spiralGlassMat, cx, cz);
    addParapetRim(spiral, topW + 0.8, topD + 0.8, 298.0, 1.6, 0.85, spiralSteelMat, cx, cz);
    // Final lush penthouse roof garden strip at 298m!
    addTerraceGarden(cx - 12.0, cz + 11.2, cx + 12.0, cz + 11.2, 299.2, 3.2, 9);
    // Luminous crown lantern & crisp silver fin screen peaking at EXACT 314.3m!
    addBox(spiral, 24.4, 4.1, 20.4, 310.0, spiralGlowMat, cx, cz);
    addParapetRim(spiral, 25.8, 21.8, 310.0, 4.3, 0.9, spiralSteelMat, cx, cz); // 310.0 + 4.3 = EXACT 314.3m!
    for (let sx = -10; sx <= 10; sx += 5.0) {
      addBox(spiral, 0.55, 4.3, 22.0, 310.0, spiralSteelMat, cx + sx, cz, 0, false);
    }

    // 4. Street-Level Grand Glass Lobby Portals (Hudson Blvd West, 10th Ave East, W 34th St South!)
    placeGroundedPortal(ctx, spiral, originXZ, baseY, rotRad, cx - baseW * 0.5, cz, -Math.PI * 0.5, 16.8, 11.4, {
      frameMat: spiralSteelMat,
      surroundMat: spiralSteelMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.6,
      canopyY: 4.3,
    });
    placeGroundedPortal(ctx, spiral, originXZ, baseY, rotRad, cx + baseW * 0.5, cz, Math.PI * 0.5, 15.0, 10.6, {
      frameMat: spiralSteelMat,
      surroundMat: spiralSteelMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.2,
    });
    placeGroundedPortal(ctx, spiral, originXZ, baseY, rotRad, cx, cz + baseD * 0.5, 0, 12.6, 9.4, {
      frameMat: spiralSteelMat,
      surroundMat: spiralSteelMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.0,
    });
  }

  // =========================================================================
  // 6. ONE MANHATTAN WEST (303.3m, BIN 1089972) & TWO MANHATTAN WEST (285.0m, BIN 1089694)
  //    SOM Sleek Twin Rounded-Corner Mirror-Glass Parallelogram Supertalls!
  //    Materials shared across both towers -> 3 DC on One MW + 3 DC on Two MW = 6 DC total!
  // =========================================================================
  {
    const mwTex = makeFacadeTexture({
      bg: "#bcd4e8",
      win: "#507ea6",
      winDeep: "#224262",
      mullion: "#e2eef8",
      sill: "#e8f2fa",
      spandrelTint: "#9eb8cf",
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.80,
      verticalRibs: true,
      ribWidth: 0.08,
      horizontalBands: true,
      seedOffset: 46,
    });
    const mwEm = makeFacadeTexture({
      lit: "#eaf4ff",
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.80,
      isEmissive: true,
      seedOffset: 46,
    });
    const mwPbr = makeFacadePbrMap({
      cols: 12,
      rows: 18,
      winW: 0.86,
      winH: 0.80,
      matRough: 0.20,
      matMetal: 0.86,
      winRough: 0.055,
      winMetal: 0.70,
    });

    const mwSteelMat = createPatinaMetalMaterial({
      color: 0xe2eaf2, // Gleaming SOM brushed stainless structural steel
      roughness: 0.20,
      metalness: 0.88,
      patina: 0.0,
      envMapIntensity: 1.48,
      vertexColors: true,
      seed: 46.1,
    });
    const mwGlassMat = createImperfectGlassMaterial({
      color: 0xc4dff5,
      map: mwTex,
      roughnessMap: mwPbr,
      metalnessMap: mwPbr,
      emissive: 0xddf0ff,
      emissiveMap: mwEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.85,
      paneW: 24 / 12,
      paneH: 48 / 18,
      rollerWave: 1.18,
      iridescence: 0.48,
      metricTile: [24, 48],
      roofMat: mwSteelMat,
      nightEmissives,
      baseIntensity: 1.22,
      vertexColors: true,
      seed: 46.2,
    });
    const mwCrownGlowMat = createImperfectGlassMaterial({
      color: 0xe8f5ff,
      emissive: 0xc4e8ff,
      roughness: 0.09,
      metalness: 0.46,
      envMapIntensity: 1.58,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.70,
      iridescence: 0.36,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.20,
      vertexColors: true,
      seed: 46.3,
    });

    function buildManhattanWestTower({
      name,
      heroName,
      bin,
      lat,
      lon,
      rotRad,
      halfW,
      halfD,
      cx,
      cz,
      skewX,
      cornerR,
      heightM,
      crownH,
      mechBandY,
      lobbyPortals,
      glassTint,
    }) {
      const originXZ = latLonToLocal(lat, lon);
      const baseY = sampleSidewalk(originXZ.x, originXZ.z);
      const tower = placeAt(lat, lon, rotRad, baseY);
      tower.name = name;
      tower.userData = { heroBin: bin, heroName };

      const minGroundY = computeMinCornerGroundY(ctx, originXZ, baseY, rotRad, [
        [cx - halfW, cz - halfD],
        [cx + halfW, cz - halfD],
        [cx + halfW, cz + halfD],
        [cx - halfW, cz + halfD],
      ]);
      const podBot = minGroundY - 2.2;

      // Exact rounded-corner parallelogram foundation apron (-2.4m..+0.05m) with ZERO protruding square corners!
      const baseRing2D = makeRoundedRectRing(halfW, halfD, cornerR, skewX, 48).map(([px, pz]) => [cx + px, cz + pz]);
      addFoundationShapeApron(tower, baseRing2D, 0.22, 0, 0, minGroundY - 2.4, 0.05);

      // 1. Sleek Recessed Double-Height Crystal Lobby Skirt (0 -> 15.8m) + Exposed Perimeter Structural Steel Columns!
      const lobbyH = 15.8;
      addCurvedGlassWall(tower, {
        yBot: podBot,
        yTop: lobbyH,
        heightSegs: 2,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta) => {
          const u = theta / (Math.PI * 2);
          return sampleRoundedRectPoint(u, halfW - 1.4, halfD - 1.4, cornerR - 0.8, skewX * 0.85);
        },
        mat: mwGlassMat,
        tintColor: glassTint,
        castShadow: true,
      });
      // Cantilevered brushed-steel transfer collar ring hovering cleanly above the transparent lobby
      addCurvedGlassWall(tower, {
        yBot: lobbyH - 0.8,
        yTop: lobbyH + 1.8,
        heightSegs: 1,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta) => {
          const u = theta / (Math.PI * 2);
          return sampleRoundedRectPoint(u, halfW + 0.25, halfD + 0.25, cornerR + 0.1, skewX);
        },
        mat: mwSteelMat,
        castShadow: true,
      });
      // Sculpted silver-steel perimeter lobby mega-columns framing the rounded base (clear of entrances!)
      const colCount = 16;
      for (let i = 0; i < colCount; i++) {
        const u = i / colCount;
        const [px, pz] = sampleRoundedRectPoint(u, halfW - 0.3, halfD - 0.3, cornerR, skewX);
        // Keep central entrance bays completely unobstructed
        let tooClose = false;
        for (const p of lobbyPortals) {
          if (Math.hypot(cx + px - p.x, cz + pz - p.z) < p.w * 0.55) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        addCyl(tower, 0.56, 0.62, lobbyH - podBot, 10, podBot, mwSteelMat, cx + px, cz + pz, true);
      }

      // 2. Main Sleek Rounded-Corner Mirror-Glass Parallelogram Supertall Shaft (16.5m -> yCrownBot)
      // Continuous seamless curved glass walls wrapping luminous rounded corners with subtle graceful taper!
      const yCrownBot = heightM - crownH;
      addCurvedGlassWall(tower, {
        yBot: 16.5,
        yTop: yCrownBot,
        heightSegs: 18,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta, t) => {
          const u = theta / (Math.PI * 2);
          const taper = 1.0 - 0.045 * smoothstep(0.15, 1.0, t);
          return sampleRoundedRectPoint(u, halfW * taper, halfD * taper, cornerR * taper, skewX * taper);
        },
        mat: mwGlassMat,
        capTop: true,
        capMat: mwSteelMat,
        tintColor: glassTint,
        castShadow: true,
      });

      // Crisp recessed brushed-steel mid-height mechanical vent collar wrapping the rounded shaft
      {
        const tMech = clamp((mechBandY - 16.5) / (yCrownBot - 16.5), 0, 1);
        const mTap = 1.0 - 0.045 * smoothstep(0.15, 1.0, tMech);
        addCurvedGlassWall(tower, {
          yBot: mechBandY,
          yTop: mechBandY + 5.2,
          heightSegs: 1,
          radialSegs: 64,
          cx,
          cz,
          radiusFn: (theta) => {
            const u = theta / (Math.PI * 2);
            return sampleRoundedRectPoint(u, halfW * mTap * 1.006, halfD * mTap * 1.006, cornerR * mTap, skewX * mTap);
          },
          mat: mwSteelMat,
          tintColor: 0x9aa8b8,
          castShadow: false,
        });
      }

      // Luminous subtle curved vertical corner highlights & crisp silver-steel vertical corner mullions!
      const cornerUs = [0.125, 0.375, 0.625, 0.875];
      for (const cu of cornerUs) {
        const [bx, bz] = sampleRoundedRectPoint(cu, halfW * 1.004, halfD * 1.004, cornerR, skewX);
        const [tx, tz] = sampleRoundedRectPoint(cu, halfW * 0.955 * 1.004, halfD * 0.955 * 1.004, cornerR * 0.955, skewX * 0.955);
        addRibStrut(tower, [cx + bx, 17.0, cz + bz], [cx + tx, yCrownBot, cz + tz], 0.55, 0.55, mwSteelMat, false);
      }

      // 3. Signature Tapered Top Mechanical Crown Screen & Luminous Lantern reaching EXACT heightM!
      const topTap = 0.955;
      // Glowing backlit tapered inner crown lantern (yCrownBot -> heightM - 1.2m)
      addCurvedGlassWall(tower, {
        yBot: yCrownBot - 0.4,
        yTop: heightM - 1.2,
        heightSegs: 6,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta, t) => {
          const u = theta / (Math.PI * 2);
          const s = topTap * (1.0 - 0.13 * t);
          return sampleRoundedRectPoint(u, halfW * s, halfD * s, cornerR * s, skewX * s);
        },
        mat: mwCrownGlowMat,
        capTop: true,
        capMat: mwSteelMat,
        castShadow: true,
      });

      // Crisp tapered brushed-steel architectural crown vertical screen fins + razor-sharp roof halo rim!
      const finN = 32;
      for (let i = 0; i < finN; i++) {
        const u = i / finN;
        const [bx, bz] = sampleRoundedRectPoint(u, halfW * topTap * 1.008, halfD * topTap * 1.008, cornerR * topTap, skewX * topTap);
        const sTop = topTap * 0.87;
        const [tx, tz] = sampleRoundedRectPoint(u, halfW * sTop * 1.008, halfD * sTop * 1.008, cornerR * sTop, skewX * sTop);
        addRibStrut(tower, [cx + bx, yCrownBot - 0.4, cz + bz], [cx + tx, heightM - 0.15, cz + tz], 0.52, 0.72, mwSteelMat, false);
      }
      // Crown collar base & razor-sharp top rim reaching EXACT heightM (303.3m / 285.0m)!
      addCurvedGlassWall(tower, {
        yBot: yCrownBot - 0.8,
        yTop: yCrownBot + 1.0,
        heightSegs: 1,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta) => {
          const u = theta / (Math.PI * 2);
          return sampleRoundedRectPoint(u, halfW * topTap * 1.012, halfD * topTap * 1.012, cornerR * topTap, skewX * topTap);
        },
        mat: mwSteelMat,
        castShadow: false,
      });
      addCurvedGlassWall(tower, {
        yBot: heightM - 1.3,
        yTop: heightM,
        heightSegs: 1,
        radialSegs: 64,
        cx,
        cz,
        radiusFn: (theta) => {
          const u = theta / (Math.PI * 2);
          const sTop = topTap * 0.87;
          return sampleRoundedRectPoint(u, halfW * sTop * 1.012, halfD * sTop * 1.012, cornerR * sTop, skewX * sTop);
        },
        mat: mwSteelMat,
        castShadow: false,
      });

      // 4. Street-Level Double-Height Revolving-Door Glass Lobby Portals!
      for (const p of lobbyPortals) {
        placeGroundedPortal(ctx, tower, originXZ, baseY, rotRad, p.x, p.z, p.rotY, p.w, p.h, {
          frameMat: mwSteelMat,
          surroundMat: mwSteelMat,
          surroundTint: 0x3b4552,
          style: "modern",
          revolvingCount: p.rev,
          canopyDepth: 3.4,
          canopyY: 4.2,
        });
      }
    }

    // 6a. ONE MANHATTAN WEST (395 9th Ave — Exact 303.3m, BIN 1089972)
    //     Verified OBB 61.65m x 46.35m, off [-0.36, -0.32], rotRad -0.500778 (-28.69°)
    buildManhattanWestTower({
      name: "One_Manhattan_West",
      heroName: "One Manhattan West",
      bin: 1089972,
      lat: 40.752728,
      lon: -73.997676,
      rotRad: -0.500778,
      halfW: 29.2,
      halfD: 22.1,
      cx: -0.36,
      cz: -0.32,
      skewX: 0.95,
      cornerR: 6.4,
      heightM: 303.3,
      crownH: 22.5,
      mechBandY: 148.0,
      glassTint: null,
      lobbyPortals: [
        { x: 28.4, z: -0.3, rotY: Math.PI * 0.5, w: 14.8, h: 10.6, rev: 3 }, // 9th Ave East
        { x: -0.4, z: -22.2, rotY: Math.PI, w: 14.0, h: 10.2, rev: 3 },      // W 33rd St North
        { x: -0.4, z: 21.6, rotY: 0, w: 14.0, h: 10.2, rev: 3 },             // Manhattan West Plaza South
      ],
    });

    // 6b. TWO MANHATTAN WEST (375 9th Ave — Exact 285.0m, BIN 1089694)
    //     Verified OBB 60.47m x 46.53m, off [0.21, -0.35], rotRad -0.493226 (-28.26°)
    buildManhattanWestTower({
      name: "Two_Manhattan_West",
      heroName: "Two Manhattan West",
      bin: 1089694,
      lat: 40.752044,
      lon: -73.998089,
      rotRad: -0.493226,
      halfW: 28.8,
      halfD: 22.2,
      cx: 0.21,
      cz: -0.35,
      skewX: -0.95, // Mirrored twin parallelogram symmetry framing Manhattan West Plaza!
      cornerR: 6.2,
      heightM: 285.0,
      crownH: 20.0,
      mechBandY: 140.0,
      glassTint: 0xbad6ee, // Subtle crystalline cool-blue twin glass variation
      lobbyPortals: [
        { x: 28.6, z: -0.3, rotY: Math.PI * 0.5, w: 14.4, h: 10.4, rev: 3 }, // 9th Ave East
        { x: 0.2, z: -22.3, rotY: Math.PI, w: 14.0, h: 10.2, rev: 3 },       // Manhattan West Plaza North
        { x: 0.2, z: 21.7, rotY: 0, w: 12.6, h: 9.4, rev: 2 },               // W 31st St South
      ],
    });
  }
}
